"""편한 말투로 물어도 설명부터 나오는지. 실행: python tests/test_talk.py
기술 설명서와 용어 하나하나를 여러 말투로 묻고, 명령어 모음이나 다른 카드가 아니라 그 설명이 바로 나오는지 센다.
"""
import collections
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.update(DATA_DIR=tempfile.mkdtemp(prefix="fo_talk_"), SECRET_KEY="t" * 48, ADMIN_PASSWORD="Adm1n!test-pass", SYSLOG_PORT="0", FLOW_PORT="0", SFLOW_PORT="0")
os.chdir(ROOT / "backend")
sys.path.insert(0, str(ROOT / "backend"))
import app  # noqa: E402,F401
import assist as S  # noqa: E402
import cmds as C  # noqa: E402
import kb as K  # noqa: E402

fails = 0


def check(name, cond, info=""):
    global fails
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  → {str(info)[:500]}"), flush=True)
    fails += 0 if cond else 1


def first(q: str) -> str:
    """앱과 같은 순서로 고른 첫 답. 'cmd' 명령어 사전, 카드 id, 바로 답할 만큼 확실하지 않으면 '?id'"""
    cm = C.answer(q)
    c = K.IDX.search(q, 9, kinds={"base"}, loose=True)
    if c and c[0]["gd"] and not C.ASK.search(q):
        return c[0]["id"][5:]
    if cm and cm["sure"]:
        return "cmd"
    return ("" if S.sure(c, q) else "?") + c[0]["id"][5:] if c else ""


def fill(p: str, w: str) -> str:
    z = w[-1].lower()
    b = (ord(z) - 0xAC00) % 28 > 0 if "가" <= z <= "힣" else z in "lmnr136780"
    for a, x, y in (("{이}", "이", "가"), ("{은}", "은", "는"), ("{을}", "을", "를")):
        p = p.replace(a, w + (x if b else y))
    return p.replace("{}", w)


K.IDX.search("bgp", 1)
names = [(x["id"][5:], x["keys"].split(",")[0].strip()) for x in K.IDX.items if x["id"].startswith(("base:gd-", "base:wd-"))]
check("설명서와 용어를 읽음", len(names) > 300, len(names))
for f, least in (("ask_talk.txt", 0.96), ("ask_talk2.txt", 0.88)):
    T = [x for x in (ROOT / "tests" / f).read_text(encoding="utf-8").splitlines() if x and x[0] != "#"]
    bad = collections.defaultdict(list)
    for i, w in names:
        for p in T:
            if (r := first(fill(p, w))) != i:
                bad[p].append((w, r))
    n, b = len(T) * len(names), sum(map(len, bad.values()))
    check(f"{f}: 말투 {len(T)}가지 × 이름 {len(names)}개, 그 설명이 바로 나옴 {n - b}/{n}", (n - b) / n >= least, {p: v[:2] for p, v in bad.items()})

print("-- 설명서가 나오면 안 되는 질문")
for q, want in (("VLAN 만드는 명령어가 뭐였지 근데", "cmd"), ("근데 넥서스에서 vpc 상태 보는 명령어 뭐였지", "cmd"), ("OSPF 이웃 확인하는 명령어 까먹었어", "cmd"),
                ("trunk 허용 vlan 추가 명령어 기억이 안 나", "cmd"), ("BGP 이웃이 안 붙는데 뭐지", "bgp-idle"), ("BGP 이웃이 자꾸 끊기는데 왜 그래", "bgp-flap"),
                ("OSPF 인증 설정 어떻게 하더라", "c-ospfarea"), ("BGP 커뮤니티가 뭐였지", "wd-bgp-커뮤니티"), ("BGP랑 OSPF 차이가 뭐였지 근데", "v-ospf-bgp"),
                ("근데 HSRP하고 VRRP 정확히 뭐가 달라?", "v-hsrp-vrrp"), ("BGP 우선 순위 뭐였지", "b-bgpattr"), ("스위치 CPU가 높은데 뭐야", "cpu-high"),
                ("케이블에 뭐라고 적어 붙여", "dc-cable"), ("고장난 스위치 새걸로 교체하는 절차", "f-swreplace")):
    r = first(q)
    check(q, r.lstrip("?") == want, r)
for q in ("bgp가 뭐였지 근데?", "EIGRP 까먹었어", "HSRP preempt가 뭐였지"):
    check(f"뭐냐고 물었는데 명령어 모음부터 나오지 않음: {q}", not first(q).startswith(("q-", "c-", "cmd")), first(q))
md = K.guide_md(next(x for x in K.IDX.items if x["id"] == "base:gd-bgp"), {x["id"]: x for x in K.IDX.items})
H = [x[5:] for x in md.split("\n") if x.startswith("#### ")]
check("BGP 설명 순서: 한마디로, 동작 방식, 이웃 상태가 앞이고 명령은 뒤", H[0] == "한마디로" and H.index("동작 방식") < H.index("이웃 상태") < H.index("설정 예시") < H.index("확인 명령"), H)
print("실패", fails)
sys.exit(1 if fails else 0)
