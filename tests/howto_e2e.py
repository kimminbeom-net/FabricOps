"""길 안내 시험: knowledge/howto.json 의 모든 안내를 실제 화면에서 따라가 버튼이 있는지 확인. 화면을 고치면 이 시험으로 안내가 낡았는지 알 수 있다.
서버를 띄운 뒤: FO_ADMIN_PASSWORD=암호 python3 tests/howto_e2e.py http://127.0.0.1:8090/"""
import asyncio
import json
import os
import sys
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

URL = sys.argv[1]
G = json.loads((Path(__file__).resolve().parents[1] / "backend/knowledge/howto.json").read_text(encoding="utf-8"))
SH = os.environ.get("FO_SHOTS") or os.path.join(tempfile.gettempdir(), "fabricops-test-shots")
os.makedirs(SH, exist_ok=True)


async def main():
    bad, err = 0, []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("FO_CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
        pg = await b.new_page(viewport={"width": 1500, "height": 950})
        pg.on("pageerror", lambda e: err.append(str(e)))
        await pg.goto(URL)
        await pg.fill("#dlg input[name=u]", "admin")
        await pg.fill("#dlg input[type=password]", os.environ.get("FO_ADMIN_PASSWORD", ""))
        await pg.keyboard.press("Enter")
        await pg.wait_for_selector("#asstB:visible")
        writes = []
        pg.on("request", lambda r: writes.append(r.method + " " + r.url) if (r.method in ("PUT", "DELETE") and "/api/labs/" not in r.url) or (r.method == "POST" and "assist" not in r.url) else None)   # 랩 화면은 처음 열 때 앱이 스스로 빈 랩을 만듦
        for h in G:
            ok = await pg.evaluate("h=>aiGuide(h,'')", h)
            box = ok and await pg.evaluate("()=>{const r=document.querySelector('.ai-ring')?.getBoundingClientRect();return !!r&&r.width>10&&r.top>-20&&r.top<innerHeight&&r.left<innerWidth}")
            if not box:
                bad += 1
                await pg.screenshot(path=f"{SH}/howto_{h['id']}.png")
            if not box or "-v" in sys.argv:
                print(("PASS " if box else "FAIL ") + h["id"] + " · " + h["title"])
            if h["id"] == "notify":
                await pg.screenshot(path=f"{SH}/howto_sample.png")
        await b.close()
    print("안내 중에 저장 · 실행된 요청:", writes or "없음")
    print("JS 오류:", err or "없음")
    print(f"{len(G) - bad}/{len(G)} 버튼 확인")
    sys.exit(1 if bad or err or writes else 0)

asyncio.run(main())
