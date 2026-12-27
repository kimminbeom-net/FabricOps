/* FabricOps · 공통: 상태, 저장소, 테마, 알림, 팝업, 단축키 */
'use strict';
const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const hhmmss=d=>{d=d?new Date(d):new Date();return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`};
const mdhm=d=>{d=new Date(d);return `${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`};
const ago=t=>{const s=Math.max(0,(Date.now()-new Date(t))/1000|0);return s<60?`${s}초`:s<3600?`${s/60|0}분`:s<86400?`${s/3600|0}시간 ${(s%3600)/60|0}분`:`${s/86400|0}일 ${(s%86400)/3600|0}시간`};
const uid=p=>(p||'n')+'-'+Math.random().toString(36).slice(2,8);
const clone=o=>JSON.parse(JSON.stringify(o));
const debounce=(f,ms)=>{let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>f(...a),ms)}};
const lsGet=(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};

const TYPES={router:'라우터',l3switch:'L3 스위치',l2switch:'L2 스위치',firewall:'방화벽',nexus:'Nexus',l4:'L4 · ADC',server:'서버',pc:'PC',ap:'AP',pda:'PDA',tunnel:'터널'};
const typeLabel=ty=>ty==='nexus'?'L3 스위치':(TYPES[ty]||ty);
const devLabel=n=>n?.model?`${n.model} (${typeLabel(n.type)})`:(TYPES[n?.type]||n?.type||'—');
const KINDS={utp:'UTP',fiber:'Fiber',leased:'전용선',tunnel:'터널'};
// 예전 'HA 연결' 케이블 종류는 없앰: Fiber + 역할(role:'ha', 이중화 장비 사이 링크)로 바꿔 읽음
function normLinks(t){for(const l of t?.links||[])if(l.kind==='ha'){l.kind='fiber';l.role='ha'}return t}
const MANAGED_T=new Set(['router','l3switch','l2switch','firewall','nexus','l4','server']);
const isM=n=>!!(n&&MANAGED_T.has(n.type)&&(S.ctx==='sim'||n.mgmt?.host));
const VENDORS={
 'Cisco':{c:'#1ba0d7',s:'Cisco'},
 'HPE Aruba':{c:'#ff8300',s:'Aruba'},
 'Radware':{c:'#8e44ad',s:'Radware'},
 'Dell':{c:'#6b7a8f',s:'Dell'},
 'Juniper':{c:'#7cb342',s:'Juniper'},
 'Arista':{c:'#2e5aa8',s:'Arista'},
 'Fortinet':{c:'#e1251b',s:'Fortinet'},
 'Palo Alto':{c:'#fa582d',s:'PaloAlto'},
 '기타':{c:'#9aa3a0',s:'기타'}};
const vColor=v=>(VENDORS[v]||VENDORS['기타']).c;
const vend=v=>`<span class="vend"><i style="background:${vColor(v||'기타')}"></i>${esc(v||'미지정')}</span>`;
const icon=(t,s,cls)=>`<svg viewBox="0 0 48 48" width="${s}" height="${s}" ${cls?`class="${cls}"`:''} aria-hidden="true"><use href="#i-${esc(t)}"/></svg>`;
const SVG={
 sound:'<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/></svg>',
 mute:'<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6"/></svg>',
 sun:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
 moon:'<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/></svg>',
 auto:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 000 16z" fill="currentColor"/></svg>'};

/* ---------------- 상태 ---------------- */
const S={mode:'demo',source:'',user:'admin',role:'admin',topos:[],cur:null,
 status:{},metrics:{},maint:{},plan:{},alarms:[],log:[],
 view:{x:0,y:0,k:1},fitted:false,edit:false,sel:new Set(),selL:null,selG:null,tool:'move',linkKind:'fiber',linkFrom:null,undo:[],redo:[],clip:null,
 sessions:[],active:null,sim:new Set(),drawer:null,inv:{vendor:'',model:'',q:'',st:'',site:'',type:'',group:'vendor',sort:'name',collapsed:{}},
 alf:{sev:'',st:'open',q:''},ctx:'mon',labs:[],labCur:null,_cs:{}};
const P=Object.assign({theme:'auto',sound:true,repeat:true,popup:true,browser:false,minSev:'warn',flow:true,sub:false,label:'vendor',color:'status',side:true,font:13.5,interval:15},lsGet('fabricops.prefs',{}));
const savePrefs=()=>lsSet('fabricops.prefs',P);
const MT=()=>S.topos.find(t=>t.id===S.cur);            // 관제 토폴로지 (항상)
const T=()=>S.ctx==='sim'?S.labs.find(t=>t.id===S.labCur):MT(); // 지금 화면의 토폴로지 (관제 지도 또는 시뮬레이션 랩)
const node=id=>T()?.nodes.find(n=>n.id===id);
const mnode=id=>MT()?.nodes.find(n=>n.id===id);
const can=a=>({admin:3,operator:2,viewer:1}[S.role]||0)>=({view:1,console:2,ack:2,maint:2,ping:2,backup:2,edit:3,settings:3}[a]||3);

/* ---------------- 서버 API / 데모 저장소 ---------------- */
async function api(path,opt={}){
 const r=await fetch('api/'+path,{credentials:'same-origin',headers:{'Content-Type':'application/json'},...opt});
 if(r.status===401){showLogin();throw new Error('로그인이 필요합니다')}
 if(!r.ok){let m=r.status===403?'권한이 없습니다':'서버 오류 '+r.status;try{const d=(await r.json()).detail;m=d==='forbidden'?'이 계정의 권한으로는 할 수 없습니다':d==='topology not found'?'토폴로지가 없습니다':typeof d==='string'?d:d?.msg||m}catch(e){}const x=new Error(m);x.status=r.status;throw x}
 return r.status===204?null:r.json();
}
const LSK='fabricops.topos.v3';
const store={
 async list(){if(S.mode==='live')return api('topologies');
  let v=lsGet(LSK,null);if(!v){const r=await fetch('samples.json');v=await r.json();lsSet(LSK,v)}return v},
 async save(t){if(S.mode==='live')return api('topologies/'+encodeURIComponent(t.id),{method:'PUT',body:JSON.stringify(t)});
  const i=S.topos.findIndex(x=>x.id===t.id);if(i<0)S.topos.push(t);else S.topos[i]=t;lsSet(LSK,S.topos);return t},
 async del(id,purge){if(S.mode==='live')return api('topologies/'+encodeURIComponent(id)+(purge?'?purge=1':''),{method:'DELETE'});
  S.topos=S.topos.filter(x=>x.id!==id);lsSet(LSK,S.topos)},
 async reset(){localStorage.removeItem(LSK);location.reload()}
};
function addLog(action,target,ok=true){if(S.mode==='live')return;S.log.unshift({t:new Date().toISOString(),user:S.user,action,target,ok});S.log=S.log.slice(0,500)}

/* ---------------- 테마 ---------------- */
function effTheme(){if(P.theme!=='auto')return P.theme;const vt=document.documentElement.dataset.theme;if(vt==='dark'||vt==='light')return vt;return matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'}
function applyTheme(){const e=effTheme();document.documentElement.dataset.eff=e;
 $('#themeB').innerHTML=P.theme==='auto'?SVG.auto:e==='light'?SVG.sun:SVG.moon;
 $('#themeB').title=`테마: ${{auto:'자동',light:'화이트',dark:'다크'}[P.theme]} (눌러서 바꾸기)`;
 window.onTheme?.()}
function setTheme(m){P.theme=m;savePrefs();try{localStorage.setItem('fabricops.theme',m)}catch(e){}applyTheme()}
$('#themeB').onclick=()=>setTheme({auto:'light',light:'dark',dark:'auto'}[P.theme]);
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change',applyTheme);
const themeMO=new MutationObserver(applyTheme);themeMO.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});

/* ---------------- 소리 ---------------- */
let AC=null;
function beep(kind){if(!P.sound)return;try{AC=AC||new (window.AudioContext||window.webkitAudioContext)();
 const seq=kind==='crit'?[[880,.0],[660,.18],[880,.36],[660,.54]]:kind==='ok'?[[660,0],[990,.12]]:[[740,0],[740,.2]];
 for(const[f,t]of seq){const o=AC.createOscillator(),g=AC.createGain();o.type='square';o.frequency.value=f;g.gain.setValueAtTime(.0001,AC.currentTime+t);g.gain.exponentialRampToValueAtTime(.12,AC.currentTime+t+.02);g.gain.exponentialRampToValueAtTime(.0001,AC.currentTime+t+.16);o.connect(g).connect(AC.destination);o.start(AC.currentTime+t);o.stop(AC.currentTime+t+.18)}}catch(e){}}
function renderSoundB(){$('#soundB').innerHTML=P.sound?SVG.sound:SVG.mute;$('#soundB').title=P.sound?'알림 소리 켜짐':'알림 소리 꺼짐'}
$('#soundB').onclick=()=>{P.sound=!P.sound;savePrefs();renderSoundB();if(P.sound)beep('ok')};
setInterval(()=>{if(P.repeat&&S.alarms.some(a=>a.sev==='crit'&&!a.ack&&!a.cleared))beep('crit')},12000);

/* ---------------- 토스트 · 브라우저 알림 · 제목 깜빡임 ---------------- */
function toast(kind,title,msg,acts=[],ttl,aid){const el=document.createElement('div');el.className='toast '+kind;if(aid)el.dataset.aid=aid;
 el.innerHTML=`<div><b>${esc(title)}</b><div class="mute" style="font-size:13px">${esc(msg||'')}</div></div><button class="ib" type="button" aria-label="닫기">✕</button>${acts.length?`<div class="acts">${acts.map((a,i)=>`<button class="btn sm" type="button" data-i="${i}">${esc(a[0])}</button>`).join('')}</div>`:''}`;
 el.querySelector('.ib').onclick=()=>el.remove();
 el.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{acts[b.dataset.i][1]();el.remove()});
 $('#toasts').prepend(el);while($('#toasts').children.length>5)$('#toasts').lastChild.remove();
 if(ttl!==0)setTimeout(()=>el.remove(),ttl||(kind==='crit'?20000:6000))}
let titleT=null;
function flashTitle(on){clearInterval(titleT);if(!on){document.title='FabricOps 통합 관제';return}let f=0;titleT=setInterval(()=>{document.title=(f=!f)?'● 장애 발생 · FabricOps':'FabricOps 통합 관제'},900)}
const SEVN={crit:3,warn:2,info:1,ok:0};
function notifyAlarm(a){
 if(a.maint)return;
 if(S.ctx==='sim'&&S.mode==='demo')return;
 if(a.cause)return;   // 상위 장애로 함께 끊긴 장비: 원인 장비 알림 하나로 충분
 const n=node(a.node);
 if(a.sev==='ok'){if(P.popup)toast('ok','복구 · '+(n?.name||a.node),a.msg);beep('ok');return}
 if(SEVN[a.sev]<SEVN[P.minSev])return;
 if(P.popup)toast(a.sev==='crit'?'crit':'warn',`${a.sev==='crit'?'장애':'경고'} · ${n?.name||a.node||''}`,a.msg,[['상세 보기',()=>openDrawer(a.node)],['확인',()=>ackAlarm(a.id)]],a.sev==='crit'?0:undefined,a.id);
 beep(a.sev);
 if(P.browser&&'Notification'in window&&Notification.permission==='granted'&&document.hidden){try{new Notification(`${a.sev==='crit'?'장애':'경고'} · ${n?.name||a.node}`,{body:a.msg,tag:a.id})}catch(e){}}
 if(a.sev==='crit'&&document.hidden)flashTitle(true);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)flashTitle(false)});

/* ---------------- 대화상자 · 메뉴 ---------------- */
function dialog(html,onOk,opt={}){const ov=$('#ov'),f=$('#dlg');f.innerHTML=html;f.className='dlg'+(opt.cls?' '+opt.cls:'');ov.hidden=false;ov.dataset.lock=opt.lock?'1':'';
 f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('button:not([type=button])');if(b)b.disabled=true;try{if(await onOk(f)!==false)ov.hidden=true}finally{if(b)b.disabled=false}};
 f.querySelectorAll('[data-cancel]').forEach(b=>b.addEventListener('click',()=>ov.hidden=true));
 setTimeout(()=>{if(!f.contains(document.activeElement))f.querySelector('input:not([type=hidden]),textarea,select')?.focus()},30)}
const closeDialog=()=>$('#ov').hidden=true;
$('#ov').addEventListener('pointerdown',e=>{if(e.target.id==='ov'&&!$('#ov').dataset.lock)closeDialog()});
function confirmDlg(title,msg,okLabel,fn,danger=true){dialog(`<h3>${esc(title)}</h3><p class="mute" style="margin:0">${esc(msg)}</p><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn ${danger?'danger':'pri'}">${esc(okLabel)}</button></div>`,async()=>{await fn();return true})}
function menu(x,y,items){const m=$('#menu');m.innerHTML=items.map((it,i)=>it==='-'?'<hr>':it.h?`<div class="mh">${esc(it.h)}</div>`:`<button type="button" data-i="${i}" ${it.dis?'disabled style="opacity:.4"':''}>${it.i?icon(it.i,22):''}${esc(it.t)}</button>`).join('');m.hidden=false;
 const r=m.getBoundingClientRect();m.style.left=Math.min(x,innerWidth-r.width-8)+'px';m.style.top=Math.min(y,innerHeight-r.height-8)+'px';
 m.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{m.hidden=true;items[b.dataset.i].f()})}
addEventListener('pointerdown',e=>{if(!e.target.closest('#menu'))$('#menu').hidden=true},true);

/* ---------------- 라우팅 ---------------- */
const VIEWS={dashboard:'대시보드',map:'관제 지도',sim:'시뮬레이션',inventory:'장비',alarms:'알람',console:'콘솔',topologies:'토폴로지',audit:'기록',settings:'설정'};
const curView=()=>{const h=location.hash.slice(1);return Object.prototype.hasOwnProperty.call(VIEWS,h)?h:'dashboard'};   // 해시는 사용자가 바꿀 수 있으므로 'constructor' 같은 상속 이름은 받지 않음
/* 고객사 토폴로지가 하나도 없으면 보여 줄 것이 없는 화면 */
const NEEDT=new Set(['dashboard','inventory','parts','bulk','discover','checkup','compliance','versions','ipam','visits']);
function route(){const v=curView();
 const sec=v==='sim'?'map':v;
 $$('.view').forEach(e=>e.hidden=e.id!=='v-'+sec);
 $$('nav.side a').forEach(a=>a.classList.toggle('on',a.dataset.v===v));
 setCtx(v==='sim'?'sim':'mon');route._last=v;
 if(S.mode==='live'&&NEEDT.has(v)&&!S.topos.length){const el=$('#v-'+v);el.innerHTML=`<div class="vh"><h2>${esc(VIEWS[v]||v)}</h2></div><div class="card"><p style="margin:0 0 10px">토폴로지가 없습니다. ${can('edit')?'먼저 고객사 토폴로지를 만들거나 가져오세요.':'관리자에게 볼 고객사를 정해 달라고 하세요.'}</p>${can('edit')?'<button class="btn pri" type="button">토폴로지 열기</button>':''}</div>`;const b=el.querySelector('button');if(b)b.onclick=()=>go('topologies');return}
 const RT=new Map(Object.entries({dashboard:()=>renderDashboard(),map:()=>requestAnimationFrame(()=>{render();if(!S.fitted)fit();renderSide()}),sim:()=>requestAnimationFrame(()=>{render();if(!S.fitted)fit();renderSide()}),inventory:()=>renderInventory(),alarms:()=>renderAlarmsView(),console:()=>requestAnimationFrame(fitActive),topologies:()=>renderTopos(),audit:()=>loadAudit(),settings:()=>renderSettings()}));
 const fn=RT.get(v);if(typeof fn==='function')fn();
 {const X=window.EXTV;const xf=X&&Object.prototype.hasOwnProperty.call(X,v)?X[v]:null;if(typeof xf==='function')xf.call(X)}
}
addEventListener('hashchange',route);
const go=v=>{if(location.hash==='#'+v)route();else location.hash=v};

/* ---------------- 명령 팔레트 ---------------- */
let palItems=[],palI=0;
function openPalette(){$('#palOv').hidden=false;$('#palIn').value='';palFill('');setTimeout(()=>$('#palIn').focus(),20)}
function palFill(q){q=q.trim().toLowerCase();const t=T(),out=[];
 const cmds=[['대시보드 열기',()=>go('dashboard'),'화면'],['관제 지도 열기',()=>go('map'),'화면'],['장비 목록 열기',()=>go('inventory'),'화면'],['알람 열기',()=>go('alarms'),'화면'],['콘솔 열기',()=>go('console'),'화면'],['설정 열기',()=>go('settings'),'화면'],['캘린더 열기',()=>go('calendar'),'업무'],['변경 관리 열기',()=>go('changes'),'업무'],['인수인계 열기',()=>go('notes'),'업무'],['방문 기록 열기',()=>go('visits'),'업무'],['정기점검 열기',()=>go('checkup'),'점검'],['장비 정보 수집 열기',()=>go('parts'),'장비'],['신규 장비 초기 설정 만들기',()=>fieldTab('prov'),'현장'],['AI 운영 (위험 점검 · AI 분석)',()=>go('agent'),'분석'],['설정 표준 점검',()=>go('compliance'),'분석'],['OS 버전 · 취약점',()=>go('versions'),'분석'],['IP 주소 관리',()=>go('ipam'),'분석'],['트래픽 분석',()=>go('traffic'),'분석'],['장애 보고서',()=>go('incidents'),'분석'],['랙 설계 (전산실 · 랙 · 전력 · 배선 · 3D)',()=>go('rack'),'장비'],['일괄 명령',()=>go('bulk'),'장비'],['토폴로지 자동 탐색',()=>go('discover'),'장비'],
  ['화이트 테마',()=>setTheme('light'),'테마'],['다크 테마',()=>setTheme('dark'),'테마'],['자동 테마',()=>setTheme('auto'),'테마'],['모든 알람 확인 처리',()=>ackAll(),'알람'],['알림 소리 켜기/끄기',()=>$('#soundB').click(),'알림'],['단축키 보기',()=>showKeys(),'도움말'],['시뮬레이션 랩 열기',()=>go('sim'),'실습'],['새 시뮬레이션 랩 만들기',()=>{go('sim');setTimeout(()=>newLabDlg(),150)},'실습'],['관제 토폴로지를 랩으로 복사',()=>newLabDlg('copy',S.cur),'실습'],['단일 장애점 찾기',()=>{go('sim');setTimeout(()=>$('[data-sa=spof]')?.click(),200)},'실습'],['장비 CSV 일괄 등록',()=>csvImportDlg(),'편집'],['가용성 리포트',()=>{S.alf.tab='rep';go('alarms')},'리포트']];
 for(const s of S.topos)cmds.push([`토폴로지: ${s.name}`,()=>{switchTopo(s.id);go('map')},'전환']);
 for(const n of t?.nodes||[]){if(!n.mgmt?.host&&!q)continue;const hay=[n.name,n.ip,n.vendor,n.model,n.site,n.role].join(' ').toLowerCase();if(q&&!hay.includes(q))continue;
  out.push({n,label:n.name,sub:[n.vendor,n.model,n.ip].filter(Boolean).join(' · '),f:()=>{go('map');setTimeout(()=>{selectOnly(n.id);focusNode(n.id,true)},60)}})}
 for(const[c,f,g]of cmds)if(!q||c.toLowerCase().includes(q))out.push({label:c,sub:g,f});
 palItems=out.slice(0,60);palI=0;
 $('#palList').innerHTML=palItems.map((it,i)=>`<li data-i="${i}" class="${i===0?'on':''}">${it.n?icon(it.n.type,28):'<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 6l6 6-6 6"/></svg>'}<span>${esc(it.label)}${it.n&&S.status[it.n.id]?.state==='down'?' <span class="chip bad">장애</span>':''}</span><small>${esc(it.sub||'')}</small></li>`).join('')||'<li class="mute">결과 없음</li>'}
$('#palIn').addEventListener('input',e=>palFill(e.target.value));
$('#palIn').addEventListener('keydown',e=>{const n=palItems.length;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();palI=(palI+(e.key==='ArrowDown'?1:-1)+n)%Math.max(n,1);$$('#palList li').forEach((l,i)=>l.classList.toggle('on',i===palI));$$('#palList li')[palI]?.scrollIntoView({block:'nearest'})}
 if(e.key==='Enter'&&palItems[palI]){$('#palOv').hidden=true;palItems[palI].f()}if(e.key==='Escape')$('#palOv').hidden=true});
$('#palList').addEventListener('click',e=>{const li=e.target.closest('[data-i]');if(li){$('#palOv').hidden=true;palItems[li.dataset.i].f()}});
$('#palOv').addEventListener('pointerdown',e=>{if(e.target.id==='palOv')$('#palOv').hidden=true});
$('#searchB').onclick=openPalette;

/* ---------------- 단축키 ---------------- */
function showKeys(){dialog(`<h3>단축키</h3><div class="keys">
<kbd>Ctrl K</kbd><span>장비 · 명령 검색</span><kbd>Alt 1~9</kbd><span>화면 이동 (대시보드 … 설정)</span><kbd>?</kbd><span>이 도움말</span>
<kbd>W</kbd><span>대시보드: 월보드 (벽면 모니터용)</span><kbd>F</kbd><span>지도 전체 보기</span><kbd>E</kbd><span>편집 모드 켜기 / 저장</span><kbd>Esc</kbd><span>선택 해제 · 창 닫기</span>
<kbd>Shift + 클릭</kbd><span>편집: 여러 장비 선택</span><kbd>Shift + 빈 곳 끌기</kbd><span>편집: 영역으로 선택</span>
<kbd>Ctrl C / V / D</kbd><span>편집: 복사 / 붙여넣기 / 복제</span><kbd>Ctrl Z / Y</kbd><span>편집: 되돌리기 / 다시 하기</span>
<kbd>Delete</kbd><span>편집: 선택 삭제</span><kbd>방향키</kbd><span>편집: 선택 장비 5px 이동 (Shift: 25px)</span>
<kbd>우클릭</kbd><span>지도 장비 메뉴 (상세 · 콘솔 · Ping · 점검)</span><kbd>더블클릭</kbd><span>지도 장비 콘솔 바로 열기</span></div>
<div class="acts"><button class="btn pri">닫기</button></div>`,()=>true)}
addEventListener('keydown',e=>{const tag=document.activeElement?.tagName,typing=/INPUT|TEXTAREA|SELECT/.test(tag)||document.activeElement?.closest('.xterm');
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openPalette();return}
 if(e.altKey&&/^[1-9]$/.test(e.key)){e.preventDefault();go(Object.keys(VIEWS)[+e.key-1]);return}
 if(e.key==='Escape'&&S.wall&&$('#ov').hidden){setWall(false);return}
 if(e.key==='Escape'){$('#menu').hidden=true;if(!$('#ov').hidden&&!$('#ov').dataset.lock)closeDialog();else if(S.drawer)closeDrawer();else if(curView()==='map'&&!typing){clearSel();render();renderSide()}return}
 if(typing||!$('#ov').hidden||!$('#palOv').hidden)return;
 if(e.key==='?'){showKeys();return}
 if((e.key==='w'||e.key==='W')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&curView()==='dashboard'){setWall(!S.wall);return}
 if(curView()==='map'||curView()==='sim')mapKey(e);
});

/* ---------------- 시계 ---------------- */
setInterval(()=>$('#clock').textContent=hhmmss(),1000);$('#clock').textContent=hhmmss();
/* 콘솔만 쓰고 있어도 로그인이 끊기지 않게: 5분 안에 키나 마우스를 쓴 적이 있으면 서버에 한 번 알림. 자리를 비우면 알리지 않아 자동 로그아웃됨 */
let lastAct=Date.now();for(const e of['keydown','pointerdown'])addEventListener(e,()=>{lastAct=Date.now()},true);
setInterval(()=>{if(S.mode==='live'&&S.user&&Date.now()-lastAct<3e5)fetch('api/me',{credentials:'same-origin'}).catch(()=>{})},3e5);
