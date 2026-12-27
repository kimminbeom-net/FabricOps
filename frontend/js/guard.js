/* FabricOps · 보안 점검 · 전체 백업과 복원 · 관제 멈춤 감시 · 사용 방식 */
'use strict';
const GD={chk:null,hb:null,v:null,info:null};
async function renderGuard(){const el=$('#v-guard');
 if(S.mode!=='live'||!can('settings')){el.innerHTML=`<div class="vh"><h2>보안 · 백업</h2></div>`+(S.mode!=='live'?liveOnly('보안 점검 · 전체 백업'):'<div class="card"><p class="mute" style="margin:0">관리자만 볼 수 있습니다.</p></div>');return}
 el.innerHTML=`<div class="vh"><h2>보안 · 백업<small>이 프로그램과 저장한 자료를 지키는 설정</small></h2></div>
 <div class="ggrid"><div class="card" id="gdC"><h2>보안 점검<small><button class="lnk" type="button" data-g="chk">다시 점검</button></small></h2><div><p class="mute" style="margin:0">점검 중…</p></div></div>
 <div class="gcol"><div class="card" id="gdM"></div><div class="card" id="gdV"></div><div class="card" id="gdH"></div></div></div>`;
 gdMode();gdVault();gdHb();gdChk()}
const GS={bad:['bad','고쳐야 함'],warn:['warn','확인'],ok:['ok','양호']};
const GO={site:'#gdM',creds:'creds',files:'files',settings:'settings'};
async function gdChk(){const box=()=>$('#gdC > div');try{GD.chk=await api('guard/check')}catch(e){if(box())box().innerHTML=`<p class="err">${esc(e.message)}</p>`;return}if(!box())return;
 box().innerHTML=`<div class="slist">${GD.chk.items.map(i=>`<div class="srw top"><span class="chip ${GS[i.sev][0]}" style="min-width:66px;justify-content:center">${GS[i.sev][1]}</span><span class="grow"><b>${esc(i.name)}</b><small class="mute">${esc(i.detail)}</small>${i.fix?`<small>${esc(i.fix)}</small>`:''}</span>${i.go&&i.sev!=='ok'?`<button class="btn sm" type="button" data-ggo="${esc(i.go)}">열기</button>`:''}</div>`).join('')}</div>`}
function gdMode(){$('#gdM').innerHTML=`<h2>사용 방식</h2>
 <div class="opt"><div><b>관제 범위</b><span>${SITE.mode==='laptop'?'지금 가 있는 현장 하나만 점검합니다. 망이 바뀌면 멈춥니다':'등록한 모든 토폴로지를 계속 점검합니다'}</span></div><span class="seg">${[['laptop','노트북'],['server','서버']].map(([k,l])=>`<button type="button" data-gm="${k}" class="${SITE.mode===k?'on':''}">${l}</button>`).join('')}</span></div>
 <div class="opt"><div><b>처음 보는 장비는 물어보기</b><span>지문을 확인하기 전에는 비밀번호를 보내지 않습니다. 끄면 처음 본 지문을 자동으로 저장합니다</span></div>${swh('gdA',SITE.ssh_first==='ask')}</div>
 <div class="opt"><div><b>모든 토폴로지가 같은 계정 쓰기</b><span>예전 방식입니다. 고객사가 여럿이면 끄고 [현장 도구 → 접속 계정]에서 따로 등록하세요</span></div>${swh('gdG',SITE.cred_global)}</div>`}
async function gdVault(){try{GD.v=await api('vault')}catch(e){return}const v=GD.v;if(!$('#gdV'))return;
 $('#gdV').innerHTML=`<h2>전체 백업</h2>${v.pending?`<p class="warnl">복원 준비가 끝났습니다. 프로그램을 껐다 켜면 적용됩니다. <button class="btn sm" type="button" data-g="vc">복원 취소</button></p>`:''}
 <p class="mute" style="margin:0 0 12px;font-size:13.5px">토폴로지 · 장비 계정 · 설정 백업 · 기록을 암호를 건 파일 하나로 내려받습니다. 노트북을 바꾸거나 고장 났을 때 다른 PC 에서 되살릴 수 있습니다. data 폴더만 복사하면 비밀번호는 풀리지 않습니다.</p>
 <div class="acts" style="justify-content:flex-start;margin:0"><button class="btn pri" type="button" data-g="vx">백업 내려받기</button><button class="btn" type="button" data-g="vr">백업에서 복원</button></div>
 ${v.olds.length?`<p class="mute fh">복원하기 전 자료를 data 폴더에 남겨 두었습니다: <span class="mono">${esc(v.olds[0])}</span></p>`:''}`}
async function gdHb(){try{GD.hb=await api('guard/heartbeat')}catch(e){return}const h=GD.hb;if(!$('#gdH'))return;
 $('#gdH').innerHTML=`<h2>관제 멈춤 감시<small>${h.on?`<span class="chip ${h.ok===false?'bad':'ok'}">${h.ok===false?'신호 실패':'켜짐'}</span>`:'<span class="chip">꺼짐</span>'}</small></h2>
 <p class="mute" style="margin:0 0 10px;font-size:13.5px">이 프로그램이나 PC 가 통째로 꺼지면 스스로 알릴 수 없습니다. 바깥 감시 서비스(예: Healthchecks, Uptime Kuma 의 Push 주소)에 ${h.min}분마다 신호를 보내고, 신호가 끊기면 그쪽에서 알려 줍니다.</p>
 ${h.on?`<dl class="kv"><dt>주소</dt><dd class="mono brk">${esc(h.url)}</dd><dt>마지막 신호</dt><dd>${h.last?mdhm(h.last):'-'}${h.err?` <span class="tbad">${esc(h.err)}</span>`:''}</dd></dl>`:''}
 <div class="acts" style="justify-content:flex-start"><button class="btn sm ${h.on?'':'pri'}" type="button" data-g="hb">${h.on?'주소 바꾸기':'신호 주소 넣기'}</button>${h.on?'<button class="btn sm" type="button" data-g="hx">끄기</button>':''}</div>`}
const vPw=(t)=>`<label>지금 로그인한 비밀번호<input class="f" name="pw" type="password" required autocomplete="current-password"></label><label>${t}<input class="f" name="ph" type="password" minlength="12" required autocomplete="new-password"></label>`;
function vaultX(){dialog(`<h3>전체 백업 내려받기</h3><div class="form">${vPw('백업 암호 (12자 이상)')}<label>백업 암호 한 번 더<input class="f" name="ph2" type="password" required autocomplete="new-password"></label><label class="ck"><input type="checkbox" name="lib"> 올려 둔 문서도 넣기 (파일이 커집니다)</label></div>
 <p class="warnl">이 암호를 잊으면 백업을 풀 방법이 없습니다. 파일에는 모든 장비 비밀번호가 들어 있으니 암호와 파일을 따로 보관하세요.</p><p class="err" id="vE"></p><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">내려받기</button></div>`,async f=>{
 if(f.ph.value!==f.ph2.value){$('#vE').textContent='백업 암호 두 개가 다릅니다';return false}const b=f.querySelector('.btn.pri');b.textContent='만드는 중…';
 try{const r=await fetch('api/vault/export',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:f.pw.value,passphrase:f.ph.value,library:f.lib.checked})});
  if(!r.ok){let m='만들지 못했습니다';try{m=(await r.json()).detail||m}catch(e){}throw new Error(m)}
  const n=/filename="?([^";]+)/.exec(r.headers.get('content-disposition')||'')?.[1]||'FabricOps.fobak',a=document.createElement('a');a.href=URL.createObjectURL(await r.blob());a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);toast('ok','전체 백업',`${n} · 파일 ${r.headers.get('x-files')||''}개`);return true}
 catch(e){$('#vE').textContent=e.message;b.textContent='내려받기';return false}})}
function vaultR(){dialog(`<h3>백업에서 복원</h3><div class="form"><label>백업 파일 (.fobak)<input class="f" name="file" type="file" accept=".fobak" required></label>${vPw('백업 암호')}</div><div id="vP" hidden style="margin-top:10px"><div class="bar"><i style="width:0"></i></div><p class="mute fh"></p></div>
 <p class="warnl">지금 있는 자료를 백업의 자료로 바꿉니다. 지금 자료는 data 폴더 안에 따로 남겨 둡니다. 사용자와 비밀번호도 백업할 때의 것으로 돌아갑니다.</p><p class="err" id="vE"></p><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn danger">복원 준비</button></div>`,f=>new Promise(res=>{
 const no=m=>{$('#vE').textContent=m;res(false)};const x=new XMLHttpRequest(),box=$('#vP');box.hidden=false;x.open('PUT','api/vault/upload');x.setRequestHeader('Content-Type','application/octet-stream');x.setRequestHeader('X-FabricOps','1');
 x.upload.onprogress=e=>{box.querySelector('i').style.width=(e.total?e.loaded/e.total*100:0)+'%';box.querySelector('p').textContent=e.loaded===e.total?'확인하는 중…':`${kb(e.loaded)} / ${kb(e.total)}`};x.onerror=()=>no('연결이 끊겼습니다');
 x.onload=async()=>{if(x.status>=300){let m=x.status;try{m=JSON.parse(x.responseText).detail}catch(e){}return no(m)}
  try{const r=await post('vault/restore',{password:f.pw.value,passphrase:f.ph.value});toast('ok','복원 준비 끝',`파일 ${r.files}개. 프로그램을 껐다 켜면 적용됩니다`,[],0);gdVault();res(true)}catch(e){no(e.message)}};x.send(f.file.files[0])}))}
function hbDlg(){dialog(`<h3>관제 멈춤 감시</h3><div class="form"><label>신호를 보낼 주소<input class="f mono" name="u" type="url" required placeholder="https://hc-ping.com/…" spellcheck="false"></label><label>간격<select class="f" name="m">${o2({1:'1분',5:'5분',10:'10분',30:'30분'},GD.hb?.min||5)}</select></label></div><p class="mute" style="font-size:13px;margin:10px 0 0">저장할 때 한 번 보내 봅니다. 보내는 내용은 없고, 주소를 여는 것만으로 신호가 됩니다.</p><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">저장</button></div>`,
 async f=>{try{await put('guard/heartbeat',{url:f.u.value.trim(),min:+f.m.value});gdHb();return true}catch(e){toast('crit','저장 실패',e.message);return false}})}
$('#v-guard').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.ggo){const g=GO[d.ggo];if(g==='creds'||g==='files')fieldTab(g);else if(g==='settings')go('settings');else $(g)?.scrollIntoView({behavior:'smooth',block:'center'});return}
 if(d.gm&&d.gm!==SITE.mode){try{siteSet(await put('site',{mode:d.gm}));gdMode();gdChk();if(d.gm==='laptop')siteDlg()}catch(x){toast('crit','저장 실패',x.message)}return}
 ({chk:gdChk,vx:vaultX,vr:vaultR,hb:hbDlg,hx:async()=>{await put('guard/heartbeat',{url:''}).catch(()=>{});gdHb()},vc:async()=>{await post('vault/cancel').catch(()=>{});gdVault()}})[d.g]?.()});
$('#v-guard').addEventListener('change',async e=>{const t=e.target,b=t.id==='gdA'?{ssh_first:t.checked?'ask':'auto'}:t.id==='gdG'?{cred_global:t.checked}:null;if(!b)return;try{siteSet(await put('site',b))}catch(x){toast('crit','저장 실패',x.message)}gdMode();gdChk()});
Object.assign(VIEWS,{guard:'보안 · 백업'});window.EXTV.guard=()=>renderGuard();
