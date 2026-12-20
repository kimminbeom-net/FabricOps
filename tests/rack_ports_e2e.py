"""포트 연결 끊기 · 포트 묶음 편집 브라우저 시험. 사용: FO_ADMIN_PASSWORD=... python3 tests/rack_ports_e2e.py"""
import os
import tempfile
# 화면 캡처는 저장소 밖(임시 폴더)에 저장. FO_SHOTS 로 바꿀 수 있음
SHOTS=os.environ.get('FO_SHOTS') or os.path.join(tempfile.gettempdir(),'fabricops-test-shots')
os.makedirs(SHOTS,exist_ok=True)
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await (await b.new_context(viewport={'width':1600,'height':960})).new_page()
        errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(os.environ.get('FO_URL','http://127.0.0.1:8090/'));await pg.wait_for_timeout(900)
        await pg.fill('#dlg input[name=u]','admin');await pg.fill('#dlg input[type=password]',os.environ.get('FO_ADMIN_PASSWORD',''));await pg.keyboard.press('Enter');await pg.wait_for_timeout(2500)
        await pg.evaluate("go('rack')");await pg.wait_for_timeout(900)
        await pg.evaluate("(async()=>{const o=await (await fetch('api/racks/replace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(RK.sample())})).json();RKS.racks=o;RKS.cur=o[0].id;RKS.tab='rack';RKS.zoom=40;rkRender()})()");await pg.wait_for_timeout(1200)
        n=lambda:pg.evaluate("rkR().cables.length")
        n0=await n()
        if not await pg.query_selector('.rk-port.used'):
            await pg.evaluate("RKS.face='rear';rkRender()");await pg.wait_for_timeout(400)
        pt=await pg.query_selector('.rk-port.used');await pt.scroll_into_view_if_needed();await pt.click();await pg.wait_for_timeout(300)
        menu=await pg.evaluate("[...document.querySelectorAll('#menu button,#menu .mh')].map(x=>x.textContent)")
        print('메뉴',menu)
        await pg.click("#menu button:has-text('연결 끊기')");await pg.wait_for_timeout(700);print('끊기',n0,'->',await n())
        await pg.keyboard.press('Control+z');await pg.wait_for_timeout(500);print('되돌리기',await n())
        pt=await pg.query_selector('.rk-port.used');await pt.click(button='right');await pg.wait_for_timeout(300);print('오른쪽 클릭 메뉴',await pg.evaluate("!document.querySelector('#menu').hidden"))
        await pg.keyboard.press('Escape');await pg.mouse.click(5,500)
        # 검사기
        await pg.evaluate("(()=>{const r=rkR();const c=r.cables[0];RKS.sel=c.a.i;rkRender()})()");await pg.wait_for_timeout(300)
        rows=await pg.evaluate("[...document.querySelectorAll('.rk-pe .rk-pgr')].map(x=>x.innerText.replace(/\\n/g,' '))");print('검사기',rows[:6])
        k=await n();await pg.click(".rk-pe [data-act=cab-del]");await pg.wait_for_timeout(600);print('검사기 끊기',k,'->',await n())
        it=lambda:pg.evaluate("JSON.stringify(rkR().items.find(i=>i.id===RKS.sel).ports.map(g=>g.kind+'x'+g.n))")
        print('포트 전',await it())
        await pg.fill('#rkPgN','2');await pg.click('[data-act=pg-add]');await pg.wait_for_timeout(500);print('추가',await it())
        await pg.click('[data-act=pg-minus]');await pg.wait_for_timeout(400)
        if await pg.evaluate("!document.querySelector('#ov').hidden"):print('확인창:',await pg.evaluate("document.querySelector('#dlg').innerText.slice(0,80)"));await pg.click('#dlg button.danger')
        await pg.wait_for_timeout(500);print('줄이기',await it())
        last=await pg.query_selector_all('[data-act=pg-del]');await last[-1].click();await pg.wait_for_timeout(500)
        if await pg.evaluate("!document.querySelector('#ov').hidden"):await pg.click('#dlg button.danger')
        await pg.wait_for_timeout(400);print('묶음 삭제',await it())
        print('검증 오류(없는 포트 케이블)',await pg.evaluate("RK.validate(rkR()).diags.filter(d=>d.code==='RK404'||d.code==='RK403').length"))
        await pg.screenshot(path=os.path.join(SHOTS,f'insp.png'),clip={'x':1255,'y':140,'width':345,'height':820})
        print('errs',errs);await b.close()
asyncio.run(main())
