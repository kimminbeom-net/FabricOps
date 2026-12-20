"""랙 화면 경계 사례 (빈 랙 · 4U · 60U · 장비보다 작게 · 지워진 랙 등). 사용: FO_ADMIN_PASSWORD=... python3 tests/rack_edge_e2e.py"""
import os
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        pg=await (await b.new_context(viewport={'width':1600,'height':960})).new_page()
        errs=[];pg.on('pageerror',lambda e:errs.append(str(e)[:200]));pg.on('console',lambda m:errs.append('C:'+m.text[:160]) if m.type=='error' and '404' not in m.text and '401' not in m.text else None)
        pg.on('dialog',lambda d:asyncio.ensure_future(d.accept()))
        await pg.goto(os.environ.get('FO_URL','http://127.0.0.1:8090/'));await pg.wait_for_timeout(900)
        await pg.fill('#dlg input[name=u]','admin');await pg.fill('#dlg input[type=password]',os.environ.get('FO_ADMIN_PASSWORD',''));await pg.keyboard.press('Enter');await pg.wait_for_timeout(2500)
        await pg.evaluate("go('rack')");await pg.wait_for_timeout(900)
        await pg.evaluate("(async()=>{const o=await (await fetch('api/racks/replace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(RK.sample())})).json();RKS.racks=o;RKS.cur=o[0].id;rkRender()})()");await pg.wait_for_timeout(1200)
        ids=await pg.evaluate("RKS.racks.map(r=>r.id)")
        for rid in ids:
            for t in ['plan','rack','3d','power','cable','export']:
                n=len(errs);await pg.evaluate(f"RKS.cur='{rid}';RKS.tab='{t}';RKS.sel=null;rkRender()");await pg.wait_for_timeout(900 if t=='3d' else 200)
                if len(errs)>n:print('오류',rid,t,errs[n:])
                if t=='rack':
                    for f in ['rear','front']:await pg.evaluate(f"RKS.face='{f}';rkRender()");await pg.wait_for_timeout(100)
        print('예시 5개 × 6탭 완료')
        cases={
         '빈 랙 3D':"(()=>{const r=RK.newRack({name:'E'});r.id='e1';RKS.racks.push(r);RKS.cur='e1';RKS.tab='3d';rkRender()})()",
         '4U 랙':"(()=>{const r=rkR();r.u=4;rkSave(r);RKS.tab='rack';rkRender();RKS.tab='3d';rkRender()})()",
         '60U 랙':"(()=>{const r=rkR();r.u=60;rkSave(r);RKS.tab='rack';rkRender();RKS.tab='3d';rkRender()})()",
         '장비보다 작게 줄이기':"(()=>{RKS.cur=RKS.racks[0].id;const r=rkR();r.u=6;rkSave(r);RKS.tab='rack';rkRender();RKS.tab='3d';rkRender();RKS.tab='power';rkRender();return RK.validate(r).diags.filter(d=>d.code.startsWith('RK10')).length})()",
         '선택한 장비가 사라짐':"(()=>{const r=rkR();RKS.sel='nope';RKS.tab='rack';rkRender();RKS.tab='3d';rkRender()})()",
         '미배치 장비':"(()=>{const r=rkR();r.items[0].u=null;rkSave(r);RKS.tab='rack';rkRender();RKS.tab='3d';rkRender();RKS.tab='cable';rkRender()})()",
         '없는 장비를 가리키는 케이블':"(()=>{const r=rkR();r.cables.push({id:'zz',a:{i:'none',p:'e:1'},b:{i:r.items[1].id,p:'e:1'},kind:'dac',len:1});RKS.tab='rack';RKS.cab=true;rkRender();RKS.tab='3d';rkRender();RKS.tab='cable';rkRender();RKS.tab='export';rkRender()})()",
         '현재 랙 삭제':"(async()=>{const id=RKS.cur;await fetch('api/racks/'+id,{method:'DELETE'});RKS.racks=RKS.racks.filter(r=>r.id!==id);RKS.tab='rack';rkRender();RKS.tab='plan';rkRender();return RKS.cur})()",
         '모든 랙 삭제 후':"(async()=>{await fetch('api/racks/replace',{method:'POST',headers:{'Content-Type':'application/json'},body:'[]'});RKS.racks=[];for(const t of ['plan','rack','3d','power','cable','export']){RKS.tab=t;rkRender()}})()",
        }
        for k,js in cases.items():
            n=len(errs)
            try:r=await pg.evaluate(js);await pg.wait_for_timeout(700)
            except Exception as e:r='예외 '+str(e)[:160]
            print(k,'→',r,'오류' if len(errs)>n else '',errs[n:][:2])
        print('총 오류',len(errs));await b.close()
asyncio.run(main())
