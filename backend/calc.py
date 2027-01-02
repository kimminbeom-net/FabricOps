"""FabricOps · 사내 AI: 숫자로 답이 정해지는 질문. 모델이 어림하지 않게 직접 계산한다.

IP 대역(네트워크 주소, 범위, 마스크), 나누기(몇 개로, 몇 대씩), 합치기(요약), 같은 대역인지, 필요한 대수에 맞는 크기, 파일 전송 시간, dBm
"""
from __future__ import annotations

import ipaddress as I
import math
import re

IP = r"(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.])"
_NET = re.compile(rf"({IP})(?:\s?/\s?(\d{{1,3}}\.\d{{1,3}}\.\d{{1,3}}\.\d{{1,3}}|\d{{1,3}}))?")
_MASK = re.compile(r"(?<![\d.])(?:255|254|252|248|240|224|192|128)\.\d{1,3}\.\d{1,3}\.\d{1,3}(?![\d.])")
_NOT = re.compile(r"설정|명령|만들|추가|삭제|지워|등록|\bacl\b|라우팅|경로|안\s*(?:돼|되|됨|붙|열)|끊|느려|핑|ping|접속|show |display |왜|로그|장애|막아|차단|허용", re.I)


def _cnt(n: int) -> str:
    return f"{n:,}"


def _tbl(rows: list) -> str:
    return "\n".join(["| 항목 | 값 |", "|---|---|", *(f"| {a} | {b} |" for a, b in rows)])


def _mk(title: str, md: str, opts: list | None = None) -> dict:
    return {"title": title, "md": md, "opts": opts or []}


def _bad(title: str, why: str) -> dict:
    return _mk(title, why)


def nets(q: str) -> tuple[list, list]:
    """질문에 적힌 [(주소, 프리픽스 길이나 None)], [잘못된 것]"""
    out, bad = [], []
    t = q
    for m in _NET.finditer(q):
        a, p = m[1], m[2]
        if any(int(x) > 255 for x in a.split(".")):
            bad.append(f"{a}: 한 자리가 255를 넘을 수 없습니다.")
            continue
        if p and "." not in p and int(p) > 32:
            bad.append(f"/{p}: IPv4는 /32까지입니다.")
            continue
        if p and "." in p:
            if (n := _plen(p)) is None:
                bad.append(f"{p}: 서브넷 마스크가 될 수 없는 값입니다. 1이 왼쪽부터 이어져야 합니다.")
                continue
            p = n
        out.append([a, int(p) if p is not None else None, m.start()])
    # '10.1.1.5 255.255.255.0' 처럼 마스크를 따로 적은 것
    i = 0
    while i < len(out):
        a, p, at = out[i]
        if p is None and i and _MASK.fullmatch(a) and out[i - 1][1] is None and re.fullmatch(r"[\s,/]*(?:이고|에|마스크|서브넷|netmask|mask|서브넷 마스크)?[\s,:]*", t[out[i - 1][2] + len(out[i - 1][0]):at], re.I):
            if (n := _plen(a)) is None:
                bad.append(f"{a}: 서브넷 마스크가 될 수 없는 값입니다. 1이 왼쪽부터 이어져야 합니다.")
            else:
                out[i - 1][1] = n
            out.pop(i)
            continue
        i += 1
    return [(a, p) for a, p, _ in out], bad


def _plen(mask: str) -> int | None:
    b = "".join(f"{int(x):08b}" for x in mask.split(".") if int(x) < 256)
    return b.count("1") if len(b) == 32 and "01" not in b else None


def kind(a: str) -> str:
    x = I.ip_address(a)
    for n, w in (("10.0.0.0/8", "사설 IP"), ("172.16.0.0/12", "사설 IP"), ("192.168.0.0/16", "사설 IP"), ("100.64.0.0/10", "통신사 NAT용 주소(CGNAT)"), ("169.254.0.0/16", "DHCP를 못 받았을 때 스스로 붙인 주소"), ("127.0.0.0/8", "자기 자신(루프백)"), ("224.0.0.0/4", "멀티캐스트"),
                 ("192.0.2.0/24", "문서 예시용 주소"), ("198.51.100.0/24", "문서 예시용 주소"), ("203.0.113.0/24", "문서 예시용 주소"), ("240.0.0.0/4", "쓰지 않는 예약 주소"), ("0.0.0.0/8", "쓰지 않는 예약 주소")):
        if x in I.ip_network(n):
            return w
    return "공인 IP"


def _hosts(n: I.IPv4Network) -> tuple[str, int]:
    """쓸 수 있는 범위와 개수"""
    if n.prefixlen == 32:
        return f"{n.network_address} 하나", 1
    if n.prefixlen == 31:
        return f"{n[0]} ~ {n[1]} (장비 둘만 잇는 1:1 링크용)", 2
    return f"{n[1]} ~ {n[-2]}", n.num_addresses - 2


def info(a: str, p: int) -> dict:
    n = I.ip_network(f"{a}/{p}", strict=False)
    r, c = _hosts(n)
    rows = [("네트워크 주소", f"{n.network_address}/{p}"), ("쓸 수 있는 IP", r), ("개수", f"{_cnt(c)}개"), ("브로드캐스트 주소", "없음" if p >= 31 else str(n.broadcast_address)), ("서브넷 마스크", f"{n.netmask} (/{p})"), ("와일드카드", str(n.hostmask)), ("종류", kind(a))]
    md = _tbl(rows)
    if 8 < p < 31 and p % 8:
        i = p // 8
        m = int(str(n.netmask).split(".")[i])
        s, base = 256 - m, int(str(n.network_address).split(".")[i])
        v = int(a.split(".")[i])
        md += f"\n#### 손으로 구하는 법\n- /{p}의 마스크 {i + 1}번째 자리는 {m}입니다. 256 - {m} = {s}이므로 대역이 {s}씩 끊어집니다.\n- {v}은(는) {base} ~ {base + s - 1} 사이에 들어갑니다. 그래서 네트워크 주소가 {n.network_address}입니다."
    if I.ip_address(a) == n.network_address and p < 31:
        md += f"\n#### 참고\n- {a}은(는) 이 대역의 네트워크 주소라 장비에 넣을 수 없습니다."
    elif p < 31 and I.ip_address(a) == n.broadcast_address:
        md += f"\n#### 참고\n- {a}은(는) 이 대역의 브로드캐스트 주소라 장비에 넣을 수 없습니다."
    return _mk(f"{a}/{p}", _josa(md))


def mask(p: int) -> dict:
    n = I.ip_network(f"0.0.0.0/{p}")
    c = _hosts(n)[1]
    return _mk(f"/{p}", _tbl([("서브넷 마스크", str(n.netmask)), ("와일드카드", str(n.hostmask)), ("전체 주소", f"{_cnt(n.num_addresses)}개"), ("장비에 쓸 수 있는 주소", f"{_cnt(c)}개" + ("" if p >= 31 else " (네트워크 주소와 브로드캐스트 주소 2개를 뺌)"))]))


def _rows(L: list) -> str:
    return "\n".join(["| 순서 | 대역 | 쓸 수 있는 IP | 브로드캐스트 |", "|---|---|---|---|", *(f"| {i} | {n} | {_hosts(n)[0].split(' (')[0]} | {n.broadcast_address if n.prefixlen < 31 else '없음'} |" for i, n in L)])


def split(a: str, p: int, k: int = 0, to: int = 0) -> dict:
    n = I.ip_network(f"{a}/{p}", strict=False)
    np = to or p + math.ceil(math.log2(k))
    if np > 32 or np <= p and k != 1:
        return _bad(f"{n} 나누기", f"{n}에는 주소가 {_cnt(n.num_addresses)}개뿐이라 " + (f"{k}개로 나눌 수 없습니다." if k else f"/{to}(으)로 나눌 수 없습니다."))
    tot = 2 ** (np - p)
    show = [(i + 1, x) for i, x in zip(range(min(tot, 32)), n.subnets(new_prefix=np))]
    c = _hosts(show[0][1])[1]
    want = k or tot
    md = f"{n}을(를) **/{np} 대역 {_cnt(tot)}개**로 나눕니다. 대역마다 장비에 쓸 수 있는 IP는 {_cnt(c)}개, 마스크는 {show[0][1].netmask}입니다."
    if want < tot:
        md += f" 2의 거듭제곱으로만 똑같이 나눌 수 있어 {want}개를 쓰고 {tot - want}개가 남습니다."
    md += "\n" + _rows(show)
    if tot > len(show):
        md += f"\n앞의 {len(show)}개만 적었습니다. 나머지는 {show[-1][1].broadcast_address + 1}부터 같은 간격으로 이어집니다."
    if want < tot and not to:
        md += "\n#### 참고\n- 크기를 다르게 나누고 싶으면 대역마다 필요한 대수를 적어 주세요. 예: " + f"{n}을 100대, 50대, 20대로 나눠줘"
    if n.network_address != I.ip_address(a):
        md += f"\n#### 참고\n- {a}/{p}은(는) {n} 대역 안의 주소라 {n}을(를) 기준으로 나눴습니다."
    return _mk(f"{n} 나누기", _josa(md))


def need(h: int) -> int:
    """장비 h대가 들어갈 가장 작은 대역의 프리픽스 길이. 네트워크와 브로드캐스트 주소 포함"""
    return 32 - max(2, math.ceil(math.log2(h + 2)))


def vlsm(a: str, p: int, H: list[int]) -> dict:
    n = I.ip_network(f"{a}/{p}", strict=False)
    order = sorted(range(len(H)), key=lambda i: -H[i])
    cur, got = int(n.network_address), {}
    for i in order:      # 큰 것부터 넣어야 경계가 맞음
        np = need(H[i])
        size = 2 ** (32 - np)
        if np < p or cur + size - 1 > int(n.broadcast_address):
            tot = sum(2 ** (32 - need(x)) for x in H)
            return _bad(f"{n} 나누기", _josa(f"{n}에 다 들어가지 않습니다. 필요한 주소는 대역 크기로 {_cnt(tot)}개인데 {_cnt(n.num_addresses)}개뿐입니다. /{32 - math.ceil(math.log2(tot))} 이상이 필요합니다."))
        got[i] = I.ip_network((cur, np))
        cur += size
    L = ["| 필요한 대수 | 대역 | 쓸 수 있는 IP | 마스크 | 남는 IP |", "|---|---|---|---|---|"]
    for i in order:
        x = got[i]
        L.append(f"| {H[i]}대 | {x} | {_hosts(x)[0]} | {x.netmask} | {_hosts(x)[1] - H[i]}개 |")
    left = int(n.broadcast_address) - cur + 1
    md = f"{n}을(를) 큰 대역부터 차례로 넣었습니다.\n" + "\n".join(L)
    md += "\n#### 참고\n- 게이트웨이도 IP를 하나 씁니다. 적은 대수에 게이트웨이가 빠져 있으면 하나씩 더해서 다시 물어보세요."
    tight = [H[i] for i in order if (_hosts(got[i])[1] - H[i]) < max(2, H[i] * 0.1)]
    if tight:
        md += f"\n- {', '.join(f'{x}대' for x in tight)} 대역은 여유가 거의 없습니다. 늘어날 예정이면 한 단계 크게 잡으세요."
    if left > 0:
        md += f"\n- 남은 주소는 {I.ip_address(cur)} ~ {n.broadcast_address}, {_cnt(left)}개입니다."
    return _mk(f"{n} 나누기", _josa(md))


def size(h: int) -> dict:
    p = need(h)
    n = I.ip_network(f"0.0.0.0/{p}")
    c = n.num_addresses - 2
    md = f"장비 {_cnt(h)}대에는 **/{p}({n.netmask})** 가 가장 작습니다. {_cnt(c)}개까지 쓸 수 있습니다."
    tip = []
    if c - h < max(3, h * 0.2):
        tip.append(f"게이트웨이와 프린터, 앞으로 늘어날 것까지 생각하면 여유가 {c - h}개뿐입니다. /{p - 1}({_cnt(2 ** (33 - p) - 2)}개)을(를) 권합니다.")
    if h > 500:
        tip.append("한 대역에 500대를 넘기면 방송 트래픽이 많아집니다. 층이나 부서별로 VLAN을 나누는 편이 좋습니다.")
    return _mk(f"{_cnt(h)}대에 맞는 대역", _josa(md + ("\n#### 참고\n" + "\n".join(f"- {x}" for x in tip) if tip else "")))


def same(L: list) -> dict | None:
    p = next((x[1] for x in L if x[1] is not None), None)
    if p is None:
        return _mk("같은 대역인지", "마스크가 있어야 알 수 있습니다. `10.10.20.5/24 와 10.10.21.7/24 같은 대역이야?` 처럼 적어 주세요.\n" + (f"- 흔히 쓰는 /24로 보면 {'같은' if L[0][0].rsplit('.', 1)[0] == L[1][0].rsplit('.', 1)[0] else '다른'} 대역입니다."))
    N = [I.ip_network(f"{a}/{p if q is None else q}", strict=False) for a, q in L]
    a, b = N[0], N[1]
    rows = [(f"{x[0]}/{n.prefixlen}", f"{n} ({_hosts(n)[0]})") for x, n in zip(L, N)]
    if a == b:
        h = "**같은 대역입니다.** 게이트웨이를 거치지 않고 바로 통신합니다."
    elif a.overlaps(b):
        h = f"**두 장비의 마스크가 달라 한쪽만 같은 대역으로 봅니다.** {a if a.prefixlen < b.prefixlen else b} 쪽은 상대를 바로 찾고, 다른 쪽은 게이트웨이로 보냅니다. 통신이 되다 말다 하므로 마스크를 똑같이 맞추세요."
    else:
        h = "**다른 대역입니다.** 서로 통신하려면 게이트웨이(라우터나 L3 스위치)를 거쳐야 합니다."
    return _mk("같은 대역인지", h + "\n" + _tbl(rows))


def inside(a: str, n: I.IPv4Network) -> dict:
    y = I.ip_address(a) in n
    return _mk(f"{a}, {n}", f"**{'들어갑니다' if y else '들어가지 않습니다'}.** {n}의 범위는 {n.network_address} ~ {n.broadcast_address}입니다." + ("" if y or n.prefixlen == 32 else f" {a}이(가) 속한 /{n.prefixlen} 대역은 {I.ip_network(f'{a}/{n.prefixlen}', strict=False)}입니다.").replace(f"{a}이(가)", _j(a, "이", "가")))


def summary(L: list) -> dict:
    N = sorted({I.ip_network(f"{a}/{24 if p is None else p}", strict=False) for a, p in L})
    lo, hi = min(int(x.network_address) for x in N), max(int(x.broadcast_address) for x in N)
    p = 32
    while p and (lo >> (32 - p)) != (hi >> (32 - p)):
        p -= 1
    one = I.ip_network((lo >> (32 - p) << (32 - p) if p else 0, p))
    ex = list(I.collapse_addresses(N))
    md = f"한 줄로 줄이면 **{one}** 입니다." if len(ex) > 1 else f"**{ex[0]}** 하나로 딱 맞게 줄어듭니다."
    rows = [("적은 대역", ", ".join(map(str, N))), ("딱 맞게 줄인 것", ", ".join(map(str, ex))), ("한 줄 요약", f"{one} ({one.netmask}, 와일드카드 {one.hostmask})")]
    md += "\n" + _tbl(rows)
    miss = [I.ip_network(one)]
    for x in ex:
        miss = [z for m in miss for z in (m.address_exclude(x) if m.supernet_of(x) and m != x else [] if m == x else [m])]
    if miss:
        md += "\n#### 참고\n- 한 줄 요약에는 적지 않은 대역도 들어갑니다: " + ", ".join(map(str, sorted(miss)[:8])) + (" 등" if len(miss) > 8 else "") + ". 다른 곳에서 쓰는 대역이면 통신이 엉뚱한 곳으로 가므로 '딱 맞게 줄인 것'을 쓰세요."
    if any(p2 is None for _, p2 in L):
        md += ("\n" if miss else "\n#### 참고\n") + "- 마스크를 적지 않은 것은 /24로 보았습니다."
    return _mk("대역 요약", md)


def overlap(L: list) -> dict:
    N = [I.ip_network(f"{a}/{24 if p is None else p}", strict=False) for a, p in L]
    hit = [(x, y) for i, x in enumerate(N) for y in N[i + 1:] if x.overlaps(y)]
    return _mk("대역이 겹치는지", ("**겹칩니다.**\n" + "\n".join(f"- {x if x.prefixlen <= y.prefixlen else y} 안에 {y if x.prefixlen <= y.prefixlen else x}이(가) 모두 들어 있습니다." if x != y else f"- {x} 가 두 번 나옵니다." for x, y in hit).replace("이(가)", " 대역이")) if hit else "**겹치지 않습니다.**\n" + _tbl([(str(n), f"{n.network_address} ~ {n.broadcast_address}") for n in N]))


_U = {"k": 1e3, "m": 1e6, "g": 1e9, "t": 1e12}
_KU = {"킬로": "k", "메가": "m", "기가": "g", "테라": "t"}


def transfer(q: str) -> dict | None:
    s = q.lower()
    for a, b in _KU.items():
        s = re.sub(rf"(\d)\s*{a}\s*(?:바이트|byte)?(?=\s*(?:짜리|파일|를|을|데이터|\s))(?!\s*(?:회선|비트|인터넷|랜))", rf"\1{b}b ", s)
        s = re.sub(rf"(\d)\s*{a}\s*(?:비트|bps|급)?\s*(?=회선|비트|인터넷|랜|급|로|에서)", rf"\1{b}bps ", s)
    d = re.search(r"(\d+(?:\.\d+)?)\s*(t|g|m|k)(?:i?b)(?![a-z/]|ps)", s)
    r = re.search(r"(\d+(?:\.\d+)?)\s*(g|m|k)\s?(?:bps|b/s|bit)", s)
    if not d or not r or not re.search(r"얼마|몇\s*(?:분|초|시간)|시간|걸려|걸리|전송|다운|복사|보내|옮기|올리", s):
        return None
    b, v = float(d[1]) * _U[d[2]] * 8, float(r[1]) * _U[r[2]]
    t = b / v

    def f(x: float) -> str:
        h, m2 = divmod(int(round(x)), 3600)
        m2, c = divmod(m2, 60)
        return f"{x:.1f}초" if x < 10 else f"{h // 24}일 {h % 24}시간" if h >= 48 else f"{h}시간 {m2}분" if h else f"{m2}분 {c}초" if m2 else f"{c}초"
    nm = f"{d[1]}{d[2].upper()}B, {r[1]}{r[2].upper() if r[2] != 'k' else 'k'}bps"
    return _mk(f"전송 시간: {nm}", _tbl([("회선을 100% 쓸 때", f(t)), ("보통(80%)", f(t / 0.8)), ("붐빌 때(50%)", f(t / 0.5))]) +
               f"\n#### 계산\n- {d[1]}{d[2].upper()}B × 8 = {b / _U[d[2]]:g}{d[2].upper() if d[2] != 'k' else 'k'}bit 를 {r[1]}{r[2].upper() if r[2] != 'k' else 'k'}bps로 나눕니다. 용량은 바이트(B), 회선은 비트(b)라 8을 곱합니다.\n- 디스크 속도, 거리(지연), 다른 사용자에 따라 더 걸릴 수 있습니다.")


def dbm(q: str) -> dict | None:
    if m := re.search(r"(-?\d+(?:\.\d+)?)\s*dbm(?!\w)", q, re.I):
        if re.search(r"mw|밀리와트|와트|변환|바꾸|환산", q, re.I) and not re.search(r"정상|괜찮|신호|rssi|약해", q, re.I):
            v = 10 ** (float(m[1]) / 10)
            return _mk(f"{m[1]} dBm", f"**{v:.4g} mW** 입니다.\n- 계산: 10^({m[1]} ÷ 10). 3 dB 늘면 약 2배, 10 dB 늘면 10배입니다.")
    if (m := re.search(r"(\d+(?:\.\d+)?)\s*(mw|밀리와트)", q, re.I)) and re.search(r"dbm|데시벨", q, re.I) and float(m[1]) > 0:
        return _mk(f"{m[1]} mW", f"**{10 * math.log10(float(m[1])):.4g} dBm** 입니다.\n- 계산: 10 × log10({m[1]}).")
    return None


def _j(w: str, a: str, b: str) -> str:
    """받침에 맞는 조사. 숫자로 끝나면 읽는 소리로"""
    c = re.sub(r"[)\]*`\s]+$", "", w)[-1:]
    f = c in "013678" if c.isdigit() else (ord(c) - 0xAC00) % 28 > 0 if "가" <= c <= "힣" else c.lower() in "lmnr"
    return w + (a if f else b)


def _josa(s: str) -> str:
    def f(m):
        c = re.sub(r"[)\]*`\s]+$", "", m[1])[-1:]
        t = c in "013678" if c.isdigit() else (ord(c) - 0xAC00) % 28 > 0 if "가" <= c <= "힣" else c.lower() in "lmnr"
        a, b = {"은(는)": ("은", "는"), "이(가)": ("이", "가"), "을(를)": ("을", "를"), "(으)로": ("으로", "로")}[m[2]]
        return m[1] + (b if m[2] == "(으)로" and c in "178" and c.isdigit() else a if t else b)
    return re.sub(r"(\S)(은\(는\)|이\(가\)|을\(를\)|\(으\)로)", f, s)


def watts(q: str) -> dict | None:
    """'PoE 전화기 7W 30대면 몇 와트'"""
    L = [(float(a), int(b)) for a, b in re.findall(r"(\d{1,3}(?:\.\d{1,2})?)\s?(?:w|와트)(?:짜리|급|씩)?\s?(?:[가-힣]{1,6}\s?)?(\d{1,4})\s?(?:대|개)", q, re.I)] or [(float(b), int(a)) for a, b in re.findall(r"(\d{1,4})\s?(?:대|개)[^\d]{0,10}(\d{1,3}(?:\.\d{1,2})?)\s?(?:w|와트)", q, re.I)]
    if not L or not re.search(r"poe|전력|와트|w\b|몇|합", q, re.I) or not re.search(r"몇|얼마|총|합|계산|필요|돼|되나|충분", q):
        return None
    t = sum(a * b for a, b in L)
    md = f"모두 **{t:g}W** 입니다. " + " + ".join(f"{a:g}W x {b}대" for a, b in L) + f" = {t:g}W\n" + _tbl([("단말이 쓰는 전력", f"{t:g}W"), ("여유 20%를 더하면", f"{t * 1.2:g}W"), ("스위치에서 볼 값", "show power inline 의 Available")])
    md += "\n#### 참고\n- 스위치는 단말이 실제로 쓰는 것보다 등급(class)대로 더 크게 잡아 두기도 합니다. 등급 최대값은 PoE(802.3af) 15.4W, PoE+(802.3at) 30W 입니다.\n- 스위치의 PoE 전력은 전원 모듈에 따라 달라집니다. 전원 한 개가 죽어도 되게 하려면 한 개로 버틸 수 있는지 봅니다."
    return _mk(f"PoE 전력 합계 {t:g}W", md)


def loss(q: str) -> dict | None:
    """'광손실 10km 싱글모드 커넥터 4개면 얼마': TIA-568 이 정한 최대 허용값으로 어림"""
    d = re.search(r"(\d{1,3}(?:\.\d{1,3})?)\s?(km|킬로|m|미터)(?![a-z])", q, re.I)
    if not d or not re.search(r"광\s?(?:손실|감쇠|버짓|파워)|손실|링크\s?버짓|loss|budget|감쇠", q, re.I) or not re.search(r"광|싱글|멀티|파이버|fiber|커넥터|융착", q, re.I):
        return None
    km = float(d[1]) * (1 if d[2].lower() in ("km", "킬로") else 0.001)
    mm = bool(re.search(r"멀티|multi|om\d|mmf", q, re.I))
    n = lambda w: int(m[1]) if (m := re.search(r"(?:" + w + r")\s?(?:이|가|는|은)?\s?(\d{1,2})\s?(?:개|곳|군데|점)", q, re.I)) else 0      # noqa: E731
    c, s = n("커넥터|컨넥터|접속|패치") or 2, n("융착|스플라이스|접속점|splice")
    k = 3.0 if mm else 0.5
    a, b, e = km * k, c * 0.75, s * 0.3
    md = f"가장 나쁜 경우로 약 **{a + b + e:.1f} dB** 입니다.\n" + _tbl([(f"케이블 {km:g}km x {k}dB", f"{a:.2f} dB"), (f"커넥터 {c}쌍 x 0.75dB", f"{b:.2f} dB"), *([(f"융착 {s}곳 x 0.3dB", f"{e:.2f} dB")] if s else [])])
    md += "\n#### 이 숫자의 뜻\n- TIA-568 이 정한 최대 허용값" + ("(850nm 멀티모드)" if mm else "(실외 싱글모드)") + "으로 셈한 것입니다. 잘 시공한 선은 이보다 적습니다(싱글모드 1310nm 는 보통 1km 에 0.35dB 쯤)." + ("" if n("커넥터|컨넥터|접속|패치") else " 커넥터 수를 말하지 않아 양 끝 2쌍으로 보았습니다.")
    md += "\n- 광모듈의 **보내는 빛 최소값 - 이 손실** 이 **받을 수 있는 최소값** 보다 커야 합니다. 3dB 쯤 여유를 둡니다.\n- 실제 값은 `show interfaces transceiver` 의 상대 Tx 에서 내 Rx 를 빼면 나옵니다."
    return _mk(f"광 손실: {km:g}km, 커넥터 {c}쌍", md)


_PLAN = re.compile(r"(?:ip|아이피)\s?(?:대역|주소|설계|계획|체계)|대역|서브넷|vlan|브이랜|주소\s?체계", re.I)


def plan(q: str) -> dict | None:
    """'200명 사무실 ip 대역 어떻게 나눠': 사람 수에서 쓰임새마다 필요한 크기를 계산해 대역을 나눔"""
    m = re.search(r"(?<!\d)(\d{2,5})\s?(?:명|인)(?:이|인|의|짜리|쯤|정도|규모)?", q)
    if not m or _NET.search(q) or not _PLAN.search(q) or not re.search(r"나눠|나누|나눌|설계|계획|짜|잡아|추천|구성", q) or re.search(r"안\s?(?:돼|되|됨)|명령", q):
        return None
    n = int(m[1])
    if not 10 <= n <= 20000:
        return None
    use = [("직원 PC (유선)", 10, n * 1.2, f"{n}명 x 1.2"), ("직원 무선", 20, n * 2, f"{n}명 x 2대(노트북, 휴대폰)"), ("전화기", 30, n * 1.1, f"{n}명 x 1.1"), ("손님 무선", 40, max(50, n * 0.5), "직원의 절반, 적어도 50대"),
           ("서버", 50, max(50, n * 0.1), "적어도 50대"), ("프린터, CCTV, 출입문", 60, max(50, n * 0.3), "직원의 30%, 적어도 50대"), ("장비 관리", 99, 50, "스위치, AP, UPS")]
    # 큰 것부터 놓아야 빈틈이 없음
    at, rows = 0, {}
    for nm, v, h, w in sorted(use, key=lambda x: -x[2]):
        p = min(need(math.ceil(h)), 24)
        size = 2 ** (32 - p)
        at = (at + size - 1) // size * size
        rows[nm] = (I.ip_network((int(I.ip_address("10.10.0.0")) + at, p)), v, math.ceil(h), w)
        at += size
    tot = I.ip_network((int(I.ip_address("10.10.0.0")), 32 - math.ceil(math.log2(max(at, 256)))))
    md = f"사람 수로 쓰임새마다 필요한 IP를 어림하고, VLAN마다 가장 가까운 크기(작아도 /24)로 나눴습니다. 전체는 **{tot}** 안에 들어갑니다.\n| 쓰임새 | VLAN | 대역 | 쓸 수 있는 IP | 어림한 수 |\n|---|---|---|---|---|\n"
    md += "\n".join(f"| {nm} | {rows[nm][1]} | {rows[nm][0]} | {_cnt(rows[nm][0].num_addresses - 2)} | {_cnt(rows[nm][2])} ({rows[nm][3]}) |" for nm, *_ in use)
    md += "\n#### 이렇게 정한 까닭\n- VLAN을 쓰임새로 나누면 손님 무선이나 CCTV에서 서버로 못 가게 ACL 한 곳에서 막을 수 있습니다.\n- 무선은 한 사람이 두 대를 씁니다. 가장 먼저 모자라는 곳이라 넉넉히 잡았습니다.\n- 한 VLAN이 /22 보다 커지면 방송 트래픽이 많아집니다. 층이나 건물로 더 나누세요."
    md += "\n#### 바꿔서 쓸 것\n- 10.10.0.0 과 VLAN 번호, 곱한 수는 예시입니다. 지점이 있으면 지점마다 10.20.0.0, 10.30.0.0 처럼 둘째 자리를 바꾸면 경로를 한 줄로 줄일 수 있습니다.\n- VPN으로 이어질 집이나 협력사가 흔히 쓰는 192.168.0.0/24, 192.168.1.0/24 는 피하세요."
    return _mk(f"{_cnt(n)}명 사무실 IP 대역 나누기", md)


def count(q: str) -> dict | None:
    """'/16 에서 /24 몇 개 나와' → 개수와 첫, 끝 대역"""
    m = re.search(r"(?<![\d/])(\d{1,3}(?:\.\d{1,3}){3})?\s?/(\d{1,2})(?!\d)[^/\d]{1,20}/(\d{1,2})(?!\d)[^/\d]{0,12}몇\s?개", q)
    if not m or not 1 <= int(m[2]) < int(m[3]) <= 32:
        return None
    p, k = int(m[2]), int(m[3])
    try:
        n = I.ip_network(f"{m[1] or '10.0.0.0'}/{p}", strict=False)
    except ValueError:
        return None
    c, step = 2 ** (k - p), 2 ** (32 - k)
    a = int(n.network_address)
    L = [f"{I.ip_address(a + i * step)}/{k}" for i in (*range(min(c, 3)), c - 1)]
    md = f"**{_cnt(c)}개** 나옵니다. 2의 ({k} - {p})제곱입니다.\n- 처음: {', '.join(L[:min(c, 3)])}\n- 마지막: {L[-1]}\n- 하나에 쓸 수 있는 IP: {_hosts(I.ip_network(L[0]))[0] if k > 30 else _cnt(step - 2) + '개'}"
    return _mk(f"/{p} 에서 /{k} 로 나누기", md)


def answer(q: str) -> dict | None:
    """계산으로 답이 정해지는 질문이면 답, 아니면 None"""
    q = " ".join(q.split())
    if len(q) > 400:
        return None
    if r := transfer(q) or dbm(q) or count(q) or plan(q) or watts(q) or loss(q):
        return r
    if m := re.fullmatch(r"/\s?(\d{1,2})[?\s]*|((?:\d{1,3}\.){3}\d{1,3})(?:\s?/\s?(\d{1,2}))?[?\s]*", q):      # 값만 적음
        if m[1]:
            return mask(int(m[1])) if int(m[1]) <= 32 else None
        if (p := _plen(m[2])) is not None and not m[3] and m[2].startswith(("255", "254")):
            return mask(p)
        if all(int(x) < 256 for x in m[2].split(".")):
            return info(m[2], int(m[3])) if m[3] and int(m[3]) <= 32 else _mk(m[2], f"{kind(m[2])}입니다. 네트워크 주소와 범위까지 보려면 `{m[2]}/24` 처럼 마스크를 함께 적어 주세요. 장비 이름을 적으면 그 장비의 상태를 봅니다.")
    L, bad = nets(q)
    rest = _NET.sub(" ", q)
    ask = bool(re.search(r"네트워크\s*(?:주소|아이디|id)|브로드\s*캐스트|방송\s*주소|범위|대역|서브넷|마스크|와일드\s*카드|호스트|몇\s*개|계산|프리픽스|prefix|subnet|netmask|usable|사설|공인|어디(?:부터|까지)", rest, re.I))
    if bad and (ask or re.fullmatch(r"[\s?]*(?:이|가|은|는)?\s*(?:뭐야|맞아|돼|되나|가능해)?[\s?]*", rest)):
        return _bad("주소가 맞지 않습니다", "\n".join(f"- {x}" for x in bad))
    # 나누기, 합치기, 비교
    if L and re.search(r"나눠|나누|쪼개|분할|잘라|나뉘|서브네팅|split", rest, re.I):
        a, p = L[0]
        H = [int(x) for x in re.findall(r"(\d+)\s*(?:대|명|호스트|host|IP)(?!역)", rest, re.I)]
        k = re.search(r"(\d+)\s*(?:개|등분|조각)", rest)
        to = re.search(r"/\s?(\d{1,2})\s*(?:로|으로|씩|단위|크기)", rest)
        if p is None:
            p = 24 if a.endswith(".0") else None
        if p is None:
            return _mk("대역 나누기", "어디까지가 한 대역인지 알 수 있게 `/24` 같은 크기를 함께 적어 주세요. 예: 10.10.20.0/24를 4개로 나눠줘")
        if len(H) == 1 and (c := re.search(r"(\d+)\s*대\s*씩", rest)):
            return split(a, p, to=need(int(c[1])))
        if H:
            return vlsm(a, p, H[:40])
        if to and p < int(to[1]) <= 32:
            return split(a, p, to=int(to[1]))
        if k and 1 < int(k[1]) <= 65536:
            return split(a, p, k=int(k[1]))
        if ko := re.search(r"(반|절반|두|세|네|다섯|여섯|여덟|열)\s*(?:개|으로|로|등분|쪽)", rest):
            return split(a, p, k={"반": 2, "절반": 2, "두": 2, "세": 3, "네": 4, "다섯": 5, "여섯": 6, "여덟": 8, "열": 10}[ko[1]])
        return None
    if len(L) >= 2 and re.search(r"요약|합쳐|합치|묶|슈퍼넷|서머리|한\s*줄로|줄여|summar|supernet", rest, re.I) and not re.search(r"포트|인터페이스|회선", rest):
        return summary(L[:64])
    if len(L) >= 2 and re.search(r"겹치|겹쳐|중복|overlap", rest, re.I):
        return overlap(L[:16])
    if len(L) == 2 and re.search(r"들어가|포함|속해|속하|안에\s*(?:있|들)|에\s*있는", rest):
        (a, p), (b, r2) = L
        if r2 is not None and p in (None, 32):
            return inside(a, I.ip_network(f"{b}/{r2}", strict=False))
        if p is not None and r2 in (None, 32):
            return inside(b, I.ip_network(f"{a}/{p}", strict=False))
    if len(L) == 2 and re.search(r"같은|동일|다른|통신", rest) and (re.search(r"대역|네트워크|서브넷|망|같은|다른", rest) or all(p is not None for _, p in L)) and not re.search(r"안\s*(?:돼|되|됨)|끊", rest):
        return same(L)
    # 하나만
    if len(L) == 1 and not _NOT.search(rest):
        a, p = L[0]
        only = re.fullmatch(r"[\s?!.]*(?:이|가|은|는|의|를|을)?\s*(?:뭐야|뭐지|정보|계산해?\s*(?:줘)?|알려\s*줘?)?[\s?!.]*", rest)
        if p is None and _MASK.fullmatch(a) and (n := _plen(a)) is not None and re.search(r"몇\s*비트|프리픽스|prefix|슬래시|/|호스트|몇\s*개|와일드|뭐야|마스크", rest, re.I):
            return mask(n)
        if p is not None and (ask or only):
            return info(a, p)
        if p is None and re.search(r"사설|공인|어떤\s*(?:주소|아이피|ip)|무슨\s*(?:주소|아이피|ip)", rest, re.I):
            k = kind(a)
            return _mk(a, f"**{k}** 입니다." + (" 인터넷에서는 쓸 수 없고 회사나 집 안에서만 씁니다. 인터넷으로 나갈 때는 NAT로 공인 IP로 바뀝니다." if k == "사설 IP" else " DHCP 서버에서 IP를 받지 못한 상태입니다. 랜선, VLAN, DHCP 서버를 봅니다." if k.startswith("DHCP") else " 전 세계에서 하나뿐인 주소라 인터넷에서 바로 통합니다." if k == "공인 IP" else "") + "\n- 사설 대역: 10.0.0.0/8, 172.16.0.0/12(172.16 ~ 172.31), 192.168.0.0/16")
        if p is None and ask and re.search(r"네트워크\s*주소|브로드|범위|계산", rest):
            return _mk("마스크가 필요합니다", f"같은 IP라도 마스크에 따라 답이 다릅니다. `{a}/24` 처럼 적어 주세요. 흔히 쓰는 /24로 보면 네트워크 주소는 {a.rsplit('.', 1)[0]}.0입니다.")
    if not L and not _NOT.search(q):
        if (m := re.search(r"(?<![\dA-Za-z/])/\s?(\d{1,2})(?![\d/])", q)) and int(m[1]) <= 32 and re.search(r"마스크|호스트|몇\s*개|대역|서브넷|와일드|프리픽스|뭐야|ip|아이피", q, re.I):
            return mask(int(m[1]))
        if (m := re.search(r"(?:사용자|호스트|직원|단말|장비|pc|컴퓨터|카메라|폰|사람|인원)?\s*(\d{1,5})\s*(?:대|명|개|인)", q, re.I)) and re.search(r"서브넷|마스크|프리픽스|대역|/\?|몇\s*비트", q) and re.search(r"뭐|뭘|몇|어떤|얼마|필요|적당|크기|잡아|써야|하면|맞는", q) and 1 <= int(m[1]) <= 60000 and not re.search(r"vlan|나눠|스위치|무선|ap\b", q, re.I):
            return size(int(m[1]))
    return None
