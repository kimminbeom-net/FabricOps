"""로그인 · 세션 시험: 예전 버전의 비밀번호 저장 방식, 한글 이름, 2단계 인증을 아직 등록하지 않은 세션, 자리를 비운 콘솔.
실행: python -W ignore tests/test_login.py"""
import asyncio
import hashlib
import json
import os
import secrets
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import httpx  # noqa: E402
import websockets  # noqa: E402

import fake_devices as D  # noqa: E402

PW, PORT, N, BAD = "Login-Test-9072", 8096, 0, []
B = f"http://127.0.0.1:{PORT}"


def ok(name, cond, info=""):
    global N
    N += 1
    print(("  [OK] " if cond else "  [실패] ") + name + (f"  → {str(info)[:400]}" if not cond else ""), flush=True)
    if not cond:
        BAD.append(name)


def old_hash(pw):                                      # v18.0 까지의 저장 방식
    s = secrets.token_hex(16)
    return {"hash": hashlib.scrypt(pw.encode(), salt=bytes.fromhex(s), n=2 ** 14, r=8, p=1).hex(), "salt": s, "pwt": int(time.time())}


async def serve(data, **env):
    log = open(data / "srv.log", "ab")
    p = subprocess.Popen([sys.executable, "-m", "uvicorn", "app:app", "--port", str(PORT)], cwd=str(HERE.parent / "backend"), stdout=log, stderr=log,
                         env={**os.environ, "SECRET_KEY": "k" * 20 + secrets.token_hex(12), "ADMIN_PASSWORD": "", "DATA_DIR": str(data), "SYSLOG_PORT": "0", "FLOW_PORT": "0", "SFLOW_PORT": "0", "CHECK_METHOD": "tcp", "PYTHONWARNINGS": "ignore", **env})
    async with httpx.AsyncClient() as c:
        for _ in range(80):
            try:
                if (await c.get(B + "/api/health")).status_code == 200:
                    return p
            except httpx.HTTPError:
                await asyncio.sleep(0.4)
    raise SystemExit("서버가 뜨지 않음: " + (data / "srv.log").read_text(encoding="utf-8", errors="replace")[-800:])


async def login(u, pw):
    c = httpx.AsyncClient(base_url=B, headers={"Origin": B})
    return c, await c.post("/api/login", json={"username": u, "password": pw})


async def console(c, wait, typed=()):
    """콘솔을 열고 wait 초 동안 받은 제어 메시지"""
    ck, out = "; ".join(f"{k}={v}" for k, v in c.cookies.items()), []
    async with websockets.connect(f"ws://127.0.0.1:{PORT}/ws/console/t/SW-CORE", additional_headers={"Cookie": ck, "Origin": B}) as ws:
        t0 = time.time()
        try:
            await ws.send(json.dumps({"type": "auth"}))
        except websockets.ConnectionClosed:            # 열자마자 거절당함. 받아 둔 메시지는 아래에서 읽음
            pass

        async def keys():
            for _ in typed:
                await asyncio.sleep(2)
                await ws.send(json.dumps({"type": "data", "data": "\r"}))
        k = asyncio.create_task(keys())
        try:
            while time.time() - t0 < wait:
                m = await asyncio.wait_for(ws.recv(), max(0.1, wait - (time.time() - t0)))
                if m[:1] == "\0":
                    out.append(json.loads(m[1:]))
        except (asyncio.TimeoutError, websockets.ConnectionClosed):
            pass
        k.cancel()
        return out, time.time() - t0


async def main():
    data = Path(tempfile.mkdtemp())
    (data / "topologies").mkdir()
    (data / "topologies/t.json").write_text(json.dumps({"id": "t", "name": "t", "nodes": [{"id": "SW-CORE", "name": "SW-CORE", "type": "l3switch", "x": 0, "y": 0, "os": "IOS", "mgmt": {"host": "127.0.0.1", "port": 23121, "proto": "ssh"}}], "links": [], "groups": []}))
    (data / "credentials.json").write_text(json.dumps({"topologies": {"t": {"default": {"username": D.USER, "password": D.PW}}}}))
    (data / "field.json").write_text(json.dumps({"mode": "server", "welcomed": True, "ssh_first": "auto"}))
    (data / "admin.json").write_text(json.dumps(old_hash(PW)))
    (data / "users.json").write_text(json.dumps({"kim": {**old_hash(PW + "k"), "role": "operator"}}))
    await D.start_ssh("SW-CORE", 23121)
    p = await serve(data, CONSOLE_IDLE_MIN="0.1")
    try:
        print("== 1. 예전 버전에서 쓰던 비밀번호")
        _, r = await login("kim", PW)
        ok("틀린 비밀번호는 거절하고 저장된 것도 그대로", r.status_code == 401 and not json.loads((data / "users.json").read_text())["kim"]["hash"].startswith("s2:"), r.text)
        a, r = await login("admin", PW)
        k, r2 = await login("kim", PW + "k")
        ok("예전 비밀번호로 그대로 로그인", (r.status_code, r2.status_code) == (200, 200), (r.text, r2.text))
        h = [json.loads((data / "admin.json").read_text()), json.loads((data / "users.json").read_text())["kim"]]
        ok("로그인하면 더 튼튼한 방식으로 다시 저장", all(x["hash"].startswith("s2:") for x in h) and h[1]["role"] == "operator" and all("pwt" in x for x in h), h)
        ok("다시 저장한 뒤에도 로그인", (await login("admin", PW))[1].status_code == 200 and (await login("kim", PW + "k"))[1].status_code == 200)
        r = await k.post("/api/me/password", json={"old": PW + "k", "new": PW + "k"})
        ok("같은 비밀번호로는 바꿀 수 없음", r.status_code == 400 and "최근" in r.text, r.text)
        c = [(await k.post("/api/me/password", json={"old": f"guess-{i}", "new": "Zebra-Moon-482"})).status_code for i in range(8)]
        ok("열린 화면에서 지금 비밀번호를 계속 찍어 볼 수 없음", c[-1] == 429, c)

        print("== 2. 로그인 칸에 이상한 글자")
        c = [(await a.post("/api/login", content=x.encode(), headers={"Content-Type": "application/json"})).status_code for x in ('{"username":"관리자","password":"x"}', '{"username":"\\ud800","password":"\\udfff"}', '{"username":["a"],"password":{}}', "[]")]
        ok("오류 없이 거절", c == [401] * 4, c)

        print("== 3. 자리를 비운 콘솔")
        a, _ = await login("admin", PW)
        out, t = await console(a, 40)
        ok("입력이 없으면 끊고 이유를 알려 줌", any("입력이 없어" in x.get("message", "") for x in out) and t < 35, (out, t))
        out, t = await console(a, 15, typed=range(9))
        ok("쓰고 있으면 끊지 않음", t >= 14.5 and not any(x["type"] == "error" for x in out), (out, t))
    finally:
        p.terminate()
        p.wait()

    print("== 4. 2단계 인증을 꼭 써야 하는 서버")
    p = await serve(data, REQUIRE_2FA="all")
    try:
        a, r = await login("admin", PW)
        ok("등록 전에는 다른 기능이 잠김", r.json().get("need2fa") and (await a.get("/api/topologies")).status_code == 403, r.text)
        out, t = await console(a, 5)
        ok("콘솔도 열리지 않음", any(x["type"] == "error" for x in out) and not any(x["type"] == "ready" for x in out), out)
    finally:
        p.terminate()
        p.wait()
    log = (data / "srv.log").read_text(encoding="utf-8", errors="replace")
    ok("서버 로그에 처리 못 한 오류가 없음", "Traceback" not in log, log[-800:])
    print(f"[결과] {N - len(BAD)}/{N}" + (f"  실패: {BAD}" if BAD else ""))
    sys.exit(1 if BAD else 0)


asyncio.run(main())
