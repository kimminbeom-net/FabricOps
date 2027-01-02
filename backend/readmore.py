"""붙여 넣은 네트워크 장비 출력 더 읽기: BGP 경로 하나, HSRP 상세, EIGRP, LDP, BFD, NTP, VLAN, CDP/LLDP, VTEP, OSPF 인터페이스

읽는 모양은 readout.py 와 같음. 짐작으로 답하지 않고, 출력에 적힌 말만 풀이함
"""
from __future__ import annotations

import re

import readout as R
from readout import _b, _res, go, raw

IP = R.IP


def r_bgpone(t: str, f: str) -> dict | None:
    """show ip bgp 10.1.0.0/16: 이 경로가 왜 안 쓰이는지"""
    m = re.search(rf"BGP routing table entry for (?:\S+:)?({IP}/\d+|[0-9a-fA-F:]+/\d+)", t)
    if not m:
        return None
    net, bad, nxt, info = m[1], [], [], []
    n = re.search(r"\((\d+) available, (best #(\d+)|no best path)", t)
    L = [x for x in re.finditer(rf"^\s+({IP})(?: \(((?:inaccessible|metric \d+|via [^)]*))[^)]*\))*[^\n]* from ({IP}) \(([^)]*)\)\s*\n((?:\s{{5,}}[^\n]*\n?)*)", t + "\n", re.M)]
    nobest = bool(n and "no best" in n[2]) or not re.search(r"\bbest\b", re.sub(r"no best path", "", t))
    for x in L:
        nh, at, frm, body = x[1], x[2] or "", x[3], x[5] or ""
        if "inaccessible" in at or "inaccessible" in x[0]:
            bad.append(_b(f"next-hop {nh} 에 갈 길이 없음(inaccessible)", f"{frm} 에서 받은 경로입니다. 이 장비의 라우팅 표에 next-hop {nh} 로 가는 경로가 없어 쓰지 못합니다. iBGP 로 받은 것이면 보내는 쪽({frm})에서 `neighbor <이 장비> next-hop-self` 를 넣거나, {nh} 가 있는 대역을 IGP(OSPF 등)로 알립니다."))
            nxt += [go(f, "route.find", "next-hop 까지 길이 있는지", ip=nh)]
        elif "internal" in body and "not synchronized" in body:
            bad.append(_b(f"{frm} 경로 not synchronized", "synchronization 이 켜져 IGP 에 같은 경로가 생길 때까지 기다립니다. `no synchronization` 을 넣습니다."))
        if re.search(r"(?i)rib-failure", body + t):
            info.append("RIB-failure 는 더 좋은(AD 가 낮은) 같은 경로가 라우팅 표에 이미 있다는 뜻입니다. 오류가 아닙니다.")
        if re.search(r"received-only", body):
            bad.append(_b(f"{frm} 경로 received-only", "받기는 했지만 들어오는 필터(route-map, prefix-list)에 걸려 쓰지 않습니다."))
    asl = [ln.strip() for ln in t.split("\n") if re.fullmatch(r"\s{2,}(?:\d+(?: \d+)*(?: \{[\d,]+\})?|Local)(?:,.*)?\s*", ln)]
    att = "; ".join(f"from {x[3]}: " + ", ".join(y for y in re.findall(r"localpref \d+|metric \d+|weight \d+|external|internal|best", x[5] or "")) for x in L[:4])
    if re.search(r"Not advertised to any peer", t):
        info.append("아직 어느 neighbor 에게도 알리지 않았습니다(Not advertised to any peer)." + (" best 가 없으면 알리지 않습니다." if nobest else ""))
    head = f"{net} 경로를 {len(L) or (n[1] if n else 0)}개 받았습니다. " + ("**best 로 고른 경로가 없어 라우팅 표에 올라가지 않고, 다른 neighbor 에게도 알리지 않습니다.**" if nobest else "best 로 고른 경로가 있습니다.")
    if nobest and not bad:
        bad.append(_b("best 가 없음", "next-hop 까지 길이 있는지, 들어오는 필터에 걸렸는지 봅니다."))
    if len(L) > 1 and not nobest:
        info.append("고르는 순서: weight 큰 것 → local preference 큰 것 → 내가 만든 것 → AS path 짧은 것 → origin → MED 작은 것 → eBGP 먼저 → next-hop 까지 가까운 것 → router ID 작은 것.")
    if asl:
        info.append("AS path: " + " / ".join(x.split(",")[0] for x in asl[:4]))
    if att:
        info.append(f"속성: {att}")
    return _res("BGP 경로 하나", head, bad, nxt + ([go(f, "bgp.sum", "neighbor 상태")] if bad else []), "\n- ".join(dict.fromkeys(info)))


def r_standby(t: str, f: str) -> dict | None:
    """show standby: 그룹마다 자세히"""
    G = re.split(r"(?m)^(?=\S+ - Group \d+)", t)
    L = [x for x in G if re.match(r"\S+ - Group \d+", x)]
    if not L:
        return None
    bad, nxt, ok = [], [], []
    for x in L:
        who = re.match(r"(\S+) - Group (\d+)", x)
        nm = f"{who[1]} 그룹 {who[2]}"
        st = (re.search(r"State is (\w+)(?: \(([^)]*)\))?", x) or [None, "", ""])
        why, vip = (st[2] or "") if st[0] else "", (re.search(rf"Virtual IP address is ({IP})", x) or [0, "?"])[1]
        if st[1] == "Init":
            bad.append(_b(f"{nm} Init{f' ({why})' if why else ''}", {"interface down": f"{who[1]} 인터페이스가 내려가 있어 HSRP 가 시작하지 못했습니다. VLAN 인터페이스(SVI)면 그 VLAN 이 있고, 그 VLAN 을 쓰는 포트가 하나라도 up 이어야 올라옵니다. shutdown 이 걸려 있는지도 봅니다.",
                                                                           "virtual IP in wrong subnet": "가상 IP 가 인터페이스 대역 밖입니다. 같은 대역의 주소로 바꿉니다.", "no virtual IP address": "가상 IP 가 없습니다. standby 그룹에 ip 를 넣습니다."}.get(why, "시작하지 못했습니다. 인터페이스가 내려가 있거나 IP 가 없습니다.")))
            p = who[1]
            nxt += [go(f, "if.ipbrief", f"{p} 가 up 인지"), raw("show vlan brief", "그 VLAN 이 있고 포트가 들어 있는지") if p.lower().startswith("vl") else "", go(f, "trunk.show", "트렁크에 그 VLAN 이 지나가는지")]
        elif st[1] in ("Speak", "Learn", "Listen"):
            bad.append(_b(f"{nm} {st[1]}", "아직 역할이 정해지지 않았습니다. 계속 이 상태면 hello 가 오가지 않거나 인증, 가상 IP 가 다릅니다."))
        elif re.search(r"Standby router is unknown", x) and st[1] == "Active":
            bad.append(_b(f"{nm} 상대가 없음", "이 장비가 Active 인데 Standby 가 unknown 입니다. 상대도 Active 라면 두 장비 사이 L2 가 끊긴 것입니다."))
            nxt += [go(f, "trunk.show", "두 장비 사이 트렁크에 그 VLAN 이 지나가는지")]
        else:
            ok.append(f"{nm}: {st[1]}, 가상 IP {vip}")
        c = re.search(r"(\d+) state changes?, last state change (\S+)", x)
        if c and int(c[1]) >= 10:
            bad.append(_b(f"{nm} 상태가 {c[1]}번 바뀜", f"마지막은 {c[2]} 전입니다. 자주 바뀌면 두 장비 사이 L2 와 추적 대상을 봅니다."))
        if re.search(r"Preemption disabled", x) and (p := re.search(r"Priority (\d+)", x)) and int(p[1]) > 100:
            bad.append(_b(f"{nm} 우선순위 {p[1]}, 선점 꺼짐", "우선순위가 높아도 preempt 가 없으면 살아난 뒤 Active 를 되찾지 않습니다."))
        for k in re.finditer(r"Track (?:object |interface )?(\S+)[^\n]*state (Down)", x):
            bad.append(_b(f"{nm} 추적 {k[1]} Down", "추적하는 대상이 내려가 우선순위가 깎였습니다."))
    return _res("HSRP 상세", f"그룹 {len(L)}개 가운데 **볼 것이 {len(bad)}가지 있습니다.**" if bad else f"HSRP 그룹 {len(L)}개가 정상입니다.", bad, nxt, "\n- ".join(ok[:8]))


def r_eigrp(t: str, f: str) -> dict | None:
    L = [m.groups() for m in re.finditer(rf"^\s*(\d+)\s+({IP})\s+(\S+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)", t, re.M)]
    if not L:
        return _res("EIGRP neighbor", "**neighbor 가 하나도 없습니다.**", [_b("목록이 비어 있음", "AS 번호, network 범위, 인증, K 값이 양쪽이 같은지, 인터페이스가 passive 는 아닌지 봅니다.")], [raw("show ip eigrp interfaces", "EIGRP 가 켜진 인터페이스"), raw("show ip protocols", "AS 번호, K 값, passive 인터페이스")]) if re.search(r"^H\s+Address", t, re.M) else None
    bad = []
    for _, ip, i, hold, up, srtt, rto, q, _s in L:
        if int(q) > 0:
            bad.append(_b(f"{ip} ({i}) Q {q}", "보내지 못하고 쌓인 패킷이 있습니다. 0 이 아닌 채로 계속되면 회선이 느리거나 한쪽 방향만 통하는 것입니다. 멀티캐스트 224.0.0.10 이 지나가는지도 봅니다."))
        if (s := R._secs(up)) is not None and s < 600:
            bad.append(_b(f"{ip} ({i}) 붙은 지 {up}", "최근에 끊겼다 다시 붙었습니다. 반복되는지 로그를 봅니다."))
        if int(srtt) >= 1000:
            bad.append(_b(f"{ip} ({i}) SRTT {srtt}ms", "응답이 늦습니다. 회선 지연이나 사용률을 봅니다."))
    return _res("EIGRP neighbor", f"EIGRP neighbor {len(L)}개가 붙어 있습니다." + (f" **볼 것이 {len(bad)}가지 있습니다.**" if bad else ""), bad, [go(f, "log.filter", "언제 끊겼는지")] if bad else [], "붙은 neighbor: " + ", ".join(f"{x[1]}({x[2]})" for x in L[:10]))


def r_ldp(t: str, f: str) -> dict | None:
    P = re.split(r"(?m)^(?=\s*Peer LDP Ident)", t)
    L = [x for x in P if "Peer LDP Ident" in x]
    bad, ok = [], []
    for x in L:
        m = re.search(rf"Peer LDP Ident(?:ifier)?: ({IP}):?\d*", x)
        s = re.search(r"State: (\w+)", x)
        if not m or not s:
            continue
        (ok if s[1].lower() in ("oper", "operational") else bad).append(f"{m[1]}" if s[1].lower() in ("oper", "operational") else _b(f"{m[1]} {s[1]}", "label 을 주고받을 준비가 안 됐습니다. 상대 LDP router ID 로 가는 경로가 있는지, TCP 646 이 막히지 않았는지, 비밀번호가 같은지 봅니다."))
    if not ok and not bad:
        return None
    return _res("LDP neighbor", f"LDP 상대 {len(ok) + len(bad)}개 가운데 {len(ok)}개가 정상(Oper)입니다.", bad, [raw("show mpls ldp discovery", "hello 가 보이는지. 여기에 no route 가 붙으면 router ID 로 가는 길이 없음")] if bad else [], "정상: " + ", ".join(ok[:10]) if ok else "")


def r_bfd(t: str, f: str) -> dict | None:
    L = [m.groups() for m in re.finditer(rf"^\s*({IP})\s+(?:({IP})\s+)?\d+/\d+\s+(Up|Down|AdminDown|Init)(?:\([^)]*\))?[^\n]*?(Up|Down|AdminDown|Init)\s+(\S+)", t, re.M)]
    if not L:
        return None
    bad = [_b(f"{a} {s2}", {"AdminDown": "한쪽에서 BFD 를 껐습니다.", "Init": "상대 패킷은 오지만 상대가 이쪽 것을 받지 못합니다. 한쪽 방향이 막혔습니다."}.get(s2, "상대의 BFD 패킷이 오지 않습니다. 상대에도 BFD 가 켜져 있는지, UDP 3784 가 막히지 않았는지, 링크가 살아 있는지 봅니다.")) for a, b, s1, s2, i in L if s2 != "Up"]
    return _res("BFD neighbor", f"BFD 세션 {len(L)}개 가운데 **{len(bad)}개가 내려가 있습니다.**" if bad else f"BFD 세션 {len(L)}개가 모두 Up 입니다.", bad, [go(f, "net.ping", "상대까지 닿는지", ip=L[0][0])] if bad else [])


def r_ntp(t: str, f: str) -> dict | None:
    if m := re.search(r"Clock is (synchronized|unsynchronized)(?:, stratum (\d+))?(?:, (?:no reference clock|reference is (\S+)))?", t):
        if m[1] == "synchronized":
            o = re.search(r"clock offset is (-?[\d.]+) msec", t)
            return _res("NTP 상태", f"시각이 맞춰져 있습니다. 기준 서버 {m[3] or '-'}, stratum {m[2] or '-'}.", [_b(f"시각 차이 {o[1]}ms", "차이가 큽니다. 서버까지의 지연이나 서버 시각을 봅니다.")] if o and abs(float(o[1])) > 128 else [], [], "" if not o else f"지금 차이는 {o[1]}ms 입니다.")
        return _res("NTP 상태", "**시각 서버와 맞춰지지 않았습니다.**", [_b("unsynchronized", "서버까지 닿지 않거나(UDP 123), 인증 키가 다르거나, 아직 맞추는 중입니다. 처음 켠 뒤에는 5~15분 걸립니다." + (" stratum 16 은 맞춘 서버가 없다는 뜻입니다." if m[2] == "16" else ""))], [raw("show ntp associations", "서버마다 상태. 앞에 * 가 있어야 맞춘 것이고 reach 0 이면 답이 없는 것")])
    L = [m.groups() for m in re.finditer(rf"^\s*([*#+x.~\-o ]{{0,3}})~?({IP})\s+(\S+)\s+(\d+)\s+\S+\s+(\d+)\s+(\d+)\s+(\S+)\s+(\S+)", t, re.M)]
    if not L:
        return None
    bad = [_b(f"{ip} reach 0", "이 서버에서 답이 한 번도 오지 않았습니다. 경로, 방화벽의 UDP 123, 서버 동작을 봅니다.") for s, ip, ref, st, wh, po, re_, d in L if re_ == "0"] + [_b(f"{ip} stratum 16", "서버 자신도 시각을 못 맞췄습니다. 다른 서버를 씁니다.") for s, ip, ref, st, wh, po, re_, d in L if st == "16" and re_ != "0"]
    sync = next((x[1] for x in L if "*" in x[0]), "")
    if not sync:
        bad.append(_b("맞춘 서버 없음", "앞에 * 가 붙은 서버가 없습니다. 아직 시각을 맞추지 못했습니다."))
    return _res("NTP 서버 목록", f"서버 {len(L)}대 가운데 " + (f"{sync} 에 맞추고 있습니다." if sync else "**맞춘 서버가 없습니다.**"), bad, [go(f, "net.ping", "서버까지 닿는지", ip=L[0][1])] if bad else [], "reach 377 이면 최근 여덟 번을 모두 받은 것입니다.")


def r_vlan(t: str, f: str) -> dict | None:
    t2 = re.sub(r"\n\s{20,}(?=\S)", " ", t)
    L = [m.groups() for m in re.finditer(r"^(\d{1,4})\s+(\S+)\s+(active|act/unsup|act/lshut|suspended|sus\S*)\s*(.*)$", t2, re.M)]
    if not L:
        return None
    bad = [_b(f"VLAN {v} {s}", "멈춰 둔 VLAN 입니다. 이 VLAN 의 통신이 모두 멈춥니다. `vlan 번호` 에서 `state active` 로 되살립니다." if s.startswith("sus") else "이 장비에서만 꺼 둔 VLAN 입니다(shutdown).") for v, n, s, p in L if s not in ("active", "act/unsup")]
    none = [f"{v}({n})" for v, n, s, p in L if s == "active" and not p.strip() and int(v) not in range(1002, 1006)]
    one = next((p for v, n, s, p in L if v == "1" and p.strip()), "")
    info = [f"접속(access) 포트가 없는 VLAN: {', '.join(none[:12])}. 트렁크 포트는 이 목록에 나오지 않습니다."] if none else []
    if one:
        info.append(f"VLAN 1 에 그대로 있는 포트 {len(one.split(','))}개: {one[:120]}")
    return _res("VLAN 목록", f"VLAN {len([x for x in L if int(x[0]) not in range(1002, 1006)])}개를 읽었습니다." + (f" **{len(bad)}개가 멈춰 있습니다.**" if bad else ""), bad, [], "\n- ".join(info))


def r_ospfif(t: str, f: str) -> dict | None:
    P = re.split(r"(?m)^(?=\S+ is (?:administratively )?(?:up|down), line protocol is)", t)
    L = [x for x in P if re.search(r"Network Type|Hello \d+", x)]
    if not L or not re.search(r"Process ID|Area \S+", t):
        return None
    bad, ok = [], []
    for x in L:
        i = x.split()[0]
        a, h, d, nt = (re.search(rx, x) for rx in (r"Area (\S+?)[,\s]", r"Hello (\d+)", r"Dead (\d+)", r"Network Type (\S+?),"))
        nb = re.search(r"Neighbor Count is (\d+), Adjacent neighbor count is (\d+)", x)
        v = f"{i}: area {a[1].rstrip(',') if a else '?'}, {nt[1] if nt else '?'}, hello {h[1] if h else '?'} / dead {d[1] if d else '?'}"
        if re.search(r"No Hellos \(Passive", x):
            bad.append(_b(f"{i} passive", "hello 를 보내지 않아 neighbor 가 맺어지지 않습니다. 라우터가 붙은 포트라면 `no passive-interface` 를 넣습니다."))
        elif nb and nb[1] == "0" and not re.search(r"(?i)loop", i):
            bad.append(_b(f"{i} neighbor 0", f"상대 hello 가 오지 않습니다. 상대의 area, hello/dead 간격, 대역과 마스크, 인증이 이쪽과 같은지 봅니다. 이쪽 값: {v.split(': ', 1)[1]}"))
        elif nb and nb[1] != nb[2] and not re.search(r"BROADCAST|DROTHER", x):
            bad.append(_b(f"{i} neighbor {nb[1]}개 가운데 {nb[2]}개만 Full", "MTU 나 네트워크 종류가 다른지 봅니다."))
        ok.append(v)
    return _res("OSPF 인터페이스", f"OSPF 인터페이스 {len(L)}개를 읽었습니다." + (f" **볼 것이 {len(bad)}가지 있습니다.**" if bad else ""), bad, [go(f, "ospf.nei", "neighbor 상태")] if bad else [], "\n- ".join(ok[:8]), "상대 장비에서도 같은 명령을 쳐서 area, hello, dead, 네트워크 종류, MTU 를 나란히 비교하세요.")


def r_nve(t: str, f: str) -> dict | None:
    L = [m.groups() for m in re.finditer(rf"^(nve\d+)\s+({IP})\s+(?:\S+\s+)??(Up|Down)\s+(\S+)?", t, re.M | re.I)]
    if not L:
        return None if not re.search(r"^Interface\s+Peer-IP", t, re.M) else _res("VTEP 목록", "**상대 VTEP 이 하나도 없습니다.**", [_b("목록이 비어 있음", "EVPN 세션이 올라왔는지, 같은 VNI 를 쓰는 리프가 있는지, 이 VNI 에 단말이 있는지 봅니다.")], [raw("show bgp l2vpn evpn summary", "EVPN neighbor 상태"), raw("show nve vni", "VNI 가 Up 인지")])
    bad = [_b(f"{ip} Down", "이 VTEP 으로 가는 길이 없습니다. 상대 loopback 이 라우팅 표에 있는지 봅니다.") for _, ip, s, _u in L if s.lower() == "down"]
    return _res("VTEP 목록", f"상대 VTEP {len(L)}개 가운데 **{len(bad)}개가 내려가 있습니다.**" if bad else f"상대 VTEP {len(L)}개가 모두 Up 입니다.", bad, [go(f, "route.find", "상대 VTEP 으로 가는 길", ip=re.search(IP, bad[0])[0])] if bad else [], ", ".join(x[1] for x in L[:10]))


KINDS = [
    (r"^BGP routing table entry for ", r_bgpone, r"bgp.*\d+\.\d+"),
    (r"^\S+ - Group \d+(?: \(version \d\))?\s*$", r_standby, r"standby|hsrp"),
    (r"^\s*H\s+Address\s+Interface\s+Hold", r_eigrp, r"eigrp.*nei"),
    (r"Peer LDP Ident", r_ldp, r"ldp nei"),
    (r"^\s*(?:NeighAddr|OurAddr)\s+", r_bfd, r"bfd nei"),
    (r"^\s*Clock is (?:un)?synchronized|^\s*address\s+ref clock\s+st\b", r_ntp, r"ntp"),
    (r"^\s*VLAN\s+Name\s+Status\s+Ports", r_vlan, r"vlan"),
    (r"Process ID \d+, Router ID[^\n]*Network Type|^\s+Timer intervals configured, Hello", r_ospfif, r"ospf int"),
    (r"^Interface\s+Peer-IP\s+", r_nve, r"nve peer"),
]
