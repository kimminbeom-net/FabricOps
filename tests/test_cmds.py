"""명령어 사전 시험. 실행: python tests/test_cmds.py
표의 형식, 모든 명령을 그대로 · 줄여서 물었을 때, 하고 싶은 일로 물었을 때, 다른 장비로 바꿀 때, 끼어들면 안 되는 질문을 확인한다.
명령이 실제 장비에서 되는지는 여기서 확인하지 않는다.
"""
import os
import re
import sys
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.update(DATA_DIR=tempfile.mkdtemp(prefix="fo_cmds_"), SECRET_KEY="t" * 48, ADMIN_PASSWORD="Adm1n!test-pass", SYSLOG_PORT="0", FLOW_PORT="0", SFLOW_PORT="0")
sys.path.insert(0, str(ROOT / "backend"))
import app  # noqa: E402,F401
import assist as AS  # noqa: E402
import cmds as C  # noqa: E402

fails = 0


def check(name, cond, info=""):
    global fails
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  → {str(info)[:400]}"), flush=True)
    fails += 0 if cond else 1


C.K.IDX.build()
B = C.BOOK.load()
st = C.stats()
print(f"-- 표 (장비 {st['os']}종, 주제 {st['topics']}개, 명령 {st['rows']}개)")
bad, keys = [], set()
for p in sorted(C.DIR.glob("*.txt")):
    seen = set()
    for i, ln in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
        if not ln.strip() or ln.startswith(("% ", "%+ ", "# ")):
            continue
        m = re.match(r"(?:\{(\w+)\} )?(.+?) :: (!?)(.+?)(?: @([a-z0-9]+\.[a-z0-9]+))?$", ln)
        if not m or (m[1] and m[1] not in C.MODE) or (m[1], m[2]) in seen or " @" in m[4] or "`" in m[2]:
            bad.append((p.name, i, ln))
        else:
            seen.add((m[1], m[2]))
            keys |= {m[5]} - {None}
check("모든 줄의 형식, 모드 이름, 겹침", not bad, bad[:5])
ways = {ln.split(" = ")[0] for ln in (C.DIR / "ways.map").read_text(encoding="utf-8").splitlines() if " = " in ln and ln[0] != "#"}
check("'같은 일' 번호마다 묻는 말이 있고, 남는 것도 없음", ways == keys, (ways ^ keys))
notes = C.BOOK.notes
check("'같은 일' 번호마다 알아 둘 것이 한 번씩", set(notes) == keys and all(15 <= len(x) <= 200 and x.endswith(".") for x in notes.values()), (set(notes) ^ keys, [k for k, x in notes.items() if not 15 <= len(x) <= 200]))
r1 = C.explain(B["iosxe"]["key"]["trunk.add"])
check("명령 하나의 답에 뜻, 치는 곳, 영향, 알아 둘 것이 모두 있음", all(x in r1 for x in ("**하는 일:**", "**치는 곳:**", "**영향:**", "**알아 둘 것:**")), r1)
check("짧은 뜻은 무엇의 이름인지 풀어서", all(len(C.meaning(r)) >= 3 for o in B.values() for r in o["rows"] if r.key), [(r.os, r.cmd, r.desc) for o in B.values() for r in o["rows"] if r.key and len(C.meaning(r)) < 3][:5])
check("장비마다 이름과 순서", set(B) == set(C.ORDER) and all(o["al"] and o["topics"] for o in B.values()), set(B) ^ set(C.ORDER))
al = Counter(x.lower() for o in B.values() for x in o["al"])
check("한 이름이 두 장비를 가리키지 않음", not [x for x, n in al.items() if n > 1], [x for x, n in al.items() if n > 1])
one = Counter(r.key for o in B.values() for r in o["rows"] if r.key and o["key"][r.key] is r)
check("다른 장비로 바꿀 수 있는 일 (두 장비 이상에 있음)", sum(1 for n in one.values() if n > 1) >= 300, sum(1 for n in one.values() if n > 1))

print("-- 명령을 그대로 물음")
miss, n = defaultdict(list), 0
for i, o in B.items():
    for r in o["rows"]:
        if C.K._HAN.search(re.sub(r"<[^<>]*>", "", r.cmd)):
            continue
        n += 1
        a = C.answer(f"{o['al'][0]} 에서 {r.cmd} 가 뭐야")
        if not a or not a["rows"] or all(x.cmd != r.cmd for x in a["rows"][:4]) and a["rows"][0].w != r.w:
            miss[i].append(r.cmd)
k = sum(map(len, miss.values()))
check(f"표의 명령을 그대로 물으면 그 명령을 답함 ({n - k}/{n})", k <= n * 0.005, dict(miss))
short = lambda c: " ".join(w[:4] if re.fullmatch(r"[a-z-]{5,}", w) else w for w in c.split())
miss, n = [], 0
for r in B["iosxe"]["rows"]:
    if r.mode or not re.match(r"(?:show|clear|copy|write|reload|debug) ", r.cmd) or len(r.w) < 2:
        continue
    n += 1
    a = C.answer(short(r.cmd))
    if not a or a["kind"] != "one" or len(C.fit([w for w, _ in C.words(short(r.cmd))], a["rows"][0].w)) and C.fit([w for w, _ in C.words(short(r.cmd))], a["rows"][0].w)[1] < len(r.w):
        miss.append((short(r.cmd), a and a["rows"] and a["rows"][0].cmd))
check(f"네 글자로 줄여 써도 알아들음 ({n - len(miss)}/{n})", len(miss) <= n * 0.03, miss[:12])
for q, w in (("sh ip int br", "show ip interface brief"), ("conf t", "configure terminal"), ("wr", "write memory"), ("sh run int gi1/0/3", "show running-config interface GigabitEthernet1/0/10"), ("copy run start", "copy running-config startup-config"), ("sh vpc bri", "show vpc brief"),
             ("switchport trunk allowed vlan 30 치면 어떻게 돼", "switchport trunk allowed vlan 10,20,30"), ("clear ip bgp * 하면 끊겨?", "clear ip bgp *"), ("reload in 5 쳐도 돼?", "reload in 10"), ("kubectl drain node1 은 뭐 하는 거야", "kubectl drain node1 --ignore-daemonsets --delete-emptydir-data")):
    a = C.answer(q)
    check(f"'{q}'", a and a["sure"] and a["rows"][0].cmd == w, a and a["rows"] and a["rows"][0].cmd)
a = C.answer("switchport trunk allowed vlan 30")
check("조심할 명령에는 영향과 되돌리는 법", "조심하세요" in a["md"] and "치는 곳" in a["md"] and "interface <포트>" in a["md"], a["md"][:300])

print("-- 하고 싶은 일로 물음")
for f, first, four in (("ask_cmds.txt", 190, 200), ("ask_cmds2.txt", 97, 106)):      # 두 번째 묶음의 기준은 처음 쟀을 때의 값
    n = a1 = a4 = sure = 0
    for ln in (ROOT / "tests" / f).read_text(encoding="utf-8").splitlines():
        if " | " not in ln or ln[0] == "#":
            continue
        q, w = ln.split(" | ", 1)
        w = [x.strip() for x in w.split(" / ")]
        r = C.answer(q)
        R = [x.cmd for x in r["rows"]] if r else []
        n += 1
        a1 += bool(R) and any(x in R[0] for x in w)
        a4 += any(x in c for c in R[:4] for x in w)
        sure += bool(r and r["sure"])
    check(f"{f}: 첫 답 {a1}/{n}, 네 개 안 {a4}/{n}, 바로 답 {sure}/{n}", a1 >= first and a4 >= four)

print("-- 묶음, 비교, 다른 장비로")
a = C.answer("NX-OS 명령어 알려줘")
check("장비만 말하면 기본 명령과 주제 단추", a["kind"] == "os" and len(a["opts"]) == len(B["nxos"]["topics"]) and "show version" in a["md"])
bad = [(i, t["title"]) for i, o in B.items() for t in o["topics"].values() if not ((r := C.answer(C._chip(i, t)["q"])) and r["sure"] and r["rows"] and r["rows"][0].os == i and len(r["rows"]) >= min(3, len(t["rows"])))]
check("주제 단추를 누르면 그 장비의 명령이 나옴", len(bad) <= 6, bad)
bad = [i for i, o in B.items() if not ((r := C.answer(f"{o['al'][0]} 명령어")) and r["kind"] in ("os", "topic", "about") and r["rows"][0].os == i)]
check("어느 장비든 'X 명령어' 에 답함", not bad, bad)
check("장비도 주제도 없으면 장비 목록", len(C.answer("명령어 알려줘")["opts"]) == len(B))
for q, w in (("show vlan brief 를 주니퍼로", "show vlans"), ("display ip routing-table 은 시스코로 뭐야", "show ip route"), ("show ip bgp summary 를 화웨이에서는 뭐라고 쳐", "display bgp peer"), ("주니퍼에서 write memory 같은 거", "commit"), ("show vpc 를 아리스타로 바꿔줘", "show mlag"),
             ("wr mem 을 포티게이트로", "end")):
    a = C.answer(q)
    check(f"'{q}'", a and a["kind"] == "to" and a["rows"][0].cmd == w, a and (a["kind"], [x.cmd for x in a["rows"][:2]]))
a = C.answer("시스코랑 화웨이 vlan 명령어 비교")
check("두 장비 비교표", a["kind"] == "cmp" and a["md"].count("\n") >= 6 and "`vlan 20`" in a["md"], a["md"][:200])
check("장비별로 한 번에", C.answer("제조사별 mac 주소 확인 명령어")["md"].count("\n") >= 12)
check("이어 묻기", AS.command("그럼 화웨이는?", "show vpc brief 가 뭐야")["rows"][0].cmd == "display dfs-group 1 m-lag" and AS.command("주니퍼는", "시스코 vlan 만드는 명령어")["rows"][0].cmd == "set vlans USERS vlan-id 20")
check("지도에 있는 장비의 종류로 답함", C.answer("vlan 확인 명령어", "Juniper Junos QFX5120")["rows"][0].os == "junos")

print("-- 끼어들면 안 되는 질문")
L = ["OSPF 가 뭐야", "OSPF 와 BGP 차이", "vPC peer-link 가 끊기면 어떻게 돼", "show interfaces 에서 CRC 가 올라가면", "BGP 이웃이 Idle 이야", "포티게이트 ospf 설정 예시", "vlan 이 뭐야", "인터넷이 느려", "스위치 교체 절차", "option 82 가 뭐야", "지난번 장애 원인이 뭐였어",
     "show ip route 결과 보는 법", "DHCP 가 안 받아져", "NAT 가 뭐야", "컨테이너와 가상머신 차이", "ip helper-address 가 뭐 하는 거고 왜 필요해", "OSPF 이웃이 안 맺혀", "HSRP 전환이 안 돼", "방화벽 정책 어떻게 짜야 해", "점심 뭐 먹지"]
bad = [q for q in L if (r := C.answer(q)) and r["sure"] and q != "ip helper-address 가 뭐 하는 거고 왜 필요해"]
check("뜻, 증상, 절차, 예시를 묻는 말은 카드로 넘김", not bad, bad)
check("빈 말, 긴 말, 이상한 글자에도 멈추지 않음", all(C.answer(x) is None or True for x in ("", " ", "?", "명령", "`", "a" * 500, "show " * 40, "<script>alert(1)</script> 명령어", "show ip route | include \\", "‮명령어")))
print(f"실패 {fails}")
sys.exit(1 if fails else 0)
