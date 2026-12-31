"""넓힌 지식(서버, 클라우드, DB, 보안, 시설, 통신, 업무)과 모르는 질문, 질문함, 모르는 말 배우기 시험. 실행: python tests/test_infra.py
질문 목록은 ask_infra.txt(카드와 함께 만든 것), ask_infra_new.txt(나중에 새로 지은 것), ask_unknown.txt(모른다고 해야 하는 것)."""
import asyncio
import json
import os
import re
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.update(DATA_DIR=tempfile.mkdtemp(prefix="fo_infra_"), SECRET_KEY="t" * 48, ADMIN_PASSWORD="Adm1n!test-pass", SYSLOG_PORT="0", FLOW_PORT="0", SFLOW_PORT="0")
os.chdir(ROOT / "backend")
sys.path.insert(0, str(ROOT / "backend"))
import httpx  # noqa: E402
import app as A  # noqa: E402
import askbox as AB  # noqa: E402
import assist as S  # noqa: E402
import kb as K  # noqa: E402
import learn as LN  # noqa: E402
import purge as PG  # noqa: E402
import quick as Q  # noqa: E402
import triage as TR  # noqa: E402

fails = 0
A.rate = lambda *a, **k: None


def check(name, cond, info=""):
    global fails
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  → {str(info)[:500]}"), flush=True)
    fails += 0 if cond else 1


def load(f):
    return [tuple(y.strip() for y in x.rsplit("|", 1)) for x in (ROOT / "tests" / f).read_text(encoding="utf-8").splitlines() if x[:1] != "#" and "|" in x]


def go(q):
    q = Q.fix(q, set())[0]
    r = K.IDX.search(q, 9, kinds={"base"}, extra=" ".join(t for _, t in K.terms_in(q)), loose=True)
    return r, bool(r) and S.sure(r, q)


print("-- 카드")
ids = {x["id"][5:]: x for x in K._base()}
L = load("ask_infra.txt")
t0 = time.time()
bad = [(q, w, r[0]["title"] if r else "-", s) for q, w in L for r, s in [go(q)] if not (s and r[0]["id"][5:] in w.split())]
check(f"질문 {len(L)}개에 정해 둔 카드가 바로 나옴 (99% 이상, {len(L) - len(bad)}개)", len(bad) <= len(L) * 0.01, bad)
print(f"    질문 하나에 {1000 * (time.time() - t0) / len(L):.0f}ms")
N = [(q, w.split()) for q, w in load("ask_infra_new.txt")]
R = [(q, w, *go(q)) for q, w in N]
d = [(q, w, r[0]["id"][5:]) for q, w, r, s in R if s]
no = [x for x in d if x[2] not in x[1]]
near = sum(any(x["id"][5:] in w for x in r[:6]) for q, w, r, s in R if w != ["-"])
check(f"새로 지은 질문 {len(N)}개: 바로 답한 {len(d)}개 가운데 틀린 것 10% 이하", len(no) <= len(d) * 0.1, no)
check(f"맞는 카드가 있는 {sum(w != ['-'] for _, w in N)}개 가운데 여섯째 안에 {near}개", near >= 0.85 * sum(w != ["-"] for _, w in N), near)
new = [i for i in ids if re.match(r"(e[vxyz]|win|lin|stor|bk|srv|cl|app|db|mail|pc|it|so|fa|te|wk|mo|id|ai|fs|iot|ot)-", i)]
check(f"서버부터 업무까지의 카드가 {len(new)}장, 모두 질문 예시가 있음", len(new) > 400 and not {i for i in new if i[:3] in ("ev-", "ex-", "ey-", "ez-")} - {i for _, I in K._examples() for i in I}, len(new))
md = K.md(next(x for x in K.IDX.items if x["id"] == "base:ex-csvssh"))
check("카드 안의 스크립트는 들여쓰기까지 그대로", md.count("```") == 2 and "\n    try:\n        with ConnectHandler(" in md, md[:300])

print("-- 모르는 질문")
AB.K.A.jwrite(AB.FILE, [])


async def main():
    tr = httpx.ASGITransport(app=A.app)

    async def client(u, p):
        c = httpx.AsyncClient(transport=tr, base_url="http://127.0.0.1", headers={"Origin": "http://127.0.0.1"}, timeout=60)
        r = await c.post("/api/login", json={"username": u, "password": p})
        assert r.status_code == 200, r.text
        return c

    async def ask(c, q, **kw):
        kw.setdefault("noguide", False)
        r = await c.post("/api/assist/chat", json={"q": q, **kw})
        ev = [json.loads(x) for x in r.text.splitlines() if x.strip()] if r.status_code == 200 else []
        return "".join(e["t"] for e in ev if e["type"] == "tok"), next((e for e in ev if e["type"] == "done"), {}), ev

    ad = await client("admin", "Adm1n!test-pass")
    for x in ("cust1", "cust2"):
        r = await ad.put(f"/api/topologies/{x}", json={"id": x, "name": x, "nodes": [], "links": []})
        assert r.status_code < 300, r.text
    PW = "Qm7!vetRu-29xk"
    for u, role, tp in (("v1", "viewer", None), ("v2", "viewer", None), ("op", "operator", None), ("o1", "operator", ["cust1"]), ("w2", "viewer", ["cust2"])):
        r = await ad.post("/api/users", json={"username": u, "password": PW, "role": role, **({"topos": tp} if tp else {})})
        assert r.status_code == 200, r.text
    await ad.put("/api/assist/config", json={"enabled": True, "model": ""})
    v1, v2, op, o1, w2 = [await client(u, PW) for u in ("v1", "v2", "op", "o1", "w2")]

    T = {"ours": "제가 답할 수 없는 질문입니다", "off": "제가 아는 분야가 아닙니다", "none": "모르는 내용입니다"}
    bad = []
    U = load("ask_unknown.txt")
    for q, w in U:
        t, dn, _ = await ask(v1, q)
        if dn.get("rule") != "ask" or not t.startswith("## " + T[w]):
            bad.append((q, w, t[:60]))
    check(f"모르는 질문 {len(U)}개는 짐작하지 않고 모른다고 함", len(bad) <= len(U) * 0.02, bad)
    t, dn, _ = await ask(v1, "Zorblax 스위치 10.20.30.40 포트가 자꾸 죽어. 비밀번호는 Secret77 이야")
    check("모른다고 할 때 먼저 볼 것, 물어볼 곳, 보낼 글이 함께 나옴", all(x in t for x in ("#### 먼저 확인할 것", "에게 물어보세요", "```", "3. 영향 범위")), t[:300])
    check("보낼 글에서 IP와 비밀번호를 가림", "10.20.30.40" not in t and "Secret77" not in t, t)
    check("질문함에도 비밀번호를 남기지 않음", "Secret77" not in AB.FILE.read_text(encoding="utf-8"))
    t, dn, _ = await ask(v1, "오늘 날씨 어때")
    check("전산 밖의 이야기는 질문함에 쌓지 않음", not dn.get("box") and not any("날씨" in x["q"] for x in AB.load()))

    print("-- 질문함")
    AB.K.A.jwrite(AB.FILE, [])
    _, dn, _ = await ask(v1, "VPN 신청은 누구한테 해?")
    aid = dn["box"]
    await ask(v1, "vpn 신청은 누구한테 해")
    x = AB.load()
    check("같은 질문은 하나로 모으고 물은 횟수만 늘림", len(x) == 1 and x[0]["cnt"] == 2, x)
    g = lambda c: c.get("/api/assist/asks")      # noqa: E731
    check("남긴 사람은 자기 것을, 다른 조회 전용은 아무것도 못 봄", len((await g(v1)).json()["rows"]) == 1 and (await g(v2)).json()["rows"] == [])
    r = (await g(op)).json()["rows"][0]
    check("운영자는 전부 보고, 조회 전용에게는 누가 물었는지 보이지 않음", "v1" in json.dumps(r) and "v2" not in json.dumps((await g(v1)).json()), r)
    check("조회 전용은 답을 못 남김", (await v1.put(f"/api/assist/asks/{aid}", json={"a": "x"})).status_code == 403)
    check("일부 고객만 맡은 운영자는 모두에게 보이는 답을 못 남기고 못 지움", [(await o1.put(f"/api/assist/asks/{aid}", json={"a": "x", "only": o})).status_code for o in (False, True)] + [(await o1.delete(f"/api/assist/asks/{aid}")).status_code] == [404] * 3)
    check("고객이 적히지 않은 남의 질문은 일부 고객만 맡은 운영자에게 안 보임", (await g(o1)).json()["rows"] == [])
    r = await o1.post("/api/assist/asks", json={"q": "내가 남긴 공통 질문"})
    check("자기가 남긴 공통 질문에도 모두에게 보이는 답은 못 남기고, 빼는 것은 됨", [(await o1.put(f"/api/assist/asks/{r.json()['id']}", json={"a": "x", "only": o})).status_code for o in (False, True)] + [(await o1.delete(f"/api/assist/asks/{r.json()['id']}")).status_code] == [403, 403, 200])
    r = await op.put(f"/api/assist/asks/{aid}", json={"a": "보안팀 내선 1234 로 신청합니다. 비밀번호 Abcd!9876 은 쓰지 마세요", "alt": ["VPN 계정 어디서 만들어"]})
    check("운영자가 답을 남김", r.status_code == 200, r.text)
    t, dn, _ = await ask(v2, "VPN 신청 누구한테 해")
    t2, _, _ = await ask(v2, "vpn 계정은 어디서 만들어?")
    check("한 사람이 답하면 다른 사람이 물어도, 다르게 물어도 그 답이 나옴", "내선 1234" in t and "op 님이" in t and "내선 1234" in t2, (t, t2))
    check("답에 적은 비밀번호도 저장하지 않음", "Abcd!9876" not in AB.FILE.read_text(encoding="utf-8"), AB.load())
    t, _, _ = await ask(v2, "VPN 이 자꾸 끊겨")
    check("비슷한 낱말만 있는 다른 질문에는 그 답이 나오지 않음", "내선 1234" not in t, t[:80])
    check("답이 있는 질문은 조회 전용이 지울 수 없음", (await v1.delete(f"/api/assist/asks/{aid}")).status_code == 403)
    r = await o1.post("/api/assist/asks", json={"q": "고객사 백본 이름이 뭐였지", "tid": "cust1"})
    assert r.status_code == 200, r.text
    cid = r.json()["id"]
    check("고객을 고르고 남긴 질문은 그 고객 담당만 봄", len([1 for x in (await g(o1)).json()["rows"] if x["id"] == cid]) == 1 and not any(x["id"] == cid for x in (await g(w2)).json()["rows"]))
    check("맡지 않은 고객으로는 남기지도 보지도 못함", [(await w2.post("/api/assist/asks", json={"q": "abc", "tid": "cust1"})).status_code, (await w2.delete(f"/api/assist/asks/{cid}")).status_code] == [404, 404])
    r = await o1.put(f"/api/assist/asks/{cid}", json={"a": "CORE-A 입니다", "only": True})
    a1, a2 = (await ask(o1, "고객사 백본 이름이 뭐였지", tid="cust1"))[0], (await ask(op, "고객사 백본 이름이 뭐였지"))[0]
    check("그 고객에게만 맞는 답은 그 고객 화면에서만 나옴", r.status_code == 200 and "CORE-A" in a1 and "CORE-A" not in a2, (r.text, a1[:80], a2[:80]))
    check("이상한 번호와 긴 글은 거절", [(await op.put("/api/assist/asks/../../etc", json={"a": "x"})).status_code in (404, 405), (await op.put("/api/assist/asks/zzzz", json={"a": "x"})).status_code, (await op.put(f"/api/assist/asks/{aid}", json={"a": "가" * 4001})).status_code, (await v1.post("/api/assist/asks", json={"q": "가" * 301})).status_code] == [True, 404, 413, 400])
    n = AB.wipe("cust1")
    check("고객을 완전히 지우면 그 고객의 질문도 지움", n == 1 and not any(x["id"] == cid for x in AB.load()) and "askbox" in Path(PG.__file__).read_text(encoding="utf-8"))
    an = httpx.AsyncClient(transport=tr, base_url="http://127.0.0.1", headers={"Origin": "http://127.0.0.1"})
    check("로그인하지 않으면 모두 거절", [(await an.get("/api/assist/asks")).status_code, (await an.get("/api/assist/words")).status_code, (await an.get("/api/assist/word?w=VLAN")).status_code] == [401] * 3)

    print("-- 모르는 말 배우기")
    r = (await v1.get("/api/assist/words")).json()
    W = r["w"] if isinstance(r, dict) else r
    check(f"뜻을 볼 수 있는 말 {len(W)}개", len(W) > 500, len(W))
    r = (await v1.get("/api/assist/word", params={"w": "VLAN"})).json()
    check("말 하나의 뜻", "VLAN" in json.dumps(r, ensure_ascii=False) and len(json.dumps(r, ensure_ascii=False)) > 60, r)
    check("소문자로, 회사 용어도 같은 자리에서 찾음", (await v1.get("/api/assist/word", params={"w": " vlan "})).status_code == 200)
    check("없는 말은 404", (await v1.get("/api/assist/word", params={"w": "zzqq"})).status_code == 404)
    t, dn, ev = await ask(v1, "OSPF 더 쉽게 설명해줘")
    check("더 쉽게", dn.get("rule") == "learn" and len(t) > 80, (dn, t[:120]))
    t, dn, _ = await ask(v1, "OSPF 먼저 알아야 할 것")
    check("먼저 알아야 할 것", dn.get("rule") == "learn" and "라우팅" in t, (dn, t[:200]))
    E = [x.split("|") for x in (K.KDIR / "easy.txt").read_text(encoding="utf-8").splitlines() if x[:1] not in ("", "#")]
    check(f"쉬운 설명 {len(E)}개가 모두 있는 카드를 가리킴", len(E) >= 140 and not (m := [x[0] for x in E if x[0].strip() not in ids and "gd-" + x[0].strip() not in ids]), m[:5])

    print("-- 어느 쪽 문제인지")
    t, dn, _ = await ask(v1, "ERP가 안 돼요")
    check("업무 시스템이 안 된다고 하면 되물음", dn.get("rule") == "diag" and dn.get("diag", "").startswith("svc"), (dn, t[:100]))
    for c in (ad, v1, v2, op, o1, w2, an):
        await c.aclose()


asyncio.run(main())
t0 = time.time()
for x in ("가" * 600, "서비스" * 200, "a" * 600, "신청 " * 200, "a@" * 300, "10.1.1.1 " * 60):
    AB.ours(x), AB.odd(x), AB.mask(x), AB.owner(x), LN.answer(x), AB.match(x), AB.loose(x, {"text": x})
check(f"이상한 긴 질문도 빨리 끝남 ({time.time() - t0:.1f}초)", time.time() - t0 < 3)
# 토씨나 묻는 말을 길게 되풀이한 글. 전에는 한 글자 늘 때마다 두 배로 느려져 40자쯤이면 멈췄음
t0 = time.time()
for x in ("다고", "해야", "알려", "에서", "뭐야", "이랑", "ㅋ", "아", "있잖아"):
    TR._stem(x * 200 + "힣"), LN._cut(x * 200 + "힣"), K.chat(x * 5000 + "가"), TR.match("인터넷이 안 돼 " + x * 60 + "힣"), LN.answer("쉽게 설명 " + x * 30 + "힣")
check(f"같은 말끝을 길게 되풀이해도 멈추지 않음 ({time.time() - t0:.1f}초)", time.time() - t0 < 3)
cut = [LN._cut(x).strip() for x in ("OSPF 에 대해 좀", "VLAN 알려주세요?", "방화벽")] + [TR._stem(x) for x in ("장비에서는", "연결된다고", "프린터")]
check("묻는 말과 토씨를 떼는 결과", cut == ["OSPF", "VLAN", "방화벽", "장비", "연결", "프린터"], cut)
print("실패", fails)
sys.exit(1 if fails else 0)
