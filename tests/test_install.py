"""고객사 설치용 기능 시험: SNMP v3 · 전체 백업과 복원 · 보안 점검 · 관제 멈춤 감시.
SNMP v3 는 net-snmp(snmpd)가 있으면 실제 프로그램과, 없으면 계산 예시값(RFC 3414)만 확인합니다. 실행: python -W ignore tests/test_install.py"""
import asyncio
import json
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = Path(tempfile.mkdtemp())
os.environ.update(SECRET_KEY=secrets.token_hex(32), ADMIN_PASSWORD="Rk9!sutVe-51mb", DATA_DIR=str(DATA), SYSLOG_PORT="0", FLOW_PORT="0", SFLOW_PORT="0", CHECK_METHOD="tcp", OUTBOUND_ALLOW_LOOPBACK="true")
sys.path.insert(0, str(HERE.parent / "backend"))
os.chdir(HERE.parent / "backend")
import httpx  # noqa: E402

import app as A  # noqa: E402
import guard as GD  # noqa: E402
import snmp as S  # noqa: E402
import snmpv3 as V3  # noqa: E402
import vault as V  # noqa: E402

N, BAD = 0, []


def ok(name, cond, info=""):
    global N
    N += 1
    print(("  [OK] " if cond else "  [실패] ") + name + (f"  → {str(info)[:400]}" if not cond else ""), flush=True)
    if not cond:
        BAD.append(name)


async def err(co):
    try:
        await co
        return ""
    except (S.SnmpError, A.HTTPException) as e:
        return str(getattr(e, "detail", e))


async def snmp():
    print("== 1. SNMP v3")
    eng = bytes.fromhex("000000000000000000000002")
    ok("RFC 3414 예시값: MD5 키", V3.localize("MD5", V3.ku("MD5", "maplesyrup"), eng).hex() == "526f5eed9fcce26f8964c2930787d82b")
    ok("RFC 3414 예시값: SHA 키", V3.localize("SHA", V3.ku("SHA", "maplesyrup"), eng).hex() == "6695febc9288e36282235fc7151f128497b38f3f")
    exe = shutil.which("snmpd") or ("/usr/sbin/snmpd" if os.path.exists("/usr/sbin/snmpd") else None)
    if not exe:
        print("  (snmpd 가 없어 실제 프로그램과의 시험은 건너뜀)")
        return
    d = Path(tempfile.mkdtemp())
    us, cf = [], ["agentaddress udp:127.0.0.1:16161", "sysdescr FabricOps-v3-test", "rocommunity testro 127.0.0.1", f"[snmp] persistentDir {d}"]
    for i, (a, p) in enumerate((("SHA", "AES"), ("MD5", "DES"), ("SHA-256", "AES"), ("SHA-512", "AES"), ("SHA", "DES"))):
        cf += [f"createUser u{i} {a} authpass{i}xx {p} privpass{i}xx", f"rouser u{i} priv"]
        us.append({"user": f"u{i}", "auth": a.replace("-", ""), "priv": p, "auth_key": f"authpass{i}xx", "priv_key": f"privpass{i}xx"})
    cfp = Path(tempfile.mkdtemp()) / "agent.conf"          # snmpd 가 persistentDir/snmpd.conf 를 스스로 덮어쓰므로 다른 폴더에 둠
    cfp.write_text("\n".join(cf) + "\n")
    cmd = [exe, "-f", "-Le", "-C", "-c", str(cfp), "-p", str(d / "pid")]
    pr = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env={**os.environ, "SNMP_PERSISTENT_DIR": str(d)})
    await asyncio.sleep(2)
    H = ("127.0.0.1", 16161)
    D, UP = "1.3.6.1.2.1.1.1.0", "1.3.6.1.2.1.1.3.0"
    try:
        for u in us:
            V3.ENG.clear()
            try:
                r = await S.get(*H, u, [D, UP])
            except S.SnmpError as e:
                r = {"err": str(e)}
            ok(f"net-snmp 와 통신: {u['auth']} + {u['priv']}", r.get(D) == b"FabricOps-v3-test" and r.get(UP, 0) > 0, r)
        w = await S.walk(*H, us[0], "1.3.6.1.2.1.2.2.1.2")
        ok("여러 줄 읽기 (인터페이스 목록)", len(w) >= 1, w)
        V3.ENG.clear()
        e = await err(S.get(*H, {**us[0], "auth_key": "wrongpass1"}, [D]))
        ok("인증 비밀번호가 틀리면 이유를 알려 줌", "인증 비밀번호" in e, e)
        e = await err(S.get(*H, {**us[0], "priv_key": "wrongpass1"}, [D]))
        ok("암호화 비밀번호가 틀리면 값을 받지 못함", e != "", e)
        e = await err(S.get(*H, {**us[0], "user": "nobody"}, [D]))
        ok("없는 사용자", "사용자 이름" in e, e)
        k = ("127.0.0.1", 16161)
        V3.ENG.clear()
        await S.get(*H, us[0], [D])
        V3.ENG[k] = {**V3.ENG[k], "boots": V3.ENG[k]["boots"] - 1}
        ok("시계가 어긋나면 다시 맞춰 이어감", (await S.get(*H, us[0], [D])).get(D) == b"FabricOps-v3-test")
        pr.terminate(); pr.wait(5)
        pr = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env={**os.environ, "SNMP_PERSISTENT_DIR": str(d)})
        await asyncio.sleep(2)
        try:
            r = await S.get(*H, us[0], [D])
        except S.SnmpError:
            r = await S.get(*H, us[0], [D])
        ok("장비가 재시작해도 다시 읽음", r.get(D) == b"FabricOps-v3-test")
        ok("v2c 도 그대로 됨", (await S.get(*H, "testro", [D])).get(D) == b"FabricOps-v3-test")
        # 실제 응답을 살짝 바꿔 보내면 버려야 함
        en = V3.ENG[k]
        pdu = S.tlv(0xA0, S.enc_int(7) + S.enc_int(0) + S.enc_int(0) + S.tlv(0x30, S.tlv(0x30, S.enc_oid(D) + S.tlv(5, b""))))
        raw = []
        await V3._send(*H, V3.build(us[0], en, pdu, 77, 3), lambda d: raw.append(d) or {"x": 1}, 3)
        good = V3.parse(raw[0], us[0], 3, en)
        bad = 0
        for i in range(0, len(raw[0]), 7):
            z = bytearray(raw[0]); z[i] ^= 0x41
            try:
                m = V3.parse(bytes(z), us[0], 3, en)
                bad += m["vars"] != good["vars"] or m["lvl"] != 3
            except Exception:
                pass
        ok("중간에서 바꾼 응답은 모두 버림", bad == 0 and good["vars"][0][1] == b"FabricOps-v3-test", bad)
        old = {**en, "time": en["time"] + 100000}
        try:
            V3.parse(raw[0], us[0], 3, old); re_ = False
        except ValueError:
            re_ = True
        ok("예전 응답을 다시 보내도 버림", re_)
        plain = V3.build({"user": "u0"}, en, S.tlv(0xA2, pdu[2:]), 77, 0)
        try:
            V3.parse(plain, us[0], 3, en); re_ = False
        except ValueError:
            re_ = True
        ok("암호화하지 않고 흉내 낸 응답은 버림", re_)
    finally:
        pr.terminate()


async def main():
    await snmp()
    tr = httpx.ASGITransport(app=A.app)
    c = httpx.AsyncClient(transport=tr, base_url="http://t", timeout=60)
    assert (await c.post("/api/login", json={"username": "admin", "password": os.environ["ADMIN_PASSWORD"]})).status_code == 200
    tid = A.all_topos()[0]["id"]
    nid = next(n["id"] for n in A.load_topo(tid)["nodes"] if A.managed(n))
    v3 = {"user": "ops", "auth": "SHA-256", "priv": "AES", "auth_key": "SecretAuth99", "priv_key": "SecretPriv99"}
    r = await c.put("/api/snmp/target", json={"tid": tid, "node": nid, "host": "127.0.0.1", "port": 16161, "ver": "3", "v3": v3, "enabled": False})
    st = (await c.get("/api/snmp/status")).text
    ok("v3 계정 저장", r.status_code == 200 and '"ver":"3"' in st and '"user":"ops"' in st, r.text)
    ok("비밀번호는 화면 · 파일 · 기록에 없음", all("SecretAuth99" not in x for x in (st, (DATA / "snmp_secrets.json").read_text(), (DATA / "snmp.json").read_text(), (DATA / "audit.jsonl").read_text())))
    r = await c.put("/api/snmp/target", json={"tid": tid, "node": nid, "host": "127.0.0.1", "ver": "3", "v3": {**v3, "auth": "", "priv": ""}})
    ok("암호화 없는 v3 는 등록하지 않음", r.status_code == 400, r.text)

    print("== 2. 전체 백업과 복원")
    A.jwrite(A.CRED_FILE, {"topologies": {tid: {"default": {"username": "ops", "password": "Dev-Secret-77"}}}})
    b = A.bk_dir(tid, nid) / "20261201-000000.txt"
    A.bk_write(b, "hostname CORE\nend")
    (DATA / "assist" / "library").mkdir(parents=True, exist_ok=True)
    (DATA / "assist" / "library" / "big.pdf").write_bytes(b"%PDF-1.4 x")
    PH = "백업암호-correct-9"
    P = {"password": os.environ["ADMIN_PASSWORD"], "passphrase": PH}
    ok("로그인 비밀번호를 다시 묻고 틀리면 거절", (await c.post("/api/vault/export", json={**P, "password": "x"})).status_code == 403)
    ok("짧은 백업 암호는 거절", (await c.post("/api/vault/export", json={**P, "passphrase": "short"})).status_code == 400)
    r = await c.post("/api/vault/export", json=P)
    fo = r.content
    ok("백업 파일 만들기", r.status_code == 200 and fo.startswith(V.MAGIC) and int(r.headers["x-files"]) >= 5, r.text[:200] if r.status_code != 200 else r.headers)
    ok("백업 파일 안이 보이지 않음", not any(x in fo for x in (b"Dev-Secret-77", b"hostname", b"topologies", b"master.key", tid.encode())))
    ok("임시 파일이 남지 않음", not list((DATA / ".vault").glob("*")), list((DATA / ".vault").glob("*")))
    H = {"Content-Type": "application/octet-stream", "X-FabricOps": "1"}

    async def restore(data, ph=PH):
        r = await c.put("/api/vault/upload", content=data, headers=H)
        if r.status_code != 200:
            return r
        A._RL.clear()
        return await c.post("/api/vault/restore", json={**P, "passphrase": ph})
    ok("다른 파일은 거절", (await restore(b"PK\x03\x04 not a backup")).status_code == 400)
    r = await restore(fo, "틀린암호-입니다-000")
    ok("암호가 틀리면 거절", r.status_code == 400 and "암호" in r.text, r.text)
    r = await restore(fo[:-40])
    ok("잘린 파일은 거절", r.status_code == 400, r.text)
    z = bytearray(fo); z[len(z) // 2] ^= 1
    ok("바뀐 파일은 거절", (await restore(bytes(z))).status_code == 400)
    ok("뒤에 덧붙인 파일은 거절", (await restore(fo + b"AAAA")).status_code == 400)
    ok("거절한 뒤 아무것도 남기지 않음", not (DATA / V.PENDING).exists())
    # 악성 백업: 암호를 아는 사람이 만든 경우
    import io, struct, tarfile
    key = b"A" * 43 + b"="

    def evil(*ents):
        o = io.BytesIO(); salt = b"\1" * 16
        hd = json.dumps({"salt": salt.hex(), **V.SCRYPT}, separators=(",", ":")).encode()
        o.write(V.MAGIC + struct.pack("!H", len(hd)) + hd)
        s = V.Seal(o, V.derive(PH, salt), hd)
        with tarfile.open(fileobj=s, mode="w|") as t:
            for n, body, ty in (("MANIFEST.json", b'{"app":"fabricops"}', None), ("KEY", key, None), *ents):
                i = tarfile.TarInfo(n); i.size = len(body)
                if ty:
                    i.type, i.linkname, i.size = ty, "/etc/passwd", 0
                t.addfile(i, io.BytesIO(body))
        s.finish()
        return o.getvalue()
    for nm, e in (("상위 폴더로 빠져나가기", ("data/../../evil.py", b"x", None)), ("절대 경로", ("/tmp/evil.py", b"x", None)), ("윈도우 드라이브", ("data/C:evil", b"x", None)), ("역슬래시", ("data/..\\evil", b"x", None)),
                  ("바로 가기(링크)", ("data/link", b"", tarfile.SYMTYPE)), ("장치 파일", ("data/dev", b"", tarfile.CHRTYPE))):
        r = await restore(evil(e))
        ok(f"악성 백업 거절: {nm}", r.status_code == 400 and not (DATA / V.PENDING).exists(), r.text)
    big = json.dumps({"salt": "00" * 16, "n": 2 ** 24, "r": 8, "p": 64}).encode()
    t0 = time.time()
    r = await restore(V.MAGIC + struct.pack("!H", len(big)) + big + b"x" * 100)
    ok("메모리를 많이 쓰게 만든 머리글은 바로 거절", r.status_code == 400 and time.time() - t0 < 2, r.text)
    # 진짜 복원: 다른 PC 처럼 새 폴더에
    A.CRED_FILE.write_text("{}")
    r = await restore(fo)
    ok("복원 준비", r.status_code == 200, r.text)
    code = f"""
import os,sys,json
os.environ.update(SECRET_KEY={secrets.token_hex(32)!r},ADMIN_PASSWORD='',DATA_DIR={str(DATA)!r},SYSLOG_PORT='0')
sys.path.insert(0,{str(HERE.parent / 'backend')!r}); os.chdir({str(HERE.parent / 'backend')!r})
import app as A
print(json.dumps([A.stored_cred({tid!r},{nid!r}).get('password'), A.bk_read(next(A.bk_dir({tid!r},{nid!r}).glob('*.txt'))), [p.name for p in A.DATA.glob('before-restore-*')], (A.DATA/'assist'/'library'/'big.pdf').exists(), (A.DATA/'.restore').exists()]))
"""
    # 넣는 도중 실패 (윈도우에서 다른 프로그램이 파일을 열고 있을 때): 어느 순간에 실패해도 원래 자료 그대로여야 함
    d2, orig, mixed = Path(tempfile.mkdtemp()), Path.rename, []
    for at in range(1, 9):
        shutil.rmtree(d2)
        (d2 / ".restore").mkdir(parents=True)
        for n in ("a.json", "b.json", "c.json", "master.key"):
            (d2 / n).write_text("old")
            (d2 / ".restore" / n).write_text("new")
        (d2 / ".restore" / V.READY).write_text("{}")
        cnt = [0]

        def flaky(self, to):
            cnt[0] += 1
            if cnt[0] == at:
                raise PermissionError(13, "사용 중")
            return orig(self, to)
        Path.rename = flaky
        try:
            done = V.apply_pending(d2)
        finally:
            Path.rename = orig
        want = "new" if done else "old"
        if [(d2 / n).read_text() if (d2 / n).exists() else None for n in ("a.json", "b.json", "c.json", "master.key")] != [want] * 4 or (d2 / ".restore").exists():
            mixed.append((at, done, sorted(x.name for x in d2.iterdir())))
    ok("넣다가 실패해도 새 자료와 옛 자료가 섞이지 않고, 다음에 켤 때 되풀이하지 않음", not mixed, mixed)
    d3 = Path(tempfile.mkdtemp()) / "data"            # 윈도우는 이 시험이 열고 있는 파일의 이름을 바꿀 수 없어 사본에서 켜 봄 (실제로는 프로그램을 껐다 켤 때 적용)
    shutil.copytree(DATA, d3)
    code = code.replace(repr(str(DATA)), repr(str(d3)))
    p = subprocess.run([sys.executable, "-W", "ignore", "-c", code], capture_output=True, text=True, encoding="utf-8", env={**os.environ, "PYTHONIOENCODING": "utf-8"})
    try:
        v = json.loads(p.stdout.strip().splitlines()[-1])
    except (IndexError, ValueError):
        v = [p.stderr[-500:]]
    ok("다시 켜면 장비 비밀번호가 돌아옴", v[0] == "Dev-Secret-77", v)
    ok("설정 백업도 풀림", len(v) > 1 and "hostname CORE" in v[1], v)
    ok("이전 자료를 옆에 남기고, 문서(PDF)는 이어서 씀", len(v) > 3 and len(v[2]) == 1 and v[3] and not v[4], v)

    A.AUDIT_FILE.unlink(missing_ok=True); A._AUDIT_PREV["h"] = None      # 위에서 다른 프로세스가 같은 폴더를 썼으므로 기록을 새로 시작
    print("== 3. 관제 멈춤 감시 · 보안 점검")
    hits = []

    async def hb(rd, wr):
        l = await rd.readline(); hits.append(l)
        while (await rd.readline()).strip():
            pass
        wr.write(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok"); await wr.drain(); wr.close()
    s = await asyncio.start_server(hb, "127.0.0.1", 18199)
    A._RL.clear()
    r = await c.put("/api/guard/heartbeat", json={"url": "http://127.0.0.1:18199/ping/SECRET-UUID"})
    ok("신호 주소 등록할 때 한 번 보내 봄", r.status_code == 200 and len(hits) == 1, r.text)
    r = await c.get("/api/guard/heartbeat")
    ok("주소의 비밀 부분은 가려서 보여 줌", "SECRET-UUID" not in r.text and "SECRET-UUID" not in (DATA / "heartbeat.json").read_text(), r.text)
    A.LOOP["t"] = time.time() - 9999
    ok("관제가 멈추면 알아챔", GD.stale() > 1000)
    A.LOOP["t"] = time.time()
    ok("정상이면 0", GD.stale() == 0)
    for u in ("http://169.254.169.254/latest", "file:///etc/passwd", "gopher://x"):
        ok(f"신호 주소로 쓸 수 없음: {u}", (await c.put("/api/guard/heartbeat", json={"url": u})).status_code == 400)
    A._RL.clear()
    r = (await c.get("/api/guard/check")).json()
    ks = {x["k"]: x["sev"] for x in r["items"]}
    ok("보안 점검이 2단계 인증 꺼짐 · 구형 접속을 찾음", ks["2fa"] in ("bad", "warn") and ks["audit"] == "ok" and r["warn"] + r["bad"] > 0, ks)
    for i in range(3):
        A.audit("admin", "시험", str(i))
    L = A.AUDIT_FILE.read_text(encoding="utf-8").splitlines(); L[1] = L[1].replace("admin", "other", 1)
    A.AUDIT_FILE.write_text("\n".join(L) + "\n", encoding="utf-8")
    r = (await c.get("/api/guard/check")).json()
    ok("작업 기록을 고치면 찾아냄", next(x for x in r["items"] if x["k"] == "audit")["sev"] == "bad", r)
    s.close()
    print(f"[결과] {N - len(BAD)}/{N}" + (f"  실패: {BAD}" if BAD else ""))
    sys.exit(1 if BAD else 0)


asyncio.run(main())
