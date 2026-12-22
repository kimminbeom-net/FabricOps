# VMware
# 공식 문서를 읽고 직접 쓴 요약. 형식: "## id | 제목 | 찾을 말 | 출처(문서:쪽 또는 url~제목~주소)"

## vs-ha | vSphere HA 를 켜기 위한 조건 | ha 고가용성 클러스터 조건 공유 스토리지 데이터스토어 하트비트 필요 | vmware-vsphere-8-0:3131-3144
호스트가 죽으면 그 위의 VM 을 다른 호스트에서 다시 켜 줍니다. 재부팅되므로 몇 분 끊깁니다.
조건: 호스트 2대 이상(권장 3대), HA 가 포함된 라이선스, 모든 호스트가 함께 보는 공유 데이터스토어(하트비트용 2개 이상 권장), 같은 네트워크 이름과 VLAN, 관리 네트워크 이중화, VMware Tools.
켜기: 클러스터 → Configure → vSphere Availability → Edit → vSphere HA.
Admission Control 로 한 대가 죽어도 남은 호스트가 감당할 만큼 자원을 남겨 둡니다.

## vs-ha-fail | HA 가 동작하지 않거나 VM 을 켤 수 없음 | admission control 자원 부족 insufficient failover ha 오류 | vmware-vsphere-8-0:3131
"Insufficient resources to satisfy configured failover level" 은 Admission Control 이 예비 자원을 지키려고 막은 것입니다. VM 의 예약(Reservation)이 크거나 호스트가 부족한 경우입니다. 예약을 줄이거나 호스트를 늘립니다.
HA 에이전트 오류: 호스트의 오른쪽 메뉴에서 Reconfigure for vSphere HA. 관리 네트워크 ping, DNS, 시각을 확인합니다.
이유는 클러스터의 Monitor → vSphere HA → Configuration Issues 에 나옵니다.

## vs-isolation | HA 격리(Isolation) 대응 | host isolation das.isolationaddress 게이트웨이 격리 응답 | vmware-vsphere-8-0:3126
호스트가 다른 호스트의 신호도 못 받고 격리 확인 주소에도 ping 이 안 되면 스스로 고립됐다고 판단합니다. 기본 확인 주소는 관리 네트워크의 게이트웨이입니다.
게이트웨이가 ping 에 답하지 않으면 잘못 판단할 수 있어 das.isolationaddress0, das.isolationaddress1 로 믿을 만한 주소를 더 넣습니다.
대응은 그대로 두기, 정상 종료 후 재시작, 강제 종료 후 재시작 중에 고릅니다. 스토리지도 같은 스위치를 쓰면 종료 후 재시작이 안전합니다.

## vs-vmotion | vMotion 이 안 됨 | vmotion 실패 마이그레이션 cpu 호환 vmkernel 네트워크 이동 | vmware-vsphere-8-0:1906
확인: 1) 양쪽 호스트에 vMotion 이 켜진 VMkernel 포트가 있고 vmkping -I <vmk> <상대IP> 가 되는지 2) 공유 스토리지를 둘 다 보는지(없으면 스토리지까지 함께 옮기기) 3) 포트 그룹 이름과 VLAN 이 같은지 4) CPU 세대 차이.
옮길 수 없게 하는 것: 연결된 ISO 나 USB, 호스트에만 있는 디스크, 직접 연결(passthrough) 장치.
vMotion 망은 별도 VLAN 과 10G 이상을 권합니다. MTU 를 9000 으로 올렸다면 스위치까지 모두 맞는지 봅니다.

## vs-evc | CPU 세대가 다른 호스트를 한 클러스터에 | evc cpu 호환 세대 인텔 vmotion 클러스터 | vmware-vsphere-8-0:1936
EVC 는 모든 호스트가 같은 CPU 기능만 보이게 맞춰 vMotion 이 되게 합니다. 가장 오래된 CPU 에 맞춥니다.
Intel 과 AMD 는 섞을 수 없습니다. 켤 때 더 높은 기능을 쓰는 VM 은 꺼야 합니다.
새 호스트를 살 계획이 있다면 클러스터를 만들 때 미리 켜 두는 것이 편합니다.

## vs-drs | DRS 와 규칙 | drs 자동 분산 affinity anti-affinity 같은 호스트 분리 |
호스트 부하를 보고 VM 을 옮깁니다. 자동화 수준은 수동, 부분 자동(처음 켤 때만), 완전 자동입니다.
함께 두기(affinity)와 떨어뜨리기(anti-affinity): 이중화한 서버 두 대는 떨어뜨려 한 호스트 장애로 같이 죽지 않게 합니다.
특정 호스트에서만 돌려야 하면(라이선스 등) VM/Host 규칙을 씁니다. must 규칙은 HA 때도 지켜져 VM 이 안 켜질 수 있으니 보통 should 로 둡니다.

## vs-snapshot | 스냅샷이 오래 남아 느려지거나 용량이 참 | snapshot 스냅샷 오래 통합 consolidation 용량 부족 백업 스냅샷 오래 두면 문제 느려짐 어떤 생겨 | vmware-vsphere-8-0:2125
스냅샷은 백업이 아닙니다. 그 시점 이후의 변경을 별도 파일(delta)에 쌓기 때문에 오래 두면 용량이 늘고 느려집니다. 작업이 끝나면 지우고 2~3일을 넘기지 않는 것이 좋습니다. 한 줄에 최대 32개까지입니다.
찾기: 데이터스토어의 -000001.vmdk 파일, 또는 VM 의 Needs Consolidation 경고.
지우기: Delete All. 큰 스냅샷은 합치는 동안 오래 걸리고 느려지므로 업무 시간을 피합니다. 데이터스토어에 여유 공간이 있어야 합니다.
백업 프로그램이 남긴 스냅샷이면 백업 작업부터 확인합니다.

## vs-datastore | 데이터스토어 용량이 참 | datastore full 용량 부족 vmfs 확장 증설 thin | vmware-vsphere-8-0:2489
꽉 차면 thin 디스크를 쓰는 VM 이 멈출 수 있습니다. 여유 20% 를 지킵니다.
급할 때: 오래된 스냅샷 삭제, 쓰지 않는 VM 과 ISO 정리, 다른 데이터스토어로 Storage vMotion.
늘리기: 1) 스토리지에서 LUN 을 확장 2) 호스트에서 Rescan 3) 데이터스토어 → Increase Datastore Capacity 에서 같은 LUN(Expandable: Yes)을 고름. 다른 LUN 을 붙이는 extent 방식은 하나만 죽어도 전체가 위험합니다.

## vs-teaming | ESXi 네트워크 카드 이중화(NIC Teaming) | teaming failover 부하분산 ip hash originating port 업링크 | vmware-vsphere-8-0:2182-2210
기본값 Route based on originating virtual port: 스위치 설정이 필요 없고 VM 마다 업링크 하나를 씁니다.
IP Hash: 물리 스위치에 EtherChannel 이 있어야 하고, 표준 스위치(vSS)는 LACP 를 지원하지 않아 mode on 으로 묶습니다. 한쪽만 설정하면 통신이 끊깁니다.
분산 스위치(VDS): Route based on physical NIC load 를 권하고, LACP 도 쓸 수 있습니다.
물리 스위치 포트는 트렁크로 두고 portfast trunk 를 켭니다. 두 업링크의 허용 VLAN 이 같아야 전환 후에도 통신됩니다.

## vs-vlan | ESXi 에서 VM 통신이 안 됨 | 포트그룹 vlan 트렁크 vm 네트워크 안됨 vst | vmware-vsphere-8-0:2183
순서: 1) VM 의 네트워크 카드가 Connected 인지 2) 포트 그룹의 VLAN 번호(태그를 ESXi 가 붙이면 스위치는 트렁크, 0이면 access) 3) 스위치 트렁크 허용 목록 4) 업링크 상태 esxcli network nic list.
같은 호스트 안 VM 끼리는 되는데 밖이 안 되면 업링크나 스위치 트렁크 문제입니다.
가상 방화벽이나 중첩 ESXi 는 포트 그룹의 Forged transmits 와 MAC address changes 를 Accept 로 바꿔야 할 수 있습니다. 필요한 포트 그룹에만 적용합니다.

## vs-mgmt-lost | ESXi 관리 접속이 끊김 | 관리 네트워크 끊김 dcui 호스트 연결 not responding hostd 호스트 응답 없음 연결 끊김 not responding | vmware-vsphere-8-0:2241
VM 이 살아 있으면 관리 부분만 문제일 수 있습니다.
순서: 1) 호스트 관리 IP 로 ping 2) 콘솔(DCUI)의 Test Management Network 3) DCUI 에서 Restart Management Network 4) 관리 서비스 재시작: /etc/init.d/hostd restart, /etc/init.d/vpxa restart. VM 은 꺼지지 않습니다.
vCenter 를 통해 관리 네트워크를 잘못 바꾸면 연결이 끊긴 것을 알고 자동으로 되돌리는 기능(Networking Rollback)이 있습니다. LACP 나 vSAN 환경에서는 재시작 전에 영향을 먼저 확인합니다.

## vs-storage-lost | 스토리지 연결이 끊김(APD, PDL) | all paths down permanent device loss 경로 iscsi 멀티패스 데이터스토어 사라짐 | vmware-vsphere-8-0:2439
APD: 모든 경로가 끊겼지만 돌아올 수도 있다고 보는 상태. PDL: 스토리지가 그 장치는 없다고 알려 온 상태.
확인: esxcli storage core path list, esxcli storage nmp device list, vmkernel.log. 스위치 포트, FC 존, iSCSI VMkernel ping, 스토리지 쪽 매핑을 봅니다.
LUN 을 뺄 때는 데이터스토어 unmount → 장치 detach → 스토리지에서 매핑 해제 순서로 합니다. 바로 빼면 APD 가 됩니다.
HA 의 VMCP 를 켜면 APD, PDL 때 다른 호스트에서 VM 을 다시 켜 줍니다.

## vs-esxtop | VM 이 느릴 때 esxtop 으로 원인 찾기 | esxtop ready 성능 cpu 메모리 디스크 지연 davg kavg | vmware-vsphere-8-0:3301-3302
CPU(c): %RDY 는 CPU 를 기다린 비율입니다. vCPU 하나당 5% 를 넘으면 의심하고 10% 면 문제로 봅니다. vCPU 를 너무 많이 준 VM 을 줄입니다. %CSTP 가 높으면 vCPU 수를 줄입니다.
메모리(m): MCTLSZ(ballooning), SWCUR 와 SWR/s(swap)가 있으면 호스트 메모리가 부족합니다.
디스크(d, u): DAVG 는 스토리지 쪽 지연, KAVG 는 호스트 안쪽 지연입니다. DAVG 20ms 이상이 계속되거나 KAVG 2ms 이상이면 확인합니다.
수치 기준은 현장에서 흔히 쓰는 값입니다.

## vs-vcenter-down | vCenter 화면이 안 열림 | vcenter 접속 불가 503 서비스 vami 5480 vpxd 용량 | vmware-vsphere-8-0:1514
vCenter 가 죽어도 VM 은 계속 돌고 HA 도 동작합니다. 각 호스트에 직접 접속(https://<ESXi IP>/ui)할 수 있습니다.
순서: 1) https://<vCenter>:5480 관리 화면에서 상태와 디스크 사용량 2) SSH 로 service-control --status --all, 필요하면 service-control --start --all 3) df -h 로 로그 용량 4) 인증서 만료(STS 포함), 시각, DNS 5) root 비밀번호 만료.
백업에서 복구하려면 파일 기반 백업이 있어야 합니다.

## vs-vcenter-backup | vCenter 백업 | vcenter 백업 file-based 복구 스케줄 sftp vami | vmware-vsphere-8-0:1368
https://<vCenter>:5480 의 Backup 에서 SFTP, FTPS, HTTPS, NFS, SMB 등으로 매일 자동 백업을 만듭니다. 암호를 정했다면 따로 보관합니다.
복구는 같은 버전의 설치 ISO 로 Restore 를 고르고 백업 위치를 지정합니다. 분산 스위치 설정은 따로 Export 해 두면 좋습니다.
스냅샷은 vCenter 의 장기 백업을 대신하지 못합니다. 업그레이드 직전 짧게만 씁니다.

## vs-vcenter-root | vCenter root 비밀번호 분실 | root 비밀번호 잊음 초기화 만료 appliance photon |
순서: 1) vCenter VM 을 재시작하고 콘솔에서 GRUB 화면이 뜨면 e 2) linux 로 시작하는 줄 끝에 rw init=/bin/bash 추가 후 F10 3) mount -o remount,rw / 4) passwd 로 새 비밀번호 5) umount / 와 reboot -f.
SSO 관리자(administrator@vsphere.local)는 다른 계정입니다. root 로 들어가 /usr/lib/vmware-vmdir/bin/vdcadmintool 로 초기화합니다.
작업 전에 VM 스냅샷이나 백업을 남깁니다.

## vs-patch | ESXi 업그레이드와 패치 순서 | esxi 업데이트 vlcm 이미지 vcenter 먼저 유지보수 모드 | vmware-vsphere-8-0:1678
vCenter 를 먼저 올리고 그다음 ESXi 입니다. 낮은 버전 vCenter 는 높은 버전 ESXi 를 관리하지 못합니다.
준비: 하드웨어 호환 목록(서버, NIC, 스토리지 카드), 백업 프로그램 지원 버전, vCenter 백업.
진행: Lifecycle Manager 로 클러스터 이미지를 정하고 점검(Check Compliance) 뒤 Remediate. 호스트가 하나씩 유지보수 모드로 들어가고 VM 은 vMotion 으로 옮겨집니다.
옮겨지지 않는 VM 이 있으면 거기서 멈춥니다. 끝난 뒤 VMware Tools 를 올립니다.

## vs-maint | 유지보수 모드에 들어가지 못함 | maintenance mode 멈춤 2% vm 남음 이동 안됨 |
VM 이 호스트에서 나가지 못해서입니다. 남아 있는 VM 을 봅니다.
흔한 원인: DRS 가 꺼졌거나 수동, 연결된 ISO, 로컬 디스크의 VM, must 규칙, 다른 호스트의 자원 부족, vMotion 네트워크 오류.
조치: 남은 VM 을 직접 옮기거나 끕니다. vSAN 이면 데이터 이동 방식 때문에 오래 걸릴 수 있습니다.

## vs-time | ESXi 와 VM 시각이 틀림 | ntp 시각 오차 ad 로그인 실패 vmtools 동기화 |
시각이 틀리면 AD 로그인, 인증서, HA, 로그 비교가 모두 어긋납니다.
ESXi: Configure → Time Configuration 에서 NTP 를 넣고 서비스를 자동 시작으로 둡니다. 확인: esxcli system ntp get.
VM 안의 시각은 NTP 나 AD 중 한 곳에서만 맞추고, VMware Tools 시각 동기화와 겹치지 않게 합니다. 도메인 컨트롤러 VM 은 특히 Tools 동기화를 끕니다.

## vs-license | VMware 구독 전환과 VCF 9 라이선스 | 라이선스 구독 vcf vvf 9.0 90일 평가 broadcom | vmware-cloud-foundation-9-0:1470
Broadcom 은 영구 라이선스 판매를 끝내고 VCF, vSphere Foundation 같은 구독으로 바꿨습니다.
9.0 부터는 VCF Operations 에서 라이선스를 관리하고 vCenter 에 할당하면 그 아래 호스트에 함께 적용됩니다.
설치 후 평가 기간은 90일입니다. 만료되면 이미 켜진 VM 은 돌지만 끄고 나서 다시 켜지 못할 수 있으니 미리 확인합니다. 계약 조건은 구매처에서 확인합니다.

## vsan-basic | vSAN 구성 조건과 정책 | vsan ftt raid 호스트 3대 정책 디스크 | vmware-vsan-8-0:51-61
호스트 안의 디스크를 모아 공유 스토리지로 씁니다. 일반 구성은 호스트 3대 이상, 2대 구성은 별도 Witness 가 필요합니다.
정책의 FTT(견딜 장애 수): FTT=1 RAID-1 은 용량의 절반, RAID-5 는 약 75%, FTT=2 RAID-6 은 약 67% 를 씁니다. RAID-5, 6 은 호스트가 더 필요합니다.
올플래시는 10G 이상 네트워크가 필요하고 모든 부품이 vSAN 호환 목록에 있어야 합니다.

## vsan-maint | vSAN 호스트를 유지보수 모드로 | ensure accessibility full data migration resync 재동기화 60분 | vmware-vsan-8-0:51-193
데이터 처리 방식을 고릅니다. Ensure accessibility: 짧은 재부팅용. 꼭 필요한 데이터만 옮겨 빠르지만 그동안 다른 호스트가 죽으면 위험합니다. Full data migration: 오래 빼거나 제거할 때. 시간이 오래 걸립니다.
한 번에 한 대씩, 앞 호스트의 재동기화(Resyncing Objects)가 끝난 뒤 다음으로 갑니다. 60분 넘게 빠져 있으면 다른 호스트에 데이터를 다시 만들기 시작합니다.
먼저 Monitor → vSAN → Skyline Health 가 정상인지 봅니다.

## nsx-basic | NSX 의 Tier-0, Tier-1, 세그먼트 | nsx t0 t1 segment 게이트웨이 오버레이 edge | vmware-nsx-4-2:201
Segment 는 VM 이 붙는 가상 L2 네트워크, Tier-1 은 세그먼트끼리의 라우팅, Tier-0 은 물리 라우터와 연결되는 바깥 출구입니다. 물리망과는 보통 BGP 로 맺습니다.
Tier-0 와 NAT, VPN 같은 서비스는 Edge 노드에서 돕니다. Edge 는 두 대 이상으로 묶습니다.
호스트 사이는 Geneve 터널(TEP)로 통신하므로 TEP 구간의 MTU 를 1600 이상(보통 9000)으로 둡니다.

## nsx-dfw | NSX 분산 방화벽에서 막힘 | dfw 분산방화벽 규칙 traceflow 마이크로 세그멘테이션 차단 |
규칙은 각 VM 의 네트워크 카드 앞에서 적용되어 같은 대역 통신도 막을 수 있습니다. 범주(Ethernet, Emergency, Infrastructure, Environment, Application) 순서로, 그 안에서는 위에서부터 먼저 맞는 규칙이 적용됩니다.
원인 찾기: Plan & Troubleshoot 의 Traceflow 로 출발 VM 과 목적 VM 을 넣으면 어느 규칙에서 막혔는지 나옵니다.
기본 규칙을 차단으로 바꾸기 전에 DNS, DHCP, AD, 관리 접속을 먼저 허용합니다. vCenter 와 NSX Manager 는 제외 목록에 넣습니다.

## nsx-tep | NSX TEP 터널이 내려감 | tep geneve tunnel down mtu vlan 호스트 터널 | vmware-nsx-4-2:440
증상: 다른 호스트에 있는 VM 끼리만 통신이 안 됩니다. 같은 호스트 안에서는 됩니다.
확인: System → Fabric → Nodes 의 Tunnel Status, 호스트에서 vmkping ++netstack=vxlan -d -s 1572 <상대 TEP IP>.
원인: 스위치의 TEP VLAN 누락, 경로 중간의 MTU 부족, TEP 주소 중복이나 IP 풀 부족. 작은 ping 은 되고 1572 가 안 되면 MTU 입니다.
