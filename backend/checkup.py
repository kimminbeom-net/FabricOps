"""FabricOps · 정기점검: 등록한 장비 전체에 조회 명령을 실행해 상태를 판정하고, 지난 점검과 비교해 저장한다.

- 명령과 판정 기준은 health.py. 여기서는 접속 · 저장 · 비교 · 확인 표시만 한다.
- 원문은 장비마다 따로 압축 · 암호화해 두고, 화면에는 비밀 값을 가려서 보여 준다.
- 결과: data/checkups/<토폴로지>/<점검>/meta.chk 와 장비별 .raw
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import re
import shutil
import time
import uuid
import zlib
from datetime import datetime

from fastapi import APIRouter, HTTPException, Request

import agent as G
import app as A
import ext as E
import field as FT
import health as H
import jobs as J
import sites as F

router = APIRouter()
ROOT = A.DATA / "checkups"
OPT = A.DATA / "checkup.json"                          # {토폴로지: {기준값}}
KEEP, KEEP_RAW = 200, 24                               # 결과는 200번, 원문은 최근 24번까지
E.PAGER.setdefault("aoscx", ["no page"])
MARKS = {"known": "알고 있음", "fixed": "조치함", "plan": "조치 예정"}


def famx(n: dict) -> str:
    """점검용 장비 종류. AOS-CX 는 다른 기능에서 Cisco 식으로 다루지만 상태 명령은 다름"""
    if re.search(r"(?i)aos-?cx|arubaos-cx", n.get("os") or ""):
        return "aoscx"
    f = G.fam(n)
    return f if f in H.CMDS else ""


def limits(tid: str) -> dict:
    v = A.jread(OPT, {}).get(tid)
    return {**H.LIMITS, **{k: x for k, x in (v if isinstance(v, dict) else {}).items() if k in H.LIMITS}}


async def gather(tid: str, n: dict, f: str) -> tuple[dict, dict, set]:
    """(이름 -> 출력, 이름 -> 쓴 명령, 끝까지 못 받은 이름). 장비가 모르는 명령은 다음 후보로 한 번 더, 그래도 안 되면 뺌"""
    raw, used, cut, todo = {}, {}, set(), {k: list(v) for k, v in H.CMDS[f].items()}
    for _ in range(2):
        pick = {k: v.pop(0) for k, v in todo.items() if v}
        if not pick:
            break
        cmds = list(dict.fromkeys(pick.values()))
        outs = dict(zip(cmds, await FT._run_each(tid, n, f, cmds, 90, bad := set())))
        for k, c in pick.items():
            if not H.unsupported(outs[c]):
                raw[k], used[k] = outs[c], c
                todo.pop(k)
                if c in bad:
                    cut.add(k)
    if not any((x or "").strip() for x in raw.values()):
        raise HTTPException(502, "명령을 보냈지만 결과를 읽지 못했습니다. 장비 종류(OS)와 계정 권한을 확인하세요")
    return raw, used, cut


# ================================================================ 저장
def _dir(tid: str, cid: str = ""):
    d = A.inside(ROOT, A.safe_id(tid), *([A.safe_id(cid)] if cid else []))
    return d


def _rawp(tid: str, cid: str, nid: str):
    return _dir(tid, cid) / (hashlib.sha256(nid.encode()).hexdigest()[:20] + ".raw")


def half(items: dict, cut: set) -> None:
    """출력이 끝까지 오지 않은 항목은 정상으로 두지 않음 (못 받은 뒷부분에 문제가 있을 수 있음)"""
    for k, x in items.items():
        if x["st"] in ("ok", "none") and cut & set(SRC.get(k, [])):
            items[k] = H.item("unk", x.get("val", ""), "장비 출력이 끝까지 오지 않았습니다. 이 장비만 다시 점검하세요")


def raw_write(tid: str, cid: str, nid: str, raw: dict) -> None:
    A.bk_write(_rawp(tid, cid, nid), base64.b85encode(zlib.compress(json.dumps(raw, ensure_ascii=False).encode("utf-8"), 6)).decode())


def raw_read(tid: str, cid: str, nid: str) -> dict:
    p = _rawp(tid, cid, nid)
    try:
        return json.loads(zlib.decompress(base64.b85decode(A.bk_read(p)))) if p.exists() else {}
    except (ValueError, zlib.error):
        return {}


def busy(d: dict) -> bool:
    """지금 돌고 있는 점검인지. 프로그램이 꺼져서 끝나지 못한 점검은 state 가 run 이어도 False"""
    return d.get("state") == "run" and J.running("checkup", d["tid"]) is not None


def save(d: dict) -> None:
    p = _dir(d["tid"], d["id"])
    p.mkdir(parents=True, exist_ok=True)
    tmp = p / "meta.tmp"
    A.bk_write(tmp, json.dumps(d, ensure_ascii=False))
    tmp.replace(p / "meta.chk")


def read(tid: str, cid: str) -> dict:
    p = _dir(tid, cid) / "meta.chk"
    if not p.exists():
        raise HTTPException(404, "점검 결과가 없습니다")
    try:
        d = json.loads(A.bk_read(p))
        if d.get("state") == "run" and not busy(d):    # 점검하다가 프로그램이 꺼짐: 끝난 장비까지만 있는 결과로
            d["state"] = "stop"
        return d
    except ValueError:
        raise HTTPException(500, "점검 결과를 읽지 못했습니다 (암호 키가 바뀌었을 수 있음)")


def all_ids(tid: str) -> list[str]:
    d = _dir(tid)
    return sorted((x.name for x in d.iterdir() if (x / "meta.chk").exists()), reverse=True) if d.exists() else []


def prune(tid: str) -> None:
    for x in _dir(tid).iterdir() if _dir(tid).exists() else []:       # 결과 파일 없이 원문만 남은 폴더 (점검 도중 꺼짐)
        if x.is_dir() and not (x / "meta.chk").exists() and time.time() - x.stat().st_mtime > 86400:
            shutil.rmtree(x, ignore_errors=True)
    for i, cid in enumerate(all_ids(tid)):
        if i >= KEEP:
            shutil.rmtree(_dir(tid, cid), ignore_errors=True)
        elif i >= KEEP_RAW:
            for p in _dir(tid, cid).glob("*.raw"):
                p.unlink(missing_ok=True)


def tally(d: dict) -> dict:
    """장비 수를 판정별로. 사람이 '알고 있음' · '조치함' 으로 표시한 항목은 정상으로 셈"""
    c = {"bad": 0, "warn": 0, "ok": 0, "unk": 0, "err": 0}
    for nid, n in d["nodes"].items():
        if n.get("err"):
            c["err"] += 1
            continue
        mk = d.get("marks", {}).get(nid, {})
        w = H.worst("ok" if mk.get(k, {}).get("st") in ("known", "fixed") else x["st"] for k, x in n["items"].items())
        c[w if w in c else "unk"] += 1                 # 읽은 항목이 하나도 없으면 정상이 아니라 못 읽음
    return c


def meta(d: dict) -> dict:
    return {k: d.get(k) for k in ("id", "t", "end", "title", "by", "note", "state")} | {"n": len(d["nodes"]), "tally": tally(d)}


def last_with(tid: str, nid: str, before: str = "") -> tuple[dict, dict]:
    """이 장비를 제대로 읽은 가장 최근 점검 (결과, 원문)"""
    for cid in all_ids(tid):
        if before and cid >= before:
            continue
        try:
            d = read(tid, cid)
        except HTTPException:
            continue
        if d["nodes"].get(nid) and not d["nodes"][nid].get("err"):
            return d, raw_read(tid, cid, nid)
    return {}, {}


def _sig(x: dict) -> str:
    """같은 문제인지 볼 지문: 숫자를 뺀 내용"""
    return re.sub(r"\d+", "#", x["st"] + "|" + "|".join(sorted(x.get("rows") or [])))


# ================================================================ 실행
async def run(tid: str, ids: list[str], title: str, user: str, backup: bool) -> dict:
    t, lim = A.load_topo(tid), limits(tid)
    ns = [n for n in t["nodes"] if A.managed(n) and (not ids or n["id"] in set(ids))][:500]
    if not ns:
        raise HTTPException(400, "점검할 장비를 고르세요")
    cid = f"{datetime.now():%Y%m%d-%H%M%S}-{uuid.uuid4().hex[:4]}"
    d = {"id": cid, "tid": tid, "t": A.now_iso(), "end": "", "title": (title or f"{datetime.now().year}년 {datetime.now().month}월 정기점검")[:120], "by": user, "lim": lim, "nodes": {}, "marks": {}, "note": "", "state": "run"}
    vers, wrote = {}, [0.0]

    async def keep():
        """끝난 장비까지 저장. 점검하다가 프로그램이 꺼져도 결과가 남게 (자주 쓰지 않도록 5초에 한 번)"""
        if time.time() - wrote[0] > 5:
            wrote[0] = time.time()
            await asyncio.to_thread(save, {**d, "nodes": {k: v for k, v in d["nodes"].items() if v["items"] or v.get("end")}, "marks": dict(d["marks"])})

    async def each(n):
        f = famx(n)
        r = {"name": n["name"], "vendor": n.get("vendor", ""), "model": n.get("model", ""), "os": n.get("os", ""), "site": n.get("site", ""), "fam": f, "t": A.now_iso(), "items": {}, "err": "점검을 끝내지 못했습니다 (시간 초과)"}      # 끝까지 가면 지움
        d["nodes"][n["id"]] = r
        try:
            if not f:
                raise HTTPException(400, f"이 장비 종류({n.get('os') or '미지정'})는 아직 점검하지 못합니다")
            raw, used, cut = await gather(tid, n, f)
        except Exception as e:
            r["err"], r["end"] = F.why(e)[:300], True
            await keep()
            return False
        pd, prev = await asyncio.to_thread(last_with, tid, n["id"], cid)
        gap = 0.0
        if pd:
            gap = max(0.0, time.time() - datetime.fromisoformat(pd["nodes"][n["id"]].get("t") or pd["t"]).timestamp())
            r["prev"] = {"id": pd["id"], "t": pd["t"], "title": pd["title"]}
        items = await asyncio.to_thread(H.judge, f, raw, prev, gap, lim)
        half(items, cut)
        r["cmds"] = used
        await asyncio.to_thread(lambda: (_dir(tid, cid).mkdir(parents=True, exist_ok=True), raw_write(tid, cid, n["id"], raw)))
        r["items"], r["err"], r["end"] = items, "", True
        v = E.parse_ver(raw.get("ver") or "")
        if v:
            r["ver"] = vers[n["id"]] = v
        for k, x in r["items"].items():                # 지난번에 '알고 있음' 으로 표시한 것과 같은 내용이면 표시를 이어 감
            m = pd.get("marks", {}).get(n["id"], {}).get(k) if pd else None
            if m and m["st"] in ("known", "plan") and x["st"] in ("warn", "bad") and _sig(x) == _sig(pd["nodes"][n["id"]]["items"].get(k, {"st": ""})):
                d["marks"].setdefault(n["id"], {})[k] = {**m, "carry": True}
        if backup:
            try:
                b = await A.do_backup(tid, t, n, user)
                r["bk"] = {k: b[k] for k in ("name", "changed", "add", "rem")}
            except Exception as e:
                r["bk"] = {"err": str(getattr(e, "detail", e))[:200]}
        await keep()
        return True

    def finish(j):
        d["end"], d["state"] = A.now_iso(), "stop" if j["_stop"] else "done"
        if not any(not n.get("err") for n in d["nodes"].values()) and not d["nodes"]:
            raise HTTPException(409, j["err"] or "점검한 장비가 없습니다")
        save(d)
        prune(tid)
        if vers:
            db = A.jread(E.VER_FILE, {})
            for k, v in vers.items():
                db.setdefault(tid, {})[k] = {"ver": v, "src": "장비", "t": A.now_iso()}
            A.jwrite(E.VER_FILE, db)
        c = tally(d)
        A.audit(user, "정기점검", d["title"], tid=tid, id=cid, n=len(d["nodes"]), bad=c["bad"], warn=c["warn"], fail=c["err"])
        return cid
    return J.start("checkup", tid, user, ns, each, finish)


# ================================================================ API
@router.get("/api/checkup/{tid}")
async def ck_list(tid: str, req: Request):
    A.need(req)
    t = A.load_topo(tid)

    def rd():
        out = []
        for cid in all_ids(tid):
            try:
                m = A.bk_memo(_dir(tid, cid) / "meta.chk", lambda s: meta(json.loads(s)))
            except (ValueError, OSError):
                continue
            if m["state"] != "run":
                out.append(m)
            elif not J.running("checkup", tid):        # 점검하다가 프로그램이 꺼진 것. 지금 돌고 있는 점검은 진행 상황으로 보여 줌
                out.append({**m, "state": "stop"})
        return out
    dev = [{"id": n["id"], "ok": bool(famx(n)), "cred": bool(A.stored_cred(tid, n["id"]).get("username")) or (n.get("mgmt") or {}).get("proto") == "telnet" and bool(t.get("eve"))} for n in t["nodes"] if A.managed(n)]
    return {"list": await asyncio.to_thread(rd), "job": J.pub(J.running("checkup", tid)), "lim": limits(tid), "items": [{"k": k, "name": n, "hint": H.HINT[k]} for k, n in H.ITEMS],
            "total": len(dev), "nocred": len([x for x in dev if not x["cred"]]), "unsup": len([x for x in dev if not x["ok"]])}


@router.post("/api/checkup/{tid}/run")
async def ck_run(tid: str, req: Request):
    u = A.need(req, "operator")
    A.rate(u, "checkup", 12)
    A.load_topo(tid)
    F.gate(tid)
    b = await A.jbody(req)
    return await run(tid, [str(x) for x in b.get("nodes") or []], str(b.get("title") or "").strip(), u, b.get("backup") is True)


@router.put("/api/checkup-opts/{tid}")
async def ck_opts(tid: str, req: Request):
    u = A.need(req, "operator")
    A.load_topo(tid)
    b = await A.jbody(req)
    v = {k: A.num(b.get(k), *H.LIMIT_RANGE[k], H.LIMITS[k], "기준값") for k in H.LIMITS}
    for a, z, nm in (("cpu_w", "cpu_b", "CPU"), ("mem_w", "mem_b", "메모리")):
        if v[a] > v[z]:
            raise HTTPException(400, f"{nm}: 확인 기준이 이상 기준보다 클 수 없습니다")
    db = A.jread(OPT, {})
    db[tid] = v
    A.jwrite(OPT, db)
    A.audit(u, "점검 기준 변경", tid, **v)
    return v


@router.get("/api/checkup/{tid}/{cid}")
async def ck_get(tid: str, cid: str, req: Request):
    A.need(req)
    A.load_topo(tid)
    d = await asyncio.to_thread(read, tid, cid)
    ids = all_ids(tid)
    return {**d, "tally": tally(d), "raw": ids.index(cid) < KEEP_RAW if cid in ids else False}


@router.get("/api/checkup/{tid}/{cid}/raw")
async def ck_raw(tid: str, cid: str, req: Request, node: str = "", k: str = ""):
    A.need(req, "operator")
    A.load_topo(tid)
    read(tid, cid)
    raw = await asyncio.to_thread(raw_read, tid, cid, node[:200])
    if not raw:
        raise HTTPException(404, "원문이 없습니다 (오래된 점검은 결과만 남깁니다)")
    d = read(tid, cid)["nodes"].get(node, {})
    want = SRC.get(k) or list(raw)
    return {"out": [{"cmd": d.get("cmds", {}).get(s, s), "txt": A.mask_cfg(raw[s])[:400000]} for s in dict.fromkeys(want) if s in raw]}


# 항목마다 어떤 출력을 보고 판단했는지 (원문 보기)
SRC = {"up": ["ver", "boot", "cpu"], "cpu": ["cpu", "re", "ver"], "mem": ["mem", "re", "cpu", "ver"], "power": ["env_p", "env"], "fan": ["env_f", "env"], "temp": ["env_t", "env"], "alarm": ["alarm", "alarm2", "env"],
       "ha": ["stack", "ring", "vpc", "mlag", "fo", "vsx"], "gw": ["hsrp", "vrrp"], "po": ["po"], "ospf": ["ospf"], "bgp": ["bgp"], "errdis": ["ifs"], "err": ["ifs"], "lost": ["ifs"], "optic": ["optic"],
       "ntp": ["ntp"], "saved": ["saved"], "disk": ["disk"], "log": ["log"]}


@router.put("/api/checkup/{tid}/{cid}")
async def ck_put(tid: str, cid: str, req: Request):
    """제목 · 총평 · 항목별 확인 표시 (판정 자체는 바꿀 수 없음)"""
    u = A.need(req, "operator")
    A.load_topo(tid)
    b = await A.jbody(req)
    d = read(tid, cid)
    if busy(d):
        raise HTTPException(409, "점검이 아직 끝나지 않았습니다")
    if "title" in b:
        d["title"] = str(b["title"] or "").strip()[:120] or d["title"]
    if "note" in b:
        d["note"] = str(b["note"] or "")[:4000]
    m = b.get("mark")
    if m is not None:
        if not isinstance(m, dict) or str(m.get("node")) not in d["nodes"] or m.get("k") not in H.NAME or m.get("st") not in ("", *MARKS):
            raise HTTPException(400, "확인 표시 형식을 확인하세요")
        box = d["marks"].setdefault(str(m["node"]), {})
        if m["st"]:
            box[m["k"]] = {"st": m["st"], "note": str(m.get("note") or "")[:500], "by": u, "t": A.now_iso()}
        else:
            box.pop(m["k"], None)
    save(d)
    A.audit(u, "점검 결과 수정", d["title"])
    return {**meta(d), "marks": d["marks"]}


@router.delete("/api/checkup/{tid}/{cid}")
async def ck_del(tid: str, cid: str, req: Request):
    u = A.need(req, "operator")
    A.load_topo(tid)
    d = read(tid, cid)
    if d["by"] != u and A.who(req)[1] != "admin":
        raise HTTPException(403, "점검한 사람이나 관리자만 지울 수 있습니다")
    if busy(d):
        raise HTTPException(409, "점검이 아직 끝나지 않았습니다. 먼저 멈추세요")
    await asyncio.to_thread(shutil.rmtree, _dir(tid, cid), True)
    A.audit(u, "점검 결과 삭제", d["title"])
    return {"ok": True}
