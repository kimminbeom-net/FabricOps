# 공식 문서에서 확인한 Catalyst 9300 IOS XE 17.18. 문장은 모두 직접 쓴 것이고, 근거로 문서 이름과 쪽만 적음

## ok-l2default | Catalyst 스위칭 기본값 | 캐탈리스트 기본값 stp cdp lldp udld portfast 처음 설정값 9300 hello max age forward delay errdisable recovery 300 | b_1718_lyr2_9300_cg:38-93
| 항목 | 처음 값 |
| STP 방식 | Rapid PVST+ |
| STP hello, forward delay, max age | 2초, 15초, 20초 |
| STP 우선순위 | 32768 + VLAN 번호 |
| PortFast, BPDU Guard | 꺼짐 |
| CDP 신호, 보관 | 60초, 180초 |
| LLDP 신호, 보관 | 30초, 120초. 처음에는 꺼짐 |
| UDLD 신호 | 15초. 구리선은 꺼짐 |
| errdisable 자동 복구 | 꺼짐. 켜면 300초 |
| MAC 표 보관 | 300초 |
| ARP 보관 | 4시간 |

## ok-secdefault | Catalyst 보안 기능 기본값과 한도 | 캐탈리스트 dhcp snooping dai port security 기본값 rate limit 15 pps trust 최대 mac 1 violation shutdown aging | b_1718_sec_9300_cg:502
| 항목 | 처음 값 |
| DHCP 스누핑 | 꺼짐. 켜면 모든 포트가 믿지 않음(untrusted) |
| 표를 파일에 쓰는 간격 | 300초 |
| DAI 속도 제한 | 믿지 않는 포트에 초당 15개 |
| 포트 보안 MAC 수 | 1개 |
| 넘었을 때 | 포트를 끔(shutdown) |
| 옵션 82 넣기 | 켜짐 |
- DAI 는 DHCP 스누핑 표를 보고 판단합니다. 고정 IP 장비는 ARP 접근 목록이나 표에 손으로 넣어야 합니다.
- 서버나 AP 포트는 ARP 가 초당 15개를 쉽게 넘어 포트가 꺼집니다. 한도를 늘리거나 믿는 포트로 합니다.
ip arp inspection limit rate 100 :: 포트의 한도를 늘림

## ok-stack | Catalyst 9300 스택에서 자주 틀리는 것 | 9300 스택 추가 새 스위치 priority provision 버전 다름 번호 바뀜 stackwise auto upgrade 설정 순서 | b_1718_stck_mgr_ha_9300_cg:16-24
새 스위치를 붙이기 전에 순서를 지킵니다.
1) 새 스위치의 버전과 라이선스, 설치 방식을 맞춥니다.
2) 새 스위치의 우선순위를 기존보다 낮게 둡니다.
3) 전원을 끈 채로 스택 케이블을 고리 모양으로 꽂고 켭니다.
switch 1 priority 15 :: 대장을 맡을 스위치
switch 2 renumber 3 :: 번호를 바꿈. 다시 켜야 적용
software auto-upgrade enable :: 버전이 다르면 저절로 맞춤
show switch :: 역할과 Ready
show switch stack-ports :: 케이블 OK 인지
switch 1 stack port 1 disable :: 자꾸 끊기는 스택 포트를 잠시 끔
- 켜진 상태로 두 스택을 이으면 한쪽 전체가 다시 켜집니다.
- 번호가 바뀌면 그 번호의 포트 설정이 다른 스위치에 적용됩니다.

## ok-poe | Catalyst PoE 기본값과 문제 | 9300 poe power inline 기본 auto 15.4 30 60 upoe 전력 부족 static max perpetual fast poe 재부팅 중 전원 | b_1718_int_and_hw_9300_cg:128-133
| 항목 | 값 |
| 방식 | auto. 기기를 알아보고 줌 |
| 처음에 주는 양 | 15.4W. CDP, LLDP 로 더 달라면 30W 까지 |
| UPOE 포트 | 4000~60000mW |
interface GigabitEthernet1/0/5 :: 포트
 power inline static max 30000 :: 이 포트 몫을 미리 잡아 둠
 power inline port perpetual-poe-ha :: 스위치가 다시 켜지는 동안에도 전원을 끊지 않음
 power inline never :: PoE 를 안 줌
show power inline :: 전체와 남은 양
show power inline GigabitEthernet1/0/5 detail :: 요청한 양과 거절 까닭
- 남은 전력이 모자라면 새 기기가 안 켜집니다(power-deny). 중요한 AP 는 static 으로 먼저 잡습니다.
- LLDP 를 끄면 30W 가 필요한 AP 가 15.4W 만 받아 일부 라디오가 꺼집니다.

## ok-sdm | Catalyst SDM 템플릿 | sdm prefer 템플릿 표 크기 바꾸기 mac 경로 acl 한도 9300 access distribution nat | b_1718_sys_mgmt_9300_cg:163
스위치의 표(MAC, 경로, ACL)는 크기가 정해져 있고, 어디에 더 줄지를 템플릿으로 고릅니다.
show sdm prefer :: 지금 템플릿과 크기
sdm prefer nat :: 예: NAT 를 많이 쓸 때. 다시 켜야 적용
show platform hardware fed switch active fwd-asic resource tcam utilization :: 얼마나 찼는지
- IPv6 는 자리를 두 배로 씁니다.
- 스택은 모두 같은 템플릿이어야 합니다.
- 보통은 기본값(access)으로 충분합니다. ACL 이 안 들어간다는 로그가 있을 때 봅니다.

## ok-gir | 스위치를 점검 모드로 빼기(GIR) | gir maintenance mode graceful insertion removal start maintenance 작업 전 트래픽 빼기 9000 | b_1718_stck_mgr_ha_9300_cg:47-49
작업할 스위치가 라우팅과 HSRP 에서 스스로 물러나, 통신을 옆 장비로 먼저 옮깁니다.
start maintenance :: 점검 모드로. 이웃에게 나를 피하라고 알림
show system mode :: 지금 상태
stop maintenance :: 원래대로
system mode maintenance :: 무엇을 어떻게 뺄지 고치는 곳
 failsafe 60 :: 60분이 지나면 저절로 점검 모드를 끝냄
- failsafe 는 5~180분이고 처음 값은 30분입니다. 작업이 길면 늘려 둡니다.
- IS-IS, HSRP, VRRPv3, BGP 와 L2 포트 끄기를 지원합니다.
- 들어가기 전과 나온 뒤의 상태를 사진처럼 비교해 줍니다(snapshot). 10개까지 남깁니다.

## ok-template | 포트 설정을 틀로 만들기(인터페이스 템플릿) | interface template source template 포트 설정 한번에 여러 포트 같은 설정 autoconf 자동 | b_1718_nmgmt_9300_cg:24
같은 설정을 포트 48개에 되풀이하지 않고 틀 하나를 부릅니다. 틀을 고치면 모든 포트가 바뀝니다.
template PC-PORT :: 틀을 만듦
 switchport mode access :: PC 포트
 switchport access vlan 10 :: VLAN 10
 spanning-tree portfast :: 바로 열림
 spanning-tree bpduguard enable :: 스위치를 꽂으면 끔
interface range GigabitEthernet1/0/1-40 :: 포트들
 source template PC-PORT :: 틀을 부름
show derived-config interface GigabitEthernet1/0/1 :: 틀까지 합친 실제 설정
- `show running-config` 에는 틀 이름만 보입니다. 실제 값은 derived-config 로 봅니다.
- 포트에 직접 친 것이 틀보다 먼저입니다.
- 포트 채널에는 못 겁니다.
- Autoconf 를 켜면 전화기, AP, 카메라를 알아보고 맞는 틀을 저절로 겁니다.

## ok-epc | Catalyst 스위치에서 패킷 잡기 | 9300 monitor capture 패킷 캡처 embedded wireshark 스위치 안에서 캡처 control-plane 1000pps | b_1718_nmgmt_9300_cg:201-206
노트북을 안 꽂고 스위치 안에서 잡아 파일로 받습니다.
monitor capture CAP interface GigabitEthernet1/0/5 both :: 이 포트의 양쪽
monitor capture CAP match ipv4 host 10.1.10.5 any :: 이 IP 만
monitor capture CAP limit duration 60 packet-len 400 :: 60초, 패킷마다 앞 400바이트
monitor capture CAP file location flash:cap.pcap :: 파일로
monitor capture CAP start :: 시작
monitor capture CAP stop :: 멈춤
show monitor capture file flash:cap.pcap :: 화면으로
no monitor capture CAP :: 지움
- 초당 1000개까지만 잡습니다. 빠른 통신을 다 잡으려면 SPAN 을 씁니다.
- DNA Advantage 라이선스가 필요합니다.
- 스위치 CPU 로 오는 것은 `monitor capture CAP control-plane both` 로 봅니다.

## ok-ssh | IOS XE SSH 약한 암호 끄기 | ssh 취약점 점검 약한 암호화 알고리즘 제거 ip ssh server algorithm cbc sha1 group14 kex mac 보안 점검 지적 | b_1718_sec_9300_cg:384-385
취약점 점검에서 "약한 SSH 알고리즘" 이 나오면 쓸 것만 적어 줍니다.
ip ssh version 2 :: 버전 2 만
ip ssh server algorithm encryption aes256-gcm aes256-ctr :: 암호
ip ssh server algorithm mac hmac-sha2-512 hmac-sha2-256 :: 변조 확인
ip ssh server algorithm kex ecdh-sha2-nistp384 ecdh-sha2-nistp256 :: 열쇠 교환
ip ssh server algorithm hostkey rsa-sha2-512 rsa-sha2-256 :: 장비 열쇠
show ip ssh :: 지금 쓰는 목록
- 옛 접속 프로그램이 못 붙을 수 있습니다. 창 하나를 열어 둔 채 새 창으로 시험합니다.
- 관제나 백업 프로그램이 SSH 로 접속하면 그것도 시험합니다.

## ok-password | IOS XE 비밀번호 저장 방식(type 5, 8, 9) | 시스코 비밀번호 type 0 5 7 8 9 6 차이 secret scrypt sha256 암호화 algorithm-type key config-key | b_1718_sec_9300_cg:46-50
| 숫자 | 뜻 | 쓸까 |
| 0 | 그대로 보임 | 안 됨 |
| 7 | 쉽게 풀리는 가림 | 안 됨 |
| 5 | MD5 | 옛 방식. 바꿈 |
| 8 | SHA-256 | 됨 |
| 9 | scrypt | 권함 |
| 6 | 되돌릴 수 있는 AES | RADIUS 비밀번호처럼 원래 값이 필요한 곳 |
enable algorithm-type scrypt secret <비밀번호> :: 관리자 비밀번호를 9번으로
username kim algorithm-type scrypt secret <비밀번호> :: 계정도
key config-key password-encrypt <마스터키> :: 6번을 쓰기 위한 열쇠
password encryption aes :: 설정 속 공유 비밀번호를 6번으로
- 마스터키는 설정에 안 보입니다. 장비를 바꾸면 다시 넣어야 하니 따로 적어 둡니다.
- 옛 버전으로 내릴 계획이면 9번 가운데 새 모양을 옛 버전이 못 읽을 수 있습니다. 문서를 확인합니다.

## ok-aaadead | RADIUS 서버가 죽었을 때 기다리는 시간 | radius dead-criteria deadtime 서버 죽음 판단 로그인 느림 critical auth automate-tester 9300 | b_1718_sec_9300_cg:170-213
서버가 죽어도 스위치가 매번 물어보면 PC 마다 로그인이 늦어집니다. 죽었다고 보는 기준과 쉬게 할 시간을 정합니다.
radius server ISE1 :: 서버
 address ipv4 10.1.99.30 auth-port 1812 acct-port 1813 :: 주소와 포트
 timeout 5 :: 5초 기다림
 retransmit 2 :: 2번 더
 automate-tester username probe-user probe-on :: 살아났는지 저절로 확인
 key <비밀번호> :: 공유 비밀번호
radius-server dead-criteria time 10 tries 3 :: 10초 동안 3번 대답이 없으면 죽음
radius-server deadtime 15 :: 15분 동안 안 물음
show aaa servers :: UP 인지, 죽은 횟수
- 서버가 모두 죽으면 PC 를 정한 VLAN 에 넣어 주는 설정(critical)을 함께 넣습니다.
- 전화기는 음성 VLAN 도 따로 허용해야 합니다(critical voice).

## ok-radsec | RADIUS 를 암호화하기(RadSec) | radsec radius tls dtls 2083 암호화 blastradius 취약점 스위치 ise | b_1718_sec_9300_cg:236
RADIUS 는 비밀번호만 가리고 나머지는 그대로 보냅니다. TLS 나 DTLS 로 감싸면 인터넷이나 다른 건물을 지나도 안전합니다.
radius server ISE1 :: 서버
 address ipv4 10.1.99.30 :: 주소
 dtls port 2083 :: 이 포트로 DTLS
 dtls trustpoint client SW-CERT :: 스위치 인증서
 dtls trustpoint server CA-ROOT :: ISE 를 확인할 발급 기관
- 기다리는 시간은 처음에 5초입니다.
- ISE 의 장비 설정에서도 DTLS 를 켜고, 방화벽에서 UDP 2083 을 엽니다.
- 인증서가 만료되면 모든 로그인이 멈춥니다. 갱신 날짜를 관리합니다.

## ok-macsec | Catalyst MACsec 요점 | macsec mka 스위치 사이 암호화 9300 업링크 psk key chain gcm-aes-256 선 도청 방지 | b_1718_sec_9300_cg:297-298
스위치와 스위치 사이 선을 지나는 모든 것을 L2 에서 암호화합니다. 건물 밖을 지나는 광케이블에 씁니다.
key chain MKA-KEY macsec :: 열쇠 묶음
 key 01 :: 열쇠 번호. 16진수
  cryptographic-algorithm aes-256-cmac :: 방식
  key-string <64자리 16진수> :: 열쇠. 양쪽이 같게
mka policy MKA-256 :: 암호 정책
 macsec-cipher-suite gcm-aes-256 :: 암호
interface TenGigabitEthernet1/1/1 :: 업링크
 macsec network-link :: 켬
 mka policy MKA-256 :: 정책
 mka pre-shared-key key-chain MKA-KEY :: 열쇠
show mka sessions :: Secured 인지
show macsec interface TenGigabitEthernet1/1/1 :: 암호화한 수
- 32바이트가 더 붙습니다. 중간 장비의 MTU 를 봅니다.
- 중간에 통신사 스위치가 있으면 MACsec 신호(EAPoL)를 버려 안 맺어질 수 있습니다.
- 256비트는 라이선스와 모델을 확인합니다.

## ok-copp | Catalyst CPU 보호(CoPP) | copp control plane policing 스위치 cpu 보호 9300 기본 system-cpp-policy 핑 손실 스위치로 핑 끊김 | b_1718_sec_9300_cg:827-832
스위치 CPU 로 오는 패킷은 종류마다 초당 개수가 정해져 있고 넘으면 버립니다. 처음부터 켜져 있습니다.
show platform hardware fed switch active qos queue stats internal cpu policer :: 종류마다 한도와 버린 수
policy-map system-cpp-policy :: 기본 정책. 이름은 못 바꿈
 class system-cpp-police-protocol-snooping :: 바꿀 종류
  police rate 1000 pps :: 한도
show processes cpu sorted :: CPU 를 쓰는 것
- 스위치 IP 로 보낸 핑이 가끔 빠지는 것은 대개 이 때문이며, 지나가는 통신과는 상관없습니다.
- 버린 수가 ARP 나 DHCP 에서 늘면 루프나 공격을 의심합니다. 한도를 늘리는 것은 답이 아닙니다.

## ok-sisf | 단말 추적(SISF)과 IP 중복 경고 | device-tracking sisf ip device tracking 중복 ip 경고 0.0.0.0 arp probe 윈도우 dhcp 실패 9300 | b_1718_sec_9300_cg:548-568
스위치가 단말의 IP 와 MAC 을 외워 두는 기능입니다. ISE 접근 목록 내려받기, 웹 로그인, IPv6 보호가 이것을 씁니다.
device-tracking policy PC-TRACK :: 정책
 tracking enable :: 살아 있는지 확인
 no protocol udp :: 필요 없는 것은 뺌
interface GigabitEthernet1/0/5 :: PC 포트
 device-tracking attach-policy PC-TRACK :: 검
interface TenGigabitEthernet1/1/1 :: 업링크에는 안 배우게 따로 둠
show device-tracking database :: IP, MAC, 포트
- 스위치가 확인하려고 보내는 ARP 때문에 윈도우가 "IP 중복" 이라고 할 수 있습니다. 확인 신호의 출발지를 SVI IP 로 하게 바꿉니다.
device-tracking tracking auto-source fallback 0.0.0.200 255.255.255.0 override :: SVI 나 이 끝번호의 IP 로 물음
- 업링크에서도 외우면 표가 금방 차고 CPU 가 오릅니다.

## ok-vlanmap | Catalyst VLAN 번호 바꿔 잇기 | vlan mapping translation 9300 vlan 번호 변환 통신사 vlan 다름 qinq dot1q tunnel l2protocol-tunnel | b_1718_lyr2_9300_cg:237-245
통신사나 다른 회사와 VLAN 번호가 다를 때 포트에서 번호를 바꿉니다.
interface GigabitEthernet1/0/24 :: 상대와 잇는 트렁크
 switchport mode trunk :: 트렁크
 switchport vlan mapping 30 130 :: 상대의 30 을 우리의 130 으로
show interfaces GigabitEthernet1/0/24 vlan mapping :: 확인
고객의 모든 VLAN 을 번호 하나에 담기(QinQ)
 switchport access vlan 500 :: 바깥 번호
 switchport mode dot1q-tunnel :: 안쪽 태그를 그대로 두고 감쌈
 l2protocol-tunnel stp :: 고객의 STP 신호도 넘겨 줌
- 번호 바꾸기에는 Network Advantage 라이선스가 필요합니다.
- 태그가 하나 더 붙으니 MTU 를 1504 이상으로 합니다.

## ok-rep | REP(공장용 고리 이중화) | rep resilient ethernet protocol 링 이중화 공장 50ms stp 대신 segment edge | b_1718_lyr2_9300_cg:196
스위치를 고리로 잇고 한 곳을 막아 두었다가, 끊기면 50밀리초쯤에 그곳을 엽니다. STP 보다 빠르고 단순합니다.
interface TenGigabitEthernet1/1/1 :: 고리에 들어가는 트렁크 포트
 rep segment 10 :: 10번 고리
interface TenGigabitEthernet1/1/2 :: 고리의 시작과 끝을 맡는 스위치에서
 rep segment 10 edge primary :: 대표 끝
show rep topology :: 고리 모양과 막힌 곳
- 관리 VLAN 은 처음에 1번입니다.
- REP 포트에서는 STP 가 돌지 않습니다. 고리 밖으로 이어지는 곳을 살핍니다.

## ok-ptp | PTP(정밀 시각) 설정 | ptp ieee1588 precision time protocol 방송 공장 금융 마이크로초 boundary transparent 9300 도메인 0 | b_1718_lyr2_9300_cg:163
NTP 는 밀리초, PTP 는 마이크로초보다 정밀하게 맞춥니다. 방송, 공장 제어, 증권 거래에 씁니다.
ptp mode boundary delay-req :: 스위치가 위에서 받아 아래에 다시 나눠 줌
ptp domain 0 :: 처음 값 0. 장비 모두 같아야 함
show ptp clock :: 누구를 따르는지
show ptp port TenGigabitEthernet1/1/1 :: 포트가 MASTER 인지 SLAVE 인지
- 지나는 모든 스위치가 PTP 를 지원해야 정밀합니다. 하나라도 그냥 넘기면 오차가 커집니다.
- 모델마다 되는 포트가 정해져 있습니다.

## ok-eee | 절전(EEE) 때문에 끊길 때 | energy efficient ethernet eee 절전 이더넷 가끔 끊김 음질 no power efficient-ethernet | b_1718_int_and_hw_9300_cg:123
조용할 때 포트를 재우는 기능입니다. 일부 카드와 맞지 않아 잠깐씩 끊기거나 소리가 튑니다.
show eee status interface GigabitEthernet1/0/5 :: 켜져 있는지
interface GigabitEthernet1/0/5 :: 포트
 no power efficient-ethernet auto :: 끔
- 음향, 화상, 시각 장비가 붙은 포트는 끄는 편이 낫습니다.
- 끄면 링크가 한 번 내려갔다 올라옵니다.

## ok-loopdetect | STP 없는 허브 뒤의 루프 잡기 | loopdetect loop detection guard 공유기 허브 루프 stp 안하는 스위치 9300 loopback detection | b_1718_lyr2_9300_cg:47
BPDU 를 버리는 싼 허브 뒤에서 루프가 나면 STP 가 모릅니다. 스위치가 시험 패킷을 보내 되돌아오면 포트를 끕니다.
interface GigabitEthernet1/0/5 :: 허브가 붙을 만한 포트
 loopdetect 5 :: 5초마다 시험 패킷을 보냄
 loopdetect action syslog :: 끄지 않고 기록만 하려면
show loopdetect :: 상태
- 처음 동작은 포트를 끄는 것(err-disable)입니다.
- L2 실제 포트에만 넣습니다. 포트 채널에는 안 됩니다.
- PortFast 와 BPDU Guard 와 함께 씁니다.

## ok-xfsu | 9300 빠른 재시작과 패치 | xfsu fast software upgrade smu issu 9300 30초 업그레이드 끊김 줄이기 install smu 패치 | b_1718_sys_mgmt_9300_cg:271-298
| 방법 | 끊기는 시간 | 조건 |
| 보통 업그레이드 | 몇 분 | 없음 |
| xFSU | 30초 안쪽(한 대나 스택) | 17.3.2a 이상, 루트가 아니고 STP 상대 포트가 하나 이하 |
| SMU(고친 부분만) | 없거나 짧음 | 그 버전에 패치가 있을 때 |
install add file flash:cat9k_iosxe.17.15.03.SPA.bin activate reloadfast commit :: 빠른 방식으로 올림
show xfsu eligibility :: 되는지와 안 되는 까닭
install add file flash:cat9k_iosxe.17.15.03.CSCab12345.SPA.smu.bin activate commit :: 패치 하나를 넣음
show install summary :: 들어간 것
- SMU 는 install 방식에서만 됩니다.

## ok-archive | IOS XE 설정 자동 보관과 되돌리기 | archive path write-memory configure replace revert timer 되돌리기 자동 설정 이력 14개 commit confirm 시스코 | b_1718_sys_mgmt_9300_cg:262
archive :: 보관 설정
 path flash:cfg :: 저장할 곳과 앞이름
 maximum 14 :: 14개까지
 write-memory :: 저장할 때마다 하나씩 남김
show archive :: 남은 목록
show archive config differences flash:cfg-3 system:running-config :: 무엇이 바뀌었는지
configure replace flash:cfg-3 :: 그때로 통째로 되돌림
작업할 때 안전하게
configure terminal revert timer 10 :: 10분 안에 확정하지 않으면 저절로 되돌림
configure confirm :: 확정
- 원격에서 작업할 때 꼭 씁니다. 접속이 끊겨도 10분 뒤 돌아옵니다.
- archive 가 먼저 설정돼 있어야 됩니다.

## ok-reset | Catalyst 공장 초기화 | factory-reset 9300 초기화 완전 삭제 폐기 반납 중고 write erase 차이 vlan.dat | b_1718_sys_mgmt_9300_cg:335
| 명령 | 지우는 것 |
| write erase | 저장된 설정만 |
| delete flash:vlan.dat | VLAN 목록 |
| factory-reset all | 설정, 로그, 인증서, 파일까지 |
write erase :: 설정을 지움
delete flash:vlan.dat :: VLAN 을 지움
reload :: 다시 켬. 저장할지 물으면 no
factory-reset switch all all :: 스택 전체를 완전히 지움. 버리거나 반납할 때
- factory-reset 은 되돌릴 수 없고 오래 걸립니다. 도중에 전원을 끄지 않습니다.
- 버전에 따라 OS 파일까지 지울 수 있으니 USB 에 OS 파일을 준비합니다.
- 업그레이드(ISSU)가 진행 중이면 하지 않습니다.

## ok-diag | Catalyst 자가 진단 | diagnostic start switch test all show diagnostic result 하드웨어 고장 확인 gold 포트 불량 rma | b_1718_sys_mgmt_9300_cg:193
포트나 부품이 고장인지 스위치 스스로 시험합니다. RMA 를 신청하기 전에 합니다.
show diagnostic result switch all :: 켜질 때 한 시험 결과. F 가 있으면 고장
show diagnostic content switch 1 :: 할 수 있는 시험과 통신이 끊기는지
diagnostic start switch 1 test 1 :: 시험 하나를 지금 함
show diagnostic result switch 1 detail :: 결과
- 시험 옆에 D 표시가 있으면 통신이 끊깁니다. 밤에 합니다.
- 포트 하나만 이상하면 `test cable-diagnostics tdr` 로 케이블부터 봅니다.

## ok-ibns | IBNS 2.0 정책 보기와 옛 명령 | ibns 2.0 authentication display new-style policy-map type control subscriber access-session 옛 명령 새 명령 dot1x | b_1718_sec_9300_cg:697-714
802.1X 설정에는 옛 방식(authentication …)과 새 방식(access-session …, 정책 맵)이 있습니다. 섞을 수 없습니다.
authentication display new-style :: 옛 설정을 새 방식으로 바꿈
show access-session interface GigabitEthernet1/0/5 details :: 이 포트의 로그인 상태
policy-map type control subscriber DOT1X-MAB :: 새 방식의 정책
 event session-started match-all :: 단말이 붙으면
  10 class always do-until-failure :: 늘
   10 authenticate using dot1x priority 10 :: 먼저 802.1X
 event authentication-failure match-first :: 실패하면
  10 class DOT1X_NO_RESP do-until-failure :: 802.1X 를 모르는 단말이면
   10 authenticate using mab priority 20 :: MAC 으로
- 한 번 바꾸고 다시 켜면 되돌리기 어렵습니다. 저장하기 전에 확인합니다.
- 새 방식은 "서버가 죽으면 이렇게" 같은 것을 자세히 적을 수 있습니다.

## ok-netflow | Catalyst 에서 NetFlow 켜기 | flexible netflow 9300 flow record monitor exporter active timeout 60 스위치 사용량 누가 많이 써 | b_1718_nmgmt_9300_cg:238-264
네 조각으로 만듭니다: 무엇을 셀지, 어디로 보낼지, 묶기, 포트에 걸기.
flow record REC :: 무엇을 셀지
 match ipv4 source address :: 출발지
 match ipv4 destination address :: 목적지
 match ipv4 protocol :: 프로토콜
 match transport source-port :: 출발 포트
 match transport destination-port :: 목적 포트
 collect counter bytes long :: 바이트 수
 collect counter packets long :: 패킷 수
flow exporter EXP :: 어디로
 destination 10.1.99.20 :: 수집 서버
 transport udp 2055 :: 포트
flow monitor MON :: 묶음
 record REC :: 셀 것
 exporter EXP :: 보낼 곳
 cache timeout active 60 :: 60초마다 보냄
interface GigabitEthernet1/0/1 :: 포트
 ip flow monitor MON input :: 들어오는 것을 셈
show flow monitor MON cache :: 지금 세는 것
- 켜진 지 오래된 세션은 active timeout 이 와야 보입니다. 60초로 줄입니다.

## ok-critvoice | RADIUS 가 죽었을 때 전화기 살리기 | critical voice vlan 전화기 radius 장애 음성 유지 authentication event server dead action authorize voice | b_1718_sec_9300_cg:774
RADIUS 가 모두 죽으면 PC 는 정한 VLAN 으로 넣어 주지만, 전화기는 따로 허용해야 계속 됩니다.
interface GigabitEthernet1/0/5 :: PC 와 전화가 함께 붙은 포트
 authentication event server dead action authorize vlan 10 :: PC 는 VLAN 10 으로
 authentication event server dead action authorize voice :: 전화기는 음성 VLAN 으로
 authentication event server alive action reinitialize :: 서버가 살아나면 다시 로그인
- 서버가 죽은 것을 스위치가 알아야 합니다. dead-criteria 를 함께 넣습니다.

## ok-xps | 9300 StackPower 와 XPS | stackpower 스택파워 xps 2200 rps 9300 redundant power sharing | b_1718_int_and_hw_9300_cg:112
스택 전원 케이블(StackPower)을 이으면 네 대까지 전원을 나눠 씁니다. 한 대의 전원이 나가도 옆에서 빌립니다.
show stack-power detail :: 모은 전력과 남는 양
stack-power stack PWR1 :: 전원 묶음
 mode redundant :: 가장 큰 전원 하나만큼을 늘 남겨 둠. 처음에는 power-shared(모두 씀)
- 모두 쓰는 방식에서 전원 하나가 죽으면 PoE 가 우선순위 낮은 포트부터 꺼질 수 있습니다.
- 포트마다 `power inline port priority high` 로 먼저 살릴 것을 정합니다.
- 별도 전원 장비 XPS 2200 을 두면 스위치마다 예비 전원처럼 씁니다.

## ok-ip6fhs | IPv6 첫 관문 보호 | ipv6 first hop security ra guard dhcpv6 guard source guard 가짜 라우터 광고 ipv6 snooping 9300 | b_1718_sec_9300_cg:514-524
IPv6 를 안 쓴다고 생각해도 윈도우는 켜져 있습니다. 누가 가짜 라우터 광고(RA)를 보내면 모두 그쪽으로 통신합니다.
ipv6 nd raguard policy PC :: PC 포트용
 device-role host :: 라우터 광고를 보낼 수 없는 자리
ipv6 dhcp guard policy PC-D :: DHCPv6 도
 device-role client :: 나눠 줄 수 없는 자리
interface range GigabitEthernet1/0/1-40 :: PC 포트들
 ipv6 nd raguard attach-policy PC :: 검
 ipv6 dhcp guard attach-policy PC-D :: 검
show ipv6 nd raguard policy PC :: 걸린 포트
- 가장 쉽고 효과가 큰 보호입니다. IPv6 를 안 써도 넣어 둡니다.
