"""공식 명령 참고서 색인 점검. 모델을 쓰지 않음: python tests/test_cmdref.py"""
import os
import re
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("DATA_DIR", tempfile.mkdtemp())
os.environ.setdefault("ADMIN_PASSWORD", "Test-1234-abcd")
os.environ.setdefault("SECRET_KEY", "t" * 40)
sys.path.insert(0, str(ROOT / "backend"))
import app  # noqa: E402,F401
import cmdref as R  # noqa: E402
import cmds as C  # noqa: E402

bad = 0


def ok(name, cond, info=""):
    global bad
    bad += not cond
    print("PASS" if cond else "FAIL", name, "" if cond else f" → {info}")


n = R.stats()
lines = [(p.stem, x) for p in sorted(R.DIR.glob("*.txt")) for x in p.read_text(encoding="utf-8").splitlines() if x and x[0] not in "#@"]
ok(f"색인: 장비 {len(n)}종, 명령 {sum(n.values())}개를 한 줄도 빠뜨리지 않고 읽음", sum(n.values()) == len(lines) and sum(n.values()) > 40000, (len(lines), n))
ok("장비 이름이 모두 명령 사전에 있음", set(n) <= set(C.BOOK.load()), set(n) - set(C.BOOK.load()))
L = [e for x in R.IX.load().values() for e in x]
SRC = ("https://www.cisco.com/", "https://github.com/CiscoTestAutomation/genieparser", "https://github.com/YangModels/yang/")      # 공식 문서, Cisco pyATS, Cisco YANG 모델
ok("출처 주소는 모두 Cisco가 낸 곳", all(e.url.startswith(SRC) or not e.url for e in L), {e.url for e in L if e.url and not e.url.startswith(SRC)})
ok("<자리> 는 찾을 때 빼고 봄", any(e.cmd == "show bgp vrf <vrf> all neighbors <neighbor> received-routes" and "<vrf>" not in e.w for e in L))
for q, i, c in (("show bgp vrf default all neighbors 10.1.1.1 received-routes", "nxos", "received-routes"), ("show platform software fed switch active ifm mappings etherchannel", "iosxe", "ifm mappings etherchannel"), ("snmp-server enable traps stackwise new-master", "iosxe", "new-master"), ("errdisable recovery cause sfp-config-mismatch", "iosxe", "sfp-config-mismatch")):
    r = C.answer(q)
    ok(f"{q} 를 설명함", bool(r) and r["sure"] and r["rows"][0].os == i and c in r["rows"][0].cmd, r and r["md"][:200])
ok("모든 명령에 우리말 설명이 있음", all(e.desc.strip() for e in L))
ok("위험한 명령에 조심 표시", all(e.warn for e in L if re.match(r"(?:debug|erase|reload|format)\b", e.cmd, re.I)))

ONE = {"neighbor slow-peer detection 이 뭐야": "iosxe", "xlate per-session": "asa", "crypto ca trustpool policy": None, "ip sla responder twamp 가 뭐야": "iosxe", "nexus tahusd-reset 이 뭐야": "nxos", "mobility anchor 가 뭐야": None}
for q, i in ONE.items():
    r = C.answer(q)
    ok(f"{q} 를 설명함", bool(r) and r["sure"] and (not i or r["rows"][0].os == i), r and (r["title"], r["rows"][:1]))
r = C.answer("neighbor slow-peer detection 이 뭐야")
ok("공식 문서 링크가 붙음", r.get("ref", {}).get("u", "").startswith("https://www.cisco.com/"), r.get("ref"))
r = C.answer("show consistency-checker vacl extended ingress")
ok("앞부분만 치면 그것으로 시작하는 명령을 모두", r["sure"] and len(r["rows"]) == 3, r["md"][:200])
TASK = {"nxos hsrp 드문 명령": ("nxos", "hsrp"), "ios bgp 드문 명령": ("iosxe", "bgp"), "시스코 glbp 가중치 명령": ("iosxe", "glbp weighting"), "9800 urwb 명령어": ("wlc", "urwb"), "mds sme 명령어": ("mds", "sme"), "ios-xr 멀티캐스트 드문 명령": ("iosxr", "multicast")}
for q, (i, t) in TASK.items():
    r = C.answer(q)
    ok(f"{q} → {t}", bool(r) and r["sure"] and r["rows"][0].os == i and t in r["rows"][0].cmd, r and [x.cmd for x in r["rows"][:3]])
r = C.answer("ios bgp 명령어 알려줘")
ok("자주 쓰는 명령이 먼저 나오고 드문 명령은 단추로", r["kind"] == "topic" and any("드문 명령" in o["t"] for o in r["opts"]), r["opts"])
q = next(o["q"] for o in r["opts"] if "드문 명령" in o["t"])
ok(f"단추 '{q}' 를 누르면 목록이 나옴", (C.answer(q) or {}).get("rare") is True)
# 나서지 않아야 할 때: 사전에 이미 있는 명령, 명령이 아닌 말
for q in ("show ip route 가 뭐야", "show ip ospf neighbor", "conf t", "asa failover 명령어", "show vlan brief 를 주니퍼로", "sh ip int br"):
    r = C.answer(q)
    ok(f"{q}: 원래 사전이 답함", bool(r) and not r.get("rare"), r and r["title"])
for q in ("show ip route 안 나와", "점심 뭐 먹지", "OSPF 가 뭐야", "회선이 끊겼어", "enable", "a" * 5000, "show " * 800, "show ip " + "x-" * 90):
    r = C.answer(q)
    ok(f"{q[:20]}: 색인이 나서지 않음", not (r and r.get("rare")), r and r["title"])
C.warm()
t = time.time()
for q in ("ios bgp 드문 명령", "nxos vxlan 드문 명령", "show ip foo bar baz qux", "asa 인증서 드문 명령"):
    C.answer(q)
ok(f"빠름: 네 질문에 {time.time() - t:.2f}초", time.time() - t < 3)
print("실패", bad)
sys.exit(bool(bad))
