# 제조사 공식 사이트에서 읽고 정리한 것(2026년 12월 확인). 문장은 모두 직접 쓴 것이고, 근거로 문서 이름과 주소만 적음

## op-catc-discovery | Catalyst Center 장비 찾기(Discovery) | catalyst center discovery 장비 등록 검색 dna center snmp ssh netconf 830 지연 100ms 200ms cdp level seed | url~Catalyst Center 3.1 User Guide, Discover Your Network~https://www.cisco.com/c/en/us/td/docs/cloud-systems-management/network-automation-and-management/catalyst-center/3-1-x/user_guide/b_cisco_catalyst_center_user_guide_3_1_x/b_cisco_catalyst_center_ug_3_1_x_chapter_010.html
시작 장비 하나에서 이웃을 따라가거나 IP 범위를 훑어 장비를 목록에 넣습니다.
| 항목 | 값 |
| 장비까지 지연 | 100밀리초 권장, 200밀리초까지 |
| CDP, LLDP 로 따라가는 깊이 | 1~16. 처음 값 16 |
| IP 범위 한 번에 | 4096대까지. 핑이 되는 것만 |
| 자격 증명 | 종류마다 10개까지, 한 번에 5개를 씀 |
| NETCONF 포트 | 830 |
장비에 미리 넣을 것
username dnac privilege 15 secret <비밀번호> :: 권한 15 계정. 아니면 enable 비밀번호도 등록
ip ssh version 2 :: SSH
snmp-server group DNAC v3 priv :: SNMP 하나는 꼭 필요
netconf-yang :: 무선과 새 기능에 필요
안 될 때
- SNMP 문자열이 틀렸거나, 계정 권한이 15 가 아니거나, 지연이 200밀리초를 넘는지 봅니다.
- 무선 컨트롤러는 서비스 포트 IP 가 아니라 관리 IP 로 넣어야 AP 화면이 나옵니다.
- HSRP 대표 IP 로 등록하면 나중에 다른 장비를 가리킵니다. 루프백을 씁니다.
- 다른 회사 장비는 저절로 못 찾습니다. 손으로 더합니다.

## op-catc-pnp | Catalyst Center 새 장비 자동 설치(PnP) | plug and play pnp 새 스위치 자동 설정 zero touch dhcp option 43 5A1N pnpserver devicehelper catalyst center | url~Catalyst Center 3.1 User Guide, Plug and Play~https://www.cisco.com/c/en/us/td/docs/cloud-systems-management/network-automation-and-management/catalyst-center/3-1-x/user_guide/b_cisco_catalyst_center_user_guide_3_1_x/m_onboard-and-provision-devices-with-plug-and-play.html
새 스위치를 꽂고 켜기만 하면 관리 서버를 스스로 찾아가 OS 와 설정을 받습니다.
장비가 서버를 찾는 순서
1) DHCP 옵션 43. 예: 5A1N;B2;K4;I10.1.99.50;J80;
2) DNS 에서 pnpserver.회사도메인
3) 시스코 클라우드 devicehelper.cisco.com
옵션 43 읽는 법
- B2 는 뒤가 IP 주소라는 뜻, B1 이면 이름.
- K4 는 HTTP, K5 는 HTTPS. I 뒤가 서버 주소, J 뒤가 포트.
- 서버가 세 대면 대표 IP(VIP)를 적습니다.
시스코 라우터나 스위치가 DHCP 서버면
ip dhcp pool PNP :: 새 장비가 받을 범위
 option 43 ascii "5A1N;B2;K4;I10.1.99.50;J80;" :: 관리 서버를 알려 줌
관리 VLAN 이 1번이 아니면
pnp startup-vlan 99 :: 위쪽 스위치에. 새 장비가 99번으로 시작하게 함
안 될 때
- 새 장비에 설정이 조금이라도 있으면 시작하지 않습니다. 공장 초기화를 합니다.
- 처음 켤 때 한 번만 찾습니다. 위쪽 장비와 라우터를 먼저 켭니다.
- SNMPv2c 면 읽기와 쓰기 문자열이 모두 있어야 합니다.
- 클라우드로 찾을 때는 NTP(time-pnp.cisco.com)가 막히면 실패합니다.

## op-catc-lan | Catalyst Center LAN 자동화 | lan automation 언더레이 자동 sd-access is-is seed device ip pool /25 5홉 중지 | url~Catalyst Center 3.1 User Guide, Provision a LAN Underlay~https://www.cisco.com/c/en/us/td/docs/cloud-systems-management/network-automation-and-management/catalyst-center/3-1-x/user_guide/b_cisco_catalyst_center_user_guide_3_1_x/m_provision-a-lan-underlay.html
SD-Access 의 바탕(언더레이)을 저절로 만듭니다. 시작 장비 아래의 새 스위치를 찾아 IP 와 IS-IS 를 넣고 L3 로 잇습니다.
| 항목 | 값 |
| IP 범위 | /25 이상 |
| 찾는 깊이 | 처음 2, 최대 5 |
| 동시에 하는 작업 | 5개까지 |
순서
1) 시작 장비(seed)를 목록에 넣고 사이트와 LAN 용 IP 범위를 준비합니다.
2) 작업을 시작하고 새 스위치를 켭니다(설정이 없는 상태).
3) 모두 Managed 로 보이면 작업을 멈춥니다. 멈출 때 장비 사이의 L3 링크가 만들어집니다.
조심할 것
- 멈추지 않으면 끝나지 않은 것입니다. 이것을 잊는 일이 가장 많습니다.
- 사이트의 CLI 계정 이름에 cisco 라는 말이 들어 있으면 시작되지 않습니다.

## op-catc-swim | Catalyst Center 로 OS 올리기(SWIM) | swim software image management golden image 골든 이미지 스위치 일괄 업그레이드 catalyst center | url~Catalyst Center 3.1 User Guide, Manage Software Images~https://www.cisco.com/c/en/us/td/docs/cloud-systems-management/network-automation-and-management/catalyst-center/3-1-x/user_guide/b_cisco_catalyst_center_user_guide_3_1_x/b_cisco_catalyst_center_ug_3_1_x_chapter_0100.html
모델마다 표준 버전(골든 이미지)을 정해 두고, 다른 장비를 찾아 한꺼번에 올립니다.
순서
1) Provision > Software Image Management 에서 파일을 올리거나 시스코에서 받습니다.
2) 모델과 사이트마다 표준 버전에 별표를 답니다.
3) 맞지 않는 장비를 골라 먼저 파일만 보냅니다(Distribute). 낮에 해도 됩니다.
4) 밤에 켭니다(Activate). 이때 다시 켜집니다.
5) 앞뒤 점검 결과(이웃 수, 포트 상태)를 봅니다.
조심할 것
- Catalyst 3000, 4000, 6000 같은 옛 장비는 서버에서 옛 TLS 를 허용해야 할 수 있습니다. 서버를 올리면 다시 켜야 합니다.
- 처음에는 한 층만 해 봅니다.

## op-nd | Nexus Dashboard 설치 전 준비 | nexus dashboard 설치 조건 노드 3대 persistent ip data network management network ntp dns ndfc | url~Nexus Dashboard Deployment Guide 4.1, Prerequisites~https://www.cisco.com/c/en/us/td/docs/dcn/nd/4x/deployment/41x/cisco-nexus-dashboard-deployment-guide-41x/nd-prerequisites-41x.html
Nexus 와 ACI 를 관리하고 분석하는 서버 묶음입니다. 예전의 NDFC(DCNM), Orchestrator, Insights 가 여기로 합쳐졌습니다.
| 항목 | 값 |
| 업무용 | 3대부터. 한 대로 시작하면 3대로 못 늘림 |
| 추가 IP(persistent IP) | 1대면 3개, 3대 이상이면 5개 |
| NTP | 지연 100밀리초 안쪽, 차이 25밀리초 안쪽 |
| 데이터 대역 크기 | /27 이상 권장 |
| 안에서 쓰는 앱, 서비스 대역 | /16 두 개 |
| 데이터망 MTU | 1500 이상 |
조심할 것
- 관리 대역과 데이터 대역은 서로 달라야 합니다(LAN 용일 때).
- 안에서 쓰는 /16 두 개가 사내 대역과 겹치면 그 대역의 장비와 통신이 안 됩니다. 설치할 때 바꿉니다. 나중에는 다시 설치해야 합니다.
- 데이터 대역도 나중에 못 바꿉니다.
- DNS 에 와일드카드(*) 기록이 있으면 안 됩니다. 진짜로 답하는 DNS 가 있어야 설치됩니다.

## op-imm | UCS Intersight 관리 방식(IMM) | ucs intersight managed mode imm domain profile server profile policy ucs manager 차이 fabric interconnect claim | url~Intersight Managed Mode Configuration Guide~https://www.cisco.com/c/en/us/td/docs/unified_computing/Intersight/b_Intersight_Managed_Mode_Configuration_Guide/m_domain_profiles.html
UCS 서버를 장비 안의 UCS Manager 가 아니라 클라우드(또는 사내에 둔) Intersight 에서 관리하는 방식입니다.
순서
1) FI 콘솔에서 관리 방식을 intersight 로 고릅니다. 나중에 바꾸려면 설정을 지워야 합니다.
2) FI 화면(Device Console)에서 장비 ID 와 코드를 얻어 Intersight 에 등록합니다(Claim).
3) 도메인 프로필: FI 두 대의 포트 역할, VLAN, VSAN. 이것을 넣어야 서버가 보입니다.
4) 서버 프로필: 부팅 순서, 네트워크 카드, 저장소, 펌웨어를 정책으로 묶어 서버에 붙입니다.
| 항목 | 값 |
| 섀시 | 20개까지 |
| 서버 | 160대까지 |
| 가장 낮은 펌웨어 | 6454 는 4.1(3), 6536 은 4.2(2) |
- 도메인 프로필에는 FI 마다 포트 정책을 하나씩 붙입니다. A 와 B 의 VSAN 이 다르므로 따로 만듭니다.

## op-duo | Duo 인증 프록시로 VPN 2단계 인증 | duo mfa vpn authentication proxy radius 1812 failmode safe secure asa fortigate 2차 인증 푸시 timeout 60 | url~Duo Authentication Proxy Reference~https://duo.com/docs/authproxy-reference
사내 서버에 Duo 프록시를 깔면, VPN 장비는 그것을 RADIUS 서버로 알고 물어봅니다. 프록시가 AD 로 비밀번호를 확인한 뒤 휴대폰으로 확인을 보냅니다.
흐름: VPN 장비 → Duo 프록시(UDP 1812) → AD(389, 636) → 인터넷의 Duo(443) → 휴대폰
설정 파일(authproxy.cfg)에 들어가는 것
- ad_client: AD 주소, 읽기 계정, 허용할 그룹.
- radius_server_auto: Duo 에서 받은 키, VPN 장비 IP 와 공유 비밀번호, 포트.
- failmode: Duo 에 닿지 못할 때. safe(처음 값)는 비밀번호만 맞으면 통과, secure 는 모두 거절.
조심할 것
- VPN 장비의 RADIUS 기다리는 시간을 60초로 늘립니다. 짧으면 휴대폰을 누르기 전에 실패합니다.
- 프록시를 두 대 둡니다. 한 대가 죽으면 모두 접속하지 못합니다.
- 보안이 먼저면 failmode 를 secure 로 합니다. safe 면 Duo 로 가는 길만 막혀도 2단계가 빠집니다.
- 키가 든 설정 파일은 관리자만 읽게 합니다.

## op-meraki-ports | Meraki 가 클라우드로 쓰는 포트 | meraki 방화벽 포트 7351 9350 9381 autovpn registry 대시보드 연결 안됨 오프라인 backup cloud | url~Meraki, Upstream Firewall Rules for Cloud Connectivity~https://documentation.meraki.com/General_Administration/Other_Topics/Upstream_Firewall_Rules_for_Cloud_Connectivity
Meraki 장비는 늘 밖으로 먼저 연결합니다. 윗단 방화벽에서 나가는 것만 열면 됩니다.
| 포트 | 무엇 |
| UDP 7351 | 관리 연결. 안 되면 TCP 443 으로 대신함 |
| TCP 443, 80 | 예비 관리 연결, 펌웨어 |
| UDP 9350-9381 | Auto VPN 상대 찾기 |
| UDP 32768-61000 | Auto VPN 터널 |
| UDP 123 | 시각 |
- 허용할 IP 목록은 대시보드의 Help 에서 Firewall info 를 봅니다. 조직마다 다릅니다.
- 상태에 "backup cloud connection" 이 보이면 7351 이 막힌 것입니다. 그동안 Meraki 계정 인증은 안 됩니다.
- Auto VPN 이 안 맺어지면 두 곳 모두 9350-9381 이 나가는지 봅니다. 한쪽만 막혀도 안 됩니다.

## op-meraki-ha | Meraki MX 이중화(Warm Spare) | meraki mx warm spare ha vrrp virtual ip 이중화 라이선스 하나 연결 방법 | url~Meraki, MX Warm Spare High-Availability Pair~https://documentation.meraki.com/SASE_and_SD-WAN/MX/Design_and_Configure/Deployment_Guides/MX_Warm_Spare_-_High_Availability_Pair
같은 모델 MX 두 대를 주와 예비로 둡니다. 주 장비가 VRRP 신호를 멈추면 예비가 이어받습니다.
- 주 장비의 회선이 모두 죽은 것으로 보이면 스스로 신호를 멈춰 넘어갑니다.
- 두 MX 는 아래쪽 스위치를 거쳐 VRRP 신호가 닿아야 합니다. 모든 VLAN 이 스위치 사이에 지나가게 합니다.
- MX 끼리 바로 케이블을 꽂지 않는 것이 요즘 권장입니다. 루프가 나기 쉽습니다.
- 회선마다 공인 IP 가 세 개 있으면(장비마다 하나, 대표 하나) 넘어갈 때 덜 끊깁니다.
- 라이선스는 한 쌍에 하나면 됩니다.

## op-csa | Cisco Secure Access 의 ZTNA 연결 장치 | cisco secure access sse ztna resource connector 리소스 커넥터 사내 앱 연결 vpn 대신 umbrella 다음 | url~Cisco Secure Access, Resource Connectors~https://www.cisco.com/c/en/us/td/docs/security/secure-access/secure-access-help/CiscoSecureAccessHelp/resource-connectors-groups-intro/manage_resource_connectors_and_connector_groups.html
Secure Access 는 Umbrella 의 다음 제품으로, 웹 보안과 VPN 대신 쓰는 ZTNA 를 클라우드에서 함께 줍니다.
사내 앱을 잇는 두 방법
- 리소스 커넥터: 사내에 작은 VM 을 띄움. 밖으로만 연결하므로 방화벽에 들어오는 규칙이 필요 없음.
- 네트워크 터널: 방화벽과 IPsec 터널. 대역 전체를 이을 때.
커넥터 요령
| 항목 | 값 |
| 크기 | 2코어, 메모리 4GB |
| vSphere | 7.0.2 이나 8.0.3 |
- 앱 서버와 같은 센터, 같은 구역에 둡니다. 두 대 이상을 한 그룹으로 묶습니다.
- 새 앱을 등록한 뒤 커넥터 그룹에도 넣어야 합니다. 빠뜨리면 정책은 맞는데 접속이 안 됩니다.

## op-mds-alias | MDS 이름표(device-alias)와 스마트 조닝 | mds device-alias enhanced mode smart zoning 조닝 설정 이니시에이터 타깃 zone mode enhanced 이름 변경 | url~MDS 9000 Fabric Configuration Guide 9.x, Device Alias~https://www.cisco.com/c/en/us/td/docs/dcn/mds9000/sw/9x/configuration/fabric/cisco-mds-9000-nx-os-fabric-configuration-guide-9x/distributing_device_alias_services.html
WWPN 에 이름을 붙이고(device-alias), 조닝에서 이름으로 씁니다. 서버 카드를 바꾸면 이름의 WWPN 만 고치면 됩니다.
device-alias mode enhanced :: 이름 그대로 저장. 8.5(1) 부터 처음 값
device-alias database :: 이름표
 device-alias name ESX01-HBA1 pwwn 21:00:00:24:ff:aa:bb:01 :: 서버
 device-alias name STG-A1 pwwn 50:06:01:60:88:60:11:22 :: 스토리지
device-alias commit :: 모든 스위치에 적용
zone smart-zoning enable vsan 10 :: 스마트 조닝
zone name ESX-STG vsan 10 :: 존 하나에 여러 대를 넣어도 됨
 member device-alias ESX01-HBA1 initiator :: 서버
 member device-alias STG-A1 target :: 스토리지
zoneset name ZS10 vsan 10 :: 존 묶음
 member ESX-STG :: 존을 넣음
zoneset activate name ZS10 vsan 10 :: 켬
show zoneset active vsan 10 :: 별표(*)가 붙으면 로그인한 장비
조심할 것
- 이름은 대소문자를 구별합니다.
- 스마트 조닝은 서버끼리 보이지 않게 해 주므로 존을 짝마다 만들 필요가 없습니다.
- commit 을 안 하면 적용되지 않고 다른 사람도 못 고칩니다.

## op-mds-slow | MDS 느린 장비가 SAN 전체를 막음 | slow drain 슬로우 드레인 mds port-monitor txwait dirl 크레딧 부족 san 전체 느림 스토리지 지연 | url~MDS 9000 Interfaces Configuration Guide 9.x, Congestion Management~https://www.cisco.com/c/en/us/td/docs/dcn/mds9000/sw/9x/configuration/interfaces/cisco-mds-9000-nx-os-interfaces-configuration-guide-9x/congestion_avoidance_isolation.html
FC 는 받을 준비가 된 만큼만(크레딧) 보냅니다. 서버 하나가 늦게 받으면 뒤가 밀려 상관없는 서버까지 느려집니다.
찾기
show interface fc1/1 txwait-history :: 보내지 못하고 기다린 시간의 그래프. 큰 서버 포트가 범인
show logging onboard txwait :: 언제부터인지
show interface fc1/5 counters :: 크레딧이 0 이 된 횟수
막기(DIRL): 느린 서버가 요청하는 양을 저절로 줄여 줌
feature fpm :: 먼저 켜야 하는 기능
show fpm ingress-rate-limit status interface fc 1/5 :: 지금 줄여진 상태인지
fpm dirl recover interface fc 1/5 :: 손으로 원래대로
- 감시 정책(port-monitor)의 txwait 항목에서 넘었을 때 할 일(portguard)을 DIRL 로 고르면 저절로 합니다. 넣는 법이 버전마다 조금 다르니 물음표로 확인합니다.
- DIRL 은 포트를 끄지 않고 속도만 줄이는 방법이라 서버 포트를 끄는 것보다 안전합니다.
- 마지막 안전장치로 500밀리초 넘게 못 나간 프레임은 버립니다(congestion-drop 의 처음 값). 200까지 낮출 수 있습니다.
- 원인은 대개 오래된 HBA 드라이버, 속도가 낮은 서버(8G)가 32G 스토리지에서 한꺼번에 읽는 것, 광모듈 불량입니다.

## op-fos-buffer | Brocade 장거리와 버퍼 크레딧 | brocade 장거리 버퍼 크레딧 buffer credit 거리 ls ld portcfglongdistance 센터 간 fc 느림 8개 예약 | url~Brocade Fabric OS 9.2 Administration Guide, Buffer-to-Buffer Credits~https://techdocs.broadcom.com/us/en/fibre-channel-networking/fabric-os/fabric-os-administration/9-2-x/v26761894.html
멀리 보낼수록 답이 늦게 오므로, 기다리지 않고 보낼 수 있는 양(버퍼 크레딧)을 늘려야 합니다. 모자라면 회선이 비었는데도 느립니다.
어림 계산: 크레딧 수 ≒ 거리(km) × 속도(Gbps) ÷ 2. 예: 50km, 16G 면 400개쯤. 작은 프레임이 많으면 두 배까지 잡습니다.
| 방식 | 뜻 |
| LD | 거리를 재서 정함. 적어 둔 거리보다 크게 잡지는 않음 |
| LS | 적어 둔 거리대로 늘 잡음. 거리를 알면 이것 |
portbuffershow :: 포트마다 잡은 수와 남은 수
portdisable 1/15 :: 바꾸기 전에 포트를 끔
portcfglongdistance 1/15 LS 1 -distance 50 :: 50km 로
portenable 1/15 :: 켬
- 포트마다 8개는 늘 예약돼 있습니다. 나머지는 같은 묶음의 포트가 나눠 씁니다.
- 묶음에서 모자라면 "buffer limited" 가 됩니다. 쓰지 않는 포트가 있는 묶음을 고릅니다.
- 광모듈도 그 거리를 지원해야 합니다.

## op-srm | VMware Live Site Recovery(예전 SRM) | srm site recovery manager live site recovery dr 자동 전환 복구 계획 recovery plan protection group 모의 훈련 rpo 1분 | url~VMware Live Site Recovery 9.0, Operational Limits~https://techdocs.broadcom.com/us/en/vmware-cis/live-recovery/live-site-recovery/9-0/overview/site-recovery-manager-system-requirements/operational-limits-of-site-recovery-manager.html
센터가 죽었을 때 DR 센터에서 VM 을 정한 순서대로 켜고 IP 까지 바꿔 주는 프로그램입니다.
구성
- 복제: vSphere Replication(소프트웨어)이나 스토리지 복제.
- 보호 그룹: 함께 넘어갈 VM 묶음.
- 복구 계획: 켜는 순서, 네트워크 짝, IP 바꾸기, 스크립트.
| 한도 | 값 |
| 보호하는 VM | 5000 |
| 그룹 하나의 VM | 1500 |
| 복구 계획 | 250, 동시에 10개 |
| 자료 손실 허용(RPO) | 1, 5, 30, 60, 90, 120분 가운데 |
하는 일 네 가지
1) 시험(Test): 떨어진 네트워크에 복사본을 켜 봄. 업무에 영향 없음. 끝나면 꼭 정리(Cleanup). 안 하면 다음 시험이나 전환이 안 됨.
2) 계획된 이동: 원래 쪽을 정상으로 끄고 넘김.
3) 재해 전환: 원래 쪽이 죽었을 때.
4) 거꾸로 보호(Reprotect): 돌아올 준비. 앞 단계가 오류 없이 다 끝나야 됨.
- 넘어간 뒤 VM 디스크 크기를 바꾸면 거꾸로 보호가 실패합니다.
- 시험 권한과 진짜 전환 권한은 따로입니다. 시험 권한만 널리 줍니다.

## op-avi | Avi 로드밸런서의 이중화 방식 | avi service engine ha mode n+m active active legacy 이중화 se group controller 3대 | url~Avi Load Balancer 30.2, Elastic High Availability~https://techdocs.broadcom.com/us/en/vmware-security-load-balancing/avi-load-balancer/avi-load-balancer/30-2/vmware-avi-load-balancer-configuration-guide/high-availability-and-redundancy-/data-plane-high-availability/elastic-ha-for-nsx-advanced-load-balancer-service-engines.html
실제로 통신을 처리하는 작은 VM(Service Engine)의 이중화 방식을 세 가지에서 고릅니다.
| 방식 | 뜻 | 알맞은 곳 |
| N+M | 서비스마다 SE 하나. 여분 M 대를 남겨 둠. 처음 값 | 대부분. 자원을 아낌 |
| Active/Active | 서비스 하나를 SE 두 대 이상이 함께 | 중요한 서비스 |
| Legacy Active/Standby | 두 대가 짝. 한 대만 일함 | 옛 장비에서 옮길 때 |
- N+M 에서 SE 가 죽으면 남은 SE 로 서비스를 옮기는 동안 몇 초 끊길 수 있습니다.
- 여분(M)이 1이면 두 대가 한꺼번에 죽을 때 모자랍니다.
- 관리 서버(Controller)는 3대로 합니다. 모두 죽어도 이미 도는 서비스는 계속됩니다.
- NSX 에서는 Controller 가 Tier-1 에 VIP 로 가는 경로를 저절로 넣습니다.

## op-velo | VeloCloud SD-WAN 요점 | velocloud vmware sd-wan edge gateway orchestrator udp 2426 dmpo ha 조건 이중화 arista | url~VeloCloud SD-WAN 6.1, HA Prerequisites~https://techdocs.broadcom.com/us/en/vmware-sde/velocloud-sase/vmware-velocloud-sd-wan/6-1/sd-wan-administration-guide/vce-enable-high-availability-admin/configure-high-availability-admin/ha-prerequisites-admin.html
지점 장비(Edge)가 클라우드의 게이트웨이와 터널을 맺어 회선 여러 개를 함께 쓰는 SD-WAN 입니다. 관리는 Orchestrator 화면에서 합니다.
- 터널은 UDP 2426 하나로 합니다. 관리는 TCP 443 입니다. 방화벽에서 나가게 엽니다.
- 회선 품질을 패킷마다 보고 나눠 보내고, 손실이 있으면 고쳐 보냅니다(DMPO).
- 이중화: 같은 모델 두 대를 잇습니다. Orchestrator 에는 한 대만 등록하고, 둘째는 설정이 없는 새 상태여야 합니다.
- 와이파이가 있는 모델과 없는 모델의 짝은 5.4.0 부터 됩니다.
- 제품의 주인이 바뀌는 일이 있었으니 지원과 구매는 지금 담당 회사를 확인합니다.

## op-xr-install | IOS XR 설정 확정과 OS 올리기 | ios xr commit confirmed rollback install add activate commit smu asr9000 ncs 되돌리기 commit label | url~ASR 9000 System Setup and Software Installation Guide~https://www.cisco.com/c/en/us/td/docs/routers/asr9000/software/26xx/system-setup/configuration/guide/b-system-setup-cg-asr9000-26xx/m_upgrading_and_managing_cisco_ios_xr_software.html
IOS XR 은 명령을 쳐도 바로 적용되지 않고 commit 해야 적용됩니다. OS 도 넣고, 켜고, 확정하는 세 단계입니다.
설정
show configuration :: 아직 적용 안 된 변경
commit confirmed 300 :: 적용. 300초 안에 다시 commit 하지 않으면 되돌아감
commit label ADD-CUST-A :: 이름을 붙여 적용
show configuration commit list :: 바꾼 이력
show configuration commit changes last 1 :: 마지막에 바꾼 것
rollback configuration last 1 :: 마지막 것을 되돌림
OS
install add source harddisk: asr9k-x64-7.11.2.tar :: 파일을 넣음
install activate id 5 :: 넣은 묶음을 켬. 다시 켜질 수 있음
install commit :: 확정. 안 하면 다시 켤 때 옛것으로 돌아감
show install active summary :: 지금 도는 것
- 고친 부분만 넣는 SMU 는 이름에 재시작이 필요한지 적혀 있습니다(reload, restart).
- OS 를 되돌리면(install rollback) 그 전의 설정 되돌리기 지점이 모두 사라집니다. 먼저 설정을 파일로 저장합니다.
