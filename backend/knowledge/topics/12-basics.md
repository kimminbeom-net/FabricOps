# 기본 원리와 프로토콜
# 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)". 출처가 빈 항목은 공식 문서와 대조하지 않은 일반 지식

## b-osi | OSI 7계층과 장애 찾는 순서 | osi 7계층 계층 모델 l1 l2 l3 l4 l7 뜻 설명 tcp/ip |
1 물리(케이블, 광), 2 데이터링크(MAC, 스위치, VLAN), 3 네트워크(IP, 라우터), 4 전송(TCP, UDP, 포트), 5~7 응용(HTTP, DNS).
장애는 아래에서 위로 봅니다: 링크 불(1) → 같은 VLAN 과 MAC(2) → IP, 게이트웨이, 경로(3) → 포트(4) → 프로그램(7).
ping 이 되면 3계층까지는 정상이므로 포트와 프로그램을 봅니다. ping 만 되고 웹이 안 되면 4계층 이상입니다.
데이터 이름: 2계층 프레임, 3계층 패킷, 4계층 세그먼트(TCP)와 데이터그램(UDP).

## b-path | 패킷이 목적지까지 가는 과정 | 패킷 전달 과정 mac 바뀜 ip 그대로 라우터 넘어갈때 통신 원리 흐름 |
PC 는 목적지가 같은 대역이면 바로 ARP 로 상대 MAC 을 찾고, 다른 대역이면 게이트웨이의 MAC 으로 보냅니다.
라우터를 지날 때마다 MAC 주소는 새로 바뀌고 IP 는 끝까지 그대로입니다(NAT 제외). TTL 은 하나씩 줄고 0이 되면 버립니다.
그래서 L2 캡처에서 보이는 MAC 은 바로 앞 장비의 것입니다. 서버가 보는 MAC 이 모두 게이트웨이 것이어도 정상입니다.
가는 길과 오는 길은 따로 정해집니다. 한쪽만 되면 돌아오는 경로를 봅니다.

## b-switch | 스위치가 프레임을 보내는 방식 | 스위치 동작 원리 mac 주소 테이블 학습 플러딩 flooding aging 허브 차이 어떻게 배워 |
받은 프레임의 출발지 MAC 을 포트와 함께 기억하고, 목적지 MAC 이 표에 있으면 그 포트로만 보냅니다. 없거나 브로드캐스트면 같은 VLAN 의 모든 포트로 보냅니다(플러딩).
기억은 보통 300초 동안 쓰지 않으면 지워집니다. 확인: show mac address-table, 시간은 show mac address-table aging-time.
플러딩이 계속되면: 표가 가득 참, 비대칭 경로로 한쪽 방향 트래픽만 지나감(ARP 유지 시간이 MAC 보다 길어서), STP 변화가 잦음.
허브는 항상 모든 포트로 보내고, 라우터는 브로드캐스트를 넘기지 않습니다.

## b-domain | 충돌 도메인과 브로드캐스트 도메인 | collision domain broadcast domain 충돌 브로드캐스트 차이 |
충돌 도메인은 동시에 보내면 부딪히는 범위로, 스위치는 포트마다 하나입니다. 전이중(full duplex)이면 충돌이 없습니다.
브로드캐스트 도메인은 브로드캐스트가 닿는 범위로, VLAN 하나가 하나입니다. 라우터나 L3 스위치에서 끊깁니다.
VLAN 을 나누면 브로드캐스트가 줄고 장애와 감염이 퍼지는 범위도 작아집니다. 단말이 수백 대를 넘으면 나누는 것이 좋습니다.

## b-vlan | VLAN 과 트렁크의 원리 | vlan 뜻 왜 쓰나 802.1q 태그 tag untagged access trunk 차이 원리 나눠 | b_1718_vlan_9300_cg:60
VLAN 은 한 스위치를 여러 개의 분리된 L2 망으로 나누는 것입니다. VLAN 끼리는 L3 장비를 거쳐야 통신합니다.
access 포트는 VLAN 하나에 속하고 태그 없이 주고받습니다(단말용). trunk 포트는 여러 VLAN 을 802.1Q 태그 4바이트로 구분해 나릅니다(스위치, 서버 가상화용).
native VLAN 은 트렁크에서 태그 없이 다니는 VLAN 이며 양쪽이 같아야 합니다.
쓸 수 있는 번호는 1~4094 이고 1002~1005 는 예약입니다.

## b-tcpudp | TCP 와 UDP 차이 | tcp udp 차이 신뢰성 연결 지향 3way handshake syn ack fin | url~RFC 9293: TCP~https://www.rfc-editor.org/rfc/rfc9293
TCP 는 연결을 맺고(SYN → SYN,ACK → ACK) 순서와 재전송을 보장합니다. 웹, 메일, 파일, SSH, DB 에 씁니다.
UDP 는 그냥 보내므로 빠르고 가볍습니다. DNS 조회, DHCP, NTP, SNMP, 음성, 영상, VPN(IKE), QUIC 에 씁니다.
끝낼 때 TCP 는 FIN 과 ACK 를 양쪽이 주고받고, RST 는 바로 끊는 것입니다.
방화벽 관점: TCP 는 첫 SYN 으로 세션을 만들고, UDP 는 시간으로만 세션을 관리합니다.

## b-tcpstate | TCP 연결 상태 뜻 | time_wait close_wait syn_sent established netstat 상태 뜻 많음 |
SYN_SENT 가 많음: 상대가 답하지 않음(방화벽, 서버 다운). SYN_RECV 가 많음: SYN flood 공격이거나 돌아가는 길이 막힘.
ESTABLISHED 는 연결됨. TIME_WAIT 는 끝낸 뒤 잠시 기다리는 정상 상태이며, 너무 많으면 연결을 재사용(keep-alive, 연결 풀)하게 합니다.
CLOSE_WAIT 가 계속 쌓이면 상대는 끊었는데 우리 프로그램이 연결을 닫지 않은 것으로, 프로그램 문제입니다.
확인: 윈도우 netstat -ano, 리눅스 ss -s 와 ss -tan state close-wait.

## b-window | 회선은 넓은데 파일 전송이 느림(TCP 창 크기) | 대역폭 지연 곱 bdp tcp window 창 크기 장거리 전송 느림 처리량 계산 |
TCP 한 연결의 최대 속도는 대략 창 크기 ÷ 왕복 지연입니다. 창 64KB, 지연 50ms 면 약 10Mbps 밖에 안 나옵니다.
그래서 해외나 장거리는 회선이 1Gbps 여도 한 연결은 느릴 수 있습니다. 여러 연결(iperf3 -P 8)로 재서 합이 커지면 회선은 정상이고 창 크기 문제입니다.
손실이 조금만 있어도 속도가 크게 떨어집니다. 먼저 손실을 없앱니다.
요즘 OS 는 창을 자동으로 키웁니다(window scaling). 중간 장비가 이 옵션을 지우면 느려집니다.

## b-ports | 자주 쓰는 포트 번호 | 포트번호 목록 22 23 25 53 80 443 3389 445 389 161 514 외우기 well-known |
22 SSH, 23 Telnet, 25 SMTP, 53 DNS(TCP, UDP), 67과 68 DHCP(UDP), 69 TFTP(UDP), 80 HTTP, 88 Kerberos, 110 POP3, 123 NTP(UDP), 143 IMAP, 161 SNMP 와 162 트랩(UDP), 179 BGP, 389 LDAP, 443 HTTPS, 445 SMB, 465와 587 메일 발송, 514 Syslog(UDP), 636 LDAPS, 993 IMAPS.
49 TACACS+, 1812와 1813 RADIUS(UDP), 500과 4500 IPsec(UDP), 1433 MSSQL, 1521 Oracle, 3306 MySQL, 5432 PostgreSQL, 3389 RDP, 5060 SIP, 5246과 5247 CAPWAP(UDP), 4789 VXLAN(UDP), 8080 웹 보조.
포트가 아니라 프로토콜 번호: ICMP 1, TCP 6, UDP 17, GRE 47, ESP 50, AH 51, EIGRP 88, OSPF 89, VRRP 112.

## b-arp | ARP 의 역할 | arp 뜻 원리 ip mac 변환 gratuitous arp proxy arp 게이트웨이 | url~RFC 826: ARP~https://www.rfc-editor.org/rfc/rfc826
같은 L2 망에서 IP 주소로 MAC 주소를 알아내는 방법입니다. "이 IP 누구야"를 브로드캐스트로 묻고 주인이 답합니다.
Gratuitous ARP: 묻지 않아도 스스로 알리는 것. HSRP 전환이나 VM 이동 뒤 스위치와 단말이 새 위치를 바로 알게 합니다.
Proxy ARP: 라우터가 대신 답하는 것. 마스크를 잘못 적은 PC 도 우연히 통신되어 문제를 숨길 수 있습니다.
확인: PC 는 arp -a, 장비는 show ip arp. 장비를 바꾼 뒤 잠깐 안 되면 상대의 ARP 기록을 지웁니다(clear ip arp <IP>).

## b-dnshow | DNS 가 이름을 찾는 순서 | dns 원리 동작 순서 재귀 루트 서버 캐시 권한 서버 포워더 | url~RFC 1034: DNS~https://www.rfc-editor.org/rfc/rfc1034
PC 캐시와 hosts 파일 → 설정된 DNS 서버(사내) → 그 서버의 캐시 → 전달자(forwarder)나 루트, .com, 해당 도메인의 권한 서버 순서로 묻습니다.
사내 이름은 사내 DNS 만 알기 때문에 PC 의 보조 DNS 에 8.8.8.8 을 넣으면 가끔 사내 이름을 못 찾습니다. 보조도 사내 DNS 로 둡니다.
보통 UDP 53 을 쓰고, 답이 크거나 영역 전송이면 TCP 53 을 씁니다. 둘 다 열어야 합니다.
없는 이름은 NXDOMAIN, 서버 문제는 SERVFAIL, 거절은 REFUSED 로 나옵니다.

## b-dnsrec | DNS 레코드 종류 | dns 레코드 a aaaa cname mx txt ptr ns soa srv 뜻 종류 | url~RFC 1035: DNS~https://www.rfc-editor.org/rfc/rfc1035
A 이름 → IPv4, AAAA 이름 → IPv6, CNAME 별명, MX 메일 서버, TXT 문자(SPF, 소유 확인), PTR IP → 이름, NS 담당 서버, SOA 영역 정보, SRV 서비스 위치(AD 가 씀), CAA 인증서 발급 허용 기관.
CNAME 은 다른 레코드와 같은 이름에 함께 둘 수 없어 도메인 맨 위(example.com)에는 쓰지 못합니다.
확인: nslookup -type=mx <도메인>, dig <이름> A +trace.
SOA 의 일련번호를 올리지 않으면 보조 DNS 로 변경이 넘어가지 않습니다.

## b-dhcphow | DHCP 주소를 받는 과정 | dhcp 원리 dora discover offer request ack 임대 갱신 옵션 relay giaddr 동작 과정 설명 | url~RFC 2131: DHCP~https://www.rfc-editor.org/rfc/rfc2131
DISCOVER(서버 찾기) → OFFER(제안) → REQUEST(이 주소 쓰겠다) → ACK(확정). 거절은 NAK 입니다.
처음은 브로드캐스트라 라우터를 넘지 못합니다. 다른 대역의 서버를 쓰려면 게이트웨이 장비가 중계(ip helper-address)하고, 서버는 중계 주소를 보고 어느 범위에서 줄지 고릅니다.
임대 시간의 절반이 지나면 갱신을 시도합니다. 서버가 잠깐 죽어도 임대가 남아 있으면 통신은 됩니다.
자주 쓰는 옵션: 3 게이트웨이, 6 DNS, 15 도메인, 43과 60 AP 컨트롤러 찾기, 66과 67 PXE, 150 IP 전화 TFTP.

## b-nat | NAT 종류 | nat pat 정적 동적 snat dnat 포트포워딩 오버로드 차이 공인 사설 | url~RFC 3022: Traditional NAT~https://www.rfc-editor.org/rfc/rfc3022
정적 NAT: 하나를 하나로 고정(서버 공개). 동적 NAT: 주소 묶음에서 빌려 씀. PAT(오버로드): 공인 IP 하나를 포트로 나눠 여럿이 씀(인터넷 공유기 방식).
SNAT 는 출발지를, DNAT 는 목적지를 바꿉니다. 포트 포워딩은 DNAT 입니다.
PAT 는 공인 IP 하나에 동시 연결이 약 6만 개까지라 사용자가 많으면 공인 IP 를 여러 개 씁니다.
NAT 는 보안 기능이 아닙니다. 방화벽 정책이 따로 있어야 합니다. IPsec(NAT-T 필요), SIP, FTP 는 NAT 에서 문제가 잘 생깁니다.

## b-private | 사설 IP 와 특수 주소 대역 | 사설 ip 대역 169.254 127.0.0.1 100.64 예약 주소 cgnat 특수 주소 | url~RFC 1918: Private Addresses~https://www.rfc-editor.org/rfc/rfc1918
사설: 10.0.0.0/8, 172.16.0.0/12(172.16~172.31), 192.168.0.0/16. 인터넷에서 라우팅되지 않습니다.
127.0.0.0/8 자기 자신, 169.254.0.0/16 DHCP 를 못 받았을 때 스스로 정한 주소, 100.64.0.0/10 통신사 공용 NAT(CGNAT), 224.0.0.0/4 멀티캐스트, 255.255.255.255 브로드캐스트.
문서 예시용: 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24.
공유기의 WAN 주소가 100.64~100.127 이면 통신사 NAT 뒤에 있어 밖에서 접속할 수 없습니다. 공인 IP 상품이 필요합니다.

## b-wildcard | 서브넷 마스크와 와일드카드 마스크 | 와일드카드 마스크 wildcard 0.0.0.255 계산 acl ospf 서브넷 마스크 변환 |
와일드카드는 서브넷 마스크를 뒤집은 것입니다. 255.255.255.255 에서 빼면 됩니다. /24 → 0.0.0.255, /26 → 0.0.0.63, /30 → 0.0.0.3, /22 → 0.0.3.255.
0은 꼭 맞아야 하는 자리, 1은 상관없는 자리입니다. host 10.1.1.1 은 10.1.1.1 0.0.0.0 과 같고, any 는 0.0.0.0 255.255.255.255 입니다.
IOS 의 ACL 과 OSPF, EIGRP 의 network 문은 와일드카드를, ASA 의 ACL 은 서브넷 마스크를 씁니다. 바꿔 적으면 엉뚱한 대역이 열립니다.

## b-vlsm | 대역 요약(슈퍼넷) 계산 | 경로 요약 supernet cidr 묶기 계산 vlsm 집약 aggregate | url~RFC 4632: CIDR~https://www.rfc-editor.org/rfc/rfc4632
연속된 대역을 한 줄로 묶는 것입니다. 10.1.0.0/24 ~ 10.1.3.0/24 네 개는 10.1.0.0/22 하나로 됩니다.
조건: 개수가 2의 거듭제곱(2, 4, 8)이고 시작 번호가 그 수로 나누어떨어져야 합니다. 10.1.2.0 부터 네 개는 /22 하나로 묶이지 않습니다.
묶으면 경로 수가 줄고 한 지점의 변화가 전체로 퍼지지 않습니다.
없는 대역까지 광고하게 되므로 요약하는 장비에 Null0 경로를 두어 루프를 막습니다(OSPF, EIGRP, BGP 는 자동으로 만듭니다).

## b-icmp | ICMP 를 다 막으면 안 되는 이유 | icmp 종류 type 3 8 11 차단 path mtu discovery ping 막기 | url~RFC 792: ICMP~https://www.rfc-editor.org/rfc/rfc792
type 8 과 0 은 ping 요청과 응답, type 3 은 갈 수 없음(code 4 는 MTU 초과로 조각내야 함), type 11 은 TTL 만료(traceroute).
type 3 code 4 까지 막으면 경로의 MTU 를 알 수 없어 VPN 이나 PPPoE 구간에서 큰 패킷만 사라집니다. 로그인은 되는데 화면이 안 뜨는 증상이 납니다.
권장: 외부에서 들어오는 ping 은 막더라도 type 3 과 11 은 허용합니다. IPv6 에서는 ICMPv6 를 막으면 통신 자체가 안 됩니다.

## b-mss | MTU 와 MSS 차이 | mtu mss 차이 1500 1460 1492 계산 터널 오버헤드 tcp adjust-mss | url~RFC 1191: Path MTU Discovery~https://www.rfc-editor.org/rfc/rfc1191
MTU 는 IP 패킷 최대 크기(이더넷 1500), MSS 는 TCP 데이터 최대 크기로 IPv4 에서 MTU - 40 = 1460 입니다.
줄어드는 곳: PPPoE 8(1492), GRE 24, VXLAN 50, IPsec 약 60~80바이트.
터널이나 PPPoE 를 쓰면 게이트웨이 인터페이스에 ip mtu 1400, ip tcp adjust-mss 1360 을 넣는 것이 안전한 시작값입니다.
최대 크기 찾기: 윈도우 ping -f -l 1472 <IP>(1472 + 28 = 1500), 리눅스 ping -M do -s 1472 <IP>. 안 되면 숫자를 줄입니다.

## b-stphow | STP 가 루프를 막는 원리 | stp 원리 루트 브리지 bpdu 포트 역할 rstp 차이 수렴 시간 mst pvst 종류 |
스위치들이 BPDU 를 주고받아 루트 하나를 정하고, 루트까지 비용이 가장 작은 길만 남기고 나머지 포트를 막습니다. 링크가 끊기면 막았던 포트를 엽니다.
루트는 우선순위(기본 32768)가 낮은 쪽, 같으면 MAC 이 작은 쪽입니다. 반드시 코어를 루트로 정합니다.
종류: 옛 STP(802.1D)는 30~50초, RSTP(802.1w)는 몇 초 안, PVST+ 와 Rapid PVST+ 는 VLAN 마다 하나씩, MST(802.1s)는 VLAN 을 묶어 몇 개만 돌립니다.
타사 스위치와 섞으면 MST 나 RSTP 가 잘 맞습니다.

## b-lacp | LACP, PAgP, static 채널 비교 | lacp pagp on 모드 차이 802.3ad 채널 원리 링크 묶음 장점 | b_1718_lyr2_9300_cg:105
여러 링크를 하나로 묶어 대역폭을 늘리고 한 가닥이 끊겨도 유지합니다. STP 는 하나의 링크로 봅니다.
LACP(표준, active/passive), PAgP(Cisco 전용, desirable/auto), on(협상 없음). 상대가 잘못 설정돼도 알 수 없는 on 보다 LACP 를 씁니다.
한 흐름은 한 가닥으로만 갑니다. 1G 네 가닥을 묶어도 파일 하나를 옮기는 속도는 1G 입니다. 나누는 기준은 port-channel load-balance 로 정합니다.
서로 다른 두 스위치에 걸쳐 묶으려면 스택, vPC, StackWise Virtual, VSX 같은 기능이 필요합니다.

## b-routing | 정적 라우팅과 동적 라우팅 고르기 | 라우팅 프로토콜 비교 정적 동적 ospf eigrp bgp rip isis 차이 언제 어떤 뭘 써 |
정적: 경로가 몇 개뿐이거나 출구가 하나인 지점. 단순하지만 상대가 죽어도 모를 수 있어 IP SLA 나 BFD 를 함께 씁니다.
OSPF: 회사 내부 표준. 여러 제조사가 섞여도 됩니다. EIGRP: Cisco 위주이고 설정이 쉽습니다. IS-IS: 통신사와 큰 데이터센터. BGP: 통신사, 다른 회사, 클라우드, 데이터센터 EVPN. RIP 은 새로 쓰지 않습니다.
거리 벡터(RIP, EIGRP)는 이웃이 알려 준 경로를 믿고, 링크 상태(OSPF, IS-IS)는 전체 지도를 스스로 그립니다.

## b-ad | 라우팅 신뢰도(AD) 값 | administrative distance ad 값 표 우선순위 110 90 20 200 170 경로 선택 |
Cisco 기본값: 직접 연결 0, 정적 1, eBGP 20, 내부 EIGRP 90, OSPF 110, IS-IS 115, RIP 120, 외부 EIGRP 170, iBGP 200. 255 는 쓰지 않음.
같은 대역(같은 마스크)을 여러 프로토콜이 알 때만 비교합니다. 마스크가 다르면 AD 와 상관없이 긴 쪽이 이깁니다.
예비 정적 경로는 끝에 큰 숫자를 붙입니다: ip route 0.0.0.0 0.0.0.0 <예비> 250.
제조사마다 다릅니다. Juniper 는 OSPF 내부 10, 정적 5, BGP 170 이고 FortiGate 는 정적 10, OSPF 110, eBGP 20 입니다.

## b-cast | 유니캐스트, 멀티캐스트, 브로드캐스트, 애니캐스트 | 유니캐스트 멀티캐스트 브로드캐스트 애니캐스트 차이 224 anycast 뜻 |
유니캐스트 1:1, 브로드캐스트 같은 망 전체, 멀티캐스트 신청한 대상만(224.0.0.0/4), 애니캐스트는 같은 주소를 여러 곳에 두고 가장 가까운 곳으로(8.8.8.8 같은 DNS, CDN, 데이터센터 공통 게이트웨이).
IPv6 에는 브로드캐스트가 없고 멀티캐스트가 대신합니다.
자주 보는 주소: 224.0.0.5와 6 OSPF, 224.0.0.10 EIGRP, 224.0.0.2 HSRPv1, 224.0.0.102 HSRPv2, 224.0.0.18 VRRP, 224.0.0.251 mDNS.

## b-dscp | QoS 표시값(DSCP) 고르기 | dscp ef af41 cs3 값 표 cos 매핑 음성 영상 46 표시 marking | url~RFC 4594: DiffServ Service Classes~https://www.rfc-editor.org/rfc/rfc4594
음성 EF(46), 화상회의 AF41(34), 신호 CS5 나 CS3(24), 중요 업무 AF21(18)~AF31(26), 라우팅 CS6(48), 일반 0, 백업이나 업데이트 CS1(8).
AF 의 앞 숫자는 등급, 뒤 숫자는 버릴 때의 순서(클수록 먼저 버림)입니다.
단말이 붙인 값을 그대로 믿지 말고 들어오는 포트에서 다시 붙입니다. IP 전화 포트만 믿습니다.
QoS 는 대역폭을 늘리지 않습니다. 혼잡할 때 무엇을 먼저 보낼지 정할 뿐이며, 통신사 구간에서는 계약이 없으면 무시됩니다.

## b-qosterm | QoS 용어: 분류, 표시, 대기열, 셰이핑, 폴리싱 | 셰이핑 폴리싱 차이 shaping policing queue wred llq 분류 용어 cbwfq | b-quality-of-service:303
분류(무엇인지 나눔) → 표시(DSCP) → 폴리싱이나 셰이핑(속도 제한) → 대기열(순서) → 혼잡 회피(WRED).
폴리싱은 넘친 것을 바로 버리고, 셰이핑은 잠깐 모았다가 보냅니다. 나가는 쪽 회선 속도에 맞출 때는 셰이핑, 들어오는 쪽 제한은 폴리싱입니다.
LLQ(priority)는 음성을 가장 먼저 보내되 한도를 둡니다. 보통 회선의 3분의 1을 넘기지 않습니다.
CBWFQ(bandwidth)는 혼잡할 때 최소 몫을 보장합니다.

## b-snmphow | SNMP 동작과 버전 | snmp 원리 oid mib trap inform get v2c v3 community 차이 | url~RFC 3411: SNMP Architecture~https://www.rfc-editor.org/rfc/rfc3411
감시 서버가 장비에 물어보는 것(GET, UDP 161)과 장비가 먼저 알리는 것(Trap, Inform, UDP 162)이 있습니다. Inform 은 받았다는 답을 기다립니다.
OID 는 값 하나의 번호, MIB 는 번호와 이름을 적은 사전입니다. 포트 사용량은 ifHCInOctets 처럼 64비트 카운터를 써야 1G 이상에서 값이 넘치지 않습니다.
v2c 는 community 라는 평문 암호라 엿볼 수 있고, v3 는 사용자 인증과 암호화가 됩니다. 새로 하면 v3 authPriv 를 씁니다.
읽기 전용(RO)만 쓰고 감시 서버 주소만 허용합니다.

## b-aaa | RADIUS 와 TACACS+ 차이 | radius tacacs+ 차이 비교 aaa 인증 권한 기록 언제 어떤 | url~RFC 8907: TACACS+~https://www.rfc-editor.org/rfc/rfc8907
RADIUS: UDP 1812, 1813. 인증과 권한을 한 번에 처리하고 비밀번호만 가립니다. 무선, 802.1X, VPN 사용자 인증에 씁니다.
TACACS+: TCP 49. 인증, 권한, 기록을 따로 처리해 명령마다 허용할지 정할 수 있습니다. 장비 관리자 로그인에 씁니다.
TACACS+ 의 본문 보호는 약한 방식이라 관리망처럼 분리된 구간에서 쓰고 공유 비밀값을 장비마다 길게(32자 이상) 둡니다.
서버가 죽을 때를 대비해 장비에 로컬 계정을 남기고, 명령 끝에 local 을 붙입니다.

## b-dot1x | 802.1X 인증이 진행되는 과정 | 802.1x 원리 eap supplicant authenticator radius eap-tls peap 차이 mab |
단말(supplicant) ↔ 스위치나 AP(authenticator) ↔ RADIUS 서버. 단말과 스위치 사이는 EAPOL, 스위치와 서버 사이는 RADIUS 입니다. 인증 전에는 EAP 만 통과합니다.
EAP-TLS 는 양쪽 인증서(가장 안전), PEAP 는 서버 인증서와 아이디, 비밀번호입니다. 단말이 서버 인증서를 확인하지 않으면 가짜 AP 에 비밀번호를 빼앗길 수 있습니다.
802.1X 를 모르는 프린터, CCTV 는 MAC 주소로 인증(MAB)하고 권한을 좁게 줍니다. MAC 은 쉽게 흉내 낼 수 있습니다.
도입은 감시 모드(막지 않고 기록) → 일부 층 → 전체 순서로 합니다.

## b-ipsec | IPsec 1단계와 2단계, 용어 | ipsec 원리 ike esp ah dh 그룹 pfs sa lifetime transport tunnel 용어 | url~RFC 4301: IPsec~https://www.rfc-editor.org/rfc/rfc4301
1단계(IKE SA): 서로를 확인하고 안전한 통로를 만듦 — 암호화, 해시, DH 그룹, 인증(PSK 나 인증서), 수명. 2단계(IPsec SA): 실제 데이터를 보호 — ESP 암호화, 해시, 보호할 대역, PFS.
ESP 는 암호화와 무결성, AH 는 무결성만(NAT 를 지나지 못해 거의 안 씀). 터널 모드는 원래 IP 까지 감싸고, 전송 모드는 데이터만 감쌉니다(GRE 와 함께).
권장: IKEv2, AES-256-GCM, SHA-256 이상, DH 14 이상(19, 20). 3DES, MD5, SHA-1, DH 2와 5는 쓰지 않습니다.
필요한 통신: UDP 500, UDP 4500, 프로토콜 50(ESP).

## b-vpnkind | VPN 종류 고르기 | vpn 종류 비교 ipsec ssl vpn dmvpn 전용선 wireguard gre mpls 무엇을 |
사무실끼리: IPsec 사이트 간. 지점이 많으면 DMVPN 이나 SD-WAN. 통신사에 맡기면 MPLS VPN.
재택: SSL VPN(443 이라 대부분 통과) 또는 IKEv2. 최근에는 앱마다 접속을 주는 ZTNA 로 옮기는 추세입니다.
GRE 는 암호화가 없지만 멀티캐스트와 라우팅 프로토콜을 나를 수 있어 IPsec 과 함께 씁니다.
SSL VPN 장비의 취약점은 랜섬웨어의 주된 통로이므로 패치를 가장 먼저 하고 다단계 인증을 겁니다.

## b-tls | HTTPS(TLS) 연결 과정 | tls 원리 핸드셰이크 인증서 체인 sni 버전 1.2 1.3 ssl 차이 | url~RFC 8446: TLS 1.3~https://www.rfc-editor.org/rfc/rfc8446
TCP 연결 뒤 ClientHello(지원 방식, 접속할 이름 SNI) → 서버의 선택과 인증서 → 키 교환 → 암호화 통신. 1.3 은 왕복 한 번으로 끝나고 1.2 는 두 번입니다.
단말은 인증서의 이름, 기간, 발급 기관까지 이어지는 체인을 확인합니다.
SSL 3.0, TLS 1.0, 1.1 은 쓰지 않습니다. 1.2 와 1.3 만 켭니다.
방화벽은 암호화돼도 SNI 로 어느 사이트인지는 알 수 있지만 내용은 복호화해야 봅니다.

## b-quic | QUIC, HTTP/3 때문에 방화벽 정책이 안 먹음 | quic udp 443 http3 유튜브 차단 안됨 구글 웹필터 우회 | url~RFC 9000: QUIC~https://www.rfc-editor.org/rfc/rfc9000
구글, 유튜브, 페이스북 등은 TCP 가 아니라 UDP 443(QUIC)을 씁니다. 웹 필터나 SSL 검사가 TCP 443 만 보면 그냥 지나갑니다.
조치: UDP 443 을 나가는 쪽에서 막으면 브라우저가 TCP 로 되돌아가 필터가 다시 동작합니다. 화면이 안 열리지는 않습니다.
QoS 나 트래픽 분석에서도 UDP 443 이 많이 보이는 것은 정상입니다.

## b-ipv6addr | IPv6 주소 종류와 줄여 쓰기 | ipv6 주소 fe80 2001 fd00 링크로컬 글로벌 유니크로컬 줄여쓰기 /64 | url~RFC 4291: IPv6 Addressing~https://www.rfc-editor.org/rfc/rfc4291
글로벌 2000::/3(공인), 유니크 로컬 fc00::/7(사설처럼, 보통 fd), 링크 로컬 fe80::/10(같은 링크 안에서만, 모든 인터페이스에 자동), 멀티캐스트 ff00::/8, 자기 자신 ::1.
앞의 0 은 생략하고 0 만 이어지는 곳은 :: 로 한 번만 줄입니다. 2001:0db8:0000:0000:0000:0000:0000:0001 → 2001:db8::1.
LAN 은 /64 를 씁니다. 라우팅 이웃과 게이트웨이는 링크 로컬 주소로 맺어집니다.
단말 주소는 여러 개가 정상입니다. ARP 대신 이웃 탐색(ND, ICMPv6)을 씁니다.

## b-dual | IPv4 에서 IPv6 로 옮기는 방법 | ipv6 전환 듀얼스택 dual stack nat64 dns64 6to4 터널 도입 |
듀얼 스택: 둘 다 켬. 가장 쉽지만 보안 정책과 감시도 두 벌이 필요합니다. NAT64 와 DNS64: IPv6 만 쓰는 단말이 IPv4 서버에 접속. 터널(6in4 등): IPv4 망 위로 IPv6 를 나름.
순서: 장비 지원 확인 → 주소 계획(지점마다 /48, VLAN 마다 /64) → 방화벽 정책 → 외부 서비스 → 내부.
쓰지 않는다고 생각해도 윈도우는 IPv6 가 켜져 있습니다. 액세스 포트에서 RA Guard 로 가짜 라우터를 막습니다.

## b-speed | 회선 속도 단위(bps 와 바이트) | mbps mb/s 차이 비트 바이트 변환 다운로드 속도 계산 100메가 기가 |
회선은 비트(bps), 파일은 바이트(B)로 말합니다. 8로 나눕니다. 100Mbps 는 최대 12.5MB/s, 1Gbps 는 125MB/s 이고 실제로는 90~95% 정도입니다.
시간 계산: 100GB 를 1Gbps 로 보내면 약 14~15분, 100Mbps 면 약 2시간 20분.
속도 측정 사이트의 값이 낮으면: 무선인지, PC 랜카드가 100M 로 연결됐는지, 보안 프로그램, 동시에 쓰는 사람을 봅니다.
현재 연결 속도: 윈도우 Get-NetAdapter 의 LinkSpeed.

## b-lldp | CDP 와 LLDP 로 옆 장비 찾기 | cdp lldp 차이 이웃 장비 확인 show cdp neighbors detail 토폴로지 케이블 추적 옆에 어떤 스위치 연결돼 있는지 | b_1718_int_and_hw_9300_cg:82
CDP 는 Cisco 전용, LLDP 는 표준입니다. 포트 너머의 장비 이름, 포트, 모델, 관리 IP 를 알려 줍니다.
확인: show cdp neighbors detail, show lldp neighbors detail. LLDP 는 lldp run 으로 켭니다.
구성도가 없을 때 코어에서 시작해 하나씩 따라가면 전체를 그릴 수 있습니다.
외부에 연결된 포트(통신사, 방문자 구역)에서는 정보가 새므로 끕니다: no cdp enable, no lldp transmit. IP 전화는 이것으로 음성 VLAN 을 알기 때문에 단말 포트에서 무작정 끄지 않습니다.

## b-ntphow | NTP 계층과 시각 서버 구성 | ntp stratum 계층 구성 방법 시각 서버 사내 권장 | url~RFC 5905: NTP~https://www.rfc-editor.org/rfc/rfc5905
stratum 1 은 GPS 나 원자시계에 직접 연결된 서버이고 숫자가 클수록 멉니다. 16 은 동기화되지 않은 상태입니다.
권장: 코어 두 대나 전용 서버가 외부 시각 서버 3개 이상을 따르고, 나머지 장비는 모두 사내 서버를 따릅니다. 한 곳만 보면 틀려도 알 수 없습니다.
국내 공개 서버로는 time.bora.net, time.kriss.re.kr 이 많이 쓰입니다.
시각이 맞아야 로그 비교, 인증서, Kerberos, OTP 가 제대로 됩니다. 장비 시간대는 clock timezone KST 9.

## b-lb | 로드밸런서 L4 와 L7 차이 | 로드밸런서 l4 l7 차이 원리 slb alb nlb 언제 | url~HAProxy: Load balancing FAQ~https://www.haproxy.com/blog/loadbalancing-faq
L4 는 IP 와 포트만 보고 나눕니다. 빠르고 모든 프로토콜에 쓸 수 있습니다. L7 은 HTTP 내용(주소, 헤더, 쿠키)을 보고 나눕니다. 연결을 대신 맺으므로(프록시) 단말 쪽과 서버 쪽 연결이 따로입니다.
L7 이 필요한 경우: 주소마다 다른 서버로, HTTPS 를 장비에서 풀기, 쿠키로 같은 서버 유지, 웹 방화벽.
L7 이나 SNAT 를 쓰면 서버 로그에 로드밸런서 IP 만 남습니다. X-Forwarded-For 헤더를 기록하게 합니다.

## b-cdnproxy | 프록시, 리버스 프록시, CDN | 프록시 리버스프록시 cdn 차이 정방향 역방향 캐시 |
포워드 프록시: 직원 앞에 두고 인터넷으로 나가는 접속을 대신함(필터, 기록). 리버스 프록시: 서버 앞에 두고 들어오는 접속을 대신 받음(Nginx, 로드밸런서, 웹 방화벽).
CDN: 전 세계에 리버스 프록시와 캐시를 두어 가까운 곳에서 응답합니다. 원래 서버 IP 를 숨기고 DDoS 도 줄입니다.
CDN 을 쓰면 원래 서버 방화벽은 CDN 주소 대역만 허용합니다. 그러지 않으면 우회 공격을 받습니다.
PC 의 프록시 설정 확인: netsh winhttp show proxy, 브라우저 설정, PAC 파일.
