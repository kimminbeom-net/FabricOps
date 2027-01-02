"""FabricOps · 사내 AI: 말로 적은 값으로 설정 초안 만들기. 'VLAN 10,20,30 만들고 24번 포트를 트렁크로'

- 모델을 쓰지 않음. 질문에서 읽은 값만 넣고, 빠진 값은 <이렇게> 비워 두고 무엇이 빠졌는지 적음. 값을 지어내지 않음
- 무엇을 어떻게 알아들었는지 먼저 보여 주고, 넣기 전에 볼 것과 넣은 뒤 확인, 되돌리는 법을 함께 냄
- 장비에 접속하거나 넣지 않음. 저장 명령은 확인한 뒤에 치도록 따로 적음
"""
from __future__ import annotations

import ipaddress
import re

import cmds as C
import gloss as G
import provision as P
import readout as R
from calc import _josa, _plen

OSN = {"ios": ("Cisco IOS · IOS-XE", "ios-sw", "GigabitEthernet1/0/", "시스코"), "nxos": ("Nexus NX-OS", "nxos", "Ethernet1/", "넥서스"), "eos": ("Arista EOS", "eos", "Ethernet", "아리스타"), "aoscx": ("Aruba AOS-CX", "aoscx", "1/1/", "아루바 CX"),
       "junos": ("Juniper Junos", "junos", "ge-0/0/", "주니퍼"), "vrp": ("Huawei VRP", "vrp", "GigabitEthernet0/0/", "화웨이")}
FROM = {"iosxe": "ios", "nxos": "nxos", "eos": "eos", "aoscx": "aoscx", "junos": "junos", "huawei": "vrp"}
DO = re.compile(r"(?:파|걸어|뿌려|통과\s*시켜|잡고|등록해?|올려|내려|돌려|끊어|깔아|물려|태워|나눠|심어|채워|띄워|구축해?|(?<!설명)(?<!확인)(?<!정리)(?<!비교)해)\s*(?:줘|주세요|주라|줄래)|(?:해|잡아|걸어|넣어|만들어)\s*(?:주세요|주라|줄래|달라)|부탁|만들|만드|생성|설정|구성|넣어|넣고|넣는|추가|할당|배정|바꿔|바꾸|변경|묶|열어|막아|차단|허용|지정|잡아|짜\s*줘|작성|써\s*줘|해\s*줘|해줄래|꺼\s*줘|끄고|켜\s*줘|켜고|컨피그|config|세팅|셋팅|적용|붙여|연결|셧\s*다운|shutdown|(?<![가-힣])켜기|끄기|닫기", re.I)
HOW = re.compile(r"방법|하는\s*법|어떻게|뭐야|뭐지|무엇|왜|차이|예시|예제|샘플|안\s*(?:돼|되|됨|붙|열|잡)|느려|끊|확인|보는|조회|지우|지워|삭제|빼(?!고)|제거|없애|이유|의미|뜻|어디|어느|알려|보여|설명해|(?:[가-힣](?:야|니|까|나요|가요|는지)|요)\s*\?*\s*$(?<!줘요)(?<!세요)(?<!까요)(?<!고요)")
KO = {"사무실": "OFFICE", "사무": "OFFICE", "서버": "SERVER", "무선": "WIFI", "와이파이": "WIFI", "손님": "GUEST", "게스트": "GUEST", "방문자": "GUEST", "전화": "VOICE", "음성": "VOICE", "관리": "MGMT", "사용자": "USERS", "직원": "STAFF", "프린터": "PRINTER", "개발": "DEV", "회계": "FINANCE", "재무": "FINANCE", "영업": "SALES",
      "인사": "HR", "공장": "FACTORY", "창고": "WAREHOUSE", "cctv": "CCTV", "카메라": "CCTV", "회의실": "MEETING", "임원": "EXEC", "교육": "TRAINING", "보안": "SECURITY", "스토리지": "STORAGE", "백업": "BACKUP"}
_N1 = r"\d{1,2}(?:\s*번)?(?:\s*(?:,|~|-|부터|에서|와|과|이랑|랑|하고|·|\s)\s*\d{1,2}(?:\s*번)?(?:\s*까지)?(?=[\s,~\-번은는을를까부에와과]))*"
_N = r"\d{1,4}(?:\s*번)?(?:\s*(?:,|~|-|부터|에서|및|와|과|이랑|랑|하고|·)\s*(?:vlan\s*)?\d{1,4}(?:\s*번)?(?:\s*까지)?)*"
_EXP = r"(?:(?:TenGigabitEthernet|TwoGigabitEthernet|FiveGigabitEthernet|GigabitEthernet|FastEthernet|Ethernet|TwentyFiveGigE|HundredGigE|XGigabitEthernet|Gi|Te|Fa|G(?=\d)|T(?=\d)|Eth|Et|Twe|Hu|GE|XGE|ge-|xe-|et-)\s?)?\d+/\d+(?:/\d+)?(?:\s*[-~]\s*(?:[A-Za-z\-]+)?(?:\d+/)*\d+)?"
SVC = {"https": ("tcp", "443"), "http": ("tcp", "80"), "ssh": ("tcp", "22"), "rdp": ("tcp", "3389"), "원격 데스크톱": ("tcp", "3389"), "dns": ("udp", "53"), "텔넷": ("tcp", "23"), "telnet": ("tcp", "23"), "smb": ("tcp", "445"), "ftp": ("tcp", "21"), "ntp": ("udp", "123"), "snmp": ("udp", "161"), "mysql": ("tcp", "3306"), "mssql": ("tcp", "1433"), "smtp": ("tcp", "25")}


class Stop(Exception):
    """값이 잘못돼 만들 수 없음"""


def _nums(s: str, what: str, lo: int, hi: int) -> list[int]:
    out: list[int] = []
    for m in re.finditer(r"(\d+)(?:\s*번)?(?:\s*(?:~|-|부터|에서)\s*(?:vlan\s*)?(\d+))?", s, re.I):
        a, b = int(m[1]), int(m[2] or m[1])
        for x in (a, b):
            if not lo <= x <= hi or what == "VLAN" and 1002 <= x <= 1005:
                raise Stop(f"{what} {x}은(는) 쓸 수 없는 번호입니다. " + ("VLAN은 1 ~ 4094이고 1002 ~ 1005는 예약돼 있습니다." if what == "VLAN" else ""))
        if b < a or b - a > 200:
            raise Stop(f"{what} 범위를 확인하세요: {m[0]}")
        out += range(a, b + 1)
    return list(dict.fromkeys(out))


class Req:
    """질문 하나에서 읽은 것"""

    def __init__(self, q: str, o: str):
        self.o, self.q = o, q
        self.vlan: dict = {}
        self.trunk, self.access, self.svi, self.lag, self.l3, self.route, self.dhcp, self.relay, self.ospf, self.acl = [], [], [], [], [], [], [], [], [], []
        self.ntp, self.log, self.off, self.on, self.desc = [], [], [], [], []
        self.host = ""
        self.gw = ""              # 관리 IP 의 게이트웨이
        self.ask: list = []       # 빠진 값
        self.note: list = []      # 이렇게 보았음
        self.miss: list = []      # 알아듣지 못한 부분
        self.fast = False         # PortFast 를 말했나
        self.guess = False        # 포트 이름을 짐작했나
        self.ips: list = []
        self.pt: list = []
        self.ko: list = []        # 영문으로 바꾼 이름

    # ---- 값
    def ip(self, i: int) -> tuple:
        return self.ips[i]

    def ports(self, s: str) -> list:
        """'1~10' 이나 'Gi1/0/1-24' → 그 제조사의 [(앞부분, 처음, 끝)]"""
        o = OSN[self.o]
        out = []
        for x in re.split(r"\s*(?:,|및|와|과|이랑|랑|하고|·)\s*|(?<=\d)\s+(?=\d)", re.sub(r"(?<=\d) (?=[~-])|(?<=[~-]) (?=\d)", "", re.sub(r"\s*번(?:\s*포트)?\s*(?=부터|에서|까지|[,~\-]|및|와|과|이랑|랑|하고|·|$)", "", s).replace("번", " ")).strip()):
            x = re.sub(r"\s*(?:부터|에서|~)\s*", "-", x).replace("까지", "").strip()
            if not x:
                continue
            if "/" not in x and re.fullmatch(r"\d+(?:-\d+)?", x):
                self.guess = True
                x = o[2] + x
            try:
                out += P.ports(x, o[1], "포트")
            except P.Bad as e:
                raise Stop(str(e.detail))
        return out


def names(ps: list) -> str:
    return ", ".join(f"{p}{a}" if a == b else f"{p}{a}-{b}" for p, a, b in ps)


def _clauses(q: str) -> list[str]:
    q = re.sub(r"(?<!\d)(?<!\d )(?<=[가-힣])고\s*,?\s+", "고\n", q)
    q = re.sub(r"\s*(?:그리고|그 다음에?|그다음|그런 다음|다음으로)\s*", "\n", q)
    q = re.sub(r",\s*(?=(?:Te|Gi|Fa|Eth?|Twe|Hu|G|GE|XGE|ge-|xe-|et-)[A-Za-z]{0,18}\s?\d+/)", " 및 ", q, flags=re.I)
    q = re.sub(r",\s*(?=[^\d\s‹])|;|(?<=[가-힣])\.\s+", "\n", q)
    return [x.strip() for x in q.split("\n") if x.strip()]


def parse(q: str, o: str) -> Req:
    r = Req(q, o)
    s = " ".join(q.replace("\n", " , ").split())
    s = re.sub(r"(?<![\w./])(?:ws-)?c?(?:2960|3560|3650|3750|3850|4500|6500|9200|9300|9400|9500|9600)[a-z]{0,2}(?![\w./])(?=\s*(?:에서|에|의|스위치|장비|\d{1,2}\s*번))", " ", s, flags=re.I)      # 모델 번호

    def ip_(m):
        a, p = m[1], m[2] or m[3]
        if any(int(x) > 255 for x in a.split(".")):
            raise Stop(f"{a}은(는) IP 주소가 아닙니다. 한 자리는 255까지입니다.")
        if p and "." in p:
            if (n := _plen(p)) is None:
                raise Stop(f"{p}은(는) 서브넷 마스크가 될 수 없는 값입니다.")
            p = n
        if p is not None and int(p) > 32:
            raise Stop(f"/{p}은(는) 없는 크기입니다. /32까지입니다.")
        r.ips.append((a, int(p) if p is not None else None))
        return f" ‹{len(r.ips) - 1}› "
    s = re.sub(r"(?<![\d.])(\d{1,3}(?:\.\d{1,3}){3})(?:\s?/\s?(\d{1,2}|\d{1,3}(?:\.\d{1,3}){3})|\s+(?:,\s*)?(?:(?:서브넷\s*)?마스크|netmask|mask)?\s*(?:는|은|:)?\s*((?:255|254|252|248|240|224|192|128)(?:\.\d{1,3}){3}))?(?![\d.])", ip_, s)
    if m := re.search(r"(?:장비\s*이름|호스트\s*네임|호스트\s*이름|hostname)\s*(?:은|는|을|를|:)?\s*([A-Za-z][A-Za-z0-9\-]{0,62})", s, re.I):
        r.host = m[1]
        s = s.replace(m[0], " , ")
    def cnt_(m):      # '포트 24개', '24개 포트' 는 24번 포트가 아니라 1~24번
        n = int(m[1] or m[2])
        if not 1 < n <= 96:
            return m[0]
        r.note.append(f"포트 {n}개를 1번부터 {n}번까지로 보았습니다.")
        return f" 1~{n}번 포트"
    s = re.sub(r"(?:포트|port)\s{0,2}(\d{1,2})\s{0,2}개(?:\s{0,2}(?:전부|모두|다))?|(?<![\d‹/])(\d{1,2})\s{0,2}개\s{0,2}(?:의\s{0,2})?(?:포트|port)", cnt_, s, flags=re.I)
    # VLAN 이름: 10(사무실), 10번(USERS)
    nm: dict = {}

    def nm_(m):
        w = m[2].strip()
        v = w.upper().replace(" ", "_") if re.fullmatch(r"[A-Za-z][A-Za-z0-9_\- ]{0,31}", w) else next((b for a, b in KO.items() if a in w.lower()), "")
        nm[int(m[1])] = v
        if not v:
            r.note.append(f"VLAN {m[1]}의 한글 이름 '{w}': 장비에 넣을 영문 이름을 몰라 비워 두었습니다.")
        elif not w.isascii():
            r.ko.append(f"{w} → {v}")
        return m[1]
    s = re.sub(r"(\d{1,4})\s*번?\s*\(\s*([^()\d][^()]{0,30})\)", nm_, s)
    for m in re.finditer(r"(?:vlan|브이랜)\s*(\d{1,4})\s+([A-Za-z][A-Za-z0-9_\-]{1,30})(?=\s*(?:을|를|로|으로)?\s*(?:만들|생성|추가))", s, re.I):
        if not re.fullmatch(r"(?i)vlan|access|trunk|port|acl|ospf|hsrp|vrrp|dhcp|svi|native|voice", m[2]):
            nm[int(m[1])] = m[2].upper()
            s = s.replace(m[0], f"VLAN {m[1]} ")
    for m in re.finditer(r"(?:vlan|브이랜)\s*(\d{1,4})\s*번?([^\d‹]{0,16}?)이름(?:은|을|:)?\s*([A-Za-z][A-Za-z0-9_\-]{0,31})", s, re.I):
        nm[int(m[1])] = m[3].upper()
        s = s.replace(m[0], f"VLAN {m[1]} {m[2]} ")
    # ---- 말투를 한 모양으로 맞춘다. 숫자가 VLAN 인지 포트인지 여기서 갈린다
    sub = lambda a, b, t: re.sub(a, b, t, flags=re.I)      # noqa: E731
    s = sub(r"(vlan|브이랜)\s*번호(?:는|은)?\s*(?=\d)", r"\1 ", s)
    s = sub(r"(?<![\d‹/~\-.])(?<![~\-] )(\d{1,4})\s*번\s*(?:vlan|브이랜)(?!\s*\d)", r"vlan \1", s)      # '10번 VLAN'
    s = sub(r"((?:vlan|브이랜)\s*)((?:\d{1,4}\s+)+\d{1,4}(?!\d))(?!\s*(?:번\s*)?(?:포트|port)|\s*[~/.\-]|\s*번|\s*부터)", lambda m: m[1] + re.sub(r"\s+", ",", m[2]), s)      # 'vlan 11 12 13'
    s = re.sub(r"(?<![\d‹/])((?:\d{1,4}\s+)+\d{1,4})(?=\s*만?\s*(?:을|를)?\s*(?:허용|통과|지나))", lambda m: re.sub(r"\s+", ",", m[1]), s)
    s = sub(rf"허용\s*(?:할\s*)?(?:vlan|브이랜)\s*(?:은|는|을|를|:)?\s*((?:\d{{1,4}}\s+)+\d{{1,4}}|{_N})(?:\s*(?:으로|로))?", lambda m: f"vlan {re.sub(r'(?<=[0-9]) +(?=[0-9])', ',', m[1])} 허용 ", s)
    s = sub(r"(?<![가-힣A-Za-z])허용\s*(?:은|는|:)?\s*(\d{1,4}(?:\s*,\s*\d{1,4})+|\d{1,4})(?=\s|$)(?!\s*번?\s*(?:포트|port))", r"vlan \1 허용 ", s)
    s = re.sub(r"(?<![\d‹/])(\d{1,2})\s*번\s+(?=\d{1,2}\s*번)", r"\1번, ", s)      # '23번 24번은'
    # 'VLAN 10은 1~8번' 은 포트가 뒤에 온 것
    s = sub(rf"(?:vlan|브이랜)\s*(\d{{1,4}})\s*번?\s*(?:은|는|에는|에|엔)\s*({_N1})(?:\s*번(?!\s*(?:vlan|브이랜))(?:\s*포트)?|\s*포트)", r" ;포트 \2 vlan \1 ", s)
    s = sub(rf"(?:vlan|브이랜)\s*(\d{{1,4}})\s*번?\s*(?:은|는|에는|에|엔)\s*({_EXP}(?:\s*,\s*{_EXP})*)", r" ;포트 \2 vlan \1 ", s)
    # '1번 포트는 10, 2번 포트는 20' 은 앞에서 말한 VLAN 번호일 때만
    said = {x for m in re.finditer(rf"(?:vlan|브이랜)\s*({_N})", s, re.I) for x in re.findall(r"\d+", m[1])}
    s = re.sub(rf"(?:(?<=^)|(?<=[\s,]))({_N1})\s*번?\s*포트\s*(?:은|는)\s*(\d{{1,4}})\s*번?(?=\s*(?:,|으로|로|에|$))", lambda m: f" ;포트 {m[1]} vlan {m[2]} " if m[2] in said else m[0], s)

    # '1~4번은 vlan 10, 5~8번은 vlan 20, 24번은 트렁크' 에서 앞 번호는 포트
    def pt_(m):
        t, keep = m[1], ""
        if re.search(r"(?:vlan|브이랜)\s*$", m.string[:m.start()], re.I):      # 'vlan 10, 5~8번은' 에서 10 은 앞의 VLAN
            keep, _, t = t.partition(",")
            if not t.strip():
                return m[0]
        return f"{keep} ;포트 {t.strip()} "
    to = r"(?=(?:일반\s*|액세스\s*|access\s*)?(?:(?:vlan|브이랜)\s*\d|(?:트렁크|trunk)|(?:액세스|access)))"
    s = sub(rf"(?:(?<=^)|(?<=[\s,]))({_N1})\s*(?:번\s*)?(?:포트\s*)?(?:은|는|을|를|에는|에)\s*" + to, pt_, s)
    s = sub(rf"(?:(?<=^)|(?<=[\s,]))({_N1})\s*(?:번(?:\s*포트)?|포트)\s+" + to, pt_, s)
    s = sub(rf"(?:(?<=^)|(?<=[\s,]))({_EXP}(?:\s*,\s*{_EXP})*)\s*(?:번\s*)?(?:포트\s*)?(?:은|는|을|를|에는|에)?\s+" + to, r" ;포트 \1 ", s)
    last = None      # 앞 절의 트렁크나 묶음: 'VLAN 10, 20 만 허용' 이 뒤에 따라올 때
    for c in _clauses(s):
        c0 = c
        if last is not None and "vlans" in last and not re.search(r"vlan|브이랜|포트|‹", c, re.I) and (m := re.search(rf"^\s*({_N})\s*만?\s*(?:을|를)?\s*(?:허용|통과|지나)", c)):      # '트렁크로 하고 10, 20만 통과'
            last["vlans"] = last["vlans"] + _nums(m[1], "VLAN", 1, 4094)
            continue
        if re.search(r"port\s?fast|포트\s?패스트", c, re.I):      # 일반 포트에는 늘 함께 넣음
            r.fast = True
            c = re.sub(r"(?:그리고\s?)?(?:spanning-tree\s?)?(?:port\s?fast|포트\s?패스트)(?:도|를|을)?\s?(?:켜|넣어|해|적용해?)?\s?(?:줘|주세요|고)?", " ", c, flags=re.I)
            if len(re.sub(r"[^가-힣A-Za-z0-9]", "", c)) < 3:
                continue
        if not (DO.search(c) or re.search(r"트렁크|trunk|액세스|access|‹|포트|vlan|(?:으로|로|에)$", c, re.I)):
            if (m := re.search(r"(?:우선\s*순위|priority)\s*(?:은|는)?\s*(\d{1,3})", c, re.I)) and r.svi:
                r.svi[-1]["pri"] = int(m[1])
            elif len(re.sub(r"\W", "", c)) > 3:
                r.miss.append(c)
            continue
        ps, vs, voice, nat = [], [], 0, 0
        if m := re.search(r"(?:음성|보이스|전화|voice)\s*(?:용\s*)?(?:vlan|브이랜)?\s*(?:은|는|을|를)?\s*(\d{1,4})\s*번?", c, re.I):
            voice = _nums(m[1], "VLAN", 1, 4094)[0]
            c = c.replace(m[0], " ")
        if m := re.search(r"(?:네이티브|native)\s*(?:vlan|브이랜)?\s*(?:은|는|을|를)?\s*(\d{1,4})\s*번?", c, re.I):
            nat = _nums(m[1], "VLAN", 1, 4094)[0]
            c = c.replace(m[0], " ")
        gid = 0
        if m := re.search(r"(?:port-?channel|포트\s*채널|이더\s*채널|po|lag|묶음)\s*(?:번호\s*)?(\d{1,3})\s*번?(?!\s*(?:포트|,\s*\d+\s*번?\s*포트))", c, re.I):
            gid = int(m[1])
            c = c.replace(m[0], " 이더채널 ")
        al = bool(re.search(r"(?:모든|전체|전부|다)\s*(?:vlan|브이랜)|(?:vlan|브이랜)\s*(?:은|는|을|를)?\s*(?:모두|전부|다|전체)\s*(?:허용|통과|지나)", c, re.I))

        def v_(m):
            t, more = m[1], ""
            if (k := re.match(r"\s*(?:번\s*)?(?:포트|port)", c[m.end():], re.I)) and len(re.findall(r"\d+", t)) > 1:      # 'VLAN 10, 20, 24번 포트' 의 24 는 포트
                i = max(x.start() for x in re.finditer(r"\d+", t))
                t, more = t[:i], t[i:]
            vs.extend(_nums(t, "VLAN", 1, 4094))
            return " " + more
        c = re.sub(rf"(?:vlan|브이랜)\s*(?:번호\s*)?({_N})", v_, c, flags=re.I)

        def p_(m):
            ps.extend(r.ports(m[1]))
            return " ‹포트› "
        if o == "eos":
            c = re.sub(r"(?<![A-Za-z])(?:et|eth|ethernet)\s?(\d{1,2}(?:\s*[-~]\s*\d{1,2})?)(?![\d/])\s*번?", r"포트 \1 ", c, flags=re.I)
        c = re.sub(rf"(?:포트|인터페이스|port|interface)?\s*((?<![\w/.]){_EXP}(?:\s*,\s*{_EXP})*)\s*번?\s*(?:포트|인터페이스)?", p_, c, flags=re.I)
        c = re.sub(rf"(?<![\w‹])({_N})\s*번?\s*(?:포트|인터페이스|port\b|구\b)(?!\s*채널)", p_, c, flags=re.I)
        c = re.sub(rf"(?:포트|인터페이스|port)\s*({_N})\s*번?", p_, c, flags=re.I)
        c = re.sub(rf"(?<![\w‹])({_N})\s*번?\s*(?:vlan|브이랜)", v_, c, flags=re.I)
        if not ps and (m := re.search(r"(?<![\w‹])(\d{1,2}\s*번\s*(?:부터|에서|~|-)\s*\d{1,2}\s*번?(?:\s*까지)?)", c)):
            ps.extend(r.ports(m[1]))
            c = c.replace(m[0], " ")
        if not ps and re.search(r"트렁크|trunk|액세스|access|꺼|끄|켜|묶|넣", c, re.I) and (m := re.search(rf"(?<![\w‹.])(\d{{1,2}}(?:\s*,\s*\d{{1,2}})*)\s*번(?!\s*(?:vlan|브이랜))", c, re.I)):      # '5번을 트렁크로'
            ps.extend(r.ports(m[1]))
            c = c.replace(m[0], " ")
        ip = [r.ips[int(x)] for x in re.findall(r"‹(\d+)›", c)]
        ex = None
        if m := re.search(r"‹(\d+)›\s*(?:~|-|부터|에서)\s*‹(\d+)›[^‹]{0,12}(?:제외|빼)", c):
            ex = (r.ips[int(m[1])][0], r.ips[int(m[2])][0])
        elif m := re.search(r"‹(\d+)›\s*(?:~|-|부터|에서)\s*(\d{1,3})\s*(?:번|까지)?[^‹\d]{0,10}(?:제외|빼)", c):
            a0 = r.ips[int(m[1])][0]
            ex = (a0, a0.rsplit(".", 1)[0] + "." + m[2])
        one = lambda rx: next((r.ips[int(m[1])] for m in [re.search(rf"(?:{rx})" + r"[^‹]{0,12}‹(\d+)›", c, re.I)] if m), None)      # noqa: E731
        pri = int(m[1]) if (m := re.search(r"(?:우선\s*순위|priority)\s*(?:은|는|을|를)?\s*(\d{1,3})", c, re.I)) else 0
        txt = re.search(r"(?:설명|description|디스크립션)\s*(?:은|는|을|를|에)?\s*[\"'“”]?([^\"'“”‹]+?)[\"'“”]?\s*(?:이?라고|으로|로|을|를|넣|달|$)", c, re.I)
        did = True
        if re.search(r"ntp|시각\s*서버|시간\s*서버|타임\s*서버", c, re.I) and ip:
            r.ntp += [a for a, _ in ip]
        elif re.search(r"syslog|시스로그|로그\s*서버|로깅|logging", c, re.I) and ip:
            r.log += [a for a, _ in ip]
        elif ip and r.vlan and not vs and not ps and re.search(r"관리\s*(?:용\s*)?(?:ip|아이피|주소)|mgmt\s*ip|(?:스위치|장비)\s*(?:ip|아이피|주소)", c, re.I):      # 'VLAN 100 만들고 관리 IP 10.0.100.5/24 게이트웨이 10.0.100.1'
            g = one(r"게이트웨이|gateway|gw")
            a = next((x for x in ip if x is not g), ip[0])
            r.svi.append({"vlan": max(r.vlan), "ip": a, "vip": "", "pri": 0})
            last = r.svi[-1]
            if a[1] is None:
                r.ask.append(f"{a[0]}의 마스크 (예: /24)")
            if g:
                r.gw = g[0]
        elif re.search(r"릴레이|relay|헬퍼|helper", c, re.I):
            if not ip:
                r.ask.append("DHCP 서버 IP")
            r.relay.append({"vlan": vs or [], "ip": [a for a, _ in ip]})
        elif r.dhcp and re.search(r"제외|빼|게이트웨이|gateway|dns", c, re.I) and ip and not vs and not ps and not re.search(r"경로", c):      # 'DHCP 만들고 게이트웨이는 …, DNS 는 …'
            d = r.dhcp[-1]
            d["gw"] = d["gw"] or (one(r"게이트웨이|gateway|gw") or ("",))[0]
            d["dns"] += [x[0] for x in [one(r"dns")] if x]
            d["ex"] = d["ex"] or ex
        elif re.search(r"dhcp", c, re.I):
            net = next(((a, p) for a, p in ip if p is not None and p < 31), None)
            r.dhcp.append({"net": net, "gw": (one(r"게이트웨이|gateway|gw|라우터") or (None,))[0], "dns": [a for a, _ in [x for x in [one(r"dns|디엔에스")] if x]], "ex": ex})
            if not net:
                r.ask.append("나눠 줄 대역 (예: 10.10.20.0/24)")
        elif re.search(r"ospf", c, re.I):
            ar = re.search(r"(?:area|영역|에어리어)\s*(\d{1,10})|(\d{1,4})\s*번?\s*(?:area|영역)", c, re.I)
            r.ospf.append({"nets": [(a, p) for a, p in ip], "area": (ar[1] or ar[2]) if ar else "0"})
            if not ar:
                r.note.append("OSPF 영역을 말하지 않아 area 0으로 보았습니다.")
            if not ip:
                r.ask.append("OSPF에 넣을 대역 (예: 10.10.0.0/16)")
        elif re.search(r"막|차단|허용|열어|\bacl\b", c0, re.I) and len(ip) >= 1 and not ps and not re.search(r"트렁크", c0) and (not re.search(r"vlan|브이랜", c0, re.I) or len(vs) == 1 and re.search(r"acl|에서|(?<![가-힣])막|차단|만\s*(?:허용|열)", c0, re.I)):
            sv = next((v for k, v in SVC.items() if re.search(rf"(?<![A-Za-z]){k}(?![A-Za-z])", c, re.I)), None)
            pn = re.search(r"(?<![\w‹/])(\d{1,5})(?!\s*›)(?:\s*번)?(?:\s*/\s*(tcp|udp))?", re.sub(r"‹\d+›", " ", c), re.I)
            proto, port = sv or (("udp" if re.search(r"udp", c, re.I) else "tcp", pn[1]) if pn else ("ip", ""))
            if port and not 0 < int(port) < 65536:
                raise Stop(f"포트 번호 {port}은(는) 65535를 넘습니다.")
            src, dst = (ip[0], ip[1]) if len(ip) > 1 else (None, ip[0]) if vs or re.search(r"(?:로|으로|에|행)\s*(?:가는|접속|나가는)|목적지", c) else (ip[0], None)
            r.acl.append({"deny": bool(re.search(r"막|차단|deny", c, re.I)), "src": src, "dst": dst, "proto": proto, "port": port, "on": vs[0] if vs else 0})
        elif re.search(r"기본\s*(?:경로|라우트|게이트웨이)|디폴트\s*(?:라우트|경로)?|default\s*route", c, re.I) and ip:
            r.route.append({"net": ("0.0.0.0", 0), "nh": ip[-1][0]})
        elif re.search(r"정적|스태틱|static|경로|라우팅|라우트", c, re.I) and len(ip) >= 2:
            a = next((x for x in ip if x[1] is not None), ip[0])
            r.route.append({"net": a, "nh": next(x[0] for x in ip if x is not a)})
        elif re.search(r"hsrp|vrrp|가상\s*ip|vip|대표\s*ip|게이트웨이\s*이중화", c, re.I):
            vip = one(r"가상\s*(?:ip|아이피)?|vip|대표\s*(?:ip)?")
            real = next((x for x in ip if x is not vip and x[1] is not None), None) or next((x for x in ip if x is not vip), None)
            e = next((x for x in r.svi if vs and x["vlan"] == vs[0] or not vs and last is x), None)
            if not e:
                e = {"vlan": vs[0] if vs else 0, "ip": None}
                r.svi.append(e)
            if real:
                e["ip"] = real
            e.update(vip=vip[0] if vip else "", pri=pri)
            for k, w in ((e["vlan"], "HSRP를 쓸 VLAN 번호"), (e["ip"], "이 장비가 쓸 실제 IP (예: 10.10.10.2/24)"), (vip, "가상 IP")):
                if not k:
                    r.ask.append(w)
            last = e
        elif re.search(r"트렁크|trunk", c, re.I) and not ps and r.trunk and (vs or al or nat or re.search(rf"(?:트렁크|trunk)\s*(?:에는|에|은|는|로)?\s*{_N}", c)) and re.search(r"허용|통과|지나|만\b", c0):      # 앞에서 만든 트렁크를 이어 말함
            t = r.trunk[-1]
            if not vs and (m := re.search(rf"(?:트렁크|trunk)\s*(?:에는|에|은|는|로)?\s*({_N})", c)):
                vs = _nums(m[1], "VLAN", 1, 4094)
            t["vlans"], t["all"], t["native"] = t["vlans"] + vs, t["all"] or al, t["native"] or nat
        elif re.search(r"나머지|남은|그\s*외", c) and not ps:
            r.miss.append(re.sub(r"\s+", " ", re.sub(r"‹(\d+)›", lambda m: r.ips[int(m[1])][0], c0)).strip(" ;") + " (몇 번부터 몇 번 포트인지 적어 주세요)")
        elif re.search(r"트렁크|trunk", c, re.I):
            if not ps and last and "ports" in last and last.get("lag"):
                t = {"ports": last["ports"], "lag": last["lag"]}
            else:
                t = {"ports": ps, "lag": 0}
            if re.search(r"묶|lacp|이더\s*채널|포트\s*채널|본딩|lag", c, re.I) and ps:
                t["lag"] = gid or 1
                r.lag.append({"ports": ps, "lag": t["lag"], "on": bool(re.search(r"고정|static|mode on", c, re.I))})
            t.update(vlans=vs, all=al, native=nat)
            r.trunk.append(t)
            last = t
        elif re.search(r"묶|lacp|이더\s*채널|포트\s*채널|본딩", c, re.I) and ps:
            last = {"ports": ps, "lag": gid or 1, "on": bool(re.search(r"고정|static|mode on", c, re.I))}
            r.lag.append(last)
            if vs:
                t = {"ports": ps, "lag": last["lag"], "vlans": vs, "all": al, "native": nat}
                r.trunk.append(t)
                last = t
        elif last is not None and "vlans" in last and not ps and (vs or al or nat) and re.search(r"허용|통과|지나|만\b|네이티브|native", c0, re.I):
            last["vlans"], last["all"], last["native"] = last["vlans"] + vs, last["all"] or al, last["native"] or nat
        elif ps and (vs or re.search(r"액세스|access", c, re.I)):
            r.access.append({"ports": ps, "vlan": vs[0] if vs else 0, "voice": voice})
            if len(vs) > 1:
                r.miss.append(re.sub(r"‹(\d+)›", lambda m: r.ips[int(m[1])][0], c0).strip(" ;"))
                r.note.append(f"일반(액세스) 포트에는 VLAN을 하나만 넣을 수 있어 {vs[0]}만 넣었습니다. 여러 개를 지나게 하려면 트렁크라고 적어 주세요.")
            if not vs:
                r.ask.append(f"{names(ps)} 포트에 넣을 VLAN 번호")
        elif voice and not ps and r.access:
            r.access[-1]["voice"] = voice
        elif ps and not vs and not ip and len(r.vlan) == 1 and not txt and re.search(r"넣|할당|배정|붙|소속|연결", c):      # 'VLAN 100 만들고 1~8번 포트 넣어줘'
            r.access.append({"ports": ps, "vlan": next(iter(r.vlan)), "voice": voice})
        elif ps and voice:
            r.access.append({"ports": ps, "vlan": 0, "voice": voice})
            r.ask.append(f"{names(ps)} 포트에 넣을 일반 VLAN 번호")
        elif ps and ip:
            r.l3.append({"ports": ps, "ip": ip[0]})
            if ip[0][1] is None:
                r.ask.append(f"{ip[0][0]}의 마스크 (예: /30)")
        elif ps and re.search(r"꺼|끄|셧\s*다운|shutdown|내려|막아", c, re.I) and not re.search(r"no shut", c, re.I):
            r.off += ps
        elif ps and re.search(r"켜|살려|올려|no shut", c, re.I):
            r.on += ps
        elif ps and txt:
            r.desc.append({"ports": ps, "text": txt[1].strip()})
        elif vs and ip:
            for v, a in zip(vs, ip):
                r.svi.append({"vlan": v, "ip": a, "vip": "", "pri": 0})
                if a[1] is None:
                    r.ask.append(f"{a[0]}의 마스크 (예: /24)")
                r.vlan.setdefault(v, nm.get(v, ""))
            last = r.svi[-1]
        elif vs:
            for v in vs:
                r.vlan.setdefault(v, nm.get(v, ""))
            if re.search(r"포트", c0):
                r.ask.append(f"VLAN {vs[0]}에 넣을 포트 번호 (예: 1~8번 포트)")
        elif pri and r.svi and not vs and not ps:
            r.svi[-1]["pri"] = pri
        else:
            did = False
        if did and not txt and not re.search(r"ospf|영역|area|우선|priority|막|차단|열어|acl|dhcp|제외|빼", c, re.I) and (x := re.findall(r"(?<![\w.])\d+(?!\s*(?:개|층|대|명|팀|단|초|분|기가|메가|g\b|m\b))", re.sub(r"‹\d+›", " ", c), re.I)):
            r.miss.append(re.sub(r"\s+", " ", re.sub(r"‹(\d+)›", lambda m: r.ips[int(m[1])][0], c0)).strip(" ;") + f" (숫자 {', '.join(x)})")
        if did:
            if re.search(r"만들|만드|생성|추가", c0) and vs and re.search(r"vlan|브이랜", c0, re.I) and not ps:
                for v in vs:
                    r.vlan.setdefault(v, nm.get(v, ""))
            if txt and ps and not (r.desc and r.desc[-1]["ports"] is ps):
                r.desc.append({"ports": ps, "text": txt[1].strip()})
        elif len(re.sub(r"[^가-힣A-Za-z0-9]", "", re.sub(r"해\s*줘|설정|만들어\s*줘|부탁|주세요|줘", "", c0))) > 2:
            r.miss.append(re.sub(r"‹(\d+)›", lambda m: r.ips[int(m[1])][0], c0))
    for v, n in nm.items():
        if v in r.vlan:
            r.vlan[v] = n
    if x := [n for n in _left(r, s) if not any(re.search(rf"(?<!\d){n}(?!\d)", y) for y in r.miss)]:
        r.miss.append("숫자 " + ", ".join(x))
    return r


def check(r: Req) -> None:
    """서로 어긋나는 값"""
    used: dict = {}
    for k, L in (("트렁크", r.trunk), ("일반 포트", r.access), ("IP를 넣는 포트", r.l3)):
        for x in L:
            for p in P.pset(x["ports"]):
                if used.get(p, k) != k:
                    raise Stop(f"{p}을(를) {used[p]}와 {k} 두 가지로 적었습니다. 하나로 정해 주세요.")
                used[p] = k
    N = []
    for x in r.svi + r.l3:
        a = x.get("ip")
        if not a or a[1] is None:
            continue
        n = ipaddress.ip_interface(f"{a[0]}/{a[1]}")
        w = f"VLAN {x['vlan']}" if "vlan" in x else names(x["ports"])
        if a[1] < 31 and n.ip in (n.network.network_address, n.network.broadcast_address):
            raise Stop(f"{a[0]}/{a[1]}은(는) {'네트워크 주소' if n.ip == n.network.network_address else '브로드캐스트 주소'}라 장비에 넣을 수 없습니다. {n.network}에서 쓸 수 있는 것은 {n.network[1]} ~ {n.network[-2]}입니다.")
        if x.get("vip"):
            if ipaddress.ip_address(x["vip"]) not in n.network:
                raise Stop(f"가상 IP {x['vip']}이(가) {w}의 대역 {n.network} 밖에 있습니다.")
            if x["vip"] == a[0]:
                raise Stop(f"가상 IP와 장비의 실제 IP가 모두 {a[0]}입니다. 서로 달라야 합니다.")
        for w2, m in N:
            if m.overlaps(n.network):
                raise Stop(f"{w2}의 {m}와 {w}의 {n.network}이(가) 겹칩니다.")
        N.append((w, n.network))
    for x in r.route:
        if x["net"][1] is not None:
            n = ipaddress.ip_network(f"{x['net'][0]}/{x['net'][1]}", strict=False)
            if str(n.network_address) != x["net"][0]:
                r.note.append(f"경로 {x['net'][0]}/{x['net'][1]}은(는) 네트워크 주소가 아니라 {n}(으)로 바꿨습니다.")
                x["net"] = (str(n.network_address), n.prefixlen)
            if n.prefixlen and ipaddress.ip_address(x["nh"]) in n:
                raise Stop(f"다음 홉 {x['nh']}이(가) 목적지 대역 {n} 안에 있습니다. 목적지와 다음 홉을 바꿔 적었는지 보세요.")
        else:
            r.ask.append(f"{x['net'][0]}의 마스크 (예: /24)")
        if N and not any(ipaddress.ip_address(x["nh"]) in m for _, m in N):
            r.note.append(f"다음 홉 {x['nh']}은(는) 여기서 만드는 대역 안에 없습니다. 장비가 이미 닿을 수 있는 주소인지 보세요.")
    for x in r.dhcp:
        if x["net"]:
            n = ipaddress.ip_network(f"{x['net'][0]}/{x['net'][1]}", strict=False)
            x["net"] = (str(n.network_address), n.prefixlen)
            if x["gw"] and ipaddress.ip_address(x["gw"]) not in n:
                raise Stop(f"게이트웨이 {x['gw']}이(가) 나눠 줄 대역 {n} 밖에 있습니다.")
            if not x["gw"]:
                g = next((y["ip"][0] for y in r.svi if y.get("ip") and y["ip"][1] and ipaddress.ip_address(y["ip"][0]) in n), "")
                x["gw"] = g
                if not g:
                    r.ask.append(f"{n}의 게이트웨이")
            if not x["dns"]:
                r.ask.append("단말에 알려 줄 DNS 서버")


def _m(p) -> str:
    return "<마스크>" if p is None else str(ipaddress.ip_network(f"0.0.0.0/{p}").netmask)


def _w(p) -> str:
    return "<와일드카드>" if p is None else str(ipaddress.ip_network(f"0.0.0.0/{p}").hostmask)


def _p(p) -> str:
    return "<마스크>" if p is None else str(p)


def _uniq(L) -> list:
    return list(dict.fromkeys(L))


def build(r: Req) -> tuple[list, list, list]:
    """[(제목, 줄)], 확인할 명령의 열쇠, 이 장비에서 만들지 못한 것"""
    o, S, K, no = r.o, [], [], []
    js, hw, cx, nx, ios, eos = o == "junos", o == "vrp", o == "aoscx", o == "nxos", o == "ios", o == "eos"
    end = "quit" if hw else "exit"
    # Junos 는 VLAN 을 이름으로 부름
    vn = lambda v: r.vlan.get(v) or f"VLAN{v}"      # noqa: E731
    ifn = lambda v: {"vrp": f"interface Vlanif{v}", "aoscx": f"interface vlan {v}"}.get(o, f"interface Vlan{v}")      # noqa: E731
    ex = lambda ps: [f"{p}{i}" for p, a, b in ps for i in range(a, b + 1)]      # noqa: E731

    def rng(p):
        if ios:
            return [f"interface {P._rng_ios(p)}"]
        if hw:
            return [f"interface {p[0]}{p[1]}"] if p[1] == p[2] else [f"port-group group-member {p[0]}{p[1]} to {p[0]}{p[2]}"]
        return [f"interface {P._rng(p, p[0] if cx else '')}"]

    def block(ps, L):
        return [y for p in ps for y in (*rng(p), *L, end)]
    if r.host:
        S.append(("장비 이름", [f"set system host-name {r.host}"] if js else [f"sysname {r.host}"] if hw else [f"hostname {r.host}"]))
    feat = [x for x, y in (("feature interface-vlan", r.svi), ("feature hsrp", any(x.get("vip") for x in r.svi)), ("feature lacp", any(not x.get("on") for x in r.lag)), ("feature ospf", r.ospf), ("feature dhcp", r.relay)) if y] if nx else []
    if feat:
        S.append(("기능 켜기", feat))
    if r.vlan:
        ids = sorted(r.vlan)
        if js:
            L = [f"set vlans {vn(v)} vlan-id {v}" for v in ids]
        elif hw:
            L = [f"vlan batch {P.vtext(ids, ' ', ' to ')}", *(y for v in ids if r.vlan[v] for y in (f"vlan {v}", f" description {r.vlan[v]}", "quit"))]
        elif any(r.vlan.values()):
            L = [y for v in ids for y in (f"vlan {v}", *([f" name {r.vlan[v]}"] if r.vlan[v] else []), "exit")]
        else:
            L = [f"vlan {P.vtext(ids)}", "exit"]
        S.append(("VLAN", L))
        K.append("vlan.list")
    done: set = set()
    for g in r.lag:
        i, ps = g["lag"], g["ports"]
        md = "on" if g.get("on") else "active"
        if js:
            L = [f"set chassis aggregated-devices ethernet device-count {i + 1}", *(y for p in ex(ps) for y in (f"delete interfaces {p} unit 0", f"set interfaces {p} ether-options 802.3ad ae{i}")), *([] if g.get("on") else [f"set interfaces ae{i} aggregated-ether-options lacp active"])]
        elif hw:
            L = [f"interface Eth-Trunk{i}", *([] if g.get("on") else [" mode lacp"]), "quit", *(y for p in ex(ps) for y in (f"interface {p}", f" eth-trunk {i}", "quit"))]
        elif cx:
            L = [f"interface lag {i}", " no shutdown", *([] if g.get("on") else [" lacp mode active"]), "exit", *block(ps, [" no shutdown", f" lag {i}"])]
        else:
            L = block(ps, [*([" switchport"] if nx else []), f" channel-group {i} mode {md}"])
        S.append((f"포트 묶음 {i}번", L))
        K.append("lag.show")
    for t in r.trunk:
        v = sorted(set(t["vlans"]))
        if not v and not t["all"] and r.vlan:
            v = t["vlans"] = sorted(r.vlan)
            r.note.append(f"트렁크에 지나갈 VLAN을 따로 말하지 않아 여기서 만드는 {P.vtext(v)}만 허용했습니다.")
        if not v and not t["all"]:
            r.ask.append("트렁크에 지나갈 VLAN 번호")
        if not t["ports"]:
            r.ask.append("트렁크로 만들 포트 번호")
        if t["native"] and v and t["native"] not in v:
            r.note.append(f"네이티브 VLAN {t['native']}번은 허용 목록에 없습니다. 태그 없는 통신을 지나가게 하려면 허용 목록에도 넣으세요. 일부러 막는 것이면 그대로 두면 됩니다.")
        vt = "<VLAN>" if not v else P.vtext(v)
        if js:
            tr = ["family ethernet-switching interface-mode trunk", f"family ethernet-switching vlan members {'all' if t['all'] else '[ ' + ' '.join(vn(x) for x in v) + ' ]' if v else '<VLAN>'}"]
            ns = [f"ae{t['lag']}"] if t["lag"] else ex(t["ports"]) or ["<포트>"]
            L = [f"set interfaces {n} unit 0 {x}" for n in ns for x in tr] + ([f"set interfaces {n} native-vlan-id {t['native']}" for n in ns] if t["native"] else [])
        else:
            if hw:
                tr = [" port link-type trunk", f" port trunk allow-pass vlan {'all' if t['all'] else '<VLAN>' if not v else P.vtext(v, ' ', ' to ')}", *([f" port trunk pvid vlan {t['native']}"] if t["native"] else [])]
            elif cx:
                tr = [" no routing", *([f" vlan trunk native {t['native']}"] if t["native"] else []), f" vlan trunk allowed {'all' if t['all'] else vt}"]
            else:
                tr = [*([" switchport"] if nx else []), " switchport mode trunk", *([" switchport trunk allowed vlan all"] if t["all"] else P.allowed(v) if v else [" switchport trunk allowed vlan <VLAN>"]), *([f" switchport trunk native vlan {t['native']}"] if t["native"] else [])]
            head = {"vrp": f"interface Eth-Trunk{t['lag']}", "aoscx": f"interface lag {t['lag']}", "nxos": f"interface port-channel{t['lag']}", "eos": f"interface Port-Channel{t['lag']}"}.get(o, f"interface Port-channel{t['lag']}")
            L = [head, *tr, end] if t["lag"] else block(t["ports"], tr) if t["ports"] else ["interface <포트>", *tr, end]
        S.append((f"트렁크{' (묶음 ' + str(t['lag']) + '번)' if t['lag'] else ''}", L))
        K.append("trunk.show")
        done |= P.pset(t["ports"])
    for a in r.access:
        v = a["vlan"] or "<VLAN>"
        if js:
            L = [y for p in ex(a["ports"]) for y in (f"set interfaces {p} unit 0 family ethernet-switching interface-mode access", f"set interfaces {p} unit 0 family ethernet-switching vlan members {vn(a['vlan']) if a['vlan'] else '<VLAN>'}")] + ([f"set switch-options voip interface {p}.0 vlan {vn(a['voice'])}" for p in ex(a["ports"])] if a["voice"] else []) + ([f"set protocols rstp interface {p} edge" for p in ex(a["ports"])] if r.fast else [])
        elif hw:
            L = block(a["ports"], [" port link-type access", f" port default vlan {v}", *([" stp edged-port enable"] if r.fast else [])])
        elif cx:
            L = block(a["ports"], [" no routing", f" vlan access {v}", *([" spanning-tree port-type admin-edge"] if r.fast else [])])
        else:
            L = block(a["ports"], [*([" switchport"] if nx else []), " switchport mode access", f" switchport access vlan {v}", *([f" switchport voice vlan {a['voice']}"] if a["voice"] and (ios or nx) else []), *([" spanning-tree port type edge" if nx else " spanning-tree portfast"] if r.fast else [])])
        if a["voice"] and not (ios or nx or js):
            no.append(f"음성 VLAN {a['voice']} (이 제조사는 방식이 달라 넣지 않았습니다)")
        S.append((f"일반 포트 (VLAN {v})", L))
        K.append("vlan.list")
    for x in r.svi:
        ip, v = x.get("ip") or ("<IP>", None), x["vlan"] or "<VLAN>"
        g = P.vrid(x) if x["vlan"] else 1
        if js:
            b = f"set interfaces irb unit {v} family inet address {ip[0]}/{_p(ip[1])}"
            L = [b + (f" vrrp-group {g} virtual-address {x['vip']}" if x.get("vip") else ""), *([b + f" vrrp-group {g} priority {x['pri']}"] if x.get("vip") and x["pri"] else []), f"set vlans {vn(x['vlan'])} l3-interface irb.{v}"]
        else:
            L = [ifn(v), f" ip address {ip[0]} {_m(ip[1])}" if ios or hw else f" ip address {ip[0]}/{_p(ip[1])}"]
            if x.get("vip"):
                if ios:
                    L += [" standby version 2", f" standby {v} ip {x['vip']}", *([f" standby {v} priority {x['pri']}"] if x["pri"] else []), f" standby {v} preempt"]
                elif nx:
                    L += [" hsrp version 2", f" hsrp {v}", "  preempt", *([f"  priority {x['pri']}"] if x["pri"] else []), f"  ip {x['vip']}", " exit"]
                elif eos:
                    L += [*([f" vrrp {g} priority-level {x['pri']}"] if x["pri"] else []), f" vrrp {g} ipv4 {x['vip']}"]
                elif cx:
                    L += [f" vrrp {g} address-family ipv4", f"  address {x['vip']} primary", *([f"  priority {x['pri']}"] if x["pri"] else []), "  no shutdown", " exit"]
                else:
                    L += [f" vrrp vrid {g} virtual-ip {x['vip']}", *([f" vrrp vrid {g} priority {x['pri']}"] if x["pri"] else [])]
                if not (ios or nx):
                    r.note.append("이 제조사는 HSRP가 아니라 표준 방식인 VRRP를 씁니다." + (f" 그룹 번호는 255까지라 {g}번을 썼습니다." if g != v else ""))
            L += [*([] if hw else [" no shutdown"]), end]
        if x.get("vip"):
            K.append("fhrp.show")
            if cx:
                L += ["router vrrp enable"]
        S.append((f"VLAN {v} 게이트웨이", L))
        K.append("if.ipbrief")
    for x in r.l3:
        a = x["ip"]
        n = ex(x["ports"])
        L = [f"set interfaces {n[0]} unit 0 family inet address {a[0]}/{_p(a[1])}"] if js else [f"interface {n[0]}", *({"ios": [] if re.search(r"라우터|router|(?<![a-z])(?:isr|asr)", r.q, re.I) else [" no switchport"], "nxos": [" no switchport"], "eos": [" no switchport"], "vrp": [" undo portswitch"], "aoscx": [" routing"]}[o]), f" ip address {a[0]} {_m(a[1])}" if ios or hw else f" ip address {a[0]}/{_p(a[1])}", " undo shutdown" if hw else " no shutdown", end]
        if len(n) > 1:
            r.note.append(f"IP는 포트 하나에만 넣을 수 있어 {n[0]}에만 넣었습니다.")
        if ios:
            if not re.search(r"라우터|router|(?<![a-z])(?:isr|asr)", r.q, re.I):
                r.note.append("no switchport 는 L3 스위치에서만 씁니다. 라우터 포트면 그 줄을 빼세요.")
        S.append((f"{n[0]} IP", L))
        K.append("if.ipbrief")
    if r.svi and (ios or eos) or r.route and eos:
        S.append(("라우팅 켜기", ["ip routing"]))
    if r.route:
        L = []
        for x in r.route:
            (n, p), h = x["net"], x["nh"]
            L.append(f"set routing-options static route {n}/{_p(p)} next-hop {h}" if js else f"ip route-static {n} {_p(p)} {h}" if hw else f"ip route {n} {_m(p)} {h}" if ios else f"ip route {n}/{_p(p)} {h}")
        S.append(("정적 경로", L))
        K.append("route.showstatic" if any(x["net"][1] for x in r.route) else "route.show")
    for x in r.dhcp:
        n, gw, dns = x["net"] or ("<대역>", None), x["gw"] or "<게이트웨이>", " ".join(x["dns"]) or "<DNS 서버>"
        nm = "POOL-" + (n[0].replace(".", "-") if x["net"] else "1")
        if ios:
            S.append(("DHCP 서버", [*([f"ip dhcp excluded-address {gw}"] if x["gw"] else []), *([f"ip dhcp excluded-address {x['ex'][0]} {x['ex'][1]}"] if x["ex"] else []), f"ip dhcp pool {nm}", f" network {n[0]} {_m(n[1])}", f" default-router {gw}", f" dns-server {dns}", " lease 1", "exit"]))
        elif hw:
            S.append(("DHCP 서버", ["dhcp enable", f"ip pool {nm}", f" network {n[0]} mask {_m(n[1])}", f" gateway-list {gw}", *([f" excluded-ip-address {x['ex'][0]} {x['ex'][1]}"] if x["ex"] else []), f" dns-list {dns}", "quit"]))
            r.note.append("화웨이는 단말이 붙는 Vlanif 인터페이스에 `dhcp select global` 도 넣어야 동작합니다.")
        else:
            no.append("DHCP 서버 (이 제조사 문법은 확인하지 못해 만들지 않았습니다)")
            continue
        if ios and x["net"] and not x["ex"]:
            r.note.append(f"DHCP에서 게이트웨이만 빼 두었습니다. 서버나 프린터가 고정으로 쓰는 IP가 {n[0]}/{n[1]} 안에 있으면 excluded-address 를 더 넣으세요. 임대 시간은 하루로 했습니다.")
        K.append("dhcp.bind")
    for x in r.relay:
        vs = x["vlan"] or (sorted(r.vlan) if len(r.vlan) == 1 else [])
        if not vs:
            r.ask.append("DHCP 요청을 넘길 VLAN 번호")
        for v in vs or ["<VLAN>"]:
            h = x["ip"] or ["<DHCP 서버 IP>"]
            if js:
                L = [*(f"set forwarding-options dhcp-relay server-group DHCP-SRV {i}" for i in h), "set forwarding-options dhcp-relay active-server-group DHCP-SRV", f"set forwarding-options dhcp-relay group RELAY interface irb.{v}"]
            elif hw:
                L = ["dhcp enable", f"interface Vlanif{v}", " dhcp select relay", *(f" dhcp relay server-ip {i}" for i in h), "quit"]
            else:
                L = [ifn(v), *(f" ip dhcp relay address {i}" if nx else f" ip helper-address {i}" for i in h), end]
            S.append((f"DHCP 릴레이 (VLAN {v})", L))
        r.note.append("DHCP 서버가 이 VLAN 대역으로 돌아오는 경로를 알아야 하고, 서버에 그 대역의 범위가 있어야 합니다.")
    for x in r.ospf:
        a, ns = x["area"], x["nets"]
        if ios or hw:
            L = (["router ospf 1"] if ios else ["ospf 1", f" area {a}"]) + [f" network {n} {_w(p)} area {a}" if ios else f"  network {n} {_w(p)}" for n, p in ns or [("<대역>", None)]] + (["exit"] if ios else [" quit", "quit"])
        elif eos:
            L = ["router ospf 1", *(f" network {n}/{_p(p)} area {a}" for n, p in ns or [("<대역>", None)]), "exit"]
        else:      # 인터페이스마다 켜는 제조사
            vs = [y["vlan"] for y in r.svi if y.get("ip")] or ["<VLAN>"]
            if vs == ["<VLAN>"]:
                r.ask.append("OSPF를 켤 인터페이스 (이 제조사는 대역이 아니라 인터페이스에 켭니다)")
            L = [f"set protocols ospf area {a} interface irb.{v}" for v in vs] if js else ["router ospf 1", *([f" area {a}"] if cx else []), "exit", *(y for v in vs for y in (ifn(v), f" ip router ospf 1 area {a}" if nx else f" ip ospf 1 area {a}", "exit"))]
        for n, p in ns:
            if p is None:
                r.ask.append(f"{n}의 마스크 (예: /24)")
        r.note.append("OSPF 라우터 ID를 정하지 않았습니다. Loopback 주소로 정해 두면 나중에 바뀌지 않습니다.")
        S.append((f"OSPF area {a}", L))
        K.append("ospf.nei")
    if r.acl:
        if o not in ("ios", "nxos", "eos"):
            no.append("ACL (이 제조사는 문법이 달라 만들지 않았습니다. 명령어 사전에서 ACL을 물어보세요)")
        else:
            def w(x):
                if not x:
                    return "any"
                n = ipaddress.ip_network(f"{x[0]}/{32 if x[1] is None else x[1]}", strict=False)
                return f"host {n.network_address}" if n.prefixlen == 32 else f"{n.network_address} {n.hostmask}" if ios else str(n)
            L = [("ip access-list extended " if ios else "ip access-list ") + "FO-ACL"]
            i = 10
            for x in r.acl:
                L.append(f" {i} {'deny' if x['deny'] else 'permit'} {x['proto']} {w(x['src'])} {w(x['dst'])}{' eq ' + x['port'] if x['port'] else ''}")
                i += 10
            allow = all(x["deny"] for x in r.acl)
            L.append(f" {i} permit ip any any" if allow else f" {i} deny ip any any{' log' if not nx else ''}")
            S.append(("ACL", [*L, "exit"]))
            on = next((x["on"] for x in r.acl if x.get("on")), 0)
            S.append(("ACL 걸기", [f"interface Vlan{on}" if on else "interface <출발지 쪽 인터페이스>", " ip access-group FO-ACL in", "exit"]))
            if not on:
                r.ask.append("ACL을 걸 인터페이스 (출발지 사용자가 붙은 VLAN 인터페이스에 in 방향)")
            r.note.append("마지막 줄에서 나머지를 모두 허용합니다. 적은 것만 막습니다." if allow else "**마지막 줄에서 나머지를 모두 막습니다.** DNS, DHCP처럼 꼭 필요한 통신까지 막힐 수 있으니 필요한 허용 줄을 먼저 더하세요.")
            K.append("acl.show")
    for k, ps, a, b, c in (("포트 끄기", r.off, " shutdown", " shutdown", "disable"), ("포트 켜기", r.on, " no shutdown", " undo shutdown", "")):
        if ps:
            S.append((k, [f"set interfaces {p} disable" if c else f"delete interfaces {p} disable" for p in ex(ps)] if js else block(ps, [b if hw else a])))
            K.append("if.status")
    for x in r.desc:
        t = x["text"] if x["text"].isascii() else ""
        if not t:
            r.ask.append(f"포트 설명 (한글은 장비에서 깨집니다. '{x['text']}'을(를) 영문으로)")
        t = t or "<설명>"
        S.append(("포트 설명", [f"set interfaces {p} description \"{t}\"" for p in ex(x["ports"])] if js else block(x["ports"], [f" description {t}"])))
        K.append("if.desc")
    if r.gw:
        S.append(("관리용 게이트웨이", [f"set routing-options static route 0.0.0.0/0 next-hop {r.gw}"] if js else [f"ip route-static 0.0.0.0 0.0.0.0 {r.gw}"] if hw else [f"ip default-gateway {r.gw}"] if ios else [f"ip route 0.0.0.0/0 {r.gw}"]))
        if ios:
            r.note.append(f"ip default-gateway 는 라우팅을 하지 않는 L2 스위치에서만 씁니다. ip routing 을 켠 L3 스위치면 `ip route 0.0.0.0 0.0.0.0 {r.gw}` 로 바꾸세요.")
    if r.ntp:
        S.append(("시각 서버", [f"set system ntp server {x}" if js else f"ntp-service unicast-server {x}" if hw else f"ntp server {x}" for x in _uniq(r.ntp)]))
        K.append("ntp.peer")
    if r.log:
        S.append(("로그 서버", [f"set system syslog host {x} any notice" if js else f"info-center loghost {x}" if hw else f"logging server {x}" if nx else f"logging {x}" if cx else f"logging host {x}" for x in _uniq(r.log)]))
    return S, _uniq(K), no


def _a(x) -> str:
    return "<IP>" if not x else f"{x[0]}/{x[1]}" if x[1] is not None else x[0]


def _said(r: Req) -> list[str]:
    L = []
    if r.host:
        L.append(f"**장비 이름:** {r.host}")
    if r.vlan:
        L.append("**VLAN 만들기:** " + ", ".join(f"{v}({n})" if n else str(v) for v, n in sorted(r.vlan.items())))
    L += [f"**포트 묶기:** {names(x['ports'])}, 묶음 {x['lag']}번, {'고정(LACP 없음)' if x.get('on') else 'LACP'}" for x in r.lag]
    L += ["**트렁크:** " + (f"묶음 {x['lag']}번" if x["lag"] else names(x["ports"]) or "<포트>") + (", 모든 VLAN 허용" if x["all"] else f", VLAN {P.vtext(sorted(set(x['vlans'])))} 허용" if x["vlans"] else "") + (f", 네이티브 {x['native']}" if x["native"] else "") for x in r.trunk]
    L += [f"**일반 포트:** {names(x['ports'])}, VLAN {x['vlan'] or '<VLAN>'}" + (f", 전화기용 VLAN {x['voice']}" if x["voice"] else "") + (", PortFast" if r.fast else "") for x in r.access]
    L += [f"**게이트웨이:** VLAN {x['vlan'] or '<VLAN>'}, 이 장비 IP {_a(x.get('ip'))}" + (f", 가상 IP {x['vip']}" if x.get("vip") else "") + (f", 우선순위 {x['pri']}" if x.get("pri") else "") for x in r.svi]
    L += [f"**게이트웨이(관리용):** {r.gw}"] * bool(r.gw)
    L += [f"**포트 IP:** {names(x['ports'])}, {_a(x['ip'])}" for x in r.l3]
    L += [f"**{'기본 경로' if x['net'] == ('0.0.0.0', 0) else '정적 경로'}:** " + ("" if x["net"] == ("0.0.0.0", 0) else f"목적지 {_a(x['net'])}, ") + f"다음 홉 {x['nh']}" for x in r.route]
    L += [f"**DHCP 서버:** 대역 {_a(x['net']) if x['net'] else '<대역>'}, 게이트웨이 {x['gw'] or '<게이트웨이>'}, DNS {', '.join(x['dns']) or '<DNS 서버>'}" + (f", 제외 {x['ex'][0]} ~ {x['ex'][1]}" if x["ex"] else "") for x in r.dhcp]
    L += [f"**DHCP 릴레이:** VLAN {', '.join(map(str, x['vlan'])) or '<VLAN>'}, 서버 {', '.join(x['ip']) or '<DHCP 서버 IP>'}" for x in r.relay]
    L += [f"**OSPF:** area {x['area']}, 대역 {', '.join(map(_a, x['nets'])) or '<대역>'}" for x in r.ospf]
    L += [f"**ACL {'차단' if x['deny'] else '허용'}:** 출발지 {_a(x['src']) if x['src'] else f"VLAN {x['on']} 의 단말" if x.get('on') else '전체'}, 목적지 {_a(x['dst']) if x['dst'] else '전체'}, {x['proto'].upper() + ' ' + x['port'] if x['port'] else '모든 통신'}" for x in r.acl]
    L += [f"**포트 끄기:** {names(r.off)}"] * bool(r.off) + [f"**포트 켜기:** {names(r.on)}"] * bool(r.on) + [f"**포트 설명:** {names(x['ports'])}, {x['text']}" for x in r.desc]
    return L + [f"**시각 서버:** {', '.join(_uniq(r.ntp))}"] * bool(r.ntp) + [f"**로그 서버:** {', '.join(_uniq(r.log))}"] * bool(r.log)


def _left(r: Req, s: str) -> list[str]:
    """질문에 있던 숫자 가운데 어디에도 쓰지 않은 것. 알아듣지 못한 채 넘어가지 않으려고 센다"""
    use = {str(x) for x in r.vlan}
    for x in [*r.trunk, *r.access, *r.lag, *r.l3, *r.desc]:
        use |= {str(y) for y in [*x.get("vlans", []), x.get("vlan"), x.get("voice"), x.get("native"), x.get("lag")] if y}
    for a in [x["ports"] for x in [*r.trunk, *r.access, *r.lag, *r.l3, *r.desc]] + [r.off, r.on]:
        for p in a:
            use |= {str(n) for n in range(p[1], p[2] + 1)} | set(re.findall(r"\d+", p[0]))
    for x in [*r.svi, *r.relay, *r.ospf, *r.acl]:
        v = x.get("vlan")
        use |= {str(y) for y in [*(v if isinstance(v, list) else [v]), x.get("on"), x.get("pri"), x.get("area"), x.get("port")] if y}
    use |= set(re.findall(r"\d+", " ".join([r.host, *r.vlan.values(), *(x["text"] for x in r.desc), *(" ".join(x["ex"]) for x in r.dhcp if x["ex"])])))
    t = re.sub(r"(?i)(?<![A-Za-z0-9])(?:sw|rtr?|r|fw|core|acc|dist|leaf|spine|idf|mdf|ap)[-_]?\d{1,3}(?![\d/.])", " ", s)      # 장비 이름
    t = re.sub(r"‹\d+›|802\.\w+|[A-Za-z가-힣]*\d+층|\d+\s*(?:개|대|명|팀)|(?<=[A-Za-z])\d+(?=[A-Za-z-])", " ", t)
    return [x for x in _uniq(re.findall(r"\d+", t)) if x.lstrip("0") not in use and x not in use]


def kinds(r: Req) -> int:
    return sum(map(bool, (r.vlan, r.trunk, r.access, r.svi, r.lag, r.l3, r.route, r.dhcp, r.relay, r.ospf, r.acl, r.ntp, r.log, r.off, r.on, r.desc, r.host)))


def answer(q: str, hint: str = "") -> dict | None:
    """값을 넣어 설정을 만들어 달라는 질문이면 답, 아니면 None"""
    if len(q) > 600 or not DO.search(q) or not re.search(r"\d", q):
        return None
    os_, rest = C.which(q)
    known = [FROM[x] for x in os_ if x in FROM]
    if os_ and not known:
        return None
    if len(known) > 1:
        return None
    o = known[0] if known else next((FROM[x] for x in C.which(hint)[0] if x in FROM), "ios")
    txt = rest if os_ else q
    try:
        r = parse(txt, o)
    except Stop as e:
        if HOW.search(q) and not re.search(r"해\s*줘|만들어|설정해|짜\s*줘", q):
            return None
        return {"title": "설정을 만들 수 없습니다", "md": _josa(f"- {e}"), "opts": [], "kinds": 1}
    k = kinds(r)
    if not k or k == 1 and (r.ospf and not r.ospf[0]["nets"] or r.dhcp and not r.dhcp[0]["net"] or r.relay and not r.relay[0]["ip"]):      # 값이 없으면 설명 카드가 낫다
        return None
    big = k >= 2 or r.svi or r.l3 or r.trunk and r.trunk[0]["ports"] and (r.trunk[0]["vlans"] or r.trunk[0]["all"]) or r.route or r.acl and re.search(r"해\s*줘|만들어|설정", q)
    if HOW.search(q) and not (k >= 2 and re.search(r"해\s*줘|만들어\s*줘|짜\s*줘|작성", q)) or C.ASK.search(q) and not big:
        return None
    if k == 1 and (r.ntp or r.log or r.host or r.off or r.on or r.desc) and not re.search(r"줘|주세요|줄래|부탁|만들어|설정해|넣어|꺼|켜|끄기|닫기|셧\s*다운|shutdown", q):
        return None
    try:
        check(r)
        S, K, no = build(r)
    except Stop as e:
        return {"title": "설정을 만들 수 없습니다", "md": _josa(f"- {e}\n#### 이렇게 알아들었습니다\n" + "\n".join(f"- {x}" for x in _said(r))), "opts": [], "kinds": k}
    if not S:
        return None
    nm, _, pre, _ = OSN[o]
    ask, note = _uniq(r.ask), _uniq(r.note)
    md = ["#### 이렇게 알아들었습니다", *(f"- {x}" for x in _said(r))]
    if r.miss:
        md.append(f"- **알아듣지 못한 부분:** {' / '.join(r.miss[:4])}. 이 부분은 설정에 없습니다. 다시 적어 주세요.")
    if no:
        md += [f"- **만들지 못한 것:** {x}" for x in no]
    if ask:
        md += ["#### 채워야 할 값", *(f"- {x}" for x in ask), "- 설정에서 `< >` 로 비워 둔 곳입니다. 질문에 이 값을 넣어 다시 물어보면 채워 드립니다."]
    B = []
    if r.guess:
        B.append(f"포트 이름을 {pre}번호 모양으로 보았습니다. 장비마다 다르니 `{'display interface brief' if o == 'vrp' else 'show interfaces terse' if o == 'junos' else 'show interface brief' if o in ('nxos', 'aoscx') else 'show interfaces status'}` 로 실제 이름을 확인하세요." + (" 주니퍼는 0번부터 시작해 첫 번째 포트가 ge-0/0/0입니다." if o == "junos" else ""))
    if r.trunk:
        B.append("이미 쓰고 있는 트렁크라면 이 설정이 허용 VLAN 목록을 통째로 바꿔 적지 않은 VLAN이 끊깁니다." + (" 그때는 `switchport trunk allowed vlan add 번호` 로 더하기만 하세요." if o in ("ios", "nxos", "eos") else "") if o in ("ios", "nxos", "eos") else "상대 스위치 포트도 똑같이 트렁크여야 합니다.")
        if o == "ios":
            B.append("구형 스위치에서 mode trunk 가 거절되면 `switchport trunk encapsulation dot1q` 를 먼저 칩니다.")
    if r.access:
        new = sorted({x["vlan"] for x in r.access if x["vlan"]} - set(r.vlan))
        if new:
            B.append(f"VLAN {P.vtext(new)}은(는) 장비에 이미 있는 것으로 보았습니다. 없으면 먼저 만들어야 포트가 동작합니다.")
        B.append("포트에 붙어 있던 단말은 VLAN이 바뀌면 IP를 다시 받아야 합니다.")
    if any(x.get("vip") for x in r.svi):
        B.append("상대 장비에도 같은 가상 IP와 그룹 번호로, 실제 IP만 다르게 넣어야 이중화가 됩니다.")
    if r.lag:
        B.append("상대 장비도 같은 방식으로 묶은 뒤 연결하세요. 한쪽만 묶으면 통신이 끊기거나 루프가 날 수 있습니다.")
    if r.route and any(x["net"] == ("0.0.0.0", 0) for x in r.route):
        B.append("기본 경로가 이미 있으면 둘로 나뉘어 나갑니다. 바꾸는 것이라면 옛 경로를 지웁니다.")
    if r.off:
        B.append("끄려는 포트가 업링크나 지금 접속한 길이 아닌지 확인하세요.")
    if o != "ios":
        B.append("이 제조사 문법은 문서를 보고 만든 것이고 실제 장비에서 돌려 보지 못했습니다. 시험 장비에 먼저 넣어 보세요.")
    if r.ko:
        note.insert(0, "장비 이름표에는 한글을 쓰지 않아 영문으로 바꿨습니다: " + ", ".join(_uniq(r.ko)) + ".")
    before = ["#### 넣기 전에 볼 것", *(f"- {x}" for x in [*note, *B, "작업 전 설정을 저장해 두세요. 되돌릴 때 필요합니다."])]
    enter, save = P.WRAP.get(OSN[o][1], ("configure terminal", ["end", "write memory"]))
    body = []
    for n, L in S:
        body += [f"{'#' if o in ('vrp', 'junos') else '!'} {n}", *L]
    md += ["#### 설정", G.fence({"ios": "iosxe", "vrp": "huawei"}.get(o, o), [enter, *body, *(["end"] if o not in ("junos", "vrp") else ["return"] if o == "vrp" else ["commit check", "commit confirmed 10"])]), *before]
    ck = [x for x in (R.go(o, x) for x in K) if x]
    if ck:
        md += ["#### 넣은 뒤 확인", *ck]
    und = []
    if r.vlan:
        ids = sorted(r.vlan)
        und.append("새로 만든 VLAN 지우기: " + (", ".join(f"`delete vlans {r.vlan[v] or f'VLAN{v}'}`" for v in ids[:6]) if o == "junos" else f"`undo vlan batch {P.vtext(ids, ' ', ' to ')}`" if o == "vrp" else f"`no vlan {P.vtext(ids)}`") + ". 원래 있던 VLAN이면 지우지 마세요.")
    if r.route:
        x = r.route[0]
        und.append("경로 지우기: 넣은 줄 앞에 " + ("undo 를 붙입니다." if o == "vrp" else "set 대신 delete 를 씁니다." if o == "junos" else "no 를 붙입니다."))
    if r.trunk or r.access or r.svi or r.l3 or r.lag:
        und.append("포트와 인터페이스는 작업 전에 저장해 둔 원래 설정을 다시 넣습니다.")
    if o == "junos":
        und.append("`commit confirmed 10` 은 10분 안에 `commit` 을 다시 치지 않으면 저절로 되돌아갑니다. 확인이 끝나면 `commit` 을 치세요.")
    if und:
        md += ["#### 되돌리기", *(f"- {x}" for x in und)]
    if o != "junos":
        md += ["#### 저장", f"`{'save' if o == 'vrp' else save[-1]}` :: 잘 되는 것을 확인한 뒤에 저장. 저장하지 않으면 재부팅할 때 원래대로 돌아감"]
    base = " ".join(txt.split())
    return {"title": f"설정 초안: {nm}" + ("" if known or hint else " (장비를 말하지 않아 Cisco로 만들었습니다)"), "md": _josa("\n".join(md)), "opts": [{"t": f"{OSN[x][3]}로 만들기", "q": f"{OSN[x][3]}에서 {base}"} for x in OSN if x != o], "kinds": k, "req": r, "text": "\n".join(l for _, L in S for l in L)}
