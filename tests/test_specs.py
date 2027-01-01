"""장비 사양표와 덧붙인 명령 파일 점검. 모델을 쓰지 않음: python tests/test_specs.py"""
import os
import re
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("DATA_DIR", tempfile.mkdtemp())
os.environ.setdefault("ADMIN_PASSWORD", "Test-1234-abcd")
os.environ.setdefault("SECRET_KEY", "t" * 40)
sys.path.insert(0, str(ROOT / "backend"))
import app  # noqa: E402,F401
import cmds as C  # noqa: E402
import specs as SP  # noqa: E402

bad = 0


def ok(name, cond, info=""):
    global bad
    bad += not cond
    print("PASS" if cond else "FAIL", name, "" if cond else f" → {info}")


B = SP.BOOK.load()
wrong = [(f["id"], m) for f in B.fam.values() for m, r in f["rows"].items() if len(r) != len(f["cols"])]
ok(f"사양표: 제품군 {len(B.fam)}개, 모델 {SP.stats()['sku']}개의 칸 수가 맞고 근거 주소가 있음", not wrong and all(f["url"].startswith("https://www.cisco.com/") and f["rows"] and f["at"] for f in B.fam.values()), wrong[:5])

ASK = {"C9300-48P 사양": "C9300-48P 사양", "9300-48p": "C9300-48P 사양", "c9300-48p-a 스펙 알려줘": "C9300-48P 사양", "9200L-48P 사양": "C9200L-48P-4G / C9200L-48P-4X 사양 비교", "C9300-48P 랑 C9200-48P 차이": "C9300-48P / C9200-48P 사양 비교",
       "9300 사양": "Catalyst 9300 사양", "9300L 스택 몇 대까지 돼": "Catalyst 9300L 사양", "fpr3110 ipsec 성능": "FPR3110 사양", "93180YC-FX3 포트 구성": "N9K-C93180YC-FX3 사양", "9800-40 ap 몇 대": "C9800-40 사양", "C9999-48P 사양": "C9999-48P 은(는) 사양표에 없습니다"}
for q, t in ASK.items():
    r = SP.answer(q)
    ok(f"{q} → {t}", bool(r) and r["title"] == t, r and r["title"])
r = SP.answer("C9200L-48P-4X PoE 전력 얼마야")
ok("물은 항목이 맨 앞: PoE 전력", bool(r) and r["md"].startswith("- **PoE 전력") and "740W" in r["md"][:60], r and r["md"][:80])
ok("이어 묻기: 그럼 버퍼는?", "버퍼" in (SP.answer("그럼 버퍼는?", "C9300-48P 사양") or {"md": ""})["md"][:20])
L = SP.answer("시스코 48포트 PoE 10G 업링크 스위치 모델 뭐 있어")
ok("조건으로 찾기: 48포트, PoE, 10G", bool(L) and "C9200L-48P-4X" in L["md"] and "C9200L-48P-4G" not in L["md"] and "C9200L-48T" not in L["md"])
NOT = ["C9300-48P 스택 설정", "C9300-48P 업그레이드 방법", "vlan 1200 만들기", "포트 3110 열기", "mtu 9200 설정", "tcp 9300 포트가 뭐야", "1150 나누기 24", "9300 스위치가 뭐야", "ospf area 1010 설정", "BGP 이웃이 안 붙어"]
got = [(q, r["title"]) for q in NOT if (r := SP.answer(q))]
ok("사양을 묻지 않은 말에는 나서지 않음", not got, got)

# '%+' 로 이어 붙인 명령 파일
O, lost, mode, dup = C.BOOK.load(), [], set(), []
n = 0
for p in sorted(C.DIR.glob("*+*.txt")):
    o, t = None, None
    for ln in p.read_text(encoding="utf-8").splitlines():
        if ln.startswith("%+ "):
            o = O.get(ln[3:].strip())
        elif ln.startswith("# ") and " | " in ln and o:
            t = ln.split(" | ")[0][2:].strip()
            if t not in o["topics"] or len(o["topics"][t]["words"]) < 3:
                lost.append((p.name, t))
        elif " :: " in ln and ln[0] != "#":
            n += 1
            if not (m := re.match(r"(?:\{(\w+)\} )?(.+?) :: !?(.+)$", ln)) or not o:
                lost.append((p.name, ln[:50]))
            elif m[1] and m[1] not in C.MODE:
                mode.add(m[1])
ok(f"덧붙인 명령 {n}개가 모두 읽히고 주제에 들어감", n > 1900 and not lost, lost[:5])
ok("설정 메뉴 이름이 모두 있음", not mode, sorted(mode))
bare = [r.cmd for r in O["iosxe"]["rows"] if not r.desc.strip()]
ok("설명이 빈 명령 없음", not bare, bare[:5])
CMD = {"show consistency-checker mcast l2m start all": "iosxe", "private-vlan isolated": "iosxe", "hw-module switch 2 upoe-plus": "iosxe", "link state group LSG1": "nxos", "changeto context CTX1": "asa", "wireless config validate": "wlc"}
for q, i in CMD.items():
    r = C.answer(q + " 가 뭐야")
    ok(f"{q} 를 설명함", bool(r) and r["sure"] and any(x.os == i for x in r["rows"]), r and r["title"])
print("실패", bad)
sys.exit(bool(bad))
