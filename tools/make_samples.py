"""새길유통 통합망 토폴로지를 frontend/samples.json 으로 만든다.

기준: PacketON 완료보고서의 '새길유통 구성도'와 '장비 물리 사양'.
- 벤더·모델은 장비 물리 사양표를 따른다.
- 표에 없는 장비(경상 지사 방화벽, 지점 라우터, 물류센터 장비, 서버 OS 등)는 est=True(추정)로 표시한다.
- 관리 IP는 관리망 OOB 10.99.12.0/24 에서 차례로 붙인 예시 값이다.
- 본사 ACC는 38대 중 대표 4대만 그린다.
"""
import json, pathlib

T = {"id": "saegil", "name": "새길유통 통합망", "customer": "(주)새길유통 · PacketON 구축",
     "groups": [], "nodes": [], "links": []}
_ip = iter(range(11, 255))

# 벤더 · 모델 · OS
M = {
    "C8375":   ("Cisco", "C8375-E-G2", "IOS-XE"),
    "C8475":   ("Cisco", "C8475-G2", "IOS-XE"),
    "FW3105":  ("Cisco", "Secure FW 3105", "FTD"),
    "FW3120":  ("Cisco", "Secure FW 3120", "FTD"),
    "FW3130":  ("Cisco", "Secure FW 3130", "FTD"),
    "FW1230":  ("Cisco", "Secure FW 1230", "FTD"),
    "C9200":   ("Cisco", "Catalyst 9200-24T", "IOS-XE"),
    "C9300X":  ("Cisco", "Catalyst 9300X-24Y", "IOS-XE"),
    "C9300P":  ("Cisco", "Catalyst 9300-48P", "IOS-XE"),
    "N93180":  ("Cisco", "Nexus 93180YC-FX3", "NX-OS"),
    "N9336":   ("Cisco", "Nexus 9336C-FX2", "NX-OS"),
    "ISE":     ("Cisco", "ISE SNS-3815", "ISE"),
    "FMC":     ("Cisco", "FMC 1800", "FMC"),
    "C9800":   ("Cisco", "Catalyst 9800-L", "IOS-XE"),
    "ISR":     ("Cisco", "ISR 1131", "IOS-XE"),
    "CX6100":  ("HPE Aruba", "Aruba CX 6100 48G 4SFP+", "AOS-CX"),
    "CX6300":  ("HPE Aruba", "Aruba CX 6300M", "AOS-CX"),
    "CX8325":  ("HPE Aruba", "Aruba CX 8325", "AOS-CX"),
    "ALTEON":  ("Radware", "Alteon D-6300M", "Alteon OS"),
    "R570":    ("Dell", "PowerEdge R570", "Ubuntu 24.04"),
    "R670":    ("Dell", "PowerEdge R670", "VMware ESXi"),
    "WINSRV":  ("Dell", "PowerEdge R670", "Windows Server 2022"),
    "LNXSRV":  ("Dell", "PowerEdge R670", "Ubuntu 24.04"),
}


def G(gid, label, x, y, w, h, style="box"):
    T["groups"].append({"id": gid, "label": label, "x": x, "y": y, "w": w, "h": h, "style": style})


def N(name, typ, x, y, model=None, site="", role="", est=False, label=None, managed=True):
    n = {"id": name, "name": label or name, "type": typ, "x": x, "y": y, "site": site, "role": role}
    if model:
        v, m, os_ = M[model]
        n.update(vendor=v, model=m, os=os_)
        if est:
            n["est"] = True
    if managed and model:
        ip = f"10.99.12.{next(_ip)}"
        n.update(ip=ip, mgmt={"host": ip, "port": 22})
    else:
        n.update(ip="", mgmt={"host": "", "port": 22})
    T["nodes"].append(n)


def L(a, b, kind="utp"):
    T["links"].append({"a": a, "b": b, "kind": kind})


# ======================= 경상 지사 (3-Tier · Multi Vendor, 인수 HPE 재활용) =======================
S = "경상 지사"
G("gs", S, 20, 20, 330, 560)
N("GS-USER", "pc", 185, 60, site=S, label="사용자", managed=False)
N("GS-ACC-1", "l2switch", 90, 140, "CX6100", S, "액세스", est=True)
N("GS-ACC-10", "l2switch", 280, 140, "CX6100", S, "액세스", est=True)
N("GS-DIST-1", "l3switch", 90, 225, "CX6300", S, "분배 (VSX)", est=True)
N("GS-DIST-2", "l3switch", 280, 225, "CX6300", S, "분배 (VSX)", est=True)
N("GS-CORE-1", "l3switch", 90, 310, "CX8325", S, "코어", est=True)
N("GS-CORE-2", "l3switch", 280, 310, "CX8325", S, "코어", est=True)
N("GS-FW-1", "firewall", 90, 390, "FW1230", S, "경계 방화벽", est=True)
N("GS-FW-2", "firewall", 280, 390, "FW1230", S, "경계 방화벽", est=True)
N("GS-FW-SW-1", "l2switch", 90, 460, "C9200", S, "방화벽 외부", est=True)
N("GS-FW-SW-2", "l2switch", 280, 460, "C9200", S, "방화벽 외부", est=True)
N("GS-VPN-1", "router", 55, 535, "C8375", S, "IPsec VTI", est=True)
N("GS-EDGE-1", "router", 135, 535, "C8375", S, "인터넷", est=True)
N("GS-VPN-2", "router", 225, 535, "C8375", S, "IPsec VTI", est=True)
N("GS-EDGE-2", "router", 305, 535, "C8375", S, "인터넷", est=True)
L("GS-USER", "GS-ACC-1"); L("GS-USER", "GS-ACC-10")
for a in ("GS-ACC-1", "GS-ACC-10"):
    for b in ("GS-DIST-1", "GS-DIST-2"): L(a, b, "fiber")
L("GS-DIST-1", "GS-DIST-2", "ha"); L("GS-CORE-1", "GS-CORE-2", "ha"); L("GS-FW-1", "GS-FW-2", "ha")
for a, b in (("GS-DIST-1", "GS-CORE-1"), ("GS-DIST-2", "GS-CORE-2"), ("GS-CORE-1", "GS-FW-1"),
             ("GS-CORE-2", "GS-FW-2"), ("GS-FW-1", "GS-FW-SW-1"), ("GS-FW-2", "GS-FW-SW-2")):
    L(a, b, "fiber")
L("GS-FW-SW-1", "GS-FW-SW-2")
for a, b in (("GS-FW-SW-1", "GS-VPN-1"), ("GS-FW-SW-1", "GS-EDGE-1"), ("GS-FW-SW-2", "GS-VPN-2"), ("GS-FW-SW-2", "GS-EDGE-2")):
    L(a, b)

# ======================= 지점 (DMVPN) =======================
S = "지점"
G("br", "지점 · DMVPN", 380, 20, 150, 560)
for i, y in enumerate((90, 220, 350, 480), 1):
    N(f"BR-{i:02d}", "router", 455, y, "ISR", S, "DMVPN Spoke", est=True)

# ======================= Remote User =======================
S = "Remote User"
G("ru", "Remote User · SSL VPN", 560, 20, 150, 560)
for i, y in enumerate((110, 280, 450), 1):
    N(f"RU-{i}", "pc", 635, y, site=S, label=f"원격 사용자 {i}", managed=False)

# ======================= 경인 물류센터 (Collapsed Core 2-Tier) =======================
S = "경인 물류센터"
G("wh", S, 740, 20, 540, 560)
N("WH-AP", "ap", 800, 60, site=S, label="AP", managed=False)
N("WH-PDA", "pda", 870, 60, site=S, label="PDA", managed=False)
N("WH-USER", "pc", 1200, 60, site=S, label="사용자", managed=False)
N("WH-ACC-1", "l2switch", 810, 140, "C9300P", S, "액세스", est=True)
N("WH-ACC-2", "l2switch", 1200, 140, "C9300P", S, "액세스", est=True)
N("WH-CORE-1", "l3switch", 810, 225, "C9300X", S, "Collapsed Core", est=True)
N("WH-CORE-2", "l3switch", 1200, 225, "C9300X", S, "Collapsed Core", est=True)
N("WH-WMS-1", "server", 960, 205, "LNXSRV", S, "WMS", est=True, label="WMS-1")
N("WH-WMS-2", "server", 1050, 205, "LNXSRV", S, "WMS", est=True, label="WMS-2")
N("WH-WLC-1", "server", 960, 290, "C9800", S, "무선 컨트롤러", est=True, label="WLC-1")
N("WH-WLC-2", "server", 1050, 290, "C9800", S, "무선 컨트롤러", est=True, label="WLC-2")
N("WH-FW-1", "firewall", 810, 360, "FW3105", S, "경계 방화벽", est=True)
N("WH-FW-2", "firewall", 1200, 360, "FW3105", S, "경계 방화벽", est=True)
N("WH-FW-INT-SW-1", "l2switch", 830, 440, "C9200", S, "인터넷 구간", est=True)
N("WH-FW-INT-SW-2", "l2switch", 955, 440, "C9200", S, "인터넷 구간", est=True)
N("WH-FW-LEA-SW-1", "l2switch", 1080, 440, "C9200", S, "전용선 구간", est=True)
N("WH-FW-LEA-SW-2", "l2switch", 1205, 440, "C9200", S, "전용선 구간", est=True)
N("WH-VPN", "router", 775, 535, "C8375", S, "IPsec VTI", est=True)
N("WH-EDGE-1", "router", 870, 535, "C8375", S, "인터넷", est=True)
N("WH-EDGE-2", "router", 965, 535, "C8375", S, "인터넷", est=True)
N("WH-CE-1", "router", 1110, 535, "C8375", S, "전용회선 주", est=True)
N("WH-CE-2", "router", 1220, 535, "C8375", S, "전용회선 보조", est=True)
L("WH-AP", "WH-ACC-1"); L("WH-PDA", "WH-AP"); L("WH-USER", "WH-ACC-2")
for a in ("WH-ACC-1", "WH-ACC-2"):
    for b in ("WH-CORE-1", "WH-CORE-2"): L(a, b, "fiber")
L("WH-CORE-1", "WH-CORE-2", "ha")
for s in ("WH-WMS-1", "WH-WMS-2", "WH-WLC-1", "WH-WLC-2"):
    L("WH-CORE-1", s); L("WH-CORE-2", s)
L("WH-CORE-1", "WH-FW-1", "fiber"); L("WH-CORE-2", "WH-FW-2", "fiber"); L("WH-FW-1", "WH-FW-2", "ha")
for f in ("WH-FW-1", "WH-FW-2"):
    L(f, "WH-FW-INT-SW-1" if f.endswith("1") else "WH-FW-INT-SW-2", "fiber")
    L(f, "WH-FW-LEA-SW-1" if f.endswith("1") else "WH-FW-LEA-SW-2", "fiber")
L("WH-FW-INT-SW-1", "WH-FW-INT-SW-2"); L("WH-FW-LEA-SW-1", "WH-FW-LEA-SW-2")
for r in ("WH-VPN", "WH-EDGE-1"): L("WH-FW-INT-SW-1", r)
L("WH-FW-INT-SW-2", "WH-EDGE-2")
L("WH-FW-LEA-SW-1", "WH-CE-1"); L("WH-FW-LEA-SW-2", "WH-CE-2")

# ======================= 관리망 (OOB 10.99.12.0/24) =======================
S = "관리망"
G("mg", "관리망 · OOB 10.99.12.0/24", 1310, 20, 390, 560)
N("MGMT-FW-1", "firewall", 1410, 90, "FW1230", S, "관리망 방화벽")
N("MGMT-FW-2", "firewall", 1600, 90, "FW1230", S, "관리망 방화벽")
N("MGMT-L3", "l3switch", 1505, 185, "C9200", S, "관리 L3")
N("MGMT-SW-1", "l2switch", 1370, 280, "CX6100", S, "구역 관리 SW")
N("MGMT-SW-2", "l2switch", 1505, 280, "CX6100", S, "구역 관리 SW")
N("MGMT-SW-3", "l2switch", 1640, 280, "CX6100", S, "구역 관리 SW")
N("NMS-SRV-1", "server", 1390, 400, "R570", S, "Zabbix 8.0 LTS")
N("NMS-SRV-2", "server", 1505, 400, "R570", S, "Zabbix 8.0 LTS")
N("FMC", "server", 1620, 400, "FMC", S, "방화벽 통합 관리")
N("MGMT-ADMIN", "pc", 1505, 515, site=S, label="운영자 PC", managed=False)
L("MGMT-FW-1", "MGMT-FW-2", "ha")
L("MGMT-FW-1", "MGMT-L3", "fiber"); L("MGMT-FW-2", "MGMT-L3", "fiber")
for s in ("MGMT-SW-1", "MGMT-SW-2", "MGMT-SW-3"): L("MGMT-L3", s, "fiber")
L("MGMT-SW-1", "NMS-SRV-1"); L("MGMT-SW-2", "NMS-SRV-2"); L("MGMT-SW-3", "FMC"); L("MGMT-SW-2", "MGMT-ADMIN")

# ======================= VPN Tunnel =======================
N("VPN-TUNNEL", "tunnel", 640, 630, label="VPN Tunnel", managed=False)
for r in ("GS-VPN-1", "GS-VPN-2", "BR-01", "BR-02", "BR-03", "BR-04", "RU-1", "RU-2", "RU-3", "WH-VPN"):
    L(r, "VPN-TUNNEL", "tunnel")

# ======================= 본사 =======================
G("hq", "본사", 20, 690, 1680, 620, "outer")

S = "본사 OA망"
G("oa", "OA망 · Back-to-Back vPC", 40, 730, 480, 560)
N("HQ-EDGE-1", "router", 150, 780, "C8375", S, "인터넷 Edge")
N("HQ-EDGE-2", "router", 410, 780, "C8375", S, "인터넷 Edge")
N("FW-SW-1", "l2switch", 150, 855, "C9200", S, "방화벽 외부")
N("FW-SW-2", "l2switch", 410, 855, "C9200", S, "방화벽 외부")
N("INET-FW-1", "firewall", 150, 930, "FW3105", S, "인터넷 방화벽")
N("INET-FW-2", "firewall", 410, 930, "FW3105", S, "인터넷 방화벽")
N("HQ-CORE-1", "nexus", 150, 1010, "N9336", S, "코어 (vPC)")
N("HQ-CORE-2", "nexus", 410, 1010, "N9336", S, "코어 (vPC)")
for n, x in (("DIST-1", 90), ("DIST-2", 200), ("DIST-3", 360), ("DIST-4", 470)):
    N(n, "nexus", x, 1100, "N93180", S, "분배 (vPC)")
for n, x in (("ACC-1", 75), ("ACC-2", 205), ("ACC-3", 345), ("ACC-4", 475)):
    N(n, "l2switch", x, 1185, "C9300P", S, "액세스 (38대 중 대표)")
N("OA-USER", "pc", 280, 1255, site=S, label="사용자", managed=False)
for a, b in (("HQ-EDGE-1", "FW-SW-1"), ("HQ-EDGE-2", "FW-SW-2"), ("FW-SW-1", "INET-FW-1"), ("FW-SW-2", "INET-FW-2"),
             ("INET-FW-1", "HQ-CORE-1"), ("INET-FW-2", "HQ-CORE-2")):
    L(a, b, "fiber")
L("FW-SW-1", "FW-SW-2"); L("INET-FW-1", "INET-FW-2", "ha"); L("HQ-CORE-1", "HQ-CORE-2", "ha")
for d in ("DIST-1", "DIST-2", "DIST-3", "DIST-4"):
    L("HQ-CORE-1", d, "fiber"); L("HQ-CORE-2", d, "fiber")
L("DIST-1", "DIST-2", "ha"); L("DIST-3", "DIST-4", "ha")
L("DIST-1", "ACC-1", "fiber"); L("DIST-2", "ACC-2", "fiber"); L("DIST-3", "ACC-3", "fiber"); L("DIST-4", "ACC-4", "fiber")
for a in ("ACC-1", "ACC-2", "ACC-3", "ACC-4"): L(a, "OA-USER")

S = "본사 VPN망"
G("vpn", "VPN망 · 전용선", 550, 730, 430, 250)
N("HQ-VPN-RTR-1", "router", 605, 780, "C8375", S, "VPN 라우터")
N("HQ-VPN-RTR-2", "router", 710, 780, "C8375", S, "VPN 라우터")
N("HQ-CE-1", "router", 830, 780, "C8375", S, "전용회선 주")
N("HQ-CE-2", "router", 935, 780, "C8375", S, "전용회선 보조")
N("VPN-SW-1", "l2switch", 660, 850, "C9200", S, "VPN 외부")
N("VPN-SW-2", "l2switch", 880, 850, "C9200", S, "VPN 외부")
N("VPN-FW-1", "firewall", 660, 930, "FW3105", S, "VPN 방화벽")
N("VPN-FW-2", "firewall", 880, 930, "FW3105", S, "VPN 방화벽")
for r in ("HQ-VPN-RTR-1", "HQ-VPN-RTR-2"): L("VPN-TUNNEL", r, "tunnel")
L("WH-CE-1", "HQ-CE-1", "leased"); L("WH-CE-2", "HQ-CE-2", "leased")
for r in ("HQ-VPN-RTR-1", "HQ-VPN-RTR-2", "HQ-CE-1", "HQ-CE-2"):
    L(r, "VPN-SW-1"); L(r, "VPN-SW-2")
L("VPN-SW-1", "VPN-FW-1", "fiber"); L("VPN-SW-2", "VPN-FW-2", "fiber"); L("VPN-FW-1", "VPN-FW-2", "ha")

S = "Private 전산실"
G("pri", "SF_Pri · Private 전산실", 550, 1000, 430, 290)
N("SRV-FW-1", "firewall", 605, 1050, "FW3120", S, "전산실 방화벽")
N("SRV-FW-2", "firewall", 605, 1150, "FW3120", S, "전산실 방화벽")
N("SRV-CORE-1", "nexus", 730, 1050, "N93180", S, "서버 코어 (vPC)")
N("SRV-CORE-2", "nexus", 910, 1050, "N93180", S, "서버 코어 (vPC)")
N("SRV-ACC-1", "l2switch", 730, 1130, "C9300X", S, "서버 액세스")
N("SRV-ACC-2", "l2switch", 910, 1130, "C9300X", S, "서버 액세스")
N("ISE-1", "server", 680, 1240, "ISE", S, "TACACS+ 인증 주")
N("ISE-2", "server", 760, 1240, "ISE", S, "TACACS+ 인증 보조")
N("AD-DNS", "server", 845, 1240, "WINSRV", S, "AD · DNS · DHCP", est=True)
N("MAIL-DB", "server", 925, 1240, "LNXSRV", S, "메일 · DB", est=True)
L("SRV-FW-1", "SRV-FW-2", "ha"); L("SRV-CORE-1", "SRV-CORE-2", "ha")
L("VPN-FW-1", "SRV-CORE-1", "fiber"); L("VPN-FW-2", "SRV-CORE-2", "fiber")
L("HQ-CORE-2", "SRV-FW-1", "ha"); L("HQ-CORE-1", "SRV-FW-2", "ha"); L("SRV-FW-1", "SRV-CORE-1", "fiber"); L("SRV-FW-2", "SRV-CORE-2", "fiber")
for c in ("SRV-CORE-1", "SRV-CORE-2"):
    L(c, "SRV-ACC-1", "fiber"); L(c, "SRV-ACC-2", "fiber")
for s in ("ISE-1", "ISE-2"): L("SRV-ACC-1", s, "fiber")
for s in ("AD-DNS", "MAIL-DB"): L("SRV-ACC-2", s, "fiber")

S = "Public 전산실"
G("pub", "SF_Pub · Public 대외 DMZ", 1010, 730, 670, 560)
N("PUB-EDGE-1", "router", 1070, 780, "C8475", S, "대외 Edge")
N("PUB-EDGE-2", "router", 1200, 780, "C8475", S, "대외 Edge")
N("DMZ-OUT-SW-1", "l2switch", 1070, 850, "C9300X", S, "DMZ 외부")
N("DMZ-OUT-SW-2", "l2switch", 1200, 850, "C9300X", S, "DMZ 외부")
N("DMZ-FW-1", "firewall", 1070, 920, "FW3130", S, "DMZ 방화벽")
N("DMZ-FW-2", "firewall", 1200, 920, "FW3130", S, "DMZ 방화벽")
N("L4-SW-1", "l4", 1070, 1000, "ALTEON", S, "부하분산 (ADC)")
N("L4-SW-2", "l4", 1200, 1000, "ALTEON", S, "부하분산 (ADC)")
N("DMZ-SW-1", "l2switch", 1070, 1075, "C9300X", S, "DMZ 내부")
N("DMZ-SW-2", "l2switch", 1200, 1075, "C9300X", S, "DMZ 내부")
for i, x in enumerate((1330, 1420, 1530, 1620), 1):
    N(f"HV-{i}", "server", x, 990, "R670", S, "하이퍼바이저 (WEB·WAS·DB)", est=True)
for i, x in enumerate((1070, 1200, 1330, 1420, 1530, 1620), 1):
    N(f"LEAF-{i}", "nexus", x, 1150, "N93180", S, "Leaf · VTEP")
N("SPINE-1", "nexus", 1270, 1245, "N9336", S, "Spine · EVPN RR")
N("SPINE-2", "nexus", 1450, 1245, "N9336", S, "Spine · EVPN RR")
for a, b in (("PUB-EDGE-1", "DMZ-OUT-SW-1"), ("PUB-EDGE-2", "DMZ-OUT-SW-2"), ("DMZ-OUT-SW-1", "DMZ-FW-1"),
             ("DMZ-OUT-SW-2", "DMZ-FW-2"), ("DMZ-FW-1", "L4-SW-1"), ("DMZ-FW-2", "L4-SW-2"),
             ("L4-SW-1", "DMZ-SW-1"), ("L4-SW-2", "DMZ-SW-2"), ("DMZ-SW-1", "LEAF-1"), ("DMZ-SW-2", "LEAF-2")):
    L(a, b, "fiber")
L("DMZ-OUT-SW-1", "DMZ-OUT-SW-2"); L("DMZ-FW-1", "DMZ-FW-2", "ha"); L("L4-SW-1", "L4-SW-2", "ha"); L("DMZ-SW-1", "DMZ-SW-2")
L("HQ-CORE-2", "DMZ-FW-1", "ha")
L("HV-1", "LEAF-3"); L("HV-2", "LEAF-4"); L("HV-3", "LEAF-5"); L("HV-4", "LEAF-6"); L("HV-1", "LEAF-4"); L("HV-3", "LEAF-6")
for lf in ("LEAF-1", "LEAF-2", "LEAF-3", "LEAF-4", "LEAF-5", "LEAF-6"):
    L(lf, "SPINE-1", "fiber"); L(lf, "SPINE-2", "fiber")


# ======================= 2) 멀티벤더 실무 예시 =======================
X = {"id": "multivendor", "name": "멀티벤더 실무 예시", "customer": "예시 고객사 · 실무 벤더 혼합 구성",
     "groups": [], "nodes": [], "links": []}
_ip2 = iter(range(11, 255))


def XG(gid, label, x, y, w, h, style="box"):
    X["groups"].append({"id": gid, "label": label, "x": x, "y": y, "w": w, "h": h, "style": style})


def XN(name, typ, x, y, vendor=None, model=None, os_=None, site="", role="", label=None, managed=True):
    n = {"id": name, "name": label or name, "type": typ, "x": x, "y": y, "site": site, "role": role}
    if vendor:
        n.update(vendor=vendor, model=model, os=os_)
    if managed and vendor:
        ip = f"10.20.0.{next(_ip2)}"
        n.update(ip=ip, mgmt={"host": ip, "port": 22})
    else:
        n.update(ip="", mgmt={"host": "", "port": 22})
    X["nodes"].append(n)


def XL(a, b, kind="utp"):
    X["links"].append({"a": a, "b": b, "kind": kind})


S = "지사 A"; XG("ba", "지사 A · Fortinet 일체형", 20, 20, 470, 280)
XN("BR-A-FW", "firewall", 255, 90, "Fortinet", "FortiGate 60F", "FortiOS", S, "지사 UTM · SD-WAN")
XN("BR-A-SW", "l2switch", 255, 175, "Fortinet", "FortiSwitch 248E", "FortiSwitchOS", S, "액세스")
XN("BR-A-AP", "ap", 255, 250, "Fortinet", "FortiAP 431F", "FortiAP", S, "무선 AP")
XL("BR-A-FW", "BR-A-SW", "fiber"); XL("BR-A-SW", "BR-A-AP")
S = "지사 B"; XG("bb", "지사 B · Cisco + SECUI", 20, 330, 470, 290)
XN("BR-B-RTR", "router", 255, 395, "Cisco", "ISR 1100", "IOS-XE", S, "지점 라우터")
XN("BR-B-FW", "firewall", 255, 480, "SECUI", "SECUI MF2", "SECUI OS", S, "지점 방화벽")
XN("BR-B-SW", "l2switch", 255, 565, "Cisco", "Catalyst 9200", "IOS-XE", S, "액세스")
XL("BR-B-RTR", "BR-B-FW", "fiber"); XL("BR-B-FW", "BR-B-SW", "fiber")
S = "지사 C"; XG("bc", "지사 C · AhnLab + Juniper + Piolink", 20, 650, 470, 340)
XN("BR-C-FW", "firewall", 255, 715, "AhnLab", "AhnLab TrusGuard", "TrusGuard", S, "지점 방화벽")
XN("BR-C-SW", "l3switch", 255, 805, "Juniper", "EX2300", "JunOS", S, "지점 코어")
XN("BR-C-SEC", "l2switch", 160, 905, "Piolink", "TiFRONT", "TiFRONT", S, "보안 스위치")
XN("BR-C-ACC", "l2switch", 350, 905, "HPE Aruba", "Aruba 2930F", "ArubaOS-Switch", S, "액세스")
XL("BR-C-FW", "BR-C-SW", "fiber"); XL("BR-C-SW", "BR-C-SEC"); XL("BR-C-SW", "BR-C-ACC")

XN("WAN", "tunnel", 545, 40, label="인터넷 · VPN", managed=False)
for b in ("BR-A-FW", "BR-B-RTR", "BR-C-FW"): XL(b, "WAN", "tunnel")

S = "인터넷 Edge"; XG("edge", "인터넷 Edge · Juniper", 600, 20, 380, 120)
XN("EDGE-1", "router", 690, 80, "Juniper", "MX204", "JunOS", S, "인터넷 Edge · BGP")
XN("EDGE-2", "router", 890, 80, "Juniper", "MX204", "JunOS", S, "인터넷 Edge · BGP")
XL("WAN", "EDGE-1", "tunnel"); XL("WAN", "EDGE-2", "tunnel"); XL("EDGE-1", "EDGE-2", "ha")

S = "DMZ"; XG("dmz", "DMZ · Palo Alto · WINS · F5", 520, 170, 460, 300)
XN("IPS-1", "firewall", 640, 220, "WINS", "SNIPER ONE", "SNIPER", S, "IPS")
XN("IPS-2", "firewall", 860, 220, "WINS", "SNIPER ONE", "SNIPER", S, "IPS")
XN("PA-FW-1", "firewall", 640, 315, "Palo Alto", "PA-3400", "PAN-OS", S, "경계 방화벽")
XN("PA-FW-2", "firewall", 860, 315, "Palo Alto", "PA-3400", "PAN-OS", S, "경계 방화벽")
XN("F5-LB-1", "l4", 640, 410, "F5", "BIG-IP i4800", "TMOS", S, "부하분산 · WAF")
XN("F5-LB-2", "l4", 860, 410, "F5", "BIG-IP i4800", "TMOS", S, "부하분산 · WAF")
XL("EDGE-1", "IPS-1", "fiber"); XL("EDGE-2", "IPS-2", "fiber")
XL("IPS-1", "PA-FW-1", "fiber"); XL("IPS-2", "PA-FW-2", "fiber"); XL("PA-FW-1", "PA-FW-2", "ha")
XL("PA-FW-1", "F5-LB-1", "fiber"); XL("PA-FW-2", "F5-LB-2", "fiber"); XL("F5-LB-1", "F5-LB-2", "ha")

S = "데이터센터"; XG("dc", "데이터센터 · Arista Spine-Leaf", 1010, 170, 470, 450)
XN("SPINE-1", "l3switch", 1150, 220, "Arista", "7280R3", "EOS", S, "Spine")
XN("SPINE-2", "l3switch", 1340, 220, "Arista", "7280R3", "EOS", S, "Spine")
for i, x in enumerate((1060, 1180, 1300, 1420), 1):
    XN(f"LEAF-{i}", "l3switch", x, 340, "Arista", "7050X3", "EOS", S, "Leaf · VTEP")
XN("SRV-1", "server", 1060, 470, "Dell", "PowerEdge R760", "iDRAC", S, "가상화 호스트")
XN("SRV-2", "server", 1180, 470, "Dell", "PowerEdge R760", "iDRAC", S, "가상화 호스트")
XN("SRV-3", "server", 1300, 470, "HPE", "ProLiant DL380 Gen11", "iLO", S, "DB 서버")
XN("SRV-4", "server", 1420, 470, "Lenovo", "ThinkSystem SR650 V3", "XCC", S, "백업 서버")
XN("LEAF-OOB", "l3switch", 1240, 570, "Dell", "PowerSwitch S5248F-ON", "OS10", S, "스토리지 Leaf")
for lf in ("LEAF-1", "LEAF-2", "LEAF-3", "LEAF-4"):
    XL(lf, "SPINE-1", "fiber"); XL(lf, "SPINE-2", "fiber")
for i in range(1, 5): XL(f"LEAF-{i}", f"SRV-{i}")
XL("LEAF-2", "LEAF-OOB"); XL("LEAF-3", "LEAF-OOB")
XL("F5-LB-1", "LEAF-1", "fiber"); XL("F5-LB-2", "LEAF-2", "fiber")
XL("PA-FW-1", "SPINE-1", "fiber"); XL("PA-FW-2", "SPINE-2", "fiber")

S = "내부 방화벽"; XG("ifw", "내부 방화벽 · Check Point", 520, 500, 460, 120)
XN("CP-FW-1", "firewall", 640, 560, "Check Point", "Quantum 6600", "Gaia", S, "내부망 방화벽")
XN("CP-FW-2", "firewall", 860, 560, "Check Point", "Quantum 6600", "Gaia", S, "내부망 방화벽")
XL("PA-FW-1", "CP-FW-1", "fiber"); XL("PA-FW-2", "CP-FW-2", "fiber"); XL("CP-FW-1", "CP-FW-2", "ha")

S = "본사 캠퍼스"; XG("camp", "본사 캠퍼스 · Huawei · Aruba · Cisco · Extreme", 520, 650, 460, 340)
XN("CORE-1", "l3switch", 640, 705, "Huawei", "S6730", "VRP", S, "캠퍼스 코어")
XN("CORE-2", "l3switch", 860, 705, "Huawei", "S6730", "VRP", S, "캠퍼스 코어")
XN("ACC-1", "l2switch", 580, 805, "HPE Aruba", "Aruba CX 6100", "AOS-CX", S, "액세스")
XN("ACC-2", "l2switch", 750, 805, "Cisco", "Catalyst 9300", "IOS-XE", S, "액세스")
XN("ACC-3", "l2switch", 920, 805, "Extreme", "5520", "Switch Engine", S, "액세스")
XN("WLC", "server", 840, 910, "Cisco", "Catalyst 9800", "IOS-XE", S, "무선 컨트롤러")
XN("AP-1", "ap", 640, 910, "Juniper", "Mist AP45", "Mist", S, "무선 AP", managed=False)
XL("CP-FW-1", "CORE-1", "fiber"); XL("CP-FW-2", "CORE-2", "fiber"); XL("CORE-1", "CORE-2", "ha")
for a in ("ACC-1", "ACC-2", "ACC-3"):
    XL("CORE-1", a, "fiber"); XL("CORE-2", a, "fiber")
XL("ACC-2", "WLC"); XL("ACC-1", "AP-1")

S = "관리망"; XG("mgmt", "관리망 · NMS · 인증 · 통합 관리", 1010, 650, 470, 340)
XN("MGMT-SW", "l2switch", 1245, 900, "HPE Aruba", "Aruba CX 6100", "AOS-CX", S, "관리 스위치")
XN("NMS", "server", 1090, 730, "Dell", "PowerEdge R570", "iDRAC", S, "Zabbix NMS")
XN("ISE", "server", 1200, 730, "Cisco", "ISE SNS-3800", "ISE", S, "TACACS+ 인증")
XN("PANORAMA", "server", 1300, 730, "Palo Alto", "Panorama", "PAN-OS", S, "방화벽 통합 관리")
XN("FMG", "server", 1405, 730, "Fortinet", "FortiManager", "FortiOS", S, "지사 UTM 관리")
for x in ("NMS", "ISE", "PANORAMA", "FMG"): XL("MGMT-SW", x)
XL("MGMT-SW", "CORE-2")

out = pathlib.Path(__file__).resolve().parent.parent / "frontend" / "samples.json"
out.write_text(json.dumps([T, X], ensure_ascii=False, indent=1), encoding="utf-8")
man = [n for n in T["nodes"] if n.get("mgmt", {}).get("host")]
from collections import Counter
print(out, "nodes", len(T["nodes"]), "managed", len(man), "links", len(T["links"]))
print(Counter(n["vendor"] for n in man))
