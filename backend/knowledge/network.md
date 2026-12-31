# FabricOps AI 기본 네트워크 지식
# 형식: "## id | 제목 | 찾을 말" 다음 줄부터 내용. 한 항목은 600자 안쪽으로. 확인: Cisco IOS/NX-OS 동작 기준.

## ospf-init | OSPF 이웃이 INIT 에서 멈춤 | init hello 단방향 한쪽
상대 Hello 는 받지만 그 Hello 안에 내 Router ID 가 없는 상태입니다. 즉 내 Hello 가 상대에게 도착하지 않는 단방향 통신입니다.
원인: 한쪽 방향 ACL 이 224.0.0.5 또는 프로토콜 89 를 차단, 단방향 링크, 한쪽만 인증 설정.
확인: 양쪽에서 show ip ospf neighbor, show ip access-lists, debug ip ospf hello(부하 주의).

## ospf-2way | OSPF 이웃이 2-WAY 로 유지됨 | 2way drother dr bdr 정상
브로드캐스트망에서 DROTHER 끼리는 2-WAY 가 정상입니다. DR 과 BDR 하고만 FULL 이 됩니다.
모두 2-WAY 라면 모든 라우터의 ip ospf priority 가 0 이라 DR 을 뽑지 못한 것입니다.
라우터 두 대만 잇는 링크는 ip ospf network point-to-point 로 DR 선출을 없앨 수 있습니다.

## ospf-route | OSPF 이웃은 FULL 인데 경로가 없음 | full 경로 없음 lsdb 라우팅테이블
확인 순서: show ip ospf database 에 LSA 가 있는지, show ip route ospf, 더 낮은 AD 의 경로(정적 1, eBGP 20, EIGRP 90)가 있는지.
원인: 광고하는 쪽 network 문 누락, distribute-list 필터, Area 가 Area 0 에 연결되지 않음, 재분배에 subnets 누락(구형 IOS), 네트워크 타입 불일치.

## ospf-dr | OSPF DR/BDR 선출 | dr bdr priority 선출 비선점
우선순위(ip ospf priority, 기본 1)가 높은 쪽, 같으면 Router ID 가 높은 쪽이 DR 이 됩니다. 0 이면 선출에서 빠집니다.
선점(preempt)이 없어 우선순위를 바꿔도 바로 바뀌지 않습니다. clear ip ospf process 로 다시 뽑지만 이웃이 끊기므로 작업 시간에 합니다.

## bgp-path | BGP 최적 경로 선택 순서 | best path weight local-preference as-path med 나가는 트래픽 조정 조절 특정 회선
Weight(큰 값, Cisco 전용) → Local Preference(큰 값) → 자체 생성 → AS-Path(짧은 것) → Origin → MED(작은 값) → eBGP 우선 → 다음 홉까지 IGP 비용(작은 값) 순입니다.
나가는 트래픽은 Local Preference, 들어오는 트래픽은 AS-Path Prepend 나 MED 로 조정합니다.

## eigrp-nei | EIGRP 이웃이 안 맺어짐 | eigrp as k-value 이웃
AS 번호, K 값, 서브넷, 인증이 같아야 합니다. OSPF 와 달리 Hello/Hold 타이머는 달라도 이웃이 맺어집니다.
확인: show ip eigrp neighbors, show ip protocols, 224.0.0.10 과 프로토콜 88 차단 여부, passive-interface.

## hsrp-dual | HSRP 가 양쪽 다 Active | hsrp active 둘다 이중 액티브 split 둘 다 코어 두 대
서로의 Hello 를 받지 못하는 상태입니다. 원인: 두 스위치 사이 VLAN 이 트렁크에서 허용되지 않음, 링크 단절, 그룹 번호나 버전 불일치, 인증 불일치, UDP 1985 차단(v1 224.0.0.2, v2 224.0.0.102).
확인: show standby brief, show interfaces trunk. 두 장비가 가상 IP 를 동시에 가져 통신이 불안정해집니다.

## hsrp-preempt | HSRP 원래 장비로 안 돌아옴 | preempt 우선순위 track 복귀
기본값은 선점이 꺼져 있어, 우선순위가 높은 장비가 살아나도 Active 를 되찾지 않습니다. standby <그룹> preempt 가 필요합니다.
상단 회선이 끊겨도 넘어가지 않으면 standby <그룹> track 으로 우선순위를 낮추고 상대에도 preempt 를 켭니다.
부팅 직후 경로가 준비되기 전에 넘어오지 않게 preempt delay minimum 을 씁니다.

## stp-root | STP 루트 브리지 선출 | root bridge 우선순위 priority 루트
브리지 ID(우선순위 + VLAN 번호 + MAC)가 가장 작은 스위치가 루트입니다. 기본 우선순위는 32768 이라, 정하지 않으면 MAC 이 작은(대개 오래된) 스위치가 루트가 됩니다.
코어를 spanning-tree vlan N root primary, 백업을 root secondary 로 정합니다. HSRP Active 와 루트를 같은 장비로 맞추면 경로가 꼬이지 않습니다.

## arp-gw | 같은 대역은 되는데 외부가 안 됨 | 게이트웨이 외부 인터넷 안됨 기본경로 같은 층 pc 끼리는 되는데 인터넷이 안 돼
같은 대역이 되면 L2 는 정상입니다. PC 의 기본 게이트웨이와 마스크, 게이트웨이 ping, SVI 상태, 라우터의 기본 경로(show ip route 0.0.0.0), NAT 순으로 봅니다.
IP 로는 되고 이름으로만 안 되면 DNS 문제입니다.

## svi-down | SVI(Vlan 인터페이스)가 down/down | svi vlan인터페이스 down autostate
SVI 가 올라오려면 VLAN 이 존재하고 활성이며, 그 VLAN 의 포트나 트렁크가 하나 이상 STP forwarding 상태여야 합니다(autostate). SVI 에 no shutdown 도 필요합니다.
확인: show vlan brief, show interfaces trunk, show ip interface brief.

## inter-vlan | VLAN 사이 통신이 안 됨 | vlan간 라우팅 ip routing 서브인터페이스 다른 vlan 통신 안 돼 프린터 서버 같은 층 출력
L3 스위치는 ip routing 이 켜져 있어야 합니다. 각 VLAN 의 SVI 가 up 이고, 단말 게이트웨이가 그 SVI 주소인지 봅니다.
라우터 온 어 스틱이면 서브인터페이스의 encapsulation dot1Q 번호와 스위치 트렁크를 확인합니다. SVI 에 걸린 ACL 방향도 봅니다.

## nat-fail | NAT 이 안 됨 | nat 변환 inside outside overload pat
확인 순서: 내부에 ip nat inside, 외부에 ip nat outside, NAT 용 ACL 에 내부 대역 포함, overload 여부, 기본 경로.
show ip nat translations 에 항목이 생기는지 봅니다. VPN 으로 갈 트래픽은 NAT ACL 에서 먼저 deny 로 빼야 합니다.
주소 풀이 고갈되면 overload(PAT)를 쓰거나 타임아웃을 줄입니다.

## vti-mtu | 터널은 붙었는데 큰 파일이나 웹만 느림 | mtu mss 조각 fragment 일부사이트 vpn
터널 헤더 때문에 실제로 보낼 수 있는 크기가 줄어서 생깁니다. ping 은 되는데 웹이나 파일 복사만 멈추면 의심합니다.
조치(IOS 라우터): 터널 인터페이스에 ip mtu 1400, ip tcp adjust-mss 1360 을 흔히 씁니다. ICMP 유형 3 코드 4 를 막으면 경로 MTU 탐색이 실패합니다.
확인: ping <상대> size 1400 df-bit 로 크기를 줄여 가며 찾습니다.

## qos-drop | QoS 에서 드롭이 생김 | qos drop llq cbwfq police shape 큐
show policy-map interface 로 어느 클래스에서 버려지는지 봅니다.
LLQ(priority)는 혼잡할 때 정한 대역을 넘으면 버립니다. 음성처럼 지연에 민감한 트래픽에만 씁니다. CBWFQ(bandwidth)는 최소 대역 보장입니다.
Policing 은 넘으면 버리거나 표시를 바꾸고, Shaping 은 큐에 담아 늦게 보냅니다. 회선 속도가 인터페이스보다 낮으면 상위에 shape 를 걸어야 QoS 가 동작합니다.

## flap | 인터페이스가 반복해서 up/down | 플래핑 flapping 올라왔다 내려갔다 링크
확인: show logging, show interfaces 의 last flapped 와 오류 카운터. 케이블과 광모듈 교체, 상대 포트, 전원, 에너지 절약 기능(EEE)을 봅니다.
라우팅이 같이 흔들리면 carrier-delay 나 dampening 으로 영향을 줄입니다. 원인을 찾기 전에는 임시 조치일 뿐입니다.

## cpu-high | 장비 CPU 사용률이 높음 | cpu 과부하 100% 프로세스 인터럽트 높음 높은데 라우터 뭐부터
show processes cpu sorted 의 두 숫자(전체/인터럽트)를 봅니다. 인터럽트가 높으면 트래픽(루프, 공격, 하드웨어로 처리 못 하는 패킷), 프로세스가 높으면 특정 기능입니다.
IP Input 은 CPU 로 올라온 패킷, ARP Input 은 ARP 폭주나 다음 홉 없이 인터페이스만 지정한 기본 경로, SNMP ENGINE 은 과한 수집을 의심합니다.

## ipsla | IP SLA 로 정적 경로 전환 | ip sla track 플로팅 static 회선이중화 두 회선 하나 죽으면 자동 전환 넘기기
인터페이스는 살아 있는데 그 너머가 끊기면 정적 경로가 남습니다. IP SLA 로 목적지를 확인하고 track 과 묶어 경로를 뺍니다.
예: ip route 0.0.0.0 0.0.0.0 <주회선> track 1, ip route 0.0.0.0 0.0.0.0 <보조> 10. 뒤의 경로는 AD 가 커서 평소에는 쓰이지 않습니다(플로팅 정적 경로).
확인: show ip sla statistics, show track.

## vrf | VRF 로 망 분리 | vrf 망분리 라우팅분리 중복ip
VRF 는 한 장비 안에 라우팅 테이블을 나눕니다. 같은 IP 대역도 서로 겹치지 않고 쓸 수 있습니다.
흔한 실수: ping 이나 traceroute 에 vrf 이름을 빼먹음, 인터페이스에 vrf 를 넣으면 IP 주소가 지워짐(다시 넣어야 함), 정적 경로에 vrf 누락.
VRF 사이 통신은 기본으로 막혀 있고, 방화벽 경유나 경로 유출(route leaking)로 필요한 것만 엽니다.

## ntp | NTP 동기화가 안 됨 | ntp 시간 시각 동기화 clock 시간이 장비마다 달라
show ntp associations 에서 * 표시가 동기화한 서버입니다. show ntp status 가 unsynchronized 면 UDP 123 차단, 경로, 인증 키, 상위 서버의 stratum 을 봅니다.
시간이 틀리면 로그 비교와 인증서 검사(VPN 등)가 틀어집니다. 부팅 직후에는 몇 분 걸릴 수 있습니다.

## snmp | SNMP 값이 안 들어옴 | snmp community 수집 timeout oid trap polling 폴링 트랩 몇 번 포트 161 162
서버가 물어보는 polling 은 장비의 UDP 161, 장비가 보내는 trap 은 서버의 UDP 162 를 씁니다.
응답이 없으면 community 오타, SNMP 용 ACL, 관리 VRF, 방화벽 순으로 봅니다. v2c 의 community 는 평문이므로 읽기 전용(RO)으로 만들고 ACL 로 서버만 허용합니다. 가능하면 v3 authPriv 를 씁니다.

## syslog | 장비 로그 심각도 | syslog severity 로그 심각도 레벨
숫자가 작을수록 심각합니다. 0 emergencies, 1 alerts, 2 critical, 3 errors, 4 warnings, 5 notifications, 6 informational, 7 debugging.
logging trap warnings 는 0부터 4까지 보냅니다. 인터페이스 LINK-3-UPDOWN 은 3, OSPF-5-ADJCHG 와 LINEPROTO-5-UPDOWN 은 5 라서 이웃이 끊긴 로그는 서버로 오지 않습니다. 받으려면 logging trap notifications(5)까지 보냅니다.

## ssh-fail | 장비에 SSH 접속이 안 됨 | ssh 접속불가 vty rsa 로그인
확인 순서: ping, TCP 22 도달, 장비의 RSA 키(crypto key generate rsa), ip ssh version 2, line vty 의 transport input ssh 와 access-class, 로그인 방식(login local 또는 AAA).
connection refused 는 서비스가 꺼졌거나 VTY 가 가득 찬 것이고, timeout 은 경로나 ACL 문제입니다. VTY 점유는 show users 로 봅니다.

## recovery | 원격 작업 중 접속이 끊길 위험 | reload in 롤백 되돌리기 안전 원격작업
원격에서 라우팅, ACL, 인터페이스를 바꾸기 전에 reload in 10 을 걸어 둡니다. 저장하지 않고 작업하다 접속이 끊기면 재부팅으로 원래 설정이 돌아옵니다.
정상이면 reload cancel 후 저장합니다. 재부팅 동안 통신이 끊기므로 작업 시간에만 씁니다.
IOS 의 archive 를 설정했다면 configure terminal revert timer 10 과 configure confirm 이 재부팅 없는 방법입니다. NX-OS 는 checkpoint 와 rollback 을 씁니다.

## lb-down | 로드밸런서에서 서버가 다운으로 표시 | slb vip healthcheck 헬스체크 real server
서버는 살아 있는데 다운이면 헬스체크 방식과 포트, 기대 응답(HTTP 200 등), 서버 방화벽이 로드밸런서 IP 를 막는지 봅니다.
응답이 돌아오지 않으면 서버의 게이트웨이가 로드밸런서를 지나는지 보고, 아니면 Source NAT 를 씁니다.
한 서버로만 몰리면 세션 유지(persistence) 설정을 봅니다.

## ping-meaning | ping 결과 해석 | ping u !!!!! ..... unreachable ttl 결과 U 무슨 뜻 결과가 나오면 뜻이야 기호
Cisco 에서 ! 는 성공, . 은 시간 초과, U 는 목적지 도달 불가 응답입니다. 첫 번째만 . 이면 ARP 때문이라 정상입니다.
U 는 중간 장비가 경로가 없거나 막았다고 알려 준 것이고, . 은 답이 없는 것(차단, 돌아올 경로 없음)입니다.
한쪽에서만 되면 돌아오는 경로와 방화벽을 봅니다. source 를 정해 다시 시험합니다.

## err-order | 장애가 났을 때 확인 순서 | 장애대응 점검순서 트러블슈팅 절차
1) 영향 범위: 한 명, 한 층, 한 지점, 전체 중 어디까지인지. 2) 최근 변경: 직전 설정 변경과 작업. 3) 물리: 전원, 링크, 오류 카운터. 4) L2: VLAN, 트렁크, STP. 5) L3: 게이트웨이, 이웃, 경로. 6) 정책: ACL, 방화벽, NAT. 7) 서비스: DNS, 서버.
한 번에 하나만 바꾸고 결과를 기록합니다. 최근 변경이 원인이면 고치기보다 되돌리는 편이 빠릅니다.
