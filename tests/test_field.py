"""현장 · 접속 안전 시험. 시험용 장비(fake_devices)를 127.0.0.1 에 띄우고 서버 코드를 직접 부릅니다.
실행: python -W ignore tests/test_field.py"""
import asyncio
import json
import os
import secrets
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
os.environ.update(SECRET_KEY=secrets.token_hex(32), ADMIN_PASSWORD="Field-Test-1234", DATA_DIR=tempfile.mkdtemp(), SYSLOG_PORT="0", CHECK_METHOD="tcp")
sys.path[:0] = [str(HERE.parent / "backend"), str(HERE)]
os.chdir(HERE.parent / "backend")
import asyncssh  # noqa: E402

import app as A  # noqa: E402
import agent as G  # noqa: E402
import ext as E  # noqa: E402
import fake_devices as D  # noqa: E402
import sites as F  # noqa: E402

N, BAD = 0, []


def ok(name, cond, info=""):
    global N
    N += 1
    print(("  [OK] " if cond else "  [실패] ") + name + (f"  → {info}" if not cond else ""))
    if not cond:
        BAD.append(name)


def topo(tid, port=22901, n=1, **mg):
    ns = [{"id": f"n{i}", "name": f"{tid}-SW{i}", "type": "l3switch", "x": 0, "y": 0, "os": "IOS", "vendor": "Cisco", "mgmt": {"host": "127.0.0.1", "port": port + i, "proto": "ssh", **mg}} for i in range(n)]
    A.jwrite(A.topo_path(tid), {"id": tid, "name": tid, "nodes": ns, "links": [], "groups": []})
    return A.load_topo(tid)


async def fails(coro):
    try:
        r = await coro
        if hasattr(r, "close"):
            r.close()
        return None
    except A.HTTPException as e:
        return e


async def main():
    for p in A.TOPO_DIR.glob("*.json"):
        p.unlink()
    print("== 1. 비밀번호보다 지문 먼저")
    k1, k2 = (asyncssh.generate_private_key("ssh-rsa", key_size=2048) for _ in range(2))
    ta, tb = topo("siteA"), topo("siteB")
    c = {"username": D.USER, "password": D.PW}
    s = await D.start_ssh("A사", 22901, k1)
    e = await fails(A.ssh_connect("127.0.0.1", 22901, D.USER, D.PW, c, tid="siteA"))
    ok("처음 접속하면 지문을 기억하고 접속됨", e is None, e)
    s.close(); await s.wait_closed()
    D.SEEN.clear()
    s = await D.start_ssh("가짜", 22901, k2)
    e = await fails(A.ssh_connect("127.0.0.1", 22901, D.USER, D.PW, c, tid="siteA"))
    ok("지문이 다르면 끊음", e is not None and "다릅니다" in str(e.detail), e)
    ok("그 장비는 비밀번호를 받지 못함", not D.SEEN, D.SEEN)
    e = await fails(A.ssh_connect("127.0.0.1", 22901, D.USER, D.PW, c, tid="siteB"))
    ok("다른 고객사의 같은 IP 는 따로 기억", e is None and len(A.jread(A.HOSTKEY_FILE, {})) == 2, A.jread(A.HOSTKEY_FILE, {}))
    D.SEEN.clear()
    F.save(ssh_first="ask")
    topo("siteC")
    e = await fails(A.ssh_connect("127.0.0.1", 22901, D.USER, D.PW, c, tid="siteC", batch=False))
    ok("'물어보기'면 처음 보는 장비에 지문을 보여 줌", e is not None and e.detail.get("kind") == "new" and e.detail["fp"].startswith("SHA256:"), e and e.detail)
    ok("묻는 동안 비밀번호를 보내지 않음", not D.SEEN, D.SEEN)
    fp = e.detail["fp"]
    ok("틀린 지문을 확인하면 거절", await fails(A.ssh_connect("127.0.0.1", 22901, D.USER, D.PW, c, tid="siteC", batch=False, accept="SHA256:xxx")) is not None and not D.SEEN)
    ok("지문을 확인하면 접속", await fails(A.ssh_connect("127.0.0.1", 22901, D.USER, D.PW, c, tid="siteC", batch=False, accept=fp)) is None)
    F.save(ssh_first="auto")
    # 예전 버전의 지문 파일(토폴로지 구분 없음)
    A.jwrite(A.HOSTKEY_FILE, {"127.0.0.1:22901": {"fp": k1.get_fingerprint("sha256"), "t": "x"}})
    for t in ("siteB", "siteC"):
        A.topo_path(t).unlink()
    D.SEEN.clear()
    ok("예전 지문도 이어받아 다르면 거절", await fails(A.ssh_connect("127.0.0.1", 22901, D.USER, D.PW, c, tid="siteA")) is not None and not D.SEEN, D.SEEN)
    s.close(); await s.wait_closed()

    print("== 2. 구형 장비")
    s = await D.start_ssh("구형", 22950, k1, **D.OLD)
    topo("old", 22950)
    e = await fails(A.ssh_connect("127.0.0.1", 22950, D.USER, D.PW, c, tid="old"))
    ok("기본은 약한 방식으로 접속하지 않고 이유를 알려 줌", e is not None and "구형 SSH 허용" in str(e.detail), e)
    ok("허용하면 접속됨", await fails(A.ssh_connect("127.0.0.1", 22950, D.USER, D.PW, c, tid="old", legacy=True)) is None)
    s.close(); await s.wait_closed()
    # ssh-rsa(SHA-1) 서명만 되는 스위치. asyncssh 2.25 부터 기본에서 빠져 앱이 따로 켜 둠
    s = await D.start_ssh("구형", 22951, k1, server_host_key_algs=["ssh-rsa"], signature_algs=["ssh-rsa"], kex_algs=["diffie-hellman-group14-sha1"], encryption_algs=["aes256-ctr"], mac_algs=["hmac-sha1"])
    topo("rsa1", 22951)
    ok("ssh-rsa 서명만 되는 스위치도 전처럼 바로 접속됨", (e := await fails(A.ssh_connect("127.0.0.1", 22951, D.USER, D.PW, c, tid="rsa1"))) is None, e)
    s.close(); await s.wait_closed()

    print("== 3. 계정: 고객사마다 따로")
    topo("siteB")
    A.jwrite(A.CRED_FILE, {"default": {"username": "all", "password": "GLOBAL"}, "topologies": {"siteA": {"default": {"username": "a", "password": "PA"}}}})
    ok("그 고객사 계정을 씀", A.stored_cred("siteA", "n0").get("password") == "PA")
    ok("토폴로지가 여럿이면 전체 공통 계정은 쓰지 않음", A.stored_cred("siteB", "n0") == {}, A.stored_cred("siteB", "n0"))
    F.save(cred_global=True)
    ok("관리자가 허용하면 씀", A.stored_cred("siteB", "n0").get("password") == "GLOBAL")
    F.save(cred_global=False)
    ok("저장 파일에 비밀번호가 평문으로 없음", "GLOBAL" not in A.CRED_FILE.read_text() and "PA\"" not in A.CRED_FILE.read_text())

    print("== 4. 노트북 모드")
    F.save(mode="laptop", active="siteA", net={"gw": "192.168.0.1", "mac": "aa:aa:aa:aa:aa:01"})
    ok("지금 현장만 점검", F.monitored("siteA") and not F.monitored("siteB"))
    e = await fails(A.ssh_connect("127.0.0.1", 22901, "x", "y", {}, tid="siteB"))
    ok("다른 현장 장비에는 접속 자체를 막음", e is not None and e.status_code == 409 and "현장" in str(e.detail), e)
    ev = []
    emit0 = A.emit

    async def emit(tid, tn, nid, sev, msg, name="", **k):
        ev.append((sev, nid, msg, k.get("cause", ""), k.get("key", "")))
        return {}
    A.emit = emit
    net0 = F.net_now

    def net(gw, mac="", ip="192.168.0.50"):
        async def f():
            return {"ip": ip if gw else "", "gw": gw, "mac": mac}
        F.net_now = f
    net("192.168.0.1", "bb:bb:bb:bb:bb:02")
    await F.watch_net()
    ok("게이트웨이 IP 가 같아도 MAC 이 다르면 다른 망으로 보고 멈춤", F.NET["changed"] and not F.monitored("siteA") and ev and "바뀌어" in ev[-1][2], ev)
    n0 = len(ev)
    await F.watch_net()
    ok("같은 알림을 반복하지 않음", len(ev) == n0)
    net("192.168.0.1", "aa:aa:aa:aa:aa:01")
    await F.watch_net()
    ok("원래 망으로 돌아오면 이어서 관제", F.monitored("siteA") and ev[-1][0] == "ok")
    net("192.168.0.1", "")
    await F.watch_net()
    ok("MAC 을 못 읽으면 함부로 멈추지 않음", F.monitored("siteA"))
    F.save(mode="server", active="")

    print("== 5. 장애 묶기")
    up: dict = {}

    async def chk(n):
        k = up.get(n["id"], True)
        return k, 1.0 if k else None, "tcp" if k else "none"
    A.check_node = chk

    def net5(links, n=6):
        ns = [{"id": x, "name": x, "type": "l3switch", "mgmt": {"host": "10.0.0.1"}} for x in "CDEFGH"[:n]]
        t = {"id": "g", "name": "g", "root": "C", "nodes": ns, "links": [{"a": a, "b": b} for a, b in links]}
        return t

    async def run(t, down, gw="1.1.1.1"):
        A.STATE.pop("g", None); A.FAILS.clear(); A.LOCAL.clear(); A.TOTAL.clear(); up.clear(); ev.clear()
        net(gw, "aa:aa:aa:aa:aa:01")
        await A.check_topo(t); await A.check_topo(t)
        up.update({d: False for d in down})
        await A.check_topo(t); await A.check_topo(t)
        return [x for x in ev if x[0] == "crit" and not x[3]], [x for x in ev if x[0] == "crit" and x[3]]
    chain = net5([("C", "D"), ("D", "E"), ("E", "F"), ("C", "G"), ("G", "H")])
    own, tied = await run(chain, "DEF")
    ok("상위 장비가 죽으면 뒤쪽은 한 건으로 묶음", [x[1] for x in own] == ["D"] and len(tied) == 2, (own, tied))
    own, tied = await run(chain, "CDEF")
    ok("기준 장비(코어)가 죽어도 이어진 장비를 묶음", [x[1] for x in own] == ["C"] and {x[3] for x in tied} == {"C"}, (own, tied))
    own, tied = await run(chain, "CDEFGH")
    ok("전부 응답이 없으면 전체 한 건만 알림", len(own) == 1 and own[0][4] == "total", own)
    up.update({k: True for k in "CDEFGH"}); ev.clear()
    await A.check_topo(chain)
    ok("돌아오면 전체 알림이 풀림", any(x[0] == "ok" and x[4] == "total" for x in ev), ev)
    pair = net5([("C", "D"), ("C", "E"), ("D", "F"), ("E", "F"), ("F", "G"), ("C", "H")])
    own, tied = await run(pair, "DEFG")
    ok("이중화한 두 대가 같이 죽으면 그 두 대만 따로 알림", {x[1] for x in own} <= {"D", "E"} and {x[1] for x in tied} >= {"F", "G"}, (own, tied))
    own, tied = await run(chain, "FH")
    ok("관계없는 두 장비는 각각 알림", {x[1] for x in own} == {"F", "H"}, (own, tied))
    own, tied = await run(chain, "CDEFGH", gw="")
    ok("랜선이 빠지면 내 연결 끊김 한 건, 장비 장애 0건", len(own) == 1 and own[0][4] == "local" and not tied, (own, tied))
    ok("그동안 장비는 '알 수 없음'", all(v["state"] == "unknown" and v["reason"] == "local_down" for v in A.STATE["g"]["nodes"].values()))
    net("1.1.1.1", "aa:aa:aa:aa:aa:01"); up.clear(); up["D"] = False; ev.clear()
    await A.check_topo(chain); await A.check_topo(chain)
    ok("다시 연결되면 진짜 죽은 장비만 알림", [x[1] for x in ev if x[0] == "crit"] == ["D"], ev)
    F.net_now, A.emit = net0, emit0

    print("== 6. 놓친 백업")
    from datetime import datetime
    ok("정한 시각을 놓쳐도 그날 켜지면 받음", A.backup_due({}, 2, datetime(2026, 12, 27, 9, 30)))
    ok("이미 받은 날은 건너뜀", not A.backup_due({"day": "20261227"}, 2, datetime(2026, 12, 27, 9, 30)))
    ok("시각 전이면 기다림", not A.backup_due({}, 22, datetime(2026, 12, 27, 9, 30)))
    ok("방금 실패했으면 30분 뒤에", not A.backup_due({"try": time.time() - 60}, 2, datetime(2026, 12, 27, 9, 30)))

    print("== 7. 사용자 모드 · 텔넷")
    s = await D.start_ssh("SW-CORE", 22960, k1)
    t = topo("dev", 22960)
    A.jwrite(A.CRED_FILE, {"topologies": {"dev": {"default": {"username": D.USER + "-ro", "password": D.PW}}}})
    e = await fails(A.do_backup("dev", t, t["nodes"][0], "t"))
    ok("enable 비밀번호가 없으면 백업 실패를 알림", e is not None, e)
    A.jwrite(A.CRED_FILE, {"topologies": {"dev": {"default": {"username": D.USER + "-ro", "password": D.PW, "enable": D.EN}}}})
    try:
        r = await A.do_backup("dev", t, t["nodes"][0], "t")
    except A.HTTPException as x:
        r = {"err": x.detail}
    ok("등록하면 enable 로 올려서 백업", r.get("size", 0) > 300, r)
    bk = next(A.bk_dir("dev", "n0").glob("*.txt"))
    ok("백업 파일은 암호화", "hostname" not in bk.read_text() and "hostname SW-CORE" in A.bk_read(bk))
    ok("기록에 enable 비밀번호가 없음", D.EN not in A.bk_read(bk), "")
    s.close()
    s = await D.start_telnet("SW-OLD", 22970)
    t = topo("tn", 22970, proto="telnet")
    e = await fails(E.ssh_script("tn", t["nodes"][0], ["show version"]))
    ok("텔넷 장비는 계정이 없으면 실행하지 않음", e is not None and "계정" in str(e.detail), e)
    A.jwrite(A.CRED_FILE, {"topologies": {"tn": {"default": {"username": D.USER, "password": D.PW}}}})
    try:
        o = await E.ssh_script("tn", t["nodes"][0], ["terminal length 0", "show version"])
    except A.HTTPException as x:
        o = str(x.detail)
    ok("텔넷 장비에 로그인해 명령 실행", "Version 15.2(7)E8" in o, o[-200:])
    A.jwrite(A.CRED_FILE, {"topologies": {"tn": {"default": {"username": D.USER, "password": "wrong"}}}})
    e = await fails(E.ssh_script("tn", t["nodes"][0], ["show version"]))
    ok("비밀번호가 틀리면 이유를 알려 줌", e is not None and "로그인" in str(e.detail), e)
    s.close()

    print("== 8. 망 정보 읽기 (윈도우 · 리눅스 출력)")
    win = "===\nIPv4 경로 테이블\n활성 경로:\n네트워크 대상      네트워크 마스크     게이트웨이       인터페이스  메트릭\n          0.0.0.0          0.0.0.0      192.168.0.1     192.168.0.23     35\n          0.0.0.0          0.0.0.0       10.8.0.1        10.8.0.2      5\n"
    ok("윈도우 route print", F.parse_gateway(win) == [(5, "10.8.0.1", "10.8.0.2"), (35, "192.168.0.1", "192.168.0.23")], F.parse_gateway(win))
    ok("리눅스 ip route", F.parse_gateway("default via 172.16.0.1 dev eth0 proto dhcp src 172.16.0.9 metric 100") == [(100, "172.16.0.1", "172.16.0.9")])
    ok("윈도우 arp -a", F.parse_mac("인터페이스: 192.168.0.23 --- 0xb\n  인터넷 주소           물리적 주소           유형\n  192.168.0.1           88-36-6c-aa-bb-cc     동적", "192.168.0.1") == "88:36:6c:aa:bb:cc")
    ok("비슷한 주소와 헷갈리지 않음", F.parse_mac("  192.168.0.10           88-36-6c-aa-bb-cc     동적", "192.168.0.1") == "")
    print(json.dumps({"cases": N, "failed": BAD}, ensure_ascii=False))
    print(f"[결과] {N - len(BAD)}/{N}")
    sys.exit(1 if BAD else 0)


asyncio.run(main())
