# 공식 문서에서 확인한 ACI 6.1. 문장은 모두 직접 쓴 것이고, 근거로 문서 이름과 쪽만 적음

## oc-bd | ACI 브리지 도메인 설정값 고르기 | aci bridge domain bd l2 unknown unicast arp flooding unicast routing hardware proxy flood 게이트웨이 밖에 | cisco-apic-basic-configuration-guide-61x:254
브리지 도메인(BD)은 VLAN 과 비슷한 방송 구역입니다. 게이트웨이가 ACI 안에 있는지 밖에 있는지에 따라 값이 달라집니다.
| 항목 | 게이트웨이가 ACI 안 | 게이트웨이가 밖(방화벽 등) |
| Unicast Routing | 켬 | 끔 |
| L2 Unknown Unicast | Hardware Proxy | Flood |
| ARP Flooding | 끔 | 켬 |
| Subnet | 넣음 | 안 넣음 |
조심할 것
- 게이트웨이가 밖인데 Hardware Proxy 로 두면, 조용한 서버를 ACI 가 몰라 통신이 버려집니다. 옮기는 동안(기존 망과 연결 중)에는 Flood 로 둡니다.
- Subnet 의 범위: 안에서만 쓰면 Private, 밖으로 알리면 Advertised Externally, 다른 VRF 와 나누면 Shared.

## oc-epgport | ACI 서버 포트를 EPG 에 붙이기 | aci static port epg vlan 포트 연결 aaep domain vlan pool access policy 순서 invalid path | cisco-apic-basic-configuration-guide-61x:268
포트에 VLAN 을 바로 넣는 것이 아니라, 접근 정책을 이어 놓은 뒤 EPG 에 포트를 붙입니다. 하나라도 빠지면 결함(fault)이 납니다.
이어야 하는 순서
1) VLAN Pool: 쓸 VLAN 번호.
2) Physical Domain: 위 풀을 씀.
3) AAEP: 도메인을 묶음.
4) Interface Policy Group: 속도, LACP 등과 AAEP.
5) 포트에 위 그룹을 걺.
6) EPG 에 도메인을 더하고, 포트와 VLAN 을 정적 포트(Static Port)로 붙임.
포트의 태그
- Trunk: 태그가 붙어 옴(ESXi, 스위치). 보통 이것.
- Access (Untagged): 태그 없이 옴(일반 서버).
- Trunk (Native): 태그 없음을 802.1p 로 받음.
조심할 것
- "Invalid path" 나 "invalid VLAN" 결함이면 1~5 가운데 끊긴 곳이 있습니다.

## oc-contract | ACI 계약(Contract) 만들기 | aci contract filter subject provider consumer 계약 방향 제공 소비 통신 허용 any any | cisco-apic-basic-configuration-guide-61x:279-286
EPG 끼리는 계약이 없으면 통신이 안 됩니다. 서비스를 주는 쪽이 제공(Provide), 쓰는 쪽이 소비(Consume)합니다.
순서
1) 필터: TCP 443 같은 포트.
2) 계약과 주제(Subject): 필터를 담음. 양방향 적용(Apply Both Directions)과 포트 뒤집기(Reverse Filter Ports)는 켜 둠.
3) 웹 EPG 가 제공, 사용자 EPG 가 소비.
4) 계약의 범위(Scope): 같은 VRF 면 VRF, 테넌트를 넘으면 Tenant 나 Global.
확인
show zoning-rule :: 리프에서 실제로 들어간 규칙
moquery -c actrlRule :: 규칙 수
조심할 것
- 제공과 소비를 거꾸로 하면 포트가 반대로 열립니다.
- 규칙은 리프의 좁은 칸(TCAM)을 씁니다. EPG 와 필터가 많으면 금방 찹니다. 필터를 합치거나 vzAny 를 씁니다.

## oc-prefgroup | ACI 에서 계약 없이 통신시키기 | aci preferred group vzany unenforced 계약 없이 허용 이전 단계 network centric | cisco-apic-basic-configuration-guide-61x:303
기존 망을 옮길 때 처음부터 계약을 다 쓰기는 어렵습니다. 넓게 여는 방법이 셋 있습니다.
| 방법 | 뜻 | 알맞은 때 |
| Preferred Group | 넣은 EPG 끼리는 계약 없이 통신 | 옮기는 동안. 가장 권함 |
| vzAny | VRF 의 모든 EPG 를 한 번에 계약에 넣음 | 모두가 쓰는 DNS, NTP |
| Unenforced | VRF 전체의 검사를 끔 | 시험 때만 |
- Preferred Group 은 VRF 에서 먼저 켜고, EPG 마다 Include 를 고릅니다. 빠진 EPG 는 계약이 필요합니다.
- 계약 상속(Contract Inheritance)을 쓰면 새 EPG 가 기존 EPG 의 계약을 그대로 물려받습니다.

## oc-intraepg | ACI 같은 EPG 안에서 막기 | aci intra-epg isolation contract 같은 epg 서버끼리 차단 격리 | cisco-apic-basic-configuration-guide-61x:291
같은 EPG 안의 서버끼리는 처음에 모두 통신됩니다. 막는 방법이 둘입니다.
- Intra EPG Isolation: 서로 전혀 통신하지 못하게 합니다. 백업망, DMZ 에 좋습니다.
- Intra EPG Contract: 필요한 포트만 열어 줍니다(예: 클러스터 포트만). 3.0 부터 됩니다.

## oc-deny | ACI 에서 특정 통신만 거절 | aci contract deny 거절 규칙 우선순위 taboo 특정 포트 차단 log | cisco-apic-basic-configuration-guide-61x:307
3.2 부터 계약의 필터에 허용 대신 거절(Deny)을 고를 수 있습니다. "다 되는데 이 포트만 막기" 를 할 때 씁니다.
- 우선순위는 default, highest, medium, lowest 가운데 고릅니다. 같은 통신에 허용과 거절이 있으면 우선순위가 높은 것을 씁니다.
- 아무것도 안 맞으면 맨 마지막에 거절됩니다.
- 기록을 켜면 Tenants 의 Operational 에서 막힌 통신을 볼 수 있습니다.

## oc-useg | ACI 마이크로 세그먼테이션(uSeg EPG) | aci microsegmentation useg epg ip mac vm 이름으로 epg 나누기 격리 | cisco-apic-basic-configuration-guide-61x:275
VLAN 이 같아도 IP, MAC, VM 이름 같은 속성으로 EPG 를 다르게 줍니다. 감염된 서버 한 대만 떼어 낼 때도 씁니다.
- 원래 EPG 와 같은 BD 에 uSeg EPG 를 만들고 속성을 적습니다.
- 계약은 새로 붙여야 합니다. 원래 EPG 의 것을 물려받지 않습니다.
- IP 로 나눌 때는 그 서버의 IP 를 /32 로 적습니다.
- 도메인은 원래 EPG 와 같은 것을 붙입니다.

## oc-l3outparts | ACI L3Out 에서 자주 빠뜨리는 것 | aci l3out external epg subnet scope export route control external subnets import 외부 연결 설정 순서 | cisco-apic-layer-3-networking-configuration-guide-61x:287
외부 라우터와 이웃은 맺었는데 통신이 안 되면 대개 아래 셋 가운데 하나입니다.
1) BD 의 서브넷이 Advertised Externally 인가.
2) BD 에 그 L3Out 을 이어 줬는가(Associated L3Outs).
3) 외부 EPG 와 내부 EPG 사이에 계약이 있는가.
외부 EPG 의 서브넷 표시 뜻
| 표시 | 뜻 |
| External Subnets for the External EPG | 이 IP 는 외부 EPG 로 봄. 계약을 적용할 대상. 보통 0.0.0.0/0 |
| Export Route Control Subnet | 이 경로를 밖으로 알림. 지나가는 경로에만 |
| Import Route Control Subnet | 이 경로만 받음. BGP, OSPF |
| Shared Route Control Subnet | 다른 VRF 로 넘김 |
조심할 것
- 0.0.0.0/0 을 한 VRF 의 외부 EPG 두 곳에 넣으면 뜻하지 않게 허용될 수 있습니다.

## oc-l3outproto | ACI L3Out 에서 쓰는 라우팅과 시간 | aci l3out ospf bgp eigrp static bfd 타이머 기본값 multihop area nssa 외부 라우팅 | cisco-apic-layer-3-networking-configuration-guide-61x:334-339
| 항목 | 값 |
| 되는 것 | 정적 경로, BGP, OSPF, EIGRP |
| 먼 이웃 BFD 간격 | 250밀리초 |
| BFD 놓침 | 3번 |
| OSPF 같은 비용 경로 | 8개 |
- 패브릭 안의 경로는 MP-BGP 로 돕니다. 스파인 두 대를 경로 반사기로 먼저 정하지 않으면 외부 경로가 다른 리프에 안 보입니다.
- OSPF 는 외부 라우터와 MTU 가 같아야 합니다. ACI 는 처음에 9000(inherit)이라 라우터의 1500 과 안 맞아 EXSTART 에서 멈추는 일이 많습니다.
- 정적 경로는 IP SLA 로 상대가 살아 있는지 확인하게 합니다.

## oc-transit | ACI 를 지나가는 통신(Transit) | aci transit routing l3out 두개 사이 통신 외부끼리 지나가기 export | cisco-apic-layer-3-networking-configuration-guide-61x:420
외부 A 에서 들어와 ACI 를 지나 외부 B 로 나가는 통신입니다. 처음에는 안 됩니다.
1) B 쪽 L3Out 의 외부 EPG 에 A 의 대역을 Export Route Control 로 넣습니다.
2) A 쪽에도 B 의 대역을 같은 방법으로 넣습니다.
3) 두 외부 EPG 사이에 계약을 겁니다.
- 0.0.0.0/0 으로 한꺼번에 내보내려면 Aggregate Export 를 함께 켭니다.
- EIGRP 는 표시(tag)를 1~255 안에서만 씁니다.

## oc-shared | ACI VRF, 테넌트를 넘는 통신 | aci shared services inter-vrf route leak 다른 vrf 통신 공용 서비스 테넌트 간 shared l3out | cisco-apic-layer-3-networking-configuration-guide-61x:433
공용 DNS 나 인터넷 출구를 여러 VRF 가 함께 쓰게 합니다.
맞출 것 세 가지
1) 서브넷의 범위에 Shared between VRFs 를 켭니다. 제공하는 쪽의 서브넷은 BD 가 아니라 EPG 아래에 적습니다.
2) 계약의 범위를 Global 로 하고, 다른 테넌트면 내보냅니다(Export).
3) 공용 L3Out 이면 외부 EPG 의 서브넷에 Shared Route Control 과 Shared Security Import 를 켭니다.
- 두 VRF 의 IP 가 겹치면 안 됩니다.

## oc-pbrsla | ACI IP SLA 와 서비스 장비 확인 | aci ip sla 추적 방화벽 pbr service graph 생존 확인 l2ping tcp icmp track | cisco-apic-layer-3-networking-configuration-guide-61x:445
ACI 가 방화벽이나 다음 라우터가 살아 있는지 주기적으로 물어, 죽으면 그쪽으로 안 보냅니다.
- 종류: ICMP, TCP, HTTP, L2Ping(IP 가 없는 장비용).
- 쓰는 곳: 정적 경로, 방화벽으로 돌리는 서비스 그래프(PBR).
- PBR 에서는 살아 있는 장비가 정한 비율보다 적으면 모두 우회할지, 막을지 정합니다.

## oc-dataplane | ACI IP 학습 끄기 | aci dataplane ip learning 데이터플레인 학습 dsr 로드밸런서 ip 이동 엔드포인트 학습 끄기 | cisco-apic-layer-3-networking-configuration-guide-61x:45
ACI 는 지나가는 통신을 보고 "이 IP 는 이 포트" 라고 외웁니다. 로드밸런서가 답을 서버에서 바로 보내는 방식(DSR)이면 잘못 외워 통신이 튑니다.
- 처음에는 켜져 있습니다. 문제가 되는 대역만 끄거나, 그 IP 를 L4-L7 VIP 로 적습니다.
- VRF 전체에서 끌 수도 있습니다. 그러면 IP 는 ARP 로만 배웁니다.
- 증상: 같은 IP 가 두 리프에서 번갈아 보이고, 통신이 가끔 끊깁니다.

## oc-rogue | ACI 떠도는 단말 막기(Rogue EP) | aci rogue endpoint control 루프 감지 mac 이동 ep loop protection port tracking 감지 간격 | cisco-apic-basic-configuration-guide-61x:225
같은 MAC 이나 IP 가 짧은 시간에 포트를 여러 번 옮기면 루프나 잘못된 설정으로 보고 잠시 고정합니다.
| 항목 | 기본값 |
| 확인하는 시간 | 60초 |
| 옮긴 횟수 | 6번 |
| 고정하는 시간 | 1800초 |
함께 켜는 것(System 의 System Settings)
- Rogue EP Control: 문제의 단말만 막음. 권함.
- Port Tracking: 리프가 스파인과 모두 끊기면 서버 포트를 꺼서 서버가 다른 쪽으로 넘어가게 함.
- MCP: 외부 스위치와 생긴 루프를 찾음.
- EP Loop Protection 은 포트나 BD 전체를 막으므로 대신 Rogue EP 를 씁니다.

## oc-multipod | ACI Multi-Pod 조건 | aci multi-pod ipn multi-site 차이 데이터센터 두곳 ipn 조건 pim bidir dhcp relay mtu ospf | cisco-apic-layer-3-networking-configuration-guide-61x:128-136
데이터센터 두 곳을 패브릭 하나로 관리합니다. 사이를 잇는 망(IPN)에 조건이 있습니다.
IPN 이 해야 할 것
- 스파인과 OSPF 를 맺음. 5.2(3) 부터는 BGP 도 됨.
- PIM Bidir 멀티캐스트. 처음 범위는 225.0.0.0/15.
- 새 장비가 켜질 때 IP 를 받게 DHCP relay.
- MTU 9150 이상. VXLAN 머리 때문.
- 지연 50밀리초 안쪽.
Multi-Site 와 다른 점
- Multi-Pod: APIC 하나가 모두 관리. 가까운 두 곳. 잘못 설정하면 두 곳 모두 영향.
- Multi-Site: 곳마다 APIC. 위에서 Nexus Dashboard 가 묶음. 멀리 있거나 완전히 나누고 싶을 때.

## oc-remoteleaf | ACI Remote Leaf | aci remote leaf 원격 리프 작은 지점 wan 스파인 없이 지연 300ms | cisco-apic-layer-3-networking-configuration-guide-61x:148
작은 전산실에 스파인 없이 리프 두 대만 두고 본사 ACI 에 붙입니다.
| 조건 | 값 |
| 회선 속도 | 10Mbps 이상(4.2(4) 부터) |
| 지연 | 300밀리초까지 |
- 본사와 끊겨도 같은 리프에 붙은 서버끼리는 통신합니다. 설정은 못 바꿉니다.
- 회선의 MTU 를 VXLAN 만큼 키웁니다.

## oc-mgmt | ACI 관리망(OOB, INB) 설정 | aci oob inband 관리 ip out-of-band contract ssh 접속 제한 apic 접근 제한 노드 관리 주소 | cisco-apic-basic-configuration-guide-61x:62-65
스위치와 APIC 의 관리 IP 는 mgmt 테넌트에서 줍니다.
순서
1) Tenants 의 mgmt 에서 Node Management Addresses 에 노드와 OOB IP, 게이트웨이를 넣습니다.
2) Out-of-Band Contract 를 만들어 열 포트(SSH 22, HTTPS 443)를 적습니다.
3) Out-of-Band EPG 가 제공하고, External Management Network 가 소비하게 합니다. 여기에 관리자 대역을 적습니다.
조심할 것
- 관리자 대역을 잘못 적으면 APIC 화면에 못 들어갑니다. 콘솔에서 고칩니다.
- 6.0(2) 부터 텔넷은 안 됩니다.

## oc-aaa | APIC 로그인에 RADIUS, TACACS+ 쓰기 | apic tacacs radius av pair shell:domains 원격 사용자 권한 aci 로그인 연동 fallback | cisco-apic-basic-configuration-guide-61x:38-44
| 항목 | 기본값 |
| 답을 기다리는 시간 | 5초 |
| TACACS+ 포트 | 49(TLS 면 6049) |
서버가 돌려줄 값(cisco-av-pair)
shell:domains=all/admin/ :: 모든 권한
shell:domains=all//read-all :: 읽기만
순서
1) Admin 의 AAA 에서 서버(Provider)를 넣습니다.
2) 로그인 도메인(Login Domain)을 만듭니다.
3) 다른 창에서 시험한 뒤 기본 로그인 방식을 바꿉니다.
조심할 것
- 서버가 죽으면 로그인 이름을 `apic:fallback\\admin` 으로 적어 장비 안 계정으로 들어갑니다.
- 값의 모양이 틀리면 로그인은 되는데 아무것도 못 봅니다.

## oc-snapshot | ACI 설정 내보내기와 암호화 | aci 백업 export snapshot aes 암호화 passphrase 비밀번호 빠짐 되돌리기 merge replace atomic best effort | cisco-apic-basic-configuration-guide-61x:73
백업 파일에는 비밀번호가 기본으로 빠집니다. AES 암호화를 켜 두어야 되돌렸을 때 모두 살아납니다.
순서
1) System Settings 의 Global AES Passphrase 에 문구를 넣고 켭니다. 문구는 따로 보관합니다.
2) Admin 의 Import/Export 에서 매일 밖(SFTP)으로 내보냅니다.
3) 작업 직전에는 Config Rollbacks 에서 스냅숏을 하나 찍습니다.
되돌리는 방식
- Merge: 지금 것에 더함. Replace: 파일대로 바꿈.
- Atomic: 하나라도 틀리면 그 묶음은 안 함. Best-effort: 되는 것만 함.

## oc-ntp | ACI NTP 와 DNS | aci ntp date time policy pod policy group dns service policy 시각 맞추기 stratum | cisco-apic-basic-configuration-guide-61x:198
시각은 노드마다 넣지 않고 정책 하나를 만들어 Pod 에 겁니다.
순서
1) Fabric 의 Fabric Policies 에서 Date and Time 정책을 만들고 NTP 서버와 쓸 관리망(OOB)을 고릅니다.
2) Pod Policy Group 에 이 정책을 넣고 Pod Profile 에 겁니다. 이것을 빠뜨려 안 되는 일이 많습니다.
show ntp :: APIC 에서 동기 상태
show clock :: 스위치에서 시각
- 6.1(1) 부터 NTP 확인에 MD5, SHA-1 말고 더 강한 방식도 됩니다.

## oc-dhcp | ACI DHCP 릴레이 | aci dhcp relay 정책 bd label infra tenant 공용 dhcp ip 못받음 option 82 | cisco-apic-basic-configuration-guide-61x:204
DHCP 서버가 다른 EPG 나 바깥에 있으면 릴레이 정책이 필요합니다.
순서
1) DHCP Relay Policy 를 만들고 서버의 IP 와 서버가 있는 EPG(또는 L3Out)를 적습니다.
2) IP 를 받을 BD 에 DHCP Relay Label 을 겁니다.
3) 두 EPG 사이에 DHCP 를 허용하는 계약을 겁니다.
- DHCP 서버에서 답을 돌려줄 주소는 BD 의 서브넷 IP 입니다. 서버에서 그 IP 로 핑이 되는지 봅니다.
- 여러 테넌트가 함께 쓰면 common 테넌트에 만듭니다.

## oc-cert | APIC 화면 인증서 바꾸기 | apic https 인증서 교체 custom certificate key ring csr 경고 없애기 | cisco-apic-basic-configuration-guide-61x:216
Admin 의 AAA 에서 Security 로 들어가 발급 기관과 열쇠(Key Ring)를 만듭니다.
1) 발급 기관 인증서 묶음(루트와 중간)을 Certificate Authorities 에 넣습니다.
2) Key Ring 을 만들고 요청서(CSR)를 뽑습니다.
3) 받은 인증서를 Key Ring 에 붙입니다.
4) Fabric Policies 의 Management Access 에서 HTTPS 의 Key Ring 을 새것으로 바꿉니다.
- APIC 세 대의 이름과 IP 를 모두 SAN 에 넣습니다.
- APIC 에서 만든 개인 열쇠는 밖으로 꺼낼 수 없습니다. 다른 곳에도 쓸 것이면 밖에서 만들어 넣습니다.

## oc-hsrp | ACI L3Out 의 HSRP | aci hsrp l3out 외부 장비 게이트웨이 우선순위 100 방화벽 정적 경로 | cisco-apic-layer-3-networking-configuration-guide-61x:461
외부 장비가 정적 경로로 ACI 를 바라볼 때, 리프 두 대가 대표 IP 하나를 내보이게 합니다.
- 기본 우선순위는 100 입니다.
- 같은 하위 포트에는 IPv4 그룹 하나와 IPv6 그룹 하나만 됩니다.
- SVI 방식의 L3Out 이면 HSRP 대신 Secondary IP 를 양쪽 리프에 똑같이 넣는 것이 더 흔하고 간단합니다.

## oc-nlb | ACI 와 Microsoft NLB | aci microsoft nlb unicast multicast igmp 윈도우 nlb 통신 안됨 static mac | cisco-apic-layer-3-networking-configuration-guide-61x:61
윈도우 NLB 는 여러 서버가 MAC 하나를 함께 써서 ACI 가 단말을 외우는 방식과 부딪힙니다. EPG 서브넷에 NLB 라고 따로 알려 줘야 합니다.
- 유니캐스트, 멀티캐스트, IGMP 세 방식을 모두 받습니다. 서버의 방식과 맞춥니다.
- ACI 4.1 이상, 이름이 EX 나 그 뒤로 끝나는 리프에서 됩니다.
- 새로 만들면 로드밸런서 장비를 쓰는 편이 훨씬 편합니다.

## oc-signature | ACI API 를 비밀번호 없이 부르기 | aci rest api 서명 인증서 자동화 x509 signature ansible 비밀번호 없이 로그인 | cisco-apic-basic-configuration-guide-61x:52
자동화 도구(Ansible 등)는 로그인하지 않고 인증서로 요청마다 서명해 부를 수 있습니다. 로그인 횟수 제한에 안 걸립니다.
openssl req -new -newkey rsa:2048 -days 730 -nodes -x509 -keyout auto.key -out auto.crt :: 열쇠와 인증서를 만듦
1) APIC 에 자동화용 계정을 만들고 인증서(auto.crt)를 붙입니다.
2) 도구에는 개인 열쇠(auto.key)와 계정 이름을 넣습니다.
- 이 방식으로는 실시간 알림(WebSocket)을 못 씁니다.
- 계정 권한은 필요한 테넌트로만 줍니다.
