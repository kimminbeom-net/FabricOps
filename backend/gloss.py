"""명령 한 줄이 무슨 설정인지 우리말로 (모델을 쓰지 않음)

  gloss.line("iosxe", " switchport access vlan 10")  → "이 포트를 VLAN 10 에 넣음"
  gloss.block("iosxe", [...])                         → [(명령, 설명), ...]
  gloss.fence("iosxe", [...])                         → 화면에 그릴 글 (명령<탭>설명)

파일: knowledge/lines/*.txt
  % iosxe nxos eos             이 아래 줄들이 맞는 장비. 앞에 적은 파일일수록 그 장비 전용
  switchport access vlan * :: 이 포트를 VLAN {1} 에 넣음 :: 포트의 VLAN
      *    낱말 하나 (따옴표로 묶인 것은 하나로 봄)      **   나머지 전부(없어도 됨)
      (a|b)  둘 중 하나. 역시 {번호} 로 꺼냄              {1:을} 받침에 맞춘 조사
      셋째 칸은 그 설정의 이름. 'no ...' 처럼 지우는 줄을 설명할 때 씀
  [firewall policy] set action accept :: ...            그 이름이 든 구역 안에 있을 때만
"""
from __future__ import annotations

import re
import threading
import time
from pathlib import Path

LDIR = Path(__file__).parent / "knowledge" / "lines"
# 이 장비에 없으면 저 장비의 것을 봄 (명령이 거의 같은 사이)
KIN = {"iosxe": ("ios",), "linux": ("ios",), "nxos": ("ios",), "eos": ("ios",), "aoscx": ("ios",), "aoss": ("ios",), "iosxr": ("ios",), "asa": ("ios",), "dellos": ("ios",), "icx": ("ios",), "wlc": ("iosxe", "ios"), "mds": ("nxos", "ios"), "aireos": (), "arubaos": ("ios",), "sdwan": ("iosxe", "ios"), "domestic": ("ios",), "ftd": ("asa", "ios"), "huawei": ("vrp",), "h3c": ("vrp",), "srx": ("junos",), "aci": ("ios",), "ise": ("ios",)}
NEG = {"no": "ios", "undo": "vrp", "delete": "junos", "unset": "fortios", "deactivate": "junos"}
_TOK = re.compile(r'"[^"]*"|\'[^\']*\'|<[^<>]{1,40}>|\S+')
_BAT = set("013678lmnrLMNR")      # 읽을 때 받침이 있는 숫자와 글자 (십 · 백으로 끝나는 0 포함)
_PAIR = {"을": ("을", "를"), "를": ("을", "를"), "이": ("이", "가"), "가": ("이", "가"), "은": ("은", "는"), "는": ("은", "는"), "과": ("과", "와"), "와": ("과", "와"), "로": ("으로", "로"), "으로": ("으로", "로"), "이면": ("이면", "면"), "이라": ("이라", "라")}


def _toks(s: str) -> list[str]:
    return _TOK.findall(s)


def josa(w: str, j: str) -> str:
    """값 뒤의 조사. '10' + 을 → '10 을', 'VLAN20' + 로 → '로'"""
    a, b = _PAIR[j]
    c = re.sub(r"[^0-9A-Za-z가-힣]+$", "", w)[-1:]
    if "가" <= c <= "힣":
        n = (ord(c) - 0xAC00) % 28
        return b if not n or (n == 8 and a == "으로") else a
    if c in "1789lrLR" and a == "으로":
        return b
    return a if c in _BAT else b


class Book:
    def __init__(self):
        self.at, self.sig, self.d, self.lock, self.memo = 0.0, None, {}, threading.Lock(), {}

    def load(self) -> dict:
        if time.time() - self.at < 1 and self.sig is not None:
            return self.d
        with self.lock:
            sig = tuple((p.name, p.stat().st_mtime_ns) for p in sorted(LDIR.glob("*.txt")))
            if sig != self.sig:
                d: dict = {}
                for p in sorted(LDIR.glob("*.txt")):
                    os_: list = []
                    for ln in p.read_text(encoding="utf-8").splitlines():
                        if ln.startswith("% "):
                            os_ = ln[2:].split()
                        elif " :: " in ln and ln[0] != "#":
                            pat, say, *name = [x.strip() for x in ln.split(" :: ")]
                            ctx = ""
                            if m := re.match(r"\[([^\]]+)\] (.+)$", pat):
                                ctx, pat = m[1], m[2]
                            t = _toks(pat)
                            for o in os_:
                                d.setdefault(o, {}).setdefault(t[0] if not re.search(r"[*(]", t[0]) else "*", []).append((t, say, name[0] if name else "", ctx))
                self.d, self.sig, self.memo = d, sig, {}
            self.at = time.time()
        return self.d


BOOK = Book()


def _alt(p: str) -> bool:
    return p[0] == "(" and p[-1] == ")" and "|" in p


def _fit(t: list[str], c: list[str], short: bool = False):
    """틀과 명령이 맞으면 (점수, 꺼낸 값들). short 는 뒤의 값이 빠져도 됨 ('no switchport access vlan')"""
    got, s = [], 0
    for n, p in enumerate(t):
        if p == "**":
            if n + 1 == len(t):
                got.append(" ".join(c[n:]))
                return s - 1, got      # 자리마다 뜻을 적은 틀이 먼저
            for j in range(n, len(c)):      # 가운데의 ** 는 뒤의 낱말이 나올 때까지
                if t[n + 1].lower() == c[j].lower() and (r := _fit(t[n + 1:], c[j:])):
                    return s + r[0], [*got, " ".join(c[n:j]), *r[1]]
            return None
        if n >= len(c):
            return (s - 1, got) if short and all(x == "*" or _alt(x) for x in t[n:]) else None
        w = c[n]
        if p == "*":
            got.append(w)
        elif _alt(p):
            if w.lower() not in p[1:-1].lower().split("|"):
                return None
            got.append(w)
            s += 8
        elif "*" in p and len(p) > 1:
            m = re.fullmatch("(.*?)".join(re.escape(x) for x in p.split("*")), w, re.I)
            if not m:
                return None
            got += m.groups()
            s += 6
        elif p.lower() != w.lower():
            return None
        else:
            s += 10
    return (s + 30 * (not got), got) if len(c) == len(t) else None      # 한 글자도 다르지 않은 명령은 구역을 따로 적은 틀보다도 먼저


def _say(say: str, got: list[str]) -> str:
    def f(m):
        n = int(m[1]) - 1
        w = (got[n] if n < len(got) else "").strip('"')
        return w + (josa(w, m[2]) if m[2] else "")
    return re.sub(r"\s{2,}", " ", re.sub(r"\{(\d)(?::([가-힣]+))?\}", f, say)).strip()


def _look(os_: str, c: list[str], ctx: str, short: bool = False):
    d = BOOK.load()
    for o in (os_, *KIN.get(os_, ())):
        best = None
        g = d.get(o, {})
        for t, say, name, cx in (*g.get(c[0], ()), *(g.get(c[0].lower(), ()) if c[0] != c[0].lower() else ()), *g.get("*", ())):
            if cx and cx not in ctx:
                continue
            r = _fit(t, c, short)
            if r and (best is None or r[0] + 25 * bool(cx) > best[0]):
                best = (r[0] + 25 * bool(cx), say, r[1], name)
        if best:
            return best
    return None


_PORT = {"www": "80", "https": "443", "domain": "53", "ssh": "22", "telnet": "23", "smtp": "25", "bootps": "67", "bootpc": "68", "snmp": "161", "ntp": "123", "syslog": "514", "isakmp": "500", "non500-isakmp": "4500", "bgp": "179", "http": "80", "tftp": "69", "ftp": "21", "dhcp-server": "67", "dhcp-client": "68"}


def _acl(c: list[str]) -> str:
    """접근 목록 한 줄: 'permit tcp any host 10.1.50.10 eq 443' → 'TCP: 어디서나 → 10.1.50.10 의 443번 포트 허용'"""
    c = [x.lower() for x in c]
    if c and c[0].isdigit():
        c = c[1:]
    if not c or c[0] not in ("permit", "deny"):
        return ""
    act = "허용" if c[0] == "permit" else "막음"
    c, log = [x for x in c[1:] if x not in ("log", "count", "log-input")], " (기록을 남김)" if any(x.startswith("log") for x in c) else ""
    proto = ""
    if c and re.fullmatch(r"ip|tcp|udp|icmp|icmpv6|icmp6|esp|ahp|gre|ospf|ospfigp|eigrp|pim|igmp|ipv6|ipv4|vrrp|any|\d{1,3}", c[0]) and (len(c) > 1 or c[0] != "any"):
        proto, c = c[0], c[1:]

    def ends():
        nonlocal c
        if not c:
            return ""
        w, c = c[0], c[1:]
        if w == "any":
            a = "모든 곳"
        elif w == "host" and c:
            a, c = c[0], c[1:]
        elif w in ("object", "object-group", "addrgroup", "net-group") and c:
            a, c = c[0].upper() + ("" if w == "object" else " 묶음"), c[1:]
        elif re.fullmatch(r"(?:[0-9a-f]{2}:){5}[0-9a-f]{2}", w):      # MAC 과 그 범위
            a = f"MAC {w}"
            if c and re.fullmatch(r"(?:[0-9a-f]{2}:){5}[0-9a-f]{2}", c[0]):
                c = c[1:]
        elif re.match(r"[\d<]|[0-9a-f]*:", w):
            a = w
            if "/" not in w and c and re.match(r"\d+\.\d+\.\d+\.\d+$", c[0]):
                a, c = f"{w}({'마스크' if c[0].startswith('255.') and c[0] != '255.255.255.255' else '범위'} {c[0]})", c[1:]
        else:
            c = [w, *c]
            return ""
        if c and c[0] in ("eq", "range", "gt", "lt", "neq"):
            op, c = c[0], c[1:]
            ps = []
            while c and (c[0].isdigit() or c[0] in _PORT) and (op == "eq" or len(ps) < 2):
                ps.append(_PORT.get(c[0], c[0]))
                c = c[1:]
            a += " 의 " + {"eq": ", ".join(ps) + "번 포트", "range": "~".join(ps) + "번 포트", "gt": "".join(ps) + "번보다 큰 포트", "lt": "".join(ps) + "번보다 작은 포트", "neq": "".join(ps) + "번이 아닌 포트"}[op]
        return a
    a = ends()
    b = ends()
    if not a:
        return ""
    if len(c) > 1 and c[0] in ("object-group", "object") and proto:      # 'any any object-group WEB' 의 서비스 묶음
        b += f" 의 {c[1].upper()} 포트"
    p = "" if proto in ("", "ip", "any", "ipv4") else {"icmp": "ICMP(핑 등)", "esp": "ESP(IPsec 암호 통신)"}.get(proto, proto.upper()) + ": "
    rest = {"echo": "핑 요청", "echo-reply": "핑 응답", "established": "이미 맺어진 접속의 답", "time-exceeded": "시간 초과 알림", "packet-too-big": "너무 크다는 알림", "unreachable": "갈 수 없다는 알림"}
    tail = "".join(f" ({rest[x]}만)" for x in c if x in rest)
    return f"{p}{a}" + (f" → {b}" if b else " 에서 오는 것") + f" {act}{tail}{log}"


_KEEP = {"exit", "end", "quit", "next", "return", "commit", "save", "top", "exit-address-family", "enable"}


def line(os_: str, cmd: str, ctx: str = "") -> str:
    """명령 한 줄의 설명. 모르면 빈 글"""
    c = _toks(cmd.strip())
    if not c or len(c) > 60:
        return ""
    key = (os_, " ".join(c), ctx)
    if key in BOOK.memo and BOOK.sig is not None:
        BOOK.load()
        if key in BOOK.memo:
            return BOOK.memo[key]
    out = ""
    if os_ in ("asa", "ftd") and c[0] == "access-list" and len(c) > 5 and c[2] == "extended" and (a := _acl(c[3:])) and "inactive" not in c:
        out = f"목록 {c[1]}, {a}"
    elif r := _look(os_, c, ctx):
        out = _say(r[1], r[2])
    elif os_ not in ("fortios", "junos", "srx", "panos") and (a := _acl(c)):
        out = a
    elif c[0].lower() in NEG and len(c) > 1:
        w = c[1:] if c[0] not in ("delete", "deactivate") else ["set", *c[1:]]
        r = _look(os_, w, ctx) or _look(os_, w, ctx, True)
        if r and r[3]:
            out = f"{re.sub(' ?설정$', '', _say(r[3], r[2]))} 설정을 {'잠시 끔' if c[0] == 'deactivate' else '지움'}"
        elif os_ not in ("fortios", "junos", "srx") and (a := _acl(w)):
            out = "이 줄을 지움: " + a
        else:
            out = "이 설정을 " + ("잠시 끔" if c[0] == "deactivate" else "지움")
    if len(BOOK.memo) > 20000:
        BOOK.memo.clear()
    BOOK.memo[key] = out
    return out


def _parents(os_: str, lines: list[str]) -> list[str]:
    """줄마다 그 줄이 들어 있는 구역의 이름. FortiOS 는 config … end, 나머지는 들여쓰기로 봄"""
    out, st = [], []
    if os_ in ("fortios", "checkpoint"):
        for ln in lines:
            s = ln.strip()
            out.append(" / ".join(st))
            if s.startswith("config "):
                st.append(s[7:])
            elif s == "end" and st:
                st.pop()
        return out
    for ln in lines:
        s = ln.strip()
        n = len(ln) - len(ln.lstrip())
        while st and st[-1][0] >= n and s:
            st.pop()
        out.append(" / ".join(x for _, x in st))
        if s and s[0] not in "!#":
            st.append((n, s))
    return out


def block(os_: str, lines: list[str]) -> list[tuple[str, str]]:
    """설정 묶음을 (명령, 설명) 으로. 나가거나 저장하는 줄은 처음 한 번만 설명"""
    seen: set = set()
    out = []
    for ln, ctx in zip(lines, _parents(os_, lines)):
        s = ln.strip()
        d = line(os_, ln, ctx) if s and s[0] not in "!#" else ""
        if s in _KEEP:
            d, _ = ("" if s in seen else d), seen.add(s)
        out.append((ln, d))
    return out


def fence(os_: str, lines: list[str]) -> str:
    """화면에 그릴 묶음: 한 줄이 '명령<탭>설명'. 설명이 하나도 없으면 보통 묶음"""
    L = block(os_, lines)
    if not any(d for _, d in L):
        return "```\n" + "\n".join(lines) + "\n```"
    return "```cfg\n" + "\n".join(c.replace("\t", " ") + (f"\t{d}" if d else "") for c, d in L) + "\n```"
