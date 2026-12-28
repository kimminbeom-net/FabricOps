@ qos | QoS | QoS, 큐오에스, 서비스 품질, Quality of Service, LLQ, 셰이핑, 폴리싱, 트래픽 우선순위, DSCP | c-qos | q-qos | b-qosterm b-dscp auto-qos v-shape-police
= 한마디로
QoS 는 회선이 붐빌 때 중요한 통신을 먼저 보내는 기술입니다. 대역폭을 늘려 주지는 않고, 모자랄 때 누구를 먼저 보낼지 정합니다.
= 언제 효과가 있나
- 100M 회선에 음성, 영상, 백업이 함께 지나갈 때
- 회선이 늘 비어 있으면 효과가 없습니다. 늘 꽉 차 있으면 증설이 답입니다.
= 처리 순서
| 단계 | 하는 일 |
| 분류 | 어떤 통신인지 구분(ACL, 앱) |
| 표시 | DSCP 값을 붙임. 다음 장비는 값만 보고 처리 |
| 대기열 | 종류별로 줄을 세우고 몫을 나눔 |
| 셰이핑 | 넘치면 쌓아 두고 천천히 보냄 |
| 폴리싱 | 넘치면 버림 |
= 자주 쓰는 표시값
| 종류 | DSCP |
| 음성 | EF (46) |
| 영상 회의 | AF41 (34) |
| 통화 신호 | CS3 (24) |
| 중요 업무 | AF31 (26), AF21 (18) |
| 일반 | 0 |
| 백업, 업데이트 | CS1 (8) |
= 설계 요령
- 종류는 4개면 충분합니다: 음성, 중요 업무, 일반, 백업. 12개로 나누면 관리가 안 됩니다.
- 음성은 우선 대기열(LLQ)에 넣고 회선의 33% 를 넘지 않게 합니다. 나머지가 굶습니다.
- 병목은 대부분 지점의 회선 쪽 나가는 방향입니다. 거기에 먼저 겁니다.
- 1G 포트에 100M 회선이 붙어 있으면 라우터는 막힌 줄 모릅니다. 95M 정도로 셰이핑한 안쪽에 대기열을 둡니다.
- PC 가 붙인 표시는 믿지 않고 스위치 입구에서 다시 정합니다.
- 인터넷 구간에서는 상대가 표시를 지켜 준다는 보장이 없습니다.
= 확인하는 법
show policy-map interface GigabitEthernet0/0/0 :: 종류별 양과 버린 수. 음성에서 드롭이 있으면 몫이 부족
= 자주 나는 문제
| 증상 | 원인 |
| 걸었는데 효과 없음 | 셰이핑이 없어 붐빔이 회선 쪽에서 생김, 방향이 반대 |
| 모두 기본으로 분류됨 | 앞 장비가 DSCP 를 0 으로 바꿈 |
| 받는 쪽이 느림 | 들어오는 트래픽은 상대가 보내는 쪽에서 조절해야 함 |

@ snmp | SNMP | SNMP, 에스엔엠피, MIB, OID, SNMP 트랩, Simple Network Management Protocol | c-snmp3 | q-snmp | b-snmphow b-mib snmp snmp-v3 ts-snmpnms v-snmp23 v-poll-trap
= 한마디로
SNMP 는 감시 서버가 네트워크 장비의 상태(트래픽, CPU, 온도, 포트)를 숫자로 읽어 가는 표준 프로토콜입니다(UDP 161, 알림은 162).
= 동작 방식
| 방식 | 먼저 말하는 쪽 | 쓰임 |
| 폴링(GET) | 서버가 1~5분마다 물음 | 그래프, 상태 확인 |
| 트랩 | 장비가 바로 알림 | 포트 다운, 전원 고장 |
값마다 주소(OID)가 있고, 그 주소의 설명서가 MIB 입니다. 예: 1.3.6.1.2.1.1.3 은 켜진 시간.
= 버전
| 버전 | 인증 | 암호화 |
| v1, v2c | 커뮤니티 문자열(그대로 보임) | 없음 |
| v3 | 계정과 비밀번호 | 있음(authPriv) |
새로 만들면 v3 를 쓰고, v2c 를 꼭 써야 하면 읽기 전용으로 하고 ACL 로 감시 서버만 허용합니다. public, private 는 반드시 바꿉니다.
= 무엇을 감시하나
- 포트 상태와 트래픽: 1G 이상은 64비트 값(ifHCInOctets)을 써야 합니다. 32비트는 1G 에서 약 34초면 한 바퀴 돌아 그래프가 틀립니다.
- CPU, 메모리, 온도, 전원, 팬
- 포트 오류와 드롭
- OSPF, BGP, HSRP 상태
= 자주 나는 문제
| 증상 | 원인 |
| 응답 없음 | ACL, UDP 161, 커뮤니티 틀림, VRF |
| v3 만 안 됨 | 인증, 암호 방식 불일치. 장비 이름(engineID)을 바꾼 뒤 계정이 무효 |
| 포트 이름이 뒤바뀜 | 재부팅 뒤 번호가 바뀜. snmp-server ifindex persist |
| 장비 CPU 가 오름 | 너무 자주, 너무 많은 항목을 물음 |
snmpwalk -v3 -l authPriv -u mon -a SHA -A <인증 비밀번호> -x AES -X <암호화 비밀번호> 10.10.1.1 1.3.6.1.2.1.1 :: 감시 서버에서 직접 시험

@ syslog | syslog(로그 서버) | syslog, 시스로그, 로그 서버, 로그서버, 장비 로그, logging | c-rsyslog | q-ntplog | syslog ios-syslog-conf s-logkeep log-updown v-snmp-syslog
= 한마디로
syslog 는 장비에서 일어난 일을 글로 남기고 로그 서버로 보내는 표준입니다(UDP 514, TCP 514, TLS 6514).
= 왜 필요한가
장비 안의 로그는 양이 적고 재부팅하면 사라집니다. 정작 장애로 꺼졌을 때 볼 것이 없습니다. 서버에 모아야 원인을 찾을 수 있습니다.
= 심각도
| 번호 | 이름 | 예 |
| 0 | emergencies | 쓸 수 없음 |
| 1 | alerts | 온도 위험 |
| 2 | critical | 하드웨어 고장 |
| 3 | errors | 포트 up/down(LINK-3) |
| 4 | warnings | 설정 불일치 |
| 5 | notifications | 설정 변경, OSPF 이웃 변화 |
| 6 | informational | ACL 기록 |
| 7 | debugging | 디버그 |
숫자가 작을수록 심각합니다. 보통 6까지 서버로 보내고, 알림은 0~4 와 고른 몇 개만 받습니다.
= 로그 읽는 법
%LINEPROTO-5-UPDOWN: Line protocol on Interface Gi1/0/1, changed state to down
LINEPROTO 는 종류, 5 는 심각도, UPDOWN 은 내용의 이름입니다. 검색할 때는 LINEPROTO-5-UPDOWN 을 통째로 찾습니다.
= 설정
service timestamps log datetime msec localtime show-timezone
logging buffered 1000000 informational
logging host 10.10.30.20
logging trap informational
logging source-interface Loopback0
no logging console
콘솔로 로그를 뿌리면 장비가 느려질 수 있어 끕니다.
= 바로 알림을 걸 만한 로그
MACFLAP_NOTIF(루프), ERR_DISABLE, 전원과 팬, OSPF 와 BGP 이웃 끊김, HSRP 전환, 로그인 실패 반복, SYS-5-CONFIG_I(누가 설정을 바꿈)
= 자주 나는 문제
| 증상 | 원인 |
| 서버에 안 쌓임 | UDP 514 막힘, 출발지 IP 가 등록과 다름, VRF |
| 시각이 이상함 | NTP, 시간대 |
| 디스크가 참 | 보관 기간과 압축(logrotate) |

@ netflow | NetFlow | NetFlow, 넷플로우, 넷플로, IPFIX, sFlow, 트래픽 분석, Flexible NetFlow | | q-netflow | netflow v-snmp-netflow v-netflow-sflow
= 한마디로
NetFlow 는 누가 누구와 무엇으로 얼마나 통신했는지 기록해 서버로 보내는 기능입니다. 통신 내용이 아니라 통화 기록과 비슷합니다.
= 언제 쓰나
- 회선이 꽉 찼을 때 원인 PC 나 서버를 찾을 때(SNMP 는 양만 알려 줌)
- 증설이 필요한지, 업무 때문인지 판단할 때
- 사고 뒤 어디로 자료가 나갔는지 볼 때
= 동작 방식
1. 출발지와 목적지 IP, 포트, 프로토콜, 인터페이스 등이 같은 패킷을 한 흐름으로 셉니다.
2. 흐름이 끝나거나 시간이 되면 수집 서버로 보냅니다(보통 UDP 2055, 4739, 9995).
3. 서버가 모아 순위와 그래프로 보여 줍니다.
= 설정(Catalyst 9000)
flow record REC
 match ipv4 source address
 match ipv4 destination address
 match ipv4 protocol
 match transport source-port
 match transport destination-port
 match interface input
 collect counter bytes long
 collect counter packets long
flow exporter EXP
 destination 10.10.30.25
 source Loopback0
 transport udp 2055
flow monitor MON
 record REC
 exporter EXP
 cache timeout active 60
interface TenGigabitEthernet1/1/1
 ip flow monitor MON input
= 설정 요령
- active 시간을 60초로 둡니다. 기본값이 1800초인 장비에서는 긴 통신이 30분 뒤에야 한꺼번에 나타나 그래프가 틀립니다.
- 들어오는 방향만 모든 L3 인터페이스에 걸면 중복 없이 다 잡힙니다.
- 사용자 구간보다 인터넷 회선과 지점 회선부터 합니다.
- 서버의 저장 공간을 계산합니다. 자료가 빨리 쌓입니다.
= 수집 서버
무료로는 nfdump/NfSen, ntopng, ElastiFlow 가 있고, PRTG, SolarWinds 같은 유료 제품도 있습니다.
show flow monitor MON cache sort highest counter bytes long top 10 :: 서버 없이 장비에서 많이 쓰는 10개 보기

@ monitoring | 네트워크 모니터링 | 네트워크 모니터링, 모니터링, 네트워크 감시, NMS, 관제, 자빅스, Zabbix, PRTG, Prometheus, 프로메테우스, Grafana, 그라파나 | c-snmp3 | q-snmp | m-tools f-monitor m-capacity ts-snmpnms v-zabbix-prom v-snmp-syslog
= 한마디로
모니터링은 사용자가 전화하기 전에 문제를 먼저 알고, 나중에 원인을 찾을 기록을 남기는 일입니다.
= 네 가지를 함께 봅니다
| 방법 | 알려 주는 것 |
| 핑 | 살아 있는지, 지연과 손실 |
| SNMP | 사용률, CPU, 온도, 포트 |
| syslog | 무슨 일이 있었는지 |
| NetFlow | 누가 회선을 쓰는지 |
여기에 실제 서비스 확인(웹 접속, DNS 조회)을 더하면 사용자가 느끼는 상태에 가깝습니다.
= 처음 만들 알림
| 항목 | 기준 예 |
| 장비 응답 없음 | 3번 연속 실패 |
| 업링크 포트 다운 | 바로 |
| 회선 사용률 | 80% 가 15분 지속 |
| CPU | 80% 가 10분 지속 |
| 전원, 팬, 온도 | 바로 |
| BGP, OSPF 이웃 끊김 | 바로 |
| 인증서 만료 | 30일 전 |
| 디스크 | 85% |
= 알림이 쌓이지 않게
- 상위 장비가 죽으면 아래 장비 알림은 묶습니다(의존 관계).
- 한 번 튄 값에는 울리지 않게 지속 시간을 둡니다.
- 받아도 할 일이 없는 알림은 지웁니다. 아무도 안 보게 되면 진짜 장애를 놓칩니다.
- 누가 받고, 안 받으면 누구에게 넘어가는지 정합니다.
= 도구 고르기
| 상황 | 추천 |
| 스위치, 서버를 두루, 폐쇄망 | Zabbix |
| 쉽고 빠르게, 윈도우 | PRTG |
| 쿠버네티스, 클라우드 | Prometheus + Grafana |
= 자주 빠뜨리는 것
감시 서버 자신이 죽은 것을 알려 줄 방법, 평소 값의 기록(비교할 기준), 이중화의 대기 장비 상태

@ capture | 패킷 캡처(Wireshark) | 패킷 캡처, 패킷 분석, 와이어샤크, Wireshark, tcpdump, 패킷 덤프, 패킷 캡쳐 | | q-span | q-wireshark f-capture lin-tcpdump epc span b-tcphand
= 한마디로
패킷 캡처는 실제로 오간 통신을 기록해 확인하는 방법입니다. "네트워크 문제인지 서버 문제인지"를 증거로 가를 수 있습니다.
= 어디서 뜨나
1. 되도록 양 끝에서 동시에 뜹니다. 한쪽에서는 나갔는데 다른 쪽에 안 왔으면 중간이 범인입니다.
2. PC 는 Wireshark, 리눅스는 tcpdump, 스위치는 SPAN 이나 monitor capture, 방화벽은 자체 캡처를 씁니다.
= 자주 쓰는 필터
| 보고 싶은 것 | Wireshark 표시 필터 |
| 한 IP | ip.addr == 10.10.30.10 |
| 한 포트 | tcp.port == 443 |
| 연결 시도만 | tcp.flags.syn == 1 |
| 재전송 | tcp.analysis.retransmission |
| 끊김 | tcp.flags.reset == 1 |
| DHCP, DNS | dhcp, dns |
tcpdump -i eth0 -nn host 10.10.30.10 and port 443 -w /tmp/a.pcap :: 리눅스에서 파일로 저장
= 읽는 순서
1. SYN 이 나갔는가. 안 나갔으면 PC 나 DNS 문제
2. SYN-ACK 가 왔는가. 안 왔으면 경로, 방화벽, 서버
3. RST 를 누가 보냈는가. 서버면 포트가 닫힘, 중간 장비면 정책. TTL 값으로 누가 보냈는지 짐작
4. 연결 뒤 요청에 답이 늦으면 서버, ACK 는 빠른데 데이터만 늦으면 서버 프로그램이 느린 것
5. 재전송이 많으면 손실. 1% 만 넘어도 느려짐
= 조심할 것
- 내용에 비밀번호와 개인 정보가 들어 있을 수 있습니다. 필요한 IP 와 포트만 뜨고, 파일 전달과 보관을 조심합니다.
- 바쁜 장비에서 조건 없이 뜨지 않습니다.
- VLAN 태그가 안 보이거나 체크섬 오류로 나오는 것은 랜카드가 처리하기 때문일 때가 많습니다.
- NAT 를 지나면 IP 가 바뀌므로 양쪽 캡처를 맞출 때 포트와 시각을 봅니다.

@ backup | 백업 | 백업, 설정 백업, 데이터 백업, backup, 3-2-1, 3-2-1 백업 | | q-archive | vs-vcenter-backup a-netmiko v-snap-backup v-backup-ha v-bk-type v-rto-rpo
= 한마디로
백업은 잃거나 망가진 자료를 되돌리려고 다른 곳에 두는 사본입니다. 되살려 본 적이 없는 백업은 없는 것과 같습니다.
= 3-2-1-1-0 원칙
| 숫자 | 뜻 |
| 3 | 원본을 포함해 사본 셋 |
| 2 | 서로 다른 저장 매체 둘 |
| 1 | 하나는 다른 건물 |
| 1 | 하나는 지우거나 바꿀 수 없게(오프라인, 불변 저장) |
| 0 | 복구 시험에서 오류 없음 |
= 종류
| 종류 | 담는 것 | 복구할 때 |
| 전체 | 모두 | 그것 하나 |
| 증분 | 앞 백업 뒤 바뀐 것 | 전체 + 그 뒤 전부 |
| 차등 | 마지막 전체 뒤 바뀐 것 | 전체 + 마지막 하나 |
= 네트워크 장비 백업
- 매일 밤 자동으로 모든 장비의 설정을 받아 날짜별로 둡니다. 바뀐 것이 있을 때만 새로 저장하면 이력이 깔끔합니다.
- 작업 전후에 한 번씩 더 받습니다.
- 설정 말고도 필요한 것: OS 이미지, 라이선스, 인증서와 개인키, vlan.dat, ISE 와 FMC 의 백업, 그 백업의 비밀번호
- 설정 파일에는 비밀번호가 들어 있으니 접근 권한을 제한합니다.
= 랜섬웨어 대비
- 백업 서버를 AD 도메인에 넣지 않습니다. 관리자 계정이 털리면 백업부터 지워집니다.
- 백업 저장소는 일반 서버에서 접속할 수 없게 합니다.
- 불변(immutable) 저장이나 뽑아 두는 디스크, 테이프를 하나 둡니다.
= 복구 연습
분기마다 하나를 골라 실제로 되살리고, 걸린 시간을 적습니다. 그 시간이 회사가 견딜 수 있는 시간(RTO)보다 길면 방법을 바꿔야 합니다.

@ automation | 네트워크 자동화 | 네트워크 자동화, 자동화, Ansible, 앤서블, 엔서블, Netmiko, 파이썬 자동화, IaC, network automation | | | a-why a-ansible a-netmiko a-template a-git v-ansible-tf
= 한마디로
네트워크 자동화는 여러 장비에 반복하는 일을 프로그램으로 처리하는 것입니다. 빨라지는 것보다 사람마다 다르게 넣는 실수가 없어지는 것이 더 큰 이득입니다.
= 쉬운 것부터 하는 순서
1. 읽기만: 설정 백업, 버전과 일련번호 모으기, 상태 점검. 잘못돼도 장애가 나지 않습니다.
2. 비교: 표준 설정과 다른 장비 찾기
3. 작은 변경: NTP, 로그 서버, 배너를 모든 장비에
4. 설정 만들기: 틀(Jinja2)에 값만 넣어 새 지점 설정 찍어내기
5. 검증까지 묶기: 바꾸기 전후 상태를 자동으로 비교하고 다르면 되돌리기
= 도구
| 도구 | 알맞은 일 |
| Python + Netmiko | 명령을 보내고 결과를 받는 간단한 일 |
| Ansible | 여러 장비에 같은 설정. 파이썬을 몰라도 됨 |
| NETCONF, RESTCONF | 화면 글자를 해석하지 않고 정해진 구조로 |
| Terraform | 클라우드, ACI |
| Git | 설정과 코드의 이력 |
= 안전하게 하는 규칙
- 실험 장비에서 먼저, 그다음 한 대, 그다음 열 대, 마지막에 전체
- 바꾸기 전에 자동으로 백업
- 무엇이 바뀔지 먼저 보여 주기(Ansible 의 --check --diff)
- 한 번에 바꾸는 장비 수 제한(serial). 이중화 짝은 동시에 하지 않음
- 비밀번호는 코드에 적지 않고 Ansible Vault 같은 곳에
- 자동화 계정은 따로 만들고 필요한 권한만
= 예: 모든 스위치의 NTP 맞추기(Ansible)
- hosts: switches
  gather_facts: no
  serial: 5
  tasks:
    - cisco.ios.ios_config:
        lines:
          - ntp server 10.10.30.5 prefer
          - ntp server 10.10.30.6
        save_when: modified
같은 작업을 다시 돌려도 이미 있으면 아무것도 하지 않습니다.

@ api | NETCONF, RESTCONF, YANG | NETCONF, 넷컨프, RESTCONF, 레스트컨프, YANG, 양 모델, 네트워크 API | | | a-restconf v-netconf-restconf
= 한마디로
사람이 치는 CLI 대신 프로그램이 정해진 구조로 장비를 읽고 바꾸는 방법입니다. YANG 은 자료의 설계도, NETCONF 와 RESTCONF 는 그것을 나르는 방법입니다.
= 왜 쓰나
show 결과는 사람이 보라고 만든 글이라 버전마다 모양이 달라 프로그램이 자주 깨집니다. YANG 모델로 받으면 항목 이름이 정해져 있어 안정적입니다.
= 비교
| 항목 | NETCONF | RESTCONF |
| 전송 | SSH, TCP 830 | HTTPS, TCP 443 |
| 자료 | XML | JSON, XML |
| 한꺼번에 적용하고 실패하면 되돌리기 | 됨(지원 장비) | 안 됨 |
| 시험하기 | 전용 라이브러리 | curl, Postman |
= 켜기(IOS-XE)
netconf-yang
ip http secure-server
ip http authentication local
restconf
= 시험하기
curl -k -u admin:<비밀번호> -H "Accept: application/yang-data+json" https://10.10.1.1/restconf/data/ietf-interfaces:interfaces :: 모든 인터페이스를 JSON 으로
| 응답 | 뜻 |
| 200, 201, 204 | 성공 |
| 401 | 계정 |
| 404 | 주소나 모델 이름 틀림 |
| 409 | 이미 있음 |
= HTTP 동작
GET 읽기, POST 새로 만들기, PATCH 일부 바꾸기, PUT 통째로 바꾸기, DELETE 지우기. PUT 은 적지 않은 항목을 지울 수 있어 PATCH 를 먼저 씁니다.
= 주의할 점
- 관리망에서만 접속하게 ACL 을 겁니다.
- running 에만 적용됩니다. 저장은 따로 해야 합니다.
- 모델에 없는 기능이 있으니 바꿀 항목이 지원되는지 먼저 GET 으로 확인합니다.

@ sdn | SDN 과 SD-Access | SDN, 소프트웨어 정의 네트워크, SD-Access, SDA, Catalyst Center, DNA Center, 디엔에이 센터, 인텐트 기반 네트워크 | | | b-planes v-underover aci-basic sdwan-basic
= 한마디로
SDN 은 장비마다 따로 하던 판단과 설정을 중앙의 컨트롤러에 모으고, 정책으로 전체를 다루는 방식입니다.
= 기본 생각
| 평면 | 전통 방식 | SDN |
| 컨트롤(길 계산) | 장비마다 | 컨트롤러가 맡거나 도움 |
| 데이터(전달) | 장비 | 장비 |
| 관리 | 장비마다 접속 | 한 화면, API |
= 분야별 제품
| 분야 | Cisco | 다른 예 |
| 데이터센터 | ACI | VMware NSX, Arista CloudVision |
| 지점 회선 | Catalyst SD-WAN | FortiGate SD-WAN |
| 사옥 | SD-Access | Aruba Central, Juniper Mist |
= SD-Access 의 구조
1. 언더레이: IS-IS 로 스위치끼리 연결
2. 오버레이: VXLAN 으로 사용자 망을 만듦
3. 위치 찾기: LISP 이 누가 어느 스위치에 있는지 기억
4. 정책: 사용자 그룹 번호(SGT)로 허용과 차단. IP 가 아니라 누구인지로 판단
5. Catalyst Center 가 설정하고 ISE 가 사용자를 확인
= 좋은 점과 부담
- 좋은 점: 어느 층 어느 자리에서 붙어도 같은 권한, 새 스위치 자동 설정, 부서별 분리가 쉬움
- 부담: 지원 장비와 라이선스, 컨트롤러 서버, ISE, 다룰 사람. 자동으로 만든 설정이 복잡해 문제를 찾으려면 바탕 기술도 알아야 함
= 우리에게 필요한가
스위치 수십 대까지는 표준 설정과 Ansible 로 충분할 때가 많습니다. 건물이 여러 개고, 부서별 분리가 자주 바뀌고, 유선과 무선에 같은 정책이 필요하면 검토할 만합니다.

@ wifi | 무선랜(Wi-Fi) | 무선랜, 무선 랜, 와이파이, Wi-Fi, WiFi, WLAN, 무선 네트워크, 무선 | c-wlc | q-wlc | wlc-slow f-wifidrop ts-wifinonet wlc-channel v-wifi245 v-wifi56 v-switch-ap
= 한마디로
무선랜은 전파로 붙는 네트워크입니다. 같은 채널을 쓰는 모두가 번갈아 말하므로, 사람 수와 전파 간섭이 속도를 정합니다.
= 표준
| 이름 | 표준 | 대역 | 특징 |
| Wi-Fi 5 | 11ac | 5GHz | |
| Wi-Fi 6 | 11ax | 2.4, 5GHz | 사람이 많을 때 강함 |
| Wi-Fi 6E | 11ax | + 6GHz | 깨끗한 대역 |
| Wi-Fi 7 | 11be | 2.4, 5, 6GHz | 여러 대역을 함께 씀 |
= 붙는 과정
1. AP 가 SSID 를 알리고 단말이 고릅니다.
2. 인증합니다(비밀번호 또는 802.1X).
3. 암호 열쇠를 나눕니다.
4. DHCP 로 IP 를 받습니다.
어느 단계에서 멈췄는지 알면 원인이 좁혀집니다.
= 설계 요령
- 넓이가 아니라 사람 수로 AP 수를 정합니다. 회의실과 강당은 AP 하나에 동시 접속 30~50대를 기준으로 봅니다.
- 5GHz 를 기본으로, 채널 폭은 40MHz 이하로 둡니다. 80MHz 는 AP 가 적을 때만 씁니다.
- 2.4GHz 는 1, 6, 11 채널만 쓰고 출력을 낮추거나 일부 AP 에서 끕니다.
- 신호 세기 -67dBm 이상이 업무와 음성의 기준입니다. 출력을 최대로 올리면 휴대폰의 답이 AP 까지 못 와서 오히려 끊깁니다.
- SSID 는 3~4개까지만. 하나 늘 때마다 알림 신호가 전파를 먹습니다.
- 직원은 802.1X, 방문자는 인터넷만 되는 별도 VLAN, IoT 는 또 따로 둡니다.
= 자주 나는 문제
| 증상 | 원인 |
| 신호는 센데 느림 | 채널 겹침, 사람이 몰림 |
| 이동하면 끊김 | 단말이 먼 AP 를 붙잡고 있음, 출력이 너무 셈 |
| 붙었는데 인터넷 안 됨 | DHCP 부족, VLAN 이 AP 스위치 포트에 없음 |
| 특정 노트북만 이상 | 무선 드라이버. 먼저 업데이트 |
| 가끔 전체 채널이 바뀜 | 레이더 감지(DFS) |
먼저 같은 자리에서 유선으로 재 봅니다. 유선도 느리면 무선 문제가 아닙니다.

@ wlc | 무선 컨트롤러(WLC) | WLC, 무선 컨트롤러, 무선랜 컨트롤러, Catalyst 9800, C9800, CAPWAP, FlexConnect | c-wlc | q-wlc | wlc-tags wlc-apjoin wlc-client wlc-flex wlc-ha v-ap-ctrl
= 한마디로
무선 컨트롤러는 수십, 수백 대의 AP 를 한 곳에서 설정하고 채널과 출력, 로밍을 조정하는 장비입니다.
= 동작 방식
1. AP 가 켜지면 IP 를 받고 컨트롤러를 찾습니다: DHCP 옵션 43, DNS 이름(CISCO-CAPWAP-CONTROLLER), 같은 대역 방송, 이전 기억.
2. CAPWAP 터널을 맺습니다(UDP 5246 제어, 5247 데이터).
3. 컨트롤러가 OS 버전과 설정을 내려 줍니다. 버전이 다르면 AP 가 다시 켜집니다.
4. 채널과 출력을 전체를 보고 자동으로 맞춥니다(RRM).
= AP 모드
| 모드 | 사용자 트래픽 | 알맞은 곳 |
| Local | 컨트롤러로 모아서 나감 | 본사 |
| FlexConnect | 그 지점 스위치로 바로 나감. 컨트롤러와 끊겨도 계속 됨 | 지점 |
| Monitor, Sniffer | 전파 감시, 캡처용 | |
스위치 포트는 Local 이면 액세스, FlexConnect 면 트렁크입니다.
= Catalyst 9800 의 태그 구조
| 태그 | 담는 것 |
| 정책 태그 | SSID 와 VLAN, QoS |
| 사이트 태그 | Local 인지 Flex 인지 |
| RF 태그 | 채널, 출력 |
AP 마다 세 태그를 붙입니다. 태그를 바꾸면 AP 가 잠깐 다시 붙습니다.
= 설계 요령
- 컨트롤러 두 대를 HA(SSO)로 묶으면 한 대가 죽어도 AP 와 단말이 끊기지 않습니다.
- 지점이 많으면 가운데 한 쌍을 두고 지점은 FlexConnect 로 합니다.
- 업그레이드는 AP 이미지를 미리 내려보낸 뒤(predownload) 재부팅해 끊김을 줄입니다.
= 자주 나는 문제
| 증상 | 원인 |
| AP 가 안 붙음 | 옵션 43, UDP 5246 막힘, 시각 틀림(인증서), 국가 코드, 지원하지 않는 모델 |
| AP 가 자꾸 끊김 | 회선 손실, PoE 부족 |
| SSID 가 안 보임 | 정책 태그에 WLAN 이 없음, WLAN 꺼짐 |

@ roaming | 무선 로밍 | 로밍, 무선 로밍, 와이파이 로밍, 802.11r, 802.11k, 802.11v, Fast Transition | | q-wlc | wlc-slow f-wifidrop f-voip
= 한마디로
로밍은 걸어 다닐 때 단말이 한 AP 에서 다음 AP 로 옮겨 붙는 일입니다. 언제 옮길지는 AP 가 아니라 단말이 정합니다. 이 점을 모르면 엉뚱한 곳을 고치게 됩니다.
= 왜 끊기나
옮길 때마다 인증을 다시 합니다. 802.1X 는 이 과정이 0.5초를 넘기도 해 통화가 끊깁니다. 비밀번호 방식은 빠르지만 단말이 먼 AP 를 끝까지 붙잡는 문제는 똑같습니다.
= 도와주는 표준
| 이름 | 하는 일 |
| 802.11k | 옆 AP 목록을 알려 줘 찾는 시간을 줄임 |
| 802.11v | 더 나은 AP 로 옮기라고 권함 |
| 802.11r | 인증을 미리 해 두어 수십 ms 로 줄임 |
옛 단말은 11r 이 켜진 SSID 에 못 붙기도 합니다. adaptive 나 mixed 로 켜고 프린터, 스캐너로 시험합니다.
= 설계 요령
- AP 끼리 신호가 15~20% 겹치게 놓습니다. 경계에서도 -67dBm 이상이 두 개 보이면 좋습니다.
- 출력을 낮춥니다. 멀리까지 세게 들리면 단말이 옮길 이유가 없습니다.
- 낮은 속도(12Mbps 미만)를 꺼서 멀어진 단말이 자연스럽게 떨어지게 합니다.
- 옮겨도 IP 가 그대로여야 합니다. 같은 SSID 는 같은 VLAN 이거나 같은 컨트롤러가 맡게 합니다.
- 복도보다 방 안에 AP 를 둡니다. 복도에 두면 긴 복도 끝까지 들려 겹침이 심합니다.
= 문제가 생기면
1. 특정 기종만 그런지 봅니다. 그렇다면 드라이버와 그 기종의 로밍 설정부터 봅니다.
2. 걸으면서 어느 AP 에 붙는지(BSSID)와 신호를 기록합니다.
netsh wlan show interfaces :: 윈도우에서 지금 붙은 AP 와 신호
3. 컨트롤러에서 그 단말의 이동 기록과 인증 시간을 봅니다.
창고의 스캐너처럼 끊기면 안 되는 곳은 현장 측정(사이트 서베이)을 한 뒤 AP 를 놓습니다.

@ wpa | 무선 보안(WPA3) | WPA3, WPA2, WPA, 무선 보안, 무선 암호화, SAE, OWE | c-wlc | q-wlc | wlc-wpa3 wlc-rogue wlc-guest v-wpa23 v-psk-ent
= 한마디로
WPA 는 무선 통신을 암호화하고 붙을 사람을 확인하는 표준입니다. 지금은 WPA2 가 가장 많고 WPA3 로 옮겨 가는 중입니다.
= 방식
| 이름 | 확인하는 방법 | 쓰는 곳 |
| 개인용(PSK, SAE) | 모두 같은 비밀번호 | 집, 작은 가게, IoT |
| 기업용(802.1X) | 저마다 계정이나 인증서 | 직원 |
| 개방(OWE) | 비밀번호 없이 암호화만 | 방문자(지원 단말만) |
= WPA3 가 나아진 점
- 신호를 녹음해 가서 비밀번호를 맞혀 보는 공격이 안 됩니다.
- 비밀번호가 나중에 새도 예전 통신은 풀 수 없습니다.
- 가짜로 연결을 끊는 공격을 막습니다(관리 프레임 보호 필수).
- 6GHz 는 WPA3 나 OWE 만 쓸 수 있습니다.
= 옮기는 순서
1. 단말 목록에서 WPA3 가 안 되는 기종을 찾습니다. 스캐너, 프린터, 카메라가 대부분입니다.
2. 직원 SSID 를 WPA2/WPA3 혼합으로 바꾸고 며칠 봅니다.
3. 옛 단말은 별도 SSID 와 VLAN 으로 옮기고 갈 수 있는 곳을 좁힙니다.
4. 직원 SSID 를 WPA3 전용으로 바꿉니다.
= 회사에서 지킬 것
- 직원용에 공용 비밀번호를 쓰지 않습니다. 퇴사자가 나올 때마다 모두 바꿔야 합니다.
- 802.1X 를 쓰면 단말이 서버 인증서를 확인하게 그룹 정책으로 배포합니다. 안 하면 가짜 AP 에 비밀번호를 줄 수 있습니다.
- 방문자망은 내부로 가는 길을 막고 서로도 통신하지 못하게 합니다.
- WEP, WPA(TKIP)는 바로 없앱니다.
- 같은 이름의 가짜 AP 를 컨트롤러의 rogue 탐지로 찾습니다.

@ changework | 변경 작업 | 변경 작업, 네트워크 작업, 변경 관리, 작업 계획서, 작업 절차, 야간 작업 | | q-archive | ops-change m-cutover recovery config-rollback f-change
= 한마디로
장애의 상당수는 작업 직후에 생깁니다. 변경 작업의 핵심은 잘 바꾸는 것이 아니라, 안 될 때 정해진 시간 안에 되돌리는 것입니다.
= 계획서에 적을 것
| 항목 | 내용 |
| 목적과 범위 | 무엇을 왜, 어느 장비 |
| 영향 | 끊기는 서비스와 시간, 알릴 사람 |
| 절차 | 실제로 칠 명령을 순서대로. 복사해 붙일 수 있게 |
| 확인 방법 | 성공했는지 판단할 명령과 기대 결과 |
| 되돌리는 절차 | 명령까지 미리 |
| 판단 시각 | 몇 시까지 안 되면 되돌린다 |
= 진행 순서
1. 전날: 백업, 여분 장비와 케이블, 콘솔 접속 확인
2. 직전: 지금 상태 저장. 이웃 수, 경로 수, 포트 상태, MAC 수, 업무 서비스 확인
3. 작업: 한 사람이 치고 한 사람이 읽으며 확인
4. 직후: 저장해 둔 것과 비교. 숫자가 다르면 이유를 찾음
5. 서비스 담당자가 실제 업무로 확인
6. 설정 저장(write memory), 다시 백업, 문서 고치기
= 접속이 끊길 위험이 있을 때
reload in 10 :: 10분 뒤 재부팅 예약. 저장하지 않은 변경은 사라짐
reload cancel :: 잘 됐으면 취소하고 저장
Juniper 는 commit confirmed 10, Nexus 는 checkpoint 를 씁니다.
= 자주 하는 실수
- switchport trunk allowed vlan 에서 add 를 빠뜨림
- 여러 창을 띄워 두고 다른 장비에 명령을 침. 치기 전에 이름(프롬프트)을 확인
- 두 가지를 한꺼번에 바꿔 어느 것이 원인인지 모름
- 저장을 안 해 다음 재부팅에 사라짐
- 금요일 밤이나 연휴 전날 작업
되돌리기로 정한 시각이 되면 "조금만 더"를 하지 않습니다.

@ troubleshoot | 네트워크 장애 처리 | 장애 처리, 네트워크 장애 처리, 트러블슈팅, 트러블 슈팅, 장애 대응, 장애 처리 순서, troubleshooting, 네트워크 문제 해결 | | q-intf | err-order ts-first5 m-incident ops-report f-onepc f-floor f-internet
= 한마디로
장애 처리는 범위를 좁혀 가는 일입니다. 먼저 서비스를 살리고, 원인은 그다음에 끝까지 찾습니다.
= 처음 5분에 물을 것
1. 누가, 어디서 안 되는가: 한 명, 한 층, 전체
2. 무엇이 안 되는가: 인터넷 전부, 특정 서비스
3. 언제부터인가, 그 직전에 바뀐 것은 무엇인가
바뀐 것이 있으면 그것부터 의심하고 되돌립니다. 가장 빨리 끝나는 길입니다.
= 범위로 짐작하기
| 범위 | 먼저 볼 곳 |
| PC 한 대 | 케이블, IP, VLAN, PC 자체 |
| 한 층 | 액세스 스위치 전원, 업링크 |
| 한 VLAN | 게이트웨이, DHCP |
| 전체 인터넷 | 방화벽, 회선, DNS |
| 한 서비스만 | 서버, 포트, 인증서 |
| 전체가 느림 | 루프, 회선 포화 |
= 좁히는 방법
- 아래에서 위로: 케이블 → 포트 → VLAN → IP → 경로 → 방화벽 → 프로그램
- 반으로 나누기: 가운데 지점에서 핑을 해 어느 절반인지 봄
- 비교하기: 되는 것과 안 되는 것의 차이를 찾음. 가장 강력한 방법
= 지킬 규칙
- 한 번에 하나만 바꾸고, 효과가 없으면 되돌립니다.
- 재부팅하기 전에 증거를 모읍니다: show tech-support, 로그, 시각. 재부팅하면 사라집니다.
- 한 일을 시각과 함께 적습니다. 보고서와 다음 장애에 씁니다.
- 30분이 지나도 못 찾으면 혼자 잡고 있지 않고 알립니다.
- 상황을 정해진 간격(예: 30분)으로 공유합니다. 원인을 몰라도 "확인 중, 다음 소식 몇 시"라고 알립니다.
= 끝난 뒤
시간 순 기록, 원인, 왜 늦게 알았는지, 다시 안 생기게 할 일과 담당자를 남깁니다. 사람을 탓하는 말은 쓰지 않습니다.
