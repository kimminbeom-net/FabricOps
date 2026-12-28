"""FabricOps · 신규 장비 초기 설정 만들기: 고객사 표준값과 장비별 값을 넣으면 붙여 넣을 설정을 만든다.

- 고객사 표준(NTP · 로그 서버 · 관리 대역 · VLAN 등)은 토폴로지마다 저장한다. 비밀번호 · SNMP 키는 저장하지 않고 작업 기록에도 남기지 않는다.
- 만들기 전에 IP 중복, 게이트웨이 대역, VLAN 번호, 겹친 포트를 검사하고, 만든 설정을 '설정 표준 점검' 규칙으로 한 번 더 본다.
- 순서는 콘솔에서 위에서부터 붙여도 접속이 끊기지 않게 정했다. 저장 명령은 넣지 않고 따로 알려 준다 (확인한 뒤 저장하게).
- Cisco IOS · IOS-XE 외의 문법은 공식 문서를 보고 쓴 것이고 실제 장비에서 돌려 보지 못했다.
"""
from __future__ import annotations

import ipaddress
import re

from fastapi import APIRouter, HTTPException, Request

import app as A
import ext as E

router = APIRouter()
FILE = A.DATA / "provision.json"                       # {토폴로지: {"std": {...}, "hist": [...]}}
OS = {"ios-sw": ("Cisco IOS · IOS-XE 스위치", "IOS-XE", "GigabitEthernet1/0/1-24"), "ios-rt": ("Cisco IOS · IOS-XE 라우터", "IOS-XE", "GigabitEthernet0/0/0"), "nxos": ("Cisco NX-OS", "NX-OS", "Ethernet1/1-48"),
      "eos": ("Arista EOS", "EOS", "Ethernet1-48"), "aoscx": ("HPE Aruba AOS-CX", "AOS-CX", "1/1/1-1/1/48"), "junos": ("Juniper Junos (EX · QFX)", "Junos", "ge-0/0/0-47"), "vrp": ("Huawei VRP 스위치", "VRP", "GigabitEthernet0/0/1-24")}
STD = {"domain": "", "ntp": [], "syslog": [], "dns": [], "mgmt_nets": [], "user": "netadmin", "snmp": "none", "snmp_user": "fabricops", "location": "", "contact": "",
       "banner": "Authorized access only. All activity is logged.", "mgmt_vlan": 99, "gw": "", "prefix": 24, "vlans": [], "idle": 10}
NAME = re.compile(r"^[A-Za-z][A-Za-z0-9\-]{0,62}$")
WORD = re.compile(r"^[A-Za-z0-9_.\-]{1,32}$")
TXT = re.compile(r"^[ -~]{0,200}$")                    # 배너 · 설명: 장비가 깨뜨리지 않는 글자(영문 · 숫자 · 기호)만
PORT = re.compile(r"^([A-Za-z]+(?:-[A-Za-z]+)*)? ?-?((?:\d+/)*)(\d+)(?: ?- ?(?:[A-Za-z]+(?:-[A-Za-z]+)*)? ?-?((?:\d+/)*)(\d+))?$")


class Bad(HTTPException):
    def __init__(self, m: str):
        super().__init__(400, m)


def _ip(v, what: str) -> str:
    try:
        a = ipaddress.IPv4Address(str(v or "").strip())
    except ValueError:
        raise Bad(f"{what}: IP 주소를 확인하세요 ({str(v)[:40]})")
    if a.is_multicast or a.is_loopback or a.is_unspecified:
        raise Bad(f"{what}: 쓸 수 없는 주소입니다 ({a})")
    return str(a)


def _ips(v, what: str) -> list[str]:
    v = v if isinstance(v, list) else re.split(r"[\s,]+", str(v or ""))
    return list(dict.fromkeys(_ip(x, what) for x in v if str(x).strip()))[:8]


def _nets(v) -> list[str]:
    v = v if isinstance(v, list) else re.split(r"[\s,]+", str(v or ""))
    out = []
    for x in v:
        if str(x).strip():
            try:
                out.append(str(ipaddress.IPv4Network(str(x).strip(), strict=False)))
            except ValueError:
                raise Bad(f"관리 대역: {str(x)[:40]} 를 확인하세요 (예: 10.0.0.0/24)")
    return list(dict.fromkeys(out))[:20]


def _vid(v, what: str = "VLAN") -> int:
    try:
        n = int(str(v).strip())
    except (TypeError, ValueError):
        raise Bad(f"{what}: VLAN 번호를 확인하세요 ({str(v)[:20]})")
    if not 1 <= n <= 4094 or 1002 <= n <= 1005:
        raise Bad(f"{what}: VLAN {n} 은 쓸 수 없습니다 (1~4094, 1002~1005 제외)")
    return n


def _text(v, what: str, n: int = 200) -> str:
    s = str(v or "").strip()[:n]
    if not TXT.match(s) or re.search(r"[\"#^`?]", s):
        raise Bad(f"{what}: 영문 · 숫자 · 기본 기호만 쓸 수 있습니다 (따옴표 · # · ^ · ? 제외)")
    return s


def _vlist(s, what: str) -> list[int]:
    """'10,20,30-32' → [10, 20, 30, 31, 32]"""
    out: list[int] = []
    for p in re.split(r"[\s,]+", str(s or "").strip()):
        if not p:
            continue
        a, _, b = p.partition("-")
        x, y = _vid(a, what), _vid(b, what) if b else _vid(a, what)
        if y < x or y - x > 500:
            raise Bad(f"{what}: VLAN 범위를 확인하세요 ({p})")
        out += range(x, y + 1)
    return sorted(set(out))


def vtext(v: list[int], sep: str = ",", rng: str = "-") -> str:
    out, i = [], 0
    while i < len(v):
        j = i
        while j + 1 < len(v) and v[j + 1] == v[j] + 1:
            j += 1
        out.append(str(v[i]) if i == j else f"{v[i]}{rng}{v[j]}" if j - i > 1 or rng != "-" else f"{v[i]},{v[j]}")
        i = j + 1
    return sep.join(out)


def allowed(v: list[int]) -> list[str]:
    """트렁크 허용 VLAN 줄. Cisco 는 한 줄이 254자를 넘으면 잘리므로 나눠서 add 로 이어 붙임"""
    out, cur = [], ""
    for p in vtext(v).split(","):
        if cur and len(cur) + len(p) > 160:
            out.append(cur)
            cur = ""
        cur += ("," if cur else "") + p
    out.append(cur)
    return [f" switchport trunk allowed vlan {'add ' if i else ''}{x}" for i, x in enumerate(out)]


FULL = {"gi": "GigabitEthernet", "ge": "GigabitEthernet", "te": "TenGigabitEthernet", "fa": "FastEthernet", "tw": "TwoGigabitEthernet", "twe": "TwentyFiveGigE", "fo": "FortyGigabitEthernet", "hu": "HundredGigE",
        "et": "Ethernet", "eth": "Ethernet", "xge": "XGigabitEthernet", "e": "Ethernet"}


def ports(s: str, o: str, what: str) -> list[tuple[str, int, int]]:
    """'Gi1/0/1-24, Te1/1/1' → [(이름 앞부분, 처음, 끝)]"""
    out = []
    for p in str(s or "").split(","):
        p = " ".join(p.split())
        if not p:
            continue
        m = PORT.match(p) if len(p) <= 80 else None
        if not m:
            raise Bad(f"{what}: 포트 이름을 확인하세요 ({p[:40]})")
        pre, path, a, path2, b = m[1] or "", m[2], int(m[3]), m[4], int(m[5]) if m[5] else int(m[3])
        if path2 and path2 != path or b < a or b - a > 95:
            raise Bad(f"{what}: 포트 범위를 확인하세요 ({p[:40]})")
        if o == "junos":
            pre = (pre.rstrip("-") or "ge").lower() + "-"
        elif o == "aoscx":
            pre = ""
        else:
            pre = pre.rstrip("-")
            pre = FULL.get(pre.lower(), pre) or {"nxos": "Ethernet", "eos": "Ethernet"}.get(o, "GigabitEthernet")
        if o == "vrp" and pre == "GigabitEthernet" and path.count("/") < 2 or o in ("aoscx", "junos") and path.count("/") != 2:
            raise Bad(f"{what}: 이 장비의 포트 이름 모양이 아닙니다 (예: {OS[o][2]})")
        out.append((pre + path, a, b))
    return out


def pset(ps) -> set:
    return {f"{p}{i}" for p, a, b in ps for i in range(a, b + 1)}


def std_clean(b: dict) -> dict:
    s = dict(STD)
    s["domain"] = str(b.get("domain") or "").strip().lower()[:100]
    if s["domain"] and not re.fullmatch(r"[a-z0-9]([a-z0-9.\-]*[a-z0-9])?", s["domain"]):
        raise Bad("도메인 이름을 확인하세요")
    for k, w in (("ntp", "NTP 서버"), ("syslog", "로그 서버"), ("dns", "DNS 서버")):
        s[k] = _ips(b.get(k), w)
    s["mgmt_nets"] = _nets(b.get("mgmt_nets"))
    s["user"] = str(b.get("user") or STD["user"]).strip()
    s["snmp_user"] = str(b.get("snmp_user") or STD["snmp_user"]).strip()
    if not WORD.match(s["user"]) or not WORD.match(s["snmp_user"]):
        raise Bad("계정 이름은 영문 · 숫자 · _ . - 로 32자까지입니다")
    s["snmp"] = b.get("snmp") if b.get("snmp") in ("none", "v3", "v2c") else "none"
    s["location"], s["contact"] = _text(b.get("location"), "설치 위치", 80), _text(b.get("contact"), "담당 연락처", 80)
    s["banner"] = _text(b.get("banner") if b.get("banner") is not None else STD["banner"], "로그인 안내 문구")
    s["mgmt_vlan"] = _vid(b.get("mgmt_vlan") or STD["mgmt_vlan"], "관리 VLAN")
    s["gw"] = _ip(b["gw"], "게이트웨이") if b.get("gw") else ""
    s["prefix"] = A.num(b.get("prefix"), 8, 30, 24, "프리픽스 길이")
    s["idle"] = A.num(b.get("idle"), 1, 60, 10, "자동 로그아웃")
    vl, seen = [], set()
    for v in (b.get("vlans") or []) if isinstance(b.get("vlans"), list) else []:
        if not isinstance(v, dict) or not str(v.get("id") or "").strip():
            continue
        i, nm = _vid(v["id"]), str(v.get("name") or "").strip().replace(" ", "_")
        if nm and not re.fullmatch(r"[A-Za-z0-9_\-]{1,32}", nm):
            raise Bad(f"VLAN {i} 이름은 영문 · 숫자 · _ - 만 쓸 수 있습니다")
        if i in seen:
            raise Bad(f"VLAN {i} 이 두 번 있습니다")
        seen.add(i)
        vl.append({"id": i, "name": nm or f"VLAN{i:04d}"})
    s["vlans"] = sorted(vl, key=lambda x: x["id"])[:200]
    return s


def _pw(v, what: str, lo: int = 10) -> str:
    s = str(v or "")
    if len(s) < lo or len(s) > 64:
        raise Bad(f"{what}: {lo}자 이상 64자 이하로 넣으세요")
    if not re.fullmatch(r"[!-~]+", s) or re.search(r"[\"'?\\`#;|]", s):
        raise Bad(f"{what}: 장비 콘솔에서 다른 뜻으로 읽히는 글자(? \" ' \\ ` # ; | 빈칸)는 쓸 수 없습니다")
    if len(s) >= 8 and sum(bool(re.search(p, s)) for p in ("[a-z]", "[A-Z]", "[0-9]", "[^A-Za-z0-9]")) < 3:
        raise Bad(f"{what}: 대문자 · 소문자 · 숫자 · 기호 중 세 가지를 섞으세요")
    return s


def dev_clean(b: dict, s: dict) -> dict:
    o = b.get("os")
    if o not in OS:
        raise Bad("장비 종류를 고르세요")
    d = {"os": o, "name": str(b.get("name") or "").strip()}
    if not NAME.match(d["name"]):
        raise Bad("장비 이름은 영문으로 시작하고 영문 · 숫자 · - 만 쓸 수 있습니다")
    d["ip"] = _ip(b.get("ip"), "관리 IP")
    d["prefix"] = A.num(b.get("prefix") or s["prefix"], 8, 30, 24, "프리픽스 길이")
    d["gw"] = _ip(b.get("gw") or s["gw"], "게이트웨이")
    net = ipaddress.IPv4Network(f"{d['ip']}/{d['prefix']}", strict=False)
    if d["ip"] in (str(net.network_address), str(net.broadcast_address)):
        raise Bad(f"관리 IP: {d['ip']}/{d['prefix']} 는 네트워크 주소나 브로드캐스트 주소입니다")
    if ipaddress.IPv4Address(d["gw"]) not in net:
        raise Bad(f"게이트웨이 {d['gw']} 가 관리 대역 {net} 안에 없습니다")
    d["l3"] = b.get("l3") is True and o != "ios-rt"
    if d["gw"] == d["ip"] and not d["l3"]:
        raise Bad("관리 IP 와 게이트웨이가 같습니다")
    d["mask"], d["wild"] = str(net.netmask), str(net.hostmask)
    d["old"] = b.get("old") is True                    # ISL 도 되는 구형 스위치: 트렁크 방식을 먼저 정해야 함
    d["mport"] = str(b.get("mport") or "").strip()     # 라우터: 관리 IP 를 넣을 포트
    vids = {v["id"] for v in s["vlans"]} | {s["mgmt_vlan"]}
    d["up"], d["ac"], d["svi"], used = [], [], [], {}

    def take(ps, w):
        for p in pset(ps):
            if p in used:
                raise Bad(f"포트 {p} 가 {used[p]}와 {w}에 함께 들어 있습니다")
            used[p] = w
    lst = lambda k: [x for x in (b.get(k) if isinstance(b.get(k), list) else []) if isinstance(x, dict) and str(x.get("ports") or x.get("vlan") or "").strip()][:40]          # noqa: E731
    if o == "ios-rt":
        d["mport"] = d["mport"] or "GigabitEthernet0/0/0"
        ports(d["mport"], o, "관리 포트")
    for i, x in enumerate(lst("up") if o != "ios-rt" else [], 1):
        ps, w = ports(x.get("ports"), o, f"업링크 {i}"), f"업링크 {i}"
        take(ps, w)
        lag = A.num(x.get("lag"), 0, 128, 0, "묶음 번호")
        al = _vlist(x.get("vlans"), w) or sorted(vids)
        miss = [v for v in al if v not in vids and v != 1]
        if miss:
            raise Bad(f"{w}: VLAN {vtext(miss)} 이 VLAN 목록에 없습니다")
        d["up"].append({"ports": ps, "desc": _text(x.get("desc"), w, 60) or "UPLINK", "lag": lag, "vlans": al})
    lags = [u["lag"] for u in d["up"] if u["lag"]]
    if len(lags) != len(set(lags)):
        raise Bad("업링크 두 줄이 같은 묶음 번호를 씁니다. 한 줄에 포트를 모두 넣으세요")
    for i, x in enumerate(lst("ac") if o != "ios-rt" else [], 1):
        ps, w = ports(x.get("ports"), o, f"단말 포트 {i}"), f"단말 포트 {i}"
        take(ps, w)
        v, vo = _vid(x.get("vlan"), w), _vid(x["voice"], w) if str(x.get("voice") or "").strip() else 0
        for q in (v, vo):
            if q and q not in vids:
                raise Bad(f"{w}: VLAN {q} 이 VLAN 목록에 없습니다")
        d["ac"].append({"ports": ps, "vlan": v, "voice": vo, "desc": _text(x.get("desc"), w, 60)})
    d["off"] = ports(b.get("off"), o, "안 쓰는 포트") if o != "ios-rt" and b.get("off") else []
    take(d["off"], "안 쓰는 포트")
    for x in lst("svi") if d["l3"] else []:
        v = _vid(x.get("vlan"), "게이트웨이 VLAN")
        if v not in vids or v == s["mgmt_vlan"]:
            raise Bad(f"VLAN {v}: VLAN 목록에 있어야 하고, 관리 VLAN 은 따로 적지 않습니다")
        try:
            n = ipaddress.IPv4Interface(str(x.get("ip") or "").strip())
        except ValueError:
            raise Bad(f"VLAN {v} 주소를 확인하세요 (예: 10.10.10.2/24)")
        if n.network.prefixlen > 30 or n.ip in (n.network.network_address, n.network.broadcast_address):
            raise Bad(f"VLAN {v}: {n} 는 장비 주소로 쓸 수 없습니다")
        vip = _ip(x["vip"], f"VLAN {v} 가상 IP") if str(x.get("vip") or "").strip() else ""
        if vip and (ipaddress.IPv4Address(vip) not in n.network or vip == str(n.ip)):
            raise Bad(f"VLAN {v}: 가상 IP 는 같은 대역의 다른 주소여야 합니다")
        d["svi"].append({"vlan": v, "ip": str(n.ip), "prefix": n.network.prefixlen, "mask": str(n.network.netmask), "vip": vip, "pri": A.num(x.get("pri"), 1, 254, 100, "우선순위"), "net": str(n.network)})
    ns = [ipaddress.IPv4Network(x["net"]) for x in d["svi"]] + [net]
    for i, a in enumerate(ns):
        for z in ns[i + 1:]:
            if a.overlaps(z):
                raise Bad(f"대역 {a} 와 {z} 가 겹칩니다")
    d["pw"], d["en"] = _pw(b.get("pw"), "계정 비밀번호"), _pw(b.get("en") or b.get("pw"), "enable 비밀번호")
    if s["snmp"] == "v3":
        d["sa"], d["sp"] = _pw(b.get("sa"), "SNMP 인증 키", 8), _pw(b.get("sp"), "SNMP 암호 키", 8)
    elif s["snmp"] == "v2c":
        d["sc"] = _pw(b.get("sc"), "SNMP 커뮤니티", 8)
        if d["sc"].lower() in ("public", "private"):
            raise Bad("SNMP 커뮤니티로 public · private 는 쓸 수 없습니다")
    return d


# ================================================================ 설정 만들기. 묶음마다 (제목, 줄 목록)
def _rng_ios(p):
    return f"{p[0]}{p[1]}" if p[1] == p[2] else f"range {p[0]}{p[1]} - {p[2]}"


def _wild(n: str) -> str:
    x = ipaddress.IPv4Network(n)
    return f"host {x.network_address}" if x.prefixlen == 32 else f"{x.network_address} {x.hostmask}"


def r_ios(s: dict, d: dict) -> list[tuple[str, list[str]]]:
    rt, acl = d["os"] == "ios-rt", bool(s["mgmt_nets"])
    mif = ports(d["mport"], "ios-rt", "")[0] if rt else None
    src = f"{mif[0]}{mif[1]}" if rt else f"Vlan{s['mgmt_vlan']}"
    ac = " MGMT-ACCESS" if acl else ""
    out = [("기본", [f"hostname {d['name']}", "no ip domain-lookup", *([f"ip domain-name {s['domain'] or 'local.lan'}"]), *(f"ip name-server {x}" for x in s["dns"]), "service timestamps debug datetime msec localtime show-timezone",
                   "service timestamps log datetime msec localtime show-timezone", "service password-encryption", "clock timezone KST 9 0", "no ip source-route", "no ip http server", "no ip http secure-server"])]
    out.append(("계정", [f"enable secret {d['en']}", f"username {s['user']} privilege 15 secret {d['pw']}", "aaa new-model", "aaa authentication login default local", "aaa authorization exec default local"]))
    if not rt:
        out.append(("VLAN · STP", ["vtp mode transparent", "spanning-tree mode rapid-pvst", *(x for v in _vl(s) for x in (f"vlan {v['id']}", f" name {v['name']}", "exit"))]))
        out.append(("관리 IP", [f"interface Vlan{s['mgmt_vlan']}", " description MGMT", f" ip address {d['ip']} {d['mask']}", " no shutdown", "exit",
                              *(["ip routing"] + ([f"ip route 0.0.0.0 0.0.0.0 {d['gw']}"] if d["gw"] != d["ip"] else []) if d["l3"] else [f"ip default-gateway {d['gw']}"])]))
        L = []
        for u in d["up"]:
            tr = ([" switchport trunk encapsulation dot1q"] if d["old"] else []) + [" switchport mode trunk", *allowed(u["vlans"])]
            for p in u["ports"]:
                L += [f"interface {_rng_ios(p)}", f" description {u['desc']}", *tr, *([f" channel-group {u['lag']} mode active"] if u["lag"] else []), " no shutdown", "exit"]
            if u["lag"]:
                L += [f"interface Port-channel{u['lag']}", f" description {u['desc']}", *tr, " no shutdown", "exit"]
        out.append(("업링크", L))
        L = []
        for x in d["ac"]:
            for p in x["ports"]:
                L += [f"interface {_rng_ios(p)}", *([f" description {x['desc']}"] if x["desc"] else []), " switchport mode access", f" switchport access vlan {x['vlan']}", *([f" switchport voice vlan {x['voice']}"] if x["voice"] else []),
                      " spanning-tree portfast", " spanning-tree bpduguard enable", " no shutdown", "exit"]
        out.append(("단말 포트", L))
        out.append(("안 쓰는 포트", [x for p in d["off"] for x in (f"interface {_rng_ios(p)}", " description UNUSED", " switchport mode access", " shutdown", "exit")]))
        out.append(("VLAN 게이트웨이", [y for x in d["svi"] for y in (f"interface Vlan{x['vlan']}", f" ip address {x['ip']} {x['mask']}", " no ip redirects", " no ip proxy-arp",
                                  *([f" standby version 2", f" standby {x['vlan']} ip {x['vip']}", f" standby {x['vlan']} priority {x['pri']}", f" standby {x['vlan']} preempt"] if x["vip"] else []), " no shutdown", "exit")]))
    else:
        out.append(("관리 IP", [f"interface {src}", " description MGMT", f" ip address {d['ip']} {d['mask']}", " no shutdown", "exit", f"ip route 0.0.0.0 0.0.0.0 {d['gw']}"]))
    out.append(("로그 · 시간", ["logging buffered 64000 informational", "logging trap informational", *(f"logging host {x}" for x in s["syslog"]), *([f"logging source-interface {src}"] if s["syslog"] else []),
                            *(f"ntp server {x}" for x in s["ntp"]), *([f"ntp source {src}"] if s["ntp"] else []), "lldp run"]))
    if acl:
        out.append(("관리 접속 제한", ["ip access-list standard MGMT-ACCESS", *(f" permit {_wild(n)}" for n in s["mgmt_nets"]), " deny any log", "exit"]))
    sn = [f"snmp-server location {s['location']}"] * bool(s["location"]) + [f"snmp-server contact {s['contact']}"] * bool(s["contact"])
    if s["snmp"] == "v3":
        sn = [f"snmp-server group FO-RO v3 priv{' access' + ac if acl else ''}", f"snmp-server user {s['snmp_user']} FO-RO v3 auth sha {d['sa']} priv aes 128 {d['sp']}"] + sn
    elif s["snmp"] == "v2c":
        sn = [f"snmp-server community {d['sc']} RO{ac}"] + sn
    out.append(("SNMP", sn if s["snmp"] != "none" else []))
    out.append(("접속 설정", ["ip ssh version 2", "ip ssh time-out 60", "ip ssh authentication-retries 3", "line con 0", " logging synchronous", f" exec-timeout {s['idle']} 0", "exit", f"line vty 0 {4 if rt else 15}",
                          *([" access-class MGMT-ACCESS in"] if acl else []), " transport input ssh", f" exec-timeout {s['idle']} 0", "exit", *([f"banner login #{s['banner']}#"] if s["banner"] else [])]))
    out.append(("SSH 키 (몇 초 걸림)", ["crypto key generate rsa modulus 2048"]))
    return out


def vrid(x: dict) -> int:
    """VRRP 그룹 번호는 1~255 만 됨"""
    return x["vlan"] % 255 or 255


def _vl(s: dict) -> list[dict]:
    m = s["mgmt_vlan"]
    return [v for v in s["vlans"] + ([] if any(x["id"] == m for x in s["vlans"]) else [{"id": m, "name": "MGMT"}]) if v["id"] != 1]


def _rng(p, sep=""):
    return f"{p[0]}{p[1]}" if p[1] == p[2] else f"{p[0]}{p[1]}-{sep}{p[2]}"


def r_nxos(s, d):
    acl = bool(s["mgmt_nets"])
    out = [("기본", [f"hostname {d['name']}", *([f"ip domain-name {s['domain']}"] if s["domain"] else []), *(f"ip name-server {x} use-vrf management" for x in s["dns"]), "feature lldp", *(["feature lacp"] if any(u["lag"] for u in d["up"]) else []),
                   *(["feature interface-vlan"] if d["svi"] else []), *(["feature hsrp"] if any(x["vip"] for x in d["svi"]) else []), "no feature telnet", "clock timezone KST 9 0"]),
           ("계정", [f"username {s['user']} password {d['pw']} role network-admin", "password strength-check"]),
           ("관리 IP (mgmt0)", ["vrf context management", f" ip route 0.0.0.0/0 {d['gw']}", "exit", "interface mgmt0", " vrf member management", f" ip address {d['ip']}/{d['prefix']}", " no shutdown", "exit"]),
           ("VLAN · STP", ["spanning-tree mode rapid-pvst", *(x for v in _vl(s) for x in (f"vlan {v['id']}", f" name {v['name']}", "exit"))])]
    L = []
    for u in d["up"]:
        tr = [" switchport", " switchport mode trunk", *allowed(u["vlans"])]
        for p in u["ports"]:
            L += [f"interface {_rng(p)}", f" description {u['desc']}", *tr, *([f" channel-group {u['lag']} mode active"] if u["lag"] else []), " no shutdown", "exit"]
        if u["lag"]:
            L += [f"interface port-channel{u['lag']}", f" description {u['desc']}", *tr, " no shutdown", "exit"]
    out.append(("업링크", L))
    out.append(("단말 포트", [y for x in d["ac"] for p in x["ports"] for y in (f"interface {_rng(p)}", *([f" description {x['desc']}"] if x["desc"] else []), " switchport", " switchport mode access", f" switchport access vlan {x['vlan']}",
                          " spanning-tree port type edge", " spanning-tree bpduguard enable", " no shutdown", "exit")]))
    out.append(("안 쓰는 포트", [x for p in d["off"] for x in (f"interface {_rng(p)}", " description UNUSED", " shutdown", "exit")]))
    out.append(("VLAN 게이트웨이", [y for x in d["svi"] for y in (f"interface Vlan{x['vlan']}", " no ip redirects", f" ip address {x['ip']}/{x['prefix']}",
                              *([" hsrp version 2", f" hsrp {x['vlan']}", "  preempt", f"  priority {x['pri']}", f"  ip {x['vip']}", " exit"] if x["vip"] else []), " no shutdown", "exit")]))
    out.append(("로그 · 시간", [*(f"logging server {x} 6 use-vrf management" for x in s["syslog"]), "logging timestamp milliseconds", *(f"ntp server {x} use-vrf management" for x in s["ntp"])]))
    if acl:
        out.append(("관리 접속 제한", ["ip access-list MGMT-ACCESS", *(f" {10 * i} permit ip {n} any" for i, n in enumerate(s["mgmt_nets"], 1)), "exit"]))
    sn = {"v3": [f"snmp-server user {s['snmp_user']} network-operator auth sha {d.get('sa')} priv aes-128 {d.get('sp')}"], "v2c": [f"snmp-server community {d.get('sc')} group network-operator"] +
          ([f"snmp-server community {d.get('sc')} use-ipv4acl MGMT-ACCESS"] if acl else [])}.get(s["snmp"], [])
    out.append(("SNMP", sn))
    out.append(("접속 설정", ["line console", f" exec-timeout {s['idle']}", "exit", "line vty", f" exec-timeout {s['idle']}", *([" access-class MGMT-ACCESS in"] if acl else []), "exit", *([f"banner motd #{s['banner']}#"] if s["banner"] else [])]))
    return out


def r_eos(s, d):
    acl = bool(s["mgmt_nets"])
    out = [("기본", [f"hostname {d['name']}", *([f"ip domain-name {s['domain']}"] if s["domain"] else []), *(f"ip name-server {x}" for x in s["dns"]), "clock timezone Asia/Seoul"]),
           ("계정", [f"username {s['user']} privilege 15 role network-admin secret {d['pw']}", f"enable secret {d['en']}", "aaa authorization exec default local"]),
           ("VLAN · STP", ["spanning-tree mode rapid-pvst", *(x for v in _vl(s) for x in (f"vlan {v['id']}", f" name {v['name']}", "exit"))]),
           ("관리 IP", [f"interface Vlan{s['mgmt_vlan']}", " description MGMT", f" ip address {d['ip']}/{d['prefix']}", " no shutdown", "exit", *([f"ip route 0.0.0.0/0 {d['gw']}"] if d["gw"] != d["ip"] else []), *(["ip routing"] if d["l3"] else [])])]
    L = []
    for u in d["up"]:
        tr = [" switchport mode trunk", *allowed(u["vlans"])]
        for p in u["ports"]:
            L += [f"interface {_rng(p)}", f" description {u['desc']}", *([f" channel-group {u['lag']} mode active"] if u["lag"] else tr), " no shutdown", "exit"]
        if u["lag"]:
            L += [f"interface Port-Channel{u['lag']}", f" description {u['desc']}", *tr, "exit"]
    out.append(("업링크", L))
    out.append(("단말 포트", [y for x in d["ac"] for p in x["ports"] for y in (f"interface {_rng(p)}", *([f" description {x['desc']}"] if x["desc"] else []), " switchport mode access", f" switchport access vlan {x['vlan']}",
                          " spanning-tree portfast", " spanning-tree bpduguard enable", " no shutdown", "exit")]))
    out.append(("안 쓰는 포트", [x for p in d["off"] for x in (f"interface {_rng(p)}", " description UNUSED", " shutdown", "exit")]))
    out.append(("VLAN 게이트웨이", [y for x in d["svi"] for y in (f"interface Vlan{x['vlan']}", f" ip address {x['ip']}/{x['prefix']}",
                              *([f" vrrp {vrid(x)} priority-level {x['pri']}", f" vrrp {vrid(x)} ipv4 {x['vip']}"] if x["vip"] else []), " no shutdown", "exit")]))
    out.append(("로그 · 시간", [*(f"logging host {x}" for x in s["syslog"]), *([f"logging source-interface Vlan{s['mgmt_vlan']}"] if s["syslog"] else []), *(f"ntp server {x}" for x in s["ntp"])]))
    if acl:
        out.append(("관리 접속 제한", ["ip access-list standard MGMT-ACCESS", *(f" permit {n}" for n in s["mgmt_nets"]), "exit"]))
    sn = {"v3": ["snmp-server group FO-RO v3 priv", f"snmp-server user {s['snmp_user']} FO-RO v3 auth sha {d.get('sa')} priv aes {d.get('sp')}"], "v2c": [f"snmp-server community {d.get('sc')} ro{' MGMT-ACCESS' if acl else ''}"]}.get(s["snmp"], [])
    out.append(("SNMP", sn))
    out.append(("접속 설정", ["management ssh", f" idle-timeout {s['idle']}", *([" ip access-group MGMT-ACCESS in"] if acl else []), " no shutdown", "exit", "management console", f" idle-timeout {s['idle']}", "exit",
                          *(["banner login", s["banner"], "EOF"] if s["banner"] else [])]))
    return out


def r_aoscx(s, d):
    rg = lambda p: _rng(p, p[0])                       # noqa: E731
    out = [("기본", [f"hostname {d['name']}", *([f"ip dns domain-name {s['domain']}"] if s["domain"] else []), *(f"ip dns server-address {x}" for x in s["dns"]), "clock timezone asia/seoul"]),
           ("계정", [f"user {s['user']} group administrators password plaintext {d['pw']}"]),
           ("VLAN · STP", ["spanning-tree", *(x for v in _vl(s) for x in (f"vlan {v['id']}", f" name {v['name']}", "exit"))]),
           ("관리 IP", [f"interface vlan {s['mgmt_vlan']}", " description MGMT", f" ip address {d['ip']}/{d['prefix']}", " no shutdown", "exit", *([f"ip route 0.0.0.0/0 {d['gw']}"] if d["gw"] != d["ip"] else [])])]
    L = []
    for u in d["up"]:
        tr = [" no routing", " vlan trunk native 1", f" vlan trunk allowed {vtext(u['vlans'])}"]
        if u["lag"]:
            L += [f"interface lag {u['lag']}", f" description {u['desc']}", " no shutdown", *tr, " lacp mode active", "exit"]
        for p in u["ports"]:
            L += [f"interface {rg(p)}", f" description {u['desc']}", " no shutdown", *([f" lag {u['lag']}"] if u["lag"] else tr), "exit"]
    out.append(("업링크", L))
    out.append(("단말 포트", [y for x in d["ac"] for p in x["ports"] for y in (f"interface {rg(p)}", *([f" description {x['desc']}"] if x["desc"] else []), " no shutdown", " no routing", f" vlan access {x['vlan']}",
                          " spanning-tree port-type admin-edge", " spanning-tree bpdu-guard", "exit")]))
    out.append(("안 쓰는 포트", [x for p in d["off"] for x in (f"interface {rg(p)}", " description UNUSED", " shutdown", "exit")]))
    out.append(("VLAN 게이트웨이", [y for x in d["svi"] for y in (f"interface vlan {x['vlan']}", f" ip address {x['ip']}/{x['prefix']}",
                              *([f" vrrp {vrid(x)} address-family ipv4", f"  address {x['vip']} primary", f"  priority {x['pri']}", "  no shutdown", " exit"] if x["vip"] else []), " no shutdown", "exit")] + (["router vrrp enable"] if any(x["vip"] for x in d["svi"]) else [])))
    out.append(("로그 · 시간", [*(f"logging {x} severity info" for x in s["syslog"]), *(f"ntp server {x} iburst" for x in s["ntp"]), *(["ntp vrf default", "ntp enable"] if s["ntp"] else [])]))
    sn = {"v3": ["snmp-server vrf default", f"snmpv3 user {s['snmp_user']} auth sha auth-pass plaintext {d.get('sa')} priv aes priv-pass plaintext {d.get('sp')}"], "v2c": ["snmp-server vrf default", f"snmp-server community {d.get('sc')}"]}.get(s["snmp"], [])
    out.append(("SNMP", sn))
    out.append(("접속 설정", ["ssh server vrf default", "cli-session", f" timeout {s['idle']}", "exit", *([f"banner motd #{s['banner']}#"] if s["banner"] else [])]))
    return out


def r_junos(s, d):
    nm = {v["id"]: v["name"] for v in _vl(s)}
    ex = lambda ps: [f"{p}{i}" for p, a, b in ps for i in range(a, b + 1)]                           # noqa: E731
    out = [("기본", [f"set system host-name {d['name']}", *([f"set system domain-name {s['domain']}"] if s["domain"] else []), *(f"set system name-server {x}" for x in s["dns"]), "set system time-zone Asia/Seoul"]),
           ("계정", [f"set system root-authentication plain-text-password-value \"{d['en']}\"", f"set system login user {s['user']} class super-user authentication plain-text-password-value \"{d['pw']}\""]),
           ("VLAN · STP", [*(f"set vlans {v['name']} vlan-id {v['id']}" for v in _vl(s)), "set protocols rstp bpdu-block-on-edge"]),
           ("관리 IP", [f"set interfaces irb unit {s['mgmt_vlan']} family inet address {d['ip']}/{d['prefix']}", f"set vlans {nm.get(s['mgmt_vlan'], 'default')} l3-interface irb.{s['mgmt_vlan']}",
                      *([f"set routing-options static route 0.0.0.0/0 next-hop {d['gw']}"] if d["gw"] != d["ip"] else [])])]
    L = []
    lags = [u["lag"] for u in d["up"] if u["lag"]]
    if lags:
        L.append(f"set chassis aggregated-devices ethernet device-count {max(lags) + 1}")
    for u in d["up"]:
        mem = " ".join(nm.get(v, "default") for v in u["vlans"])
        for p in ex(u["ports"]):
            L.append(f"set interfaces {p} description \"{u['desc']}\"")
            if u["lag"]:
                L += [f"delete interfaces {p} unit 0", f"set interfaces {p} ether-options 802.3ad ae{u['lag']}"]
        for p in [f"ae{u['lag']}"] if u["lag"] else ex(u["ports"]):
            L += ([f"set interfaces {p} aggregated-ether-options lacp active"] if u["lag"] else []) + [f"set interfaces {p} unit 0 family ethernet-switching interface-mode trunk",
                                                                                                    f"set interfaces {p} unit 0 family ethernet-switching vlan members [ {mem} ]", f"set protocols rstp interface {p}"]
    out.append(("업링크", L))
    out.append(("단말 포트", [y for x in d["ac"] for p in ex(x["ports"]) for y in (*([f"set interfaces {p} description \"{x['desc']}\""] if x["desc"] else []), f"set interfaces {p} unit 0 family ethernet-switching interface-mode access",
                          f"set interfaces {p} unit 0 family ethernet-switching vlan members {nm.get(x['vlan'], 'default')}", f"set protocols rstp interface {p} edge")]))
    out.append(("안 쓰는 포트", [f"set interfaces {p} disable" for p in ex(d["off"])]))
    out.append(("VLAN 게이트웨이", [y for x in d["svi"] for y in (f"set interfaces irb unit {x['vlan']} family inet address {x['ip']}/{x['prefix']}" + (f" vrrp-group {vrid(x)} virtual-address {x['vip']}" if x["vip"] else ""),
                              *([f"set interfaces irb unit {x['vlan']} family inet address {x['ip']}/{x['prefix']} vrrp-group {vrid(x)} priority {x['pri']}"] if x["vip"] else []), f"set vlans {nm[x['vlan']]} l3-interface irb.{x['vlan']}")]))
    out.append(("로그 · 시간", [*(f"set system syslog host {x} any notice" for x in s["syslog"]), *(f"set system ntp server {x}" for x in s["ntp"]), "set protocols lldp interface all"]))
    u = s["snmp_user"]
    sn = {"v3": [f"set snmp v3 usm local-engine user {u} authentication-sha authentication-password {d.get('sa')}", f"set snmp v3 usm local-engine user {u} privacy-aes128 privacy-password {d.get('sp')}",
                 f"set snmp v3 vacm security-to-group security-model usm security-name {u} group FO-RO", "set snmp v3 vacm access group FO-RO default-context-prefix security-model usm security-level privacy read-view ALL",
                 "set snmp view ALL oid .1 include"],
          "v2c": [f"set snmp community {d.get('sc')} authorization read-only", *(f"set snmp community {d.get('sc')} clients {n}" for n in s["mgmt_nets"])]}.get(s["snmp"], [])
    out.append(("SNMP", sn))
    out.append(("접속 설정", ["set system services ssh root-login deny", "set system services ssh protocol-version v2", "delete system services telnet", *([f"set system login message \"{s['banner']}\""] if s["banner"] else [])]))
    return out


def r_vrp(s, d):
    def rg(p):
        return [f"interface {p[0]}{p[1]}"] if p[1] == p[2] else [f"port-group group-member {p[0]}{p[1]} to {p[0]}{p[2]}"]
    acl, ids = bool(s["mgmt_nets"]), [v["id"] for v in _vl(s)]
    out = [("기본", [f"sysname {d['name']}", "undo telnet server enable", "stp mode rstp", "stp enable", "lldp enable"]),
           ("계정", ["aaa", f" local-user {s['user']} password irreversible-cipher {d['pw']}", f" local-user {s['user']} privilege level 15", f" local-user {s['user']} service-type terminal ssh", "quit"]),
           ("VLAN", [f"vlan batch {vtext(ids, ' ', ' to ')}", *(x for v in _vl(s) for x in (f"vlan {v['id']}", f" description {v['name']}", "quit"))]),
           ("관리 IP", [f"interface Vlanif{s['mgmt_vlan']}", " description MGMT", f" ip address {d['ip']} {d['mask']}", "quit", *([f"ip route-static 0.0.0.0 0.0.0.0 {d['gw']}"] if d["gw"] != d["ip"] else [])])]
    L = []
    for u in d["up"]:
        tr = [" port link-type trunk", " undo port trunk allow-pass vlan 1", f" port trunk allow-pass vlan {vtext([v for v in u['vlans'] if v != 1], ' ', ' to ')}"]
        if u["lag"]:
            L += [f"interface Eth-Trunk{u['lag']}", f" description {u['desc']}", *tr, " mode lacp", *(f" trunkport {re.sub(r'(?<=[A-Za-z])(?=[0-9])', ' ', p[0], count=1)}{p[1]}" +
                                                                                                   (f" to {re.sub(r'^[A-Za-z-]+', '', p[0])}{p[2]}" if p[2] != p[1] else "") for p in u["ports"]), "quit"]
        else:
            for p in u["ports"]:
                L += [*rg(p), f" description {u['desc']}", *tr, "quit"]
    out.append(("업링크", L))
    out.append(("단말 포트", [y for x in d["ac"] for p in x["ports"] for y in (*rg(p), *([f" description {x['desc']}"] if x["desc"] else []), " port link-type access", f" port default vlan {x['vlan']}", " stp edged-port enable", "quit")] +
                (["stp bpdu-protection"] if d["ac"] else [])))
    out.append(("안 쓰는 포트", [x for p in d["off"] for x in (*rg(p), " description UNUSED", " shutdown", "quit")]))
    out.append(("VLAN 게이트웨이", [y for x in d["svi"] for y in (f"interface Vlanif{x['vlan']}", f" ip address {x['ip']} {x['mask']}",
                              *([f" vrrp vrid {vrid(x)} virtual-ip {x['vip']}", f" vrrp vrid {vrid(x)} priority {x['pri']}"] if x["vip"] else []), "quit")]))
    out.append(("로그 · 시간", ["info-center enable", *(f"info-center loghost {x}" for x in s["syslog"]), *(f"ntp-service unicast-server {x}" for x in s["ntp"])]))
    if acl:
        out.append(("관리 접속 제한", ["acl 2000", *(f" rule permit source {ipaddress.IPv4Network(n).network_address} {ipaddress.IPv4Network(n).hostmask}" for n in s["mgmt_nets"]), "quit"]))
    out.append(("SNMP", {"v2c": ["snmp-agent sys-info version v2c", f"snmp-agent community read cipher {d.get('sc')}{' acl 2000' if acl else ''}"], "v3": ["snmp-agent sys-info version v3", "snmp-agent group v3 FO-RO privacy",
                          f"snmp-agent usm-user v3 {s['snmp_user']} group FO-RO"]}.get(s["snmp"], [])))
    out.append(("접속 설정", ["stelnet server enable", f"ssh user {s['user']} authentication-type password", f"ssh user {s['user']} service-type stelnet", "user-interface con 0", " authentication-mode aaa", f" idle-timeout {s['idle']} 0", "quit",
                          "user-interface vty 0 4", " authentication-mode aaa", " protocol inbound ssh", *([" acl 2000 inbound"] if acl else []), f" idle-timeout {s['idle']} 0", "quit",
                          *([f"header login information \"{s['banner']}\""] if s["banner"] else [])]))
    out.append(("SSH 키 (질문에 직접 답)", ["rsa local-key-pair create"]))
    return out


RENDER = {"ios-sw": r_ios, "ios-rt": r_ios, "nxos": r_nxos, "eos": r_eos, "aoscx": r_aoscx, "junos": r_junos, "vrp": r_vrp}
WRAP = {"junos": ("configure", ["commit check", "commit confirmed 10", "commit"]), "vrp": ("system-view", ["return", "save"]), "nxos": ("configure terminal", ["end", "copy running-config startup-config"]),
        "aoscx": ("configure terminal", ["end", "write memory"])}
CHECK = {"ios-sw": ["show vlan brief", "show interfaces trunk", "show ip interface brief", "show ip ssh", "show ntp status"], "ios-rt": ["show ip interface brief", "show ip route", "show ip ssh", "show ntp status"],
         "nxos": ["show vlan brief", "show interface trunk", "show port-channel summary", "show ntp peer-status"], "eos": ["show vlan", "show interfaces trunk", "show ip interface brief", "show ntp status"],
         "aoscx": ["show vlan", "show interface brief", "show lacp interfaces", "show ntp status"], "junos": ["show vlans", "show interfaces terse", "show lacp interfaces", "show ntp associations"],
         "vrp": ["display vlan", "display port vlan", "display ip interface brief", "display ssh server status"]}


def render(s: dict, d: dict) -> dict:
    secs = [{"name": n, "lines": L} for n, L in RENDER[d["os"]](s, d) if L]
    enter, save = WRAP.get(d["os"], ("configure terminal", ["end", "write memory"]))
    note = []
    if d["os"] not in ("ios-sw", "ios-rt"):
        note.append("이 장비 종류의 문법은 제조사 문서를 보고 만든 것이고 실제 장비에서 돌려 보지 못했습니다. 한 대에 먼저 넣어 확인하세요")
    if not s["mgmt_nets"]:
        note.append("관리 대역을 비워 두어 어느 곳에서나 SSH 로 접속을 시도할 수 있습니다. 표준값에 관리 대역을 넣는 것이 안전합니다")
    elif d["os"] in ("aoscx", "junos"):
        note.append("관리 대역 제한은 이 장비에 자동으로 넣지 않습니다 (잘못 넣으면 모든 접속이 끊김). 컨트롤 플레인 ACL · lo0 필터로 따로 넣으세요")
    else:
        note.append("SSH 와 SNMP 는 관리 대역에서만 됩니다. 관제 서버와 이 PC 의 주소가 관리 대역에 들어 있는지 확인하세요")
    if not s["ntp"]:
        note.append("NTP 서버가 없습니다. 로그 시각이 틀릴 수 있습니다")
    if not s["syslog"]:
        note.append("로그 서버가 없습니다")
    if s["snmp"] == "v2c":
        note.append("SNMP v2c 는 커뮤니티가 암호 없이 지나갑니다. 장비가 지원하면 v3 를 쓰세요")
    if d["os"] == "vrp" and s["snmp"] == "v3":
        note.append("화웨이 SNMP v3 의 인증 · 암호 키는 장비가 직접 물어봅니다. 접속한 뒤 usm-user 의 authentication-mode · privacy-mode 를 넣으세요")
    if d["os"] == "vrp" and (s["dns"] or s["domain"]):
        note.append("DNS 서버와 도메인은 이 장비에 넣지 않았습니다. 필요하면 따로 넣으세요")
    if d["os"] == "nxos" and any(x["voice"] for x in d["ac"]):
        note.append("음성 VLAN 은 이 장비에 넣지 않았습니다")
    if d["os"] in ("eos", "aoscx", "junos", "vrp") and any(x["voice"] for x in d["ac"]):
        note.append("음성 VLAN 은 제조사마다 방식이 달라 넣지 않았습니다. 전화기를 쓰면 따로 넣으세요")
    if d["l3"] and any(x["vip"] for x in d["svi"]):
        note.append("이중화 상대 장비에도 같은 그룹 번호와 가상 IP 를 넣어야 합니다")
    return {"secs": secs, "enter": enter, "save": save, "check": CHECK[d["os"]], "note": note, "text": "\n".join(l for x in secs for l in x["lines"])}


def std_check(txt: str, os_: str) -> list[dict]:
    """만든 설정을 '설정 표준 점검' 규칙과 대조. 규칙이 Cisco IOS 문법 위주라 다른 장비는 대조하지 않음"""
    out = []
    if os_ != "IOS-XE":
        return out
    for r in E.rules():
        if not r.get("enabled", True):
            continue
        try:
            if r.get("os") and not A.rx_search(r["os"], os_, re.I):
                continue
            m = A.rx_search(r["pattern"], txt, re.M | re.I)
        except Exception:
            continue
        out.append({"name": r["name"], "sev": r["sev"], "ok": bool(m) if r["type"] == "must" else not m})
    return out


def db() -> dict:
    v = A.jread(FILE, {})
    return v if isinstance(v, dict) else {}


@router.get("/api/provision/{tid}")
async def pv_get(tid: str, req: Request):
    A.need(req, "operator")
    A.load_topo(tid)
    b = db().get(tid) or {}
    return {"std": {**STD, **(b.get("std") or {})}, "saved": bool(b.get("std")), "hist": list(reversed(b.get("hist") or [])), "os": [{"k": k, "name": v[0], "ex": v[2]} for k, v in OS.items()]}


@router.put("/api/provision/{tid}/std")
async def pv_std(tid: str, req: Request):
    u = A.need(req, "operator")
    A.load_topo(tid)
    s = std_clean(await A.jbody(req))
    d = db()
    d.setdefault(tid, {})["std"] = s
    A.jwrite(FILE, d)
    A.audit(u, "초기 설정 표준값 저장", tid)
    return s


@router.post("/api/provision/{tid}/render")
async def pv_render(tid: str, req: Request):
    u = A.need(req, "operator")
    t = A.load_topo(tid)
    b = await A.jbody(req)
    dv = b.get("dev")
    if not isinstance(dv, dict):
        raise Bad("장비 값을 넣으세요")
    x = db()
    s = std_clean({**((x.get(tid) or {}).get("std") or {}), **(b["std"] if isinstance(b.get("std"), dict) else {})})
    d = dev_clean(dv, s)
    r = render(s, d)
    dup = []
    want = {d["ip"], *(v["ip"] for v in d["svi"])}
    for n in t["nodes"]:
        hit = want & {str(n.get("ip") or ""), str((n.get("mgmt") or {}).get("host") or "")}
        if hit:
            dup.append(f"{sorted(hit)[0]} 는 {n['name']} 이 쓰고 있습니다")
        elif str(n.get("name", "")).lower() == d["name"].lower():
            dup.append(f"같은 이름의 장비가 이미 있습니다: {n['name']}")
        if A.managed(n) and not hit:
            bk = E.latest_bk(tid, n["id"])
            ips = {str(i[1]) for i in E.cfg_ips(bk[1])} if bk else set()
            if want & ips:
                dup.append(f"{sorted(want & ips)[0]} 는 {n['name']} 의 설정에 있습니다")
    for i in E.col_all("ipr"):
        if i.get("tid") in ("", None, tid) and i.get("ip") in want:
            dup.append(f"{i['ip']} 는 IP 관리에 예약돼 있습니다 ({i.get('owner') or i.get('name') or ''})")
    safe = r["text"]
    for k in ("pw", "en", "sa", "sp", "sc"):           # 기록에는 비밀 값을 남기지 않음
        if d.get(k):
            safe = safe.replace(d[k], "********")
    box = x.setdefault(tid, {})
    box["hist"] = [h for h in box.get("hist") or [] if h["name"] != d["name"]][-59:] + [{"t": A.now_iso(), "by": u, "name": d["name"], "ip": d["ip"], "os": d["os"], "text": A.mask_cfg(safe)[:60000]}]
    A.jwrite(FILE, x)
    A.audit(u, "초기 설정 만들기", d["name"], os=d["os"])
    return {**r, "dup": dup, "rules": std_check(r["text"], OS[d["os"]][1]), "dev": {"name": d["name"], "ip": d["ip"], "os": OS[d["os"]][1], "vendor": {"ios-sw": "Cisco", "ios-rt": "Cisco", "nxos": "Cisco", "eos": "Arista", "aoscx": "HPE Aruba", "junos": "Juniper", "vrp": "Huawei"}[d["os"]],
                                                                             "type": "router" if d["os"] == "ios-rt" else "nexus" if d["os"] == "nxos" else "l3switch" if d["l3"] else "l2switch"}}


@router.delete("/api/provision/{tid}/hist/{name}")
async def pv_del(tid: str, name: str, req: Request):
    u = A.need(req, "operator")
    A.load_topo(tid)
    d = db()
    box = d.get(tid) or {}
    L = [h for h in box.get("hist") or [] if h["name"] != name]
    if len(L) == len(box.get("hist") or []):
        raise HTTPException(404, "없는 기록입니다")
    box["hist"] = L
    A.jwrite(FILE, d)
    A.audit(u, "초기 설정 기록 삭제", name[:80])
    return {"ok": True}
