"""명령어 사전: 장비마다의 명령을 뜻, 치는 곳, 영향, 다른 장비의 같은 명령과 함께 답함 (모델을 쓰지 않음)

  "NX-OS 명령어 알려줘"            → 그 장비의 기본 명령과 주제 목록
  "NX-OS vPC 명령어"               → 주제 하나를 확인 · 설정 · 실행으로 나눠서
  "NX-OS 에서 포트 설명 바꾸는 명령"  → 그 일을 하는 명령 하나와 가까운 것 몇 개
  "sh ip int br 가 뭐야"           → 줄여 쓴 명령도 알아듣고 뜻과 영향, 다른 장비의 같은 명령
  "show vlan brief 를 주니퍼로"      → 다른 장비의 명령으로

파일은 knowledge/commands/*.txt. '% id | 이름 | 부르는 이름들'('%+ id' 는 이미 있는 장비에 이어 붙임), '# 주제 | 제목 | 찾을 말', '{모드} 명령 :: 설명 @같은일' (설명이 ! 로 시작하면 조심할 명령)
"""
from __future__ import annotations

import math
import re
import threading
import time
from collections import Counter

import cmdref as CR
import gloss as G
import kb as K

DIR = K.KDIR / "commands"
ORDER = ["iosxe", "nxos", "junos", "eos", "aoscx", "aoss", "huawei", "h3c", "exos", "dellos", "icx", "domestic", "iosxr", "mikrotik", "fortios", "panos", "asa", "ftd", "srx", "checkpoint", "wlc", "aireos", "arubaos", "aci", "sdwan", "ise", "cucm", "mds", "fos", "f5", "alteon",
         "linux", "windows", "esxi", "nsx", "proxmox", "docker", "k8s", "ucs", "bmc", "ontap", "web", "db", "tools", "auto", "cloud"]
KIN = {"srx": "junos", "ftd": "asa", "wlc": "iosxe", "sdwan": "iosxe", "mds": "nxos", "aci": "nxos"}      # 이 장비 표에 없으면 바탕이 같은 장비의 표도 봄
# 모드 → (화면에 보일 이름, Cisco 계열에서 들어가는 명령)
MODE = {"c": ("설정 모드", ""), "if": ("인터페이스 설정", "interface <포트>"), "subif": ("서브 인터페이스 설정", "interface <포트>.<번호>"), "vlan": ("VLAN 설정", "vlan <번호>"), "mst": ("MST 설정", "spanning-tree mst configuration"),
        "po": ("port-channel 설정", ""), "line": ("접속 회선 설정", "line vty 0 15"), "vty": ("접속 회선 설정", "user-interface vty 0 4"), "ospf": ("OSPF 설정", ""), "ospfif": ("OSPF 인터페이스 설정", ""), "area": ("OSPF area 설정", ""),
        "bgp": ("BGP 설정", ""), "af": ("BGP address-family 설정", ""), "nei": ("BGP neighbor 설정", ""), "neiaf": ("BGP neighbor의 address-family 설정", ""), "eigrp": ("EIGRP 설정", ""), "isis": ("IS-IS 설정", ""), "rmap": ("route-map 설정", "route-map <이름> permit 10"),
        "vrf": ("VRF 설정", ""), "vrfaf": ("VRF address-family 설정", ""), "sla": ("IP SLA 설정", "ip sla <번호>"), "acl": ("ACL 설정", ""), "dhcp": ("DHCP 풀 설정", "ip dhcp pool <이름>"), "cmap": ("class-map 설정", ""), "pmap": ("policy-map 설정", "policy-map <이름>"),
        "pclass": ("policy-map의 class 설정", ""), "log": ("설정 기록(log config)", "archive → log config"), "tac": ("TACACS+ 서버 설정", "tacacs server <이름>"), "rad": ("RADIUS 서버 설정", "radius server <이름>"), "svl": ("StackWise Virtual 설정", "stackwise-virtual"),
        "archive": ("archive 설정", "archive"), "eem": ("EEM 규칙 설정", "event manager applet <이름>"), "rpl": ("경로 정책 설정", "route-policy <이름>"), "vpc": ("vPC 도메인 설정", "vpc domain <번호>"), "hsrp": ("HSRP 그룹 설정", "hsrp <번호>"),
        "nve": ("NVE의 VNI 설정", "interface nve1 → member vni <번호>"), "evpn": ("EVPN 설정", "evpn"), "evvni": ("VNI별 EVPN 설정", ""), "mon": ("미러링 세션 설정", "monitor session 1"), "mir": ("미러링 세션 설정", "mirror session 1"), "vlancfg": ("VLAN별 설정", "vlan configuration <번호>"),
        "vsx": ("VSX 설정", "vsx"), "mlag": ("MLAG 설정", "mlag configuration"), "obj": ("object 설정", "object network <이름>"), "ssh": ("SSH 설정", "management ssh"), "api": ("eAPI 설정", "management api http-commands"), "irf": ("IRF 포트 설정", ""),
        "luser": ("계정 설정", "local-user <이름> class manage"), "aaa": ("AAA 설정", ""), "repo": ("저장소 설정", "repository <이름>"), "da": ("별칭 메뉴", "device-alias database"), "zone": ("존 설정", "zone name <이름> vsan <번호>"), "zset": ("존셋 설정", "zoneset name <이름> vsan <번호>"),
        "vsan": ("VSAN 메뉴", "vsan database"), "ap": ("AP 설정", "ap <MAC>"), "wlan": ("WLAN 설정", "wlan <이름>"), "wpol": ("정책 프로파일 설정", "wireless profile policy <이름>"), "wtag": ("정책 태그 설정", "wireless tag policy <이름>"),
        "role": ("권한 묶음 설정", "role name <이름>"), "vlt": ("VLT 설정", "vlt-domain <번호>"), "lag": ("LAG 설정", "lag <이름> dynamic id <번호>"), "fgl": ("전체 설정", "config system global"), "fif": ("인터페이스 설정", "config system interface → edit <이름>"), "fpol": ("방화벽 정책 설정", "config firewall policy → edit <번호, 새로 만들 때는 0>"), "fvip": ("VIP 설정", "config firewall vip → edit <이름>"),
        "fst": ("정적 경로 설정", "config router static → edit <번호>"), "fadm": ("관리자 계정 설정", "config system admin → edit <이름>")}
# 공식 안내서에서 더한 명령의 설정 메뉴. 이름과 그 메뉴로 들어가는 명령
MODE |= {k: tuple(x.strip() for x in v.split("|")) for k, v in {
    "red": "이중화 설정|redundancy", "srv": "service instance 설정|service instance <번호> ethernet", "track": "추적 설정|track <번호> ...", "rip": "RIP 설정|router rip", "kc": "key chain 설정|key chain <이름>", "kckey": "키 설정|key chain <이름> → key <번호>",
    "afif": "EIGRP 포트 설정|address-family → af-interface <포트>", "vmap": "VACL 설정|vlan access-map <이름> 10", "acl6": "IPv6 ACL 설정|ipv6 access-list <이름>", "trust": "trustpoint 설정|crypto pki trustpoint <이름> (ASA는 crypto ca trustpoint)", "ikprop": "IKEv2 proposal 설정|crypto ikev2 proposal <이름>",
    "ikkr": "IKEv2 keyring 설정|crypto ikev2 keyring <이름>", "ikpeer": "IKEv2 peer 설정|crypto ikev2 keyring <이름> → peer <이름>", "ikprof": "IKEv2 프로필 설정|crypto ikev2 profile <이름>", "tset": "transform-set 설정|crypto ipsec transform-set <이름> ...", "ipsprof": "IPsec 프로필 설정|crypto ipsec profile <이름>",
    "cmapv": "crypto map 설정|crypto map <이름> 10 ipsec-isakmp", "gdoi": "GETVPN 그룹 설정|crypto gdoi group <이름>", "expath": "TE 경로 설정|ip explicit-path name <이름>", "pwc": "pseudowire-class 설정|pseudowire-class <이름>", "vfi": "VPLS 설정|l2vpn vfi context <이름>", "xcon": "xconnect 설정|l2vpn xconnect context <이름>",
    "lisp": "LISP 설정|router lisp", "mka": "MACsec 정책 설정|mka policy <이름>", "zpair": "zone-pair 설정|zone-pair security <이름> ...", "pinsp": "방화벽 값 설정|parameter-map type inspect <이름>", "redapp": "라우터 이중화 설정|redundancy → application redundancy", "redgrp": "라우터 이중화 묶음 설정|redundancy → application redundancy → group 1",
    "utd": "UTD 엔진 설정|utd engine standard", "utdt": "UTD 탐지 설정|utd engine standard → threat-inspection", "utdg": "UTD 켜는 곳 설정|utd", "pumb": "Umbrella 설정|parameter-map type umbrella global", "erspan": "ERSPAN 설정|monitor session 1 type erspan-source", "erspand": "ERSPAN 받는 곳 설정|monitor session 1 type erspan-source → destination",
    "tmap": "table-map 설정|table-map <이름>", "slaop": "IP SLA 항목 설정|ip sla <번호> → udp-jitter ...", "bfdt": "BFD 템플릿 설정|bfd-template single-hop <이름>", "frec": "flow record 설정|flow record <이름>", "fexp": "flow exporter 설정|flow exporter <이름>", "fmon": "flow monitor 설정|flow monitor <이름>",
    "sg": "인증 서버 묶음 설정|aaa group server radius <이름>", "cc": "비밀번호 규칙 설정|aaa common-criteria policy <이름>", "view": "역할별 CLI 설정|parser view <이름>", "coa": "CoA 설정|aaa server radius dynamic-author", "ctsm": "TrustSec 링크 설정|interface <포트> → cts manual", "dtpol": "단말 추적 정책 설정|device-tracking policy <이름>",
    "pprof": "포트 묶음 설정(port-profile)|port-profile type ethernet <이름>", "ngld": "루프 감지 설정|ngoam loop-detection", "secg": "보안 그룹 설정|security-group <번호> name <이름>", "sqos": "전체 QoS 설정|system qos", "dlb": "DLB 설정|hardware profile dlb", "mvr": "MVR 설정|mvr", "xcvr": "광모듈 감시 설정|transceiver type all", "spwr": "전원 묶음 설정|stack-power stack <이름>", "spsw": "전원 묶음의 스위치 설정|stack-power switch <번호>", "netpol": "전화기 정책 설정|network-policy profile <번호>", "igmpp": "IGMP 그룹 목록 설정|ip igmp profile <번호>", "ctsps": "TrustSec 정책 서버 설정|cts policy-server name <이름>",
    "ptpp": "PTP 묶음 설정|ptp property <이름>", "xconn": "pseudowire 설정|interface <포트> → xconnect ...", "samp": "sampler 설정|sampler <이름>", "stmpl": "인증 결과 묶음 설정|service-template <이름>", "cpol": "인증 순서 정책 설정|policy-map type control subscriber <이름>", "csub": "인증 조건 설정|class-map type control subscriber match-all <이름>",
    "pweb": "웹 로그인 설정|parameter-map type webauth <이름>", "pregex": "글자 모양 목록 설정|parameter-map type regex <이름>", "mtpl": "점검 템플릿 설정|maintenance-template <이름>", "redm": "예비 장치 설정|redundancy → main-cpu", "dccond": "장비 인식 조건 설정|device classifier condition <이름>", "tmpl": "템플릿 설정|template <이름>", "ptptr": "PTP peer 설정|ptp property <이름> → transport unicast ipv4 local Loopback0", "eta": "암호화 통신 분석 설정|et-analytics", "sshu": "SSH 사용자 키 설정|ip ssh pubkey-chain → username <이름>", "mdnsq": "mDNS 설정|mdns-sd gateway", "sensm": "mDNS 센서 목록 설정|device-sensor filter-list mdns list <이름>", "swc": "클라우드 분석 설정|stealthwatch-cloud-monitor", "vrrp3": "VRRPv3 설정|interface <포트> → vrrpv3 <번호> address-family ipv4",
    "smlic": "스마트 라이선스 설정|license smart", "chome": "call-home 설정|call-home", "ctx": "context 설정|context <이름>", "rcls": "자원 등급 설정|class <이름>", "ogrp": "객체 묶음 설정|object-group ... <이름>", "umb": "Umbrella 설정|umbrella-global", "clu": "클러스터 설정|cluster group <이름>",
    "ike2": "IKEv2 정책 설정|crypto ikev2 policy 10", "ipsprop": "ipsec-proposal 설정|crypto ipsec ikev2 ipsec-proposal <이름>", "tgi": "tunnel-group IPsec 설정|tunnel-group <상대> ipsec-attributes", "wvpn": "webvpn 설정|webvpn", "gpol": "group-policy 설정|group-policy <이름> attributes", "tgg": "tunnel-group 공통 설정|tunnel-group <이름> general-attributes",
    "tgw": "tunnel-group 접속 화면 설정|tunnel-group <이름> webvpn-attributes", "aaag": "인증 서버 묶음 설정|aaa-server <이름> protocol radius", "aaah": "인증 서버 설정|aaa-server <이름> (inside) host <IP>", "uattr": "계정 세부 설정|username <이름> attributes",
    "apt": "AP 태그 설정|ap <AP 의 MAC>", "apf": "AP 태그 규칙 설정|ap filter name <이름>", "aprof": "AP 접속 프로필 설정|ap profile <이름>", "sitetag": "사이트 태그 설정|wireless tag site <이름>", "flexp": "Flex 프로필 설정|wireless profile flex <이름>", "flexv": "Flex VLAN 설정|wireless profile flex <이름> → vlan-name <이름>",
    "rftag": "전파 태그 설정|wireless tag rf <이름>", "rrule": "로그 AP 규칙 설정|wireless wps rogue rule <이름> priority 1", "mdnsl": "mDNS 목록 설정|mdns-sd service-list <이름> IN", "meshp": "메시 프로필 설정|wireless profile mesh <이름>", "cal": "시간표 설정|wireless profile calendar-profile name <이름>",
    "pol": "SD-WAN 정책 설정|policy", "slac": "SLA 기준 설정|policy → sla-class <이름>", "seq": "정책 줄 설정|policy → data-policy → vpn-list → sequence <번호>", "sdsys": "시스템 설정|system", "sdw": "SD-WAN 회선 설정|sdwan", "sdif": "SD-WAN 포트 설정|sdwan → interface <포트>", "sdtun": "터널 설정|sdwan → interface <포트> → tunnel-interface",
    "trk": "회선 감시 설정|endpoint-tracker <이름>"}.items()}
MODE |= {a.strip(): tuple(x.strip() for x in b.split("|")) for a, b in (ln.split(" = ", 1) for ln in (DIR / "menus.map").read_text(encoding="utf-8").splitlines() if " = " in ln and ln[0] != "#")}
CISCOISH = {"iosxe", "nxos", "iosxr", "eos", "aoscx", "aoss", "asa", "wlc", "mds", "ise", "domestic", "sdwan", "dellos", "icx", "arubaos"}
SEE = re.compile(r"^(?:show|display|get|diagnose(?! (?:sys session clear|user quarantine add|debug))|dir|ping|traceroute|tracert|pathping|moquery|acidiag (?:av|fnv|rv|ver)|test|verify|ls|cat|df|du|free|top|htop|ss|ip (?:-|a |route$|route get|neigh$)|ethtool|dig|nslookup|who|last|uptime|uname|Get-|Test-|Resolve-|ipconfig /(?:all|disp)|netstat|arp -a|tasklist|esxcli .*(?:list|get)$|esxtop|vmkping|docker (?:ps|logs|images|inspect|stats|top|port|version|info|events|history|system df|network (?:ls|ins)|volume (?:ls|ins))|kubectl (?:get|describe|logs|top|explain|api|version|cluster)|qm (?:list|config)|git (?:status|diff|log|branch)|SHOW|SELECT|.*show$|nmap|tshark|\w+\.\w+)", re.S)
FAM_NO = {"junos": "set 대신 delete 를 쓰면 지워집니다", "srx": "set 대신 delete 를 쓰면 지워집니다", "panos": "set 대신 delete 를 쓰면 지워집니다", "huawei": "앞에 undo 를 붙이면 되돌려집니다", "h3c": "앞에 undo 를 붙이면 되돌려집니다"}
KEEP = {"junos": "commit 해야 적용되고 저장됩니다", "srx": "commit 해야 적용되고 저장됩니다", "panos": "commit 해야 동작합니다", "iosxr": "commit 해야 적용되고 저장됩니다", "sdwan": "commit 해야 적용됩니다", "fortios": "end 를 치면 바로 저장됩니다"}


class Row:
    __slots__ = ("os", "tid", "topic", "mode", "cmd", "desc", "warn", "key", "w", "at", "tf", "dt")

    def __init__(self, **k):
        for a, b in k.items():
            setattr(self, a, b)


class Book:
    def __init__(self):
        self.lock, self.stamp, self.seen = threading.Lock(), None, 0.0
        self.os: dict = {}
        self.ways: list | None = None      # [(같은 일, 낱말들)]
        self.wi: dict = {}
        self.calls: dict = {}      # 같은 일 = 사람들이 부르는 말
        self.notes: dict = {}      # 같은 일 = 알아 둘 것

    def load(self) -> dict:
        if self.stamp and time.monotonic() - self.seen < 1:      # 파일이 바뀌었는지는 1초에 한 번만 봄
            return self.os
        self.seen = time.monotonic()
        st = tuple((p.name, p.stat().st_mtime_ns) for p in sorted(DIR.glob("*.*")))
        if st != self.stamp:
            with self.lock:
                if st != self.stamp:
                    self.os, self.ways, self.notes = self._read(), None, self._map("notes.map")
                    self.calls = self._map("ways.map")
                    self.stamp = st
        return self.os

    @staticmethod
    def _read() -> dict:
        out: dict = {}
        for p in sorted(DIR.glob("*.txt"), key=lambda p: ("+" in p.name, p.name)):
            o = t = None
            for ln in p.read_text(encoding="utf-8").splitlines():
                if ln.startswith("%+ "):
                    o, had = out.get(ln[3:].strip()), set()
                    had = {(r.mode, r.cmd) for r in o["rows"]} if o else had
                    continue
                if ln.startswith("% "):
                    i, n, al = (x.strip() for x in ln[2:].split("|"))
                    o = out[i] = {"id": i, "name": n, "al": [x.strip() for x in al.split(",") if x.strip()], "topics": {}, "rows": [], "key": {}, "ready": False}
                elif o and ln.startswith("# "):
                    a, b, c = (x.strip() for x in ln[2:].split(" | "))
                    t = o["topics"].get(a) or o["topics"].setdefault(a, {"id": a, "title": b, "words": c, "rows": []})
                elif t and (m := re.match(r"(?:\{(\w+)\} )?(.+?) :: (!?)(.+?)(?: @([a-z0-9]+\.[a-z0-9]+))?$", ln)):
                    if "+" in p.name and (m[1] or "", m[2]) in had:
                        continue
                    r = Row(os=o["id"], tid=t["id"], topic=t["title"], mode=m[1] or "", cmd=m[2], desc=m[4], warn=bool(m[3]), key=m[5] or "", w=words(m[2]), at=len(o["rows"]), tf=None, dt=None)
                    o["rows"].append(r)
                    t["rows"].append(r)
                    if r.key:
                        o["key"].setdefault(r.key, r)
        return {i: out[i] for i in [x for x in ORDER if x in out] + [x for x in out if x not in ORDER]}


    @staticmethod
    def _map(name: str) -> dict:
        p = DIR / name
        L = [ln.split(" = ", 1) for ln in (p.read_text(encoding="utf-8").splitlines() if p.exists() else []) if " = " in ln and ln[0] != "#"]
        return {k.strip(): v.strip() for k, v in L}

    def alike(self, qt: list[str]) -> dict:
        """묻는 말이 '같은 일'마다 적어 둔 말과 얼마나 닮았나 (0~1)"""
        if self.ways is None:
            W = [(k, frozenset(_want(x))) for k, v in self.calls.items() for x in v.split(" / ")]
            df = Counter(w for _, ws in W for w in ws)
            self.wi = {w: math.log(1 + len(W) / (2 + n)) * (1.3 if w[0] < "가" else 0.8) * (0.5 if w in _VERB else 1.0) for w, n in df.items()}
            self.ways = [(k, ws, sum(self.wi[w] for w in ws)) for k, ws in W if ws]
        val = lambda w: self.wi.get(w, 5.0 if w[0] < "가" else 2.6)
        qs = set(qt)
        me, out = sum(val(w) for w in qs), {}
        for k, ws, tot in self.ways:
            if c := qs & ws:
                v = 2 * sum(self.wi[w] for w in c) / (me + tot)
                if v > out.get(k, 0):
                    out[k] = v
        return out


BOOK = Book()


# ---------------------------------------------------------------- 어느 장비를 물었나
_NM: tuple = (None, [])


def _names() -> list:
    global _NM
    B = BOOK.load()
    if _NM[0] is not BOOK.stamp:
        L = sorted(((x, i) for i, o in B.items() for x in o["al"]), key=lambda y: -len(y[0]))
        _NM = (BOOK.stamp, [(i, x, re.compile((r"(?<![a-z0-9])" if x[0].isascii() else "") + r"[\s-]*".join(re.escape(w) for w in re.split(r"[\s-]+", x)) + (r"(?![a-z0-9])" if x[-1].isascii() else ""), re.I | re.A)) for x, i in L])
    return _NM[1]


STAY = {"pod", "파드", "컨테이너", "container"}      # 장비 이름이면서 찾는 것의 이름
CISCO = {"aireos", "cucm", "nxos", "iosxr", "aci", "sdwan", "wlc", "asa", "ftd", "ise", "ucs", "mds"}
ARUBA = {"aoss", "wlc", "arubaos"}


def which(q: str) -> tuple[list[str], str]:
    """질문에 나온 장비들과, 그 이름을 뺀 나머지 말"""
    hit: dict = {}
    q0 = q
    for i, x, rx in _names():
        if rx.search(q):
            if x not in STAY:
                q = rx.sub(lambda m: " " * len(m[0]), q)
            hit.setdefault(i, set()).add(x)
    if len(hit) > 1:
        for i, g, o in (("iosxe", {"cisco", "시스코", "ios"}, CISCO), ("aoscx", {"aruba", "아루바", "hpe"}, ARUBA | {"h3c", "bmc"})):      # 'cisco nexus' 는 넥서스
            if i in hit and hit[i] <= g and o & set(hit):
                hit.pop(i)
        if "checkpoint" in hit and {re.sub(r"[ -]", "", x) for x in hit["checkpoint"]} <= {"checkpoint", "체크포인트"} and len(hit) == 2 and re.search(r"(?i)checkpoint|체크포인트", q0) and {"nxos", "aoscx"} & set(hit):      # NX-OS 의 checkpoint 명령
            hit.pop("checkpoint")
            q = re.sub(r"(?i)넥서스|nexus|nx-?os|아루바\s*cx|aruba\s*cx|aos-?cx", " ", q0)
        for a, b in KIN.items():
            if a in hit and b in hit:
                hit.pop(b)
    return [i for i in BOOK.os if i in hit], q


# ---------------------------------------------------------------- 명령 글자 견주기
_VAL = re.compile(r"\d|^[A-Z][A-Z0-9_\-]+$|^<|^[\"'{(\[/~$]|[:/=@*].*\w|\.\w+$")
_PORT = re.compile(r"^(?:gi(?:g\w*)?|te(?:n\w*)?|fa(?:s\w*)?|eth?(?:ernet)?|hu\w*|fo\w*|tw\w*|po(?:rt-channel)?|vl(?:an)?|lo(?:opback)?|tu(?:nnel)?|ge|xe|et|ae|mgmt|irb|lag)-?\d*[\d/.:]*$", re.I)


def words(cmd: str) -> list[tuple[str, bool]]:
    """명령 → [(낱말, 바꿔 넣는 값인가)]"""
    out = []
    for w in re.sub(r"(?i)\b(gi|te|fa|eth|ethernet|gigabitethernet|tengigabitethernet|port-channel|vlan|loopback|tunnel|po|lo|tu)\s+(?=\d+(?:/|\s*$))", lambda m: m[0] if m[1].lower() == "vlan" else m[1], cmd.strip()).split():
        out.append((w.lower(), bool(out and _VAL.search(w))))      # 첫 낱말은 값이 아님 ('/ip', 'C:' …)
    return out


def _same(t: str, w: str, val: bool) -> float:
    if t == w:
        return 1.0
    if val:
        return 0.75 if re.search(r"\d|[./:@*]", t) or t.isupper() else 0.0
    if len(t) >= 2 and w.startswith(t):
        return 0.8 + 0.15 * len(t) / len(w)
    if len(t) == 1 and w.startswith(t) and w in ("terminal", "running-config", "startup-config", "interface"):
        return 0.8
    if len(w) >= 4 and t.startswith(w) and len(t) - len(w) <= 2:      # neighbors ↔ neighbor
        return 0.85
    return 0.0


def fit(T: list[str], R: list[tuple[str, bool]]) -> tuple[float, int, int]:
    """친 명령이 표의 명령과 얼마나 같은가: (점수, 맞은 낱말, 첫 낱말부터 이어서 맞은 수)"""
    j = n = run = 0
    s, on = 0.0, True
    for t in T:
        k, v = j, 0.0
        while k < len(R) and k <= j + 1:      # 표의 낱말 하나는 건너뛸 수 있음 (선택 낱말)
            v = _same(t, *R[k])
            if v:
                break
            k += 1
        if not v and t[0] == "-" and any(t == w for w, _ in R):
            s, n, on = s + 1, n + 1, False
            continue
        if v:
            on = on and k == j
            s += v - (0.25 if k > j else 0)
            n += 1
            run += on
            j = k + 1
        else:
            on = False
    return s, n, run


_TAIL = re.compile(r"(?i)^(?:command|commands|cli|meaning|mean|means|cmd|\?|!|\.|,|vs|in|on|for|to|the|a|what|is|does|do)$")
_FIRST: tuple = (None, set(), set(), set())


def _firsts() -> tuple[set, set]:
    global _FIRST
    B = BOOK.load()
    if _FIRST[0] is not BOOK.stamp:
        f = {r.w[0][0] for o in B.values() for r in o["rows"]}
        con = {w for o in B.values() for t in o["topics"].values() for w in re.findall(r"[a-z][a-z0-9.-]+", (t["title"] + " " + t["words"]).lower())} | {"ip", "ipv6", "option", "failover", "network", "interface", "vlan", "switchport", "spanning-tree"}
        _FIRST = (BOOK.stamp, f, {r.cmd.lower() for o in B.values() for r in o["rows"] if len(r.w) == 1}, con - {w for w, n in Counter(r.w[0][0] for o in B.values() for r in o["rows"] if not r.mode).items() if n >= 3 and w not in ("ip", "vlan", "interface")} - {"commit", "traceroute"})      # 'show', 'racadm' 처럼 여러 번 나오는 것은 명령
    return _FIRST[1], _FIRST[2]


WHOLE = {"wr": "write memory", "en": "enable", "conft": "configure terminal"}
SHORT = {"sh": "show", "conf": "configure", "wr": "write", "int": "interface", "cop": "copy", "deb": "debug", "undeb": "undebug", "u": "undebug", "dis": "display", "disp": "display", "sys": "system-view", "tracert": "tracert", "do": "", "sudo": "", "un": "undebug"}


LEAD = ("clear", "write", "debug", "undebug", "configure", "display", "reload", "copy", "switchport", "diagnose", "execute", "traceroute", "terminal", "interface", "show")


def literal(q: str) -> list[tuple[list[str], int, int]]:
    """질문에 명령이 그대로 적혀 있으면 그 낱말들과 자리. 앞에 붙은 장비 이름과 뒤에 붙은 말은 뺌"""
    first, _ = _firsts()
    out = []
    q = re.sub(r"<[^<>]{0,20}[가-힣][^<>]{0,20}>", lambda m: "<" + "x" * (len(m[0]) - 2) + ">", q)      # <비밀번호> 는 바꿔 넣는 자리
    for m in re.finditer(r"[\x21-\x7e]+(?: +[\x21-\x7e]+)*", q):
        toks = [(w[0], m.start() + w.start(), m.start() + w.end()) for w in re.finditer(r"\S+", m[0])]
        if len(toks) == 1 and toks[0][0].lower().strip("`'\"?.") in WHOLE:
            out.append((WHOLE[toks[0][0].lower().strip("`'\"?.")].split(), toks[0][1], toks[0][2]))
            continue
        toks = [(re.sub(r"^[`'\"“(]+(?=\w)|[`\"',.?!)]+$", "", t) or t, a, b) for t, a, b in toks]
        for s in range(min(len(toks), 5)):
            T = toks[s:]
            while T and _TAIL.match(T[-1][0]):
                T = T[:-1]
            if not T:
                continue
            if T[0][0].lower() in ("do", "sudo") and len(T) > 1:
                T = T[1:]
            w = T[0][0].lower()
            w = SHORT.get(w, w) or w
            if len(w) > 2 and w not in first:
                w = next((x for x in LEAD if x.startswith(w)), w)
            if w in first or T[0][0] in first:
                out.append(([w] + [x[0] for x in T[1:]], T[0][1], T[-1][2]))
                if len(toks[s:]) > len(T) and toks[-1][0].lower() in ("on", "in", "to", "a"):      # 'locator on' 의 on 은 명령의 일부일 수 있음
                    out.append(([w] + [x[0] for x in toks[s + len(toks[s:]) - len(toks[s:]):][1:]], T[0][1], toks[-1][2]))
    return out


def _join(T: list[str]) -> list[str]:
    return [w for w, _ in words(" ".join(T))]


def lookup(T: list[str], os_: list[str]) -> list[tuple[float, Row]]:
    """친 명령과 같은 것을 표에서. 점수 1 에 가까울수록 같음"""
    T = _join(T)
    out = []
    for i, o in BOOK.load().items():
        up = 0.0 if i in os_ else 0.02 if any(KIN.get(x) == i for x in os_) else 0.3 if os_ else ORDER.index(i) * 0.0004 if i in ORDER else 0.03
        for r in o["rows"]:
            if not _same(T[0], *r.w[0]):
                continue
            s, n, _ = fit(T, r.w)
            if n < min(2, len(T)):
                continue
            a, b = s / len(T), min(1.0, s / len(r.w))
            v = 0.72 * a + 0.28 * b - up - (0.004 if r.mode else 0)
            if v > 0.5:
                out.append((v, r))
    out.sort(key=lambda x: (-round(x[0], 4), len(x[1].w)))
    return out


# ---------------------------------------------------------------- 하고 싶은 일로 찾기
_ACT = re.compile(r"명령어?|커맨드|커멘드|(?:뭐|뭘|뭐라고|어떻게)\s*(?:쳐|치)\S*|치는\s*(?:거|법)\S*|(?<![가-힣])(?:쳐|치면|치나|켜도|써도)\S*|입력\S*|방법|하는\s*법|(?<=[가-힣])\s*법(?=\s|$|이|은|을|좀)|어떻게|어떤|무슨|뭐\S*|무엇\S*|알려\S*|알고\S*|설명\s*(?:해|좀|부탁)\S*|정리\S*|가르쳐\S*|보여\s*줘\S*|(?<![가-힣])(?:써\S*|쓰는\S*|쓰나\S*|쓰면|쓸\S*)|있어\S*|있나\S*|하려면|(?:하|할)\s*때|하고\s*싶\S*|싶\S*|해야\S*|해\s*줘\S*|(?<![가-힣])(?:좀|전부|전체|모두|싹|다)(?=\s|$)|모음|리스트|종류|관련\S*|대한|대해\S*|(?<![가-힣])관(?:한|해|련)\S*|에\s*관(?:한|해|련)\S*|사용하는|(?<![가-힣])(?:기본|주요|자주|많이)(?=\s*(?:명령|쓰는\s*명령|$))|특정|(?<![가-힣])장비\S*|실무\S*|현업\S*|궁금\S*|\bcli\b|\bcommands?\b|\bcmd\b", re.I)
_LIST = re.compile(r"모음|목록|리스트|전부|전체|모두|정리|종류|싹|(?<![가-힣])다(?=\s|$)|총정리")
_EACH = re.compile(r"(?:제조사|벤더|장비|회사|업체|브랜드)\s*(?:별|마다)\S*|(?:모든|여러|다른)\s*(?:장비|제조사|벤더|업체|회사)\S*|전\s*(?:장비|제조사|벤더)")
ASK = re.compile(r"명령|커맨드|커멘드|(?:뭐라?고?|어떻게|뭘)\s*(?:쳐|치|입력)|치는\s*거|입력하|\bcli\b|\bcommands?\b", re.I)
SAMPLE = re.compile(r"예시|예제|샘플|템플릿|구축|절차|시나리오|체크리스트|(?:작업|점검|확인|설정|진행|조치)\s*순서|순서대로|순서[가를는]?\s*(?:뭐|알려|어떻게|정리)")
READ = re.compile(r"결과|출력|읽는|읽어|해석|보는\s*(?:법|방법)|나온|나오는|나와|나옴|뜨는|떠|뜸|무슨\s*뜻|값이|에서\s*(?:봐야|볼)")


# 같은 뜻의 말을 한 가지로 (표의 설명과 질문 양쪽)
_SYN = [(re.compile(a, re.I | re.A), b) for a, b in (
    (r"시리얼\s*(?:번호|넘버)?|\bserial\b|s/n|제조\s*번호", "일련번호"), (r"(?:켜진|가동|작동|구동)\s*시간|업\s*타임|\buptime\b", "켜진시간"), (r"단말기?|클라이언트|\bclients?\b", "단말"), (r"내보내[가-힣]*|쫓아내[가-힣]*|강퇴", "끊기"), (r"제거[가-힣]*|없애[가-힣]*|날리[가-힣]*|(?<![가-힣])빼[기는고줘려][가-힣]*|(?<![가-힣])빼(?=\s|$)", "빼기"),
    (r"끊[기는어을고겨긴김][가-힣]*|해제[가-힣]*", "끊기"), (r"램(?=\s|$)|메모리|\bmem(?:ory)?\b", "메모리"), (r"남은\s*(?:용량|공간)|용량|저장\s*공간|여유\s*공간", "용량"), (r"접속한\s*사람|접속자|(?:로그인|접속)한\s*(?:사람|사용자|관리자|계정)(?:\s?(?:이|가)?\s?누구\S*)?|누가\s*(?:접속|로그인|들어)[가-힣]*", "접속한사람"), (r"인터페이스|\binterfaces?\b", "포트"),
    (r"(?<![가-힣])(?:만들|만드)[가-힣]*|생성[가-힣]*|등록[가-힣]*", "추가"), (r"인스턴스|가상\s*(?:머신|서버)|브이엠|\bvms?\b", "가상머신"), (r"컨테이너", "컨테이너"), (r"내용|현황", " "), (r"광\s*(?:신호|세기|레벨|파워)|빛\s*세기|신호\s*세기", "신호세기"), (r"전체\s*설정|현재\s*설정|지금\s*설정|돌고\s*있는\s*설정", "지금설정"), (r"공장\s*초기화|초기화|리셋", "초기화"),
    (r"스냅[숏샷]|\bsnapshots?\b", "스냅숏"), (r"가짜|불법", "가짜"), (r"기록|이력|히스토리|\bhistory\b", "기록"), (r"열렸는지|열려\s*있는지|열려\s*있나|열렸나", "접속시험"), (r"열린|열려[가-힣]*", "열린"), (r"(연결|세션|경로|접속자|단말|mac)\s*(?:개수|갯수|수)(?=\s|$|를|가)", r"\1 개수"), (r"형식|형태|모양", "형식"), (r"막혔는지|막히는[가-힣]*|막힌|막혔[가-힣]*|차단\s*된", "막힌"), (r"이유|원인|왜", "이유"), (r"허용[가-힣]*|열어\s*주[가-힣]*|열기|여는", "허용"), (r"찾[기는고아을][가-힣]*|검색[가-힣]*", "찾기"),
    (r"멤버|구성원", "멤버"), (r"살[리려아][가-힣]*|켜기|켜는|켜고|켜려[가-힣]*|켠[가-힣]*", "켜기"), (r"끄기|끄는|끄고|끄려[가-힣]*|꺼[가-힣]*|내리[기는고려][가-힣]*|셧\s*다운|죽이[가-힣]*", "끄기"), (r"저장[가-힣]*|세이브|\bsave\b", "저장"), (r"되돌[가-힣]*|롤백[가-힣]*|원복[가-힣]*|복구[가-힣]*|원래대로", "되돌리기"), (r"예약[가-힣]*", "예약"), (r"재시작[가-힣]*|다시\s*(?:시작|켜)[가-힣]*", "다시기동"), (r"재부팅[가-힣]*|리부팅[가-힣]*|리부트[가-힣]*|껐다\s*켜[가-힣]*", "재부팅"), (r"압축\s*(?:해제|푸는|풀기|풀어)[가-힣]*", "압축 풀기"), (r"프로그램|프로세스", "프로그램"), (r"엑스퍼트", "expert"), (r"피처|기능", "기능"), (r"켜져[가-힣]*", "켜기"), (r"문법|검사", "검사"),
    (r"인증서[가-힣]*", "인증서"), (r"만료[가-힣]*", "만료일"), (r"옆\s*장비|이웃\s*장비|상대\s*장비|붙은\s*(?:장비|스위치)", "옆장비"), (r"어느\s*포트|몇\s*번\s*포트", "포트 찾기"), (r"넘기[가-힣]*|전환[가-힣]*|절체[가-힣]*|페일\s*오버", "넘기기"), (r"백업[가-힣]*", "백업"), (r"업그레이드[가-힣]*|업데이트[가-힣]*|펌웨어\s*올[가-힣]*|올리[기는][가-힣]*", "업그레이드"), (r"합치[가-힣]*|묶[가-힣]*", "묶기"), (r"비밀번호|암호(?!화)|패스워드|비번", "비밀번호"), (r"계정|유저|사용자", "계정"),
    (r"(?:오류|에러|드롭)?\s?(?:카운터|카운트|횟수|통계)\s?(?:를|을|값을?)?\s?(?:초기화|리셋|지우\S*|클리어)|오류\s?수를\s?0으로|드롭\s?수를\s?다시\s?세기", "카운터비우기"), (r"컨트롤러?와?|(?<![가-힣])제어(?=\s?연결)", "컨트롤러"), (r"(?<![가-힣])큐(?![가-힣]{2})|\bqueues?\b|대기열[가-힣]*", "대기열"), (r"(?<![가-힣])드롭(?:된|되는)?|\bdrops?\b|버린", "드롭"),
    (r"(?<![가-힣])(?:지금|현재)(?=\s|$)", " "), (r"(?:붙어|연결돼|연결되어|접속해)\s?있는|접속\s?중인|(?<![가-힣])붙은(?=\s)|연결된", "접속"),
    (r"초기값|처음\s?(?:상태|값|설정)(?:으로|로)?|공장\s?출하\s?(?:상태|값)", "초기화"), (r"(?:설정을?\s?)?(?:바꾼|변경한|고친|건드린)\s?(?:사람|놈|범인|이력|기록)|누가\s?(?:설정을?\s?)?(?:바꿨|변경|고쳤|건드렸|무슨\s?명령을?\s?쳤)[가-힣]*", "누가쳤나"), (r"타임\s?아웃|시간\s?초과|(?:\d+분\s?)?쓰지\s?않으면\s?끊기|자동\s?로그아웃", "자동끊김"),
    (r"펌웨어(?!\s?(?:올|업))|소프트웨어\s?버전|os\s?버전", "버전"), (r"(?<![가-힣])(?:한눈에|한꺼번에|얼마나|쓰는지|누구인지|누군지|어제|그제|방금|제발|빨리)(?![가-힣])", " "), (r"(?<=[가-힣A-Za-z0-9])(?:이랑|랑|하고)(?=\s)", " "),
    # 표에는 개념 이름이 영어로 적혀 있음. 우리말로 물어도 같은 말로 찾게 함
    (r"이웃|네이버|\bneighbou?rs?\b", "neighbor"), (r"신뢰\s?지점|\btrust-?points?\b", "trustpoint"), (r"라우트\s?맵|\broute-maps?\b", "routemap"), (r"커뮤니티|\bcommunit(?:y|ies)\b", "community"), (r"메트릭|\bmetrics?\b", "metric"), (r"트랩|\btraps?\b", "trap"),
    (r"가상\s?전선|슈도\s?와이어|\bpseudo-?wires?\b", "pseudowire"), (r"루프백|\bloopback\d*\b", "loopback"), (r"다음\s?홉|넥스트\s?홉|\bnext-?hops?\b", "nexthop"), (r"프리픽스|\bprefix(?:es)?\b", "prefix"), (r"트렁크|\btrunk\b", "trunk"), (r"라벨|레이블|\blabels?\b", "label"), (r"반사기|리플렉터|\breflectors?\b", "reflector"),
    (r"텔넷|\btelnet\b", "telnet"), (r"(?<![가-힣])길(?=\s|$|을|로|은|과|의|에|마다|도)", "경로"))]
_VERB = {"change", "add", "바꾸기", "설정", "정하", "하기", "지정", "넣기", "입력", "적용", "구성", "세팅", "셋팅", "이름", "번호", "주소", "정보", "상태", "네트", "트워", "워크"}      # 표에는 '포트 설명' 처럼 적혀 있어, 이런 말은 있으면 좋고 없어도 그만
_SEEQ = re.compile(r"는지|있나|확인|조회|보는|보기|보려|볼\s*때|보고|상태|점검|목록|체크|찾[기는아]|얼마|몇|누가|\bshow\b|\bdisplay\b", re.I)
_SETQ = re.compile(r"바꾸|바꿔|변경|설정|구성|만들|만드|추가|생성|등록|넣|지우|삭제|제거|빼|켜|끄|꺼|내리|살리|막[는기아]|허용|열어|여는|걸[기어]|적용|저장|되돌|롤백|원복|재부팅|재시작|종료|끊|초기화|예약|업그레이드|설치|백업|복사|넘기|묶|고정|비교|늘리|늘려|옮기")


def _syn(s: str) -> str:
    for rx, c in _SYN:
        s = rx.sub(f" {c} ", s)
    return s


def _tok(s: str) -> list[str]:
    return K.qtoks(_syn(s))


def _prep(o: dict) -> None:
    if o["ready"]:
        return
    for t in o["topics"].values():
        t["head"], t["wide"] = frozenset(_tok(t["title"])) | {t["id"]}, frozenset(_tok(t["words"]))
        for r in t["rows"]:
            a, b = _tok(r.desc), _tok(re.sub(r"<[^<>]*>", " ", re.sub(r"(?<=[a-z])-(?=[a-z])", " ", r.cmd)) + " " + r.cmd)
            r.dt = frozenset(a) | frozenset(b)
            r.tf = (frozenset(a), frozenset(b), len(set(a)))
    df = Counter()
    for r in o["rows"]:
        df.update(r.dt)
    o["df"], o["ready"] = df, True


def _want(q: str) -> list[str]:
    q = re.sub(r"(?:옆|이웃|상대|붙은|연결된|연결되어\s*있는)\s*(?:장비|스위치)", "옆장비", q)
    q = re.sub(r"(?<![\w.])(?:ws-)?c?(?:2960|3560|3650|3750|3850|4500|6500|9200|9300|9400|9500|9600|9800)[a-z]{0,2}(?![\w.])", " ", q, flags=re.I)      # 모델 번호는 찾는 말이 아님
    a = _SEEW.sub(" ", _ACT.sub(" ", q))
    b = _DEV.sub(" ", a)      # '스위치 재부팅 예약' 의 스위치는 찾는 말이 아님
    t = lambda x: [w for w in dict.fromkeys(_tok(x)) if len(w) > 1 or w.isdigit()]
    tb = t(b)
    if not b.strip():
        return []
    return tb if any(w not in _VERB for w in tb) else t(a)


_DEV = re.compile(r"^\s*(?:스위치|라우터|방화벽|서버|피시|컴퓨터|노트북|pc)(?:에서|의|를|을|가|이|에)?(?=\s|$)", re.I)


_SEEW = re.compile(r"확인\S*|조회\S*|(?<![가-힣])(?:보는|보기|보려\S*|볼|보고|봐\S*|체크(?!포인트)\S*|점검\S*|상태\S*|현황\S*|목록\S*|정보\S*)")


MULTI = {"db", "bmc", "web", "tools", "auto", "cloud", "ucs"}      # 여러 제품을 묶은 표


def seek(q: str, os_: list[str], k: int = 8, name: str = "") -> list[tuple[float, float, Row]]:
    """하고 싶은 일 → 명령. (점수 0~1 남짓, 질문 낱말이 얼마나 담겼나, 줄)"""
    qt = _want(q)
    if not qt:
        return []
    see, put = bool(_SEEQ.search(q)), bool(_SETQ.search(q))
    B, out = BOOK.load(), []
    lite = {"pod", "컨테", "테이", "이너"} if os_[0] in ("docker", "k8s") and len(qt) > 3 - (os_[0] == "k8s") * 2 else set()      # 도커에서 '컨테이너 로그' 의 중심은 로그
    ways = BOOK.alike([w for w in qt if w not in lite] or qt)
    for i in os_:
        o = B[i]
        _prep(o)
        N = len(o["rows"])
        val = {w: (math.log(1 + N / (1 + o["df"].get(w, 0))) ** 0.6) * (1.35 if w[0] < "가" else 0.8) * (0.22 if w in _VERB else 0.3 if w in lite else 1.0) for w in qt}
        tot = sum(val.values())
        qs = set(qt)
        pn = {t["id"]: 0.25 if any(x in name.lower() and re.search(re.escape(x), t["title"] + " " + t["id"], re.I) for x in re.findall(r"[a-z]{3,}", (t["title"] + " " + t["id"]).lower())) else 0.0 for t in o["topics"].values()} if i in MULTI and name else {}
        for r in o["rows"]:
            a, b, n = r.tf
            t = o["topics"][r.tid]
            c = sum(v * (1.0 if w in a else 0.92 if w in b else 0.66 if w in t["head"] else 0.4 if w in t["wide"] else 0.0) for w, v in val.items()) / tot
            way = ways.get(r.key, 0.0) if r.key else 0.0
            if (c < 0.3 or not qs & r.dt) and way < 0.45:
                continue
            e = len(a - qs) / (n + 2)      # 설명에 묻지 않은 말이 많을수록 뒤로
            look = not r.mode and bool(SEE.search(r.cmd))
            s = c - 0.16 * e + (0.06 if r.key else 0) + (0.06 if any(w in qs for w, _ in r.w[1:4]) else 0) - 0.0003 * (r.at - t["rows"][0].at)
            s, c = max(s, 1.12 * way) + pn.get(r.tid, 0.0) - (0.1 if i != os_[0] else 0), max(c, way)
            if see and not put and r.warn:      # '부팅 이미지 확인' 에 지우는 명령을 내지 않음
                s -= 0.35
            if see != put or see:
                s += 0.1 if look == (see and not put) else (-0.25 if r.mode else -0.06) if see and not put else 0.0
            out.append((s, c, r))
    out.sort(key=lambda x: -x[0])
    return out[:k]


# ---------------------------------------------------------------- 글로
def _one(r: Row) -> str:
    """명령만. 설명은 바로 아래에 자세히 나올 때"""
    return f"`{r.cmd}` :: "


def _d(r: Row) -> str:
    tag = ("[!]" if r.warn else "") + (f"[{MODE[r.mode][0]}]" if r.mode and r.mode != "c" else "")
    return f"`{r.cmd}` :: {tag + ' ' if tag else ''}{r.desc}"


def same(r: Row, only: list[str] | None = None) -> list[Row]:
    """다른 장비에서 같은 일을 하는 명령"""
    if not r.key:
        return []
    out = [o["key"][r.key] for i, o in BOOK.load().items() if i != r.os and r.key in o["key"] and (not only or i in only)]
    return out


_VAGUE = re.compile(r"^(?:상태를 확인|상태를 자세히 봄|지금 (?:값|설정)을 확인|쌓인 기록이나 상태를 비움|작업을 실행)")
_PIPE = re.compile(r"\s\|\s+(include|inc|i|exclude|exc|section|sec|begin|match|grep|find|last|tail|except|findstr|count|no-more|head)\b\s*(.*)$", re.I)
_SAW: dict = {}


def see(os_: str, cmd: str) -> str:
    """확인하는 명령 한 줄이 무엇을 보여 주는지. 명령 풀이(lines)에 있으면 그것, 없으면 사전에서 같은 명령의 뜻. 모르면 빈 글"""
    k = (os_, cmd, G.BOOK.sig, BOOK.stamp)
    if k in _SAW:
        return _SAW[k]
    a = cmd.strip()
    m = _PIPE.search(a)
    b = a[:m.start()].strip() if m else a
    if m and " | " in b:
        b = b.split(" | ")[0].strip()
    g = G.line(os_, b) or G.line(os_, a)
    if g and _VAGUE.match(g):
        g = ""
    if not g:
        r = lookup(b.split(), [os_])
        g = re.sub(r"\s*\([^()]{1,30}\)$", "", meaning(r[0][1])) if r and r[0][0] >= 0.9 else ""
    if g and m:
        w, v = m[1].lower(), m[2].strip().strip('"')
        v = ", ".join(x.strip() for x in v.split("|") if x.strip())[:60]
        g = re.sub(r"[.\s]+$", "", g)
        if w in ("last", "tail"):
            g += f". 마지막 {re.sub(r'[^0-9]', '', v) or '몇'}줄만"
        elif w == "head":
            g += ". 앞부분만"
        elif v and w in ("exclude", "exc", "except"):
            g += f". {v} 줄은 빼고 봄"
        elif v and w in ("section", "sec", "begin"):
            g += f". {v} 부분만 봄"
        elif v:
            g += f". {v} {G.josa(v, '이')} 든 줄만 봄"
    if len(_SAW) > 5000:
        _SAW.clear()
    _SAW[k] = g
    return g


def _table(L: list[Row]) -> str:
    B = BOOK.os
    cell = lambda r: "`" + r.cmd.replace("|", "¦") + "`"
    return "\n".join(["| 장비 | 명령 |", "|---|---|"] + [f"| {short(r.os)} | {cell(r)} |" for r in L]) if B else ""


def short(i: str) -> str:
    return re.sub(r"\(([^)]*)\)$", r" (\1)", BOOK.os[i]["name"]) if len(BOOK.os[i]["name"]) < 26 else re.sub(r"\(.*", "", BOOK.os[i]["name"])


def effect(r: Row) -> str:
    if r.warn:
        return "조심하세요. 통신이 끊기거나, 되돌리기 어렵거나, 넓게 바뀔 수 있는 명령입니다. 작업 시간에, 지금 설정을 저장해 둔 뒤에 치세요."
    if r.mode:
        base = "설정을 바꿉니다. "
        if r.os in FAM_NO:
            base += FAM_NO[r.os] + "."
        elif r.os in CISCOISH:
            base += "앞의 no 를 빼면 반대로 됩니다." if r.cmd.startswith("no ") else "보통 앞에 no 를 붙이면 되돌려집니다."
        return base.strip()
    if SEE.search(r.cmd) and not re.search(r"\b(?:clear|delete|remove|reset)\b", r.cmd):
        return "보거나 시험하는 명령이라 설정은 바뀌지 않습니다."
    return "실행하면 바로 동작합니다. 설정 파일의 내용이 바뀌는 명령인지 설명을 먼저 확인하세요." if r.os in CISCOISH else "실행하면 바로 동작합니다."


def where(r: Row) -> str:
    o = BOOK.os[r.os]
    if not r.mode:
        return {"junos": "운영 모드(> 화면)", "srx": "운영 모드(> 화면)", "panos": "운영 모드(> 화면)", "huawei": "사용자 모드(< > 화면)나 설정 모드", "h3c": "사용자 모드(< > 화면)나 설정 모드"}.get(r.os, "관리자 모드(# 화면)" if r.os in CISCOISH else "")
    enter = None if r.os == "fortios" else o["key"].get("cfg.enter") or (BOOK.os.get(KIN.get(r.os, "")) or {"key": {}})["key"].get("cfg.enter")
    a, b = MODE[r.mode]
    path = [f"`{enter.cmd}`"] if enter else []
    if b and r.mode != "c" and (r.os in CISCOISH or r.os == "fortios" or r.mode in ("vty", "if", "vlan", "luser")):
        path += [f"`{x}`" for x in b.split(" → ")]
    return a + (" (" + " → ".join(path) + " 뒤)" if path else "")


def meaning(r: Row) -> str:
    """'이름', '켜기' 처럼 표에 짧게 적힌 뜻은 사람들이 부르는 말로 풀어 줌"""
    if len(r.desc) > 6:
        return r.desc
    w = BOOK.calls.get(r.key, "").split(" / ")[0]
    if w:
        return w if r.desc.lower() in w.lower() else f"{r.desc} ({w})" if w.lower() not in r.desc.lower() else r.desc
    return r.desc if len(r.desc) > 3 else f"{r.desc} ({r.topic})"


def explain(r: Row, typed: str = "", more: list[Row] | None = None) -> str:
    L = [f"**하는 일:** {meaning(r)}", f"**장비:** {BOOK.os[r.os]['name']}"]
    if w := where(r):
        L.append(f"**치는 곳:** {w}")
    L.append(f"**영향:** {effect(r)}" + (f" {KEEP[r.os]}." if r.mode and r.os in KEEP else ""))
    if t := BOOK.notes.get(r.key):        # 언제 쓰는지, 결과에서 무엇을 보는지
        L.append(f"**알아 둘 것:** {t}")
    return "\n".join(f"- {x}" for x in L) + (("\n#### 이어지는 명령\n" + "\n".join(_d(x) for x in more)) if more else "")


def _others(r: Row, n: int = 8) -> str:
    S = same(r)
    if not S:
        return ""
    return "\n#### 다른 장비에서 같은 일\n" + _table(S[:n])


def _kids(r: Row, n: int = 6) -> list[Row]:
    """이 명령에 낱말을 더 붙인 것과, 같은 주제에서 바로 옆에 있는 것"""
    o = BOOK.os[r.os]
    a = [x for x in o["rows"] if x is not r and x.cmd.startswith(r.cmd + " ")]
    near = sorted((x for x in o["topics"][r.tid]["rows"] if x is not r and x not in a), key=lambda x: (abs(x.at - r.at), x.at))
    return (a[:n] + near)[:n]


def topic_md(L: list[Row]) -> str:
    G: list = [("확인", []), ("설정", []), ("실행", [])]
    for r in L:
        G[1 if r.mode else 0 if SEE.search(r.cmd) else 2][1].append(r)
    if not G[1][1] and not G[0][1]:
        return "\n".join(_d(r) for r in L)
    return "\n".join(f"#### {a}\n" + "\n".join(_d(r) for r in b) for a, b in G if b)


BASIC = ("cfg.enter", "sys.config", "sys.save", "sys.version", "sys.cpu", "if.brief", "if.status", "if.detail", "vlan.list", "mac.show", "arp.show", "lldp.show", "route.show", "acl.show", "fw.sess", "ha.show", "sys.log", "net.ping", "svc.status", "vm.list", "cfg.diff", "cfg.rollback")


def _chip(i: str, t: dict) -> dict:
    return {"t": f"{t['title']} {len(t['rows'])}", "q": f"{BOOK.os[i]['al'][0]} {t['title']} 명령어"}


def _ans(title: str, md: str, opts: list, rows: list[Row], kind: str, **k) -> dict:
    return {"title": title, "md": md, "opts": opts, "rows": rows, "kind": kind, **k}


def detail(r: Row, near: list[Row]) -> dict:
    """명령 하나를 답으로: 뜻, 치는 곳, 영향, 다른 장비, 비슷한 명령"""
    md = _one(r) + "\n" + explain(r) + _others(r) + ("\n#### 비슷한 명령\n" + "\n".join(_d(x) for x in near) if near else "")
    return _ans(f"{short(r.os)}: {meaning(r).split('. ')[0]}", md, [_chip(r.os, BOOK.os[r.os]["topics"][r.tid])], [r, *near], "act")


def chosen(a: dict, n: int) -> dict:
    """모델이 후보에서 고른 명령을 앞으로"""
    L = a["rows"]
    return {**a, **detail(L[n - 1], L[:n - 1] + L[n:])}


def overview(i: str) -> dict:
    o = BOOK.os[i]
    b = [o["key"][k] for k in BASIC if k in o["key"] and not (k in ("sys.save", "sys.config") and i in ("linux", "esxi", "docker", "k8s", "auto", "windows"))][:14] or o["rows"][:12]
    md = f"명령 {len(o['rows'])}개를 주제 {len(o['topics'])}개로 나눠 두었습니다. 먼저 많이 쓰는 것부터 보여 드리고, 나머지는 아래에서 주제를 누르세요.\n" + "\n".join(_d(r) for r in b)
    return _ans(f"{o['name']} 명령어", md, [_chip(i, t) for t in o["topics"].values()], b, "os")


def everything() -> dict:
    B = BOOK.load()
    n = sum(len(o["rows"]) for o in B.values())
    md = f"장비와 시스템 {len(B)}종, 명령 {n:,}개를 정리해 두었습니다. 장비를 누르거나 이렇게 물어보세요.\n- 넥서스 vPC 명령어\n- 주니퍼에서 포트 설명 바꾸는 명령\n- show vlan brief 를 화웨이로\n- 시스코와 아리스타 VLAN 명령어 비교"
    return _ans("명령어 사전", md, [{"t": f"{short(i)} {len(o['rows'])}", "q": f"{o['al'][0]} 명령어"} for i, o in B.items()], [], "all")


def _topic(q: str, i: str) -> dict | None:
    """장비 안에서 주제 하나를 통째로 물었나 ('vPC 명령어'). 여러 가지를 묶은 주제에서 하나만 물었으면 아님"""
    o = BOOK.os[i]
    _prep(o)
    ws = set(_want(_EACH.sub(" ", q))) - {"설정", "구성", "config"}
    doing = bool(_SEEQ.search(q))
    if not ws or _SETQ.search(re.sub(r"설정|구성", " ", q)):
        return None
    best = None
    for t in o["topics"].values():
        ti = set(_tok(re.sub(r"\([^)]*\)", " ", t["title"])))
        v = 1.0 if ws == {t["id"]} else len(ws & ti) / len(ti) if ti and ws <= t["head"] else 0
        if v >= (0.95 if doing else 0.45) and (not best or v > best[0]):
            best = (v, t)
    return best[1] if best else None


def _only(L0: list[Row], q: str) -> tuple[list[Row] | None, str]:
    """'vlan 확인 명령어' 처럼 확인만, 설정만 물었을 때"""
    see, cfg = bool(re.search(r"확인|조회|상태|보는|점검|\bshow\b|\bdisplay\b", q, re.I)), bool(re.search(r"설정|구성|config", q, re.I))
    if see == cfg:
        return None, ""
    has = any(r.mode for r in L0)
    L = [r for r in L0 if (not r.mode and bool(SEE.search(r.cmd)) if see else bool(r.mode) if has else not SEE.search(r.cmd))]
    return (L, " 확인" if see else " 설정") if len(L) >= 2 else (None, "")


def about(q: str, i: str) -> list[Row]:
    """주제로 묶여 있지 않은 낱말 하나('cpu', 'mlag', 'ntp')가 들어간 명령 모두"""
    o = BOOK.os[i]
    _prep(o)
    a = _SEEW.sub(" ", _ACT.sub(" ", _EACH.sub(" ", re.sub(r"설정|구성", " ", q))))
    ws = set(_want(a))
    return sorted((r for r in o["rows"] if ws <= r.dt), key=lambda r: not ws <= r.tf[1]) if ws and (len(a.split()) == 1 or len(ws) == 1) and not _SETQ.search(a) and not _SEEQ.search(q) else []


def compare(a: str, b: str, q: str) -> dict | None:
    """두 장비의 명령을 나란히"""
    A_, B_ = BOOK.os[a], BOOK.os[b]
    t = _topic(q, a)
    t2 = None if t else _topic(q, b)
    ks = [r.key for r in (t or t2)["rows"] if r.key] if t or t2 else [r.key for r in A_["rows"] if r.key]
    ks = [k for k in ks if k in A_["key"] and k in B_["key"]]
    if len(ks) < 2:
        return None
    if not (t or t2):
        ks = [k for k in BASIC if k in ks] + [k for k in ks if k not in BASIC]
    c = lambda r: "`" + r.cmd.replace("|", "¦") + "`"
    md = "\n".join([f"| 하는 일 | {short(a)} | {short(b)} |", "|---|---|---|"] + [f"| {A_['key'][k].desc.split('. ')[0]} | {c(A_['key'][k])} | {c(B_['key'][k])} |" for k in ks[:30]])
    tt = f"{(t or t2)['title']} " if t or t2 else ""
    return _ans(f"{tt}명령어 비교: {short(a)}, {short(b)}", md, [_chip(a, t)] if t else [{"t": short(x), "q": f"{BOOK.os[x]['al'][0]} 명령어"} for x in (a, b)], [], "cmp")


def across(r: Row) -> dict:
    return _ans(f"장비별 명령: {r.desc.split('. ')[0]}", _table([r] + same(r)), [], [r], "each")


# ---------------------------------------------------------------- 질문 하나에 답 하나
_REST = re.compile(r"(?<![가-힣])(?:이|가|은|는|을|를|의|에|에서|에서는|에선|에서의|로|으로|도|란|이란|라는|이라는|라고|이라고|와|과|랑|이랑|하고|치면|쳤을|쳤는데|입력하면|실행하면|돼\S*|되\S*|괜찮\S*|안전\S*|위험\S*|하는\s*일|역할\S*|뜻\S*|의미\S*|용도\S*|영향\S*|끊\S*|장애\S*\s*나\S*|언제|왜|무엇|뭔\S*|뭐\S*|똑같은\S*|같은\S*|거\S*|건\S*|것\S*|해당\S*|비슷한\S*|대응\S*|바꾸\S*|바꿔\S*|변환\S*|번역\S*|버전\S*|스위치\S*|방화벽\S*|서버\S*|하면|하는\S*|하나\S*|인가\S*|이야|야|요|좀|자세히\S*|간단히|무슨|어떤|쪽)(?![가-힣A-Za-z0-9])")


def _left(q: str) -> str:
    return re.sub(r"[^가-힣A-Za-z0-9]+", "", _REST.sub(" ", _REST.sub(" ", _ACT.sub(" ", q))))


_ABOUT = re.compile(r"^\s*([a-z][\x21-\x7e]*(?: [\x21-\x7e]+){1,14}?)\s*(?:(?:이건|이거|이게|요건|이 ?명령어?)(?:은|는|이)?|은|는|가|이)?\s*(?:뭐|뭘|무엇을?|무슨|어떤)\s?(?:보는|하는|볼|할)?\s?(?:거|것|건|때|명령|뜻)?[가-힣 ]{0,12}[?.!\s]*$", re.I)
_BUT = re.compile(r"(?<!\S)\S{1,20} (?:말고|아니고|대신) ")


def _tidy(q: str) -> str:
    """'show … 이건 뭐 보는 거야' 는 그 명령을 물은 것, 'FMC 말고 FTD 에서' 는 FTD 를 물은 것"""
    if len(q) > 200:
        return q
    if (m := _ABOUT.match(q)) and len(m[1].split()) > 1:
        return m[1] + " 가 뭐야"
    return _BUT.sub("", q, count=1) if _BUT.sub("", q, count=1).strip() else q


def _two(q: str, hint: str) -> dict | None:
    """'부팅 이미지 확인하고 업그레이드 미리 점검하는 명령' 처럼 두 가지를 함께 물으면 하나씩 찾아 나란히"""
    m = re.fullmatch(r"(.{4,60}?)(?:하고|고|이랑|랑) (.{4,60})", q.strip())
    if not m or not (ASK.search(q) or _SOFT.search(q) or re.search(r"[가-힣]기\s*[?.!]*$", q)) or K.DIFF.search(q) or literal(q):
        return None
    os_, _ = which(q)
    if len(os_) > 1:
        return None
    i = os_ or which(hint)[0][:1] or ["iosxe"]
    got = []
    for x in (m[1] + "기", m[2]):
        S = [y for y in seek(which(x)[1] if os_ else x, i[:1], 6) if y[1] >= (0.6 if ASK.search(q) else 0.8) and not (y[2].warn and (not _SETQ.search(x) or re.search(r'미리|점검|확인|보', x)))]
        if not S or not (_SEEQ.search(x) or _SETQ.search(x)):
            return None
        got.append([S[0][2], *(y[2] for y in S[1:3] if y[0] > S[0][0] - 0.12)])
    if got[0][0].cmd == got[1][0].cmd:
        return None
    L = [r for g in got for r in g]
    md = "\n".join(f"#### {k}. {x.strip()}\n" + "\n".join(_d(r) for r in g) for k, (x, g) in enumerate(zip((m[1] + "하기", re.sub(r"\s*(?:하는 )?명령\S*.*$", "", m[2])), got), 1))
    return _ans(f"명령 두 가지: {short(i[0])}", md, [_chip(r.os, BOOK.os[r.os]["topics"][r.tid]) for r in (got[0][0], got[1][0])], L, "two", sure=True, named=bool(os_), cover=1.0, ask=True)


def answer(q: str, hint: str = "") -> dict | None:
    """자주 쓰는 명령 사전에서 먼저 찾고, 없거나 덜 맞으면 공식 참고서의 명령 색인에서"""
    BOOK.load()
    q = _tidy(K.chat(q))
    return _two(q, hint) or _more(q, hint, _answer(q, hint))


def _row(e: CR.Ent) -> Row:
    return Row(os=e.os, tid="", topic="", mode="", cmd=e.cmd, desc=e.desc, warn=e.warn, key="", w=words(e.cmd), at=0, tf=None, dt=None)


def _rare(e: CR.Ent, L: list[CR.Ent], sure: bool) -> dict:
    """색인의 명령 하나"""
    n = max(2, len(e.w) - 1)
    sib = [x for _, x in zip(range(6), (x for x in CR.IX.first.get(e.w[0], []) if x.os == e.os and x is not e and x.w != e.w and x.w[:n] == e.w[:n]))]
    own = [x for x in CR.IX.first.get(e.w[0], []) if x.os == e.os and x is not e and x.w == e.w and (x.mode, x.desc) != (e.mode, e.desc)][:4]      # 이름은 같고 치는 자리가 다른 것
    oth = [i for i in dict.fromkeys(x.os for x in L if x.w == e.w) if i != e.os]
    md = f"`{e.cmd}` :: \n- **하는 일:** {e.desc}\n- **장비:** {BOOK.os[e.os]['name']}\n- **치는 곳:** {CR.place(e)}"
    md += "\n- **영향:** 조심하세요. 장비가 느려지거나 통신이 끊기거나 되돌리기 어려울 수 있는 명령입니다." if e.warn else ""
    md += f"\n- **이름이 같은 명령이 있는 장비:** {', '.join(short(i) for i in oth[:6])}" if oth else ""
    md += "" if e.hand else "\n\n" + CR.NOTE
    md += "\n#### 이름은 같고 치는 자리가 다른 명령\n" + "\n".join(CR.line(x) for x in own) if own else ""
    md += "\n#### 비슷한 명령\n" + "\n".join(CR.line(x) for x in sib) if sib else ""
    return _ans(e.cmd, md, [], [_row(e)], "one", sure=sure, ref=CR.ref(e), rare=True, named=True, cover=1.0)


def _more(q: str, hint: str, a: dict | None) -> dict | None:
    if len(q) > 200:
        return a
    q = K.chat(q)
    os_, rest = which(q)
    # 1) 명령을 그대로 적음: 사전의 명령보다 낱말이 더 맞는 것이 색인에 있을 때만
    near = not a or a["kind"] in ("one", "near")
    for m in re.finditer(r"[\x21-\x7e]+(?: [\x21-\x7e]+){0,11}", q):
        T = [re.sub(r"^[`'\"(]+|[`'\",.?!)]+$", "", t) for t in m[0].split()]
        T = [SHORT.get(t.lower(), t) if k == 0 else t for k, t in enumerate(T) if t and not _TAIL.match(t)]
        if not T or len(_left(which(q[:m.start()] + " " + q[m.end():])[1])) > 1:
            continue
        for s in range(min(3, len(T))):
            if s and which(" ".join(T[:s]))[1].strip():      # 앞의 낱말은 장비 이름일 때만 건너뜀
                break
            X = [t.lower() for t in T[s:]]
            named = bool(os_) and (s > 0 or m.start() > 0) and ("-" in X[0] or not re.search("명령|커맨드", q))
            if len(X) == 1 and not (named or "-" in X[0] and len(X[0]) >= 7 and not a):
                continue
            L = CR.exact(T[s:], os_)
            if not L or os_ and L[0].os not in os_ and a:
                continue
            e, full = L[0], list(L[0].w) == X
            top = a["rows"][0] if a and a["rows"] else None
            if top and a["kind"] in ("one", "near", "about") and (set(X) <= set(top.cmd.lower().split()) if full else fit(_join(T[s:]), top.w)[1] >= len(e.w)):
                return a
            if len(X) == 1 and (not full or a and a["sure"]) or not near and not (full and (len(X) > 2 or CR.EXEC.match(e.cmd) or "-" in e.cmd)):
                continue
            return _rare(e, L, len(X) > 1 or "-" in X[0])
        if near:
            L, cut = (CR.starts(T, os_), "") if len(T) > 1 and not (a and a["sure"]) else ([], "")
            if not L and len(T) > 4 and not (a and a["sure"]) and (L := CR.starts(T[:-1], os_)):      # 마지막 낱말만 다름
                cut, T = f"`{' '.join(T)[:120]}` 와 똑같은 명령은 사전과 참고서 색인에 없습니다. ", T[:-1]
            if L and len(_left(which(q[:m.start()] + " " + q[m.end():])[1])) <= 1:
                md = cut + f"`{' '.join(T)}` 로 시작하는 명령이 {short(L[0].os)} 공식 명령 참고서에 {len(L)}개 있습니다." + (" 그중 40개입니다. 뒤를 더 적으면 줄어듭니다." if len(L) > 40 else "") + "\n" + "\n".join(CR.line(x) for x in L[:40]) + ("" if all(x.hand for x in L[:40]) else "\n\n" + CR.NOTE)
                return _ans(f"{' '.join(T)} 로 시작하는 명령", md, [], [_row(x) for x in L[:20]], "rare", sure=True, ref=CR.ref(L[0]), rare=True)
    # 2) 하고 싶은 일이나 기술 이름
    rare = bool(CR.RARE.search(q))
    if not (rare or ASK.search(q)) or len(os_) != 1 or os_[0] not in CR.IX.load():
        return a
    ws = _want(re.sub(r"설정|구성|전부|모두", " ", CR.RARE.sub(" ", rest)))
    if not ws:
        return a
    S = CR.search(ws, os_[0], _tok)
    if not S or len(ws) > 6:
        return a
    w = " ".join(re.findall(r"[A-Za-z0-9가-힣+/.-]+", _SEEW.sub(" ", _ACT.sub(" ", CR.RARE.sub(" ", rest)))))[:40].strip() or short(os_[0])
    eng = any(x[0] < "가" for x in ws)      # 우리말로만 물으면 이름 풀이와 낱말이 우연히 겹치기 쉬움
    if a and (a.get("sure") or not eng and a.get("cover", 1) >= 0.6) and not rare:
        return {**a, "opts": [*a["opts"], {"t": f"드문 명령 {len(S)}개 더", "q": f"{BOOK.os[os_[0]]['al'][0]} {w} 드문 명령"}]} if a["kind"] in ("topic", "about", "act") and len(S) >= 2 else a
    L = [e for _, e in S[:60]]
    md = f"{short(os_[0])} 공식 명령 참고서에서 찾은 명령 {len(S) if len(S) < 200 else '200개가 넘'}{'개' if len(S) < 200 else '음'}입니다." + (" 가까운 것부터 60개만 보여 드립니다. 낱말을 더 적으면 줄어듭니다." if len(S) > 60 else "") + "\n" + "\n".join(CR.line(e) for e in L) + ("" if all(e.hand for e in L) else "\n\n" + CR.NOTE)
    return _ans(f"{w} 드문 명령: {short(os_[0])}", md, [], [_row(e) for e in L[:20]], "rare", sure=rare or not a and eng, ref=CR.ref(L[0]), rare=True, **({} if rare or eng else {"weak": True, "named": True, "cover": 0.8}))


def warm() -> None:
    """많이 묻는 장비의 색인은 켤 때 미리 낱말로 나눠 둠. 처음 묻는 사람이 기다리지 않게"""
    for i in ("iosxe", "nxos", "iosxr", "asa"):
        CR.IX.words(i, _tok)


def _answer(q: str, hint: str = "") -> dict | None:
    """명령어 질문이면 답, 아니면 None. sure: 카드보다 먼저 낼 만큼 확실한가"""
    BOOK.load()
    q = K.chat(q)
    if len(q) > 200:
        return None
    os_, rest = which(q)
    # 1) 명령이 그대로 적혀 있음
    best = None
    for T, a, b in literal(q):
        one = len(T) == 1
        if len(T) <= 2 and (T[0] in _FIRST[3] or one) and re.search(r"[가-힣]", q):      # 'ip sla 명령어', 'vpc peer-link 가 끊기면': 명령이 아니라 기술 이름
            if ASK.search(q) or not os_ or not any(len(r.w) == len(T) and all(_same(t, *x) for t, x in zip(_join(T), r.w)) for i in os_ for r in BOOK.os[i]["rows"]):
                if T[0] in _FIRST[3]:
                    continue
            else:
                one = False
        if one and (T[0] not in _firsts()[1] or not (ASK.search(q) or os_ or (len(T[0]) >= 6 and not K.guide(q, K.IDX.items)[0]))):
            continue
        inside = {i for i, x, rx in _names() if rx.search(q[a:b])}      # 'docker ps' 의 docker 는 장비 이름이자 명령
        ext, r2 = which(q[:a] + " \0 " + q[b:])
        src = ext if ext else [i for i in BOOK.os if i in inside]
        L = lookup(T, src)
        if not L or L[0][0] < 0.5:
            L2 = lookup(T, [])
            L = L2 if L2 and (not L or L2[0][0] > L[0][0]) else L
        else:
            L2 = lookup(T, []) if ext else []
            if L2 and L2[0][1].os not in ext and L2[0][0] > L[0][0] + 0.08:      # 'show vlan brief 를 주니퍼로': 이름을 댄 장비가 아니라 다른 장비의 명령
                L = L2
        if L and (not best or L[0][0] * min(3, len(T)) ** 0.3 > best[0]):
            best = (L[0][0] * min(3, len(T)) ** 0.3, L, T, ext, r2)
    if best:
        _, L, T, ext, r2 = best
        left = _left(_EACH.sub(" ", r2.replace("\0", " ")))
        v, r = L[0]
        full = fit(_join(T), r.w)[1] == len(T)
        if not READ.search(r2) and len(left) <= 1 and (full or v >= 0.62):
            to = [i for i in ext if i != r.os]
            r0 = r
            if to:      # 다른 장비의 명령으로 바꿔 달라는 말
                own = next((x for s, x in lookup(T, [])[:12] if x.os not in to and x.key and s > 0.75), None)
                here = next((x for s, x in lookup(T, to)[:3] if x.os in to and s > 0.85), None)
                if here and len(to) == 1 and not re.search(r"(?<![가-힣])(?:로|으로|버전|바꿔|변환)", r2):
                    r0 = here
                    to = []
                elif own:
                    r0 = own
            if to:
                S = same(r0, to) or same(r0, [KIN[i] for i in to if i in KIN])
                if S:
                    md = f"`{r0.cmd}` 와 같은 일을 하는 명령입니다.\n" + "\n".join((f"#### {BOOK.os[x.os]['name']}\n" if len(S) > 1 else "") + (_d(x) if len(S) > 1 else _one(x)) for x in S) + "\n" + (explain(S[0]) if len(S) == 1 else "")
                    return _ans(f"{short(r0.os)} → {', '.join(short(x.os) for x in S)}", md + _others(S[0]), [_chip(S[0].os, BOOK.os[S[0].os]["topics"][S[0].tid])], S, "to", sure=True)
                t = BOOK.os[to[0]]["topics"].get(r0.tid)
                md = f"`{r0.cmd}` 와 딱 맞는 {BOOK.os[to[0]]['name']} 명령은 사전에 적어 두지 않았습니다."
                return _ans(f"{short(to[0])} 에서 찾기", md + ("\n같은 주제의 명령입니다.\n" + topic_md(t["rows"]) if t else ""), [_chip(to[0], t)] if t else [], t["rows"] if t else [], "to", sure=bool(t))
            o = BOOK.os[r0.os]
            alt = [x for s, x in L[1:6] if x.os == r0.os and s > v - 0.06 and x is not r0][:5] if not full or v < 0.9 else []
            head = "" if v >= 0.86 or full else f"`{' '.join(T)}` 와 똑같은 명령은 사전에 없습니다. 가장 가까운 명령입니다.\n"
            seen = {r0.os}
            tw = [x for s, x in L if s > v - 0.05 and x.os not in seen and not seen.add(x.os) and x.w == r0.w]      # 여러 장비에 똑같은 명령
            md = head + _one(r0) + "\n" + explain(r0) + (f"\n- **똑같이 쓰는 장비:** {', '.join(short(x.os) for x in tw[:8])}" if tw and not ext else "") + _others(r0)
            kids = alt or _kids(r0)
            if kids:
                md += "\n#### " + ("이 명령일 수도 있어요" if alt else "함께 쓰는 명령") + "\n" + "\n".join(_d(x) for x in kids)
            return _ans(f"{r0.cmd}", md, [_chip(r0.os, o["topics"][r0.tid]), {"t": f"{short(r0.os)} 전체 명령어", "q": f"{o['al'][0]} 명령어"}], [r0], "one", sure=full or v >= 0.8)
    ask = bool(ASK.search(q))
    if ask:      # 화면의 주제 단추: 장비 이름과 주제 제목을 그대로 적은 질문
        for i in os_:
            q1 = re.sub(r"^" + re.escape(BOOK.os[i]["al"][0]) + r"\s+", "", q.lower())
            t = next((t for t in BOOK.os[i]["topics"].values() if q1 == f"{t['title']} 명령어".lower()), None)
            if t:
                return _ans(f"{t['title']} 명령어: {short(i)}", topic_md(t["rows"]), [], t["rows"], "topic", sure=True)
    if SAMPLE.search(q) or (SYM.search(rest) and not re.search(r"(?:에러|오류|드롭|막[힌혀히혔]|죽은|꺼진|꺼졌|느린|많이|장애|알람)\S*\s*(?:\S+\s*){0,3}(?:확인|보|찾|조회|명령)", q)):
        return None
    many = len(os_) > 1 or bool(_EACH.search(q))
    r3 = _EACH.sub(" ", K.DIFF.sub(" ", K.flat(rest)) if many else rest)
    r3 = re.sub(r"(?<![가-힣A-Za-z])(?:에서는|에서|에선|으로|로|랑|이랑|하고|와|과|의|에|용)(?=\s|$)", " ", r3)      # 장비 이름을 뺀 자리에 남은 조사
    subj = _want(r3)
    if subj and set(subj) <= {"show", "display", "debug", "config"}:
        return None
    # 2) 두 장비 비교
    if ask and len(os_) == 2 and (K.DIFF.search(q) or re.search(r"와|과|랑|하고|,|/", q)):
        if c := compare(os_[0], os_[1], r3 if subj else ""):
            return {**c, "sure": True}
    # 3) 장비만 말함
    if not subj:
        if ask and os_:
            return {**overview(os_[0]), "sure": True}
        return {**everything(), "sure": True} if ask and not re.search(r"[가-힣A-Za-z0-9]", _REST.sub(" ", _ACT.sub(" ", r3))) else None
    named = bool(os_)
    if not os_ and hint:
        os_ = which(hint)[0][:1]
    if not os_ and re.search(r"디스크|폴더|서비스(?=\s)|파티션|패키지|crontab|크론", r3, re.I):
        os_ = ["linux"]
    scope = [os_[0]] + ([KIN[os_[0]]] if os_[0] in KIN else []) if os_ else ["iosxe"]
    each = bool(_EACH.search(q))
    note = lambda i: "" if named or os_ else f"장비를 말하지 않아 {short(i)} 기준입니다. 다른 장비는 이름을 붙여 물어보세요.\n"
    # 4) 주제 하나를 통째로
    if not os_ and re.search(r"vxlan|evpn|vtep|(?<![a-z])vni|(?<![a-z])nve", r3, re.I):
        os_ = scope = ["nxos"]
    if (ask or (named and _LIST.search(q))) and not each:
        far = [] if os_ or any(c >= 0.7 and s >= 0.7 for s, c, _ in seek(r3, ["iosxe"], 1)) else [x for x in USUAL + [y for y in BOOK.os if y not in USUAL] if x in BOOK.os]
        for i in scope if os_ else ["iosxe", *far]:
            if (t := _topic(r3, i)) and len(t["rows"]) >= 3:
                L, w = _only(t["rows"], r3)
                oth = [x for x in BOOK.os if x != i and t["id"] in BOOK.os[x]["topics"]]
                op = [{"t": short(x), "q": f"{BOOK.os[x]['al'][0]} {BOOK.os[x]['topics'][t['id']]['title']} 명령어"} for x in oth[:9]]
                return _ans(f"{t['title']}{w} 명령어: {short(i)}", note(i) + topic_md(L or t["rows"]), op, L or t["rows"], "topic", sure=True)
        for i in scope if os_ else ["iosxe", *far]:
            if len(L := about(r3, i)) >= 3:
                L = _only(L, r3)[0] or L
                tp = list(dict.fromkeys(r.tid for r in L))[:4]
                return _ans(f"{' '.join(w for w in re.findall(r'[A-Za-z0-9가-힣+/.-]+', re.sub(r'(?<=[가-힣A-Za-z])(?:을|를|의|이|가|은|는)(?=\s|$)', '', _SEEW.sub(' ', _ACT.sub(' ', r3)))))} 명령어: {short(i)}", note(i) + topic_md(L[:24]), [_chip(i, BOOK.os[i]["topics"][x]) for x in tp], L, "about", sure=True)
    # 5) 하고 싶은 일로 찾기
    S = seek(r3, scope, name=q)
    if not os_:
        pre = seek(r3, [i for i in BOOK.os if i not in scope], 400)
        if pre and pre[0][0] > (S[0][0] if S else 0) + 0.3 and pre[0][1] > 0.75:      # 비슷하면 많이 쓰는 것부터
            S = seek(r3, [min((x.os for a, _, x in pre if a > pre[0][0] - 0.12), key=lambda i: (USUAL.index(i) if i in USUAL else 99))])
    if not S:
        return None
    s, c, r = S[0]
    if c < 0.55 or s < 0.45:
        return None
    if each and (k := next((x for a, _, x in S[:5] if x.key and a > s - 0.15), None)):
        return {**across(k), "sure": ask and c >= 0.7}
    near = [x for a, b, x in S[1:7] if a >= s - 0.3]
    if c < 0.7:      # 확실하지 않으면 하나로 단정하지 않고 가까운 것을 나란히
        L = [r, *near]
        return _ans(f"가까운 명령: {short(r.os)}", note(r.os) + "딱 맞는 명령인지 확실하지 않아 가까운 것부터 보여 드립니다. 하려는 일을 조금 더 적으면 정확해집니다.\n" + "\n".join(_d(x) + (f" ({short(x.os)})" if x.os != r.os else "") for x in L), [_chip(i, BOOK.os[i]["topics"][t]) for i, t in dict.fromkeys((y.os, y.tid) for y in L)][:4], L, "near", sure=False, named=named, cover=round(c, 2), ask=ask)
    soft = not ask and len(q) <= 45 and c >= 0.9 and s >= 0.75 and bool(_SOFT.search(q) if named else _SOFT0.search(q)) and not SYM.search(q)
    return {**detail(r, near), "sure": ask or soft, "named": named, "score": round(s, 2), "gap": round(s - (S[1][0] if len(S) > 1 else 0), 2), "cover": round(c, 2), "ask": ask, "md": note(r.os) + detail(r, near)["md"]}


USUAL = ["linux", "windows", "nxos", "junos", "fortios", "esxi", "docker", "k8s", "asa", "panos"]
_SOFT = re.compile(r"(?:보기|확인|조회|초기화|목록|상태|찾기|지우기|보는 ?(?:법|거|것)|보여 ?줘)\s*[?.!]*$")
_SOFT0 = re.compile(r"(?:보기|조회|초기화|찾기|지우기)\s*[?.!]*$")
SYM = re.compile(r"(?:둘|양쪽|두 ?대) ?(?:다|모두)\s?(?:active|master|액티브|마스터|살)|(?<!안 )(?<!안)(?:끊[겨겼긴김기]\S*)|안\s*(?:붙|돼|되|된|될|됨|올라|뜨|맺|보여|열려|나와|넘어|잡|먹|켜)|못\s|멈[춰췄춤]|막혀|막힘|느려|느린|실패|에러|오류|장애|죽었|다운됐|높아|이상해")


def follow(q: str, prev: str) -> str:
    """'그럼 주니퍼는?' → 앞에서 물은 명령어를 다른 장비로"""
    o, rest = which(q)
    if len(o) != 1 or ASK.search(q) or re.search(r"[가-힣A-Za-z0-9]", _REST.sub(" ", re.sub(r"그럼|그러면|그거|이거|혹시|(?<![가-힣])또(?![가-힣])", " ", _ACT.sub(" ", rest)))):
        return ""
    a = answer(prev)
    if not a or not a.get("sure"):
        return ""
    if a["kind"] in ("one", "to") and a["rows"]:
        return f"{a['rows'][0].cmd} 를 {BOOK.os[o[0]]['al'][0]} 로"
    return f"{BOOK.os[o[0]]['al'][0]} {re.sub(r' +', ' ', which(prev)[1])}"


def plain(a: dict, n: int = 14) -> str:
    """모델이 읽을 자료로: 명령과 설명. 맨 앞 명령에는 알아 둘 것까지"""
    t = BOOK.notes.get(a["rows"][0].key, "") if a["rows"] else ""
    return "\n".join(f"{r.cmd} :: {'(' + MODE[r.mode][0] + '에서) ' if r.mode else ''}{'조심할 명령. ' if r.warn else ''}{r.desc}" for r in a["rows"][:n]) + (f"\n{a['rows'][0].cmd} 알아 둘 것: {t}" if t else "")


def stats() -> dict:
    B = BOOK.load()
    return {"os": len(B), "rows": sum(len(o["rows"]) for o in B.values()), "topics": sum(len(o["topics"]) for o in B.values()), "index": sum(CR.stats().values())}
