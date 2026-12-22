# 다른 제조사 장비, 중앙 관리, 음성, 서버, 스토리지, 클라우드
# 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)". 출처가 빈 항목은 공식 문서와 대조하지 않은 일반 지식

## arista-mlag | Arista MLAG 구성과 확인 | arista 아리스타 mlag eos peer-link domain-id 이중화 vpc 비슷 reload-delay | url~Arista EOS: Multi-Chassis Link Aggregation~https://www.arista.com/en/um-eos/eos-multi-chassis-link-aggregation
Cisco vPC 와 같은 역할입니다. mlag configuration 아래 domain-id, local-interface vlan 4094, peer-address <상대>, peer-link port-channel <번호>. 서버 쪽 채널에는 mlag <번호>. VLAN 4094 는 STP 를 끄고 peer-link 로만 나릅니다.
domain-id 는 두 대가 같아야 합니다. 확인: show mlag, show mlag interfaces detail, show mlag config-sanity(양쪽 설정 차이).
재부팅한 장비의 포트가 한동안 errdisabled 인 것은 정상입니다(reload-delay, 고정형 300초가 기본). 상태가 자리 잡을 시간을 줍니다.
peer-link 가 끊기면 두 대가 따로 움직일 수 있으므로 두 가닥 이상으로 묶습니다.

## arista-cli | Arista 와 Cisco 명령 차이 | arista eos 명령어 cisco 차이 configure session commit timer bash 되돌리기 |
IOS 와 거의 같습니다. 다른 점: 주소를 10.1.1.1/24 처럼 적고, show running-config 는 어느 모드에서나 되며, bash 로 리눅스에 들어갈 수 있습니다.
안전하게 적용: configure session TEST → 설정 → show session-config diffs → commit timer 00:05:00. 5분 안에 configure session TEST commit 을 하지 않으면 되돌아갑니다.
확인: show interfaces status, show lldp neighbors, show port-channel dense, show ip bgp summary, show bgp evpn. 저장: write.
출력을 JSON 으로: 명령 뒤에 | json. 기술 지원 자료: show tech-support.

## extreme | Extreme(EXOS) 스위치 기본 | extreme 익스트림 exos 스위치 vlan 설정 명령어 create vlan add ports |
VLAN 중심으로 설정합니다: create vlan SALES tag 20, configure vlan default delete ports 1-10, configure vlan SALES add ports 1-10 untagged, 트렁크는 add ports 48 tagged.
IP: configure vlan SALES ipaddress 10.1.20.1/24, enable ipforwarding vlan SALES. 기본 경로: configure iproute add default <게이트웨이>.
확인: show vlan, show ports no-refresh, show fdb, show iproute, show log. 저장: save configuration. 프롬프트 앞에 * 가 있으면 저장하지 않은 변경이 있는 것입니다.
Extreme 의 다른 제품군(VOSS, 예전 Enterasys)은 명령이 완전히 다르므로 show version 부터 봅니다.

## meraki | Meraki 장비가 대시보드에서 오프라인 | meraki 머라키 오프라인 대시보드 연결 안됨 클라우드 관리 로컬 페이지 |
장비는 클라우드와 연결이 끊겨도 마지막 설정으로 계속 동작합니다. 오프라인이라고 통신이 모두 끊긴 것은 아닙니다.
확인: 1) 인터넷과 DNS 2) 방화벽이 Meraki 클라우드 주소를 막는지(대시보드의 Help → Firewall info 에 필요한 주소와 포트가 나옴) 3) 장비의 로컬 상태 화면에서 IP, 게이트웨이, 클라우드 연결 상태.
고정 IP 를 잘못 넣어 끊겼으면 로컬 화면에서 고칩니다. 로컬 화면 비밀번호를 미리 정해 두고 적어 둡니다.
라이선스가 만료되면 관리나 통신이 제한될 수 있어 만료일을 확인합니다. 설정은 대시보드에서만 바꾸므로 변경 기록(Change log)을 봅니다.

## catcenter | Catalyst Center 로 하는 일 | catalyst center dna center 디엔에이 센터 assurance 이미지 배포 swim 경로 추적 장비 등록 |
Cisco 유무선 장비를 한곳에서 관리합니다. 자주 쓰는 것: 장비 찾기와 등록(Discovery), OS 이미지 배포(SWIM), 설정 틀, 단말과 장비 상태 점수(Assurance), 경로 추적(Path Trace), 새 장비 자동 등록(PnP).
등록이 안 되면: SSH 계정과 enable, SNMP 값, NETCONF(TCP 830), 장비에서 Catalyst Center 로 가는 경로를 봅니다.
상태가 Managed 인데 정보가 오래됐으면 Resync 를 합니다. CLI 로 바꾼 설정과 관리 화면의 값이 달라질 수 있어 한쪽으로 정합니다.
서버가 죽어도 이미 설정된 장비의 통신은 계속됩니다.

## iosxr | IOS XR 설정 적용과 되돌리기 | ios xr ios-xr asr9000 ncs commit rollback 명령어 차이 admin 통신사 라우터 |
설정한 뒤 commit 해야 적용됩니다. 적용 전 확인: show configuration(바뀐 것만). 실패하면 show configuration failed 로 이유를 봅니다.
자동 되돌리기: commit confirmed 120(120초 안에 commit 하지 않으면 되돌아감). 이력: show configuration commit list, 되돌리기: rollback configuration last 1.
IOS 와 다른 점: show ipv4 interface brief, show route, 저장(write)이 따로 없음, BGP 는 eBGP 이웃에 route-policy 가 없으면 경로를 주고받지 않음 — route-policy PASS / pass / end-policy 를 in, out 에 적용.
하드웨어 상태: show platform, 관리 쪽은 admin 모드. ACL 과 OSPF 는 이름과 구조가 달라 옮길 때 그대로 붙여 넣지 않습니다.

## checkpoint | Check Point 방화벽 확인 명령 | checkpoint 체크포인트 방화벽 cphaprob zdebug drop sic 정책 설치 fw monitor |
막힘 확인: 로그 화면(SmartConsole) 또는 게이트웨이에서 fw ctl zdebug + drop | grep <IP> 로 버리는 이유를 바로 봅니다. 부하가 있으니 잠깐만 씁니다.
패킷: fw monitor -e "accept host(<IP>);" 또는 cppcap, tcpdump. 정책 상태: fw stat. 이중화: cphaprob state, cphaprob -a if.
정책을 바꾼 뒤 게시(Publish)와 설치(Install Policy)를 모두 해야 적용됩니다.
SIC 오류는 관리 서버와 게이트웨이의 신뢰가 깨진 것으로 cpconfig 에서 다시 맞춥니다. 정책 때문에 관리 접속이 막혔을 때 fw unloadlocal 은 모든 보호를 내리므로 마지막 수단입니다.

## huawei | Huawei 스위치 명령을 Cisco 와 비교 | 화웨이 huawei 스위치 display undo system-view 명령어 차이 vrp |
show → display, no → undo, configure terminal → system-view, exit → quit, 저장 write → save.
display current-configuration, display ip interface brief, display vlan, display mac-address, display ospf peer, display bgp peer, display interface brief, display logbuffer.
VLAN: vlan 20. access: port link-type access, port default vlan 20. trunk: port link-type trunk, port trunk allow-pass vlan 20 30.
채널은 interface Eth-Trunk 1 에 mode lacp. 일부 장비(CloudEngine)는 설정 뒤 commit 이 필요합니다.

## fgt-sslvpn | FortiGate 원격 접속 VPN 이 안 됨 | 포티게이트 ssl vpn 포티클라이언트 forticlient 접속 실패 원격 접속 재택 98% 멈춤 |
단계로 봅니다: 접속 화면이 안 뜸 → 포트와 외부 접근 허용, 인증 실패 → 계정과 그룹, 그룹이 VPN 설정과 정책 양쪽에 있는지, 연결은 됐는데 통신이 안 됨 → 터널에서 내부로 가는 정책, 할당 대역으로 돌아오는 경로, split tunnel 대역.
연결 중 특정 퍼센트에서 멈추면 단말의 가상 랜카드, 백신, 예전 클라이언트 판을 봅니다.
디버그: diagnose debug application sslvpn -1, 인증은 diagnose debug application fnbamd -1, 시작은 diagnose debug enable, 끝나면 diagnose debug reset.
최근 FortiOS(7.6 계열)에서는 SSL VPN 터널 방식이 빠지고 IPsec 으로 옮기게 되어 있어, 업그레이드 전에 그 판의 릴리스 노트를 꼭 확인합니다. SSL VPN 은 취약점 공격이 잦아 패치와 다단계 인증이 필수입니다.

## fgt-mgr | FortiManager 에서 정책 설치가 안 됨 | fortimanager 포티매니저 policy package 설치 실패 out of sync conflict retrieve 중앙관리 |
정책 묶음(Policy Package)을 고친 뒤 Install 을 해야 장비에 들어갑니다. 설치 전 미리 보기(Install Preview)에서 지워지는 것이 있는지 봅니다.
상태가 Out of Sync 나 Conflict 면 누군가 장비에서 직접 바꾼 것입니다. 장비 설정을 가져올지(Retrieve, Import), 관리 서버 것으로 덮어쓸지 먼저 정합니다. 무심코 설치하면 장비에서 한 변경이 사라집니다.
연결이 안 되면 TCP 541, 시각, 장비의 중앙 관리 설정을 봅니다. ADOM 의 FortiOS 판과 장비 판이 맞아야 합니다.
규칙: 관리 서버를 쓰기로 했으면 장비에서 직접 바꾸지 않습니다.

## fortiap | FortiAP 가 FortiGate 에 안 붙음 | fortiap 포티에이피 무선 ap 등록 안됨 capwap 포티게이트 무선 |
AP 가 연결된 인터페이스에서 Security Fabric Connection(CAPWAP) 접근을 허용해야 합니다. AP 와 FortiGate 가 다른 대역이면 DHCP 옵션 138 로 컨트롤러 주소를 알려 주고 UDP 5246, 5247 을 엽니다.
목록에 보이면 승인(Authorize)해야 동작합니다. 확인: WiFi & Switch Controller → Managed FortiAPs, CLI 는 diagnose wireless-controller wlac -c wtp.
계속 재부팅하면 PoE 전력과 펌웨어 판을 봅니다. 단말 목록: diagnose wireless-controller wlac -d sta.
터널 방식(트래픽이 FortiGate 를 거침)과 브리지 방식(스위치 VLAN 으로 바로 나감)에 따라 VLAN 설정 위치가 다릅니다.

## panorama | Panorama 로 여러 방화벽 관리 | panorama 파노라마 팔로알토 중앙관리 템플릿 device group push 실패 |
Template(네트워크와 장비 설정)과 Device Group(정책과 객체)으로 나뉩니다. Panorama 에 Commit 한 뒤 장비로 Push 해야 적용됩니다.
정책 순서: Panorama 의 Pre 규칙 → 장비 자체 규칙 → Post 규칙. 장비에서 만든 규칙이 안 먹으면 Pre 규칙에 먼저 걸린 것입니다.
장비에서 직접 바꾼 값은 Template 값을 덮습니다(override 표시). Push 가 안 바뀐 것처럼 보이면 이것을 확인합니다.
연결 확인: 장비에서 show panorama-status, Panorama 에서 show devices connected. TCP 3978. Panorama 의 판이 장비보다 같거나 높아야 합니다. Push 실패 이유는 Tasks 에 나옵니다.

## globalprotect | Palo Alto GlobalProtect 접속 문제 | globalprotect 글로벌프로텍트 팔로알토 원격 접속 vpn 포털 게이트웨이 연결 실패 |
구성: Portal(단말에 설정과 게이트웨이 목록을 줌), Gateway(실제 터널을 맺음), 단말 프로그램. 어디에서 실패했는지가 먼저입니다.
Monitor → GlobalProtect 로그에 단계별 결과가 나옵니다. 포털 실패: 이름 조회, 인증서 신뢰, 443. 인증 실패: 인증 프로파일과 허용 그룹. 게이트웨이 실패: 게이트웨이 인증서 이름, 단말 조건(HIP).
연결됐는데 느리면 UDP 4501(IPsec)이 막혀 SSL 방식으로 떨어진 것일 수 있습니다. 통신이 안 되면 터널 zone 에서 내부로 가는 정책과 할당 대역의 경로를 봅니다.
접속자: show global-protect-gateway current-user.

## aruba-wlan | Aruba 무선 컨트롤러 확인 명령 | 아루바 aruba 무선 컨트롤러 ap database user-table 접속 안됨 인증 실패 모빌리티 |
AP: show ap database(상태와 이유 표시), show ap active, show ap bss-table. 단말: show user-table, show ap association client-mac <MAC>.
인증 과정: show auth-tracebuf mac <MAC>, show log security 50, RADIUS 시험 aaa test-server pap <서버> <계정> <비밀번호>.
AP 가 Down 이면 컨트롤러 주소를 찾는 방법(DHCP 옵션 43, DNS 이름 aruba-master), PAPI UDP 8211, 라이선스 수를 봅니다.
역할(Role)이 원하는 것과 다르면 인증 서버가 주는 값과 규칙을 비교합니다. 클라우드 관리(Aruba Central) 방식은 명령 대신 Central 화면을 봅니다.

## ruckus | Ruckus 무선 AP 문제 | ruckus 루커스 ap 연결 안됨 smartzone unleashed 무선 컨트롤러 등록 |
관리 방식부터 확인합니다: SmartZone(컨트롤러), Unleashed(AP 한 대가 대표), 클라우드, 단독. 방식이 다르면 펌웨어도 달라 AP 가 다른 방식의 컨트롤러에 붙지 않습니다.
안 붙으면: PoE 전력, DHCP, DNS 이름이나 DHCP 옵션 43 으로 준 컨트롤러 주소, 방화벽, 컨트롤러에서 승인했는지, 라이선스 수.
주소를 못 받은 AP 는 192.168.0.1 로 접속해 볼 수 있습니다. 초기화는 구멍 속 단추를 10초 이상 누릅니다.
느리면 채널 사용률, 채널 폭, 낮은 속도 끄기를 봅니다. 자동 채널이 업무 시간에 자주 바뀌지 않는지도 봅니다.

## a10 | A10 Thunder 로드밸런서 확인 | a10 thunder 로드밸런서 show slb virtual-server 서버 다운 vrrp-a |
구조: server(서버) → service-group(묶음) → virtual-server(가상 IP). 확인: show slb virtual-server, show slb service-group, show slb server. 아래에서 위로 상태가 결정됩니다.
세션: show session filter 를 정한 뒤 show session. 이중화: show vrrp-a. 헬스체크 이유: show health stat, show slb server <이름> detail.
설정은 configure 안에서 하고 저장은 write memory. 이중화 장비는 설정 동기화를 따로 실행해야 하는 경우가 있어 양쪽 설정을 비교합니다.
패킷: axdebug 에서 필터를 정한 뒤 캡처합니다.

## netscaler | NetScaler(Citrix ADC) 확인 명령 | netscaler citrix adc 시트릭스 넷스케일러 로드밸런서 show lb vserver 상태 이중화 |
가상 서버: show lb vserver <이름>, 통계 stat lb vserver. 서버: show service, show serviceGroup <이름>(헬스체크 결과의 Last response 가 이유).
이중화: show ha node, 수동 전환 force ha failover. 저장: save ns config. 이중화면 주 장비에서만 바꿉니다.
주소 종류: NSIP(관리), VIP(가상), SNIP(서버와 통신할 때 쓰는 주소). 서버 방화벽에서 SNIP 를 허용해야 합니다.
로그: shell 로 들어가 /var/log/ns.log. 인터넷에 노출된 NetScaler 는 취약점 공격이 잦아 패치를 먼저 합니다.

## alteon | Alteon 로드밸런서 확인 | alteon 알테온 radware 로드밸런서 info slb apply save 명령어 l4 |
메뉴 방식 명령입니다. 상태: /info/slb/dump, 가상 서버 /info/slb/virt <번호>, 서버 /info/slb/real <번호>, 이중화 /info/l3/vrrp 또는 /info/l3/ha.
설정은 /cfg/slb 아래에서 하고, 바꾼 뒤 diff 로 비교 → apply 로 적용 → save 로 저장합니다. apply 만 하고 save 를 안 하면 재부팅 때 사라집니다. 되돌리기는 revert(적용 전), revert apply(적용한 것을 저장본으로).
구조: real(서버) → group(묶음) → virt(가상 서버) → service(포트).
세션 확인은 /info/slb/sess 아래에서 출발지로 찾습니다.

## cucm-reg | Cisco IP 전화기가 등록되지 않음 | cucm callmanager ip전화 등록 안됨 registering 전화기 option 150 tftp 콜매니저 |
순서: 1) 전원(PoE)과 음성 VLAN — show cdp neighbors, show interfaces switchport 2) DHCP 주소와 옵션 150(TFTP 서버 = CUCM) 3) 전화기에서 CUCM 까지 통신: TFTP 6970, SCCP 2000, SIP 5060, 5061 4) CUCM 에 MAC 이 등록돼 있는지, 자동 등록 여부.
전화기의 설정 메뉴나 웹 화면에서 VLAN, TFTP 서버, 상태 메시지를 봅니다. 인증서(ITL) 오류면 서버를 바꾼 뒤 옛 신뢰 목록이 남은 것으로 전화기의 보안 설정을 초기화합니다.
한 층 전체면 스위치와 VLAN, 전체면 CUCM 서비스(CallManager, TFTP)를 봅니다.

## cucm-admin | CUCM 상태 확인과 백업 | cucm 콜매니저 상태 확인 백업 drs dbreplication 서비스 재시작 이중화 |
CLI: show status, utils service list, 데이터베이스 복제 utils dbreplication runtimestate(각 서버가 2면 정상), 시각 utils ntp status, 인증서 만료는 OS 관리 화면.
설정을 바꾸는 것은 Publisher 에서만 됩니다. Publisher 가 죽어도 Subscriber 가 통화를 처리합니다.
백업: Disaster Recovery System 에서 SFTP 로 예약합니다. 복구하려면 같은 판, 같은 IP 와 이름, 보안 비밀번호가 필요하므로 함께 적어 둡니다.
서비스 재시작은 전화기가 모두 다시 등록되므로 업무 시간 밖에, 예비 서버부터 합니다. 긴급 전화(119, 112)가 되는지 작업 뒤 꼭 확인합니다.

## ucs | Cisco UCS 서버 장애 확인 | cisco ucs ucsm fabric interconnect 서비스 프로파일 블레이드 서버 장애 |
구성: Fabric Interconnect 두 대(A, B)가 네트워크와 관리를 맡고, 서버의 성격(MAC, WWN, 부팅 순서)은 서비스 프로파일에 있습니다. 서버가 고장 나면 프로파일을 다른 서버에 붙여 그대로 살립니다.
확인: UCS Manager 의 Faults(심각도 순), 서버의 FSM 진행 상태, FI 두 대의 클러스터 상태(show cluster extended-state).
펌웨어나 정책 변경은 서버 재부팅을 일으킬 수 있습니다. 유지보수 정책을 User Ack(사람이 승인)로 둡니다.
FI 는 보통 End-host 모드라 상위 스위치와 STP 를 하지 않습니다. 업링크 두 개는 vPC 로 받습니다. A 와 B 를 서로 직접 데이터로 잇지 않습니다.

## nutanix | Nutanix 클러스터 점검 | nutanix 뉴타닉스 hci cvm ncc 헬스체크 노드 점검 종료 순서 prism ahv |
확인: Prism 의 Health 와 Data Resiliency(지금 장비 하나가 죽어도 되는지), CVM 에서 cluster status, 전체 점검 ncc health_checks run_all.
호스트를 끌 때: 1) Data Resiliency 가 OK 인지 확인 2) VM 을 옮김(유지보수 모드) 3) 그 호스트의 CVM 을 cvm_shutdown -P now 로 끔 4) 호스트를 끔. 켠 뒤 CVM 이 올라오고 복구가 끝날 때까지 다음 호스트를 건드리지 않습니다.
두 대를 동시에 끄면 스토리지가 멈춥니다. 전체를 끌 때는 VM 을 모두 끈 뒤 cluster stop, CVM, 호스트 순서입니다.
CVM 은 스토리지를 맡는 가상 서버라 일반 VM 처럼 지우거나 자원을 줄이지 않습니다.

## pve-net | Proxmox 네트워크 설정 | proxmox 프록스목스 vmbr0 브리지 vlan aware 본딩 네트워크 설정 | url~Proxmox VE: Network Configuration~https://pve.proxmox.com/wiki/Network_Configuration
설치하면 물리 랜카드에 연결된 가상 스위치 vmbr0 가 생기고 VM 은 여기에 붙습니다. 설정 파일은 /etc/network/interfaces 입니다.
VLAN: vmbr0 를 VLAN aware 로 켜고 VM 의 네트워크 카드에 VLAN 번호를 적습니다. 호스트 관리 주소는 vmbr0.<번호> 에 둡니다. 물리 스위치 포트는 트렁크여야 합니다.
이중화: bond0 를 만들어 브리지의 포트로 씁니다. 스위치가 LACP 를 하면 802.3ad, 아니면 active-backup.
적용: 화면의 Apply Configuration 이나 ifreload -a. 관리 주소를 잘못 바꾸면 접속이 끊기므로 콘솔을 확보하고 합니다.

## pve-cluster | Proxmox 클러스터가 읽기 전용이 됨 | proxmox 클러스터 쿼럼 no quorum pvecm 읽기 전용 노드 제거 qdevice | url~Proxmox VE: Cluster Manager~https://pve.proxmox.com/wiki/Cluster_Manager
절반이 넘는 노드가 살아 있지 않으면 설정을 바꿀 수 없는 읽기 전용이 됩니다. 켜져 있던 VM 은 돌지만 새로 켜거나 고칠 수 없습니다.
확인: pvecm status, pvecm nodes. 노드끼리 UDP 5405~5412 통신과 지연(LAN 5ms 이하 권장), 시각 동기화를 봅니다. 클러스터 통신은 전용 랜카드를 권합니다.
급한 복구: 다른 노드가 정말 꺼진 것을 확인한 뒤 pvecm expected 1. 양쪽에서 같은 VM 이 켜지면 디스크가 깨지므로 임시로만 씁니다.
두 대면 QDevice 로 세 번째 표를 만듭니다. 노드를 뺄 때는 먼저 끄고 pvecm delnode <이름>, 뺀 노드를 예전 설정 그대로 다시 켜지 않습니다.

## netapp | NetApp ONTAP 기본 확인 명령 | netapp 넷앱 ontap 스토리지 볼륨 용량 스냅샷 lif cifs nfs 명령어 이중화 |
전체: cluster show, system health alert show, event log show -severity <=ERROR. 이중화: storage failover show. 디스크: storage disk show -broken, storage aggregate show.
용량: volume show -space, df -h, 스냅샷 volume snapshot show -vserver <SVM> -volume <이름>. 볼륨이 꽉 차면 스냅샷이 예약 공간을 넘었는지부터 봅니다. 늘리기: volume size -vserver <SVM> -volume <이름> -new-size +100g.
네트워크: network interface show 의 Is Home 이 false 면 다른 포트로 옮겨진 것입니다. 원인을 고친 뒤 network interface revert -vserver <SVM> -lif <이름>.
공유 폴더 접속: vserver cifs session show, vserver cifs check, NFS 는 export-policy rule show.

## storage-gen | 스토리지 장비 이상 때 공통 점검 | 스토리지 장애 컨트롤러 디스크 교체 emc unity powerstore 3par 경로 이중화 점검 |
1) 관리 화면의 경고(컨트롤러, 디스크, 배터리, 전원) 2) 두 컨트롤러가 모두 정상인지, 한쪽으로 넘어갔는지 3) 풀 사용률(80% 경고, 90% 위험) 4) 서버의 경로 수가 평소와 같은지 5) 복제 상태.
디스크 교체: 제조사 확인 뒤 표시등이 켜진 위치를 두 번 확인하고, 재구성이 끝난 다음 다음 디스크를 바꿉니다. 재구성 중에는 성능이 떨어집니다.
컨트롤러 펌웨어는 한쪽씩 올라가므로 서버마다 경로가 두 개 이상 살아 있는지 먼저 확인합니다.
얇게 할당한(thin) 볼륨은 풀이 꽉 차면 여러 서버가 한꺼번에 멈춥니다. 알람을 꼭 겁니다.

## mds-zone | MDS 스위치에서 존 만들기 | cisco mds zone zoneset 설정 예시 device-alias fcalias san 스위치 존 추가 활성화 |
device-alias database 에서 device-alias name ESX1-A pwwn <WWPN>, device-alias commit.
zone name ESX1_STG vsan 10 / member device-alias ESX1-A / member device-alias STG-A1
zoneset name FAB_A vsan 10 / member ESX1_STG
zoneset activate name FAB_A vsan 10. 확장 존 방식이면 끝에 zone commit vsan 10.
zoneset 에 새 존을 더하고 활성화해야 적용됩니다. 기존 존을 빼먹은 zoneset 을 활성화하면 다른 서버의 스토리지가 끊기므로 활성화 전에 show zoneset vsan 10 과 show zoneset active vsan 10 을 비교합니다. A 패브릭을 끝내고 확인한 뒤 B 를 합니다. 저장: copy running-config startup-config.

## gcp-fw | GCP 방화벽 규칙 | gcp 구글 클라우드 방화벽 규칙 vpc 우선순위 태그 서버 접속 안됨 | url~Google Cloud: VPC firewall rules~https://docs.cloud.google.com/firewall/docs/firewalls
규칙은 상태를 기억하므로 허용한 연결의 응답은 자동으로 통과합니다. 우선순위는 숫자가 작을수록 먼저이고 기본은 1000 입니다. 같은 번호면 차단이 이깁니다.
아무 규칙에도 안 맞으면 들어오는 것은 막고 나가는 것은 허용합니다. 적용 대상은 전체, 네트워크 태그, 서비스 계정 중 하나로 정합니다. 접속이 안 되면 VM 에 태그가 붙었는지부터 봅니다.
기본 네트워크에는 SSH, RDP, ping 을 모두에게 여는 규칙이 있으니 업무용에서는 지우거나 좁힙니다. 외부로 나가는 메일 포트 25 는 막혀 있습니다.
AWS 와 달리 VPC 가 전 세계에 걸치고 서브넷이 리전 단위입니다. 기록은 규칙마다 로그를 켜야 남습니다.

## ncloud | 네이버 클라우드 네트워크 | 네이버클라우드 ncloud vpc acg nacl subnet 제한 서버 접속 안됨 공인 ip | url~네이버 클라우드 가이드: VPC 사양~https://guide.ncloud-docs.com/docs/vpc-spec-vpc
AWS 와 구조가 비슷합니다. ACG 는 AWS 보안 그룹처럼 서버의 네트워크 인터페이스에, NACL 은 서브넷에 적용됩니다.
크기와 개수: 서브넷 /16~/28, ACG 규칙 50개, 네트워크 인터페이스 하나에 ACG 3개까지, NACL 규칙 40개.
접속이 안 되면: 공인 IP 연결 → 서브넷이 Public 인지 → 라우트 테이블 → ACG 의 들어오는 규칙 → NACL 의 양방향 → 서버 안 방화벽 순서로 봅니다.
사설 서브넷에서 밖으로 나가려면 NAT Gateway 와 라우트 테이블이 필요합니다. 제한 숫자는 바뀔 수 있어 가이드에서 확인합니다.

## cloud-generic | KT Cloud, NHN Cloud 같은 국내 클라우드 접속 문제 | kt cloud nhn cloud 국내 클라우드 접속 안됨 보안그룹 공인ip 포트포워딩 확인 순서 |
이름은 달라도 순서는 같습니다: 공인 IP(또는 포트 포워딩) → 라우팅 → 보안 그룹이나 방화벽 정책 → 서브넷 차단 규칙 → 서버 안 방화벽 → 프로그램이 0.0.0.0 으로 듣는지.
공인 IP 를 서버에 바로 붙이는 방식과 가상 라우터에서 포트 포워딩하는 방식이 있으니 어느 쪽인지 먼저 확인합니다.
사내와 VPN 으로 이을 때는 상대 장비에서 쓸 암호화 값 목록을 콘솔이나 고객센터에서 받습니다.
공공기관용 구역은 일반 구역과 분리돼 있고 쓸 수 있는 서비스가 다릅니다. 장애 공지 화면과 고객센터 연락처를 미리 적어 둡니다.

## m365 | Microsoft 365, Teams 가 느리거나 안 됨 | microsoft 365 m365 teams 팀즈 느림 끊김 outlook 접속 안됨 오피스 네트워크 최적화 |
먼저 관리 센터의 서비스 상태(Service health)를 봅니다. 우리만의 문제면 네트워크를 봅니다.
권장: 이 트래픽은 VPN, 프록시, SSL 검사를 거치지 않고 가까운 인터넷으로 바로 내보냅니다. 재택 VPN 이면 split tunnel 에서 뺍니다. 주소 목록은 마이크로소프트가 공개하며 계속 바뀌므로 자동으로 갱신합니다.
Teams 통화는 UDP 3478~3481 을 씁니다. 막혀 있으면 TCP 443 으로 떨어져 음질이 나빠집니다.
많은 사람이 공인 IP 하나로 나가면 포트가 모자랄 수 있습니다. 시험은 connectivity.office.com 에서 합니다.

## zabbix | Zabbix 에서 값이 안 들어옴 | zabbix 자빅스 데이터 안들어옴 에이전트 10050 snmp unsupported 아이템 호스트 빨간색 |
에이전트: 서버에서 zabbix_get -s <IP> -k agent.ping 이 1 이면 정상. 안 되면 TCP 10050, 에이전트 설정의 Server 에 Zabbix 서버 IP, 서비스 실행 여부. 능동 방식은 TCP 10051 과 ServerActive, Hostname 이 화면의 이름과 같은지.
SNMP: 서버에서 snmpwalk -v2c -c <커뮤니티> <IP> 1.3.6.1.2.1.1 이 되는지. 되는데 Zabbix 만 안 되면 매크로 {$SNMP_COMMUNITY} 와 호스트 인터페이스를 봅니다.
Not supported 는 그 항목에 마우스를 올리면 이유가 나옵니다. Latest data 에서 마지막 시각을 봅니다.
전체가 늦으면 Administration → Queue 와 서버의 poller 사용률, DB 용량을 봅니다.

## c-fgtbase | 설정 예시: FortiGate 처음 설정 | 포티게이트 fortigate 초기 설정 예시 config system interface firewall policy static route nat 명령어 |
config system interface
 edit "wan1"
  set mode static
  set ip 198.51.100.2 255.255.255.252
  set allowaccess ping
 next
 edit "internal"
  set ip 10.10.1.1 255.255.255.0
  set allowaccess ping https ssh
 next
end
config router static
 edit 1
  set gateway 198.51.100.1
  set device "wan1"
 next
end
config firewall policy
 edit 1
  set name "LAN-to-Internet"
  set srcintf "internal"
  set dstintf "wan1"
  set srcaddr "all"
  set dstaddr "all"
  set action accept
  set schedule "always"
  set service "ALL"
  set nat enable
  set logtraffic all
 next
end
end 를 넣는 순간 바로 적용되고 저장됩니다. wan1 에는 https, ssh 관리 접속을 열지 않습니다. 확인: show firewall policy, get router info routing-table all.

## c-fgtvpn | 설정 예시: FortiGate 사이트 간 VPN | 포티게이트 ipsec vpn 설정 예시 phase1-interface phase2-interface 지점 본사 명령어 |
config vpn ipsec phase1-interface
 edit "BR1"
  set interface "wan1"
  set ike-version 2
  set peertype any
  set proposal aes256-sha256
  set dhgrp 19
  set remote-gw 203.0.113.2
  set psksecret <긴 키>
 next
end
config vpn ipsec phase2-interface
 edit "BR1-P2"
  set phase1name "BR1"
  set proposal aes256-sha256
  set dhgrp 19
  set src-subnet 10.10.0.0 255.255.0.0
  set dst-subnet 10.20.0.0 255.255.0.0
 next
end
config router static
 edit 10
  set dst 10.20.0.0 255.255.0.0
  set device "BR1"
 next
end
여기에 internal → BR1, BR1 → internal 정책을 NAT 없이 하나씩 더해야 통신됩니다. 정책이 하나도 없으면 터널이 시작되지 않습니다. 확인: get vpn ipsec tunnel summary.

## c-panbase | 설정 예시: Palo Alto 처음 설정 | 팔로알토 paloalto 초기 설정 예시 set 명령어 zone 인터페이스 정책 nat 기본 경로 |
configure
set deviceconfig system ip-address 10.10.99.5 netmask 255.255.255.0 default-gateway 10.10.99.1 dns-setting servers primary 10.10.99.10
set network interface ethernet ethernet1/1 layer3 ip 198.51.100.2/30
set network interface ethernet ethernet1/2 layer3 ip 10.10.1.1/24
set network virtual-router default interface [ ethernet1/1 ethernet1/2 ]
set network virtual-router default routing-table ip static-route DEF destination 0.0.0.0/0 nexthop ip-address 198.51.100.1
set zone untrust network layer3 ethernet1/1
set zone trust network layer3 ethernet1/2
set rulebase security rules OUT from trust to untrust source any destination any application any service application-default action allow
set rulebase nat rules OUT from trust to untrust source any destination any service any source-translation dynamic-ip-and-port interface-address interface ethernet1/1
commit
commit 전에는 적용되지 않습니다. 인터페이스를 zone 과 virtual-router 양쪽에 넣어야 합니다. 확인: show interface all, show routing route.

## c-junos | 설정 예시: Juniper 기본과 OSPF | 주니퍼 junos 설정 예시 set interfaces protocols ospf 기본 명령어 |
configure
set system host-name BR1-RT1
set system services ssh
set interfaces ge-0/0/0 unit 0 family inet address 10.10.255.1/30
set interfaces ge-0/0/1 unit 0 family inet address 10.20.1.1/24
set routing-options static route 0.0.0.0/0 next-hop 198.51.100.1
set protocols ospf area 0.0.0.0 interface ge-0/0/0.0 interface-type p2p
set protocols ospf area 0.0.0.0 interface ge-0/0/1.0 passive
show | compare
commit confirmed 5
commit
처음 장비는 set system root-authentication plain-text-password 로 root 비밀번호를 정하기 전에는 commit 되지 않습니다. 인터페이스 뒤에 unit 번호(.0)를 빼먹는 실수가 잦습니다. SRX 방화벽이면 security zones 와 policies 가 더 필요합니다.

## c-arubacx | 설정 예시: Aruba CX VLAN 과 채널 | 아루바 aruba cx 설정 예시 vlan trunk lag interface no routing 명령어 |
vlan 20
 name SALES
interface 1/1/5
 no shutdown
 no routing
 vlan access 20
interface lag 1
 no shutdown
 no routing
 vlan trunk native 1
 vlan trunk allowed 10,20,99
 lacp mode active
interface 1/1/49
 no shutdown
 lag 1
interface vlan 20
 ip address 10.10.20.1/24
write memory
L3 스위치 모델은 포트가 기본으로 라우팅 포트이고 꺼져 있을 수 있어 no routing 과 no shutdown 을 함께 넣습니다. 확인: show vlan, show interface brief, show lacp interfaces.

## c-arista | 설정 예시: Arista MLAG 한 쌍 | arista 아리스타 mlag 설정 예시 명령어 peer-link trunk group | url~Arista EOS: Multi-Chassis Link Aggregation~https://www.arista.com/en/um-eos/eos-multi-chassis-link-aggregation
vlan 4094
 trunk group MLAGPEER
interface Port-Channel10
 switchport mode trunk
 switchport trunk group MLAGPEER
no spanning-tree vlan-id 4094
interface Vlan4094
 no autostate
 ip address 10.0.0.1/30
mlag configuration
 domain-id DC1
 local-interface Vlan4094
 peer-address 10.0.0.2
 peer-link Port-Channel10
interface Port-Channel20
 switchport mode trunk
 mlag 20
상대 장비는 주소만 반대로 넣습니다. 확인: show mlag 의 state 가 Active, negotiation status 가 Connected. 오래된 EOS 는 no spanning-tree vlan 4094 로 적습니다.
