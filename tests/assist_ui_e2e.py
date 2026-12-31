"""사내 AI 화면 시험 (가짜 모델 서버). 서버를 띄운 뒤: FO_ADMIN_PASSWORD=암호 FO_MODEL=http://127.0.0.1:11999 python3 tests/assist_ui_e2e.py http://127.0.0.1:8090/
화면 캡처는 임시 폴더(FO_SHOTS)에 저장"""
import asyncio
import os
import sys
import tempfile

from playwright.async_api import async_playwright

SH = os.environ.get("FO_SHOTS") or os.path.join(tempfile.gettempdir(), "fabricops-test-shots")
os.makedirs(SH, exist_ok=True)
URL, MODEL = sys.argv[1], os.environ.get("FO_MODEL", "http://127.0.0.1:11999")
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
                r = await fn()
                ok, info = r is not False, ""
            except Exception as e:
                ok, info = False, " ".join(str(e).split())[:240] or f"{type(e).__name__} {e.__traceback__.tb_next.tb_lineno}번째 줄"
            if len(ERR) > n:
                ok, info = False, info + " JS: " + ERR[-1][:200]
            R.append(ok)
            if not ok:
                await pg.screenshot(path=f"{SH}/fail_{len(R)}.png")
            print(("PASS " if ok else "FAIL ") + name + (" · " + info if info else ""), flush=True)

        shot = lambda n: pg.screenshot(path=f"{SH}/{n}.png")
        await pg.goto(URL)
        await pg.fill("#dlg input[name=u]", "admin")
        await pg.fill("#dlg input[type=password]", os.environ.get("FO_ADMIN_PASSWORD", ""))
        await pg.keyboard.press("Enter")
        await pg.wait_for_selector("#asstB:visible")

        async def off():
            await pg.keyboard.press("Alt+a")
            await pg.wait_for_selector("#aiP:visible [data-aiset]")
            await pg.click("[data-aiset]")
            await pg.wait_for_selector("#aiM")
        await step("꺼져 있을 때 안내 → 설정으로 이동", off)

        async def conn():
            await pg.fill("#aiU", MODEL)
            await pg.click("#aiTe")
            await pg.wait_for_selector(".ai-ml [data-mdl]")
            await pg.click("[data-mdl='qwen3.5:4b']")
            assert await pg.input_value("#aiMd") == "qwen3.5:4b"
            assert await pg.locator(".ai-ml button:disabled").count() == 2 and await pg.locator(".ai-ml button:enabled").count() == 2
            await pg.check("#aiOn")
            await pg.click("#aiSv")
            await pg.wait_for_selector("#aiM .chip.ok")
            await shot("asst_admin")
        await step("연결 확인 · 외부 모델은 못 고름 · 켜기", conn)

        async def doc():
            await pg.set_input_files("#aiFi", files=[{"name": "회선 <b>안내</b>.txt", "mimeType": "text/plain", "buffer": "대전 지점 주회선 회선번호는 DJ-7788 <img src=x onerror=alert(1)>".encode("cp949")}])
            await pg.wait_for_selector("[data-ddel]")
            await pg.fill("#aiSq", "대전 지점 주회선 회선번호")
            await pg.click("#aiSr button")
            await pg.wait_for_selector("#aiSo .ai-s")
            assert "DJ-7788" in await pg.text_content("#aiSo")

        async def move():
            await pg.fill("#aiGl", "본코 = HQ-CORE1 본사 코어")
            await pg.click("#aiGs")
            await pg.wait_for_selector("text=회사 용어 1개")
            await pg.evaluate("agAsst()")
            await pg.wait_for_timeout(500)
            async with pg.expect_download() as dl:
                await pg.click("#aiEx")
            path = await (await dl.value).path()
            await pg.click("[data-ddel]")
            await pg.click("#dlg button.danger")
            await pg.wait_for_selector("text=올린 문서가 없습니다")
            await pg.fill("#aiGl", "")
            await pg.click("#aiGs")
            await pg.wait_for_selector("text=회사 용어 0개")
            await pg.evaluate("agAsst()")
            await pg.wait_for_timeout(500)
            await pg.set_input_files("#aiIm", path)
            await pg.wait_for_selector("text=문서 1개, 용어 1개 추가")
            await pg.wait_for_selector("[data-ddel]")
            assert "본코" in await pg.input_value("#aiGl")
        await step("한글(EUC-KR) 문서 올리고 바로 찾기", doc)
        await step("지식 내보내기 → 지우기 → 가져오기", move)

        by_model = lambda q: pg.evaluate("q=>{aiAsk(q,true)}", q)      # 카드로 답하지 않고 모델에게 바로 묻기

        async def card():
            await pg.evaluate("go('map')")
            await pg.click("#asstB")
            await pg.wait_for_selector(".ai-i button")
            await shot("asst_empty")
            await pg.fill("#aiQ", "BGP 명령어 알려줘")
            await pg.keyboard.press("Enter")
            await pg.wait_for_selector(".ai-a footer", timeout=20000)
            t = await pg.text_content(".ai-a")
            assert "BGP 명령어: Cisco IOS-XE" in t and await pg.locator(".ai-a > .ai-cr").count() >= 40 and "router bgp 65010" in t, t[:300]
            assert " :: " not in t and "```" not in t and "함께 볼 카드" in t
            top = await pg.evaluate("document.querySelector('#aiB .ai-a').getBoundingClientRect().top-document.querySelector('#aiB').getBoundingClientRect().top")
            assert 0 <= top < 120, top      # 긴 카드도 첫 줄부터 보임
            await shot("asst_card")
            await pg.click(".ai-cr .ai-cmd")
            assert await pg.evaluate("navigator.clipboard.readText()") == "show ip bgp summary"
            await pg.locator("#aiB .ai-s summary").first.click()
            assert await pg.locator("#aiB .ai-s[open] .ai-md").count() == 1
            await shot("asst_card2")
            await pg.click(".ai-a [data-ail]")
            await pg.locator(".ai-a footer").nth(1).wait_for(timeout=20000)
            assert "모델" not in (await pg.locator(".ai-a").nth(1).text_content())[:20] and await pg.locator(".ai-a").nth(1).locator(".ai-ref").count()
            await pg.click("#aiNew")
        await step("카드로 바로 답하기 · 명령 복사 · 함께 볼 카드 · AI 에게 풀어 달라고 하기", card)

        async def book():
            async def q(x):
                await pg.fill("#aiQ", x)
                await pg.keyboard.press("Enter")
                await last()
            async def last():
                await pg.wait_for_function("()=>{const f=[...document.querySelectorAll('.ai-a')];return f.length&&f[f.length-1].querySelector('footer')}", timeout=20000)
                await pg.evaluate("document.querySelector('#aiB').lastElementChild.previousElementSibling.scrollIntoView()")
                return await pg.evaluate("[...document.querySelectorAll('.ai-a')].pop().innerText")
            await pg.click("#aiNew")
            await q("bgp가 뭐였지 근데?")
            t = await last()
            assert t.index("한마디로") < t.index("동작 방식") < t.index("이웃 상태") < t.index("show ip bgp summary"), t[:300]
            await shot("asst_talk")
            await pg.click("#aiNew")
            await q("NX-OS 명령어 알려줘")
            t = await last()
            assert "Nexus(NX-OS) 명령어" in t and await pg.locator(".ai-op button").count() >= 20, t[:200]
            await shot("asst_cmd_os")
            n = await pg.locator(".ai-a").count()
            await pg.locator(".ai-op button", has_text="vPC").first.click()      # 주제를 누르면 이어서 물음
            await pg.wait_for_function("n=>document.querySelectorAll('.ai-a').length>n", arg=n)
            t = await last()
            assert "vPC 명령어" in t and "show vpc role" in t and await pg.locator(".ai-a:last-child .ai-dg").count() >= 1 and await pg.locator(".ai-a:last-child .ai-at").count() >= 5, t[:200]
            await shot("asst_cmd_topic")
            await q("show vpc brief 가 뭐야")
            t = await last()
            assert "하는 일:" in t and "영향:" in t and "show mlag" in t, t[:300]
            await shot("asst_cmd_one")
            await q("그럼 화웨이는?")
            t = await last()
            assert "display dfs-group 1 m-lag" in t, t[:300]
            await q("넥서스에서 stp 토폴로지 변경 확인하는 명령어")
            t = await last()
            assert "show spanning-tree detail | include occurred|from|exec" in t and "¦" not in t, t[:300]
            await q("시스코랑 주니퍼 vlan 명령어 비교")
            t = await last()
            rows = await pg.evaluate("[...[...document.querySelectorAll('.ai-a')].pop().querySelectorAll(':scope > .ai-tb tr')].map(r=>r.cells.length)")
            assert len(rows) >= 6 and set(rows) == {3}, rows
            assert await pg.evaluate("(e=>e.scrollWidth<=e.clientWidth+1)([...document.querySelectorAll('.ai-a')].pop().querySelector('.ai-tb'))")
            await shot("asst_cmd_cmp")
            await pg.click("#aiNew")
        await step("명령어 사전 · 주제 단추 · 뜻과 영향 · 다른 장비로 이어 묻기 · 비교표", book)

        async def quick():
            await pg.click("#aiNew")
            nth = lambda: pg.locator(".ai-a").count()

            async def put(x, paste=False):
                n = await nth()
                if paste:      # 진짜 붙여넣기: 여러 줄이 한 번에 들어감
                    await pg.evaluate("t=>navigator.clipboard.writeText(t)", x)
                    await pg.focus("#aiQ")
                    await pg.keyboard.press("Control+v")
                else:
                    await pg.fill("#aiQ", x)
                await pg.keyboard.press("Enter")
                return await done(n)

            async def press(x, sel=".ai-op button"):
                n = await nth()
                await pg.locator(f".ai-a:last-child {sel}", has_text=x).first.click()
                return await done(n)

            async def done(n):
                await pg.wait_for_function("n=>{const f=document.querySelectorAll('.ai-a');return f.length>n&&!f[f.length-1].querySelector('.ai-w')&&!AI.busy}", arg=n, timeout=20000)
                return await pg.evaluate("[...document.querySelectorAll('.ai-a')].pop().innerText")
            t = await put("3층만 인터넷이 안 돼")
            assert "IP를 받고 있나요" in t and await pg.locator(".ai-a:last-child .ai-op.ask button").count() == 4 and await pg.locator(".ai-a:last-child footer").count() == 0, t[:300]
            await shot("asst_ask")
            t = await press("모르겠어요")
            assert "ipconfig" in t, t[:300]
            await press("IP는 정상")
            t = await put("핑이 안 나가요")
            assert "층 스위치와 코어 사이가 끊김" in t and "의심되는 순서" in t and "show interfaces trunk" in t, t[:300]
            await shot("asst_ask_end")
            t = await press("Nexus")
            assert "(Nexus)" in t, t[:300]
            await pg.wait_for_timeout(600)
            await pg.reload()      # 새로고침해도 되묻던 자리에서 이어짐
            await pg.wait_for_selector("#asstB:visible")
            await pg.click("#asstB")
            await pg.wait_for_selector(".ai-a:last-child .ai-op button")
            t = await press("뒤로")
            assert "게이트웨이로 핑이 되나요" in t, t[:300]
            await pg.click("#aiNew")
            out = "SW1#show interfaces status\nPort      Name               Status       Vlan       Duplex  Speed Type\n" + "\n".join(f"Gi1/0/{i:<4} USER-{i:<13} {'err-disabled' if i == 7 else 'connected   '} 20         a-full a-1000 10/100/1000BaseTX <img src=x onerror=window.__p=1>" for i in range(1, 13))
            t = await put(out, True)
            assert "Gi1/0/7" in t and "err-disabled" in t and "붙여 넣은 내용 14줄" in await pg.text_content(".ai-pst summary") and not await pg.evaluate("window.__p"), t[:300]
            await shot("asst_paste")
            await pg.click(".ai-pst summary")
            assert await pg.evaluate("document.querySelector('.ai-pst pre').innerText.includes('Gi1/0/12')")
            await pg.click("#aiNew")
            t = await put("VLAN 10(사무실),20(서버) 만들고 1~8번 포트는 VLAN 10, 24번 포트를 트렁크로 설정해줘")
            assert "설정 초안" in t and "interface range GigabitEthernet1/0/1 - 8" in t, t[:300]
            await shot("asst_draft")
            await pg.locator(".ai-a [data-aipre]").first.click()
            await pg.wait_for_timeout(400)
            c = await pg.evaluate("navigator.clipboard.readText()")
            assert c.startswith("configure terminal") and "switchport trunk allowed vlan 10,20" in c and "확인" not in c and "\t" not in c and "트렁크로 정함" not in c, c      # 명령만 복사됨. 설명은 빠짐
            f = pg.locator(".ai-a .ai-cf").first
            assert "트렁크)로 정함" in await f.text_content() and await f.locator("pre").is_hidden()      # 줄마다 설명
            await f.locator("[data-aiplain]").click()
            assert await f.locator("pre").is_visible() and "트렁크로 정함" not in await f.inner_text()
            await f.locator("[data-aiplain]").click()
            assert await f.locator("pre").is_hidden()
            t = await press("화웨이")
            assert "port link-type trunk" in t, t[:300]
            t = await put("192.168.10.77/27 네트워크 주소랑 쓸 수 있는 IP")
            assert "192.168.10.64" in t and "192.168.10.94" in t, t[:300]
            await shot("asst_calc")
            t = await put("이더체널 명렁어 알려줘")
            assert "이더체널 → 이더채널" in t and "show etherchannel summary" in t, t[:300]
            await shot("asst_typo")
            await pg.locator(".ai-a [data-airaw]").last.click()
            await pg.wait_for_function("()=>!AI.busy")
            assert await pg.locator(".ai-a:last-child .ai-fx").count() == 0
            assert await pg.evaluate("(e=>e.scrollWidth<=e.clientWidth+1)(document.querySelector('#aiB'))")
            for _ in range(3):      # 여기서 연 탭은 닫음 (뒤의 탭 시험이 세는 수가 달라지지 않게)
                await pg.locator(".ai-t.on [data-tx]").click()
            await pg.click("#aiNew")
        await step("되물으며 좁히기 · 새로고침 뒤 이어서 · 출력 붙여넣기 · 설정 초안 복사 · 계산 · 오타", quick)

        async def versus():
            async def q(x):
                await pg.click("#aiNew")
                await pg.fill("#aiQ", x)
                await pg.keyboard.press("Enter")
                await pg.wait_for_selector(".ai-a footer", timeout=20000)
                return await pg.text_content(".ai-a")
            t = await q("OSPF 와 BGP의 차이가 뭐야")
            rows = await pg.evaluate("[...document.querySelectorAll('.ai-a .ai-tb tr')].filter(r=>!r.closest('.ai-s')).map(r=>[...r.cells].map(c=>c.innerText.trim()))")
            assert "OSPF와 BGP 차이" in t.replace("OSPF 와", "OSPF와") and rows[0] == ["비교", "OSPF", "BGP"] and len(rows) >= 6 and all(len(r) == 3 for r in rows) and "RIP" not in t.split("함께 볼")[0], rows
            assert await pg.evaluate("(e=>e.scrollWidth<=e.clientWidth+1)(document.querySelector('.ai-tb'))")      # 440px 창에서 옆으로 밀리지 않음
            await shot("asst_versus")
            await pg.click(".ai-a [data-aic]")
            assert "비교\tOSPF\tBGP" in (await pg.evaluate("navigator.clipboard.readText()"))
            await q("HSRP랑 VRRP랑 GLBP 차이")
            await shot("asst_versus3")
            t = await q("arp랑 dns 차이")
            r = await pg.evaluate("[...document.querySelectorAll('.ai-a .ai-tb tr')].filter(r=>!r.closest('.ai-s')).map(r=>[...r.cells].map(c=>c.innerText.trim()))")
            assert r[0] == ["비교", "ARP", "DNS"] and r[1][0] == "한마디로" and all(len(x) == 3 for x in r), t[:200]      # 비교 카드가 없으면 두 설명서를 나란히
            await shot("asst_versus2")
            await pg.click("#aiNew")
        async def guide():
            async def q(x):
                await pg.fill("#aiQ", x)
                await pg.keyboard.press("Enter")
                await pg.wait_for_function("()=>{const f=[...document.querySelectorAll('.ai-a')];return f.length&&f[f.length-1].querySelector('footer')}", timeout=20000)
                return await pg.evaluate("[...[...document.querySelectorAll('.ai-a')].pop().children].filter(e=>e.classList.contains('ai-sec')).map(e=>e.innerText)")
            await pg.click("#aiNew")
            s = await q("OSPF에 대해 알려줘")
            assert s[0] == "한마디로" and {"왜 쓰나", "특징", "동작 방식", "설정 예시", "확인 명령", "자주 나는 문제"} <= set(s), s
            assert await pg.locator(".ai-a > .ai-toc button").count() == len(s) and "OSPF 이웃이 아예 안 보임" in await pg.text_content(".ai-a")
            await shot("asst_tech")
            await pg.click(".ai-a > .ai-toc button:has-text('자주 나는 문제')")
            await pg.wait_for_function("()=>{const h=[...document.querySelectorAll('.ai-sec')].find(e=>e.innerText==='자주 나는 문제').getBoundingClientRect(),b=document.querySelector('#aiB').getBoundingClientRect();return h.top>=b.top-2&&h.bottom<=b.bottom}")
            await shot("asst_tech2")
            await pg.locator(".ai-toc").first.evaluate("e=>e.scrollIntoView()")
            n = await pg.locator(".ai-a").count()
            await pg.fill("#aiQ", "동작 원리는?")      # 이어서 한 부분만 물어도 모델 없이
            await pg.keyboard.press("Enter")
            await pg.wait_for_function("n=>{const f=document.querySelectorAll('.ai-a');return f.length>n&&f[n].querySelector('footer')}", arg=n, timeout=20000)
            s = await pg.evaluate("n=>[...document.querySelectorAll('.ai-a')[n].children].filter(e=>e.classList.contains('ai-sec')).map(e=>e.innerText)", n)
            assert s[:1] == ["동작 방식"], s
            await pg.click("#aiNew")
            s = await q("DTP가 뭐야")
            assert s[0] == "한마디로" and len(s) >= 4 and await pg.locator(".ai-a > .ai-toc button").count() == len(s), s
            await shot("asst_term")
            await pg.click("#aiNew")
        await step("기술 설명서: 항목별 설명 · 바로 가기 · 이어 묻기 · 용어 풀이", guide)
        await step("A 와 B 차이: 비교표 · 표 복사 · 카드가 없으면 둘을 나란히", versus)

        async def ask():
            await by_model("OSPF 네이버가 EXSTART에서 멈추는 원인을 알려줘")
            await pg.wait_for_selector(".ai-a footer", timeout=20000)
            assert await pg.locator(".ai-ref").count() == 1
            assert "203.0.113.77" in await pg.text_content(".ai-n")
            await pg.click(".ai-ref")
            assert await pg.locator(".ai-s[open]").count() == 1
            assert "쪽" in await pg.text_content(".ai-s[open] .ai-src") and (await pg.get_attribute(".ai-s[open] .ai-src a", "href")).startswith("https://")
            await pg.click(".ai-more summary:has-text('공식 문서에서 볼 곳')")
            assert (await pg.get_attribute(".ai-more li a", "href")).startswith("https://")
            await shot("asst_answer")
        await step("질문 → 출처 번호 → 자료 펼침 · 근거 없는 IP 경고", ask)

        async def cmd():
            await pg.click("#aiB .ai-cmd")
            assert await pg.evaluate("navigator.clipboard.readText()") == "show ip ospf neighbor"
            await pg.click('[data-fb="good"]')
            await pg.wait_for_selector("text=도움됨으로 남겼습니다")
        await step("명령 눌러 복사 · 평가", cmd)

        async def stop():
            await pg.fill("#aiQ", "지금 문제 있는 장비 있어?")
            await pg.click("#aiGo")
            await pg.wait_for_selector("#aiGo:text-is('멈추기')")
            await pg.wait_for_timeout(80)
            await pg.click("#aiGo")
            await pg.wait_for_selector("text=멈췄습니다")
            await pg.fill("#aiQ", "지금 문제 있는 장비 있어?")
            await pg.keyboard.press("Enter")
            await pg.locator(".ai-a footer").nth(1).wait_for(timeout=20000)
            assert "지금 전체 상태" in await pg.text_content("#aiB")
        await step("멈추기 → 다시 묻기 (실시간 상태 근거)", stop)

        async def guide():
            await pg.click("#aiNew")
            await pg.fill("#aiQ", "슬랙으로 알림 받고 싶어. 어디서 설정해?")
            await pg.keyboard.press("Enter")
            await pg.wait_for_selector(".ai-how [data-how]")
            await shot("asst_guide")
            await pg.click(".ai-how [data-how]")
            await pg.wait_for_selector(".ai-ring")
            assert await pg.evaluate("location.hash") == "#settings"
            await pg.wait_for_timeout(400)
            await shot("asst_ring")
            await pg.keyboard.press("Escape")
            assert await pg.locator(".ai-ring").count() == 0
        await step("길 안내: 순서 → 화면 이동 → 버튼 표시 → Esc", guide)

        async def dash():
            await pg.evaluate("aiToggle(false);AI.msgs=[];go('dashboard')")
            await pg.click("[data-aiq]:visible")
            await pg.wait_for_selector(".ai-s:has-text('지금 전체 상태')", timeout=20000)
            await pg.locator(".ai-a footer [data-aic]").wait_for(timeout=20000)
            await shot("asst_dash")
            await pg.evaluate("aiToggle(false);openDrawer('HQ-CORE-1')")
            await pg.click(".drawer [data-aiq]")
            await pg.wait_for_function("()=>[...document.querySelectorAll('.ai-ss')].some(e=>e.textContent.includes('HQ-CORE-1 현재 상태'))", timeout=20000)
            await pg.locator(".ai-a footer [data-aic]").nth(1).wait_for(timeout=20000)
        await step("대시보드 AI 요약 · 장비 상세에서 묻기", dash)

        async def tabs():
            await pg.click("#aiNew")
            n0 = await pg.locator(".ai-t").count()
            await by_model("OSPF EXSTART 원인 <img src=x onerror=window.__x=1>")
            await pg.wait_for_selector("#aiGo:text-is('멈추기')")
            await pg.click("#aiNew")      # 답하는 도중 새 대화를 눌러도
            assert await pg.locator(".ai-t").count() == n0 + 1 and await pg.locator(".ai-i button").count()
            await pg.fill("#aiQ", "지금 문제 있는 장비 있어?")
            await pg.click("#aiGo")      # 두 번째 질문은 앞 답이 끝나면 이어서
            await pg.fill("#aiQ", "쓰다 만 질문")
            await pg.locator(".ai-t button:has-text('OSPF EXSTART')").first.click()
            await pg.locator("#aiB .ai-a footer [data-aic]").wait_for(timeout=20000)
            assert "OSPF EXSTART" in await pg.text_content(".ai-u") and await pg.locator(".ai-t img").count() == 0
            assert await pg.input_value("#aiQ") == ""
            await pg.wait_for_selector(".ai-new", timeout=20000)
            await shot("asst_tabs")
            await pg.locator(".ai-t button:has-text('지금 문제')").last.click()
            await pg.locator("#aiB .ai-a footer [data-aic]").wait_for(timeout=20000)
            assert await pg.input_value("#aiQ") == "쓰다 만 질문" and await pg.locator(".ai-new").count() == 0
            assert "앞 질문에 아직" not in await pg.text_content("#aiB")

        async def keep():
            await pg.reload()
            await pg.wait_for_selector("#asstB:visible")
            await pg.click("#asstB")
            await pg.locator("#aiB .ai-a footer [data-aic]").first.wait_for(timeout=9000)      # 새로고침해도 마지막 대화가 그대로
            await pg.locator(".ai-t button:has-text('OSPF EXSTART')").first.click()
            await pg.wait_for_selector(".ai-u:has-text('OSPF EXSTART')")
            assert await pg.locator(".ai-ref").count() and await pg.locator(".ai-s").count()
            await pg.locator(".ai-t.on .x").click()
            await pg.wait_for_timeout(300)
            assert await pg.locator(".ai-t button:has-text('OSPF EXSTART')").count() == 0
            await pg.click("#aiHi")
            await pg.wait_for_selector(".ai-hr")
            await shot("asst_hist")
            await pg.locator(".ai-hr button:has-text('OSPF EXSTART')").first.click()      # 닫은 대화 다시 열기
            await pg.wait_for_selector(".ai-u:has-text('OSPF EXSTART')")
            await pg.fill("#aiQ", "그럼 확인 명령은?")
            await pg.keyboard.press("Enter")
            await pg.locator("#aiB .ai-a footer [data-aic]").nth(1).wait_for(timeout=20000)
            n = await pg.locator(".ai-t").count()
            await pg.click("#aiHi")
            await pg.wait_for_selector(".ai-hr")
            k = await pg.locator(".ai-hr").count()
            await pg.locator(".ai-hr:has-text('OSPF EXSTART') [data-hx]").first.click()
            await pg.click("#dlg button.danger")
            await pg.wait_for_function("k=>document.querySelectorAll('.ai-hr').length===k-1", arg=k)
            assert await pg.locator(".ai-t").count() == n - 1
            await pg.click("#aiHi")
        await step("대화 탭: 답하는 중에 새 대화 → 두 탭 모두 답이 옴", tabs)
        await step("새로고침 · 탭 닫기 · 지난 대화에서 다시 열기 · 삭제", keep)

        async def width():
            w = lambda: pg.evaluate("document.querySelector('#aiP').getBoundingClientRect().width")
            w0, b = await w(), await pg.locator("#aiRz").bounding_box()
            await pg.mouse.move(b["x"] + 5, 400)
            await pg.mouse.down()
            await pg.mouse.move(b["x"] - 245, 400, steps=5)
            await shot("asst_wide")
            await pg.mouse.up()
            w1 = await w()
            assert abs(w1 - w0 - 250) < 8, (w0, w1)
            await pg.click("#aiX")
            await pg.click("#asstB")
            assert abs(await w() - w1) < 2      # 닫았다 열어도 그대로
            await pg.wait_for_selector("#aiQ:focus")      # 창을 열면 커서가 입력칸으로 가므로 그 뒤에
            await pg.focus("#aiRz")
            await pg.keyboard.press("ArrowRight")
            assert abs(await w() - w1 + 24) < 2
            await pg.locator("#aiRz").dblclick()
            assert abs(await w() - 440) < 2
            await pg.mouse.move(b["x"] + 5, 400)
            await pg.mouse.down()
            await pg.mouse.move(2, 400, steps=5)
            await pg.mouse.up()
            assert await w() <= 1140      # 화면을 다 덮지 않음
            await pg.locator("#aiRz").dblclick()

        async def longer():
            await pg.click("#aiNew")
            await by_model("OSPF EXSTART 원인")
            await pg.locator("#aiB [data-ail]").click(timeout=20000)
            await pg.wait_for_selector(".ai-u:has-text('(더 자세히)')")
            await pg.locator(".ai-a footer").nth(1).wait_for(timeout=20000)
            assert await pg.locator("#aiB [data-ail]").count() == 1 and "읽기 9" in await pg.locator(".ai-a footer").nth(1).text_content()

        async def speed():
            await pg.evaluate("aiToggle(false);AG.tab='asst';go('agent')")
            await pg.click("#aiSp")
            await pg.wait_for_selector("[data-spu]", timeout=20000)
            assert await pg.locator("#aiSpo tbody tr").count() == 2 and "약 55초" in await pg.text_content("#aiSpo")
            await shot("asst_speed")
            await pg.click("[data-spu]")
            await pg.wait_for_selector("[data-spu='qwen3.5:4b']")
            assert await pg.input_value("#aiMd") == "qwen3.5:2b-q4_K_M"
            await pg.click("[data-spu='qwen3.5:4b']")
            await pg.wait_for_selector("[data-spu='qwen3.5:2b-q4_K_M']")
            await pg.click("#asstB")
        await step("AI 창 너비: 끌기 · 기억 · 방향키 · 두 번 클릭", width)
        await step("더 자세히 · 시간 나눠 보기", longer)
        await step("속도 재기 → 모델 바꾸기", speed)

        async def nomodel():
            await pg.evaluate("aiToggle(false);AG.tab='asst';go('agent')")
            await pg.wait_for_selector("#aiMd")
            await pg.fill("#aiMd", "")
            await pg.click("#aiSv")
            await pg.wait_for_selector("text=켜짐 · 모델 없음")
            await shot("asst_admin2")
            await pg.click("#asstB")
            await pg.click("#aiNew")
            assert "모델 없이" in await pg.text_content("#aiS")
            await pg.fill("#aiQ", "장비가 좀 이상한데 케이블 문제인지 설정 문제인지")
            await pg.keyboard.press("Enter")
            await pg.wait_for_selector("text=딱 맞는 카드를 고르지 못했습니다", timeout=20000)
            assert await pg.locator(".ai-a .ai-s").count() >= 3 and await pg.locator("[data-ail]").count() == 0
            await shot("asst_choose")
            await pg.evaluate("aiToggle(false);agAsst()")
            await pg.wait_for_selector("#aiMd")
            await pg.fill("#aiMd", "qwen3.5:4b")
            await pg.fill("#aiEm", "bge-m3")
            await pg.click("#aiSv")
            await pg.wait_for_timeout(1500)
            for _ in range(60):
                if (await pg.evaluate("api('assist/config').then(c=>c.semantic)"))["rows"]:
                    break
                await pg.wait_for_timeout(500)
            await pg.evaluate("agAsst()")
            await pg.wait_for_selector("text=뜻으로 찾기가 켜져 있습니다")
            await pg.fill("#aiEm", "")
            await pg.click("#aiSv")
            await pg.wait_for_timeout(600)
        await step("모델 없이 쓰기 → 후보 고르기 · 뜻으로 찾기 켜고 끄기", nomodel)

        async def screen():
            await pg.evaluate("aiToggle(false);go('inventory')")
            await pg.wait_for_timeout(500)
            t = await pg.evaluate("aiScreen()")
            assert t["view"] == "inventory" and "Cisco" in t["text"] and "관리 IP" in t["text"], t
            await pg.click("#asstB")
            await pg.click("#aiNew")
            await pg.fill("#aiQ", "이 화면에 나온 내용 설명해 줘")
            await pg.keyboard.press("Enter")
            await pg.wait_for_selector(".ai-a footer", timeout=20000)
            assert "지금 보고 있는 화면: 장비" in await pg.text_content("#aiB")
        await step("지금 보는 화면을 근거로", screen)

        async def wish():
            await pg.evaluate("aiToggle(false);AG.tab='asst';go('agent')")
            await pg.click(".ai-wish summary")
            assert await pg.locator(".ai-wish tbody tr").count() == 54
            assert await pg.locator(".ai-wish a[href^='https://']").count() == 54
            await pg.locator(".ai-wish").scroll_into_view_if_needed()
            await shot("asst_wish")
        await step("받으면 좋은 공식 문서 목록 54개와 링크", wish)

        async def lib():
            await pg.evaluate("aiToggle(false);AG.tab='asst';go('agent')")
            await pg.wait_for_selector("#aiLf", state="attached")
            await pg.fill("#aiLv", "Cisco")
            await pg.fill("#aiLpr", "IOS XE 17")
            await pg.set_input_files("#aiLf", files=[{"name": "Stack Guide.txt", "mimeType": "text/plain", "buffer": b"Replacing a failed stack member\nPower off the failed switch and set the priority before you add the replacement switch to the stack.\n" * 3}])
            await pg.wait_for_selector("#aiLb a:text-is('Stack Guide')", timeout=20000)
            await pg.locator("#aiLb").scroll_into_view_if_needed()
            await shot("asst_lib")
            await pg.click("#asstB")
            await pg.click("#aiNew")
            await by_model("고장난 스택 스위치 교체할 때 우선순위는 언제 정해?")
            await pg.wait_for_selector(".ai-a footer", timeout=20000)
            href = await pg.get_attribute(".ai-s a[href*='/file']", "href")
            assert href and "lib/" in href
            await pg.evaluate("aiToggle(false)")
        await pg.wait_for_timeout(25000)      # 한 계정은 1분에 40번까지 물을 수 있음
        await step("공식 문서 넣기 → 한국어로 묻기 → 원문 링크", lib)

        async def xss():
            await pg.evaluate("aiToggle(true)")
            await pg.click("#aiNew")
            await pg.fill("#aiQ", "대전 지점 주회선 회선번호 <img src=x onerror=window.__x=1>")
            await pg.keyboard.press("Enter")
            await pg.wait_for_selector(".ai-a footer", timeout=20000)
            assert await pg.locator("#aiB img").count() == 0 and not await pg.evaluate("window.__x")
            bad = await pg.evaluate("aiMd('<img src=x onerror=1> **a<script>b** `<b>x` [1](javascript:alert(1))\\n```\\n<iframe>\\n```',new Set([1]))")
            fmt = await pg.evaluate("aiMd('**vPC** 는 4 분 뒤 Primary 로 바뀜 ([3]). `a 는 b`\\n```\\n    vpc domain 1\\n      auto-recovery\\n```',new Set([3]))")
            assert "는 4분 뒤 Primary로" in fmt and "([" not in fmt and "(<" not in fmt and "a 는 b" in fmt and ">vpc domain 1\n  auto-recovery<" in fmt, fmt
            assert "<img" not in bad and "<script" not in bad and "<iframe" not in bad and "href" not in bad
        await step("질문 · 문서 · 답변에 HTML 이 섞여도 글자로만", xss)

        async def ev():
            await pg.evaluate("aiToggle(false);AG.tab='asst';go('agent')")
            await pg.wait_for_selector("#aiEg")
            await pg.click("#aiEg")
            await pg.wait_for_selector(".ai-run")
            await pg.wait_for_selector(".ai-past", timeout=60000)
            await pg.click(".ai-past summary")
            await pg.click("[data-evr]")
            await pg.wait_for_selector(".ai-row")
            await pg.click(".ai-row summary")
            await pg.click("[data-evc]")
            assert "| 전체 |" in await pg.evaluate("navigator.clipboard.readText()")
            await pg.locator("#aiEv").scroll_into_view_if_needed()
            await shot("asst_eval")
        await step("정답률 시험 → 결과 비교 → 표 복사", ev)

        async def small():
            await pg.set_viewport_size({"width": 390, "height": 800})
            await pg.evaluate("aiToggle(true)")
            await pg.wait_for_timeout(300)
            await shot("asst_mobile")
            assert await pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
            await pg.focus("#aiQ")
            await pg.keyboard.press("Escape")
            assert await pg.evaluate("document.querySelector('#aiP').hidden")
        await step("휴대폰 폭 · Esc 로 닫기", small)
        await b.close()
    print(f"{sum(R)}/{len(R)} 통과")
    sys.exit(0 if all(R) else 1)

asyncio.run(main())
