"""설정서와 장애 대응서: 기술 하나를 장비 하나에 처음부터 끝까지 (모델을 쓰지 않음)

  "애니캐스트 게이트웨이 설정 명령어"   → 칠 순서대로의 설정 전체, 확인 명령과 보여야 하는 것, 조심할 것, 되돌리기
  "ospf 이웃이 안 맺어져"            → 볼 순서, 나오는 글자마다의 뜻과 할 일, 장비별 고치는 명령
  "주니퍼는?", "확인은?", "안 되면?"   → 앞에서 말한 기술을 기억했다가 한 가지만 바꿔서
  "아니 그게 아니라 설정 명령어"       → 고쳐 묻는 말로 듣고, 방금 보여 준 카드는 다시 내지 않음

파일: knowledge/recipes/*.txt, knowledge/scenarios/*.txt. 쓰는 법은 각 파일의 첫 줄에 있음
"""
from __future__ import annotations

import math
import re
import threading
import time

import cmds as C
import fillin as FI
import gloss as G
import kb as K

RDIR, SDIR = K.KDIR / "recipes", K.KDIR / "scenarios"
GROUP = {"01-switching": "스위칭", "02-routing": "라우팅", "03-dc": "이중화와 데이터센터", "04-access": "접속과 보안", "05-manage": "장비 관리", "06-firewall": "방화벽과 VPN", "07-wan": "회선, MPLS, 멀티캐스트, QoS", "08-wireless": "무선과 부하분산", "09-more": "더 많은 기술", "10-extra": "세부 조절과 작업", "11-lb": "부하분산(L4, L7)", "13-daily": "자주 하는 작업",
         "01-lan": "내부망과 무선", "02-wan": "회선과 라우팅", "03-sec": "방화벽, VPN, 보안", "04-more": "그 밖의 상황", "05-extra": "더 자주 묻는 상황"}
HASH = {"junos", "srx", "fortios", "panos", "huawei", "h3c", "linux", "windows", "checkpoint", "f5", "exos", "fos", "mikrotik", "aoss"}      # 설명 줄을 # 로 적는 장비
SHOWN = {"set": "설정", "chk": "확인 명령", "undo": "되돌리기", "fail": "장애 대응"}
WORD = {"init": "", "portcfg": "", "harden": "", "backup": "명령", "upgrade": "명령", "factory": "명령", "capture": "명령", "pwrecovery": "순서"}      # 제목에 '설정' 이 어울리지 않는 것
KIN = {"srx": "junos", "wlc": "iosxe", "mds": "nxos"}      # 물은 장비의 것이 없으면 명령이 같은 장비의 것
# 어느 장비의 말인지 이름만으로 알 수 있는 것
HINT = {"nxos": "vpc|브이피씨|버추얼 ?포트채널|ethanalyzer|fabric forwarding|nx-?api|peer-?keepalive|copp profile", "junos": "virtual chassis|버추얼 ?섀시|irb|ae ?인터페이스|virtual-gateway-address|routing-instance|rpm probe|mc-lag|mclag", "huawei": "eth-trunk|이스트렁크|vlanif|istack|vpn-instance|m-lag|dldp",
        "h3c": "irf|bridge-aggregation", "aoscx": "vsx|vsf|active-gateway", "eos": "varp|ip address virtual|eapi|mlag|엠랙", "fortios": "fgcp|vdom|브이돔|link-monitor|forticlient|포티클라이언트|sniffer|스니퍼|advpn|virtual ?wan", "panos": "globalprotect|글로벌프로텍트|vsys|pbf|zone protection",
        "asa": "anyconnect|애니커넥트|secure client|failover|페일오버|security-level|nameif|packet-tracer", "srx": "chassis cluster|섀시 ?클러스터|reth", "checkpoint": "clusterxl|cphaprob", "iosxe": "dmvpn|nhrp|stackwise|스택와이즈|svl|ip helper|monitor capture|epc|etherchannel|이더채널|vtp|eigrp",
        "linux": "tcpdump|masquerade|마스커레이드|keepalived", "iosxr": "bundle-ether|route-policy", "mds": "zoneset|조닝|vsan", "f5": "ltm|tmsh", "alteon": "알테온|라드웨어"}


JOSA_ = r"(?:이랑|에서는|에서|으로|부터|까지|들이|들은|이|가|은|는|을|를|도|의|에|로|랑|과|와|만|끼리|들)"
_SETW = re.compile(r" ?(?:설정|구성|만들기|추가|켜기|생성)")      # 이름의 길이를 견줄 때는 뺌. '재택 vpn 설정' 에서 'vpn 설정' 이 '재택 vpn' 을 이기지 않게


class Book:
    def __init__(self):
        self.lock, self.stamp, self.seen = threading.Lock(), None, 0.0
        self.r: dict = {}      # 설정서
        self.s: dict = {}      # 장애 대응서
        self.names: list = []      # [(식, 이름, id)] 긴 이름부터
        self.signs: list = []      # [(식, 이름, id, 고장 말이 들어 있나)]

    def load(self):
        if self.stamp and time.monotonic() - self.seen < 1:
            return self
        self.seen = time.monotonic()
        st = tuple((p.name, p.stat().st_mtime_ns) for d in (RDIR, SDIR) for p in sorted(d.glob("*.*")))
        if st != self.stamp:
            with self.lock:
                if st != self.stamp:
                    self.r, self.s = _recipes(), _scenes()
                    p = RDIR / "covers.map"
                    self.cover = {w for ln in (p.read_text(encoding="utf-8").splitlines() if p.exists() else []) if not ln.startswith("#") for w in ln.split()}
                    self.names = sorted(((_rx(_flat(a)), _flat(a), i) for i, x in self.r.items() for a in (x["name"], *x["al"])), key=lambda y: (-len(_SETW.sub("", y[1])), -len(y[1])))
                    self.signs = sorted(((_rx(_canon(a)), _canon(a), i, bool(BROKE.search(_canon(a)))) for i, x in self.s.items() for a in (x["name"], *x["al"])), key=lambda y: (y[1].startswith("장애"), -len(y[1].replace("장애", "").strip())))      # '장애 대응' 만 적은 이름은 맨 나중에
                    self.loose = sorted(((tuple(dict.fromkeys(_bits(a))), a, i) for _, a, i in self.names if len(set(_bits(a))) > 1), key=lambda y: -len(_SETW.sub("", y[1])))
                    self.marks = list(dict.fromkeys((tuple(sorted(set(_bits(a)))), i) for _, a, i, _ in self.signs if not a.startswith("장애")))
                    n: dict = {}
                    for bits, i in self.marks:
                        for b in bits:
                            n.setdefault(b, set()).add(i)
                    self.rare = {b: math.log(1 + 2 * len(self.s) / len(v) ** 1.3) for b, v in n.items()}      # 여러 대응서에 나오는 낱말일수록 작게
                    self.text = {i: _flat(" ".join([x["name"], *x["al"], x["desc"], *(l for v in x["v"].values() for l in [*v["cfg"], *v["tip"], *(d for _, d in v["chk"])])])) for i, x in self.r.items()}
                    self.text |= {i: _canon(" ".join([x["name"], *x["al"], x["first"], *(y for st in x["steps"] for row in st["see"] for y in row), *(t for st in x["steps"] for t in [st["t"], *st["out"]])])) for i, x in self.s.items()}
                    self._vectors()
                    self.stamp = st
        return self

    def _vectors(self):
        """하고 싶은 일로 묻는 말(says.map)과 이름들을 글자 두 개씩 끊어 둠. 똑같은 낱말이 아니어도 가까운 것을 찾으려고"""
        p = RDIR / "says.map"
        say = [(i.strip(), a.strip()) for ln in (p.read_text(encoding="utf-8").splitlines() if p.exists() else []) if ":" in ln and not ln.startswith("#") for i, _, r in [ln.partition(":")] for a in r.split("|")]
        q = RDIR / "like.map"
        like = {c: i.strip() for ln in (q.read_text(encoding="utf-8").splitlines() if q.exists() else []) if ":" in ln and not ln.startswith("#") for i, _, r in [ln.partition(":")] for c in r.split()}
        self.like = {"base:" + c: i for c, i in like.items() if i in self.r or i in self.s}      # 카드 → 같은 것을 다루는 설정서나 대응서
        ask = K.KDIR / "asks.txt"
        for ln in ask.read_text(encoding="utf-8").splitlines() if like and ask.exists() else []:
            a, _, c = ln.partition("|")
            c = c.split()
            if not ln.startswith("#") and c:      # 짝이 없는 카드의 예시 질문도 함께. 설정서보다 그 카드가 더 가까우면 카드에 양보
                say += [(like.get(c[0]) or "base:" + c[0], x.strip()) for x in a.split(" / ") if x.strip()]
        docs = [(i, a) for i, a in say if i in self.r or i in self.s or i.startswith("base:")] + [(i, a) for D in (self.r, self.s) for i, x in D.items() for a in (x["name"], *x["al"])]
        docs = [(i, a, g) for i, a in docs for g in [_grams(_plain(a))] if g]
        G = [(i, g) for i, _, g in docs]
        n: dict = {}
        for _, g in G:
            for t in g:
                n[t] = n.get(t, 0) + 1
        self.idf = {t: math.log(1 + len(G) / v) * (1.5 if t.isascii() else 1) for t, v in n.items()}      # ospf, vrf 같은 이름은 더 무겁게
        self.vec, self.at, self.all = [], {}, {}
        v2 = sorted(self.idf.values())
        self.mid, self.enough = v2[len(v2) // 2], 3 * v2[len(v2) // 2] ** 2      # 겹친 말이 너무 적으면 다 들어 있어도 낮게
        for j, (i, g) in enumerate(G):
            self.vec.append((i, sum(self.idf[t] ** 2 for t in g) or 1.0, docs[j][1]))
            self.all.setdefault(i, set()).update(g)
            for t in g:
                self.at.setdefault(t, []).append(j)


# ---------------------------------------------------------------- 파일 읽기
def _head(ln: str, n: int) -> list[str]:
    return ([x.strip() for x in ln[2:].split("|")] + [""] * n)[:n]


def _csv(s: str) -> list[str]:
    return [x.strip() for x in s.split(",") if x.strip()]


def _recipes() -> dict:
    out: dict = {}
    for p in sorted(RDIR.glob("*.txt")):
        x = v = None
        for ln in p.read_text(encoding="utf-8").splitlines():
            if ln.startswith("= "):
                i, name, al, desc, need, fail = _head(ln, 6)
                x, v = {"id": i, "name": name, "al": _csv(al), "desc": desc, "need": _csv(need), "fail": fail, "g": p.stem, "v": {}}, None
                out[i] = x
            elif re.match(r"\+ [a-z0-9]+$", ln):      # 앞 파일에 있는 설정서에 장비를 더함
                x, v = out[ln[2:].strip()], None
            elif x is None:
                continue
            elif re.match(r"@ [a-z0-9]+$", ln):      # 설정 안의 '@  IN SOA' 와 다름
                v = x["v"][ln[2:].strip()] = {"cfg": [], "chk": [], "undo": [], "tip": []}
            elif v is not None and ln.strip():
                if ln.startswith("? "):
                    c, _, d = ln[2:].partition(" :: ")
                    v["chk"].append((c.strip(), d.strip()))
                elif ln.startswith("~ "):
                    v["undo"].append(ln[2:])
                elif ln.startswith("* "):
                    v["tip"].append(ln[2:].strip())
                else:
                    v["cfg"].append(ln)
    return out


def _scenes() -> dict:
    out: dict = {}
    for p in sorted(SDIR.glob("*.txt")):
        x = st = None
        for ln in p.read_text(encoding="utf-8").splitlines():
            if ln.startswith("= "):
                i, name, al, rel = _head(ln, 4)
                x = {"id": i, "name": name, "al": _csv(al), "rel": _csv(rel), "g": p.stem, "first": "", "steps": [], "after": "", "again": [], "hand": ""}
                st = None
                out[i] = x
            elif x is None:
                continue
            elif ln.startswith(". "):
                x["first"] = ln[2:]
            elif re.match(r"# \d", ln):
                st = {"t": re.sub(r"^# \d+\. ", "", ln), "cmd": [], "out": [], "see": [], "fix": []}
                x["steps"].append(st)
            elif st is None:
                continue
            elif ln.startswith("$ "):
                o, _, c = ln[2:].partition(" ")
                st["cmd"].append((o, c))
            elif ln.startswith("<"):
                st["out"].append(ln[2:])
            elif ln.startswith("> "):
                st["see"].append(([y.strip() for y in ln[2:].split(" => ")] + ["", ""])[:3])
            elif ln.startswith("% "):
                st["fix"].append((ln[2:].strip(), []))
            elif ln.startswith("+ "):
                x["after"] = ln[2:]
            elif ln.startswith("* "):
                x["again"].append(ln[2:])
            elif ln.startswith("& "):
                x["hand"] = ln[2:]
            elif st["fix"] and ln.strip():
                st["fix"][-1][1].append(ln)
    return out


# ---------------------------------------------------------------- 말 알아듣기
JOSA = r"(?:이랑|에서는|에서|으로|이|가|은|는|을|를|도|의|에|로|랑|과|와|만|끼리)?"
BROKE = re.compile(r"(?:자꾸|계속|수시로) ?\S{0,8}(?:바뀌|바뀜|변해|변함|떨어|죽|꺼|나가|리셋|재부팅)|안됨|안켜짐|안열림|안먹힘|안막힘|안 |끊|다운|down|실패|fail|오류|에러|error|장애|높|부족|죽|멈|느려|느림|반복|왔다갔다|못|없|이상|충돌|중복|막힘|고장|사라|날아|겹|만료|경고|의심|둘 다|깜빡|꺼|닫|가득|풀$|폭주|초과|고갈|분리|빠짐|갈라|이중|공격|감염|당함|violation|mismatch|expired|leak|crash|크래시|poor|no-proposal|no proposal|idle|exstart|sync|플랩|플래핑|flap|문제|불일치|바뀜|변경|가짜|rogue|엉뚱|notconnect|169|마비|저절로재부팅|provision|suspend|runts|giants|재계산|과부하|cpu 100|누수|conserve|컨서브|불량|틀림|버벅|뜨거|약해|간섭|비었|초기화됨|unreachable|no route|no matching|duplicate|꽂음|받음|품질|들림|타임아웃|timeout|denied|refused|429|50[234]")
SOLVE = re.compile(r"해결|대응|조치|찾는|잡는|원인|이유|왜|어떻게|어떡|났|발생|생겼|의심|고치|복구|순서|절차|시나리오|멈추|막는")
_NO = re.compile(r"(?<![가-힣])안\s*(?:되|돼|됨|된|될|됐|맺|붙|올라|보여|보이|보임|보인|나와|나오|나옴|가|갑|간|잡|들어|떠|뜨|뜸|넘어|살|통|묶|이뤄|오름|옴|와|받아|받음|풀|쌓|맞|생[겨기긴김]|만들어)[가-힣]*")
_ADV = re.compile(r"(?<![가-힣])(?:자꾸|자주|계속|갑자기|또|전혀|아예|잘|그냥|막|어제부터|오늘|방금|지금|아까부터|요즘|가끔|매번|혹시|근데|그런데|그럼|그러면|이제|저희|우리|회사|제가|저는|서로|제대로|도저히|진짜|정말|완전|일단|좀)(?![가-힣])")
# 묻는 뜻
_CHK = re.compile(r"확인|조회|점검|검증|상태|보는|보려|볼 ?때|봐야|보고 ?싶|verify|check|\bshow\b|디스플레이|잘 ?됐는지|됐는지|되는지", re.I)
_UNDO = re.compile(r"삭제|지우|지울|제거|되돌|해제|없애|원복|롤백|취소|끄는|끄려|remove|delete|undo|rollback", re.I)
_SET = re.compile(r"설정|구성|셋팅|세팅|컨피그|config|만드는|만들|생성|추가|켜는|켜려|켜기|활성|적용|넣는|넣으|넣기|거는|걸기|걸려|잡는 ?법|구축|묶기|나누기|맞추기|보내기|막기|고정|등록|연동|절차|순서|처음부터|뭐 ?(?:쳐|치|입력)|(?:하는|거는) ?(?:법|거)|[가-힣](?:는|은|을)? ?법(?:$| )|방법|예시|예제|템플릿|어떻게 ?(?:해|하|넣|만들|켜|걸|짜|추가|잡|열|묶|나눠)|하는 ?(?:법|방법)|하는거|setup|enable|example", re.I)
_WHAT = re.compile(r"어떻게 ?(?:뽑|정해[지져]|결정|선출|동작|작동|돌아가|배우|알아[내채])|왜 ?(?:있|생기|생겨|줄[어]|늘[어]|안 ?좋)|뭐야|선택 ?순서|뭐뭐|뭐지|뭔지|뭔가|뭐임|뭐예요|뭐에요|무엇|무슨|뜻|의미|차이|비교|개념|원리|이란|장단점|언제 ?(?:써|쓰)|왜 ?(?:써|쓰|필요|나누기|묶기|막기|두|해야|하는)|어떻게 ?(?:돼|되(?!돌|게))|(?<![안됨])(?<!되)면(?:$| ?(?:어떻게|뭐가|무슨))|하는 ?일|종류|vs|뭐가 ?(?:좋|나)|기본값|(?:개수|길이|크기|최대) ?제한|제한이? ?(?:있|몇|얼마)|한계|공부|자격증")
# 남아도 되는 말
_FILL = re.compile(r"^(?:잘|나서|등록\S*|뭘\S*|그래서|끝나고|나중에|됐\S*|자체\S*|제대로|알려\S*|가르쳐\S*|보여\S*|써\S*|적어\S*|짜\S*|줘\S*|주세요|달라\S*|부탁\S*|전체\S*|전부\S*|모두\S*|모든|다|싹|좀|꼼꼼\S*|자세\S*|정확\S*|순서\S*|절차\S*|방법\S*|법\S*|하는\S*|하려\S*|하고|싶\S*|해\S*|해줘\S*|할|한|했\S*|하\S{0,3}|하기|하면|기본\S*|간단\S*|예\S{0,2}|명령\S*|커맨드\S*|커멘드\S*|설정\S*|구성\S*|세팅\S*|셋팅\S*|컨피그\S*|장비\S*|스위치\S*|라우터\S*|방화벽\S*|에서\S*|로|용\S{0,2}|버전\S*|어떻게\S*|어케\S*|뭐\S{0,3}|뭔\S*|있\S{0,4}|되\S{0,4}|됨|돼\S*|된\S{0,2}|것\S*|거\S{0,3}|걸\S{0,2}|말\S{0,4}|이\S?|그\S?|저\S?|요|네\S*|는데\S*|인데\S*|cli|commands?|cmd|config\S*|configure|setup|set|example\S*|how|to|the|for|on|in|of|please|"
                   r"확인\S*|상태\S*|조회\S*|점검\S*|검증\S*|보는\S*|보려\S*|볼|때\S*|show|verify|check|삭제\S*|지우\S*|제거\S*|되돌\S*|해제\S*|원복\S*|취소\S*|끄\S*|켜\S*|만드\S*|만들\S*|생성\S*|추가\S*|활성\S*|적용\S*|넣\S*|거는\S*|걸\S*|구축\S*|템플릿\S*|처음\S*|부터|끝까지|시작\S*|enable|remove|delete|"
                   r"안됨\S*|왜\S*|원인\S*|해결\S*|대응\S*|조치\S*|시나리오\S*|문제\S*|장애\S*|났\S*|발생\S*|생겼\S*|생기\S*|경우\S*|상황\S*|찾\S*|고치\S*|복구\S*|도와\S*|어떡\S*|큰일\S*|급\S{0,3}|ㅠ+|ㅜ+|ㅋ+|ㅎ+|잡\S*|봐\S*|보기|묶기|나누기|맞추기|보내기|막기|거는|건|다시|뭐|쳐\S*|치\S{0,2}|떠\S*|떴\S*|있\S*|자꾸|두|대|한|개|처음부터|명\S*|방법|멈춤|막힘|야|이야|들어\S*|둘|서버\S*|웹서버\S*|연결\S*|통신\S*|접속\S*|붙\S*|고정\S*|생\S*|새벽\S*|아침\S*|점심\S*|저녁\S*|밤\S*|주말\S*|어제\S*|pc\S*|피씨\S*|컴퓨터\S*|노트북\S*|사무실\S*|직원\S*|사람\S*|한쪽\S*|하나\S*|일부\S*|몇|개만|대만|라고|로그\S{0,2}|메시지\S*|상황\S*|갑\S*|\d+%?|으로|에|의|가|을|를|은|는|도|만|랑|와|과|면)$", re.I)
_CORR = re.compile(r"^(?:아니+(?:야|요|에요|예요|ㅋ+)?|아뇨|아닌데요?|노노|ㄴㄴ|땡|틀렸\S*|잘못\s?\S{2,5}|말고)(?=[\s,.!?~]|아니|$)[\s,.!?~]*")
_CORR2 = re.compile(r"^(?:내 ?말은|그러니까|그니까|내가 ?(?:물어본|말한) ?(?:건|거는|것은))[\s,]*|^(?:그게|그거|그런 ?거|그런 ?게|이게|이거|저거|그건|이건|그 ?카드)\s?(?:아니라|아니고|아니야|말고|아니)[\s,.!?~]*|^(?:개념|설명|뜻)\s?말고[\s,]*")
_AGAIN = re.compile(r"(?:달|말하|묻)라?(?:니까|니깐|구|고 ?(?:했|하)\S*)[요?!.~]*|라니까\S*|(?<!무슨 )(?<!무슨)(?<!뭔 )(?<!뭔)말이(?:야|에요)\S*|다고 ?몇 ?번\S*")
_NEXT = re.compile(r"^(?:그럼|그러면|그리고|또|이어서|거기서|여기서|같은 ?걸|똑같이)\s|(?:은|는|도)(?:요)?[?!.~ ]*$")


# 같은 뜻의 여러 꼴을 하나로. 질문과 이름 양쪽에 똑같이 적용
_SAME = [(re.compile(a), b) for a, b in (
    (r"(?<!안 )(?<!안)막(?:는|기|아|으려|고|을)[가-힣]*", "막기"), (r"막(?:혀|힘|혔|히|힌)[가-힣]*", "막힘"), (r"옮(?:기|겼|긴|겨)[가-힣]*", "옮김"), (r"받(?:는|아|음|았|네)[가-힣]*", "받음"), (r"유저", "사용자"), (r"묶(?:는|기|어|으려|을|였|이|인)[가-힣]*", "묶기"), (r"나누(?:는|기|려|면)[가-힣]*|나눠[가-힣]*", "나누기"), (r"맞추(?:는|기|려|면)[가-힣]*|맞춰[가-힣]*", "맞추기"),
    (r"비번|패스워드|암호(?=를|가|을| ?분실| ?까| ?잊| ?복구)", "비밀번호"), (r"(?:까먹|잊어|잃어|잊었)[가-힣]*|기억이? ?안 ?나[가-힣]*", "분실"), (r"익스체인지|익스첸지", "exchange"), (r"네이버(?= |$|가|를|랑)", "이웃"),
    (r"쏘는|쏘려[가-힣]*|쏴[가-힣]*", "보내기"), (r"보내(?:는|기|려|게)[가-힣]*", "보내기"), (r"시각|시계", "시간"), (r"방문객|방문자|게스트", "손님"), (r"왔다 ?갔다[가-힣]*|왔다가 ?갔다[가-힣]*|오락가락[가-힣]*", "왔다갔다"), (r"멈(?:춰|췄|추|춤)[가-힣]*", "멈춤"),
    (r"깨(?:졌|져|짐|진)[가-힣]*", "안됨"), (r"빠(?:졌|져|진)[가-힣]*", "빠짐"), (r"조인|join", "등록"), (r"인식(?:을|이)? ?못[가-힣 ]*", "인식 안됨"), (r"통째로|통으로", ""), (r"날(?:아갔|라갔|렸|아감|아가)[가-힣]*", "사라짐"), (r"사라(?:졌|져|짐|지)[가-힣]*|없어(?:졌|져|짐)[가-힣]*", "사라짐"))]


def _flat(q: str) -> str:
    q = K.flat(re.sub(r"[?!~\"'`“”‘’()\[\],;]|\.(?=\s|$)", " ", str(q or "").lower()))
    for rx, b in _SAME:
        q = rx.sub(b, q)
    return K.flat(q)


_J = re.compile(JOSA_ + "$")


def _bits(s: str) -> list[str]:
    """낱말로 나누고 조사를 뗌"""
    out = []
    for w in re.split(r"[\s/+-]+", s):
        w2 = _J.sub("", w) if len(w) > 2 and re.search(r"[가-힣]$", w) else w
        if w2 != w and len(w2) > 2:      # '릴레이는' 과 '릴레이' 가 같은 글자가 되게 한 번 더
            w2 = _J.sub("", w2)
        w = w2 if len(w2) > 1 or not w2.isascii() and w2 else w
        if w:
            out.append(w)
    return out


_ASK = re.compile(r"^(?:알려|가르|보여|주세|달라|부탁|어떻|어케|방법|법$|명령|커맨|설정|구성|세팅|셋팅|예시|예제|하는|하려|하고|싶|해요|했|뭐(?!부터)|뭔|좀|전체|전부|처음부터|부터|순서|절차|cli|config|요$|네요|습니|합니|인데|는데|그런|근데|제가|저희|우리)")


_LIKE = [(re.compile(a), b) for a, b in (      # 닮은 말을 견줄 때만 쓰는 같은 뜻의 말
    (r"아이피", "ip"), (r"맥 ?주소|맥어드레스", "mac"), (r"핸드폰|스마트폰|(?<![가-힣])폰(?![가-힣]{2})|아이폰|갤럭시", "휴대폰"), (r"리로드|리부팅|리부트|reload", "재부팅"), (r"지사|분점|매장|브랜치", "지점"), (r"로드 ?밸런서|로드 ?밸런싱|l4 ?스위치|엘포", "부하분산"),
    (r"피씨|컴퓨터|데스크탑|노트북|랩탑", "pc"), (r"랜 ?포트|랜 ?구멍", "포트"), (r"(?<![가-힣])룰", "정책"), (r"(?<![가-힣])(?:엄청|너무|되게|오늘따라|출근하니까|출근했는데|새로 ?깐|그대로|보니까?|계속해서)(?![가-힣])", " "), (r"왕창|엄청나게", "많이"), (r"(?<![가-힣])(?:두|세|네) ?(?:군데|대|개|줄|가닥)", "두 개"), (r"(?:기간|날짜|유효기간)(?:이|가)? ?(?:지났|지나|끝났|끝나)[가-힣]*", "만료"), (r"꽉 ?[차찼찬][가-힣]*|풀 ?났[가-힣]*|다 ?찼[가-힣]*", "가득"), (r"외주[가-힣]*|협력사[가-힣]*", "손님"),
    (r"led|램프|표시등", "불"), (r"반복[가-힣]*|번갈아[가-힣]*", "왔다갔다"), (r"인터넷 ?전화|아이피폰|ip폰", "전화기"), (r"홈페이지|웹사이트|웹페이지|(?<![가-힣])웹(?![가-힣])", "웹"), (r"주려고|주는|부여[가-힣]*|할당[가-힣]*|박[는기아][가-힣]*", "넣기"), (r"스토리지|저장장치|디스크|볼륨", "저장소"),
    (r"차단[가-힣]*|못 ?(?:들어|쓰|하|가|오)[가-힣]*", "막기"), (r"제한[가-힣]*", "제한"), (r"이중화[가-힣]*|다중화[가-힣]*|failover|페일오버", "이중화"), (r"옵션|기능", ""), (r"회사 ?전체|전 ?사|사내 ?전체|전산 ?전체|전부|싹|죄다|몽땅|모조리|올스톱", "전체"), (r"마비|먹통|중단", "안됨"),
    (r"(?<![가-힣a-z])ap|에이피|액세스 ?포인트", "ap"), (r"무선 ?랜|무선|wifi|wi-fi", "와이파이"), (r"펌웨어|이미지|ios(?![a-z-])|소프트웨어", "버전"), (r"업데이트|업그레이드|판올림", "올리기"), (r"재택[가-힣]*|집에서", "재택"), (r"시도", "접속"), (r"이상[한하][가-힣]*|수상[가-힣]*", "이상한"))]


def _grams(q: str) -> dict:
    """글자 두 개씩. 묻는 말과 조사는 빼고, 고장 말과 같은 뜻의 말은 한 가지로 맞춘 뒤"""
    out: dict = {}
    c = _canon(q)
    for rx, b in _LIKE:
        c = rx.sub(f" {b} " if b.isascii() else b, c)
    for w in _bits(re.sub(r"(?<=[가-힣]{2})(?:는데|은데|인데|더니|길래|던데|네|나|지)(?:요)?(?= |$)|(?<![가-힣])(?:것|거) 같[가-힣]*|같[가-힣]{1,3}(?= |$)", " ", c)):
        if _ASK.match(w):
            continue
        if w.isascii():
            out[w] = 1
        else:
            for k in range(max(1, len(w) - 1)):
                out[w[k:k + 2]] = 1
    return out


def _plain(a: str) -> str:
    """장비 이름을 뺀 말. '주니퍼 vpn 구성' 이 주니퍼를 묻는 모든 말과 닮아 보이지 않게"""
    os_, rest = C.which(_flat(a))
    return a if not os_ or os_[0] in HOST else K.flat(rest) or " "


W3 = [0.4, 0.2, 0.4, 0.2]      # 닮은 정도(코사인), 그 말이 질문에 다 들어 있는 정도, 질문이 그 기술의 말로 설명되는 정도, 묻는 뜻이 맞을 때


OURS = re.compile(r"신청|발급|문의|담당|연락처|결재|구매|견적|얼마|가격|전화 ?번호|(?:우리|저희|사내) ?(?:회사)? ?[^ ]{1,40} ?(?:서버)? ?(?:주소|번호|계정|비밀번호)")      # 회사마다 다르거나 기술 이야기가 아닌 것. 닮은 말로 짐작하지 않음
LIVE_Q = re.compile(r"(?:지금|현재|오늘|방금|어제|이번 ?주|최근).{0,12}(?:장애|알람|문제|다운된|죽은|끊긴|상태|상황).{0,14}(?:있|뭐|뭔|어때|어떤|몇|무엇|목록|요약|알려)|(?:지금|현재) ?(?:어떤|무슨|전체|망) ?(?:장애|문제|알람|상태)|(?:다운된|죽은|문제 ?있는|이상한) ?(?:장비|스위치|서버|곳)[가이는은]? ?(?:뭐|있|어디|몇|어느|목록)|(?:이|지금) ?화면|상태 ?(?:어때|괜찮|요약)")      # 우리 망의 지금 상태를 묻는 말. 자료가 아니라 관제 기록이 답함
SAID = r"(?:이랑|랑|이|가|은|는|을|를|에서|에|도|들|끼리|하고|와|과)"


def plain_word(q: str, od: list) -> bool:
    """자료에 없는 말이 모르는 제품 이름이 아니라 풀어 쓴 말인가. '빔프로젝터랑 노트북이' 는 그렇고, '플라네타 VPN 장비' 나 'HyperNex 9000' 은 아님"""
    w = _flat(q).split()
    return len(w) >= 5 and all(re.search(r"[가-힣]", x) and not w[0] == x and (not w[0].startswith(x) or re.fullmatch(re.escape(x) + SAID, w[0])) for x in map(str, od))


def nearest(q: str, f0: dict | None = None, n: int = 4) -> list[tuple[float, str, str]]:
    """하고 싶은 일이나 증상을 풀어 쓴 말에서 가장 가까운 설정서와 대응서 [(점수, id, 닮은 말)]. 이름이나 낱말이 딱 맞는 것이 없을 때만 씀"""
    B = BOOK.load()
    f = _flat(q)
    os_, rest = C.which(f)
    f0 = f0 or find(q)
    k = f0["k"]
    lost = B.mid      # 어디에도 없는 말은 보통 말로 쳐서 점수를 깎음
    best: dict = {}
    for src in {f, rest} if os_ and os_[0] not in HOST else {f}:      # '무선 컨트롤러 이중화' 처럼 장비 이름이 뜻의 한 부분일 때도 있어 뺀 것과 안 뺀 것을 모두 봄
        g = _grams(src)
        if not g:
            continue
        got: dict = {}
        cnt: dict = {}
        for t in g:
            for j in B.at.get(t, ()):
                got[j] = got.get(j, 0.0) + B.idf[t] ** 2
                cnt[j] = cnt.get(j, 0) + 1
        size = sum(B.idf.get(t, lost) ** 2 for t in g)
        part = {i: sum(B.idf[t] ** 2 for t in g if t in B.all[i]) / size for i in {B.vec[j][0] for j in got}}
        for j, v in got.items():
            i, m, a = B.vec[j]
            x = W3[0] * v / math.sqrt(m * size) + W3[1] * v / m * min(1, v / B.enough) + W3[2] * part[i] + (0 if not k or i[:5] == "base:" else W3[3] if (k == "fail") == (i in B.s) else -0.1)
            x += 0.25 * (1 if i in B.s or re.search(r"[a-z]{3}", f0["name"]) and f0["name"] != "vlan" else part[i]) if i == f0["t"] and k != "fail" or i == f0["s"] else 0.12 if i in B.s and f0["t"] and i == B.r[f0["t"]]["fail"] and k == "fail" else 0      # 이름을 그대로 말한 기술
            x -= 0.15 if i in B.r and f0["os"] and not _of(B.r[i]["v"], f0["os"]) else 0
            if cnt[j] == 1 and v < m * 0.95 and not any(t.isascii() and len(t) > 2 for t in g if t in B.all[i]):      # '설정 모드' 의 '모드' 한 낱말만 겹친 것
                x = min(x, 0.4)
            if x > best.get(i, (0,))[0]:
                best[i] = (x, a)
    return [(round(x, 3), i, a) for i, (x, a) in sorted(best.items(), key=lambda y: -y[1][0])[:n]]


def _canon(q: str) -> str:
    """고장 말을 한 가지로: '안 돼요', '안 맺어지네', '안 붙어' 는 모두 '안됨'"""
    q = re.sub(r"(?:저절로|스스로|갑자기|혼자|멋대로|지 ?혼자) ?(?:재부팅|리부트|꺼졌)", "저절로재부팅", _flat(q))
    q = _ADV.sub(" ", q)
    q = re.sub(r"(?<=[가-힣a-z0-9])안(?=되|돼|됨|된다)", " 안", q)
    q = re.sub(r"(?<![가-힣])안 ?켜[가-힣]*", "안켜짐", q)      # 전원, 파일 열기, 설정이 안 먹힘은 '안됨' 과 섞이면 엉뚱한 곳으로 감
    q = re.sub(r"(?<![가-힣])안 ?열[가-힣]*", "안열림", q)
    q = re.sub(r"(?<![가-힣])안 ?막[가-힣]*", "안막힘", q)
    q = re.sub(r"(cpu|씨피유|메모리|사용률|회선) ?(?:가|이|은|는)?(?: 사용률(?:이|은)?)? ?(?:거의 )?(?:[789]\d|100) ?(?:%|프로|퍼센트|퍼)[가-힣]*", r"\1 높음", q)
    q = re.sub(r"(?<![가-힣])안 ?먹[가-힣]*", "안먹힘", q)
    q = re.sub(r"(?:동작|작동|연결|통신|접속|인식|등록|적용|실행|인증|로그인|전환|동기화)(?:이|가|을|를)?\s*(?:하지 ?않\S*|안 ?하\S*|못 ?하\S*|되지 ?않\S*)", lambda m: re.match(r"[가-힣]+?(?=이|가|을|를|\s|하|안|못|되)", m[0])[0] + " 안됨", q)
    q = re.sub(r"(?:되|올라오|맺어지|붙|보이|나오)지\s?(?:않\S*|를 ?않\S*)|안됩니다|안되요|못 ?(?:해|함|하\S*|받\S*|붙\S*)", "안됨", q)
    q = _NO.sub("안됨", q)
    q = re.sub(r"끊(?:겨|김|어지|어져|어짐|긴|겼)[가-힣]*|끊기[가-힣]+", "끊김", q)
    q = re.sub(r"느(?:려|리|린|림|립|릴)[가-힣]*", "느려", q)
    q = re.sub(r"높(?:아|은|음|습)[가-힣]*", "높음", q)
    return K.flat(q)


def _rx(a: str):
    ws = [w for w in re.split(r"[\s-]+", a) if w]
    body = (r"(?: ?" + JOSA[:-1] + r")?[\s-]*").join(re.escape(w) for w in ws)
    return re.compile((r"(?<![a-z0-9])" if a[0].isascii() else r"(?<![가-힣])") + body + (r"(?![a-z0-9])" if a[-1].isascii() else ""))


def _left(q: str, more: list = ()) -> list[str]:
    """묻는 말과 조사를 빼고 남는 낱말. 비어 있으면 그 기술만 물은 것"""
    out = []
    for w in re.split(r"[\s/+]+", re.sub(r"(?<!\d)\d{1,12}(?:번|개|대|층|m|g)?(?=\s|$)", " ", q)):
        w = w.strip("-_:=.·…")
        if not w or _FILL.match(w) or _FILL.match(re.sub(JOSA + "$", "", w) or w) or any(rx.fullmatch(w) or rx.fullmatch(re.sub(JOSA + "$", "", w)) for rx in more):
            continue
        out.append(w)
    return out


_CMD = re.compile(r"명령|커맨드|커멘드|(?<![a-z])cli(?![a-z])")
NOTFAIL = re.compile(r"안 ?(?:되|됨|돼)[가-힣]{0,20}면 ?(?:로컬|다른|예비|백업|자동)[가-힣]{0,20}(?:로| )|(?:문제|장애|이상)(?:가|이)? ?(?:생기|나|있으)면 .{0,200}(?:하는 ?법|방법|롤백|되돌)[가-힣]*|(?:죽|끊|꺼|다운|안됨)[가-힣]{0,3} ?(?:때|경우)?.{0,20}(?:넘어가게|넘기|전환되게|자동 ?(?:전환|절체)|바뀌게|이어받게)|(?:하|고정|바꾸|끄|지우|쓰|넣|켜|섞|꽂|빼)[가-힣]{0,2}면 ?안됨|(?:죽|끊|꺼)[가-힣]{0,2}(?:어도|겨도|져도|김도)|끊김 ?(?:없|않)[가-힣]*|끊김[가-힣]{0,20} ?않게|안됨 ?(?:하|되)게|못 ?(?:하|쓰|들어오|나가|보)게|안 ?(?:끊기|되)게|막는|막기|차단하는|차단하기")
WANT = re.compile(r"고 ?싶|[가-힣]게 ?제한|려고|려면|려는데|게 ?(?:하|해)[가-힣]{0,20}$|(?:못|안|다르|따로|같이|되|가|쓰|보|나가|들어오)[가-힣]{0,2}게$|하자$|해야 ?(?:하|되|돼|함)")      # 하고 싶은 일을 말한 것
ONE = re.compile(r"(?:(?:켜|끄|넣|거|적용하|바꾸|지우|삭제하|올리|내리|추가하|보|등록하)는|추가|등록|삭제) ?(?:명령|커맨드|커멘드|cli)")      # 명령 한 줄을 묻는 말. 명령 사전이 더 맞음
LIT = re.compile(r"(?<![a-z0-9-])(?:show|sh|display|dis|get|diagnose|diag|set|debug|undo|clear) [a-z][a-z-]+|(?<![a-z0-9-])config (?:system|firewall|router|vpn|user|log|global|vdom|wireless)")


LIVE = re.compile(r"(?:붙|맺|받|보이|보내|연결|올라오|올라와|정상|established|살아|up|되|됐|잘)[가-힣]{0,20}? ?(?:은|이|는|인|있는|한|됐는)데")
FINE = re.compile(r"(?:은|는|이|가|도|까지)?\s?(?:다 ?|이미 ?|양쪽 ?|서로 ?)*(?:맞아|맞는데|맞습니다|맞음|맞게 ?(?:했|넣)\S*|똑같\S*|같아|같은데|같습니다|정상\S*|확인했\S*|봤는데\S*|이상 ?없\S*|문제 ?없\S*|괜찮\S*|잘 ?(?:돼|되)\S*)\s*[?.!]*$")
LIVE_BAD = re.compile(r"안됨|안열림|끊김|느려|없|막힘|못")
AFTER = [(re.compile(a), b, c) for a, b, c in ((r"bgp", "s-bgpdown", "s-bgppath"), (r"재택|클라이언트|anyconnect", "s-ravpn", "s-ravpn"), (r"vpn|ipsec|터널", "s-vpn1", "s-vpn2"))]


def _covers(words: list[str], text: str) -> bool:
    """남은 낱말이 모두 이 설정서나 대응서에 나오는 말인가. '로그인' 이 남은 TACACS 설정은 그대로 답이고, '비용' 이 남은 OSPF 설정은 아님"""
    return all(re.sub(JOSA_ + "$", "", w) in text or w in text for w in words)


def kind(q: str) -> str:
    """묻는 뜻: fail(고장) undo(되돌리기) chk(확인) set(설정) all(명령어 모음). 뜻이나 차이를 물으면 빈 글자"""
    c = _canon(q)
    if re.search(r"(?:없으면|안 ?하면|빼면) ?(?:뭐|어떻|무슨|왜)", _flat(q)):      # '게이트웨이가 없으면 뭐가 안 돼' 는 고장이 아니라 뜻을 물은 것
        return ""
    if re.search(r"(?:자꾸|계속|수시로)", _flat(q)) and re.search(r"(?:바뀌|바뀜|변해|변함|떨어)", _flat(q)) and not re.search(r"설정|명령|방법", c):
        return "fail"
    if NOTFAIL.search(_flat(q)) or NOTFAIL.search(c):
        c = _canon(NOTFAIL.sub(" ", _flat(q)))
        if not _SET.search(c) and not _CHK.search(c) and not _UNDO.search(c) and not _WHAT.search(c):
            return "set"
    elif _CMD.search(c) and (re.search(r"보는|보기|확인|조회|어떤|찾는", c) and not re.search(r"안됨 ?(?:때|원인|이유)", c)):
        pass
    elif re.search(r"원인|(?:했|었|넣|꿨|렸)는데도? .{0,200}(?:차단|계속|여전|로그)", c) and not re.search(r"명령|설정(?:법| ?방법)", c):
        return "fail"
    elif re.search(r"안됨|안켜짐|안먹힘|안열림|끊김|막힘|멈춤|실패|고장|다운|초기화됨|(?<![가-힣])죽", c) or re.search(r"장애 ?(?:대응|나면|시|상황|일 ?때|발생)|(?:장애|(?<![\d% ] )이상)$|문제 ?(?:생기|있|나|해결)|트러블|troubleshoot", c):
        return "fail"
    if "느려" in c and not re.search(r"명령|설정|구성", c) and not _WHAT.search(c):
        return "fail"
    if _WHAT.search(c) and not re.search(r"명령|설정|구성|config", c) and (not WANT.search(c) or re.search(r"(?:뭐야|뭐지|뭔지|뭐예요|뭐에요)$", c)):
        return ""
    if re.search(r"[됐됬되]는지$", c):      # '라이선스 만료됐는지' 는 고장이 아니라 확인
        return "chk"
    if _UNDO.search(c) and not re.search(r"켜[가-힣]{0,20} ?끄", c):
        return "undo"
    if _CHK.search(c):
        return "chk"
    if re.search(r"차이|비교|(?<![a-z])vs(?![a-z])|개념|원리|뜻", c):
        return ""
    if _SET.search(c) or WANT.search(c) and not re.search(r"알고 ?싶|궁금|보고 ?싶|이유|왜 ", c):
        return "set"
    if not _CMD.search(c) and not _WHAT.search(c) and BROKE.search(c) and re.search(r"(?:나와|나옴|떠|뜸|떴|찍|감|해|요|다|음|안됨|느려|down|다운|마비|오류|에러)[요다어네]{0,20}$", c):      # '한 포트가 (I) 로 나와', '터널이 down 이에요'
        return "fail"
    return "all" if re.search(r"명령|커맨드|커멘드|cli", c) else ""


def _but(f: str) -> str:
    """'nat 말고 라우팅만', 'nat 설정 말고 라우팅만' 에서 '말고' 앞의 말을 뺌"""
    w, out, i = f.split(), [], 0
    while i < len(w):
        n = 3 if w[i + 1:i + 2] and w[i + 1] in ("설정", "구성", "명령", "명령어", "방법", "쪽") and w[i + 2:i + 3] == ["말고"] else 2 if w[i + 1:i + 2] == ["말고"] else 0
        if n and i + n < len(w):
            i += n
        else:
            out.append(w[i])
            i += 1
    return " ".join(out)


def find(q: str) -> dict:
    """질문 하나에서 읽은 것: 기술(t), 장비(os), 뜻(k), 증상(s), 남은 낱말(left, sleft)"""
    B = BOOK.load()
    f = _flat(q)
    f = _but(f)
    os_, rest = C.which(f)
    rest = K.flat(rest if os_ else f)
    if not os_:
        os_ = [i for i, rx in HINT.items() if re.search(r"(?<![a-z0-9])(?:" + rx + r")(?![a-z0-9])", f)][:1]
    extra: list = []
    if os_ and os_[0] in HOST and not ((n := _name(rest, f)) and _of(B.r[n[0]]["v"], os_)):      # 'ESXi 메모리 부족' 은 네트워크 장비 이야기가 아님. 장비 이름을 남은 낱말로 침
        extra = [w for w in f.split() if w not in rest.split() and not _FILL.match(w)]
        os_ = []
    out = {"t": "", "os": os_, "k": kind(rest if os_ and os_[0] not in HOST and rest else q), "s": "", "left": [], "sleft": [], "rest": rest, "sure": False, "name": ""}
    out = _read(out, B, f, rest, os_)
    out["s"] = _finer(out["s"], _canon(f))
    out["left"] += extra
    out["sleft"] += extra
    return out


def _read(out: dict, B, f: str, rest: str, os_: list) -> dict:
    top = _name(rest, f)
    if top:
        i, a, src, tail = top
        if src is f:      # 'fortigate sd-wan' 의 sd-wan 처럼 장비 이름이기도 한 기술 이름
            o2, tail = C.which(tail)
            out["os"] = o2 or ([] if len(os_) == 1 and not B.r[i]["v"].get(os_[0]) else os_)
        near = {i, *B.r[i]["need"], *(n for j in B.r[i]["need"] for n in B.r[j]["need"])}
        out["t"], out["name"] = i, a
        if out["k"] != "fail":      # 뜻은 이름을 뺀 말에서. '설정 되돌리기 설정 명령어', 'Check Point …' 의 check
            what = _WHAT.search(_canon(rest))
            out["k"] = kind(tail) if not what or out["k"] else ""
            k2 = "" if what else kind(a)
            out["k"] = k2 if k2 == "set" and out["k"] == "all" else out["k"] or k2
        out["left"] = _left(_canon(tail), [r for r, _, j in B.names if j in near])
    else:
        out["left"] = _left(_canon(rest))
    c, cf = _canon(rest), _canon(f)
    if NOTFAIL.search(f) or NOTFAIL.search(c) or _CMD.search(c) and out["k"] != "fail":
        return out
    for rx, a, i, broke in B.signs:
        m = rx.search(c)
        if not m and os_ and (m := rx.search(cf)):      # 'ISE 인증 실패', 'AnyConnect 안 돼요' 처럼 장비 이름까지가 증상의 이름
            c = cf
            out["os"] = [] if os_[0] in ("ise",) or not _of(dict.fromkeys(_have(i)), os_) else os_
        if m and (broke or SOLVE.search(c) or out["k"] == "fail"):
            out["s"], out["sure"] = i, bool(re.search(r"[a-z]{2}", a)) or len(a) >= 6
            out["sleft"] = _left(c[:m.start()] + " " + c[m.end():], [r for r, _, j in B.names if j in B.s[i]["rel"]])
            break
    if (not out["s"] or out["sleft"]) and (out["k"] == "fail" or BROKE.search(c)) and (g := _guess(c)):      # 낱말이 띄엄띄엄 있는 말: '포트채널 한쪽이 suspended 로 떠'
        i, left = g
        if not out["s"] or len(left) < len(out["sleft"]):
            out["s"], out["sleft"], out["sure"] = i, left, True
    if (m := LIVE.search(c)) and LIVE_BAD.search(c, m.end()):      # 'bgp 는 established 인데 경로가 안 와', 'vpn 은 붙는데 서버가 안 열려' 는 붙지 않는 고장이 아님
        for rx, a, b in AFTER:
            if rx.search(c[:m.end()]) and out["s"] in ("", a) and (out["k"] == "fail" or out["s"]):
                out["s"], out["sure"], out["sleft"] = b, True, []
                return out
    if (out["k"] == "fail" or re.search(r"멈춤|막힘|끊김", c)) and not out["s"] and out["t"] and B.r[out["t"]]["fail"]:
        out["s"], out["sleft"], out["sure"] = B.r[out["t"]]["fail"], _left(_canon(" ".join(out["left"]))), True
    return out


def _finer(s: str, c: str) -> str:
    """안 붙는 것과 붙었다 끊기는 것, 느린 것은 볼 곳이 다름"""
    if not s or "안됨" in c:
        return s
    if "끊김" in c:
        return {"s-bgpdown": "s-bgpflap", "s-vpn1": "s-ipsecdrop", "s-ospfdown": "s-ospfflap"}.get(s, s)
    return "s-vpnslow" if "느려" in c and s in ("s-vpn1", "s-vpn2") else s


def _have(s: str) -> set:
    return {o for st in BOOK.s[s]["steps"] for o, _ in [*st["cmd"], *st["fix"]]}


def _name(rest: str, f: str):
    """가장 긴 기술 이름 → (id, 이름, 찾은 글, 이름을 뺀 나머지). 붙어 있지 않아도 됨: 'ospf md5 인증' 의 'ospf 인증'"""
    B = BOOK
    best = None
    for src in (rest, f) if f != rest else (rest,):
        for rx, a, i in B.names:
            w = len(_SETW.sub("", a))
            if best and w <= best[0]:
                break
            if m := rx.search(src):
                best = (w, i, a, src, src[:m.start()] + " " + src[m.end():])
                break
    named = False
    if best and best[1] in ("portcfg", "svi", "static", "hsrp", "init", "user") and re.fullmatch(r"[^a-z]+", best[2]):      # '게이트웨이 이중화 vrrp 로', 'ospf 인터페이스 넣기' 는 우리말 이름보다 콕 집은 영문 이름
        for rx, a, i in B.names:
            if len(a) >= 3 and re.fullmatch(r"[a-z0-9]+", a) and a not in ("vlan", "dhcp", "dns", "ssh", "acl", "nat", "trunk") and i != best[1] and (m := rx.search(best[3])):
                best, named = (len(a), i, a, best[3], best[3][:m.start()] + " " + best[3][m.end():]), True
                break
    src = best[3] if best else rest
    W = src.split()
    S = [_bits(w) for w in W]
    have = {b for x in S for b in x}
    for bits, a, i in B.loose:
        w = len(_SETW.sub("", a))
        if named or w < 5 or best and w <= best[0]:
            break
        if all(b in have for b in bits) and (w > 5 or "ip" not in bits):
            need = set(bits)
            best = (w, i, a, src, " ".join(x for x, y in zip(W, S) if not (y and set(y) <= need)))
            break
    return best and best[1:]


def _guess(c: str):
    """증상 이름의 낱말이 순서와 상관없이 다 들어 있는 대응서. 흔한 낱말만으로는 고르지 않음"""
    B = BOOK
    W = [w for w in c.split()]
    S = [_bits(w) for w in W]
    have = {b for x in S for b in x}
    best = None
    for bits, i in B.marks:
        got = [b for b in bits if b in have]
        if len(got) < len(bits):
            continue
        v = sum(B.rare.get(b, 0) for b in got)
        if v >= 5 and (not best or v > best[0]):
            best = (v, i, set(got))
    if not best:
        return None
    near = [r for r, _, j in B.names if j in B.s[best[1]]["rel"]]
    return best[1], _left(" ".join(w for w, x in zip(W, S) if not (x and set(x) <= best[2])), near)


def fixed(q: str) -> tuple[str, bool]:
    """고쳐 묻는 말('아니 그게 아니라 …', '…알려 달라니까?')을 뗀 질문과, 그런 말이 있었는지"""
    a = q.strip()
    hit = False
    for _ in range(4):
        b = _CORR2.sub("", _CORR.sub("", a, count=1), count=1).strip()
        if b == a:
            break
        a, hit = b, True
    b = _AGAIN.sub(" ", a)
    if b != a:
        hit, a = True, K.flat(b)
    return (a if re.search(r"[가-힣A-Za-z0-9]", a) else ""), hit


def remember(hist: list[dict]) -> dict:
    """앞에서 오간 말에서 지금 이야기하는 기술, 장비, 뜻. 새로고침한 뒤에도 대화 글만으로 다시 알아냄"""
    st = {"t": "", "os": [], "k": "", "s": "", "q": "", "last": ""}
    for h in hist:
        txt = str(h.get("content") or "")
        if h.get("role") == "user":
            q, _ = fixed(txt[:300])
            f = find(q)
            if f["t"] or f["s"]:
                st.update(t=f["t"] or (BOOK.s[f["s"]]["rel"] or [""])[0], s=f["s"], q=q)
            elif not (f["os"] or f["k"]) or f["left"]:
                st.update(t="", s="", q=q)      # 다른 이야기로 넘어감
            st["os"] = f["os"] or ([] if f["left"] and not f["t"] else st["os"])
            st["k"] = f["k"] or st["k"] if f["t"] or f["k"] or f["os"] and not f["left"] else ""
        else:
            t = txt.split("\n", 1)[0].lstrip("# ").strip()[:120]
            st["last"] = t
            if not st["t"] and t:      # 말로는 몰랐지만 답의 제목이 어떤 기술이었는지
                f = find(t)
                if f["t"] and len(f["left"]) <= 3:
                    st["t"] = f["t"]
    return st


_THAT = re.compile(r"^(?:근데 ?|그런데 ?|그럼 ?|아 ?)?(?:(?:그|이|저) ?(?:기술|기능|설정|방식|프로토콜|거|건|게)(?:이라는|이란|은|는|이|가|을|를|에)?(?![가-힣]))? ?")


def that(q: str, hist: list[dict] | None) -> str:
    """'그게 뭐야?', '그 기술 설명해줘', '왜 써?' 처럼 이름 없이 뜻을 물었으면 앞에서 이야기한 기술의 이름을 넣은 질문. 아니면 빈 글"""
    q = K.chat(q)
    if not hist or len(q) > 24:
        return ""
    r = q[_THAT.match(q).end():].strip()
    bad = bool(re.match(r"(?:안 ?(?:되|될|돼|됨)|문제 ?(?:가 ?)?(?:생기|있)|장애 ?(?:가 ?)?(?:나|때))\S{0,6}(?: ?때\S{0,6}| ?면\S{0,6}| ?경우\S{0,6})?[?!. ]{0,6}$", r))      # '안 될 때는?'
    if not bad and (not r or not K.ABOUT.search(r) or K.ASK_CMD.search(r) or K.ASK_SYM.search(r) or not K.asks_only(r)):
        return ""
    st = remember(hist)
    x = BOOK.load().r.get(st["t"])
    if not x:
        return ""
    said = _flat(" ".join(str(h.get("content") or "")[:300] for h in hist if h.get("role") == "user"))
    L = sorted(x["al"] + [x["name"]], key=lambda n: _flat(n) not in said)      # 질문한 사람이 쓴 이름부터 ('mlag' 로 물었으면 vPC 가 아니라 MLAG)
    return f"{_call(st['os'][0]) if st['os'] else ''} {L[0]} 안 될 때".strip() if bad else next((a for n in L for a in [f"{n} {r}"] if K.named(a)), "")


# ---------------------------------------------------------------- 답 만들기
def _short(i: str) -> str:
    return C.short(i) if i in C.BOOK.load() else i


def _call(i: str) -> str:
    if i == "iosxe":      # 'cisco 방화벽 정책' 은 ASA 로 알아들음
        return "IOS-XE"
    return C.BOOK.load()[i]["al"][0] if i in C.BOOK.load() else i


def _of(v: dict, os_: list) -> str:
    """물은 장비의 것. 없으면 바탕이 같은 장비의 것"""
    for i in os_:
        if i in v:
            return i
    for i in os_:
        if KIN.get(i) in v:
            return KIN[i]
    return ""


def _code(lines: list[str], os_: str) -> str:
    """줄마다 무슨 설정인지 붙인 묶음. 설명 줄은 그 장비가 무시하는 글자로 적어, 명령만 복사해 통째로 붙여 넣어도 됨. '!  명령' 은 다른 장비에 칠 것이라 따로 뺌"""
    m = ";" if os_ == "aoss" else "/*" if os_ == "alteon" else "#" if os_ in HASH else "!"
    out, cur, side, cap = [], [], [], ""

    def flush(L: list):
        while L and not L[0].strip():
            L.pop(0)
        while L and not L[-1].strip():
            L.pop()
        if L:
            out.append(G.fence(os_, L))

    def away():      # 다른 장비에 칠 것
        nonlocal cur, side
        flush(cur)
        out.append(f"**{cap}**")
        flush(side)
        cur, side = [], []
    for n, ln in enumerate(lines):
        if ln.startswith("!  "):
            side.append(ln[3:])
            continue
        if side:
            away()
        if ln.lstrip().startswith("! "):
            t = ln.lstrip()[2:].strip()
            if n + 1 < len(lines) and lines[n + 1].startswith("!  "):
                cap = t.strip("= ")
                continue
            cur.append(f"{ln[:len(ln) - len(ln.lstrip())]}{m} {t}")
        else:
            cur.append(ln)
    if side:
        away()
    flush(cur)
    return "\n".join(out)


def _chips(x: dict, i: str, k: str) -> list[dict]:
    """다른 장비, 다른 뜻으로 이어 보기"""
    say = {"set": "설정 명령어", "chk": "확인 명령어", "undo": "설정 되돌리는 명령어"}
    L = [{"t": _short(o), "q": f"{_call(o)} {x['name']} {say[k]}"} for o in x["v"] if o != i][:14]
    L += [{"t": SHOWN[j], "q": f"{_call(i)} {x['name']} {say[j]}"} for j in ("set", "chk") if j != k]
    if x["fail"] in BOOK.s:
        L.append({"t": "안 될 때", "q": BOOK.s[x["fail"]]["name"] + " 장애 대응"})
    return L


def recipe(t: str, os_: list, k: str = "set", q: str = "") -> dict:
    """설정서 하나. 그 장비 것이 없으면 있는 장비를 알려 줌"""
    x = BOOK.load().r[t]
    i = _of(x["v"], os_)
    if os_ and not i:
        return {"kind": "recipe", "id": f"recipe:{t}", "title": f"{x['name']}: {_short(os_[0])} 용은 아직 없습니다", "sure": False, "end": True, "diag": "", "os": "", "t": t, "k": k, "v": [],
                "md": f"{x['desc']}\n{_short(os_[0])} 에서는 지원하지 않거나, 명령을 확실히 확인하지 못해 적어 두지 않았습니다. 아래 장비의 것은 볼 수 있습니다.", "opts": _chips(x, "", k)[:16]}
    i = i or next(iter(x["v"]))
    v = x["v"][i]
    put = FI.fill(v, t, q) if q else None      # 질문에 적은 값을 예시 값 자리에
    v = put[0] if put else v
    eg = "주소, 번호, 이름, <비밀번호> 는 예시이니 바꿔서 쓰세요."
    if put:
        eg = f"**말씀하신 값을 넣었습니다:** {' · '.join(put[1])}\n" + (f"**넣을 자리를 찾지 못한 값:** {', '.join(put[2])}. 직접 넣어 주세요.\n" if put[2] else "") + "나머지 주소, 번호, 이름, <비밀번호> 는 예시이니 바꿔서 쓰세요."
    kin = f"{_short(os_[0])} 는 {_short(i)} 와 명령이 거의 같아 {_short(i)} 것을 보여 드립니다." if os_ and i not in os_ else ""
    H = {"set": f"#### 설정\n{_code(v['cfg'], i)}", "chk": "#### 잘 됐는지 확인\n" + "\n".join(f"`{c}` :: {d}" for c, d in v["chk"]), "tip": "#### 조심할 것\n" + "\n".join("- " + s for s in v["tip"]) if v["tip"] else "",
         "undo": f"#### 되돌리기\n{_code(v['undo'], i)}" if v["undo"] else ""}
    need = [BOOK.r[n]["name"] for n in x["need"] if n in BOOK.r]
    top = [x["desc"], kin, f"**먼저 되어 있어야 하는 것:** {', '.join(need)}" if need and k == "set" else "", "" if os_ or len(x["v"]) == 1 else f"장비를 말하지 않으셔서 {_short(i)} 기준입니다. 다른 장비는 아래에서 고르세요."]
    body = {"set": [*top, eg, H["set"], H["chk"], H["tip"], H["undo"]], "chk": [kin, H["chk"], H["tip"]], "undo": [kin, H["undo"] or "되돌리는 명령을 따로 적어 두지 않았습니다.", H["chk"], H["tip"]]}[k]
    return {"kind": "recipe", "id": f"recipe:{t}", "title": f"{x['name']} {WORD.get(t, SHOWN[k]) if k == 'set' else SHOWN[k]}".strip() + f" · {_short(i)}", "md": "\n".join(b for b in body if b), "opts": _chips(x, i, k), "sure": True, "end": True, "diag": "", "os": i, "t": t, "k": k, "v": v}


def valued(q: str, hint: str = "") -> dict | None:
    """값을 적어 설정을 물었으면 그 값을 넣은 설정서"""
    x = FI.topic(q, find)
    if not x:
        return None
    f = find(x[1])
    r = recipe(x[0], f["os"] or [i for i in C.which(_flat(hint))[0] if hint], "set", q)
    return r if r["sure"] and "말씀하신 값을 넣었습니다" in r["md"] else None


def sample(t: str) -> tuple[str, str] | None:
    """설명서에 넣을 설정 예시와 확인 명령. 설정이 길면 줄은 빼고 무엇을 어떤 순서로 하는지만"""
    x = BOOK.load().r.get(t)
    if not x:
        return None
    i = next(iter(x["v"]))
    v = x["v"][i]
    n = sum(1 for ln in v["cfg"] if ln.strip() and ln.strip()[0] not in "!#")
    more = "다른 장비의 설정은 아래 단추에서 고르세요." if len(x["v"]) > 1 else ""
    if n <= 45:
        a = f"{_short(i)} 기준입니다. 주소, 번호, 이름은 바꿔서 쓰세요. {more}".strip() + "\n" + _code(v["cfg"], i)
    else:
        st = [re.sub(r"^\d+[.)]\s*", "", ln.strip()[2:].strip("= ")) for ln in v["cfg"] if re.match(r"\s*! \S", ln)]
        a = "\n".join(f"{k}. {s}" for k, s in enumerate(st, 1)) + f"\n모두 {n}줄이라 순서만 적었습니다. 아래 '{x['name']} 설정 명령어' 를 누르면 줄마다 설명이 붙은 전체 설정이 나옵니다."
    return a, "\n".join(f"`{c}` :: {d}" for c, d in v["chk"])


PC = {"windows", "linux"}
HOST = {"web", "db", "tools", "auto", "cloud", "ucs", "bmc", "ontap", "esxi", "proxmox", "nsx", "docker", "k8s", "cucm"}      # 설정서를 두지 않은 쪽


def scene(s: str, os_: list) -> dict:
    """장애 대응서 하나. 장비를 말했으면 그 장비의 명령만, 아니면 모두"""
    x = BOOK.load().s[s]
    have = {o for st in x["steps"] for o, _ in [*st["cmd"], *st["fix"]]}
    i = _of(dict.fromkeys(have), os_)
    ok = lambda o: not i or o == i or (o in PC and i not in PC)      # noqa: E731
    out = [x["first"]]
    if os_ and not i:
        out.append(f"{_short(os_[0])} 의 명령은 적어 두지 않아 다른 장비의 것을 보여 드립니다. 보는 순서와 뜻은 같습니다.")
    n = 0
    for st in x["steps"]:
        cmd = [(o, c) for o, c in st["cmd"] if ok(o)]
        fix = [(o, L) for o, L in st["fix"] if ok(o)]
        if not cmd and not fix and not st["see"] and (st["cmd"] or st["fix"]):
            continue
        n += 1
        out.append(f"#### {n}. {st['t']}")
        out += [f"`{c}` :: " + (f"[{_short(o)}] " if o != i else "") + C.see(o, c) for o, c in cmd]
        if st["out"]:
            out.append("나오는 모양 예시\n```\n" + "\n".join(st["out"]) + "\n```")
        if st["see"]:
            out.append("| 보이는 것 | 뜻 | 할 일 |\n" + "\n".join("| " + " | ".join(c.replace("|", "/") or "-" for c in r) + " |" for r in st["see"]))
        for o, L in fix:
            out.append(f"**{_short(o)}**\n{_code(L, o)}")
    if x["after"]:
        out.append(f"#### 고친 뒤 확인\n{x['after']}")
    if x["again"]:
        out.append("#### 다시 안 생기게\n" + "\n".join("- " + a for a in x["again"]))
    if x["hand"]:
        out.append(f"#### 다른 사람에게 넘길 때 모을 것\n{x['hand']}")
    order = [o for o in C.ORDER if o in have and o not in PC and o != i]
    opts = [{"t": _short(o), "q": f"{_call(o)} {x['name']} 장애 대응"} for o in order][:12] if len(order) > (0 if i else 1) else []
    opts += [{"t": BOOK.r[r]["name"] + " 설정", "q": (_call(i) + " " if i and _of(BOOK.r[r]["v"], [i]) else "") + BOOK.r[r]["name"] + " 설정 명령어"} for r in x["rel"][:3] if r in BOOK.r]
    return {"kind": "scene", "id": f"scene:{s}", "title": x["name"] + (f" · {_short(i)}" if i else ""), "md": "\n".join(b for b in out if b), "opts": opts, "sure": True, "end": True, "diag": "", "os": i, "t": s, "k": "fail"}


_LIST = re.compile(r"^(?:네트워크)?\s*(?:설정서|설정 ?명령어|장애 ?(?:대응|시나리오)(?: ?시나리오)?|대응 ?시나리오|시나리오)\s*(?:전체|전부|모두|다|목록|리스트|뭐뭐|어떤 ?게?|종류|모음)|^(?:장애 ?(?:대응 ?)?시나리오|장애 ?대응서|설정서)$")


def index(what: str) -> dict:
    """가지고 있는 설정서나 장애 대응서 전체 목록"""
    B = BOOK.load()
    D, t = (B.s, "장애 대응서") if what == "fail" else (B.r, "설정서")
    g: dict = {}
    for x in D.values():
        g.setdefault(x["g"], []).append(x)
    md = [f"가지고 있는 {t}는 {len(D)}가지입니다. 이름을 그대로 물어보세요. 장비 이름을 앞에 붙이면 그 장비 것이 나옵니다."]
    for k, L in g.items():
        md.append(f"#### {GROUP.get(k, k)}\n" + ", ".join(x["name"] for x in L))
    return {"kind": "recipe" if what != "fail" else "scene", "id": "", "title": f"{t} 목록", "md": "\n".join(md), "sure": True, "end": True, "diag": "", "os": "", "t": "", "k": "",
            "opts": [{"t": x["name"], "q": x["name"] + (" 장애 대응" if what == "fail" else " 설정 명령어")} for x in D.values()][:45]}


def _card(q: str) -> str:
    """이 질문을 예시로 적어 둔 카드 가운데, 설정서나 대응서가 대신할 수 없는 것"""
    i = (K.said(q) or "").removeprefix("base:")
    return "" if i.startswith(("c-", "q-")) or i in BOOK.cover else i


NOBOOK = re.compile(r"(?<![a-z])(?:secui|bluemax|ubiquiti|unifi|opnsense|pfsense|netgear|tp-?link|d-?link|zyxel|axgate|trusguard|peplink|draytek|iptime)(?![a-z])|시큐아이|블루맥스|유비쿼티|유니파이|넷기어|티피링크|디링크|엑스게이트|트러스가드|아이피타임", re.I)      # 이름은 알지만 설정서가 없는 장비


def answer(q: str, hist: list[dict] | None = None, hint: str = "") -> dict:
    a = _answer(q, hist, hint)
    if LIVE_Q.search(q) and not (hist and find(q)["t"]):      # 앞에서 OSPF 를 이야기했어도 '지금 문제 있는 장비 있어?' 는 다른 이야기
        return a | {"r": None, "weak": None, "q": q}
    if not a["r"] and not OURS.search(q) and len(q) <= 200 and "\n" not in q and not LIT.search(_flat(q)) and not ONE.search(_flat(q)):      # 이름 말고 다른 낱말이 더 있어도, 견주어 보니 하나만 뚜렷하게 가까우면 그것이 답
        f = find(fixed(q)[0] or q)
        q1 = fixed(q)[0] or q
        L = nearest(q1, f) if f["k"] in ("set", "fail") else []
        if L and L[0][0] >= 0.85 and L[0][0] - (L[1][0] if len(L) > 1 else 0) >= 0.2 and (L[0][1] in BOOK.s if f["k"] == "fail" else L[0][1] in BOOK.r):
            os_ = f["os"] or [i for i in C.which(_flat(hint))[0] if hint]
            r = scene(L[0][1], os_) if f["k"] == "fail" else recipe(L[0][1], os_)
            if r["sure"] and (f["k"] == "fail" or not a["weak"] or a["weak"]["t"] == L[0][1]):
                a["r"] = r
    if not hist and THINK.search(q) and not DOIT.search(q):      # '영역을 나눠야 할까' 는 명령이 아니라 판단을 물은 것
        for w in ("r", "weak"):
            if a[w] and a[w]["kind"] == "recipe":
                a[w] = None
    if m := NOBOOK.search(q):
        for w in ("r", "weak"):
            if a[w] and a[w]["kind"] == "recipe" and "장비를 말하지 않으셔서" in a[w]["md"]:
                a[w] = a[w] | {"md": re.sub(r"장비를 말하지 않으셔서 (.{1,40}?) 기준입니다\. 다른 장비는 아래에서 고르세요\.", rf"**{m[0]} 설정은 자료에 없습니다.** 정하는 값을 참고하시라고 \1 설정을 보여 드립니다. 이 명령을 {m[0]} 장비에 그대로 넣으면 안 됩니다.", a[w]["md"])}
    if (a["r"] or a["weak"]) and not a["corr"] and _card(q):
        a["r"] = a["weak"] = None
    return a


def _bare(ws: list[str]) -> list[str]:
    """조사를 뗀 낱말들"""
    return [re.sub(JOSA_ + "$", "", w) for w in ws]


def _answer(q: str, hist: list[dict] | None, hint: str) -> dict:
    """{r: 답 또는 None, weak: 마땅한 카드가 없을 때 쓸 답, q: 앞말을 이어 붙인 질문, corr: 고쳐 묻는 말인가, last: 방금 보여 준 답의 제목}"""
    out = {"r": None, "weak": None, "q": q, "corr": False, "last": ""}
    if len(q) > 200 or "\n" in q or LIT.search(_flat(q)) and not re.search(r"(?:설정|확인) ?명령|순서|하는 ?법|방법", q):      # 명령을 그대로 적은 질문은 명령 사전으로
        return out
    BOOK.load()
    q1, corr = fixed(q)
    st = remember(hist or [])
    out.update(corr=corr and bool(hist), last=st["last"])
    if not q1:      # '아니' 한마디
        return out
    q1 = q1 if corr else q
    if (m := _LIST.match(_flat(q1))) and not (st["t"] and re.search(r"(?:전부|모두|다)$", m[0])):      # 'OSPF' 다음의 '설정 명령어 전부' 는 OSPF 의 것
        out["r"] = index("fail" if re.search(r"장애|시나리오", m[0]) else "set")
        return out
    f = find(q1)
    os_ = f["os"] or [i for i in C.which(_flat(hint))[0] if hint]
    more = bool(hist) and (corr or bool(_NEXT.search(_flat(q1) + ("?" if q1.rstrip().endswith("?") else ""))))
    bare = not f["t"] and not f["s"] and not f["left"]      # 기술 이름 없이 장비나 뜻만 바꾼 말
    if bare and hist and (f["os"] or f["k"]) and (st["t"] or st["s"]):
        k = f["k"] or st["k"] or "set"
        k = "set" if k == "all" else k
        o = f["os"] or st["os"] or os_
        out["r"] = _make(st["t"], (st["s"] if st["k"] == "fail" else "") or (BOOK.r.get(st["t"], {}).get("fail", "")), o, k)
        if out["r"]:
            return out
    if bare and hist and (corr or f["k"] or f["os"]) and st["q"]:      # 설정서에 없는 기술이면 앞 질문의 주제를 앞에 붙여 다시 찾음
        sub = K.flat(_WHAT.sub(" ", _SET.sub(" ", _flat(st["q"]))))
        sub = " ".join(w for w in sub.split() if not _FILL.match(w) or re.search(r"[a-z]{3}", w) and w not in ("config", "show", "cli"))
        if sub and len(sub) < 60:
            out["q"] = f"{sub} {q1}"
        return out
    if hist and st["q"] and not f["t"] and not f["s"] and f["left"] and len(f["left"]) <= 2 and (corr or more) and len(q1) < 25:      # '포티게이트 vpn 설정' 다음의 '아니 재택용'
        g = find(f"{st['q']} {q1}")
        if g["t"] and g["t"] != st["t"] and (r := _make(g["t"], "", f["os"] or st["os"], f["k"] if f["k"] in ("chk", "undo") else "set")) and r["sure"]:
            out["r"] = r
            return out
    if hist and st["s"] and st["k"] == "fail" and not f["os"] and f["k"] != "set" and len(q1) < 40 and FINE.search(q1):      # 'BGP 이웃이 안 붙어' 다음의 'AS 번호는 맞아'
        r = scene(st["s"], st["os"])
        w = re.sub(r"\s+", " ", FINE.sub("", q1)).strip(" .,?!")
        out["r"] = r | {"md": f"{w + ' 쪽은' if w else '그것은'} 이상이 없다고 하셨으니 그 줄은 건너뛰고 나머지를 차례로 보세요. 명령의 출력을 그대로 붙여 넣으면 이상한 곳을 짚어 드립니다.\n" + r["md"]}
        return out
    if hist and more and st["t"] and not f["t"] and not f["s"] and not f["os"] and f["k"] != "fail" and 1 <= len(f["left"]) <= 2 and len(q1) < 25:      # 'EIGRP 설정하는 법' 다음의 '그럼 인증은 어떻게 걸어?'
        a0 = next((a for a in BOOK.r[st["t"]]["al"] if _flat(a) in _flat(st["q"])), BOOK.r[st["t"]]["name"])
        out["q"] = f"{_call(st['os'][0]) + ' ' if st['os'] else ''}{a0} {' '.join(_bare(f['left']))}" + (" 확인 명령어" if f["k"] == "chk" else " 명령어" if f["k"] in ("set", "all") else "")
        return out
    if f["k"] == "fail" and not f["t"] and not f["s"] and st["t"] and len(f["left"]) <= 2 and len(q1) < 30:      # BGP 를 이야기하던 중의 'idle 에서 안 넘어가면?'
        g = find(f"{BOOK.r[st['t']]['name']} {q1}")
        s = g["s"] or BOOK.r[st["t"]]["fail"]
        if s and (not f["left"] or any(re.search(r"[a-z0-9]{2}", w) and w not in ("pc", "ip") for w in f["left"]) and _covers(f["left"], BOOK.text[s]) or g["s"] and not set(_bare(f["left"])) & set(_bare(g["sleft"]))):      # '인터넷이 안 돼' 는 새 이야기
            out["r"] = scene(s, f["os"] or st["os"])
            return out
    if corr:
        out["q"] = q1
    ask = bool(_WHAT.search(_canon(q1)) or K.ASK_WHAT.search(q1))      # '그럼 BGP 는 뭐야?' 는 앞에서 명령을 물었어도 뜻을 묻는 말
    k = f["k"] or (st["k"] if more and f["t"] and not ask else "")
    if f["t"] and not f["left"] and not ask and (k in ("", "all") and f["t"] in WORD or not k and f["os"]):      # '스위치 공장 초기화 명령어', 'dhcp 릴레이 넥서스'
        k = "set"
    if not f["os"] and more and st["os"]:
        os_ = st["os"]
    if k == "fail" or f["s"] and not (f["t"] and not f["left"] and k in ("set", "chk", "undo")):
        s = f["s"]
        if k == "chk" and f["t"] and len(f["left"]) <= 1:
            s = ""
        if s and not (_WHAT.search(_canon(q1)) and k != "fail"):
            r = scene(s, os_)
            own = {o for x in BOOK.s[s]["steps"] for o, _ in x["fix"]}
            if f["sure"] and len(f["sleft"]) <= 4 and _covers(f["sleft"], BOOK.text[s]):
                f["sleft"] = []
            if not f["sleft"] and (not f["os"] or r["os"] and (r["os"] not in PC or r["os"] in own)):
                out["r"] = r
            elif (len(f["sleft"]) <= 3 or f["sure"]) and (not f["os"] or r["os"] and r["os"] not in PC):
                out["weak"] = r
        return out
    if f["t"] and k:
        r = recipe(f["t"], os_, "set" if k == "all" else k)
        must = False
        if f["left"] and len(f["left"]) <= 4 and _covers(f["left"], BOOK.text[f["t"]]) and re.search(r"설정|구성|셋팅|세팅|예시|절차|순서|법|처음부터|어떻게|확인|만드|만들|추가", q1):
            must = bool(_CMD.search(q1))      # 명령 한 줄을 물은 것이면 명령 사전에 딱 맞는 것이 있는지 먼저 봄
            f["left"] = f["left"] if must else []
        if not f["left"] and r["sure"] and (corr or k in ("set", "chk") and not ONE.search(_flat(q1))):
            out["r"] = r
        elif not f["left"] or len(f["left"]) <= 2 and r["sure"]:
            L = nearest(q1, f) if f["left"] else []      # 'vlan 에 외주 직원 못 들어오게 막는 법' 은 VLAN 만드는 법이 아니라 ACL
            if L and L[0][1] != f["t"] and L[0][0] >= 0.5 and L[0][0] - next((v for v, i, _ in L if i == f["t"]), 0) >= 0.05 and not L[0][1].startswith("base:"):
                return out
            out["weak"] = r | {"must": must or not f["left"] and r["sure"]}      # 이 기술만 물었으면 뜻을 풀이한 카드보다 먼저
    return out


def wants(q: str) -> bool:
    """설정 전체를 물은 말인가. 명령 하나를 콕 집어 물으면 명령 사전이 맞음"""
    f = _flat(fixed(q)[0])
    return bool(re.search(r"설정|구성|셋팅|세팅|방법|하는 ?법|[는은] ?법|예시|절차|바꾸기|추가하", f) or WANT.search(f)) and kind(f) == "set" and not ONE.search(f) and not re.search(r"모음|명령어 ?(?:정리|목록|전부)", f)


THINK = re.compile(r"문제점|장단점|장점|단점|생기는 ?(?:문제|일)|없으면|안 ?하면|(?:해야|나눠야|둬야|써야|바꿔야|필요) ?(?:할까|하나|해|돼|되나|할지)|할까|을까|나을까|뭐가 ?(?:좋|안|문제|달라)|좋은데|어때|헷갈|이유|왜|괜찮|의미 ?있|효과|몇 ?(?:대|개)까지|몇 ?년")
DOIT = re.compile(r"설정|구성|컨피그|config|명령|방법|하는 ?법|[는은] ?법|켜[고줘기]|넣[어고기]|만들|추가|적용|걸[어고기]|잡아|해 ?줘|하려면|하고 ?싶|막[아기]|허용|차단")


def guess(q: str, hint: str = "", said: bool = False) -> dict:
    """딱 맞는 것이 없을 때: 풀어 쓴 말에서 가장 가까운 것 {r: 답 또는 None, card: 설정서보다 더 가까운 지식 카드, opts: 고를 것, like: 가까운 카드들}. 뜻을 묻는 말에는 쓰지 않음"""
    out: dict = {"r": None, "card": "", "opts": [], "like": []}
    q1, _ = fixed(q)
    if not q1 or OURS.search(q1) or LIVE_Q.search(q1) or len(q1) > 200 or "\n" in q1 or LIT.search(_flat(q1)) or not said and _card(q1):
        return out
    f = find(q1)
    what = not f["k"] and bool(_WHAT.search(_canon(q1)) or K.ASK_WHAT.search(q1))
    L = nearest(q1, f, 6)
    if what:      # 뜻을 묻는 말에는 카드만
        L = [x for x in L if x[1].startswith("base:")]
    out["like"] = [i for v, i, _ in L if i.startswith("base:") and v >= 0.4][:3]
    if not L or L[0][0] < (0.3 if f["k"] else 0.45):
        return out
    v, i, _ = L[0]
    v2 = next((x[0] for x in L[1:]), 0)
    if i.startswith("base:"):
        out["card"] = i if v >= 0.6 and v - v2 >= 0.04 else ""
    os_ = f["os"] or [x for x in C.which(_flat(hint))[0] if hint]
    k = f["k"] if f["k"] in ("chk", "undo") else "set"
    L = [x for x in L if not x[1].startswith("base:")][:4]
    r = None
    if L and L[0][1] == i and (v >= 0.55 or v >= 0.42 and v - v2 >= 0.03):
        r = scene(i, os_) if i in BOOK.s else recipe(i, os_, k)
        if r["sure"] and i in BOOK.r and THINK.search(q1) and not DOIT.search(q1):      # '나눠야 할까', '쓰면 생기는 문제' 는 판단을 물은 것. 설정을 답이라고 하지 않음
            r = {"sure": False}
        if not r["sure"] or f["k"] == "fail" and i in BOOK.r or f["k"] == "set" and i in BOOK.s:      # 안 된다는 말에 설정하는 법을 답이라고 하지 않음
            r = None
    opts = [{"t": x["name"] + ("" if i in BOOK.s else " " + SHOWN[k]), "q": x["name"] + (" 장애 대응" if i in BOOK.s else {"set": " 설정 명령어", "chk": " 확인 명령어", "undo": " 설정 되돌리는 명령어"}[k])} for w, i, _ in L if w >= max(0.25, v - 0.3) for x in [BOOK.s.get(i) or BOOK.r[i]]]
    if r:
        r = r | {"md": "말씀하신 것과 가장 가까운 것으로 골랐습니다. 다른 뜻이면 아래에서 고르세요.\n" + r["md"], "opts": [*opts[1:], *r["opts"]]}
    return out | {"r": r, "opts": opts}


def same(card: str, q: str, hint: str = "") -> dict | None:
    """확실한 카드와 같은 것을 다루는 설정서(설정을 물었을 때)나 대응서(고장을 물었을 때)"""
    i = BOOK.load().like.get(card, "")
    if not i or len(q) > 200:
        return None
    f = find(q)
    os_ = f["os"] or [x for x in C.which(_flat(hint))[0] if hint]
    if i in BOOK.s:
        return scene(i, os_) if f["k"] == "fail" else None
    r = recipe(i, os_, f["k"]) if f["k"] == "set" and not ONE.search(_flat(q)) else None
    return r if r and r["sure"] else None


def _make(t: str, s: str, os_: list, k: str) -> dict | None:
    if k == "fail":
        return scene(s, os_) if s in BOOK.s else None
    return recipe(t, os_, k) if t in BOOK.r else None


def side(q: str) -> list[dict]:
    """다른 답(카드, 장애 좁히기) 아래에 붙일 단추: 이 기술의 설정서와 대응서"""
    BOOK.load()
    if len(q) > 200:
        return []
    f = find(q)
    L = []
    if f["t"]:
        n = BOOK.r[f["t"]]["name"]
        o = _of(BOOK.r[f["t"]]["v"], f["os"])
        p = _call(o) + " " if o else ""
        L += [{"t": f"{n} 설정 명령어", "q": f"{p}{n} 설정 명령어"}, {"t": "확인 명령어", "q": f"{p}{n} 확인 명령어"}]
        L += [{"t": f"설정 · {_short(j)}", "q": f"{_call(j)} {n} 설정 명령어"} for j in BOOK.r[f["t"]]["v"] if j != (o or next(iter(BOOK.r[f["t"]]["v"])))][:11]
    s = f["s"] or (BOOK.r[f["t"]]["fail"] if f["t"] else "")
    if s in BOOK.s:
        L.append({"t": "처음부터 끝까지 대응 순서" if f["s"] else "안 될 때 대응 순서", "q": BOOK.s[s]["name"] + " 장애 대응"})
    return L


def stats() -> dict:
    B = BOOK.load()
    return {"recipes": len(B.r), "blocks": sum(len(x["v"]) for x in B.r.values()), "scenes": len(B.s), "checks": sum(len(v["chk"]) for x in B.r.values() for v in x["v"].values()) + sum(len(st["cmd"]) for x in B.s.values() for st in x["steps"])}


BOOK = Book()
