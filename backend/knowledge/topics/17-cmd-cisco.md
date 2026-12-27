## q-bgp | BGP 명령어 모음 (Cisco IOS) | bgp 명령어 show ip bgp summary neighbors advertised-routes received-routes clear ip bgp soft router bgp neighbor remote-as update-source next-hop-self 확인 명령 |
확인
show ip bgp summary :: 이웃 상태. 마지막 칸이 숫자면 정상(받은 경로 수), Idle 이나 Active 면 안 맺어진 것
show ip bgp :: BGP 표 전체. *> 가 최적 경로
show ip bgp 203.0.113.0/24 :: 한 경로의 속성과 최적으로 뽑힌 이유
show ip bgp neighbors 198.51.100.1 :: 이웃 상세, 끊긴 이유, 타이머
show ip bgp neighbors 198.51.100.1 advertised-routes :: 내가 보낸 경로
show ip bgp neighbors 198.51.100.1 routes :: 받아서 쓰는 경로
show ip route bgp :: 라우팅 테이블에 올라간 BGP 경로
설정
router bgp 65010
 neighbor 198.51.100.1 remote-as 64500
 neighbor 10.0.0.2 remote-as 65010
 neighbor 10.0.0.2 update-source Loopback0
 address-family ipv4
  network 203.0.113.0 mask 255.255.255.0
  neighbor 10.0.0.2 next-hop-self
적용과 초기화
clear ip bgp 198.51.100.1 soft :: 정책을 바꾼 뒤 세션을 끊지 않고 다시 적용
clear ip bgp 198.51.100.1 :: 세션을 끊고 다시 맺음. 통신이 끊기므로 작업 시간에만
eBGP 는 상대 AS 번호가 나와 다르고, iBGP 는 같습니다.

## q-ospf | OSPF 명령어 모음 (Cisco IOS) | ospf 명령어 show ip ospf neighbor interface brief database clear ip ospf process router ospf network area passive cost priority 확인 명령 |
확인
show ip ospf neighbor :: 이웃 상태. FULL 이 정상, 브로드캐스트 망에서 DROTHER 끼리는 2WAY 가 정상
show ip ospf interface brief :: OSPF 가 켜진 인터페이스, 영역, 비용
show ip ospf interface Gi1/0/1 :: hello/dead 시간, 네트워크 타입, 인증, 이웃 수
show ip route ospf :: OSPF 로 배운 경로 (O, O IA, O E1/E2)
show ip ospf database :: LSA 목록
show ip protocols :: 라우터 ID, 광고 범위, passive 목록
설정
router ospf 1
 router-id 10.255.0.1
 network 10.10.0.0 0.0.255.255 area 0
 passive-interface default
 no passive-interface Gi1/0/1
interface Gi1/0/1
 ip ospf network point-to-point
 ip ospf cost 10
초기화
clear ip ospf process :: 이웃을 모두 끊고 다시 맺음. 라우터 ID 를 바꾼 뒤 필요. 업무 시간에는 쓰지 않음
debug ip ospf adj :: 이웃이 안 맺어지는 이유. 끝나면 undebug all

## q-eigrp | EIGRP 명령어 모음 (Cisco IOS) | eigrp 명령어 show ip eigrp neighbors topology interfaces router eigrp network no auto-summary 확인 |
확인
show ip eigrp neighbors :: 이웃과 유지 시간, Q 칸은 0 이 정상
show ip eigrp topology :: 최적 경로(successor)와 예비 경로(feasible successor)
show ip eigrp topology all-links :: 조건을 못 채운 경로까지
show ip eigrp interfaces :: EIGRP 가 켜진 인터페이스
show ip route eigrp :: D 는 내부, D EX 는 재분배된 외부 경로
설정
router eigrp 100
 network 10.0.0.0 0.255.255.255
 passive-interface default
 no passive-interface Gi1/0/1
 eigrp router-id 10.255.0.1
 no auto-summary
이웃 조건: AS 번호, K 값, 인증이 같고 같은 대역이어야 합니다. hello 시간은 달라도 맺어집니다.

## q-route | 정적 경로와 라우팅 확인 명령어 (Cisco IOS) | ip route 정적 경로 static route 기본 경로 default gateway show ip route show ip cef 라우팅 테이블 라우팅 명령어 null0 floating 추가 삭제 디폴트 라우트 기본 경로 넣는 법 추가 스태틱 |
설정
ip route 10.20.0.0 255.255.0.0 10.1.1.2 :: 정적 경로
ip route 0.0.0.0 0.0.0.0 203.0.113.1 :: 기본 경로
ip route 0.0.0.0 0.0.0.0 198.51.100.1 250 :: 예비 경로. 주 경로가 사라질 때만 쓰임
ip route 10.0.0.0 255.0.0.0 Null0 :: 없는 대역으로 가는 패킷을 버려 루프 방지
no ip route 10.20.0.0 255.255.0.0 10.1.1.2 :: 삭제
ip default-gateway 10.99.0.1 :: 라우팅을 하지 않는 L2 스위치의 게이트웨이. ip routing 을 켜면 무시됨
확인
show ip route :: 전체. S 정적, C 직접 연결, O OSPF, B BGP, D EIGRP, * 기본 경로
show ip route 10.20.1.5 :: 그 주소로 갈 때 쓰는 경로
show ip cef 10.20.1.5 :: 실제로 나가는 인터페이스와 다음 홉
show ip route summary :: 종류별 경로 수
traceroute 10.20.1.5 source Vlan10 :: 출발지를 정해 경로 확인

## q-vlan | VLAN 과 트렁크 명령어 모음 (Cisco IOS) | vlan 명령어 show vlan brief show interfaces trunk switchport 만들기 삭제 추가 access trunk allowed native 확인 vlan 만드는 법 생성 번호 이름 |
확인
show vlan brief :: VLAN 과 소속 포트. 트렁크 포트는 여기에 안 나옴
show interfaces trunk :: 트렁크 포트, 허용 VLAN, 실제로 전달 중인 VLAN
show interfaces Gi1/0/5 switchport :: 한 포트의 모드, access VLAN, 음성 VLAN
show mac address-table vlan 20 :: 그 VLAN 에서 배운 MAC
설정
vlan 20
 name SALES
interface range Gi1/0/1 - 24
 switchport mode access
 switchport access vlan 20
interface Te1/1/1
 switchport mode trunk
 switchport trunk allowed vlan 10,20,99
 switchport trunk native vlan 999
더하고 빼기
switchport trunk allowed vlan add 30 :: 추가. add 를 빼면 나머지가 모두 지워짐
switchport trunk allowed vlan remove 30 :: 제거
no vlan 20 :: VLAN 삭제. 그 VLAN 의 access 포트는 통신이 끊김
default interface Gi1/0/5 :: 포트 설정을 처음 상태로

## q-stp | STP 명령어 모음 (Cisco IOS) | stp spanning-tree 명령어 show spanning-tree root priority portfast bpduguard blockedports detail 확인 루트 루트 브리지 확인 명령 |
확인
show spanning-tree vlan 10 :: 루트 여부, 포트 역할(Root/Desg/Altn)과 상태(FWD/BLK)
show spanning-tree root :: VLAN 마다 루트가 누구이고 어느 포트로 가는지
show spanning-tree blockedports :: 막아 둔 포트 목록
show spanning-tree detail | include ieee|occurr|from|is exec :: 토폴로지 변경 횟수와 어느 포트에서 왔는지
show spanning-tree inconsistentports :: 보호 기능이 막은 포트
show errdisable recovery :: 자동 복구 설정
설정
spanning-tree mode rapid-pvst
spanning-tree vlan 1-4094 priority 4096
spanning-tree portfast default
spanning-tree portfast bpduguard default
interface Te1/1/1
 spanning-tree guard root
priority 는 4096 단위이고 작을수록 루트가 됩니다. 코어 1번을 4096, 2번을 8192 로 정해 둡니다. portfast 는 단말 포트에만 씁니다.

## q-channel | EtherChannel 명령어 모음 (Cisco IOS) | etherchannel port-channel 포트채널 이더채널 lacp 명령어 show etherchannel summary channel-group mode active 확인 |
확인
show etherchannel summary :: (SU) 가 정상 L2, (RU) 가 정상 L3, 포트 옆 (P) 가 묶인 것, (s) (I) (D) 는 빠진 것
show lacp neighbor :: 상대 장비 정보. 비어 있으면 상대가 LACP 를 안 보냄
show interfaces Port-channel1 :: 합쳐진 대역폭과 상태
show etherchannel load-balance :: 부하 분산 기준
설정
interface range Te1/1/1 - 2
 channel-group 1 mode active
interface Port-channel1
 switchport mode trunk
 switchport trunk allowed vlan 10,20
port-channel load-balance src-dst-ip
양쪽 포트의 속도, 모드, 허용 VLAN 이 같아야 묶입니다. LACP 는 한쪽 이상이 active 여야 하고, mode on 은 상대도 on 일 때만 됩니다. 묶은 뒤에는 VLAN 설정을 Port-channel 에서 바꿉니다.

## q-fhrp | HSRP, VRRP 명령어 모음 (Cisco IOS) | hsrp vrrp glbp 명령어 show standby brief show vrrp brief standby ip priority preempt track 게이트웨이 이중화 확인 |
확인
show standby brief :: 그룹마다 Active/Standby 장비와 가상 IP
show standby Vlan10 :: 우선순위, preempt, 추적 상태, 마지막 전환 시각
show vrrp brief :: VRRP 상태 (Master/Backup)
show track :: 추적 대상이 살아 있는지
HSRP 설정
interface Vlan10
 ip address 10.10.10.2 255.255.255.0
 standby version 2
 standby 10 ip 10.10.10.1
 standby 10 priority 110
 standby 10 preempt delay minimum 60
 standby 10 track 1 decrement 20
VRRP 설정
interface Vlan10
 vrrp 10 ip 10.10.10.1
 vrrp 10 priority 110
우선순위가 큰 쪽이 Active 입니다. HSRP 는 preempt 를 넣어야 원래 장비로 돌아오고, VRRP 는 기본으로 돌아옵니다.

## q-acl | ACL 명령어 모음 (Cisco IOS) | acl access-list 명령어 ip access-list extended standard show access-lists 추가 삭제 순서 번호 sequence 적용 access-group 방화벽 중간에 한 줄 끼워넣기 |
설정
ip access-list extended SALES-IN
 10 permit tcp 10.10.20.0 0.0.0.255 host 10.10.30.5 eq 443
 20 permit udp 10.10.20.0 0.0.0.255 host 10.10.30.9 eq 53
 30 deny ip 10.10.20.0 0.0.0.255 10.10.0.0 0.0.255.255 log
 40 permit ip any any
interface Vlan20
 ip access-group SALES-IN in
고치기
ip access-list extended SALES-IN :: 들어간 뒤 25 permit … 처럼 번호를 주면 그 자리에 끼워 넣음
no 30 :: 30번 줄만 삭제
ip access-list resequence SALES-IN 10 10 :: 번호 다시 매기기
확인
show access-lists SALES-IN :: 줄마다 걸린 횟수(matches)
show ip interface Vlan20 | include access list :: 어디에 어느 방향으로 걸렸는지
위에서부터 보고 처음 맞는 줄에서 끝납니다. 마지막에는 보이지 않는 deny ip any any 가 있습니다. standard(1~99)는 출발지만, extended(100~199)는 목적지와 포트까지 봅니다.

## q-nat | NAT 명령어 모음 (Cisco IOS) | nat pat 명령어 show ip nat translations statistics clear ip nat translation inside outside overload static 포트포워딩 확인 |
확인
show ip nat translations :: 변환 목록. Inside local 이 사설, Inside global 이 공인
show ip nat statistics :: inside/outside 인터페이스, 변환 수, 풀 사용량
clear ip nat translation * :: 변환 표를 비움. 연결이 끊기므로 주의
debug ip nat :: 변환 과정 보기
인터넷 공유(PAT)
ip access-list standard INSIDE
 permit 10.10.0.0 0.0.255.255
ip nat inside source list INSIDE interface Gi0/0/0 overload
interface Gi0/0/0
 ip nat outside
interface Gi0/0/1
 ip nat inside
서버 공개
ip nat inside source static 10.10.30.5 203.0.113.5 :: 1:1
ip nat inside source static tcp 10.10.30.5 443 203.0.113.1 443 extendable :: 포트 포워딩
ip nat inside 와 outside 를 인터페이스에 빼먹는 실수가 가장 많습니다. VPN 으로 갈 대역은 NAT 대상에서 deny 로 뺍니다.

## q-dhcp | DHCP 명령어 모음 (Cisco IOS) | dhcp 명령어 ip dhcp pool excluded-address helper-address show ip dhcp binding conflict 릴레이 확인 |
서버
ip dhcp excluded-address 10.10.20.1 10.10.20.20
ip dhcp pool SALES
 network 10.10.20.0 255.255.255.0
 default-router 10.10.20.1
 dns-server 10.0.0.53
 lease 1
릴레이 (서버가 다른 대역에 있을 때 게이트웨이 장비에)
interface Vlan20
 ip helper-address 10.0.0.67
확인
show ip dhcp binding :: 나눠 준 주소와 MAC
show ip dhcp pool :: 남은 주소 수
show ip dhcp conflict :: 충돌로 빼 둔 주소
clear ip dhcp binding 10.10.20.55 :: 임대 하나 지우기
clear ip dhcp conflict * :: 충돌 목록 비우기
show ip dhcp snooping binding :: 스누핑 표
debug ip dhcp server packet :: 요청이 들어오는지

## q-intf | 인터페이스 확인 명령어 모음 (Cisco IOS) | interface 인터페이스 포트 명령어 show interfaces status show ip interface brief counters errors description shutdown speed duplex 포트 상태 켜기 끄기 포트 상태 보는 명령 포트 끄고 켜는 활성화 비활성화 sh int status |
확인
show ip interface brief :: IP 와 상태를 한눈에
show interfaces status :: 포트마다 연결, VLAN, 속도, 케이블 종류
show interfaces description :: 설명과 상태
show interfaces Gi1/0/5 :: 에러, 사용량, 마지막 입출력
show interfaces counters errors :: 전체 포트의 에러만
show interfaces transceiver detail :: 광모듈 수신 세기와 온도
show interfaces status err-disabled :: 장비가 막은 포트와 이유
clear counters Gi1/0/5 :: 숫자를 0 으로 하고 다시 지켜보기
test cable-diagnostics tdr interface Gi1/0/5 :: 구리선 단선 위치. 몇 초 뒤 show cable-diagnostics tdr interface Gi1/0/5
설정
interface Gi1/0/5
 description PC-3F-021
 no shutdown
interface Gi1/0/6
 shutdown
no switchport :: L3 포트로 바꿈. 그다음 ip address 를 넣음

## q-mac | MAC, ARP 로 단말 위치 찾는 명령어 (Cisco IOS) | mac arp 단말 위치 찾기 명령어 show mac address-table show ip arp 어느 포트 pc 찾기 추적 clear arp 이 ip 어느 포트 꽂혀 있는지 맥 주소로 찾기 |
1. 게이트웨이(L3) 장비에서 IP 의 MAC 을 찾습니다.
show ip arp 10.10.20.55 :: IP → MAC
show ip arp vrf MGMT :: VRF 안의 ARP
2. 스위치에서 MAC 이 어느 포트에 있는지 봅니다.
show mac address-table address 0050.56aa.0021 :: MAC → 포트
3. 포트가 업링크면 옆 스위치로 옮겨 가서 2번을 되풀이합니다.
show cdp neighbors Te1/1/1 detail :: 그 포트에 붙은 장비 이름과 IP
show lldp neighbors detail :: 타사 장비일 때
그 밖에
show mac address-table count :: MAC 수와 남은 자리
show mac address-table dynamic interface Gi1/0/5 :: 한 포트에 붙은 MAC 전부
clear ip arp 10.10.20.55 :: ARP 하나 지우기
clear mac address-table dynamic interface Gi1/0/5 :: 포트의 MAC 지우기
MAC 이 안 나오면 단말이 잠들었거나 5분(기본) 동안 통신이 없는 것입니다. ping 을 한 번 보내고 다시 봅니다.

## q-basic | Cisco 스위치, 라우터 기본 명령어 모음 | 기본 명령어 모음 show version running-config enable configure terminal write memory copy hostname 저장 재부팅 reload 초보 입문 자주 쓰는 시스코 cisco 명령어 모음 설정 저장하는 명령 시리얼 번호 |
들어가고 나오기
enable :: 관리자 모드(#)
configure terminal :: 설정 모드
end :: 설정 모드에서 한 번에 나오기 (Ctrl+Z 와 같음)
do show ip interface brief :: 설정 모드에서 show 쓰기
보기
show version :: OS 버전, 가동 시간, 모델, 시리얼
show running-config :: 지금 도는 설정
show running-config interface Gi1/0/5 :: 한 포트만
show running-config | section router bgp :: 한 덩어리만
show startup-config :: 재시작하면 읽는 설정
show inventory :: 부품과 시리얼
show logging :: 장비 로그
show clock :: 시각
저장과 재시작
write memory :: 저장 (copy running-config startup-config 와 같음)
reload in 10 :: 10분 뒤 재시작. 원격 작업 안전장치. reload cancel 로 취소
화면
terminal length 0 :: 끊지 않고 끝까지 출력
terminal monitor :: SSH 화면에 로그 보기

## q-filter | show 출력 걸러 보기 (Cisco IOS) | 파이프 include exclude begin section count redirect 출력 필터 grep 걸러 찾기 검색 저장 특정 단어만 보기 or 조건 여러 개 결과에서 |
show running-config | include ^interface|ip address :: 두 낱말 중 하나가 든 줄
show ip interface brief | exclude unassigned :: 그 말이 든 줄은 빼고
show running-config | begin router ospf :: 그 줄부터 끝까지
show running-config | section interface Vlan :: 덩어리째
show interfaces | include line protocol|input errors|CRC :: 포트와 에러만
show ip route | count O :: 줄 수 세기
show tech-support | redirect flash:tech.txt :: 화면 대신 파일로
show processes cpu sorted | exclude 0.00 :: CPU 를 쓰는 것만
대소문자를 구분합니다. | 는 '또는', ^ 는 줄 시작, $ 는 줄 끝, 점(.)은 아무 글자 하나입니다. 점을 그대로 찾으려면 \. 로 씁니다. 긴 출력 중에 / 를 치고 글자를 넣으면 그 자리로 갑니다.

## q-snmp | SNMP 명령어 모음 (Cisco IOS) | snmp 명령어 snmp-server community user group host trap show snmp v3 view 확인 |
v3 (권장)
snmp-server view ALL iso included
snmp-server group MON v3 priv read ALL access MGMT-ACL
snmp-server user monuser MON v3 auth sha <인증키> priv aes 128 <암호키>
v2c (읽기 전용)
snmp-server community <문자열> RO MGMT-ACL
트랩
snmp-server enable traps
snmp-server host 10.0.0.9 version 3 priv monuser
snmp-server source-interface traps Loopback0
확인
show snmp :: 받은 요청 수, 틀린 커뮤니티 수
show snmp user :: v3 사용자. running-config 에는 나오지 않음
show snmp group :: 그룹과 권한
show snmp engineID :: 엔진 ID. 바뀌면 v3 사용자를 다시 만들어야 함
show snmp mib ifmib ifindex :: 포트별 ifIndex 번호

## q-ntplog | NTP, 로그, 시각 명령어 모음 (Cisco IOS) | ntp logging syslog clock 명령어 ntp server logging host show ntp associations status 시간 설정 로그 서버 timezone 로그 서버로 보내는 명령 |
시각
clock timezone KST 9 0
ntp server 10.0.0.5 prefer
ntp server 10.0.0.6
ntp source Loopback0
service timestamps log datetime msec localtime show-timezone
clock set 14:30:00 27 December 2026 :: 직접 맞추기 (설정 모드가 아닌 # 에서)
show ntp status :: Clock is synchronized 가 정상
show ntp associations :: * 가 지금 쓰는 서버, reach 377 이 정상
로그
logging host 10.0.0.9
logging trap informational
logging source-interface Loopback0
logging buffered 64000 informational
show logging :: 장비에 남은 로그와 서버 설정
show logging | include %LINK|%LINEPROTO :: 포트 관련만
clear logging :: 장비 안 로그 비우기
NTP 는 시각이 많이 틀리면 맞추는 데 오래 걸리므로 clock set 으로 먼저 비슷하게 맞춥니다.

## q-mgmt | 계정, SSH, 원격 접속 명령어 모음 (Cisco IOS) | ssh 계정 비밀번호 username enable secret line vty login local transport input 원격 접속 명령어 crypto key 사용자 추가 삭제 접속자 지금 누가 접속해 있는지 접속 중인 사람 |
hostname SW-3F-01
ip domain-name corp.local
crypto key generate rsa modulus 2048
ip ssh version 2
username netadmin privilege 15 algorithm-type scrypt secret <비밀번호>
enable algorithm-type scrypt secret <비밀번호>
line vty 0 15
 login local
 transport input ssh
 exec-timeout 10 0
 access-class MGMT-ACL in
확인과 정리
show ip ssh :: 버전과 켜짐 여부
show users :: 지금 접속한 사람
show ssh :: SSH 세션
clear line vty 2 :: 접속 끊기
no username olduser :: 계정 삭제
username netadmin algorithm-type scrypt secret <새 비밀번호> :: 비밀번호 변경
aaa new-model 을 쓰는 장비에서는 login local 대신 aaa authentication login default local 이 적용됩니다.

## q-aaa | AAA, TACACS+, RADIUS 명령어 모음 (Cisco IOS) | aaa tacacs radius 명령어 aaa new-model authentication authorization accounting test aaa server group 확인 |
aaa new-model
tacacs server ISE1
 address ipv4 10.0.0.21
 key <공유키>
aaa group server tacacs+ TAC
 server name ISE1
aaa authentication login default group TAC local
aaa authorization exec default group TAC local if-authenticated
aaa authorization commands 15 default group TAC local if-authenticated
aaa accounting exec default start-stop group TAC
aaa accounting commands 15 default start-stop group TAC
RADIUS 서버
radius server ISE1
 address ipv4 10.0.0.21 auth-port 1812 acct-port 1813
 key <공유키>
확인
test aaa group TAC netadmin <비밀번호> legacy :: 서버 응답 시험
show aaa servers :: 서버 상태와 요청, 실패 수
show tacacs :: TACACS+ 통신 상태
debug aaa authentication :: 로그인 과정
끝에 local 을 꼭 넣어 서버가 죽어도 로컬 계정으로 들어갈 수 있게 합니다. 설정하는 동안 창 하나를 닫지 말고 다른 창으로 시험합니다.

## q-qos | QoS 명령어 모음 (Cisco IOS) | qos 명령어 class-map policy-map service-policy show policy-map interface priority bandwidth shape police dscp 확인 |
설정 뼈대
class-map match-any VOICE
 match dscp ef
class-map match-any BIZ
 match access-group name BIZ-ACL
policy-map WAN-OUT
 class VOICE
  priority percent 20
 class BIZ
  bandwidth percent 40
 class class-default
  fair-queue
policy-map SHAPE-100M
 class class-default
  shape average 100000000
  service-policy WAN-OUT
interface Gi0/0/0
 service-policy output SHAPE-100M
확인
show policy-map interface Gi0/0/0 :: 클래스마다 지나간 양과 버린 양
show class-map :: 분류 조건
show policy-map :: 정책 내용
show platform hardware fed switch active qos queue stats interface Gi1/0/5 :: Catalyst 9000 큐별 드롭
priority 는 우선 처리하되 막힐 때는 그 양까지만, bandwidth 는 최소 보장, shape 는 넘치면 잠시 쌓아 둠, police 는 넘치면 버립니다.

## q-ipsec | IPsec VPN 명령어 모음 (Cisco IOS) | ipsec ikev2 vpn 명령어 show crypto ikev2 sa show crypto ipsec sa isakmp clear crypto debug 터널 확인 |
1단계
show crypto ikev2 sa :: READY 가 정상
show crypto ikev2 sa detailed :: 암호 방식, 남은 시간, 상대 ID
show crypto isakmp sa :: IKEv1. QM_IDLE 이 정상
2단계
show crypto ipsec sa :: encaps(보낸 수)와 decaps(받은 수)가 함께 늘어야 정상
show crypto session detail :: 상태와 가동 시간을 한눈에
show crypto map :: crypto map 내용과 상대
초기화
clear crypto sa peer 198.51.100.2 :: 2단계만 다시
clear crypto ikev2 sa remote 198.51.100.2 :: 1단계부터 다시 (IKEv1 은 clear crypto isakmp)
디버그
debug crypto condition peer ipv4 198.51.100.2 :: 상대를 하나로 좁히고
debug crypto ikev2 :: 그다음 켬. 끝나면 undebug all
encaps 만 늘면 상대가 답을 안 보내거나 돌아오는 경로가 없는 것이고, 둘 다 0 이면 트래픽이 터널로 안 들어가는 것입니다(라우팅, ACL, NAT 확인).

## q-tunnel | GRE, DMVPN, 터널 명령어 모음 (Cisco IOS) | gre tunnel dmvpn nhrp 터널 명령어 show dmvpn show ip nhrp tunnel source destination mode keepalive mtu 확인 |
GRE:
interface Tunnel0
 ip address 10.255.1.1 255.255.255.252
 tunnel source Gi0/0/0
 tunnel destination 198.51.100.2
 ip mtu 1400
 ip tcp adjust-mss 1360
 keepalive 10 3
확인
show interfaces Tunnel0 :: 상태와 출발지, 목적지
show ip interface brief | include Tunnel :: 터널 상태만
show dmvpn :: 스포크마다 UP 인지, 공인 IP 와 터널 IP
show dmvpn detail :: 암호화 상태까지
show ip nhrp :: 터널 IP 와 공인 IP 대응표
show ip nhrp nhs detail :: 스포크에서 허브 등록 상태 (E, R 이 정상)
clear dmvpn session :: 세션 다시 맺기
터널이 up/down 이면 목적지까지 가는 경로가 없거나 keepalive 가 실패한 것입니다. 터널 목적지로 가는 경로를 터널 안에서 배우면 계속 끊겼다 붙습니다(재귀 라우팅).

## q-vrf | VRF 명령어 모음 (Cisco IOS) | vrf 명령어 vrf definition forwarding show vrf show ip route vrf ping vrf rd route-target 망분리 |
vrf definition CUST-A
 rd 65010:10
 address-family ipv4
interface Vlan10
 vrf forwarding CUST-A
 ip address 10.10.10.1 255.255.255.0
ip route vrf CUST-A 0.0.0.0 0.0.0.0 10.10.10.254
확인
show vrf :: VRF 와 소속 인터페이스
show ip route vrf CUST-A :: 그 VRF 의 경로
show ip arp vrf CUST-A :: ARP
ping vrf CUST-A 10.10.10.5 :: 그 VRF 에서 핑
traceroute vrf CUST-A 10.10.10.5
ssh -vrf CUST-A -l admin 10.10.10.5
show ip bgp vpnv4 vrf CUST-A :: MPLS VPN 경로
vrf forwarding 을 넣으면 인터페이스의 IP 가 지워집니다. 원격으로 작업하는 인터페이스라면 접속이 끊기므로 IP 를 바로 다시 넣을 수 있을 때만 합니다.

## q-ipv6 | IPv6 명령어 모음 (Cisco IOS) | ipv6 명령어 ipv6 unicast-routing address show ipv6 interface brief route neighbors ospfv3 ping ipv6 |
ipv6 unicast-routing
interface Vlan10
 ipv6 address 2001:db8:10::1/64
 ipv6 address fe80::1 link-local
 ipv6 enable
ipv6 route ::/0 2001:db8:ffff::1
확인
show ipv6 interface brief :: 주소와 상태
show ipv6 route :: 경로
show ipv6 neighbors :: ARP 에 해당하는 표
show ipv6 routers :: 받은 라우터 광고(RA)
ping ipv6 2001:db8:10::5
OSPFv3:
router ospfv3 1
 router-id 10.255.0.1
interface Vlan10
 ospfv3 1 ipv6 area 0
show ospfv3 neighbor :: 이웃
서버 VLAN 처럼 자동 주소를 쓰지 않을 곳에는 ipv6 nd ra suppress all 로 광고를 끕니다.

## q-mcast | 멀티캐스트 명령어 모음 (Cisco IOS) | multicast 멀티캐스트 igmp pim 명령어 show ip mroute show ip igmp groups snooping rp mapping 확인 |
설정
ip multicast-routing
ip pim rp-address 10.255.0.10
interface Vlan10
 ip pim sparse-mode
확인
show ip igmp groups :: 받겠다고 한 그룹과 단말
show ip mroute 239.1.1.1 :: 들어오는 쪽(Incoming)과 나가는 쪽(Outgoing). 나가는 쪽이 Null 이면 받는 쪽이 없는 것
show ip pim neighbor :: PIM 이웃
show ip pim rp mapping :: RP 가 누구인지
show ip rpf 10.10.30.5 :: 보내는 서버로 돌아가는 경로. 여기 인터페이스와 실제로 들어오는 곳이 다르면 버려짐
show ip igmp snooping groups :: 스위치가 어느 포트로 보내는지
show ip igmp snooping mrouter :: 라우터가 있는 포트
같은 VLAN 안에서만 쓰는데 라우터가 없으면 ip igmp snooping querier 를 켭니다. ip multicast-routing 은 일부 장비에서 distributed 를 붙입니다.

## q-mpls | MPLS 명령어 모음 (Cisco IOS) | mpls ldp vpnv4 l3vpn 명령어 show mpls ldp neighbor forwarding-table show bgp vpnv4 mpls ip 확인 |
mpls ip
mpls ldp router-id Loopback0 force
interface Gi0/0/1
 mpls ip
확인
show mpls interfaces :: MPLS 가 켜진 인터페이스
show mpls ldp neighbor :: LDP 이웃. State: Oper 가 정상
show mpls ldp discovery :: 이웃을 찾는 단계
show mpls forwarding-table :: 라벨 교환 표
show bgp vpnv4 unicast all summary :: PE 끼리의 VPN 경로 교환 상태
show ip route vrf CUST-A :: 고객 경로
show bgp vpnv4 unicast vrf CUST-A labels :: 경로마다 붙은 라벨
ping mpls ipv4 10.255.0.2/32 :: 라벨 경로가 이어지는지
traceroute mpls ipv4 10.255.0.2/32
라벨이 붙으면 패킷이 4바이트씩 커집니다. 코어 구간 MTU 를 1508 이상(보통 9000대)으로 맞춥니다.

## q-ipsla | IP SLA 와 track 명령어 모음 (Cisco IOS) | ip sla track 명령어 icmp-echo schedule show ip sla statistics show track 회선 감시 |
ip sla 1
 icmp-echo 8.8.8.8 source-interface Gi0/0/0
 threshold 1000
 timeout 2000
 frequency 5
ip sla schedule 1 life forever start-time now
track 1 ip sla 1 reachability
 delay down 10 up 30
ip route 0.0.0.0 0.0.0.0 203.0.113.1 track 1
ip route 0.0.0.0 0.0.0.0 198.51.100.1 250
확인
show ip sla statistics :: 성공, 실패 횟수와 응답 시간
show ip sla configuration :: 설정 내용
show track brief :: Up/Down
show ip route static :: 지금 쓰는 경로
감시 대상으로 가는 경로가 주 회선에 묶여 있어야 합니다. 그렇지 않으면 예비 회선으로 넘어간 뒤 핑이 다시 성공해서 왔다 갔다 합니다. ip route 8.8.8.8 255.255.255.255 203.0.113.1 을 함께 넣습니다.

## q-l2sec | L2 보안 명령어 모음: Port Security, DHCP Snooping, DAI (Cisco IOS) | port-security dhcp snooping arp inspection ip source guard 명령어 show port-security 확인 err-disabled 풀기 포트 시큐리티 명령 |
Port Security:
interface Gi1/0/5
 switchport port-security
 switchport port-security maximum 2
 switchport port-security mac-address sticky
 switchport port-security violation restrict
show port-security interface Gi1/0/5 :: 위반 횟수와 마지막 MAC
clear port-security sticky interface Gi1/0/5 :: 기억한 MAC 지우기 (PC 를 바꿨을 때)
DHCP Snooping 과 DAI
ip dhcp snooping
ip dhcp snooping vlan 10,20
no ip dhcp snooping information option
ip arp inspection vlan 10,20
interface Te1/1/1
 ip dhcp snooping trust
 ip arp inspection trust
show ip dhcp snooping binding :: IP, MAC, 포트 표
show ip arp inspection statistics :: 버린 ARP 수
고정 IP 단말이 있는 VLAN 에 DAI 를 켜면 그 단말이 끊깁니다. arp access-list 로 먼저 등록합니다. 막힌 포트는 shutdown, no shutdown 으로 풉니다.

## q-dot1x | 802.1X 명령어 모음 (Cisco IOS) | 802.1x dot1x mab 명령어 show authentication sessions show access-session details clear 인증 확인 |
show authentication sessions :: 포트마다 인증 상태
show authentication sessions interface Gi1/0/5 details :: 사용자, 방식(dot1x/mab), 받은 VLAN 과 ACL, 실패 이유 (IBNS 2.0 은 show access-session)
clear authentication sessions interface Gi1/0/5 :: 다시 인증
show dot1x all summary :: 802.1X 가 켜진 포트
show aaa servers | include host|State :: RADIUS 서버가 살아 있는지
show mab all summary :: MAC 인증 상태
포트 설정에서 볼 것
show derived-config interface Gi1/0/5 :: 템플릿과 서버가 준 설정까지 합쳐서
임시로 풀기
interface Gi1/0/5
 authentication open
authentication open 은 인증에 실패해도 통신을 허용합니다. 급할 때 원인을 찾는 동안만 씁니다. Status 가 Unauthorized 이고 방식이 mab 이면 단말이 802.1X 로 답하지 않은 것입니다.

## q-hw | 하드웨어 상태 확인 명령어 (Cisco IOS) | 하드웨어 전원 팬 온도 메모리 cpu 플래시 명령어 show environment show inventory show platform show processes memory poe 상태 점검 시리얼 번호 전원 팬 온도 확인 명령 cpu 메모리 사용률 |
show environment all :: 전원, 팬, 온도
show inventory :: 부품 번호와 시리얼
show platform :: 모듈 상태 (라우터, 섀시형)
show switch :: 스택 멤버와 역할
show switch stack-ports summary :: 스택 케이블
show processes cpu sorted :: CPU 를 많이 쓰는 순서
show processes cpu history :: 60초, 60분, 72시간 그래프
show processes memory sorted :: 메모리
show platform resources :: IOS-XE 의 CPU, 메모리, 저장 공간
show power inline :: PoE 포트별 사용량
show power inline Gi1/0/5 detail
dir flash: :: 저장 공간과 파일
show file systems :: 저장 장치 목록
show version | include uptime|reason|restarted :: 가동 시간과 마지막 재시작 이유
show diagnostic result switch all :: 자체 진단 결과

## q-os | OS 업그레이드와 파일 명령어 모음 (Cisco IOS-XE) | os 업그레이드 업데이트 명령어 copy tftp scp ftp usb flash install add file activate commit boot system verify md5 delete |
파일 옮기기
copy scp://admin@10.0.0.9/cat9k_iosxe.17.12.04.SPA.bin flash: :: 서버에서 받기 (ftp, tftp, usbflash0 도 됨)
copy running-config tftp://10.0.0.9/SW1.cfg :: 설정 백업
verify /md5 flash:cat9k_iosxe.17.12.04.SPA.bin :: 제조사 값과 비교
dir flash: :: 남은 공간
install 모드 (Catalyst 9000)
install remove inactive :: 안 쓰는 옛 파일 정리
install add file flash:cat9k_iosxe.17.12.04.SPA.bin activate commit :: 설치하고 재시작
show install summary :: C 가 확정된 버전
install rollback to committed :: 확정 전이면 되돌리기
bundle 모드와 옛 장비
boot system flash:c2960x-universalk9-mz.152-7.E9.bin
write memory
reload
show boot :: 다음에 부팅할 파일
작업 전에 설정 백업, 남은 공간, 호환 버전, 콘솔 접속을 확인합니다. 스택은 모든 멤버가 함께 재시작합니다.

## q-debug | debug 안전하게 쓰는 법 (Cisco IOS) | debug undebug all 디버그 conditional 조건 access-list monitor capture 안전 cpu 부하 로그 디버그 끄는 켜는 명령어 |
순서
show processes cpu | include five :: 1. CPU 여유 확인 (70% 넘으면 하지 않음)
no logging console :: 2. 콘솔 출력 끄기. 느린 콘솔로 쏟아지면 장비가 멈출 수 있음
logging buffered 100000 debugging :: 3. 버퍼로 받기
debug ip packet 199 detail :: 4. ACL 199 로 좁혀서 켬. ACL 없이 켜지 않음
show logging :: 5. 결과 보기
undebug all :: 6. 반드시 끄기 (u all)
show debugging :: 켜진 것이 없는지 확인
조건을 거는 법
debug condition interface Gi0/0/1 :: 한 인터페이스만
debug crypto condition peer ipv4 198.51.100.2 :: VPN 상대 하나만
패킷 모양만 보면 될 때는 debug 대신 장비 안 캡처(monitor capture)를 쓰는 편이 안전합니다. debug all 은 어떤 경우에도 쓰지 않습니다.

## q-archive | 설정 백업, 비교, 되돌리기 명령어 (Cisco IOS) | 설정 백업 비교 archive config replace show archive config differences rollback configure revert 자동 저장 명령어 설정 비교하는 명령 달라진 점 |
자동 백업
archive
 path flash:backup/$h-$t
 maximum 14
 write-memory
 time-period 1440
비교
show archive :: 저장된 목록
show archive config differences nvram:startup-config system:running-config :: 저장한 것과 지금 것의 차이
show archive config differences flash:a.cfg flash:b.cfg
되돌리기
configure replace flash:backup/SW1-Dec-27 list :: 그 설정으로 통째로 바꿈
시간 제한을 걸고 작업
configure terminal revert timer 10 :: 10분 안에 확정하지 않으면 작업 전으로
configure confirm :: 확정
configure revert now :: 바로 되돌리기
revert timer 는 archive 가 켜져 있어야 됩니다. 원격 작업에서 접속이 끊겨도 스스로 돌아오므로 reload in 보다 통신 영향이 적습니다.

## q-stack | 스택 명령어 모음 (Catalyst 9000) | stack 스택 명령어 show switch priority renumber provision reload slot redundancy force-switchover stackwise 확인 |
show switch :: 멤버 번호, 역할(Active/Standby/Member), 우선순위, 상태(Ready 가 정상)
show switch stack-ports summary :: 케이블이 모두 OK 인지, 길이
show switch detail
show redundancy :: SSO 상태 (Standby hot 이 정상)
switch 1 priority 15 :: Active 로 만들 장비. 15 가 가장 높고 재시작 뒤 반영
switch 2 renumber 3 :: 번호 바꾸기. 그 멤버 재시작 필요
switch 3 provision c9300-48p :: 꽂기 전에 미리 설정
no switch 3 provision :: 뺀 장비의 설정 흔적 지우기
reload slot 2 :: 한 대만 재시작
redundancy force-switchover :: Active 를 넘김 (실제로 재시작함)
StackWise Virtual:
show stackwise-virtual :: 도메인과 스위치 번호
show stackwise-virtual link :: SVL 상태
show stackwise-virtual dual-active-detection :: 양쪽 Active 방지 링크

## q-span | SPAN, 패킷 캡처 명령어 (Cisco IOS) | span monitor session 미러링 패킷 캡처 monitor capture 명령어 export pcap 확인 포트미러링 |
SPAN (다른 포트로 복사)
monitor session 1 source interface Gi1/0/5 both
monitor session 1 destination interface Gi1/0/48
show monitor session 1
no monitor session 1 :: 끝나면 지움
장비 안에서 캡처
monitor capture CAP interface Gi1/0/5 both
monitor capture CAP match ipv4 host 10.10.20.55 any
monitor capture CAP buffer size 10
monitor capture CAP start
monitor capture CAP stop
show monitor capture CAP buffer brief :: 화면으로 보기
monitor capture CAP export location flash:cap.pcap :: Wireshark 용 파일로
no monitor capture CAP
목적지 포트에 꽂은 PC 는 일반 통신을 하지 못합니다. 원본이 여러 포트이거나 10G 이면 1G 목적지에서 넘쳐 버려집니다.

## q-netflow | NetFlow 명령어 모음 (Cisco IOS-XE) | netflow flexible flow record exporter monitor 명령어 show flow monitor cache top talkers 확인 | b_1718_nmgmt_9300_cg:262
flow record FR
 match ipv4 source address
 match ipv4 destination address
 match ipv4 protocol
 match transport source-port
 match transport destination-port
 collect counter bytes long
 collect counter packets long
flow exporter FE
 destination 10.0.0.9
 transport udp 2055
 source Loopback0
flow monitor FM
 record FR
 exporter FE
 cache timeout active 60
interface Gi0/0/0
 ip flow monitor FM input
 ip flow monitor FM output
확인
show flow monitor FM cache format table :: 지금 흐름
show flow monitor FM cache sort highest counter bytes long top 10 format table :: 많이 쓰는 순서
show flow exporter FE statistics :: 서버로 보낸 수와 실패
show flow interface :: 어디에 걸렸는지

## q-poe | PoE 명령어 모음 (Cisco IOS) | poe power inline 명령어 show power inline 전원 껐다 켜기 재부팅 ap 전화기 카메라 consumption static | b_1718_9300_cr:317
show power inline :: 포트별 상태, 쓰는 전력, 장비 종류, 남은 전력
show power inline Gi1/0/5 detail :: 요청한 값과 실제 값, 등급
interface Gi1/0/5
 power inline never :: 전원 끊기
 power inline auto :: 다시 주기
 power inline static max 30000 :: 30W 를 미리 확보 (mW)
 power inline four-pair forced :: UPOE 가 자동으로 안 될 때
멀리 있는 AP, 카메라, 전화기를 껐다 켤 때 power inline never 를 넣고 몇 초 뒤 power inline auto 로 되돌립니다. shutdown, no shutdown 으로도 전원이 끊겼다 들어옵니다.
상태 뜻: on 공급 중, off 장비 없음, faulty 배선이나 단말 이상, power-deny 남은 전력 부족.

## q-cdp | CDP, LLDP 이웃 확인 명령어 (Cisco IOS) | cdp lldp 이웃 명령어 show cdp neighbors detail show lldp neighbors 옆 장비 연결된 장비 확인 켜기 옆에 연결된 장비 보는 명령 |
show cdp neighbors :: 옆 장비 이름, 내 포트, 모델, 상대 포트
show cdp neighbors detail :: IP 와 OS 버전까지
show cdp neighbors Gi1/0/1 detail :: 한 포트만
show lldp neighbors :: 타사 장비까지
show lldp neighbors detail
show cdp interface :: CDP 가 켜진 포트
켜고 끄기
cdp run :: 전체 켜기 (Cisco 는 기본 켜짐)
lldp run :: LLDP 켜기 (기본 꺼짐)
interface Gi0/0/0
 no cdp enable
 no lldp transmit
 no lldp receive
인터넷 회선이나 외부인이 꽂을 수 있는 포트에서는 끕니다. 장비 이름, 버전, 관리 IP 가 그대로 보이기 때문입니다. 이웃이 안 보이면 상대가 껐거나, 가운데 다른 스위치나 변환기가 있는 것입니다.

## q-wlc | 무선 컨트롤러 명령어 모음 (Catalyst 9800) | wlc 9800 무선 ap 명령어 show ap summary show wireless client summary show wlan summary ap name reset 확인 |
show ap summary :: 붙은 AP 목록, IP, 상태
show ap status :: 켜짐 여부와 국가
show ap tag summary :: AP 마다 정책, 사이트, RF 태그
show ap dot11 5ghz summary :: 채널, 출력
show ap name AP-3F-01 config general
show wlan summary :: SSID 와 켜짐 여부
show wireless client summary :: 접속한 단말
show wireless client mac-address aaaa.bbbb.cccc detail :: 한 단말의 신호 세기, 인증, 정책
show wireless stats ap join summary :: AP 가 못 붙는 이유
show wireless mobility summary :: 컨트롤러 사이 터널
show chassis :: 이중화 상태
조작
ap name AP-3F-01 reset :: AP 재시작
wireless client mac-address aaaa.bbbb.cccc deauthenticate :: 단말 끊기
ap name AP-3F-01 led flash start :: 천장에서 AP 찾기 (불 깜빡임)
debug wireless mac aaaa.bbbb.cccc monitor-time 120 :: 한 단말의 접속 과정을 파일로 기록

## q-iosxr | IOS XR 명령어 모음 | ios xr iosxr asr9000 ncs 명령어 show route show bgp commit rollback show configuration admin show platform 확인 |
설정은 commit 해야 반영됩니다.
commit :: 반영
commit confirmed 300 :: 5분 안에 다시 commit 하지 않으면 되돌림
show configuration :: 아직 반영하지 않은 내용
show configuration commit list :: 반영 기록
rollback configuration last 1 :: 직전으로
확인
show ip interface brief
show interfaces description
show route ipv4
show bgp ipv4 unicast summary
show ospf neighbor
show isis adjacency
show mpls ldp neighbor brief
show platform :: 카드 상태
show controllers TenGigE0/0/0/0 phy :: 광 세기
show logging
show running-config router bgp
IOS 와 달리 show ip route 가 아니라 show route 이고, BGP 이웃에는 정책(route-policy)이 없으면 eBGP 경로를 주고받지 않습니다. RP/0/RSP0/CPU0 이 프롬프트 앞에 나옵니다.

## q-license | 라이선스 확인 명령어 (Cisco IOS-XE) | license 라이선스 명령어 show license summary status smart licensing network-advantage 등록 usage report |
show license summary :: 쓰는 라이선스와 상태
show license usage :: 항목별 사용
show license status :: Smart Licensing 등록, 마지막 보고
show version | include License|license :: 부팅할 때 적용된 등급
바꾸기
license boot level network-advantage addon dna-advantage :: 등급 변경. 저장하고 재시작해야 반영
인터넷이 안 되는 곳 (IOS-XE 17.3.2 이후 Policy 방식)
license smart transport off
license smart save usage all file bootflash:usage.txt :: 사용 보고를 파일로 저장해 CSSM 에 올림
license smart import bootflash:ack.txt :: CSSM 에서 받은 확인 파일 넣기
17.3.2 이후에는 등록을 못 해도 대부분의 기능이 멈추지 않지만, 보고 기한은 지켜야 합니다. 대상 버전의 안내를 확인합니다.
