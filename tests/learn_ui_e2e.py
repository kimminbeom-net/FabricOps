"""모르는 말 풀이, 더 쉽게, 질문함 화면 시험. 실행: python tests/run_e2e.py learn_ui   (모델 없이 지식 카드만 켠 상태)"""
import asyncio
import os
import sys
import tempfile

from playwright.async_api import async_playwright

SH = os.environ.get("FO_SHOTS") or os.path.join(tempfile.gettempdir(), "fabricops-test-shots")
os.makedirs(SH, exist_ok=True)
URL = sys.argv[1]
R, ERR = [], []


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("FO_CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 1500, "height": 950}, permissions=["clipboard-read", "clipboard-write"])
        pg = await ctx.new_page()
        pg.on("pageerror", lambda e: ERR.append(str(e)))
        pg.on("console", lambda m: ERR.append(m.text) if m.type == "error" and not any(x in m.text for x in ("401", "409", "favicon")) else None)

        async def step(name, fn):
            n = len(ERR)
            try:
                await fn()
                ok, info = True, ""
            except Exception as e:
                ok, info = False, " ".join(str(e).split())[:240] or f"{type(e).__name__} {e.__traceback__.tb_next.tb_lineno}번째 줄"
            if len(ERR) > n:
                ok, info = False, info + " JS: " + ERR[-1][:200]
            R.append(ok)
            if not ok:
                await pg.screenshot(path=f"{SH}/learn_fail_{len(R)}.png")
            print(("PASS " if ok else "FAIL ") + name + (" · " + info if info else ""), flush=True)

        shot = lambda n: pg.screenshot(path=f"{SH}/{n}.png")
        await pg.goto(URL)
        await pg.fill("#dlg input[name=u]", "admin")
        await pg.fill("#dlg input[type=password]", os.environ.get("FO_ADMIN_PASSWORD", ""))
        await pg.keyboard.press("Enter")
        await pg.wait_for_selector("#asstB:visible")
        await pg.evaluate("api('assist/config',{method:'PUT',body:JSON.stringify({enabled:true,model:''})})")
        await pg.evaluate("aiToggle(true)")
        await pg.wait_for_function("()=>!!AI.wrx", timeout=20000)

        async def ask(q):
            n = await pg.locator("#aiB .ai-a").count()
            await pg.fill("#aiQ", q)
            await pg.keyboard.press("Enter")
            await pg.wait_for_function(f"()=>document.querySelectorAll('#aiB .ai-a').length>{n}&&!AI.busy", timeout=20000)
            return await pg.locator("#aiB .ai-a").last.inner_text()

        last = lambda s: pg.locator("#aiB .ai-a").last.locator(s)

        async def words():
            t = await ask("VXLAN이 뭐야")
            assert "UDP" in t, t[:200]
            n = await last(".ai-w1").count()
            assert 5 <= n <= 24, n
            W = await last(".ai-w1").all_inner_texts()
            assert len(set(x.lower() for x in W)) == len(W), W
            assert await pg.locator("#aiB code .ai-w1, #aiB pre .ai-w1, #aiB button .ai-w1").count() == 0
            await last(".ai-w1").nth(2).click()
            await pg.wait_for_selector(".ai-pop")
            assert len(await pg.locator(".ai-pop p").first.inner_text()) > 15
            x = await pg.evaluate("(()=>{const a=document.querySelector('.ai-pop').getBoundingClientRect(),b=document.querySelector('#aiB').getBoundingClientRect();return a.left>=b.left&&a.right<=b.right+1})()")
            assert x
            await shot("learn_word")
            await pg.click(".ai-pop [data-popx]")
            assert await pg.locator(".ai-pop").count() == 0
        await step("답에 나온 용어에 밑줄, 누르면 그 자리에서 뜻", words)

        async def easy():
            await last("[data-ailn=easy]").click()
            await pg.wait_for_function("()=>!AI.busy&&/쉬운 설명/.test(AI.msgs.at(-1).content)", timeout=20000)
            assert "떨어진 건물" in await last("p").first.inner_text()
            await shot("learn_easy")
            await last("[data-ailn=pre]").click()
            await pg.wait_for_function("()=>!AI.busy&&/먼저 알 것/.test(AI.msgs.at(-1).content)", timeout=20000)
            t = await last("ol").inner_text()
            assert t.index("VLAN") < t.index("라우팅") < t.rindex("VXLAN"), t[:300]
            await shot("learn_pre")
        await step("더 쉽게 → 먼저 알아야 할 것 (쉬운 것부터)", easy)

        async def terms():
            await ask("파일 복사(TFTP, FTP, SCP)가 실패함")
            if await last("[data-ailn=words]").count():
                await last("[data-ailn=words]").click()
                await pg.wait_for_function("()=>!AI.busy&&/말 풀이/.test(AI.msgs.at(-1).content)", timeout=20000)
                assert await last("ul li").count() >= 3
            else:
                raise AssertionError("말 풀이 단추 없음")
        await step("장애 카드의 어려운 말 풀이", terms)

        async def box():
            t = await ask("VPN 신청은 누구한테 해?")
            assert "저는 알 수 없습니다" in t and "질문함" in t, t[:300]
            await shot("learn_unknown")
            t = await ask("SkyVault 백업 서버 10.1.2.3 접속 실패")
            assert "SkyVault" in t and "[IP A]" in t and "10.1.2.3" not in t, t[:600]
            await last("[data-aicw]").click()
            c = await pg.evaluate("navigator.clipboard.readText()")
            assert c.startswith("안녕하세요") and "[IP A]" in c, c[:200]
            await shot("learn_letter")
            await last("[data-aibx=del]").click()
            await last("[data-aibx=add]").wait_for()
        await step("모르는 질문: 짐작하지 않고, 보낼 글을 만들고, 질문함에서 뺄 수 있음", box)

        async def answer():
            await pg.evaluate("aiToggle(false);AG.tab='asst';go('agent')")
            await pg.wait_for_selector("#aiBox .ai-bq")
            assert await pg.locator("#aiBox .ai-bq").count() == 1
            await pg.click("#aiBox [data-be]")
            await pg.fill("#aiBox textarea[name=a]", "그룹웨어 신청서의 원격 접속에서 합니다.\n승인은 보안팀입니다.")
            await pg.fill("#aiBox textarea[name=alt]", "재택 접속은 어디에 신청해")
            await shot("learn_box")
            await pg.click("#aiBox form .pri")
            await pg.wait_for_function("()=>document.querySelectorAll('#aiBox .ai-bq').length===0")
            await pg.click("#aiBox [data-bf=done]")
            assert "그룹웨어 신청서" in await pg.locator("#aiBox .qa").inner_text()
            await pg.evaluate("aiToggle(true)")
            for q in ("vpn 신청 누구한테 하지?", "재택 접속 어디에 신청해?"):
                t = await ask(q)
                assert "그룹웨어 신청서" in t, (q, t[:200])
            await shot("learn_known")
        await step("아는 사람이 답하면 다음부터 그 답 (다르게 물어도)", answer)

        async def reload():
            await pg.wait_for_timeout(500)
            await pg.reload()
            await pg.wait_for_selector("#asstB:visible")
            await pg.evaluate("aiToggle(true)")
            await pg.wait_for_function("()=>document.querySelectorAll('#aiB .ai-w1').length>3", timeout=20000)
            assert await pg.locator("#aiB [data-ailn=easy]").count() >= 1
        await step("새로고침해도 밑줄과 단추가 그대로", reload)

        async def small():
            await pg.set_viewport_size({"width": 390, "height": 800})
            await pg.wait_for_timeout(300)
            await last(".ai-w1, p").first.scroll_into_view_if_needed()
            assert await pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
            await shot("learn_mobile")
        await step("휴대폰 폭", small)
        await b.close()
    print(f"{sum(R)}/{len(R)} 통과")
    sys.exit(0 if all(R) else 1)

asyncio.run(main())
