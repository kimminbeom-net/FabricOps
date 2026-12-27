"""공격 시험: 시험용 서버를 띄우고 밖에서 공격해 봄. 이 PC 의 시험 서버에만 보내며 다른 장비에는 아무것도 보내지 않음.
실행: python -W ignore tests/test_attack.py"""
import asyncio
import json
import os
import re
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE)]
import httpx  # noqa: E402
import websockets  # noqa: E402

import fake_devices as D  # noqa: E402

PORT, PW = 8795, "Rk9!sutVe-51mb"
B = f"http://127.0.0.1:{PORT}"
SECRET = {"pw": "Dev-Secret-77x", "en": "En-Secret-88y", "comm": "Comm-Secret-99z", "v3": "V3-Secret-66w"}
N, BAD = 0, []


def ok(name, cond, info=""):
    global N
    N += 1
    print(("  [OK] " if cond else "  [실패] ") + name + (f"  → {str(info)[:600]}" if not cond else ""), flush=True)
    if not cond:
        BAD.append(name)


def raw(data: bytes, wait=3.0) -> bytes:
    s = socket.create_connection(("127.0.0.1", PORT), 5)
    s.settimeout(wait)
    out = b""
    try:
        s.sendall(data)
        while len(out) < 65536:
            d = s.recv(65536)
            if not d:
                break
            out += d
    except OSError:
        pass
    s.close()
    return out


class Client(httpx.AsyncClient):
    """본문을 다 읽지 않고 거절한 뒤 서버가 연결을 닫으면 한 번 더 붙음"""
    async def request(self, *a, **k):
        for i in range(3):
            try:
                return await super().request(*a, **k)
            except (httpx.ReadError, httpx.WriteError, httpx.RemoteProtocolError):
                if i == 2:
                    raise
                await asyncio.sleep(0.3)


async def login(u="admin", pw=PW):
    c = Client(base_url=B, headers={"Origin": B}, timeout=60)
    r = await c.post("/api/login", json={"username": u, "password": pw})
    assert r.status_code == 200, r.text
    return c


async def ws_try(path, origin, cookie="", host=None, first=None):
    h = {"Cookie": cookie} if cookie else {}
    try:
        kw = {"host": "127.0.0.1", "port": PORT} if host else {}
        async with websockets.connect(f"ws://{host or f'127.0.0.1:{PORT}'}{path}", origin=origin, additional_headers=h, open_timeout=5, **kw) as w:
            if first:
                await w.send(json.dumps(first))
            try:
                return "open", str(await asyncio.wait_for(w.recv(), 3))[:200]
            except asyncio.TimeoutError:
                return "open", ""
            except websockets.ConnectionClosed as e:
                return "closed", str(e)
    except Exception as e:
        return "refused", f"{type(e).__name__} {e}"[:200]


async def main():
    data = Path(tempfile.mkdtemp())
    (data / "topologies").mkdir()
    (data / "field.json").write_text(json.dumps({"mode": "server", "welcomed": True}))
    os.chmod(data / "field.json", 0o600)
    await D.start_ssh("SW1", 25201)
    (data / "topologies/t.json").write_text(json.dumps({"id": "t", "name": "t", "links": [], "groups": [], "nodes": [{"id": "sw1", "name": "SW1", "type": "l3switch", "x": 0, "y": 0, "os": "IOS", "vendor": "Cisco", "mgmt": {"host": "127.0.0.1", "port": 25201}}]}))
    env = {**os.environ, "DATA_DIR": str(data), "ADMIN_PASSWORD": PW, "SECRET_KEY": secrets.token_hex(32), "SYSLOG_PORT": "0", "FLOW_PORT": "0", "SFLOW_PORT": "0", "CHECK_METHOD": "tcp", "LISTEN": "127.0.0.1",
           "ALLOWED_HOSTS": "localhost,127.0.0.1", "MONITOR_INTERVAL": "3", "PYTHONWARNINGS": "ignore", "TFTP_PORT": "26970", "SCP_PORT": "22300"}
    log = open(data / "out.log", "w")
    sv = subprocess.Popen([sys.executable, "-W", "ignore", "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", str(PORT), "--no-proxy-headers"], cwd=HERE.parent / "backend", env=env, stdout=log, stderr=log)
    try:
        for _ in range(80):
            try:
                if httpx.get(B + "/api/health", timeout=2).status_code == 200:
                    break
            except httpx.HTTPError:
                await asyncio.sleep(0.5)
        await attacks(data)
    finally:
        sv.terminate()
        sv.wait(10)
        log.close()
    t = (data / "out.log").read_text(errors="replace")
    ok("서버 화면 기록에 비밀번호가 없음", not any(s in t for s in (*SECRET.values(), PW)))
    ok("서버 오류(500 · Traceback)가 없음", "Traceback" not in t and '" 500' not in t, [x for x in t.splitlines() if "Traceback" in x or '" 500' in x or "Error" in x][:5])
    print(f"[결과] {N - len(BAD)}/{N}")
    sys.exit(1 if BAD else 0)


async def attacks(data):
    a = await login()
    ck = "; ".join(f"{k}={v}" for k, v in a.cookies.items())
    print("== 1. 다른 사이트가 내 브라우저로 요청 (CSRF · DNS rebinding)")
    for h, w, nm in (({"Origin": "https://evil.example"}, 403, "다른 Origin"), ({"Origin": "null"}, 403, "Origin: null"), ({"Origin": "", "Sec-Fetch-Site": "cross-site"}, 403, "cross-site"), ({"Origin": B.replace("127.0.0.1", "127.0.0.1.evil.example")}, 403, "비슷한 이름")):
        r = await a.put("/api/site", json={"mode": "laptop"}, headers=h)
        ok(f"{nm} 거절", r.status_code == w, (r.status_code, r.text))
    for ct in ("text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x"):
        r = await a.post("/api/files/serve", content=b'{"kind":"tftp","on":true}', headers={"Content-Type": ct})
        ok(f"본문 형식 {ct.split(';')[0]} 거절", r.status_code == 415, (r.status_code, r.text))
    r = await a.put("/api/files/up/x.bin", content=b"abc", headers={"Content-Type": "application/octet-stream"})
    ok("파일 올리기도 전용 표시가 없으면 거절", r.status_code in (403, 415), (r.status_code, r.text))
    r = raw(f"GET /api/health HTTP/1.1\r\nHost: evil.example\r\nConnection: close\r\n\r\n".encode())
    ok("다른 이름으로 들어온 요청 거절 (DNS rebinding)", b"403" in r.split(b"\r\n")[0] or b"400" in r.split(b"\r\n")[0], r[:200])
    for p in ("/ws/events", "/ws/console/t/sw1", "/ws/serial"):
        s, m = await ws_try(p, "https://evil.example", ck)
        ok(f"다른 사이트의 웹소켓 거절 {p}", s != "open", (s, m))
        s, m = await ws_try(p, B, "", first={"port": "COM1"})
        ok(f"로그인 없는 웹소켓 거절 {p}", s != "open" or "로그인" in m, (s, m))
    s, m = await ws_try("/ws/serial", "http://evil.example:%d" % PORT, ck, host=f"evil.example:{PORT}")
    ok("이름을 바꿔 붙은 시리얼 콘솔 거절", s != "open", (s, m))

    print("== 2. 경로 빠져나가기")
    out = data.parent / "outside-secret.txt"
    out.write_text("OUTSIDE-SECRET")
    names = ["..%2f..%2foutside-secret.txt", "..%5c..%5coutside-secret.txt", "%2e%2e%2foutside-secret.txt", "%2fetc%2fpasswd", "C:%5cWindows%5cwin.ini", "a.bin%00.txt", "a.bin:stream", "CON", "NUL.txt", ".env", "%252e%252e%252fx", "%5c%5cevil%5cshare", "a.part"]
    bad = []
    for n in names:
        for m, p in (("GET", f"/api/files/hash/{n}"), ("DELETE", f"/api/files/{n}"), ("PUT", f"/api/files/up/{n}"), ("GET", f"/api/field/snaps/t/diff?a={n}&b={n}"), ("DELETE", f"/api/field/snaps/t/{n}"), ("DELETE", f"/api/field/snaps/{n}/x"),
                     ("GET", f"/api/backups/t/{n}"), ("GET", f"/api/backups/t/sw1/{n}"), ("GET", f"/api/creds/{n}"), ("DELETE", f"/api/topologies/{n}"), ("GET", f"/api/topologies/{n}"), ("GET", f"/{n}"), ("GET", f"/js/{n}")):
            r = await a.request(m, p, headers={"X-FabricOps": "1", "Content-Type": "application/octet-stream"} if "/up/" in p else None, content=b"zz" if "/up/" in p else None)
            if r.status_code >= 500 or "OUTSIDE-SECRET" in r.text or "root:" in r.text or (r.status_code < 300 and "/files/" in p):
                bad.append((m, p, r.status_code, r.text[:80]))
    ok(f"경로 조작 {len(names) * 13}가지", not bad, bad[:5])
    ok("바깥 파일은 그대로", out.read_text() == "OUTSIDE-SECRET")
    made = [p.name for p in (data / "files").iterdir()] if (data / "files").exists() else []
    ok("이상한 이름의 파일이 만들어지지 않음", not made, made)
    r = raw(b"GET /../data/env.txt HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n") + raw(b"GET /..\\..\\backend\\app.py HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n")
    ok("화면 파일 폴더 밖은 볼 수 없음", b"SECRET_KEY" not in r and b"def " not in r)

    print("== 3. 명령 끼워 넣기")
    bad = []
    mark = data / "pwned"
    for h in (f"127.0.0.1; touch {mark}", f"$(touch {mark})", f"`touch {mark}`", f"127.0.0.1\ntouch {mark}", "-c 100000 127.0.0.1", "--help", "-f", "127.0.0.1 & calc.exe", "127.0.0.1|x", "a b", "", "x" * 300, "../..", "0.0.0.0", "224.0.0.1", "::", None, {"a": 1}, ["127.0.0.1"]):
        for k in ("ping", "trace", "dns", "tcp", "mtu", "cert"):
            r = await a.post("/api/field/diag", json={"kind": k, "host": h, "ports": "1"})
            if r.status_code == 429:
                await asyncio.sleep(0)
            elif r.status_code != 400:
                bad.append((k, h, r.status_code, r.text[:80]))
    ok("진단 주소에 명령 · 옵션을 넣어도 거절", not bad and not mark.exists(), bad[:4])
    ro = ["reload", "show version\nreload", "show version\rreload", "show run | redirect tftp://10.0.0.9/x", "show run | tee flash:x", "show version ; reload", "do reload", "show version && reload", "SHOW version\nconf t", "sh ver\nwr erase", "copy run tftp:", "show tech | append flash:a", "ping 1.1.1.1\ndebug all", "clear counters", "show version\u2028reload", "\tconfigure terminal", "request system reboot", "display cu\nreset saved", "test aaa group x", "monitor capture x start", "terminal monitor\nreload", "traceroute 1.1.1.1\x0bconf t", "show version\x85reload", "more nvram:startup-config | redirect http://x"]
    bad = []
    D.RUNS = []
    op = None
    r = await a.post("/api/users", json={"username": "oper1", "password": "Qm7!vetRu-29xk", "role": "operator"})
    op = await login("oper1", "Qm7!vetRu-29xk")
    await a.put("/api/creds/t", json={"username": D.USER, "password": D.PW})
    for c in ro:
        r = await op.post("/api/bulk", json={"tid": "t", "nodes": ["sw1"], "cmds": c})
        while r.status_code == 429:
            await asyncio.sleep(3)
            r = await op.post("/api/bulk", json={"tid": "t", "nodes": ["sw1"], "cmds": c})
        if r.status_code == 200:
            bad.append((c, r.text[:80]))
    ok(f"운영자는 조회 명령 뒤에 다른 명령을 숨길 수 없음 ({len(ro)}가지)", not bad, bad)
    r = await op.post("/api/bulk", json={"tid": "t", "nodes": ["sw1"], "cmds": "vlan 1", "config": True})
    ok("운영자는 설정 명령을 바로 넣을 수 없음", r.status_code == 403, r.text)

    print("== 4. 서버를 시켜 안쪽 주소 열기 (SSRF)")
    bad = []
    seen = []

    async def trap(rd, wr):
        seen.append((await rd.read(200))[:60])
        wr.close()
    t = await asyncio.start_server(trap, "127.0.0.1", 25999)
    for u in ("http://127.0.0.1:25999/", "http://localhost:25999/", "http://[::1]:25999/", "http://2130706433:25999/", "http://0x7f.1:25999/", "http://127.1:25999/", "http://0:25999/", "http://[::ffff:127.0.0.1]:25999/", "http://169.254.169.254/latest/meta-data/", "file:///etc/passwd", "gopher://127.0.0.1:25999/", "http://user@127.0.0.1:25999/", "ftp://127.0.0.1/", "//127.0.0.1:25999", "http://127.0.0.1:25999#@example.com/", "javascript:alert(1)"):
        r = await a.put("/api/guard/heartbeat", json={"url": u})
        while r.status_code == 429:
            await asyncio.sleep(5)
            r = await a.put("/api/guard/heartbeat", json={"url": u})
        if r.status_code != 400:
            bad.append((u, r.status_code, r.text[:100]))
    ok("신호 주소에 이 PC · 안쪽 관리 주소를 넣을 수 없음", not bad and not seen, (bad, seen))
    t.close()

    print("== 5. 크고 이상한 요청")
    r = raw(f"PUT /api/x/chg/1 HTTP/1.1\r\nHost: 127.0.0.1:{PORT}\r\nOrigin: {B}\r\nCookie: {ck}\r\nContent-Type: application/json\r\nContent-Length: 90000000\r\n\r\n".encode() + b"{" * 100)
    ok("너무 큰 본문은 읽기 전에 거절", b" 413" in r.split(b"\r\n")[0], r[:120])
    r = raw(f"POST /api/x/chg HTTP/1.1\r\nHost: 127.0.0.1:{PORT}\r\nOrigin: {B}\r\nCookie: {ck}\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n".encode() + b"100000\r\n" + b"A" * 0x100000 + b"\r\n" + (b"100000\r\n" + b"A" * 0x100000 + b"\r\n") * 40, 8)
    ok("크기를 숨긴 큰 본문도 중간에 끊음", b" 413" in r.split(b"\r\n")[0] or not r, r[:120])
    t0 = time.time()
    codes = []
    for body in (b"[" * 200000, b'{"a":' * 50000 + b"1" + b"}" * 50000, b'{"cmds": NaN}', b"\xff\xfe\x00", b"", b"null", b'{"nodes": 5, "tid": {}}', b'{"tid":"t","nodes":[{}],"cmds":["a"]}'):
        for p in ("/api/bulk", "/api/x/chg", "/api/field/find/t", "/api/field/snaps/t", "/api/files/serve", "/api/vault/export", "/api/creds/t/test/sw1"):
            codes.append((p, body[:20], (await a.post(p, content=body, headers={"Content-Type": "application/json"})).status_code))
    ok("깨진 JSON 에 500 을 내지 않음", not [c for c in codes if c[2] >= 500], [c for c in codes if c[2] >= 500])
    ok("깊게 겹친 JSON 으로 멈추지 않음", time.time() - t0 < 20, time.time() - t0)
    t0 = time.time()
    r = await a.post("/api/x/rule", json={"name": "x", "pattern": "(a+)+$", "mode": "must"})
    r = await a.post("/api/x/lc", json={"model": "(a|aa)+$"})
    r2 = await a.get("/api/health")
    ok("오래 걸리는 정규식을 넣어도 서버가 멈추지 않음", r2.status_code == 200 and time.time() - t0 < 5, time.time() - t0)

    print("== 6. 비밀 값이 새지 않는지")
    await a.put("/api/creds/t", json={"node": "sw1", "username": "u1", "password": SECRET["pw"], "enable": SECRET["en"]})
    await a.put("/api/snmp/target", json={"tid": "t", "node": "sw1", "host": "127.0.0.1", "port": 26161, "ver": "3", "v3": {"user": "mon", "auth": "SHA", "auth_key": SECRET["v3"], "priv": "AES", "priv_key": SECRET["v3"]}})
    await a.put("/api/settings", json={"notify": {"channels": [{"type": "webhook", "url": f"https://hooks.example.com/{SECRET['comm']}", "enabled": False}]}})
    leaks = []
    for l in (HERE / "routes.txt").read_text().splitlines():
        m, p = l.split(" ", 1)
        if m != "GET":
            continue
        p = re.sub(r"\{(tid|t)\}", "t", p)
        p = re.sub(r"\{(nid|n|node)\}", "sw1", p)
        p = re.sub(r"\{[^}]+\}", "x", p)
        for who, c in (("admin", a), ("operator", op)):
            r = await c.get(p, params={"tid": "t"})
            leaks += [(who, p, k) for k, v in SECRET.items() if v in r.text and not (who == "admin" and p == "/api/settings")]
            if r.status_code >= 500:
                leaks.append((who, p, r.status_code))
    ok("모든 조회 API 의 응답에 저장한 비밀번호가 없음", not leaks, leaks)
    disk = [str(p.relative_to(data)) for p in data.rglob("*") if p.is_file() and p.name != "out.log" and any(v.encode() in p.read_bytes() for v in (SECRET["pw"], SECRET["en"], SECRET["v3"], D.PW))]
    ok("디스크에도 풀어 쓴 비밀번호가 없음", not disk, disk)
    if os.name != "nt":
        lax = [str(p.relative_to(data)) for p in data.rglob("*") if p.is_file() and p.name != "out.log" and p.stat().st_mode & 0o077 and p.suffix in (".json", ".key") and p.parent.name != "topologies"]
        ok("설정 파일은 다른 사용자가 읽을 수 없음", not lax, lax)

    print("== 7. 로그인 상태 · 응답 머리글")
    r = await httpx.AsyncClient(base_url=B, headers={"Origin": B}).post("/api/login", json={"username": "oper1", "password": "Qm7!vetRu-29xk"})
    c = r.headers.get("set-cookie", "").lower()
    ok("쿠키는 스크립트가 읽을 수 없고 다른 사이트로 가지 않음", "httponly" in c and ("samesite=strict" in c or "samesite=lax" in c), c[:200])
    r = await a.get("/")
    h = r.headers
    ok("화면을 다른 사이트에 끼워 넣거나 바깥 스크립트를 부를 수 없음", "script-src 'self'" in h.get("content-security-policy", "") and "frame-ancestors" in h.get("content-security-policy", "") and h.get("x-content-type-options") == "nosniff", dict(h))
    r = await a.get("/api/creds/t")
    ok("API 응답은 브라우저에 남기지 않음", "no-store" in r.headers.get("cache-control", ""), r.headers.get("cache-control"))
    old = httpx.AsyncClient(base_url=B, headers={"Origin": B}, cookies=dict(op.cookies))
    await a.put("/api/users/oper1", json={"role": "viewer"})
    ok("권한을 바꾸면 열려 있던 화면은 끊김", (await old.get("/api/topologies")).status_code == 401)
    v = await login("oper1", "Qm7!vetRu-29xk")
    ck2 = dict(v.cookies)
    await v.post("/api/logout")
    ok("로그아웃하면 훔친 쿠키도 못 씀", (await httpx.AsyncClient(base_url=B, cookies=ck2).get("/api/topologies")).status_code == 401)
    r = await a.put("/api/users/oper1", json={"role": "root"})
    r2 = await a.put("/api/users/admin", json={"role": "viewer"})
    ok("없는 권한 · 기본 관리자는 바꿀 수 없음", r.status_code == 400 and r2.status_code == 404, (r.text, r2.text))
    await login("oper1", "Qm7!vetRu-29xk")
    v = await login("oper1", "Qm7!vetRu-29xk")
    r = await v.put("/api/users/oper1", json={"role": "admin"})
    ok("스스로 권한을 올릴 수 없음", r.status_code == 403, r.text)

    print("== 8. 자료에 숨긴 공격")
    evil = {"id": "t", "name": "t", "links": [], "groups": [], "nodes": [{"id": "sw1", "name": "=cmd|'/c calc'!A1", "type": "l3switch", "x": 0, "y": 0, "mgmt": {"host": "-oProxyCommand=calc", "port": 22}}]}
    r = await a.put("/api/topologies/t", json=evil)
    ok("접속 주소에 명령 옵션을 넣은 토폴로지 거절", r.status_code == 400 or r.json()["nodes"][0]["mgmt"]["host"] != "-oProxyCommand=calc", (r.status_code, r.text[:200]))
    for bad_id in ("../x", "a/b", "CON", "x" * 300, ""):
        r = await a.put("/api/topologies/zz", json={**evil, "id": bad_id, "nodes": []})
        ok(f"토폴로지 id {bad_id[:8]!r}", r.status_code < 500 and not (data / "x.json").exists(), (r.status_code, r.text[:100]))

    print("== 10. 모든 API 에 엉뚱한 형식 보내기")
    keys = set()
    for p in (HERE.parent / "backend").glob("*.py"):
        keys |= set(re.findall(r"""\bb(?:ody)?(?:\.get\(|\[)["'](\w+)["']""", p.read_text(encoding="utf-8")))
    weird = [0, -1, 10 ** 30, 1.5, "", "\x00", "가" * 5000, [], [None], [[]], [{}], ["t"], {}, {"a": {"b": []}}, True, None, "t", "../../x", "NaN"]
    five, sent = {}, 0
    skip = ("/api/logout", "/api/login", "/api/password", "/api/2fa", "/api/vault/restore", "/api/zabbix", "/api/eve", "/api/notion", "/api/agent/config")
    for l in (HERE / "routes.txt").read_text().splitlines():
        m, p = l.split(" ", 1)
        if m not in ("POST", "PUT") or p.startswith(skip):
            continue
        for tid, nid in (("t", "sw1"), ("zz", "zz")):
            q = re.sub(r"\{[^}]+\}", nid, re.sub(r"\{(tid|t)\}", tid, p)).replace("/api/x/" + nid, "/api/x/chg")
            for w in weird:
                r = await a.request(m, q, json={x: w for x in keys} | ({"tid": "t"} if tid == "t" else {}))
                sent += 1
                if r.status_code >= 500 and r.status_code not in (502, 503, 504):
                    five.setdefault((m, p), []).append(str(w)[:12])
        for body in ([], "x", 5, None, [1, 2]):
            r = await a.request(m, re.sub(r"\{[^}]+\}", "t", p), json=body)
            sent += 1
            if r.status_code == 500:
                five.setdefault((m, p), []).append(f"body {body}")
        if a.cookies and (await a.get("/api/topologies")).status_code == 401:
            a = await login()
            await a.put("/api/topologies/t", json={**evil, "nodes": [{"id": "sw1", "name": "SW1", "type": "l3switch", "x": 0, "y": 0, "os": "IOS", "vendor": "Cisco", "mgmt": {"host": "127.0.0.1", "port": 25201}}]})
    ok(f"서버 오류가 나지 않음 ({sent}번)", not five, "\n".join(f"{k}: {v}" for k, v in five.items()))
    bad = []
    for p in ("/api/topologies", "/api/settings", "/api/users", "/api/x/chg", "/api/x/cal", "/api/x/note", "/api/racks", "/api/site", "/api/creds/t", "/api/guard/check", "/api/files", "/api/field/snaps/t", "/api/snmp/status?tid=t", "/api/events", "/api/audit", "/api/health"):
        r = await a.get(p)
        if r.status_code >= 500 or re.search(r":\s*(NaN|-?Infinity)", r.text):
            bad.append((p, r.status_code, r.text[:80]))
    ok("그 뒤에도 모든 화면의 자료가 정상으로 열림", not bad, bad)

    print("== 11. 로그인 무차별 대입")
    codes = []
    async with httpx.AsyncClient(base_url=B, headers={"Origin": B}) as c:
        for i in range(12):
            codes.append((await c.post("/api/login", json={"username": "ghost", "password": f"x{i}"}, headers={"X-Forwarded-For": f"10.0.0.{i}"})).status_code)
        r1 = await c.post("/api/login", json={"username": "ghost", "password": "x"})
        r2 = await c.post("/api/login", json={"username": "nobody-here", "password": "x"})
    ok("여러 번 틀리면 잠기고, X-Forwarded-For 를 바꿔도 소용없음", codes[-1] in (423, 429) and r1.status_code in (423, 429), codes)
    ok("없는 계정도 있는 계정처럼 잠김 (계정이 있는지 알 수 없음)", codes.index(423) == 4 or codes.index(423) + 1 == int(os.getenv("LOGIN_LOCK_FAILS", "5")), codes)
    ok("답에 계정이 없다는 말이 없음", "없" not in r2.json()["detail"], r2.text)
    for bad in ([], {"username": ["a"], "password": {"$ne": 1}}, {"username": "a" * 100000, "password": "b"}, {"username": None}, {"username": "admin\x00", "password": PW}, "str", 1):
        async with httpx.AsyncClient(base_url=B, headers={"Origin": B}) as c:
            r = await c.post("/api/login", json=bad)
        ok(f"이상한 로그인 본문 {str(bad)[:34]}", 400 <= r.status_code < 500, (r.status_code, r.text[:200]))


if __name__ == "__main__":
    asyncio.run(main())
