/* FabricOps · 시뮬레이션 랩 편집
   · 빈 곳 우클릭 → 장비 추가 / 장비 우클릭 → 삭제 · 이름 바꾸기 / 케이블 우클릭 → 포트 변경 · 삭제
   · 장비 모서리에 마우스를 가져가면 연결점이 나타나고, 끌어서 다른 장비에 놓으면 케이블 연결 → 양쪽 인터페이스 선택
   · 왼쪽 장비 목록에서 끌어다 놓거나 눌러서 추가, Ctrl+Z 되돌리기, Delete 삭제
   랩은 항상 편집 가능합니다 (별도 "편집 모드" 없음). */
'use strict';
const LABTYPES=['router','l3switch','l2switch','firewall','server','pc','l4','nexus','ap'];
const LABPFX={router:'R',l3switch:'MLS',l2switch:'SW',firewall:'FW',nexus:'NX',l4:'LB',server:'SRV',pc:'PC',ap:'AP',pda:'PDA'};
const SVGNS='http://www.w3.org/2000/svg';
const isLab=()=>S.ctx==='sim'&&!S.edit;
const hndOK=()=>isLab()||(S.edit&&typeof can==='function'&&(S.ctx==='sim'||can('edit')));   // 관제 편집 모드에서도 8방향 연결점

/* ---------------- 장비 추가 · 삭제 · 이름 ---------------- */
function labName(t,ty){const p=LABPFX[ty]||ty.toUpperCase();let i=1;while(t.nodes.some(n=>n.name===p+i))i++;return p+i}
function labFreeSpot(t,x,y){const busy=(a,b)=>t.nodes.some(n=>Math.hypot(n.x-a,n.y-b)<90);if(!busy(x,y))return[x,y];
 for(let r=1;r<12;r++)for(let k=0;k<8*r;k++){const a=k/(8*r)*Math.PI*2,px=Math.round((x+Math.cos(a)*110*r)/5)*5,py=Math.round((y+Math.sin(a)*110*r)/5)*5;if(!busy(px,py))return[px,py]}return[x,y]}
function labAddNode(ty,wx,wy,extra){if(!labCanEdit())return null;const t=T();pushUndo();
 const[x,y]=labFreeSpot(t,Math.round(wx/5)*5,Math.round(wy/5)*5);
 const n=Object.assign({id:uid(ty),name:labName(t,ty),type:ty,x,y,ip:'',site:'',role:'',vendor:'',model:'',mgmt:{host:'',port:22}},extra||{});
 t.nodes.push(n);labSync(t);selectOnly(n.id);afterLabChange(t);return n}
function labViewCenter(){const r=svg.getBoundingClientRect();return toWorld(r.left+r.width/2+(r.width>900?0:0),r.top+r.height/2)}
function labPurge(t,delNodes,delLinks){const keep=[],map={};
 t.links.forEach((l,i)=>{if(delLinks.has(i)||delNodes.has(l.a)||delNodes.has(l.b))return;map[i]=keep.length;keep.push(l)});
 SIM.failL=new Set([...SIM.failL].filter(i=>map[i]!=null).map(i=>map[i]));t.links=keep;
 t.nodes=t.nodes.filter(n=>!delNodes.has(n.id));for(const id of delNodes)SIM.failN.delete(id);
 SIM.flows=SIM.flows.filter(f=>!delNodes.has(f.src)&&!delNodes.has(f.dst));if(t.flows)t.flows=t.flows.filter(f=>!delNodes.has(f.src)&&!delNodes.has(f.dst));
 SIM.trace=null;SIM.spof=null;SIM.selFlow=SIM.flows.some(f=>f.id===SIM.selFlow)?SIM.selFlow:null;clearSel()}
function labDelNodes(ids){if(!labCanEdit()||!ids.length)return;const t=T(),names=ids.map(id=>node(id)?.name).filter(Boolean).join(', ');pushUndo();
 labPurge(t,new Set(ids),new Set());labSync(t);afterLabChange(t);labWinsShow();
 toast('info','장비 삭제',names,[['되돌리기',labUndo]],5000)}
function labDelLink(i){if(!labCanEdit())return;const t=T();if(!t.links[i])return;pushUndo();labPurge(t,new Set(),new Set([i]));labSync(t);afterLabChange(t)}
function labRenameDlg(id){const t=T(),n=node(id);if(!n)return;
 dialog(`<h3>이름 바꾸기</h3><div class="form"><label>장비 이름<input class="f" name="n" value="${esc(n.name)}" required maxlength="32"></label></div><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">저장</button></div>`,
 f=>{const v=f.n.value.trim().replace(/\s+/g,'-');if(!v)return false;if(t.nodes.some(x=>x.id!==id&&x.name===v)){toast('warn','이름 중복','같은 이름의 장비가 있습니다');return false}
  pushUndo();n.name=v;const c=t.lab.cfg[id];if(c)c.host=v;afterLabChange(t);labWinTitles();return true})}
function labCatDlg(wx,wy){
 dialog(`<h3>벤더 · 모델로 장비 추가</h3><div class="form"><label>벤더<select class="f" name="v">${CATALOG.map(x=>`<option ${x.v==='Cisco'?'selected':''}>${esc(x.v)}</option>`).join('')}</select></label><label>모델<select class="f" name="m"></select></label></div><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">추가</button></div>`,
 f=>{const cm=catModel(f.v.value,f.m.value);if(!cm)return false;labAddNode(cm[1],wx,wy,{vendor:f.v.value,model:cm[0],os:cm[2]});return true});
 const f=$('#dlg'),fill=()=>{const v=CATALOG.find(x=>x.v===f.v.value);f.m.innerHTML=v.m.map(m=>`<option value="${esc(m[0])}">${esc(m[0])} (${typeLabel(m[1])})</option>`).join('')};f.v.onchange=fill;fill()}

/* ---------------- 되돌리기 · 단축키 ---------------- */
function labApplySnap(snap){const t=T();for(const k of Object.keys(t))delete t[k];Object.assign(t,snap);clearSel();labSync(t);afterLabChange(t);labWinsShow()}
function labUndo(){const p=S.undo.pop();if(!p)return;S.redo.push(clone(T()));labApplySnap(p)}
function labRedo(){const p=S.redo.pop();if(!p)return;S.undo.push(clone(T()));labApplySnap(p)}
function labMoved(){simProjSave(T())}
function labKey(e){const c=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
 if(c&&k==='z'){e.preventDefault();e.shiftKey?labRedo():labUndo();return}
 if(c&&k==='y'){e.preventDefault();labRedo();return}
 if((e.key==='Delete'||e.key==='Backspace')&&S.sel.size){e.preventDefault();labDelNodes([...S.sel])}}

/* ---------------- 우클릭 메뉴 ---------------- */
function labCtx(e){e.preventDefault();const t=T();if(!t)return;
 const nEl=e.target.closest('[data-n]'),lEl=e.target.closest('[data-l]');
 if(nEl){const n=node(nEl.dataset.n);if(!n)return;if(!S.sel.has(n.id)){selectOnly(n.id);render();renderSide()}menu(e.clientX,e.clientY,simMenu(n));return}
 if(lEl){const i=+lEl.dataset.l,l=t.links[i];if(!l)return;
  menu(e.clientX,e.clientY,[{h:`${node(l.a)?.name} ↔ ${node(l.b)?.name}`},{t:'인터페이스 변경…',f:()=>labPortDlg(i)},{t:SIM.failL.has(i)?'링크 복구':'링크 장애 주입',f:()=>simFailLink(i)},'-',{t:'케이블 삭제',f:()=>labDelLink(i)}]);return}
 const[wx,wy]=toWorld(e.clientX,e.clientY);
 menu(e.clientX,e.clientY,[{h:'장비 추가'},...LABTYPES.map(ty=>({t:TYPES[ty],i:ty,f:()=>labAddNode(ty,wx,wy)})),{t:'벤더 · 모델로 추가…',f:()=>labCatDlg(wx,wy)},'-',{t:'되돌리기',f:labUndo,dis:!S.undo.length},{t:'전체 보기',f:fit}])}

/* ---------------- 케이블: 모서리 연결점 → 끌어서 연결 ---------------- */
let HN=null;
function labHandles(id){const ex=world.querySelector('.hnds');
 if(!id){ex?.remove();HN=null;return}
 if(ex&&HN===id)return;ex?.remove();HN=id;const n=node(id);if(!n)return;const s=NS/2+6;
 const g=document.createElementNS(SVGNS,'g');g.setAttribute('class','hnds');g.setAttribute('transform',`translate(${n.x},${n.y})`);
 g.innerHTML=[[-s,-s],[0,-s-2],[s,-s],[s+2,0],[s,s-2],[0,s],[-s,s-2],[-s-2,0]].map(([x,y])=>`<circle class="hnd" data-h="${esc(id)}" cx="${x}" cy="${y}" r="6.5"/>`).join('');world.appendChild(g)}
svg.addEventListener('pointermove',e=>{if(!hndOK()||S.cab||e.buttons||e.pointerType==='touch'||PTR.size>0&&drag)return;
 const[wx,wy]=toWorld(e.clientX,e.clientY),R=NS/2+24;let hit=null;
 for(const n of T().nodes)if(Math.abs(wx-n.x)<=R&&Math.abs(wy-n.y)<=R){hit=n;break}
 labHandles(hit?hit.id:null);if(hit)tip.hidden=true});
svg.addEventListener('pointerleave',()=>{if(!S.cab)labHandles(null)});
const nodeAt=e=>{for(const el of document.elementsFromPoint(e.clientX,e.clientY)){const g=el.closest?.('.nd[data-n]');if(g)return g.dataset.n}return null};
function labCableStart(e,id){const n=node(id);if(!n)return;S.cab={from:id};drag=null;svg.setPointerCapture(e.pointerId);PTR.set(e.pointerId,[e.clientX,e.clientY]);
 const ln=document.createElementNS(SVGNS,'line');ln.setAttribute('class','cabprev');ln.id='cabPrev';ln.setAttribute('x1',n.x);ln.setAttribute('y1',n.y);ln.setAttribute('x2',n.x);ln.setAttribute('y2',n.y);
 world.insertBefore(ln,world.querySelector('.nd'));svg.classList.add('cabling');tip.hidden=true}
function labCableMove(e){if(!S.cab)return false;const[wx,wy]=toWorld(e.clientX,e.clientY),ln=$('#cabPrev');
 if(ln){ln.setAttribute('x2',wx);ln.setAttribute('y2',wy)}
 const to=nodeAt(e);world.querySelectorAll('.nd.cabt').forEach(g=>g.classList.remove('cabt'));
 if(to&&to!==S.cab.from)world.querySelector(`.nd[data-n="${CSS.escape(to)}"]`)?.classList.add('cabt');return true}
function labCableDone(){S.cab=null;$('#cabPrev')?.remove();svg.classList.remove('cabling');world.querySelectorAll('.nd.cabt').forEach(g=>g.classList.remove('cabt'))}
function labCableEnd(e){if(!S.cab)return false;const from=S.cab.from,to=nodeAt(e);labCableDone();labHandles(null);if(to&&to!==from)(isLab()?labConnect(from,to):mapConnect(from,to));return true}
function mapConnect(a,b){const t=T();pushUndo();t.links.push({a,b,kind:S.linkKind||'utp'});const li=t.links.length-1;S.selL=li;S.sel=new Set();S.linkFrom=null;render();renderSide();setTimeout(()=>window.linkPortsDlg?.(li),0)}
function labCableCancel(){if(S.cab)labCableDone()}
function labConnect(a,b){if(!labCanEdit())return;const t=T();pushUndo();const l={id:uid('l'),a,b,kind:'utp'};t.links.push(l);labSync(t);labStamp(t,l);afterLabChange(t);labPortDlg(t.links.length-1,true)}
function labStamp(t,l){const A=portOf(t,l.a,l.id),B=portOf(t,l.b,l.id);if(A)l.a_if=A.ifn;if(B)l.b_if=B.ifn}

/* ---------------- 인터페이스 선택 ---------------- */
function labPortList(t,id,lid){const n=node(id),c=t.lab.cfg[id],k=KINDOF(n);
 const N=k==='host'?(n.type==='server'?4:1):(k==='switch'||k==='mls')?(n.type==='ap'?2:24):n.type==='nexus'?32:8,set=new Set();
 for(let i=0;i<N;i++)set.add(portName(n,i));for(const nm of Object.keys(c.ports))set.add(nm);
 return[...set].map(nm=>{const p=c.ports[nm];return[nm,!!(p&&p.link&&p.link!==lid&&t.links.some(x=>x.id===p.link))]})}
const pristine=(n,p)=>{const d=newPort(n,null);return!p.ip&&!p.desc&&p.mode===d.mode&&+p.vlan===1&&p.allowed==='all'&&!p.chg&&!p.ain&&!p.aout&&!p.nat&&!p.hsrp&&!p.helper&&p.shut===d.shut&&!p.cost&&!p.bw};
function labSetPort(t,l,side,ifn){const id=side==='a'?l.a:l.b,n=node(id),c=t.lab.cfg[id];ifn=normIf(n,ifn);if(!ifn)return false;const cur=portOf(t,id,l.id);if(cur&&cur.ifn===ifn){if(side==='a')l.a_if=ifn;else l.b_if=ifn;return true}
 const tg=c.ports[ifn];if(tg&&tg.link&&t.links.some(x=>x.id===tg.link&&x.id!==l.id))return false;
 if(cur){if(pristine(n,cur.p))delete c.ports[cur.ifn];else cur.p.link=null}
 if(tg)tg.link=l.id;else c.ports[ifn]=newPort(n,l.id);
 if(side==='a')l.a_if=ifn;else l.b_if=ifn;return true}
function labPortDlg(i,isNew){const t=T(),l=t.links[i];if(!l)return;labSync(t);const A=node(l.a),B=node(l.b);if(!A||!B)return;
 const sel=(id,name)=>{const cur=portOf(t,id,l.id)?.ifn||'';const L=labPortList(t,id,l.id);return `<label>${esc(node(id).name)} 인터페이스<input class="f mono" name="${name}" value="${esc(cur)}" list="pl_${name}" autocomplete="off" spellcheck="false" placeholder="예: ${esc(portName(node(id),1))}" required><datalist id="pl_${name}">${L.filter(([,u])=>!u).map(([p])=>`<option value="${esc(p)}">`).join('')}</datalist><small class="mute" data-pv="${name}" style="display:block;min-height:16px;font-size:11.5px">${L.some(([,u])=>u)?'사용 중: '+esc(L.filter(([,u])=>u).map(([p])=>p).join(', ')):'목록에서 고르거나 직접 입력 (g0/1 → '+esc(normIf(node(id),'g0/1'))+')'}</small></label>`};
 dialog(`<h3>${isNew?'케이블 연결':'인터페이스 변경'}</h3><div class="two">${sel(l.a,'a')}${sel(l.b,'b')}</div><div class="form" style="margin-top:10px"><label>케이블<select class="f" name="k">${opts(KINDS,l.kind||'utp')}</select></label></div>
<div class="acts">${isNew?'<button class="btn" type="button" data-undo>연결 취소</button>':'<button class="btn danger" type="button" data-del>케이블 삭제</button><span class="sp"></span><button class="btn" type="button" data-cancel>닫기</button>'}<button class="btn pri">확인</button></div>`,
 f=>{const tt=T(),ll=tt.links[i];if(!ll)return true;const na=normIf(node(ll.a),f.a.value),nb=normIf(node(ll.b),f.b.value);
  const bad=x=>!/^[A-Za-z][A-Za-z-]*-?\d[\d/.:]*$|^\d[\d/.:]*$/.test(x);if(!na||!nb||bad(na)||bad(nb)){toast('warn','인터페이스','이름 형식을 확인하세요 (예: Gi0/1 · Ethernet1/1 · port3)');return false}
  if(!labSetPort(tt,ll,'a',na)||!labSetPort(tt,ll,'b',nb)){toast('warn','인터페이스','이미 다른 케이블이 쓰고 있는 인터페이스입니다');return false}
  ll.kind=f.k.value;labStamp(tt,ll);afterLabChange(tt);return true},isNew?{lock:true}:{});
 const f=$('#dlg');for(const[nm,id]of[['a',l.a],['b',l.b]]){const inp=f.querySelector(`input[name=${nm}]`),pv=f.querySelector(`[data-pv=${nm}]`);inp?.addEventListener('input',()=>{const v=normIf(node(id),inp.value);const used=labPortList(T(),id,l.id).some(([p,u])=>u&&p===v);pv.textContent=v&&v!==inp.value.trim()?`→ ${v}${used?' (사용 중)':''}`:used?'사용 중인 인터페이스입니다':'';pv.style.color=used?'var(--crit)':''})}
 f.querySelector('[data-undo]')?.addEventListener('click',()=>{closeDialog();labUndo()});
 f.querySelector('[data-del]')?.addEventListener('click',()=>{closeDialog();labDelLink(i)})}

/* ---------------- 왼쪽 장비 목록 · 빈 랩 안내 ---------------- */
const dock=document.createElement('div');dock.id='labDock';dock.className='dock';
dock.innerHTML=LABTYPES.map(ty=>`<button type="button" draggable="true" data-ty="${ty}" title="${esc(TYPES[ty])} — 끌어다 놓거나 누르세요">${icon(ty,30)}<span>${esc(TYPES[ty])}</span></button>`).join('')+`<button type="button" data-ty="__cat" title="벤더 · 모델로 추가">${'<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>'}<span>모델</span></button>`;
$('#v-map .mapwrap').appendChild(dock);
dock.addEventListener('click',e=>{const b=e.target.closest('[data-ty]');if(!b||!isLab())return;const[x,y]=labViewCenter();if(b.dataset.ty==='__cat')labCatDlg(x,y);else labAddNode(b.dataset.ty,x,y)});
dock.addEventListener('dragstart',e=>{const b=e.target.closest('[data-ty]');if(!b||b.dataset.ty==='__cat'){e.preventDefault();return}e.dataTransfer.setData('text/plain','lab:'+b.dataset.ty);e.dataTransfer.effectAllowed='copy'});
svg.addEventListener('dragover',e=>{if(isLab()){e.preventDefault();e.dataTransfer.dropEffect='copy'}});
svg.addEventListener('drop',e=>{if(!isLab())return;const d=e.dataTransfer.getData('text/plain');if(!d.startsWith('lab:'))return;e.preventDefault();const[x,y]=toWorld(e.clientX,e.clientY);labAddNode(d.slice(4),x,y)});
const hintEl=document.createElement('div');hintEl.id='labHint';hintEl.className='labhint';hintEl.hidden=true;$('#v-map .mapwrap').appendChild(hintEl);
function labUi(){if(!hintEl)return;const t=S.ctx==='sim'?T():null;
 if(!t){hintEl.hidden=true;return}
 hintEl.textContent=!t.nodes.length?'빈 곳을 우클릭하거나, 왼쪽 장비를 끌어다 놓아 시작하세요':(t.nodes.length>1&&!t.links.length?'장비 모서리의 점을 끌어 다른 장비에 놓으면 케이블이 연결됩니다':'');
 hintEl.hidden=!hintEl.textContent}
