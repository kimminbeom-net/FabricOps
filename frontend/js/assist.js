/* FabricOps AI · 사내 전용 채팅 (어느 화면에서나 Alt+A) + 관리 화면(AI 운영 → 사내 AI)
   질문은 이 서버 → 사내 모델 서버로만 감. 답에 쓴 자료를 번호로 보여 주고, 근거 없는 부분은 따로 표시 */
'use strict';
const AI={open:false,st:null,tabs:[],cur:null,hist:null,user:null,chain:Promise.resolve(),cfg:null,docs:[],gl:null,test:null,ev:null,row:null,poll:0,srch:null,lib:null,lp:0};

/* ---------- 대화 탭 (서버에 사용자마다 저장. AI.msgs · busy · ctl 은 지금 보는 탭의 것) ---------- */
const AITABS=12;
function aiTabNew(){return{id:[...crypto.getRandomValues(new Uint8Array(10))].map(x=>x.toString(16).padStart(2,'0')).join(''),title:'',msgs:[],busy:false,ctl:null,draft:'',ping:false,sv:Promise.resolve()}}
function aiTab(){if(!AI.cur){AI.cur=aiTabNew();AI.tabs.push(AI.cur)}return AI.cur}
for(const k of['msgs','busy','ctl'])Object.defineProperty(AI,k,{get:()=>aiTab()[k],set:v=>{aiTab()[k]=v}});
const aiEmpty=T=>!!T.msgs&&!T.msgs.length;
function aiSave(T,meta){if(S.mode!=='live'||(!meta&&aiEmpty(T)))return;const u=AI.user,b={title:T.title,open:AI.tabs.includes(T)};
 if(!meta)b.msgs=T.msgs.slice(-80).map(m=>({...m,state:undefined,src:m.src?.map(s=>({...s,text:(s.text||'').slice(0,3000)}))}));const body=JSON.stringify(b);
 T.sv=T.sv.then(()=>AI.user===u&&!T.dead?api('assist/chats/'+T.id,{method:'PUT',body}):0).catch(e=>{if(!AI.svErr){AI.svErr=true;toast('warn','대화를 저장하지 못했습니다','창을 새로고침하면 이 대화가 사라질 수 있습니다. '+e.message)}})}
async function aiLoad(){aiWords();if(S.mode!=='live'||AI.user===S.user)return;for(const t of AI.tabs)t.ctl?.abort();AI.user=S.user;AI.tabs=[];AI.cur=null;AI.hist=null;AI.vh=false;AI.svErr=false;
 try{const L=await api('assist/chats');AI.tabs=L.filter(x=>x.open).slice(0,AITABS).sort((a,b)=>a.made-b.made).map(x=>({...aiTabNew(),id:x.id,title:x.title,msgs:null}));const t=L.find(x=>x.open);if(t)await aiPick(t.id,true)}catch(e){AI.tabs=AI.tabs.filter(t=>t.msgs)}}
async function aiFill(T){if(T.msgs)return;const r=await api('assist/chats/'+T.id);if(T.msgs)return;T.title=r.title;
 T.msgs=r.msgs.map(m=>m.role==='user'?m:{...m,err:m.err||(m.content||m.done?'':'답을 받기 전에 창이 닫혔습니다. 다시 물어보세요')})}
let aiPk=0;async function aiPick(id,quiet){const T=AI.tabs.find(t=>t.id===id),k=++aiPk;if(!T)return;const q=$('#aiQ');if(AI.cur&&q)AI.cur.draft=q.value;
 try{await aiFill(T)}catch(e){AI.tabs=AI.tabs.filter(t=>t!==T);if(!quiet)toast('warn','대화를 열지 못했습니다',e.message);if(!quiet)aiDraw();return}
 if(k!==aiPk)return;AI.cur=T;AI.vh=false;T.ping=false;if(q){q.value=T.draft;q.dispatchEvent(new Event('input'))}if(!quiet){aiDraw();q?.focus()}}
function aiNew(){if(!aiEmpty(aiTab())){const e=AI.tabs.find(aiEmpty)||aiTabNew();if(!AI.tabs.includes(e))AI.tabs.push(e);
  if(AI.tabs.length>AITABS){const o=AI.tabs.find(t=>t!==e&&!t.busy);if(o){AI.tabs=AI.tabs.filter(t=>t!==o);aiSave(o,true)}}
  return aiPick(e.id)}
 AI.vh=false;aiDraw();$('#aiQ').focus()}
async function aiClose(id){const i=AI.tabs.findIndex(t=>t.id===id),T=AI.tabs[i];if(!T)return;T.ctl?.abort();AI.tabs.splice(i,1);if(!T.msgs||T.msgs.length)aiSave(T,true);
 if(AI.cur!==T)return aiTabs();AI.cur=null;const n=AI.tabs[Math.min(i,AI.tabs.length-1)];$('#aiQ').value='';if(n)return aiPick(n.id);aiDraw();$('#aiQ').focus()}
function aiTabs(){const e=$('#aiTs');if(!e)return;e.hidden=!!aiOff();const x=e.querySelector('.ai-tl');
 x.innerHTML=AI.tabs.map(t=>{const n=t.title||'새 대화';return`<div class="ai-t${t===AI.cur&&!AI.vh?' on':''}"><button type="button" data-tp="${t.id}" title="${esc(n)}"${t===AI.cur&&!AI.vh?' aria-current="true"':''}>${t.busy?'<span class="ai-dot"></span>':t.ping?'<span class="ai-new" title="새 답이 있습니다"></span>':''}<span>${esc(n)}</span></button><button type="button" class="x" data-tx="${t.id}" aria-label="${esc(n)} 닫기" title="탭 닫기 (지난 대화에 남습니다)">×</button></div>`}).join('');
 x.querySelector('.on')?.scrollIntoView({block:'nearest',inline:'nearest'});$('#aiHi').classList.toggle('on',!!AI.vh)}
async function aiHist(){if(AI.vh){AI.vh=false;aiDraw();return}AI.vh=true;AI.hist=null;aiDraw();await Promise.all(AI.tabs.map(t=>t.sv));try{AI.hist=await api('assist/chats')}catch(e){AI.vh=false;toast('warn','지난 대화',e.message)}aiDraw()}
function aiHistH(){const L=AI.hist;if(!L)return'<p class="mute">불러오는 중</p>';
 return`<h4 style="margin:0">지난 대화</h4>${L.length?L.map(x=>`<div class="ai-hr"><button type="button" data-ho="${esc(x.id)}"><b>${esc(x.title||'제목 없음')}</b><small>${agT(x.t*1000)} · 질문 ${+x.n}개</small></button><button class="btn sm" type="button" data-hx="${esc(x.id)}" aria-label="${esc(x.title)} 삭제">삭제</button></div>`).join(''):'<p class="mute">저장된 대화가 없습니다. 질문을 하면 여기에 남습니다.</p>'}
 <p class="mute" style="font-size:12.5px;margin:0">내 계정으로만 볼 수 있습니다. 비밀번호와 키는 가리고 저장합니다. 100개가 넘으면 오래된 것부터 지웁니다.</p>`}
async function aiHOpen(id){if(!AI.tabs.some(t=>t.id===id)){const x=AI.hist.find(h=>h.id===id);AI.tabs.push({...aiTabNew(),id,title:x?.title||'',msgs:null});
  if(AI.tabs.length>AITABS){const o=AI.tabs.find(t=>t.id!==id&&!t.busy);AI.tabs=AI.tabs.filter(t=>t!==o);if(o&&(!o.msgs||o.msgs.length))aiSave(o,true)}}
 await aiPick(id);const T=AI.tabs.find(t=>t.id===id);if(T)aiSave(T,true)}
function aiHDel(id){const x=AI.hist.find(h=>h.id===id);confirmDlg('대화 삭제',`'${x?.title||'제목 없음'}' 대화를 지웁니다. 되돌릴 수 없습니다.`,'삭제',async()=>{const T=AI.tabs.find(t=>t.id===id);if(T){T.dead=true;T.ctl?.abort();await T.sv}
 try{await api('assist/chats/'+id,{method:'DELETE'})}catch(e){if(T)T.dead=false;return toast('warn','대화 삭제 실패',e.message)}
 AI.tabs=AI.tabs.filter(t=>t!==T);if(AI.cur===T){AI.cur=null;$('#aiQ').value='';const n=AI.tabs[0];if(n){await aiPick(n.id,true);AI.vh=true}}AI.hist=AI.hist.filter(h=>h.id!==id);aiDraw()})}

/* ---------- 글자 → 화면 (모두 esc 를 거친 뒤에만 꾸밈) ---------- */
const aiKo=s=>s.split(/(`[^`]*`)/).map((x,i)=>i%2?x:x.replace(/\(\s*((?:\[\d{1,2}\][\s,]*)+)\)/g,'$1')      // ([3]) → [3], 'vPC 는' → 'vPC는', '4 분' → '4분'
 .replace(/([A-Za-z0-9)])(\*\*)? (은|는|가|을|를|로|으로|와|과|의|에|에서|에는)(?=[\s,.]|$)/g,'$1$2$3').replace(/([A-Za-z)])(\*\*)? (이|만|도|까지|부터|보다|처럼|이나|인데|이면|이고|이라|이라고|끼리|끼리는|마다|입니다)(?=[\s,.]|$)/g,'$1$2$3').replace(/(\d) (초|분|시간|일|개|대|쪽|번|명)(?=[^가-힣]|$|[은는이가을를의에](?![가-힣]))/g,'$1$2')).join('');
function aiDed(L){const n=Math.min(...L.filter(x=>x.trim()).map(x=>x.match(/^\s*/)[0].length));return n>0&&n<99?L.map(x=>x.slice(n)):L}
function aiInline(s,ns){return aiKo(s).replace(/`([^`\n]+)`/g,(m,c)=>`<code class="ai-cmd" tabindex="0" role="button" title="누르면 복사">${c.replace(/¦/g,'|')}</code>`).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>')
 .replace(/ ?\[(\d{1,2})\]/g,(m,n)=>ns.has(+n)?`<button type="button" class="ai-ref" data-ref="${n}" aria-label="자료 ${n} 보기">${n}</button>`:'')}
const aiPre=c=>`<div class="ai-prw"><button type="button" data-aipre title="이 묶음만 복사">복사</button><pre class="ai-pre">${aiDed(c).join('\n')}</pre></div>`;
// 설정 묶음: 한 줄이 '명령<탭>설명'. 명령 아래(넓으면 옆)에 무슨 설정인지 붙이고, 복사는 명령만
const aiCfg=c=>{const L=aiDed(c).map(r=>{const i=r.indexOf('\t');return i<0?[r,'']:[r.slice(0,i),r.slice(i+1)]});
 return`<div class="ai-prw ai-cf"><div class="h"><button type="button" data-aiplain aria-pressed="false">명령만 보기</button><button type="button" data-aipre title="설명은 빼고 명령만 복사합니다">명령 전체 복사</button></div><div class="l">${L.map(([a,b])=>{const t=a.trim();if(!t)return'';if(!b&&/^(?:[!#;]|\/\*)/.test(t)){const h=t.replace(/^(?:[!#;]+|\/\*)\s*|^=+|=+$/g,'').replace(/^=+\s*|\s*=+$/g,'').trim();return h?`<div class="st">${h}</div>`:''}
  return`<div class="r" style="--i:${Math.min(8,a.match(/^ */)[0].length)}"><code class="ai-cmd" tabindex="0" role="button" title="누르면 이 줄만 복사">${t}</code>${b?`<span>${aiKo(b)}</span>`:''}</div>`}).join('')}</div><pre class="ai-pre" hidden>${L.map(x=>x[0]).join('\n')}</pre></div>`};
function aiMd(txt,ns=new Set()){const out=[],secs=[];let list='',code=null,cfg=false;const end=()=>{if(list){out.push(list==='table'?'</tbody></table></div>':`</${list}>`);list=''}};
 for(const raw of esc((txt||'').replace(/<\/?(?:자료|doc)>/g,'자료')).split('\n')){
  if(/^\s*```/.test(raw)){if(code){out.push((cfg?aiCfg:aiPre)(code));code=null}else{end();code=[];cfg=/```cfg\s*$/.test(raw)}continue}
  if(code){code.push(raw);continue}
  let m;if(m=raw.match(/^`(.+)` :: (.*)$/)){end();const g=m[2].match(/^(\[!\])?(?:\[([^\]]{1,30})\])? ?(.*)$/);      // [!] 조심할 명령, [인터페이스 설정] 치는 곳
   out.push(`<div class="ai-cr"><code class="ai-cmd" tabindex="0" role="button" title="누르면 복사">${m[1]}</code>${m[2]?`<span>${g[1]?'<b class="ai-dg">주의</b>':''}${g[2]?`<i class="ai-at">${g[2]}</i>`:''}${aiKo(g[3])}</span>`:''}</div>`);continue}
  if(/^\s*\|.*\|\s*$/.test(raw)){if(/^[\s|:-]+$/.test(raw))continue;if(list!=='table'){end();out.push('<div class="ai-tb"><table><tbody>');list='table'}      // 표: 첫 줄이 머리, 첫 칸이 무엇을 견주는지
   const c=raw.trim().slice(1,-1).split('|').map(x=>aiInline(x.trim(),ns)),h=out[out.length-1].endsWith('<tbody>');if(h&&c.length===3&&c[0]==='하는 일')out[out.length-1]='<div class="ai-tb cm"><table><tbody>';out.push(`<tr>${c.map((x,i)=>h||!i?`<th scope="${h?'col':'row'}">${x}</th>`:`<td>${x}</td>`).join('')}</tr>`);continue}
  if(list==='table')end();
  const l=aiInline(raw,ns);
  if(m=l.match(/^\s*(\d+)[.)]\s+(.*)$/)){if(list!=='ol'){end();out.push(`<ol start="${+m[1]}">`);list='ol'}out.push(`<li>${m[2]}</li>`);continue}
  if(m=l.match(/^\s*[-*•]\s+(.*)$/)){if(list==='ol'){out.push(`<div class="ai-sub">${m[1]}</div>`);continue}if(list!=='ul'){end();out.push('<ul>');list='ul'}out.push(`<li>${m[1]}</li>`);continue}
  if(!l.trim())continue;
  if(list==='ol'&&/^\s{2,}/.test(l)){out.push(`<div class="ai-sub">${l.trim()}</div>`);continue}
  end();if(m=l.match(/^#### (.*)$/)){secs.push(m[1]);out.push(`<h4 class="ai-sec" tabindex="-1">${m[1]}</h4>`);continue}      // 설명서의 항목
  out.push(/^#{1,4} /.test(l)?`<h4>${l.replace(/^#+ /,'')}</h4>`:`<p>${l}</p>`)}
 end();if(code)out.push((cfg?aiCfg:aiPre)(code));
 if(secs.length>3)out.splice(out.findIndex(x=>x.startsWith('<h4 class="ai-sec"')),0,`<nav class="ai-toc" aria-label="항목 바로 가기">${secs.map((s,i)=>`<button type="button" data-sec="${i}">${s}</button>`).join('')}</nav>`);return out.join('')}

/* ---------- 지금 화면 읽기 ---------- */
function aiSel(){return S.drawer?.id||(S.sel?.size===1?[...S.sel][0]:'')||(mnode(AI.last)?AI.last:'')}
function aiScreen(){const v=curView(),el=document.querySelector('.view:not([hidden])'),L=[],vis=e=>{const r=e.getBoundingClientRect();return r.width>1&&r.height>1};if(!el)return null;
 const dr=document.querySelector('.drawer.open');if(dr)L.push('[열려 있는 장비 상세]',dr.innerText);
 if(v==='map'||v==='sim'){const id=aiSel(),n=id&&node(id);if(n)L.push(`고른 장비: ${n.name}`);const sd=el.querySelector('#side2');if(sd&&vis(sd))L.push(sd.innerText)}
 else{for(const tb of el.querySelectorAll('table')){if(!vis(tb))continue;L.push([...tb.rows].slice(0,25).map(r=>[...r.cells].map(c=>c.innerText.trim().replace(/\s+/g,' ')).join(' | ')).join('\n'))}
  L.unshift(el.innerText)}
 const bt=[...el.querySelectorAll('button[title]')].filter(vis).slice(0,20).map(b=>`${(b.textContent.trim()||b.getAttribute('aria-label')||'').slice(0,24)}: ${b.title.slice(0,80)}`);if(bt.length)L.push('버튼 설명:\n'+bt.join('\n'));
 return{view:v,title:VIEWS[v]||v,sel:S.ctx==='sim'?'':aiSel(),text:L.join('\n').replace(/[ \t]+/g,' ').replace(/\n\s*\n+/g,'\n').slice(0,6000)}}

/* ---------- 길 안내: 화면으로 데려가 버튼을 표시 (대신 누르지는 않음) ---------- */
const aiWait=ms=>new Promise(r=>setTimeout(r,ms));
const AITAB=['tab','agt','atab','itab','bsub','ft'];   // 화면 안의 탭만 대신 넘김. 저장 · 실행 같은 버튼은 여기 없음
function aiFind(sel){if(!sel)return null;const ok=e=>{const r=e.getBoundingClientRect();return r.width>1&&r.height>1};
 if(sel[0]==='~')return[...document.querySelectorAll('.view:not([hidden]) button,.drawer.open button')].find(b=>b.textContent.trim()===sel.slice(1)&&ok(b))||null;
 return[...document.querySelectorAll(sel)].find(ok)||null}
async function aiUntil(sel,ms=5000){const t=Date.now();for(;;){const e=aiFind(sel);if(e)return e;if(Date.now()-t>ms)return null;await aiWait(120)}}
let aiRingOff=null;
function aiRing(el){aiRingOff?.();const r=document.createElement('div');r.className='ai-ring';r.innerHTML='<span>여기를 누르세요</span>';document.body.append(r);el.scrollIntoView({block:'center',inline:'nearest'});
 const end=Date.now()+30000;let on=true;const off=()=>{if(!on)return;on=false;r.remove();removeEventListener('pointerdown',pd,true);removeEventListener('keydown',kd,true);aiRingOff=null};
 const pd=e=>{if(el.contains(e.target))setTimeout(off,150)},kd=e=>{if(e.key==='Escape')off()};addEventListener('pointerdown',pd,true);addEventListener('keydown',kd,true);aiRingOff=off;
 const p=$('#aiP');if(AI.open&&p){const a=el.getBoundingClientRect(),b=p.getBoundingClientRect();if(a.right>b.left&&a.left<b.right)aiToggle(false)}
 (function pos(){if(!on)return;if(!el.isConnected||Date.now()>end)return off();const b=el.getBoundingClientRect();r.style.cssText=`left:${b.left-6}px;top:${b.top-6}px;width:${b.width+12}px;height:${b.height+12}px`;r.classList.toggle('up',b.bottom>innerHeight-70);r.classList.toggle('lf',b.left>innerWidth-190);requestAnimationFrame(pos)})()}
async function aiGuide(h,dev){aiRingOff?.();if(!$('#ov').hidden)closeDialog();const devs=h.path.some(p=>p[0]==='dev');if(!devs&&S.drawer)closeDrawer();
 try{for(const[k,v]of h.path){
   if(k==='view'){if(!Object.prototype.hasOwnProperty.call(VIEWS,v))throw 0;go(v);await aiWait(350)}
   else if(k==='tab'){const e=await aiUntil(v);if(!e||!AITAB.some(a=>a in e.dataset))throw 0;if(!e.classList.contains('on'))e.click();await aiWait(300)}
   else if(k==='dev'){const id=[dev,aiSel()].find(x=>x&&mnode(x))||MT()?.nodes.find(isM)?.id;if(!id){toast('warn','길 안내','등록된 장비가 없습니다. 먼저 지도에 장비를 추가하세요');return false}openDrawer(id);await aiWait(400)}}
  const e=await aiUntil(h.hi);if(!e)throw 0;aiRing(e);return true}
 catch(e){toast('warn','버튼을 찾지 못했습니다',({admin:'관리자',operator:'운영자'}[h.role]||'')+(h.role==='viewer'?'먼저 자료를 등록해야 나오는 버튼일 수 있습니다':' 권한이 있어야 보이는 버튼입니다'));return false}}
const aiCan=r=>({admin:3,operator:2,viewer:1}[S.role]||0)>=({admin:3,operator:2,viewer:1}[r]||1);
function aiHow(m){const one=(h,i)=>`<div class="ai-how"><h4>${esc(h.title)}</h4><ol>${h.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>${aiCan(h.role)?`<button class="btn pri sm" type="button" data-how="${i}">버튼 위치 보여 주기</button>`:`<p class="ai-n">${h.role==='admin'?'관리자':'운영자'} 권한이 필요합니다. 지금 계정(${esc(S.user)})으로는 할 수 없습니다.</p>`}</div>`;
 const H=m.how.items;return`${H.length>1&&m.how.sure?'<p>어떤 걸 하려는지 골라 주세요.</p>':''}${!m.how.sure?'<h5 class="ai-hh">이 기능을 찾으셨나요?</h5>':''}${H.map(one).join('')}`}

/* ---------- 창 너비: 왼쪽 끝을 끌어서 조절 (두 번 클릭하면 기본값) ---------- */
const AIW={key:'fabricops.aiW',min:340,def:440};
const aiWMax=()=>Math.max(AIW.min,Math.min(1100,innerWidth-360));
function aiWidth(w,keep){const h=document.documentElement,b=document.body;if(w==null)h.style.removeProperty('--aiW');else{w=Math.round(Math.max(AIW.min,Math.min(aiWMax(),w)));h.style.setProperty('--aiW',w+'px')}
 const now=w??AIW.def;b.classList.toggle('ai-dock',innerWidth-now>=1180);$('#aiRz')?.setAttribute('aria-valuenow',now);
 if(keep)try{w==null?localStorage.removeItem(AIW.key):localStorage.setItem(AIW.key,String(w))}catch(e){}return now}
function aiWSaved(){let v=NaN;try{v=parseInt(localStorage.getItem(AIW.key),10)}catch(e){}return Number.isFinite(v)?v:null}
function aiRzInit(p){const z=document.createElement('div');z.id='aiRz';z.tabIndex=0;z.setAttribute('role','separator');z.setAttribute('aria-orientation','vertical');z.setAttribute('aria-valuemin',AIW.min);z.setAttribute('aria-valuemax',1100);z.title='끌어서 창 너비 조절 · 두 번 클릭하면 기본값';z.setAttribute('aria-label',z.title);p.append(z);
 let on=false;const w=()=>p.getBoundingClientRect().width,done=()=>dispatchEvent(new Event('resize'));
 z.addEventListener('pointerdown',e=>{if(e.button)return;on=true;z.setPointerCapture(e.pointerId);document.body.classList.add('rzing');e.preventDefault()});
 z.addEventListener('pointermove',e=>{if(on)aiWidth(innerWidth-e.clientX)});
 const end=()=>{if(!on)return;on=false;document.body.classList.remove('rzing');aiWidth(w(),true);done()};z.addEventListener('pointerup',end);z.addEventListener('pointercancel',end);
 z.addEventListener('dblclick',()=>{aiWidth(null,true);done()});
 z.addEventListener('keydown',e=>{const d={ArrowLeft:24,ArrowRight:-24}[e.key];if(!d)return;e.preventDefault();aiWidth(w()+d,true);done()});
 aiWidth(aiWSaved());addEventListener('resize',()=>aiWidth(aiWSaved()))}

/* ---------- 창 ---------- */
function aiInit(){if($('#aiP'))return;
 const p=document.createElement('aside');p.id='aiP';p.className='ai-p';p.hidden=true;p.setAttribute('aria-label','사내 AI');
 p.innerHTML=`<header class="ai-h"><div><b id="aiN">FabricOps AI</b><small id="aiS"></small></div><button class="ib" type="button" id="aiHi" title="지난 대화" aria-label="지난 대화"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4h4M12 8v4.5l3 2"/></svg></button><button class="ib" type="button" id="aiX" title="닫기 (Esc)" aria-label="닫기"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>
 <nav class="ai-ts" id="aiTs" aria-label="대화 탭"><div class="ai-tl"></div><button class="ib" type="button" id="aiNew" title="새 대화" aria-label="새 대화"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></nav>
 <div class="ai-b" id="aiB" aria-live="polite"></div>
 <form class="ai-f" id="aiF"><textarea class="f" id="aiQ" rows="1" maxlength="20000" placeholder="물어보거나 장비 출력을 붙여 넣으세요" aria-label="질문"></textarea><button class="btn pri" id="aiGo">보내기</button></form>`;
 document.body.append(p);aiRzInit(p);
 $('#aiX').onclick=()=>aiToggle(false);$('#aiNew').onclick=()=>{AI.last='';aiNew()};$('#aiHi').onclick=aiHist;
 $('#aiTs').addEventListener('click',e=>{const b=e.target.closest('button');if(b?.dataset.tp)aiPick(b.dataset.tp);else if(b?.dataset.tx)aiClose(b.dataset.tx)});
 $('.ai-tl').addEventListener('wheel',e=>{if(e.deltaY&&!e.shiftKey){e.currentTarget.scrollLeft+=e.deltaY;e.preventDefault()}},{passive:false});
 $('#aiTs').addEventListener('auxclick',e=>{const b=e.button===1&&e.target.closest('.ai-t')?.querySelector('[data-tx]');if(b){e.preventDefault();aiClose(b.dataset.tx)}});
 $('#aiF').onsubmit=e=>{e.preventDefault();if(AI.busy){AI.ctl?.abort();return}aiAsk($('#aiQ').value)};
 $('#aiQ').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!AI.busy)aiAsk($('#aiQ').value)}};
 $('#aiQ').oninput=e=>{const t=e.target;t.style.height='auto';t.style.height=Math.min(140,t.scrollHeight+2)+'px'};
 p.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();aiToggle(false)}if((e.key==='Enter'||e.key===' ')&&e.target.classList?.contains('ai-cmd')){e.preventDefault();e.target.click()}});
 $('#aiB').onclick=aiClick}
async function aiStatus(){try{AI.st=await api('assist/status')}catch(e){AI.st=null}
 const b=$('#asstB');if(b)b.hidden=!(S.mode!=='live'||AI.st?.enabled||can('settings'));document.body.classList.toggle('ai-ready',S.mode==='live'&&!!AI.st?.enabled);
 if(AI.user&&AI.user!==S.user){await aiLoad();if(AI.open)aiDraw()}}      // 다른 계정으로 들어오면 앞사람 대화를 치움
async function aiToggle(on){aiInit();AI.open=on==null?!AI.open:on;const p=$('#aiP');p.hidden=!AI.open;document.body.classList.toggle('ai-on',AI.open);$('#asstB')?.setAttribute('aria-expanded',AI.open);
 if(!AI.open){$('#asstB')?.focus();return}
 if(S.drawer){AI.last=S.drawer.id;closeDrawer()}      // 장비 상세와 자리가 겹치므로 닫고, 어떤 장비였는지만 기억
 if(S.mode==='live'){await aiStatus();if(AI.st?.ready)api('assist/warm',{method:'POST',body:'{}'}).catch(()=>{});await aiLoad()}aiDraw();$('#aiQ').focus()}
function aiIdeas(){const L=[],al=(S.alarms||[]).filter(a=>!a.cleared&&a.sev==='crit'&&!a.cause)[0];
 if(al)L.push(`${al.name||al.node} 장애 원인으로 뭘 먼저 확인해야 해?`);
 L.push('지금 어떤 장애가 있고 뭐부터 해야 해?');const n=(MT()?.nodes||[]).find(x=>isM(x)&&/core|코어/i.test(x.name));if(n)L.push(`${n.name}이 죽으면 어디까지 끊겨?`);
 L.push('3층만 인터넷이 안 돼','OSPF 설정 명령어','VLAN 10,20 만들고 24번 포트를 트렁크로 설정해 줘','이 화면에 나온 내용 설명해 줘','장비 설정 백업은 어디서 해?');return L.slice(0,6)}
async function aiOpenAsk(q){if(!AI.open)await aiToggle(true);if(aiOff())return;if(AI.busy)await aiNew();aiAsk(q)}
function aiOff(){if(S.mode!=='live')return'사내 AI 는 서버에 로그인했을 때 쓸 수 있습니다. 데모 모드에서는 모델을 연결하지 않습니다.';
 if(!AI.st)return'서버에 연결할 수 없습니다. 잠시 뒤 다시 열어 주세요.';
 if(!AI.st.enabled)return can('settings')?'사내 AI 가 꺼져 있습니다. 모델 서버를 연결하고 켜세요.':'사내 AI 가 꺼져 있습니다. 관리자에게 요청하세요.';
 return''}
function aiDraw(){const b=$('#aiB');if(!b)return;const off=aiOff(),st=AI.st||{};if(!off)aiTab();aiTabs();
 $('#aiN').textContent=st.name||'FabricOps AI';$('#aiS').textContent=off?'연결 안 됨':`${st.model||'모델 없이 지식 카드로 답함'} · 사내에서만 처리`;
 $('#aiQ').disabled=!!off;$('#aiGo').disabled=!!off;$('#aiGo').textContent=AI.busy?'멈추기':'보내기';$('#aiGo').classList.toggle('pri',!AI.busy);
 if(off){b.innerHTML=`<div class="ai-0"><p>${esc(off)}</p>${S.mode==='live'&&can('settings')?'<button class="btn pri" type="button" data-aiset>사내 AI 설정 열기</button>':''}</div>`;return}
 if(AI.vh){b.innerHTML=aiHistH();b.scrollTop=0;return}
 if(!AI.msgs.length){b.innerHTML=`<div class="ai-0"><p>지금 화면과 장비 상태, 장애 기록, 문서를 읽고 답합니다. 기능을 물으면 눌러야 할 버튼을 화면에 표시해 줍니다. <b>show 명령의 출력을 그대로 붙여 넣으면</b> 이상한 곳을 찾아 드립니다. 설정을 바꾸지는 않습니다.</p><div class="ai-i">${aiIdeas().map(x=>`<button type="button" data-idea="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`;return}
 b.innerHTML=AI.msgs.map((m,i)=>m.role==='user'?aiUser(m.content):`<article class="ai-a" data-m="${i}">${aiMsg(m)}</article>`).join('');b.querySelectorAll('[data-m]').forEach(e=>aiMark(e,AI.msgs[+e.dataset.m]));b.scrollTop=b.scrollHeight}
const aiUrl=(u,q)=>/^https:\/\//.test(u||'')?u:q?'https://www.google.com/search?q='+encodeURIComponent(q):'';
function aiRef(r){if(!r?.t)return'';const u=aiUrl(r.u,r.q);return`<p class="ai-src">근거 문서: ${esc(r.t)}${u?` <a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${/^https/.test(r.u||'')?'공식 페이지':'제목으로 찾기'}</a>`:''}</p>`}
function aiMore(L){return L?.length?`<details class="ai-more"><summary>공식 문서에서 볼 곳 ${L.length}</summary><ul>${L.map(x=>{const u=aiUrl(x.url,x.find);return`<li><b>${esc(x.title)}</b> ${+x.page}쪽<br><small>${esc(x.words)}</small>${u?` <a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${x.url?'공식 페이지':'제목으로 찾기'}</a>`:''}</li>`}).join('')}</ul><p>쪽 번호는 2026년 12월에 받은 PDF 기준이라 새 판에서는 조금 다를 수 있습니다.</p></details>`:''}
function aiUser(s){const n=s.split('\n').length;if(n<8&&s.length<700)return`<div class="ai-u">${esc(s)}</div>`;      // 붙여 넣은 긴 출력은 접어서
 return`<details class="ai-u ai-pst"><summary>붙여 넣은 내용 ${n}줄 <small>${esc((s.split('\n').find(x=>x.trim())||'').trim().slice(0,60))}</small></summary><pre>${esc(s)}</pre></details>`}
function aiOpts(d){const b=o=>`<button type="button" data-idea="${esc(o.q)}">${esc(o.t)}</button>`,L=d?.opts||[];if(!L.length)return'';
 if(d.rule!=='diag'&&!d.ask)return`<div class="ai-op"><h5>${d.rule==='draft'?'다른 장비로':d.rule==='help'?'눌러서 해 보기':L.length>1?'이어서 볼 것':'같은 주제 모두 보기'}</h5>${L.map(b).join('')}</div>`;
 const a=L.filter(o=>!o.c),c=L.filter(o=>o.c);return`${a.length?`<div class="ai-op${d.ask?' ask':''}">${d.ask?'':'<h5>다른 장비의 명령으로 보기</h5>'}${a.map(b).join('')}</div>`:''}${c.length?`<div class="ai-op sub">${c.map(b).join('')}</div>`:''}`}
/* 더 쉽게, 먼저 알 것, 말 풀이: 지식 카드로 답했을 때만 */
const aiBase=m=>m.done?.direct&&!m.done.choose&&(m.src||[])[0]?.id?.startsWith('base:')?m.src[0].id:'';
function aiLearnB(m){const i=aiBase(m);if(!i||m.done.rule&&m.done.rule!=='learn')return'';const L=[['easy','더 쉽게'],['pre','먼저 알아야 할 것'],['words','어려운 말 풀이']].filter(x=>!(m.done.rule==='learn'&&x[0]==='easy'));
 return`<div class="ai-op ln">${L.map(x=>`<button type="button" data-ailn="${x[0]}">${x[1]}</button>`).join('')}</div>`}
const AILN={easy:'더 쉽게 설명해 줘',pre:'먼저 알아야 할 것 알려 줘',words:'어려운 말 풀이해 줘'};
/* 답에 나온 용어에 점선 밑줄. 누르면 그 자리에서 뜻을 보여 줌 */
async function aiWords(){if(AI.wrx||AI.wgo||S.mode!=='live')return;AI.wgo=true;try{const{w}=await api('assist/words'),q=x=>x.replace(/[.*+?^${}()|[\]\\/-]/g,'\\$&'),L=w.slice().sort((a,b)=>b.length-a.length),en=L.filter(x=>/[ -~]$/.test(x)),ko=L.filter(x=>!/[ -~]$/.test(x));
 AI.wrx=new RegExp(`(?<![A-Za-z0-9가-힣/._-])(?:${ko.map(q).join('|')}|(?:${en.map(q).join('|')})(?![A-Za-z0-9/_-]|\\.\\w))`,'gi');if(AI.open&&!AI.busy)aiDraw()}catch(e){}AI.wgo=false}
const AIWX='code,pre,button,a,h4,h5,th,summary,footer,nav,.ai-op,.ai-ss,.ai-how,.ai-more,.ai-n,.ai-fx,.ai-src';
function aiMark(el,m){if(!AI.wrx||!m.done||m.done.rule==='help'||!m.content)return;const seen=new Set([(m.src?.[0]?.title||'').toLowerCase()]),w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement.closest(AIWX)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT}),T=[];
 while(w.nextNode())T.push(w.currentNode);let n=0;for(const t of T){if(n>=24)break;const s=t.data;let o=0,f=null,x;AI.wrx.lastIndex=0;
  while(n<24&&(x=AI.wrx.exec(s))){const k=x[0].toLowerCase();if(seen.has(k))continue;seen.add(k);n++;f=f||document.createDocumentFragment();f.append(s.slice(o,x.index));const b=document.createElement('button');b.type='button';b.className='ai-w1';b.dataset.wd=x[0];b.title='누르면 뜻을 보여 줍니다';b.textContent=x[0];f.append(b);o=x.index+x[0].length}
  if(f){f.append(s.slice(o));t.replaceWith(f)}}}
function aiPopX(){document.querySelector('.ai-pop')?.remove()}
async function aiPop(b){const old=document.querySelector('.ai-pop'),same=old&&old._for===b;aiPopX();if(same)return;const w=b.dataset.wd;let r;try{r=await api('assist/word?w='+encodeURIComponent(w))}catch(e){return toast('warn','말 풀이',e.message)}if(!b.isConnected)return;
 const p=document.createElement('div');p.className='ai-pop';p._for=b;p.setAttribute('role','dialog');p.setAttribute('aria-label',r.t+' 뜻');p.innerHTML=`<b>${esc(r.t)}</b><p>${esc(r.a)}</p>${r.b?`<p class="mute">${esc(r.b)}</p>`:''}<div>${r.q?`<button class="btn sm" type="button" data-idea="${esc(r.q)}">자세히</button>`:''}<button class="btn sm" type="button" data-popx>닫기</button></div>`;
 const bx=$('#aiB');bx.append(p);const a=b.getBoundingClientRect(),c=bx.getBoundingClientRect(),W=Math.min(330,c.width-24);p.style.width=W+'px';p.style.left=Math.max(12,Math.min(a.left-c.left,c.width-W-12))+'px';
 const h=p.offsetHeight,top=a.bottom-c.top+bx.scrollTop+6;p.style.top=(a.bottom+h+10>c.bottom&&a.top-c.top>h+10?a.top-c.top+bx.scrollTop-h-6:top)+'px';p.scrollIntoView({block:'nearest'});p.querySelector('button').focus({preventScroll:true})}
function aiMsg(m){const ns=new Set((m.src||[]).map(s=>s.n)),used=new Set(m.done?.used||[]),d=m.done;
 const dc=d?.direct,srcs=dc?(m.src||[]).filter(s=>d.choose||s.n!==1):(m.src||[]).filter(s=>!d||!used.size||used.has(s.n)||s.kind==='live'||s.kind==='screen'),rest=(m.src||[]).filter(s=>!srcs.includes(s));
 const pre=!d&&!m.err&&!m.content&&(m.src||[]).find(s=>s.kind==='lib');
 const one=s=>`<details class="ai-s" data-n="${s.n}"${s===pre?' open':''}><summary><i>${s.n}</i><span>${esc(s.title)}</span><small>${s.fid?`${+s.page}쪽`:esc(s.label)}</small></summary>${s.md?`<div class="ai-md">${aiMd(s.md)}</div>`:`<pre>${esc(s.text)}</pre>`}${aiRef(s.ref)}${s.fid?`<a class="btn sm" target="_blank" rel="noopener" href="api/assist/lib/${+s.fid}/file${s.pdf?'#page='+(+s.page||1):''}">원문 열기</a>`:s.node&&s.kind==='live'?`<button class="btn sm" type="button" data-aidev="${esc(s.node)}">장비 열기</button>`:s.view?`<button class="btn sm" type="button" data-aigo="${esc(s.view)}">화면 열기</button>`:''}</details>`;
 return`${m.fix?.length?`<p class="ai-fx">오타로 보고 이렇게 읽었습니다: ${m.fix.map(x=>`${esc(x[0])} → <b>${esc(x[1])}</b>`).join(', ')} <button type="button" data-airaw title="고치지 않고 쓴 그대로 다시 찾습니다">쓴 그대로 찾기</button></p>`:''}${m.how?.sure?aiHow(m):''}${m.content?aiMd(m.content,ns):''}${m.state?`<p class="ai-w"><span class="ai-dot"></span>${esc(m.state)}</p>`:''}${m.err?`<p class="ai-e">${esc(m.err)}</p>`:''}
 ${dc&&!d.choose?aiRef(m.src?.[0]?.ref):''}${dc&&d.choose?'<p>딱 맞는 카드를 고르지 못했습니다. 아래에서 가까운 것을 눌러 보세요. 장비 이름이나 증상을 더 적으면 정확해집니다.</p>':''}${d?.note&&!['pick','nomodel'].includes(d.note)?`<p class="ai-n">${esc(d.note)}. 저장된 지식 카드로 대신 답했습니다.</p>`:''}
 ${d?.cut?`<p class="ai-n">답이 길어 중간에 잘렸습니다. ${d.long?'질문을 나눠서 물어보세요.':'더 자세히를 누르면 길게 답합니다.'}</p>`:''}
 ${d&&!d.guide&&!dc&&!used.size?`<p class="ai-n">${(m.src||[]).length?'답에 자료 번호가 없습니다. 모델의 일반 지식일 수 있으니 아래 자료와 비교하세요.':'맞는 자료가 없어 모델의 일반 지식으로 답했습니다. 확인하고 쓰세요.'}</p>`:''}
 ${d?.ips?.length?`<p class="ai-n">자료에 없는 IP 가 있습니다: <b class="mono">${d.ips.map(esc).join(', ')}</b>. 실제 값인지 확인하세요.</p>`:''}
 ${d?aiOpts(d):''}
 ${srcs.length?`<div class="ai-ss"><h5>${dc?d.choose?'가까운 카드':'함께 볼 카드':d&&used.size?'답에 쓴 자료':pre?'답을 쓰는 동안 먼저 보세요':'찾은 자료'}</h5>${srcs.map(one).join('')}</div>`:''}${rest.length&&!dc?`<details class="ai-more"><summary>쓰지 않은 자료 ${rest.length}개</summary>${rest.map(one).join('')}</details>`:''}${(d&&!d.guide)||m.err?aiMore(m.more):''}
 ${m.how&&!m.how.sure&&(d||m.err)?aiHow(m):''}${d?.guide?'<footer><button class="btn sm" type="button" data-ainog>AI 에게 다시 묻기</button><span class="mute">찾던 기능이 아니면 누르세요</span></footer>':d?.ask||d?.rule==='help'?'':d?.rule==='ask'?`<footer>${d.box?'<button class="btn sm" type="button" data-aibx="del">질문함에서 빼기</button>':'<button class="btn sm" type="button" data-aibx="add">질문함에 남기기</button>'}${m.content.includes('```')?'<button class="btn sm" type="button" data-aicw>보낼 글 복사</button>':''}${AI.st?.model?'<button class="btn sm" type="button" data-ainog title="자료에 없는 내용이라 틀릴 수 있습니다">AI가 아는 대로 답하기</button>':''}</footer>`:dc?`${aiLearnB(m)}<footer>${d.choose?'':'<button class="btn sm" type="button" data-aic>복사</button>'}${AI.st?.model&&!['calc','draft','diag','help','qa','learn'].includes(d.rule)?'<button class="btn sm" type="button" data-ail title="이 카드들을 읽고 모델이 질문에 맞춰 설명합니다. 사실은 카드가 더 정확합니다">AI 에게 풀어 달라고 하기</button>':''}${m.fb?`<span class="mute">${m.fb==='good'?'도움됨으로 남겼습니다':'틀림으로 남겼습니다'}</span>`:'<button class="btn sm" type="button" data-fb="good">도움됨</button><button class="btn sm" type="button" data-fb="bad">틀림</button>'}${d.choose?(d.box?'<span class="mute">질문함에 남겼습니다</span>':'<button class="btn sm" type="button" data-aibx="add">찾는 내용이 없어요</button>'):''}</footer>`:d?`<footer><button class="btn sm" type="button" data-aic>복사</button>${d.long?'':'<button class="btn sm" type="button" data-ail title="명령과 확인 방법까지 길게 답합니다. 시간이 더 걸립니다">더 자세히</button>'}${m.fb?`<span class="mute">${m.fb==='good'?'도움됨으로 남겼습니다':'틀림으로 남겼습니다'}</span>`:'<button class="btn sm" type="button" data-fb="good">도움됨</button><button class="btn sm" type="button" data-fb="bad">틀림</button>'}<span class="sp"></span><small class="mute" title="첫 글자까지 ${d.stat.first}초, 초당 ${d.stat.tps}토큰">${can('settings')&&d.stat.write?`준비 ${Math.round(d.stat.load||0)} · 읽기 ${Math.round(d.stat.read||0)} · 쓰기 ${Math.round(d.stat.write)}초`:Math.round(d.stat.sec)+'초'}</small></footer>`:''}`}
let aiRaf=0;function aiLive(m){if(aiRaf)return;aiRaf=requestAnimationFrame(()=>{aiRaf=0;const i=AI.msgs.indexOf(m),el=document.querySelector(`#aiB [data-m="${i}"]`),b=$('#aiB');if(!el)return;
 const stick=b.scrollHeight-b.scrollTop-b.clientHeight<90,open=[...el.querySelectorAll('.ai-s[open]')].map(x=>x.dataset.n);aiPopX();el.innerHTML=aiMsg(m);aiMark(el,m);open.forEach(n=>{const x=el.querySelector(`.ai-s[data-n="${n}"]`);if(x)x.open=true});if(stick)b.scrollTop=b.scrollHeight})}
async function aiAsk(q,noguide,long,diag,raw,last){const T=aiTab();q=(q||'').replace(/^\s*\n|\s+$/g,'');if(q.length<200)q=q.trim();if(!q||T.busy||aiOff())return;AI.vh=false;
 const hist=T.msgs.filter(m=>m.content&&!m.err).slice(-6).map(m=>({role:m.role,content:m.content.slice(0,4000)}));diag=diag??(T.msgs[T.msgs.length-1]?.done?.diag||'');      // 되묻는 중이면 어디까지 물었는지 함께 보냄

 const screen=aiScreen(),m={role:'assistant',content:'',src:[],state:'자료 찾는 중',dev:aiSel()};T.msgs.push({role:'user',content:long?q+' (더 자세히)':q},m);if(!T.title)T.title=q.replace(/\s+/g,' ').slice(0,40);T.busy=true;const ctl=T.ctl=new AbortController();const t=$('#aiQ');t.value='';t.style.height='auto';aiDraw();aiSave(T);
 const prev=AI.chain;let rel;AI.chain=new Promise(r=>rel=r);      // 한 사람이 한 번에 하나씩만 물을 수 있어, 다른 탭의 답이 끝나면 이어서 시작
 try{if(AI.tabs.some(x=>x!==T&&x.busy)){m.state='다른 탭의 답이 끝나면 시작합니다';aiLive(m)}
  await Promise.race([prev,new Promise((_,j)=>ctl.signal.addEventListener('abort',()=>j(new DOMException('','AbortError'))))]);m.state='자료 찾는 중';aiLive(m);
  const r=await fetch('api/assist/chat',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({q,tid:S.ctx==='sim'?'':S.cur||'',hist,screen,diag,raw:!!raw,noguide:!!noguide,long:!!long,last:last||''}),signal:ctl.signal});
  if(r.status===401){showLogin();throw new Error('로그인이 필요합니다')}
  if(!r.ok){let d=r.status;try{d=(await r.json()).detail}catch(e){}throw new Error(d)}
  const rd=r.body.getReader(),dec=new TextDecoder();let buf='';
  for(;;){const{done,value}=await rd.read();if(done)break;buf+=dec.decode(value,{stream:true});let i;
   while((i=buf.indexOf('\n'))>=0){const ln=buf.slice(0,i);buf=buf.slice(i+1);if(!ln.trim())continue;const e=JSON.parse(ln);
    if(e.type==='how'){m.how=e;m.state=''}else if(e.type==='fix')m.fix=e.items;else if(e.type==='src'){m.src=e.src;m.more=e.more||[];m.state='자료 읽는 중'}else if(e.type==='wait')m.state=e.ahead?`차례 기다리는 중 · 앞에 ${e.ahead}명`:'곧 시작합니다';else if(e.type==='pick')m.state='알맞은 카드를 고르는 중';else if(e.type==='start')m.state='답을 쓰는 중';
    else if(e.type==='tok'){m.content+=e.t;m.state=''}else if(e.type==='done')m.done=e;else if(e.type==='err')m.err=e.msg;aiLive(m)}}
  if(!m.done&&!m.err)m.err='답이 끝나기 전에 연결이 끊겼습니다'}
 catch(e){m.err=e.name==='AbortError'?'멈췄습니다':e.message}
 prev.then(rel);m.state='';T.busy=false;T.ctl=null;if(!T.dead)aiSave(T);const cur=AI.open&&AI.cur===T&&!AI.vh;T.ping=!cur&&AI.tabs.includes(T);
 if(cur){aiDraw();$('#aiQ').focus();if(m.done?.direct){const b=$('#aiB'),u=b.querySelector(`[data-m="${T.msgs.indexOf(m)}"]`)?.previousElementSibling;if(u)b.scrollTop+=u.getBoundingClientRect().top-b.getBoundingClientRect().top-10}}else aiTabs()}
async function aiCopy(t){try{await navigator.clipboard.writeText(t);toast('ok','복사했습니다',t.slice(0,60))}catch(e){toast('warn','복사 실패','브라우저가 복사를 막았습니다')}}
async function aiClick(e){const c=e.target.closest('.ai-cmd');if(c)return aiCopy(c.textContent);const t=e.target.closest('button');if(!t)return;
 if(t.dataset.wd)return aiPop(t);if('popx'in t.dataset)return aiPopX();
 if('aiset'in t.dataset){aiToggle(false);AG.tab='asst';lsSet('fabricops.agTab','asst');if(location.hash==='#agent')renderAgent();else go('agent');return}
 if(t.dataset.ho)return aiHOpen(t.dataset.ho);if(t.dataset.hx)return aiHDel(t.dataset.hx);
 if(t.dataset.idea){const o=AI.msgs[+t.closest('[data-m]')?.dataset.m];return aiAsk(t.dataset.idea,false,false,o?.done?.diag)}if('aipre'in t.dataset)return aiCopy(t.closest('.ai-prw').querySelector('pre').textContent);if('aiplain'in t.dataset){const w=t.closest('.ai-cf'),p=w.querySelector('pre');p.hidden=!p.hidden;w.querySelector('.l').hidden=!p.hidden;t.textContent=p.hidden?'명령만 보기':'설명 같이 보기';t.setAttribute('aria-pressed',String(!p.hidden));return}if(t.dataset.aigo){if(innerWidth<1100)aiToggle(false);return go(t.dataset.aigo)}
 if(t.dataset.aidev){if(innerWidth<1100)aiToggle(false);if(mnode(t.dataset.aidev))openDrawer(t.dataset.aidev);return}
 const a=t.closest('[data-m]'),m=a&&AI.msgs[+a.dataset.m];if(!m)return;
 if(t.dataset.how!=null)return aiGuide(m.how.items[+t.dataset.how],m.dev);
 if(t.dataset.ailn){if(AI.busy)return toast('warn','사내 AI','앞 질문에 답하는 중입니다');return aiAsk(AILN[t.dataset.ailn],false,false,'',false,aiBase(m))}
 if('aicw'in t.dataset){const x=(m.content.match(/```\n([\s\S]*?)\n```/)||[])[1];return x&&aiCopy(x)}
 if(t.dataset.aibx){const i=AI.msgs.indexOf(m),q=AI.msgs[i-1]?.content||'';t.disabled=true;try{if(t.dataset.aibx==='del'){await api('assist/asks/'+m.done.box,{method:'DELETE'});m.done.box='';toast('ok','질문함','질문을 뺐습니다')}else{const r=await api('assist/asks',{method:'POST',body:JSON.stringify({q:q.slice(0,300),tid:S.ctx==='sim'?'':S.cur||''})});m.done.box=r.id;toast('ok','질문함','아는 사람이 답하면 다음부터 그 답을 보여 드립니다')}aiLive(m);aiSave(aiTab())}catch(err){t.disabled=false;toast('warn','질문함',err.message)}return}
 if('ainog'in t.dataset){const q=AI.msgs[AI.msgs.indexOf(m)-1]?.content;AI.msgs=AI.msgs.slice(0,-2);return aiAsk(q,true)}
 if('airaw'in t.dataset){const q=AI.msgs[AI.msgs.indexOf(m)-1]?.content;if(AI.busy)return;AI.msgs=AI.msgs.slice(0,-2);return aiAsk(q,false,false,'',true)}
 if('ail'in t.dataset){const q=AI.msgs[AI.msgs.indexOf(m)-1]?.content;return AI.busy?toast('warn','사내 AI','앞 질문에 답하는 중입니다'):aiAsk(q,true,true)}
 if(t.dataset.sec){const h=[...t.closest('.ai-toc').parentElement.children].filter(x=>x.classList.contains('ai-sec'))[+t.dataset.sec];if(h){h.scrollIntoView({block:'start',behavior:'smooth'});h.focus({preventScroll:true})}return}
 if(t.dataset.ref){const s=a.querySelector(`.ai-s[data-n="${+t.dataset.ref}"]`);if(s){const o=s.closest('.ai-more');if(o)o.open=true;s.open=true;s.scrollIntoView({block:'nearest'})}return}
 if('aic'in t.dataset)return aiCopy(m.content.replace(/^\s*\|(.*)\|\s*$/gm,(x,r)=>r.split('|').map(c=>c.trim()).join('\t')).replace(/^#{1,4} /gm,'').replace(/¦/g,'|').replace(/^`(.+)` :: (.*)$/gm,(x,c,d)=>d?c+'\t'+d.replace(/^\[!\]/,'(주의) '):c));
 if(t.dataset.fb){m.fb=t.dataset.fb;aiLive(m);try{await api('assist/feedback',{method:'POST',body:JSON.stringify({good:m.fb==='good',q:AI.msgs[AI.msgs.indexOf(m)-1]?.content,a:m.content})});aiSave(aiTab())}catch(err){m.fb='';aiLive(m);toast('warn','평가 저장 실패',err.message)}}}

/* ---------- 관리 화면 ---------- */
const aiGB=n=>n?`${(n/1e9).toFixed(1)}GB`:'';
/* 질문함: AI 가 답하지 못한 질문. 아는 사람이 답하면 다음부터 그 답을 보여 줌 */
const AIWHY={ours:'회사마다 답이 다른 질문',odd:'자료에 없는 말',none:'맞는 자료 없음',user:'직접 남김'};
function aiBoxH(){const B=AI.box,op=can('console'),L=B.rows,f=AI.bf||'open',V=L.filter(x=>f==='done'?x.a:!x.a),tn=t=>(S.topos||[]).find(x=>x.id===t)?.name||'';
 return`<h2>질문함 <small>답을 기다리는 질문 ${B.open}개</small></h2><p class="mute">${op?'AI 가 모른다고 답한 질문이 여기에 쌓입니다. 한 번만 답해 두면 다음에 누가 같은 것을 물어도 그 답을 보여 줍니다.':'내가 물었는데 AI 가 답하지 못한 질문입니다. 운영자가 답하면 여기와 AI 창에서 볼 수 있습니다.'}</p>
 <div class="acts" style="justify-content:flex-start"><button class="btn sm${f==='open'?' pri':''}" type="button" data-bf="open">답 없음 ${B.open}</button><button class="btn sm${f==='done'?' pri':''}" type="button" data-bf="done">답 있음 ${L.length-B.open}</button></div>
 ${V.length?V.slice(0,100).map(x=>`<div class="ai-bq" data-bq="${esc(x.id)}"><b>${esc(x.q)}</b><small class="mute">${esc(AIWHY[x.why]||'')} · ${+x.cnt}번 물음${x.by?.length?` · ${x.by.slice(0,3).map(esc).join(', ')}${x.by.length>3?` 외 ${x.by.length-3}명`:''}`:''} · ${agT(x.last)}${x.tid?` · ${esc(tn(x.tid)||'한 고객')}${x.a?'에만 보임':'에서 물음'}`:''}</small>${x.a&&AI.be!==x.id?`<p class="qa">${esc(x.a)}</p><small class="mute">${esc(x.who)} · ${agT(x.at)}</small>`:''}
 ${AI.be===x.id?`<form data-bform="${esc(x.id)}"><label>질문 <input class="f" name="q" maxlength="300" value="${esc(x.q)}"></label><label>답 <textarea class="f" name="a" maxlength="4000" placeholder="예: VPN 신청은 그룹웨어 → 신청서 → 원격 접속에서 합니다. 승인은 보안팀 내선 1234">${esc(x.a)}</textarea></label><label>다르게 묻는 말 (한 줄에 하나, 없어도 됨) <textarea class="f" name="alt" rows="2" style="min-height:48px">${esc((x.alt||[]).join('\n'))}</textarea></label>${x.tid?`<label class="ck"><input type="checkbox" name="only" ${(S.topos||[]).length>1?'checked':''}> 이 지도(${esc(tn(x.tid)||'고객')})를 볼 때만 이 답을 보여 주기</label>`:''}<div class="acts" style="justify-content:flex-start"><button class="btn pri sm">답 저장</button><button class="btn sm" type="button" data-bx>취소</button><span class="mute">비밀번호는 적지 마세요</span></div></form>`:op?`<div class="acts" style="justify-content:flex-start;margin-top:8px"><button class="btn sm" type="button" data-be="${esc(x.id)}">${x.a?'고치기':'답하기'}</button><button class="btn sm" type="button" data-bd="${esc(x.id)}">삭제</button></div>`:!x.a?`<div class="acts" style="justify-content:flex-start;margin-top:8px"><button class="btn sm" type="button" data-bd="${esc(x.id)}">빼기</button></div>`:''}</div>`).join(''):`<p class="mute">${f==='done'?'답을 남긴 질문이 없습니다.':'기다리는 질문이 없습니다.'}</p>`}`}
async function aiBoxLoad(){AI.box=await api('assist/asks')}
function aiBoxDraw(){const e=$('#aiBox');if(e)e.innerHTML=aiBoxH()}
function aiBoxInit(e){if(!e)return;e.addEventListener('click',async ev=>{const t=ev.target.closest('button');if(!t)return;const d=t.dataset;
  if(d.bf){AI.bf=d.bf;AI.be='';return aiBoxDraw()}if(d.be){AI.be=d.be;aiBoxDraw();return e.querySelector('textarea')?.focus()}if('bx'in d){AI.be='';return aiBoxDraw()}
  if(d.bd){const x=AI.box.rows.find(y=>y.id===d.bd);return confirmDlg('질문 삭제',`'${x?.q}' 질문${x?.a?'과 답':''}을 지웁니다.`,'삭제',async()=>{try{await api('assist/asks/'+d.bd,{method:'DELETE'});await aiBoxLoad();aiBoxDraw()}catch(err){toast('crit','실패',err.message)}})}});
 e.addEventListener('submit',async ev=>{ev.preventDefault();ev.stopPropagation();const f=ev.target,v=f.elements;try{await api('assist/asks/'+f.dataset.bform,{method:'PUT',body:JSON.stringify({q:v.q.value,a:v.a.value,alt:v.alt.value.split('\n').map(x=>x.trim()).filter(Boolean),only:!!v.only?.checked})});toast('ok','질문함',v.a.value.trim()?'답을 저장했습니다. 이제 같은 질문에 이 답을 보여 줍니다':'답을 지웠습니다');AI.be='';await aiBoxLoad();aiBoxDraw()}catch(err){toast('crit','저장 실패',err.message)}})}
async function agAsst(){const b=agB();if(!can('console')){try{await aiBoxLoad()}catch(e){AI.box={rows:[],open:0}}b.innerHTML=`<div class="ai-m"><div class="card"><p class="mute">설정과 문서 관리는 운영자부터 볼 수 있습니다. 질문은 위쪽 <b>AI</b> 버튼으로 하세요.</p></div><section class="card ai-box" id="aiBox">${aiBoxH()}</section></div>`;aiBoxInit($('#aiBox'));return}
 try{[AI.cfg,AI.docs,AI.gl,AI.ev,AI.lib,AI.box]=await Promise.all([api('assist/config'),api('assist/docs'),api('assist/glossary'),api('assist/eval'),api('assist/lib'),api('assist/asks')])}catch(e){b.innerHTML=`<p class="err">${esc(e.message)}</p>`;return}
 const C=AI.cfg,ad=can('settings'),dis=ad?'':'disabled',K=C.stats.kinds;
 b.innerHTML=`<div class="ai-m" id="aiM">
 <section class="card"><h2>모델 서버 연결 <span class="chip ${C.enabled?'ok':''}">${C.enabled?C.model?'켜짐':'켜짐 · 모델 없음':'꺼짐'}</span></h2>
 <p class="mute">Ollama 는 이 서버 PC 에만 있으면 됩니다. 접속하는 직원은 설치할 것이 없습니다. 회사 서버로 옮기면 주소와 모델 이름만 바꾸세요.</p>
 <div class="ai-g"><label>모델 서버 주소<input class="f mono" id="aiU" value="${esc(C.url)}" ${dis}></label><label>모델 이름<input class="f mono" id="aiMd" list="aiMl" value="${esc(C.model)}" placeholder="qwen3.5:4b" ${dis}><datalist id="aiMl">${(AI.test?.models||[]).filter(m=>!m.blocked).map(m=>`<option value="${esc(m.name)}">`).join('')}</datalist></label> <label title="비워 두면 낱말로만 찾습니다">뜻으로 찾기 모델 (선택)<input class="f mono" id="aiEm" list="aiMl" value="${esc(C.embed||'')}" placeholder="bge-m3" ${dis}></label><label>AI 이름<input class="f" id="aiNm" maxlength="40" value="${esc(C.name)}" ${dis}></label></div>
 <p class="mute">모델 이름을 비우고 켜면 모델 없이 지식 카드로만 답합니다. 그래픽카드가 없거나 모델을 둘 수 없는 곳에서 쓰세요.${C.semantic?.on?` <b>뜻으로 찾기를 준비하는 중입니다 (${C.semantic.n}/${C.semantic.total||'?'}). 끝날 때까지는 낱말로 찾습니다.</b>`:C.semantic?.why?` <b class="bad">뜻으로 찾기: ${esc(C.semantic.why)}</b>`:C.semantic?.rows?` 뜻으로 찾기가 켜져 있습니다 (${C.semantic.rows.toLocaleString()}개).`:''}</p>
 <div id="aiT">${aiTest()}</div>
 ${ad&&C.model?`<div class="acts" style="justify-content:flex-start"><button class="btn" type="button" id="aiSp" ${AI.spb?'disabled':''}>${AI.spb?'재는 중':'속도 재기'}</button><span class="mute">받아 둔 모델마다 이 서버에서 직접 재서 비교합니다. 모델 하나에 1~2분 걸립니다.</span></div><div id="aiSpo">${aiSpeedH()}</div>`:''}
 <details><summary>속도와 길이 조절</summary><div class="ai-g"><label>자료 길이 (토큰)<input class="f" type="number" id="aiE" min="300" max="8000" value="${C.evidence}" ${dis}></label><label>답변 길이 (토큰)<input class="f" type="number" id="aiA" min="100" max="3000" value="${C.answer}" ${dis}></label><label>문맥 길이 (토큰)<input class="f" type="number" id="aiC" min="2048" max="32768" step="1024" value="${C.ctx}" ${dis}></label><label>동시에 답할 사람<input class="f" type="number" id="aiPa" min="1" max="8" value="${C.parallel}" ${dis}></label></div>
 <p class="mute">자료를 줄이면 첫 글자가 빨리 나오고, 늘리면 근거가 많아집니다. 그래픽카드가 작은 PC 에서는 동시 1명을 권합니다.</p></details>
 ${ad?`<div class="acts"><label class="ck"><input type="checkbox" id="aiOn" ${C.enabled?'checked':''}> 모든 사용자가 쓸 수 있게 켜기</label><span class="sp"></span><button class="btn" type="button" id="aiTe">연결 확인</button><button class="btn pri" type="button" id="aiSv">저장</button></div>`:''}</section>

 <section class="card ai-box" id="aiBox">${aiBoxH()}</section>

 <section class="card"><h2>AI 가 찾아보는 자료 <small>${C.stats.total}조각</small></h2>
 <ul class="ai-k">${K.map(k=>`<li><b>${k.n}</b>${esc(k.name)}</li>`).join('')}<li title="장비와 시스템 ${+C.stats.cmds.os}종"><b>${+C.stats.cmds.rows}</b>명령어 사전</li><li title="공식 명령 참고서에서 뽑은 드문 명령의 이름과 짧은 풀이"><b>${+C.stats.cmds.index||0}</b>참고서 명령 색인</li></ul>
 <p class="mute">장애 보고서의 원인과 조치, 인수인계, 변경 작업은 쓰는 대로 자동으로 들어갑니다. 비밀번호와 키는 가린 뒤에 찾습니다.</p>
 <div class="acts" style="justify-content:flex-start"><label class="btn">문서 올리기<input type="file" id="aiFi" accept=".txt,.md,.csv,.log,.cfg,.conf,.ini,.json,.yml,.yaml" multiple hidden></label><span class="mute">txt, md, csv, log, cfg · 문서 하나에 40만 자까지</span><span class="sp"></span><button class="btn" type="button" id="aiEx" title="올린 문서와 회사 용어를 파일 하나로 저장">지식 내보내기</button><label class="btn" title="다른 서버에서 내보낸 파일을 합치기">지식 가져오기<input type="file" id="aiIm" accept=".json" hidden></label></div>
 ${AI.docs.length?`<table><thead><tr><th>문서</th><th>올린 사람</th><th>글자 수</th><th></th></tr></thead><tbody>${AI.docs.map(d=>`<tr><td>${esc(d.name)}</td><td>${esc(d.by)}</td><td>${d.chars.toLocaleString()}</td><td>${ad||d.by===S.user?`<button class="btn sm" type="button" data-ddel="${esc(d.id)}">삭제</button>`:''}</td></tr>`).join('')}</tbody></table>`:'<p class="mute">올린 문서가 없습니다. 장애 대응 절차, 회선 정보, 장비 매뉴얼을 넣으면 답이 좋아집니다.</p>'}
 <form id="aiSr" class="ai-r"><input class="f" id="aiSq" placeholder="질문을 넣으면 AI 에게 어떤 자료가 가는지 보여 줍니다" value="${esc(AI.srch?.q||'')}"><button class="btn">찾아보기</button></form><div id="aiSo">${aiSrch()}</div></section>

 <section class="card" id="aiLb">${aiLibH()}</section>

 <section class="card"><h2>용어 사전 <small>기본 ${AI.gl.base}개 + 회사 용어</small></h2><p class="mute">현장에서 쓰는 말을 한 줄에 하나씩 <code>현장 용어 = 뜻</code> 으로 적으세요. 예: <code>본코 = HQ-CORE1 본사 코어 스위치</code></p>
 <textarea class="f" id="aiGl" rows="5" spellcheck="false">${esc(AI.gl.text)}</textarea><div class="acts"><button class="btn" type="button" id="aiGs">용어 저장</button></div></section>

 <section class="card" id="aiEv">${aiEval()}</section>
 ${C.feedback.good+C.feedback.bad?`<section class="card"><h2>사용자 평가 <small>도움됨 ${C.feedback.good} · 틀림 ${C.feedback.bad}</small></h2>${C.feedback.recent.length?`<p class="mute">틀렸다고 한 질문입니다. 맞는 내용을 문서나 용어 사전에 넣으면 다음부터 나아집니다.</p><ul>${C.feedback.recent.map(r=>`<li>${esc(r.q)} <small class="mute">${esc(r.by)} · ${agT(r.t)}</small></li>`).join('')}</ul>`:''}</section>`:''}</div>`;
 aiBoxInit($('#aiBox'));const M=$('#aiM');M.onclick=aiMClick;M.onchange=e=>{if(e.target.id==='aiFi')aiUp(e.target);if(e.target.id==='aiIm')aiImport(e.target);if(e.target.id==='aiLf')aiLibUp(e.target)};$('#aiSr').onsubmit=async e=>{e.preventDefault();const q=$('#aiSq').value.trim();if(!q)return;try{AI.srch={q,...await api('assist/search',{method:'POST',body:JSON.stringify({q,tid:S.cur||''})})}}catch(err){return toast('warn','찾기 실패',err.message)}$('#aiSo').innerHTML=aiSrch()};
 clearTimeout(AI.poll);if(AI.ev.job)aiPoll();aiLibPoll()}
const aiMB=n=>n>1e9?(n/1e9).toFixed(1)+'GB':n>1e6?Math.round(n/1e6)+'MB':Math.max(1,Math.round(n/1e3))+'KB';
function aiLibH(){const B=AI.lib,j=B.job,ad=can('settings'),G={};for(const f of B.files)(G[f.vendor+(f.product?' · '+f.product:'')]??=[]).push(f);
 const vs=[...new Set(['Cisco','Broadcom',...B.files.map(f=>f.vendor)])],ps=[...new Set(B.files.map(f=>f.product).filter(Boolean))];
 return`<h2>공식 문서 <small>${B.files.length}개 · ${B.pages.toLocaleString()}쪽</small></h2><p class="mute">제조사 문서를 PDF 로 받아 넣으면 한국어로 물어도 영어 원문에서 찾아 쪽 번호와 함께 답합니다. 제조사와 제품, 버전은 첫 장을 읽고 자동으로 나눕니다. 사이트를 통째로 긁어 오는 것은 제조사 약관에 어긋날 수 있어 넣지 않았습니다.</p>
 ${ad?`<div class="ai-g"><label>제조사<input class="f" id="aiLv" list="aiLvl" maxlength="40" value="${esc(AI.lv||'')}" placeholder="비워 두면 자동"><datalist id="aiLvl">${vs.map(v=>`<option value="${esc(v)}">`).join('')}</datalist></label><label>제품과 버전<input class="f" id="aiLpr" list="aiLpl" maxlength="60" value="${esc(AI.lpr||'')}" placeholder="비워 두면 자동"><datalist id="aiLpl">${ps.map(v=>`<option value="${esc(v)}">`).join('')}</datalist></label></div>
 <div class="acts" style="justify-content:flex-start"><label class="btn">PDF 넣기<input type="file" id="aiLf" accept=".pdf,.txt,.md,.html,.htm" multiple hidden></label><button class="btn" type="button" id="aiLs" title="서버 폴더에 직접 복사해 둔 문서를 찾아 읽습니다">폴더에서 찾기</button><span class="mute" id="aiLu">파일 하나에 400MB까지, 더 크면 폴더에</span></div>
 <details><summary>문서가 많을 때: 폴더에 한꺼번에 넣기</summary><p class="mute">받은 파일을 서버 PC 의 아래 폴더에 <b>그대로 몽땅</b> 복사하고 폴더에서 찾기를 누르세요. 직접 나누고 싶으면 제조사\\제품과 버전\\파일.pdf 모양으로 넣으면 그 이름을 씁니다.</p><code class="ai-cmd" data-copy>${esc(B.dir)}</code></details>`:''}
 ${j.on?`<div class="ai-run">읽는 중: <b>${esc(j.file)}</b>${j.n?` ${j.p}/${j.n}쪽`:''}${j.left>1?` · 뒤에 ${j.left-1}개`:''}<i><u style="width:${j.n?j.p/j.n*100:3}%"></u></i></div>`:''}
 ${Object.entries(G).map(([g,fs])=>`<h3>${esc(g)}</h3><table><tbody>${fs.map(f=>`<tr><td>${f.state==='ok'?`<a href="api/assist/lib/${f.id}/file" target="_blank" rel="noopener">${esc(f.name)}</a>`:esc(f.name)}${f.state!=='ok'?'':`<div class="mute" style="font-size:12px">${esc(f.rel.split('/').pop())}</div>`}${f.why?`<div class="${f.state==='fail'?'bad':'mute'}" style="font-size:12.5px">${esc(f.why)}</div>`:''}</td><td style="width:90px">${f.state==='ok'?f.pages.toLocaleString()+'쪽':({wait:'기다림',read:'읽는 중',dup:'중복',fail:'<span class="bad">실패</span>'}[f.state]||'')}</td><td class="mute" style="width:80px">${aiMB(f.size)}</td><td style="width:70px">${ad?`<button class="btn sm" type="button" data-ldel="${f.id}">삭제</button>`:''}</td></tr>`).join('')}</tbody></table>`).join('')||'<p class="mute">넣은 공식 문서가 없습니다. 없어도 기본 지식으로 답하고, 어느 문서 몇 쪽을 보면 되는지 알려 줍니다.</p>'}${aiWish(B.wish)}`}
function aiWish(L){if(!L?.length)return'';const G={},n=L.filter(d=>d.have).length;for(const d of L)(G[d.cat]??=[]).push(d);
 return`<details class="ai-wish"><summary>받으면 좋은 공식 문서 ${L.length}개${n?` <span class="mute">(${n}개 넣음)</span>`:''}</summary><p class="mute">기본 지식을 쓸 때 근거로 삼은 문서입니다. 저작권 때문에 PDF 는 함께 드리지 못합니다. 제조사 페이지에서 PDF 를 받아 위에 넣으면 원문까지 찾아 답합니다.</p>${Object.entries(G).map(([g,ds])=>`<h3>${esc(g)}</h3><table><tbody>${ds.map(d=>{const u=aiUrl(d.url,d.vendor+' '+d.product+' '+d.title);return`<tr><td>${esc(d.title)}<div class="mute" style="font-size:12px">${esc(d.vendor)} ${esc(d.product)}</div></td><td style="width:90px">${(+d.pages).toLocaleString()}쪽</td><td style="width:120px">${d.have?'<span class="ok">넣음</span>':`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${d.url?'공식 페이지':'제목으로 찾기'}</a>`}</td></tr>`}).join('')}</tbody></table>`).join('')}</details>`}
function aiLibPoll(){clearTimeout(AI.lp);if(!AI.lib?.job.on&&!AI.lib?.files.some(f=>f.state==='wait'||f.state==='read'))return;AI.lp=setTimeout(async()=>{if(!$('#aiLb')||location.hash!=='#agent')return;try{AI.lib=await api('assist/lib')}catch(e){}if(!AI.up&&!$('#aiLb').contains(document.activeElement))$('#aiLb').innerHTML=aiLibH();aiLibPoll()},2000)}
async function aiLibUp(inp){const fs=[...inp.files],vendor=$('#aiLv').value.trim(),product=$('#aiLpr').value.trim();
 AI.lv=vendor;AI.lpr=product;AI.up=true;let ok=0;const N=6*1024*1024,say=t=>{const e=$('#aiLu');if(e)e.textContent=t};
 const b64=b=>new Promise((r,j)=>{const x=new FileReader();x.onload=()=>r(x.result.slice(x.result.indexOf(',')+1));x.onerror=()=>j(new Error('파일을 읽지 못했습니다'));x.readAsDataURL(b)});
 for(const f of fs){try{let up='',i=0;for(let o=0;o<f.size;o+=N,i++){say(`${f.name} 올리는 중 ${Math.round(o/f.size*100)}%`);const r=await api('assist/lib/upload',{method:'POST',body:JSON.stringify({up:up||undefined,i,name:f.name,vendor,product,size:f.size,data:await b64(f.slice(o,o+N))})});up=r.up||''}if(!f.size)throw new Error('빈 파일입니다');ok++}catch(e){toast('crit',`${f.name} 넣기 실패`,e.message)}}
 AI.up=false;if(ok)toast('ok','공식 문서',`${ok}개를 받았습니다. 읽는 동안 다른 일을 하셔도 됩니다`);await aiWait(400);try{AI.lib=await api('assist/lib')}catch(e){}if($('#aiLb')){$('#aiLb').innerHTML=aiLibH();aiLibPoll()}}
function aiTest(){const t=AI.test;if(!t)return'';if(!t.ok)return`<p class="ai-e">${esc(t.why)}</p>`;
 return`<p class="ai-okm">연결됨 · ${t.kind==='ollama'?'Ollama '+esc(t.version):'OpenAI 호환 서버'}${t.models.length?'':' · 받아 둔 모델이 없습니다. 서버 PC 에서 ollama pull qwen3.5:4b 를 실행하세요'}</p><div class="ai-ml">${t.models.map(m=>`<button type="button" class="btn sm" data-mdl="${esc(m.name)}" ${m.blocked?'disabled title="외부 서버에서 도는 모델이라 쓸 수 없습니다"':''}>${esc(m.name)} <small>${m.blocked?'외부 모델':aiGB(m.size)}</small></button>`).join('')}</div>`}
function aiSpeedH(){const L=AI.sp||[];if(!L.length)return'';const ok=L.filter(x=>x.sec),b=ok.length>1?ok.reduce((a,x)=>x.sec<a.sec?x:a):null;
 return`<table><thead><tr><th>모델</th><th>그래픽카드 비율</th><th>자료 읽기</th><th>답 쓰기</th><th>보통 질문 하나</th><th></th></tr></thead><tbody>${L.map(x=>`<tr><td class="mono">${esc(x.model)}</td>${x.err?`<td colspan="4" class="bad">${esc(x.err)}</td>`:x.sec?`<td>${x.gpu==null?'':x.gpu+'%'}</td><td>초당 ${x.read}토큰</td><td>초당 ${x.write}토큰</td><td><b>약 ${x.sec}초</b>${x===b?' <span class="chip ok">가장 빠름</span>':''}</td>`:'<td colspan="4" class="mute">재는 중</td>'}<td>${x.sec&&x.model!==AI.cfg.model?`<button class="btn sm" type="button" data-spu="${esc(x.model)}">이 모델 쓰기</button>`:x.model===AI.cfg.model?'<span class="mute">쓰는 중</span>':''}</td></tr>`).join('')}</tbody></table>
 <p class="mute">작은 모델은 빠른 대신 더 자주 틀립니다. 바꾼 뒤에는 아래 정답률 시험으로 확인하세요. 그래픽카드 비율이 100%가 아니면 나머지는 CPU 가 계산해 느려집니다.</p>`}
async function aiSpeed(){const say=()=>{const e=$('#aiSpo');if(e)e.innerHTML=aiSpeedH()};AI.spb=true;$('#aiSp').disabled=true;$('#aiSp').textContent='재는 중';
 try{AI.test=await api('assist/test',{method:'POST',body:JSON.stringify({url:AI.cfg.url})});if(!AI.test.ok)throw new Error(AI.test.why);
  const ms=AI.test.models.filter(m=>!m.blocked&&!/embed|bge|rerank/i.test(m.name)&&m.size<9e9).map(m=>m.name).sort((a,b)=>(b===AI.cfg.model)-(a===AI.cfg.model)).slice(0,5);if(!ms.length)throw new Error('잴 수 있는 모델이 없습니다');
  AI.sp=ms.map(model=>({model}));say();
  for(const x of AI.sp){try{Object.assign(x,await api('assist/speed',{method:'POST',body:JSON.stringify({model:x.model})}))}catch(e){x.err=e.message}say()}}
 catch(e){toast('warn','속도 재기',e.message)}
 AI.spb=false;const b=$('#aiSp');if(b){b.disabled=false;b.textContent='속도 재기'}}
function aiSrch(){const s=AI.srch;if(!s)return'';return`${s.terms.length?`<p class="mute">용어 풀이: ${s.terms.map(([a,b])=>`<b>${esc(a)}</b> → ${esc(b)}`).join(', ')}</p>`:''}${s.src.length?s.src.map((x,i)=>`<details class="ai-s"><summary><i>${i+1}</i><span>${esc(x.title)}</span><small>${esc(x.label)}</small></summary><pre>${esc(x.text)}</pre></details>`).join(''):'<p class="mute">맞는 자료가 없습니다</p>'}`}
const aiPc=(o)=>o&&o.n?Math.round(o.ok/o.n*100):0;
function aiSum(j){const s=j.sum||{},M={base:'모델만',kb:'사내 지식과 함께'};
 return`<div class="ai-pc">${j.modes.filter(m=>s[m]?.n).map(m=>`<div class="${m}"><span>${M[m]}</span><strong>${aiPc(s[m])}%</strong><i><u style="width:${aiPc(s[m])}%"></u></i><small>${s[m].ok}/${s[m].n}문제 · 평균 ${s[m].sec}초</small></div>`).join('')}</div>`}
function aiEval(){const E=AI.ev,j=E.job,ad=can('settings'),P=E.past||[];
 let h=`<h2>정답률 시험 <small>문제 ${E.total}개</small></h2><p class="mute">같은 문제를 "모델만"과 "사내 지식과 함께" 두 번 풀게 해서 비교합니다. 정답에 꼭 있어야 할 말로 채점하므로 참고용입니다. 틀린 답은 직접 읽어 보세요.</p>`;
 if(j){const done=j.rows.length,avg=done?j.rows.reduce((a,r)=>a+r.sec,0)/done:0,left=Math.round(avg*(j.total-done)/60);
  h+=`<div class="ai-run"><b>${done}/${j.total}</b> 푸는 중${done?` · 약 ${left<1?'1분 안에':left+'분'} 남음`:''}<i><u style="width:${done/j.total*100}%"></u></i>${ad?'<button class="btn sm" type="button" id="aiEs">그만하기</button>':''}</div>${aiSum(j)}`}
 else if(ad)h+=`<div class="acts" style="justify-content:flex-start"><select class="f" id="aiEn" style="width:auto"><option value="12">12문제 (빠르게)</option><option value="26">26문제</option><option value="${E.total}">전체 ${E.total}문제</option></select><button class="btn pri" type="button" id="aiEg" ${AI.cfg.model?'':'disabled'}>시험 시작</button><span class="mute">시험 중에도 사람이 물어보면 먼저 답합니다</span></div>`;
 if(P.length)h+=`<h3>지난 결과</h3>${P.slice(0,8).map(p=>`<details class="ai-past" data-ev="${esc(p.id)}"><summary><b>${esc(p.model)}</b> <span class="mute">${agT(p.t)} · ${p.sum[p.modes.at(-1)]?.n||0}문제${p.state==='done'?'':p.state==='error'?' · 오류로 멈춤':' · 중간에 멈춤'}</span></summary>${p.why?`<p class="ai-e">${esc(p.why)}</p>`:''}${aiSum(p)}<div class="ai-rows">${AI.row?.id===p.id?aiRows(AI.row):`<button class="btn sm" type="button" data-evr="${esc(p.id)}">문제별 답 보기</button>`}</div><button class="btn sm" type="button" data-evc="${esc(p.id)}">결과를 표로 복사</button></details>`).join('')}`;
 return h}
function aiRows(j){const by={};for(const r of j.rows)(by[r.id]=by[r.id]||{q:r.q,kind:r.kind})[r.mode]=r;
 return Object.values(by).map(x=>`<details class="ai-row"><summary>${j.modes.map(m=>x[m]?`<em class="${x[m].ok?'y':'n'}">${m==='kb'?'지식':'모델'} ${x[m].ok?'맞음':'틀림'}</em>`:'').join('')}<span>${esc(x.q)}</span></summary>${j.modes.map(m=>x[m]?`<h5>${m==='kb'?'사내 지식과 함께':'모델만'}</h5><div class="ai-ans">${aiMd(x[m].ans)}</div>`:'').join('')}</details>`).join('')}
function aiPoll(){clearTimeout(AI.poll);AI.poll=setTimeout(async()=>{if(AG.tab!=='asst'||location.hash!=='#agent'||!$('#aiEv'))return;try{AI.ev=await api('assist/eval');$('#aiEv').innerHTML=aiEval()}catch(e){}if(AI.ev.job)aiPoll()},3000)}
async function aiUp(inp){let ok=0;for(const f of [...inp.files]){try{if(f.size>2.5e6)throw new Error('파일이 너무 큽니다');const buf=await f.arrayBuffer();let tx;try{tx=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch(e){tx=new TextDecoder('euc-kr').decode(buf)}
   await api('assist/docs',{method:'POST',body:JSON.stringify({name:f.name,text:tx.replace(/^\uFEFF/,'')})});ok++}catch(e){toast('crit',`${f.name} 올리기 실패`,e.message)}}
 if(ok)toast('ok','문서 추가',`${ok}개를 바로 찾을 수 있습니다`);agAsst()}
async function aiExport(){const o={app:'fabricops-ai',version:1,t:new Date().toISOString(),glossary:AI.gl.text,docs:[]};for(const d of AI.docs){const x=await api('assist/docs/'+encodeURIComponent(d.id));o.docs.push({name:x.name,text:x.text})}
 downloadText(`fabricops-ai-${o.t.slice(0,10)}.json`,JSON.stringify(o,null,1),'application/json');toast('ok','지식 내보내기',`문서 ${o.docs.length}개와 회사 용어를 저장했습니다`)}
async function aiImport(inp){const f=inp.files[0];if(!f)return;let ok=0,skip=0;try{const o=JSON.parse((await f.text()).replace(/^\uFEFF/,''));if(o.app!=='fabricops-ai'||!Array.isArray(o.docs))throw new Error('FabricOps 에서 내보낸 지식 파일이 아닙니다');
  for(const d of o.docs){const name=String(d.name||''),text=String(d.text||'');if(AI.docs.some(x=>x.name===name&&x.chars===text.length)){skip++;continue}await api('assist/docs',{method:'POST',body:JSON.stringify({name,text})});ok++}
  const have=new Set(AI.gl.text.split('\n').map(l=>l.split('=')[0].trim())),add=String(o.glossary||'').split('\n').filter(l=>l.includes('=')&&!l.trim().startsWith('#')&&!have.has(l.split('=')[0].trim()));
  if(add.length)await api('assist/glossary',{method:'PUT',body:JSON.stringify({text:(AI.gl.text.trimEnd()+'\n'+add.join('\n')).trim()+'\n'})});
  toast('ok','지식 가져오기',`문서 ${ok}개, 용어 ${add.length}개 추가${skip?` · 이미 있는 문서 ${skip}개는 건너뜀`:''}`)}catch(e){toast('crit','가져오기 실패',(ok?`문서 ${ok}개까지 넣고 멈춤. `:'')+e.message)}agAsst()}
async function aiMClick(e){const cp=e.target.closest('[data-copy]');if(cp)return aiCopy(cp.textContent);const t=e.target.closest('button');if(!t)return;const E2=e2=>toast('crit','실패',e2.message);
 if(t.dataset.mdl){$('#aiMd').value=t.dataset.mdl;return}
 if(t.id==='aiTe'){t.disabled=true;try{AI.test=await api('assist/test',{method:'POST',body:JSON.stringify({url:$('#aiU').value.trim()})})}catch(err){AI.test={ok:false,why:err.message,models:[]}}t.disabled=false;$('#aiT').innerHTML=aiTest();$('#aiMl').innerHTML=(AI.test.models||[]).filter(m=>!m.blocked).map(m=>`<option value="${esc(m.name)}">`).join('');const ms=(AI.test.models||[]).filter(m=>!m.blocked);if(!$('#aiMd').value&&ms.length===1)$('#aiMd').value=ms[0].name;return}
 if(t.id==='aiSv'){t.disabled=true;try{await api('assist/config',{method:'PUT',body:JSON.stringify({url:$('#aiU').value.trim(),model:$('#aiMd').value.trim(),embed:$('#aiEm').value.trim(),name:$('#aiNm').value,enabled:$('#aiOn').checked,evidence:+$('#aiE').value,answer:+$('#aiA').value,ctx:+$('#aiC').value,parallel:+$('#aiPa').value})});toast('ok','사내 AI','저장했습니다');await aiStatus();if(AI.open)aiDraw();return agAsst()}catch(err){E2(err)}t.disabled=false;return}
 if(t.id==='aiLs'){t.disabled=true;try{const r=await api('assist/lib/scan',{method:'POST',body:'{}'});toast('ok','공식 문서',r.new?`새 문서 ${r.new}개를 읽기 시작합니다`:'새로 넣은 문서가 없습니다');AI.lv=$('#aiLv')?.value;AI.lpr=$('#aiLpr')?.value;await aiWait(400);AI.lib=await api('assist/lib');$('#aiLb').innerHTML=aiLibH();aiLibPoll()}catch(err){E2(err);t.disabled=false}return}
 if(t.dataset.ldel){const d=AI.lib.files.find(x=>x.id===+t.dataset.ldel);return confirmDlg('공식 문서 삭제',`'${d?.name}' 파일을 서버에서 지웁니다.`,'삭제',async()=>{try{await api('assist/lib/'+t.dataset.ldel,{method:'DELETE'});AI.lib=await api('assist/lib');$('#aiLb').innerHTML=aiLibH()}catch(err){E2(err)}})}
 if(t.id==='aiEx'){t.disabled=true;try{await aiExport()}catch(err){E2(err)}t.disabled=false;return}
 if(t.id==='aiSp')return aiSpeed();
 if(t.dataset.spu){try{await api('assist/config',{method:'PUT',body:JSON.stringify({model:t.dataset.spu})});toast('ok','사내 AI',`이제 ${t.dataset.spu} 로 답합니다`);await agAsst();aiStatus().then(()=>AI.open&&aiDraw())}catch(err){E2(err)}return}
 if(t.id==='aiGs'){try{const r=await api('assist/glossary',{method:'PUT',body:JSON.stringify({text:$('#aiGl').value})});toast('ok','용어 저장',`회사 용어 ${r.n}개`)}catch(err){E2(err)}return}
 if(t.dataset.ddel){const d=AI.docs.find(x=>x.id===t.dataset.ddel);return confirmDlg('문서 삭제',`'${d?.name}' 을(를) AI 자료에서 지웁니다.`,'삭제',async()=>{try{await api('assist/docs/'+encodeURIComponent(t.dataset.ddel),{method:'DELETE'});agAsst()}catch(err){E2(err)}})}
 if(t.id==='aiEg'){t.disabled=true;try{await api('assist/eval',{method:'POST',body:JSON.stringify({n:+$('#aiEn').value,compare:true})});AI.ev=await api('assist/eval');$('#aiEv').innerHTML=aiEval();aiPoll()}catch(err){t.disabled=false;E2(err)}return}
 if(t.id==='aiEs'){t.disabled=true;try{await api('assist/eval/stop',{method:'POST',body:'{}'})}catch(err){E2(err)}return}
 if(t.dataset.evr||t.dataset.evc){const id=t.dataset.evr||t.dataset.evc;try{if(AI.row?.id!==id)AI.row=(await api('assist/eval?id='+encodeURIComponent(id))).job}catch(err){return E2(err)}
  if(t.dataset.evr){t.parentNode.innerHTML=aiRows(AI.row);return}
  const j=AI.row,s=j.sum,M={base:'모델만',kb:'사내 지식 포함'},ks=[...new Set(j.rows.map(r=>r.kind))];return aiCopy(`모델 ${j.model} · ${j.t.slice(0,10)}\n\n| 구분 | ${j.modes.map(m=>M[m]).join(' | ')} |\n|---|${j.modes.map(()=>'---').join('|')}|\n| 전체 | ${j.modes.map(m=>`${s[m].ok}/${s[m].n} (${aiPc(s[m])}%)`).join(' | ')} |\n${ks.map(k=>`| ${k} | ${j.modes.map(m=>{const x=s[m].kinds[k]||[0,0];return`${x[0]}/${x[1]}`}).join(' | ')} |`).join('\n')}\n| 평균 시간 | ${j.modes.map(m=>s[m].sec+'초').join(' | ')} |`)}}

/* ---------- 등록 ---------- */
addEventListener('keydown',e=>{if(e.altKey&&!e.ctrlKey&&!e.metaKey&&e.code==='KeyA'&&$('#ov').hidden){e.preventDefault();aiToggle()}});
$('#asstB').onclick=()=>aiToggle();
document.addEventListener('click',e=>{const t=e.target.closest('[data-aiq]');if(t)aiOpenAsk(t.dataset.aiq)});
try{Object.assign(EN,{'공식 페이지':'Official page','제목으로 찾기':'Search by title','사내 AI':'In-house AI','보내기':'Send','멈추기':'Stop','새 대화':'New chat','지난 대화':'Chat history','더 자세히':'More detail','속도 재기':'Measure speed','이 모델 쓰기':'Use this model','대화 삭제':'Delete chat','도움됨':'Helpful','틀림':'Wrong','찾은 자료':'Sources found','답에 쓴 자료':'Sources used','모델 서버 연결':'Model server','연결 확인':'Test connection','문서 올리기':'Upload documents','찾아보기':'Search','용어 저장':'Save terms','지식 내보내기':'Export knowledge','지식 가져오기':'Import knowledge','시험 시작':'Start test','그만하기':'Stop test','문제별 답 보기':'Show answers','결과를 표로 복사':'Copy as table','모델만':'Model only','사내 지식과 함께':'With in-house knowledge','화면 열기':'Open','장비 열기':'Open device','원문 열기':'Open source','공식 문서':'Vendor documents','PDF 넣기':'Add PDF','폴더에서 찾기':'Scan folder','버튼 위치 보여 주기':'Show me the button','여기를 누르세요':'Click here','AI 요약':'AI summary','AI 에게 묻기':'Ask AI'})}catch(e){}
