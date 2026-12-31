# 공식 문서에서 확인한 ASA 9.22. 문장은 모두 직접 쓴 것이고, 근거로 문서 이름과 쪽만 적음

## of-asa-mode | ASA 라우티드 모드와 투명 모드 고르기 | asa routed mode transparent mode 라우티드 투명 모드 브리지 그룹 bridge group bvi firewall transparent | asa-922-general-config:247-269
라우티드 모드는 ASA 가 게이트웨이가 되고, 투명 모드는 IP 를 바꾸지 않고 스위치처럼 중간에 끼웁니다.
| 비교 | 라우티드 | 투명 |
| 포트 IP | 포트마다 있음 | 브리지 그룹(BVI)에 관리용 하나 |
| 기존 IP 설계 | 바꿔야 함 | 그대로 둠 |
| 브리지 그룹 | 써도 되고 안 써도 됨 | 적어도 하나 필요 |
| 한도 | 포트 수만큼 | 브리지 그룹 250개, 그룹마다 포트 64개 |
이럴 때 투명 모드
- 이미 쓰는 게이트웨이를 못 바꾸는데 검사만 넣고 싶을 때
- 서버 앞에 잠깐 넣었다가 빼야 할 때
설정
firewall transparent :: 투명 모드로 바꿈. 지금 설정이 지워짐
interface BVI1 :: 브리지 그룹의 관리 IP 를 넣을 곳
 ip address 10.1.1.10 255.255.255.0 :: 같은 대역의 IP
interface GigabitEthernet1/1 :: 그룹에 넣을 포트
 bridge-group 1 :: 1번 그룹에 넣음
 nameif outside :: 포트 이름
show firewall :: 지금 모드
조심할 것
- 모드를 바꾸면 설정이 지워지므로 먼저 백업합니다. 콘솔에서 합니다.
- BVI IP 가 없으면 통신이 안 지나갑니다. 앞뒤 장비와 같은 대역이어야 합니다.
- BPDU 는 지나가고 CDP 는 버립니다.

## of-asa-context | ASA 컨텍스트마다 자원 나누기 | asa 멀티 컨텍스트 자원 제한 class limit-resource conns xlates 컨텍스트 자원 한도 multiple context resource | asa-922-general-config:292-305
컨텍스트 하나가 세션을 다 써서 다른 고객까지 멈추는 것을 막습니다. 묶음(class)에 한도를 적고 컨텍스트를 넣습니다.
| 자원 | 처음 값 |
| conns, xlates | 제한 없음 |
| ssh, telnet, asdm | 컨텍스트마다 5 |
| mac-addresses | 65535 |
설정(시스템 모드에서)
class GOLD :: 자원 묶음 이름
 limit-resource conns 20% :: 전체 세션의 20% 까지
 limit-resource ssh 5 :: SSH 접속 5개까지
context CUST-A :: 나눌 컨텍스트
 member GOLD :: 묶음에 넣음
show resource usage context CUST-A :: 지금 쓰는 양과 막힌 수(Denied)
show resource allocation :: 나눠 준 비율
조심할 것
- 묶음에 적지 않은 자원은 default 묶음의 값을 따릅니다. default 도 고칠 수 있습니다.
- 비율의 합이 100% 를 넘어도 들어갑니다. 그러면 바쁠 때 보장되지 않습니다.
- 로그 321001 은 그 자원이 한도에 닿았다는 뜻입니다.

## of-asa-hatimer | ASA 이중화 전환 시간 기본값 | asa failover polltime holdtime 전환 시간 몇 초 기본값 failover timer 줄이기 interface-policy | asa-922-general-config:335-359
기본값이면 장비가 꺼졌을 때 15초쯤 뒤에 넘어갑니다. 더 빨리 하려면 polltime 과 holdtime 을 줄입니다.
| 일어난 일 | 가장 짧게 | 기본값 | 가장 길게 |
| 장비 전원, 멈춤 | 800밀리초 | 15초 | 45초 |
| 본체 포트 링크 끊김 | 500밀리초 | 5초 | 15초 |
| 링크는 살았는데 통신 안 됨 | 5초 | 25초 | 75초 |
설정
failover polltime unit msec 200 holdtime msec 800 :: 장비 확인 간격과 판단 시간
failover polltime interface 5 holdtime 25 :: 포트 확인 간격과 판단 시간
failover interface-policy 1 :: 포트가 몇 개 고장 나면 넘길지. 20% 처럼 비율도 됨
show failover :: 지금 값과 상태
조심할 것
- holdtime 은 polltime 의 3배보다 작게 넣을 수 없습니다.
- 처음에는 감시하는 포트 하나만 고장 나도 넘어갑니다.
- 너무 짧으면 회선이 잠깐 흔들려도 넘어가 오히려 자주 끊깁니다.

## of-asa-hacloud | 클라우드(Azure)에서 ASA 이중화 | asa virtual azure ha public cloud failover cloud route-table asav 이중화 클라우드 | asa-922-general-config:381-387
클라우드에서는 IP 와 MAC 을 넘겨받을 수 없어, 예비 장비가 클라우드의 경로 표를 자기 쪽으로 바꾸는 방식입니다.
| 항목 | 값 |
| 확인 포트 | TCP 44442 |
| 경로 표 | 16개까지, 표마다 경로 64개까지 |
| 확인 간격 | 1~15초 |
| 판단 시간 | 3~60초. 간격의 3배 이상 |
설정
failover cloud unit primary :: 이 장비를 주 장비로
failover cloud peer ip 10.4.3.5 port 44442 :: 상대 IP 와 포트
failover cloud route-table RT-INSIDE :: 넘어갈 때 고칠 경로 표
failover :: 켬
조심할 것
- 세션은 이어지지 않습니다. 넘어가면 접속을 다시 해야 합니다.
- 설정도 저절로 맞춰지지 않으니 두 장비에 똑같이 넣습니다.
- ASA 가 경로 표를 고칠 권한을 Azure 에서 먼저 줍니다.

## of-asa-cluster | ASA 클러스터 | asa cluster 클러스터링 clustering control link ccl 여러 대 묶기 secure firewall 3100 4200 4100 9300 | asa-922-general-config:403-589
방화벽 여러 대를 한 대처럼 묶어 모두가 함께 통신을 처리하게 하는 기능입니다. 이중화(1대 일하고 1대 쉼)와 달리 다 일합니다.
역할
- 컨트롤 노드 한 대가 설정을 맡고, 나머지는 데이터 노드로 설정을 받습니다.
- 세션마다 주인(owner), 예비로 상태를 들고 있는 것(director), 잘못 받은 것을 넘겨 주는 것(forwarder)이 정해집니다.
- 노드끼리는 클러스터 컨트롤 링크(CCL)로 이야기합니다.
기본값
| 항목 | 값 |
| 노드 확인 시간 | 3초 |
| 데이터 포트 고장 뒤 다시 들어오기 | 5분, 10분, 20분 |
| CCL MTU | 데이터 포트보다 100바이트 크게 |
확인
show cluster info :: 노드와 역할
show cluster info health :: 포트와 상태
show conn detail :: 세션마다 주인과 예비
조심할 것
- CCL 이 약하면 전체가 느려집니다. 노드 하나가 받을 수 있는 양만큼 넉넉히 잡습니다.
- 원격 접속 VPN 처럼 클러스터에서 안 되거나 컨트롤 노드 한 대로만 되는 기능이 있으니 먼저 확인합니다.
- 스위치 쪽은 노드를 모두 묶은 이더채널(스패닝)로 잇습니다.

## of-asa-etherchannel | ASA 이더채널 | asa 이더채널 port-channel lacp channel-group 묶기 asa etherchannel | asa-922-general-config:771-778
ASA 포트 여러 개를 하나로 묶습니다. 스위치 스택이나 vPC 두 대에 나눠 꽂으면 스위치 한 대가 죽어도 이어집니다.
| 항목 | 값 |
| 묶는 방식 | active 를 권함 |
| LACP 신호 간격 | 처음에는 느림(30초) |
| 한 묶음의 포트 | 16개까지. 스위치가 8개만 되면 나머지는 대기 |
설정
interface GigabitEthernet1/1 :: 묶을 포트
 channel-group 1 mode active :: LACP 로 1번 묶음에 넣음
 no shutdown :: 포트를 켬
interface Port-channel1 :: 묶음. IP 와 이름은 여기에
 nameif inside :: 포트 이름
 ip address 10.1.10.1 255.255.255.0 :: 게이트웨이 IP
show port-channel summary :: P 는 묶임, I 나 s 는 안 묶임
조심할 것
- 4100, 9300 은 ASA 가 아니라 섀시(FXOS)에서 묶습니다.
- 스택이 아닌 스위치 두 대에 묶음 하나를 나눠 꽂으면 안 됩니다.

## of-asa-mtu | ASA 의 MTU 와 MSS 기본값 | asa mtu mss 1380 sysopt connection tcpmss 점보 프레임 jumbo-frame reservation | asa-922-general-config:869-875
ASA 는 처음부터 TCP MSS 를 1380 으로 줄여 놓습니다. VPN 머리가 붙어도 1500 을 안 넘게 하려는 값입니다.
| 항목 | 값 |
| MTU | 1500 |
| TCP MSS | 1380 |
| IPsec 머리에 남긴 자리 | 120바이트 |
| 가장 큰 MTU | 9198 |
설정
mtu inside 9198 :: 안쪽 포트의 MTU 를 키움
sysopt connection tcpmss 1300 :: 큰 파일이 멈추면 더 줄임
sysopt connection tcpmss 0 :: ASA 가 MSS 를 건드리지 않게 함
show running-config mtu :: 지금 값
조심할 것
- 점보 프레임을 쓰면 MSS 도 함께 키워야 이득이 있습니다.
- 앞뒤 스위치의 MTU 를 먼저 키우고 ASA 를 나중에 키웁니다.

## of-asa-zone | ASA 트래픽 존(회선 여러 개 함께 쓰기) | asa traffic zone ecmp 비대칭 경로 zone-member 회선 두 개 동시에 asa 부하 분산 | asa-922-general-config:877-892
포트 여러 개를 한 구역(zone)으로 묶어, 나간 회선과 다른 회선으로 돌아온 답도 받아 주게 합니다.
이럴 때
- 인터넷 회선 두 개를 동시에 쓸 때
- 통신사 쪽 경로가 비대칭이라 ASA 가 답을 버릴 때
| 항목 | 값 |
| 같은 비용 경로 | 구역마다 8개까지 |
| 구역 이름 | 48자까지 |
설정
zone OUT-ZONE :: 구역을 만듦
interface GigabitEthernet1/1 :: 첫째 회선
 zone-member OUT-ZONE :: 구역에 넣음
interface GigabitEthernet1/2 :: 둘째 회선
 zone-member OUT-ZONE :: 같은 구역에
route outside1 0 0 203.0.113.1 :: 첫째 회선 기본 경로
route outside2 0 0 198.51.100.1 :: 둘째 회선 기본 경로
show zone :: 구역과 포트
조심할 것
- 한 구역의 포트는 보안 레벨이 같아야 합니다.
- 관리 접속이나 VPN 은 구역의 부하 분산을 받지 않습니다.

## of-asa-pbr | ASA 정책 기반 라우팅 | asa pbr 정책 기반 라우팅 policy-route route-map set ip next-hop 출발지 따라 회선 나누기 | asa-922-general-config:1042
목적지가 아니라 출발지나 포트를 보고 나갈 회선을 정합니다. 포트에 `policy-route` 로 겁니다.
설정
access-list GUEST extended permit ip 10.1.50.0 255.255.255.0 any :: 골라낼 통신
route-map PBR permit 10 :: 규칙을 만듦
 match ip address GUEST :: 이 목록에 맞으면
 set ip next-hop 198.51.100.1 :: 이쪽 회선으로
interface GigabitEthernet1/3 :: 통신이 들어오는 포트
 policy-route route-map PBR :: 규칙을 검
show policy-route :: 걸린 포트
조심할 것
- 다음 장비 IP 는 직접 연결된 대역이어야 합니다. 아니면 recursive 를 붙입니다.
- `set ip default next-hop` 은 라우팅 표에 길이 없을 때만 씁니다.
- NAT 도 그 회선 쪽으로 따로 있어야 합니다.
- 새로 여는 접속에만 적용됩니다. 이미 열린 것은 원래 길로 갑니다.

## of-asa-staticroute | ASA 정적 경로와 회선 감시 | asa route 정적 경로 기본 경로 sla monitor track 추적 0.0.0.0 asa static route | asa-922-general-config:1021-1022
`route 포트이름 대역 마스크 다음장비` 로 적습니다. 회선이 막히면 지워지게 하려면 추적(track)을 붙입니다.
route outside 0.0.0.0 0.0.0.0 203.0.113.1 1 track 1 :: 주 회선. 추적이 실패하면 빠짐
route backup 0.0.0.0 0.0.0.0 198.51.100.1 254 :: 예비 회선. 거리 값을 크게
sla monitor 10 :: 감시 항목
 type echo protocol ipIcmpEcho 203.0.113.1 interface outside :: 이쪽으로 핑
sla monitor schedule 10 life forever start-time now :: 지금부터 계속
track 1 rtr 10 reachability :: 핑이 되면 살아 있음
show route :: 지금 쓰는 경로
show track :: 추적 결과
조심할 것
- 거리 값을 안 적으면 1 입니다. 예비 회선은 더 크게 적습니다.
- 통신사 게이트웨이는 살아 있고 그 뒤가 막힐 수 있으니, 그 너머의 IP 를 감시하는 편이 낫습니다.
- 버릴 대역은 Null0 으로 보냅니다.

## of-asa-mgmt | ASA 관리 접속 한도와 시간 | asa ssh telnet asdm 동시 접속 몇 명 세션 수 timeout 관리 접속 시간 http server session-timeout | asa-922-general-config:1333-1382
SSH 는 동시에 5명까지입니다. 여섯째는 접속이 안 됩니다.
| 항목 | 값 |
| SSH, Telnet 동시 접속 | 컨텍스트마다 5, 모두 합쳐 100 |
| RSA 열쇠 | 2048비트 이상 |
| 비밀번호 | 8자 이상 권함 |
| ASDM 시간 제한 | 1~1440분 |
설정
ssh 10.1.99.0 255.255.255.0 inside :: 이 대역에서만 SSH 허용
ssh timeout 10 :: 10분 가만히 있으면 끊음
http 10.1.99.0 255.255.255.0 inside :: ASDM 허용
http server idle-timeout 20 :: ASDM 은 20분
password-policy minimum-length 12 :: 비밀번호 길이
show ssh sessions :: 접속한 사람
조심할 것
- 관리 접속은 접근 목록(ACL)이 아니라 위의 ssh, http 줄로 허용합니다.
- 다른 포트의 IP 로는 관리 접속이 안 됩니다. 들어온 포트의 IP 로만 됩니다. VPN 으로 들어와 안쪽 IP 를 쓰려면 `management-access inside` 를 넣습니다.
- 끊기지 않은 세션이 다섯 개 남아 있으면 `ssh disconnect 번호` 로 지웁니다.

## of-asa-log | ASA 로그 기본값과 등급 | asa logging syslog 심각도 레벨 0 7 로그 등급 buffer queue flash 로그 저장 용량 | asa-922-general-config:1489-1501
등급은 0(가장 급함)부터 7(디버그)까지이고, 3으로 정하면 3, 2, 1, 0 이 모두 옵니다.
| 항목 | 기본값 |
| 기다리는 줄(queue) | 512개 |
| 내부 저장소에 쓰는 양 | 50MB 까지 |
| 남겨 둘 저장소 | 3MB |
설정
logging enable :: 로그를 켬
logging timestamp :: 시각을 붙임
logging buffer-size 1048576 :: 장비 안에 둘 양
logging buffered informational :: 6등급까지 장비 안에
logging trap informational :: 6등급까지 서버로
logging host inside 10.1.99.10 :: 로그 서버
logging message 106100 level 4 :: 메시지 하나의 등급만 바꿈
show logging queue :: 넘쳐서 버린 로그가 있는지
조심할 것
- TCP 로 로그를 보내는데 서버가 죽으면 새 접속을 모두 막습니다. `logging permit-hostdown` 을 넣어 둡니다.
- 디버그(7)는 문제를 볼 때만 잠깐 씁니다.
- 서버 두 대 이상으로 보내면 경고(4)까지만 보내는 것을 권합니다.

## of-asa-snmp | ASA SNMP 설정 | asa snmp 모니터링 snmp-server host community v3 관제 연결 | asa-922-general-config:1530-1535
v1, v2c, v3 를 함께 쓸 수 있습니다. 새로 만들면 v3 로 합니다.
snmp-server group NMS-G v3 priv :: 암호화까지 하는 그룹
snmp-server user nms NMS-G v3 auth sha256 <비밀번호> priv aes 256 <비밀번호> :: 사용자
snmp-server host inside 10.1.99.10 version 3 nms :: 물어볼 관제 서버
snmp-server enable traps snmp linkup linkdown :: 포트가 오르내리면 알림
show snmp-server statistics :: 받은 물음과 버린 수
조심할 것
- 읽기만 됩니다. SNMP 로 설정을 바꿀 수 없습니다.
- 값이 새로 바뀌는 데 시간이 걸려, 물음 사이를 5초 이상 띄웁니다.
- 이중화 두 장비를 각각 등록합니다. 엔진 ID 가 달라 v3 사용자는 두 장비에서 따로 확인합니다.

## of-asa-threat | ASA 위협 탐지(threat-detection) | asa threat-detection 위협 탐지 스캔 차단 shun basic scanning 포트 스캔 막기 | asa-922-firewall-config:450-461
버린 패킷이 갑자기 늘거나 누가 포트를 훑으면 알려 주고, 원하면 그 IP 를 막습니다.
| 종류 | 하는 일 |
| basic | 버린 수가 많으면 로그 733100. 처음부터 켜져 있음 |
| scanning | 훑는 IP 를 찾아 로그 733101. shun 을 붙이면 막음 |
| statistics | 어디로 많이 오는지 통계 |
설정
threat-detection basic-threat :: 기본 탐지
threat-detection scanning-threat shun except ip-address 10.1.0.0 255.255.0.0 :: 스캔하는 IP 를 막되 사내는 뺌
threat-detection scanning-threat shun duration 3600 :: 한 시간 막음
show threat-detection shun :: 막은 IP
clear threat-detection shun 198.51.100.7 :: 한 IP 를 풀어 줌
조심할 것
- 사내 점검 도구나 NAT 뒤의 거래처를 막을 수 있으니 예외를 먼저 넣습니다.
- 통계를 모두 켜면 메모리와 성능에 부담이 됩니다. 필요한 것만 켭니다.

## of-asa-timeout | ASA 세션 시간 기본값 | asa timeout conn 세션 유지 시간 1시간 끊김 half-closed udp icmp idle dcd 오래 켜둔 접속 끊김 | asa-922-firewall-config:402-426
아무것도 주고받지 않는 TCP 는 1시간이면 지웁니다. 오래 열어 두는 DB 접속이 1시간마다 끊기면 이 값입니다.
| 종류 | 기본값 |
| TCP(conn) | 60분 |
| 반만 닫힌 TCP(half-closed) | 10분 |
| UDP | 2분 |
| ICMP | 2초 |
| 상태를 안 보는 TCP(state bypass) | 2분 |
특정 통신만 늘리기
access-list DB extended permit tcp any host 10.1.20.50 eq 1521 :: 늘릴 통신
class-map DB-CONN :: 묶음을 만듦
 match access-list DB :: 이 목록에 맞는 것
policy-map global_policy :: 이미 있는 전체 정책
 class DB-CONN :: 그 통신에
  set connection timeout idle 8:00:00 dcd :: 8시간. dcd 는 양쪽이 살아 있는지 확인
show conn detail address 10.1.20.50 :: 세션마다 남은 시간
조심할 것
- 전체 값을 늘리면 죽은 세션이 쌓입니다. 필요한 통신만 늘립니다.
- 가장 좋은 방법은 프로그램이나 서버에서 keepalive 를 보내는 것입니다.

## of-asa-embryonic | ASA 로 반만 열린 접속 막기 | asa embryonic conn-max syn flood 반열림 접속 제한 tcp intercept per-client-max | asa-922-firewall-config:402-424
처음에는 접속 수에 제한이 없습니다. 서버마다 반만 열린 접속의 한도를 정하면 넘을 때 ASA 가 대신 답해 가짜를 거릅니다.
class-map WEB :: 묶음
 match access-list WEB-IN :: 지킬 서버로 가는 통신
policy-map OUTSIDE :: 바깥 포트용 정책
 class WEB :: 그 서버에
  set connection conn-max 5000 embryonic-conn-max 500 :: 모두 5000, 반만 열린 것 500 까지
  set connection per-client-max 100 per-client-embryonic-max 20 :: IP 하나에 100, 20 까지
service-policy OUTSIDE interface outside :: 바깥 포트에 검
show service-policy :: 지금 수와 버린 수
조심할 것
- 0 은 제한 없음입니다.
- 회사 전체가 공인 IP 하나로 오는 거래처는 per-client 한도에 걸릴 수 있습니다.
- 회선이 꽉 차는 공격은 ASA 로 못 막습니다. 통신사의 방어 서비스가 필요합니다.

## of-asa-object | ASA 객체와 객체 그룹 | asa object network object-group 객체 그룹 service fqdn 이름 주소 여러 개 묶기 | asa-922-firewall-config:34-47
IP 나 포트에 이름을 붙여 두고 규칙에서 부릅니다. 주소가 바뀌면 객체 하나만 고치면 됩니다.
object network WEB1 :: 주소 하나에 이름
 host 10.1.20.10 :: 그 주소
object-group network WEB-SERVERS :: 여러 주소 묶음
 network-object object WEB1 :: 객체를 넣음
 network-object 10.1.21.0 255.255.255.0 :: 대역도 넣음
object-group service WEB-PORTS tcp :: 포트 묶음
 port-object eq https :: 443
access-list OUT-IN extended permit tcp any object-group WEB-SERVERS object-group WEB-PORTS :: 묶음으로 쓴 규칙
show running-config object-group :: 묶음 보기
조심할 것
- 이름은 64자까지입니다.
- 묶음끼리 곱해져 실제 규칙 수가 크게 늡니다. `object-group-search access-control` 로 메모리를 아낄 수 있습니다.
- 도메인 이름(FQDN) 객체는 주소가 100개를 넘는 이름에는 잘 안 맞습니다. 큰 서비스는 다른 방법을 씁니다.
- NAT 에는 IPv4 와 IPv6 를 섞은 묶음이나 FQDN 을 쓸 수 없습니다.

## of-asa-inspect | ASA 기본 검사 목록 | asa inspect 기본 검사 global_policy inspection_default icmp ftp sip 검사 끄기 켜기 | asa-922-firewall-config:243-244
처음부터 `global_policy` 하나가 모든 포트에 걸려 FTP, DNS, SIP 등을 검사합니다. ICMP 는 빠져 있어서 핑의 답이 안 돌아옵니다.
policy-map global_policy :: 이미 있는 정책을 고침
 class inspection_default :: 기본 검사 묶음
  inspect icmp :: 핑의 답을 받아 줌
  no inspect sip :: 전화가 이상하면 SIP 검사를 뺌
show service-policy :: 검사한 수와 버린 수
clear conn address 10.1.30.10 :: 고친 것을 지금 세션에도 적용
조심할 것
- 전체 정책은 하나만 걸 수 있습니다. 새로 만들지 말고 있는 것을 고칩니다.
- 포트에 건 정책이 같은 기능에서는 전체 정책보다 먼저입니다.
- 이미 열린 세션에는 고친 것이 적용되지 않습니다.

## of-asa-umbrella | ASA 와 Umbrella DNS 연결 | asa umbrella 엄브렐러 dns 보안 연동 dnscrypt token umbrella-global | asa-922-firewall-config:129-132
사용자의 DNS 물음을 Umbrella 로 보내 악성 도메인을 이름 풀이 단계에서 막습니다. PC 에 프로그램을 안 깔아도 됩니다.
umbrella-global :: Umbrella 연결 설정
 token <토큰> :: Umbrella 화면에서 받은 값
policy-map type inspect dns preset_dns_map :: DNS 검사 정책
 parameters :: 세부 값
  umbrella :: 물음에 표시를 붙여 보냄
  dnscrypt :: 물음을 암호화
show service-policy inspect dns detail :: 보낸 수와 등록 상태
조심할 것
- api.opendns.com 까지 IPv4 로 인터넷이 돼야 등록됩니다.
- 암호화를 켜면 UDP 443 도 검사 대상에 들어 있어야 합니다.
- 사내 도메인은 예외(local-domain-bypass)로 빼야 사내 DNS 가 답합니다.

## of-asa-vmattr | ASA 규칙에 VM 속성 쓰기 | asa attribute-based access control vcenter 속성 vm 태그로 규칙 vmagent object network-attribute | asa-922-firewall-config:141
IP 대신 vCenter 에서 VM 에 붙인 속성(예: 역할=웹)으로 규칙을 씁니다. VM 의 IP 가 바뀌어도 규칙을 안 고칩니다.
attribute source-group VMAgent :: vCenter 와 이을 묶음
 host 10.1.99.20 username asa-ro password <비밀번호> :: vCenter 주소와 읽기 계정
object network attribute WEB-VM :: 속성으로 만든 객체
 attribute VMAgent custom.role value Web :: 역할이 Web 인 VM
show attribute source-group :: 연결 상태. Active 여야 함
조심할 것
- 30초마다 3번 확인해 안 되면 끊긴 것으로 봅니다.
- 처음에는 ESXi 와 vCenter 만 됩니다.

## of-asa-dhcp | ASA 를 DHCP 서버로 쓰기 | asa dhcpd address dhcprelay dhcp 서버 릴레이 지점 방화벽 dhcp | asa-922-general-config:945
작은 지점에서 ASA 가 직접 IP 를 나눠 주거나, 본사 DHCP 서버로 넘겨 줍니다. 한 포트에 둘 다 켤 수는 없습니다.
직접 나눠 주기
dhcpd address 10.1.10.100-10.1.10.200 inside :: 나눠 줄 범위
dhcpd dns 10.1.99.5 8.8.8.8 interface inside :: DNS
dhcpd lease 28800 interface inside :: 8시간 빌려 줌
dhcpd enable inside :: 켬
본사로 넘기기
dhcprelay server 10.1.99.5 outside :: DHCP 서버와 그쪽 포트
dhcprelay enable inside :: PC 가 있는 포트에서 받음
확인
show dhcpd binding :: 나눠 준 IP
show dhcprelay statistics :: 넘긴 수
조심할 것
- 게이트웨이는 ASA 포트의 IP 로 저절로 갑니다. 투명 모드면 `dhcpd option 3 ip` 로 직접 적습니다.
- 범위는 그 포트의 대역 안이어야 합니다.

## of-asa-cert | ASA 인증서와 열쇠 | asa trustpoint 인증서 설치 crypto ca rsa ecdsa 열쇠 기본 pkcs12 갱신 | asa-922-general-config:957-975
인증서를 담는 그릇(trustpoint)을 만들고, 요청서를 뽑아 발급받은 뒤 넣습니다.
| 항목 | 기본값 | 가장 크게 |
| RSA | 2048비트 | 4096비트 |
| ECDSA | 384비트 | 521비트 |
순서
crypto key generate rsa label VPN-KEY modulus 2048 :: 열쇠를 만듦
crypto ca trustpoint VPN-TP :: 인증서 그릇
 enrollment terminal :: 화면에 붙여 넣는 방식
 fqdn vpn.example.com :: 접속할 이름
 subject-name CN=vpn.example.com :: 인증서의 이름
 keypair VPN-KEY :: 쓸 열쇠
crypto ca authenticate VPN-TP :: 발급 기관 인증서를 넣음
crypto ca enroll VPN-TP :: 요청서를 뽑음
crypto ca import VPN-TP certificate :: 받은 인증서를 넣음
ssl trust-point VPN-TP outside :: 바깥 포트의 접속에 씀
show crypto ca certificates :: 만료일
이미 파일(.pfx)이 있으면
crypto ca import VPN-TP pkcs12 <비밀번호> :: base64 로 바꾼 내용을 붙여 넣음
조심할 것
- 중간 인증서를 빠뜨리면 휴대폰에서만 경고가 뜹니다.
- 시각이 틀리면 멀쩡한 인증서도 만료로 봅니다. NTP 를 먼저 맞춥니다.

## of-asa-aaa | ASA 의 RADIUS, TACACS+ 기본값 | asa aaa-server radius tacacs timeout 기본 10초 server group 서버 안되면 local 로컬 인증 전환 | asa-922-general-config:1288-1300
서버가 대답을 안 하면 10초 기다리고, 그 묶음 전체가 안 되면 10분 동안 다시 묻지 않습니다.
| 항목 | 기본값 |
| 답을 기다리는 시간 | 10초(1~300) |
| 묶음을 쉬게 하는 시간 | 10분 |
| 다시 묻는 간격 | 1~10초 |
설정
aaa-server ISE protocol radius :: 서버 묶음
aaa-server ISE (inside) host 10.1.99.30 :: 서버 주소와 그쪽 포트
 key <비밀번호> :: 서버와 맞춘 비밀번호
aaa authentication ssh console ISE LOCAL :: SSH 는 서버로 확인. 서버가 죽으면 장비 안 계정
test aaa-server authentication ISE host 10.1.99.30 username kim password <비밀번호> :: 시험
show aaa-server :: 서버 상태와 실패 수
조심할 것
- LOCAL 은 서버가 대답이 없을 때만 씁니다. 비밀번호가 틀린 것이면 넘어가지 않습니다.
- 장비 안 계정 하나는 꼭 남겨 둡니다.

## of-asa-eem | ASA 에서 정한 시각이나 로그에 명령 돌리기 | asa eem event manager applet 자동 실행 예약 명령 로그 나오면 명령 자동 | asa-922-general-config:1431-1440
정한 시각이 되거나 어떤 로그가 나오면 명령을 저절로 돌려 결과를 파일로 남깁니다. 가끔 나는 장애를 잡을 때 씁니다.
event manager applet CAPTURE-CPU :: 이름
 event timer watchdog time 300 :: 300초마다
 action 0 cli command "show cpu usage" :: 돌릴 명령
 action 1 cli command "show conn count" :: 둘째 명령
 output file append disk0:/cpu.txt :: 파일에 이어 적음
show running-config event manager :: 넣은 것 보기
조심할 것
- 설정 모드 명령은 돌릴 수 없습니다. 보는 명령을 씁니다.
- 이름은 32자까지입니다.
- 파일이 계속 커지니 일이 끝나면 지웁니다.

## of-asa-capture | ASA 패킷 잡기 | asa capture 패킷 캡처 packet capture asp-drop 버린 패킷 잡기 pcap 받기 | asa-922-general-config:1446
포트를 지나는 패킷을 장비 안에 담아 두고 파일로 받아 볼 수 있습니다.
capture CIN interface inside match tcp host 10.1.10.5 host 203.0.113.50 eq 443 :: 안쪽 포트에서 이 통신만
capture COUT interface outside match tcp any host 203.0.113.50 eq 443 :: 바깥 포트에서도
capture DROP type asp-drop all :: ASA 가 버린 것과 까닭
show capture CIN :: 화면으로 봄
copy /pcap capture:CIN tftp://10.1.99.10/cin.pcap :: 와이어샤크 파일로 받음
no capture CIN :: 지움
읽는 법
- CIN 에만 있고 COUT 에 없으면 ASA 가 버린 것입니다. DROP 을 봅니다.
- 둘 다 있는데 답이 없으면 바깥쪽 문제입니다.
조심할 것
- 바깥 포트에서는 NAT 로 바뀐 IP 가 보입니다. 안쪽 IP 로 찾으면 안 나옵니다.
- 다 보면 꼭 지웁니다.

## of-asa-image | ASA OS 와 ASDM 파일 바꾸기 | asa boot system asdm image copy disk0 업그레이드 파일 올리기 한 대 | asa-922-general-config:1387-1393
파일을 올리고, 다음에 켤 때 쓸 파일을 적은 뒤 다시 켭니다.
dir disk0: :: 남은 자리
copy tftp://10.1.99.10/asa9-22-smp-k8.bin disk0: :: OS 파일을 올림
verify /sha-512 disk0:/asa9-22-smp-k8.bin :: 파일이 깨지지 않았는지
boot system disk0:/asa9-22-smp-k8.bin :: 켤 때 쓸 파일
asdm image disk0:/asdm-722.bin :: ASDM 파일
write memory :: 저장
reload :: 다시 켬
show version :: 버전
조심할 것
- 이미 적힌 `boot system` 이 있으면 그것을 먼저 씁니다. `no boot system` 으로 지우고 새로 적습니다.
- ASDM 은 OS 버전과 맞는 것이어야 합니다.
- Firepower, Secure Firewall 장비는 OS 와 ASDM 이 묶인 파일(SPA) 하나로 올립니다.

## of-asa-l2l | ASA L2L 설정 요점(IKEv2, crypto map) | asa crypto map ikev2 l2l pfs rri tunnel-group 역방향 경로 1단계 2단계 값 | asa-922-vpn-config:24-230
IKEv2 정책, 암호 묶음, 상대(tunnel-group), 태울 통신, crypto map 다섯 가지를 맞춥니다.
crypto ikev2 policy 10 :: 1단계
 encryption aes-256 :: 암호
 integrity sha256 :: 변조 확인
 group 19 :: 열쇠 만드는 방법
 lifetime seconds 86400 :: 하루
crypto ikev2 enable outside :: 바깥 포트에서 받음
crypto ipsec ikev2 ipsec-proposal AES256 :: 2단계
 protocol esp encryption aes-256 :: 암호
 protocol esp integrity sha-256 :: 변조 확인
tunnel-group 198.51.100.2 type ipsec-l2l :: 상대 IP
tunnel-group 198.51.100.2 ipsec-attributes :: 상대와 맞출 값
 ikev2 local-authentication pre-shared-key <비밀번호> :: 우리 비밀번호
 ikev2 remote-authentication pre-shared-key <비밀번호> :: 상대 비밀번호
access-list VPN-A extended permit ip 10.1.0.0 255.255.0.0 10.2.0.0 255.255.0.0 :: 태울 통신
crypto map OUTMAP 10 match address VPN-A :: 그 통신을
crypto map OUTMAP 10 set peer 198.51.100.2 :: 이 상대로
crypto map OUTMAP 10 set ikev2 ipsec-proposal AES256 :: 이 암호로
crypto map OUTMAP interface outside :: 바깥 포트에 검
nat (inside,outside) source static LAN-A LAN-A destination static LAN-B LAN-B no-proxy-arp route-lookup :: VPN 은 NAT 에서 뺌
show vpn-sessiondb l2l :: 터널과 주고받은 양
조심할 것
- 상대와 태울 통신이 거울처럼 맞아야 합니다.
- NAT 예외를 빠뜨리면 터널은 맺어지는데 통신이 안 됩니다. 가장 흔한 실수입니다.
- 태울 통신을 any any 로 적었으면 `reverse-route` 를 넣지 않습니다. 기본 경로가 흔들립니다.
- PFS 를 쓰면 양쪽 그룹이 같아야 합니다.

## of-asa-vti | ASA 의 VTI | asa vti tunnel interface 터널 인터페이스 경로 기반 vpn asa route-based tunnel protection ipsec profile | asa-922-vpn-config:291-300
ASA 에서도 터널 인터페이스를 만들어 경로로 VPN 을 태울 수 있습니다. crypto map 의 긴 접근 목록이 필요 없습니다.
| 항목 | 값 |
| 터널 수 | 장비마다 1024개까지 |
| 터널 번호 | 0~10413 |
| 터널 위 라우팅 | BGP, OSPF, EIGRP |
설정
crypto ipsec profile VTI-PROF :: 터널에 걸 암호 묶음
 set ikev2 ipsec-proposal AES256 :: 2단계 암호
interface Tunnel1 :: 터널
 nameif vti-branch :: 이름
 ip address 172.16.10.1 255.255.255.252 :: 터널 IP
 tunnel source interface outside :: 우리 쪽 포트
 tunnel destination 198.51.100.2 :: 상대 IP
 tunnel mode ipsec ipv4 :: IPsec 터널
 tunnel protection ipsec profile VTI-PROF :: 암호화
route vti-branch 10.2.0.0 255.255.0.0 172.16.10.2 :: 지점 대역을 터널로
show interface tunnel 1 :: up/up 인지
조심할 것
- 터널로 들어온 통신도 접근 목록의 검사를 받습니다. `sysopt connection permit-vpn` 이 있어도 VTI 에 건 목록은 봅니다.
- 바깥 포트와 VTI 의 보안 레벨이 같으면 `same-security-traffic permit inter-interface` 가 필요할 수 있습니다.
- 상대도 경로 기반이어야 편합니다.

## of-asa-ravpn | ASA 원격 접속 VPN 기본값 | asa anyconnect secure client group-policy vpn-idle-timeout 30분 끊김 주소 할당 dpd vpn-simultaneous-logins | asa-922-vpn-config:148-163
직원이 30분 동안 아무것도 안 하면 VPN 이 끊깁니다. 이 값은 그룹 정책에서 바꿉니다.
| 항목 | 기본값 |
| 가만히 있을 때 끊는 시간 | 30분 |
| 상대 확인(DPD) | 30초 |
| 한 계정의 동시 접속 | 3 |
| 원격 접속 기본 그룹 | DefaultRAGroup |
| 사이트 간 기본 그룹 | DefaultL2Lgroup |
설정
group-policy EMP attributes :: 직원용 정책
 vpn-idle-timeout 60 :: 60분
 vpn-session-timeout 720 :: 아무리 써도 12시간이면 끊음
 vpn-simultaneous-logins 1 :: 한 계정에 한 대
 split-tunnel-policy tunnelspecified :: 회사 대역만 VPN 으로
 split-tunnel-network-list value SPLIT :: 그 대역 목록
show vpn-sessiondb anyconnect :: 접속한 사람
vpn-sessiondb logoff name kim :: 한 사람을 끊음
조심할 것
- 정책에 적지 않은 값은 기본 정책(DfltGrpPolicy)을 따릅니다. 기본 정책을 고치면 모두 바뀝니다.
- 이미 접속한 사람에게는 다시 접속해야 적용됩니다.

## of-asa-vpnpool | ASA VPN 사용자에게 IP 주기 | asa vpn ip pool 주소 할당 ip local pool vpn-addr-assign reuse-delay vpn 주소 고정 | asa-922-vpn-config:202-204
세 곳에서 줄 수 있습니다. 인증 서버(AAA), DHCP 서버, 장비 안의 범위 순으로 찾습니다.
ip local pool VPNPOOL 10.1.200.10-10.1.200.250 mask 255.255.255.0 :: 나눠 줄 범위
tunnel-group EMP general-attributes :: 직원 접속 그룹
 address-pool VPNPOOL :: 이 범위에서
vpn-addr-assign local reuse-delay 5 :: 쓰고 난 IP 는 5분 뒤에 다시
show ip local pool VPNPOOL :: 쓰는 수와 남은 수
한 사람에게 늘 같은 IP 주기
username kim attributes :: 장비 안 계정이면
 vpn-framed-ip-address 10.1.200.50 255.255.255.0 :: 정해 줌
조심할 것
- 다시 쓰는 시간은 0~480분입니다. 방화벽 세션이 남아 엉키면 늘립니다.
- 안쪽 라우터에 이 대역의 경로가 ASA 로 있어야 답이 돌아옵니다.

## of-asa-l2tp | ASA 로 윈도우 기본 VPN(L2TP) 받기 | asa l2tp over ipsec 윈도우 기본 vpn 프로그램 없이 휴대폰 기본 vpn | asa-922-vpn-config:62-65
윈도우와 휴대폰에 들어 있는 VPN 으로 접속하게 합니다. 따로 깔 것이 없지만 옛 방식(IKEv1)입니다.
| 항목 | 값 |
| 한 장비의 터널 | 4096개까지 |
| 신호 간격 | 60초 |
| 윈도우가 받는 가장 짧은 유효 시간 | 300초 |
맞출 것
- 2단계 암호 묶음은 전송 모드(transport)로 둡니다. 터널 모드면 윈도우가 접속하지 못합니다.
- 접속 그룹은 DefaultRAGroup 을 씁니다. 사전 공유키를 쓰면 다른 그룹으로 나눌 수 없습니다.
- 비밀번호 확인은 MS-CHAPv2 로 합니다. 장비 안 계정은 `mschap` 을 붙여 만듭니다.
- 새로 만들면 Secure Client(IKEv2, SSL)를 먼저 생각합니다.
show vpn-sessiondb detail ra-ikev1-ipsec :: 접속한 사람

## of-asa-hostscan | ASA 접속 전에 PC 검사(HostScan) | asa hostscan secure firewall posture dap 백신 검사 접속 전 검사 dynamic access policy | asa-922-vpn-config:287-288
VPN 에 접속할 때 PC 의 백신, OS, 패치를 살펴 정책(DAP)으로 접속을 허용하거나 막습니다.
webvpn :: 원격 접속 설정
 hostscan image disk0:/secure-firewall-posture-5.0.pkg :: 검사 프로그램 파일
 hostscan enable :: 켬
show webvpn hostscan :: 켜졌는지
순서
1) 파일을 disk0 에 올리고 켭니다.
2) ASDM 의 Dynamic Access Policies 에서 "백신이 없으면 거절" 같은 규칙을 만듭니다.
3) 시험 계정으로 접속해 어떤 규칙에 걸렸는지 봅니다.
조심할 것
- 버전 4.x 의 이름은 HostScan, 5.x 부터는 Secure Firewall Posture 입니다. 파일 이름이 다릅니다.
- Secure Client 의 Premier 라이선스가 필요합니다.
- 규칙에 하나도 안 걸리면 기본 규칙(DfltAccessPolicy)이 적용됩니다. 처음 값은 허용이니 거절로 바꿀지 정합니다.

## of-asa-vpnlb | ASA VPN 부하 분산 | asa vpn load-balancing 여러 대 vpn 접속 나누기 cluster ip priority | asa-922-vpn-config:82
VPN 접속을 여러 ASA 가 나눠 받습니다. 직원은 대표 IP 하나로 접속하고, 맡은 장비가 가장 한가한 장비로 돌려보냅니다.
vpn load-balancing :: 부하 분산 설정
 cluster ip address 203.0.113.100 :: 대표 IP
 cluster key <비밀번호> :: 장비끼리 맞출 비밀번호
 cluster encryption :: 장비끼리 이야기를 암호화
 priority 10 :: 대표를 맡을 우선순위. 1~10
 participate :: 참여
show vpn load-balancing :: 장비마다 접속 수
조심할 것
- 장비마다 받을 수 있는 사람 수가 달라도 비율로 나눕니다.
- 돌려보낼 때 장비의 실제 이름으로 접속하므로, 인증서에 모든 장비의 이름이 들어 있어야 경고가 안 뜹니다.
- 이중화(failover)와 다릅니다. 장비가 죽으면 그 장비의 사용자는 다시 접속해야 합니다.

## of-asa-bfd | ASA BFD | asa bfd 빠른 장애 감지 bfd template bgp ospf fast detection | asa-922-general-config:1056-1059
라우팅 이웃이 죽은 것을 몇 초가 아니라 1초 안에 알아챕니다. 옆 장비도 BFD 를 켜야 합니다.
bfd-template single-hop FAST :: 틀을 만듦
 interval both 300 :: 300밀리초마다. 몇 번 놓치면 끊을지는 multiplier 로
interface GigabitEthernet1/1 :: 이웃이 있는 포트
 bfd template FAST :: 틀을 검
router bgp 65001 :: BGP 에서
 address-family ipv4 unicast :: IPv4
  neighbor 203.0.113.1 fall-over bfd :: BFD 가 끊기면 이웃도 끊음
show bfd neighbors :: Up 인지
조심할 것
- echo 방식은 IPv6 에서 안 됩니다.
- 회선이 흔들리는 곳에서 너무 짧게 하면 이웃이 자주 끊깁니다.

## of-asa-ospf | ASA OSPF 기본값 | asa ospf hello dead 기본값 router ospf asa nameif area 재분배 | asa-922-general-config:1142-1146
시스코 라우터와 같은 방식이고, 대역을 와일드카드가 아니라 서브넷 마스크로 적는 점이 다릅니다.
| 항목 | 기본값 |
| hello | 10초(브로드캐스트), 30초(NBMA) |
| dead | hello 의 4배 |
| 재전송 | 5초 |
| 프로세스 | 2개까지 |
설정
router ospf 1 :: OSPF 를 켬
 router-id 10.255.0.1 :: 장비 번호
 network 10.1.10.0 255.255.255.0 area 0 :: 서브넷 마스크로 적음
 default-information originate :: 기본 경로를 알림
 passive-interface outside :: 바깥으로는 안 보냄
show ospf neighbor :: FULL 인지
조심할 것
- 와일드카드(0.0.0.255)로 적으면 안 됩니다.
- 다른 것에서 받은 경로를 넘길 때 `subnets` 를 붙입니다.

## of-asa-eigrp | ASA EIGRP 기본값 | asa eigrp hello hold 기본값 5초 15초 router eigrp | asa-922-general-config:1230-1249
| 항목 | 기본값 |
| hello | 5초 |
| hold | 15초 |
router eigrp 100 :: AS 번호. 이웃과 같아야 함
 no auto-summary :: 대역을 저절로 합치지 않음
 network 10.1.0.0 255.255.0.0 :: 참여할 대역. 서브넷 마스크로
 passive-interface outside :: 바깥으로는 안 보냄
show eigrp neighbors :: 이웃
조심할 것
- 다른 프로토콜의 경로를 넘길 때는 metric 다섯 값을 함께 적거나 `default-metric` 을 넣어야 합니다. 없으면 안 넘어갑니다.

## of-asa-switchport | ASA 작은 장비의 스위치 포트 | firepower 1010 asa 5506 switch port 스위치 포트 vlan interface 1210 1220 poe 소형 방화벽 | asa-922-general-config:756-769
Firepower 1010, Secure Firewall 1210, 1220 은 포트를 스위치처럼 쓸 수 있습니다. 작은 지점에서 스위치 없이 PC 를 바로 꽂습니다.
interface Vlan10 :: VLAN 의 게이트웨이
 nameif inside :: 이름
 security-level 100 :: 안쪽
 ip address 10.1.10.1 255.255.255.0 :: 게이트웨이 IP
interface Ethernet1/2 :: PC 를 꽂을 포트
 switchport :: 스위치 포트로
 switchport access vlan 10 :: VLAN 10
 no shutdown :: 켬
show switch vlan :: VLAN 과 포트
조심할 것
- VLAN 은 1~4070 번을 씁니다. 이름 붙인 인터페이스는 60개까지입니다.
- STP 가 없습니다. 스위치와 두 줄로 이으면 루프가 납니다.
- 1210CP 는 5~8번 포트로 PoE 를 줍니다. 포트마다 30W, 모두 합쳐 120W 입니다.

## of-asa-vxlan | ASA VXLAN 과 GENEVE | asa vxlan vtep nve geneve aws gateway load balancer vni | asa-922-general-config:800-826
ASA 가 VXLAN 터널의 끝(VTEP)이 되어 VNI 사이를 검사할 수 있습니다. AWS 의 게이트웨이 로드 밸런서와는 GENEVE 로 붙습니다.
| 항목 | 값 |
| VXLAN 포트 | UDP 4789 |
| GENEVE 포트 | UDP 6081(AWS 에서 바꾸면 안 됨) |
nve 1 :: 터널 묶음. 장비에 하나
 encapsulation vxlan :: VXLAN
 source-interface outside :: 터널이 나갈 포트
interface vni 100 :: VNI 하나
 segment-id 10100 :: VNI 번호
 vtep-nve 1 :: 위 묶음을 씀
 nameif app :: 이름
show interface vni 100 :: 상태
조심할 것
- 터널이 지나는 포트의 MTU 를 1554 이상으로 키웁니다.

## of-asa-isa | ISA 3000 의 특별한 점 | isa 3000 산업용 방화벽 hardware bypass 하드웨어 바이패스 공장 투명 모드 기본 | asa-922-general-config:912
공장에서 쓰는 작은 ASA 입니다. 전원이 나가면 포트 두 개씩을 직접 이어 통신을 살립니다(하드웨어 바이패스).
- 처음 켜면 투명 모드입니다. 다른 ASA 는 라우티드 모드로 나옵니다.
- 바이패스 중에는 검사를 하지 않습니다. 짝지은 포트끼리만 통신됩니다.
hardware-bypass GigabitEthernet 1/1-1/2 :: 전원이 나가면 이 두 포트를 이음
show hardware-bypass :: 지금 상태
조심할 것
- 전원이 돌아온 뒤에도 계속 바이패스하게 하는 옵션(sticky)이 있습니다. 넣었으면 손으로 풀어야 검사가 다시 됩니다.

## of-asa-license | ASA 스마트 라이선스 요점 | asa smart license 등록 토큰 air-gapped 폐쇄망 라이선스 카운트 컨텍스트 라이선스 license smart feature tier | asa-922-general-config:168-186
장비가 시스코 계정에 등록해 쓸 권한을 받아 옵니다. 폐쇄망이면 사내에 라이선스 서버(Smart Software Manager On-Prem)를 둡니다.
license smart :: 라이선스 설정
 feature tier standard :: 기본 권한
 feature strong-encryption :: 강한 암호. 계정이 허용할 때
license smart register idtoken <토큰> :: 계정에서 만든 토큰으로 등록
show license all :: 등록과 만료 상태
조심할 것
- 시각과 DNS 가 맞고 tools.cisco.com 이나 smartreceiver.cisco.com 으로 443 이 열려야 합니다.
- 이중화에서는 두 장비의 컨텍스트 수가 합쳐집니다. 하지만 그 모델의 한도를 넘지는 못합니다.
- 강한 암호 권한이 없으면 VPN 이나 ASDM 이 안 될 수 있습니다.
