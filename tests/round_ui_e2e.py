"""정기점검 · 장비 정보 수집 · 초기 설정 · 방문 기록 화면을 실제 브라우저로 눌러 보는 시험. 시험용 장비와 서버를 스스로 띄움.
실행: python tests/round_ui_e2e.py  (크롬 필요. 화면 사진은 FO_SHOTS 폴더)"""
import asyncio
import csv
import io
import json
import os
import re
import secrets
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE)]
import httpx  # noqa: E402
from playwright.async_api import async_playwright  # noqa: E402

import fake_devices as D  # noqa: E402

PORT, PW = 8792, "Rk9!sutVe-51mb"
U = f"http://127.0.0.1:{PORT}/"
SH = Path(os.environ.get("FO_SHOTS") or tempfile.mkdtemp(prefix="fo-shots-"))
SH.mkdir(parents=True, exist_ok=True)
N, BAD, ERR = 0, [], []
NEW = {"run": [], "cfg": False, "name": "Switch", "deny": "", "delay": 0.0, "ask": False}


def ok(name, cond, info=""):
    global N
    N += 1
    print(("  [OK] " if cond else "  [실패] ") + name + (f"  → {str(info)[:600]}" if not cond else ""), flush=True)
    if not cond:
        BAD.append(name)


def new_switch():
    """콘솔 케이블 끝에 달린 새 스위치 흉내: 설정 모드, 거절하는 명령, 되묻는 명령(crypto key)"""
    import pty
    import time
    import tty
    m, s = pty.openpty()
    tty.setraw(s)
    w = lambda t: os.write(m, t.encode())              # noqa: E731

    def pr():
        return f"{NEW['name']}{'(config)' if NEW['cfg'] else ''}#"

    def run():
        buf = b""
        while True:
            try:
                d = os.read(m, 1024)
            except OSError:
                return
            for ch in d:
                if ch != 13:
                    buf += bytes([ch])
                    os.write(m, bytes([ch]))
                    continue
                c, buf = buf.decode("utf-8", "replace").strip(), b""
                w("\r\n")
                if NEW["ask"]:
                    NEW["ask"] = False
                elif c == "configure terminal":
                    NEW["cfg"] = True
                    w("Enter configuration commands, one per line.  End with CNTL/Z.\r\n")
                elif c == "end":
                    NEW["cfg"] = False
                elif NEW["cfg"] and c:
                    if NEW["deny"] and c.startswith(NEW["deny"]):
                        w("               ^\r\n% Invalid input detected at '^' marker.\r\n\r\n")
                    else:
                        NEW["run"].append(c)
                        if c.startswith("hostname "):
                            NEW["name"] = c.split()[1]
                        if c.startswith("crypto key"):
                            w("% You already have RSA keys defined named x.\r\n% Do you really want to replace them? [yes/no]: ")
                            NEW["ask"] = True
                            continue
                        time.sleep(NEW["delay"])
                elif c.startswith("show"):
                    w("(ok)\r\n")
                w(pr())
    threading.Thread(target=run, daemon=True).start()
    return os.ttyname(s)


NODES = [("sw0", "SW-CORE", 24401, "l3switch"), ("sw1", "SW-ACC-1", 24402, "l2switch"), ("sw2", "SW-ACC-2", 24403, "l2switch")]


async def main():
    for i, n, p, _ in NODES:
        await D.start_ssh(n, p)
    data = Path(tempfile.mkdtemp())
    tport = new_switch()
    (data / "topologies").mkdir()
    for tid, nm in (("a", "한빛물산 본사"), ("b", "새한은행 전산센터")):
        ns = [{"id": i, "name": n, "type": ty, "x": 100 + k * 150, "y": 100, "ip": f"10.99.12.{11 + k}", "os": "IOS", "vendor": "Cisco", "model": "" if k else "C2960X", "mgmt": {"host": "127.0.0.1", "port": p, "proto": "ssh"}} for k, (i, n, p, ty) in enumerate(NODES)]
        ns += [{"id": "dead", "name": "SW-DEAD", "type": "l2switch", "x": 100, "y": 300, "os": "IOS", "vendor": "Cisco", "mgmt": {"host": "127.0.0.1", "port": 24499, "proto": "ssh"}}] if tid == "a" else []
        (data / "topologies" / f"{tid}.json").write_text(json.dumps({"id": tid, "name": nm, "customer": nm.split()[0], "nodes": ns, "links": [], "groups": []}, ensure_ascii=False), encoding="utf-8")
    (data / "credentials.json").write_text(json.dumps({"topologies": {k: {"default": {"username": D.USER, "password": D.PW}} for k in "ab"}}))
    (data / "field.json").write_text(json.dumps({"mode": "server", "welcomed": True, "ssh_first": "auto"}))
    env = {**os.environ, "DATA_DIR": str(data), "ADMIN_PASSWORD": PW, "SECRET_KEY": secrets.token_hex(32), "SYSLOG_PORT": "0", "FLOW_PORT": "0", "SFLOW_PORT": "0", "CHECK_METHOD": "tcp", "LISTEN": "127.0.0.1", "MONITOR_INTERVAL": "5",
           "SERIAL_TEST_PORT": tport, "SNAP_WAIT": "0", "PYTHONWARNINGS": "ignore"}
    log = open(SH / "server.log", "w")
    sv = subprocess.Popen([sys.executable, "-W", "ignore", "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", str(PORT)], cwd=HERE.parent / "backend", env=env, stdout=log, stderr=log)
    try:
        async with httpx.AsyncClient() as h:
            for _ in range(80):
                try:
                    if (await h.get(U + "api/health")).status_code == 200:
                        break
                except httpx.HTTPError:
                    await asyncio.sleep(0.5)
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get("FO_CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox", "--disable-background-networking"])
            try:
                await run(b, data)
            except Exception as e:
                ok("끝까지 진행", False, f"{type(e).__name__} {e}")
                for c in b.contexts:
                    for g in c.pages:
                        await g.screenshot(path=str(SH / "r99-fail.png"))
            await b.close()
    finally:
        sv.terminate()
        sv.wait(10)
    t = (SH / "server.log").read_text(errors="replace")
    ok("서버 기록에 오류가 없음", "Traceback" not in t and '" 500' not in t, [x for x in t.splitlines() if "Error" in x or " 500" in x][:4])
    print("화면 사진:", SH)
    print("JS 오류:", ERR or "없음")
    print(f"[결과] {N - len(BAD)}/{N}")
    sys.exit(1 if BAD or ERR else 0)


async def until(pg, js, timeout=40000):
    for _ in range(timeout // 200):
        if await pg.evaluate("()=>{try{return !!(" + js + ")}catch(e){return false}}"):
            return
        await pg.wait_for_timeout(200)
    raise TimeoutError(js)


async def run(b, data):
    cx = await b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    pg = await cx.new_page()
    pg.set_default_timeout(15000)
    pg.on("pageerror", lambda e: ERR.append(str(e)))
    pg.on("console", lambda m: ERR.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
    shot = lambda n, full=False: pg.screenshot(path=str(SH / f"r{n}.png"), full_page=full)          # noqa: E731
    txt = lambda s: pg.inner_text(s)                   # noqa: E731
    await pg.goto(U)
    await pg.fill("#dlg input[name=u]", "admin")
    await pg.fill("#dlg input[type=password]", PW)
    await pg.keyboard.press("Enter")
    await until(pg, "S.topos.length>1&&SITE.loaded")
    await pg.select_option("#topoSel", "a")

    print("== 1. 방문 시작")
    await pg.goto(U + "#visits")
    await pg.click("[data-vs=new]")
    await pg.fill("#dlg [name=title]", "3층 스위치 증설")
    await pg.fill("#dlg [name=contact]", "전산팀 김과장")
    await pg.check("#dlg .npl input[value=sw0]")
    await shot("01-visit-new")
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_selector("#visitB:has-text('방문 중')")
    ok("방문을 시작하면 위쪽에 표시", True)
    await until(pg, "VS.r&&VS.r.snap&&VS.r.snap.a&&!VS.r.job")

    print("== 2. 정기점검")
    await pg.goto(U + "#checkup")
    await pg.wait_for_selector("text=아직 점검한 적이 없습니다")
    await shot("02-check-empty")
    await pg.click("[data-ck=new]")
    ok("장비가 모두 골라져 있음", await pg.evaluate("()=>document.querySelectorAll('#dlg .npl input:checked').length") == 4)
    await shot("03-check-new")
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_selector(".jobc")
    await shot("04-check-run")
    await pg.wait_for_selector("#ckD", timeout=60000)
    ok("끝나면 결과가 열림", "접속하지 못했습니다" in await txt("#ckD") and "문제없음 3대" in await txt("#ckD"), (await txt("#ckD"))[:300])
    await shot("05-check-ok")
    await pg.click("[data-ck=back]")
    D.BROKEN.add("ALL")
    await pg.click("[data-ck=new]")
    await pg.fill("#dlg [name=title]", "다음 달 정기점검")
    await pg.click("#dlg .btn.pri")
    await until(pg, "CK.r&&CK.r.title==='다음 달 정기점검'", 60000)
    await pg.wait_for_timeout(300)
    t = await txt("#ckD")
    ok("고장 난 전원 · 사라진 이웃 · 에러를 보여 줌", all(x in t for x in ("No Input Power", "사라진 이웃 1.1.1.3", "CRC 5,200", "to-SERVER")), t[:500])
    ok("무엇을 할지도 알려 줌", "전원 케이블" in t)
    await shot("06-check-bad", True)
    await pg.click(".ckc:has-text('SW-CORE') .ckf:has-text('시간 동기화') [data-ckm]")
    await pg.fill("#dlg [name=note]", "NTP 서버 이전 중")
    await shot("07-check-mark")
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_selector(".ckf.off:has-text('NTP 서버 이전 중')")
    ok("'알고 있음' 표시", True)
    await pg.click(".ckc:has-text('SW-CORE') .ckf:has-text('전원') [data-ckr]")
    await pg.wait_for_selector("#dlg .rawp:has-text('No Input Power')")
    ok("원문 보기", "show environment all" in await txt("#dlg"))
    await pg.click("#dlg [data-cancel]")
    await pg.click("[data-ckt=all]")
    ok("전체 표", "93%" in await txt("#ckD") and await pg.evaluate("()=>document.querySelectorAll('.ckt .ckv.bad').length") > 5)
    await shot("08-check-table")
    await pg.click("[data-ck=more]")
    async with pg.expect_download() as dl:
        await pg.click("#menu button:has-text('문제 목록') >> nth=1")
    f = await (await dl.value).path()
    rows = list(csv.reader(io.StringIO(Path(f).read_text(encoding="utf-8-sig"))))
    ok("엑셀로 여는 문제 목록", rows[0][:3] == ["장비", "항목", "결과"] and any(r[0] == "SW-CORE" and r[1] == "전원" and r[2] == "이상" for r in rows) and any("알고 있음" in r for r in rows), rows[:3])
    ok("수식으로 실행될 칸이 없음", not [c for r in rows for c in r if re.match(r"^[=+@\-]", c)], [c for r in rows for c in r if re.match(r"^[=+@\-]", c)][:3])
    await pg.click("[data-ck=back]")
    await pg.click("[data-ck=lim]")
    await pg.fill("#dlg [name=cpu_w]", "60")
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_selector("#ov", state="hidden")
    D.BROKEN.clear()

    print("== 3. 장비 정보 수집")
    await pg.goto(U + "#parts")
    await pg.click("[data-pt=go]")
    await pg.wait_for_selector("text=자산 목록과 다른 장비가 3대", timeout=60000)
    await shot("09-parts")
    ok("읽은 시리얼과 부품", "FOC1234X0AB" in await txt("#ptB") and "전원 1 · 광모듈 1" in await txt("#ptB"))
    await pg.click("[data-pt=apply]")
    await shot("10-parts-apply")
    await pg.click("#dlg .btn.pri")
    await until(pg, "topoNodes('a').find(n=>n.id==='sw0').serial==='FOC1234X0AB'")
    ok("자산 목록에 채움", await pg.evaluate("()=>topoNodes('a').find(n=>n.id==='sw1').model") == "WS-C2960X-24TS-L")
    await pg.fill("#ptQ", "FNS1843")
    await pg.keyboard.press("Enter")
    await pg.wait_for_selector("#ptH .srw")
    await pg.click("#ptH [data-pto] >> nth=0")
    await pg.wait_for_selector("#dlg:has-text('GLC-SX-MMD')")
    await shot("11-parts-find")
    ok("시리얼로 찾아 장비 보기", True)
    await pg.click("#dlg [data-cancel]")

    print("== 4. 초기 설정")
    await pg.evaluate("()=>fieldTab('prov')")
    await pg.wait_for_selector("#pvS")
    for k, v in (("gw", "10.99.12.1"), ("vlans", "10 OFFICE\n20 VOICE"), ("ntp", "10.0.0.5"), ("syslog", "10.0.0.9"), ("mgmt_nets", "10.99.12.0/24, 10.0.0.9/32")):
        await pg.fill(f"#pvS [name={k}]", v)
    await pg.select_option("#pvS [name=snmp]", "v3")
    await shot("12-prov-std", True)
    await pg.click("#pvS .btn.pri")
    await pg.wait_for_selector("#pvD")
    await pg.fill("[data-pd=name]", "SW-3F-01")
    await pg.fill("[data-pd=ip]", "10.99.12.11")
    await pg.fill("[data-pk='up|0|ports']", "Gi1/0/47-48")
    await pg.fill("[data-pk='up|0|desc']", "to-CORE")
    await pg.fill("[data-pk='up|0|lag']", "1")
    await pg.fill("[data-pk='ac|0|ports']", "Gi1/0/1-24")
    await pg.fill("[data-pk='ac|0|vlan']", "77")
    for k, v in (("pw", "Test-Pass-77"), ("sa", "Auth-Key-99"), ("sp", "Priv-Key-66")):
        await pg.fill(f"[data-pw={k}]", v)
    await pg.click("#pvD .btn.pri >> nth=-1")
    await pg.wait_for_selector("#pvE:has-text('VLAN 77')")
    ok("잘못된 VLAN 을 알려 주고 입력은 남음", await pg.input_value("[data-pw=pw]") == "Test-Pass-77")
    await pg.fill("[data-pk='ac|0|vlan']", "10")
    await pg.click("[data-pva=ac]")
    ok("줄을 더해도 입력이 남음", await pg.input_value("[data-pk='up|0|ports']") == "Gi1/0/47-48" and await pg.input_value("[data-pw=sa]") == "Auth-Key-99")
    await pg.click("[data-pvd='ac|1']")
    await shot("13-prov-dev", True)
    await pg.click("#pvD .btn.pri >> nth=-1")
    await pg.wait_for_selector("#pvR .dang")
    ok("이미 쓰는 IP 경고", "SW-CORE" in await txt("#pvR .dang"))
    await pg.fill("[data-pd=ip]", "10.99.12.50")
    await pg.click("#pvD .btn.pri >> nth=-1")
    await until(pg, "PV.res.dev.ip==='10.99.12.50'")
    await pg.wait_for_timeout(300)
    t = await txt("#pvR")
    ok("화면에서는 비밀번호를 가림", "Test-Pass-77" not in t and "Auth-Key-99" not in t and "Priv-Key-66" not in t and "••••••" in t)
    ok("설정 점검 규칙 통과", "통과" in t)
    await shot("14-prov-out", True)

    print("== 5. 콘솔로 한 줄씩 넣기")
    await pg.click("[data-pv=send]")
    await pg.wait_for_selector("#dlg:has-text('먼저 콘솔을 여세요')")
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_selector("[data-sopen]")
    await pg.select_option("[data-so=baud]", "9600")
    await pg.click("[data-sopen]")
    await until(pg, "S.sessions.some(s=>s.serial&&s.state==='open')")
    NEW["deny"] = "ip ssh time-out"
    await pg.evaluate("()=>fieldTab('prov')")
    await pg.wait_for_selector("[data-pv=send]")
    await pg.click("[data-pv=send]")
    await pg.wait_for_selector("#dlg:has-text('어느 콘솔에')")
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_selector("#txBar")
    await pg.wait_for_timeout(1500)
    await shot("15-send")
    await pg.wait_for_selector("#txBar:has-text('장비가 거절함')", timeout=90000)
    ok("거절당한 줄에서 멈추고 보여 줌", "ip ssh time-out 60" in await txt("#txBar") and NEW["run"][-1] == "ip ssh version 2", (await txt("#txBar"), NEW["run"][-2:]))
    await shot("16-send-err")
    n0 = len(NEW["run"])
    await pg.wait_for_timeout(1200)
    ok("사람이 고를 때까지 더 보내지 않음", len(NEW["run"]) == n0)
    await pg.click("#txBar [data-tx=go]")
    await pg.wait_for_selector("#txBar:has-text('장비가 묻고 있습니다')", timeout=60000)
    ok("장비가 되물으면 대신 답하지 않음", NEW["ask"] is True)
    await pg.evaluate("()=>TX.on.s.input('no\\r')")
    await pg.wait_for_timeout(500)
    await pg.click("#txBar [data-tx=go]")
    await pg.wait_for_selector("#txBar:has-text('건너뛴 줄 1개')")
    want = (await pg.evaluate("()=>PV.res.text")).split("\n")
    got = NEW["run"]
    ok("나머지를 빠짐없이 순서대로 보냄", got == [x.strip() for x in want if not x.strip().startswith("ip ssh time-out")], (len(got), len(want)))
    ok("저장은 하지 않음", "write memory" not in got and "아직 저장하지 않았습니다" in await txt("#txBar"))
    await shot("17-send-done")
    await pg.click("#txBar [data-tx=close]")
    NEW["cfg"] = True
    await pg.evaluate("()=>{txRun(S.sessions.find(s=>s.serial),PV.res)}")
    await pg.wait_for_selector("#txBar:has-text('이미 설정 모드')")
    ok("설정 모드에 있으면 시작하지 않음", len(NEW["run"]) == len(got))
    NEW["cfg"] = False
    await pg.click("#txBar [data-tx=close]")
    NEW["name"], n0 = "SW-CORE", len(NEW["run"])
    await pg.evaluate("()=>{txRun(S.sessions.find(s=>s.serial),PV.res)}")
    await pg.wait_for_selector("#txBar:has-text('이미 등록된 SW-CORE')")
    ok("쓰고 있는 장비에 꽂혀 있으면 넣기 전에 물어봄", len(NEW["run"]) == n0 and not NEW["cfg"], NEW["run"][n0:])
    await shot("17b-send-wrong")
    await pg.click("#txBar [data-tx=stop]")
    await pg.wait_for_selector("#txBar:has-text('넣지 않았습니다')")
    ok("멈추면 아무것도 넣지 않음", len(NEW["run"]) == n0 and not NEW["cfg"])
    NEW["name"] = "SW-3F-01"
    await pg.click("#txBar [data-tx=close]")
    await pg.evaluate("()=>closeSession(S.sessions.find(s=>s.serial).id)")
    await pg.evaluate("()=>fieldTab('prov')")
    await pg.click("[data-pv=reg]")
    await until(pg, "topoNodes('a').some(n=>n.name==='SW-3F-01')")
    ok("토폴로지에 추가", "SW-3F-01" in (data / "topologies/a.json").read_text(encoding="utf-8"))

    print("== 6. 방문 마무리")
    await pg.evaluate("()=>{openConsole('sw0')}")
    await pg.wait_for_selector("#dlg:has-text('접속')")
    await pg.click("#dlg .btn.pri")
    await until(pg, "S.sessions.some(s=>s.state==='open')")
    for c in ("conf t", "interface GigabitEthernet1/0/9", "description NEW-AP", "end", "write memory"):
        await pg.evaluate("c=>S.sessions[0].input(c+'\\r')", c)
        await pg.wait_for_timeout(350)
    await pg.evaluate("()=>closeSession(S.sessions[0].id)")
    await pg.click("#visitB")
    await pg.click("#menu button:has-text('메모 남기기')")
    await pg.fill("#dlg textarea", "24번 포트 라벨이 틀려 고침")
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_timeout(800)
    await pg.click("#visitB")
    await pg.click("#menu button:has-text('방문 끝내기')")
    await pg.fill("#dlg [name=res]", "3층 스위치 설치, AP 포트 구성")
    await pg.fill("#dlg [name=todo]", "예비 전원 주문\n라벨 새로 뽑기")
    await shot("18-visit-end")
    await pg.click("#dlg .btn.pri")
    await until(pg, "VS.r&&VS.r.status==='done'&&!VS.r.job&&VS.r.sum&&VS.r.sum.devs.length>1", 60000)
    await pg.wait_for_timeout(400)
    t = await txt("#v-visits")
    ok("접속한 장비 · 바뀐 설정 · 메모 · 남은 일이 한 화면에", all(x in t for x in ("SW-CORE", "description NEW-AP", "콘솔 케이블", "24번 포트 라벨", "예비 전원 주문")), t[:600])
    ok("콘솔 케이블로 넣은 비밀번호도 가림", "Test-Pass-77" not in json.dumps(await pg.evaluate("()=>VS.r"), ensure_ascii=False))
    ok("끝내면 위쪽 표시가 사라짐", not await pg.is_visible("#visitB"))
    await shot("19-visit", True)
    s = await pg.evaluate("()=>visitText(VS.r)")
    ok("메일에 붙일 글", "설정이 바뀐 장비" in s and "- SW-CORE (추가 2줄, 삭제 0줄)" in s and "남은 일" in s, s)
    await pg.click("[data-vs=state]")
    await pg.wait_for_selector("#dlg .ddev")
    ok("시작과 끝 상태 비교", "실행 설정" in await txt("#dlg"))
    await pg.click("#dlg [data-cancel]")
    await pg.click("[data-vs=back]")
    await pg.wait_for_selector("[data-vsd]")
    await shot("20-visit-list")
    await pg.click("label:has([data-vsd]) >> nth=0")
    await until(pg, "document.querySelectorAll('[data-vsd]').length===1")
    ok("남은 일을 목록에서 끝냄", True)

    print("== 7. 좁은 화면과 고객사 분리")
    await pg.select_option("#topoSel", "b")
    await pg.wait_for_selector("text=아직 방문 기록이 없습니다")
    ok("다른 고객사에는 보이지 않음", True)
    await pg.select_option("#topoSel", "a")
    await pg.set_viewport_size({"width": 390, "height": 800})
    for v, sel in (("checkup", "#ckB table"), ("parts", "#ptB table"), ("visits", "#vsB table")):
        await pg.goto(U + "#" + v)
        await pg.wait_for_selector(sel)
        w = await pg.evaluate("()=>document.documentElement.scrollWidth")
        ok(f"휴대폰 너비에서 옆으로 밀리지 않음 {v}", w <= 392, w)
        await shot(f"21-m-{v}")
    await pg.evaluate("()=>fieldTab('prov')")
    await pg.wait_for_selector("#pvD")
    ok("휴대폰 너비에서 옆으로 밀리지 않음 초기 설정", await pg.evaluate("()=>document.documentElement.scrollWidth") <= 392)
    await shot("21-m-prov")

    print("== 8. 다른 사람이 넣은 글이 실행되지 않는지")
    x = "<img src=x onerror=window.__x=1>"
    await pg.evaluate("""async x=>{const L=await api('checkup/a');await put('checkup/a/'+L.list[0].id,{title:x,note:x,mark:{node:'sw0',k:'cpu',st:'known',note:x}});
      const v=await post('visits/a',{title:x,contact:x});await post('visits/a/'+v.id+'/note',{text:x});await post('visits/a/'+v.id+'/end',{result:x,todo:[{text:x}]})}""", x)
    for v in ("checkup", "visits"):
        await pg.goto(U + "#dashboard")
        await pg.goto(U + "#" + v)
        await pg.wait_for_timeout(700)
        await pg.click("[data-cko] >> nth=0" if v == "checkup" else "[data-vso] >> nth=0")
        await pg.wait_for_timeout(700)
    await pg.evaluate("()=>visitOpen()")
    ok("글자로만 보임", not await pg.evaluate("()=>window.__x||document.querySelectorAll('img[src=x]').length"))

    print("== 9. 고객사 완전히 지우기, 고객사가 하나도 없을 때")
    await pg.set_viewport_size({"width": 1440, "height": 900})
    for tid, nm in (("b", "새한은행 전산센터"), ("a", "한빛물산 본사")):
        await pg.goto(U + "#topologies")
        await pg.click(f"[data-del='{tid}']")
        await pg.check("#dlg [name=purge]")
        await pg.fill("#dlg [name=nm]", "다른 이름")
        await pg.click("#dlg .btn.danger")
        await pg.wait_for_timeout(300)
        if tid == "b":
            ok("이름이 다르면 지우지 않음", await pg.is_visible("#dlg") and (data / "topologies/b.json").exists())
            await shot("22-purge")
        await pg.fill("#dlg [name=nm]", nm)
        await pg.click("#dlg .btn.danger")
        await until(pg, f"!S.topos.some(t=>t.id==='{tid}')")
    ok("계정까지 지워짐", not json.loads((data / "credentials.json").read_text(encoding="utf-8")).get("topologies"))
    for v in ("dashboard", "inventory", "parts", "bulk", "discover", "checkup", "compliance", "versions", "ipam", "visits"):
        await pg.goto(U + "#" + v)
        await pg.wait_for_selector(f"#v-{v} >> text=토폴로지가 없습니다")
    await pg.click("#v-visits .btn.pri")
    ok("고객사가 없으면 만들러 가는 안내", await pg.evaluate("()=>location.hash") == "#topologies")


if __name__ == "__main__":
    asyncio.run(main())
