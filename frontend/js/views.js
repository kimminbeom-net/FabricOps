/* FabricOps · 화면: 대시보드 · 장비(벤더별) · 알람 · 장비 상세 · 토폴로지 · 기록 · 설정 · 로그인 */
'use strict';
const mNodes=()=>T()?.nodes.filter(isM)||[];
const stOf=id=>S.maint[id]?'maint':S.status[id]?.state||'unknown';
// 상태별 대수. '정상'은 실제로 응답한 장비만 셈 (전체에서 장애를 뺀 수로 계산하면 한 번도 응답하지 않은 장비까지 정상이 됨)
function stTally(ns){const c={tot:ns.length,up:0,down:0,maint:0,unknown:0};for(const n of ns)c[stOf(n.id)]!=null?c[stOf(n.id)]++:c.unknown++;
 const u1=ns.find(n=>stOf(n.id)==='unknown'),uk=u1?unkL(u1.id):S.mode==='live'?'연결 안 됨':'확인 전';c.dot=c.down?'bad':c.up===c.tot?'':c.maint&&!c.unknown?'maint':'off';
 c.tip=[`정상 ${c.up}`,c.down?`장애 ${c.down}`:'',c.maint?`점검 중 ${c.maint}`:'',c.unknown?`${uk} ${c.unknown}`:''].filter(Boolean).join(' · ');c.uk=uk;return c}
const cpuOf=id=>S.metrics[id]?.cpu?.at(-1);
const groupOf=n=>T()?.groups.filter(g=>g.style!=='outer').find(g=>n.x>g.x&&n.x<g.x+g.w&&n.y>g.y&&n.y<g.y+g.h);
const siteOf=n=>n.site||groupOf(n)?.label||'미지정';

/* ================= 대시보드 ================= */
function attention(ms){const out=[],seen=new Set(),open=openAlarms();
 for(const n of ms){const st=stOf(n.id);if(st!=='down')continue;const a=S.alarms.find(x=>x.node===n.id&&x.sev==='crit'&&!x.cleared&&x.tid===S.cur);
  out.push({p:a?.cause?2:0,sev:'crit',n,why:a?.cause?`상위 장애 영향 · 원인 ${a.cause}`:(a?.msg||'장비 응답 없음'),t:a?.t,a});seen.add(n.id)}
 for(const a of open){if(seen.has(a.node)&&a.sev==='crit')continue;const n=node(a.node);if(!n)continue;seen.add(a.node);out.push({p:a.cause?2:a.sev==='crit'?1:3,sev:a.sev,n,why:a.cause?`상위 장애 영향 · 원인 ${a.cause}`:a.msg,t:a.t,a})}
 for(const n of ms){if(seen.has(n.id))continue;const m=S.metrics[n.id],c=m?.cpu?.at(-1),mm=m?.mem?.at(-1);
  if(c>85)out.push({p:4,sev:'warn',n,why:`CPU ${c.toFixed(0)}%`});else if(mm>90)out.push({p:4,sev:'warn',n,why:`메모리 ${mm.toFixed(0)}%`})}
 if(S.mode==='live')for(const n of ms)if(stOf(n.id)==='unknown')out.push({p:6,sev:'info',n,why:'연결 안 됨 · 관리 IP · Zabbix 호스트 확인'});
 for(const n of ms)if(S.maint[n.id]){const m=S.maint[n.id];out.push({p:5,sev:'maint',n,why:`점검 중${m.until?` · ${hhmmss(new Date(m.until).toISOString()).slice(0,5)}까지`:''}${m.note?' · '+m.note:''}`})}
 for(const n of ms){const p=S.plan[n.id];if(p)out.push({p:6,sev:'plan',n,why:`점검 예정 ${mdhm(new Date(p.from).toISOString())} · ${Math.round((p.until-p.from)/60000)}분${p.note?' · '+p.note:''}`})}
 for(const n of supportSoon(60)){const x=dday(n.support_end);out.push({p:7,sev:x<0?'contract':'contractw',n,why:x<0?`유지보수 계약 만료 (${n.support_end})`:`유지보수 계약 만료 D-${x}${n.support_vendor?' · '+n.support_vendor:''}`})}
 return out.sort((a,b)=>a.p-b.p||(b.t||'').localeCompare(a.t||''))}
function renderDashboard(soft){const el=$('#v-dashboard'),t=T();if(!t){el.innerHTML='<p class="empty-s">토폴로지가 없습니다.</p>';return}
 const ms=mNodes(),down=ms.filter(n=>stOf(n.id)==='down'),mt=ms.filter(n=>S.maint[n.id]),open=openAlarms(),unk=ms.filter(n=>stOf(n.id)==='unknown').length;
 const crit=open.filter(a=>a.sev==='crit'&&!a.cleared).length,warn=open.filter(a=>a.sev==='warn').length;
 const known=ms.filter(n=>['up','down'].includes(stOf(n.id))).length;const avail=known?((known-down.length)/known*100):100;
 const byV={};for(const n of ms){const v=n.vendor||'기타';(byV[v]=byV[v]||{tot:0,down:0,ns:[],models:new Set()}).tot++;byV[v].ns.push(n);if(stOf(n.id)==='down')byV[v].down++;byV[v].models.add(n.model)}
 const vmax=Math.max(1,...Object.values(byV).map(x=>x.tot));
 const sites={};for(const n of ms){const s=siteOf(n);(sites[s]=sites[s]||[]).push(n)}
 const top=ms.filter(n=>cpuOf(n.id)!=null&&stOf(n.id)!=='down').sort((a,b)=>cpuOf(b.id)-cpuOf(a.id)).slice(0,6);
 const U=curUtil(),ltop=Object.entries(U).filter(([i])=>t.links[i]).sort((a,b)=>b[1].u-a[1].u).slice(0,6);
 const ev=S.alarms.filter(a=>a.tid===S.cur).slice(0,S.wall?14:9),att=attention(ms),wall=S.wall;
 const src=S.mode==='live'?(S.source==='zabbix'?'Zabbix':'접속 점검'):'데모';
 const attRow=x=>`<div class="att ${x.sev}"><span class="sev ${({maint:'info',plan:'info',contract:'crit',contractw:''})[x.sev]??x.sev}">${({crit:'장애',warn:'경고',info:'확인',maint:'점검',plan:'예정',contract:'계약',contractw:'계약'})[x.sev]}</span><button class="lnk nm" type="button" data-n="${esc(x.n.id)}">${esc(x.n.name)}</button><span class="why">${esc(x.why)}</span><span class="mono mute ag">${x.t?ago(x.t):''}</span><span class="acts">${wall?'':`<button class="btn sm" type="button" data-map="${esc(x.n.id)}">지도</button>${can('console')&&x.n.mgmt?.host?`<button class="btn sm" type="button" data-con="${esc(x.n.id)}">콘솔</button>`:''}${x.a&&!x.a.ack&&can('ack')?`<button class="btn sm" type="button" data-ack="${x.a.id}">확인</button>`:''}`}</span></div>`;
 const nDown=down.length,nAtt=att.filter(x=>x.sev==='crit'||x.sev==='warn').length,lvl=nDown||crit?'bad':nAtt||unk?'warn':'ok';
 const head=nDown?`장애 ${nDown}대${IMP.size?` · 고립 ${IMP.size}대`:''}`:crit?`장애 알람 ${crit}건`:nAtt?`확인할 것 ${nAtt}건`:unk?(S.mode==='live'?`장애 없음 · 연결 안 됨 ${unk}대`:`상태 대기 ${unk}대`):'모두 정상';
 const now=new Date(),dstr=`${now.getMonth()+1}월 ${now.getDate()}일 ${'일월화수목금토'[now.getDay()]}요일`;
 const I={all:'<rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/><path d="M7 7h.01M7 17h.01"/>',up:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',down:'<path d="M12 8v5M12 16.5h.01"/><path d="M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/>',alarm:'<path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/><path d="M10 20a2 2 0 004 0"/>',maint:'<path d="M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',unknown:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 015 .5c0 1.5-2.5 2-2.5 3.5M12 17h.01"/>'};
 const ki=k=>`<span class="ki"><svg viewBox="0 0 24 24">${I[k]}</svg></span>`;
 const h=`<div class="dhead ${lvl}"><div class="st"><h2><span class="lamp"></span>${head}</h2><p>${esc(t.customer?t.customer+' · ':'')}${esc(t.name)} · ${dstr} · ${S.mode==='live'?(S.source==='zabbix'?'Zabbix 수집':'접속 점검'):'데모 데이터'}</p></div>
 ${wall?'<button class="btn" type="button" data-wall>월보드 끝내기 (Esc)</button>':'<button class="btn ai-on-only" type="button" data-aiq="지금 어떤 장애가 있고 뭐부터 해야 해?" title="사내 AI 가 대시보드를 읽고 문제와 먼저 할 일을 정리합니다">AI 요약</button><button class="btn" type="button" data-wall title="벽면 모니터용 전체 화면 (W)">월보드</button><button class="btn pri" type="button" data-go="map">관제 지도 열기</button>'}</div>
<div class="kpis">
 <button class="kpi" type="button" data-kpi="all">${ki('all')}<small>관리 장비</small><strong>${ms.length}</strong><em>벤더 ${Object.keys(byV).length} · 모델 ${new Set(ms.map(n=>n.model)).size}</em></button>
 <button class="kpi ok" type="button" data-kpi="up">${ki('up')}<small>정상</small><strong>${ms.filter(n=>stOf(n.id)==='up').length}</strong><em>가용률 ${known?avail.toFixed(1)+'%':'—'}</em></button>
 <button class="kpi ${down.length?'bad':''}" type="button" data-kpi="down">${ki('down')}<small>장애</small><strong>${down.length}</strong><em>${IMP.size?`고립 ${IMP.size}대`:down.length?esc(down[0].name)+(down.length>1?' 외':''):'—'}</em></button>
 <button class="kpi ${crit?'bad':''}" type="button" data-kpi="alarm">${ki('alarm')}<small>미확인 알람</small><strong>${open.length}</strong><em>장애 ${crit} · 경고 ${warn}</em></button>
 <button class="kpi maint" type="button" data-kpi="maint">${ki('maint')}<small>점검 중</small><strong>${mt.length}</strong><em>알림 보류</em></button>
 <button class="kpi" type="button" data-kpi="unknown">${ki('unknown')}<small>${S.mode==='live'?'연결 안 됨':'상태 대기'}</small><strong style="color:var(--mute)">${unk}</strong><em>&nbsp;</em></button>
</div>
<div class="dgrid">
 <div class="card span2"><h2>지금 확인할 것<small>${att.length?att.length+'건':''}</small></h2>${att.length?`<div class="attl">${att.slice(0,wall?12:8).map(attRow).join('')}</div>${att.length>(wall?12:8)?`<button class="lnk" type="button" data-go="alarms" style="margin-top:8px">${att.length-(wall?12:8)}건 더 보기</button>`:''}`:'<div class="allok"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>모두 정상</div>'}</div>
 <div class="card"><h2>최근 이벤트<small><button class="lnk" type="button" data-go="alarms">전체</button></small></h2><ul class="tl">${ev.map(a=>`<li><span class="t">${hhmmss(a.t).slice(0,5)}</span><span class="sev ${a.sev}">${SEVL[a.sev]}</span><span>${node(a.node)?`<button class="lnk" type="button" data-n="${esc(a.node)}">${esc(node(a.node).name)}</button> `:''}${esc(a.msg)}</span></li>`).join('')||'<li class="mute">이벤트 없음</li>'}</ul></div>
 <div class="card"><h2>CPU 상위</h2><ul class="tl top5">${top.map(n=>{const c=cpuOf(n.id);return `<li><button class="lnk" type="button" data-n="${esc(n.id)}" style="text-align:left">${esc(n.name)}</button><div class="bar"><i class="${c>80?'b':c>60?'w':''}" style="width:${c}%"></i></div><b class="mono" style="font-size:12.5px;text-align:right">${c.toFixed(0)}%</b></li>`}).join('')||'<li class="mute">지표 없음</li>'}</ul></div>
 <div class="card"><h2>링크 사용률 상위</h2><ul class="tl top5">${ltop.map(([i,x])=>{const l=t.links[i],u=Math.min(100,x.u*100);return `<li><button class="lnk" type="button" data-lk="${i}" style="text-align:left;font-size:12.5px">${esc(node(l.a)?.name)} ↔ ${esc(node(l.b)?.name)}</button><div class="bar"><i class="${u>80?'b':u>60?'w':''}" style="width:${u}%"></i></div><b class="mono" style="font-size:12.5px;text-align:right">${x.mbps>=1000?(x.mbps/1000).toFixed(1)+'G':Math.round(x.mbps)+'M'}</b></li>`}).join('')||'<li class="mute">'+(S.mode==='live'?'링크 포트(a_if) 지정 시 표시':'데이터 없음')+'</li>'}</ul></div>
 <div class="card"><h2>구역별 상태</h2>${Object.entries(sites).map(([s,x])=>{const c=stTally(x);return`<div class="srow" data-site="${esc(s)}" title="${esc(c.tip)}"><span class="dot ${c.dot}"></span><span class="nm">${esc(s)}</span><span class="mono mute" style="font-size:12.5px">${c.up}/${c.tot}</span></div>`}).join('')}</div>
 ${wall?'':`<div class="card span2"><h2>벤더별 장비</h2>
  ${Object.entries(byV).sort((a,b)=>b[1].tot-a[1].tot).map(([v,x])=>{const c=stTally(x.ns);return`<button class="vrow" type="button" data-v="${esc(v)}" title="${esc(c.tip)}">${vend(v)}<div><div class="stack-bar" style="width:${x.tot/vmax*100}%"><i style="width:${(c.up+c.maint)/x.tot*100}%;background:${vColor(v)}"></i><i style="width:${x.down/x.tot*100}%;background:var(--bad)"></i><i style="width:${c.unknown/x.tot*100}%;background:var(--ln2)"></i></div><div class="mute" style="font-size:12px;margin-top:3px">${esc([...x.models].slice(0,3).join(' · '))}${x.models.size>3?` 외 ${x.models.size-3}종`:''}</div></div><b>${x.tot}${x.down?` <span style="color:var(--bad)">−${x.down}</span>`:''}</b></button>`}).join('')}
 </div>`}
</div>`;
 el.innerHTML=h}
function setWall(on){S.wall=on;document.body.classList.toggle('wall',on);
 try{if(on&&!document.fullscreenElement)document.documentElement.requestFullscreen?.().catch(()=>{});if(!on&&document.fullscreenElement)document.exitFullscreen?.()}catch(e){}
 if(on&&curView()!=='dashboard')go('dashboard');else renderDashboard()}
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&S.wall)setWall(false)});
setInterval(()=>{if(S.wall&&curView()==='dashboard')renderDashboard(true)},5000);
$('#v-dashboard').addEventListener('click',e=>{const b=e.target.closest('button,.srow');if(!b)return;
 if(b.hasAttribute('data-wall')){setWall(!S.wall);return}
 if(b.dataset.ack){ackDlg(b.dataset.ack);return}
 if(b.dataset.con){openConsole(b.dataset.con);return}
 if(b.dataset.map){go('map');setTimeout(()=>{selectOnly(b.dataset.map);focusNode(b.dataset.map,true)},60);return}
 if(b.dataset.lk){go('map');setTimeout(()=>{const l=T().links[+b.dataset.lk];if(l){selectOnly(l.a);focusNode(l.a,true)}},60);return}
 if(b.dataset.go)go(b.dataset.go);
 if(b.dataset.v){Object.assign(S.inv,{vendor:b.dataset.v,model:'',st:''});go('inventory')}
 if(b.dataset.type){Object.assign(S.inv,{type:b.dataset.type,vendor:'',model:''});go('inventory')}
 if(b.dataset.site){Object.assign(S.inv,{site:b.dataset.site,vendor:'',model:''});go('inventory')}
 if(b.dataset.n)openDrawer(b.dataset.n);
 if(b.dataset.kpi){const k=b.dataset.kpi;if(k==='alarm')go('alarms');else{Object.assign(S.inv,{st:k==='all'?'':k,vendor:'',model:'',site:'',type:''});go('inventory')}}});

/* ================= 장비 (벤더별 · 모델별) ================= */
function invRows(){const f=S.inv,q=f.q.trim().toLowerCase();
 return mNodes().filter(n=>(!f.vendor||(n.vendor||'기타')===f.vendor)&&(!f.model||n.model===f.model)&&(!f.site||siteOf(n)===f.site)&&(!f.type||n.type===f.type)&&(!f.st||stOf(n.id)===f.st||(f.st==='up'&&stOf(n.id)==='up'))&&(!q||[n.name,n.ip,n.vendor,n.model,n.os,n.role,siteOf(n)].join(' ').toLowerCase().includes(q)))}
function renderInventory(soft){const el=$('#v-inventory'),ms=mNodes(),f=S.inv;
 if(f.tab==='catalog'){if(!soft)renderCatalog();return}
 if(soft&&document.activeElement?.id==='invQ'){fillInvTable();return}
 const tree={};for(const n of ms){const v=n.vendor||'기타';tree[v]=tree[v]||{};tree[v][n.model||'모델 미지정']=(tree[v][n.model||'모델 미지정']||0)+1}
 const sites=[...new Set(ms.map(siteOf))];
 const vc=Object.entries(tree).sort((a,b)=>Object.values(b[1]).reduce((x,y)=>x+y,0)-Object.values(a[1]).reduce((x,y)=>x+y,0));
 el.innerHTML=`<div class="vh"><h2>장비</h2>${invTabs()}<button class="btn" type="button" id="csvB">CSV 내보내기</button></div>
<div class="vcards">${vc.map(([v,mods])=>{const ns=ms.filter(n=>(n.vendor||'기타')===v),c=stTally(ns);return `<button class="vcard ${f.vendor===v&&!f.model?'on':''}" type="button" data-v="${esc(v)}" style="border-top:4px solid ${vColor(v)}">${vend(v)}<strong>${ns.length}<span class="mute" style="font-size:13px;font-family:inherit"> 대</span></strong><div class="row"><span class="chip ${c.up?'ok':''}">정상 ${c.up}</span>${c.down?`<span class="chip bad">장애 ${c.down}</span>`:''}${c.maint?`<span class="chip maint">점검 ${c.maint}</span>`:''}${c.unknown?`<span class="chip">${c.uk} ${c.unknown}</span>`:''}<span class="chip">모델 ${Object.keys(mods).length}</span></div></button>`}).join('')}</div>
<div class="inv"><div class="card vtree"><button type="button" class="${!f.vendor?'on':''}" data-v="">전체 벤더<b>${ms.length}</b></button>
${vc.map(([v,mods])=>`<button type="button" class="${f.vendor===v&&!f.model?'on':''}" data-v="${esc(v)}"><i style="width:10px;height:10px;border-radius:3px;background:${vColor(v)};display:inline-block"></i>${esc(v)}<b>${Object.values(mods).reduce((a,c)=>a+c,0)}</b></button>${(f.vendor===v||vc.length<=4)?Object.entries(mods).sort((a,b)=>b[1]-a[1]).map(([m,c])=>`<button type="button" class="md ${f.vendor===v&&f.model===m?'on':''}" data-v="${esc(v)}" data-m="${esc(m)}">${esc(m)}<b>${c}</b></button>`).join(''):''}`).join('')}</div>
<div><div class="filters"><input class="f" id="invQ" placeholder="이름, IP, 모델 검색" value="${esc(f.q)}">
<select class="f" id="invSt">${opts({'':'모든 상태',up:'정상',down:'장애',maint:'점검 중',unknown:S.mode==='live'?'연결 안 됨':'확인 전'},f.st)}</select>
<select class="f" id="invSite"><option value="">모든 구역</option>${sites.map(s=>`<option ${f.site===s?'selected':''}>${esc(s)}</option>`).join('')}</select>
<select class="f" id="invType"><option value="">모든 종류</option>${opts(Object.fromEntries(Object.entries(TYPES).filter(([k])=>MANAGED_T.has(k))),f.type)}</select>
<span class="seg" role="group" aria-label="묶어 보기">${[['vendor','벤더'],['model','모델'],['site','구역'],['type','종류'],['none','없음']].map(([k,l])=>`<button type="button" data-grp="${k}" class="${f.group===k?'on':''}">${l}</button>`).join('')}</span>
${(f.vendor||f.model||f.site||f.type||f.st||f.q)?'<button class="btn sm" type="button" id="invClr">필터 지우기</button>':''}</div>
<div class="card" style="padding:0"><div class="scroll" style="max-height:calc(100vh - 330px);min-height:300px"><table class="stack"><thead><tr>${[['name','장비'],['vendor','벤더'],['model','모델'],['site','구역'],['ip','관리 IP'],['st','상태'],['cpu','CPU'],['up','가동 시간'],['','']].map(([k,l])=>`<th class="${k?'sortable':''}" data-sort="${k}">${l}${f.sort===k?' ▾':''}</th>`).join('')}</tr></thead><tbody id="invBody"></tbody></table></div></div>
<p class="mute" style="font-size:12.5px;margin:8px 0 0" id="invCount"></p></div></div>`;
 fillInvTable()}
function fillInvTable(){const f=S.inv,rows=invRows();
 const key={name:n=>n.name,vendor:n=>n.vendor||'',model:n=>n.model||'',site:n=>siteOf(n),ip:n=>n.ip.split('.').map(x=>x.padStart(3,'0')).join('.'),st:n=>({down:0,maint:1,unknown:2,up:3})[stOf(n.id)],cpu:n=>-(cpuOf(n.id)??-1),up:n=>-(S.metrics[n.id]?.up||0)}[f.sort]||(n=>n.name);
 rows.sort((a,b)=>{const x=key(a),y=key(b);return x<y?-1:x>y?1:a.name.localeCompare(b.name)});
 const gk={vendor:n=>n.vendor||'기타',model:n=>`${n.vendor||'기타'} · ${n.model||'모델 미지정'}`,site:siteOf,type:n=>TYPES[n.type],none:()=>''}[f.group];
 const groups=new Map();for(const n of rows){const g=gk(n);if(!groups.has(g))groups.set(g,[]);groups.get(g).push(n)}
 let h='';for(const[g,ns]of groups){const col=f.collapsed[g];
  if(f.group!=='none'){const d=ns.filter(n=>stOf(n.id)==='down').length;h+=`<tr class="grp-h" data-grp-h="${esc(g)}"><td colspan="9">${col?'▸':'▾'} ${f.group==='vendor'?vend(g):esc(g)}<span>${ns.length}대${d?` · 장애 ${d}`:''}</span></td></tr>`}
  if(col)continue;
  for(const n of ns){const st=stOf(n.id),c=cpuOf(n.id);h+=`<tr class="click" data-n="${esc(n.id)}"><td><span style="display:flex;align-items:center;gap:8px">${icon(n.type,26)}<b class="mono" style="font-size:13px">${esc(n.name)}</b></span></td><td>${vend(n.vendor)}</td><td>${esc(devLabel(n))}${n.est?' <span class="chip est" title="사양표에 없어 구성도로 추정한 모델">추정</span>':''} ${ddChip(n)}</td><td>${esc(siteOf(n))}</td><td class="mono">${esc(n.ip)}</td><td>${stChip(n.id)}</td><td style="min-width:90px">${c!=null&&st!=='down'?`<div class="bar" title="${c.toFixed(0)}%"><i class="${c>80?'b':c>60?'w':''}" style="width:${c}%"></i></div><span class="mono mute" style="font-size:11.5px">${c.toFixed(0)}%</span>`:'—'}</td><td class="mono" style="font-size:12.5px;white-space:nowrap">${st==='down'?'—':fmtUp(S.metrics[n.id]?.up)}</td><td style="white-space:nowrap">${can('console')?`<button class="btn sm" type="button" data-con="${esc(n.id)}">콘솔</button>`:''} <button class="btn sm" type="button" data-loc="${esc(n.id)}">지도</button></td></tr>`}}
 $('#invBody').innerHTML=h||'<tr><td colspan="9" class="empty-s">조건에 맞는 장비가 없습니다.</td></tr>';
 $('#invCount').textContent=`${rows.length}대 표시 · 전체 관리 장비 ${mNodes().length}대`}
$('#v-inventory').addEventListener('click',e=>{const f=S.inv;
 const v=e.target.closest('[data-v]');if(v&&e.target.closest('.vtree,.vcards')){f.vendor=v.dataset.v;f.model=v.dataset.m||'';renderInventory();return}
 const g=e.target.closest('[data-grp]');if(g){f.group=g.dataset.grp;f.collapsed={};renderInventory();return}
 const gh=e.target.closest('[data-grp-h]');if(gh){f.collapsed[gh.dataset.grpH]=!f.collapsed[gh.dataset.grpH];fillInvTable();return}
 const s=e.target.closest('th[data-sort]');if(s&&s.dataset.sort){f.sort=s.dataset.sort;renderInventory();return}
 const c=e.target.closest('[data-con]');if(c){openConsole(c.dataset.con);return}
 const l=e.target.closest('[data-loc]');if(l){const id=l.dataset.loc;go('map');setTimeout(()=>{selectOnly(id);focusNode(id,true);renderSide()},80);return}
 if(e.target.id==='invClr'){Object.assign(f,{vendor:'',model:'',site:'',type:'',st:'',q:''});renderInventory();return}
 if(e.target.id==='csvB'){const rows=invRows(),csv=['이름,벤더,모델,종류,구역,관리IP,상태,시리얼,도입일,유지보수 업체,계약 만료'].concat(rows.map(n=>[n.name,n.vendor,n.model,TYPES[n.type],siteOf(n),n.ip,{up:'정상',down:'장애',maint:'점검',unknown:'확인 전'}[stOf(n.id)],n.serial,n.purchase,n.support_vendor,n.support_end].map(x=>`"${String(x||'').replace(/"/g,'""')}"`).join(','))).join('\r\n');const bl=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}),u=URL.createObjectURL(bl),al=document.createElement('a');al.href=u;al.download=`장비목록_${(MT()?.name||'').replace(/[\\/:*?"<>|]/g,'')}_${new Date().toISOString().slice(0,10)}.csv`;document.body.appendChild(al);al.click();al.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);toast('ok','CSV 저장',`${rows.length}대 · 엑셀에서 바로 열립니다`);return}
 const r=e.target.closest('tr[data-n]');if(r)openDrawer(r.dataset.n)});
$('#v-inventory').addEventListener('input',debounce(e=>{if(e.target.id==='invQ'){S.inv.q=e.target.value;fillInvTable()}},150));
$('#v-inventory').addEventListener('change',e=>{const m={invSt:'st',invSite:'site',invType:'type'}[e.target.id];if(m){S.inv[m]=e.target.value;renderInventory()}});

/* ================= 알람 ================= */
function renderAlarmsView(){const el=$('#v-alarms'),f=S.alf,q=f.q.trim().toLowerCase();
 const tabs=`<span class="seg"><button type="button" data-atab="list" class="${f.tab!=='rep'?'on':''}">알람 목록</button><button type="button" data-atab="rep" class="${f.tab==='rep'?'on':''}">가용성 리포트</button><button type="button" data-atab="log" class="${f.tab==='log'?'on':''}">Syslog</button></span>`;
 if(f.tab==='log'){el.innerHTML=`<div class="vh"><h2>Syslog</h2>${tabs}</div>`+syslogView();return}
 if(f.tab==='rep'){el.innerHTML=`<div class="vh"><h2>가용성 리포트</h2>${tabs}</div>`+reportHTML();return}
 const all=S.alarms.filter(a=>a.tid===S.cur);
 const rows=all.filter(a=>(!f.root||!a.cause)&&(!f.sev||a.sev===f.sev)&&(f.st==='all'||(f.st==='open'?(!a.ack&&!a.cleared&&a.sev!=='ok'):f.st==='ack'?a.ack:a.sev==='ok'||a.cleared))&&(!q||[node(a.node)?.name,a.msg,node(a.node)?.vendor].join(' ').toLowerCase().includes(q)));
 const cnt=k=>all.filter(a=>a.sev===k&&!a.ack&&!a.cleared).length;
 if(document.activeElement?.id==='alQ'&&el.querySelector('#alBody')){$('#alBody').innerHTML=alRows(rows);return}
 el.innerHTML=`<div class="vh"><h2>알람</h2>${tabs}${can('ack')?'<button class="btn" type="button" id="ackAllB">미확인 모두 확인</button>':''}<button class="btn" type="button" data-go="settings">알림 설정</button></div>
<div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))"><button class="kpi bad" type="button" data-sev="crit"><small>장애 (미확인)</small><strong>${cnt('crit')}</strong></button><button class="kpi" type="button" data-sev="warn"><small>경고 (미확인)</small><strong style="color:var(--warn)">${cnt('warn')}</strong></button><button class="kpi" type="button" data-sev="info"><small>정보</small><strong style="color:var(--b)">${cnt('info')}</strong></button><button class="kpi ok" type="button" data-sev="ok"><small>복구</small><strong>${all.filter(a=>a.sev==='ok').length}</strong></button></div>
<div class="filters"><input class="f" id="alQ" placeholder="장비 · 내용 검색" value="${esc(f.q)}"><span class="seg">${[['open','미확인'],['ack','확인됨'],['clear','해제·복구'],['all','전체']].map(([k,l])=>`<button type="button" data-st="${k}" class="${f.st===k?'on':''}">${l}</button>`).join('')}</span>
<button type="button" class="btn ${f.root?'on':''}" data-root title="상위 장비 장애 때문에 함께 끊긴 장비의 알람은 숨기고 원인 장비만 봅니다">원인만</button><select class="f" id="alSev">${opts({'':'모든 등급',crit:'장애',warn:'경고',info:'정보',ok:'복구'},f.sev)}</select></div>
<div class="card" style="padding:0"><div class="scroll" style="max-height:calc(100vh - 360px);min-height:260px"><table class="stack"><thead><tr><th>시각</th><th>등급</th><th>장비</th><th>내용</th><th>경과</th><th>처리</th></tr></thead><tbody id="alBody">${alRows(rows)}</tbody></table></div></div>`}
function alRows(rows){return rows.slice(0,300).map(a=>{const n=node(a.node),notes=a.notes||[];return `<tr${n?` data-n="${esc(a.node)}"`:''}><td class="mono" style="font-size:12.5px;white-space:nowrap">${mdhm(a.t)}:${pad(new Date(a.t).getSeconds())}</td><td><span class="sev ${a.sev}">${SEVL[a.sev]}</span>${a.maint?' <span class="chip maint">점검</span>':''}</td><td>${n?`<button class="lnk" type="button" data-n="${esc(a.node)}">${esc(n.name)}</button><div class="mute" style="font-size:12px">${esc(n.vendor||'')} ${esc(n.model||'')}</div>`:esc(a.name||a.node||'—')}</td><td>${esc(a.msg.replace(/ · 상위 장애 영향 \(원인: .*\)$/,''))}${a.cause?` <span class="chip warn" title="상위 장비 장애로 함께 끊김 · 외부 알림 생략">원인 ${esc(a.cause)}</span>`:''}${a.cleared?' <span class="chip ok">복구됨</span>':''}${a.zbx?' <span class="chip est" title="Zabbix 문제와 연결됨 · 확인 시 Zabbix에도 확인 처리">Z</span>':''}${notes.map(x=>`<div class="anote"><b>${esc(x.by)}</b> ${esc(x.text)}<span class="mono">${mdhm(x.t)}</span></div>`).join('')}</td><td class="mono" style="font-size:12.5px;white-space:nowrap">${a.cleared&&a.clearedAt?`${Math.max(1,(new Date(a.clearedAt)-new Date(a.t))/60000|0)}분 지속`:ago(a.t)}</td><td style="white-space:nowrap">${a.ack?`<span class="mute" style="font-size:12.5px">${esc(a.ackBy||'')} 확인</span>${can('ack')?` <button class="lnk" type="button" data-memo="${a.id}">메모</button>`:''}`:a.sev!=='ok'&&can('ack')?`<button class="btn sm" type="button" data-ack="${a.id}">확인</button>`:''}${a.sev!=='ok'&&S.mode==='live'&&can('ack')?`<div style="margin-top:4px"><button class="lnk" type="button" data-asg="${a.id}">${a.assignee?'담당 '+esc(a.assignee):'담당자 지정'}</button></div>`:a.assignee?`<div class="mute" style="font-size:12px">담당 ${esc(a.assignee)}</div>`:''}</td></tr>`}).join('')||'<tr><td colspan="6" class="empty-s">해당하는 알람이 없습니다.</td></tr>'}
function ackDlg(id,memoOnly){const a=S.alarms.find(x=>x.id===id);if(!a)return;const n=node(a.node);
 dialog(`<h3>${memoOnly?'메모 남기기':'알람 확인'}</h3><p style="margin:0 0 10px;font-size:14px"><b>${esc(n?.name||a.name||'')}</b> · ${esc(a.msg)}</p><div class="form"><label>메모 (선택)<input class="f" name="m" maxlength="500" placeholder="조치 내용 · 담당자 · 원인"></label></div>${a.zbx&&S.mode==='live'?'<p class="mute" style="font-size:12.5px;margin:8px 0 0">Zabbix 문제에도 확인 처리됩니다.</p>':''}<div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">${memoOnly?'저장':'확인'}</button></div>`,
 async f=>{const v=f.m.value.trim();if(memoOnly&&!v)return false;await ackAlarm(id,v);return true})}
$('#v-alarms').addEventListener('click',e=>{const tr=e.target.closest('tr[data-n]');if(tr&&!e.target.closest('button')){openDrawer(tr.dataset.n);return}const b=e.target.closest('button');if(!b)return;
 if(b.dataset.asg){asgDlg(b.dataset.asg);return}
 if(b.dataset.atab){S.alf.tab=b.dataset.atab;renderAlarmsView();if(b.dataset.atab==='log')loadAllLogs();return}
 if(b.id==='repCopy'){const rows=[...$$('#v-alarms tbody tr')].map(r=>[...r.cells].map(c=>'"'+c.textContent.trim().replace(/"/g,'""')+'"').join(','));copyText(['장비,벤더·모델,장애 횟수,장애 시간,가용률',...rows].join('\n'));return}
 if(b.hasAttribute('data-root')){S.alf.root=!S.alf.root;renderAlarmsView();return}
 if(b.id==='ackAllB')ackAll();if(b.dataset.go)go(b.dataset.go);if(b.dataset.ack){ackDlg(b.dataset.ack);return}if(b.dataset.memo){ackDlg(b.dataset.memo,true);return}if(b.dataset.n)openDrawer(b.dataset.n);
 if(b.dataset.st){S.alf.st=b.dataset.st;renderAlarmsView()}if(b.dataset.sev){S.alf.sev=S.alf.sev===b.dataset.sev?'':b.dataset.sev;S.alf.st='all';renderAlarmsView()}});
$('#v-alarms').addEventListener('input',debounce(e=>{if(e.target.id==='alQ'){S.alf.q=e.target.value;renderAlarmsView()}},150));
$('#v-alarms').addEventListener('change',e=>{if(e.target.id==='alSev'){S.alf.sev=e.target.value;renderAlarmsView()}});

/* ================= 장비 상세 서랍 ================= */
const dr=$('#drawer');
function openDrawer(id){if(!node(id))return;S.drawer={id,tab:'info',ping:'',bk:null};dr.classList.add('open');document.body.classList.add('dopen');renderDrawer();setTimeout(()=>dr.querySelector('.ib')?.focus(),50)}
function closeDrawer(){S.drawer=null;dr.classList.remove('open');document.body.classList.remove('dopen')}
function renderDrawer(){dr.classList.toggle('wide',S.drawer?.tab==='if'||S.drawer?.tab==='log');const d=S.drawer;if(!d)return;const n=node(d.id);if(!n){closeDrawer();return}
 const man=isM(n),m=S.metrics[n.id],s=S.status[n.id]||{},mt=S.maint[n.id],al=S.alarms.filter(a=>a.node===n.id&&a.tid===S.cur).slice(0,8);
 const tabs=[['info','정보'],['trend','추이'],['if','인터페이스'],['bk','설정 백업'],['al','알람'],['log','로그'],['note',n.note?'메모 ●':'메모']];
 let body='';
 if(d.tab==='info')body=`<dl class="kv"><dt>벤더</dt><dd>${vend(n.vendor)}</dd><dt>장비</dt><dd>${esc(devLabel(n))}${n.est?' <span class="chip est" title="사양표에 없어 구성도로 추정한 모델">추정</span>':''}</dd><dt>OS</dt><dd>${esc(n.os||'—')}</dd><dt>구역</dt><dd>${esc(siteOf(n))}</dd><dt>관리 IP</dt><dd class="mono">${esc(n.ip||'—')}</dd><dt>접속</dt><dd class="mono">${n.mgmt?.host?esc(n.mgmt.host)+':'+esc(n.mgmt.port||22):'—'}</dd>${n.zabbix?`<dt>Zabbix</dt><dd class="mono">${esc(n.zabbix)}</dd>`:''}<dt>가동 시간</dt><dd>${s.state==='down'?'—':fmtUp(m?.up)}</dd><dt>응답 시간</dt><dd class="mono">${m?.lat!=null?m.lat+' ms':'—'}</dd>${mt?`<dt>점검</dt><dd>${mt.until?hhmmss(mt.until)+'까지 ':''}${esc(mt.note||'')} (${esc(mt.by||'')})</dd>`:''}${(s.problems||[]).length?`<dt>현재 문제</dt><dd>${s.problems.map(p=>esc(p.desc)).join('<br>')}</dd>`:''}</dl>
${man&&m?`<div class="card" style="padding:12px;display:grid;gap:6px"><div class="metric"><span class="mute">CPU</span>${spark(m.cpu,'#3ccf7e')}<b>${m.cpu.at(-1)?.toFixed(0)??'—'}%</b></div><div class="metric"><span class="mute">메모리</span>${spark(m.mem,'#5aa9ff')}<b>${m.mem.at(-1)?.toFixed(0)??'—'}%</b></div><div class="metric"><span class="mute">온도</span>${spark(m.tmp,'#ffb020',90)}<b>${m.tmp.at(-1)?.toFixed(0)??'—'}°C</b></div></div>`:''}
${man?`<div><div class="acts"><button class="btn sm" type="button" id="dPing" ${can('ping')?'':'disabled'}>Ping</button><button class="btn sm" type="button" id="dCopy">IP 복사</button></div>${d.ping?`<pre class="out" style="margin-top:8px">${esc(d.ping)}</pre>`:''}</div>`:''}`;
 if(d.tab==='info')body+=assetHTML(n);
 if(d.tab==='log')body=logTabHTML(n);
 if(d.tab==='if'&&isM(n))body=ifTabHTML(n);
 else if(d.tab==='if'&&S.mode==='live')body='<p class="mute">관리 대상 장비가 아닙니다</p>';
 else if(d.tab==='if'){const ifs=ifsOf(n);body=`<p class="mute" style="margin:0;font-size:13px"><span class="lg ok"></span>정상 <span class="lg dn"></span>다운 <span class="lg ad"></span>미사용</p><div class="ifs">${ifs.map(i=>`<span class="${i.st==='up'?'':i.st}" title="${esc(i.n)}">${esc(i.n.replace(/^(Gi|Te|Eth|port )/,''))}</span>`).join('')}</div><p class="mute" style="font-size:12.5px;margin:0">정상 ${ifs.filter(i=>i.st==='up').length} · 다운 ${ifs.filter(i=>i.st==='dn').length} · 미사용 ${ifs.filter(i=>i.st==='ad').length}</p>`}
 if(d.tab==='bk')body=`<div class="acts"><button class="btn pri sm" type="button" id="bkRun" ${can('backup')&&man?'':'disabled'}>지금 백업</button></div><div id="bkList" class="mute">불러오는 중…</div><div id="bkView"></div>`;
 if(d.tab==='trend')body=`<div class="acts"><span class="seg">${[[60,'1시간'],[360,'6시간'],[1440,'24시간']].map(([m,l])=>`<button type="button" data-rng="${m}" class="${(d.rng||360)===m?'on':''}">${l}</button>`).join('')}</span></div><div id="trendBox" class="mute">불러오는 중…</div>`;
 if(d.tab==='note')body=`<p class="mute" style="margin:0;font-size:13px">${n.noteBy?`마지막 수정 ${esc(n.noteBy)} · ${mdhm(n.noteAt)}`:''}</p><textarea class="f" id="noteTa" style="min-height:220px;font:14px/1.5 inherit" placeholder="예: 12/10 IOS 17.12 업그레이드 완료 · 담당 홍길동">${esc(n.note||'')}</textarea><div class="acts"><button class="btn pri sm" type="button" id="noteSave" ${can('ack')?'':'disabled'}>메모 저장</button></div>`;
 if(d.tab==='al')body=`<ul class="alarms">${al.map(alarmLi).join('')||'<li><span class="m mute">이 장비의 알람이 없습니다.</span></li>'}</ul>`;
 dr.innerHTML=`<div class="dh">${icon(n.type,46,'ic')}<div style="flex:1;min-width:0"><b>${esc(n.name)}</b><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:3px">${man?stChip(n.id):''}<span class="mute" style="font-size:13px">${esc([n.vendor,n.model].filter(Boolean).join(' · '))}</span></div></div><button class="ib" type="button" id="dClose" aria-label="닫기">✕</button></div>
<div style="padding:10px 14px 0;display:flex;gap:6px;flex-wrap:wrap">${man&&can('console')?'<button class="btn pri sm" type="button" id="dCon">콘솔 열기</button>':''}<button class="btn sm" type="button" id="dLoc">지도에서 보기</button>${man&&can('maint')?`<button class="btn sm" type="button" id="dMaint">${mt?'점검 끝내기':S.plan[n.id]?'예약 취소':'점검'}</button>`:''}${man?'<button class="btn sm" type="button" id="dImp">죽으면? (영향 분석)</button>':''}${man?`<button class="btn sm ai-on-only" type="button" data-aiq="${esc(n.name)} 지금 상태가 어때? 문제가 있으면 원인이 뭐야?">AI 에게 묻기</button>`:''}${S.mode==='demo'&&man?'<button class="btn sm danger" type="button" id="dSim">장애 시뮬레이션</button>':''}${n.eve&&can('console')?`<button class="btn sm" type="button" id="eveStart">PNET 노드 시작</button><button class="btn sm" type="button" id="eveStop">PNET 노드 중지</button>`:''}</div>
<div style="padding:10px 14px 0"><span class="seg">${tabs.map(([k,l])=>`<button type="button" data-tab="${k}" class="${d.tab===k?'on':''}">${l}</button>`).join('')}</span></div>
<div class="db">${body}</div>`;
 if(d.tab==='bk')loadBk();if(d.tab==='trend')loadTrend();if(d.tab==='log')loadNodeLogs(n);if(d.tab==='if'&&isM(n)){const v=IFV[n.id];if(!v?.data||Date.now()-new Date(v.data.at)>25000)ifLoad(n);else if(v.sel)ifGraph(n)}}
async function loadBk(){const d=S.drawer;try{const ls=await listBackups(d.id);if(!S.drawer||S.drawer.tab!=='bk')return;
 $('#bkList').innerHTML=ls.length?`<table><thead><tr><th>시각</th><th>크기</th><th></th></tr></thead><tbody>${ls.slice().reverse().map((b,i,arr)=>`<tr><td class="mono" style="font-size:12.5px">${mdhm(b.t)}</td><td class="mono" style="font-size:12.5px">${b.size}B</td><td style="white-space:nowrap"><button class="btn sm" type="button" data-bkv="${esc(b.name)}">보기</button>${arr[i+1]?` <button class="btn sm" type="button" data-bkd="${esc(b.name)}" data-bkp="${esc(arr[i+1].name)}">이전과 비교</button>`:''}</td></tr>`).join('')}</tbody></table>`:'<p class="mute">백업이 없습니다.</p>'}catch(e){$('#bkList').textContent='불러오기 실패: '+e.message}}
dr.addEventListener('click',async e=>{const d=S.drawer;if(!d)return;const b=e.target.closest('button');if(!b)return;
 if(b.dataset.tab){d.tab=b.dataset.tab;renderDrawer();return}
 if(b.dataset.rng){d.rng=+b.dataset.rng;renderDrawer();return}
 if(b.id==='noteSave'){const n=node(d.id),v=$('#noteTa').value;try{if(S.mode==='live'){const r=await api(`topologies/${encodeURIComponent(S.cur)}/nodes/${encodeURIComponent(d.id)}/note`,{method:'PUT',body:JSON.stringify({note:v})});n.noteBy=r.noteBy;n.noteAt=r.noteAt}else{n.noteBy=S.user;n.noteAt=new Date().toISOString();await store.save(T())}n.note=v;addLog('장비 메모',n.name);toast('ok','메모 저장',n.name);renderDrawer()}catch(err){toast('crit','메모 저장 실패',err.message)}return}
 ({dClose:closeDrawer,dCon:()=>openConsole(d.id),dLoc:()=>{const id=d.id;closeDrawer();go('map');setTimeout(()=>{selectOnly(id);focusNode(id,true);renderSide()},80)},dMaint:()=>S.maint[d.id]||S.plan[d.id]?setMaint(d.id,false):maintDlg(d.id),dSim:()=>simulateFailure(d.id),eveStart:()=>eveAct(d.id,'start',b),eveStop:()=>eveAct(d.id,'stop',b),dImp:()=>{const t=MT(),imp=impacted(t,new Set([d.id]),new Set());toast(imp.size?'warn':'ok','영향 분석 (읽기 전용)',imp.size?`${node(d.id).name} 장애 시 관리 장비 ${imp.size}대가 고립됩니다: ${[...imp].slice(0,5).map(x=>node(x)?.name).join(', ')}${imp.size>5?' …':''}`:`${node(d.id).name} 하나가 죽어도 고립되는 장비가 없습니다 (이중화 OK)`,[['랩에서 실습',()=>newLabDlg('copy',S.cur)]],9000)},dCopy:()=>copyText(node(d.id).ip),
  dPing:async()=>{b.disabled=true;b.textContent='Ping 중…';d.ping=await doPing(d.id);renderDrawer()},
  bkRun:async()=>{b.disabled=true;b.textContent='백업 중…';try{const r=await runBackup(d.id);toast(r?.changed?'warn':'ok',r?.changed?'백업 완료 · 설정 변경 있음':'백업 완료',`${node(d.id).name}${r?.changed?` · +${r.add} / −${r.rem}줄`:' · 직전과 같음'}`)}catch(err){toast('crit','백업 실패',err.message)}renderDrawer()}})[b.id]?.();
 if(b.dataset.bkv){const body=await getBackup(d.id,b.dataset.bkv);$('#bkView').innerHTML=`<pre class="out">${esc(body)}</pre>`}
 if(b.dataset.bkd){const[a,c]=await Promise.all([getBackup(d.id,b.dataset.bkp),getBackup(d.id,b.dataset.bkd)]);const df=lineDiff(a,c),ch=df.filter(x=>x[0]!=='  ').length;
  $('#bkView').innerHTML=`<p class="mute" style="margin:0 0 6px;font-size:13px">바뀐 줄 ${ch}개</p><pre class="out diff">${df.map(([k,l])=>`<span class="${k==='+ '?'a':k==='- '?'d':''}">${esc(k+l)}</span>`).join('\n')}</pre>`}});

/* ================= 토폴로지 ================= */
function preview(t){const[x1,y1,x2,y2]=bounds(t);const w=x2-x1,h=y2-y1;
 const col={router:'#2f86d6',l3switch:'#4597e0',l2switch:'#4597e0',firewall:'#e0473c',nexus:'#7ea9c9',l4:'#9aa8b3',server:'#a9b3ba'};
 return `<svg viewBox="${x1-10} ${y1-10} ${w+20} ${h+20}" preserveAspectRatio="xMidYMid meet">${t.groups.map(g=>`<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="10" fill="none" stroke="#8a948f" stroke-opacity=".5" stroke-width="${Math.max(2,w/300)}"/>`).join('')}${t.links.map(l=>{const a=t.nodes.find(n=>n.id===l.a),b=t.nodes.find(n=>n.id===l.b);return a&&b?`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${l.kind==='fiber'?'#c0504a':l.kind==='leased'?'#3fae2a':'#7e8a90'}" stroke-opacity=".7" stroke-width="${Math.max(1.5,w/500)}"/>`:''}).join('')}${t.nodes.map(n=>`<circle cx="${n.x}" cy="${n.y}" r="${Math.max(6,w/120)}" fill="${col[n.type]||'#8d9592'}"/>`).join('')}</svg>`}
function renderTopos(){const el=$('#v-topologies');
 el.innerHTML=`<div class="vh"><h2>토폴로지</h2>${can('edit')?'<button class="btn" type="button" id="eveImpB">PNETLab · EVE-NG 가져오기</button><button class="btn" type="button" id="csvImpB">장비 CSV 일괄 등록</button><button class="btn" type="button" id="impB">JSON 가져오기</button><button class="btn pri" type="button" id="newTB">새 토폴로지</button>':''}</div>
<div class="tgrid">${S.topos.map(t=>{const ms=t.nodes.filter(isM),vs={};for(const n of ms)vs[n.vendor||'기타']=(vs[n.vendor||'기타']||0)+1;
 return `<article class="tcard ${t.id===S.cur?'cur':''}">${preview(t)}<div class="body"><h3>${esc(t.name)}</h3><div class="meta">${esc(t.customer||'고객사 미지정')} · 관리 장비 ${ms.length}대 · 링크 ${t.links.length}개</div><div style="display:flex;gap:6px;flex-wrap:wrap">${Object.entries(vs).map(([v,c])=>`<span class="chip"><i style="width:8px;height:8px;border-radius:2px;background:${vColor(v)};display:inline-block"></i>${esc(v)} ${c}</span>`).join('')}</div>
<div class="acts" style="margin-top:auto"><button class="btn pri sm" data-open="${esc(t.id)}" type="button">관제</button>${can('edit')?`<button class="btn sm" data-dup="${esc(t.id)}" type="button">복제</button>`:''}<button class="btn sm" data-exp="${esc(t.id)}" type="button">JSON 복사</button>${can('edit')?`<button class="btn sm danger" data-del="${esc(t.id)}" type="button">삭제</button>`:''}</div></div></article>`}).join('')}</div>
${S.mode==='demo'?'<p style="margin-top:16px"><button class="btn sm" type="button" id="resetB">예시 데이터로 되돌리기</button></p>':''}`}
$('#v-topologies').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.open){switchTopo(b.dataset.open);go('map')}
 if(b.dataset.dup){const t=clone(S.topos.find(x=>x.id===b.dataset.dup));t.id=uid('topo');t.name+=' 사본';await store.save(t);if(S.mode==='live')S.topos.push(t);addLog('토폴로지 복제',t.name);fillTopoSel();renderTopos()}
 if(b.dataset.exp)copyText(JSON.stringify(S.topos.find(x=>x.id===b.dataset.exp),null,1));
 if(b.dataset.del){const t=S.topos.find(x=>x.id===b.dataset.del);
  dialog(`<h3>‘${esc(t.name)}’ 삭제</h3><p class="mute" style="margin:0">토폴로지 그림과 장비 목록이 지워집니다. 장비 설정에는 영향이 없습니다.</p>${S.mode==='live'?`<div class="form"><label class="ck"><input type="checkbox" name="purge"> 계약이 끝난 고객사: 저장한 자료까지 완전히 지우기</label><div id="delP" hidden><p class="warnl">접속 계정, 설정 백업, 점검 · 방문 기록, 콘솔 기록, 일정 · 메모 · 변경 작업이 함께 지워지고 되살릴 수 없습니다. 작업 기록과 이미 받아 둔 전체 백업 파일은 남으니 백업 파일은 따로 지우세요.</p><label>확인을 위해 이름을 그대로 입력하세요<input class="f" name="nm" autocomplete="off" placeholder="${esc(t.name)}"></label></div></div>`:''}<div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn danger">삭제</button></div>`,
   async f=>{const pg=!!f.purge?.checked;if(pg&&f.nm.value.trim()!==t.name.trim()){toast('warn','삭제','이름이 다릅니다. 그대로 입력하세요');return false}
    try{await store.del(t.id,pg)}catch(e){toast('crit','삭제하지 못했습니다',e.message);return false}
    if(S.mode==='live')S.topos=S.topos.filter(x=>x.id!==t.id);addLog('토폴로지 삭제',t.name);if(S.cur===t.id)switchTopo(S.topos[0]?.id);fillTopoSel();renderTopos();toast('ok',pg?'자료를 완전히 지웠습니다':'토폴로지를 지웠습니다',t.name)});
  const c=$('#dlg [name=purge]');if(c)c.onchange=()=>{$('#delP').hidden=!c.checked};return}
 if(b.id==='csvImpB'){if(!T()){toast('info','장비 CSV','먼저 새 토폴로지를 만든 뒤 등록하세요');return}csvImportDlg();return}
 if(b.id==='eveImpB'){eveImportDlg();return}
 if(b.id==='resetB')confirmDlg('예시 데이터로 되돌리기','이 브라우저에 저장한 토폴로지 편집 내용이 지워지고 새길유통 예시로 돌아갑니다.','되돌리기',()=>store.reset());
 if(b.id==='newTB')dialog(`<h3>새 토폴로지</h3><div class="form"><label>이름<input class="f" name="n" required placeholder="예: ○○은행 본점"></label><label>고객사<input class="f" name="c"></label></div><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">만들고 편집</button></div>`,
  async f=>{const t={id:uid('topo'),name:f.n.value.trim(),customer:f.c.value.trim(),groups:[],nodes:[],links:[]};await store.save(t);if(S.mode==='live')S.topos.push(t);addLog('토폴로지 생성',t.name);switchTopo(t.id);go('map');setTimeout(enterEdit,80);return true});
 if(b.id==='impB')dialog(`<h3>JSON 가져오기</h3><p class="mute" style="margin:0;font-size:13px">토폴로지 JSON(groups, nodes, links)을 붙여 넣으세요. 장비마다 vendor, model, os, site 를 넣으면 벤더별로 나뉩니다.</p><textarea class="f" name="j" required spellcheck="false"></textarea><p class="err" id="dErr"></p><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">가져오기</button></div>`,
  async f=>{let t;try{t=JSON.parse(f.j.value)}catch(err){$('#dErr').textContent='JSON 형식이 아닙니다';return false}if(Array.isArray(t))t=t[0];normLinks(t);
   if(!t||!Array.isArray(t.nodes)){$('#dErr').textContent='nodes 배열이 없습니다';return false}
   t.groups=t.groups||[];t.links=t.links||[];t.name=t.name||'가져온 토폴로지';if(!t.id||S.topos.some(x=>x.id===t.id))t.id=uid('topo');
   await store.save(t);if(S.mode==='live')S.topos.push(t);addLog('토폴로지 가져오기',t.name);fillTopoSel();renderTopos();return true})});

/* ================= 기록 ================= */
async function loadAudit(){let rows=S.log;if(S.mode==='live'){try{rows=await api('audit')}catch(e){rows=[]}}S.auditRows=rows;renderAudit()}
function renderAudit(){const el=$('#v-audit');const q=(el.querySelector('#auQ')?.value||'').trim().toLowerCase();
 const rows=(S.auditRows||[]).filter(r=>!q||[r.user,r.action,r.target].join(' ').toLowerCase().includes(q));
 const body=rows.slice(0,500).map(r=>`<tr><td class="mono" style="font-size:12.5px;white-space:nowrap">${mdhm(r.t)}:${pad(new Date(r.t).getSeconds())}</td><td>${esc(r.user)}</td><td>${esc(r.action)}</td><td class="mono" style="font-size:13px">${esc(r.target)}</td><td><span class="chip ${r.ok?'ok':'bad'}">${r.ok?'성공':'실패·장애'}</span></td></tr>`).join('')||'<tr><td colspan="5" class="empty-s">기록 없음</td></tr>';
 if(el.querySelector('#auBody')){el.querySelector('#auBody').innerHTML=body;return}
 el.innerHTML=`<div class="vh"><h2>작업 기록</h2><input id="auQ" class="f" style="max-width:300px" placeholder="사용자, 작업, 장비 검색" aria-label="기록 검색"></div>
<div class="card" style="padding:0"><div class="scroll" style="max-height:calc(100vh - 220px)"><table class="stack"><thead><tr><th>시각</th><th>사용자</th><th>작업</th><th>대상</th><th>결과</th></tr></thead><tbody id="auBody">${body}</tbody></table></div></div>`}
$('#v-audit').addEventListener('input',debounce(e=>{if(e.target.id==='auQ')renderAudit()},150));

/* ================= 설정 ================= */
const swh=(id,on,dis)=>`<label class="sw"><input type="checkbox" id="${id}" ${on?'checked':''} ${dis?'disabled':''}><i></i></label>`;
async function renderSettings(){const el=$('#v-settings');let srv=null,users=null;
 if(S.mode==='live'&&can('settings')){try{srv=await api('settings')}catch(e){}try{users=await api('users')}catch(e){}}
 const np='Notification'in window?Notification.permission:'unsupported';
 el.innerHTML=`<div class="vh"><h2>설정<small>${S.mode==='live'?`${esc(S.user)} · ${({admin:'관리자',operator:'운영자',viewer:'조회 전용'})[S.role]}`:'데모'}</small></h2></div>
<div class="sgrid">
 <div class="card"><h2>Zabbix 연동${S.mode==='live'?'<small><button class="lnk" type="button" id="zbxB">다시 확인</button></small>':''}</h2><div id="zbxBox">${S.mode==='live'?'<p class="mute" style="margin:0">확인 중…</p>':'<p class="mute" style="margin:0;font-size:13.5px">데모 모드 · 연결 안 함</p>'}</div></div>
 <div class="card"><h2>화면</h2>
  <div class="opt"><div><b>테마</b></div><span class="seg">${[['auto','자동'],['light','화이트'],['dark','다크']].map(([k,l])=>`<button type="button" data-theme="${k}" class="${P.theme===k?'on':''}">${l}</button>`).join('')}</span></div>
  <div class="opt"><div><b>링크 흐름 표시</b></div>${swh('pFlow',P.flow)}</div>
  <div class="opt"><div><b>지도 장비 라벨</b></div><select class="f" id="pLabel" style="width:auto">${opts({name:'이름만',vendor:'이름 + 벤더',full:'이름 + 벤더 + 모델'},P.label)}</select></div>
  <div class="opt"><div><b>지도 표시 방식</b></div><select class="f" id="pColor" style="width:auto">${opts({status:'상태',vendor:'벤더별'},P.color)}</select></div>
  <div class="opt"><div><b>콘솔 글자 크기</b></div><select class="f" id="pFont" style="width:auto">${[12,13,13.5,14,15,16,18].map(v=>`<option ${P.font==v?'selected':''}>${v}</option>`).join('')}</select></div>
 </div>
 <div class="card"><h2>장애 알림 (이 브라우저)</h2>
  <div class="opt"><div><b>알림 소리</b></div>${swh('pSound',P.sound)}<button class="btn sm" type="button" id="tSound">들어보기</button></div>
  <div class="opt"><div><b>미확인 장애 반복 알림</b></div>${swh('pRepeat',P.repeat)}</div>
  <div class="opt"><div><b>화면 팝업</b></div>${swh('pPopup',P.popup)}</div>
  <div class="opt"><div><b>브라우저 · 윈도우 알림</b><span>${np==='granted'?'허용됨':np==='denied'?'차단됨 (브라우저 설정에서 허용)':np==='unsupported'?'이 환경에서 지원 안 함':'아직 허용 안 함'}</span></div>${swh('pBrowser',P.browser&&np==='granted',np==='unsupported'||np==='denied')}</div>
  <div class="opt"><div><b>알림 등급</b></div><select class="f" id="pMinSev" style="width:auto">${opts({crit:'장애만',warn:'경고 이상',info:'모두'},P.minSev)}</select></div>
  <div class="acts" style="margin-top:10px"><button class="btn sm" type="button" id="tAlarm">테스트 장애 알림</button></div>
 </div>
 <div class="card"><h2>서버 알림 채널</h2>
  ${srv?`<div class="opt"><div><b>복구 알림도 보내기</b></div>${swh('sRecover',srv.notify?.on_recover!==false)}</div><div class="opt"><div><b>보낼 등급</b></div><select class="f" id="sMin" style="width:auto">${opts({crit:'장애만',warn:'경고 이상'},srv.notify?.min_severity||'crit')}</select></div>
  <div class="opt"><div><b>설정 자동 백업</b><span>매일 이 시각에 계정이 등록된 모든 장비 · 바뀐 곳이 있으면 이벤트</span></div><select class="f" id="sBk" style="width:auto">${opts({'-1':'끔',...Object.fromEntries([0,1,2,3,4,5,6,22,23].map(h=>[h,`매일 ${pad(h)}:00`]))},String(srv.backup?.enabled?srv.backup.hour:-1))}</select></div>
  <div class="opt"><div><b>응답 지연 경고</b><span>관리 포트 응답이 이 값 이상으로 3번 연속이면 경고 (Zabbix 연동 시에는 Zabbix 트리거 사용)</span></div><select class="f" id="sLat" style="width:auto">${opts({0:'끔',50:'50ms',100:'100ms',200:'200ms',500:'500ms'},String(srv.notify?.lat_ms||0))}</select></div>
  <div class="opt"><div><b>미확인 장애 에스컬레이션</b><span>이 시간 동안 아무도 확인하지 않으면 다시 알림 ('에스컬레이션 전용' 채널이 있으면 그곳으로)</span></div><select class="f" id="sEsc" style="width:auto">${opts({0:'끔',5:'5분',10:'10분',15:'15분',30:'30분',60:'1시간'},String(srv.notify?.escalate_min||0))}</select></div>
  <div id="chans">${(srv.notify?.channels||[]).map((c,i)=>chanForm(c,i)).join('')}</div>
  <div class="acts"><select class="f" id="addCh" style="width:auto"><option value="">채널 추가…</option>${opts({slack:'Slack 웹훅',teams:'Microsoft Teams 웹훅',discord:'Discord 웹훅',telegram:'Telegram 봇',webhook:'일반 웹훅 (JSON POST)',email:'이메일 (SMTP)'},'')}</select><button class="btn pri sm" type="button" id="saveSrv">저장</button><button class="btn sm" type="button" id="testSrv">테스트 발송</button></div><p class="err" id="srvMsg"></p>`
  :`<p class="mute" style="margin:0;font-size:13.5px">Slack · Teams · Discord · Telegram · 이메일 · 웹훅 — ${S.mode==='live'?'관리자만 설정':'서버 연결 시 설정'}</p>`}
 </div>
 <div class="card"><h2>사용자 · 권한</h2>
  ${users?`<table><thead><tr><th>사용자</th><th>권한</th><th></th></tr></thead><tbody>${users.map(u=>`<tr><td class="mono">${esc(u.username)}</td><td>${({admin:'관리자',operator:'운영자',viewer:'조회 전용'})[u.role]||esc(u.role)}${Array.isArray(u.topos)?`<div class="mute" style="font-size:12px">토폴로지 ${u.topos.length}개만</div>`:''}</td><td>${u.locked?`<span class="sev crit" style="margin-right:6px">잠김 ${Math.ceil(u.locked/60)}분</span><button class="btn sm" type="button" data-unlock="${esc(u.username)}">잠금 해제</button> `:''}${u.totp?`<span class="chip ok" style="margin-right:6px">2FA</span><button class="btn sm" type="button" data-tfareset="${esc(u.username)}">2FA 초기화</button> `:'<span class="chip warn" style="margin-right:6px">2FA 없음</span>'}<button class="btn sm" type="button" data-kick="${esc(u.username)}">세션 끊기</button> ${u.builtin?'<span class="mute" style="font-size:12px">기본 관리자</span>':`<button class="btn sm" type="button" data-edituser="${esc(u.username)}">권한</button> <button class="btn sm danger" type="button" data-deluser="${esc(u.username)}">삭제</button>`}</td></tr>`).join('')}</tbody></table><div class="acts" style="margin-top:10px"><button class="btn sm pri" type="button" id="addUser">사용자 추가</button></div>`
  :`<p class="mute" style="margin:0;font-size:13.5px">관리자 · 운영자 · 조회 전용 — ${S.mode==='live'?'관리자만 설정':'서버 연결 시 설정'}</p>`}
 </div>
 <div class="card"><h2>계정 · 도움말</h2><div style="display:flex;gap:6px">${S.mode==='live'?'<button class="btn sm" type="button" id="pwB">비밀번호 변경</button><button class="btn sm" type="button" id="tfaB">2단계 인증</button>':''}<button class="btn sm" type="button" id="keysB">단축키 보기</button></div></div>
</div>`}
function chanForm(c,i){const f=(k,l,ph='',type='text')=>`<label>${l}<input class="f" data-ck="${k}" data-ci="${i}" type="${type}" value="${esc(c[k]||'')}" placeholder="${esc(ph)}"></label>`;
 const lab={slack:'Slack',teams:'Teams',discord:'Discord',telegram:'Telegram',webhook:'일반 웹훅',email:'이메일'}[c.type];
 return `<div class="chan"><div style="display:flex;align-items:center;gap:8px"><b>${lab}</b><label class="mute" style="font-size:12.5px;display:flex;gap:5px;align-items:center"><input type="checkbox" data-cesc ${c.esc?'checked':''}>에스컬레이션 전용</label><span class="sp"></span>${swh('ce'+i,c.enabled!==false)}<button class="btn sm danger" type="button" data-delch="${i}">삭제</button></div>
 ${c.type==='telegram'?`<div class="two">${f('bot_token','봇 토큰','123456:ABC…','password')}${f('chat_id','채팅 ID','-100…')}</div>`:c.type==='email'?`<div class="two">${f('smtp_host','SMTP 서버','smtp.gmail.com')}${f('smtp_port','포트','587')}</div><div class="two">${f('username','계정')}${f('password','비밀번호','','password')}</div><div class="two">${f('from_addr','보내는 주소')}${f('to','받는 주소 (쉼표로 여러 명)')}</div>`:f('url','웹훅 URL','https://…')}</div>`}
let srvDraft=null;
$('#v-settings').addEventListener('change',e=>{const id=e.target.id,v=e.target;
 const map={pFlow:'flow',pSub:'sub',pSound:'sound',pRepeat:'repeat',pPopup:'popup'};
 if(map[id]){P[map[id]]=v.checked;savePrefs();renderSoundB();syncMapBtns();return}
 if(id==='pColor'){P.color=v.value;savePrefs();syncMapBtns();return}
 if(id==='pLabel'){P.label=v.value;savePrefs();syncMapBtns();return}
 if(id==='pMinSev'){P.minSev=v.value;savePrefs();return}
 if(id==='pFont'){P.font=+v.value;savePrefs();for(const s of S.sessions){s.term.options.fontSize=P.font;try{s.fit.fit()}catch(x){}}return}
 if(id==='pBrowser'){if(v.checked&&'Notification'in window&&Notification.permission!=='granted'){Notification.requestPermission().then(p=>{P.browser=p==='granted';savePrefs();renderSettings();if(p!=='granted')toast('warn','브라우저 알림','허용되지 않았습니다. 이 화면이 다른 페이지 안에 들어 있으면 브라우저가 막을 수 있습니다.')}).catch(()=>{toast('warn','브라우저 알림','이 환경에서는 허용 창을 띄울 수 없습니다.');renderSettings()});return}P.browser=v.checked;savePrefs();return}
 if(id==='addCh'&&v.value){collectSrv();srvDraft.notify.channels.push({type:v.value,enabled:true});$('#chans').innerHTML=srvDraft.notify.channels.map(chanForm).join('');v.value='';return}});
function collectSrv(){if(!srvDraft)srvDraft={notify:{channels:[]}};const chs=[...$$('#chans .chan')].map((el,i)=>{const c={...(srvDraft.notify.channels[i]||{})};el.querySelectorAll('[data-ck]').forEach(inp=>c[inp.dataset.ck]=inp.value);c.enabled=el.querySelector('.sw input').checked;c.esc=!!el.querySelector('[data-cesc]')?.checked;return c});
 srvDraft.notify={min_severity:$('#sMin')?.value||'crit',on_recover:$('#sRecover')?.checked!==false,escalate_min:+($('#sEsc')?.value||0),lat_ms:+($('#sLat')?.value||0),channels:chs};const bh=+($('#sBk')?.value??-1);srvDraft.backup={enabled:bh>=0,hour:Math.max(0,bh)};return srvDraft}
$('#v-settings').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.theme){setTheme(b.dataset.theme);renderSettings();return}
 if(b.id==='tSound'){const o=P.sound;P.sound=true;beep('crit');P.sound=o;return}
 if(b.id==='tAlarm'){const n=mNodes()[0];addAlarm({sev:'crit',node:n?.id,msg:'테스트 알림입니다 (실제 장애 아님)'});return}
 if(b.id==='keysB'){showKeys();return}
 if(b.id==='pwB'){pwDlg();return}
 if(b.id==='tfaB'){tfaDlg(false);return}
 if(b.id==='zbxB'){zbxPanel();return}
 if(b.dataset.delch!=null){collectSrv();srvDraft.notify.channels.splice(+b.dataset.delch,1);$('#chans').innerHTML=srvDraft.notify.channels.map(chanForm).join('');return}
 if(b.id==='saveSrv'||b.id==='testSrv'){collectSrv();try{await api('settings',{method:'PUT',body:JSON.stringify(srvDraft)});if(b.id==='testSrv'){const r=await api('settings/test-notify',{method:'POST'});$('#srvMsg').textContent='';toast('ok','테스트 발송',r.result.map(x=>`${x.channel}: ${x.ok?'성공':'실패 '+x.error}`).join(' · '))}else toast('ok','저장됨','서버 알림 설정')}catch(err){$('#srvMsg').textContent=err.message}return}
 if(b.dataset.tfareset){if(!confirm(`${b.dataset.tfareset} 의 2단계 인증을 초기화할까요? (다음 로그인 때 다시 등록)`))return;api('users/'+encodeURIComponent(b.dataset.tfareset)+'/2fa/reset',{method:'POST'}).then(()=>{toast('ok','2FA 초기화',b.dataset.tfareset);renderSettings()}).catch(e=>toast('crit','실패',e.message));return}
 if(b.dataset.kick){api('users/'+encodeURIComponent(b.dataset.kick)+'/logout',{method:'POST'}).then(()=>toast('ok','세션 끊기',b.dataset.kick+' 의 모든 세션을 끊었습니다')).catch(e=>toast('crit','실패',e.message));return}
 if(b.dataset.unlock){api('users/'+encodeURIComponent(b.dataset.unlock)+'/unlock',{method:'POST'}).then(()=>{toast('ok','잠금 해제',b.dataset.unlock);renderSettings()}).catch(e=>toast('crit','잠금 해제 실패',e.message));return}
 if(b.dataset.deluser){confirmDlg(`${b.dataset.deluser} 삭제`,'이 사용자는 더 이상 로그인할 수 없습니다.','삭제',async()=>{await api('users/'+encodeURIComponent(b.dataset.deluser),{method:'DELETE'});renderSettings()});return}
 if(b.id==='addUser'){dialog(`<h3>사용자 추가</h3><div class="form"><label>사용자 이름<input class="f" name="u" required pattern="[A-Za-z0-9_.\\-]{2,32}"></label><label>비밀번호 (10자 이상 · 3종류 섞기)<input class="f" name="p" type="password" minlength="10" required autocomplete="new-password"></label><label>권한<select class="f" name="r">${opts({viewer:'조회 전용',operator:'운영자',admin:'관리자'},'viewer')}</select></label>${topoPick(null)}</div><p class="err" id="uErr"></p><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">추가</button></div>`,
  async f=>{try{await api('users',{method:'POST',body:JSON.stringify({username:f.u.value,password:f.p.value,role:f.r.value,topos:topoPickVal(f)})});renderSettings();return true}catch(err){$('#uErr').textContent=err.message;return false}});topoPickWire();return}
 if(b.dataset.edituser){const us=await api('users').catch(()=>[]),u=us.find(x=>x.username===b.dataset.edituser);if(!u)return;
  dialog(`<h3>${esc(u.username)} 권한</h3><div class="form"><label>권한<select class="f" name="r">${opts({viewer:'조회 전용',operator:'운영자',admin:'관리자'},u.role)}</select></label>${topoPick(u.topos)}</div><p class="mute" style="font-size:13px;margin:10px 0 0">저장하면 이 사용자는 다시 로그인해야 합니다.</p><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">저장</button></div>`,
   async f=>{try{await api('users/'+encodeURIComponent(u.username),{method:'PUT',body:JSON.stringify({role:f.r.value,topos:topoPickVal(f)})});renderSettings();return true}catch(err){toast('crit','저장 실패',err.message);return false}});topoPickWire()}});
/* 사용자가 볼 수 있는 토폴로지 */
const topoPick=sel=>`<div class="tpk"><label>볼 수 있는 토폴로지<select class="f" name="ta">${opts({all:'전체',some:'고른 것만'},Array.isArray(sel)?'some':'all')}</select></label><div class="ckg">${S.topos.map(t=>`<label class="ck"><input type="checkbox" name="tp" value="${esc(t.id)}" ${sel?.includes(t.id)?'checked':''}> ${esc(t.name)}</label>`).join('')}</div></div>`;
const topoPickVal=f=>f.r.value==='admin'||f.ta.value==='all'?null:[...f.querySelectorAll('[name=tp]:checked')].map(i=>i.value);
function topoPickWire(){const f=$('#dlg'),u=()=>{f.querySelector('.tpk').hidden=f.r.value==='admin';f.querySelector('.tpk .ckg').hidden=f.ta.value==='all'};f.r.onchange=f.ta.onchange=u;u()}
const _rs=renderSettings;renderSettings=async function(){srvDraft=null;await _rs();zbxPanel();if(S.mode==='live'&&$('#chans')){try{srvDraft=await api('settings')}catch(e){}}};

/* ================= 로그인 ================= */
function showLogin(){if(!$('#ov').hidden&&$('#dlg').dataset.login)return;
 dialog(`<div class="logo">F</div><h3>FabricOps 로그인</h3><div class="form"><label>사용자<input class="f" name="u" autocomplete="username" required></label><label>비밀번호<input class="f" name="p" type="password" autocomplete="current-password" required></label><label id="lOtp" hidden>2단계 인증 코드 (인증 앱 6자리 또는 복구 코드)<input class="f mono" name="o" autocomplete="one-time-code" inputmode="numeric" spellcheck="false"></label></div><p class="err" id="lErr"></p><div class="acts"><button class="btn pri">로그인</button></div>`,
 async f=>{try{const r=await fetch('api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:f.u.value,password:f.p.value,...(f.o.value?{otp:f.o.value.trim()}:{})})});
  if(r.status===429){$('#lErr').textContent='시도가 너무 많습니다. 5분 뒤 다시 하세요.';return false}
  if(r.status===423){let m='계정이 잠겼습니다.';try{m=(await r.json()).detail||m}catch(e){}$('#lErr').textContent=m;return false}
  if(r.status===401){let j={};try{j=await r.json()}catch(e){}if(j.otp){$('#lOtp').hidden=false;f.o.focus();$('#lErr').textContent=j.detail==='otp_required'?'2단계 인증 코드를 넣으세요':j.detail;return false}}
  if(!r.ok){$('#lErr').textContent='사용자 또는 비밀번호가 맞지 않습니다';return false}
  const j=await r.json();S.user=j.user;S.role=j.role;$('#dlg').dataset.login='';if(j.need2fa||j.must_change){setTimeout(()=>secGate(j),0);return true}boot(true);return true}catch(e){$('#lErr').textContent='서버에 연결할 수 없습니다';return false}},{lock:true});$('#dlg').dataset.login='1'}
$('#userB').onclick=e=>{const r=e.currentTarget.getBoundingClientRect();menu(r.left,r.bottom+4,[{h:`${S.user} · ${({admin:'관리자',operator:'운영자',viewer:'조회 전용'})[S.role]}`},{t:'설정',f:()=>go('settings')},{t:'단축키',f:showKeys},...(S.mode==='live'?[{t:'다른 곳의 로그인 모두 끊기',f:async()=>{try{await api('me/logout-all',{method:'POST'});toast('ok','보안','이 브라우저를 뺀 다른 곳의 세션을 모두 끊었습니다')}catch(e){toast('crit','실패',e.message)}}}]:[]),'-',{t:'로그아웃',f:async()=>{await fetch('api/logout',{method:'POST'});location.reload()}}])};

/* ---------------- 벤더 카탈로그 ---------------- */
function invTabs(){return `<span class="seg" role="tablist"><button type="button" data-itab="mine" class="${S.inv.tab!=='catalog'?'on':''}">이 토폴로지 장비</button><button type="button" data-itab="catalog" class="${S.inv.tab==='catalog'?'on':''}">벤더 카탈로그</button></span>`}
function renderCatalog(){const el=$('#v-inventory'),q=(S.inv.cq||'').trim().toLowerCase(),ms=mNodes(),cats=[...new Set(CATALOG.map(x=>x.cat))],cf=S.inv.ccat||'';
 const used=(v,m)=>ms.filter(n=>n.vendor===v&&(m==null||n.model===m||(n.model||'').startsWith(m.split(' ')[0]+' '+(m.split(' ')[1]||'')))).length;
 const list=CATALOG.filter(x=>(!cf||x.cat===cf)).map(x=>({...x,m:x.m.filter(m=>!q||[x.v,m[0],m[2],TYPES[m[1]]].join(' ').toLowerCase().includes(q))})).filter(x=>x.m.length);
 el.innerHTML=`<div class="vh"><h2>벤더 카탈로그<small>벤더 ${CATALOG.length} · 모델 ${CATALOG.reduce((a,x)=>a+x.m.length,0)}</small></h2>${invTabs()}</div>
<div class="filters"><input class="f" id="catQ" placeholder="벤더, 모델, 종류 검색" value="${esc(S.inv.cq||'')}"><span class="seg">${['',...cats].map(c=>`<button type="button" data-ccat="${esc(c)}" class="${cf===c?'on':''}">${esc(c||'전체')}</button>`).join('')}</span></div>
<div class="cat">${list.map(x=>{const u=used(x.v);return `<section class="catv" style="border-top:4px solid ${x.c}"><h3>${vend(x.v)}<small>${esc(x.cat)}${u?` · 사용 중 ${u}대`:''}</small></h3><ul>${x.m.map(m=>`<li ${can('edit')?`role="button" tabindex="0" data-cv="${esc(x.v)}" data-cm="${esc(m[0])}" style="cursor:pointer"`:''}>${icon(m[1],28)}<span>${esc(m[0])} (${typeLabel(m[1])})</span></li>`).join('')}</ul></section>`}).join('')||'<p class="empty-s">검색 결과가 없습니다.</p>'}</div>`;
 if(document.activeElement?.id!=='catQ'&&S.inv._cqFocus){const i=$('#catQ');i.focus();i.setSelectionRange(i.value.length,i.value.length)}}
$('#v-inventory').addEventListener('click',e=>{const t=e.target.closest('[data-itab]');if(t){S.inv.tab=t.dataset.itab;renderInventory();return}
 const c=e.target.closest('[data-ccat]');if(c){S.inv.ccat=c.dataset.ccat;renderCatalog();return}
 const li=e.target.closest('[data-cv]');if(li){go('map');setTimeout(()=>catAddDlg(li.dataset.cv,li.dataset.cm),120)}},true);
$('#v-inventory').addEventListener('keydown',e=>{const li=e.target.closest('[data-cv]');if(li&&(e.key==='Enter'||e.key===' ')){e.preventDefault();li.click()}});
$('#v-inventory').addEventListener('input',debounce(e=>{if(e.target.id==='catQ'){S.inv.cq=e.target.value;S.inv._cqFocus=true;renderCatalog();S.inv._cqFocus=false}},200));

/* ---------------- 추이 그래프 ---------------- */
const trendCache={};
function demoHistory(id){if(trendCache[id])return trendCache[id];const r=rng(hash(id+'h')),m=S.metrics[id]||{},now=Math.floor(Date.now()/1000),out=[];
 let lat=m.lat||1,cpu=m.cpu?.at(-1)||20,mem=m.mem?.at(-1)||40;const outs=r()<.35?[Math.floor(r()*1300)+60]:[];
 for(let i=1439;i>=0;i--){const hr=new Date((now-i*60)*1000).getHours(),biz=hr>=9&&hr<18?1:0;lat=Math.max(.2,lat+(r()-.5)*.25);cpu=Math.max(2,Math.min(95,cpu+(r()-.5)*4+(biz?.08:-.08)));mem=Math.max(10,Math.min(95,mem+(r()-.5)*.6));
  const dn=outs.some(o=>i<=o&&i>o-12);out.push([now-i*60,dn?null:+lat.toFixed(2),dn?null:+cpu.toFixed(1),dn?null:+mem.toFixed(1),dn?'down':'up'])}
 return trendCache[id]=out}
function lineChart(pts,idx,color,unit,fixedMax){const v=pts.map(p=>p[idx]).filter(x=>x!=null);if(!v.length)return `<p class="mute" style="font-size:13px;margin:4px 0">데이터 없음${S.mode==='live'&&idx>1&&S.source!=='zabbix'?' (Zabbix 연동 시 표시)':''}</p>`;
 const W=600,H=110,t0=pts[0][0],t1=pts.at(-1)[0]||t0+1,mx=fixedMax||Math.max(...v)*1.15||1,X=t=>((t-t0)/(t1-t0||1)*W).toFixed(1),Y=x=>(H-4-(x/mx)*(H-12)).toFixed(1);
 let d='',pen=false;for(const p of pts){if(p[idx]==null){pen=false;continue}d+=(pen?'L':'M')+X(p[0])+' '+Y(p[idx]);pen=true}
 const bands=[];let st=null;for(const p of pts){if(p[4]==='down'){if(st==null)st=p[0]}else if(st!=null){bands.push([st,p[0]]);st=null}}if(st!=null)bands.push([st,t1]);
 const avg=v.reduce((a,c)=>a+c,0)/v.length;
 return `<div style="display:flex;justify-content:space-between;font-size:12.5px;margin-top:6px"><span class="mute">평균 ${avg.toFixed(1)}${unit} · 최대 ${Math.max(...v).toFixed(1)}${unit}</span><span class="mute">${bands.length?`<span style="color:var(--bad)">장애 구간 ${bands.length}회</span>`:''}</span></div>
<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:110px;display:block;background:var(--bg2);border-radius:8px;border:1px solid var(--ln)">${bands.map(([a,b])=>`<rect x="${X(a)}" y="0" width="${Math.max(2,X(b)-X(a))}" height="${H}" fill="var(--bad)" opacity=".18"/>`).join('')}<line x1="0" x2="${W}" y1="${Y(avg)}" y2="${Y(avg)}" stroke="var(--mute)" stroke-dasharray="3 4" stroke-width="1" vector-effect="non-scaling-stroke"/><path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>
<div style="display:flex;justify-content:space-between;font:11.5px var(--mono);color:var(--mute)"><span>${hhmmss(t0*1000).slice(0,5)}</span><span>${hhmmss(t1*1000).slice(0,5)}</span></div>`}
async function loadTrend(){const d=S.drawer;let pts=[];try{pts=S.mode==='live'?await api(`history/${encodeURIComponent(S.cur)}/${encodeURIComponent(d.id)}`):demoHistory(d.id)}catch(e){}
 if(!S.drawer||S.drawer.tab!=='trend')return;const cut=Date.now()/1000-(d.rng||360)*60;pts=pts.filter(p=>p[0]>=cut);
 const box=$('#trendBox');if(!pts.length){box.textContent=S.mode==='live'?'아직 기록이 없습니다. 서버가 1분마다 쌓습니다.':'데이터 없음';return}
 const up=pts.filter(p=>p[4]==='up').length,av=pts.filter(p=>p[4]==='up'||p[4]==='down').length;
 box.innerHTML=`<div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0"><div class="kpi" style="padding:9px"><small>가용률</small><strong style="font-size:20px">${av?(up/av*100).toFixed(2):'—'}%</strong></div><div class="kpi" style="padding:9px"><small>응답 시간</small><strong style="font-size:20px">${(pts.at(-1)[1]??'—')}</strong><em>ms (최근)</em></div><div class="kpi" style="padding:9px"><small>기록</small><strong style="font-size:20px">${pts.length}</strong><em>개 (1분)</em></div></div>
<b style="font-size:13.5px;display:block;margin-top:12px">응답 시간 (ms)</b>${lineChart(pts,1,'#5aa9ff','ms')}<b style="font-size:13.5px;display:block;margin-top:12px">CPU (%)</b>${lineChart(pts,2,'#3ccf7e','%',100)}<b style="font-size:13.5px;display:block;margin-top:12px">메모리 (%)</b>${lineChart(pts,3,'#ffb020','%',100)}`}

/* ---------------- 장비 CSV 일괄 등록 ---------------- */
const CSV_TPL='이름,관리IP,벤더,모델,구역,포트,시리얼,도입일,유지보수 업체,계약 만료\nHQ-CORE-1,10.99.12.11,Cisco,Nexus 9336C-FX2,본사 OA망,22,,,,\nNEW-SW-1,10.99.12.200,HPE Aruba,Aruba CX 6100,관리망,22,,,,';
function parseCSV(txt){const rows=[];let row=[],f='',q=false;for(let i=0;i<txt.length;i++){const c=txt[i];if(q){if(c==='"'&&txt[i+1]==='"'){f+='"';i++}else if(c==='"')q=false;else f+=c}else if(c==='"')q=true;else if(c===','||c==='\t'){row.push(f);f=''}else if(c==='\n'||c==='\r'){if(c==='\r'&&txt[i+1]==='\n')i++;row.push(f);rows.push(row);row=[];f=''}else f+=c}if(f||row.length){row.push(f);rows.push(row)}return rows.filter(r=>r.some(x=>x.trim()))}
const COLS={name:['이름','name','장비','hostname','장비명'],ip:['관리ip','ip','mgmt','관리 ip','주소'],vendor:['벤더','vendor','제조사'],model:['모델','model'],os:['os'],site:['구역','site','위치','사이트'],role:['역할','role','용도'],port:['포트','port','ssh'],serial:['시리얼','serial','s/n','sn','일련번호'],purchase:['도입일','purchase','구매일'],support_vendor:['유지보수 업체','유지보수업체','support vendor','업체'],support_end:['계약 만료','계약만료','만료일','유지보수 만료','support end','eos']};
function csvImportDlg(){dialog(`<h3>장비 CSV 일괄 등록</h3><p class="mute" style="margin:0;font-size:13px">엑셀에서 복사해 붙여 넣어도 됩니다(탭 구분 OK). <b>이름이 같은 장비는 IP · 벤더 · 모델을 덮어쓰고</b>, 없는 장비는 지도 오른쪽 "가져온 장비" 영역에 새로 놓습니다. 대상: <b>${esc(T().name)}</b></p><textarea class="f" name="csv" required spellcheck="false" placeholder="${esc(CSV_TPL)}"></textarea><p class="err" id="cErr"></p><div class="acts"><button class="btn" type="button" id="csvTpl">양식 넣기</button><span class="sp"></span><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">미리 보기 · 적용</button></div>`,
 async f=>{const rows=parseCSV(f.csv.value);if(rows.length<2){$('#cErr').textContent='머리글 줄과 장비 줄이 필요합니다';return false}
  const hdr=rows[0].map(h=>h.trim().toLowerCase().replace(/\s+/g,''));const col={};for(const[k,al]of Object.entries(COLS)){const i=hdr.findIndex(h=>al.some(a=>h===a.replace(/\s+/g,'')));if(i>=0)col[k]=i}
  if(col.name==null){$('#cErr').textContent='"이름" 열이 없습니다';return false}
  const t=T();let upd=0,add=0;const[,,x2,y1]=bounds(t);const fresh=[];
  for(const r of rows.slice(1)){const g=k=>col[k]!=null?(r[col[k]]||'').trim():'';const nm=g('name');if(!nm)continue;
   let n=t.nodes.find(x=>x.name.toLowerCase()===nm.toLowerCase());
   if(!n){const cm=catModel(g('vendor'),g('model'));n={id:uid('n'),name:nm,type:cm?.[1]||'l2switch',x:0,y:0,ip:'',mgmt:{host:'',port:22}};t.nodes.push(n);fresh.push(n);add++}else upd++;
   const ip=g('ip');if(ip){if(!n.mgmt?.host||n.mgmt.host===n.ip)n.mgmt={host:ip,port:n.mgmt?.port||22};n.ip=ip}
   if(g('vendor')){n.vendor=g('vendor');delete n.est}if(g('model')){n.model=g('model');delete n.est;const cm=catModel(n.vendor,n.model);if(cm&&!g('os'))n.os=cm[2]}if(g('os'))n.os=g('os');if(g('site'))n.site=g('site');for(const k of ['serial','purchase','support_vendor','support_end'])if(g(k))n[k]=g(k);if(g('port'))n.mgmt.port=+g('port')||22}
  if(fresh.length){const cols=Math.ceil(Math.sqrt(fresh.length)),gx=x2+80,gy=Math.max(20,y1+20);fresh.forEach((n,i)=>{n.x=gx+60+(i%cols)*130;n.y=gy+60+Math.floor(i/cols)*100});t.groups.push({id:uid('g'),label:'가져온 장비',x:gx,y:gy,w:cols*130+40,h:Math.ceil(fresh.length/cols)*100+40,style:'box'})}
  await store.save(t);addLog('장비 CSV 등록',`${t.name} · 수정 ${upd} · 추가 ${add}`);toast('ok','CSV 적용',`수정 ${upd}대 · 새로 추가 ${add}대`);seedMetrics(t);fillNsSel();S.fitted=false;if(curView()==='topologies')renderTopos();return true});
 $('#csvTpl').onclick=()=>{$('#dlg').csv.value=CSV_TPL}}

/* ---------------- 가용성 · MTTR 리포트 ---------------- */
function reportHTML(){const all=S.alarms.filter(a=>a.tid===S.cur&&a.sev==='crit'&&!/테스트/.test(a.msg)),now=Date.now();
 const t0=Math.min(now-86400000,...all.map(a=>+new Date(a.t))),win=now-t0;const by={};
 for(const a of all){const n=node(a.node);if(!n)continue;const st=+new Date(a.t),en=a.cleared&&a.clearedAt?+new Date(a.clearedAt):now;const x=by[a.node]=by[a.node]||{n,cnt:0,dur:0,fixed:[]};x.cnt++;x.dur+=Math.max(0,en-st);if(a.cleared)x.fixed.push(en-st)}
 const rows=Object.values(by).sort((a,b)=>b.dur-a.dur),ms=mNodes(),totDown=rows.reduce((a,x)=>a+x.dur,0);
 const fixed=rows.flatMap(x=>x.fixed),mttr=fixed.length?fixed.reduce((a,c)=>a+c,0)/fixed.length:0;
 const fleet=ms.length?100-totDown/(ms.length*win)*100:100;const byV={};for(const x of rows){const v=x.n.vendor||'기타';(byV[v]=byV[v]||{cnt:0,dur:0}).cnt+=x.cnt;byV[v].dur+=x.dur}
 const mm=v=>v<60000?`${Math.round(v/1000)}초`:v<3600000?`${Math.round(v/60000)}분`:`${(v/3600000).toFixed(1)}시간`;
 return `<div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))"><div class="kpi"><small>전체 가용률</small><strong>${fleet.toFixed(3)}%</strong><em>관리 장비 ${ms.length}대 · ${Math.round(win/3600000)}시간</em></div><div class="kpi"><small>장애 발생</small><strong>${all.length}</strong><em>장비 ${rows.length}대</em></div><div class="kpi"><small>평균 복구 시간 (MTTR)</small><strong>${fixed.length?mm(mttr):'—'}</strong><em>복구된 ${fixed.length}건 기준</em></div><div class="kpi"><small>총 장애 시간</small><strong>${mm(totDown)}</strong><em>장비별 합계</em></div></div>
<div class="dgrid"><div class="card span2" style="padding:0"><div class="scroll"><table class="stack"><thead><tr><th>장비</th><th>벤더 · 모델</th><th>장애 횟수</th><th>장애 시간</th><th>가용률</th></tr></thead><tbody>${rows.map(x=>`<tr class="click" data-n="${esc(x.n.id)}"><td class="mono">${esc(x.n.name)}</td><td>${vend(x.n.vendor)} <span class="mute" style="font-size:12px">${esc(x.n.model||'')}</span></td><td class="mono">${x.cnt}</td><td class="mono">${mm(x.dur)}</td><td class="mono">${(100-x.dur/win*100).toFixed(3)}%</td></tr>`).join('')||'<tr><td colspan="5" class="empty-s">이 기간 장애가 없습니다.</td></tr>'}</tbody></table></div></div>
<div class="card"><h2>벤더별 장애</h2>${Object.entries(byV).map(([v,x])=>`<div class="srow">${vend(v)}<span class="nm"></span><span class="mono mute" style="font-size:12.5px">${x.cnt}회 · ${mm(x.dur)}</span></div>`).join('')||'<p class="mute" style="margin:0">없음</p>'}</div></div>
<p class="mute" style="font-size:12.5px"><button class="lnk" type="button" id="repCopy">리포트 CSV 복사</button></p>`}

/* ---------------- PNETLab · EVE-NG ---------------- */
function eveImportDlg(target){if(S.mode!=='live'){dialog(`<h3>PNETLab · EVE-NG 가져오기</h3><p class="mute" style="margin:0;font-size:13.5px">설치판(실시간 모드)에서 쓸 수 있습니다. 관제 서버가 PNETLab · EVE-NG 서버에 접속해 랩의 노드 · 연결 · 콘솔 포트를 가져오고, FabricOps에서 <b>실제 장비 콘솔(텔넷)</b>을 열고 노드를 시작 · 중지합니다.</p><div class="acts"><button class="btn pri">확인</button></div>`,()=>true);return}
 dialog(`<h3>PNETLab · EVE-NG 랩 가져오기</h3><p class="mute" style="margin:0;font-size:13px">EVE-NG REST API로 랩의 노드 · 연결 · 콘솔(텔넷) 포트를 가져옵니다. PNETLab은 EVE-NG 기반이라 대부분 그대로 되지만, 버전에 따라 API가 다를 수 있습니다. 노드마다 접속 방식을 Telnet으로 바꿔 직접 등록할 수도 있습니다.</p>
<div class="form"><label>서버 주소<input class="f" name="url" required placeholder="http://10.0.0.5" value="http://"></label><div class="two"><label>사용자<input class="f" name="u" required value="admin" autocomplete="username"></label><label>비밀번호<input class="f" name="p" type="password" required autocomplete="current-password"></label></div>
<label>랩 경로 (.unl)<input class="f" name="lab" required placeholder="예: 새길유통.unl 또는 Users/admin/새길유통.unl"></label><label>토폴로지 이름 (선택)<input class="f" name="nm"></label>
<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="v"> HTTPS 인증서 검증</label></div><p class="err" id="eErr"></p>
<div class="acts"><button class="btn" type="button" id="p4Go" title="PNETLab 4.x: 로그인 없이, 브라우저에서 복사한 topology 응답으로 가져오기">PNETLab 4.x (붙여넣기)</button><span style="flex:1"></span><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">가져오기</button></div>`,
 async f=>{$('#eErr').textContent='';try{const t=await api('eve/import',{method:'POST',body:JSON.stringify({url:f.url.value.trim(),username:f.u.value,password:f.p.value,lab:f.lab.value.trim(),name:f.nm.value.trim(),verify:f.v.checked,target})});
  if(target==='lab'){labSync(t);const j=S.labs.findIndex(x=>x.id===t.id);if(j>=0)S.labs[j]=t;else S.labs.push(t);S.labCur=t.id;lsSet('fabricops.labcur',t.id);if(curView()!=='sim')go('sim');else switchLab(t.id);toast('ok','PNET 랩 → 시뮬레이션',`${t.name} · 노드 ${t.nodes.length}개 · 설정은 비어 있습니다. 랩 콘솔로 구성한 뒤 [설정 보기 · 내보내기]에서 PNET 노드에 보낼 수 있습니다`,[],12000);return true}
  const i=S.topos.findIndex(x=>x.id===t.id);if(i>=0)S.topos[i]=t;else S.topos.push(t);fillTopoSel();switchTopo(t.id);go('map');toast('ok','랩 가져오기 완료',`${t.name} · 노드 ${t.nodes.length}개 · 장비를 더블클릭하면 실제 콘솔이 열립니다`);return true}catch(err){$('#eErr').textContent=err.message;return false}});
 $('#p4Go')?.addEventListener('click',()=>pnet4PasteDlg(target))}
function eveDone(t,target){
 if(target==='lab'){labSync(t);const j=S.labs.findIndex(x=>x.id===t.id);if(j>=0)S.labs[j]=t;else S.labs.push(t);S.labCur=t.id;lsSet('fabricops.labcur',t.id);if(curView()!=='sim')go('sim');else switchLab(t.id);toast('ok','PNET 랩 → 시뮬레이션',`${t.name} · 노드 ${t.nodes.length}개 · 연결 ${t.links.length}개`,[],12000);return}
 const i=S.topos.findIndex(x=>x.id===t.id);if(i>=0)S.topos[i]=t;else S.topos.push(t);fillTopoSel();switchTopo(t.id);go('map');
 toast(t.import_note?'warn':'ok','랩 가져오기 완료',`${t.name} · 노드 ${t.nodes.length}개 · 연결 ${t.links.length}개${t.import_note?' · '+t.import_note:' · 장비를 더블클릭하면 실제 콘솔이 열립니다'}`,[],t.import_note?20000:6000)}
function pnet4PasteDlg(target){
 dialog(`<h3>PNET 랩 붙여넣기로 가져오기</h3><p class="mute" style="margin:0;font-size:13px">로그인 · 캡차 없이 가져옵니다. PNET 웹에서 랩을 연 뒤 개발자 도구(F12) → Network → <b>topology</b> 요청 → <b>Response</b> 탭의 내용을 전부 복사(Ctrl+A, Ctrl+C)해서 아래에 붙여 넣으세요. 노드 이름 · 콘솔 포트 · 연결 정보만 들어 있고 비밀번호는 없습니다. 서버가 여러 대면(.50 · .51 …) 랩마다 한 번씩 가져오세요 — 각각 따로 토폴로지로 남고 위쪽 토폴로지 선택에서 바꿔 봅니다.</p>
<div class="form"><label>PNET 서버 주소 (비우면 파일의 콘솔 주소에서 자동)<input class="f" name="host" placeholder="자동 (예: http://10.0.0.51)"></label><label>토폴로지 이름 (선택)<input class="f" name="nm"></label>
<label>topology 응답 (JSON) — 붙여넣거나 파일을 고르세요<input class="f" type="file" id="p4File" accept=".json,.txt,application/json,text/plain"><textarea class="f mono" name="js" rows="7" required spellcheck="false" style="font-size:12px;margin-top:6px"></textarea></label></div><p class="err" id="eErr"></p>
<div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">가져오기</button></div>`,
 async f=>{$('#eErr').textContent='';try{const t=await api('pnet4/paste',{method:'POST',body:JSON.stringify({json:f.js.value,host:f.host.value.trim(),name:f.nm.value.trim(),target})});eveDone(t,target);return true}catch(err){$('#eErr').textContent=err.message;return false}});
 $('#p4File')?.addEventListener('change',async e=>{const fl=e.target.files[0];if(!fl)return;if(fl.size>4e6){$('#eErr').textContent='파일이 너무 큽니다 (4MB 이하)';return}$('#dlg').js.value=await fl.text()})}
async function eveAct(id,act,b){b.disabled=true;b.textContent=act==='start'?'시작 중…':'중지 중…';try{const r=await api(`eve/${encodeURIComponent(S.cur)}/${encodeURIComponent(id)}/${act}`,{method:'POST'});const n=node(id);if(n&&r.node){n.mgmt=r.node.mgmt;n.eve=r.node.eve}toast(r.ok?'ok':'warn',`PNET 노드 ${act==='start'?'시작':'중지'}`,r.message||'');}catch(err){toast('crit','PNET 노드 제어 실패',err.message)}renderDrawer()}

/* ---------------- 2단계 인증 · 강제 비밀번호 변경 ---------------- */
function secGate(j){if(j.need2fa){tfaDlg(true);return}if(j.must_change){pwDlg(true);return}boot(true)}
async function tfaDlg(forced){let me={};try{me=await api('me')}catch(e){}
 if(me.totp&&!forced){dialog(`<h3>2단계 인증 · ${esc(S.user)}</h3><p>켜져 있습니다. 남은 복구 코드 ${me.rc_left}개.</p><div class="form"><label>끄려면 비밀번호<input class="f" type="password" name="p" required autocomplete="current-password"></label><label>인증 코드<input class="f mono" name="c" inputmode="numeric" required></label></div><div class="acts"><button class="btn" type="button" data-cancel>닫기</button><button class="btn danger">2단계 인증 끄기</button></div>`,
  async f=>{try{await api('me/2fa/disable',{method:'POST',body:JSON.stringify({password:f.p.value,code:f.c.value})});toast('ok','2단계 인증','껐습니다');return true}catch(e){toast('crit','실패',e.message);return false}});return}
 let st;try{st=await api('me/2fa/setup',{method:'POST'})}catch(e){toast('crit','2단계 인증',e.message);return}
 dialog(`<h3>2단계 인증 등록${forced?' (필수)':''}</h3><p style="font-size:13px">Google Authenticator · Microsoft Authenticator 같은 인증 앱에서 <b>키 직접 입력</b>을 고르고 아래 키를 넣으세요 (시간 기반).</p>
  <p class="mono" style="font-size:15px;letter-spacing:1px;user-select:all;word-break:break-all;background:var(--bg2);padding:8px;border-radius:6px">${esc(st.secret.replace(/(.{4})/g,'$1 ').trim())}</p>
  <p class="mute" style="font-size:12px;word-break:break-all">또는 이 주소를 지원하는 앱에: <span class="mono" style="user-select:all">${esc(st.uri)}</span></p>
  <div class="form"><label>앱에 나온 6자리 코드<input class="f mono" name="c" inputmode="numeric" autocomplete="one-time-code" required></label></div><div class="acts">${forced?'':'<button class="btn" type="button" data-cancel>취소</button>'}<button class="btn pri">확인하고 켜기</button></div>`,
  async f=>{try{const r=await api('me/2fa/enable',{method:'POST',body:JSON.stringify({code:f.c.value.trim()})});
   setTimeout(()=>dialog(`<h3>복구 코드 — 지금 저장하세요</h3><p style="font-size:13px">휴대폰을 잃어버렸을 때 한 번씩 쓸 수 있습니다. 다시 볼 수 없습니다.</p><pre class="mono" style="user-select:all;font-size:14px">${r.recovery_codes.map(esc).join('\n')}</pre><div class="acts"><button class="btn pri">저장했습니다</button></div>`,()=>{if(forced)location.reload();return true},{lock:true}),0);return true}catch(e){toast('crit','2단계 인증',e.message);return false}},forced?{lock:true}:undefined)}
