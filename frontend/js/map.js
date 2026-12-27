/* FabricOps · 관제 지도: 그리기 · 이동/확대 · 선택 · 편집 · 우클릭 메뉴 */
'use strict';
const svg=$('#map'),world=$('#world');
const NS=44;
let IMP=new Set();
let drag=null,pinch=null;
const PTR=new Map();

/* ---------------- 그리기 ---------------- */
function render(){const t=T(),SC=S.ctx==='sim';if(!t){world.innerHTML='';return}
 svg.classList.toggle('edit',S.edit);svg.classList.toggle('flow',P.flow&&!S.edit);
 const st=SC?{}:S.status,MA=SC?{}:S.maint,o=[];const vm=P.color==='vendor';const U=curUtil(),hasU=Object.keys(U).length>0,IMPS=SC?(SIM.on?SIM.imp||new Set():new Set()):IMP;
 for(const g of t.groups){const sel=S.selG===g.id;
  o.push(`<rect class="${g.style==='outer'?'g-outer':'g-box'}${sel?' g-sel':''}" x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="10"/>`);
  const tw=Math.max(80,[...String(g.label)].reduce((a,c)=>a+(c.charCodeAt(0)>255?13:7.6),0)+26);
  o.push(`<g class="g-t" data-g="${esc(g.id)}"><rect x="${g.x+g.w/2-tw/2}" y="${g.y-13}" width="${tw}" height="26" rx="5"/><text x="${g.x+g.w/2}" y="${g.y+5}" text-anchor="middle">${esc(g.label)}</text></g>`);
  if(sel&&S.edit)o.push(`<rect class="g-rs" data-rs="${esc(g.id)}" x="${g.x+g.w-7}" y="${g.y+g.h-7}" width="14" height="14" rx="3"/>`)}
 const PK=(l)=>l.a<l.b?l.a+'|'+l.b:l.b+'|'+l.a,PC={},PI=[];t.links.forEach((l,i)=>{const k=PK(l);PI[i]=PC[k]=(PC[k]||0)+1});
 t.links.forEach((l,i)=>{let a=node(l.a),b=node(l.b);if(!a||!b)return;
  const m=PC[PK(l)];if(m>1){const len=Math.hypot(b.x-a.x,b.y-a.y)||1,sg=l.a<l.b?1:-1,off=(PI[i]-1-(m-1)/2)*12*sg,nx=-(b.y-a.y)/len*off,ny=(b.x-a.x)/len*off;a={...a,x:a.x+nx,y:a.y+ny};b={...b,x:b.x+nx,y:b.y+ny}}
  const sx=SIM.on&&(SIM.failL.has(i)||SIM.fnAll?.has(l.a)||SIM.fnAll?.has(l.b));
  const down=!SIM.on&&((isM(a)&&st[a.id]?.state==='down')||(isM(b)&&st[b.id]?.state==='down'));
  const selF=SIM.on&&((SIM.selFlow&&SIM.result?.res[SIM.selFlow]?.links?.has(i))||SIM.trace?.fwd?.links?.includes(i));
  o.push(`<line class="lk k-${l.kind||'utp'}${down?' down':''}${sx?' simx':''}${S.selL===i||selF?' sel':''}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`);
  if(SIM.on&&SIM.failL.has(i)){const mx=(a.x+b.x)/2,my=(a.y+b.y)/2;o.push(`<path class="xm" d="M${mx-7} ${my-7}L${mx+7} ${my+7}M${mx+7} ${my-7}L${mx-7} ${my+7}"/>`)}
  if(!S.edit&&!down&&!sx&&(P.flow||SIM.on)){const x=U[i];
   if(x&&x.mbps>0){const r=x.dir===1,[x1,y1,x2,y2]=r?[b.x,b.y,a.x,a.y]:[a.x,a.y,b.x,b.y],w=(2.4+Math.min(4,x.u*4)).toFixed(1),dur=(2.6-Math.min(2,x.u*2)).toFixed(2);
    o.push(`<line class="fl" style="stroke:${utilColor(x.u)};stroke-width:${w};animation-duration:${dur}s" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`);
    if(x.u>=(SIM.on?.25:.6))o.push(`<text class="ut" x="${(a.x+b.x)/2}" y="${(a.y+b.y)/2-5}" text-anchor="middle" fill="${utilColor(x.u)}">${Math.round(x.u*100)}%</text>`)}
   else if(!hasU&&P.flow&&!SIM.on)o.push(`<line class="fl plain" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`)}
  {const len=Math.hypot(b.x-a.x,b.y-a.y);if(len>54){const ux=(b.x-a.x)/len,uy=(b.y-a.y)/len,off=Math.min(44,Math.max(24,len*.3));
   for(const[nd,sg,lid,lbl]of[[l.a,1,l.id,l.a_if],[l.b,-1,l.id,l.b_if]]){const nm=SC&&t.lab?portOf(t,nd,lid)?.ifn:lbl;if(!nm)continue;const px=(sg>0?a.x:b.x)+ux*sg*off-uy*9,py=(sg>0?a.y:b.y)+uy*sg*off+ux*9;
    o.push(`<text class="pl" x="${px.toFixed(1)}" y="${(py+3).toFixed(1)}" text-anchor="middle">${esc(shortIf(nm))}</text>`)}}}
  o.push(`<line class="lhit" data-l="${i}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`)});
 for(const n of t.nodes){const s=SC?'up':st[n.id]?.state,man=SC||isM(n),mt=!!MA[n.id];
  const dn=SIM.on?SIM.fnAll?.has(n.id):(s==='down'&&!mt);
  const cls=['nd',S.sel.has(n.id)?'sel':'',S.linkFrom===n.id?'lnk':'',dn?'down':'',mt&&!SIM.on?'maint':'',S.hit===n.id?'hit':'',IMPS.has(n.id)?'imp':'',SIM.on&&SIM.trace&&!SIM.trace.ok&&(SIM.trace.ret?.at||SIM.trace.fwd?.at)===n.id?'drop':'',SIM.on&&SIM.trace?.fwd?.nodes?.includes(n.id)?'hit':'',SIM.on&&SIM.pick==='dst'&&SIM._src===n.id?'pick':''].join(' ');
  const sc=n.type==='tunnel'?62:NS,vc=vm&&n.vendor?vColor(n.vendor):null;
  const showV=P.label!=='name'&&n.vendor,subs=SC?(P.label!=='name'&&t.lab?.cfg?.[n.id]?[devIp(t,n.id)||'IP 없음']:[]):P.label==='full'&&man?[n.model].filter(Boolean):[];
  o.push(`<g class="${cls}" data-n="${esc(n.id)}" transform="translate(${n.x},${n.y})" tabindex="0" role="button" aria-label="${esc(n.name)}${s==='down'?' 장애':''}">
<rect class="halo" x="${-sc/2-6}" y="${-NS/2-6}" width="${sc+12}" height="${NS+12}" rx="8" ${vc&&!S.sel.has(n.id)&&s!=='down'?`style="stroke:${vc};fill:${vc}22"`:''}/>
<use href="#i-${esc(n.type)}" x="${-sc/2}" y="${-sc/2}" width="${sc}" height="${sc}"/>
${man?`<circle class="st" cx="${sc/2-2}" cy="${-NS/2+3}" r="5.5" fill="${mt?'#3d7fff':s==='down'?'#ff5a4e':s==='up'?'#3ccf7e':'#7a837f'}"/>`:''}
<text class="lab" y="${NS/2+13}" text-anchor="middle">${esc(n.name)}</text>
${showV?vtag(n.vendor,NS/2+19):''}${subs.map((x,i)=>`<text class="sub" y="${NS/2+(showV?42:25)+i*11}" text-anchor="middle">${esc(x)}</text>`).join('')}</g>`)}
 if(drag?.rubber){const r=drag.rubber;o.push(`<rect class="rubber" x="${Math.min(r.x1,r.x2)}" y="${Math.min(r.y1,r.y2)}" width="${Math.abs(r.x2-r.x1)}" height="${Math.abs(r.y2-r.y1)}"/>`)}
 world.innerHTML=o.join('');applyView();renderLegend();if(typeof labUi==='function')labUi()}
const shortIf=n=>String(n).replace(/^TenGigabitEthernet/,'Te').replace(/^GigabitEthernet/,'Gi').replace(/^FastEthernet/,'Fa').replace(/^Ethernet/,'Eth');
function vtag(v,y){const c=vColor(v),s=(VENDORS[v]||{}).s||v,w=[...s].length*6+10;return `<g class="vt"><rect x="${-w/2}" y="${y}" width="${w}" height="13" fill="${c}"/><text y="${y+9.8}" text-anchor="middle" fill="${txtOn(c)}">${esc(s)}</text></g>`}
function renderLegend(){const k=[['utp','#7e8a90','solid',2],['fiber','#e0473c','dashed',2],['leased','#3fae2a','solid',3],['tunnel','#7b878d','solid',4]].map(([k,c,s,w])=>`<span><i style="border-top:${w}px ${s} ${c}"></i>${KINDS[k]}</span>`);
 let v='';if(P.color==='vendor'){const vs=[...new Set(T()?.nodes.map(n=>n.vendor).filter(Boolean))];v=vs.map(x=>`<span><i class="sq" style="background:${vColor(x)}"></i>${esc(x)}</span>`).join('')}
 $('#legend').innerHTML=(v||'')+k.join('')+((P.flow||SIM.on)?`<span title="움직이는 점 = 트래픽 방향, 색 = 링크 사용률${S.mode==='demo'&&!SIM.on?' (데모: 예시 업무 트래픽)':''}">사용률 ${[['#3ccf7e','~50'],['#ffb020','~80'],['#ff7a1a','~100'],['#ff3b30','100%+']].map(([c,l])=>`<i class="sq" style="background:${c}"></i>${l}`).join(' ')}</span>`:'')+(S.ctx==='sim'?'':'<span><i class="sq" style="background:#3ccf7e;border-radius:50%"></i>정상</span><span><i class="sq" style="background:#ff5a4e;border-radius:50%"></i>장애</span><span><i class="sq" style="background:#3d7fff;border-radius:50%"></i>점검</span>')}
function applyView(){world.setAttribute('transform',`translate(${S.view.x},${S.view.y}) scale(${S.view.k})`);svg.classList.toggle('far',S.view.k<.45);svg.classList.toggle('vfar',S.view.k<.22)}
function bounds(t,ids){let x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
 for(const n of t.nodes){if(ids&&!ids.has(n.id))continue;x1=Math.min(x1,n.x-40);y1=Math.min(y1,n.y-40);x2=Math.max(x2,n.x+40);y2=Math.max(y2,n.y+50)}
 if(!ids)for(const g of t.groups){x1=Math.min(x1,g.x);y1=Math.min(y1,g.y-16);x2=Math.max(x2,g.x+g.w);y2=Math.max(y2,g.y+g.h)}
 return x1>x2?[0,0,800,600]:[x1,y1,x2,y2]}
function fitBox([x1,y1,x2,y2],maxK=1.6){const r=svg.getBoundingClientRect();if(!r.width)return;const m=30;
 const k=Math.min((r.width-m*2)/(x2-x1),(r.height-m*2-50)/(y2-y1),maxK);
 S.view={k,x:(r.width-(x2-x1)*k)/2-x1*k,y:(r.height-(y2-y1)*k)/2-y1*k+20};applyView()}
function fit(){const t=T();if(!t)return;const r=svg.getBoundingClientRect();if(!r.width)return;fitBox(bounds(t));S.fitted=true}
function zoomAt(f,cx,cy){const v=S.view,k=Math.max(.12,Math.min(4,v.k*f));v.x=cx-(cx-v.x)*k/v.k;v.y=cy-(cy-v.y)*k/v.k;v.k=k;applyView()}
const toWorld=(cx,cy)=>{const r=svg.getBoundingClientRect();return[(cx-r.left-S.view.x)/S.view.k,(cy-r.top-S.view.y)/S.view.k]};
function focusNode(id,hl){const n=node(id),r=svg.getBoundingClientRect();if(!n||!r.width)return;S.view.k=Math.max(S.view.k,1.15);S.view.x=r.width/2-n.x*S.view.k;S.view.y=r.height/2-n.y*S.view.k;applyView();
 if(hl){S.hit=id;render();setTimeout(()=>{if(S.hit===id){S.hit=null;render()}},2600)}}
function focusGroup(gid){const g=T()?.groups.find(x=>x.id===gid);if(g)fitBox([g.x-10,g.y-20,g.x+g.w+10,g.y+g.h+10],2)}
const selectOnly=id=>{S.sel=new Set(id?[id]:[]);S.selL=null;S.selG=null};
const clearSel=()=>{S.sel=new Set();S.selL=null;S.selG=null;S.linkFrom=null};

$('#fitB').onclick=fit;
$('#zi').onclick=()=>{const r=svg.getBoundingClientRect();zoomAt(1.25,r.width/2,r.height/2)};
$('#zo').onclick=()=>{const r=svg.getBoundingClientRect();zoomAt(.8,r.width/2,r.height/2)};
$('#flowB').onclick=()=>{P.flow=!P.flow;savePrefs();syncMapBtns();render()};
$('#labelSel').onchange=e=>{P.label=e.target.value;savePrefs();render()};
$('#colorSel').onchange=e=>{P.color=e.target.value;savePrefs();render()};
$('#sideB').onclick=()=>{P.side=!P.side;savePrefs();syncMapBtns();setTimeout(()=>{const r=svg.getBoundingClientRect();if(r.width)applyView()},50)};
$('#siteSel').onchange=e=>{const v=e.target.value;if(v==='__all')fit();else if(v)focusGroup(v);e.target.value=''};
$('#simB').onclick=()=>{const n=simulateFailure();if(n){selectOnly(n.id);focusNode(n.id);renderSide()}};
function syncMapBtns(){$('#flowB').classList.toggle('on',P.flow);$('#labelSel').value=P.label;$('#colorSel').value=P.color;$('#v-map').classList.toggle('noside',!P.side);$('#sideB').classList.toggle('on',P.side);$('#simB').hidden=S.mode!=='demo';$('#editB').hidden=!can('edit')}
function fillSiteSel(){const t=T();$('#siteSel').innerHTML=`<option value="">구역으로 이동</option><option value="__all">전체</option>`+(t?.groups||[]).map(g=>`<option value="${esc(g.id)}">${esc(g.label)}</option>`).join('')}
const mapRO=new ResizeObserver(()=>{if(!S.fitted&&(curView()==='map'||curView()==='sim'))fit()});mapRO.observe(svg);

/* ---------------- 포인터 조작 ---------------- */
svg.addEventListener('pointerdown',e=>{
 if(e.button===2)return;
 if(hndOK()){const h=e.target.closest('.hnd');if(h){labCableStart(e,h.dataset.h);return}}
 svg.setPointerCapture(e.pointerId);PTR.set(e.pointerId,[e.clientX,e.clientY]);
 if(PTR.size===2){const[a,b]=[...PTR.values()];pinch={d:Math.hypot(a[0]-b[0],a[1]-b[1])};drag=null;return}
 const nEl=e.target.closest('[data-n]'),gEl=e.target.closest('[data-g]'),lEl=e.target.closest('[data-l]'),rsEl=e.target.closest('[data-rs]');
 const[wx,wy]=toWorld(e.clientX,e.clientY);
 drag={sx:e.clientX,sy:e.clientY,wx,wy,moved:false,n:nEl?.dataset.n,g:gEl?.dataset.g,l:lEl?.dataset.l,rs:rsEl?.dataset.rs,vx:S.view.x,vy:S.view.y,shift:e.shiftKey};
 const simMv=isLab();if(!simMv&&(!S.edit||S.tool!=='move'))return;
 if(simMv&&!drag.n)return;
 const t=T();
 if(drag.rs){pushUndo();const g=t.groups.find(x=>x.id===drag.rs);drag.g0=[g.w,g.h];return}
 if(drag.n){if(!S.sel.has(drag.n)&&!e.shiftKey)selectOnly(drag.n);pushUndo();drag.items=[...(S.sel.has(drag.n)?S.sel:new Set([drag.n]))].map(id=>{const n=node(id);return[n,n.x,n.y]});return}
 if(drag.g){pushUndo();const g=t.groups.find(x=>x.id===drag.g);
  drag.items=t.nodes.filter(n=>n.x>g.x&&n.x<g.x+g.w&&n.y>g.y&&n.y<g.y+g.h).map(n=>[n,n.x,n.y]);
  drag.gs=t.groups.filter(x=>x===g||(x.x>=g.x&&x.y>=g.y&&x.x+x.w<=g.x+g.w&&x.y+x.h<=g.y+g.h)).map(x=>[x,x.x,x.y]);return}
 if(e.shiftKey&&!drag.l){drag.rubber={x1:wx,y1:wy,x2:wx,y2:wy}}
});
svg.addEventListener('pointermove',e=>{
 if(labCableMove(e))return;
 if(!PTR.has(e.pointerId))return;PTR.set(e.pointerId,[e.clientX,e.clientY]);
 if(pinch&&PTR.size===2){const[a,b]=[...PTR.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]),r=svg.getBoundingClientRect();zoomAt(d/pinch.d,(a[0]+b[0])/2-r.left,(a[1]+b[1])/2-r.top);pinch.d=d;return}
 if(!drag)return;const dx=e.clientX-drag.sx,dy=e.clientY-drag.sy;if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;if(!drag.moved)return;
 const k=S.view.k,snap=v=>Math.round(v/5)*5;
 if(drag.rubber){const[wx,wy]=toWorld(e.clientX,e.clientY);drag.rubber.x2=wx;drag.rubber.y2=wy;render();return}
 if(S.edit&&S.tool==='move'&&drag.rs){const g=T().groups.find(x=>x.id===drag.rs);g.w=Math.max(100,snap(drag.g0[0]+dx/k));g.h=Math.max(80,snap(drag.g0[1]+dy/k));render();return}
 if(((S.edit&&S.tool==='move')||isLab())&&drag.items){for(const[n,x,y]of drag.items){n.x=snap(x+dx/k);n.y=snap(y+dy/k)}for(const[g,x,y]of drag.gs||[]){g.x=snap(x+dx/k);g.y=snap(y+dy/k)}render();return}
 svg.classList.add('panning');S.view.x=drag.vx+dx;S.view.y=drag.vy+dy;applyView()});
svg.addEventListener('pointerup',e=>{PTR.delete(e.pointerId);if(PTR.size<2)pinch=null;svg.classList.remove('panning');
 if(labCableEnd(e))return;
 const d=drag;drag=null;if(!d)return;
 if(d.rubber){const r=d.rubber,x1=Math.min(r.x1,r.x2),x2=Math.max(r.x1,r.x2),y1=Math.min(r.y1,r.y2),y2=Math.max(r.y1,r.y2);
  for(const n of T().nodes)if(n.x>=x1&&n.x<=x2&&n.y>=y1&&n.y<=y2)S.sel.add(n.id);render();renderSide();return}
 if(d.moved){if(S.edit&&(d.items||d.rs))renderSide();else if(isLab()&&d.items)labMoved();return}
 if((S.edit||isLab())&&(d.items||d.rs||d.gs))S.undo.pop();
 tap(d)});
const tip=$('#tip');
const unkL=id=>({local_down:'내 연결 끊김',not_here:'점검 안 함'})[S.status[id]?.reason]||(S.mode==='live'?'연결 안 됨':'확인 전');   // 모르는 까닭
const unkTip=id=>({local_down:'이 PC 의 네트워크가 끊겨 확인할 수 없습니다',not_here:'지금 이 현장을 점검하지 않습니다'})[S.status[id]?.reason]||(S.mode==='live'?'한 번도 응답한 적이 없습니다. 관리 IP · 경로 · SSH 허용을 확인하세요':'아직 상태를 받지 않았습니다');
function stText(id){const s=S.status[id]?.state;return S.maint[id]?'<span class="chip maint">점검</span>':s==='down'?'<span class="chip bad">장애</span>':s==='up'?'<span class="chip ok">정상</span>':`<span class="chip">${unkL(id)}</span>`}
svg.addEventListener('pointermove',e=>{if(drag||PTR.size>1||e.pointerType==='touch'){tip.hidden=true;return}const g=e.target.closest('[data-n]');
 if(!g){const lh=e.target.closest('[data-l]');if(!lh){tip.hidden=true;return}const i=+lh.dataset.l,l=T().links[i];if(!l){tip.hidden=true;return}const x=curUtil()[i],a=node(l.a),b=node(l.b);
  if(tip.dataset.n!=='L'+i){tip.dataset.n='L'+i;tip.innerHTML=`<b>${esc(a?.name)} ↔ ${esc(b?.name)}</b><dl><dt>종류</dt><dd>${KINDS[l.kind||'utp']}</dd><dt>대역폭</dt><dd class="mono">${fmtBw(bwOf(l))}bps${l.bw?'':' (기본값)'}</dd>${l.a_if||l.b_if?`<dt>포트</dt><dd class="mono">${esc(l.a_if||'?')} ↔ ${esc(l.b_if||'?')}</dd>`:''}<dt>사용률</dt><dd class="mono">${x?`${(x.u*100).toFixed(0)}% · ${fmtBw(x.mbps)}bps`:'—'}</dd><dt>비용</dt><dd class="mono">${costOf(l)}</dd></dl>${SIM.on?'<p class="mute" style="margin:6px 0 0;font-size:12px">누르면 장애 주입 / 복구</p>':''}`}
  tip.hidden=false;const r=svg.getBoundingClientRect();let px=e.clientX-r.left+16,py=e.clientY-r.top+16;if(px+tip.offsetWidth>r.width-8)px-=tip.offsetWidth+28;if(py+tip.offsetHeight>r.height-8)py-=tip.offsetHeight+28;tip.style.left=px+'px';tip.style.top=py+'px';return}const n=node(g.dataset.n);if(!n){tip.hidden=true;return}
 if(tip.dataset.n!==n.id){tip.dataset.n=n.id;const m=S.metrics[n.id];tip.innerHTML=`<div style="display:flex;align-items:center;gap:8px"><b>${esc(n.name)}</b><span class="sp"></span>${isM(n)?stText(n.id):''}</div><dl><dt>벤더</dt><dd>${n.vendor?vend(n.vendor):'—'}</dd><dt>장비</dt><dd>${esc(devLabel(n))}${n.est?' <span class="chip est">추정</span>':''}</dd>${m&&isM(n)&&S.status[n.id]?.state==='up'&&m.cpu?.length?`<dt>CPU</dt><dd class="mono">${m.cpu.at(-1).toFixed(0)}%</dd>`:''}</dl>`}
 tip.hidden=false;const r=svg.getBoundingClientRect(),tw=tip.offsetWidth,th=tip.offsetHeight;let x=e.clientX-r.left+16,y=e.clientY-r.top+16;if(x+tw>r.width-8)x=e.clientX-r.left-tw-12;if(y+th>r.height-8)y=e.clientY-r.top-th-12;tip.style.left=x+'px';tip.style.top=y+'px'});
svg.addEventListener('pointerleave',()=>{tip.hidden=true;tip.dataset.n=''});
svg.addEventListener('pointerdown',()=>{tip.hidden=true},true);
svg.addEventListener('pointercancel',e=>{PTR.delete(e.pointerId);drag=null;pinch=null;labCableCancel()});
svg.addEventListener('wheel',e=>{e.preventDefault();const r=svg.getBoundingClientRect();zoomAt(e.deltaY<0?1.12:1/1.12,e.clientX-r.left,e.clientY-r.top)},{passive:false});
svg.addEventListener('dblclick',e=>e.preventDefault());
svg.addEventListener('keydown',e=>{const n=e.target.closest('[data-n]');if(n&&(e.key==='Enter'||e.key===' ')){e.preventDefault();tap({n:n.dataset.n})}});
svg.addEventListener('contextmenu',e=>{if(isLab()){labCtx(e);return}const nEl=e.target.closest('[data-n]');if(!nEl)return;e.preventDefault();const n=node(nEl.dataset.n);if(!n)return;
 if(!S.sel.has(n.id)){selectOnly(n.id);render();renderSide()}if(S.ctx==='sim'){menu(e.clientX,e.clientY,simMenu(n));return}const m=isM(n);
 const items=[{h:n.name},{t:'상세 정보',f:()=>openDrawer(n.id)},{t:'콘솔 열기',f:()=>openConsole(n.id),dis:!m||!can('console')},{t:'Ping',f:()=>{openDrawer(n.id);setTimeout(()=>$('#dPing')?.click(),80)},dis:!m||!can('ping')},
  {t:S.maint[n.id]?'점검 모드 끝내기':'점검 모드…',f:()=>S.maint[n.id]?setMaint(n.id,false):maintDlg(n.id),dis:!m||!can('maint')},'-',
  {t:'시뮬레이션 랩으로 복사…',f:()=>newLabDlg('copy',S.cur)},
  {t:'연결된 장비만 강조',f:()=>highlightNeighbors(n.id)},{t:'IP 복사',f:()=>copyText(n.ip),dis:!n.ip}];
 if(S.mode==='demo'&&m)items.push({t:'이 장비 장애 시뮬레이션',f:()=>simulateFailure(n.id)});
 if(can('edit'))items.push('-',{t:'편집 모드에서 수정',f:()=>{if(!S.edit)enterEdit();selectOnly(n.id);render();renderSide()}});
 menu(e.clientX,e.clientY,items)});
function highlightNeighbors(id){const t=T(),nb=new Set([id]);for(const l of t.links){if(l.a===id)nb.add(l.b);if(l.b===id)nb.add(l.a)}
 render();world.querySelectorAll('.nd').forEach(g=>{if(!nb.has(g.dataset.n))g.classList.add('dim')});world.querySelectorAll('.lk').forEach(el=>{const x1=+el.getAttribute('x1'),y1=+el.getAttribute('y1'),x2=+el.getAttribute('x2'),y2=+el.getAttribute('y2');const n=node(id);if(!((x1===n.x&&y1===n.y)||(x2===n.x&&y2===n.y)))el.classList.add('dim')});
 toast('info','연결 강조',`${node(id).name}와 직접 연결된 장비 ${nb.size-1}대. 빈 곳을 누르면 원래대로 돌아갑니다.`)}
async function copyText(s){try{await navigator.clipboard.writeText(s);toast('info','복사됨',s)}catch(e){dialog(`<h3>복사</h3><input class="f" value="${esc(s)}" readonly id="cpyIn"><div class="acts"><button class="btn pri">닫기</button></div>`,()=>true);const i=document.getElementById('cpyIn');if(i){i.focus();i.select()}}}

function dblAct(id){if(S.edit)return;if(S.ctx==='sim'){clearTimeout(SIM._tapT);openLabConsole(id);return}if(isM(node(id)))openConsole(id)}
function tap(d){
 if(d.n&&!S.edit){const now=Date.now();if(S._lt&&S._lt.n===d.n&&now-S._lt.t<380){S._lt=null;dblAct(d.n);return}S._lt={n:d.n,t:now}}
 if(SIM.on){simTap(d);return}
 if(S.edit&&S.tool==='link'){
  if(!d.n){S.linkFrom=null;render();return}
  if(!S.linkFrom){S.linkFrom=d.n;render();renderSide();return}
  if(S.linkFrom!==d.n){pushUndo();T().links.push({a:S.linkFrom,b:d.n,kind:S.linkKind});S.selL=T().links.length-1;S.sel=new Set();const li=S.selL;S.linkFrom=null;render();renderSide();setTimeout(()=>window.linkPortsDlg?.(li),0);return}
  S.linkFrom=null;render();renderSide();return}
 if(d.n){if(S.edit&&d.shift){S.sel.has(d.n)?S.sel.delete(d.n):S.sel.add(d.n);S.selL=null;S.selG=null}else selectOnly(d.n)}
 else if(d.g&&S.edit){clearSel();S.selG=d.g}
 else if(d.g){focusGroup(d.g);return}
 else if(d.l!=null&&S.edit){clearSel();S.selL=+d.l}
 else clearSel();
 render();renderSide()}

/* ---------------- 오른쪽 패널 ---------------- */
const side=$('#side2');
function renderSide(){if(curView()!=='map'&&curView()!=='sim')return;SIM.on?renderSimSide():S.edit?renderEditSide():renderViewSide()}
function ifPanel(t,n){const L=new Map();for(const x of n.ifs||[])L.set(x.name,{...x});
 for(const l of t.links){for(const[me,ot,pn]of[[l.a,l.b,l.a_if],[l.b,l.a,l.b_if]])if(me===n.id&&pn){const r=L.get(pn)||{name:pn};r.to=node(ot)?.name;L.set(pn,r)}}
 if(!L.size)return'';const rows=[...L.values()].sort((x,y)=>x.name.localeCompare(y.name,undefined,{numeric:true}));
 return `<div style="margin-top:10px"><b style="font-size:13px">인터페이스</b><div class="scroll" style="max-height:220px;margin-top:4px"><table class="ift"><thead><tr><th>포트</th><th>연결</th><th>IP</th><th>MAC</th></tr></thead><tbody>${rows.map(r=>`<tr><td class="mono">${esc(r.name)}</td><td>${esc(r.to||'—')}</td><td class="mono">${esc(r.addr||'—')}</td><td class="mono">${esc(r.mac||'—')}</td></tr>`).join('')}</tbody></table></div></div>`}
function renderViewSide(){const t=T();if(!t){side.innerHTML='';return}let h='';
 const id=S.sel.size===1?[...S.sel][0]:null,n=id&&node(id);
 if(n){const s=S.status[n.id]||{},m=S.metrics[n.id],man=isM(n),mt=S.maint[n.id];
  h+=`<section><div style="display:flex;gap:10px;align-items:center;margin-bottom:10px">${icon(n.type,42)}<div style="flex:1"><b class="mono" style="font-size:15px">${esc(n.name)}</b><div style="font-size:13px">${n.vendor?vend(n.vendor):'<span class="mute">'+(TYPES[n.type]||n.type)+'</span>'}</div></div>${man?stChip(n.id):''}</div>
<dl class="kv"><dt>장비</dt><dd>${esc(devLabel(n))}${n.est?' <span class="chip est">추정</span>':''}</dd><dt>관리 IP</dt><dd class="mono">${esc(n.ip||'—')}</dd>${n.mac?`<dt>MAC</dt><dd class="mono">${esc(n.mac)}</dd>`:''}${mt?`<dt>점검</dt><dd>${mt.until?`${hhmmss(mt.until)}까지`:''} ${esc(mt.note||'')}</dd>`:''}</dl>
${ifPanel(t,n)}${man&&m?`<div class="metric" style="margin-top:10px"><span class="mute">CPU</span>${spark(m.cpu,'#3ccf7e')}<b>${m.cpu.at(-1)?.toFixed(0)??'—'}%</b></div>`:''}
${man?(()=>{const k=impacted(t,new Set([n.id])).size;return `<p class="hint" style="margin:8px 0 0;${k?'color:var(--warn)':''}">이 장비가 죽으면 고립되는 장비: <b>${k}대</b>${k?'':' (이중화 OK)'}</p>`})():''}
<div class="acts" style="margin-top:10px"><button class="btn pri sm" data-a="detail" type="button">상세</button>${man&&can('console')?'<button class="btn sm" data-a="console" type="button">콘솔</button>':''}${man&&can('maint')?`<button class="btn sm" data-a="maint" type="button">${mt?'점검 끝':'점검 모드'}</button>`:''}<button class="btn sm" data-a="nb" type="button">연결 강조</button></div></section>`}
 const groups=t.groups.filter(g=>g.style!=='outer').map(g=>{const ns=t.nodes.filter(n=>isM(n)&&n.x>g.x&&n.x<g.x+g.w&&n.y>g.y&&n.y<g.y+g.h);return{g,...stTally(ns)}}).filter(x=>x.tot);
 h+=`<section><h2>구역 상태<small>${groups.length}개 구역</small></h2>${groups.map(x=>`<div class="srow" data-g="${esc(x.g.id)}" title="${esc(x.tip)}"><span class="dot ${x.dot}"></span><span class="nm">${esc(x.g.label)}</span><span class="mono mute" style="font-size:12.5px">${x.up}/${x.tot}</span></div>`).join('')}</section>`;
 if(IMP.size)h+=`<section><h2 style="color:var(--warn)">장애 영향 범위<small>고립 ${IMP.size}대</small></h2><div style="display:flex;flex-wrap:wrap;gap:5px">${[...IMP].map(id=>`<button class="chip warn" type="button" data-go="${esc(id)}" style="border:0;cursor:pointer">${esc(node(id)?.name)}</button>`).join('')}</div></section>`;
 const al=S.alarms.filter(a=>a.tid===S.cur).slice(0,30),open=openAlarms().length;
 h+=`<section style="border-bottom:0;flex:1"><h2>실시간 알람<small>미확인 ${open}</small></h2><ul class="alarms">${al.map(alarmLi).join('')||'<li><span class="m mute">알람 없음</span></li>'}</ul></section>`;
 side.innerHTML=h}
const SEVL={crit:'장애',warn:'경고',ok:'복구',info:'정보'};
function alarmLi(a){const n=node(a.node);return `<li class="${a.sev==='crit'&&!a.cleared?'crit':''}${a.ack||a.cleared?' acked':''}"><span class="sev ${a.sev}">${SEVL[a.sev]}</span><span class="t">${hhmmss(a.t)}${a.maint?' · 점검':''}</span>${a.sev!=='ok'&&!a.ack&&can('ack')?`<button class="btn sm" type="button" data-ack="${a.id}">확인</button>`:'<span></span>'}<span class="m">${n?`<button class="lnk" type="button" data-go="${esc(a.node)}">${esc(n.name)}</button> `:''}${esc(a.msg)}</span></li>`}
function stChip(id){const s=S.status[id]?.state;if(S.maint[id])return '<span class="chip maint">점검</span>';if(S.status[id]?.reason==='stopped')return '<span class="chip">중지됨</span>';return s==='down'?'<span class="chip bad">장애</span>':s==='up'?'<span class="chip ok">정상</span>':`<span class="chip" title="${unkTip(id)}">${unkL(id)}</span>`}
side.addEventListener('click',e=>{if(SIM.on)return;
 const a=e.target.closest('[data-ack]');if(a){ackAlarm(a.dataset.ack);return}
 const g=e.target.closest('[data-go]');if(g&&node(g.dataset.go)){selectOnly(g.dataset.go);focusNode(g.dataset.go,true);renderSide();return}
 const sg=e.target.closest('.srow[data-g]');if(sg){focusGroup(sg.dataset.g);return}
 const b=e.target.closest('[data-a]');if(b&&!S.edit&&!SIM.on){const id=[...S.sel][0];
  ({detail:()=>openDrawer(id),console:()=>openConsole(id),maint:()=>S.maint[id]?setMaint(id,false):maintDlg(id),nb:()=>highlightNeighbors(id)})[b.dataset.a]?.()}});

/* ---------------- 편집 ---------------- */
function pushUndo(){S.undo.push(clone(T()));if(S.undo.length>80)S.undo.shift();S.redo=[]}
function restore(snap){if(S.ctx==='sim'){const i=S.labs.findIndex(x=>x.id===S.labCur);S.labs[i]=snap;labInvalidate();return}const i=S.topos.findIndex(x=>x.id===S.cur);S.topos[i]=snap}
function undoOp(){const p=S.undo.pop();if(!p)return;S.redo.push(clone(T()));restore(p);clearSel();render();renderSide()}
function redoOp(){const p=S.redo.pop();if(!p)return;S.undo.push(clone(T()));restore(p);clearSel();render();renderSide()}
$('#editB').onclick=()=>{if(!T()){toast('info','지도','토폴로지가 없습니다. 토폴로지 화면에서 먼저 만드세요');return}if(S.edit)saveEdit();else enterEdit()};
function enterEdit(){if(S.ctx==='sim'){if(!labCanEdit())return;SIM.on=false;SIM.pick=null}else if(!can('edit')){toast('warn','권한 없음','토폴로지 편집은 관리자만 할 수 있습니다.');return}else if(curView()!=='map')go('map');S.edit=true;S.editOrig=clone(T());S.undo=[];S.redo=[];clearSel();S.tool='move';
 $('#editB').classList.add('on');$('#editB').textContent=S.ctx==='sim'?'구성 끝내기 (저장)':'저장하고 끝내기';if(!P.side){P.side=true;syncMapBtns()}render();renderSide()}
function exitEdit(keep){if(!keep)restore(S.editOrig);S.edit=false;clearSel();$('#editB').classList.remove('on');$('#editB').textContent=S.ctx==='sim'?'장비 구성':'편집';if(S.ctx==='sim'){SIM.on=true;labInvalidate();simRun()}render();renderSide();fillSiteSel();if(S.ctx==='mon')fillNsSel()}
async function saveEdit(){if(S.ctx==='sim'){const t=T();labSync(t);t.lab._ver=(t.lab._ver||0)+1;simProjSave(t,true);exitEdit(true);fillSimBar();labWinsShow();return}try{await store.save(T());addLog('토폴로지 저장',T().name);toast('ok','저장됨',T().name);exitEdit(true);fillTopoSel()}catch(err){toast('crit','저장 실패',err.message)}}
function copySel(){const t=T();if(!S.sel.size)return;const ids=S.sel;S.clip={nodes:t.nodes.filter(n=>ids.has(n.id)).map(clone),links:t.links.filter(l=>ids.has(l.a)&&ids.has(l.b)).map(clone)};toast('info','복사됨',`장비 ${S.clip.nodes.length}대`,[],2000)}
function pasteClip(off=40){if(!S.clip)return;pushUndo();const t=T(),map={};
 for(const n of S.clip.nodes){const nn=clone(n);nn.id=uid(n.type);let nm=n.name+'-copy',k=2;while(t.nodes.some(x=>x.name===nm))nm=`${n.name}-copy${k++}`;nn.name=nm;nn.x+=off;nn.y+=off;nn.ip='';nn.mgmt={host:'',port:n.mgmt?.port||22};map[n.id]=nn.id;t.nodes.push(nn)}
 for(const l of S.clip.links)t.links.push({a:map[l.a],b:map[l.b],kind:l.kind});
 S.sel=new Set(Object.values(map));S.clip={nodes:S.clip.nodes.map(n=>({...n,x:n.x+off,y:n.y+off})),links:S.clip.links};render();renderSide()}
function deleteSel(){const t=T();if(!S.sel.size&&S.selL==null&&!S.selG)return;pushUndo();
 if(S.sel.size){t.nodes=t.nodes.filter(n=>!S.sel.has(n.id));t.links=t.links.filter(l=>!S.sel.has(l.a)&&!S.sel.has(l.b))}
 if(S.selL!=null)t.links.splice(S.selL,1);if(S.selG)t.groups=t.groups.filter(g=>g.id!==S.selG);clearSel();render();renderSide()}
function alignSel(axis){const ns=[...S.sel].map(node).filter(Boolean);if(ns.length<2)return;pushUndo();
 if(axis==='h'){const y=Math.round(ns.reduce((a,n)=>a+n.y,0)/ns.length/5)*5;ns.forEach(n=>n.y=y)}
 if(axis==='v'){const x=Math.round(ns.reduce((a,n)=>a+n.x,0)/ns.length/5)*5;ns.forEach(n=>n.x=x)}
 if(axis==='dh'||axis==='dv'){const k=axis==='dh'?'x':'y';ns.sort((a,b)=>a[k]-b[k]);const a=ns[0][k],b=ns.at(-1)[k];ns.forEach((n,i)=>n[k]=Math.round((a+(b-a)*i/(ns.length-1))/5)*5)}
 render()}
function mapKey(e){
 if(e.key==='f'||e.key==='F'){fit();return}
 if((e.key==='e'||e.key==='E')&&!e.ctrlKey&&!e.metaKey&&S.ctx!=='sim'){$('#editB').click();return}
 if(!S.edit){if(isLab())labKey(e);return}const c=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
 if(c&&k==='z'){e.preventDefault();e.shiftKey?redoOp():undoOp();return}
 if(c&&k==='y'){e.preventDefault();redoOp();return}
 if(c&&k==='c'){e.preventDefault();copySel();return}
 if(c&&k==='v'){e.preventDefault();pasteClip();return}
 if(c&&k==='d'){e.preventDefault();copySel();pasteClip(30);return}
 if(c&&k==='a'){e.preventDefault();S.sel=new Set(T().nodes.map(n=>n.id));render();renderSide();return}
 if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();deleteSel();return}
 if(e.key.startsWith('Arrow')&&S.sel.size){e.preventDefault();if(!S._nudge){pushUndo();S._nudge=true;setTimeout(()=>S._nudge=false,800)}const s=e.shiftKey?25:5,[dx,dy]={ArrowLeft:[-s,0],ArrowRight:[s,0],ArrowUp:[0,-s],ArrowDown:[0,s]}[e.key];for(const id of S.sel){const n=node(id);n.x+=dx;n.y+=dy}render()}}
const opts=(o,v)=>Object.entries(o).map(([k,l])=>`<option value="${esc(k)}" ${v===k?'selected':''}>${esc(l)}</option>`).join('');
function renderEditSide(){const t=T();let h=`<section><h2>편집<small>${t.nodes.length}대 · 링크 ${t.links.length}</small></h2>
<div class="tools"><button class="btn sm ${S.tool==='move'?'on':''}" data-tool="move" type="button">선택 · 이동</button><button class="btn sm ${S.tool==='link'?'on':''}" data-tool="link" type="button">링크 연결</button><select class="f" id="lkKind" style="width:auto;min-height:32px;font-size:13px;padding:3px 26px 3px 8px">${opts(KINDS,S.linkKind)}</select></div>
<div class="tools"><button class="btn sm" type="button" id="undoB" ${S.undo.length?'':'disabled'}>되돌리기</button><button class="btn sm" type="button" id="redoB" ${S.redo.length?'':'disabled'}>다시 하기</button><button class="btn sm" type="button" id="cpB" ${S.sel.size?'':'disabled'}>복사</button><button class="btn sm" type="button" id="psB" ${S.clip?'':'disabled'}>붙여넣기</button></div>
<p class="hint">${S.tool==='link'?(S.linkFrom?`<b>${esc(node(S.linkFrom)?.name)}</b>에서 시작. 이을 장비를 누르세요.`:'장비 두 대를 차례로 누르면 연결됩니다.'):'끌어서 이동 · Shift+클릭 여러 개 선택 · Shift+빈 곳 끌기 영역 선택 · 그룹 제목 끌기 = 그룹 통째 이동 · 그룹 선택 후 오른쪽 아래 점 끌기 = 크기 조절'}</p></section>
<section><h2>장비 추가<small>지도 가운데</small></h2><div class="pal">${Object.entries(TYPES).map(([k,v])=>`<button type="button" data-add="${k}">${icon(k,34)}${v}</button>`).join('')}</div><div class="tools" style="margin:8px 0 0"><button class="btn sm pri" type="button" id="addCat">벤더 · 모델로 추가</button><button class="btn sm" type="button" id="addG">그룹 영역 추가</button></div></section>`;
 if(S.sel.size>1){h+=`<section><h2>${S.sel.size}대 선택됨</h2><div class="tools"><button class="btn sm" data-al="h" type="button">가로 정렬</button><button class="btn sm" data-al="v" type="button">세로 정렬</button><button class="btn sm" data-al="dh" type="button">가로 간격 맞춤</button><button class="btn sm" data-al="dv" type="button">세로 간격 맞춤</button></div>
<div class="form"><label>벤더 일괄 지정<select class="f" id="bulkV"><option value="">선택</option>${Object.keys(VENDORS).map(v=>`<option>${esc(v)}</option>`).join('')}</select></label><button class="btn danger sm" type="button" id="delSel">선택 삭제</button></div></section>`}
 else if(S.sel.size===1){const n=node([...S.sel][0]);if(n)h+=`<section><h2>장비 속성</h2><div class="form">
<label>이름<input class="f" id="pName" value="${esc(n.name)}"></label>
<div class="two"><label>벤더<input class="f" id="pVendor" value="${esc(n.vendor||'')}" list="vlist" placeholder="목록에서 고르거나 입력"></label><label>모델<input class="f" id="pModel" value="${esc(n.model||'')}" list="mlist" placeholder="벤더 고른 뒤 선택"></label></div>
<datalist id="vlist">${CATALOG.map(x=>`<option value="${esc(x.v)}">${esc(x.cat)}</option>`).join('')}</datalist>
<datalist id="mlist">${(CATALOG.find(x=>x.v===n.vendor)?.m||[]).map(m=>`<option value="${esc(m[0])}">${TYPES[m[1]]}</option>`).join('')}</datalist>
<div class="two"><label>종류<select class="f" id="pType">${opts(TYPES,n.type)}</select></label><label>OS<select class="f" id="pOs">${opts(Object.fromEntries([...(window.FO_OS_LIST||['']),...(n.os&&!(window.FO_OS_LIST||[]).includes(n.os)?[n.os]:[])].map(x=>[x,x||'선택'])),n.os||'')}</select></label></div>
<label>구역<input class="f" id="pSite" value="${esc(n.site||'')}"></label>
<div class="two"><label>관리 IP<input class="f" id="pIp" value="${esc(n.ip)}" inputmode="decimal"></label><label>Zabbix 이름<input class="f" id="pZbx" value="${esc(n.zabbix||'')}" placeholder="비우면 장비 이름"></label></div>
<div class="two"><label>접속 주소<input class="f" id="pHost" value="${esc(n.mgmt?.host)}" placeholder="IP 또는 콘솔 서버"></label><label>포트<input class="f" id="pPort" value="${esc(n.mgmt?.port||22)}" inputmode="numeric"></label></div>
<label>접속 방식<select class="f" id="pProto">${opts({ssh:'SSH (장비 관리 IP)',telnet:'텔넷 (PNETLab · EVE-NG · 콘솔 서버 · 구형 장비)'},n.mgmt?.proto||'ssh')}</select></label>${n.mgmt?.proto==='telnet'?'':`<label class="ck" title="SHA-1 · CBC 만 지원하는 오래된 IOS 장비에 접속할 때 켭니다. 암호화가 약하므로 관리망 안에서만 쓰세요."><input type="checkbox" id="pLeg" ${n.mgmt?.legacy?'checked':''}> 구형 SSH 허용 (오래된 장비)</label>`}
<button class="btn danger sm" type="button" id="delSel">장비 삭제</button></div></section>`}
 if(S.selL!=null){const l=t.links[S.selL];if(l)h+=`<section><h2>링크 속성</h2><div class="form"><p class="mono mute" style="margin:0;font-size:13px">${esc(node(l.a)?.name)} ↔ ${esc(node(l.b)?.name)}</p><label>종류<select class="f" id="pKind">${opts(KINDS,l.kind)}</select></label>
<div class="two"><label>대역폭 (Mbps)<input class="f" id="pBw" value="${esc(l.bw||'')}" placeholder="기본 ${KDEF[l.kind||'utp'].bw}" inputmode="numeric"></label><label>경로 비용<input class="f" id="pCost" value="${esc(l.cost||'')}" placeholder="자동 ${costOf({...l,cost:0})}" inputmode="numeric"></label></div>
<div class="two"><label>${esc(node(l.a)?.name)} 포트<input class="f" id="pAif" value="${esc(l.a_if||'')}" placeholder="예: Eth1/49"></label><label>${esc(node(l.b)?.name)} 포트<input class="f" id="pBif" value="${esc(l.b_if||'')}" placeholder="예: Gi1/0/1"></label></div>
<button class="btn danger sm" type="button" id="delSel">링크 삭제</button></div></section>`}
 if(S.selG){const g=t.groups.find(x=>x.id===S.selG);if(g)h+=`<section><h2>그룹 속성</h2><div class="form"><label>이름<input class="f" id="gLab" value="${esc(g.label)}"></label><div class="two"><label>너비<input class="f" id="gW" value="${g.w}" inputmode="numeric"></label><label>높이<input class="f" id="gH" value="${g.h}" inputmode="numeric"></label></div><label>모양<select class="f" id="gSt">${opts({box:'일반',outer:'바깥 영역 (빨간 테두리)'},g.style||'box')}</select></label><button class="btn danger sm" type="button" id="delSel">그룹 삭제 (장비는 남김)</button></div></section>`}
 h+=`<section style="border-bottom:0"><div class="tools"><button class="btn" type="button" id="cancelB">취소</button><button class="btn pri" type="button" id="saveB">저장</button></div></section>`;
 side.innerHTML=h}
side.addEventListener('change',e=>{if(!S.edit)return;const t=T(),id=e.target.id,v=e.target.value;
 if(id==='lkKind'){S.linkKind=v;return}
 pushUndo();
 if(S.sel.size===1){const n=node([...S.sel][0]);n.mgmt=n.mgmt||{};
  ({pName:()=>n.name=v.trim()||n.name,pType:()=>n.type=v,pVendor:()=>{n.vendor=v.trim();const cm=catModel(n.vendor,n.model);if(cm){n.type=cm[1];n.os=cm[2]}else if(window.catGuessOs){const o=n.os;delete n.os;const g=catGuessOs(n);if(g)n.os=g;else if(o&&!CATALOG.some(V=>V.m.some(x=>x[2]===o)))n.os=o}},pModel:()=>{n.model=v.trim();const cm=catModel(n.vendor,n.model);if(cm){n.type=cm[1];n.os=cm[2]}else if(window.catGuessOs){const o=n.os;delete n.os;const g=catGuessOs(n);n.os=g||o;if(!n.os)delete n.os}},pOs:()=>n.os=v,pSite:()=>n.site=v.trim(),pRole:()=>n.role=v.trim(),
   pIp:()=>{const old=n.ip;n.ip=v.trim();if(!n.mgmt.host||n.mgmt.host===old)n.mgmt.host=n.ip},pHost:()=>n.mgmt.host=v.trim(),pProto:()=>{n.mgmt.proto=v;if(v==='telnet'&&(n.mgmt.port||22)===22)n.mgmt.port=T().eve?32769:23;if(v==='ssh'&&n.mgmt.port===23)n.mgmt.port=22},pPort:()=>n.mgmt.port=parseInt(v)||22,pZbx:()=>n.zabbix=v.trim(),pLeg:()=>{if(e.target.checked)n.mgmt.legacy=true;else delete n.mgmt.legacy}})[id]?.();if(id==='pModel'||id==='pVendor')delete n.est}
 if(id==='bulkV'&&v){for(const x of S.sel){const n=node(x);if(n){n.vendor=v;delete n.est}}}
 if(S.selL!=null){const l=t.links[S.selL];({pKind:()=>l.kind=v,pBw:()=>{l.bw=+v||undefined;if(!l.bw)delete l.bw},pCost:()=>{l.cost=+v||undefined;if(!l.cost)delete l.cost},pAif:()=>{l.a_if=normIf(node(l.a),v);const e=document.getElementById('pAif');if(e)e.value=l.a_if},pBif:()=>{l.b_if=normIf(node(l.b),v);const e=document.getElementById('pBif');if(e)e.value=l.b_if}})[id]?.()}
 if(S.selG){const g=t.groups.find(x=>x.id===S.selG);({gLab:()=>g.label=v,gW:()=>g.w=Math.max(100,+v||g.w),gH:()=>g.h=Math.max(80,+v||g.h),gSt:()=>g.style=v})[id]?.()}
 render();renderEditSide()});
side.addEventListener('click',e=>{if(!S.edit)return;const b=e.target.closest('button');if(!b)return;const t=T();
 if(b.dataset.tool){S.tool=b.dataset.tool;S.linkFrom=null;render();renderEditSide();return}
 if(b.dataset.al){alignSel(b.dataset.al);return}
 if(b.dataset.add){pushUndo();const r=svg.getBoundingClientRect(),[x,y]=toWorld(r.left+r.width/2,r.top+r.height/2),ty=b.dataset.add;
  const n={id:uid(ty),name:`NEW-${ty.toUpperCase()}-${t.nodes.filter(q=>q.type===ty).length+1}`,type:ty,x:Math.round(x/5)*5,y:Math.round(y/5)*5,ip:'',site:'',role:'',vendor:'',model:'',mgmt:{host:'',port:22}};
  t.nodes.push(n);selectOnly(n.id);S.tool='move';render();renderEditSide();setTimeout(()=>$('#pName')?.select(),30);return}
 if(b.id==='addG'){pushUndo();const r=svg.getBoundingClientRect(),[x,y]=toWorld(r.left+r.width/2,r.top+r.height/2);const g={id:uid('g'),label:'새 그룹',x:Math.round(x-150),y:Math.round(y-100),w:300,h:200,style:'box'};t.groups.push(g);clearSel();S.selG=g.id;render();renderEditSide();return}
 if(b.id==='addCat'){catAddDlg();return}
 ({delSel:deleteSel,undoB:undoOp,redoB:redoOp,cpB:copySel,psB:()=>pasteClip(),cancelB:()=>exitEdit(false),saveB:saveEdit})[b.id]?.()});

function catAddDlg(preV,preM){const vs=CATALOG.map(x=>x.v);
 dialog(`<h3>벤더 · 모델로 장비 추가</h3><div class="form"><label>벤더<select class="f" name="v">${CATALOG.map(x=>`<option ${x.v===(preV||'Cisco')?'selected':''}>${esc(x.v)}</option>`).join('')}</select></label><label>모델<select class="f" name="m"></select></label><label>장비 이름<input class="f" name="n" required placeholder="예: CORE-1"></label><label>관리 IP (선택)<input class="f" name="ip" inputmode="decimal" placeholder="10.0.0.1"></label></div><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">지도에 추가</button></div>`,
 f=>{const cm=catModel(f.v.value,f.m.value);if(!cm)return false;if(!S.edit)enterEdit();pushUndo();const t=T(),r=svg.getBoundingClientRect(),[x,y]=toWorld(r.left+r.width/2,r.top+r.height/2),ip=f.ip.value.trim();
  const n={id:uid(cm[1]),name:f.n.value.trim(),type:cm[1],vendor:f.v.value,model:cm[0],os:cm[2],site:'',x:Math.round(x/5)*5,y:Math.round(y/5)*5,ip,mgmt:{host:ip,port:22}};t.nodes.push(n);selectOnly(n.id);render();renderSide();return true});
 const f=$('#dlg'),fill=()=>{const v=CATALOG.find(x=>x.v===f.v.value);f.m.innerHTML=v.m.map(m=>`<option value="${esc(m[0])}" ${m[0]===preM?'selected':''}>${esc(m[0])} (${typeLabel(m[1])})</option>`).join('')};f.v.onchange=fill;fill()}
