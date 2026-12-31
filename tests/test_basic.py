"""기본 질문. 실행: python tests/test_basic.py
1) 'A 랑 B 는 언제 각각 써?' 처럼 둘을 견주는 말이 비교 카드로 가는지  2) 사람이 자주 묻는 짧은 질문(ask_basic.txt)이 정해 둔 답으로 가는지
3) '뭐야' 하고 물었을 때 한두 줄로 끝나지 않는지  4) 같은 말을 길게 되풀이한 글에도 느려지지 않는지"""
import asyncio
import json
import os
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.update(DATA_DIR=tempfile.mkdtemp(prefix="fo_basic_"), SECRET_KEY="t" * 48, ADMIN_PASSWORD="Adm1n!test-pass", SYSLOG_PORT="0", FLOW_PORT="0", SFLOW_PORT="0")
os.chdir(ROOT / "backend")
sys.path.insert(0, str(ROOT / "backend"))
import app as A  # noqa: E402
import httpx  # noqa: E402
import kb as K  # noqa: E402
import quick as QK  # noqa: E402
import recipes as R  # noqa: E402

fails = 0


def check(name, cond, info=""):
    global fails
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  → {str(info)[:900]}"), flush=True)
    fails += 0 if cond else 1


K.IDX.build()
by = {x["id"]: x for x in K.IDX.items}
G = [x for x in K.IDX.items if x.get("sec")]
short = [(x["title"], len(K.guide_md(x, by))) for x in G if len(K.guide_md(x, by)) < 280 or len(x["sec"]) < 3]
check(f"설명서와 용어 {len(G)}개가 모두 세 항목, 280자 넘음", len(G) >= 670 and not short, short[:8])
none = [x["title"] for x in G if not any(a.startswith(("왜", "언제")) for a, _ in x["sec"])]
check(f"왜 쓰는지, 왜 필요한지가 있음 (빠진 것 {len(none)}개)", len(none) <= 12, none)

for seg in ("랑 ", "언제 ", "각각 써 ", "써도 돼", "뭐가 나아", "보다 좋", "어떤 걸 ", "gre ", "왜", "필요해", "1", "비밀번호 까먹", "신입인데 ", "몇 대가 좋"):
    q = seg * (3000 // len(seg)) + "\n!"
    t0 = time.perf_counter()
    for f in (K.chat, K.sides, K.named, QK.advice, lambda s: K.pair(s, K.IDX.items), lambda s: K.guide(s, K.IDX.items), lambda s: R.that(s, [{"role": "user", "content": "mlag 설정"}])):
        f(q)
    sec = time.perf_counter() - t0
    check(f"긴 글: '{seg.strip()}' 3,000자", sec < 2.5, f"{sec:.2f}초")


async def main():
    A.rate = lambda *a, **k: None
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=A.app), base_url="http://127.0.0.1", headers={"Origin": "http://127.0.0.1"}, timeout=60) as c:
        await c.post("/api/login", json={"username": "admin", "password": os.environ["ADMIN_PASSWORD"]})
        await c.put("/api/assist/config", json={"enabled": True, "model": ""})

        async def one(q):
            r = await c.post("/api/assist/chat", json={"q": q, "tid": "", "hist": []})
            ev = [json.loads(x) for x in r.text.splitlines() if x.strip()]
            src = next((e["src"] for e in ev if e["type"] == "src"), [])
            d = next((e for e in ev if e["type"] == "done"), {})
            return (src[0].get("id") or "" if src else "") if not d.get("choose") else "choose", d.get("rule") or "", "".join(e["t"] for e in ev if e["type"] == "tok")
        L = [[y.strip() for y in x.rsplit("|", 1)] for x in (ROOT / "tests/ask_basic.txt").read_text(encoding="utf-8").splitlines() if "|" in x and x[0] != "#"]
        miss = []
        for q, w in L:
            i, k, _ = await one(q)
            miss += [(q, w, i or k)] if w not in (i, k, "direct") else []
        check(f"짧은 기본 질문 {len(L)}개 가운데 {len(L) - len(miss)}개가 정해 둔 답", len(miss) <= len(L) * 0.02, miss[:8])
        V, miss = [x for x in K.IDX.items if x.get("vs")], []
        FORM = ("{}랑 {}는 언제 각각 써?", "{}과 {}은 어떨 때 각각 사용해?", "{}하고 {} 중에 뭐가 나아?", "{} {} 뭐 써야 해?")
        for n, x in enumerate(V):
            a, b = [s.split(",")[0].strip() for s in x["keys"].split(" / ")[:2]]
            q = FORM[n % 4].format(a, b)
            i, k, _ = await one(q)
            miss += [(q, i or k)] if not i.startswith(("base:v-", "pair:")) else []
        check(f"견주는 질문 {len(V)}개 가운데 {len(V) - len(miss)}개가 비교로", len(miss) <= len(V) * 0.04, miss[:10])
        _, _, t = await one("ipsec vti가 뭐야")
        check("ipsec vti가 뭐야: 뜻, 까닭, 동작, 설정과 설명, 문제까지", all(w in t for w in ("#### 한마디로", "#### 왜 쓰나", "#### 동작 방식", "#### 특징", "```cfg", "tunnel mode ipsec ipv4\t", "#### 자주 나는 문제")), t[:300])


asyncio.run(main())
print("실패", fails)
sys.exit(1 if fails else 0)
