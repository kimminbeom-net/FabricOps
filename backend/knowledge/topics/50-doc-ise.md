# 공식 문서에서 확인한 ISE 3.4. 문장은 모두 직접 쓴 것이고, 근거로 문서 이름과 쪽만 적음

## oi-size | ISE 배치 규모 고르기 | ise 분산 배치 노드 몇 대 pan mnt psn 규모 small medium large deployment 이중화 구성 | b_ise_admin_3_4:236
작으면 두 대에 모든 역할을 넣고, 커지면 로그인을 처리하는 PSN 을 따로 늘립니다.
| 규모 | 구성 |
| 시험, 아주 작음 | 1대에 모두 |
| 작음 | 2대. 관리(PAN), 기록(MnT), 처리(PSN)를 함께, 서로 예비 |
| 중간 | 2대는 관리와 기록, PSN 따로 |
| 큼 | PAN 2, MnT 2, PSN 여러 대, pxGrid 따로 |
알아 둘 것
- 관리 노드가 죽어도 로그인은 됩니다. PSN 이 하기 때문입니다. 정책 수정과 손님 계정 만들기만 멈춥니다.
- 예비 관리 노드로 저절로 넘어가게 하는 설정은 처음에 꺼져 있습니다. 켜면 기본 간격으로 알아채는 데 10분, 올라오는 데까지 모두 20분쯤 걸립니다.
- 장비(스위치, WLC)에는 PSN 두 대를 모두 적습니다.

## oi-nodegroup | ISE 노드 그룹 | ise node group psn 그룹 세션 넘겨받기 url redirect 중단 장애 | b_ise_admin_3_4:261
같은 곳에 있는 PSN 을 묶어, 한 대가 죽으면 그 노드에서 로그인하던 중간 세션을 다른 노드가 정리하게 합니다.
- 같은 스위치 대역(L2)에 있는 것이 좋습니다. 꼭은 아닙니다.
- 멀리 떨어진 지사의 PSN 은 묶지 않습니다.
- 손님 로그인이나 상태 검사 도중에 PSN 이 죽었을 때 효과가 있습니다.

## oi-license | ISE 라이선스 단계 | ise 라이선스 essentials advantage premier device admin 종류 차이 smart licensing 폐쇄망 | b_ise_admin_3_4:195-202
| 단계 | 되는 것 |
| Essentials | 802.1X, MAB, 손님 접속 |
| Advantage | 위에 더해 프로파일링, BYOD, TrustSec, pxGrid, 격리(ANC) |
| Premier | 위에 더해 상태 검사(Posture), MDM 연동, 위협 연동 |
| Device Admin | TACACS+. 단계와 별도로 PSN 노드 수만큼 |
- 동시에 접속한 단말 수로 셉니다. 접속이 끝나면 돌려받습니다.
- 인터넷이 안 되면 사내에 라이선스 서버(SSM On-Prem)를 두고 443 으로 잇습니다. 중간에서 HTTPS 를 풀면 안 됩니다.
- 3.4 는 옛 방식(Transport Gateway)을 지원하지 않습니다. 올리기 전에 바꿉니다.

## oi-policyset | ISE 정책 세트 만들기 | ise policy set 정책 세트 조건 순서 allowed protocols 유선 무선 나누기 인증 권한 | b_ise_admin_3_4:1090
로그인 요청을 큰 갈래(유선, 무선, VPN)로 나누고, 갈래 안에서 "누구인가"와 "무엇을 줄까"를 차례로 봅니다.
순서
1) Policy 메뉴의 Policy Sets 에서 갈래를 만듭니다. 조건은 Wired_802.1X, Wireless_802.1X 처럼 준비된 것을 씁니다.
2) 인증 정책: 어느 명단(AD, 장비 안)에서 찾을지.
3) 권한 정책: AD 그룹, 단말 종류, 상태에 따라 VLAN 이나 접근 목록을 줍니다.
4) 맨 아래 Default 는 거절로 두거나 제한된 권한만 줍니다.
요령
- 위에서부터 먼저 맞는 것 하나만 적용합니다. 자주 맞는 것을 위로 올립니다.
- 갈래마다 허용할 방식(Allowed Protocols)을 필요한 것만 켭니다.
- Hits 숫자로 규칙이 쓰이는지 봅니다. 0 이면 위 규칙에 먼저 걸린 것입니다.

## oi-seq | ISE 신원 저장소 순서 | ise identity source sequence 명단 찾는 순서 ad 먼저 내부 사용자 all user id stores | b_ise_admin_3_4:873
사용자를 여러 명단에서 차례로 찾게 하는 목록입니다. 예: AD 에서 찾고 없으면 ISE 안의 계정에서.
- 앞의 명단에 접속이 안 될 때 멈출지, 다음으로 넘어갈지 고를 수 있습니다. AD 장애 때 로컬 계정으로 이어 가려면 넘어가게 합니다.
- 사용자를 찾았는데 비밀번호가 틀리면 다음 명단으로 넘어가지 않습니다.
- 인증서로 로그인하면 인증서 프로필(Certificate Authentication Profile)을 함께 넣습니다.

## oi-ad | ISE AD 연결 조건 | ise active directory join 조건 시각 dns 권한 도메인 가입 200 dc 사이트 | b_ise_admin_3_4:721-728
ISE 를 AD 도메인에 가입시켜 직원 계정과 그룹을 씁니다. Administration 의 External Identity Sources 에서 합니다.
가입 전 확인
- ISE 의 DNS 는 AD 의 DNS 를 봐야 합니다. 정방향과 역방향이 모두 풀려야 합니다.
- 시각 차이가 5분 안쪽이어야 합니다.
- ISE 와 AD 사이에 방화벽이 있으면 53, 88, 123, 389, 445, 464, 636, 3268 을 엽니다.
- 가입에 쓰는 계정은 컴퓨터를 추가할 권한이 있으면 됩니다. 가입 뒤에는 쓰지 않습니다.
가입 뒤
- 쓸 그룹만 골라 가져옵니다. 전부 가져오면 느려집니다.
- AD Sites and Services 에 ISE 대역을 넣어 가까운 도메인 컨트롤러를 쓰게 합니다.

## oi-cert | ISE 인증서가 쓰이는 곳 | ise 인증서 종류 eap admin portal pxgrid saml 용도 system certificate 갱신 재시작 | b_ise_admin_3_4:336
한 노드에 용도별로 인증서를 고릅니다. 용도를 헷갈리면 엉뚱한 곳에서 경고가 뜹니다.
| 용도 | 누가 봄 |
| Admin | 관리 화면, 노드끼리 통신 |
| EAP Authentication | 802.1X 를 하는 PC 와 휴대폰 |
| Portal | 손님, 직원 웹 화면 |
| pxGrid | 연동 장비 |
| RADIUS DTLS | 암호화한 RADIUS |
요령
- EAP 는 회사 PC 가 이미 믿는 사내 발급 기관으로, Portal 은 손님 휴대폰도 믿는 공인 인증서로 합니다.
- Admin 인증서를 바꾸면 노드가 다시 켜집니다. 밤에 합니다.
- 열쇠는 2048비트 이상으로 합니다.
- 와일드카드 인증서는 EAP 에서 윈도우가 거절할 수 있습니다. 이름을 CN 에는 일반 이름, SAN 에 와일드카드로 넣습니다.

## oi-tacacs | ISE TACACS+ 만드는 순서 | ise tacacs device admin 순서 shell profile command set 명령 제한 privilege 15 49 포트 enable | b_ise_admin_3_4:523-531
장비 로그인과 명령 하나하나를 ISE 가 허락합니다. RADIUS 와 화면이 따로입니다.
순서
1) Administration 의 Deployment 에서 PSN 에 Device Admin Service 를 켭니다. 처음에는 꺼져 있습니다.
2) Work Centers 의 Device Administration 에서 장비와 공유 비밀번호를 등록합니다.
3) Shell Profile 을 만듭니다(예: 권한 15, 읽기 전용 1).
4) Command Set 을 만듭니다(예: show 만 허용, reload 거절).
5) Device Admin Policy Sets 에서 AD 그룹마다 둘을 짝지어 줍니다.
포트는 TCP 49 이고 네 개까지 더할 수 있습니다. TLS 로 암호화하면 6049 를 씁니다.
조심할 것
- 장비에는 꼭 로컬 계정을 예비로 둡니다.
- 명령 허락을 켜기 전에 창 하나를 열어 둔 채 다른 창에서 시험합니다. 잘못하면 아무 명령도 못 칩니다.
- Nexus 는 권한 숫자가 아니라 역할(role)을 돌려줘야 합니다.

## oi-guest | ISE 손님 접속 세 가지 | ise guest hotspot self registered sponsored 손님 포털 종류 승인 직원 8443 | b_ise_admin_3_4:580-583
| 방식 | 손님이 하는 일 | 알맞은 곳 |
| Hotspot | 약관에 동의만 | 로비, 매장 |
| Self-Registered | 직접 이름을 적고 계정을 받음 | 회의실 |
| Sponsored | 직원이 미리 계정을 만들어 줌 | 보안이 필요한 곳 |
꼭 맞출 것
- 무선 컨트롤러에 손님을 로그인 화면으로 돌리는 접근 목록(redirect ACL)이 있어야 하고, 이름이 ISE 와 글자까지 같아야 합니다.
- 손님 단말이 ISE 의 8443 과 DNS 에 닿아야 합니다.
- 포털 이름에는 공인 인증서를 씁니다.
- 직원 한 명이 계정을 10,000개까지 만들 수 있지만 많으면 느려집니다.
- 직원 화면(Sponsor portal)을 NAT 너머에서 열면 포트가 9002 입니다.

## oi-profile | ISE 프로파일링에 쓰는 재료 | ise profiling probe dhcp radius snmp http nmap device sensor 단말 종류 인식 | b_ise_admin_3_4:876
단말이 보내는 단서를 모아 "프린터", "아이폰", "IP 전화"로 알아봅니다. 단서를 모으는 것을 프로브라고 합니다.
| 프로브 | 얻는 것 |
| RADIUS | MAC, 스위치가 모아 보낸 CDP, LLDP, DHCP 정보(device sensor). 가장 권함 |
| DHCP | 단말이 보내는 옵션. 스위치의 helper-address 에 ISE 를 더함 |
| HTTP | 브라우저가 보내는 OS 이름 |
| SNMP | 스위치에 물어 MAC 과 이웃 |
| NMAP | 직접 훑음. 단말을 놀라게 할 수 있음 |
스위치에서
device-sensor accounting :: 모은 정보를 RADIUS 로 보냄
access-session attributes filter-list list SENSOR :: 보낼 항목
요령
- 스위치가 device sensor 를 지원하면 RADIUS 프로브 하나로 거의 됩니다.
- 종류를 알게 되면 권한을 다시 주도록 CoA 를 Reauth 로 켭니다. 처음에는 No CoA 입니다.
- 새 단말 목록은 피드 업데이트(Feed Service)로 받습니다.

## oi-coa | ISE CoA 가 안 될 때 | ise coa change of authorization 1700 3799 권한 다시 재인증 안됨 dynamic-author | b_ise_admin_3_4:876
ISE 가 이미 접속한 단말의 권한을 바꾸라고 스위치에 보내는 신호입니다. 손님 로그인, 상태 검사, 프로파일링이 모두 이것을 씁니다.
aaa server radius dynamic-author :: 스위치에서 신호를 받게 함
 client 10.1.99.30 server-key <비밀번호> :: ISE 주소와 비밀번호. PSN 마다 한 줄
show aaa servers :: 받은 수
안 되면
- 시스코 스위치는 UDP 1700, 다른 회사는 보통 3799 입니다. ISE 의 장비 설정에서 포트를 맞춥니다.
- 중간 방화벽은 ISE 에서 스위치로 가는 방향도 열어야 합니다.
- 비밀번호는 RADIUS 의 것과 같아야 합니다.

## oi-anc | ISE 로 단말 격리하기(ANC) | ise anc adaptive network control 격리 quarantine shutdown 악성 단말 차단 ftd 연동 | b_ise_admin_3_4:434
감염된 PC 를 IP 나 MAC 으로 골라 격리하거나, 포트를 끄거나, 다시 로그인하게 합니다. Advantage 라이선스가 필요합니다.
순서
1) Operations 의 Adaptive Network Control 에서 정책을 만듭니다(Quarantine, Shut_Down, Port_Bounce).
2) 권한 정책 맨 위에 "ANC 정책이 격리면 → 격리 권한" 규칙을 넣습니다. 이것이 없으면 아무 일도 안 납니다.
3) 단말의 MAC 을 넣어 적용합니다.
- pxGrid 로 방화벽이나 보안 장비가 저절로 격리하게 할 수도 있습니다.
- 풀어 주는 것도 ANC 에서 합니다.

## oi-posture | ISE 상태 검사(Posture) 만들 것 | ise posture 요구사항 client provisioning 유예 grace 백신 패치 확인 재검사 8443 | b_ise_admin_3_4:1374-1398
백신, 패치, 디스크 암호화가 맞는 PC 만 다 열어 주고 아니면 고칠 곳에만 가게 합니다. Premier 라이선스가 필요합니다.
만드는 차례
1) 조건(Condition): 백신이 7일 안에 업데이트되었나.
2) 고치는 방법(Remediation): 안내, 링크, 자동 업데이트.
3) 요구(Requirement): 조건과 고치는 방법을 묶음.
4) Posture 정책: 누구에게 어떤 요구를.
5) Client Provisioning: PC 에 깔 프로그램.
6) 권한 정책 셋: 모름 → 검사 화면으로, 맞음 → 모두 허용, 안 맞음 → 고칠 곳만.
| 항목 | 값 |
| 봐주는 기간(grace) | 90일까지 |
| 다시 검사하는 간격 | 60~1440분 |
| 안내 화면 포트 | TCP 8443 |
- 처음에는 감사(Audit)로 돌려 몇 대가 걸리는지 본 뒤 필수(Mandatory)로 바꿉니다.

## oi-byod | ISE 로 개인 기기 받기(BYOD) | ise byod 개인 휴대폰 등록 native supplicant provisioning my devices 인증서 발급 single dual ssid | b_ise_admin_3_4:977
직원이 자기 휴대폰을 직접 등록하면 ISE 가 인증서를 발급해 그 뒤로는 비밀번호 없이 붙습니다.
흐름
1) 직원이 회사 SSID 에 AD 계정으로 붙습니다.
2) 등록 화면으로 넘어가 기기 이름을 적습니다.
3) 휴대폰에 설정과 인증서가 깔립니다.
4) 인증서로 다시 붙어 정한 권한을 받습니다.
- ISE 안의 발급 기관(CA)을 쓰면 따로 서버가 없어도 됩니다.
- 잃어버리면 직원이 My Devices 화면에서 분실로 표시해 막습니다.
- 안드로이드는 앱(Network Setup Assistant)을 받아야 하니, 등록 중에 구글 플레이로 가는 길을 엽니다.

## oi-mdm | ISE 와 MDM(Intune) 연동 | ise mdm intune 연동 회사 관리 기기만 등록 여부 준수 여부 azure guid | b_ise_admin_3_4:1063
MDM 에 등록되고 규정을 지킨 기기만 들여보냅니다. 권한 정책에서 MDM 의 DeviceRegistrationStatus, DeviceCompliantStatus 를 조건으로 씁니다.
- Administration 의 Network Resources 에서 External MDM 을 더합니다. Intune 은 Entra 앱을 만들어 인증서로 잇습니다.
- 기다리는 시간은 1~30000밀리초이고 기본은 30000입니다. MDM 이 느리면 로그인이 늦어집니다.
- 휴대폰은 무선 MAC 을 바꿔 가며 쓰므로 MAC 대신 인증서 안의 기기 번호(GUID)로 확인하게 합니다.

## oi-pxgrid | pxGrid | ise pxgrid 정보 공유 방화벽 연동 8910 fmc sgt 사용자 정보 전달 websocket | b_ise_admin_3_4:252
ISE 가 아는 것(누가 어느 IP 에, 어떤 종류의 단말로)을 방화벽이나 보안 장비에 실시간으로 알려 주는 통로입니다.
- 노드에 pxGrid 역할을 켜고, 상대 장비에 인증서를 줍니다. 승인도 해야 합니다.
- TCP 8910 을 씁니다.
- 지금은 2.0(WebSocket)만 됩니다. 옛 방식(XMPP)을 쓰던 제품은 올려야 합니다.
- Advantage 라이선스가 필요합니다.
- 켜져 있는 관리 노드가 7.5분 넘게 죽어 있다가 살아나면 오래된 연결을 지웁니다. 상대 장비가 다시 붙는지 봅니다.

## oi-trustsec | ISE TrustSec 과 보안 그룹 태그 | trustsec sgt security group tag sgacl 매트릭스 egress policy sxp 태그 기반 정책 9603 | b_ise_admin_3_4:1239
IP 대신 "직원", "카메라" 같은 태그(SGT)를 붙이고, 태그끼리 되는지 안 되는지를 표 하나로 정합니다.
만드는 차례
1) 태그를 만듭니다(직원, 손님, 서버, IoT).
2) 권한 정책에서 로그인한 사람에게 태그를 줍니다.
3) 매트릭스에서 출발 태그와 도착 태그가 만나는 칸에 허용, 거절, 접근 목록을 넣습니다.
4) 스위치가 ISE 에서 표를 내려받아 막습니다.
스위치에서
cts role-based enforcement :: 태그로 막기를 켬
show cts role-based permissions :: 받은 표
show cts role-based counters :: 칸마다 허용, 거절 수
조심할 것
- 태그를 못 붙이는 장비가 중간에 있으면 SXP 로 "이 IP 는 이 태그" 를 알려 줍니다.
- 처음에는 매트릭스를 모두 허용으로 두고 숫자를 본 뒤 막습니다.
- 이름은 32자 안으로 하는 것이 다른 제품과 맞추기 좋습니다.

## oi-nad | ISE 에 스위치 등록하기 | ise network device 등록 대역으로 한꺼번에 shared secret default device 장비 추가 csv | b_ise_admin_3_4:1005
Administration 의 Network Devices 에서 스위치의 IP 와 공유 비밀번호를 넣습니다. 등록 안 된 장비의 요청은 버립니다.
- 여러 대는 IP 범위나 CSV 파일로 한꺼번에 넣습니다.
- 위치와 종류를 장비 그룹(Network Device Groups)으로 나눠 두면 정책에서 "서울 지점" 처럼 쓸 수 있습니다.
- 요청이 오는 IP 는 스위치의 source-interface 입니다. 그 IP 로 등록해야 합니다.
ip radius source-interface Vlan99 :: 스위치가 요청을 보낼 IP
- 기록에 "11007 Could not locate Network Device" 가 나오면 IP 가 등록과 다른 것입니다.

## oi-livelog | ISE 실시간 기록 보는 법 | ise live logs 실시간 로그 실패 이유 steps 5400 radius live sessions 24시간 | b_ise_admin_3_4:511
Operations 의 RADIUS 에서 Live Logs 를 봅니다. 로그인 문제는 여기서 거의 풀립니다.
보는 순서
1) 그 사람이나 MAC 으로 거릅니다. 줄이 없으면 요청이 ISE 까지 안 온 것입니다(스위치, 방화벽, 장비 등록).
2) 빨간 줄의 돋보기를 눌러 Failure Reason 을 봅니다.
3) 오른쪽 Steps 에서 어느 정책 세트, 어느 명단을 탔는지 봅니다.
4) 성공인데 권한이 다르면 Authorization Policy 가 무엇에 맞았는지 봅니다.
- Live Logs 는 최근 것만 보입니다. 오래된 것은 Reports 의 RADIUS Authentications 에서 찾습니다.
- 같은 실패가 되풀이되면 한 줄로 합칩니다. 숫자가 반복 횟수입니다.

## oi-backup | ISE 백업 종류 | ise 백업 configuration operational 백업 두가지 repository 저장소 복원 예약 | b_ise_admin_3_4:450
| 종류 | 들어 있는 것 | 주기 |
| Configuration | 정책, 장비, 계정, 인증서 | 매일 |
| Operational | 로그인 기록 | 매주나 필요할 때 |
- 저장소(Repository)는 SFTP 를 씁니다. 크기는 100GB 이상을 권합니다.
- 관리 노드에서 만듭니다. TFTP 는 되돌리기에 쓰지 않습니다.
- 되돌린 뒤에 나머지 노드를 다시 등록하고, 인증서와 AD 가입을 확인합니다.
- ISE 안의 발급 기관을 쓰면 그 열쇠도 따로 내보내 둡니다. 안 그러면 발급한 인증서를 못 쓰게 됩니다.
application configure ise :: CLI 에서 발급 기관 내보내기 메뉴가 있음

## oi-maxsess | ISE 계정마다 동시 접속 제한 | ise maximum sessions 동시 로그인 제한 한 계정 여러대 max sessions 사용자 그룹 | b_ise_admin_3_4:709
한 계정으로 동시에 접속할 수 있는 단말 수를 제한합니다. Administration 의 Settings 에서 Max Sessions 를 켭니다.
- 사용자마다와 그룹마다 정할 수 있고, 둘 중 작은 값이 적용됩니다. 사용자가 10, 그룹이 5 면 5입니다.
- 스위치와 WLC 가 접속 시작과 끝(accounting)을 보내야 셀 수 있습니다.
- PSN 마다 따로 셀 수 있으니 여러 PSN 이면 합이 넘을 수 있습니다.

## oi-purge | ISE 에 쌓인 단말 정리 | ise endpoint purge 단말 삭제 30일 오래된 mac 정리 endpoints purge | b_ise_admin_3_4:437
오래 안 쓰는 단말을 저절로 지웁니다. 처음 값은 30일입니다.
- 손님과 등록한 기기는 기본 규칙이 있습니다. 나머지 단말 규칙은 직접 만듭니다.
- 프린터나 카메라처럼 손으로 넣은 MAC 은 지우지 않게 예외(Never Purge)를 먼저 만듭니다. 안 그러면 어느 날 접속이 막힙니다.
- 프로파일링이 켜져 있어야 "마지막으로 본 날" 이 갱신됩니다.

## oi-admin | ISE 관리자 비밀번호와 화면 접속 | ise admin 비밀번호 분실 초기화 application reset-passwd cli gui 관리자 잠김 45일 | b_ise_admin_3_4:423
화면(GUI)의 admin 과 CLI 의 admin 은 서로 다른 계정입니다. 이름만 같습니다.
application reset-passwd ise admin :: CLI 에서 화면 관리자 비밀번호를 새로 정함
show application status ise :: 화면이 안 열리면 서비스가 다 떴는지
- CLI 비밀번호까지 잃으면 설치 파일(ISO)로 켜서 System Utilities 의 비밀번호 복구를 씁니다.
- 화면 접속은 20명, CLI 는 10명까지로 제한할 수 있습니다.
- 관리자 비밀번호에는 유효 기간이 있습니다. 갑자기 막히면 만료를 의심합니다.

## oi-protocols | ISE 허용 프로토콜에서 끌 것 | ise allowed protocols peap eap-tls md5 pap tls 1.0 보안 점검 권장 설정 | b_ise_admin_3_4:1181
처음 목록(Default Network Access)은 넓게 켜져 있습니다. 새 목록을 만들어 필요한 것만 켭니다.
| 방식 | 할 일 |
| EAP-TLS | 켬. 인증서 방식으로 가장 안전 |
| PEAP(MS-CHAPv2) | 비밀번호로 로그인하면 켬 |
| Process Host Lookup | MAC 인증(MAB)을 쓰면 켬 |
| PAP, CHAP, EAP-MD5, LEAP | 특별한 까닭이 없으면 끔 |
| TLS 1.0, 1.1 | 끔. 옛 단말이 있을 때만 잠깐 |
- TLS 1.2 는 늘 켜져 있고 끌 수 없습니다.
