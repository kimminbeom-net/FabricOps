# 공식 문서에서 마저 채운 것: 실제로 물어볼 만한데 빠져 있던 주제

## ow-apmode | 9800 AP 모드 종류 | ap 모드 local flexconnect monitor sniffer bridge 9800 무선 ap 역할 바꾸기 | b_wl_17_15_cg:346
| 모드 | 하는 일 | 단말이 붙나 |
| Local | 통신을 모두 컨트롤러로 보냄. 처음 값 | 예 |
| FlexConnect | 지점용. 통신을 AP 가 꽂힌 스위치로 바로 내보냄 | 예 |
| Monitor | 주변 전파와 허가 안 된 AP 만 감시 | 아니요 |
| Sniffer | 한 채널의 무선 패킷을 잡아 PC 로 보냄 | 아니요 |
| Bridge(Mesh) | AP 끼리 무선으로 이음 | 예 |
ap name AP-3F-01 mode sniffer :: 모드를 바꿈. AP 가 다시 켜질 수 있음
ap name AP-3F-01 mode clear :: 원래대로 돌려놓음
show ap name AP-3F-01 config general | include Mode :: 지금 모드
- FlexConnect 는 AP 마다 손으로 바꾸지 않고, 사이트 태그에서 Enable Local Site 를 끄면 저절로 됩니다.
- Sniffer 로 쓰는 동안 그 AP 는 손님을 받지 않습니다. 빈 AP 를 하나 더 씁니다.

## ow-capwap-mtu | AP 와 컨트롤러 사이 MTU | capwap mtu path mtu 1485 ap 터널 조각 vpn 지점 ap 느림 capwap pmtu 무선만 느림 | b_wl_17_15_cg:136
AP 와 컨트롤러는 스스로 맞는 크기를 찾습니다. 가장 큰 값은 1485 입니다.
show ap name AP-BR-01 config general | include MTU :: 지금 값
ap profile BRANCH :: AP 접속 프로필에서
 capwap pmtu ipv4 1400 :: 손으로 정함. 576~1485
 capwap pmtu ipv4 0 :: 다시 저절로 찾게 함
- 지점 AP 가 VPN 을 거쳐 붙으면 1485 가 안 지나가는 일이 많습니다. AP 가 붙었다 떨어지거나, 붙었는데 로그인(인증서)만 실패합니다.
- 중간 방화벽이 ICMP 를 막으면 스스로 찾지 못합니다. 그때 손으로 정합니다.

## of-asa-police | ASA 로 속도 제한하기 | asa police 특정 ip 속도 제한 대역폭 제한 qos rate limit service-policy output input | asa-922-firewall-config:441-442
원하는 통신을 골라(class) 속도를 정하고(police), 인터페이스에 겁니다.
access-list LIMIT extended permit ip any host 10.1.20.50 :: 이 PC 로 내려오는 통신
class-map CM-LIMIT :: 고를 것
 match access-list LIMIT :: 위 목록
policy-map PM-INSIDE :: 할 일
 class CM-LIMIT :: 이 통신에
  police output 10000000 :: 10Mbps(초당 비트). 넘으면 버림
service-policy PM-INSIDE interface inside :: 안쪽 포트에. 내려받기는 inside 의 output
show service-policy interface inside police :: 버린 수
- 올리는 방향은 `police input` 으로 따로 겁니다.
- 넘치는 것을 버리기만 하고 모아 두지 않습니다. 그래서 정한 값보다 조금 느리게 느껴집니다.
- 인터페이스에 이미 정책이 걸려 있으면 하나만 되므로, 있는 policy-map 에 class 를 더합니다.

## oc-aci-apicfail | APIC 가 죽었을 때 | apic 하나 죽으면 apic 고장 교체 decommission commission 클러스터 fully fit 과반 3대 aci 컨트롤러 장애 | cisco-apic-layer-3-networking-configuration-guide-61x:137
APIC 는 설정을 내려 주는 서버입니다. 모두 죽어도 스위치는 지금 설정대로 계속 통신합니다.
| 남은 수(3대 기준) | 할 수 있는 것 |
| 2대 | 모두 됨. 빨리 고침 |
| 1대 | 보기만 됨. 설정을 못 바꿈 |
| 0대 | 통신은 계속. 화면 없음 |
바꾸는 순서
1) 살아 있는 APIC 에서 System > Controllers > 아무 APIC > Cluster as Seen by Node 를 엽니다.
2) 고장 난 것만 고르고 Actions > Decommission 을 합니다.
3) 새 APIC 를 같은 버전으로 올리고, 같은 번호와 같은 패브릭 이름, 같은 TEP 대역으로 처음 설정을 합니다.
4) 같은 화면에서 Commission 을 하고, 모두 Fully Fit 이 될 때까지 기다립니다.
조심할 것
- 두 대를 한꺼번에 빼지 않습니다. 한 대가 Fully Fit 이 된 뒤 다음 것을 합니다.
- 관리용 IP 와 패브릭 이름을 문서에 적어 두지 않으면 새 APIC 가 붙지 못합니다.

## os-ctrlfail | SD-WAN 장비가 컨트롤러에 안 붙음 | sd-wan 엣지 등록 안됨 control connection 안 맺어짐 vbond vsmart vmanage 인증서 organization-name 시리얼 12346 | policies-book-xe:265
순서대로 봅니다.
show sdwan control connections :: 붙은 컨트롤러. 비었으면 하나도 안 붙음
show sdwan control connection-history :: 실패한 까닭이 약자로 나옴
show sdwan control local-properties :: 조직 이름, 인증서, 시리얼, 공인 IP
show sdwan control local-properties wan-interface-list :: 회선 포트와 NAT 종류
| 까닭(history) | 볼 것 |
| DCONFAIL | 길이 막힘. 방화벽에서 UDP 12346 부터의 포트와 vBond 로 가는 길 |
| CRTVERFL | 인증서. 장비 시각과 루트 인증서 |
| BIDNTVRFD, SERNTPRES | vManage 에 그 장비의 시리얼이 없거나 Valid 가 아님 |
| CTORGNMMIS | 조직 이름(organization-name)이 다름. 띄어쓰기까지 같아야 함 |
| DISTLOC | 회선 포트가 내려가거나 바뀜 |
- 가장 흔한 것은 장비 시각이 틀린 것입니다. `show clock` 부터 봅니다.
- 붙었다가 끊긴 것이면 데이터 터널은 한동안 그대로라 통신은 계속됩니다(처음 값 12시간).

## wx-witness | vSAN 증인(Witness) 조건 | vsan 증인 노드 witness 지연 200ms 500ms 대역폭 2mbps 2노드 스트레치드 클러스터 공유 | vmware-vsan-8-0:98
두 곳(또는 두 대) 가운데 누가 살아 있는지 정하는 작은 서버입니다. VM 자료는 없고 확인용 자료만 있습니다.
| 구성 | 증인까지 왕복 지연 |
| 2대 구성 | 500밀리초 안쪽 |
| 두 센터, 센터마다 10대까지 | 200밀리초 안쪽 |
| 두 센터, 센터마다 11대부터 | 100밀리초 안쪽 |
- 대역폭은 vSAN 구성 요소 1000개마다 2Mbps 입니다.
- 두 센터와 다른 제3의 장소에 둡니다. 한쪽 센터에 두면 그 센터가 죽을 때 둘 다 멈춥니다.
- 증인 하나는 두 센터 클러스터 하나만 맡습니다. 2대 구성은 여럿이 한 증인을 함께 씁니다.
- 증인이 죽어도 VM 은 계속 돕니다. 다만 그 사이 한쪽이 더 죽으면 멈춥니다.
- vSAN 서버와 증인 사이에 NAT 는 안 됩니다.

## wx-vcfpw | VCF 비밀번호 바꾸기(Rotate, Update, Remediate) | vcf 비밀번호 변경 sddc manager password rotate update remediate 만료 esxi vcenter nsx 비밀번호 | vmware-cloud-foundation-9-0:2826
VCF 에서는 제품마다 따로 바꾸지 않고 SDDC Manager(9부터는 VCF Operations 도)에서 바꿉니다. 그래야 서로의 연결도 함께 고쳐집니다.
| 단추 | 뜻 |
| Rotate | 아무도 모르는 새 비밀번호를 저절로 만들어 바꿈 |
| Update | 정한 비밀번호로 바꿈 |
| Remediate | 이미 제품에서 직접 바꿔 버렸을 때, SDDC Manager 의 기록을 맞춤 |
순서: 로그인(ADMIN 역할) > Security > Password Management > 제품 고르기 > 계정 고르기 > 단추
조심할 것
- 제품에서 직접 바꾸면 SDDC Manager 가 접속하지 못해 업그레이드와 점검이 실패합니다. 그때 Remediate 를 합니다.
- 날짜를 정해 저절로 바꾸기는 ESXi 계정에는 안 됩니다. 손으로 합니다.
- 여러 계정을 바꿀 때는 작업 시간을 잡습니다. 먼저 SDDC Manager 를 백업합니다.

## wx-nsxedge | NSX Edge 크기 고르기 | nsx edge 크기 small medium large extra large vcpu 메모리 16 64gb edge vm 자원 예약 100% | vmware-nsx-4-2:1285
| 크기 | vCPU | 메모리 | 쓰는 곳 |
| Small | 2 | 4GB | 시험용만 |
| Medium | 4 | 8GB | NAT, 방화벽 정도 |
| Large | 8 | 32GB | 업무용 기본 |
| Extra Large | 16 | 64GB | 로드밸런서, TLS 검사, VPN 이 많을 때 |
- 자원은 처음부터 100% 예약됩니다. 서버에 자리가 모자라면 Edge 가 안 켜집니다.
- 시험 환경이면 System > Fabric > Nodes > Edge Transport Nodes > Actions > Change Edge VM Resource Reservations 에서 줄입니다. 업무용은 그대로 둡니다.
- 두 대를 묶고 서로 다른 ESXi 서버에 둡니다(DRS 규칙).
- 크기를 바꾸려면 새 크기로 만들어 하나씩 교체합니다.

## on-ecmpbgp | BGP 로 회선 여러 개를 함께 쓰기 | bgp maximum-paths ecmp multipath ibgp eibgp 경로 여러개 동시에 부하 분산 as-path multipath-relax | b-ip-routing:1769
BGP 는 처음에 가장 좋은 경로 하나만 씁니다. 여러 개를 함께 쓰려면 개수를 적어야 합니다.
router bgp 65001 :: BGP
 address-family ipv4 :: IPv4
  maximum-paths 4 :: 다른 회사(eBGP)에서 받은 경로 4개까지 함께
  maximum-paths ibgp 4 :: 우리 회사 안(iBGP)에서 받은 경로 4개까지 함께
show ip route 0.0.0.0 :: 다음 주소가 여러 개 보이면 됨
show ip bgp 0.0.0.0 :: multipath 라고 표시됨
함께 쓰이려면 같아야 하는 것
- 가중치, 로컬 우선순위, AS 길이, Origin, MED. 하나라도 다르면 하나만 씁니다.
- 서로 다른 통신사(AS 번호가 다름)면 `bgp bestpath as-path multipath-relax` 도 넣습니다.
- iBGP 는 다음 라우터까지의 IGP 비용도 같아야 합니다.
조심할 것
- 상대가 우리에게 보내는 방향은 상대가 정합니다. 이쪽만 켜면 나가는 것만 나뉩니다.
- 방화벽이 회선마다 따로 있으면 오가는 길이 달라져 끊깁니다.

## ok-queuelimit | 라우터 큐 길이(queue-limit) 늘리기 | queue-limit 큐 길이 packets bytes 드롭 tail drop 대기열 늘리기 지연 qos 버퍼 라우터 | b-quality-of-service:703
순간적으로 몰릴 때만 버려지면 큐를 늘립니다. 하루 내내 버려지면 회선이 모자란 것이라 늘려도 소용없습니다.
policy-map WAN-OUT :: 정책
 class CRITICAL :: 대상
  bandwidth percent 50 :: 먼저 몫을 정함
  queue-limit 2000 packets :: 큐에 담을 수
show policy-map interface gi0/0/0 output :: queue limit 와 total drops
- 순서가 있습니다. 바이트로 정할 때는 bandwidth 를 먼저 적고 queue-limit 을 적습니다.
- 패킷에서 바이트로 단위를 바꾸면 정책을 포트에서 뗐다 다시 붙여야 먹습니다.
- 크게 하면 덜 버리지만 그만큼 늦어집니다. 10Mbps 에서 1500바이트 1000개면 1.2초입니다. 음성 큐에는 쓰지 않습니다.
- Catalyst 스위치는 이 명령이 아니라 `queue-buffers ratio` 와 `qos queue-softmax-multiplier` 를 씁니다.
