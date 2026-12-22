# 다른 제조사, 서버, 클라우드, 백업
# 공식 문서를 읽고 직접 쓴 요약. 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)"

## fgt-flow | FortiGate 에서 통신이 막히는 이유 찾기 | 포티게이트 fortigate debug flow 차단 sniffer 정책 확인 | url~FortiGate CLI troubleshooting cheat sheet~https://docs.fortinet.com/document/fortigate/7.6.0/cli-troubleshooting-cheat-sheet/420966/cli-troubleshooting-cheat-sheet
순서: 1) diagnose sniffer packet any 'host <IP>' 4 로 패킷이 들어오고 나가는지 2) 나가지 않으면 디버그: diagnose debug reset, diagnose debug flow filter addr <IP>, diagnose debug flow trace start 20, diagnose debug enable.
Denied by forward policy check 는 맞는 정책이 없다는 뜻, reverse path check fail 은 돌아가는 경로가 없다는 뜻입니다.
끝나면 diagnose debug disable 과 diagnose debug reset. 정책은 위에서부터 먼저 맞는 것이 적용되고 맨 끝은 차단입니다.

## fgt-vpn | FortiGate IPsec VPN 이 안 붙음 | 포티게이트 fortigate ipsec vpn ike debug phase1 phase2 selector 연결 안됨 안 붙어 | url~Fortinet IPsec VPN tunnel troubleshooting~https://community.fortinet.com/fortigate-3/ipsec-vpn-tunnel-troubleshooting-97751
상태: get vpn ipsec tunnel summary, diagnose vpn ike gateway list name <이름>, diagnose vpn tunnel list name <이름>.
협상 디버그: diagnose vpn ike log filter rem-addr4 <상대IP>(7.4.1 이전은 log-filter dst-addr4), diagnose debug application ike -1, diagnose debug enable. 끝나면 diagnose debug reset.
no proposal chosen 은 암호화 값 불일치, 1단계만 되면 Phase2 selector(대역)와 PFS 를 봅니다. 터널 인터페이스로 가는 정적 경로와 양방향 정책이 모두 있어야 통신됩니다.

## fgt-ha | FortiGate HA 확인과 전환 | 포티게이트 ha 이중화 fgcp 동기화 checksum 전환 | url~FortiGate CLI troubleshooting cheat sheet~https://docs.fortinet.com/document/fortigate/7.6.0/cli-troubleshooting-cheat-sheet/420966/cli-troubleshooting-cheat-sheet
상태: get system ha status. 설정이 같은지: diagnose sys ha checksum cluster. 값이 다르면 동기화가 안 된 것입니다.
조건: 같은 모델과 펌웨어, 같은 그룹 이름과 비밀번호. heartbeat 케이블은 두 가닥을 권합니다.
액티브를 고르는 기준은 기본으로 감시 포트 수, 가동 시간, 우선순위 순서이고, override 를 켜면 우선순위가 가동 시간보다 앞섭니다. 연결까지 이어받으려면 session-pickup 을 켭니다.

## fgt-route | FortiGate 라우팅과 SD-WAN 확인 | 포티게이트 라우팅 경로 sdwan 정적 경로 distance | url~FortiGate CLI troubleshooting cheat sheet~https://docs.fortinet.com/document/fortigate/7.6.0/cli-troubleshooting-cheat-sheet/420966/cli-troubleshooting-cheat-sheet
경로표: get router info routing-table all. 후보까지: get router info routing-table database. 특정 주소: get router info routing-table details <IP>.
회선 두 개를 쓰면 정책 라우팅과 SD-WAN 규칙이 경로표보다 먼저 적용됩니다: diagnose firewall proute list, diagnose sys sdwan service4(버전에 따라 service).
회선이 죽었는데 경로가 남으면 link-monitor 나 SD-WAN 의 상태 확인(Performance SLA)을 설정합니다.

## fgt-backup | FortiGate 설정 백업과 되돌리기 | 포티게이트 백업 복구 revision 펌웨어 업그레이드 경로 |
백업: 오른쪽 위 계정 메뉴 → Configuration → Backup, 또는 execute backup config tftp <파일> <서버>. 비밀번호를 복구하려면 암호화 백업의 암호를 따로 보관합니다.
펌웨어는 제조사의 Upgrade Path 순서를 지켜 단계별로 올립니다. 건너뛰면 설정이 깨질 수 있습니다. 이중화면 보조 장비부터 자동으로 진행됩니다. 장비에는 파티션이 두 개라 이전 버전으로 부팅할 수 있습니다: diagnose sys flash list, execute set-next-reboot secondary.

## pan-policy | Palo Alto 에서 차단 원인 찾기 | 팔로알토 정책 확인 트래픽 로그 test security-policy-match 어떤 정책에 걸리는지 미리 명령 | url~PAN-OS CLI Quick Start: Test the Configuration~https://docs.paloaltonetworks.com/ngfw/pan-os-cli-quick-start/use-the-cli/test-the-configuration
먼저 Monitor → Traffic 로그에서 규칙 이름, 동작, 종료 이유(Session End Reason)를 봅니다. 맨 끝 기본 차단 규칙은 기본으로 로그를 남기지 않으므로 로그를 켜 둡니다.
CLI: test security-policy-match source <IP> destination <IP> destination-port 443 protocol 6, show session all filter source <IP>, show session id <번호>.
버려진 패킷: show counter global filter delta yes severity drop. NAT 확인: test nat-policy-match.

## pan-commit | Palo Alto 설정을 바꿨는데 적용이 안 됨 | 팔로알토 commit 후보 설정 candidate revert 되돌리기 | url~PAN-OS CLI Cheat Sheet: Device Management~https://docs.paloaltonetworks.com/ngfw/pan-os-cli-quick-start/cli-cheat-sheet-device-management
바꾼 내용은 후보 설정일 뿐이고 Commit 을 해야 적용됩니다. 진행과 실패 이유는 show jobs processed 또는 오른쪽 아래 Tasks 에서 봅니다.
되돌리기: Device → Setup → Operations 의 Revert to running configuration(아직 적용 전), Load named configuration snapshot 이나 Load configuration version(예전 버전) 후 Commit.
Panorama 로 관리하면 Panorama 에 Commit 하고 다시 장비로 Push 해야 합니다.

## pan-vpn | Palo Alto IPsec VPN 이 안 붙음 | 팔로알토 ipsec vpn ike-sa ipsec-sa proxy id 터널 연결 안됨 안 붙어 | url~Palo Alto Networks: Troubleshoot Site-to-Site VPN Issues Using CLI~https://docs.paloaltonetworks.com/network-security/ipsec-vpn/administration/troubleshooting/troubleshooting-site-to-site-vpn-issues-using-cli
협상 시작: test vpn ike-sa gateway <이름>, test vpn ipsec-sa tunnel <이름>. 상태: show vpn ike-sa gateway <이름>, show vpn ipsec-sa tunnel <이름>, 카운터는 show vpn flow.
로그: Monitor → System 에서 vpn, CLI 는 less mp-log ikemgr.log(11.2 이후는 ikemgr-ng.log).
상대가 정책 기반 장비면 Proxy ID 를 상대 ACL 과 거울상으로 넣습니다. 터널 인터페이스의 zone, 가상 라우터의 경로, 보안 정책이 있어야 통신됩니다.

## pan-app | Palo Alto 의 App-ID 와 서비스 포트 | 팔로알토 app-id application-default 앱 차단 incomplete |
포트가 아니라 앱으로 허용합니다. 서비스는 application-default 로 두면 그 앱의 표준 포트에서만 허용합니다.
로그의 incomplete 는 TCP 연결이 맺어지지 않았거나 데이터가 없었다는 뜻이라 방화벽보다 서버나 경로 문제인 경우가 많습니다. insufficient-data 는 앱을 알아볼 만큼 데이터가 없었다는 뜻입니다.
앱을 허용할 때 함께 필요한 앱(ssl, web-browsing 등)을 빼먹으면 일부 기능이 안 됩니다.

## pan-ha | Palo Alto 이중화 전환 | 팔로알토 ha active passive suspend 전환 업그레이드 | url~PAN-OS CLI Cheat Sheet: HA~https://docs.paloaltonetworks.com/pan-os/10-2/pan-os-cli-quick-start/cli-cheat-sheets/cli-cheat-sheet-ha
상태: show high-availability state, show high-availability all. HA1 은 제어와 설정, HA2 는 세션 동기화 링크입니다.
수동 전환: 액티브에서 request high-availability state suspend, 되돌리기는 request high-availability state functional.
업그레이드는 패시브부터 올리고 전환한 뒤 나머지를 올립니다. 작업 전에 preemptive 를 꺼 두면 저절로 되돌아가는 것을 막습니다.

## junos-commit | Juniper 설정 적용과 되돌리기 | 주니퍼 juniper junos commit confirmed rollback 후보 설정 | url~Juniper: commit command~https://networkingdocs.hpe.com/documentation/en_US/junos12.3/topics/reference/command-summary/commit.html
configure 로 들어가 바꾼 내용은 commit 해야 적용됩니다. 비교: show | compare. 문법만 확인: commit check.
원격 작업: commit confirmed 5 로 적용하고 5분 안에 commit 을 한 번 더 하지 않으면 저절로 되돌아갑니다. 시간을 안 적으면 10분입니다.
되돌리기: rollback 1 후 commit. 숫자가 클수록 더 예전 설정입니다.

## junos-show | Juniper 와 Cisco 명령 비교 | 주니퍼 juniper junos 명령어 비교 show interfaces terse 대응 | url~Junos System Management and Monitoring User Guide~https://networkingdocs.hpe.com/documentation/us/en/software/junos/system-mgmt-monitoring/system-mgmt-monitoring.pdf
show ip interface brief → show interfaces terse. show running-config → show configuration | display set. show ip route → show route. show ip bgp summary → show bgp summary. show ip ospf neighbor → show ospf neighbor. show mac address-table → show ethernet-switching table. show logging → show log messages. show version, show inventory → show chassis hardware.
포트 끄기는 set interfaces ge-0/0/1 disable, 켜기는 delete interfaces ge-0/0/1 disable 입니다. 하드웨어 경보는 show chassis alarms.

## aruba-cx | Aruba CX 스위치 이중화(VSX) | 아루바 aruba hpe vsx isl keepalive 이중화 lag multi-chassis | url~AOS-CX 10.13 VSX Guide~https://arubanetworking.hpe.com/techdocs/AOS-CX/10.13/PDF/vsx.pdf
VSX 는 Cisco vPC 처럼 두 대를 묶어 서버와 스위치가 양쪽에 LAG 로 연결되게 합니다. ISL 이 두 대 사이 링크, keepalive 는 별도 경로입니다.
상태: show vsx status 의 ISL 이 In-Sync 인지, show vsx brief, 설정 차이는 show vsx config-consistency, 묶음은 show lacp interfaces multi-chassis.
작업 전 저장: copy running-config checkpoint <이름>. 업그레이드는 vsx update-software 로 한 대씩 진행합니다.

## aruba-cmd | Aruba CX 와 Cisco 명령 차이 | 아루바 aruba cx 명령어 vlan trunk lag 설정 차이 |
비슷하지만 다른 점: 스위치 포트는 no routing 을 먼저 넣어야 L2 가 됩니다. access 는 vlan access 10, 트렁크는 vlan trunk native 1 과 vlan trunk allowed 10,20.
묶음은 interface lag 1 에 lacp mode active, 물리 포트에 lag 1. 저장은 write memory 또는 copy running-config startup-config.
시험 접속이 끊길까 걱정되면 checkpoint auto <분> 으로 확인하지 않으면 되돌아가게 합니다.

## win-ad-repl | AD 복제 오류 | active directory 복제 실패 repadmin dcdiag 도메인 컨트롤러 1722 8524 | url~Microsoft Learn: Active Directory replication troubleshooting guidance~https://learn.microsoft.com/en-us/troubleshoot/windows-server/active-directory/troubleshoot-adreplication-guidance
확인: repadmin /replsummary 로 전체, repadmin /showrepl 로 오류 번호, dcdiag /v, DNS 는 dcdiag /test:dns.
1722(RPC 서버를 사용할 수 없음)는 방화벽이나 상대 DC 가 꺼진 것, 8524 는 DNS 조회 실패, 8614 는 너무 오래 복제되지 않아 막힌 것입니다.
DC 사이에는 TCP 135, 389, 445, 88, 53, 3268, 동적 RPC(49152~65535)가 필요합니다. 고친 뒤 repadmin /syncall /AdeP 로 다시 복제합니다. 오래 꺼 둔 DC 를 그냥 켜지 않습니다.

## win-ad-login | 도메인 로그인이 안 됨 | 신뢰 관계 실패 trust relationship 도메인 로그인 시각 nltest secure channel | url~Microsoft Learn: Active Directory replication troubleshooting guidance~https://learn.microsoft.com/en-us/troubleshoot/windows-server/active-directory/troubleshoot-adreplication-guidance
순서: 1) PC 의 DNS 가 사내 DC 를 가리키는지(공용 DNS 가 섞이면 실패) 2) nltest /dsgetdc:<도메인> 3) 시각 차이 5분 이내: w32tm /query /status 4) 신뢰 관계 오류면 관리자 PowerShell 에서 Test-ComputerSecureChannel -Repair -Credential <도메인\관리자>.
예전처럼 도메인에서 뺐다가 다시 넣지 않아도 대부분 해결됩니다. 저장된 자격 증명으로만 로그인되는 상태일 수 있으니 랜선을 꽂고 확인합니다.

## win-lockout | AD 계정이 계속 잠김 | 계정 잠김 lockout 4740 원인 pc 찾기 비밀번호 변경 후 자꾸 잠겨 | url~Microsoft Learn: Event 4740~https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/auditing/event-4740
PDC 에뮬레이터 DC 의 보안 로그에서 이벤트 4740 을 보면 호출자 컴퓨터 이름이 나옵니다. PDC 찾기: netdom query fsmo.
흔한 원인: 비밀번호를 바꾼 뒤 남은 예전 값 — 휴대폰 메일, 무선 접속(802.1X), 연결된 네트워크 드라이브, 예약 작업, 서비스 계정, 원격 데스크톱에 남은 세션.
해당 PC 의 이벤트 4625 에서 어떤 방식의 로그인인지 확인합니다. 잠금 횟수를 늘리는 것은 원인을 가릴 뿐입니다.

## win-gpo | 그룹 정책(GPO)이 적용되지 않음 | gpo gpresult gpupdate 그룹정책 적용안됨 sysvol | url~Microsoft Learn: Applying Group Policy troubleshooting guidance~https://learn.microsoft.com/en-us/troubleshoot/windows-server/group-policy/applying-group-policy-troubleshooting-guidance
확인: gpresult /h report.html 로 적용된 것과 거부된 이유를 봅니다. 바로 적용은 gpupdate /force, 컴퓨터 정책은 재부팅이 필요할 수 있습니다.
흔한 원인: 연결한 OU 에 대상이 없음(사용자 정책을 컴퓨터 OU 에 연결), 보안 필터링에서 Authenticated Users 의 읽기 권한을 뺌, WMI 필터, DC 사이 SYSVOL 복제 오류, 느린 링크.
순서는 로컬 → 사이트 → 도메인 → OU 이고 나중에 적용된 것이 이깁니다.

## win-dns | 윈도우 DNS 조회 문제 | dns nslookup 전달자 forwarder 캐시 조회 실패 이름 은 되는데 사이트 안 열려 |
순서: 1) nslookup <이름> <DNS서버IP> 로 서버를 지정해 비교 2) PC 캐시 비우기 ipconfig /flushdns 3) 서버의 전달자(Forwarder)와 인터넷 53번 포트 4) 서버 캐시 비우기 Clear-DnsServerCache.
서버를 지정하면 되는데 그냥은 안 되면 PC 의 DNS 설정이나 접미사 문제입니다. ping 은 hosts 파일도 보지만 nslookup 은 보지 않습니다.
DC 의 SRV 레코드가 빠졌으면 해당 DC 에서 net stop netlogon 과 net start netlogon 으로 다시 등록합니다.

## win-dhcp | 윈도우 DHCP 서버 이중화와 주소 부족 | dhcp 서버 failover 범위 부족 임대 기간 authorize 두 대 이중화 | url~Microsoft Learn: Troubleshoot DHCP guidance~https://learn.microsoft.com/en-us/troubleshoot/windows-server/networking/troubleshoot-dhcp-guidance
주소가 모자라면: 임대 기간을 줄임(무선은 몇 시간), 범위를 늘림, 안 쓰는 예약 정리. 확인: Get-DhcpServerv4ScopeStatistics.
이중화는 DHCP Failover 로 두 서버가 범위를 함께 관리합니다. Load balance 는 나눠 주고 Hot standby 는 한쪽만 주로 씁니다. 스위치의 ip helper-address 에 두 서버를 모두 넣습니다.
서버가 응답하지 않으면 AD 에 권한 부여(Authorize)가 됐는지 봅니다.

## win-port | 윈도우에서 포트가 막혔는지 확인 | test-netconnection 포트 확인 netstat 방화벽 윈도우 telnet |
나가는 쪽: Test-NetConnection <서버> -Port 443. TcpTestSucceeded 가 True 면 열린 것입니다.
받는 쪽: netstat -ano | findstr :443 으로 듣고 있는지와 PID, tasklist /fi "PID eq <번호>" 로 프로그램. 방화벽은 Get-NetFirewallProfile, 규칙 추가는 New-NetFirewallRule -DisplayName WEB -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow.
0.0.0.0:443 은 모든 주소, 127.0.0.1:443 은 자기 자신만 받습니다.

## win-rdp | 원격 데스크톱 접속이 안 됨 | rdp 원격 데스크톱 3389 nla credssp 라이선스 세션 | url~Microsoft Learn: General Remote Desktop connection troubleshooting~https://learn.microsoft.com/en-us/troubleshoot/windows-server/remote/rdp-error-general-troubleshooting
순서: 1) Test-NetConnection <IP> -Port 3389 2) 서버의 원격 허용 설정(GPO 가 막는지 gpresult /h), TermService 서비스, qwinsta 에 rdp-tcp 가 Listen 인지, 방화벽 3) 계정이 Remote Desktop Users 에 있는지 4) 인증 오류(CredSSP)는 양쪽 업데이트.
관리용 동시 접속은 2명까지입니다. 확인: query session, 끊기: logoff <번호> /server:<이름>. 더 쓰려면 RDS 역할과 라이선스가 필요합니다.
인터넷에 3389 를 직접 열지 말고 VPN 이나 RD Gateway 를 거칩니다.

## win-share | 공유 폴더 접근이 안 됨 | smb 공유폴더 권한 445 액세스 거부 네트워크 드라이브 |
공유 권한과 NTFS 권한 중 더 좁은 쪽이 적용됩니다. 보통 공유는 Everyone 변경 또는 모든 권한으로 두고 NTFS 로 조절합니다.
순서: Test-NetConnection <서버> -Port 445, 저장된 자격 증명 지우기 net use * /delete, 이름 대신 IP 로 시험.
같은 서버에 서로 다른 계정으로 동시에 연결하면 오류 1219 가 납니다. SMB1 은 랜섬웨어 위험이 커서 켜지 않습니다. 오래된 복합기 스캔이 안 되면 장비 펌웨어를 올립니다.

## win-slow | 윈도우 서버가 느림 | 서버 느림 cpu 메모리 디스크 perfmon resmon 작업관리자 윈도우 버벅거려 느려 |
작업 관리자에서 CPU, 메모리, 디스크 중 무엇이 찼는지 먼저 봅니다. 자세히는 resmon 과 perfmon.
디스크: Avg. Disk sec/Read, Write 가 0.02(20ms)를 계속 넘으면 저장장치 병목입니다. 메모리: 사용 가능 메모리가 거의 없고 Pages/sec 가 높으면 부족입니다.
가상 서버면 호스트 쪽(CPU Ready, 데이터스토어 지연)도 함께 봅니다. 백신 검사나 백업 시각과 겹치는지도 확인합니다.

## lin-net | 리눅스 네트워크 설정 | nmcli ip 주소 설정 리눅스 게이트웨이 dns rhel rocky ubuntu netplan | url~RHEL 9: Configuring and managing networking~https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html-single/configuring_and_managing_networking/index
RHEL, Rocky: nmcli connection show, nmcli connection modify <이름> ipv4.method manual ipv4.addresses 192.0.2.10/24 ipv4.gateway 192.0.2.1 ipv4.dns 192.0.2.53, nmcli connection up <이름>.
Ubuntu: /etc/netplan/*.yaml 을 고치고 netplan try(확인하지 않으면 되돌아감), netplan apply.
확인: ip addr, ip route, 이름 조회는 resolvectl status 또는 cat /etc/resolv.conf. ip 명령으로 바꾼 것은 재부팅하면 사라집니다.

## lin-bond | 리눅스 랜카드 이중화(Bonding) | bond bonding lacp 802.3ad active-backup 이중화 리눅스 본딩 | url~RHEL 9: Configuring a network bond~https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/configuring_and_managing_networking/configuring-network-bonding_configuring-and-managing-networking
스위치 설정이 필요 없는 방식은 active-backup, 스위치에서 LACP 로 묶었으면 802.3ad 입니다.
만들기: nmcli connection add type bond con-name bond0 ifname bond0 bond.options "mode=802.3ad,miimon=100", nmcli connection add type ethernet port-type bond con-name bond0-p1 ifname <카드> controller bond0(예전 버전은 slave-type 과 master).
확인: cat /proc/net/bonding/bond0 에서 각 카드의 상태와 Partner MAC. Partner 가 모두 0이면 스위치 쪽 LACP 가 없는 것입니다. NIC teaming(teamd)은 RHEL 9 에서 권장하지 않습니다.

## lin-port | 리눅스에서 포트와 연결 확인 | ss netstat 포트 열림 firewalld firewall-cmd 접속 안됨 selinux | url~RHEL 9: Configuring firewalls and packet filters~https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/pdf/configuring_firewalls_and_packet_filters/red_hat_enterprise_linux-9-configuring_firewalls_and_packet_filters-en-us.pdf
서버에서 듣고 있는지: ss -tlnp. 0.0.0.0 이나 * 가 아니라 127.0.0.1 이면 밖에서 못 붙습니다.
방화벽(RHEL): firewall-cmd --list-all, 열기는 firewall-cmd --permanent --add-port=8080/tcp 후 firewall-cmd --reload. Ubuntu 는 ufw status, ufw allow 8080/tcp.
밖에서: nc -zv <IP> 8080 또는 curl -v. refused 는 듣는 프로그램이 없는 것, timeout 은 방화벽이나 경로입니다. 다 맞는데 안 되면 SELinux 를 ausearch -m avc -ts recent 로 봅니다.

## lin-disk | 리눅스 디스크가 가득 참 | 디스크 용량 부족 df du inode 로그 삭제 no space left 리눅스 |
찾기: df -h, df -i(파일 개수 한도), du -xh / --max-depth=2 | sort -h | tail.
지웠는데 용량이 안 늘면 프로그램이 파일을 잡고 있는 것입니다: lsof +L1. 해당 서비스를 재시작하면 풀립니다. 쓰는 중인 로그는 지우지 말고 truncate -s 0 <파일> 로 비웁니다.
저널 정리: journalctl --vacuum-time=7d. 다시 차지 않게 logrotate 를 설정합니다.

## lin-lvm | 리눅스 디스크 늘리기(LVM) | lvm 확장 lvextend xfs_growfs resize2fs 볼륨 용량 증설 |
가상 디스크를 늘린 뒤: 1) echo 1 > /sys/class/block/sda/device/rescan 2) growpart /dev/sda 3 3) pvresize /dev/sda3 4) lvextend -r -l +100%FREE /dev/<VG>/<LV>.
-r 은 파일 시스템까지 함께 늘립니다. 따로 하려면 xfs 는 xfs_growfs <마운트 위치>, ext4 는 resize2fs <장치>.
확인: lsblk, vgs, lvs, df -h. xfs 는 줄일 수 없습니다. 작업 전에 백업을 남깁니다. 스냅샷이 있는 VM 은 디스크를 늘릴 수 없습니다.

## lin-service | 리눅스 서비스가 시작되지 않음 | systemctl journalctl 서비스 실패 로그 확인 데몬 부팅 | url~RHEL 9: Configuring basic system settings~https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html-single/configuring_basic_system_settings/index
순서: systemctl status <서비스>, journalctl -u <서비스> -n 100 --no-pager, 설정 문법 검사(nginx -t, apachectl configtest, named-checkconf, sshd -t).
흔한 원인: 포트가 이미 쓰임(ss -tlnp), 파일 권한과 SELinux, 디스크 가득 참, 설정 오타.
부팅 때 켜기: systemctl enable --now <서비스>. 유닛 파일을 고쳤으면 systemctl daemon-reload. 이번 부팅의 오류만 보기: journalctl -p err -b.

## lin-perf | 리눅스 서버가 느림 | load average top vmstat iostat 메모리 부족 oom 리눅스 느림 |
load average 를 CPU 개수(nproc)와 비교합니다. 넘으면 밀리고 있는 것입니다.
top 의 us 는 프로그램, sy 는 커널, wa 는 디스크 대기, st 는 가상화 호스트에서 뺏긴 시간입니다. wa 가 높으면 iostat -x 1 의 await 를, st 가 높으면 호스트의 CPU Ready 를 봅니다.
메모리는 free -h 의 available 을 봅니다. 프로세스가 갑자기 죽었으면 dmesg -T | grep -i oom 으로 메모리 부족 때문인지 확인합니다.

## lin-ssh | 리눅스 SSH 접속 문제 | ssh permission denied publickey 키 권한 접속 거부 리눅스 |
연결 과정 보기: ssh -v <계정>@<서버>. 서버 로그: journalctl -u sshd(Ubuntu 는 ssh).
Permission denied (publickey): 서버의 ~/.ssh 는 700, authorized_keys 는 600, 홈 폴더는 다른 사람이 쓸 수 없어야 합니다.
REMOTE HOST IDENTIFICATION HAS CHANGED: 서버를 다시 설치한 게 맞다면 ssh-keygen -R <서버>. 이유를 모르면 접속하지 말고 확인합니다.
설정을 바꿀 때는 sshd -t 로 검사하고 지금 접속은 끊지 않은 채 새 창으로 시험합니다.

## lin-tcpdump | tcpdump 로 패킷 확인 | tcpdump 캡처 pcap wireshark 필터 리눅스 |
예: tcpdump -i any -nn host 10.1.1.5 and port 443, 파일로: tcpdump -i eth0 -w cap.pcap -s 0 host 10.1.1.5.
읽는 법: S 는 시작, S. 는 응답, R 은 거절, 응답 없이 S 만 반복되면 중간에서 버려지거나 돌아오는 길이 없는 것입니다.
패킷이 서버에 들어왔는데 답이 없으면 서버 방화벽이나 프로그램, 들어오지도 않으면 네트워크 쪽입니다. 운영 서버에서는 -c 1000 처럼 개수를 제한합니다.

## docker-net | 도커 컨테이너 통신이 안 됨 | docker 컨테이너 포트 publish 네트워크 bridge 접속 | url~Docker Docs: Bridge network driver~https://docs.docker.com/engine/network/drivers/bridge/
순서: docker ps 의 포트 표시(0.0.0.0:8080->80), docker logs <이름>, 컨테이너 안에서 프로그램이 127.0.0.1 이 아니라 0.0.0.0 으로 듣는지.
컨테이너끼리는 사용자 정의 네트워크를 만들어 이름으로 통신합니다: docker network create app, docker run --network app. 기본 bridge 에서는 이름이 안 됩니다.
도커가 쓰는 172.17.0.0/16 이 사내 대역과 겹치면 일부 사내 서버와 통신이 안 됩니다. /etc/docker/daemon.json 의 bip 와 default-address-pools 로 바꿉니다.

## k8s-pod | 쿠버네티스 파드가 안 뜸 | kubernetes pod pending crashloopbackoff imagepullbackoff kubectl |
순서: kubectl get pods -o wide, kubectl describe pod <이름> 의 Events, kubectl logs <이름> --previous.
Pending: 자원 부족, 노드 조건, 볼륨. ImagePullBackOff: 이미지 이름, 저장소 인증, 인터넷. CrashLoopBackOff: 프로그램이 시작하자마자 죽음 — 이전 로그를 봅니다. OOMKilled: 메모리 한도 초과.
서비스로 접속이 안 되면 kubectl get endpoints <서비스> 가 비었는지 봅니다. 비었으면 라벨이 안 맞거나 readiness 검사가 실패한 것입니다.

## aws-sg | AWS 에서 서버 접속이 안 됨 | aws ec2 보안그룹 nacl 접속 라우팅 인터넷 게이트웨이 vpc | url~AWS: Network ACL basics~https://docs.aws.amazon.com/en_us/vpc/latest/userguide/nacl-basics.html
순서: 1) 서브넷 라우팅 테이블에 인터넷 게이트웨이(0.0.0.0/0) 2) 공인 IP 3) 보안 그룹의 들어오는 규칙 4) 네트워크 ACL 5) 서버 안의 방화벽과 프로그램.
보안 그룹은 상태를 기억해 응답을 자동으로 허용하지만, 네트워크 ACL 은 기억하지 않으므로 돌아가는 방향의 임시 포트(1024~65535)도 열어야 합니다.
Reachability Analyzer 에 출발지와 목적지를 넣으면 막는 구성 요소를 알려 줍니다. 실제 허용과 차단 기록은 VPC Flow Logs 로 봅니다.

## aws-vpn | AWS Site-to-Site VPN | aws vpn 터널 두개 다운 온프레미스 bgp 정적 dpd | url~AWS Site-to-Site VPN User Guide~https://docs.aws.amazon.com/pdfs/vpn/latest/s2svpn/s2s-vpn-user-guide.pdf
연결 하나에 터널이 두 개 나옵니다. AWS 가 한쪽을 점검할 수 있으므로 두 개 모두 설정합니다.
터널이 DOWN: 상대(사내) 장비의 공인 IP, 사전 공유 키, IKE 버전과 암호화 값을 콘솔에서 내려받은 설정과 비교합니다. 트래픽이 없으면 내려갈 수 있어 DPD 와 주기적인 ping 을 둡니다.
UP 인데 통신이 안 되면: VPC 라우팅 테이블의 경로 전파, 보안 그룹, 사내 쪽 경로를 봅니다. 대역이 겹치면 연결할 수 없습니다. MTU 때문에 TCP MSS 를 1379 이하로 맞춥니다.

## backup-321 | 백업 원칙 3-2-1-1-0 | 백업 원칙 랜섬웨어 불변 오프사이트 복구 검증 veeam 어떻게 하는 게 좋아 방법 | url~Veeam: 3-2-1 Backup Rule~https://www.veeam.com/blog/321-backup-rule.html
사본 3개, 저장 매체 2종류, 1개는 다른 장소, 1개는 지우거나 바꿀 수 없게(불변 또는 오프라인), 복구 시험 오류 0.
랜섬웨어는 백업부터 지웁니다. 백업 서버를 도메인에 넣지 않고, 계정과 망을 나누고, 불변 저장소를 하나 둡니다.
성공 표시만 믿지 말고 분기마다 실제로 복구해 봅니다. 얼마나 잃어도 되는지(RPO)와 얼마 안에 살려야 하는지(RTO)를 먼저 정합니다.

## veeam-fail | Veeam 백업이 실패함 | veeam 빔 백업 실패 스냅샷 cbt vss 경고 저장소 용량 | url~Veeam Backup & Replication: Ports~https://helpcenter.veeam.com/docs/vbr/userguide/used_ports.html
작업의 오류 문구부터 봅니다. 흔한 원인: 저장소 용량 부족, vCenter 계정 비밀번호 변경, 게스트 안 VSS 오류(vssadmin list writers), 데이터스토어 여유 부족으로 스냅샷 생성 실패, 방화벽 포트.
백업 뒤 스냅샷이 남아 있으면 VM 이 느려집니다. vCenter 에서 Consolidate 를 합니다. 변경 추적(CBT) 오류가 반복되면 초기화한 뒤 전체 백업을 한 번 합니다.
급히 살릴 때는 Instant Recovery 로 저장소에서 바로 켠 뒤 운영 스토리지로 옮깁니다.

## storage-raid | RAID 종류 고르기 | raid 0 1 5 6 10 디스크 고장 용량 성능 핫스페어 |
RAID 1: 두 벌, 용량 절반. RAID 5: 디스크 1개 고장까지, 용량은 한 개만큼 손해. RAID 6: 2개까지. RAID 10: 빠르고 안전하지만 용량 절반.
대용량 디스크는 재구성에 하루 이상 걸리고 그동안 또 고장 날 수 있어 RAID 6 이나 10 을 권합니다. DB 처럼 쓰기가 많으면 RAID 10.
RAID 는 백업이 아닙니다. 삭제나 랜섬웨어는 막지 못합니다. 고장 디스크를 뺄 때 위치를 LED 로 다시 확인합니다.

## storage-san | FC SAN 연결이 안 됨 | fc san zoning wwpn 존 매핑 lun masking 파이버채널 |
순서: 1) 케이블과 모듈, 포트가 온라인인지(show interface brief, show flogi database) 2) 서버 WWPN 과 스토리지 WWPN 이 같은 존에 있는지(show zoneset active vsan <번호>) 3) 스토리지에서 그 WWPN 에 LUN 을 매핑했는지 4) 서버에서 다시 검색.
존은 서버 포트 하나에 스토리지 포트로 묶는 방식(single initiator)이 권장됩니다. 존을 바꾼 뒤에는 zoneset activate 와 저장을 잊지 않습니다.
패브릭 두 개(A, B)를 완전히 나눠 한쪽 작업이 다른 쪽에 영향을 주지 않게 합니다.

## cable-type | 케이블과 광모듈 고르기 | 케이블 cat6 cat6a om3 om4 sfp lc 거리 광케이블 단일모드 |
구리: 1G 는 Cat5e 이상 100m, 10G 는 Cat6 약 55m, Cat6A 100m.
광: SR 은 다중모드(OM3 300m, OM4 400m, 10G 기준), LR 은 단일모드 10km. 양쪽 모듈의 종류와 파장, 케이블 종류(다중모드는 하늘색, 단일모드는 노란색이 흔함)가 맞아야 합니다.
같은 랙이나 옆 랙은 DAC 나 AOC 케이블이 싸고 간단합니다. 수신 세기가 너무 약하면 커넥터 청소부터 합니다. 짧은 거리에 장거리 모듈(ER, ZR)을 직접 꽂으면 수신부가 상할 수 있어 감쇠기를 씁니다.

## subnet-calc | 서브넷 나누는 법 | 서브넷 마스크 cidr 호스트 수 계산 24 25 26 네트워크 |
/24 는 254대, /25 는 126대, /26 은 62대, /27 은 30대, /28 은 14대, /29 는 6대, /30 은 2대, /23 은 510대입니다. (2의 거듭제곱에서 네트워크와 브로드캐스트 주소 2개를 뺀 수)
라우터 사이 연결은 /30 이나 /31 을 씁니다. 사설 대역은 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16.
VLAN 하나에 단말 200대 안쪽을 권하고, 지점마다 연속된 대역을 줘야 경로를 요약하기 쉽습니다. VPN 상대와 겹치지 않게 192.168.0.0/24, 1.0/24 는 피합니다.

## tls-error | 인증서 경고와 HTTPS 접속 오류 | ssl tls 인증서 만료 체인 이름 불일치 openssl 브라우저 경고 https 떠 경고가 |
확인: openssl s_client -connect <서버>:443 -servername <이름> 의 날짜, 이름(SAN), 체인. 날짜만: ... | openssl x509 -noout -dates.
흔한 원인: 만료, 접속한 이름과 인증서 이름이 다름, 중간 인증서 누락(브라우저는 되는데 프로그램은 안 됨), 단말 시각 오류, 보안 장비가 중간에서 복호화.
오래된 장비 관리 화면이 안 열리면 TLS 1.0, 1.1 만 지원하는 경우입니다. 펌웨어를 올리고, 안 되면 격리된 관리 PC 에서만 접속합니다.

## http-code | HTTP 오류 번호 뜻 | 502 503 504 403 404 웹 접속 오류 로드밸런서 프록시 |
403 은 권한 없음이나 웹 방화벽 차단, 404 는 주소 없음, 500 은 프로그램 오류입니다.
502 는 앞단(로드밸런서, 프록시)이 뒤 서버에서 잘못된 응답을 받거나 연결을 거절당한 것, 503 은 쓸 수 있는 서버가 없음, 504 는 뒤 서버가 시간 안에 답하지 않은 것입니다.
502, 503, 504 는 네트워크보다 뒤 서버의 상태와 헬스체크, 시간 제한부터 봅니다. 확인: curl -v -o /dev/null -w "%{http_code} %{time_total}\n" <주소>.

## slow-net | "네트워크가 느리다"는 신고 확인 순서 | 느림 속도 지연 손실 iperf 대역폭 구간 측정 신고 |
먼저 범위를 좁힙니다. 한 사람인지 모두인지, 특정 프로그램인지 전부인지, 유선인지 무선인지, 언제부터인지.
측정: ping 으로 지연과 손실, 구간별은 tracert 또는 mtr, 대역폭은 두 PC 사이 iperf3(iperf3 -s, iperf3 -c <IP> -P 4).
장비에서: 사용률, CRC 와 드롭, 듀플렉스, CPU, 최근 변경. 중간 라우터의 손실이 마지막 목적지까지 이어지지 않으면 그 라우터가 ping 응답을 늦출 뿐입니다.
네트워크가 정상인데 느리면 DNS 조회 시간과 서버 응답 시간을 나눠 봅니다.

## ransomware | 랜섬웨어 의심 때 처음 할 일 | 랜섬웨어 감염 악성코드 격리 신고 초기 대응 파일 암호화 걸린 것 같은데 뭐부터 | url~CISA: StopRansomware Guide~https://www.cisa.gov/stopransomware/ransomware-guide
1) 감염 PC 와 서버의 랜선을 뽑거나 스위치 포트를 끔. 전원은 끄지 않음(메모리에 증거가 남아 있음). 망에서 떼어 낼 방법이 없을 때만 끔 2) 백업 저장소를 망에서 분리 3) 공유 폴더와 VPN, 관리 계정 접속을 막음 4) 보안 담당과 경영진에 알림 5) 시각, 화면, 로그를 남김.
국내에서는 한국인터넷진흥원(KISA) 침해사고 신고(국번 없이 118)로 도움을 받을 수 있습니다. 신고 의무와 기한은 회사 상황에 따라 다르니 법무나 보안 담당과 확인합니다.
원인(취약점, 계정)을 막기 전에 복구하면 다시 감염됩니다. 몸값을 내도 복구된다는 보장은 없습니다.

## change-plan | 네트워크 작업 계획서에 넣을 것 | 작업계획 변경관리 롤백 절차 사전점검 사후점검 작업 전후 |
목적과 범위, 영향받는 서비스와 시간, 담당자와 연락처, 사전 점검 결과(상태 캡처), 명령을 순서대로, 단계마다 확인할 것, 되돌리는 기준 시각과 방법, 사후 점검.
작업 전후로 같은 명령을 저장해 비교합니다: 이웃 수, 경로 수, 포트 상태, 오류 카운터.
원격 작업이면 자동 되돌리기(IOS 의 configure terminal revert timer, reload in)를 걸고 콘솔이나 현장 인원을 확보합니다. 되돌리는 데 걸리는 시간을 작업 시간 안에 넣습니다.
