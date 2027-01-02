"""말한 값을 설정서에 넣어 줌. '내 AS 65010, 이웃 10.10.10.2 AS 65020 으로 bgp 잡아줘' 면 예시 값 자리에 그 값을 넣은 설정서

- 모델을 쓰지 않음. 질문에 있는 값만 넣고, 무엇을 어디에 넣었는지와 넣지 못한 값을 함께 적음
- 설정서마다 어떤 예시 값이 무엇을 뜻하는지는 SLOT 에. 모든 장비의 설정서가 같은 예시 값을 씀
"""
from __future__ import annotations

import ipaddress
import re

_IP = re.compile(r"(?<![\d.])((?:\d{1,3}\.){3}\d{1,3})(?:\s?/\s?(\d{1,2})|\s+(?:mask\s+)?((?:255|0)\.\d{1,3}\.\d{1,3}\.\d{1,3}))?(?![\d.])")
_AS = re.compile(r"(?<![a-z])(?:as|asn|에이에스)\s{0,2}(?:번호|number)?\s{0,2}(?:는|은|가|이|를|=|:)?\s{0,2}(\d{1,10})(?![\d.])|(?<![\d./])(\d{3,10})\s{0,2}(?:번\s{0,2})?(?:as|asn)(?![a-z])", re.I)
_PORT = re.compile(r"(?<![\d./])(\d{3,5})\s{0,2}번?\s{0,2}(?:포트|port)|(?:포트|port|udp|tcp)\s{0,2}(?:번호)?\s{0,2}(?:는|은|를)?\s{0,2}(\d{2,5})(?![\d.])", re.I)
_EIG = re.compile(r"(?<=eigrp )(\d{1,5})(?![\d./])", re.I)
_AREA = re.compile(r"(?:area|에어리어|에리어|영역)\s{0,2}(\d{1,5})(?![\d.])", re.I)
_NUM = re.compile(r"(?:mac|맥|단말|기기|주소)\s{0,2}(?:주소)?\s{0,2}(?:를|을|은|는)?\s{0,2}(?:최대\s{0,2})?(\d{1,3})\s{0,2}(?:개|대)", re.I)
_SVC = re.compile(r"(?<![\d./])(\d{2,5})(?![\d./]|\s{0,2}(?:개|대|명|번 ?vlan))|(https?|rdp|ssh|smtp|ftp)(?![a-z])", re.I)
_SVCN = {"https": "443", "http": "80", "rdp": "3389", "ssh": "22", "smtp": "25", "ftp": "21"}
_VLAN = re.compile(r"(?:vlan|브이랜)\s{0,2}(\d{1,4})(?![\d.,])", re.I)

_RFC1918 = [ipaddress.ip_network(x) for x in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")]
MY = r"로컬|local|(?<![가-힣])(?:내|우리|자기|본사|출발지|안쪽|내부)(?![가-힣]{2})|source"
PEER = r"이웃|상대|neighbor|peer|피어|네이버|remote|원격|지점|반대|건너편|목적지|destination|isp"
# 설정서: [(종류, 예시 값, 화면에 보일 이름, 이 값임을 알려 주는 말)]. 앞에서부터 채움
SLOT = {
    "bgp": [("as", "65001", "내 AS", MY), ("as", "65010", "상대 AS", PEER), ("ip", "198.51.100.1", "이웃 IP", PEER), ("net", "203.0.113.0/24", "알릴 대역", r"광고|알리|알릴|network|대역")],
    "ibgp": [("as", "65001", "AS", MY + "|" + PEER), ("ip", "10.255.0.2", "이웃 IP", PEER), ("ip", "10.255.0.3", "둘째 이웃 IP", r"$^")],
    "ntp": [("ips", "10.1.100.5 10.1.100.6", "시각 서버", r"")],
    "syslog": [("ips", "10.1.100.6", "로그 서버", r""), ("port", "514", "포트", r"")],
    "netflow": [("ip", "10.1.100.8", "수집 서버", r""), ("port", "2055", "포트", r"")],
    "snmp": [("ip", "10.1.100.7", "감시 서버", r"")],
    "tacacs": [("ip", "10.1.100.20", "인증 서버", r""), ("ip", "10.1.100.21", "둘째 인증 서버", r"$^")],
    "radius": [("ip", "10.1.100.20", "인증 서버", r"")],
    "snat": [("net", "10.1.0.0/16", "안쪽 대역", r"내부|안쪽|사설")],
    "vtyacl": [("net", "10.1.99.0/24", "접속을 허용할 대역", r"")],
    "hsrp": [("vip", "10.1.10.1", "가상 IP", r"가상|vip|virtual|대표|게이트웨이"), ("vlan", "10", "VLAN", r"")],
    "vrrp": [("vip", "10.1.10.1", "가상 IP", r"가상|vip|virtual|대표|게이트웨이"), ("vlan", "10", "VLAN", r"")],
    "gre": [("ip", "198.51.100.2", "상대 공인 IP", PEER), ("ip", "203.0.113.2", "내 공인 IP", MY), ("net", "10.2.0.0/16", "상대 쪽 대역", r"")],
    "s2svpn": [("ip", "198.51.100.2", "상대 공인 IP", PEER), ("ip", "203.0.113.2", "내 공인 IP", MY), ("net", "10.1.0.0/16", "우리 쪽 대역", MY), ("net", "10.2.0.0/16", "상대 쪽 대역", PEER)],
    "dhcp": [("net", "10.1.10.0/24", "나눠 줄 대역", r""), ("ip", "10.1.100.10", "DNS 서버", r"dns|디엔에스")],
    "dhcprelay": [("ip", "10.1.100.10", "DHCP 서버", r""), ("vlan", "10", "VLAN", r"")],
    "ospfarea": [("area", "10", "영역 번호", r"")],
    "ospf": [("area", "0", "영역 번호", r"")],
    "eigrp": [("as", "100", "AS 번호", r""), ("net", "10.1.10.0/24", "알릴 대역", r"")],
    "dnat": [("priv", "10.1.50.10", "안쪽 서버", r"내부|안쪽|사설|서버"), ("pub", "203.0.113.10", "공인 IP", r"공인|외부|바깥"), ("svc", "443", "포트", r"")],
    "portsec": [("num", "2", "허용할 MAC 수", r"")],
    "staticnat": [("priv", "10.1.50.10", "안쪽 IP", r"내부|안쪽|사설|서버"), ("pub", "203.0.113.10", "공인 IP", r"공인|외부|바깥")],
}
DUP = {"ntp", "syslog"}      # 서버가 더 있으면 같은 줄을 한 번 더 적으면 되는 것
# 이름을 말하지 않아도 값과 함께면 뜻이 뚜렷한 말
SAY = [(re.compile(r"(?:ssh|텔넷|telnet|vty|원격 ?접속|관리 ?접속|장비 ?접속|장비에 ?접속).{0,40}(?:만|허용|막|제한|차단)|(?:만|에서만).{0,20}(?:ssh|텔넷|telnet|장비 ?접속)", re.I), "vtyacl"),
       (re.compile(r"(?<![a-z])(?:pat|snat)(?![a-z])|(?:외부|나가는|공인|outside) ?(?:인터페이스|포트|ip|주소)?.{0,12}(?:nat|pat|변환)|인터넷.{0,12}nat", re.I), "snat"),
       (re.compile(r"(?<![a-z])(?:netflow|sflow|ipfix)(?![a-z])|넷플로우", re.I), "netflow"), (re.compile(r"(?<![a-z])ntp(?![a-z])|시각 ?서버|시간 ?서버", re.I), "ntp"),
       (re.compile(r"(?<![a-z])(?:totally ?)?(?:stub|stubby|nssa)(?![a-z])|스텁", re.I), "ospfarea"), (re.compile(r"(?<![a-z])snmp", re.I), "snmp"),
       (re.compile(r"포트 ?포워딩|(?:외부|공인|바깥|인터넷).{0,40}(?:로|으로|에서) ?(?:오는|들어오는|온|접속하면).{0,40}(?:내부|안쪽|서버|사설)|(?:외부|밖|인터넷)에서.{0,20}(?:열어|열기|접속되게|들어오게)|(?:내부|사설).{0,40}(?:외부|공인).{0,20}(?:열|공개|노출)", re.I), "dnat"),
       (re.compile(r"포트 ?(?:보안|시큐리티)|port-?security", re.I), "portsec")]
NOT = re.compile(r"있어야|필요 ?(?:해|할|한|하)|꼭|할까|을까|문제점|장점|단점|뭐야|뭐지|무엇|왜|차이|안\s?(?:돼|되|됨|붙|올라|맺|와|나와|나옴|열|잡|보여)|끊|이유|원인|몇|계산|의미|뜻|보는|확인|어떻게 ?봐|지우|삭제|빼|없애|되돌|멈춰|죽|느려|맞아|괜찮|더 ?나아|추천")


def _net(ip: str, ln: str | None, m: str | None):
    try:
        if ln is None and m:
            n = ipaddress.ip_network(f"{ip}/{m}", strict=False)
        elif ln is not None:
            n = ipaddress.ip_network(f"{ip}/{ln}", strict=False)
        else:
            return None
        return n
    except ValueError:
        return None


def read(q: str) -> tuple[list[dict], str]:
    """질문에서 값을 모두 찾고, 값을 뺀 말을 함께 돌려줌"""
    V, s = [], list(q)

    def add(kind, v, a, b, **k):
        V.append({"kind": kind, "v": v, "a": a, "b": b, "used": False, **k})
        s[a:b] = " " * (b - a)
    for m in _IP.finditer(q):
        try:
            ipaddress.ip_address(m[1])
        except ValueError:
            continue
        n = _net(m[1], m[2], m[3])
        add("net" if n and n.prefixlen < 32 and str(n.network_address) == m[1] else "ip", n if n and str(n.network_address) == m[1] and n.prefixlen < 32 else m[1], *m.span(), len=n.prefixlen if n else None)
    t = "".join(s)
    for rx, kind in ((_EIG, "as"), (_AS, "as"), (_AREA, "area"), (_VLAN, "vlan"), (_PORT, "port")):
        for m in rx.finditer(t):
            add(kind, next(x for x in m.groups() if x), *m.span())
        t = "".join(s)
    for v in [x for x in V if x["kind"] == "ip"]:      # '10.1.1.100 9996 포트', '10.1.1.100:9996'
        if (m := re.match(r"\s{0,2}:?\s{0,2}(\d{3,5})(?![\d.])", q[v["b"]:])) and not any(x["kind"] == "port" for x in V):
            add("port", m[1], v["b"], v["b"] + m.end())
    t = "".join(s)
    if m := _NUM.search(t):
        add("num", m[1], *m.span(1))
    if any(x["kind"] == "ip" for x in V) and not any(x["kind"] == "port" for x in V) and (m := _SVC.search("".join(s))):      # '203.0.113.50 으로 오는 443 을'
        add("svc", m[1] or _SVCN[m[2].lower()], *m.span())
    V.sort(key=lambda x: x["a"])
    return V, re.sub(r"\s+", " ", "".join(s)).strip()


def _near(q: str, v: dict, V: list, rx: str) -> bool:
    """값 바로 앞(앞 값과의 사이) 또는 바로 뒤에 그 말이 있나"""
    if not rx:
        return False
    a = max([x["b"] for x in V if x["b"] <= v["a"]], default=0)
    if re.search(rx, q[max(a, v["a"] - 24):v["a"]], re.I):
        return True
    b = min([x["a"] for x in V if x["a"] >= v["b"]], default=len(q))
    return bool(re.search(r"^\s{0,2}(?:를|을|은|는|이|가|인|짜리|대역)?\s{0,2}(?:" + rx + ")", q[v["b"]:min(b, v["b"] + 12)], re.I))


def _take(q: str, V: list, slots: list) -> dict:
    """값마다 들어갈 자리를 정함 {자리 번호: 값}"""
    fit = {"ip": ("ip",), "ips": ("ip",), "vip": ("ip",), "priv": ("ip",), "pub": ("ip",), "net": ("net",), "as": ("as",), "area": ("area",), "vlan": ("vlan",), "port": ("port",), "svc": ("svc", "port"), "num": ("num",)}
    out: dict = {}

    def ok(k, v):
        if k in ("priv", "pub"):
            return any(ipaddress.ip_address(v["v"]) in n for n in _RFC1918) == (k == "priv")
        return True
    for strict in (True, False):
        for i, (k, _, _, rx) in enumerate(slots):
            if i in out and k != "ips":
                continue
            for v in V:
                if v["used"] or v["kind"] not in fit[k] or not ok(k, v) or strict and not _near(q, v, V, rx):
                    continue
                v["used"] = True
                if k == "ips":
                    out.setdefault(i, []).append(v["v"])
                    continue
                out[i] = v["v"] if k != "vip" else (v["v"], v["len"] or 24)
                break
    return out


class Sub:
    """예시 값을 새 값으로. 바꾼 자리는 표시해 두었다가 마지막에 풀어, 바꾼 값을 또 바꾸지 않음"""

    def __init__(self):
        self.v: list[str] = []
        self.r: list = []

    def _put(self, s: str) -> str:
        self.v.append(s)
        return f"\x01{len(self.v) - 1}\x02"

    def text(self, old: str, new: str, pre: str = "", flags: int = 0):
        rx = re.compile((f"({pre})" if pre else "()") + r"(?<![\d.])" + re.escape(old) + r"(?![\d]|\.\d)", flags)
        self.r.append(lambda s: rx.sub(lambda m: m[1] + self._put(new), s))

    def net(self, old: str, new):
        o = ipaddress.ip_network(old)
        size = new.num_addresses

        def one(m):
            ip = ipaddress.ip_address(m[1])
            if ip not in o:
                return m[0]
            k = int(ip) - int(o.network_address)
            k = k if k == 0 or k < size - 1 else max(1, min(k % 256 or 1, size - 2))
            a = str(new.network_address + k)
            tail = m[2] or ""
            if tail.startswith("/"):
                n = int(tail[1:])
                tail = f"/{new.prefixlen}" if n == o.prefixlen else tail
            elif tail:
                x = tail.split()[-1]
                y = str(new.netmask) if x == str(o.netmask) else str(new.hostmask) if x == str(o.hostmask) else x
                tail = tail[:-len(x)] + y
            return self._put(a + tail)
        rx = re.compile(r"(?<![\d.])((?:\d{1,3}\.){3}\d{1,3})(/\d{1,2}|(?: mask| netmask)? (?:255|0)\.\d{1,3}\.\d{1,3}\.\d{1,3})?(?![\d]|\.\d)")
        self.r.append(lambda s: rx.sub(one, s))

    def run(self, s: str) -> str:
        for f in self.r:
            s = f(s)
        return re.sub(r"\x01(\d+)\x02", lambda m: self.v[int(m[1])], s)


def _dup(L: list[str], ips: list[str], want: list[str]) -> list[str]:
    """예시는 서버가 하나나 둘인데 말한 서버 수가 다를 때 줄을 늘리거나 줄임"""
    out = []
    for ln in L:
        if len(ips) > 1 and len(want) == 1 and re.search(r"(?<![\d.])" + re.escape(ips[1]) + r"(?![\d.])", ln) and ips[0] not in ln:
            continue
        out.append(ln)
        have2 = len(ips) > 1 and any(ips[1] in x for x in L)
        if re.search(r"(?<![\d.])" + re.escape(ips[0]) + r"(?![\d.])", ln) and not ln.lstrip().startswith("!"):
            out += [ln.replace(ips[0], f"\x03{k}\x04") for k in range(1, len(want)) if not (have2 and k == 1)]
    return out


def fill(v: dict, t: str, q: str) -> tuple[dict, list[str], list[str]] | None:
    """설정서 한 장비 몫(v)에 값을 넣은 것, 넣은 값의 설명, 넣지 못한 값"""
    V, _ = read(q)
    slots = SLOT.get(t)
    if not V or not slots:
        return None
    got = _take(q, V, slots)
    if not got:
        return None
    S, say, many = Sub(), [], None
    for i in sorted(got, key=lambda i: slots[i][0] == "net"):      # 콕 집은 주소를 먼저, 대역은 나중에
        k, old, name, _ = slots[i]
        new = got[i]
        if k == "net":
            S.net(old, new)
            say.append(f"{name} {new}")
        elif k == "vip":
            ip, ln = new
            S.text(old, ip)
            n = ipaddress.ip_network(f"{ip}/{ln}", strict=False)
            S.net("10.1.10.0/24", n)
            say.append(f"{name} {ip}(/{ln})")
        elif k == "ips":
            olds = old.split()
            new = list(dict.fromkeys(new))
            many = (olds, new)
            for a, b in zip(olds, new):
                S.text(a, b)
            say.append(f"{name} {', '.join(new)}")
        elif k == "area":
            S.text(old, new, r"(?:area|영역|Area) ?")
            S.text(str(ipaddress.ip_address(int(old))), str(ipaddress.ip_address(int(new))), r"area ")
            say.append(f"{name} {new}")
        elif k == "num":
            S.text(old, new, r"(?:maximum|limit|max-mac-count|max-mac-num) ")
            say.append(f"{name} {new}개")
        elif k == "vlan":
            S.text(old, new, r"(?:[Vv][Ll][Aa][Nn](?:-id|-interface|if)?[ .]?|irb[ .]|Vlanif)")
            say.append(f"{name} {new}")
        else:
            S.text(old, new)
            say.append(f"{name} {new}")

    def do(L):
        if many and t in DUP:
            L = _dup(L, *many)
        return [re.sub("\x03(\\d+)\x04", lambda m: many[1][int(m[1])], S.run(x)) for x in L]
    svc = next((got[i] for i in got if slots[i][0] == "svc" and got[i] != "443"), "")
    if svc:      # 이름으로 적힌 서비스(https)도 번호로. 번호를 못 쓰는 장비는 비워 두고 알림
        S.r.append(lambda s: re.sub(r"(?<=tcp )https https\b", lambda m: S._put(f"{svc} {svc}"), re.sub(r"(?<=eq )https\b", lambda m: S._put(svc), s)))
        S.r.append(lambda s: re.sub(r'(?i)(?<=service )"https"|(?<=application )junos-https|(?<=service )service-https', lambda m: S._put(f"<TCP {svc} 서비스>"), s))
    left = [f"{'AS ' if x['kind'] == 'as' else 'VLAN ' if x['kind'] == 'vlan' else 'area ' if x['kind'] == 'area' else '포트 ' if x['kind'] == 'port' else ''}{x['v']}" for x in V if not x["used"]]
    if svc and any("서비스>" in S.run(x) for x in v["cfg"]):
        v = {**v, "tip": [f"`<TCP {svc} 서비스>` 자리에는 TCP {svc}번을 적은 사용자 서비스를 먼저 만들어 그 이름을 넣습니다.", *v["tip"]]}
    w = {**v, "cfg": do(v["cfg"]), "undo": do(v["undo"]), "tip": do(v["tip"]), "chk": [(S.run(a), S.run(b)) for a, b in v["chk"]]}
    return w, say, left


def topic(q: str, find) -> tuple[str, str] | None:
    """값과 함께 설정을 말한 질문이면 (설정서 이름, 값을 뺀 질문)"""
    if len(q) > 300 or "\n" in q or NOT.search(q):
        return None
    V, q1 = read(q)
    if not V:
        return None
    f = find(q1)
    t = next((i for rx, i in SAY if rx.search(q1)), "") or f["t"]
    if t in ("bgp", "ibgp"):
        a = [x["v"] for x in V if x["kind"] == "as"]
        t = "ibgp" if re.search(r"ibgp", q1, re.I) or len(a) > 1 and a[0] == a[1] else "bgp"
    if t not in SLOT or f["k"] in ("fail", "chk", "undo"):
        return None
    return t, q1
