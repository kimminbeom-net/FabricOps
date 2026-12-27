/* FabricOps · 업무: 캘린더(노션 양방향) · 변경 관리 · 인수인계 + 공통 도우미 */
'use strict';

/* ================= 공통 ================= */
const XLS=c=>'fabricops.x.'+c;
const X={
 async list(c){if(S.mode==='live')return api('x/'+c);return lsGet(XLS(c),[])},
 async add(c,o){if(S.mode==='live')return api('x/'+c,{method:'POST',body:JSON.stringify(o)});const L=lsGet(XLS(c),[]),it={...o,id:uid('x'),created:Date.now(),updated:Date.now(),by:S.user};if(c==='chg'){it.status=it.status||'draft';it.log=[]}L.push(it);lsSet(XLS(c),L);return it},
 async upd(c,id,o){if(S.mode==='live')return api(`x/${c}/${id}`,{method:'PUT',body:JSON.stringify(o)});const L=lsGet(XLS(c),[]),i=L.findIndex(x=>x.id===id);if(i<0)throw new Error('not found');L[i]={...L[i],...o,updated:Date.now()};lsSet(XLS(c),L);return L[i]},
 async del(c,id){if(S.mode==='live')return api(`x/${c}/${id}`,{method:'DELETE'});lsSet(XLS(c),lsGet(XLS(c),[]).filter(x=>x.id!==id))}};
let PEOPLE=null;
async function people(){if(PEOPLE)return PEOPLE;try{PEOPLE=S.mode==='live'?await api('people'):[S.user]}catch(e){PEOPLE=[S.user]}return PEOPLE}
const o2=(m,v)=>Object.entries(m).map(([k,l])=>`<option value="${esc(k)}" ${String(k)===String(v??'')?'selected':''}>${esc(l)}</option>`).join('');
const liveOnly=(what)=>`<div class="card"><p class="mute" style="margin:0">${esc(what)}은(는) 서버(start-fabricops.bat)로 실행한 실시간 모드에서 동작합니다. 지금은 데모 모드입니다.</p></div>`;
const hb=b=>{b=+b||0;const u=['B','KB','MB','GB','TB'];let i=0;while(b>=1024&&i<4){b/=1024;i++}return(i?b.toFixed(b<10?1:0):b)+' '+u[i]};
const topoOpts=v=>o2(Object.fromEntries(S.topos.map(t=>[t.id,t.name])),v);
const topoNodes=tid=>(S.topos.find(t=>t.id===tid)?.nodes||[]);
/* 장비 여러 대 고르기 */
function nodePickHTML(tid,sel=[],name='nodes'){const ns=topoNodes(tid).filter(n=>MANAGED_T.has(n.type)).sort((a,b)=>a.name.localeCompare(b.name));
 return `<div class="npick" data-np="${name}"><input class="f npq" placeholder="장비 검색 (이름 · 벤더 · 구역)" aria-label="장비 검색"><div class="npl">${ns.map(n=>`<label data-h="${esc([n.name,n.vendor,n.model,n.site].join(' ').toLowerCase())}"><input type="checkbox" value="${esc(n.id)}" ${sel.includes(n.id)?'checked':''}> <b>${esc(n.name)}</b> <small class="mute">${esc([n.vendor,n.model].filter(Boolean).join(' '))}</small></label>`).join('')||'<span class="mute">장비 없음</span>'}</div><small class="mute npc">${sel.length}대 선택</small></div>`}
function nodePickWire(root){root.querySelectorAll('.npick').forEach(p=>{const q=p.querySelector('.npq'),cnt=()=>p.querySelector('.npc').textContent=`${p.querySelectorAll('input[type=checkbox]:checked').length}대 선택`;
 q.addEventListener('input',()=>{const v=q.value.trim().toLowerCase();p.querySelectorAll('.npl label').forEach(l=>l.hidden=v&&!l.dataset.h.includes(v))});p.addEventListener('change',cnt)})}
const nodePickVal=(root,name='nodes')=>[...root.querySelectorAll(`[data-np="${name}"] input[type=checkbox]:checked`)].map(i=>i.value);
/* 날짜 */
const D0=d=>{d=new Date(d);d.setHours(0,0,0,0);return d};
const addD=(d,n)=>{d=new Date(d);d.setDate(d.getDate()+n);return d};
const ymd=d=>{d=new Date(d);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
const hm=d=>{d=new Date(d);return `${pad(d.getHours())}:${pad(d.getMinutes())}`};
const isoLocal=d=>{d=new Date(d);const o=-d.getTimezoneOffset();return `${ymd(d)}T${hm(d)}:00${o>=0?'+':'-'}${pad(Math.abs(o)/60|0)}:${pad(Math.abs(o)%60)}`};
const dtIn=s=>{if(!s)return'';const d=new Date(s);return `${ymd(d)}T${hm(d)}`};
const pd=s=>s?(String(s).length===10?new Date(s+'T00:00:00'):new Date(s)):null;
const WD=LANG==='en'?['Sun','Mon','Tue','Wed','Thu','Fri','Sat']:['일','월','화','수','목','금','토'];

/* ================= 캘린더 ================= */
const KIND={work:['작업','#2f7cf6'],maint:['점검','#12a594'],oncall:['당직','#8b5cf6'],meeting:['회의','#64748b'],change:['변경','#f08c00'],etc:['기타','#94a3b8'],contract:['계약 만료','#e5484d'],eol:['지원 종료','#d6409f']};
const CAL={view:lsGet('fabricops.calView','month'),at:D0(new Date()),items:[],chg:[],lc:[],hide:new Set(lsGet('fabricops.calHide',[])),nstate:null,loaded:0};
function occ(it,frm,to,cap=400){const s=pd(it.start);if(!s)return[];let e=pd(it.end);if(!e||e<=s)e=new Date(+s+(it.allDay?864e5:36e5));const dur=e-s,r=it.rrule||{},f=r.freq;
 if(!f)return s<to&&e>frm?[[s,e]]:[];const iv=Math.max(1,+r.interval||1),until=r.until?pd(r.until.length===10?r.until+'T23:59:59':r.until):to,out=[];let k=0;
 if(f==='weekly'&&(r.byday||[]).length){let base=addD(s,-s.getDay());while(base<=to&&base<=until&&k++<cap*4){for(const d of[...r.byday].sort()){const x=addD(base,+d);x.setHours(s.getHours(),s.getMinutes(),0,0);if(x>=s&&x<=until&&x<to&&+x+dur>frm)out.push([x,new Date(+x+dur)])}base=addD(base,7*iv)}return out.slice(0,cap)}
 let cur=new Date(s);while(cur<=to&&cur<=until&&k++<cap*4){if(+cur+dur>frm&&cur<to)out.push([new Date(cur),new Date(+cur+dur)]);
  if(f==='daily')cur=addD(cur,iv);else if(f==='weekly')cur=addD(cur,7*iv);else if(f==='monthly'){const n=new Date(cur);n.setDate(1);n.setMonth(n.getMonth()+iv);n.setDate(Math.min(s.getDate(),new Date(n.getFullYear(),n.getMonth()+1,0).getDate()));cur=n}else if(f==='yearly'){cur=new Date(cur);cur.setFullYear(cur.getFullYear()+iv)}else break}
 return out.slice(0,cap)}
async function calLoad(){try{[CAL.items,CAL.chg,CAL.lc]=await Promise.all([X.list('cal'),X.list('chg'),X.list('lc')])}catch(e){toast('crit','캘린더를 불러오지 못했습니다',e.message)}
 if(S.mode==='live'&&can('settings')){try{CAL.nstate=await api('notion/config')}catch(e){CAL.nstate=null}}CAL.loaded=Date.now()}
function calRange(){const a=CAL.at;if(CAL.view==='month'){const f=new Date(a.getFullYear(),a.getMonth(),1);const s=addD(f,-f.getDay());return[s,addD(s,42)]}
 if(CAL.view==='week'){const s=addD(a,-a.getDay());return[s,addD(s,7)]}if(CAL.view==='day')return[a,addD(a,1)];return[D0(new Date()),addD(D0(new Date()),62)]}
function calEvents(frm,to){const out=[];
 for(const it of CAL.items)for(const[s,e]of occ(it,frm,to))out.push({src:'cal',it,s,e,kind:it.kind||'etc',title:it.title,allDay:!!it.allDay,rep:!!it.rrule?.freq});
 for(const c of CAL.chg){if(!c.win_start||['cancelled','rejected'].includes(c.status))continue;const s=pd(c.win_start),e=pd(c.win_end)||new Date(+s+36e5);if(s<to&&e>frm)out.push({src:'chg',it:c,s,e,kind:'change',title:`[${CHG_ST[c.status]?.[0]||c.status}] ${c.title}`,allDay:false})}
 for(const t of S.topos)for(const n of t.nodes||[]){if(n.support_end){const s=pd(String(n.support_end).slice(0,10));if(s&&s>=frm&&s<to)out.push({src:'auto',kind:'contract',title:`계약 만료 · ${n.name}`,s,e:addD(s,1),allDay:true,node:n,tid:t.id})}
  const lc=CAL.lc.find(x=>x.model&&(()=>{try{return new RegExp(x.model,'i').test(n.model||'')}catch(e){return false}})()&&(!x.vendor||(n.vendor||'').toLowerCase().includes(x.vendor.toLowerCase())));
  if(lc?.eol){const s=pd(lc.eol);if(s&&s>=frm&&s<to)out.push({src:'auto',kind:'eol',title:`지원 종료 · ${n.name} (${n.model})`,s,e:addD(s,1),allDay:true,node:n,tid:t.id})}}
 return out.filter(x=>!CAL.hide.has(x.kind)).sort((a,b)=>a.s-b.s||b.allDay-a.allDay)}
const evColor=k=>KIND[k]?.[1]||'#94a3b8';
async function renderCalendar(force){const el=$('#v-calendar');if(force||!CAL.loaded||Date.now()-CAL.loaded>30000)await calLoad();
 const[frm,to]=calRange(),evs=calEvents(frm,to),a=CAL.at;
 const title=LANG==='en'&&CAL.view!=='list'?(CAL.view==='month'?a.toLocaleDateString('en-US',{year:'numeric',month:'long'}):CAL.view==='week'?`${ymd(frm).slice(5).replace('-','/')} – ${ymd(addD(to,-1)).slice(5).replace('-','/')}`:a.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})):CAL.view==='month'?`${a.getFullYear()}년 ${a.getMonth()+1}월`:CAL.view==='week'?`${ymd(frm).slice(5).replace('-','/')} – ${ymd(addD(to,-1)).slice(5).replace('-','/')}`:CAL.view==='day'?`${a.getMonth()+1}월 ${a.getDate()}일 (${WD[a.getDay()]})`:'다가오는 일정';
 const ns=CAL.nstate;const nchip=S.mode!=='live'?'':ns?.enabled?`<span class="chip ${ns.state?.err?'bad':'ok'}" title="${esc(ns.state?.err||'')}">노션 ${ns.state?.err?'오류':'연동'}${ns.state?.last?' · '+hm(ns.state.last):''}</span><button class="btn sm" type="button" data-cal="nsync">지금 동기화</button>`:can('settings')?`<button class="btn sm" type="button" data-cal="nset">노션 연동 설정</button>`:'';
 el.innerHTML=`<div class="vh"><h2>캘린더<small>작업 · 점검 · 당직 · 변경 일정 — 장비를 지정한 작업 일정은 그 시간 동안 자동으로 점검 모드(알람 억제)</small></h2>${nchip}<button class="btn pri" type="button" data-cal="new">일정 추가</button></div>
<div class="calbar"><div class="seg">${(LANG==='en'?[['month','Month'],['week','Week'],['day','Day'],['list','List']]:[['month','월'],['week','주'],['day','일'],['list','목록']]).map(([k,l])=>`<button type="button" data-cv="${k}" class="${CAL.view===k?'on':''}">${l}</button>`).join('')}</div>
 ${CAL.view!=='list'?`<button class="btn sm" type="button" data-cal="prev" aria-label="이전">‹</button><button class="btn sm" type="button" data-cal="today">오늘</button><button class="btn sm" type="button" data-cal="next" aria-label="다음">›</button>`:''}<b class="calt">${esc(title)}</b><span class="sp"></span>
 <div class="calf">${Object.entries(KIND).map(([k,[l,c]])=>`<label><input type="checkbox" data-ck="${k}" ${CAL.hide.has(k)?'':'checked'}><i style="background:${c}"></i>${l}</label>`).join('')}</div></div>
<div class="card calc" id="calBody">${CAL.view==='month'?calMonth(frm,evs):CAL.view==='list'?calList(evs):calTime(frm,to,evs)}</div>`;
 if(CAL.view==='week'||CAL.view==='day'){const sc=el.querySelector('.ctg-scroll');if(sc){const hs=evs.filter(x=>!(x.allDay||x.e-x.s>=864e5)).map(x=>x.s<frm?0:x.s.getHours());if(Date.now()>=frm&&Date.now()<to)hs.push(new Date().getHours()-1);sc.scrollTop=Math.max(0,Math.min(7,...hs))*CALH}}
 calWire(el)}
const evKey=x=>x.src==='cal'?`cal:${x.it.id}:${+x.s}`:x.src==='chg'?`chg:${x.it.id}`:'';
function calMonth(frm,evs){const today=ymd(new Date()),m=CAL.at.getMonth();let h=`<div class="cmg">${WD.map((w,i)=>`<div class="cmh ${i===0?'sun':i===6?'sat':''}">${w}</div>`).join('')}`;
 for(let i=0;i<42;i++){const d=addD(frm,i),dn=addD(d,1),ds=ymd(d),L=evs.filter(x=>x.s<dn&&x.e>d);
  h+=`<div class="cmd ${d.getMonth()!==m?'out':''} ${ds===today?'tod':''}" data-day="${ds}"><div class="cmn">${d.getDate()}</div>${L.slice(0,4).map(x=>`<div class="cev ${x.allDay||x.e-x.s>=864e5?'blk':''}" style="--c:${evColor(x.kind)}" data-ev="${esc(evKey(x))}" ${x.src==='cal'?'draggable="true"':''} title="${esc(x.title)}">${x.allDay||x.e-x.s>=864e5?'':`<i>${hm(x.s)}</i>`}${x.rep?'↻ ':''}${esc(x.title)}</div>`).join('')}${L.length>4?`<button class="cmore" type="button" data-dayv="${ds}">+${L.length-4}개</button>`:''}</div>`}
 return h+'</div>'}
const CALH=44;
function calTime(frm,to,evs){const days=Math.round((to-frm)/864e5),today=ymd(new Date());const cols=[...Array(days)].map((_,i)=>addD(frm,i));
 const all=evs.filter(x=>x.allDay||x.e-x.s>=864e5);
 let h=`<div class="ctg" style="--n:${days}"><div class="ctg-h"><div></div>${cols.map(d=>`<div class="${ymd(d)===today?'tod':''}" data-dayv="${ymd(d)}"><small>${WD[d.getDay()]}</small><b>${d.getDate()}</b></div>`).join('')}</div>
 <div class="ctg-a"><div class="mute">종일</div>${cols.map(d=>`<div data-day="${ymd(d)}">${all.filter(x=>x.s<addD(d,1)&&x.e>d).map(x=>`<div class="cev blk" style="--c:${evColor(x.kind)}" data-ev="${esc(evKey(x))}">${esc(x.title)}</div>`).join('')}</div>`).join('')}</div>
 <div class="ctg-scroll"><div class="ctg-b" style="height:${24*CALH}px"><div class="ctg-hr">${[...Array(24)].map((_,i)=>`<div style="top:${i*CALH}px">${pad(i)}:00</div>`).join('')}</div>`;
 cols.forEach((d,ci)=>{const L=evs.filter(x=>!(x.allDay||x.e-x.s>=864e5)&&x.s<addD(d,1)&&x.e>d);const lanes=[];
  const pos=L.map(x=>{const s=Math.max(+x.s,+d),e=Math.min(+x.e,+addD(d,1));let l=0;while(lanes[l]&&lanes[l]>s)l++;lanes[l]=e;return{x,s,e,l}});const nl=Math.max(1,lanes.length);
  h+=`<div class="ctg-c ${ymd(d)===today?'tod':''}" data-col="${ymd(d)}" style="left:calc(52px + (100% - 52px) * ${ci} / ${days});width:calc((100% - 52px) / ${days})">${[...Array(48)].map((_,i)=>`<div class="ctg-s" data-slot="${i}" style="top:${i*CALH/2}px;height:${CALH/2}px"></div>`).join('')}
   ${pos.map(p=>{const top=(p.s-d)/36e5*CALH,ht=Math.max(18,(p.e-p.s)/36e5*CALH-2);return`<div class="cev tev" style="--c:${evColor(p.x.kind)};top:${top}px;height:${ht}px;left:${p.l*100/nl}%;width:${100/nl}%" data-ev="${esc(evKey(p.x))}" title="${esc(p.x.title)}"><i>${hm(p.x.s)}–${hm(p.x.e)}</i><b>${p.x.rep?'↻ ':''}${esc(p.x.title)}</b>${p.x.src==='cal'&&!p.x.rep?'<span class="rz" data-rz="1"></span>':''}</div>`}).join('')}
   ${ymd(d)===today?`<div class="nowl" style="top:${(Date.now()-d)/36e5*CALH}px"></div>`:''}</div>`});
 return h+'</div></div></div>'}
function calList(evs){if(!evs.length)return'<p class="mute" style="margin:0">앞으로 두 달 동안 일정이 없습니다.</p>';const g={};for(const x of evs)(g[ymd(x.s)]=g[ymd(x.s)]||[]).push(x);
 return Object.entries(g).map(([d,L])=>{const dd=pd(d);return`<div class="cl-d"><div class="cl-h"><b>${dd.getMonth()+1}월 ${dd.getDate()}일</b> <small class="mute">${WD[dd.getDay()]}요일</small></div>${L.map(x=>`<div class="cl-r" data-ev="${esc(evKey(x))}"><i style="background:${evColor(x.kind)}"></i><span class="mono">${x.allDay?'종일':hm(x.s)+'–'+hm(x.e)}</span><span>${esc(KIND[x.kind]?.[0]||'')}</span><b>${x.rep?'↻ ':''}${esc(x.title)}</b><small class="mute">${esc(x.it?.person||'')}${x.it?.nodes?.length?' · 장비 '+x.it.nodes.length+'대':''}</small></div>`).join('')}</div>`}).join('')}
function evFind(key){const[t,id,ts]=key.split(':');if(t==='cal'){const it=CAL.items.find(x=>x.id===id);return it?{src:'cal',it,occ:+ts}:null}if(t==='chg'){const it=CAL.chg.find(x=>x.id===id);return it?{src:'chg',it}:null}return null}
function calWire(el){
 el.onclick=async e=>{if(Date.now()-(CAL.dragT||0)<400)return;const b=e.target.closest('button,[data-ev],[data-dayv],.cmd,.ctg-s');if(!b)return;
  if(b.dataset.cv){CAL.view=b.dataset.cv;lsSet('fabricops.calView',CAL.view);return renderCalendar()}
  const c=b.dataset.cal;if(c){const st={month:[1,0],week:[0,7],day:[0,1]}[CAL.view]||[0,0];
   if(c==='prev'||c==='next'){const k=c==='prev'?-1:1;CAL.at=st[0]?new Date(CAL.at.getFullYear(),CAL.at.getMonth()+k,1):addD(CAL.at,k*st[1]);return renderCalendar()}
   if(c==='today'){CAL.at=D0(new Date());return renderCalendar()}if(c==='new')return calEdit({start:isoLocal(new Date(Math.ceil(Date.now()/36e5)*36e5))});
   if(c==='nset')return go('settings');if(c==='nsync'){b.disabled=true;try{const r=await api('notion/sync',{method:'POST'});toast('ok','노션 동기화',r.busy?'이미 진행 중':`가져옴 ${r.pulled} · 보냄 ${r.pushed}`);renderCalendar(true)}catch(err){toast('crit','노션 동기화 실패',err.message)}finally{b.disabled=false}return}}
  if(b.dataset.dayv){CAL.at=pd(b.dataset.dayv);CAL.view='day';return renderCalendar()}
  if(b.dataset.ev){const f=evFind(b.dataset.ev);if(!f){const x=calEvents(...calRange()).find(y=>evKey(y)===b.dataset.ev);if(x?.node){go('map');setTimeout(()=>{selectOnly(x.node.id);focusNode(x.node.id,true)},80)}return}
   if(f.src==='chg')return chgOpen(f.it.id);return calEdit(f.it)}
  if(b.classList.contains('ctg-s')){const col=b.closest('[data-col]').dataset.col,s=new Date(pd(col).getTime()+(+b.dataset.slot)*18e5);return calEdit({start:isoLocal(s),end:isoLocal(new Date(+s+36e5))})}
  if(b.classList.contains('cmd')&&e.detail===2){const s=pd(b.dataset.day);s.setHours(9);return calEdit({start:isoLocal(s),end:isoLocal(new Date(+s+36e5))})}};
 el.onchange=e=>{const k=e.target.dataset.ck;if(k){e.target.checked?CAL.hide.delete(k):CAL.hide.add(k);lsSet('fabricops.calHide',[...CAL.hide]);renderCalendar()}};
 /* 월 보기: 끌어서 날짜 옮기기 */
 el.ondragstart=e=>{const k=e.target.closest('[data-ev]')?.dataset.ev;if(k){e.dataTransfer.setData('text/plain',k);e.dataTransfer.effectAllowed='move'}};
 el.ondragover=e=>{if(e.target.closest('[data-day]')){e.preventDefault();e.target.closest('[data-day]').classList.add('dov')}};
 el.ondragleave=e=>e.target.closest('[data-day]')?.classList.remove('dov');
 el.ondrop=async e=>{const cell=e.target.closest('[data-day]');if(!cell)return;e.preventDefault();cell.classList.remove('dov');const f=evFind(e.dataTransfer.getData('text/plain'));if(!f||f.src!=='cal')return;
  const occS=new Date(f.occ),delta=D0(pd(cell.dataset.day))-D0(occS);if(!delta)return;await calShift(f.it,delta,0)};
 /* 주 · 일 보기: 끌어서 시간 옮기기 · 아래쪽 끌어서 길이 바꾸기 (15분 단위) */
 el.querySelectorAll('.tev').forEach(ev=>ev.onpointerdown=pe=>{if(pe.button!==0)return;const f=evFind(ev.dataset.ev);if(!f||f.src!=='cal'||f.it.rrule?.freq)return;
  const rz=!!pe.target.dataset.rz,y0=pe.clientY,x0=pe.clientX,top0=ev.offsetTop,h0=ev.offsetHeight,cols=[...el.querySelectorAll('[data-col]')],c0=cols.indexOf(ev.closest('[data-col]'));let moved=false,dy=0,dc=0;
  ev.setPointerCapture(pe.pointerId);
  ev.onpointermove=m=>{dy=Math.round((m.clientY-y0)/(CALH/4))*(CALH/4);const cw=cols[0].offsetWidth;dc=rz?0:Math.round((m.clientX-x0)/cw);if(Math.abs(dy)>2||dc)moved=true;
   if(rz)ev.style.height=Math.max(CALH/4,h0+dy)+'px';else{ev.style.top=top0+dy+'px';ev.style.transform=`translateX(${dc*100}%)`}};
  ev.onpointerup=async()=>{ev.onpointermove=ev.onpointerup=null;if(!moved)return;CAL.dragT=Date.now();const ms=dy/CALH*36e5;if(rz)await calShift(f.it,0,ms);else await calShift(f.it,ms+Math.max(-c0,Math.min(cols.length-1-c0,dc))*864e5,0)};
  pe.stopPropagation()})}
async function calShift(it,dStart,dEnd){const s=pd(it.start),e=pd(it.end)||new Date(+s+36e5);const ns=new Date(+s+dStart),ne=new Date(+e+dStart+dEnd);if(ne<=ns)return;
 const o=it.allDay?{start:ymd(ns),end:ymd(ne)}:{start:isoLocal(ns),end:isoLocal(ne)};try{await X.upd('cal',it.id,o);toast('ok','일정 변경',`${it.title} → ${it.allDay?ymd(ns):mdhm(ns)}`);await renderCalendar(true)}catch(err){toast('crit','일정 변경 실패',err.message)}}
async function calEdit(it){const isNew=!it.id,ppl=await people(),tid=it.tid||S.cur;const r=it.rrule||{};
 const allDay=!!it.allDay;const s=pd(it.start)||new Date(),e=pd(it.end)||new Date(+s+36e5);
 dialog(`<h3>${isNew?'일정 추가':'일정'}</h3>${it.notion_id?'<p class="mute" style="margin:-6px 0 8px;font-size:12.5px">노션과 연동된 일정 — 여기서 고치면 노션에도 반영됩니다</p>':''}<div class="form calf2">
 <label>제목<input class="f" name="title" required value="${esc(it.title||'')}" placeholder="예: 코어 스위치 IOS 업그레이드"></label>
 <div class="two"><label>종류<select class="f" name="kind">${o2(Object.fromEntries(Object.entries(KIND).filter(([k])=>!['change','contract','eol'].includes(k)).map(([k,[l]])=>[k,l])),it.kind||'work')}</select></label>
  <label>담당 · 당직자<input class="f" name="person" list="ppl" value="${esc(it.person||'')}" placeholder="사용자 이름"><datalist id="ppl">${ppl.map(p=>`<option value="${esc(p)}">`).join('')}</datalist></label></div>
 <label class="ck"><input type="checkbox" name="allDay" ${allDay?'checked':''}> 종일</label>
 <div class="two"><label>시작<input class="f" name="start" type="${allDay?'date':'datetime-local'}" required value="${allDay?ymd(s):dtIn(s)}"></label><label>끝<input class="f" name="end" type="${allDay?'date':'datetime-local'}" value="${allDay?ymd(addD(e,-1)):dtIn(e)}"></label></div>
 <div class="two"><label>반복<select class="f" name="freq">${o2({'':'반복 안 함',daily:'매일',weekly:'매주',monthly:'매월',yearly:'매년'},r.freq||'')}</select></label><label>반복 끝 (비우면 계속)<input class="f" name="until" type="date" value="${esc((r.until||'').slice(0,10))}"></label></div>
 <div class="wkd" ${r.freq==='weekly'?'':'hidden'}>${WD.map((w,i)=>`<label><input type="checkbox" name="byday" value="${i}" ${(r.byday||[]).map(Number).includes(i)?'checked':''}>${w}</label>`).join('')}<small class="mute">비우면 시작한 요일</small></div>
 <label>관제 토폴로지<select class="f" name="tid">${topoOpts(tid)}</select></label>
 <label>대상 장비</label><div data-npw>${nodePickHTML(tid,it.nodes||[])}</div>
 <label class="ck"><input type="checkbox" name="maint" ${it.maint!==false&&(isNew||it.maint)?'checked':''}> 이 시간 동안 대상 장비를 점검 모드로 (알람 · 외부 알림 끔)</label>
 <label>메모<textarea class="f" name="desc" rows="3">${esc(it.desc||'')}</textarea></label></div>
 <div class="acts">${isNew?'':'<button class="btn danger" type="button" data-del>삭제</button>'}<span class="sp"></span><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">${isNew?'추가':'저장'}</button></div>`,
 async f=>{const ad=f.allDay.checked;const st=f.start.value,en=f.end.value;if(!st)return false;
  let start,end;if(ad){start=st.slice(0,10);end=ymd(addD(pd(en?en.slice(0,10):start),1))}else{start=isoLocal(new Date(st));end=en?isoLocal(new Date(en)):isoLocal(new Date(+new Date(st)+36e5))}
  if(pd(end)<=pd(start)){toast('warn','일정','끝이 시작보다 빠릅니다');return false}
  const freq=f.freq.value,byday=[...f.querySelectorAll('[name=byday]:checked')].map(i=>+i.value);
  const o={title:f.title.value.trim(),kind:f.kind.value,person:f.person.value.trim(),allDay:ad,start,end,rrule:freq?{freq,until:f.until.value||'',byday:freq==='weekly'?byday:[]}:null,tid:f.tid.value,nodes:nodePickVal(f),maint:f.maint.checked,desc:f.desc.value};
  try{isNew?await X.add('cal',o):await X.upd('cal',it.id,o);toast('ok',isNew?'일정 추가':'일정 저장',o.title+(o.maint&&o.nodes.length?` · 장비 ${o.nodes.length}대 점검 모드 예약`:''));renderCalendar(true)}catch(err){toast('crit','저장 실패',err.message);return false}});
 const f=$('#dlg');nodePickWire(f);
 f.allDay.onchange=()=>{const ad=f.allDay.checked;for(const n of['start','end']){const v=f[n].value;f[n].type=ad?'date':'datetime-local';f[n].value=ad?v.slice(0,10):(v.length===10?v+'T09:00':v)}};
 f.freq.onchange=()=>f.querySelector('.wkd').hidden=f.freq.value!=='weekly';
 f.tid.onchange=()=>{f.querySelector('[data-npw]').innerHTML=nodePickHTML(f.tid.value,[]);nodePickWire(f)};
 f.querySelector('[data-del]')?.addEventListener('click',async()=>{if(!confirm(`'${it.title}' 일정을 지울까요?${it.rrule?.freq?' (반복 일정 전체)':''}${it.notion_id?' 노션에서도 지워집니다.':''}`))return;try{await X.del('cal',it.id);closeDialog();toast('ok','일정 삭제',it.title);renderCalendar(true)}catch(err){toast('crit','삭제 실패',err.message)}})}

/* ================= 변경 관리 ================= */
const CHG_ST={draft:['작성 중',''],review:['승인 대기','warn'],approved:['승인됨','info'],running:['실행 중','info'],done:['완료','ok'],failed:['실패','bad'],rolledback:['롤백됨','warn'],rejected:['반려','bad'],cancelled:['취소','']};
const RISK={low:['낮음','ok'],mid:['보통','warn'],high:['높음','bad']};
const CHG={f:'open',items:[]};
async function renderChanges(){const el=$('#v-changes');try{CHG.items=await X.list('chg')}catch(e){CHG.items=[]}
 const open=x=>!['done','cancelled','rolledback','rejected'].includes(x.status);const L=CHG.items.filter(x=>CHG.f==='all'||(CHG.f==='open'?open(x):x.status===CHG.f)).sort((a,b)=>(b.win_start||'').localeCompare(a.win_start||'')||b.created-a.created);
 const cnt=k=>CHG.items.filter(x=>x.status===k).length;
 el.innerHTML=`<div class="vh"><h2>변경 관리<small>작업계획서 작성 → 승인 → 작업 시간에 실행(사전 · 사후 백업 자동) → 검증 · 필요하면 롤백</small></h2><button class="btn pri" type="button" id="chgNew">변경 요청 작성</button></div>
 <div class="kpis kp4">${[['review','승인 대기'],['approved','실행 대기'],['failed','실패'],['done','완료']].map(([k,l])=>`<button class="kpi" type="button" data-cf="${k}"><small>${l}</small><strong>${cnt(k)}</strong></button>`).join('')}</div>
 <div class="filters"><div class="seg">${[['open','진행 중'],['all','전체'],['review','승인 대기'],['done','완료']].map(([k,l])=>`<button type="button" data-cf="${k}" class="${CHG.f===k?'on':''}">${l}</button>`).join('')}</div></div>
 <div class="card" style="padding:0"><div class="scroll"><table class="stack"><thead><tr><th>제목</th><th>상태</th><th>위험도</th><th>작업 시간</th><th>장비</th><th>작성 · 승인</th></tr></thead><tbody>
 ${L.map(x=>`<tr class="click" data-chg="${esc(x.id)}"><td><b>${esc(x.title)}</b>${x.desc?`<div class="mute" style="font-size:12.5px">${esc(x.desc.slice(0,80))}</div>`:''}</td><td><span class="chip ${CHG_ST[x.status]?.[1]||''}">${CHG_ST[x.status]?.[0]||x.status}</span></td><td><span class="chip ${(RISK[x.risk]||RISK.mid)[1]}">${(RISK[x.risk]||RISK.mid)[0]}</span></td><td class="mono" style="font-size:12.5px">${x.win_start?mdhm(x.win_start)+' – '+(x.win_end?hm(x.win_end):''):'—'}</td><td>${(x.nodes||[]).length}대</td><td style="font-size:13px">${esc(x.by||'')}${x.approver?` · <span class="mute">승인 ${esc(x.approver)}</span>`:''}</td></tr>`).join('')||'<tr><td colspan="6" class="empty-s">변경 요청이 없습니다</td></tr>'}</tbody></table></div></div>`;
 el.onclick=e=>{const b=e.target.closest('[data-cf],[data-chg],#chgNew');if(!b)return;if(b.dataset.cf){CHG.f=b.dataset.cf;return renderChanges()}if(b.id==='chgNew')return chgEdit({});chgOpen(b.dataset.chg)}}
async function chgOpen(id){let x=CHG.items.find(y=>y.id===id)||CAL.chg.find(y=>y.id===id);try{x=(await X.list('chg')).find(y=>y.id===id)||x}catch(e){}if(!x)return;
 if(['draft','rejected'].includes(x.status))return chgEdit(x);
 const t=S.topos.find(z=>z.id===x.tid),nm=id=>t?.nodes.find(n=>n.id===id)?.name||id;const runs=x.runs||[];
 const btn=(a,l,cls='')=>`<button class="btn ${cls}" type="button" data-ca="${a}">${l}</button>`;
 const acts=[x.status==='review'&&can('settings')?btn('approve','승인','pri')+btn('reject','반려','danger'):'',x.status==='review'&&!can('settings')?'<span class="mute">관리자 승인을 기다리는 중</span>':'',
  x.status==='approved'&&can('ping')?btn('run','지금 실행','pri'):'',['done','failed'].includes(x.status)&&(x.rollback||'').trim()&&can('ping')?btn('rollback','롤백 실행','danger'):'',
  ['review','approved'].includes(x.status)&&can('ping')?btn('cancel','변경 취소'):''].join('');
 dialog(`<h3>${esc(x.title)} <span class="chip ${CHG_ST[x.status]?.[1]||''}">${CHG_ST[x.status]?.[0]||x.status}</span></h3>
 <dl class="kv"><dt>작업 시간</dt><dd class="mono">${x.win_start?mdhm(x.win_start)+' – '+mdhm(x.win_end||x.win_start):'—'}${x.enforce_window?' (시간 창 밖 실행 금지)':''}</dd><dt>위험도</dt><dd>${(RISK[x.risk]||RISK.mid)[0]}</dd><dt>대상</dt><dd>${(x.nodes||[]).map(nm).map(esc).join(', ')}</dd><dt>작성 · 승인</dt><dd>${esc(x.by)}${x.approver?' · '+esc(x.approver):''}</dd>${x.safe||x.snap?`<dt>안전 장치</dt><dd>${[x.safe?`접속이 끊기면 ${x.safe}분 뒤 되돌림`:'',x.snap?'작업 전후 자동 비교':''].filter(Boolean).join(' · ')}</dd>`:''}</dl>
 ${x.danger?.length?`<div class="dang"><b>되돌리기 어려운 명령</b>${x.danger.map(d=>`<div><code>${esc(d.cmd)}</code> ${esc(d.why)}</div>`).join('')}</div>`:''}
 ${x.desc?`<p style="white-space:pre-wrap;margin:8px 0">${esc(x.desc)}</p>`:''}
 <details ${runs.length?'':'open'}><summary>적용 명령 · 롤백 · 검증</summary><div class="two"><div><small class="mute">적용</small><pre class="pre">${esc(x.cmds||'')}</pre></div><div><small class="mute">롤백</small><pre class="pre">${esc(x.rollback||'(없음)')}</pre></div></div>${x.verify?`<small class="mute">검증 명령${x.expect?' · 기대 결과 /'+esc(x.expect)+'/':''}</small><pre class="pre">${esc(x.verify)}</pre>`:''}</details>
 ${runs.slice().reverse().map(r=>`<div class="runb"><b>${r.action==='run'?'실행':'롤백'} ${mdhm(r.t)} · ${esc(r.by)}</b> <span class="chip ${r.ok?'ok':'bad'}">${r.ok?'성공':'실패'}</span>${r.snap?` <button class="btn sm" type="button" data-sdiff="${esc(r.snap.a)}|${esc(r.snap.b)}">작업 전후 비교${r.snap.tot?.bad?` · 문제로 보임 ${r.snap.tot.bad}`:r.snap.tot?.check?` · 확인 ${r.snap.tot.check}`:' · 이상 없음'}</button>`:''}${Object.values(r.results||{}).map(n=>`<details><summary><b>${esc(n.node)}</b> <span class="chip ${n.ok?'ok':'bad'}">${n.ok?'성공':'실패'}</span> ${n.steps.map(st=>`<span class="chip ${st.ok?'':'bad'}">${esc(st.step)}</span>`).join(' ')}</summary>${n.steps.map(st=>`<div><small class="mute">${esc(st.step)}</small><pre class="pre">${esc(st.out)}</pre></div>`).join('')}</details>`).join('')}</div>`).join('')}
 <details><summary>기록 ${(x.log||[]).length}건</summary><ul class="tl">${(x.log||[]).map(l=>`<li><span class="mono">${mdhm(l.t)}</span> ${esc(l.by)} · ${esc(l.what)}${l.note?' — '+esc(l.note):''}</li>`).join('')}</ul></details>
 <div class="acts">${acts}<span class="sp"></span><button class="btn" type="button" data-cancel>닫기</button></div>`,()=>true,{cls:'wide'});
 $('#dlg').querySelectorAll('[data-sdiff]').forEach(b=>b.onclick=async()=>{const[p,q]=b.dataset.sdiff.split('|');try{const d=await snapDiff(p,q,x.tid);dialog(`${diffOut(d)}<div class="acts"><button class="btn" type="button" id="sdBk">돌아가기</button></div>`,()=>true,{cls:'wide'});$('#sdBk').onclick=()=>chgOpen(x.id)}catch(e){toast('crit','비교 실패',e.message)}});
 $('#dlg').querySelectorAll('[data-ca]').forEach(b=>b.onclick=async()=>{const a=b.dataset.ca;let note='';
  if(a==='reject'){note=prompt('반려 사유');if(note==null)return}if(a==='run'&&!confirm(`'${x.title}' 을(를) 대상 장비 ${(x.nodes||[]).length}대에 지금 적용합니다.\n사전 백업 → 적용 → 검증 → 사후 백업 순서로 진행합니다.${x.safe?`\n확인되지 않으면 ${x.safe}분 뒤 장비가 이전 설정으로 돌아갑니다. IOS 장비는 재시작합니다.`:''}`))return;if(a==='rollback'&&!confirm('롤백 명령을 지금 적용합니다.'))return;
  if(S.mode!=='live'){toast('warn','데모 모드','승인 · 실행은 서버(실시간 모드)에서 동작합니다');return}
  b.disabled=true;b.textContent=a==='run'||a==='rollback'?'실행 중…':'처리 중…';try{await dangerApi(`changes/${x.id}/${a}`,{note});closeDialog();toast('ok','변경 관리',{approve:'승인',reject:'반려',run:'실행 완료',rollback:'롤백 완료',cancel:'취소'}[a]);renderChanges();chgOpen(x.id)}catch(err){toast('crit','처리 실패',err.message);b.disabled=false}})}
/* 되돌리기 어려운 명령이면 서버가 428 로 되묻고, 확인하면 다시 보냄 */
async function dangerApi(p,b){try{return await api(p,{method:'POST',body:JSON.stringify(b)})}catch(e){if(e.status!==428)throw e;if(!confirm(e.message+'\n\n그래도 진행할까요?'))throw new Error('취소했습니다');return api(p,{method:'POST',body:JSON.stringify({...b,danger_ok:true})})}}
function chgEdit(x){const isNew=!x.id,tid=x.tid||S.cur;const s=x.win_start?pd(x.win_start):new Date(Math.ceil(Date.now()/36e5)*36e5+864e5);
 dialog(`<h3>${isNew?'변경 요청 작성':'변경 요청 수정'}${x.status==='rejected'?' <span class="chip bad">반려됨</span>':''}</h3><div class="form">
 <label>제목<input class="f" name="title" required value="${esc(x.title||'')}" placeholder="예: 본사 코어 OSPF cost 조정"></label>
 <label>목적 · 영향 · 작업 내용<textarea class="f" name="desc" rows="3">${esc(x.desc||'')}</textarea></label>
 <div class="two"><label>작업 시작<input class="f" type="datetime-local" name="ws" value="${dtIn(s)}"></label><label>작업 끝<input class="f" type="datetime-local" name="we" value="${dtIn(x.win_end||new Date(+s+72e5))}"></label></div>
 <div class="two"><label>위험도<select class="f" name="risk">${o2({low:'낮음',mid:'보통',high:'높음'},x.risk||'mid')}</select></label><label>관제 토폴로지<select class="f" name="tid">${topoOpts(tid)}</select></label></div>
 <label>대상 장비</label><div data-npw>${nodePickHTML(tid,x.nodes||[])}</div>
 <label>적용 명령 (설정 모드 진입 · 저장 명령은 장비 종류에 맞게 자동으로 붙음)<textarea class="f mono" name="cmds" rows="6" placeholder="router ospf 1\n interface GigabitEthernet1/0/1\n ip ospf cost 50">${esc(x.cmds||'')}</textarea></label>
 <label>롤백 명령<textarea class="f mono" name="rollback" rows="4" placeholder="interface GigabitEthernet1/0/1\n no ip ospf cost">${esc(x.rollback||'')}</textarea></label>
 <div class="two"><label>검증 명령 (조회)<textarea class="f mono" name="verify" rows="2" placeholder="show ip ospf interface brief">${esc(x.verify||'')}</textarea></label><label>검증 결과에 있어야 할 내용 (정규식, 선택)<input class="f mono" name="expect" value="${esc(x.expect||'')}" placeholder="FULL"></label></div>
 <div class="optb"><label class="ck"><input type="checkbox" name="snap" ${(isNew||x.snap)?'checked':''}> 작업 전후 자동 비교 <small class="mute">인터페이스 · 이웃 · 라우팅 상태를 저장해 달라진 점을 보여 줍니다</small></label>
 <label class="ck"><input type="checkbox" name="safe" ${x.safe?'checked':''}> 접속이 끊기면 자동으로 되돌리기 <small class="mute">IOS 는 재시작 예약(reload in), Junos 는 commit confirmed 를 씁니다</small></label>
 <label id="sfM">되돌릴 때까지 <select class="f" name="safem" style="width:auto">${o2({5:'5분',10:'10분',15:'15분',30:'30분'},x.safe||10)}</select><small class="warnl">IOS 장비는 이 시간 안에 확인되지 않으면 재시작합니다. 통신이 잠시 끊겨도 되는 시간에만 쓰세요.</small></label></div>
 <label class="ck"><input type="checkbox" name="maint" ${x.maint!==false?'checked':''}> 승인되면 작업 시간 동안 대상 장비 점검 모드 (알람 억제)</label>
 <label class="ck"><input type="checkbox" name="enf" ${x.enforce_window?'checked':''}> 작업 시간 창 밖에서는 실행 못 하게</label>
 <label class="ck"><input type="checkbox" name="raw" ${x.raw?'checked':''}> 설정 모드 자동 진입 · 저장 없이 입력한 그대로 보내기</label></div>
 <div class="acts">${isNew?'':'<button class="btn danger" type="button" data-del>삭제</button>'}<span class="sp"></span><button class="btn" type="button" data-cancel>취소</button><button class="btn" type="submit" name="act" value="save">저장</button><button class="btn pri" type="submit" name="act" value="submit">저장 후 승인 요청</button></div>`,
 async f=>{const act=f.dataset.act||'save';const o={title:f.title.value.trim(),desc:f.desc.value,win_start:f.ws.value?isoLocal(new Date(f.ws.value)):'',win_end:f.we.value?isoLocal(new Date(f.we.value)):'',risk:f.risk.value,tid:f.tid.value,nodes:nodePickVal(f),cmds:f.cmds.value,rollback:f.rollback.value,verify:f.verify.value,expect:f.expect.value,maint:f.maint.checked,enforce_window:f.enf.checked,raw:f.raw.checked,snap:f.snap.checked,safe:f.safe.checked?+f.safem.value:0};
  if(o.safe&&o.raw){toast('warn','변경 관리','[입력한 그대로 보내기]와 [자동으로 되돌리기]는 같이 쓸 수 없습니다');return false}
  if(o.win_end&&o.win_start&&pd(o.win_end)<=pd(o.win_start)){toast('warn','변경 관리','작업 끝이 시작보다 빠릅니다');return false}
  try{const r=isNew?await X.add('chg',o):await X.upd('chg',x.id,o);if(act==='submit'){if(S.mode==='live')await api(`changes/${r.id}/submit`,{method:'POST',body:'{}'});else await X.upd('chg',r.id,{status:'review'})}
   toast('ok','변경 관리',act==='submit'?'승인 요청을 보냈습니다':'저장했습니다');renderChanges();if(location.hash==='#calendar')renderCalendar(true)}catch(err){toast('crit','저장 실패',err.message);return false}},{cls:'wide'});
 const f=$('#dlg'),sf=()=>$('#sfM').hidden=!f.safe.checked;f.safe.onchange=sf;sf();nodePickWire(f);f.querySelectorAll('button[name=act]').forEach(b=>b.addEventListener('click',()=>f.dataset.act=b.value));
 f.tid.onchange=()=>{f.querySelector('[data-npw]').innerHTML=nodePickHTML(f.tid.value,[]);nodePickWire(f)};
 f.querySelector('[data-del]')?.addEventListener('click',async()=>{if(!confirm('이 변경 요청을 지울까요?'))return;await X.del('chg',x.id);closeDialog();renderChanges()})}

/* ================= 인수인계 · 협업 ================= */
const NOTE={f:'open'};
async function renderNotes(){const el=$('#v-notes');let L=[];try{L=await X.list('note')}catch(e){}const ppl=await people();
 const mine=x=>(x.assignees||[]).includes(S.user)||new RegExp('@'+S.user.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b').test(x.body||'');
 const F=L.filter(x=>NOTE.f==='all'||(NOTE.f==='open'?!x.done:NOTE.f==='mine'?mine(x)&&!x.done:x.done)).sort((a,b)=>(b.pinned?1:0)-(a.pinned?1:0)||b.updated-a.updated);
 let oc=[];if(S.mode==='live'){try{oc=(await api('oncall')).now}catch(e){}}
 el.innerHTML=`<div class="vh"><h2>인수인계<small>교대 · 당직 인수인계, 진행 중인 일, @이름 으로 알리기 (개인 알림 채널이 있으면 그 사람에게 전송)</small></h2>${oc.length?`<span class="chip info">지금 당직: ${oc.map(esc).join(', ')}</span>`:''}<button class="btn pri" type="button" id="ntNew">새 인수인계</button></div>
 <div class="filters"><div class="seg">${[['open','진행 중'],['mine','내 담당'],['done','완료'],['all','전체']].map(([k,l])=>`<button type="button" data-nf="${k}" class="${NOTE.f===k?'on':''}">${l}</button>`).join('')}</div></div>
 <div class="notes">${F.map(x=>{const t=S.topos.find(z=>z.id===x.tid);return`<article class="card note ${x.pinned?'pin':''} ${x.done?'done':''}" data-nt="${esc(x.id)}"><header><b>${x.pinned?'📌 ':''}${esc(x.title)}</b><span class="sp"></span><small class="mute">${esc(x.by)} · ${mdhm(x.updated)}</small></header>
  <div class="nb">${esc(x.body||'').replace(/@([A-Za-z0-9_.\-]+)/g,'<span class="men">@$1</span>').replace(/\n/g,'<br>')}</div>
  ${(x.assignees||[]).length||(x.nodes||[]).length?`<div class="ntag">${(x.assignees||[]).map(a=>`<span class="chip info">담당 ${esc(a)}</span>`).join('')}${(x.nodes||[]).map(id=>`<span class="chip">${esc(t?.nodes.find(n=>n.id===id)?.name||id)}</span>`).join('')}</div>`:''}
  ${(x.comments||[]).length?`<ul class="cmts">${x.comments.map(c=>`<li><b>${esc(c.by)}</b> <small class="mute">${mdhm(c.t)}</small><div>${esc(c.text).replace(/@([A-Za-z0-9_.\-]+)/g,'<span class="men">@$1</span>')}</div></li>`).join('')}</ul>`:''}
  <footer><input class="f sm" data-cm="${esc(x.id)}" placeholder="댓글 (Enter) · @이름" aria-label="댓글"><button class="btn sm" type="button" data-na="pin">${x.pinned?'고정 해제':'고정'}</button><button class="btn sm" type="button" data-na="done">${x.done?'다시 열기':'완료'}</button><button class="btn sm" type="button" data-na="edit">수정</button></footer></article>`}).join('')||'<div class="card"><p class="mute" style="margin:0">인수인계가 없습니다.</p></div>'}</div>`;
 el.onclick=async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.nf){NOTE.f=b.dataset.nf;return renderNotes()}if(b.id==='ntNew')return noteEdit({},ppl);
  const id=b.closest('[data-nt]')?.dataset.nt,x=L.find(y=>y.id===id);if(!x)return;const a=b.dataset.na;
  if(a==='edit')return noteEdit(x,ppl);try{await X.upd('note',x.id,a==='pin'?{pinned:!x.pinned}:{done:!x.done});renderNotes()}catch(err){toast('crit','저장 실패',err.message)}};
 el.onkeydown=async e=>{const id=e.target.dataset?.cm;if(!id||e.key!=='Enter'||!e.target.value.trim())return;const x=L.find(y=>y.id===id);try{await X.upd('note',id,{comments:[...(x.comments||[]),{by:S.user,t:new Date().toISOString(),text:e.target.value.trim()}]});renderNotes()}catch(err){toast('crit','댓글 실패',err.message)}}}
function noteEdit(x,ppl){const isNew=!x.id,tid=x.tid||S.cur;
 dialog(`<h3>${isNew?'새 인수인계':'인수인계 수정'}</h3><div class="form"><label>제목<input class="f" name="title" required value="${esc(x.title||'')}" placeholder="예: 야간 인수인계 12/15"></label>
 <label>내용 (@이름 으로 알림)<textarea class="f" name="body" rows="7" placeholder="- EDGE 회선 품질 저하, ISP 티켓 #1234 진행 중 @kim">${esc(x.body||'')}</textarea></label>
 <div class="men-pick">${ppl.map(p=>`<button class="btn sm" type="button" data-men="${esc(p)}">@${esc(p)}</button>`).join('')}</div>
 <label>담당자<select class="f" name="as" multiple size="${Math.min(5,ppl.length)}">${ppl.map(p=>`<option ${(x.assignees||[]).includes(p)?'selected':''}>${esc(p)}</option>`).join('')}</select></label>
 <label>관련 토폴로지<select class="f" name="tid">${topoOpts(tid)}</select></label><label>관련 장비</label><div data-npw>${nodePickHTML(tid,x.nodes||[])}</div>
 <label class="ck"><input type="checkbox" name="pin" ${x.pinned?'checked':''}> 맨 위에 고정</label></div>
 <div class="acts">${isNew?'':'<button class="btn danger" type="button" data-del>삭제</button>'}<span class="sp"></span><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">${isNew?'등록':'저장'}</button></div>`,
 async f=>{const o={title:f.title.value.trim(),body:f.body.value,assignees:[...f.as.selectedOptions].map(o=>o.value),tid:f.tid.value,nodes:nodePickVal(f),pinned:f.pin.checked};
  try{isNew?await X.add('note',o):await X.upd('note',x.id,o);renderNotes()}catch(err){toast('crit','저장 실패',err.message);return false}},{cls:'wide'});
 const f=$('#dlg');nodePickWire(f);f.tid.onchange=()=>{f.querySelector('[data-npw]').innerHTML=nodePickHTML(f.tid.value,[]);nodePickWire(f)};
 f.querySelectorAll('[data-men]').forEach(b=>b.onclick=()=>{const ta=f.body,p=ta.selectionStart??ta.value.length;ta.value=ta.value.slice(0,p)+'@'+b.dataset.men+' '+ta.value.slice(p);ta.focus()});
 f.querySelector('[data-del]')?.addEventListener('click',async()=>{if(!confirm('이 인수인계를 지울까요?'))return;await X.del('note',x.id);closeDialog();renderNotes()})}

/* ================= 설정 화면: 노션 연동 카드 · 개인 알림 채널 ================= */
async function notionCard(){if(S.mode!=='live'||!can('settings'))return;const host=$('#v-settings');const ref=[...host.querySelectorAll('.card')].find(c=>/서버 알림 채널/.test(c.querySelector('h2')?.textContent||''));
 let c={};try{c=await api('notion/config')}catch(e){return}
 const card=document.createElement('div');card.className='card';card.id='notionCard';
 card.innerHTML=`<h2>노션 캘린더 연동<small>${c.state?.last?`마지막 동기화 ${mdhm(c.state.last)}${c.state.err?' · 오류':''}`:'아직 동기화 안 함'}</small></h2>
 <p class="mute" style="margin:-4px 0 10px;font-size:13px">노션 → 설정 → 연결 → <b>내 Integration 만들기</b>에서 토큰을 만들고, 일정용 데이터베이스 페이지의 ··· → 연결 추가에서 그 Integration 을 연결하세요. 앱과 노션 양쪽에서 고친 일정이 서로 반영됩니다 (몇 분 간격).</p>
 <div class="form"><label>Integration 토큰<input class="f" id="nTok" type="password" autocomplete="off" value="${esc(c.token||'')}" placeholder="ntn_…"></label>
 <label>데이터베이스 주소 또는 ID<input class="f mono" id="nDb" value="${esc(c.database_id||'')}" placeholder="https://www.notion.so/…?v=…"></label>
 <div class="two"><label>노션에서 만든 일정의 기본 토폴로지<select class="f" id="nTid"><option value="">(없음)</option>${topoOpts(c.tid||'')}</select></label><label>동기화 간격<select class="f" id="nInt">${o2({1:'1분',2:'2분',5:'5분',10:'10분',30:'30분'},c.interval||2)}</select></label></div>
 <div class="opt"><div><b>자동 동기화</b><span>켜 두면 간격마다 양방향으로 맞춥니다</span></div>${swh('nOn',c.enabled)}</div></div>
 <div class="acts"><button class="btn pri sm" type="button" id="nSave">저장</button><button class="btn sm" type="button" id="nTest">연결 확인</button><button class="btn sm" type="button" id="nSetup">필요한 속성 추가</button><button class="btn sm" type="button" id="nSync">지금 동기화</button></div>
 <div id="nOut" class="mute" style="font-size:13px;margin-top:8px">${c.map&&c.map.title?'속성 연결: '+Object.entries(c.map).filter(([,v])=>v).map(([k,v])=>`${({title:'제목',date:'날짜',kind:'종류',person:'담당',nodes:'장비',desc:'메모',fid:'ID'})[k]||k}=${esc(v)}`).join(' · '):''}${c.state?.err?`<p class="err">${esc(c.state.err)}</p>`:''}</div>`;
 ref?ref.after(card):host.appendChild(card);
 const save=async()=>api('notion/config',{method:'PUT',body:JSON.stringify({token:$('#nTok').value,database_id:$('#nDb').value.trim(),tid:$('#nTid').value,interval:+$('#nInt').value,enabled:$('#nOn').checked})});
 const out=(h,bad)=>{$('#nOut').innerHTML=bad?`<p class="err">${esc(h)}</p>`:h};
 card.onclick=async e=>{const b=e.target.closest('button');if(!b)return;b.disabled=true;try{await save();
   if(b.id==='nSave')toast('ok','노션 연동','저장했습니다');
   if(b.id==='nTest'){const r=await api('notion/test',{method:'POST'});out(`연결 성공 · 속성 ${Object.keys(r.properties).length}개 · ${r.missing.length?'<b>없는 속성: '+r.missing.map(k=>({date:'날짜',kind:'종류',person:'담당',nodes:'장비',desc:'메모',fid:'FabricOps ID'})[k]).join(', ')+'</b> → [필요한 속성 추가]':'필요한 속성 모두 있음'}`)}
   if(b.id==='nSetup'){const r=await api('notion/setup',{method:'POST'});out(r.added.length?`추가한 속성: ${r.added.map(esc).join(', ')}`:'추가할 속성이 없습니다')}
   if(b.id==='nSync'){const r=await api('notion/sync',{method:'POST'});out(`동기화 완료 · 노션에서 가져옴 ${r.pulled} · 노션으로 보냄 ${r.pushed}`)}}catch(err){out(err.message,true)}finally{b.disabled=false}}}
function langCard(){const host=$('#v-settings');if(host.querySelector('#langCard'))return;const c=document.createElement('div');c.className='card';c.id='langCard';
 c.innerHTML=`<h2>언어 · Language</h2><div class="seg"><button type="button" data-lang="ko" class="${LANG==='ko'?'on':''}">한국어</button><button type="button" data-lang="en" class="${LANG==='en'?'on':''}">English</button></div><p class="mute" style="font-size:12.5px;margin:8px 0 0">English shows menus, headings, buttons and table headers in English. Some messages stay in Korean.</p>`;
 const first=host.querySelector('.card');first?first.before(c):host.appendChild(c);c.onclick=e=>{const b=e.target.closest('[data-lang]');if(b&&b.dataset.lang!==LANG)setLang(b.dataset.lang)}}
{const _r=renderSettings;renderSettings=async function(){await _r();langCard();await notionCard()}}
{const _cf=chanForm;chanForm=function(c,i){const h=_cf(c,i);return h.replace(/<\/div>$/,`<label>개인 채널 (이 사람이 당직 · 담당 · @언급일 때만 받음, 비우면 모든 알림)<input class="f" data-ck="owner" data-ci="${i}" value="${esc(c.owner||'')}" placeholder="사용자 이름 (비우면 공용)"></label></div>`)}}

/* ================= 알람 담당자 지정 ================= */
async function asgDlg(id){const a=S.alarms.find(x=>x.id===id);if(!a)return;const ppl=await people();let oc=[];try{oc=(await api('oncall')).now}catch(e){}
 dialog(`<h3>알람 담당자</h3><p style="margin:0 0 10px;font-size:14px">${esc(node(a.node)?.name||a.name||'')} · ${esc(a.msg)}</p><div class="form"><label>담당자<select class="f" name="u"><option value="">(없음)</option>${ppl.map(p=>`<option ${p===a.assignee?'selected':''} value="${esc(p)}">${esc(p)}${oc.includes(p)?' · 지금 당직':''}</option>`).join('')}</select></label></div><p class="mute" style="font-size:12.5px;margin:8px 0 0">그 사람의 개인 알림 채널이 있으면 바로 알립니다.</p><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">지정</button></div>`,
 async f=>{try{await api(`events/${encodeURIComponent(id)}/assign`,{method:'POST',body:JSON.stringify({user:f.u.value})});a.assignee=f.u.value;refreshAlarmUI();toast('ok','담당자 지정',f.u.value||'없음')}catch(err){toast('crit','지정 실패',err.message);return false}})}
