## q-win | 윈도우 네트워크 명령어 모음 | 윈도우 windows 네트워크 명령어 cmd powershell ipconfig ping tracert netstat arp route nslookup test-netconnection 확인 |
주소와 경로
ipconfig /all :: IP, 게이트웨이, DNS, DHCP 서버, MAC
ipconfig /release :: 받은 주소 반납. 이어서 ipconfig /renew 로 다시 받기
ipconfig /flushdns :: DNS 기억 지우기
arp -a :: IP 와 MAC 표
route print :: 경로 표
route -p add 10.20.0.0 mask 255.255.0.0 10.10.30.254 :: 재시작해도 남는 경로
통신 확인
ping -t 10.0.0.1 :: 멈출 때까지 (Ctrl+C)
ping -f -l 1472 10.0.0.1 :: MTU 시험
tracert -d 8.8.8.8 :: 지나는 곳. -d 는 이름 찾기 생략
pathping 8.8.8.8 :: 구간별 손실
Test-NetConnection 10.10.30.5 -Port 443 :: 포트 열림 (PowerShell)
nslookup www.example.com 10.0.0.53 :: 그 DNS 서버에 직접 묻기
연결과 프로그램
netstat -ano | findstr :443 :: 포트를 쓰는 프로그램 번호
tasklist /fi "PID eq 1234" :: 번호로 프로그램 이름
Get-NetTCPConnection -State Listen :: 열어 둔 포트
netsh wlan show interfaces :: 와이파이 신호와 채널
netsh advfirewall show allprofiles :: 방화벽 상태
netsh int ip reset :: 네트워크 초기화. 재시작 필요

## q-lin | 리눅스 네트워크 명령어 모음 | 리눅스 linux 네트워크 명령어 ip addr route ss dig curl nmcli ethtool tcpdump firewall-cmd 확인 |
주소와 경로
ip -br addr :: 주소를 한 줄씩
ip route :: 경로
ip route get 8.8.8.8 :: 그 주소로 갈 때 쓰는 길
ip neigh :: ARP 표
ip link set ens192 up :: 켜기
ethtool ens192 :: 속도, 링크
ethtool -S ens192 | grep -iE "err|drop|crc" :: 오류
연결
ss -lntup :: 열어 둔 포트와 프로그램
ss -ant state established :: 연결된 것
nc -zv 10.10.30.5 443 :: 포트 시험
curl -vk https://10.10.30.5/ :: 웹 응답과 인증서
dig @10.0.0.53 www.example.com :: 그 DNS 서버에 묻기
resolvectl status :: 쓰는 DNS (Ubuntu)
mtr -n 8.8.8.8 :: 구간별 손실
tcpdump -nni ens192 host 10.10.20.55 and port 443
방화벽
firewall-cmd --list-all :: RHEL, Rocky
firewall-cmd --permanent --add-port=443/tcp :: 추가. 이어서 firewall-cmd --reload
ufw status verbose :: Ubuntu
nft list ruleset :: 실제로 적용된 규칙

## q-linadm | 리눅스 서버 관리 명령어 모음 | 리눅스 linux 서버 명령어 systemctl journalctl df du top free ps chmod chown 로그 용량 프로세스 사용자 기본 |
서비스와 로그
systemctl status nginx
systemctl restart nginx
systemctl enable --now nginx :: 켜고 부팅 때도 시작
systemctl --failed :: 실패한 서비스
journalctl -u nginx -n 100 --no-pager
journalctl -p err -b :: 이번 부팅의 오류
tail -f /var/log/messages :: Ubuntu 는 /var/log/syslog
용량과 성능
df -h :: 디스크
df -i :: 파일 개수 한도
du -xh / --max-depth=2 | sort -h | tail -20 :: 큰 폴더
free -h :: 메모리. available 을 봄
top :: P 는 CPU 순, M 은 메모리 순
uptime :: 부하 평균
lsblk -f :: 디스크 구성
dmesg -T | tail -50 :: 하드웨어와 커널 메시지
사용자와 파일
useradd -m -s /bin/bash kim
passwd kim
usermod -aG wheel kim :: sudo 권한 (Ubuntu 는 sudo 그룹)
last -n 20 :: 접속 기록
chmod 640 file
chown app:app file
find /var/log -name "*.log" -size +500M

## q-winadm | 윈도우 서버 관리 명령어 모음 | 윈도우 windows 서버 명령어 powershell 서비스 이벤트 로그 디스크 사용자 ad gpupdate dcdiag repadmin 관리 |
서비스와 상태
Get-Service | Where-Object Status -eq Stopped
Restart-Service Spooler
Get-WinEvent -FilterHashtable @{LogName='System';Level=1,2;StartTime=(Get-Date).AddDays(-1)} :: 하루 동안의 오류
systeminfo | findstr /i "boot" :: 마지막 부팅
Get-Volume :: 디스크 여유
Get-Process | Sort-Object CPU -Descending | Select-Object -First 10
Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 5 :: 최근 패치
AD
dcdiag /v :: 도메인 컨트롤러 진단
repadmin /replsummary :: 복제 상태
netdom query fsmo :: 역할 서버
nltest /dsgetdc:corp.local :: 어느 DC 를 쓰는지
Get-ADUser kim -Properties LockedOut,PasswordLastSet
Unlock-ADAccount kim
Search-ADAccount -LockedOut
그룹 정책과 시각
gpupdate /force
gpresult /h C:\gp.html :: 적용된 정책 보고서
w32tm /query /status
quser :: 접속자. logoff <번호> 로 끊기

## q-openssl | 인증서 확인 명령어(openssl) | openssl 명령어 인증서 확인 만료일 s_client x509 체인 tls 버전 시험 개인키 일치 변환 |
원격 서버의 인증서 보기
openssl s_client -connect tool.corp.local:443 -servername tool.corp.local </dev/null | openssl x509 -noout -subject -issuer -dates -ext subjectAltName
openssl s_client -connect tool.corp.local:443 -showcerts </dev/null :: 체인 전체
openssl s_client -connect tool.corp.local:443 -tls1_2 </dev/null :: TLS 1.2 로만
파일 보기
openssl x509 -in site.crt -noout -text
openssl x509 -in site.crt -noout -enddate
openssl req -in site.csr -noout -text :: 신청 파일
openssl verify -CAfile ca.crt -untrusted mid.crt site.crt :: 체인이 맞는지
인증서와 개인 키가 한 쌍인지 (두 값이 같아야 함)
openssl x509 -in site.crt -noout -pubkey | sha256sum
openssl pkey -in site.key -pubout | sha256sum
변환
openssl x509 -inform der -in a.cer -out a.crt :: DER 을 PEM 으로
openssl pkcs12 -export -in site.crt -inkey site.key -certfile chain.crt -out site.pfx
Verify return code: 0 (ok) 면 정상이고, 20 이나 21 이면 중간 인증서가 빠졌거나 CA 를 모르는 것입니다. 10 은 만료입니다.

## q-wireshark | Wireshark 필터 모음 | wireshark 와이어샤크 필터 display filter 재전송 tcp.analysis 보는 법 패킷 분석 명령어 capture filter |
화면 필터
ip.addr == 10.10.20.55
ip.addr == 10.10.20.55 && tcp.port == 443
tcp.flags.syn == 1 && tcp.flags.ack == 0 :: 연결 시도만
tcp.flags.reset == 1 :: 끊긴 연결
tcp.analysis.retransmission :: 재전송(손실)
tcp.analysis.zero_window :: 받는 쪽이 느림
tcp.time_delta > 1 :: 1초 넘게 멈춘 곳
dns.flags.rcode != 0 :: DNS 실패
dhcp :: DHCP 과정
arp.duplicate-address-detected :: IP 충돌
icmp.type == 3 :: 갈 수 없음, MTU 초과
tls.handshake.type == 1 :: TLS 시작(접속하려는 이름)
eapol :: 802.1X, 와이파이 인증
stp :: STP
vlan.id == 20
잡을 때 필터 (문법이 다름)
host 10.10.20.55 and port 443
not port 22
보는 순서: 통계 → 대화(Conversations)로 많이 쓴 상대 찾기 → 연결 하나 골라 TCP 스트림 따라가기 → 전문가 정보(Expert Information)에서 경고 보기

## q-vmware | ESXi 명령어 모음(esxcli) | vmware esxi esxcli 명령어 vmkping vim-cmd 네트워크 스토리지 확인 서비스 재시작 |
네트워크
esxcli network nic list :: 물리 랜카드와 속도
esxcli network nic stats get -n vmnic0 :: 오류
esxcli network ip interface ipv4 get :: vmk 주소
esxcli network vswitch standard list
esxcli network ip neighbor list :: ARP
vmkping -I vmk1 -d -s 8972 10.10.50.20 :: 점보 프레임 시험
vim-cmd hostsvc/net/query_networkhint --pnic-name=vmnic0 :: CDP, LLDP 로 스위치 포트 확인
pktcap-uw --uplink vmnic0 -o /tmp/a.pcap :: 캡처
스토리지
esxcli storage core path list
esxcli storage core adapter rescan --all
esxcli storage filesystem list :: 데이터스토어 용량
VM 과 호스트
vim-cmd vmsvc/getallvms
vim-cmd vmsvc/power.getstate 12
esxcli vm process list :: 켜진 VM
esxcli vm process kill --type=soft --world-id=12345 :: 멈춘 VM 끄기
esxcli system version get
esxcli system maintenanceMode set --enable true
/etc/init.d/hostd restart :: 관리 서비스 재시작
/etc/init.d/vpxa restart
esxcli software vib list
tail -f /var/log/vmkernel.log

## q-docker | 도커와 쿠버네티스 명령어 모음 | docker 도커 kubectl 쿠버네티스 k8s 명령어 logs exec ps compose describe get pods 확인 |
도커
docker ps -a :: 컨테이너와 상태
docker logs --tail 100 -f web
docker exec -it web sh :: 안으로 들어가기
docker inspect web | grep -i ipaddress
docker network ls
docker stats --no-stream :: CPU, 메모리
docker compose up -d
docker compose down
docker system df :: 디스크
인터넷이 안 되는 곳으로 옮기기
docker save app:1.0 | gzip > app.tgz :: 밖에서
docker load < app.tgz :: 안에서
쿠버네티스
kubectl get nodes -o wide
kubectl get pods -A -o wide
kubectl describe pod web-0 :: 맨 아래 Events 에 이유
kubectl logs web-0 --previous :: 죽기 전 로그
kubectl exec -it web-0 -- sh
kubectl get svc,endpoints,ingress
kubectl rollout restart deploy/web
kubectl rollout undo deploy/web :: 이전 버전으로
kubectl top nodes
kubectl cordon node1 :: 새 파드 막기. 비우기는 kubectl drain node1 --ignore-daemonsets --delete-emptydir-data

## lin-fw | 리눅스 방화벽 포트 열기(firewalld, ufw) | 리눅스 방화벽 포트 열기 firewall-cmd ufw iptables nftables 허용 특정 ip 만 rich rule 설정 |
RHEL, Rocky (firewalld):
firewall-cmd --permanent --add-port=8080/tcp
firewall-cmd --permanent --add-service=https
firewall-cmd --reload
firewall-cmd --list-all
특정 대역에서만 허용
firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=10.0.0.0/24 port port=22 protocol=tcp accept'
firewall-cmd --permanent --remove-service=ssh :: 위 규칙을 넣은 뒤 전체 허용을 지움
Ubuntu (ufw):
ufw allow 22/tcp :: 켜기 전에 SSH 부터
ufw allow from 10.0.0.0/24 to any port 8080 proto tcp
ufw enable
ufw status numbered
ufw delete 3
확인 순서
1. 서비스가 그 포트를 열었는지: ss -lntp | grep 8080. 127.0.0.1:8080 으로 나오면 자기 자신만 접속할 수 있음
2. 서버 방화벽
3. 중간 방화벽이나 클라우드 보안 그룹
도커로 띄운 포트는 ufw 규칙을 거치지 않고 열리는 경우가 많습니다. 도커 포트를 127.0.0.1:8080:80 처럼 묶거나 DOCKER-USER 체인에서 막습니다.

## lin-dnsset | 리눅스 DNS 설정이 자꾸 원래대로 돌아감 | 리눅스 dns 설정 resolv.conf 초기화 바뀜 systemd-resolved networkmanager netplan 고정 |
/etc/resolv.conf 를 직접 고치면 NetworkManager 나 systemd-resolved 가 다시 덮어씁니다. 관리 도구에서 바꿔야 남습니다.
RHEL, Rocky:
nmcli con mod ens192 ipv4.dns "10.0.0.53 10.0.0.54" ipv4.ignore-auto-dns yes
nmcli con up ens192
Ubuntu:
netplan 파일의 nameservers 를 고치고 netplan apply
resolvectl status :: 실제로 쓰는 서버. resolv.conf 에는 127.0.0.53 으로만 보임
이름을 못 찾을 때 확인
1. dig @10.0.0.53 이름 으로 서버에 직접 물어봅니다. 되면 단말 설정, 안 되면 서버나 방화벽(53 TCP/UDP) 문제입니다.
2. /etc/hosts 에 옛 주소가 적혀 있지 않은지 봅니다.
3. /etc/nsswitch.conf 의 hosts 줄에 dns 가 있는지 봅니다.
4. .local 로 끝나는 사내 도메인은 mDNS 와 겹쳐 안 될 수 있습니다. resolvectl domain 으로 그 도메인을 사내 DNS 로 보내게 합니다.

## win-ipset | 윈도우에서 고정 IP, DNS 바꾸기 | 윈도우 고정 ip 설정 방법 dns 변경 자동으로 받기 제어판 ncpa.cpl netsh pc 초보 |
화면에서
1. Win + R 을 누르고 ncpa.cpl 을 칩니다.
2. 쓰는 어댑터를 오른쪽 클릭 → 속성 → 인터넷 프로토콜 버전 4(TCP/IPv4) → 속성
3. 다음 IP 주소 사용을 고르고 IP, 서브넷 마스크, 게이트웨이, DNS 를 넣습니다. 자동으로 받으려면 두 곳 모두 자동을 고릅니다.
명령으로
netsh interface show interface :: 어댑터 이름 확인
netsh interface ip set address "이더넷" static 10.10.20.55 255.255.255.0 10.10.20.1
netsh interface ip set dns "이더넷" static 10.0.0.53
netsh interface ip add dns "이더넷" 10.0.0.54 index=2
netsh interface ip set address "이더넷" dhcp :: 다시 자동으로
netsh interface ip set dns "이더넷" dhcp
주의
- 관리자 권한 창에서 실행합니다.
- 게이트웨이는 어댑터 하나에만 넣습니다. 랜카드가 둘인데 둘 다 넣으면 통신이 됐다 안 됐다 합니다.
- 같은 주소를 쓰는 장비가 있는지 먼저 ping 과 arp -a 로 확인합니다.

## win-multinic | 랜카드가 두 개인 서버의 통신이 이상함 | 랜카드 두 개 게이트웨이 두 개 multi homed 서버 경로 비대칭 route -p add 업무망 백업망 metric |
원인: 게이트웨이를 양쪽에 다 넣으면 나가는 길이 하나로 몰리거나 왔다 갔다 하고, 들어온 카드와 다른 카드로 답이 나가 방화벽이 버립니다.
고치는 법
1. 게이트웨이는 업무망 카드 하나에만 둡니다.
2. 백업망, 관리망 쪽은 필요한 대역만 정적 경로로 넣습니다.
route -p add 10.50.0.0 mask 255.255.0.0 10.40.0.1 if 12
route print :: 인터페이스 번호는 맨 위 목록에 있음
리눅스에서는
ip route add 10.50.0.0/16 via 10.40.0.1 dev ens224
nmcli con mod ens224 +ipv4.routes "10.50.0.0/16 10.40.0.1" ipv4.never-default yes
3. 관리망 카드의 DNS 등록을 끕니다(어댑터 → IPv4 → 고급 → DNS → 이 연결의 주소를 DNS 에 등록 해제). 안 끄면 이름으로 접속할 때 관리망 주소가 나옵니다.
4. 그래도 양쪽에서 들어오는 접속을 받아야 하면 리눅스는 정책 라우팅(ip rule)으로 들어온 카드로 답하게 합니다.

## win-update | 폐쇄망 윈도우 패치(WSUS, 오프라인) | 윈도우 업데이트 폐쇄망 오프라인 패치 wsus 카탈로그 msu 설치 dism 인터넷 안 되는 서버 |
한 대씩 (몇 대 안 될 때)
1. 인터넷이 되는 PC 에서 Microsoft Update 카탈로그(catalog.update.microsoft.com)를 열어 OS 버전에 맞는 이번 달 누적 업데이트를 받습니다.
2. 필요하면 서비스 스택 업데이트(SSU)를 먼저 넣습니다. 요즘 누적 업데이트에는 들어 있습니다.
3. 파일의 해시를 확인하고 승인된 매체로 옮깁니다.
4. 설치
wusa.exe C:\patch\windows-kb0000000-x64.msu /quiet /norestart
DISM /Online /Add-Package /PackagePath:C:\patch\file.cab
Get-HotFix | Sort-Object InstalledOn -Descending
여러 대일 때
- 밖에 WSUS 한 대, 안에 WSUS 한 대를 둡니다. 밖에서 받은 뒤 WsusContent 폴더와 wsusutil export 로 뽑은 목록을 옮겨 안에서 import 합니다. 두 서버의 언어와 속도 설치 설정이 같아야 합니다.
- WSUS 는 새 기능 개발이 멈춘 상태지만 계속 쓸 수 있습니다. 새로 만들면 대체 제품도 함께 검토합니다.
순서: 시험 서버 → 덜 중요한 서버 → 이중화된 서버 한 대씩. 설치 전에 스냅샷이나 백업을 남깁니다.

## lin-offline | 폐쇄망 리눅스 패키지 설치(로컬 저장소) | 리눅스 폐쇄망 오프라인 패키지 설치 yum dnf apt 로컬 저장소 repository iso rpm 의존성 인터넷 없이 pip |
설치 ISO 를 저장소로 (RHEL, Rocky):
mount -o loop /data/Rocky-9.iso /mnt/iso
/etc/yum.repos.d/local.repo 파일
[local-baseos]
name=Local BaseOS
baseurl=file:///mnt/iso/BaseOS
enabled=1
gpgcheck=0
[local-appstream]
name=Local AppStream
baseurl=file:///mnt/iso/AppStream
enabled=1
gpgcheck=0
설치
dnf --disablerepo='*' --enablerepo='local-*' install httpd
ISO 에 없는 것
dnf download --resolve --alldeps --destdir ./pkg zabbix-agent2 :: 인터넷 되는 같은 버전 OS 에서
dnf install ./pkg/*.rpm :: 옮겨 와서
내부 저장소 서버: reposync 로 받고 createrepo_c 로 목록을 만든 뒤 웹 서버로 나눠 줍니다.
Ubuntu 는 apt-mirror 나 aptly, 또는 받은 .deb 를 apt install ./*.deb
Python
pip download -d ./whl -r requirements.txt :: 밖에서. OS 와 파이썬 버전이 같아야 함
pip install --no-index --find-links ./whl -r requirements.txt :: 안에서
운영에서는 gpgcheck=1 로 하고 키 파일도 함께 옮깁니다.

## lin-log | 리눅스 로그 위치와 용량 관리(logrotate) | 리눅스 로그 위치 /var/log messages secure syslog auth.log logrotate journald 용량 줄이기 보관 logrotate 설정 |
위치
- /var/log/messages(RHEL), /var/log/syslog(Ubuntu): 전반
- /var/log/secure(RHEL), /var/log/auth.log(Ubuntu): 로그인, sudo
- /var/log/cron, /var/log/dnf.log, /var/log/apt/
- /var/log/audit/audit.log: 보안 감사, SELinux 차단
- /var/log/nginx/, /var/log/httpd/: 웹
- journalctl: systemd 가 모은 전체
용량 줄이기
journalctl --disk-usage
journalctl --vacuum-size=500M
/etc/systemd/journald.conf 의 SystemMaxUse=1G
logrotate (/etc/logrotate.d/app)
/var/log/app/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
시험
logrotate -d /etc/logrotate.d/app :: 실제로 하지 않고 시험
지운 뒤에도 용량이 안 줄면 프로그램이 파일을 잡고 있는 것입니다. lsof +L1 로 찾아 그 서비스를 재시작합니다. 열려 있는 로그는 지우지 말고 truncate -s 0 파일 로 비웁니다.

## srv-raid | 서버 디스크가 고장났을 때(RAID 교체) | raid 디스크 고장 교체 rebuild degraded 핫스페어 perccli storcli ssacli hpe dell 서버 하드 주황불 |
1. 어느 디스크인지 관리 화면(iDRAC, iLO)이나 도구로 확인합니다. 불빛만 믿지 않습니다.
perccli64 /c0 show :: Dell. 디스크 상태 Onln 정상, Failed 고장, Rbld 복구 중
storcli64 /c0/eall/sall show :: Broadcom 계열
ssacli ctrl all show config :: HPE
2. 백업이 최근 것인지 확인합니다. RAID 5 는 복구 중 하나가 더 죽으면 모두 잃습니다.
3. 자리 표시등을 켜서(perccli64 /c0/e32/s3 start locate) 실물을 확인합니다.
4. 같은 용량 이상, 같은 종류(SAS/SATA, SSD/HDD)의 정품으로 켠 채 바꿉니다. 뺀 뒤 30초쯤 기다렸다 꽂습니다.
5. 자동으로 복구가 시작되는지 봅니다. 안 되면 새 디스크에 옛 구성(Foreign)이 남은 것이므로 지웁니다.
6. 복구는 용량에 따라 몇 시간에서 하루 넘게 걸리고 그동안 느립니다.
하지 말 것: 두 개가 동시에 빨간불일 때 아무거나 뽑기, 순서 바꿔 꽂기, 복구 중 재시작. 이런 때는 전원을 끄지 말고 제조사 지원을 부릅니다.

## srv-bmc | iDRAC, iLO, CIMC 원격 관리 쓰는 법 | idrac ilo cimc bmc ipmi 원격 관리 ip 설정 기본 비밀번호 콘솔 전원 서버 원격 ipmitool xclarity |
BMC 는 서버가 꺼져 있어도 전원만 있으면 도는 작은 관리 컴퓨터입니다. 원격으로 전원을 켜고 화면을 보고 OS 를 설치합니다.
이름: Dell iDRAC, HPE iLO, Lenovo XClarity(XCC), Cisco CIMC, Supermicro IPMI
처음 설정
1. 전용 포트에 관리망 케이블을 꽂습니다. 공유 포트 방식이면 업무 포트로 나갑니다.
2. 부팅 때 설정 화면(Dell F2, HPE F9, Lenovo F1, Cisco F8)에서 IP 를 넣습니다.
3. 기본 비밀번호를 바꿉니다. 요즘 서버는 앞면 태그에 임의 비밀번호가 적혀 있습니다.
명령
racadm getniccfg :: Dell. OS 나 SSH 에서
racadm serveraction powercycle
ipmitool -I lanplus -H 10.99.0.21 -U admin -a chassis power status
ipmitool sel list :: 하드웨어 기록
접속이 안 될 때: 관리망 VLAN, 전용/공유 포트 설정, 브라우저 TLS 버전, BMC 만 재시작(racadm racreset)
보안: 인터넷에 절대 노출하지 않습니다. 관리망에 두고 펌웨어를 올립니다. IPMI over LAN 은 안 쓰면 끕니다.

## srv-boot | 서버가 부팅되지 않음 | 서버 부팅 안 됨 켜지지 않음 전원 안 들어옴 post 화면 안 나옴 no boot device 부팅 디스크 못 찾음 |
어디서 멈췄는지로 나눕니다.
1. 전원이 안 들어옴: 전원 케이블과 PDU, 양쪽 파워의 불빛, 다른 콘센트. BMC 에 접속되는지 봅니다.
2. 켜지는데 화면이 없음: 메모리나 보드. BMC 로그(SEL)에 부품 이름이 나옵니다. 최근 넣은 메모리나 카드를 빼고 켭니다.
3. No boot device: RAID 구성이 깨졌거나, 부팅 순서가 바뀌었거나, UEFI 와 Legacy 가 바뀐 것입니다. RAID 화면에서 볼륨이 Optimal 인지 먼저 봅니다. Foreign 이라고 나오면 지우지 말고 Import 를 검토합니다.
4. OS 로고에서 멈춤: 윈도우는 복구 환경 → 시작 옵션 → 안전 모드, 최근 업데이트 제거. 리눅스는 rescue 모드에서 /etc/fstab 과 디스크를 봅니다.
5. 재부팅을 되풀이: 온도, 전원, 메모리 오류. SEL 의 시각과 맞춰 봅니다.
전원을 완전히 뺄 때는 플러그를 뽑고 30초 기다렸다 다시 꽂습니다. RAID 카드 캐시가 남아 있으므로 급하지 않으면 배터리 상태를 먼저 봅니다.
작업 전에 BMC 화면을 캡처해 두면 제조사 지원이 빨라집니다.

## stor-iscsi | iSCSI 연결이 안 되거나 느림 | iscsi 연결 안 됨 느림 iqn 초기자 타깃 3260 iscsiadm chap 멀티패스 점보 프레임 스토리지 |
확인 순서
1. 서버에서 스토리지 IP 로 핑, 그리고 TCP 3260 이 열리는지
2. 점보 프레임: 서버, 스위치, 스토리지가 모두 같아야 합니다. ping -f -l 8972(윈도우), ping -M do -s 8972(리눅스)
3. 스토리지에 서버의 IQN 이 등록되고 LUN 이 연결됐는지
4. CHAP 을 쓰면 이름과 비밀번호
리눅스
cat /etc/iscsi/initiatorname.iscsi :: 내 IQN
iscsiadm -m discovery -t st -p 10.10.50.20
iscsiadm -m node --login
iscsiadm -m session -P 3 :: 연결과 디스크
multipath -ll :: 길이 두 개 다 active 인지
윈도우
Get-IscsiSession
Get-IscsiTarget
mpclaim -s -d :: 멀티패스
느릴 때
- 업무 트래픽과 같은 스위치 포트를 쓰는지. 전용 VLAN 과 포트로 나눕니다.
- 스위치 포트 드롭: show interfaces 의 output drops. 버퍼가 작은 액세스 스위치에서 흔합니다.
- 흐름 제어(flow control)를 스토리지 제조사 권장대로
- LACP 로 묶지 말고 멀티패스로 길을 두 개 만듭니다.

## bk-restore | 백업에서 되살릴 때 순서와 확인 | 백업 복구 순서 restore 복원 테스트 dr 훈련 rto rpo 뜻 전체 복구 파일 복구 rto rpo 뜻 |
용어
- RPO: 얼마만큼의 데이터를 잃어도 되는지. 백업 주기를 정함
- RTO: 얼마 안에 다시 켜야 하는지. 복구 방법을 정함
서버 전체를 되살리는 순서
1. 원인을 먼저 봅니다. 랜섬웨어라면 감염 전 시점을 고르고, 분리된 네트워크에서 켭니다.
2. 네트워크, DNS, AD 를 먼저 살립니다. 나머지 서버가 여기에 기댑니다.
3. DB → 응용 프로그램 → 웹 순서로 살립니다.
4. 원래 서버는 바로 지우지 않고 이름을 바꿔 남깁니다.
5. 되살린 뒤: IP, 시각, 도메인 신뢰 관계, 서비스 시작, 데이터 마지막 시각을 확인합니다.
AD 도메인 컨트롤러를 스냅샷으로 되돌리면 복제가 깨질 수 있습니다. 다른 DC 가 살아 있으면 새로 만들어 붙이는 것이 안전합니다.
분기에 한 번은 실제로 되살려 봅니다. 걸린 시간과 빠진 것을 적어 두면 그것이 복구 절차서가 됩니다. "백업 성공" 메일은 되살아난다는 보장이 아닙니다.
