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
       "9300 사양": "Catalyst 9300 사양", "9300L 스택 몇 대까지 돼": "Catalyst 9300L 사양", "fpr3110 ipsec 성능": "FPR3110 사양", "93180YC-FX3 포트 구성": "N9K-C93180YC-FX3 사양", "9800-40 ap 몇 대": "C9800-40 사양", "C9999-48P 사양": "C9999-48P 은(는) 사양표에 없습니다",
       "mds 9148t 사양": "MDS 9148T 사양", "c240 m7 사양": "UCSC-C240-M7 사양", "ISR4331 사양": "ISR4331 사양", "Nexus 9300 사양": "Nexus 9300 은 12가지", "asa 5506 처리량": "ASA5506-X 사양", "NCS 5504 사양": "NCS-5504 사양", "nexus 5548up 사양": "N5K-C5548UP 사양",
       "WS-C3560X-24P-S 사양": "Catalyst 3560-X 사양", "2960L-24PS 사양": "WS-C2960L-24PS-LL 사양", "3802i 사양": "AIR-AP3802I 사양", "csr1000v 사양": "Catalyst 8000V(가상 라우터) 사양", "asa5525 랑 fpr1120 비교": "ASA5525-X / FPR1120 사양 비교", "산업용 스위치 사양": "시스코 산업용 스위치 9가지",
       "WLC 5508 사양": "WLC 5508 은(는) 사양표에 없습니다"}
for q, t in ASK.items():
    r = SP.answer(q)
    ok(f"{q} → {t}", bool(r) and r["title"] == t, r and r["title"])
r = SP.answer("C9200L-48P-4X PoE 전력 얼마야")
ok("물은 항목이 맨 앞: PoE 전력", bool(r) and r["md"].startswith("- **PoE 전력") and "740W" in r["md"][:60], r and r["md"][:80])
ok("이어 묻기: 그럼 버퍼는?", "버퍼" in (SP.answer("그럼 버퍼는?", "C9300-48P 사양") or {"md": ""})["md"][:20])
L = SP.answer("시스코 48포트 PoE 10G 업링크 스위치 모델 뭐 있어")
ok("조건으로 찾기: 48포트, PoE, 10G", bool(L) and "C9200L-48P-4X" in L["md"] and "C9200L-48P-4G" not in L["md"] and "C9200L-48T" not in L["md"])
NOT = ["C9300-48P 스택 설정", "C9300-48P 업그레이드 방법", "vlan 1200 만들기", "포트 3110 열기", "mtu 9200 설정", "tcp 9300 포트가 뭐야", "1150 나누기 24", "9300 스위치가 뭐야", "ospf area 1010 설정", "BGP 이웃이 안 붙어", "tcp 5516 포트가 뭐야", "acl 881 설정", "포트 5508 열려 있어?", "ie 브라우저에서 안 열려"]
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
ok(f"덧붙인 명령 {n}개가 모두 읽히고 주제에 들어감", n > 4000 and not lost, lost[:5])
ok("설정 메뉴 이름이 모두 있음", not mode, sorted(mode))
bare = [r.cmd for r in O["iosxe"]["rows"] if not r.desc.strip()]
ok("설명이 빈 명령 없음", not bare, bare[:5])
CMD = {"show consistency-checker mcast l2m start all": "iosxe", "private-vlan isolated": "iosxe", "hw-module switch 2 upoe-plus": "iosxe", "link state group LSG1": "nxos", "changeto context CTX1": "asa", "wireless config validate": "wlc",
       "show l2vpn xconnect group XG1 detail": "iosxr", "acknowledge server 1/3": "ucs", "show acllog deny l3 pkt tenant TN1 vrf VRF1": "aci", "utils dbreplication runtimestate": "cucm", "show zone status vsan 10": "mds"}
for q, i in CMD.items():
    r = C.answer(q + " 가 뭐야")
    ok(f"{q} 를 설명함", bool(r) and r["sure"] and any(x.os == i for x in r["rows"]), r and r["title"])
TASK = {"ios xr 브리지 도메인 만드는 명령": "bridge-domain BD100", "xr smu 설치 명령": "install activate", "ucs 서버 재인식 명령": "acknowledge server", "cimc raid 만드는 명령": "create-virtual-drive", "aci 단말 위치 찾는 명령": "show endpoints", "mds 포트 채널 만드는 명령": "channel-group", "ftd 고가용성 상태 명령": "show high-availability config", "ise 서비스 재시작 명령": "application stop ise"}
for q, t in TASK.items():
    r = C.answer(q)
    ok(f"{q} → {t}", bool(r) and r["sure"] and t in r["rows"][0].cmd, r and [x.cmd for x in r["rows"][:3]])
print("실패", bad)
sys.exit(bool(bad))
