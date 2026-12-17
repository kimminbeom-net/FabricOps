"""FabricOps · 장애 시나리오 모음 (Cisco IOS / IOS-XE / NX-OS 문구 기준)

두 가지로 씁니다.
 1) 합성 학습 데이터 생성 — 시나리오마다 '징후 로그 → 장애 로그 → 복구 로그' 를 확률 · 시간 흔들림과 함께 만들어
    수만 줄의 syslog 를 만듭니다. 이 문구는 Cisco 로그 형식을 본뜬 모델링이며 실제 장비에서 캡처한 것이 아닙니다.
    그래서 합성 데이터는 실제 로그와 섞이지 않게 따로 표시하고 가중치를 낮춰서 반영합니다 (brain.synthetic_weight).
 2) PNET 랩 장애 주입 — inject 가 있는 시나리오는 랩 노드에 설정을 넣어 진짜로 장애를 일으키고, 실제 장비가 만든 로그에 정답을 붙입니다.
"""
from __future__ import annotations

import random
import re
import time
from datetime import datetime

SC: dict[str, dict] = {}


def S(id, name, cat, lab, trig, pre=(), post=(), cause="", action="", prevent="", peer=None, inject=None, fam="ios", w=1.0):
    SC[id] = {"id": id, "name": name, "cat": cat, "lab": lab, "trig": list(trig), "pre": [tuple(p) for p in pre], "post": [tuple(p) for p in post],
              "cause": cause, "action": action, "prevent": prevent, "peer": [tuple(p) for p in (peer or [])], "inject": inject, "fam": fam, "w": w}


UP = "%LINK-3-UPDOWN: Interface {IF}, changed state to up"
LPUP = "%LINEPROTO-5-UPDOWN: Line protocol on Interface {IF}, changed state to up"
CFG = "%SYS-5-CONFIG_I: Configured from console by {USR} on vty0 ({IP})"

# ============================================================ 링크 (인터페이스)
S("if_down", "인터페이스 다운 (케이블 · 포트 · 관리자 shutdown)", "링크", r"%LINK-3-UPDOWN.*\bdown\b",
  ["%LINK-3-UPDOWN: Interface {IF}, changed state to down", "%LINEPROTO-5-UPDOWN: Line protocol on Interface {IF}, changed state to down"],
  pre=[(30, 600, 0.18, CFG, 1)], post=[(150, UP), (150, LPUP)],
  cause="인터페이스가 내려감 (케이블 · 포트 · 상대 장비 · 관리자 shutdown 중 확인 필요)", action="show interfaces {IF} 로 상태 확인 → 케이블/상대 포트 점검, 의도하지 않은 shutdown 이면 no shutdown",
  prevent="중요 링크는 이중화하고 인터페이스 다운 알람을 즉시 전달",
  peer=[(1, "%LINK-3-UPDOWN: Interface {PIF}, changed state to down", 0.9)],
  inject={"cmds": ["interface {IF}", "shutdown"], "recover": ["interface {IF}", "no shutdown"], "hold": 45, "need": ["IF"]})
S("if_flap", "링크 플랩 → err-disable", "링크", r"%PM-4-ERR_DISABLE.*link-flap",
  ["%PM-4-ERR_DISABLE: link-flap error detected on {IF}, putting {IF} in err-disable state"],
  pre=[(10, 420, 0.85, UP, 4), (10, 420, 0.7, LPUP, 3), (20, 420, 0.4, "%LINK-4-ERROR: {IF}: link flapping, {N} transitions in last minute", 1)],
  post=[(300, "%PM-4-ERR_RECOVER: Attempting to recover from link-flap err-disable state on {IF}")],
  cause="링크가 짧은 시간에 반복해서 끊겼다 붙음 (케이블 · 광모듈 · 상대 포트 불량 의심)", action="케이블/광모듈 교체, 상대 포트 점검 후 shutdown → no shutdown 으로 err-disable 해제",
  prevent="플랩 징후가 보이면 장애 전에 광모듈 · 케이블 교체",
  inject={"cmds": ["interface {IF}", "shutdown", "no shutdown", "shutdown", "no shutdown", "shutdown", "no shutdown"], "recover": ["interface {IF}", "no shutdown"], "hold": 30, "need": ["IF"], "repeat": 3, "gap": 8})
S("sfp_degrade", "광모듈 수신 약화 → 링크 다운", "링크", r"%TRANSCEIVER-3-RX_POWER_CRITICAL|%LINK-3-UPDOWN.*SFP",
  ["%TRANSCEIVER-3-RX_POWER_CRITICAL: Rx power critically low on {IF}", "%LINK-3-UPDOWN: Interface {IF}, changed state to down (SFP)"],
  pre=[(300, 7200, 0.8, "%TRANSCEIVER-4-RX_POWER_LOW: Rx power low warning on {IF}", 3), (300, 7200, 0.6, "%PHY-4-CRC_ERRORS: {IF} CRC errors increasing ({N}/min)", 3)],
  post=[(900, UP)], cause="광모듈 수신 광출력 저하 (모듈 노화 · 광케이블 오염 · 휨)", action="광모듈 청소/교체, 광파워 측정", prevent="Rx 파워 경고 단계에서 교체")
S("crc_burst", "CRC/입력 오류 급증 → 포트 err-disable", "링크", r"%PM-4-ERR_DISABLE.*crc",
  ["%PM-4-ERR_DISABLE: crc error detected on {IF}, putting {IF} in err-disable state"],
  pre=[(120, 3600, 0.85, "%PHY-4-CRC_ERRORS: {IF} CRC errors increasing ({N}/min)", 4), (120, 3600, 0.5, "%ETHCNTR-3-LOOP_BACK_DETECTED: Loop-back detected on {IF}", 1)],
  cause="케이블/모듈 불량으로 CRC 오류 급증", action="케이블 · 모듈 교체, 포트 카운터 초기화 후 관찰", prevent="CRC 증가 추세에서 선제 교체")
S("duplex_mismatch", "듀플렉스 불일치", "링크", r"%CDP-4-DUPLEX_MISMATCH",
  ["%CDP-4-DUPLEX_MISMATCH: duplex mismatch discovered on {IF} (not half duplex), with {PEER} {PIF} (half duplex)."],
  pre=[(60, 1800, 0.5, "%PHY-4-LATE_COLLISION: {IF} late collisions detected ({N})", 3)],
  cause="양쪽 속도/듀플렉스 설정 불일치 (한쪽 auto, 한쪽 고정)", action="양쪽을 auto 또는 같은 고정값으로 맞춤", prevent="신규 포트는 auto/auto 표준화",
  inject={"cmds": ["interface {IF}", "duplex half"], "recover": ["interface {IF}", "no duplex"], "hold": 60, "need": ["IF"]})
S("errdisable_bpdu", "BPDU Guard 로 포트 차단", "L2", r"%SPANTREE-2-BLOCK_BPDUGUARD",
  ["%SPANTREE-2-BLOCK_BPDUGUARD: Received BPDU on port {IF} with BPDU Guard enabled. Disabling port.", "%PM-4-ERR_DISABLE: bpduguard error detected on {IF}, putting {IF} in err-disable state"],
  pre=[(5, 300, 0.4, "%SPANTREE-6-PORT_STATE: Port {IF} instance 1 moving from forwarding to blocking", 1)],
  cause="엣지 포트에 스위치/허브가 연결되어 BPDU 수신", action="해당 포트의 불법 장비 제거 후 shutdown/no shutdown", prevent="엣지 포트 BPDU Guard + 미사용 포트 shutdown")
S("errdisable_psecure", "포트 보안 위반", "보안", r"%PORT_SECURITY-2-PSECURE_VIOLATION",
  ["%PORT_SECURITY-2-PSECURE_VIOLATION: Security violation occurred, caused by MAC address {MAC} on port {IF}."],
  pre=[(10, 600, 0.3, "%PORT_SECURITY-6-ADDR_REMOVED: Address {MAC} on port {IF} was removed", 1)],
  cause="허용되지 않은 MAC 이 포트에 연결됨", action="MAC 확인 후 허용 또는 차단, err-disable 해제", prevent="포트 보안 최대 MAC 수 정리")
S("udld_disable", "UDLD 단방향 링크 감지", "링크", r"%UDLD-4-UDLD_PORT_DISABLED",
  ["%UDLD-4-UDLD_PORT_DISABLED: UDLD disabled interface {IF}, unidirectional link detected"],
  pre=[(60, 1200, 0.6, "%UDLD-6-UDLD_PORT_LINK_DOWN: UDLD {IF} neighbor lost", 1), (60, 1200, 0.5, "%PHY-4-CRC_ERRORS: {IF} CRC errors increasing ({N}/min)", 2)],
  cause="광케이블 한쪽 가닥 불량 (단방향 링크)", action="광케이블/모듈 교체", prevent="UDLD aggressive + 광 파워 모니터링")
S("storm_control", "브로드캐스트/멀티캐스트 스톰", "L2", r"%STORM_CONTROL-3-SHUTDOWN|%STORM_CONTROL-3-FILTERED",
  ["%STORM_CONTROL-3-FILTERED: A Broadcast storm detected on {IF}. A packet filter action has been applied on the interface."],
  pre=[(30, 600, 0.55, "%SW_MATM-4-MACFLAP_NOTIF: Host {MAC} in vlan {VLAN} is flapping between port {IF} and port {IF2}", 3), (30, 600, 0.4, "%SPANTREE-5-TOPOTRAP: Topology Change Trap for vlan {VLAN}", 2)],
  cause="루프 또는 브로드캐스트 폭주", action="루프 구간 포트 차단, STP 상태 확인", prevent="Storm control + BPDU Guard + Loop Guard")
S("loop_detect", "L2 루프 (루프백 감지)", "L2", r"%SPANTREE-2-LOOPGUARD_BLOCK",
  ["%SPANTREE-2-LOOPGUARD_BLOCK: Loop guard blocking port {IF} on VLAN{VLAN}."],
  pre=[(20, 900, 0.7, "%SW_MATM-4-MACFLAP_NOTIF: Host {MAC} in vlan {VLAN} is flapping between port {IF} and port {IF2}", 4), (20, 900, 0.5, "%SPANTREE-5-TOPOTRAP: Topology Change Trap for vlan {VLAN}", 3)],
  cause="L2 루프 발생 (이중 연결 · 무허가 스위치)", action="루프 구간의 포트 차단 후 STP 재수렴 확인", prevent="Loop Guard, 엣지 BPDU Guard")
S("etherchannel_member", "EtherChannel 멤버 이탈", "링크", r"%EC-5-UNBUNDLE",
  ["%EC-5-UNBUNDLE: Interface {IF} left the port-channel {PO}", "%LINEPROTO-5-UPDOWN: Line protocol on Interface {PO}, changed state to down"],
  pre=[(20, 900, 0.5, "%EC-5-L3DONTBNDL2: {IF} suspended: LACP currently not enabled on the remote port.", 1), (20, 900, 0.5, UP, 2)],
  post=[(300, "%EC-5-BUNDLE: Interface {IF} joined port-channel {PO}")], cause="LACP 멤버 포트 이탈 (링크 불량 · 상대 설정 불일치)", action="멤버 링크와 상대 LACP 설정 확인", prevent="LACP active 양쪽 통일")
S("lacp_mismatch", "LACP/포트채널 설정 불일치", "링크", r"%EC-5-CANNOT_BUNDLE2",
  ["%EC-5-CANNOT_BUNDLE2: {IF} is not compatible with {IF2} and will be suspended (speed of {IF} is 1000M, {IF2} is 100M)"],
  pre=[(5, 120, 0.4, CFG, 1)], cause="멤버 포트 속도/모드 불일치", action="멤버 포트 설정을 동일하게", prevent="포트채널 템플릿 사용")
S("native_vlan", "Native VLAN 불일치", "L2", r"%CDP-4-NATIVE_VLAN_MISMATCH",
  ["%CDP-4-NATIVE_VLAN_MISMATCH: Native VLAN mismatch discovered on {IF} ({VLAN}), with {PEER} {PIF} ({VLAN2})."],
  pre=[(5, 300, 0.5, CFG, 1)], cause="트렁크 양쪽 native VLAN 이 다름", action="양쪽 native VLAN 일치", prevent="트렁크 설정 표준화")
S("stp_root_change", "STP 루트 브리지 변경", "L2", r"%SPANTREE-5-ROOTCHANGE|%SPANTREE-2-ROOTGUARD_BLOCK",
  ["%SPANTREE-5-ROOTCHANGE: Root Changed for vlan {VLAN}: New Root Port is {IF}. New Root Mac Address is {MAC}"],
  pre=[(10, 900, 0.8, "%SPANTREE-5-TOPOTRAP: Topology Change Trap for vlan {VLAN}", 3), (5, 600, 0.45, CFG, 1)],
  cause="새 스위치/우선순위 변경으로 루트 브리지가 바뀜", action="루트 우선순위 확인, 의도한 루트로 복구", prevent="루트/백업루트 priority 고정 + Root Guard",
  inject={"cmds": ["spanning-tree vlan {VLAN} priority 0"], "recover": ["no spanning-tree vlan {VLAN} priority"], "hold": 40, "need": ["VLAN"]})
S("stp_tc_burst", "STP 토폴로지 변경 폭주", "L2", r"%SPANTREE-5-TOPOTRAP.*excess",
  ["%SPANTREE-5-TOPOTRAP: Topology Change Trap for vlan {VLAN} (excessive: {N} per minute)"],
  pre=[(10, 600, 0.75, "%SPANTREE-5-TOPOTRAP: Topology Change Trap for vlan {VLAN}", 5), (10, 600, 0.5, UP, 3)], cause="엣지 포트 플랩 등으로 TCN 폭주 → MAC 테이블 flush", action="TCN 발원 포트 확인, 엣지에 portfast 적용", prevent="엣지 portfast + bpduguard")
S("mac_flap", "MAC 주소 플래핑", "L2", r"%SW_MATM-4-MACFLAP_NOTIF.*flapping.*\(excessive\)",
  ["%SW_MATM-4-MACFLAP_NOTIF: Host {MAC} in vlan {VLAN} is flapping between port {IF} and port {IF2} (excessive)"],
  pre=[(20, 600, 0.6, "%SW_MATM-4-MACFLAP_NOTIF: Host {MAC} in vlan {VLAN} is flapping between port {IF} and port {IF2}", 3)],
  cause="루프 또는 이중 연결/가상 MAC 이동", action="해당 MAC 이 보이는 포트들 점검", prevent="포트 보안/루프 방지")
S("dhcp_snoop", "DHCP Snooping 위반 (불법 DHCP 서버)", "보안", r"%DHCP_SNOOPING-5-DHCP_SNOOPING_UNTRUSTED_PORT",
  ["%DHCP_SNOOPING-5-DHCP_SNOOPING_UNTRUSTED_PORT: DHCP_SNOOPING drop message on untrusted port, message type: DHCPOFFER, MAC sa: {MAC}"],
  pre=[(10, 600, 0.35, "%SW_DAI-4-INVALID_ARP: {N} Invalid ARPs on {IF}, vlan {VLAN}", 1)], cause="사용자 포트에 불법 DHCP 서버", action="포트 추적 후 차단", prevent="DHCP Snooping trust 포트 최소화")
S("ip_dup", "IP 주소 중복", "L3", r"%IP-4-DUPADDR.*sourced",
  ["%IP-4-DUPADDR: Duplicate address {IP} on Vlan{VLAN}, sourced by {MAC}"],
  pre=[(5, 300, 0.3, CFG, 1)], cause="같은 IP 를 쓰는 장비가 둘", action="MAC 추적 후 중복 장비 변경", prevent="IPAM 으로 할당 관리")

# ============================================================ 라우팅 · 이중화
OSPF_UP = "%OSPF-5-ADJCHG: Process {PID}, Nbr {NBR} on {IF} from LOADING to FULL, Loading Done"
S("ospf_dead", "OSPF 이웃 끊김 (Dead timer)", "라우팅", r"%OSPF-5-ADJCHG.*\bto DOWN\b",
  ["%OSPF-5-ADJCHG: Process {PID}, Nbr {NBR} on {IF} from FULL to DOWN, Neighbor Down: Dead timer expired"],
  pre=[(20, 900, 0.55, "%OSPF-4-ERRRCV: Received invalid packet: mismatched Hello parameters from {NBR}", 2), (20, 900, 0.45, "%LINK-3-UPDOWN: Interface {IF}, changed state to up", 2)],
  post=[(120, OSPF_UP)], cause="OSPF Hello 가 도착하지 않음 (링크 장애 · 지연 · ACL · 상대 프로세스 문제)", action="링크 상태, MTU, Hello/Dead, 인증 확인", prevent="BFD 로 빠른 감지, 링크 이중화",
  peer=[(2, "%OSPF-5-ADJCHG: Process {PID}, Nbr {PNBR} on {PIF} from FULL to DOWN, Neighbor Down: Interface down or detached", 0.85)],
  inject={"cmds": ["router ospf {PID}", "shutdown"], "recover": ["router ospf {PID}", "no shutdown"], "hold": 60, "need": ["PID"]})
S("ospf_mtu", "OSPF MTU 불일치 (EXSTART 반복)", "라우팅", r"%OSPF-5-ADJCHG.*EXSTART to DOWN",
  ["%OSPF-5-ADJCHG: Process {PID}, Nbr {NBR} on {IF} from EXSTART to DOWN, Neighbor Down: Too many retransmissions"],
  pre=[(30, 1200, 0.7, "%OSPF-5-ADJCHG: Process {PID}, Nbr {NBR} on {IF} from 2WAY to EXSTART, AdjOK?", 3), (5, 300, 0.5, CFG, 1)],
  cause="양쪽 인터페이스 MTU 불일치로 DBD 교환 실패", action="양쪽 MTU 일치 또는 ip ospf mtu-ignore", prevent="링크 MTU 표준화")
S("ospf_auth", "OSPF 인증 실패", "라우팅", r"%OSPF-4-ERRRCV.*authentication",
  ["%OSPF-4-ERRRCV: Received invalid packet: Mismatch Authentication Key - Message Digest Key {N} from {NBR}"],
  pre=[(5, 300, 0.6, CFG, 1)], cause="OSPF 인증키 변경/불일치", action="양쪽 인증키 일치", prevent="키 교체는 양쪽 동시 작업")
S("ospf_area", "OSPF Area 불일치", "라우팅", r"%OSPF-4-ERRRCV.*area",
  ["%OSPF-4-ERRRCV: Received invalid packet: mismatch area ID, from backbone area must be virtual-link but not found from {NBR}, {IF}"],
  pre=[(5, 300, 0.7, CFG, 1)], cause="인접 라우터와 area ID 가 다름 (설정 실수)", action="area 설정 확인", prevent="변경 전 설계서 대조")
S("eigrp_hold", "EIGRP 이웃 끊김", "라우팅", r"%DUAL-5-NBRCHANGE.*\bdown\b",
  ["%DUAL-5-NBRCHANGE: EIGRP-IPv4 {AS}: Neighbor {NBR} ({IF}) is down: holding time expired"],
  pre=[(20, 900, 0.5, "%DUAL-5-NBRCHANGE: EIGRP-IPv4 {AS}: Neighbor {NBR} ({IF}) is resync: peer graceful-restart", 1), (20, 900, 0.45, UP, 2)],
  post=[(120, "%DUAL-5-NBRCHANGE: EIGRP-IPv4 {AS}: Neighbor {NBR} ({IF}) is up: new adjacency")], cause="EIGRP Hello 미수신", action="링크/ACL/인증 확인", prevent="링크 이중화",
  inject={"cmds": ["router eigrp {AS}", "passive-interface {IF}"], "recover": ["router eigrp {AS}", "no passive-interface {IF}"], "hold": 60, "need": ["AS", "IF"]})
S("eigrp_sia", "EIGRP Stuck-in-Active", "라우팅", r"%DUAL-3-SIA",
  ["%DUAL-3-SIA: Route {IP}/24 stuck-in-active state in IP-EIGRP {AS}. Cleaning up"],
  pre=[(60, 1800, 0.6, "%DUAL-5-NBRCHANGE: EIGRP-IPv4 {AS}: Neighbor {NBR} ({IF}) is up: new adjacency", 2), (60, 1800, 0.5, "%SYS-3-CPUHOG: Task is running for ({N})msecs, more than (2000)msecs (0/0),process = EIGRP-IPv4", 1)],
  cause="이웃이 쿼리에 응답하지 못해 경로 수렴 지연", action="이웃 CPU/링크 확인, 스텁/요약 설계", prevent="EIGRP 스텁, 경로 요약")
S("bgp_hold", "BGP 세션 끊김 (hold timer)", "라우팅", r"%BGP-5-ADJCHANGE.*\bDown\b",
  ["%BGP-3-NOTIFICATION: sent to neighbor {NBR} 4/0 (hold time expired) 0 bytes", "%BGP-5-ADJCHANGE: neighbor {NBR} Down BGP Notification sent"],
  pre=[(30, 1200, 0.5, "%BGP-4-MSGDUMP: unsupported or mal-formatted message received from {NBR}", 1), (30, 1200, 0.5, "%TCP-6-BADAUTH: No MD5 digest from {NBR}(179) to {IP}(30000)", 1), (30, 1200, 0.4, UP, 2)],
  post=[(180, "%BGP-5-ADJCHANGE: neighbor {NBR} Up")], cause="BGP keepalive 가 hold time 안에 오지 않음 (경로 · CPU · 상대 장비)", action="neighbor 상태/경로/ACL 확인, 필요 시 soft reset", prevent="BFD, 경로 이중화",
  peer=[(3, "%BGP-5-ADJCHANGE: neighbor {PNBR} Down Peer closed the session", 0.8)],
  inject={"cmds": ["router bgp {AS}", "neighbor {NBR} shutdown"], "recover": ["router bgp {AS}", "no neighbor {NBR} shutdown"], "hold": 60, "need": ["AS", "NBR"]})
S("bgp_cease", "BGP 상대가 세션 종료 (Cease)", "라우팅", r"%BGP-5-ADJCHANGE.*Down BGP Notification received",
  ["%BGP-3-NOTIFICATION: received from neighbor {NBR} 6/4 (Administrative Reset) 0 bytes", "%BGP-5-ADJCHANGE: neighbor {NBR} Down BGP Notification received"],
  pre=[(10, 300, 0.2, "%BGP-5-ADJCHANGE: neighbor {NBR} Up", 1)], cause="상대(ISP/피어)가 세션을 리셋", action="상대 담당자에게 확인", prevent="정기 점검 공지 확인")
S("bgp_maxpfx", "BGP 최대 prefix 초과", "라우팅", r"%BGP-3-MAXPFXEXCEED",
  ["%BGP-3-MAXPFXEXCEED: No. of prefix received from {NBR} (afi 0): {N} exceeds limit {N}", "%BGP-5-ADJCHANGE: neighbor {NBR} Down Peer over prefix limit"],
  pre=[(120, 3600, 0.85, "%BGP-4-MAXPFX: No. of prefix received from {NBR} (afi 0) reaches {N}, max {N}", 2)],
  cause="상대가 허용치 이상의 경로를 광고함 (경로 유출)", action="상대 광고 경로 확인, max-prefix 조정 또는 필터", prevent="prefix-list 필터 + max-prefix 경고 임계 설정")
S("bgp_flap", "BGP 세션 플랩", "라우팅", r"%BGP-4-FLAPDAMP",
  ["%BGP-4-FLAPDAMP: neighbor {NBR} flapping, suppressing updates", "%BGP-5-ADJCHANGE: neighbor {NBR} Down Flap threshold"],
  pre=[(60, 1800, 0.8, "%BGP-5-ADJCHANGE: neighbor {NBR} Up", 4), (60, 1800, 0.6, "%BGP-3-NOTIFICATION: sent to neighbor {NBR} 4/0 (hold time expired) 0 bytes", 3)],
  cause="세션이 반복적으로 끊김 (회선 품질 · MTU)", action="회선 품질/MTU/CPU 점검", prevent="회선 품질 모니터링 + BFD")
S("bgp_auth", "BGP MD5 인증 실패", "라우팅", r"%BGP-3-NOTIFICATION.*authentication failure",
  ["%BGP-3-NOTIFICATION: sent to neighbor {NBR} 6/7 (authentication failure) 0 bytes"],
  pre=[(5, 300, 0.6, CFG, 1), (5, 300, 0.5, "%TCP-6-BADAUTH: Invalid MD5 digest from {NBR}(179) to {IP}(30000)", 2)], cause="MD5 패스워드 불일치 (작업 후)", action="양쪽 패스워드 일치", prevent="비밀번호 변경은 양쪽 동시 작업")
S("hsrp_change", "HSRP Active 변경", "이중화", r"%HSRP-5-STATECHANGE.*Active -> (Speak|Init)",
  ["%HSRP-5-STATECHANGE: {IF} Grp {GRP} state Active -> Speak"],
  pre=[(20, 600, 0.55, "%HSRP-4-BADAUTH: Bad authentication from {NBR}, group {GRP}", 1), (20, 600, 0.5, UP, 2), (20, 600, 0.4, "%TRACK-6-STATE: {N} interface {IF2} line-protocol Up -> Down", 1)],
  post=[(120, "%HSRP-5-STATECHANGE: {IF} Grp {GRP} state Speak -> Standby")], cause="Active 라우터가 바뀜 (추적 인터페이스/링크 장애)", action="추적 대상 · 링크 확인", prevent="HSRP 추적 + preempt 정책 정리")
S("hsrp_dup", "HSRP 중복 IP", "이중화", r"%STANDBY-4-DUPADDR|%HSRP-4-DUPADDR",
  ["%STANDBY-4-DUPADDR: Duplicate address {IP} on {IF}, sourced by {MAC}"], pre=[(5, 600, 0.35, CFG, 1)], cause="가상 IP 와 같은 IP 를 쓰는 장비 존재", action="중복 장비 제거", prevent="IPAM")
S("vrrp_change", "VRRP 마스터 변경", "이중화", r"%VRRP-6-STATE.*Master -> (Backup|Init)",
  ["%VRRP-6-STATE: {IF} Grp {GRP} state Master -> Backup"], pre=[(20, 600, 0.5, UP, 2), (20, 600, 0.4, "%TRACK-6-STATE: {N} interface {IF2} line-protocol Up -> Down", 1)], cause="마스터 장애/추적 이벤트", action="추적 대상/링크 확인", prevent="추적 구성 점검")
S("bfd_down", "BFD 세션 다운", "라우팅", r"%BFD-6-BFD_SESS_DOWN|%BFDFSM-6-BFD_SESS_DOWN",
  ["%BFD-6-BFD_SESS_DOWN: BFD session to neighbor {NBR} on interface {IF} has gone down. Reason: Control Detection Time Expired"],
  pre=[(10, 300, 0.45, UP, 2)], cause="BFD 제어 패킷 손실 (링크 품질/혼잡)", action="링크 품질/QoS 확인", prevent="BFD 타이머 완화 + 회선 품질 개선")
S("track_down", "IP SLA / Track 상태 Down", "WAN", r"%TRACKING-5-STATE.*Up->Down",
  ["%TRACKING-5-STATE: {N} ip sla {N} reachability Up->Down"],
  pre=[(30, 1200, 0.6, "%TRACKING-5-STATE: {N} ip sla {N} reachability Down->Up", 2), (30, 1200, 0.4, "%SYS-6-CLOCKUPDATE: System clock has been updated", 1)],
  post=[(240, "%TRACKING-5-STATE: {N} ip sla {N} reachability Down->Up")], cause="ISP 구간 지연/손실 또는 회선 단절", action="ISP 구간 ping/traceroute, 회선사 연락", prevent="이중 회선 + SLA 임계 알람")
S("gre_down", "GRE/터널 다운", "WAN", r"%LINEPROTO-5-UPDOWN.*Tunnel.*down",
  ["%LINEPROTO-5-UPDOWN: Line protocol on Interface Tunnel{N}, changed state to down"],
  pre=[(30, 900, 0.5, "%TRACKING-5-STATE: {N} ip sla {N} reachability Down->Up", 1), (30, 900, 0.4, "%TUN-5-RECURDOWN: Tunnel{N} temporarily disabled due to recursive routing", 1)],
  post=[(180, "%LINEPROTO-5-UPDOWN: Line protocol on Interface Tunnel{N}, changed state to up")], cause="터널 경로 단절", action="언더레이 경로 확인", prevent="터널 keepalive + 언더레이 이중화")
S("ipsec_down", "IPsec 터널 장애", "WAN", r"%CRYPTO-4-IKMP_NO_SA|%CRYPTO-5-SESSION_STATUS.*DOWN|%CRYPTO-6-IKMP_MODE_FAILURE",
  ["%CRYPTO-6-IKMP_MODE_FAILURE: Processing of Main mode failed with peer at {IP}"],
  pre=[(30, 1800, 0.6, "%CRYPTO-4-RECVD_PKT_INV_SPI: decaps: rec'd IPSEC packet has invalid spi for destaddr={IP}, prot=50, spi=0x{N}", 3), (30, 1800, 0.4, "%TRACKING-5-STATE: {N} ip sla {N} reachability Down->Up", 1)],
  cause="IKE/IPsec 협상 실패 (SA 불일치 · 피어 IP 변경 · 경로)", action="양쪽 정책/키/피어 주소 확인", prevent="DPD + 터널 상태 모니터링")

# ============================================================ 장비 자체 (CPU · 메모리 · 하드웨어)
S("cpu_hog", "CPU 과부하 (임계 초과)", "장비", r"%SYS-1-CPURISINGTHRESHOLD",
  ["%SYS-1-CPURISINGTHRESHOLD: Threshold: Total CPU Utilization(Total/Intr): 96%/{N}%, Top 3 processes(Pid/Util): {N}/80%, {N}/9%, {N}/3%"],
  pre=[(60, 1800, 0.65, "%SYS-3-CPUHOG: Task is running for (2{N})msecs, more than (2000)msecs (0/0),process = IP Input", 3), (60, 1800, 0.5, "%SW_MATM-4-MACFLAP_NOTIF: Host {MAC} in vlan {VLAN} is flapping between port {IF} and port {IF2}", 3), (60, 1800, 0.35, "%SPANTREE-5-TOPOTRAP: Topology Change Trap for vlan {VLAN}", 3)],
  cause="CPU 점유 급증 (루프 · 스캔 · 라우팅 폭주 · 버그)", action="show processes cpu sorted 로 원인 프로세스 확인, 트래픽 근원 차단", prevent="CoPP, 루프 방지, CPU 임계 알람")
S("mem_fail", "메모리 부족 (MALLOCFAIL)", "장비", r"%SYS-2-MALLOCFAIL",
  ["%SYS-2-MALLOCFAIL: Memory allocation of {N} bytes failed from 0x{N}, alignment 0, pool Processor, process = {PROC}"],
  pre=[(300, 14400, 0.75, "%SYS-4-MEMORY_LOW: Free memory is below threshold ({N}%)", 4), (300, 14400, 0.5, "%SYS-3-CPUHOG: Task is running for (2{N})msecs, more than (2000)msecs (0/0),process = {PROC}", 2)],
  cause="메모리 부족 (누수 · 경로 폭증 · 버그)", action="show memory statistics, 프로세스별 점유 확인, 필요 시 계획 재부팅", prevent="메모리 추이 모니터링 + 소프트웨어 업그레이드")
S("reload", "예기치 않은 재부팅", "장비", r"%SYS-5-RESTART|%SYS-5-RELOAD",
  ["%SYS-5-RESTART: System restarted --", "%SYS-6-BOOT_MSG: Cisco IOS Software, Version 15.x"],
  pre=[(60, 3600, 0.5, "%SYS-4-MEMORY_LOW: Free memory is below threshold ({N}%)", 2), (60, 3600, 0.5, "%SYS-3-CPUHOG: Task is running for (2{N})msecs, more than (2000)msecs (0/0),process = {PROC}", 2),
       (60, 3600, 0.3, "%PLATFORM_ENV-1-TEMP_WARN: Temperature {N}C exceeds warning threshold", 1)],
  cause="재부팅 (크래시 · 전원 · 수동 reload)", action="show version 의 재시작 사유 확인, crashinfo 수집", prevent="이중화 + 전원 이중화")
S("fan_fail", "팬 고장", "장비", r"%PLATFORM_ENV-1-FAN_FAIL|%ENVMON-3-FAN_FAILED",
  ["%PLATFORM_ENV-1-FAN_FAIL: Fan {N} has failed"],
  pre=[(300, 14400, 0.55, "%PLATFORM_ENV-3-FAN_SLOW: Fan {N} speed below nominal ({N} rpm)", 3), (300, 14400, 0.4, "%PLATFORM_ENV-1-TEMP_WARN: Temperature {N}C exceeds warning threshold", 2)],
  cause="팬 노화/고장", action="팬 모듈 교체", prevent="팬 속도 이상 단계에서 교체")
S("temp_crit", "온도 임계 초과", "장비", r"%PLATFORM_ENV-1-TEMP_CRIT|%ENVMON-1-TEMP_CRITICAL",
  ["%PLATFORM_ENV-1-TEMP_CRIT: Temperature {N}C exceeds critical threshold"],
  pre=[(300, 14400, 0.8, "%PLATFORM_ENV-1-TEMP_WARN: Temperature {N}C exceeds warning threshold", 4), (300, 14400, 0.45, "%PLATFORM_ENV-3-FAN_SLOW: Fan {N} speed below nominal ({N} rpm)", 2)],
  cause="랙 온도 상승/통풍 불량/팬 문제", action="공조/통풍 점검, 팬 확인", prevent="온도 경고 단계에서 대응")
S("psu_fail", "전원 모듈 장애", "장비", r"%PLATFORM_ENV-1-PWR_FAIL|%C4K_CHASSIS-3-POWERSUPPLYBAD",
  ["%PLATFORM_ENV-1-PWR_FAIL: Power supply {N} failed"],
  pre=[(300, 14400, 0.35, "%PLATFORM_ENV-4-PWR_WARN: Power supply {N} input voltage out of range", 2)], cause="전원 모듈 고장/입력 전원 문제", action="전원 모듈 교체, 입력 전원 확인", prevent="전원 이중화 + 상태 알람")
S("flash_err", "플래시/파일시스템 오류", "장비", r"%FILESYS-3-ERR|%SYS-3-FLASH_ERR",
  ["%SYS-3-FLASH_ERR: Flash filesystem error on {PROC}: read failed"],
  pre=[(600, 43200, 0.6, "%FILESYS-4-WARN: bootflash: reads slow, {N} retries", 3)], cause="플래시 수명/불량", action="설정 백업, 플래시 교체 계획", prevent="정기 점검")
S("config_outage", "설정 변경 직후 장애 (작업 실수)", "변경", r"%OSPF-5-ADJCHG.*Neighbor Down: Interface down|%BGP-5-ADJCHANGE.*Down.*Admin",
  ["%OSPF-5-ADJCHG: Process {PID}, Nbr {NBR} on {IF} from FULL to DOWN, Neighbor Down: Interface down or detached"],
  pre=[(10, 240, 0.9, CFG, 2), (10, 240, 0.5, "%LINK-5-CHANGED: Interface {IF}, changed state to administratively down", 1)],
  cause="작업자의 설정 변경 직후 이웃이 끊김 (변경 실수 가능성)", action="변경 이력 확인 후 직전 설정으로 롤백", prevent="변경 승인 + 사전 검증 + 즉시 롤백 계획")
S("static_blackhole", "잘못된 정적 경로 (블랙홀)", "변경", r"%ROUTING-4-BLACKHOLE",
  ["%ROUTING-4-BLACKHOLE: traffic to {IP}/24 is being discarded by a Null0 route"],
  pre=[(10, 300, 0.85, CFG, 1)], cause="Null0/잘못된 정적 경로 추가", action="해당 경로 제거", prevent="정적 경로 변경 승인",
  inject={"cmds": ["ip route {IP} 255.255.255.0 Null0"], "recover": ["no ip route {IP} 255.255.255.0 Null0"], "hold": 45, "need": ["IP"]})
S("ntp_lost", "NTP 동기화 상실", "장비", r"%NTP-4-UNSYNC",
  ["%NTP-4-UNSYNC: NTP sync is lost"],
  pre=[(60, 3600, 0.7, "%NTP-4-PEERUNREACH: Peer {IP} is unreachable", 3)], cause="NTP 서버 도달 불가 (경로/ACL/서버 장애)", action="NTP 서버 도달성 확인", prevent="NTP 서버 2대 이상")
S("aaa_dead", "AAA(RADIUS/TACACS) 서버 다운", "보안", r"%RADIUS-4-RADIUS_DEAD|%TAC_PLUS-4-SERVER_DEAD|%TACACS-4-SERVER_DEAD",
  ["%RADIUS-4-RADIUS_DEAD: RADIUS server {IP}:1812,1813 is not responding."],
  pre=[(30, 1800, 0.6, "%RADIUS-4-RADIUS_ALIVE: RADIUS server {IP}:1812,1813 has returned.", 2), (30, 1800, 0.5, "%SEC_LOGIN-4-LOGIN_FAILED: Login failed [user: {USR}] [Source: {IP}] [localport: 22] [Reason: Login Authentication Failed]", 2)],
  cause="인증 서버 응답 없음", action="서버 상태/경로 확인, 로컬 계정으로 접속", prevent="인증 서버 이중화 + 로컬 폴백")
# ============================================================ 보안
S("login_brute", "로그인 무차별 대입 (Quiet Mode)", "보안", r"%SEC_LOGIN-1-QUIET_MODE_ON",
  ["%SEC_LOGIN-1-QUIET_MODE_ON: Still timeleft for watching failures is 0 secs, [user: {USR}] [Source: {IP}] [localport: 22] [Reason: Login Authentication Failed] [ACL: sl_def_acl]"],
  pre=[(5, 600, 0.95, "%SEC_LOGIN-4-LOGIN_FAILED: Login failed [user: {USR}] [Source: {IP}] [localport: 22] [Reason: Login Authentication Failed] at {N}", 8)],
  cause="외부/내부에서 로그인 반복 시도", action="출발지 IP 차단, 관리 접근 ACL 강화", prevent="VTY ACL + 로그인 실패 임계 알람")
S("snmp_auth", "SNMP 인증 실패 반복", "보안", r"%SNMP-3-AUTHFAIL.*burst",
  ["%SNMP-3-AUTHFAIL: Authentication failure for SNMP req from host {IP} (burst)"],
  pre=[(5, 600, 0.9, "%SNMP-3-AUTHFAIL: Authentication failure for SNMP req from host {IP}", 6)], cause="잘못된 커뮤니티로 SNMP 스캔", action="출발지 차단, SNMP ACL 확인", prevent="SNMP ACL + v3")
S("acl_storm", "ACL 차단 로그 폭주", "보안", r"%SEC-6-IPACCESSLOGP.*burst",
  ["%SEC-6-IPACCESSLOGP: list ACL-IN denied tcp {IP}({N}) -> {IP2}(22), {N} packets (burst)"],
  pre=[(5, 600, 0.85, "%SEC-6-IPACCESSLOGP: list ACL-IN denied tcp {IP}({N}) -> {IP2}(22), 1 packet", 6)], cause="스캔/공격 트래픽", action="출발지 차단, 로그 레이트 확인", prevent="CoPP/ACL 로그 제한")
S("arp_spoof", "ARP 인스펙션 위반", "보안", r"%SW_DAI-4-DHCP_SNOOPING_DENY",
  ["%SW_DAI-4-DHCP_SNOOPING_DENY: {N} Invalid ARPs (Req) on {IF}, vlan {VLAN}.([{MAC}/{IP}/{MAC}/{IP2}/10:00:00])"],
  pre=[(10, 600, 0.4, "%SW_DAI-4-PACKET_RATE_EXCEEDED: {N} packets received in 1 seconds on {IF}", 1)], cause="ARP 스푸핑 또는 잘못 설정된 고정 IP", action="출발지 포트 추적/차단", prevent="DAI + DHCP Snooping")
# ============================================================ NX-OS · 데이터센터
S("vpc_keepalive", "vPC peer-keepalive 실패", "데이터센터", r"%VPC-2-PEER_KEEP_ALIVE_RECV_FAIL",
  ["%VPC-2-PEER_KEEP_ALIVE_RECV_FAIL: In domain {GRP}, VPC peer keep-alive receive has failed"],
  pre=[(20, 900, 0.6, "%VPC-6-PEER_KEEP_ALIVE_SEND_FAIL: In domain {GRP}, VPC peer keep-alive send failed", 2), (20, 900, 0.4, "%ETHPORT-5-IF_DOWN_LINK_FAILURE: Interface {IF} is down (Link failure)", 1)],
  cause="keepalive 경로 장애(관리망/링크)", action="keepalive VRF/경로 확인", prevent="keepalive 전용 경로 이중화", fam="nxos")
S("vpc_peerlink", "vPC peer-link 다운", "데이터센터", r"%VPC-2-VPC_PEER_LINK_DOWN|%VPC-1-PEER_LINK_DOWN",
  ["%VPC-2-VPC_PEER_LINK_DOWN: In domain {GRP}, VPC peer-link is down"],
  pre=[(20, 900, 0.5, "%ETH_PORT_CHANNEL-5-PORT_DOWN: port-channel{N}: Ethernet{N}/{N} is down", 2), (20, 900, 0.4, "%ETHPORT-4-IF_ERRORS: Interface {IF} input errors {N} exceed threshold", 2)],
  cause="peer-link 멤버 장애", action="peer-link 멤버/모듈 점검", prevent="peer-link 멤버를 다른 모듈에 분산", fam="nxos")
S("nxos_svc_crash", "NX-OS 서비스 크래시", "데이터센터", r"%SYSMGR-2-SERVICE_CRASHED",
  ["%SYSMGR-2-SERVICE_CRASHED: Service \"{PROC}\" (PID {N}) hasn't caught signal 11 (core will be saved)."],
  pre=[(120, 14400, 0.5, "%SYSMGR-3-HEARTBEAT_FAILURE: Service \"{PROC}\" missed heartbeat", 2), (120, 14400, 0.4, "%KERN-2-SYSTEM_MSG: Memory usage exceeds {N}%", 1)],
  cause="서비스 프로세스 크래시(버그)", action="core 파일 수집, TAC 문의/업그레이드", prevent="권고 버전 유지", fam="nxos")
S("nxos_if_err", "NX-OS 인터페이스 오류 증가 → 다운", "데이터센터", r"%ETHPORT-5-IF_DOWN_ERROR_DISABLED|%ETHPORT-5-IF_DOWN_LINK_FAILURE.*crc",
  ["%ETHPORT-5-IF_DOWN_ERROR_DISABLED: Interface {IF} is down (Error disabled. Reason:link flapped too many times)"],
  pre=[(120, 3600, 0.85, "%ETHPORT-4-IF_ERRORS: Interface {IF} input errors {N} exceed threshold", 4), (120, 3600, 0.5, "%ETHPORT-5-IF_UP: Interface {IF} is up", 3)],
  cause="오류 증가 후 링크 불안정", action="케이블/모듈 점검", prevent="오류 임계 알람", fam="nxos")
S("fex_offline", "FEX 오프라인", "데이터센터", r"%SATCTRL-2-SATELLITE_OFFLINE|%FEX-2-.*OFFLINE",
  ["%SATCTRL-2-SATELLITE_OFFLINE: Satellite FEX{N} offline"],
  pre=[(30, 1800, 0.55, "%ETHPORT-4-IF_ERRORS: Interface {IF} input errors {N} exceed threshold", 2), (30, 1800, 0.5, "%ETHPORT-5-IF_DOWN_LINK_FAILURE: Interface {IF} is down (Link failure)", 1)],
  cause="FEX 업링크 장애", action="업링크/FEX 전원 확인", prevent="FEX 이중 업링크", fam="nxos")

SC_IDS = list(SC)
CATS = sorted({s["cat"] for s in SC.values()})
LAB_RX = "|".join(f"(?:{s['lab']})" for s in SC.values())

# ---------------------------------------------------------------- 문구 채우기
PROCS = ["IP Input", "ARP Input", "BGP Router", "OSPF-1 Hello", "Net Background", "SNMP ENGINE", "Exec"]
USERS = ["admin", "netops", "root", "cisco", "monitor", "kim", "lee"]


class Ctx:
    """장비 하나의 이름 · 인터페이스 · 이웃 (문구에 들어갈 값)"""

    def __init__(self, rnd: random.Random, name: str, ip: str, peers: list[str]):
        self.r, self.name, self.ip = rnd, name, ip
        self.ifs = [f"GigabitEthernet0/{i}" for i in range(0, 4)] + [f"GigabitEthernet1/{i}" for i in range(0, 4)]
        self.peers = peers


def fill(msg: str, c: Ctx, peer: Ctx | None = None, fixed: dict | None = None) -> str:
    r = c.r
    f = dict(fixed or {})

    def pick(key, fn):
        if key not in f:
            f[key] = fn()
        return f[key]

    def sub(m):
        k = m.group(1)
        if k == "IF": return pick("IF", lambda: r.choice(c.ifs))
        if k == "IF2": return pick("IF2", lambda: r.choice(c.ifs))
        if k == "PIF": return pick("PIF", lambda: r.choice((peer or c).ifs))
        if k == "PEER": return pick("PEER", lambda: (peer.name if peer else r.choice(c.peers or ["SW-X"])))
        if k == "IP": return pick("IP", lambda: f"10.{r.randint(0, 40)}.{r.randint(0, 250)}.{r.randint(1, 250)}")
        if k == "IP2": return pick("IP2", lambda: f"10.{r.randint(41, 80)}.{r.randint(0, 250)}.{r.randint(1, 250)}")
        if k == "NBR": return pick("NBR", lambda: f"10.255.{r.randint(0, 9)}.{r.randint(1, 60)}")
        if k == "PNBR": return pick("PNBR", lambda: c.ip)
        if k == "AS": return pick("AS", lambda: str(r.choice([100, 200, 65001, 65010, 64512])))
        if k == "PID": return pick("PID", lambda: str(r.choice([1, 1, 10, 100])))
        if k == "VLAN": return pick("VLAN", lambda: str(r.choice([10, 20, 30, 100, 200])))
        if k == "VLAN2": return pick("VLAN2", lambda: str(r.choice([1, 99, 999])))
        if k == "MAC": return pick("MAC" + str(r.random())[:4], lambda: ".".join(f"{r.randint(0, 65535):04x}" for _ in range(3)))
        if k == "N": return str(r.randint(2, 9000))
        if k == "USR": return pick("USR", lambda: r.choice(USERS))
        if k == "PO": return pick("PO", lambda: f"Port-channel{r.randint(1, 8)}")
        if k == "GRP": return pick("GRP", lambda: str(r.choice([1, 2, 10, 100])))
        if k == "PROC": return pick("PROC", lambda: r.choice(PROCS))
        return m.group(0)

    return re.sub(r"\{([A-Z0-9]+)\}", sub, msg)


NOISE = [
    (UP, 1.0), (LPUP, 1.0), (CFG, 0.6), ("%SYS-6-CLOCKUPDATE: System clock has been updated from {IP} to {IP}", 0.5),
    ("%SEC_LOGIN-5-LOGIN_SUCCESS: Login Success [user: {USR}] [Source: {IP}] [localport: 22] at 10:00:00 UTC", 1.2),
    ("%SYS-5-CONFIG_I: Configured from memory by console", 0.15), ("%SSH-5-SSH2_SESSION: SSH2 Session request from {IP} (tty = 0) using crypto cipher 'aes128-ctr', hmac 'hmac-sha1' Succeeded", 0.8),
    ("%LINEPROTO-5-UPDOWN: Line protocol on Interface Loopback0, changed state to up", 0.1), ("%CDP-4-NATIVE_VLAN_NOTICE: Native VLAN notice on {IF}", 0.1),
    ("%SPANTREE-6-PORT_STATE: Port {IF} instance 1 moving from learning to forwarding", 0.4), ("%OSPF-5-ADJCHG: Process {PID}, Nbr {NBR} on {IF} from LOADING to FULL, Loading Done", 0.2),
    ("%BGP-5-ADJCHANGE: neighbor {NBR} Up", 0.1), ("%SYS-6-LOGGINGHOST_STARTSTOP: Logging to host {IP} port 514 started - CLI initiated", 0.05),
]
# 징후와 닮았지만 장애로 이어지지 않는 로그 (헛경보를 만드는 요인) — 난이도가 높을수록 많이 나옴
DECOYS = [
    "%SYS-3-CPUHOG: Task is running for (2{N})msecs, more than (2000)msecs (0/0),process = {PROC}", "%SPANTREE-5-TOPOTRAP: Topology Change Trap for vlan {VLAN}",
    "%SW_MATM-4-MACFLAP_NOTIF: Host {MAC} in vlan {VLAN} is flapping between port {IF} and port {IF2}", "%SEC_LOGIN-4-LOGIN_FAILED: Login failed [user: {USR}] [Source: {IP}] [localport: 22] [Reason: Login Authentication Failed] at {N}",
    "%NTP-4-PEERUNREACH: Peer {IP} is unreachable", "%SYS-4-MEMORY_LOW: Free memory is below threshold ({N}%)", "%PLATFORM_ENV-1-TEMP_WARN: Temperature {N}C exceeds warning threshold",
    "%TRANSCEIVER-4-RX_POWER_LOW: Rx power low warning on {IF}", "%PHY-4-CRC_ERRORS: {IF} CRC errors increasing ({N}/min)", "%SNMP-3-AUTHFAIL: Authentication failure for SNMP req from host {IP}",
    "%SEC-6-IPACCESSLOGP: list ACL-IN denied tcp {IP}({N}) -> {IP2}(22), 1 packet", "%OSPF-4-ERRRCV: Received invalid packet: mismatched Hello parameters from {NBR}",
    "%BGP-3-NOTIFICATION: sent to neighbor {NBR} 4/0 (hold time expired) 0 bytes", "%HSRP-4-BADAUTH: Bad authentication from {NBR}, group {GRP}", "%RADIUS-4-RADIUS_ALIVE: RADIUS server {IP}:1812,1813 has returned.",
]


def _line(ts: float, host: str, seq: int, msg: str) -> str:
    d = datetime.fromtimestamp(ts)
    ms = int((ts % 1) * 1000)
    return f"{d.strftime('%b')} {d.day:2d} {d:%H:%M:%S} {host} {seq}: *{d.strftime('%b')} {d.day:2d} {d:%H:%M:%S}.{ms:03d}: {msg}"


def generate(seed: int = 1, lines: int = 70000, hosts: int = 24, days: int = 45, difficulty: float = 0.5, scn: list[str] | None = None,
             names: list[str] | None = None, end: float | None = None) -> dict:
    """합성 syslog 텍스트 + 정답표.
    difficulty 0(쉬움) ~ 1(어려움): 높을수록 징후가 덜 나오고(확률↓), 시간이 흔들리고, 징후를 닮은 잡음(헛경보 원인)이 많이 나옴.
    정답표(labels)는 [{t, host, scn, peer(이웃에서 따라 발생한 것인지)}]"""
    rnd = random.Random(seed)
    ids = [i for i in (scn or SC_IDS) if i in SC]
    if not ids:
        raise ValueError("시나리오가 없습니다")
    difficulty = max(0.0, min(1.0, float(difficulty)))
    end = end or (time.time() - 3600)
    start = end - days * 86400
    hn = names or [f"{rnd.choice(['CORE', 'DIST', 'ACC', 'EDGE', 'WAN', 'DC'])}-{i + 1:02d}" for i in range(hosts)]
    hn = list(dict.fromkeys(hn))[:max(2, hosts)]
    ctxs = {h: Ctx(rnd, h, f"10.1.{k // 250}.{k % 250 + 1}", hn) for k, h in enumerate(hn)}
    rows: list[tuple[float, str, str]] = []
    labels: list[dict] = []
    last_inc: dict[str, float] = {}
    weights = [SC[i]["w"] for i in ids]
    n_inc = max(10, int(lines / 55))
    tries = 0
    made = 0
    while made < n_inc and tries < n_inc * 20:
        tries += 1
        sid = rnd.choices(ids, weights)[0]
        s = SC[sid]
        h = rnd.choice(hn)
        t0 = rnd.uniform(start + 7200, end - 3600)
        if abs(t0 - last_inc.get(h, -1e12)) < 3600 or any(abs(t0 - x["t"]) < 3600 and x["host"] == h for x in labels[-200:]):
            continue
        last_inc[h] = t0
        c = ctxs[h]
        peer = ctxs[rnd.choice([x for x in hn if x != h])]
        fx: dict = {}
        n_pre = 0
        for lo, hi, p, msg, rep in s["pre"]:
            pe = p * (1.0 - 0.55 * difficulty)
            if rnd.random() > pe:
                continue
            for _ in range(rnd.randint(1, rep)):
                n_pre += 1
                off = rnd.uniform(lo, hi) * (1 + rnd.uniform(-0.3, 0.3) * difficulty)
                rows.append((t0 - max(2.0, off), h, fill(msg, c, peer, fx)))
        for k, msg in enumerate(s["trig"]):
            rows.append((t0 + k * 0.02, h, fill(msg, c, peer, fx)))
        for d, msg in s["post"]:
            rows.append((t0 + d + rnd.uniform(-20, 40), h, fill(msg, c, peer, fx)))
        labels.append({"t": t0, "host": h, "scn": sid, "peer": False, "pre": n_pre})
        for d, msg, p in s["peer"]:
            if rnd.random() < p * (1 - 0.2 * difficulty):
                ph = peer.name
                fp = {"IF": fx.get("PIF", rnd.choice(peer.ifs)), "NBR": c.ip}
                rows.append((t0 + d + rnd.uniform(0, 2), ph, fill(msg.replace("{PIF}", "{IF}").replace("{PNBR}", "{NBR}"), peer, c, fp)))
                labels.append({"t": t0 + d, "host": ph, "scn": sid, "peer": True})
        made += 1
    # 배경 잡음 + 징후를 닮은 잡음
    n_noise = max(0, lines - len(rows))
    nw = [w for _, w in NOISE]
    n_decoy = int(n_noise * (0.04 + 0.16 * difficulty))
    for _ in range(n_noise - n_decoy):
        h = rnd.choice(hn)
        rows.append((rnd.uniform(start, end), h, fill(rnd.choices([m for m, _ in NOISE], nw)[0], ctxs[h], None)))
    for _ in range(n_decoy):
        h = rnd.choice(hn)
        rows.append((rnd.uniform(start, end), h, fill(rnd.choice(DECOYS), ctxs[h], None)))
    rows.sort(key=lambda r: r[0])
    seq: dict[str, int] = {}
    out = []
    for ts, h, msg in rows:
        seq[h] = seq.get(h, 0) + 1
        out.append(_line(ts, h, seq[h], msg))
    # 정답표: 로그 줄 시각은 초 단위로 잘리므로 정수 초로 맞춰 둠
    labels.sort(key=lambda x: x["t"])
    return {"text": "\n".join(out), "labels": labels, "hosts": hn, "lines": len(out), "incidents": len(labels), "seed": seed,
            "start": start, "end": end, "scenarios": len(ids)}


def annot_for(labels: list[dict]) -> dict:
    """import_logs 가 사례를 만들 때 원인 · 조치 · 예방 메모를 붙이는 표 ((호스트 소문자, 초) → 메모)"""
    out = {}
    for l in labels:
        s = SC.get(l["scn"])
        if not s:
            continue
        for dt in (0, 1):
            out[(l["host"].lower(), int(l["t"]) + dt)] = {"cause": s["cause"], "action": s["action"], "prevent": s["prevent"], "scn": s["id"]}
    return out


def catalog() -> list[dict]:
    return [{"id": s["id"], "name": s["name"], "cat": s["cat"], "fam": s["fam"], "pre": len(s["pre"]), "inject": bool(s["inject"]),
             "need": (s["inject"] or {}).get("need", []), "cause": s["cause"], "action": s["action"], "prevent": s["prevent"]} for s in SC.values()]
