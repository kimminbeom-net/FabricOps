# 다른 제조사, 서버, 클라우드 더 보기
# 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)". 출처가 빈 항목은 공식 문서와 대조하지 않은 일반 지식

## fgt-session | FortiGate 세션 확인과 지우기 | 포티게이트 세션 목록 session list clear filter 연결 끊기 | url~FortiGate CLI troubleshooting cheat sheet~https://docs.fortinet.com/document/fortigate/7.6.0/cli-troubleshooting-cheat-sheet/420966/cli-troubleshooting-cheat-sheet
정책을 바꿔도 이미 맺은 세션이 예전 상태로 남을 수 있습니다. 해당 세션만 골라 지웁니다.
diagnose sys session filter dst <IP>, diagnose sys session filter dport 443, diagnose sys session list. 지우기는 필터를 확인한 뒤 diagnose sys session clear.
필터 없이 clear 하면 모든 연결이 끊깁니다. 먼저 diagnose sys session filter 로 지금 필터를 봅니다.
출력의 policy_id 가 적용된 정책 번호이고, 전체 수는 diagnose sys session stat 입니다.

## fgt-load | FortiGate CPU, 메모리가 높음 | 포티게이트 느림 cpu 메모리 conserve mode 절약모드 top 프로세스 | url~FortiGate CLI troubleshooting cheat sheet~https://docs.fortinet.com/document/fortigate/7.6.0/cli-troubleshooting-cheat-sheet/420966/cli-troubleshooting-cheat-sheet
확인: get system performance status, diagnose sys top 2 20, 비정상 종료 기록은 diagnose debug crashlog read.
메모리가 모자라면 절약 모드(conserve mode)에 들어가 새 세션이나 검사를 제한합니다: diagnose hardware sysinfo conserve.
ipsengine 이 높으면 IPS 와 앱 제어, wad 가 높으면 프록시 방식 검사와 SSL 검사 때문입니다. 필요 없는 정책에서 검사를 빼고 흐름(flow) 방식을 씁니다.
IPS 엔진 다시 시작: diagnose test application ipsmonitor 99. 잠깐 검사가 비므로 점검 시간에 합니다.

## fgt-port | FortiGate 포트와 광모듈 상태 | 포티게이트 포트 링크 다운 광모듈 transceiver nic 오류 | url~FortiGate CLI troubleshooting cheat sheet~https://docs.fortinet.com/document/fortigate/7.6.0/cli-troubleshooting-cheat-sheet/420966/cli-troubleshooting-cheat-sheet
포트 요약: get system interface physical. 속도와 오류 수: diagnose hardware deviceinfo nic <포트>. 광모듈: get system interface transceiver.
같은 대역 장비가 보이는지: get system arp. 경로 시험: execute ping-options source <IP> 뒤 execute ping <목적지>, execute traceroute <목적지>.
링크는 켜졌는데 통신이 안 되면 VLAN 인터페이스 번호와 상대 스위치의 트렁크를 비교합니다.
기술 지원 자료는 execute tac report 로 모읍니다.

## fgt-dynroute | FortiGate OSPF, BGP 확인 | 포티게이트 ospf bgp 이웃 라우팅 프로토콜 확인 | url~FortiGate CLI troubleshooting cheat sheet~https://docs.fortinet.com/document/fortigate/7.6.0/cli-troubleshooting-cheat-sheet/420966/cli-troubleshooting-cheat-sheet
OSPF: get router info ospf neighbor, get router info ospf status, get router info ospf database brief. BGP: get router info bgp summary. 어떤 프로토콜이 도는지: get router info protocols.
이웃이 안 맺어지면 Cisco 와 같은 조건을 봅니다: Area, 타이머, 서브넷, MTU, 인증. 방화벽이라 인터페이스의 정책과 허용 접속도 확인합니다.
프로토콜 경로가 경로표에 없으면 routing-table database 와 비교합니다. 거기에만 있으면 더 나은 경로에 밀린 것입니다.

## fgt-webfilter | FortiGate 에서 특정 사이트만 막힘 | 포티게이트 웹필터 사이트 차단 카테고리 dns 필터 urlfilter 예외 | url~FortiGate CLI troubleshooting cheat sheet~https://docs.fortinet.com/document/fortigate/7.6.0/cli-troubleshooting-cheat-sheet/420966/cli-troubleshooting-cheat-sheet
Log & Report 의 Web Filter, DNS Filter, Application Control 로그에서 사이트 이름과 막은 이유, 프로파일을 봅니다.
예외: 웹 필터 프로파일의 URL Filter 에 주소를 Exempt 나 Allow 로 넣거나, 등급이 틀렸으면 Web Rating Override 로 분류를 바꿉니다.
SSL 검사 때문에 인증서 오류가 나면 그 사이트를 SSL 검사 예외에 넣습니다. 앱이 자체 인증서만 믿는 경우(은행, 메신저)가 흔합니다.
로그가 없는데 안 열리면 필터 문제가 아니므로 debug flow 로 봅니다.

## pan-load | Palo Alto CPU, 디스크, 세션 확인 | 팔로알토 느림 cpu 메모리 디스크 resource-monitor 세션 수 | url~PAN-OS CLI Cheat Sheet: Device Management~https://docs.paloaltonetworks.com/ngfw/pan-os-cli-quick-start/cli-cheat-sheet-device-management
관리 화면이 느리면 관리 쪽: show system resources, show system disk-space, show jobs processed.
통신이 느리면 데이터 쪽: show running resource-monitor, 세션 수는 show session info. 두 쪽의 CPU 가 따로라 화면이 느려도 통신은 멀쩡할 수 있습니다.
디스크가 차면 commit 과 업데이트가 실패합니다. 오래된 소프트웨어와 콘텐츠 파일을 지웁니다.
기본 정보와 가동 시간: show system info. 프로세스 상태: show system software status.

## pan-endreason | Palo Alto 로그의 세션 종료 이유 | 팔로알토 session end reason aged-out tcp-rst-from-server policy-deny 뜻 로그 |
aged-out: 시간이 지나 끝남. UDP 는 정상이고, TCP 인데 받은 바이트가 0이면 상대가 답하지 않은 것입니다.
tcp-rst-from-server: 서버가 거절 — 포트가 닫혔거나 서버 설정. tcp-rst-from-client: 단말이 끊음. tcp-fin: 정상 종료.
policy-deny: 정책이 막음. threat: 보안 프로파일이 막음 — Threat 로그를 봅니다. decrypt-error 계열: 복호화 실패 — 예외 처리를 검토합니다.
동작이 allow 인데 안 된다는 신고는 대부분 aged-out 이나 rst 로 서버 쪽 문제를 보여 줍니다.

## pan-nat | Palo Alto NAT 가 안 됨 | 팔로알토 nat 정책 목적지 nat 보안정책 pre-nat post-nat zone 서버 공개 | url~PAN-OS CLI Cheat Sheet: Networking~https://docs.paloaltonetworks.com/ngfw/pan-os-cli-quick-start/cli-cheat-sheet-networking
가장 많이 틀리는 곳: 외부에 서버를 공개할 때 보안 정책의 목적지 주소는 바꾸기 전 공인 IP, 목적지 zone 은 서버가 실제로 있는 zone 입니다. NAT 정책의 목적지 zone 은 바꾸기 전 기준(보통 untrust)입니다.
확인: show running nat-policy, test nat-policy-match 로 어떤 규칙에 걸리는지, 주소가 모자라는지는 show running ippool.
위에서부터 먼저 맞는 규칙이 적용됩니다. 내부에서 공인 IP 로 접속하려면 출발지와 목적지를 함께 바꾸는 규칙(U-turn NAT)이 필요합니다.

## pan-route | Palo Alto 경로와 ping 확인 | 팔로알토 라우팅 경로 fib ping source 관리포트 데이터포트 | url~PAN-OS CLI Cheat Sheet: Networking~https://docs.paloaltonetworks.com/ngfw/pan-os-cli-quick-start/cli-cheat-sheet-networking
그냥 ping host <IP> 는 관리 포트에서 나갑니다. 실제 통신 길을 시험하려면 ping source <데이터포트 IP> host <IP> 를 씁니다.
경로: show routing route, 실제 전달표는 show routing fib virtual-router <이름>. 특정 주소는 test routing fib-lookup virtual-router <이름> ip <IP>.
업데이트나 라이선스 확인이 안 되면 관리 포트의 인터넷과 DNS 를 봅니다. 데이터 포트로 나가게 하려면 Service Route 를 설정합니다.

## junos-vlan | Juniper 스위치 VLAN 과 트렁크 설정 | 주니퍼 junos vlan trunk access ex 설정 irb 게이트웨이 |
VLAN: set vlans SALES vlan-id 20. access: set interfaces ge-0/0/1 unit 0 family ethernet-switching vlan members SALES. trunk: 같은 자리에 interface-mode trunk 와 vlan members [ SALES VOICE ].
게이트웨이: set interfaces irb unit 20 family inet address 10.1.20.1/24, set vlans SALES l3-interface irb.20.
확인: show vlans, show ethernet-switching table, show interfaces irb terse. 오래된 EX 장비는 irb 대신 vlan 인터페이스, interface-mode 대신 port-mode 를 씁니다.
적용은 commit confirmed 5 로 하고 확인한 뒤 commit 합니다.

## aruba-split | Aruba VSX 두 대 사이가 끊어졌을 때 | 아루바 vsx split brain isl keepalive 끊김 스플릿 linkup-delay | url~AOS-CX 10.13 VSX Guide~https://arubanetworking.hpe.com/techdocs/AOS-CX/10.13/PDF/vsx.pdf
ISL 만 끊기고 keepalive 가 살아 있으면 primary 는 계속 일하고 secondary 는 자기 VSX LAG 를 내립니다. 양쪽에 묶인 서버는 계속 통신됩니다.
둘 다 끊기면 두 대가 모두 주인이라고 여기는 split brain 입니다. 그래서 keepalive 는 ISL 이 아닌 별도 직접 연결과 전용 VRF 로 만듭니다.
재부팅한 장비는 기본 180초(linkup-delay) 뒤에 LAG 를 올립니다. 라우팅이 준비될 시간을 주는 것이라 고장이 아닙니다.
확인: show vsx status, show vsx status linkup-delay, 한쪽에서 상대 상태까지 보려면 끝에 vsx-peer.

## win-time | 윈도우 도메인 시각 맞추기 | w32tm 시각 동기화 시간 틀림 pdc ntp 윈도우 시간 도메인 pc 5분 느려 |
도메인 PC 는 DC 를, DC 는 PDC 역할 서버를, PDC 는 외부 시각 서버를 따릅니다. PDC 하나만 제대로 맞추면 됩니다.
PDC 에서: w32tm /config /manualpeerlist:"time.bora.net time.windows.com" /syncfromflags:manual /reliable:yes /update, net stop w32time, net start w32time, w32tm /resync.
확인: w32tm /query /source, w32tm /query /status, w32tm /monitor. Source 가 Local CMOS Clock 이면 동기화가 안 되는 것입니다.
5분 넘게 차이 나면 Kerberos 인증이 실패합니다. 가상 서버의 DC 는 호스트 시각 동기화를 끕니다. UDP 123 이 열려 있어야 합니다.

## win-dhcpfail | 윈도우 DHCP 서버가 주소를 안 줌 | 윈도우 dhcp 서버 응답없음 bad_address 바인딩 권한부여 안줌 | url~Microsoft Learn: Troubleshoot DHCP guidance~https://learn.microsoft.com/en-us/troubleshoot/windows-server/networking/troubleshoot-dhcp-guidance
서버에서: DHCP Server 서비스가 켜졌는지, AD 권한 부여, 범위에 남은 주소, Address Leases 의 BAD_ADDRESS(주소 충돌), Get-DhcpServerv4Binding 으로 어느 카드에 묶였는지.
netstat -anb 로 UDP 67 을 다른 프로그램(WDS, PXE)이 쓰는지도 봅니다.
다른 대역 PC 만 안 되면 중계 설정(ip helper-address) 누락이거나, 서버에서 중계 주소로 ping 이 안 되는 것입니다.
서버까지 요청이 오는지는 Wireshark 필터 dhcp 로 확인합니다. 안 오면 스위치의 DHCP snooping 과 중계를 봅니다.

## win-gpoevent | 그룹 정책 이벤트 번호로 원인 찾기 | gpo 이벤트 1129 1058 1030 1006 1097 1053 그룹정책 오류 번호 | url~Microsoft Learn: Applying Group Policy troubleshooting guidance~https://learn.microsoft.com/en-us/troubleshoot/windows-server/group-policy/applying-group-policy-troubleshooting-guidance
시스템 로그의 번호로 좁힙니다. 1129: DC 에 연결 안 됨(LDAP 389 차단, 부팅 때 네트워크가 늦음). 1058: SYSVOL 의 정책 파일을 못 읽음. 1030: 정책 목록 조회 실패(이름 조회, 포트). 1006: LDAP 인증 실패(비밀번호 만료, DNS). 1097: 컴퓨터 계정을 못 찾음, 대개 시각이 5분 넘게 다름.
1058 이면 탐색기로 \\<DC>\SYSVOL\<도메인>\Policies 가 열리는지 봅니다. 오류 5는 권한, 53은 경로 없음입니다.
더 자세한 기록은 이벤트 뷰어의 GroupPolicy/Operational 로그입니다.

## win-smb1 | 오래된 복합기, NAS 때문에 SMB1 이 필요한지 확인 | smb1 smbv1 복합기 스캔 nas 구형 켜기 끄기 감사 | url~Microsoft Learn: SMBv1, SMBv2, SMBv3 확인과 설정~https://learn.microsoft.com/en-us/windows-server/storage/file-server/troubleshoot/detect-enable-and-disable-smbv1-v2-v3
켜졌는지: Get-SmbServerConfiguration | Select EnableSMB1Protocol, EnableSMB2Protocol.
끄기 전에 누가 쓰는지 기록합니다: Set-SmbServerConfiguration -AuditSmb1Access $true 뒤 SMBServer\Audit 로그의 3000 번 이벤트.
끄기: Set-SmbServerConfiguration -EnableSMB1Protocol $false. 재부팅이 필요 없습니다. 기능 자체를 제거하면 재부팅됩니다.
SMB1 만 되는 장비는 펌웨어를 올리거나 스캔을 메일, FTP 방식으로 바꿉니다. 최신 윈도우(11 24H2, 서버 2025)는 SMB 서명이 기본 필수라 서명을 못 하는 NAS 도 접속이 안 될 수 있습니다.

## win-cluster | 윈도우 장애 조치 클러스터가 멈춤 | failover cluster 쿼럼 quorum 증인 witness 클러스터 서비스 중지 노드 | url~Microsoft Learn: Manage cluster quorum~https://learn.microsoft.com/en-us/windows-server/failover-clustering/manage-cluster-quorum
절반이 넘는 표(노드와 증인)가 살아 있어야 클러스터가 돕니다. 노드 두 대면 증인(Witness)을 꼭 둡니다.
증인 종류: 공유 디스크(512MB 이상, NTFS 나 ReFS), 다른 서버의 공유 폴더, Azure 클라우드(443 나가는 통신). 공유 폴더 증인은 클러스터 노드와 다른 물리 서버에 둡니다.
확인: Get-ClusterNode, Get-ClusterQuorum, Get-ClusterGroup, 자세한 기록은 Get-ClusterLog -Destination C:\temp -TimeSpan 30.
증인을 바꾼 뒤에는 쿼럼 검증 시험을 돌립니다. 강제로 켜는 것(Start-ClusterNode -ForceQuorum)은 반대편이 확실히 꺼졌을 때만 합니다.

## win-print | 네트워크 프린터가 안 됨 | 프린터 출력 안됨 스풀러 인쇄 대기열 오프라인 9100 |
순서: 1) 프린터 IP 로 ping 2) Test-NetConnection <IP> -Port 9100 3) 다른 PC 에서 출력.
모두 안 되면 프린터나 네트워크(프린터 IP 가 DHCP 로 바뀐 경우가 많음), 한 대만이면 PC 문제입니다. 프린터는 고정 IP 나 DHCP 예약으로 둡니다.
대기열이 막혔으면: net stop spooler, C:\Windows\System32\spool\PRINTERS 안의 파일 삭제, net start spooler.
오프라인 표시는 포트의 SNMP 상태 확인 때문일 수 있어 포트 설정에서 SNMP 를 꺼 봅니다.

## hyperv-net | Hyper-V 가상 머신 통신이 안 됨 | hyper-v 하이퍼브이 가상스위치 외부 vlan vm 통신 |
가상 스위치 종류: 외부(물리망과 통신), 내부(호스트와 VM), 개인(VM 끼리). 외부망에 나가려면 외부 스위치여야 합니다.
확인: Get-VMSwitch, Get-VMNetworkAdapter -VMName <이름>, VLAN 은 Get-VMNetworkAdapterVlan. VLAN 을 쓰면 물리 스위치 포트가 트렁크여야 합니다.
호스트는 되고 VM 만 안 되면 VLAN 번호, 물리 스위치의 포트 보안(MAC 개수 제한), MAC 중복을 봅니다.
외부 스위치를 만들면 호스트의 네트워크가 잠깐 끊기므로 원격 작업 때 주의합니다.

## lin-time | 리눅스 시각 동기화 | chrony chronyc ntp 리눅스 시간 틀림 timedatectl |
확인: timedatectl 의 System clock synchronized, chronyc sources -v(별표가 지금 따르는 서버), chronyc tracking 의 오차.
설정: /etc/chrony.conf 에 server <사내NTP> iburst, systemctl restart chronyd. 크게 틀렸으면 chronyc makestep 으로 바로 맞춥니다.
시간대: timedatectl set-timezone Asia/Seoul.
맞춰지지 않으면 UDP 123 과 방화벽을 봅니다. DB 서버의 시각을 뒤로 되돌리면 문제가 생길 수 있어 서비스와 상의합니다.

## lin-boot | 리눅스가 emergency mode 로 부팅됨 | emergency mode 부팅 안됨 fstab 오류 복구모드 마운트 실패 |
대부분 /etc/fstab 에 적힌 디스크가 없거나 오타입니다.
순서: root 비밀번호로 들어가 journalctl -xb 에서 실패한 마운트 확인 → mount -o remount,rw / → /etc/fstab 의 그 줄을 고치거나 앞에 # → systemctl daemon-reload → reboot.
예방: fstab 을 고친 뒤 재부팅하기 전에 mount -a 와 findmnt --verify 로 확인합니다. 없어도 부팅돼야 하는 디스크에는 nofail 을 넣습니다. 장치 이름(/dev/sdb) 대신 UUID 를 씁니다(blkid).
파일 시스템 손상이면 마운트를 푼 상태에서 xfs 는 xfs_repair, ext4 는 fsck. 먼저 백업이나 스냅샷을 남깁니다.

## lin-rootpw | 리눅스 root 비밀번호 분실 | root 비밀번호 분실 리눅스 초기화 grub rd.break |
RHEL 계열: 부팅 메뉴에서 e → linux 로 시작하는 줄 끝에 rd.break → Ctrl+x. 그다음 mount -o remount,rw /sysroot, chroot /sysroot, passwd root, touch /.autorelabel, exit 두 번.
Ubuntu: 부팅 메뉴의 Advanced options → recovery mode → root, mount -o remount,rw /, passwd <계정>.
.autorelabel 을 빼먹으면 SELinux 때문에 로그인이 안 됩니다. 재부팅 때 시간이 걸립니다.
콘솔 접근이 있어야 하고 서버가 꺼졌다 켜지므로 점검 시간에 합니다. 관리 권한이 있는 서버에만 합니다.

## lin-nfs | NFS 마운트가 안 되거나 멈춤 | nfs 마운트 실패 stale file handle permission denied 멈춤 리눅스 |
확인: showmount -e <서버>, nc -zv <서버> 2049, 서버의 /etc/exports 와 exportfs -v.
access denied: exports 에 클라이언트 IP 가 없음(고친 뒤 exportfs -ra). Permission denied 로 쓰기만 안 되면 UID 가 다르거나 root_squash. Stale file handle: 서버에서 폴더를 다시 만든 것이라 umount -l 뒤 다시 마운트.
서버가 죽으면 hard 마운트는 기다리느라 df 같은 명령도 멈춥니다. 서버가 돌아오면 풀립니다.
fstab 에는 _netdev 를 넣어 네트워크가 준비된 뒤 마운트하게 합니다.

## lin-selinux | SELinux 때문에 안 되는지 확인 | selinux 권한 거부 avc denied setenforce restorecon httpd |
권한도 방화벽도 맞는데 안 되면 확인합니다: getenforce, ausearch -m avc -ts recent.
잠깐 setenforce 0 으로 바꿔 되면 SELinux 가 원인입니다. 확인 뒤 바로 setenforce 1 로 돌립니다.
고치기: 파일을 옮겨 표시가 틀렸으면 restorecon -Rv <경로>, 다른 경로를 쓰면 semanage fcontext -a -t httpd_sys_content_t "<경로>(/.*)?" 뒤 restorecon, 다른 포트를 쓰면 semanage port -a -t http_port_t -p tcp 8081, 웹 서버가 밖으로 연결하려면 setsebool -P httpd_can_network_connect on.
아예 끄는 것보다 필요한 것만 허용합니다.

## lin-cron | 리눅스 예약 작업이 안 돎 | cron crontab 실행 안됨 예약작업 스크립트 리눅스 |
확인: crontab -l, systemctl status crond(Ubuntu 는 cron), journalctl -u crond 또는 /var/log/cron 에 실행 기록이 있는지.
직접 실행하면 되는데 cron 에서만 안 되면 환경이 다른 것입니다. PATH 가 짧으므로 명령을 전체 경로로 쓰고, 작업 폴더로 cd 한 뒤 실행합니다.
결과 남기기: 5 2 * * * /opt/backup.sh >> /var/log/backup.log 2>&1. % 는 \% 로 적습니다.
실행 권한(chmod +x)과 첫 줄(#!/bin/bash), 윈도우에서 만든 파일의 줄바꿈(dos2unix)도 봅니다.

## nginx-proxy | Nginx 프록시에서 504 나 끊김 | nginx 504 502 proxy_read_timeout upstream 시간초과 프록시 웹소켓 헤더 | url~nginx: ngx_http_proxy_module~https://nginx.org/en/docs/http/ngx_http_proxy_module.html
기본 시간 제한은 연결, 읽기, 쓰기 모두 60초입니다. 60초쯤에 504 가 나면 proxy_read_timeout 을 넘긴 것입니다. 이 시간은 전체 응답이 아니라 읽기와 읽기 사이의 간격입니다.
error.log 문구: connect() failed (111) 은 뒤 서버가 꺼짐, upstream timed out 은 느림, no live upstreams 는 모두 실패로 표시됨.
Host 헤더는 기본으로 뒤 서버 이름으로 바뀌므로 proxy_set_header Host $host; 를 넣고, 실제 접속자 주소는 X-Forwarded-For 로 넘깁니다.
시간을 늘리기 전에 뒤 서버가 왜 느린지 먼저 봅니다. 적용: nginx -t 뒤 systemctl reload nginx.

## docker-subnet | 도커 때문에 사내망 일부와 통신이 안 됨 | docker 172.17 대역 겹침 충돌 서브넷 변경 daemon.json bip | url~Docker Docs: Bridge network driver~https://docs.docker.com/engine/network/drivers/bridge/
도커가 만든 네트워크 대역(기본 172.17.0.0/16)이 사내 대역과 겹치면 그 대역으로 가는 통신이 서버 안에서 사라집니다.
확인: ip route 에 docker0 나 br- 로 가는 줄이 사내 대역과 겹치는지, docker network ls, docker network inspect <이름>.
바꾸기: /etc/docker/daemon.json 에 bip(기본 bridge)와 default-address-pools(새로 만드는 네트워크)를 사내에서 안 쓰는 대역으로 넣고 도커를 다시 시작합니다. 직접 만들 때는 docker network create --subnet.
이미 만든 네트워크는 지우고 다시 만들어야 바뀝니다. 도커를 다시 시작하면 컨테이너가 함께 멈춥니다.

## docker-disk | 도커가 디스크를 다 씀 | docker 용량 부족 overlay2 로그 prune 이미지 정리 |
확인: docker system df -v, 큰 로그는 du -sh /var/lib/docker/containers/*.
정리: docker image prune -a(안 쓰는 이미지), docker container prune, docker builder prune. 볼륨에는 DB 데이터가 있을 수 있어 docker volume prune 은 하나씩 확인한 뒤에만 합니다.
로그 제한: daemon.json 에 "log-driver":"json-file","log-opts":{"max-size":"50m","max-file":"3"}. 새로 만든 컨테이너부터 적용됩니다.
/var/lib/docker 안의 파일을 직접 지우지 않습니다.

## k8s-node | 쿠버네티스 노드가 NotReady | kubernetes node notready kubelet disk pressure 노드 장애 drain cordon |
순서: kubectl describe node <이름> 의 Conditions(DiskPressure, MemoryPressure), 그 노드에서 systemctl status kubelet, journalctl -u kubelet -n 100, 디스크 여유, 컨테이너 런타임 상태, API 서버 6443 포트 연결.
네트워크 플러그인(CNI)이 준비되지 않아도 NotReady 입니다: kubectl get pods -n kube-system -o wide.
점검할 때: kubectl cordon <노드>(새 파드 안 받음), kubectl drain <노드> --ignore-daemonsets --delete-emptydir-data, 끝나면 kubectl uncordon <노드>.
drain 은 임시 폴더(emptyDir)의 데이터를 지웁니다. 인증서 만료도 확인합니다: kubeadm certs check-expiration.

## k8s-svc | 쿠버네티스 서비스로 접속이 안 됨 | kubernetes service endpoints targetport selector 접속 안됨 nodeport ingress |
안에서 밖으로 차례로 봅니다. 1) 파드에 직접: kubectl port-forward pod/<이름> 8080:80 2) 서비스의 연결 대상: kubectl get endpoints <서비스> 3) 다른 파드에서 서비스 이름으로 접속 4) NodePort, LoadBalancer, Ingress.
Endpoints 가 비었으면 selector 라벨이 파드와 다르거나 readiness 검사가 실패한 것입니다. 있는데 안 되면 targetPort 가 프로그램의 실제 포트와 다른 것입니다.
이름으로만 안 되면 CoreDNS 파드를 봅니다. NetworkPolicy 가 막는지도 확인합니다.
프로그램이 127.0.0.1 로만 듣고 있으면 파드 밖에서 접속되지 않습니다.

## aws-nat | AWS 사설 서브넷에서 인터넷이 안 됨 | aws nat gateway 프라이빗 서브넷 인터넷 안됨 라우팅 테이블 yum |
사설 서브넷의 라우팅 테이블에 0.0.0.0/0 → NAT 게이트웨이가 있어야 하고, NAT 게이트웨이는 공인 서브넷(0.0.0.0/0 → 인터넷 게이트웨이)에 있어야 합니다. NAT 를 사설 서브넷에 만든 실수가 흔합니다.
보안 그룹의 나가는 규칙과 네트워크 ACL 의 돌아오는 포트(1024~65535)도 봅니다.
NAT 게이트웨이는 가용 영역마다 하나씩 두는 것이 안전합니다. S3 처럼 AWS 서비스만 쓰면 VPC 엔드포인트가 더 싸고 인터넷을 거치지 않습니다.
서브넷에 라우팅 테이블을 연결하지 않으면 기본 테이블을 씁니다.

## aws-lb | AWS 로드밸런서에서 502, 503, 504 | alb elb 대상 비정상 unhealthy target 502 503 504 헬스체크 |
503: 정상인 대상이 없음. 대상 그룹의 Health status 와 이유를 봅니다. 502: 대상이 연결을 끊거나 이상한 응답. 504: 대상이 시간 안에 답하지 않음(기본 유휴 시간 60초).
헬스체크 실패: 경로가 200 이 아닌 응답(로그인 화면으로 302), 대상 보안 그룹이 로드밸런서의 보안 그룹을 허용하지 않음, 포트가 다름.
502 가 가끔 나오면 뒤 서버의 keep-alive 시간이 로드밸런서의 유휴 시간보다 짧은 것입니다. 뒤 서버를 더 길게 합니다.
요청별 기록은 액세스 로그를 S3 로 남겨 봅니다.

## azure-vpn | Azure 사이트 간 VPN 이 안 붙음 | azure 애저 vpn gateway 사이트간 연결 안됨 공유키 로컬 네트워크 게이트웨이 | url~Microsoft Learn: Troubleshoot Azure site-to-site VPN~https://learn.microsoft.com/en-us/azure/vpn-gateway/vpn-gateway-troubleshoot-site-to-site-cannot-connect
먼저 Azure 의 VPN 게이트웨이를 재설정하고 사내 장비의 터널도 다시 시작합니다.
비교할 것: 공유 키, 로컬 네트워크 게이트웨이에 적은 사내 공인 IP, 사내 장비에 적은 Azure 공인 IP, 정책 기반이면 양쪽 대역이 똑같은지.
게이트웨이 서브넷(GatewaySubnet)에 붙인 사용자 경로(UDR)나 NSG 가 있으면 떼고 시험합니다.
가끔 끊기면 로컬 네트워크 대역에 사내 장비의 공인 IP 가 들어 있는지, 사내 쪽 PFS 설정이 다른지 봅니다. 게이트웨이는 ping 에 답하지 않으므로 ping 으로 판단하지 않습니다.

## srv-hw | 서버 하드웨어 경고 확인(iDRAC, iLO) | idrac ilo 서버 경고등 하드웨어 장애 전원 디스크 메모리 로그 델 hp |
서버의 관리 포트(Dell iDRAC, HPE iLO)로 접속하면 OS 가 꺼져 있어도 상태와 화면을 봅니다.
확인: 시스템 로그(SEL, IML), 전원 두 개의 입력, 팬, 온도, 메모리 오류, 디스크와 RAID 상태.
주황색 불: 로그에서 부품 위치를 확인한 뒤 교체합니다. 디스크는 Predictive Failure 단계에서 미리 바꿉니다. 메모리는 ECC 오류가 반복되는 슬롯의 것을 바꿉니다.
관리 포트는 별도 관리 VLAN 에 두고 처음 비밀번호를 바꿉니다. 인터넷에 열지 않습니다. 교체 접수에는 서비스 태그나 시리얼 번호가 필요합니다.

## srv-ups | UPS 용량과 배터리 점검 | ups 배터리 교체 정전 버티는 시간 용량 계산 va w |
VA 가 아니라 W 로 계산하고, 최대의 70% 안쪽으로 씁니다. 장비 전원이 두 개면 서로 다른 UPS 나 전원 계통에 꽂습니다. 한쪽이 꺼졌을 때 남은 쪽이 전체를 감당해야 합니다.
납축전지는 보통 3~5년마다 바꿉니다. 온도가 높으면 더 빨리 약해집니다.
점검: 자체 시험, 남은 시간, 배터리 교체 알림. UPS 와 서버를 연결해 두면 배터리가 떨어지기 전에 서버를 안전하게 끕니다.
정전이 끝났는데 장비가 안 켜지면 서버의 AC Recovery 설정을 봅니다.

## db-conn | 응용 프로그램이 DB 에 접속하지 못함 | db 접속 안됨 oracle mysql mssql 1433 3306 1521 5432 연결 실패 데이터베이스 |
포트: MSSQL 1433, MySQL 3306, PostgreSQL 5432, Oracle 1521. 응용 서버에서 Test-NetConnection 이나 nc -zv 로 먼저 확인합니다.
포트가 안 열리면: DB 서비스, 듣는 주소(MySQL bind-address, PostgreSQL listen_addresses, MSSQL TCP/IP 사용), 방화벽.
포트는 열리는데 거절되면: 계정과 접속 허용 주소(PostgreSQL pg_hba.conf, MySQL 의 user@host), 연결 수 한도 초과, 비밀번호 만료.
가끔 끊기면 방화벽의 세션 시간 제한보다 연결 풀의 유휴 시간이 긴 것입니다. 풀의 시간을 더 짧게 하거나 keepalive 를 켭니다.

## stor-perf | 스토리지가 느린지 판단하기 | 스토리지 느림 iops 지연 latency 대기 큐 처리량 기준 ms |
지연 시간으로 판단합니다. 흔히 쓰는 기준: SSD 는 1~2ms 안쪽이 정상, 하드디스크는 10ms 안쪽, 20ms 를 계속 넘으면 사용자가 느낍니다.
IOPS 가 낮은데 지연이 높으면 스토리지나 경로 문제, 둘 다 높으면 요청이 한도를 넘은 것입니다.
원인: 백업이나 중복 제거 시각, RAID 재구성, 용량이 90% 넘게 참, 컨트롤러 한쪽에만 몰림, 경로(FC, iSCSI) 오류.
경로 확인: 스위치 포트의 CRC, 호스트의 다중 경로 상태(esxcli storage core path list, multipath -ll). 어느 VM 이 많이 쓰는지는 esxtop 이나 vCenter 성능 화면에서 봅니다.
