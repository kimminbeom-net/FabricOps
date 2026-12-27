## q-junos | Juniper(Junos) 명령어 모음 | juniper junos 주니퍼 명령어 모음 show configuration commit set delete show interfaces terse show route 기본 확인 |
설정
configure :: 설정 모드(#)
set interfaces ge-0/0/1 unit 0 family inet address 10.1.1.1/30
delete interfaces ge-0/0/1 unit 0 family inet address 10.1.1.1/30
show | compare :: 아직 반영하지 않은 차이
commit check :: 문법 검사만
commit confirmed 5 :: 5분 안에 다시 commit 하지 않으면 되돌림
commit and-quit
rollback 1 :: 직전 설정 불러오기. commit 해야 반영
보기
show configuration | display set :: set 형태로
show interfaces terse :: IP 와 상태
show interfaces descriptions
show interfaces ge-0/0/1 extensive :: 에러
show interfaces diagnostics optics ge-0/0/1 :: 광 세기
show route 10.20.1.5
show arp no-resolve
show ethernet-switching table :: MAC 표
show lldp neighbors
show chassis hardware :: 부품과 시리얼
show chassis environment
show system uptime
show log messages | last 50
show system alarms
request system reboot

## q-junosroute | Juniper OSPF, BGP, 정적 경로 명령어 | juniper junos 주니퍼 ospf bgp static 설정 예시 명령어 show ospf neighbor show bgp summary policy-statement |
정적 경로
set routing-options static route 0.0.0.0/0 next-hop 203.0.113.1
set routing-options router-id 10.255.0.1
OSPF:
set protocols ospf area 0 interface ge-0/0/1.0 interface-type p2p
set protocols ospf area 0 interface lo0.0 passive
set protocols ospf reference-bandwidth 100g
BGP:
set routing-options autonomous-system 65010
set protocols bgp group ISP type external
set protocols bgp group ISP peer-as 64500
set protocols bgp group ISP neighbor 198.51.100.1
set protocols bgp group ISP export OUR-NET
set policy-options policy-statement OUR-NET term 1 from route-filter 203.0.113.0/24 exact
set policy-options policy-statement OUR-NET term 1 then accept
set policy-options policy-statement OUR-NET term 2 then reject
확인
show ospf neighbor
show ospf interface
show bgp summary
show bgp neighbor 198.51.100.1
show route protocol bgp
show route advertising-protocol bgp 198.51.100.1 :: 보낸 경로
show route receive-protocol bgp 198.51.100.1 :: 받은 경로
IGP 경로나 직접 연결 대역은 export 정책이 있어야 BGP 로 나갑니다.

## q-srx | Juniper SRX 방화벽 명령어 모음 | juniper srx 방화벽 명령어 security policies zone nat show security flow session 정책 설정 확인 |
존과 정책
set security zones security-zone trust interfaces ge-0/0/1.0
set security zones security-zone trust host-inbound-traffic system-services ssh
set security zones security-zone trust address-book address SALES 10.10.20.0/24
set security policies from-zone trust to-zone untrust policy OUT match source-address SALES destination-address any application junos-https
set security policies from-zone trust to-zone untrust policy OUT then permit
set security policies from-zone trust to-zone untrust policy OUT then log session-close
NAT:
set security nat source rule-set RS1 from zone trust
set security nat source rule-set RS1 to zone untrust
set security nat source rule-set RS1 rule R1 match source-address 10.10.0.0/16
set security nat source rule-set RS1 rule R1 then source-nat interface
확인
show security flow session source-prefix 10.10.20.55
show security policies hit-count
show security match-policies from-zone trust to-zone untrust source-ip 10.10.20.55 destination-ip 8.8.8.8 source-port 1024 destination-port 443 protocol tcp :: 어느 정책에 걸리는지
show security nat source rule all
show security ike security-associations
show security ipsec security-associations
show chassis cluster status :: 이중화
clear security flow session source-prefix 10.10.20.55

## q-junossw | Juniper EX 스위치 LAG, STP, 이중화 명령어 | juniper ex qfx 주니퍼 스위치 lag ae lacp rstp vrrp virtual-chassis 명령어 설정 |
LAG:
set chassis aggregated-devices ethernet device-count 4
set interfaces ge-0/0/46 ether-options 802.3ad ae0
set interfaces ge-0/0/47 ether-options 802.3ad ae0
set interfaces ae0 aggregated-ether-options lacp active
set interfaces ae0 unit 0 family ethernet-switching interface-mode trunk vlan members [ SALES MGMT ]
show lacp interfaces ae0
show interfaces ae0 extensive
STP:
set protocols rstp bridge-priority 4k
set protocols rstp interface ge-0/0/1 edge
set protocols rstp bpdu-block-on-edge
show spanning-tree interface
show ethernet-switching interface :: 막힌 포트
VRRP:
set interfaces irb unit 10 family inet address 10.10.10.2/24 vrrp-group 10 virtual-address 10.10.10.1
set interfaces irb unit 10 family inet address 10.10.10.2/24 vrrp-group 10 priority 110
show vrrp summary
Virtual Chassis (스택)
show virtual-chassis status :: 멤버와 역할
show virtual-chassis vc-port
request virtual-chassis vc-port set pic-slot 1 port 0
멤버를 따로 재시작할 때는 request system reboot member 1 입니다.

## q-junosup | Juniper 업그레이드와 비밀번호 복구 명령어 | juniper junos 주니퍼 업그레이드 request system software add 비밀번호 분실 recovery rescue configuration 초기화 |
업그레이드
request system storage cleanup :: 공간 정리
file copy scp://admin@10.0.0.9/junos.tgz /var/tmp/
file checksum md5 /var/tmp/junos.tgz
request system software add /var/tmp/junos.tgz no-copy :: 뒤에 reboot 를 붙이면 바로 재시작
request system reboot
show version
request system software rollback :: 이전 버전으로
비상용 설정
request system configuration rescue save
rollback rescue :: 설정 모드에서 불러오고 commit
초기화
request system zeroize :: 설정과 키, 로그를 모두 지우고 재시작. 폐기나 반납 때
비밀번호를 잊었을 때는 콘솔에서 재부팅해 loader 에서 멈추고 단일 사용자 모드(boot -s)로 들어가 recovery 를 입력한 뒤, 설정 모드에서 set system root-authentication plain-text-password 로 바꾸고 commit 합니다. 모델과 버전에 따라 부팅 메뉴에서 고르는 방식이 다르므로 그 버전의 문서를 확인합니다.

## q-arista | Arista EOS 명령어 모음 | arista eos 아리스타 명령어 모음 show interfaces status show mlag show ip bgp summary configure session 확인 기본 |
거의 Cisco IOS 와 같고 아래가 다릅니다.
ip routing :: 라우팅은 기본이 꺼져 있음
show interfaces status
show interfaces counters errors
show interfaces transceiver :: 광 세기
show port-channel dense :: LAG 요약
show lldp neighbors
show mlag detail
show ip bgp summary
show ip ospf neighbor
show ip route summary
show vlan
show mac address-table address 0050.56aa.0021
show environment all (버전에 따라 show system environment all)
show logging last 1 hours
show processes top once
안전하게 바꾸기
configure session CHANGE1 :: 따로 모아서
show session-config diffs :: 차이 보기
commit timer 00:05:00 :: 5분 안에 확정하지 않으면 되돌림
configure session CHANGE1 commit :: 확정
abort :: 취소
bash 로 리눅스 화면에 들어갑니다. 저장은 write memory 입니다.

## q-aristaconf | 설정 예시: Arista OSPF, BGP, VXLAN | arista eos 아리스타 ospf bgp vxlan evpn 설정 예시 명령어 |
ip routing
interface Ethernet49
   no switchport
   ip address 10.1.1.1/31
   ip ospf network point-to-point
   ip ospf area 0.0.0.0
router ospf 1
   router-id 10.255.0.1
   passive-interface default
   no passive-interface Ethernet49
interface Vxlan1
   vxlan source-interface Loopback1
   vxlan udp-port 4789
   vxlan vlan 10 vni 10010
service routing protocols model multi-agent
router bgp 65010
   router-id 10.255.0.1
   neighbor SPINE peer group
   neighbor SPINE remote-as 65000
   neighbor SPINE update-source Loopback0
   neighbor SPINE ebgp-multihop 3
   neighbor SPINE send-community extended
   neighbor 10.255.0.101 peer group SPINE
   vlan 10
      rd 10.255.0.1:10010
      route-target both 10:10010
      redistribute learned
   address-family evpn
      neighbor SPINE activate
확인
show bgp evpn summary
show vxlan vtep
show vxlan address-table
service routing protocols model multi-agent 는 바꾼 뒤 재시작해야 적용됩니다.

## q-huawei | Huawei(VRP) 스위치 명령어 모음 | huawei vrp 화웨이 명령어 모음 display system-view undo save display current-configuration interface brief 기본 확인 |
기본
system-view :: 설정 모드
undo :: Cisco 의 no
quit, return :: 한 단계 나가기, 한 번에 나가기
save :: 저장
display :: Cisco 의 show
display this :: 지금 들어가 있는 곳의 설정만
보기
display version
display current-configuration
display current-configuration interface GigabitEthernet0/0/1
display interface brief :: 포트 상태와 사용률
display ip interface brief
display vlan
display port vlan :: 포트마다 VLAN 과 모드
display mac-address
display arp
display ip routing-table
display eth-trunk
display stp brief
display lldp neighbor brief
display device
display power
display fan
display cpu-usage
display memory-usage
display alarm active (버전에 따라 display alarm all)
display logbuffer
screen-length 0 temporary :: 끊지 않고 출력
reset counters interface GigabitEthernet0/0/1 :: 카운터 초기화
reboot :: 재시작
모델 계열(S, CE)에 따라 명령이 조금 다릅니다. CE 계열은 설정 뒤 commit 해야 반영됩니다.

## q-huaweiconf | 설정 예시: Huawei VLAN, 트렁크, Eth-Trunk, VRRP | huawei vrp 화웨이 vlan 트렁크 eth-trunk lacp vrrp ssh 설정 예시 명령어 port link-type |
vlan batch 10 20 99
interface GigabitEthernet0/0/1
 port link-type access
 port default vlan 10
 stp edged-port enable
interface GigabitEthernet0/0/24
 port link-type trunk
 port trunk allow-pass vlan 10 20 99
 undo port trunk allow-pass vlan 1
interface Eth-Trunk1
 mode lacp
 port link-type trunk
 port trunk allow-pass vlan 10 20
interface GigabitEthernet0/0/23
 eth-trunk 1
interface Vlanif10
 ip address 10.10.10.2 255.255.255.0
 vrrp vrid 10 virtual-ip 10.10.10.1
 vrrp vrid 10 priority 110
 vrrp vrid 10 preempt-mode timer delay 60
ip route-static 0.0.0.0 0.0.0.0 10.10.10.254
확인
display port vlan active
display eth-trunk 1
display vrrp brief
display stp brief
트렁크는 allow-pass 로 허용하지 않은 VLAN 이 지나가지 않습니다. Cisco 는 기본이 모두 허용이라 섞어 쓸 때 이 차이로 통신이 안 되는 경우가 많습니다.

## q-huaweiroute | 설정 예시: Huawei OSPF, BGP, ACL, NAT | huawei vrp 화웨이 ospf bgp acl nat 설정 예시 명령어 display ospf peer display bgp peer |
OSPF:
ospf 1 router-id 10.255.0.1
 silent-interface all
 undo silent-interface Vlanif100
 area 0
  network 10.10.0.0 0.0.255.255
BGP:
bgp 65010
 router-id 10.255.0.1
 peer 198.51.100.1 as-number 64500
 ipv4-family unicast
  network 203.0.113.0 24
  peer 198.51.100.1 enable
ACL:
acl number 3001
 rule 5 deny ip source 10.10.20.0 0.0.0.255 destination 10.10.30.0 0.0.0.255
 rule 10 permit ip
interface GigabitEthernet0/0/1
 traffic-filter inbound acl 3001
라우터 NAT
acl number 2001
 rule 5 permit source 10.10.0.0 0.0.255.255
interface GigabitEthernet0/0/0
 nat outbound 2001
확인
display ospf peer brief :: Full 이 정상
display bgp peer :: Established 가 정상
display bgp routing-table peer 198.51.100.1 advertised-routes
display nat session all
display acl 3001
reset ospf process :: OSPF 다시 시작. 통신이 끊김

## q-h3c | H3C, HPE Comware 명령어 모음 | h3c comware hpe 5130 5900 명령어 display irf link-aggregation bridge-aggregation vlan 설정 확인 |
Huawei VRP 와 비슷합니다. (display, undo, system-view, save)
보기
display device manuinfo :: 시리얼
display interface brief
display link-aggregation verbose :: LACP 상태. S 가 선택됨
display irf :: 스택(IRF) 멤버와 Master
display irf link
display vlan all
display mac-address
display ip routing-table
display ospf peer
display bgp peer ipv4
display environment
display power
display fan
display logbuffer
설정 예시
interface GigabitEthernet1/0/1
 port link-type access
 port access vlan 10
interface Bridge-Aggregation1
 link-aggregation mode dynamic
interface Ten-GigabitEthernet1/0/49
 port link-aggregation group 1
interface Bridge-Aggregation1
 port link-type trunk
 port trunk permit vlan 10 20
interface Vlan-interface10
 ip address 10.10.10.2 24
VRP 와 다른 점: port access vlan, permit vlan, Vlan-interface, Bridge-Aggregation 을 씁니다. 멤버 포트를 먼저 묶고 나서 Bridge-Aggregation 에서 트렁크를 설정합니다.

## q-arubacx | Aruba CX(AOS-CX) 명령어 모음 | aruba cx aos-cx 아루바 명령어 모음 show interface brief show vsx status show lacp vlan checkpoint rollback ospf bgp |
보기
show interface brief
show interface 1/1/1 statistics
show interface 1/1/1 transceiver detail
show vlan
show mac-address-table
show arp
show ip route
show lacp aggregates
show lacp interfaces
show spanning-tree
show lldp neighbor-info
show vsx status :: 이중화. ISL, Keepalive 가 In-Sync, established
show vsx config-consistency
show ip ospf neighbors
show bgp ipv4 unicast summary
show environment power-supply
show events -r :: 로그 최근 순서
show running-config interface 1/1/1
되돌리기
checkpoint auto 10 :: 10분 안에 checkpoint auto confirm 하지 않으면 되돌림
show checkpoint list
checkpoint diff startup-config running-config
checkpoint rollback <이름>
write memory
OSPF:
router ospf 1
    router-id 10.255.0.1
    area 0.0.0.0
interface 1/1/49
    no shutdown
    ip address 10.1.1.1/30
    ip ospf 1 area 0.0.0.0
    ip ospf network point-to-point

## q-aruba-s | Aruba, HP ProCurve(AOS-S) 스위치 명령어 모음 | aruba aos-s procurve hp 2530 2930 명령어 untagged tagged trunk trk1 vlan 설정 show |
VLAN 을 포트가 아니라 VLAN 쪽에서 묶습니다.
vlan 10
   name "SALES"
   untagged 1-20
   tagged 47-48
   ip address 10.10.10.2 255.255.255.0
untagged 는 Cisco 의 access, tagged 는 trunk 허용과 같습니다.
LAG 는 trunk 라고 부릅니다.
trunk 47-48 trk1 lacp
vlan 10 tagged trk1
보기
show vlans
show vlans ports 5 detail
show interfaces brief
show interfaces 5
show trunks
show lacp
show mac-address
show lldp info remote-device
show spanning-tree
show power-over-ethernet brief
show system
show logging -r :: 최근 순서
show running-config
그 밖에
spanning-tree
spanning-tree 1-20 admin-edge-port
ip default-gateway 10.10.10.1
write memory
Cisco 사람이 가장 헷갈리는 곳이 trunk 입니다. 여기서 trunk 는 포트를 묶는 것(EtherChannel)입니다.

## q-fgt | FortiGate 명령어 모음 | fortigate fortios 포티게이트 명령어 모음 get system status diagnose execute show config 기본 확인 cli |
네 가지로 나뉩니다. show 설정 보기, get 상태 보기, diagnose 진단, execute 실행
상태
get system status :: 버전, 시리얼, HA, 라이선스
get system performance status :: CPU, 메모리, 세션
get system interface physical :: 포트
get router info routing-table all
get system arp
diagnose sys session stat
diagnose hardware deviceinfo nic port1 :: 에러
execute log display :: 최근 로그
통신 확인
execute ping-options source 10.10.20.1
execute ping 8.8.8.8
execute traceroute 8.8.8.8
execute telnet 10.10.30.5 443 :: 포트 열림 시험
diagnose sniffer packet any 'host 10.10.20.55 and port 443' 4 20 l :: 패킷 보기
설정
config system interface
edit port1
show
end
show firewall policy
show full-configuration :: 기본값까지
execute backup config tftp fgt.conf 10.0.0.9
VDOM 을 쓰면 먼저 config vdom, edit <이름> 또는 config global 로 들어갑니다. 저장 명령은 없고 end 를 치면 바로 적용, 저장됩니다.

## q-fgtconf | FortiGate 정책, 객체, NAT, 경로 설정 명령어 | fortigate 포티게이트 정책 추가 주소 객체 vip 포트포워딩 static route 설정 예시 cli firewall policy nat |
주소와 정책
config firewall address
edit "SALES"
set subnet 10.10.20.0 255.255.255.0
next
end
config firewall policy
edit 0
set name "SALES-OUT"
set srcintf "port2"
set dstintf "port1"
set srcaddr "SALES"
set dstaddr "all"
set action accept
set schedule "always"
set service "HTTP" "HTTPS" "DNS"
set nat enable
set logtraffic all
next
end
서버 공개(VIP)
config firewall vip
edit "WEB1"
set extip 203.0.113.5
set extintf "port1"
set mappedip "10.10.30.5"
set portforward enable
set extport 443
set mappedport 443
next
end
그다음 바깥 → 안쪽 정책의 dstaddr 에 "WEB1" 을 넣습니다.
정적 경로
config router static
edit 0
set dst 10.20.0.0 255.255.0.0
set gateway 10.1.1.2
set device "port3"
next
end
edit 0 은 빈 번호를 자동으로 씁니다. 정책은 위에서부터 맞춰 보므로 move 5 before 2 로 순서를 바꿉니다.

## q-fgtroute | FortiGate OSPF, BGP 설정과 확인 명령어 | fortigate 포티게이트 ospf bgp 설정 예시 명령어 get router info ospf neighbor bgp summary config router |
OSPF:
config router ospf
set router-id 10.255.0.1
config area
edit 0.0.0.0
next
end
config network
edit 1
set prefix 10.10.0.0 255.255.0.0
set area 0.0.0.0
next
end
end
BGP:
config router bgp
set as 65010
set router-id 10.255.0.1
config neighbor
edit "198.51.100.1"
set remote-as 64500
set soft-reconfiguration enable
next
end
config network
edit 1
set prefix 203.0.113.0 255.255.255.0
next
end
end
확인
get router info ospf neighbor
get router info ospf interface
get router info bgp summary
get router info bgp neighbors 198.51.100.1 advertised-routes
get router info routing-table bgp
execute router clear bgp ip 198.51.100.1 soft in
디버그
diagnose ip router bgp all enable
diagnose ip router bgp level info
diagnose debug enable
diagnose debug reset

## q-fgtvpnha | FortiGate VPN, HA 확인 명령어 | fortigate 포티게이트 vpn ha 명령어 diagnose vpn ike gateway list tunnel flush get system ha status failover debug |
IPsec:
get vpn ipsec tunnel summary :: 터널별 상태와 주고받은 양
diagnose vpn ike gateway list :: 1단계
diagnose vpn tunnel list name TO-BRANCH :: 2단계
diagnose vpn ike gateway flush name TO-BRANCH :: 다시 맺기
diagnose vpn ike log filter rem-addr4 198.51.100.2 (7.4.1 전에는 log-filter dst-addr4)
diagnose debug application ike -1
diagnose debug enable
diagnose debug disable
SSL VPN:
get vpn ssl monitor :: 접속자
execute vpn sslvpn list
HA:
get system ha status :: 역할, 동기화, 전환 이유
diagnose sys ha checksum cluster :: 설정이 같은지
execute ha manage 1 admin :: 대기 장비로 들어가기
diagnose sys ha reset-uptime :: 역할 넘기기 (override 가 꺼져 있을 때)
execute ha synchronize start
debug 는 끝나면 diagnose debug disable 과 diagnose debug reset 을 넣습니다.

## q-pan | Palo Alto 명령어 모음 | palo alto pan-os 팔로알토 명령어 모음 show system info show session all test security-policy-match configure commit 확인 cli |
상태
show system info :: 버전, 시리얼, 관리 IP
show system resources
show running resource-monitor :: 데이터 처리부 CPU
show interface all
show interface ethernet1/1
show high-availability state
show session info :: 세션 수와 한도
세션과 정책
show session all filter source 10.10.20.55
show session id 12345 :: 적용된 정책, NAT, 끝난 이유
test security-policy-match from trust to untrust source 10.10.20.55 destination 8.8.8.8 destination-port 443 protocol 6
test nat-policy-match from trust to untrust source 10.10.20.55 destination 8.8.8.8 destination-port 443 protocol 6
show counter global filter delta yes severity drop :: 버린 이유
경로와 통신
show routing route
test routing fib-lookup virtual-router default ip 8.8.8.8
show arp all
ping source 10.10.20.1 host 8.8.8.8
VPN:
show vpn ike-sa
show vpn ipsec-sa
test vpn ike-sa gateway GW1 :: 1단계 시도
설정
configure
set cli config-output-format set :: 설정 모드에 들어가기 전에. set 형태로 보기
show | match 10.10.20
commit
validate full

## q-panconf | Palo Alto 정책, NAT, 경로 설정 명령어 | palo alto pan-os 팔로알토 정책 추가 nat 설정 예시 cli set rulebase security rules address static route |
configure
set address SALES ip-netmask 10.10.20.0/24
set rulebase security rules SALES-OUT from trust to untrust source SALES destination any application [ web-browsing ssl dns ] service application-default action allow
set rulebase security rules SALES-OUT log-end yes
인터넷 공유 NAT
set rulebase nat rules OUT-NAT from trust to untrust source any destination any service any
set rulebase nat rules OUT-NAT source-translation dynamic-ip-and-port interface-address interface ethernet1/1
서버 공개 NAT
set rulebase nat rules WEB1 from untrust to untrust source any destination 203.0.113.5 service service-https
set rulebase nat rules WEB1 destination-translation translated-address 10.10.30.5
set rulebase security rules WEB1-IN from untrust to dmz source any destination 203.0.113.5 application [ web-browsing ssl ] service application-default action allow
경로
set network virtual-router default routing-table ip static-route DEF destination 0.0.0.0/0 nexthop ip-address 203.0.113.1 interface ethernet1/1
순서
move rulebase security rules SALES-OUT top
commit
서버 공개 정책은 목적지 주소는 변환 전(공인 IP), 목적지 존은 변환 뒤(실제 서버가 있는 존)로 적습니다.

## q-cp | Check Point 명령어 모음 | check point 체크포인트 gaia 명령어 cphaprob fw ctl cpstat clish expert 확인 |
Gaia (clish):
show version all
show interfaces all
show route
set static-route 10.20.0.0/16 nexthop gateway address 10.1.1.2 on
save config
expert 화면
cphaprob stat :: 이중화 상태 (Active/Standby)
cphaprob -a if :: 감시 인터페이스
clusterXL_admin down :: 이 장비를 대기로 넘기기. 끝나면 clusterXL_admin up
fw stat :: 설치된 정책 이름과 시각
fw ctl zdebug + drop | grep 10.10.20.55 :: 버린 이유 실시간. 부하가 있으니 짧게
fw monitor -e "accept host(10.10.20.55);" :: 패킷 지나는 지점
fw tab -t connections -s :: 세션 수
cpview :: CPU, 메모리, 트래픽을 한 화면에
cpstat os -f all
cpwd_admin list :: 프로세스 상태
cpinfo -y all :: 설치된 패치
vpn tu :: 터널 보기와 초기화
tcpdump -nni eth0 host 10.10.20.55
정책을 바꾸면 SmartConsole 에서 Publish 하고 Install Policy 까지 해야 적용됩니다.

## q-extreme | Extreme EXOS 명령어 모음 | extreme exos 익스트림 명령어 모음 vlan add ports tagged show ports sharing configure save 확인 |
설정
create vlan SALES tag 10
configure vlan SALES add ports 1-20 untagged
configure vlan SALES add ports 47,48 tagged
configure vlan SALES ipaddress 10.10.10.2/24
enable ipforwarding vlan SALES
enable sharing 47 grouping 47,48 algorithm address-based L3 lacp :: LAG. 47 이 대표 포트
configure iproute add default 10.10.10.1
disable ports 5
save configuration
보기
show vlan
show ports no-refresh
show ports 5 information detail
show ports rxerrors no-refresh
show ports 5 transceiver information detail
show sharing
show fdb :: MAC 표
show iparp
show iproute
show lldp neighbors
show ospf neighbor
show power
show fans
show temperature
show log
show switch :: 버전, 가동 시간, 부팅 이미지
show configuration vlan
포트를 다른 VLAN 의 untagged 로 넣으려면 먼저 configure vlan Default delete ports 5 로 빼야 합니다.

## q-piolink | 국산 스위치 명령어 읽는 법 (유비쿼스, 다산, 파이오링크) | 국산 스위치 유비쿼스 다산 파이오링크 명령어 show running-config show interface vlan 확인 cisco 비슷 |
유비쿼스와 다산 L2/L3 스위치는 대체로 Cisco IOS 와 비슷한 명령을 쓰고, 모델과 OS 버전에 따라 다릅니다.
먼저 넣어 볼 것
enable
show version
show running-config
show interface status (또는 show port status)
show vlan (또는 show vlan brief)
show mac address-table (또는 show mac)
show ip route
show logging (또는 show syslog)
? 를 누르면 지금 쓸 수 있는 명령이 나옵니다. show ? 로 목록부터 봅니다.
저장
write memory (또는 copy running-config startup-config)
주의
VLAN 을 포트에 넣는 방식이 switchport 형과 bridge 형으로 갈립니다. show running-config 에서 이미 쓰는 포트의 설정을 그대로 본뜨는 것이 가장 안전합니다.
VLAN 1 과 관리 VLAN 을 지우거나 바꾸면 원격 접속이 끊깁니다.
운영 장비에서 처음 보는 명령은 제조사 매뉴얼이나 기술 지원에 확인하고 넣습니다.

## q-l4 | L4 스위치(로드밸런서) 공통 확인 명령어 | l4 로드밸런서 명령어 slb real server vip 상태 확인 f5 tmsh alteon a10 netscaler 파이오링크 비교 |
F5 BIG-IP (tmsh):
show ltm virtual :: VIP 상태와 연결 수
show ltm pool WEB-POOL members :: 서버 상태
show sys failover
modify ltm pool WEB-POOL members modify { 10.10.30.5:443 { session user-disabled } } :: 새 연결 막기
Alteon:
/info/slb/real :: 서버 상태
/info/slb/virt :: VIP
/oper/slb/dis 3 :: 3번 서버 빼기
A10:
show slb virtual-server
show slb service-group
show slb server
NetScaler:
show lb vserver
show serviceGroup
disable server WEB1 -delay 60 :: 60초에 걸쳐 빼기
Piolink PAS-K:
show slb
show real
작업 순서
1. 새 연결만 막고(disable, drain) 기존 연결이 줄기를 기다립니다.
2. 서버 작업을 합니다.
3. 상태 검사가 정상인지 보고 다시 넣습니다.
4. 접속 시험은 VIP 와 서버 실제 IP 둘 다 합니다.

## q-brocade | Brocade FC 스위치 명령어 모음 | brocade 브로케이드 san 스위치 fc 명령어 switchshow zoneshow cfgshow porterrshow alicreate cfgenable fabric os |
보기
switchshow :: 포트 상태와 붙은 WWPN
fabricshow :: 패브릭의 스위치
nsshow :: 이 스위치의 장치
porterrshow :: 포트별 에러. crc err, enc out, loss sync 가 느는지
sfpshow 5 :: 광 세기
cfgshow :: 존 전체
cfgactvshow :: 적용 중인 존
errdump :: 로그
firmwareshow
switchstatusshow :: 상태 요약
존 추가
alicreate "ESX01_A", "20:00:00:25:b5:aa:00:01"
zonecreate "ESX01_STO1", "ESX01_A; STO1_CTA"
cfgadd "FAB_A", "ESX01_STO1"
cfgsave
cfgenable "FAB_A"
정리
portdisable 5
portenable 5
statsclear :: 에러 숫자 지우고 다시 보기
supportsave :: 기술 지원 자료
configupload :: 설정 백업
cfgenable 은 패브릭 전체의 존을 바꿉니다. 하기 전에 cfgactvshow 결과를 저장하고, 두 관리자가 동시에 하지 않습니다.
