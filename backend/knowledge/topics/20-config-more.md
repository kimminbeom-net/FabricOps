## c-gre | 설정 예시: GRE 터널과 IPsec 보호 | gre tunnel 터널 설정 ipsec 보호 tunnel protection 본사 지점 라우터 예시 |
본사(203.0.113.1)와 지점(198.51.100.2)을 GRE 로 잇고 암호화까지 겁니다.
crypto ikev2 keyring KR
 peer BR1
  address 198.51.100.2
  pre-shared-key <공유키>
crypto ikev2 profile IKEV2-PROF
 match identity remote address 198.51.100.2 255.255.255.255
 authentication remote pre-share
 authentication local pre-share
 keyring local KR
crypto ipsec transform-set TS esp-gcm 256
 mode transport
crypto ipsec profile IPSEC-PROF
 set transform-set TS
 set ikev2-profile IKEV2-PROF
interface Tunnel1
 ip address 10.255.1.1 255.255.255.252
 ip mtu 1400
 ip tcp adjust-mss 1360
 tunnel source Gi0/0/0
 tunnel destination 198.51.100.2
 tunnel protection ipsec profile IPSEC-PROF
router ospf 1
 network 10.255.1.0 0.0.0.3 area 0
지점은 주소만 반대로 넣습니다. show crypto ikev2 sa 가 READY, show ip ospf neighbor 가 FULL 이면 끝입니다. 터널 목적지로 가는 경로는 OSPF 가 아니라 기본 경로로 나가야 합니다.

## c-dmvpn | 설정 예시: DMVPN 허브와 스포크(Phase 3) | dmvpn 설정 허브 스포크 nhrp mgre phase 3 지점 여러 곳 예시 | b-ip-routing:3497
허브
interface Tunnel0
 ip address 10.255.0.1 255.255.255.0
 no ip redirects
 ip mtu 1400
 ip tcp adjust-mss 1360
 ip nhrp network-id 1
 ip nhrp map multicast dynamic
 ip nhrp redirect
 tunnel source Gi0/0/0
 tunnel mode gre multipoint
 tunnel protection ipsec profile IPSEC-PROF
스포크
interface Tunnel0
 ip address 10.255.0.11 255.255.255.0
 no ip redirects
 ip mtu 1400
 ip tcp adjust-mss 1360
 ip nhrp network-id 1
 ip nhrp nhs 10.255.0.1 nbma 203.0.113.1 multicast
 ip nhrp shortcut
 tunnel source Gi0/0/0
 tunnel mode gre multipoint
 tunnel protection ipsec profile IPSEC-PROF
라우팅은 EIGRP(허브에서 요약)나 BGP 가 지점이 많을 때 다루기 쉽습니다. 확인은 show dmvpn 에서 스포크가 UP, show ip nhrp 입니다. redirect 는 허브, shortcut 은 스포크에 넣어야 지점끼리 직접 통신합니다.

## c-pbr | 설정 예시: 정책 기반 라우팅(PBR) | pbr 정책 라우팅 설정 특정 pc 대역 다른 회선 route-map set ip next-hop 예시 특정 부서만 다른 회선으로 보내기 |
영업팀 대역(10.10.20.0/24)만 두 번째 회선으로 보냅니다.
ip access-list extended SALES-NET
 deny ip 10.10.20.0 0.0.0.255 10.0.0.0 0.255.255.255
 permit ip 10.10.20.0 0.0.0.255 any
ip sla 2
 icmp-echo 198.51.100.1
 frequency 5
ip sla schedule 2 life forever start-time now
track 2 ip sla 2 reachability
route-map PBR-SALES permit 10
 match ip address SALES-NET
 set ip next-hop verify-availability 198.51.100.1 10 track 2
interface Vlan20
 ip policy route-map PBR-SALES
첫 줄 deny 는 사내끼리의 통신을 PBR 에서 빼는 것입니다. 빼먹으면 내부 서버 접속까지 두 번째 회선으로 나갑니다. track 을 걸면 그 회선이 죽었을 때 일반 라우팅으로 돌아갑니다.
확인
show route-map PBR-SALES :: 걸린 패킷 수
show ip policy :: 적용된 인터페이스
Catalyst 스위치는 장비와 SDM 템플릿에 따라 지원하는 set 명령이 다릅니다.

## c-redist | 설정 예시: OSPF 와 EIGRP, BGP 재분배 | 재분배 redistribute 설정 ospf eigrp bgp static route-map tag metric subnets 예시 |
루프를 막으려고 태그를 붙입니다.
router ospf 1
 redistribute eigrp 100 subnets route-map EIGRP-TO-OSPF
router eigrp 100
 redistribute ospf 1 metric 100000 100 255 1 1500 route-map OSPF-TO-EIGRP
route-map EIGRP-TO-OSPF deny 10
 match tag 110
route-map EIGRP-TO-OSPF permit 20
 set tag 90
route-map OSPF-TO-EIGRP deny 10
 match tag 90
route-map OSPF-TO-EIGRP permit 20
 set tag 110
정적 경로와 직접 연결 대역
router ospf 1
 redistribute static subnets route-map STATIC-OK
 redistribute connected subnets
 default-information originate :: 기본 경로는 재분배가 아니라 이 명령으로
빠뜨리기 쉬운 것
- OSPF 로 넣을 때 subnets 가 없으면 옛 IOS 에서는 서브넷이 빠집니다.
- EIGRP 로 넣을 때 metric 이 없으면 경로가 들어가지 않습니다.
- BGP 를 OSPF 로 넣을 때 iBGP 경로는 bgp redistribute-internal 이 있어야 합니다. 인터넷 전체 경로를 OSPF 로 넣으면 장비가 버티지 못하므로 꼭 거릅니다.

## c-ibgp | 설정 예시: iBGP 와 Route Reflector | ibgp route reflector rr 설정 update-source loopback next-hop-self route-reflector-client 예시 |
AS 65010 안에서 RR 두 대(10.255.0.1, .2)와 클라이언트를 맺습니다.
RR 쪽
router bgp 65010
 bgp router-id 10.255.0.1
 bgp log-neighbor-changes
 neighbor RRC peer-group
 neighbor RRC remote-as 65010
 neighbor RRC update-source Loopback0
 neighbor 10.255.0.11 peer-group RRC
 neighbor 10.255.0.12 peer-group RRC
 address-family ipv4
  neighbor RRC route-reflector-client
  neighbor 10.255.0.11 activate
  neighbor 10.255.0.12 activate
클라이언트(외부 회선이 있는 라우터)
router bgp 65010
 neighbor 10.255.0.1 remote-as 65010
 neighbor 10.255.0.1 update-source Loopback0
 address-family ipv4
  neighbor 10.255.0.1 next-hop-self
loopback 사이의 경로는 OSPF 같은 IGP 가 만들어 줍니다. iBGP 로 받은 경로는 다른 iBGP 이웃에게 넘기지 않으므로 RR 이나 전체 연결이 필요합니다. next-hop-self 가 없으면 안쪽 라우터가 통신사 주소로 가는 길을 몰라 경로가 있어도 쓰이지 않습니다.

## c-bgp2 | 설정 예시: BGP 로 통신사 두 곳 이중화 | bgp 이중 회선 통신사 두 개 local-preference as-path prepend 주 회선 예비 회선 설정 multihoming 예시 |
KT 를 주 회선, LGU+ 를 예비로 씁니다.
ip prefix-list OUR seq 5 permit 203.0.113.0/24
ip prefix-list DEF seq 5 permit 0.0.0.0/0
route-map ISP1-IN permit 10
 match ip address prefix-list DEF
 set local-preference 200
route-map ISP2-IN permit 10
 match ip address prefix-list DEF
 set local-preference 100
route-map ISP1-OUT permit 10
 match ip address prefix-list OUR
route-map ISP2-OUT permit 10
 match ip address prefix-list OUR
 set as-path prepend 65010 65010 65010
router bgp 65010
 neighbor 198.51.100.1 remote-as 64500
 neighbor 192.0.2.1 remote-as 64501
 address-family ipv4
  network 203.0.113.0 mask 255.255.255.0
  neighbor 198.51.100.1 route-map ISP1-IN in
  neighbor 198.51.100.1 route-map ISP1-OUT out
  neighbor 192.0.2.1 route-map ISP2-IN in
  neighbor 192.0.2.1 route-map ISP2-OUT out
ip route 203.0.113.0 255.255.255.0 Null0
나가는 길은 local-preference(큰 쪽), 들어오는 길은 prepend(짧은 쪽)로 정합니다. OUT 필터가 없으면 한 통신사 경로를 다른 통신사로 넘겨 우리가 중간 통로가 됩니다. AS 번호는 받은 공인 번호를 씁니다.

## c-ospfarea | 설정 예시: OSPF 여러 영역, Stub, 요약, 인증 | ospf 다중 영역 area stub nssa 요약 range 인증 sha md5 설정 abr 예시 | b-ip-routing:2779
영역 경계 라우터(ABR)
router ospf 1
 router-id 10.255.0.1
 auto-cost reference-bandwidth 100000
 area 10 stub no-summary
 area 10 range 10.10.0.0 255.255.0.0
 area 20 nssa default-information-originate
interface Te1/1/1
 ip ospf 1 area 0
interface Te1/1/2
 ip ospf 1 area 10
영역 10 안쪽 라우터
router ospf 1
 area 10 stub
인증(SHA)
key chain OSPF-KEY
 key 1
  key-string <키>
  cryptographic-algorithm hmac-sha-256
interface Te1/1/1
 ip ospf authentication key-chain OSPF-KEY
확인
show ip ospf :: 영역마다 종류와 라우터 수
show ip route ospf :: 영역 10 안쪽은 O*IA 기본 경로만 보이면 정상
stub 여부는 그 영역의 모든 라우터가 같아야 이웃이 맺어집니다. 요약은 ABR 에서만 됩니다. 인증은 양쪽을 연달아 바꿔야 하므로 dead 시간(보통 40초) 안에 끝냅니다.

## c-v6 | 설정 예시: IPv6 와 OSPFv3, BGP | ipv6 설정 ospfv3 bgp ipv6 듀얼스택 예시 slaac dhcpv6 네트워크 |
ipv6 unicast-routing
interface Vlan10
 ip address 10.10.10.1 255.255.255.0
 ipv6 address 2001:db8:10::1/64
 ospfv3 1 ipv6 area 0
interface Te1/1/1
 ipv6 address 2001:db8:ff::1/127
 ospfv3 network point-to-point
 ospfv3 1 ipv6 area 0
router ospfv3 1
 router-id 10.255.0.1
 address-family ipv6 unicast
  passive-interface Vlan10
DHCPv6 로 DNS 만 알려 주기
ipv6 dhcp pool V6-DNS
 dns-server 2001:db8::53
interface Vlan10
 ipv6 nd other-config-flag
 ipv6 dhcp server V6-DNS
BGP:
router bgp 65010
 neighbor 2001:db8:100::1 remote-as 64500
 address-family ipv6
  neighbor 2001:db8:100::1 activate
  network 2001:db8:10::/48
확인
show ipv6 interface brief
show ospfv3 neighbor
show bgp ipv6 unicast summary
IPv4 ACL 은 IPv6 를 막지 않습니다. IPv6 를 켜면 ipv6 access-list 를 따로 만들어 ipv6 traffic-filter 로 겁니다.

## c-l3vpn | 설정 예시: MPLS L3VPN PE 라우터 | mpls l3vpn vpnv4 pe ce 설정 vrf rd route-target mp-bgp ldp 예시 | b-mpls:547
vrf definition CUST-A
 rd 65010:10
 address-family ipv4
  route-target export 65010:10
  route-target import 65010:10
interface Loopback0
 ip address 10.255.0.1 255.255.255.255
 ip ospf 1 area 0
interface Gi0/0/1
 description TO-P
 ip address 10.1.1.1 255.255.255.252
 ip ospf 1 area 0
 mpls ip
interface Gi0/0/2
 description TO-CE
 vrf forwarding CUST-A
 ip address 172.16.1.1 255.255.255.252
router bgp 65010
 neighbor 10.255.0.2 remote-as 65010
 neighbor 10.255.0.2 update-source Loopback0
 address-family vpnv4
  neighbor 10.255.0.2 activate
  neighbor 10.255.0.2 send-community extended
 address-family ipv4 vrf CUST-A
  neighbor 172.16.1.2 remote-as 65101
  neighbor 172.16.1.2 activate
  neighbor 172.16.1.2 as-override
loopback 은 /32 로 해야 라벨이 이어집니다. 지점들이 같은 AS 번호를 쓰면 as-override 가 필요합니다. show bgp vpnv4 unicast all summary, show ip route vrf CUST-A 순서로 확인합니다.

## c-mcast | 설정 예시: 멀티캐스트(PIM Sparse, RP 이중화) | 멀티캐스트 multicast 설정 pim sparse rp anycast igmp ssm iptv cctv 예시 |
ip multicast-routing
interface Loopback1
 description ANYCAST-RP
 ip address 10.255.255.10 255.255.255.255
 ip pim sparse-mode
interface Vlan10
 ip pim sparse-mode
interface Te1/1/1
 ip pim sparse-mode
ip pim rp-address 10.255.255.10
RP 두 대가 같은 주소를 쓰려면(Anycast RP) MSDP 로 서로 알려 줍니다.
ip msdp peer 10.255.0.2 connect-source Loopback0
ip msdp originator-id Loopback0
받는 쪽이 보내는 서버를 정해서 요청하면(SSM) RP 가 필요 없습니다.
ip pim ssm default
interface Vlan10
 ip igmp version 3
확인
show ip pim neighbor
show ip igmp groups
show ip mroute 239.1.1.1
시험
interface Loopback9
 ip igmp join-group 239.1.1.1 :: 받는 쪽 흉내
ping 239.1.1.1 source Vlan10 :: 보내는 쪽
라우터가 지나는 모든 인터페이스에 pim 을 켭니다. IP 카메라처럼 TTL 이 1 인 영상은 라우터를 넘지 못합니다.

## c-tacacs | 설정 예시: TACACS+ 로그인과 명령 기록 | tacacs aaa 설정 ise 장비 로그인 명령 기록 권한 로컬 백업 예시 |
username localadmin privilege 15 algorithm-type scrypt secret <비밀번호>
aaa new-model
tacacs server ISE1
 address ipv4 10.0.0.21
 key <공유키>
 timeout 3
tacacs server ISE2
 address ipv4 10.0.0.22
 key <공유키>
 timeout 3
aaa group server tacacs+ TAC
 server name ISE1
 server name ISE2
ip tacacs source-interface Loopback0
aaa authentication login default group TAC local
aaa authentication login CONSOLE local
aaa authentication enable default group TAC enable
aaa authorization exec default group TAC local if-authenticated
aaa authorization commands 15 default group TAC local if-authenticated
aaa accounting exec default start-stop group TAC
aaa accounting commands 15 default start-stop group TAC
line con 0
 login authentication CONSOLE
작업 순서: 로컬 계정을 먼저 만들고, 창 하나는 그대로 둔 채 다른 창에서 로그인해 봅니다. 확인되기 전에는 저장하지 않습니다. 콘솔은 로컬로 두면 서버나 네트워크가 죽어도 들어갈 수 있습니다. 서버에는 source-interface 의 주소를 장비로 등록합니다.

## c-snmp3 | 설정 예시: SNMPv3, 로그 서버, NTP 한 번에 | snmpv3 syslog ntp 감시 서버 연동 설정 모니터링 예시 트랩 zabbix |
감시 서버 10.0.0.9, 시각 서버 10.0.0.5 를 붙입니다.
ip access-list standard MON-ACL
 permit 10.0.0.9
snmp-server view ALL iso included
snmp-server group MON v3 priv read ALL access MON-ACL
snmp-server user monuser MON v3 auth sha <인증키> priv aes 128 <암호키>
snmp-server location SEOUL-3F-IDF
snmp-server host 10.0.0.9 version 3 priv monuser
snmp-server enable traps snmp linkdown linkup coldstart
snmp-server enable traps envmon
snmp ifmib ifindex persist
clock timezone KST 9 0
service timestamps log datetime msec localtime show-timezone
ntp server 10.0.0.5
ntp source Loopback0
logging host 10.0.0.9
logging trap notifications
logging source-interface Loopback0
시험 (감시 서버에서)
snmpwalk -v3 -l authPriv -u monuser -a SHA -A <인증키> -x AES -X <암호키> 10.0.0.1 sysName
인증키와 암호키는 8자 이상이어야 합니다. ifindex persist 가 없으면 재시작 뒤 포트 번호가 바뀌어 그래프가 엉킵니다.

## c-zbf | 설정 예시: 라우터 방화벽(ZBF) | zbf zone based firewall 라우터 방화벽 설정 class-map inspect zone-pair 예시 | b-security-vpn:1662
안에서 밖으로는 허용하고 응답만 들어오게 합니다.
class-map type inspect match-any OUT-TRAFFIC
 match protocol tcp
 match protocol udp
 match protocol icmp
policy-map type inspect IN-TO-OUT
 class type inspect OUT-TRAFFIC
  inspect
 class class-default
  drop log
zone security INSIDE
zone security OUTSIDE
zone-pair security ZP-IN-OUT source INSIDE destination OUTSIDE
 service-policy type inspect IN-TO-OUT
interface Gi0/0/1
 zone-member security INSIDE
interface Gi0/0/0
 zone-member security OUTSIDE
확인
show policy-map type inspect zone-pair sessions
show zone security
주의: zone 에 넣은 인터페이스와 넣지 않은 인터페이스 사이는 모두 막힙니다. zone-pair 가 없는 방향도 막힙니다. 라우터 자신으로 가는 통신(SSH, VPN)은 self 존이고, self 존의 zone-pair 를 만들지 않으면 기본 허용입니다.

## c-l2sec | 설정 예시: 액세스 스위치 보안 묶음 | 액세스 스위치 보안 설정 dhcp snooping dai port-security bpduguard storm-control 사용자 포트 예시 템플릿 |
ip dhcp snooping
ip dhcp snooping vlan 10,20
no ip dhcp snooping information option
ip arp inspection vlan 10,20
errdisable recovery cause bpduguard
errdisable recovery cause psecure-violation
errdisable recovery interval 300
interface range Gi1/0/1 - 44
 switchport mode access
 switchport access vlan 10
 switchport voice vlan 20
 switchport nonegotiate
 switchport port-security
 switchport port-security maximum 3
 switchport port-security violation restrict
 switchport port-security aging time 10
 switchport port-security aging type inactivity
 storm-control broadcast level 5
 spanning-tree portfast
 spanning-tree bpduguard enable
 ip verify source
interface range Gi1/0/45 - 48
 switchport access vlan 999
 shutdown
interface Te1/1/1
 ip dhcp snooping trust
 ip arp inspection trust
순서가 중요합니다. 먼저 업링크를 trust 로 하고 DHCP Snooping 을 켠 뒤, 표(show ip dhcp snooping binding)가 다 찬 다음에 DAI 와 ip verify source 를 켭니다. 고정 IP 장비가 있는 포트는 미리 등록하거나 뺍니다.

## c-mst | 설정 예시: MST(타사 스위치와 함께) | mst mstp 802.1s 설정 instance revision 타사 스위치 예시 spanning-tree | b_1718_9300_cr:1055
모든 스위치에 똑같이 넣습니다.
spanning-tree mode mst
spanning-tree mst configuration
 name CORP
 revision 1
 instance 1 vlan 1-2000
 instance 2 vlan 2001-4094
코어 1
spanning-tree mst 0-1 priority 4096
spanning-tree mst 2 priority 8192
코어 2
spanning-tree mst 0-1 priority 8192
spanning-tree mst 2 priority 4096
확인
show spanning-tree mst configuration digest :: 값이 모든 장비에서 같아야 같은 구역
show spanning-tree mst 1
주의
- 이름, revision, VLAN 배치가 한 글자라도 다르면 다른 구역으로 보고 instance 0 으로만 통신합니다.
- 트렁크 허용 VLAN 은 VLAN 하나씩이 아니라 instance 단위로 맞춥니다. 같은 instance 안의 VLAN 이 다른 트렁크로 나뉘어 있으면 일부 VLAN 만 막힙니다.
- 나중에 VLAN 배치를 바꾸면 전체가 다시 계산되므로 처음부터 1~4094 를 다 배정해 둡니다.

## c-l3ch | 설정 예시: L3 EtherChannel 과 라우티드 포트 | l3 etherchannel 라우티드 포트 no switchport 포트채널 ip 코어 연결 설정 예시 |
코어 두 대를 L3 포트 두 개로 묶어 잇습니다.
interface Port-channel10
 no switchport
 ip address 10.1.1.1 255.255.255.252
 ip ospf network point-to-point
 ip ospf 1 area 0
interface range Te1/1/1 - 2
 no switchport
 channel-group 10 mode active
 no shutdown
확인
show etherchannel 10 summary :: (RU) 와 (P)
show ip interface brief | include Port-channel10
show ip ospf neighbor
주의
- 멤버 포트를 먼저 no switchport 로 바꾼 다음 channel-group 을 넣습니다. L2 포트로 묶으면 (SU) 로 만들어져 IP 를 넣을 수 없습니다.
- 회선 하나가 끊겨도 IP 와 이웃은 유지되지만 대역폭이 절반이 됩니다. OSPF 비용이 따라 바뀌어 경로가 옮겨 갈 수 있습니다.
- 스위치 사이를 L3 로 이으면 그 구간은 STP 가 필요 없습니다.

## c-svl | 설정 예시: StackWise Virtual | stackwise virtual svl 설정 9500 9400 9600 코어 두 대 dual-active-detection 예시 |
두 장비의 모델, OS 버전, 라이선스가 같아야 합니다.
1번 장비
switch 1 renumber 1
switch 1 priority 15
stackwise-virtual
 domain 10
interface range TwentyFiveGigE1/0/47 - 48
 stackwise-virtual link 1
interface TwentyFiveGigE1/0/46
 stackwise-virtual dual-active-detection
write memory
2번 장비
switch 1 renumber 2
 나머지는 같게 넣고 저장
reload :: 두 대를 함께 재시작
확인
show stackwise-virtual link :: 상태 U, 프로토콜 R 이 정상
show stackwise-virtual dual-active-detection
show switch :: Active, Standby
show redundancy | include state :: STANDBY HOT
묶인 뒤에는 2번 장비 포트가 2/0/x 로 바뀝니다. 아래 스위치는 두 장비에 하나씩 꽂아 EtherChannel 로 묶습니다. SVL 은 두 줄 이상으로 하고, DAD 링크는 SVL 과 다른 케이블로 뺍니다. 포트 이름과 지원 포트는 모델마다 다릅니다.

## c-vxlan | 설정 예시: Nexus VXLAN EVPN 리프 | vxlan evpn 설정 리프 leaf nexus l2vni l3vni anycast gateway nve bgp 예시 | cisco-nexus-9000-series-nx-os-vxlan-configuration-guide-release-106x:302
feature ospf
feature bgp
feature interface-vlan
feature vn-segment-vlan-based
feature nv overlay
nv overlay evpn
fabric forwarding anycast-gateway-mac 0000.2222.3333
vlan 10
  vn-segment 10010
vlan 999
  vn-segment 50001
vrf context TENANT-A
  vni 50001
  rd auto
  address-family ipv4 unicast
    route-target both auto
    route-target both auto evpn
interface Vlan10
  no shutdown
  vrf member TENANT-A
  ip address 10.10.10.1/24
  fabric forwarding mode anycast-gateway
interface Vlan999
  no shutdown
  vrf member TENANT-A
  ip forward
interface nve1
  no shutdown
  host-reachability protocol bgp
  source-interface loopback1
  member vni 10010
    mcast-group 239.1.1.10
  member vni 50001 associate-vrf
router bgp 65000
  neighbor 10.255.0.101
    remote-as 65000
    update-source loopback0
    address-family l2vpn evpn
      send-community extended
evpn
  vni 10010 l2
    rd auto
    route-target import auto
    route-target export auto
언더레이 MTU 는 9216 으로 맞춥니다. 멀티캐스트를 쓰지 않으면 mcast-group 대신 ingress-replication protocol bgp 를 씁니다.

## c-wlc | 설정 예시: Catalyst 9800 SSID 만들기 | 9800 wlc ssid 무선 설정 wlan policy tag dot1x psk 예시 cli ap 태그 |
RADIUS 와 802.1X SSID
radius server ISE1
 address ipv4 10.0.0.21 auth-port 1812 acct-port 1813
 key <공유키>
aaa group server radius ISE
 server name ISE1
aaa authentication dot1x DOT1X-LIST group ISE
wlan CORP 1 CORP-WIFI
 security dot1x authentication-list DOT1X-LIST
 no shutdown
비밀번호 방식 SSID
wlan GUEST 2 GUEST-WIFI
 no security wpa akm dot1x
 security wpa akm psk
 security wpa psk set-key ascii 0 <비밀번호>
 no shutdown
정책과 태그
wireless profile policy CORP-POL
 vlan 30
 no shutdown
wireless tag policy OFFICE-TAG
 wlan CORP policy CORP-POL
ap aabb.ccdd.eeff
 policy-tag OFFICE-TAG
확인
show wlan summary
show ap tag summary :: Misconfigured 가 No 인지
show wireless client summary
AP 에 태그를 바꾸면 AP 가 컨트롤러에 다시 붙느라 잠깐 끊깁니다. 정책 프로필을 고칠 때는 shutdown 하고 바꾼 다음 no shutdown 합니다.

## c-dhcp | 설정 예시: DHCP 서버와 릴레이, 고정 할당 | dhcp 설정 서버 풀 릴레이 helper-address 예약 고정 할당 option 43 150 예시 |
ip dhcp excluded-address 10.10.20.1 10.10.20.20
ip dhcp pool SALES
 network 10.10.20.0 255.255.255.0
 default-router 10.10.20.1
 dns-server 10.0.0.53 10.0.0.54
 domain-name corp.local
 lease 0 12
MAC 으로 고정 할당
ip dhcp pool PRINTER-3F
 host 10.10.20.200 255.255.255.0
 hardware-address 0050.56aa.0021
 default-router 10.10.20.1
전화기와 AP 용 옵션
ip dhcp pool VOICE
 network 10.10.40.0 255.255.255.0
 default-router 10.10.40.1
 option 150 ip 10.0.0.31 :: 전화기가 설정을 받아 올 서버
ip dhcp pool AP
 network 10.10.50.0 255.255.255.0
 default-router 10.10.50.1
 option 43 hex f104.0a00.0029 :: 컨트롤러 10.0.0.41 (f1 04 뒤에 IP 를 16진수로)
서버가 다른 대역에 있을 때
interface Vlan20
 ip helper-address 10.0.0.67
단말이 Windows 라서 고정 할당이 안 되면 hardware-address 대신 client-identifier 0100.5056.aa00.21 (01 + MAC)을 씁니다.

## c-routerbr | 설정 예시: 지점 라우터 한 대로 전부 | 지점 라우터 설정 전체 router on a stick 서브인터페이스 dot1q nat dhcp ospf 예시 소규모 라우터 온 어 스틱 지점 라우터 전체 설정 |
스위치 한 대와 트렁크로 이어 VLAN 두 개를 라우팅합니다.
interface Gi0/0/0
 description INTERNET
 ip address dhcp
 ip nat outside
interface Gi0/0/1
 description TO-SW
 no shutdown
interface Gi0/0/1.10
 encapsulation dot1Q 10
 ip address 10.21.10.1 255.255.255.0
 ip nat inside
interface Gi0/0/1.20
 encapsulation dot1Q 20
 ip address 10.21.20.1 255.255.255.0
 ip nat inside
ip dhcp pool V10
 network 10.21.10.0 255.255.255.0
 default-router 10.21.10.1
 dns-server 10.0.0.53
ip access-list extended NAT-OUT
 deny ip 10.21.0.0 0.0.255.255 10.0.0.0 0.255.255.255
 permit ip 10.21.0.0 0.0.255.255 any
ip nat inside source list NAT-OUT interface Gi0/0/0 overload
스위치 쪽 포트는 trunk 로 하고 10, 20 을 허용합니다. NAT-OUT 첫 줄은 본사로 VPN 을 타고 갈 통신을 NAT 에서 빼는 것입니다. 네이티브 VLAN 에 IP 를 줄 때는 encapsulation dot1Q 99 native 로 씁니다.

## c-asavpn | 설정 예시: ASA 원격 접속 VPN(Secure Client) | asa anyconnect secure client 원격 접속 vpn 설정 webvpn group-policy tunnel-group 풀 예시 재택 |
ip local pool VPN-POOL 10.99.10.10-10.99.10.250 mask 255.255.255.0
access-list SPLIT standard permit 10.0.0.0 255.0.0.0
object network VPN-NET
 subnet 10.99.10.0 255.255.255.0
object network LAN-NET
 subnet 10.0.0.0 255.0.0.0
nat (inside,outside) source static LAN-NET LAN-NET destination static VPN-NET VPN-NET no-proxy-arp route-lookup
webvpn
 enable outside
 anyconnect image disk0:/<Secure Client 파일>.pkg 1
 anyconnect enable
 tunnel-group-list enable
group-policy GP-STAFF internal
group-policy GP-STAFF attributes
 vpn-tunnel-protocol ssl-client
 split-tunnel-policy tunnelspecified
 split-tunnel-network-list value SPLIT
 dns-server value 10.0.0.53
 default-domain value corp.local
tunnel-group STAFF type remote-access
tunnel-group STAFF general-attributes
 address-pool VPN-POOL
 default-group-policy GP-STAFF
 authentication-server-group LDAP-AD
tunnel-group STAFF webvpn-attributes
 group-alias STAFF enable
안쪽 장비에 10.99.10.0/24 로 가는 경로가 ASA 를 가리켜야 합니다. 실제 서비스에는 공인 인증서와 다단계 인증을 붙입니다.

## c-fgtha | 설정 예시: FortiGate HA 와 SD-WAN 회선 이중화 | fortigate 포티게이트 ha 설정 active passive sd-wan 회선 두 개 이중화 예시 |
HA (두 장비 모델, 버전 같아야 함)
config system ha
set group-name "HQ"
set mode a-p
set password <HA 비밀번호>
set hbdev "ha1" 50 "ha2" 50
set session-pickup enable
set override disable
set priority 200
set monitor "port1" "port2"
end
두 번째 장비는 priority 만 100 으로 합니다.
SD-WAN 회선 두 개
config system sdwan
set status enable
config members
edit 1
set interface "wan1"
set gateway 203.0.113.1
next
edit 2
set interface "wan2"
set gateway 198.51.100.1
next
end
config health-check
edit "DNS-CHECK"
set server "8.8.8.8" "1.1.1.1"
set members 1 2
next
end
end
config router static
edit 0
set sdwan-zone "virtual-wan-link"
next
end
정책의 나가는 인터페이스도 virtual-wan-link 로 바꿉니다. wan1 이 정책이나 경로에서 이미 쓰이고 있으면 SD-WAN 멤버로 넣을 수 없으므로 먼저 떼어냅니다. 확인은 get system ha status, diagnose sys sdwan health-check 입니다.

## c-panvpn | 설정 예시: Palo Alto 사이트 간 VPN | palo alto 팔로알토 ipsec vpn 설정 ike gateway tunnel interface 예시 cli |
configure
set network interface tunnel units tunnel.1 ip 10.255.1.1/30
set zone VPN network layer3 tunnel.1
set network virtual-router default interface tunnel.1
set network ike crypto-profiles ike-crypto-profiles IKE-P hash sha256 dh-group group14 encryption aes-256-cbc lifetime hours 8
set network ike crypto-profiles ipsec-crypto-profiles IPSEC-P esp encryption aes-256-gcm authentication none
set network ike crypto-profiles ipsec-crypto-profiles IPSEC-P dh-group group14 lifetime hours 1
set network ike gateway GW-BR protocol version ikev2
set network ike gateway GW-BR protocol ikev2 ike-crypto-profile IKE-P
set network ike gateway GW-BR local-address interface ethernet1/1
set network ike gateway GW-BR peer-address ip 198.51.100.2
set network ike gateway GW-BR authentication pre-shared-key key <공유키>
set network tunnel ipsec VPN-BR auto-key ike-gateway GW-BR
set network tunnel ipsec VPN-BR auto-key ipsec-crypto-profile IPSEC-P
set network tunnel ipsec VPN-BR tunnel-interface tunnel.1
set network virtual-router default routing-table ip static-route TO-BR destination 10.21.0.0/16 interface tunnel.1
commit
trust 와 VPN 존 사이 정책을 양방향으로 만듭니다. 상대가 정책 기반 VPN(ASA crypto map 등)이면 proxy-id 를 상대의 ACL 과 똑같이 넣어야 2단계가 붙습니다.

## c-srxvpn | 설정 예시: Juniper SRX 사이트 간 VPN | juniper srx 주니퍼 ipsec vpn 설정 st0 ike gateway 예시 |
set interfaces st0 unit 0 family inet address 10.255.1.1/30
set security zones security-zone VPN interfaces st0.0
set security zones security-zone untrust interfaces ge-0/0/0.0 host-inbound-traffic system-services ike
set security ike proposal IKE-P authentication-method pre-shared-keys
set security ike proposal IKE-P dh-group group14
set security ike proposal IKE-P authentication-algorithm sha-256
set security ike proposal IKE-P encryption-algorithm aes-256-cbc
set security ike policy IKE-POL proposals IKE-P
set security ike policy IKE-POL pre-shared-key ascii-text <공유키>
set security ike gateway GW-BR ike-policy IKE-POL
set security ike gateway GW-BR address 198.51.100.2
set security ike gateway GW-BR external-interface ge-0/0/0.0
set security ike gateway GW-BR version v2-only
set security ipsec proposal IPS-P protocol esp
set security ipsec proposal IPS-P encryption-algorithm aes-256-gcm
set security ipsec policy IPS-POL proposals IPS-P
set security ipsec vpn VPN-BR bind-interface st0.0
set security ipsec vpn VPN-BR ike gateway GW-BR
set security ipsec vpn VPN-BR ike ipsec-policy IPS-POL
set security ipsec vpn VPN-BR establish-tunnels immediately
set routing-options static route 10.21.0.0/16 next-hop st0.0
commit confirmed 5
trust 와 VPN 존 사이 정책을 양방향으로 만들어야 통신이 됩니다.

## c-linuxnet | 설정 예시: 리눅스 IP, VLAN, 본딩(nmcli, netplan) | 리눅스 ip 설정 nmcli netplan 고정 ip vlan bond 본딩 예시 ubuntu rhel rocky |
RHEL, Rocky (nmcli):
nmcli con add type ethernet ifname ens192 con-name ens192 ipv4.method manual ipv4.addresses 10.10.30.5/24 ipv4.gateway 10.10.30.1 ipv4.dns 10.0.0.53
nmcli con up ens192
본딩과 VLAN
nmcli con add type bond ifname bond0 con-name bond0 bond.options "mode=802.3ad,miimon=100,lacp_rate=fast" ipv4.method disabled ipv6.method disabled
nmcli con add type ethernet ifname ens1f0 master bond0
nmcli con add type ethernet ifname ens1f1 master bond0
nmcli con add type vlan ifname bond0.30 dev bond0 id 30 ipv4.method manual ipv4.addresses 10.10.30.5/24 ipv4.gateway 10.10.30.1
Ubuntu (/etc/netplan/01-net.yaml):
network:
  version: 2
  ethernets:
    ens192:
      addresses: [10.10.30.5/24]
      routes:
        - to: default
          via: 10.10.30.1
      nameservers:
        addresses: [10.0.0.53]
적용
sudo netplan try :: 2분 안에 확인하지 않으면 되돌림
sudo netplan apply
확인: ip -br addr, ip route, cat /proc/net/bonding/bond0. 802.3ad 는 스위치 쪽도 LACP 여야 하고, 스위치가 다르면 active-backup 을 씁니다.

## c-winnet | 설정 예시: 윈도우 서버 IP, 팀 구성, 경로(PowerShell) | 윈도우 ip 설정 powershell netsh nic 팀 구성 teaming 고정 ip route add 예시 서버 |
고정 IP
Get-NetAdapter
New-NetIPAddress -InterfaceAlias "Ethernet0" -IPAddress 10.10.30.6 -PrefixLength 24 -DefaultGateway 10.10.30.1
Set-DnsClientServerAddress -InterfaceAlias "Ethernet0" -ServerAddresses 10.0.0.53,10.0.0.54
netsh 로는
netsh interface ip set address "Ethernet0" static 10.10.30.6 255.255.255.0 10.10.30.1
netsh interface ip set dns "Ethernet0" static 10.0.0.53
정적 경로 (재시작해도 남게 -p)
route -p add 10.20.0.0 mask 255.255.0.0 10.10.30.254
route print
팀 구성
New-NetLbfoTeam -Name TEAM1 -TeamMembers "NIC1","NIC2" -TeamingMode SwitchIndependent -LoadBalancingAlgorithm Dynamic
Get-NetLbfoTeam
VLAN:
Add-NetLbfoTeamNic -Team TEAM1 -VlanID 30
SwitchIndependent 는 스위치 설정이 필요 없고, 스위치에 LACP 를 걸었다면 -TeamingMode Lacp 로 맞춥니다. Hyper-V 가상 스위치에는 2022 부터 이 팀 대신 SET(New-VMSwitch -EnableEmbeddedTeaming $true)를 씁니다.

## c-haproxy | 설정 예시: HAProxy, Keepalived 로 부하 분산 이중화 | haproxy keepalived nginx 로드밸런서 설정 vip vrrp 리눅스 예시 폐쇄망 |
/etc/haproxy/haproxy.cfg
defaults
  mode http
  timeout connect 5s
  timeout client 60s
  timeout server 60s
frontend WEB
  bind *:443 ssl crt /etc/haproxy/site.pem
  default_backend WEBS
backend WEBS
  balance roundrobin
  option httpchk GET /health
  cookie SRV insert indirect nocache
  server w1 10.10.30.11:8080 check cookie w1
  server w2 10.10.30.12:8080 check cookie w2
적용 전 검사
haproxy -c -f /etc/haproxy/haproxy.cfg :: 문법 검사
/etc/keepalived/keepalived.conf (두 번째 서버는 BACKUP, priority 100)
vrrp_script chk {
  script "/usr/bin/pgrep haproxy"
  interval 2
}
vrrp_instance V1 {
  state MASTER
  interface ens192
  virtual_router_id 51
  priority 110
  virtual_ipaddress { 10.10.30.10/24 }
  track_script { chk }
}
virtual_router_id 는 같은 VLAN 의 다른 VRRP(스위치 포함)와 겹치면 안 됩니다. 서버 방화벽에서 VRRP(IP 프로토콜 112)를 열어야 두 대가 동시에 MASTER 가 되지 않습니다.

## c-nginx | 설정 예시: Nginx 리버스 프록시와 HTTPS | nginx 리버스 프록시 https 설정 웹소켓 websocket ssl upstream 예시 |
upstream app {
  server 10.10.30.11:8080 max_fails=3 fail_timeout=10s;
  server 10.10.30.12:8080 max_fails=3 fail_timeout=10s;
}
server {
  listen 80;
  server_name tool.corp.local;
  return 301 https://$host$request_uri;
}
server {
  listen 443 ssl;
  server_name tool.corp.local;
  ssl_certificate /etc/nginx/ssl/tool-chain.crt;
  ssl_certificate_key /etc/nginx/ssl/tool.key;
  ssl_protocols TLSv1.2 TLSv1.3;
  client_max_body_size 50m;
  location / {
    proxy_pass http://app;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 300s;
  }
}
적용
nginx -t && systemctl reload nginx
ssl_certificate 파일에는 서버 인증서 다음에 중간 인증서를 이어 붙입니다. 빠지면 PC 는 되는데 휴대폰이나 프로그램에서만 오류가 납니다. 업로드가 413 으로 막히면 client_max_body_size 를 늘립니다.

## c-rsyslog | 설정 예시: 폐쇄망용 로그 서버, 시각 서버(rsyslog, chrony) | rsyslog syslog 서버 chrony ntp 서버 구축 설정 리눅스 폐쇄망 내부 로그 수집 예시 logrotate 내부 ntp 서버 만들기 로그 서버 구축 |
로그 서버 (/etc/rsyslog.d/10-net.conf)
module(load="imudp")
input(type="imudp" port="514")
module(load="imtcp")
input(type="imtcp" port="514")
template(name="ByHost" type="string" string="/var/log/net/%FROMHOST-IP%/%$YEAR%-%$MONTH%-%$DAY%.log")
if $fromhost-ip != "127.0.0.1" then {
  action(type="omfile" dynaFile="ByHost")
  stop
}
적용
systemctl restart rsyslog
firewall-cmd --permanent --add-port=514/udp --add-port=514/tcp && firewall-cmd --reload
시각 서버 (/etc/chrony.conf)
server 10.0.0.1 iburst
allow 10.0.0.0/8
local stratum 10
makestep 1.0 3
적용
systemctl restart chronyd
firewall-cmd --permanent --add-service=ntp && firewall-cmd --reload
확인
chronyc sources -v
chronyc clients
tail -f /var/log/net/10.255.0.1/*.log
local stratum 10 은 위 서버와 끊겨도 내부에 시각을 계속 주게 합니다. 완전한 폐쇄망이면 GPS 시각 장비나 한 대를 기준으로 정합니다. 로그는 날마다 파일이 나뉘므로 보관 기간이 지난 것은 find 와 cron 으로 압축, 삭제합니다.

## c-ca | 설정 예시: 사내 인증 기관(CA)과 서버 인증서 만들기 | openssl 사설 인증서 내부 ca 만들기 san 인증서 발급 csr 폐쇄망 예시 신뢰 배포 |
CA 만들기 (한 번만)
openssl genrsa -aes256 -out ca.key 4096
openssl req -x509 -new -key ca.key -sha256 -days 3650 -out ca.crt -subj "/O=CORP/CN=CORP Internal CA"
서버 인증서
openssl genrsa -out tool.key 2048
openssl req -new -key tool.key -out tool.csr -subj "/CN=tool.corp.local"
tool.ext 파일
subjectAltName=DNS:tool.corp.local,DNS:tool,IP:10.10.30.10
extendedKeyUsage=serverAuth
서명과 확인
openssl x509 -req -in tool.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out tool.crt -days 397 -sha256 -extfile tool.ext
openssl x509 -in tool.crt -noout -text | grep -A1 "Alternative"
신뢰 배포
- 윈도우: 그룹 정책 → 컴퓨터 구성 → 보안 설정 → 공개 키 정책 → 신뢰할 수 있는 루트 인증 기관에 ca.crt
- RHEL: /etc/pki/ca-trust/source/anchors/ 에 넣고 update-ca-trust
- Ubuntu: /usr/local/share/ca-certificates/ 에 넣고 update-ca-certificates
브라우저는 CN 이 아니라 subjectAltName 을 봅니다. IP 로 접속하면 IP 도 꼭 넣습니다. ca.key 는 인터넷이 안 되는 곳에 따로 보관합니다.

## c-fgtdial | 설정 예시: FortiGate 원격 접속 IPsec VPN | fortigate 포티게이트 원격 접속 ipsec vpn forticlient 재택 dialup ikev2 설정 ssl vpn 대체 예시 | url~FortiGate 7.6.5: SSL VPN tunnel mode to IPsec VPN migration~https://docs.fortinet.com/document/fortigate/7.6.5/administration-guide/155142
FortiOS 7.6.3 부터 SSL VPN 터널 모드가 없어졌고 예전 설정은 업그레이드 때 넘어오지 않습니다. 올리기 전에 IPsec 으로 옮겨 둡니다.
config vpn ipsec phase1-interface
edit "RA-VPN"
set type dynamic
set interface "wan1"
set ike-version 2
set peertype any
set net-device disable
set mode-cfg enable
set proposal aes256-sha256
set dhgrp 14
set eap enable
set eap-identity send-request
set authusrgrp "VPN-USERS"
set ipv4-start-ip 10.99.20.10
set ipv4-end-ip 10.99.20.250
set ipv4-netmask 255.255.255.0
set dns-mode manual
set ipv4-dns-server1 10.0.0.53
set ipv4-split-include "LAN-NETS"
set psksecret <공유키>
next
end
config vpn ipsec phase2-interface
edit "RA-VPN"
set phase1name "RA-VPN"
set proposal aes256-sha256
next
end
그다음 "RA-VPN" → 내부 정책을 만듭니다. 사용자 PC 에는 FortiClient 에 같은 값을 넣은 프로필을 나눠 줍니다. 호텔 같은 곳은 UDP 500, 4500 이 막혀 안 될 수 있습니다.

## c-nxl3 | 설정 예시: Nexus 처음 설정과 관리망 | nexus nx-os 초기 설정 처음 mgmt0 관리 ip 사용자 ntp snmp 로그 aaa 예시 하드닝 |
hostname DC-LEAF-01
feature ssh
no feature telnet
username netadmin password <비밀번호> role network-admin
vrf context management
  ip route 0.0.0.0/0 10.99.0.1
interface mgmt0
  vrf member management
  ip address 10.99.0.11/24
  no shutdown
clock timezone KST 9 0
ntp server 10.0.0.5 use-vrf management
logging server 10.0.0.9 5 use-vrf management
logging timestamp milliseconds
snmp-server user monuser network-operator auth sha <인증키> priv aes-128 <암호키>
snmp-server host 10.0.0.9 traps version 3 priv monuser
ip access-list MGMT-IN
  10 permit tcp 10.0.0.0/24 any eq 22
  20 permit udp 10.0.0.9/32 any eq snmp
  30 permit udp any eq ntp any
  40 permit icmp any any
interface mgmt0
  ip access-group MGMT-IN in
line vty
  exec-timeout 10
copy running-config startup-config
관리 명령에는 vrf management 를 붙여야 합니다. ping 10.0.0.5 vrf management 처럼 씁니다. 빼먹으면 서버가 살아 있어도 안 된다고 나옵니다.
