# FabricOps 기능 · 설치 상세 (전체 문서)

> 이 문서는 전체 기능표와 설치 · 운영 상세입니다. 처음 보신다면 [README](../README.md) 부터 읽으세요.

멀티벤더 네트워크를 장비 아이콘 지도로 관제하는 웹앱입니다. 장애가 나면 바로 알리고, 장비를 눌러 웹 SSH 콘솔로 들어갑니다.
기본 토폴로지는 **새길유통 통합망**(PacketON 완료보고서의 구성도 · 장비 물리 사양 기준)입니다.

```
브라우저 ──HTTPS/WebSocket──▶ FabricOps 서버 (관리망 OOB 10.99.12.0/24 안)
                                 ├─ 10초마다 상시 감시 (Zabbix API 또는 관리 포트 접속)
                                 ├─ 장애 → 브라우저 즉시 푸시 + Slack/Teams/Discord/Telegram/메일/웹훅
                                 └─ SSH ──▶ Cisco · HPE Aruba · Radware · Dell 장비
```

## 화면과 기능

| 화면 | 기능 |
|---|---|
| 대시보드 | 관리 장비 · 정상 · 장애 · 점검 · 미확인 알람 · 열린 콘솔, 벤더별 현황 막대, 장비 종류, 구역별 상태, CPU 상위, 최근 이벤트 |
| **지금 확인할 것 (대시보드)** | 장애 · 미확인 알람 · CPU/메모리 과부하 · 연결 안 됨 · 점검 중 장비를 우선순위대로 한 목록에. 줄에서 바로 지도 · 콘솔 · 확인. 링크 사용률 상위 표시 |
| **월보드** | 대시보드에서 `W`: 벽면 모니터용 전체 화면(메뉴 숨김, 큰 글자, 5초마다 갱신). `Esc`로 끝내기 |
| **원인 장애 묶기** | 상위 장비가 죽어 함께 끊긴 하위 장비는 "원인 X"로 표시하고 외부 알림(Slack 등)·팝업을 생략 — 알림 폭주 방지. 알람 화면 "원인만" 필터 |
| **알람 메모 · Zabbix 확인 동기화** | 알람 확인 시 메모(조치 내용 · 담당자) 기록, 확인 후에도 메모 추가. Zabbix에서 온 알람은 확인 · 메모가 Zabbix 문제에도 같이 들어감(event.acknowledge). Zabbix 문제가 풀리면 자동으로 "해결" 이벤트 생성 · 해제 |
| **Zabbix 연동 상태 (설정)** | 연결 여부 · Zabbix 버전 · 장비 ↔ Zabbix 호스트 이름 매칭 수, 매칭 안 된 장비 목록 |
| **Syslog 수신** | 장비 syslog를 UDP(기본 5514, `SYSLOG_PORT`)로 받아 관리 IP로 장비를 찾아 붙임. err 이상(`SYSLOG_ALARM_LEVEL`)은 알람으로 올림(같은 내용은 5분에 한 번). 알람 화면 Syslog 탭 · 장비 상세 로그 탭에서 검색 · 심각도 필터 |
| **점검 예약** | 지금 바로 또는 시작 시각을 정해 점검 예약. 예약은 대시보드 "지금 확인할 것"에 표시되고 시각이 되면 자동 시작 · 종료 |
| **Prometheus 내보내기** | 장비 상태와 SNMP 수치를 `GET /metrics`로 읽어 갈 수 있음(읽기 전용, 기본은 꺼짐). `METRICS_TOKEN`을 정하면 켜지고 `Authorization: Bearer` 토큰으로만 접근. 설정과 지표 목록은 `docs/METRICS.md` |
| **SNMP 수집 (v2c, 읽기 전용)** | 장비의 가동 시간 · CPU · 메모리 · 인터페이스 상태 · 트래픽 · 입력 오류를 60초마다 읽어 임계값을 넘으면 알람. 아직 알람 전인 서서히 오르는 수치는 로그 형식 이벤트로 바꿔 자체 AI 징후 학습에 넣음. 수치는 `data/metrics.db`(SQLite)에 기본 14일 보관하고 서버를 다시 켜도 이어짐(1에서 365일로 변경). 장비마다 OID 프로필(`cisco`, `generic`, 직접 추가는 `docs/OIDS.md`)을 고름. 커뮤니티 문자열은 암호화해서 저장하고 다시 보여 주지 않음. 화면은 AI 운영 → 자체 AI → SNMP 수집 |
| **설정 자동 백업 · 변경 감지** | 매일 정한 시각에 계정이 등록된 장비 전체 백업. 직전 백업과 달라진 줄이 있으면 "설정 변경 감지 (+N / −M줄)" 이벤트 |
| **에스컬레이션 · 응답 지연 경고** | 정한 시간 동안 아무도 확인하지 않은 장애를 다시 알림('에스컬레이션 전용' 채널로). 관리 포트 응답이 기준 이상으로 3번 연속이면 경고 |
| **자산 · 유지보수 계약** | 장비별 시리얼 · 도입일 · 유지보수 업체 · 계약 만료일. 만료 60일 전부터 대시보드에 표시, 장비 목록에 D-day. CSV로 일괄 등록 |
| 관제 지도 | 장비 아이콘 + 이름, 링크 종류별 선(UTP · Fiber · HA · 전용선 · 터널), 흐름 애니메이션, 구역으로 이동, 벤더별 색 표시, 모델 · IP 표시, 장애 장비 깜빡임, 우클릭 메뉴, 연결 장비 강조, 더블클릭 콘솔 |
| 편집 | 아이콘 팔레트로 추가, 끌어서 이동, Shift 다중 선택 · 영역 선택, 복사 · 붙여넣기 · 복제, 정렬 · 간격 맞춤, 링크 연결, 그룹 영역(끌기 · 크기 조절), 되돌리기 · 다시 하기, 벤더 일괄 지정 |
| 장비 | **벤더 카탈로그**(벤더 34곳 · 모델 298종, 누르면 지도에 추가), **벤더 → 모델 → 장비** 트리, 벤더 카드, 상태 · 구역 · 종류 필터, 벤더/모델/구역/종류별 묶어 보기, 정렬, 검색, CSV 복사 |
| **시뮬레이션 탭 (별도 작업 공간)** | 관제 토폴로지와 **완전히 분리된 랩**에서 장비를 새로 올리고 연결 · 설정 · 트래픽을 실습. 관제 지도에서는 장비 설정을 바꾸는 기능이 없고(우클릭 → "시뮬레이션 랩으로 복사"만 있음), 랩은 모니터링 · 알림 · 백업 대상이 아님. 시작 방식: 빈 랩 / 예제 랩(VLAN · DHCP · NAT, OSPF, BGP) / 관제 토폴로지 복사(자동 구성 선택) / PNETLab · EVE-NG에서 가져오기 / JSON 불러오기 |
| **장비별 CLI 창 (탭)** | 시뮬레이션 지도에서 장비를 **더블클릭**하면 CLI가 열림(한 번 클릭은 선택만). SecureCRT처럼 **창 하나에 장비마다 탭**이 생기고, 탭을 눌러 오가거나 Alt+←/→로 넘김. 탭의 × 또는 가운데 클릭으로 닫기, 창은 끌어 옮기기 · 크기 조절 · 최소화 · 크게 보기 가능. 다른 화면에 갔다 와도 탭과 내용이 그대로 남음 |
| **벤더별 CLI** | 장비 OS에 맞는 명령 방식이 자동으로 정해짐: **Cisco IOS · NX-OS, Arista EOS, Juniper Junos, Huawei VRP, H3C Comware, Aruba AOS-CX, ArubaOS-Switch(ProCurve), Dell OS10, Extreme EXOS, MikroTik RouterOS, VyOS · Ubiquiti EdgeOS, Fortinet FortiOS, Palo Alto PAN-OS, Check Point Gaia**. 프롬프트 · 출력 · 설정 내보내기 형식도 벤더 그대로. Ruijie · Ruckus · Allied Telesis · 다산 · Dell OS6처럼 Cisco식 CLI를 쓰는 장비는 IOS 방식. 우클릭 → "CLI 종류 바꾸기"로 직접 고를 수도 있음 |
| **랩 명령 (Cisco IOS식)** | VLAN · `switchport access/trunk`(allowed add/remove, native) · 서브인터페이스 `encapsulation dot1Q`(라우터 온 어 스틱) · SVI `interface Vlan` · `ip routing` · Loopback · 정적 경로(다음 홉 / 출구 인터페이스 / AD) · **OSPF**(network · area · cost · passive · default-information · 인터페이스 `ip ospf N area`) · **EIGRP** · **RIP v2** · **BGP**(eBGP · iBGP, remote-as, update-source, next-hop-self, ebgp-multihop, network mask, AS 경로 루프 방지, 최적 경로, 다음 홉 재귀) · **재분배** · 표준 · 확장 · 이름 ACL(eq/neq/lt/gt/range, established, echo/echo-reply) · **NAT**(static, pool, PAT overload, inside/outside, 역변환) · **DHCP**(pool, excluded-address, helper-address) · **HSRP** · `no` · `do` · 줄임말(`sh ip ro`) · Tab 자동완성 · `?` 도움말 |
| **네트워크 가상화 · VPN** | **EtherChannel**(LACP active/passive · PAgP · on, L2 트렁크 · L3, 멤버 장애 시 유지, 모드 불일치 · 다른 장비 연결 시 suspended) · `interface range` · **VRF-lite**(VRF마다 별도 라우팅 테이블, `ip route vrf`, `router ospf N vrf`, 주소 겹쳐도 분리) · **MPLS L3VPN**(RD · RT import/export, MP-BGP VPNv4, PE-CE eBGP, `mpls ip` · LDP — 라벨 경로가 끊기면 어디서 끊겼는지 표시) · **GRE** · **IPsec VTI**(IKEv1 · IKEv2) · **crypto map**(정책 기반, ACL 대칭 검사) · **DMVPN**(mGRE + NHRP 등록, 허브 경유) · **VXLAN**(NX-OS `nve` · Arista `Vxlan1`, 정적 ingress-replication · BGP EVPN). IKE 정책 · PSK · transform-set · DH 그룹이 다르거나 중간에서 UDP 500/ESP를 막으면 터널이 안 올라오고 이유가 나옴. 벤더 문법: Juniper(ae · routing-instances · inet-vpn · gr · SRX st0 IPsec), Huawei(Eth-Trunk · vpn-instance · vpnv4 · Tunnel GRE/IPsec · ike/ipsec), FortiGate(aggregate · IPsec phase1/2-interface), Palo Alto(aggregate-ethernet · tunnel.N · IKE gateway · IPsec tunnel), Check Point(bonding). 서로 다른 벤더끼리 LAG · L3VPN · IPsec 연결 가능 |
| **L2 · 이중화 (실제 계산)** | **STP**(PVST/Rapid-PVST: 루트 선출 · 비용 · 루트/지정/대체 포트 · 차단 포트, `spanning-tree vlan N priority/root primary` · cost · port-priority · portfast · **BPDU 가드 → err-disabled** · **루트 가드 → root inconsistent**, STP 를 끈 VLAN 에 루프가 있으면 **브로드캐스트 스톰**으로 트래픽 실패) · **EtherChannel**(멤버 속도 불일치 suspended · `lacp max-bundle` 핫 스탠바이 · `port-channel min-links` 미달 시 Po 다운) · **HSRP · VRRP**(우선순위 · IP 순 선출, preempt 가 없으면 복구돼도 지금 Active 유지, `track` 으로 업링크 장애 시 우선순위 감소, 인증 · 버전 · 그룹 번호가 다르면 Active 가 둘(split-brain), VRRP 주소 소유자 255, NX-OS 식 `hsrp 10` 하위 모드) · **DHCP**(로컬 서버 · `ip helper-address` 릴레이 경로를 실제로 추적(ACL · 경로), giaddr 로 풀 선택, 소진 · excluded, 서버가 둘이면 경고, **DHCP snooping** 신뢰 포트가 아니면 OFFER 차단, `no service dhcp`) |
| **라우팅 · MPLS · EVPN (실제 계산)** | **IS-IS**(NET · 영역 · is-type · circuit-type · L1 은 같은 영역만 인접 · L2 백본 · L1→L2 누설 · ATT 비트 기본 경로 · metric · hello/area/domain 암호 · 오버로드 · 재분배, `show isis neighbors/database/topology`) · **MPLS LDP**(발견 → LDP 라우터 ID(전송 주소)까지 경로가 있어야 세션, 암호 불일치, 라벨 바인딩 · LFIB, 세션이 없으면 L3VPN 트래픽이 "LSP 끊김"으로 실패) · **BGP 경로 반사기**(route-reflector-client) · **EVPN**(VTEP 사이 l2vpn evpn 세션이 직접 · RR · eBGP 스파인 경유로 있어야 VXLAN 이 올라옴, RT 불일치 · eBGP 에서 RT auto 불일치 판정) |
| **QoS · 관리 프로토콜 (실제 계산)** | **QoS**(class-map: DSCP · ACL · 프로토콜 / policy-map: priority · bandwidth · police · shape · set dscp / service-policy input · output → 시뮬레이션 흐름에 그대로 반영: 정책 없으면 FIFO 비례 손실, 있으면 우선 → 보장 → 나머지 순 배분, `show policy-map interface` 카운터) · 흐름에 DSCP 지정 · **SNMP**(v2c 커뮤니티 + ACL, v3 사용자 · 그룹 보안 수준 · 인증/암호화 키, 트랩 대상 도달성, PC 에서 `snmpwalk 10.1.1.1 커뮤니티` · `snmpwalk -v3 -u …`) · **NTP**(master · server · 계층 전파 · 도달성(ACL 포함) · 인증 키 · access-group · 동기화 루프 → `show ntp status/associations`, 동기화 안 되면 `show clock` 앞에 `*`) |
| **타이머 · 수렴 시간 (실제 계산)** | OSPF hello/dead(**서로 다르면 인접 안 됨**) · SPF throttle · IS-IS hello/multiplier · EIGRP hold · BGP keepalive/hold(작은 쪽으로 협상) · MRAI · **BFD**(양쪽 다 켜야 세션) · HSRP hello/hold(msec) · VRRP advertise · STP hello/forward-delay/max-age(루트 값) · LACP rate · carrier-delay. 시뮬레이션에서 장애를 넣으면 흐름마다 **"장애 → 감지 → 전파 → 재계산 → 통신 재개" 타임라인과 수렴 시간** 표시 — 직접 연결 링크는 즉시 감지, 스위치 너머 장애는 dead/hold 타이머(예: OSPF 40초, BFD 켜면 150ms), PVST 30·50초 / RSTP 1초 이내, HSRP 10초(타이머 줄이면 1초 이내), 정적 경로는 블랙홀(복구 안 됨), 가는 길 · 돌아오는 길 중 느린 쪽 |
| **벤더 문법 연결** | 위 기능(STP · HSRP/VRRP · LACP · DHCP 릴레이/snooping · IS-IS · LDP · BGP RR/EVPN · QoS · SNMP · NTP · 타이머/BFD)을 **Junos(set · commit) · Huawei VRP · H3C Comware(view) · Aruba AOS-CX · Dell OS10 · ArubaOS-Switch · Extreme EXOS · MikroTik RouterOS(/path) · VyOS(set · commit) · FortiOS(config 블록) · PAN-OS(set · commit) · Check Point Gaia · Cisco IOS-XR(router isis · router vrrp/hsrp · mpls ldp 블록) · Nokia SR OS(한 줄 전체 경로)** 문법으로 넣어도 같은 엔진이 계산 — 다른 벤더끼리 VRRP · IS-IS · NTP · SNMP 가 실제로 맞물림. IOS 와 비슷한 RGOS · AW+ · DASAN · OS6 · ASA · FTD · VSP · ArubaOS 는 IOS 명령 그대로 |
| **랩 show 명령** | show ip route [프로토콜] · ip interface brief · running-config · ip protocols · ip ospf neighbor · ip eigrp neighbors · ip bgp [summary] · ip nat translations/statistics · ip dhcp binding/pool · standby brief · access-lists · vlan brief · interfaces trunk/status · mac address-table · spanning-tree · cdp neighbors · ping [source] · traceroute |
| **PC (VPCS식)** | `ip 10.1.1.10/24 10.1.1.1` · `ip dhcp` · `show ip` · `ping` · `trace` · `clear ip` |
| **패킷 추적 · 흐름** | 홉마다 VLAN · 경로(AD/메트릭, ECMP) · ACL 줄 · NAT 변환 · ARP/HSRP를 표시하고 응답 경로까지 확인. 흐름(출발 · 도착 · Mbps · 프로토콜 · 포트)을 넣고 장비 · 링크를 눌러 장애를 넣으면 우회 · 끊김 · 과부하를 바로 보여 줌. 설정 없이 링크 비용만으로 보는 "비용 기반" 모드도 있음 |
| **PNETLab · EVE-NG 연동** | ① 관제용: 노드 · 연결 · 콘솔 포트를 가져와 지도에 그리고, 더블클릭하면 **실제 노드 콘솔(텔넷)**, 노드 시작 · 중지 ② 실습용: 같은 랩을 **시뮬레이션 랩으로** 가져와(포트 이름은 PNET 인터페이스 이름 그대로) 설정을 만든 뒤 "설정 보기 · 내보내기 → PNET 노드에 보내기"로 실제 노드 콘솔에 입력(operator 이상, 등록된 PNET 서버의 노드만) |
| **설계 점검** | 장비 · 링크를 하나씩 끊어 보며 단일 장애점(SPOF)을 찾아 고립 장비 수 · 끊기는 흐름 수로 순위 표시 |
| **장애 영향 범위** | 실제 장애가 나면 그 때문에 고립된 장비를 지도에 주황 점선으로 표시하고 배너 · 알림 메시지에 "영향(고립) N대" 표기. 장비마다 "죽으면 고립되는 장비 수" 표시 |
| 장비 상세 | 벤더 · 모델 · OS · 구역 · 역할, **24시간 추이 그래프(응답 시간 · CPU · 메모리 · 장애 구간. 1분마다 `data/metrics.db`에 저장해 서버를 다시 켜도 최근 24시간이 복원됨)**, **운영 메모**, 인터페이스 상태, Ping, 설정 백업 · 이전 버전과 비교, 장비별 알람, 점검 모드 |
| 알람 | **가용성 리포트(장비 · 벤더별 장애 횟수 · 장애 시간 · 가용률 · MTTR)**, 등급별 집계, 미확인/확인/복구 필터, 검색, 개별 · 일괄 확인, 지속 시간 |
| 콘솔 | xterm.js 웹 터미널, 여러 탭, **벤더 · OS별 자주 쓰는 명령 버튼**, 모든 세션에 같이 입력, 화면 내용 복사, 세션 화면 서버 기록 |
| 토폴로지 | **장비 CSV 일괄 등록(엑셀 붙여넣기 → 이름으로 IP · 벤더 · 모델 갱신)**, 고객사별 토폴로지, 새로 만들기 · 복제 · JSON 가져오기/복사 · 삭제 |
| 기록 | 로그인 · 콘솔 · 백업 · 점검 · 알람 확인 · 토폴로지 변경 |
| 설정 | 테마(자동 · 화이트 · 다크), 지도 표시, 콘솔 글자 크기, 알림 소리 · 반복 · 팝업 · 브라우저 알림 · 등급, 서버 알림 채널, 사용자 · 권한 |
| 캘린더 | 월 · 주 · 일 · 목록 보기, 끌어서 날짜 · 시간 옮기기와 길이 바꾸기, 반복(매일 · 매주 요일 · 매월 · 매년). 장비를 지정한 작업 일정은 그 시간 동안 **자동 점검 모드**. 장비 계약 만료(`support_end`) · 지원 종료(EoL) · 변경 작업 시간이 자동으로 표시. **당직** 일정의 담당자가 지금 당직자 |
| 노션 연동 | 노션 데이터베이스와 **양방향**: 앱 → 노션(추가 · 수정 · 휴지통), 노션 → 앱(추가 · 수정 · 삭제). 정해 둔 간격(1~30분)마다 맞추고, 둘 다 고친 경우 나중에 고친 쪽이 이김 |
| 변경 관리 | 작업계획서(적용 · 롤백 · 검증 명령, 작업 시간, 위험도) → 승인 요청 → **관리자 승인** → 실행. 실행은 사전 백업 → 적용(장비 종류별 설정 모드 · 저장 자동) → 검증(기대 결과 정규식) → 사후 백업, 장비별 단계 결과 기록. 승인되면 작업 시간 동안 점검 모드 |
| 인수인계 | 교대 · 당직 인수인계 메모, 고정, 완료, 댓글, **@이름 언급** (그 사람의 개인 알림 채널로 전송) |
| 설정 표준 점검 | 최근 설정 백업을 규칙(텔넷 금지 · SSH v2 · NTP · syslog · AAA · SNMP 기본 커뮤니티 · HTTP 서버 · 배너 · VTY 시간 제한 등)과 대조해 장비 × 규칙 표로 표시. 규칙은 정규식으로 추가 · 수정 |
| OS 버전 · 취약점 | SSH 로 `show version` 을 모아 버전 정리, 수명 주기(EoS · EoL · 권장 버전) 표시, **NVD 공개 취약점(CVE)** 조회(실제 악용 표시). `NVD_API_KEY` 를 넣으면 조회 제한이 넉넉해짐 |
| IP 관리 | 관리 IP와 설정 백업의 인터페이스 주소를 자동으로 모아 대역별 사용률 · **중복 IP** · 빈 IP 표시, 예약, 미등록 대역 제안 |
| 트래픽 | **NetFlow v5 · v9 · IPFIX(UDP 2055) · sFlow v5(UDP 6343)** 수집 → 대화 · 출발지 · 목적지 · 포트 · 프로토콜별 상위, 분당 그래프 (2시간 보관) |
| 장애 보고서 | 장애마다 발생 · 연쇄 영향 · 확인 · 메모 · **직전 설정 변경 · 직전 변경 작업** · syslog 를 시간순 정리, 원인 · 조치 · 재발 방지 입력, Markdown 복사 · 인쇄 |
| **정기점검** | 전체 장비에 조회 명령을 실행(한 번에 6대)해 20개 항목을 정상 · 확인 · 이상 · 해당 없음 · 못 읽음으로 판정하고 지난 점검과 비교. 항목마다 원문과 조치 순서, 알고 있음 · 조치함 · 조치 예정 표시와 메모. 판정 기준은 토폴로지마다 따로. 점검하면서 설정 백업 가능. 문제 목록 · 전체 표를 엑셀에 붙여 넣기 또는 CSV. 대상: Cisco IOS · NX-OS · ASA, Arista, Juniper, Huawei, H3C, Aruba AOS-CX, FortiGate |
| **장비 정보 수집** | 시리얼 · 모델 · OS · 전원 · 팬 · 모듈 · 광모듈을 장비에서 읽음. 자산 목록과 다른 칸을 골라 채우기(관리자), 바뀐 부품 표시, 모든 고객사에서 시리얼 · 부품 번호로 찾기, CSV |
| **초기 설정 (현장 도구)** | 고객사 표준값(관리 VLAN, NTP, 로그 서버, 관리 대역 등)을 저장해 두고 장비 이름 · IP · 포트를 넣어 설정을 만듦. 업링크(LACP) · 단말 포트 · 안 쓰는 포트 · L3 게이트웨이. 관리 IP와 이름이 겹치는지 확인, IOS는 설정 표준 점검 규칙과 대조. 열린 콘솔에 한 줄씩 넣고 거절되면 멈춤. 비밀번호는 저장하지 않음 |
| **방문 기록** | 방문 시작부터 끝까지 접속한 장비 · 입력한 명령 · 바뀐 설정 · 알람 · 메모를 한 건으로. 작업할 장비를 고르면 전후 상태도 비교. 남은 일은 다음 방문에 이어짐. 글로 복사 |
| 일괄 명령 | 여러 장비에 조회 명령을 동시에(5~40대) 실행, 결과 검색 · 내려받기. 설정 명령은 관리자가 따로 허용해야 함 |
| 자동 탐색 | CDP · LLDP 이웃을 읽어 지도에 없는 장비 · 링크(포트 이름 포함)를 찾아 골라서 추가 |
| **랙 설계** | **전산실 평면도**(랙 끌어 배치, 냉기 · 열기 통로, 발열 · 전력 히트맵) · **랙 편집**(카탈로그 약 60종에서 끌어 앞 · 뒤 면에 장착, ↑↓ 키로 1U 이동, 되돌리기, 빈 칸 블랭킹 패널 채우기, 자동 배치 제안) · **포트를 끌어 다른 포트에 놓으면 케이블 연결**, 연결된 포트를 누르면 연결 끊기, 장비별 포트 묶음 추가 · 삭제 · **5단계 검증 RK101~RK509**(범위 · U 겹침과 깊이 · 전력과 A/B 한쪽 고장 시 부하 · PoE · 케이블 규격과 길이 · 중복 포트 · 냉각 · 무게 · 바람 방향)과 한 번에 고치기 · **3D**(EIA-310 치수의 장착 레일과 귀, 슬라이드 레일, 문, 투명, 수평 정리대와 옆 통로를 지나는 케이블, 마우스 쪽으로 확대, 높이 막대 · ↑↓ · Shift+휠로 위아래 이동) · **내보내기**(앞 · 뒤면 SVG, 배선도 SVG, 자재 목록 CSV, 라벨 · 점검 보고서 인쇄, JSON) · 관제 장비와 연결하면 상태가 랙 LED와 평면도에 표시. 카탈로그 값은 참고값 |
| **사내 AI** | 위쪽 **AI** 버튼이나 `Alt+A` 로 어느 화면에서나 여는 채팅. 장비 상태 · 이웃 · 알람 · 장애 영향 범위는 서버가 계산하고, 장애 보고서 · 과거 장애 · 변경 작업 · 인수인계 · 설정 백업 · 올린 문서 · 지식 카드(2,046장)에서 근거를 찾아 답함. 장비와 시스템 46종의 **명령어 사전**(6,586개): 뜻 · 치는 곳 · 영향, 줄여 쓴 명령, 다른 장비의 같은 명령, 비교표. "OSPF 설정 명령어"처럼 물으면 **설정 전체**(기술 161가지, 장비별 1,096개)를 확인 명령과 되돌리기까지, 증상을 말하면 **장애 대응 순서**(99가지). "주니퍼는?", "확인은?", "안 되면?"처럼 이어 물어도 앞말을 기억함. 맞는 카드가 확실하면 모델을 거치지 않고 **카드를 그대로** 보여 주고, 아니면 모델이 자료를 읽고 **번호와 함께** 답함. **show 출력을 붙여 넣으면** 이상한 곳과 다음 명령, **막연한 장애는 하나씩 되물어** 원인 후보, 서브넷 **계산**, 값을 적으면 6개 제조사 **설정 초안**(이 넷은 모델을 거치지 않음). 오타도 알아들음. "ERP가 안 돼요"는 **네트워크, 서버, DB 가운데 어디 문제인지** 가리고 담당자에게 보낼 글까지. 모르는 질문은 모른다고 하고 **질문함**에 남겨, 한 사람이 답하면 모두에게 그 답을 보여 줌. 답의 용어를 누르면 뜻, **더 쉽게** · **먼저 알아야 할 것**. 모델 없이도 쓸 수 있음(폐쇄망). 모델은 사내 Ollama 만 사용. 대시보드 **AI 요약** · 장비 상세 **AI 에게 묻기** · 지금 화면 설명 · **버튼 길 안내**(75개, 눌러야 할 버튼을 화면에 표시) · 제조사 **공식 문서(PDF)** 를 한국어로 찾아 쪽 번호와 함께 답. PDF 가 없으면 볼 문서 이름과 쪽을 안내. 대화 탭 · 지난 대화 · 창 너비 조절 · 더 자세히. 관리: AI 운영 → 사내 AI (연결 · 문서 · 용어 사전 · 정답률 시험 · 속도 재기). 자세한 내용은 `docs/ASSIST.md` |
| 협업 | 알람 **담당자 지정**, 서버 알림 채널마다 **개인 채널**(그 사람이 당직 · 담당 · 언급일 때만 받음) |
| 언어 · 모바일 · 메뉴 | 설정에서 **English** 전환(메뉴 · 제목 · 버튼 · 표 머리글), 휴대폰 화면 지원. 왼쪽 메뉴는 6개 묶음(관제 · 장비 운영 · 분석 · 점검 · 업무 · 설계 · 실습 · 시스템)으로 접고 펴며, 다른 화면으로 가면 그 묶음이 펼쳐짐 |

공통: **Ctrl K** 검색(장비 · IP · 벤더 · 명령), **Alt 1~8** 화면 이동, **Alt A** 사내 AI, **?** 단축키 도움말.

## 장애 즉시 알림

1. 서버가 `MONITOR_INTERVAL`(기본 10초)마다 모든 토폴로지의 장비를 **ICMP(ping) + 관리 포트(TCP)** 로 점검합니다 (`CHECK_METHOD`로 변경). 브라우저를 닫아도 계속 돌고, 응답 시간을 1분 간격으로 24시간 보관합니다.
2. 연속 `FAIL_THRESHOLD`(기본 2)번 실패하면 장애로 판정합니다 (한 번의 순간 끊김으로 오탐하지 않도록).
   한 번도 응답한 적 없는 장비(예시 IP, 경로 미설정, SSH 미허용)는 장애가 아니라 **연결 안 됨**(회색)으로 표시하고 알림을 보내지 않습니다.
3. 장애가 나면:
   - 열려 있는 모든 브라우저에 **즉시 푸시** → 경고음, 빨간 배너, 닫을 때까지 남는 팝업, 확인할 때까지 12초마다 반복음, 다른 창을 보고 있으면 윈도우 알림
   - 설정 화면에서 등록한 **Slack · Teams · Discord · Telegram · 이메일 · 일반 웹훅**으로 메시지 발송
4. 복구되면 복구 알림을 보내고, 장애 알람에 "복구됨"과 지속 시간이 붙습니다.
5. **점검 모드**로 지정한 장비는 알림을 보내지 않습니다 (기간이 지나면 자동 해제).

## 설치

### 윈도우 PC에서 운영 (권장 순서)
1. Python 3.12 설치 (Microsoft Store 또는 python.org · "Add to PATH" 체크)
2. `start-fabricops.bat` 더블클릭 → 처음 한 번 패키지 설치 · **admin 비밀번호 설정**(두 번 입력, 10자 이상 · 대/소문자 · 숫자 · 특수문자 중 3종류) · HTTPS 인증서 생성과 이 PC에서 신뢰할지 선택 · Syslog용 방화벽(UDP 514) 열기 여부 선택 → 브라우저가 `https://localhost:8080` 으로 열림
   - 비밀번호를 잊으면 `start-fabricops.bat /resetpw` (계정 잠금도 함께 풀림)
3. `install-autostart.bat` → Windows 로그인 시 자동 실행(최소화) + 전원 연결 시 절전 끄기 선택. 해제는 `uninstall-autostart.bat`
4. 프로그램이 비정상 종료되면 10초 뒤 자동으로 다시 시작합니다. 창을 닫으면 관제가 멈춥니다.
5. 옵션은 `data\env.txt` 에 `KEY=VALUE` 로 적습니다. 예) 다른 PC에서도 보려면 `LISTEN=0.0.0.0`, 포트 변경 `PORT=8080`, Syslog 끄기 `SYSLOG_PORT=0`, 점검 주기 `MONITOR_INTERVAL=10`, HTTPS 끄기 `HTTPS=0`, 자동 로그아웃 `SESSION_IDLE_MIN=30`, 콘솔 자동 끊기 `CONSOLE_IDLE_MIN=30`, 계정 잠금 `LOGIN_LOCK_FAILS=5` · `LOGIN_LOCK_MIN=15`

> 500대 이상을 관리할 때는 상태 · 지표 수집을 Zabbix에 맡기세요. Zabbix 없이도 ICMP · SSH 포트로 장애는 잡지만(동시 48대씩), CPU · 메모리 · 포트 트래픽은 Zabbix가 있어야 보입니다.

### Zabbix 연결 (처음 설치하는 경우)
1. Zabbix 7.0 LTS 를 별도 서버(또는 VM)에 설치합니다. 장비에서 SNMP v2c read community 를 켜 두세요.
2. Zabbix 웹 → 사용자 설정 → **API 토큰** 만들기 (Admin 권한 계정)
3. FabricOps → 설정 → Zabbix 연동 → 주소(`http://Zabbix서버/zabbix`)와 토큰 입력 → **연결 확인 후 저장**
4. 같은 화면의 **Zabbix에 장비 등록** → SNMP community 입력 → 미리 보기에서 장비별 템플릿 확인 → 등록. 벤더 · OS에 맞는 Zabbix 기본 템플릿(Cisco IOS · Juniper · Arista · Huawei VRP · HP Comware · FortiGate · Extreme EXOS · MikroTik …)을 자동으로 고르고, 없으면 `Network Generic Device by SNMP`, 모든 장비에 `ICMP Ping` 을 붙입니다. 호스트 그룹 `FabricOps/토폴로지 이름` 으로 들어갑니다.
5. 몇 분 뒤부터 장비 상세 → **인터페이스** 탭에 실제 포트 상태 · 트래픽 · 오류, 포트를 누르면 1시간~7일 트래픽 그래프가 나옵니다.

### 장비 Syslog 보내기 (예)
| 벤더 | 설정 |
|---|---|
| Cisco IOS/IOS-XE · NX-OS | `logging host <PC IP>` · `logging trap warnings` |
| Aruba AOS-CX | `logging <PC IP> severity warning` |
| Juniper | `set system syslog host <PC IP> any warning` |
| FortiGate | `config log syslogd setting` → `set status enable` · `set server <PC IP>` |
| Huawei / H3C | `info-center loghost <PC IP>` |

### 리눅스 서버 + Docker (운영용)
```bash
cp .env.example .env
python3 -c "import secrets;print(secrets.token_hex(32))"   # 나온 값을 SECRET_KEY 에
vi .env                                                      # ADMIN_PASSWORD, SECRET_KEY 채우기
docker compose up -d --build
```
브라우저에서 `https://서버IP:8080` → `admin` / 정한 비밀번호로 로그인. (인증서는 `data/tls` 에 자동 생성 · 사내 인증서로 교체 가능 · 리버스 프록시 뒤라면 `.env` 에 `HTTPS=0`)

### Docker 없이
```bash
cd backend && python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
export ADMIN_PASSWORD=... SECRET_KEY=... DATA_DIR=../data
uvicorn app:app --host 0.0.0.0 --port 8080
```

## 노션 연동

1. 노션 → 설정 → 연결 → **내 Integration 만들기** → 내부용으로 만들고 토큰(`ntn_…`)을 복사합니다.
2. 일정용 데이터베이스(표 · 캘린더 보기 아무거나)를 열고 ··· → **연결 추가** → 방금 만든 Integration 을 고릅니다.
3. FabricOps 설정 → **노션 캘린더 연동**에 토큰과 데이터베이스 주소를 붙여 넣고 [연결 확인] → [필요한 속성 추가](날짜 · 종류 · 담당 · 장비 · 메모 · FabricOps ID) → 자동 동기화 켜기.
4. 이 PC가 인터넷(api.notion.com)에 나갈 수 있어야 합니다. 노션 쪽 변경은 정한 간격마다 가져옵니다(실시간 아님).

## 현장 도구

| 탭 | 내용 |
|---|---|
| 연결 진단 | 이 PC의 IP · 게이트웨이 · DNS와 흔한 문제(169.254 주소, 게이트웨이 무응답), 핑 · 포트 · DNS · 경로 · MTU · 인증서, 서브넷 계산과 나누기 |
| 포트 찾기 | IP나 MAC → ARP 표 → MAC 표 → CDP · LLDP 이웃을 따라 단말이 붙은 스위치 포트와 VLAN |
| 작업 전후 비교 | 인터페이스, 이웃, OSPF, BGP, HSRP, 포트 채널, STP, 라우팅, VLAN, MAC, ARP, 버전, 설정. 시간처럼 늘 바뀌는 값은 빼고 비교 |
| 콘솔 케이블 | USB 시리얼. 속도 자동 찾기, 줄 단위 붙여넣기, Break 신호, 화면 기록. FabricOps가 켜진 그 PC의 브라우저에서만 |
| 파일 서버 | SCP · TFTP. 켤 때마다 새 계정, 허용한 장비만, 5분에서 4시간 뒤 자동으로 꺼짐, MD5 · SHA512, 장비에 넣을 copy 명령 |
| 접속 계정 | 토폴로지마다 공통 계정과 장비별 계정, enable 비밀번호, 접속 시험, SSH 지문 확인과 초기화 |

사용 방식은 두 가지입니다. **노트북**은 고른 현장 하나만 점검하고, 게이트웨이 IP나 MAC이 바뀌면 멈춥니다. **서버**는 모든 토폴로지를 계속 점검합니다. 보안 · 백업 메뉴에서 바꿉니다.

### 로그인하지 않아도 켜지게 (Windows 관제 서버)

1. `C:\FabricOps` 같은 폴더에 두고 `start-fabricops.bat`으로 한 번 켜서 관리자 비밀번호를 정한 뒤 창을 닫습니다. Python은 "모든 사용자용"으로 설치하는 것이 좋습니다.
2. 다른 PC에서도 열려면 `data\env.txt`에 `LISTEN=0.0.0.0`과 `ALLOW_NETS=<관리자 PC 대역>`을 적습니다.
3. `install-server.bat`을 실행합니다. 부팅할 때 권한이 적은 내장 계정(LOCAL SERVICE)으로 켜지고, `data` 폴더는 관리자와 설치한 사용자만 열 수 있게 됩니다. 되돌리려면 `uninstall-server.bat`.

## 처음 설정할 것

1. **장비 IP 확인**: 기본 토폴로지의 관리 IP는 OOB 10.99.12.0/24에서 차례로 붙인 예시입니다. 편집 모드에서 실제 IP로 바꾸세요.
2. **장비 계정**: 현장 도구 → 접속 계정에서 토폴로지마다 등록하고 [모두 접속 시험]을 누릅니다. 콘솔 접속 창에 직접 입력해도 됩니다(저장 안 함). 설정 백업 · 일괄 명령 · 포트 찾기가 이 계정을 씁니다.
3. **Zabbix 연동**(권장): 설정 → Zabbix 연동에서 주소 · API 토큰 입력(또는 `.env`의 `ZABBIX_URL` · `ZABBIX_TOKEN`). 장비 이름과 같은 Zabbix 호스트를 찾아 접속 불가 · 트리거 · CPU/메모리/온도를 가져옵니다. 이름이 다르면 장비 속성의 `Zabbix 이름`에 적으세요.
4. **알림 채널**: 설정 → 서버 알림 채널 → 채널 추가 → 저장 → 테스트 발송.
5. **사용자**: 설정 → 사용자 추가. `관리자` 전체, `운영자` 콘솔 · 알람 확인 · 점검 · 백업 · Ping, `조회 전용` 보기만.

## 시뮬레이션 랩과 실제 에뮬레이션

| | 시뮬레이션 랩 (FabricOps) | PNETLab · EVE-NG |
|---|---|---|
| 무엇 | 설정을 읽어 경로 · VLAN · ACL · NAT를 계산하는 모델 | 실제 장비 OS(IOL · vIOS · NX-OSv 등) |
| 장점 | 설치 없이 바로, 112대도 즉시 계산, 홉마다 차단 이유 표시, ASA 보안 수준 · 상태 추적과 로드밸런서 VIP 분산(헬스체크 · 분산 방식)까지 계산 | 실제 동작 그대로 |
| 한계 | 수렴 시간은 타이머 · 감지 방식으로 계산한 값(패킷 단위 재현이 아님), 지터 · 큐 깊이는 없음. DMVPN은 허브 경유로 계산, VXLAN 멀티캐스트 underlay · 인증서(PKI) IPsec · SSL VPN · L2VPN(VPLS · 의사회선) · IPv6 · 경로 맵 · 정책 라우팅은 없음. OSPF 는 모든 영역을 한 영역처럼 계산, MST 는 VLAN 마다 따로 계산. QoS 는 속도(Mbps) 기준 배분이라 큐 깊이 · WRED 는 반영 안 함. SNMP 는 system · 인터페이스 · 주소 · 경로 MIB 만. 벤더 문법은 자주 쓰는 설정 위주(모든 옵션은 아님), SR OS 는 한 줄 전체 경로(`/configure router isis ...`) 형식만. 받기는 하지만 반영하지 않는 명령이 있음(enable secret, banner, line …) | 이미지 · 서버 자원 필요 |

랩은 학습 · 설계 검증용 모델이며 실제 IOS가 아닙니다. 랩에서 만든 설정은 "설정 보기 · 내보내기"로 꺼내 PNETLab에서 최종 검증하세요.

## 링크 사용률

- 링크마다 대역폭(Mbps)과 양쪽 포트 이름을 편집 모드에서 넣을 수 있습니다. 비우면 종류별 기본값(UTP 1G · Fiber 10G · HA 40G · 전용선 1G · 터널 500M)을 씁니다.
- 실시간 모드 + Zabbix: 포트 이름이 있는 링크는 그 인터페이스의 "Bits received / sent" 항목으로 사용률을 계산해 지도에 색 · 굵기 · 점 속도로 표시합니다.
- 데모 모드: 예시 업무 트래픽으로 계산한 값입니다. 시뮬레이션 모드: 넣은 흐름으로 계산한 값입니다.

## 벤더 · 모델 정보

기본 토폴로지의 벤더 · 모델은 완료보고서 "장비 물리 사양" 표를 따릅니다. 표에 없는 장비(경상 지사 · 물류센터 · 지점 장비, 서버 OS 등)는 구성도를 보고 추정했고, 화면에 **추정** 표시가 붙습니다. 편집 모드에서 실제 값으로 바꾸면 표시가 사라집니다.

## 토폴로지 JSON 형식

```json
{
  "id": "acme-hq", "name": "ACME 본사", "customer": "ACME",
  "groups": [{ "id": "g1", "label": "코어", "x": 0, "y": 0, "w": 400, "h": 300, "style": "box" }],
  "nodes": [{ "id": "CORE-1", "name": "CORE-1", "type": "nexus", "x": 100, "y": 100,
              "vendor": "Cisco", "model": "Nexus 9336C-FX2", "os": "NX-OS", "site": "본사", "role": "코어",
              "ip": "10.99.12.11", "mgmt": { "host": "10.99.12.11", "port": 22 }, "zabbix": "hq-core-1" }],
  "links": [{ "a": "CORE-1", "b": "CORE-2", "kind": "ha" }]
}
```
- `type`: router, l3switch, l2switch, firewall, nexus, l4, server, pc, ap, pda, tunnel
- `kind`: utp, fiber, ha, leased, tunnel · `style`: box, outer
- `os`에 따라 콘솔 명령 버튼과 백업 명령이 바뀝니다 (IOS-XE, NX-OS, FTD, AOS-CX, Alteon OS, ISE, FMC, Ubuntu, Windows Server …)

## 저장되는 파일 (`data/`)

| 경로 | 내용 |
|---|---|
| `topologies/*.json` · `history/` · `trash/` | 토폴로지, 저장 직전 버전, 삭제본 |
| `labs/*.json` | 시뮬레이션 랩 (관제 · 알림 대상 아님) |
| `events.jsonl` | 장애 · 복구 이벤트 |
| `audit.jsonl` | 작업 기록 |
| `sessions/*.log` | 콘솔 세션 화면 기록 |
| `backups/<토폴로지>/<장비>/*.txt` | 설정 백업 |
| `users.json` · `settings.json` · `maintenance.json` · `credentials.json` | 사용자, 알림 채널, 점검 모드, 장비 계정 (비밀 값은 암호화) |
| `snmp.json` · `snmp_secrets.json` · `metrics.db` · `oids.json` | SNMP 수집 대상, 커뮤니티 문자열(암호화), SNMP 수치와 지도 상태 이력(SQLite), 직접 추가한 OID 프로필 |
| `brain/` | 자체 AI 학습 결과, 실제 syslog 기록(`timeline.jsonl`) |
| `admin.json` | 관리자 비밀번호 해시 |
| `field.json` · `snaps/` · `files/` · `heartbeat.json` · `backup_state.json` | 사용 방식과 지금 현장, 작업 전후 상태(암호화), 장비에 넣을 파일, 관제 멈춤 감시 주소(암호화), 마지막 자동 백업 |
| `master.key` | 비밀 값 암호화 키 (Windows는 현재 사용자 계정에 묶여 보관) |
| `tls/cert.pem` · `tls/key.pem` | HTTPS 인증서 (사내 인증서로 바꿔 넣어도 됨) |
| `ssh_hostkeys.json` · `lockout.json` | 장비 SSH 호스트 키 지문, 계정 잠금 상태 |
| `x_calendar.json` · `x_changes.json` · `x_notes.json` | 캘린더, 변경 요청, 인수인계 |
| `x_rules.json` · `x_lifecycle.json` · `x_subnets.json` · `x_ipres.json` · `x_incidents.json` | 점검 규칙, 수명 주기, IP 대역 · 예약, 장애 보고서 |
| `notion.json` · `versions.json` · `cve_cache.json` | 노션 연동(토큰 암호화), 수집한 OS 버전, 취약점 조회 캐시 |

백업은 보안 · 백업 메뉴의 전체 백업을 쓰세요. Windows에서는 `master.key`가 사용자 계정에 묶여 있어서 `data/` 폴더만 복사해 다른 PC로 옮기면 저장한 비밀번호가 풀리지 않습니다.

## 보안

- **HTTPS 기본 사용**: 처음 실행 때 `data\tls` 에 자체 서명 인증서를 만들고(이 PC 이름 · IP 포함), 원하면 이 PC의 신뢰 저장소에 넣어 경고 없이 열립니다. 다른 PC에서 접속할 때는 그 PC에도 `cert.pem` 을 신뢰하도록 넣거나 사내 인증서를 쓰세요. 쿠키는 `Secure · HttpOnly · SameSite=Strict`, HSTS 적용.
- **비밀 값 암호화**: 장비 비밀번호(`credentials.json`), 알림 채널 토큰 · 웹훅 주소, Zabbix 토큰, EVE 비밀번호는 파일에 `enc:v1:…` 로 암호화해 저장합니다. `credentials.json` 에 평문으로 적어 넣어도 서버가 읽는 즉시 암호화합니다. 키(`data\master.key`)는 Windows에서 DPAPI로 현재 사용자 계정에 묶이므로, **다른 PC · 다른 계정으로 `data` 폴더를 옮기면 비밀 값을 다시 입력**해야 합니다(옮겨야 하면 `FABRICOPS_MASTER_KEY` 환경변수로 같은 키 지정).
- **로그인 보호**: 같은 계정이 5번 틀리면 15분 잠금(관리자가 설정 → 사용자에서 잠금 해제, admin은 `/resetpw`), 같은 IP가 5분에 10번 넘게 틀리면 잠시 차단, 30분 동안 아무 작업이 없으면 자동 로그아웃, 비밀번호는 10자 이상 · 3종류 섞기.
- **SSH 호스트 키 고정**: 장비에 처음 접속할 때 호스트 키 지문을 `ssh_hostkeys.json` 에 기억하고, 나중에 키가 바뀌면 접속을 거부합니다(장비 교체가 맞으면 그 줄을 지우거나 `DELETE /api/ssh-hostkeys/<주소:포트>`). 사내 known_hosts 가 있으면 `SSH_KNOWN_HOSTS` 경로를 우선 사용합니다.
- **브라우저 보호 헤더**: Content-Security-Policy(외부 스크립트 · 인라인 스크립트 차단), X-Frame-Options, nosniff, Referrer-Policy.
- **CSRF · 소켓 하이재킹 차단**: 상태를 바꾸는 요청과 WebSocket 은 Origin 이 이 서버 주소와 같아야 하고(`TRUSTED_ORIGINS` 로 추가), 본문은 `application/json` 만 받습니다 — 같은 PC 의 다른 포트 페이지도 막힘.
- **세션**: 로그인마다 새 세션 ID, 로그아웃하면 서버에서 그 세션을 폐기(쿠키를 복사해 둬도 못 씀), 비밀번호 변경 · 계정 삭제 시 그 사용자의 다른 세션 모두 끊김, 활동이 있어도 12시간(`SESSION_MAX_HOURS`) 뒤 다시 로그인. 사용자 메뉴 → "다른 곳의 로그인 모두 끊기".
- **변경 관리**: 승인 상태는 서버만 바꿈, 승인할 때 대상 · 명령의 지문을 저장해 승인 뒤 바뀌면 실행 거부, 승인 대기 중 고치면 초안으로 돌아감, 자가 승인은 기록에 남음.
- **일괄 명령**: 조회 명령만 허용하는 검사에서 `;` `|` 리다이렉트 · `| redirect/save/tee` · 설정 변경 단어를 거부.
- **사용자 정규식 시간 제한**: 점검 규칙 · 검증 기대값 · 수명 주기 모델 정규식은 0.5초(`REGEX_TIMEOUT`) 넘으면 중단 — 정규식 하나로 서버가 멈추지 않음.
- **입력 크기 · 형식**: 요청 본문 12MB(`MAX_BODY_MB`), 토폴로지 · 랩 장비 ID 는 영문 · 숫자 · `_ . : -` 만, 관리 주소 형식 검사.
- **수신 보호**: syslog 출발지마다 초당 200건 · 장비마다 5분 20건 알람 상한, NetFlow/sFlow 장비 · 대화 수 상한 (`*_KNOWN_ONLY=true` 면 등록된 장비만).
- **작업 기록 해시 사슬**: 줄마다 앞 줄 해시를 이어 써서 `GET /api/audit/verify` 로 고친 · 지운 줄을 찾음. 없는 계정으로 로그인 실패하면 입력한 이름 대신 "(없는 계정)"으로 기록.
- **HTTPS 인증서**: 서버 전용 인증서(CA 아님) — 예전 버전의 CA 인증서는 시작할 때 신뢰 저장소에서 지우고 바꿉니다. 메일(SMTP)은 서버 인증서를 검증합니다.
- **Docker**: 루트가 아닌 계정(uid 10001) · 읽기 전용 루트 파일 시스템 · `no-new-privileges` · 커널 권한은 ping 용 NET_RAW 만.
- **2단계 인증(TOTP)**: 설정 → 2단계 인증 (Google/Microsoft Authenticator), 복구 코드 10개, 코드 재사용(리플레이) 거부, 관리자가 초기화. `REQUIRE_2FA=admin|all` 이면 등록 전에는 아무것도 못 함.
- **비밀번호**: 흔한 단어 · 키보드 순서 · 반복 · 사용자 이름 포함 거부, 최근 5개 재사용 금지, 만료(`PASSWORD_MAX_DAYS`) 시 바꿀 때까지 다른 기능 잠김. 잠금은 계정+IP 별(남이 admin 을 잠가 버리지 못함) + 여러 IP 합계 상한(`LOGIN_LOCK_GLOBAL`).
- **고객사 자료 완전히 지우기**: 토폴로지를 지울 때 고르면 계정 · 설정 백업 · 점검 · 방문 · 콘솔 기록까지 지움(관리자, 이름을 다시 입력).
- **저장 데이터 암호화**: 설정 백업 · 콘솔 세션 기록 · 사용자 2FA 키를 master.key 로 암호화 저장, 조회 전용에게는 백업의 비밀 값(******** ) 가림, 콘솔 기록 180일 뒤 삭제.
- **밖으로 나가는 요청 검사(SSRF)**: 웹훅 · Zabbix · EVE 주소로 클라우드 메타데이터 · 링크로컬 · 루프백 · http/https 외 프로토콜 금지(보낼 때마다 다시 확인), 오류 문구의 토큰 · 주소 경로 가림.
- **접속 제한**: `ALLOW_NETS`(허용 대역), `ALLOWED_HOSTS`(Host 이름 — DNS rebinding 방지, 이 PC 전용이면 자동), WebSocket 1MB · 동시 접속 400 제한.
- **보안 알림**: 계정 잠금 · 처음 보는 주소의 관리자 로그인 · 2FA 끄기/초기화 · 복구 코드 사용 · 작업 기록 변조(매일 확인)를 알람과 알림 채널로. `AUDIT_SYSLOG` 로 작업 기록을 SIEM 에도.
- **기타**: 로그인 전에는 /api/health 가 최소 정보만, 예상 못 한 오류는 내부 내용 숨김, HTTPS 면 `__Host-` 쿠키 · `upgrade-insecure-requests`, ADMIN_PASSWORD 환경변수는 처음 한 번만(화면에서 바꾼 비밀번호 · 2FA 가 재시작 때 되돌아가지 않음), `start-fabricops.bat /rotate` 로 세션 키 교체.
- 서버는 관리망 안에만 두고 인터넷에 직접 열지 마세요.
- 인터넷이 막힌 망에서도 화면이 동작합니다 (xterm.js는 `frontend/vendor/`에 포함, 글꼴만 시스템 글꼴로 대체).
