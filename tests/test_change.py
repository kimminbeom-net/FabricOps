"""변경 관리의 안전 장치 시험: 안전 적용(자동 되돌리기) · 전후 비교 · 위험한 명령 확인. 실행: python -W ignore tests/test_change.py"""
import asyncio
import json
import os
import secrets
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
os.environ.update(SECRET_KEY=secrets.token_hex(32), ADMIN_PASSWORD="Rk9!sutVe-51mb", DATA_DIR=tempfile.mkdtemp(), SYSLOG_PORT="0", FLOW_PORT="0", SFLOW_PORT="0", CHECK_METHOD="tcp", SNAP_WAIT="0")
sys.path[:0] = [str(HERE.parent / "backend"), str(HERE)]
os.chdir(HERE.parent / "backend")
import httpx  # noqa: E402

import app as A  # noqa: E402
import ext as E  # noqa: E402
import fake_devices as D  # noqa: E402

N, BAD = 0, []


def ok(name, cond, info=""):
    global N
    N += 1
    print(("  [OK] " if cond else "  [실패] ") + name + (f"  → {str(info)[:700]}" if not cond else ""), flush=True)
    if not cond:
        BAD.append(name)


async def main():
    for p in A.TOPO_DIR.glob("*.json"):
        p.unlink()
    A.jwrite(A.topo_path("t"), {"id": "t", "name": "t", "links": [], "groups": [], "nodes": [{"id": d, "name": d, "type": "l3switch", "x": 0, "y": 0, "os": "IOS", "vendor": "Cisco", "mgmt": {"host": "127.0.0.1", "port": p}} for d, p in (("SW1", 23101), ("SW2", 23102))]
                                 + [{"id": "NX", "name": "NX", "type": "nexus", "x": 0, "y": 0, "os": "NX-OS", "vendor": "Cisco", "mgmt": {"host": "127.0.0.1", "port": 23102}}]})
    A.jwrite(A.CRED_FILE, {"topologies": {"t": {"default": {"username": D.USER, "password": D.PW}}}})
    for d, p in (("SW1", 23101), ("SW2", 23102)):
        await D.start_ssh(d, p)
    c = httpx.AsyncClient(transport=httpx.ASGITransport(app=A.app), base_url="http://t", timeout=90)
    assert (await c.post("/api/login", json={"username": "admin", "password": os.environ["ADMIN_PASSWORD"]})).status_code == 200

    async def chg(run=True, danger=False, **o):
        x = (await c.post("/api/x/chg", json={"title": "시험", "tid": "t", "nodes": ["SW1"], "rollback": "", **o})).json()
        await c.post(f"/api/changes/{x['id']}/submit", json={})
        a = await c.post(f"/api/changes/{x['id']}/approve", json={"danger_ok": danger})
        if a.status_code != 200 or not run:
            return a
        r = await c.post(f"/api/changes/{x['id']}/run", json={})
        return r.json() if r.status_code == 200 else r
    steps = lambda x, n="SW1": [(s["step"], s["ok"]) for s in x["runs"][-1]["results"][n]["steps"]]

    print("== 1. 안전 적용이 잘 되는 경우")
    x = await chg(cmds="vlan 77", safe=10, snap=True, verify="show vlan brief")
    s = steps(x)
    ok("순서: 백업 → 재시작 예약 → 적용 → 검증 → 예약 취소 → 저장 → 백업", [i[0] for i in s] == ["사전 백업", "안전 장치", "적용", "검증", "안전 장치", "저장", "사후 백업"] and all(i[1] for i in s), s)
    d = D.dev_of("SW1")
    ok("장비에 적용되고 저장됨, 예약은 남지 않음", d["run"] == ["vlan 77"] == d["saved"] and d["reload"] == 0, d)
    sn = x["runs"][-1].get("snap") or {}
    ok("작업 전후 상태를 자동으로 저장하고 비교", sn.get("a") and sn.get("b") and sn["tot"]["bad"] == 0 and sn["tot"]["check"] >= 1, sn)

    print("== 2. 관리 접속이 끊기는 변경")
    x = await chg(cmds="shutdown-mgmt", safe=10)
    d = D.dev_of("SW1")
    ok("실패로 표시하고 이유를 알려 줌", x["status"] == "failed" and any("돌아가" in s["out"] for s in x["runs"][-1]["results"]["SW1"]["steps"]), x["runs"][-1]["results"])
    ok("저장하지 않았고 예약이 살아 있어 장비가 되돌아감", "shutdown-mgmt" not in d["saved"] and d["reload"] == 10, d)
    d.update(cut=False, run=list(d["saved"]), reload=0)       # 장비가 재시작해 저장된 설정으로 돌아온 상태

    print("== 3. 검증에 실패한 뒤 롤백")
    x = await chg(cmds="vlan 88", rollback="no vlan 88", safe=10, verify="show vlan brief", expect="ABSENT-TEXT")
    d = D.dev_of("SW1")
    ok("검증에 실패하면 확정 · 저장하지 않음", x["status"] == "failed" and d["reload"] == 10 and "vlan 88" not in d["saved"], d)
    r = (await c.post(f"/api/changes/{x['id']}/rollback", json={})).json()
    ok("롤백하면 명령을 되돌리고 재시작 예약도 취소", r["status"] == "rolledback" and d["reload"] == 0 and "vlan 88" not in d["run"], (r.get("detail"), d))

    print("== 4. 시작하지 말아야 할 때")
    D.dev_of("SW1")["run"].append("vlan 5")
    x = await chg(cmds="vlan 99", safe=10)
    d = D.dev_of("SW1")
    ok("저장하지 않은 설정이 있으면 시작하지 않음", "저장하지 않은" in str(x["runs"][-1]["results"]) and "vlan 99" not in d["run"] and d["reload"] == 0, x["runs"][-1]["results"])
    d["run"].remove("vlan 5")
    x = await chg(cmds="vlan 9", safe=10, nodes=["NX"])
    ok("지원하지 않는 장비는 적용하지 않고 알려 줌", "IOS" in str(x["runs"][-1]["results"]["NX"]["steps"]) and "vlan 9" not in D.dev_of("SW2")["run"], x["runs"][-1]["results"])
    x = await chg(cmds="vlan 66")
    ok("안전 적용을 끄면 예전과 같은 순서", [i[0] for i in steps(x)] == ["사전 백업", "적용", "사후 백업"] and "vlan 66" in D.dev_of("SW1")["saved"], steps(x))

    print("== 5. 위험한 명령")
    r = await chg(run=False, cmds="interface Gi1/0/1\n switchport trunk allowed vlan 10,20")
    ok("트렁크 VLAN 을 통째로 바꾸면 한 번 더 확인", r.status_code == 428 and "add" in r.text, r.text)
    ok("확인하면 승인됨", (await chg(run=False, danger=True, cmds="write erase")).status_code == 200)
    yes = ["write erase", "wr erase", "reload", "default interface Gi1/0/1", "no router ospf 1", "no vlan 10", "debug all", "clear ip bgp *", "format flash:", "undo vlan 10", "request system zeroize", "delete flash:vlan.dat", "no username admin"]
    no = ["switchport trunk allowed vlan add 10", "show reload", "no shutdown", "vlan 10", "router ospf 1", "clear ip bgp * soft in", "description reload later", "no switchport access vlan 10", "ip route 0.0.0.0 0.0.0.0 10.0.0.1", "no ip ospf cost"]
    ok("위험한 명령을 모두 찾음", all(E.dangers(z) for z in yes), [z for z in yes if not E.dangers(z)])
    ok("평범한 명령은 막지 않음", not any(E.dangers(z) for z in no), [z for z in no if E.dangers(z)])
    r = await c.post("/api/bulk", json={"tid": "t", "nodes": ["SW1"], "cmds": "reload", "config": True})
    ok("일괄 명령에서도 확인", r.status_code == 428, r.text)
    x = (await c.post("/api/x/chg", json={"title": "x", "tid": "t", "nodes": ["SW1"], "cmds": "vlan 1", "safe": 10})).json()
    await c.post(f"/api/changes/{x['id']}/submit", json={}); await c.post(f"/api/changes/{x['id']}/approve", json={})
    L = json.loads((A.DATA / "x_changes.json").read_text()); L[-1]["safe"] = 0; (A.DATA / "x_changes.json").write_text(json.dumps(L))
    r = await c.post(f"/api/changes/{x['id']}/run", json={})
    ok("승인 뒤에 안전 적용을 끄면 실행하지 않음", r.status_code == 409, r.text)
    import time
    t0 = time.time()
    try:
        hit = A.rx_search("(a+)+$", "a" * 60 + "!")
    except (TimeoutError, ValueError):
        hit = None
    ok("검증 정규식이 폭주해도 1초 안에 멈춤", not hit and time.time() - t0 < 1.5, time.time() - t0)
    print(f"[결과] {N - len(BAD)}/{N}")
    sys.exit(1 if BAD else 0)


asyncio.run(main())
