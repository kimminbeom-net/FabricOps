"""현장 도구 시험: 작업 전후 비교 · 포트 찾기 · 현장 진단 · 시리얼 콘솔 · 파일 서버. 서버를 실제로 띄우고 시험용 장비에 접속합니다.
실행: python -W ignore tests/test_tools.py"""
import asyncio
import json
import os
import secrets
import struct
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import asyncssh  # noqa: E402
import httpx  # noqa: E402
import websockets  # noqa: E402

import fake_devices as D  # noqa: E402

N, BAD = 0, []
PW = "Tools-Test-1234"
B = "http://127.0.0.1:8096"
WIN = os.name == "nt"


def ok(name, cond, info=""):
    global N
    N += 1
    print(("  [OK] " if cond else "  [실패] ") + name + (f"  → {str(info)[:600]}" if not cond else ""), flush=True)
    if not cond:
        BAD.append(name)


def tftp(op, name, port, body=b"", blk=1428, src=None):
    """시험용 TFTP 클라이언트"""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.settimeout(2)
    s.sendto(struct.pack("!H", op) + name.encode() + b"\0octet\0blksize\0" + str(blk).encode() + b"\0tsize\0" + str(len(body)).encode() + b"\0", ("127.0.0.1", port))
    out, n = b"", 0
    try:
        d, a = s.recvfrom(65000)
        if d[1] == 5:
            return "err:" + d[4:-1].decode()
        assert d[1] == 6, d
        if op == 1:
            s.sendto(b"\0\4\0\0", a)
            while True:
                d, a = s.recvfrom(65000)
                if d[1] == 5:
                    return "err:" + d[4:-1].decode()
                out += d[4:]
                s.sendto(b"\0\4" + d[2:4], a)
                if len(d) - 4 < blk:
                    return out
        while True:
            c = body[n * blk:(n + 1) * blk]
            n += 1
            s.sendto(struct.pack("!HH", 3, n & 0xFFFF) + c, a)
            d, a = s.recvfrom(65000)
            if d[1] == 5:
                return "err:" + d[4:-1].decode()
            if len(c) < blk:
                return True
    except (socket.timeout, ConnectionResetError):     # 윈도우는 닫힌 UDP 포트면 바로 오류를 줌
        return "timeout"
    finally:
        s.close()


async def main():
    data = tempfile.mkdtemp()
    os.makedirs(data + "/topologies")
    names = [("SW-CORE", 23001, "l3switch"), ("SW-ACC-1", 23002, "l2switch"), ("SW-ACC-2", 23003, "l2switch")]
    json.dump({"id": "lab", "name": "시험망", "nodes": [{"id": n, "name": n, "type": ty, "x": 0, "y": 0, "vendor": "Cisco", "os": "IOS", "mgmt": {"host": "127.0.0.1", "port": p, "proto": "ssh"}} for n, p, ty in names],
               "links": [{"a": "SW-CORE", "b": "SW-ACC-1"}, {"a": "SW-CORE", "b": "SW-ACC-2"}], "groups": []}, open(data + "/topologies/lab.json", "w"))
    json.dump({"topologies": {"lab": {"default": {"username": D.USER, "password": D.PW}}}}, open(data + "/credentials.json", "w"))
    for n, p, _ in names:
        await D.start_ssh(n, p)
    mfd = tport = None
    if not WIN:
        import pty
        mfd, sfd = pty.openpty()
        import tty
        tty.setraw(mfd)
        tty.setraw(sfd)
        tport = os.ttyname(sfd)
    env = {**os.environ, "SECRET_KEY": secrets.token_hex(32), "ADMIN_PASSWORD": PW, "DATA_DIR": data, "SYSLOG_PORT": "0", "FLOW_PORT": "0", "SFLOW_PORT": "0", "CHECK_METHOD": "tcp", "MONITOR_INTERVAL": "5",
           "TFTP_PORT": "6969", "SCP_PORT": "2299", "SERIAL_TEST_PORT": tport or "loop://", "PYTHONWARNINGS": "ignore"}
    log = open(data + "/srv.log", "wb")
    srv = subprocess.Popen([sys.executable, "-m", "uvicorn", "app:app", "--port", "8096"], cwd=str(HERE.parent / "backend"), env=env, stdout=log, stderr=log)
    try:
        c = httpx.AsyncClient(base_url=B, timeout=60)
        for _ in range(60):
            try:
                if (await c.get("/api/health")).status_code == 200:
                    break
            except httpx.HTTPError:
                await asyncio.sleep(0.5)
        r = await c.post("/api/login", json={"username": "admin", "password": PW})
        assert r.status_code == 200, r.text
        ck = "; ".join(f"{k}={v}" for k, v in c.cookies.items())
        await asyncio.sleep(1)
        ids = [n for n, _, _ in names]

        print("== 1. 작업 전후 비교")
        a = (await c.post("/api/field/snaps/lab", json={"nodes": ids, "title": "작업 전"})).json()
        ok("세 대의 상태를 저장", all(n["ok"] for n in a.get("nodes", [{"ok": 0}])), a)
        await asyncio.sleep(1.1)
        a2 = (await c.post("/api/field/snaps/lab", json={"nodes": ids, "title": "그대로"})).json()
        d = (await c.get("/api/field/snaps/lab/diff", params={"a": a["id"], "b": a2["id"]})).json()
        ok("바뀐 게 없으면 다른 점 0건", d["tot"] == {"bad": 0, "check": 0, "note": 0}, [(x["name"], i["k"], i) for x in d["devs"] for i in x["items"] if i["sev"]])
        D.BROKEN.add("ALL")
        await asyncio.sleep(1.1)
        b = (await c.post("/api/field/snaps/lab", json={"nodes": ids, "title": "작업 후"})).json()
        D.BROKEN.clear()
        d = (await c.get("/api/field/snaps/lab/diff", params={"a": b["id"], "b": a["id"]})).json()
        core = next(x for x in d["devs"] if x["name"] == "SW-CORE")
        it = {i["k"]: i for i in core["items"]}
        ok("먼저 저장한 것을 '전'으로 놓음", d["a"]["title"] == "작업 전")
        ok("없어진 OSPF 이웃을 문제로 표시", it["ospf"]["sev"] == 3 and "1.1.1.3" in str(it["ospf"]["gone"]) and len(it["ospf"]["gone"]) == 1, it["ospf"])
        ok("Dead time 이 달라진 이웃은 바뀐 것으로 보지 않음", not it["ospf"]["chg"], it["ospf"])
        ok("내려간 인터페이스를 문제로 표시", it["if"]["sev"] == 3 and any("Vlan20" in x[0] for x in it["if"]["chg"]), it["if"])
        ok("BGP 끊김을 문제로 표시", it["bgp"]["sev"] == 3 and "Established" in it["bgp"]["chg"][0][0] and "Idle" in it["bgp"]["chg"][0][1], it["bgp"])
        ok("포트 채널 멤버 끊김을 표시", it["po"]["sev"] == 3, it["po"])
        ok("없어진 CDP 이웃을 이름으로 표시", "SW-ACC-2" in str(it["nbr"]["gone"]), it["nbr"])
        ok("없어진 경로만 표시 (경과 시간은 무시)", len(it["route"]["gone"]) == 1 and not it["route"]["chg"], it["route"])
        ok("설정에서 지워진 줄을 표시", it["cfg"]["gone"] == 3 and any("to-SERVER" in x for x in it["cfg"]["diff"]), it["cfg"])
        ok("HSRP 상태 바뀜을 표시", it["hsrp"]["sev"] >= 2 and it["hsrp"]["chg"], it["hsrp"])
        raw = b"".join(p.read_bytes() for p in Path(data).glob("snaps/lab/*.snap"))
        ok("저장 파일은 암호화", b"SW-CORE" not in raw and len(raw) > 1000)
        r = await c.get("/api/field/snaps/lab/diff", params={"a": "../../credentials", "b": a["id"]})
        ok("경로를 벗어난 이름은 거절", r.status_code == 400, r.text)
        ok("삭제", (await c.delete(f"/api/field/snaps/lab/{b['id']}")).json() == {"ok": True})

        print("== 2. 포트 찾기")
        r = (await c.post("/api/field/find/lab", json={"q": "10.10.10.22"})).json()
        e = [x for x in r.get("found", []) if x["edge"]]
        ok("IP 로 찾아 마지막 스위치와 포트를 알려 줌", len(e) == 1 and (e[0]["name"], e[0]["port"], e[0]["vlan"]) == ("SW-ACC-1", "Gi1/0/6", "10"), r)
        ok("중간 스위치는 이웃 방향으로 구분", sum(1 for x in r["found"] if not x["edge"]) == 2, r["found"])
        ok("포트 상세(설명 · 오류)를 같이 보여 줌", "CRC" in r["detail"], r["detail"])
        for q in ("0050.56bb.0031", "00:50:56:BB:00:31", "00-50-56-bb-00-31"):
            r = (await c.post("/api/field/find/lab", json={"q": q})).json()
            e = [x for x in r.get("found", []) if x["edge"]]
            ok(f"MAC 표기 {q}", len(e) == 1 and e[0]["name"] == "SW-ACC-2" and e[0]["port"] == "Gi1/0/9", r)
        r = (await c.post("/api/field/find/lab", json={"q": "10.10.10.99"})).json()
        ok("없는 IP 는 이유를 알려 줌", r["found"] == [] and "ARP" in r["msg"], r)
        r = await c.post("/api/field/find/lab", json={"q": "10.0.0.1; reload"})
        ok("명령을 끼워 넣은 값은 거절", r.status_code == 400, r.text)

        print("== 3. 현장 진단")
        r = (await c.get("/api/field/me")).json()
        ok("내 어댑터 · 게이트웨이", "adapters" in r and "hint" in r, r)
        r = (await c.post("/api/field/diag", json={"kind": "tcp", "host": "127.0.0.1", "ports": "23001, 1"})).json()
        ok("포트 열림 · 닫힘 구분", [x["state"] for x in r["ports"]] == ["open", "closed"] or WIN and r["ports"][0]["state"] == "open", r)
        for body, nm in (({"kind": "tcp", "host": "127.0.0.1", "ports": ",".join(str(i) for i in range(1, 30))}, "포트 20개 초과"), ({"kind": "ping", "host": "-f 10.0.0.1"}, "옵션처럼 보이는 주소"),
                         ({"kind": "ping", "host": "a;id"}, "명령 끼워 넣기"), ({"kind": "ping", "host": "224.0.0.1"}, "멀티캐스트"), ({"kind": "x", "host": "a"}, "모르는 종류")):
            ok(f"거절: {nm}", (await c.post("/api/field/diag", json=body)).status_code == 400)
        r = (await c.post("/api/field/diag", json={"kind": "dns", "host": "localhost"})).json()
        ok("이름 찾기", r["ok"] and r["addrs"], r)
        r = (await c.post("/api/field/diag", json={"kind": "cert", "host": "127.0.0.1", "port": 23001})).json()
        ok("TLS 가 아닌 포트는 오류를 알려 줌", not r["ok"] and r.get("err"), r)

        print("== 4. 시리얼 콘솔")
        r = (await c.get("/api/serial/ports")).json()
        ok("포트 목록", r["ok"] and r["ports"][0]["port"] == (tport or "loop://"), r)
        W = dict(additional_headers={"Cookie": ck, "Origin": B})

        async def recv_until(ws, want, sec=6):
            buf, end = "", time.time() + sec
            while time.time() < end and want not in buf:
                try:
                    buf += await asyncio.wait_for(ws.recv(), max(0.1, end - time.time()))
                except (asyncio.TimeoutError, websockets.ConnectionClosed):
                    break
            return buf
        if mfd is not None:
            import termios
            got = bytearray()

            def device():                              # 9600 이 아니면 깨진 글자를 돌려주는 장비
                x = os.read(mfd, 4096)
                got.extend(x)
                sp = termios.tcgetattr(sfd)[4]
                if b"\r" in x:
                    os.write(mfd, b"\r\nSwitch>" if sp == termios.B115200 else bytes([0xF8, 0x80, 0xFF, 0x86, 0xE0]))
            asyncio.get_running_loop().add_reader(mfd, device)
            async with websockets.connect("ws://127.0.0.1:8096/ws/serial", **W) as ws:
                await ws.send(json.dumps({"port": tport, "baud": 115200}))
                x = await recv_until(ws, "ready")
                ok("포트 열기", '"ready"' in x, x)
                await ws.send(json.dumps({"type": "data", "data": "\r"}))
                ok("장비 응답이 화면에", "Switch>" in await recv_until(ws, "Switch>"))
                async with websockets.connect("ws://127.0.0.1:8096/ws/serial", **W) as w2:
                    await w2.send(json.dumps({"port": tport, "baud": 9600}))
                    ok("같은 포트는 한 번에 한 사람만", "쓰고 있습니다" in await recv_until(w2, "쓰고"))
                got.clear()
                t0 = time.time()
                await ws.send(json.dumps({"type": "paste", "data": "conf t\nint vlan 10\nend", "gap": 200}))
                await asyncio.sleep(1.2)
                ok("여러 줄 붙여넣기는 한 줄씩 나눠 보냄", bytes(got) == b"conf t\rint vlan 10\rend\r", bytes(got))
            await asyncio.sleep(0.8)
            async with websockets.connect("ws://127.0.0.1:8096/ws/serial", **W) as ws:
                await ws.send(json.dumps({"port": tport, "auto": True}))
                x = await recv_until(ws, "ready", 15)
                ok("속도 자동 찾기", '"baud": 115200' in x, x)
            asyncio.get_running_loop().remove_reader(mfd)
            logs = [p for p in Path(data, "sessions").glob("*serial*")]
            await asyncio.sleep(0.6)
            ok("콘솔 기록을 암호화해 남김", logs and all(p.read_text().startswith("FOENC1") for p in logs), [p.read_text()[:30] for p in logs])
        else:
            async with websockets.connect("ws://127.0.0.1:8096/ws/serial", **W) as ws:
                await ws.send(json.dumps({"port": "loop://", "baud": 9600}))
                await recv_until(ws, "ready")
                await ws.send(json.dumps({"type": "data", "data": "hello"}))
                ok("시리얼 되돌림 시험", "hello" in await recv_until(ws, "hello"))
        async with websockets.connect("ws://127.0.0.1:8096/ws/serial", **W) as ws:
            await ws.send(json.dumps({"port": "/etc/passwd"}))
            ok("포트가 아닌 파일은 거절", "포트 이름" in await recv_until(ws, "포트"))
        async with websockets.connect("ws://127.0.0.1:8096/ws/serial", additional_headers={"Origin": B}) as ws:
            ok("로그인 없이는 거절", "로그인" in await recv_until(ws, "로그인"))
        async with websockets.connect("ws://fabric.corp.local:8096/ws/serial", sock=socket.create_connection(("127.0.0.1", 8096)), additional_headers={"Cookie": ck, "Origin": "http://fabric.corp.local:8096"}) as ws:
            ok("다른 PC 이름으로 접속한 화면은 거절", "그 PC" in await recv_until(ws, "그 PC"))

        print("== 5. 파일 서버")
        img = os.urandom(3_000_000)
        H = {"Content-Type": "application/octet-stream", "X-FabricOps": "1"}
        r = await c.put("/api/files/up/c2960x.bin", content=img, headers=H)
        import hashlib
        ok("파일 올리기와 MD5", r.status_code == 200 and r.json()["md5"] == hashlib.md5(img).hexdigest(), r.text)
        ok("같은 이름은 덮어쓰지 않음", (await c.put("/api/files/up/c2960x.bin", content=b"x", headers=H)).status_code == 409)
        ok("확인 헤더가 없으면 거절 (다른 사이트의 요청)", (await c.put("/api/files/up/evil.bin", content=b"x", headers={"Content-Type": "application/octet-stream"})).status_code == 415)
        for bad in ("..%2f..%2fcredentials.json", "..%5cadmin.json", ".hidden", "nul", "a%00b"):
            ok(f"위험한 이름 거절: {bad}", (await c.put(f"/api/files/up/{bad}", content=b"x", headers=H)).status_code in (400, 404, 405), bad)
        ok("꺼져 있으면 TFTP 응답 없음", tftp(1, "c2960x.bin", 6969) == "timeout")
        r = await c.post("/api/files/serve", json={"kind": "tftp", "on": True, "allow": "0.0.0.0/0"})
        ok("모든 주소 허용은 거절", r.status_code == 400, r.text)
        r = await c.post("/api/files/serve", json={"kind": "tftp", "on": True, "allow": "10.1.1.0/24", "minutes": 5})
        ok("TFTP 켜기", r.status_code == 200, r.text)
        ok("허용하지 않은 주소에는 대답하지 않음", await asyncio.to_thread(tftp, 1, "c2960x.bin", 6969) == "timeout")
        r = await c.post("/api/files/serve", json={"kind": "tftp", "on": True, "tid": "lab", "minutes": 5})
        ok("켜져 있을 때 바로 다시 켤 수 있음", r.status_code == 200, r.text)
        x = await asyncio.to_thread(tftp, 1, "c2960x.bin", 6969)
        ok("TFTP 로 내려받은 파일이 같음 (3MB)", x == img, x[:40] if isinstance(x, (bytes, str)) else x)
        ok("장비식 경로 flash:/… 도 처리", await asyncio.to_thread(tftp, 1, "flash:/c2960x.bin", 6969) == img)
        for bad in ("../credentials.json", "..\\..\\admin.json", "/etc/passwd", "....//master.key"):
            x = await asyncio.to_thread(tftp, 1, bad, 6969)
            ok(f"폴더 밖 파일은 못 가져감: {bad}", isinstance(x, str) and x.startswith("err:"), x[:60])
        ok("받기는 기본으로 꺼짐", await asyncio.to_thread(tftp, 2, "run.cfg", 6969, b"hostname A") == "err:write disabled")
        await c.post("/api/files/serve", json={"kind": "tftp", "on": True, "tid": "lab", "write": True, "minutes": 5})
        body = b"hostname SW1\n" * 900
        ok("받기를 켜면 설정 파일을 받음", await asyncio.to_thread(tftp, 2, "run.cfg", 6969, body) is True and Path(data, "files", "run.cfg").read_bytes() == body)
        ok("받을 때도 덮어쓰지 않음", await asyncio.to_thread(tftp, 2, "c2960x.bin", 6969, b"x") == "err:file exists")
        await c.post("/api/files/serve", json={"kind": "tftp", "on": False})
        ok("끄면 응답 없음", await asyncio.to_thread(tftp, 1, "c2960x.bin", 6969) == "timeout")
        r = (await c.post("/api/files/serve", json={"kind": "scp", "on": True, "tid": "lab", "minutes": 5})).json()
        ok("SCP 켜면 한 번 쓸 계정을 만듦", r.get("user") and len(r.get("pw", "")) >= 14, r)
        K = dict(host="127.0.0.1", port=2299, known_hosts=None, client_keys=None, agent_path=None, config=None)
        async with asyncssh.connect(username=r["user"], password=r["pw"], **K) as con:
            await asyncssh.scp((con, "/c2960x.bin"), data + "/got.bin")
            ok("SCP 로 내려받은 파일이 같음", Path(data, "got.bin").read_bytes() == img)
            async with con.start_sftp_client() as sf:
                Path(data, "up.txt").write_text("x")
                for nm, co in (("상위 폴더 읽기", sf.get("../credentials.json", data + "/x1")), ("절대 경로 읽기", sf.get("/etc/passwd", data + "/x2")), ("받기 꺼진 동안 쓰기", sf.put(data + "/up.txt", "new.txt")),
                               ("지우기", sf.remove("c2960x.bin")), ("이름 바꾸기", sf.rename("c2960x.bin", "z.bin")), ("폴더 만들기", sf.mkdir("d")), ("링크 만들기", sf.symlink("/etc/passwd", "l"))):
                    try:
                        await co
                        ok(f"SFTP 거절: {nm}", False, "됨")
                    except (asyncssh.SFTPError, OSError):
                        ok(f"SFTP 거절: {nm}", True)
            try:
                x = await con.run("id", check=False)
                ok("셸은 열리지 않음", "uid=" not in str(x.stdout), x.stdout)
            except asyncssh.Error:
                ok("셸은 열리지 않음", True)
        try:
            await asyncssh.connect(username=r["user"], password="wrong", **K)
            ok("틀린 비밀번호 거절", False)
        except asyncssh.PermissionDenied:
            ok("틀린 비밀번호 거절", True)
        old = {**K, "server_host_key_algs": ["ssh-rsa"], "signature_algs": ["ssh-rsa"], "kex_algs": ["diffie-hellman-group14-sha1"], "encryption_algs": ["aes128-cbc"]}
        try:
            async with asyncssh.connect(username=r["user"], password=r["pw"], **old) as con:
                await asyncssh.scp((con, "/c2960x.bin"), data + "/got_old.bin")
            why = ""
        except (asyncssh.Error, OSError) as e:
            why = str(e)
        ok("SCP: ssh-rsa 서명만 되는 옛 스위치도 받아 감", not why, why)
        con = await asyncssh.connect(username=r["user"], password=r["pw"], **K)
        await c.post("/api/files/serve", json={"kind": "scp", "on": False})
        try:
            await asyncio.wait_for(con.wait_closed(), 5)
            cut = True
        except asyncio.TimeoutError:
            cut = False
        ok("끄면 이미 붙어 있던 장비도 끊음", cut)
        lst = (await c.get("/api/files")).json()
        ok("전송 기록이 남음", any("보냄 c2960x.bin" in x["what"] and x["ok"] for x in lst["log"]) and any("bad" not in x["what"] and not x["ok"] for x in lst["log"]), lst["log"][:3])
        ok("파일 삭제", (await c.delete("/api/files/run.cfg")).status_code == 200)

        print("== 6. 기록에 비밀이 없는지")
        au = Path(data, "audit.jsonl").read_text(encoding="utf-8")
        ok("작업 기록에 비밀번호가 없음", D.PW not in au and PW not in au and r["pw"] not in au)
    finally:
        srv.terminate()
        srv.wait(10)
        log.close()
    t = Path(data, "srv.log").read_text(encoding="utf-8", errors="replace")
    ok("서버 로그에 처리 못 한 오류가 없음", "Traceback" not in t, t[-1500:])
    print(f"[결과] {N - len(BAD)}/{N}" + (f"  실패: {BAD}" if BAD else ""))
    sys.exit(1 if BAD else 0)


asyncio.run(main())
