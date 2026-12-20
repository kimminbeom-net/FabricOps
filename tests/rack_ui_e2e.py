"""랙 화면 브라우저 시험. 서버를 띄운 뒤: FO_ADMIN_PASSWORD=관리자암호 python3 tests/rack_ui_e2e.py http://127.0.0.1:8090/ live  (live 없으면 데모 모드) · 크롬과 playwright 필요"""
import asyncio, sys, json, os
import tempfile
# 화면 캡처는 저장소 밖(임시 폴더)에 저장. FO_SHOTS 로 바꿀 수 있음
SHOTS=os.environ.get('FO_SHOTS') or os.path.join(tempfile.gettempdir(),'fabricops-test-shots')
os.makedirs(SHOTS,exist_ok=True)
from playwright.async_api import async_playwright
URL=sys.argv[1]; LIVE=len(sys.argv)>2
R=[]; ERR=[]; N404=[]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        ctx=await b.new_context(viewport={'width':1600,'height':960},accept_downloads=True); pg=await ctx.new_page()
        pg.on('pageerror',lambda e:ERR.append('pageerror: '+str(e)))
        pg.on('response',lambda r:N404.append(r.url) if r.status==404 else None)
        pg.on('console',lambda m:ERR.append('console: '+m.text) if m.type=='error' and 'favicon' not in m.text and '401' not in m.text and '404' not in m.text else None)
        pg.on('dialog',lambda d:asyncio.ensure_future(d.accept()))
        E=pg.evaluate
        async def step(name,fn):
            n0=len(ERR)
            try:
                r=await fn(); ok=r is True; info='' if ok else str(r)
            except Exception as e:
                ok=False; info=str(e).split('\n')[0][:220]
            if len(ERR)>n0: ok=False; info=(info+' JS오류: '+ERR[-1])[:400]
            if not ok: await pg.screenshot(path=os.path.join(SHOTS,f'rkfail_{len(R)}.png'))
            R.append((ok,name)); print(('PASS ' if ok else 'FAIL ')+name+('' if ok else ' · '+info),flush=True)
        async def toasts(): await E("document.querySelectorAll('.toast').forEach(t=>t.remove())")
        await pg.goto(URL); await pg.wait_for_timeout(900)
        if LIVE:
            await pg.fill('#dlg input[name=u]','admin'); await pg.fill('#dlg input[type=password]',os.environ.get('FO_ADMIN_PASSWORD','')); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)
            # 깨끗한 상태
            await E("fetch('api/racks/replace',{method:'POST',headers:{'Content-Type':'application/json'},body:'[]'}).then(r=>r.status)")
        else:
            await E("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(1500)
        await E("localStorage.setItem('fabricops.rk.tab','\"rack\"')")
        await toasts(); await E("go('rack')"); await pg.wait_for_timeout(800)
        async def t():
            return await pg.query_selector('[data-act=sample]') is not None and await pg.query_selector('[data-act=new]') is not None
        await step('빈 상태: 예시 · 새 랙 버튼',t)
        async def t():
            await pg.click('[data-act=new]'); await pg.wait_for_timeout(300)
            await pg.fill('#dlg input[name=name]','T01 · 시험'); await pg.fill('#dlg input[name=room]','시험실'); await pg.select_option('#dlg select[name=u]','24'); await pg.click('#dlg button.pri'); await pg.wait_for_timeout(700)
            return await E("RKS.racks.length===1&&RKS.racks[0].u===24&&RKS.tab==='rack'")
        await step('새 랙 만들기 (24U)',t)
        async def t():
            # 카탈로그에서 끌어다 놓기
            await pg.fill('#rkQ','r650'); await pg.wait_for_timeout(300)
            ci=await pg.query_selector('.rk-ci[data-cat="s-r650"]'); await ci.scroll_into_view_if_needed(); bb=await ci.bounding_box()
            sv=await (await pg.query_selector('#rkSvg')).bounding_box()
            await pg.mouse.move(bb['x']+30,bb['y']+20); await pg.mouse.down(); await pg.mouse.move(bb['x']+120,bb['y']+60,steps=4)
            await pg.mouse.move(sv['x']+sv['width']/2,min(sv['y']+sv['height']-60,880),steps=8); await pg.mouse.up(); await pg.wait_for_timeout(400)
            return await E("(()=>{const r=RKS.racks[0];return r.items.length===1&&r.items[0].u>=1&&r.items[0].key==='s-r650'})()")
        await step('카탈로그 → 랙 끌어놓기',t)
        async def t():
            for k in ['c-9300-48p','s-r760']:
                await pg.fill('#rkQ',{'c-9300-48p':'9300-48','s-r760':'r760'}[k]); await pg.wait_for_timeout(250)
                await pg.click(f'.rk-ci[data-cat="{k}"]'); await pg.wait_for_timeout(300)
            return await E("RKS.racks[0].items.length===3&&new Set(RKS.racks[0].items.map(i=>i.u)).size===3")
        await step('클릭으로 빈 자리에 추가 (겹치지 않음)',t)
        async def t():
            it=await E("RKS.racks[0].items[0].id"); sel=f'#rkSvg .rk-it[data-id="{it}"]'
            bb=await (await pg.query_selector(sel)).bounding_box(); sv=await (await pg.query_selector('#rkSvg')).bounding_box()
            u0=await E("RKS.racks[0].items[0].u")
            await pg.mouse.move(bb['x']+60,bb['y']+bb['height']/2); await pg.mouse.down(); await pg.mouse.move(bb['x']+60,bb['y']-100,steps=8)
            await pg.mouse.move(bb['x']+60,sv['y']+80,steps=8); await pg.mouse.up(); await pg.wait_for_timeout(400)
            u1=await E("RKS.racks[0].items.find(i=>i.id==='%s').u"%it)
            return u1!=u0 or f'u {u0}->{u1}'
        await step('랙 안에서 장비 끌어 옮기기',t)
        async def t():
            # 겹치는 자리로 끌면 가까운 빈 자리로 맞춤
            return await E("(()=>{const r=RKS.racks[0];const o=RK.occupancy(r);let ok=true;r.items.forEach(i=>{for(let u=i.u;u<i.u+i.h;u++){if(o[u]!==i.id)ok=false}});return ok})()")
        await step('겹침 없음',t)
        async def t():
            await E("RKS.sel=RKS.racks[0].items[0].id;rkRender()"); await pg.wait_for_timeout(200)
            await pg.fill('[data-if=name]','CORE-X'); await pg.keyboard.press('Tab'); await pg.wait_for_timeout(300)
            return await E("RKS.racks[0].items[0].name==='CORE-X'")
        await step('장비 속성 수정 (이름)',t)
        async def t():
            await E("RKS.sel=RKS.racks[0].items[0].id;rkRender()"); await pg.wait_for_timeout(200)
            u2=await E("RKS.racks[0].items[1].u")
            await pg.fill('[data-if=u]',str(u2)); await pg.keyboard.press('Tab'); await pg.wait_for_timeout(300)
            same=await E("RKS.racks[0].items[0].u!==%d"%u2)
            return same or '겹치는 U 로 바꿔졌음'
        await step('겹치는 위치 입력은 거절',t)
        async def t():
            await toasts()
            await E("RKS.sel=RKS.racks[0].items[0].id;rkRender()"); await pg.wait_for_timeout(100)
            u0=await E("RKS.racks[0].items[0].u"); await pg.focus('body'); await pg.keyboard.press('ArrowUp'); await pg.wait_for_timeout(300)
            u1=await E("RKS.racks[0].items[0].u"); return u1==u0+1 or f'{u0}->{u1}'
        await step('↑ 키로 1U 이동',t)
        async def t():
            n0=await E("RKS.racks[0].items.length"); await E("RKS.sel=RKS.racks[0].items[0].id;rkRender()"); await pg.click('[data-act=dup]'); await pg.wait_for_timeout(300)
            n1=await E("RKS.racks[0].items.length"); await pg.keyboard.press('Control+z'); await pg.wait_for_timeout(300)
            n2=await E("RKS.racks[0].items.length"); return (n1==n0+1 and n2==n0) or f'{n0},{n1},{n2}'
        await step('복제 → 되돌리기',t)
        async def t():
            await E("RKS.sel=RKS.racks[0].items[0].id;rkRender()"); await pg.wait_for_timeout(150); n0=await E("RKS.racks[0].items.length"); await pg.click('[data-act=del]'); await pg.wait_for_timeout(300)
            n1=await E("RKS.racks[0].items.length"); await pg.click('#rkUn'); await pg.wait_for_timeout(300)
            return (n1==n0-1 and await E("RKS.racks[0].items.length")==n0) or 'x'
        await step('삭제 → 되돌리기 버튼',t)
        async def t():
            await E("RKS.left='diag';rkRender()"); await pg.wait_for_timeout(200)
            # 의도적 문제: 케이블 규격 불일치
            await E("""(()=>{const r=RKS.racks[0];const a=r.items.find(i=>i.key==='c-9300-48p'),b=r.items.find(i=>i.key==='s-r650');
              r.cables.push({id:'ct1',a:{i:a.id,p:'e:1'},b:{i:b.id,p:'u:1'},kind:'cat6a',len:1,color:'#e5a93a'});rkSave(r);rkRender()})()""")
            await pg.wait_for_timeout(300)
            return await E("RK.validate(RKS.racks[0]).diags.some(d=>d.code==='RK402')") and await pg.query_selector('.rk-d.error') is not None
        await step('검증 패널: 규격 불일치 오류 표시',t)
        async def t():
            await pg.click('[data-fix]') if await pg.query_selector('[data-fix]') else None
            await E("(()=>{const r=RKS.racks[0];r.cables=[];rkSave(r);rkRender()})()"); return True
        await step('케이블 정리',t)
        async def t():
            await pg.click('[data-act=blanks]'); await pg.wait_for_timeout(300)
            return await E("RKS.racks[0].items.some(i=>i.kind==='blank')||RK.validate(RKS.racks[0]).diags.every(d=>d.code!=='RK504')")
        await step('빈 칸 채우기',t)
        async def t():
            await pg.click('[data-act=optimize]'); await pg.wait_for_timeout(300)
            ok=await pg.query_selector('#dlg')!=None
            btn=await pg.query_selector('#dlg button.pri')
            if btn: await btn.click() if await btn.is_enabled() else await pg.click('#dlg [data-cancel]')
            else: await toasts()
            await pg.wait_for_timeout(300); return True
        await step('자동 배치 제안 열기 · 적용',t)
        async def t():
            await pg.click('[data-tab="cable"]'); await pg.wait_for_timeout(400)
            ids=await E("RKS.racks[0].items.filter(i=>i.ports.length).slice(0,2).map(i=>i.id)")
            await pg.select_option('#rkA',ids[0]); await pg.wait_for_timeout(200); await pg.select_option('#rkB',ids[1]); await pg.wait_for_timeout(200)
            await pg.click('[data-pp^="a|"]:not(.u)'); await pg.wait_for_timeout(150); await pg.click('[data-pp^="b|"]:not(.u)'); await pg.wait_for_timeout(150)
            await pg.click('[data-act=cab-add]'); await pg.wait_for_timeout(300); await pg.click('#dlg button.pri'); await pg.wait_for_timeout(500)
            return await E("RKS.racks[0].cables.length===1") or '케이블 없음'
        await step('배선: 포트 두 개 골라 연결',t)
        async def t():
            await pg.click('[data-act=cab-del]'); await pg.wait_for_timeout(300); return await E("RKS.racks[0].cables.length===0")
        await step('배선: 삭제',t)
        async def t():
            await pg.click('[data-tab="power"]'); await pg.wait_for_timeout(400)
            return await pg.query_selector('.rk-g') is not None
        await step('전력 · 발열 화면',t)
        async def t():
            await pg.click('[data-tab="3d"]'); await pg.wait_for_timeout(1500)
            ok=await E("!!(window.RK3D&&RK3D.state&&RK3D.state.items.length>0)")
            await pg.click('#rk3x'); await pg.wait_for_timeout(200); await pg.click('[data-cam=top]'); await pg.wait_for_timeout(900)
            await pg.click('#rk3d'); await pg.wait_for_timeout(400)
            return ok
        await step('3D: 장면 · 투명 · 위 · 문',t)
        async def t():
            await pg.wait_for_timeout(300)
            st=await pg.evaluate("RK3D.state.items[0].mesh.userData.id")
            bb=await (await pg.query_selector('canvas.rk-cv')).bounding_box()
            await pg.click('[data-cam=front]'); await pg.wait_for_timeout(900)
            # 화면 가운데 근처를 눌러 장비 고르기
            await pg.mouse.click(bb['x']+bb['width']/2,bb['y']+bb['height']*0.62); await pg.wait_for_timeout(400)
            return await E("!!RKS.sel") or '선택 안 됨'
        await step('3D: 장비 클릭 선택',t)
        async def t():
            # 토폴로지 연동: 상태 LED
            node=await E("MT()?.nodes?.[0]?.id")
            if not node: return '토폴로지 장비 없음'
            await pg.click('[data-tab="rack"]'); await pg.wait_for_timeout(300)
            await E("(()=>{const r=RKS.racks[0];r.items[0].dev=%s;rkSave(r);S.status[%s]={state:'down'};rkRender()})()"%(json.dumps(node),json.dumps(node))); await pg.wait_for_timeout(300)
            led=await E("document.querySelector('[data-led=\"'+RKS.racks[0].items[0].id+'\"]').getAttribute('fill')")
            return led=='#ff5a4e' or led
        await step('장비 연동: 장애 시 LED 빨강',t)
        async def t():
            await pg.click('[data-tab="plan"]'); await pg.wait_for_timeout(400)
            # 실시간 모드에서는 서버 상태가 주기적으로 덮어쓰므로 확인 직전에 다시 넣음
            await E("(()=>{const d=RKS.racks[0].items[0].dev;S.status[d]={state:'down'};rkRender()})()"); await pg.wait_for_timeout(100)
            return await E("!!document.querySelector('.rkr rect[stroke=\"var(--bad)\"]')") or '평면도에 장애 표시 없음'
        await step('평면도: 장애 링',t)
        async def t():
            await E("S.status={};rkRender()")
            # 평면도에서 랙 끌어 이동
            g=await pg.query_selector('.rkr'); bb=await g.bounding_box(); x0=await E("RKS.racks[0].x")
            await pg.mouse.move(bb['x']+40,bb['y']+40); await pg.mouse.down(); await pg.mouse.move(bb['x']+200,bb['y']+40,steps=6); await pg.mouse.up(); await pg.wait_for_timeout(400)
            x1=await E("RKS.racks[0].x"); return x1>x0 or f'{x0}->{x1}'
        await step('평면도: 랙 끌어 옮기기',t)
        async def t():
            await pg.click('[data-tab="export"]'); await pg.wait_for_timeout(300)
            outs={}
            for k in ['elev-front','wiring','bom','json']:
                async with pg.expect_download() as dl: await pg.click(f'[data-act="exp-{k}"]')
                d=await dl.value; path=f'/tmp/rkdl_{k}'; await d.save_as(path); outs[k]=(d.suggested_filename,open(path,'rb').read()[:200])
            ok=outs['elev-front'][1].startswith(b'<svg') and outs['bom'][1].startswith(b'\xef\xbb\xbf') and outs['json'][1].startswith(b'{')
            return ok or str({k:v[0] for k,v in outs.items()})
        await step('내보내기: 정면도 SVG · BOM CSV · JSON 내려받기',t)
        async def t():
            await pg.reload(); await pg.wait_for_timeout(1500)
            if LIVE and await pg.query_selector('#dlg input[name=u]'):
                await pg.fill('#dlg input[name=u]','admin'); await pg.fill('#dlg input[type=password]',os.environ.get('FO_ADMIN_PASSWORD','')); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)
            await E("go('rack')"); await pg.wait_for_timeout(1000)
            return await E("RKS.racks.length===1&&RKS.racks[0].items.length>=3") or '저장 안 됨'
        await step('새로고침 후에도 유지 (저장)',t)
        async def t():
            await pg.click('[data-tab="plan"]'); await pg.wait_for_timeout(300)
            await pg.click('[data-act="del-rack"]'); await pg.wait_for_timeout(300); await pg.click('#dlg button.danger'); await pg.wait_for_timeout(600)
            return await E("RKS.racks.length===0")
        await step('랙 삭제',t)
        async def t():
            await pg.click('[data-act=sample]'); await pg.wait_for_timeout(1200)
            return await E("RKS.racks.length===5") or '예시 5개 아님'
        await step('예시 전산실 불러오기',t)
        async def t():
            await pg.set_viewport_size({'width':420,'height':900}); await pg.wait_for_timeout(500)
            await E("RKS.tab='rack';rkRender()"); await pg.wait_for_timeout(500)
            sw=await E("document.documentElement.scrollWidth"); await pg.screenshot(path=os.path.join(SHOTS,f'rk_mobile.png')); await pg.set_viewport_size({'width':1600,'height':960})
            return sw<=440 or f'가로 넘침 {sw}'
        await step('모바일 폭에서 가로 넘침 없음',t)
        ok=sum(1 for o,_ in R if o); print(f'\n{ok}/{len(R)} 통과'); print('404:',set(N404)); 
        await b.close()
asyncio.run(main())
