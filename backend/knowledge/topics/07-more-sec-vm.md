# 보안, 무선, VMware 더 보기
# 공식 문서를 읽고 직접 쓴 요약. 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)"

## fw-static-nat | ASA 로 내부 서버를 인터넷에 공개 | static nat 포트포워딩 서버 공개 object network 외부 접속 | asa-922-firewall-config:26
설정: object network WEB 에 host 10.1.1.5 와 nat (dmz,outside) static <공인IP> service tcp 443 443, access-list OUT extended permit tcp any host 10.1.1.5 eq 443, access-group OUT in interface outside.
ACL 목적지는 공인 IP 가 아니라 실제 주소입니다. 바깥 인터페이스 주소를 같이 쓰려면 static interface service tcp 443 443.
확인: packet-tracer input outside tcp 8.8.8.8 1234 <공인IP> 443. 공인 IP 가 인터페이스 대역 밖이면 통신사가 그 대역을 ASA 로 보내 줘야 합니다.

## fw-hairpin | 내부에서 공인 IP 로 내부 서버 접속 | nat loopback hairpin dns doctoring 내부 접속 공인주소 사내에서 공인 도메인으로 우리 서버 안 돼 | asa-922-firewall-config:201
밖에서는 되는데 사내에서 공인 주소로는 안 되는 경우입니다.
가장 좋은 방법: 사내 DNS 가 내부 주소를 알려 주게 합니다. 바깥 DNS 를 쓴다면 NAT 규칙에 dns 를 붙여 ASA 가 응답을 내부 주소로 바꾸게 합니다(DNS inspect 필요).
꼭 공인 주소로 돌려야 하면 같은 인터페이스로 나가는 NAT 과 same-security-traffic permit intra-interface 를 씁니다.

## fw-transparent | 투명 모드 방화벽 | transparent mode bvi bridge group 투명 라우팅 모드 차이 주소 변경 없이 | asa-922-general-config:247
라우팅 모드는 방화벽이 게이트웨이가 되고, 투명 모드는 스위치처럼 중간에 끼워 주소를 바꾸지 않고 검사합니다. 관리용으로 BVI 주소 하나가 필요합니다.
전환 명령 firewall transparent 는 설정을 지우므로 먼저 백업합니다. BPDU 나 라우팅 프로토콜은 따로 허용해야 할 수 있습니다.

## fw-context | ASA 를 여러 대처럼 나눠 쓰기 | multiple context 가상 방화벽 changeto system admin | asa-922-general-config:273
고객이나 부서마다 정책을 완전히 나눌 때 씁니다. system 에서 인터페이스를 나눠 주고 각 context 에서 정책을 만듭니다.
이동: changeto context <이름>, changeto system. 원격 접속 VPN 같은 일부 기능은 제한이 있습니다.
한 context 가 자원을 다 쓰지 않게 class 로 연결 수를 제한합니다. 저장은 write memory all.

## fw-vlan | ASA 포트 하나로 여러 구역 만들기 | subinterface vlan 트렁크 asa 서브인터페이스 nameif | asa-922-general-config:791
설정: interface GigabitEthernet0/1.10 에 vlan 10, nameif dmz, security-level 50, ip address. 물리 포트에는 nameif 를 주지 않고 no shutdown 만 합니다.
스위치 포트는 트렁크로 두고 해당 VLAN 을 허용합니다. nameif 가 없으면 트래픽이 지나가지 않습니다. 확인: show nameif, show interface ip brief.

## fw-ldap | ASA VPN 로그인을 AD 와 연결 | ldap active directory aaa-server 그룹 매핑 vpn 인증 | asa-922-general-config:1313
설정: aaa-server AD protocol ldap, aaa-server AD (inside) host <DC IP> 에 ldap-base-dn, ldap-naming-attribute sAMAccountName, ldap-login-dn, ldap-login-password, server-type microsoft. 암호 노출을 막으려면 ldap-over-ssl enable.
그룹별 정책은 ldap attribute-map 으로 memberOf 값을 group-policy 에 연결합니다.
시험: test aaa-server authentication AD host <IP> username <계정> password <암호>, debug ldap 255.

## fw-syslog | ASA 로그를 서버로 보내기 | asa logging host trap 302013 106023 로그 번호 | asa-922-general-config:1475
설정: logging enable, logging timestamp, logging trap informational, logging host inside <서버>.
자주 보는 번호: 106023 ACL 에 막힘, 302013 과 302014 연결 시작과 끝(끝난 이유가 있음), 305011 NAT 생성, 113019 VPN 세션 종료.
TCP 로 보내는 설정에서 서버가 죽으면 새 연결을 막을 수 있어 logging permit-hostdown 을 함께 넣습니다. 너무 많으면 no logging message <번호>.

## fw-pwrecovery | ASA 비밀번호 분실 복구 | asa 비밀번호 잊음 rommon confreg 복구 잊어버렸 분실 | asa-922-general-config:1441
장비 종류에 따라 다릅니다. 예전 ASA 5500-X: 부팅 중 ESC 로 rommon 에 들어가 confreg 0x41, boot, enable(암호 없음), copy startup-config running-config, 새 암호 설정, config-register 0x01, write memory.
Firepower 와 Secure Firewall 본체에서 도는 ASA 는 FXOS 쪽 절차를 씁니다. no service password-recovery 가 걸려 있으면 설정을 지워야만 복구됩니다. 재부팅이 필요하므로 이중화 상태를 먼저 봅니다.

## fw-license | ASA Smart License 상태 | smart licensing 토큰 등록 out of compliance asa 3des 암호화 | asa-922-general-config:143
등록: license smart 에서 feature tier standard, 그다음 license smart register idtoken <토큰>. 확인: show license all.
DNS 와 시각, HTTPS 로 인터넷 접속이 필요합니다. 폐쇄망은 On-Prem 서버나 영구 예약 방식을 씁니다.
강한 암호화(3DES/AES) 권한이 없으면 VPN 과 ASDM 접속이 안 될 수 있습니다.

## fw-timeout | 방화벽을 지나는 오래된 연결이 끊김 | idle timeout 1시간 세션 끊김 db 커넥션 half-closed | asa-922-firewall-config:397
ASA 는 한 시간 동안 조용한 TCP 연결을 지웁니다. DB 연결처럼 오래 열어 두는 프로그램이 아침에 처음 쓸 때 오류가 나는 이유입니다.
가장 좋은 방법은 서버나 프로그램에서 keepalive 를 한 시간보다 짧게 켜는 것입니다.
방화벽에서는 해당 서버만 골라 policy-map 에서 set connection timeout idle 8:00:00 reset dcd. 전체 시간을 늘리면 연결 표가 찹니다.

## ftd-ha | FTD 이중화 구성 | ftd high availability 이중화 fmc 구성 조건 전환 | management-center-device-config-76:425
조건: 같은 모델과 버전, 같은 인터페이스, 같은 FMC 와 도메인, 배포하지 않은 변경이 없을 것. FMC 의 Devices → Add → High Availability 에서 묶습니다.
묶을 때 Snort 가 다시 시작되어 잠깐 끊길 수 있습니다. 전환은 Switch Active Peer, CLI 확인은 show high-availability config, show failover.

## ftd-ips | FTD 침입 방지 정책 고르기 | snort intrusion policy balanced 오탐 예외 규칙 업데이트 | management-center-device-config-76:1863
기본 정책은 Balanced Security and Connectivity 가 무난합니다. 처음에는 탐지만 하고 기록을 보면서 오탐을 정리한 뒤 차단으로 바꿉니다.
오탐은 규칙 전체를 끄기보다 해당 서버에만 예외(suppression, pass)를 줍니다. Access Control 규칙에 Intrusion 정책을 연결해야 검사됩니다. 규칙(LSP) 업데이트는 자동으로 받고 배포까지 예약합니다.

## ftd-url | 유해 사이트와 악성 주소 막기 | url filtering security intelligence 카테고리 차단 악성 ip | management-center-device-config-76:1827
Security Intelligence 는 알려진 악성 IP, 도메인을 정책 앞단에서 막습니다. 가볍고 효과가 커서 먼저 켭니다.
URL 분류 차단은 별도 라이선스가 필요합니다. HTTPS 는 주소(SNI) 단위까지만 보이고, 페이지 단위로 보려면 복호화가 필요합니다. QUIC(UDP 443)을 막아야 제대로 적용되는 경우가 있습니다.

## ftd-decrypt | HTTPS 복호화 검사 | ssl decryption resign known key 인증서 복호화 부작용 https 내용까지 검사 | management-center-device-config-76:1881
나가는 트래픽은 Decrypt-Resign(사내 CA 로 다시 서명), 우리 서버로 들어오는 것은 Decrypt-Known Key(서버 인증서와 키)를 씁니다.
단말에 사내 CA 를 믿게 배포해야 경고가 안 나옵니다. 은행, 의료, 인증서를 고정한 앱은 제외합니다.
성능이 크게 줄고 개인정보 문제가 있으므로 대상과 고지를 먼저 정합니다.

## fmc-backup | FMC 백업과 복구 | fmc 백업 restore 이벤트 구성 교체 rma | management-center-admin-76:549
Tools → Backup/Restore 에서 설정과 이벤트를 나눠 백업하고 원격 저장소로 보냅니다. 예약은 Scheduling 에서 합니다.
복구는 같은 모델과 같은 버전, 같은 규칙 업데이트 수준이어야 합니다. 장비(FTD) 백업은 FMC 에서 따로 만들어 둡니다. FMC 가 죽어도 FTD 는 마지막 정책으로 계속 동작합니다.

## ise-profile | ISE 가 단말 종류를 알아보는 방법 | profiling probe 단말 식별 프린터 전화 iot 분류 | b_ise_admin_3_4:881
DHCP, RADIUS, HTTP, SNMP 등의 정보로 단말 종류를 추측해 정책에 씁니다. 스위치의 device-tracking 과 device-sensor, ISE 로 향하는 DHCP 릴레이(ip helper-address 추가)가 있어야 정확해집니다.
MAC 만 보고 허용하는 MAB 단말에 프로파일을 조건으로 붙이면 MAC 을 흉내 낸 PC 를 일부 걸러 낼 수 있습니다. 완전한 방어는 아니므로 접근 범위를 좁히는 dACL 과 함께 씁니다.

## ise-guest | 방문자 무선 접속(Guest) | guest portal 방문자 와이파이 cwa redirect 포털 안뜸 | b_ise_admin_3_4:539
흐름: 단말이 MAB 로 붙음 → ISE 가 리다이렉트 주소와 ACL 을 내려 줌 → 포털 로그인 → CoA 로 다시 인증 → 인터넷 허용.
포털이 안 뜨면: 리다이렉트 ACL 에서 DNS 와 ISE 통신을 빼 줬는지, 단말이 ISE 이름을 DNS 로 찾는지, 포털 포트(8443), 인증서를 봅니다. 요즘 브라우저는 HTTPS 첫 화면에서는 포털이 안 뜨므로 http 주소로 확인합니다.
방문자 대역은 내부망으로 못 가게 방화벽에서 막습니다.

## ise-dacl | ISE 에서 권한을 내려 주는 방법 | dacl vlan 할당 authorization profile 적용 안됨 radius 속성 | b_ise_admin_3_4:1120
Authorization Profile 에 VLAN 번호, Downloadable ACL, 재인증 시간, 리다이렉트 등을 넣습니다.
VLAN 변경은 단말이 주소를 다시 받아야 해서 끊길 수 있고, dACL 은 주소 변화 없이 적용됩니다.
dACL 이 안 먹으면: 스위치의 device-tracking 으로 단말 IP 를 알고 있는지, 문법 오류, aaa authorization network 와 radius-server vsa send 설정을 봅니다. 확인: show authentication sessions interface <포트> details 의 ACS ACL.

## ise-posture | 백신과 패치 상태 검사(Posture) | posture 컴플라이언스 백신 패치 secure client 격리 | b_ise_admin_3_4:1322
접속한 PC 의 백신, 패치, 암호화 여부를 검사해 통과하기 전에는 치료용 서버만 허용합니다.
단말에 Secure Client 의 ISE Posture 모듈이 필요하고 상위 라이선스가 있어야 합니다. 상태가 Unknown 에 머물면 단말이 PSN 과 통신하는지(8443, 8905), 리다이렉트 ACL 과 클라이언트 배포 정책을 봅니다.

## ise-backup | ISE 백업과 업그레이드 순서 | ise 백업 repository 업그레이드 패치 순서 pan mnt | b_ise_admin_3_4:439
설정(Configuration)과 운영 기록(Operational)을 따로 백업합니다. 저장소(SFTP 등)를 먼저 등록하고 암호화 키를 따로 보관합니다. 내부 CA 인증서와 키는 CLI 의 application configure ise 에서 별도로 내보냅니다.
업그레이드는 보조 PAN 부터 시작해 MnT, PSN 순으로 나눠 진행하고 인증이 끊기지 않게 PSN 을 묶음별로 합니다. 스위치에 PSN 두 개 이상이 등록돼 있는지 먼저 봅니다.

## ise-ad | ISE 와 AD 연결 문제 | active directory join 실패 시각 dns 그룹 조회 도메인 | b_ise_admin_3_4:717
필요한 것: ISE 가 AD 의 DNS 를 쓰고 정방향, 역방향 이름이 맞을 것, 시각 차이 5분 이내, 컴퓨터 계정을 만들 권한, AD 통신 포트(TCP/UDP 53, 88, 389, 445, 464, TCP 3268, UDP 123).
상태와 원인은 External Identity Sources → Active Directory 의 Diagnostic Tool 로 봅니다. 연결된 뒤에는 정책에 쓸 그룹을 Groups 탭에서 불러와야 합니다.

## wlc-guest | 방문자 SSID 를 내부망과 나누기 | 방문자 무선 guest ssid 격리 anchor 내부망 차단 | c9800-best-practices:55
방문자 SSID 는 별도 VLAN 과 대역을 쓰고 방화벽에서 내부망을 막습니다. 단말끼리 통신은 P2P Blocking 으로 끊습니다.
본사 DMZ 로 바로 보내려면 Anchor 컨트롤러로 터널을 만듭니다. 방문자 VLAN 의 SVI 를 컨트롤러에 만들지 않는 것이 안전합니다. 속도 제한과 시간 제한도 겁니다.

## wlc-wpa3 | WPA3 로 바꿀 때 주의할 점 | wpa3 전환 sae pmf 호환 구형 단말 6ghz | c9800-best-practices:69
WPA3 는 관리 프레임 보호(PMF)가 필수이고 6GHz 에서는 WPA3 나 OWE 만 쓸 수 있습니다.
오래된 단말이 있으면 WPA2/WPA3 전환 모드를 쓰거나 SSID 를 나눕니다. 전환 모드에서도 붙지 못하는 단말이 있어 바코드 스캐너, 프린터부터 시험합니다.
접속 실패가 늘면 802.11r 과 PMF 조합을 의심합니다.

## wlc-channel | 무선 채널과 출력 자동 조정(RRM) | rrm dca tpc 채널 폭 출력 자동 간섭 dfs 레이더 와이파이 조정 | c9800-best-practices:103-111
자동 채널(DCA)과 자동 출력(TPC)을 쓰되 최소, 최대 출력을 정해 줍니다. 최대 출력으로 고정하면 AP 끼리 간섭하고 단말의 응답이 AP 에 닿지 않습니다.
채널 폭: 2.4GHz 는 20MHz, 5GHz 는 AP 가 촘촘하면 20 또는 40MHz. 80MHz 이상은 겹치지 않는 채널이 모자랍니다.
DFS 채널은 레이더가 잡히면 즉시 옮겨 가며 끊깁니다. 공항이나 군 시설 근처에서 자주 끊기면 DFS 채널을 뺍니다.

## wlc-upgrade | 무선 컨트롤러 업그레이드와 AP 끊김 줄이기 | 9800 업그레이드 predownload ap 이미지 미리 받기 issu | b_wl_17_15_cg:273
컨트롤러 버전이 바뀌면 AP 도 새 이미지를 받아 재부팅합니다. 미리 받게 하면 끊기는 시간이 크게 줄어듭니다.
순서: install add file bootflash:<이미지> → ap image predownload → show ap image 로 모두 끝났는지 확인 → install activate → 확인 → install commit.
이중화면 ISSU, 예비 컨트롤러가 있으면 N+1 순차 업그레이드를 씁니다. AP 모델이 새 버전에서 지원되는지 먼저 봅니다.

## wlc-rogue | 허가되지 않은 AP 찾기 | rogue ap 불법 공유기 탐지 차단 containment | b_wl_17_15_cg:1619
확인: Monitoring → Security → Rogue, show wireless wps rogue ap summary.
신호가 세고 유선에도 연결된 AP 가 가장 위험합니다. 스위치에서 MAC 을 찾아 포트를 끕니다: show mac address-table address <MAC>.
무선으로 강제로 끊는 기능(containment)은 이웃 회사 무선을 방해할 수 있어 법적 문제가 생길 수 있습니다. 예방은 802.1X 와 포트 보안입니다.

## vs-vcsa-install | vCenter 설치가 실패함 | vcsa 설치 실패 dns 정방향 역방향 stage 2 ntp fqdn | vmware-vsphere-8-0:1390
가장 흔한 원인은 DNS 입니다. 설치 전에 vCenter 이름의 정방향과 역방향 조회가 모두 맞아야 합니다. DNS 가 없으면 이름 대신 IP 로 설치하지만 나중에 바꾸기 어렵습니다.
두 단계로 진행됩니다. 1단계는 장비 배포, 2단계는 설정입니다. 2단계 전에 VM 스냅샷을 찍어 두면 실패해도 다시 할 수 있습니다. 시각은 ESXi 와 같은 NTP 를 씁니다. 용량은 Tiny 라도 메모리 14GB 정도가 필요합니다.

## vs-vswitch | 표준 스위치(vSS)와 분산 스위치(VDS) 차이 | vswitch vds dvs 분산 스위치 마이그레이션 차이 | vmware-vsphere-8-0:2186
vSS 는 호스트마다 따로 만들고, VDS 는 vCenter 에서 한 번에 관리합니다. VDS 는 Enterprise Plus 급 라이선스가 필요하고 LACP, 네트워크 자원 제어, 포트 미러링, 설정 백업을 지원합니다.
vCenter 가 죽어도 VDS 의 통신은 계속됩니다. 설정만 바꾸지 못합니다.
옮길 때는 업링크 하나씩, 관리 VMkernel 은 마지막에 옮깁니다. 관리용 포트 그룹 하나는 Ephemeral 바인딩으로 만들어 두면 vCenter 장애 때 직접 연결할 수 있습니다.

## vs-vmkernel | VMkernel 포트 종류 | vmk 관리 vmotion vsan 스토리지 트래픽 분리 tcp/ip stack | vmware-vsphere-8-0:2217
관리, vMotion, vSAN, iSCSI/NFS, FT, 복제 트래픽은 VMkernel 포트(vmk)를 씁니다. 종류마다 VLAN 을 나눕니다.
확인: esxcli network ip interface ipv4 get, 통신 시험은 vmkping -I vmk1 <IP>. 기본 게이트웨이는 관리용 하나이므로 다른 대역으로 가는 vMotion 은 전용 TCP/IP 스택을 씁니다.

## vs-iscsi | iSCSI 스토리지 연결 | iscsi 연결 타깃 port binding iqn chap 디스크 안보임 | vmware-vsphere-8-0:2395
순서: 1) iSCSI 전용 VMkernel 포트 두 개를 서로 다른 업링크로 2) 소프트웨어 iSCSI 어댑터 추가 3) 같은 대역이면 포트 바인딩 4) 스토리지 주소 등록(Dynamic Discovery) 5) 스토리지에서 호스트의 IQN 에 LUN 허용 6) Rescan.
안 보이면: vmkping -I <vmk> <스토리지IP>, MTU, IQN 등록, CHAP 암호를 봅니다. 경로 정책은 스토리지 제조사 권장값(보통 Round Robin)을 씁니다.
IP 가 서로 다른 대역이면 포트 바인딩을 쓰지 않습니다.

## vs-tools | VMware Tools 문제 | vmware tools 설치 업데이트 not running 종료 안됨 드라이버 | vmware-vsphere-8-0:1318
Tools 가 없으면 정상 종료, IP 표시, 정지 스냅샷이 안 되고 네트워크(VMXNET3)와 디스크(PVSCSI) 성능이 떨어집니다.
리눅스는 배포판의 open-vm-tools 를 쓰고 버전은 OS 가 관리합니다. 윈도우는 vCenter 나 패치 도구로 올립니다. 재부팅이 필요할 수 있습니다.
VMXNET3 로 바꾸면 새 카드로 인식되어 IP 를 다시 넣어야 합니다.

## vs-permission | vCenter 권한 주기 | vcenter 권한 role 권한 전파 ad 그룹 sso 읽기전용 | vmware-vsphere-8-0:2653
권한 = 사용자(그룹) + 역할 + 대상입니다. AD 그룹에 역할을 주고, 위쪽 폴더에 걸고 Propagate 로 내려보냅니다. 아래에 따로 건 권한이 위쪽보다 우선합니다.
AD 연결은 Administration → Single Sign-On → Configuration 의 Identity Provider 에서 LDAPS 로 추가합니다.
administrator@vsphere.local 은 비상용으로만 쓰고 개인 계정으로 작업해야 누가 했는지 기록이 남습니다.

## vs-cert | vCenter 인증서 만료 | vcenter 인증서 만료 sts vmca machine ssl 로그인 안됨 certificate-manager | vmware-vsphere-8-0:1534
증상: 로그인 오류, 서비스 시작 실패, 호스트 연결 끊김. STS 서명 인증서가 만료되면 아무도 로그인하지 못합니다.
확인: Administration → Certificate Management. SSH 에서는 /usr/lib/vmware-vmafd/bin/vecs-cli entry list --store MACHINE_SSL_CERT --text 로 기간을 봅니다.
갱신: /usr/lib/vmware-vmca/bin/certificate-manager. 작업 전 vCenter 백업과 스냅샷을 만듭니다. 백업과 모니터링 프로그램은 새 인증서를 다시 승인해야 할 수 있습니다.

## vs-logs | ESXi 와 vCenter 로그 위치 | 로그 vmkernel.log hostd.log vpxd.log 수집 support bundle vm-support 어디 위치 파일 | vmware-vsphere-8-0:3326
ESXi: /var/run/log 의 vmkernel.log(스토리지, 네트워크, 하드웨어), hostd.log(관리 작업), vobd.log(상태 변화), fdm.log(HA). VM 은 각 폴더의 vmware.log.
vCenter: /var/log/vmware/vpxd/vpxd.log.
한꺼번에 모으기: vm-support, 또는 vCenter 에서 Export System Logs. 재부팅하면 사라질 수 있으니 로그 저장 위치를 데이터스토어로 두고 원격 로그 서버(Syslog.global.logHost)도 설정합니다.

## vs-psod | ESXi 보라색 화면(PSOD) | psod purple screen 보라색 화면 멈춤 크래시 core dump |
VMkernel 이 멈춘 상태이고 HA 가 있으면 VM 은 다른 호스트에서 다시 켜집니다.
순서: 1) 화면 전체를 사진으로 남김 2) 재부팅 후 vm-support 로 덤프와 로그 수집 3) 서버 관리 화면(iLO, iDRAC)의 하드웨어 기록 확인.
흔한 원인: 메모리와 CPU 불량(Machine Check), NIC 나 스토리지 카드 드라이버와 펌웨어 조합, 알려진 버그. 호환 목록에 있는 조합으로 맞춥니다.

## vs-lockdown | ESXi 직접 접속 막기 | lockdown mode ssh 끄기 dcui 보안 esxi 접속 차단 | vmware-vsphere-8-0:2951
Lockdown Mode 를 켜면 호스트에 직접 로그인할 수 없고 vCenter 를 통해서만 관리합니다. Normal 은 콘솔(DCUI) 접속이 남고, Strict 는 콘솔까지 막습니다.
vCenter 가 죽으면 들어갈 길이 없어지므로 보통 Normal 을 쓰고 예외 사용자(Exception Users)를 정해 둡니다. SSH 는 평소 끄고 필요할 때만 켭니다.

## vs-ft | HA 와 Fault Tolerance 차이 | ft fault tolerance 무중단 이중 실행 ha 차이 vm 절대 안 끊기게 | vmware-vsphere-8-0:3150
HA 는 다른 호스트에서 다시 켜므로 몇 분 끊기고, FT 는 똑같은 VM 을 두 호스트에서 동시에 돌려 끊기지 않습니다.
FT 는 전용 10G 네트워크가 필요하고 vCPU 수와 스냅샷 등 제한이 있습니다. 운영체제나 프로그램 오류는 두 쪽에 똑같이 생기므로 막지 못합니다. 그런 경우는 프로그램 자체의 이중화(클러스터)를 씁니다.

## vs-template | 템플릿으로 서버 빨리 만들기 | template clone 복제 sysprep customization 라이브러리 배포 서버를 템플릿으로 찍어내기 | vmware-vsphere-8-0:1972
기준 VM 을 만들어 템플릿으로 바꾸고 배포할 때 사용자 지정 사양(Customization Specification)으로 이름, IP, 도메인을 넣습니다. 윈도우는 SID 가 새로 만들어집니다.
리눅스는 machine-id 와 SSH 호스트 키가 겹치지 않게 지워 둡니다. 여러 vCenter 에서 같이 쓰려면 Content Library 를 씁니다. 템플릿도 정기적으로 패치합니다.

## vs9-change | vSphere 9 에서 달라진 점 | vsphere 9 변경 esxi 이름 esx 업그레이드 지원 중단 | vmware-vsphere-9-0:327
이름이 ESXi 에서 ESX 로 돌아갔고 vCenter Server 는 vCenter 로 부릅니다. 라이선스는 키 대신 VCF Operations 에서 관리합니다.
호스트 관리는 이미지 방식(vSphere Lifecycle Manager images)이 중심입니다. 9.0 으로는 8.0 에서 올리고 그보다 낮은 버전은 8.0 을 거칩니다.
오래된 CPU, NIC, 스토리지 카드의 지원이 빠졌으므로 호환 목록을 먼저 봅니다. SD 카드나 USB 부팅은 권하지 않습니다.

## vsan-disk | vSAN 디스크 장애와 교체 | vsan 디스크 고장 교체 disk group cache resync degraded | vmware-vsan-8-0:231
확인: Monitor → vSAN → Skyline Health, Virtual Objects 에서 규정 위반(noncompliant) 개체.
용량 디스크 하나가 고장 나면 그 디스크만, 캐시 디스크가 고장 나면 디스크 그룹 전체를 쓰지 못합니다(OSA 방식). ESA 방식은 캐시가 따로 없어 디스크 하나만 영향받습니다.
교체: 데이터 이동이 끝난 것을 확인하고 vCenter 에서 디스크를 제거한 뒤 물리적으로 바꾸고 다시 추가합니다. 재동기화가 끝날 때까지 다른 작업을 미룹니다.

## vsan-shutdown | vSAN 클러스터 전체 끄고 켜기 | vsan 종료 정전 셧다운 순서 클러스터 끄기 | vmware-vsan-8-0:310
클러스터 → vSAN → Shutdown Cluster 마법사를 쓰면 순서대로 꺼 줍니다. 먼저 VM 을 모두 끄고 Skyline Health 가 정상이고 재동기화가 없는지 확인합니다.
켤 때는 네트워크 장비를 먼저, 그다음 호스트를 모두 켜고 vCenter 에서 Restart Cluster 를 누릅니다. 일부 호스트만 켜면 데이터에 접근하지 못합니다.

## nsx-edge-bgp | NSX Tier-0 와 물리 스위치의 BGP | nsx bgp 이웃 edge 업링크 tier-0 외부 통신 안됨 | vmware-nsx-4-2:464
확인: Edge 노드 CLI 에서 get logical-routers 로 Tier-0 SR 번호를 찾고 vrf <번호>, get bgp neighbor summary, get route.
외부로 안 나가면: 업링크 VLAN 과 트렁크, AS 번호, 이웃 IP, Tier-0 의 Route Re-distribution 에 세그먼트가 들어 있는지, Tier-1 의 Route Advertisement 가 켜졌는지 봅니다. 뒤의 두 가지가 빠지면 BGP 는 맺어져도 경로가 나가지 않습니다.

## nsx-backup | NSX Manager 백업과 인증서 | nsx 백업 sftp 복구 manager 클러스터 | vmware-nsx-4-2:1242
System → Backup & Restore 에서 SFTP 서버를 등록하고 자동 백업을 겁니다. 암호(passphrase)를 잃으면 복구할 수 없습니다.
Manager 는 3대로 묶습니다. 모두 죽어도 이미 적용된 네트워크와 방화벽은 호스트에서 계속 동작하지만 변경할 수 없습니다. 복구는 같은 버전의 Manager 를 새로 배포하고 백업을 불러옵니다.
