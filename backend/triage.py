"""되물으며 장애 좁히기: '3층만 인터넷이 안 돼' 처럼 막연한 증상을 한 번에 하나씩 물어 원인 후보까지 좁힘.

물음과 결론은 knowledge/triage.txt 에 있고 여기서는 길만 찾는다. 모델을 부르지 않는다.
어디까지 물었는지는 서버에 두지 않고 짧은 표식(diag)으로 주고받는다. 표식은 '장애 이름|고른 보기 번호들|스위치 OS|방화벽 OS'
이고, 받을 때마다 처음부터 다시 걸어 보므로 엉뚱한 값을 보내도 정해진 물음과 결론 밖으로는 나가지 못한다.
"""
from __future__ import annotations

import re
import threading

import cmds as C
import kb as K

FILE = K.KDIR / "triage.txt"
MAC = {
    "{no}": r"(?:안\s*(?:돼|되|됨|됩|된|됐|뎀|뜨|떠|열|들어가|터|통|잡|나와|나가|가|올라|켜|살아|붙|보여|맺|들어와|넘어가|풀)|못\s*(?:하|써|쓰|들어|열|해|받|가)|(?:답|응답|신호)\S*\s*없|만료\S*|시간\s*초과\S*|실패\S*|지\s*(?:않|못)|먹통|불통|불가|마비|끊겼|끊어졌|죽었|없대|안대)",
    "{slow}": r"(?:느려|느리|느림|느린|늦|버벅|답답|굼|속도\S*\s*(?:안\s*나|낮|저하|떨어|느))",
    "{ok}": r"(?<!안\s)(?<!안)(?<!못\s)(?<!못)(?:됨|돼|되|됩|된|나감|나가|나와|간다|가(?:요|고|네|는데|는\s|$)|응답\S*\s*(?:잘|와|옴|있|오)|응답$|성공|ok|잘|열려|열림|열린|문제\s*없|멀쩡|^네\b|^예\b|^응\b|^어\b)",
    "{cut}": r"(?:끊(?:겨|김|기|긴|깁|어[져지])|튕|왔다\s*갔다|됐다\s*안\s*됐다|되다\s*(?:말다|안\s*되)|간헐|순단)",
}
NO = re.compile(MAC["{no}"], re.I)
# 설명이나 명령을 묻는 말, 기술 이름이 든 말은 지식 카드와 명령어 사전이 더 잘 답함
SKIP = re.compile(r"명령|커맨드|cli|뭐야|뭔가|뭐지|뭐임|무슨\s*(?:뜻|말|의미|소리)|의미|뜻이|차이|비교|예시|예제|설정\s*(?:방법|법|예|파일|해\s*줘|하는)|하는\s*법|방법|끊기\s*$|끊는|못\s*하게|막기|원리|구조|보고서|메일|공지|문구|번역|표로|체크\s*리스트|순서|절차|정리해|만들어|적어\s*줘|써\s*줘|작성|추천|몇\s*(?:번|개)\s*(?:이야|야|인가|포트)", re.I)
TECH = re.compile(r"ospf|bgp|eigrp|\bstp\b|rstp|mstp|hsrp|vrrp|lacp|vpc|\bmtu\b|\bnat\b|\barp\b|qos|vxlan|evpn|mpls|\bvrf\b|이더채널|포트채널|bpdu|portfast|802\.1x|멀티캐스트|스택|이중화|로드밸런|snmp|syslog|\bntp\b|화면\s*(?:설명|구성|어디)|메뉴|지도|이\s*(?:앱|화면)|fabricops|점검\s*(?:탭|결과)", re.I)
DUNNO = re.compile(r"^\s*(?:잘\s*)?(?:모르|몰라|모름|글쎄|확인\s*(?:방법|어떻게|못)|어떻게\s*(?:확인|봐|보|알)|어디서\s*(?:봐|보|확인))", re.I)
AGAIN = re.compile(r"^\s*(?:처음부터|다시\s*처음|다시\s*시작|리셋)", re.I)
BACK = re.compile(r"^\s*(?:뒤로|이전(?:으로|\s*질문)?|앞\s*질문|잘못\s*(?:골|눌))", re.I)
ALL = re.compile(r"답만|후보|그냥\s*(?:답|알려)|한\s*번에|질문\s*(?:말고|없이|그만)|원인만", re.I)
WEAK = re.compile(r"^(?:다|전부|모두|제|내|있|없|잘|ok|정상|됨|돼|되|됩|보통|일부|특정|대역|시간|바로|돼네|전체|계속|항상|늘|가끔|갑자기|순간|장비|안에서|서버|받[음았아고]|연결[은이]?|접속|접속\s*이?\s*안|사람|회사|통신)$", re.I)
SW = ["iosxe", "nxos", "eos", "aoscx", "junos", "huawei", "h3c", "iosxr", "exos", "icx", "dellos", "aoss"]
FW = ["fortios", "asa", "panos", "srx", "ftd", "checkpoint"]
SHORT = {"iosxe": "Cisco", "nxos": "Nexus", "eos": "Arista", "aoscx": "Aruba CX", "junos": "Juniper", "huawei": "Huawei", "h3c": "H3C", "fortios": "FortiGate", "asa": "ASA", "panos": "Palo Alto", "srx": "SRX", "ftd": "FTD", "checkpoint": "Check Point"}
NONE = "모르겠어요, 확인하는 방법은?"
LIST = "질문 없이 답만 보기"
SEND = "담당자에게 넘길 글 만들기"
GIVE = re.compile(r"넘길\s*글|(?:담당자|서버\s*팀|통신사|업체|개발\s*팀)\S*\s*(?:에게|한테|에|께)?\s*(?:넘|보낼|전달|물어볼|요청)|인계\s*(?:글|문)|메일\s*(?:써|만들)", re.I)
_lock = threading.Lock()
_mem: dict = {"t": 0.0, "d": None}


def _rx(s: str):
    for k, v in MAC.items():
        s = s.replace(k, v)
    return re.compile(s, re.I)


def _cut(s: str) -> list[str]:
    """괄호와 정규식 안의 | 는 두고 ' | ' 로만 자름"""
    return [x.strip() for x in re.split(r"\s\|\s", s)]


def load() -> dict:
    t = FILE.stat().st_mtime
    with _lock:
        if _mem["d"] is not None and _mem["t"] == t:
            return _mem["d"]
        D: dict = {}
        cur = node = None
        for ln in FILE.read_text(encoding="utf-8").splitlines():
            s = ln.strip()
            if not s or s[0] == "#":
                continue
            if s.startswith("= "):
                a, b = _cut(s[2:])
                cur = D[a] = {"id": a, "title": b, "when": [], "not": None, "q": {}, "end": {}, "first": "", "card": []}
                node = None
            elif s.startswith("when:"):
                cur["when"].append(_rx(s[5:].strip()))
            elif s.startswith("not:"):
                cur["not"] = _rx(s[4:].strip())
            elif s.startswith("? "):
                a, b = _cut(s[2:])
                node = cur["q"][a] = {"id": a, "ask": b, "help": "", "opts": []}
                cur["first"] = cur["first"] or a
            elif s.startswith("~ "):
                node["help"] = s[2:]
            elif s.startswith("> "):
                a, b, c = _cut(s[2:])
                node["opts"].append({"t": a, "rx": _rx(b), "to": c})
            elif s.startswith("! "):
                a, b = _cut(s[2:])
                node = cur["end"][a] = {"id": a, "title": b, "head": "", "why": [], "who": ("", ""), "pc": [], "sw": [], "fw": [], "card": []}
            elif s.startswith("- "):
                a, b = s[2:].split(" :: ", 1)
                node["why"].append((a.strip(), b.strip()))
            elif s.startswith("pc:"):
                a, b = _cut(s[3:])
                node["pc"].append((a, b))
            elif s.startswith("who:"):
                node["who"] = tuple(_cut(s[4:]))
            elif re.match(r"(?:sw|fw|card):", s):
                k, v = s.split(":", 1)
                (node or cur)[k] = [x.strip() for x in v.split(",")]
            else:
                node["head"] = (node["head"] + " " + s).strip()
        _mem.update(t=t, d=D)
        return D


def _go(tree: str, to: str) -> tuple:
    """갈 곳 → (장애, 물음 이름 또는 '', 결론 이름 또는 '')"""
    if ":" in to:
        tree, to = to.split(":", 1)
    D = load()
    if to.startswith("!"):
        a = to[1:]
        t = tree if a in D[tree]["end"] else next(k for k, v in D.items() if a in v["end"])      # 결론은 장애끼리 나눠 씀
        return t, "", a
    return tree, to, ""


class Walk:
    """표식을 따라 처음부터 걸어 본 것"""

    def __init__(self, tree: str, path: list[int], sw: str = "", fw: str = ""):
        self.root, self.path, self.sw, self.fw = tree, [], sw, fw
        self.at = _go(tree, load()[tree]["first"])
        self.said: list = []
        for i in path:
            if not self.pick(i):
                break

    @property
    def q(self) -> dict | None:
        return load()[self.at[0]]["q"][self.at[1]] if self.at[1] else None

    @property
    def end(self) -> dict | None:
        return load()[self.at[0]]["end"][self.at[2]] if self.at[2] else None

    def pick(self, i: int) -> bool:
        q = self.q
        if not q or not 0 <= i < len(q["opts"]) or len(self.path) >= 12:
            return False
        o = q["opts"][i]
        self.path.append(i)
        self.said.append((q["ask"], o["t"]))
        self.at = _go(self.at[0], o["to"])
        return True

    def key(self) -> str:
        return f"{self.root}|{','.join(map(str, self.path))}|{self.sw}|{self.fw}"


def read(tok) -> Walk | None:
    m = re.fullmatch(r"([a-z]{2,12})\|((?:\d{1,2}(?:,\d{1,2}){0,11})?)\|([a-z0-9]{0,12})\|([a-z0-9]{0,12})", str(tok or ""))
    if not m or m[1] not in load():
        return None
    return Walk(m[1], [int(x) for x in m[2].split(",") if x], m[3] if m[3] in SW else "", m[4] if m[4] in FW else "")


def _fit(o: dict, t: str, strict: bool):
    """보기 하나가 이 말에 맞는 정도와 맞은 자리. strict: 처음 한 말에서 찾을 때는 흔한 말('다', '안 돼')만으로는 고르지 않음"""
    best = None
    no = [m.span() for m in NO.finditer(t)]
    for m in o["rx"].finditer(t):
        w = m[0].strip()
        if not w or any(a < m.end() and m.start() < b and m.start() > a for a, b in no):      # '안 돼' 에서 '돼' 만 떼어 '된다' 로 읽지 않게
            continue
        only = bool(NO.fullmatch(w))
        n = 2 if only else len(re.sub(r"\s", "", w)) + 1
        if strict and (only or WEAK.match(w) or len(re.sub(r"\s", "", w)) < 2):
            continue
        if not best or n > best[0]:
            best = (n, m.span())
    return best


def choose(q: dict, t: str, strict: bool = False):
    """(보기 번호, 맞은 자리) 또는 None. 둘이 비기면 고르지 않고 다시 묻게 함"""
    for i, o in enumerate(q["opts"]):
        if t.strip() == o["t"]:
            return i, (0, len(t))
    if not strict and (m := re.fullmatch(r"\s*(\d)\s*번?\s*(?:이요|요|이에요)?\s*", t)) and 1 <= int(m[1]) <= len(q["opts"]):
        return int(m[1]) - 1, m.span()
    r = sorted(((f[0], i, f[1]) for i, o in enumerate(q["opts"]) if (f := _fit(o, t, strict))), reverse=True)
    if len(r) > 1 and r[0][0] == r[1][0]:      # 비기면 뒤에 말한 쪽: '옆 사람은 되는데 저만 안 돼요'
        r.sort(key=lambda x: (x[0], x[2][0]), reverse=True)
    if not r or len(r) > 1 and r[0][0] == r[1][0] and r[0][2] == r[1][2]:
        return None
    return r[0][1], r[0][2]


def _more(w: Walk, t: str) -> None:
    """한 문장에 여러 가지를 말했으면 이미 답한 물음은 건너뜀"""
    for _ in range(5):
        if not w.q or not (c := choose(w.q, t, True)):
            return
        w.pick(c[0])
        t = t[:c[1][0]] + " " * (c[1][1] - c[1][0]) + t[c[1][1]:]


def _say(t: str) -> str:
    """답으로 한 말에서 같은 뜻을 한 낱말로"""
    for a, b in ((r"아이\s*피|\bIP\b", "ip"), (r"피\s*시|컴터|컴(?=[이은만\s])|데스크톱(?!만)", "pc"), (r"핸드폰|(?<![가-힣])폰(?=[에으은이만\s])|모바일", "휴대폰"), (r"\b169(?=로|\s*로|으로|이|\b(?!\.))", "169.254"), (r"아니(?:요|오)?[,.]?\s*(?=$)", "안 됨"), (r"(?<![가-힣])저는|(?<![가-힣])전(?=\s*안)", "저만"), (r"다들|모든\s*사람|전\s*(?:직원|층)", "전체"), (r"(?:우리|저희)\s*(?:팀|부서|파트|사무실)", "한 부서")):
        t = re.sub(a, b, t, flags=re.I)
    return t


# 증상을 말할 때 흔히 붙는 말. 이 밖의 낱말(제품 이름, 'NAC 때문에', '바꾼 뒤', '파일 복사')이 있으면 사정이 구체적인 것이라 되묻지 않고 카드에 맡김
_PLAIN = re.compile(
    r"다른|옆|나머지|" + MAC["{no}"] + r"\S*|" + MAC["{slow}"] + r"\S*|" + MAC["{cut}"] + r"\S*|안\s*(?:들려|들리|켜|울|보)\S*|한쪽만?|들려\S*|지직\S*|깜빡\S*|다운(?:됐|되|돼|이)?\S*|거부\S*|timeout|timed\s*out|"
    r"인터넷|네트워크|네트웍|사내망|업무망|통신|와이파이|wi-?fi|무선|유선|랜선?|케이블|선|전화기|인터넷\s*전화|내선|통화|소리|vpn|브이피엔|터널|서버|프린터|복합기|그룹웨어|파일\s*서버|공유\s*폴더|nas|카메라|cctv|화면|영상|출력|인쇄|"
    r"업링크|포트|인터페이스|링크|스위치|코어|층|라우터|방화벽|네트워크\s*장비|장비|ssh|텔넷|ip|주소|dhcp|vlan|브이랜|대역|핑|ping|접속|연결|로그인|원격|신호|속도|사이트|홈페이지|웹|불빛|램프|불|"
    r"\d+\s*층|[가-힣]{1,4}(?:팀|부서|지점|지사|공장|사업장|매장)|회사|본사|건물|사무실|회의실|자리|컴퓨터|노트북|pc|휴대폰|제|저만|저|나만|내|저희|우리|혼자|한\s*(?:대|명|사람|층|부서|곳)|여러\s*(?:대|명)|사람들?|직원들?|사용자들?|전체|전부|모두|다들|다|아무도|일부|특정|재택(?:인데|근무)?|집|출장|"
    r"erp|\bsap\b|\bmes\b|\bwms\b|\bcrm\b|전자\s*결재|결재|업무|인사|회계|주문|예약|재고|생산|물류|시스템|프로그램|포털|인트라넷|쇼핑몰|오류|에러|\b[45]\d\d\b|뜨\S*|떠\S*|떴\S*|열리\S*|열려\S*|문제인지|탓\S*|쪽\S*|어느\s*쪽|어떻게\s*(?:알|구분|가려)\S*|구분\S*|가리\S*|나와\S*|이거|이게|혹시|사내|난대\S*|난리\S*|난다\S*|나요|모르\S*|헷갈\S*|하얀|흰|빈|경고|인증서|로딩\S*|멈\S*|죽었\S*|터졌\S*|"
    r"갑자기|자꾸|계속|요즘|오늘|어제|아침|점심|오전|오후|부터|지금|방금|너무|엄청|많이|매우|좀|조금|가끔|간헐적?(?:으로)?|자주|수시로|또|아예|전혀|이상|하루\s*종일|항상|"
    r"신고|문의|연락|들어왔?\S*|왔\S*|왔|합니다|하는데|한다고|한대\S*|하네\S*|같아\S*|같은데|왜|이러\S*|이래\S*|그래\S*|어떡\S*|어떻게\s*(?:해|하)\S*|뭐부터\S*|봐야\S*|도와\S*|급해\S*|해결\S*|문제\S*|상황\S*|꽂았\S*|꽂아도|꽂혀\S*|있는데|했는데|하면|"
    r"(?:다른|옆|나머지)\s*(?:층|부서|자리|vlan|사람|pc|곳|데|건물)\S*|되는데|되고|돼|됨|됩니다|잘|받아\S*|받는데|안에서|사이|끼리|간에?|서로|\b\d{1,4}\b|169\.254\S*", re.I)
_TAIL = tuple("은 는 이 가 을 를 도 만 에서만 에서 에게 에 으로 로 의 와 과 이랑 랑 하고 이에요 예요 이요 요 네 죠 데 고 라고 다고 다 대 래 서 나 니 어 아 인데 인 번 씩 쯤 쪽 때 된다고 들".split())


def _stem(w: str) -> str:
    """끝에 붙은 토씨와 말끝을 모두 뗀 앞부분. 뒤에서부터 한 번만 훑음 ('다고' 를 '다'+'고' 로도 볼 수 있어 정규식으로 하면 길게 되풀이한 글에서 멈춤)"""
    ok = [False] * len(w) + [True]
    for i in range(len(w) - 1, -1, -1):
        ok[i] = any(ok[i + len(t)] for t in _TAIL if w.startswith(t, i))
    return w[:ok.index(True)]


def plain(q: str, first: dict) -> bool:
    """막연한 말뿐인지. 모르는 낱말이 두 글자 넘게 남으면 구체적인 질문으로 봄"""
    t = q
    for o in first["opts"]:
        if f := _fit(o, t, True):
            t = t[:f[1][0]] + " " + re.sub(r"^\S+", "", t[f[1][1]:])      # 낱말 끝까지
    return not any(_stem(w) for w in re.findall(r"[가-힣A-Za-z]+", _PLAIN.sub(" ", t)))


def match(q: str) -> str:
    """막연한 증상이면 장애 이름, 아니면 빈 글자"""
    if len(q) > 160 or "\n" in q or SKIP.search(q) or TECH.search(q):
        return ""
    for k, d in load().items():
        if any(r.search(q) for r in d["when"]) and not (d["not"] and d["not"].search(q)):
            return k if plain(_say(q), d["q"][d["first"]]) else ""
    return ""


def start(q: str) -> dict | None:
    if not (k := match(q)):
        return None
    w = Walk(k, [])
    _more(w, _say(q))
    return show(w, first=True)


def step(tok, q: str) -> dict | None:
    """앞 물음에 대한 답이면 다음 물음이나 결론. 다른 질문이면 None"""
    w = read(tok)
    if not w:
        return None
    s = q.strip()
    if AGAIN.match(s):
        return show(Walk(w.root, [], w.sw, w.fw), first=True)
    if BACK.match(s):
        return show(Walk(w.root, w.path[:-1], w.sw, w.fw))
    os_ = C.which(s)[0] if len(s) < 40 else []
    if w.end:
        if GIVE.search(s) and len(s) < 40:
            return give(w)
        if os_ and re.search(r"명령|으로|로\b|에서|는\??$", s) and (x := next((o for o in os_ if o in SW + FW), "")):
            w.sw, w.fw = (x, w.fw) if x in SW else (w.sw, x)
            return show(w)
        return None
    if ALL.search(s) and len(s) < 30:
        return show(w, every=True)
    if s == NONE or DUNNO.match(s) and len(s) < 40:
        return show(w, help_=True)
    s = s if any(s == o["t"] for o in w.q["opts"]) else _say(s)
    c = choose(w.q, s) if len(s) <= 160 and "\n" not in s else None
    if c and not (SKIP.search(s) and s != w.q["opts"][c[0]]["t"]):
        w.pick(c[0])
        _more(w, s[:c[1][0]] + " " * (c[1][1] - c[1][0]) + s[c[1][1]:])
        return show(w)
    return None


def again(tok) -> dict | None:
    """앞 물음을 그대로 다시 보이기 (알아듣지 못했을 때, 출력을 읽어 준 뒤에 이어 묻기)"""
    w = read(tok)
    return show(w) if w and w.q else None


def vague(q: str) -> bool:
    """물음에 대한 답 같은데 알아듣지 못한 짧은 말. 다른 것을 묻는 말이면 False"""
    return len(q.strip()) <= 25 and "\n" not in q and not SKIP.search(q) and not re.search(r"\?|어떻게|왜|어디|무엇|언제|알려|보여|[A-Za-z]{4,}", q)


def _ends(w: Walk) -> list:
    """지금 자리에서 닿을 수 있는 결론들. 물은 순서대로"""
    out, seen, todo = [], set(), [w.at]
    while todo:
        at = todo.pop(0)
        if at in seen:
            continue
        seen.add(at)
        if at[2]:
            out.append((at[0], load()[at[0]]["end"][at[2]]))
        else:
            todo += [_go(at[0], o["to"]) for o in load()[at[0]]["q"][at[1]]["opts"]]
    return out


def _cmds(os_: str, keys: list) -> tuple:
    B = C.BOOK.load().get(os_)
    L = [r for k in keys if B and (r := B["key"].get(k))]
    return [f"`{r.cmd}` :: {r.desc}" for r in L], any(C.SAMPLE.search(r.cmd) for r in L)


def show(w: Walk, first: bool = False, help_: bool = False, every: bool = False) -> dict:
    D = load()
    said = [f"- **{a.rstrip('?')}:** {b}" for a, b in w.said]
    if every and w.q:
        md = [*said, "묻지 않고 지금 남은 후보를 모두 보여 드립니다. 위에서부터 확인하세요."]
        md += [f"#### {e['title']}\n" + "\n".join(f"- **{a}:** {b}" for a, b in e["why"][:2]) for _, e in _ends(w)[:12]]
        return {"title": D[w.root]["title"], "md": "\n".join(md), "opts": [{"t": o["t"], "q": o["t"]} for o in w.q["opts"]] + [{"t": "처음부터 다시", "q": "처음부터 다시", "c": 1}], "diag": w.key(), "cards": [], "end": False}
    if q := w.q:
        md = ["몇 가지만 여쭤보고 원인을 좁혀 드리겠습니다."] if first and not said else ["여기까지 알아들었습니다."] if first else []
        md += said + [f"#### {q['ask']}"]
        if help_:
            md.append(q["help"] or "가장 가까운 것을 고르세요. 어느 쪽인지 모르면 '질문 없이 답만 보기'를 누르세요.")
        opts = [{"t": o["t"], "q": o["t"]} for o in q["opts"]]
        if q["help"] and not help_:
            opts.append({"t": NONE, "q": NONE, "c": 1})
        opts.append({"t": LIST, "q": LIST, "c": 1})
        if w.path:
            opts.append({"t": "뒤로", "q": "뒤로", "c": 1})
        return {"title": D[w.root]["title"], "md": "\n".join(md), "opts": opts, "diag": w.key(), "cards": [f"base:{x}" for x in D[w.root]["card"]] if first else [], "end": False}
    e = w.end
    md = [*said, *([f"#### 어디 문제인가\n**{e['who'][1]}**"] if e["who"][1] else []), *([e["head"]] if e["head"] else []), "#### 의심되는 순서"]
    md += [f"{i}. **{a}:** {b}" for i, (a, b) in enumerate(e["why"], 1)]
    if e["pc"]:
        md += ["#### PC에서 확인", *(f"`{a}` :: {b}" for a, b in e["pc"])]
    sw, fw, sample = w.sw or "iosxe", w.fw or "fortios", False
    for name, o, keys in (("스위치, 라우터에서 확인", sw, e["sw"]), ("방화벽에서 확인", fw, e["fw"])):
        L, s = _cmds(o, keys)
        if L:
            md += [f"#### {name} ({SHORT.get(o, o)})", *L]
            sample = sample or s
    if sample:
        md.append("명령의 포트 번호와 IP는 예시입니다. 실제 값으로 바꿔서 치세요.")
    md.append("방금 한 작업 뒤에 생긴 일이면 원인을 찾기 전에 그 작업부터 되돌려 보세요. 명령의 출력을 여기에 붙여 넣으면 읽어 드립니다.")
    opts = [{"t": f"{SHORT[o]} 명령으로", "q": f"{SHORT[o]} 명령으로 보기"} for o in ([x for x in SW[:7] if x != sw] if e["sw"] else []) + ([x for x in FW[:4] if x != fw] if e["fw"] else []) if o in SHORT]
    opts += [{"t": SEND, "q": SEND, "c": 1}, {"t": "뒤로", "q": "뒤로", "c": 1}, {"t": "처음부터 다시", "q": "처음부터 다시", "c": 1}]
    return {"title": e["title"], "md": "\n".join(md), "opts": opts, "diag": w.key(), "cards": [f"base:{x}" for x in e["card"]], "end": True}


def give(w: Walk, names: list | None = None) -> dict:
    """좁힌 결과를 담당자에게 넘길 글로. 답한 것을 '확인한 것'으로 적음"""
    import askbox as AB
    e = w.end
    o = AB.owner("", e["who"][0] or "net")
    done = [f"{a.rstrip('?')}: {b}" for a, b in w.said]
    L = ["안녕하세요. 아래 증상을 확인하다가 담당하시는 쪽의 확인이 필요해 연락드립니다.", "", f"1. 증상: {load()[w.root]['title'].split(':')[0]}", "2. 시작된 때: ", "3. 확인한 것"]
    L += [f"   - {x}" for x in done] or ["   - "]
    L += [f"4. 지금까지의 판단: {e['title']}" + (f". {e['who'][1]}" if e["who"][1] else ""), "5. 확인을 부탁드리는 것"]
    L += [f"   - {a}" for a, _ in e["why"][:4]]
    L += ["6. 함께 보내는 자료", *(f"   - {x}" for x in o["take"]), "", "확인 결과와 예상 복구 시간을 알려 주시면 사용자에게 안내하겠습니다. 감사합니다."]
    md = [f"**{o['name']}**에게 보낼 글입니다. 빈칸을 채우고, 서버 이름과 시각을 꼭 넣으세요.", "```", *L, "```", "명령의 결과(핑, 포트 시험, 오류 화면)를 함께 붙이면 다시 묻는 일이 줄어듭니다."]
    return {"title": "담당자에게 넘길 글", "md": "\n".join(md), "opts": [{"t": "뒤로", "q": "뒤로", "c": 1}, {"t": "처음부터 다시", "q": "처음부터 다시", "c": 1}], "diag": w.key(), "cards": [], "end": True}


def check() -> list[str]:
    """자료 검사: 없는 곳으로 가는 보기, 쓰이지 않는 물음과 결론, 사전에 없는 열쇠, 없는 카드"""
    import askbox as AB
    D, bad, used, owners = load(), [], set(), AB.owners()
    keys = {k for o in C.BOOK.load().values() for k in o["key"]}
    ids = {c["id"] for c in K.IDX.items} if K.IDX.items else set()
    for t, d in D.items():
        used.add((t, d["first"], ""))
        for q in d["q"].values():
            for o in q["opts"]:
                try:
                    at = _go(t, o["to"])
                    used.add(at)
                    if at[1] and at[1] not in D[at[0]]["q"]:
                        bad.append(f"{t}: {o['to']} 없음")
                except (KeyError, StopIteration):
                    bad.append(f"{t}: {o['to']} 없음")
    for t, d in D.items():
        bad += [f"{t}: 물음 {q} 에 가는 길이 없음" for q in d["q"] if (t, q, "") not in used]
        bad += [f"{t}: 없는 카드 {c}" for c in d["card"] if ids and f"base:{c}" not in ids]
        for e in d["end"].values():
            if (t, "", e["id"]) not in used:
                bad.append(f"{t}: 결론 {e['id']} 에 가는 길이 없음")
            bad += [f"{e['id']}: 사전에 없는 열쇠 {k}" for k in e["sw"] + e["fw"] if k not in keys]
            if e["who"][0] and e["who"][0] not in {o["id"] for o in owners}:
                bad.append(f"{e['id']}: 없는 담당 {e['who'][0]}")
            bad += [f"{e['id']}: 없는 카드 {c}" for c in e["card"] if ids and f"base:{c}" not in ids]
    return bad
