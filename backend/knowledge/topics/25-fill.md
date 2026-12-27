## ts-noping | 핑이 안 갈 때 확인 순서 | ping 안됨 핑 안감 통신 안됨 응답 없음 request timed out 서버 핑 실패 확인 순서 |
1. 내 PC 부터: ipconfig 로 IP 가 맞는지 봅니다. 169.254 로 시작하면 DHCP 를 못 받은 것입니다.
2. 게이트웨이로 핑을 보냅니다. 안 되면 케이블, 포트 VLAN, 게이트웨이 장비 문제입니다.
3. 게이트웨이는 되는데 상대가 안 되면 어디까지 가는지 봅니다.
tracert -d 10.10.30.5
4. 같은 대역의 상대면 ARP 를 봅니다. arp -a 에 MAC 이 없으면 상대가 꺼졌거나 VLAN 이 다릅니다. MAC 은 있는데 핑이 안 되면 상대의 방화벽입니다.
5. 다른 대역이면 가는 길과 오는 길을 모두 봅니다. 상대 서버의 게이트웨이가 틀리면 답이 돌아오지 않습니다.
6. 핑만 막은 경우가 많습니다. 윈도우는 기본으로 핑을 막습니다. 포트로 다시 시험합니다.
Test-NetConnection 10.10.30.5 -Port 445
결과로 나누기
- 대상 호스트에 연결할 수 없습니다: 내 쪽이나 라우터가 길을 모름
- 요청 시간이 만료되었습니다: 갔지만 답이 없음. 방화벽이나 돌아오는 길
- 일반 오류(General failure): 내 PC 의 네트워크 설정
- 됐다 안 됐다 함: IP 충돌, 루프, 손실

## d-choose | 스위치, 라우터, 방화벽 고르는 기준 | 스위치 추천 라우터 추천 방화벽 추천 장비 선정 고르는 법 모델 비교 스펙 용량 산정 뭐 사야 |
어떤 모델이 좋다고 말하기 전에 아래 숫자부터 정합니다.
스위치
- 포트 수와 속도: 지금 쓰는 수 + 여유 30%. 업링크는 10G 이상
- PoE: 전화기 7W, AP 15~30W, 카메라 5~15W 를 더해 전원 용량과 비교
- L2 만 쓸지 라우팅까지 할지, 스택이 필요한지
- 관리 방식: CLI, 컨트롤러, 클라우드
라우터
- 회선 속도에 VPN 과 QoS 를 켠 상태의 처리량. 표의 최대값이 아니라 IPsec 처리량을 봄
- 회선 종류, BGP 전체 경로를 받을지(메모리)
방화벽
- IPS 와 앱 제어, HTTPS 복호화를 켠 상태의 처리량. 켜면 표의 최대값보다 크게 떨어짐
- 동시 세션 수와 초당 새 세션 수, 사용자 수, VPN 사용자 수
- 이중화와 로그 저장 방법
공통
- 지원 종료일, 라이선스 구독 비용(3~5년), 유지보수와 예비품, 지금 장비와의 호환, 다룰 수 있는 사람
- 3년 뒤 늘어날 양까지 잡되 지나치게 크게 잡지 않음
후보 두세 개를 같은 표로 비교하고, 가능하면 시험 장비를 빌려 실제 설정으로 돌려 봅니다. 값과 단종 여부는 제조사나 공급사에 확인합니다.

## c-stack | 설정 예시: Catalyst 9300 스택 구성 | 9300 스택 구성 방법 스택 연결 stackwise 케이블 우선순위 스위치 두 대 묶기 9200 순서 |
준비: 모델 계열, OS 버전, 라이선스 등급이 같아야 합니다. 스택 케이블은 고리 모양(링)으로 연결합니다. 1번의 포트 1 → 2번의 포트 2, 2번의 포트 1 → 1번의 포트 2
1. 장비마다 따로 켜서 버전과 등급을 맞춥니다.
show version
show license summary
2. 장비마다 번호와 우선순위를 정합니다.
switch 1 priority 15 :: Active 로 쓸 1번 장비에서
switch 1 renumber 2 :: 2번 장비에서. 이어서 switch 2 priority 14 는 스택이 된 뒤에
write memory
3. 전원을 모두 끄고 스택 케이블을 꽂습니다.
4. Active 로 쓸 장비부터 켜고 1분쯤 뒤에 나머지를 켭니다.
5. 확인
show switch :: 모두 Ready, 1번이 Active
show switch stack-ports summary :: 케이블이 모두 OK
show switch detail
show redundancy | include state :: STANDBY HOT
6. 저장하고, 업링크는 서로 다른 멤버에서 하나씩 뽑아 포트채널로 묶습니다.
9300 은 전원 스택(StackPower) 케이블도 따로 있습니다. 켜진 장비를 스택에 끼우면 어느 한쪽이 재시작할 수 있으므로 꼭 끄고 연결합니다. 9200 은 스택 모듈이 필요합니다.

## win-fw | 윈도우 방화벽에서 포트 열기 | 윈도우 방화벽 포트 열기 인바운드 규칙 추가 허용 netsh advfirewall new-netfirewallrule 핑 허용 해제 |
화면: Win + R → wf.msc → 인바운드 규칙 → 새 규칙 → 포트 → TCP 와 번호 → 연결 허용 → 적용할 프로필 → 이름
명령 (관리자 PowerShell)
New-NetFirewallRule -DisplayName "WEB 8080" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow
New-NetFirewallRule -DisplayName "RDP from MGMT" -Direction Inbound -Protocol TCP -LocalPort 3389 -RemoteAddress 10.0.0.0/24 -Action Allow
New-NetFirewallRule -DisplayName "Ping" -Direction Inbound -Protocol ICMPv4 -IcmpType 8 -Action Allow
확인과 삭제
Get-NetFirewallRule -DisplayName "WEB 8080"
Get-NetConnectionProfile :: 지금 네트워크가 공용, 개인, 도메인 중 무엇인지
Get-NetTCPConnection -LocalPort 8080 -State Listen :: 프로그램이 포트를 열었는지
Remove-NetFirewallRule -DisplayName "WEB 8080"
안 될 때
- 규칙은 도메인 프로필에만 넣었는데 네트워크가 공용으로 잡힌 경우가 가장 흔합니다.
- 차단 규칙은 허용 규칙보다 먼저 적용됩니다.
- 백신이나 보안 제품의 방화벽이 따로 있는지 봅니다.
- 프로그램이 127.0.0.1 에만 열려 있으면 방화벽과 상관없이 밖에서 안 됩니다.
방화벽 전체를 끄는 것은 원인을 나눌 때 잠깐만 하고 바로 켭니다.

## b-dockernet | 도커 네트워크 종류와 구조 | 도커 네트워크 설명 bridge host none macvlan overlay 종류 차이 컨테이너 통신 원리 포트 매핑 docker network |
- bridge(기본): 서버 안에 가상 스위치(docker0, 172.17.0.0/16)를 만들고 컨테이너를 붙입니다. 밖으로 나갈 때 서버 IP 로 NAT 됩니다. 밖에서 들어오려면 -p 8080:80 처럼 포트를 연결합니다.
- 직접 만든 bridge: 컨테이너끼리 이름으로 찾을 수 있습니다. compose 는 이것을 자동으로 만듭니다.
- host: 컨테이너가 서버의 네트워크를 그대로 씁니다. NAT 가 없어 빠르지만 포트가 겹칠 수 있습니다.
- macvlan: 컨테이너가 사내망의 IP 를 직접 갖습니다. 스위치에는 한 포트에 MAC 이 여러 개로 보입니다. 서버 자신과는 통신이 안 됩니다.
- overlay: 여러 서버의 컨테이너를 잇습니다(Swarm).
- none: 네트워크 없음
명령
docker network ls
docker network create --subnet 10.200.1.0/24 appnet
docker run -d --name web --network appnet -p 8080:80 nginx
docker network inspect appnet :: 붙은 컨테이너와 IP
docker port web
사내 대역과 겹치지 않게 하려면 /etc/docker/daemon.json 의 default-address-pools 로 쓸 대역을 정하고 도커를 재시작합니다.

## c-mpath | 설정 예시: 스토리지 멀티패스(리눅스, 윈도우, ESXi) | 멀티패스 설정 multipath mpio round robin 스토리지 경로 이중화 device-mapper esxi psp 예시 |
리눅스 (RHEL, Rocky):
dnf install device-mapper-multipath
mpathconf --enable --with_multipathd y
multipath -ll :: 디스크마다 경로가 둘 이상, active ready running
systemctl enable --now multipathd
이후에는 /dev/sdX 가 아니라 /dev/mapper/mpathX 를 씁니다. 스토리지 제조사가 권하는 multipath.conf 값을 넣습니다.
윈도우 서버
Install-WindowsFeature Multipath-IO
Enable-MSDSMAutomaticClaim -BusType iSCSI :: FC 는 mpiocpl 에서 장치 추가. 재시작 필요
mpclaim -s -d :: 디스크와 경로 수
Set-MSDSMGlobalDefaultLoadBalancePolicy -Policy RR
ESXi:
esxcli storage nmp device list :: 디스크마다 경로 정책
esxcli storage nmp device set --device naa.XXXX --psp VMW_PSP_RR
확인: 경로 하나를 끊고(케이블이나 스위치 포트 shutdown) 디스크가 계속 읽히는지 봅니다. 끊었을 때 몇 초 멈추는지도 적어 둡니다. 경로 두 개가 같은 스위치나 같은 HBA 를 지나면 이중화가 아닙니다.

## b-cat | 랜 케이블 등급(Cat5e, 6, 6a)과 길이 제한 | 케이블 카테고리 차이 cat5e cat6 cat6a cat7 cat8 utp stp ftp 길이 제한 100m 10g 랜선 등급 |
- Cat5e: 1G 를 100m 까지. 2.5G 도 대개 됨
- Cat6: 1G 100m, 10G 는 55m 안쪽(여러 가닥이 붙어 있으면 더 짧음)
- Cat6a: 10G 를 100m 까지. 새로 깔면 이것을 권함
- Cat7: 규격은 있지만 커넥터가 달라 사무실에서는 잘 쓰지 않음
- Cat8: 25G, 40G 를 30m 까지. 랙 안에서 씀
길이: 100m 는 벽 속 배선 90m 와 양쪽 패치 코드를 합친 값입니다. 넘으면 중간에 스위치를 두거나 광으로 바꿉니다.
차폐: UTP 는 차폐 없음. FTP, STP 는 차폐가 있어 전기 간섭이 심한 곳(공장, 엘리베이터 옆)에 쓰되 접지를 해야 효과가 있습니다.
가는 선: PoE 를 많이 쓰면 열이 나므로 24AWG 이상 굵은 구리선을 쓰고, 알루미늄에 구리를 입힌 선(CCA)은 쓰지 않습니다. 전압이 떨어져 AP 나 카메라가 꺼집니다.
전원선과 나란히 묶지 않습니다. 굽히는 반지름은 케이블 지름의 4배 이상으로 합니다.

## d-fwha | 방화벽 이중화 구성할 때 정할 것 | 방화벽 이중화 구성 방법 ha 설계 active standby 스위치 연결 heartbeat 세션 동기화 fortigate palo alto asa 공통 |
1. 두 대의 모델, OS 버전, 라이선스를 같게 준비합니다.
2. 방식: 대부분 Active-Standby 로 합니다. Active-Active 는 비대칭 경로와 장애 분석이 어려워집니다.
3. 전용 연결: 상태 확인용과 세션 복사용을 두 줄로, 두 장비를 직접 잇습니다.
4. 위아래 연결: 각 방화벽을 위 스위치 두 대, 아래 스위치 두 대에 나눠 꽂습니다. 한 방화벽이 한 스위치에만 붙으면 스위치 고장이 방화벽 전환까지 일으킵니다.
5. 감시할 포트: 업무에 쓰는 포트만 넣습니다. 안 쓰는 포트를 넣으면 괜히 넘어갑니다.
6. 관리 IP 는 장비마다 따로 둡니다.
7. 되돌아오기(preempt): 끄는 편이 안전합니다. 원래 장비가 불안하면 계속 왔다 갔다 합니다.
시험 (작업 시간에)
- 수동 전환, 전원 끄기, 업무 케이블 뽑기, HA 케이블 하나 뽑기
- 전환할 때 핑이 몇 번 빠지는지, 파일 전송과 VPN 이 이어지는지
- 스위치가 새 장비의 MAC 을 바로 배우는지
제품별 명령은 "asa failover 명령어", "포티게이트 ha 설정", "팔로알토 이중화"로 물어보세요.

## d-srvha | 서버 이중화 방법 고르기 | 서버 이중화 방법 클러스터 로드밸런서 vip 복제 db 이중화 웹서버 이중화 고가용성 ha 방식 비교 |
- 웹, 응용 서버: 두 대를 똑같이 두고 앞에 로드밸런서를 둡니다. 로그인 정보는 서버에 두지 말고 DB 나 Redis 에 둡니다.
- 로드밸런서가 없으면: VIP 를 두 대가 나눠 갖습니다(리눅스 Keepalived, 윈도우 NLB).
- DB: 제품의 복제 기능을 씁니다(SQL Server Always On, Oracle Data Guard, MySQL/PostgreSQL 복제). 자동으로 넘길지 사람이 넘길지 정합니다. 양쪽이 동시에 쓰면 데이터가 깨지므로 증인(witness)을 둡니다.
- 파일 서버: 윈도우 장애 조치 클러스터(공유 스토리지)나 DFS 복제
- 가상 서버: vSphere HA 로 호스트가 죽으면 다른 호스트에서 다시 켭니다. 켜지는 몇 분은 끊깁니다.
- AD, DNS, DHCP: 기본으로 두 대를 두고 서로 복제합니다.
함께 이중화할 것: 전원 A/B, 랜카드 두 개를 서로 다른 스위치에, 스토리지 경로, 물리 호스트(같은 호스트에 두 대를 두지 않음)
이중화는 백업이 아닙니다. 지운 데이터와 랜섬웨어는 그대로 복제됩니다. 백업을 따로 둡니다.

## m-diagram | 네트워크 구성도 그리는 법 | 네트워크 구성도 그리는 방법 토폴로지 다이어그램 물리 논리 구성도 visio draw.io 작성 |
두 장으로 나눠 그립니다. 한 장에 다 넣으면 아무도 안 봅니다.
1. 물리 구성도: 장비 이름, 모델, 위치(랙), 어느 포트끼리 이어졌는지, 케이블 종류와 속도, 회선 번호
2. 논리 구성도: VLAN, 대역, 게이트웨이, 라우팅 프로토콜과 영역, 방화벽 존, VPN, NAT
그리는 순서
- 바깥(회선)을 위에, 방화벽, 코어, 액세스, 단말 순으로 아래로
- 이중화 짝은 나란히, 같은 종류는 같은 높이에
- 선 색으로 구분: 회선, 업링크, 관리망
- 범례, 작성일, 작성자, 버전
정보 모으기
show cdp neighbors detail
show lldp neighbors detail
show ip interface brief
show interfaces trunk
도구: draw.io(무료), Visio, 자동 수집 도구
고치는 시점을 정해 둡니다. 작업을 끝내는 조건에 구성도 수정을 넣으면 낡지 않습니다. FabricOps 는 자동 탐색으로 이웃을 읽어 관제 지도를 만들고, 실제 연결과 다른 곳을 찾아 줍니다.

## m-osver | 네트워크 장비 OS 버전 고르는 법 | os 버전 추천 어떤 버전 권장 버전 안정 버전 golden release 별표 릴리스 노트 펌웨어 선택 업그레이드해야 하나 |
최신이 아니라 권장 버전을 고릅니다.
1. 제조사의 권장 표시를 봅니다. Cisco 는 소프트웨어 받는 화면의 별표(Suggested), Fortinet 은 모델별 권장 버전 문서, Palo Alto 는 preferred 표시
2. 오래 지원하는 줄기(extended, LTS)를 고릅니다. 짧게 지원하는 버전은 새 기능이 꼭 필요할 때만
3. 릴리스 노트에서 확인: 내 모델 지원, 쓰는 기능의 알려진 버그, 필요한 중간 버전, 메모리와 저장 공간
4. 취약점 공지에서 그 버전이 고쳐졌는지
5. 함께 맞춰야 할 것: 스택과 vPC 짝, FMC 와 FTD, WLC 와 AP, 스토리지와 HBA 호환표
6. 나온 지 두세 달 지난 유지보수 버전이 무난합니다.
올려야 할 때: 원격에서 뚫리는 취약점, 지금 겪는 버그의 수정, 지원 종료
안 올려도 될 때: 문제가 없고 지원 기간이 남았고 취약한 기능을 쓰지 않음
올리기 전에 시험 장비나 덜 중요한 지점 한 곳에서 일주일쯤 돌려 봅니다. 버전 번호는 자주 바뀌므로 작업 직전에 다시 확인합니다.

## cert-renew | 인증서 갱신 순서 | ssl 인증서 갱신 교체 방법 만료 연장 csr 재발급 웹서버 iis nginx 방화벽 적용 순서 |
1. 어디에 쓰는지 모두 찾습니다. 웹 서버, 로드밸런서, 방화벽 VPN, 메일, WAF 에 같은 인증서가 있을 수 있습니다.
2. 새 개인 키와 신청서(CSR)를 만듭니다. 이름 목록(SAN)이 지금과 같은지 비교합니다.
openssl req -new -newkey rsa:2048 -nodes -keyout new.key -out new.csr -subj "/CN=www.example.com" -addext "subjectAltName=DNS:www.example.com,DNS:example.com"
3. 발급 기관에 신청하고 도메인 소유 확인(DNS 레코드, 파일, 메일)을 합니다.
4. 받은 파일을 확인합니다. 키와 짝이 맞는지, 중간 인증서가 있는지
5. 지금 인증서와 키를 백업하고 바꿉니다.
- Nginx: 서버 인증서 + 중간 인증서를 이어 붙인 파일로 바꾸고 nginx -t 다음 reload
- IIS: PFX 로 가져와 사이트의 바인딩에서 새 인증서를 고름
- 방화벽과 로드밸런서: 새 이름으로 올린 뒤 프로필만 바꿈. 되돌리기 쉬움
6. 밖에서 확인합니다.
openssl s_client -connect www.example.com:443 -servername www.example.com </dev/null | openssl x509 -noout -dates
7. 옛 인증서를 지우는 것은 며칠 뒤에 합니다.
만료 30일 전에 알리도록 감시에 넣습니다. 유효기간이 계속 짧아지므로 자동 갱신(ACME)을 검토합니다. 사내용 인증서는 "사내 인증 기관"으로 물어보세요.

## dns-setup | 도메인 등록과 DNS 설정 순서 | 도메인 등록 구입 dns 설정 네임서버 a 레코드 추가 내부 외부 dns 분리 split 사이트 연결 |
밖에서 쓰는 도메인
1. 등록 대행 업체에서 도메인을 삽니다. 회사 명의와 공용 메일로 등록하고 자동 연장을 켭니다.
2. 네임서버를 정합니다. 등록 업체의 DNS, 클라우드 DNS, 직접 운영 중 하나
3. 레코드를 넣습니다.
- A: www → 203.0.113.5 / AAAA: IPv6 주소
- CNAME: 다른 이름으로 연결. 도메인 맨 위(example.com)에는 쓸 수 없음
- MX, SPF(TXT), DKIM(TXT), DMARC(TXT): 메일
4. 확인
nslookup www.example.com 8.8.8.8
사내 DNS (윈도우)
Add-DnsServerResourceRecordA -ZoneName corp.local -Name web1 -IPv4Address 10.10.30.5 -CreatePtr
같은 이름을 안과 밖에서 다른 주소로 답하게 하려면(스플릿 DNS) 사내 DNS 에 같은 이름의 영역을 만들어 사설 IP 를 넣습니다. 이때 밖에만 있는 레코드도 함께 넣지 않으면 사내에서 그 이름이 안 열립니다.
주소를 바꾸기 하루 전에 TTL 을 300초로 줄여 두면 바꾼 뒤 빨리 퍼집니다.
도메인이 만료되면 홈페이지와 메일이 한꺼번에 끊깁니다. 만료일을 일정에 넣습니다.

## srv-share | 파일 서버, 공유 폴더 만들기 | 파일 서버 구축 공유 폴더 만들기 windows smb 삼바 samba nas 권한 설정 ntfs 공유 권한 방법 |
윈도우 서버
New-Item -ItemType Directory D:\Share\Sales
New-SmbShare -Name Sales -Path D:\Share\Sales -FullAccess "CORP\Domain Admins" -ChangeAccess "CORP\GG-Sales"
icacls D:\Share\Sales /grant "CORP\GG-Sales:(OI)(CI)M"
Get-SmbShare
Get-SmbOpenFile :: 누가 열고 있는지
권한은 공유 권한과 폴더(NTFS) 권한 중 더 좁은 쪽이 적용됩니다. 사람이 아니라 그룹에 줍니다.
리눅스 (Samba) /etc/samba/smb.conf
[sales]
path = /srv/sales
valid users = @sales
writable = yes
적용
testparm
smbpasswd -a kim
systemctl enable --now smb
firewall-cmd --permanent --add-service=samba && firewall-cmd --reload
RHEL 계열은 SELinux 때문에 막히면 semanage fcontext 와 restorecon 으로 samba_share_t 를 붙입니다.
운영
- 이전 버전 복원(볼륨 섀도 복사)을 켜고 백업을 따로 둡니다.
- SMB1 은 끕니다.
- 방화벽은 445 만 필요하고, 인터넷에는 절대 열지 않습니다.

## win-join | 윈도우 도메인 가입 방법과 실패 원인 | 윈도우 도메인 가입 방법 join 컴퓨터 ad 연결 실패 add-computer 도메인 컨트롤러에 연결할 수 없음 |
가입 전에 확인
1. PC 의 DNS 가 도메인 컨트롤러를 가리키는지. 공유기나 8.8.8.8 이면 안 됩니다. 가장 흔한 실패 원인입니다.
nslookup -type=srv _ldap._tcp.dc._msdcs.corp.local
2. 시각 차이가 5분 안인지
3. Pro 이상 에디션인지. Home 은 가입할 수 없습니다.
4. 방화벽 포트: 53, 88, 135, 389, 445, 464, 49152~65535
가입
Rename-Computer -NewName PC-3F-021 -Restart
Add-Computer -DomainName corp.local -Credential CORP\joinuser -Restart
화면에서는 설정 → 계정 → 회사 또는 학교 액세스 → 연결 → 이 디바이스를 로컬 Active Directory 도메인에 가입
확인
Test-ComputerSecureChannel
gpresult /r
실패할 때
- 도메인을 찾을 수 없음: DNS
- 권한 없음: 일반 사용자는 10대까지만 가입시킬 수 있음. 가입 전용 계정을 만들고 권한을 위임
- 이미 있는 계정: 같은 이름의 컴퓨터 계정이 남아 있음. 확인하고 지우거나 이름을 바꿈
- 나중에 신뢰 관계 오류: Test-ComputerSecureChannel -Repair -Credential CORP\admin

## win-adsetup | AD 도메인 컨트롤러 새로 만들기 | ad 구축 방법 도메인 컨트롤러 설치 active directory 설정 추가 dc 승격 install-addsforest 순서 |
준비: 고정 IP, 서버 이름, 시각, 최신 패치. 도메인 이름은 회사가 가진 도메인의 하위 이름(예: ad.example.com)을 권합니다. .local 은 인증서와 이름 찾기에서 불편합니다.
첫 번째 서버
Install-WindowsFeature AD-Domain-Services -IncludeManagementTools
Install-ADDSForest -DomainName ad.example.com -InstallDns
복구 모드 비밀번호(DSRM)를 정하고 따로 보관합니다. 끝나면 자동으로 재시작합니다.
두 번째 서버 (꼭 둡니다)
Set-DnsClientServerAddress -InterfaceAlias Ethernet0 -ServerAddresses 10.0.0.53
Install-WindowsFeature AD-Domain-Services -IncludeManagementTools
Install-ADDSDomainController -DomainName ad.example.com -InstallDns -Credential (Get-Credential)
확인
dcdiag
repadmin /replsummary
netdom query fsmo
이어서 할 일
- DC 의 DNS 는 서로를 첫째로, 자기 자신(127.0.0.1)을 둘째로
- 시각: PDC 역할 서버만 사내 NTP 를 보게 함
- DNS 전달자, 역방향 영역, OU 와 그룹, 비밀번호 정책, 백업(시스템 상태)
- 관리자 계정을 평소 계정과 나누고 DC 에서 웹을 쓰지 않음
스냅샷으로 되돌리지 않습니다. 망가지면 새로 만들어 붙이는 쪽이 안전합니다.

## vs-install | ESXi 와 vCenter 설치 순서 | esxi 설치 방법 vcenter 설치 순서 vmware 구축 처음 설치 usb iso 관리 ip 데이터스토어 호스트 추가 |
ESXi
1. 호환표(Broadcom Compatibility Guide)에서 서버, 랜카드, RAID 카드, 버전을 확인합니다. 서버 제조사용 설치 이미지가 있으면 그것을 씁니다.
2. BIOS 에서 가상화(VT-x, VT-d)를 켜고 UEFI 로 둡니다. 부팅 디스크는 USB 나 SD 카드가 아닌 SSD(RAID 1)로 합니다.
3. ISO 로 부팅(iDRAC, iLO 의 가상 미디어) → 디스크 선택 → root 비밀번호
4. 재시작한 뒤 F2 → Configure Management Network 에서 관리 IP, VLAN, DNS, 호스트 이름
5. 웹(https://호스트)으로 들어가 NTP, 데이터스토어, 라이선스
vCenter (VCSA)
1. DNS 에 vCenter 이름의 정방향과 역방향을 먼저 등록합니다. 빠지면 설치가 중간에 실패합니다.
2. 다른 PC 에서 설치 ISO 의 vcsa-ui-installer 를 실행합니다.
3. 1단계: 올릴 ESXi, 크기, 데이터스토어, 이름과 IP
4. 2단계: NTP, SSO 도메인(vsphere.local)과 관리자 비밀번호
5. 데이터센터 → 클러스터 → 호스트 추가 → 분산 스위치, vMotion, HA, DRS
마무리: 파일 기반 백업 예약, 비밀번호 보관, 호스트 설정 백업, 알람 메일

## ts-vpnslow | VPN 속도가 느림 | vpn 느림 속도 저하 재택 vpn 접속하면 느려 ipsec 처리량 mtu 스플릿 터널 원인 |
1. VPN 을 끄고 같은 자리에서 속도를 잽니다. 그것도 느리면 집 회선이나 무선입니다.
2. 한 사람인지 모두인지 봅니다. 모두면 방화벽 CPU, VPN 라이선스, 회사 회선의 올리는 속도를 봅니다. 재택 인원이 받는 양은 회사 회선의 올리는 속도에서 나갑니다.
3. 모든 트래픽이 회사를 거치는지(풀 터널) 봅니다. 영상과 업데이트까지 회사를 왕복합니다. 업무 대역만 터널로 보내면 크게 나아집니다.
4. MTU: 큰 파일만 느리면 MSS 를 낮춥니다.
ip tcp adjust-mss 1360
crypto ipsec df-bit clear
5. 방식: SSL VPN 이 TCP 로만 붙으면 느립니다. UDP(DTLS, IPsec)를 쓰는지 확인합니다. 방화벽이나 공유기가 UDP 443 이나 4500 을 막으면 TCP 로 돌아갑니다.
show vpn-sessiondb detail anyconnect :: DTLS 터널이 있는지
6. 거리와 지연: 공유 폴더(SMB)는 지연에 약합니다. 파일을 열지 말고 내려받아 쓰거나 원격 데스크톱으로 일합니다.
7. 암호 방식: AES-GCM 이 AES-CBC + SHA 보다 빠릅니다. 3DES 는 느리고 약합니다.
지점 간 VPN 은 양쪽 장비의 IPsec 처리량 표를 봅니다. 작은 장비는 회선이 1G 여도 VPN 은 수백 Mbps 가 한계입니다.

## vpn-user | VPN 사용자 추가와 삭제 | vpn 계정 추가 사용자 등록 삭제 비밀번호 변경 asa fortigate 팔로알토 ad 그룹 재택 신규 입사 퇴사 |
권장: 장비에 계정을 만들지 말고 AD 그룹(예: GG-VPN)으로 묶습니다. 입사하면 그룹에 넣고 퇴사하면 AD 계정만 막으면 끝납니다.
Add-ADGroupMember GG-VPN -Members kim
Remove-ADGroupMember GG-VPN -Members kim
장비에 직접 만들 때
ASA:
username kim password <비밀번호>
username kim attributes
 service-type remote-access
FortiGate:
config user local
edit "kim"
set type password
set passwd <비밀번호>
next
end
config user group
edit "VPN-USERS"
append member "kim"
next
end
Palo Alto 는 Device → Local User Database 에 넣고 인증 프로필의 허용 목록에 그룹을 넣습니다.
퇴사나 분실
1. 계정을 막습니다.
2. 붙어 있는 연결을 끊습니다. 계정을 막아도 이미 붙은 연결은 남습니다.
vpn-sessiondb logoff name kim
3. 인증서와 OTP 를 회수합니다.
협력사 계정은 만료일을 정하고 접속할 수 있는 서버를 제한합니다. 분기마다 안 쓰는 계정을 정리합니다.

## b-order | 라우터가 패킷을 처리하는 순서(ACL, NAT, 라우팅, VPN) | nat 순서 acl 먼저 nat 먼저 order of operation 라우팅 nat vpn 처리 순서 inside outside 어느 게 먼저 |
Cisco IOS 라우터
안 → 밖 (inside → outside)
1. 들어오는 인터페이스의 ACL
2. 정책 라우팅(PBR)
3. 라우팅
4. NAT (사설 → 공인)
5. 암호화(crypto map) 확인
6. 나가는 인터페이스의 ACL
밖 → 안 (outside → inside)
1. 암호 풀기
2. 들어오는 인터페이스의 ACL
3. NAT (공인 → 사설)
4. 정책 라우팅, 라우팅
5. 나가는 인터페이스의 ACL
그래서 생기는 일
- 바깥 인터페이스의 들어오는 ACL 에는 공인 IP(변환 전)를 적습니다.
- 안에서 밖으로 나갈 때는 라우팅이 먼저라, 목적지로 가는 경로가 없으면 NAT 까지 가지 않습니다.
- VPN 으로 갈 트래픽이 먼저 NAT 되면 crypto ACL 과 맞지 않아 터널로 들어가지 않습니다. NAT 대상에서 뺍니다.
ASA(8.3 이후)는 다릅니다. ACL 에 실제 IP(사설)를 적습니다. NAT 가 나가는 인터페이스를 정하기도 합니다. 헷갈리면 packet-tracer 로 단계를 봅니다.
packet-tracer input outside tcp 1.2.3.4 12345 203.0.113.5 443

## c-l3port | 설정 예시: 포트에 IP 넣고 라우터끼리 연결 | 포트에 ip 넣는 법 인터페이스 ip 주소 설정 라우터 간 연결 라우터 두 대 연결 routed port no switchport 기본 |
라우터 A
interface GigabitEthernet0/0/1
 description TO-ROUTER-B
 ip address 10.1.1.1 255.255.255.252
 no shutdown
라우터 B
interface GigabitEthernet0/0/1
 description TO-ROUTER-A
 ip address 10.1.1.2 255.255.255.252
 no shutdown
L3 스위치의 포트는 L2 가 기본이라 먼저 바꿉니다.
interface TenGigabitEthernet1/1/1
 no switchport
 ip address 10.1.1.1 255.255.255.252
 no shutdown
ip routing
서로의 안쪽 대역을 알려 주기 (정적 경로)
ip route 10.20.0.0 255.255.0.0 10.1.1.2
장비가 셋이 넘으면 OSPF 를 씁니다. 확인
show ip interface brief :: up/up
ping 10.1.1.2
show ip route
양쪽 모두 상대 대역의 경로가 있어야 합니다. 한쪽에만 넣으면 가기만 하고 돌아오지 못합니다. L2 스위치의 일반 포트에는 IP 를 넣을 수 없고 interface Vlan 에 넣습니다.

## c-vrf | 설정 예시: VRF-lite 로 업무망과 CCTV 망 나누기 | vrf 설정 예시 vrf-lite 망분리 스위치 두 대 서브인터페이스 트렁크 업무망 cctv 분리 |
스위치 두 대가 트렁크로 이어져 있고 두 망을 따로 라우팅합니다.
vrf definition CCTV
 address-family ipv4
interface Vlan10
 description OFFICE
 ip address 10.10.10.1 255.255.255.0
interface Vlan50
 description CCTV
 vrf forwarding CCTV
 ip address 10.50.10.1 255.255.255.0
interface Vlan910
 description LINK-OFFICE
 ip address 10.1.10.1 255.255.255.252
interface Vlan950
 description LINK-CCTV
 vrf forwarding CCTV
 ip address 10.1.50.1 255.255.255.252
router ospf 1
 network 10.10.0.0 0.0.255.255 area 0
 network 10.1.10.0 0.0.0.3 area 0
router ospf 50 vrf CCTV
 capability vrf-lite
 network 10.50.0.0 0.0.255.255 area 0
 network 10.1.50.0 0.0.0.3 area 0
확인
show ip route vrf CCTV
show ip ospf neighbor
ping vrf CCTV 10.1.50.2
장비 사이 연결은 VRF 마다 VLAN 을 하나씩 따로 씁니다. 두 망 사이에 통신이 필요하면 각 VRF 의 기본 경로를 방화벽으로 보내 거기서 허용합니다. vrf forwarding 을 넣으면 IP 가 지워지므로 바로 다시 넣습니다.

## q-reload | 재부팅과 재부팅 예약 명령어 (Cisco) | 스위치 재부팅 예약 reload in reload at 취소 명령어 재시작 시간 지정 스택 멤버 nexus 재부팅 |
reload :: 바로 재시작. 저장하지 않은 설정이 있으면 물어봄
reload in 10 :: 10분 뒤
reload at 03:00 28 Dec :: 정한 시각에. 장비 시각이 맞아야 함
show reload :: 예약 확인
reload cancel :: 취소
reload slot 2 :: 스택의 한 대만
원격 작업의 안전장치로 쓰는 법
1. 설정을 저장해 둔 상태에서 reload in 15
2. 위험한 설정을 넣음 (저장하지 않음)
3. 접속이 되면 reload cancel 다음 write memory
4. 접속이 끊기면 15분 뒤 저장된 옛 설정으로 스스로 돌아옴
Nexus:
reload :: 바로. 예약은 scheduler 기능으로
install reset :: 업그레이드할 때는 install all 이 재시작까지 함
다른 제조사
request system reboot at 0300 :: Juniper
boot system :: Aruba CX
execute reboot :: FortiGate
재부팅 전에 write memory, 부팅 이미지(show boot), 콘솔 접속 가능 여부를 확인합니다. PoE 로 켜진 전화기와 AP 도 함께 꺼집니다.
