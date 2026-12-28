@ switching | 스위치 | 스위치, 스위칭, L2 스위치, 스위칭 허브, 네트워크 스위치, switch, switching | c-vlan | q-basic | b-switch q-mac b-l2l3 v-l2-l3
= 한마디로
스위치는 MAC 주소를 보고 알맞은 포트로만 프레임을 보내는 장비입니다. 같은 네트워크 안의 PC, 서버, AP 를 이어 줍니다(L2).
= 동작 방식
1. 배우기: 프레임이 들어오면 출발지 MAC 과 포트를 MAC 테이블에 적습니다.
2. 보내기: 목적지 MAC 이 표에 있으면 그 포트로만 보냅니다.
3. 퍼뜨리기: 표에 없거나 브로드캐스트면 같은 VLAN 의 모든 포트로 보냅니다(플러딩).
4. 지우기: 5분 동안 소식이 없으면 표에서 지웁니다.
= 종류
| 종류 | 하는 일 | 놓는 곳 |
| 비관리형 | 꽂으면 끝, 설정 없음 | 회의실, 작은 사무실 |
| L2 관리형 | VLAN, STP, 보안, 감시 | 층마다(액세스) |
| L3 | VLAN 사이 라우팅까지 | 코어, 분배 |
| 데이터센터용 | 10G 이상, 앞뒤 공기 흐름, vPC | 서버실 |
= 고를 때 볼 것
- 포트 수와 속도, 업링크 속도(보통 액세스 포트 합계의 1/20 이상)
- PoE 전체 전력: AP 와 전화기 수로 계산합니다.
- 스택이나 이중 전원이 되는지, 지원 종료일이 언제인지
= 기본으로 해 둘 것
- 안 쓰는 포트는 끄고 빈 VLAN 에 넣습니다.
- PC 포트에는 PortFast 와 BPDU Guard, 서버 포트에는 설명(description)을 답니다.
- 관리 IP, SSH, NTP, 로그 서버, SNMP 를 처음에 넣습니다.
= 자주 나는 문제
| 증상 | 원인 |
| 전체가 갑자기 느리거나 멈춤 | 루프. 포트 불이 모두 빠르게 깜빡임 |
| 한 포트만 느림 | 케이블, 속도와 이중 방식 불일치 |
| 포트가 err-disabled | BPDU Guard, Port Security 가 끔 |
| 옆 PC 만 안 됨 | VLAN 이 다름 |

@ vlan | VLAN | VLAN, 브이랜, 브이렌, 가상 랜, Virtual LAN, 802.1Q | c-vlan | q-vlan | trunk-vlan ts-newvlan inter-vlan native-vlan v-access-trunk v-vlan-vrf
= 한마디로
VLAN 은 스위치 하나를 여러 대처럼 나누는 기능입니다. 같은 스위치에 꽂혀 있어도 VLAN 이 다르면 서로 직접 통신하지 못하고 브로드캐스트도 넘어가지 않습니다(L2).
= 왜 쓰나
- 보안: 직원, 방문자, CCTV, 서버를 나눕니다.
- 성능: 방송 트래픽이 닿는 범위를 줄입니다.
- 유연함: 자리를 옮겨도 포트의 VLAN 번호만 바꾸면 됩니다. 스위치를 따로 살 필요가 없습니다.
= 동작 방식
1. PC 가 꽂힌 액세스 포트는 VLAN 하나에 속합니다. PC 는 VLAN 을 모릅니다.
2. 스위치끼리 잇는 트렁크에서는 프레임에 VLAN 번호표(802.1Q, 4바이트)를 붙여 보냅니다.
3. 받는 스위치는 번호표를 보고 같은 VLAN 포트로만 내보내며 번호표를 뗍니다.
4. 다른 VLAN 으로 가려면 L3 스위치, 라우터, 방화벽을 거쳐야 합니다.
= 알아 둘 값
| 항목 | 값 |
| 쓸 수 있는 번호 | 1~4094. 1002~1005 는 예약 |
| 기본 VLAN | 1. 지울 수 없음 |
| 네이티브 VLAN | 트렁크에서 번호표 없이 가는 VLAN. 기본 1 |
| 저장 위치 | 1~1005 는 flash 의 vlan.dat |
= 설계 요령
- VLAN 하나에 서브넷 하나(/24 안팎)를 짝지웁니다. 번호와 IP 를 맞추면 외우기 쉽습니다. 예: VLAN 20 은 10.10.20.0/24.
- 용도로 나눕니다: 사용자, 음성, 무선, 서버, 관리, CCTV, 방문자.
- VLAN 1 은 사용자용으로 쓰지 않습니다. 관리도 다른 번호로 둡니다.
- 트렁크에는 필요한 VLAN 만 허용합니다. 추가할 때는 add 를 꼭 붙입니다. 빠뜨리면 기존 목록이 지워지고 그 번호만 남습니다.
switchport trunk allowed vlan add 30
= 자주 나는 문제
| 증상 | 원인 |
| 새 VLAN 만 통신 안 됨 | 중간 스위치에 VLAN 이 없음, 트렁크 허용 목록 누락 |
| 게이트웨이까지 안 됨 | 포트 VLAN 번호가 틀림 |
| interface vlan 이 down | VLAN 이 없거나 살아 있는 포트가 하나도 없음 |
| 엉뚱한 IP 를 받음 | 다른 VLAN 의 DHCP, 네이티브 VLAN 불일치 |

@ trunk | 트렁크 | 트렁크, 트렁킹, 트렁크 포트, trunk, trunking, dot1q 트렁크 | c-vlan | q-vlan | trunk-vlan native-vlan dtp v-access-trunk v-lag-trunk
= 한마디로
트렁크는 선 하나로 여러 VLAN 을 함께 나르는 포트입니다. 프레임마다 VLAN 번호표(802.1Q)를 붙여 구별합니다.
= 어디에 쓰나
스위치끼리, 스위치와 라우터나 방화벽, 가상화 서버, 여러 SSID 를 내보내는 AP 에 씁니다. PC 와 프린터는 액세스 포트입니다.
= 동작 방식
1. 나갈 때 VLAN 번호표를 붙입니다. 네이티브 VLAN 만 붙이지 않습니다.
2. 받는 쪽은 번호표를 보고 해당 VLAN 으로 넣습니다.
3. 번호표가 없으면 네이티브 VLAN 으로 봅니다.
4. 허용 목록에 없는 VLAN 은 버립니다.
= 설정
interface TenGigabitEthernet1/1/1
 switchport mode trunk
 switchport nonegotiate
 switchport trunk native vlan 999
 switchport trunk allowed vlan 10,20,30
= 꼭 지킬 것
- 양쪽의 네이티브 VLAN 을 같게 합니다. 다르면 두 VLAN 이 섞입니다.
- VLAN 을 더할 때는 allowed vlan add 를 씁니다. add 를 빼면 다른 VLAN 이 모두 끊깁니다. 이 실수로 나는 장애가 매우 많습니다.
- PC 포트가 저절로 트렁크가 되지 않게 mode access 로 고정합니다.
= 확인하는 법
show interfaces trunk 의 네 묶음을 차례로 봅니다.
1. 트렁크로 올라왔는지, 네이티브 VLAN 이 무엇인지
2. 허용된 VLAN
3. 허용되었고 실제로 만들어진 VLAN
4. STP 가 막지 않고 통과시키는 VLAN. 여기에 없으면 통신이 안 됩니다.
= 자주 나는 문제
| 증상 | 원인 |
| 특정 VLAN 만 안 됨 | 2, 3, 4번 중 어디서 빠졌는지 확인 |
| 트렁크가 안 올라옴 | 한쪽이 access, 양쪽 모두 auto |
| native vlan mismatch 로그 | 양쪽 번호가 다름 |

@ svi | VLAN 간 라우팅(SVI) | SVI, 인터 VLAN 라우팅, VLAN 간 라우팅, VLAN 사이 라우팅, inter-VLAN routing, inter vlan routing, 스위치 가상 인터페이스, 라우터 온 어 스틱, router on a stick | c-svi | q-vlan | svi-down inter-vlan v-svi-routed c-acl
= 한마디로
VLAN 이 다르면 L3 장비를 거쳐야 통신이 됩니다. L3 스위치에서 VLAN 마다 만드는 가상 게이트웨이(interface vlan)가 SVI 입니다.
= 방법 세 가지
| 방법 | 특징 | 알맞은 곳 |
| L3 스위치 SVI | 하드웨어로 빠르게 처리 | 대부분의 사옥 |
| 라우터 서브인터페이스 | 선 하나로 트렁크를 받음. 병목이 생김 | 작은 지점 |
| 방화벽을 게이트웨이로 | VLAN 사이를 정책으로 통제 | 서버망, 보안이 필요한 곳 |
= 동작 방식
1. PC 는 다른 대역으로 갈 패킷을 게이트웨이 MAC 으로 보냅니다.
2. L3 스위치가 라우팅 표를 보고 상대 VLAN 을 찾습니다.
3. 상대 MAC 을 ARP 로 알아내 프레임을 새로 만들어 보냅니다. IP 는 그대로이고 MAC 만 바뀝니다.
= SVI 가 올라오는 조건
- 그 VLAN 이 만들어져 있음
- 그 VLAN 으로 살아 있는 포트(액세스 또는 트렁크)가 하나 이상 있고 STP 가 막지 않음
- shutdown 이 아님
VLAN 사이가 안 되면 ip routing 이 켜져 있는지도 봅니다.
= 설계 요령
- 게이트웨이 주소는 .1 이나 .254 로 회사 전체에서 통일합니다.
- 두 대로 이중화하면 HSRP 나 VRRP, 스택이면 하나로 충분합니다.
- VLAN 을 나눠도 L3 스위치는 기본으로 모두 통과시킵니다. 막으려면 SVI 에 ACL 을 걸거나 방화벽으로 보냅니다.
- DHCP 서버가 다른 VLAN 에 있으면 SVI 에 ip helper-address 를 넣습니다.
= 자주 나는 문제
| 증상 | 원인 |
| 같은 VLAN 은 되고 다른 VLAN 은 안 됨 | PC 게이트웨이 누락, ip routing 꺼짐 |
| 한쪽 방향만 됨 | SVI 의 ACL, PC 방화벽 |
| SVI 가 down/down | 살아 있는 포트가 없음, VLAN 미생성 |

@ stp | STP(스패닝 트리) | STP, 스패닝 트리, 스패닝트리, spanning tree, spanning-tree, 802.1D, PVST+, PVST | c-stp | q-stp | b-stphow read-stp bpduguard ts-swhang v-stp-rstp v-pvst-mst
= 한마디로
STP 는 스위치 사이 선이 고리 모양으로 이어졌을 때 일부 포트를 막아 루프를 없애는 프로토콜입니다. 평소 막아 둔 선은 다른 선이 끊기면 살아납니다.
= 왜 필요한가
이중화하려고 선을 두 개 이상 꽂으면 고리가 생깁니다. L2 프레임에는 수명(TTL)이 없어 브로드캐스트가 영원히 돌고, 몇 초 만에 망 전체가 멈춥니다(브로드캐스트 스톰).
= 동작 방식
1. 브리지 ID(우선순위 + MAC)가 가장 작은 스위치가 루트가 됩니다.
2. 나머지 스위치는 루트까지 비용이 가장 작은 포트 하나를 루트 포트로 정합니다.
3. 구간마다 루트에 가까운 쪽 포트가 지정 포트가 됩니다.
4. 둘 다 아닌 포트는 막습니다.
5. 스위치들은 2초마다 BPDU 를 주고받고, 끊기면 다시 계산합니다.
= 알아 둘 값
| 항목 | 값 |
| 우선순위 | 기본 32768, 4096 단위. 작을수록 루트 |
| 전환 시간 | STP 30~50초, RSTP 는 대개 1초 안팎 |
| 비용(짧은 방식) | 100M 19, 1G 4, 10G 2 |
| Catalyst 9000 기본 모드 | rapid-pvst |
= 설계 요령
- 루트를 코어 스위치로 직접 정합니다. 안 정하면 오래된(MAC 이 작은) 스위치가 루트가 되어 트래픽이 엉뚱한 곳을 지납니다.
spanning-tree vlan 1-4094 priority 4096
- 예비 코어는 8192 로 둡니다. HSRP Active 와 같은 장비로 맞춥니다.
- PC 포트에는 portfast 와 bpduguard, 아래쪽 스위치로 가는 포트에는 root guard 를 겁니다.
- 같은 두 스위치 사이 여러 선은 EtherChannel 로 묶어 막히는 선을 없앱니다.
- 루프가 걱정돼도 STP 를 끄지 않습니다. 끄면 실수 한 번에 전체가 멈춥니다.
= 자주 나는 문제
| 증상 | 원인 | 조치 |
| 전체 마비, MACFLAP 로그 | 루프 | 최근에 꽂은 선부터 뽑음 |
| 포트가 err-disabled | PC 포트에 스위치나 공유기 연결 | 원인을 치운 뒤 shut, no shut |
| 꽂고 30초 뒤에 IP 를 받음 | portfast 없음 | PC 포트에 portfast |
| 몇 초씩 자주 끊김 | 토폴로지 변경 반복 | show spanning-tree detail 에서 변경이 온 포트 추적 |

@ rstp | RSTP | RSTP, 래피드 STP, 래피드 스패닝 트리, Rapid STP, Rapid PVST+, Rapid PVST, rapid-pvst, 802.1w | c-stp | q-stp | rapid-pvst b-stpstate v-stp-rstp
= 한마디로
RSTP 는 STP 의 전환 시간을 30~50초에서 대개 1초 안팎으로 줄인 방식입니다. 타이머를 기다리지 않고 옆 스위치와 직접 합의해 포트를 엽니다.
= 무엇이 달라졌나
- 포트 상태가 셋으로 줄었습니다: Discarding, Learning, Forwarding.
- 예비 역할이 생겼습니다: Alternate 는 루트로 가는 다른 길, Backup 은 같은 구간의 예비입니다. 루트 포트가 죽으면 Alternate 가 바로 열립니다.
- 모든 스위치가 2초마다 BPDU 를 직접 보내고, 3번(6초) 놓치면 끊긴 것으로 봅니다.
= 빨리 열리는 과정
1. 새 링크가 올라오면 위쪽 스위치가 제안(Proposal)을 보냅니다.
2. 아래쪽은 다른 포트를 잠시 막아 루프가 없음을 확실히 하고 동의(Agreement)합니다.
3. 위쪽이 바로 포트를 엽니다. 같은 일이 아래로 이어집니다.
= 빨라지는 조건
- 스위치 사이 링크가 전이중(point-to-point)이어야 합니다. 반이중이면 예전처럼 느립니다.
- PC 포트는 edge(portfast)로 지정해야 합니다. 지정하지 않으면 PC 를 켤 때마다 변경으로 여기고, 그 포트는 30초를 기다립니다.
- 상대가 옛 STP 면 그 포트만 STP 로 동작합니다.
= 설정
spanning-tree mode rapid-pvst
spanning-tree portfast default
spanning-tree portfast bpduguard default
= 주의할 점
- 운영 중 모드를 바꾸면 전체가 잠시 다시 계산됩니다. 작업 시간에 하고, 되도록 모든 스위치를 같은 모드로 맞춥니다.
- Cisco 의 Rapid PVST+ 는 VLAN 마다 트리가 하나씩 돕니다. VLAN 이 수백 개면 MST 를 씁니다.

@ mst | MST | MST, MSTP, 802.1s, Multiple Spanning Tree | c-mst | q-stp | mst-conf v-pvst-mst v-rstp-mst
= 한마디로
MST 는 VLAN 여러 개를 몇 묶음(인스턴스)으로 나눠 묶음마다 트리를 하나씩 돌리는 표준 방식입니다. 전환 속도는 RSTP 와 같습니다.
= 왜 쓰나
- VLAN 이 수백 개일 때 트리 수를 두세 개로 줄여 CPU 를 아낍니다.
- 여러 제조사가 섞여 있을 때 표준이라 잘 맞습니다.
- 묶음마다 루트를 다르게 해 두 업링크를 나눠 쓸 수 있습니다.
= 동작 방식
1. 이름, 리비전, VLAN 묶음 표가 모두 같은 스위치끼리 한 구역(region)이 됩니다.
2. 구역 안에서는 인스턴스마다 트리가 따로 돕니다.
3. 구역 밖에서는 구역 전체가 스위치 한 대처럼 보입니다. 이때 쓰는 것이 인스턴스 0(IST)입니다.
4. 묶음에 넣지 않은 VLAN 은 모두 인스턴스 0 에 들어갑니다.
= 설계 요령
- 인스턴스는 2개면 충분합니다. 예: 1~2000 은 인스턴스 1, 2001~4094 는 인스턴스 2.
- VLAN 을 미리 다 배정해 둡니다. 나중에 묶음을 바꾸면 모든 스위치를 함께 바꿔야 하고 그동안 다시 계산됩니다.
- 트렁크에는 인스턴스에 속한 VLAN 을 되도록 모두 허용합니다. 일부만 허용하면 막힌 선 때문에 특정 VLAN 이 끊길 수 있습니다.
= 자주 나는 문제
| 증상 | 원인 |
| 같은 구역이 아니라고 나옴 | 이름 대소문자, 리비전, 묶음이 하나라도 다름 |
| 특정 VLAN 만 끊김 | 트렁크 허용 목록과 막힌 포트가 어긋남 |
| 옛 PVST+ 스위치와 붙인 뒤 포트가 막힘 | 구역 경계의 루트 위치. MST 쪽이 모든 VLAN 의 루트가 되게 함 |
show spanning-tree mst configuration :: 이름, 리비전, 묶음. 두 장비의 결과를 맞대 봄

@ etherchannel | EtherChannel(LACP) | EtherChannel, 이더채널, 이더 채널, 포트채널, 포트 채널, port-channel, port channel, LAG, 링크 어그리게이션, link aggregation, LACP, 802.3ad, 링크 집합 | c-channel | q-channel | etherchannel read-channel etherchannel-lb lacp-minlinks v-lacp-pagp v-ec-stp
= 한마디로
EtherChannel 은 같은 두 장비 사이의 선 여러 개를 하나로 묶어 쓰는 기술입니다. 대역폭이 합쳐지고, 선 하나가 끊겨도 통신이 이어집니다. LACP 는 상대와 합의해 묶는 표준 방식입니다.
= 왜 쓰나
선을 두 개 그냥 꽂으면 STP 가 하나를 막습니다. 묶으면 STP 는 하나의 포트로 보고 둘 다 씁니다.
= 동작 방식
1. LACP 신호를 주고받아 상대가 같은 장비인지, 묶어도 되는지 확인합니다.
2. 최대 8개가 함께 일합니다(대기까지 16개 등록 가능).
3. 프레임의 주소를 계산해 어느 선으로 보낼지 정합니다. 같은 연결은 늘 같은 선으로 갑니다.
4. 선이 끊기면 남은 선으로 바로 옮깁니다.
= 꼭 알아 둘 점
- 1G 네 개를 묶어도 파일 복사 하나는 1G 입니다. 여러 연결이 나눠 쓸 때 효과가 있습니다.
- 한 선만 붐비면 계산 기준을 바꿉니다. 서버와 라우터 사이처럼 MAC 이 하나뿐이면 IP 와 포트 기준이 고르게 나뉩니다.
port-channel load-balance src-dst-mixed-ip-port
= 모드 조합
| 한쪽 | 반대쪽 | 결과 |
| active | active, passive | 묶임(권장: 양쪽 active) |
| passive | passive | 안 묶임 |
| on | on | 확인 없이 묶임 |
| on | active | 안 묶임. 통신 이상 |
= 묶이는 조건
속도, 이중 방식, 액세스와 트렁크, 허용 VLAN, 네이티브 VLAN 이 모든 선에서 같아야 합니다. 설정은 물리 포트가 아니라 port-channel 에서 바꿉니다.
= 자주 나는 문제
| 표시, 증상 | 원인 |
| P | 정상으로 묶임 |
| s, w | 설정이 안 맞거나 상대를 기다림 |
| I | 혼자 동작. 상대가 LACP 를 안 보냄 |
| 서버와 간헐적 끊김 | 서버는 티밍 방식, 스위치는 LACP 처럼 서로 다름 |
서버를 두 스위치에 나눠 묶으려면 스택, StackWise Virtual, vPC 가 필요합니다.

@ vtp | VTP | VTP, VLAN Trunking Protocol | | q-vlan | vtp v-vtp-dtp
= 한마디로
VTP 는 VLAN 목록을 Cisco 스위치끼리 자동으로 맞추는 기능입니다. 편해 보이지만 사고가 커서 요즘은 끄고 쓰는 것이 일반적입니다.
= 동작 방식
| 모드 | VLAN 만들기 | 받은 목록 적용 | 전달 |
| server(기본) | 됨 | 함 | 함 |
| client | 안 됨 | 함 | 함 |
| transparent | 됨(나만) | 안 함 | 함 |
| off | 됨(나만) | 안 함 | 안 함 |
목록에는 리비전 번호가 있고, 번호가 큰 쪽이 무조건 이깁니다.
= 왜 위험한가
창고에 있던 스위치를 꽂았는데 도메인 이름이 같고 리비전이 더 높으면, 그 스위치의 옛 VLAN 목록이 전체에 덮어써집니다. 필요한 VLAN 이 사라지면서 회사 전체가 끊깁니다. client 모드여도 일어납니다.
= 권장 설정
vtp mode transparent
show vtp status :: 모드, 도메인, 리비전
= 중고, 예비 스위치를 꽂기 전에
1. 모드를 transparent 로 바꿉니다. 리비전이 0 이 됩니다.
2. delete flash:vlan.dat 로 옛 목록을 지우고 재부팅합니다.
= 꼭 써야 한다면
버전 3 을 씁니다. primary server 로 지정한 한 대만 바꿀 수 있어 위 사고가 나지 않습니다. 비밀번호도 겁니다. 스위치가 많아 VLAN 추가가 번거롭다면 Ansible 같은 자동화가 더 안전한 답입니다.

@ stack | 스위치 스택(StackWise) | 스택, 스태킹, 스위치 스택, StackWise, StackWise-480, stacking, 스택와이즈 | c-stack | q-stack | stack-role stack-replace stack-split v-stack-vpc v-hsrp-stack
= 한마디로
스택은 스위치 여러 대를 전용 케이블로 이어 한 대처럼 쓰는 기술입니다. IP 하나, 설정 하나로 관리합니다. Catalyst 9200, 9300 은 최대 8대입니다.
= 왜 쓰나
- 48포트 네 대를 192포트 스위치 한 대처럼 관리합니다.
- 업링크를 서로 다른 스위치에 꽂아 EtherChannel 로 묶을 수 있습니다. 한 대가 죽어도 층 전체가 끊기지 않습니다.
- HSRP 없이도 게이트웨이가 이중화됩니다.
= 동작 방식
1. 한 대가 Active(두뇌), 한 대가 Standby, 나머지는 멤버입니다.
2. Active 가 전체를 계산하고, Standby 가 상태를 계속 복사합니다.
3. Active 가 죽으면 Standby 가 이어받습니다(SSO). 다른 스위치의 통신은 거의 끊기지 않습니다.
= Active 를 정하는 순서
이미 Active 인 장비, 우선순위가 높은 장비(1~15, 기본 1), MAC 이 작은 장비 순입니다. 우선순위를 바꿔도 다음 재부팅부터 적용됩니다.
switch 1 priority 15
switch 2 priority 14
= 설계 요령
- 케이블은 고리로 연결합니다(1-2, 2-3, 3-1). 하나가 빠져도 스택이 유지됩니다.
- 업링크와 이중화할 서버는 Active 와 다른 멤버에 나눠 꽂습니다.
- 같은 모델 계열, 같은 라이선스, 같은 OS 버전이어야 합니다.
- 업그레이드하면 스택 전체가 재부팅됩니다. 멈추면 안 되는 서버실에는 vPC 나 따로 두 대가 낫습니다.
= 멤버를 교체할 때
1. 고장 난 장비와 같은 모델을 준비해 같은 OS 버전을 올립니다.
2. 전원을 끈 채 스택 케이블을 꽂고 그다음 전원을 켭니다. 켜진 채로 꽂으면 두 스택이 합쳐지며 한쪽이 재부팅됩니다.
3. 번호가 같으면 설정이 자동으로 들어갑니다.
= 확인하는 법
show switch :: 번호, 역할, 우선순위, 상태(Ready 가 정상)
show switch stack-ports :: 양쪽 케이블이 모두 OK 인지

@ svl | StackWise Virtual | StackWise Virtual, 스택와이즈 버추얼, SVL, VSS | c-svl | q-stack | r-swv v-stack-vss
= 한마디로
StackWise Virtual 은 코어급 Catalyst(9400, 9500, 9600) 두 대를 일반 광 포트로 이어 한 대처럼 쓰는 기술입니다. 예전 VSS 의 후속입니다.
= 왜 쓰나
코어 두 대를 하나로 보이게 해 HSRP 와 막힌 STP 선이 없어집니다. 아래 스위치는 두 코어에 선을 하나씩 꽂고 EtherChannel 로 묶으면 됩니다.
= 구성 요소
| 이름 | 역할 |
| SVL 링크 | 두 대를 잇는 선. 제어와 데이터가 지남. 2개 이상 |
| DAD 링크 | 두 대가 갈라졌는지 확인하는 별도의 선 |
| Active, Standby | 두뇌는 하나지만 트래픽은 두 대가 모두 처리 |
= 두 대가 갈라지면
SVL 이 모두 끊기면 둘 다 자기가 Active 라고 생각합니다. 같은 IP 와 MAC 이 두 곳에 생겨 큰 장애가 됩니다. DAD 가 이를 알아채면 원래 Active 였던 쪽의 포트를 모두 내려(recovery mode) 하나만 남깁니다. 그래서 DAD 링크를 꼭 연결합니다.
= 설계 요령
- SVL 은 서로 다른 라인카드나 포트 묶음에 나눕니다.
- 아래 장비는 반드시 양쪽에 모두 연결합니다. 한쪽에만 꽂으면 그 트래픽이 SVL 을 지납니다.
- 두 대의 모델, OS, 라이선스를 똑같이 맞춥니다.
- 처음 구성할 때 두 대 모두 재부팅됩니다. 운영 중인 코어라면 작업 시간을 넉넉히 잡습니다.
= 확인하는 법
show stackwise-virtual :: 도메인, 링크 구성
show stackwise-virtual link :: SVL 포트 상태(U 가 정상)
show stackwise-virtual dual-active-detection :: DAD 포트

@ vpc | vPC | vPC, 브이피씨, virtual port channel, virtual port-channel | c-nxbase | q-nxvpc | vpc-setup vpc-peerlink vpc-consist vpc-peergateway nxos-hsrp-vpc v-stack-vpc v-vpc-mlag
= 한마디로
vPC 는 Nexus 스위치 두 대가 서버나 아래 스위치에는 한 대처럼 보이게 하는 기술입니다. 두 대에 나눠 꽂은 선을 EtherChannel 하나로 묶을 수 있습니다.
= 왜 쓰나
- 막히는 선 없이 두 스위치를 모두 씁니다.
- 스위치 한 대가 죽어도 서버는 끊기지 않습니다.
- 스택과 달리 두 대의 두뇌와 설정이 따로라, 한 대씩 업그레이드할 수 있습니다.
= 구성 요소
| 이름 | 역할 |
| vPC 도메인 | 두 대를 묶는 번호. 같은 L2 망의 다른 쌍과 달라야 함 |
| 피어 킵얼라이브 | 상대가 살아 있는지 확인. 보통 mgmt0 |
| 피어 링크 | MAC, ARP 정보를 맞추고 일부 트래픽이 지남. 10G 이상 2개 권장 |
| 멤버 포트 | 서버로 가는 포트. 양쪽에서 같은 vPC 번호 |
= 동작 방식
1. 두 대가 역할(primary, secondary)을 정하고 설정이 같은지 검사합니다.
2. 서버가 보낸 트래픽은 받은 스위치가 바로 처리합니다. 피어 링크를 지나지 않습니다.
3. 피어 링크로 들어온 트래픽은 양쪽이 다 살아 있는 vPC 포트로 내보내지 않습니다. 루프를 막는 핵심 규칙입니다.
4. HSRP 는 양쪽이 모두 전달합니다.
= 피어 링크가 끊기면
킵얼라이브가 살아 있으면 secondary 가 자기 vPC 포트를 모두 내립니다. 양쪽에 꽂은 서버는 괜찮고, secondary 에만 꽂은 서버(orphan)는 끊깁니다. 그래서 모든 서버를 양쪽에 꽂습니다.
= 함께 넣는 설정
| 명령 | 이유 |
| peer-gateway | 상대 MAC 으로 온 패킷도 처리. 일부 NAS, 방화벽 대비 |
| auto-recovery | 정전 뒤 한 대만 켜졌을 때 살아남 |
| delay restore 150 | 라우팅이 준비된 뒤 포트를 올림 |
| peer-switch | 두 대가 같은 STP 루트로 보이게 |
| layer3 peer-router | vPC 위에서 라우팅 이웃을 맺을 때 |
= 자주 나는 문제
| 증상 | 원인 |
| Type-1 불일치로 포트가 안 올라옴 | STP 모드, MTU, 트렁크 설정이 두 대가 다름 |
| 특정 VLAN 만 멈춤 | 한쪽에만 VLAN 을 만듦 |
| 특정 서버만 외부 통신 안 됨 | peer-gateway 없음 |
| 라우팅 이웃이 이상함 | layer3 peer-router 없음 |

@ mlag | MLAG | MLAG, MC-LAG, 엠래그, 멀티 섀시 LAG, VSX | c-arista | q-arista | arista-mlag aruba-cx v-vpc-mlag
= 한마디로
MLAG 는 스위치 두 대에 걸쳐 포트를 묶어, 연결된 장비에는 한 대처럼 보이게 하는 기술입니다. 제조사마다 이름이 다릅니다.
= 제조사별 이름
| 제조사 | 이름 | 두 대 사이 링크 |
| Cisco Nexus | vPC | peer-link |
| Arista | MLAG | peer-link |
| Aruba CX | VSX | ISL |
| Juniper | MC-LAG, ESI-LAG | ICL, EVPN 은 필요 없음 |
| Huawei | M-LAG | peer-link |
표준이 아니어서 짝이 되는 두 대는 같은 제조사, 되도록 같은 모델이어야 합니다. 아래 장비는 평범한 LACP 로 연결합니다.
= 동작 방식
1. 두 대가 링크로 MAC 과 상태를 맞춥니다.
2. LACP 신호를 보낼 때 같은 시스템 ID 를 써서 한 대처럼 보입니다.
3. 별도의 길(킵얼라이브)로 상대가 정말 죽었는지 확인합니다.
4. 게이트웨이는 양쪽이 같은 가상 IP 와 MAC 으로 모두 답합니다.
= 설계 요령
- 킵얼라이브는 피어 링크와 다른 길로 둡니다. 함께 끊기면 둘 다 자기가 살아 있다고 여깁니다.
- 서버는 반드시 양쪽에 모두 꽂습니다.
- VLAN, STP, MTU 설정을 두 대에 똑같이 넣습니다.
- 랙이 많아지면 EVPN 멀티호밍(ESI)이 대안입니다. 피어 링크가 없고 두 대보다 많이 묶을 수 있습니다.
= 자주 나는 문제
| 증상 | 원인 |
| 묶이지 않음 | 두 대의 MLAG 번호나 시스템 ID 불일치 |
| 한 대를 끄면 끊김 | 한쪽에만 연결됨 |
| 중복 패킷, MAC 이 왔다 갔다 함 | 피어 링크 단절, 배선 실수 |

@ qinq | QinQ | QinQ, 큐인큐, 802.1ad, 이중 태그, dot1q tunnel | | q-vlan | r-qinq
= 한마디로
QinQ 는 이미 VLAN 번호표가 붙은 프레임에 번호표를 하나 더 붙이는 기술입니다. 통신사가 고객의 VLAN 을 그대로 실어 나를 때 씁니다.
= 왜 쓰나
- 고객이 쓰는 VLAN 번호가 서로 겹쳐도 바깥 번호표로 구별합니다.
- 고객은 VLAN 을 통신사에 알리지 않고 마음대로 추가합니다.
- 4094개 제한을 넘어설 수 있습니다.
= 동작 방식
1. 고객 스위치가 자기 번호표(안쪽, C-tag)를 붙여 보냅니다.
2. 통신사 입구 스위치가 바깥 번호표(S-tag)를 덧붙입니다.
3. 통신사 망은 바깥 번호표만 봅니다.
4. 출구에서 바깥 번호표를 떼면 원래 프레임이 나옵니다.
= 설정(통신사 쪽 입구 포트)
interface GigabitEthernet1/0/1
 switchport access vlan 500
 switchport mode dot1q-tunnel
 l2protocol-tunnel cdp
 l2protocol-tunnel stp
= 꼭 챙길 것
- 번호표가 하나 늘어 프레임이 4바이트 커집니다. 지나는 모든 장비의 MTU 를 1504 이상으로 올립니다.
- 네이티브 VLAN 이 바깥 VLAN 과 같으면 번호표가 벗겨져 다른 고객으로 샐 수 있습니다. 네이티브 VLAN 에도 태그를 붙입니다.
vlan dot1q tag native
- 고객 쪽에서는 통신사에 "태그를 그대로 통과시켜 주는지, 최대 크기가 얼마인지"를 먼저 묻습니다.

@ poe | PoE | PoE, 피오이, PoE+, PoE++, UPoE, power over ethernet, 802.3af, 802.3at, 802.3bt | | q-poe | poe h-poe v-poe
= 한마디로
PoE 는 랜선으로 데이터와 전기를 함께 보내는 기술입니다. AP, 전화기, 카메라를 콘센트 없이 설치할 수 있습니다.
= 규격
| 이름 | 스위치가 내는 전력 | 기기가 받는 전력 | 쓰는 예 |
| 802.3af (PoE) | 15.4W | 12.95W | 전화기, 고정 카메라 |
| 802.3at (PoE+) | 30W | 25.5W | AP, 회전 카메라 |
| 802.3bt 타입 3 | 60W | 51W | 최신 AP |
| 802.3bt 타입 4 | 90W | 71.3W | 화면 장치, 소형 PC |
= 동작 방식
1. 스위치가 약한 전압으로 PoE 기기인지 확인합니다. 일반 PC 를 꽂아도 전기를 보내지 않아 안전합니다.
2. 기기의 등급(class)을 읽고 필요한 만큼 떼어 둡니다.
3. 전원을 넣고, LLDP 나 CDP 로 더 필요한지 다시 맞춥니다.
= 전력 계산
스위치에는 전체 전력 한도(budget)가 있습니다. 48포트 스위치도 전원 용량에 따라 370W 나 740W 처럼 다릅니다. 예: AP 20대 x 25W + 전화기 20대 x 7W = 640W. 여유 20% 를 더하면 약 770W 가 필요합니다.
한도를 넘으면 나중에 꽂은 기기부터 켜지지 않습니다. 전원을 하나 더 달거나 스위치를 나눕니다.
= 설치 요령
- 60W 이상이면 Cat6a 를 씁니다. 선을 굵게 묶으면 열이 나므로 묶음을 작게 합니다.
- 거리는 데이터와 같은 100m 입니다.
- 스위치가 못 하면 중간에 인젝터를 답니다.
= 자주 나는 문제
| 증상 | 원인 |
| 전원이 안 들어옴 | 한도 초과, 케이블의 일부 심선 불량 |
| AP 가 켜졌는데 느리거나 무선 일부가 꺼짐 | 전력이 모자라 절전 모드 |
| 가끔 재부팅 | 접촉 불량, 전력 부족 |
포트를 껐다 켜면(shut, no shut) 기기가 재부팅됩니다. 천장에 있는 AP 를 되살릴 때 씁니다.

@ lldp | CDP 와 LLDP | CDP, LLDP, 이웃 장비 확인, Cisco Discovery Protocol, Link Layer Discovery Protocol | | q-cdp | b-lldp v-cdp-lldp
= 한마디로
CDP 와 LLDP 는 바로 옆에 연결된 장비가 무엇이고 어느 포트에 꽂혔는지 알려 주는 프로토콜입니다. CDP 는 Cisco 전용, LLDP 는 표준입니다.
= 언제 쓰나
- 구성도가 없거나 틀렸을 때 실제 연결을 하나씩 따라가며 그릴 때
- 케이블이 맞는 포트에 꽂혔는지 확인할 때
- AP 와 전화기에 음성 VLAN 과 전력을 알려 줄 때
= 알려 주는 것
장비 이름, 모델, OS 버전, 관리 IP, 양쪽 포트 번호, 네이티브 VLAN, 이중 방식(CDP)
= 알아 둘 값
| 항목 | CDP | LLDP |
| 보내는 간격 | 60초 | 30초 |
| 유지 시간 | 180초 | 120초 |
| Cisco 기본 | 켜짐 | 대개 꺼짐. lldp run 으로 켬 |
케이블을 뽑아도 유지 시간 동안은 목록에 남아 있습니다.
= 쓰는 요령
- 다른 제조사가 섞였으면 모든 장비에서 LLDP 를 켭니다.
- 목록에 안 보인다고 연결이 없는 것은 아닙니다. 중간의 비관리형 스위치는 스스로 나타나지 않고, 그 너머 장비가 보이기도 합니다.
- 통신사 회선, 방문자가 닿는 포트에서는 끕니다. 장비 버전이 그대로 보이기 때문입니다.
= 확인 순서로 구성도 그리기
1. 코어에서 이웃 목록을 봅니다.
2. 나온 스위치마다 접속해 다시 봅니다.
3. 포트 번호까지 적어 표로 만듭니다.
= 자주 나는 문제
| 증상 | 원인 |
| 이웃이 안 나옴 | 한쪽에서 꺼짐, 제조사가 달라 CDP 를 모름 |
| 네이티브 VLAN 불일치 로그 | 트렁크 양쪽 설정이 다름 |
| 전화기가 PC 와 같은 IP 대역을 받음 | 음성 VLAN 을 전달 못 받음 |

@ span | SPAN(포트 미러링) | SPAN, 포트 미러링, 미러링, 미러 포트, port mirroring, RSPAN, ERSPAN | | q-span | span r-span f-capture v-span
= 한마디로
SPAN 은 스위치 포트를 지나는 통신을 복사해 다른 포트로 보내는 기능입니다. 복사본을 Wireshark 나 보안 장비로 분석합니다. 원래 통신에는 영향이 없습니다.
= 언제 쓰나
- 서버가 정말 응답을 보냈는지 증거를 볼 때
- IDS, NDR 같은 보안 장비에 트래픽을 넘길 때
스위치는 목적지 포트로만 보내므로, 노트북을 그냥 꽂아서는 남의 통신이 보이지 않습니다.
= 종류
| 이름 | 분석기 위치 |
| SPAN | 같은 스위치 |
| RSPAN | 다른 스위치. 전용 VLAN 으로 나름 |
| ERSPAN | 라우팅으로 떨어진 곳. GRE 로 감쌈 |
= 설정
monitor session 1 source interface Gi1/0/10 both
monitor session 1 destination interface Gi1/0/24
show monitor session 1 :: 원본, 대상, 상태
no monitor session 1 :: 끝나면 꼭 지움
= 주의할 점
- 대상 포트는 분석 전용이 됩니다. PC 를 꽂아도 평소 통신은 안 됩니다. 원격 접속에 쓰던 포트를 대상으로 잡으면 접속이 끊깁니다.
- 원본의 송신과 수신을 합치면 대상 속도를 넘을 수 있습니다. 넘친 복사본은 버려지므로, 캡처에 빠진 패킷이 있다고 실제로 손실된 것은 아닙니다.
- VLAN 태그를 보려면 destination 에 encapsulation replicate 를 붙입니다.
- 세션 수가 장비마다 정해져 있습니다. 끝나면 지웁니다.
= 다른 방법
Catalyst 9000 은 장비 안에서 바로 캡처할 수 있습니다(monitor capture). 케이블 작업이 필요 없어 원격에서는 이쪽이 편합니다.

@ udld | UDLD | UDLD, 단방향 링크, 유디엘디 | | q-stp | udld
= 한마디로
UDLD 는 광 링크에서 한쪽 방향만 끊긴 상태를 찾아 포트를 내려 주는 기능입니다.
= 왜 필요한가
광케이블은 보내는 심과 받는 심이 따로입니다. 한 심만 끊기거나 잘못 꽂히면 포트는 살아 있는데 한쪽 신호만 갑니다. STP 는 상대의 BPDU 가 안 오니 막아 둔 포트를 열고, 그 순간 루프가 생깁니다.
= 동작 방식
1. 양쪽이 서로의 이름과 포트를 담은 신호를 주고받습니다.
2. 상대 신호 안에 내가 없으면 단방향으로 판단합니다.
3. 포트를 err-disabled 로 내립니다.
= 모드
| 모드 | 상대 신호가 그냥 사라지면 |
| normal | 상태를 모름으로만 표시하고 포트는 유지 |
| aggressive | 다시 확인해 보고 답이 없으면 포트를 내림 |
= 설정
udld aggressive :: 전역에서 켜면 광 포트에 모두 적용
udld port aggressive :: 포트 하나씩(구리 포트는 이렇게)
errdisable recovery cause udld :: 저절로 다시 시도
= 고르는 법
- 스위치끼리 잇는 광 링크에 씁니다. 양쪽 모두 켜야 하고 Cisco 끼리만 됩니다.
- LACP 로 묶은 링크는 LACP 가 단방향을 어느 정도 걸러 줍니다. 그래도 함께 켜도 됩니다.
- STP 의 loop guard 도 비슷한 사고를 막습니다. BPDU 가 안 오면 포트를 열지 않습니다.
- 다른 제조사와는 LACP(fast)나 BFD 로 대신합니다.
= 내려갔을 때
show udld neighbors 와 광 세기(show interfaces transceiver)를 보고, 패치 코드를 바꾸거나 심선을 확인합니다. 원인을 고치지 않고 포트만 되살리면 다시 내려갑니다.

@ pvlan | Private VLAN | Private VLAN, PVLAN, 프라이빗 VLAN, 사설 VLAN | | q-vlan | private-vlan v-vlan-pvlan
= 한마디로
Private VLAN 은 같은 VLAN, 같은 IP 대역 안에서도 장비끼리 서로 통신하지 못하게 나누는 기능입니다.
= 왜 쓰나
호스팅 서버, 호텔 객실, DMZ 서버처럼 게이트웨이하고만 통신하면 되는 곳에 씁니다. 서버 하나가 뚫려도 옆 서버로 번지지 않습니다. VLAN 과 IP 대역을 서버마다 쪼갤 필요가 없습니다.
= 포트 종류
| 종류 | 통신할 수 있는 상대 |
| Promiscuous | 모두. 게이트웨이, 방화벽 포트 |
| Isolated | Promiscuous 포트만 |
| Community | 같은 묶음끼리와 Promiscuous |
= 구성
1. 대표가 되는 primary VLAN 을 만듭니다.
2. 그 아래 isolated 또는 community VLAN 을 연결합니다.
3. 서버 포트는 host, 게이트웨이 포트는 promiscuous 로 지정합니다.
= 주의할 점
- 예전 장비는 VTP 를 transparent 로 두어야 만들 수 있습니다.
- L2 만 막습니다. 게이트웨이를 거쳐 돌아 들어오는 통신은 게이트웨이에 ACL 을 걸어 막습니다.
- 가상화 서버 안의 VM 끼리는 스위치까지 나오지 않습니다. vDS 의 PVLAN 이나 NSX 로 막아야 합니다.
= 더 간단한 방법
한 스위치 안에서만 막으면 되면 포트에 한 줄이면 됩니다. 단, 다른 스위치에 꽂힌 장비와는 통신이 됩니다.
switchport protected

@ stormctl | 스톰 컨트롤 | 스톰 컨트롤, 스톰컨트롤, storm control, storm-control, 브로드캐스트 스톰, 브로드캐스트 폭주, broadcast storm | | q-l2sec | storm-control ts-swhang f-floor
= 한마디로
브로드캐스트 스톰은 루프 때문에 방송 프레임이 끝없이 불어나 망이 멈추는 일이고, 스톰 컨트롤은 포트마다 방송의 양을 제한해 피해를 줄이는 기능입니다.
= 스톰이 났다는 신호
- 모든 포트 불이 한꺼번에 빠르게 깜빡임
- 여러 층이 동시에 끊기고, 스위치 접속도 안 됨
- MACFLAP 로그, CPU 급상승, 입력 브로드캐스트 급증
= 바로 할 일
1. 최근에 꽂은 선, 책상 아래 허브, 공유기를 먼저 의심해 뽑습니다.
2. 원격 접속이 안 되면 콘솔로 붙습니다.
3. 업링크를 하나씩 내려 보며 어느 층인지 좁힙니다.
4. 멈추면 그 스위치에서 show mac address-table 과 로그의 MACFLAP 포트를 찾습니다.
= 스톰 컨트롤 설정
interface range GigabitEthernet1/0/1 - 48
 storm-control broadcast level 1.00
 storm-control multicast level 5.00
 storm-control action trap
평소 방송은 보통 1% 도 안 됩니다. 멀티캐스트 영상을 쓰는 포트는 넉넉히 잡습니다. action shutdown 은 확실하지만 포트가 꺼지므로 PC 포트에만 씁니다.
= 근본 대책
- PC 포트: PortFast 와 BPDU Guard
- 스위치 사이: Rapid PVST+ 나 MST, Loop Guard
- 비관리형 허브를 책상에 두지 않게 하고, 포트를 늘려 줍니다.
스톰 컨트롤은 루프를 막는 것이 아니라 피해를 줄이는 마지막 장치입니다.
