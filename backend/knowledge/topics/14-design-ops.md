# 설계, 보안 구조, 무선, 로드밸런서, 데이터센터, 자동화, 운영
# 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)". 출처가 빈 항목은 공식 문서와 대조하지 않은 일반 지식

## d-campus | 사옥 네트워크 구조(코어, 분배, 액세스) | 3계층 구조 코어 분배 액세스 2계층 collapsed core 사옥 설계 캠퍼스 |
액세스: 단말 연결, VLAN, 802.1X, PoE. 분배: 게이트웨이, 정책, 액세스 묶음. 코어: 빠르게 넘기기만 함. 건물이 하나거나 사용자가 수백 명이면 코어와 분배를 합칩니다(collapsed core).
액세스마다 코어 두 대로 업링크를 하나씩 연결합니다. 액세스끼리 줄줄이 잇지 않습니다. 중간 하나가 죽으면 뒤가 모두 끊기고 STP 도 복잡해집니다.
VLAN 은 되도록 액세스 스위치나 층 단위로 끊어 L2 범위를 작게 합니다.
서버와 사용자는 스위치부터 나누는 것이 좋습니다.

## d-branch | 지점 네트워크 표준 구성 | 지점 설계 지사 구성 표준 소규모 사무실 방화벽 스위치 ap 회선 |
작은 지점(~30명): 방화벽 겸 라우터 1대, PoE 스위치 1대, AP 1~2대, 인터넷 회선 + LTE 예비. 중간 지점: 방화벽 2대, 스위치 스택, 회선 2개.
모든 지점을 같은 모델, 같은 VLAN 번호, 같은 설정 틀로 맞추면 교체와 원격 지원이 쉽습니다. 주소만 지점 번호로 바꿉니다.
인터넷은 지점에서 바로 내보낼지, 본사를 거칠지 정합니다. 본사를 거치면 보안은 한 곳에서 하지만 회선과 지연이 늘어납니다.
현장에 IT 담당자가 없으니 원격 전원 제어, LTE 로 접속하는 예비 관리 길, 라벨과 사진을 준비합니다.

## d-wan | 본사와 지점 연결 회선 고르기 | wan 회선 비교 전용선 mpls 인터넷 vpn sd-wan 비용 선택 |
전용선, MPLS: 품질과 복구 시간을 보장하지만 비쌉니다. 인터넷 + IPsec: 싸고 빠르지만 품질 보장이 없습니다. SD-WAN: 여러 회선을 묶고 앱마다 길을 고르며 중앙에서 관리합니다.
고르는 기준: 끊기면 안 되는 업무가 있는지, 음성과 화상 사용량, 지점 수, 클라우드 사용 비중, 관리 인력.
흔한 조합: 본사와 데이터센터는 전용선, 지점은 인터넷 두 회선 + SD-WAN 이나 VPN.
회선 두 개는 통신사와 들어오는 경로(인입)가 모두 달라야 의미가 있습니다.

## d-dualisp | 인터넷 회선 이중화 방법 비교 | 인터넷 이중화 회선 두개 설계 bgp 링크 로드밸런서 failover 공인 ip 서버 |
나가는 접속만 있으면: 방화벽의 회선 감시와 자동 전환(IP SLA, SD-WAN)으로 충분합니다.
외부에 공개한 서버가 있으면: 회선마다 공인 IP 가 다르므로 1) DNS(GSLB)로 살아 있는 쪽 주소를 알려 줌 2) 자체 AS 와 대역으로 BGP 3) 클라우드나 CDN 앞단을 둠.
주의: 전환되면 기존 연결은 끊깁니다. 상대가 우리 공인 IP 를 등록해 둔 업무(금융, 협력사 VPN)는 예비 IP 도 미리 등록합니다.
분기마다 주 회선을 실제로 끊어 시험합니다.

## d-spine | 스파인 리프 구조 | spine leaf 스파인 리프 구조 장점 데이터센터 설계 ecmp east-west clos |
모든 리프(서버를 연결하는 스위치)가 모든 스파인에 연결되고, 리프끼리와 스파인끼리는 연결하지 않습니다. 어느 서버끼리도 같은 단계 수로 통신해 지연이 일정합니다.
리프와 스파인 사이는 L3 로 연결하고 여러 길을 동시에 씁니다(ECMP). STP 가 막는 링크가 없습니다. 대역폭이 모자라면 스파인을, 포트가 모자라면 리프를 더합니다.
같은 VLAN 을 여러 리프에 펼치려면 위에 VXLAN EVPN 을 얹습니다.
서버 몇 랙뿐이면 vPC 로 묶은 스위치 두 대가 더 단순합니다.

## d-evpn | EVPN 경로 종류 | evpn route type 2 3 5 뜻 mac ip vtep bgp evpn 경로 종류 | url~RFC 7432: EVPN~https://www.rfc-editor.org/rfc/rfc7432
type 1 이중 연결 구간의 빠른 전환, type 2 MAC 과 IP(호스트 위치), type 3 브로드캐스트를 받을 VTEP 목록, type 4 이중 연결된 장비끼리 서로 찾기와 대표 정하기, type 5 IP 대역(외부 경로).
같은 VLAN 통신이 안 되면 type 2 와 3 을, 다른 대역이나 외부로 안 되면 type 5 와 L3VNI 를 봅니다.
확인(Nexus): show bgp l2vpn evpn, show l2route evpn mac all, show nve peers, show nve vni.
type 2 가 없으면 원래 리프에서 MAC 을 배웠는지부터, 있는데 안 되면 route-target 과 VNI 번호를 비교합니다.

## d-oob | 관리망을 따로 두기(OOB) | oob 관리망 분리 out of band 콘솔 서버 관리 네트워크 설계 |
서비스 망이 죽어도 장비에 접속할 수 있어야 복구합니다. 관리 포트(Mgmt)와 iDRAC, iLO, 콘솔 서버를 별도 스위치와 회선(LTE 등)에 연결합니다.
작은 곳은 관리 VLAN 을 나누는 것부터 시작하고 코어와 방화벽만이라도 콘솔 서버를 둡니다.
관리망에는 점프 서버를 거쳐서만 들어가고 다단계 인증과 접속 기록을 남깁니다. 사용자 망과 인터넷에서 바로 들어올 수 없게 합니다.
관리 포트는 별도 VRF 라 NTP, 로그, SNMP 설정에도 vrf 를 적어야 합니다.

## d-dmz | DMZ 와 구역 나누기 | dmz 뜻 구역 분리 zone 웹서버 위치 방화벽 정책 설계 내부망 |
외부에 공개한 서버는 DMZ 에 둡니다. 허용 방향: 인터넷 → DMZ(필요한 포트만), 내부 → DMZ(관리 포트만), DMZ → 내부(DB 등 꼭 필요한 것만 IP 와 포트 지정), DMZ → 인터넷(업데이트 주소만).
DMZ 서버가 뚫려도 내부로 번지지 않게 하는 것이 목적이므로 DMZ → 내부 전체 허용은 의미가 없습니다.
구역 예: 외부, DMZ, 서버, 사용자, 방문자, 관리, 백업, 설비(CCTV, 출입).
같은 구역 안에서도 서버끼리 필요 없는 통신은 호스트 방화벽이나 마이크로 세그멘테이션으로 막습니다.

## d-fwrule | 방화벽 정책 잘 쓰는 법 | 방화벽 정책 정리 규칙 관리 any 허용 최소 권한 정책 순서 명명 만료일 |
출발지, 목적지, 포트를 모두 좁게 지정합니다. any 허용은 임시라도 만료일을 넣습니다.
정책마다 이름, 신청 번호, 담당자, 이유, 만료일을 적습니다. 특수한 것을 위에, 넓은 것을 아래에 두고 맨 끝은 차단과 기록입니다.
분기마다 정리: 맞은 횟수가 0인 규칙은 먼저 끄고 한 달 뒤 지웁니다. 겹치는 규칙, 퇴직자 계정, 없어진 서버 객체를 지웁니다.
나가는 방향도 제한해야 악성코드가 밖으로 연결하는 것을 막습니다. 적용 전에 시험 명령(packet-tracer, policy lookup)으로 확인합니다.

## s-kinds | 보안 장비 종류와 역할 | 방화벽 ips waf nac utm edr siem 차이 보안장비 종류 역할 비교 |
방화벽: IP, 포트, 앱으로 허용과 차단. NGFW/UTM: 방화벽 + IPS, 웹 필터, 백신, 앱 제어. IPS: 공격 패턴을 막음(IDS 는 알리기만). WAF: 웹 공격(SQL 삽입, XSS)을 막음. NAC: 허가된 단말만 망에 접속. DLP: 자료 유출. EDR: PC 와 서버 안의 이상 행동. SIEM: 여러 장비 로그를 모아 분석. 접근 제어: 서버와 DB 접속을 거쳐 가게 하고 기록.
WAF 는 웹 서버 앞, IPS 는 방화벽 안쪽, NAC 는 액세스 스위치와 함께, SIEM 은 관리망에 둡니다.
장비 수보다 기록을 실제로 보는 사람이 있는지가 더 중요합니다.

## s-ips | IPS 를 켰더니 정상 업무가 막힘 | ips 오탐 정상 차단 예외 시그니처 false positive 튜닝 탐지 모드 |
처음 2~4주는 탐지만 하고 막지 않는 모드로 두어 무엇이 걸리는지 봅니다.
막혔다는 신고가 오면: IPS 로그에서 출발지 IP 와 시각으로 시그니처 번호를 찾고, 그 시그니처 전체를 끄지 말고 해당 출발지와 목적지만 예외로 둡니다.
우리가 쓰지 않는 제품의 시그니처(예: 없는 웹 서버)는 꺼서 부하를 줄입니다.
IPS 는 암호화된 통신 안을 못 봅니다. 공개 서버라면 인증서를 넣어 복호화하거나 로드밸런서 뒤에 둡니다. 성능표의 IPS 처리량은 방화벽 처리량보다 훨씬 낮습니다.

## s-waf | 웹 방화벽(WAF) 도입과 오탐 | waf 웹방화벽 sql injection xss 403 차단 정상 요청 오탐 |
구성: 리버스 프록시(웹 앞에서 대신 받음, HTTPS 인증서 필요), 투명 모드, 클라우드 WAF(DNS 를 바꿔 거쳐 감).
오탐이 잦은 곳: 게시판 글쓰기(HTML 이 들어감), 파일 업로드, 검색창, 관리자 화면. 신고가 오면 차단 화면의 사건 번호로 규칙을 찾아 그 주소와 항목만 예외로 둡니다.
클라우드 WAF 를 쓰면 원래 서버는 WAF 대역에서 오는 접속만 받게 해야 우회되지 않습니다.
WAF 는 시간을 벌어 주는 것이고 프로그램의 취약점은 고쳐야 합니다.

## s-ddos | DDoS 종류와 대응 | 디도스 ddos 종류 syn flood 증폭 l7 공격 대응 방법 트래픽 폭주 |
회선을 채우는 공격(UDP, DNS·NTP 증폭), 장비 세션을 채우는 공격(SYN flood), 웹 서버를 지치게 하는 공격(HTTP 요청 폭주)으로 나뉩니다.
판단: 회선 사용률, 방화벽 세션 수, 웹 접속 수 가운데 무엇이 치솟는지 봅니다. 평소 그래프가 있어야 합니다.
대응: 회선이 가득 차면 통신사나 방어 서비스에 요청, SYN flood 는 SYN 쿠키와 연결 제한, HTTP 는 WAF, 속도 제한, 캐시.
미리 할 일: 통신사 비상 연락처, CDN 이나 방어 서비스 계약, 공개 서버 IP 목록. 국내 침해사고 신고는 KISA(118).

## s-zt | 제로 트러스트란 | 제로트러스트 zero trust ztna 뜻 개념 도입 순서 경계 보안 차이 | url~NIST SP 800-207: Zero Trust Architecture~https://csrc.nist.gov/pubs/sp/800/207/final
"내부망이면 믿는다"를 버리고, 어디서 접속하든 사용자와 기기를 확인한 뒤 필요한 자원 하나에만 접속을 주는 방식입니다. 제품 하나를 사서 끝나는 것이 아닙니다.
작은 회사의 순서: 1) 모든 외부 접속에 다단계 인증 2) 기기 상태 확인(관리되는 PC 만) 3) VPN 전체 접속을 앱별 접속(ZTNA)으로 4) 서버끼리 통신 제한 5) 접속 기록을 모아 이상 확인.
오래된 프로그램은 앞에 인증 프록시를 두어 적용합니다.

## s-sase | SASE, SSE, SWG, CASB 뜻 | sase sse swg casb ztna fwaas 뜻 용어 클라우드 보안 |
SASE 는 SD-WAN 과 클라우드 보안을 한 서비스로 묶은 것입니다. 보안 부분만 SSE 라고 합니다.
SWG: 웹 접속 필터. CASB: 클라우드 서비스(메일, 드라이브) 사용 통제. ZTNA: 앱별 접속. FWaaS: 클라우드에 있는 방화벽.
맞는 경우: 지점과 재택이 많고 업무가 대부분 클라우드에 있을 때. 본사 서버 중심이면 효과가 작습니다.
확인할 점: 국내 접속 지점이 있는지(지연), 국내 인증서와 금융 사이트 호환, 기록 보관 위치.

## s-mfa | VPN 과 관리자 로그인에 다단계 인증 | mfa otp 2차 인증 다단계 vpn 관리자 적용 방법 radius |
가장 먼저 걸 곳: VPN, 메일, 원격 데스크톱 게이트웨이, 방화벽과 vCenter 관리자, 클라우드 관리자.
방법: VPN 장비 → RADIUS → 인증 서버(OTP, 푸시)나 SAML 로 통합 로그인. 푸시 방식은 반복 알림에 실수로 승인하는 공격이 있어 화면 숫자를 맞추는 방식을 씁니다.
비상용 관리자 계정 하나는 따로 두고 비밀번호를 봉인해 보관합니다. 인증 서버가 죽으면 아무도 못 들어가기 때문입니다.
RADIUS 시간 제한을 60초쯤으로 늘려야 사람이 승인할 시간이 생깁니다.

## s-vuln | 네트워크 장비 취약점 관리 | 취약점 패치 cve 장비 업데이트 우선순위 cisco 권고 psirt eol 관리 |
제조사 보안 공지(Cisco PSIRT, Fortinet PSIRT, Broadcom VMSA, Palo Alto)를 메일로 받습니다. 실제 공격에 쓰인 취약점은 CISA KEV 목록에서 확인합니다.
우선순위: 인터넷에 노출된 것(방화벽, VPN, 메일) → 공격이 확인된 것 → 관리 화면 → 내부.
바로 패치하지 못하면 임시 조치: 해당 기능 끄기, 관리 접속 제한, IPS 시그니처.
장비 목록에 모델, 버전, 지원 종료일을 함께 적어 두어야 어떤 장비가 해당하는지 바로 압니다.

## s-l2attack | 내부망 L2 공격과 막는 설정 | arp 스푸핑 dhcp 스푸핑 vlan hopping mac flooding l2 공격 대응 설정 |
ARP 스푸핑(중간에서 엿봄) → DHCP snooping + Dynamic ARP Inspection. 가짜 DHCP → DHCP snooping. MAC flooding(표를 채워 허브처럼 만듦) → port-security. VLAN hopping → DTP 끄기(switchport nonegotiate), 쓰지 않는 VLAN 을 native 로, 단말 포트는 access 고정. 가짜 루트 스위치 → bpduguard, root guard. IP 도용 → IP Source Guard.
안 쓰는 포트는 shutdown 하고 쓰지 않는 VLAN 에 넣습니다.
순서: DHCP snooping 을 먼저 켜고 며칠 뒤 ARP 검사를 켭니다. 고정 IP 단말은 예외 목록이 필요합니다.

## s-logkeep | 로그를 얼마나, 어떻게 보관하나 | 로그 보관 기간 syslog 서버 접속기록 보존 감사 1년 위변조 |
장비 버퍼는 재부팅하면 사라지므로 로그 서버로 보냅니다. 최소: 방화벽 허용과 차단, VPN 접속, 관리자 로그인과 명령, DHCP 임대(누가 그 IP 를 썼는지), 인증 서버.
기간은 법과 회사 규정이 정합니다. 개인정보 처리 시스템 접속 기록처럼 법으로 정해진 것이 있으니 보안 담당에게 확인합니다. 보통 1년 이상을 잡습니다.
시각을 NTP 로 맞추고, 로그 서버는 관리자도 지울 수 없게 하거나 별도 저장소에 복사합니다.
용량 계산: 초당 건수 × 평균 크기(약 300~500바이트) × 86400 × 일수.

## w-std | 와이파이 규격 비교 | wifi 6 6e 7 5 규격 차이 802.11ax ac be 속도 2.4 5 6ghz 세대 와이파이 6랑 무선 |
Wi-Fi 4(802.11n) 2.4와 5GHz, 5(ac) 5GHz, 6(ax) 2.4와 5GHz 로 많은 단말에 강함, 6E 는 6GHz 추가, 7(be) 은 320MHz 폭과 여러 대역 동시 사용.
6GHz 는 비어 있어 빠르지만 거리가 짧고 WPA3 가 필수입니다. 단말도 지원해야 씁니다.
규격표 속도는 이론값입니다. 업무망에서 한 단말이 실제로 얻는 속도는 표의 절반 이하가 보통입니다.
AP 가 1Gbps 를 넘길 수 있으니 업링크는 2.5G 이상, 전원은 PoE+(30W)나 그 이상인지 확인합니다.

## w-design | 무선 AP 개수와 위치 정하기 | ap 몇대 필요 배치 무선 설계 site survey 커버리지 면적 회의실 몇 대 놔야 |
면적보다 사용자 수로 계산합니다. AP 하나에 동시에 쓰는 단말 30~50대를 넘기지 않습니다. 사무실은 AP 하나에 약 150~250㎡ 를 시작점으로 잡고 측정으로 고칩니다.
업무용 신호 기준: -67dBm 이상, 신호 대 잡음비 25dB 이상, 옆 AP 와 겹치는 구간 15~20%.
피할 곳: 천장 속 금속 뒤, 엘리베이터 옆, 복도 일렬 배치(방 안이 약함). 벽 재질이 콘크리트나 유리 코팅이면 더 필요합니다.
설치 전 예측 측정 → 설치 후 실제 측정(걸어 다니며 신호와 속도) → 단말이 많은 시간에 다시 확인.

## w-width | 채널 폭 20, 40, 80MHz 고르기 | 채널 폭 20mhz 40mhz 80mhz 선택 무선 속도 겹침 간섭 dfs |
넓을수록 한 단말은 빠르지만 쓸 수 있는 채널 수가 줄어 AP 끼리 겹칩니다.
2.4GHz 는 항상 20MHz(채널 1, 6, 11). 5GHz 는 AP 가 많은 사무실이면 20~40MHz, AP 가 몇 대뿐이면 80MHz. 6GHz 는 80MHz 를 시작점으로 합니다.
DFS 채널(52~144)은 레이더를 감지하면 채널을 옮겨 잠깐 끊깁니다. 공항이나 기상 레이더 근처면 로그를 보고 뺍니다.
느리다는 신고가 많은데 신호는 좋으면 채널 사용률(channel utilization)이 50%를 넘는지 봅니다.

## w-auth | 회사 무선 인증 방식 고르기 | wpa2 enterprise psk 사무실 무선 비밀번호 공유 인증 방식 선택 802.1x 무선 회사 와이파이 뭐가 좋아 |
WPA2/3-Enterprise(802.1X): 사람이나 기기마다 인증하므로 퇴사자를 막기 쉽습니다. 업무망에 씁니다.
PSK(공용 비밀번호): 간단하지만 한 명이 알리면 모두 바꿔야 합니다. 802.1X 를 못 하는 기기 전용 SSID 에만 쓰고 따로 VLAN 을 줍니다.
방문자: 별도 SSID, 인터넷만 되는 VLAN, 단말끼리 통신 차단(client isolation).
SSID 는 3~4개를 넘기지 않습니다. 많을수록 알림 신호가 전파를 차지해 느려집니다. SSID 숨기기는 보안 효과가 없습니다.

## w-roam | 이동할 때 끊기지 않게(로밍) | 로밍 802.11r 11k 11v 이동 끊김 핸드오버 빠른 로밍 스캐너 pda |
로밍은 AP 가 아니라 단말이 결정합니다. 신호가 약한데도 멀리 있는 AP 를 붙잡는 단말(sticky client)이 흔합니다.
돕는 기능: 802.11k(주변 AP 목록), 802.11v(옮기라고 권유), 802.11r(재인증 시간 단축). 오래된 단말은 802.11r 이 켜진 SSID 에 접속하지 못할 수 있어 시험한 뒤 켭니다.
낮은 속도(1, 2, 5.5, 11Mbps)를 끄면 단말이 더 빨리 옮깁니다. 출력이 너무 세면 오히려 옮기지 않습니다.
창고 PDA 나 음성은 같은 VLAN 이나 같은 컨트롤러 안에서 옮기게 설계합니다.

## l-algo | 로드밸런싱 방식 고르기 | round robin least connection 해시 알고리즘 부하분산 방식 가중치 선택 |
Round Robin: 차례대로. 서버 성능과 요청이 비슷할 때. Least Connection: 연결이 적은 서버로. 연결 시간이 들쭉날쭉할 때(DB, 파일). Weighted: 성능에 따라 비율. Source IP Hash: 같은 사람은 같은 서버로.
새로 켠 서버가 연결을 한꺼번에 받아 쓰러지지 않게 slow start(천천히 늘리기)를 씁니다.
한 서버에만 몰리면: 고정(persistence) 설정, 통신사나 회사 NAT 로 많은 사람이 IP 하나로 보이는 경우, 가중치를 확인합니다.

## l-persist | 로그인이 자꾸 풀림(세션 유지) | persistence sticky 세션 유지 로그인 풀림 장바구니 사라짐 쿠키 고정 로드밸런서 |
서버가 로그인 정보를 자기 메모리에 두면 다른 서버로 가는 순간 풀립니다.
방법: 쿠키 방식(HTTP 에 가장 정확), 출발지 IP 방식(간단하지만 NAT 뒤 사용자가 몰림). 유지 시간은 프로그램의 로그인 유지 시간보다 길게 합니다.
근본 해결은 로그인 정보를 공용 저장소(Redis, DB)에 두어 어느 서버로 가도 되게 하는 것입니다.
서버 점검 때는 그 서버를 drain(새 연결만 막기)으로 두고 기존 사용자가 빠지기를 기다립니다.

## l-mode | 로드밸런서 구성: One-arm, SNAT, DSR | one-arm two-arm snat dsr 직접 응답 로드밸런서 구성 비대칭 서버 게이트웨이 | url~HAProxy: Load balancing FAQ~https://www.haproxy.com/blog/loadbalancing-faq
서버의 응답이 로드밸런서로 돌아와야 합니다. 방법 1) 서버의 게이트웨이를 로드밸런서로 2) SNAT 로 출발지를 로드밸런서 주소로 바꿈(서버 설정이 필요 없지만 실제 접속자 IP 가 안 보임).
DSR: 응답이 로드밸런서를 거치지 않고 바로 나감. 영상처럼 응답이 큰 경우. 서버 loopback 에 가상 IP 를 두고 ARP 에 답하지 않게 해야 합니다.
증상: 가상 IP 로는 안 되고 서버로 직접은 되면 돌아오는 길 문제일 가능성이 큽니다. 같은 대역의 서버에서 가상 IP 로 접속할 때도 SNAT 가 필요합니다.

## l-ssl | 로드밸런서에서 HTTPS 처리 | ssl offload termination 브리지 인증서 로드밸런서 리다이렉트 반복 https |
Offload: 로드밸런서에서 풀고 서버에는 HTTP. 서버 부담이 줄고 인증서를 한 곳에서 관리합니다. Bridge: 풀어서 보고 다시 암호화. Passthrough: 풀지 않고 넘김(L4, 내용을 볼 수 없음).
Offload 뒤에 화면이 계속 다시 열리면(리다이렉트 반복) 서버가 자신을 HTTP 로 여기고 HTTPS 로 보내는 것입니다. X-Forwarded-Proto: https 헤더를 넘기고 서버가 그것을 보게 합니다.
중간 인증서까지 넣었는지, 만료일 알림이 있는지 확인합니다.

## l-gslb | GSLB 로 센터 이중화 | gslb dns 로드밸런싱 재해복구 dr 센터 이중화 지역 전환 ttl |
DNS 가 살아 있는 센터의 주소를 알려 주는 방식입니다. 가까운 곳, 비율, 주와 예비로 나눌 수 있습니다.
TTL 을 짧게(30~60초) 하지만, TTL 을 무시하고 오래 기억하는 통신사 DNS 와 프로그램이 있어 전부 바로 넘어가지는 않습니다.
주소만 넘어간다고 서비스가 되지 않습니다. DB 복제, 파일, 인증, 방화벽 정책이 예비 센터에 준비돼 있어야 합니다.
상태 확인은 포트가 아니라 실제 화면이나 상태 주소로 합니다. 일 년에 한 번 이상 실제로 전환해 봅니다.

## l-f5 | F5 BIG-IP 기본 확인 | f5 big-ip pool virtual server 상태 tmsh 노드 다운 vip 확인 이중화 |
구조: Virtual Server(가상 IP) → Pool(서버 묶음) → Pool Member(서버와 포트). 색: 초록 정상, 빨강 헬스체크 실패, 파랑 검사 없음, 검정 관리자가 끔.
확인: tmsh show ltm virtual <이름>, tmsh show ltm pool <이름> members, 연결 목록 tmsh show sys connection cs-server-addr <VIP>, 이중화 tmsh show cm sync-status.
설정 저장: tmsh save sys config. 이중화면 Device Group 으로 동기화해야 예비 장비에 반영됩니다. 방향(어느 장비에서 어느 쪽으로)을 확인하고 누릅니다.
서버로 헬스체크가 되는지 장비의 bash 에서 curl 로 직접 봅니다.

## a-why | 네트워크 자동화 어디서부터 | 네트워크 자동화 시작 ansible python 배우기 순서 무엇부터 자동화 대상 |
읽기부터 시작합니다. 1) 설정 백업 2) 버전, 시리얼, 포트 상태 모으기 3) 표준과 다른 설정 찾기 4) 공통 설정(NTP, 로그 서버) 배포 5) 새 지점 설정 만들기.
도구: 간단한 작업은 Python + Netmiko, 여러 대에 같은 설정은 Ansible, API 가 있는 장비는 RESTCONF 나 제조사 SDK.
원칙: 시험 장비 → 한 대 → 일부 → 전체. 적용 전후 비교와 되돌리기를 함께 만듭니다. 비밀번호를 코드에 적지 않습니다.
실수하면 한 번에 전부 망가지므로 동시에 바꾸는 대수를 제한합니다.

## a-netmiko | Python Netmiko 로 여러 장비 백업 | netmiko python 설정 백업 스크립트 예시 여러대 show running-config 파이썬 |
from netmiko import ConnectHandler
import os, datetime
for ip in open("hosts.txt").read().split():
    try:
        c = ConnectHandler(device_type="cisco_ios", host=ip, username=os.environ["NET_USER"], password=os.environ["NET_PW"])
        out = c.send_command("show running-config", read_timeout=60)
        open(f"{ip}_{datetime.date.today()}.txt", "w", encoding="utf-8").write(out)
        c.disconnect()
    except Exception as e:
        print(ip, type(e).__name__)
NX-OS 는 cisco_nxos, ASA 는 cisco_asa, Juniper 는 juniper_junos. 설정을 넣을 때는 send_config_set([...]) 뒤 save_config().

## a-ansible | Ansible 로 스위치 설정 배포 | ansible 네트워크 playbook 예시 ios_config inventory network_cli check diff | url~Ansible: Run your first network command and playbook~https://docs.ansible.com/ansible/latest/network/getting_started/first_playbook.html
장비에 프로그램을 설치하지 않고 SSH 로 접속합니다. 목록 변수: ansible_connection=ansible.netcommon.network_cli, ansible_network_os=cisco.ios.ios.
- hosts: access
  gather_facts: false
  serial: 5
  tasks:
    - cisco.ios.ios_config:
        lines:
          - ntp server 10.10.99.1
        backup: true
        save_when: modified
먼저 ansible-playbook ntp.yml --check --diff 로 무엇이 바뀌는지 봅니다. serial 은 한 번에 바꿀 대수입니다. 비밀번호는 ansible-vault 로 암호화합니다.

## a-restconf | NETCONF, RESTCONF, YANG | restconf netconf yang api 설정 차이 830 json 장비 api 사용법 | url~RFC 8040: RESTCONF~https://www.rfc-editor.org/rfc/rfc8040
YANG 은 설정과 상태의 구조를 적은 틀, NETCONF 는 SSH(TCP 830)와 XML, RESTCONF 는 HTTPS 와 JSON 으로 그것을 읽고 쓰는 방법입니다.
IOS XE 켜기: ip http secure-server, restconf. 로컬 계정(권한 15)이나 AAA 가 필요합니다.
읽기 예: curl -k -u <계정> -H "Accept: application/yang-data+json" https://<IP>/restconf/data/ietf-interfaces:interfaces
GET 읽기, POST 만들기, PATCH 일부 고치기, PUT 통째로 바꾸기, DELETE 지우기. PUT 은 적지 않은 값이 지워지므로 PATCH 를 먼저 씁니다. 관리망에서만 열어 둡니다.

## a-git | 네트워크 설정을 Git 으로 관리 | git 설정 버전관리 변경 이력 oxidized rancid 비교 설정 백업 자동 |
장비 설정을 매일 모아 Git 에 넣으면 누가 언제 무엇을 바꿨는지 줄 단위로 비교됩니다. 이 일을 해 주는 도구로 Oxidized 와 RANCID 가 있습니다.
기본 흐름: git pull → 수정 → git diff → git commit -m "BR1 VLAN 30 추가" → git push. 되돌리기: git revert <커밋>.
설정에는 비밀번호, 커뮤니티, 키가 들어 있습니다. 공개 저장소에 올리지 않고, 사내 저장소라도 비밀 값을 지운 뒤 넣습니다. 실수로 올렸으면 지우는 것으로 끝내지 말고 비밀번호를 바꿉니다.

## a-template | 설정 틀(Jinja2)로 지점 설정 찍어내기 | jinja2 템플릿 설정 자동 생성 지점 설정 변수 csv 대량 |
바뀌는 값만 표로 두고 틀에 넣어 만듭니다.
hostname BR{{ id }}-SW1
{% for v in vlans %}
interface Vlan{{ v.id }}
 ip address 10.{{ id }}.{{ v.id }}.1 255.255.255.0
{% endfor %}
Python: Template(open("sw.j2").read()).render(id=21, vlans=[{"id":10},{"id":20}])
손으로 옮겨 적다 틀리는 일이 없어지고 모든 지점이 같은 모양이 됩니다. 만든 결과를 사람이 한 번 읽고 시험 장비에 먼저 넣습니다.

## a-parse | show 출력에서 필요한 값만 뽑기 | textfsm genie 정규식 파싱 include section begin 필터 show 출력 정리 |
장비에서: show run | include ntp, | section router ospf, | begin line vty, | exclude unassigned, | count. 여러 말은 show interfaces | include is up|CRC.
포트마다 요약: show interfaces | include line protocol|errors|rate.
Python: send_command("show ip interface brief", use_textfsm=True) 를 쓰면 표가 목록으로 바뀝니다. NX-OS 는 명령 뒤에 | json 을 붙이면 됩니다.
많은 출력을 끊지 않고 보려면 terminal length 0(끝나면 24로), ASA 는 terminal pager 0.

## m-tools | 감시 도구 고르기 | zabbix prometheus grafana prtg librenms nagios 비교 모니터링 도구 선택 무료 툴 뭐 쓰는 게 좋아 |
Zabbix: 장비, 서버, 알람을 한 번에, 무료. LibreNMS: 네트워크 장비 자동 발견이 쉬움, 무료. Prometheus + Grafana: 서버와 컨테이너, 예쁜 그래프. PRTG: 설치가 쉽고 센서 수로 과금. 제조사 도구(Catalyst Center 등): 그 제조사 장비에 깊음.
시작할 항목: 살아 있는지, 포트 상태와 사용률, 오류, CPU, 메모리, 온도, 이중화 상태, 회선 지연과 손실.
로그는 따로 모읍니다(Graylog, ELK, Wazuh). 트래픽 내용은 NetFlow 수집기(ntopng 등)를 씁니다.
감시 서버가 죽었는지 알려 주는 것도 하나 있어야 합니다.

## m-capacity | 회선 증설 시점 판단 | 회선 증설 기준 용량 계획 사용률 95 퍼센타일 언제 늘려야 대역폭 산정 |
평균이 아니라 업무 시간의 95번째 백분위로 봅니다. 70%를 넘는 날이 이어지면 증설을 준비합니다. 5분 평균은 순간 몰림을 숨기므로 드롭 수도 함께 봅니다.
늘리기 전에 누가 쓰는지 NetFlow 로 확인합니다. 백업, 업데이트, 영상이면 시간대를 옮기거나 제한하는 것이 먼저입니다.
어림값: 사무직 한 명 2~5Mbps, 화상회의 한 명 3~4Mbps, IP 전화 한 통화 약 100kbps.
이중 회선은 한쪽이 전체를 감당할 수 있어야 하므로 각각 50%를 넘기지 않습니다.

## m-sla | 가용성, MTTR, SLA 숫자 이해 | sla 99.9 가용성 다운타임 계산 mttr mtbf rto rpo 뜻 |
1년 동안 멈출 수 있는 시간: 99% 약 3.65일, 99.9% 약 8.8시간, 99.99% 약 53분, 99.999% 약 5분.
직렬로 이어진 것은 곱합니다. 99.9% 짜리 셋이 이어지면 약 99.7%. 이중화하면 1 - (고장 확률의 곱)으로 크게 올라가지만 함께 고장 나는 원인(전원, 같은 관로)이 있으면 소용없습니다.
MTTR 평균 복구 시간, MTBF 평균 고장 간격, RTO 복구 목표 시간, RPO 잃어도 되는 자료의 시간.
통신사 SLA 는 멈춘 만큼 요금을 깎아 줄 뿐 업무 손해를 물어 주지 않습니다.

## m-incident | 장애 대응할 때 역할과 보고 | 장애 보고서 작성 장애 대응 절차 보고 역할 원인 재발방지 5why 타임라인 |
역할을 나눕니다: 지휘(결정), 조치, 기록과 알림. 조치하는 사람에게 계속 묻지 않습니다. 첫 알림은 원인을 몰라도 15분 안에 보냅니다: 무엇이 안 되는지, 영향 범위, 다음 알림 시각.
먼저 복구하고 원인은 나중에 찾습니다. 재부팅하기 전에 로그와 상태를 저장합니다.
보고서: 발생과 감지, 복구 시각, 영향(사용자 수, 업무), 시간순 조치, 직접 원인과 근본 원인, 재발 방지(담당자와 날짜).
사람을 탓하지 않고 왜 막지 못했는지를 적습니다. 다음에 더 빨리 알려면 무엇이 필요했는지도 적습니다.

## m-doc | 꼭 있어야 하는 네트워크 문서 | 네트워크 문서화 구성도 작성 물리 논리 구성도 자산 대장 인수인계 문서 목록 |
1) 물리 구성도(장비, 포트, 케이블, 회선 번호) 2) 논리 구성도(VLAN, 대역, 라우팅, 구역) 3) IP 대장 4) 장비 목록(모델, 시리얼, OS, 관리 IP, 보증 기간) 5) 회선 목록(통신사, 번호, 고객센터) 6) 방화벽 정책 목록과 이유 7) 비상 연락처 8) 장애 때 절차 9) 설정 백업 위치.
구성도는 한 장에 다 담지 말고 물리와 논리를 나눕니다. 날짜와 버전을 적습니다.
변경 작업의 마지막 단계에 문서 고치기를 넣어야 유지됩니다. 비밀번호는 문서가 아니라 비밀번호 관리 도구에 둡니다.

## m-eol | 장비 지원 종료(EOL) 확인과 교체 계획 | eol eos 지원 종료 단종 장비 교체 주기 end of life 확인 방법 |
End of Sale(판매 종료) → End of SW Maintenance(버그 수정 종료) → Last Date of Support(지원 완전 종료). 보안 패치가 끊기는 날짜가 가장 중요합니다.
제조사 사이트에서 모델 이름과 End-of-Life 로 찾습니다. 장비 목록에 날짜를 적고 1년 전부터 예산을 잡습니다.
교체 순서: 인터넷에 노출된 장비 → 코어 → 나머지. 스위치는 보통 7~10년, 방화벽은 5년쯤을 봅니다.
중고나 예비 장비로 버틸 때는 외부 접속이 없는 곳에만 씁니다.

## m-cutover | 장비나 망을 통째로 바꾸는 이전 작업 | 망 이전 컷오버 전산실 이전 코어 교체 절차 병행 운영 순서 |
가능하면 새 망을 옆에 세우고 두 망을 이은 뒤 VLAN 이나 층 단위로 조금씩 옮깁니다. 한 번에 바꾸면 되돌리기 어렵습니다.
게이트웨이를 옮길 때: 새 장비 SVI 를 shutdown 상태로 준비 → 옛 장비 SVI 를 내림 → 새 장비를 켬 → 같은 가상 MAC 이 아니면 단말의 ARP 가 갱신될 때까지 잠깐 끊김(보통 몇 초~몇 분).
준비: 실제와 같은 시험, 단계별 시각과 담당, 각 단계의 확인 항목과 되돌리는 기준, 제조사와 통신사 대기 요청.
끝난 뒤 하루는 현장에 있고, 옛 장비는 1~2주 뒤에 치웁니다.

## m-lab | 집에서 네트워크 실습하기 | 실습 환경 gns3 pnetlab eve-ng cml packet tracer 공부 자격증 ccna 신입 |
Packet Tracer: 무료, 기본 명령과 CCNA. GNS3, EVE-NG, PNETLab: 실제 장비 이미지를 돌림(이미지는 정식으로 받은 것만). Cisco CML: 공식 이미지가 들어 있는 유료 제품이며 노드 수가 제한된 무료판도 있습니다.
중고 스위치 두 대만 있어도 VLAN, 트렁크, STP, 채널, SPAN 을 몸으로 익힐 수 있습니다.
좋은 연습: 일부러 고장 내고(MTU 다르게, 트렁크 VLAN 빼기) show 명령만으로 원인을 찾습니다. 과정을 글로 남기면 포트폴리오가 됩니다.
PC 메모리는 16GB 이상, NX-OS 나 vCenter 까지면 32GB 이상을 권합니다.

## m-newbie | 신입 네트워크 엔지니어가 먼저 익힐 것 | 신입 엔지니어 공부 순서 로드맵 면접 준비 기본기 무엇부터 |
1) 기본: IP 와 서브넷 계산, ARP, DHCP, DNS, TCP 연결 과정을 말로 설명하기 2) 스위치: VLAN, 트렁크, STP, 채널 3) 라우팅: 정적, OSPF, 기본 BGP 4) 보안: ACL, NAT, 방화벽 정책, IPsec 5) 서버: 리눅스 기본 명령, 가상화 6) 도구: Wireshark, SSH, 엑셀로 IP 대장.
현장에서 바로 필요한 것: 콘솔 연결, 설정 백업과 복원, OS 업그레이드, 케이블과 랙 작업, 작업 계획서.
면접에서는 외운 정의보다 "이런 증상에 이 순서로 확인했다"는 경험이 힘이 됩니다.

## t-console | 콘솔 케이블로 장비 접속 | 콘솔 접속 9600 putty 시리얼 com 포트 usb 콘솔 화면 안나옴 깨짐 설정값 연결했는데 화면에 아무것도 안 나와 |
속도 9600, 데이터 8, 패리티 없음, 정지 1, 흐름 제어 없음. PuTTY 에서 Serial, COM 번호는 장치 관리자에서 봅니다. USB 콘솔은 드라이버가 필요할 수 있습니다.
화면이 안 나오면: Enter 를 여러 번, COM 번호, 케이블, 흐름 제어 끄기. 글자가 깨지면 속도가 다른 것이라 115200 등으로 바꿔 봅니다.
부팅 중 끼어들기(비밀번호 복구)는 Break 키가 필요합니다. PuTTY 는 화면 메뉴의 Special Command → Break.
현장에 나갈 때 USB-RJ45 콘솔 케이블과 미니 USB, USB-C 케이블을 함께 챙깁니다.

## t-copy | 장비로 파일 옮기기(TFTP, SCP, USB) | ios 이미지 복사 tftp scp ftp usb copy 파일 전송 느림 md5 검증 |
USB 가 가장 빠르고 쉽습니다: copy usbflash0:<파일> flash:. 네트워크: copy scp: flash: 또는 copy http: flash:. TFTP 는 느리고 큰 파일에서 실패가 잦습니다.
복사 전: dir flash: 여유 용량. 복사 후: verify /md5 flash:<파일> 을 제조사 사이트 값과 비교합니다. 깨진 이미지로 재부팅하면 장비가 올라오지 않습니다.
SCP 가 느리면 ip ssh window-size 131072, ip tcp window-size 를 늘립니다. 장비를 SCP 서버로 쓰려면 ip scp server enable.
설정 백업: copy running-config scp:.

## t-iosmode | Cisco 명령 줄 기본과 단축키 | cisco cli 모드 enable configure terminal 단축키 tab 물음표 저장 write memory 기본 |
> 사용자 모드, # 관리자 모드(enable), (config)# 설정 모드(configure terminal), (config-if)# 인터페이스. exit 는 한 단계, end 나 Ctrl+Z 는 관리자 모드로.
? 다음에 쓸 수 있는 말, Tab 자동 완성, 위 화살표 이전 명령, Ctrl+A 줄 처음, Ctrl+Shift+6 멈춘 명령 끊기.
설정 모드에서 show 를 쓰려면 앞에 do. 지우기는 같은 명령 앞에 no. 초기값으로 돌리기는 default interface <포트>.
저장: write memory 또는 copy running-config startup-config. 저장하지 않으면 재부팅 때 사라집니다. 비교: show archive config differences nvram:startup-config system:running-config.

## t-iperf | iperf3 로 속도와 손실 재기 | iperf3 사용법 속도 측정 udp 손실 지터 옵션 대역폭 테스트 |
서버: iperf3 -s. 클라이언트: iperf3 -c <IP> -t 30. 반대 방향 -R, 여러 연결 -P 8, UDP 와 속도 지정 -u -b 50M(손실과 지터가 나옴).
TCP 결과의 Retr 가 많으면 손실이 있는 것입니다. 한 연결은 느리고 -P 8 의 합은 빠르면 TCP 창과 지연 문제입니다.
PC 성능과 백신이 한계가 될 수 있으니 먼저 두 PC 를 직접 연결해 기준을 잽니다. 포트 5201 을 방화벽에서 엽니다.
업무 시간에 최대 속도로 재면 다른 사람이 느려집니다. 시간을 정하고 -b 로 제한합니다.

## t-nmap | nmap 으로 열린 포트 확인 | nmap 사용법 포트 스캔 open closed filtered 뜻 결과 장비 찾기 | url~Nmap: Port Scanning Basics~https://nmap.org/book/man-port-scanning-basics.html
nmap -sn 10.10.20.0/24 는 켜진 장비 찾기, nmap -p 22,80,443 <IP> 는 특정 포트, nmap -sV <IP> 는 프로그램과 버전.
open 은 프로그램이 받고 있음, closed 는 도달했지만 받는 프로그램이 없음, filtered 는 중간(방화벽)에서 막혀 알 수 없음, open|filtered 는 답이 없어 구분 못 함(UDP 에서 흔함).
방화벽 작업 전후에 같은 명령을 돌려 비교하면 정책 확인에 좋습니다.
허락받은 우리 회사 망에만 씁니다. 다른 곳을 훑으면 법적 문제가 될 수 있고, 오래된 설비 장비는 스캔만으로 멈추기도 합니다.

## t-mtr | 구간별 손실 보기(mtr, WinMTR) | mtr winmtr pathping 구간 손실 지연 측정 해외 느림 결과 보는법 |
윈도우는 WinMTR 이나 pathping, 리눅스는 mtr -rwc 100 <IP>. 100번 이상 보냅니다.
보는 법: 중간 한 곳에서만 손실이 나오고 그 뒤가 0%면 그 장비가 ping 응답을 뒤로 미룬 것이라 무시합니다. 어느 지점부터 끝까지 손실이 이어지면 그 구간이 문제입니다.
지연도 마찬가지로 한 곳만 높으면 무시하고, 거기서부터 계속 높아지면 의미가 있습니다. 해외로 나가면 150ms 이상은 정상일 수 있습니다.
가는 길만 보이므로 반대쪽에서도 재서 함께 비교합니다.

## t-sshtunnel | SSH 터널로 내부 화면 접속 | ssh 터널 포트 포워딩 점프 서버 proxyjump -L 내부 웹 접속 |
점프 서버를 거쳐 내부 웹 화면 보기: ssh -L 8443:10.10.99.5:443 <계정>@<점프서버> 뒤 브라우저에서 https://localhost:8443.
한 번에 거쳐 가기: ssh -J <계정>@<점프서버> admin@10.10.99.5. 여러 곳을 볼 때는 ssh -D 1080 으로 SOCKS 프록시를 만들고 브라우저에 지정합니다.
자주 쓰면 ~/.ssh/config 에 Host, HostName, ProxyJump 를 적습니다.
회사 규정을 확인하고 씁니다. 방화벽을 우회하는 용도로 몰래 쓰면 보안 위반입니다. 서버에서 막으려면 AllowTcpForwarding no.

## h-rj45 | 랜 케이블 만들기와 시험 | 랜선 제작 t568b 순서 rj45 색 배열 크로스 케이블 테스터 압착 |
T568B 순서: 흰주황, 주황, 흰초록, 파랑, 흰파랑, 초록, 흰갈색, 갈색. 양쪽을 같은 순서로 하면 됩니다. 요즘 장비는 자동으로 맞춰 크로스 케이블이 필요 없습니다.
꼬임은 끝에서 13mm 안쪽까지만 풉니다. 100m(고정 구간 90m + 패치 10m)를 넘지 않습니다.
100M 는 두 쌍, 1G 이상은 네 쌍을 모두 씁니다. 그래서 한 쌍이 끊기면 1G 가 안 되고 100M 로 연결됩니다.
전원선과 20~30cm 이상 띄우고, 벽 속과 천장에는 단선, 패치에는 연선을 씁니다.

## h-fiber | 광 케이블 커넥터와 배선 | 광케이블 lc sc mpo 종류 싱글모드 멀티모드 색 극성 패치 청소 40g 100g |
커넥터: LC(작은 네모, 요즘 대부분), SC(큰 네모), MPO/MTP(여러 가닥, 40G, 100G). 색: 노랑 단일모드, 하늘색 OM3·OM4, 주황 OM1·OM2, 연두 OM5.
송신과 수신이 엇갈려야 합니다. 링크가 안 올라오면 한쪽 LC 두 가닥을 서로 바꿔 봅니다. MPO 는 극성(A, B, C) 종류를 맞춥니다.
40G, 100G 한 포트를 10G, 25G 네 개로 나누는 브레이크아웃 케이블이 있습니다. 스위치에서 포트를 나누는 설정이 필요합니다.
먼지가 고장의 가장 흔한 원인이므로 꽂기 전에 청소하고, 안 쓰는 끝에는 뚜껑을 씌웁니다.

## h-rack | 랙 설치와 배선 정리 | 랙 설치 순서 배선 정리 무게 전원 이중화 앞뒤 공기 흐름 라벨 |
무거운 것(UPS, 스토리지, 서버)은 아래, 스위치와 패치 패널은 위에 둡니다. 랙을 고정한 뒤 장비를 올리고 무거운 장비는 두 사람이 듭니다.
공기 방향을 맞춥니다: 앞에서 들어와 뒤로. 스위치는 방향이 반대인 모델이 있어 주문할 때 확인합니다. 빈칸은 막음판으로 가려 더운 공기가 돌아 들어오지 않게 합니다.
전원 두 개는 서로 다른 PDU 에 꽂습니다. 통신선과 전원선은 랙 양쪽으로 나눕니다.
케이블 양 끝에 라벨(출발 장비, 포트 → 도착 장비, 포트). 정리 후 사진을 찍어 문서에 넣습니다.

## h-poe | PoE 규격과 전력 계산 | poe poe+ poe++ 규격 802.3af at bt 와트 15 30 60 90 전력 예산 계산 |
802.3af(PoE) 포트당 15.4W, at(PoE+) 30W, bt(PoE++) 60W 와 90W. 단말에 닿는 전력은 케이블 손실로 조금 줄어듭니다(12.95W, 25.5W, 51W, 71W).
어림값: IP 전화 5~10W, 고정 카메라 8~13W, 회전 카메라 25W 이상, Wi-Fi 6 AP 20~30W, Wi-Fi 7 AP 는 그 이상.
포트 합이 아니라 스위치의 전체 PoE 예산을 봅니다. 48포트가 PoE+ 를 지원해도 전원이 740W 면 30W 단말은 24대까지입니다.
확인: show power inline. 전원 하나가 고장 났을 때 예산이 줄어드는 것도 계산합니다.

## cl-vpc | AWS 네트워크 구성 요소 | aws vpc 구성요소 서브넷 igw nat tgw peering direct connect 개념 | url~AWS: How Amazon VPC works~https://docs.aws.amazon.com/vpc/latest/userguide/how-it-works.html
VPC: 계정 안의 가상 네트워크(주소 대역을 정함). 서브넷: 그 안의 대역. 라우팅 테이블: 서브넷에서 나가는 길. 인터넷 게이트웨이로 가는 길이 있으면 공인 서브넷입니다.
NAT 게이트웨이: 사설 서브넷이 밖으로만 나감. 피어링: VPC 두 개를 직접 연결(건너가지 못함). Transit Gateway: 여러 VPC 와 VPN, Direct Connect 를 한곳에 모으는 라우터. Site-to-Site VPN: 터널 두 개. Direct Connect: 전용 회선.
VPC 가 서너 개를 넘으면 피어링보다 Transit Gateway 가 관리하기 쉽습니다.
주소는 사내, 다른 VPC 와 겹치지 않게 처음에 정합니다. 나중에 바꾸기 어렵습니다.

## cl-azure | Azure 네트워크 구성 요소 | azure vnet nsg expressroute 피어링 udr 개념 애저 네트워크 | url~Microsoft Learn: Azure Virtual Network overview~https://learn.microsoft.com/en-us/azure/virtual-network/virtual-networks-overview
VNet(AWS 의 VPC), 서브넷, NSG(출발지, 목적지, 포트로 허용과 차단), 경로 테이블(UDR, 기본 길을 바꿈), 피어링(VNet 끼리), VPN 게이트웨이(사이트 간, 개인), ExpressRoute(전용 회선, 인터넷을 거치지 않음).
AWS 와 다른 점: 서브넷이 여러 가용 영역에 걸치고, 서브넷끼리는 기본으로 통신되며, NSG 를 서브넷과 네트워크 카드 양쪽에 걸 수 있어 둘 다 확인해야 합니다.
중앙 방화벽을 두려면 UDR 로 0.0.0.0/0 을 방화벽 주소로 보냅니다. 돌아오는 길도 방화벽을 지나게 해야 비대칭이 안 생깁니다.

## cl-hybrid | 사내망과 클라우드를 함께 쓸 때 | 하이브리드 클라우드 연결 사내망 dns 대역 겹침 전용선 vpn 설계 주의 |
미리 정할 것: 주소가 겹치지 않는지, 인터넷을 어디로 내보낼지, 사내와 클라우드 이름을 서로 찾는 방법(DNS 조건부 전달), 방화벽 정책을 누가 관리하는지.
시작은 VPN(터널 두 개, BGP)이고 트래픽이 많거나 지연이 중요하면 전용선으로 바꾸며 VPN 은 예비로 남깁니다. 전용선도 기본으로 암호화되지 않습니다.
클라우드에서 나가는 데이터는 요금이 붙습니다. 백업과 복제 방향을 정할 때 계산합니다.
클라우드에서는 브로드캐스트와 멀티캐스트가 안 되거나 제한되고, 가상 IP 를 GARP 로 옮기는 이중화 방식은 그대로 쓸 수 없습니다.
