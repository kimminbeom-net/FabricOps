"""설정서와 장애 대응서. 실행: python tests/test_recipes.py
1) 파일이 빠짐없이 적혔는지  2) 모든 기술 이름 x 장비 x 묻는 뜻, 이어 묻기, 단추가 맞는 답으로 가는지  3) 사람 말투의 질문과 대화를 실제 API 로 물어 맞힌 수가 줄지 않았는지  4) 이상한 글에 느려지지 않는지
"""
import asyncio
import json
import os
import re
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.update(DATA_DIR=tempfile.mkdtemp(prefix="fo_rcp_"), SECRET_KEY="t" * 48, ADMIN_PASSWORD="Adm1n!test-pass", SYSLOG_PORT="0", FLOW_PORT="0", SFLOW_PORT="0")
os.chdir(ROOT / "backend")
sys.path.insert(0, str(ROOT / "backend"))
import app as A  # noqa: E402
import assist as S  # noqa: E402,F401
import cmds as C  # noqa: E402
import gloss as G  # noqa: E402
import httpx  # noqa: E402
import kb as K  # noqa: E402
import recipes as R  # noqa: E402

fails = 0


def check(name, cond, info=""):
    global fails
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  → {str(info)[:600]}"), flush=True)
    fails += 0 if cond else 1


B = R.BOOK.load()
C.BOOK.load()
st = R.stats()
print(st)
check("가짓수가 줄지 않음", st["recipes"] >= 177 and st["blocks"] >= 1300 and st["scenes"] >= 99, st)

# ---- 1. 파일
bad = []
for i, x in B.r.items():
    bad += [f"{i}: 한 줄 뜻이나 다른 이름이 없음"] if not x["desc"] or not x["al"] else []
    bad += [f"{i}: 먼저 필요한 {n} 이 없음" for n in x["need"] if n not in B.r]
    bad += [f"{i}: 장애 {x['fail']} 이 없음"] if x["fail"] and x["fail"] not in B.s else []
    for o, v in x["v"].items():
        bad += [f"{i}@{o}: 모르는 장비"] if o not in C.BOOK.os else []
        bad += [f"{i}@{o}: {k} 가 비었음" for k in ("cfg", "chk") if not v[k]]
        bad += [f"{i}@{o}: 보여야 하는 것이 없는 확인 명령 {c}" for c, d in v["chk"] if not d]
for i, x in B.s.items():
    bad += [f"{i}: 관련 설정서 {n} 이 없음" for n in x["rel"] if n not in B.r]
    bad += [f"{i}: {k} 가 비었음" for k in ("first", "after", "again", "hand") if not x[k]]
    bad += [f"{i}: 볼 것이 없음"] if not any(s["see"] for s in x["steps"]) else []
    bad += [f"{i}: 모르는 장비 {o}" for s in x["steps"] for o, _ in [*s["cmd"], *s["fix"]] if o not in C.BOOK.os]
check("빠진 칸과 끊긴 연결이 없음", not bad, bad[:8])
names: dict = {}
for D in (B.r, B.s):
    names.clear()
    dup = []
    for i, x in D.items():
        for a in {R._flat(z) for z in (x["name"], *x["al"])}:
            if names.setdefault(a, i) != i:
                dup.append((a, names[a], i))
    check("같은 이름을 둘이 쓰지 않음", not dup, dup[:6])
K.IDX.build()
cards = {x["id"][5:] for x in K.IDX.items if x["id"].startswith("base:")}
like = [ln.split(":", 1) for ln in (R.RDIR / "like.map").read_text(encoding="utf-8").splitlines() if ":" in ln and not ln.startswith("#")]
say = [ln.split(":", 1)[0] for ln in (R.RDIR / "says.map").read_text(encoding="utf-8").splitlines() if ":" in ln and not ln.startswith("#")]
gone = [w for ln in (R.RDIR / "covers.map").read_text(encoding="utf-8").splitlines() if not ln.startswith("#") for w in ln.split() if w not in cards]
check("map 파일의 id 가 모두 있음", not [i for i in [*say, *(a.strip() for a, _ in like)] if i not in B.r and i not in B.s] and not [c for _, r in like for c in r.split() if c not in cards] and not gone, gone)

# ---- 2. 표 시험
miss: dict = {}
n = 0


def ask(tag, q, want, h=None):
    global n
    n += 1
    a = R.answer(q, h or [])
    r = a["r"] or a["weak"]
    if not r or want and (r["id"] != want[0] or want[1] and r["k"] != want[1] or want[2] and r["os"] != want[2]):
        miss.setdefault(tag, []).append((q, want, r and (r["id"], r["k"], r["os"])))


SAY = ((" 설정 명령어", "set"), (" 확인 명령어", "chk"), (" 설정 되돌리는 명령어", "undo"))
for t, x in B.r.items():
    for al in (x["name"], *x["al"]):
        ask("이름", al + " 설정 명령어", (f"recipe:{t}", "set", ""))
        ask("이름", al + " 확인 명령어", (f"recipe:{t}", "chk", ""))
    for o in x["v"]:
        for s, k in SAY:
            ask("장비", f"{R._call(o)} {x['name']}{s}", (f"recipe:{t}", k, o))
        H = [{"role": "user", "content": f"{R._call(o)} {x['name']} 설정 명령어"}, {"role": "assistant", "content": "## " + R.recipe(t, [o])["title"]}]
        ask("이어 묻기", "아니 그거 말고 확인 명령어", (f"recipe:{t}", "chk", o), H)
        if o2 := next((y for y in x["v"] if y != o), ""):
            ask("이어 묻기", f"{R._call(o2)}는?", (f"recipe:{t}", "set", o2), H)
        if x["fail"]:
            ask("이어 묻기", "안 되면?", (f"scene:{x['fail']}", "fail", ""), H)
    for c in R.recipe(t, [])["opts"]:
        ask("단추", c["q"], None)
for s, x in B.s.items():
    for al in (x["name"], *x["al"]):
        ask("증상", al + " 장애 대응", (f"scene:{s}", "", ""))
    for c in R.scene(s, [])["opts"]:
        ask("단추", c["q"], None)
print(n, "건")
for tag in ("이름", "장비", "이어 묻기", "단추", "증상"):
    check(f"표 시험: {tag}", not miss.get(tag), miss.get(tag, [])[:4])

# ---- 4. 느려지지 않는지
R.answer("안 되 " * 50)
slow = []
for b in ("안 ", "끊김 ", "아니 그게 아니라 ", "말고 ", "는데 안", "문제가 생기면 ", "가", "a-", "라니까 ", "ospf vlan ", "못 하", "이중화 "):
    q = (b * 200)[:200]
    t0 = time.time()
    R.answer(q)
    R.guess(q)
    R.remember([{"role": "user", "content": q}, {"role": "assistant", "content": q}])
    if time.time() - t0 > 1:
        slow.append((b, round(time.time() - t0, 2)))
check("되풀이되는 글에도 1초 안", not slow, slow)

# ---- 2-1. 명령 한 줄 한 줄의 설명
none, vague, lines = [], [], 0
for i, x in B.r.items():
    for o, v in x["v"].items():
        for L in (v["cfg"], v["undo"]):
            for ln, ctx in zip(L, G._parents(o, L)):
                w = ln.strip()
                if not w or w[0] in "!#":
                    continue
                lines += 1
                d = G.line(o, ln, ctx)
                none += [(i, o, w)] if not d else []
                vague += [(o, w, d)] if d in ("상태를 확인", "이 설정을 지움") or "{" in re.sub(r"\{ .* \}|\{$", "", d) and "{" not in w else []
check(f"설정 명령 {lines:,}줄에 모두 설명이 있음", lines >= 14800 and not none, none[:5])
check(f"뜻이 뭉뚱그려진 설명은 100줄에 하나 아래 ({len(vague)}줄)", len(vague) < lines / 100, vague[:6])
none = [(i, o, c) for i, x in B.s.items() for st_ in x["steps"] for o, c in st_["cmd"] if not C.see(o, c)]
check("장애 대응서의 확인 명령에도 모두 뜻이 있음", not none, none[:5])
SAY = [      # 값이 제자리에 들어갔는지, 뜻이 맞는지
    ("eos", "mlag configuration", "", "MLAG"), ("eos", "ip address virtual 10.1.10.1/24", "interface Vlan10", "10.1.10.1/24"), ("eos", "peer-link Port-Channel999", "mlag configuration", "Port-Channel999"),
    ("iosxe", "switchport trunk allowed vlan 10,20", "", "10,20"), ("iosxe", "no switchport trunk allowed vlan", "", "지움"), ("iosxe", "ip helper-address 10.1.100.10", "", "10.1.100.10"), ("iosxe", "neighbor 198.51.100.1 remote-as 65010", "", "65010"),
    ("nxos", "ip route 0.0.0.0/0 203.0.113.1 track 1", "", "203.0.113.1로"), ("nxos", "ip route 10.2.0.0/16 10.0.0.2", "", "10.0.0.2로"), ("aoscx", "ip route 0.0.0.0/0 10.0.20.2 vrf GUEST", "", "VRF GUEST"), ("nxos", "feature hsrp", "", "hsrp"),
    ("junos", "set vlans SALES vlan-id 10", "", "SALES"), ("junos", "delete vlans SALES", "", "지움"), ("junos", "commit confirmed 10", "", "10분"), ("huawei", "port trunk allow-pass vlan 10 20", "", "10 20"), ("h3c", "undo arp 10.1.10.50", "", "10.1.10.50"),
    ("fortios", 'set gateway 203.0.113.1', "router static", "203.0.113.1"), ("asa", "access-list OUTSIDE-IN extended permit tcp any host 10.1.50.10 eq 443", "", "10.1.50.10 의 443번 포트 허용"), ("asa", "access-list IN extended permit tcp object NET any object-group WEB", "", "WEB 포트"),
    ("iosxe", "deny ip any any log", "", "막음"), ("alteon", "/oper/slb/dis 1 n", "", "새 접속"), ("f5", "create ltm pool POOL-WEB { members add { 10.1.50.11:443 } }", "", "POOL-WEB"), ("mikrotik", "/ip firewall mangle add chain=forward action=change-mss new-mss=1360", "", "MSS"),
    ("exos", "configure vlan SALES add ports 1-12 untagged", "", "1-12"), ("dellos", "vlt-domain 1", "", "VLT"), ("aoss", "untagged 1-12", "vlan 10", "1-12"), ("checkpoint", "set static-route default nexthop gateway address 203.0.113.1 on", "", "203.0.113.1"), ("icx", "logging host 10.1.100.6", "", "10.1.100.6")]
wrong = [(o, c, G.line(o, c, x)) for o, c, x, w in SAY if w not in G.line(o, c, x)]
check(f"뜻과 값이 맞는지 뽑아 본 {len(SAY)}줄", not wrong, wrong)
K.IDX.build()
has = {r for x in K.IDX.items for r in x.get("of", ())}
check("모든 설정서에 뜻을 풀어 쓴 설명서가 있음", not set(B.r) - has, sorted(set(B.r) - has))

# ---- 3. 사람 말투. 숫자는 지금 맞히는 수보다 조금 낮게 잡음. 처음 잰 점수는 docs/VERIFICATION.md
MIN = {"ask_recipe.txt": 86, "ask_recipe2.txt": 84, "ask_recipe3.txt": 75, "ask_recipe4.txt": 73, "ask_recipe5.txt": 48, "talk_recipe.txt": 52, "talk_recipe2.txt": 25, "talk_recipe3.txt": 27, "talk_recipe4.txt": 21}


def osof(ans: str) -> str:
    t = ans.split("\n")[0]
    return next((i for i in C.BOOK.os if t.endswith("· " + C.short(i))), "")


async def one(c, q, hist):
    r = await c.post("/api/assist/chat", json={"q": q, "tid": "", "hist": hist[-6:]})
    ev = [json.loads(x) for x in r.text.splitlines() if x.strip()]
    src = next((e["src"] for e in ev if e["type"] == "src"), [])
    return "".join(e["t"] for e in ev if e["type"] == "tok"), (src[0].get("id") or "" if src else ""), next((e for e in ev if e["type"] == "done"), {})


def leads(w: str, d: dict) -> bool:
    """장애를 좁혀 가는 안내가 나왔고, 거기에 맞는 대응서로 가는 단추가 있는가"""
    return d.get("rule") == "diag" and any(B.s[x[6:]]["name"] in y.get("q", "") for x in w.split() if x.startswith("scene:") for y in d.get("opts") or [])


async def talk():
    A.rate = lambda *a, **k: None
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=A.app), base_url="http://127.0.0.1", headers={"Origin": "http://127.0.0.1"}, timeout=60) as c:
        await c.post("/api/login", json={"username": "admin", "password": os.environ["ADMIN_PASSWORD"]})
        await c.put("/api/assist/config", json={"enabled": True, "model": ""})
        for f, least in MIN.items():
            ok = m = 0
            for ln in (ROOT / "tests" / f).read_text(encoding="utf-8").splitlines():
                if ln.startswith("#") or not ln.strip():
                    continue
                if f.startswith("ask"):
                    q, w, o = [x.strip() for x in ln.split("|")]
                    a, i, d = await one(c, q, [])
                    m += 1
                    ok += (d.get("rule") not in ("recipe", "scene") and "모르는" not in a[:20]) if w == "-" else i in w.split() and (not o or osof(a) == o) or leads(w, d)
                    continue
                h: list = []
                for tn in ln.split(" >> "):
                    q, w = [x.strip() for x in tn.rsplit(" => ", 1)]
                    a, i, d = await one(c, q, h)
                    good = False
                    for x in w.split():
                        g = re.match(r"([a-z]+(?::[a-z0-9-]+)?|-)(?:/(\w+))?(?:@(\w+))?$", x)
                        kk = {"set": "설정", "chk": "확인 명령", "undo": "되돌리기"}.get(g[2] or "", "")
                        good |= x == "any" or (d.get("rule") not in ("recipe", "scene") if x == "-" else i.startswith(g[1]) and (not g[3] or osof(a) == g[3]) and kk in a.split("\n")[0])
                    m += 1
                    ok += good
                    h += [{"role": "user", "content": q}, {"role": "assistant", "content": a or "목록"}]
            check(f"{f}: {m} 가운데 {ok} (적어도 {least})", ok >= least)
        a, i, d = await one(c, "아니아니 애니캐스트 게이트웨이 설정 명령어", [])
        h = [{"role": "user", "content": "아니아니 애니캐스트 게이트웨이 설정 명령어"}, {"role": "assistant", "content": a}]
        a2, i2, _ = await one(c, "아니 그게 아니라 설정 명령어를 알려달라니까? 애니캐스트 게이트웨이의?", h)
        check("애니캐스트 게이트웨이: 물을 때마다 설정 전체", i == i2 == "recipe:anycastgw" and "fabric forwarding mode anycast-gateway" in a and "fabric forwarding mode anycast-gateway" in a2, (i, i2))
        FORM = ("{} 기술이 뭐야", "{} 뭐야", "{} 설명해줘", "{}에 대해 알려줘", "{} 왜 써", "{} 특징이 뭐야")
        miss = []
        for n, (r, x) in enumerate(B.r.items()):      # 'MLAG 기술이 뭐야' 에 명령어 모음이 아니라 설명서가 나와야 함
            q = FORM[n % len(FORM)].format(x["al"][0])
            _, i, _ = await one(c, q, [])
            miss += [(q, i)] if not i.startswith(("base:gd-", "base:wd-")) else []
        check(f"뜻을 물으면 설명서로 ({len(B.r) - len(miss)}/{len(B.r)})", len(miss) <= len(B.r) * 0.04, miss[:8])
        bad = []
        for q, w in (("arista mlag 설정 명령어", "eos"), ("hpe vlan 설정 알려줘", "aoscx"), ("radware 로드밸런싱 설정 알려줘", "alteon"), ("jupiter ospf 설정 알려줘", "junos"), ("화웨이 bgp 설정 명령어", "huawei"), ("cisco hsrp 설정 명령어", "iosxe")):
            a, i, _ = await one(c, q, [])
            rows = [y for z in re.findall(r"(?s)```cfg\n(.*?)\n```", a) for y in z.split("\n") if y.strip() and y.strip()[0] not in "!#/"]
            n = sum("\t" in y for y in rows)
            bad += [(q, i, osof(a), n, len(rows))] if osof(a) != w or not i.startswith("recipe:") or not rows and w != "alteon" or n < len(rows) * 0.8 else []
        check("설정 명령을 물으면 그 회사의 것을 줄마다 설명과 함께", not bad, bad)
        h, bad = [], []
        for q, w in (("arista mlag 설정 알려줘", "recipe:mlag"), ("그게 뭐야?", "base:gd-"), ("이거 왜 써?", "base:gd-"), ("특징은?", "base:gd-"), ("안 될 때는?", "scene:")):
            a, i, _ = await one(c, q, h)
            bad += [(q, i)] if not i.startswith(w) else []
            h += [{"role": "user", "content": q}, {"role": "assistant", "content": a}]
        check("설정을 본 뒤 '그게 뭐야?', '왜 써?', '안 될 때는?'", not bad, bad)


# 같은 말을 길게 되풀이한 글에도 시간이 확 늘지 않아야 함 (CodeQL py/polynomial-redos)
for seg in ("붙은데", "1", "요", "했는데 ", "게하", "켜", "안되", "문제나면 ", "끊김", "우리", "면무슨", "설정 말고", "가 말고 "):
    long_ = seg * (3000 // len(seg)) + "\n!"
    t0 = time.perf_counter()
    for rx in (R.LIVE, R.NOTFAIL, R.WANT, R._WHAT, R.OURS, R._SETW, R._UNDO, R._SET, R.LIT):
        rx.search(long_)
    R.kind(long_)
    R._left(long_)
    R._but(K.flat(long_))
    sec = time.perf_counter() - t0
    check(f"긴 글: '{seg.strip()}' 3,000자", sec < 1, f"{sec:.2f}초")

asyncio.run(talk())
print("실패", fails)
sys.exit(1 if fails else 0)
