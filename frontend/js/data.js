/* FabricOps · 상태 · 알람 · 지표 · 데모 엔진 · 벤더별 명령 */
'use strict';
const hash=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0};
const rng=seed=>()=>((seed=Math.imul(seed^seed>>>15,seed|1)+0x6D2B79F5|0)>>>0)/4294967296;

/* ---------------- 벤더 · OS별 명령 ---------------- */
const QC={
 'IOS-XE':['show version','show ip interface brief','show interfaces status','show logging | last 20','show ip route summary','show processes cpu sorted | ex 0.00','show environment all','show running-config | section hostname'],
 'NX-OS':['show version','show interface brief','show vpc brief','show port-channel summary','show ip ospf neighbors','show bgp l2vpn evpn summary','show nve peers','show logging last 20'],
 'FTD':['show version','show failover','show interface ip brief','show conn count','show cpu usage','show route','show logging','show running-config | include hostname'],
 'AOS-CX':['show version','show interface brief','show vsx status','show lacp interfaces','show ip route','show system resource-utilization','show logging -r -n 20','show running-config | include hostname'],
 'Alteon OS':['/info/sys/general','/stats/slb/virt','/info/slb/real','/info/slb/dump','/stats/mp/cpu','/info/sys/log'],
 'ISE':['show version','show application status ise','show cpu usage','show disks','show logging application ise-psc.log tail count 20'],
 'FMC':['show version','show managers','show cpu','show disk'],
 'linux':['uptime','free -h','df -h','systemctl status zabbix-server --no-pager','ip -br a','journalctl -p err -n 20 --no-pager'],
 'win':['hostname','ipconfig','systeminfo | findstr /B /C:"OS"','Get-Service DNS,NTDS,DHCPServer']};
const qcOf=n=>{const o=n?.os||'';if(QC[o])return QC[o];if(QC_EXTRA[o])return QC_EXTRA[o];if(/ubuntu|esxi|linux/i.test(o))return QC.linux;if(/windows/i.test(o))return QC.win;return QC['IOS-XE']};

/* ---------------- 지표 (데모: 무작위 흐름 / 실시간: 서버 값) ---------------- */
function seedMetrics(t){if(S.mode!=="demo")return;for(const n of t.nodes){if(!isM(n)||S.metrics[n.id])continue;const r=rng(hash(n.id));
 const base=n.type==='server'?25:n.type==='firewall'?30:15;
 const cpu=[],mem=[],tmp=[];let c=base+r()*20,m=35+r()*30,tp=38+r()*10;
 for(let i=0;i<40;i++){c=Math.max(2,Math.min(95,c+(r()-.5)*8));m=Math.max(10,Math.min(95,m+(r()-.5)*2));tp=Math.max(25,Math.min(80,tp+(r()-.5)*1.5));cpu.push(c);mem.push(m);tmp.push(tp)}
 S.metrics[n.id]={cpu,mem,tmp,up:Math.floor(5+r()*180)*86400+Math.floor(r()*86400),lat:+(0.4+r()*3).toFixed(1)}}}
function stepMetrics(){for(const[id,m]of Object.entries(S.metrics)){const down=S.status[id]?.state==='down';const r=Math.random;
 const push=(a,v,lo,hi)=>{a.push(Math.max(lo,Math.min(hi,v)));if(a.length>40)a.shift()};
 const c=m.cpu.at(-1),spike=r()<.01?40:0;push(m.cpu,down?0:c+(r()-.5)*7+spike-(c>70?4:0),1,99);push(m.mem,m.mem.at(-1)+(r()-.5)*1.2,5,97);push(m.tmp,m.tmp.at(-1)+(r()-.5)*.8,25,85);
 if(!down)m.up+=P.interval>0?4:4;m.lat=down?null:+Math.max(.2,(m.lat||1)+(r()-.5)*.4).toFixed(1)}}
const fmtUp=s=>s==null?'—':`${s/86400|0}일 ${(s%86400)/3600|0}시간`;
const spark=(arr,color,max=100)=>{if(!arr?.length)return '<svg></svg>';const w=200,h=34,n=arr.length;const pts=arr.map((v,i)=>`${(i/(n-1)*w).toFixed(1)},${(h-2-(v/max)*(h-4)).toFixed(1)}`).join(' ');
 return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="0,${h} ${pts} ${w},${h}" fill="${color}" opacity=".12"/><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`};

/* ---------------- 인터페이스 (데모) ---------------- */
function ifsOf(n){const r=rng(hash(n.id+'if'));const cnt={l2switch:24,l3switch:24,nexus:24,router:8,firewall:8,l4:8,server:4}[n.type]||4;
 const pre={nexus:'Eth1/','l3switch':n.vendor==='HPE Aruba'?'1/1/':'Te1/0/','l2switch':n.vendor==='HPE Aruba'?'1/1/':'Gi1/0/',router:'Te0/0/',firewall:'Eth1/',l4:'port ',server:'eno'}[n.type]||'if';
 const out=[];for(let i=1;i<=cnt;i++){const x=r();out.push({n:pre+i,st:S.status[n.id]?.state==='down'&&i<=2?'dn':x<.12?'ad':x<.15?'dn':'up'})}return out}

/* ---------------- 알람 ---------------- */
function normAlarm(a){return Object.assign({id:uid('a'),t:new Date().toISOString(),sev:'warn',node:'',msg:'',ack:false,ackBy:'',cleared:false,maint:false,tid:S.cur},a)}
function clearFor(a){const k=a.key||'node';for(const x of S.alarms)if(x.node===a.node&&x.sev!=='ok'&&!x.cleared&&(x.key||(x.sev==='crit'?'node':''))===k){x.cleared=true;x.clearedAt=a.t}}
function addAlarm(a,silent){a=normAlarm(a);if(S.maint[a.node])a.maint=true;
 if(a.sev==='ok')clearFor(a);
 S.alarms.unshift(a);S.alarms=S.alarms.slice(0,800);if(!silent)notifyAlarm(a);refreshAlarmUI();return a}
async function ackAlarm(id,note=''){const a=S.alarms.find(x=>x.id===id);if(!a||!can('ack'))return;
 if(S.mode==='live'){try{const r=await api('events/'+encodeURIComponent(id)+'/ack',{method:'POST',body:JSON.stringify({note})});if(r.zabbix_error)toast('warn','Zabbix 확인 실패',r.zabbix_error)}catch(e){toast('warn','확인 처리 실패',e.message);return}}
 const first=!a.ack;a.ack=true;a.ackBy=a.ackBy||S.user;a.ackAt=a.ackAt||new Date().toISOString();if(note)(a.notes=a.notes||[]).push({by:S.user,t:new Date().toISOString(),text:note});
 addLog(first?'알람 확인':'알람 메모',mnode(a.node)?.name||a.node);refreshAlarmUI()}
async function ackAll(){if(!can('ack'))return;const open=S.alarms.filter(a=>!a.ack&&a.sev!=='ok');if(!open.length)return;
 if(S.mode==='live'){try{await api('events/ack-all',{method:'POST',body:JSON.stringify({tid:S.cur})})}catch(e){toast('warn','확인 처리 실패',e.message);return}}
 for(const a of open){a.ack=true;a.ackBy=S.user;a.ackAt=new Date().toISOString()}addLog('알람 일괄 확인',`${open.length}건`);refreshAlarmUI()}
const openAlarms=()=>S.alarms.filter(a=>!a.ack&&!a.cleared&&a.sev!=='ok'&&a.tid===S.cur&&!a.maint);
function refreshAlarmUI(){const open=openAlarms(),crit=open.filter(a=>a.sev==='crit'&&!a.cleared);
 for(const el of $$('#toasts .toast[data-aid]')){const x=S.alarms.find(a=>a.id===el.dataset.aid);if(!x||x.ack||x.cleared)el.remove()}
 $('#alarmN').textContent=open.length;$('#alDot').className='dot'+(crit.length?' bad':open.length?' warn':'');$('#alarmPill').classList.toggle('hot',crit.length>0);
 const nb=$('#navAl');nb.hidden=!open.length;nb.textContent=open.length>99?'99+':open.length;
 const down=MT()?.nodes.filter(n=>isM(n)&&S.status[n.id]?.state==='down'&&!S.maint[n.id])||[];
 const bn=$('#banner');bn.hidden=!down.length;
 if(down.length){bn.className='banner'+(crit.length?' blink':'');bn.innerHTML=`<span>⚠ 장애 ${down.length}대: ${down.slice(0,4).map(n=>esc(n.name)).join(', ')}${down.length>4?` 외 ${down.length-4}대`:''}${IMP.size?` · 영향(고립) ${IMP.size}대`:''}</span><span class="sp"></span>${crit.length&&can('ack')?'<button type="button" data-ackall>모두 확인</button>':''}<button type="button" data-goal>알람 보기</button>`}
 if(!crit.length)flashTitle(false);
 const v=curView();if(v==='alarms')renderAlarmsView();if(v==='dashboard')renderDashboard(true);if(v==='map'&&!S.edit&&!SIM.on)renderSide();}
$('#banner').addEventListener('click',e=>{if(e.target.closest('[data-ackall]')){ackAll();return}if(e.target.closest('[data-goal]')){go('alarms');return}const d=MT()?.nodes.find(n=>isM(n)&&S.status[n.id]?.state==='down');if(d){go('map');setTimeout(()=>{selectOnly(d.id);focusNode(d.id,true)},60)}});

/* ---------------- 상태 반영 ---------------- */
function applyStatus(next,metrics){const t=MT();if(!t)return;
 for(const n of t.nodes){if(!isM(n))continue;const a=S.status[n.id]?.state,b=next[n.id]?.state;
  if(a&&b&&a!==b&&S.mode==='demo'){const kids=[...impacted(t,new Set([n.id]))].map(mnode).filter(Boolean);
   if(b==='down'){addAlarm({sev:'crit',node:n.id,key:'node',msg:'장비 응답 없음 · 관리망 접속 실패'+(kids.length?` · 영향(고립) ${kids.length}대`:'')});for(const k of kids)addAlarm({sev:'crit',node:k.id,key:'node',cause:n.name,msg:'장비 응답 없음'},true)}
   else if(a==='down'){addAlarm({sev:'ok',node:n.id,key:'node',msg:'장비 응답 복구'});for(const k of kids)addAlarm({sev:'ok',node:k.id,key:'node',msg:'장비 응답 복구'},true)}}}
 S.status=next;if(metrics)for(const[id,m]of Object.entries(metrics)){const x=S.metrics[id]||{cpu:[],mem:[],tmp:[]};if(m.cpu!=null){x.cpu.push(m.cpu);if(x.cpu.length>40)x.cpu.shift()}if(m.mem!=null){x.mem.push(m.mem);if(x.mem.length>40)x.mem.shift()}if(m.tmp!=null){x.tmp.push(m.tmp);if(x.tmp.length>40)x.tmp.shift()}if(m.up!=null)x.up=m.up;if(m.lat!==undefined)x.lat=m.lat;S.metrics[id]=x}
 const t2=MT();IMP=impacted(t2,new Set(t2.nodes.filter(n=>S.status[n.id]?.state==='down').map(n=>n.id)));
 if(S.mode==='demo')bgCompute();
 renderUp();refreshAlarmUI();
 const v=curView();if(v==='map'&&S.ctx==='mon'&&!S.edit&&!drag)render();if(v==='inventory')renderInventory(true);if(S.drawer)renderDrawer();}
function renderUp(){const t=MT();if(!t)return;const m=t.nodes.filter(isM);const down=m.filter(n=>S.status[n.id]?.state==='down'&&!S.maint[n.id]).length;const up=m.filter(n=>S.status[n.id]?.state==='up').length;
 $('#upN').textContent=`${up}/${m.length}`;$('#upDot').className='dot'+(down?' bad':up?'':' off');$('#upPill').title=`정상 ${up} · 장애 ${down} · ${S.mode==='live'?'연결 안 됨':'확인 전'} ${m.length-up-down}`}
$('#upPill').onclick=()=>{S.inv.st=S.inv.st==='down'?'':'down';go('inventory')};
$('#alarmPill').onclick=()=>go('alarms');

/* ---------------- 데모 엔진 ---------------- */
const DEMO_MSG=[['warn','CPU 사용률 85% 초과 (5분 평균)'],['warn','인터페이스 CRC 오류 증가'],['warn','팬 속도 이상 감지'],['warn','전원 공급 장치 1 이중화 손실'],['warn','BGP 세션 flap 감지'],['info','설정 변경 감지 (running-config)'],['warn','메모리 사용률 90% 초과'],['warn','온도 임계치 근접 (68°C)']];
function demoTick(){const t=MT();if(!t)return;stepMetrics();
 const nx={};for(const n of t.nodes)if(isM(n))nx[n.id]={state:S.sim.has(n.id)?'down':'up',problems:[]};
 if(Math.random()<.06){const m=t.nodes.filter(isM),n=m[Math.random()*m.length|0],[sev,msg]=DEMO_MSG[Math.random()*DEMO_MSG.length|0];if(n&&!S.sim.has(n.id))addAlarm({sev,node:n.id,msg})}
 applyStatus(nx)}
function simulateFailure(id){const t=MT();let n=id?mnode(id):null;
 if(!n){const m=t.nodes.filter(x=>['l3switch','l2switch','nexus','router','firewall'].includes(x.type)&&isM(x)&&!S.sim.has(x.id));n=m[Math.random()*m.length|0]}
 if(!n)return;S.sim.add(n.id);addLog('장애 시뮬레이션',n.name,false);demoTick();
 setTimeout(()=>{S.sim.delete(n.id);demoTick()},15000);return n}

/* ---------------- 실시간: 이벤트 푸시 (WebSocket) ---------------- */
let evWS=null,evRetry=0;
function connectEvents(){if(S.mode!=='live')return;const base=location.pathname.replace(/[^/]*$/,'');
 try{evWS=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}${base}ws/events`)}catch(e){return}
 evWS.onopen=()=>{evRetry=0;$('#modeB').textContent='실시간 · 연결됨';evWS.send(JSON.stringify({type:'sub',tid:S.cur}))};
 evWS.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch(x){return}
  if(m.type==='status'&&m.tid===SITE.active&&SITE.offline!==!!m.local_down){SITE.offline=!!m.local_down;renderSite()}
  if(m.type==='status'&&m.tid===S.cur){S.source=m.source;S.maint=m.maint||{};S.plan=m.plan||{};S.linkUtil=m.links||{};$('#modeB').textContent='실시간 · '+(m.source==='zabbix'?'Zabbix':'접속 점검');applyStatus(m.nodes||{},m.metrics)}
  if(m.type==='event'){const a=normAlarm(m.event);if(a.tid!==S.cur){if(a.sev==='crit')toast('crit','다른 토폴로지 장애',`${a.tname||a.tid} · ${a.node}: ${a.msg}`);return}
   const i=S.alarms.findIndex(x=>x.id===a.id);if(i>=0)S.alarms[i]=a;else{if(a.sev==='ok')clearFor(a);S.alarms.unshift(a);notifyAlarm(a)}refreshAlarmUI()}
  if(m.type==='syslog'){if(!m.log.tid||m.log.tid===S.cur){slPush(m.log);if(S._slall)S._slall.unshift(m.log)}return}
  if(m.type==='escalated'){const a=S.alarms.find(x=>x.id===m.id);if(a){a.escalated=m.t;refreshAlarmUI()}return}
  if(m.type==='ack'){for(const x of S.alarms){if(m.ids.includes(x.id)){x.ack=true;x.ackBy=x.ackBy||m.by}if(m.notes?.[x.id])x.notes=m.notes[x.id];if(m.assign&&x.id in m.assign)x.assignee=m.assign[x.id]}refreshAlarmUI()}
  if(m.type==='site'){siteSet(m);return}
  if(m.type==='x'){window.onXChange?.(m.col);return}};
 evWS.onclose=()=>{$('#modeB').textContent='실시간 · 재연결 중';setTimeout(connectEvents,Math.min(30000,1000*2**evRetry++))}}
async function loadLive(){if(!S.cur)return;try{const r=await api('status/'+encodeURIComponent(S.cur));S.source=r.source;S.maint=r.maint||{};S.plan=r.plan||{};S.linkUtil=r.links||{};applyStatus(r.nodes||{},r.metrics)}catch(e){}
 try{const ev=await api('events?tid='+encodeURIComponent(S.cur)+'&limit=300');S.alarms=ev.map(normAlarm);refreshAlarmUI()}catch(e){}}

/* ---------------- 점검 모드 ---------------- */
async function setMaint(id,on,minutes=60,note='',from=0){const n=mnode(id);if(!n||!can('maint'))return;const later=on&&from>Date.now()+5000;
 if(S.mode==='live'){try{const r=await api(`maintenance/${encodeURIComponent(S.cur)}/${encodeURIComponent(id)}`,{method:on?'PUT':'DELETE',body:on?JSON.stringify({minutes,note,from:later?from:0}):undefined});S.maint=r.maint||{};S.plan=r.plan||{}}catch(e){toast('warn','점검 모드 실패',e.message);return}}
 else{if(on){const f=later?from:Date.now();(later?S.plan:S.maint)[id]={from:f,until:f+minutes*60000,note,by:S.user}}else{delete S.maint[id];delete S.plan[id]}}
 const lbl=later?'점검 예약':on?'점검 모드 시작':'점검 종료 · 예약 취소';addLog(lbl,n.name);toast('info',lbl,`${n.name}${later?` · ${mdhm(new Date(from).toISOString())}부터 ${minutes}분`:on?` · ${minutes}분 동안 알림을 보내지 않습니다`:''}`);
 renderUp();refreshAlarmUI();if(curView()==='map')render();if(S.drawer)renderDrawer();if(curView()==='inventory')renderInventory(true)}
setInterval(()=>{if(S.mode!=='demo')return;let ch=false;for(const[id,p]of Object.entries(S.plan))if(p.from<=Date.now()){S.maint[id]=p;delete S.plan[id];ch=true;toast('info','예약 점검 시작',mnode(id)?.name||id)}for(const[id,m]of Object.entries(S.maint))if(m.until&&m.until<Date.now()){delete S.maint[id];ch=true}if(ch){renderUp();if(curView()==='map')render()}},10000);
function maintDlg(id){const n=mnode(id);const d=new Date(Date.now()+3600000);d.setMinutes(0,0,0);const loc=new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
 dialog(`<h3>${esc(n.name)} 점검</h3><div class="form"><label>시작<span class="seg" style="display:flex"><button type="button" data-mw="now" class="on" style="flex:1">지금</button><button type="button" data-mw="later" style="flex:1">예약</button></span></label>
<label id="mwAt" hidden>시작 시각<input class="f" type="datetime-local" name="at" value="${loc}"></label>
<label>기간<select class="f" name="m"><option value="30">30분</option><option value="60" selected>1시간</option><option value="120">2시간</option><option value="240">4시간</option><option value="480">8시간</option><option value="1440">하루</option></select></label><label>작업 내용<input class="f" name="note" placeholder="예: IOS 17.12 업그레이드"></label></div>
<div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri" id="mwOk">점검 시작</button></div>`,f=>{const later=!$('#mwAt').hidden;const from=later?new Date(f.at.value).getTime():0;if(later&&!(from>Date.now())){toast('warn','점검 예약','지금 이후 시각을 고르세요');return false}setMaint(id,true,+f.m.value,f.note.value.trim(),from);return true});
 $('#dlg').querySelectorAll('[data-mw]').forEach(b=>b.onclick=()=>{const l=b.dataset.mw==='later';$('#mwAt').hidden=!l;$('#dlg').querySelectorAll('[data-mw]').forEach(x=>x.classList.toggle('on',x===b));$('#mwOk').textContent=l?'예약':'점검 시작'})}

/* ---------------- Ping ---------------- */
async function doPing(id){const n=mnode(id);if(!n)return 'no device';
 if(S.mode==='live'){try{const r=await api(`tools/ping/${encodeURIComponent(S.cur)}/${encodeURIComponent(id)}`,{method:'POST'});addLog('Ping',n.name);return r.output}catch(e){return 'Ping 실패: '+e.message}}
 await new Promise(r=>setTimeout(r,700));addLog('Ping',n.name);
 if(S.status[id]?.state==='down')return `PING ${n.ip}: 56 data bytes\nRequest timeout for icmp_seq 0\nRequest timeout for icmp_seq 1\nRequest timeout for icmp_seq 2\nRequest timeout for icmp_seq 3\n\n--- ${n.ip} ping statistics ---\n4 packets transmitted, 0 received, 100% packet loss`;
 const b=S.metrics[id]?.lat||1;const rs=[0,1,2,3].map(()=>(b+Math.random()*.6).toFixed(2));
 return `PING ${n.ip}: 56 data bytes\n${rs.map((v,i)=>`64 bytes from ${n.ip}: icmp_seq=${i} ttl=254 time=${v} ms`).join('\n')}\n\n--- ${n.ip} ping statistics ---\n4 packets transmitted, 4 received, 0% packet loss\nrtt min/avg/max = ${Math.min(...rs)}/${(rs.reduce((a,c)=>a+ +c,0)/4).toFixed(2)}/${Math.max(...rs)} ms  (데모 값)`}

/* ---------------- 설정 백업 ---------------- */
const demoBackups={};
function demoConfig(n,ver){const vlans=[10,20,30,40,99].concat(ver>1?[50]:[]);
 if(n.vendor==='HPE Aruba')return `! AOS-CX ${n.model}\nhostname ${n.name}\nuser admin group administrators password ciphertext ****\nntp server 10.99.12.30\n${vlans.map(v=>`vlan ${v}\n    name VLAN${v}`).join('\n')}\ninterface mgmt\n    ip static ${n.ip}/24\nvsx\n    inter-switch-link lag 256\n    role ${n.name.endsWith('1')?'primary':'secondary'}\nsnmp-server community ****\nlogging 10.99.12.31\n`;
 if(n.vendor==='Radware')return `/c/sys/mmgmt\n\taddr ${n.ip}\n\tmask 255.255.255.0\n/c/slb/real 1\n\tena\n\trip 10.30.10.11\n/c/slb/real 2\n\tena\n\trip 10.30.10.12\n/c/slb/group 1\n\tadd 1\n\tadd 2\n${ver>1?'\tmetric leastconns\n':''}/c/slb/virt 1\n\tena\n\tvip 203.0.113.10\n`;
 if(n.os==='NX-OS')return `!Command: show running-config\nhostname ${n.name}\nfeature ospf\nfeature bgp\nfeature vpc\nfeature nv overlay\n${vlans.map(v=>`vlan ${v}\n  vn-segment ${10000+v}`).join('\n')}\nvpc domain 10\n  peer-keepalive destination 10.99.12.${(hash(n.id)%200)+20}\ninterface mgmt0\n  vrf member management\n  ip address ${n.ip}/24\nlogging server 10.99.12.31\n`;
 return `!\nversion 17.12\nhostname ${n.name}\n!\naaa new-model\naaa authentication login default group tacacs+ local\n!\n${vlans.map(v=>`vlan ${v}\n name VLAN${v}`).join('\n')}\n!\ninterface GigabitEthernet0/0\n description OOB-MGMT\n vrf forwarding Mgmt-vrf\n ip address ${n.ip} 255.255.255.0\n!\nlogging host 10.99.12.31\nntp server 10.99.12.30\n${ver>1?'ip ssh version 2\n':''}end\n`}
async function listBackups(id){if(S.mode==='live')return api(`backups/${encodeURIComponent(S.cur)}/${encodeURIComponent(id)}`);
 const n=mnode(id);if(!demoBackups[id]){const t0=Date.now()-3*86400000;demoBackups[id]=[{name:mdhm(t0).replace(/\D/g,''),t:new Date(t0).toISOString(),body:demoConfig(n,1)},{name:mdhm(Date.now()-86400000).replace(/\D/g,''),t:new Date(Date.now()-86400000).toISOString(),body:demoConfig(n,2)}]}
 return demoBackups[id].map(b=>({name:b.name,t:b.t,size:b.body.length}))}
async function runBackup(id){const n=mnode(id);if(S.mode==='live'){const r=await api(`backups/${encodeURIComponent(S.cur)}/${encodeURIComponent(id)}`,{method:'POST'});addLog('설정 백업',n.name);return r}
 await listBackups(id);await new Promise(r=>setTimeout(r,800));const b={name:mdhm(Date.now()).replace(/\D/g,'')+'b',t:new Date().toISOString(),body:demoConfig(n,2)};const prev=demoBackups[id].at(-1);demoBackups[id].push(b);addLog('설정 백업',n.name);const df=lineDiff(prev?.body||'',b.body),add=df.filter(x=>x[0]==='+ ').length,rem=df.filter(x=>x[0]==='- ').length;if(add||rem)addAlarm({sev:'info',node:id,key:'cfg',msg:`설정 변경 감지 (+${add} / −${rem}줄)`});return{...b,changed:!!(add||rem),add,rem}}
async function getBackup(id,name){if(S.mode==='live')return (await api(`backups/${encodeURIComponent(S.cur)}/${encodeURIComponent(id)}/${encodeURIComponent(name)}`)).body;return demoBackups[id].find(b=>b.name===name)?.body||''}
function lineDiff(a,b){const A=a.split('\n'),B=b.split('\n'),m=A.length,n=B.length,dp=Array.from({length:m+1},()=>new Uint16Array(n+1));
 for(let i=m-1;i>=0;i--)for(let j=n-1;j>=0;j--)dp[i][j]=A[i]===B[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
 const out=[];let i=0,j=0;while(i<m&&j<n){if(A[i]===B[j]){out.push(['  ',A[i]]);i++;j++}else if(dp[i+1][j]>=dp[i][j+1])out.push(['- ',A[i++]]);else out.push(['+ ',B[j++]])}
 while(i<m)out.push(['- ',A[i++]]);while(j<n)out.push(['+ ',B[j++]]);return out}

/* ---------------- 데모 콘솔 응답 ---------------- */
function demoOut(n,c){const down=S.status[n.id]?.state==='down',m=S.metrics[n.id]||{};const cpu=(m.cpu?.at(-1)||10).toFixed(0);
 const L=c.toLowerCase();
 if(L==='show version'||L==='/info/sys/general'||/^(display version|get system status|show system info|show sys version|show version all|show ns version)$/.test(L)){
  if(n.vendor==='HPE Aruba')return `-----------------------------------------------------------------\nArubaOS-CX\n(c) Copyright Hewlett Packard Enterprise Development LP\n-----------------------------------------------------------------\nVersion      : FL.10.13.1010\nBuild Date   : 2025-08-14\nPlatform     : ${n.model}\nUptime       : ${fmtUp(m.up)}`;
  if(n.vendor==='Radware')return `System Information at ${hhmmss()}\nAlteon Application Switch ${n.model}\nSoftware Version 33.5.4.0 (FLASH image1), active configuration.\nSwitch is up ${fmtUp(m.up)}\nMgmt port IP: ${n.ip}`;
  if(n.os==='FTD')return `-------------------[ ${n.name} ]--------------------\nModel                     : Cisco ${n.model} Threat Defense\nSoftware Version          : 7.6.1 (Build 291)\nVDB version               : 400\n----------------------------------------------------\nUptime: ${fmtUp(m.up)}`;
  if(n.os==='NX-OS')return `Cisco Nexus Operating System (NX-OS) Software\nTAC support: http://www.cisco.com/tac\n  NXOS: version 10.4(5)\n  cisco ${n.model} Chassis\n  Kernel uptime is ${fmtUp(m.up)}`;
  if(/ubuntu/i.test(n.os))return `${n.name} ${n.os}`;
  if(n.vendor&&n.vendor!=='Cisco')return `${n.vendor} ${n.model||''}\nSoftware: ${n.os||''}\nUptime: ${fmtUp(m.up)}\n(데모 응답 · 실제 장비 출력과 다를 수 있음)`;
  return `Cisco IOS XE Software, Version 17.12.04\nCisco ${n.model} (${n.os})\n${n.name} uptime is ${fmtUp(m.up)}\nSystem image file is "bootflash:packages.conf"`}
 if(/interface (ip )?brief|interfaces status|interface status|interfaces terse|interface all|interfaces brief|get system interface|show net interface|show ports/.test(L))return ifsOf(n).slice(0,10).map(i=>`${i.n.padEnd(12)} ${i.st==='up'?'up        up':i.st==='ad'?'admin-down down':'\x1b[31mdown      down\x1b[0m'}`).join('\n');
 if(/cpu|resource-utilization|\/stats\/mp\/cpu/.test(L))return `CPU utilization for five seconds: ${cpu}%; one minute: ${cpu}%; five minutes: ${Math.max(1,cpu-3)}%\nMemory used: ${(m.mem?.at(-1)||40).toFixed(0)}%`;
 if(/vpc brief/.test(L))return `vPC domain id                     : 10\nPeer status                       : peer adjacency formed ok\nvPC keep-alive status             : peer is alive\nConfiguration consistency status  : success\nvPC role                          : ${n.name.endsWith('1')?'primary':'secondary'}`;
 if(/vsx status/.test(L))return `VSX Operational State\n---------------------\n  ISL channel             : In-Sync\n  ISL mgmt channel        : operational\n  Config Sync Status      : In-Sync\n  Device Role             : ${n.name.endsWith('1')?'primary':'secondary'}`;
 if(/failover/.test(L))return `Failover On\nFailover unit ${n.name.endsWith('1')?'Primary':'Secondary'}\nFailover LAN Interface: FOVER Ethernet1/8 (up)\nThis host: ${n.name.endsWith('1')?'Primary - Active':'Secondary - Standby Ready'}\nOther host: ${n.name.endsWith('1')?'Secondary - Standby Ready':'Primary - Active'}`;
 if(/ospf neighbor/.test(L))return `Neighbor ID     Pri State      Up Time  Address         Interface\n10.255.0.1        1 FULL/ -    42d03h   10.1.0.1        Eth1/49\n10.255.0.2        1 FULL/ -    42d03h   10.1.0.5        Eth1/50`;
 if(/evpn summary|nve peers/.test(L))return `Neighbor        V    AS    MsgRcvd  Up/Down  State/PfxRcd\n10.255.0.101    4 65000   182342  42d03h   212\n10.255.0.102    4 65000   182339  42d03h   212`;
 if(/logging|\/info\/sys\/log|journalctl/.test(L))return S.alarms.filter(a=>a.node===n.id).slice(0,8).map(a=>`${mdhm(a.t)} %${a.sev==='crit'?'LINK-3-UPDOWN':'SYS-4-WARN'}: ${a.msg}`).join('\n')||`${hhmmss()} %SYS-5-CONFIG_I: Configured from console by admin`;
 if(/hostname/.test(L))return `hostname ${n.name}`;
 if(/slb\/virt|slb\/real|slb\/dump/.test(L))return `1: IP4 203.0.113.10, enabled\n    real servers: 2 up, 0 down\n    current sessions: ${Math.floor(Math.random()*900+100)}`;
 if(L==='uptime')return ` ${hhmmss()} up ${fmtUp(m.up)},  load average: 0.21, 0.18, 0.15`;
 if(/free -h/.test(L))return `               total        used        free\nMem:            62Gi        ${(m.mem?.at(-1)*0.62||20).toFixed(0)}Gi        30Gi`;
 if(/df -h/.test(L))return `Filesystem      Size  Used Avail Use% Mounted on\n/dev/sda2       1.8T  412G  1.3T  25% /`;
 if(/route/.test(L))return `Gateway of last resort is 10.0.0.1 to network 0.0.0.0\nO*E2  0.0.0.0/0 [110/1] via 10.0.0.1\nC     10.99.12.0/24 is directly connected, Mgmt`;
 return null}
