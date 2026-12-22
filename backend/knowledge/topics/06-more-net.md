# 라우터와 스위치 더 보기
# 공식 문서를 읽고 직접 쓴 요약. 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)"

## ios-init | 스위치 처음 설정하기 | 초기 설정 새 장비 hostname 관리 ip ssh 계정 기본 dns 명령 오타 멈춤 no domain lookup | b_1718_sys_mgmt_9300_cg:69
순서: 1) hostname 과 관리 VLAN 의 SVI 주소, ip default-gateway(라우팅을 켰으면 ip route 0.0.0.0 0.0.0.0) 2) ip domain name 과 crypto key generate rsa modulus 2048, ip ssh version 2 3) username <이름> privilege 15 algorithm-type scrypt secret <암호> 4) line vty 0 15 에 login local, transport input ssh 5) NTP, syslog, SNMP 6) 업링크 트렁크와 단말 포트 7) write memory.
콘솔에 오타를 넣으면 멈추는 것은 no ip domain lookup, 로그가 입력을 끊는 것은 logging synchronous 로 막습니다.

## ios-mgmtport | 관리 전용 포트(Mgmt) 사용 | gigabitethernet0/0 mgmt-vrf 관리포트 oob 별도 관리망 | b_1718_int_and_hw_9300_cg:71
Catalyst 9000 의 GigabitEthernet0/0 은 Mgmt-vrf 에 들어 있어 업무망과 섞이지 않습니다.
그래서 명령마다 VRF 를 붙여야 합니다: ping vrf Mgmt-vrf <IP>, ip route vrf Mgmt-vrf 0.0.0.0 0.0.0.0 <게이트웨이>, copy tftp 는 ip tftp source-interface GigabitEthernet0/0.
업무망이 죽어도 접속할 수 있도록 별도 스위치로 연결하는 것이 좋습니다.

## ios-env | 전원, 팬, 온도 경고 | 전원공급 psu fan 온도 temperature 경고 빨간불 알람 하드웨어 | b_1718_int_and_hw_9300_cg:105
확인: show environment all, show inventory(부품 번호와 시리얼), show logging.
전원 하나가 나가도 이중이면 계속 돌지만 PoE 예산이 줄어 일부 단말이 꺼질 수 있습니다. 먼저 전원 케이블과 분전반을 보고, 그다음 모듈을 교체합니다. 모듈은 켠 채로 바꿀 수 있습니다.
온도 경고는 흡기 쪽 막힘, 팬 고장, 앞뒤 바람 방향이 섞인 배치를 확인합니다.

## ios-tac | 기술 지원에 보낼 자료 모으기 | show tech-support 케이스 tac 로그 수집 문의 | b_1718_sys_mgmt_9300_cg:357
모을 것: show tech-support, show logging, show inventory, 장애 시각과 증상, 직전에 바꾼 것, 구성도.
파일로 저장: show tech-support | redirect flash:tech.txt. 비정상 종료면 dir crashinfo: 와 dir core: 의 파일도 함께 보냅니다.
설정에 암호와 공인 IP 가 들어 있으므로 보내기 전에 가립니다. 재부팅하면 사라지는 정보가 많으니 먼저 모읍니다.

## ios-flash | 플래시 용량이 부족함 | flash 용량 부족 이미지 삭제 space install remove 플래시 공간 업그레이드 안 돼 | b_1718_sys_mgmt_9300_cg:317
확인: dir flash:, show flash: 의 남은 용량.
안 쓰는 이전 버전 정리는 install remove inactive 로 합니다. 파일을 직접 지우면 부팅에 필요한 패키지까지 지울 수 있습니다.
예전 캡처와 로그 파일은 delete flash:<파일> 로 지웁니다. 스택은 멤버마다 flash-2:, flash-3: 도 확인합니다.

## ios-factory | 장비 폐기나 반납 전 초기화 | factory-reset 초기화 폐기 write erase 설정 삭제 vlan.dat | b_1718_sys_mgmt_9300_cg:331
설정만 지우기: write erase, delete flash:vlan.dat, reload(저장하겠냐고 물으면 no).
완전히 지우기: factory-reset all. 설정, 로그, 이미지, 인증서까지 지우므로 되돌릴 수 없고 이미지를 다시 넣어야 할 수 있습니다.
스마트 라이선스는 장비를 등록 해제한 뒤 지웁니다. 지우기 전 설정을 백업합니다.

## ios-syslog-conf | 장비 로그를 서버로 보내기 | logging host trap 로그서버 syslog 설정 시간 표시 | b_1718_sys_mgmt_9300_cg:169
설정: logging host <서버>, logging trap notifications, logging source-interface <루프백>, logging buffered 100000, service timestamps log datetime msec localtime show-timezone.
서버에 안 오면: ping, UDP 514 방화벽, VRF 사용 시 logging host <서버> vrf <이름>, 심각도 단계를 봅니다. 확인: show logging.
시각이 틀리면 로그 비교가 어려우니 NTP 부터 맞춥니다.

## ios-aaa-tacacs | 장비 로그인에 TACACS+ 적용 | aaa tacacs 로그인 명령 권한 계정 관리 잠김 | b_1718_sec_9300_cg:173
설정: aaa new-model, tacacs server T1 아래 address ipv4 <IP> 와 key <키>, aaa authentication login default group tacacs+ local, aaa authorization exec default group tacacs+ local if-authenticated, aaa accounting commands 15 default start-stop group tacacs+.
잠기지 않으려면: 로컬 계정을 먼저 만들고, 지금 접속은 끊지 않은 채 다른 창에서 시험합니다. 시험 명령은 test aaa group tacacs+ <계정> <암호> legacy.
서버가 죽었을 때만 local 로 넘어갑니다. 서버가 거절하면 넘어가지 않습니다.

## ios-ssh-setup | SSH 설정 | ssh rsa 키 버전2 vty 설정 텔넷 끄기 접속 가능하게 켜기 crypto key | b_1718_sec_9300_cg:329
설정: hostname 과 ip domain name 지정, crypto key generate rsa modulus 2048, ip ssh version 2, line vty 0 15 에 transport input ssh 와 login local, access-class <ACL> in.
확인: show ip ssh, show ssh. 오래된 클라이언트가 붙지 않으면 암호화 방식이 맞지 않는 것이니 클라이언트를 올리는 쪽을 먼저 고려합니다.

## acl-objgroup | ACL 을 묶음으로 관리 | object-group acl 여러 주소 포트 묶기 정리 | b_1718_sec_9300_cg:457
주소와 포트를 묶어 이름을 붙이면 줄 수가 줄고 고치기 쉽습니다.
예: object-group network SERVERS 에 host 10.1.1.10, object-group service WEB 에 tcp eq 443, ACL 에 permit object-group WEB any object-group SERVERS.
하드웨어에서는 펼쳐져 저장되므로 묶음끼리 곱한 만큼 TCAM 을 씁니다.

## macsec | 스위치 사이 구간 암호화(MACsec) | macsec mka 암호화 링크 구간 802.1ae 도청 | b_1718_sec_9300_cg:261
두 장비 사이 이더넷 구간을 하드웨어로 암호화합니다. 건물 사이 전용회선처럼 물리적으로 지키기 어려운 곳에 씁니다.
스위치 사이는 보통 MKA 와 사전 공유 키(key chain macsec, mka pre-shared-key)를 씁니다. 양쪽의 키 이름(CKN)과 키(CAK), 암호화 방식이 같아야 합니다.
중간에 MACsec 프레임을 그대로 넘기지 못하는 장비가 있으면 안 됩니다. 확인: show macsec interface <포트>, show mka sessions.

## ipv6-basic | IPv6 주소 받는 방법 | ipv6 slaac dhcpv6 ra 라우터 광고 주소 할당 링크로컬 | b_1718_ip_9300_cg:23
SLAAC: 라우터가 알려 준 앞 64비트에 단말이 뒤를 붙입니다. DNS 는 RA 옵션이나 DHCPv6 로 받습니다. Stateful DHCPv6: 서버가 주소를 줍니다. RA 의 M 표시가 켜져 있어야 합니다.
게이트웨이는 항상 RA 로 배우고 DHCPv6 로는 주지 않습니다.
라우터에서 ipv6 unicast-routing 이 있어야 RA 를 보냅니다. fe80:: 로 시작하는 링크 로컬 주소는 같은 링크 안에서만 씁니다. 확인: show ipv6 interface, show ipv6 neighbors.

## ipv6-fhs | IPv6 가짜 라우터 막기 | ra guard first hop security 가짜 라우터 ipv6 보안 | b_1718_sec_9300_cg:507
사내에서 IPv6 를 안 써도 단말은 IPv6 가 켜져 있어, 가짜 RA 하나로 트래픽이 엉뚱한 곳으로 갈 수 있습니다.
단말 포트에 RA Guard 를 겁니다: ipv6 nd raguard policy HOST 에 device-role host, 인터페이스에 ipv6 nd raguard attach-policy HOST. 라우터 쪽 포트에는 걸지 않습니다. DHCPv6 Guard 도 같은 방식입니다.

## mst-conf | MST 설정 | mst instance region revision vlan 묶음 설정 | b_1718_lyr2_9300_cg:49
VLAN 이 많을 때 묶음(instance) 단위로 STP 를 계산합니다.
설정: spanning-tree mst configuration 아래 name <이름>, revision <번호>, instance 1 vlan 10-99, instance 2 vlan 100-199. 그다음 spanning-tree mode mst, spanning-tree mst 1 root primary.
모든 스위치의 이름, 번호, VLAN 묶음이 한 글자도 다르지 않아야 같은 구역이 됩니다. 모드를 바꿀 때 잠깐 끊기므로 작업 시간에 합니다.

## private-vlan | 같은 VLAN 안에서 서버끼리 막기 | private vlan isolated community promiscuous 격리 | b_1718_vlan_9300_cg:77
Isolated 포트는 게이트웨이하고만, Community 포트는 같은 묶음과 게이트웨이하고만 통신합니다. Promiscuous 포트(게이트웨이)는 모두와 통신합니다.
주소 대역을 나누지 않고 격리할 때 씁니다. VTP 버전 1, 2 에서는 transparent 모드가 필요합니다.
게이트웨이가 다시 돌려보내면 우회될 수 있으므로 SVI 에 ACL 을 함께 겁니다. 간단한 격리만 필요하면 switchport protected 도 됩니다.

## auto-mdix | 케이블 종류와 링크가 안 올라옴 | 링크 안올라옴 notconnect 케이블 다이렉트 크로스 mdix 포트 불 꺼짐 | b_1718_int_and_hw_9300_cg:77
확인: show interfaces status 의 상태. notconnect 는 신호 없음, disabled 는 shutdown, err-disabled 는 보호 기능이 내린 것입니다.
순서: 케이블과 패치 교체, 다른 포트로 시험, 상대 포트 전원과 shutdown, 속도와 듀플렉스, 광모듈 종류(파장, 단일/다중모드)와 양쪽 규격.
구리선 불량은 test cable-diagnostics tdr interface <포트> 후 show cable-diagnostics tdr interface <포트> 로 끊긴 거리를 볼 수 있습니다. 시험 중 잠깐 끊깁니다.

## pnp-ztp | 새 장비 자동 설정(ZTP, PnP) | ztp pnp 자동 배포 지점 설치 dhcp option 67 새 스위치 설정 받기 | b_1718_nmgmt_9300_cg:49
설정이 없는 장비가 켜지면 DHCP 로 주소를 받고, 옵션에 적힌 서버에서 설정이나 스크립트를 받아 스스로 적용합니다.
PnP 는 Catalyst Center 같은 서버가, ZTP 는 DHCP 옵션 67 에 적은 파이썬 스크립트가 처리합니다.
안 되면: 장비에 설정이 남아 있지 않은지(show startup-config), DHCP 옵션, 서버까지 경로와 인증서를 봅니다.

## route-redist | 라우팅 재분배와 루프 | redistribute 재분배 ospf eigrp bgp 루프 tag seed metric | b-ip-routing:203
다른 프로토콜의 경로를 넘겨줄 때 두 곳에서 서로 재분배하면 경로가 돌아올 수 있습니다.
방지: 넘길 때 set tag 로 표시하고, 반대 방향에서 그 tag 를 match tag 로 막습니다. 필요한 대역만 prefix-list 로 고릅니다.
주의: OSPF 로 넘길 때 subnets 를 빼면 예전 버전은 클래스 단위만 넘깁니다. EIGRP 로 넘길 때는 metric 을 지정해야 합니다.
확인: show ip route <대역> 의 출처와 태그, show ip ospf database external.

## ospf-area | OSPF Stub, NSSA 영역 고르기 | stub totally stubby nssa area 종류 경로 줄이기 지점 | b-ip-routing:2714
Stub: 외부 경로(Type 5)를 막고 기본 경로만 줍니다. Totally Stubby: 다른 영역 경로까지 막습니다(area X stub no-summary 를 ABR 에만). NSSA: Stub 이면서 그 영역 안에서 외부 경로를 넣을 수 있습니다.
영역의 모든 라우터가 같은 종류로 설정돼야 이웃이 맺어집니다. Area 0 과 virtual-link 가 지나는 영역은 Stub 으로 만들 수 없습니다.
지점처럼 출구가 하나인 곳에 쓰면 라우팅 테이블이 작아집니다.

## ospf-auth | OSPF 이웃 인증 | ospf authentication 인증 md5 sha key-chain 비밀번호 | b-ip-routing:2776
인증이 다르면 이웃이 맺어지지 않습니다.
MD5: 인터페이스에 ip ospf authentication message-digest, ip ospf message-digest-key 1 md5 <키>. 더 강한 SHA 는 key chain 에 cryptographic-algorithm hmac-sha-256 을 넣고 ip ospf authentication key-chain <이름>.
운영 중 바꿀 때는 새 키 번호를 양쪽에 추가한 뒤 옛 키를 지우면 끊기지 않습니다. 확인: show ip ospf interface <포트>, debug ip ospf adj.

## bgp-rr | BGP Route Reflector | route reflector client ibgp 풀메시 cluster 라우트 리플렉터 | b-ip-routing:1139
iBGP 는 배운 경로를 다른 iBGP 이웃에게 다시 주지 않아 모두 서로 맺어야 합니다. Route Reflector 는 대신 전달해 연결 수를 줄입니다.
설정(RR 쪽만): neighbor <IP> route-reflector-client. 두 대로 이중화합니다.
RR 은 다음 홉을 바꾸지 않으므로 다음 홉 주소에 IGP 로 갈 수 있어야 합니다. 이중 RR 사이 루프는 cluster-id 와 originator-id 로 막습니다.

## bgp-filter | BGP 로 주고받는 경로 제한 | prefix-list route-map as-path filter 경로 필터 광고 제한 soft | b-ip-routing:1117
인터넷 연결에서는 우리 대역만 내보내야 합니다. 걸러 두지 않으면 통신사 사이의 통로가 될 수 있습니다.
설정: ip prefix-list OUT permit <우리 대역>, neighbor <IP> prefix-list OUT out. 받는 쪽도 neighbor <IP> maximum-prefix <수> 로 폭주를 막습니다.
정책을 바꾼 뒤에는 세션을 끊지 않는 clear ip bgp <IP> soft in 또는 soft out 을 씁니다. clear ip bgp * 는 모든 이웃을 끊습니다.

## gre-tunnel | GRE 터널이 안 됨 | gre tunnel up down keepalive recursive routing 터널 인터페이스 안 올라와 | b-ip-routing:3273
확인: 양쪽 tunnel source 와 tunnel destination 이 거울상인지, 상대 공인 주소로 ping, GRE(프로토콜 47) 허용.
GRE 는 상대가 죽어도 up 으로 보일 수 있어 keepalive 5 3 을 넣습니다. IPsec 과 함께 쓸 때는 keepalive 대신 DPD 나 라우팅 프로토콜로 봅니다.
recursive routing 로그는 터널 목적지로 가는 경로가 터널 자신을 가리킨 것입니다. 상대 공인 주소로 가는 정적 경로를 따로 둡니다.
MTU 는 ip mtu 1476(GRE 만) 또는 1400(IPsec 포함), ip tcp adjust-mss 를 함께 맞춥니다.

## nat-config | 라우터 NAT 설정 | nat overload pat 정적 포트포워딩 static inside outside 설정 방법 | b-ip-addressing:1095
인터넷 공유(PAT): 안쪽 포트에 ip nat inside, 바깥 포트에 ip nat outside, access-list 1 permit <내부대역>, ip nat inside source list 1 interface <바깥포트> overload.
서버 공개: ip nat inside source static tcp <사설IP> 443 <공인IP> 443.
VPN 이 있으면 표준 ACL 대신 확장 ACL 이나 route-map 으로 VPN 대역을 먼저 deny 합니다.
확인: show ip nat translations, show ip nat statistics. 안쪽에서 공인 IP 로 자기 서버에 접속하는 것은 기본으로 안 됩니다.

## dhcp-server-ios | 스위치나 라우터를 DHCP 서버로 | ip dhcp pool 설정 excluded lease 충돌 conflict binding | b-ip-addressing:759
설정: ip dhcp excluded-address 192.168.10.1 192.168.10.20, ip dhcp pool V10 아래 network 192.168.10.0 255.255.255.0, default-router 192.168.10.1, dns-server <IP>, lease 1.
확인: show ip dhcp binding, show ip dhcp pool, show ip dhcp conflict. 충돌 목록에 쌓인 주소는 나눠 주지 않으므로 원인을 없앤 뒤 clear ip dhcp conflict * 로 비웁니다.
같은 대역에 DHCP 서버가 둘이면 범위를 겹치지 않게 나눕니다.

## zbf | 라우터 방화벽(ZBF) | zone based firewall 존 정책 self zone 라우터 방화벽 막힘 | b-security-vpn:1621
인터페이스를 구역(zone)에 넣고 구역 쌍(zone-pair)에 정책을 겁니다. 정책이 없는 구역 사이는 모두 막히고, 같은 구역끼리는 통신됩니다.
구역에 넣지 않은 인터페이스와 구역에 넣은 인터페이스 사이도 막힙니다. 라우터 자신에게 오가는 트래픽은 self 구역이고 기본은 허용입니다.
돌아오는 트래픽까지 자동 허용하려면 inspect, 단순 통과는 pass 를 양방향으로 넣어야 합니다. 확인: show policy-map type inspect zone-pair sessions.

## pki-cert | 라우터 인증서 문제 | pki trustpoint 인증서 만료 시각 crl enroll 장비 인증서 | b-security-vpn:1395
인증서 VPN 이 실패하면 장비 시각부터 봅니다. NTP 가 안 맞으면 유효한 인증서도 거절됩니다.
확인: show crypto pki certificates 의 유효 기간, show crypto pki trustpoints status, CRL 서버까지 통신.
CRL 확인을 잠시 끄는 revocation-check none 은 원인을 나누는 용도로만 씁니다. 자동 갱신은 trustpoint 아래 auto-enroll 80 regenerate.

## flexvpn | FlexVPN 과 GETVPN 은 언제 쓰나 | flexvpn getvpn dmvpn 비교 ikev2 vpn 종류 선택 | b-security-vpn:3147
DMVPN: 지점이 많고 지점끼리 직접 통신이 필요할 때 널리 씁니다. FlexVPN: IKEv2 를 바탕으로 지점 연결, 원격 접속, 지점 간 통신을 한 방식으로 묶습니다. 지점별 정책을 서버에서 내려 주기 쉽습니다.
GETVPN: 터널을 만들지 않고 원래 IP 헤더를 유지한 채 암호화합니다. 통신사 MPLS 처럼 이미 사설로 이어진 망에 쓰며 인터넷 구간에는 맞지 않습니다.

## mpls-l3vpn | MPLS L3VPN 이 동작하는 방식 | mpls vpn vrf rd rt pe ce p 라벨 통신사 전용회선 이 뭐야 | b-mpls:423
CE 는 고객 라우터, PE 는 통신사 경계, P 는 안쪽 라우터입니다. PE 가 고객마다 VRF 를 두고, PE 끼리 MP-BGP(VPNv4)로 경로를 주고받습니다.
RD 는 겹치는 고객 대역을 구분하는 표시이고, RT 는 어느 VRF 로 넣고 뺄지 정합니다.
통신이 안 되면: CE-PE 라우팅 → PE 의 show ip route vrf <이름> → show bgp vpnv4 unicast all summary → PE 루프백끼리 라벨 경로(show mpls forwarding-table) 순서로 봅니다.

## mpls-ldp | MPLS LDP 이웃이 안 맺어짐 | ldp neighbor label mpls ip 646 라벨 배포 |
확인: 양쪽 포트에 mpls ip, show mpls interfaces, show mpls ldp discovery, show mpls ldp neighbor.
LDP 는 UDP 646 으로 찾고 TCP 646 으로 맺습니다. 라우터 ID(보통 루프백)로 서로 라우팅이 돼야 합니다.
루프백은 /32 로 알려야 합니다. OSPF 는 루프백을 자동으로 /32 로 알리지만 요약되면 라벨 경로가 끊깁니다.
라벨만큼 프레임이 커지므로 mpls mtu 와 포트 MTU 를 넉넉히 둡니다.

## qos-shape | 회선 속도에 맞춰 QoS 거는 법 | shaping 계층 hierarchical llq 회선 속도 음성 우선 parent child 맞춰서 셰이핑 | b-quality-of-service:303
회선이 100M 인데 포트가 1G 면 라우터는 막힌 줄 몰라 QoS 가 동작하지 않습니다. 상위 정책에서 shape average 100000000 으로 속도를 맞추고 그 안에 하위 정책을 넣습니다(service-policy <하위>).
하위 정책: 음성은 priority percent 20, 업무는 bandwidth remaining percent 50, 나머지는 fair-queue.
shape 값은 계약 속도보다 조금 낮게(약 95%) 둡니다. 확인: show policy-map interface <포트> 의 drops.

## qos-nbar | 앱별로 트래픽 구분하기(NBAR) | nbar 애플리케이션 식별 유튜브 앱 분류 match protocol | b-quality-of-service:753
포트 번호 대신 내용과 특징으로 앱을 알아봅니다.
보기: 인터페이스에 ip nbar protocol-discovery, show ip nbar protocol-discovery top-n 10.
쓰기: class-map 에 match protocol <앱>. 암호화된 트래픽은 정확도가 떨어지고 CPU 를 더 씁니다. 프로토콜 팩을 주기적으로 올립니다.

## igmp-snoop | 멀티캐스트가 안 보이거나 모든 포트로 퍼짐 | igmp snooping querier 멀티캐스트 cctv iptv 끊김 플러딩 영상 끊겨 | cisco-nexus-9000-series-nx-os-multicast-routing-configuration-guide-106x:191
스위치는 IGMP 로 받겠다고 한 포트에만 멀티캐스트를 보냅니다. 묻는 역할(querier)이 없으면 몇 분 뒤 목록이 사라져 끊깁니다.
같은 VLAN 에 라우팅(PIM)이 없으면 스위치에 querier 를 켭니다. IOS: ip igmp snooping querier. NX-OS: VLAN 설정에서 ip igmp snooping querier <IP>.
확인: show ip igmp snooping groups, show ip igmp snooping querier.

## pim-basic | 다른 대역으로 멀티캐스트 보내기(PIM) | pim sparse rp rendezvous point 멀티캐스트 라우팅 rpf | cisco-nexus-9000-series-nx-os-multicast-routing-configuration-guide-106x:71
PIM Sparse 는 만남의 지점(RP)을 두고 보내는 쪽과 받는 쪽을 이어 줍니다. 모든 라우터가 같은 RP 를 알아야 합니다.
확인 순서: 받는 쪽 show ip igmp groups → show ip pim neighbor → show ip pim rp → show ip mroute <그룹>.
RPF 실패는 출발지로 가는 유니캐스트 경로와 멀티캐스트가 들어온 포트가 다를 때 생깁니다. TTL 이 1 인 스트림은 라우터를 넘지 못합니다.

## nxos-port | Nexus 포트가 안 올라옴 | sfp not supported link not connected xcvr 광모듈 breakout 포트 상태 | cisco-nexus-9000-series-nx-os-troubleshooting-guide-106x:53
확인: show interface <포트> 의 이유. SFP not inserted, SFP validation failed(지원하지 않는 모듈), Link not connected, Administratively down, xcvrAbsent.
show interface <포트> transceiver details 로 수신 세기, 양쪽 속도와 FEC 설정(100G 는 FEC 불일치가 흔함)을 봅니다.
40G/100G 를 나눠 쓰려면 interface breakout module 1 port <번호> map 10g-4x 가 필요하고, 그때 원래 포트 설정은 사라집니다.

## nxos-stp-type | Nexus 의 포트 종류(edge, network) | spanning-tree port type edge network bridge assurance BA_Inc 차단 | cisco-nexus-9000-series-nx-os-layer-2-switching-configuration-guide-106x:192
서버 포트는 spanning-tree port type edge(트렁크면 edge trunk), 스위치 사이 포트는 network 를 씁니다.
network 로 두면 Bridge Assurance 가 양쪽에서 BPDU 를 계속 받는지 확인하고, 못 받으면 막습니다(BA_Inc). 상대도 network 여야 하므로 IOS 장비나 BPDU 를 안 보내는 장비와 연결한 포트에는 쓰지 않습니다.
vPC Peer-Link 는 자동으로 network 입니다.

## nxos-hsrp-vpc | vPC 에서 HSRP 는 양쪽이 모두 전달 | hsrp vpc active standby 둘다 전달 nexus 게이트웨이 | cisco-nexus-9000-series-nx-os-unicast-routing-configuration-guide:643
vPC 로 묶인 Nexus 에서는 HSRP 상태가 Active/Standby 로 보여도 두 대 모두 가상 MAC 으로 온 트래픽을 직접 라우팅합니다. 그래서 VLAN 마다 액티브를 나눌 필요가 없습니다.
HSRP 시간을 짧게 줄이지 말고 기본값을 쓰는 것이 안정적입니다. 확인: show hsrp brief.

## nxos-pw | Nexus 비밀번호 분실 복구 | nexus 비밀번호 잊음 loader cmdline recoverymode |
콘솔이 필요하고 재부팅됩니다. network-admin 권한의 다른 계정이 있으면 그 계정으로 username admin password <새암호> 를 넣는 것이 먼저입니다.
없으면: 부팅 중 Ctrl+C 로 loader> 에 들어가 cmdline recoverymode=1, boot nxos <이미지>, switch(boot)# 에서 configure terminal, admin-password <새암호>, exit, load-nxos.
로그인 후 copy running-config startup-config 로 저장합니다.

## nxos-license | Nexus 라이선스 확인 | nexus license smart 라이선스 만료 등록 기능 | cisco-nexus-9000-series-nx-os-troubleshooting-guide-106x:49
확인: show license usage, show license status.
10.2 이후는 Smart Licensing Using Policy 방식이라 기능이 바로 막히지는 않지만 사용량을 정해진 기간 안에 보고해야 합니다. 인터넷이 안 되면 파일로 주고받거나 사내 중계 서버(CSLU, SSM On-Prem)를 씁니다.
VPN 과 EVPN 같은 기능은 상위 등급(Advantage)이 필요할 수 있습니다.

## nxos-memory | Nexus 메모리 부족과 프로세스 비정상 종료 | memory threshold core 프로세스 죽음 메모리 알람 nxos 넥서스 부족 경고 | cisco-nexus-9000-series-nx-os-troubleshooting-guide-106x:99
확인: show system resources, show processes memory, show cores, show process log.
로그에 Memory Status Alert(minor, severe, critical)가 나오면 많이 쓰는 프로세스를 봅니다. 경로 수나 MAC 수가 늘었는지, 특정 프로세스가 계속 커지는지(누수) 시간을 두고 비교합니다.
core 파일이 있으면 copy core: 로 옮겨 기술 지원에 보냅니다. 알려진 버그인지 버전으로 확인합니다.

## link-track | 업링크가 죽으면 서버 포트도 내리기 | link state tracking 업링크 감시 서버 이중화 nic teaming 블랙홀 | cisco-nexus-9000-series-nx-os-layer-2-switching-configuration-guide-106x:223
스위치 업링크만 끊기면 서버는 링크가 살아 있어 다른 카드로 넘어가지 않고 통신이 끊깁니다. 업링크와 서버 포트를 묶어 함께 내리면 서버가 바로 넘어갑니다.
IOS: 전역 link state track 1, 업링크에 link state group 1 upstream, 서버 포트에 link state group 1 downstream. NX-OS 도 link-state-tracking 기능을 지원하는 버전이 있습니다.
vPC 나 스택으로 서버를 LACP 로 묶으면 이 기능이 필요 없는 경우가 많습니다.

## sdwan-template | SD-WAN 설정 배포가 실패함 | 템플릿 template configuration group 배포 실패 롤백 vmanage | systems-interfaces-guide-17-x:185
Manager 에서 템플릿이나 구성 그룹으로 설정을 내리면 장비에서 직접 바꿀 수 없습니다(vManage 모드).
실패하면 작업 화면의 로그에서 이유를 봅니다. 흔한 원인: 변수 값 누락, 장비 버전에서 지원하지 않는 기능, 인터페이스 이름 오류.
적용 후 Manager 와 연결이 끊기면 몇 분 뒤 이전 설정으로 자동으로 되돌아갑니다. 한 지점에 먼저 적용해 보고 넓힙니다.

## aci-backup | ACI 설정 백업과 되돌리기 | aci 백업 snapshot rollback export 설정 저장 apic | cisco-apic-basic-configuration-guide-61x:78
Admin → Config Rollbacks 에서 작업 전 스냅샷을 만들고, 문제가 생기면 두 시점을 비교한 뒤 되돌립니다.
외부 보관은 Admin → Import/Export 의 Export Policy 로 SFTP 서버에 정기 저장합니다. 비밀번호까지 담으려면 암호화 키(AES Encryption)를 켜야 합니다. 켜지 않으면 복구할 때 비밀번호를 다시 넣어야 합니다.

## aci-loop | ACI 에서 루프 잡기 | aci mcp 루프 endpoint move ep loop 보호 잘못된 연결 | cisco-apic-basic-configuration-guide-61x:251
ACI 는 STP 를 직접 돌리지 않고 BPDU 를 넘겨 줍니다. 외부 스위치 쪽에서 루프가 생기면 MAC 과 IP 가 계속 옮겨 다니는 것으로 보입니다.
보호: MCP(잘못된 배선 탐지)를 전역에서 켜고 EPG 별 VLAN 전송을 켭니다. EP Loop Protection 과 Rogue EP Control 도 함께 씁니다.
확인: Faults, 그리고 Operations → EP Tracker 에서 주소가 옮겨 다닌 포트를 봅니다.
