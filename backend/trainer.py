"""FabricOps · 장애 학습 · 재생 평가 · 장애 주입

1) 시나리오 모음(scenarios.py)으로 합성 syslog 를 만들어 자체 AI 에게 학습시킴 (정답표 포함, '합성' 표시로 실제 로그와 구분)
2) 재생 평가(replay.py): 과거 로그를 시간 순서대로 다시 흘려 적중률 · 선행 시간 · 헛경보를 잼
3) 장애 주입: 랩(PNET/EVE) 노드에만, 관리자가, 확인 문구를 입력해야, 한 번에 하나씩. 항상 원복 명령을 실행하고 write memory 는 하지 않음
4) 타임라인 기록: 실제 syslog 를 data/brain/timeline.jsonl 에 남겨 나중에 재생 평가에 씀

합성 로그의 문구는 시스코 로그 형식을 본떠 만든 것이며 실제 장비에서 수집한 것이 아닙니다.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import re
import time
import uuid
from collections import deque
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request

import app as A
import brain as B
import ext as E
import replay as R
import scenarios as X

router = APIRouter()
BDIR = A.DATA / "brain"
TL_FILE = BDIR / "timeline.jsonl"
RUNS_FILE = BDIR / "labruns.json"
TL_MAX = 200_000
MAX_GEN_LINES = 300_000
RUNNING: dict = {"campaign": None, "stop": False, "nodes": set()}

# ---------------------------------------------------------------- 타임라인 기록
_tl: deque = deque()          # 아직 파일에 안 쓴 줄
_recent: deque = deque(maxlen=5000)


def _on_syslog(rec: dict):
    try:
        host = rec.get("name") or rec.get("host") or ""
        msg = rec.get("msg", "")
        if not host or not msg:
            return
        row = [round(time.time(), 2), host, msg[:500]]
        _tl.append(row)
        _recent.append(row)
    except Exception:
        pass


A.SYSLOG_HOOKS.append(_on_syslog)


def _flush_tl():
    if not _tl:
        return
    rows = []
    while _tl:
        rows.append(_tl.popleft())
    with open(TL_FILE, "a", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    try:
        if TL_FILE.stat().st_size > 40_000_000:
            lines = TL_FILE.read_text(encoding="utf-8").splitlines()[-TL_MAX:]
            TL_FILE.write_text("\n".join(lines) + "\n", encoding="utf-8")
    except Exception as e:
        print("timeline rotate", e)


async def timeline_loop():
    while True:
        await asyncio.sleep(30)
        try:
            await asyncio.to_thread(_flush_tl)
        except Exception as e:
            print("timeline", e)


def timeline_rows(limit: int = TL_MAX) -> list[tuple[float, str, str]]:
    _flush_tl()
    if not TL_FILE.exists():
        return []
    out = []
    for l in TL_FILE.read_text(encoding="utf-8").splitlines()[-limit:]:
        try:
            t, h, m = json.loads(l)
            out.append((float(t), str(h), str(m)))
        except Exception:
            pass
    return out


# ---------------------------------------------------------------- 조회
@router.get("/api/train/catalog")
async def api_catalog(req: Request):
    A.need(req)
    cat = X.catalog()
    cats: dict = {}
    for c in cat:
        cats.setdefault(c["cat"], 0)
        cats[c["cat"]] += 1
    return {"scenarios": cat, "categories": cats, "total": len(cat), "injectable": sum(1 for c in cat if c["inject"]),
            "note": "합성 로그 문구는 시스코 로그 형식을 본떠 만든 것입니다 (장비에서 수집한 것이 아님)",
            "timeline_lines": sum(1 for _ in open(TL_FILE, encoding="utf-8")) + len(_tl) if TL_FILE.exists() else len(_tl),
            "synthetic_weight": B.cfg().get("synthetic_weight", 0.5)}


def _gen_params(b: dict) -> dict:
    def num(k, d, lo, hi, cast=int):
        try:
            v = cast(b.get(k, d))
        except (TypeError, ValueError):
            v = d
        return max(lo, min(hi, v))
    scn = [str(s) for s in (b.get("scn") if isinstance(b.get("scn"), list) else []) if str(s) in X.SC] or None
    return {"seed": num("seed", 1, 0, 10_000_000), "lines": num("lines", 70000, 1000, MAX_GEN_LINES), "hosts": num("hosts", 24, 2, 200),
            "days": num("days", 45, 1, 365), "difficulty": num("difficulty", 0.5, 0.0, 1.0, float), "scn": scn}


@router.post("/api/train/generate")
async def api_generate(req: Request):
    """합성 로그 생성. mode: preview(요약만) · download(텍스트) · learn(자체 AI 에 학습)"""
    b = await A.jbody(req)
    mode = str(b.get("mode") or "preview")
    u = A.need(req, "operator" if mode == "learn" else "viewer")
    A.rate(u, "train-gen", 12)
    p = _gen_params(b)
    g = await asyncio.to_thread(lambda: X.generate(**p))
    by: dict = {}
    for l in g["labels"]:
        by[l["scn"]] = by.get(l["scn"], 0) + 1
    info = {"params": p, "lines": g["lines"], "incidents": g["incidents"], "hosts": len(g["hosts"]), "scenarios": g["scenarios"],
            "by_scn": sorted(({"scn": k, "name": X.SC[k]["name"], "n": v} for k, v in by.items()), key=lambda x: -x["n"])}
    if mode == "download":
        return {**info, "text": g["text"]}
    if mode == "preview":
        return {**info, "sample": g["text"].splitlines()[:30]}
    if mode != "learn":
        raise HTTPException(400, "mode")
    fp = "syn:" + hashlib.sha256(json.dumps(p, sort_keys=True).encode()).hexdigest()[:14]
    if fp in B.M.imports:
        raise HTTPException(409, "같은 조건으로 이미 학습했습니다 (seed 를 바꾸면 다른 상황이 만들어집니다)")
    c = B.cfg()
    d = await asyncio.to_thread(B.import_logs, g["text"], "", X.LAB_RX, c["window_min"] * 60, {}, "synthetic", X.annot_for(g["labels"]))
    r = B.apply_import(d, fp, u, {})
    B.M.stats["synthetic_lines"] = B.M.stats.get("synthetic_lines", 0) + g["lines"]
    B.M.save()
    return {**info, "learned": r, "weight": c.get("synthetic_weight", 0.5),
            "note": "합성 학습은 실제 로그보다 가중치를 낮게 반영합니다 (설정 synthetic_weight). 실제 장애가 쌓이면 실제 쪽이 우선합니다."}


# ---------------------------------------------------------------- 재생 평가
def _state_of_model():
    tpl = {k: v for k, v in B.M.tpl.items()}
    return tpl, dict(B.M.combo)


@router.post("/api/train/replay")
async def api_replay(req: Request):
    """source: generated(합성) · text(붙여넣은 로그) · timeline(기록된 실제 syslog)
    mode: cold(백지에서 시간순 학습) · warm(지금 모델에서 시작해 계속 학습) · frozen(지금 모델로 고정, 처음 보는 데이터 시험)"""
    u = A.need(req, "operator")
    A.rate(u, "train-replay", 12)
    b = await A.jbody(req)
    src = str(b.get("source") or "generated")
    mode = str(b.get("mode") or "cold")
    if mode not in ("cold", "warm", "frozen"):
        raise HTTPException(400, "mode")
    c = B.cfg()
    try:
        window = float(b.get("window_min", c["window_min"]))
        thr = float(b.get("thr", c["warn_threshold"]))
        ms = float(b.get("min_support", c["min_support"]))
        sw = float(b.get("syn_w", c.get("synthetic_weight", 0.5)))
    except (TypeError, ValueError):
        raise HTTPException(400, "숫자 값이 올바르지 않습니다")
    window, thr, ms = max(5, min(240, window)), max(0.05, min(0.99, thr)), max(1, min(50, ms))
    labels, label_rx, info = None, c["label_regex"], {}
    if src == "generated":
        p = _gen_params(b)
        g = await asyncio.to_thread(lambda: X.generate(**p))
        rows, labels, label_rx = R.rows_from_text(g["text"]), g["labels"], X.LAB_RX
        info = {"params": p, "lines": g["lines"], "incidents_truth": g["incidents"], "truth": "합성 정답표"}
    elif src == "text":
        text = str(b.get("text") or "")
        if not text.strip():
            raise HTTPException(400, "로그 내용이 없습니다")
        if len(text) > 30_000_000:
            raise HTTPException(413, "30MB 까지")
        if b.get("label_regex"):
            label_rx = A.rx_check(str(b["label_regex"]), "장애로 볼 로그 정규식") or str(b["label_regex"])
        rows = R.rows_from_text(text)
        info = {"lines": len(rows), "truth": "정규식에 걸린 줄을 장애로 봄"}
    elif src == "timeline":
        rows = await asyncio.to_thread(timeline_rows)
        runs = A.jread(RUNS_FILE, [])
        labels = [l for r in runs for l in (r.get("labels") or [])] or None
        info = {"lines": len(rows), "truth": "주입 정답표" if labels else "정규식에 걸린 줄을 장애로 봄"}
        if not rows:
            raise HTTPException(400, "기록된 syslog 가 없습니다. 장비가 FabricOps 로 syslog 를 보내면 자동으로 쌓입니다")
    else:
        raise HTTPException(400, "source")
    if len(rows) > 400_000:
        raise HTTPException(413, "40만 줄 까지")
    warm = warm_c = None
    if mode in ("warm", "frozen"):
        warm, warm_c = _state_of_model()
        if not warm:
            raise HTTPException(400, "학습된 모델이 없습니다. 먼저 합성 학습이나 로그 가져오기를 하세요 (또는 cold 로 평가)")

    def work():
        evs = R.prepare(rows, label_rx)
        res = R.simulate(evs, window, thr, ms, mode, warm, sw, labels, warm_combo=warm_c)
        out = R.public(res)
        if b.get("sweep"):
            out["sweep"] = R.sweep(evs, window, ms, mode, warm, sw, labels)
        return out
    out = await asyncio.to_thread(work)
    out["info"] = info
    for x in out.get("by_scn") or []:
        x["name"] = (X.SC.get(x["scn"]) or {}).get("name", x["scn"])
    out["caveat"] = ("합성 로그로 잰 값은 '이 시나리오 모음을 얼마나 잘 맞히는가' 이지 실제 망의 정확도가 아닙니다. 실제 평가는 timeline 이나 실제 로그를 넣어 확인하세요"
                     if src == "generated" else "")
    return out


# ---------------------------------------------------------------- 장애 주입 (랩 전용)
PARAM_RX = {"IF": r"[A-Za-z][A-Za-z0-9/.\-]{1,30}", "NBR": r"(?:\d{1,3}\.){3}\d{1,3}", "IP": r"(?:\d{1,3}\.){3}\d{1,3}", "AS": r"\d{1,10}",
            "PID": r"\d{1,5}", "VLAN": r"\d{1,4}"}


def _build(cmds: list[str], params: dict) -> list[str]:
    out = []
    for c in cmds:
        for k, v in params.items():
            c = c.replace("{" + k + "}", v)
        if re.search(r"\{[A-Z]+\}", c):
            raise HTTPException(400, f"값이 비어 있는 항목이 있습니다: {c}")
        out.append(c)
    return out


def _check_params(sc: dict, params: dict) -> dict:
    need = (sc["inject"] or {}).get("need", [])
    out = {}
    for k in need:
        v = str((params or {}).get(k, "")).strip()
        if not v or not re.fullmatch(PARAM_RX.get(k, r"[A-Za-z0-9/.\-]{1,32}"), v):
            raise HTTPException(400, f"{k} 값이 올바르지 않습니다 ({v!r})")
        out[k] = v
    return out


def _lab_node(tid: str, nid: str) -> tuple[dict, dict]:
    t = A.load_topo(tid)
    if not t.get("eve"):
        raise HTTPException(403, "랩(PNET/EVE) 토폴로지에서만 장애를 낼 수 있습니다 (실장비 토폴로지는 거절)")
    n = next((x for x in t["nodes"] if x["id"] == nid), None)
    if not n:
        raise HTTPException(404, "노드가 없습니다")
    if not n.get("eve"):
        raise HTTPException(403, f"{n['name']}: 랩에서 가져온 노드가 아닙니다 (실장비일 수 있어 거절)")
    return t, n


def _fam_ok(n: dict) -> str:
    import agent as G
    f = G.fam(n)
    if f not in ("ios", "nxos"):
        raise HTTPException(400, f"{n['name']}: 장애 주입은 시스코 IOS · NX-OS 노드만 지원합니다 (감지한 종류: {f})")
    return f


@router.post("/api/train/inject/plan")
async def api_plan(req: Request):
    """읽기 전용 명령으로 노드의 값(인터페이스 · OSPF 프로세스 · BGP AS · 이웃)을 찾아 후보를 보여 줌. 아무것도 바꾸지 않음"""
    A.need(req, "admin")
    b = await A.jbody(req)
    t, n = _lab_node(str(b.get("tid") or ""), str(b.get("node") or ""))
    fam = _fam_ok(n)
    cmds = list(E.PAGER.get(fam, [])) + ["show ip interface brief", "show ip ospf | include Routing Process", "show ip bgp summary",
                                           "show ip eigrp neighbors", "show vlan brief"]
    out = await E.ssh_script(t["id"], n, cmds, per_line=12)
    host = (n.get("mgmt") or {}).get("host") or n.get("ip") or ""
    cand: dict = {"IF": [], "PID": [], "AS": [], "NBR": [], "VLAN": [], "IP": ["198.51.100.0"]}
    for l in out.splitlines():
        m = re.match(r"^(\S+)\s+(\d{1,3}(?:\.\d{1,3}){3})\s+\S+\s+\S+\s+up\s+up\b", l.strip())
        if m and m.group(2) != host and not m.group(1).lower().startswith(("loopback", "mgmt", "vlan")):
            cand["IF"].append(m.group(1))
        m = re.search(r'Routing Process "ospf (\d+)"', l)
        if m:
            cand["PID"].append(m.group(1))
        m = re.search(r"local AS number (\d+)", l)
        if m:
            cand["AS"].append(m.group(1))
        m = re.match(r"^(\d{1,3}(?:\.\d{1,3}){3})\s+\d+\s+\d+\s+\d+", l.strip())
        if m:
            cand["NBR"].append(m.group(1))
        m = re.search(r"EIGRP-IPv4 Neighbors for AS\((\d+)\)", l)
        if m and m.group(1) not in cand["AS"]:
            cand["AS"].append(m.group(1))
        m = re.match(r"^(\d{1,4})\s+\S+\s+active", l.strip())
        if m and 1 < int(m.group(1)) < 1002:
            cand["VLAN"].append(m.group(1))
    rows = []
    for s in X.SC.values():
        if not s["inject"]:
            continue
        need = s["inject"]["need"]
        rows.append({"scn": s["id"], "name": s["name"], "need": need, "ready": all(cand.get(k) or k == "IP" for k in need),
                     "suggest": {k: (cand.get(k) or [""])[0] for k in need}})
    return {"node": n["name"], "family": fam, "mgmt_host": host, "candidates": cand, "scenarios": rows,
            "warning": "관리 접속에 쓰는 인터페이스는 후보에서 뺐지만, 관리 경로가 주입한 장애에 걸리면 원복 명령이 실패할 수 있습니다. 랩에서만, 콘솔 접근이 가능한 상태에서 하세요"}


def _runs() -> list:
    return A.jread(RUNS_FILE, [])


def _save_run(r: dict):
    runs = [x for x in _runs() if x["id"] != r["id"]]
    runs.append(r)
    A.jwrite(RUNS_FILE, runs[-300:])


async def _run_one(u: str, tid: str, n: dict, sc: dict, params: dict, hold_s: int | None) -> dict:
    inj = sc["inject"]
    fam = _fam_ok(n)
    wrap_in = list(E.CFG_WRAP[fam][0])
    cmds = _build(inj["cmds"], params)
    rec = _build(inj["recover"], params)
    hold = int(hold_s or inj.get("hold", 45))
    hold = max(10, min(600, hold))
    run = {"id": uuid.uuid4().hex[:10], "tid": tid, "node": n["id"], "name": n["name"], "scn": sc["id"], "params": params, "by": u,
           "start": time.time(), "status": "running", "cmds": cmds, "recover": rec, "labels": [], "cases": [], "syslog_seen": 0}
    _save_run(run)
    A.audit(u, "장애 주입 시작", f"{n['name']} · {sc['name']}", scn=sc["id"], cmds=cmds)
    await A.emit(tid, "", n["id"], "info", f"[장애 주입] {sc['name']} 시작 (랩 학습용)", n["name"], key="brain")
    t0 = time.time()
    pager = list(E.PAGER.get(fam, []))
    # 'write memory' 는 일부러 넣지 않음: 재부팅하면 원래 설정으로 돌아옴
    try:
        await E.ssh_script(tid, n, pager + wrap_in + cmds + ["end"], per_line=15)
        run["injected"] = time.time()
        await asyncio.sleep(hold)
    except Exception as e:
        run["error"] = str(e)[:200]
    finally:
        try:
            await E.ssh_script(tid, n, pager + wrap_in + rec + ["end"], per_line=15)
            run["recovered"] = time.time()
        except Exception as e:
            run["recover_error"] = str(e)[:200]
    if run.get("recover_error"):
        run["status"] = "recover_failed"
        await A.emit(tid, "", n["id"], "warn", f"[장애 주입] {n['name']} 원복 실패: 장비에서 직접 확인하세요 → {', '.join(rec)}", n["name"], key="brain")
    else:
        run["status"] = "error" if run.get("error") else "done"
    A.audit(u, "장애 주입 종료", f"{n['name']} · {sc['name']} · {run['status']}", ok=run["status"] == "done")
    await asyncio.sleep(max(5, min(90, int(inj.get("settle", 45)))))
    # 정답표 붙이기: 주입 시간대에 이 노드에서 생긴 사례에 시나리오 이름과 원인 · 조치 · 예방을 달음
    lab = re.compile(sc["lab"], re.I) if isinstance(sc["lab"], str) else sc["lab"]
    for cs in B.M.cases:
        if cs.get("tid") == tid and cs.get("node") == n["id"] and cs.get("src") == "live" and B._epoch(cs["t"]) >= t0 - 1:
            if not lab.search(cs.get("msg", "")):
                continue
            cs.update({"lab": sc["id"], "cause": cs.get("cause") or sc["cause"], "action": cs.get("action") or sc["action"],
                       "prevent": cs.get("prevent") or sc["prevent"]})
            run["cases"].append(cs["id"])
            run["labels"].append({"t": B._epoch(cs["t"]), "host": n["name"], "scn": sc["id"], "peer": False})
    run["syslog_seen"] = sum(1 for t_, h, _m in list(_recent) if t_ >= t0 and h.lower() == n["name"].lower())
    if run["labels"]:
        B.M.dirty = True
        B.M.save()
    elif run["status"] == "done":
        run["status"] = "no_signal"
        run["hint"] = ("장애는 냈지만 FabricOps 에 장애 알람 · syslog 가 오지 않았습니다. 노드에 `logging host <FabricOps IP>`, `logging trap informational`, "
                       "`service timestamps log datetime msec` 를 설정했는지 확인하세요") if not run["syslog_seen"] else "syslog 는 왔지만 장애로 분류된 줄이 없었습니다"
    run["end"] = time.time()
    _save_run(run)
    return run


@router.post("/api/train/inject")
async def api_inject(req: Request):
    u = A.need(req, "admin")
    A.rate(u, "train-inject", 20)
    b = await A.jbody(req)
    if str(b.get("confirm") or "") != "LAB":
        raise HTTPException(400, "확인 문구 LAB 을 입력해야 합니다 (랩 노드에만 장애를 냅니다)")
    t, n = _lab_node(str(b.get("tid") or ""), str(b.get("node") or ""))
    sc = X.SC.get(str(b.get("scn") or ""))
    if not sc or not sc["inject"]:
        raise HTTPException(400, "주입할 수 있는 시나리오가 아닙니다")
    params = _check_params(sc, b.get("params") or {})
    if RUNNING["campaign"] or n["id"] in RUNNING["nodes"]:
        raise HTTPException(409, "이미 주입 중입니다 (한 번에 하나씩)")
    RUNNING["nodes"].add(n["id"])
    try:
        return await _run_one(u, t["id"], n, sc, params, b.get("hold"))
    finally:
        RUNNING["nodes"].discard(n["id"])


@router.post("/api/train/campaign")
async def api_campaign(req: Request):
    """여러 시나리오를 차례로 (사이에 쉬는 시간). 중지 버튼으로 다음 항목부터 멈춤"""
    u = A.need(req, "admin")
    A.rate(u, "train-campaign", 6)
    b = await A.jbody(req)
    if str(b.get("confirm") or "") != "LAB":
        raise HTTPException(400, "확인 문구 LAB 을 입력해야 합니다")
    if RUNNING["campaign"] or RUNNING["nodes"]:
        raise HTTPException(409, "이미 주입 중입니다")
    tid = str(b.get("tid") or "")
    items = []
    for it in (b.get("items") or [])[:60]:
        t, n = _lab_node(tid, str(it.get("node") or ""))
        sc = X.SC.get(str(it.get("scn") or ""))
        if not sc or not sc["inject"]:
            raise HTTPException(400, f"주입할 수 없는 시나리오: {it.get('scn')}")
        items.append((n, sc, _check_params(sc, it.get("params") or {})))
    if not items:
        raise HTTPException(400, "항목이 없습니다")
    rounds = max(1, min(10, int(b.get("rounds") or 1)))
    gap = max(30, min(1800, int(b.get("gap_s") or 120)))
    camp = {"id": uuid.uuid4().hex[:8], "total": len(items) * rounds, "done": 0, "runs": [], "state": "running", "by": u}
    RUNNING.update(campaign=camp, stop=False)
    A.audit(u, "장애 주입 캠페인 시작", f"{len(items)}건 × {rounds}회", total=camp["total"])

    async def go():
        try:
            for _ in range(rounds):
                for n, sc, params in items:
                    if RUNNING["stop"]:
                        camp["state"] = "stopped"
                        return
                    RUNNING["nodes"].add(n["id"])
                    try:
                        r = await _run_one(u, tid, n, sc, params, None)
                        camp["runs"].append({"id": r["id"], "scn": sc["id"], "name": n["name"], "status": r["status"]})
                        if r["status"] == "recover_failed":
                            camp["state"] = "halted"   # 원복 실패 시 더 진행하지 않음
                            return
                    except Exception as e:
                        camp["runs"].append({"scn": sc["id"], "name": n["name"], "status": "error", "error": f"실행 실패 ({type(e).__name__})"})
                        A.audit(u, "장애 주입 실패", f"{n['name']}: {A.redact(str(e))[:200]}", False)
                    finally:
                        RUNNING["nodes"].discard(n["id"])
                    camp["done"] += 1
                    await asyncio.sleep(gap)
            camp["state"] = "done"
        finally:
            A.audit(u, "장애 주입 캠페인 종료", camp["state"], done=camp["done"])
            RUNNING["campaign"] = None
            RUNNING["last"] = camp
    asyncio.create_task(go())
    return camp


@router.post("/api/train/stop")
async def api_stop(req: Request):
    A.need(req, "admin")
    RUNNING["stop"] = True
    return {"ok": True, "note": "현재 진행 중인 주입은 원복까지 마친 뒤 멈춥니다"}


@router.get("/api/train/runs")
async def api_runs(req: Request):
    A.need(req, "operator")
    camp = RUNNING["campaign"] or RUNNING.get("last")
    runs = sorted(_runs(), key=lambda r: -r["start"])[:100]
    return {"runs": [{k: v for k, v in r.items() if k not in ("labels",)} for r in runs], "campaign": camp, "busy": bool(RUNNING["campaign"] or RUNNING["nodes"])}


@router.get("/api/train/syslog-help")
async def api_help(req: Request, host: str = ""):
    A.need(req)
    h = host or "<FabricOps 서버 IP>"
    return {"cisco": [f"logging host {h}", "logging trap informational", "service timestamps log datetime msec", "logging source-interface <관리 인터페이스>"],
            "note": "syslog 는 UDP 로 옵니다. FabricOps 의 SYSLOG_PORT 와 방화벽 허용을 확인하세요"}


A.EXT_START.append(timeline_loop)
A.app.include_router(router)
