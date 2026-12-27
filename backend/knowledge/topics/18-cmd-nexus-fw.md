## q-nx | Nexus(NX-OS) 기본 명령어 모음 | nexus nx-os 넥서스 기본 명령어 모음 show interface status feature copy running-config startup-config checkpoint show version ios 차이 |
IOS 와 다른 점
feature ospf :: 기능을 먼저 켜야 명령이 생김. show feature 로 확인
copy running-config startup-config :: 저장. write memory 는 기본으로 없음
show running-config ospf :: 기능 이름으로 골라 보기
show interface status :: s 없이 interface
show ip route vrf all :: VRF 전체
ping 10.0.0.9 vrf management :: 관리망에서 핑
보기
show version :: 버전, 가동 시간, 마지막 재시작 이유
show module :: 모듈 상태
show environment :: 전원, 팬, 온도
show system resources :: CPU, 메모리
show interface brief :: 포트와 내려간 이유
show interface counters errors
show logging last 100
show logging logfile | include ERR
show accounting log | last 50 :: 누가 어떤 명령을 넣었는지
되돌리기
checkpoint BEFORE :: 지금 설정 찍어 두기
show diff rollback-patch checkpoint BEFORE running-config
rollback running-config checkpoint BEFORE

## q-nxvpc | vPC 명령어 모음 (Nexus) | vpc 명령어 show vpc brief consistency-parameters peer-keepalive role peer-link feature vpc 확인 |
show vpc :: 전체 상태. peer adjacency formed ok, peer-keepalive alive, consistency success 가 정상
show vpc brief :: vPC 마다 up/down
show vpc role :: primary, secondary
show vpc peer-keepalive :: 마지막으로 주고받은 시각
show vpc consistency-parameters global :: 전역 설정이 양쪽 같은지
show vpc consistency-parameters vpc 10 :: vPC 하나
show vpc orphan-ports :: 한쪽에만 붙은 포트
show port-channel summary :: (SU) 와 (P) 가 정상
설정 뼈대
feature vpc
feature lacp
vpc domain 10
  peer-switch
  role priority 100
  peer-keepalive destination 10.99.0.2 source 10.99.0.1 vrf management
  peer-gateway
  layer3 peer-router
  auto-recovery
  ip arp synchronize
interface port-channel1
  switchport mode trunk
  vpc peer-link
interface port-channel10
  switchport mode trunk
  vpc 10
양쪽의 vpc 번호와 domain 번호가 같아야 합니다. 이 domain 번호는 붙어 있는 다른 vPC 쌍과는 달라야 합니다.

## q-nxroute | Nexus OSPF, BGP, HSRP 명령어 모음 | nexus nx-os ospf bgp hsrp 명령어 show ip ospf neighbors show bgp ipv4 unicast summary show hsrp brief 설정 예시 |
feature ospf
feature bgp
feature hsrp
feature interface-vlan
router ospf 1
  router-id 10.255.0.1
interface Ethernet1/49
  no switchport
  ip address 10.1.1.1/30
  ip ospf network point-to-point
  ip router ospf 1 area 0.0.0.0
  no shutdown
interface Vlan10
  no shutdown
  ip address 10.10.10.2/24
  hsrp version 2
  hsrp 10
    preempt
    priority 110
    ip 10.10.10.1
router bgp 65010
  neighbor 10.1.1.2 remote-as 65020
    address-family ipv4 unicast
확인
show ip ospf neighbors :: 이웃
show bgp ipv4 unicast summary :: BGP 이웃
show bgp ipv4 unicast neighbors 10.1.1.2 advertised-routes
show ip route ospf-1 :: OSPF 경로만
show hsrp brief :: Active/Standby
clear bgp ipv4 unicast 10.1.1.2 soft in
SVI 는 기본이 꺼져 있으므로 no shutdown 을 꼭 넣습니다. OSPF 는 network 문 대신 인터페이스에서 켭니다.

## q-nxvxlan | VXLAN EVPN 명령어 모음 (Nexus) | vxlan evpn 명령어 show nve peers vni show bgp l2vpn evpn show l2route mac vrf nve1 확인 |
show nve interface nve1 :: VTEP 주소와 상태
show nve peers :: 상대 VTEP. 통신이 생겨야 나타남
show nve vni :: VNI 마다 Up 인지, L2/L3 구분
show bgp l2vpn evpn summary :: EVPN 이웃
show bgp l2vpn evpn :: 경로 전체
show bgp l2vpn evpn vni-id 10010
show l2route evpn mac all :: 배운 MAC 과 출처(Local, BGP)
show l2route evpn mac-ip all :: MAC 과 IP
show mac address-table vni 10010
show ip route vrf TENANT-A :: segid 와 encap: VXLAN 이 보이면 L3VNI 로 가는 경로
show forwarding vrf TENANT-A route
안 될 때 순서
1. 언더레이에서 상대 loopback 까지 핑 (출발지도 loopback)
2. show bgp l2vpn evpn summary 가 Established
3. show nve vni 가 Up
4. MAC, IP 경로(타입 2)가 상대에게 보이는지
5. 구간 MTU 가 50바이트 이상 큰지

## q-nxtrouble | Nexus 장애 확인 명령어 | nexus 장애 드롭 cpu 명령어 ethanalyzer show queuing interface show process log core show hardware internal errors |
show interface Ethernet1/1 :: 상태, 에러, 마지막 링크 변화 시각
show interface Ethernet1/1 transceiver details :: 광 세기와 정상 범위
show interface counters errors non-zero :: 에러가 있는 포트만
show queuing interface Ethernet1/1 :: 큐별 드롭
show processes cpu sort | head
show processes log :: 비정상 종료한 프로세스
show cores :: 코어 파일
show system reset-reason :: 재시작 이유
show system internal mts buffers summary :: 내부 메시지가 밀려 있는지
ethanalyzer local interface inband display-filter "arp" limit-captured-frames 50 :: CPU 로 온 ARP 보기
show ip arp inspection statistics
show copp status
show policy-map interface control-plane | include violated :: CPU 보호에 걸려 버려진 양
show spanning-tree inconsistentports
show tech-support details > bootflash:tech.txt :: 기술 지원용

## q-nxup | Nexus 업그레이드 명령어 | nexus nx-os 업그레이드 명령어 install all nxos show incompatibility issu bootflash md5 epld | cisco-nexus-9000-series-nx-os-software-upgrade-and-downgrade-guide-106x:30
copy scp://admin@10.0.0.9/nxos64-cs.10.4.3.F.bin bootflash: vrf management
show file bootflash:nxos64-cs.10.4.3.F.bin sha512sum :: 제조사 값과 비교
dir bootflash: :: 공간
show incompatibility-all nxos bootflash:nxos64-cs.10.4.3.F.bin :: 새 버전에서 안 되는 설정
show install all impact nxos bootflash:nxos64-cs.10.4.3.F.bin :: 재시작 여부, 바뀌는 항목
copy running-config startup-config
checkpoint file bootflash:before.cfg
install all nxos bootflash:nxos64-cs.10.4.3.F.bin :: 검사 뒤 y 를 누르면 진행
show install all status :: 결과
show install epld status :: EPLD 버전
vPC 쌍은 한 대씩 합니다. 두 번째 장비는 첫 장비의 vPC 가 모두 올라오고 이웃이 붙은 뒤에 시작합니다. 건너뛸 수 있는 버전은 릴리스 노트의 업그레이드 경로를 따릅니다.

## q-aci | ACI 명령어 모음 | aci apic leaf 명령어 show endpoints moquery acidiag fnvread show vpc fabric 확인 cli |
APIC 에서
acidiag fnvread :: 스위치 목록과 상태 (active 가 정상)
acidiag avread :: APIC 끼리의 상태
show controller :: APIC 클러스터
show switch :: 리프, 스파인
show endpoints ip 10.10.20.55 :: 단말이 어느 리프 몇 번 포트에 있는지
show faults severity critical
moquery -c faultInst -f 'fault.Inst.severity=="critical"' :: 심각한 장애만
moquery -c fvCEp -f 'fv.CEp.mac=="00:50:56:AA:00:21"' :: MAC 으로 단말 찾기
리프에서 (fabric 101 뒤에 붙이거나 ssh 로 들어가서)
show vpc
show port-channel summary
show interface ethernet 1/5
show system internal epm endpoint ip 10.10.20.55 :: 이 리프가 아는 단말 정보
show ip route vrf TN:VRF
show zoning-rule :: 계약이 내려온 결과
show logging ip access-list internal packet-log deny :: 계약이 없어 버린 패킷

## q-mds | MDS SAN 스위치 명령어 모음 | mds san 스위치 fc 명령어 show flogi database show zoneset active fcns zone vsan 확인 |
show flogi database :: 이 스위치에 로그인한 서버와 스토리지 WWPN
show fcns database vsan 10 :: 패브릭 전체의 장치
show zoneset active vsan 10 :: 적용 중인 존. 앞에 * 가 붙은 것이 로그인된 장치
show zone status vsan 10
show vsan membership :: 포트가 속한 VSAN
show interface fc1/1 :: 상태와 에러
show interface fc1/1 transceiver details :: 광 세기
show device-alias database :: WWPN 별명
show topology :: 스위치 연결
존 추가
device-alias database
  device-alias name ESX01_A pwwn 20:00:00:25:b5:aa:00:01
device-alias commit
zone name ESX01_STO1 vsan 10
  member device-alias ESX01_A
  member device-alias STO1_CTA
zoneset name FAB_A vsan 10
  member ESX01_STO1
zoneset activate name FAB_A vsan 10
copy running-config startup-config
패브릭 A 와 B 를 하루에 함께 바꾸지 않습니다. 한쪽을 끝내고 경로를 확인한 뒤 다른 쪽을 합니다.

## q-ucs | UCS, CIMC 명령어 모음 | ucs cimc fabric interconnect 명령어 show server status show fault scope connect nxos 확인 |
UCS Manager (Fabric Interconnect 에 SSH)
show cluster state :: FI 두 대의 상태. HA READY 가 정상
show server status :: 서버마다 전원과 상태
show fault :: 장애 목록
show service-profile status :: 서비스 프로필 연결 상태
connect nxos a :: A 쪽 스위치 화면으로
show interface status :: 그 안에서 업링크, 서버 포트
show port-channel summary
exit
scope server 1/3 :: 섀시 1, 슬롯 3
show inventory
reset hard-reset-immediate :: 강제 재시작. commit-buffer 로 반영
단독 서버(CIMC)
scope chassis
show detail
show fault-entries :: 고장 부품
scope sel :: 하드웨어 로그
설정은 commit-buffer 를 넣어야 반영됩니다.

## q-asa | ASA 명령어 모음 | asa 방화벽 명령어 show conn show xlate show nat detail show access-list packet-tracer show failover show interface ip brief 확인 기본 |
상태
show version :: 버전, 가동 시간, 라이선스
show interface ip brief
show cpu usage
show memory
show failover :: 이중화 상태
show conn count :: 지금 세션 수
세션과 정책
show conn address 10.10.20.55 :: 그 주소의 세션
show xlate local 10.10.20.55 :: 변환 상태
show nat detail :: NAT 규칙과 맞은 횟수
show access-list OUTSIDE-IN | include hitcnt
packet-tracer input outside tcp 1.2.3.4 12345 203.0.113.5 443 detailed :: 어느 단계에서 막히는지
show asp drop :: 버린 이유별 수
capture CAP interface inside match ip host 10.10.20.55 any
show capture CAP
no capture CAP
VPN:
show vpn-sessiondb summary
show crypto ikev2 sa
show crypto ipsec sa peer 198.51.100.2
정리
clear conn address 10.10.20.55
clear xlate local 10.10.20.55
write memory
copy running-config tftp://10.0.0.9/asa.cfg

## q-asaconf | ASA 정책, NAT 설정 명령어 | asa 설정 예시 객체 object network access-list nat 정책 추가 방화벽 규칙 포트 열기 access-group 삭제 |
객체
object network WEB1
 host 10.10.30.5
object-group service WEB-PORTS tcp
 port-object eq 80
 port-object eq 443
서버 공개 NAT
object network WEB1
 nat (dmz,outside) static 203.0.113.5
허용 규칙 (주소는 변환 전 실제 IP)
access-list OUTSIDE-IN extended permit tcp any object WEB1 object-group WEB-PORTS
access-group OUTSIDE-IN in interface outside
내부 인터넷 사용
object network INSIDE-NET
 subnet 10.10.0.0 255.255.0.0
 nat (inside,outside) dynamic interface
고치기
access-list OUTSIDE-IN line 3 extended deny ip host 1.2.3.4 any :: 3번째 줄에 끼워 넣기
no access-list OUTSIDE-IN extended permit … :: 그 줄을 그대로 적어 삭제
show running-config access-list
show running-config nat
규칙을 넣은 뒤 packet-tracer 로 시험하고 write memory 로 저장합니다.

## q-asavpn | ASA VPN 명령어 모음 | asa vpn anyconnect secure client ikev2 명령어 show vpn-sessiondb logoff crypto map tunnel-group group-policy 확인 |
접속자
show vpn-sessiondb anyconnect :: 원격 접속 사용자, 받은 IP, 가동 시간
show vpn-sessiondb detail anyconnect filter name kim
vpn-sessiondb logoff name kim :: 사용자 끊기
show vpn-sessiondb l2l :: 사이트 간 VPN
터널
show crypto ikev2 sa detail
show crypto ipsec sa peer 198.51.100.2 | include encaps|decaps|ident
vpn-sessiondb logoff ipaddress 198.51.100.2 :: 상대 하나만 다시 맺기
설정 보기
show running-config tunnel-group
show running-config group-policy
show running-config crypto map
show running-config ip local pool
디버그
debug crypto condition peer 198.51.100.2
debug crypto ikev2 protocol 127
debug webvpn anyconnect 255
undebug all
VPN 라이선스 한도는 show vpn-sessiondb license-summary 로 봅니다. 접속 풀이 다 차면 새 사용자가 주소를 못 받습니다.

## q-asaha | ASA 이중화 명령어 모음 | asa failover 명령어 failover active no failover active show failover state reload standby 설정 stateful |
show failover :: This host / Other host 가 Active / Standby Ready 면 정상
show failover state :: 마지막 전환 이유
show failover history :: 전환 기록
failover active :: 대기 장비에서 넣으면 내가 Active 가 됨
no failover active :: Active 에서 넣으면 넘겨줌
failover reload-standby :: 대기 장비 재시작
failover exec mate show version :: 상대 장비에 명령 보내기
write standby :: 설정을 대기 장비로 다시 보내기
설정 뼈대 (첫 장비)
failover lan unit primary
failover lan interface FO GigabitEthernet0/3
failover link FO GigabitEthernet0/3
failover interface ip FO 10.255.255.1 255.255.255.252 standby 10.255.255.2
failover
두 번째 장비는 primary 를 secondary 로만 바꿔 넣습니다. 인터페이스마다 standby IP 를 넣어야 감시가 됩니다. 설정은 Active 에서만 바꿉니다.

## q-ftd | FTD 명령어 모음 | ftd firepower 명령어 show managers system support diagnostic-cli packet-tracer capture-traffic show access-control-config 확인 cli |
기본 화면(>)
show version
show network :: 관리 IP
show managers :: FMC 연결 상태
configure network ipv4 manual 10.0.0.31 255.255.255.0 10.0.0.1 :: 관리 IP 바꾸기
configure manager add 10.0.0.30 <등록키>
show access-control-config :: 내려온 정책
show high-availability config
show failover
show conn address 10.10.20.55
packet-tracer input inside tcp 10.10.20.55 12345 8.8.8.8 443
system support trace :: 새 연결이 어느 규칙에서 막히는지 실시간으로
system support firewall-engine-debug :: 규칙 판단 과정
capture CAP interface inside trace match ip host 10.10.20.55 any
show asp drop
show disk-manager :: 디스크 사용량
ASA 화면으로
system support diagnostic-cli
enable
show running-config
Linux 화면은 expert 입니다. 되돌아올 때는 exit, diagnostic-cli 에서는 Ctrl+A 다음 D 입니다. 정책은 여기서 바꾸지 못하고 FMC 에서 배포합니다.

## q-ise | ISE 명령어 모음 | ise 명령어 show application status ise reset-config backup show logging tcpdump 확인 cli 재시작 |
show application status ise :: 서비스가 모두 running 인지
show version
show cpu usage
show disks
show ntp :: 시각. 틀리면 AD 연결과 인증서가 깨짐
show interface
show logging application ise-psc.log tail :: 로그 실시간
application stop ise :: 서비스 멈추기
application start ise :: 시작. 10분 넘게 걸림
backup NAME repository REPO ise-config encryption-key plain <암호> :: 설정 백업
show backup history
show repository REPO :: 저장소 파일
reset-config :: 네트워크 설정 초기화 (데이터는 남음)
application reset-passwd ise admin :: 웹 관리자 비밀번호 바꾸기
인증 기록은 웹의 Operations → RADIUS → Live Logs 가 가장 빠릅니다. 노드를 재시작하기 전에 PAN, MnT, PSN 역할을 확인하고 PSN 은 한 대씩 합니다.

## q-sdwan | SD-WAN(Viptela) 명령어 모음 | sd-wan sdwan viptela vedge cedge 명령어 show sdwan control connections bfd sessions omp peers app-route 확인 |
cEdge (IOS-XE)
show sdwan control connections :: 컨트롤러 연결. vSmart, vManage 가 up
show sdwan control connection-history :: 끊긴 이유 코드
show sdwan bfd sessions :: 지점 사이 터널. up 이 정상
show sdwan omp peers :: vSmart 와 경로 교환
show sdwan omp routes vpn 10
show sdwan app-route stats :: 회선별 손실, 지연, 지터
show sdwan policy from-vsmart :: 내려온 정책
show sdwan certificate installed
show sdwan running-config
show sdwan software
vEdge 는 sdwan 을 뺍니다. 예: show control connections, show bfd sessions
원인 찾기 순서
1. WAN 에서 컨트롤러 IP 까지 통신 (UDP 12346, TLS 는 TCP 23456)
2. 시각과 인증서
3. system-ip, site-id, organization-name 이 맞는지
4. control connection-history 의 코드 (DCONFAIL 은 연결 자체 실패, CRTVERFL 은 인증서 확인 실패)
