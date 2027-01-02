"""FabricOps · 사내 AI: 채팅에 붙여 넣은 장비 출력 읽기.

- 모델을 쓰지 않음. 출력의 모양을 보고 어떤 명령의 결과인지 알아낸 뒤, 정해 둔 규칙으로 이상한 줄과 뜻, 다음에 칠 명령을 답함
- 원칙: 확실히 읽은 것만 말함. 모르는 모양이면 None 을 돌려주고, 정상이라고 하지 않음. 한 번의 출력으로 알 수 없는 것(늘고 있는지, 상대 쪽 상태)은 그렇다고 적음
- 어느 장비에도 접속하지 않고, 붙여 넣은 글을 밖으로 보내지 않음
"""
from __future__ import annotations

import ipaddress
import re
from collections import Counter

import cmds as C
import health as H

IP = r"(?:\d{1,3}\.){3}\d{1,3}"
IP6 = r"[0-9a-fA-F]{1,4}:(?:[0-9a-fA-F]{0,4}:){1,6}[0-9a-fA-F]{0,4}"
IF = r"(?:(?:TwentyFiveGigE|TwentyFiveGigabitEthernet|HundredGigE|HundredGigabitEthernet|FortyGigabitEthernet|FortyGigE|TenGigabitEthernet|TenGigE|TwoGigabitEthernet|FiveGigabitEthernet|XGigabitEthernet|Ten-GigabitEthernet|GigabitEthernet|FastEthernet|" \
     r"Ethernet|[Pp]ort-?[Cc]hannel|Loopback|Tunnel|Vlanif|Vlan-interface|Vlan|Bridge-Aggregation|Management|Serial|Twe|Hu|Fo|Te|Tw|Fi|Gi|Fa|Eth|Et|Po|Lo|Tu|Vl|Se)[ ]?\d[\d/.:]*|(?:ge|xe|et|ae|irb|em|fxp)-?\d[\d/.:]*)"
_OSCMD = r"curl(?:\.exe)?|nslookup|dig|openssl|echo|ss|netstat|systemctl|df|free|top|iostat|vmstat|journalctl|dmesg|kubectl|docker|mtr|nc|Test-NetConnection|tnc|Get-WinEvent|tnsping|sqlplus|mysql|psql|sudo"
PROMPT = re.compile(r"^[ \t]*(?:(?:PS )?[A-Za-z]:\\[^>\n]{0,120}>|\[?[\w.\-]{1,40}@([\w.\-]{1,60})[: ][^\n#$]{0,80}[#$] ?|(?:<|\[)?((?:\S+@)?[A-Za-z0-9][\w.\-/:]*?)(?:\([\w\-./:]+\))?(?:[#>\]]|\$ ))[ \t]*((?:do )?(?:sh|sho|show|dis|disp|display|get|diag|diagnose|execute|exec|ping|tracert|trace|traceroute|ipconfig|ip|dir|more|" + _OSCMD + r")\b[^\n]*)$", re.M)
BARE = re.compile(r"\A\s*((?:do )?(?:sh|sho|show|dis|disp|display|get|diagnose|execute|ping|tracert|traceroute|ipconfig|curl|nslookup|dig|openssl|systemctl|netstat|df|free|iostat|journalctl|dmesg|kubectl|mtr|Test-NetConnection|tnc)\b[^\n가-힣]{0,160})\n", re.I)
FAM = {"ios": "iosxe", "nxos": "nxos", "eos": "eos", "junos": "junos", "vrp": "huawei", "comware": "h3c", "aoscx": "aoscx", "asa": "asa", "fortios": "fortios"}
NAME = {"ios": "Cisco IOS", "nxos": "Nexus", "eos": "Arista", "junos": "Juniper", "vrp": "Huawei", "comware": "H3C", "aoscx": "Aruba AOS-CX", "asa": "Cisco ASA", "fortios": "FortiGate"}


def family(t: str, cmd: str = "") -> str:
    """출력 모양으로 본 제조사. 모르겠으면 ios"""
    a = cmd + "\n" + t
    if re.match(r"(?:get|diag|execute|exec)\b", cmd) or re.search(r"FortiGate|FortiOS", a):
        return "fortios"
    if re.match(r"dis", cmd) or re.search(r"\bdisplay \w|Vlanif|Eth-Trunk|current state ?:|BGP local router ID|OSPF Process \d+ with Router ID", a):
        return "comware" if re.search(r"Comware|H3C|Bridge-Aggregation|Vlan-interface|\bIRF\b", a) else "vrp"
    if re.search(r"\b(?:ge|xe|et)-\d+/\d+/\d+|Physical interface:|^Groups: \d+ Peers|\binet\.0\b", a, re.M):
        return "junos"
    if re.search(r"%ASA-|Cisco Adaptive Security|^Interface \S+ \"", a, re.M):
        return "asa"
    if re.search(r"\bArista|\bEOS\b|\bEt\d+(?:/\d+)?\s", a):
        return "eos"
    if re.search(r"NX-OS|Nexus|\bEth\d+/\d+|\bEthernet\d+/\d+\s|vPC|mgmt0|VRF default", a):
        return "nxos"
    if re.search(r"ArubaOS-CX|^\s*Interface \d+/\d+/\d+ is ", a, re.M):
        return "aoscx"
    return "ios"


# ---------------------------------------------------------------- 다음에 칠 명령: 명령어 사전에서 그 장비의 것을 가져와 실제 IP 와 포트를 채움
_IPV = re.compile(rf"(?<![\d.])({IP})(?:/\d+)?(?![\d.])")
_IFV = re.compile(rf"(?<![\w./])(?:{IF}|(?:ethernet|port-channel|e|eth|gigabitethernet) ?\d[\d/]*)")


def go(f: str, key: str, why: str = "", ip: str = "", port: str = "", vlan: str = "") -> str:
    """'`명령` :: 설명'. 그 장비에 없는 명령이면 빈 글자"""
    o = C.BOOK.load().get(FAM.get(f, "iosxe"))
    r = o["key"].get(key) if o else None
    if not r:
        return ""
    c = r.cmd if key != "net.ping" else re.sub(r" source \S+", "", r.cmd)
    if ip:
        if ":" in ip or not _IPV.search(c):
            return ""
        c = _IPV.sub(ip, c, count=1)
    elif _IPV.search(c):      # 예시 IP 가 그대로 남은 명령은 내지 않음
        return ""
    if not port and _IFV.search(c):
        return ""
    if port and (_IFV.search(c) or re.search(r"\b\d+/\d+/\d+\b", c)):
        c = _IFV.sub(lambda m: port, c, count=1) if _IFV.search(c) else re.sub(r"\b\d+/\d+/\d+\b", lambda m: port, c, count=1)
    if vlan:
        c = re.sub(r"(?i)(vlan[ -]?)\d+", lambda m: m[1] + vlan, c, count=1)
    return f"`{c}` :: {why or r.desc}"


def raw(c: str, why: str) -> str:
    return f"`{c}` :: {why}"


def _b(what: str, why: str) -> str:
    return f"- **{what}:** {why}"


def _res(name: str, head: str, bad: list, nxt: list, ok: str = "", tip: str = "") -> dict:
    """한 출력의 풀이. bad: 이상한 줄들, nxt: 다음에 칠 명령"""
    md = [head]
    G: dict = {}      # 뜻이 같은 줄은 하나로
    for x in bad:
        m = re.match(r"- \*\*(.+?):\*\* (.*)$", x, re.S)
        G.setdefault(m[2], []).append(m[1]) if m else G.setdefault(x, [])
    n0, bad = len(bad), [_b(", ".join(v[:8]) + (f" 등 {len(v)}개" if len(v) > 8 else ""), k) if v else k for k, v in G.items()]
    if bad:
        md += ["#### 이상한 곳", *bad[:14]]
        if len(bad) > 14:
            md.append(f"- 이 밖에 {len(bad) - 14}개 더 있습니다. 위에 적은 것부터 해결하고 다시 붙여 넣어 주세요.")
    n = [x for x in dict.fromkeys(nxt) if x]
    if n:
        md += ["#### 다음에 확인할 것", *n[:7]]
    if ok or tip:
        md += ["#### 참고", *([f"- {ok}"] if ok else []), *([f"- {tip}"] if tip else [])]
    return {"name": name, "md": "\n".join(md), "bad": n0}


def _ago(s: str) -> str:
    """'2d03h' → '2일 3시간', '00:12:44' → '12분'"""
    if m := re.fullmatch(r"(?:(\d+)y)?(?:(\d+)w)?(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?", s):
        p = [f"{int(v)}{u}" for v, u in zip(m.groups(), ("년", "주", "일", "시간", "분")) if v and int(v)]
        return " ".join(p[:2])
    if m := re.fullmatch(r"(?:(\d+)d,?\s*)?(\d+):(\d\d)(?::(\d\d))?", s):
        d, h, mi = int(m[1] or 0), int(m[2]), int(m[3])
        if m[4] is None and not m[1]:
            return s
        return " ".join(x for x in (f"{d}일" if d else "", f"{h}시간" if h else "", f"{mi}분" if mi and not d else "") if x) or "1분 이내"
    return s


# ================================================================ BGP
_BST = r"Idle|Active|Connect|OpenSent|OpenConfirm|Established|Estab\w*|Establ"
_UP = r"never|\d+:\d\d(?::\d\d)?|(?:\d+[ywdhm])+(?:\s?\d+:\d\d(?::\d\d)?)?|\d+d\d+h\d*m?"


def bgp_rows(t: str) -> list[dict]:
    out, seen = [], set()
    t = re.sub(rf"^(\s*(?:{IP}|{IP6})(?:\s+4)?(?:\s+\d[\d.]*)?)\s*\n\s+(?=\d)", r"\1 ", t, flags=re.M)      # 주소가 길어 두 줄로 나온 것
    for l in t.split("\n"):
        if re.search(r"(?i)router id|identifier|local (?:router|as)|table version|groups:|peers:", l):
            continue
        for m in re.finditer(rf"(?<![\w.:/])({IP}|{IP6})(?:\+\d+)?\s+(?:(?:VRF|vrf)\s+)?(?:4\s+)?(\d[\d.]*)\s+(\d+)\s+(\d+)\b([^\n]*)", l):
            s = m[5]
            st = re.search(rf"\b({_BST})\b\s*(?:\(?(Admin|PfxCt|NoIf|NoNeg)\)?)?", s)
            up = re.search(rf"(?<!\S)({_UP})(?!\S)", s)
            if m[1] in seen or not (up or st):
                continue
            tail = s[max(up.end() if up else 0, st.end() if st else 0):]
            num = re.findall(r"(?<![\d.])\d+(?![\d.:])", tail)
            pf = None
            if not st or st[1].startswith("Estab"):
                j = re.search(r"(\d+)/(\d+)/\d+", tail)      # Junos: 활성/받음/…
                pf = int(j[2]) if j else int(num[0]) if num else None
            elif st[1] and re.search(r"Establ", s):
                pf = int(num[0]) if num else None
            seen.add(m[1])
            state = "ok" if (not st or st[1].startswith("Estab")) else st[1]
            if state == "ok" and pf is None and not st:
                continue
            out.append({"ip": m[1], "as": m[2], "rx": int(m[3]), "tx": int(m[4]), "up": up[1] if up else "", "st": state, "why": (st[2] or "") if st else "", "pf": pf})
    return out


def _secs(s: str) -> int | None:
    if m := re.fullmatch(r"(\d+):(\d\d):(\d\d)", s):
        return int(m[1]) * 3600 + int(m[2]) * 60 + int(m[3])
    if re.search(r"[ywdh]", s):
        return 10 ** 6 if re.search(r"[ywd]", s) else 7200
    return None


def r_bgp(t: str, f: str) -> dict | None:
    L = bgp_rows(t)
    if not L:
        return None
    bad, nxt, off = [], [], []
    down = [x for x in L if x["st"] != "ok"]
    for x in down:
        who = f"{x['ip']} (AS {x['as']})"
        if x["why"] == "Admin":
            off.append(x["ip"])
            continue
        when = "한 번도 붙은 적이 없습니다." if x["up"] == "never" else f"{_ago(x['up'])} 전에 바뀐 뒤 이 상태입니다. 전에는 붙었을 수 있으니 그때 바뀐 것부터 찾으세요." if x["up"] and x["st"] in ("Idle", "Active") else ""
        why = {"Idle": "연결을 시작하지 못했습니다. 상대 IP로 가는 경로가 없거나, 출발지로 정한 인터페이스가 내려갔거나, 오류로 끊긴 뒤 다시 시도하기를 기다리는 중입니다.",
               "Active": "이름과 달리 비정상입니다. TCP 179로 연결을 걸지만 맺어지지 않습니다. 상대에 이쪽이 neighbor로 등록됐는지, 양쪽이 적은 IP와 실제 출발지 IP가 같은지, 중간에서 179가 막혔는지, 비밀번호가 같은지 봅니다.",
               "Connect": "TCP 연결을 맺는 중입니다. 계속 이 상태면 상대까지 닿지 않거나 179가 막힌 것입니다.",
               "OpenSent": "TCP는 연결됐고 서로의 값을 맞추다 멈췄습니다. AS 번호가 양쪽 설정과 맞는지부터 봅니다.",
               "OpenConfirm": "TCP와 OPEN은 됐고 마지막 확인을 기다립니다. 계속 이 상태면 라우터 ID가 겹치지 않는지, 큰 패킷이 중간에서 막히지 않는지 봅니다."}[x["st"]]
        if x["why"] == "PfxCt":
            why = "받은 경로가 정해 둔 한도(maximum-prefix)를 넘어 스스로 끊었습니다. 상대가 경로를 잘못 쏟아 냈는지 먼저 확인하고, 맞는 양이면 한도를 올린 뒤 세션을 다시 맺습니다."
        rx = " 상대에게서 받은 메시지가 0개라 응답이 전혀 없는 상태입니다." if x["rx"] == 0 and x["st"] in ("Active", "Connect", "Idle") and x["why"] != "PfxCt" else ""
        bad.append(_b(f"{who} {x['st']}{'(' + x['why'] + ')' if x['why'] else ''}", f"{why} {when}{rx}".strip()))
    for x in L:
        if x["st"] == "ok" and x["pf"] == 0:
            bad.append(_b(f"{x['ip']} (AS {x['as']}) 받은 경로 0개", "neighbor는 붙었지만 경로를 하나도 받지 못했습니다. 상대가 보내지 않거나 이쪽 필터(route-map, prefix-list)에서 모두 걸러진 것입니다."))
    x = next((x for x in down if x["why"] != "Admin"), None)
    if x:
        if x["why"] == "PfxCt":
            nxt += [go(f, "bgp.nei", "끊긴 이유와 한도 확인", ip=x["ip"])]
        elif x["st"] in ("OpenSent", "OpenConfirm"):
            nxt += [go(f, "bgp.nei", "마지막으로 끊긴 이유와 알림 코드", ip=x["ip"]), go(f, "log.filter", "BGP NOTIFICATION 로그 찾기")]
        else:
            nxt += [go(f, "route.find", "상대 IP로 가는 경로가 있는지", ip=x["ip"]), go(f, "net.ping", "상대까지 닿는지. Loopback으로 맺는 이웃이면 출발지도 Loopback으로", ip=x["ip"]), go(f, "bgp.nei", "마지막으로 끊긴 이유, 출발지 IP", ip=x["ip"])]
            if f in ("ios", "nxos", "eos"):
                nxt.append(raw(f"telnet {x['ip']} 179", "179 포트가 열리는지. 바로 거절되면 상대에 이쪽이 neighbor로 없는 것") if f != "eos" else "")
                nxt.append(raw("show running-config | section router bgp", "AS 번호, update-source, 비밀번호가 상대와 짝이 맞는지"))
    zero = [x for x in L if x["st"] == "ok" and x["pf"] == 0]
    if zero:
        nxt += [go(f, "bgp.nei", "neighbor에 걸린 정책 확인", ip=zero[0]["ip"]), go(f, "bgp.recv", "받아서 통과한 경로", ip=zero[0]["ip"])]
    good = [x for x in L if x["st"] == "ok" and x["pf"] != 0]
    new = [x for x in good if (s := _secs(x["up"])) is not None and s < 3600]
    ok = ("정상: " + ", ".join(f"{x['ip']}" + (f" (경로 {x['pf']:,}개)" if x["pf"] is not None else "") for x in good[:8]) + (f" 등 {len(good)}개" if len(good) > 8 else "")) if good else ""
    if off:
        ok += ("\n- " if ok else "") + f"관리자가 꺼 둔 이웃: {', '.join(off)}. 일부러 끈 것이 맞는지만 확인하세요."
    tip = f"{', '.join(x['ip'] for x in new[:4])} 장비는 붙은 지 1시간이 안 됐습니다. 최근에 끊겼다 다시 붙었는지 로그를 보세요." if new else ""
    n = len([x for x in down if x["why"] != "Admin"])
    head = f"BGP neighbor {len(L)}개 가운데 **{n}개가 안 붙었습니다.**" if n else f"BGP neighbor {len(L)}개가 모두 붙어 있습니다." if not off or len(off) < len(L) else "neighbor가 모두 꺼져 있습니다(관리자가 끔)."
    if not n and zero:
        head = f"BGP neighbor는 붙어 있지만 **{len(zero)}개는 받은 경로가 없습니다.**"
    return _res("BGP neighbor 요약", head, bad, nxt, ok, tip)


# ================================================================ OSPF
_OST = r"FULL|2-?WAY|TWOWAY|EXSTART|EXCHANGE|LOADING|INIT|DOWN|ATTEMPT"


def ospf_rows(t: str) -> list[dict]:
    out = []
    for l in t.split("\n"):
        m = re.search(rf"\b({_OST})\b\s*/?\s*(DROTHER|DROther|DR|BDR|-)?", l, re.I)
        ips = re.findall(rf"(?<![\d.])({IP})(?![\d.])", l)
        if not m or not ips or re.search(r"(?i)process|router id|total|adjchg|neighbor .* changed", l):
            continue
        p = re.search(rf"(?<![\w./])({IF})(?![\w/])", l)
        # IOS 는 라우터 ID, …, 주소 순. Junos 는 주소, 포트, 상태, ID 순
        junos = len(ips) > 1 and l.rindex(ips[-1]) >= m.end() and not re.search(r"\d\d:\d\d:\d\d", l) and p and l.index(p[1]) < m.start()
        rid, adr = (ips[-1], ips[0]) if junos else (ips[0], ips[-1])
        out.append({"id": rid, "ip": adr, "st": re.sub(r"(?i)^2-?way$|^twoway$", "2WAY", m[1]).upper(), "role": (m[2] or "").upper(), "if": p[1] if p else ""})
    return out


def r_ospf(t: str, f: str) -> dict | None:
    L = ospf_rows(t)
    if not L:
        return None
    W = {"EXSTART": "서로를 알아봤지만 경로 정보 교환을 시작하지 못합니다. 양쪽 MTU가 다른 것이 가장 흔한 원인이고, 라우터 ID가 겹쳐도 이렇게 됩니다.",
         "EXCHANGE": "경로 정보를 주고받다 멈췄습니다. 양쪽 MTU가 다르거나 큰 패킷이 중간에서 버려질 때 이렇게 됩니다.",
         "LOADING": "요청한 경로 정보(LSA)를 다 받지 못했습니다. 회선 오류나 MTU를 봅니다. 잠깐이면 정상일 수 있습니다.",
         "INIT": "상대의 hello는 오는데 그 안에 내 이름이 없습니다. 상대가 내 hello를 받지 못하는 것입니다. ACL이 OSPF(프로토콜 89, 224.0.0.5)를 막는지, 한쪽 방향만 통하는지, 인증이 다른지 봅니다.",
         "DOWN": "hello를 받지 못했습니다. 링크와 상대 장비 상태부터 봅니다.", "ATTEMPT": "지정한 neighbor에게 hello를 보냈지만 답이 없습니다(NBMA)."}
    bad, nxt = [], []
    for x in L:
        if x["st"] in W:
            bad.append(_b(f"{x['id']} ({x['if'] or x['ip']}) {x['st']}", W[x["st"]]))
    x = next((x for x in L if x["st"] in W), None)
    if x:
        if x["st"] in ("EXSTART", "EXCHANGE", "LOADING"):
            nxt += [go(f, "if.detail", "양쪽 장비에서 MTU 값과 오류 수를 비교", port=x["if"]) if x["if"] else "", raw(f"ping {x['ip']} size 1500 df-bit", "1500 바이트가 쪼개지지 않고 가는지") if f == "ios" else go(f, "net.pingmtu", "큰 패킷이 가는지", ip=x["ip"]),
                    go(f, "ospf.proc", "라우터 ID가 상대와 겹치지 않는지")]
        else:
            nxt += [go(f, "net.ping", "상대까지 닿는지", ip=x["ip"]), go(f, "acl.where", "인터페이스에 걸린 ACL", port="") if f == "ios" else "", go(f, "ospf.if", "영역, 타이머, neighbor 수를 양쪽에서 비교")]
    way = [x for x in L if x["st"] == "2WAY"]
    full = [x for x in L if x["st"] == "FULL"]
    ok = f"정상(FULL): {', '.join(x['id'] for x in full[:8])}" if full else ""
    if way:
        ok += ("\n- " if ok else "") + f"{', '.join(x['id'] for x in way[:6])} 장비는 2WAY입니다. 여러 대가 붙은 구간에서 DR도 BDR도 아닌 장비끼리는 이 상태가 정상입니다." + ("" if full else " FULL인 neighbor가 하나도 없다면 모두 priority가 0이라 DR을 뽑지 못한 것일 수 있습니다.")
    n = len(bad)
    return _res("OSPF neighbor", f"OSPF neighbor {len(L)}개 가운데 **{n}개가 다 맺어지지 않았습니다.**" if n else f"OSPF neighbor {len(L)}개가 모두 정상입니다.", bad, nxt, ok,
                "" if n else "있어야 할 neighbor가 목록에 아예 없다면 영역, hello 시간, 마스크, 인증이 다르거나 passive로 되어 있는 것입니다.")


# ================================================================ 인터페이스
ERRDIS = {"bpduguard": "단말 포트에 스위치나 공유기가 꽂혀 BPDU를 받았습니다. 꽂힌 장비를 빼거나 루프를 없앱니다.",
          "psecure-violation": "포트 보안에서 허용한 MAC 수를 넘었습니다. 새로 꽂은 장비나 허브가 있는지 봅니다.", "security-violation": "인증(802.1X)에서 허용하지 않은 장비가 붙었습니다.",
          "link-flap": "짧은 시간에 여러 번 끊겼다 붙었습니다. 케이블, 광모듈, 상대 포트를 봅니다.", "udld": "광케이블 한 가닥만 통합니다. 송신과 수신 코어를 확인합니다.",
          "loopback": "보낸 신호가 되돌아왔습니다. 이 포트 아래에 루프가 있습니다.", "channel-misconfig": "양쪽 묶음 방식이 다릅니다. 한쪽은 묶고 한쪽은 안 묶었는지 봅니다.",
          "dhcp-rate-limit": "DHCP 요청이 한도를 넘었습니다. 단말 이상인지, 한도가 너무 낮은지 봅니다.", "arp-inspection": "ARP가 한도를 넘었거나 검사에 걸렸습니다.",
          "storm-control": "방송 트래픽이 한도를 넘었습니다. 루프를 먼저 의심합니다.", "gbic-invalid": "지원하지 않는 광모듈입니다.", "sfp-config-mismatch": "광모듈과 속도 설정이 맞지 않습니다.",
          "inline-power": "PoE 전원 공급에 문제가 있습니다. 단말과 케이블을 바꿔 봅니다.", "pagp-flap": "묶음 협상이 반복해서 깨졌습니다.", "dtp-flap": "트렁크 협상이 반복해서 바뀌었습니다.", "mac-limit": "MAC 수가 한도를 넘었습니다."}


def _errfix(f: str, port: str) -> list:
    return [raw("show interfaces status err-disabled", "꺼진 이유 확인") if f == "ios" else raw("show interface status err-disabled", "꺼진 이유 확인") if f == "nxos" else go(f, "if.errdis"),
            go(f, "log.filter", "꺼진 시각 앞뒤 로그"), raw(f"interface {port}", "원인을 없앤 뒤 포트로 들어가 shutdown, no shutdown 차례로") if port else ""]


def r_if(t: str, f: str) -> dict | None:
    p, ff = {}, f
    for x in (f, "ios", "asa", "vrp", "comware", "junos", "aoscx"):
        if p := H.ifs_of(x, t):
            ff = x
            break
    if not p:
        return None
    # 포트마다 본문
    pos = sorted((m.start(), k) for k in p if (m := re.search(rf"^[^\n]*{re.escape(k)}(?![\d/.])[^\n]*$", t, re.M)))
    body = {k: t[a:pos[i + 1][0] if i + 1 < len(pos) else len(t)] for i, (a, k) in enumerate(pos)}
    bad, nxt, down, adm, up = [], [], [], [], 0
    one = len(p) <= 3
    for k, x in p.items():
        b, s = body.get(k, ""), H.short(k)
        first = b.split("\n")[0]
        virt = bool(H.VIRTUAL.match(k))
        if x["dis"]:
            r = next((v for y, v in ERRDIS.items() if y in b), "")
            bad.append(_b(f"{s} 스위치가 스스로 끔(err-disabled)", "보호 기능에 걸려 포트가 꺼졌습니다. 원인을 없애지 않고 살리면 다시 꺼집니다. " + (r or "흔한 이유는 스위치를 꽂아서(bpduguard), 포트 보안 위반, 잦은 끊김입니다. 이유는 아래 명령으로 확인합니다.")))
            nxt += _errfix(f, s)
            continue
        if x["adm"]:
            adm.append(s)
            if one:
                bad.append(_b(f"{s} 관리자가 꺼 둠", "shutdown 상태입니다. 일부러 끈 것인지 설명과 변경 기록을 확인한 뒤 no shutdown 으로 켭니다."))
            continue
        if not x["up"]:
            if re.search(r"\bis up, line protocol is down", first):
                bad.append(_b(f"{s} 회선은 붙었는데 통신은 안 됨(up/down)", "그 VLAN이 없거나, 그 VLAN을 쓰는 포트가 하나도 살아 있지 않습니다." if re.match(r"(?i)vl", k) else "터널 목적지까지 경로가 없거나 상대가 응답하지 않습니다." if re.match(r"(?i)tu", k) else
                              "물리적으로는 연결됐지만 상대와 말이 통하지 않습니다. 양쪽 캡슐화, 속도, UDLD, 묶음 설정이 같은지 봅니다."))
                nxt += [go(f, "vlan.list", "VLAN과 살아 있는 포트 확인") if re.match(r"(?i)vl", k) else go(f, "if.config", "양쪽 포트 설정 비교", port=s)]
            else:
                down.append(s)
                if one or x["desc"]:
                    bad.append(_b(f"{s}{' (' + x['desc'] + ')' if x['desc'] else ''} 끊김(down)", "신호가 없습니다. 케이블, 상대 장비 전원, 상대 포트가 꺼졌는지, 광이면 송수신 코어와 광모듈을 차례로 봅니다."))
                    nxt += [go(f, "log.filter", "언제 끊겼는지"), "" if virt else go(f, "if.optic", "광 포트면 빛 세기", port=s)]
            continue
        up += 1
        w = []
        if x["half"]:
            w.append("반이중(half duplex)으로 붙었습니다. 한쪽만 속도를 고정했을 때 생기고, 느려지고 충돌 오류가 늘어납니다. 양쪽을 자동으로 맞춥니다.")
        if (m := re.search(r"(?<![\d])(10|100)\s?Mb/s", b)) and re.match(r"(?i)(gi|te|tw|fi)", k) and not virt:
            w.append(f"{m[1]}Mb/s로 붙었습니다. 이 포트가 낼 수 있는 속도보다 낮습니다. 케이블 8가닥이 모두 살아 있는지, 상대 단말의 속도를 봅니다.")
        pin, pout = x["pin"], x["pout"]
        if x["ein"] >= 100 and (not pin or x["ein"] / pin >= 1e-6):
            rate = f" 받은 패킷의 {x['ein'] / pin * 100:.3g}%입니다." if pin and x["ein"] / pin >= 1e-5 else ""
            w.append(f"입력 에러 {x['ein']:,}개" + (f", 그중 CRC {x['crc']:,}개" if x["crc"] else "") + f".{rate} " + ("CRC는 신호가 깨진 것이라 케이블, 광모듈, 커넥터 오염을 먼저 봅니다." if x["crc"] * 2 >= x["ein"] else "종류(runts, giants, overrun)를 보고 MTU나 이중 모드를 확인합니다."))
        elif x["crc"] >= 10 and x["ein"] < 100:
            w.append(f"CRC {x['crc']:,}개. 많지는 않지만 늘고 있으면 케이블과 광모듈을 봅니다.")
        if (m := re.search(r"(\d+) late collision", b)) and int(m[1]):
            w.append(f"늦은 충돌(late collision) {int(m[1]):,}개. 이중 모드가 양쪽에서 다르다는 강한 신호입니다.")
        if x["eout"] >= 100 and (not pout or x["eout"] / pout >= 1e-6) and x["eout"] != x["drop"]:
            w.append(f"출력 에러 {x['eout']:,}개.")
        if x["drop"] >= 1000 and (not pout or x["drop"] / pout >= 1e-4):
            w.append(f"출력 드롭 {x['drop']:,}개" + (f"(보낸 패킷의 {x['drop'] / pout * 100:.2g}%)" if pout else "") + ". 보낼 양이 회선 속도를 넘는 순간이 있다는 뜻입니다.")
        if m := re.search(r"txload (\d+)/255, rxload (\d+)/255", b):
            hi = max(int(m[1]), int(m[2])) / 255
            if hi >= 0.7:
                w.append(f"{'나가는' if int(m[1]) >= int(m[2]) else '들어오는'} 사용률이 약 {hi * 100:.0f}%입니다. 회선이 거의 찼습니다.")
        if (m := re.search(r"Input queue: \d+/\d+/(\d+)/\d+", b)) and int(m[1]) >= 1000:
            w.append(f"입력 대기열에서 버린 패킷 {int(m[1]):,}개. 장비로 직접 오는 통신이 많아 CPU가 다 처리하지 못했을 수 있습니다.")
        if (m := re.search(r"reliability (\d+)/255", b)) and int(m[1]) < 250:
            w.append(f"신뢰도 {m[1]}/255. 최근 오류가 많습니다.")
        if w:
            bad.append(_b(f"{s}{' (' + x['desc'] + ')' if x['desc'] else ''}", " ".join(w)))
            nxt += [go(f, "if.clear", "카운터를 0으로 만들고 몇 분 뒤 다시 봐서 늘고 있는지 확인", port=s), go(f, "if.detail", "몇 분 뒤 다시 비교", port=s), go(f, "if.optic", "광 포트면 빛 세기", port=s) if x["crc"] else "", go(f, "flow.top", "누가 회선을 쓰는지") if "회선이 거의" in " ".join(w) else ""]
    ok = "" if len(p) == 1 else f"연결된 포트 {up}개" + (f", 신호 없는 포트 {len(down)}개" if down else "") + (f", 꺼 둔 포트 {len(adm)}개" if adm else "")
    clr = re.search(r'Last clearing of "show interface" counters (\S+)', t)
    tip = ("오류 수는 " + ("장비가 켜진 뒤 한 번도 지우지 않은 누적값입니다" if clr[1] == "never" else f"{_ago(clr[1])} 전에 지운 뒤로 쌓인 값입니다") + ". 지금도 늘고 있는지가 더 중요합니다.") if clr and any("에러" in x or "CRC" in x or "드롭" in x for x in bad) else ""
    n = len(bad)
    return _res("인터페이스 상태", (f"포트 {len(p)}개를 읽었고 **{n}개에 볼 것이 있습니다.**" if len(p) > 1 else "**이 포트에 볼 것이 있습니다.**") if n else f"읽은 포트 {len(p)}개에서 오류나 이상한 상태가 보이지 않습니다.", bad, nxt, ok, tip)


_ST = r"connected|notconnec(?:t|ted)?|disabled|err-?disabled|errdisabled|inactive|suspnd|suspended|monitoring|sfpAbsent|xcvrAbsen|xcvrAbsent|noOperMem|down|linkFlapE|channelDo|adminCfgC|sfpInvali"


def r_ifstat(t: str, f: str) -> dict | None:
    L = []
    for l in t.split("\n"):
        m = re.match(rf"^\s*({IF}|mgmt\d+|Ma\d+\S*)\s+(.*?)\s*\b({_ST})(?::(?: [A-Z]\S*)?)?\s+(in Po\d+|pvlan \S+|\S+)\s+(a-full|a-half|full|half|auto|unconf|--)\s+(\S+)", l)
        if m:
            L.append((m[1], m[2].strip(" -"), m[3], m[4], m[5], m[6]))
    if not L:
        return None
    bad, nxt = [], []
    cnt = Counter("connected" if x[2] == "connected" else "err" if re.match(r"err|linkFlap", x[2]) else "off" if x[2] == "disabled" else "none" for x in L)
    for p, d, s, v, dx, sp in L:
        nm = p + (f" ({d})" if d else "")
        if re.match(r"err|linkFlap", s):
            bad.append(_b(f"{nm} 스위치가 스스로 끔(err-disabled)", "보호 기능에 걸렸습니다. 이유를 보고 원인을 없앤 뒤 살립니다."))
            nxt += _errfix(f, p)
        elif s == "inactive":
            bad.append(_b(f"{nm} inactive", f"포트에 준 VLAN {v}이(가) 스위치에 없습니다. VLAN을 만들거나 포트의 VLAN을 바로잡습니다."))
            nxt += [go(f, "vlan.list", "그 VLAN이 있는지")]
        elif s in ("suspnd", "suspended"):
            bad.append(_b(f"{nm} 묶음에서 멈춤(suspended)", "LACP가 맞지 않아 묶음에 들어가지 못했습니다. 상대 설정과 속도, VLAN을 비교합니다."))
            nxt += [go(f, "lag.show", "묶음과 멤버 상태")]
        elif s in ("noOperMem", "channelDo"):
            bad.append(_b(f"{nm} 묶음에 살아 있는 멤버가 없음", "멤버 포트가 모두 내려갔습니다."))
            nxt += [go(f, "lag.show", "멤버 상태")]
        elif s == "connected" and "half" in dx:
            bad.append(_b(f"{nm} 반이중", "한쪽만 속도를 고정했을 때 생깁니다. 느려지고 충돌 오류가 늘어납니다. 양쪽을 자동으로 맞춥니다."))
        elif s == "connected" and re.fullmatch(r"a-?10|10", sp):
            bad.append(_b(f"{nm} 10Mb/s로 연결", "케이블 불량이나 절전 상태의 단말일 때가 많습니다. PC가 꺼져 있으면 정상일 수 있습니다."))
        elif s == "connected" and re.fullmatch(r"a-?100", sp) and re.match(r"(?i)gi", p):
            bad.append(_b(f"{nm} 100Mb/s로 연결", "1기가 포트인데 100메가로 붙었습니다. 케이블 8가닥 가운데 일부가 끊겼거나 단말이 100메가까지만 되는 것입니다."))
    dead = [f"{p} ({d})" for p, d, s, *_ in L if s.startswith("notconn") and d not in ("", "--")]
    ok = f"연결 {cnt['connected']}개, 연결 안 됨 {cnt['none']}개, 꺼 둠 {cnt['off']}개, 스스로 꺼짐 {cnt['err']}개"
    tip = f"설명이 적혀 있는데 연결이 안 된 포트: {', '.join(dead[:8])}{' 등' if len(dead) > 8 else ''}. 원래 쓰던 곳이면 확인하세요." if dead else ""
    return _res("포트 상태 목록", f"포트 {len(L)}개 가운데 **{len(bad)}개에 볼 것이 있습니다.**" if bad else f"포트 {len(L)}개에서 스스로 꺼진 포트나 반이중 포트가 없습니다.", bad, nxt, ok, tip)


def r_errdis(t: str, f: str) -> dict | None:
    L = [(m[1], m[2]) for l in t.split("\n") if (m := re.match(rf"^\s*({IF})\s+.*?\b(?:err-?disabled|\w+Err|errDisabled)\s+([A-Za-z][\w\-]+)", l))]
    L = [(p, "link-flap" if re.match(r"(?i)linkflap", x) else "bpduguard" if re.match(r"(?i)bpdug", x) else "udld" if re.match(r"(?i)udld", x) else x) for p, x in L]
    if not L:
        return None
    return _res("스스로 꺼진 포트", f"보호 기능으로 꺼진 포트가 **{len(L)}개** 있습니다.", [_b(f"{p} {r}", ERRDIS.get(r, "이 이유의 뜻은 적어 두지 않았습니다. 로그에서 같은 시각의 메시지를 보세요.")) for p, r in L],
                [go(f, "log.filter", "꺼진 시각 앞뒤 로그"), raw(f"interface {L[0][0]}", "원인을 없앤 뒤 포트로 들어가 shutdown, no shutdown 차례로")], "", "원인을 없애지 않고 살리면 곧 다시 꺼집니다.")


def r_ipbrief(t: str, f: str) -> dict | None:
    L = []
    for l in t.split("\n"):
        if m := re.match(rf"^\s*({IF}|mgmt0|BVI\d+|NVI\d+|Embedded-Service\S+)\s+({IP}|unassigned)\s+(?:YES|NO)\s+\S+\s+(administratively down|up|down|deleted)\s+(up|down)", l):
            L.append((m[1], m[2], m[3], m[4]))
        elif m := re.match(rf"^\s*({IF}|mgmt0)\s+({IP})(?:/\d+)?\s+protocol-(up|down)/link-(up|down)/admin-(up|down)", l):
            L.append((m[1], m[2], "administratively down" if m[5] == "down" else m[4], m[3]))
        elif m := re.match(rf"^\s*({IF}|MEth\S+|NULL0|InLoop\S+|M-GigabitEthernet\S+|\S+\d/\d/\d+)\s+({IP}(?:/\d+)?|unassigned|--)\s+(\*?\*?down|up)\s+(up|down)(?:\(s\))?", l):
            L.append((m[1], m[2], "administratively down" if m[3].startswith("*") else m[3], m[4]))
        elif m := re.match(rf"^\s*({IF}|MgmtEth\S+|Bundle-Ether\S+|BVI\d+)\s+({IP}(?:/\d+)?|unassigned)\s+(Up|Down|Shutdown|up|down|admin down)\s+(Up|Down|up|down|lowerlayerdown)\b", l):      # Arista, IOS-XR
            L.append((m[1], m[2], "administratively down" if m[3] in ("Shutdown", "admin down") else m[3].lower(), "up" if m[4].lower() == "up" else "down"))
    if not L:
        return None
    bad, nxt = [], []
    for p, ip, s, pr in L:
        has = ip not in ("unassigned", "--")
        if s == "up" and pr == "down":
            bad.append(_b(f"{p}{' ' + ip if has else ''} up/down", "그 VLAN이 없거나, 그 VLAN을 쓰는 포트가 하나도 살아 있지 않습니다." if re.match(r"(?i)vl", p) else "터널 목적지까지 경로가 없거나 상대가 응답하지 않습니다." if re.match(r"(?i)tu", p) else "선은 붙었지만 상대와 말이 통하지 않습니다. 양쪽 설정이 같은지 봅니다."))
            nxt += [go(f, "vlan.list", "VLAN과 살아 있는 포트") if re.match(r"(?i)vl", p) else go(f, "if.detail", "자세한 상태", port=p)]
        elif s == "down" and has:
            bad.append(_b(f"{p} {ip} 끊김", "IP가 있는 인터페이스가 내려가 있습니다. " + ("그 VLAN에 살아 있는 포트가 없습니다." if re.match(r"(?i)vl", p) else "케이블과 상대 장비를 봅니다.")))
            nxt += [go(f, "if.detail", "자세한 상태", port=p), go(f, "log.filter", "언제 내려갔는지")]
        elif s.startswith("admin") and has:
            bad.append(_b(f"{p} {ip} 관리자가 끔", "IP가 있는데 shutdown 상태입니다. 일부러 끈 것인지 확인하세요."))
    up = [x for x in L if x[2] == "up" and x[3] == "up"]
    dup = [ip for ip, n in Counter(x[1] for x in L if re.match(IP, x[1])).items() if n > 1]
    if dup:
        bad.append(_b(f"같은 IP가 두 번: {', '.join(dup)}", "빌려 쓰는 주소(ip unnumbered)나 VRF가 다른 경우가 아니면 잘못된 설정입니다."))
    return _res("인터페이스 IP 요약", f"인터페이스 {len(L)}개 가운데 **{len(bad)}개에 볼 것이 있습니다.**" if bad else f"인터페이스 {len(L)}개 가운데 IP가 있는데 내려가 있는 것은 없습니다.", bad, nxt,
                f"정상으로 켜진 것 {len(up)}개, IP 없이 꺼져 있거나 비어 있는 포트 {len(L) - len(up) - len([b for b in bad if '같은 IP' not in b])}개")


# ================================================================ 묶음, STP, 게이트웨이 이중화
PO = {"D": "포트가 내려가 있습니다. 케이블과 상대 포트를 봅니다.", "I": "혼자 동작합니다. 상대가 LACP를 보내지 않는 것입니다. 상대 포트에도 묶음 설정이 있는지, 방식(active, passive)이 맞는지 봅니다. 루프가 날 수 있어 급합니다.",
      "s": "멈춰 있습니다(suspended). 멤버끼리 또는 상대와 속도, VLAN, MTU 설정이 다르거나 LACP 상대가 없습니다.", "w": "묶이기를 기다리는 중입니다.", "u": "묶을 수 없는 포트입니다. 속도나 종류가 다른 멤버와 다릅니다.",
      "H": "예비 포트입니다. 정상일 수 있습니다(한 묶음에 8개를 넘었을 때).", "d": "기본값 포트입니다.", "r": "모듈이 빠졌습니다.", "M": "최소 링크 수를 채우지 못했습니다."}


def r_lag(t: str, f: str) -> dict | None:
    ff = f if f in ("ios", "nxos", "eos") else "ios"
    rows = []
    cur = None
    for l in t.split("\n"):
        if m := re.search(r"\b(Po\d+)\(([A-Za-z*]+)\)\s*(.*)$", l):
            cur = {"n": m[1], "f": m[2], "t": m[3]}
            rows.append(cur)
        elif cur and re.match(r"^\s{12,}\S+\(\S+\)", l):
            cur["t"] += " " + l.strip()
    if not rows:
        L = next((x for g in (f, "vrp", "comware", "aoscx") if (x := H.rows_po(g, {"po": t}))), [])
        if not L:
            return None
        b = [_b(x[1].split(" · ")[0], x[1].split(" · ", 1)[-1] if " · " in x[1] else "멤버가 모두 끊겼습니다.") for x in L if x[0] != "ok"]
        return _res("포트 묶음 상태", f"묶음 {len(L)}개 가운데 **{len(b)}개에 빠진 멤버가 있습니다.**" if b else f"묶음 {len(L)}개가 모두 정상입니다.", b, [go(f, "lag.nei", "상대가 LACP를 보내는지")] if b else [])
    bad, nxt, good, empty = [], [], [], []
    for r in rows:
        ps = re.findall(r"([A-Z][A-Za-z\-]*\d[\d/.]*)\(([^)]+)\)", r["t"])
        live = [p for p, x in ps if re.search(r"P|bndl", x)]
        if not ps:
            empty.append(r["n"])
            continue
        proto = re.match(r"\s*(LACP|PAgP|-|NONE|Eth\s+(?:LACP|NONE))", r["t"])
        off = [(p, x) for p, x in ps if not re.search(r"P|bndl", x)]
        if not off:
            good.append(r["n"])
            continue
        head = f"{r['n']} " + ("전체 끊김" if not live else f"멤버 {len(ps)}개 중 {len(off)}개 빠짐")
        why = " ".join(f"{p}({x}): {next((PO[c] for c in x if c in PO), '상태 글자의 뜻은 출력 위쪽 Flags를 보세요.')}" for p, x in off[:4])
        if proto and proto[1].split()[-1] in ("-", "NONE"):
            why += " LACP 없이 고정(mode on)으로 묶여 있어 상대 설정이 틀려도 장비가 알아채지 못합니다."
        bad.append(_b(head, why))
        nxt += [go(ff, "lag.nei", "상대가 LACP를 보내는지"), go(ff, "if.config", "빠진 포트와 정상 포트의 설정 비교", port=off[0][0]), go(ff, "if.err", "멤버 포트의 오류")]
    ok = (f"정상: {', '.join(good[:10])}" if good else "") + (("\n- " if good else "") + f"멤버가 없는 묶음: {', '.join(empty[:8])}. 쓰지 않으면 정리하세요." if empty else "")
    return _res("포트 묶음(이더채널) 상태", f"묶음 {len(rows)}개 가운데 **{len(bad)}개에 볼 것이 있습니다.**" if bad else f"멤버가 있는 묶음 {len(good)}개가 모두 정상입니다.", bad, nxt, ok)


def r_stp(t: str, f: str) -> dict | None:
    if not re.search(r"Root ID\s+Priority|Bridge ID\s+Priority", t):
        return None
    bad, nxt, note = [], [], []
    B = re.split(r"(?=^\s*(?:VLAN|MST|VL|vlan)\d+\s*$)", t, flags=re.M)
    B = [b for b in B if "Root ID" in b] or [t]
    rootme, dflt = [], []
    for b in B:
        v = re.search(r"^\s*(?:VLAN|VL|MST)(\d+)", b, re.M)
        nm = f"VLAN {int(v[1])}" if v else "이 VLAN"
        r = re.search(r"Root ID\s+Priority\s+(\d+)\s+(?:.*?\n)?\s*Address\s+(\S+)", b)
        if re.search(r"This bridge is (?:the )?root", b):
            rootme.append(nm)
        if r and int(r[1]) >= 32768:
            dflt.append(nm)
        for m in re.finditer(rf"^\s*({IF})\s+(Root|Desg|Altn|Back|Mstr|Dsbl|root|designated|alternate|backup)\s+(FWD|BLK|LRN|LIS|LTN|LSN|DIS|BKN\*?|forwarding|discarding|learning)\s+(.*)$", b, re.M):
            x = m[4]
            if m[3].startswith("BKN") or re.search(r"\*\w+_Inc", x):
                k = re.search(r"\*(\w+)_Inc", x)
                bad.append(_b(f"{m[1]} {nm} 불일치로 막힘", {"TYPE": "한쪽은 트렁크, 한쪽은 액세스입니다. 양쪽 포트 방식을 맞춥니다.", "PVID": "양쪽 네이티브 VLAN 번호가 다릅니다.", "ROOT": "Root Guard를 켠 포트로 더 우선인 스위치가 들어왔습니다. 그 아래 스위치의 우선순위를 봅니다.",
                                                                      "LOOP": "Loop Guard가 BPDU가 끊긴 것을 보고 막았습니다. 한쪽 방향만 통하는지 광케이블을 봅니다."}.get((k[1] if k else "").upper(), "양쪽 포트 설정이 달라 STP가 막았습니다.")))
                nxt += [go(f, "if.config", "양쪽 포트 설정 비교", port=m[1])]
            elif "Shr" in x:
                bad.append(_b(f"{m[1]} {nm} 공유 링크(Shr)", "반이중으로 붙어 있습니다. 전환이 느려지므로 속도와 이중 모드를 맞춥니다."))
            if "Peer(STP)" in x:
                note.append(f"{m[1]}의 상대는 옛 방식 STP로 동작합니다. 그 구간은 전환이 30초쯤 걸립니다.")
    blk = re.findall(rf"^\s*({IF})\s+(?:Altn|Back|alternate|backup)\s+(?:BLK|discarding)", t, re.M)
    if dflt:
        bad.append(_b(f"루트를 정해 두지 않음 ({', '.join(dflt[:6])})", "루트의 우선순위가 기본값(32768)입니다. 어느 스위치가 루트가 될지 MAC 주소로 정해지므로, 오래된 스위치가 루트가 되거나 새 스위치를 꽂을 때 바뀔 수 있습니다. 코어 스위치의 우선순위를 낮춰 두세요."))
        nxt += [go(f, "stp.prio", "코어 스위치에서. 잠깐 끊길 수 있어 작업 시간에"), go(f, "stp.root", "지금 루트가 누구인지")]
    ok = (f"이 스위치가 루트입니다: {', '.join(rootme[:8])}. 코어가 아니라면 잘못된 것입니다." if rootme else "이 스위치는 루트가 아닙니다. Root 포트 쪽으로 따라가면 루트가 나옵니다.") + \
         (f"\n- 막힌 포트: {', '.join(dict.fromkeys(blk))}. 루프를 막으려고 예비로 두는 것이라 정상입니다." if blk else "") + "".join("\n- " + x for x in dict.fromkeys(note[:3]))
    return _res("스패닝트리", f"**볼 것이 {len(bad)}개 있습니다.**" if bad else "막힘이나 불일치 같은 이상은 보이지 않습니다.", bad, nxt, ok, "토폴로지가 자주 바뀌는지는 show spanning-tree detail 의 변경 횟수로 봅니다." if f in ("ios", "nxos") and not bad else "")


def r_fhrp(t: str, f: str) -> dict | None:
    t2 = re.sub(r"^(\S+)\s*\n\s+(?=\d+\s+\d+)", r"\1 ", t, flags=re.M)
    L = [m.groups() for m in re.finditer(rf"^\s*(\S+)\s+(\d+)\s+(\d+)\s+(P?)\s*(Active|Standby|Init|Listen|Speak|Learn)\s+(\S+)\s+(\S+)(?:\s+(\S+))?", t2, re.M | re.I)]
    bad, nxt = [], []
    if not L:
        kind = "vrrp"
        rows = H.rows_gw(f, {"vrrp": t}) or H.rows_gw("ios", {"vrrp": t})
        if not rows or not re.search(r"(?i)vrrp|vrid|master|backup", t):
            return None
        bad = [_b(x[1], "동작하지 않습니다. 인터페이스가 내려갔거나 가상 IP가 대역에 맞지 않습니다.") for x in rows if x[0] == "bad"]
        return _res("VRRP 상태", f"그룹 {len(rows)}개 가운데 **{len(bad)}개가 동작하지 않습니다.**" if bad else f"VRRP 그룹 {len(rows)}개가 동작 중입니다.", bad, [go(f, "if.ipbrief")] if bad else [], "", "상대 장비에서도 봐서 한쪽만 Master인지 확인하세요. 둘 다 Master면 두 장비 사이 L2가 끊긴 것입니다.")
    act = sb = 0
    for i, g, pri, pre, st, a, s, vip in L:
        st = st.capitalize()
        act += st == "Active"
        sb += st == "Standby"
        if st == "Init":
            bad.append(_b(f"{i} 그룹 {g} Init", "시작하지 못했습니다. 인터페이스가 내려가 있거나 IP가 없습니다."))
        elif st == "Active" and s.lower() == "unknown":
            bad.append(_b(f"{i} 그룹 {g} 상대가 없음", "이 장비가 Active인데 대기 장비(Standby)가 unknown입니다. 지금 이 장비가 죽으면 게이트웨이가 사라집니다. 상대도 Active로 되어 있다면 두 장비 사이 L2 연결이 끊긴 것입니다."))
        elif st in ("Speak", "Learn"):
            bad.append(_b(f"{i} 그룹 {g} {st}", "역할을 정하는 중입니다. 계속 이 상태면 hello가 오가지 않거나 가상 IP, 인증이 다릅니다."))
        elif st == "Listen" and s.lower() == "unknown":
            bad.append(_b(f"{i} 그룹 {g} Listen", "Active도 Standby도 아닙니다. 장비가 세 대 이상이면 정상이지만 두 대라면 이상합니다."))
        elif not pre and int(pri) > 100 and st == "Standby":
            bad.append(_b(f"{i} 그룹 {g} 우선순위가 높은데 Standby", f"우선순위 {pri}인데 preempt(P 표시)가 없어 살아난 뒤에도 넘겨받지 않습니다. 의도한 것인지 확인하세요."))
    if bad:
        nxt += [go(f, "fhrp.detail", "전환 횟수와 마지막 전환 시각"), go(f, "trunk.show", "두 장비 사이 트렁크에 그 VLAN이 지나가는지"), go(f, "log.filter", "언제 바뀌었는지")]
    return _res("HSRP 상태", f"그룹 {len(L)}개 가운데 **{len(bad)}개에 볼 것이 있습니다.**" if bad else f"HSRP 그룹 {len(L)}개가 정상입니다.", bad, nxt, f"이 장비가 Active인 그룹 {act}개, Standby인 그룹 {sb}개", "" if bad else "STP 루트와 Active가 같은 장비인지도 함께 보면 좋습니다.")


def r_ha(t: str, f: str) -> dict | None:
    for ff, k, n in (("nxos", "vpc", "vPC 상태"), ("eos", "mlag", "MLAG 상태"), ("asa", "fo", "ASA 이중화 상태"), ("fortios", "fo", "FortiGate 이중화 상태"), ("ios", "stack", "스택 상태"), ("aoscx", "vsx", "VSX 상태")):
        rows = H.rows_ha(ff, {k: t})
        if rows:
            break
    else:
        return None
    W = {"vpc": {"Peer status": "피어 링크(vPC Peer-Link)로 상대와 짝을 맺지 못했습니다. 피어 링크 포트와 vPC 도메인 번호를 봅니다.", "keep-alive": "상대가 살아 있는지 확인하는 신호가 끊겼습니다. 관리망(mgmt0) 연결과 VRF를 봅니다. 이 상태에서 피어 링크까지 끊기면 둘 다 주 장비가 됩니다.",
                 "consistency": "두 장비의 설정이 다릅니다. show vpc consistency-parameters global 로 다른 항목을 찾습니다."}}
    bad = [_b(x[1], next((v for a, v in W.get(k, {}).items() if a in x[1]), "정상 상태가 아닙니다.")) for x in rows if x[0] != "ok"]
    nxt = {"vpc": [raw("show vpc consistency-parameters global", "두 대의 설정이 다른 곳"), raw("show vpc peer-keepalive", "상대 확인 신호"), raw("show port-channel summary", "피어 링크 멤버 포트")], "mlag": [raw("show mlag detail", "자세한 상태"), raw("show mlag config-sanity", "두 대의 설정이 다른 곳")],
           "fo": [raw("show failover history", "언제 왜 넘어갔는지")] if ff == "asa" else [raw("diagnose sys ha checksum cluster", "두 대의 설정이 같은지")], "stack": [raw("show switch stack-ports summary", "스택 케이블 상태"), raw("show redundancy", "전환 이력")], "vsx": [raw("show vsx config-consistency", "두 대의 설정이 다른 곳")]}[k]
    return _res(n, f"확인한 {len(rows)}개 항목 가운데 **{len(bad)}개가 정상이 아닙니다.**" if bad else f"확인한 {len(rows)}개 항목이 모두 정상입니다.", bad, nxt if bad else [], "" if bad else ", ".join(x[1] for x in rows[:8])) | {"fam": ff}


# ================================================================ CPU, 환경, 광
PROC = (("IP Input", "라우팅할 패킷을 하드웨어가 아니라 CPU가 처리하고 있습니다. 루프, TTL 만료, IP 옵션, 정책 라우팅을 의심합니다."), ("ARP Input", "ARP가 쏟아집니다. 루프나 스캔하는 단말을 찾습니다."), ("SNMP", "관제 서버가 너무 자주, 많이 읽어 갑니다. 주기를 늘리거나 큰 표(라우팅, ARP) 읽기를 막습니다."),
        ("IGMPSN", "멀티캐스트 가입 처리입니다. CCTV나 방송 트래픽을 봅니다."), ("Spanning Tree", "STP가 계속 다시 계산합니다. 루프나 오르내리는 포트를 찾습니다."), ("BGP Scanner", "주기적으로 잠깐 오르는 것은 정상입니다."), ("BGP Router", "BGP 경로가 계속 바뀌고 있습니다."), ("OSPF", "OSPF 계산이 잦습니다. 오르내리는 링크를 찾습니다."),
        ("DHCP", "DHCP 요청이 몰립니다."), ("Crypto", "암호화 처리입니다. VPN 접속이 몰렸거나 터널이 반복해서 맺어지는지 봅니다."), ("SSH", "SSH 접속이 반복되고 있습니다. 무차별 대입인지 로그를 봅니다."), ("HTTP", "웹 관리 기능입니다. 쓰지 않으면 끕니다."), ("Hulc LED", "포트 LED를 살피는 프로세스입니다. 구형 스위치에서 10% 안팎은 정상입니다."),
        ("LLDP", "LLDP 처리입니다."), ("CDP", "CDP 처리입니다."), ("Exec", "명령 실행입니다. 큰 출력을 뽑는 중일 수 있습니다."), ("FED", "하드웨어로 못 보내 CPU로 올라온 패킷을 처리합니다."), ("fed", "하드웨어로 못 보내 CPU로 올라온 패킷을 처리합니다."))


def r_cpu(t: str, f: str) -> dict | None:
    m = re.search(r"CPU utilization for five seconds:\s*(\d+)%(?:/(\d+)%)?;\s*one minute:\s*(\d+)%;\s*five minutes:\s*(\d+)%", t)
    if not m:
        return None
    s5, it, m1, m5 = int(m[1]), int(m[2] or 0), int(m[3]), int(m[4])
    bad = []
    if m5 >= 70 or s5 >= 85:
        bad.append(_b(f"CPU 5분 평균 {m5}%, 지금 {s5}%", ("계속 높습니다." if m5 >= 70 else "지금 순간만 높고 5분 평균은 낮습니다. 잠깐 튄 것일 수 있어 다시 봅니다.") + (f" 그중 {it}%는 패킷 처리(인터럽트)입니다. 프로세스보다 트래픽이 원인입니다." if it * 2 >= s5 and it >= 20 else "")))
    P = []
    for l in t.split("\n"):
        if p := re.match(r"^\s*\d+\s+\d+\s+\d+\s+\d+\s+([\d.]+)%\s+([\d.]+)%\s+([\d.]+)%\s+\S+\s+(.+?)\s*$", l):
            P.append((float(p[1]), float(p[3]), p[4]))
    P.sort(key=lambda x: -max(x[0], x[1]))
    for a, b, n in P[:5]:
        if max(a, b) >= 10:
            bad.append(_b(f"{n} {a:g}% (5분 평균 {b:g}%)", next((w for k, w in PROC if n.startswith(k) or k in n), "이 프로세스의 뜻은 적어 두지 않았습니다.")))
    top = ", ".join(f"{n} {max(a, b):g}%" for a, b, n in P[:3] if max(a, b) >= 0.5)
    return _res("CPU 사용률", f"CPU는 지금 {s5}%, 1분 평균 {m1}%, 5분 평균 {m5}%입니다. " + ("**높은 편입니다.**" if m5 >= 70 else "**순간적으로 높습니다.**" if s5 >= 85 else "정상 범위입니다."), bad,
                [go(f, "log.filter", "루프나 오르내리는 포트 로그"), go(f, "if.rate", "트래픽이 몰린 포트"), go(f, "stp.tcn", "STP가 자주 바뀌는지"), raw("show processes cpu history", "언제부터 높았는지 그래프로") if f == "ios" else ""] if m5 >= 70 or s5 >= 85 else [], f"많이 쓰는 것: {top}" if top else "")


def r_env(t: str, f: str) -> dict | None:
    best = None
    for ff in dict.fromkeys((f, "ios", "nxos", "eos", "junos", "vrp", "comware", "aoscx")):
        try:
            J = H.judge(ff, {"env": t, "env_p": t, "env_f": t, "env_t": t})
        except Exception:
            continue
        got = [(H.NAME[k], J[k]) for k in ("power", "fan", "temp") if J.get(k, {}).get("st") in ("ok", "warn", "bad")]
        if got and (not best or len(got) > len(best)):
            best = got
        if best and len(best) == 3:
            break
    if not best:
        return None
    bad = [_b(f"{n} {x['val']}", (x["why"] + " " if x["why"] else "") + "; ".join(x["rows"][:5])) for n, x in best if x["st"] != "ok"]
    return _res("전원, 팬, 온도", f"**{len(bad)}가지에 이상이 있습니다.**" if bad else f"{', '.join(n for n, _ in best)} 모두 정상입니다.", bad, [go(f, "log.fault", "하드웨어 경고"), go(f, "sys.inv", "교체할 부품의 번호와 일련번호")] if bad else [], "",
                "전원 하나가 죽어도 서비스는 되기 때문에 놓치기 쉽습니다. 케이블과 분전함을 먼저 보고 모듈을 바꾸세요." if any("전원" in b for b in bad) else "")


def r_optic(t: str, f: str) -> dict | None:
    p = next((x for ff in dict.fromkeys((f, "ios", "nxos", "junos", "vrp", "comware")) if (x := H.optics_of(ff, t))), None)
    if not p:
        return None
    bad = []
    for k, x in p.items():
        rx, s = x["rx"], H.short(k)
        if rx is None:
            continue
        if rx <= -30:
            bad.append(_b(f"{s} 받는 빛 {rx:g} dBm", "빛이 들어오지 않습니다. 상대가 꺼졌거나, 송신과 수신 코어가 바뀌었거나, 케이블이 끊긴 것입니다."))
        elif x["fl"]:
            bad.append(_b(f"{s} 받는 빛 {rx:g} dBm, 보내는 빛 {x['tx'] if x['tx'] is not None else '-'} dBm", ("장비가 정한 범위를 벗어났습니다. " if len(x["fl"]) == 2 else "장비가 정한 경고선을 넘었습니다. ") + ("빛이 너무 셉니다. 짧은 거리에 장거리 모듈을 쓰면 감쇠기가 필요합니다." if "+" in x["fl"] else "커넥터 청소, 패치 코드 교체, 광모듈 교체 순서로 봅니다.")))
    v = [x["rx"] for x in p.values() if x["rx"] is not None and x["rx"] > -30]
    return _res("광모듈 빛 세기", f"광 포트 {len(p)}개 가운데 **{len(bad)}개에 볼 것이 있습니다.**" if bad else f"광 포트 {len(p)}개에서 장비가 표시한 경고가 없습니다.", bad, [go(f, "if.err", "CRC가 함께 늘고 있는지")] if bad else [],
                f"나머지 포트의 받는 빛은 {min(v):g} ~ {max(v):g} dBm입니다." if v else "", "정상 범위는 모듈마다 다릅니다. show interfaces transceiver detail 에 나오는 기준값과 비교하세요." if f == "ios" else "정상 범위는 모듈마다 다릅니다. 출력에 함께 나오는 기준값과 비교하세요.")


# ================================================================ 로그
LOG = {  # 이름: (뜻, 할 일)
    "MAXPFX": ("받은 경로 수가 정해 둔 한도(maximum-prefix)에 가까워졌거나 닿았습니다.", "넘으면 BGP 세션이 끊깁니다. 상대가 경로를 잘못 쏟아 내는지 먼저 보고, 맞는 양이면 한도를 올립니다."), "MAXPFXEXCEED": ("받은 경로가 한도(maximum-prefix)를 넘어 BGP 세션을 끊었습니다.", "상대가 경로를 잘못 쏟아 내는지 먼저 봅니다. 맞는 양이면 한도를 올리고 clear ip bgp 로 다시 맺습니다."), "NBR_RESET": ("BGP neighbor 세션을 다시 시작했습니다.", "괄호 안의 이유를 봅니다."), "NBR_HIGH_RESTARTS": ("BGP neighbor가 짧은 시간에 여러 번 끊겼습니다.", "회선과 상대 장비를 봅니다."),
    "ERRRCV": ("잘못된 OSPF 패킷을 받았습니다.", "area, 인증, 마스크가 상대와 같은지 봅니다."), "DUP_RTRID_NBR": ("neighbor와 OSPF router ID가 같습니다.", "한쪽의 router-id를 바꾸고 OSPF를 다시 시작합니다."), "DUP_RTRID_AREA": ("같은 area 안에 router ID가 같은 장비가 있습니다.", "한쪽의 router-id를 바꿉니다."), "NBRCHG": ("LDP나 PIM neighbor가 붙거나 끊겼습니다.", "회선과 상대 router ID로 가는 경로를 봅니다."), "DRCHG": ("멀티캐스트 DR이 바뀌었습니다.", "PIM neighbor가 끊기지 않았는지 봅니다."),
    "BFD_SESS_DOWN": ("BFD가 상대와 끊긴 것을 알아냈습니다.", "함께 끊긴 BGP나 OSPF의 원인입니다. 회선 품질과 상대 CPU를 봅니다."), "BFD_SESS_UP": ("BFD 세션이 붙었습니다.", ""), "CLASH": ("같은 IP를 쓰는 장비가 있습니다.", "로그의 MAC을 찾아 IP를 바꿉니다."), "PING_CONFLICT": ("DHCP가 주려던 IP를 이미 누가 쓰고 있습니다.", "손으로 IP를 넣은 단말입니다. 그 주소를 DHCP 대역에서 빼거나 단말을 DHCP로 바꿉니다."),
    "RADIUS_DEAD": ("RADIUS 서버가 답하지 않습니다.", "서버까지 닿는지, 공유 키와 포트(1812)가 맞는지 봅니다."), "RADIUS_ALIVE": ("RADIUS 서버가 다시 답합니다.", ""), "ALLDEADSERVER": ("인증 서버가 모두 답하지 않습니다.", "서버와 경로를 봅니다. 로컬 계정으로 들어갈 수 있는지도 확인합니다."),
    "AUTHMGR": ("포트 인증 상태가 바뀌었습니다.", ""), "SECURITY_VIOLATION": ("인증 포트에 허용하지 않은 단말이 붙었습니다.", "host-mode와 붙은 MAC을 봅니다."), "LOST_ALL": ("스택이나 이중화 상대와 연결이 끊겼습니다.", "연결 케이블과 상대 장비 전원을 봅니다."), "INVALID_ARP": ("DAI가 이상한 ARP를 막았습니다.", "IP를 손으로 넣은 단말이거나 ARP 속이기입니다. 로그의 MAC을 찾습니다."),
    "STANDBY_NOT_READY": ("예비 RP가 준비되지 않았습니다.", "예비 모듈 상태와 버전을 봅니다."), "FMD_LICENSE_FAIL": ("FEX나 기능 라이선스가 없습니다.", "show license usage 로 봅니다."), "IF_DOWN_ERROR_DISABLED": ("보호 기능이 포트를 껐습니다.", "로그에 적힌 이유를 없앤 뒤 살립니다."), "IF_DOWN_NEIGHBOR": ("상대 쪽 문제로 포트가 내려갔습니다.", "상대 장비를 봅니다."),
    "UPDOWN": ("포트나 회선이 붙거나 끊겼습니다.", "같은 포트가 반복되면 케이블, 광모듈, 상대 장비를 봅니다."), "CHANGED": ("관리자가 포트를 켜거나 껐습니다(shutdown).", "일부러 한 것인지 확인합니다."),
    "ADJCHG": ("OSPF neighbor 상태가 바뀌었습니다.", "Dead timer expired면 hello가 끊긴 것이고, Interface down이면 회선이 먼저 끊긴 것입니다."), "ADJCHANGE": ("BGP neighbor가 붙거나 끊겼습니다.", "뒤에 적힌 이유와 바로 앞 NOTIFICATION 로그를 봅니다."),
    "NOTIFICATION": ("BGP가 끊으면서 이유를 알렸습니다.", "4/0은 hold time 만료, 6/2는 관리자가 끔, 2/2는 AS 번호 불일치입니다."), "NBRCHANGE": ("EIGRP neighbor가 붙거나 끊겼습니다.", "holding time expired면 hello가 끊긴 것입니다."), "BADAUTH": ("라우팅 인증이 상대와 다릅니다.", "키 번호와 비밀번호를 맞춥니다."),
    "ERR_DISABLE": ("보호 기능이 포트를 껐습니다.", "로그에 적힌 이유를 없앤 뒤 살립니다."), "ERR_RECOVER": ("꺼진 포트를 자동으로 되살리는 중입니다.", "원인이 남아 있으면 다시 꺼집니다."),
    "BLOCK_BPDUGUARD": ("단말 포트에 스위치나 공유기가 꽂혀 BPDU가 들어왔고, 루프를 막으려고 포트를 껐습니다.", "꽂힌 장비를 찾아 뺀 뒤 포트를 껐다 켭니다."), "ROOTGUARD_BLOCK": ("Root Guard 포트로 더 우선인 스위치가 들어와 막았습니다.", "아래쪽 스위치의 STP 우선순위를 봅니다."),
    "LOOPGUARD_BLOCK": ("BPDU가 갑자기 끊겨 Loop Guard가 막았습니다.", "광케이블 한 가닥이 끊겼는지 봅니다."), "BLOCK_PVID_LOCAL": ("양쪽 네이티브 VLAN이 달라 그 VLAN을 막았습니다.", "네이티브 VLAN을 맞춥니다."), "BLOCK_PVID_PEER": ("양쪽 네이티브 VLAN이 달라 상대 VLAN을 막았습니다.", "네이티브 VLAN을 맞춥니다."), "RECV_1Q_NON_TRUNK": ("트렁크가 아닌 포트로 태그가 붙은 BPDU가 왔습니다.", "상대는 트렁크, 이쪽은 액세스입니다. 방식을 맞춥니다."),
    "ROOTCHANGE": ("STP 루트가 바뀌었습니다.", "새로 꽂은 스위치가 있는지, 코어의 우선순위가 정해져 있는지 봅니다."), "TOPOTRAP": ("STP 구조가 바뀌었습니다.", "잦으면 오르내리는 포트를 찾습니다."),
    "MACFLAP_NOTIF": ("같은 MAC이 두 포트를 오갑니다.", "루프가 가장 흔한 원인입니다. 두 포트 아래를 확인합니다. 무선 로밍이나 서버 이중 연결이면 정상일 수 있습니다."), "DUPADDR": ("다른 장비가 이 장비와 같은 IP를 씁니다.", "로그의 MAC을 MAC 표에서 찾아 그 장비의 IP를 바꿉니다."), "DUPLICATE_IPADDR_DETECT": ("같은 IP를 쓰는 장비가 있습니다.", "로그의 MAC을 찾아 IP를 바꿉니다."),
    "DUPLEX_MISMATCH": ("양쪽 이중 모드가 다릅니다.", "양쪽 모두 자동으로 두거나 똑같이 고정합니다."), "NATIVE_VLAN_MISMATCH": ("양쪽 네이티브 VLAN 번호가 다릅니다.", "트렁크 양쪽의 네이티브 VLAN을 맞춥니다. 두 VLAN이 서로 섞입니다."),
    "PSECURE_VIOLATION": ("포트 보안에서 허용하지 않은 MAC이 붙었습니다.", "새 단말이나 허브인지 확인하고, 맞는 단말이면 기억한 MAC을 지웁니다."), "DHCP_SNOOPING_UNTRUSTED_PORT": ("사용자 포트에서 DHCP 서버 응답이 나왔습니다.", "공유기가 꽂힌 것입니다. 그 포트의 장비를 찾습니다."), "DHCP_SNOOPING_DENY": ("DHCP로 받지 않은 IP로 ARP를 보내 막았습니다.", "IP를 손으로 넣은 단말입니다. 등록하거나 DHCP를 쓰게 합니다."),
    "STATECHANGE": ("HSRP 역할이 바뀌었습니다.", "자주 바뀌면 두 장비 사이 L2 연결과 추적 대상을 봅니다."), "DIFFVIP1": ("두 장비의 HSRP 가상 IP가 다릅니다.", "같은 그룹의 가상 IP를 맞춥니다."), "BADAUTH2": ("HSRP 인증이 다릅니다.", "인증 값을 맞춥니다."),
    "L3DONTBNDL2": ("상대가 LACP를 보내지 않아 묶지 못했습니다.", "상대 포트의 묶음 설정을 봅니다."), "CANNOT_BUNDLE2": ("설정이 달라 묶음에 넣지 못했습니다.", "멤버 포트의 속도, VLAN, MTU를 맞춥니다."), "BUNDLE": ("포트가 묶음에 들어갔습니다.", ""), "UNBUNDLE": ("포트가 묶음에서 빠졌습니다.", "그 포트의 링크와 상대 LACP를 봅니다."),
    "LOGIN_FAILED": ("로그인에 실패했습니다.", "같은 IP가 반복되면 막고, 접속 허용 대역을 정합니다."), "LOGIN_SUCCESS": ("로그인했습니다.", "모르는 계정이나 IP인지 봅니다."), "QUIET_MODE_ON": ("로그인 실패가 많아 접속을 잠시 막았습니다.", "정해 둔 시간이 지나면 풀립니다."), "SSH2_UNEXPECTED_MSG": ("SSH 연결이 중간에 끊겼습니다.", ""), "AUTHFAIL": ("SNMP 커뮤니티나 계정이 틀렸습니다.", "로그의 IP가 관제 서버인지, 값이 맞는지 봅니다."),
    "CONFIG_I": ("누군가 설정을 바꿨습니다.", "장애 시각과 가까우면 무엇을 바꿨는지 확인합니다."), "CFGLOG_LOGGEDCMD": ("사용자가 친 설정 명령입니다.", ""), "RESTART": ("장비가 다시 켜졌습니다.", "정전이나 오류로 꺼졌는지 show version 의 재부팅 이유를 봅니다."), "RELOAD": ("재부팅 명령이 실행됐습니다.", "누가 했는지 확인합니다."),
    "MALLOCFAIL": ("메모리가 모자랍니다.", "기술 지원에 보낼 자료를 받고 재부팅 일정을 잡습니다. 버전 문제일 때가 많습니다."), "CPUHOG": ("한 프로세스가 CPU를 오래 썼습니다.", "반복되면 버전 문제인지 확인합니다."), "CPURISINGTHRESHOLD": ("CPU가 정한 기준을 넘었습니다.", "show processes cpu sorted 로 무엇이 쓰는지 봅니다."),
    "TCAM": ("하드웨어 표가 찼습니다.", "ACL이나 경로를 줄입니다."), "GBIC_SECURITY_CRYPT": ("지원하지 않는 광모듈입니다.", "정품이나 호환 모듈로 바꿉니다."), "NOT_SUPPORTED": ("지원하지 않는 광모듈입니다.", "모듈의 부품 번호를 확인합니다."), "RXPOWER_LOW": ("받는 빛이 약합니다.", "커넥터를 닦고 케이블과 모듈을 봅니다."), "THRESHOLD_VIOLATION": ("광모듈 값이 기준을 벗어났습니다.", "빛 세기와 온도를 봅니다."),
    "UDLD_PORT_DISABLED": ("한쪽 방향만 통해 UDLD가 포트를 껐습니다.", "광케이블 송수신 코어를 확인합니다."), "SHUTDOWN": ("방송 폭주로 포트를 껐습니다(storm-control).", "그 아래 루프를 찾습니다."), "FILTERED": ("방송이 한도를 넘어 일부를 버렸습니다(storm-control).", "그 아래 루프를 찾습니다."),
    "POWER_DENY": ("PoE 전력이 모자라 단말에 전기를 주지 못했습니다.", "남은 전력을 보고 우선순위를 정하거나 전원을 늘립니다."), "CONTROLLER_PORT_ERR": ("PoE 전원 오류입니다.", "단말과 케이블을 바꿔 봅니다."), "PWR_FAIL": ("전원이 고장 났거나 케이블이 빠졌습니다.", "전원 케이블과 모듈을 봅니다."), "PSUFAIL": ("전원 모듈이 고장 났습니다.", "교체합니다."), "FAN_FAIL": ("팬이 고장 났습니다.", "온도를 보며 교체를 서두릅니다."), "OVERTEMP": ("온도가 높습니다.", "냉방과 흡기구를 봅니다."),
    "RECVD_PKT_INV_SPI": ("상대가 이미 지운 터널 번호로 보냈습니다.", "양쪽 터널을 한 번 초기화하면 풀립니다."), "IKMP_MODE_FAILURE": ("VPN 1단계 값이 맞지 않습니다.", "암호 방식, 해시, DH 그룹, 비밀 키를 비교합니다."), "RECVD_PKT_MAC_ERR": ("VPN 패킷이 깨져서 왔습니다.", "회선 품질과 MTU를 봅니다."),
    "STACK_LINK_CHANGE": ("스택 케이블 상태가 바뀌었습니다.", "스택 케이블을 다시 꽂고 고리가 이어졌는지 봅니다."), "SWITCH_REMOVED": ("스택에서 스위치 한 대가 빠졌습니다.", "그 스위치의 전원과 스택 케이블을 봅니다."), "SWITCH_ADDED": ("스택에 스위치가 들어왔습니다.", ""), "SYNC": ("시각이 맞춰졌습니다.", ""), "UNSYNC": ("시각 서버와 연결이 끊겼습니다.", "NTP 서버까지 닿는지 봅니다."),
    "ACCESSLOGP": ("ACL이 통신을 막거나 통과시키고 남긴 기록입니다.", "denied면 출발지와 목적지가 막혀야 하는 통신인지 봅니다."), "ACCESSLOGDP": ("ACL이 남긴 기록입니다.", "denied면 막혀야 하는 통신인지 봅니다."), "IF_DOWN_LINK_FAILURE": ("링크가 끊겼습니다.", "케이블과 상대 장비를 봅니다."), "IF_DOWN_ADMIN_DOWN": ("관리자가 포트를 껐습니다.", ""), "IF_UP": ("포트가 올라왔습니다.", ""),
    "PEER_KEEP_ALIVE_RECV_FAIL": ("vPC 상대 확인 신호가 끊겼습니다.", "관리망 연결을 봅니다."), "FAILED": ("인증이나 동작이 실패했습니다.", "같은 줄의 이유를 봅니다."), "FAIL": ("인증에 실패했습니다.", "계정과 인증 서버 로그를 봅니다."),
}
ASA = {"106023": ("ACL이 막았습니다.", "막혀야 하는 통신인지 보고, 아니면 허용 줄을 넣습니다."), "106001": ("밖에서 시작한 연결을 막았습니다.", "서버 공개가 목적이면 NAT와 ACL을 봅니다."), "106015": ("연결 기록이 없는 TCP 패킷이라 버렸습니다.", "가는 길과 오는 길이 다른지(비대칭) 봅니다."), "106100": ("ACL에 맞은 기록입니다.", "permitted인지 denied인지 봅니다."), "302013": ("TCP 연결이 만들어졌습니다.", ""), "302014": ("TCP 연결이 끝났습니다.", "SYN Timeout이면 상대가 응답하지 않은 것이고, TCP Reset이면 한쪽이 끊은 것입니다."),
       "302015": ("UDP 연결이 만들어졌습니다.", ""), "302016": ("UDP 연결이 끝났습니다.", ""), "305006": ("NAT 변환을 만들지 못했습니다.", "NAT 규칙이 있는지, 주소가 모자라지 않은지 봅니다."), "305013": ("가는 쪽과 오는 쪽의 NAT 규칙이 다릅니다.", "NAT 규칙 순서와 VPN용 예외를 봅니다."), "313001": ("이 장비로 온 ICMP를 막았습니다.", ""), "710003": ("이 장비로 온 접속을 막았습니다.", "관리 접속이면 ssh, http 허용 대역을 봅니다."),
       "713902": ("VPN 협상에 실패했습니다.", "암호 방식과 비밀 키를 비교합니다."), "713903": ("VPN 협상 안내입니다.", ""), "750003": ("IKEv2 협상에 실패했습니다.", "양쪽 제안과 키를 비교합니다."), "104001": ("이중화에서 이 장비가 Active가 됐습니다.", "왜 넘어왔는지 show failover history 를 봅니다."), "104002": ("이중화에서 이 장비가 Standby가 됐습니다.", ""), "105005": ("이중화 감시 신호를 받지 못했습니다.", "이중화 링크를 봅니다."), "411001": ("포트가 올라왔습니다.", ""), "411002": ("포트가 내려갔습니다.", "케이블과 상대 장비를 봅니다."), "201010": ("연결 수 한도를 넘었습니다.", "출발지가 공격인지 봅니다."), "733100": ("위협 탐지 기준을 넘었습니다.", "어떤 대상인지 봅니다.")}
_SYS = re.compile(r"%([A-Z][A-Z0-9_]*(?:-[A-Z][A-Z0-9_]*)*)-(\d)-([A-Z0-9_]+)\s*:\s*([^\n]*)")


WHY = [(re.compile(a, re.I), b) for a, b in (
    (r"retry limit exceeded", "상대가 유니캐스트 응답을 열여섯 번까지 하지 않았습니다. 한쪽 방향만 통하거나 손실이 많은 회선, MTU 차이를 봅니다."), (r"holding time expired", "상대의 hello 가 정해진 시간 동안 오지 않았습니다. 회선 손실과 상대 CPU 를 봅니다."), (r"peer restarted", "상대 쪽 프로세스가 다시 시작했습니다."), (r"interface goodbye|peer termination", "상대가 스스로 끝냈습니다. 상대 설정이 바뀌었거나 인터페이스가 passive 가 된 것입니다."),
    (r"K-?value mismatch", "양쪽 EIGRP K 값이 다릅니다. metric weights 를 맞춥니다."), (r"Dead timer expired", "hello 가 dead 시간 동안 오지 않았습니다. 회선 손실과 상대 CPU, hello/dead 값을 봅니다."), (r"Interface down or detached|interface flap", "인터페이스가 먼저 끊겼습니다. 케이블과 광모듈부터 봅니다."), (r"over prefix limit", "받은 경로가 maximum-prefix 한도를 넘었습니다."), (r"hold time expired|BGP Notification sent, hold time", "상대의 keepalive 가 hold time 동안 오지 않았습니다. 회선 손실, MTU, 상대 CPU 를 봅니다."),
    (r"Admin(?:istrative)? ?(?:shutdown|\.)|User reset|Administratively", "사람이 끄거나 다시 시작했습니다."), (r"BFD (?:adjacency )?down|BFD peer", "BFD 가 먼저 끊김을 알아냈습니다. 회선 품질을 봅니다."), (r"mismatch(?:ed)? area", "양쪽 area 번호가 다릅니다. 같은 링크의 두 포트는 area 가 같아야 합니다."), (r"Mismatch(?:ed)? Authentication", "양쪽 인증 방식이나 키가 다릅니다."), (r"remote AS|Bad Peer AS", "AS 번호가 상대 설정과 다릅니다."))]


def r_log(t: str, f: str) -> dict | None:
    G: dict = {}
    last: dict = {}      # 포트마다 마지막 상태
    first = None
    for l in t.split("\n"):
        for m in _SYS.finditer(l):
            g = G.setdefault((m[1], m[3]), {"sev": int(m[2]), "n": 0, "msg": [], "up": 0, "down": 0, "on": Counter()})
            g["n"] += 1
            g["sev"] = min(g["sev"], int(m[2]))
            if len(g["msg"]) < 3:
                g["msg"].append(m[4].strip()[:170])
            if p := re.search(IF, m[4]):
                g["on"][p[0].rstrip(":.")] += 1
                if m[3] in ("UPDOWN", "IF_UP", "IF_DOWN_LINK_FAILURE", "CHANGED"):
                    last[p[0].rstrip(":.")] = "up" if re.search(r"to up\b|is up\b", m[4]) else "down"
            elif p := re.search(IP, m[4]):
                g["on"][p[0]] += 1
            g["down"] += bool(re.search(r"(?i)to down|is down|down$|- down|\bDown\b|shut down", m[4]))
            if first is None and (g["down"] or int(m[2]) <= 4):
                first = (m[3], m[4].strip()[:150])
    if not G:
        return None
    n = sum(g["n"] for g in G.values())
    bad, info, nxt = [], [], []
    for (fac, k), g in sorted(G.items(), key=lambda x: (x[1]["sev"], -x[1]["n"])):
        w = (ASA if fac == "ASA" else LOG).get(k)
        on = ", ".join(f"{a}{f' {c}번' if c > 1 else ''}" for a, c in g["on"].most_common(3))
        r = ERRDIS.get(next((y for y in ERRDIS if k == "ERR_DISABLE" and re.search(rf"\b{y}\b", " ".join(g["msg"]))), ""), "")
        line = _b(f"%{fac}-{g['sev']}-{k}{f' · {g[chr(110)]}번' if g['n'] > 1 else ''}", (f"{w[0]} {r or w[1]}".strip() if w else f"이 로그의 뜻은 적어 두지 않았습니다. 원문: {g['msg'][0]}") + "".join(f" **로그에 적힌 이유:** {b}" for b in dict.fromkeys(b for a, b in WHY if a.search(" ".join(g["msg"])))) + (f" 대상: {on}." if on else ""))
        (info if w and not w[1] or not w and g["sev"] >= 6 or k in ("LOGIN_SUCCESS",) or (g["sev"] >= 5 and not g["down"] and k in ("UPDOWN", "IF_UP")) else bad).append(line)
        p = g["on"].most_common(1)[0][0] if g["on"] else ""
        if k in ("UPDOWN", "IF_DOWN_LINK_FAILURE", "DUPLEX_MISMATCH") and p and re.match(IF, p):
            nxt += [go(f, "if.detail", "오류와 마지막으로 끊긴 때", port=p)]
        elif k in ("ERR_DISABLE", "BLOCK_BPDUGUARD", "PSECURE_VIOLATION"):
            nxt += _errfix(f, p if re.match(IF, p) else "")
        elif k == "MACFLAP_NOTIF":
            q = re.search(r"Host (\S+) in vlan (\d+)", " ".join(g["msg"]))
            nxt += [raw(f"show mac address-table address {q[1]}", "그 MAC이 지금 어느 포트에 있는지") if q else "", go(f, "stp.tcn", "STP 변경이 오는 포트")]
        elif k == "ADJCHG":
            nxt += [go(f, "ospf.nei", "지금 neighbor 상태")]
        elif k in ("ADJCHANGE", "NOTIFICATION", "MAXPFX", "MAXPFXEXCEED", "NBR_RESET"):
            nxt += [go(f, "bgp.sum", "지금 neighbor 상태")]
    flap = [(p, G[k]["on"][p]) for k in G if k[1] == "UPDOWN" and k[0] in ("LINK", "LINEPROTO", "ETHPORT") for p in G[k]["on"] if G[k]["on"][p] >= 4]
    stay = [p for p, v in last.items() if v == "down"]
    ok = "참고만 할 로그: " + "; ".join(re.sub(r"^- |\*\*", "", x) for x in info[:3]) if info else ""
    tip = f"붙여 넣은 순서로 가장 먼저 난 것은 {first[0]}입니다. 뒤따른 로그는 그 결과일 때가 많으니 여기서부터 보세요." if first and len(G) > 1 else ""
    if last:
        ok = (f"이 로그의 마지막에 내려가 있는 포트: {', '.join(stay[:8])}" if stay else "로그에 나온 포트는 마지막에 모두 다시 올라왔습니다.") + (f". 여러 번 오르내린 포트: {', '.join(dict.fromkeys(p for p, _ in flap))}" if flap else "") + ("\n- " + ok if ok else "")
    return _res("장비 로그", f"로그 {n}줄, 종류 {len(G)}가지를 읽었습니다." + (" **위험한 순서로 적었습니다.**" if len(bad) > 1 else ""), bad, nxt, ok, tip)


# ================================================================ ping, 경로 추적
def r_ping(t: str, f: str) -> dict | None:
    m = re.search(r"Success rate is (\d+) percent \((\d+)/(\d+)\)(?:, round-trip min/avg/max = (\d+)/(\d+)/(\d+) ms)?", t)
    to = re.search(rf"(?:Echos to|PING|Pinging|Ping)\s+(?:\S+\s+[\[(])?({IP})", t) or re.search(rf"({IP})", t)
    ip = to[1] if to else ""
    if m:
        rate, got, sent = int(m[1]), int(m[2]), int(m[3])
        pat = "".join(x.strip() for x in re.findall(r"^[!.UNMQ&?]{2,}\s*$", t, re.M))
        bad, nxt = [], []
        if "M" in pat:
            bad.append(_b("M", "패킷이 커서 쪼개야 하는데 쪼개지 못하게 했습니다. 중간 회선의 MTU가 더 작습니다."))
        if "U" in pat:
            bad.append(_b("U", "중간 장비가 목적지에 갈 수 없다고 알려 왔습니다. 경로가 없거나 ACL이 막은 것입니다."))
        if rate == 0 and not bad:
            bad.append(_b("응답이 하나도 없음", "경로가 없거나, 상대가 꺼졌거나, 돌아오는 경로가 없거나, ICMP를 막아 둔 것입니다."))
        elif 0 < rate < 100:
            if pat and re.fullmatch(r"\.!+", pat) and sent >= 5:
                bad = []
            elif re.search(r"(?:!\.){2,}|(?:\.!){2,}", pat):
                bad.append(_b(f"번갈아 빠짐 ({got}/{sent})", "하나 걸러 하나씩 빠집니다. 길이 두 개인데 한쪽만 고장 났을 때 이렇게 됩니다. 이중 경로와 묶음의 멤버를 봅니다."))
            else:
                bad.append(_b(f"일부 빠짐 ({got}/{sent})", "회선 오류, 과부하, 응답 제한 가운데 하나입니다. 100번 이상 보내 비율을 다시 봅니다."))
        if bad:
            nxt = [go(f, "route.find", "가는 경로", ip=ip), go(f, "arp.find", "같은 대역이면 MAC이 배워졌는지", ip=ip), go(f, "net.trace", "어디까지 가는지", ip=ip)]
        ok = f"응답 시간은 평균 {m[5]}ms, 가장 느린 것 {m[6]}ms입니다." if m[5] else ""
        if pat and re.fullmatch(r"\.!+", pat):
            ok = "첫 번째만 빠진 것은 상대의 MAC을 알아내는(ARP) 동안이라 정상입니다." + ("\n- " + ok if ok else "")
        return _res(f"ping {ip}".strip(), f"{sent}번 보내 {got}번 응답받았습니다({rate}%). " + ("**상대까지 닿지 않습니다.**" if rate == 0 else "**일부가 빠집니다.**" if bad else "정상입니다."), bad, nxt, ok)
    w = re.search(r"\((\d+)% (?:loss|손실)\)|(\d+(?:\.\d+)?)% packet loss", t)
    nohost = re.search(r"could not find host (\S+?)\.|Ping 요청에서 (\S+) 호스트를 찾을 수 없습니다|(?:unknown host|Name or service not known|Temporary failure in name resolution)", t)
    if nohost:
        return _res("ping", "**이름을 IP로 바꾸지 못했습니다.**", [_b("DNS 문제", "ping은 시작도 못 했습니다. 주소를 IP로 바꿔서 해 보고, 되면 DNS 서버를 봅니다.")], [raw("nslookup example.com", "DNS가 답하는지"), raw("ipconfig /all", "PC에 설정된 DNS 서버")])
    if not w:
        return None
    loss = float(w[1] or w[2])
    bad = []
    if re.search(r"Destination host unreachable|대상 호스트에 연결할 수 없습니다", t):
        fr = re.search(rf"(?:Reply from|^)\s*({IP})\S*\s*(?:의 응답)?:?\s*(?:Destination host unreachable|대상 호스트에 연결할 수 없습니다)", t, re.M)
        bad.append(_b("대상 호스트에 연결할 수 없음", (f"{fr[1]} 에서 알려 왔습니다. " if fr else "") + "알려 온 IP가 내 PC이면 같은 대역에서 상대 MAC을 찾지 못한 것이고, 게이트웨이면 그 너머로 가는 경로가 없는 것입니다."))
    if re.search(r"TTL expired|TTL이 만료", t):
        bad.append(_b("TTL 만료", "패킷이 같은 곳을 빙빙 돕니다. 라우팅 루프입니다. tracert로 반복되는 두 IP를 찾습니다."))
    if re.search(r"General failure|일반 오류", t):
        bad.append(_b("일반 오류", "PC가 패킷을 내보내지도 못했습니다. IP 설정, 랜 어댑터, 백신이나 VPN 프로그램을 봅니다."))
    if loss >= 100 and not bad:
        bad.append(_b("응답이 하나도 없음", "상대가 꺼졌거나, 경로가 없거나, 상대 방화벽이 ping을 막은 것입니다. 윈도우 PC는 기본으로 ping을 막으니 서비스 포트로도 확인합니다."))
    elif 0 < loss < 100:
        bad.append(_b(f"{loss:g}% 빠짐", "회선 오류나 과부하, 무선이면 신호가 약한 것입니다. 게이트웨이부터 차례로 ping해서 어느 구간부터 빠지는지 봅니다."))
    ms = [float(x) for x in re.findall(r"(?:time|시간)[=<]\s?(\d+(?:\.\d+)?)\s?ms", t)]
    ok = f"응답 시간은 {min(ms):g} ~ {max(ms):g}ms입니다." + (" 편차가 큽니다. 회선이 붐비거나 무선일 수 있습니다." if len(ms) > 2 and max(ms) > 50 and max(ms) > 5 * (min(ms) + 1) else "") if ms else ""
    return _res(f"ping {ip}".strip(), ("**상대까지 닿지 않습니다.**" if loss >= 100 else f"**{loss:g}%가 빠집니다.**" if loss else "**상대에게 닿지 않았습니다.** 손실이 0%로 나와도 응답한 것은 상대가 아니라 중간 장비입니다." if bad else "빠진 것 없이 응답받았습니다."), bad, [raw(f"tracert {ip}", "어디까지 가는지") if ip else "", raw("ipconfig /all", "내 IP, 게이트웨이, DNS")] if bad else [], ok)


def r_trace(t: str, f: str) -> dict | None:
    if not re.search(r"(?i)trac(?:e|ing)|경로 추적", t):
        return None
    H2 = []
    for l in t.split("\n"):
        if m := re.match(r"^\s*(\d{1,2})\s+(.*\S)", l):
            ip = re.search(rf"(?<![\d.])({IP})(?![\d.])", m[2])
            if ip or "*" in m[2]:
                ms = [float(x) for x in re.findall(r"<?(\d+(?:\.\d+)?)\s?(?:ms|msec|밀리초)", m[2])]
                H2.append((int(m[1]), ip[1] if ip else "", ms, m[2]))
    if len(H2) < 2:
        return None
    dst = re.search(rf"(?i)(?:route to|tracing route to|대한 경로 추적|to)\s+(?:\S+\s+[\[(])?({IP})", t) or re.search(rf"({IP})", t)
    dst = dst[1] if dst else ""
    live = [h for h in H2 if h[1]]
    seq = [h[1] for h in live]
    bad, nxt = [], []
    rep = [x for x, n in Counter(seq).items() if n >= 3]
    done = bool(live) and live[-1][1] == dst and H2[-1][1] == dst
    if rep:
        bad.append(_b(f"루프: {' ↔ '.join(rep[:3])}", "같은 장비가 반복해서 나옵니다. 두 장비가 서로를 다음 홉으로 가리키고 있습니다. 두 장비의 라우팅 표에서 이 목적지로 가는 경로를 봅니다."))
        nxt.append(go(f, "route.find", "반복되는 두 장비에서 모두", ip=dst))
    elif not live:
        bad.append(_b("첫 홉부터 응답 없음", "게이트웨이가 응답하지 않거나 추적을 막아 둔 것입니다. 게이트웨이로 ping부터 합니다."))
    elif not done and not H2[-1][1]:
        bad.append(_b(f"{live[-1][0]}번째 {live[-1][1]} 다음부터 응답 없음", "그 장비의 다음 구간이 끊겼거나, 목적지로 가는 경로가 없거나, 돌아오는 경로가 없거나, 방화벽이 막은 것입니다."))
        nxt += [go(f, "route.find", f"{live[-1][1]} 장비에서 목적지로 가는 경로", ip=dst)]
    if k := re.search(r"!([HNPXA])\b|!(\d+)", t):
        bad.append(_b(f"!{k[1] or k[2]}", {"H": "마지막 장비가 상대 호스트를 찾지 못했습니다.", "N": "마지막 장비에 그 대역으로 가는 경로가 없습니다.", "A": "ACL이 막았습니다.", "X": "ACL이나 방화벽이 막았습니다.", "P": "상대가 그 프로토콜을 받지 않습니다."}.get(k[1] or "", "중간 장비가 막았습니다.")))
    jump = None
    for a, b in zip(live, live[1:]):
        if a[2] and b[2] and min(b[2]) - min(a[2]) >= 50 and all(not c[2] or min(c[2]) - min(a[2]) >= 40 for c in live[live.index(b):]):
            jump = jump or (a, b)
    star = [h[0] for h in H2 if not h[1] and h[0] < (live[-1][0] if live else 0)]
    ok = (f"목적지까지 {live[-1][0]}번 만에 갔습니다." if done else "") + (("\n- " if done else "") + f"{', '.join(map(str, star[:5]))}번째의 별표는 그 장비가 추적에 답하지 않은 것뿐이라 문제가 아닙니다." if star and live else "")
    tip = f"{jump[0][1]} 와 {jump[1][1]} 사이에서 {min(jump[1][2]) - min(jump[0][2]):.0f}ms가 늘고 그 뒤로도 유지됩니다. 먼 구간이거나 그 회선이 붐비는 것입니다." if jump else ""
    return _res(f"경로 추적 {dst}".strip(), "**길이 도는 곳이 있습니다.**" if rep else f"**{live[-1][1] if live else '첫 구간'}까지만 갑니다.**" if bad else "목적지까지 갑니다." if done else "끝까지 갔는지 이 출력만으로는 알 수 없습니다.", bad, nxt, ok.strip("\n- "), tip)


# ================================================================ ARP, 경로, VPN, PC
def r_arp(t: str, f: str) -> dict | None:
    if not re.search(r"(?i)^\s*(?:Protocol\s+Address|Address\s+Age|Address\s+Age \(min\)|IP ADDRESS|Internet Address|MAC Address\s+Address)", t, re.M):
        return None
    L = re.findall(rf"^\s*(?:Internet\s+)?({IP})\s+(\S+)\s+([0-9a-fA-F]{{4}}\.[0-9a-fA-F]{{4}}\.[0-9a-fA-F]{{4}}|(?i:incomplete)|INCOMPLETE)", t, re.M)
    if not L:
        return None
    inc = [x[0] for x in L if x[2].lower().startswith("incomplete")]
    same = [(m, [x[0] for x in L if x[2] == m]) for m, n in Counter(x[2] for x in L if "." in x[2]).items() if n >= 3]
    bad = [_b(f"MAC을 못 찾은 IP {len(inc)}개", ", ".join(inc[:10]) + (" 등" if len(inc) > 10 else "") + ". 찾는 통신은 있었는데 답이 없었습니다. 단말이 꺼졌거나, VLAN이 다르거나, IP가 없는 것입니다. 많은 IP가 한꺼번에 이러면 누가 대역을 훑고 있는 것일 수 있습니다.")] if inc else []
    for m, ips in same[:3]:
        bad.append(_b(f"한 MAC에 IP {len(ips)}개 ({m})", f"{', '.join(ips[:5])}. 가상화 서버, 방화벽, 이중화 가상 IP라면 정상입니다. 일반 PC라면 ARP 속이기를 의심합니다."))
    return _res("ARP 표", f"ARP {len(L)}개를 읽었습니다." + (" **볼 것이 있습니다.**" if bad else " MAC을 못 찾은 항목은 없습니다."), bad, [go(f, "net.ping", "다시 찾게 한 뒤 ARP를 다시 봄", ip=inc[0]), go(f, "vlan.list", "단말 포트의 VLAN이 맞는지")] if inc else [])


def r_route(t: str, f: str) -> dict | None:
    if re.search(r"% ?(?:Network|Subnet) not in table", t):
        return _res("경로 찾기", "**이 목적지로 가는 경로가 없습니다.**", [_b("경로 없음", "딱 맞는 대역이 라우팅 표에 없습니다. 기본 경로가 있으면 그쪽으로 갑니다. 이 명령은 기본 경로를 보여 주지 않으므로 함께 확인합니다.")],
                    [raw("show ip route 0.0.0.0", "기본 경로가 있는지"), go(f, "route.showstatic"), go(f, "ospf.nei", "동적 라우팅 neighbor가 붙어 있는지")])
    m = re.search(rf"Routing entry for ({IP}/\d+)[^\n]*\n\s*Known via \"([^\"]+)\", distance (\d+), metric (\d+)", t)
    if m:
        nh = re.findall(rf"^\s*\*?\s*({IP})(?:, from {IP})?(?:, [\w:. ]+ ago)?(?:, via (\S+))?", t[m.end():], re.M)
        con = "connected" in m[2] or "directly connected" in t
        ago = re.search(r"Last update from \S+ .*?, (\S+) ago", t)
        how = {"static": "손으로 넣은 정적 경로", "connected": "직접 연결된 대역"}.get(m[2], f"{m[2]}로 배운 경로")
        d0 = m[1] == "0.0.0.0/0"
        return _res("경로 찾기", f"{m[1]} 경로를 씁니다. {how}이고 AD {m[3]}, 메트릭 {m[4]}입니다." + (" **따로 배운 경로가 없어 기본 경로로 나갑니다.**" if d0 else ""), [], [go(f, "route.fib", "하드웨어가 실제로 보내는 길", ip=m[1].split("/")[0])] if not con else [],
                    ("다음 홉: " + ", ".join(a + (f" ({b.rstrip(',')})" if b else "") for a, b in nh[:4])) if nh and not con else "", f"이 경로는 {_ago(ago[1])} 전에 바뀌었습니다." if ago else "")
    if (h := re.search(r'^IP Route Table for VRF "([^"]+)"', t, re.M)) and h[1] != "management":
        nh = re.search(rf"^0\.0\.0\.0/0, ubest.*\n\s*\*via ({IP})", t, re.M)
        n = len(re.findall(rf"^{IP}/\d+, ubest", t, re.M))
        return _res(f"라우팅 표({h[1]})", f"기본 경로는 {nh[1]}(으)로 나갑니다." if nh else "**기본 경로가 없습니다.**", [] if nh else [_b("기본 경로 없음", "모르는 목적지로 가는 통신은 모두 버립니다. 바깥으로 나가야 하는 장비라면 문제입니다. 표의 일부만 붙여 넣은 것은 아닌지도 보세요.")],
                    [] if nh else [go(f, "route.showstatic", "정적 경로가 빠졌는지"), go(f, "ospf.nei", "neighbor가 끊겨 못 배운 것인지")], f"대역 {n}개가 보입니다.", "특정 목적지가 안 되면 show ip route <목적지 IP> 결과를 붙여 넣어 주세요.")
    if re.search(r"^Gateway of last resort is", t, re.M):
        g = re.search(rf"^Gateway of last resort is (?:not set|({IP}))", t, re.M)
        R = re.findall(r"^([A-Z])[\s*]", t.split("Gateway of last resort")[1], re.M)
        c = Counter(R)
        N = {"C": "직접 연결", "L": "내 주소", "S": "정적", "O": "OSPF", "B": "BGP", "D": "EIGRP", "R": "RIP", "i": "IS-IS"}
        bad = [] if g and g[1] else [_b("기본 경로 없음", "모르는 목적지로 가는 통신은 모두 버립니다. 인터넷이나 상위망으로 나가야 하는 장비라면 문제입니다.")]
        return _res("라우팅 표", "**기본 경로가 없습니다.**" if bad else f"기본 경로는 {g[1]}(으)로 나갑니다.", bad, [go(f, "route.showstatic", "정적 경로가 빠졌는지"), go(f, "ospf.nei", "neighbor가 끊겨 못 배운 것인지")] if bad else [], "경로 수: " + ", ".join(f"{N.get(k, k)} {v}" for k, v in c.most_common(7)) if c else "", "특정 목적지가 안 되면 show ip route <목적지 IP> 결과를 붙여 넣어 주세요.")
    return None


def r_ipsec(t: str, f: str) -> dict | None:
    B = re.split(r"(?=^\s*(?:local\s+ident|Crypto map tag))", t, flags=re.M)
    L, cur = [], ""
    for b in B:
        if p := re.search(rf"(?:current_peer:?|remote crypto endpt\.?:)\s*({IP})", b):
            cur = p[1]
        e, d = re.search(r"#pkts encaps:\s*(\d+)", b), re.search(r"#pkts decaps:\s*(\d+)", b)
        if e and d:
            li, ri = re.search(rf"local\s+ident[^:]*:\s*\(({IP})/({IP})", b), re.search(rf"remote\s+ident[^:]*:\s*\(({IP})/({IP})", b)
            L.append((cur or "상대", int(e[1]), int(d[1]), f"{li[1]} → {ri[1]}" if li and ri else ""))
    if not L:
        return None
    bad = []
    for p, e, d, n in L:
        w = f"{p}{' (' + n + ')' if n else ''}"
        if e and not d:
            bad.append(_b(f"{w} 보냄 {e:,}, 받음 0", "우리는 보내는데 돌아오는 것이 없습니다. 상대에서 터널이 안 맺어졌거나, 상대의 돌아오는 경로와 정책이 없거나, 중간에서 ESP(프로토콜 50)나 UDP 4500이 막힌 것입니다. 상대 쪽에서도 같은 출력을 봐야 합니다."))
        elif d and not e:
            bad.append(_b(f"{w} 보냄 0, 받음 {d:,}", "상대가 보낸 것은 오는데 우리가 보내지 않습니다. 우리 쪽 경로가 터널로 향하는지, NAT 예외가 빠졌는지 봅니다."))
        elif not e and not d:
            bad.append(_b(f"{w} 양쪽 0", "이 구간으로 오간 통신이 없습니다. 통신을 한 번 일으킨 뒤 다시 보고, 그래도 0이면 암호화 대상(ACL)이 맞는지 봅니다."))
    er = re.search(r"#send errors\s+(\d+)", t)
    return _res("VPN 2단계(IPsec)", f"구간 {len(L)}개 가운데 **{len(bad)}개가 한쪽 또는 양쪽으로 통하지 않습니다.**" if bad else f"구간 {len(L)}개가 모두 양방향으로 통합니다.", bad, [go(f, "vpn.p1", "1단계가 맺어져 있는지"), go(f, "nat.show", "VPN으로 갈 통신이 NAT 되는지"), go(f, "route.find", "상대 대역으로 가는 경로", ip=L[0][3].split(" → ")[-1]) if L[0][3] else ""] if bad else [],
                f"보내기 오류가 {er[1]}개 있습니다." if er and int(er[1]) else "")


IKE = {"MM_NO_STATE": "1단계를 시작만 했습니다. 상대가 응답하지 않거나 암호 방식이 하나도 맞지 않습니다.", "MM_SA_SETUP": "방식은 맞췄고 키 교환 전입니다. 계속 이 상태면 다음 패킷이 막힌 것입니다.", "MM_KEY_EXCH": "키 교환까지 했지만 서로를 확인하지 못했습니다. 비밀 키(pre-shared key)가 다를 때가 가장 많습니다.",
       "MM_WAIT_MSG2": "첫 패킷을 보냈는데 답이 없습니다. 상대까지 닿지 않거나, UDP 500이 막혔거나, 상대에 이쪽 설정이 없습니다.", "MM_WAIT_MSG3": "답을 보냈는데 다음 패킷이 오지 않습니다. 돌아가는 길이나 방화벽을 봅니다.", "MM_WAIT_MSG4": "키 교환에 대한 답이 없습니다. UDP 500과 4500이 막혔는지 봅니다.",
       "MM_WAIT_MSG5": "상대의 확인 패킷을 기다립니다. 비밀 키가 다르거나 UDP 4500이 막혔습니다.", "MM_WAIT_MSG6": "상대가 우리를 확인해 주지 않습니다. 비밀 키가 다를 때가 가장 많습니다.", "AM_NO_STATE": "1단계를 시작만 했습니다(aggressive)."}


def r_ike(t: str, f: str) -> dict | None:
    L = re.findall(r"\b(MM_[A-Z0-9_]+|AM_[A-Z_]+|QM_IDLE)\b", t)
    v2 = re.findall(rf"({IP})/\d+\s+({IP})/\d+\s+\S+\s+(READY|IN-NEG|DELETE|UP-ACTIVE|UP-IDLE)", t)
    if not L and not v2:
        return None
    bad = [_b(f"{s}{f' {n}개' if n > 1 else ''}", IKE[s] + (" 지워지는 중이거나 계속 다시 시도하고 있습니다." if s == "MM_NO_STATE" and "deleted" in t else "")) for s, n in Counter(L).items() if s in IKE]
    bad += [_b(f"{b} {s}", "협상 중입니다. 몇 초가 지나도 READY가 아니면 암호 제안, 비밀 키, 상대 ID를 비교합니다." if s == "IN-NEG" else "지워지는 중입니다.") for a, b, s in v2 if s in ("IN-NEG", "DELETE")]
    good = sum(1 for s in L if s in ("QM_IDLE", "MM_ACTIVE", "AM_ACTIVE")) + sum(1 for x in v2 if x[2] in ("READY", "UP-ACTIVE", "UP-IDLE"))
    return _res("VPN 1단계(IKE)", f"**1단계가 끝나지 않은 상대가 있습니다.** 정상 {good}개" if bad else f"1단계가 맺어진 상대 {good}개입니다. 정상입니다.", bad, [go(f, "vpn.debug", "어디서 맞지 않는지. 짧게 켜고 끕니다"), go(f, "log.filter", "협상 실패 로그")] if bad else [go(f, "vpn.p2", "2단계에서 실제로 오가는지")],
                "", "" if bad else "1단계가 정상이어도 통신이 안 될 수 있습니다. 2단계의 encaps와 decaps가 함께 늘어나는지 봅니다.")


def r_pc(t: str, f: str) -> dict | None:
    if not re.search(r"IPv4 주소|IPv4 Address|자동 구성 IPv4|Autoconfiguration IPv4|미디어 연결 끊김|Media disconnected", t):
        return None
    B = re.split(r"(?m)^(?=\S.*(?:어댑터|adapter).*:\s*$)", t)
    val = lambda b, k: [x.strip() for x in re.findall(rf"(?:{k})[ .]*:\s*([^\n]*)", b)]      # noqa: E731
    bad, ok, live = [], [], 0
    for b in B:
        nm = re.match(r"(?:.*?(?:어댑터|adapter))\s+(.*?):\s*$", b.split("\n")[0])
        nm = nm[1] if nm else "랜 카드"
        ip = [re.match(IP, x)[0] for x in val(b, r"(?:자동 구성 )?IPv4 주소|(?:Autoconfiguration )?IPv4 Address") if re.match(IP, x)]
        if not ip:
            continue
        live += 1
        mask = next((x for x in val(b, "서브넷 마스크|Subnet Mask") if re.match(IP, x)), "")
        gw = re.findall(rf"(?:기본 게이트웨이|Default Gateway)[ .]*:[^\n]*?({IP})?\s*(?:\n\s+({IP})\s*)?(?:\n|$)", b)
        gw = next((x for g in gw for x in g if x), "")
        dns = []
        if m := re.search(rf"(?:DNS 서버|DNS Servers)[ .]*:\s*(\S+)((?:\n\s+[0-9a-fA-F:.%]+\s*$)*)", b, re.M):
            dns = [x for x in (m[1] + " " + m[2]).split() if re.fullmatch(IP, x)]
        a = ip[0]
        if a.startswith("169.254."):
            bad.append(_b(f"{nm} {a}", "DHCP 서버에서 IP를 받지 못해 PC가 스스로 정한 주소입니다. 이 상태로는 통신이 안 됩니다. 랜선과 스위치 포트의 VLAN, DHCP 서버를 봅니다."))
            continue
        if re.search(r"\(중복\)|\(Duplicate\)|\(복제", b):
            bad.append(_b(f"{nm} {a} 중복", "같은 IP를 쓰는 장비가 또 있습니다."))
        virt = re.search(r"(?i)vEthernet|VMware|VirtualBox|Hyper-V|WSL|Docker|Loopback", nm + b[:300])
        if not gw:
            (ok if virt else bad).append(f"{nm} {a}: 가상 어댑터라 게이트웨이가 없어도 됩니다." if virt else _b(f"{nm} {a} 게이트웨이 없음", "같은 대역 밖으로 나갈 수 없습니다. IP를 손으로 넣었다면 게이트웨이를 채웁니다."))
        elif mask:
            try:
                n = ipaddress.ip_network(f"{a}/{mask}", strict=False)
                if ipaddress.ip_address(gw) not in n:
                    bad.append(_b(f"{nm} 게이트웨이가 다른 대역", f"내 대역은 {n}인데 게이트웨이는 {gw}입니다. 마스크나 게이트웨이를 잘못 넣었습니다."))
                else:
                    ok.append(f"{nm}: {a} ({n}), 게이트웨이 {gw}" + (f", DNS {', '.join(dns[:3])}" if dns else ""))
            except ValueError:
                bad.append(_b(f"{nm} 마스크 {mask}", "올바른 서브넷 마스크가 아닙니다."))
        if gw and not dns and re.search(r"DNS 서버|DNS Servers|DHCP", b):
            bad.append(_b(f"{nm} DNS 서버 없음", "IP로는 되는데 이름으로는 접속이 안 됩니다."))
    if not live and not re.search(r"미디어 연결 끊김|Media disconnected", t):
        return None
    if not live:
        bad.append(_b("연결된 랜 카드 없음", "모든 어댑터가 미디어 연결 끊김입니다. 랜선이 빠졌거나 스위치 포트가 꺼졌거나 무선이 꺼져 있습니다."))
    return _res("PC의 IP 설정", "**IP 설정에 문제가 있습니다.**" if bad else "IP 설정 자체는 이상이 없습니다.", bad, [raw("ipconfig /release", "IP 놓기"), raw("ipconfig /renew", "IP 다시 받기")] if any("169.254" in x for x in bad) else [raw(f"ping {g[0]}", "게이트웨이까지 닿는지") if (g := re.findall(rf"게이트웨이 ({IP})", " ".join(ok))) else ""], "\n- ".join(ok[:4]))


# ================================================================ 트렁크, PoE, 버전, 명령 오류
def _vset(s: str) -> set:
    out: set = set()
    for x in re.findall(r"(\d+)(?:-(\d+))?", s):
        out |= set(range(int(x[0]), int(x[1] or x[0]) + 1))
    return out


def r_trunk(t: str, f: str) -> dict | None:
    if not re.search(r"Vlans allowed", t, re.I):
        return None
    S = {}
    for k, rx in (("mode", r"^Port\s+(?:Mode|Native)"), ("allow", r"^Port\s+Vlans? allowed on trunk"), ("act", r"^Port\s+Vlans? allowed and active"), ("fwd", r"^Port\s+Vlans? in spanning tree forwarding|^Port\s+STP Forwarding")):
        if m := re.search(rf"(?:{rx})" + r"[^\n]*\n(.*?)(?=^Port\s|\Z)", t, re.M | re.S | re.I):
            cur, D = "", {}
            for l in m[1].split("\n"):
                if x := re.match(rf"^\s*({IF})\s+(.*)$", l):
                    cur = x[1]
                    D[cur] = x[2]
                elif cur and re.match(r"^\s+[\d,\- ]+$", l):
                    D[cur] += "," + l.strip()
            S[k] = D
    if not S.get("allow"):
        return None
    bad, nxt, ok = [], [], []
    nat = {p: re.findall(r"\d+", x)[-1] for p, x in S.get("mode", {}).items() if re.findall(r"\d+", x) and "trunking" in x}
    for p, a in S["allow"].items():
        A, B, D = _vset(a), _vset(S.get("act", {}).get(p, "")), _vset(S.get("fwd", {}).get(p, ""))
        if S.get("act") and len(A) < 1000 and (z := sorted(A - B)):
            bad.append(_b(f"{p} 허용했지만 이 스위치에 없는 VLAN", f"{', '.join(map(str, z[:15]))}. VLAN을 만들지 않으면 지나가지 않습니다."))
            nxt.append(go(f, "vlan.create", "빠진 VLAN 만들기", vlan=str(z[0])))
        if S.get("fwd") and (z := sorted(B - D)):
            bad.append(_b(f"{p} STP가 막은 VLAN", f"{', '.join(map(str, z[:15]))}. 예비 링크면 정상입니다. 이 포트가 하나뿐인 업링크라면 문제입니다."))
            nxt.append(go(f, "stp.show", "막은 이유와 루트", vlan=str(z[0])))
        if not A:
            bad.append(_b(f"{p} 허용한 VLAN 없음", "아무 VLAN도 지나가지 못합니다."))
        ok.append(f"{p}: {'모든 VLAN 허용' if len(A) >= 4000 else '허용 ' + a.strip()[:60]}" + (f", 네이티브 {nat[p]}" if p in nat else ""))
    return _res("트렁크 포트", f"트렁크 {len(S['allow'])}개 가운데 **볼 것이 {len(bad)}개 있습니다.**" if bad else f"트렁크 {len(S['allow'])}개에서 빠지거나 막힌 VLAN이 없습니다.", bad, nxt, "\n- ".join(ok[:6]), "네이티브 VLAN과 허용 VLAN은 상대 스위치에서도 같은지 비교해야 합니다.")


def r_poe(t: str, f: str) -> dict | None:
    m = re.search(r"Available:\s*([\d.]+)\(w\)\s+Used:\s*([\d.]+)\(w\)\s+Remaining:\s*([\d.]+)", t) or re.search(r"^\s*\d+\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*$", t, re.M)
    if not m or not re.search(r"(?i)inline|Oper|\(w\)|Watts", t):
        return None
    av, us, re_ = float(m[1]), float(m[2]), float(m[3])
    L = re.findall(rf"^\s*({IF})\s+(auto|static|never|off)\s+(on|off|faulty|power-deny|denied|err-?disable\w*)\s+([\d.]+)\s+(.*?)\s*$", t, re.M)
    bad = [_b(f"{p} {o}", "전력이 모자라 전기를 주지 못했습니다." if "den" in o else "전원 공급에 문제가 있습니다. 케이블과 단말을 바꿔 봅니다." if o == "faulty" else "보호 기능으로 꺼졌습니다.") for p, a, o, w, d in L if o not in ("on", "off")]
    if av and re_ / av < 0.1:
        bad.append(_b(f"남은 전력 {re_:g}W", f"전체 {av:g}W 가운데 {us:g}W를 씁니다. 단말을 더 꽂으면 켜지지 않을 수 있습니다."))
    return _res("PoE 전력", f"전체 {av:g}W 가운데 {us:g}W를 쓰고 {re_:g}W가 남았습니다." + (" **볼 것이 있습니다.**" if bad else ""), bad, [go(f, "log.filter", "전력 거부 로그")] if bad else [], f"전기를 받는 포트 {sum(1 for x in L if x[2] == 'on')}개" if L else "")


def r_ver(t: str, f: str) -> dict | None:
    up = re.search(r"^[ \t]*(\S+)?[ \t]*(?:uptime is|System uptime:?)[ \t]+(.+?)[ \t]*$", t, re.M | re.I) or re.search(r"^()Uptime:[ \t]+(.+?)[ \t]*$", t, re.M) or re.search(r"^(\S+) up (\d+ (?:year|week|day|hour|min)[^\n]*?)[ \t]*$", t, re.M)
    why = re.search(r"(?:System returned to ROM by|Last reload reason:?|Last reset .*\n\s*Reason:|Reload reason:)\s*(.+)", t)
    ver = re.search(r"(?:Cisco IOS.*?Version|NXOS: version|system:\s+version|Software image version:|EOS version:?|Appliance Software Version|Version)\s+([^\s,]+)", t)
    if not up or not (ver or why):
        return None
    d = sum(int(n) * k for n, k in ((x[0], {"y": 365, "w": 7, "d": 1}[x[1][0]]) for x in re.findall(r"(\d+) (year|week|day)", up[2])))
    w = why[1].strip() if why else ""
    bad = []
    if re.search(r"(?i)crash|error|exception|watchdog|bus|fault|critical|abort|panic", w):
        bad.append(_b(f"오류로 재부팅: {w[:90]}", "명령으로 끈 것이 아니라 장비가 스스로 죽었습니다. 버전 문제나 하드웨어 고장일 수 있습니다. crashinfo 파일과 기술 지원 자료를 받아 둡니다."))
    elif re.search(r"(?i)power|전원", w):
        bad.append(_b(f"전원 때문에 재부팅: {w[:60]}", "정전이나 전원 케이블, 전원 모듈입니다. 계획한 작업이 아니면 UPS와 전원 이중화를 봅니다."))
    if d < 1:
        bad.append(_b(f"켜진 지 하루가 안 됨 ({up[2]})", "최근에 재부팅됐습니다. 장애 시각과 비교하세요."))
    return _res("장비 버전과 켜진 시간", f"{(up[1] + ' 장비는 ') if up[1] and up[1].lower() not in ('kernel', 'system') else ''}{up[2]} 동안 켜져 있었습니다." + (f" 버전은 {ver[1]}입니다." if ver else ""), bad, [raw("dir crashinfo:", "오류 기록 파일") if f == "ios" and any("오류로" in b for b in bad) else "", go(f, "sys.log", "재부팅 앞뒤 로그")] if bad else [], f"마지막 재부팅 이유: {w[:100]}" if w and not bad else "", "이 버전에 알려진 취약점이 있는지는 OS · 취약점 화면에서 확인할 수 있습니다.")


CLI = ((r"% ?Invalid input detected at", "명령을 알아듣지 못했습니다", "^ 표시가 가리키는 곳부터 틀렸습니다. 오타이거나, 지금 모드에서 쓸 수 없거나, 이 장비와 버전에 없는 명령입니다. 틀린 곳 바로 앞까지 치고 `?` 를 누르면 쓸 수 있는 말이 나옵니다. 설정 모드에서 show 를 치려면 앞에 do 를 붙입니다."),
       (r"% ?Incomplete command", "명령이 덜 끝났습니다", "뒤에 값이 더 필요합니다. 끝에 한 칸 띄고 `?` 를 누르면 다음에 올 것이 나옵니다."), (r"% ?Ambiguous command", "줄인 명령이 여러 개와 겹칩니다", "글자를 더 적어야 합니다. `?` 로 후보를 봅니다."),
       (r"% ?Unknown command or computer name|Translating \"", "없는 명령을 쳐서 이름을 찾고 있습니다", "오타를 장비 이름으로 알고 DNS에 묻는 중입니다. Ctrl+Shift+6 으로 멈추고, no ip domain-lookup 을 넣어 두면 다시 생기지 않습니다."),
       (r"trunk encapsulation is \"?Auto", "트렁크 방식을 먼저 정해야 합니다", "구형 스위치는 `switchport trunk encapsulation dot1q` 를 먼저 치고 `switchport mode trunk` 를 쳐야 합니다."), (r"% ?Bad mask", "마스크가 맞지 않습니다", "그 IP와 마스크를 함께 쓸 수 없습니다. 네트워크 주소나 방송 주소를 넣었는지 봅니다."),
       (r"overlaps with (\S+)", "대역이 겹칩니다", "다른 인터페이스가 같은 대역을 이미 씁니다. 겹친 인터페이스의 IP를 먼저 확인합니다."), (r"% ?Access denied|% ?Authorization failed|Command authorization failed|% ?Permission denied", "권한이 없습니다", "이 계정으로는 칠 수 없는 명령입니다. 권한 있는 계정이나 enable 모드가 필요합니다."),
       (r"% ?Login invalid|% ?Authentication failed|% ?Bad (?:passwords|secrets)", "로그인에 실패했습니다", "계정과 비밀번호를 확인합니다. 인증 서버를 쓴다면 서버가 살아 있는지도 봅니다."), (r"% ?Connection refused by remote host", "상대가 접속을 거절했습니다", "상대에서 그 서비스(SSH, 텔넷)가 꺼져 있거나 접속 허용 ACL에 막혔습니다."),
       (r"% ?Connection timed out; remote host not responding", "상대가 응답하지 않습니다", "상대가 꺼졌거나 경로가 없거나 중간에서 막혔습니다. ping과 경로를 먼저 봅니다."), (r"% ?Command rejected[:.]?\s*([^\n]*)", "장비가 명령을 거절했습니다", "뒤에 적힌 이유를 먼저 없애야 합니다."),
       (r"no matching (?:key exchange method|host key type|cipher)", "SSH 방식이 서로 맞지 않습니다", "장비가 옛 방식만 지원합니다. 장비 OS를 올리는 것이 맞고, 급하면 관리망 안에서만 접속 프로그램에 옛 방식을 허용합니다."), (r"REMOTE HOST IDENTIFICATION HAS CHANGED", "장비의 SSH 지문이 바뀌었습니다", "장비를 교체했거나 열쇠를 새로 만든 것이면 저장된 옛 지문을 지웁니다. 아무도 바꾸지 않았다면 다른 장비가 그 IP를 쓰는 것이니 접속하지 마세요."),
       (r"Permission denied \(publickey", "SSH 열쇠 인증에 실패했습니다", "이 서버는 비밀번호가 아니라 열쇠만 받습니다. 맞는 열쇠 파일과 사용자 이름을 씁니다."))


def r_cli(t: str, f: str) -> dict | None:
    hit = [(a, b, m) for rx, a, b in CLI if (m := re.search(rx, t, re.I))]
    if not hit:
        return None
    if len(hit) > 1:
        hit = [h for h in hit if "거절했습니다" not in h[0] or "명령" not in h[0]] or hit
    # 틀린 줄을 찾아 보여 줌
    bad = []
    for a, b, m in hit[:4]:
        L = t[:m.start()].rstrip("\n").split("\n")
        i = len(L) - 1
        while i > 0 and not re.search(r"[A-Za-z]", L[i]):
            i -= 1
        ln, ca = (L[i] if L else "").rstrip(), next((x.index("^") for x in L[i + 1:] if "^" in x), None) if L else None
        k = next((x[0] for x in re.finditer(r"[^\s#>]+", ln) if x.start() <= ca < x.end()), "") if ca is not None and "Invalid" in m[0] else ""
        w = f" 틀린 곳: `{k}`." if k else ""
        x = f" 장비가 적은 이유: {m[1].strip()[:140]}" if m.lastindex and m[1] and "거절했습니다" in a else ""
        bad.append(_b(a, b + w + x))
    return _res("명령 오류", f"**{hit[0][0]}.**", bad, [])


# ================================================================ 어떤 출력인가
# (이름, 모양, 읽는 함수, 명령). 앞에 있는 것부터 봄
KINDS = [
    (r"^\s*(?:Neighbor|Peer)\s+(?:V|AS|Spk)\b.*(?:State|Up/D)|^\s*Neighbor\s+V\s+AS\b|BGP router identifier|BGP summary information|Groups: \d+ Peers: \d+", r_bgp, r"bgp.*(?:sum|peer)|router info bgp sum"),
    (r"^\s*Neighbor ID\s+(?:VRF\s+|Instance\s+VRF\s+)?Pri\s+State|^\s*Address\s+Interface\s+State\s+ID\s+Pri|OSPF Process .* with Router ID|^\s*(?:Area Id|Router ID)\s+(?:Interface|Address)", r_ospf, r"ospf.*(?:nei|peer)"),
    (r"#pkts encaps", r_ipsec, r"ipsec sa"),
    (r"\b(?:MM_[A-Z]|AM_[A-Z]|QM_IDLE)|Tunnel-id\s+Local\s+Remote|\bIN-NEG\b", r_ike, r"isakmp|ikev[12] sa"),
    (r"^\s*(?:Port|Interface)\s+Name\s+Status\s+Reason|\berr-disabled\s+[a-z]+-?[a-z]*\s*(?:\d[\d,]*)?\s*$", r_errdis, r"err-?dis"),
    (r"^\s*Port\s+Name\s+Status\s+Vlan\s+Duplex|^\s*Port\s+Name\s+Status", r_ifstat, r"int\S* stat"),
    (r"^\s*Interface\s+IP-Address\s+(?:OK\?|Status\s+Protocol)|^\s*Interface\s+IP Address\s+Status\s+Protocol|protocol-(?:up|down)/link-|^\s*Interface\s+IP Address/Mask\s+Physical", r_ipbrief, r"ip int\S* br"),
    (r"^\s*Port\s+Vlans? allowed", r_trunk, r"int\S* trunk"),
    (r"\bPo\d+\([A-Za-z*]+\)|Eth-Trunk\d+'s state|^Aggregat(?:e|ion) Interface:", r_lag, r"etherch|port-ch|eth-trunk|link-agg"),
    (r"Root ID\s+Priority", r_stp, r"span|stp"),
    (r"vPC domain id|MLAG Configuration|^Failover On|HA Health Status|ISL channel|Switch/Stack Mac|^\s*Switch#\s+Role", r_ha, r"vpc|mlag|failover|ha status|show switch|vsx"),
    (r"^\s*Interface\s+Grp\s+(?:Fwd\s+)?Pri|^\s*Interface\s+Grp\s+Prio|P indicates configured to preempt|(?i:VRRP|VRID)", r_fhrp, r"standby|hsrp|vrrp"),
    (r"CPU utilization for five seconds", r_cpu, r"proc\S* cpu"),
    (r"^\s*(?:Port|Interface)?.*(?:Tx|Rx|Optical).*(?:Power|dBm)|transceiver (?:diagnostic )?information|Laser output power|Rx Power", r_optic, r"transc|optics"),
    (r"Available:\s*[\d.]+\(w\)|^Module\s+Available", r_poe, r"power inl"),
    (r"% ?(?:Network|Subnet) not in table|Routing entry for|^Gateway of last resort|^IP Route Table for VRF", r_route, r"ip route"),
    (r"^\s*Protocol\s+Address\s+Age|^\s*Address\s+Age(?: \(min\))?\s+(?:MAC|Hardware)", r_arp, r"arp"),
    (r"Success rate is|% (?:loss|손실)\)|% packet loss|호스트를 찾을 수 없습니다|could not find host", r_ping, r"^ping"),
    (r"(?i)tracing (?:the )?route|traceroute to|경로 추적", r_trace, r"trace"),
    (r"IPv4 주소[ .]*:|IPv4 Address[ .]{3,}:|자동 구성 IPv4|미디어 연결 끊김|Media disconnected", r_pc, r"ipconfig"),
    (_SYS.pattern, r_log, r"logg"),
    (r"\bis (?:administratively )?(?:up|down)[^\n]*,? ?line protocol is|[Cc]urrent state ?:|^\S+ is (?:up|down)\s*$|^Physical interface:|^Interface \S+ (?:\"[^\"]*\", )?is (?:up|down)|^Ethernet\S+ is (?:up|down)", r_if, r"int"),
    (r"^\s*(?:FAN|Fan|PS|Power|SW\s+PID|System Temperature|Temperature|TEMPERATURE)\b.*(?:OK|ok|Good|good|GOOD|Failure|fail|FAULTY|No Input|Absent|Shutdown)|SYSTEM TEMPERATURE is|^\s*SW\s+PID\s+Serial|^Power Supply:?\s*$|^Supply\s+Model|System cooling status|^Fan:?\s*$|^\s*Fan\s+Status", r_env, r"env|device|power|fan|temp"),
    (r"uptime is|^Uptime:|^\S+ up \d+ (?:year|week|day|hour|min)", r_ver, r"ver"),
    ("|".join(x[0] for x in CLI), r_cli, r"$^"),
]
import serverout as SV  # noqa: E402  위의 도구를 쓰므로 여기서 불러옴

import readmore as RM  # noqa: E402

KINDS = RM.KINDS + SV.KINDS[:-1] + KINDS[:-1] + SV.KINDS[-1:] + KINDS[-1:]
_K = [(re.compile(a, re.M), b, re.compile(c, re.I)) for a, b, c in KINDS]


def clean(t: str) -> str:
    """이어지는 빈 줄은 하나로, 터무니없이 긴 줄과 들여쓰기는 잘라 냄. 이런 글에서 정규식이 몇 초씩 걸려 서버가 묶이지 않게"""
    out: list = []
    for l in t.replace("\r", "").split("\n"):
        l = l.rstrip()[:4000]
        n = len(l) - len(l.lstrip())
        l = l[n - 100:] if n > 100 else l
        if l or out and out[-1]:
            out.append(re.sub(r" {120,}", " " * 120, l))
    return "\n".join(out)


def looks(t: str) -> bool:
    """장비 출력이나 설정처럼 생겼나 (읽을 줄 아는지와는 별개)"""
    t = clean(t)
    return any(rx.search(t) for rx, _, _ in _K) or bool(PROMPT.search(t) or BARE.search(t)) or is_config(t) or \
        (t.count("\n") >= 4 and sum(1 for l in t.split("\n") if len(l) > 20 and not re.search(r"[가-힣]", l)) >= 4)


def _split(t: str) -> list[tuple[str, str, str]]:
    """프롬프트마다 나눔: [(장비 이름, 명령, 출력)]"""
    ms = list(PROMPT.finditer(t))
    if not ms:
        m = BARE.match(t)
        return [("", m[1].strip(), t[m.end():])] if m else [("", "", t)]
    out = []
    if t[:ms[0].start()].strip():
        out.append(("", "", t[:ms[0].start()]))
    for i, m in enumerate(ms):
        out.append((m[1] or m[2] or "", m[3].strip(), t[m.end():ms[i + 1].start() if i + 1 < len(ms) else len(t)]))
    return out


def _one(host: str, cmd: str, body: str) -> dict | None:
    f = family(body, cmd)
    full = cmd + "\n" + body if re.match(r"(?i)ping|trace", cmd) else body
    order = [k for k in _K if cmd and k[2].search(cmd)] + [k for k in _K]
    for rx, fn, _ in order:
        if rx.search(full) and (r := fn(full, f)):
            return {"fam": "srv" if fn.__module__ == "serverout" else f, **r, "host": host, "cmd": cmd}
    return None


def read(text: str) -> dict | None:
    """붙여 넣은 글의 풀이. 읽을 줄 모르면 None"""
    text = clean(text)
    t = re.sub(r"[ \t]*--More--[ \t\x08]*", "", text.replace("\r", "").replace("\x08", ""))
    t = re.sub(r"[^\S\n]+$", "", t, flags=re.M).expandtabs(8)
    if not any(rx.search(t) for rx, _, _ in _K) and not is_config(t):
        return None
    P, seen = [], set()
    if is_config(t):
        if c := lint(t):
            P.append(c)
    else:
        for h, c, b in _split(t)[:12]:
            r = _one(h, c, b)
            if r and r["md"] not in seen:
                seen.add(r["md"])
                P.append(r)
    if not P:
        return None
    if len(P) == 1:
        p = P[0]
        if p["fam"] == "srv":
            return {"title": p["name"] + (f" · {p['host']}" if p["host"] else ""), "md": p["md"], "parts": P}
        return {"title": f"{p['name']}: {NAME.get(p['fam'], '')}" + (f" · {p['host']}" if p["host"] else "") if p["name"] not in ("명령 오류", "PC의 IP 설정") and not p["name"].startswith(("ping", "경로 추적")) else p["name"], "md": p["md"], "parts": P}
    P.sort(key=lambda p: not p["bad"])
    md = [f"출력 {len(P)}개를 읽었습니다. " + (f"**{sum(1 for p in P if p['bad'])}개에 볼 것이 있습니다.**" if any(p["bad"] for p in P) else "이상한 곳은 보이지 않습니다.")]
    for p in P:
        md += [f"### {p['name']}" + (f" · {p['host']}" if p["host"] else ""), re.sub(r"^#### (.*)$", r"**\1**", p["md"], flags=re.M)]
    return {"title": "붙여 넣은 출력 풀이", "md": "\n".join(md), "parts": P}


# ================================================================ 설정 점검 (Cisco IOS, NX-OS, Arista 모양)
def is_config(t: str) -> bool:
    if re.search(r"line protocol is|^\s*Neighbor\s+V|%[A-Z_]+-\d-", t, re.M):
        return False
    n = len(re.findall(r"^(?:interface [A-Za-z]\S*|router (?:ospf|bgp|eigrp)|vlan \d|hostname \S|ip route |ip access-list |access-list \d|line (?:con|vty)|route-map \S| ip address \d| switchport | no shutdown| shutdown| neighbor \S| network \S| channel-group )", t, re.M))
    return n >= 3


def _net(a: str, m: str):
    try:
        return ipaddress.ip_interface(f"{a}/{m.lstrip('/')}")
    except ValueError:
        return None


def lint(t: str) -> dict | None:
    """붙여 넣은 설정에서 서로 맞지 않는 곳 찾기. 일부만 붙여 넣었을 수 있으므로 '없다'가 아니라 '이 글에는 안 보인다'고 말함"""
    S: list = []
    for l in t.split("\n"):
        if not l.strip() or l.strip().startswith("!"):
            continue
        if l[0] != " " or not S:
            S.append((l.strip(), []))
        else:
            S[-1][1].append(l.strip())
    top = [h for h, _ in S]
    every = [h for h, b in S for h in (h, *b)]
    ifs = {}
    for h, b in S:
        if m := re.match(r"interface (.+)$", h):
            ip = next((n for x in b if (k := re.match(rf"ip address ({IP})(?: ({IP})|(/\d+))(?! secondary)", x)) and (n := _net(k[1], k[2] or k[3]))), None)
            ifs[re.sub(r"\s", "", m[1])] = {"b": b, "ip": ip, "off": "shutdown" in b, "vrf": next((x.split()[-1] for x in b if re.match(r"(?:ip )?vrf (?:forwarding|member) ", x) or re.match(r"vrf \S+$", x)), "")}
    f = "nxos" if any(x.startswith("feature ") for x in top) else "eos" if re.search(r"^! device:.*EOS", t, re.M) else "ios"
    bad, note = [], []
    # 1) 쓰는데 정의가 안 보이는 이름
    have = {"ACL": {m[1] for x in top if (m := re.match(r"(?:ip|ipv6) access-list (?:standard |extended )?(\S+)|^\b$", x))} | {m[1] for x in top if (m := re.match(r"access-list (\S+)", x))}, "route-map": {m[1] for x in top if (m := re.match(r"route-map (\S+)", x))},
            "prefix-list": {m[1] for x in top if (m := re.match(r"ip prefix-list (\S+)", x))}, "policy-map": {m[1] for x in top if (m := re.match(r"policy-map (?:type \S+ )?(\S+)", x))}, "VRF": {m[1] for x in top if (m := re.match(r"(?:ip vrf|vrf definition|vrf context|vrf instance) (\S+)", x))},
            "track": {m[1] for x in top if (m := re.match(r"track (\d+)", x))}}
    use = [("ACL", r"ip access-group (\S+)"), ("ACL", r"(?:ip )?access-class (\S+)"), ("ACL", r"ip nat inside source list (\S+)"), ("ACL", r"match ip address (?!prefix-list)(\S+)"), ("ACL", r"match address (\S+)"), ("route-map", r"neighbor \S+ route-map (\S+)"), ("route-map", r"redistribute .*route-map (\S+)"), ("route-map", r"ip policy route-map (\S+)"),
           ("route-map", r"ip nat inside source route-map (\S+)"), ("prefix-list", r"neighbor \S+ prefix-list (\S+)"), ("prefix-list", r"match ip address prefix-list (\S+)"), ("policy-map", r"service-policy (?:type \S+ )?(?:input|output) (\S+)"), ("VRF", r"(?:ip )?vrf (?:forwarding|member) (\S+)"), ("track", r"standby \d+ track (\d+)"), ("track", r"ip route .* track (\d+)")]
    for k, rx in use:
        miss = Counter(m[1] for x in every if (m := re.match(rx + r"\b", x)) and m[1] not in have[k] and not (k == "VRF" and m[1] in ("management", "Mgmt-vrf", "Mgmt-intf", "default")))
        for n, c in miss.items():
            if not any(f"**{k} {n} " in y for y in bad):
                bad.append(_b(f"{k} {n} 안 보임", f"{c}곳에서 쓰는데 이 글에는 만든 줄이 없습니다. " + {"ACL": "없는 ACL을 걸면 장비에 따라 모두 통과하거나 모두 막힙니다.", "route-map": "없는 route-map을 BGP neighbor에 걸면 경로가 모두 막힐 수 있습니다.", "prefix-list": "없는 prefix-list는 모두 통과로 처리되는 장비가 많습니다."}.get(k, "이름의 대소문자까지 같은지 보세요.")))
    # 2) 인터페이스 IP
    L = [(n, x) for n, x in ifs.items() if x["ip"]]
    for i, (n, x) in enumerate(L):
        if x["ip"].network.prefixlen < 31 and x["ip"].ip in (x["ip"].network.network_address, x["ip"].network.broadcast_address):
            bad.append(_b(f"{n} {x['ip']}", "네트워크 주소나 방송 주소라 장비에 넣을 수 없습니다."))
        for n2, y in L[i + 1:]:
            if x["vrf"] == y["vrf"] and x["ip"].network.overlaps(y["ip"].network) and not re.match(r"(?i)lo", n) and not re.match(r"(?i)lo", n2):
                bad.append(_b(f"{n} 와 {n2} 대역이 겹침", f"{x['ip'].network} 와 {y['ip'].network} 입니다. 장비가 두 번째 것을 거절합니다."))
        for b in x["b"]:
            if (m := re.match(rf"(?:standby|vrrp) (\d+) ip ({IP})", b)) and ipaddress.ip_address(m[2]) not in x["ip"].network:
                bad.append(_b(f"{n} 가상 IP {m[2]}", f"이 인터페이스 대역 {x['ip'].network} 밖입니다."))
            elif m and ipaddress.ip_address(m[2]) == x["ip"].ip and b.startswith("standby"):
                bad.append(_b(f"{n} 가상 IP가 실제 IP와 같음", f"{m[2]}. HSRP 가상 IP는 장비의 실제 IP와 달라야 합니다."))
    # 3) 다음 홉, OSPF 대역, BGP 대역
    nets = [x["ip"].network for _, x in L]
    for x in top:
        if (m := re.match(rf"ip route ({IP}) ({IP}) ({IP})\b", x) or re.match(rf"ip route ({IP})(/\d+) ({IP})\b", x)) and nets and not any(ipaddress.ip_address(m[3]) in n for n in nets):
            note.append(f"정적 경로 {m[1]} 의 다음 홉 {m[3]} 주소가 이 글에 있는 인터페이스 대역에 없습니다. 다른 경로를 거쳐 가는 것이 맞는지 보세요.")
        if (m := re.match(rf"ip route ({IP}) ({IP}) ", x)) and (n := _net(m[1], m[2])) and n.ip != n.network.network_address:
            bad.append(_b(f"정적 경로 {m[1]} {m[2]}", f"마스크와 맞지 않는 주소입니다. {n.network.network_address} 여야 합니다."))
    for n, x in ifs.items():
        d = next((m[1] for b in x["b"] if (m := re.match(rf"tunnel destination ({IP})", b))), "") if re.match(r"(?i)tu", n) else ""
        if d and (r := next((m for y in top if (m := re.match(rf"ip route ({IP})(?: ({IP})|(/\d+)) (\S+)", y)) and m[1] != "0.0.0.0" and _same_if(m[4], n) and (k := _net(m[1], m[2] or m[3])) and ipaddress.ip_address(d) in k.network), None)):
            bad.append(_b(f"{n} 재귀 라우팅", f"터널 목적지 {d} 로 가는 길이 `{r[0]}` 때문에 그 터널 자신입니다. 터널이 올라오자마자 제 발로 끊겨 올라왔다 내려갔다를 되풀이합니다(recursive routing). 목적지 {d} 는 실제 회선으로 가게 /32 정적 경로를 넣거나 이 경로를 지웁니다."))
    for h, b in S:
        if h.startswith("router ospf"):
            for x in b:
                if m := re.match(rf"network ({IP}) ({IP}) area (\S+)", x):
                    w = int(ipaddress.ip_address(m[2]))
                    if m[2].startswith("255."):
                        bad.append(_b(f"OSPF network {m[1]} {m[2]}", "와일드카드 자리에 서브넷 마스크를 적은 것 같습니다. 0과 255를 뒤집어 적어야 합니다(예: 0.0.0.255)."))
                    elif L and not any((int(y["ip"].ip) | w) == (int(ipaddress.ip_address(m[1])) | w) for _, y in L):
                        note.append(f"OSPF network {m[1]} {m[2]} 에 맞는 인터페이스가 이 글에 없습니다.")
            if "passive-interface default" in b and not any(x.startswith("no passive-interface") for x in b):
                bad.append(_b(f"{h}: 모두 passive", "passive-interface default 만 있고 예외(no passive-interface)가 없어 neighbor를 하나도 맺지 못합니다."))
        if m := re.match(r"router bgp (\S+)", h):
            asn = {k[1]: k[2] for x in b if (k := re.match(r"neighbor (\S+) remote-as (\S+)", x))}
            grp = {k[1] for x in b if (k := re.match(r"neighbor (\S+) (?:peer-group|inherit)\b", x))}
            for n in dict.fromkeys(k[1] for x in b if (k := re.match(rf"neighbor ({IP}) ", x))):
                if n not in asn and n not in grp:
                    bad.append(_b(f"BGP neighbor {n}", "remote-as 가 없어 neighbor가 만들어지지 않습니다."))
            for x in b:
                if (k := re.match(r"neighbor (\S+) update-source (\S+)", x)) and ifs and not any(_same_if(k[2], i) for i in ifs):
                    note.append(f"BGP neighbor {k[1]} 의 출발지 {k[2]} 인터페이스가 이 글에 없습니다.")
        if m := re.match(r"ip dhcp pool (\S+)", h):
            n = next((_net(k[1], k[2] or k[3]) for x in b if (k := re.match(rf"network ({IP})(?: ({IP})|\s?(/\d+))", x))), None)
            g = next((k[1] for x in b if (k := re.match(rf"default-router ({IP})", x))), "")
            if n and g and ipaddress.ip_address(g) not in n.network:
                bad.append(_b(f"DHCP {m[1]}", f"나눠 줄 대역은 {n.network} 인데 게이트웨이가 {g} 입니다."))
            elif n and not g:
                bad.append(_b(f"DHCP {m[1]} 게이트웨이 없음", "default-router 가 없어 단말이 다른 대역으로 나가지 못합니다."))
    # 4) VLAN, 묶음, NAT
    vl = set()
    for x in top:
        if m := re.match(r"vlan ([\d,\-]+)$", x):
            vl |= _vset(m[1])
    if vl:
        for n, x in ifs.items():
            for b in x["b"]:
                if (m := re.match(r"switchport access vlan (\d+)", b)) and int(m[1]) not in vl | {1}:
                    bad.append(_b(f"{n} VLAN {m[1]}", "이 VLAN을 만든 줄이 안 보입니다. 없으면 포트가 inactive 상태가 됩니다."))
            if (m := re.match(r"(?i)vlan(\d+)$", n)) and int(m[1]) not in vl | {1}:
                bad.append(_b(f"{n}", "같은 번호의 VLAN이 안 보입니다. 없으면 인터페이스가 올라오지 않습니다."))
    G: dict = {}
    for n, x in ifs.items():
        if g := next((m[1] for b in x["b"] if (m := re.match(r"channel-group (\d+) mode (\S+)", b))), None):
            G.setdefault(g, []).append((n, {b for b in x["b"] if b.startswith("switchport") or b.startswith("mtu")}, next(m[2] for b in x["b"] if (m := re.match(r"channel-group (\d+) mode (\S+)", b)))))
    for g, M in G.items():
        if len({frozenset(s) for _, s, _ in M}) > 1:
            bad.append(_b(f"묶음 {g} 멤버 설정이 다름", f"{', '.join(n for n, *_ in M[:4])} 의 VLAN이나 MTU 설정이 서로 다릅니다. 다르면 묶음에서 빠집니다."))
        if len({m for *_, m in M}) > 1:
            bad.append(_b(f"묶음 {g} 방식이 섞임", "멤버마다 mode 가 다릅니다. 한 가지로 맞춥니다."))
    if any(re.match(r"ip nat inside source ", x) for x in top) and ifs:
        for w, k in (("inside", "안쪽"), ("outside", "바깥쪽")):
            if not any(f"ip nat {w}" in x["b"] for x in ifs.values()):
                bad.append(_b(f"NAT {k} 인터페이스 없음", f"NAT 규칙은 있는데 ip nat {w} 를 건 인터페이스가 안 보입니다. 없으면 변환되지 않습니다."))
    # 5) 보안
    for rx, a, w in ((r"snmp-server community (public|private)\b", "SNMP 커뮤니티가 기본값", "누구나 아는 값입니다. 바꾸거나 v3를 씁니다."), (r"transport input (?:telnet|all)|transport input .*telnet", "텔넷 허용", "비밀번호가 그대로 지나갑니다. transport input ssh 로 바꿉니다."), (r"username \S+ (?:privilege \d+ )?password (?:0|7) ", "약한 비밀번호 저장", "쉽게 풀리는 방식입니다. password 대신 secret 을 씁니다."),
                     (r"enable password", "enable password 사용", "enable secret 으로 바꿉니다."), (r"ip http server$", "웹 관리(HTTP) 켜짐", "쓰지 않으면 no ip http server 로 끕니다.")):
        if any(re.match(rx, x) for x in every):
            bad.append(_b(a, w))
    flt = [n for n, x in ifs.items() if "spanning-tree bpdufilter enable" in x["b"]]
    if flt:
        bad.append(_b(f"BPDU Filter 켜짐({', '.join(flt[:4])})", "이 포트에서는 STP 가 꺼진 것과 같아, 스위치를 꽂거나 선을 잘못 이으면 루프를 막지 못합니다. 단말 포트에는 bpdufilter 대신 `spanning-tree bpduguard enable` 을 씁니다."))
    edge = [n for n, x in ifs.items() if any(b.startswith("spanning-tree portfast") for b in x["b"]) and not any("bpduguard enable" in b or "bpdufilter" in b for b in x["b"])]
    if edge and not any("bpduguard default" in x for x in top):
        note.append(f"PortFast 는 있는데 BPDU Guard 가 안 보이는 포트: {', '.join(edge[:4])}{f' 등 {len(edge)}개' if len(edge) > 4 else ''}")
    vty = [b for h, b in S if h.startswith("line vty")]
    if any("login" in b and any(x.startswith("password ") for x in b) for b in vty):
        bad.append(_b("원격 접속이 공용 비밀번호 하나", "line vty 의 password 와 login 은 누가 들어왔는지 구분하지 못합니다. username 으로 계정을 만들고 `login local` 이나 AAA 를 씁니다."))
    if any(re.search(r"^(?:username \S+ (?:privilege \d+ )?password|password) (?:0 )?(?!7 )\S+", x) for x in every):
        note.append("비밀번호가 그대로 보이는 줄이 있습니다. username 은 secret 으로 만들고, 이 글을 밖으로 보내기 전에 가리세요.")
    if vty and not any(x.startswith(("access-class", "ip access-class")) for b in vty for x in b):
        note.append("line vty 에 접속 허용 대역(access-class)이 없습니다.")
    off = [n for n, x in ifs.items() if x["off"] and (x["ip"] or any(b.startswith("description") for b in x["b"]))]
    if off:
        note.append(f"설명이나 IP가 있는데 꺼 둔(shutdown) 인터페이스: {', '.join(off[:6])}")
    r = _res("설정 점검", f"설정 {len(every)}줄, 인터페이스 {len(ifs)}개를 읽었습니다. " + (f"**서로 맞지 않거나 위험한 곳이 {len(bad)}개 있습니다.**" if bad else "서로 맞지 않는 곳은 찾지 못했습니다."), bad, [], "\n- ".join(note[:6]),
             "붙여 넣은 글 안에서만 비교했습니다. 일부만 붙여 넣었다면 빠진 부분에 있을 수 있고, 상대 장비와 맞는지는 알 수 없습니다. 밖으로 보내기 전에 비밀번호를 가렸는지 확인하세요.")
    return {**r, "fam": f, "host": next((h.split()[1] for h in top if h.startswith("hostname ") and len(h.split()) > 1), ""), "cmd": ""}


def _same_if(a: str, b: str) -> bool:
    x, y = re.match(r"([A-Za-z\-]+)\s*([\d/.]*)", a), re.match(r"([A-Za-z\-]+)\s*([\d/.]*)", b)
    return bool(x and y) and x[2] == y[2] and (x[1].lower().startswith(y[1].lower()[:2]) and y[1].lower().startswith(x[1].lower()[:2]))
