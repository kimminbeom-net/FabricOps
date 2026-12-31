# 공식 문서에서 확인한 FMC, FTD 7.6. 문장은 모두 직접 쓴 것이고, 근거로 문서 이름과 쪽만 적음

## od-fmc-register | FTD 를 FMC 에 등록하기 | ftd fmc 등록 순서 configure manager add 8305 장비 추가 device registration 등록 키 nat id | management-center-device-config-76:81-171
FTD 에서 FMC 주소와 등록 키를 적고, FMC 에서 같은 키로 장비를 더합니다. 둘은 TCP 8305 로만 이야기합니다.
FTD 에서
configure manager add 10.1.99.40 <등록키> <NAT-ID> :: FMC 주소, 양쪽이 맞출 키, NAT 이 있을 때 맞출 이름
show managers :: Completed 면 등록됨
FMC 에서
1) Devices > Device Management 에서 Add 를 누릅니다.
2) FTD 의 IP, 이름, 같은 등록 키를 넣습니다.
3) 접근 정책과 라이선스를 고릅니다.
조심할 것
- 중간 방화벽에서 8305 를 양쪽 방향으로 엽니다.
- 한쪽이 NAT 뒤에 있으면 양쪽에 NAT ID 를 똑같이 넣습니다.
- 키는 한 번 쓰는 값입니다. 비밀번호처럼 오래 보관할 것은 아닙니다.
- 시각이 크게 다르면 등록이 안 됩니다.

## od-fmc-template | FMC 장비 템플릿 | fmc device template 장비 템플릿 지점 여러 대 한꺼번에 zero touch 대량 등록 | management-center-device-config-76:179-210
포트, 경로, VPN 설정을 틀로 만들어 두고 지점 장비를 한꺼번에 찍어 냅니다. Devices > Template Management 에 있습니다.
- 달라지는 값(IP, 이름)은 변수로 비워 두고 장비마다 채웁니다.
- 이미 잘 쓰는 장비를 틀로 뽑을 수도 있습니다.
- 지점 장비는 7.4.1 이상이어야 합니다. 틀은 250개까지 만듭니다.

## od-ftd-deploy | FMC 배포와 되돌리기 | fmc deploy 배포 롤백 rollback 되돌리기 정책 배포 순서 이력 deployment history | management-center-device-config-76:263
FMC 에서 고친 것은 배포(Deploy)해야 FTD 에 들어갑니다. 잘못되면 이력에서 되돌립니다.
| 남는 이력 | 수 |
| 성공한 배포 | 10 |
| 실패한 배포 | 5 |
| 되돌리기 | 5 |
순서
1) 배포 전에 미리 보기(Preview)로 무엇이 바뀌는지 봅니다.
2) 통신이 잠깐 끊기는 변경이면 경고가 뜹니다. 밤에 합니다.
3) 안 되면 배포 이력에서 그 전 것으로 되돌립니다(Rollback).
4) 되돌리면 FMC 화면의 설정은 그대로이고 장비만 옛것이 됩니다. FMC 에서 잘못된 것을 고쳐 다시 배포해야 맞습니다.
조심할 것
- 검사 엔진(Snort)이 다시 켜지는 변경은 그동안 통신이 끊기거나 검사 없이 지나갑니다.
- FMC 와 연결하는 포트의 설정을 잘못 배포하면 장비를 잃을 수 있습니다. 콘솔을 준비합니다.

## od-ftd-flow | FTD 가 패킷을 보는 순서 | ftd 패킷 처리 순서 prefilter security intelligence access control snort lina 규칙 먼저 적용 | management-center-device-config-76:2219
앞 단계에서 결정되면 뒤는 보지 않습니다. 무엇이 막았는지 찾을 때 이 순서로 봅니다.
1) 프리필터: IP 와 포트만 보고 바로 통과(Fastpath), 차단, 계속 검사 가운데 하나.
2) 보안 인텔리전스: 나쁜 것으로 알려진 IP, 주소, 도메인을 버림.
3) 복호화 정책: HTTPS 를 풀지 정함.
4) 사용자 확인: 누구인지 알아봄.
5) 접근 규칙: 위에서부터 먼저 맞는 규칙 하나.
6) 허용된 것만 침입 방지와 악성 파일 검사.
조심할 것
- Trust 와 Fastpath 는 침입 검사를 하지 않습니다. 이름이 좋아 보여도 믿는 통신에만 씁니다.
- 앱이나 URL 로 만든 규칙은 처음 패킷 몇 개를 봐야 압니다. 그동안은 지나갑니다.

## od-ftd-prefilter | FTD 프리필터 정책 | ftd prefilter fastpath 백업 트래픽 검사 제외 성능 큰 통신 빼기 tunnel gre | management-center-device-config-76:2231
백업이나 스토리지 복제처럼 크고 믿을 수 있는 통신을 검사 엔진에 안 보내고 바로 통과시킵니다. 성능 문제를 푸는 첫 방법입니다.
순서
1) Policies > Access Control heading > Prefilter 에서 정책을 만듭니다.
2) 출발지, 목적지, 포트로 규칙을 만들고 Fastpath 를 고릅니다.
3) 접근 정책의 고급 설정에서 이 프리필터를 고르고 배포합니다.
조심할 것
- IP 와 포트로만 고를 수 있습니다. 앱이나 사용자로는 못 합니다.
- 기본 프리필터에는 규칙을 넣을 수 없습니다. 새로 만들어 씁니다.
- 통과시킨 것은 침입 검사, 파일 검사를 받지 않습니다.

## od-ftd-elephant | FTD 큰 통신 하나가 장비를 느리게 함 | elephant flow 엘리펀트 플로우 snort cpu 하나만 100 큰 세션 느림 throttle bypass | management-center-device-config-76:2479-2481
세션 하나는 검사 코어 하나가 맡습니다. 큰 복사 하나가 코어를 꽉 채우면 그 코어의 다른 통신까지 느려집니다.
| 항목 | 기본값 |
| 큰 통신으로 보는 기준 | 10초에 1GB |
| 손대기 시작하는 CPU | 40% |
| 그때의 버림 | 5% |
| 보는 시간 | 30초 |
할 일
- 접근 정책의 고급 설정에서 Elephant Flow Settings 를 켭니다. 검사를 건너뛰게(bypass) 하거나 속도를 줄이게(throttle) 고릅니다.
- 늘 오는 백업이면 프리필터의 Fastpath 로 아예 뺍니다.
show asp inspect-dp snort :: 코어마다 부하. 하나만 높으면 이것
조심할 것
- 7.4 이상의 FMC 와 FTD, Snort 3 에서 됩니다. 그 앞 버전은 Intelligent Application Bypass 를 씁니다.

## od-ftd-si | FTD 보안 인텔리전스 | ftd security intelligence 나쁜 ip 차단 목록 블랙리스트 block list feed talos 업데이트 | management-center-device-config-76:1775
탈로스(Talos)가 모은 나쁜 IP, 주소, 도메인을 규칙보다 먼저 버립니다. 검사 엔진의 일을 줄여 줍니다.
- 접근 정책의 Security Intelligence 탭에서 분류를 Block 쪽에 넣습니다.
- 처음에는 Monitor-only 로 두고 며칠 본 뒤 막습니다.
- 직접 만든 목록이나 외부에서 받아 오는 목록(feed)도 넣습니다.
- 잘못 막힌 것은 이벤트에서 그 IP 를 오른쪽 눌러 Do Not Block 목록에 넣습니다.
조심할 것
- 차단 목록과 예외 목록을 합쳐 네트워크 객체 125개, URL 객체 32767개까지입니다. 더 많으면 목록(list, feed) 하나에 여러 줄을 담습니다.
- 목록과 feed 를 처음 넣을 때는 배포해야 하고, 그 뒤의 갱신은 저절로 됩니다.

## od-ftd-defaultaction | FTD 접근 정책의 기본 동작 | ftd default action 기본 동작 block all trust all intrusion prevention network discovery 맨 아래 규칙 | management-center-device-config-76:1743
어느 규칙에도 안 맞은 통신을 어떻게 할지입니다. 회사망이면 Block All Traffic 이 원칙입니다.
| 기본 동작 | 뜻 |
| Block All Traffic | 안 맞으면 버림 |
| Trust All Traffic | 검사 없이 통과 |
| Intrusion Prevention | 침입 검사만 하고 통과 |
| Network Discovery Only | 통과시키며 무엇이 있는지만 봄 |
조심할 것
- 기본 동작은 로그가 꺼져 있습니다. 옆의 기록 단추로 켜야 왜 막혔는지 보입니다.
- 막는 동작은 접속을 시작할 때만 기록할 수 있습니다.
- 장비 하나에는 접근 정책 하나만 걸립니다. 공통 규칙은 상위 정책을 만들어 물려받게 합니다.

## od-ftd-snort3 | FTD 침입 방지 정책 고르기 | snort 3 ips 정책 balanced security connectivity over security maximum detection 침입 방지 기본 정책 | management-center-device-config-76:1863
시스코가 만든 네 단계 가운데 고르고, 필요한 규칙만 바꿉니다. 처음에는 Balanced 가 무난합니다.
| 정책 | 성격 |
| Connectivity Over Security | 통신이 먼저. 꼭 필요한 규칙만 |
| Balanced Security and Connectivity | 보통 회사에 맞음. 기본값 |
| Security Over Connectivity | 보안이 먼저. 잘못 막는 일이 늘어남 |
| Maximum Detection | 시험용. 성능이 크게 떨어짐 |
순서
1) 새 정책을 Balanced 로 만들고, 막지 않고 알리기만 하는 방식(Detection)으로 접근 규칙에 겁니다.
2) 2주쯤 이벤트를 보며 잘못 잡는 규칙을 끕니다.
3) 막는 방식(Prevention)으로 바꿉니다.

## od-ftd-url | FTD URL 필터 규칙 만들 때 | ftd url filtering category reputation 유해 사이트 업데이트 interactive block 경고 페이지 10분 | management-center-device-config-76:1838-1847
분류(도박, 성인)와 평판(위험한 정도)으로 막습니다. 별도 라이선스(URL)가 필요합니다.
| 항목 | 기본값 |
| 새 목록 확인 | 30분마다 |
| 경고 뒤 계속 허용하는 시간 | 10분(600초) |
요령
- 분류는 넓게, 예외는 위쪽 규칙에 도메인으로 적습니다.
- HTTPS 는 인증서와 접속 이름(SNI)만 보고 판단합니다. 주소 끝부분까지 보려면 복호화가 필요합니다.
- HTTPS 는 복호화하지 않으면 차단 안내 화면이 안 뜨고 그냥 끊긴 것처럼 보입니다.
- 분류를 모르는 사이트(Uncategorized)를 막으면 거래처 작은 사이트가 막힙니다. 먼저 기록만 합니다.

## od-ftd-decryptwhat | FTD 복호화에서 뺄 것 | ftd decryption 복호화 예외 금융 의료 인증서 고정 pinned do not decrypt 규칙 순서 | management-center-device-config-76:1959
전부 풀면 앱이 깨지고 느려집니다. 뺄 것을 위에 두고, 풀 것을 아래에 둡니다.
규칙 순서
1) 풀지 않음: 회사 서버와 백업, 믿는 대역.
2) 풀지 않음: 은행, 의료 분류. 개인정보 때문입니다.
3) 풀지 않음: 인증서를 고정한 앱(Outlook, Teams, 업데이트).
4) 차단: 만료되었거나 스스로 서명한 인증서, 옛 버전(SSL 3.0).
5) 풂: 나머지 웹메일, 파일 공유.
조심할 것
- 나가는 통신을 풀려면 회사 발급 기관 인증서를 모든 PC 가 믿게 해야 합니다(Decrypt - Resign).
- 들어오는 우리 서버 통신은 그 서버의 인증서와 열쇠를 넣습니다(Decrypt - Known Key).
- 분류를 볼 수 있을 만큼만 풀고 싶으면 먼저 EVE(암호 통신 겉모습 판단)를 써 봅니다.

## od-ftd-eve | FTD 암호 통신을 풀지 않고 알아보기(EVE) | encrypted visibility engine eve 암호화 가시성 복호화 없이 악성코드 탐지 tls fingerprint | management-center-device-config-76:1994-1997
HTTPS 를 풀지 않고, 처음 인사(ClientHello)의 모양만 보고 어떤 프로그램인지와 악성일 가능성을 점수로 알려 줍니다.
- 접근 정책의 고급 설정에서 Encrypted Visibility Engine 을 켭니다. Snort 3 에서만 됩니다.
- 점수가 높으면 막게 할 수 있습니다. 기준을 50% 아래로 내리지 않는 것을 권합니다.
- 7.6 부터 예외 목록을 만들 수 있습니다. 잘못 잡힌 프로그램이나 대역을 넣습니다.
복호화가 부담스러운 회사가 먼저 켜기 좋은 기능입니다.

## od-ftd-captive | FTD 캡티브 포털 | ftd captive portal 로그인 페이지 885 사용자 인증 active authentication 웹 로그인 | management-center-device-config-76:2039-2102
인터넷을 쓰려는 사용자에게 로그인 화면을 띄워 누구인지 확인합니다. AD 로그인 기록으로 알 수 없는 손님이나 비도메인 PC 에 씁니다.
| 항목 | 기본값 |
| 로그인 화면 포트 | 885 |
| 틀릴 수 있는 횟수 | 3 |
| 로그인 유지 | 1440분(24시간) |
맞출 것
- 885 로 가는 통신을 접근 규칙에서 허용합니다.
- HTTPS 사이트로 처음 접속한 사람에게도 띄우려면 그 통신을 복호화하는 규칙이 필요합니다.
- Kerberos 로 확인하면 장비 이름을 15자보다 짧게 합니다.

## od-ftd-passiveid | FTD 가 AD 사용자를 알아보는 방법 | ftd 사용자 기반 정책 passive identity agent ise pic realm ad 사용자 이름 user agent | management-center-device-config-76:2053-2122
IP 대신 "영업팀" 같은 AD 그룹으로 규칙을 쓰려면, 어느 IP 에 누가 로그인했는지 알려 주는 것이 필요합니다.
| 방법 | 알맞은 곳 |
| Passive Identity Agent | AD 만 있는 곳. 도메인 컨트롤러에 프로그램을 깖. 7.6 이상, Snort 3 |
| ISE 나 ISE-PIC | 이미 ISE 로 802.1X 를 쓰는 곳 |
| 캡티브 포털 | 비도메인 PC, 손님 |
| 원격 접속 VPN | VPN 접속자는 따로 할 일이 없음 |
순서
1) Integration > Other Integrations > Realms 에서 AD 를 등록하고 사용자와 그룹을 내려받습니다.
2) 위 방법 가운데 하나를 연결합니다.
3) 신원 정책(Identity Policy)을 만들어 접근 정책에 겁니다.
4) 접근 규칙의 Users 에 그룹을 넣습니다.
조심할 것
- 802.1X 는 사용자 인증이어야 합니다. 컴퓨터 인증만 하면 누구인지 모릅니다.
- 여러 명이 IP 하나를 쓰는 터미널 서버는 TS 에이전트를 따로 씁니다.

## od-ftd-inline | FTD 를 IPS 로만 쓰기 | ftd inline set passive 인라인 패시브 ips only tap mode span 하드웨어 바이패스 기존 방화벽 뒤 | management-center-device-config-76:883
이미 방화벽이 있으면 FTD 를 침입 방지 장비로만 넣을 수 있습니다. 포트에 IP 를 주지 않습니다.
| 방식 | 뜻 |
| 인라인 | 두 포트 사이에 끼워 막음 |
| 인라인 탭 | 끼우되 복사본만 검사. 막지 않음 |
| 패시브 | 스위치의 미러링을 받아 보기만 함 |
조심할 것
- 이렇게 쓰는 포트는 라우팅, NAT, VPN 을 하지 않습니다.
- 하드웨어 바이패스가 되는 모듈이면 전원이 나가도 통신이 이어집니다. 짝이 정해진 포트끼리만 됩니다.
- 처음에는 인라인 탭으로 넣고 지켜본 뒤 막는 방식으로 바꿉니다.

## od-ftd-multi | FTD 한 대를 여러 대로 나누기(멀티 인스턴스) | ftd multi-instance 멀티 인스턴스 container instance 3100 4200 4100 9300 cpu 코어 나누기 | management-center-device-config-76:313-332
한 장비 안에 서로 다른 FTD 를 여러 개 띄웁니다. 버전, 재부팅, 자원이 모두 따로입니다. ASA 의 컨텍스트보다 더 완전히 나뉩니다.
| 항목 | 값 |
| CPU 코어 | 6부터 짝수로 |
| VLAN 하위 포트 | 500개까지 |
| 이더채널 | 48개까지 |
| 프로필을 바꾸면 | 5분쯤 다시 켜짐 |
조심할 것
- 3105 모델은 안 됩니다.
- 관리 연결은 8305 포트로 고정입니다. 바꾸지 않습니다.
- 인스턴스마다 FMC 에 따로 등록합니다. 섀시도 등록합니다.
- 이중화는 다른 장비의 같은 크기 인스턴스끼리 맺습니다.

## od-ftd-vr | FTD 가상 라우터 | ftd virtual router vrf 가상 라우터 라우팅 표 나누기 ip 겹침 route leak | management-center-device-config-76:1158-1162
한 FTD 안에서 라우팅 표를 나눕니다. 다른 장비의 VRF 와 같습니다. 두 고객의 IP 가 겹칠 때 씁니다.
순서
1) Devices > Device Management 에서 장비의 Routing 으로 들어갑니다.
2) Manage Virtual Routers 에서 새로 만들고 포트를 넣습니다.
3) 가상 라우터마다 경로와 OSPF, BGP 를 따로 넣습니다.
4) 서로 통신하려면 다른 가상 라우터의 포트로 가는 정적 경로를 넣고, IP 가 겹치면 NAT 를 합니다.
조심할 것
- 모델에 따라 5개에서 100개까지입니다.
- 직접 만든 가상 라우터에서는 OSPFv2 와 BGP 만 됩니다. EIGRP 같은 것은 처음부터 있는 전역 쪽에서 씁니다.
- 접근 규칙은 가상 라우터를 따로 보지 않습니다. 구역(zone)으로 나눠 적습니다.

## od-ftd-pbr | FTD 앱에 따라 회선 나누기 | ftd pbr policy based routing 앱 기반 라우팅 dia 회선 품질 path monitoring office365 | management-center-device-config-76:1319-1335
앱 이름(예: Webex, Office 365)이나 출발지로 회선을 고르고, 지연과 손실을 재서 더 좋은 회선으로 보냅니다.
| 항목 | 값 |
| 회선 품질 평균 | 30초 |
| 처음 우선순위 | 0 |
순서
1) 포트 설정의 Path Monitoring 을 켭니다. 품질을 재는 기능입니다.
2) 확장 접근 목록에서 앱을 고릅니다.
3) Devices > Device Management 에서 장비의 Routing 으로 들어가 Policy Based Routing 을 만들고, 나갈 포트 여러 개와 고르는 기준(지연, 손실, 순서)을 정합니다.
조심할 것
- 앱을 알아보려면 FTD 가 DNS 응답을 볼 수 있어야 합니다. 믿는 DNS 서버를 적습니다.
- 회선마다 NAT 규칙이 있어야 합니다.

## od-ftd-flexconfig | FlexConfig | flexconfig 플렉스 컨피그 fmc 화면에 없는 설정 asa 명령 직접 넣기 | management-center-device-config-76:1123
FMC 화면에 없는 기능을 ASA 명령으로 직접 밀어 넣는 방법입니다. 다른 길이 없을 때만 씁니다.
순서
1) Objects > Object Management > FlexConfig 에서 명령을 담은 객체를 만듭니다.
2) Devices > FlexConfig 에서 정책을 만들어 객체를 넣고 장비를 고릅니다.
3) Preview Config 로 실제 들어갈 명령을 보고 배포합니다.
조심할 것
- FMC 가 문법을 봐 주지 않습니다. 틀리면 배포가 실패합니다.
- 이미 화면에 있는 기능은 막혀 있습니다. 버전이 오르며 EIGRP, VXLAN 처럼 화면으로 옮겨진 것이 많으니 먼저 찾아봅니다.
- 지우는 명령도 객체로 만들어야 합니다. 객체를 빼는 것만으로는 장비에 남습니다.

## od-ftd-dap | FTD 원격 접속 VPN 의 조건별 정책(DAP) | ftd dap dynamic access policy vpn 백신 확인 posture vpn 조건 | management-center-device-config-76:1707-1708
VPN 에 접속한 PC 의 상태(백신, OS)와 AD 그룹을 보고 권한을 다르게 줍니다. Devices > VPN > Dynamic Access Policy 에 있습니다.
- 규칙마다 조건과 동작(계속, 끊음, 접근 목록)을 정합니다.
- Secure Client 와 Posture 패키지가 4.6 이상이어야 합니다.
- 여러 규칙에 맞으면 결과를 합칩니다. 끊음이 하나라도 있으면 끊습니다.

## od-ftd-ravpn | FTD 원격 접속 VPN 만드는 순서 | ftd remote access vpn 설정 anyconnect fmc 마법사 connection profile group policy | management-center-device-config-76:1596-1634
Devices > VPN > Remote Access 의 마법사로 만듭니다. 만들기 전에 준비할 것이 더 중요합니다.
준비
1) Secure Client 라이선스를 계정에 넣고 장비에 겁니다.
2) 바깥 이름의 인증서를 Objects > Object Management > PKI 에 등록합니다.
3) 사용자를 확인할 서버(RADIUS, SAML, AD)를 등록합니다.
4) VPN 사용자에게 줄 IP 범위를 만듭니다.
5) Secure Client 설치 파일을 올립니다.
마법사 다음에 할 일
- 바깥 포트에서 443 이 이 장비로 오는지 봅니다. 같은 IP 의 443 을 서버로 넘기는 NAT 가 있으면 충돌합니다.
- VPN 대역은 NAT 에서 뺍니다(NAT Exemption).
- VPN 대역에서 안쪽으로 가는 접근 규칙을 만듭니다.
show vpn-sessiondb anyconnect :: 접속한 사람
조심할 것
- 쓰고 난 IP 를 다시 쓸 때까지의 시간은 0~480분으로 늦출 수 있습니다.
- 7.6 의 그룹 정책은 ASA 처럼 장비의 DfltGrpPolicy 를 물려받지 않는 항목이 있습니다. 필요한 값을 다 적습니다.

## od-ftd-s2s | FTD 사이트 간 VPN | ftd site to site vpn fmc 터널 topology vti policy-based route-based hub spoke | management-center-device-config-76:1510-1529
Devices > VPN > Site to Site 에서 만듭니다. 새로 만들면 경로 기반(Route Based, VTI)을 고릅니다.
| 항목 | 값 |
| 상대 확인 간격(DPD) | 10초 |
| 답이 없을 때 다시 묻는 간격 | 2초 |
고를 것
- Policy Based: 대역 목록으로. 옛 장비나 상대가 정책 기반일 때.
- Route Based: 터널 포트로. BGP, OSPF, 회선 이중화가 필요할 때.
- 모양: 1대1(Point to Point), 본사와 지점(Hub and Spoke), 모두 잇기(Full Mesh).
확인
show crypto ikev2 sa :: READY 인지
show crypto ipsec sa :: 주고받은 수
show vpn-sessiondb detail l2l :: 대역과 시간
조심할 것
- 상대가 FMC 가 관리하지 않는 장비면 Extranet 으로 넣고 IP 만 적습니다.
- 터널의 접근 규칙을 따로 만들지, VPN 통신은 규칙을 건너뛰게(sysopt permit-vpn) 할지 정합니다. 검사를 하려면 규칙을 만듭니다.

## od-ftd-nat | FTD NAT 규칙 넣는 순서 | ftd nat auto nat manual nat before after 규칙 순서 pat block allocation fmc nat 정책 | management-center-device-config-76:1385
위에서부터 세 묶음을 차례로 봅니다. 먼저 맞은 하나만 적용합니다.
1) NAT Rules Before: 직접 순서를 정하는 규칙. VPN 예외를 여기 맨 위에.
2) Auto NAT Rules: 객체 하나에 붙인 규칙. 서버 공개처럼 단순한 것.
3) NAT Rules After: 맨 마지막. 나머지 모두 인터넷으로 보내는 규칙.
| PAT 항목 | 값 |
| 한 사용자에게 주는 포트 묶음 | 512개 |
| 공인 IP 하나로 받는 사용자 | 126명(묶음으로 나눌 때) |
조심할 것
- 접근 규칙에는 NAT 로 바뀌기 전의 진짜 IP 를 적습니다.
- 한 묶음 객체에 IPv4 와 IPv6 를 섞을 수 없습니다.
packet-tracer input outside tcp 198.51.100.9 40000 203.0.113.50 443 :: 어느 NAT 와 규칙에 걸리는지

## od-ftd-ha | FTD 이중화 조건 | ftd high availability 이중화 조건 같은 모델 버전 failover link 포트 fmc ha 만들기 | management-center-device-config-76:441
두 장비가 모델, 버전, 포트 수, 방화벽 모드까지 같아야 맺어집니다.
만들기 전 확인
- 같은 모델과 모듈, 같은 버전, 같은 FMC 도메인과 그룹에 등록.
- 배포하지 않은 변경이 없어야 합니다.
- 이중화에 쓸 포트(보통 하나나 둘)를 비워 두고 바로 잇습니다.
| 일어난 일 | 기본 전환 시간 |
| 전원이나 멈춤 | 15초 |
| 포트 링크 끊김 | 5초 |
| 링크는 살았는데 통신 안 됨 | 25초 |
조심할 것
- 맺을 때 검사 엔진이 다시 켜져 통신이 잠깐 끊깁니다.
- 둘째 장비의 설정은 첫째 것으로 덮입니다. 어느 쪽이 첫째인지 두 번 확인합니다.
- 이중화 선은 업무 스위치를 거치지 않게 바로 잇는 것을 권합니다.

## od-ftd-tid | FTD 위협 정보 가져오기(TID) | threat intelligence director tid stix taxii 외부 위협 정보 ioc 연동 | management-center-device-config-76:2389
외부에서 받은 위협 정보(IP, 도메인, 파일 해시)를 FMC 가 모아 FTD 에 내려 줍니다. Integration > Intelligence > Sources 에서 등록합니다.
- 받는 방법: STIX/TAXII 서버, 주소(URL), 파일 올리기.
- FMC 메모리가 15GB 이상이어야 합니다.
- 받은 것은 5분마다 장비로 갑니다.
- 단순한 IP 목록이면 보안 인텔리전스의 feed 가 더 간단합니다.

## od-ftd-dac | FMC 동적 속성 연결 | dynamic attributes connector csdac 클라우드 태그 aws azure vcenter 동적 객체 office365 주소 자동 | management-center-device-config-76:2342
AWS, Azure, vCenter 의 태그나 Office 365 주소 목록을 받아 와 규칙에 씁니다. IP 가 바뀌어도 배포 없이 따라갑니다.
순서
1) Integration > Dynamic Attributes Connector 를 켭니다.
2) Connectors 에서 AWS 나 Office 365 를 연결합니다. AWS 는 태그와 VPC, 서버 목록을 읽는 권한만 줍니다.
3) 필터로 동적 객체를 만들고(예: 태그 역할=웹) 접근 규칙의 Dynamic Attributes 에 넣습니다.
기본으로 30초마다 다시 읽습니다.

## od-ftd-qos | FTD 속도 제한 | ftd qos rate limit 속도 제한 대역폭 제한 앱별 제한 | management-center-device-config-76:1475
Devices > QoS 에서 앱이나 사용자 그룹마다 내려받기와 올리기 속도를 제한합니다. 우선순위를 주는 기능은 아닙니다.
- 허용되거나 신뢰된 통신만 제한합니다. 프리필터로 뺀 것은 못 합니다.
- 포트 속도보다 큰 값을 넣으면 제한하지 않습니다.
- 라우티드 모드의 포트에서만 됩니다.

## od-ftd-malware | FTD 악성 파일 검사 | ftd file policy malware amp 파일 차단 동적 분석 샌드박스 file type 확장자 | management-center-device-config-76:2277-2284
파일의 해시를 시스코 클라우드에 물어 악성인지 보고, 모르면 샌드박스(Secure Malware Analytics)로 보내 실행해 봅니다.
고를 동작
- Detect Files: 어떤 파일이 오가는지 기록만.
- Block Files: 종류(exe 등)로 막음.
- Malware Cloud Lookup: 해시를 물어보고 기록.
- Block Malware: 악성이면 막음.
순서
1) Policies > Access Control heading > Malware & File 에서 정책을 만듭니다.
2) 접근 규칙의 허용 규칙에 이 정책을 겁니다. 허용한 통신만 검사합니다.
조심할 것
- HTTPS 로 오는 파일은 복호화해야 보입니다.
- Malware Defense 라이선스가 필요합니다. 종류로 막는 것만은 IPS 라이선스로 됩니다.
- 장비나 FMC 가 443 으로 인터넷에 나가야 물어볼 수 있습니다.

## od-fmc-users | FMC 관리자 역할 | fmc 사용자 역할 권한 administrator access admin security analyst external authentication ldap radius 로그인 1시간 | management-center-admin-76:71
System 메뉴의 Users 에서 만듭니다. 모두에게 Administrator 를 주지 않습니다.
| 역할 | 하는 일 |
| Administrator | 전부 |
| Access Admin | 접근 정책을 고침. 배포는 못 함 |
| Network Admin | 정책과 장비 설정, 배포 |
| Security Approver | 정책을 보고 배포 |
| Security Analyst | 이벤트를 보고 조사 |
| Read Only 계열 | 보기만 |
요령
- 회사 계정(LDAP, RADIUS, SSO)으로 로그인하게 하고, 장비 안의 admin 은 비상용으로 둡니다.
- 1시간 동안 안 쓰면 로그아웃됩니다. 상황판용 계정은 예외로 둘 수 있습니다.
- CLI 로 들어간 사용자는 expert 명령으로 리눅스 관리자가 될 수 있습니다. CLI 권한은 아주 적은 사람에게만 줍니다.

## od-fmc-change | FMC 변경 승인(티켓) | fmc change management 변경 관리 티켓 승인 approver workflow 결재 | management-center-device-config-76:247
정책을 고치려면 티켓을 열고, 승인을 받아야 적용되게 하는 기능입니다. 실수로 고친 것이 바로 배포되는 것을 막습니다.
| 항목 | 기본값 |
| 승인자 | 1명(5명까지) |
| 오래된 티켓 알림 | 5일 |
- System 의 Configuration 에서 Change Management 를 켭니다.
- 고친 것은 티켓이 승인될 때까지 다른 사람에게 보이지 않습니다.
- 급할 때를 위해 승인 없이 처리할 사람과 절차를 정해 둡니다.

## od-fmc-ha | FMC 이중화 | fmc high availability 이중화 management center ha 5mbps 100ms 지연 전환 | management-center-admin-76:378-379
FMC 두 대를 짝지어 한 대가 죽어도 정책 관리와 이벤트 보기를 잇습니다. 저절로 넘어가지 않고 사람이 눌러 바꿉니다.
| 조건 | 값 |
| 두 FMC 사이 포트 | 8305 |
| 회선 | 지연 100밀리초 안쪽이면 5Mbps 이상 |
- 모델과 버전, 라이선스가 같아야 합니다.
- FMC 가 죽어도 FTD 는 하던 대로 통신을 처리합니다. 정책만 못 고칩니다.
- 둘 다 스스로 주 장비라고 하는 상태(split-brain)가 되면 정책이 맞는 쪽을 골라 다시 맺습니다.
- 이중화는 백업이 아닙니다. 잘못 지운 정책은 양쪽에서 지워집니다.

## od-fmc-updates | FMC 업데이트 종류 | fmc 업데이트 종류 vdb lsp sru geodb 규칙 업데이트 주기 content update | management-center-admin-76:318
프로그램 버전과 별도로 내용물(탐지 규칙 등)을 자주 받아야 합니다.
| 이름 | 무엇 | 주기 |
| LSP / SRU | 침입 탐지 규칙(Snort 3 / Snort 2) | 매일 확인 |
| VDB | 앱과 취약점 목록 | 매주나 나올 때 |
| GeoDB | 나라별 IP | 매주 |
| URL, 보안 인텔리전스 | 주소와 나쁜 IP | 저절로 |
조심할 것
- 규칙을 받은 뒤 배포해야 장비에 들어갑니다. 예약 작업(Scheduling)으로 받고 배포하게 합니다.
- VDB 는 배포할 때 검사 엔진이 다시 켜질 수 있으니 업무가 끝난 뒤로 잡습니다.
- 직접 만든 규칙의 번호(SID)는 1000000 이상을 씁니다.

## od-fmc-schedule | FMC 예약 작업 | fmc scheduling 예약 백업 자동 업데이트 자동 배포 utc 시간 어긋남 | management-center-admin-76:585-589
System 의 Tools 에서 백업, 규칙 받기, 배포를 예약합니다.
- 시간은 UTC 로 저장하고, 만든 사람의 시간대로 보여 줍니다.
- 서머타임을 저절로 맞추지 않습니다. 해외 장비는 한 시간 어긋날 수 있습니다.
- 백업 여러 개는 30분 이상 띄웁니다.
권하는 순서: 새벽 1시 백업 → 2시 규칙 받기 → 4시 배포.

## od-fmc-health | FMC 상태 감시와 알림 | fmc health monitor 상태 경고 알림 메일 cpu 디스크 health policy | management-center-admin-76:437
System 의 Health 에서 장비마다 CPU, 메모리, 디스크, 포트, 이중화 상태를 봅니다. 기준을 넘으면 경고와 위험으로 보입니다.
- 장비를 등록하면 기본 상태 정책이 걸립니다. 기준은 정책에서 고칩니다.
- Monitor Alerts 에서 위험 상태를 메일이나 SNMP, 로그로 보내게 합니다. 처음에는 알림이 없습니다.
- FMC 가상 장비는 메모리 32GB 가 기준입니다. 줄이지 않습니다.
- 작업 중에는 장비를 제외(Exclude)해 둡니다. 끝나면 다시 켭니다.

## od-fmc-domain | FMC 도메인(관리 나누기) | fmc domain 멀티테넌시 고객사 나누기 관리 권한 분리 leaf global | management-center-admin-76:302
FMC 하나를 여러 회사나 지역으로 나눠 관리합니다. 100개까지, 2~3단계로 만듭니다.
- 장비는 맨 아래 도메인에 넣습니다.
- 위 도메인에서 만든 정책을 아래가 물려받습니다.
- 도메인을 나누면 이벤트와 객체도 나뉩니다. 처음에 어떻게 나눌지 정합니다. 나중에 합치기가 번거롭습니다.

## od-fmc-backup | FMC 와 장비 백업에 들어가는 것 | fmc backup restore 백업 종류 장비 백업 설정만 이벤트 복구 조건 비밀번호 64자 | management-center-admin-76:549
| 백업 | 들어가는 것 |
| FMC | 정책과 설정, 고르면 이벤트까지 |
| 장비(FTD) | 설정만. 늘 설정뿐임 |
- FMC 백업은 같은 모델과 같은 버전, 같은 규칙 버전(VDB)에만 되돌릴 수 있습니다.
- 백업 파일을 다른 서버로 보내게 합니다. FMC 안에만 두면 FMC 와 함께 사라집니다.
- 장비를 교체할 때는 장비 백업을 새 장비에서 되돌리면 등록과 이중화까지 이어집니다.
- 설정 내보내기(Export)는 백업이 아닙니다. 정책 하나를 다른 FMC 로 옮길 때 씁니다.

## od-fmc-events | FMC 이벤트에서 막힌 까닭 찾기 | fmc unified events connection events 통합 이벤트 검색 차단 로그 찾기 로그가 안보여 block reason | management-center-admin-76:695
Analysis > Unified Events 하나에서 접속, 침입, 파일, 악성 이벤트를 함께 봅니다.
찾는 법
1) 시간을 좁히고 출발지 IP 와 목적지 IP 를 넣습니다.
2) Action 이 Block 인 줄에서 Access Control Rule 과 Reason 을 봅니다.
3) 같은 줄을 눌러 함께 난 침입, 파일 이벤트를 봅니다.
아무것도 안 나오면
- 그 규칙의 기록(Logging)이 꺼져 있습니다. 규칙마다 켭니다. 허용은 끝날 때, 차단은 시작할 때 기록합니다.
- 맨 아래 기본 동작은 처음에 기록하지 않습니다.
- 프리필터의 Fastpath 도 따로 켜야 기록합니다.
- 실시간 보기(Go Live)는 최근 30초만 봅니다. UDP 는 120초 뒤에 기록되니 안 보일 수 있습니다.

## od-fmc-syslog | FMC 이벤트를 SIEM 으로 보내기 | fmc syslog siem 연동 이벤트 외부 전송 estreamer security analytics splunk | management-center-admin-76:730-742
| 방법 | 성격 |
| 장비가 바로 syslog | 가장 간단함. FMC 에 부담이 없음 |
| eStreamer | 자세한 정보까지. 전용 프로그램 필요 |
| 시스코 클라우드 | XDR 등과 함께 쓸 때 |
장비에서 바로 보내기
1) Devices > Platform Settings 의 Syslog 에서 서버를 적습니다.
2) 접근 정책의 Logging 탭에서 그 설정을 쓰게 합니다.
3) 규칙마다 syslog 로 보내기를 켜고 배포합니다.
조심할 것
- 처음에는 이벤트가 보이기까지 15분쯤 걸릴 수 있습니다.
- 모든 허용 접속을 보내면 양이 아주 많습니다. 차단, 침입, 파일부터 보냅니다.

## od-fmc-correlation | FMC 상관 정책(조건이 맞으면 알림) | fmc correlation policy 상관 규칙 자동 대응 remediation 차단 자동 allow list 새 장비 알림 | management-center-admin-76:1083
"새 장비가 서버 대역에 나타나면", "한 PC 가 밤에 1GB 를 올리면" 같은 조건을 정해 알림을 받거나 저절로 조치합니다. Policies > Correlation 에 있습니다.
순서
1) 상관 규칙을 만듭니다(어떤 이벤트가, 어떤 조건이면).
2) 알림(메일, syslog)이나 조치(Remediation: 라우터에서 막기, ISE 로 격리)를 만듭니다.
3) 상관 정책에 넣고 켭니다.
요령
- 알림이 쏟아지지 않게 같은 것은 정한 시간 동안 한 번만(snooze) 알리게 합니다.
- 서버 대역에 허용한 OS 와 서비스만 적은 목록(allow list)을 만들면, 벗어난 장비가 생길 때 알 수 있습니다.
- 자동 차단은 잘못 막을 수 있으니 알림으로 충분히 써 본 뒤 켭니다.

## od-fmc-discovery | FMC 네트워크 탐지 범위 | fmc network discovery 호스트 탐지 rfc1918 host limit 호스트 한도 취약점 프로필 | management-center-admin-76:977
지나가는 통신을 보고 어떤 PC 와 서버가 있고 어떤 OS 와 앱을 쓰는지 모읍니다. 침입 이벤트가 정말 위험한지(Impact) 가르는 데 씁니다.
- Policies > Network Discovery 에서 처음 값은 모든 주소입니다. 사내 대역(10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16)으로 좁힙니다.
- 안 좁히면 인터넷의 IP 까지 등록해 한도가 금방 찹니다.
- 일주일(10080분) 동안 안 보이면 지웁니다.
- 호스트마다 서버 100개, 클라이언트 16개까지 보여 줍니다.

## od-fmc-ports | FMC, FTD 가 쓰는 포트 | fmc ftd 포트 8305 443 방화벽 열어야 할 포트 관리 통신 인터넷 접속 필요 | management-center-admin-76:1156-1159
| 포트 | 누가 | 무엇 |
| TCP 8305 | FMC ↔ FTD | 관리와 이벤트. 꼭 필요 |
| TCP 443 | 관리자 → FMC | 화면 |
| TCP 443, 80 | FMC → 인터넷 | 규칙과 버전 받기, 라이선스 |
| TCP 22 | 관리자 → 둘 다 | SSH |
| UDP 123 | 둘 다 → NTP | 시각 |
| UDP 514 | FTD → 로그 서버 | 이벤트 |
- FMC 를 인터넷에 바로 내놓지 않습니다. 관리 대역에서만 접속하게 합니다.
- FMC 의 관리 포트를 바꾸면 FTD 에서도 모두 바꿔야 합니다.
