# 스위치
# 공식 문서를 읽고 직접 쓴 요약. 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)"

## stack-role | 스위치 스택에서 액티브를 정하는 순서 | 스택 마스터 액티브 우선순위 priority stackwise 선출 | b_1718_stck_mgr_ha_9300_cg:16-17
이미 액티브인 장비가 있으면 유지하고, 새로 뽑을 때는 우선순위가 높은 장비가 됩니다. 우선순위는 1부터 15까지이고 기본값은 1입니다.
설정: switch <번호> priority <값> (설정 모드가 아닌 실행 모드 명령). 액티브로 쓸 장비를 15, 스탠바이를 14로 두면 예측하기 쉽습니다.
우선순위를 바꿔도 지금 액티브는 바로 바뀌지 않고 다음 선출 때 반영됩니다. 확인: show switch.

## stack-replace | 고장난 스택 스위치 교체 | 스택 멤버 교체 번호 renumber 버전 불일치 추가 | b_1718_stck_mgr_ha_9300_cg:16-21
순서: 1) show switch 로 고장 멤버 번호와 버전, 부팅 방식(install/bundle)을 적음 2) 새 장비의 IOS XE 버전과 라이선스를 스택과 맞춤 3) 새 장비 우선순위를 낮게 둠 4) 전원을 끈 상태로 스택 케이블을 연결 5) 전원을 켜고 show switch 로 Ready 확인.
전원이 켜진 장비를 끼우면 스택끼리 합쳐지며 한쪽이 재부팅될 수 있습니다.
V-Mismatch 로 보이면 버전이 다른 것입니다. install 모드라면 software auto-upgrade 로 맞출 수 있습니다.
번호가 다르면 switch <지금번호> renumber <새번호> 를 쓰고 그 멤버를 재시작해야 적용됩니다.

## stack-split | 스택 케이블이 끊겨 스택이 둘로 나뉨 | 스택 분리 split ip 중복 stack-ports 케이블 | b_1718_stck_mgr_ha_9300_cg:17-22
스택이 둘로 나뉘면 양쪽이 같은 설정과 같은 IP 로 동작해 주소가 충돌합니다.
케이블을 고리 모양(링)으로 연결하면 한 가닥이 끊겨도 유지됩니다. 대신 대역폭이 줄어듭니다.
확인: show switch stack-ports summary 에서 모든 포트가 OK 인지, show switch 로 멤버 수를 봅니다.
스택 MAC 주소는 액티브 장비의 것을 씁니다. stack-mac persistent timer 로 액티브가 바뀌어도 한동안 유지할 수 있습니다.

## sso-nsf | SSO 와 NSF 의 차이 | 이중화 전환 슈퍼바이저 스택 무중단 graceful restart redundancy | b_1718_stck_mgr_ha_9300_cg:37
SSO 는 액티브가 죽어도 스탠바이가 설정과 상태를 이어받게 합니다. NSF 는 전환되는 동안 라우팅 이웃이 끊기지 않고 기존 경로로 계속 전달하게 합니다.
NSF 는 이웃 장비도 지원해야 효과가 있습니다. OSPF 는 router ospf 아래에서 nsf, BGP 는 bgp graceful-restart 로 켭니다.
확인: show redundancy, show redundancy states 의 STANDBY HOT. 계획된 전환은 redundancy force-switchover 로 하고 작업 시간에 진행합니다.

## etherchannel | EtherChannel(LACP) 이 안 묶임 | 이더채널 port-channel lacp suspended 묶이지 pagp 모드 안 묶여 않음 | b_1718_lyr2_9300_cg:101-107
확인: show etherchannel summary. P 는 묶임, s 는 suspended, I 는 따로 동작, D 는 내려감입니다.
모드 조합: LACP 는 active-active, active-passive 만 됩니다. passive-passive 는 안 묶입니다. PAgP 는 desirable-desirable, desirable-auto. on 은 협상 없이 묶으므로 양쪽 다 on 이어야 합니다.
멤버 포트끼리 같아야 하는 값: 속도, 듀플렉스, access/trunk, 허용 VLAN, native VLAN, MTU.
한쪽만 on 이면 루프가 생길 수 있어 LACP active 를 권합니다. 설정은 물리 포트가 아니라 port-channel 인터페이스에서 바꿉니다.

## etherchannel-lb | EtherChannel 한 회선만 많이 쓰임 | 부하분산 load-balance 쏠림 해시 포트채널 쏠려 한쪽 src-dst | b_1718_lyr2_9300_cg:105-117
트래픽은 패킷 단위가 아니라 흐름 단위로 나뉩니다. 출발지와 목적지가 같으면 항상 같은 회선으로 가므로, 두 서버 사이 복사 하나가 한 회선 속도를 넘지 못합니다.
확인: show etherchannel load-balance, show interfaces <포트> 의 사용률.
조치: port-channel load-balance src-dst-ip 또는 포트까지 보는 src-dst-mixed-ip-port 로 바꿉니다. 장비 전체에 적용됩니다.

## lacp-minlinks | LACP 최소 회선 수와 최대 회선 수 | min-links max-bundle hot-standby 대기 | b_1718_lyr2_9300_cg:107
min-links: 살아 있는 회선이 정한 수보다 적으면 채널을 내립니다. 대역폭이 모자란 길 대신 다른 길로 돌리고 싶을 때 씁니다. port-channel min-links <수>.
max-bundle: 실제로 쓰는 회선 수를 제한하고 나머지는 대기(hot-standby)로 둡니다. lacp max-bundle <수>.

## udld | UDLD 로 단방향 링크 찾기 | udld 광케이블 한쪽 방향 단방향 err-disabled aggressive | b_1718_lyr2_9300_cg:205
광케이블 한 가닥만 끊기면 한쪽은 링크가 살아 있다고 봅니다. UDLD 는 서로 신호를 확인해 단방향이면 포트를 내립니다.
설정: 전역 udld enable(광 포트에 적용), 포트별 udld port aggressive. 양쪽 장비에 모두 켜야 합니다.
걸린 포트는 err-disabled 가 됩니다. 케이블과 모듈을 고친 뒤 shutdown / no shutdown 하거나 udld reset 을 씁니다. 자동 복구는 errdisable recovery cause udld.

## bpduguard | 포트가 err-disabled 로 내려감 | errdisable bpduguard port-security 포트차단 자동복구 recovery | b_1718_lyr2_9300_cg:205
이유 확인: show interfaces status err-disabled, show logging.
흔한 이유: BPDU Guard(단말 포트에 스위치가 연결됨), port-security 위반, UDLD, EtherChannel 설정 불일치, DHCP snooping 이나 ARP 검사의 속도 제한 초과.
복구: 원인을 없앤 뒤 shutdown, no shutdown. 자동 복구는 errdisable recovery cause <이유> 와 errdisable recovery interval <초>(기본 300초).
원인을 그대로 두고 자동 복구만 켜면 계속 내려갔다 올라옵니다.

## trunk-vlan | 트렁크로 특정 VLAN 만 통신 안 됨 | trunk allowed vlan 허용 native 안됨 만 안 넘어가 옆 스위치 | b_1718_vlan_9300_cg:60-65
show interfaces trunk 의 네 묶음을 차례로 봅니다: 허용된 VLAN, 실제로 있는 VLAN, STP 가 열어 둔 VLAN.
흔한 원인: 양쪽 허용 목록이 다름, VLAN 을 만들지 않음, STP 가 막음, VTP pruning.
추가할 때는 switchport trunk allowed vlan add <번호>. add 를 빼면 기존 목록이 통째로 바뀌어 다른 VLAN 이 끊깁니다.
기본값은 모든 VLAN 허용입니다. 필요한 것만 허용하면 루프와 브로드캐스트 범위가 줄어듭니다.

## native-vlan | Native VLAN 불일치 | native vlan mismatch cdp 로그 태그 없음 네이티브 브이랜 불일치 | b_1718_vlan_9300_cg:62
native VLAN 은 트렁크에서 태그 없이 다니는 VLAN 입니다. 양쪽이 다르면 서로 다른 VLAN 이 이어져 루프나 정보 노출이 생길 수 있습니다.
로그: %CDP-4-NATIVE_VLAN_MISMATCH. 확인: 양쪽에서 show interfaces trunk.
권장: 쓰지 않는 VLAN 을 native 로 정하고 양쪽을 같게 맞춥니다. switchport trunk native vlan <번호>.

## dtp | 트렁크 자동 협상(DTP) 끄기 | dtp dynamic auto desirable nonegotiate 협상 | b_1718_vlan_9300_cg:59-60
기본 모드는 dynamic auto 입니다. 양쪽 다 auto 면 트렁크가 되지 않고 access 로 남습니다.
권장: 스위치 사이는 switchport mode trunk, 단말은 switchport mode access 로 고정하고 switchport nonegotiate 로 DTP 를 끕니다. 끄지 않으면 단말이 트렁크를 유도할 수 있습니다.
nonegotiate 를 쓰면 상대도 직접 트렁크로 설정해야 합니다.

## vtp | VTP 때문에 VLAN 이 모두 사라짐 | vtp revision number 도메인 transparent 삭제 사고 | b_1718_vlan_9300_cg:13-17
VTP 도메인에서는 revision 번호가 가장 큰 장비의 VLAN 목록을 모두가 따릅니다. 다른 곳에서 쓰던 스위치를 그대로 연결하면 번호가 커서 전체 VLAN 이 지워질 수 있습니다.
연결 전에: show vtp status 로 번호를 보고, 모드를 transparent 로 바꿨다가 되돌리면 0이 됩니다.
권장: VTP 를 쓸 필요가 없으면 transparent 나 off. 쓴다면 비밀번호와 VTP 버전 3. 버전 1, 2 는 확장 VLAN(1006~4094)을 전달하지 않습니다.

## voice-vlan | IP 전화와 PC 를 한 포트에 연결 | voice vlan 음성 전화 access cdp qos | b_1718_vlan_9300_cg:52
access 포트에 데이터 VLAN 과 음성 VLAN 을 함께 줍니다.
설정: switchport mode access, switchport access vlan <데이터>, switchport voice vlan <음성>, spanning-tree portfast.
전화기는 CDP 나 LLDP-MED 로 음성 VLAN 번호를 받아 태그를 붙입니다. 전화가 다른 대역 주소를 받으면 cdp enable 과 lldp run 을 확인합니다.
포트 보안을 쓰면 전화와 PC 를 합쳐 MAC 이 2~3개 필요합니다.

## rapid-pvst | Catalyst 9000 의 기본 STP 모드 | rapid-pvst mst pvst 모드 기본값 혼용 | b_1718_lyr2_9300_cg:27-30
기본은 Rapid PVST+ 이고 VLAN 마다 STP 를 따로 계산합니다. VLAN 이 아주 많으면 묶어서 계산하는 MST 를 씁니다.
hello 2초, max age 20초, forward delay 15초가 기본값입니다. 보통 바꾸지 않습니다.
MST 는 모든 장비의 이름, revision, VLAN 묶음이 같아야 한 구역이 됩니다. 확인: show spanning-tree mst configuration.

## install-mode | Catalyst 9300 OS 업그레이드 순서 | ios xe 업그레이드 install add activate commit packages.conf 이미지 교체 | b_1718_sys_mgmt_9300_cg:71-72
준비: 릴리스 노트 확인, 설정 백업, show version 으로 INSTALL 모드 확인, dir flash: 로 용량 확인, 이미지 해시 확인(verify /md5).
순서: 1) copy 로 이미지를 flash 에 올림 2) boot system flash:packages.conf 와 write memory 3) install add file flash:<이미지>.bin activate commit. 재부팅됩니다.
나눠서 하면: install add → install activate → 확인 → install commit. commit 전에는 자동 되돌리기 시간이 돌아서, 시간 안에 commit 하지 않으면 이전 버전으로 돌아갑니다.
되돌리기: commit 전 install abort. 정리: install remove inactive. 스택은 모든 멤버가 함께 재부팅됩니다.

## bundle-mode | install 모드와 bundle 모드 차이 | bundle install packages.conf 부팅방식 전환 | b_1718_sys_mgmt_9300_cg:71
install 모드는 풀어 놓은 패키지(packages.conf)로, bundle 모드는 .bin 파일 하나로 부팅합니다. 권장은 install 모드이고 메모리를 덜 쓰며 패치와 자동 업그레이드를 쓸 수 있습니다.
확인: show version 맨 아래 Mode. 전환: boot 변수를 flash:packages.conf 로 바꾸고 install add file flash:<이미지>.bin activate commit.

## config-rollback | 설정 되돌리기 | archive configure replace rollback 복구 변경 전 되돌림 자동 설정 실수 예전 설정 되돌리기 | b_1718_sys_mgmt_9300_cg:252
미리 켜기: archive 아래 path flash:backup, write-memory, maximum 10.
작업 전 저장: copy running-config flash:before.cfg.
되돌리기: configure replace flash:before.cfg. copy startup running 은 합치기라 추가한 줄이 남지만, configure replace 는 차이를 계산해 똑같이 만듭니다.
원격 작업 안전장치: configure terminal revert timer <분> 으로 들어가서 바꾸고, 정상이면 configure confirm. 확인하지 않으면 자동으로 되돌아갑니다(archive 설정 필요).

## sdm | SDM 템플릿과 테이블 한도 | sdm prefer tcam 라우팅 mac 개수 한도 초과 | b_1718_sys_mgmt_9300_cg:163-164
스위치는 하드웨어 표(TCAM)를 MAC, 경로, ACL 용으로 나눠 씁니다. 역할에 맞는 템플릿을 고르면 필요한 표가 커집니다.
확인: show sdm prefer, 사용량은 show platform hardware fed switch active fwd-asic resource tcam utilization.
바꾸기: sdm prefer <템플릿> 후 재부팅해야 적용됩니다. 표가 차면 새 경로나 ACL 이 하드웨어에 올라가지 못해 일부만 통신이 안 되거나 CPU 로 처리됩니다.

## pw-recovery | Catalyst 9300 비밀번호 분실 복구 | 비밀번호 잊어버림 rommon ignore startup mode 버튼 스위치 비번 분실 잊음 | b_1718_sys_mgmt_9300_cg:358-370
장비 앞에서 콘솔로만 할 수 있고 재부팅이 필요합니다.
순서: 1) 전원을 켜면서 MODE 버튼을 눌러 switch: 프롬프트로 들어감 2) SWITCH_IGNORE_STARTUP_CFG=1 3) boot 4) enable 후 copy startup-config running-config 5) 새 비밀번호 설정 6) no system ignore startupconfig switch all 7) write memory.
no service password-recovery 가 설정된 장비는 기존 설정을 지우는 데 동의해야 복구할 수 있습니다.

## poe | PoE 전원이 안 나옴 | power inline 전력 부족 ap 카메라 전화 전원 imax | b_1718_int_and_hw_9300_cg:130
확인: show power inline (전체와 남은 전력), show power inline <포트> detail.
흔한 원인: 스위치 전력 예산 초과, 포트가 power inline never, 케이블 불량(4쌍 필요), 장비가 요구하는 규격 미지원.
포트 최대 전력: PoE(802.3af) 15.4W, PoE+(802.3at) 30W, UPOE 60W, UPOE+(802.3bt) 90W.
조치: 전원 모듈 추가, 필요 없는 포트 끄기, power inline static max <mW> 로 확보. 다시 켜기는 power inline never 후 auto.
Perpetual PoE 를 켜면 스위치가 재부팅해도 단말 전원이 유지됩니다.

## mtu-jumbo | 점보 프레임 설정 | mtu 9000 jumbo system mtu 서버 스토리지 giants | b_1718_int_and_hw_9300_cg:97
경로의 모든 장비가 같은 크기를 지원해야 합니다. 한 곳이라도 작으면 큰 프레임이 버려집니다.
Catalyst 9300: 전역 system mtu <값>. Nexus: 포트별 mtu 9216.
확인: 서버에서 조각 금지로 ping. 리눅스 ping -M do -s 8972 <IP>, 윈도우 ping -f -l 8972 <IP>, ESXi vmkping -d -s 8972 <IP>. 8972 는 9000 에서 헤더 28바이트를 뺀 값입니다.
라우팅 인터페이스는 OSPF 이웃 MTU 도 함께 맞춥니다.

## duplex | 느리고 CRC 오류가 늘어남 | crc duplex 듀플렉스 오류 속도 케이블 느림 late collision 광 세기 에러가 계속 늘어 인터페이스 | b_1718_int_and_hw_9300_cg:53-54
CRC 와 input error 가 늘면 케이블, 광모듈, 패치 불량을 먼저 의심합니다. late collision 이 늘면 듀플렉스 불일치(한쪽 auto, 한쪽 고정)입니다.
확인: show interfaces <포트> 의 CRC, late collision, duplex. 광은 show interfaces transceiver detail 로 수신 세기와 기준값을 봅니다.
조치 전에 clear counters <포트> 로 초기화하고 다시 늘어나는지 봅니다. 양쪽을 모두 auto 로 두는 것이 기본입니다.

## dot1x | 802.1X 인증이 안 됨 | dot1x 인증 실패 radius ise mab 유선 접속 authentication | b_1718_sec_9300_cg:197-275
확인: show authentication sessions interface <포트> details 로 상태, 인증 방법, 받은 VLAN 과 ACL 을 봅니다. show aaa servers 로 RADIUS 서버가 UP 인지 봅니다.
스위치 필수 설정: aaa new-model, dot1x system-auth-control, 포트의 authentication port-control auto, dot1x pae authenticator, mab.
기본 순서는 802.1X, MAB, 웹 인증입니다. 프린터처럼 802.1X 를 못 하는 단말은 MAB 로 넘어가는데, 시간이 걸려 DHCP 가 먼저 실패할 수 있습니다. dot1x timeout tx-period 를 줄입니다.
실패 이유는 ISE 의 RADIUS Live Logs 에 나옵니다. 처음 도입할 때는 authentication open 으로 막지 않고 기록만 봅니다.

## dot1x-hostmode | 802.1X 포트 모드 고르기 | host-mode single multi-domain multi-auth multi-host 전화 허브 | b_1718_sec_9300_cg:626
single-host: 단말 하나만. multi-domain: 전화 하나와 PC 하나. multi-auth: 여러 단말을 각각 인증(권장되는 일반 사무실 설정). multi-host: 첫 단말만 인증하면 나머지는 그냥 통과하므로 권하지 않습니다.
설정: authentication host-mode multi-auth.

## dot1x-critical | RADIUS 서버가 죽었을 때 단말 통신 유지 | critical vlan server dead 인증서버 장애 ise 다운 radius 서버가 죽으면 사용자들 | b_1718_sec_9300_cg:640
서버가 모두 응답하지 않으면 새 단말이 붙지 못합니다. 비상용 VLAN 으로 붙게 해 둡니다.
설정: authentication event server dead action authorize vlan <번호>, 음성은 authentication event server dead action authorize voice, 복구되면 다시 인증하도록 authentication event server alive action reinitialize.
서버를 죽은 것으로 보는 기준: radius-server dead-criteria time 5 tries 3, radius-server deadtime 15.

## dhcp-snooping | DHCP Snooping 을 켜니 주소를 못 받음 | 사설 dhcp 공유기 차단 trust option82 snooping 스누핑 켰더니 ip 주소 못 받아 | b_1718_ip_9300_cg:43
공유기 같은 가짜 DHCP 서버를 막는 기능입니다. 서버 쪽으로 가는 포트를 trust 로 지정하지 않으면 정상 응답도 버립니다.
설정: ip dhcp snooping, ip dhcp snooping vlan <번호>, 업링크와 서버 포트에 ip dhcp snooping trust. 단말 포트는 ip dhcp snooping limit rate 15 정도.
서버나 릴레이가 Option 82 때문에 거절하면 no ip dhcp snooping information option 을 씁니다.
확인: show ip dhcp snooping, show ip dhcp snooping binding.

## dai | ARP 스푸핑 막기 (Dynamic ARP Inspection) | arp inspection 스푸핑 위조 고정ip 차단됨 막는 방법 | b_1718_sec_9300_cg:491-494
DHCP snooping 이 만든 IP-MAC 표와 다른 ARP 를 버립니다. 그래서 DHCP snooping 을 먼저 켜야 합니다.
설정: ip arp inspection vlan <번호>, 스위치 사이 포트에 ip arp inspection trust.
고정 IP 단말은 표에 없어 막힙니다. arp access-list 로 따로 허용합니다.
ARP 가 제한 속도(기본 초당 15개)를 넘으면 포트가 err-disabled 됩니다. 확인: show ip arp inspection statistics.

## ip-source-guard | IP 를 마음대로 바꾼 단말 막기 | ip source guard verify source 고정아이피 도용 | b_1718_sec_9300_cg:485-487
DHCP 로 받은 IP 가 아닌 주소로 보내는 트래픽을 포트에서 버립니다. DHCP snooping 이 켜져 있어야 합니다.
설정: 단말 포트에 ip verify source, MAC 까지 보려면 ip verify source mac-check. 고정 IP 단말은 ip source binding 으로 등록합니다.
확인: show ip verify source.

## port-security | 포트에 정해진 PC 만 연결 | port-security mac 제한 sticky violation 위반 허가된 pc 만 연결 맥 주소 | b_1718_sec_9300_cg:809
설정: switchport port-security, switchport port-security maximum <수>, switchport port-security mac-address sticky.
위반 처리: shutdown(기본, 포트를 내림), restrict(버리고 기록), protect(조용히 버림).
확인: show port-security interface <포트>, show port-security address. IP 전화가 있으면 최대 수를 3 정도로 둡니다.
단말이 많이 바뀌는 곳은 802.1X 가 관리하기 쉽습니다.

## storm-control | 브로드캐스트 폭주 제한 | storm-control broadcast multicast 레벨 차단 | b_1718_sec_9300_cg:742
포트로 들어오는 브로드캐스트, 멀티캐스트가 정한 양을 넘으면 버립니다. 루프의 피해를 줄여 주지만 루프 자체를 없애지는 못합니다.
설정: storm-control broadcast level pps 1k, storm-control multicast level pps 2k, 필요하면 storm-control action trap 또는 shutdown.
평소 양을 먼저 재고 넉넉하게 정합니다. 확인: show storm-control.

## copp | CPU 보호(CoPP) | control plane policing cpu 보호 드롭 ping 손실 | b_1718_sec_9300_cg:817
장비 CPU 로 올라오는 트래픽을 종류별로 제한해 라우팅과 STP 를 보호합니다. Catalyst 9000 은 기본으로 켜져 있습니다.
스위치 자기 IP 로 보낸 ping 이 가끔 빠지는데 통과하는 통신은 정상이면 CoPP 가 ICMP 를 제한한 것일 수 있습니다.
확인: show platform hardware fed switch active qos queue stats internal cpu policer 에서 드롭이 늘어나는 항목을 봅니다.

## acl-order | ACL 이 생각대로 안 먹음 | acl 순서 deny 암묵 와일드카드 방향 remark 번호 permit 넣었는데 다른 통신 다 막힘 막혔어 | b_1718_sec_9300_cg:408-436
위에서부터 먼저 맞는 줄 하나만 적용되고, 맨 끝에는 보이지 않는 deny 가 있습니다. 마지막에 deny ip any any log 를 넣으면 막힌 것을 볼 수 있습니다.
방향: in 은 장비로 들어올 때, out 은 나갈 때입니다. 장비가 스스로 만든 트래픽은 out ACL 에 걸리지 않습니다.
마스크는 와일드카드(0.0.0.255)입니다. 표준 ACL 에서 마스크를 빼면 호스트 하나로 봅니다.
중간에 넣기: ip access-list extended <이름> 에서 줄 번호를 앞에 붙입니다. 확인: show access-lists 의 match 수.

## hsrp-basic | HSRP 설정과 버전 차이 | hsrp standby 가상ip 게이트웨이 이중화 v1 v2 그룹 | b_1718_ip_9300_cg:113
설정: standby version 2, standby <그룹> ip <가상IP>, standby <그룹> priority 110, standby <그룹> preempt.
우선순위 기본값은 100이고 높은 쪽이 액티브입니다. preempt 가 없으면 원래 장비가 살아나도 돌아오지 않습니다.
버전 1: 그룹 0~255, 224.0.0.2. 버전 2: 그룹 0~4095, 224.0.0.102. 양쪽 버전이 다르면 서로 못 알아봅니다.
업링크가 죽으면 넘기려면 track 을 걸어 우선순위를 낮춥니다. 확인: show standby brief.

## fhrp-diff | HSRP, VRRP, GLBP 차이 | 게이트웨이 이중화 비교 표준 부하분산 | b_1718_ip_9300_cg:91-110
HSRP: Cisco 전용, 액티브 하나와 스탠바이 하나. VRRP: 표준이라 다른 제조사와 함께 쓸 수 있고 선점이 기본으로 켜져 있습니다. GLBP: Cisco 전용, 한 그룹에서 여러 장비가 나눠 처리합니다.
HSRP 로 나누려면 VLAN 마다 액티브를 다르게 둡니다. 이때 STP 루트도 같은 장비로 맞춰야 트래픽이 돌아가지 않습니다.

## dhcp-fail | PC 가 169.254 주소를 받음, DHCP 실패 | 169.254 apipa ip할당 못받음 relay helper 주소 | b_1718_ip_9300_cg:43-63
169.254 주소는 DHCP 응답을 받지 못했다는 뜻입니다.
순서: 1) 포트의 VLAN 이 맞는지 2) 게이트웨이 SVI 에 ip helper-address <서버> 가 있는지 3) 서버에서 그 대역으로 돌아오는 경로 4) 서버 주소 풀이 남았는지(show ip dhcp pool, show ip dhcp binding) 5) DHCP snooping 의 trust 포트.
스위치가 DHCP 서버면 ip dhcp excluded-address 로 게이트웨이 주소를 빼 둡니다.
PortFast 가 없으면 포트가 열리기 전에 요청이 끝나 실패할 수 있습니다.

## ospf-cost | OSPF 경로가 느린 회선으로 감 | cost reference-bandwidth 비용 대역폭 경로 선택 | b_1718_rtng_9300_cg:145
비용은 기준 대역폭을 인터페이스 대역폭으로 나눈 값이고 최소가 1입니다. IOS 의 기준은 100Mbps 라서 1G, 10G, 100G 가 모두 1이 되어 구분하지 못합니다.
조치: 모든 라우터에 똑같이 auto-cost reference-bandwidth 100000(100G 기준)을 넣거나, 인터페이스에 ip ospf cost <값> 을 직접 줍니다. NX-OS 의 기준은 40G 라 섞어 쓰면 맞춰야 합니다.
확인: show ip ospf interface brief, show ip route <대역>.

## eigrp-stub | EIGRP 지점 라우터를 stub 으로 | eigrp stub 지점 query sia active 범위 | b_1718_rtng_9300_cg:194
본사가 지점에 경로를 물어보지 않게 해서 SIA(Stuck in Active)를 줄이고, 지점이 본사 사이의 통로가 되는 것을 막습니다.
설정(지점): router eigrp <AS> 아래 eigrp stub connected summary. 지점의 정적 경로를 알리려면 static 도 붙입니다.
확인(본사): show ip eigrp neighbors detail 에 Stub Peer 표시.

## pbr | 정책 기반 라우팅(PBR) | route-map set ip next-hop 출발지별 경로 회선 나누기 부서 다른 출발지 기준 특정 부서만 보내고 싶어 | b_1718_rtng_9300_cg:99-113
출발지나 포트에 따라 다른 회선으로 보낼 때 씁니다.
설정: ACL 로 대상을 고르고, route-map 에서 match ip address 와 set ip next-hop, 트래픽이 들어오는 인터페이스에 ip policy route-map <이름>.
안 먹으면: 나가는 쪽이 아니라 들어오는 인터페이스에 걸었는지, 다음 홉이 직접 연결된 살아 있는 주소인지 봅니다. 장비가 스스로 만든 트래픽은 ip local policy 가 따로 필요합니다.
확인: show route-map 의 match 수.

## bfd | BFD 의 역할 | bfd 빠른감지 수렴 장애감지 interval | b_1718_rtng_9300_cg:10
링크는 살아 있는데 상대가 죽은 상황을 1초 안쪽으로 알아내 OSPF, BGP 등에 알려 줍니다.
설정: 인터페이스에 bfd interval 300 min_rx 300 multiplier 3, 프로토콜에 bfd all-interfaces 또는 neighbor <IP> fall-over bfd. 양쪽에 모두 필요합니다.
300ms 를 3번 놓치면 900ms 에 끊긴 것으로 봅니다. 너무 짧으면 CPU 가 바쁠 때 정상인데도 끊깁니다. 확인: show bfd neighbors details.

## span | 스위치에서 패킷 복사해 보기(SPAN) | 미러링 monitor session wireshark 캡처 rspan erspan 트래픽 복사 와이어샤크 | b_1718_nmgmt_9300_cg:127-165
설정: monitor session 1 source interface <포트> both, monitor session 1 destination interface <포트>. 확인: show monitor.
한 세션에 포트와 VLAN 을 섞어 출발지로 쓸 수 없습니다. 목적지 포트는 일반 통신을 하지 못합니다.
다른 스위치로 보내려면 RSPAN(전용 VLAN), 라우팅 구간을 넘기려면 ERSPAN 을 씁니다.
출발지 합계가 목적지 속도보다 크면 일부가 빠집니다. 끝나면 no monitor session 1.

## epc | 장비 안에서 패킷 캡처(EPC) | monitor capture 내장 캡처 pcap wireshark 스위치 자체 패킷 | b_1718_nmgmt_9300_cg:183-185
PC 를 연결하지 않고 장비가 직접 캡처합니다.
순서: monitor capture CAP interface <포트> both, monitor capture CAP match ipv4 host <IP> any, monitor capture CAP start, 잠시 뒤 monitor capture CAP stop, show monitor capture CAP buffer brief.
파일로 저장: monitor capture CAP export location flash:cap.pcap. 끝나면 no monitor capture CAP.
Catalyst 9300 에서는 물리 포트에서만 되고 port-channel 과 SVI 는 안 됩니다. CPU 를 쓰므로 조건을 좁히고 짧게 합니다.

## snmp-v3 | SNMPv3 설정 | snmpv3 authpriv 그룹 사용자 암호화 보안 | b_1718_nmgmt_9300_cg:90-93
설정: snmp-server group MON v3 priv, snmp-server user nms MON v3 auth sha <암호> priv aes 128 <암호>.
사용자는 show running-config 에 나오지 않습니다. show snmp user 로 확인합니다.
엔진 ID 가 바뀌면 사용자를 다시 만들어야 합니다. trap 은 받았는지 확인하지 않고, inform 은 확인을 받습니다. inform 은 v2c 부터 됩니다.

## netflow | NetFlow 로 누가 많이 쓰는지 보기 | flexible netflow 트래픽 분석 상위 사용자 exporter 누가 대역폭 많이 쓰는지 사용량 | b_1718_nmgmt_9300_cg:231
구성: flow record(무엇을 모을지), flow exporter(어디로 보낼지), flow monitor(둘을 묶음)를 만들고 인터페이스에 ip flow monitor <이름> input.
장비에서 바로 보기: show flow monitor <이름> cache sort highest counter bytes top 10.
exporter 의 출발지는 루프백으로 고정하고, 수집 서버의 UDP 포트를 방화벽에서 엽니다. active timeout 은 60초로 줄이면 그래프가 자연스럽습니다.

## qos-9300 | Catalyst 9300 QoS 기본 동작과 큐 드롭 | mqc trust dscp 큐 output drops 버퍼 softmax | b_1718_qos_9300_cg:14-45
기본으로 들어온 DSCP 값을 그대로 믿고 유지합니다. 예전 모델의 mls qos trust 명령은 없습니다.
순간적으로 몰려 output drops 가 늘면 버퍼가 모자란 것입니다. qos queue-softmax-multiplier 1200 으로 포트가 공용 버퍼를 더 빌려 쓰게 합니다.
우선 큐는 priority level 1 에 음성, 큐별로 queue-buffers ratio 로 버퍼를 나눕니다.
확인: show platform hardware fed switch active qos queue stats interface <포트>.

## auto-qos | IP 전화용 Auto QoS | auto qos voip cisco-phone 음성 자동 설정 | b_1718_qos_9300_cg:13-16
auto qos voip cisco-phone 은 CDP 로 Cisco 전화가 확인될 때만 표시를 믿고 음성 큐를 만들어 줍니다. 업링크에는 auto qos trust dscp 를 씁니다.
화상 전화에 이 명령을 쓰면 영상 표시가 덮어써집니다. SVI 에는 쓸 수 없습니다.
적용 뒤 만들어진 설정을 show auto qos 로 확인합니다.

## ios-harden | 스위치, 라우터 보안 기본 설정 | 보안강화 hardening 취약점 점검 ssh 텔넷 비밀번호 시스코 장비 보안 기본 설정 체크리스트 | 13608-21:9-46
접속: 텔넷 대신 SSH(ip ssh version 2, transport input ssh), VTY 에 access-class 로 관리 대역만 허용, exec-timeout 10 0.
비밀번호: algorithm-type scrypt secret 을 씁니다. type 7 은 쉽게 풀립니다. 계정은 AAA(TACACS+)로 관리하고 서버가 죽을 때를 위해 로컬 계정을 하나 둡니다.
끄기: no ip http server, 쓰지 않는 no ip http secure-server. 인터페이스에서 no ip redirects, no ip proxy-arp.
SNMP 는 v3 를 쓰고, v2c 면 읽기 전용에 ACL 을 겁니다. NTP 인증과 원격 로그 저장도 함께 합니다.
