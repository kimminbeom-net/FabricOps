/* FabricOps · 장애 학습 · 재생 평가 · 장애 주입 (AI 운영 > 자체 AI 의 하위 탭)
   합성 로그는 시스코 로그 형식을 본떠 만든 것이며 실제 장비에서 수집한 것이 아님. 랩 노드에만 장애 주입 */
'use strict';
const TR={cat:null,gen:null,rep:null,runs:null,plan:null,sel:{},msg:'',busy:false,poll:0,
 g:{lines:70000,difficulty:0.5,seed:1,days:45,hosts:24},
 r:{source:'generated',mode:'frozen',thr:0.6,window_min:30,min_support:2,seed:101,lines:70000,difficulty:0.5,sweep:true}};
const trB=()=>$('#bBody');
const trPct=x=>(Math.round((x||0)*1000)/10)+'%';
async function bTrain(){
 const b=trB();
 try{TR.cat=await api('train/catalog');if(can('console'))TR.runs=await api('train/runs').catch(()=>null)}catch(e){b.innerHTML=`<p class="err">${esc(e.message)}</p>`;return}
 const C=TR.cat,g=TR.g,adm=can('settings'),lab=!!T()?.eve,R=TR.gen;
 b.innerHTML=`<div class="card"><h2 style="margin-top:0">장애 시나리오 ${C.total}개 · 합성 학습</h2>
 <p class="mute" style="font-size:13px;margin:0 0 8px">${Object.entries(C.categories).map(([k,v])=>`<span class="chip">${esc(k)} ${v}</span>`).join(' ')}</p>
 <p class="mute" style="font-size:12.5px;margin:0 0 10px">⚠ ${esc(C.note)}. 합성 학습은 <b>실제 로그의 ${Math.round((C.synthetic_weight||0.5)*100)}% 비중</b>으로만 반영되고, 화면에 <span class="chip est">합성</span> 으로 구분됩니다. 실제 장애가 쌓이면 실제 쪽이 우선합니다.</p>
 <div class="form" style="grid-template-columns:repeat(5,minmax(0,1fr));align-items:end">
 <label>로그 줄 수<select class="f" id="trL">${[10000,30000,70000,150000,300000].map(v=>`<option value="${v}" ${g.lines===v?'selected':''}>${v.toLocaleString()}줄</option>`).join('')}</select></label>
 <label>기간(일)<input class="f" type="number" id="trD" min="1" max="365" value="${g.days}"></label>
 <label>장비 수<input class="f" type="number" id="trH" min="2" max="200" value="${g.hosts}"></label>
 <label>어려움 (0~1)<input class="f" type="number" id="trDf" min="0" max="1" step="0.1" value="${g.difficulty}"></label>
 <label>seed (바꾸면 다른 상황)<input class="f" type="number" id="trS" min="0" value="${g.seed}"></label></div>
 <div class="acts" style="justify-content:flex-start;margin-top:10px;flex-wrap:wrap"><button class="btn" type="button" id="trPrev">미리보기</button>
 ${can('console')?`<button class="btn pri" type="button" id="trLearn" ${TR.busy?'disabled':''}>${TR.busy?'학습 중…':'이 조건으로 학습시키기'}</button><button class="btn" type="button" id="trMany" title="seed 를 바꿔 가며 여러 번 학습">seed 5개 연속 학습</button>`:''}
 ${adm?`<button class="btn" type="button" id="trClr">합성 학습만 지우기</button>`:''}</div>
 ${R?`<div class="card" style="margin-top:12px;padding:10px"><b>${esc(R.title||'결과')}</b><div style="font-size:13px;margin-top:4px">${R.html}</div></div>`:''}</div>
 <div class="card"><h2 style="margin-top:0">랩 장애 주입 <span class="chip warn">랩 전용</span></h2>${trInj(adm,lab)}</div>`}
function trInj(adm,lab){
 if(!adm)return'<p class="mute">관리자만 쓸 수 있습니다.</p>';
 if(!lab)return'<p class="mute">지금 토폴로지는 PNET/EVE 랩이 아닙니다. 실장비 토폴로지에는 장애를 낼 수 없게 막혀 있습니다. 랩을 가져온 토폴로지에서 열어 주세요.</p>';
 const ns=(T().nodes||[]).filter(n=>n.eve&&n.mgmt),sel=TR.sel,P=TR.plan,runs=(TR.runs?.runs||[]).slice(0,8),camp=TR.runs?.campaign;
 if(!ns.length)return'<p class="mute">관리 접속(콘솔)이 설정된 랩 노드가 없습니다.</p>';
 if(!sel.node||!ns.find(n=>n.id===sel.node))sel.node=ns[0].id;
 return`<p class="mute" style="font-size:12.5px;margin:0 0 8px">랩 노드에 <b>실제로 장애 명령</b>(예: 인터페이스 shutdown)을 넣고, 정해진 시간 뒤 <b>원복 명령</b>을 넣습니다. <code>write memory</code> 는 하지 않아 재부팅하면 원래대로 돌아옵니다. 그때 들어온 로그 · 알람에 시나리오 이름과 원인 · 조치 정답을 붙여 사례로 저장합니다. 노드에서 FabricOps 로 syslog 가 오도록 설정돼 있어야 합니다 (<a href="#" id="trHelp">설정 예시</a>).</p>
 <div class="form" style="grid-template-columns:minmax(0,1fr) auto;align-items:end"><label>노드<select class="f" id="trN">${ns.map(n=>`<option value="${esc(n.id)}" ${n.id===sel.node?'selected':''}>${esc(n.name)}</option>`).join('')}</select></label>
 <button class="btn" type="button" id="trPlan">값 찾기 (읽기 명령만)</button></div>
 ${P&&P.node===ns.find(n=>n.id===sel.node)?.name?`<p class="mute" style="font-size:12.5px;margin:8px 0">${esc(P.warning)}</p>
 <div class="scroll"><table><thead><tr><th style="width:30px"></th><th>시나리오</th><th>필요한 값 (고쳐 쓸 수 있음)</th><th style="width:80px">상태</th></tr></thead><tbody>
 ${P.scenarios.map(s=>`<tr><td><input type="checkbox" data-trs="${esc(s.scn)}" ${sel['c_'+s.scn]?'checked':''} ${s.ready?'':'disabled'}></td><td><b>${esc(s.name)}</b></td>
 <td>${s.need.map(k=>`<label style="margin-right:8px">${k} <input class="f mono" style="width:130px" data-trp="${esc(s.scn)}|${k}" value="${esc((sel['p_'+s.scn]||{})[k]??s.suggest[k]??'')}" list="trdl_${k}"></label>`).join('')}</td>
 <td>${s.ready?'<span class="chip ok">가능</span>':'<span class="chip">값 없음</span>'}</td></tr>`).join('')}</tbody></table></div>
 ${Object.keys(P.candidates).map(k=>`<datalist id="trdl_${k}">${P.candidates[k].map(v=>`<option value="${esc(v)}">`).join('')}</datalist>`).join('')}
 <div class="form" style="grid-template-columns:repeat(3,minmax(0,1fr));align-items:end;margin-top:8px"><label>반복 횟수<input class="f" type="number" id="trRn" min="1" max="10" value="${sel.rounds||1}"></label><label>시나리오 사이 쉬는 시간(초)<input class="f" type="number" id="trGp" min="30" max="1800" value="${sel.gap||120}"></label>
 <label>확인 문구 (LAB 입력)<input class="f mono" id="trCf" autocomplete="off" placeholder="LAB"></label></div>
 <div class="acts" style="justify-content:flex-start;margin-top:8px"><button class="btn pri" type="button" id="trGo" ${camp&&camp.state==='running'?'disabled':''}>선택한 시나리오 주입 시작</button>${camp&&camp.state==='running'?`<button class="btn" type="button" id="trStop">중지 (진행 중인 건 원복까지)</button>`:''}</div>`:''}
 ${camp?`<p class="mute" style="font-size:12.5px;margin-top:8px">캠페인 ${esc(camp.state==='running'?'진행 중':camp.state)} · ${camp.done}/${camp.total}</p>`:''}
 ${runs.length?`<div class="scroll" style="margin-top:8px"><table><thead><tr><th style="width:120px">시각</th><th>노드 · 시나리오</th><th style="width:130px">결과</th></tr></thead><tbody>${runs.map(r=>`<tr><td class="mute">${esc(new Date(r.start*1000).toLocaleString())}</td><td><b>${esc(r.name)}</b> · ${esc(r.scn)}${r.hint?`<div class="mute" style="font-size:12px">${esc(r.hint)}</div>`:''}${r.recover_error?`<div class="err" style="font-size:12px">원복 실패: ${esc(r.recover_error)} → 장비에서 직접 확인하세요</div>`:''}</td>
 <td><span class="chip ${r.status==='done'?'ok':r.status==='running'?'warn':r.status==='no_signal'?'warn':'bad'}">${({done:'정답표 저장',running:'주입 중',no_signal:'로그 안 옴',recover_failed:'원복 실패',error:'오류'})[r.status]||esc(r.status)}</span></td></tr>`).join('')}</tbody></table></div>`:''}`}
/* ---------- 재생 평가 ---------- */
async function bReplay(){
 const b=trB(),r=TR.r,R=TR.rep;
 b.innerHTML=`<div class="card"><h2 style="margin-top:0">재생 평가 — 과거 로그를 시간 순서대로 다시 흘려 봅니다</h2>
 <p class="mute" style="font-size:12.5px;margin:0 0 8px">각 장애 <b>이전</b>에 경고가 났는지(적중), 몇 분 전에 났는지(선행 시간), 장애 없이 난 경고가 몇 번인지(헛경보)를 셉니다. <b>cold</b>=백지에서 시간순으로 배우며 평가 · <b>frozen</b>=지금까지 학습한 모델로 처음 보는 데이터를 시험(가장 정직한 값) · <b>warm</b>=지금 모델에서 시작해 계속 배우며 평가.</p>
 <div class="form" style="grid-template-columns:repeat(4,minmax(0,1fr));align-items:end">
 <label>데이터<select class="f" id="rpSrc">${[['generated','합성 로그 (정답표 있음)'],['timeline','기록된 실제 syslog'],['text','붙여넣기 · 파일']].map(([k,v])=>`<option value="${k}" ${r.source===k?'selected':''}>${v}</option>`).join('')}</select></label>
 <label>방식<select class="f" id="rpMode">${['frozen','cold','warm'].map(k=>`<option ${r.mode===k?'selected':''}>${k}</option>`).join('')}</select></label>
 <label>경고 기준 (확률)<input class="f" type="number" id="rpThr" min="0.05" max="0.99" step="0.05" value="${r.thr}"></label>
 <label>창 (분)<input class="f" type="number" id="rpWin" min="5" max="240" value="${r.window_min}"></label></div>
 <div class="form" style="grid-template-columns:repeat(4,minmax(0,1fr));align-items:end;margin-top:8px" id="rpGen" ${r.source==='generated'?'':'hidden'}>
 <label>seed (학습과 다르게!)<input class="f" type="number" id="rpSeed" min="0" value="${r.seed}"></label><label>줄 수<select class="f" id="rpLines">${[10000,30000,70000,150000].map(v=>`<option value="${v}" ${r.lines===v?'selected':''}>${v.toLocaleString()}</option>`).join('')}</select></label>
 <label>어려움 (0~1)<input class="f" type="number" id="rpDf" min="0" max="1" step="0.1" value="${r.difficulty}"></label><label><input type="checkbox" id="rpSw" ${r.sweep?'checked':''}> 기준값 훑어보기</label></div>
 <div id="rpTxt" ${r.source==='text'?'':'hidden'} style="margin-top:8px"><label>로그 파일 (30MB 까지)<input class="f" type="file" id="rpFile" accept=".log,.txt,text/plain"></label><span class="mute" id="rpFileSt">${r.text?'파일 읽음':''}</span></div>
 <div class="acts" style="justify-content:flex-start;margin-top:10px"><button class="btn pri" type="button" id="rpRun" ${TR.busy?'disabled':''}>${TR.busy?'평가 중…':'평가 실행'}</button></div></div>
 ${R?trRep(R):''}`}
function trRep(R){
 const Q=R.curve||[];
 return`<div class="card"><div class="kpis" style="grid-template-columns:repeat(5,minmax(0,1fr))">
 <div class="kpi"><small>적중률</small><strong>${trPct(R.rate)}</strong><em>장애 ${R.incidents} 중 ${R.detected}건 사전 경고</em></div>
 <div class="kpi"><small>선행 시간(중앙값)</small><strong>${R.lead_median_min??'-'}분</strong><em>장애 몇 분 전에 경고</em></div>
 <div class="kpi"><small>헛경보</small><strong>${R.false_warn}</strong><em>하루 ${R.false_per_day}건 · 경고 ${R.warnings}건 중</em></div>
 <div class="kpi"><small>정밀도</small><strong>${trPct(R.precision)}</strong><em>경고가 실제 장애로 이어진 비율</em></div>
 <div class="kpi"><small>방식</small><strong>${esc(R.params?.mode||'')}</strong><em>기준 ${R.params?.thr} · 창 ${R.params?.window_min}분</em></div></div>
 <p class="mute" style="font-size:12.5px;margin:8px 0">${esc(R.info?.truth||'')}${R.caveat?` · <b>${esc(R.caveat)}</b>`:''}</p>
 ${Q.length&&R.params?.mode!=='frozen'?`<p style="font-size:12.5px;margin:6px 0">학습 곡선(시간 4등분 적중률): ${Q.map(q=>`<span class="chip">${trPct(q.rate)}</span>`).join(' → ')} <span class="mute">${R.params?.mode==='cold'?'뒤로 갈수록 오르면 배우고 있다는 뜻':''}</span></p>`:''}
 ${R.sweep?`<h3 style="margin:10px 0 4px">경고 기준을 바꾸면 (적중 ↔ 헛경보 맞바꿈)</h3><table><thead><tr><th>기준</th><th>적중률</th><th>정밀도</th><th>헛경보/일</th><th>선행(분)</th></tr></thead><tbody>${R.sweep.map(s=>`<tr><td>${s.thr}</td><td>${trPct(s.rate)}</td><td>${trPct(s.precision)}</td><td>${s.false_per_day}</td><td>${s.lead_median_min??'-'}</td></tr>`).join('')}</tbody></table>`:''}
 ${(R.by_scn||[]).length?`<h3 style="margin:10px 0 4px">시나리오별</h3><div class="scroll" style="max-height:300px"><table><thead><tr><th>시나리오</th><th style="width:70px">장애 수</th><th style="width:90px">적중률</th></tr></thead><tbody>${R.by_scn.map(s=>`<tr><td>${esc(s.name||s.scn)}</td><td>${s.n}</td><td><span class="chip ${s.rate>=0.5?'ok':s.rate>0?'warn':'bad'}">${trPct(s.rate)}</span></td></tr>`).join('')}</tbody></table></div>`:''}
 ${(R.missed||[]).length?`<h3 style="margin:10px 0 4px">놓친 장애 (일부)</h3><div class="scroll" style="max-height:200px"><table><tbody>${R.missed.map(m=>`<tr><td class="mute" style="width:120px">${esc(new Date(m.t*1000).toLocaleString())}</td><td>${esc(m.host)}</td><td><code>${esc(m.tpl)}</code> <span class="mute">직전 징후 ${m.n_pre}개</span></td></tr>`).join('')}</tbody></table></div>`:''}</div>`}
/* ---------- 이벤트 ---------- */
function trGetG(){TR.g={lines:+$('#trL').value,days:+$('#trD').value,hosts:+$('#trH').value,difficulty:+$('#trDf').value,seed:+$('#trS').value};return TR.g}
function trGetP(){const P={};document.querySelectorAll('[data-trp]').forEach(i=>{const[s,k]=i.dataset.trp.split('|');(P[s]=P[s]||{})[k]=i.value.trim()});return P}
async function trClick(e){
 const t=e.target.closest('button,a,input[data-trs]');if(!t||!trB()?.contains(t))return;
 const id=t.id;
 if(id==='trPrev'){const g=trGetG();try{const r=await api('train/generate',{method:'POST',body:JSON.stringify({...g,mode:'preview'})});
  TR.gen={title:'미리보기',html:`${r.lines.toLocaleString()}줄 · 장애 ${r.incidents}건 · 시나리오 ${r.scenarios}개<pre style="max-height:180px;overflow:auto;font-size:11.5px;margin:6px 0">${esc(r.sample.slice(0,14).join('\n'))}</pre>`};bTrain()}catch(err){toast('crit','미리보기 실패',err.message)}return}
 if(id==='trLearn'||id==='trMany'){const g=trGetG(),seeds=id==='trMany'?[0,1,2,3,4].map(i=>g.seed+i):[g.seed];TR.busy=true;bTrain();let tot=0,inc=0,fail='';
  for(const s of seeds){try{const r=await api('train/generate',{method:'POST',body:JSON.stringify({...g,seed:s,mode:'learn'})});tot+=r.lines;inc+=r.learned.incidents}catch(err){fail=err.message;break}}
  TR.busy=false;TR.gen={title:fail?'일부만 학습':'학습 완료',html:`${tot.toLocaleString()}줄 · 장애 사례 ${inc}건을 합성으로 학습했습니다. <span class="chip est">합성</span>${fail?`<div class="err">${esc(fail)}</div>`:''}<div class="mute" style="margin-top:4px">'재생 평가'에서 방식 frozen · seed 를 다르게 해서 처음 보는 데이터로 시험해 보세요.</div>`};
  toast(fail?'warn':'ok',fail?'일부만 학습':'합성 학습 완료',fail||`${inc}건`);AG.bst=null;bTrain();return}
 if(id==='trClr'){confirmDlg('합성 학습 지우기','합성으로 학습한 사례 · 징후 통계만 지웁니다. 실제 로그와 실시간 학습은 그대로 둡니다.','지우기',async()=>{try{await api('brain/reset',{method:'POST',body:JSON.stringify({what:'synthetic'})});toast('ok','삭제','합성 학습을 지웠습니다');TR.gen=null;bTrain()}catch(err){toast('crit','실패',err.message)}});return}
 if(id==='trHelp'){e.preventDefault();try{const h=await api('train/syslog-help');dialog(`<h3>노드 syslog 설정 (시스코)</h3><pre style="font-size:12.5px">${esc(h.cisco.join('\n'))}</pre><p class="mute" style="font-size:12.5px">${esc(h.note)}</p><div class="acts"><button class="btn" type="button" data-cancel>닫기</button></div>`)}catch(err){toast('crit','실패',err.message)}return}
 if(id==='trPlan'){TR.sel.node=$('#trN').value;t.disabled=true;t.textContent='찾는 중…';try{TR.plan=await api('train/inject/plan',{method:'POST',body:JSON.stringify({tid:S.cur,node:TR.sel.node})})}catch(err){toast('crit','값 찾기 실패',err.message)}bTrain();return}
 if(id==='trStop'){await api('train/stop',{method:'POST',body:'{}'}).catch(()=>{});toast('ok','중지 요청','진행 중인 건은 원복까지 마치고 멈춥니다');return}
 if(id==='trGo'){const P=trGetP(),items=[];document.querySelectorAll('[data-trs]:checked').forEach(c=>items.push({node:$('#trN').value,scn:c.dataset.trs,params:P[c.dataset.trs]||{}}));
  if(!items.length){toast('warn','선택 없음','주입할 시나리오를 고르세요');return}
  const rounds=+$('#trRn').value||1,gap=+$('#trGp').value||120,cf=$('#trCf').value.trim();
  if(cf!=='LAB'){toast('warn','확인 필요','확인 문구 칸에 LAB 을 입력하세요');return}
  try{const r=await api('train/campaign',{method:'POST',body:JSON.stringify({tid:S.cur,items,rounds,gap_s:gap,confirm:'LAB'})});toast('ok','주입 시작',`${r.total}건 순서대로 진행합니다`);TR.sel.rounds=rounds;TR.sel.gap=gap;trPoll();bTrain()}catch(err){toast('crit','시작 안 됨',err.message)}return}
 if(id==='rpRun'){const r=TR.r;r.source=$('#rpSrc').value;r.mode=$('#rpMode').value;r.thr=+$('#rpThr').value;r.window_min=+$('#rpWin').value;r.seed=+$('#rpSeed').value;r.lines=+$('#rpLines').value;r.difficulty=+$('#rpDf').value;r.sweep=$('#rpSw').checked;
  if(r.source==='text'&&!r.text){toast('warn','파일 없음','로그 파일을 고르세요');return}
  TR.busy=true;bReplay();try{TR.rep=await api('train/replay',{method:'POST',body:JSON.stringify(r)})}catch(err){toast('crit','평가 실패',err.message)}TR.busy=false;bReplay();return}
}
function trPoll(){clearTimeout(TR.poll);TR.poll=setTimeout(async()=>{if(location.hash!=='#agent'||AG.tab!=='brain'||AG.bsub!=='train')return;try{TR.runs=await api('train/runs');if(AG.bsub==='train')bTrain();if(TR.runs.campaign?.state==='running')trPoll()}catch(e){}},8000)}
document.addEventListener('click',trClick);
document.addEventListener('change',e=>{const t=e.target;
 if(t.id==='rpSrc'){TR.r.source=t.value;$('#rpGen').hidden=t.value!=='generated';$('#rpTxt').hidden=t.value!=='text'}
 else if(t.id==='rpFile'){const f=t.files[0];if(!f)return;if(f.size>30e6){toast('warn','파일이 큼','30MB 까지');return}const rd=new FileReader();rd.onload=()=>{TR.r.text=rd.result;$('#rpFileSt').textContent='파일 읽음'};rd.readAsText(f)}
 else if(t.dataset?.trs){TR.sel['c_'+t.dataset.trs]=t.checked}
 else if(t.dataset?.trp){const[s,k]=t.dataset.trp.split('|');(TR.sel['p_'+s]=TR.sel['p_'+s]||{})[k]=t.value}
 else if(t.id==='trN'){TR.sel.node=t.value}});
/* ---------- SNMP 수집 ---------- */
const SN={st:null,sel:'',pf:{default:'cisco',profiles:[],warnings:[]}};
const snUp=s=>s==null?'-':s>=86400?Math.floor(s/86400)+'일 '+Math.floor(s%86400/3600)+'시간':Math.floor(s/3600)+'시간 '+Math.floor(s%3600/60)+'분';
const snT=()=>SN.st?.targets.find(t=>t.node===SN.sel);
function snAuth(v){const t=snT(),ver=v||t?.ver||'3',a=t?.v3||{},g='class="form" style="grid-template-columns:repeat(3,minmax(0,1fr));align-items:end;margin-top:8px"',ph=t?.ver===ver?'그대로 두려면 비워 두기':'';
 if(ver==='2')return `<div ${g}><label>커뮤니티 (저장한 뒤 다시 보여 주지 않음)<input class="f mono" type="password" id="snC" autocomplete="new-password" placeholder="${ph}"></label></div><p class="mute" style="font-size:12.5px;margin:6px 0 0">장비 설정: <code>snmp-server community &lt;문자열&gt; RO &lt;ACL&gt;</code> — ACL 로 이 PC 만 허용하세요.</p>`;
 return `<div ${g}><label>사용자<input class="f mono" id="snU" value="${esc(a.user||'')}" autocomplete="off" spellcheck="false"></label><label>인증 방식<select class="f" id="snAp">${o2({SHA:'SHA',SHA224:'SHA-224',SHA256:'SHA-256',SHA384:'SHA-384',SHA512:'SHA-512',MD5:'MD5','':'없음'},a.auth??'SHA')}</select></label><label>인증 비밀번호<input class="f mono" type="password" id="snAk" autocomplete="new-password" placeholder="${ph}"></label>
 <span></span><label>암호화 방식<select class="f" id="snPp">${o2({AES:'AES-128',AES192:'AES-192',AES256:'AES-256',DES:'DES','':'없음'},a.priv??'AES')}</select></label><label>암호화 비밀번호<input class="f mono" type="password" id="snPk" autocomplete="new-password" placeholder="${ph}"></label></div><p class="mute" style="font-size:12.5px;margin:6px 0 0">Cisco 설정: <code>snmp-server group MON v3 priv</code> · <code>snmp-server user &lt;사용자&gt; MON v3 auth sha &lt;비밀번호&gt; priv aes 128 &lt;비밀번호&gt;</code></p>`}
async function bSnmp(){
 const b=trB();try{SN.st=await api('snmp/status?tid='+encodeURIComponent(S.cur))}catch(e){b.innerHTML=`<p class="err">${esc(e.message)}</p>`;return}
 try{SN.pf=await api('snmp/profiles')}catch(e){}
 const st=SN.st,adm=can('settings'),ns=(T()?.nodes||[]).filter(n=>isM(n)),s=st.settings;if(!SN.sel||!ns.find(n=>n.id===SN.sel))SN.sel=ns[0]?.id||'';
 const nm=id=>T()?.nodes.find(n=>n.id===id)?.name||id;
 b.innerHTML=`<div class="card"><h2 style="margin-top:0">SNMP 수집 <span class="chip info">읽기 전용</span></h2>
 <p class="mute" style="font-size:12.5px;margin:0 0 8px">${esc(st.note)} CPU · 메모리 · 인터페이스 오류 · 트래픽을 ${s.interval_s}초마다 읽어 임계값을 넘으면 알람을 내고, 아직 알람 전인 <b>서서히 오르는 수치</b>는 자체 AI 의 징후 학습 로그에 넣습니다.</p>
 ${st.targets.length?`<div class="scroll"><table><thead><tr><th>장비</th><th>주소</th><th style="width:70px">CPU</th><th style="width:80px">메모리</th><th style="width:130px">가동 시간</th><th style="width:150px">상태</th><th style="width:90px"></th></tr></thead><tbody>${st.targets.map(x=>`<tr><td><b>${esc(nm(x.node))}</b><div class="mute" style="font-size:12px">${esc((x.descr||'').slice(0,60))}</div></td><td class="mono">${esc(x.host)}:${x.port} <span class="chip ${x.ver==='3'?'ok':''}">${x.ver==='3'?'v3':'v2c'}</span><div class="mute" style="font-size:11.5px;font-family:inherit">${esc((SN.pf.profiles.find(p=>p.name===x.profile)||{}).label||x.profile||'')}</div></td><td>${x.cpu!=null?x.cpu+'%':'-'}</td><td>${x.mem!=null?x.mem+'%':'-'}</td><td>${snUp(x.uptime_s)}</td>
 <td>${x.err?`<span class="chip bad" title="${esc(x.err)}">${esc(x.err.slice(0,22))}</span>`:x.last?`<span class="chip ok">수집 중</span> <span class="mute" style="font-size:12px">${esc(new Date(x.last*1000).toLocaleTimeString())}</span>`:'<span class="chip">대기</span>'}</td>
 <td>${adm?`<button class="btn sm" type="button" data-snd="${esc(x.node)}">삭제</button>`:''}</td></tr>`).join('')}</tbody></table></div>`:'<p class="mute">등록된 장비가 없습니다.</p>'}
 ${adm?`<h3 style="margin:14px 0 6px">장비 추가 · 수정</h3><div class="form" style="grid-template-columns:1.2fr 1.2fr .6fr 1.4fr 1fr;align-items:end"><label>장비<select class="f" id="snN">${ns.map(n=>`<option value="${esc(n.id)}" ${n.id===SN.sel?'selected':''}>${esc(n.name)}</option>`).join('')}</select></label>
 <label>SNMP 주소 (IP)<input class="f mono" id="snH" value="${esc(ns.find(n=>n.id===SN.sel)?.mgmt?.host||ns.find(n=>n.id===SN.sel)?.ip||'')}"></label><label>포트<input class="f" type="number" id="snP" value="161"></label>
 <label>장비 종류 (OID 프로필)<select class="f" id="snF">${SN.pf.profiles.map(p=>`<option value="${esc(p.name)}" ${p.name===(st.targets.find(x=>x.node===SN.sel)?.profile||SN.pf.default)?'selected':''}>${esc(p.label)}${p.custom?' *':''}</option>`).join('')}</select></label>
 <label>버전<select class="f" id="snV">${o2({3:'v3 (암호화)',2:'v2c'},snT()?.ver||'3')}</select></label></div><div id="snA">${snAuth()}</div>
 ${SN.pf.warnings.length?`<p class="mute" style="font-size:12px;margin:6px 0 0"><span class="chip bad">OID 설정 경고 ${SN.pf.warnings.length}건</span> ${esc(SN.pf.warnings.slice(0,2).join(' / '))}</p>`:''}
 <div class="acts" style="justify-content:flex-start;margin-top:8px"><button class="btn" type="button" id="snT">연결 시험</button><button class="btn pri" type="button" id="snS">저장</button><button class="btn" type="button" id="snPoll">지금 수집</button><span class="mute" id="snR" style="font-size:12.5px"></span></div>
 <h3 style="margin:14px 0 6px">임계값</h3><div class="form" style="grid-template-columns:repeat(4,minmax(0,1fr));align-items:end">
 ${[['interval_s','수집 주기(초)'],['cpu_elev','CPU 주의(%) · AI 징후'],['cpu_warn','CPU 알람(%)'],['mem_elev','메모리 주의(%)'],['mem_warn','메모리 알람(%)'],['err_elev','입력 오류 주의(/분)'],['err_warn','입력 오류 알람(/분)'],['util_warn','사용률 알람(%)']].map(([k,l])=>`<label>${l}<input class="f" type="number" data-sns="${k}" value="${s[k]}"></label>`).join('')}</div>
 <div class="acts" style="justify-content:flex-start;margin-top:8px"><button class="btn" type="button" id="snSet">임계값 저장</button></div>`:''}</div>`}
document.addEventListener('change',e=>{if(e.target.id==='snN'){SN.sel=e.target.value;const n=node(SN.sel);$('#snH').value=n?.mgmt?.host||n?.ip||'';const x=SN.st?.targets.find(t=>t.node===SN.sel);if($('#snF'))$('#snF').value=x?.profile||SN.pf.default;if($('#snV')){$('#snV').value=x?.ver||'3';$('#snA').innerHTML=snAuth()}}
 if(e.target.id==='snV')$('#snA').innerHTML=snAuth(e.target.value)});
document.addEventListener('click',async e=>{const t=e.target.closest('button');if(!t||!trB()?.contains(t))return;
 const body=()=>({tid:S.cur,node:$('#snN').value,host:$('#snH').value.trim(),port:+$('#snP').value||161,profile:$('#snF')?.value||'',ver:$('#snV').value,...($('#snV').value==='2'?{community:$('#snC').value}:{v3:{user:$('#snU').value.trim(),auth:$('#snAp').value,auth_key:$('#snAk').value,priv:$('#snPp').value,priv_key:$('#snPk').value}})});
 if(t.id==='snT'){$('#snR').textContent='시험 중…';try{const r=await api('snmp/test',{method:'POST',body:JSON.stringify(body())});$('#snR').textContent='✓ '+r.descr.slice(0,70)+' · 가동 '+snUp(r.uptime_s)}catch(err){$('#snR').textContent='';toast('crit','SNMP 시험 실패',err.message)}return}
 if(t.id==='snS'){try{await api('snmp/target',{method:'PUT',body:JSON.stringify(body())});toast('ok','저장','다음 수집부터 반영됩니다');bSnmp()}catch(err){toast('crit','저장 실패',err.message)}return}
 if(t.id==='snPoll'){t.disabled=true;try{await api('snmp/poll',{method:'POST',body:JSON.stringify({tid:S.cur})});toast('ok','수집','한 번 수집했습니다')}catch(err){toast('crit','실패',err.message)}bSnmp();return}
 if(t.id==='snSet'){const o={};document.querySelectorAll('[data-sns]').forEach(i=>o[i.dataset.sns]=+i.value);try{await api('snmp/settings',{method:'PUT',body:JSON.stringify(o)});toast('ok','저장','임계값을 저장했습니다')}catch(err){toast('crit','실패',err.message)}return}
 if(t.dataset.snd){confirmDlg('SNMP 대상 삭제','수집을 멈추고 저장된 SNMP 계정을 지웁니다.','삭제',async()=>{try{await api('snmp/target?tid='+encodeURIComponent(S.cur)+'&node='+encodeURIComponent(t.dataset.snd),{method:'DELETE'});bSnmp()}catch(err){toast('crit','실패',err.message)}})}});
