/* FabricOps · 현장: 지금 붙어 있는 현장(관제 대상) · 연결 진단 · 포트 찾기 · 작업 전후 비교 · 콘솔 케이블 · 파일 서버 · 접속 계정 */
'use strict';
const post=(p,b)=>api(p,{method:'POST',body:JSON.stringify(b||{})});
const put=(p,b)=>api(p,{method:'PUT',body:JSON.stringify(b||{})});
const eT=()=>encodeURIComponent(S.cur);
const kb=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB';
const cpB=(txt,l='복사')=>`<button class="btn sm" type="button" data-cp="${esc(txt)}">${l}</button>`;

/* ================= 지금 현장 ================= */
const SITE={mode:'server',active:'',changed:false,offline:false,net:{},welcomed:true,loaded:false};
const topoName=id=>S.topos.find(t=>t.id===id)?.name||'';
const laptop=()=>S.mode==='live'&&SITE.loaded&&SITE.mode==='laptop';
const watching=tid=>!laptop()||(SITE.active===tid&&!SITE.changed);
function siteSet(s){const was=SITE.changed;Object.assign(SITE,s,{loaded:true});delete SITE.type;renderSite();
 if(SITE.changed&&!was&&laptop())toast('warn','연결된 망이 바뀌었습니다','다른 고객사 망에 비밀번호가 나가지 않게 점검을 멈췄습니다.',[['현장 확인',siteDlg]],0);
 refreshAlarmUI();if(curView()==='map'&&!S.edit)render()}
function renderSite(){let b=$('#siteB');if(!b){b=document.createElement('button');b.type='button';b.id='siteB';b.className='pill';$('#topoSel').after(b);b.onclick=siteDlg}
 b.hidden=!laptop();if(b.hidden)return;
 const [c,l]=SITE.changed?['warn','망이 바뀜 · 점검 멈춤']:!SITE.active?['off','점검 안 함']:SITE.offline?['warn','내 연결 끊김']:['',(topoName(SITE.active)||'다른 현장')+' 점검 중'];
 b.innerHTML=`<span class="dot ${c}"></span><span class="sn">${esc(l)}</span>`;b.title='지금 점검하는 현장 (눌러서 바꾸기)';b.classList.toggle('hot',c==='warn')}
/* 장애 띠가 없을 때, 보고 있는 토폴로지를 점검하지 않는 이유를 알려 줌 */
function siteBanner(){const bn=$('#banner');if(!bn.hidden&&!bn.classList.contains('info'))return;
 let m='',a='';
 if(laptop()&&MT()){if(SITE.changed&&SITE.active===S.cur){m='연결된 망이 바뀌어 점검을 멈췄습니다. 이 고객사 망에 다시 붙었다면 계속할 수 있습니다.';a='현장 확인'}
  else if(SITE.active!==S.cur){m='이 토폴로지는 지금 점검하지 않습니다.';a='이 현장 점검 시작'}
  else if(SITE.offline){m='이 PC 의 네트워크 연결이 끊겼습니다. 장비 장애로 세지 않고, 연결되면 다시 점검합니다.'}}
 bn.classList.toggle('info',!!m);bn.classList.remove('blink');bn.hidden=!m;if(m)bn.innerHTML=`<span>${esc(m)}</span><span class="sp"></span>${a&&can('ping')?`<button type="button" data-site>${esc(a)}</button>`:''}`}
{const _r=refreshAlarmUI;refreshAlarmUI=function(){$('#banner').classList.remove('info');_r();siteBanner()}}
const netTxt=n=>n?.gw?`게이트웨이 ${n.gw}${n.mac?' · '+n.mac:''}`:'게이트웨이 없음';
async function siteDlg(){if(S.mode!=='live')return;
 if(!S.topos.length){dialog(`<h3>먼저 고객사 토폴로지를 만드세요</h3><p class="mute" style="margin:0">직접 그리거나, 장비 목록을 CSV 로 넣거나, 장비에 접속해 자동으로 찾을 수 있습니다.</p><div class="acts"><button class="btn" type="button" data-cancel>나중에</button><button class="btn pri">토폴로지 화면 열기</button></div>`,()=>{go('topologies');return true});return}
try{Object.assign(SITE,await api('site'))}catch(e){toast('warn','현장',e.message);return}
 const cur=SITE.changed||SITE.active!==S.cur?S.cur:SITE.active;
 dialog(`<h3>지금 어느 현장인가요?</h3><p class="mute" style="margin:0;font-size:13.5px">고른 현장의 장비만 점검하고 접속합니다. 다른 망에 붙으면 스스로 멈춥니다.</p>
 <dl class="kv" style="margin:12px 0"><dt>지금 붙은 망</dt><dd class="mono">${esc(netTxt(SITE.net))}</dd>${SITE.base?.gw&&SITE.changed?`<dt>점검하던 망</dt><dd class="mono">${esc(netTxt(SITE.base))}</dd>`:''}</dl>
 <div class="radio">${S.topos.map(t=>`<label><input type="radio" name="s" value="${esc(t.id)}" ${t.id===cur?'checked':''}><span><b>${esc(t.name)}</b><small>${esc(t.customer||'')} ${t.nodes.filter(isM).length}대${SITE.active===t.id&&!SITE.changed?' · 점검 중':''}</small></span></label>`).join('')}
 <label><input type="radio" name="s" value=""><span><b>점검하지 않기</b><small>사무실이나 이동 중일 때</small></span></label></div>
 <div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">확인</button></div>`,async f=>{try{const id=f.s.value;siteSet(await put('site',{active:id}));if(id&&id!==S.cur)switchTopo(id);else loadLive();toast('ok','현장',id?`${topoName(id)} 점검을 시작합니다`:'점검을 멈췄습니다')}catch(e){toast('crit','현장 바꾸기 실패',e.message);return false}})}
$('#banner').addEventListener('click',e=>{if(e.target.closest('[data-site]')){e.stopImmediatePropagation();siteDlg()}else if($('#banner').classList.contains('info'))e.stopImmediatePropagation()},true);
async function siteInit(){visitOpen();if(S.mode!=='live'){renderSite();return}try{siteSet(await api('site'))}catch(e){return}
 if(can('settings')&&SITE.welcomed===false)welcome()}
function welcome(){
 dialog(`<h3>FabricOps 를 어떻게 쓰시나요?</h3><p class="mute" style="margin:0;font-size:13.5px">나중에 [보안 · 백업]에서 바꿀 수 있습니다.</p>
 <div class="radio big"><label><input type="radio" name="m" value="laptop" checked><span><b>노트북에 넣고 여러 고객사를 다닙니다</b><small>지금 가 있는 현장 하나만 점검합니다. 다른 망에 붙으면 자동으로 멈춰, 엉뚱한 장비에 접속하거나 장애 알람이 쏟아지지 않습니다.</small></span></label>
 <label><input type="radio" name="m" value="server"><span><b>한 곳에 두고 계속 관제합니다</b><small>등록한 모든 토폴로지를 하루 종일 점검합니다. 관제 서버나 관제용 PC 에 알맞습니다.</small></span></label></div>
 <label class="ck" style="margin-top:12px"><input type="checkbox" name="ask" checked> 처음 접속하는 장비는 지문(SSH 호스트 키)을 보여 주고 확인받기</label>
 <div class="acts"><button class="btn pri">시작하기</button></div>`,async f=>{try{const m=f.m.value;siteSet(await put('site',{mode:m,ssh_first:f.ask.checked?'ask':'auto',welcomed:true}));if(m==='laptop')setTimeout(siteDlg,50);return m!=='laptop'}catch(e){toast('crit','저장 실패',e.message);return false}},{lock:true})}

/* ================= 현장 도구 화면 ================= */
const FT={tab:lsGet('fabricops.ftab','diag'),me:null,kind:'ping',res:[],find:null,snaps:null,pick:[],diff:null,ports:null,ser:lsGet('fabricops.serial',{baud:'auto',bits:8,parity:'N',stop:1,flow:'none',gap:100}),files:null,hash:{},creds:null,test:{},busy:''};
const FTABS=[['diag','연결 진단'],['find','포트 찾기'],['snap','작업 전후 비교'],['serial','콘솔 케이블'],['prov','초기 설정'],['files','파일 서버'],['creds','접속 계정']];
const fdB=()=>$('#fdBody');
function fieldTab(k){FT.tab=k;lsSet('fabricops.ftab',k);go('field')}
async function renderField(){const el=$('#v-field'),live=S.mode==='live',op=can('ping');
 const tabs=FTABS.filter(([k])=>k!=='creds'||can('settings'));if(!tabs.some(([k])=>k===FT.tab)||!live||!op)FT.tab='diag';
 el.innerHTML=`<div class="vh"><h2>현장 도구<small>노트북을 들고 가서 바로 쓰는 기능 모음</small></h2>${live&&['find','snap','prov','creds'].includes(FT.tab)?topoBar('fd'):''}</div>
 ${live&&op?`<div class="ftabs" role="tablist">${tabs.map(([k,l])=>`<button type="button" role="tab" data-ft="${k}" aria-selected="${FT.tab===k}" class="${FT.tab===k?'on':''}">${l}</button>`).join('')}</div>`:''}<div id="fdBody" role="tabpanel"></div>`;
 wireTopo(el,()=>{FT.find=FT.snaps=FT.diff=FT.creds=null;FT.pick=[];FT.test={};renderField()});
 el.querySelector('.ftabs .on')?.scrollIntoView({block:'nearest',inline:'center'});
 if(!live||!op){fdB().innerHTML=(live?'<div class="card"><p class="mute" style="margin:0">운영자 이상이 쓸 수 있는 화면입니다. 서브넷 계산만 열어 둡니다.</p></div>':liveOnly('연결 진단 · 포트 찾기 · 콘솔 케이블'))+`<div style="margin-top:14px">${subHTML()}</div>`;subRun();return}
 await({diag:fdDiag,find:fdFind,snap:fdSnap,serial:fdSerial,prov:fdProv,files:fdFiles,creds:fdCreds})[FT.tab]()}

/* ---------- 연결 진단 ---------- */
const DKIND={ping:'핑',tcp:'포트 열림',dns:'이름 풀이 (DNS)',trace:'경로 추적',mtu:'MTU 재기',cert:'인증서'};
const DHINT={ping:'응답이 오는지 5번 확인',tcp:'방화벽이 막는지(응답 없음) 서비스가 꺼졌는지(거부) 구분',dns:'이름을 IP 로, IP 를 이름으로',trace:'어느 구간에서 끊기는지. 최대 50초',mtu:'쪼개지지 않고 지나가는 가장 큰 크기. VPN 구간 문제를 볼 때',cert:'웹 관리 화면 인증서의 만료일'};
function fdDiag(){fdB().innerHTML=`<div class="fgrid"><div class="card"><h2>이 PC 의 연결<small><button class="lnk" type="button" data-f="me">다시 확인</button></small></h2><div id="fdMe"><p class="mute" style="margin:0">확인 중…</p></div></div>
 <div class="card"><h2>진단</h2><div class="ftabs sub">${Object.entries(DKIND).map(([k,l])=>`<button type="button" data-dk="${k}" class="${FT.kind===k?'on':''}">${l}</button>`).join('')}</div>
 <p class="mute fh" id="dgH">${DHINT[FT.kind]}</p>
 <form class="frow" id="dgF"><input class="f mono" id="dgT" placeholder="IP 또는 이름" value="${esc(FT.host||'')}" aria-label="진단할 주소" autocomplete="off" spellcheck="false"><input class="f mono" id="dgP" style="max-width:190px" value="${esc(FT.kind==='cert'?'443':FT.dports||'22, 23, 80, 443')}" aria-label="포트" ${['tcp','cert'].includes(FT.kind)?'':'hidden'}><button class="btn pri" id="dgB">실행</button></form>
 <div id="dgR">${FT.res.map(dgOut).join('')}</div></div>
 ${subHTML()}</div>`;subRun();meLoad()}
async function meLoad(force){if(!FT.me||force){try{FT.me=await api('field/me')}catch(e){if($('#fdMe'))$('#fdMe').innerHTML=`<p class="err">${esc(e.message)}</p>`;return}}
 const m=FT.me,el=$('#fdMe');if(!el)return;
 el.innerHTML=`${m.hint.map(h=>`<p class="warnl">${esc(h)}</p>`).join('')}${m.adapters.map(a=>`<div class="adp"><div class="adh"><b>${esc(a.name)}</b><span class="mute">${esc([a.speed,a.dhcp].filter(Boolean).join(' · '))}</span></div>
 <dl class="kv"><dt>IP</dt><dd class="mono">${a.ip.map(esc).join('<br>')||'없음'}</dd>${a.gw.length?`<dt>게이트웨이</dt><dd class="mono">${a.gw.map(esc).join(', ')}${a.gw.includes(m.gw.gw)?` <span class="chip ${m.gw_ms!=null?'ok':'warn'}">${m.gw_ms!=null?'응답 '+m.gw_ms+' ms':'핑 응답 없음'}</span>${m.gw.mac?`<br><span class="mute">${esc(m.gw.mac)}</span>`:''}`:''}</dd>`:''}${a.dns.length?`<dt>DNS</dt><dd class="mono">${a.dns.map(esc).join(', ')}</dd>`:''}<dt>MAC</dt><dd class="mono">${esc(a.mac)}</dd></dl></div>`).join('')}${m.gw.gw?`<div class="acts" style="justify-content:flex-start"><button class="btn sm" type="button" data-dgo="${esc(m.gw.gw)}">게이트웨이 핑</button></div>`:''}`}
const PST={open:['ok','열림'],closed:['warn','거부 (서비스 꺼짐)'],filtered:['bad','응답 없음 (막힘)'],error:['bad','오류']};
function dgOut(r){let b='';
 if(r.ports)b=`<div class="plist">${r.ports.map(p=>`<span><b class="mono">${p.port}</b> <span class="chip ${PST[p.state][0]}">${PST[p.state][1]}</span>${p.ms?` <small class="mute">${p.ms} ms</small>`:''}</span>`).join('')}</div>`;
 else if(r.kind==='dns')b=r.err?`<p class="err">${esc(r.err)}</p>`:`<p class="mono" style="margin:0">${esc((r.addrs||r.names||[]).join(', '))} <small class="mute">${r.ms} ms</small></p>`;
 else if(r.kind==='mtu')b=r.err?`<p class="err">${esc(r.err)}</p>`:`<p style="margin:0"><b class="mono">${r.mtu}</b> · ${esc(r.note)}</p>`;
 else if(r.kind==='cert')b=r.err?`<p class="err">${esc(r.err)}</p>`:`<dl class="kv"><dt>만료</dt><dd>${esc(r.end.slice(0,10))} <span class="chip ${r.days<0?'bad':r.days<30?'warn':'ok'}">${r.days<0?'지남':r.days+'일 남음'}</span></dd><dt>이름</dt><dd class="mono">${esc(r.san.join(', ')||r.subject)}</dd><dt>발급</dt><dd class="mono">${esc(r.self?'자체 서명':r.issuer)}</dd><dt>버전</dt><dd class="mono">${esc(r.tls)}</dd></dl>`;
 else b=`<pre class="pre">${esc(r.out)}</pre>`;
 return `<div class="dres"><div class="drh"><span class="dot ${r.ok?'':'bad'}"></span><b>${DKIND[r.kind]}</b> <span class="mono">${esc(r.host)}</span><span class="sp"></span><small class="mute">${esc(r.at)}</small></div>${b}</div>`}
async function dgRun(h){const t=h||$('#dgT').value.trim();if(!t){$('#dgT').focus();return}FT.host=t;if($('#dgT'))$('#dgT').value=t;const k=FT.kind,b=$('#dgB'),p=$('#dgP').value;if(k==='tcp')FT.dports=p;b.disabled=true;b.textContent='확인 중…';
 try{const r=await post('field/diag',{kind:k,host:t,ports:p,port:+p||443});r.at=hhmmss();FT.res.unshift(r);FT.res=FT.res.slice(0,8);if($('#dgR'))$('#dgR').innerHTML=FT.res.map(dgOut).join('')}catch(e){toast('warn','진단',e.message)}
 if($('#dgB')){$('#dgB').disabled=false;$('#dgB').textContent='실행'}}

/* 서브넷 계산 (서버 없이 동작) */
const sbNum=s=>{const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s.trim());if(!m||m.slice(1).some(x=>+x>255))return null;return m.slice(1).reduce((a,x)=>a*256+ +x,0)};
const sbIp=n=>[24,16,8,0].map(b=>Math.floor(n/2**b)%256).join('.');
function subCalc(q){const m=/^\s*(\d+\.\d+\.\d+\.\d+)\s*(?:\/\s*(\d{1,2})|[\s,]+(\d+\.\d+\.\d+\.\d+))?\s*$/.exec(q);if(!m)return null;const ip=sbNum(m[1]);if(ip==null)return null;
 let p=m[2]!=null?+m[2]:24;if(m[3]){let k=sbNum(m[3]);if(k==null)return null;let b=k.toString(2).padStart(32,'0');if(/^0+1+$/.test(b)&&k<2**31)b=[...b].map(c=>c==='1'?'0':'1').join('');if(!/^1*0*$/.test(b))return null;p=b.indexOf('0')<0?32:b.indexOf('0')}
 if(p>32)return null;const size=2**(32-p),net=Math.floor(ip/size)*size,last=net+size-1;
 return{p,ip,net,last,size,mask:sbIp(2**32-size),wild:sbIp(size-1),first:p>=31?net:net+1,end:p>=31?last:last-1,hosts:p>=31?size:size-2}}
const subHTML=()=>`<div class="card"><h2>서브넷 계산</h2><div class="frow"><input class="f mono" id="sbQ" value="${esc(FT.sub||'192.168.10.37/26')}" aria-label="IP 와 마스크" placeholder="10.0.0.1/24 또는 10.0.0.1 255.255.255.0" spellcheck="false"><label class="mute" style="font-size:13px;display:flex;align-items:center;gap:6px;white-space:nowrap">나누기 <select class="f" id="sbS" style="width:auto"></select></label></div><div id="sbR"></div></div>`;
function subRun(){const q=$('#sbQ');if(!q)return;FT.sub=q.value;const r=subCalc(q.value),o=$('#sbR'),s=$('#sbS');if(!r){o.innerHTML='<p class="err">IP/프리픽스 또는 IP 와 마스크를 넣으세요</p>';return}
 const want=+s.value;s.innerHTML='<option value="">안 함</option>'+Array.from({length:Math.min(6,32-r.p)},(_,i)=>r.p+1+i).map(p=>`<option value="${p}" ${p===want?'selected':''}>/${p} (${2**(p-r.p)}개)</option>`).join('');
 const sp=want>r.p&&want<=r.p+6?want:0;
 o.innerHTML=`<dl class="kv" style="margin-top:12px"><dt>네트워크</dt><dd class="mono">${sbIp(r.net)}/${r.p}</dd><dt>쓸 수 있는 IP</dt><dd class="mono">${sbIp(r.first)} – ${sbIp(r.end)} <span class="mute">(${r.hosts.toLocaleString()}개)</span></dd><dt>브로드캐스트</dt><dd class="mono">${r.p>=31?'없음':sbIp(r.last)}</dd><dt>마스크</dt><dd class="mono">${r.mask}</dd><dt>와일드카드</dt><dd class="mono">${r.wild}</dd></dl>
 ${sp?`<table class="stack" style="margin-top:10px"><thead><tr><th>네트워크</th><th>쓸 수 있는 IP</th></tr></thead><tbody>${Array.from({length:2**(sp-r.p)},(_,i)=>{const z=2**(32-sp),a=r.net+i*z;return `<tr><td class="mono">${sbIp(a)}/${sp}</td><td class="mono">${sp>=31?sbIp(a)+' – '+sbIp(a+z-1):sbIp(a+1)+' – '+sbIp(a+z-2)}</td></tr>`}).join('')}</tbody></table>`:''}`}

/* ---------- 포트 찾기 ---------- */
function fdFind(){const r=FT.find;
 fdB().innerHTML=`<div class="card"><h2>이 단말은 어느 스위치 몇 번 포트에 있나요?</h2><form class="frow" id="fnF"><input class="f mono" id="fnQ" placeholder="IP 또는 MAC (예: 10.10.10.21 · 0050.56aa.0021)" value="${esc(FT.q||'')}" aria-label="찾을 IP 또는 MAC" autocomplete="off" spellcheck="false"><button class="btn pri" id="fnB" ${FT.busy==='find'?'disabled':''}>${FT.busy==='find'?'찾는 중…':'찾기'}</button></form>
 <p class="mute fh">L3 장비의 ARP 표에서 MAC 을 알아낸 뒤, 스위치들의 MAC 표와 CDP · LLDP 이웃을 따라가 단말이 직접 붙은 포트를 찾습니다. 조회 명령만 씁니다.</p></div>${r?findOut(r):''}`}
function findOut(r){const e=r.found.filter(x=>x.edge),one=e.length===1?e[0]:null;
 return `<div class="card" style="margin-top:14px">${one?`<div class="fhit"><div><small>스위치</small><b>${esc(one.name)}</b></div><div><small>포트</small><b class="mono">${esc(one.port)}</b></div><div><small>VLAN</small><b class="mono">${esc(one.vlan||'?')}</b></div><div><small>MAC</small><b class="mono">${esc(r.mac)}</b></div></div>
 <div class="acts" style="justify-content:flex-start;margin-top:14px"><button class="btn sm" type="button" data-fmap="${esc(one.id)}">지도에서 보기</button>${can('console')?`<button class="btn sm" type="button" data-fcon="${esc(one.id)}">콘솔 열기</button>`:''}</div>`:`<p class="warnl">${esc(r.msg)}</p>`}
 ${r.steps.length?`<h3 class="h3s">찾아간 순서</h3><ol class="fsteps">${r.steps.map(s=>`<li><b>${esc(s.dev)}</b> ${esc(s.what)}</li>`).join('')}</ol>`:''}
 ${r.detail?`<details><summary>포트 상세 (show interfaces)</summary><pre class="pre">${esc(r.detail)}</pre></details>`:''}
 ${r.errs.length?`<details><summary>조회하지 못한 장비 ${r.errs.length}대</summary>${r.errs.map(x=>`<div class="fh"><b>${esc(x.name)}</b> <span class="mute">${esc(x.err)}</span></div>`).join('')}</details>`:''}</div>`}

/* ---------- 작업 전후 비교 ---------- */
async function fdSnap(){if(!FT.snaps){try{FT.snaps=await api('field/snaps/'+eT())}catch(e){fdB().innerHTML=`<p class="err">${esc(e.message)}</p>`;return}}
 if(FT.tab!=='snap'||!fdB())return;const L=FT.snaps.items;
 fdB().innerHTML=`<div class="card"><h2>저장한 상태<small><button class="btn pri sm" type="button" data-f="snapnew">지금 상태 저장</button></small></h2>
 ${L.length?`<p class="mute fh">두 개를 고르면 비교합니다.</p><div class="slist">${L.map(s=>{const bad=s.nodes.filter(n=>!n.ok).length;return `<div class="srw"><label class="ck"><input type="checkbox" data-sp="${esc(s.id)}" ${FT.pick.includes(s.id)?'checked':''}><span><b>${esc(s.title)}</b><small class="mute">${mdhm(s.t)} · ${esc(s.by)} · ${s.nodes.length}대${bad?` · <span class="tbad">${bad}대 실패</span>`:''}</small></span></label><button class="btn sm" type="button" data-sdel="${esc(s.id)}">삭제</button></div>`}).join('')}</div>`
 :'<p class="mute" style="margin:0">작업 전에 [지금 상태 저장], 작업이 끝난 뒤 한 번 더 저장하고 두 개를 고르세요. 인터페이스 · 이웃 · 라우팅 · STP 등이 어떻게 달라졌는지 보여 줍니다. 변경 관리에서는 [작업 전후 자동 비교]를 켜면 알아서 저장합니다.</p>'}</div><div id="sdO">${FT.diff?diffOut(FT.diff):''}</div>`}
const SEVC=[['','같음'],['info','참고'],['warn','확인'],['bad','문제로 보임']];
function diffOut(d){const same=d.devs.filter(v=>!v.err&&!v.items.some(i=>i.sev));
 return `<div class="card" style="margin-top:14px"><h2>${esc(d.a.title)} → ${esc(d.b.title)}<small>${mdhm(d.a.t)} → ${mdhm(d.b.t)}</small></h2>
 <p style="margin:0 0 10px">${d.tot.bad?`<span class="chip bad">문제로 보임 ${d.tot.bad}</span> `:''}${d.tot.check?`<span class="chip warn">확인 ${d.tot.check}</span> `:''}${d.tot.note?`<span class="chip info">참고 ${d.tot.note}</span> `:''}${!d.tot.bad&&!d.tot.check&&!d.tot.note?'<span class="chip ok">달라진 것이 없습니다</span>':''}</p>
 ${d.devs.filter(v=>!same.includes(v)).map(v=>`<div class="ddev"><b>${esc(v.name)}</b>${v.err?` <span class="tbad">${esc(v.err)}</span>`:''}${v.items.filter(i=>i.sev).map(i=>`<details ${i.sev>1&&i.k!=='cfg'?'open':''}><summary><span class="chip ${SEVC[i.sev][0]}">${SEVC[i.sev][1]}</span> ${esc(i.name)}</summary><pre class="pre dif">${i.k==='cfg'?i.diff.map(l=>l[0]==='@'?dl(' ',l):dl(l[0],l.slice(1))).join(''):i.gone.map(l=>dl('-',l)).join('')+i.chg.map(c=>dl('-',c[0])+dl('+',c[1])).join('')+i.new.map(l=>dl('+',l)).join('')}</pre></details>`).join('')}</div>`).join('')}
 ${same.length?`<p class="mute fh">달라진 것 없음: ${same.map(v=>esc(v.name)).join(', ')}</p>`:''}</div>`}
const dl=(s,l)=>`<span class="${s==='-'?'dm':s==='+'?'dp':'dn'}">${esc(s==='-'?'− ':s==='+'?'+ ':'  ')}${esc(l)}\n</span>`;
async function snapDiff(a,b,tid=S.cur){return api(`field/snaps/${encodeURIComponent(tid)}/diff?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`)}
function snapDlg(){const last=FT.snaps?.items[0];
 dialog(`<h3>지금 상태 저장</h3><div class="form"><label>이름<input class="f" name="title" placeholder="예: 코어 교체 전" maxlength="120" required></label><label>장비</label>${nodePickHTML(S.cur,last?last.nodes.map(n=>n.id):[])}
 <label>저장할 항목</label><div class="ckg">${FT.snaps.keys.map(k=>`<label class="ck"><input type="checkbox" name="k" value="${k.k}" checked> ${esc(k.name)}</label>`).join('')}</div></div>
 <div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">저장</button></div>`,async f=>{const ns=nodePickVal(f);if(!ns.length){toast('warn','상태 저장','장비를 고르세요');return false}
  const b=f.querySelector('.btn.pri');b.textContent=`${ns.length}대에서 읽는 중…`;
  try{const r=await post('field/snaps/'+eT(),{title:f.title.value.trim(),nodes:ns,keys:[...f.querySelectorAll('[name=k]:checked')].map(i=>i.value)});const bad=r.nodes.filter(n=>!n.ok);toast(bad.length?'warn':'ok','상태 저장',bad.length?`${bad.length}대 실패: ${bad[0].name} ${bad[0].err}`:`${r.nodes.length}대를 저장했습니다`);FT.snaps=null;renderField()}catch(e){toast('crit','저장 실패',e.message);b.textContent='저장';return false}},{cls:'wide'});nodePickWire($('#dlg'))}

/* ---------- 콘솔 케이블 ---------- */
async function fdSerial(){try{FT.ports=await api('serial/ports')}catch(e){FT.ports={ok:false,why:e.message,ports:[]}}
 if(FT.tab!=='serial'||!fdB())return;const p=FT.ports,o=FT.ser;
 fdB().innerHTML=`<div class="fgrid"><div class="card"><h2>콘솔 케이블로 접속<small><button class="lnk" type="button" data-f="ports">새로 고침</button></small></h2>
 ${p.ok?p.ports.length?`<div class="slist">${p.ports.map(x=>`<div class="srw"><span class="grow"><b class="mono">${esc(x.port)}</b><small class="mute">${esc(x.desc)}${x.busy?` · ${esc(x.busy)} 님이 쓰는 중`:''}</small></span><button class="btn pri sm" type="button" data-sopen="${esc(x.port)}" ${x.busy?'disabled':''}>열기</button></div>`).join('')}</div>`:'<p class="mute" style="margin:0">꽂혀 있는 USB 콘솔 케이블이 없습니다. 케이블을 꽂고 [새로 고침]을 누르세요. 그래도 없으면 윈도우 장치 관리자에서 드라이버(FTDI · CP210x · PL2303)를 확인하세요.</p>':`<p class="warnl">${esc(p.why)}</p>`}</div>
 <div class="card"><h2>통신 설정</h2><div class="form"><div class="two"><label>속도<select class="f" data-so="baud">${[['auto','자동으로 찾기'],...(p.bauds||[9600,115200,38400,19200,57600]).map(b=>[b,b+' bps'])].map(([k,l])=>`<option value="${k}" ${String(k)===String(o.baud)?'selected':''}>${l}</option>`).join('')}</select></label><label>붙여넣기 줄 간격<select class="f" data-so="gap">${o2({30:'30 ms',100:'100 ms (보통)',250:'250 ms',600:'600 ms (느린 장비)'},String(o.gap))}</select></label></div>
 <details><summary>데이터 비트 · 패리티 · 흐름 제어</summary><div class="two" style="margin-top:8px"><label>데이터 비트<select class="f" data-so="bits">${o2({8:'8',7:'7'},String(o.bits))}</select></label><label>패리티<select class="f" data-so="parity">${o2({N:'없음',E:'짝수',O:'홀수'},o.parity)}</select></label><label>정지 비트<select class="f" data-so="stop">${o2({1:'1',2:'2'},String(o.stop))}</select></label><label>흐름 제어<select class="f" data-so="flow">${o2({none:'없음',xonxoff:'XON/XOFF',rtscts:'RTS/CTS'},o.flow)}</select></label></div></details></div>
 <p class="mute fh">'자동으로 찾기'는 Enter 를 보내 읽을 수 있는 글자가 오는 속도를 고릅니다. 여러 줄을 붙이면 글자가 빠지지 않게 한 줄씩 쉬어 가며 보냅니다.</p></div></div>`}
function openSerial(port){if(!can('console'))return;const o=FT.ser;go('console');newSession({id:'serial-'+port.replace(/\W/g,'_'),name:port,vendor:'',model:'콘솔 케이블',os:'',type:'router',mgmt:{host:port,port:0,proto:'serial'}},{...o},'serial')}
function serialShell(s,o){const{term}=s,base=location.pathname.replace(/[^/]*$/,'');s.serial=true;
 const ws=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}${base}ws/serial`);s.ws=ws;const port=s.node.mgmt.host;
 term.write(`\x1b[90m${port} 를 여는 중...\x1b[0m\r\n`);
 ws.onopen=()=>ws.send(JSON.stringify({port,auto:o.baud==='auto',baud:+o.baud||9600,bits:+o.bits,parity:o.parity,stop:+o.stop,flow:o.flow}));
 ws.onmessage=e=>{if(e.data[0]==='\x00'){const m=JSON.parse(e.data.slice(1));if(m.type==='ready'){s.state='open';s.baud=m.baud;term.write(`\x1b[90m연결됨 (${m.baud} bps). 화면이 비어 있으면 Enter 를 누르세요.\x1b[0m\r\n`);renderTabs();term.focus()}else term.write(`\r\n\x1b[${m.type==='error'?31:90}m${m.message}\x1b[0m\r\n`);return}term.write(e.data);s.rx?.(e.data)};
 ws.onclose=()=>{s.state='closed';renderTabs();term.write('\r\n\x1b[90m[연결 종료]\x1b[0m\r\n')};
 s.brk=()=>{if(ws.readyState===1)ws.send(JSON.stringify({type:'break'}))};
 s.input=d=>{if(ws.readyState!==1)return;const x=d.replace(/\r\n|\n/g,'\r'),i=x.lastIndexOf('\r');
  if(i>0&&x.slice(0,i).includes('\r')){ws.send(JSON.stringify({type:'paste',data:x.slice(0,i).replace(/\r/g,'\n'),gap:+o.gap}));if(i<x.length-1)ws.send(JSON.stringify({type:'data',data:x.slice(i+1)}))}   // 여러 줄: 한 줄씩, 끝나지 않은 마지막 줄은 실행하지 않고 글자만
  else ws.send(JSON.stringify({type:'data',data:x}))};
 term.onData(d=>send(s,d))}

/* ---------- 파일 서버 ---------- */
async function fdFiles(){try{FT.files=await api('files')}catch(e){fdB().innerHTML=`<p class="err">${esc(e.message)}</p>`;return}
 if(FT.tab!=='files'||!fdB())return;const d=FT.files,ip=d.ip||'<이 PC 의 IP>';
 const card=(k,nm,desc)=>{const v=d[k];return `<div class="card"><h2>${nm}<small>${v?`<span class="chip ok">켜짐</span>`:'<span class="chip">꺼짐</span>'}</small></h2>${v?`<dl class="kv"><dt>주소</dt><dd class="mono">${esc(ip)} · ${k==='tftp'?'UDP':'TCP'} ${v.port}</dd>${v.pw?`<dt>계정</dt><dd class="mono">${esc(v.user)} / ${esc(v.pw)} ${cpB(v.pw)}</dd>`:k==='scp'?'<dt>계정</dt><dd class="mute">켠 사람만 볼 수 있습니다</dd>':''}<dt>꺼지는 시각</dt><dd class="mono">${hhmmss(v.until)}</dd><dt>접속 허용</dt><dd class="mono">${v.allow.slice(0,6).map(esc).join(', ')}${v.allow.length>6?` 외 ${v.allow.length-6}곳`:''}</dd><dt>장비에서 받기</dt><dd>${v.write?'허용 (장비 → 이 PC)':'안 함'}${v.denied?` · <span class="tbad">막은 접속 ${v.denied}번</span>`:''}</dd></dl>${d.admin?`<div class="acts"><button class="btn danger" type="button" data-fsoff="${k}">끄기</button></div>`:''}`
  :`<p class="mute" style="margin:0 0 10px;font-size:13.5px">${desc}</p>${d.admin?`<button class="btn pri" type="button" data-fson="${k}">켜기</button>`:'<p class="mute" style="margin:0">관리자가 켤 수 있습니다.</p>'}`}</div>`};
 const cmd=(f)=>[d.tftp&&`copy tftp://${ip}/${f} flash:`,d.scp?.user&&`copy scp://${d.scp.user}@${ip}${d.scp.port===22?'':':'+d.scp.port}/${f} flash:`].filter(Boolean);
 fdB().innerHTML=`<div class="fgrid">${card('scp','SCP 서버','암호화해서 보냅니다. 장비가 SSH 를 지원하면 이쪽을 쓰세요. 켤 때마다 계정을 새로 만듭니다.')}${card('tftp','TFTP 서버','암호도 로그인도 없는 방식입니다. 초기 장비나 ROMMON 처럼 다른 방법이 없을 때만 잠깐 켜세요.')}</div>
 <div class="card" style="margin-top:14px"><h2>파일<small>${d.admin?`<label class="btn pri sm" tabindex="0">파일 올리기<input type="file" id="fsUp" hidden></label>`:''}</small></h2><div id="fsP" hidden><div class="bar"><i style="width:0"></i></div><p class="mute fh"></p></div>
 ${d.files.length?`<div class="slist">${d.files.map(f=>`<div class="srw top"><span class="grow"><b class="mono brk">${esc(f.name)}</b><small class="mute">${kb(f.size)} · ${mdhm(f.t)}</small>${cmd(f.name).map(c=>`<span class="cmdl"><code>${esc(c)}</code>${cpB(c)}</span>`).join('')}${FT.hash[f.name]?`<span class="hsh"><span class="mute">MD5</span> <code>${FT.hash[f.name].md5}</code><br><span class="mute">SHA512</span> <code>${FT.hash[f.name].sha512}</code></span>`:''}</span><button class="btn sm" type="button" data-fshash="${esc(f.name)}">해시 확인</button>${d.admin?`<button class="btn sm" type="button" data-fsdel="${esc(f.name)}">삭제</button>`:''}</div>`).join('')}</div>`:'<p class="mute" style="margin:0">장비에 넣을 OS 이미지나 설정 파일을 올리세요. 올린 뒤 해시를 제조사 홈페이지의 값과 비교하세요.</p>'}</div>
 ${d.log.length?`<details class="card" style="margin-top:14px"><summary>주고받은 기록 ${d.log.length}건</summary>${d.log.map(l=>`<div class="fh mono">${`${mdhm(l.t)} <span class="${l.ok?'':'tbad'}">${l.ok?'성공':'실패'}</span> ${esc([l.kind.toUpperCase(),l.who,l.what].join(' · '))}${l.size?' · '+kb(l.size):''}${l.sec?' · '+l.sec+'초':''}`}</div>`).join('')}</details>`:''}`}
function filesOnDlg(k){dialog(`<h3>${k.toUpperCase()} 서버 켜기</h3><div class="form"><label>켜 둘 시간<select class="f" name="m">${o2({15:'15분',30:'30분',60:'1시간',120:'2시간',240:'4시간'},'30')}</select></label>
 <label>접속을 허용할 장비 (쉼표로 구분)<input class="f mono" name="a" placeholder="비워 두면 지금 토폴로지의 장비만" spellcheck="false"></label><label class="ck"><input type="checkbox" name="w"> 장비가 이 PC 로 파일을 보내는 것도 허용</label></div>
 <p class="mute" style="font-size:13px;margin:10px 0 0">처음 켜면 윈도우 방화벽이 묻습니다. 장비가 이 PC 로 접속해야 하므로 허용이 필요합니다. 시간이 지나면 자동으로 꺼집니다.</p>
 <div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">켜기</button></div>`,async f=>{try{await post('files/serve',{kind:k,on:true,minutes:+f.m.value,allow:f.a.value,tid:S.cur,write:f.w.checked});renderField()}catch(e){toast('crit','켜지 못했습니다',e.message);return false}})}
function fileUp(f,url,box,done){const x=new XMLHttpRequest(),bar=box.querySelector('i'),p=box.querySelector('p');box.hidden=false;x.open('PUT','api/'+url);x.setRequestHeader('Content-Type','application/octet-stream');x.setRequestHeader('X-FabricOps','1');
 x.upload.onprogress=e=>{const q=e.total?e.loaded/e.total*100:0;bar.style.width=q+'%';p.textContent=`${f.name} · ${kb(e.loaded)} / ${kb(e.total)}`};
 x.onload=()=>{box.hidden=true;let j={};try{j=JSON.parse(x.responseText)}catch(e){}if(x.status<300)done(j);else toast('crit','올리지 못했습니다',j.detail||x.status)};x.onerror=()=>{box.hidden=true;toast('crit','올리지 못했습니다','연결이 끊겼습니다')};x.send(f)}

/* ---------- 접속 계정 ---------- */
const credT=c=>c?`<b class="mono">${esc(c.username)}</b> <span class="mute" style="font-size:12.5px">${[c.password?'비밀번호':'',c.enable?'enable':'',c.key_file?'키 파일':''].filter(Boolean).join(' · ')||'비밀번호 없음'}</span>`:'';
async function fdCreds(){if(!FT.creds){try{FT.creds=await api('creds/'+eT())}catch(e){fdB().innerHTML=`<p class="err">${esc(e.message)}</p>`;return}}
 if(FT.tab!=='creds'||!fdB())return;const c=FT.creds,nw=c.nodes.filter(n=>FT.test[n.id]?.kind==='new');
 fdB().innerHTML=`<div class="card"><h2>이 토폴로지 공통 계정<small><button class="btn sm ${c.default?'':'pri'}" type="button" data-cred="">${c.default?'바꾸기':'등록'}</button>${c.default?' <button class="btn sm" type="button" data-cdel="">삭제</button>':''}</small></h2>
 <p style="margin:0">${c.default?credT(c.default):c.global_used?`${credT(c.global)} <span class="chip">모든 토폴로지 공통</span>`:'<span class="mute">장비마다 따로 등록하지 않은 장비가 쓰는 계정입니다. 백업 · 일괄 명령 · 점검이 이 계정으로 접속합니다.</span>'}</p></div>
 <div class="card" style="margin-top:14px"><h2>장비별<small><button class="btn sm" type="button" data-f="credall" ${FT.busy==='cred'?'disabled':''}>${FT.busy==='cred'?'시험 중…':'모두 접속 시험'}</button></small></h2>${nw.length>1?`<p class="warnl">처음 접속하는 장비가 ${nw.length}대 있습니다. <button class="btn sm" type="button" data-f="fpall">지문 한꺼번에 확인</button></p>`:''}<p class="mute fh">비밀번호는 암호화해 저장하고 다시 보여 주지 않습니다. 지문이 전과 다르면 비밀번호를 보내지 않고 멈춥니다.</p>
 ${c.nodes.length?`<div class="scroll"><table class="stack ctb"><thead><tr><th>장비</th><th>계정</th><th>지문</th><th>접속 시험</th><th></th></tr></thead><tbody>${c.nodes.map(n=>{const t=FT.test[n.id];return `<tr><td><b>${esc(n.name)}</b><div class="mute mono" style="font-size:12px">${esc(n.host)}:${n.port}${n.proto==='telnet'?' · 텔넷':n.legacy?' · 구형 SSH':''}</div></td><td>${n.cred?credT(n.cred):'<span class="mute">공통 계정</span>'}</td>
 <td>${n.proto==='telnet'?'<span class="mute">-</span>':n.fp?`<code class="fp" title="${esc(n.fp)}">${esc(n.fp.replace(/^SHA256:/,'').slice(0,12))}…</code>`:'<span class="mute">아직 없음</span>'}</td>
 <td>${!t?'':t.wait?'<span class="mute">…</span>':t.ok?'<span class="chip ok">접속됨</span>':t.kind==='new'?`<button class="btn sm" type="button" data-cfp="${esc(n.id)}">지문 확인</button>`:`<span class="chip ${t.ok===null?'':'bad'}">${t.ok===null?'콘솔에서 확인':'실패'}</span><div class="mute" style="font-size:12px">${esc(t.msg)}</div>`}</td>
 <td class="ra"><button class="btn sm" type="button" data-cmenu="${esc(n.id)}" aria-label="${esc(n.name)} 메뉴">⋯</button></td></tr>`}).join('')}</tbody></table></div>`:'<p class="mute" style="margin:0">접속 주소가 있는 장비가 없습니다.</p>'}</div>`}
function credDlg(nid){const c=FT.creds,n=c.nodes.find(x=>x.id===nid),r=n?n.cred:c.default;
 dialog(`<h3>${esc(n?n.name:topoName(S.cur)+' 공통')} 계정</h3><div class="form"><label>사용자<input class="f mono" name="u" required maxlength="64" value="${esc(r?.username||'')}" autocomplete="off" spellcheck="false"></label>
 <label>비밀번호<input class="f" name="p" type="password" autocomplete="new-password" placeholder="${r?.password?'그대로 두려면 비워 두기':''}"></label><label>enable 비밀번호 (필요할 때만)<input class="f" name="e" type="password" autocomplete="new-password" placeholder="${r?.enable?'그대로 두려면 비워 두기':''}"></label>${r?.enable?'<label class="ck"><input type="checkbox" name="ce"> 저장한 enable 비밀번호 지우기</label>':''}</div>
 <p class="mute" style="font-size:13px;margin:10px 0 0">가능하면 조회만 되는 계정을 따로 만들어 쓰세요.</p><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">저장</button></div>`,
 async f=>{try{await put('creds/'+eT(),{node:nid||'',username:f.u.value.trim(),password:f.p.value,enable:f.e.value,clear_enable:!!f.ce?.checked});FT.creds=null;FT.test={};renderField();toast('ok','접속 계정','저장했습니다')}catch(e){toast('crit','저장 실패',e.message);return false}})}
async function credTest(ids,accept=''){const tid=S.cur,q=[...ids];FT.busy='cred';for(const i of ids)FT.test[i]={wait:1};fdCreds();
 const run=async()=>{for(let i;(i=q.shift());){let r;try{r=await post(`creds/${encodeURIComponent(tid)}/test/${encodeURIComponent(i)}`,{accept:typeof accept==='string'?accept:accept[i]||''})}catch(e){r={ok:false,msg:e.message}}if(S.cur!==tid)return;FT.test[i]=r;if(r.ok)FT.fresh=1;fdCreds()}};
 await Promise.all([run(),run(),run(),run()]);FT.busy='';FT.creds=null;if(curView()==='field'&&FT.tab==='creds')fdCreds()}
function fpDlg(host,fp,onOk){dialog(`<h3>처음 접속하는 장비입니다</h3><p style="margin:0">아직 비밀번호를 보내지 않았습니다. 장비에서 본 지문과 같은지 확인하세요.</p>
 <dl class="kv" style="margin:12px 0"><dt>주소</dt><dd class="mono">${esc(host)}</dd><dt>지문</dt><dd class="mono" style="font-size:13px">${esc(fp)}</dd></dl><p class="mute" style="font-size:13px;margin:0">Cisco 는 콘솔에서 <code>show ip ssh</code> 나 <code>show crypto key mypubkey rsa</code> 로 키를 볼 수 있습니다. 한 번 확인하면 저장해 두고, 다음부터 달라지면 막습니다.</p>
 <div class="acts"><button class="btn" type="button" data-cancel>접속 안 함</button><button class="btn pri">지문이 맞음, 접속</button></div>`,async()=>{setTimeout(()=>onOk(fp),0);return true})}

function fpAll(){const L=FT.creds.nodes.filter(n=>FT.test[n.id]?.kind==='new');
 dialog(`<h3>처음 접속하는 장비 ${L.length}대</h3><p style="margin:0">아직 비밀번호를 보내지 않았습니다. 지금 고객사 관리망에 직접 붙어 있는지 확인하고, 아는 장비만 남기세요.</p>
 <div class="scroll" style="max-height:46vh;margin-top:12px"><table class="stack"><tbody>${L.map(n=>`<tr><td><label class="ck"><input type="checkbox" name="n" value="${esc(n.id)}" checked> <b>${esc(n.name)}</b></label></td><td class="mono">${esc(n.host)}:${n.port}</td><td class="mono brk" style="font-size:12px">${esc(FT.test[n.id].fp)}</td></tr>`).join('')}</tbody></table></div>
 <div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">지문 저장하고 접속 시험</button></div>`,async f=>{const m=Object.fromEntries([...f.querySelectorAll('[name=n]:checked')].map(i=>[i.value,FT.test[i.value].fp]));setTimeout(()=>credTest(Object.keys(m),m),0);return true},{cls:'wide'})}

/* ---------- 눌렀을 때 ---------- */
$('#v-field').addEventListener('submit',async e=>{e.preventDefault();
 if(e.target.id==='dgF')dgRun();
 if(e.target.id==='fnF'){const q=$('#fnQ').value.trim();if(!q)return;FT.q=q;FT.busy='find';FT.find=null;fdFind();try{FT.find=await post('field/find/'+eT(),{q})}catch(x){toast('warn','포트 찾기',x.message)}FT.busy='';if(FT.tab==='find'&&curView()==='field')fdFind()}});
$('#v-field').addEventListener('input',e=>{if(e.target.id==='sbQ')subRun()});
$('#v-field').addEventListener('change',async e=>{const t=e.target;
 if(t.id==='sbS')subRun();
 if(t.dataset.so){FT.ser[t.dataset.so]=t.value;lsSet('fabricops.serial',FT.ser)}
 if(t.dataset.sp){FT.pick=t.checked?[...FT.pick,t.dataset.sp].slice(-2):FT.pick.filter(x=>x!==t.dataset.sp);FT.diff=null;if(FT.pick.length===2){try{FT.diff=await snapDiff(...FT.pick)}catch(x){toast('crit','비교 실패',x.message)}}if(FT.tab==='snap')fdSnap()}
 if(t.id==='fsUp'&&t.files[0]){const f=t.files[0],n=f.name.replace(/[^\w.\-]+/g,'_');fileUp(f,'files/up/'+encodeURIComponent(n),$('#fsP'),j=>{FT.hash[j.name]=j;toast('ok','파일 올리기',j.name);renderField()})}});
$('#v-field').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.ft){fieldTab(d.ft);return}
 if(d.dk){FT.kind=d.dk;FT.host=$('#dgT').value;fdDiag();$('#dgT').focus();return}
 if(d.f==='me'){$('#fdMe').innerHTML='<p class="mute" style="margin:0">확인 중…</p>';meLoad(true);return}
 if(d.dgo){FT.kind='ping';fdDiag();dgRun(d.dgo);return}
 if(d.fmap){go('map');setTimeout(()=>{selectOnly(d.fmap);focusNode(d.fmap,true);renderSide()},60);return}
 if(d.fcon){openConsole(d.fcon);return}
 if(d.f==='snapnew'){snapDlg();return}
 if(d.sdel){confirmDlg('저장한 상태 삭제','지운 뒤에는 이 상태와 비교할 수 없습니다.','삭제',async()=>{try{await api(`field/snaps/${eT()}/${encodeURIComponent(d.sdel)}`,{method:'DELETE'});FT.snaps=null;FT.diff=null;FT.pick=FT.pick.filter(x=>x!==d.sdel);renderField()}catch(x){toast('crit','삭제 실패',x.message)}});return}
 if(d.f==='ports'){fdSerial();return}
 if(d.sopen){openSerial(d.sopen);return}
 if(d.fson){filesOnDlg(d.fson);return}
 if(d.fsoff){try{await post('files/serve',{kind:d.fsoff,on:false})}catch(x){toast('crit','실패',x.message)}renderField();return}
 if(d.fshash){b.disabled=true;b.textContent='계산 중…';try{FT.hash[d.fshash]=await api('files/hash/'+encodeURIComponent(d.fshash))}catch(x){toast('crit','실패',x.message)}fdFiles();return}
 if(d.fsdel){confirmDlg('파일 삭제',d.fsdel,'삭제',async()=>{try{await api('files/'+encodeURIComponent(d.fsdel),{method:'DELETE'});delete FT.hash[d.fsdel];renderField()}catch(x){toast('crit','삭제 실패',x.message)}});return}
 if(d.cred!=null){credDlg(d.cred);return}
 if(d.cdel!=null){confirmDlg('접속 계정 삭제','저장한 비밀번호를 지웁니다. 이 계정을 쓰던 백업 · 점검은 접속하지 못합니다.','삭제',async()=>{try{await api(`creds/${eT()}?node=${encodeURIComponent(d.cdel)}`,{method:'DELETE'});FT.creds=null;renderField()}catch(x){toast('crit','삭제 실패',x.message)}});return}
 if(d.f==='credall'){credTest(FT.creds.nodes.filter(n=>n.proto!=='telnet').map(n=>n.id));return}
 if(d.f==='fpall'){fpAll();return}
 if(d.cfp){const n=FT.creds.nodes.find(x=>x.id===d.cfp);fpDlg(`${n.name} (${n.host}:${n.port})`,FT.test[d.cfp].fp,fp=>credTest([d.cfp],fp));return}
 if(d.cmenu){const n=FT.creds.nodes.find(x=>x.id===d.cmenu),r=b.getBoundingClientRect();menu(r.left-120,r.bottom+4,[{t:n.cred?'계정 바꾸기':'이 장비만 다른 계정',f:()=>credDlg(n.id)},{t:'접속 시험',f:()=>credTest([n.id])},...(n.cred?[{t:'공통 계정 쓰기',f:async()=>{await api(`creds/${eT()}?node=${encodeURIComponent(n.id)}`,{method:'DELETE'}).catch(x=>toast('crit','실패',x.message));FT.creds=null;renderField()}}]:[]),
  ...(n.fp?['-',{t:'지문 지우기 (장비 교체 · 키 재생성)',f:()=>confirmDlg(`${n.name} 지문 지우기`,'장비를 교체했거나 키를 새로 만든 것이 확실할 때만 지우세요. 다음 접속 때 새 지문을 저장합니다.','지우기',async()=>{try{await api(`creds/${eT()}/hostkey/${encodeURIComponent(n.id)}`,{method:'DELETE'});FT.creds=null;delete FT.test[n.id];renderField()}catch(x){toast('crit','실패',x.message)}})}]:[])])}});
document.addEventListener('click',e=>{const b=e.target.closest?.('[data-cp]');if(b)copyText(b.dataset.cp)});
Object.assign(VIEWS,{field:'현장 도구'});window.EXTV.field=()=>renderField();
