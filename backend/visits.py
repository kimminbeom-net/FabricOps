"""FabricOps · 방문 기록: 고객사에 한 번 다녀온 일을 한 건으로 묶는다.

방문을 시작하고 끝내기만 하면, 그 사이에 접속한 장비 · 입력한 명령 · 바뀐 설정 · 점검 · 변경 작업 · 장애를 작업 기록과 콘솔 기록에서 모아 보여 준다.
- 시작할 때와 끝낼 때 장비 상태를 저장해 두면(선택) 무엇이 달라졌는지도 함께 남는다.
- 콘솔 원본 기록은 180일 뒤 지워지므로, 방문을 끝낼 때 모은 결과를 따로 암호화해 저장한다.
- 명령에 들어 있는 비밀번호 · 커뮤니티 · 키는 가린다.
"""
from __future__ import annotations

import asyncio
import json
import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Request

import app as A
import ext as E
import field as FT
import jobs as J
import sites as F

router = APIRouter()
ROOT = A.DATA / "visits"
KEYS = ["if", "nbr", "ospf", "bgp", "hsrp", "po", "stp", "vlan", "ver", "cfg"]      # 방문 앞뒤로 저장할 상태 (경로 · MAC 처럼 늘 바뀌는 것은 뺌)


# ================================================================ 저장
def _dir(tid: str):
    return A.inside(ROOT, A.safe_id(tid))


def save(v: dict) -> None:
    d = _dir(v["tid"])
    d.mkdir(parents=True, exist_ok=True)
    tmp = d / f"{v['id']}.tmp"
    A.bk_write(tmp, json.dumps(v, ensure_ascii=False))
    tmp.replace(d / f"{v['id']}.vis")


def read(tid: str, vid: str) -> dict:
    p = A.inside(_dir(tid), f"{A.safe_id(vid)}.vis")
    if not p.exists():
        raise HTTPException(404, "방문 기록이 없습니다")
    try:
        return json.loads(A.bk_read(p))
    except ValueError:
        raise HTTPException(500, "방문 기록을 읽지 못했습니다 (암호 키가 바뀌었을 수 있음)")


def _brief(txt: str) -> dict:
    v = json.loads(txt)
    return {**{k: x for k, x in v.items() if k not in ("sum", "notes", "result")}, "meta": meta(v)}


def every(tid: str) -> list[dict]:
    """목록에 쓸 요약만 (모아 둔 명령 · 설정은 빼고)"""
    out = []
    d = _dir(tid)
    for p in sorted(d.glob("*.vis"), reverse=True) if d.exists() else []:
        try:
            out.append(A.bk_memo(p, _brief))
        except (ValueError, OSError):
            continue
    return out


def current(user: str) -> dict | None:
    """이 사용자가 지금 진행 중인 방문 (가장 최근 것)"""
    best = None
    for d in ROOT.iterdir() if ROOT.exists() else []:
        if d.is_dir():
            for v in every(d.name):
                if v["status"] == "open" and v["by"] == user and (not best or v["start"] > best["start"]):
                    best = v
    return best


def meta(v: dict) -> dict:
    s = v.get("sum") or {}
    return {k: v.get(k) for k in ("id", "tid", "title", "by", "start", "end", "status", "contact")} | {"todo": len([x for x in v.get("todo", []) if not x.get("done")]), "devs": len(s.get("devs") or []),
                                                                                                "cfgs": len([x for x in s.get("devs") or [] if x.get("cfg", {}).get("add") or x.get("cfg", {}).get("rem")])}


# ================================================================ 콘솔 기록에서 입력한 명령 찾기
PROMPT = re.compile(r"^(?:\[edit[^\]]*\]\s*)?[<\[]?(?P<h>[A-Za-z0-9][\w.\-@/:~]{0,62}?)(?P<m>\s?\([\w.\-/ ]{1,40}\)|-[\w/.\-]{1,40}(?=\]))?\s?(?P<e>[#>\]$%])\s?(?P<c>\S.*)$")
NOTCMD = re.compile(r"^(\?|y|n|yes|no|--More--|\^C|\^Z)$", re.I)
QUIET = re.compile(r"(?i)^(terminal (length|width)\b|term (len|wid)|screen-length|no page|set cli|exit|quit|end|logout|enable|en|conf(ig(ure)?)?( t(er(m(inal)?)?)?)?|system-view|sys|return|undo t m)$|^(terminal length|screen-length)")


def plain(txt: str) -> list[str]:
    """터미널 기록을 사람이 보던 줄로: 색 · 커서 코드와 지운 글자를 정리"""
    out = []
    txt = re.sub(r"\x1b\][^\x07]*\x07|\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b[=>()][0B]?", "", txt).replace("\r\n", "\n").replace("\x07", "").replace("\x00", "")
    for raw in txt.split("\n"):
        line: list[str] = []
        i = 0
        for ch in raw:
            if ch == "\b":
                i = max(0, i - 1)
            elif ch == "\r":
                i = 0
            else:
                if i < len(line):
                    line[i] = ch
                else:
                    line.append(ch)
                i += 1
        out.append("".join(line).rstrip())
    return out


def tabbed(a: str, b: str) -> bool:
    """a 를 치다가 Tab 을 눌러 b 가 된 것인지. 숫자는 자동 완성되지 않으므로 gi1/0/1 다음의 gi1/0/10 은 다른 명령"""
    x, y = a.lower().split(), b.lower().split()
    return bool(x) and len(x) <= len(y) and x != y and not re.search(r"\d", x[-1]) and all(q.startswith(p) for p, q in zip(x, y))


def commands(txt: str) -> list[dict]:
    """[{cmd, cfg}] 입력한 명령. cfg: 설정 모드에서 넣은 줄. Tab 자동 완성으로 다시 그려진 줄과 ? 도움말은 뺌"""
    L, out, last = plain(txt[-3_000_000:]), [], None
    host = ""
    for i, l in enumerate(L):
        m = PROMPT.match(l)
        if not m or len(l) > 600:
            last = None if l.strip() else last
            continue
        if not host:
            host = m["h"].split("@")[-1]
        if m["h"].split("@")[-1].lower() != host.lower():        # 이름을 바꾼 경우(hostname)만 따라감. 출력에 섞인 '값> 글자' 는 명령이 아님
            if out and re.match(r"(?i)^(hostname|sysname|set system host-name|switchname)\s+" + re.escape(m["h"].split("@")[-1]) + r"\s*$", out[-1]["raw"]):
                host = m["h"].split("@")[-1]
            else:
                continue
        c = re.sub(r"\s+", " ", m["c"]).strip()
        cfg = bool(m["m"]) or m["e"] == "]" or l.startswith("[edit") or bool(m["e"] == "#" and i and L[i - 1].startswith("[edit"))
        if last == i - 1 and out and tabbed(out[-1]["raw"], c):                # 바로 앞줄이 덜 친 같은 명령 (Tab)
            out.pop()
        last = i
        if NOTCMD.match(c) or c.endswith("?"):
            if c.endswith("?"):
                last = None
            continue
        out.append({"raw": c, "cfg": cfg})
    res = []
    for x in out:
        if QUIET.match(x["raw"]):
            continue
        res.append({"cmd": A.mask_cfg(x["raw"])[:300], "cfg": x["cfg"]})
    return res[:2000]


# ================================================================ 모으기
def _dt(s: str) -> datetime:
    d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def audit_between(a: datetime, b: datetime) -> list[dict]:
    """작업 기록에서 그 시간대만. 뒤에서부터 읽어 오래된 줄은 보지 않음"""
    out = []
    for l in A.audit_rev():
        try:
            r = json.loads(l)
            t = _dt(r["t"])
        except (ValueError, KeyError):
            continue
        if t < a - timedelta(seconds=1):
            break
        if t <= b + timedelta(seconds=1):
            out.append(r)
    return out[::-1]


HIDE = {"로그인", "로그아웃", "콘솔 종료", "시리얼 콘솔 종료", "비밀번호 변경", "방문 시작", "방문 기록 수정", "상태 저장 (조회)", "점검 결과 수정", "초기 설정 표준값 저장", "Ping"}


def _cfg_at(tid: str, nid: str, a: datetime, b: datetime) -> dict:
    """설정 백업에서 방문 전 · 후를 골라 비교. 방문 전 백업이 없으면 방문 중 첫 백업(변경 관리의 사전 백업)을 기준으로"""
    try:
        d = A.bk_dir(tid, nid)
    except HTTPException:
        return {}
    pre, mid = None, []
    for p in sorted(d.glob("*.txt")):
        try:
            t = datetime.strptime(p.stem, "%Y%m%d-%H%M%S").astimezone()
        except ValueError:
            continue
        if t < a - timedelta(seconds=1):
            pre = p
        elif t <= b + timedelta(minutes=2):
            mid.append(p)
    if not mid:
        return {}
    base = pre or (mid[0] if len(mid) > 1 else None)
    if not base:
        return {}
    r = FT.compare("cfg", A.bk_read(base), A.bk_read(mid[-1]))
    return {"a": base.stem, "b": mid[-1].stem, "add": len(r["new"]), "rem": len(r["gone"]), "diff": A.mask_cfg("\n".join(r["diff"][:500])).split("\n") if r["diff"] else []}


def _snap_cfg(sa: dict, sb: dict, nid: str) -> dict:
    x, y = (s.get("nodes", {}).get(nid, {}).get("data", {}).get("cfg") for s in (sa, sb))
    if not x or not y:
        return {}
    r = FT.compare("cfg", x, y)
    return {"a": "방문 시작", "b": "방문 끝", "add": len(r["new"]), "rem": len(r["gone"]), "diff": A.mask_cfg("\n".join(r["diff"][:500])).split("\n") if r["diff"] else []}


def collect(v: dict) -> dict:
    """방문 한 건의 내용. 끝난 방문은 저장해 둔 것을 씀"""
    a = _dt(v["start"])
    b = _dt(v["end"]) if v.get("end") else datetime.now(timezone.utc)
    t = A.load_topo(v["tid"])
    names = {n["id"]: n["name"] for n in t["nodes"]}
    byname = {n["name"]: n["id"] for n in t["nodes"]}
    dev: dict[str, dict] = {}
    line, people, ends = [], set(), {}

    def dv(k, nm):
        return dev.setdefault(k, {"id": k, "name": nm, "sess": [], "cmds": [], "sec": 0})
    rows = [r for r in audit_between(a, b) if r.get("tid") == v["tid"] and r.get("user") not in ("system", None)]
    for r in rows:
        if r["action"] in ("콘솔 종료", "시리얼 콘솔 종료") and r.get("log"):
            ends[r["log"]] = int(r.get("seconds") or 0)
    for r in rows:
        people.add(r["user"])
        nid = r.get("node") or byname.get(r.get("target", "")) or ""
        if r["action"].startswith(("콘솔 접속", "시리얼 콘솔 접속")):
            if not r.get("ok"):
                continue
            ser = r["action"].startswith("시리얼")
            x = dv("serial:" + r["target"] if ser else nid or r["target"], f"콘솔 케이블 ({r['target']})" if ser else names.get(nid, r["target"]))
            sec = ends.get(r.get("log", ""))
            x["sess"].append({"t": r["t"], "by": r["user"], "sec": sec, "kind": "콘솔 케이블" if ser else "텔넷" if "telnet" in r["action"] else "SSH"})
            x["sec"] += sec or 0
            try:
                p = A.inside(A.DATA / "sessions", A.safe_id(r.get("log") or ""))
                if p.exists():
                    x["cmds"] += commands(A.bk_read(p))
            except HTTPException:
                pass
            line.append({"t": r["t"], "by": r["user"], "what": "콘솔 접속", "who": x["name"], "more": f"{(sec or 0) // 60}분 {(sec or 0) % 60}초" if sec is not None else "접속 중"})
        elif r["action"] not in HIDE:
            if nid and r["action"].startswith(("설정 백업", "장비 메모")):
                dv(nid, names.get(nid, r["target"]))
            line.append({"t": r["t"], "by": r["user"], "what": r["action"], "who": r.get("target", "") if r.get("target") != v["tid"] else "", "more": "" if r.get("ok", True) else "실패"})
    for x in E.col_all("chg"):                         # 변경 관리에서 실행한 작업
        if x.get("tid") == v["tid"]:
            for run in x.get("runs") or []:
                if a <= _dt(run["t"]) <= b:
                    for nid, q in (run.get("results") or {}).items():
                        dv(nid, names.get(nid, q.get("node", nid))).setdefault("chg", []).append({"title": x.get("title", ""), "act": "실행" if run["action"] == "run" else "롤백", "ok": bool(q.get("ok")), "t": run["t"]})
    sa = sb = {}
    if v.get("snap", {}).get("a") and v["snap"].get("b"):
        try:
            sa, sb = FT._sread(v["tid"], v["snap"]["a"]), FT._sread(v["tid"], v["snap"]["b"])
            for nid, q in sa["nodes"].items():
                if not q.get("err"):
                    dv(nid, q["name"])
        except HTTPException:
            pass
    for nid, x in dev.items():
        if not nid.startswith("serial:") and nid in names:
            x["cfg"] = _snap_cfg(sa, sb, nid) or _cfg_at(v["tid"], nid, a, b)
        x["cmds"] = x["cmds"][:1500]
    al = []
    for e in A.EVENTS:
        if e.get("tid") == v["tid"] and e.get("sev") in ("crit", "warn") and a <= _dt(e["t"]) <= b:
            al.append({"t": e["t"], "sev": e["sev"], "name": e.get("name", ""), "msg": e.get("msg", "")[:200]})
    order = sorted(dev.values(), key=lambda x: (not (x["sess"] or x.get("chg")), -(x.get("cfg", {}).get("add", 0) + x.get("cfg", {}).get("rem", 0)), -len(x["cmds"]), x["name"]))
    return {"devs": [x for x in order if x["sess"] or x["cmds"] or x.get("chg") or x.get("cfg")][:300], "line": line[-600:], "people": sorted(people), "alarms": sorted(al, key=lambda x: x["t"])[:200]}


# ================================================================ API
def _own(v: dict, u: str, req: Request) -> None:
    if v["by"] != u and A.who(req)[1] != "admin":
        raise HTTPException(403, "방문을 시작한 사람이나 관리자만 할 수 있습니다")


def _todos(L) -> list[dict]:
    if not isinstance(L, list) or len(L) > 60 or not all(isinstance(x, dict) for x in L):
        raise HTTPException(400, "남은 일 목록을 확인하세요")
    return [{"text": str(x.get("text") or "").strip()[:300], "done": x.get("done") is True} for x in L if str(x.get("text") or "").strip()]


async def _shoot(v: dict, ids: list[str], title: str, user: str) -> str:
    try:
        return (await FT.snapshot(v["tid"], ids, f"{v['title'][:80]} · {title}", user, KEYS))["id"]
    except HTTPException as e:
        print("visit snapshot", str(e.detail)[:200])
        return ""


def _bg(v: dict, slot: str, ids: list[str], title: str, user: str, after=None) -> dict:
    """상태 저장을 뒤에서 (장비가 많으면 몇 분 걸림)"""
    async def each(_):
        s = await _shoot(v, ids, title, user)
        w = read(v["tid"], v["id"])
        w.setdefault("snap", {})[slot] = s
        save(w)
        return bool(s)

    async def finish(j):
        if after:
            await after()
        return v["id"]
    return J.start("visit", v["tid"], user, [{"id": "snap", "name": f"{len(ids)}대 상태 저장"}], each, finish)


async def _close(tid: str, vid: str) -> None:
    v = read(tid, vid)
    v["sum"] = await asyncio.to_thread(collect, v)
    save(v)


@router.get("/api/visits-open")
async def vs_open(req: Request):
    """내가 진행 중인 방문"""
    u = A.need(req)
    v = await asyncio.to_thread(current, u)
    return {"visit": v["meta"] if v and F.can_topo(u, v["tid"]) else None}


@router.get("/api/visits/{tid}")
async def vs_list(tid: str, req: Request):
    A.need(req, "operator")
    A.load_topo(tid)
    L = await asyncio.to_thread(every, tid)
    left = [{"visit": v["id"], "title": v["title"], "start": v["start"], "i": i, "text": x["text"]} for v in L for i, x in enumerate(v.get("todo", [])) if not x.get("done")]
    return {"list": [v["meta"] for v in L], "left": left[:60], "job": J.pub(J.running("visit", tid))}


@router.post("/api/visits/{tid}")
async def vs_start(tid: str, req: Request):
    u = A.need(req, "operator")
    A.rate(u, "visit", 10)
    t = A.load_topo(tid)
    b = await A.jbody(req)
    o = await asyncio.to_thread(current, u)
    if o:
        raise HTTPException(409, f"진행 중인 방문이 있습니다: {o['title']}. 먼저 끝내세요")
    ids = [n["id"] for n in t["nodes"] if A.managed(n) and n["id"] in {str(x) for x in b.get("nodes") or []}][:60]
    v = {"id": f"{datetime.now():%Y%m%d-%H%M%S}-{uuid.uuid4().hex[:4]}", "tid": tid, "title": str(b.get("title") or "").strip()[:120] or "현장 방문", "contact": str(b.get("contact") or "").strip()[:120],
         "by": u, "start": A.now_iso(), "end": "", "status": "open", "nodes": ids, "notes": [], "todo": [], "result": "", "snap": {}}
    job = None
    if ids:
        F.gate(tid)
        save(v)
        job = _bg(v, "a", ids, "방문 시작", u)
    else:
        save(v)
    A.audit(u, "방문 시작", v["title"], tid=tid, visit=v["id"])
    return {**meta(v), "job": job}


@router.get("/api/visits/{tid}/{vid}")
async def vs_get(tid: str, vid: str, req: Request):
    A.need(req, "operator")
    A.load_topo(tid)
    v = await asyncio.to_thread(read, tid, vid)
    if not v.get("sum"):
        v["sum"] = await asyncio.to_thread(collect, v)
    return {**v, "job": J.pub(J.running("visit", tid))}


@router.put("/api/visits/{tid}/{vid}")
async def vs_put(tid: str, vid: str, req: Request):
    u = A.need(req, "operator")
    A.load_topo(tid)
    b = await A.jbody(req)
    v = read(tid, vid)
    if "todo_done" in b:                               # 다른 방문에서 남긴 일을 끝냄 (누구나)
        i = A.num(b["todo_done"], 0, 59, 0, "번호")
        if i >= len(v.get("todo", [])):
            raise HTTPException(404, "없는 일입니다")
        v["todo"][i]["done"] = True
    else:
        _own(v, u, req)
        for k, n in (("title", 120), ("contact", 120), ("result", 4000)):
            if k in b:
                v[k] = str(b[k] or "").strip()[:n]
        v["title"] = v["title"] or "현장 방문"
        if "todo" in b:
            v["todo"] = _todos(b["todo"])
    save(v)
    A.audit(u, "방문 기록 수정", v["title"], tid=tid, visit=vid)
    return meta(v)


@router.post("/api/visits/{tid}/{vid}/note")
async def vs_note(tid: str, vid: str, req: Request):
    u = A.need(req, "operator")
    A.load_topo(tid)
    b = await A.jbody(req)
    v = read(tid, vid)
    s = str(b.get("text") or "").strip()[:2000]
    if b.get("del"):
        n = next((x for x in v["notes"] if x["id"] == str(b["del"])), None)
        if not n:
            raise HTTPException(404, "없는 메모입니다")
        if n["by"] != u:
            _own(v, u, req)
        v["notes"].remove(n)
    elif s:
        if len(v["notes"]) >= 500:
            raise HTTPException(413, "메모가 너무 많습니다")
        v["notes"].append({"id": uuid.uuid4().hex[:8], "t": A.now_iso(), "by": u, "text": s})
    else:
        raise HTTPException(400, "메모를 적으세요")
    save(v)
    return {"notes": v["notes"]}


@router.post("/api/visits/{tid}/{vid}/end")
async def vs_end(tid: str, vid: str, req: Request):
    u = A.need(req, "operator")
    A.load_topo(tid)
    b = await A.jbody(req)
    v = read(tid, vid)
    _own(v, u, req)
    if v["status"] != "open":
        raise HTTPException(409, "이미 끝난 방문입니다")
    if J.running("visit", tid):
        raise HTTPException(409, "상태를 저장하는 중입니다. 끝난 뒤 다시 누르세요")
    if "todo" in b:
        v["todo"] = _todos(b["todo"])
    if "result" in b:
        v["result"] = str(b["result"] or "").strip()[:4000]
    want = b.get("snap") is True and v.get("nodes")
    if want:
        F.gate(tid)
    v.update(status="done", end=A.now_iso())
    save(v)
    A.audit(u, "방문 끝", v["title"], tid=tid, visit=vid)
    job = None
    if want:                                           # 끝 상태를 저장한 뒤에 모아야 비교가 들어감
        async def after():
            await _close(tid, vid)
        job = _bg(v, "b", v["nodes"], "방문 끝", u, after)
    else:
        await _close(tid, vid)
    return {**meta(read(tid, vid)), "job": job}


@router.get("/api/visits/{tid}/{vid}/state")
async def vs_state(tid: str, vid: str, req: Request):
    """방문 시작과 끝의 상태 비교 (작업 전후 비교와 같은 형식)"""
    A.need(req, "operator")
    A.load_topo(tid)
    s = read(tid, vid).get("snap") or {}
    if not s.get("a") or not s.get("b"):
        raise HTTPException(404, "시작과 끝의 상태를 모두 저장한 방문만 비교할 수 있습니다")
    return await asyncio.to_thread(lambda: FT.diff(FT._sread(tid, s["a"]), FT._sread(tid, s["b"])))


@router.delete("/api/visits/{tid}/{vid}")
async def vs_del(tid: str, vid: str, req: Request):
    u = A.need(req, "operator")
    A.load_topo(tid)
    v = read(tid, vid)
    _own(v, u, req)
    A.inside(_dir(tid), f"{A.safe_id(vid)}.vis").unlink(missing_ok=True)
    A.audit(u, "방문 기록 삭제", v["title"], tid=tid)
    return {"ok": True}
