/* FabricOps · 신규 장비 초기 설정: 만들기 · 콘솔로 한 줄씩 넣기 */
'use strict';
const PV={d:null,tid:null,dev:null,res:null,edit:false,hide:true};
const pvNew=()=>({os:'ios-sw',name:'',ip:'',up:[{ports:'',desc:'',lag:'',vlans:''}],ac:[{ports:'',vlan:'',voice:'',desc:''}],svi:[{vlan:'',ip:'',vip:'',pri:100}],off:'',l3:false,old:false,mport:''});
async function fdProv(){if(PV.tid!==S.cur){PV.tid=S.cur;PV.d=PV.res=null;PV.dev=pvNew();PV.edit=false}
 if(!PV.d){try{PV.d=await api('provision/'+eT())}catch(e){fdB().innerHTML=`<p class="err">${esc(e.message)}</p>`;return}}if(FT.tab!=='prov'||!fdB())return;
 const s=PV.d.std,sv=PV.d.saved&&!PV.edit;
 fdB().innerHTML=`<div class="card"><h2>${esc(topoName(S.cur))} 표준값<small>${sv?'<button class="btn sm" type="button" data-pv="edit">바꾸기</button>':''}</small></h2>${sv?pvStdView(s):pvStdForm(s)}</div>
 ${sv?`<form class="card" id="pvD" style="margin-top:14px">${pvDevForm()}</form><div id="pvR">${PV.res?pvOut(PV.res):''}</div>${PV.d.hist.length?`<details class="card" style="margin-top:14px"><summary>만든 기록 ${PV.d.hist.length}건</summary><div class="slist" style="margin-top:8px">${PV.d.hist.map((h,i)=>`<div class="srw"><span class="grow"><b>${esc(h.name)}</b><small class="mute mono">${esc(h.ip)} · ${ymdk(h.t)} · ${esc(h.by)}</small></span><button class="btn sm" type="button" data-pvh="${i}">보기</button><button class="btn sm danger" type="button" data-pvx="${esc(h.name)}">삭제</button></div>`).join('')}</div></details>`:''}`:''}`}
const pvStdView=s=>`<dl class="kv pvk"><dt>관리 VLAN</dt><dd>${s.mgmt_vlan} · 게이트웨이 <span class="mono">${esc(s.gw||'장비마다 입력')}/${s.prefix}</span></dd><dt>VLAN</dt><dd>${s.vlans.map(v=>`${v.id} ${esc(v.name)}`).join(', ')||'없음'}</dd><dt>NTP</dt><dd class="mono">${s.ntp.join(', ')||'없음'}</dd><dt>로그 서버</dt><dd class="mono">${s.syslog.join(', ')||'없음'}</dd><dt>관리 대역</dt><dd class="mono">${s.mgmt_nets.join(', ')||'<span class="tbad">제한 없음</span>'}</dd><dt>SNMP</dt><dd>${{none:'안 씀',v3:'v3 (암호화)',v2c:'v2c'}[s.snmp]}</dd><dt>계정 이름</dt><dd class="mono">${esc(s.user)}</dd></dl>`;
const inp=(n,l,v,ph='',x='')=>`<label>${l}<input class="f ${/ip|gw|ntp|sys|net|dom|port|vlan|user|dns|off/.test(n)?'mono':''}" name="${n}" value="${esc(v??'')}" placeholder="${esc(ph)}" autocomplete="off" spellcheck="false" ${x}></label>`;
const pvStdForm=s=>`<p class="mute" style="margin:0 0 10px;font-size:13.5px">이 고객사의 모든 신규 장비에 똑같이 들어갈 값입니다. 한 번 저장해 두면 다음부터는 이름과 IP 만 넣으면 됩니다. 비밀번호는 여기에 저장하지 않습니다.</p><form id="pvS" class="form pvs">
 <div class="tri">${inp('mgmt_vlan','관리 VLAN',s.mgmt_vlan,'99','type="number" min="1" max="4094" required')}${inp('gw','관리 게이트웨이',s.gw,'10.99.12.1')}${inp('prefix','프리픽스',s.prefix,'24','type="number" min="8" max="30" required')}</div>
 <label>VLAN 목록 (한 줄에 번호와 이름)<textarea class="f mono" name="vlans" style="min-height:96px" placeholder="10 OFFICE&#10;20 VOICE&#10;30 SERVER" spellcheck="false">${esc(s.vlans.map(v=>`${v.id} ${v.name}`).join('\n'))}</textarea></label>
 <div class="tri">${inp('ntp','NTP 서버',s.ntp.join(', '),'10.0.0.5')}${inp('syslog','로그 서버',s.syslog.join(', '),'10.0.0.9')}${inp('dns','DNS 서버 (선택)',s.dns.join(', '))}</div>
 ${inp('mgmt_nets','SSH · SNMP 를 허용할 관리 대역',s.mgmt_nets.join(', '),'10.99.12.0/24, 10.0.0.9/32')}
 <div class="tri">${inp('user','장비 계정 이름',s.user,'','required')}<label>SNMP<select class="f" name="snmp">${o2({none:'안 씀',v3:'v3 (암호화, 권장)',v2c:'v2c'},s.snmp)}</select></label>${inp('snmp_user','SNMP v3 사용자',s.snmp_user)}</div>
 <div class="tri">${inp('domain','도메인',s.domain,'example.co.kr')}${inp('location','설치 위치 (영문)',s.location)}${inp('contact','담당 연락처 (영문 · 숫자)',s.contact)}</div>
 <div class="two">${inp('banner','로그인 안내 문구 (영문)',s.banner)}${inp('idle','자동 로그아웃 (분)',s.idle,'','type="number" min="1" max="60"')}</div>
 <div class="acts" style="justify-content:flex-end">${PV.d.saved?'<button class="btn" type="button" data-pv="cancel">취소</button>':''}<button class="btn pri">표준값 저장</button></div></form>`;
function pvDevForm(){const v=PV.dev,o=PV.d.os.find(x=>x.k===v.os),rt=v.os==='ios-rt',s=PV.d.std;
 const row=(k,i,f)=>`<div class="pvrow ${k}">${f}<button class="ib" type="button" data-pvd="${k}|${i}" aria-label="이 줄 지우기">✕</button></div>`;
 const c=(k,i,n,ph,w='')=>`<input class="f ${n==='desc'?'':'mono'}" data-pk="${k}|${i}|${n}" value="${esc(v[k][i][n]??'')}" placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocomplete="off" spellcheck="false" ${w}>`;
 return `<h2>새 장비</h2><div class="form"><div class="tri"><label>장비 종류<select class="f" data-pd="os">${o2(Object.fromEntries(PV.d.os.map(x=>[x.k,x.name])),v.os)}</select></label><label>장비 이름<input class="f mono" data-pd="name" value="${esc(v.name)}" placeholder="SW-3F-01" required autocomplete="off" spellcheck="false"></label><label>관리 IP<input class="f mono" data-pd="ip" value="${esc(v.ip)}" placeholder="${esc(s.gw?s.gw.replace(/\d+$/,'50'):'10.99.12.50')}" required autocomplete="off" spellcheck="false"></label></div>
 ${s.gw?'':`<div class="tri"><label>게이트웨이<input class="f mono" data-pd="gw" value="${esc(v.gw||'')}" required></label><span></span><span></span></div>`}
 ${rt?`<div class="two"><label>관리 IP 를 넣을 포트<input class="f mono" data-pd="mport" value="${esc(v.mport)}" placeholder="${esc(o.ex)}" autocomplete="off"></label><span></span></div>`:`
 <div class="pvb"><b>업링크</b><small class="mute">다른 스위치로 가는 트렁크. 포트를 묶으려면 묶음 번호(LACP)를 넣고 한 줄에 다 적으세요. VLAN 을 비우면 목록 전체</small>${v.up.map((_,i)=>row('up',i,c('up',i,'ports','포트 (예: '+pvEx(o.ex,'up')+')')+c('up',i,'desc','설명 (영문)')+c('up',i,'lag','묶음','inputmode="numeric"')+c('up',i,'vlans','허용 VLAN'))).join('')}<button class="lnk" type="button" data-pva="up">+ 업링크 추가</button></div>
 <div class="pvb"><b>단말 포트</b><small class="mute">PC · AP · 프린터가 꽂히는 포트. 잘못 꽂은 스위치 때문에 루프가 생기지 않게 BPDU guard 를 함께 넣습니다</small>${v.ac.map((_,i)=>row('ac',i,c('ac',i,'ports','포트 (예: '+o.ex+')')+c('ac',i,'vlan','VLAN','inputmode="numeric"')+c('ac',i,'voice','음성 VLAN','inputmode="numeric"')+c('ac',i,'desc','설명 (영문)'))).join('')}<button class="lnk" type="button" data-pva="ac">+ 단말 포트 추가</button></div>
 <div class="two"><label>안 쓰는 포트 (꺼 둠)<input class="f mono" data-pd="off" value="${esc(v.off)}" autocomplete="off" spellcheck="false"></label><span></span></div>
 <label class="ck"><input type="checkbox" data-pd="l3" ${v.l3?'checked':''}> 이 장비가 VLAN 사이를 라우팅함 (L3 스위치)</label>
 ${v.os==='ios-sw'?`<label class="ck"><input type="checkbox" data-pd="old" ${v.old?'checked':''}> 구형 스위치 (3560 · 3750 처럼 트렁크 방식을 dot1q 로 정해야 하는 장비)</label>`:''}
 ${v.l3?`<div class="pvb"><b>VLAN 게이트웨이</b><small class="mute">가상 IP 를 넣으면 이중화(HSRP · VRRP)도 만듭니다</small>${v.svi.map((_,i)=>row('svi',i,c('svi',i,'vlan','VLAN','inputmode="numeric"')+c('svi',i,'ip','이 장비 IP (10.10.10.2/24)')+c('svi',i,'vip','가상 IP (선택)')+c('svi',i,'pri','우선순위','inputmode="numeric"'))).join('')}<button class="lnk" type="button" data-pva="svi">+ VLAN 추가</button></div>`:''}`}
 <div class="pvb"><b>비밀번호</b><small class="mute">설정을 만들 때만 쓰고 저장하지 않습니다. 10자 이상, 대문자 · 소문자 · 숫자 · 기호 중 세 가지</small><div class="tri"><label>${esc(s.user)} 비밀번호<input class="f" type="password" data-pw="pw" required autocomplete="new-password"></label><label>enable 비밀번호<input class="f" type="password" data-pw="en" autocomplete="new-password" placeholder="비우면 위와 같게"></label>${s.snmp==='v2c'?'<label>SNMP 커뮤니티<input class="f" type="password" data-pw="sc" required autocomplete="new-password"></label>':'<span></span>'}</div>
 ${s.snmp==='v3'?'<div class="tri"><label>SNMP 인증 키<input class="f" type="password" data-pw="sa" required autocomplete="new-password"></label><label>SNMP 암호 키<input class="f" type="password" data-pw="sp" required autocomplete="new-password"></label><span></span></div>':''}</div>
 <p class="err" id="pvE" role="alert"></p><div class="acts" style="justify-content:flex-end"><button class="btn pri">설정 만들기</button></div></div>`}
const pvEx=(ex,k)=>ex.replace(/1-24$/,'25-26').replace(/1-48$/,'49-50').replace(/0-47$/,'46-47').replace('1/1/1-1/1/48','1/1/49-1/1/50');
function pvTake(){const v=PV.dev;$$('#pvD [data-pd]').forEach(i=>v[i.dataset.pd]=i.type==='checkbox'?i.checked:i.value.trim());$$('#pvD [data-pk]').forEach(i=>{const[k,n,f]=i.dataset.pk.split('|');v[k][n][f]=i.value.trim()})}
const pvMask=(t)=>t.replace(/((?:secret|password|community|plain-text-password-value|authentication-password|privacy-password|irreversible-cipher|plaintext|cipher)\s+(?:plaintext\s+|irreversible-cipher\s+)?"?)([^\s"]+)/g,'$1••••••').replace(/((?:auth (?:sha|md5)|priv aes(?:-128| 128)?)\s+)(?!auth-pass|priv-pass)(\S+)/g,'$1••••••');
function pvOut(r){const bad=r.rules.filter(x=>!x.ok),tx=l=>esc(PV.hide?pvMask(l):l);
 return `<div class="card" style="margin-top:14px"><h2>${esc(r.dev.name)} 초기 설정<small><label class="ck"><input type="checkbox" id="pvHide" ${PV.hide?'checked':''}> 비밀번호 가리기</label></small></h2>
 ${r.dup.map(x=>`<p class="dang" style="margin:0 0 8px"><b>겹칩니다</b> ${esc(x)}</p>`).join('')}${r.note.map(x=>`<p class="warnl">${esc(x)}</p>`).join('')}
 ${r.rules.length?`<p style="margin:0 0 10px">${bad.length?`<span class="chip warn">설정 점검 규칙 ${bad.length}개에 맞지 않음</span> ${bad.map(x=>esc(x.name)).join(', ')}`:`<span class="chip ok">설정 점검 규칙 ${r.rules.length}개 통과</span>`}</p>`:''}
 <div class="acts" style="justify-content:flex-start;margin-bottom:12px"><button class="btn pri" type="button" data-pv="send">콘솔로 한 줄씩 넣기</button><button class="btn" type="button" data-pv="copy">전체 복사</button><button class="btn" type="button" data-pv="file">파일로 받기</button>${can('edit')?'<button class="btn" type="button" data-pv="reg">토폴로지에 추가</button>':''}</div>
 ${r.secs.map(s=>`<details class="pvsec" open><summary>${esc(s.name)} <span class="mute">${s.lines.length}줄</span></summary><pre class="pre">${s.lines.map(tx).join('\n')}</pre></details>`).join('')}
 <h3 class="h3s">넣은 뒤 확인할 명령</h3><p class="mono" style="margin:0;font-size:13.5px">${r.check.map(esc).join('<br>')}</p><h3 class="h3s">이상이 없으면 저장</h3><p class="mono" style="margin:0;font-size:13.5px">${r.save.map(esc).join('<br>')}</p></div>`}
$('#v-field').addEventListener('submit',async e=>{if(e.target.id==='pvS'){e.preventDefault();const f=e.target,b={};for(const i of f.elements)if(i.name)b[i.name]=i.value;b.vlans=b.vlans.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{const m=/^(\d+)[\s,:]*(.*)$/.exec(l);return m?{id:m[1],name:m[2].trim()}:{id:l,name:''}});
  try{PV.d.std=await put(`provision/${eT()}/std`,b);PV.d.saved=true;PV.edit=false;toast('ok','표준값','저장했습니다');fdProv()}catch(x){toast('crit','저장하지 못했습니다',x.message)}}
 if(e.target.id==='pvD'){e.preventDefault();pvTake();const b={...PV.dev};$$('#pvD [data-pw]').forEach(i=>b[i.dataset.pw]=i.value);const er=$('#pvE');er.textContent='';const btn=e.target.querySelector('.btn.pri');btn.disabled=true;
  try{PV.res=await post(`provision/${eT()}/render`,{dev:b});PV.d.hist=(await api('provision/'+eT())).hist;$('#pvR').innerHTML=pvOut(PV.res);$('#pvR').scrollIntoView({behavior:'smooth',block:'start'})}catch(x){er.textContent=x.message}btn.disabled=false}});
$('#v-field').addEventListener('change',e=>{const t=e.target;if(t.id==='pvHide'){PV.hide=t.checked;$('#pvR').innerHTML=pvOut(PV.res)}
 if(t.dataset.pd==='os'||t.dataset.pd==='l3'){const pw=$$('#pvD [data-pw]').map(i=>[i.dataset.pw,i.value]);pvTake();$('#pvD').innerHTML=pvDevForm();for(const[k,v]of pw){const i=$(`#pvD [data-pw="${k}"]`);if(i)i.value=v}}});
$('#v-field').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 const redraw=()=>{const pw=$$('#pvD [data-pw]').map(i=>[i.dataset.pw,i.value]);$('#pvD').innerHTML=pvDevForm();for(const[k,v]of pw){const i=$(`#pvD [data-pw="${k}"]`);if(i)i.value=v}};
 if(d.pva){pvTake();PV.dev[d.pva].push(clone(pvNew()[d.pva][0]));redraw();return}
 if(d.pvd){pvTake();const[k,i]=d.pvd.split('|');PV.dev[k].splice(+i,1);if(!PV.dev[k].length)PV.dev[k].push(clone(pvNew()[k][0]));redraw();return}
 if(d.pvh){const h=PV.d.hist[+d.pvh];dialog(`<h3>${esc(h.name)}</h3><p class="mute" style="margin:0;font-size:13px">비밀번호는 저장하지 않아 가려져 있습니다. 다시 넣으려면 새로 만드세요.</p><pre class="pre rawp">${esc(h.text)}</pre><div class="acts"><button class="btn" type="button" data-cancel>닫기</button></div>`,()=>true,{cls:'wide'});return}
 if(d.pvx){confirmDlg('만든 기록 삭제',d.pvx,'삭제',async()=>{try{await api(`provision/${eT()}/hist/${eU(d.pvx)}`,{method:'DELETE'});PV.d.hist=PV.d.hist.filter(h=>h.name!==d.pvx);fdProv()}catch(x){toast('crit','삭제 실패',x.message)}});return}
 if(!d.pv)return;const r=PV.res;
 if(d.pv==='edit'||d.pv==='cancel'){PV.edit=d.pv==='edit';fdProv();return}
 const full=()=>[r.enter,r.text].join('\n')+'\n';
 if(d.pv==='copy'){try{await navigator.clipboard.writeText(full());toast('warn','복사됨','비밀번호가 들어 있습니다. 메신저로 보내지 마세요')}catch(x){toast('warn','복사','브라우저가 복사를 막았습니다. 파일로 받으세요')}return}
 if(d.pv==='file'){confirmDlg('파일로 받기','비밀번호가 그대로 들어 있는 파일입니다. 장비에 넣은 뒤 지우세요.','받기',()=>downloadText(`${r.dev.name}.txt`,full()),false);return}
 if(d.pv==='send'){pvPick();return}
 if(d.pv==='reg'){const t=clone(S.topos.find(x=>x.id===S.cur));if(t.nodes.some(n=>n.name===r.dev.name||n.ip===r.dev.ip)){toast('warn','토폴로지','같은 이름이나 IP 의 장비가 이미 있습니다');return}
  const xs=t.nodes.map(n=>n.x||0),ys=t.nodes.map(n=>n.y||0);let id=r.dev.name;t.nodes.push({id,name:r.dev.name,type:r.dev.type,vendor:r.dev.vendor,model:'',os:r.dev.os,ip:r.dev.ip,mgmt:{host:r.dev.ip,port:22,proto:'ssh'},x:(xs.length?Math.max(...xs):0)+120,y:ys.length?Math.min(...ys):0});
  try{await store.save(t);const i=S.topos.findIndex(x=>x.id===t.id);S.topos[i]=t;fillNsSel();toast('ok','토폴로지에 추가',`${r.dev.name} 을 지도 오른쪽에 놓았습니다. 연결선은 지도 편집에서 그리세요`,[['지도 보기',()=>{go('map');setTimeout(()=>{selectOnly(id);focusNode(id,true);renderSide()},80)}]])}catch(x){toast('crit','추가하지 못했습니다',x.message)}}});

/* ---------- 콘솔로 한 줄씩: 프롬프트가 돌아온 것을 보고 다음 줄을 보냄. 오류나 질문이 나오면 멈춤 ---------- */
const TX={on:null};
const txClean=s=>s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b[=>]/g,'').replace(/\r\n/g,'\n').replace(/[^\n]*\r(?!\n)/g,'');
const txTail=s=>txClean(s).split('\n').pop().trim();
const TXP=/^(?:[<\[]?[\w.\-@\/:~]{1,80}(?:\s?\([\w.\-\/ ]{1,40}\))?(?:-[\w\/.\-]{1,40})?\s?[#>\]%])$/;
const TXQ=/(\[(yes\/no|y\/n)[^\]]*\]|\(y\/n\)|\[confirm\]|continue\?|password:|username:|login:|\?\s*$|:\s*$)\s*$/i;
/* 공장 초기 상태에서 나오는 이름. 이 밖의 이름이면 이미 쓰고 있는 장비일 수 있음 */
const TXNEW=/^(switch|router|localhost|huawei|quidway|hpe?|h3c|aruba|amnesiac|root|cisco\w*|\d{3,4}[\w\-]*)$/i;
const TXE=/^\s*(%\s*(Invalid|Incomplete|Ambiguous|Unrecognized|Bad|Error|Failed|Permission|Authorization|\S+ overlaps)|\^\s*$|Error:|ERROR:|syntax error|unknown command|Command rejected|Invalid (input|command)|Cannot |Failed )/mi;
function pvPick(){const L=S.sessions.filter(s=>!s.lab&&s.state==='open');if(!L.length){dialog(`<h3>먼저 콘솔을 여세요</h3><p style="margin:0">새 장비는 아직 IP 가 없으니 콘솔 케이블로 접속하는 것이 보통입니다. 콘솔에서 로그인하고 관리자 모드(#)까지 들어간 뒤 이 화면으로 돌아와 다시 누르세요.</p><div class="acts"><button class="btn" type="button" data-cancel>닫기</button><button class="btn pri">콘솔 케이블 열기</button></div>`,()=>{fieldTab('serial')});return}
 const r=PV.res;dialog(`<h3>어느 콘솔에 넣을까요?</h3><div class="radio">${L.map((s,i)=>`<label><input type="radio" name="s" value="${s.id}" ${i===L.length-1?'checked':''}><span><b>${esc(s.node.name)}</b><small>${s.serial?'콘솔 케이블':esc(s.node.mgmt?.host||'')}</small></span></label>`).join('')}</div>
 <p class="warnl">${esc(r.dev.name)} 의 설정 ${r.text.split('\n').length}줄을 넣습니다. 새 장비가 맞는지 확인하세요. 오류나 질문이 나오면 멈추고, 저장은 직접 할 때까지 하지 않습니다.</p><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">넣기 시작</button></div>`,f=>{const s=S.sessions.find(x=>x.id===f.s.value);if(s)txRun(s,r)})}
function txBar(){let b=$('#txBar');if(!b){b=document.createElement('div');b.id='txBar';$('#termbox').before(b);b.addEventListener('click',e=>{const k=e.target.closest('[data-tx]')?.dataset.tx,o=TX.on;if(!k||!o)return;if(k==='close'){TX.on=null;txBar();fitActive();return}if(k==='cmd'){o.s.input(e.target.textContent+'\r');o.s.term.focus();return}o.pick?.(k)})}
 const o=TX.on;b.hidden=!o;if(!o){b.innerHTML='';return}
 b.innerHTML=`<div class="txh"><b>${esc(o.name)}</b><span>${o.i} / ${o.n}줄</span><div class="bar"><i class="${o.st==='run'||o.st==='done'?'':'w'}" style="width:${o.i/o.n*100}%"></i></div>${o.st==='run'?'<button class="btn sm" type="button" data-tx="stop">멈추기</button>':o.st==='done'||o.st==='stop'?'<button class="btn sm" type="button" data-tx="close">닫기</button>':''}</div>
 ${o.st==='err'?`<div class="txm"><span class="chip bad">장비가 거절함</span> <code>${esc(pvMask(o.line))}</code><pre class="pre">${esc(o.out)}</pre><button class="btn sm" type="button" data-tx="go">건너뛰고 계속</button> <button class="btn sm" type="button" data-tx="stop">멈추기</button></div>`:''}
 ${o.st==='ask'?`<div class="txm"><span class="chip warn">${esc(o.why)}</span> <pre class="pre">${esc(o.out)}</pre><button class="btn sm" type="button" data-tx="go">${o.go||'다음 줄부터 계속'}</button> <button class="btn sm" type="button" data-tx="stop">멈추기</button></div>`:''}
 ${o.st==='stop'?`<div class="txm">${esc(o.why||'멈췄습니다.')} ${o.i?'넣은 설정은 아직 저장하지 않았습니다.':''}</div>`:''}
 ${o.st==='done'?`<div class="txm">${o.skip?`<span class="chip warn">건너뛴 줄 ${o.skip}개</span> `:'<span class="chip ok">모두 넣었습니다</span> '}아직 저장하지 않았습니다. 확인한 뒤 저장하세요.<div class="quick txq"><span class="mute">확인</span>${o.r.check.map(c=>`<button type="button" data-tx="cmd">${esc(c)}</button>`).join('')}</div><div class="quick txq"><span class="mute">저장</span>${o.r.save.map(c=>`<button type="button" data-tx="cmd">${esc(c)}</button>`).join('')}</div></div>`:''}`;fitActive()}
async function txRun(s,r){if(TX.on&&['run','err','ask'].includes(TX.on.st)){toast('warn','초기 설정','이미 넣고 있습니다');return}
 const lines=[r.enter,...r.text.split('\n')],o=TX.on={s,r,name:r.dev.name,i:0,n:lines.length,st:'run',skip:0};go('console');activate(s.id);let buf='',wake=null,halt=false;s.rx=d=>{buf+=d;wake?.()};
 const wait=async(ms,first)=>{const end=Date.now()+ms;while(Date.now()<end){if(halt||s.state!=='open')return'stop';const t=txTail(buf);if(TXP.test(t)&&(!first||buf.length>1)){await new Promise(q=>setTimeout(q,s.serial?120:60));if(TXP.test(txTail(buf)))return'ok'}else if(t&&TXQ.test(t)){const n=buf.length;await new Promise(q=>setTimeout(q,1200));if(buf.length===n&&TXQ.test(txTail(buf)))return'ask'}
   await new Promise(q=>{const h=setTimeout(q,250);wake=()=>{clearTimeout(h);q()}});wake=null}return'late'};
 const ask=st=>new Promise(q=>{o.st=st;o.pick=q;txBar()}),end=(st,why)=>{o.st=st;o.why=why;o.pick=null;s.rx=null;txBar()};
 o.pick=()=>{halt=true};txBar();
 buf='';s.input('\r');let w=await wait(8000,true);const p=txTail(buf);
 if(w!=='ok')return end('stop',/initial configuration dialog/i.test(buf)?'장비가 처음 설정 질문을 하고 있습니다. 콘솔에서 no 를 입력해 넘긴 뒤 다시 하세요.':w==='ask'?'로그인이 필요합니다. 콘솔에서 로그인한 뒤 다시 하세요.':'장비 프롬프트가 보이지 않습니다. 콘솔에서 Enter 를 눌러 응답이 오는지 확인하세요.');
 if(/\((config|conf)[^)]*\)|^\[/.test(p)||/\[edit/.test(buf))return end('stop','콘솔이 이미 설정 모드입니다. 설정 모드에서 나온 뒤 다시 하세요.');
 if(/>$/.test(p)&&!/^</.test(p)&&r.dev.os!=='Junos')return end('stop','사용자 모드(>)입니다. enable 을 입력해 # 까지 들어간 뒤 다시 하세요.');
 const host=(/^[<\[]?(?:[\w.\-]+@)?([\w.\-]+)/.exec(p)||[])[1]||'',same=x=>String(x||'').toLowerCase()===host.toLowerCase();
 if(host&&!same(r.dev.name)&&!TXNEW.test(host)){const n=topoNodes(S.cur).find(x=>same(x.name));o.why=n?`지금 연결된 장비는 이미 등록된 ${n.name} 입니다. 여기에 넣으면 쓰고 있는 설정이 바뀝니다`:`지금 연결된 장비 이름은 ${host} 입니다. 새 장비가 맞는지 확인하세요`;o.out=p;o.go='이 장비가 맞음, 넣기';const a=await ask('ask');o.go='';if(a!=='go')return end('stop','넣지 않았습니다.')}
 for(let i=0;i<lines.length;i++){if(halt)return end('stop','멈췄습니다.');const l=lines[i];o.i=i;o.line=l;o.st='run';o.pick=()=>{halt=true};txBar();buf='';
  if(l==='banner login'){for(;i<lines.length;i++){s.input(lines[i]+'\r');await new Promise(q=>setTimeout(q,250));if(lines[i]==='EOF')break}}else s.input(l+'\r');
  w=await wait(/^(crypto key|rsa local)/.test(l)?120000:/^commit/.test(l)?90000:25000);
  if(w==='stop')return end('stop',s.state!=='open'?'콘솔 연결이 끊겼습니다.':'멈췄습니다.');
  const out=txClean(buf).split('\n').slice(1,-1).join('\n').trim().slice(-600);
  if(w!=='ok'){o.why=w==='ask'?'장비가 묻고 있습니다. 콘솔에서 직접 답한 뒤 계속하세요':'응답이 없습니다. 콘솔을 확인한 뒤 계속하세요';o.out=txClean(buf).trim().slice(-600);if(await ask('ask')==='stop')return end('stop','멈췄습니다.')}
  else if(TXE.test(out)){o.out=out;if(await ask('err')==='stop')return end('stop','멈췄습니다.');o.skip++}}
 o.i=lines.length;end('done')}
