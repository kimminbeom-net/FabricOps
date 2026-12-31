# 공식 문서에서 확인한 Catalyst 9800 (17.15)과 권장 설정. 문장은 모두 직접 쓴 것이고, 근거로 문서 이름과 쪽만 적음

## ow-sitetag | 9800 사이트 태그 나누는 법 | 9800 site tag 사이트 태그 나누기 ap 몇 대 wncd 부하 분산 default-site-tag 로밍 | b_wl_17_15_cg:1056-1059
같은 건물에서 돌아다니며 쓰는 AP 끼리 한 사이트 태그로 묶습니다. 컨트롤러는 태그 단위로 일을 CPU 에 나누므로 모두 기본 태그에 두면 한쪽만 바쁩니다.
요령
- 기본 태그(default-site-tag)에 AP 를 다 두지 않습니다.
- 건물이나 층 묶음마다 태그 하나. 로밍이 일어나는 곳을 두 태그로 자르지 않습니다.
- FlexConnect 지점은 빠른 로밍이 필요하면 태그 하나에 100대까지입니다.
- 지점은 지점마다 태그를 따로 만듭니다.
show wireless loadbalance tag affinity :: 태그가 어느 프로세스에 갔는지
show ap tag summary :: AP 마다 붙은 태그
조심할 것
- 태그를 바꾸면 그 AP 가 컨트롤러에 다시 붙습니다. 잠깐 끊깁니다.

## ow-wmi | 9800 관리 인터페이스(WMI) | 9800 wireless management interface wmi 관리 인터페이스 vlan loopback ap 접속 ip 바꾸기 | b_wl_17_15_cg:172
AP 가 컨트롤러를 찾아오는 IP 입니다. 장비에 딱 하나만 둡니다. 보통 VLAN 인터페이스로 만듭니다.
interface Vlan99 :: 관리 VLAN
 ip address 10.1.99.40 255.255.255.0 :: 컨트롤러 IP
wireless management interface Vlan99 :: 이 IP 를 무선 관리용으로
show wireless interface summary :: 지금 쓰는 인터페이스
조심할 것
- 직접 포트에 IP 를 넣는 방식(L3 포트)은 클라우드에 설치할 때만 씁니다.
- 클라우드나 가상(9800-CL)은 자체 인증서를 만들어야 AP 가 붙습니다.
- IP 를 바꾸면 AP 의 찾아가는 방법(DHCP 옵션 43, DNS)도 함께 고칩니다.

## ow-cert | 9800-CL 에 AP 가 안 붙음(인증서) | 9800-cl 자체 서명 인증서 self-signed trustpoint wmi ap 조인 안됨 가상 컨트롤러 ssc | b_wl_17_15_cg:1608
실제 장비에는 공장에서 넣은 인증서가 있지만, 가상 장비(9800-CL)에는 없습니다. 만들어 줘야 AP 가 암호화해 붙습니다.
wireless config vwlc-ssc key-size 2048 signature-algo sha256 password 0 <비밀번호> :: 인증서를 만들고 관리 인터페이스에 붙임(가상 장비 전용)
show wireless management trustpoint :: Certificate Info 가 Available 이고 이름이 보여야 함
조심할 것
- 시각이 틀리면 만든 인증서가 아직 유효하지 않은 것으로 나옵니다. NTP 를 먼저 맞춥니다.
- 이중화를 맺은 뒤에는 두 장비가 같은 인증서를 씁니다.

## ow-apprime | AP 가 붙을 컨트롤러 정하기 | ap primary secondary tertiary controller 우선 컨트롤러 priming ap 이동 다른 wlc fallback | b_wl_17_15_cg:454-457
AP 마다 첫째, 둘째, 셋째 컨트롤러를 적어 두면 첫째가 죽었을 때 둘째로 갑니다.
ap name AP-3F-01 controller primary WLC-1 10.1.99.40 :: 첫째 컨트롤러
ap name AP-3F-01 controller secondary WLC-2 10.1.99.41 :: 둘째
show ap config general :: 적힌 값
한꺼번에 넣기
- 정규식으로 AP 이름을 골라 같은 값을 넣는 프라이밍 프로필(priming profile)을 씁니다. 128개까지 만듭니다.
조심할 것
- 이름은 컨트롤러의 호스트 이름과 글자까지 같아야 합니다.
- 첫째가 살아나면 돌아갈지(fallback)를 정합니다. 업무 시간에 다시 옮겨 가면 끊깁니다.

## ow-ports | 무선 컨트롤러와 AP 사이 포트 | capwap 포트 5246 5247 ap wlc 방화벽 열 포트 mobility 16666 16667 | b_wl_17_15_cg:441-1785
| 포트 | 무엇 |
| UDP 5246 | AP 제어(CAPWAP control) |
| UDP 5247 | AP 데이터 |
| UDP 16666, 16667 | 컨트롤러끼리(모빌리티) |
| UDP 1812, 1813 | RADIUS |
| TCP 8443 | AP 가 새 OS 를 HTTPS 로 받을 때 |
- 지점 방화벽에서 5246, 5247 을 양쪽으로 엽니다.
- 회선의 MTU 가 작으면 AP 가 붙다가 떨어집니다. 중간에서 조각난 패킷을 버리지 않게 합니다.

## ow-upgrade | 9800 업그레이드 방법 고르기 | 9800 issu smu apsp n+1 rolling 업그레이드 무중단 방법 비교 install add activate commit | b_wl_17_15_cg:240
| 방법 | 끊김 | 조건 |
| 보통(install) | 컨트롤러와 AP 가 모두 다시 켜짐 | 한 대뿐일 때 |
| ISSU | 컨트롤러는 안 끊기고 AP 가 나눠서 다시 켜짐 | 이중화(SSO) 한 쌍 |
| N+1 롤링 | AP 를 새 컨트롤러로 조금씩 옮김 | 컨트롤러가 따로 두 대 |
| SMU, APSP | 고친 부분만. 대개 안 끊기거나 짧음 | 그 버전에 패치가 나왔을 때 |
순서(보통)
install add file bootflash:C9800-universalk9.17.15.03.SPA.bin :: 파일을 풂
ap image predownload :: AP 가 미리 내려받음. 끊기는 시간이 크게 줆
show ap image :: 모두 Predownloaded 인지
install activate :: 새 버전으로 켬
install commit :: 확정. 안 하면 되돌아감
조심할 것
- 확정하지 않으면 6시간 뒤 저절로 옛 버전으로 돌아갑니다.
- AP 의 새 버전이 AP 모델을 지원하는지 먼저 봅니다. 옛 AP 는 못 붙게 됩니다.

## ow-sso | 9800 이중화(SSO) 요점 | 9800 ha sso redundancy rmi 무선 컨트롤러 이중화 조건 전환 gateway check n+1 차이 | c9800-best-practices:99-102
두 컨트롤러를 한 쌍으로 묶어, 한 대가 죽어도 AP 와 단말이 붙은 채로 넘어갑니다.
조건
- 같은 모델, 같은 버전, 같은 설치 방식(install).
- 두 대를 잇는 전용 포트(RP). 지연 80밀리초 안쪽, 60Mbps 이상, MTU 1500.
- 관리 IP 를 하나 더 두는 RMI 방식을 권합니다. 게이트웨이가 안 보이는 쪽이 물러납니다.
redun-management interface Vlan99 chassis 1 address 10.1.99.42 chassis 2 address 10.1.99.43 :: 서로 확인하는 IP
show chassis :: Active 와 Standby
show redundancy :: 상태가 SSO 인지
조심할 것
- 컨트롤러 두 대가 다른 곳에 있거나 버전을 따로 올리고 싶으면 N+1 로 합니다. 그때는 넘어갈 때 AP 가 다시 붙습니다.

## ow-flex | FlexConnect 지점 한도와 권장 | flexconnect 지연 300ms vlan 16개 로컬 스위칭 한도 지점 무선 wan 끊기면 local auth | c9800-best-practices:130-131
지점 AP 가 본사 컨트롤러로 관리되면서, 통신은 지점 스위치로 바로 내보냅니다.
| 항목 | 값 |
| 로컬로 내보낼 VLAN | 프로필마다 16개까지 |
| 지연 | 300밀리초 안쪽 |
| 빠른 로밍을 하는 AP 묶음 | 100대까지 |
회선이 끊기면
- 이미 붙은 단말은 계속 됩니다.
- 새로 붙는 것은 비밀번호(PSK) 방식이면 됩니다. 802.1X 는 지점에 RADIUS 가 있거나 AP 가 직접 확인하게 해 둬야 됩니다.
- 손님용 웹 로그인은 안 됩니다.
조심할 것
- AP 포트는 트렁크로 하고, 기본(native) VLAN 이 프로필과 같아야 합니다.

## ow-session | 무선 세션 시간 권장값 | 무선 session timeout 8시간 28800 idle 재인증 주기 단말 자주 끊김 86400 exclusion | c9800-best-practices:61-66
처음 값은 짧아서 하루에 여러 번 다시 로그인할 수 있습니다. 8시간으로 두는 것을 권합니다.
| 항목 | 권장 |
| Session timeout | 28800초(8시간) |
| 802.1X 에서 0~300 을 넣으면 | 저절로 86400초(24시간)가 됨 |
wireless profile policy OFFICE :: 정책 프로필
 shutdown :: 고치려면 먼저 끔
 session-timeout 28800 :: 8시간
 idle-timeout 3600 :: 한 시간 조용하면 지움
 no shutdown :: 다시 켬
조심할 것
- 정책 프로필을 끄면 그 SSID 를 쓰는 단말이 잠깐 끊깁니다.

## ow-eapol | 무선 802.1X 시간값 | 9800 eapol key timeout identity request 느린 단말 로그인 실패 dot1x timeout 권장 재시도 | c9800-best-practices:89
로그인 중간에 단말이 늦게 답해 실패하는 일이 있습니다. 사람이 비밀번호를 치는 단말은 넉넉히 줍니다.
| 항목 | 권장 |
| 이름을 묻고 기다림 | 30초 |
| 보통 단말의 답 | 2초쯤 |
wireless security dot1x eapol-key timeout 400 :: 열쇠 교환에서 기다리는 시간(밀리초)
wireless security dot1x eapol-key retries 4 :: 다시 보내는 횟수
조심할 것
- 열쇠 교환 시간이 너무 길면 로밍할 때 음성이 끊깁니다. 음성 전화가 있으면 짧게 둡니다.

## ow-rf | 무선 채널 폭과 속도 권장 | 채널 폭 20 40 80 mhz 권장 사무실 5ghz 데이터 속도 낮은 속도 끄기 rf profile dca 주기 | c9800-best-practices:103-113
| 대역 | 권하는 폭 |
| 2.4GHz | 20MHz 만 |
| 5GHz | 사람이 많으면 20, 보통 사무실 40 |
| 6GHz | 80 부터 |
- 폭을 넓히면 한 대는 빨라지지만 겹치는 채널이 늘어 전체는 느려집니다.
- 낮은 속도(1, 2, 5.5, 11Mbps)를 끄면 느린 단말이 시간을 덜 차지합니다. 오래된 바코드기가 있으면 먼저 확인합니다.
- 채널 자동 조정은 10분마다 돕니다. 업무 시간에 바뀌는 것이 싫으면 간격을 늘립니다.
- 처음 켜면 100분 동안 집중해서 맞춥니다. 30~40분이면 거의 자리를 잡습니다.
ap dot11 5ghz rrm dca restart :: AP 를 많이 옮긴 뒤 처음부터 다시 맞춤
show ap dot11 5ghz summary :: AP 마다 채널과 출력
- RRM 이 나쁜 배치를 고쳐 주지는 못합니다. AP 위치가 먼저입니다.

## ow-coverage | 무선 음영 지역 감지 | coverage hole detection 음영 감지 -80 rssi 출력 자동 올림 약한 신호 단말 | b_wl_17_15_cg:686
신호가 약한 단말이 많으면 음영으로 보고 AP 출력을 저절로 올립니다.
| 항목 | 기본값 |
| 약하다고 보는 신호 | -80dBm |
| 그런 단말 수 | 3대 |
| 비율 | 25% |
- 벽 뒤에서 일부러 멀리 쓰는 단말 때문에 출력이 계속 올라갈 수 있습니다. 창고나 외부 SSID 는 끕니다.
- 늘 같은 곳에서 음영이 잡히면 출력이 아니라 AP 를 더 달아야 합니다.

## ow-dfs | DFS 채널과 레이더 | dfs 채널 레이더 감지 30분 5ghz 52 144 와이파이 갑자기 끊김 공항 채널 바뀜 | b_wl_17_15_cg:736-737
5GHz 의 일부 채널(52~144)은 레이더와 함께 씁니다. AP 가 레이더를 느끼면 바로 그 채널을 비워야 합니다.
- 한 번 느끼면 그 채널을 30분 동안 못 씁니다.
- 채널을 옮기는 동안 단말이 끊깁니다. 길면 10분까지 갈 수 있습니다.
- 공항, 항구, 기상 레이더 가까이면 자주 납니다.
show logging | include RADAR :: 느낀 기록
할 일
- 자주 나는 채널만 RF 프로필에서 뺍니다. DFS 채널을 모두 빼면 쓸 채널이 너무 적어집니다.

## ow-bandsteer | 단말을 5GHz 로 보내기(밴드 선택) | band select 밴드 셀렉트 5ghz 유도 2.4 로만 붙음 밴드 스티어링 band steering | b_wl_17_15_cg:1003
두 대역을 다 쓰는 단말이 2.4GHz 에 물어보면 답을 조금 늦게 줘서 5GHz 로 가게 합니다.
- Wave 2 와 802.11ax AP 에서 됩니다.
- 음성 전화용 SSID 에는 켜지 않습니다. 붙는 시간이 늦어집니다.
- 가장 확실한 방법은 업무 SSID 를 5GHz 와 6GHz 에만 켜는 것입니다. 2.4GHz 는 IoT 용 SSID 에만 둡니다.
wlan OFFICE :: SSID
 band-select :: 밴드 선택을 켬

## ow-6g | 6GHz 를 켤 때 필요한 것 | 6ghz 와이파이 6e 설정 wpa3 필수 owe pmf sae h2e 안보임 폰에서 안떠 | b_wl_17_15_cg:1332
6GHz 는 WPA3 나 OWE 만 됩니다. WPA2 SSID 는 6GHz 에서 켜지지 않습니다.
맞출 것
- 보안을 WPA3 로, 관리 프레임 보호(PMF)를 Required 로.
- 비밀번호 방식(SAE)이면 H2E 를 켬. 6GHz 는 이것만 받습니다.
- 802.11ax 는 6GHz 에서 끌 수 없습니다.
- 5GHz 에서는 WPA2 단말도 받아야 하면, SSID 이름은 같게 하고 6GHz 는 WPA3, 5GHz 는 WPA2/WPA3 섞기로 프로필을 나눕니다.
안 보이면
- 단말이 6E 를 지원하는지, 나라 설정이 6GHz 를 허용하는지 봅니다.
- 단말은 5GHz 에서 받은 이웃 정보로 6GHz 를 찾습니다. 같은 SSID 를 5GHz 에도 켭니다.

## ow-wpa3 | 9800 WPA3 설정 | 9800 wpa3 sae transition mode pmf required wpa2 섞어 쓰기 설정 명령 akm sae | b_wl_17_15_cg:1334
wlan OFFICE 1 OFFICE :: SSID 를 만듦
 security wpa psk set-key ascii 0 <비밀번호> :: 비밀번호
 security wpa akm psk :: WPA2 단말도 받음
 security wpa akm sae :: WPA3 단말
 security wpa wpa3 :: WPA3 를 켬
 security pmf optional :: WPA3 는 필수, WPA2 는 되는 것만
 no shutdown :: 켬
- 모두 새 단말이면 psk 줄을 빼고 `security pmf mandatory` 로 합니다.
- 섞어 쓰는 방식은 옛 단말이 붙지만 WPA2 수준으로 낮춰 공격받을 수 있습니다.
- 빠른 로밍의 Adaptive 방식은 WPA3 SAE 에서 안 됩니다. 켜거나(enable) 끕니다.

## ow-ipsk | 단말마다 다른 비밀번호(iPSK, MPSK) | ipsk identity psk mpsk multi-psk 단말마다 비밀번호 다르게 iot ssid 하나 vlan 나누기 ise | b_wl_17_15_cg:1282-1286
SSID 는 하나인데 IoT 기기 종류마다 비밀번호와 VLAN 을 다르게 줍니다. 802.1X 를 못 하는 기기에 좋습니다.
| 방식 | 비밀번호를 고르는 곳 |
| MPSK | 컨트롤러에 여러 개를 적어 둠. 단순함 |
| iPSK | ISE 가 MAC 을 보고 내려 줌. VLAN 까지 정함 |
- 비밀번호는 글자로 8~63자, 16진수면 정확히 64자입니다.
- iPSK 는 MAC 필터를 켜고 ISE 에서 `cisco-av-pair=psk-mode=ascii`, `cisco-av-pair=psk=<비밀번호>` 를 돌려줍니다.
- 같은 비밀번호를 쓰는 기기끼리만 통신하게 막을 수도 있습니다.

## ow-webauth | 9800 웹 로그인(LWA) 요점 | 9800 web authentication lwa parameter-map virtual ip 로그인 화면 sleeping client 720분 인증서 | b_wl_17_15_cg:1244-1250
웹 로그인 화면을 컨트롤러가 띄우는 방식입니다. ISE 가 띄우면 CWA 라고 합니다.
| 항목 | 값 |
| 잠든 단말을 기억하는 시간 | 720분(10~43200분) |
parameter-map type webauth global :: 모든 웹 로그인에 쓰는 값
 virtual-ip ipv4 192.0.2.1 :: 로그인 화면용 가짜 IP. 실제로 안 쓰는 것으로
 trustpoint WEB-CERT :: 화면에 쓸 인증서
 sleeping-client timeout 1440 :: 하루 동안 다시 묻지 않음
조심할 것
- 가상 IP 가 비어 있으면 로그인 화면이 안 뜹니다.
- 로그인 화면으로 넘기려면 단말의 DNS 가 먼저 돼야 합니다.
- 인증서에 이름이 있으면 virtual-host 로 그 이름을 적고 DNS 에 가상 IP 로 등록합니다.

## ow-cwa | 9800 과 ISE 손님 로그인(CWA) | 9800 cwa ise redirect acl mac filtering nac 손님 포털 설정 순서 안넘어감 | b_wl_17_15_cg:1270-1273
흐름
1) 단말이 붙으면 MAC 으로 ISE 에 물어봅니다(MAC filtering).
2) ISE 가 "이 주소로 돌려라" 와 접근 목록 이름을 줍니다.
3) 로그인하면 ISE 가 CoA 를 보내 권한을 바꿉니다.
설정할 것
wlan GUEST 5 GUEST :: 손님 SSID
 mac-filtering CWA-LIST :: ISE 로 MAC 확인
 no security wpa :: 비밀번호 없음
wireless profile policy GUEST :: 정책 프로필
 aaa-override :: ISE 가 준 값을 적용
 nac :: 웹으로 돌리는 것과 CoA 를 받음
ip access-list extended REDIRECT :: 이름이 ISE 와 같아야 함
 deny ip any host 10.1.99.30 :: ISE 로 가는 것은 안 돌림
 deny udp any any eq domain :: DNS 도 안 돌림
 permit tcp any any eq www :: 나머지 웹을 돌림
조심할 것
- 돌리는 목록에서 deny 는 "돌리지 않음" 이라는 뜻입니다. 막는 것이 아닙니다.
- FlexConnect 면 이 목록을 Flex 프로필에도 넣어야 AP 까지 갑니다.

## ow-l3access | 9800 이 직접 라우팅하기(L3 access) | 9800 l3 access 레이어3 무선 게이트웨이 nat ospf 컨트롤러 라우팅 | b_wl_17_15_cg:877
단말의 게이트웨이를 컨트롤러가 맡고, 위쪽과는 OSPF 나 정적 경로로 잇습니다. 스위치로 무선 VLAN 을 늘이지 않아도 됩니다.
- 이중화는 N+1 만 됩니다.
- 손님망은 컨트롤러에서 바로 NAT 할 수 있습니다. IPv4 끼리만 됩니다.
- 보통 회사는 게이트웨이를 스위치에 두는 방식이 익숙하고 충분합니다.

## ow-guestanchor | 손님 통신을 DMZ 로 빼기(앵커) | 9800 guest anchor mobility 앵커 컨트롤러 dmz 손님망 분리 foreign export | b_wl_17_15_cg:1785-2479
손님 통신을 사내 스위치에 풀지 않고 DMZ 의 다른 컨트롤러까지 터널로 보내 거기서 내보냅니다.
순서
1) 두 컨트롤러를 모빌리티 상대로 등록합니다. 관리 IP 와 MAC, 그룹 이름을 적습니다.
2) 사내 쪽 정책 프로필에 앵커를 적습니다.
3) DMZ 쪽에는 같은 SSID 와 정책 프로필을 만들고 Export Anchor 를 켭니다.
wireless profile policy GUEST :: 사내 쪽
 mobility anchor 10.9.1.40 priority 1 :: DMZ 컨트롤러
show wireless mobility summary :: 터널이 Up 인지
조심할 것
- 방화벽에서 UDP 16666, 16667 을 엽니다.
- SSID 이름과 보안 설정이 양쪽이 똑같아야 합니다.
- 상대가 9800-CL 이면 인증서 해시를 적어야 합니다.

## ow-mobility | 컨트롤러끼리 로밍(모빌리티) | 9800 mobility group 모빌리티 컨트롤러 두대 로밍 터널 16666 l3 로밍 aireos ircm | b_wl_17_15_cg:1795-1798
컨트롤러가 다른 AP 로 옮겨 가도 끊기지 않게 컨트롤러끼리 정보를 나눕니다.
wireless mobility group name HQ :: 그룹 이름. 양쪽이 같아야 빠른 로밍
wireless mobility group member mac-address 001e.e6aa.bbcc ip 10.1.99.41 group HQ :: 상대
show wireless mobility summary :: Up 인지
wireless mobility mac-address 001e.e6aa.bb00 :: 이중화 쌍이면 대표 MAC 을 정해 둠
조심할 것
- 9800 과 옛 AireOS 컨트롤러 사이 로밍은 늘 L3 로밍입니다. 단말이 처음 IP 를 그대로 씁니다.
- 옮겨 가는 동안에는 두 컨트롤러의 SSID 설정이 똑같아야 합니다.

## ow-rogue | 9800 허가 안 된 AP 감지 값 | 9800 rogue ap 감지 rssi -75 rldp 설정 권장 classify 이웃 ap 너무 많아 | b_wl_17_15_cg:1624-1634
이웃 회사 AP 까지 다 잡으면 목록이 쓸모없어집니다. 신호가 센 것만 남깁니다.
| 항목 | 권장 |
| 가장 약한 신호 | -75dBm |
| 보인 시간 | 120초 |
| 목록에서 지우는 시간 | 3600초 |
요령
- 우리 SSID 이름을 쓰는 남의 AP, 암호 없는 AP 를 악성(Malicious)으로 분류하는 규칙을 만듭니다.
- 저절로 막는 기능(containment)은 남의 정상 AP 를 방해하면 법에 걸릴 수 있습니다. 알림만 씁니다.
- 우리 유선에 꽂힌 것인지는 스위치의 MAC 표로 찾습니다.
show wireless wps rogue ap summary :: 목록

## ow-dhcp82 | 무선 DHCP 와 옵션 82 | 9800 dhcp option 82 내부 dhcp 서버 bridging proxy ipv4 dhcp required 무선 ip 못받음 | b_wl_17_15_cg:792-793
- 9800 은 단말의 DHCP 를 그대로 스위치로 넘깁니다. 게이트웨이 스위치의 helper-address 가 있어야 합니다.
- 컨트롤러 안의 DHCP 서버도 되지만 전체 단말의 20% 안쪽 규모까지만 권합니다.
- 옵션 82 를 켜면 DHCP 서버가 어느 AP, 어느 SSID 의 단말인지 알 수 있습니다.
wireless profile policy OFFICE :: 정책 프로필
 ipv4 dhcp required :: DHCP 로 받은 IP 만 허용. 손으로 IP 를 넣은 단말을 막음
- `ipv4 dhcp required` 는 로밍하는 단말이 다시 IP 를 안 받으면 끊길 수 있습니다. 손님망에 씁니다.

## ow-ra | 9800 단말 하나를 추적하기 | 9800 radioactive trace ra trace 단말 추적 로그 debug wireless mac 접속 실패 분석 | b_wl_17_15_cg:1042
한 단말의 접속 과정을 모두 기록해 파일로 뽑습니다. 시스코에 문의할 때도 이 파일을 달라고 합니다.
debug wireless mac aaaa.bbbb.cccc monitor-time 600 :: 이 단말을 600초 동안 기록
no debug wireless mac aaaa.bbbb.cccc :: 그 전에 멈추고 파일을 만듦
dir bootflash: | include ra_trace :: 만들어진 파일
화면에서는 Troubleshooting 의 Radioactive Trace 에서 MAC 을 넣고 Start, 다시 해 보고 Stop, Generate 를 누릅니다.
볼 곳
- Association 다음에 무엇이 멈췄는지: 인증(DOT1X), 열쇠(KEYMGMT), IP(IPLEARN).
- 휴대폰은 MAC 을 바꿔 가며 쓰니 그 SSID 에서 쓰는 MAC 을 확인합니다.

## ow-epc | 9800 패킷 잡기 | 9800 embedded packet capture 무선 패킷 캡처 monitor capture epc 컨트롤러 | b_wl_17_15_cg:873-874
monitor capture CAP interface Port-channel1 both :: 이 포트의 양쪽 방향
monitor capture CAP match any :: 모두
monitor capture CAP inner mac aaaa.bbbb.cccc :: CAPWAP 안의 이 단말만
monitor capture CAP start :: 시작
monitor capture CAP stop :: 멈춤
monitor capture CAP export bootflash:cap.pcap :: 파일로
no monitor capture CAP :: 지움
- 단말 MAC 은 10개까지 넣습니다.
- 컨트롤러까지 오는 것만 잡힙니다. FlexConnect 로컬 통신은 스위치에서 잡습니다.

## ow-avc | 무선에서 앱 보기와 제한(AVC) | 9800 avc 앱 가시성 nbar 유튜브 제한 무선 어떤 앱 flow monitor | b_wl_17_15_cg:931-939
무선 단말이 어떤 앱을 쓰는지 보고, 앱마다 막거나 속도를 제한합니다.
wireless profile policy OFFICE :: 정책 프로필
 ipv4 flow monitor wireless-avc-basic input :: 들어오는 앱 기록
 ipv4 flow monitor wireless-avc-basic output :: 나가는 앱 기록
show avc wlan OFFICE top 10 applications aggregate :: 가장 많이 쓴 앱
- 규칙은 23개까지입니다.
- 앱을 막는 일은 방화벽이 더 정확합니다. 무선에서는 무엇이 많은지 보는 데 씁니다.

## ow-qos | 무선 QoS 권장 | 무선 qos dscp trust autoqos voice 플래티넘 metal policy 음성 품질 9800 qos 스위치 dscp | c9800-best-practices:133
9800 은 패킷에 이미 적힌 표시(DSCP)를 믿는 방식입니다. 표시가 중간에 지워지지 않게 하는 것이 핵심입니다.
- AP 와 컨트롤러가 붙은 스위치 포트에서 표시를 그대로 둡니다. Catalyst 9000 은 처음부터 믿습니다.
- 음성 SSID 에는 정책 프로필에서 Auto QoS 를 Voice 로 고릅니다.
- 윈도우 PC 는 Teams 같은 앱에 표시를 달지 않습니다. 그룹 정책의 QoS 로 달아 줍니다.

## ow-lag | 9800 포트 묶기 | 9800 lag etherchannel lacp 포트 채널 스위치 연결 portfast trunk native 컨트롤러 업링크 | b_wl_17_15_cg:206
컨트롤러의 포트를 모두 묶어 스위치 스택이나 vPC 에 트렁크로 잇습니다.
interface TenGigabitEthernet0/0/0 :: 첫째 포트
 channel-group 1 mode active :: LACP 로 묶음
interface Port-channel1 :: 묶음
 switchport mode trunk :: 트렁크
 switchport trunk allowed vlan 10,20,99 :: 필요한 VLAN 만
스위치 쪽에는
 spanning-tree portfast trunk :: 컨트롤러가 다시 켜져도 바로 통신
- 관리 VLAN 은 태그를 붙여 보내는 것을 권합니다.
- 가상 장비(9800-CL)에서는 묶지 않고 하이퍼바이저에서 이중화합니다.

## ow-wifi7 | 9800 에서 Wi-Fi 7 켜기 | wifi 7 설정 802.11be mlo 320mhz 9800 cw9178 cw9176 켜는법 조건 wpa3 beacon protection | b_wl_17_15_cg:613-622
Wi-Fi 7 은 기본으로 꺼져 있고 보안 조건이 까다롭습니다.
- 802.11be 프로필을 켭니다(Enable 11be).
- SSID 가 WPA3 여야 합니다. 암호 없는 SSID 는 Wi-Fi 7 로 안 붙고 6 으로 붙습니다.
- 320MHz 폭은 6GHz 에서만 됩니다. 사무실은 80 이나 160 이 현실적입니다.
- 여러 대역을 함께 쓰는 MLO 는 같은 SSID 를 여러 대역에 켜야 됩니다.
- 전원은 802.3bt 가 필요한 모델이 많습니다. at 로 꽂으면 기능이 줄어듭니다.
- Wi-Fi 7 AP 는 나라마다 다른 제품이 아니라 하나로 나옵니다. 위치를 보고 나라를 정하니 처음 켤 때 확인합니다.

## ow-mesh | 야외 메시 권장 | mesh ap 메시 rap map backhaul 야외 무선 snr 25 psk 다리 연결 | c9800-best-practices:141
랜선이 없는 곳의 AP 를 무선으로 이어 붙입니다. 유선에 붙은 것이 RAP, 무선으로 이어진 것이 MAP 입니다.
- 이어 붙이는 구간의 신호 여유(SNR)를 25dB 이상으로 합니다.
- MAP 은 MAC 을 등록해야 붙습니다.
- 한 번 건널 때마다 속도가 절반쯤 줄어듭니다. 두세 번 안으로 합니다.
- 이어 붙이는 데는 5GHz 를 쓰고 DFS 채널은 피합니다. 레이더가 뜨면 뒤가 모두 끊깁니다.
show wireless mesh ap tree :: 어떻게 이어졌는지

## ow-ap8021x | AP 가 꽂힌 포트에서 802.1X 하기 | ap 802.1x 인증 스위치 포트 ap 자체 인증 dot1x eap-fast ap port security | b_wl_17_15_cg:441
AP 를 뽑고 PC 를 꽂는 것을 막으려면 AP 도 802.1X 로 로그인하게 합니다.
- 컨트롤러의 AP Join 프로필에 AP 용 계정이나 인증서(LSC)를 넣어 내려 줍니다.
- 한 번은 컨트롤러에 붙어야 값을 받습니다. 처음에는 인증 없는 포트나 MAB 로 붙입니다.
- 메시 AP 에서는 안 됩니다.
- 간단히 하려면 ISE 가 AP 를 MAC 이나 프로파일로 알아보고 VLAN 을 주게 합니다.
