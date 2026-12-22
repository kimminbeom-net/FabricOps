# 로그 문구와 명령 출력 읽는 법
# 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)". 출처가 빈 항목은 공식 문서와 대조하지 않은 일반 지식

## log-macflap | 로그: MACFLAP_NOTIF (MAC 주소가 포트 사이를 오감) | macflap_notif sw_matm host is flapping between port mac 이동 로그 뜻 |
같은 MAC 이 두 포트에서 번갈아 보인다는 뜻입니다. 로그에 나온 VLAN 과 포트 두 개가 단서입니다.
원인: L2 루프, 서버 NIC 티밍 방식과 스위치 설정 불일치(스위치에 채널이 없는데 서버는 묶음), 무선 로밍, VM 이동.
구분: 여러 MAC 이 한꺼번에 오가고 CPU 와 사용률이 치솟으면 루프, 서버 한 대의 MAC 만 오가면 티밍 설정입니다. VM 이동은 한두 번으로 끝납니다.
확인: show mac address-table address <MAC>, show etherchannel summary, show spanning-tree vlan <번호>.

## log-ospf-adj | 로그: OSPF-5-ADJCHG 의 이유 읽기 | ospf adjchg full to down dead timer expired interface down detached 로그 뜻 |
from FULL to DOWN 뒤에 붙은 말이 이유입니다.
Dead timer expired: Hello 를 못 받음 — 회선 손실, CPU 과부하, 상대 장비 정지, 멀티캐스트 차단. Interface down or detached: 포트가 내려감. Neighbor Down: BFD node down 이면 BFD 가 먼저 감지한 것입니다. Too many retransmissions 는 MTU 불일치나 한쪽 방향 손실입니다.
같은 시각의 LINK-3-UPDOWN 이 있으면 회선부터, 없으면 손실과 CPU 를 봅니다.

## log-bgp-notif | 로그: BGP NOTIFICATION 코드 뜻 | bgp notification sent received 4/0 6/2 2/2 cease hold time expired 로그 뜻 코드 | 218027-troubleshoot-border-gateway-protocol-bas:6
4/0 hold time expired: 킵얼라이브를 못 받음 — 회선, CPU, MTU. 2/2 peer in wrong AS: remote-as 값이 틀림. 2/5 또는 비밀번호 불일치는 TCP 가 안 맺어지고 Invalid MD5 digest 로그가 납니다.
6/1 최대 경로 수(maximum-prefix) 초과, 6/2 상대가 관리자 종료, 6/4 관리자 초기화, 6/6 설정 변경.
sent 는 우리가 끊은 것, received 는 상대가 끊은 것입니다. received 면 상대 쪽 이유를 물어봅니다.

## log-updown | 로그: LINK-3-UPDOWN 과 LINEPROTO-5-UPDOWN 차이 | link-3-updown lineproto-5-updown changed state to down 로그 뜻 차이 | b_1718_sys_mgmt_9300_cg:181
LINK 는 물리(케이블, 모듈, 상대 전원), LINEPROTO 는 그 위의 프로토콜 상태입니다.
둘 다 down 이면 물리 문제입니다. LINEPROTO 만 down 이면 캡슐화나 킵얼라이브 불일치, EtherChannel 중단, 터널 목적지 도달 불가, SVI 라면 VLAN 에 켜진 포트가 없는 경우입니다.
administratively down 은 누가 shutdown 한 것입니다. 반복되면 show interfaces 의 last flapped 와 CRC 를 봅니다.

## log-errdis | 로그: PM-4-ERR_DISABLE 원인별 조치 | err_disable err-disabled errdisable psecure bpduguard link-flap 복구 자동 로그 뜻 이유 | b_1718_9300_cr:256
로그의 첫 낱말이 원인입니다. bpduguard: 단말 포트에 스위치를 꽂음. psecure-violation: 허용하지 않은 MAC. link-flap: 짧은 시간에 여러 번 끊김 — 케이블과 모듈. udld: 광 한쪽 방향만 통신. channel-misconfig: 상대가 채널이 아님. inline-power: PoE 이상. dhcp-rate-limit, arp-inspection: 허용량 초과.
확인: show interfaces status err-disabled, show errdisable recovery.
복구: 원인을 없앤 뒤 shutdown, no shutdown. 자동 복구는 errdisable recovery cause <원인> 이지만 원인이 남아 있으면 반복됩니다.

## log-dupip | 로그: DUPADDR (IP 주소 중복) | dupaddr duplicate address sourced by ip 중복 충돌 로그 뜻 |
로그에 적힌 MAC 이 같은 IP 를 쓰는 다른 장비입니다.
찾기: show mac address-table address <MAC> 로 포트를 따라가고, 그 포트가 스위치면 그 스위치에서 반복합니다. MAC 앞 여섯 자리로 제조사를 압니다.
가상 IP 가 중복으로 나오고 MAC 이 0000.0c07.acXX 이면 HSRP 두 대가 서로를 못 보는 것(둘 다 Active)이나 L2 루프입니다.
막기: 고정 IP 를 DHCP 범위에서 빼고, DHCP snooping 과 ARP 검사를 씁니다.

## log-duplex | 로그: CDP-4-DUPLEX_MISMATCH, NATIVE_VLAN_MISMATCH | cdp duplex_mismatch native_vlan_mismatch discovered 로그 뜻 |
DUPLEX_MISMATCH: 양쪽 이중 방식이 다름. 한쪽만 속도를 고정한 경우가 대부분입니다. 끊기지는 않고 느려지며 half 쪽에 late collision, full 쪽에 CRC 가 늘어납니다. 양쪽 모두 자동 또는 모두 같은 값으로 맞춥니다.
NATIVE_VLAN_MISMATCH: 트렁크 양쪽의 native VLAN 이 다름. 두 VLAN 이 섞이고 STP 가 막을 수 있습니다. show interfaces trunk 로 비교합니다.
같은 케이블의 양쪽 끝만 비교하면 되므로 로그에 나온 포트 두 개를 바로 봅니다.

## log-malloc | 로그: MALLOCFAIL (메모리 부족) | sys-2-mallocfail memory allocation failed 메모리 부족 로그 뜻 |
메모리를 요청했는데 주지 못했다는 뜻입니다. 방치하면 SSH 접속 불가, 라우팅 이웃 끊김, 재부팅으로 이어집니다.
확인: show memory statistics 의 Free 와 Largest, show processes memory sorted 를 하루 간격으로 비교합니다. 계속 늘어나는 프로세스가 있으면 누수입니다.
원인: 소프트웨어 버그(권장 버전 확인), 너무 많은 경로나 NAT 세션, 큰 로그 버퍼, 공격성 트래픽.
임시: 점검 시간에 재부팅. 그 전에 show tech-support 를 저장해 둡니다.

## log-sfp | 로그: 지원하지 않는 광모듈 | gbic_security_crypt unsupported transceiver sfp err-disabled 호환 로그 비정품 |
제조사가 확인하지 못한 모듈이라 포트를 막은 것입니다. 모듈이 덜 꽂혔거나 고장이어도 나옵니다.
확인: show interfaces status 의 Type 칸, show inventory, show interfaces transceiver detail.
Cisco IOS 에는 service unsupported-transceiver 가 있지만, 문제가 생기면 기술 지원에서 정품으로 바꿔 재현하라고 할 수 있습니다. 운영 구간에는 호환 목록의 모듈을 씁니다. 속도가 다른 모듈(1G 를 10G 전용 포트에)도 확인합니다.

## log-asa-deny | ASA 로그 번호 뜻 | asa-4-106023 asa-6-106015 305006 302014 302013 syslog 번호 deny 로그 뜻 teardown | asa-922-firewall-config:84
106023: ACL 이 막음. 로그에 적힌 access-group 이름의 규칙을 봅니다. 106015: 연결 기록이 없는 TCP — 비대칭 경로이거나 이미 끝난 연결. 305006: NAT 변환 실패 — NAT 규칙 순서나 대상. 106001, 106014: 허용 규칙이 없는 들어오는 TCP, ICMP.
302013, 302015: 연결 시작(TCP, UDP). 302014: 연결 종료. 733100: 위협 탐지 기준 초과. 104001, 104002: 이중화 전환. 113015: 로그인 실패.
302014 의 종료 이유: SYN Timeout 은 서버가 답하지 않음, TCP Reset-I 는 안쪽(보안 레벨이 높은 쪽), Reset-O 는 바깥쪽이 끊음, Idle Timeout 은 오래 안 쓴 것입니다.

## log-login | 로그: 로그인 실패가 계속 쌓임 | sec_login login_failed 무차별 대입 brute force ssh 로그인 실패 반복 관리 접속 공격 | b-security-vpn:2409
로그의 Source 주소를 봅니다. 외부 주소면 관리 접속이 인터넷에 열린 것입니다. 바로 access-class 로 관리 대역만 허용합니다.
사내 주소면 비밀번호를 바꾼 뒤 갱신하지 않은 백업, 감시, 자동화 프로그램인 경우가 많습니다.
설정: login block-for 300 attempts 5 within 60, login on-failure log, login on-success log. 막힌 동안에도 관리자가 들어올 수 있게 login quiet-mode access-class <ACL> 을 함께 넣습니다.
공용 계정 대신 사람마다 계정을 쓰면 누가 들어왔는지 남습니다.

## log-crash | 장비가 스스로 재부팅함 | 재부팅 원인 reload reason crashinfo system returned to rom 저절로 꺼짐 전원 crash 밤에 혼자 재부팅됐어 스위치 라우터 | b_1718_sys_mgmt_9300_cg:89
순서: 1) show version 의 System returned to ROM by, Last reload reason 2) show logging 과 원격 로그 서버의 직전 기록 3) dir crashinfo: 또는 dir flash: 의 crashinfo, system-report 파일.
power-on: 정전이나 전원 코드. reload command: 누가 재부팅. crash, watchdog, Critical process fault: 소프트웨어나 하드웨어 문제로 기술 지원에 파일을 보냅니다.
같은 시각에 옆 장비도 꺼졌으면 전원(UPS, 멀티탭)부터 봅니다. 장비 버퍼 로그는 재부팅하면 사라지므로 원격 로그 서버가 있어야 합니다.

## read-int | show interfaces 숫자 읽기 | show interfaces 읽는법 input errors output drops runts giants txload 늘어나 interface 인터페이스 | b_1718_9300_cr:492
먼저 clear counters <포트> 로 0으로 만들고 몇 분 뒤 다시 봅니다. 예전에 쌓인 숫자에 속지 않기 위해서입니다.
CRC, input errors: 케이블, 모듈, 이중 방식, 전자파. 이쪽에서 보이면 상대가 보낸 신호가 깨진 것입니다. output drops: 보낼 양이 속도를 넘음(혼잡, 순간 몰림). late collision: 이중 방식 불일치. runts, giants: 너무 짧거나 긴 프레임(MTU). overrun, ignored: 장비가 처리하지 못함.
txload 와 rxload 는 255분의 몇입니다. 128/255 면 약 절반을 쓰는 것입니다. last input never 는 한 번도 못 받은 것입니다.

## read-channel | show etherchannel summary 글자 뜻 | etherchannel summary 플래그 SU RD SD p i s d h w 글자 뜻 읽는법 | b_1718_lyr2_9300_cg:133
묶음 쪽: SU 는 L2 로 정상, RU 는 L3 로 정상, SD 와 RD 는 내려감.
포트 쪽: P 는 묶여서 정상, I 는 혼자 동작(상대가 LACP 를 안 보냄), s 는 중단(속도, VLAN, 모드가 다름), D 는 포트가 내려감, H 는 대기, w 는 묶이기를 기다림.
I 면 상대 장비의 채널 설정을, s 면 양쪽 포트 설정 차이를 봅니다. LACP 는 active 와 active, active 와 passive 만 됩니다. passive 끼리는 묶이지 않습니다. on 은 양쪽 모두 on 이어야 합니다.

## read-route | show ip route 읽기 | 라우팅테이블 읽는법 코드 뜻 O E2 IA B S C L 110/20 ad metric 게이트웨이 | b-ip-routing:254
앞 글자: C 직접 연결, L 자기 주소, S 정적, O OSPF, O IA 다른 영역, O E1 E2 외부에서 가져옴, D EIGRP, B BGP, S* 는 기본 경로.
[110/20] 의 앞은 신뢰도(AD, 낮을수록 우선), 뒤는 비용입니다. 여러 경로 가운데 먼저 마스크가 가장 긴 것이 이기고, 같은 대역이면 AD, 그다음 비용 순서입니다.
특정 주소가 어디로 가는지는 show ip route <IP>, 실제 전달은 show ip cef <IP>. 뒤의 시간이 아주 짧으면 최근에 경로가 바뀐 것입니다.

## read-arp | ARP 가 Incomplete 로 나옴 | show ip arp incomplete arp 응답없음 뜻 |
그 주소가 누구냐고 물었는데 답이 없다는 뜻입니다. 같은 VLAN 안의 문제이므로 라우팅은 볼 필요가 없습니다.
원인: 단말이 꺼짐, IP 를 잘못 적음, 단말이 다른 VLAN 에 있음, 트렁크에 VLAN 이 빠짐, 단말의 서브넷 마스크 오류, 포트 보안이나 ARP 검사가 버림.
확인: 단말이 꽂힌 스위치에서 show mac address-table interface <포트> 로 VLAN 을 봅니다. MAC 은 보이는데 ARP 만 안 되면 단말 설정이나 ARP 검사입니다.
ARP 는 정상인데 ping 만 안 되면 단말 방화벽입니다.

## read-trace | ping 과 traceroute 기호 뜻 | ping 기호 느낌표 traceroute 별표 !H !A !N 읽는법 |
ping: ! 응답, . 시간 초과, U 목적지에 갈 수 없다는 응답을 받음, M 조각낼 수 없음(MTU).
traceroute: * 는 그 장비가 답하지 않음, !A 는 ACL 이 막음, !H 는 호스트에 못 감, !N 은 네트워크에 못 감.
중간에 * 가 나와도 뒤쪽이 계속 나오면 문제가 아닙니다. 끝까지 * 만 나오면 마지막으로 답한 장비의 다음 구간이나 돌아오는 경로를 봅니다. 같은 두 주소가 번갈아 반복되면 라우팅 루프입니다.
윈도우 tracert 는 ICMP, 리눅스와 IOS traceroute 는 기본으로 UDP 를 써서 방화벽에 따라 결과가 다를 수 있습니다.

## read-light | 광모듈 수신 세기(dBm) 판단 | transceiver detail rx power dbm 광신호 약함 수신 세기 기준 읽는법 광케이블 | b_1718_9300_cr:355
확인: show interfaces <포트> transceiver detail 의 Rx Power 를 같은 화면의 Alarm, Warning 기준값과 비교합니다. 기준은 모듈마다 다릅니다.
-40 dBm 에 가까우면 빛이 전혀 안 오는 것입니다: 케이블 빠짐, 송신과 수신이 뒤바뀜, 상대 포트 꺼짐. 기준 근처로 약하면 커넥터 먼지, 심한 꺾임, 거리 초과입니다. 기준보다 세면 감쇠기를 넣습니다.
순서: 상대의 Tx 와 이쪽 Rx 차이를 계산 → 커넥터 청소 → 케이블 교체 → 모듈 교체. 한 번에 하나만 바꿔야 원인을 압니다. 광 끝을 눈으로 직접 보지 않습니다.

## read-cpu | show processes cpu 읽기 | show processes cpu sorted 98%/60% 인터럽트 interrupt 뜻 읽는법 cpu 사용률 95%/80% 슬래시 뭘 봐야 | b_1718_sys_mgmt_9300_cg:379
98%/60% 의 앞은 전체, 뒤는 인터럽트(패킷 처리)입니다.
뒤가 높으면 하드웨어로 넘기지 못한 트래픽이 CPU 로 오는 것입니다: 루프, 브로드캐스트, TTL 이 끝난 패킷, 로그를 남기는 ACL, 조각난 패킷. 앞만 높으면 특정 프로세스입니다: IP Input, ARP Input, SNMP ENGINE, BGP Scanner, SSH.
IP Input 은 라우팅되지 않는 패킷이 많음, SNMP ENGINE 은 감시 서버가 너무 자주 큰 표를 읽음, ARP Input 은 루프나 스캔입니다.
기록: show processes cpu history 로 언제부터 높았는지 봅니다. 잠깐 튀는 것은 정상입니다.

## read-stp | show spanning-tree 읽기 | spanning-tree 상태 BLK FWD LRN root desg altn 역할 뜻 읽는법 |
역할: Root 는 루트 스위치로 가는 가장 좋은 포트(스위치마다 하나), Desg 는 내보내는 포트, Altn 과 Back 은 막고 기다리는 포트입니다.
상태: FWD 전달, BLK 막음, LRN 배우는 중. Altn 이 BLK 인 것은 고장이 아니라 정상입니다.
This bridge is the root 가 코어가 아닌 다른 스위치에서 나오면 우선순위를 정하지 않은 것입니다. *TYPE_Inc, *PVID_Inc 가 붙으면 양쪽 포트 형식이나 native VLAN 이 다릅니다. Type 이 P2p 가 아니라 Shr 이면 half duplex 입니다.

## read-win4625 | 윈도우 로그인 실패 이벤트 4625 코드 뜻 | 4625 0xc000006a 0xc0000234 0xc0000064 로그인 실패 코드 이벤트 뜻 |
Sub Status 로 이유를 압니다. 0xC000006A 비밀번호 틀림, 0xC0000064 없는 계정, 0xC0000234 잠긴 계정, 0xC0000072 사용 안 함 계정, 0xC0000071 비밀번호 만료, 0xC0000193 계정 만료, 0xC0000133 시각 차이.
Logon Type: 2 직접, 3 네트워크(공유 폴더), 4 예약 작업, 5 서비스, 7 잠금 해제, 10 원격 데스크톱.
없는 계정(0xC0000064)이 여러 이름으로 쏟아지면 공격입니다. Source Network Address 를 막고 외부에 열린 포트를 확인합니다.

## read-winboot | 윈도우 서버가 저절로 꺼졌는지 확인 | 이벤트 6008 41 1074 재부팅 원인 윈도우 서버 꺼짐 kernel-power |
시스템 로그에서 봅니다. 1074: 사람이나 프로그램이 정상으로 재부팅(누가 했는지 나옴). 6008: 직전 종료가 비정상. 41 Kernel-Power: 정전, 전원, 멈춤. 1001 BugCheck: 블루스크린과 코드.
명령: Get-WinEvent -FilterHashtable @{LogName='System';Id=41,1074,6008,1001} -MaxEvents 20.
가동 시간: (Get-Date)-(Get-CimInstance Win32_OperatingSystem).LastBootUpTime. 업데이트 자동 재부팅이면 1074 에 TrustedInstaller 나 업데이트가 적힙니다.
가상 서버면 호스트의 HA 재시작 기록도 봅니다.
