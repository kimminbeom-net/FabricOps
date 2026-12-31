# 공식 문서에서 확인한 Catalyst SD-WAN(IOS XE 17, Manager 20). 문장은 모두 직접 쓴 것이고, 근거로 문서 이름과 쪽만 적음

## os-tunnel | SD-WAN 터널 확인 시간 기본값 | sd-wan bfd hello interval multiplier hello tolerance omp 타이머 기본값 터널 끊김 감지 시간 color | systems-interfaces-guide-17-x:562-564
| 항목 | 기본값 |
| 관리 연결 신호(hello-interval) | 1000밀리초 |
| 관리 연결을 끊는 시간(hello-tolerance) | 12초 |
| NAT 유지 신호 | 5초 |
| 터널 품질 신호(BFD) | 1초, 7번 놓치면 끊음 |
| 터널 열쇠를 새로 만드는 간격 | 86400초 |
- LTE 처럼 쓴 만큼 돈을 내는 회선은 신호 간격을 늘려 데이터를 아낍니다. 양쪽 값이 다르면 큰 쪽을 씁니다.
show sdwan bfd sessions :: 터널마다 up/down 과 색
show sdwan control connections :: 관리 연결

## os-color | SD-WAN 회선 색(color)과 TLOC | sdwan color tloc mpls biz-internet private public restrict 색 의미 회선 구분 nat | systems-interfaces-guide-17-x:520
회선마다 붙이는 이름표입니다. TLOC 은 "장비 IP + 색 + 암호 방식" 으로, 터널의 끝을 뜻합니다.
- mpls, metro-ethernet, private1~6: 사설 회선. NAT 없이 사설 IP 로 터널을 맺으려 합니다.
- biz-internet, public-internet, lte: 인터넷. 공인 IP 로 맺습니다.
- 인터넷 회선에 mpls 색을 붙이면 사설 IP 로 연결을 시도해 터널이 안 맺어집니다.
- restrict 를 켜면 같은 색끼리만 터널을 맺습니다. MPLS 와 인터넷이 서로 닿지 않을 때 켭니다.

## os-vpn | SD-WAN VPN 번호의 뜻 | sdwan vpn 0 512 service vpn transport 번호 의미 global vrf mgmt-intf 서비스 측 | systems-interfaces-guide-17-x:267
VPN 번호는 라우팅 표를 나누는 VRF 와 같은 말입니다.
| 번호 | 쓰는 곳 | IOS XE 에서 |
| 0 | 바깥 회선(전송망) | 전역 표 |
| 512 | 관리 포트 | Mgmt-intf VRF |
| 그 밖 | 회사 안쪽(업무, 손님, CCTV) | 같은 번호의 VRF |
- VPN 0 에는 회선 포트와 기본 경로만 둡니다. 사내 대역을 넣지 않습니다.
- 업무와 손님을 다른 번호로 나누면 터널을 지나서도 섞이지 않습니다.

## os-tlocext | SD-WAN TLOC 확장(회선 나눠 쓰기) | sdwan tloc extension 라우터 두대 회선 하나씩 회선 공유 이중화 tloc-extension | systems-interfaces-guide-17-x:297
지점에 라우터가 두 대인데 회선이 각각 하나일 때, 옆 라우터의 회선도 함께 쓰게 합니다. 회선을 스위치로 나누지 않아도 됩니다.
interface GigabitEthernet3 :: 옆 라우터로 가는 포트
 tloc-extension GigabitEthernet1 :: 내 1번 회선을 옆에도 빌려 줌
- 옆 라우터는 이 포트를 VPN 0 회선으로 쓰고, 터널을 이 위에 맺습니다.
- 빌려 주는 라우터에서 그 대역이 밖으로 나갈 수 있게 경로나 NAT 가 필요합니다.
- 라우터 사이에 다른 L3 장비 없이 바로 잇습니다.

## os-aar | SD-WAN 앱별 회선 고르기(AAR) | sdwan application aware routing sla class loss latency jitter 앱 라우팅 회선 품질 자동 전환 기준값 poll interval | policies-book-xe:191-213
앱마다 "손실 1%, 지연 150밀리초 안쪽" 같은 기준을 정해, 못 맞추는 회선은 피하게 합니다.
기준을 잡는 예
| 앱 | 손실 | 지연 | 흔들림 |
| 음성, 화상 | 1% | 150ms | 30ms |
| 업무 프로그램 | 2% | 300ms | 상관없음 |
| 나머지 | 5% | 500ms | 상관없음 |
알아 둘 것
- 품질은 BFD 로 재서 10분마다 평균을 냅니다. 처음 값으로는 전환이 늦습니다. 이 간격(poll-interval)과 곱하는 수(multiplier)를 줄이면 빨라지지만 회선이 자주 바뀔 수 있습니다.
- 더 빠른 전환이 필요하면 새 버전의 Enhanced AAR 을 씁니다.
- 모든 회선이 기준을 못 맞추면 어떻게 할지(가장 나은 것, 막기)도 정합니다.
show sdwan app-route stats :: 터널마다 손실, 지연, 흔들림

## os-centralized | SD-WAN 중앙 정책과 로컬 정책 | sdwan centralized policy localized policy control data policy 차이 어디에 적용 site list 방향 activate | policies-book-xe:58
| 비교 | 중앙 정책 | 로컬 정책 |
| 어디에 있나 | 컨트롤러(vSmart) | 각 라우터 |
| 무엇을 | 어느 지점끼리 통하나, 앱을 어느 회선으로 | 접근 목록, QoS, BGP/OSPF 경로 고르기 |
| 적용 | 정책을 켜면(Activate) 바로 | 장비 템플릿이나 구성 그룹에 넣어 배포 |
만드는 차례(중앙)
1) 목록: 지점(Site), VPN, 앱, 대역.
2) 모양(Control): 허브 앤 스포크, 모두 연결.
3) 앱 라우팅(AAR)과 통신 규칙(Data).
4) 어느 지점 목록과 VPN 에 걸지 정하고 켭니다.
조심할 것
- 켜 있는 중앙 정책은 하나뿐입니다. 고칠 때 복사본을 만들어 바꿉니다.
- 순서가 있는 규칙이며 맨 아래 기본 동작이 거절인지 허용인지 꼭 봅니다. 기본 거절을 그대로 켜서 전체가 끊기는 사고가 있습니다.
- 규칙은 1024줄까지입니다.

## os-topology | SD-WAN 지점끼리 직접 통신 막기 | sdwan hub and spoke 토폴로지 control policy 지점간 통신 막기 full mesh 기본 | policies-book-xe:45
처음에는 모든 지점이 서로 터널을 맺습니다(full mesh). 지점이 많으면 작은 라우터가 못 버팁니다.
- 중앙 정책의 Topology 에서 Hub and Spoke 를 고르고 허브 지점과 나머지 지점을 넣습니다.
- 지점은 허브의 TLOC 만 받게 되어 허브로만 터널을 맺습니다.
- 지점끼리 가끔 통신한다면 필요할 때만 맺는 동적 터널(on-demand)을 씁니다. 기본 유휴 시간이 지나면 끊습니다.

## os-ondemand | SD-WAN 필요할 때만 맺는 터널 | sdwan on-demand tunnel dynamic 터널 수 줄이기 지점간 직접 transport gateway ecmp limit | systems-interfaces-guide-17-x:873
지점끼리는 평소에 허브를 거치다가, 통신이 생기면 직접 터널을 맺고 조용하면 없앱니다.
필요한 것
- 허브로 가는 예비 경로를 중앙 정책(tloc-action backup)으로 만들어 둡니다.
- 컨트롤러가 알려 주는 경로 수(send-path-limit)를 기본 4 보다 크게 합니다.
- 지점의 같은 비용 경로 한도(ecmp-limit)도 4 보다 크게 합니다.
show sdwan system on-demand :: 지점마다 지금 맺었는지

## os-dia | SD-WAN 지점에서 인터넷 바로 나가기(DIA) | sdwan dia direct internet access nat 지점 인터넷 직접 local breakout tracker office365 | systems-interfaces-guide-17-x:236
본사를 거치지 않고 지점 회선으로 바로 인터넷을 씁니다.
순서
1) 회선 포트(VPN 0)에 NAT 를 켭니다.
2) 업무 VPN 의 기본 경로를 VPN 0 으로 넘깁니다. 일부 앱만이면 중앙 데이터 정책에서 `nat use-vpn 0` 을 고릅니다.
3) 회선이 인터넷까지 되는지 확인하는 추적(tracker)을 붙입니다. 안 되면 본사로 돌아갑니다.
| 추적 항목 | 기본값 |
| 기다리는 시간 | 300밀리초 |
| 간격 | 60초 |
조심할 것
- 지점 라우터가 방화벽 노릇을 하게 되니 보안 정책(UTD, 방화벽)이나 클라우드 보안(SSE)을 함께 씁니다.

## os-vrrp | SD-WAN 지점의 VRRP | sdwan vrrp track omp tloc preference 지점 게이트웨이 이중화 라우터 두대 비대칭 | systems-interfaces-guide-17-x:548-553
지점 라우터 두 대가 PC 의 게이트웨이를 함께 맡습니다. 본사와 끊긴 라우터가 계속 주인이면 안 되므로 OMP 를 추적합니다.
interface GigabitEthernet3 :: 안쪽 포트
 vrrp 10 address-family ipv4 :: 10번 그룹
  address 10.10.10.1 primary :: 대표 IP
  priority 110 :: 우선순위
  track omp shutdown :: 컨트롤러와 모두 끊기면 주인을 넘김
- 한 포트에 그룹 5개까지, 라우터마다 512개까지입니다. 신호는 1초마다 보냅니다.
- 돌아오는 통신도 주인 쪽으로 오게 TLOC 우선값을 함께 올립니다.

## os-templates | SD-WAN 설정 방식 고르기 | sdwan configuration group feature template 구성 그룹 템플릿 차이 cli template 무엇으로 | systems-interfaces-guide-17-x:185
| 방식 | 성격 |
| 구성 그룹(Configuration Group) | 새 방식. 기능 묶음을 다시 쓰기 쉬움. 새로 만들면 이것 |
| 기능 템플릿(Feature + Device Template) | 옛 방식. 지금도 많이 씀 |
| CLI 템플릿 | 명령을 통째로 넣음. 화면에 없는 기능 |
- 한 장비에 둘을 함께 쓸 수 없습니다.
- 장비마다 다른 값(IP, 이름)은 변수로 두고 CSV 로 채웁니다.
- 화면에 없는 것만 조금 넣으려면 CLI Add-On 을 덧붙입니다.
- 관리되는 장비는 직접 들어가 설정해도 다음 배포 때 덮어써집니다.

## os-users | SD-WAN Manager 계정과 잠김 | sd-wan manager vmanage 계정 잠김 15분 비밀번호 정책 세션 시간 30분 로그인 실패 5번 | systems-interfaces-guide-17-x:81-89
| 항목 | 기본값 |
| 잠기는 조건 | 15분 안에 5번 틀림 |
| 잠기는 시간 | 15분 |
| 서버 세션 시간 | 30분 |
| 비밀번호 | 8~32자. 높은 보안이면 15자부터 |
- 급하면 다른 관리자가 Administration 의 사용자 관리에서 풀어 줍니다.
- 회사 계정으로 로그인하려면 SAML(SSO)이나 RADIUS, TACACS+ 를 씁니다. 역할 이름(그룹)을 돌려주게 합니다.

## os-multitenant | SD-WAN 멀티테넌트 | sdwan multitenancy 여러 고객 한 컨트롤러 통신사 테넌트 한도 24 1000 provider | systems-interfaces-guide-17-x:773-781
관리 서버와 컨트롤러 하나로 여러 고객사를 나눠 관리합니다. 통신사나 관리 대행 회사가 씁니다.
| 항목 | 값 |
| 컨트롤러 한 대의 고객 | 24 |
| 컨트롤러 한 대의 장비 | 1000 |
- 고객이 100곳, 장비 5000대면 컨트롤러 10대가 필요합니다.
- 한 고객만 쓰던 것을 옮길 때는 3~4시간의 작업 시간을 잡습니다.
- 고객사 관리자는 자기 장비만 봅니다.

## os-mss | SD-WAN 에서 큰 파일이 멈출 때 | sdwan tcp mss 1350 mtu adjust clear-dont-fragment pmtu 단편화 터널 크기 | systems-interfaces-guide-17-x:731
터널이 머리를 덧붙여 1500바이트 패킷이 안 들어갑니다. MSS 를 줄이는 것이 가장 쉽습니다.
interface GigabitEthernet3 :: 안쪽 포트
 ip tcp adjust-mss 1350 :: TCP 조각 크기를 줄임
- 조각내지 말라는 표시(DF)가 붙은 큰 UDP 는 이것으로 안 됩니다. clear-dont-fragment 로 표시를 지우고 나눠 보냅니다.
- 회선의 진짜 MTU 를 저절로 찾는 기능(pmtu-discovery)이 터널에 있습니다. 중간에서 ICMP 를 막으면 못 찾습니다.

## os-fec | SD-WAN 손실 줄이기(FEC, 복제) | sdwan fec forward error correction packet duplication 손실 음성 끊김 복구 패리티 | policies-book-xe:302
손실이 있는 회선에서 음성과 화상을 살리는 방법 둘입니다.
| 방법 | 어떻게 | 비용 |
| FEC | 패킷 4개마다 복구용 1개를 더 보냄. 하나가 사라지면 되살림 | 25% 더 씀 |
| 복제(Packet Duplication) | 같은 것을 두 회선으로 보냄 | 두 배 |
- 중앙 데이터 정책에서 음성 앱에만 겁니다. 모든 통신에 걸면 회선이 붐벼 손실이 더 늘 수 있습니다.
- adaptive 로 하면 손실이 생길 때만 켭니다.
show sdwan tunnel statistics fec :: 되살린 수

## os-service | SD-WAN 통신을 방화벽으로 돌리기 | sdwan service insertion service chaining 방화벽 경유 본사 방화벽 서비스 체인 fw | policies-book-xe:329
지점의 통신을 본사 방화벽에 들렀다 가게 합니다.
순서
1) 방화벽이 붙은 본사 라우터에서 "여기에 방화벽(FW)이 있다" 고 알립니다.
2) 중앙 정책에서 어떤 통신을 그 서비스로 보낼지 정합니다.
3) 방화벽이 죽으면 그냥 보낼지, 막을지 정합니다.
- 방화벽에 들어가고 나오는 길이 같은 방화벽을 지나야 합니다. 두 대면 짝을 맞춥니다.
- 새 버전은 서비스 체인(Service Chain)으로 여러 장비를 차례로 지나게 하고, 살아 있는지도 확인합니다.

## os-dns | SD-WAN 에서 앱을 못 알아볼 때 | sdwan nbar sd-avc app visibility dns redirect custom application 앱 인식 안됨 office365 첫 패킷 | policies-book-xe:141
앱 이름으로 만든 정책이 안 먹으면 라우터가 그 앱을 못 알아보는 것입니다.
- 앱 인식(app visibility)을 로컬 정책에서 켰는지 봅니다. 처음에는 꺼져 있습니다.
- 첫 패킷만으로는 앱을 모를 때가 많습니다. SD-AVC 를 켜면 장비끼리 알아낸 것을 나눠 첫 패킷부터 맞힙니다.
- 사내 프로그램은 서버 이름이나 IP 와 포트로 사용자 앱(Custom Application)을 만듭니다.
- 지점 PC 의 DNS 를 본사로 보내면 Office 365 가 먼 서버를 알려 줍니다. 중앙 정책으로 그 이름만 가까운 DNS 로 돌립니다(redirect DNS). IPv4 에서만 됩니다.
show sdwan app-fwd dpi flows :: 알아본 앱

## os-access | SD-WAN 장비 접속 제한 | sdwan device access policy ssh snmp 접속 제한 vty 바깥 회선 allow-service implicit acl 터널 인터페이스 | systems-interfaces-guide-17-x:509
회선 포트(VPN 0)는 처음부터 필요한 것만 받는 숨은 접근 목록이 걸려 있습니다. 여는 것은 allow-service 로 합니다.
sdwan :: SD-WAN 설정
 interface GigabitEthernet1 :: 회선 포트
  tunnel-interface :: 터널 설정
   allow-service icmp :: 핑 허용
   no allow-service sshd :: SSH 는 막음
- 안쪽에서 오는 SSH 와 SNMP 는 Device Access Policy 로 관리 대역만 허용합니다.
- 회선 쪽 SSH 를 열어 두면 인터넷 전체에서 공격이 옵니다. 필요할 때만 엽니다.

## os-cellular | SD-WAN LTE 를 예비로 쓰기 | sdwan lte 5g last-resort-circuit low-bandwidth-link 예비 회선 데이터 절약 | systems-interfaces-guide-17-x:534
interface Cellular0/2/0 :: LTE 포트. 아래는 SD-WAN 터널 설정 안에 넣음
 last-resort-circuit :: 다른 회선이 모두 죽었을 때만 터널을 맺음
 low-bandwidth-link :: 신호를 줄여 데이터를 아낌
 max-control-connections 0 :: 이 회선으로 관리 연결을 맺지 않음
- last-resort 는 맺는 데 몇 초가 더 걸립니다. 바로 넘어가야 하면 평소에도 맺어 두고 우선값만 낮춥니다.
- 이 회선만 남았을 때 관리 화면에서 장비가 보이려면 max-control-connections 를 0 으로 하지 않습니다.

## os-monitor | SD-WAN 상태 확인 순서 | sdwan 점검 명령 순서 control bfd omp 정책 확인 show sdwan 지점 장애 확인 | policies-book-xe:23-26
아래로 갈수록 위가 되어야 되는 것입니다. 처음 안 되는 곳에서 멈춰 그곳을 고칩니다.
show sdwan control local-properties :: 인증서, 조직 이름, 시리얼
show sdwan control connections :: 컨트롤러, 관리 서버와 연결
show sdwan control connection-history :: 실패한 까닭
show sdwan omp peers :: 경로를 주고받는지
show sdwan bfd sessions :: 지점끼리 터널
show sdwan omp routes vpn 10 :: 상대 지점 대역이 있는지. C,I,R 이면 쓰는 중
show ip route vrf 10 :: 실제 라우팅 표
show sdwan policy from-vsmart :: 컨트롤러가 내려 준 정책
- 관리 연결이 끊겨도 터널은 한동안(기본 12시간) 그대로 돕니다. 통신이 되는데 화면에서 빨간 것은 관리 연결 문제입니다.
