/* FabricOps · 랙 설계 화면: 전산실 평면도 · 랙 편집 · 전력 · 배선 · 내보내기  (계산은 rackcore.js, 3D 는 rack3d.js) */
'use strict';
const RKS={racks:[],custom:[],cur:null,tab:lsGet('fabricops.rk.tab','rack'),sel:null,face:'front',zoom:lsGet('fabricops.rk.zoom2','fit'),fitPx:28,undo:[],redo:[],q:'',kind:'',left:'cat',
 cab:lsGet('fabricops.rk.cab',true),heat:'power',room:'',loaded:false,saveT:{},vc:new Map(),dirty:new Set(),cp:{a:null,b:null,ia:null,ib:null},drag:null,saving:0,tick:null};
const rkKey='fabricops.racks.v1',rkCatKey='fabricops.rackcat.v1';
const rkR=()=>RKS.racks.find(r=>r.id===RKS.cur)||null;
const rkV=r=>{if(!r)return null;let v=RKS.vc.get(r.id);if(!v){v=RK.validate(r,RKS.racks);RKS.vc.set(r.id,v)}return v};
const rkUid=p=>p+Math.random().toString(36).slice(2,9);
const rkSt=it=>{if(!it.dev)return null;if(S.maint?.[it.dev])return'maint';const s=S.status?.[it.dev];return s?s.state:'unk'};
const rkLed={up:'#3ccf7e',down:'#ff5a4e',maint:'#5aa9ff',unk:'#7a837f',warn:'#ffb020'};

/* ---------- 저장 ---------- */
async function rkLoad(){
 try{
  if(S.mode==='live'){RKS.racks=await api('racks');try{RKS.custom=await api('rack/catalog')}catch(e){RKS.custom=[]}}
  else{RKS.racks=lsGet(rkKey,[]);RKS.custom=lsGet(rkCatKey,[])}
  RKS.racks=(Array.isArray(RKS.racks)?RKS.racks:[]).map(RK.sanitizeRack).filter(Boolean);RKS.custom=(Array.isArray(RKS.custom)?RKS.custom:[]).filter(c=>c&&typeof c==='object').map(c=>({...RK.sanitizeItem({...c,id:'x'+String(c.key||'').replace(/[^A-Za-z0-9_-]/g,'').slice(0,38)})||{},key:String(c.key||'').replace(/[^A-Za-z0-9_-]/g,'').slice(0,40)})).filter(c=>c.key&&c.kind)
 }catch(e){RKS.racks=[];toast('warn','랙',e.message)}
 RK.fillCat(RKS.custom.map(c=>({...c,key:c.key,v:c.vendor||c.v,m:c.model||c.m||c.name,k:c.kind||c.k})));
 RKS.loaded=true;RKS.vc.clear();
 if(!RKS.cur||!rkR())RKS.cur=RKS.racks[0]?.id||null;
}
function rkSave(r){
 if(rkRO()){rkNo();rkLoad().then(()=>rkRender());return}
 RKS.vc.delete(r.id);
 if(S.mode!=='live'){lsSet(rkKey,RKS.racks);return}
 clearTimeout(RKS.saveT[r.id]);RKS.dirty.add(r.id);rkSaveChip();
 RKS.saveT[r.id]=setTimeout(()=>rkPush(r.id),450);
}
// 랙마다 저장 요청을 한 번에 하나씩 보냄. 보내는 중에 또 바뀌면 응답(새 rev)을 받은 뒤 이어서 보냄
RKS.inflight=RKS.inflight||{};
async function rkPush(id){
 if(RKS.inflight[id]){RKS.inflight[id]='again';return}
 const r=RKS.racks.find(x=>x.id===id);if(!r){RKS.dirty.delete(id);rkSaveChip();return}
 RKS.inflight[id]=true;
 try{const o=await api('racks/'+id,{method:'PUT',body:JSON.stringify(r)});const cur=RKS.racks.find(x=>x.id===id);if(cur)cur.rev=o.rev}
 catch(e){const again=RKS.inflight[id]==='again';RKS.inflight[id]=false;RKS.dirty.delete(id);toast('crit','랙 저장 실패',e.message);if(/먼저 고쳤/.test(e.message)){await rkLoad();RKS.undo=[];RKS.redo=[];rkRender()}rkSaveChip();return}
 const again=RKS.inflight[id]==='again';RKS.inflight[id]=false;
 if(again){rkPush(id);return}
 RKS.dirty.delete(id);rkSaveChip();
}
function rkSaveChip(){const c=$('#rkSave');if(!c)return;const d=RKS.dirty.size;c.className='chip '+(d?'warn':'ok');c.textContent=d?'저장 중…':(S.mode==='live'?'서버에 저장됨':'이 브라우저에 저장됨')}
/* 조회 계정은 보기만: 화면에서 바뀐 것처럼 보였다가 저장에 실패하는 일이 없게 처음부터 막음 */
const rkRO=()=>S.mode==='live'&&!can('backup');
function rkNo(){toast('warn','랙','이 계정은 랙을 볼 수만 있습니다')}
function rkMut(fn,opt={}){
 const r=rkR();if(!r)return;if(rkRO()){rkNo();return}
 if(!opt.noUndo){RKS.undo.push(JSON.stringify(r));if(RKS.undo.length>60)RKS.undo.shift();RKS.redo=[]}
 fn(r);rkSave(r);if(!opt.quiet)rkRender();
}
function rkUndo(redo){
 const r=rkR();if(!r)return;const from=redo?RKS.redo:RKS.undo,to=redo?RKS.undo:RKS.redo;if(!from.length)return;
 to.push(JSON.stringify(r));const o=JSON.parse(from.pop()),rev=r.rev;Object.keys(r).forEach(k=>delete r[k]);Object.assign(r,o);r.rev=rev;rkSave(r);rkRender(); // 서버 rev 는 되돌리지 않음
}

/* ---------- 진입 ---------- */
async function renderRackView(){
 const el=$('#v-rack');if(!el)return;
 if(!RKS.loaded){el.innerHTML='<div class="empty-s">불러오는 중…</div>';await rkLoad()}
 rkRender();rkTickStart();
}
addEventListener('pointerdown',e=>{if(e.target.closest&&e.target.closest('#v-rack'))RKS.busy=true},true);addEventListener('pointerup',()=>{setTimeout(()=>{RKS.busy=false},0)},true);addEventListener('pointercancel',()=>{RKS.busy=false},true);
function rkTickStart(){clearInterval(RKS.tick);RKS.tick=setInterval(()=>{if(location.hash!=='#rack'){clearInterval(RKS.tick);return}rkLedUpdate()},4000)}
function rkLedUpdate(){
 const r=rkR();if(!r)return;
 document.querySelectorAll('#v-rack [data-led]').forEach(e=>{const it=r.items.find(i=>i.id===e.dataset.led);if(!it)return;const s=rkSt(it)||'unk';e.setAttribute('fill',rkLed[s]);e.classList.toggle('pulse',s==='down')});
 const sig=RKS.racks.map(x=>x.id+':'+x.items.map(i=>rkSt(i)||'-').join('')).join('|');
 if(sig===RKS.sig||RKS.busy)return;RKS.sig=sig;
 if(RKS.tab==='plan'&&!document.activeElement?.closest?.('.rk-form'))rkRender();
 else if(RKS.tab==='3d'&&window.RK3D&&$('#rk3s'))RK3D.set({status:$('#rk3s').checked});
}

/* ---------- 틀 ---------- */
const RK_TABS=[['plan','전산실 평면도'],['rack','랙 편집'],['3d','3D'],['power','전력 · 발열'],['cable','배선'],['export','내보내기']];
function rkRender(){
 const el=$('#v-rack');if(!el)return;if(!rkR()){RKS.cur=RKS.racks[0]?.id||null;RKS.sel=null}const r=rkR();
 if(RKS.tab!=='3d'&&window.RK3D)RK3D.dispose();
 if(!RKS.racks.length){el.innerHTML=rkEmpty();rkWire(el);return}
 const v=rkV(r);
 el.innerHTML=`<div class="rk">
  <div class="rk-top">
   <div class="rk-ttl"><h2>랙 설계<small>전산실 · 랙 · 장비 · 전력 · 배선을 한 곳에서</small></h2></div>
   <div class="seg rk-tabs" role="tablist">${RK_TABS.map(([k,t])=>`<button type="button" role="tab" data-tab="${k}" class="${RKS.tab===k?'on':''}" aria-selected="${RKS.tab===k}">${t}</button>`).join('')}</div>
   <select class="f rk-sel" id="rkCur" aria-label="랙 선택">${rkRoomOpts()}</select>
   <div class="rk-ac"><button class="ib" type="button" id="rkUn" title="되돌리기 (Ctrl+Z)" ${RKS.undo.length?'':'disabled'}><svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3"/></svg></button><button class="ib" type="button" id="rkRe" title="다시 (Ctrl+Y)" ${RKS.redo.length?'':'disabled'}><svg viewBox="0 0 24 24"><path d="M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3"/></svg></button></div>
   ${v?`<button class="rk-score ${v.err?'bad':v.warn?'warn':'ok'}" type="button" id="rkScore" title="검증 결과 보기"><b>${v.err?'오류 '+v.err:v.warn?'경고 '+v.warn:'이상 없음'}</b><span>${v.err&&v.warn?'경고 '+v.warn+' · ':''}점수 ${v.score}</span></button>`:''}
   <span id="rkSave" class="chip ok"></span>
  </div>
  <div class="rk-body rk-${RKS.tab}" id="rkBody"></div>
 </div>`;
 rkSaveChip();
 const b=$('#rkBody');
 ({plan:rkPlan,rack:rkEdit,'3d':rk3d,power:rkPower,cable:rkCable,export:rkExport}[RKS.tab]||rkEdit)(b,r,v);
 rkWire(el);
}
function rkRoomOpts(){
 const rooms=[...new Set(RKS.racks.map(r=>r.room||'(방 없음)'))];
 return rooms.map(rm=>`<optgroup label="${esc(rm)}">${RKS.racks.filter(r=>(r.room||'(방 없음)')===rm).map(r=>`<option value="${r.id}" ${r.id===RKS.cur?'selected':''}>${esc(r.name)}</option>`).join('')}</optgroup>`).join('');
}
function rkEmpty(){
 return `<div class="rk-empty"><svg viewBox="0 0 120 150" width="130" aria-hidden="true"><rect x="22" y="8" width="76" height="134" rx="4" fill="none" stroke="currentColor" stroke-width="3"/>${[0,1,2,3,4,5].map(i=>`<rect x="30" y="${18+i*20}" width="60" height="14" rx="2" fill="currentColor" opacity="${.18+i*.1}"/>`).join('')}</svg>
 <h2>아직 랙이 없어요</h2><p class="mute">${rkRO()?'운영자나 관리자가 랙을 만들면 여기에 보입니다.':'랙 하나를 만들고 장비를 끌어다 놓으면, 전력·발열·배선을 바로 검증해요.'}</p>
 ${rkRO()?'':`<div class="acts" style="justify-content:center"><button class="btn pri" type="button" data-act="new">랙 만들기</button>${S.mode!=='live'||can('edit')?'<button class="btn" type="button" data-act="sample">예시 전산실 불러오기</button>':''}<button class="btn" type="button" data-act="import">JSON 가져오기</button></div>`}</div>`;
}

/* ---------- 이벤트 ---------- */
function rkWire(el){
 el.onclick=e=>{
  const t=e.target.closest('[data-tab],[data-act],[data-sel],[data-fix],[data-diag],#rkUn,#rkRe,#rkScore,[data-kind],[data-left]');if(!t)return;
  if(t.dataset.tab){RKS.tab=t.dataset.tab;lsSet('fabricops.rk.tab',RKS.tab);rkRender();return}
  if(t.id==='rkUn'){rkUndo(false);return}if(t.id==='rkRe'){rkUndo(true);return}
  if(t.id==='rkScore'){RKS.tab='rack';RKS.left='diag';rkRender();return}
  if(t.dataset.sel&&RKS.tab!=='rack'){RKS.sel=t.dataset.sel;RKS.tab='rack';rkRender();return}
  if(t.dataset.kind!==undefined){RKS.kind=t.dataset.kind;rkRender();return}
  if(t.dataset.left){RKS.left=t.dataset.left;rkRender();return}
  if(t.dataset.fix){rkFix(JSON.parse(t.dataset.fix));return}
  if(t.dataset.diag){const ids=JSON.parse(t.dataset.diag);if(ids[0]){RKS.sel=ids[0];RKS.tab='rack';rkRender()}return}
  if(t.dataset.act)rkAct(t.dataset.act,t);
 };
 const s=$('#rkCur');if(s)s.onchange=()=>{RKS.cur=s.value;RKS.sel=null;RKS.undo=[];RKS.redo=[];rkRender()};
}
document.addEventListener('keydown',e=>{
 if(location.hash!=='#rack'||RKS.tab!=='rack'||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName))return;
 const r=rkR();if(!r)return;
 if((e.ctrlKey||e.metaKey)&&e.key==='z'){e.preventDefault();rkUndo(e.shiftKey);return}
 if((e.ctrlKey||e.metaKey)&&e.key==='y'){e.preventDefault();rkUndo(true);return}
 const it=r.items.find(i=>i.id===RKS.sel);if(!it)return;
 if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();rkAct('del');return}
 if((e.ctrlKey||e.metaKey)&&e.key==='d'){e.preventDefault();rkAct('dup');return}
 if(e.key==='Escape'){RKS.sel=null;rkRender();return}
 if((e.key==='ArrowUp'||e.key==='ArrowDown')&&it.u!=null){e.preventDefault();const d=e.key==='ArrowUp'?1:-1,nu=it.u+d;if(nu<1||nu+it.h-1>r.u)return;
  const occ=RK.occupancy(r,it.id);for(let u=nu;u<nu+it.h;u++)if(occ[u]){toast('warn','이동 불가',`${u}U 는 다른 장비가 쓰고 있어요`);return}
  rkMut(r=>{it.u=nu})}
});

/* ---------- 동작 ---------- */
function rkAct(a,t){
 const r=rkR();if(rkRO()&&!['face','zfit','zin','zout'].includes(a)){rkNo();return}
 if(a==='new'){rkRackDlg(null);return}
 if(a==='sample'){const s=RK.sample();RKS.racks=s;RKS.cur=s[0].id;RKS.vc.clear();RKS.undo=[];RKS.redo=[];RKS.tab='plan';
  if(S.mode==='live')api('racks/replace',{method:'POST',body:JSON.stringify(s)}).then(o=>{RKS.racks=o;RKS.cur=o[0].id;rkRender();toast('ok','랙','예시 전산실을 불러왔어요 (지워도 돼요)')}).catch(e=>toast('crit','랙',e.message));
  else{lsSet(rkKey,s);rkRender();toast('ok','랙','예시 전산실을 불러왔어요 (지워도 돼요)')}return}
 if(a==='import'){rkImportDlg();return}
 if(a==='dup-rack'&&r){const c=JSON.parse(JSON.stringify(r));const m={};c.id=rkUid('r');c.name=r.name+' 복사';c.x=r.x+1;c.items.forEach(i=>{const o=i.id;i.id=rkUid('i');m[o]=i.id;i.dev=''});c.cables.forEach(k=>{k.id=rkUid('c');k.a.i=m[k.a.i]||k.a.i;k.b.i=m[k.b.i]||k.b.i});delete c.rev;RKS.racks.push(c);RKS.cur=c.id;rkSave(c);rkRender();return}
 if(a==='del-rack'&&r){confirmDlg('랙 삭제',`"${r.name}" 랙과 안의 장비 ${r.items.length}대 · 케이블 ${r.cables.length}개를 지웁니다.`,'삭제',async()=>{
   if(S.mode==='live')await api('racks/'+r.id,{method:'DELETE'});RKS.racks=RKS.racks.filter(x=>x.id!==r.id);if(S.mode!=='live')lsSet(rkKey,RKS.racks);RKS.cur=RKS.racks[0]?.id||null;RKS.vc.clear();rkRender()});return}
 if(a==='rack-set'&&r){rkRackDlg(r);return}
 if(!r)return;
 const it=r.items.find(i=>i.id===RKS.sel);
 if(a==='face'){RKS.face=RKS.face==='front'?'rear':'front';rkRender();return}
 if(a==='cab'){RKS.cab=!RKS.cab;lsSet('fabricops.rk.cab',RKS.cab);rkRender();return}
 if(a==='zfit'){RKS.zoom='fit';lsSet('fabricops.rk.zoom2','fit');rkRender();return}
 if(a==='zin'||a==='zout'){const cur=RKS.zoom==='fit'?RKS.fitPx:RKS.zoom;RKS.zoom=Math.max(16,Math.min(72,cur+(a==='zin'?6:-6)));lsSet('fabricops.rk.zoom2',RKS.zoom);rkRender();return}
 if(a==='del'&&it){rkMut(r=>{r.items=r.items.filter(i=>i.id!==it.id);r.cables=r.cables.filter(c=>c.a.i!==it.id&&c.b.i!==it.id)});RKS.sel=null;rkRender();return}
 if(a==='dup'&&it){const c=JSON.parse(JSON.stringify(it));c.id=rkUid('i');c.name=it.name+' 복사';c.dev='';const u=RK.findSlot(r,c.h,{near:(it.u||1)+it.h});c.u=u;rkMut(r=>{r.items.push(c)});RKS.sel=c.id;rkRender();if(u==null)toast('warn','복사',"빈 자리가 없어 '미배치'에 두었어요");return}
 if(a==='unplace'&&it){rkMut(r=>{it.u=null});return}
 if(a==='savecat'&&it){rkSaveCat(it);return}
 if(a==='blanks'){rkMut(r=>{const n=RK.fillBlanks(r);toast('ok','블랭킹 패널',n+'개를 채웠어요')});return}
 if(a==='optimize'){rkOptDlg(r);return}
 if(a==='import-topo'){rkTopoDlg(r);return}
 if(a==='custom'){rkCustomDlg();return}
 if(a==='cab-del'){rkMut(r=>{r.cables=r.cables.filter(c=>c.id!==t.dataset.id)});return}
 if(a==='cab-add'){rkCabAdd(r);return}
 if(a.startsWith('pg-')){const it=r.items.find(i=>i.id===RKS.sel);if(!it)return;const g=(it.ports||[]).find(x=>x.id===t.dataset.g);
  const onPort=(gid,from)=>r.cables.filter(c=>[c.a,c.b].some((e,k)=>(k===0||!c.b.r)&&e.i===it.id&&e.p.split(':')[0]===gid&&+e.p.split(':')[1]>from));
  const cut=(gid,from,msg,fn)=>{const hit=onPort(gid,from);if(!hit.length){rkMut(fn);return}confirmDlg('포트 줄이기',`${msg} 연결된 케이블 ${hit.length}개도 같이 지워져요.`,'지우기',()=>rkMut(r=>{fn(r);const ids=new Set(hit.map(c=>c.id));r.cables=r.cables.filter(c=>!ids.has(c.id))}))};
  if(a==='pg-plus'&&g){if(g.n>=128)return;rkMut(()=>{g.n++});return}
  if(a==='pg-minus'&&g){if(g.n<=1){rkAct('pg-del',t);return}cut(g.id,g.n-1,`${g.kind.toUpperCase()} ${g.n}번 포트를 없애요.`,()=>{g.n--});return}
  if(a==='pg-del'&&g){cut(g.id,0,`${g.kind.toUpperCase()} 포트 ${g.n}개 묶음을 지워요.`,()=>{it.ports=it.ports.filter(x=>x!==g)});return}
  if(a==='pg-add'){const k=$('#rkPgK').value,n=Math.max(1,Math.min(128,Math.round(+$('#rkPgN').value||1)));if((it.ports||[]).length>=12){toast('warn','포트','포트 묶음은 12개까지예요');return}
   const used=new Set((it.ports||[]).map(x=>x.id)),id='pqrstvwxyzabcdfghijkmno'.split('').find(c=>!used.has(c))||('p'+Date.now()%1000);
   const gb={rj45:1,sfp:1,'sfp+':10,sfp28:25,qsfp28:100,lc:10,console:0}[k]??1;rkMut(()=>{it.ports=[...(it.ports||[]),{id,kind:k,n,g:gb}]});return}
  return}
 if(a==='cab-clear'){rkMut(r=>{r.cables=[]});return}
 if(a.startsWith('exp-'))rkExportDo(a.slice(4),r);
}
function rkFix(f){
 const r=rkR();if(!r)return;const it=r.items.find(i=>i.id===f.id);
 if(f.t==='slot'&&it){const u=RK.findSlot(r,it.h,{near:it.u||1,low:f.low,skip:it.id});if(u==null){toast('warn','자동 수정','들어갈 빈 자리가 없어요');return}rkMut(r=>{it.u=u});RKS.sel=it.id;rkRender();return}
 if(f.t==='delcable'){rkMut(r=>{r.cables=r.cables.filter(c=>c.id!==f.id)});return}
 if(f.t==='blank'){rkMut(r=>{const c=RK.catIndex();let rem=f.to-f.from+1,at=f.from;while(rem>0){const h=rem>=8?8:rem>=4?4:rem>=2?2:1;r.items.push(RK.fromCatalog(c['x-bl'+h],{u:at,name:'블랭킹 '+h+'U'}));at+=h;rem-=h}})}
}

/* ================= 1. 전산실 평면도 ================= */
function rkPlan(b,r){
 const rooms=[...new Set(RKS.racks.map(x=>x.room||'(방 없음)'))];if(!RKS.room||!rooms.includes(RKS.room))RKS.room=r?.room||rooms[0];
 const list=RKS.racks.filter(x=>(x.room||'(방 없음)')===RKS.room);
 const CW=132,CH=150,PAD=34,cols=Math.max(8,...list.map(x=>x.x+3)),rows=Math.max(5,...list.map(x=>x.y+3));
 const heat=RKS.heat;const metric=x=>{const v=rkV(x).stats;return heat==='power'?v.powerPct:heat==='cool'?v.heatPct:heat==='weight'?(x.maxKg?v.kg/x.maxKg:0):heat==='space'?v.usedU/x.u:0};
 const col=p=>p>1?'#ff5a4e':p>.8?'#ffb020':p>.5?'#c9d44a':p>0?'#3ccf7e':'#394044';
 const tot=list.reduce((s,x)=>{const t=rkV(x).stats;s.kw+=t.kw;s.err+=rkV(x).err;s.warn+=rkV(x).warn;s.u+=t.usedU;s.cap+=x.u;return s},{kw:0,err:0,warn:0,u:0,cap:0});
 const W=PAD*2+cols*CW,H=PAD*2+rows*CH;
 b.innerHTML=`<div class="rk-c rk-planbox"><div class="rk-bar">
   <div class="seg" role="tablist" aria-label="방">${rooms.map(rm=>`<button type="button" class="${rm===RKS.room?'on':''}" data-room="${esc(rm)}">${esc(rm)}</button>`).join('')}</div>
   <label class="mute" style="font-size:12.5px">색 기준 <select class="f" id="rkHeat" style="width:auto;min-height:34px;padding:2px 8px;font-size:13px"><option value="power" ${heat==='power'?'selected':''}>전력(허용 대비)</option><option value="cool" ${heat==='cool'?'selected':''}>발열(냉방 대비)</option><option value="weight" ${heat==='weight'?'selected':''}>무게</option><option value="space" ${heat==='space'?'selected':''}>공간(U)</option></select></label>
   <span class="sp"></span><span class="mute" style="font-size:13px">랙 ${list.length}개 · ${tot.kw.toFixed(1)}kW · 사용 ${tot.u}/${tot.cap}U${tot.err?` · <b style="color:var(--bad)">오류 ${tot.err}</b>`:''}${tot.warn?` · <span style="color:var(--warn)">경고 ${tot.warn}</span>`:''}</span>
   <button class="btn sm" type="button" data-act="new">랙 추가</button></div>
  <div class="rk-floor"><svg id="rkPlan" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="전산실 평면도">
   <defs><pattern id="rkgrid" width="${CW}" height="${CH}" patternUnits="userSpaceOnUse" x="${PAD}" y="${PAD}"><rect width="${CW}" height="${CH}" fill="none" stroke="var(--ln)" stroke-width="1" stroke-dasharray="2 5"/></pattern></defs>
   <rect x="${PAD-6}" y="${PAD-6}" width="${cols*CW+12}" height="${rows*CH+12}" rx="10" fill="var(--bg2)" stroke="var(--ln2)"/><rect x="${PAD}" y="${PAD}" width="${cols*CW}" height="${rows*CH}" fill="url(#rkgrid)"/>
   ${list.map(x=>{const v=rkV(x),pm=metric(x),px=PAD+x.x*CW+6,py=PAD+x.y*CH+6,w=CW-12,h=CH-12,down=x.items.filter(i=>rkSt(i)==='down').length,sel=x.id===RKS.cur;
    const f=x.facing,fr=f==='S'?[px,py+h-5,w,5]:f==='N'?[px,py,w,5]:f==='E'?[px+w-5,py,5,h]:[px,py,5,h],bk=f==='S'?[px,py,w,5]:f==='N'?[px,py+h-5,w,5]:f==='E'?[px,py,5,h]:[px+w-5,py,5,h];
    const fill=Math.min(1,v.stats.usedU/x.u);
    return `<g class="rkr ${sel?'sel':''}" data-rid="${x.id}" tabindex="0" role="button" aria-label="${esc(x.name)}">
     <rect class="rkr-b" x="${px}" y="${py}" width="${w}" height="${h}" rx="7" fill="var(--p1)" stroke="${down?'var(--bad)':sel?'#ffe600':'var(--ln2)'}" stroke-width="${sel||down?2:1}"/>
     <rect x="${px+8}" y="${py+14}" width="12" height="${h-30}" rx="2" fill="none" stroke="var(--ln2)"/>
     <rect x="${px+8}" y="${py+14+(h-30)*(1-Math.min(1,pm))}" width="12" height="${(h-30)*Math.min(1,pm)}" rx="2" fill="${col(pm)}" opacity=".9"/>
     <rect x="${fr[0]}" y="${fr[1]}" width="${fr[2]}" height="${fr[3]}" fill="#3a8fd9"/><rect x="${bk[0]}" y="${bk[1]}" width="${bk[2]}" height="${bk[3]}" fill="#d9573a"/>
     <text x="${px+30}" y="${py+26}" class="rkt1">${esc(x.name.split(' · ')[0])}</text><text x="${px+30}" y="${py+42}" class="rkt3">${esc((x.name.split(' · ')[1]||'').slice(0,13))}</text>
     <text x="${px+30}" y="${py+72}" class="rkt2">${v.stats.kw.toFixed(1)}<tspan class="rkt3"> kW</tspan></text>
     <text x="${px+30}" y="${py+90}" class="rkt3">${v.stats.usedU}/${x.u}U</text>
     <text x="${px+30}" y="${py+106}" class="rkt3">${x.items.length}대${down?` · <tspan fill="var(--bad)">${down} 장애</tspan>`:''}</text>
     ${v.err||v.warn?`<g transform="translate(${px+w-8},${py+h-24})"><rect x="-26" y="-1" width="26" height="16" rx="8" fill="${v.err?'var(--bad)':'var(--warn)'}"/><text x="-13" y="11" text-anchor="middle" class="rkb">${v.err||v.warn}</text></g>`:''}
     ${down?`<circle cx="${px+w-14}" cy="${py+22}" r="5" fill="var(--bad)" class="pulse"/>`:''}</g>`}).join('')}
  </svg></div>
  <div class="rk-leg"><i style="background:#3a8fd9"></i>앞면(콜드 아일 쪽) <i style="background:#d9573a"></i>뒷면(핫 아일 쪽) <span class="mute">랙을 끌어서 옮겨요 · 더블클릭하면 랙 편집</span></div></div>
  <aside class="rk-r"><div class="card">${r?rkRackForm(r):''}</div></aside>`;
 const svg=$('#rkPlan');
 b.querySelector('#rkHeat').onchange=e=>{RKS.heat=e.target.value;rkRender()};
 b.querySelectorAll('[data-room]').forEach(x=>x.onclick=()=>{RKS.room=x.dataset.room;const f=RKS.racks.find(y=>(y.room||'(방 없음)')===RKS.room);if(f)RKS.cur=f.id;rkRender()});
 const pt=e=>{const m=svg.getScreenCTM().inverse();const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(m)};
 svg.onpointerdown=e=>{const g=e.target.closest('.rkr');if(!g)return;const id=g.dataset.rid;const x=RKS.racks.find(y=>y.id===id);RKS.cur=id;
  const p0=pt(e),ox=x.x,oy=x.y;let moved=false;svg.setPointerCapture(e.pointerId);
  svg.onpointermove=ev=>{const p=pt(ev);const nx=Math.max(0,Math.min(cols-1,ox+Math.round((p.x-p0.x)/CW))),ny=Math.max(0,Math.min(rows-1,oy+Math.round((p.y-p0.y)/CH)));
   if(Math.abs(p.x-p0.x)+Math.abs(p.y-p0.y)>6)moved=true;if(!moved)return;
   const busy=list.some(o=>o.id!==id&&o.x===nx&&o.y===ny);g.style.transform=`translate(${(busy?ox-ox:nx-ox)*CW}px,${(busy?0:ny-oy)*CH}px)`;g.dataset.nx=busy?ox:nx;g.dataset.ny=busy?oy:ny};
  svg.onpointerup=()=>{svg.onpointermove=svg.onpointerup=null;
   if(moved&&(g.dataset.nx!==undefined)){const nx=+g.dataset.nx,ny=+g.dataset.ny;if(nx!==ox||ny!==oy){RKS.undo=[];x.x=nx;x.y=ny;rkSave(x)}}rkRender()};
 };
 svg.ondblclick=e=>{const g=e.target.closest('.rkr');if(g){RKS.cur=g.dataset.rid;RKS.tab='rack';rkRender()}};
 svg.onkeydown=e=>{if(e.key==='Enter'){const g=e.target.closest('.rkr');if(g){RKS.cur=g.dataset.rid;RKS.tab='rack';rkRender()}}};
 rkRackFormWire(b);
}
function rkRackForm(r){
 const v=rkV(r).stats;
 return `<h2>${esc(r.name)}<small>${v.usedU}/${r.u}U</small></h2><div class="form rk-form">
  <label>이름<input class="f" data-rf="name" value="${esc(r.name)}" maxlength="60"></label>
  <label>방 (전산실)<input class="f" data-rf="room" value="${esc(r.room)}" maxlength="60" list="rkRooms"></label><datalist id="rkRooms">${[...new Set(RKS.racks.map(x=>x.room))].map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
  <div class="rk-2"><label>높이(U)<input class="f" type="number" data-rf="u" value="${r.u}" min="4" max="60"></label><label>깊이(mm)<input class="f" type="number" data-rf="depth" value="${r.depth}" min="400" max="1600" step="50"></label></div>
  <div class="rk-2"><label>앞면 방향<select class="f" data-rf="facing">${[['S','아래(남)'],['N','위(북)'],['E','오른쪽(동)'],['W','왼쪽(서)']].map(([k,t])=>`<option value="${k}" ${r.facing===k?'selected':''}>${t}</option>`).join('')}</select></label>
   <label>랙 바람 방향<select class="f" data-rf="airflow"><option value="fb" ${r.airflow!=='bf'?'selected':''}>앞→뒤 (일반)</option><option value="bf" ${r.airflow==='bf'?'selected':''}>뒤→앞</option></select></label></div>
  <div class="rk-2"><label>전력 허용(kW)<input class="f" type="number" data-rf="maxKw" value="${r.maxKw}" min="0" step="0.5"></label><label>냉방 용량(kW)<input class="f" type="number" data-rf="coolKw" value="${r.coolKw}" min="0" step="0.5"></label></div>
  <label>하중 한도(kg)<input class="f" type="number" data-rf="maxKg" value="${r.maxKg}" min="0" step="50"></label>
  <div class="rk-feeds"><div class="mute" style="font-size:12.5px">전원 급전 (A/B 이중화)</div>${r.feeds.map((f,i)=>`<div class="rk-fd"><input class="f" data-fd="${i}:name" value="${esc(f.name)}" aria-label="급전 이름"><input class="f" type="number" data-fd="${i}:cap" value="${f.cap}" step="100" aria-label="용량 W"><span class="mute">W</span></div>`).join('')}</div>
  <div class="acts" style="margin-top:4px"><button class="btn sm" type="button" data-act="dup-rack">복제</button><button class="btn sm danger" type="button" data-act="del-rack">삭제</button><span class="sp"></span><button class="btn sm pri" type="button" data-tab="rack">랙 편집 열기</button></div></div>`;
}
function rkRackFormWire(b){
 b.querySelectorAll('[data-rf]').forEach(i=>i.onchange=()=>{const r=rkR();if(!r)return;const k=i.dataset.rf;let v=i.type==='number'?+i.value:i.value;if(k==='u'&&v<Math.max(...r.items.filter(x=>x.u!=null).map(x=>x.u+x.h-1),4)){toast('warn','랙 높이','장비가 있는 높이보다 낮출 수 없어요');i.value=r.u;return}
  rkMut(r=>{r[k]=v})});
 b.querySelectorAll('[data-fd]').forEach(i=>i.onchange=()=>{const r=rkR();const [n,k]=i.dataset.fd.split(':');rkMut(r=>{r.feeds[+n][k]=k==='cap'?+i.value:i.value})});
}

/* ================= 2. 랙 편집 ================= */
const rkCatAll=()=>RK.CAT;
function rkCatList(){
 const q=RKS.q.trim().toLowerCase();
 return rkCatAll().filter(c=>(!RKS.kind||c.k===RKS.kind)&&(!q||(c.v+' '+c.m).toLowerCase().includes(q)));
}
function rkEdit(b,r,v){
 RKS.fitPx=Math.max(26,Math.min(40,Math.floor(((b.clientHeight||760)-120)/Math.min(r.u,42))));const px=RKS.zoom==='fit'?RKS.fitPx:RKS.zoom,unplaced=r.items.filter(i=>i.u==null);
 b.innerHTML=`<aside class="rk-l">
   <div class="seg rk-lt"><button type="button" data-left="cat" class="${RKS.left==='cat'?'on':''}">장비 카탈로그</button><button type="button" data-left="in" class="${RKS.left==='in'?'on':''}">랙 안 ${r.items.length}</button><button type="button" data-left="diag" class="${RKS.left==='diag'?'on':''}">검증 ${v.diags.filter(d=>d.sev!=='info').length}</button></div>
   <div class="rk-lb" id="rkLB">${RKS.left==='cat'?rkCatPanel():RKS.left==='in'?rkInPanel(r,unplaced):rkDiagPanel(v)}</div></aside>
  <main class="rk-c"><div class="rk-bar">
   <div class="seg"><button type="button" data-act="face" class="${RKS.face==='front'?'on':''}">앞면</button><button type="button" data-act="face" class="${RKS.face==='rear'?'on':''}">뒷면</button></div>
   <button class="btn sm ${RKS.cab?'on':''}" type="button" data-act="cab">케이블 선</button>
   <button class="ib" type="button" data-act="zout" title="축소" aria-label="축소"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M8 11h6"/></svg></button><button class="btn sm" type="button" data-act="zfit" title="화면에 맞추기">맞춤</button><button class="ib" type="button" data-act="zin" title="확대" aria-label="확대"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M8 11h6M11 8v6"/></svg></button>
   <span class="sp"></span><span class="mute" style="font-size:12.5px">${v.stats.usedU}/${r.u}U · ${v.stats.kw.toFixed(1)}kW · ${v.stats.kg}kg</span>
   <button class="btn sm" type="button" data-act="blanks">빈 칸 채우기</button><button class="btn sm" type="button" data-act="optimize">자동 배치</button>
  </div><div class="rk-stage" id="rkStage">${rkElev(r,v,{face:RKS.face,px,cab:RKS.cab,sel:RKS.sel,ports:rkPortsUsed(r)})}</div></main>
  <aside class="rk-r" id="rkInsp">${rkInspector(r,v)}</aside>`;
 rkEditWire(b,r);
}
function rkCatPanel(){
 const kinds=['',...Object.keys(RK.KIND)];const list=rkCatList();
 return `<input class="f" id="rkQ" placeholder="모델 · 제조사 검색" value="${esc(RKS.q)}" autocomplete="off">
  <div class="rk-kinds">${kinds.map(k=>`<button type="button" class="chip ${RKS.kind===k?'ok':''}" data-kind="${k}">${k?RK.KIND[k]:'전체'}</button>`).join('')}</div>
  <div class="rk-cat">${list.map(c=>`<div class="rk-ci" data-cat="${c.key}" title="끌어서 랙에 놓거나, 클릭해서 추가"><i style="background:${RK.KCOL[c.k]}"></i><div><b>${esc(c.m)}</b><span>${esc(c.v)} · ${c.h}U · ${c.w}W${c.ref?'':' · 사용자'}</span></div></div>`).join('')||'<p class="mute" style="padding:8px">검색 결과가 없어요</p>'}</div>
  <div class="acts"><button class="btn sm" type="button" data-act="custom">내 장비 만들기</button><button class="btn sm" type="button" data-act="import-topo">토폴로지에서 가져오기</button></div>
  <p class="mute rk-note">규격은 참고값이에요. 실제 도입 전에 제조사 데이터시트로 확인하고, 장비를 눌러 값을 고치세요.</p>`;
}
function rkInPanel(r,unplaced){
 const sorted=[...r.items].sort((a,b)=>(b.u??-1)-(a.u??-1));
 return `${unplaced.length?`<div class="rk-up"><b>미배치 ${unplaced.length}대</b><span class="mute">끌어서 랙에 놓으세요</span></div>`:''}
  <div class="rk-cat">${sorted.map(i=>`<div class="rk-ci ${i.id===RKS.sel?'on':''}" data-sel="${i.id}" data-un="${i.u==null?1:0}"><i style="background:${RK.KCOL[i.kind]||'#607d8b'}"></i><div><b>${esc(i.name)}</b><span>${i.u==null?'미배치':i.u+(i.h>1?'~'+RK.topU(i)+'U':'U')} · ${i.h}U · ${i.w}W${i.dev&&rkSt(i)==='down'?' · <em style="color:var(--bad)">장애</em>':''}</span></div></div>`).join('')||'<p class="mute" style="padding:8px">비어 있어요</p>'}</div>`;
}
function rkDiagPanel(v){
 const ds=v.diags;if(!ds.length)return '<div class="rk-ok"><svg viewBox="0 0 24 24" width="34"><circle cx="12" cy="12" r="10" fill="none" stroke="var(--ok)" stroke-width="2"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="var(--ok)" stroke-width="2.2"/></svg><b>5단계 검증 통과</b><span class="mute">범위 · 충돌 · 전원 · 케이블 · 열/무게</span></div>';
 const ST=['','범위','충돌 · 깊이','전원 · PoE','케이블','열 · 소음 · 무게'];
 return ST.map((n,s)=>{const L=ds.filter(d=>d.stage===s);return s&&L.length?`<div class="rk-ds"><h4>${s}. ${n}</h4>${L.map(d=>`<div class="rk-d ${d.sev}" ${d.items.length?`data-diag='${JSON.stringify(d.items)}'`:''}><span class="rk-dc">${d.code}</span><div><p>${esc(d.msg)}</p>${d.fix?`<small>${esc(d.fix)}</small>`:''}${d.action?`<button class="btn sm" type="button" data-fix='${JSON.stringify(d.action)}'>${d.action.t==='blank'?'패널로 채우기':d.action.t==='delcable'?'케이블 지우기':'빈 자리로 옮기기'}</button>`:''}</div></div>`).join('')}</div>`:''}).join('');
}
function rkInspector(r,v){
 const it=r.items.find(i=>i.id===RKS.sel);
 if(!it)return `<div class="card"><h2>랙 요약<small>${esc(r.name)}</small></h2>${rkMini(r,v)}</div>`;
 const nodes=(MT()?.nodes||[]).filter(n=>n.type&&!['cloud','internet','pc','user'].includes(n.type));
 const diag=v.diags.filter(d=>d.items.includes(it.id)&&d.sev!=='info');
 const st=rkSt(it);
 return `<div class="card rk-insp"><h2><i class="rk-kd" style="background:${RK.KCOL[it.kind]}"></i>${esc(it.name)}<small>${RK.KIND[it.kind]||''}</small></h2>
  ${diag.length?`<div class="rk-idg">${diag.map(d=>`<div class="rk-d ${d.sev}"><span class="rk-dc">${d.code}</span><p>${esc(d.msg)}</p></div>`).join('')}</div>`:''}
  <div class="form rk-form">
   <label>이름<input class="f" data-if="name" value="${esc(it.name)}" maxlength="80"></label>
   <label>FabricOps 장비 연결 <small class="mute">(상태 · 알람 연동)</small><select class="f" data-if="dev"><option value="">(연결 안 함)</option>${nodes.map(n=>`<option value="${esc(n.id)}" ${it.dev===n.id?'selected':''}>${esc(n.name)}${n.ip?' · '+esc(n.ip):''}</option>`).join('')}</select></label>
   ${it.dev?`<div class="rk-stt"><i style="background:${rkLed[st||'unk']}"></i>${{up:'정상',down:'장애',maint:'점검 중',unk:'상태 확인 중'}[st||'unk']}</div>`:''}
   <div class="rk-2"><label>위치(U, 아래 기준)<input class="f" type="number" data-if="u" value="${it.u??''}" min="1" max="${r.u}" placeholder="미배치"></label><label>높이(U)<input class="f" type="number" data-if="h" value="${it.h}" min="1" max="${r.u}"></label></div>
   <div class="rk-2"><label>평균 전력(W)<input class="f" type="number" data-if="w" value="${it.w}" min="0"></label><label>무게(kg)<input class="f" type="number" data-if="kg" value="${it.kg}" min="0" step="0.5"></label></div>
   <div class="rk-2"><label>깊이(mm)<input class="f" type="number" data-if="depth" value="${it.depth}" min="0" step="10"></label><label>소음(dB)<input class="f" type="number" data-if="db" value="${it.db}" min="0"></label></div>
   <div class="rk-2"><label>전원<select class="f" data-if="psu">${[['AB','A+B 이중'],['A','A 단독'],['B','B 단독'],['none','전원 없음']].map(([k,t])=>`<option value="${k}" ${it.psu===k?'selected':''}>${t}</option>`).join('')}</select></label>
    <label>바람<select class="f" data-if="air">${[['fb','앞→뒤'],['bf','뒤→앞'],['side','좌↔우'],['none','없음']].map(([k,t])=>`<option value="${k}" ${it.air===k?'selected':''}>${t}</option>`).join('')}</select></label></div>
   <div class="rk-2"><label>포트가 있는 면<select class="f" data-if="face"><option value="front" ${it.face!=='rear'?'selected':''}>앞면</option><option value="rear" ${it.face==='rear'?'selected':''}>뒷면</option></select></label>
    <label>장착 레일<select class="f" data-if="side" title="얕은 장비 두 대를 같은 U의 앞 · 뒤에 나눠 달 때 '앞'과 '뒤'를 쓰세요">${[['full','앞 레일'],['front','앞 레일 (뒤 칸 공유)'],['rear','뒤 레일 (앞 칸 공유)']].map(([k,t])=>`<option value="${k}" ${(it.side||'full')===k?'selected':''}>${t}</option>`).join('')}</select></label></div>
   <div class="rk-2"><label>PoE 공급(W)<input class="f" type="number" data-if="poe" value="${it.poe||0}" min="0"></label><label>PoE 사용(W)<input class="f" type="number" data-if="poeUse" value="${it.poeUse||0}" min="0"></label></div>
   ${rkPortEditor(r,it)}
   <label>메모<input class="f" data-if="note" value="${esc(it.note||'')}" maxlength="300"></label>
   <div class="acts"><button class="btn sm" type="button" data-act="dup">복제</button><button class="btn sm" type="button" data-act="unplace">미배치로</button><button class="btn sm" type="button" data-act="savecat">카탈로그에 저장</button><span class="sp"></span><button class="btn sm danger" type="button" data-act="del">삭제</button></div>
  </div></div>`;
}
function rkPortEditor(r,it){
 const cabs=r.cables.filter(c=>c.a.i===it.id||c.b.i===it.id),nm=id=>r.items.find(i=>i.id===id)?.name||'?';
 const gs=(it.ports||[]).map(g=>{const used=cabs.filter(c=>(c.a.i===it.id&&c.a.p.split(':')[0]===g.id)||(c.b.i===it.id&&c.b.p.split(':')[0]===g.id)).length;
  return `<div class="rk-pgr"><span><b>${esc(g.kind.toUpperCase())}</b> × ${g.n} <span class="mute">${g.g}G${used?' · 연결 '+used:''}</span></span><span class="rk-pgb"><button class="ib sm" type="button" data-act="pg-minus" data-g="${g.id}" title="포트 1개 줄이기" aria-label="${esc(g.kind)} 포트 1개 줄이기">−</button><button class="ib sm" type="button" data-act="pg-plus" data-g="${g.id}" title="포트 1개 늘리기" aria-label="${esc(g.kind)} 포트 1개 늘리기">+</button><button class="ib sm danger" type="button" data-act="pg-del" data-g="${g.id}" title="이 포트 묶음 삭제" aria-label="${esc(g.kind)} 포트 묶음 삭제">✕</button></span></div>`}).join('');
 const cl=cabs.map(c=>{const mine=c.a.i===it.id?c.a:c.b,peer=c.a.i===it.id?c.b:c.a;
  return `<div class="rk-pgr"><span><b>${esc(mine.p)}</b> → ${esc(c.b.r&&peer===c.b?'다른 랙':nm(peer.i))} <span class="mute">${esc(peer.p)}</span></span><button class="btn sm" type="button" data-act="cab-del" data-id="${c.id}">끊기</button></div>`}).join('');
 return `<div class="rk-pe"><div class="rk-peh">포트<small>${(it.ports||[]).reduce((a,g)=>a+g.n,0)}개</small></div>${gs||'<p class="mute" style="margin:2px 0">포트가 없어요</p>'}
  <div class="rk-pga"><select class="f" id="rkPgK" aria-label="추가할 포트 종류">${['rj45','sfp','sfp+','sfp28','qsfp28','lc','console'].map(k=>`<option value="${k}">${k.toUpperCase()}</option>`).join('')}</select><input class="f" type="number" id="rkPgN" value="4" min="1" max="128" aria-label="개수"><button class="btn sm" type="button" data-act="pg-add">포트 추가</button></div>
  <div class="rk-peh">연결<small>${cabs.length}개</small></div>${cl||'<p class="mute" style="margin:2px 0">연결된 케이블이 없어요. 랙 그림에서 포트를 끌어 연결하세요</p>'}</div>`;
}
function rkMini(r,v){
 const s=v.stats;const bar=(p,l)=>`<div class="rk-m"><span>${l}</span><div class="bar"><i class="${p>1?'b':p>.8?'w':''}" style="width:${Math.min(100,p*100)}%"></i></div><b>${Math.round(p*100)}%</b></div>`;
 return `${bar(s.usedU/r.u,'공간')}${bar(s.powerPct,'전력')}${bar(s.heatPct,'발열')}${bar(r.maxKg?s.kg/r.maxKg:0,'무게')}<div class="rk-kv"><span>${s.watt}W · ${s.btu.toLocaleString()} BTU/h</span><span>${s.kg}kg</span><span>${s.db?s.db+'dB':'-'}</span></div><p class="mute rk-note">장비를 누르면 속성을 고칠 수 있어요. 끌어서 옮기고 ↑↓ 키로 1U씩 움직여요. 포트를 끌어 다른 포트에 놓으면 케이블이 연결돼요.</p>`;
}

/* ----- 정면도 SVG (화면 · 내보내기 공용) ----- */
function rkElev(r,v,o){
 const px=o.px,W=Math.round(px*RK.RAIL_MM/RK.U_MM),L=o.cab?84:34,RL=o.cab?96:34,rail=11,padT=26,padB=16,total=L+rail+W+rail+RL,H=padT+r.u*px+padB;
 const y=u=>padT+(r.u-u)*px,x0=L+rail;if(!o.static)RKS.geoX0=x0;
 const dmap={};v.diags.forEach(d=>d.items.forEach(id=>{const c=dmap[id];if(!c||(d.sev==='error'))dmap[id]=d.sev}));
 const gid=k=>'rkg'+k;
 let s=`<svg class="rk-svg" id="rkSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${H}" width="${total}" height="${H}" font-family="JetBrains Mono,ui-monospace,Menlo,Consolas,monospace" role="img" aria-label="${esc(r.name)} ${o.face==='front'?'앞면':'뒷면'}">
 <defs>${Object.entries(RK.KCOL).map(([k,c])=>`<linearGradient id="${gid(k)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset=".08" stop-color="${c}" stop-opacity=".62"/><stop offset="1" stop-color="${c}" stop-opacity=".38"/></linearGradient>`).join('')}
 <linearGradient id="rkrail" x1="0" x2="1"><stop offset="0" stop-color="#3b4348"/><stop offset=".5" stop-color="#232a2e"/><stop offset="1" stop-color="#3b4348"/></linearGradient>
 <pattern id="rkhatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#1a1f22"/><line x1="0" y1="0" x2="0" y2="6" stroke="#2b3236" stroke-width="2"/></pattern></defs>
 <rect x="${L-2}" y="${padT-8}" width="${W+rail*2+4}" height="${r.u*px+16}" rx="5" fill="#0c0f10" stroke="#3a4247"/>
 <rect x="${L}" y="${padT}" width="${rail}" height="${r.u*px}" fill="url(#rkrail)"/><rect x="${x0+W}" y="${padT}" width="${rail}" height="${r.u*px}" fill="url(#rkrail)"/>
 <rect x="${x0}" y="${padT}" width="${W}" height="${r.u*px}" fill="#0f1315"/>`;
 for(let u=1;u<=r.u;u++){const yy=y(u),lab=px>=22||u%5===0||u===1;
  s+=`<line x1="${x0}" x2="${x0+W}" y1="${yy}" y2="${yy}" stroke="#1d2427"/>`;
  if(lab)s+=`<text x="${L-5}" y="${yy+px/2+3.5}" text-anchor="end" font-size="${px>=26?10.5:9.5}" fill="#6f7a7f">${u}</text><text x="${x0+W+rail+5}" y="${yy+px/2+3.5}" font-size="${px>=26?10.5:9.5}" fill="#6f7a7f">${u}</text>`;
  s+=`<circle cx="${L+rail/2}" cy="${yy+px/2}" r="1.6" fill="#0a0c0d"/><circle cx="${x0+W+rail/2}" cy="${yy+px/2}" r="1.6" fill="#0a0c0d"/>`;
  if(o.drop)s+=`<rect class="rk-slot" data-u="${u}" x="${x0}" y="${yy}" width="${W}" height="${px}" fill="transparent"/>`}
 const placed=RK.rackH(r),lanes=[];
 if(!o.static){const nm={};r.items.forEach(i=>nm[i.id]=i.name);o.peers={};r.cables.forEach(c=>{o.peers[c.a.i+'|'+c.a.p]=(c.b.r?'다른 랙 ':'')+(nm[c.b.i]||'?')+' '+c.b.p;if(!c.b.r)o.peers[c.b.i+'|'+c.b.p]=(nm[c.a.i]||'?')+' '+c.a.p})}
 placed.forEach(it=>{
  const top=y(RK.topU(it)),h=it.h*px,sev=dmap[it.id],selc=it.id===o.sel,ports=it.face===o.face;
  const half=it.side==='front'||it.side==='rear';
  s+=`<g class="rk-it${selc?' on':''}" data-id="${it.id}" ${o.static?'':'tabindex="0"'}><rect x="${x0+1}" y="${top+1}" width="${W-2}" height="${h-2}" rx="2.5" fill="${it.kind==='blank'?'url(#rkhatch)':`url(#${gid(it.kind)})`}" stroke="${selc?'#ffe600':sev==='error'?'#ff5a4e':sev==='warn'?'#ffb020':'#00000066'}" stroke-width="${selc||sev?1.8:1}" ${sev&&!selc?'stroke-dasharray="4 2"':''}/>`;
  if(it.kind!=='blank'){
   s+=`<rect x="${x0+1}" y="${top+1}" width="3" height="${h-2}" fill="${RK.KCOL[it.kind]}"/>`;
   const fs=Math.min(12,Math.max(8.5,px*0.36));
   s+=`<text x="${x0+9}" y="${top+Math.min(h/2+fs/3,fs+5)}" font-size="${fs}" font-weight="700" fill="#f2f5f3" paint-order="stroke" stroke="#00000070" stroke-width="2">${esc((it.name||'').slice(0,22))}</text>`;
   if(h>=px*2)s+=`<text x="${x0+9}" y="${top+fs+px*0.55+4}" font-size="${Math.max(8,fs-2)}" fill="#dfe6e2" opacity=".75">${esc((it.vendor?it.vendor+' ':'')+it.model).slice(0,34)}</text>`;
   const st=rkSt(it);
   s+=`<circle data-led="${it.id}" cx="${x0+W-9}" cy="${top+9}" r="3.2" fill="${st?rkLed[st]:'#3d4549'}" ${st==='down'?'class="pulse"':''}/>`;
   s+=rkFace(it,x0,top,W,h,px,ports,o);
  }
  s+='</g>';
 });
 if(o.cab){
  // 실무 배선: 포트 → 가까운 수평 정리대(없으면 장비 아래 틈) → 오른쪽 세로 통로 → 상대 장비. 3U 안의 같은 면 포트끼리는 짧은 점퍼
  const idx={};placed.forEach(i=>idx[i.id]=i);const mg=placed.filter(i=>i.kind==='mgr');let n=0;s+='<g class="rk-cabs" pointer-events="none">';
  const pc=(it,pid)=>{const q=RK.portLayout(it)[pid],top=y(RK.topU(it)),h=it.h*px;return q?{x:x0+(q.fx+q.fw/2)*W,y:top+(q.fy+q.fh/2)*h,vis:it.face===o.face}:null};
  const trayY=(it,py)=>{const m=mg.filter(x=>Math.abs(x.u-it.u)<=3).sort((p,q)=>Math.abs(p.u-it.u)-Math.abs(q.u-it.u))[0];return m?y(RK.topU(m))+m.h*px/2:(py<y(RK.topU(it))+it.h*px/2?y(RK.topU(it)):y(RK.topU(it))+it.h*px)};
  r.cables.forEach(c=>{const a=idx[c.a.i],b=idx[c.b.i];if(!a||!b)return;const A=pc(a,c.a.p),B=pc(b,c.b.p);if(!A||!B||(!A.vis&&!B.vis))return;
   const adj=RK.adjacent(r,a,b),right=(A.x+B.x)/2>=x0+W/2,k8=n++%7,lane=right?x0+W+rail+8+k8*8:L-28-k8*7;
   const col=c.color||'#2f9bd6',st=`fill="none" stroke="${col}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" opacity=".9"`;
   if(A.vis&&B.vis&&adj&&Math.abs(A.y-B.y)<=px*2.2&&Math.abs(A.x-B.x)<W*0.5){const k=Math.max(10,Math.abs(A.y-B.y)*0.5);
    s+=`<path d="M${A.x} ${A.y} C${A.x+k} ${A.y+k*0.4} ${B.x+k} ${B.y-k*0.4} ${B.x} ${B.y}" ${st}/>`}
   else{const seg=(P,it)=>{const ty=trayY(it,P.y);return `M${P.x} ${P.y} V${ty} H${lane}`};
    if(A.vis&&B.vis){const ta=trayY(a,A.y),tb=trayY(b,B.y);s+=Math.abs(ta-tb)<1?`<path d="M${A.x} ${A.y} V${ta} H${B.x} V${B.y}" ${st}/>`:`<path d="${seg(A,a)} V${tb} H${B.x} V${B.y}" ${st}/>`}
    else{const P=A.vis?A:B,it=A.vis?a:b,ty=trayY(it,P.y);s+=`<path d="${seg(P,it)}" ${st}/><path d="M${lane} ${ty} v14" fill="none" stroke="${col}" stroke-width="1.7" stroke-dasharray="2 2"/><text x="${lane+(right?3:-9)}" y="${ty+22}" font-size="8.5" fill="${col}">${o.face==='front'?'뒤':'앞'}</text>`}}
   s+=`<circle cx="${A.vis?A.x:B.x}" cy="${A.vis?A.y:B.y}" r="1.8" fill="${col}"/>`+(A.vis&&B.vis?`<circle cx="${B.x}" cy="${B.y}" r="1.8" fill="${col}"/>`:'')});
  s+='</g>';
 }
 s+=`<text x="${total/2}" y="14" text-anchor="middle" font-size="11" fill="#9aa3a0" font-weight="700">${esc(r.name)} · ${o.face==='front'?'앞면':'뒷면'}</text><g id="rkGhost"></g><g id="rkWire" pointer-events="none"></g></svg>`;
 return s;
}
function rkFace(it,x0,top,W,h,px,ports,o){
 let s='';const x1=x0+W-18,x=x0+Math.min(W*0.34,118);
 if(!ports){ // 포트 없는 면: 서버 앞면은 드라이브 베이, 그 외는 전원 · 팬
  if(['server','storage'].includes(it.kind)&&h>=px*1){const bays=it.h>=2?12:8,bw=(W-80)/bays;for(let i=0;i<bays;i++)s+=`<rect x="${x0+60+i*bw}" y="${top+h*0.28}" width="${bw-3}" height="${h*0.44}" rx="1.5" fill="#0d1113" stroke="#ffffff22"/>`}
  else if(!['patch','fiber','mgr','kvm','shelf'].includes(it.kind)){s+=`<rect x="${x1-26}" y="${top+h*0.25}" width="22" height="${h*0.5}" rx="2" fill="#0d1113" stroke="#ffffff30"/>`;for(let i=0;i<2;i++)s+=`<circle cx="${x1-70+i*22}" cy="${top+h/2}" r="${Math.min(h*0.22,8)}" fill="none" stroke="#ffffff30"/>`}
  return s;
 }
 const L=RK.portLayout(it);
 Object.entries(L).forEach(([pid,q])=>{const cab=o.ports?o.ports[it.id+'|'+pid]:null,px0=x0+q.fx*W,py0=top+q.fy*h,bw=q.fw*W,bh=q.fh*h;
   const live=!o.static,pr=live&&o.peers?o.peers[it.id+'|'+pid]:null,g=(it.ports||[]).find(x=>x.id===pid.split(':')[0]);
   s+=`<rect ${live?`class="rk-port${cab?' used':''}" data-port="${it.id}|${pid}" data-pk="${q.kind}"`:''} x="${px0}" y="${py0}" width="${bw}" height="${bh}" rx="1" fill="${cab||'#0b0e0f'}" stroke="${cab?'#ffffffaa':'#ffffff3a'}" stroke-width=".6">${live?`<title>${esc(it.name)} ${pid} (${q.kind.toUpperCase()} ${g?g.g:''}G)${pr?' → '+esc(pr)+' · 눌러서 연결 끊기':' · 끌어서 다른 포트에 연결'}</title>`:''}</rect>`});
 return s;
}
function rkPortsUsed(r){const m={};r.cables.forEach(c=>{m[c.a.i+'|'+c.a.p]=c.color||'#2f9bd6';if(!c.b.r)m[c.b.i+'|'+c.b.p]=c.color||'#2f9bd6'});return m}

/* ----- 편집 상호작용: 끌어서 놓기 ----- */
function rkEditWire(b,r){
 const q=$('#rkQ');if(q)q.oninput=()=>{RKS.q=q.value;const l=$('#rkLB .rk-cat');if(l){l.innerHTML=rkCatList().map(c=>`<div class="rk-ci" data-cat="${c.key}" title="끌어서 랙에 놓거나, 클릭해서 추가"><i style="background:${RK.KCOL[c.k]}"></i><div><b>${esc(c.m)}</b><span>${esc(c.v)} · ${c.h}U · ${c.w}W${c.ref?'':' · 사용자'}</span></div></div>`).join('')||'<p class="mute" style="padding:8px">검색 결과가 없어요</p>';if(rkEditWire.bindCat)rkEditWire.bindCat()}};
 const stage=$('#rkStage'),svg=$('#rkSvg');
 if(stage&&!RKS._sc){const pl=RK.rackH(r);if(pl.length){const top=Math.max(...pl.map(i=>RK.topU(i))),y=26+(r.u-top)*(RKS.zoom==='fit'?RKS.fitPx:RKS.zoom);stage.scrollTop=Math.max(0,y-70)}}
 const px=RKS.zoom==='fit'?RKS.fitPx:RKS.zoom,padT=26;
 const slotAt=(cy,grabH,h)=>{const rc=svg.getBoundingClientRect(),sc=rc.height/svg.viewBox.baseVal.height;const yy=(cy-rc.top)/sc-padT-(grabH||0);const topIdx=Math.round(yy/px);let nu=r.u-topIdx-h+1;return Math.max(1,Math.min(r.u-h+1,nu))};
 const ghost=(u,h,ok,snap)=>{const g=$('#rkGhost');if(!g)return;if(u==null){g.innerHTML='';return}const W=Math.round(px*RK.RAIL_MM/RK.U_MM);g.innerHTML=`<rect x="${RKS.geoX0||45}" y="${padT+(r.u-(u+h-1))*px}" width="${W}" height="${h*px}" rx="3" fill="${ok?'#3ccf7e':'#ff5a4e'}" opacity=".28" stroke="${ok?'#3ccf7e':'#ff5a4e'}" stroke-width="2" stroke-dasharray="${snap?'5 3':'0'}"/>`};
 const fits=(u,h,skip)=>{if(u<1||u+h-1>r.u)return false;const o=RK.occupancy(r,skip);for(let k=0;k<h;k++)if(o[u+k])return false;return true};
 const startDrag=(e,info)=>{ // info:{h,label,color,onDrop,skip,grab}
  const el=document.createElement('div');el.className='rk-gh';el.style.background=info.color;el.textContent=info.label;document.body.appendChild(el);
  let moved=false;const sx=e.clientX,sy=e.clientY;
  const mv=ev=>{if(!moved&&Math.abs(ev.clientX-sx)+Math.abs(ev.clientY-sy)<5)return;moved=true;el.style.display='block';el.style.left=ev.clientX+12+'px';el.style.top=ev.clientY+8+'px';
   const rc=svg.getBoundingClientRect();if(ev.clientX<rc.left-30||ev.clientX>rc.right+30||ev.clientY<rc.top||ev.clientY>rc.bottom){ghost(null);info.u=null;return}
   let u=slotAt(ev.clientY,info.grab,info.h),ok=fits(u,info.h,info.skip),snap=false;if(!ok){const s=RK.findSlot(r,info.h,{near:u,skip:info.skip});if(s!=null){u=s;ok=true;snap=true}}
   info.u=ok?u:null;ghost(u,info.h,ok,snap)};
  const up=ev=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',up);el.remove();ghost(null);if(moved&&info.u!=null)info.onDrop(info.u);else if(!moved&&info.onClick)info.onClick();else if(moved&&info.u==null&&info.onMiss)info.onMiss()};
  addEventListener('pointermove',mv);addEventListener('pointerup',up)};
 const bindCat=()=>{b.querySelectorAll('.rk-ci[data-cat]').forEach(c=>c.onpointerdown=e=>{e.preventDefault();const cat=RK.CAT.find(x=>x.key===c.dataset.cat);if(!cat)return;
  startDrag(e,{h:cat.h,label:cat.m,color:RK.KCOL[cat.k],grab:cat.h*px/2,
   onDrop:u=>rkMut(r=>{const it=RK.fromCatalog(cat,{u});r.items.push(it);RKS.sel=it.id}),
   onClick:()=>{const u=RK.findSlot(r,cat.h,{near:(rkR().items.find(i=>i.id===RKS.sel)?.u)||1});if(u==null){toast('warn','자리 없음','빈 자리가 없어요. 더 높은 랙이 필요하거나 장비를 정리하세요');return}rkMut(r=>{const it=RK.fromCatalog(cat,{u});r.items.push(it);RKS.sel=it.id})}})});};
 bindCat();rkEditWire.bindCat=bindCat;
 b.querySelectorAll('.rk-ci[data-sel]').forEach(c=>c.onpointerdown=e=>{const it=r.items.find(i=>i.id===c.dataset.sel);if(!it)return;
  startDrag(e,{h:it.h,label:it.name,color:RK.KCOL[it.kind],skip:it.id,grab:it.h*px/2,onDrop:u=>rkMut(r=>{it.u=u;RKS.sel=it.id}),onClick:()=>{RKS.sel=it.id;rkRender()}})});
 if(svg){
  svg.onpointerdown=e=>{const pt=e.target.closest('.rk-port');if(pt&&e.button===0){e.preventDefault();e.stopPropagation();rkPortDrag(e,svg,r,pt);return}
   const g=e.target.closest('.rk-it');if(!g){if(RKS.sel){RKS.sel=null;rkRender()}return}
   const it=r.items.find(i=>i.id===g.dataset.id);if(!it)return;
   const rc=svg.getBoundingClientRect(),sc=rc.height/svg.viewBox.baseVal.height,topY=rc.top+(26+(r.u-RK.topU(it))*px)*sc;
   startDrag(e,{h:it.h,label:it.name,color:RK.KCOL[it.kind],skip:it.id,grab:(e.clientY-topY)/sc,onDrop:u=>{if(u!==it.u)rkMut(r=>{it.u=u});RKS.sel=it.id;rkRender()},onClick:()=>{RKS.sel=it.id;rkRender()}})};
  svg.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){const g=e.target.closest('.rk-it');if(g){RKS.sel=g.dataset.id;rkRender()}}};
  svg.oncontextmenu=e=>{const pt=e.target.closest('.rk-port.used');if(pt){e.preventDefault();const [i,p]=pt.dataset.port.split('|');rkPortMenu(e,r,i,p);return}
   const g=e.target.closest('.rk-it');if(!g)return;e.preventDefault();RKS.sel=g.dataset.id;
   menu(e.clientX,e.clientY,[{t:'복제',f:()=>rkAct('dup')},{t:'앞/뒤 포트면 바꾸기',f:()=>{const it=r.items.find(i=>i.id===RKS.sel);rkMut(r=>{it.face=it.face==='rear'?'front':'rear'})}},{t:'미배치로 빼기',f:()=>rkAct('unplace')},'-',{t:'삭제',f:()=>rkAct('del')}]);rkRender()};
 }
 b.querySelectorAll('[data-if]').forEach(i=>i.onchange=()=>{const it=r.items.find(x=>x.id===RKS.sel);if(!it)return;const k=i.dataset.if;let v=i.type==='number'?(i.value===''?null:+i.value):i.value;
  if(k==='u'||k==='h'){const nu=k==='u'?v:it.u,nh=k==='h'?v:it.h;if(nu!=null){if(!fits(nu,nh,it.id)){toast('warn','배치 불가','그 자리는 이미 쓰고 있거나 랙을 벗어나요');i.value=it[k]??'';return}}}
  rkMut(r=>{it[k]=v;if(k==='dev'&&v){const n=mnode(v);if(n&&(!it.name||it.name===it.model))it.name=n.name}},{})});
}

/* ----- 사용자 장비 · 토폴로지 가져오기 · 자동 배치 ----- */
function rkSaveCat(it){
 const c={vendor:it.vendor||'사용자',model:it.name,kind:it.kind,h:it.h,depth:it.depth,w:it.w,wmax:it.wmax,kg:it.kg,air:it.air,db:it.db,poe:it.poe,poeUse:it.poeUse,psu:it.psu,face:it.face,ports:it.ports,id:rkUid('x'),name:it.name,u:null};
 rkCatAdd(c);
}
async function rkCatAdd(c){
 try{let o;if(S.mode==='live')o=await api('rack/catalog',{method:'POST',body:JSON.stringify(c)});else{o={...c,key:'cu-'+Date.now(),m:c.model,v:c.vendor,k:c.kind};RKS.custom.push(o);lsSet(rkCatKey,RKS.custom)}
  RK.CAT.push({key:o.key,v:o.vendor||o.v,m:o.model||o.m,k:o.kind||o.k,h:o.h,depth:o.depth,w:o.w,kg:o.kg,wmax:o.wmax,air:o.air,db:o.db,ports:o.ports||[],poe:o.poe||0,poeUse:o.poeUse||0,psu:o.psu,face:o.face,ref:false});
  toast('ok','카탈로그',`"${o.model||o.m}" 을(를) 저장했어요`);rkRender()}catch(e){toast('crit','카탈로그',e.message)}
}
function rkCustomDlg(){
 dialog(`<h3>내 장비 만들기</h3><div class="form rk-form"><label>모델 이름<input class="f" name="m" required maxlength="80"></label><div class="rk-2"><label>제조사<input class="f" name="v" maxlength="40"></label><label>종류<select class="f" name="k">${Object.entries(RK.KIND).map(([k,t])=>`<option value="${k}">${t}</option>`).join('')}</select></label></div>
  <div class="rk-2"><label>높이(U)<input class="f" type="number" name="h" value="1" min="1" max="42"></label><label>깊이(mm)<input class="f" type="number" name="d" value="600" min="0"></label></div>
  <div class="rk-2"><label>평균 전력(W)<input class="f" type="number" name="w" value="200" min="0"></label><label>무게(kg)<input class="f" type="number" name="kg" value="10" min="0" step="0.5"></label></div>
  <label>RJ45 포트 수 <input class="f" type="number" name="rj" value="0" min="0" max="96"></label><label>SFP+ (10G) 포트 수 <input class="f" type="number" name="sp" value="0" min="0" max="96"></label></div>
  <p class="mute" style="font-size:12.5px;margin:0">데이터시트의 값을 넣으세요. 저장하면 카탈로그에 "사용자" 장비로 남아요.</p>
  <div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">저장</button></div>`,async f=>{
  const ports=[];if(+f.rj.value)ports.push({id:'e',kind:'rj45',n:+f.rj.value,g:1});if(+f.sp.value)ports.push({id:'u',kind:'sfp+',n:+f.sp.value,g:10});
  await rkCatAdd({vendor:f.v.value||'사용자',model:f.m.value,kind:f.k.value,h:+f.h.value,depth:+f.d.value,w:+f.w.value,wmax:Math.round(+f.w.value*1.5),kg:+f.kg.value,air:'fb',db:50,poe:0,poeUse:0,psu:'AB',face:'front',ports,id:rkUid('x'),name:f.m.value})});
}
function rkTopoDlg(r){
 const used=new Set(RKS.racks.flatMap(x=>x.items.map(i=>i.dev)).filter(Boolean));
 const ns=(MT()?.nodes||[]).map(n=>({n,it:RK.guessFromNode(n)})).filter(x=>x.it);
 if(!ns.length){toast('warn','가져오기','가져올 수 있는 장비가 없어요. 장비 종류 · 모델을 먼저 지정하세요');return}
 dialog(`<h3>토폴로지에서 장비 가져오기</h3><p class="mute" style="margin:0;font-size:13px">관제 중인 장비를 "미배치"로 가져옵니다. 모델이 카탈로그와 같으면 규격을 그대로 쓰고, 아니면 종류별 기본값을 써요. 가져온 뒤 랙에 끌어다 놓으세요. 상태·알람이 자동 연동돼요.</p>
  <div class="rk-pick">${ns.map(({n,it})=>`<label class="ck"><input type="checkbox" name="n" value="${esc(n.id)}" ${used.has(n.id)?'disabled':'checked'}> <b>${esc(n.name)}</b> <span class="mute">${esc(n.vendor||'')} ${esc(n.model||'')} · ${it.h}U${used.has(n.id)?' · 이미 배치됨':''}</span></label>`).join('')}</div>
  <div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">가져오기</button></div>`,f=>{
  const ids=[...f.querySelectorAll('input[name=n]:checked')].map(x=>x.value);if(!ids.length)return false;
  rkMut(r=>{ids.forEach(id=>{const n=MT().nodes.find(x=>x.id===id);const it=RK.guessFromNode(n);if(it)r.items.push(it)})});RKS.left='in';rkRender();toast('ok','가져오기',ids.length+'대를 미배치로 가져왔어요')});
}
function rkOptDlg(r){
 const o=RK.optimize(r);
 if(!o.moves.length){toast('ok','자동 배치','이미 권장 배치예요');return}
 const by=Object.fromEntries(r.items.map(i=>[i.id,i]));
 dialog(`<h3>자동 배치 제안</h3><p class="mute" style="margin:0;font-size:13px">무거운 장비(UPS · 스토리지 · 서버)는 아래로, 네트워크 · 패치는 위로 모읍니다. 빈 칸은 위쪽에 모여요.${o.fits?'':' <b style="color:var(--bad)">장비가 랙보다 커서 일부는 못 들어가요.</b>'}</p>
  <div class="rk-pick" style="max-height:260px">${o.moves.map(m=>`<div style="display:flex;gap:8px"><b>${esc(by[m.id].name)}</b><span class="mute">${m.from??'미배치'}U → <b style="color:var(--ink)">${m.to}U</b></span></div>`).join('')}</div>
  <div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri" ${o.fits?'':'disabled'}>적용 (${o.moves.length}대 이동)</button></div>`,()=>{rkMut(r=>RK.applyMoves(r,o.moves));toast('ok','자동 배치','적용했어요. 되돌리기(Ctrl+Z)로 취소할 수 있어요')});
}
function rkRackDlg(r){
 const isNew=!r;const x=r||RK.newRack({name:'R'+String(RKS.racks.length+1).padStart(2,'0'),room:rkR()?.room||'전산실 1',x:Math.max(0,...RKS.racks.filter(q=>q.room===(rkR()?.room||'')).map(q=>q.x+1),0)});
 dialog(`<h3>${isNew?'랙 만들기':'랙 설정'}</h3><div class="form rk-form"><label>이름<input class="f" name="name" value="${esc(x.name)}" required maxlength="60"></label><label>방 (전산실)<input class="f" name="room" value="${esc(x.room)}" maxlength="60"></label>
  <div class="rk-2"><label>높이(U)<select class="f" name="u">${[12,22,24,27,32,37,42,45,47,48].map(n=>`<option ${x.u===n?'selected':''}>${n}</option>`).join('')}</select></label><label>깊이(mm)<select class="f" name="depth">${[600,800,1000,1070,1200].map(n=>`<option ${x.depth===n?'selected':''}>${n}</option>`).join('')}</select></label></div></div>
  <div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">${isNew?'만들기':'저장'}</button></div>`,f=>{
  const o={name:f.name.value,room:f.room.value,u:+f.u.value,depth:+f.depth.value};
  if(isNew){const n=RK.newRack({...x,...o});RKS.racks.push(n);RKS.cur=n.id;RKS.tab='rack';rkSave(n);rkRender()}else rkMut(r=>Object.assign(r,o))});
}
function rkImportDlg(){
 dialog(`<h3>JSON 가져오기</h3><p class="mute" style="margin:0;font-size:13px">내보내기로 받은 랙 JSON 을 붙여 넣으세요. 같은 id 의 랙은 덮어씁니다.</p><textarea class="f mono" name="j" rows="10" spellcheck="false" required></textarea><p class="err" id="rkJe"></p>
  <div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">가져오기</button></div>`,async f=>{
  let j;try{j=JSON.parse(f.j.value)}catch(e){$('#rkJe').textContent='JSON 형식이 아니에요';return false}
  const L0=Array.isArray(j)?j:(j&&j.racks)||[j];if(!Array.isArray(L0)||!L0.length||L0.length>300){$('#rkJe').textContent='랙 형식이 아니에요';return false}
  const L=L0.map(RK.sanitizeRack);if(!L.every(Boolean)){$('#rkJe').textContent='랙 형식이 아니에요 (id 는 영문 · 숫자 · _ - 만)';return false}
  for(const x of L){const i=RKS.racks.findIndex(y=>y.id===x.id);if(i>=0)RKS.racks[i]=Object.assign(x,{rev:RKS.racks[i].rev});else RKS.racks.push(x);rkSave(x)}
  RKS.cur=L[0].id;RKS.vc.clear();rkRender();toast('ok','가져오기',L.length+'개 랙')});
}

/* ================= 3. 3D ================= */
function rk3d(b,r,v){
 b.innerHTML=`<main class="rk-c rk-3dbox"><div class="rk-bar"><div class="seg" id="rk3cam">${[['iso','비스듬히'],['front','앞'],['rear','뒤'],['side','옆'],['top','위']].map(([k,t])=>`<button type="button" data-cam="${k}">${t}</button>`).join('')}</div>
   <label class="ck"><input type="checkbox" id="rk3d"> 문 닫기</label><label class="ck"><input type="checkbox" id="rk3x"> 투명</label><label class="ck"><input type="checkbox" id="rk3c" checked> 케이블</label><label class="ck"><input type="checkbox" id="rk3s" checked> 상태색</label>
   <span class="sp"></span><span class="mute" style="font-size:12.5px">끌기: 회전 · 휠: 마우스 쪽으로 확대 · Shift+휠 · ↑↓ · 오른쪽 막대: 위아래 · 오른쪽 끌기: 이동 · 장비 두 번 클릭: 다가가기</span></div>
  <div class="rk-3d" id="rk3"><div class="empty-s" id="rk3msg">3D 불러오는 중…</div></div></main><aside class="rk-r" id="rkInsp">${rkInspector(r,v)}</aside>`;
 const go=()=>{if(!window.THREE||!window.RK3D){$('#rk3msg').textContent='3D 라이브러리를 불러오지 못했어요 (vendor/three.min.js)';return}
  $('#rk3msg')?.remove();RK3D.mount($('#rk3'),r,{status:rkSt,onPick:id=>{RKS.sel=id;const i=$('#rkInsp');if(i){i.innerHTML=rkInspector(r,rkV(r));rkInspWire(i,r)}},sel:RKS.sel});
  const opt=()=>RK3D.set({doors:$('#rk3d').checked,xray:$('#rk3x').checked,cables:$('#rk3c').checked,status:$('#rk3s').checked});
  ['rk3d','rk3x','rk3c','rk3s'].forEach(i=>$('#'+i).onchange=opt);opt();
  b.querySelectorAll('[data-cam]').forEach(x=>x.onclick=()=>RK3D.cam(x.dataset.cam))};
 go();
}
function rkInspWire(i,r){i.querySelectorAll('[data-if]').forEach(x=>x.onchange=()=>{const it=r.items.find(y=>y.id===RKS.sel);if(!it)return;const k=x.dataset.if;rkMut(r=>{it[k]=x.type==='number'?+x.value:x.value},{})})}

/* ================= 4. 전력 · 발열 ================= */
function rkPower(b,r,v){
 const s=v.stats,fe=Object.values(s.feeds);
 const gauge=(p,t0,sub0,cls,t=esc(t0),sub=esc(sub0))=>`<div class="rk-g"><svg viewBox="0 0 120 70" width="140"><path d="M10 62A50 50 0 0 1 110 62" fill="none" stroke="var(--p3)" stroke-width="10" stroke-linecap="round"/><path d="M10 62A50 50 0 0 1 110 62" fill="none" stroke="${p>1?'var(--bad)':p>.8?'var(--warn)':'var(--ok)'}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${Math.min(1,p)*157} 157"/><text x="60" y="56" text-anchor="middle" font-size="19" font-weight="700" fill="var(--ink)">${Math.round(p*100)}%</text></svg><b>${t}</b><span class="mute">${sub}</span></div>`;
 const items=r.items.filter(i=>i.u!=null&&(+i.w||0)>0).sort((a,b)=>b.w-a.w),mx=Math.max(1,...items.map(i=>+i.w));
 const poe=Object.entries(s.poe).map(([id,u])=>{const i=r.items.find(x=>x.id===id);return {i,u}});
 // 높이별 발열
 const prof=[];for(let u=1;u<=r.u;u++){let w=0;RK.rackH(r).forEach(i=>{if(u>=i.u&&u<=RK.topU(i))w+=(+i.w||0)/i.h});prof.push(w)}const pm=Math.max(1,...prof);
 b.innerHTML=`<main class="rk-c rk-pw"><div class="rk-gs">${fe.map(f=>gauge(f.pct,f.name,`${f.load}W / ${f.cap}W`)).join('')}${gauge(s.powerPct,'랙 전체 전력',`${s.kw.toFixed(2)}kW / ${r.maxKw}kW`)}${gauge(s.heatPct,'냉방 여유',`${s.kw.toFixed(2)}kW / ${r.coolKw}kW`)}${gauge(r.maxKg?s.kg/r.maxKg:0,'하중',`${s.kg}kg / ${r.maxKg}kg`)}</div>
  <div class="two"><div class="card"><h2>한쪽 급전이 끊기면<small>이중화 시나리오</small></h2>${fe.length<2?'<p class="mute">A/B 두 급전이 있어야 계산해요</p>':fe.map(f=>{const o=fe.find(x=>x!==f);const p=f.cap?o.fail/f.cap:0;return `<div class="rk-m"><span>${esc(o.name)} 끊김 → ${esc(f.name)}</span><div class="bar"><i class="${p>1?'b':p>.8?'w':''}" style="width:${Math.min(100,p*100)}%"></i></div><b>${o.fail}W/${f.cap}W</b></div>`}).join('')}<p class="mute rk-note">이중 전원 장비는 평소 반반씩 쓰다가, 한쪽이 끊기면 남은 쪽이 전부 맡아요. 용량을 넘으면 이중화가 소용없어져요.</p></div>
  <div class="card"><h2>발열 · 소음 · 무게</h2><div class="rk-kvg"><div><b>${s.watt.toLocaleString()}W</b><span>전력 = 발열</span></div><div><b>${s.btu.toLocaleString()}</b><span>BTU/h</span></div><div><b>${s.db?s.db+'dB':'-'}</b><span>소음 합계(근사)</span></div><div><b>${s.kg}kg</b><span>장비 무게</span></div></div><p class="mute rk-note">소음은 장비별 dB 을 에너지 합산한 근사값이에요. 전력은 평균값(속성에서 고칠 수 있어요)이고, 피크가 아니에요.</p></div></div>
  <div class="two"><div class="card"><h2>장비별 전력<small>${items.length}대</small></h2><div class="rk-bars">${items.map(i=>`<div class="rk-m" data-sel="${i.id}"><span>${esc(i.name)}</span><div class="bar"><i style="width:${i.w/mx*100}%"></i></div><b>${i.w}W</b></div>`).join('')||'<p class="mute">전력이 있는 장비가 없어요</p>'}</div></div>
  <div class="card"><h2>높이별 발열<small>위 → 아래</small></h2><div class="rk-prof">${[...prof].map((w,i)=>({w,u:i+1})).reverse().map(({w,u})=>`<div title="${u}U · ${Math.round(w)}W"><i style="width:${w/pm*100}%;background:${w/pm>.8?'var(--bad)':w/pm>.5?'var(--warn)':'var(--ok)'}"></i><span>${u%5===0||u===1?u:''}</span></div>`).join('')}</div></div></div>
  ${poe.length?`<div class="card"><h2>PoE 예산</h2>${poe.map(({i,u})=>`<div class="rk-m"><span>${esc(i.name)}</span><div class="bar"><i class="${u>i.poe?'b':u>i.poe*.8?'w':''}" style="width:${Math.min(100,u/i.poe*100)}%"></i></div><b>${Math.round(u)}W/${i.poe}W</b></div>`).join('')}</div>`:''}</main>
  <aside class="rk-r"><div class="card"><h2>검증 결과<small>전원 · 열</small></h2>${rkDiagPanel({...v,diags:v.diags.filter(d=>d.stage===3||d.stage===5)})}</div></aside>`;
}

/* ================= 5. 배선 ================= */
/* 포트 → 포트 끌어서 케이블 */
function rkPortDrag(e,svg,r,pt){
 const [ia,pa]=pt.dataset.port.split('|'),A=r.items.find(i=>i.id===ia);if(!A)return;
 const w=svg.querySelector('#rkWire'),toSvg=(cx,cy)=>{const m=svg.getScreenCTM().inverse(),p=svg.createSVGPoint();p.x=cx;p.y=cy;return p.matrixTransform(m)};
 const bb=pt.getBBox(),sx=bb.x+bb.width/2,sy=bb.y+bb.height/2,used=rkPortsUsed(r),ka=pt.dataset.pk;
 const fam=k=>k==='rj45'?'cu':'opt';
 let moved=false,hov=null;const x0=e.clientX,y0=e.clientY;
 svg.classList.add('rk-wiring');pt.classList.add('src');
 const tip=document.createElement('div');tip.className='rk-wtip';document.body.appendChild(tip);
 const clear=()=>{if(hov){hov.classList.remove('ok','bad','warn');hov=null}};
 const judge=t=>{const [ib,pb]=t.dataset.port.split('|');if(ib===ia&&pb===pa)return['bad','같은 포트예요'];
  if(used[ib+'|'+pb])return['bad','이미 연결된 포트예요'];if(fam(t.dataset.pk)!==fam(ka))return['warn','규격이 달라요 (구리 ↔ 광)'];
  return['ok',(r.items.find(i=>i.id===ib)?.name||'')+' '+pb]};
 const mv=ev=>{if(!moved&&Math.abs(ev.clientX-x0)+Math.abs(ev.clientY-y0)<4)return;moved=true;
  const q=toSvg(ev.clientX,ev.clientY),mx=Math.max(sx,q.x)+40;
  w.innerHTML=`<path d="M${sx} ${sy} C${mx} ${sy} ${mx} ${q.y} ${q.x} ${q.y}" fill="none" stroke="#ffe600" stroke-width="2" stroke-dasharray="5 3"/><circle cx="${sx}" cy="${sy}" r="3" fill="#ffe600"/>`;
  const el=document.elementFromPoint(ev.clientX,ev.clientY),t=el&&el.closest&&el.closest('.rk-port');clear();
  let msg=`${A.name} ${pa} → 포트에 놓으세요`;
  if(t&&t!==pt){const [k,m]=judge(t);t.classList.add(k);hov=t;msg=(k==='bad'?'✕ ':k==='warn'?'! ':'✓ ')+m}
  tip.textContent=msg;tip.style.display='block';tip.style.left=ev.clientX+14+'px';tip.style.top=ev.clientY+12+'px'};
 const end=ev=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',end);removeEventListener('keydown',esc_);
  tip.remove();w.innerHTML='';svg.classList.remove('rk-wiring');pt.classList.remove('src');const t=hov;clear();
  if(!ev||!moved){if(ev&&!moved){if(used[ia+'|'+pa])rkPortMenu(ev,r,ia,pa);else{RKS.sel=ia;rkRender()}}return}
  if(!t){return}const [k,m]=judge(t);if(k==='bad'){toast('warn','연결 안 함',m);return}
  const [ib,pb]=t.dataset.port.split('|');RKS.cp={ia,a:pa,ib,b:pb};rkCabAdd(r)};
 const esc_=ev=>{if(ev.key==='Escape')end(null)};
 addEventListener('pointermove',mv);addEventListener('pointerup',end);addEventListener('keydown',esc_);
}
function rkPortMenu(e,r,ia,pa){
 const c=r.cables.find(c=>(c.a.i===ia&&c.a.p===pa)||(!c.b.r&&c.b.i===ia&&c.b.p===pa));if(!c){RKS.sel=ia;rkRender();return}
 const peer=c.a.i===ia&&c.a.p===pa?c.b:c.a,pn=c.b.r&&peer===c.b?'다른 랙':(r.items.find(i=>i.id===peer.i)?.name||'?');
 menu(e.clientX,e.clientY,[{h:`${pa} → ${pn} ${peer.p}`},{t:'연결 끊기',f:()=>{rkMut(r=>{r.cables=r.cables.filter(x=>x.id!==c.id)});toast('ok','케이블',`${pa} ↔ ${pn} ${peer.p} 연결을 끊었어요 (Ctrl+Z 로 되돌리기)`)}},{t:'케이블 정보 (배선 탭)',f:()=>{RKS.cp={ia,a:null,ib:peer.i,b:null};RKS.tab='cable';rkRender()}},'-',{t:'장비 선택',f:()=>{RKS.sel=ia;rkRender()}}]);
}
function rkCableGuess(pa,pb){
 const ka=pa?.kind,kb=pb?.kind;if(ka==='rj45'||kb==='rj45')return'cat6a';if(ka==='lc'||kb==='lc')return'om4';
 return'dac';
}
function rkCable(b,r,v){
 const it=r.items.filter(i=>(i.ports||[]).length),A=it.find(i=>i.id===RKS.cp.ia),B=it.find(i=>i.id===RKS.cp.ib),used=rkPortsUsed(r);
 const grid=(x,which)=>!x?'<p class="mute" style="padding:10px">장비를 고르세요</p>':(x.ports||[]).map(g=>`<div class="rk-pg"><div class="mute">${esc(g.id==='m'?'관리':g.kind.toUpperCase())} × ${g.n} · ${g.g}G</div><div class="rk-pp">${Array.from({length:g.n},(_,n)=>{const id=g.id+':'+(n+1),c=used[x.id+'|'+id],sel=RKS.cp[which]===id;return `<button type="button" class="${c?'u':''} ${sel?'s':''}" data-pp="${which}|${id}" style="${c?`background:${c}`:''}" title="${g.kind} ${n+1}${c?' (사용 중)':''}">${n+1}</button>`}).join('')}</div></div>`).join('');
 const nm=i=>i?`${i.name}`:'?';
 const pa=A&&RKS.cp.a?RK.portOf(A,RKS.cp.a):null,pb=B&&RKS.cp.b?RK.portOf(B,RKS.cp.b):null;
 b.innerHTML=`<main class="rk-c rk-cb"><div class="two rk-cp"><div class="card"><h2>A 장비<select class="f" id="rkA" style="width:auto;margin-left:auto;min-height:34px"><option value="">고르기</option>${it.map(i=>`<option value="${i.id}" ${i.id===RKS.cp.ia?'selected':''}>${esc(i.name)}</option>`).join('')}</select></h2>${grid(A,'a')}</div>
  <div class="card"><h2>B 장비<select class="f" id="rkB" style="width:auto;margin-left:auto;min-height:34px"><option value="">고르기</option>${it.map(i=>`<option value="${i.id}" ${i.id===RKS.cp.ib?'selected':''}>${esc(i.name)}</option>`).join('')}</select></h2>${grid(B,'b')}</div></div>
  <div class="card rk-cadd"><div><b>${A&&RKS.cp.a?esc(nm(A))+' : '+RKS.cp.a.replace(':',' #'):'A 포트'}</b> <span class="mute">↔</span> <b>${B&&RKS.cp.b?esc(nm(B))+' : '+RKS.cp.b.replace(':',' #'):'B 포트'}</b></div>
  <div class="acts"><button class="btn pri" type="button" data-act="cab-add" ${pa&&pb?'':'disabled'}>케이블 연결…</button></div></div>
  <div class="card"><h2>케이블 ${r.cables.length}개<small>${r.cables.length?`<button class="btn sm danger" type="button" data-act="cab-clear">전부 지우기</button>`:''}</small></h2>
  ${r.cables.length?`<div class="tw"><table><thead><tr><th></th><th>A</th><th>B</th><th>종류</th><th>길이</th><th>VLAN</th><th>라벨</th><th></th></tr></thead><tbody>${r.cables.map(c=>{const a=r.items.find(i=>i.id===c.a.i),bb=r.items.find(i=>i.id===c.b.i),bad=v.diags.some(d=>d.sev==='error'&&d.stage===4&&d.msg.includes((a?.name||'')+':'+c.a.p));return `<tr><td><i class="rk-sw" style="background:${c.color}"></i></td><td>${esc(a?.name||'?')} <span class="mute">${esc(c.a.p)}</span></td><td>${esc(bb?.name||(c.b.r?'(다른 랙)':'?'))} <span class="mute">${esc(c.b.p)}</span></td><td>${esc(RK.CABLE[c.kind]?.n||c.kind)}${bad?' <span class="chip bad">문제</span>':''}</td><td>${c.len}m</td><td>${esc(c.vlan||'')}</td><td>${esc(c.label||'')}</td><td><button class="ib" type="button" data-act="cab-del" data-id="${c.id}" aria-label="삭제"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg></button></td></tr>`}).join('')}</tbody></table></div>`:'<p class="mute">위에서 두 장비의 포트를 골라 연결하세요</p>'}</div></main>
  <aside class="rk-r"><div class="card"><h2>검증 결과<small>케이블</small></h2>${rkDiagPanel({...v,diags:v.diags.filter(d=>d.stage===4)})}</div></aside>`;
 $('#rkA').onchange=e=>{RKS.cp.ia=e.target.value;RKS.cp.a=null;rkRender()};$('#rkB').onchange=e=>{RKS.cp.ib=e.target.value;RKS.cp.b=null;rkRender()};
 b.querySelectorAll('[data-pp]').forEach(x=>x.onclick=()=>{const [w,p]=x.dataset.pp.split('|');RKS.cp[w]=p;rkRender()});
}
function rkCabAdd(r){
 const A=r.items.find(i=>i.id===RKS.cp.ia),B=r.items.find(i=>i.id===RKS.cp.ib),pa=RK.portOf(A,RKS.cp.a),pb=RK.portOf(B,RKS.cp.b);if(!pa||!pb)return;
 const kind=rkCableGuess(pa.grp,pb.grp),len=Math.max(0.5,Math.ceil(RK.estLen(A,B)*2)/2);
 dialog(`<h3>케이블 연결</h3><p style="margin:0">${esc(A.name)} <span class="mute">${esc(RKS.cp.a)}</span> ↔ ${esc(B.name)} <span class="mute">${esc(RKS.cp.b)}</span></p><div class="form rk-form">
  <div class="rk-2"><label>종류<select class="f" name="kind">${Object.entries(RK.CABLE).filter(([k])=>k!=='power').map(([k,c])=>`<option value="${k}" ${k===kind?'selected':''}>${c.n}</option>`).join('')}</select></label><label>길이(m)<input class="f" type="number" name="len" value="${len}" min="0.5" step="0.5"></label></div>
  <div class="rk-2"><label>색<input class="f" type="color" name="color" value="${kind==='dac'?'#2f9bd6':kind==='cat6a'?'#e5a93a':'#7e57c2'}" style="padding:2px;min-height:42px"></label><label>VLAN<input class="f" name="vlan" maxlength="20" placeholder="예: 10,20"></label></div>
  <label>라벨<input class="f" name="label" maxlength="40"></label><label class="ck"><input type="checkbox" name="bo"> 브레이크아웃 (QSFP → SFP 4개)</label></div>
  <p class="mute" style="font-size:12.5px;margin:0">연결한 뒤 규격 · 길이 · 중복은 자동으로 검증해요 (경로 길이 추정값 ${len}m).</p>
  <div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">연결</button></div>`,f=>{
  rkMut(r=>{r.cables.push({id:rkUid('c'),a:{i:A.id,p:RKS.cp.a},b:{i:B.id,p:RKS.cp.b},kind:f.kind.value,len:+f.len.value,color:f.color.value,vlan:f.vlan.value,label:f.label.value,breakout:f.bo.checked})});
  RKS.cp.a=null;RKS.cp.b=null;rkRender()});
}

/* ================= 6. 내보내기 ================= */
function rkExport(b,r){
 const v=rkV(r),all=RKS.racks;
 b.innerHTML=`<main class="rk-c rk-ex"><div class="rk-exg">
  ${[['elev-front','랙 정면도','SVG 그림 · 사용자 앞면 기준','img'],['elev-rear','랙 후면도','SVG 그림','img'],['wiring','배선도','포트 간 연결을 그림으로 (SVG)','img'],['bom','BOM (엑셀용 CSV)','장비 · 케이블 수량 · 전력 · 무게','tbl'],['bomall','BOM · 전체 랙','방 안 모든 랙을 합친 수량','tbl'],['labels','라벨 시트','장비 · 케이블 라벨 인쇄용 페이지','prn'],['json','랙 JSON','다른 사람과 공유 · 백업','dat'],['jsonall','전체 JSON','모든 랙 백업','dat'],['report','점검 보고서','검증 결과를 보고서로 (인쇄 · HTML)','prn']].map(([k,t,d])=>`<button class="rk-ec card" type="button" data-act="exp-${k}"><b>${t}</b><span class="mute">${d}</span></button>`).join('')}
  </div><p class="mute rk-note">내보낸 파일은 브라우저가 내려받아요. 인쇄용 페이지는 새 창으로 열리고 Ctrl+P 로 인쇄하세요.</p></main>
  <aside class="rk-r"><div class="card"><h2>${esc(r.name)}<small>요약</small></h2>${rkMini(r,v)}</div></aside>`;
}
function rkDl(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:type||'text/plain;charset=utf-8'}));a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
const rkFn=s=>String(s).replace(/[^\p{L}\p{N} ._-]/gu,'').trim()||'rack';
function rkWiringSVG(r){
 const its=r.items.filter(i=>(i.ports||[]).length&&r.cables.some(c=>c.a.i===i.id||c.b.i===i.id));
 const col=[...its].sort((a,b)=>(b.u||0)-(a.u||0)),rowH=46,W=760,H=Math.max(120,col.length*rowH+60);
 const yOf=Object.fromEntries(col.map((i,n)=>[i.id,40+n*rowH+20]));
 let s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="JetBrains Mono,Consolas,monospace" font-size="11"><rect width="${W}" height="${H}" fill="#fff"/><text x="12" y="20" font-weight="700" font-size="14">${esc(r.name)} 배선도</text>`;
 col.forEach((i,n)=>{const y=yOf[i.id];s+=`<rect x="20" y="${y-16}" width="190" height="32" rx="5" fill="${RK.KCOL[i.kind]}" opacity=".18" stroke="${RK.KCOL[i.kind]}"/><text x="30" y="${y-1}" font-weight="700">${esc(i.name)}</text><text x="30" y="${y+11}" fill="#555">${i.u?i.u+'U · ':''}${esc(i.model||'')}</text>`});
 r.cables.forEach((c,n)=>{const ya=yOf[c.a.i],yb=yOf[c.b.i];if(ya==null||yb==null)return;const lx=300+(n%9)*42;
  s+=`<path d="M210 ${ya} H${lx} V${yb} H210" fill="none" stroke="${c.color}" stroke-width="2"/><text x="${lx+4}" y="${(ya+yb)/2}" fill="#222" font-size="10">${esc(c.a.p)}↔${esc(c.b.p)} ${esc(c.vlan?'v'+c.vlan:'')}</text>`});
 return s+'</svg>';
}
function rkPrint(title,body){const w=window.open('','_blank');if(!w){toast('warn','팝업','팝업을 허용해 주세요');return}w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:13px/1.5 system-ui,"Malgun Gothic",sans-serif;margin:24px;color:#111}h1{font-size:20px}h2{font-size:15px;margin:18px 0 6px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:4px 8px;text-align:left;font-size:12px}.lab{display:inline-block;border:1.5px solid #111;border-radius:4px;padding:6px 10px;margin:4px;min-width:150px;font:700 13px monospace;page-break-inside:avoid}.lab small{display:block;font-weight:400;font-size:10px}.er{color:#c00}.wr{color:#a60}@media print{button{display:none}}</style><button type="button" id="pr">인쇄</button>${body}`);w.document.close();try{w.opener=null}catch(e){}const pb=w.document.getElementById('pr');if(pb)pb.addEventListener('click',()=>w.print())}
function rkExportDo(k,r){
 const v=rkV(r),base=rkFn(r.name);
 if(k==='elev-front'||k==='elev-rear'){const s=rkElev(r,v,{face:k==='elev-front'?'front':'rear',px:30,cab:false,sel:null,static:true,ports:rkPortsUsed(r)});rkDl(`${base} ${k==='elev-front'?'앞면':'뒷면'}.svg`,s.replace(/ id="rkSvg"/,'').replace('class="rk-svg"','style="background:#0c0f10"'),'image/svg+xml');return}
 if(k==='wiring'){rkDl(base+' 배선도.svg',rkWiringSVG(r),'image/svg+xml');return}
 if(k==='bom'){rkDl(base+' BOM.csv',RK.bomCsv([r]),'text/csv;charset=utf-8');return}
 if(k==='bomall'){rkDl((r.room||'전체')+' BOM.csv',RK.bomCsv(RKS.racks.filter(x=>x.room===r.room)),'text/csv;charset=utf-8');return}
 if(k==='json'){rkDl(base+'.json',JSON.stringify(r,null,1),'application/json');return}
 if(k==='jsonall'){rkDl('racks.json',JSON.stringify({racks:RKS.racks},null,1),'application/json');return}
 if(k==='labels'){rkPrint(r.name+' 라벨',`<h1>${esc(r.name)} 라벨</h1><h2>장비</h2>${r.items.filter(i=>i.kind!=='blank').map(i=>`<span class="lab">${esc(i.name)}<small>${esc(r.name)} · ${i.u?i.u+'U':'미배치'}${i.dev?'':''}</small></span>`).join('')}<h2>케이블 (양쪽 끝)</h2>${r.cables.flatMap(c=>{const a=r.items.find(i=>i.id===c.a.i),b=r.items.find(i=>i.id===c.b.i);return [`<span class="lab">${esc(c.label||'')} → ${esc(b?.name||'?')}:${esc(c.b.p)}<small>${esc(a?.name||'?')}:${esc(c.a.p)} · ${esc(RK.CABLE[c.kind]?.n||c.kind)} ${c.len}m</small></span>`,`<span class="lab">${esc(c.label||'')} → ${esc(a?.name||'?')}:${esc(c.a.p)}<small>${esc(b?.name||'?')}:${esc(c.b.p)}</small></span>`]}).join('')}`);return}
 if(k==='report'){const s=v.stats;rkPrint(r.name+' 점검 보고서',`<h1>${esc(r.name)} 점검 보고서</h1><p>${esc(r.room)} · ${new Date().toLocaleString('ko-KR')} · 점수 ${v.score}</p><table><tr><th>공간</th><th>전력</th><th>발열</th><th>무게</th><th>소음(근사)</th></tr><tr><td>${s.usedU}/${r.u}U</td><td>${s.watt}W / 허용 ${r.maxKw}kW</td><td>${s.btu.toLocaleString()} BTU/h</td><td>${s.kg}kg / ${r.maxKg}kg</td><td>${s.db||'-'}dB</td></tr></table><h2>급전</h2><table><tr><th>이름</th><th>부하</th><th>용량</th><th>한쪽 장애 시</th></tr>${Object.values(s.feeds).map(f=>`<tr><td>${esc(f.name)}</td><td>${f.load}W (${Math.round(f.pct*100)}%)</td><td>${f.cap}W</td><td>${f.fail}W</td></tr>`).join('')}</table><h2>검증 결과 (오류 ${v.err} · 경고 ${v.warn})</h2><table><tr><th>코드</th><th>수준</th><th>내용</th><th>조치</th></tr>${v.diags.map(d=>`<tr><td>${d.code}</td><td class="${d.sev==='error'?'er':d.sev==='warn'?'wr':''}">${{error:'오류',warn:'경고',info:'참고'}[d.sev]}</td><td>${esc(d.msg)}</td><td>${esc(d.fix)}</td></tr>`).join('')||'<tr><td colspan=4>이상 없음</td></tr>'}</table><p style="color:#666;font-size:11px">장비 규격은 카탈로그 참고값이며, 제조사 데이터시트로 확인해야 합니다. 전력은 평균값입니다.</p>`)}
}

Object.assign(VIEWS,{rack:'랙 설계'});
(window.EXTV=window.EXTV||{}).rack=()=>renderRackView();
