## ts-pingweb | ping 은 되는데 웹이나 프로그램 접속이 안 됨 | ping 은 되는데 웹 안됨 접속 안 됨 포트 안 열림 서비스 안됨 핑은 되는데 http https 사이트 핑은 나가는데 웹은 안 열려 |
ping 은 상대가 켜져 있고 길이 있다는 뜻일 뿐, 포트가 열렸다는 뜻은 아닙니다.
1. 포트를 직접 시험합니다.
Test-NetConnection 10.10.30.5 -Port 443
nc -zv 10.10.30.5 443
2. 바로 거절되면 서버에 그 프로그램이 안 떠 있는 것입니다. 서버에서 ss -lntp 나 netstat -ano 로 봅니다. 127.0.0.1 에만 열려 있어도 밖에서는 안 됩니다.
3. 한참 뒤 시간 초과면 중간에서 막힌 것입니다. 서버 방화벽 → 중간 방화벽 → 스위치 ACL 순서로 봅니다.
4. 연결은 되는데 화면이 안 뜨면 MTU, 인증서, 프록시를 봅니다. 작은 페이지만 되고 큰 것이 멈추면 MTU 입니다.
5. 이름으로는 안 되고 IP 로는 되면 DNS 입니다.
6. 한 PC 만 안 되면 그 PC 의 프록시, 백신, hosts 파일입니다.
돌아오는 경로도 봅니다. 서버의 게이트웨이가 다른 장비를 가리키면 ping 은 되는데 방화벽이 TCP 만 버리는 일이 생깁니다.

## ts-onesite | 특정 사이트만 접속이 안 됨 | 특정 사이트만 안됨 한 사이트만 접속 안됨 네이버는 되는데 은행 관공서 외부 사이트 안 열림 |
1. 휴대폰 LTE 로 열어 봅니다. 거기서도 안 되면 그 사이트의 장애입니다.
2. 회사 안 다른 PC 에서 봅니다. 한 대만이면 PC(백신, 프록시, hosts, 브라우저 캐시)입니다.
3. 이름을 확인합니다. 회사 DNS 와 밖의 DNS 결과를 비교합니다.
nslookup site.example.com
nslookup site.example.com 8.8.8.8
4. 방화벽의 URL 필터, IPS, 국가 차단 로그에서 그 주소를 찾습니다. 새로 만든 사이트는 분류가 안 되어 막히는 일이 많습니다.
5. HTTPS 복호화를 하고 있으면 예외로 빼고 다시 해 봅니다. 은행, 관공서는 보통 예외로 둡니다.
6. 상대가 우리 공인 IP 를 막았을 수 있습니다. 다른 공인 IP 로 나가게 해서 비교합니다.
7. MTU: 그 사이트만 큰 응답에서 멈추면 방화벽의 MSS 값을 1360 정도로 낮춰 봅니다.
8. IPv6 주소를 먼저 받아 느려지는지: nslookup -type=aaaa
사이트가 여러 주소의 부품을 불러오면 일부만 막혀 화면이 깨집니다. 브라우저 F12 → 네트워크에서 빨간 줄의 주소를 봅니다.

## ts-vpnnoin | VPN 은 연결됐는데 내부 접속이 안 됨 | vpn 연결 됐는데 내부 서버 접속 안됨 원격 접속 공유폴더 안됨 재택 vpn 붙었는데 |
1. IP 로 되는지, 이름으로만 안 되는지 나눕니다. 이름만 안 되면 VPN 이 준 DNS 가 회사 것인지 봅니다(ipconfig /all).
2. 받은 경로에 그 서버 대역이 있는지 봅니다.
route print
스플릿 터널 목록에 새로 만든 대역이 빠진 경우가 많습니다.
3. 집 공유기 대역과 회사 대역이 겹치는지 봅니다. 둘 다 192.168.0.0/24 면 집 안에서 찾게 됩니다. 집 공유기 대역을 바꾸거나 회사 쪽에서 다른 대역으로 NAT 합니다.
4. 돌아오는 경로: 내부 코어에 VPN 풀 대역이 방화벽을 가리키는 경로가 있는지
5. 정책과 NAT: VPN → 내부 정책이 있는지, VPN 대역이 NAT 예외에 들어 있는지
6. 큰 것만 안 되면 MTU. VPN 쪽 MSS 를 1300 정도로 낮춥니다.
방화벽에서 packet-tracer 나 세션 로그로 그 사용자의 VPN IP 를 찾아보면 어디에서 막히는지 바로 나옵니다.

## ts-dnsslow | 인터넷 첫 화면이 늦게 뜸(DNS 느림) | dns 느림 첫 페이지 늦게 뜸 처음에만 느림 인터넷 창 열 때 늦음 5초 지연 이름 조회 |
한 번 열리면 빠른데 처음이 몇 초씩 걸리면 DNS 를 의심합니다.
1. 시간을 잽니다.
Measure-Command { Resolve-DnsName www.example.com }
dig www.example.com | grep "Query time"
보통 수십 ms 안쪽입니다. 5초, 10초처럼 딱 떨어지면 첫 번째 DNS 가 답하지 않아 두 번째로 넘어간 것입니다.
2. PC 가 받은 DNS 목록에 없어진 서버가 있는지 봅니다. DHCP 옵션을 고칩니다.
3. 사내 DNS 의 전달자(forwarder)에 죽은 주소가 있는지 봅니다.
4. 방화벽이 53 TCP 를 막는지 봅니다. 답이 크면 UDP 로 안 되어 TCP 로 다시 묻습니다.
5. IPv6 를 먼저 묻고 기다리는지 봅니다.
6. 폐쇄망이면 밖으로 가려는 조회 때문에 늦어집니다. 전달자를 끄고 루트 힌트 사용을 끕니다.
서버 로그인이나 SSH 접속이 처음에만 몇 초 늦는 것도 역방향 DNS 조회 때문인 경우가 많습니다. sshd_config 의 UseDNS no 로 비교합니다.

## ts-newvlan | 새 VLAN 을 추가했는데 통신이 안 됨 | 새 vlan 추가 통신 안됨 vlan 만들었는데 안됨 신규 대역 추가 체크 순서 게이트웨이 핑 안됨 |
빠뜨리기 쉬운 순서대로 봅니다.
1. VLAN 이 지나는 모든 스위치에 있는지. show vlan brief
2. 스위치 사이 트렁크에 허용됐는지. show interfaces trunk. 추가는 switchport trunk allowed vlan add 30
3. 액세스 포트가 그 VLAN 인지
4. 게이트웨이 SVI 가 up/up 인지. no shutdown, 그 VLAN 에 켜진 포트가 하나 이상
5. 단말의 IP, 마스크, 게이트웨이
6. DHCP 를 쓰면 ip helper-address 와 서버의 새 범위
7. 라우팅에 새 대역을 광고했는지. OSPF network 문이나 재분배
8. 방화벽에 새 대역으로 돌아가는 경로와 정책, NAT 대상
9. DHCP Snooping, DAI 의 VLAN 목록
10. 무선이면 AP 가 붙은 포트의 트렁크와 WLC 의 VLAN
게이트웨이까지 되고 밖이 안 되면 7, 8번, 게이트웨이도 안 되면 1~4번입니다.

## ts-afterswap | 장비나 서버를 바꾼 뒤 일부만 통신이 안 됨 | 장비 교체 후 통신 안됨 서버 교체 같은 ip arp 남음 일부만 안됨 방화벽 교체 후 clear arp |
가장 흔한 원인은 옆 장비에 남은 옛 ARP 입니다. IP 는 그대로인데 MAC 이 바뀌었기 때문입니다. Cisco 는 ARP 를 4시간 동안 기억합니다.
1. 게이트웨이와 통신사 라우터에서 그 IP 의 MAC 이 새 장비 것인지 봅니다.
show ip arp 10.10.30.5
clear ip arp 10.10.30.5
2. 통신사 장비는 직접 못 지웁니다. 새 방화벽에서 GARP 를 보내거나, 새 장비의 공인 IP 를 출발지로 핑을 보내거나, 통신사에 ARP 삭제를 부탁합니다. NAT 용 공인 IP 가 여러 개면 하나하나 모두 확인합니다.
3. MAC 에 묶어 둔 곳: port-security sticky, DHCP 예약, NAC, 정적 ARP, 라이선스
4. 포트 설정이 옛 장비에 맞춰져 있는지: 속도, 트렁크, LACP
5. 새 장비의 게이트웨이와 정적 경로가 빠짐없이 들어갔는지. 옛 설정과 비교
일부 대역만 안 되면 경로나 ARP, 모두 안 되면 포트와 VLAN 입니다.

## ts-noboot | 스위치, 라우터가 부팅되지 않음(rommon) | rommon switch: 부팅 안됨 스위치 안 켜짐 라우터 이미지 없음 복구 usb boot flash 깨짐 |
콘솔 화면을 먼저 봅니다.
화면이 rommon 1 > 또는 switch: 에서 멈춤 (OS 를 못 읽음)
dir flash: :: 파일이 있는지
boot flash:packages.conf :: Catalyst 9000 install 모드
boot flash:cat9k_iosxe.17.12.04.SPA.bin :: 파일로 바로
파일이 없으면 USB 로
dir usbflash0:
boot usbflash0:cat9k_iosxe.17.12.04.SPA.bin
부팅된 뒤에 다시 설치하고 boot system 과 설정을 확인합니다. USB 는 FAT32 로 만듭니다.
재부팅을 되풀이: 화면에 나오는 마지막 오류를 저장합니다. 최근 바꾼 OS 나 모듈을 되돌립니다. 스택이면 케이블을 빼고 한 대씩 켭니다.
글자가 전혀 안 나옴: 콘솔 속도(9600, 115200), 케이블, 전원 불
불은 켜지는데 멈춤: 전원 모듈을 바꿔 보고, 모듈과 광모듈을 모두 빼고 켭니다.
부팅은 되는데 설정이 비어 있음: show version 끝의 Configuration register 가 0x2142 면 설정을 읽지 않은 것입니다. config-register 0x2102 로 되돌립니다.
급하면 예비 장비에 백업 설정을 넣어 바꾸고 고장 장비는 사무실에서 봅니다.

## ts-cfglost | 재부팅했더니 설정이 사라짐 | 재부팅 후 설정 사라짐 초기화 설정 저장 안됨 write memory startup-config 없음 config register 0x2142 재부팅했더니 설정이 날아감 날아갔어 없어짐 |
1. 저장하지 않은 것: write memory 를 안 했으면 마지막 저장 시점으로 돌아갑니다. show running-config 맨 위의 Last configuration change 와 NVRAM config last updated 시각을 비교합니다.
2. 설정 레지스터가 0x2142: 비밀번호 복구를 한 뒤 안 되돌린 것입니다.
show version | include register
copy startup-config running-config :: 저장된 설정이 있으면 살아남. 이어서 인터페이스 no shutdown 확인
config-register 0x2102
write memory
3. NVRAM 고장: 저장할 때 오류가 났는지 로그를 봅니다.
4. 스택에서 새 장비가 Active 가 되면서 빈 설정이 적용된 것: 새로 넣는 장비는 전원을 끈 채 케이블을 연결하고 우선순위를 낮게 둡니다.
5. 다른 부팅 설정을 읽음: Nexus 는 show boot, Aruba 와 Huawei 는 다음에 읽을 설정 파일을 확인합니다.
복구: 백업 파일에서 되살립니다. 자동 백업(archive 의 write-memory, FabricOps 백업)을 켜 두면 하루 전으로 돌아갈 수 있습니다.

## ts-sshold | SSH 접속 때 no matching key exchange 오류 | ssh 접속 오류 no matching key exchange method cipher host key type offer diffie-hellman-group1-sha1 ssh-rsa 옛 장비 오래된 |
새 SSH 프로그램이 옛 암호 방식을 꺼서 생깁니다. 오류의 Their offer 에 장비가 지원하는 값이 나옵니다.
한 번만 접속할 때 (나온 값에 맞춰)
ssh -oKexAlgorithms=+diffie-hellman-group14-sha1 -oHostKeyAlgorithms=+ssh-rsa -oPubkeyAcceptedAlgorithms=+ssh-rsa -oCiphers=+aes128-cbc admin@10.0.0.1
계속 쓸 장비는 ~/.ssh/config 에
Host 10.0.0.1
  KexAlgorithms +diffie-hellman-group14-sha1
  HostKeyAlgorithms +ssh-rsa
  Ciphers +aes128-cbc
장비 쪽을 고치는 것이 좋습니다.
crypto key generate rsa modulus 2048
ip ssh version 2
ip ssh server algorithm encryption aes256-ctr aes128-ctr
ip ssh server algorithm kex ecdh-sha2-nistp256 diffie-hellman-group14-sha1
ip ssh server algorithm mac hmac-sha2-256
다른 오류
- REMOTE HOST IDENTIFICATION HAS CHANGED: 장비가 바뀌었거나 키를 새로 만든 것. 맞으면 ssh-keygen -R 10.0.0.1. 모르는 변화면 가로채기를 의심합니다.
- Connection refused: SSH 가 꺼졌거나 transport input 에 ssh 가 없음
- Connection closed: 접속 수(vty)가 꽉 찼거나 access-class 에 막힘

## ts-webgui | 장비 웹 관리 화면이 안 열림 | 장비 웹 관리 페이지 안열림 gui 접속 안됨 https err_ssl_version_or_cipher_mismatch 방화벽 관리 화면 브라우저 오류 |
1. 주소와 포트: https:// 를 붙이고 관리 포트(FortiGate 8443, 10443 등으로 바꿨는지)를 확인합니다.
2. ping 과 포트 시험. 안 되면 관리 접속 허용 목록과 관리 VLAN 입니다.
3. 허용 설정
- Cisco: ip http secure-server, ip http authentication local
- FortiGate: 인터페이스의 allowaccess https, 계정의 trusthost
- Palo Alto: 관리 프로필의 HTTPS 와 허용 IP
- ASA: http server enable, http 10.0.0.0 255.255.255.0 inside
4. ERR_SSL_VERSION_OR_CIPHER_MISMATCH: 옛 장비가 TLS 1.0 이나 약한 암호만 지원하는 것입니다. 장비 OS 를 올리는 것이 맞고, 급하면 격리된 관리 PC 의 옛 브라우저로만 엽니다.
5. 인증서 경고: 사내 CA 인증서로 바꾸면 없어집니다. 경고를 넘기기 전에 주소가 맞는지 봅니다.
6. 로그인 화면은 나오는데 돌아옴: 쿠키, 시각 차이, 접속 수 초과. 시크릿 창으로 해 봅니다.
7. 화면이 너무 느림: 장비의 관리 CPU, 로그 디스크가 찬 경우
웹이 안 되어도 SSH 나 콘솔은 되는 경우가 많으니 그쪽으로 상태를 먼저 봅니다.

## ts-tablefull | MAC, ARP, 세션 표가 가득 참 | mac table full arp 테이블 가득 참 세션 테이블 full 세션 수 초과 새 연결 안됨 신규 접속 안됨 용량 한도 |
증상: 이미 연결된 것은 되는데 새로 하는 것만 안 되거나, 일부 단말만 안 됩니다.
MAC 표 (스위치)
show mac address-table count
가득 차면 모르는 목적지로 보고 모든 포트로 뿌려 느려집니다. 한 포트에 MAC 이 수천 개면 루프나 공격입니다. port-security 로 제한합니다.
ARP, 경로 표 (L3 스위치)
show ip arp summary
show platform hardware fed switch active fwd-asic resource tcam utilization
SDM 템플릿이 용도에 맞는지 봅니다.
세션 표 (방화벽)
show conn count :: ASA
get system performance status :: FortiGate
show session info :: Palo Alto
한 PC 가 세션을 수천 개 쓰면 악성코드나 P2P 입니다. 출발지별 세션 제한을 겁니다.
NAT 포트
show ip nat statistics
공인 IP 하나로 약 6만 개까지입니다. 사용자가 많으면 공인 IP 를 묶음(풀)으로 늘립니다. UDP 시간 초과를 줄이는 것도 도움이 됩니다.
시간이 지나면 풀렸다가 또 차면 용량이 모자란 것이고, 갑자기 찼으면 원인 단말을 찾는 것이 먼저입니다.

## ts-routeloop | 라우팅 루프, traceroute 가 두 장비를 반복 | 라우팅 루프 routing loop ttl expired traceroute 반복 같은 장비 왔다 갔다 ttl 초과 |
증상: ping 에 "TTL 이 전송 중 만료"가 나오고 traceroute 에서 같은 두 주소가 되풀이됩니다.
흔한 원인
1. 기본 경로가 서로를 가리킴: A 의 기본 경로가 B, B 에는 그 대역이 없어 다시 A 로 보냄. 요약해서 광고한 대역 중 실제로 없는 주소에서 자주 생깁니다.
2. 재분배를 두 곳에서 하면서 경로가 되돌아옴
3. 정적 경로가 한쪽만 바뀜
4. 터널 목적지로 가는 길을 터널 안에서 배움
찾기
traceroute 10.20.1.5
되풀이되는 두 장비에서 각각
show ip route 10.20.1.5
show ip cef 10.20.1.5
두 장비가 서로를 다음 홉으로 가리키는 곳이 고칠 자리입니다.
고치기
- 요약 대역에 Null0 경로를 둡니다. ip route 10.20.0.0 255.255.0.0 Null0
- 재분배에는 태그를 붙여 되돌아온 것을 막습니다.
- 정적 경로에 track 을 걸어 죽은 길을 빼게 합니다.
루프가 있으면 그 구간 회선이 꽉 차고 CPU 가 오르므로, 공격을 받으면 피해가 커집니다. 안 쓰는 대역은 Null0 로 보내 둡니다.

## ts-wifinonet | 와이파이는 연결됐는데 인터넷이 안 됨 | 와이파이 연결됐는데 인터넷 안됨 인터넷 없음 무선 접속 됨 느낌표 ip 못받음 |
1. IP 를 봅니다. 169.254 나 0.0.0.0 이면 DHCP 입니다.
- AP 가 붙은 스위치 포트에 그 VLAN 이 허용됐는지
- DHCP 범위가 다 찼는지. 휴대폰은 랜덤 MAC 때문에 주소를 많이 씁니다. 임대 시간을 줄입니다(방문자용 2~4시간).
- WLC 의 정책 프로필 VLAN 이 맞는지
2. IP 는 정상인데 게이트웨이 핑이 안 되면 VLAN 이나 단말 격리 설정입니다.
3. 게이트웨이는 되는데 밖이 안 되면 방화벽 정책, NAT 대상에 무선 대역이 있는지 봅니다.
4. 핑은 되는데 이름이 안 되면 DNS 입니다.
5. 로그인 페이지(캡티브 포털)를 써야 하는 SSID 인지 봅니다. 페이지가 안 뜨면 http://neverssl.com 처럼 https 가 아닌 주소를 열어 봅니다.
6. 한 사람만 안 되면 저장된 네트워크를 지우고 다시 연결, VPN 과 사설 DNS(Private DNS) 끄기
7. 한 AP 에서만 안 되면 그 AP 의 스위치 포트 설정
WLC 에서 단말의 상태가 Run 이고 받은 IP 와 VLAN 이 맞는지 보면 무선 문제인지 유선 문제인지 바로 갈립니다.

## ts-meeting | 화상회의(Zoom, Teams)가 끊기거나 소리가 깨짐 | 화상회의 끊김 zoom teams 줌 팀즈 소리 끊김 화면 멈춤 품질 나쁨 회의 udp |
회의는 속도보다 손실과 지터에 약합니다. 한 사람당 3~4Mbps 면 충분합니다.
1. 유선으로 바꿔 봅니다. 좋아지면 무선 문제(신호, 채널 혼잡)입니다.
2. 한 사람인지 모두인지 봅니다. 한 사람이면 PC 의 CPU, VPN, 카메라 프로그램을 봅니다.
3. 손실을 잽니다.
ping -n 200 8.8.8.8
4. VPN 을 거치면 느려집니다. 회의 주소는 스플릿 터널로 직접 나가게 합니다.
5. 방화벽: UDP 가 막히면 TCP 443 으로 돌아가 품질이 떨어집니다. Zoom 은 UDP 8801~8810, Teams 는 UDP 3478~3481 을 엽니다. HTTPS 복호화와 IPS 예외로 둡니다. 포트와 주소는 각 서비스의 공식 안내에서 최신 값을 확인합니다.
6. 회선이 꽉 차는 시간인지 봅니다. 백업, 업데이트가 겹치면 우선순위(QoS)를 겁니다. 음성 EF, 영상 AF41
7. 프로그램의 통계 화면에서 지연, 지터, 손실을 확인합니다. Zoom 은 설정 → 통계, Teams 는 통화 상태
말하는 쪽의 올리는(업로드) 속도가 모자란 경우도 많으니 가정용 회선은 그쪽을 봅니다.

## ts-cctv | CCTV, IP 카메라 영상이 안 나오거나 끊김 | cctv ip 카메라 영상 안나옴 끊김 nvr 녹화 안됨 poe 카메라 재부팅 멀티캐스트 rtsp 554 |
1. 카메라가 켜져 있는지: 스위치에서 PoE 와 링크를 봅니다.
show power inline Gi1/0/5
show interfaces Gi1/0/5
밤에만 꺼지면 적외선 조명 때문에 전력이 모자란 것입니다. PoE+ 포트로 옮기거나 등급을 확인합니다.
2. 껐다 켜기: power inline never 다음 power inline auto
3. NVR 에서 카메라로 핑과 포트: RTSP 554, HTTP 80, ONVIF 는 제조사마다 다름
4. 영상이 뚝뚝 끊기면
- 거리: 구리 케이블 100m 를 넘었는지. 넘으면 광변환기나 중간 스위치
- 오류: CRC 가 느는지
- 업링크: 카메라 한 대 4~8Mbps, 100대면 수백 Mbps
- 저장 장치 쓰기 속도
5. 모든 포트로 영상이 퍼져 네트워크가 느려지면 멀티캐스트입니다. IGMP Snooping 과 Querier 를 켭니다.
6. 새 카메라가 안 보이면 공장 초기 IP(예: 192.168.1.x)라 대역이 다른 것입니다. 제조사 검색 도구로 찾습니다.
보안: 기본 비밀번호를 바꾸고, 카메라는 VLAN 을 따로 두고 NVR 하고만 통신하게 합니다. 인터넷에 바로 공개하지 않습니다.

## ts-fileslow | 파일 서버, NAS 복사가 느림 | 파일 서버 느림 nas 복사 느림 공유폴더 느림 전송 속도 smb 11mb 1g 안나옴 |
속도로 원인을 짐작합니다.
- 11MB/s 근처: 어딘가 100Mbps 로 잡힘
- 1MB/s 아래: 반이중, 손실, 무선
- 110MB/s 근처: 1G 의 정상 최대값. 더 빠르려면 10G 가 필요
1. PC 와 서버 포트 속도를 봅니다.
show interfaces status
Get-NetAdapter | Select-Object Name,LinkSpeed
2. 네트워크와 디스크를 나눠 봅니다. iperf3 로 네트워크만 재서 빠르면 디스크나 서버입니다.
iperf3 -c 10.10.30.5 -P 4
3. 작은 파일 수만 개는 원래 느립니다. 압축해서 하나로 옮겨 비교합니다.
4. 포트 오류, 드롭을 봅니다.
5. 백신 실시간 검사를 잠깐 끄고 비교합니다.
6. VPN 이나 먼 지점이면 지연 때문입니다. SMB 는 주고받는 횟수가 많아 지연에 약합니다. 로보카피의 여러 줄 전송이 도움이 됩니다.
robocopy D:\src \\10.10.30.5\share /E /MT:16 /R:1 /W:1
7. 특정 시간에만 느리면 백업, 복제 작업과 겹치는지 봅니다.

## ts-peak | 특정 시간에만 네트워크가 느려짐 | 특정 시간 느려짐 점심시간 아침 출근 저녁 매일 같은 시간 느림 회선 포화 백업 업데이트 원인 찾기 |
시간이 규칙적이면 누군가 정해 둔 작업입니다.
1. 언제부터 언제까지인지 그래프로 확인합니다. 회선 사용률, 포트별, 5분 단위
2. 그 시간에 많이 쓰는 단말을 찾습니다.
show flow monitor FM cache sort highest counter bytes long top 10 format table
방화벽의 상위 출발지, 앱 목록도 봅니다.
3. 자주 나오는 범인
- 아침 9시: PC 켜면서 업데이트, 메일, 로그인 스크립트
- 점심: 영상
- 밤: 백업, 복제, 백신 전체 검사
- 매월 둘째 주 수요일(한국 시각): 윈도우 정기 업데이트
4. 조치
- 백업과 배포 시간을 나누고 속도 제한을 둡니다.
- 업데이트는 내부 서버(WSUS)나 배달 최적화를 씁니다.
- 업무용 앱을 우선하고 영상과 업데이트를 제한합니다(QoS).
- 평소에도 70% 를 넘으면 증설을 검토합니다.
회선이 비어 있는데 느리면 방화벽 CPU, 세션 수, DNS 서버, 무선 채널을 같은 시간대로 비교합니다.

## ts-link100 | 1G 포트가 100M 로 잡힘 | 1g 인데 100m 로 잡힘 속도 100 기가 안나옴 링크 속도 떨어짐 랜선 cat5 8가닥 1기가 포트인데 100메가로 잡혀 기가 포트 |
1G 는 8가닥을 모두 쓰고 100M 은 4가닥만 씁니다. 그래서 가닥이 하나라도 끊기면 100M 로 떨어집니다.
1. 짧고 확실한 케이블로 바꿔 봅니다. 가장 흔한 원인입니다.
2. 벽 단자와 패치 패널을 건너뛰고 직접 연결해 봅니다.
3. 스위치에서 케이블을 시험합니다.
test cable-diagnostics tdr interface Gi1/0/5
show cable-diagnostics tdr interface Gi1/0/5 :: 네 쌍이 모두 Normal 인지, 끊긴 거리(m)
시험 중 링크가 잠깐 끊깁니다.
4. 케이블 표시가 Cat5e 이상인지, 길이가 100m 안인지
5. 어느 한쪽이 speed 100 으로 고정됐는지. 둘 다 자동으로 둡니다.
6. PC 랜카드의 절전 기능(Green Ethernet, 링크 속도 자동 낮춤)
7. 중간에 IP 전화기가 있으면 전화기의 PC 포트가 100M 인 모델인지
8. 옛 허브나 광변환기가 100M 짜리인지
확인: show interfaces status 의 Speed 가 a-1000

## ts-portdown | 포트가 안 올라옴(notconnect) 확인 순서 | 포트 안올라옴 링크 안됨 불 안들어옴 notconnect down 포트 다운 케이블 연결했는데 up 안됨 |
1. 상태 글자를 봅니다. show interfaces status
- disabled: 관리자가 끔. no shutdown
- err-disabled: 보호 기능이 막음. show interfaces status err-disabled 로 이유 확인
- notconnect: 신호가 없음. 아래로
2. 상대 장비가 켜져 있는지, 상대 포트도 켜져 있는지
3. 케이블을 바꾸고, 포트를 바꿔 봅니다. 문제가 케이블을 따라가는지 포트에 남는지 봅니다.
4. 광이면
- 양쪽 모듈 종류가 같은지(SR/SR, LR/LR), 싱글과 멀티 케이블이 맞는지
- 송신과 수신이 엇갈려 꽂혔는지. 한쪽의 두 가닥을 바꿔 봅니다.
- 받는 빛 세기: show interfaces Te1/1/1 transceiver detail. -30dBm 이하면 빛이 안 오는 것
- 커넥터 청소
5. 속도: 10G 포트에 1G 모듈을 꽂았으면 speed 1000, 25G 면 FEC 를 맞춤
6. 모듈을 인식하는지: show inventory, 로그의 unsupported transceiver
7. 콤보 포트면 구리와 광 중 어느 쪽이 선택됐는지(media-type)
8. up/down(프로토콜만 down)이면 상대가 L3 keepalive, UDLD, 캡슐화가 다른 것

## ts-swhang | 스위치가 먹통, 접속도 통신도 안 됨 | 스위치 먹통 멈춤 hang 접속 안됨 응답없음 전원 들어와있는데 통신안됨 재부팅해야하나 |
재부팅하기 전에 증거를 남깁니다. 껐다 켜면 원인이 사라집니다.
1. 불빛: 모든 포트가 함께 빠르게 깜빡이면 루프입니다. 업링크를 하나씩 빼 봅니다. 불이 모두 꺼졌으면 전원입니다.
2. 콘솔을 꽂습니다. 반응하면
show processes cpu sorted | exclude 0.00
show processes memory sorted
show logging
show interfaces | include line protocol|input rate|broadcast
3. 화면을 모두 저장합니다(PuTTY 로그 기능).
4. 루프면 원인 포트를 끕니다. 재부팅해도 다시 멈춥니다.
5. CPU 가 높으면 어떤 프로세스인지 보고, 메모리가 모자라면 그 상태를 저장한 뒤 재시작합니다.
6. 콘솔도 반응이 없으면 전원을 뺐다 꽂습니다. 시각을 적어 둡니다.
7. 다시 켜진 뒤
show version | include reason|returned
dir crashinfo:
같은 일이 두 번이면 OS 버그나 하드웨어입니다. show tech-support 를 모아 제조사에 문의하고 예비 장비를 준비합니다.
그 스위치 아래 AP, 전화기, 카메라도 함께 끊기므로 영향 범위를 먼저 알립니다.

## ts-fwpolicy | 방화벽 정책을 넣었는데 안 됨 | 방화벽 정책 추가했는데 안됨 정책 넣었는데 막힘 허용했는데 차단 포트 열었는데 안열림 순서 확인 |
1. 적용(커밋, 설치, 배포)했는지. Palo Alto 는 Commit, Check Point 는 Install Policy, FTD 는 Deploy
2. 순서: 위에 있는 차단 정책이나 더 넓은 정책에 먼저 걸리는지. 새 정책의 맞은 횟수가 0 이면 닿지 않은 것입니다.
3. 정책의 값
- 출발지: 중간에서 NAT 된 주소로 오는지
- 목적지: 서버 공개일 때 공인 IP 를 써야 하는지 사설 IP 를 써야 하는지 제품마다 다름(ASA 는 사설, Palo Alto 는 공인 IP + 안쪽 존, FortiGate 는 VIP 객체)
- 존과 인터페이스 방향, TCP/UDP 구분, 출발지 포트를 적지 않았는지
4. 트래픽이 방화벽까지 오는지 캡처로 확인합니다. 안 오면 앞쪽 라우팅입니다.
5. 나갔는데 답이 없으면 서버 게이트웨이나 돌아오는 경로입니다.
6. 이미 있던 세션은 옛 정책을 따릅니다. 그 세션을 지웁니다.
7. IPS, 앱 제어, URL 필터가 따로 막는지 보안 로그를 봅니다.
8. 서버 자체 방화벽
시험 명령
packet-tracer input outside tcp 1.2.3.4 12345 203.0.113.5 443 :: ASA
diagnose firewall iprope lookup 10.10.20.55 1024 8.8.8.8 443 tcp port2 :: FortiGate
test security-policy-match … :: Palo Alto

## ts-failslow | 이중화 전환이 오래 걸림 | 이중화 전환 느림 failover 오래 걸림 절체 시간 길다 수십초 끊김 hsrp ospf bgp 수렴 시간 줄이기 |
끊긴 시간으로 원인을 짐작합니다.
- 1~3초: 정상 범위
- 10초 안팎: HSRP 기본 타이머(hold 10초)
- 30초 안팎: STP 가 옛 방식이거나 portfast 누락, 스위치 재계산
- 40초 안팎: OSPF dead 시간
- 180초 안팎: BGP hold 시간
- 몇 분~4시간: ARP 나 MAC 이 안 바뀜
줄이는 법
1. 장비가 링크 끊김을 바로 알게 합니다. 중간에 스위치나 변환기가 있으면 모르므로 BFD 를 씁니다.
interface Te1/1/1
 bfd interval 300 min_rx 300 multiplier 3
router ospf 1
 bfd all-interfaces
2. rapid-pvst 나 MST 를 쓰고 스위치 사이 링크를 전이중으로
3. HSRP: standby 10 timers msec 250 msec 750 (장비 CPU 여유가 있을 때)
4. BGP: neighbor 198.51.100.1 fall-over bfd 또는 timers 10 30
5. 방화벽 전환 뒤 GARP 가 나가는지, 스위치가 새 포트로 MAC 을 배우는지
6. 되돌아올 때 끊기면 preempt delay 를 60초 이상 줍니다. 장비는 켜졌는데 라우팅이 아직인 상태로 넘겨받기 때문입니다.
시험은 케이블 빼기, 전원 끄기, 장비 재시작을 따로 해 봅니다. 결과가 서로 다릅니다.

## ts-asym | 가는 길과 오는 길이 달라 생기는 문제 | 비대칭 경로 asymmetric routing 한쪽만 통신 세션 끊김 방화벽 두대 가는길 오는길 다름 확인 방법 |
라우터만 있으면 문제없지만 상태를 기억하는 장비(방화벽, NAT, 로드밸런서)가 끼면 끊깁니다.
증상: ping 은 되는데 TCP 가 안 되거나, 연결 뒤 바로 끊김. 방화벽 로그에 TCP state, out of state, first packet isn't SYN, no session matched
찾기
1. 양쪽에서 각각 traceroute 를 해서 비교합니다.
2. 방화벽 두 대의 세션 표에서 그 연결을 찾습니다. 한쪽에는 나가는 것만, 다른 쪽에는 들어오는 것만 보입니다.
3. 캡처에서 SYN 은 지나는데 SYN-ACK 가 안 보이면 답이 다른 길로 간 것입니다.
자주 생기는 자리
- 서버 랜카드가 둘이고 게이트웨이가 다른 쪽
- 회선 두 개인데 들어온 회선과 다른 회선으로 답이 나감
- 같은 대역에 방화벽과 라우터가 함께 있고 서버 게이트웨이가 라우터
고치기
- 경로를 맞춥니다. 비용, Local Preference, 정적 경로로 한쪽을 주 경로로 정함
- 로드밸런서와 회선 이중화에는 SNAT 를 써서 답이 같은 장비로 돌아오게 함
- 방화벽 두 대를 HA 로 묶어 세션을 공유
상태 검사를 끄는 것(TCP state bypass, asymmetric 허용)은 원인을 찾는 동안만 씁니다.

## ts-snmpnms | 감시 화면에 장비가 안 뜨거나 값이 비어 있음 | 모니터링 장비 등록 안됨 nms 값 안나옴 snmp timeout 감시 그래프 비어있음 끊김 표시 실제로는 정상 |
1. 감시 서버에서 장비로 핑
2. SNMP 직접 시험
snmpwalk -v2c -c <커뮤니티> 10.0.0.1 1.3.6.1.2.1.1.5
snmpwalk -v3 -l authPriv -u monuser -a SHA -A <인증키> -x AES -X <암호키> 10.0.0.1 1.3.6.1.2.1.1.5
Timeout 이면
- 장비 ACL 에 감시 서버 IP 가 있는지, 중간 방화벽 UDP 161
- 커뮤니티나 사용자 이름이 틀려도 답을 안 주므로 Timeout 으로 보입니다. show snmp 의 Unknown community name 숫자가 늘면 이것입니다.
- VRF 관리망이면 장비가 그 VRF 로 답하는지
- 장비에 주소가 여러 개일 때 다른 주소로 답해 방화벽이 버림
3. 값이 일부만 비면: 포트 번호(ifIndex)가 재시작 뒤 바뀜, view 가 좁음, 그 모델이 지원하지 않는 OID
4. 그래프가 톱니처럼 튀면 32비트 카운터를 쓰는 것. 64비트(HC)로 바꿉니다.
5. 장비 CPU 가 높으면 답이 늦습니다. 수집 간격을 늘리고 큰 표(ARP, 경로)를 빼 봅니다.
6. 가끔 끊김으로 표시되면 핑 횟수와 시간 초과를 늘리고 두세 번 연속 실패일 때만 알리게 합니다.

## ts-ospfflap | OSPF 이웃이 자주 끊겼다 붙음 | ospf 이웃 끊김 반복 flapping dead timer expired neighbor down 자주 끊김 원인 |
로그의 이유를 먼저 봅니다. show logging | include ADJCHG
- Dead timer expired: 40초 동안 Hello 를 못 받음. 회선 손실, CPU 과부하, 회선 포화로 Hello 가 버려짐
- Interface down or detached: 링크 자체가 끊김. 케이블, 광모듈, 상대 장비
- 1-Way Received: 상대가 나를 못 봄. 한쪽 방향 손실이나 상대가 재시작
- Too many retransmissions: 큰 패킷이 못 지나감. MTU
확인
show interfaces Te1/1/1 | include error|drops|reset|rate
show ip ospf interface Te1/1/1
show processes cpu history
show interfaces Te1/1/1 transceiver detail
ping 10.1.1.2 size 1500 df-bit repeat 500
조치
1. 오류나 손실이 있으면 케이블과 모듈을 바꿉니다.
2. 회선이 꽉 차면 제어 트래픽(CS6)을 우선하게 합니다. 통신사 구간에서 표시가 지워지는지도 봅니다.
3. 라우터 ID 가 겹치는지 봅니다. 겹치면 경로가 나타났다 사라집니다. 로그에 DUP_RTRID
4. 원인을 찾는 동안 그 링크의 비용을 올려 다른 길로 보냅니다.
타이머를 늘려 덮는 것은 전환만 늦춥니다. 원인을 먼저 고칩니다.

## ts-hsrpflap | HSRP 가 Active, Standby 를 오감 | hsrp 상태 자주 바뀜 flapping active standby 반복 전환 state change 로그 standby |
로그 %HSRP-5-STATECHANGE 가 되풀이될 때 봅니다.
1. 두 장비 사이 L2 가 끊기는지: 트렁크에서 그 VLAN 이 지나는지, STP 가 자주 바뀌는지(show spanning-tree detail 의 변경 횟수)
2. 루프나 브로드캐스트 폭주로 Hello 가 버려지는지. MACFLAP 로그가 함께 나오면 루프
3. CPU 가 순간적으로 높은지: show processes cpu history. 타이머를 1초 아래로 줄였으면 기본(3, 10)으로 되돌려 비교
4. track 하는 회선이 흔들리는지: show track. IP SLA 가 가끔 실패하면 우선순위가 오르내립니다. delay down 10 up 30 을 넣습니다.
5. preempt 때문에 바로 되돌아오며 반복: preempt delay minimum 60
확인
show standby Vlan10 | include state|priority|track|Preempt
show logging | include HSRP|TRACK|MACFLAP|TOPO
급할 때는 한쪽 SVI 를 shutdown 해서 한 대로 고정하고 원인을 찾습니다. 그 VLAN 의 게이트웨이가 한 대만 남는다는 점을 알리고 합니다.

## ts-bgppath | BGP 트래픽이 원하지 않는 회선으로 감 | bgp 경로 원하지 않는 회선 예비 회선으로 감 트래픽 방향 바꾸기 경로 우회 best path 확인 |
나가는 것과 들어오는 것을 나눠 봅니다.
나가는 트래픽
show ip bgp 8.8.8.0/24 :: 경로마다 속성과 best 표시. 왜 졌는지 비교
show ip cef 8.8.8.8
- Weight → Local Preference → AS-Path 길이 순으로 봅니다. 주 회선에 local-preference 200 을 넣습니다.
- 받은 경로가 기본 경로 하나뿐이면 두 회선 중 어느 쪽 0.0.0.0/0 이 이기는지만 보면 됩니다.
- 정적 경로나 PBR 이 먼저 잡는지 확인합니다.
- 바꾼 뒤 clear ip bgp 198.51.100.1 soft in
들어오는 트래픽
- 우리 광고가 양쪽에 어떻게 나가는지: show ip bgp neighbors 198.51.100.1 advertised-routes
- 예비 회선에 AS 를 3번쯤 덧붙입니다(prepend). 상대가 자기 고객 경로를 우선하면 prepend 가 안 먹습니다. 통신사가 정한 커뮤니티를 붙이거나, 주 회선에만 더 잘게(/24) 광고합니다.
- 밖에서 확인: 통신사의 looking glass, bgp.tools, RIPEstat 에서 우리 대역을 찾습니다. 퍼지는 데 몇 분 걸립니다.
한쪽만 바꾸면 비대칭이 될 수 있습니다. 회선마다 방화벽이 따로 있으면 두 방향을 함께 맞춥니다.

## ts-tftpfail | 파일 복사(TFTP, FTP, SCP)가 실패함 | tftp 실패 timed out 파일 전송 안됨 copy tftp flash error opening scp 안됨 no space left permission |
오류별로
- Error opening tftp ... (Timed out): 서버까지 길이 없거나 PC 방화벽이 UDP 69 를 막음. PC 방화벽에 TFTP 프로그램을 허용하고 핑부터 확인. 관리 VRF 면 뒤에 vrf Mgmt-vrf 를 붙임
- No such file: 파일 이름, 대소문자, 서버의 기본 폴더
- Permission denied / Error code 2: 서버가 쓰기를 막음. 리눅스 TFTP 는 같은 이름의 빈 파일을 먼저 만들고 권한을 줘야 하는 경우가 있음
- No space left on device: 플래시 용량. dir flash: 로 보고 옛 파일 정리
- 큰 파일이 중간에 끊김: TFTP 는 느리고 약함. 옛 서버 프로그램은 32MB 나 4GB 에서 멈춤. SCP, HTTP, USB 로 바꿈
출발지를 정해 주기
ip tftp source-interface Vlan99
ip ftp source-interface Vlan99
SCP
ip scp server enable :: PC 에서 장비로 보낼 때
scp -O image.bin admin@10.0.0.1:flash:image.bin :: 새 OpenSSH 는 -O 가 필요할 때가 많음
HTTP
copy http://10.0.0.9/image.bin flash:
느릴 때: ip tcp window-size 65535, ip ssh bulk-mode(IOS-XE 새 버전), 가장 빠른 것은 USB 입니다.
옮긴 뒤에는 꼭 verify /md5 로 비교합니다.

## ts-stale | 내부망에서 모르는 장비가 붙어 있음 | 모르는 장비 미인가 단말 찾기 내부망 정체불명 ip 추적 비인가 공유기 허브 차단 방법 |
1. IP 에서 MAC: 게이트웨이의 show ip arp 10.10.20.77
2. MAC 에서 포트: 스위치의 show mac address-table address <MAC>, 업링크면 다음 스위치로
3. 제조사: MAC 앞 6자리(OUI). 공유기 회사면 개인 공유기일 가능성이 큽니다.
4. 이름과 종류: DHCP 서버의 호스트 이름, show lldp neighbors, nmap -O 10.10.20.77 (허가된 범위에서)
5. 위치: 포트 설명과 배선표로 자리를 찾아 실물을 확인합니다.
막기 (급할 때)
interface Gi1/0/12
 description BLOCKED-UNKNOWN-20261227
 shutdown
또는 MAC 만 막기
mac address-table static 0050.56aa.0021 vlan 20 drop
끄기 전에 의료, 설비 장비가 아닌지 확인합니다.
다시 안 생기게
- 안 쓰는 포트는 끄고 빈 VLAN 에 둠
- port-security 최대 개수, bpduguard(허브와 스위치 연결 차단), DHCP Snooping(공유기의 DHCP 차단)
- 802.1X 또는 NAC
- 한 포트에 MAC 이 여러 개면 허브나 공유기: show mac address-table dynamic interface Gi1/0/12
FabricOps 의 단말 위치 찾기에서 IP 나 MAC 으로 포트까지 바로 찾을 수 있습니다.

## ts-first5 | 장애 신고를 받았을 때 처음 5분 | 장애 접수 처음 할일 신고 전화 질문 초기 대응 무엇부터 물어볼것 신입 네트워크 장애 대응 순서 장애 신고 받으면 처음에 뭐부터 해 |
물어볼 것
1. 무엇이 안 되나요: 인터넷 전체, 특정 사이트, 프로그램 하나
2. 언제부터, 계속인지 가끔인지
3. 혼자인지 옆 사람도인지, 다른 층은 어떤지
4. 바뀐 것: 자리 이동, 새 장비, 업데이트, 공사
5. 화면에 나온 글자 그대로, 사진
바로 볼 것
1. 감시 화면에 빨간 장비가 있는지, 가장 위쪽 장비가 무엇인지
2. 최근 변경 작업이 있었는지
3. 내 자리에서도 같은지
범위로 나누기
- 한 명: PC, 케이블, 포트, IP
- 한 층: 그 층 스위치, 업링크, 전원
- 한 VLAN: 게이트웨이, DHCP
- 전체: 코어, 방화벽, 회선, DNS
- 인터넷만: 회선, 방화벽, DNS
말하기: "확인했습니다. 몇 층 전체가 안 되는 상태이고 10분 뒤 다시 알려 드리겠습니다"처럼 범위와 다음 연락 시각을 줍니다. 원인을 추측해서 말하지 않습니다.
기록은 처음부터 시각과 함께 적습니다. 30분이 넘어가면 윗선과 유지보수 업체에 알립니다.

## ts-errcount | 포트 오류 종류별 원인(CRC, runts, drops, overrun) | crc input errors runts giants output drops overrun ignored collisions late collision 원인 조치 포트 에러 종류 뜻 output drop 뭐야 입력 오류 출력 드롭 |
- CRC, input errors: 신호가 깨짐. 케이블, 광모듈, 먼지, 전기 간섭. 상대가 깨진 채로 보낸 것일 수도 있음(컷스루 스위치는 그대로 넘김)
- runts: 64바이트보다 작음. 반이중 충돌, 고장난 랜카드
- giants: 너무 큼. 점보 프레임인데 이쪽 MTU 가 작음
- collisions, late collision: 반이중. 속도와 전이중 설정이 양쪽이 다름
- output drops: 나가는 쪽이 꽉 참. 순간 몰림이나 회선 부족. 케이블 문제가 아님
- input queue drops, overrun, ignored: 장비가 받아 처리하지 못함. CPU 나 버퍼
- output errors, underrun: 드묾. 하드웨어
- interface resets: 링크가 다시 시작된 횟수
- unknown protocol drops: 상대가 보낸 CDP, LLDP 같은 것을 안 쓰는 것. 대개 무시해도 됨
보는 법
clear counters Gi1/0/5
5분 뒤 다시 봅니다. 누적된 옛 숫자가 아니라 지금 느는지가 중요합니다.
show interfaces Gi1/0/5 | include errors|CRC|drops|collision
show interfaces counters errors
CRC 가 늘면: 케이블 교체 → 모듈 교체 → 포트 이동 → 상대 장비 순서로 하나씩 바꿉니다. 정상 회선에서는 0 이어야 합니다.
