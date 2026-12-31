# 공식 문서에서 확인한 Nexus 9000 NX-OS 10.6. 문장은 모두 직접 쓴 것이고, 근거로 문서 이름과 쪽만 적음

## on-l2default | Nexus 스위칭 기본값 | 넥서스 기본값 vlan stp vtp mst port type 처음 설정값 default rapid-pvst bridge assurance | cisco-nexus-9000-series-nx-os-layer-2-switching-configuration-guide-106x:130-161
| 항목 | 처음 값 |
| STP 방식 | Rapid PVST+, 모든 VLAN 에서 켜짐 |
| STP 우선순위 | 32768 + VLAN 번호(1번이면 32769) |
| STP 신호 | 2초 |
| MST 이름, 개정 번호 | 빈칸, 0 |
| MST 묶음 수 | 65 |
| 포트 종류 | Normal |
| Bridge Assurance | 켜짐. network 종류 포트에서만 |
| BPDU Guard, Loop Guard, Root Guard | 꺼짐 |
| VTP | 꺼짐. 켜도 Transparent 만 |
| PVLAN | 꺼짐 |
- 서버 포트는 `spanning-tree port type edge`, 스위치끼리는 필요할 때만 `network` 로 합니다.
- network 로 한 포트의 상대가 Bridge Assurance 를 모르면 포트가 막힙니다.

## on-routedefault | Nexus 라우팅 기본값 | 넥서스 ospf eigrp bgp isis rip 기본값 hello dead ad reference bandwidth 40g 처음 값 | cisco-nexus-9000-series-nx-os-unicast-routing-configuration-guide:154-259
| 프로토콜 | 신호 | 끊는 시간 | 같은 비용 경로 | 거리 값 |
| OSPF | 10초 | 40초 | 8 | 110 |
| EIGRP | 5초 | 15초 | 8 | 90(안), 170(밖) |
| IS-IS | 10초 | 신호의 3배 | 8 | 115 |
| BGP | 60초 | 180초 | 1 | 20(밖), 200(안) |
| RIP | 30초 | 180초 | 16 | 120 |
꼭 알 것
- OSPF 의 기준 속도가 40Gbps 입니다. Catalyst 는 100Mbps 라서 그대로 섞으면 경로가 엉뚱하게 골라집니다. 모두 같은 값으로 맞춥니다.
- 모두 `feature` 로 켜야 명령이 보입니다.
router ospf 1 :: OSPF
 auto-cost reference-bandwidth 100 Gbps :: 기준 속도를 맞춤. 버전에 따라 앞의 auto-cost 를 씀

## on-gwdefault | Nexus HSRP, VRRP 기본값 | 넥서스 hsrp vrrp 기본값 version 1 preempt 꺼짐 priority 100 authentication cisco | cisco-nexus-9000-series-nx-os-unicast-routing-configuration-guide:655
| 항목 | HSRP | VRRP |
| 기능 | 꺼짐 | 꺼짐 |
| 우선순위 | 100 | 100 |
| 되찾기(preempt) | 꺼짐 | 켜짐 |
| 버전 | 1 | 2(v3 는 따로 켬) |
| 신호 | 3초 | 1초 |
- HSRP 는 preempt 를 넣지 않으면 원래 주인이 돌아와도 역할을 되찾지 않습니다.
- IPv6 HSRP 는 버전 2 여야 합니다.
- vPC 에서는 두 대가 모두 통신을 넘기므로, 우선순위는 누가 ARP 에 답하는지만 정합니다.

## on-vpcdefault | Nexus vPC 와 포트 채널 기본값 | 넥서스 vpc 기본값 keepalive 1초 5초 3200 system priority 32667 port-channel lacp 기본 load balance hold-timeout | cisco-nexus-9000-series-nx-os-interfaces-configuration-guide-release-106x:242-329
| 항목 | 처음 값 |
| vPC keepalive 간격 | 1초 |
| keepalive 를 끊는 시간 | 5초(3~20초) |
| 기다리는 시간(hold-timeout) | 3초(3~10초) |
| keepalive 포트 | UDP 3200 |
| vPC 시스템 우선순위 | 32667 |
| 채널 방식 | on(LACP 아님) |
| LACP 우선순위 | 32768 |
| 최소 링크 수 | 1 |
| 나누는 기준 | L2 는 MAC, L3 는 IP |
- 포트 채널은 `mode active` 를 꼭 적습니다. 안 적으면 LACP 없이 묶여 잘못 꽂아도 모릅니다.
- L2 도 IP 와 포트로 나누면 고르게 갑니다.
port-channel load-balance src-dst ip-l4port :: IP 와 포트로 나눔

## on-timerdefault | Nexus ARP, BFD, IGMP 기본값 | 넥서스 arp timeout 1500 bfd 50ms igmp query 125초 기본값 snooping msdp 터널 | cisco-nexus-9000-series-nx-os-unicast-routing-configuration-guide:69
| 항목 | 처음 값 |
| ARP 보관 | 1500초 |
| Proxy ARP | 꺼짐 |
| MAC 표 보관 | 1800초 |
| BFD 간격, 놓침 | 50밀리초, 3번 |
| IGMP 버전 | 2 |
| IGMP 물음 간격 | 125초 |
| IGMP 모임 유지 | 260초 |
| IGMP 스누핑 | 켜짐. querier 는 꺼짐 |
| 터널 | 꺼짐 |
- ARP(1500초)를 MAC 표(1800초)보다 짧게 둔 까닭은, MAC 이 지워져 모르는 통신이 사방으로 퍼지는 것을 막으려는 것입니다. Catalyst 는 ARP 4시간, MAC 5분이라 반대입니다.
- 멀티캐스트 라우터가 없는 VLAN 이면 스누핑 querier 를 켜야 IPTV 가 계속 나옵니다.

## on-linktrack | Nexus 링크 상태 추적 | 넥서스 link-state tracking 업링크 죽으면 서버 포트 내리기 link state group 60초 | cisco-nexus-9000-series-nx-os-layer-2-switching-configuration-guide-106x:224-226
업링크가 모두 끊기면 서버 포트도 함께 꺼서, 서버가 다른 스위치로 넘어가게 합니다.
link state group UP-DOWN :: 묶음을 만들고 추적을 켬
 downlink bringup delay 60 :: 업링크가 살아난 뒤 60초 기다렸다가 서버 포트를 켬
interface ethernet 1/49 :: 업링크
 link state group UP-DOWN type uplink :: 위쪽
interface ethernet 1/1 :: 서버 포트
 link state group UP-DOWN type downlink :: 아래쪽
show link state group all :: 묶음과 포트 상태
- 묶음은 64개까지, 기다리는 시간은 1~600초입니다. 처음 값은 60초입니다.
- vPC 로 붙은 서버에는 보통 필요 없습니다. 카드 하나씩 따로 붙은 서버에 씁니다.

## on-flexlink | Nexus Flex Link | 넥서스 flexlink 백업 링크 stp 없이 이중화 switchport backup interface 35초 | cisco-nexus-9000-series-nx-os-layer-2-switching-configuration-guide-106x:46
STP 없이 업링크 둘을 주와 예비로 둡니다. 주가 죽으면 예비가 바로 켜집니다.
feature flexlink :: 기능을 켬
interface ethernet 1/49 :: 주 업링크
 switchport backup interface ethernet 1/50 :: 예비를 정함
show interface switchport backup :: 누가 일하는지
- 되찾기는 처음에 꺼져 있습니다. 켜면 35초 기다렸다 돌아갑니다.
- 이 포트에서는 STP 가 꺼집니다. 다른 쪽에서 루프가 안 생기게 살핍니다.

## on-switchmode | Nexus 컷스루와 스토어 앤 포워드 | cut-through store-and-forward 컷스루 넥서스 전송 방식 crc 전파 지연 switching-mode | cisco-nexus-9000-series-nx-os-layer-2-switching-configuration-guide-106x:110
Nexus 는 처음에 컷스루입니다. 패킷을 다 받기 전에 앞부분만 보고 내보내 빠릅니다.
- 대신 깨진 패킷도 그대로 넘깁니다. 그래서 CRC 가 여러 스위치에서 함께 보입니다. 처음 난 곳은 상대 포트가 깨끗한 구간에서 찾습니다.
- 느린 포트에서 빠른 포트로 갈 때는 저절로 다 받고 보냅니다.
switching-mode store-forward :: 다 받아 검사한 뒤 보내게 바꿈
show switching-mode :: 지금 방식

## on-l3template | Nexus 표 크기 바꾸기(라우팅 템플릿) | 넥서스 system routing template tcam 경로 수 한도 l3-heavy l2-heavy max mac host route 부족 | cisco-nexus-9000-series-nx-os-unicast-routing-configuration-guide:743
장비의 표는 크기가 정해져 있어, 경로가 많은지 MAC 이 많은지에 따라 나눠 쓰는 비율을 바꿉니다.
show system routing mode :: 지금 비율
show hardware capacity forwarding :: 얼마나 찼는지
system routing template-l3-heavy :: 경로를 더 많이. 다시 켜야 적용
- 인터넷 전체 경로(약 100만)를 받으려면 모델이 되는지부터 봅니다. 리프용 모델은 대개 안 됩니다. 기본 경로만 받는 것이 보통입니다.
- vPC 두 대는 같은 비율로 맞춥니다.

## on-qoslossless | Nexus 무손실 이더넷(PFC, ECN) | 넥서스 pfc priority flow control ecn wred roce rdma 무손실 스토리지 nvme lossless mtu 9216 | cisco-nexus-9000-series-nx-os-quality-of-service-configuration-guide-106x:182-197
스토리지(RoCE, FCoE)나 AI 서버는 패킷이 하나만 사라져도 크게 느려집니다. PFC 가 그 통신만 잠깐 멈추게 하고, ECN 이 붐비기 전에 천천히 보내라고 알립니다.
설정할 것
1) 서버가 단 표시(CoS 3 이나 DSCP 26)를 골라 no-drop 묶음에 넣음(network-qos).
2) 그 줄(queue)에 ECN 을 켬.
3) 서버와 스위치 사이 모든 포트에서 PFC 를 켬.
interface ethernet 1/1 :: 서버 포트
 priority-flow-control mode on :: 켬. 처음 값은 auto
show interface priority-flow-control :: 멈춤 신호를 주고받은 수
show queuing interface ethernet 1/1 :: 줄마다 버린 수
조심할 것
- 한 곳이라도 빠지면 무손실이 아닙니다. 서버 카드, 모든 스위치가 같아야 합니다.
- PFC 가 계속 늘면 멈춤이 뒤로 번져 다른 서버까지 느려집니다. 감시(watchdog)를 켭니다.
- 무손실 묶음의 MTU 는 1500~9216 이고 처음 값은 9216 입니다.

## on-llfc | Nexus 링크 흐름 제어(LLFC) | 넥서스 flowcontrol pause 802.3x llfc 멈춤 신호 pfc 차이 | cisco-nexus-9000-series-nx-os-quality-of-service-configuration-guide-106x:177
PAUSE 는 포트의 통신 전체를 멈추고, PFC 는 우선순위 하나만 멈춥니다. 같은 포트에 함께 쓰지 않습니다.
interface ethernet 1/1 :: 포트
 flowcontrol receive on :: 상대의 멈춤 신호를 받아들임
 flowcontrol send on :: 우리도 보냄
show interface flowcontrol :: 주고받은 수
- iSCSI 만 쓰는 전용 스위치면 PAUSE 로 충분합니다. 여러 통신이 섞이면 PFC 를 씁니다.

## on-microburst | Nexus 순간 폭주 보기 | 마이크로버스트 microburst 드롭 있는데 사용률 낮음 버퍼 순간 폭주 넥서스 burst | cisco-nexus-9000-series-nx-os-quality-of-service-configuration-guide-106x:218-219
평균 사용률은 20% 인데 버림이 생기면, 아주 짧은 순간에 몰리는 것입니다. 5분 그래프로는 안 보입니다.
show queuing burst-detect detail :: 언제, 어느 포트, 얼마나
show hardware internal buffer info pkt-stats :: 버퍼가 찼는지
- 기록은 처음에 1000개까지 남기고 200~2000개로 바꿀 수 있습니다.
- 모든 모델이 되지는 않습니다. 새 모델은 텔레메트리로 봅니다.
줄이는 법
- 여러 서버가 한 서버로 동시에 보내는 일이 원인이면 그 서버의 회선을 늘립니다.
- 포트 채널이 한쪽으로 쏠리는지 봅니다.
- 급한 통신을 다른 줄로 나눕니다.

## on-issu | Nexus 무중단 업그레이드가 되는지 확인 | 넥서스 issu non-disruptive disruptive 확인 show install all impact epld 업그레이드 끊기는지 | cisco-nexus-9000-series-nx-os-software-upgrade-and-downgrade-guide-106x:12
올리기 전에 끊기는지 미리 물어볼 수 있습니다.
show install all impact nxos bootflash:nxos64-cs.10.6.2.F.bin non-disruptive :: 끊김 없이 되는지. Impact 줄을 봄
show incompatibility-all nxos bootflash:nxos64-cs.10.6.2.F.bin :: 새 버전에서 안 되는 설정
install all nxos bootflash:nxos64-cs.10.6.2.F.bin non-disruptive :: 끊김 없이 올림
확인할 것
- 옆 스위치가 이 장비를 STP 루트로 보고 있으면 안 될 수 있습니다.
- LACP 를 1초 간격(fast)으로 쓰면 안 됩니다.
- BFD 처럼 짧은 시간값은 끊깁니다.
- EPLD(보조 펌웨어)를 올리면 반드시 다시 켜집니다. 따로 잡습니다.
- vPC 한 쌍이면 무중단을 고집하지 말고 한 대씩 올리는 편이 깔끔합니다.

## on-dci | 데이터센터 두 곳의 VXLAN 잇기 | vxlan multi-site border gateway bgw 데이터센터 두곳 evpn dci 연결 넥서스 anycast bgw | cisco-nexus-9000-series-nx-os-vxlan-configuration-guide-release-106x:833
두 곳을 하나의 큰 VXLAN 으로 늘이지 않고, 곳마다 따로 두고 경계 장비(BGW)끼리만 잇습니다. 한쪽 사고가 다른 쪽으로 안 번집니다.
- 경계 장비는 곳마다 두 대 이상. 대표 IP 를 함께 쓰는 방식(Anycast)이 보통입니다.
- 안쪽 터널은 경계에서 끝나고, 바깥쪽 터널을 새로 만듭니다.
- 두 곳에 같은 VNI 와 같은 게이트웨이 IP, MAC 을 둡니다.
- 방송이 넘어가는 양을 경계에서 제한합니다.
- 사이 회선의 MTU 는 1550 이상이어야 합니다.

## on-duphost | VXLAN 에서 IP, MAC 이 자꾸 옮겨감 | evpn duplicate host detection mac move 중복 ip 5번 180초 이동 감지 freeze 넥서스 vxlan | cisco-nexus-9000-series-nx-os-vxlan-configuration-guide-release-106x:180
같은 IP 나 MAC 이 두 리프에서 번갈아 보이면 IP 중복이나 루프로 보고 더 옮기지 않게 멈춥니다.
| 항목 | 처음 값 |
| 옮긴 횟수 | 5번 |
| 세는 시간 | 180초 |
show l2route evpn mac all | include Dup :: 멈춘 MAC
show fabric forwarding internal event-history events | include moves :: 옮긴 기록
할 일
- 서버 IP 중복, 서버의 카드 묶음 방식(두 카드로 번갈아 보냄), 잘못 이은 케이블을 봅니다.
- 고친 뒤 그 MAC 을 지우면 다시 배웁니다.

## on-esi | EVPN 멀티호밍(ESI) 과 vPC | evpn multihoming esi vpc 대신 peer-link 없이 이더넷 세그먼트 넥서스 all-active | cisco-nexus-9000-series-nx-os-vxlan-configuration-guide-release-106x:853
서버를 리프 두 대에 묶어 붙일 때, vPC 처럼 두 리프를 짝짓지 않고 EVPN 경로로 서로를 알게 하는 방식입니다.
| 비교 | vPC | ESI 멀티호밍 |
| 리프끼리 연결 | peer-link 필요 | 필요 없음 |
| 붙일 수 있는 리프 | 2대 | 표준은 그보다 많이. 장비마다 다름 |
| 표준 | 시스코 방식 | RFC 7432 |
| 성숙함 | 오래 씀 | 모델과 버전을 가림 |
- 같은 서버가 붙은 포트 채널에 두 리프가 같은 ESI 번호를 적습니다.
- 넥서스만 쓰면 vPC 가 무난하고, 여러 회사 장비를 섞으면 ESI 를 봅니다.

## on-l4l7 | VXLAN 에 방화벽 넣기 | vxlan 방화벽 연결 firewall default gateway epbr service redirect 넥서스 l4-l7 pbr 서비스 | cisco-nexus-9000-series-nx-os-vxlan-configuration-guide-release-106x:643
VXLAN 망에 방화벽을 넣는 방법은 셋입니다.
| 방법 | 어떻게 | 알맞은 때 |
| 방화벽이 게이트웨이 | 서버의 게이트웨이를 방화벽에. 리프는 L2 만 | 서버끼리도 모두 검사 |
| 방화벽이 VRF 사이에 | VRF 마다 기본 경로를 방화벽으로 | 구역 사이만 검사 |
| 골라서 보내기(ePBR) | 필요한 통신만 방화벽으로 돌림 | 성능을 아낄 때 |
- 방화벽이 액티브/스탠바이면 붙은 리프에서만 경로를 알리게 하고, 넘어갈 때 알림이 바뀌는지 확인합니다.
- 돌려보내기는 오가는 방향이 같은 방화벽을 지나야 합니다.

## on-pbr | Nexus PBR 주의할 점 | 넥서스 pbr feature pbr next-hop track default next-hop 안먹음 route-map deny | cisco-nexus-9000-series-nx-os-unicast-routing-configuration-guide:611
feature pbr :: 기능을 켬
route-map TO-FW permit 10 :: 규칙
 match ip address SRV :: 이 목록에 맞으면
 set ip next-hop 10.1.99.1 :: 이쪽으로
interface vlan 10 :: 들어오는 쪽
 ip policy route-map TO-FW :: 검
show route-map TO-FW pbr-statistics :: 맞은 수. 먼저 route-map TO-FW pbr-statistics 로 세기를 켬
- `set ip default next-hop` 은 일부 모델(GX, GX2, FX3)에서만 됩니다.
- 접근 목록의 deny 는 "돌리지 않음" 이라는 뜻입니다.
- `no feature pbr` 를 치면 모든 포트에서 규칙이 빠집니다.
- PBR 자리가 하드웨어 표(TCAM)에 없으면 오류가 납니다.

## on-pim | Nexus PIM 과 RP | 넥서스 pim rp anycast-rp ssm 232 멀티캐스트 라우팅 설정 hello 30 기본값 auto-rp bsr | cisco-nexus-9000-series-nx-os-multicast-routing-configuration-guide-106x:61-114
feature pim :: 기능을 켬
ip pim rp-address 10.255.0.100 group-list 239.0.0.0/8 :: 모이는 곳(RP)
ip pim anycast-rp 10.255.0.100 10.255.0.1 :: 같은 RP IP 를 두 대가 함께. 첫째 장비
ip pim anycast-rp 10.255.0.100 10.255.0.2 :: 둘째 장비
interface vlan 10 :: 받는 쪽과 보내는 쪽, 사이 모든 L3 포트
 ip pim sparse-mode :: 켬
show ip pim neighbor :: 이웃
show ip mroute :: 누가 받고 어디로 나가는지
show ip pim rp :: RP 를 아는지
- NX-OS 는 여러 장비가 RP 를 나눠 맡을 때 MSDP 없이 anycast-rp 명령으로 됩니다.
- SSM 범위는 232.0.0.0/8 입니다.
- hello 를 처음 값 30초보다 짧게 하면 이중화 전환 때 끊길 수 있습니다. 빨리 알아채려면 BFD 를 씁니다.

## on-power | Nexus 전원 방식 | 넥서스 power redundancy-mode combined ps-redundant grid 전원 이중화 방식 계산 | cisco-nexus-9000-series-nx-os-high-availability-and-redundancy-guide-106x:39
| 방식 | 뜻 |
| combined | 모두 합쳐 씀. 하나 죽으면 모자랄 수 있음 |
| ps-redundant | 전원 하나가 죽어도 됨(N+1) |
| insrc-redundant | 전기 한 줄(A 나 B)이 모두 죽어도 됨. 데이터센터는 이것 |
show environment power :: 방식, 들어오는 전기, 쓰는 전기
power redundancy-mode insrc-redundant :: 바꿈
- 전원 케이블은 A, B 전원에 나눠 꽂아야 효과가 있습니다.

## on-mtu | Nexus MTU 가 들어가는 곳 | 넥서스 jumbo mtu 9216 network-qos system jumbomtu l2 포트 l3 포트 mtu 설정 안먹힘 점보 | cisco-nexus-9000-series-nx-os-interfaces-configuration-guide-release-106x:56-65
모델에 따라 넣는 곳이 다릅니다.
interface ethernet 1/1 :: L2, L3 포트 모두 되는 모델(9000 대부분)
 mtu 9216 :: 포트에 바로
interface vlan 10 :: SVI 는 따로
 mtu 9216 :: 라우팅되는 통신용
show interface ethernet 1/1 | include MTU :: 확인
show queuing interface ethernet 1/1 | include MTU :: 줄의 크기
- 옛 모델(3000, 5000)은 포트가 아니라 network-qos 정책으로 전체를 바꿉니다.
- L2 포트의 MTU 는 1500 이나 `system jumbomtu` 값(처음 9216) 가운데 하나만 됩니다.
- vPC 는 peer-link 까지 같아야 합니다.

## on-tshoot | Nexus 지원 자료 모으기 | 넥서스 tac show tech-support 자료 수집 core 파일 장애 문의 준비 terminal log-all | cisco-nexus-9000-series-nx-os-troubleshooting-guide-106x:151-155
show tech-support details > bootflash:tech.txt :: 전체 상태를 파일로
show tech-support vpc > bootflash:vpc.txt :: 문제 기능만
show cores :: 비정상 종료 파일이 있는지
show system reset-reason :: 다시 켜진 까닭
show accounting log :: 누가 어떤 명령을 쳤는지
copy bootflash:tech.txt scp://user@10.1.99.10/ vrf management :: 밖으로 옮김
- 장비를 다시 켜기 전에 먼저 모읍니다. 다시 켜면 많은 기록이 사라집니다.
- 언제부터, 무엇을 바꾼 뒤, 어떤 증상인지를 함께 적어 보냅니다.

## on-optics | Nexus 광모듈 상태와 FEC | 넥서스 transceiver details fec 25g 100g 링크 안올라옴 광 세기 dom coherent 400g | cisco-nexus-9000-series-nx-os-interfaces-configuration-guide-release-106x:57-480
show interface ethernet 1/49 transceiver details :: 받는 빛과 보내는 빛(dBm), 경고 기준
show interface ethernet 1/49 fec :: 지금 오류 고침 방식
interface ethernet 1/49 :: 포트
 fec rs-fec :: 상대와 같게. 25G, 100G 에서 중요
 no negotiate auto :: 상대가 자동 협상을 안 하면
- 25G 이상은 속도가 같아도 FEC 가 다르면 링크가 안 올라옵니다.
- 받는 빛이 경고 기준보다 약하면 커넥터를 닦고 다시 봅니다.
- 400G 코히런트(ZR)는 색(주파수)과 보내는 세기를 양쪽이 맞춰야 합니다.
