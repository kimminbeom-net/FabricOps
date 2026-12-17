/* FabricOps · 도구: 일괄 명령 · 자동 토폴로지 탐색 */
'use strict';

/* ================= 일괄 명령 ================= */
const BULK={res:null,cmds:lsGet('fabricops.bulkCmds','show version'),sel:[],busy:false};
const BULK_PRESET={'버전 · 가동 시간':'show version','인터페이스 상태':'show ip interface brief','CPU · 메모리':'show processes cpu sorted | include CPU\nshow memory statistics','라우팅 요약':'show ip route summary','이웃 (CDP)':'show cdp neighbors','로그 최근':'show logging | include %'};
async function renderBulk(){const el=$('#v-bulk');if(S.mode!=='live'){el.innerHTML=`<div class="vh"><h2>일괄 명령</h2></div>`+liveOnly('일괄 명령');return}
 const ns=MT().nodes.filter(isM);const R=BULK.res;
 el.innerHTML=`<div class="vh"><h2>일괄 명령<small>여러 장비에 같은 조회 명령을 한 번에 — 결과를 장비별로 비교 · 검색 · 내려받기</small></h2>${topoBar('bk')}</div>
 <div class="two bulkg"><div class="card"><h2 style="margin-top:0">대상 장비</h2><div class="acts" style="justify-content:flex-start;margin:0 0 6px"><button class="btn sm" type="button" data-bs="all">전체</button><button class="btn sm" type="button" data-bs="none">해제</button>${[...new Set(ns.map(n=>n.vendor).filter(Boolean))].map(v=>`<button class="btn sm" type="button" data-bv="${esc(v)}">${esc(v)}</button>`).join('')}</div><div id="bkPick">${nodePickHTML(S.cur,BULK.sel.filter(id=>ns.some(n=>n.id===id)))}</div></div>
 <div class="card"><h2 style="margin-top:0">명령</h2><div class="acts" style="justify-content:flex-start;margin:0 0 6px;flex-wrap:wrap">${Object.keys(BULK_PRESET).map(k=>`<button class="btn sm" type="button" data-bp="${esc(k)}">${esc(k)}</button>`).join('')}</div>
 <textarea class="f mono" id="bkCmd" rows="6" spellcheck="false">${esc(BULK.cmds)}</textarea>
 ${can('settings')?`<label class="ck" style="margin-top:8px"><input type="checkbox" id="bkCfg"> 설정 명령 허용 (관리자 · 설정 모드 진입 · 저장은 장비에 맞게 자동)</label>`:'<p class="mute" style="font-size:12.5px;margin:6px 0 0">조회 명령(show · display · get · ping 등)만 실행합니다. 설정 변경은 [변경 관리]로 승인받아 진행하세요.</p>'}
 <div class="acts"><select class="f" id="bkPar" style="width:auto" aria-label="동시 실행">${o2({5:'동시 5대',10:'동시 10대',20:'동시 20대',40:'동시 40대'},10)}</select><span class="sp"></span><button class="btn pri" type="button" id="bkRun" ${BULK.busy?'disabled':''}>${BULK.busy?'실행 중…':'실행'}</button></div></div></div>
 <div id="bkOut">${R?bulkOut(R):''}</div>`;
 wireTopo(el,()=>{BULK.res=null;renderBulk()});nodePickWire(el);
 el.onclick=async e=>{const b=e.target.closest('button');if(!b)return;const boxes=[...el.querySelectorAll('#bkPick input[type=checkbox]')];
  if(b.dataset.bs){boxes.forEach(i=>i.checked=b.dataset.bs==='all'&&!i.closest('label').hidden);el.querySelector('.npick').dispatchEvent(new Event('change'))}
  if(b.dataset.bv){const ids=new Set(ns.filter(n=>n.vendor===b.dataset.bv).map(n=>n.id));boxes.forEach(i=>{if(ids.has(i.value))i.checked=true});el.querySelector('.npick').dispatchEvent(new Event('change'))}
  if(b.dataset.bp)$('#bkCmd').value=BULK_PRESET[b.dataset.bp];
  if(b.dataset.bdl){const L=R.results;const txt=L.map(r=>`===== ${r.name} (${r.ok?'OK':'FAIL'}, ${r.sec}s)\n${r.out}`).join('\n\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:'text/plain'}));a.download=`bulk-${ymd(new Date())}-${hm(new Date()).replace(':','')}.txt`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)}
  if(b.id==='bkRun'){const nodes=nodePickVal(el),cmds=$('#bkCmd').value.trim();if(!nodes.length){toast('warn','일괄 명령','장비를 고르세요');return}if(!cmds){toast('warn','일괄 명령','명령을 입력하세요');return}
   const cfg=$('#bkCfg')?.checked;if(cfg&&!confirm(`설정 명령을 ${nodes.length}대에 바로 적용합니다. 승인 절차 없이 진행됩니다.`))return;
   BULK.sel=nodes;BULK.cmds=cmds;lsSet('fabricops.bulkCmds',cmds);BULK.busy=true;b.disabled=true;b.textContent=`실행 중… (${nodes.length}대)`;
   try{BULK.res=await api('bulk',{method:'POST',body:JSON.stringify({tid:S.cur,nodes,cmds,config:!!cfg,parallel:+$('#bkPar').value})});BULK.res.cmds=cmds;const f=BULK.res.results.filter(r=>!r.ok).length;toast(f?'warn':'ok','일괄 명령',`${BULK.res.results.length}대 완료${f?` · 실패 ${f}`:''}`)}catch(err){toast('crit','일괄 명령 실패',err.message)}finally{BULK.busy=false}
   if(location.hash==='#bulk')renderBulk()}};
 el.oninput=e=>{if(e.target.id!=='bkQ')return;const q=e.target.value.trim();let rx=null;try{rx=q?new RegExp(q,'i'):null}catch(x){}
  el.querySelectorAll('.bkr').forEach(d=>{const pre=d.querySelector('pre'),raw=d.dataset.raw||(d.dataset.raw=pre.textContent);
   if(!rx){pre.textContent=raw;d.hidden=false;return}const lines=raw.split('\n').filter(l=>rx.test(l));d.hidden=!lines.length&&$('#bkOnly').checked;pre.textContent=$('#bkOnly').checked?lines.join('\n'):raw;if(lines.length)d.open=true})};
 el.onchange=e=>{if(e.target.id==='bkOnly')$('#bkQ').dispatchEvent(new Event('input',{bubbles:true}))}}
function bulkOut(R){const L=R.results,ok=L.filter(r=>r.ok).length;
 return`<div class="card"><div class="vh" style="margin-bottom:8px"><h2 style="font-size:16px">결과 · 성공 ${ok} / ${L.length}</h2><input class="f" id="bkQ" style="max-width:260px" placeholder="결과에서 찾기 (정규식)" aria-label="결과 검색"><label class="ck"><input type="checkbox" id="bkOnly" checked> 맞는 줄만</label><button class="btn sm" type="button" data-bdl="1">텍스트로 내려받기</button></div>
 ${L.map(r=>`<details class="bkr" ${L.length<=3?'open':''}><summary><b>${esc(r.name)}</b> <span class="chip ${r.ok?'ok':'bad'}">${r.ok?'성공':'실패'}</span> <small class="mute">${r.sec}초 · ${r.out.split('\n').length}줄</small></summary><pre class="pre">${esc(r.out)}</pre></details>`).join('')}</div>`}

/* ================= 자동 토폴로지 탐색 ================= */
const DISC={r:null,busy:false};
async function renderDiscover(){const el=$('#v-discover');if(S.mode!=='live'){el.innerHTML=`<div class="vh"><h2>토폴로지 자동 탐색</h2></div>`+liveOnly('CDP · LLDP 자동 탐색');return}
 const t=MT(),R=DISC.r&&DISC.r.tid===S.cur?DISC.r:null;const nm=id=>id.startsWith('new:')?id.slice(4)+' (새 장비)':t.nodes.find(n=>n.id===id)?.name||id;
 el.innerHTML=`<div class="vh"><h2>토폴로지 자동 탐색<small>계정이 저장된 장비에 SSH 로 접속해 CDP · LLDP 이웃을 읽고, 지도에 없는 장비와 링크를 찾아 추가</small></h2>${topoBar('ds')}<button class="btn pri" type="button" id="dsRun" ${DISC.busy?'disabled':''}>${DISC.busy?'탐색 중…':'이웃 탐색 시작'}</button></div>
 ${R?`<div class="kpis kp4"><div class="kpi"><small>조회한 장비</small><strong>${R.scanned}</strong></div><div class="kpi"><small>새 장비</small><strong>${R.new_nodes.length}</strong></div><div class="kpi"><small>새 링크</small><strong>${R.new_links.length}</strong></div><div class="kpi"><small>실패</small><strong class="${R.errors.length?'bad':''}">${R.errors.length}</strong></div></div>
 ${R.errors.length?`<div class="card note-s">${R.errors.map(x=>`<div><b>${esc(x.name)}</b> <span class="mute">${esc(x.error)}</span></div>`).join('')}</div>`:''}
 <div class="two"><div class="card"><h2 style="margin-top:0">새 장비</h2>${R.new_nodes.length?`<table class="stack"><thead><tr><th><input type="checkbox" id="dnAll" checked aria-label="전체"></th><th>이름</th><th>IP</th><th>플랫폼</th><th>종류</th></tr></thead><tbody>${R.new_nodes.map((n,i)=>`<tr><td><input type="checkbox" data-dn="${i}" checked aria-label="추가"></td><td><b>${esc(n.name)}</b></td><td class="mono">${esc(n.ip||'')}</td><td style="font-size:12.5px">${esc(n.platform||'')}</td><td><select class="f sm" data-dt="${i}">${o2(TYPE_LABEL_D,n.type)}</select></td></tr>`).join('')}</tbody></table>`:'<p class="mute">지도에 없는 장비를 찾지 못했습니다</p>'}</div>
 <div class="card"><h2 style="margin-top:0">새 링크</h2>${R.new_links.length?`<table class="stack"><thead><tr><th><input type="checkbox" id="dlAll" checked aria-label="전체"></th><th>장비 A</th><th>포트</th><th>장비 B</th><th>포트</th><th>출처</th></tr></thead><tbody>${R.new_links.map((l,i)=>`<tr><td><input type="checkbox" data-dl="${i}" checked aria-label="추가"></td><td>${esc(nm(l.a))}</td><td class="mono">${esc(l.a_if)}</td><td>${esc(nm(l.b))}</td><td class="mono">${esc(l.b_if)}</td><td><span class="chip">${esc(l.via)}</span></td></tr>`).join('')}</tbody></table>`:'<p class="mute">새 링크가 없습니다 — 지도가 실제 연결과 일치합니다</p>'}</div></div>
 ${R.new_nodes.length||R.new_links.length?`<div class="acts"><button class="btn pri" type="button" id="dsApply">고른 항목을 지도에 추가</button></div>`:''}
 <details class="card"><summary>장비별 이웃 전체 보기</summary>${Object.entries(R.neighbors).map(([id,L])=>`<h3 style="font-size:14px;margin:12px 0 4px">${esc(nm(id))} <small class="mute">${L.length}개</small></h3><table class="stack"><tbody>${L.map(x=>`<tr><td class="mono">${esc(x.local)}</td><td>${esc(x.name)}</td><td class="mono">${esc(x.remote)}</td><td class="mono">${esc(x.ip||'')}</td><td style="font-size:12px">${esc(x.platform||'')}</td></tr>`).join('')}</tbody></table>`).join('')}</details>`
 :`<div class="card"><p class="mute" style="margin:0">장비에 CDP 또는 LLDP 가 켜져 있어야 합니다 (Cisco: <span class="mono">cdp run</span> / <span class="mono">lldp run</span>). 접속 계정이 저장된 장비 ${t.nodes.filter(n=>isM(n)).length}대 중에서 조회합니다.</p></div>`}`;
 wireTopo(el,renderDiscover);
 el.onchange=e=>{if(e.target.id==='dnAll')el.querySelectorAll('[data-dn]').forEach(i=>i.checked=e.target.checked);if(e.target.id==='dlAll')el.querySelectorAll('[data-dl]').forEach(i=>i.checked=e.target.checked)};
 el.onclick=async e=>{const b=e.target.closest('button');if(!b)return;
  if(b.id==='dsRun'){DISC.busy=true;b.disabled=true;b.textContent='탐색 중…';try{DISC.r=await api('discover/'+encodeURIComponent(S.cur),{method:'POST',body:'{}'});DISC.r.tid=S.cur}catch(err){toast('crit','탐색 실패',err.message)}finally{DISC.busy=false}if(location.hash==='#discover')renderDiscover()}
  if(b.id==='dsApply')discApply(el)}}
const TYPE_LABEL_D={router:'라우터',l3switch:'L3 스위치',l2switch:'L2 스위치',firewall:'방화벽',nexus:'데이터센터 스위치',l4:'L4 / 로드밸런서',server:'서버',ap:'무선 AP',phone:'IP 전화',cloud:'외부망'};
async function discApply(el){const R=DISC.r,t=MT();const pickN=new Set([...el.querySelectorAll('[data-dn]:checked')].map(i=>+i.dataset.dn)),pickL=[...el.querySelectorAll('[data-dl]:checked')].map(i=>+i.dataset.dl);
 const idmap={};const xs=t.nodes.map(n=>n.x),ys=t.nodes.map(n=>n.y);let bx=Math.max(0,...xs)+160,by=Math.min(...ys,100),k=0;
 R.new_nodes.forEach((n,i)=>{if(!pickN.has(i))return;const ty=el.querySelector(`[data-dt="${i}"]`)?.value||n.type;
  const nn={id:uid(ty),name:n.name,type:ty,x:bx+(k%4)*140,y:by+(k/4|0)*120,ip:n.ip||'',site:'',role:'',vendor:/cisco/i.test(n.platform)?'Cisco':/juniper/i.test(n.platform)?'Juniper':/arista/i.test(n.platform)?'Arista':/huawei/i.test(n.platform)?'Huawei':'',model:(n.platform||'').replace(/^cisco\s*/i,'').slice(0,40),os:n.os||'',mgmt:{host:n.ip||'',port:22}};k++;
  t.nodes.push(nn);idmap['new:'+n.name.toLowerCase()]=nn.id});
 let nl=0;for(const i of pickL){const l=R.new_links[i];const a=idmap[l.a]||l.a,b=idmap[l.b]||l.b;if(a.startsWith('new:')||b.startsWith('new:'))continue;t.links.push({a,b,kind:'utp',a_if:l.a_if,b_if:l.b_if});nl++}
 try{await store.save(t);toast('ok','토폴로지 반영',`장비 ${k}대 · 링크 ${nl}개를 추가했습니다`);DISC.r=null;go('map')}catch(err){toast('crit','저장 실패',err.message)}}

/* ================= 화면 등록 ================= */
Object.assign(VIEWS,{calendar:'캘린더',changes:'변경 관리',notes:'인수인계',compliance:'설정 점검',versions:'OS · 취약점',ipam:'IP 관리',traffic:'트래픽',incidents:'장애 보고서',bulk:'일괄 명령',discover:'자동 탐색'});
window.EXTV={calendar:()=>renderCalendar(true),changes:()=>renderChanges(),notes:()=>renderNotes(),compliance:()=>renderCompliance(),versions:()=>renderVersions(),ipam:()=>renderIpam(),traffic:()=>renderTraffic(),incidents:()=>renderIncidents(),bulk:()=>renderBulk(),discover:()=>renderDiscover()};
/* 실시간 반영: 다른 사람이 바꾼 일정 · 변경 · 인수인계 */
window.onXChange=col=>{const v=location.hash.slice(1);if(col==='cal'&&v==='calendar'){CAL.loaded=0;renderCalendar()}else if(col==='chg'&&v==='changes')renderChanges();else if(col==='chg'&&v==='calendar'){CAL.loaded=0;renderCalendar()}else if(col==='note'&&v==='notes')renderNotes()};
