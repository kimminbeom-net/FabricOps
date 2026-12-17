/* FabricOps · 운영 기능: 자산 · 유지보수 계약, Syslog */
'use strict';

/* ================= 자산 · 유지보수 계약 ================= */
const dday=d=>{if(!d)return null;const t=new Date(d+'T00:00:00');if(isNaN(t))return null;return Math.ceil((t-new Date(new Date().toDateString()))/86400000)};
const ddChip=n=>{const x=dday(n.support_end);if(x==null)return'';return x<0?`<span class="chip bad" title="유지보수 계약 만료 ${esc(n.support_end)}">계약 만료</span>`:x<=90?`<span class="chip warn" title="유지보수 계약 만료 ${esc(n.support_end)}">계약 D-${x}</span>`:''};
function assetHTML(n){const x=dday(n.support_end);const has=n.serial||n.purchase||n.support_end||n.support_vendor;
 return `<div class="card" style="padding:12px"><div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><b style="font-size:14px">자산 · 유지보수</b><span class="sp"></span>${can('edit')?'<button class="btn sm" type="button" id="assetEdit">수정</button>':''}</div>
 ${has?`<dl class="kv" style="margin:0"><dt>시리얼</dt><dd class="mono">${esc(n.serial||'—')}</dd><dt>도입일</dt><dd class="mono">${esc(n.purchase||'—')}</dd><dt>유지보수 업체</dt><dd>${esc(n.support_vendor||'—')}</dd><dt>계약 만료</dt><dd class="mono">${esc(n.support_end||'—')}${x!=null?` <span class="chip ${x<0?'bad':x<=90?'warn':'ok'}">${x<0?`${-x}일 지남`:`D-${x}`}</span>`:''}</dd></dl>`:'<p class="mute" style="margin:0;font-size:13px">입력된 자산 정보가 없습니다</p>'}</div>`}
function assetDlg(id){const n=node(id);if(!n)return;
 dialog(`<h3>자산 · 유지보수 · ${esc(n.name)}</h3><div class="form"><div class="two"><label>시리얼 번호<input class="f mono" name="sn" value="${esc(n.serial||'')}" maxlength="64"></label><label>도입일<input class="f" type="date" name="pd" value="${esc(n.purchase||'')}"></label></div>
 <div class="two"><label>유지보수 업체<input class="f" name="sv" value="${esc(n.support_vendor||'')}" maxlength="64"></label><label>계약 만료일<input class="f" type="date" name="se" value="${esc(n.support_end||'')}"></label></div></div>
 <div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">저장</button></div>`,
 async f=>{const t=T();const nn=t.nodes.find(x=>x.id===id);if(!nn)return true;const set=(k,v)=>{v=v.trim();if(v)nn[k]=v;else delete nn[k]};
  set('serial',f.sn.value);set('purchase',f.pd.value);set('support_vendor',f.sv.value);set('support_end',f.se.value);
  try{await store.save(t);addLog('자산 정보 수정',nn.name);toast('ok','저장됨',nn.name)}catch(e){toast('crit','저장 실패',e.message);return false}
  renderDrawer();if(curView()==='inventory')renderInventory(true);if(curView()==='dashboard')renderDashboard(true);return true})}
const supportSoon=(days=90)=>mNodes().filter(n=>{const x=dday(n.support_end);return x!=null&&x<=days}).sort((a,b)=>dday(a.support_end)-dday(b.support_end));

/* ================= Syslog ================= */
S.syslog=[];
const SLSEV=['emerg','alert','crit','err','warning','notice','info','debug'];
const slClass=v=>v<=2?'crit':v===3?'warn':v===4?'warn':'info';
function slPush(r){S.syslog.unshift(r);if(S.syslog.length>3000)S.syslog.length=3000;
 if(S.drawer?.tab==='log'&&S.drawer.id===r.node&&curView()!=='console')renderDrawer();if(curView()==='alarms'&&S.alf.tab==='log'&&document.activeElement?.id!=='slQ')renderAlarmsView()}
/* 데모: 벤더 · OS별 실제 형식에 맞춘 예시 로그 */
function demoLog(n,kind){const os=n.os||'',nm=n.name,ifn=os==='AOS-CX'?'1/1/'+(1+(Math.random()*24|0)):os==='NX-OS'?'Ethernet1/'+(1+(Math.random()*48|0)):'GigabitEthernet1/0/'+(1+(Math.random()*24|0));
 const ip=`10.${20+(Math.random()*20|0)}.${Math.random()*250|0}.${1+(Math.random()*250|0)}`;
 const P={
  'IOS-XE':[[5,`%SYS-5-CONFIG_I: Configured from console by admin on vty0 (10.99.12.50)`],[5,`%SEC_LOGIN-5-LOGIN_SUCCESS: Login Success [user: netops] [Source: 10.99.12.50] [localport: 22]`],[6,`%DOT1X-5-SUCCESS: Authentication successful for client (${ip}) on Interface ${ifn}`],[4,`%SEC_LOGIN-4-LOGIN_FAILED: Login failed [user: admin] [Source: ${ip}] [localport: 22] [Reason: Login Authentication Failed]`],[3,`%LINK-3-UPDOWN: Interface ${ifn}, changed state to down`],[5,`%LINEPROTO-5-UPDOWN: Line protocol on Interface ${ifn}, changed state to up`]],
  'NX-OS':[[5,`%VSHD-5-VSHD_SYSLOG_CONFIG_I: Configured from vty by admin on 10.99.12.50@pts/0`],[5,`%ETHPORT-5-IF_UP: Interface ${ifn} is up in mode access`],[3,`%ETHPORT-3-IF_DOWN_LINK_FAILURE: Interface ${ifn} is down (Link failure)`],[6,`%AUTHPRIV-6-SYSTEM_MSG: pam_unix(sshd:session): session opened for user netops`]],
  'AOS-CX':[[6,`LLDP|LOG_INFO|AMM|1/1|LLDP neighbor added on ${ifn}`],[5,`hpe-restd|LOG_INFO|AMM|1/1|User netops logged in from ${ip} through SSH session`],[4,`intfd|LOG_WARN|AMM|1/1|Link status for interface ${ifn} is down`],[6,`vsx|LOG_INFO|AMM|1/1|VSX ISL is up`]],
  'FTD':[[6,`%FTD-6-302013: Built inbound TCP connection 8812 for outside:${ip}/51544 to inside:10.30.10.12/443`],[4,`%FTD-4-106023: Deny tcp src outside:${ip}/40122 dst inside:10.30.10.15/22 by access-group "OUTSIDE_IN"`],[3,`%FTD-3-710003: TCP access denied by ACL from ${ip}/55321 to outside:203.0.113.10/23`],[5,`%FTD-5-111008: User 'admin' executed the 'show running-config' command.`]],
  'Alteon OS':[[4,`slb: real server 10.30.10.12 health check failed (HTTP 503)`],[6,`slb: real server 10.30.10.13 operational`],[5,`mgmt: admin login from 10.99.12.50 via SSH`]],
  'iDRAC':[[4,`TMP0118: The system inlet temperature is greater than the upper warning threshold.`],[6,`USR0030: Successfully logged in using root, from 10.99.12.50 and REDFISH.`],[3,`PSU0003: The power input for power supply 2 is lost.`]],
  'ISE':[[5,`CISE_Passed_Authentications 0000123 NOTICE Passed-Authentication: Authentication succeeded, UserName=user${Math.random()*90|0}`],[4,`CISE_Failed_Attempts 0000456 NOTICE Failed-Attempt: Authentication failed, UserName=guest`]]};
 const L=P[os]||P['IOS-XE'];let pick=L[Math.random()*L.length|0];if(kind==='down')pick=[3,os==='AOS-CX'?`intfd|LOG_ERR|AMM|1/1|Link status for interface ${ifn} is down`:os==='NX-OS'?`%ETHPORT-3-IF_DOWN_LINK_FAILURE: Interface ${ifn} is down (Link failure)`:`%LINK-3-UPDOWN: Interface ${ifn}, changed state to down`];
 return{t:new Date().toISOString(),tid:S.cur,node:n.id,name:nm,host:n.mgmt?.host||n.ip||'',sev:pick[0],fac:23,msg:pick[1]}}
setInterval(()=>{if(S.mode!=='demo')return;const m=mNodes();if(!m.length)return;const k=1+(Math.random()*3|0);for(let i=0;i<k;i++)slPush(demoLog(m[Math.random()*m.length|0]))},4000);
function slSeed(){if(S.mode!=='demo'||S.syslog.some(x=>x.tid===S.cur))return;const m=mNodes();const now=Date.now();for(let i=0;i<120;i++){const n=m[Math.random()*m.length|0];if(!n)break;const r=demoLog(n);r.t=new Date(now-i*37000).toISOString();S.syslog.push(r)}}
async function loadNodeLogs(n){if(S.mode!=='live')return;try{const r=await api(`syslog?tid=${encodeURIComponent(S.cur)}&node=${encodeURIComponent(n.id)}&limit=300`);S._nlog={id:n.id,logs:r.logs,port:r.port};if(S.drawer?.tab==='log'&&S.drawer.id===n.id){const box=$('#nlogBox');if(box)box.innerHTML=slTable(r.logs,false)}}catch(e){const box=$('#nlogBox');if(box)box.innerHTML=`<p class="err">${esc(e.message)}</p>`}}
function slTable(rows,withDev){return rows.length?`<div class="scroll" style="max-height:${withDev?'calc(100vh - 300px)':'calc(100vh - 290px)'}"><table class="sltab"><tbody>${rows.slice(0,400).map(r=>`<tr><td class="mono t">${mdhm(r.t)}:${pad(new Date(r.t).getSeconds())}</td><td><span class="sev ${slClass(r.sev)}">${SLSEV[r.sev]}</span></td>${withDev?`<td>${r.node&&node(r.node)?`<button class="lnk" type="button" data-n="${esc(r.node)}">${esc(r.name)}</button>`:`<span class="mono mute">${esc(r.host)}</span>`}</td>`:''}<td class="mono m">${esc(r.msg)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="mute" style="margin:8px 0">로그 없음</p>'}
function logTabHTML(n){if(S.mode==='live')return`<div id="nlogBox" class="mute">불러오는 중…</div>`;slSeed();if(!S.syslog.some(r=>r.node===n.id)){const now=Date.now();for(let i=0;i<8;i++){const r=demoLog(n);r.t=new Date(now-(i+1)*263000).toISOString();S.syslog.push(r)}S.syslog.sort((a,b)=>b.t.localeCompare(a.t))}return slTable(S.syslog.filter(r=>r.node===n.id&&r.tid===S.cur),false)}
function syslogView(){slSeed();const f=S.alf;const q=(f.sq||'').toLowerCase(),mx=f.slv??7;
 const src=S.mode==='live'?(S._slall||[]):S.syslog.filter(r=>r.tid===S.cur);
 const rows=src.filter(r=>r.sev<=mx&&(!q||(r.msg+' '+r.name+' '+r.host).toLowerCase().includes(q)));
 return `<div class="filters"><input class="f" id="slQ" placeholder="내용 · 장비 · IP 검색" value="${esc(f.sq||'')}"><select class="f" id="slV">${opts({7:'모든 심각도',6:'info 이상',5:'notice 이상',4:'warning 이상',3:'err 이상',2:'crit 이상'},String(mx))}</select>${S.mode==='live'?`<span class="chip mono">udp/${S._slport||'—'}</span>`:''}</div><div class="card" style="padding:0">${slTable(rows,true)}</div>`}
async function loadAllLogs(){if(S.mode!=='live')return;try{const r=await api(`syslog?tid=${encodeURIComponent(S.cur)}&limit=1000`);S._slall=r.logs;S._slport=r.port;if(curView()==='alarms'&&S.alf.tab==='log')renderAlarmsView()}catch(e){}}

/* ================= 연결 ================= */
dr.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!S.drawer)return;if(b.id==='assetEdit')assetDlg(S.drawer.id)});
$('#v-alarms').addEventListener('input',debounce(e=>{if(e.target.id==='slQ'){S.alf.sq=e.target.value;renderAlarmsView();const i=$('#slQ');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}}},200));
$('#v-alarms').addEventListener('change',e=>{if(e.target.id==='slV'){S.alf.slv=+e.target.value;renderAlarmsView()}});
