"""권한 시험: 모든 API 를 자동으로 찾아, 로그인하지 않은 사람 · 조회 계정 · 일부 토폴로지만 볼 수 있는 계정으로 불러 봅니다.
새 API 를 추가하면 이 시험이 자동으로 같이 봅니다. 실행: python -W ignore tests/test_authz.py"""
import asyncio
import json
import os
import re
import secrets
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = Path(tempfile.mkdtemp())
os.environ.update(SECRET_KEY=secrets.token_hex(32), ADMIN_PASSWORD="Rk9!sutVe-51mb", DATA_DIR=str(DATA), SYSLOG_PORT="0", FLOW_PORT="0", SFLOW_PORT="0", CHECK_METHOD="tcp", LOGIN_LOCK_FAILS="50")
sys.path.insert(0, str(HERE.parent / "backend"))
os.chdir(HERE.parent / "backend")
MARK, HID = "ZZHIDDENZZ", "hidden1"
(DATA / "topologies").mkdir()


def w(p, v):
    (DATA / p).parent.mkdir(parents=True, exist_ok=True)
    (DATA / p).write_text(json.dumps(v, ensure_ascii=False), encoding="utf-8")


for tid, nm in (("open1", "OPEN"), (HID, MARK)):
    w(f"topologies/{tid}.json", {"id": tid, "name": f"{nm}-망", "customer": nm, "nodes": [{"id": f"{tid}-n1", "name": f"{nm}-SW1", "type": "l3switch", "x": 0, "y": 0, "os": "IOS", "vendor": "Cisco", "serial": f"{nm}-SN",
      "support_end": "2027-01-10", "mgmt": {"host": "127.0.0.1", "port": 9}}, {"id": f"{tid}-n2", "name": f"{nm}-SW2", "type": "l2switch", "x": 9, "y": 9, "os": "IOS", "vendor": "Cisco", "mgmt": {"host": "127.0.0.1", "port": 10}}],
      "links": [{"a": f"{tid}-n1", "b": f"{tid}-n2", "kind": "utp"}], "groups": []})
ms = int(time.time() * 1000)
COL = {"calendar": {"title": f"{MARK} 작업", "start": ms, "end": ms + 1, "tid": HID, "type": "work"}, "changes": {"title": f"{MARK} 변경", "tid": HID, "status": "draft", "nodes": [f"{HID}-n1"], "cmds": MARK},
       "subnets": {"cidr": "10.1.0.0/24", "name": MARK, "tid": HID}, "ipres": {"ip": "10.1.0.9", "name": MARK, "tid": HID}, "notes": {"text": f"{MARK} 인수인계", "title": MARK, "tid": HID}, "incidents": {"tid": HID, "cause": MARK}}
for k, v in COL.items():
    w(f"x_{k}.json", [{"id": f"hid{k}", "by": "admin", "created": ms, "updated": ms, **v}])
ev = [{"id": f"ev{i}", "t": "2026-12-27T00:00:00+09:00", "tid": HID, "tname": f"{MARK}-망", "node": f"{HID}-n1", "name": f"{MARK}-SW1", "sev": "crit", "msg": f"{MARK} 장애", "ack": False, "ackBy": "", "maint": False, "key": "node"} for i in range(3)]
(DATA / "events.jsonl").write_text("".join(json.dumps(e, ensure_ascii=False) + "\n" for e in ev), encoding="utf-8")
w("x_racks.json", [{"id": "rk1", "name": f"{MARK}-랙", "items": [], "cables": [], "by": "admin"}])
w("labs/lab1.json", {"id": "lab1", "name": f"{MARK} 랩", "nodes": [], "links": []})

w("parts.json", {HID: {"dev": {f"{HID}-n1": {"t": "2026-12-27T00:00:00+09:00", "by": "admin", "host": MARK, "model": MARK, "serial": MARK, "ver": "1", "chassis": 1, "parts": [{"kind": "chassis", "slot": "1", "pid": MARK, "sn": MARK, "vid": "", "desc": ""}]}},
                       "log": [{"t": "2026-12-27T00:00:00+09:00", "node": f"{HID}-n1", "name": MARK, "what": MARK, "by": "admin"}]}})
w("provision.json", {HID: {"std": {"domain": MARK}, "hist": [{"t": "2026-12-27T00:00:00+09:00", "by": "admin", "name": "nofile", "ip": "1.1.1.1", "os": "ios-sw", "text": MARK}]}})

import httpx  # noqa: E402
import app as A  # noqa: E402
import brain  # noqa: E402,F401
import sites as F  # noqa: E402

import checkup as CK  # noqa: E402
import jobs as JB  # noqa: E402
import visits as VS  # noqa: E402

CK.save({"id": "hidchanges", "tid": HID, "t": "2026-12-27T00:00:00+09:00", "end": "", "title": MARK, "by": "admin", "lim": {}, "marks": {}, "note": MARK, "state": "done", "nodes": {f"{HID}-n1": {"name": f"{MARK}-SW1", "items": {}, "cmds": {}, "t": "2026-12-27T00:00:00+09:00"}}})
CK.raw_write(HID, "hidchanges", f"{HID}-n1", {"ver": MARK})
VS.save({"id": "hidvisit", "tid": HID, "title": MARK, "contact": MARK, "by": "admin", "start": "2026-12-27T00:00:00+09:00", "end": "2026-12-27T01:00:00+09:00", "status": "done", "nodes": [], "notes": [{"id": "n1", "t": "2026-12-27T00:00:00+09:00", "by": "admin", "text": MARK}],
         "todo": [{"text": MARK, "done": False}], "result": MARK, "snap": {}, "sum": {"devs": [], "line": [], "people": [], "alarms": []}})
JB.JOBS["x"] = {"id": "x", "kind": "checkup", "tid": HID, "by": "admin", "t": "", "total": 1, "done": 0, "fail": 0, "cur": [MARK], "state": "run", "res": None, "err": "", "_stop": False, "_end": 0.0}

N, BAD = 0, []


def ok(name, cond, info=""):
    global N
    N += 1
    if not cond:
        BAD.append(name)
        print(f"  [실패] {name}  → {str(info)[:300]}", flush=True)


def routes():
    out = []

    def walk(rs, pre=""):
        for r in rs:
            sub = getattr(r, "routes", None) or getattr(getattr(r, "original_router", None), "routes", None)
            if getattr(r, "methods", None) and getattr(r, "path", "").startswith(("/api", "/metrics")):
                out.extend((m, r.path) for m in r.methods if m not in ("HEAD", "OPTIONS"))
            elif sub:
                walk(sub)
    walk(A.app.router.routes)
    return sorted(set(out), key=lambda x: (x[1], x[0]))


def fill(path, tid):
    sp = {"tid": tid, "nid": f"{tid}-n1", "c": "chg", "iid": "hidchanges", "cid": "hidchanges", "eid": "ev0", "rid": "rk1", "lid": "lab1", "vid": "hidvisit", "u": "nouser", "name": "nofile", "k": "x", "action": "submit", "key": "x", "sid": "x", "fid": "x", "did": "x", "pid": "x", "jid": "x"}
    return re.sub(r"\{(\w+)(:\w+)?\}", lambda m: sp.get(m[1], "x"), path)


PUBLIC = {("GET", "/api/health"), ("POST", "/api/login"), ("POST", "/api/logout")}
SKIP = {("POST", "/api/me/logout-all"), ("POST", "/api/logout"), ("POST", "/api/login"), ("POST", "/api/me/password")}


async def main():
    tr = httpx.ASGITransport(app=A.app, raise_app_exceptions=False)

    def client():
        return httpx.AsyncClient(transport=tr, base_url="http://t", timeout=30)
    A.icmp_check = lambda *a: asyncio.sleep(0, None)

    async def quiet(*a, **k):
        return ""
    A.notify = quiet
    rs = routes()
    print(f"API {len(rs)}개를 찾음")
    ok("API 를 빠짐없이 찾음 (150개 이상)", len(rs) >= 150, len(rs))
    async with client() as c:
        for m, p in rs:
            if (m, p) in PUBLIC or p == "/metrics":
                continue
            r = await c.request(m, fill(p, "open1"), json={} if m in ("POST", "PUT") else None)
            ok(f"로그인 없이 {m} {p}", r.status_code in (401, 415), f"{r.status_code} {r.text}")
    adm = client()
    r = await adm.post("/api/login", json={"username": "admin", "password": "Rk9!sutVe-51mb"})
    assert r.status_code == 200, r.text
    for u, role, tp in (("viewer1", "viewer", None), ("part1", "operator", ["open1"]), ("full1", "operator", None)):
        r = await adm.post("/api/users", json={"username": u, "password": "Qm7!vetRu-29xk", "role": role, **({"topos": tp} if tp else {})})
        assert r.status_code == 200, r.text

    async def login(u):
        c = client()
        assert (await c.post("/api/login", json={"username": u, "password": "Qm7!vetRu-29xk"})).status_code == 200
        return c
    view, part, full = await login("viewer1"), await login("part1"), await login("full1")

    print("== 조회 계정이 바꾸는 API 를 쓸 수 없는지")
    # 자기 계정 · 자기 대화 · 메모처럼 조회 계정에도 열어 둔 것
    own = re.compile(r"^/api/(me|assist/(chat|feedback|search|warm|asks)|assist/chats|logout|agent/whatif|train/generate|x/)")
    for m, p in rs:
        if m == "GET" or (m, p) in SKIP or own.match(p):
            continue
        r = await view.request(m, fill(p, "open1"), json={} if m in ("POST", "PUT") else None)
        ok(f"조회 계정 {m} {p}", r.status_code in (401, 403, 415, 422), f"{r.status_code} {r.text}")
    for m, p in (("POST", "/api/x/chg"), ("PUT", "/api/x/chg/hidchanges"), ("DELETE", "/api/x/chg/hidchanges"), ("POST", "/api/x/rule"), ("DELETE", "/api/x/net/hidsubnets")):
        r = await view.request(m, p, json={"title": "x"} if m != "DELETE" else None)
        ok(f"조회 계정 {m} {p}", r.status_code == 403, f"{r.status_code} {r.text}")

    print("== 일부 토폴로지만 볼 수 있는 계정")
    seen_by_full = 0
    qs = ["", f"?tid={HID}", f"?tid={HID}&node={HID}-n1", f"?tid={HID}&limit=50", f"?node={HID}-n1&k=up", "?q=" + MARK, "?limit=500"]
    for m, p in rs:
        if m != "GET":
            continue
        for q in qs:
            url = fill(p, HID) + q
            r = await part.get(url)
            leak = MARK in r.text or r.status_code == 200 and f"{HID}-n" in r.text
            ok(f"숨긴 토폴로지가 보이지 않음 GET {p}{q}", not leak, r.text[max(0, r.text.find(MARK) - 120):][:260])
            if MARK in (await full.get(url)).text:
                seen_by_full += 1
        for c in ("cal", "chg", "net", "ipr", "note", "inc", "rule", "lc"):
            if "{c}" in p:
                r = await part.get(p.replace("{c}", c))
                ok(f"업무 자료 {c}", MARK not in r.text, r.text[:200])
    ok("시험이 의미 있음: 전체 계정에는 보임", seen_by_full >= 8, seen_by_full)
    body = {"tid": HID, "node": f"{HID}-n1", "nodes": [f"{HID}-n1"], "cmds": "show version", "cmd": "show version", "q": "10.0.0.1", "title": "x", "name": "x", "active": HID, "topo": HID, "down": [], "cut": [], "note": "x", "text": "x", "minutes": 5, "ids": ["ev0"], "parallel": 1}
    before = {p.name: p.read_bytes() for p in DATA.glob("x_*.json")}
    evs = json.dumps(A.EVENTS, ensure_ascii=False)
    for m, p in rs:
        if m == "GET" or (m, p) in SKIP or p.startswith(("/api/me", "/api/assist/chat", "/api/assist/warm", "/api/assist/feedback")):
            continue
        r = await part.request(m, fill(p, HID), json=body if m in ("POST", "PUT") else None)
        ok(f"숨긴 토폴로지에 {m} {p}", MARK not in r.text and not (r.status_code == 200 and "{tid}" in p), f"{r.status_code} {r.text[:200]}")
    for c, iid in (("cal", "hidcalendar"), ("chg", "hidchanges"), ("net", "hidsubnets"), ("ipr", "hidipres"), ("note", "hidnotes")):
        for m in ("PUT", "DELETE"):
            r = await part.request(m, f"/api/x/{c}/{iid}", json={"title": "hack", "text": "hack"} if m == "PUT" else None)
            ok(f"숨긴 자료 {m} {c}", r.status_code in (403, 404), f"{r.status_code} {r.text[:120]}")
        r = await part.post(f"/api/x/{c}", json={"title": "hack", "text": "hack", "tid": HID, "cidr": "10.9.0.0/24", "ip": "10.9.0.1", "start": ms, "end": ms + 1})
        ok(f"숨긴 토폴로지 이름으로 {c} 만들기", r.status_code in (400, 403, 404), f"{r.status_code} {r.text[:120]}")
    def hid(b):
        return sorted(json.dumps(x, sort_keys=True) for x in json.loads(b) if str(x.get("id", "")).startswith("hid"))
    ok("숨긴 점검 · 방문 · 부품 기록이 그대로", CK.read(HID, "hidchanges")["title"] == MARK and VS.read(HID, "hidvisit")["todo"][0]["done"] is False and MARK in (DATA / "parts.json").read_text(encoding="utf-8") and MARK in (DATA / "provision.json").read_text(encoding="utf-8")
       and not JB.JOBS["x"]["_stop"])
    ok("숨긴 토폴로지의 자료가 그대로", all(hid(v) == hid((DATA / k).read_bytes()) for k, v in before.items()), "파일이 바뀜")
    ok("숨긴 토폴로지의 알람이 그대로", json.dumps([e for e in A.EVENTS if e["tid"] == HID], ensure_ascii=False) == json.dumps([e for e in json.loads(evs) if e["tid"] == HID], ensure_ascii=False))
    for q in (MARK, f"{MARK} 변경 명령", "인수인계", f"{MARK}-SW1 장애"):
        for t in ("", "open1"):
            r = await part.post("/api/assist/search", json={"q": q, "tid": t})
            ok(f"AI 가 찾는 자료에도 숨긴 토폴로지가 없음 '{q[:14]}' {t}", MARK not in r.text.replace(q, ""), r.text[:300])
    r = await adm.post("/api/assist/search", json={"q": f"{MARK} 변경 명령", "tid": ""})
    ok("관리자의 AI 검색에는 나옴 (색인은 전체로 만들어짐)", MARK in r.text.replace(f"{MARK} 변경 명령", ""), r.text[:200])
    r = await part.get("/api/topologies")
    ok("허용한 토폴로지는 보임", [t["id"] for t in r.json()] == ["open1"], r.text[:200])

    print("== 실시간 전송")
    got = {"part1": [], "full1": [], "admin": []}

    class WS:
        def __init__(s, u): s.u = u

        async def send_text(s, t): got[s.u].append(t)
    for i, u in enumerate(got):
        A.SUBS[i] = (WS(u), {"tid": None, "user": u})
    await A.emit(HID, f"{MARK}-망", f"{HID}-n1", "crit", f"{MARK} 새 장애", "x")
    await A.emit("open1", "OPEN-망", "open1-n1", "crit", "열린 장애", "x")
    await A.broadcast({"type": "syslog", "log": {"tid": HID, "msg": MARK}})
    await A.broadcast({"type": "syslog", "log": {"tid": "", "msg": MARK + "모르는 장비"}})
    ok("숨긴 토폴로지의 알람 · 로그가 전송되지 않음", MARK not in "".join(got["part1"]) and "열린 장애" in "".join(got["part1"]), got["part1"])
    ok("전체 계정에는 전송됨", MARK in "".join(got["full1"]) and MARK in "".join(got["admin"]))
    A.SUBS.clear()

    print("== 권한을 바꾸면 바로 반영")
    r = await adm.post("/api/users", json={"username": "part1", "password": "Wd4!nopLz-83hj", "role": "viewer", "topos": ["open1"]})
    ok("권한을 바꾸면 열려 있던 로그인이 끊김", (await part.get("/api/topologies")).status_code == 401, r.text)
    await adm.delete("/api/users/full1")
    ok("지운 계정은 바로 끊김", (await full.get("/api/topologies")).status_code == 401)
    print(f"[결과] {N - len(BAD)}/{N}")
    sys.exit(1 if BAD else 0)


asyncio.run(main())
