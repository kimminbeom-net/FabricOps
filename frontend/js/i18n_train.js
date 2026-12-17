/* English strings for AI Ops > fault training / replay / SNMP (loaded after i18n.js). Scenario names come from the server catalog. */
if(typeof EN!=='undefined'){
Object.assign(EN,{
'합성':'Synthetic','합성 학습만 지우기':'Clear synthetic training only','랩 전용':'Lab only','미리보기':'Preview','이 조건으로 학습시키기':'Learn with these settings','학습 중…':'Learning…',
'seed 5개 연속 학습':'Learn 5 seeds in a row','seed 를 바꿔 가며 여러 번 학습':'Learn several times, changing the seed','로그 줄 수':'Log lines','기간(일)':'Days','장비 수':'Devices','어려움 (0~1)':'Difficulty (0-1)','seed (바꾸면 다른 상황)':'Seed (change for a different situation)',
'10,000줄':'10,000 lines','30,000줄':'30,000 lines','70,000줄':'70,000 lines','150,000줄':'150,000 lines','300,000줄':'300,000 lines',
'⚠ 합성 로그 문구는 시스코 로그 형식을 본떠 만든 것입니다 (장비에서 수집한 것이 아님). 합성 학습은':'⚠ Synthetic log text is modelled on Cisco log formats (it was not captured from devices). Synthetic training counts for only',
'으로만 반영되고, 화면에':'of the weight of real logs, and is marked on screen as','으로 구분됩니다. 실제 장애가 쌓이면 실제 쪽이 우선합니다.':'. Once real outages accumulate, real data takes priority.',
'랩 장애 주입':'Lab fault injection','지금 토폴로지는 PNET/EVE 랩이 아닙니다. 실장비 토폴로지에는 장애를 낼 수 없게 막혀 있습니다. 랩을 가져온 토폴로지에서 열어 주세요.':'This topology is not a PNET/EVE lab. Injecting faults into real-device topologies is blocked. Open this from an imported lab topology.',
'관리자만 쓸 수 있습니다.':'Admins only.','관리 접속(콘솔)이 설정된 랩 노드가 없습니다.':'No lab node has a management connection (console) set.',
'재생 평가 — 과거 로그를 시간 순서대로 다시 흘려 봅니다':'Replay evaluation — replay past logs in time order',
'데이터':'Data','합성 로그 (정답표 있음)':'Synthetic logs (with answer key)','기록된 실제 syslog':'Recorded real syslog','붙여넣기 · 파일':'Pasted / file','방식':'Mode','경고 기준 (확률)':'Warning threshold (probability)','창 (분)':'Window (min)',
'seed (학습과 다르게!)':'Seed (use a different one from training!)','줄 수':'Lines','기준값 훑어보기':'Sweep thresholds','로그 파일 (30MB 까지)':'Log file (up to 30MB)','평가 실행':'Run evaluation','평가 중…':'Evaluating…',
'적중률':'Hit rate','선행 시간(중앙값)':'Lead time (median)','헛경보':'False alarms','정밀도':'Precision','경고가 실제 장애로 이어진 비율':'Share of warnings that were followed by a real outage',
'합성 정답표 ·':'Synthetic answer key ·','합성 정답표':'Synthetic answer key',"합성 로그로 잰 값은 '이 시나리오 모음을 얼마나 잘 맞히는가' 이지 실제 망의 정확도가 아닙니다. 실제 평가는 timeline 이나 실제 로그를 넣어 확인하세요":"Numbers measured on synthetic logs show how well the engine predicts this scenario set, not accuracy on a real network. Evaluate on the recorded timeline or real logs for that.",
'학습 곡선(시간 4등분 적중률):':'Learning curve (hit rate by time quarter):','뒤로 갈수록 오르면 배우고 있다는 뜻':'rising toward the end means it is learning',
'경고 기준을 바꾸면 (적중 ↔ 헛경보 맞바꿈)':'Changing the threshold (hit rate ↔ false alarms trade-off)','기준':'Threshold','헛경보/일':'False alarms/day','선행(분)':'Lead (min)','시나리오별':'By scenario','시나리오':'Scenario','장애 수':'Outages','놓친 장애 (일부)':'Missed outages (sample)',
'SNMP 수집':'SNMP polling','v2c · 읽기 전용':'v2c · read-only','등록된 장비가 없습니다.':'No devices registered.','장비 추가 · 수정':'Add / edit device','SNMP 주소 (IP)':'SNMP address (IP)','커뮤니티 (저장만 하고 다시 보여 주지 않음)':'Community (stored only, never shown again)',
'연결 시험':'Test connection','지금 수집':'Poll now','임계값':'Thresholds','수집 주기(초)':'Polling interval (s)','CPU 주의(%) · AI 징후':'CPU elevated (%) · AI precursor','CPU 알람(%)':'CPU alarm (%)','메모리 주의(%)':'Memory elevated (%)','메모리 알람(%)':'Memory alarm (%)','입력 오류 주의(/분)':'Input errors elevated (/min)','입력 오류 알람(/분)':'Input errors alarm (/min)','사용률 알람(%)':'Utilization alarm (%)','임계값 저장':'Save thresholds',
'SNMP v2c (읽기 전용). 커뮤니티 문자열은 저장만 하고 다시 보여 주지 않습니다. v3 는 아직 지원하지 않습니다.':'SNMP v2c (read-only). The community string is stored but never shown again. v3 is not supported yet.',
'서서히 오르는 수치':'slowly rising values','는 자체 AI 의 징후 학습 로그에 넣습니다. 장비에는':'are fed into the built-in AI precursor learning. The device needs','가 필요하고, 가능하면':'and, if possible,','로 이 서버만 허용하세요.':'to allow only this server.','snmp-server community <문자열> RO':'snmp-server community <string> RO',
'가동 시간':'Uptime','주소':'Address','상태':'Status','수집 중':'Polling','대기':'Waiting',
'값 찾기 (읽기 명령만)':'Find values (read-only commands)','노드':'Node','반복 횟수':'Rounds','시나리오 사이 쉬는 시간(초)':'Pause between scenarios (s)','확인 문구 (LAB 입력)':'Confirmation (type LAB)','선택한 시나리오 주입 시작':'Start injecting selected scenarios','중지 (진행 중인 건 원복까지)':'Stop (current one finishes its rollback)',
'필요한 값 (고쳐 쓸 수 있음)':'Values needed (editable)','시각':'Time','노드 · 시나리오':'Node · scenario','결과':'Result','설정 예시':'setup example','가능':'Ready','값 없음':'No value',
'정답표 저장':'Answer key saved','주입 중':'Injecting','로그 안 옴':'No log received','원복 실패':'Rollback failed','오류':'Error'
});
const _sc={'인터페이스 다운 (케이블 · 포트 · 관리자 shutdown)':'Interface down (cable / port / admin shutdown)','링크 플랩 → err-disable':'Link flap → err-disable','광모듈 수신 약화 → 링크 다운':'Weak optic receive → link down','CRC/입력 오류 급증 → 포트 err-disable':'CRC/input error surge → port err-disable','듀플렉스 불일치':'Duplex mismatch','BPDU Guard 로 포트 차단':'Port blocked by BPDU Guard','포트 보안 위반':'Port security violation','UDLD 단방향 링크 감지':'UDLD unidirectional link detected','브로드캐스트/멀티캐스트 스톰':'Broadcast/multicast storm','L2 루프 (루프백 감지)':'L2 loop (loopback detected)','EtherChannel 멤버 이탈':'EtherChannel member removed','LACP/포트채널 설정 불일치':'LACP/port-channel mismatch','Native VLAN 불일치':'Native VLAN mismatch','STP 루트 브리지 변경':'STP root bridge change','STP 토폴로지 변경 폭주':'STP topology change burst','MAC 주소 플래핑':'MAC address flapping','DHCP Snooping 위반 (불법 DHCP 서버)':'DHCP snooping violation (rogue DHCP server)','IP 주소 중복':'Duplicate IP address','OSPF 이웃 끊김 (Dead timer)':'OSPF neighbor lost (dead timer)','OSPF MTU 불일치 (EXSTART 반복)':'OSPF MTU mismatch (stuck in EXSTART)','OSPF 인증 실패':'OSPF authentication failure','OSPF Area 불일치':'OSPF area mismatch','EIGRP 이웃 끊김':'EIGRP neighbor lost','EIGRP Stuck-in-Active':'EIGRP stuck-in-active','BGP 세션 끊김 (hold timer)':'BGP session down (hold timer)','BGP 상대가 세션 종료 (Cease)':'BGP peer closed session (Cease)','BGP 최대 prefix 초과':'BGP max-prefix exceeded','BGP 세션 플랩':'BGP session flap','BGP MD5 인증 실패':'BGP MD5 authentication failure','HSRP Active 변경':'HSRP active change','HSRP 중복 IP':'HSRP duplicate IP','VRRP 마스터 변경':'VRRP master change','BFD 세션 다운':'BFD session down','IP SLA / Track 상태 Down':'IP SLA / track state down','GRE/터널 다운':'GRE/tunnel down','IPsec 터널 장애':'IPsec tunnel failure','CPU 과부하 (임계 초과)':'CPU overload (over threshold)','메모리 부족 (MALLOCFAIL)':'Out of memory (MALLOCFAIL)','예기치 않은 재부팅':'Unexpected reload','팬 고장':'Fan failure','온도 임계 초과':'Temperature over critical','전원 모듈 장애':'Power supply failure','플래시/파일시스템 오류':'Flash/filesystem error','설정 변경 직후 장애 (작업 실수)':'Outage right after a config change (operator error)','잘못된 정적 경로 (블랙홀)':'Wrong static route (black hole)','NTP 동기화 상실':'NTP sync lost','AAA(RADIUS/TACACS) 서버 다운':'AAA (RADIUS/TACACS) server down','로그인 무차별 대입 (Quiet Mode)':'Login brute force (quiet mode)','SNMP 인증 실패 반복':'Repeated SNMP authentication failures','ACL 차단 로그 폭주':'ACL deny log flood','ARP 인스펙션 위반':'ARP inspection violation','vPC peer-keepalive 실패':'vPC peer-keepalive failure','vPC peer-link 다운':'vPC peer-link down','NX-OS 서비스 크래시':'NX-OS service crash','NX-OS 인터페이스 오류 증가 → 다운':'NX-OS interface errors rising → down','FEX 오프라인':'FEX offline'};
Object.assign(EN,_sc);
Object.assign(EN,{'링크':'Link','보안':'Security','라우팅':'Routing','이중화':'Redundancy','변경':'Change','데이터센터':'Data center'});
Object.assign(EN,{'각 장애':'For each outage','에 경고가 났는지(적중), 몇 분 전에 났는지(선행 시간), 장애 없이 난 경고가 몇 번인지(헛경보)를 셉니다.':'it counts whether a warning fired before it (hit), how many minutes before (lead time), and how many warnings fired without any outage (false alarms).',
'=백지에서 시간순으로 배우며 평가 ·':'= start blank and learn in time order while evaluating ·','=지금까지 학습한 모델로 처음 보는 데이터를 시험(가장 정직한 값) ·':'= test the model trained so far on unseen data (the most honest number) ·','=지금 모델에서 시작해 계속 배우며 평가.':'= start from the current model and keep learning while evaluating.',
'이전':'before'});
EN_RX.unshift(
 [/^SNMP v2c \(읽기 전용\)\. 커뮤니티 문자열은 저장만 하고 다시 보여 주지 않습니다\. v3 는 아직 지원하지 않습니다\. CPU · 메모리 · 인터페이스 오류 · 트래픽을 (\d+)초마다 읽어 임계값을 넘으면 알람을 내고, 아직 알람 전인$/,'SNMP v2c (read-only). The community string is stored but never shown again. v3 is not supported yet. CPU, memory, interface errors and traffic are read every $1 s; thresholds raise alarms, and values that are still below the alarm level but'],
 [/^장애 시나리오 (\d+)개 · 합성 학습$/,'$1 fault scenarios · synthetic training'],
 [/^(링크|보안|라우팅|이중화|장비|변경|데이터센터|L2|L3|WAN) (\d+)$/,(m,a,b)=>({링크:'Link',보안:'Security',라우팅:'Routing',이중화:'Redundancy',장비:'Equipment',변경:'Change',데이터센터:'Data center'}[a]||a)+' '+b],
 [/^실제 로그의 (\d+)% 비중$/,'$1% of real-log weight'],
 [/^(\d+)줄 · 장애 (\d+)건 · 시나리오 (\d+)개$/,'$1 lines · $2 outages · $3 scenarios'],
 [/^장애 (\d+) 중 (\d+)건 사전 경고$/,'$2 of $1 outages warned in advance'],[/^장애 몇 분 전에 경고$/,'Minutes of warning before the outage'],
 [/^하루 ([\d.]+)건 · 경고 (\d+)건 중$/,'$1 per day · of $2 warnings'],[/^기준 ([\d.]+) · 창 (\d+)분$/,'threshold $1 · window $2 min'],[/^직전 징후 (\d+)개?$/,'$1 precursor(s) before'],
 [/^(\d+(?:\.\d+)?)분$/,'$1 min'],
 [/^(\d+)일 (\d+)시간$/,'$1 d $2 h'],[/^(\d+)시간 (\d+)분$/,'$1 h $2 min'],
 [/^(\d+)줄 · 장애 사례 (\d+)건을 합성으로 학습했습니다\.$/,'Learned $1 lines · $2 outage cases as synthetic.'],
 [/^캠페인 (.+) · (\d+)\/(\d+)$/,'Campaign $1 · $2/$3'],
 [/^(\d+)분 정확도$/,'$1 min']
);
}
/* 공통 화면의 빈 상태 문구 (v16.9 점검에서 발견한 누락) */
if(typeof EN!=='undefined'){
Object.assign(EN,{'모두 정상':'All normal','알람 없음':'No alarms','이벤트 없음':'No events','이 기간에 장애가 없습니다':'No outages in this period'});
EN_RX.unshift([/^(.+) and (\d+)종$/,'$1 and $2 more'],[/^(.+) · 사용 중 (\d+) devices$/,'$1 · $2 in use'],[/^(.+) · 사용 중 (\d+)대$/,'$1 · $2 in use']);
}
if(typeof EN!=='undefined'){Object.assign(EN,{'이름 + 벤더 + 모델':'Name + vendor + model','MAC (선택)':'MAC (optional)','IP · MAC 은 지도에 그리지 않고 장비를 클릭했을 때만 보여 줍니다.':'IP and MAC are not drawn on the map; they appear only when you click a device.','MAC 형식':'MAC format','00:11:22:33:44:55 또는 0011.2233.4455 형식':'Use 00:11:22:33:44:55 or 0011.2233.4455'});
 for(const k of ['포트','연결','인터페이스'])if(!(k in EN))EN[k]={포트:'Port',연결:'Link',인터페이스:'Interfaces'}[k];}
if(typeof EN!=='undefined'){EN['고객사 미지정']='No customer';EN['토폴로지 저장']='Topology saved';EN_RX.unshift([/^고객사 미지정 · (.+)$/,'No customer · $1']);}
if(typeof EN!=='undefined'){Object.assign(EN,{'장비 종류 (OID 프로필)':'Device type (OID profile)'});EN_RX.unshift([/^OID 설정 경고 (\d+)건$/,'OID config warnings: $1']);}
