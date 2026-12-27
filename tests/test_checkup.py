"""정기점검 · 장비 정보 수집 · 초기 설정 · 방문 기록 시험. 서버를 실제로 띄우고 시험용 장비에 접속합니다.
실행: python -W ignore tests/test_checkup.py"""
import asyncio
import json
import os
import re
import secrets
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "backend"))
import httpx  # noqa: E402
import websockets  # noqa: E402

import fake_devices as D  # noqa: E402
import health as H  # noqa: E402
from health_samples import ENV, MORE  # noqa: E402

N, BAD = 0, []
PW = "Check-Test-1234"
PORT = 8097
B = f"http://127.0.0.1:{PORT}"
WIN = os.name == "nt"


def ok(name, cond, info=""):
    global N
    N += 1
    print(("  [OK] " if cond else "  [실패] ") + name + (f"  → {str(info)[:700]}" if not cond else ""), flush=True)
    if not cond:
        BAD.append(name)


def st(f, raw, *ks, prev=None, gap=0):
    j = H.judge(f, raw, prev, gap)
    return tuple(j[k]["st"] for k in ks)


def unit():
    print("== 1. 제조사별 출력 판정")
    want = {"ios-c3850": ("ok", "bad", "ok"), "ios-2960": ("ok", "ok", "ok"), "ios-isr4k": ("ok", "ok", "ok"), "ios-isrg2": ("ok", "ok", "ok"), "asa": ("bad", "ok", "ok"), "junos": ("ok", "bad", "ok")}
    for k, (f, t) in ENV.items():
        ok(f"전원 · 팬 · 온도 {k}", st(f, {"env": t}, "power", "fan", "temp") == want[k], st(f, {"env": t}, "power", "fan", "temp"))
    x = {k: H.judge(f, r) for k, (f, r) in MORE.items()}
    ok("AOS-CX: 입력 끊긴 전원과 고장 난 팬", (x["cx"]["power"]["st"], x["cx"]["fan"]["st"], x["cx"]["temp"]["st"]) == ("bad", "bad", "ok"), x["cx"])
    ok("H3C: CPU · 메모리 · 팬 · 기준 온도", (x["h3c"]["cpu"]["val"], x["h3c"]["mem"]["val"], x["h3c"]["fan"]["st"], x["h3c"]["temp"]["val"]) == ("6%", "44%", "bad", "최고 38℃"), x["h3c"])
    ok("화웨이: 전기가 안 들어오는 전원과 고장 난 팬", (x["hw"]["power"]["st"], x["hw"]["fan"]["st"], x["hw"]["cpu"]["val"], x["hw"]["mem"]["val"]) == ("bad", "bad", "13%", "39%"), x["hw"])
    ok("FortiGate: 센서 알람 · CPU · 메모리", (x["forti"]["power"]["st"], x["forti"]["cpu"]["val"], x["forti"]["mem"]["val"], x["forti"]["up"]["val"]) == ("bad", "1%", "39.4%", "45일"), x["forti"])
    ok("Junos: CPU 는 5분 평균, 알람, 거의 찬 /var", (x["jre"]["cpu"]["val"], x["jre"]["alarm"]["st"], x["jre"]["disk"]["st"]) == ("12%", "bad", "warn"), x["jre"])
    ok("ASA · NX-OS CPU 와 메모리", (x["asa2"]["cpu"]["val"], x["asa2"]["mem"]["val"], x["nx"]["cpu"]["val"], x["nx"]["mem"]["val"]) == ("9%", "43%", "10%", "31.1%"))
    print("== 2. 틀리게 읽지 않는지")
    red = "Power                Input  Output Output\nSupply Model Capacity Current Current Power Status\n------ ----- -------- ------- ------- ------ ------\n1 PWR-1011-AC-RED 1000W 0.70A 11.58A 139.0W Ok\n2 PWR-1011-AC-RED 1000W 0.68A 11.31A 134.0W Ok"
    ok("모델 이름의 RED 를 이상으로 읽지 않음", st("eos", {"env_p": red}, "power") == ("ok",))
    ok("알 수 없는 출력은 정상이라고 하지 않음", st("ios", {"cpu": "something new", "ntp": "???", "disk": "abc", "saved": "xyz"}, "cpu", "ntp", "disk", "saved") == ("unk",) * 4, H.judge("ios", {"saved": "xyz"})["saved"])
    ok("출력이 없으면 해당 없음", set(st("ios", {}, *H.NAME)) == {"none"}, H.judge("ios", {}))
    ok("장비가 모르는 명령을 구분", all(H.unsupported(x) for x in ("\n% Invalid input detected at '^' marker.", "Error: Unrecognized command found at '^' position.", "syntax error, expecting <command>.", "Unknown action 0")) and not H.unsupported("CPU utilization for five seconds: 1%/0%"))
    s1 = "Switch/Stack Mac Address : 0011.2233.4400\n                                             H/W   Current\nSwitch#   Role    Mac Address     Priority Version  State \n-----------------------\n*1       Active   0011.2233.4400     15     V01     Ready\n 2       Standby  0011.2233.5500     14     V01     Ready"
    s2 = s1.replace("14     V01     Ready", "0              Removed")
    ok("스택 정상 / 한 대 빠짐", st("ios", {"stack": s1}, "ha") + st("ios", {"stack": s2}, "ha") == ("ok", "bad"))
    s3 = "\n".join(s1.split("\n")[:-1])
    ok("지난번 두 대이던 스택에 한 대만 보이면 이상", st("ios", {"stack": s3}, "ha", prev={"stack": s1}) == ("bad",) and st("ios", {"stack": s3}, "ha") == ("none",))
    fo = "Failover On\nThis host: Primary - Active\nOther host: Secondary - Standby Ready\n"
    ok("ASA 이중화: 정상 / 상대 고장 / 안 씀", st("asa", {"fo": fo}, "ha") + st("asa", {"fo": fo.replace("Standby Ready", "Failed")}, "ha") + st("asa", {"fo": "Failover Off"}, "ha") == ("ok", "bad", "none"))
    up = "SW1 uptime is 2 days, 3 hours\nSystem returned to ROM by power-on"
    ok("지난 점검 뒤 재시작을 알아챔", st("ios", {"ver": up}, "up", prev={"ver": up}, gap=86400 * 30) == ("warn",) and st("ios", {"ver": up}, "up", prev={"ver": up}, gap=3600) == ("ok",))
    sv = "! Last configuration change at 10:00:00 KST Mon Dec 7 2026 by kim\n! NVRAM config last updated at {} by kim"
    ok("설정 저장: 했음 / 안 했음 / 기록 없음", st("ios", {"saved": sv.format("10:00:30 KST Mon Dec 7 2026")}, "saved") + st("ios", {"saved": sv.format("09:00:00 KST Sun Dec 6 2026")}, "saved") +
       st("ios", {"saved": sv.split("\n")[0]}, "saved") + st("ios", {"saved": ""}, "saved") == ("ok", "warn", "warn", "ok"))
    i1 = "GigabitEthernet1/0/1 is up, line protocol is up (connected)\n     1000000 packets input, 1 bytes, 0 no buffer\n     {} input errors, {} CRC, 0 frame\n     1000000 packets output, 1 bytes\n     0 output errors, 0 collisions"
    ok("에러 카운터는 늘어난 만큼만 셈", st("ios", {"ifs": i1.format(5000, 5000)}, "err", prev={"ifs": i1.format(4990, 4990)}) + st("ios", {"ifs": i1.format(5000, 5000)}, "err", prev={"ifs": i1.format(100, 100)}) == ("ok", "warn"),
       H.judge("ios", {"ifs": i1.format(5000, 5000)}, {"ifs": i1.format(100, 100)})["err"])
    ok("카운터를 지운 뒤에는 지금 값으로", st("ios", {"ifs": i1.format(5, 5)}, "err", prev={"ifs": i1.format(9000, 9000)}) == ("ok",))
    big = "Interface junk\n" * 20000 + ("a" * 5000 + " ") * 20 + "\n" + "1 " * 50000
    t0 = time.time()
    for f in H.CMDS:
        H.judge(f, {k: big for k in ("ver", "cpu", "mem", "env", "env_p", "stack", "hsrp", "vrrp", "po", "ospf", "bgp", "ifs", "optic", "ntp", "saved", "disk", "log", "fo", "vpc", "mlag", "vsx", "re", "alarm", "boot")}, {})
    ok("엉뚱한 큰 출력에도 멈추지 않음 (제조사 9가지, 40초 안)", time.time() - t0 < 40, f"{time.time() - t0:.1f}초")


async def unit_app():
    """서버 코드의 계산 부분 (접속하지 않음)"""
    os.environ.update(DATA_DIR=tempfile.mkdtemp(), SECRET_KEY=secrets.token_hex(32), ADMIN_PASSWORD=PW)
    import app as A
    import checkup as C
    import ext as E
    import field as FT
    import provision as P
    out = {"t": ""}

    async def fake(tid, n, lines, cap=0):
        return out["t"]
    real, E.ssh_script = E.ssh_script, fake
    cmds = ["show version", "show interfaces", "show logging"]
    whole = "SW1#show version\nIOS 15\nSW1#show interfaces\nGi1 is up\nGi2 is up\nSW1#show logging\nlog\nSW1#"
    res = []
    for t in (whole, whole[:whole.index("Gi2")], whole[:-4], whole + "exit"):
        out["t"], cut = t, set()
        await FT._run_each("x", {}, "ios", cmds, 5, cut)
        res.append(cut)
    E.ssh_script = real
    ok("끝까지 오지 않은 출력을 알아챔", res == [set(), {"show interfaces", "show logging"}, {"show logging"}, set()], res)
    it = {"err": H.item("ok", "0"), "lost": H.item("bad", "1"), "cpu": H.item("ok", "5%")}
    C.half(it, {"ifs"})
    ok("그 출력으로 본 항목은 못 읽음, 찾은 문제는 그대로", [it[k]["st"] for k in ("err", "lost", "cpu")] == ["unk", "bad", "ok"], it)
    ok("읽은 항목이 하나도 없으면 정상으로 세지 않음", C.tally({"nodes": {"a": {"items": {k: H.item("none") for k in ("cpu", "mem")}}}})["ok"] == 0)
    L = P.allowed(list(range(2, 900, 3)))
    ok("허용 VLAN 이 많으면 줄을 나눔 (Cisco 는 한 줄 254자까지)", all(len(x) < 254 for x in L) and L[0].startswith(" switchport trunk allowed vlan 2,") and all(" vlan add " in x for x in L[1:]) and sum(x.count(",") + 1 for x in L) == 300, L[:2])
    ok("VRRP 그룹 번호는 1~255", [P.vrid({"vlan": v}) for v in (1, 100, 255, 256, 510, 4094)] == [1, 100, 255, 1, 255, 14])
    for i in range(9000):
        A.audit("u", "시험", "한글 대상 " * 5, i=i)
    L = list(A.audit_rev())
    ok("작업 기록을 끝에서부터 읽어도 빠짐없이", len(L) == 9000 and [json.loads(x)["i"] for x in L[:3]] == [8999, 8998, 8997] and L[::-1] == A.AUDIT_FILE.read_text(encoding="utf-8").splitlines())


async def wait(c, j, sec=90):
    for _ in range(sec * 2):
        r = (await c.get(f"/api/jobs/{j['id']}")).json()
        if r.get("state") != "run":
            return r
        await asyncio.sleep(0.5)
    return {"state": "시간 초과"}


async def console(ck, node, lines, port=PORT):
    """웹 콘솔로 사람처럼 접속해 명령을 침"""
    async with websockets.connect(f"ws://127.0.0.1:{port}/ws/console/lab/{node}", additional_headers={"Cookie": ck, "Origin": B}) as ws:
        await ws.send(json.dumps({"type": "auth", "cols": 120, "rows": 30}))
        await asyncio.sleep(1)
        for l in lines:
            await ws.send(json.dumps({"type": "data", "data": l + "\r"}))
            await asyncio.sleep(0.4)
        await asyncio.sleep(0.5)
    await asyncio.sleep(0.6)


async def main():
    unit()
    await unit_app()
    data = tempfile.mkdtemp()
    os.makedirs(data + "/topologies")
    names = [("SW-CORE", 23101, "l3switch"), ("SW-ACC-1", 23102, "l2switch"), ("SW-ACC-2", 23103, "l2switch")]
    nodes = [{"id": n, "name": n, "type": ty, "x": i * 100, "y": 0, "vendor": "Cisco", "os": "IOS", "ip": f"10.99.12.{11 + i}", "mgmt": {"host": "127.0.0.1", "port": p, "proto": "ssh"}} for i, (n, p, ty) in enumerate(names)]
    nodes.append({"id": "SW-DEAD", "name": "SW-DEAD", "type": "l2switch", "x": 0, "y": 99, "vendor": "Cisco", "os": "IOS", "mgmt": {"host": "127.0.0.1", "port": 23199, "proto": "ssh"}})
    nodes += [{"id": "SW-TN", "name": "SW-TN", "type": "l2switch", "x": 0, "y": 199, "vendor": "Cisco", "os": "IOS", "mgmt": {"host": "127.0.0.1", "port": 23105, "proto": "telnet"}},
              {"id": "SW-SLOW", "name": "SW-SLOW", "type": "l2switch", "x": 0, "y": 299, "vendor": "Cisco", "os": "IOS", "mgmt": {"host": "127.0.0.1", "port": 23106, "proto": "ssh"}},
              {"id": "SW-CUT", "name": "SW-CUT", "type": "l2switch", "x": 0, "y": 399, "vendor": "Cisco", "os": "IOS", "mgmt": {"host": "127.0.0.1", "port": 23107, "proto": "ssh"}}]
    json.dump({"id": "lab", "name": "시험망", "nodes": nodes, "links": [], "groups": []}, open(data + "/topologies/lab.json", "w"))
    json.dump({"id": "other", "name": "다른 고객사", "nodes": [{**nodes[0], "id": "OT-1", "name": "OT-1"}], "links": [], "groups": []}, open(data + "/topologies/other.json", "w"))
    json.dump({"topologies": {k: {"default": {"username": D.USER, "password": D.PW}} for k in ("lab", "other")}}, open(data + "/credentials.json", "w"))
    for n, p, _ in names:
        await D.start_ssh(n, p)
    await D.start_telnet("SW-TN", 23105)
    await D.start_ssh("SW-SLOW", 23106)
    await D.start_ssh("SW-CUT", 23107)
    env = {**os.environ, "SECRET_KEY": secrets.token_hex(32), "ADMIN_PASSWORD": PW, "DATA_DIR": data, "SYSLOG_PORT": "0", "FLOW_PORT": "0", "SFLOW_PORT": "0", "CHECK_METHOD": "tcp", "MONITOR_INTERVAL": "5", "PYTHONWARNINGS": "ignore"}
    log = open(data + "/srv.log", "wb")
    boot = lambda: subprocess.Popen([sys.executable, "-m", "uvicorn", "app:app", "--port", str(PORT)], cwd=str(HERE.parent / "backend"), env=env, stdout=log, stderr=log)      # noqa: E731
    srv = boot()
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
        live = [n for n, _, _ in names]

        print("== 3. 정기점검")
        t0 = time.time()
        j = (await c.post("/api/checkup/lab/run", json={"nodes": live + ["SW-DEAD"], "title": "12월 정기점검", "backup": True})).json()
        ok("뒤에서 실행을 시작", j.get("state") == "run" and j["total"] == 4, j)
        ok("같은 점검을 두 번 시작하지 않음", (await c.post("/api/checkup/lab/run", json={"nodes": live})).status_code == 409)
        r = await wait(c, j)
        ok(f"네 대 점검이 끝남 ({time.time() - t0:.0f}초)", r["state"] == "done" and r["done"] == 4 and r["fail"] == 1, r)
        a = (await c.get(f"/api/checkup/lab/{r['res']}")).json()
        core = a["nodes"]["SW-CORE"]["items"]
        ok("정상 장비는 모두 정상", all(x["st"] in ("ok", "none") for x in core.values()), {k: x for k, x in core.items() if x["st"] not in ("ok", "none")})
        ok("접속하지 못한 장비는 이유와 함께 따로 셈", a["tally"] == {"bad": 0, "warn": 0, "ok": 3, "unk": 0, "err": 1} and a["nodes"]["SW-DEAD"]["err"], a["tally"])
        ok("설정 백업도 함께 받음", a["nodes"]["SW-CORE"]["bk"].get("name"), a["nodes"]["SW-CORE"].get("bk"))
        ok("OS 버전을 버전 화면에도 반영", any(v["id"] == "SW-CORE" and v["ver"] == "15.2(7)E8" for v in (await c.get("/api/versions/lab")).json()))
        f = next(Path(data, "checkups/lab", a["id"]).glob("*.raw")).read_bytes()
        ok("결과와 원문을 암호화해 저장", b"FOENC1" in f[:10] and b"uptime" not in f and b"FOENC1" in Path(data, "checkups/lab", a["id"], "meta.chk").read_bytes()[:10])
        D.BROKEN.add("ALL")
        r = await wait(c, (await c.post("/api/checkup/lab/run", json={"nodes": live, "title": "1월"})).json())
        b = (await c.get(f"/api/checkup/lab/{r['res']}")).json()
        x = b["nodes"]["SW-CORE"]["items"]
        ok("고장을 모두 찾아냄", {k for k, v in x.items() if v["st"] in ("warn", "bad")} == {"cpu", "power", "fan", "gw", "po", "ospf", "bgp", "errdis", "err", "lost", "optic", "ntp", "saved", "log"}, {k: v["st"] for k, v in x.items()})
        ok("지난 점검과 비교한 내용", "사라진 이웃 1.1.1.3" in x["ospf"]["rows"] and "to-SERVER" in x["lost"]["rows"][0] and "3.8 dB" in x["optic"]["rows"][0] and b["nodes"]["SW-CORE"]["prev"]["id"] == a["id"], x["optic"])
        ok("없는 항목으로 떨어지지 않음", x["alarm"]["st"] == x["ha"]["st"] == "none")
        r = await c.get(f"/api/checkup/lab/{b['id']}/raw", params={"node": "SW-CORE", "k": "power"})
        ok("판단한 원문 보기", "No Input Power" in r.text and r.json()["out"][0]["cmd"] == "show environment all", r.text[:300])
        u = f"/api/checkup/lab/{b['id']}"
        r = (await c.put(u, json={"mark": {"node": "SW-CORE", "k": "ntp", "st": "known", "note": "NTP 서버 이전 중"}, "note": "전원 B 교체 필요"})).json()
        ok("'알고 있음' 표시와 총평", r["marks"]["SW-CORE"]["ntp"]["by"] == "admin" and r["note"] == "전원 B 교체 필요", r)
        ok("잘못된 표시 거절", [(await c.put(u, json={"mark": m})).status_code for m in ({"node": "x", "k": "ntp", "st": "known"}, {"node": "SW-CORE", "k": "zz", "st": "known"}, {"node": "SW-CORE", "k": "ntp", "st": "ok"}, "a")] == [400] * 4)
        r = await wait(c, (await c.post("/api/checkup/lab/run", json={"nodes": ["SW-CORE"]})).json())
        d = (await c.get(f"/api/checkup/lab/{r['res']}")).json()
        ok("같은 내용이면 '알고 있음'이 이어짐", d["marks"].get("SW-CORE", {}).get("ntp", {}).get("carry") is True and "power" not in d["marks"]["SW-CORE"], d["marks"])
        ok("이미 센 에러 · 로그는 다시 세지 않음", d["nodes"]["SW-CORE"]["items"]["err"]["st"] == "ok" and d["nodes"]["SW-CORE"]["items"]["log"]["st"] == "ok", d["nodes"]["SW-CORE"]["items"]["log"])
        ok("이름을 안 적으면 달 이름", "정기점검" in d["title"])
        D.BROKEN.clear()
        r = await c.put("/api/checkup-opts/lab", json={**H.LIMITS, "mem_w": 20, "mem_b": 95})
        r2 = await wait(c, (await c.post("/api/checkup/lab/run", json={"nodes": ["SW-CORE"]})).json())
        d = (await c.get(f"/api/checkup/lab/{r2['res']}")).json()
        ok("바꾼 기준으로 판정", r.status_code == 200 and d["nodes"]["SW-CORE"]["items"]["mem"]["st"] == "warn", d["nodes"]["SW-CORE"]["items"]["mem"])
        ok("앞뒤가 안 맞는 기준 거절", (await c.put("/api/checkup-opts/lab", json={"cpu_w": 95, "cpu_b": 50})).status_code == 400)
        L = (await c.get("/api/checkup/lab")).json()
        ok("목록은 새것부터", [q["id"] for q in L["list"]] == sorted((q["id"] for q in L["list"]), reverse=True) and len(L["list"]) == 4 and L["job"] is None, len(L["list"]))
        ok("없는 점검 · 경로 조작 거절", [(await c.get(f"/api/checkup/lab/{q}")).status_code for q in ("20260101-000000-aaaa", "..%2f..%2fusers", ".hidden")] == [404, 404, 400], "")
        ok("삭제", (await c.delete(f"/api/checkup/lab/{d['id']}")).status_code == 200 and not Path(data, "checkups/lab", d["id"]).exists())
        j = (await c.post("/api/checkup/lab/run", json={"nodes": live})).json()
        await c.post(f"/api/jobs/{j['id']}/stop")
        r = await wait(c, j)
        ok("중간에 멈출 수 있음", r["state"] in ("stop", "err"), r)

        await c.put("/api/checkup-opts/lab", json=H.LIMITS)
        r = await wait(c, (await c.post("/api/checkup/lab/run", json={"nodes": ["SW-TN", "SW-SLOW"], "title": "텔넷과 느린 장비"})).json())
        g = (await c.get(f"/api/checkup/lab/{r['res']}")).json()["nodes"]
        ok("텔넷 장비도 점검", not g["SW-TN"].get("err") and all(z["st"] in ("ok", "none") for z in g["SW-TN"]["items"].values()), g["SW-TN"])
        raw = (await c.get(f"/api/checkup/lab/{r['res']}/raw", params={"node": "SW-SLOW", "k": "err"})).json()["out"][0]["txt"]
        ok("결과를 내다가 쉬는 장비도 끝까지 읽음", "to-SERVER" in raw and all(z["st"] in ("ok", "none") for z in g["SW-SLOW"]["items"].values()), g["SW-SLOW"].get("err") or raw[-300:])
        r = await wait(c, (await c.post("/api/checkup/lab/run", json={"nodes": ["SW-CUT"], "title": "끊기는 장비"})).json())
        q = (await c.get(f"/api/checkup/lab/{r['res']}")).json()
        ok("점검하다가 접속이 끊기면 정상으로 두지 않음", q["tally"]["ok"] == 0 and q["tally"]["err"] + q["tally"]["unk"] == 1, (q["tally"], q["nodes"]["SW-CUT"].get("err")))
        dead = a["nodes"]["SW-DEAD"]["err"]
        ok("접속 실패 이유를 알아듣게", "거부" in dead or "응답" in dead, dead)

        print("== 4. 장비 정보 자동 수집")
        r = await wait(c, (await c.post("/api/parts/lab/collect", json={"nodes": live + ["SW-DEAD"]})).json())
        ok("세 대 수집", r["state"] == "done" and r["res"]["ok"] == 3 and r["fail"] == 1, r)
        p = {x["id"]: x for x in (await c.get("/api/parts/lab")).json()["dev"]}
        q = p["SW-CORE"]
        ok("시리얼 · 모델 · 버전 · 이름", (q["serial"], q["model"], q["ver"], q["host"]) == ("FOC1234X0AB", "WS-C2960X-24TS-L", "15.2(7)E8", "SW-CORE"), q)
        ok("전원 · 광모듈을 종류별로", {(z["kind"], z["sn"]) for z in q["parts"]} == {("chassis", "FOC1234X0AB"), ("power", "DCB1843X002"), ("optic", "FNS1843X11A")}, q["parts"])
        ok("빈 자산 칸을 채울 후보로 표시", q["todo"] == ["serial", "model"] and not q["warn"], (q["todo"], q["warn"]))
        ok("실패한 장비는 이유만", p["SW-DEAD"]["err"] and not p["SW-DEAD"].get("serial"))
        r = (await c.post("/api/parts/lab/apply", json={"items": [{"id": "SW-CORE", "fields": ["serial", "model"]}, {"id": "SW-ACC-1", "fields": ["serial"]}, {"id": "없음", "fields": ["serial"]}]})).json()
        t = next(x for x in (await c.get("/api/topologies")).json() if x["id"] == "lab")
        nn = {n["id"]: n for n in t["nodes"]}
        ok("고른 것만 자산에 반영", nn["SW-CORE"]["serial"] == "FOC1234X0AB" and nn["SW-ACC-1"]["serial"] == "FOC1234X0AC" and "model" not in nn["SW-ACC-1"] and len(r["done"]) == 2, r)
        ok("반영 전 토폴로지를 남김", len(list(Path(data, "history/lab").glob("*.json"))) >= 1)
        D.BROKEN.add("ALL")
        await wait(c, (await c.post("/api/parts/lab/collect", json={"nodes": ["SW-CORE"]})).json())
        D.BROKEN.clear()
        g = (await c.get("/api/parts/lab")).json()["log"]
        ok("바뀐 전원 모듈이 이력에 남음", len(g) == 1 and "교체 (DCB1843X002 → DCB9999X777)" in g[0]["what"], g)
        t["nodes"][0].update(name="SW-WRONG", serial="FOC0000ZZZZ")
        await c.put("/api/topologies/lab", json=t)
        q = {x["id"]: x for x in (await c.get("/api/parts/lab")).json()["dev"]}["SW-CORE"]
        ok("이름 · 시리얼이 등록한 것과 다르면 알림", len(q["warn"]) == 2 and "SW-CORE" in q["warn"][0], q["warn"])
        t["nodes"][0].update(name="SW-CORE", serial="FOC1234X0AB")
        await c.put("/api/topologies/lab", json=t)
        r = (await c.get("/api/parts-find", params={"q": "fns1843"})).json()
        ok("시리얼로 어느 장비인지 찾기", len(r["hits"]) == 3 and r["hits"][0]["topo"] == "시험망", r)

        print("== 5. 초기 설정 만들기")
        std = {"domain": "acme.co.kr", "ntp": "10.0.0.5", "syslog": "10.0.0.9", "mgmt_nets": "10.99.12.0/24", "snmp": "v3", "gw": "10.99.12.1", "vlans": [{"id": 10, "name": "OFFICE"}, {"id": 20, "name": "VOICE"}]}
        r = await c.put("/api/provision/lab/std", json={**std, "pw": "Leak-Me-12345"})
        ok("표준값 저장 (비밀번호는 저장하지 않음)", r.status_code == 200 and "Leak-Me" not in Path(data, "provision.json").read_text(encoding="utf-8"), r.text)
        dev = {"os": "ios-sw", "name": "SW-3F-01", "ip": "10.99.12.50", "pw": "Test-Pass-77", "en": "Enab-Pass-88", "sa": "Auth-Key-99", "sp": "Priv-Key-66", "up": [{"ports": "Gi1/0/47-48", "lag": 1, "desc": "to-CORE"}], "ac": [{"ports": "Gi1/0/1-24", "vlan": 10, "voice": 20}], "off": "Gi1/0/25-46"}
        r = (await c.post("/api/provision/lab/render", json={"dev": dev})).json()
        ok("설정 표준 점검 규칙을 모두 통과", r.get("rules") and all(z["ok"] for z in r["rules"]), r.get("rules"))
        ok("업링크 묶음 · 단말 포트 보호 · 관리 대역 제한", all(z in r["text"] for z in ("channel-group 1 mode active", "switchport trunk allowed vlan 10,20,99", "spanning-tree bpduguard enable", "access-class MGMT-ACCESS in", "interface range GigabitEthernet1/0/1 - 24")))
        ok("저장 명령은 따로 알려 줌", "write memory" not in r["text"] and "write memory" in r["save"])
        h = (await c.get("/api/provision/lab")).json()["hist"][0]
        ok("기록에는 비밀 값을 가림", not any(z in json.dumps(h) for z in ("Test-Pass-77", "Enab-Pass-88", "Auth-Key-99", "Priv-Key-66")) and h["name"] == "SW-3F-01", h["text"][:300])
        r = (await c.post("/api/provision/lab/render", json={"dev": {**dev, "ip": "10.99.12.11", "name": "SW-CORE"}})).json()
        ok("이미 쓰는 IP 를 알려 줌", any("10.99.12.11 는 SW-CORE" in z for z in r["dup"]), r["dup"])
        for o, u, a_, need_ in (("nxos", "Eth1/47-48", "Eth1/1-24", "vrf member management"), ("eos", "Et47-48", "Et1-24", "ip access-group MGMT-ACCESS in"), ("aoscx", "1/1/47-1/1/48", "1/1/1-24", "vlan trunk allowed 10,20,99"),
                                ("junos", "ge-0/0/46-47", "ge-0/0/0-5", "set interfaces ae1 aggregated-ether-options lacp active"), ("vrp", "GigabitEthernet0/0/23-24", "GigabitEthernet0/0/1-20", "trunkport GigabitEthernet 0/0/23 to 0/0/24")):
            r = await c.post("/api/provision/lab/render", json={"dev": {**dev, "os": o, "up": [{"ports": u, "lag": 1}], "ac": [{"ports": a_, "vlan": 10}], "off": ""}})
            ok(f"{o} 설정", r.status_code == 200 and need_ in r.json()["text"] and any("실제 장비" in z for z in r.json()["note"]), r.text[:300])
        bad = [{"ip": "10.99.12.0"}, {"ip": "10.99.13.5"}, {"name": "3sw"}, {"name": "a\nreload"}, {"pw": "short"}, {"pw": "abc?defGH12"}, {"ac": [{"ports": "Gi1/0/1", "vlan": 77}]}, {"off": "Gi1/0/1"}, {"up": [{"ports": "Gi1/0/1-200"}]},
               {"up": [{"ports": "Gi1/0/1", "desc": "x\nreload"}]}, {"os": "zz"}, {"sa": ""}, {"up": [{"ports": "Gi1/0/1; reload"}]}]
        cs = [(await c.post("/api/provision/lab/render", json={"dev": {**dev, **z}})).status_code for z in bad]
        ok("틀린 값과 줄 바꿈으로 명령 끼워 넣기를 거절", cs == [400] * len(bad), list(zip(cs, bad)))

        print("== 6. 방문 기록")
        v = (await c.post("/api/visits/lab", json={"title": "코어 포트 작업", "contact": "김과장", "nodes": ["SW-CORE"]})).json()
        ok("방문 시작과 상태 저장", v.get("status") == "open" and v["job"]["state"] == "run", v)
        ok("진행 중인 방문이 있으면 새로 시작하지 않음", (await c.post("/api/visits/lab", json={"title": "x"})).status_code == 409)
        await wait(c, v["job"])
        ok("내 진행 중 방문", (await c.get("/api/visits-open")).json()["visit"]["id"] == v["id"])
        await console(ck, "SW-CORE", ["show version", "conf t", "interface GigabitEthernet1/0/9", "description NEW-AP", "snmp-server community Hidden-Comm-1 RO", "end", "write memory"])
        vu = f"/api/visits/lab/{v['id']}"
        r = await c.post(vu + "/note", json={"text": "1/0/9 에 AP 연결"})
        ok("메모", r.status_code == 200 and len(r.json()["notes"]) == 1)
        g = (await c.get(vu)).json()
        x = g["sum"]["devs"][0]
        ok("접속한 장비와 명령이 모임", x["name"] == "SW-CORE" and [z["cmd"] for z in x["cmds"]] == ["show version", "interface GigabitEthernet1/0/9", "description NEW-AP", "snmp-server community ******** RO", "write memory"], x["cmds"])
        ok("설정 모드에서 넣은 명령을 구분", [z["cfg"] for z in x["cmds"]] == [False, True, True, True, False], x["cmds"])
        r = await c.post(vu + "/end", json={"snap": True, "result": "AP 포트 구성", "todo": [{"text": "전원 B 교체"}, {"text": " "}]})
        ok("방문 끝내기", r.status_code == 200 and r.json()["status"] == "done", r.text)
        await wait(c, r.json()["job"])
        g = (await c.get(vu)).json()
        x = g["sum"]["devs"][0]
        ok("바뀐 설정을 찾음 (시작과 끝 비교)", x["cfg"]["add"] == 3 and any("description NEW-AP" in z for z in x["cfg"]["diff"]), x["cfg"])
        ok("비밀 값이 어디에도 없음", "Hidden-Comm-1" not in json.dumps(g, ensure_ascii=False), "")
        ok("걸린 시간과 사람", x["sess"][0]["sec"] is not None and g["sum"]["people"] == ["admin"], x["sess"])
        ok("시작과 끝의 상태 비교", (await c.get(vu + "/state")).json()["devs"][0]["name"] == "SW-CORE")
        L = (await c.get("/api/visits/lab")).json()
        ok("남은 일이 다음 방문에 보임", [z["text"] for z in L["left"]] == ["전원 B 교체"] and L["list"][0]["cfgs"] == 1, L)
        await c.put(vu, json={"todo_done": 0})
        ok("남은 일 끝냄", (await c.get("/api/visits/lab")).json()["left"] == [])
        for z in Path(data, "sessions").glob("*.log"):
            z.unlink()
        ok("콘솔 원본이 지워져도 내용이 남음", (await c.get(vu)).json()["sum"]["devs"][0]["cmds"] == x["cmds"])
        ok("방문 기록도 암호화", Path(data, "visits/lab", v["id"] + ".vis").read_bytes()[:6] == b"FOENC1")
        v2 = (await c.post("/api/visits/other", json={"title": "다른 곳"})).json()
        await c.post("/api/backups/lab/SW-CORE")
        g = (await c.get(f"/api/visits/other/{v2['id']}")).json()
        ok("다른 고객사에서 한 일은 섞이지 않음", not g["sum"]["devs"] and not g["sum"]["line"], g["sum"])
        await c.post(f"/api/visits/other/{v2['id']}/end", json={})

        print("== 7. 권한")
        await c.post("/api/users", json={"username": "part1", "password": "Qm7!vetRu-29xk", "role": "operator", "topos": ["other"]})
        await c.post("/api/users", json={"username": "view1", "password": "Qm7!vetRu-29xk", "role": "viewer"})
        p1, v1 = httpx.AsyncClient(base_url=B), httpx.AsyncClient(base_url=B)
        for q, n in ((p1, "part1"), (v1, "view1")):
            assert (await q.post("/api/login", json={"username": n, "password": "Qm7!vetRu-29xk"})).status_code == 200
        cs = [(await p1.get(z)).status_code for z in ("/api/checkup/lab", f"/api/checkup/lab/{a['id']}", "/api/parts/lab", "/api/provision/lab", "/api/visits/lab", vu)]
        ok("다른 고객사 자료는 없는 것처럼", cs == [404] * 6, cs)
        ok("허용된 고객사는 볼 수 있음", (await p1.get("/api/checkup/other")).status_code == 200)
        ok("부품 찾기에도 안 나옴", (await p1.get("/api/parts-find", params={"q": "FNS1843"})).json()["hits"] == [])
        cs = [(await v1.request(m, z, json={})).status_code for m, z in (("POST", "/api/checkup/lab/run"), ("PUT", "/api/checkup-opts/lab"), ("GET", f"/api/checkup/lab/{a['id']}/raw?node=SW-CORE"), ("POST", "/api/parts/lab/collect"), ("POST", "/api/parts/lab/apply"),
                                                                     ("POST", "/api/provision/lab/render"), ("GET", "/api/visits/lab"), ("POST", "/api/visits/lab"))]
        ok("조회 계정은 실행 · 원문 보기 · 방문 기록을 쓸 수 없음", cs == [403] * 8, cs)
        ok("운영자는 자산 반영을 못 함 (관리자만)", (await p1.post("/api/parts/other/apply", json={"items": [{"id": "OT-1", "fields": ["serial"]}]})).status_code == 403)
        r = await c.post("/api/users", json={"username": "op2", "password": "Qm7!vetRu-29xk", "role": "operator"})
        o2 = httpx.AsyncClient(base_url=B)
        await o2.post("/api/login", json={"username": "op2", "password": "Qm7!vetRu-29xk"})
        ok("남의 방문 · 점검은 고치거나 지울 수 없음", [(await o2.request(m, z, json={"title": "x"})).status_code for m, z in (("PUT", vu), ("DELETE", vu), ("DELETE", f"/api/checkup/lab/{a['id']}"))] == [403] * 3)
        ok("남긴 일은 다른 운영자도 끝낼 수 있음", (await o2.put(vu, json={"todo_done": 0})).status_code == 200)
        # 점검하는 도중에 프로그램이 꺼짐
        n0 = len((await c.get("/api/checkup/lab")).json()["list"])
        await c.post("/api/checkup/lab/run", json={"nodes": live + ["SW-SLOW"], "title": "꺼짐"})
        for _ in range(100):
            await asyncio.sleep(0.2)
            f = [x for x in Path(data, "checkups/lab").iterdir() if (x / "meta.chk").exists()]
            if len(f) > n0:
                break
        mid = (await c.get("/api/checkup/lab")).json()
        ok("돌고 있는 점검은 목록 대신 진행 상황으로", len(mid["list"]) == n0 and mid["job"], [x["title"] for x in mid["list"]])
        srv.kill()
        srv.wait()
        srv = boot()
        for _ in range(60):
            try:
                if (await c.get("/api/health")).status_code == 200:
                    break
            except httpx.HTTPError:
                await asyncio.sleep(0.5)
        await c.post("/api/login", json={"username": "admin", "password": PW})
        L = (await c.get("/api/checkup/lab")).json()
        g = (await c.get(f"/api/checkup/lab/{L['list'][0]['id']}")).json()
        ok("꺼져도 끝난 장비까지는 남고 '중간에 멈춤' 으로", L["job"] is None and L["list"][0]["title"] == "꺼짐" and g["state"] == "stop" and 1 <= len(g["nodes"]) < 4 and all(z["items"] for z in g["nodes"].values()), (L["list"][0], list(g["nodes"])))
        # 고객사 삭제: 보통은 되살릴 수 있게 자료를 남기고, 계약이 끝난 고객사는 완전히 지움
        rel = lambda: sorted(str(x.relative_to(data)).replace("\\", "/") for x in Path(data).rglob("*") if x.is_file())                      # noqa: E731
        await c.post("/api/x/note", json={"title": "랩 메모", "body": "x", "tid": "lab"})
        await c.post("/api/x/note", json={"title": "다른 곳 메모", "body": "x", "tid": "other"})
        await c.post("/api/checkup/other/run", json={"nodes": ["OT-1"], "backup": True})
        await wait(c, (await c.get("/api/checkup/other")).json()["job"])
        lt = next(t for t in (await c.get("/api/topologies")).json() if t["id"] == "lab")
        await console("; ".join(f"{k}={v}" for k, v in c.cookies.items()), "SW-CORE", ["show version"])
        f0 = rel()
        await c.delete("/api/topologies/lab")
        cr = lambda: json.loads(Path(data, "credentials.json").read_text(encoding="utf-8"))["topologies"]                                    # noqa: E731
        ok("보통 삭제는 자료를 남김", "lab" in cr() and any(x.startswith("checkups/lab/") for x in rel()))
        await c.put("/api/topologies/lab", json=lt)
        ok("운영자는 완전히 지울 수 없음", (await o2.delete("/api/topologies/lab?purge=1")).status_code in (401, 403))
        logs = [x for x in f0 if x.startswith("sessions/")]
        r = await c.delete("/api/topologies/lab?purge=1")
        f1 = rel()
        left = [x for x in f1 if re.search(r"(^|/)lab[/.]", x)]
        maps = {f: json.loads(Path(data, f).read_text(encoding="utf-8")) for f in ("versions.json", "parts.json", "provision.json", "checkup.json", "ssh_hostkeys.json") if Path(data, f).exists()}
        ok("계정 · 백업 · 점검 · 방문 · 콘솔 기록까지 지움", r.status_code == 204 and not left and "lab" not in cr() and not any(k == "lab" or k.startswith("lab|") for m in maps.values() for k in m) and logs and not any(x.startswith("sessions/") for x in f1), (r.status_code, left, logs, {f: list(m) for f, m in maps.items()}))
        ok("다른 고객사 자료는 그대로", "other" in cr() and any(x.startswith("checkups/other/") for x in f1) and any(x.startswith("backups/other/") for x in f1) and [x["title"] for x in (await c.get("/api/x/note")).json()] == ["다른 곳 메모"], f1)
        ok("작업 기록에 남음", '"고객사 자료 완전 삭제"' in Path(data, "audit.jsonl").read_text(encoding="utf-8"))
        au = Path(data, "audit.jsonl").read_text(encoding="utf-8")
        ok("작업 기록에 비밀 값이 없음", not any(z in au for z in (D.PW, PW, "Test-Pass-77", "Auth-Key-99", "Hidden-Comm-1")))
        ok("작업 기록 해시 사슬이 이어짐", (await c.get("/api/audit/verify")).json()["ok"])
    finally:
        srv.terminate()
        srv.wait(10)
        log.close()
    t = Path(data, "srv.log").read_text(encoding="utf-8", errors="replace")
    ok("서버 로그에 처리 못 한 오류가 없음", "Traceback" not in t, t[-1500:])
    print(f"[결과] {N - len(BAD)}/{N}" + (f"  실패: {BAD}" if BAD else ""))
    sys.exit(1 if BAD else 0)


asyncio.run(main())
