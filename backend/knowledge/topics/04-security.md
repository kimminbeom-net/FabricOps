# 방화벽, 인증, 무선
# 공식 문서를 읽고 직접 쓴 요약. 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)"

## fw-failover | ASA 이중화(Failover) 구성과 확인 | failover active standby 이중화 전환 상태 동기화 | asa-922-general-config:324-329
조건: 같은 모델, 같은 메모리와 인터페이스 구성, 같은 방화벽 모드와 주 버전. 설정은 액티브에서만 바꾸고 스탠바이로 자동 복사됩니다.
링크 두 개: Failover 링크(생사 확인과 설정 복사), State 링크(연결 상태 복사). 하나로 같이 써도 되지만 바쁜 장비는 나눕니다.
확인: show failover, show failover state, show failover history. 수동 전환은 스탠바이에서 failover active.
각 인터페이스에 standby 주소를 넣어야 인터페이스 감시가 됩니다. 설정이 다르면 액티브에서 write standby.

## fw-failover-cause | ASA 가 스스로 전환되거나 전환이 안 됨 | failover 자주 전환 이유 split brain failed 원인 | asa-922-general-config:331
이유는 show failover history 의 Reason 에 나옵니다.
자주 바뀜: 감시 중인 인터페이스 연결 불량, 스위치 포트의 STP 대기(PortFast 를 켭니다), 폴링 시간을 너무 짧게 설정.
둘 다 액티브: Failover 링크가 끊긴 상태입니다. 링크와 스위치 VLAN 을 확인합니다.
전환 후 통신이 안 됨: 스위치의 MAC 학습과 ARP, 상대 장비의 경로를 봅니다. State 링크가 없으면 기존 연결은 모두 다시 맺어야 합니다.

## fw-upgrade | ASA 이중화 무중단 업그레이드 | zero downtime upgrade asa boot system 이미지 순서 | asa-922-general-config:321
순서: 1) 두 대의 disk0: 에 이미지 복사 2) 액티브에서 boot system disk0:/<이미지> 를 넣고 저장 3) 스탠바이 재시작: failover reload-standby 4) Standby Ready 가 되면 액티브에서 no failover active 로 넘김 5) 이전 액티브를 재시작 6) 필요하면 원래대로 되돌림.
버전 사이를 건너뛸 수 있는지는 릴리스 노트에서 확인합니다. 버전이 다른 동안에는 설정을 바꾸지 않습니다. 작업 전 설정과 라이선스를 백업합니다.

## fw-asym | 방화벽이 정상 통신을 버림(비대칭 경로) | 비대칭 asymmetric 세션 상태기반 방화벽 tcp not syn 핑은 되고 만 안 돼 | asa-922-general-config:363
방화벽은 연결의 처음(SYN)을 본 경우에만 나머지를 통과시킵니다. 가는 길과 오는 길이 다른 방화벽이면 버립니다.
증상: ping 은 되는데 TCP 만 안 되거나, 로그에 Deny TCP (no connection) 이 나옵니다. show asp drop 의 tcp-not-syn 이 늘어납니다.
조치: 라우팅을 고쳐 오가는 길을 같게 만듭니다. 꼭 필요하면 해당 트래픽만 TCP state bypass 를 적용하지만 보안 검사가 약해집니다.

## fw-ssh | ASA 에 SSH, ASDM 접속이 안 됨 | asa ssh asdm http server 관리 접속 허용 | asa-922-general-config:1334
SSH 에 필요한 것: crypto key generate rsa modulus 2048, ssh <관리대역> <마스크> <인터페이스이름>, aaa authentication ssh console LOCAL, username 계정.
ASDM 에 필요한 것: http server enable, http <관리대역> <마스크> <인터페이스이름>, asdm image disk0:/<파일>.
ASA 는 다른 쪽 인터페이스 주소로 접속하는 것을 막습니다. 안쪽 PC 는 inside 주소로 접속해야 하고, VPN 으로 inside 주소에 접속하려면 management-access inside 가 필요합니다.

## fw-mpf | ASA 검사 정책(ICMP, FTP 등) | inspect icmp mpf policy-map class 핑 안됨 | asa-922-firewall-config:26-245
기본 정책(global_policy)에는 DNS, FTP, SIP 등이 들어 있지만 ICMP 는 빠져 있는 경우가 많습니다. 그래서 안에서 밖으로 보낸 ping 의 응답이 막힙니다.
조치: policy-map global_policy, class inspection_default, inspect icmp. traceroute 까지 보려면 inspect icmp error.
확인: show service-policy.

## fw-connlimit | ASA 로 서버 공격(SYN flood) 줄이기 | embryonic 연결 제한 syn flood ddos conn-max | asa-922-firewall-config:25-403
완료되지 않은 연결(embryonic)이 정한 수를 넘으면 ASA 가 대신 응답해 진짜 연결만 서버로 넘깁니다.
설정: policy-map 의 class 에서 set connection embryonic-conn-max <수> per-client-embryonic-max <수>.
확인: show threat-detection statistics top tcp-intercept, show conn count. 대역폭을 채우는 공격은 방화벽에서 막을 수 없어 통신사 쪽 방어가 필요합니다.

## fw-sla | ASA 회선 두 개 자동 전환 | sla monitor track 이중 회선 기본경로 백업 isp | asa-922-general-config:1021
설정: sla monitor 1 에서 type echo protocol ipIcmpEcho <확인할 IP> interface outside, sla monitor schedule 1 life forever start-time now, track 1 rtr 1 reachability.
경로: route outside 0 0 <주 게이트웨이> 1 track 1, route backup 0 0 <예비 게이트웨이> 254.
확인할 IP 는 통신사 게이트웨이보다 안쪽 인터넷 주소가 좋습니다. NAT 도 예비 인터페이스용이 따로 있어야 합니다. 확인: show track, show route.

## vpn-remote | 재택용 Secure Client(AnyConnect) VPN 접속 문제 | anyconnect secure client 원격접속 ssl vpn 재택 접속 안됨 | asa-922-vpn-config:251
접속 자체가 안 됨: 바깥 인터페이스의 webvpn enable, 인증서 만료, 라이선스 수, TCP/UDP 443 차단을 봅니다.
로그인 실패: 계정과 AAA 서버(test aaa-server authentication), 동시 접속 수 vpn-simultaneous-logins(기본 3).
붙었는데 내부가 안 됨: 주소 풀 대역으로 돌아오는 내부 경로, NAT 제외, split-tunnel 목록에 그 대역이 있는지, 내부 DNS.
확인: show vpn-sessiondb anyconnect, 사용자 끊기는 vpn-sessiondb logoff name <계정>.

## vpn-split | Split Tunnel 설정 | split-tunnel 분리 인터넷 직접 재택 회선 부하 anyconnect 연결하면 안 돼 안 됨 | asa-922-vpn-config:164
회사 대역만 터널로 보내고 인터넷은 집 회선으로 나가게 합니다. 회사 회선 부담은 줄지만, 인터넷 트래픽에 회사 보안 장비가 적용되지 않습니다.
설정: access-list SPLIT standard permit <회사대역>, group-policy 의 split-tunnel-policy tunnelspecified, split-tunnel-network-list value SPLIT.
전체를 터널로 보내면(tunnelall) 바깥에서 들어와 다시 바깥으로 나가므로 same-security-traffic permit intra-interface 와 VPN 대역용 NAT 이 필요합니다.

## vpn-vti | 정책 기반 VPN 과 경로 기반 VPN(VTI) | vti crypto map 비교 tunnel interface 라우팅 이중화 | asa-922-vpn-config:243-291
crypto map 은 ACL 로 대상을 고르고, VTI 는 터널 인터페이스를 만들어 라우팅으로 보냅니다.
VTI 의 장점: OSPF, BGP 를 터널 위에서 쓰고, 대역이 늘어도 ACL 을 고치지 않으며, 회선 이중화가 쉽습니다.
라우터 설정: interface Tunnel0 아래 tunnel mode ipsec ipv4, tunnel source, tunnel destination, tunnel protection ipsec profile <이름>.
양쪽 방식이 달라도 맞출 수 있지만 상대의 암호화 대상을 any 로 맞춰야 하는 경우가 많습니다.

## dmvpn | DMVPN 스포크가 등록되지 않음 | nhrp hub spoke 스포크 허브 dmvpn 지점 | m_sec-conn-dmvpn-dmvpn-0:10-11
확인 순서: 스포크에서 허브 공인 IP 로 ping, IPsec SA, 허브에서 show dmvpn 과 show ip nhrp.
맞아야 하는 값: NHRP authentication 문자열, tunnel key, IPsec 설정. 스포크에는 ip nhrp nhs <허브 터널IP> 와 허브 공인 IP 매핑이 필요합니다.
라우팅 이웃이 안 맺어지면 허브의 ip nhrp map multicast dynamic 누락을 봅니다.
스포크끼리 직접 통신(Phase 3)은 허브에 ip nhrp redirect, 스포크에 ip nhrp shortcut. MTU 는 ip mtu 1400, ip tcp adjust-mss 1360 을 흔히 씁니다.

## ftd-manage | FTD 가 FMC 에 등록되지 않음 | ftd fmc 등록 configure manager 8305 sftunnel 연결 | management-center-device-config-76:948
FTD 와 FMC 는 TCP 8305 로 통신합니다. 중간 방화벽이 막거나 깊은 검사를 하지 않게 합니다.
FTD 에서: configure manager add <FMC IP> <등록키>, show managers 로 상태 확인. FMC 에서 같은 등록키로 추가합니다. NAT 이 끼면 NAT ID 도 양쪽에 같게 넣습니다.
확인: 관리 IP 끼리 ping, 두 장비의 시각, 버전 호환(FMC 버전이 FTD 이상).

## ftd-policy | FTD 에서 정책을 바꿨는데 적용이 안 됨 | deploy 배포 정책 fmc 적용 access control 순서 | management-center-device-config-76:261
FMC 에서 저장만 하면 장비에 반영되지 않습니다. Deploy 를 눌러 배포해야 합니다. Pending 상태와 실패 이유는 Deployment 화면에 나옵니다.
처리 순서: Prefilter → Security Intelligence → Access Control 규칙(위에서부터 먼저 맞는 것) → 기본 동작. 애플리케이션이나 URL 조건은 처음 몇 패킷이 지난 뒤에 판단합니다.

## ftd-trouble | FTD 에서 차단 원인 찾기 | firewall-engine-debug packet capture 이벤트 스노트 차단 lina | management-center-admin-76:533
순서: 1) FMC 의 Analysis → Connection Events 에서 어떤 규칙이 막았는지 2) Devices → Troubleshoot 의 Packet Tracer 와 Packet Capture 3) FTD CLI 에서 system support trace 또는 system support firewall-engine-debug 로 규칙 판단 과정을 봄 4) system support diagnostic-cli 로 들어가 ASA 와 같은 show conn, show nat, show asp drop.

## ise-policy | ISE 정책이 적용되는 순서 | policy set 인증 권한부여 authentication authorization 규칙 순서 | b_ise_admin_3_4:1115
요청이 오면 위에서부터 조건이 맞는 Policy Set 하나를 고르고, 그 안에서 Authentication(누구인지)을 확인한 뒤 Authorization(무엇을 허용할지) 규칙을 위에서부터 먼저 맞는 것으로 적용합니다.
새 규칙이 안 먹으면 위쪽의 더 넓은 규칙에 먼저 걸리는지 봅니다. 규칙마다 적중 횟수(Hits)가 나옵니다.

## ise-fail | ISE 인증 실패 원인 찾기 | live logs radius 실패 이유 인증서 ad 5440 12514 인증 원인 어디서 봐 | b_ise_admin_3_4:511
Operations → RADIUS → Live Logs 에서 실패한 줄의 돋보기를 누르면 이유(Failure Reason)와 단계가 나옵니다.
기록 자체가 없음: 스위치가 ISE 에 등록됐는지, 공유 키, UDP 1812/1813 차단, 스위치의 출발지 인터페이스.
공유 키가 다르면 invalid 또는 Message-Authenticator 오류가 나옵니다. 인증서 오류면 단말이 ISE 인증서를 믿는지, 만료일을 봅니다. 계정 오류면 AD 연결과 비밀번호 만료를 봅니다.
AD 는 시각이 5분 넘게 차이 나면 인증에 실패합니다.

## ise-node | ISE 노드 역할 | pan mnt psn persona 분산 구성 이중화 | b_ise_admin_3_4:210
PAN(관리): 설정 화면. MnT(감시): 로그와 보고서. PSN(정책 서비스): 스위치와 무선 장비의 인증을 처리. pxGrid: 다른 보안 제품과 정보 공유.
PAN 이 죽어도 PSN 이 살아 있으면 기존 정책으로 인증은 계속됩니다. 스위치에는 PSN 을 두 개 이상 등록합니다.
단독 구성은 한 대가 모든 역할을 합니다. 두 대면 서로 예비가 되게 나눕니다.

## ise-tacacs | ISE 로 장비 로그인 관리(TACACS+) | tacacs device admin 명령 권한 command set 49 | b_ise_admin_3_4:517-536
ISE: Device Administration 서비스를 켜고, 네트워크 장비의 TACACS 공유 키를 등록하고, 명령 묶음(Command Set)과 셸 프로파일을 만들어 정책에 연결합니다. 포트는 TCP 49.
장비(IOS): aaa new-model, tacacs server ISE1 에 주소와 키, aaa authentication login default group tacacs+ local, aaa authorization exec default group tacacs+ local, aaa accounting commands 15 default start-stop group tacacs+.
서버가 죽을 때를 위해 local 을 꼭 뒤에 붙이고, 설정하는 동안 다른 창으로 로그인 하나를 열어 둡니다. 기록은 Operations → TACACS → Live Logs.

## ise-cert | ISE 인증서 만료 | 인증서 만료 eap 갱신 csr 무선 접속 전부 실패 | b_ise_admin_3_4:350
EAP 인증서가 만료되면 802.1X 와 무선 접속이 한꺼번에 실패합니다.
확인: Administration → System → Certificates 의 만료일. 만료 전 알람을 켜고 최소 한 달 전에 바꿉니다.
갱신: CSR 만들기 → 사내 CA 서명 → 연결(Bind) → 용도(EAP, Admin, Portal) 지정. Admin 용도를 바꾸면 서비스가 재시작되어 잠깐 끊깁니다. 단말이 새 인증서의 발급 CA 를 믿는지 먼저 시험합니다.

## wlc-tags | Catalyst 9800 의 태그 구조 | policy tag site tag rf tag 프로파일 9800 구조 | c9800-best-practices:14-23
AP 하나에 태그 세 개가 붙습니다. Policy Tag: WLAN(SSID)과 Policy Profile(VLAN, 인증, QoS)을 묶음. Site Tag: AP 접속 설정과 본사형(local)인지 지점형(FlexConnect)인지. RF Tag: 채널과 출력.
AP 태그를 바꾸면 AP 가 다시 접속하므로 잠깐 끊깁니다.
같은 로밍 구역의 AP 는 같은 Site Tag 로 묶고, 하나에 500대 이하를 권합니다. 큰 곳에서 기본 태그 하나에 모두 넣으면 CPU 한쪽으로 몰립니다.

## wlc-apjoin | AP 가 무선 컨트롤러에 붙지 않음 | ap join capwap option43 dns 인증서 시각 country 9800 조인 안 돼 등록 안 됨 | b_wl_17_15_cg:453
순서: 1) AP 가 IP 를 받았는지 2) 컨트롤러 주소를 아는지: 같은 대역 방송, DHCP Option 43, DNS 의 CISCO-CAPWAP-CONTROLLER 3) UDP 5246, 5247 이 열렸는지 4) 컨트롤러와 AP 의 시각과 인증서 5) 국가 코드(Country Code)가 AP 모델과 맞는지.
확인: show ap summary, show wireless stats ap join summary 에 실패 이유가 나옵니다. AP 콘솔에서는 show capwap client rcb.
컨트롤러 시각은 NTP 로 맞춥니다.

## wlc-client | 무선 단말이 접속되지 않음 | 무선 접속 실패 radioactive trace 클라이언트 wifi 9800 | c9800-best-practices:82-84
확인: show wireless client mac-address <MAC> detail 에서 멈춘 단계를 봅니다. Associating(무선 신호, 속도), Authenticating(암호, RADIUS), IP Learn(DHCP, VLAN).
자세히 보기: Troubleshooting → Radioactive Trace 에 단말 MAC 을 넣고 시작한 뒤 다시 접속합니다.
IP Learn 에서 멈추면 컨트롤러 업링크 트렁크에 그 VLAN 이 있는지, 게이트웨이의 DHCP 릴레이를 봅니다.
인증을 여러 번 틀려 잠시 차단(client exclusion)된 경우도 확인합니다.

## wlc-slow | 무선이 느리거나 자주 끊김 | wifi 느림 간섭 채널 출력 ssid 개수 data rate 로밍 와이파이 느려 속도 | c9800-best-practices:66-104
순서: 1) 단말 신호 세기(-67dBm 보다 강한지)와 SNR(25dB 이상) 2) 채널 사용률과 간섭 3) AP 한 대에 붙은 단말 수.
조치: SSID 수를 줄임(방송 신호가 전파를 차지), 낮은 속도(1, 2, 5.5, 11Mbps)를 현장을 확인하며 하나씩 끔, 2.4GHz 는 20MHz 폭에 1, 6, 11 채널, 5GHz 위주로 사용.
이동하면서 끊기면 AP 간격과 출력 차이, 802.11r 지원 여부를 봅니다. 세션 시간 제한(Session timeout)이 짧으면 일정한 간격으로 다시 인증합니다.

## wlc-flex | FlexConnect 지점 무선 | flexconnect 지점 local switching standalone wan 끊김 | b_wl_17_15_cg:362
지점 AP 가 컨트롤러(본사)와 떨어져 있을 때 씁니다. 업무 트래픽을 지점에서 바로 내보내는 local switching 을 켜면 WAN 부담이 줄어듭니다.
WAN 이 끊기면 standalone 으로 바뀝니다. local switching 단말은 계속 쓰고, 중앙에서 처리하던 단말은 끊깁니다. 새 802.1X 인증까지 되려면 지점용 RADIUS 나 로컬 인증이 필요합니다.
AP 포트는 트렁크로 두고 native VLAN 은 AP 관리용, 업무 VLAN 을 함께 허용합니다.

## wlc-ha | 무선 컨트롤러 이중화 | 9800 sso ha n+1 rmi 이중화 컨트롤러 | c9800-best-practices:99
SSO: 두 대를 하나처럼 묶어 장애 때 AP 와 단말이 거의 끊기지 않습니다. 같은 모델과 버전, 전용 RP 링크가 필요합니다.
N+1: 예비 컨트롤러를 따로 두고 AP 에 Primary, Secondary 를 지정합니다. AP 가 다시 접속하느라 잠깐 끊기지만 거리와 모델 제한이 적습니다.
SSO 확인: show chassis, show redundancy states. RP 링크와 게이트웨이 확인(RMI)을 함께 써야 둘 다 액티브가 되는 것을 줄입니다.
