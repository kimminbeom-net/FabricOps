# 데이터센터와 SD-WAN
# 공식 문서를 읽고 직접 쓴 요약. 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)"

## vpc-peerlink | vPC Peer-Link 가 끊어짐 | vpc peerlink 피어링크 keepalive secondary 이중 액티브 dual-active | cisco-nexus-9000-series-nx-os-interfaces-configuration-guide-release-106x:293-296
Peer-Link 만 끊기고 keepalive 는 살아 있으면 Secondary 가 자기 vPC 포트를 내려 루프와 이중 동작을 막습니다. 한 대에만 연결된 서버(orphan)가 Secondary 에 있으면 통신이 끊깁니다.
둘 다 끊기면 양쪽이 모두 Primary 로 동작하는 dual-active 가 되어 위험합니다.
확인: show vpc brief, show vpc peer-keepalive, show port-channel summary.
예방: Peer-Link 는 10G 이상 전용 포트 두 개 이상으로 묶고, keepalive 는 Peer-Link 를 지나지 않는 별도 경로(보통 mgmt0, management VRF)로 둡니다.

## vpc-autorecovery | vPC auto-recovery 를 쓰는 때와 설정 | auto-recovery reload-delay 정전 한대만 복구 240초 자동 복구 | cisco-nexus-9000-series-nx-os-interfaces-configuration-guide-release-106x:314-315
두 가지 상황에 필요합니다. 1) 정전으로 두 대가 다 꺼졌다가 한 대만 살아났을 때, 기다린 뒤 그 한 대가 Primary 를 맡아 vPC 를 올림 2) Peer-Link 가 끊긴 뒤 Primary 까지 죽었을 때, keepalive 를 3번 연속 놓치면 Secondary 가 역할을 넘겨받음.
설정: vpc domain <번호> 아래 auto-recovery. 대기 시간은 auto-recovery reload-delay <초>, 기본 240초(240~3600).
두 대 모두 설정하고 copy running-config startup-config 로 저장해야 재부팅 뒤에도 동작합니다. 확인: show vpc brief 의 Auto-recovery status.

## vpc-consist | vPC 일관성 검사 실패 | consistency type1 type2 불일치 suspend graceful | cisco-nexus-9000-series-nx-os-interfaces-configuration-guide-release-106x:303
Type 1 값이 다르면 vPC 포트가 내려갑니다. graceful consistency check 가 기본으로 켜져 있어 이때 Secondary 쪽만 내려갑니다. Type 2 는 경고만 나오지만 이상 동작의 원인이 됩니다.
확인: show vpc consistency-parameters global, show vpc consistency-parameters interface port-channel <번호>, VLAN 별은 show vpc consistency-parameters vlans.
흔한 차이: STP 모드와 설정, MTU, 허용 VLAN, native VLAN, LACP 모드, 속도.
두 대에 같은 변경을 연달아 넣어야 하므로 작업 시간에 진행합니다.

## vpc-peergateway | vPC 에서 특정 서버나 NAS 만 외부 통신이 안 됨 | peer-gateway hsrp 게이트웨이 mac nas 스토리지 일부 통신 | cisco-nexus-9000-series-nx-os-troubleshooting-guide-106x:61-65
일부 NAS 와 로드밸런서는 게이트웨이 주소를 ARP 로 묻지 않고, 받은 패킷의 출발지 MAC(스위치 한 대의 실제 MAC)으로 답을 보냅니다. 그 패킷이 다른 피어로 들어가면 vPC 루프 방지 규칙 때문에 버려질 수 있습니다.
조치: 양쪽 vpc domain 아래 peer-gateway 를 켭니다. 상대 MAC 으로 온 패킷도 자기가 처리합니다.
확인: show vpc brief 의 Peer gateway.

## vpc-setup | vPC 기본 설정 순서 | vpc 구성 domain peer-keepalive peer-link feature 설정 방법 | cisco-nexus-9000-series-nx-os-interfaces-configuration-guide-release-106x:294-298
순서: 1) feature vpc, feature lacp 2) vpc domain <번호> 아래 peer-keepalive destination <상대mgmt IP> source <내 IP> vrf management 3) 두 대 사이 포트를 port-channel 트렁크로 묶고 vpc peer-link 4) 서버나 스위치 쪽 port-channel 에 vpc <번호>.
도메인 번호는 두 대가 같아야 하고, 서로 연결된 다른 vPC 쌍과는 달라야 합니다. 이 번호로 vPC 시스템 MAC 을 만들기 때문입니다.
역할은 role priority 가 낮은 쪽이 Primary 입니다. 권장: peer-gateway, auto-recovery, delay restore, ip arp synchronize.

## vpc-orphan | vPC 한쪽에만 연결된 서버(Orphan 포트) | orphan 단일 연결 서버 단독 suspend | cisco-nexus-9000-series-nx-os-interfaces-configuration-guide-release-106x:343
한 대에만 연결된 장비는 Peer-Link 장애 때 Secondary 쪽이면 고립됩니다.
확인: show vpc orphan-ports. 가능하면 서버를 두 대에 나눠 연결하고, 안 되면 Primary 쪽에 연결합니다.
서버가 액티브/스탠바이로 두 대에 나눠 연결된 경우에는 vpc orphan-ports suspend 로 Secondary 포트를 함께 내려 다른 쪽으로 넘어가게 합니다.

## vpc-routing | vPC 위에서 OSPF, BGP 이웃 맺기 | layer3 peer-router 라우팅 이웃 방화벽 라우터 vpc 동적 라우팅 | cisco-nexus-9000-series-nx-os-interfaces-configuration-guide-release-106x:329
vPC 로 연결된 라우터나 방화벽이 두 스위치와 각각 라우팅 이웃을 맺으려면 vpc domain 아래 peer-gateway 와 layer3 peer-router 가 양쪽에 필요합니다.
더 단순한 방법은 라우터를 스위치마다 별도의 라우팅 포트로 연결하는 것입니다.

## vpc-upgrade | vPC 로 묶인 Nexus 두 대 업그레이드 | vpc upgrade 순서 issu 무중단 한대씩 | cisco-nexus-9000-series-nx-os-software-upgrade-and-downgrade-guide-106x:11-17
한 번에 한 대씩 합니다. 서버가 두 대에 나눠 연결되어 있으면 한 대가 재부팅해도 통신이 유지됩니다.
준비: 릴리스 노트의 업그레이드 경로, 설정 백업, show vpc brief 정상 확인, orphan 포트 확인.
영향 확인: show install all impact nxos bootflash:<이미지>. disruptive 면 재부팅됩니다.
실행: install all nxos bootflash:<이미지>. 끝나면 show vpc brief, show version, show interface status 를 확인하고 다음 장비로 갑니다. 작업 중에는 양쪽 설정을 바꾸지 않습니다.

## nxos-install | Nexus 9000 업그레이드 명령 | install all nxos epld 이미지 확인 impact | cisco-nexus-9000-series-nx-os-software-upgrade-and-downgrade-guide-106x:8-11
순서: 1) show version, dir bootflash: 로 버전과 남은 용량 확인 2) 이미지 복사 후 show file bootflash:<이미지> sha512sum 으로 검증 3) show install all impact nxos bootflash:<이미지> 4) install all nxos bootflash:<이미지>.
non-disruptive 를 지원하는 조합인지는 impact 결과로 판단합니다. EPLD(하드웨어 펌웨어)도 함께 올려야 하는 경우가 있습니다.
내릴 때는 show incompatibility nxos bootflash:<이미지> 로 지원하지 않는 설정을 먼저 지웁니다.

## nxos-checkpoint | Nexus 설정 되돌리기 | checkpoint rollback nxos 설정 복구 차이 |
작업 전: checkpoint before. 차이 보기: show diff rollback-patch checkpoint before running-config.
되돌리기: rollback running-config checkpoint before atomic. atomic 은 하나라도 실패하면 아무것도 바꾸지 않습니다.
체크포인트는 재부팅하거나 write erase 하면 사라지므로 파일로도 저장합니다: checkpoint file bootflash:before.cfg.

## nxos-feature | Nexus 에서 명령이 안 먹힘 | feature 활성화 invalid command ospf bgp hsrp interface-vlan lacp | cisco-nexus-9000-series-nx-os-unicast-routing-configuration-guide:155
NX-OS 는 기능을 켜야 명령이 나타납니다. 예: feature ospf, feature bgp, feature interface-vlan, feature hsrp, feature lacp, feature vpc, feature bfd.
확인: show feature. 켜는 순간 라이선스가 필요할 수 있으니 show license usage 도 봅니다.
IOS 와 다른 점: 저장은 copy running-config startup-config, 관리 포트는 management VRF 라서 ping 과 copy 에 vrf management 를 붙입니다.

## nxos-ethanalyzer | Nexus CPU 로 오는 패킷 보기 | ethanalyzer 캡처 cpu supervisor inband 프로토콜 | cisco-nexus-9000-series-nx-os-troubleshooting-guide-106x:194
라우팅 프로토콜, ARP, STP 처럼 스위치 CPU 가 처리하는 패킷을 봅니다. 통과하는 데이터 트래픽은 보이지 않으므로 그때는 SPAN 이나 ELAM 을 씁니다.
명령: ethanalyzer local interface inband display-filter "ospf" limit-captured-frames 50. 관리 포트는 interface mgmt.
파일 저장: write bootflash:cap.pcap.

## nxos-drops | Nexus 포트에서 드롭이 생김 | output discard 큐 버퍼 queuing drop 마이크로버스트 |
확인: show interface <포트> 의 input/output discard, show queuing interface <포트> 로 큐별 드롭, 하드웨어 쪽은 show hardware internal errors.
output discard 는 여러 포트에서 한 포트로 몰리거나 빠른 포트에서 느린 포트로 보낼 때 생깁니다. 평균 사용률이 낮아도 순간 폭주(microburst)로 생길 수 있습니다.
조치: 회선 증설, 경로 분산, QoS 로 중요한 트래픽 보호. input discard 는 VLAN 불허나 STP 차단으로도 늘어나므로 설정부터 봅니다.

## vxlan-basic | VXLAN EVPN 이 필요한 이유와 구성 | vxlan evpn vtep vni nve 스파인 리프 오버레이 언더레이 | cisco-nexus-9000-series-nx-os-vxlan-configuration-guide-release-106x:39-43
L2 네트워크를 라우팅망 위에 터널로 얹어, 랙이 달라도 같은 VLAN 처럼 쓰게 합니다. VLAN 4094개 한도를 넘고 STP 로 막히는 링크가 없습니다.
구성: 언더레이(OSPF 또는 BGP 로 루프백끼리 통신), VTEP(리프의 nve1 인터페이스), VNI(가상 네트워크 번호), BGP EVPN(MAC 과 IP 위치를 서로 알려 줌).
모든 리프가 같은 게이트웨이 IP 와 MAC 을 쓰는 Distributed Anycast Gateway 로 서버가 옮겨 다녀도 게이트웨이가 바뀌지 않습니다.

## vxlan-trouble | VXLAN 통신이 안 될 때 확인 순서 | nve peers evpn 이웃 vni down mtu 50바이트 peer 피어 안 보여 | cisco-nexus-9000-series-nx-os-vxlan-configuration-guide-release-106x:208
순서: 1) 리프끼리 루프백 ping 2) show bgp l2vpn evpn summary 로 EVPN 이웃 3) show nve peers 의 상대가 Up 4) show nve vni 의 상태 5) show l2route evpn mac all 과 show mac address-table 로 MAC 학습.
MTU: VXLAN 헤더로 약 50바이트가 늘어납니다. 스파인과 리프 사이 모든 포트를 9216 으로 둡니다. 작으면 ping 은 되는데 큰 전송만 실패합니다.
브로드캐스트 전달 방식(멀티캐스트 그룹 또는 ingress replication)이 모든 VTEP 에서 같아야 합니다.

## ospf-refbw-nx | Nexus 와 Catalyst 의 OSPF 비용 차이 | nxos reference bandwidth 40g 비용 혼용 | cisco-nexus-9000-series-nx-os-unicast-routing-configuration-guide:196
NX-OS 의 기준 대역폭은 40Gbps, IOS 는 100Mbps 가 기본입니다. 섞어 쓰면 같은 10G 회선의 비용이 달라 경로가 의도와 다르게 잡힙니다.
모든 장비에 같은 값을 넣습니다. NX-OS: router ospf <이름> 아래 auto-cost reference-bandwidth 100 Gbps. IOS: auto-cost reference-bandwidth 100000.

## aci-basic | ACI 기본 용어 | aci apic 테넌트 vrf bd epg contract 용어 구조 | cisco-apic-basic-configuration-guide-61x:62-68
Tenant(고객이나 부서) 안에 VRF(라우팅 구역), 그 안에 BD(Bridge Domain, L2 구역과 게이트웨이 서브넷), 그 안에 EPG(같은 정책을 쓰는 서버 묶음)가 있습니다.
EPG 가 다르면 기본으로 통신이 막힙니다. Contract 로 허용할 포트를 정하고 한쪽은 제공(provide), 다른 쪽은 사용(consume)으로 연결합니다.
물리 포트 연결은 VLAN pool → Domain → AAEP → Interface Policy Group → Interface Profile 순서로 묶습니다.

## aci-trouble | ACI 에서 서버끼리 통신이 안 됨 | epg contract 통신 안됨 endpoint fault 확인 |
순서: 1) EPG 의 Operational 탭에서 서버(endpoint)가 학습됐는지. 없으면 포트 정책, VLAN pool, 정적 포트 연결을 봅니다 2) 두 EPG 사이에 Contract 가 제공과 사용으로 모두 연결됐는지 3) BD 에 게이트웨이 서브넷이 있는지 4) Faults 탭.
빠른 분리: Contract 문제인지 보려면 시험용으로 모두 허용하는 Contract 를 잠깐 연결합니다. 차단 기록은 리프에서 show logging ip access-list internal packet-log deny 로 봅니다.

## aci-l3out | ACI 에서 외부로 나가는 통신이 안 됨 | l3out 외부 연결 advertised externally external epg 서브넷 | cisco-apic-layer-3-networking-configuration-guide-61x:405
확인: 1) L3Out 의 라우팅 이웃이 맺어졌는지 2) BD 서브넷이 Advertised Externally 로 표시됐는지 3) BD 에 그 L3Out 이 연결됐는지 4) 외부 EPG 에 External Subnets for the External EPG 로 상대 대역이 있는지(전체는 0.0.0.0/0) 5) 내부 EPG 와 외부 EPG 사이 Contract.
이 가운데 하나라도 빠지면 한쪽 방향만 되거나 전혀 되지 않습니다.

## sdwan-basic | SD-WAN 구성 요소와 역할 | sdwan manager controller validator vmanage vsmart vbond omp tloc | systems-interfaces-guide-17-x:213
Manager(옛 vManage): 설정과 감시 화면. Controller(vSmart): 경로와 정책을 OMP 로 전달. Validator(vBond): 새 장비를 인증하고 연결을 안내. Edge: 지점 라우터.
VPN 0 은 회선(전송) 쪽, VPN 512 는 관리용, 나머지 번호가 업무용입니다.
TLOC 은 장비의 System IP, 회선 색(color), 캡슐화를 합친 값으로 회선 하나를 가리킵니다.

## sdwan-trouble | SD-WAN 지점이 연결되지 않음 | control connections bfd sessions 지점 오프라인 orgname 인증서 라우터 manager 안 붙어 연결 안 됨 | systems-interfaces-guide-17-x:905
순서: 1) VPN 0 인터페이스의 IP 와 기본 경로, DNS 2) show sdwan control connections 의 상태 3) 안 붙으면 show sdwan control connection-history 의 오류 4) 업무 통신은 show sdwan bfd sessions 와 show sdwan omp routes.
흔한 원인: organization-name 불일치, 장비 시각 오류와 인증서, 시리얼 미등록, 방화벽의 UDP 12346~13156 차단.

## sdwan-policy | SD-WAN 정책 종류 | centralized localized 정책 aar 회선 선택 app-route | policies-book-xe:20
중앙 정책: Controller 에 적용되어 전체 경로와 트래픽 흐름을 바꿉니다. 지역 정책: 지점 장비에 내려가 QoS, ACL, 라우팅 정책을 정합니다.
Application-Aware Routing 은 BFD 로 잰 손실, 지연, 지터가 기준을 넘으면 앱별로 다른 회선으로 옮깁니다.
효과 확인: show sdwan policy from-vsmart, show sdwan app-route stats.
