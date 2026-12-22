# 설정 예시와 라우팅 심화. 주소와 번호는 예시이므로 우리 환경에 맞게 바꿔 씀
# 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)". 출처가 빈 항목은 공식 문서와 대조하지 않은 일반 지식

## c-vlan | 설정 예시: VLAN, access, trunk | vlan 만들기 설정 예시 명령어 switchport access trunk allowed 추가 | b_1718_vlan_9300_cg:60
vlan 20
 name SALES
interface GigabitEthernet1/0/5
 switchport mode access
 switchport access vlan 20
 spanning-tree portfast
 spanning-tree bpduguard enable
interface TenGigabitEthernet1/1/1
 switchport mode trunk
 switchport trunk allowed vlan 10,20,99
VLAN 을 더할 때는 꼭 switchport trunk allowed vlan add 30. add 를 빼면 나머지가 모두 빠집니다. 확인: show vlan brief, show interfaces trunk.

## c-svi | 설정 예시: L3 스위치에서 VLAN 사이 라우팅 | svi 설정 예시 interface vlan ip routing 게이트웨이 l3 스위치 라우팅 켜기 | b_1718_rtng_9300_cg:73
ip routing
interface Vlan20
 description SALES-GW
 ip address 10.10.20.1 255.255.255.0
 ip helper-address 10.10.99.10
 no shutdown
interface GigabitEthernet1/0/48
 no switchport
 ip address 10.10.255.1 255.255.255.252
ip route 0.0.0.0 0.0.0.0 10.10.255.2
ip routing 을 빼먹으면 VLAN 끼리 통신되지 않습니다. SVI 는 그 VLAN 이 있고 켜진 포트가 하나 이상 있어야 올라옵니다.

## c-channel | 설정 예시: EtherChannel(LACP) | etherchannel 설정 예시 lacp active channel-group port-channel 만들기 순서 | b_1718_lyr2_9300_cg:131
interface range TenGigabitEthernet1/1/1-2
 shutdown
 channel-group 1 mode active
interface Port-channel1
 switchport mode trunk
 switchport trunk allowed vlan 10,20,99
interface range TenGigabitEthernet1/1/1-2
 no shutdown
양쪽을 다 설정한 뒤에 포트를 켜야 루프가 나지 않습니다. 묶은 다음에는 물리 포트가 아니라 Port-channel 에서 바꿉니다. 확인: show etherchannel summary 가 SU 와 P.

## c-stp | 설정 예시: STP 루트 지정과 보호 | stp 설정 예시 root primary priority portfast bpduguard 루트 지정 |
코어 1: spanning-tree mode rapid-pvst, spanning-tree vlan 10,20 priority 4096. 코어 2: 같은 VLAN 에 priority 8192.
단말 포트: spanning-tree portfast, spanning-tree bpduguard enable. 전체에 한 번에: spanning-tree portfast bpduguard default.
코어에서 아래로 내려가는 포트: spanning-tree guard root. 아래 스위치의 업링크: spanning-tree guard loop.
HSRP Active 와 STP 루트를 같은 장비에 두어야 트래픽이 돌아가지 않습니다. 확인: show spanning-tree root.

## c-hsrp | 설정 예시: HSRP 로 게이트웨이 이중화 | hsrp 설정 예시 standby preempt priority track version 2 게이트웨이 이중화 | b_1718_ip_9300_cg:119
코어 1:
interface Vlan20
 ip address 10.10.20.2 255.255.255.0
 standby version 2
 standby 20 ip 10.10.20.1
 standby 20 priority 110
 standby 20 preempt delay minimum 60
 standby 20 track 1 decrement 20
track 1 interface TenGigabitEthernet1/1/8 line-protocol
코어 2 는 주소 .3 과 우선순위 기본값(100)만 다릅니다. preempt 는 양쪽에 넣어야 track 으로 넘어갑니다. 단말의 게이트웨이는 .1 입니다. 확인: show standby brief.

## c-vrrp | 설정 예시: VRRP(타사 장비와 이중화) | vrrp 설정 예시 표준 게이트웨이 이중화 타사 priority 112 | url~RFC 9568: VRRPv3~https://www.rfc-editor.org/rfc/rfc9568
fhrp version vrrp v3
interface Vlan20
 vrrp 20 address-family ipv4
  address 10.10.20.1 primary
  priority 110
표준이라 다른 제조사와도 됩니다. 기본 우선순위 100, 선점이 기본으로 켜져 있습니다. 프로토콜 번호 112, 224.0.0.18 을 막으면 양쪽이 모두 Master 가 됩니다.
가상 IP 를 실제 인터페이스 주소로 쓰는 장비(주소 주인)는 우선순위가 255 로 고정됩니다. 확인: show vrrp brief.

## c-ospf | 설정 예시: OSPF 기본 | ospf 설정 예시 router ospf network area passive-interface router-id 명령어 | b_1718_rtng_9300_cg:135
router ospf 1
 router-id 10.255.0.1
 auto-cost reference-bandwidth 100000
 passive-interface default
 no passive-interface TenGigabitEthernet1/1/8
interface TenGigabitEthernet1/1/8
 ip ospf 1 area 0
 ip ospf network point-to-point
interface Vlan20
 ip ospf 1 area 0
reference-bandwidth 는 모든 장비에서 같아야 합니다. 단말 VLAN 은 passive 로 두어 이웃을 맺지 않게 합니다. 확인: show ip ospf neighbor, show ip ospf interface brief.

## c-bgp | 설정 예시: 통신사와 eBGP | bgp 설정 예시 router bgp neighbor remote-as network prefix-list 통신사 연동 | b-ip-routing:950
ip prefix-list OUR seq 5 permit 203.0.113.0/24
ip prefix-list DEF seq 5 permit 0.0.0.0/0
router bgp 65010
 bgp log-neighbor-changes
 neighbor 198.51.100.1 remote-as 64500
 address-family ipv4
  network 203.0.113.0 mask 255.255.255.0
  neighbor 198.51.100.1 activate
  neighbor 198.51.100.1 prefix-list OUR out
  neighbor 198.51.100.1 prefix-list DEF in
ip route 203.0.113.0 255.255.255.0 Null0
network 문의 대역과 마스크가 라우팅 테이블에 똑같이 있어야 광고됩니다. 그래서 Null0 경로를 둡니다. 나가는 필터가 없으면 다른 통신사 경로를 중계하는 사고가 납니다.

## c-eigrp | 설정 예시: EIGRP(이름 방식) | eigrp 설정 예시 named mode address-family network 명령어 |
router eigrp CORP
 address-family ipv4 unicast autonomous-system 100
  network 10.10.0.0 0.0.255.255
  af-interface default
   passive-interface
  af-interface TenGigabitEthernet1/1/8
   no passive-interface
  eigrp router-id 10.255.0.1
예전 방식은 router eigrp 100, network, no auto-summary 입니다. AS 번호와 K 값이 양쪽 같아야 이웃이 됩니다. 확인: show ip eigrp neighbors, show ip eigrp topology.

## c-float | 설정 예시: 회선 두 개 자동 전환(IP SLA) | ip sla track 정적 경로 예비 회선 설정 예시 floating static 자동 전환 |
ip sla 1
 icmp-echo 8.8.8.8 source-interface GigabitEthernet0/0/0
 frequency 5
ip sla schedule 1 life forever start-time now
track 1 ip sla 1 reachability
 delay down 10 up 30
ip route 8.8.8.8 255.255.255.255 198.51.100.1
ip route 0.0.0.0 0.0.0.0 198.51.100.1 track 1
ip route 0.0.0.0 0.0.0.0 203.0.113.1 250
감시 주소(8.8.8.8)는 주 회선으로만 가도록 고정 경로를 둡니다. 빠뜨리면 전환 뒤 다시 살아난 것으로 착각해 왔다 갔다 합니다. NAT 도 회선마다 따로 필요합니다.

## c-acl | 설정 예시: ACL 로 VLAN 사이 막기 | acl 설정 예시 ip access-list extended 방문자 vlan 차단 인터페이스 적용 in out 에서 사내망 못 가게 | b_1718_sec_9300_cg:432
방문자 VLAN(10.10.50.0/24)이 사내에는 못 가고 인터넷만 되게:
ip access-list extended GUEST-IN
 permit udp any any eq bootps
 permit udp any host 10.10.99.10 eq domain
 deny ip any 10.0.0.0 0.255.255.255 log
 deny ip any 172.16.0.0 0.15.255.255
 deny ip any 192.168.0.0 0.0.255.255
 permit ip any any
interface Vlan50
 ip access-group GUEST-IN in
SVI 의 in 은 그 VLAN 단말에서 나오는 방향입니다. 위에서부터 먼저 맞는 줄만 적용되고 맨 끝은 보이지 않는 전체 차단입니다. 확인: show ip access-lists.

## c-pat | 설정 예시: 라우터 인터넷 공유(PAT)와 포트 포워딩 | nat 설정 예시 overload ip nat inside source list 포트포워딩 라우터 | b-ip-addressing:1098
ip access-list standard LAN
 permit 10.10.0.0 0.0.255.255
interface GigabitEthernet0/0/0
 ip nat outside
interface GigabitEthernet0/0/1
 ip nat inside
ip nat inside source list LAN interface GigabitEthernet0/0/0 overload
서버 공개: ip nat inside source static tcp 10.10.30.10 443 interface GigabitEthernet0/0/0 443
VPN 을 함께 쓰면 VPN 상대 대역은 NAT 에서 빼야 합니다(확장 ACL 에서 deny 를 먼저). 확인: show ip nat translations, show ip nat statistics.

## c-s2s | 설정 예시: 라우터 IKEv2 사이트 간 VPN(VTI) | ipsec vpn 설정 예시 ikev2 vti tunnel protection 라우터 지점 본사 |
crypto ikev2 proposal P1
 encryption aes-cbc-256
 integrity sha256
 group 19
crypto ikev2 policy POL
 proposal P1
crypto ikev2 keyring KR
 peer BR1
  address 203.0.113.2
  pre-shared-key <긴 키>
crypto ikev2 profile PROF
 match identity remote address 203.0.113.2
 authentication remote pre-share
 authentication local pre-share
 keyring local KR
crypto ipsec transform-set TS esp-aes 256 esp-sha256-hmac
crypto ipsec profile IPS
 set transform-set TS
 set ikev2-profile PROF
interface Tunnel1
 ip address 172.31.1.1 255.255.255.252
 ip mtu 1400
 ip tcp adjust-mss 1360
 tunnel source GigabitEthernet0/0/0
 tunnel mode ipsec ipv4
 tunnel destination 203.0.113.2
 tunnel protection ipsec profile IPS
상대 대역은 Tunnel1 로 경로를 잡습니다. 확인: show crypto ikev2 sa, show crypto ipsec sa.

## c-asabase | 설정 예시: ASA 처음 설정 | asa 초기 설정 예시 nameif security-level nat dynamic interface 기본 경로 ssh | asa-922-general-config:89
interface GigabitEthernet0/0
 nameif outside
 security-level 0
 ip address 198.51.100.2 255.255.255.252
interface GigabitEthernet0/1
 nameif inside
 security-level 100
 ip address 10.10.255.1 255.255.255.252
route outside 0.0.0.0 0.0.0.0 198.51.100.1
route inside 10.0.0.0 255.0.0.0 10.10.255.2
object network LAN
 subnet 10.0.0.0 255.0.0.0
 nat (inside,outside) dynamic interface
ssh 10.10.99.0 255.255.255.0 inside
ASA 는 와일드카드가 아니라 서브넷 마스크를 씁니다. SSH 는 username, aaa authentication ssh console LOCAL, crypto key generate rsa modulus 2048 도 필요합니다. 내부 대역으로 돌아가는 route inside 를 자주 빠뜨립니다.

## c-asas2s | 설정 예시: ASA IKEv2 사이트 간 VPN | asa vpn 설정 예시 crypto map ikev2 tunnel-group nat 제외 site-to-site |
object network HQ
 subnet 10.10.0.0 255.255.0.0
object network BR
 subnet 10.20.0.0 255.255.0.0
access-list VPN-BR extended permit ip object HQ object BR
nat (inside,outside) source static HQ HQ destination static BR BR no-proxy-arp route-lookup
crypto ikev2 policy 10
 encryption aes-256
 integrity sha256
 group 19
 prf sha256
crypto ikev2 enable outside
crypto ipsec ikev2 ipsec-proposal PR
 protocol esp encryption aes-256
 protocol esp integrity sha-256
crypto map CM 10 match address VPN-BR
crypto map CM 10 set peer 203.0.113.2
crypto map CM 10 set ikev2 ipsec-proposal PR
crypto map CM interface outside
tunnel-group 203.0.113.2 type ipsec-l2l
tunnel-group 203.0.113.2 ipsec-attributes
 ikev2 remote-authentication pre-shared-key <키>
 ikev2 local-authentication pre-shared-key <키>
NAT 제외 줄이 다른 NAT 보다 위에 있어야 합니다. 양쪽 ACL 은 거울상이어야 합니다.

## c-mgmt | 설정 예시: 새 장비 공통 설정 | 공통 설정 템플릿 표준 설정 기본 설정 예시 ntp logging snmp aaa banner 장비 표준 |
hostname BR1-SW1
no ip domain lookup
service timestamps log datetime msec localtime show-timezone
clock timezone KST 9
ntp server 10.10.99.1
logging host 10.10.99.20
logging trap informational
logging buffered 65536
username admin privilege 15 algorithm-type scrypt secret <비밀번호>
ip ssh version 2
no ip http server
line vty 0 15
 transport input ssh
 exec-timeout 10 0
 access-class MGMT in
archive
 path flash:cfg
 write-memory
다 넣은 뒤 write memory. 관리 접속 허용 목록(MGMT)을 먼저 만들고 access-class 를 넣어야 스스로 끊지 않습니다.

## c-dot1x | 설정 예시: 802.1X 와 MAB 포트 | 802.1x 설정 예시 authentication port-control mab radius server 포트 인증 명령어 |
aaa new-model
radius server ISE1
 address ipv4 10.10.99.30 auth-port 1812 acct-port 1813
 key <공유키>
aaa authentication dot1x default group radius
aaa authorization network default group radius
dot1x system-auth-control
interface GigabitEthernet1/0/5
 switchport mode access
 authentication host-mode multi-domain
 authentication order dot1x mab
 authentication priority dot1x mab
 authentication port-control auto
 mab
 dot1x pae authenticator
 dot1x timeout tx-period 7
처음에는 authentication open 을 함께 넣어 막지 않고 결과만 봅니다. 확인: show authentication sessions interface <포트> details.

## c-qos | 설정 예시: 지점 회선 음성 우선(LLQ) | qos 설정 예시 class-map policy-map priority shape average service-policy 음성 우선 | b-quality-of-service:381
class-map match-any VOICE
 match dscp ef
class-map match-any BIZ
 match dscp af21 af31
policy-map CHILD
 class VOICE
  priority percent 20
 class BIZ
  bandwidth percent 40
 class class-default
  fair-queue
policy-map WAN-OUT
 class class-default
  shape average 95000000
  service-policy CHILD
interface GigabitEthernet0/0/0
 service-policy output WAN-OUT
100M 회선이면 95M 으로 낮춰 우리 장비에서 줄을 세웁니다. 그래야 통신사 장비에서 음성이 버려지지 않습니다. 확인: show policy-map interface.

## c-nxbase | 설정 예시: Nexus vPC 한 쌍 | nexus vpc 설정 예시 peer-link peer-keepalive domain 명령어 만들기 | cisco-nexus-9000-series-nx-os-interfaces-configuration-guide-release-106x:335
feature lacp
feature vpc
vpc domain 10
  role priority 100
  peer-keepalive destination 192.168.99.2 source 192.168.99.1 vrf management
  peer-gateway
  auto-recovery
  ip arp synchronize
interface port-channel1
  switchport mode trunk
  spanning-tree port type network
  vpc peer-link
interface port-channel20
  switchport mode trunk
  vpc 20
interface Ethernet1/20
  channel-group 20 mode active
두 대의 domain 번호는 같고 keepalive 주소는 서로 반대입니다. 확인: show vpc brief, show vpc consistency-parameters global.

## c-eem | 설정 예시: 이벤트 자동 처리(EEM) | eem applet 이벤트 자동 실행 스크립트 syslog pattern 설정 예시 자동화 |
event manager applet UPLINK-DOWN
 event syslog pattern "TenGigabitEthernet1/1/8, changed state to down"
 action 1.0 cli command "enable"
 action 2.0 cli command "show logging | append flash:uplink.txt"
 action 3.0 cli command "show interfaces Te1/1/8 | append flash:uplink.txt"
 action 4.0 syslog msg "UPLINK DOWN - saved"
드물게 나는 문제가 생긴 순간의 상태를 저장할 때 씁니다. 명령 권한 검사(AAA)를 쓰면 event manager session cli username <계정> 이 필요합니다.
설정을 바꾸는 동작을 넣으면 오작동 때 피해가 크므로 기록용으로 먼저 씁니다. 확인: show event manager policy registered.

## r-lsa | OSPF LSA 종류 | ospf lsa type 1 2 3 4 5 7 종류 뜻 데이터베이스 | url~RFC 2328: OSPF Version 2~https://www.rfc-editor.org/rfc/rfc2328
1 Router(영역 안 라우터와 링크), 2 Network(DR 이 만듦), 3 Summary(ABR 이 다른 영역 대역을 알림), 4 ASBR 위치, 5 External(밖에서 가져온 경로), 7 NSSA 외부 경로(ABR 에서 5로 바뀜).
Stub 영역은 4와 5를 받지 않고, Totally Stubby 는 3까지 받지 않습니다(기본 경로만).
확인: show ip ospf database, 자세히는 show ip ospf database router <RID>, external <대역>.
5번이 계속 갱신되면(Age 가 작고 Seq 가 빨리 늘어남) 재분배하는 쪽 경로가 흔들리는 것입니다.

## r-ospfnet | OSPF 네트워크 타입 | ospf network type point-to-point broadcast nbma dr 선출 불일치 타입 비교 | url~RFC 2328: OSPF Version 2~https://www.rfc-editor.org/rfc/rfc2328
broadcast: 이더넷 기본, DR 선출, Hello 10초. point-to-point: DR 없음, Hello 10초. non-broadcast 와 point-to-multipoint: Hello 30초.
두 대만 연결된 이더넷은 point-to-point 로 바꾸면 이웃이 빨리 맺어지고 LSA 가 줄어듭니다.
한쪽만 바꾸면 이웃은 FULL 인데 경로가 안 들어오는 까다로운 문제가 생깁니다. 양쪽을 show ip ospf interface 로 비교합니다.
DMVPN 에서는 허브의 타입을 잘못 고르면 스포크끼리 경로가 깨집니다.

## r-ospfsum | OSPF 경로 요약과 기본 경로 배포 | ospf 요약 area range summary-address default-information originate 기본경로 배포 | b_1718_rtng_9300_cg:145
영역 사이 요약(ABR): area 1 range 10.20.0.0 255.255.0.0. 외부 경로 요약(ASBR): summary-address 172.20.0.0 255.255.0.0.
기본 경로: default-information originate(자기 라우팅 테이블에 기본 경로가 있을 때만), always 를 붙이면 없어도 내보냅니다. always 는 출구가 죽어도 계속 광고해 트래픽이 버려질 수 있습니다.
같은 영역 안에서는 요약할 수 없습니다. 영역을 나눠야 합니다.
확인: 받는 쪽에서 show ip route ospf 의 O*E2 0.0.0.0/0.

## r-ospfmaint | 점검할 라우터를 트래픽에서 빼기 | max-metric router-lsa ospf 우회 점검 graceful 트래픽 빼기 gir maintenance mode 코어 스위치 먼저 빼고 | b_1718_stck_mgr_ha_9300_cg:47
OSPF: router ospf 1 아래 max-metric router-lsa 를 넣으면 다른 길이 있을 때 이 장비를 지나지 않습니다. 재부팅 직후에도 max-metric router-lsa on-startup 300 으로 준비될 때까지 기다리게 합니다.
BGP: 광고에 AS 를 여러 번 붙이거나(prepend) graceful shutdown 커뮤니티(65535:0)를 씁니다. HSRP: 우선순위를 낮춥니다.
Catalyst 9000 과 Nexus 에는 한 번에 처리하는 유지보수 모드가 있습니다: Catalyst start maintenance, stop maintenance. Nexus system mode maintenance, no system mode maintenance.
트래픽이 빠졌는지 포트 사용률로 확인한 뒤 작업합니다.

## r-ospfvlink | OSPF 영역이 Area 0 에 붙지 않음 | ospf virtual-link 가상링크 area 0 분리 백본 떨어짐 |
모든 영역은 Area 0 에 붙어야 합니다. 떨어져 있으면 다른 영역의 경로를 못 받습니다.
임시 해결: 가운데 영역의 양쪽 ABR 에서 area <가운데영역> virtual-link <상대 Router ID>. 가운데 영역은 stub 이면 안 됩니다.
제대로 된 해결은 물리 연결을 만들거나 영역 번호를 다시 짜는 것입니다. GRE 터널로 Area 0 를 잇기도 합니다.
Area 0 가 둘로 갈라져도 같은 증상이 납니다. 코어 사이 링크를 이중으로 둡니다.
확인: show ip ospf virtual-links.

## r-eigrpvar | EIGRP 계산값과 불균등 부하 분산 | eigrp metric fd ad rd feasible successor variance 불균등 부하분산 예비 경로 |
기본 계산은 가장 느린 구간의 대역폭과 지연의 합입니다. FD 는 나에서 목적지까지, RD(AD)는 이웃이 알려 준 값입니다.
RD 가 내 FD 보다 작은 이웃만 예비 경로(Feasible Successor)가 되어 끊기면 바로 바뀝니다. 없으면 이웃에게 물어보느라 시간이 걸립니다.
variance 2 를 넣으면 가장 좋은 값의 2배 안쪽 예비 경로도 함께 씁니다.
경로를 조정할 때는 bandwidth 보다 delay 를 바꿉니다. bandwidth 는 QoS 와 다른 계산에도 쓰입니다. 확인: show ip eigrp topology.

## r-eigrpsia | EIGRP Stuck in Active | eigrp sia stuck in active dual-3-sia 이웃 끊김 active 상태 |
경로를 잃은 라우터가 이웃에게 물었는데(Query) 제한 시간(보통 3분) 안에 답이 안 온 것입니다. 답하지 않은 이웃을 끊어 장애가 번집니다.
원인: 끝없이 퍼지는 질문(지점이 많음), 느린 회선의 손실, CPU 과부하, 단방향 통신.
확인: 문제가 있는 동안 show ip eigrp topology active 로 누구의 답을 기다리는지 따라갑니다.
예방: 지점을 stub 으로, 분배 계층에서 경로 요약. 둘 다 질문이 퍼지는 범위를 줄입니다.

## r-ibgp | iBGP 와 eBGP 차이 | ibgp ebgp 차이 풀메시 split horizon next-hop-self ttl loopback | url~RFC 4271: BGP-4~https://www.rfc-editor.org/rfc/rfc4271
eBGP: 다른 AS, 보통 바로 연결된 주소로, TTL 1, AD 20, 다음 홉을 자신으로 바꿈. iBGP: 같은 AS, Loopback 으로 맺음, AD 200, 다음 홉을 바꾸지 않음.
iBGP 로 받은 경로는 다른 iBGP 이웃에게 넘기지 않습니다. 그래서 전체를 서로 잇거나 Route Reflector 를 둡니다.
경로가 있는데 안 쓰이면 다음 홉에 갈 수 없는 경우가 가장 많습니다. 경계 라우터에서 neighbor <IP> next-hop-self 를 넣습니다.
Loopback 으로 맺을 때: neighbor <IP> update-source Loopback0, eBGP 면 ebgp-multihop 2 도 필요합니다.

## r-bgpout | BGP 로 나가는 회선 고르기 | local preference 나가는 트래픽 회선 선택 weight local-pref route-map in 설정 특정 조정 | b-ip-routing:944
우리 쪽에서 나가는 길은 Local Preference 로 정합니다. 클수록 우선이고 기본은 100 입니다. AS 안의 모든 라우터에 전달됩니다.
route-map ISP1-IN permit 10
 set local-preference 200
neighbor <ISP1> route-map ISP1-IN in
Weight 는 그 라우터 한 대에서만 쓰입니다(클수록 우선). 특정 대역만 다른 회선으로 보내려면 prefix-list 를 match 한 줄을 앞에 둡니다.
적용: clear ip bgp <IP> soft in. 확인: show ip bgp <대역> 의 best 와 이유.

## r-bgpin | BGP 로 들어오는 회선 고르기 | as-path prepend 들어오는 트래픽 med 회선 선택 인바운드 조정 | b-ip-routing:936
들어오는 길은 상대가 정하므로 유도만 할 수 있습니다.
가장 확실한 방법: 더 긴 마스크로 광고(주 회선에 /24 두 개, 예비에 /23). 인터넷에서는 /24 보다 긴 것은 받지 않습니다.
AS-path prepend: 예비 회선에 set as-path prepend 65010 65010 65010. 보통 듣지만 보장은 없습니다.
MED: 같은 통신사에 회선이 두 개일 때만. 작을수록 우선입니다. 통신사가 정해 둔 커뮤니티를 붙여 상대의 Local Preference 를 바꾸는 방법도 있습니다.
확인은 외부 looking glass 사이트에서 우리 대역의 경로를 봅니다.

## r-community | BGP 커뮤니티 쓰는 법 | bgp community no-export 65535 send-community 태그 통신사 커뮤니티 | url~RFC 1997: BGP Communities~https://www.rfc-editor.org/rfc/rfc1997
경로에 붙이는 꼬리표입니다. 받는 쪽이 꼬리표를 보고 정책을 정합니다. 형식은 AS:번호.
미리 정해진 것: no-export(이웃 AS 밖으로 내보내지 않음), no-advertise(누구에게도 알리지 않음), 65535:0 graceful shutdown, 65535:666 blackhole.
설정: route-map 에서 set community 64500:100 additive, 보내려면 neighbor <IP> send-community 가 꼭 필요합니다. 빠뜨려서 안 먹는 경우가 많습니다.
표시 형식: ip bgp-community new-format. 확인: show ip bgp community <값>.

## r-rtbh | DDoS 때 통신사에 차단 요청(블랙홀) | ddos 블랙홀 rtbh blackhole 공격 회선 가득참 디도스 대응 null0 | url~RFC 7999: BLACKHOLE Community~https://www.rfc-editor.org/rfc/rfc7999
회선이 공격 트래픽으로 가득 차면 우리 방화벽으로는 막을 수 없습니다. 통신사 쪽에서 버려야 합니다.
블랙홀: 공격받는 주소 하나(/32)에 약속한 커뮤니티(표준은 65535:666)를 붙여 광고하면 통신사가 그 주소로 오는 것을 모두 버립니다. 그 서버는 포기하고 나머지를 살리는 방법입니다.
미리 할 일: 통신사가 지원하는지, 쓰는 커뮤니티 값, 담당자 연락처를 확인하고 시험해 둡니다.
서비스를 살려야 하면 통신사나 CDN 의 DDoS 방어 서비스가 필요합니다. 평소 트래픽 기록이 있어야 공격인지 판단합니다.

## r-rpki | BGP 경로 탈취 막기(RPKI) | rpki roa 경로 탈취 hijack origin validation invalid 필터 | url~RFC 6811: BGP Prefix Origin Validation~https://www.rfc-editor.org/rfc/rfc6811
다른 AS 가 우리 대역을 광고하면 트래픽이 그쪽으로 갑니다. ROA 는 "이 대역은 이 AS 만 광고한다"는 전자 증명입니다.
결과: Valid(맞음), Invalid(AS 나 마스크 길이가 다름), NotFound(증명이 없음). Invalid 만 버립니다. NotFound 까지 버리면 많은 곳과 끊깁니다.
우리가 할 일: 공인 대역의 ROA 를 관리 기관(국내는 KISA)을 통해 등록하고, 실제 광고하는 마스크 길이에 맞춥니다. /24 로 나눠 광고하면서 ROA 를 /22 로만 만들면 우리 경로가 Invalid 가 됩니다.

## r-softreset | BGP 정책을 바꾼 뒤 적용하기 | clear ip bgp soft 정책 적용 세션 유지 route refresh 초기화 |
route-map 이나 prefix-list 를 바꿔도 이미 받은 경로에는 바로 적용되지 않습니다.
clear ip bgp <IP> soft in(받는 쪽), soft out(보내는 쪽). 세션이 끊기지 않습니다. soft 를 빼면 세션이 끊기고 경로를 처음부터 다시 받습니다.
바꾸기 전후 비교: show ip bgp neighbors <IP> advertised-routes, routes. 받은 원본을 보려면 soft-reconfiguration inbound 가 있어야 하고 메모리를 더 씁니다.
운영 중에 clear ip bgp * 는 쓰지 않습니다.

## r-prefixlist | prefix-list 와 route-map 쓰는 법 | prefix-list ge le 뜻 route-map permit deny match set 동작 순서 | b-ip-routing:714
ip prefix-list A permit 10.0.0.0/8 은 정확히 /8 만, 10.0.0.0/8 le 24 는 /8~/24, 10.0.0.0/8 ge 24 le 24 는 그 안의 /24 만, 0.0.0.0/0 은 기본 경로만, 0.0.0.0/0 le 32 는 전부입니다.
맨 끝은 보이지 않는 거부입니다.
route-map 은 번호 순서대로 보고 맞으면 set 을 적용한 뒤 끝냅니다. match 가 없는 permit 은 모두 통과입니다. 마지막에 빈 permit 100 이 없으면 나머지가 모두 버려집니다.
확인: show route-map 의 맞은 횟수, show ip prefix-list detail.

## r-isis | IS-IS 기본 | isis is-is 기본 개념 net 주소 level 1 level 2 통신사 ospf 차이 | url~RFC 1195: IS-IS~https://www.rfc-editor.org/rfc/rfc1195
OSPF 처럼 링크 상태 방식이고 통신사와 큰 데이터센터의 기반망에 씁니다. IP 가 아니라 L2 위에서 바로 동작해 공격에 강하고 IPv4, IPv6 를 함께 나릅니다.
Level 1 은 영역 안, Level 2 는 영역 사이(백본)입니다. 영역 경계가 라우터가 아니라 링크에 있습니다.
주소(NET) 예: 49.0001.0100.0000.0001.00 — 49.0001 이 영역, 가운데가 라우터 번호, 끝은 항상 00.
설정: router isis, net <주소>, is-type level-2-only, 인터페이스에 ip router isis. 이웃이 안 되면 MTU, 레벨, 영역(L1), 인증을 봅니다. 확인: show isis neighbors.

## r-vrfleak | VRF 사이 일부만 통신시키기 | vrf route leaking 라우트 리킹 공용 서버 vrf 간 통신 import export | b-ip-routing:249
VRF 는 라우팅 테이블을 나눈 것이라 기본으로 서로 통신하지 못합니다. 공용 서버(DNS, 프린터)만 열어 줄 때 씁니다.
방법: 1) 방화벽을 사이에 두고 라우팅(가장 관리하기 쉽고 기록이 남음) 2) BGP 로 route-target import, export 3) 정적 경로 ip route vrf A <대역> <다음홉> global.
양쪽 모두 돌아가는 경로가 있어야 합니다. 대역이 겹치면 안 됩니다.
확인: show ip route vrf A, ping vrf A <IP>. 명령에 vrf 를 빼먹고 안 된다고 착각하는 일이 많습니다.

## r-pppoe | 인터넷 회선이 PPPoE 방식 | pppoe 설정 dialer 인터넷 회선 아이디 비밀번호 1492 mtu 접속 | url~RFC 2516: PPPoE~https://www.rfc-editor.org/rfc/rfc2516
회선에 아이디와 비밀번호로 접속하는 방식입니다. MTU 가 8 줄어 1492 입니다.
라우터: 물리 포트에 pppoe enable group global 과 pppoe-client dial-pool-number 1. Dialer1 에 ip address negotiated, encapsulation ppp, dialer pool 1, ip mtu 1492, ppp authentication chap callin, ppp chap hostname <아이디>, ppp chap password <비밀번호>. 내부 포트에 ip tcp adjust-mss 1452. 기본 경로는 ip route 0.0.0.0 0.0.0.0 Dialer1.
확인: show pppoe session, show ip interface brief 의 Dialer1. PADI 만 나가고 답이 없으면 회선, 인증 실패면 아이디와 비밀번호입니다.

## r-qinq | QinQ(이중 VLAN 태그) | qinq dot1q tunnel 802.1q 터널 통신사 vlan 그대로 전달 이중 태그 l2vpn | b_1718_lyr2_9300_cg:233
통신사가 고객의 VLAN 태그 위에 자기 태그를 하나 더 붙여 고객 VLAN 을 그대로 나르는 방식입니다.
설정: switchport access vlan <통신사VLAN>, switchport mode dot1q-tunnel, l2protocol-tunnel cdp stp vtp(고객의 제어 프로토콜도 넘길 때).
프레임이 4바이트 커지므로 중간 장비 MTU 를 1504 이상으로 합니다.
L2 로 두 건물을 잇는 상품을 쓰면 STP 와 루프가 양쪽에 함께 영향을 줍니다. 가능하면 L3 로 연결합니다.

## r-span | SPAN, RSPAN, ERSPAN 차이 | rspan erspan 차이 원격 미러링 다른 스위치 패킷 복사 | b_1718_nmgmt_9300_cg:127
SPAN: 같은 스위치 안에서 복사. RSPAN: 전용 VLAN 으로 다른 스위치까지. ERSPAN: GRE 로 감싸 L3 너머까지.
RSPAN: vlan 999 에 remote-span, 보내는 쪽 monitor session 1 destination remote vlan 999, 받는 쪽 monitor session 1 source remote vlan 999. 중간 트렁크에 그 VLAN 이 있어야 합니다.
복사본이 목적지 포트 속도를 넘으면 일부가 버려집니다. 캡처에 빠진 패킷이 있다고 바로 손실로 판단하지 않습니다.
항상 감시해야 하는 곳은 TAP 장비를 쓰는 것이 정확합니다.

## r-swv | StackWise Virtual 로 코어 두 대를 하나로 | stackwise virtual svl 코어 이중화 9500 vss 후속 dad 가상 스택 |
Catalyst 9400, 9500, 9600 등에서 떨어진 두 대를 한 대처럼 씁니다(예전 VSS 후속). 아래 스위치와 서버는 두 대에 걸쳐 채널을 묶고 HSRP 가 필요 없습니다.
설정: stackwise-virtual, domain 1, 연결 포트에 stackwise-virtual link 1, 별도 포트에 stackwise-virtual dual-active-detection. 저장 후 재부팅.
SVL 은 두 가닥 이상, 감지용(DAD) 링크는 따로 둡니다. SVL 이 모두 끊기면 DAD 가 한쪽 포트를 내려 둘 다 주인이 되는 것을 막습니다.
제어부가 하나라 소프트웨어 버그나 설정 실수가 두 대에 함께 영향을 줍니다. 확인: show stackwise-virtual, show redundancy.

## r-mcast | 멀티캐스트 용어: IGMP, RP, SSM | igmp 버전 rp 랑데부 포인트 ssm 232 pim sparse 용어 정리 멀티캐스트 | url~RFC 7761: PIM-SM~https://www.rfc-editor.org/rfc/rfc7761
IGMP: 단말이 라우터에 "이 방송 받겠다"고 신청(v2 는 그룹만, v3 는 보내는 서버까지 지정). PIM: 라우터끼리 전달 길을 만듦. RP: 보내는 쪽과 받는 쪽이 처음 만나는 라우터.
SSM(232.0.0.0/8): 보내는 서버를 지정해 받는 방식이라 RP 가 필요 없습니다. IGMPv3 가 있어야 합니다.
받는 순간에 화면이 안 나오면: 단말 VLAN 에 PIM 이 켜졌는지, RP 가 모든 라우터에서 같은지, 보내는 서버의 TTL 이 1이 아닌지를 봅니다.
확인: show ip igmp groups, show ip pim neighbor, show ip mroute <그룹>, show ip rpf <서버IP>.

## r-l2vpn | MPLS L2VPN, VPLS, EVPN 구분 | vpls vpws l2vpn 전용회선 메트로 이더넷 l3vpn 차이 통신사 상품 |
L3VPN: 통신사 라우터와 라우팅을 주고받음. 지점이 많고 관리를 맡길 때. VPWS: 두 지점을 L2 한 줄로 연결(전용회선처럼). VPLS: 여러 지점을 하나의 큰 스위치처럼. EVPN: VPLS 를 대신하는 새 방식으로 이중 연결과 빠른 전환이 됩니다.
L2 상품은 라우팅을 우리가 정하지만 브로드캐스트와 루프도 함께 넘어갑니다. 회선 종단에 L3 장비를 두고 storm-control 을 겁니다.
계약할 때 확인: MTU, VLAN 투과 여부, QoS 등급, 이중 경로, 복구 시간(SLA).
