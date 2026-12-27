"""현장 도구 · 보안과 백업 화면을 실제 브라우저로 눌러 보는 시험. 시험용 장비와 서버를 스스로 띄움.
실행: python tests/field_ui_e2e.py  (크롬 필요. 화면 사진은 FO_SHOTS 폴더)"""
import asyncio
import json
import os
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

PORT, PW = 8793, "Rk9!sutVe-51mb"
U = f"http://127.0.0.1:{PORT}/"
SH = Path(os.environ.get("FO_SHOTS") or tempfile.mkdtemp(prefix="fo-shots-"))
SH.mkdir(parents=True, exist_ok=True)
N, BAD, ERR = 0, [], []


def ok(name, cond, info=""):
    global N
    N += 1
    print(("  [OK] " if cond else "  [실패] ") + name + (f"  → {str(info)[:500]}" if not cond else ""), flush=True)
    if not cond:
        BAD.append(name)


def serial_dev():
    """가짜 콘솔 포트: Enter 를 받으면 프롬프트를, 명령을 받으면 그대로 돌려줌"""
    if os.name == "nt":
        return "loop://", []
    import pty
    import tty
    m, s = pty.openpty()
    tty.setraw(s)
    got = []

    def run():
        buf = b""
        while True:
            try:
                d = os.read(m, 1024)
            except OSError:
                return
            for ch in d:
                if ch == 13:
                    got.append(buf.decode("utf-8", "replace"))
                    os.write(m, buf + b"\r\nConsole-SW#")
                    buf = b""
                else:
                    buf += bytes([ch])
    threading.Thread(target=run, daemon=True).start()
    return os.ttyname(s), got


NODES = [("sw0", "SW-CORE", 24201, "l3switch", {}), ("sw1", "SW-ACC-1", 24202, "l2switch", {}), ("sw2", "SW-ACC-2", 24203, "l2switch", {}), ("rt", "RT-EDGE", 24204, "router", {}),
         ("old", "SW-OLD-SSH", 24206, "l2switch", {}), ("tn", "SW-OLD-TN", 24305, "l2switch", {"proto": "telnet"})]


async def main():
    for i, n, p, _, m in NODES:
        await (D.start_telnet(n, p) if m else D.start_ssh(n, p, **(D.OLD if i == "old" else {})))
    data = Path(tempfile.mkdtemp())
    tport, typed = serial_dev()
    (data / "topologies").mkdir()
    for tid, nm in (("a", "한빛물산 본사"), ("b", "새한은행 전산센터")):
        ns = [{"id": i, "name": n, "type": ty, "x": 100 + k * 150, "y": 100, "ip": "127.0.0.1", "os": "IOS", "vendor": "Cisco", "model": "C9300-48P", "mgmt": {"host": "127.0.0.1", "port": p, **m}} for k, (i, n, p, ty, m) in enumerate(NODES)]
        (data / "topologies" / f"{tid}.json").write_text(json.dumps({"id": tid, "name": nm, "customer": nm.split()[0], "nodes": ns, "links": [{"a": "sw0", "b": x, "kind": "fiber"} for x in ("sw1", "sw2", "rt")], "groups": []}, ensure_ascii=False), encoding="utf-8")
    env = {**os.environ, "DATA_DIR": str(data), "ADMIN_PASSWORD": PW, "SECRET_KEY": secrets.token_hex(32), "SYSLOG_PORT": "0", "FLOW_PORT": "0", "SFLOW_PORT": "0", "CHECK_METHOD": "tcp", "LISTEN": "127.0.0.1", "MONITOR_INTERVAL": "3",
           "TFTP_PORT": "26969", "SCP_PORT": "22299", "SERIAL_TEST_PORT": tport, "SNAP_WAIT": "0", "PYTHONWARNINGS": "ignore"}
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
                await run(b, typed, data)
            except Exception as e:
                ok("끝까지 진행", False, f"{type(e).__name__} {e}")
                for c in b.contexts:
                    for g in c.pages:
                        await g.screenshot(path=str(SH / "99-fail.png"))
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


async def until(pg, js, timeout=20000):
    """조건이 참이 될 때까지 기다림 (이 프로그램은 화면에서 eval 을 막아 두어 wait_for_function 을 쓸 수 없음)"""
    for _ in range(timeout // 200):
        if await pg.evaluate("()=>{try{return !!(" + js + ")}catch(e){return false}}"):
            return
        await pg.wait_for_timeout(200)
    raise TimeoutError(js)


async def run(b, typed, data):
    cx = await b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    pg = await cx.new_page()
    pg.set_default_timeout(15000)
    pg.on("pageerror", lambda e: ERR.append(str(e)))
    pg.on("console", lambda m: ERR.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
    pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    shot = lambda n, full=False: pg.screenshot(path=str(SH / f"{n}.png"), full_page=full)
    txt = lambda s: pg.inner_text(s)
    await pg.goto(U)
    await pg.fill("#dlg input[name=u]", "admin")
    await pg.fill("#dlg input[type=password]", PW)
    await pg.keyboard.press("Enter")

    print("== 1. 처음 켰을 때")
    await pg.wait_for_selector("text=어떻게 쓰시나요")
    await shot("01-welcome")
    await pg.click("text=시작하기")
    await pg.wait_for_selector("text=지금 어느 현장인가요")
    await shot("02-site")
    await pg.click("#dlg label:has-text('한빛물산')")
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_selector("#siteB:has-text('한빛물산 본사 점검 중')")
    ok("사용 방식을 고르고 현장을 정하면 위쪽에 표시", True)
    await until(pg, "document.querySelector('#upN').textContent.startsWith('6/')")
    ok("그 현장의 장비를 점검", True)
    await pg.reload()
    await pg.wait_for_selector("#siteB:visible")
    ok("다시 열면 묻지 않음", not await pg.is_visible("text=어떻게 쓰시나요"))
    await pg.select_option("#topoSel", "b")
    await pg.wait_for_selector("#banner.info:has-text('점검하지 않습니다')")
    await pg.goto(U + "#map")
    await pg.wait_for_timeout(700)
    await shot("03-not-here")
    ok("다른 고객사를 열면 점검하지 않는다고 알려 줌 (장애로 표시하지 않음)", "장애" not in await txt("#banner"))
    await pg.select_option("#topoSel", "a")

    print("== 2. 접속 계정")
    await pg.goto(U + "#field")
    await pg.click("[data-ft=creds]")
    await pg.click("[data-cred='']")
    await pg.fill("#dlg [name=u]", D.USER)
    await pg.fill("#dlg [name=p]", D.PW)
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_selector("#fdBody b:has-text('netadmin')")
    await pg.click("[data-f=credall]")
    await pg.wait_for_selector("[data-f=fpall]")
    ok("처음 보는 장비는 지문을 먼저 보여 줌 (비밀번호를 보내지 않음)", not [s for s in D.SEEN if s[1] == D.USER], D.SEEN)
    await pg.click("[data-f=fpall]")
    await pg.wait_for_selector("#dlg:has-text('SHA256:')")
    await shot("04-fingerprints")
    await pg.click("#dlg .btn.pri")
    await until(pg, "document.querySelectorAll('.ctb .chip.ok').length>=4")
    await pg.wait_for_timeout(1200)
    ok("구형 장비는 이유와 해결 방법을 알려 줌", "구형 SSH 허용" in await txt(".ctb"), await txt(".ctb"))
    await shot("05-creds")

    print("== 3. 지도에서 구형 SSH 허용")
    await pg.goto(U + "#map")
    await pg.click("#editB")
    await pg.evaluate("()=>{selectOnly('old');render();renderEditSide()}")
    await pg.check("#pLeg")
    await shot("06-node-edit")
    await pg.click("#saveB")
    await until(pg, "MT().nodes.find(n=>n.id==='old').mgmt.legacy===true")
    r = await pg.evaluate("()=>post('creds/a/test/old')")
    if r.get("kind") == "new":
        r = await pg.evaluate("fp=>post('creds/a/test/old',{accept:fp})", r["fp"])
    ok("켜면 오래된 장비에도 접속됨", r["ok"] is True, r)

    print("== 4. 진단 · 서브넷")
    await pg.goto(U + "#field")
    await pg.click("[data-ft=diag]")
    await pg.wait_for_selector("#fdMe .adp, #fdMe .warnl")
    await pg.click("[data-dk=tcp]")
    await pg.fill("#dgT", "127.0.0.1")
    await pg.fill("#dgP", "24201, 1")
    await pg.click("#dgB")
    await pg.wait_for_selector("#dgR .dres")
    t = await txt("#dgR")
    ok("포트 열림과 거부를 구분", "열림" in t and "거부" in t, t)
    await pg.fill("#sbQ", "10.20.30.77 255.255.255.192")
    t = await txt("#sbR")
    ok("서브넷 계산", "10.20.30.64/26" in t and "10.20.30.65 – 10.20.30.126" in t and "0.0.0.63" in t, t)
    await pg.select_option("#sbS", "28")
    t = await txt("#sbR")
    ok("서브넷 나누기", "10.20.30.112/28" in t, t)
    for q, w in (("10.0.0.5/31", "10.0.0.4 – 10.0.0.5"), ("10.0.0.5/32", "(1개)"), ("172.16.9.1 0.0.0.255", "172.16.9.0/24"), ("0.0.0.0/0", "255.255.255.254"), ("10.0.0.300/24", "넣으세요"), ("10.0.0.1 255.0.255.0", "넣으세요")):
        await pg.fill("#sbQ", q)
        ok(f"경계값 {q}", w in await txt("#sbR"), await txt("#sbR"))
    await pg.fill("#sbQ", "192.168.10.37/26")
    await shot("07-diag")

    print("== 5. 포트 찾기")
    await pg.click("[data-ft=find]")
    await pg.fill("#fnQ", "10.10.10.21")
    await pg.click("#fnB")
    await pg.wait_for_selector(".fhit", timeout=60000)
    t = await txt(".fhit")
    ok("스위치 · 포트 · VLAN 을 찾음", "SW-ACC" in t and "Gi" in t, t)
    await shot("08-find")

    print("== 6. 작업 전후 비교")
    await pg.click("[data-ft=snap]")
    for i, title in enumerate(("작업 전", "작업 후")):
        if i:
            D.BROKEN.add("ALL")                        # 링크 하나와 이웃이 끊긴 상태
        await pg.click("[data-f=snapnew]")
        await pg.fill("#dlg [name=title]", title)
        await pg.evaluate("()=>{document.querySelectorAll('#dlg .npl input').forEach(i=>i.checked=['sw0','sw1','sw2','rt'].includes(i.value));document.querySelector('#dlg .npick').dispatchEvent(new Event('change'))}")
        if not i:
            await shot("09-snap-dialog")
        await pg.click("#dlg .btn.pri")
        await pg.wait_for_selector(f".slist b:text-is('{title}')", timeout=90000)
    await pg.click(".srw:nth-child(1) [data-sp]")
    await pg.click(".srw:nth-child(2) [data-sp]")
    await pg.wait_for_selector("#sdO .card")
    t = await txt("#sdO")
    ok("달라진 점을 보여 줌", "문제로 보임" in t, t)
    await shot("10-snap-diff")
    D.BROKEN.discard("ALL")

    print("== 7. 콘솔 케이블")
    await pg.click("[data-ft=serial]")
    await pg.wait_for_selector("[data-sopen]")
    await shot("11-serial")
    if typed is not None and os.name != "nt":
        await pg.click("[data-sopen]")
        await until(pg, "S.sessions.at(-1)?.state==='open'", timeout=30000)
        await pg.wait_for_timeout(400)
        typed.clear()
        await pg.evaluate("()=>{const s=S.sessions.at(-1);s.term.paste('interface Gi1/0/1\\n description uplink\\n no shut')}")
        await pg.wait_for_timeout(1200)
        ok("여러 줄은 한 줄씩, 끝나지 않은 마지막 줄은 실행하지 않음", typed == ["interface Gi1/0/1", " description uplink"], typed)
        await pg.click("#cBrk")
        await shot("12-serial-console")
        ok("속도를 알아내 표시", "bps" in await txt("#cinfo"), await txt("#cinfo"))
        await pg.click(".ctab .x")

    print("== 8. 콘솔 접속 때 지문 확인")
    await pg.evaluate("()=>api('creds/a/hostkey/rt',{method:'DELETE'})")
    await pg.evaluate("()=>openConsole('rt')")
    await pg.wait_for_selector("#dlg:has-text('RT-EDGE 접속')")
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_selector("#dlg:has-text('처음 접속하는 장비')")
    await shot("13-hostkey")
    await pg.click("#dlg .btn.pri")
    await until(pg, "S.sessions.length===1&&S.sessions[0].state==='open'")
    ok("지문을 확인하면 접속", True)
    await pg.wait_for_timeout(500)
    await shot("14-console")

    print("== 9. 파일 서버")
    await pg.goto(U + "#field")
    await pg.click("[data-ft=files]")
    await pg.wait_for_selector("[data-fson=scp]")
    f = SH / "c9300 test&.bin"
    f.write_bytes(b"x" * 300000)
    await pg.set_input_files("#fsUp", str(f))
    await pg.wait_for_selector(".hsh")
    ok("올린 뒤 해시를 보여 주고 이름을 장비가 읽을 수 있게 바꿈", "c9300_test_.bin" in await txt("#fdBody"), await txt("#fdBody"))
    await pg.click("[data-fson=scp]")
    await pg.fill("#dlg [name=a]", "127.0.0.1")
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_selector("[data-fsoff=scp]")
    t = await txt("#fdBody")
    ok("장비에 넣을 명령을 만들어 줌", "copy scp://fo" in t and "22299" in t, t)
    await shot("15-files")
    await pg.click("[data-fsoff=scp]")
    await pg.wait_for_selector("[data-fson=scp]")

    print("== 10. 변경 관리의 안전 장치")
    await pg.goto(U + "#changes")
    await pg.click("#chgNew")
    await pg.fill("#dlg [name=title]", "VLAN 77 추가")
    await pg.evaluate("()=>{document.querySelectorAll('#dlg .npl input').forEach(i=>i.checked=i.value==='sw1')}")
    await pg.fill("#dlg [name=cmds]", "vlan 77\nno vlan 78")
    await pg.fill("#dlg [name=rollback]", "no vlan 77")
    await pg.check("#dlg [name=safe]")
    await pg.locator("#dlg [name=safe]").scroll_into_view_if_needed()
    await shot("16-change-edit")
    await pg.click("#dlg button[value=submit]")
    await pg.click("tr:has-text('VLAN 77')")
    await pg.wait_for_selector("#dlg .dang")
    await shot("17-change-danger")
    await pg.click("[data-ca=approve]")
    await pg.wait_for_selector("[data-ca=run]")
    await pg.click("[data-ca=run]")
    await pg.wait_for_selector("[data-sdiff]", timeout=90000)
    ok("위험한 명령을 확인받고, 안전 적용으로 실행", "성공" in await txt("#dlg"), await txt("#dlg"))
    await shot("18-change-done")
    await pg.click("[data-sdiff]")
    await pg.wait_for_selector("#sdBk")
    await shot("19-change-diff")
    await pg.click("#sdBk")
    await pg.click("#dlg [data-cancel]")

    print("== 11. 보안 · 백업")
    await pg.goto(U + "#guard")
    await pg.wait_for_selector("#gdC .srw")
    await pg.wait_for_selector("#gdV button")
    await shot("20-guard", True)
    await pg.click("[data-g=vx]")
    await pg.fill("#dlg [name=pw]", "wrong-password-1!")
    await pg.fill("#dlg [name=ph]", "backup-pass-123")
    await pg.fill("#dlg [name=ph2]", "backup-pass-123")
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_selector("#vE:has-text('맞지 않습니다')")
    ok("로그인 비밀번호가 틀리면 백업을 주지 않고 이유를 보여 줌", True)
    await pg.fill("#dlg [name=pw]", PW)
    async with pg.expect_download() as dl:
        await pg.click("#dlg .btn.pri")
    bk = SH / "all.fobak"
    await (await dl.value).save_as(bk)
    ok("백업 파일에 비밀번호가 보이지 않음", bk.stat().st_size > 1000 and D.PW.encode() not in bk.read_bytes() and b"netadmin" not in bk.read_bytes())
    await pg.wait_for_selector("#ov", state="hidden")
    await pg.click("[data-g=vr]")
    await pg.set_input_files("#dlg [name=file]", str(bk))
    await pg.fill("#dlg [name=pw]", PW)
    await pg.fill("#dlg [name=ph]", "backup-pass-123")
    await shot("21-restore")
    await pg.click("#dlg .btn.danger")
    await pg.wait_for_selector("[data-g=vc]", timeout=60000)
    ok("복원을 준비하고 껐다 켜라고 알려 줌", True)
    await pg.click("[data-g=vc]")
    await pg.wait_for_selector("[data-g=vc]", state="detached")

    print("== 12. SNMP v3 · 사용자")
    await pg.evaluate("()=>{AG.tab='brain';AG.bsub='snmp';go('agent')}")
    try:
        await pg.wait_for_selector("#snU", timeout=8000)
    except Exception:
        ok("SNMP 화면", False, await txt("#v-agent"))
    else:
        await shot("22-snmp", True)
        await pg.select_option("#snV", "2")
        ok("v2c 와 v3 입력 칸이 바뀜", await pg.is_visible("#snC") and not await pg.query_selector("#snU"))
    await pg.goto(U + "#settings")
    await pg.click("#addUser")
    await pg.fill("#dlg [name=u]", "partner1")
    await pg.fill("#dlg [name=p]", "Qm7!vetRu-29xk")
    await pg.select_option("#dlg [name=ta]", "some")
    await pg.check("#dlg [name=tp][value=b]")
    await shot("23-user")
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_selector("tr:has-text('partner1')")
    ok("협력사 계정에 고객사 하나만 보이게", "토폴로지 1개만" in await txt("tr:has-text('partner1')"))
    await pg.click("[data-edituser=partner1]")
    await pg.wait_for_selector("#dlg [name=ta]")
    await pg.select_option("#dlg [name=r]", "operator")
    await pg.click("#dlg .btn.pri")
    await pg.wait_for_selector("tr:has-text('partner1'):has-text('운영자')")
    ok("비밀번호를 바꾸지 않고 권한만 바꿈", "토폴로지 1개만" in await txt("tr:has-text('partner1')"))
    c2 = await b.new_context(viewport={"width": 1280, "height": 800})
    p2 = await c2.new_page()
    p2.on("pageerror", lambda e: ERR.append("partner " + str(e)))
    await p2.goto(U)
    await p2.fill("#dlg input[name=u]", "partner1")
    await p2.fill("#dlg input[type=password]", "Qm7!vetRu-29xk")
    await p2.keyboard.press("Enter")
    await until(p2, "S.topos.length===1")
    ok("그 계정에는 허용한 토폴로지만 보임", "한빛물산" not in await p2.content())
    await p2.goto(U + "#field")
    await p2.wait_for_selector("[data-ft=find]")
    ok("관리자 전용인 접속 계정 탭은 없음", not await p2.query_selector("[data-ft=creds]"))
    await p2.screenshot(path=str(SH / "24-partner.png"))
    await c2.close()

    await pg.set_viewport_size({"width": 988, "height": 872})
    await pg.wait_for_timeout(400)
    await shot("24-narrow")
    h = await pg.evaluate("()=>[...document.querySelectorAll('nav.side .ng')].filter(b=>[...b.children].some(c=>getComputedStyle(c).display!=='none')).length")
    ok("좁은 창에서 메뉴 묶음 이름이 겹치지 않음", h == 0 and await pg.is_visible("nav.side a[data-v=audit]"), h)
    await pg.set_viewport_size({"width": 1440, "height": 900})

    print("== 13. 밝은 화면 · 휴대폰 · 영어")
    await pg.evaluate("()=>setTheme('light')")
    for k in ("diag", "creds"):
        await pg.evaluate("k=>fieldTab(k)", k)
        await pg.wait_for_timeout(700)
        await shot(f"25-light-{k}")
    await pg.goto(U + "#guard")
    await pg.wait_for_selector("#gdC .srw")
    await shot("26-light-guard")
    await pg.set_viewport_size({"width": 390, "height": 844})
    over = []
    for v in ("field", "guard"):
        for k in (("diag", "find", "snap", "serial", "files", "creds") if v == "field" else ("",)):
            if k:
                await pg.evaluate("k=>fieldTab(k)", k)
            else:
                await pg.evaluate("()=>go('guard')")
            await pg.wait_for_timeout(700)
            await pg.screenshot(path=str(SH / f"27-m-{v}-{k}.png"))
            w = await pg.evaluate("v=>{const e=document.querySelector('#v-'+v);return [e.scrollWidth,e.clientWidth,document.documentElement.scrollWidth,innerWidth]}", v)
            if w[0] > w[1] + 1 or w[2] > w[3] + 1:
                over.append((v, k, w))
    ok("휴대폰 폭에서 옆으로 넘치지 않음", not over, over)
    await pg.set_viewport_size({"width": 1440, "height": 900})
    await pg.evaluate("()=>localStorage.setItem('fabricops.lang','en')")
    await pg.reload()
    left = []
    for v, ks in (("field", ("diag", "find", "snap", "serial", "files", "creds")), ("guard", ("",))):
        for k in ks:
            await until(pg, "S.topos.length>0")
            await pg.evaluate("([v,k])=>k?fieldTab(k):go(v)", [v, k])
            await pg.wait_for_timeout(900)
            left += await pg.evaluate("""v=>{const o=[];const w=document.createTreeWalker(document.querySelector('#v-'+v),4);let n;while(n=w.nextNode()){const t=n.nodeValue.trim();if(/[가-힣]/.test(t)&&!/한빛물산|새한은행|작업 전$|작업 후$|VLAN 77/.test(t))o.push(t)}
              document.querySelectorAll('#v-'+v+' [placeholder],#v-'+v+' [title],#v-'+v+' [aria-label]').forEach(e=>{for(const a of ['placeholder','title','aria-label']){const t=e.getAttribute(a);if(t&&/[가-힣]/.test(t))o.push(a+': '+t)}});return o}""", v)
            await pg.screenshot(path=str(SH / f"28-en-{v}-{k}.png"))
    left = list(dict.fromkeys(left))
    (SH / "en-left.txt").write_text("\n".join(left), encoding="utf-8")
    ok("영어 화면에 한글이 남지 않음", not left, f"{len(left)}개 " + " / ".join(left[:6]))
    print("== 14. 이름에 숨긴 스크립트")
    P = '"><img src=x onerror=window.__x=1><svg/onload=window.__x=1>'
    Q = "x' onmouseover='window.__x=1"
    await pg.evaluate("()=>localStorage.setItem('fabricops.lang','ko')")
    for i, n in (("a", P), ("b", Q)):
        await pg.evaluate("""([i,n])=>api('topologies/'+i).catch(()=>0).then(()=>{const t=clone(S.topos.find(x=>x.id===i));t.name=n;t.customer=n;for(const d of t.nodes){d.name=n+d.id;d.vendor=n;d.model=n;d.os='IOS';d.site=n}return api('topologies/'+i,{method:'PUT',body:JSON.stringify(t)})})""", [i, n])
    await pg.evaluate("""async n=>{await post('field/snaps/a',{title:n,nodes:['sw0']});await post('x/chg',{title:n,desc:n,tid:'a',nodes:['sw0'],cmds:'no vlan 5 '+n});await post('x/note',{title:n,body:n});await post('x/cal',{title:n,start:'2026-12-27T00:00:00Z',end:'2026-12-27T01:00:00Z'});
      await put('creds/a',{username:n,password:'x'}).catch(()=>0)}""", P)
    await pg.reload()
    await until(pg, "S.topos.length>0")
    inj = []
    chk = "()=>[!!window.__x,document.querySelectorAll('img[src=\"x\"],[onmouseover],svg[onload]').length]"
    for v in await pg.evaluate("Object.keys(VIEWS)"):
        await pg.evaluate("v=>go(v)", v)
        await pg.wait_for_timeout(500)
        if v == "field":
            for k in ("diag", "find", "snap", "serial", "files", "creds"):
                await pg.evaluate("k=>fieldTab(k)", k)
                await pg.wait_for_timeout(600)
                inj += [(v, k, r) for r in [await pg.evaluate(chk)] if any(r)]
            for j in ("snapDlg()", "credDlg('')", "credDlg('sw0')", "siteDlg()", "filesOnDlg('scp')", "fpDlg(S.topos[0].name,'SHA256:'+S.topos[0].name,()=>{})"):
                await pg.evaluate("()=>{const f=[()=>snapDlg(),()=>credDlg(''),()=>credDlg('sw0'),()=>siteDlg(),()=>filesOnDlg('scp'),()=>fpDlg(S.topos[0].name,'SHA256:'+S.topos[0].name,()=>{})][%d];return api('field/snaps/a').then(x=>{FT.snaps=x;return api('creds/a')}).then(x=>{FT.creds=x;f()})}" % ("snapDlg()", "credDlg('')", "credDlg('sw0')", "siteDlg()", "filesOnDlg('scp')", "fpDlg(S.topos[0].name,'SHA256:'+S.topos[0].name,()=>{})").index(j))
                await pg.wait_for_timeout(400)
                inj += [(j, r) for r in [await pg.evaluate(chk)] if any(r)]
            await pg.evaluate("()=>closeDialog()")
        inj += [(v, r) for r in [await pg.evaluate(chk)] if any(r)]
    await pg.evaluate("()=>X.list('chg').then(L=>{CHG.items=L;return chgOpen(L.at(-1).id)})")
    await pg.wait_for_timeout(500)
    inj += [("chg", r) for r in [await pg.evaluate(chk)] if any(r)]
    ok("모든 화면에서 글자로만 보이고 실행되지 않음", not inj, inj)
    await cx.close()


if __name__ == "__main__":
    asyncio.run(main())
