"""윈도우에서만 볼 수 있는 것: PowerShell · route · arp 출력 읽기, 한글 윈도우의 ping, COM 포트 목록, 암호 키 범위 바꾸기, 디스크 암호화 확인.
실행: python -W ignore tests/test_windows.py  (다른 운영체제에서는 건너뜀)"""
import asyncio
import json
import os
import secrets
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
if os.name != "nt":
    print("윈도우가 아니어서 건너뜀")
    sys.exit(0)
os.environ.update(SECRET_KEY=secrets.token_hex(32), ADMIN_PASSWORD="Rk9!sutVe-51mb", DATA_DIR=tempfile.mkdtemp(), SYSLOG_PORT="0", FLOW_PORT="0", SFLOW_PORT="0")
sys.path[:0] = [str(HERE.parent / "backend"), str(HERE)]
os.chdir(HERE.parent / "backend")
import httpx  # noqa: E402

import app as A  # noqa: E402
import field as FT  # noqa: E402
import guard as G  # noqa: E402
import serialcon as SC  # noqa: E402
import sites as F  # noqa: E402

N, BAD = 0, []


def ok(name, cond, info=""):
    global N
    N += 1
    print(("  [OK] " if cond else "  [실패] ") + name + (f"  → {str(info)[:900]}" if not cond else ""), flush=True)
    if not cond:
        BAD.append(name)


async def main():
    t0 = time.time()
    ad = await FT.adapters()
    ok("켜진 네트워크 어댑터를 읽음", bool(ad) and any(a["ip"] for a in ad), ad)
    ok("어댑터 이름의 한글이 깨지지 않음", all("\ufffd" not in a["name"] + a["desc"] for a in ad), ad)
    ok("DHCP 인지 수동인지 읽음", all(a["dhcp"] in ("DHCP", "수동", "") for a in ad) and any(a["dhcp"] for a in ad), [a["dhcp"] for a in ad])
    print(f"      (어댑터 {len(ad)}개, {time.time() - t0:.1f}초)")
    n = await F.net_now()
    ok("게이트웨이 IP 와 MAC 을 읽음", bool(n["gw"]) and len(n["mac"]) == 17, {**n, "mac": n["mac"][:8]})
    n2 = await F.net_now()
    ok("다시 읽어도 같은 망으로 봄", F.same_net(n, n2), (n, n2))
    ok("이 PC 로 핑", await A.icmp_check("127.0.0.1") is not None)
    ok("없는 주소로 핑은 실패로 봄 (한글 윈도우의 '대상 호스트에 연결할 수 없습니다')", await A.icmp_check("192.0.2.1") is None)
    c = httpx.AsyncClient(transport=httpx.ASGITransport(app=A.app), base_url="http://127.0.0.1", timeout=90)
    await c.post("/api/login", json={"username": "admin", "password": os.environ["ADMIN_PASSWORD"]})
    d = lambda **k: c.post("/api/field/diag", json=k)
    for k in ("ping", "trace", "mtu"):
        r = (await d(kind=k, host="127.0.0.1")).json()
        ok(f"진단 {k}", r.get("ok") and "\ufffd" not in str(r.get("out")) and (k != "mtu" or r.get("mtu", 0) >= 1500), r)
    r = (await d(kind="tcp", host="127.0.0.1", ports="1")).json()
    ok("닫힌 포트는 '거부'로 구분", r["ports"][0]["state"] == "closed", r)
    r = (await c.get("/api/field/me")).json()
    ok("이 PC 의 연결 화면", r["adapters"] and "gw" in r, r)
    ok("COM 포트 목록을 읽어도 오류가 없음", isinstance(SC.ports(), list), SC.ports())
    print("      COM 포트:", [p["port"] for p in SC.ports()] or "없음")
    b = await G.disk_encrypted()
    ok("디스크 암호화 여부를 읽음 (모르면 None)", b in (True, False, None), b)
    print("      디스크 암호화:", {True: "켜짐", False: "꺼짐", None: "알 수 없음"}[b])
    r = (await c.get("/api/guard/check")).json()
    ok("보안 점검", len(r["items"]) >= 9, r)
    # 암호 키 범위
    A.jwrite(A.CRED_FILE, {"topologies": {"t": {"default": {"username": "u", "password": "Win-Secret-1"}}}})
    kf = A.DATA / "master.key"
    k0 = kf.read_bytes()
    ok("키 파일에 키가 그대로 보이지 않음", k0.startswith(b"DPAPI:") and A.RAW_KEY["k"] not in k0)
    code = "import app as A;print(A.jread(A.CRED_FILE,{})['topologies']['t']['default']['password'])"
    for sc in ("machine", "user"):
        p = subprocess.run([sys.executable, "svckey.py", str(A.DATA), sc], capture_output=True, text=True)
        k1 = kf.read_bytes()
        q = subprocess.run([sys.executable, "-W", "ignore", "-c", code], capture_output=True, text=True, env={**os.environ, "ADMIN_PASSWORD": "", "PYTHONIOENCODING": "utf-8"}, encoding="utf-8")
        ok(f"키 여는 범위를 {sc} 로 바꿔도 비밀번호가 풀림", p.returncode == 0 and k1 != k0 and q.stdout.strip().endswith("Win-Secret-1"), (p.stdout, p.stderr, q.stdout[-200:], q.stderr[-300:]))
        k0 = k1
    print(f"[결과] {N - len(BAD)}/{N}")
    print(json.dumps({"failed": BAD}, ensure_ascii=False))
    sys.exit(1 if BAD else 0)


asyncio.run(main())
