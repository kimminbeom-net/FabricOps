@ adist | AD 값(관리 거리) | 관리 거리, 관리거리, AD 값, AD값, administrative distance, 어드민 디스턴스, 라우팅 우선순위 | | q-route | b-ad read-route
= 한마디로
AD 는 같은 대역을 여러 방법으로 배웠을 때 어느 출처를 더 믿을지 정한 숫자입니다. 작을수록 이깁니다. 윈도우의 Active Directory 와는 다른 말입니다.
= Cisco 기본값
| 출처 | AD |
| 직접 연결 | 0 |
| 정적 | 1 |
| EIGRP 요약 | 5 |
| eBGP | 20 |
| EIGRP 내부 | 90 |
| OSPF | 110 |
| IS-IS | 115 |
| RIP | 120 |
| EIGRP 외부 | 170 |
| iBGP | 200 |
| 못 씀 | 255 |
= 비교 순서에서의 위치
1. 마스크가 긴 경로가 먼저입니다. AD 는 마스크 길이가 같을 때만 봅니다.
2. AD 가 작은 출처
3. 같은 출처면 메트릭
예: OSPF 의 10.1.1.0/24(AD 110)와 정적 10.0.0.0/8(AD 1)이 있으면 10.1.1.5 는 OSPF 쪽으로 갑니다.
= 쓰는 곳
- 예비 정적 경로: ip route ... 250 처럼 크게 주어 평소에는 숨깁니다.
- 프로토콜을 바꾸는 동안 새것의 AD 를 크게 두고 준비한 뒤 바꿉니다.
= 다른 제조사
Juniper 는 preference 라 부르고 값이 다릅니다: 정적 5, OSPF 내부 10, OSPF 외부 150, BGP 170. FortiGate 는 정적 10, eBGP 20, OSPF 110 입니다. 섞어 쓸 때 어느 경로가 이길지 장비마다 확인합니다.

@ routemap | route-map 과 prefix-list | route-map, 라우트맵, 루트맵, route map, prefix-list, 프리픽스 리스트, prefix list, 경로 필터 | | q-bgp | r-prefixlist bgp-filter v-prefix-acl
= 한마디로
prefix-list 는 어떤 대역인지 고르는 체이고, route-map 은 "이 조건이면 이렇게 하라"를 순서대로 적은 규칙표입니다. BGP 정책, 재분배, PBR 에 씁니다.
= prefix-list 읽는 법
| 적은 것 | 맞는 경로 |
| 10.0.0.0/8 | 정확히 10.0.0.0/8 하나 |
| 10.0.0.0/8 le 24 | 그 안의 /8~/24 |
| 10.0.0.0/8 ge 24 le 24 | 그 안의 /24 만 |
| 0.0.0.0/0 | 기본 경로만 |
| 0.0.0.0/0 le 32 | 모든 경로 |
= route-map 의 동작
1. 번호가 작은 것부터 봅니다.
2. match 조건에 맞으면 permit 은 set 을 적용하고 통과, deny 는 버립니다. 그리고 끝납니다.
3. match 가 없으면 모두 맞은 것으로 봅니다.
4. 끝까지 안 맞으면 버립니다.
한 줄에 조건을 여러 개 적으면 '또는', 줄을 나눠 적으면 '그리고'입니다.
= 예: 받은 경로 중 10.x 의 /24 만 우선하고 나머지도 받기
ip prefix-list NET10 permit 10.0.0.0/8 ge 24 le 24
route-map IN-ISP permit 10
 match ip address prefix-list NET10
 set local-preference 200
route-map IN-ISP permit 20
router bgp 65010
 neighbor 203.0.113.1 route-map IN-ISP in
마지막의 빈 permit 20 이 없으면 나머지 경로가 모두 사라집니다.
= 실수를 막는 요령
- 번호를 10씩 띄워 나중에 끼워 넣습니다.
- 이름에 방향과 상대를 넣습니다: IN-ISP-A, OUT-ISP-B
- 없는 prefix-list 를 적으면 모두 맞은 것으로 처리될 수 있습니다. 이름 오타를 확인합니다.
- 적용 뒤 clear ip bgp <이웃 IP> soft 로 반영하고 경로 수를 전후로 비교합니다.
show route-map IN-ISP :: 규칙과 맞은 횟수
show ip prefix-list NET10

@ loopback | Loopback 인터페이스 | Loopback, 루프백, 루프백 인터페이스, loopback interface | | q-intf | b-loopback
= 한마디로
Loopback 은 장비 안에 만드는 가상 인터페이스입니다. 케이블이 없어 장비가 켜져 있는 한 절대 내려가지 않습니다.
= 왜 쓰나
장비에 길이 두 개면 물리 포트 하나가 죽어도 다른 길로 갈 수 있습니다. 그런데 접속 주소를 그 포트의 IP 로 정해 두면 함께 끊깁니다. Loopback 을 주소로 쓰면 어느 길로든 닿습니다.
= 쓰는 곳
| 쓰임 | 이유 |
| 라우터 ID(OSPF, BGP) | 바뀌지 않아야 함 |
| iBGP 이웃 주소 | 한쪽 링크가 죽어도 유지 |
| 관리 접속, SNMP, 로그, TACACS+ 의 출발지 | 서버에 등록할 주소가 하나로 정해짐 |
| VXLAN VTEP, MPLS LDP | 터널의 끝점 |
= 설정
interface Loopback0
 description ROUTER-ID
 ip address 10.255.0.1 255.255.255.255
router ospf 1
 router-id 10.255.0.1
 network 10.255.0.1 0.0.0.0 area 0
logging source-interface Loopback0
snmp-server source-interface traps Loopback0
ip tacacs source-interface Loopback0
= 요령
- 마스크는 /32 로 합니다.
- 전용 대역(예: 10.255.0.0/24)을 정해 장비 번호와 맞춥니다.
- 라우팅으로 알려야 다른 곳에서 닿습니다. 빠뜨리는 일이 많습니다.
- iBGP 는 update-source Loopback0, eBGP 를 Loopback 으로 맺으면 ebgp-multihop 도 필요합니다.
- 용도를 나누면 편합니다: Loopback0 은 관리와 ID, Loopback1 은 VTEP

@ sr | 세그먼트 라우팅 | 세그먼트 라우팅, segment routing, SR-MPLS, SRv6, SR | | q-iosxr | b-mpls r-isis
= 한마디로
세그먼트 라우팅은 출발하는 라우터가 지나갈 길을 패킷에 적어 보내는 방식입니다. 중간 라우터는 상태를 기억하지 않고 적힌 대로 넘깁니다. MPLS 의 LDP 와 RSVP-TE 를 대신합니다.
= 왜 나왔나
기존 MPLS 는 라벨을 나누는 LDP, 길을 지정하는 RSVP 를 따로 돌려야 했고, 중간 라우터마다 터널 상태를 갖고 있었습니다. 세그먼트 라우팅은 OSPF 나 IS-IS 하나로 라벨까지 알려 구조가 단순해집니다.
= 핵심 용어
| 용어 | 뜻 |
| 세그먼트 | 지시 하나. "그 라우터로 가라", "이 링크로 나가라" |
| Node SID | 라우터를 가리키는 번호. 망 전체에서 하나 |
| Adjacency SID | 특정 링크 |
| SRGB | 라벨로 쓸 범위. Cisco 기본 16000~23999 |
| TI-LFA | 장애 때 50ms 안에 돌아가는 우회로를 미리 계산 |
= 두 가지 방식
| 방식 | 지시를 적는 곳 |
| SR-MPLS | MPLS 라벨을 쌓음. 기존 장비로 가능 |
| SRv6 | IPv6 주소에 담음. 지원 장비 필요, 헤더가 큼 |
= 누가 쓰나
통신사, 대형 클라우드의 백본이 대부분입니다. 일반 회사 망에서 직접 쓸 일은 드뭅니다. 통신사 회선의 "저지연 경로", "우회 경로 보장" 상품 뒤에 이 기술이 있을 수 있습니다.
= LDP 에서 옮길 때
1. 모든 장비가 지원하는지 봅니다.
2. LDP 와 함께 켭니다. 서로 섞여도 동작합니다.
3. Node SID 를 겹치지 않게 나눠 줍니다(Loopback 번호와 맞추면 쉬움).
4. SR 을 우선으로 바꾸고 확인한 뒤 LDP 를 끕니다.

@ pppoe | PPPoE | PPPoE, 피피피오이, PPP | | q-intf | r-pppoe mtu-jumbo
= 한마디로
PPPoE 는 이더넷 위에서 아이디와 비밀번호로 로그인해 인터넷 IP 를 받는 방식입니다. 일부 인터넷 상품과 해외 지점에서 씁니다.
= 동작 방식
1. 라우터가 "접속 서버 계십니까"라고 방송합니다(PADI).
2. 서버가 답하고(PADO), 라우터가 요청하고(PADR), 세션이 열립니다(PADS).
3. PPP 로 로그인하고(CHAP, PAP) IP 를 받습니다.
= 설정(Cisco)
interface GigabitEthernet0/0/0
 no ip address
 pppoe enable
 pppoe-client dial-pool-number 1
interface Dialer1
 ip address negotiated
 ip mtu 1492
 ip tcp adjust-mss 1452
 encapsulation ppp
 dialer pool 1
 ip nat outside
 ppp authentication chap callin
 ppp chap hostname <아이디>
 ppp chap password <비밀번호>
ip route 0.0.0.0 0.0.0.0 Dialer1
= 꼭 기억할 점
- 헤더 8바이트가 붙어 MTU 가 1492 로 줄어듭니다. adjust-mss 1452 를 빠뜨리면 일부 웹사이트만 안 열립니다.
- NAT, 방화벽 정책, VPN 의 바깥 인터페이스는 물리 포트가 아니라 Dialer 입니다.
= 자주 나는 문제
| 증상 | 원인 |
| PADI 만 나가고 답이 없음 | 케이블, 통신사 단말, VLAN 태그가 필요한 상품 |
| 로그인 실패 | 아이디, 비밀번호, 이미 다른 장비가 접속 중 |
| 붙었는데 인터넷 안 됨 | 기본 경로, NAT 가 Dialer 에 없음 |
show pppoe session
debug ppp authentication

@ wireguard | WireGuard | WireGuard, 와이어가드 | | | b-vpnkind
= 한마디로
WireGuard 는 설정이 아주 짧고 빠른 최신 VPN 입니다. 리눅스 커널에 들어 있고 UDP 하나만 씁니다.
= 특징
- 장점: 설정이 열 줄 안팎, 접속이 거의 즉시, 휴대폰이 와이파이와 LTE 를 옮겨 다녀도 끊기지 않습니다. 암호 방식이 하나로 정해져 있어 양쪽이 안 맞을 일이 없습니다.
- 한계: 사용자 아이디, 2단계 인증, IP 자동 배정이 없습니다. 열쇠 관리 도구를 따로 붙여야 합니다. Cisco, FortiGate 같은 기업용 방화벽은 대부분 지원하지 않습니다. 국내 인증 암호가 필요한 곳에는 못 씁니다.
= 동작 방식
1. 양쪽이 개인키와 공개키를 만들고 공개키를 서로 등록합니다.
2. AllowedIPs 에 적은 대역은 그 상대에게 암호화해서 보냅니다. 받을 때는 그 대역에서 온 것만 받습니다. 라우팅과 접근 통제를 겸합니다.
3. 모르는 열쇠로 오는 패킷에는 아무 답도 하지 않습니다. 스캔해도 보이지 않습니다.
= 서버 설정 예(/etc/wireguard/wg0.conf)
[Interface]
Address = 10.99.0.1/24
ListenPort = 51820
PrivateKey = <서버 개인키>
[Peer]
PublicKey = <직원 공개키>
AllowedIPs = 10.99.0.10/32
wg-quick up wg0 :: 켜기
wg show :: 마지막으로 주고받은 시각(latest handshake)과 양
= 알맞은 곳
리눅스 서버끼리 연결, 소규모 팀의 원격 접속, 실습. 직원 수백 명의 재택 접속은 계정 관리가 되는 기업용 VPN 이 맞습니다.
= 안 될 때
| 증상 | 원인 |
| handshake 가 없음 | UDP 51820 막힘, 공개키 바뀜, 주소 틀림 |
| handshake 는 있는데 통신 안 됨 | AllowedIPs, ip_forward, 돌아오는 경로 |
| 한참 뒤 밖에서 못 붙음 | NAT 뒤 단말. PersistentKeepalive = 25 |

@ telemetry | 스트리밍 텔레메트리 | 텔레메트리, 스트리밍 텔레메트리, telemetry, gNMI, 모델 기반 텔레메트리 | | | a-restconf m-tools v-snmp-netflow
= 한마디로
텔레메트리는 감시 서버가 물어보는 대신 장비가 정한 값을 계속 흘려보내는 감시 방식입니다. SNMP 폴링보다 촘촘하고 장비 부담이 적습니다.
= SNMP 와 비교
| 비교 | SNMP 폴링 | 텔레메트리 |
| 방향 | 서버가 물음 | 장비가 보냄 |
| 간격 | 보통 1~5분 | 몇 초 |
| 자료 | OID 번호 | YANG 모델의 이름 |
| 바뀔 때만 보내기 | 트랩 | 됨(on-change) |
| 지원 장비 | 거의 모두 | 최근 장비 |
5분 평균으로는 안 보이는 몇 초짜리 폭주를 잡을 수 있습니다.
= 구성
1. 장비: gRPC 나 NETCONF 로 구독을 설정합니다.
2. 수집기: Telegraf 등이 받습니다.
3. 저장: InfluxDB, Prometheus
4. 화면: Grafana
= 설정(IOS-XE)
netconf-yang
telemetry ietf subscription 101
 encoding encode-kvgpb
 filter xpath /process-cpu-ios-xe-oper:cpu-usage/cpu-utilization/five-seconds
 stream yang-push
 update-policy periodic 1000
 receiver ip address 10.10.30.40 57000 protocol grpc-tcp
주기는 100분의 1초 단위라 1000 은 10초입니다.
show telemetry ietf subscription 101 receiver :: Connected 가 정상
= 도입 판단
- 스위치 수십 대에 5분 간격 감시로 충분하면 SNMP 를 그대로 씁니다. 도구와 자료가 훨씬 많습니다.
- 회선의 순간 폭주를 봐야 하거나 장비가 수백 대면 효과가 큽니다.
- 둘을 함께 쓰는 것이 현실적입니다: 상태와 알림은 SNMP, 중요한 회선만 텔레메트리.

@ roce | RoCE 와 무손실 이더넷 | RoCE, RoCEv2, 로키, 로시, RDMA, 무손실 이더넷, lossless, PFC, AI 데이터센터 네트워크, 인피니밴드, InfiniBand | | | d-spine nxos-drops b-ecmp
= 한마디로
RDMA 는 CPU 를 거치지 않고 상대 서버의 메모리에 바로 쓰는 기술이고, RoCEv2 는 그것을 이더넷(UDP 4791)으로 하는 방법입니다. AI 학습용 GPU 서버와 고속 스토리지에 씁니다.
= 왜 네트워크가 까다로운가
RoCE 는 패킷이 하나만 빠져도 성능이 크게 떨어집니다. 그래서 스위치가 버리지 않게 만들어야 합니다.
= 무손실을 만드는 두 장치
| 이름 | 하는 일 |
| ECN | 대기열이 차기 시작하면 표시를 남겨 보내는 쪽이 속도를 줄이게 함 |
| PFC | 정말 찰 것 같으면 그 종류만 잠깐 멈추라고 앞 장비에 알림 |
ECN 이 먼저 움직이고 PFC 는 마지막 안전장치가 되도록 문턱값을 잡습니다. PFC 가 자주 나오면 멈춤이 뒤로 번져 다른 통신까지 느려집니다.
= 설계 요령
- 스파인 리프를 1:1(업링크 합 = 서버 포트 합)로 만듭니다.
- 큰 흐름 몇 개가 한 링크로 몰리는 것이 가장 큰 문제입니다. 흐름을 나누는 동적 분산 기능을 봅니다.
- RoCE 용 DSCP 를 하나 정해 서버, 스위치 모두 같게 합니다.
- MTU 는 9000 이상으로 통일합니다.
- 스토리지망과 GPU 통신망을 나눕니다.
= InfiniBand 와 비교
| 비교 | InfiniBand | RoCE |
| 무손실 | 처음부터 그렇게 설계됨 | 설정으로 만들어야 함 |
| 장비 | 전용 | 이더넷 |
| 다룰 사람 | 적음 | 많음 |
| 규모, 값 | 비싼 편 | 선택지가 많음 |
= 확인할 것
스위치의 PFC 송수신 수, ECN 표시 수, 대기열 드롭. 서버 랜카드의 재전송(out of sequence) 수. 드롭이 0 인데 느리면 PFC 가 얼마나 자주 나오는지 봅니다.

@ ipam | IP 관리(IPAM) | IPAM, IP 관리, IP 주소 관리, IP 대장, IP 관리대장 | | | dc-ipam f-ipplan f-ipconflict m-doc
= 한마디로
IPAM 은 어느 대역을 어디에 쓰고, 어느 IP 가 누구 것인지 기록하고 나눠 주는 일 또는 그 도구입니다.
= 왜 필요한가
IP 충돌, "이 IP 가 뭐지?", 새 지점에 줄 대역을 못 찾는 일이 모두 기록이 없어서 생깁니다. 엑셀은 여러 명이 고치기 시작하면 금방 실제와 달라집니다.
= 기록할 항목
| 단위 | 항목 |
| 대역 | 용도, VLAN, 위치, 게이트웨이, DHCP 범위, 담당자 |
| IP | 이름, 장비, MAC, 용도, 준 날짜, 만료일 |
| 공인 IP | 통신사, NAT 대상, 공개 포트 |
= 대역 나누는 예
| 대역 | 쓰임 |
| 10.10.0.0/16 | 본사 |
| 10.20.0.0/16 | 지점 1 |
| 10.x.20.0/24 | 어느 곳이든 직원 PC |
| 10.x.30.0/24 | 서버 |
| 10.x.99.0/24 | 장비 관리 |
| 10.255.0.0/24 | Loopback |
| 10.254.0.0/16 | 장비 사이 연결(/30, /31) |
세 번째 숫자가 용도를 뜻하게 맞추면 IP 만 보고 무엇인지 알 수 있습니다.
= /24 안에서 쓰는 규칙 예
.1 게이트웨이, .2~.9 네트워크 장비, .10~.49 서버와 프린터(고정), .50~.99 예약, .100~.250 DHCP
= 도구
무료로는 NetBox(장비와 배선까지), phpIPAM(간단함), 윈도우 서버의 IPAM 이 있습니다.
= 실제와 맞추는 법
- 한 달에 한 번 스위치의 ARP 표와 대장을 자동으로 비교합니다. 대장에 없는 IP 가 가장 먼저 볼 것입니다.
- 90일 동안 안 보인 IP 는 회수 후보로 표시합니다.
- IP 를 줄 때는 핑만 보지 않습니다. PC 방화벽이 핑을 막을 수 있어 ARP 까지 봅니다.

@ vdi | VDI | VDI, 가상 데스크톱, 가상데스크톱, 가상 PC, 데스크톱 가상화, Horizon, Citrix | | | v-netsep vs-esxtop
= 한마디로
VDI 는 직원의 윈도우 화면을 서버에서 돌리고, 직원은 화면만 받아 쓰는 방식입니다. 자료가 PC 에 남지 않습니다.
= 왜 쓰나
- 논리적 망분리: PC 는 업무망, 인터넷은 가상 PC 로
- 재택과 협력사: 자료를 내려받지 못하게
- 관리: 표준 이미지 하나를 고치면 전체에 적용
= 구성 요소
1. 접속 게이트웨이: 밖에서 들어오는 문. 2단계 인증
2. 연결 관리 서버: 누구에게 어느 PC 를 줄지
3. 가상화 서버와 저장소: 가상 PC 가 도는 곳
4. AD, 프로필 서버: 사용자 설정과 바탕화면 보관
= 네트워크에서 볼 것
| 항목 | 기준 |
| 한 명당 대역폭 | 문서 작업 0.2~1Mbps, 영상 3~10Mbps |
| 지연 | 100ms 아래. 150ms 를 넘으면 답답함 |
| 손실 | 1% 아래 |
| 프로토콜 | Blast(UDP 8443), HDX, RDP |
화상회의는 가상 PC 에서 하면 서버에 큰 부담입니다. 영상을 실제 PC 가 처리하게 넘기는 기능을 켭니다.
= 용량에서 놓치기 쉬운 것
아침 9시에 모두 켜면 저장소가 몰립니다(부트 스톰). 출근 전에 미리 켜 두고 SSD 저장소를 씁니다. 백신 전체 검사와 윈도우 업데이트도 시간을 나눕니다.
= 자주 나는 문제
| 증상 | 원인 |
| 모두 느림 | 저장소 지연, CPU 과다 할당 |
| 한 명만 느림 | 집 무선, 회선 |
| 로그인이 오래 걸림 | 프로필이 큼, 그룹 정책, 네트워크 드라이브 |
| 접속 직후 끊김 | UDP 차단, 게이트웨이 인증서 |
VDI 가 멈추면 전 직원이 멈춥니다. 연결 서버, 저장소, AD 를 모두 이중화합니다.

@ catalyst | Catalyst(IOS-XE) | 카탈리스트, Catalyst, Catalyst 9000, Catalyst 9300, IOS-XE, IOS XE, Cisco IOS, IOS | c-mgmt | q-basic | install-mode pw-recovery ios-init ios-harden v-ios-nxos v-ios-iosxe
= 한마디로
Catalyst 는 Cisco 의 사옥용 스위치이고 IOS-XE 는 그 운영체제입니다. 리눅스 위에서 IOS 가 도는 구조라 명령은 옛 IOS 와 거의 같습니다.
= 모델 고르기
| 모델 | 자리 | 특징 |
| 9200 | 작은 액세스 | 기본 기능 |
| 9300 | 액세스 | 스택, PoE, 업링크 모듈. 가장 많이 씀 |
| 9400 | 큰 액세스, 분배 | 섀시형, 엔진 이중화 |
| 9500 | 코어, 분배 | 10G~100G 고정형 |
| 9600 | 큰 코어 | 섀시형 |
= 라이선스
Network Essentials 는 기본 스위칭과 간단한 라우팅, Network Advantage 는 BGP, VRF, SD-Access 까지입니다. 구매할 때 DNA(Catalyst) 구독이 함께 붙는데, 구독이 끝나도 기본 기능은 계속 됩니다.
= 처음 설정할 것
1. 이름, 관리 IP, 기본 경로, 계정, SSH
2. NTP, 로그 서버, SNMPv3
3. VLAN, 트렁크, STP 모드와 루트
4. PC 포트: PortFast, BPDU Guard, Storm Control
5. 저장하고 백업
= 업그레이드
install add file flash:<이미지> activate commit :: 풀고, 바꾸고, 확정까지 한 번에. 재부팅됨
install rollback to committed :: 확정하기 전에 되돌리기
show version 에서 INSTALL 모드인지 먼저 봅니다. BUNDLE 이면 방법이 다릅니다. 별 표시가 붙은 권장 버전을 고르고, 스택은 전체가 함께 재부팅됩니다.
= 매일 쓰는 확인 명령
show interfaces status
show logging | include %
show processes cpu sorted | exclude 0.00
show environment all
show running-config | section interface

@ juniper | Juniper(Junos) | 주니퍼, Juniper, Junos, 준오스, Junos OS | c-junos | q-junos | junos-commit junos-vlan q-junosroute q-srx v-cisco-junos
= 한마디로
Juniper 는 통신사와 데이터센터에서 많이 쓰는 네트워크 장비이고, Junos 는 라우터, 스위치, 방화벽이 함께 쓰는 운영체제입니다. 고친 것을 commit 해야 적용되는 점이 가장 다릅니다.
= 제품
| 계열 | 용도 |
| MX | 라우터 |
| EX, QFX | 사옥, 데이터센터 스위치 |
| SRX | 방화벽 |
= 설정하는 방법
configure :: 설정 모드. 고쳐도 아직 적용되지 않음
set interfaces ge-0/0/1 unit 0 family inet address 10.1.1.1/30
show | compare :: 무엇이 바뀌는지 + - 로 보기
commit check :: 문법만 검사
commit confirmed 5 :: 적용. 5분 안에 다시 commit 하지 않으면 저절로 되돌아감
commit
원격 작업은 늘 commit confirmed 로 합니다. 접속이 끊겨도 5분 뒤 돌아옵니다.
= 되돌리기
rollback 1 :: 바로 앞 설정을 불러옴. 이어서 commit
show system rollback compare 1 0 :: 두 설정 비교
50개까지 남아 있습니다.
= 구조에서 헷갈리는 점
- 인터페이스는 물리(ge-0/0/1)와 논리(unit 0)로 나뉩니다. IP 는 unit 에 넣습니다.
- ge 는 1G, xe 는 10G, et 는 25G 이상, ae 는 묶은 포트, irb 는 VLAN 게이트웨이입니다.
- 라우팅 정책은 기본이 다릅니다. OSPF 로 받은 것을 BGP 로 넘기려면 policy-statement 를 만들어 export 에 겁니다.
- 셸(%)에서는 cli 를 쳐야 명령 화면(>)이 나옵니다.
= 문제 찾기
show log messages | last 50
show interfaces terse
show route 10.1.1.0/24
monitor traffic interface ge-0/0/1 no-resolve :: 장비로 오가는 패킷 보기
request support information | save /var/tmp/rsi.txt :: 기술 지원 자료

@ arista | Arista(EOS) | 아리스타, Arista, EOS, Arista EOS | c-arista | q-arista | arista-mlag arista-cli q-aristaconf v-cisco-arista
= 한마디로
Arista 는 데이터센터용 고속 스위치 회사이고 EOS 는 그 운영체제입니다. 명령이 Cisco IOS 와 거의 같아 금방 익힐 수 있습니다.
= 특징
- 모든 모델이 같은 OS 이미지 하나를 씁니다. 버전 관리가 쉽습니다.
- 기능마다 프로세스가 나뉘어 하나가 죽어도 그것만 다시 켜집니다.
- 리눅스가 그대로 열려 있어 bash, tcpdump, 파이썬을 바로 씁니다.
- show 결과를 JSON 으로 받을 수 있어 자동화하기 좋습니다.
= Cisco 와 다른 점
| 항목 | Arista |
| 포트 이름 | Ethernet1. 속도와 상관없음 |
| IP | 10.1.1.1/24 로 씀 |
| 두 대 묶기 | MLAG |
| 라우팅 | ip routing 을 켜야 함 |
| 모아서 적용 | configure session |
| 관리 | CloudVision(CVP) |
= 안전하게 바꾸는 방법
configure session CHG1 :: 따로 모아 두는 설정 모드
show session-config diffs :: 바뀔 내용 보기
commit timer 00:05:00 :: 적용하고 5분 안에 확정하지 않으면 되돌림
configure session CHG1 commit :: 확정
= 유용한 명령
show interfaces status errdisabled
show mlag detail
show bgp evpn summary
show interfaces counters rates
bash tcpdump -i et1 -c 20 :: CPU 로 오는 패킷
show ip route | json
= 배울 때
공식 가상 이미지(vEOS, cEOS)를 회원 가입 뒤 받을 수 있어 EVE-NG 나 containerlab 에서 VXLAN EVPN 실습하기 좋습니다.

@ aruba | Aruba(AOS-CX) | 아루바, Aruba, AOS-CX, Aruba CX, HPE Aruba | c-arubacx | q-arubacx | aruba-cx aruba-split q-aruba-s aruba-wlan v-cisco-aruba
= 한마디로
Aruba 는 HPE 의 네트워크 브랜드로, 무선과 사옥 스위치가 강합니다. 지금 스위치는 AOS-CX, 예전 ProCurve 계열은 AOS-S 로 명령이 다릅니다.
= 어느 쪽인지 구별하기
| 운영체제 | 모델 | VLAN 넣는 방법 |
| AOS-CX | 6000, 6100, 6200, 6300, 6400, 8000번대 | 포트에서 vlan access 10. Cisco 와 비슷 |
| AOS-S | 2530, 2540, 2930, 3810, 5400R | VLAN 에서 untagged 1-10, tagged 24 |
show version 으로 먼저 확인합니다.
= AOS-CX 에서 꼭 아는 점
- L3 모델은 포트가 처음에 라우팅 포트입니다. VLAN 을 쓰려면 no routing 을 먼저 넣습니다.
- 두 대 묶기는 액세스는 VSF(스택), 코어는 VSX(두 대가 따로, vPC 와 비슷)입니다.
- 관리 포트는 mgmt VRF 에 있습니다. ping ... vrf mgmt
- write memory 로 저장합니다.
= 안전하게 바꾸기
checkpoint auto 10 :: 10분 안에 확정하지 않으면 되돌아감
checkpoint auto confirm :: 확정
checkpoint diff startup-config running-config :: 저장 안 한 부분
= 용어 주의
AOS-S 에서 '트렁크(trk)'는 포트 묶기(LAG)입니다. Cisco 의 트렁크는 여기서 '태그드 포트'입니다. 업체와 통화할 때 가장 많이 엇갈리는 말입니다.
= 무선
AP 는 컨트롤러 방식, AP 끼리 묶는 Instant 방식, 클라우드(Central) 방식이 있습니다. 폐쇄망이면 컨트롤러나 Instant 를 씁니다. 인증은 ClearPass 가 맡습니다.

@ router | 라우터 | 라우터, router, 라우터 장비 | c-routerbr | q-basic | v-switch-router v-l3-router v-router-fw d-choose b-order
= 한마디로
라우터는 서로 다른 네트워크를 이어 주는 장비입니다. 패킷의 목적지 IP 를 보고 어느 길로 보낼지 정합니다. 사내망과 인터넷, 본사와 지점 사이에 있습니다.
= 하는 일
| 기능 | 내용 |
| 라우팅 | 정적 경로, OSPF, BGP 로 길 찾기 |
| 회선 연결 | 이더넷, 광, LTE, PPPoE |
| NAT | 사설 IP 를 공인 IP 로 |
| VPN | IPsec, DMVPN, SD-WAN |
| QoS | 좁은 회선에서 중요한 통신 먼저 |
| 구간 분리 | 브로드캐스트를 넘기지 않음 |
= 동작 방식
1. 들어온 패킷의 목적지 IP 를 라우팅 표와 비교합니다. 가장 자세한 경로를 고릅니다.
2. TTL 을 1 줄입니다. 0 이면 버립니다.
3. 다음 장비의 MAC 을 ARP 로 찾아 프레임을 새로 만듭니다.
4. 맞는 경로가 없으면 버리고 보낸 쪽에 알립니다.
스위치와 달리 모르는 목적지를 모두에게 뿌리지 않습니다.
= 비슷한 장비와 구별
| 장비 | 강점 |
| L2 스위치 | 같은 네트워크 안 연결 |
| L3 스위치 | VLAN 사이를 아주 빠르게. NAT, VPN 은 약함 |
| 라우터 | 회선, NAT, VPN, 큰 BGP 표 |
| 방화벽 | 통제와 검사. 작은 곳에서는 라우터 역할까지 |
요즘 작은 회사와 지점은 방화벽 한 대로 라우터를 대신하는 곳이 많습니다.
= 고를 때 볼 것
- NAT, VPN, QoS 를 모두 켠 상태의 처리량. 단순 전달 속도만 보면 안 됩니다.
- 회선 종류와 포트, LTE 예비 회선
- 라이선스에 따라 속도가 제한되는 모델이 있습니다.
- 통신사와 인터넷 전체 경로를 받으려면 메모리와 표 크기
= 처음 설정할 것
1. 이름, 계정, SSH, 관리 접속 제한
2. 바깥, 안쪽 인터페이스 IP
3. 기본 경로와 내부 대역 경로
4. NAT 와 방화벽 규칙(또는 ACL)
5. NTP, 로그 서버, SNMP
6. 설정 백업
= 자주 나는 문제
| 증상 | 원인 |
| 인터넷 안 됨 | 기본 경로, NAT, 회선 |
| 느림 | 회선 포화, CPU 로 처리되는 기능 |
| 특정 대역만 안 됨 | 경로 누락, 돌아오는 길 없음 |
