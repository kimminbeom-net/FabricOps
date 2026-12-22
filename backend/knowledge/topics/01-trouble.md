# 장애 해결
# 공식 문서를 읽고 직접 쓴 요약. 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)"

## ospf-none | OSPF 이웃이 아예 안 보임 | 이웃없음 hello dead area 불일치 passive 목록 비어 | 13699-29:2-4
show ip ospf neighbor 에 아무것도 없으면 상대의 정상적인 Hello 를 받지 못한 것입니다.
순서: 1) 양쪽 인터페이스가 up/up 인지 2) 상대 인터페이스 IP 와 224.0.0.5 로 ping 이 되는지, 들어오는 ACL 이 막지 않는지 3) show ip ospf interface 로 OSPF 가 켜져 있고 passive 가 아닌지.
서로 같아야 하는 값: area 번호, area 종류(stub, NSSA), 서브넷과 마스크, Hello 와 Dead 시간. Router ID 는 서로 달라야 합니다.
보조(secondary) 주소 대역으로는 이웃이 맺어지지 않습니다.

## ospf-exstart | OSPF 이웃이 EXSTART/EXCHANGE 에서 멈춤 | exstart exchange mtu dbd 이웃 인접 | 13699-29:5-6
DBD 를 주고받다가 멈춘 상태이고, 가장 흔한 원인은 양쪽 인터페이스의 MTU 가 다른 것입니다.
확인: show ip ospf neighbor 로 상태, show interface 로 양쪽 MTU 를 비교합니다. Router ID 가 겹치는지도 봅니다.
조치: MTU 를 양쪽 같게 맞춥니다. 인터페이스의 ip ospf mtu-ignore 는 검사를 건너뛸 뿐이라 임시로만 씁니다.
한쪽 방향 통신만 되거나 큰 패킷이 중간에서 버려져도 같은 증상이 납니다.

## ospf-loading | OSPF 이웃이 LOADING 에서 멈춤 | loading badlsa lsa 손상 | 13699-29:5
부족하거나 오래된 LSA 를 상대에게 요청하는 단계입니다. 여기서 넘어가지 못하면 손상된 LSA 를 주고받았을 가능성이 있고, 보통 %OSPF-4-BADLSA 로그가 함께 남습니다.
흔하지 않은 증상이라 로그와 show ip ospf neighbor 를 모아 제조사 기술 지원에 문의합니다.

## bgp-idle | BGP 가 Idle/Active 에서 멈춤, 이웃이 안 맺어짐 | bgp active idle tcp179 세션 이웃 연결 안맺어짐 | 218027-troubleshoot-border-gateway-protocol-bas:3-6
순서: 1) 상대 주소로 ping. 루프백끼리 맺으면 출발지를 루프백으로 지정해 ping 2) TCP 179 가 열리는지 telnet 상대IP 179 로 확인. 막히면 방화벽과 ACL 3) 설정값 확인.
설정 확인: neighbor 주소, AS 번호, 루프백 사용 시 neighbor <IP> update-source, 직접 연결이 아닌 eBGP 는 neighbor <IP> ebgp-multihop. eBGP 의 기본 TTL 은 1 입니다.
로그로 구분: peer in wrong AS = AS 번호 오류, BGP identifier wrong = Router ID 중복, Invalid MD5 digest 또는 No MD5 digest = 비밀번호 불일치.
상태는 show ip bgp all summary 로 봅니다.

## bgp-flap | BGP 이웃이 붙었다 끊겼다 반복 | bgp flap hold timer expired 끊김 반복 adjchange | 218027-troubleshoot-border-gateway-protocol-bas:6-7
show logging 의 이유부터 봅니다. Interface flap 은 포트, 케이블, 광모듈 문제입니다.
hold time expired 는 정해진 시간 안에 keepalive 나 update 를 처리하지 못한 것입니다. 인터페이스 오류와 큐 드롭, 중간 구간 패킷 손실, CPU 과부하(show processes cpu sorted), 경로 MTU 불일치를 확인합니다.
MTU 확인: show ip bgp neighbors <IP> 로 MSS 를 보고, ping <IP> size <크기> df-bit 로 그 크기가 통과하는지 봅니다. 중간에서 ICMP 를 막으면 경로 MTU 탐색이 실패해 끊길 수 있습니다.

## bgp-noroute | BGP 는 Established 인데 경로가 안 보임 | established 경로 next-hop 도달 inaccessible rib-failure 설치 | 218027-troubleshoot-border-gateway-protocol-bas:8-10
show ip bgp <대역> 에 inaccessible 이 보이면 다음 홉에 갈 수 없는 것입니다. iBGP 는 다음 홉을 바꾸지 않으므로 eBGP 로 받은 경로에서 자주 생깁니다.
조치: 경계 라우터에서 iBGP 이웃에게 neighbor <IP> next-hop-self 를 넣거나, 다음 홉 대역을 IGP 로 알립니다.
show ip bgp rib-failure 에 나오면 같은 대역을 관리 거리가 더 낮은 다른 프로토콜이 이미 라우팅 테이블에 올린 것입니다.

## bgp-notadv | BGP 로 우리 대역이 상대에게 광고되지 않음 | bgp 광고 안됨 network mask redistribute 재분배 advertise 못 받음 통신사 우리 대역 안 보임 advertised | 22166-bgp-trouble-main:7
network <대역> mask <마스크> 로 광고하려면 라우팅 테이블에 대역과 마스크가 정확히 같은 경로가 있어야 합니다. show ip route <대역> 으로 확인합니다.
aggregate-address 는 그 안에 드는 세부 경로가 BGP 테이블에 하나라도 있어야 나갑니다.
재분배를 쓰면 route-map 이나 ACL 이 막지 않는지, 이웃에 걸린 필터가 있는지 봅니다.
iBGP 로 배운 경로는 기본적으로 다른 iBGP 이웃에게 다시 광고하지 않습니다. 풀 메시나 Route Reflector 가 필요합니다.
확인: show ip bgp neighbors <IP> advertised-routes.

## bgp-loadshare | BGP 회선 두 개로 부하 나누기 | multihoming 이중화 회선 분산 med prepend 인터넷 통신사 두 개 같이 쓰기 이중 | 22166-bgp-trouble-main:3
나가는 방향은 우리 라우터가 정하므로 local-preference 나 weight 로 고릅니다. 들어오는 방향은 상대가 정하므로 AS-path prepend, MED, community 로 유도합니다.
같은 라우터끼리 회선이 여러 개면 루프백끼리 BGP 를 맺어 나눌 수 있습니다.
MED 는 같은 이웃 AS 에서 온 경로끼리 비교하는 것이 기본이라 통신사가 다르면 효과가 없습니다.

## stp-loop | L2 루프, 브로드캐스트 스톰 | 루프 루핑 storm mac flapping stp cpu 브로드캐스트 폭주 찾기 | 221191-troubleshoot-layer-2-loops:4-23
증상: 여러 구간이 함께 느려지거나 끊기고, 링크 사용률과 CPU 가 치솟고, MAC flapping 이나 HSRP 중복 주소 로그가 쏟아집니다.
찾는 순서: 1) show interfaces | include is up|input rate 로 들어오는 트래픽이 비정상으로 많은 포트를 찾음 2) show cdp neighbors <포트> 로 그 끝의 스위치를 확인 3) show spanning-tree 로 막혀야 할 포트가 막혔는지 확인 4) 그 스위치로 옮겨 가며 반복. 나가는 트래픽이 많은 포트는 피해 쪽이라 따라가지 않습니다.
끊기: 코어나 분배 스위치에서 의심 포트를 하나씩 shutdown 하고 매번 트래픽이 정상으로 돌아왔는지 봅니다. 한꺼번에 내리면 원인 포트를 알 수 없습니다.
재부팅하기 전에 로그와 출력을 먼저 저장합니다.

## stp-cause | STP 를 쓰는데도 루프가 생기는 이유 | 단방향 udld bpdu 못받음 원인 예방 loopguard | 28943-170:3-14
STP 는 BPDU 를 계속 받아야 포트를 막아 둡니다. BPDU 를 못 받으면 막혀 있던 포트가 열려 루프가 됩니다.
흔한 원인: 광케이블이나 모듈 불량으로 한쪽 방향만 통하는 링크, CPU 과부하로 BPDU 를 처리하지 못함, STP 를 모르는 허브나 소형 스위치를 양쪽에 꽂음, EtherChannel 설정 불일치.
확인: show spanning-tree interface <포트> detail 을 두 번 실행해 BPDU received 가 늘어나는지 봅니다. 모든 스위치가 같은 루트를 가리키는지도 확인합니다.
예방: 스위치 사이에 UDLD 와 Loop Guard, 단말 포트에 PortFast 와 BPDU Guard, 접속 스위치로 내려가는 포트에 Root Guard, 트렁크에는 필요한 VLAN 만 허용.

## stp-guards | Root Guard, Loop Guard, BPDU Guard, PortFast 차이 | rootguard loopguard bpduguard portfast 어디에 거나 비교 | 221191-troubleshoot-layer-2-loops:24
PortFast: 단말 포트가 기다리지 않고 바로 통신하게 하고 토폴로지 변경 알림도 줄입니다. BPDU Guard 와 함께 씁니다.
BPDU Guard: BPDU 를 받으면 포트를 err-disabled 로 내립니다. 스위치가 붙으면 안 되는 단말 포트에 씁니다.
Root Guard: 더 좋은 BPDU 가 와도 루트 포트가 되지 못하게 root-inconsistent 로 막습니다. 접속 스위치 쪽으로 내려가는 포트에 씁니다.
Loop Guard: BPDU 가 끊긴 루트 포트나 대체 포트가 열리지 않게 loop-inconsistent 로 막습니다. 스위치 사이 링크에 씁니다.

## stp-tc | 토폴로지 변경(TC)이 계속 생겨 플러딩이 늘어남 | topology change tcn 플러딩 느림 mac 테이블 비움 | 28943-170:14-16
포트가 열리거나 닫힐 때마다 스위치들이 MAC 테이블을 비우고 다시 배웁니다. 자주 반복되면 그동안 프레임이 모든 포트로 퍼져 느려집니다.
확인: show spanning-tree vlan <번호> detail 에서 변경 횟수, 마지막 변경 시각, 알려 온 포트를 봅니다. 그 포트의 스위치로 옮겨 가며 반복하면 원인 포트에 닿습니다.
원인은 보통 오르내리는 링크이거나 PortFast 가 없는 단말 포트입니다. 단말 포트에 PortFast 를 넣거나 불량 링크를 고칩니다.

## stp-cost | 스위치마다 STP 경로 비용 계산 방식이 다름 | pathcost long short 비용 방식 혼용 | 221191-troubleshoot-layer-2-loops:24
비용 계산에는 short(16비트)와 long(32비트)이 있습니다. 섞이면 예상과 다른 포트가 막히거나 변화에 제대로 반응하지 못할 수 있습니다.
Catalyst 9000 은 IOS XE 17.6 부터 long 이 기본이고 예전 모델은 대부분 short 입니다.
확인: show spanning-tree summary. 변경: spanning-tree pathcost method long. 다시 계산되면서 잠깐 끊길 수 있으므로 작업 시간에 모든 스위치를 같게 맞춥니다.

## ipsec-p1 | IPsec VPN 터널이 안 붙음, 1단계(IKE) 실패 | ike phase1 isakmp mm_no_state 터널 vpn 안붙음 연결안됨 사이트간 site-to-site l2l asa ikev2 협상 1단계 안 올라와 뭘 맞춰야 | 81824-common-ipsec-trouble:7-29
순서: 1) 상대 공인 IP 까지 통신되고 UDP 500, 4500, ESP 가 막히지 않았는지 2) 암호화 대상 트래픽을 실제로 흘려 협상을 시작시켰는지 3) 1단계 상태 4) 2단계 상태.
1단계 확인: 라우터는 show crypto isakmp sa(정상 QM_IDLE), show crypto ikev2 sa(정상 READY). ASA 는 show crypto ikev1 sa(정상 MM_ACTIVE), show crypto ikev2 sa.
1단계에서 맞아야 하는 값: IKE 버전, 암호화, 해시, DH 그룹, 인증 방식, Pre-shared Key, 상대 주소. ASA 는 바깥 인터페이스에 IKE 가 켜져 있고 tunnel-group 이름이 상대 IP 와 같아야 합니다.
1단계가 정상이면 show crypto ipsec sa 로 2단계를 봅니다.

## ipsec-mmwait | ASA 에서 MM_WAIT_MSG 상태로 멈춤 | mm_wait_msg2 mm_wait_msg6 ikev1 상태 의미 멈춤 | 81824-common-ipsec-trouble:7-18
IKEv1 메인 모드는 메시지 여섯 개를 주고받고, 숫자는 기다리고 있는 메시지를 뜻합니다.
MM_WAIT_MSG2: 상대에게서 답이 없음. 상대 주소, UDP 500 차단, 상대의 IKE 활성화를 봅니다.
MM_WAIT_MSG3, 4: 1단계 정책(암호화, 해시, DH 그룹)이나 중간 장비 차단을 봅니다.
MM_WAIT_MSG5, 6: Pre-shared Key 불일치가 가장 흔합니다. NAT 뒤라면 UDP 4500 도 확인합니다.
ASA 는 입력한 키를 가려서 보여 주므로 의심되면 양쪽에 다시 입력합니다.

## ipsec-p2 | IPsec 1단계는 되는데 통신이 안 됨 | phase2 encaps decaps transform proxy 터널 한쪽 방향 | 81824-common-ipsec-trouble:25-33
show crypto ipsec sa 의 카운터를 봅니다.
encaps 가 0: 우리 쪽에서 터널로 들어가지 않음. 암호화 대상 ACL, 그 대역으로 가는 경로, NAT 제외를 확인합니다.
encaps 만 늘고 decaps 가 0: 상대가 답을 안 보내거나 ESP(NAT 환경은 UDP 4500)가 중간에서 막힘. 상대 쪽 경로와 ACL 을 봅니다.
양쪽이 같아야 하는 값: transform-set, PFS 그룹. 암호화 대상 ACL 은 서로 출발지와 목적지가 거울상이어야 합니다.
시험 ping 은 암호화 대상 대역에서 보내야 합니다. 바깥 인터페이스에서 보낸 ping 은 터널을 타지 않습니다.

## ipsec-nat | VPN 트래픽이 NAT 되어 터널을 타지 않음 | nat 제외 exempt identity 예외 vpn 터널 | 81824-common-ipsec-trouble:25-29
터널로 갈 트래픽이 먼저 NAT 되면 주소가 바뀌어 암호화 대상 ACL 에 맞지 않습니다. 그래서 NAT 제외가 필요합니다.
라우터: NAT 에 쓰는 ACL 이나 route-map 에서 우리 대역 → 상대 대역을 먼저 deny 합니다.
ASA 8.3 이후: nat (inside,outside) source static 우리대역 우리대역 destination static 상대대역 상대대역 처럼 원래 주소를 그대로 두는 Twice NAT 을 다른 NAT 규칙보다 위에 둡니다.
NAT 제외 대역은 암호화 대상 ACL 과 같아야 합니다.

## ipsec-drop | VPN 이 잘 되다가 가끔 끊김 | 간헐 끊김 lifetime dpd keepalive idle timeout 재협상 vpn 끊겨 가끔 하루에 한 번 주기적 | 81824-common-ipsec-trouble:13-25
쓰지 않을 때만 끊기면 유휴 시간 제한입니다. ASA 는 group-policy 의 vpn-idle-timeout 기본값이 30분입니다.
일정한 시간마다 끊기면 재협상 문제입니다. 양쪽의 SA 수명과 PFS 설정을 맞춥니다. IKE 1단계 수명은 흔히 86400초(24시간)입니다.
불규칙하게 끊기면 DPD(keepalive) 설정이 양쪽에 있는지, 회선 손실과 이중화 전환 기록이 있는지 봅니다.
clear crypto 계열 명령은 대상을 지정하지 않으면 장비의 모든 터널을 끊을 수 있으니 상대를 지정해서 씁니다.

## ipsec-natt | NAT 뒤에 있는 장비와 IPsec VPN | nat-t nat traversal 4500 공유기 esp 차단 | 81824-common-ipsec-trouble:5-6
ESP 에는 포트 번호가 없어 PAT 장비를 지나가기 어렵습니다. NAT-T 는 ESP 를 UDP 4500 에 담아 이 문제를 풉니다.
중간 방화벽에는 UDP 500, UDP 4500 을 열고, NAT 이 없는 경로라면 ESP(프로토콜 50)도 엽니다.
연결은 되는데 내부망에 접근하지 못하면 NAT-T 가 꺼져 있는지 봅니다. ASA 확인: show run all crypto isakmp 의 nat-traversal.

## ipsec-map | ASA 와 라우터의 crypto map 순서 오류 | crypto map sequence dynamic 순서 정적 동적 | 81824-common-ipsec-trouble:33-34
crypto map 은 번호가 작은 것부터 비교합니다. 상대 주소를 모르는 동적(dynamic) 항목은 모든 정적 항목보다 큰 번호여야 합니다. 앞에 있으면 고정 상대가 엉뚱한 항목에 걸려 협상이 실패합니다.
로그에 QM FSM error 나 unable to find policy 가 보이면 순서와 암호화 대상 ACL 을 확인합니다.
crypto map 을 인터페이스에서 떼면 그 인터페이스의 모든 터널이 끊깁니다.

## ipsec-sysopt | ASA 에서 VPN 트래픽에 인터페이스 ACL 적용 | sysopt connection permit-vpn acl 우회 vpn-filter | 81824-common-ipsec-trouble:22
sysopt connection permit-vpn 이 켜져 있으면(기본값) 터널에서 풀린 트래픽은 인터페이스 ACL 을 거치지 않습니다. 확인: show run all sysopt.
끄면 바깥 인터페이스 ACL 에 터널 안쪽 트래픽을 직접 허용해야 합니다.
켜 둔 채 특정 트래픽만 막으려면 group-policy 의 vpn-filter 를 씁니다.

## ikev2-flow | IKEv2 협상 순서와 디버그 보는 법 | ike_sa_init ike_auth child sa debug ikev2 메시지 | 115934-technote-ikev2-00:1-31
IKE_SA_INIT 두 개로 암호화 방식과 DH 키를 정하고, IKE_AUTH 두 개로 서로 인증하면서 첫 번째 IPsec SA(Child SA)까지 만듭니다. 이후 추가 SA 나 키 갱신은 CREATE_CHILD_SA 로 합니다.
IKE_SA_INIT 에서 멈추면 상대까지의 통신, UDP 500, 암호화 제안을 봅니다. IKE_AUTH 에서 실패하면 키, 상대 ID, 프로파일, 암호화 대상(traffic selector)을 봅니다.
디버그(IOS): debug crypto ikev2, debug crypto ikev2 internal. ASA: debug crypto ikev2 protocol 127, debug crypto ikev2 platform 127. 운영 장비에서는 상대를 조건으로 걸어 짧게만 씁니다.

## fw-nat-order | ASA NAT 규칙이 적용되는 순서 | nat 순서 section twice object auto manual 우선순위 | asa-922-firewall-config:152-153
NAT 표는 세 구역으로 나뉘고 위에서부터 먼저 맞는 규칙 하나만 적용됩니다.
1구역: Twice NAT(직접 쓴 순서대로). 2구역: Network Object NAT(자동 정렬, 정적이 동적보다 먼저). 3구역: after-auto 를 붙인 Twice NAT.
VPN 용 NAT 제외는 1구역 위쪽에, 인터넷용 PAT 는 2구역이나 3구역에 두는 것이 안전합니다.
확인: show nat detail 의 translate_hits 로 어느 규칙에 걸렸는지 보고, packet-tracer 로 한 번 더 확인합니다.

## fw-acl-real | ASA 에서 서버 공개 시 ACL 에 쓰는 주소 | 실제 주소 사설 공인 mapped real access-list nat | asa-922-firewall-config:70-76
ASA 8.3 이후에는 NAT 을 쓰더라도 인터페이스 ACL 에 바뀌기 전의 실제(사설) 주소를 적습니다. 공인 주소로 쓰면 맞지 않아 차단됩니다.
예: 내부 서버 10.1.1.5 를 공인 IP 로 공개했다면 바깥 인터페이스 ACL 의 목적지는 10.1.1.5 입니다.

## fw-xlate | ASA NAT 설정을 바꿨는데 예전대로 동작 | clear xlate 변환 남음 적용안됨 | asa-922-firewall-config:157
이미 만들어진 변환과 연결은 시간이 지나 사라질 때까지 예전 규칙을 씁니다.
바로 적용하려면 clear xlate 나 clear conn 을 쓰는데, 해당 연결이 끊깁니다. 전체를 지우지 말고 주소를 지정해 필요한 것만 지웁니다.

## fw-seclevel | ASA 보안 레벨과 기본 통신 허용 | security-level inside outside 100 0 기본 허용 same-security | asa-922-firewall-config:75
0부터 100까지의 숫자이고 클수록 믿는 구역입니다. ACL 이 없으면 높은 쪽에서 낮은 쪽으로는 허용, 낮은 쪽에서 높은 쪽으로는 차단입니다. 인터페이스에 ACL 을 걸면 그 방향은 ACL 로 판단합니다.
레벨이 같은 인터페이스끼리는 same-security-traffic permit inter-interface, 들어온 인터페이스로 다시 나가는 VPN 우회(hairpin)는 same-security-traffic permit intra-interface 가 필요합니다.
이름을 inside 로 주면 100, 나머지는 0이 기본값입니다.

## fw-globalacl | ASA 인터페이스 ACL 과 전역 ACL 순서 | global access rule access-group 순서 전체 | asa-922-firewall-config:74
인터페이스에 건 ACL 을 먼저 보고, 맞는 것이 없으면 전역(global) ACL 을 봅니다. 마지막에 남은 트래픽은 암묵적으로 차단됩니다.
전역 ACL 은 모든 인터페이스의 들어오는 방향에만 적용됩니다.

## fw-packettracer | ASA 에서 통신이 어디서 막히는지 찾기 | packet-tracer capture asp-drop 차단 원인 드롭 | asa-922-general-config:1450-1469
가상 패킷 시험: packet-tracer input outside tcp <출발IP> <포트> <목적IP> <포트>. 경로, ACL, NAT, 검사 단계별로 통과와 차단을 보여 줍니다.
실제 패킷: capture CAP interface outside match tcp host <출발IP> host <목적IP> 를 걸고 show capture CAP 으로 봅니다. 끝나면 no capture CAP 으로 지웁니다.
버려진 패킷의 이유: show asp drop, 자세히는 capture ASP type asp-drop all.
packet-tracer 는 통과하는데 실제로 안 되면 되돌아오는 경로(비대칭)를 의심합니다.
