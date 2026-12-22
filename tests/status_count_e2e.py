"""상태별 대수가 화면마다 같은지 시험 (정상 · 장애 · 점검 · 연결 안 됨). 연결 안 됨을 정상으로 세던 오류의 재발 방지.
서버를 띄운 뒤: FO_ADMIN_PASSWORD=암호 python3 tests/status_count_e2e.py http://127.0.0.1:8090/"""
import asyncio
import os
import re
import sys
import tempfile

from playwright.async_api import async_playwright

SH = os.environ.get("FO_SHOTS") or os.path.join(tempfile.gettempdir(), "fabricops-test-shots")
os.makedirs(SH, exist_ok=True)
SET = """([up,down,mt])=>{const ms=mNodes();S.status={};S.maint={};ms.forEach((n,i)=>{S.status[n.id]={state:i<up?'up':i<up+down?'down':'unknown',problems:[]}});
 ms.slice(up+down,up+down+mt).forEach(n=>S.maint[n.id]={until:Date.now()+9e5});return ms.length}"""
bad = 0


def check(name, cond, info=""):
    global bad
    bad += not cond
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  → {info}"))


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("FO_CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
        pg = await b.new_page(viewport={"width": 1500, "height": 1100})
        await pg.goto(sys.argv[1])
        await pg.fill("#dlg input[name=u]", "admin")
        await pg.fill("#dlg input[type=password]", os.environ.get("FO_ADMIN_PASSWORD", ""))
        await pg.keyboard.press("Enter")
        await pg.wait_for_selector("#asstB:visible")
        await pg.wait_for_timeout(800)
        await pg.evaluate("clearInterval(pollT);if(evWS){evWS.onmessage=null;evWS.onclose=null;evWS.close()}")
        num = lambda t, w: sum(int(x) for x in re.findall(w + r" ?(\d+)", t))
        for up, down, mt in ((0, 0, 0), (3, 0, 0), (40, 5, 2)):
            tot = await pg.evaluate(SET, [up, down, mt])
            unk = tot - up - down - mt
            tag = f"정상 {up} 장애 {down} 점검 {mt} 연결 안 됨 {unk}"
            await pg.evaluate("go('inventory')")
            await pg.evaluate("renderInventory()")
            t = await pg.inner_text(".vcards")
            got = tuple(num(t, w) for w in ("정상", "장애", "점검", "연결 안 됨"))
            check("장비 화면 벤더 카드 · " + tag, got == (up, down, mt, unk), got)
            if up == 3:
                await pg.screenshot(path=f"{SH}/count_inventory.png")
            await pg.evaluate("go('dashboard')")
            await pg.evaluate("renderDashboard()")
            z = await pg.evaluate("[...document.querySelectorAll('#v-dashboard .srow .mono')].map(e=>e.textContent.split('/').map(Number))")
            check("대시보드 구역별 상태 · " + tag, (sum(x[0] for x in z), sum(x[1] for x in z)) == (up, tot), z)
            tips = " ".join(await pg.evaluate("[...document.querySelectorAll('#v-dashboard .vrow')].map(e=>e.title)"))
            check("대시보드 벤더별 장비 · " + tag, (num(tips, "정상"), num(tips, "연결 안 됨")) == (up, unk), tips)
            head = await pg.inner_text("#v-dashboard")
            check("연결 안 된 장비가 있으면 '모두 정상'이라고 하지 않음 · " + tag, "모두 정상" not in head, head[:200])
            await pg.evaluate("go('map')")
            await pg.wait_for_timeout(400)
            await pg.evaluate("clearSel();renderSide()")
            m = await pg.evaluate("[...document.querySelectorAll('#side2 .srow')].map(e=>[+e.querySelector('.mono').textContent.split('/')[0],[...e.querySelector('.dot').classList].slice(1).join()])")
            check("지도 구역 상태: 정상 합이 전체 정상보다 많지 않고, 응답 없는 구역은 초록이 아님 · " + tag, sum(x[0] for x in m) <= up and all(x[1] for x in m if x[0] == 0), m)
        await b.close()
    print("실패", bad)
    sys.exit(1 if bad else 0)

asyncio.run(main())
