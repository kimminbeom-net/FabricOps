import os
"""랙 데이터 주입 공격: 모든 문자열 칸에 HTML/SVG/CSV 페이로드를 넣고 모든 탭 · 내보내기를 열어 본다 (실시간 · 데모)"""
import asyncio,sys,json
from playwright.async_api import async_playwright
URL=sys.argv[1];LIVE=len(sys.argv)>2
P='"><img src=x onerror=window.__x=1><svg onload=window.__x=1>'
Q="x' onmouseover='window.__x=1"
RACK={"id":"xss1","name":P,"room":P,"u":20,"x":0,"y":0,"note":P,
 "feeds":[{"id":"A","name":P,"cap":3000,"volt":230},{"id":"B","name":P,"cap":3000,"volt":230}],
 "items":[{"id":"i1","key":"c-9200-24t","name":P,"vendor":P,"model":P,"kind":'switch" onmouseover="window.__x=1',"u":5,"h":1,"w":100,"kg":5,"depth":300,
   "air":Q,"psu":Q,"face":"front","side":Q,"color":'#"/><x',"dev":P,"note":P,"ports":[{"id":"e","kind":'rj45"x=',"n":4,"g":1}]},
  {"id":"i2","name":"=HYPERLINK(\"http://evil\")","vendor":"+cmd","model":"@SUM(1)","kind":"server","u":7,"h":2,"w":300,"kg":20,"depth":700,"ports":[{"id":"e","kind":"rj45","n":2,"g":1}]}],
 "cables":[{"id":"c1","a":{"i":"i1","p":"e:1"},"b":{"i":"i2","p":"e:1"},"kind":'dac"x',"len":1,"color":'#"/><x',"vlan":P,"label":P}]}
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        ctx=await b.new_context(viewport={'width':1600,'height':960},accept_downloads=True);pg=await ctx.new_page()
        errs=[];csp=[]
        pg.on('pageerror',lambda e:errs.append(str(e)[:160]))
        pg.on('console',lambda m:csp.append(m.text[:120]) if 'Content Security Policy' in m.text else None)
        pg.on('dialog',lambda d:asyncio.ensure_future(d.dismiss()))
        await pg.goto(URL);await pg.wait_for_timeout(900)
        if LIVE:
            await pg.fill('#dlg input[name=u]','admin');await pg.fill('#dlg input[type=password]',os.environ.get('FO_ADMIN_PASSWORD',''));await pg.keyboard.press('Enter');await pg.wait_for_timeout(2500)
            st=await pg.evaluate("(async r=>{await fetch('api/racks/xss1',{method:'DELETE'});const x=await fetch('api/racks/xss1',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(r)});return [x.status,await x.text()]})(%s)"%json.dumps(RACK))
            print('서버 저장',st[0],st[1][:300])
            await pg.reload();await pg.wait_for_timeout(2500)
        else:
            await pg.evaluate("localStorage.clear()");await pg.reload();await pg.wait_for_timeout(1500)
            # 데모: 내보낸 JSON 을 가져오기 하는 공격 (가져오기 대화상자 경로를 그대로 탐)
            await pg.evaluate("go('rack')");await pg.wait_for_timeout(800)
            r=await pg.evaluate("typeof rkImportData==='function'")
            await pg.evaluate("(r=>{localStorage.setItem('fabricops.racks.v1',JSON.stringify([r]))})(%s)"%json.dumps(RACK))
            await pg.reload();await pg.wait_for_timeout(1500)
        await pg.evaluate("go('rack')");await pg.wait_for_timeout(1000)
        if not LIVE:
            await pg.evaluate("rkImportDlg()");await pg.wait_for_timeout(200)
            r2=dict(RACK);r2['id']='xss2'
            await pg.fill('#dlg textarea[name=j]',json.dumps(r2));await pg.click('#dlg button.pri');await pg.wait_for_timeout(500)
            print('가져오기 후 xss2 kind:',await pg.evaluate("RKS.racks.find(r=>r.id==='xss2')?.items[0]?.kind"),'cable color:',await pg.evaluate("JSON.stringify(RKS.racks.find(r=>r.id==='xss2')?.cables[0]?.color)"))
        await pg.evaluate("RKS.cur='xss1';rkRender()")
        found=[]
        async def check(tag):
            n=await pg.evaluate("""(()=>{const bad=[...document.querySelectorAll('img[src="x"],#v-rack svg svg[onload],[onerror],[onload],[onmouseover],x')].filter(e=>e.closest('#v-rack,#dlg,body'));return [bad.length,window.__x||0,bad.slice(0,3).map(e=>e.outerHTML.slice(0,90))]})()""")
            if n[0] or n[1]:found.append((tag,n))
        for t in ['plan','rack','3d','power','cable','export']:
            await pg.evaluate(f"RKS.tab='{t}';RKS.sel='i1';rkRender()");await pg.wait_for_timeout(1200 if t=='3d' else 400)
            # 마우스를 장비 위에 올려 onmouseover 시도
            el=await pg.query_selector('.rk-it,.rkr');
            if el:
                try:await el.hover(timeout=1500)
                except Exception:pass
            await check(t)
        await pg.evaluate("RKS.tab='rack';RKS.face='rear';rkRender()");await pg.wait_for_timeout(300);await check('rack-rear')
        # 내보내기 파일 검사
        await pg.evaluate("RKS.tab='export';rkRender()");await pg.wait_for_timeout(300)
        outs={}
        for k in ['elev-front','elev-rear','wiring','bom','bom-all','labels','report','json']:
            sel=f'[data-act="exp-{k}"]'
            if not await pg.query_selector(sel):outs[k]='(버튼 없음)';continue
            try:
                async with pg.expect_download(timeout=4000) as dl:await pg.click(sel)
                d=await dl.value;path=f'/tmp/xdl_{k}';await d.save_as(path);outs[k]=open(path,'rb').read().decode('utf8','replace')
            except Exception as e:
                # 인쇄용 새 창
                pages=ctx.pages
                if len(pages)>1:
                    np_=pages[-1];await np_.wait_for_timeout(500);outs[k]=await np_.content();await np_.close()
                else:outs[k]='(내려받기 없음: '+str(e)[:60]+')'
        bad=lambda s:any(z in s for z in ['<img src=x','onerror=','onload=window','onmouseover=window','<x'])
        for k,v in outs.items():
            flag=bad(v)
            csv_bad=k.startswith('bom') and any(l.split(',')[i].lstrip('"').startswith(('=','+','@','-')) for l in v.splitlines()[1:] for i in range(min(4,len(l.split(',')))) if l)
            print(f' 내보내기 {k}: {"주입됨" if flag else "안전"}{" · CSV 수식 주입" if csv_bad else ""}')
        print('화면 주입:',found or '없음');print('CSP 차단 로그:',len(csp));print('JS 오류:',errs[:5])
        await b.close()
asyncio.run(main())
