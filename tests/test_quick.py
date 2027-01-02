"""모델 없이 바로 답하는 네 가지 시험. 실행: python tests/test_quick.py
오타 이해(typo), 붙여 넣은 출력 읽기(readout), IP 계산(calc)과 설정 초안(draft), 되물으며 장애 좁히기(triage).
출력 예시(pastes.txt)는 직접 쓴 것이고, 여러 제조사의 실제 출력 1,201개로 맞춰 본 결과는 docs/VERIFICATION.md 에 있다.
"""
import collections
import ipaddress
import os
import random
import re
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.update(DATA_DIR=tempfile.mkdtemp(prefix="fo_quick_"), SECRET_KEY="t" * 48, ADMIN_PASSWORD="Adm1n!test-pass", SYSLOG_PORT="0", FLOW_PORT="0", SFLOW_PORT="0")
os.chdir(ROOT / "backend")
sys.path.insert(0, str(ROOT / "backend"))
import app  # noqa: E402,F401
import calc as CA  # noqa: E402
import draft as D  # noqa: E402
import kb as K  # noqa: E402
import quick as Q  # noqa: E402
import readout as R  # noqa: E402
import triage as T  # noqa: E402
import typo as TY  # noqa: E402

fails = 0


def check(name, cond, info=""):
    global fails
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  → {str(info)[:600]}"), flush=True)
    fails += 0 if cond else 1


def lines(f):
    return [l.rstrip("\n") for l in open(ROOT / "tests" / f, encoding="utf-8") if l.strip() and l[0] != "#"]


print("-- 오타")
TY.W.load()
for a, b in (("ospf 명렁어 알려줘", "명령어"), ("bgp가 머야", "뭐야"), ("bgp가 모야", "뭐야"), ("valn 만드는 법", "vlan"), ("이더체널 설정 예시", "이더채널"), ("ㅇ뭐ㅓ야 bgp", "뭐야 bgp"), ("ㅠ헤가 뭐야", "bgp"),
             ("라우딩 테이블 확인", "라우팅"), ("방화백 정책 보는 법", "방화벽"), ("opsf 이웃 확인", "ospf"), ("왜 않되", "안"), ("서브냇 계산", "서브넷"), ("trunck 포트 설정", "trunk")):
    r = TY.fix(a)
    check(f"{a} → {b}", b in r[0].lower(), r)
own = {q.strip() for f in ("ask_topics.txt", "ask_guide.txt", "ask_compare.txt", "ask_talk.txt", "ask_unseen.txt", "ask_unseen2.txt") for l in lines(f) for q in re.split(r"\s+/\s+", l.split("|")[0]) if q.strip()}
bad = [(q, r[1]) for q in own if (r := TY.fix(q))[1]]
check(f"제대로 쓴 질문 {len(own)}개는 거의 그대로 둠 (고친 것 {len(bad)}개)", len(bad) <= len(own) * 0.004, bad[:12])
for q in ("HQ-CORE-01 상태", "강아지가 뭐야", "모임 장소", "반이중이 뭐야", "토폴로지가 뭐야", "iPhone 와이파이", "데이터시트 어디 있어"):
    check(f"멀쩡한 말은 그대로: {q}", TY.fix(q) == (q, []), TY.fix(q))
check("장비 이름은 고치지 않음", TY.fix("DAJEON 스위치", {"DAJEON"})[1] == [], TY.fix("DAJEON 스위치", {"DAJEON"}))
check("붙여 넣은 글은 건드리지 않음", TY.fix("valn\nvaln") == ("valn\nvaln", []))

print("-- 붙여 넣은 출력")
S = [b for f in ("pastes.txt", "pastes2.txt") for b in re.split(r"^=== ", (ROOT / "tests" / f).read_text(encoding="utf-8"), flags=re.M)[1:]]
for b in S:
    h, body = b.split("\n", 1)
    n, want, no = (x.strip() for x in (h + " ").split("|"))
    r = R.read(body.rstrip("\n"))
    t = r["title"] + r["md"] if r else ""
    miss = [w for w in re.split(r"\s+/\s+", want) if w and w not in t]
    check(f"{n}: {r['title'] if r else '못 읽음'}", r and not miss and not (no and no in t), (miss, t[:400]))
    check(f"{n}: 예시 주소가 남은 명령 없음", not re.search(r"`[^`]*(?:203\.0\.113\.1|10\.20\.0\.10|10\.10\.20\.15)\b[^`]*`", t) or any(x in body for x in ("203.0.113.1", "10.20.0.10", "10.10.20.15")), t[-400:])
bad = [q for q in own if Q.paste(q)]
check(f"보통 질문 {len(own)}개를 출력으로 착각하지 않음", not bad, bad[:5])
t0 = time.time()
Q.paste("\n".join(f"Gi1/0/{i}   USER-{i}  connected  {i}  a-full a-1000 10/100/1000BaseTX" for i in range(1, 260)))
for x in ("a" * 20000, "1.1.1.1 " * 2500, "\n" * 19000, "% " * 9000, "#" * 20000, "Gi1/0/1 " * 2400 + "\n" * 5, " " * 19990 + "x", "interface " * 1900 + "\nshow\n"):
    Q.is_paste(x), Q.paste(x)
check(f"이상한 긴 글도 빨리 끝남 ({time.time() - t0:.1f}초)", time.time() - t0 < 8)

check("한 줄로 이어 붙은 출력도 읽음", "10.1.1.2" in (Q.paste("Neighbor V AS MsgRcvd MsgSent TblVer InQ OutQ Up/Down State/PfxRcd 10.1.1.2 4 65001 0 0 1 0 0 never Active 이거 왜 이래") or {}).get("md", ""))
check("오류 문구의 뜻을 묻는 말은 출력이 아님", Q.paste("no matching key exchange method 오류가 뭐야") is None)

print("-- 계산")
for q, w in (("192.168.10.77/27 네트워크 주소", ("192.168.10.64", "192.168.10.95", "192.168.10.65")), ("10.10.20.0/24를 4개로 나눠줘", ("10.10.20.64/26", "10.10.20.192/26")), ("255.255.255.192가 몇 비트", ("/26",)),
             ("호스트 50대면 서브넷 뭐", ("/26",)), ("255.255.255.0", ("/24",)), ("/27", ("30개",)), ("10.10.10.1", ("사설",)), ("10.1.0.0/24부터 10.1.3.0/24까지 하나로 요약하면", ("10.1.0.0/22",)), ("192.168.1.10/26이랑 192.168.1.70/26 같은 대역이야?", ("다른",))):
    r = CA.answer(q)
    check(q, r and all(x in r["title"] + r["md"] for x in w), r)
rnd, bad = random.Random(1), []
for _ in range(1500):
    p = rnd.randint(8, 30)
    i = ipaddress.ip_interface(f"{rnd.randint(1, 223)}.{rnd.randint(0, 255)}.{rnd.randint(0, 255)}.{rnd.randint(0, 255)}/{p}")
    r = CA.answer(f"{i} 네트워크 주소랑 브로드캐스트 알려줘")
    n = i.network
    if not r or not all(str(x) in r["md"] for x in (n.network_address, n.broadcast_address, n[1], n[-2])):
        bad.append(str(i))
check("무작위 주소 1,500개 계산이 파이썬 ipaddress 와 같음", not bad, bad[:5])


print("-- 설정 초안")
def drafts(f):
    out, n = [], 0
    for l in lines(f):
        q, w = (x.strip() for x in l.split(" | ", 1))
        n += 1
        r = D.answer(q)
        if w in ("NONE", "STOP"):
            g = r is None if w == "NONE" else bool(r and "만들 수 없" in r["title"])
        else:
            t, p, g = r.get("text", "") if r else "", 0, bool(r)
            for x in w.split(" / "):
                p = 0 if x.strip().startswith(("interface ", "vlan ")) else p
                i = t.find(x.strip(), p)
                if i < 0:
                    g = False
                    break
                p = i
        if not g:
            out.append((q, w, r and (r.get("text") or r["md"])[:200]))
    return n, out


for f in ("drafts.txt", "drafts2.txt"):
    n, bad = drafts(f)
    check(f"{f}: 요청 {n}개의 설정이 정답과 같음", not bad, bad[:3])


def made(rnd):      # 무작위 요청과 정답
    A, P = dict(vlan=set(), acc={}, trk={}, svi={}, rt=None, off=set()), []
    pk, rg = rnd.choice, lambda a, b: f"{a}번" if a == b else rnd.choice([f"{a}~{b}번", f"{a}번부터 {b}번까지", f"{a} - {b}", f"{a}번에서 {b}번"])
    vs = sorted(rnd.sample([10, 20, 30, 40, 50, 60, 70, 99, 100, 110, 200, 300], rnd.randint(1, 4)))
    V, li = pk(["VLAN", "vlan"]), lambda L: pk([",", ", ", " "]).join(map(str, L))
    if rnd.random() < 0.8:
        A["vlan"] |= set(vs)
        P.append(pk([f"{V} {li(vs)} 만들고", f"{V} 번호 {li(vs)} 추가하고", f"{V} {' 이랑 '.join(map(str, vs))} 생성하고"]))
    p, ps = 1, []
    for v in rnd.sample(vs, rnd.randint(0, len(vs))):
        a, b = p, min(p + pk([0, 3, 5, 7]), 20)
        if a > 20:
            break
        p = b + 1
        A["acc"].update({x: v for x in range(a, b + 1)})
        ps.append(pk([f"{rg(a, b)}은 {V} {v}", f"{rg(a, b)} 포트는 {V} {v}", f"포트 {rg(a, b)}은 {V} {v}", f"{V} {v}은 {rg(a, b)} 포트", f"{v}번 {V}은 {rg(a, b)} 포트", f"{rg(a, b)} 포트에 {V} {v}"]))
    if ps:
        P.append(", ".join(ps) + ("로 하고" if ps[-1].endswith("포트") else "으로 설정하고"))
    if rnd.random() < 0.5:
        t, al = pk([23, 24, 48]), sorted(rnd.sample(vs, rnd.randint(1, len(vs))))
        A["trk"][t] = set(al)
        P.append(pk([f"{t}번 포트를 트렁크로 하고 {V} {li(al)}만 허용하고", f"{t}번은 트렁크로 {V} {li(al)} 허용하고", f"Gi1/0/{t}를 트렁크로 만들고 허용 {V}은 {li(al)}로 하고", f"{t}번 포트 트렁크로 잡고 {li(al)}만 통과시키고"]))
    if rnd.random() < 0.4:
        v = pk(vs)
        A["svi"][v] = f"10.{rnd.randint(1, 9)}.{v % 250}.1/24"
        A["vlan"].add(v)
        P.append(pk([f"{V} {v} 게이트웨이는 {A['svi'][v]}로 하고", f"{V} {v}에 {A['svi'][v]} 넣고"]))
    if rnd.random() < 0.3:
        A["rt"] = f"10.0.0.{rnd.randint(1, 250)}"
        P.append(f"기본 경로는 {A['rt']}로 하고")
    if not P:
        return made(rnd)
    s = " ".join(P)
    for a, b in (("하고", "해줘"), ("만들고", "만들어줘"), ("넣고", "넣어줘"), ("시키고", "시켜줘")):
        if s.endswith(a):
            s = s[:-len(a)] + b
            break
    return s, A


rnd, C, ex = random.Random(20), collections.Counter(), []
for _ in range(2500):
    q, A = made(rnd)
    r = D.answer(q)
    if not r or "req" not in r:
        C["못 만듦"] += 1
        ex.append(q)
        continue
    x = r["req"]
    P = lambda L: {n for p in L for n in range(p[1], p[2] + 1)}
    G = dict(vlan=set(x.vlan), acc={n: a["vlan"] for a in x.access for n in P(a["ports"])}, trk={n: set(t["vlans"]) for t in x.trunk for n in P(t["ports"]) or {0}}, svi={s["vlan"]: "%s/%s" % s["ip"] for s in x.svi}, rt=x.route[0]["nh"] if x.route else None, off=P(x.off))
    k = "맞음" if A == G else "틀렸다고 알림" if x.miss or x.ask else "틀렸는데 알리지 않음"
    C[k] += 1
    if k != "맞음":
        ex.append((k, q))
check(f"무작위 요청 2,500개: {dict(C)}", C["맞음"] == 2500, ex[:3])
r = D.answer("24번을 업링크로 쓸 거니까 트렁크로 하고 나머지는 VLAN 10으로 해줘")
check("알아듣지 못한 부분은 따로 적음", "알아듣지 못한 부분" in r["md"] and "나머지" in r["md"], r["md"][:300])
bad = [(q, r["title"]) for q in own if (r := D.answer(q))]
check(f"보통 질문 {len(own)}개에 설정을 만들어 내지 않음", len(bad) <= 2, bad[:5])
r = Q.answer("화웨이로도 해줘", prev="24번 포트를 트렁크로 하고 VLAN 10,20 허용해줘")
check("이어서 '화웨이로도 해줘'", r and "Huawei" in r["title"] and "port link-type trunk" in r["md"], r)

print("-- 장애 좁히기")
check("물음, 결론, 명령, 카드가 모두 이어져 있음", not T.check(), T.check()[:8])
D0, ends, ways = T.load(), set(), 0


def walk(w):
    global ways
    r = T.show(w)
    if w.end:
        ways += 1
        ends.add(w.end["id"])
        assert "의심되는 순서" in r["md"] and r["end"], w.key()
        return
    T.show(w, help_=True), T.show(w, every=True)
    for i, o in enumerate(w.q["opts"]):
        n = T.read(T.step(w.key(), o["t"])["diag"])
        assert n.path[:len(w.path) + 1] == w.path + [i], (w.key(), o["t"], n.key())
        walk(T.Walk(w.root, w.path + [i]))


for k in D0:
    walk(T.Walk(k, []))
check(f"보기를 누르는 모든 길 {ways}개가 결론 {len(ends)}개에 닿음", len(ends) == sum(len(d["end"]) for d in D0.values()))
for f in ("triage.txt", "triage2.txt", "triage3.txt"):
    n, bad = 0, []
    for l in lines(f):
        a, q, w = [x.strip() for x in (l + " ").split(" | ")][:3]
        n += 1
        if a[0] == "=":
            if (T.match(q) or "-") != a[2:]:
                bad.append((a, q, T.match(q)))
            continue
        W, r = T.read(a), T.step(a, q)
        x = T.read(r["diag"]) if r else None
        got = x.said[len(W.said)][1] if x and len(x.said) > len(W.said) else "?"
        if not got.startswith(w):
            bad.append((a, q, w, got))
    check(f"{f}: 말로 답한 것 {n}개를 알아들음", not bad, bad[:5])
r = T.start("3층만 인터넷이 안 되는데 ip는 잘 받아와")
check("한 문장에 여러 가지를 말하면 이미 답한 것은 묻지 않음", r and r["diag"] == "net|1,1||" and "게이트웨이로 핑" in r["md"], r)
e = T.step(r["diag"], "핑은 안 돼")
check("결론에 의심 순서와 명령", e["end"] and "업링크" in e["md"] and "show interfaces trunk" in e["md"], e["md"][:300])
x = T.step(e["diag"], "Nexus 명령으로 보기")
check("결론의 명령을 다른 장비로", x and "(Nexus)" in x["md"] and x["title"] == e["title"], x)
x = T.step(e["diag"], "뒤로")
check("뒤로 가면 앞 물음", x and x["diag"].startswith("net|1,1|") and not x["end"], x)
check("결론 뒤의 새 질문은 새 질문으로", T.step(e["diag"], "BGP가 뭐야") is None)
check("모르겠다고 하면 확인 방법", "ipconfig" in T.step("net|1||", T.NONE)["md"])
check("묻지 말고 답만", "남은 후보" in T.step("net|||", T.LIST)["md"])
for bad in ("", "x", "net|1|rm -rf|", "../../etc|1||", None, 123, "net|" + "0," * 200 + "0||"):
    check(f"이상한 표식은 버림: {str(bad)[:24]!r}", T.read(bad) is None)
check("범위를 벗어난 번호에서 멈춤", T.read("net|0,0,0,9||").path == [0, 0], T.read("net|0,0,0,9||").path)
r = Q.paste((ROOT / "tests" / "pastes.txt").read_text(encoding="utf-8").split("=== ospf")[1].split("\n", 1)[1].split("===")[0], "net|1,1||")
check("좁히던 중에 출력을 붙여 넣으면 읽어 주고 이어서 물음", r and "이어서 여쭤보겠습니다" in r["md"] and r["diag"] == "net|1,1||" and not r["end"], r)
check("인사나 '뭐 할 수 있어' 에는 할 수 있는 일", all((Q.answer(x) or {}).get("kind") == "help" for x in ("안녕하세요", "너 뭐 할 수 있어?", "고마워", "도움말")) and all((Q.answer(x) or {}).get("kind") != "help" for x in ("OSPF 뭐 할 때 써", "안녕 bgp가 뭐야")))
r = Q.answer("스패닝트리", "net|1||")
check("좁히던 중에 다른 주제를 말하면 놓아줌", r is None, r)
print("-- 값 채우기, 고르기, 계산, 추천")
import recipes as RC  # noqa: E402

for q, want in (("bgp as 65010 이웃 198.51.100.9 as 64500 설정", ("65010", "198.51.100.9", "64500")), ("eigrp 200 으로 172.16.0.0/16 광고", ("autonomous-system 200", "172.16.0.0 0.0.255.255")), ("ntp 서버 10.9.9.9 로 설정", ("10.9.9.9",))):
    r = RC.valued(q)
    check(f"말한 값을 설정에 넣음: {q}", r and all(w in r["md"] for w in want), (r or {}).get("md", "")[:400])
for q, want in (("172.16.0.0/16 에 /24 몇 개 나와", "**256개**"), ("/22 안에 /27 몇개", "**32개**"), ("싱글모드 10km 커넥터 2개 손실 몇 dB", "6.5 dB"), ("200명 사무실 ip 대역 어떻게 나눠", "10.10.0.0/")):
    r = CA.answer(q)
    check(f"계산: {q}", r and want in r["md"], (r or {}).get("md", "")[:300])
check("읽는 글이 길어도 느려지지 않음", (lambda t: (R.looks("가" * 8000), R.looks("1a" * 4000), time.time() - t)[2])(time.time()) < 1.5)
print("실패", fails)
sys.exit(1 if fails else 0)
