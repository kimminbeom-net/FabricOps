/* FabricOps · 토폴로지 편집 — 장비 인터페이스 목록 · 링크 포트 선택 · 명령을 변경 요청으로 보내기 (v16.8) */
'use strict';
const IFE={norm:s=>String(s||'').trim()};
function ifUsed(t,n){const m={};for(const l of t.links){if(l.a===n.id&&l.a_if)(m[l.a_if]=m[l.a_if]||[]).push(node(l.b)?.name||l.b);if(l.b===n.id&&l.b_if)(m[l.b_if]=m[l.b_if]||[]).push(node(l.a)?.name||l.a)}return m}
function ifNames(t,n){const u=ifUsed(t,n),s=new Set([...(n.ifs||[]).map(x=>x.name),...Object.keys(u)]);return[...s]}
function ifRegister(n,name){name=IFE.norm(name);if(!name||!n)return;n.ifs=n.ifs||[];if(!n.ifs.some(x=>x.name===name))n.ifs.push({name})}
const IF_OK=/^[A-Za-z][A-Za-z0-9/._:\-]{0,39}$/;

/* ---- 편집 패널에 인터페이스 구역 · 링크 포트 목록 붙이기 ---- */
const _resBase=renderEditSide;
renderEditSide=function(){_resBase();if(!S.edit||S.ctx==='sim')return;const t=T();let h='';
 if(S.sel.size===1){const n=node([...S.sel][0]);if(n){const u=ifUsed(t,n),L=ifNames(t,n),man=isM(n)&&can('console');
  h+=`<section id="ifSec"><h2>인터페이스<small>${L.length}개</small></h2>
<div class="ifl">${L.map(nm=>{const x=(n.ifs||[]).find(y=>y.name===nm)||{name:nm};return `<div class="ifr"><b class="mono">${esc(nm)}</b><span class="mute" style="font-size:12.5px">${u[nm]?'→ '+esc(u[nm].join(', ')):'미연결'}${x.addr?' · '+esc(x.addr):''}${x.desc?' · '+esc(x.desc):''}</span><span class="ifb"><button class="btn sm" type="button" data-ifedit="${esc(nm)}">수정</button>${man?`<button class="btn sm" type="button" data-ifpush="${esc(nm)}" title="이 설정을 장비에 반영하는 변경 요청을 만듭니다">장비에 반영</button>`:''}<button class="btn sm danger" type="button" data-ifdel="${esc(nm)}">삭제</button></span></div>`}).join('')||'<p class="mute" style="margin:0 0 6px;font-size:13px">등록된 인터페이스가 없습니다</p>'}</div>
<div class="tools" style="margin-top:8px"><button class="btn sm pri" type="button" data-ifadd="1">+ 인터페이스 추가</button>${man?'<button class="btn sm" type="button" data-cmdpush="1" title="이 장비에 설정 명령을 직접 넣어 변경 요청으로 보냅니다">명령 보내기</button>':''}</div>
<p class="hint">여기서 추가한 인터페이스는 지도(관제) 정보입니다. 장비에 실제로 적용하려면 <b>장비에 반영</b> · <b>명령 보내기</b>로 변경 요청을 올리세요 (승인 · 백업 · 검증 절차를 그대로 거칩니다).</p></section>`}}
 if(S.selL!=null){const l=t.links[S.selL];if(l){for(const [id,nid] of[['pAif',l.a],['pBif',l.b]]){const e=document.getElementById(id),n=node(nid);if(e&&n){const dl=`ifl_${id}`;e.setAttribute('list',dl);h+=`<datalist id="${dl}">${ifNames(t,n).map(x=>`<option value="${esc(x)}">`).join('')}</datalist>`}}}}
 if(h){const last=side.lastElementChild;last?last.insertAdjacentHTML('beforebegin',h):side.insertAdjacentHTML('beforeend',h)}};

/* ---- 인터페이스 추가 · 수정 ---- */
function ifDlg(n,old){const t=T();
 dialog(`<h3>${old?'인터페이스 수정':'인터페이스 추가'} · ${esc(n.name)}</h3><div class="form">
<label>이름<input class="f" name="nm" required maxlength="40" value="${esc(old?.name||'')}" placeholder="예: Gi0/1 · Ethernet1/1 · ge-0/0/1"></label>
<label>설명 (선택)<input class="f" name="ds" maxlength="80" value="${esc(old?.desc||'')}" placeholder="예: Uplink to CORE-1"></label>
<label>IP / 접두사 (선택)<input class="f" name="ad" value="${esc(old?.addr||'')}" placeholder="10.1.1.1/30" inputmode="decimal"></label>
<label>MAC (선택)<input class="f mono" name="mc" value="${esc(old?.mac||'')}" placeholder="0011.2233.4455 · 00:11:22:33:44:55" autocomplete="off" spellcheck="false"></label></div>
<p class="hint" style="margin:0 0 6px">IP · MAC 은 지도에 그리지 않고 장비를 클릭했을 때만 보여 줍니다.</p>
<p class="hint" style="margin:0">저장하면 지도 정보에만 들어갑니다. 장비에 적용하려면 목록의 <b>장비에 반영</b>을 쓰세요.</p>
<div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">${old?'적용':'추가'}</button></div>`,
 f=>{const name=normIf(n,f.nm.value);if(!IF_OK.test(name)){toast('warn','이름 확인','영문으로 시작하고 영문 · 숫자 · / . _ : - 만 쓸 수 있습니다');return false}
  const ad=f.ad.value.trim();if(ad&&!/^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(ad)){toast('warn','IP 형식','10.1.1.1/30 형식으로 쓰세요');return false}
  const mc=f.mc.value.trim();if(mc&&!/^([0-9A-Fa-f]{2}([:-])){5}[0-9A-Fa-f]{2}$|^[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4}$/.test(mc)){toast('warn','MAC 형식','00:11:22:33:44:55 또는 0011.2233.4455 형식');return false}
  if(name!==old?.name&&ifNames(t,n).includes(name)){toast('warn','이미 있음',name);return false}
  pushUndo();n.ifs=n.ifs||[];
  if(old){const x=n.ifs.find(y=>y.name===old.name)||(n.ifs.push({name:old.name}),n.ifs.at(-1));
   if(name!==old.name){for(const l of t.links){if(l.a===n.id&&l.a_if===old.name)l.a_if=name;if(l.b===n.id&&l.b_if===old.name)l.b_if=name}x.name=name}
   x.desc=f.ds.value.trim()||undefined;x.addr=ad||undefined;x.mac=mc||undefined}
  else n.ifs.push({name,desc:f.ds.value.trim()||undefined,addr:ad||undefined,mac:mc||undefined});
  n.ifs.forEach(x=>{if(!x.desc)delete x.desc;if(!x.addr)delete x.addr;if(!x.mac)delete x.mac});render();renderEditSide();return true})}

/* ---- 변경 요청 만들기 (명령 확인 · 수정 후 전송) ---- */
function chgDlg(n,o){
 dialog(`<h3>${esc(o.head)} · ${esc(n.name)}</h3>
${o.level==='syntax'?'<p class="warn" style="font-size:13px;margin:0 0 6px">⚠ 문법 검토만 · 이 벤더의 명령은 문서 기준으로 만든 것이라 실제 장비에서는 확인하지 못했습니다. 보내기 전에 꼭 검토하세요.</p>':''}
${o.note?`<p class="warn" style="font-size:13px;margin:0 0 6px">${esc(o.note)}</p>`:''}
<div class="form"><label>제목<input class="f" name="ti" maxlength="150" value="${esc(o.title)}"></label>
<label>적용할 명령 (한 줄에 하나 · 설정 모드 진입과 저장은 자동)<textarea class="f mono" name="cm" rows="7" required spellcheck="false">${esc((o.cmds||[]).join('\n'))}</textarea></label>
<label>되돌림 명령 (선택)<textarea class="f mono" name="rb" rows="3" spellcheck="false">${esc((o.rollback||[]).join('\n'))}</textarea></label>
<label>확인 명령 (읽기 전용 · 선택)<textarea class="f mono" name="vf" rows="2" spellcheck="false">${esc((o.verify||[]).join('\n'))}</textarea></label></div>
<p class="hint" style="margin:0">보내면 변경 관리에 <b>승인 대기</b>로 올라가고, 관리자가 승인하면 사전 백업 → 적용 → 확인 → 사후 백업 순서로 실행됩니다. 이 화면에서 장비로 바로 보내지는 않습니다.</p>
<div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">변경 요청으로 보내기</button></div>`,
 async f=>{const L=s=>s.split('\n').map(x=>x.replace(/\s+$/,'')).filter(x=>x.trim());const cm=L(f.cm.value);if(!cm.length){toast('warn','명령 없음','적용할 명령을 한 줄 이상 쓰세요');return false}
  try{const c=await api('agent/change',{method:'POST',body:JSON.stringify({tid:S.cur,source:'topo-edit',title:f.ti.value.trim()||o.title,reason:o.reason||'토폴로지 편집 화면에서 요청',nodes:[n.id],cmds:cm,rollback:L(f.rb.value),verify:L(f.vf.value),risk:o.risk||'medium'})});
   toast('ok','변경 요청 생성',`${c.title} — 변경 관리에서 승인하세요`,[['변경 관리 열기',()=>go('changes')]]);return true}catch(e){toast('crit','실패',e.message);return false}})}

async function ifPush(n,name){const t=T(),x=(n.ifs||[]).find(y=>y.name===name)||{name};
 dialog(`<h3>장비에 반영 · ${esc(n.name)} ${esc(name)}</h3><div class="form">
<label>설명<input class="f" name="ds" maxlength="80" value="${esc(x.desc||'')}"></label>
<label>IP / 접두사<input class="f" name="ad" value="${esc(x.addr||'')}" placeholder="10.1.1.1/30"></label>
<label>상태<select class="f" name="up"><option value="">바꾸지 않음</option><option value="1">사용 (no shutdown)</option><option value="0">중지 (shutdown)</option></select></label></div>
<p class="hint" style="margin:0">이 값으로 그 장비 계열에 맞는 명령을 만들어 보여 드립니다. 다음 화면에서 고칠 수 있습니다.</p>
<div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">명령 만들기</button></div>`,
 async f=>{try{const r=await api('topo/ifcmd',{method:'POST',body:JSON.stringify({tid:S.cur,node:n.id,name,desc:f.ds.value,addr:f.ad.value,up:f.up.value===''?null:f.up.value==='1'})});
  setTimeout(()=>chgDlg(n,{head:'인터페이스 설정',title:`${n.name} ${name} 설정`,cmds:r.cmds,rollback:r.rollback,verify:r.verify,level:r.level,note:r.note,reason:`토폴로지 편집 · ${n.name} ${name} 인터페이스 설정 (${r.family})`}),0);return true}
  catch(e){toast('warn','명령을 만들지 못했습니다',/not found|404|관리 대상/.test(e.message)?'새 장비는 먼저 토폴로지를 저장해야 합니다. '+e.message:e.message);return false}})}

/* ---- 링크를 만든 직후: 양쪽 포트 고르기 ---- */
function linkPortsDlg(i){const t=T(),l=t.links[i];if(!l)return;const a=node(l.a),b=node(l.b);if(!a||!b)return;
 const pick=(n,nm,v)=>`<label>${esc(n.name)} 포트<input class="f" name="${nm}" list="lp_${nm}" value="${esc(v||'')}" placeholder="목록에서 고르거나 새로 입력"><datalist id="lp_${nm}">${ifNames(t,n).filter(x=>!ifUsed(t,n)[x]).map(x=>`<option value="${esc(x)}">`).join('')}</datalist></label>`;
 dialog(`<h3>링크 포트 · ${esc(a.name)} ↔ ${esc(b.name)}</h3><div class="two">${pick(a,'pa',l.a_if)}${pick(b,'pb',l.b_if)}</div>
<p class="hint" style="margin:0">없는 이름을 쓰면 그 장비의 인터페이스로 자동 등록됩니다. 비워 두고 나중에 지정해도 됩니다.</p>
<div class="acts"><button class="btn" type="button" data-cancel>나중에</button><button class="btn pri">적용</button></div>`,
 f=>{const va=normIf(a,f.pa.value),vb=normIf(b,f.pb.value);for(const [v,n] of[[va,a],[vb,b]])if(v&&!IF_OK.test(v)){toast('warn','포트 이름',`${n.name}: 영문으로 시작하고 영문 · 숫자 · / . _ : - 만`);return false}
  const dup=(n,v,end)=>v&&t.links.some((m,j)=>j!==i&&((m.a===n.id&&m.a_if===v)||(m.b===n.id&&m.b_if===v)));
  if(dup(a,va)||dup(b,vb)){toast('warn','이미 연결된 포트',`${dup(a,va)?a.name+' '+va:b.name+' '+vb} 는 다른 링크에서 쓰는 중입니다`);return false}
  pushUndo();if(va){l.a_if=va;ifRegister(a,va)}else delete l.a_if;if(vb){l.b_if=vb;ifRegister(b,vb)}else delete l.b_if;render();renderEditSide();return true})}

/* ---- 클릭 · 변경 처리 ---- */
side.addEventListener('click',e=>{if(!S.edit||S.ctx==='sim')return;const b=e.target.closest('button');if(!b)return;const t=T(),n=S.sel.size===1?node([...S.sel][0]):null;if(!n)return;
 if('ifadd' in b.dataset)ifDlg(n,null);
 else if(b.dataset.ifedit){const nm=b.dataset.ifedit;ifDlg(n,(n.ifs||[]).find(x=>x.name===nm)||{name:nm})}
 else if(b.dataset.ifdel){const nm=b.dataset.ifdel,u=ifUsed(t,n)[nm];
  const go=()=>{pushUndo();n.ifs=(n.ifs||[]).filter(x=>x.name!==nm);for(const l of t.links){if(l.a===n.id&&l.a_if===nm)delete l.a_if;if(l.b===n.id&&l.b_if===nm)delete l.b_if}if(!n.ifs.length)delete n.ifs;render();renderEditSide()};
  u?confirmDlg('인터페이스 삭제',`${nm} 는 ${u.join(', ')} 와(과) 연결돼 있습니다. 삭제하면 그 링크의 포트 이름이 비워집니다 (링크는 남음). 장비의 실제 설정은 바뀌지 않습니다.`,'삭제',go):go()}
 else if(b.dataset.ifpush)ifPush(n,b.dataset.ifpush);
 else if('cmdpush' in b.dataset)chgDlg(n,{head:'명령 보내기',title:`${n.name} 설정 변경`,cmds:[],rollback:[],verify:[],risk:'medium',reason:'토폴로지 편집 화면에서 직접 입력한 명령'})});
side.addEventListener('change',e=>{if(!S.edit)return;const t=T();if(S.selL==null)return;const l=t.links[S.selL];if(!l)return;
 if(e.target.id==='pAif'&&l.a_if)ifRegister(node(l.a),l.a_if);if(e.target.id==='pBif'&&l.b_if)ifRegister(node(l.b),l.b_if)});
