/* FabricOps · AI 운영 (AgenticOps): 자체 AI · 위험 점검 · 장애 가정 · AI 분석 · 읽기 명령 · 설정
   AI 는 읽기 도구만 쓰고, 설정 변경은 '제안' → 변경 관리(관리자 승인) → 실행 순서로만 장비에 들어감 */
'use strict';
const AG={tab:lsGet('fabricops.agTab','risk'),ins:null,cfg:null,jobs:[],job:null,poll:0,wsel:[],wlinks:[],wres:null,exec:{node:'',cmd:'show ip interface brief',out:null,busy:false},sev:'all',bsub:lsGet('fabricops.agBsub','now'),bst:null,bins:null,bcases:null,bq:'',bpb:null,bimp:null,ltest:null};
const SEVK={crit:['bad','심각'],warn:['warn','경고'],info:['info','정보']};
const KINDK={config:'설정 약점',spof:'단일 장애점',link:'링크 장애점',exposure:'외부 노출'};
function mdLite(s){const L=esc(s||'').split('\n');let h='',ul=false;
 for(const l of L){const t=l.replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/`([^`]+)`/g,'<code>$1</code>');
  if(/^\s*[-*] /.test(l)){if(!ul){h+='<ul>';ul=true}h+=`<li>${t.replace(/^\s*[-*] /,'')}</li>`;continue}
  if(ul){h+='</ul>';ul=false}
  if(/^#{1,4} /.test(l))h+=`<h4>${t.replace(/^#+ /,'')}</h4>`;else if(l.trim())h+=`<p>${t}</p>`}
 return h+(ul?'</ul>':'')}
async function renderAgent(){const el=$('#v-agent');if(S.mode!=='live'){el.innerHTML=`<div class="vh"><h2>AI 운영</h2></div>`+liveOnly('AI 운영');return}
 if(!AG.cfg){try{AG.cfg=await api('agent/config')}catch(e){AG.cfg={key_set:false}}}
 const C=AG.cfg,tabs={asst:'사내 AI',brain:'자체 AI 엔진',risk:'위험 점검',whatif:'장애 가정',ai:'AI 분석',exec:'읽기 명령',set:'설정'};
 el.innerHTML=`<div class="vh"><h2>AI 운영<small>장애 감지 → 원인 추론 → 예방 조치 제안. AI 는 읽기만 하고, 변경은 사람이 승인해야 실행됩니다</small></h2>${topoBar('ag')}
 ${agEngChip(C)}${C.auto?'<span class="chip info">자동 분석 켜짐</span>':''}</div>
 <div class="seg" style="margin-bottom:12px" id="agTabs">${Object.entries(tabs).map(([k,v])=>`<button type="button" data-agt="${k}" class="${AG.tab===k?'on':''}">${v}</button>`).join('')}</div><div id="agBody"><p class="mute">불러오는 중…</p></div>`;
 wireTopo(el,()=>{AG.ins=null;AG.wres=null;AG.job=null;renderAgent()});
 el.onclick=agClick;el.onchange=agChange;
 ({asst:agAsst,brain:agBrain,risk:agRisk,whatif:agWhat,ai:agAI,exec:agExec,set:agSet}[AG.tab]||agRisk)()}
function agEngChip(C){const a=C.active||'internal';
 if(a==='local')return `<span class="chip ok" title="사내 모델 서버 ${esc(C.local_url||'')}">로컬 모델 · ${esc(C.local_model||'')}</span>`;
 if(a==='anthropic')return `<span class="chip warn" title="외부 API 로 데이터가 나갑니다">Anthropic · ${esc(C.model||C.default_model||'')}</span>`;
 return `<span class="chip ok" title="그래픽카드 없이 CPU 만 · 데이터를 밖으로 보내지 않음">자체 AI 엔진 (외부 전송 없음)</span>`}
const agB=()=>$('#agBody');
const agT=t=>{const d=new Date(t);return isNaN(d)?String(t||''):`${d.getMonth()+1}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`};

/* ---------- 위험 점검 ---------- */
async function agRisk(force){const b=agB();if(!AG.ins||force||AG.ins.tid!==S.cur){b.innerHTML='<p class="mute">점검 중…</p>';try{AG.ins=await api('agent/inspect/'+encodeURIComponent(S.cur))}catch(e){b.innerHTML=`<p class="err">${esc(e.message)}</p>`;return}}
 const R=AG.ins,F=R.findings.filter(f=>AG.sev==='all'||f.sev===AG.sev),nm=id=>mnode(id)?.name||id;
 b.innerHTML=`<div class="kpis kp4"><div class="kpi"><small>심각</small><strong class="${R.counts.crit?'bad':''}">${R.counts.crit}</strong></div><div class="kpi"><small>경고</small><strong>${R.counts.warn}</strong></div><div class="kpi"><small>단일 장애점</small><strong>${R.spof.length}</strong><em>장비 · 링크 ${R.link_spof.length}</em></div><div class="kpi"><small>설정 미수집</small><strong>${R.no_backup.length}</strong><em>설정 점검 제외</em></div></div>
 <div class="acts" style="justify-content:flex-start;margin:0 0 10px;flex-wrap:wrap"><button class="btn" type="button" id="agRe">다시 점검</button>${can('console')?`<button class="btn" type="button" id="agCol" title="show running-config 만 실행해 설정을 받아 둡니다">설정 수집 (읽기 명령)</button>`:''}${can('console')?`<button class="btn pri" type="button" id="agAsk">이 결과로 AI 분석</button>`:''}
 <span class="sp"></span><select class="f" style="width:auto" id="agSev">${o2({all:'전체 등급',crit:'심각',warn:'경고',info:'정보'},AG.sev)}</select></div>
 <p class="mute" style="font-size:12.5px;margin:0 0 8px">기준 장비 <b>${esc(R.root||'-')}</b>${R.mgmt_excluded.length?` · 관리망 ${esc(R.mgmt_excluded.join(', '))} 은 장애 분석에서 제외`:''}${R.down.length?` · 지금 장애: <b class="bad">${esc(R.down.join(', '))}</b>`:''}${R.no_backup.length?` · 설정 없는 장비 ${R.no_backup.length}대는 '설정 수집' 후 점검됩니다`:''}</p>
 <div class="card" style="padding:0"><div class="scroll"><table><thead><tr><th style="width:70px">등급</th><th style="width:96px">종류</th><th>내용</th><th style="width:150px">조치</th></tr></thead><tbody>
 ${F.length?F.map(f=>`<tr><td><span class="chip ${SEVK[f.sev]?.[0]||''}">${SEVK[f.sev]?.[1]||f.sev}</span></td><td class="mute">${KINDK[f.kind]||f.kind}</td><td><b>${esc(f.title)}</b>${f.detail?`<div class="mute" style="font-size:12.5px">${esc(f.detail)}</div>`:''}${f.advice?`<div style="font-size:12.5px">권장: ${esc(f.advice)}</div>`:''}</td>
  <td>${f.fix?`<button class="btn sm" type="button" data-fix="${esc(f.id)}">조치안 보기</button>`:''}${f.kind==='spof'||f.kind==='link'?`<button class="btn sm" type="button" data-wf="${esc(f.nodes[0])}">장애 가정</button>`:''}</td></tr>`).join(''):'<tr><td colspan="4" class="mute">항목이 없습니다</td></tr>'}</tbody></table></div></div>`}
function fixDlg(f){const x=f.fix;dialog(`<h3>조치안 · ${esc(f.title)}</h3><p class="mute" style="font-size:13px;margin:0 0 6px">점검 엔진의 기본 조치안입니다. 보내면 변경 관리에 <b>승인 대기</b>로 올라가고, 관리자가 승인해야 실행됩니다. 실행 전후 설정 백업이 자동으로 남습니다.</p>
 ${x.level==='syntax'?'<p class="warn" style="font-size:13px">⚠ 문법 검토만 · 이 벤더의 조치안은 공식 문서 기준으로 쓴 것이고 실제 장비에서는 확인하지 못했습니다. 승인 전에 장비 문서와 비교하고, 가능하면 랩 장비에서 먼저 실행해 보세요.</p>':''}${x.note?`<p class="warn" style="font-size:13px">⚠ ${esc(x.note)}</p>`:''}<small class="mute">적용 (configure terminal · end · write memory 는 자동)</small><pre class="pre">${esc(x.cmds.join('\n'))}</pre><small class="mute">되돌리기</small><pre class="pre">${esc(x.rollback.join('\n'))}</pre><small class="mute">확인</small><pre class="pre">${esc(x.verify.join('\n'))}</pre>
 <div class="acts"><button class="btn" type="button" data-cancel>닫기</button>${can('console')?'<button class="btn pri">변경 요청으로 보내기</button>':''}</div>`,
 ()=>{api('agent/change',{method:'POST',body:JSON.stringify({tid:S.cur,title:f.title,reason:(f.detail||'')+(x.note?'\n주의: '+x.note:'')+(x.level==='syntax'?'\n※ 문법 검토만 · 실제 장비에서 확인 안 된 조치안':''),nodes:f.nodes.slice(0,1),cmds:x.cmds,rollback:x.rollback,verify:x.verify,risk:x.note?'high':'medium'})})
  .then(c=>toast('ok','변경 요청 생성',`${c.title} — 변경 관리에서 승인하세요`,[['변경 관리 열기',()=>go('changes')]])).catch(e=>toast('crit','실패',e.message));return true})}

/* ---------- 장애 가정 ---------- */
async function agWhat(){const b=agB(),ns=(MT()?.nodes||[]).filter(isM);
 b.innerHTML=`<div class="two"><div class="card"><h2 style="margin-top:0">죽었다고 가정할 장비</h2><p class="mute" style="font-size:12.5px;margin:0 0 6px">관리망(MGMT) 브리지는 빼고, 데이터 경로만으로 계산합니다. 설정(라우팅 · STP)까지 따지려면 시뮬레이션 랩을 쓰세요.</p>
 <div style="max-height:360px;overflow:auto">${ns.map(n=>`<label style="display:flex;gap:6px;align-items:center;padding:3px 0"><input type="checkbox" data-wn="${esc(n.id)}" ${AG.wsel.includes(n.id)?'checked':''}>${esc(n.name)} <span class="mute" style="font-size:12px">${esc(n.type||'')}</span></label>`).join('')}</div>
 <div class="acts" style="justify-content:flex-start"><button class="btn pri" type="button" id="agWRun">영향 계산</button><button class="btn" type="button" id="agWClr">선택 해제</button></div></div>
 <div class="card"><h2 style="margin-top:0">결과</h2><div id="agWOut">${agWOut()}</div></div></div>`}
function agWOut(){const r=AG.wres;if(!r)return'<p class="mute">왼쪽에서 장비를 고르고 영향 계산을 누르세요</p>';
 return `<p>가정한 장애: <b>${esc(r.down.join(', ')||'-')}</b></p>${r.lost_names.length?`<p class="bad"><b>${r.lost_names.length}대</b>가 기준 장비에서 끊깁니다</p><ul>${r.lost_names.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<p class="ok"><b>끊기는 장비 없음</b> — 다른 경로로 우회됩니다 (토폴로지 기준)</p>'}`}

/* ---------- AI 분석 ---------- */
async function agAI(){const b=agB();try{AG.jobs=await api('agent/jobs?tid='+encodeURIComponent(S.cur))}catch(e){AG.jobs=[]}
 const al=(S.alarms||[]).filter(a=>!a.cleared&&a.sev!=='ok'&&a.sev!=='info').slice(0,30);
 b.innerHTML=`<div class="card" style="margin-bottom:12px"><div class="form" style="grid-template-columns:minmax(0,1fr) minmax(0,2fr) auto;align-items:end">
 <label>대상 알람<select class="f" id="agEv"><option value="">(없음 · 예방 점검)</option>${al.map(a=>`<option value="${esc(a.id)}">[${esc(a.sev)}] ${esc(a.node||a.name||'')} · ${esc((a.msg||'').slice(0,60))}</option>`).join('')}</select></label>
 <label>질문 (선택)<input class="f" id="agQ" placeholder="예: HQ-EDGE2 외부 구간이 공격에 약한 곳이 있는지 봐줘" maxlength="2000"></label>
 ${can('console')?'<button class="btn pri" type="button" id="agRun">분석 시작</button>':'<span class="mute">운영자 이상</span>'}</div>
 <p class="mute" style="font-size:12.5px;margin:6px 0 0">${{
  local:`사내 로컬 모델(${esc(AG.cfg.local_model||'')})이 자체 AI 엔진의 기록 검색 결과를 근거로 받아 분석하고, 필요하면 장비에 <b>읽기 명령</b>을 실행합니다(최대 20개). 데이터는 사내 모델 서버로만 갑니다.`,
  anthropic:`Anthropic 모델이 자체 AI 엔진의 기록 검색 결과와 토폴로지 · 알람을 보고, 필요하면 장비에 <b>읽기 명령</b>을 실행합니다(최대 20개). <b>데이터가 외부 API 로 나가고</b> 비용은 Anthropic 계정에 청구됩니다.`}[AG.cfg.active]
  ||'자체 AI 엔진이 장애 연관 · 비슷한 과거 장애 · 징후 학습 결과로 분석합니다. 언어 모델은 쓰지 않고, 데이터는 밖으로 나가지 않습니다. 설정 탭에서 사내 로컬 모델을 연결할 수 있습니다.'}</p></div>
 <div class="two" style="grid-template-columns:minmax(240px,1fr) minmax(0,2.4fr)"><div class="card" style="padding:0"><div class="scroll" style="max-height:620px"><table><thead><tr><th>분석 기록</th></tr></thead><tbody>
 ${AG.jobs.length?AG.jobs.map(j=>`<tr class="${AG.job?.id===j.id?'sel':''}" data-job="${esc(j.id)}" style="cursor:pointer"><td><span class="chip ${j.status==='done'?'ok':j.status==='error'?'bad':'warn'}">${j.status==='done'?'완료':j.status==='error'?'실패':'진행 중'}</span> ${j.trigger==='auto'?'<span class="chip info">자동</span>':''}<div><b>${esc(j.title||'')}</b></div><div class="mute" style="font-size:12px">${esc(agT(j.t))} · ${esc(j.by)}${j.proposals?` · 제안 ${j.proposals}`:''}</div></td></tr>`).join(''):'<tr><td class="mute">아직 없습니다</td></tr>'}</tbody></table></div></div>
 <div class="card" id="agJob">${agJobHTML()}</div></div>`;
 if(AG.job&&AG.job.status==='running')agPoll()}
function agJobHTML(){const j=AG.job;if(!j)return'<p class="mute">왼쪽에서 분석을 고르거나 새로 시작하세요</p>';
 const st=j.steps.map(s=>`<details class="agst ${s.error?'er':''}"><summary><span class="chip ${s.kind==='tool'?(s.error?'bad':'info'):s.kind==='think'?'est':'ok'}">${s.kind==='tool'?'도구':s.kind==='think'?'판단':'기본'}</span> ${esc(s.title)}</summary>${s.input&&Object.keys(s.input).length?`<pre class="pre">${esc(JSON.stringify(s.input,null,1))}</pre>`:''}<pre class="pre">${esc(typeof s.body==='string'?s.body:JSON.stringify(s.body,null,1))}</pre></details>`).join('');
 const P=j.proposals.map(p=>`<div class="card" style="margin:8px 0;padding:10px"><div><span class="chip ${p.risk==='high'?'bad':p.risk==='low'?'ok':'warn'}">위험도 ${esc(p.risk)}</span> <b>${esc(p.title)}</b> <span class="mute">· ${esc(p.node_names.join(', '))}</span></div><p style="font-size:13px;margin:6px 0">${esc(p.reason)}</p>
  <small class="mute">적용</small><pre class="pre">${esc(p.cmds.join('\n'))}</pre><small class="mute">되돌리기</small><pre class="pre">${esc(p.rollback.join('\n')||'(없음 — 보내기 전에 꼭 넣으세요)')}</pre><small class="mute">확인</small><pre class="pre">${esc(p.verify.join('\n')||'(없음)')}</pre>
  <div class="acts" style="justify-content:flex-start">${p.change_id?`<span class="chip ok">변경 요청으로 보냄</span><button class="btn sm" type="button" data-go="changes">변경 관리 열기</button>`:can('console')?`<button class="btn sm pri" type="button" data-prop="${esc(p.id)}">검토했고 변경 요청으로 보내기</button>`:''}</div></div>`).join('');
 return `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><h2 style="margin:0">${esc(j.title||'분석')}</h2><span class="chip ${j.status==='done'?'ok':j.status==='error'?'bad':'warn'}">${j.status==='done'?'완료':j.status==='error'?'실패':'진행 중…'}</span><span class="mute" style="font-size:12.5px">${esc(j.model||'기본 분석')}${j.usage&&(j.usage.in||j.usage.out)?` · 토큰 ${j.usage.in}+${j.usage.out}`:''} · 장비 명령 ${j.cmd_count||0}개</span></div>
 ${j.error?`<p class="err">${esc(j.error)}</p>`:''}${j.answer?`<div class="agans">${mdLite(j.answer)}</div>`:''}
 ${P?`<h3 style="margin:14px 0 4px">변경 제안 (실행 안 됨)</h3><p class="mute" style="font-size:12.5px;margin:0">AI 가 만든 명령입니다. 근거와 되돌리기를 확인한 뒤 보내세요. 보내도 관리자 승인 전에는 실행되지 않습니다.</p>${P}`:''}
 <h3 style="margin:14px 0 4px">진행 과정 (${j.steps.length})</h3><p class="mute" style="font-size:12.5px;margin:0 0 4px">장비 출력은 데이터로만 다뤄집니다. 출력 안에 명령처럼 보이는 글이 있어도 AI 가 따르지 않게 막아 두었고, 설정 명령은 서버가 거절합니다.</p>${st}`}
function agPoll(){clearTimeout(AG.poll);AG.poll=setTimeout(async()=>{if(location.hash!=='#agent'||AG.tab!=='ai'||!AG.job)return;
 try{AG.job=await api('agent/jobs/'+AG.job.id)}catch(e){return}const box=$('#agJob');if(box){const op=[...box.querySelectorAll('details')].map(d=>d.open);box.innerHTML=agJobHTML();box.querySelectorAll('details').forEach((d,i)=>{if(op[i])d.open=true})}
 if(AG.job.status==='running')agPoll();else agAI()},1800)}

/* ---------- 읽기 명령 ---------- */
function agExec(){const b=agB(),ns=(MT()?.nodes||[]).filter(isM),E=AG.exec;if(!E.node&&ns[0])E.node=ns[0].id;
 b.innerHTML=`<div class="card"><p class="mute" style="font-size:13px;margin:0 0 8px">조회 명령(show · display · get · ping · traceroute)만 실행됩니다. 설정을 바꾸는 단어 · 리다이렉트 · 명령 연결은 줄 전체를 검사해 거절하고, 실행 · 거절 모두 작업 기록에 남습니다. 텔넷 콘솔 노드는 콘솔이 로그인 대기나 설정 모드면 아무것도 보내지 않습니다.</p>
 <div class="form" style="grid-template-columns:minmax(0,1fr) minmax(0,2fr) auto;align-items:end"><label>장비<select class="f" id="agXN">${ns.map(n=>`<option value="${esc(n.id)}" ${n.id===E.node?'selected':''}>${esc(n.name)}${n.mgmt?.proto==='telnet'?' (콘솔)':''}</option>`).join('')}</select></label>
 <label>명령 <span id="agXChk" class="mute" style="font-size:12px"></span><input class="f mono" id="agXC" value="${esc(E.cmd)}" maxlength="200" spellcheck="false"></label>${can('console')?`<button class="btn pri" type="button" id="agXRun" ${E.busy?'disabled':''}>${E.busy?'실행 중…':'실행'}</button>`:'<span class="mute">운영자 이상</span>'}</div>
 <div class="acts" style="justify-content:flex-start;flex-wrap:wrap">${['show ip interface brief','show ip route','show running-config','show interfaces status','show ip ospf neighbor','show cdp neighbors','show logging | include %','show spanning-tree summary'].map(c=>`<button class="btn sm" type="button" data-xc="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>
 <div id="agXOut">${E.out?`<div class="card" style="margin-top:12px"><div class="mute" style="font-size:12.5px">${esc(E.out.node)} · ${esc(E.out.cmd)} · ${E.out.sec}초 · 비밀 값은 ******** 로 가림</div><pre class="pre" style="max-height:520px">${esc(E.out.out)}</pre></div>`:''}</div>`;agXCheck()}
let agXT=0;function agXCheck(){clearTimeout(agXT);agXT=setTimeout(async()=>{const c=$('#agXC')?.value||'';const s=$('#agXChk');if(!s)return;try{const r=await api('agent/check?cmd='+encodeURIComponent(c));s.textContent=r.ok?'✓ 허용':'✕ '+r.why;s.className=r.ok?'ok':'bad'}catch(e){}},250)}

/* ---------- 설정 ---------- */
function agSet(){const b=agB(),C=AG.cfg,adm=can('settings'),dis=adm?'':'disabled',pv=C.provider||'internal',BC=(AG.bst&&AG.bst.config)||{};
 b.innerHTML=`<div class="card"><h2 style="margin-top:0">분석에 쓸 AI</h2>
 <p class="mute" style="font-size:13px;margin:0 0 8px">어느 것을 고르든 <b>자체 AI 엔진</b>(기록 검색 · 징후 학습 · 플레이북)은 항상 돕니다. 언어 모델은 그 결과를 사람 말로 정리하고 추가로 장비를 조회하는 역할만 합니다. 장비 설정 변경은 어느 경우든 사람이 승인해야 합니다.</p>
 <div class="agpv">${[['internal','자체 AI 엔진만','그래픽카드 없이 CPU 만으로 동작 · 데이터를 밖으로 보내지 않음 · 내부망 권장'],['local','사내 로컬 모델 서버','Ollama · vLLM · LM Studio 등 OpenAI 호환 서버. 그래픽카드(NVIDIA · AMD · Apple) 처리는 모델 서버가 맡음'],['anthropic','Anthropic API (외부)',C.external_allowed?'토폴로지 · 장비 출력이 외부로 나감. 서버 PC 에서 허용된 상태입니다':'🔒 잠김 — 데이터가 회사 밖으로 나가므로 웹 화면(관리자 포함)에서는 켤 수 없습니다. 서버 PC 의 환경변수 FABRICOPS_EXTERNAL_AI=true 로만 허용']].map(([k,t,d])=>{const lk=k==='anthropic'&&!C.external_allowed;return `<label class="agpvi ${pv===k?'on':''} ${lk?'lock':''}"><input type="radio" name="agPv" value="${k}" ${pv===k?'checked':''} ${dis||(lk?'disabled':'')}><b>${t}</b><span class="mute">${d}</span></label>`}).join('')}</div>
 <p class="mute" style="font-size:12.5px;margin:8px 0 0">로컬 모델 서버 주소는 이 PC · 사설망만 받습니다${C.local_public_allowed?' (지금 서버 설정으로 외부 주소도 허용됨)':''}. 분석 엔진을 바꾸면 작업 기록에 남고 모든 사용자에게 알람이 갑니다.</p>
 <div id="agPvLocal" style="${pv==='local'?'':'display:none'}"><div class="form" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr) auto;align-items:end;margin-top:10px"><label>모델 서버 주소<input class="f mono" id="agLu" value="${esc(C.local_url||'')}" placeholder="http://127.0.0.1:11434/v1" ${dis}></label>
 <label>모델 이름<input class="f mono" id="agLm" value="${esc(C.local_model||'')}" placeholder="예: qwen2.5:7b" list="agLms" ${dis}><datalist id="agLms">${(AG.ltest?.models||[]).map(m=>`<option value="${esc(m)}">`).join('')}</datalist></label>${adm?'<button class="btn" type="button" id="agLt">연결 확인</button>':''}</div>
 <p class="mute" style="font-size:12.5px;margin:6px 0 0" id="agLtOut">${AG.ltest?(AG.ltest.ok?`✓ 연결됨 · 모델 ${AG.ltest.models.length}개${AG.ltest.models.length?': '+esc(AG.ltest.models.slice(0,6).join(', ')):''}`:'✕ '+esc(AG.ltest.why)):'작은 모델(7~8B)은 장비 명령을 덜 정확하게 고를 수 있어, 자체 엔진의 검색 결과를 함께 넘깁니다. 응답이 느리면 더 작은 모델을 쓰세요.'}</p></div>
 <div id="agPvAnt" style="${pv==='anthropic'?'':'display:none'}"><p style="margin:10px 0 6px">키: ${C.key_set?'<span class="chip ok">있음</span>':'<span class="chip est">없음 — 고르더라도 자체 엔진으로 분석합니다</span>'}</p>
 <div class="form"><label>모델 (비우면 ${esc(C.default_model||'')})<input class="f mono" id="agMd" value="${esc(C.model||'')}" ${dis} placeholder="${esc(C.default_model||'')}"></label></div></div></div>
 <div class="card" style="margin-top:12px"><h2 style="margin-top:0">자체 AI 엔진</h2>
 <label style="display:flex;gap:8px;align-items:center;margin:4px 0"><label class="sw"><input type="checkbox" id="bEn" ${BC.enabled!==false?'checked':''} ${dis}><i></i></label>로그 · 알람 학습과 장애 징후 경고</label>
 <label style="display:flex;gap:8px;align-items:center;margin:4px 0"><label class="sw"><input type="checkbox" id="bAp" ${BC.auto_propose!==false?'checked':''} ${dis}><i></i></label>장애가 나면 과거 사례 · 플레이북으로 조치안을 만들어 변경 관리 '승인 대기'로 올림</label>
 <label style="display:flex;gap:8px;align-items:center;margin:4px 0"><label class="sw"><input type="checkbox" id="bAf" ${BC.auto_fix?'checked':''} ${dis}><i></i></label><span><b>사전 승인한 플레이북 자동 실행</b> <span class="mute">— 관리자가 승인하고 '자동 실행'을 켠 플레이북만. 장비당 1시간 1번, 실행 전후 설정 백업, 안 풀리면 사람에게 알림 (재시도 안 함)</span></span></label>
 <div class="form" style="grid-template-columns:repeat(4,minmax(0,1fr))"><label>징후를 보는 시간 (분)<input class="f" type="number" min="5" max="240" id="bWin" value="${BC.window_min||30}" ${dis}></label><label>경고 기준 확률 (0.2~0.99)<input class="f" type="number" step="0.05" min="0.2" max="0.99" id="bTh" value="${BC.warn_threshold||0.6}" ${dis}></label>
 <label>최소 학습 횟수<input class="f" type="number" min="1" max="50" id="bSup" value="${BC.min_support||2}" ${dis}></label><label>자동 조치 시간당 최대<input class="f" type="number" min="1" max="20" id="bFm" value="${BC.fix_max_per_hour||3}" ${dis}></label></div>
 <div class="form"><label>가져온 로그에서 '장애'로 볼 줄 (정규식)<input class="f mono" id="bLr" value="${esc(BC.label_regex||'')}" ${dis}></label></div></div>
 <div class="card" style="margin-top:12px"><h2 style="margin-top:0">자동 분석</h2>
 <label style="display:flex;gap:8px;align-items:center;margin:4px 0"><label class="sw"><input type="checkbox" id="agAuto" ${C.auto?'checked':''} ${dis}><i></i></label>심각 알람이 뜨면 AI 분석을 자동으로 시작 (같은 장비 15분에 1번)</label>
 <label style="display:flex;gap:8px;align-items:center;margin:4px 0"><label class="sw"><input type="checkbox" id="agAX" ${C.auto_exec?'checked':''} ${dis}><i></i></label>자동 분석에서도 장비에 읽기 명령 실행 허용 (끄면 토폴로지 · 알람으로만 판단)</label>
 <div class="form"><label>시간당 자동 분석 최대<input class="f" type="number" min="1" max="60" id="agMax" value="${C.max_per_hour||6}" ${dis}></label></div></div>
 <div class="card" style="margin-top:12px"><h2 style="margin-top:0">이름 규칙 (정규식)</h2><div class="form"><label>관리망 브리지 (장애 분석에서 제외)<input class="f mono" id="agMg" value="${esc(C.mgmt_regex||'')}" ${dis}></label><label>외부 구간 (ISP · 인터넷)<input class="f mono" id="agEx" value="${esc(C.ext_regex||'')}" ${dis}></label></div>
 ${adm?'<div class="acts"><button class="btn pri" type="button" id="agSave">저장</button></div>':'<p class="mute">관리자만 바꿀 수 있습니다</p>'}</div>`;
 if(!AG.bst)api('brain/status').then(r=>{AG.bst=r;if(AG.tab==='set')agSet()}).catch(()=>{})}

/* ---------- 자체 AI (brain) ---------- */
const BSUB={now:'지금 상태',cases:'장애 사례',rules:'징후 규칙',pb:'플레이북',learn:'학습 데이터 넣기',train:'장애 학습 · 주입',replay:'재생 평가',snmp:'SNMP 수집'};
const pct=x=>Math.round((x||0)*100)+'%';
async function agBrain(){const b=agB();
 try{[AG.bst,AG.bins]=await Promise.all([api('brain/status?tid='+encodeURIComponent(S.cur)),api('brain/insights?tid='+encodeURIComponent(S.cur))])}catch(e){b.innerHTML=`<p class="err">${esc(e.message)}</p>`;return}
 const T=AG.bst,hr=T.warn_judged?pct(T.warn_hit/T.warn_judged):'-';
 b.innerHTML=`<p class="mute" style="font-size:13px;margin:0 0 10px">외부 AI 없이 이 서버 안에서 도는 학습 엔진입니다 (${esc(T.engine)}). 로그를 패턴으로 묶어 <b>장애 직전에 자주 나온 징후</b>를 배우고, 장애마다 <b>원인 · 조치 · 복구 결과</b>를 사례로 기억해 다음 장애 때 찾아 줍니다.</p>
 <div class="kpis kp4" style="grid-template-columns:repeat(5,minmax(0,1fr))"><div class="kpi"><small>학습한 로그 패턴</small><strong>${T.templates}</strong><em>가져온 로그 ${T.imported_lines}줄</em></div>
 <div class="kpi"><small>장애 사례</small><strong>${T.cases}</strong><em>실시간 ${T.cases_live} · 원인 메모 ${T.cases_with_notes}</em></div>
 <div class="kpi"><small>징후 규칙</small><strong>${T.rules}</strong><em>최소 ${T.config.min_support}번 이상 장애로 이어진 패턴</em></div>
 <div class="kpi"><small>사전 경고 적중</small><strong>${hr}</strong><em>${T.warn_hit} / ${T.warn_judged}건 (${T.config.window_min}분 안 장애)</em></div>
 <div class="kpi"><small>자동 조치</small><strong>${T.auto_runs}</strong><em>복구 ${T.auto_fixed} · ${T.config.auto_fix?'켜짐':'꺼짐'}</em></div></div>
 <div class="seg" style="margin:0 0 12px" id="bSub">${Object.entries(BSUB).map(([k,v])=>`<button type="button" data-bsub="${k}" class="${AG.bsub===k?'on':''}">${v}</button>`).join('')}</div><div id="bBody"></div>`;
 bSub()}
function bSub(){({now:bNow,cases:bCases,rules:bRules,pb:bPb,learn:bLearn,train:()=>window.bTrain&&bTrain(),replay:()=>window.bReplay&&bReplay(),snmp:()=>window.bSnmp&&bSnmp()}[AG.bsub]||bNow)()}
const bB=()=>$('#bBody');
function bNow(){const I=AG.bins;
 bB().innerHTML=`<div class="two"><div class="card"><h2 style="margin-top:0">지금 장애 징후가 보이는 장비</h2>
 ${I.risks.length?`<table><thead><tr><th>장비</th><th style="width:90px">가능성</th><th>보인 징후</th></tr></thead><tbody>${I.risks.map(r=>`<tr><td><b>${esc(r.name)}</b></td><td><span class="chip ${r.risk>=AG.bst.config.warn_threshold?'bad':'warn'}">${pct(r.risk)}</span></td><td style="font-size:12.5px">${r.signs.slice(0,2).map(x=>`<div><code>${esc(x.tpl.slice(0,90))}</code> <span class="mute">과거 ${x.n}번 중 ${x.hit}번 장애</span></div>`).join('')}</td></tr>`).join('')}</tbody></table>`:'<p class="mute">학습된 징후와 맞는 최근 로그가 없습니다. 장비가 syslog 를 이 서버로 보내야 실시간 징후를 볼 수 있습니다.</p>'}</div>
 <div class="card"><h2 style="margin-top:0">최근 사전 경고</h2>${I.warnings.length?`<table><tbody>${I.warnings.slice(0,15).map(w=>`<tr><td class="mute" style="width:90px">${esc(agT(w.t))}</td><td><b>${esc(w.name)}</b> ${pct(w.risk)}<div class="mute" style="font-size:12px">${esc((w.signs[0]||{}).tpl||'').slice(0,90)}</div></td><td style="width:80px">${w.hit?'<span class="chip bad">장애 발생</span>':'<span class="chip est">아직 없음</span>'}</td></tr>`).join('')}</tbody></table>`:'<p class="mute">아직 없습니다</p>'}</div></div>
 <div class="card" style="margin-top:12px"><h2 style="margin-top:0">처음 보는 로그 (최근 24시간)</h2><p class="mute" style="font-size:12.5px;margin:0 0 6px">평소에 없던 패턴입니다. 장애 징후일 수도, 새 작업의 흔적일 수도 있습니다.</p>${I.new_patterns.length?`<ul>${I.new_patterns.map(p=>`<li><code>${esc(p.tpl)}</code> <span class="mute">${esc(agT(p.first))}</span></li>`).join('')}</ul>`:'<p class="mute">없습니다</p>'}</div>`}
async function bCases(){const b=bB();
 b.innerHTML=`<div class="card" style="margin-bottom:12px"><div class="form" style="grid-template-columns:minmax(0,1fr) auto;align-items:end"><label>증상으로 찾기 (알람 문구 · 로그 한 줄)<input class="f mono" id="bQ" value="${esc(AG.bq)}" placeholder="예: %LINK-3-UPDOWN: Interface Gi0/1, changed state to down"></label><button class="btn pri" type="button" id="bQGo">비슷한 장애 찾기</button></div>
 <p class="mute" style="font-size:12.5px;margin:6px 0 0">해결한 장애에 원인 · 조치를 적어 두면, 다음에 비슷한 장애가 날 때 자체 AI 가 알람에 그 기록을 붙이고 조치안을 만듭니다. 장애 보고서 화면에 적은 내용도 함께 학습합니다.</p></div><div id="bCl"><p class="mute">불러오는 중…</p></div>`;
 try{AG.bcases=await api('brain/cases?tid='+encodeURIComponent(S.cur)+'&q='+encodeURIComponent(AG.bq)+'&limit=100')}catch(e){$('#bCl').innerHTML=`<p class="err">${esc(e.message)}</p>`;return}
 const C=AG.bcases;
 $('#bCl').innerHTML=`<div class="card" style="padding:0"><div class="scroll"><table><thead><tr>${AG.bq?'<th style="width:70px">유사도</th>':''}<th style="width:96px">시각</th><th style="width:120px">장비</th><th>증상 · 직전 징후</th><th>원인 · 조치</th><th style="width:150px"></th></tr></thead><tbody>
 ${C.length?C.map(c=>`<tr>${AG.bq?`<td><b>${pct(c.score)}</b></td>`:''}<td class="mute">${esc(agT(c.t))}${c.src==='import'?'<div><span class="chip est">가져옴</span></div>':''}</td><td><b>${esc(c.name||'')}</b>${c.dur!=null?`<div class="mute" style="font-size:12px">${Math.round(c.dur/60)}분</div>`:''}</td>
 <td style="font-size:12.5px"><code>${esc(c.msg.slice(0,140))}</code>${c.pre.length?`<div class="mute">직전: ${esc(c.pre.slice(0,2).join(' / ').slice(0,160))}</div>`:''}</td>
 <td style="font-size:12.5px">${c.cause?`<div>원인: ${esc(c.cause.slice(0,140))}</div>`:''}${c.action?`<div>조치: ${esc(c.action.slice(0,140))}</div>`:''}${c.fixed_by.map(f=>`<div><span class="chip ok">복구에 효과</span> ${esc(f.title)}</div>`).join('')}${!c.cause&&!c.action&&!c.fixed_by.length?'<span class="mute">기록 없음</span>':''}${c.useful===false?'<div><span class="chip est">도움 안 됨 표시</span></div>':''}</td>
 <td>${can('console')?`<button class="btn sm" type="button" data-bnote="${esc(c.id)}">원인 · 조치 적기</button>${c.fixed_by.length||c.action?` <button class="btn sm" type="button" data-bpbc="${esc(c.id)}">플레이북으로</button>`:''}`:''}</td></tr>`).join(''):`<tr><td colspan="6" class="mute">${AG.bq?'비슷한 기록이 없습니다':'아직 사례가 없습니다. 장애가 나거나 학습 데이터를 넣으면 쌓입니다.'}</td></tr>`}</tbody></table></div></div>`}
function bRules(){const R=AG.bins.rules;
 bB().innerHTML=`<div class="card" style="padding:0"><div style="padding:12px 14px 0"><p class="mute" style="font-size:12.5px;margin:0">이 패턴이 나온 뒤 ${AG.bst.config.window_min}분 안에 같은 장비에 장애가 난 비율입니다. 표본이 적으면 낮게 보정합니다. 확률이 ${pct(AG.bst.config.warn_threshold)} 이상이면 장애 전에 경고 알람을 냅니다.</p></div>
 <div class="scroll"><table><thead><tr><th>로그 패턴 (숫자 · IP · 인터페이스는 가림)</th><th style="width:90px">나온 횟수</th><th style="width:110px">장애로 이어짐</th><th style="width:90px">확률</th></tr></thead><tbody>
 ${R.length?R.map(r=>`<tr><td><code>${esc(r.tpl)}</code>${r.src==='import'?' <span class="chip est">가져온 로그</span>':''}</td><td>${r.n}</td><td>${r.hit}</td><td><span class="chip ${r.p>=AG.bst.config.warn_threshold?'bad':r.p>=0.3?'warn':''}">${pct(r.p)}</span></td></tr>`).join(''):'<tr><td colspan="4" class="mute">아직 규칙이 없습니다. 장애가 쌓이거나 학습 데이터를 넣으면 생깁니다.</td></tr>'}</tbody></table></div></div>`}
async function bPb(){const b=bB();try{AG.bpb=await api('brain/playbooks')}catch(e){b.innerHTML=`<p class="err">${esc(e.message)}</p>`;return}
 const P=AG.bpb,adm=can('settings'),af=AG.bst.config.auto_fix;
 b.innerHTML=`<div class="card" style="margin-bottom:12px"><p style="margin:0 0 6px;font-size:13px">플레이북 = "이 알람이 이 장비에 뜨면 이 조치". 기본은 <b>조치안을 승인 대기로 올리기만</b> 합니다. 관리자가 <b>사전 승인</b>하고 <b>자동 실행</b>을 켠 것만, 설정 탭의 '사전 승인한 플레이북 자동 실행'이 켜져 있을 때 사람 없이 실행됩니다 (지금 ${af?'<b class="bad">켜짐</b>':'꺼짐'}). 명령 · 조건을 고치면 승인이 풀립니다.</p>
 ${can('console')?'<div class="acts" style="justify-content:flex-start;margin:0"><button class="btn pri" type="button" id="bPbNew">새 플레이북</button></div>':''}</div>
 <div class="card" style="padding:0"><div class="scroll"><table><thead><tr><th>이름 · 조건</th><th>조치</th><th style="width:150px">상태</th><th style="width:110px">실행 기록</th><th style="width:220px"></th></tr></thead><tbody>
 ${P.length?P.map(p=>{const rn=p.runs||[];return `<tr><td><b>${esc(p.name)}</b><div class="mute" style="font-size:12px">알람: <code>${esc(p.match||'(모두)')}</code> · 장비: <code>${esc(p.nodes||'(모두)')}</code></div></td>
 <td><pre class="pre" style="margin:0;max-height:90px">${esc(p.cmds)}</pre></td><td>${p.approved?`<span class="chip ok">사전 승인</span><div class="mute" style="font-size:12px">${esc(p.approved_by)} ${esc(agT(p.approved_at))}</div>`:'<span class="chip est">승인 전 (제안만)</span>'}${p.auto?'<div><span class="chip warn">자동 실행</span></div>':''}${p.allow_syslog?'<div><span class="chip bad" title="UDP syslog 는 출발지 위조 가능">syslog 로도 자동</span></div>':''}${p.enabled===false?'<div><span class="chip">꺼짐</span></div>':''}</td>
 <td class="mute" style="font-size:12.5px">${rn.length?`${rn.length}번 · 복구 ${rn.filter(r=>r.fixed).length}`:'없음'}</td>
 <td>${can('console')?`<button class="btn sm" type="button" data-bpbe="${esc(p.id)}">고치기</button>`:''}${adm&&!p.approved?` <button class="btn sm pri" type="button" data-bpba="${esc(p.id)}">사전 승인</button>`:''}${adm?` <button class="btn sm" type="button" data-bpbt="${esc(p.id)}">${p.auto?'자동 실행 끄기':'자동 실행 켜기'}</button> <button class="btn sm" type="button" data-bpbd="${esc(p.id)}">삭제</button>`:''}</td></tr>`}).join(''):'<tr><td colspan="5" class="mute">없습니다. 장애 사례에서 \'플레이북으로\'를 누르거나 새로 만드세요.</td></tr>'}</tbody></table></div></div>`}
function bLearn(){const r=AG.bimp;
 bB().innerHTML=`<div class="card"><h2 style="margin-top:0">과거 로그로 학습시키기</h2><p class="mute" style="font-size:13px;margin:0 0 8px">syslog 서버에 쌓인 과거 로그 파일(.log · .txt)을 넣으면, 장애로 볼 줄(링크 다운 · 인접 끊김 · 재부팅 등) 직전 ${AG.bst.config.window_min}분에 나온 패턴을 세어 징후 규칙과 사례를 만듭니다. 파일은 이 서버에서만 처리되고, 원문은 저장하지 않고 패턴 · 통계만 남깁니다. 같은 파일은 두 번 세지 않습니다.</p>
 <p class="mute" style="font-size:12.5px;margin:0 0 8px">읽는 형식: <code>2026-12-01T10:00:00+09:00 HQ-CORE1 %LINK-3-UPDOWN: ...</code> 또는 <code>Dec  1 10:00:00 HQ-CORE1 123: %LINK-3-UPDOWN: ...</code>. 호스트 이름이나 IP 가 지금 토폴로지의 장비와 같으면 그 장비의 사례로 연결합니다.</p>
 ${can('console')?`<div class="form" style="grid-template-columns:minmax(0,1fr) auto;align-items:end"><label>로그 파일 (30MB 까지)<input class="f" type="file" id="bFile" accept=".log,.txt,text/plain"></label><span class="mute" id="bFileSt"></span></div>`:'<p class="mute">운영자 이상</p>'}
 ${r?`<div class="card" style="margin-top:12px;padding:10px"><b>학습 결과</b><ul><li>읽은 줄 ${r.lines} (형식이 안 맞아 건너뛴 줄 ${r.unparsed})</li><li>호스트 ${r.hosts}개 · 토폴로지 장비와 연결 ${r.mapped_hosts}개</li><li>로그 패턴 ${r.patterns}개 · 찾은 장애 ${r.incidents}건 · 직전 징후 연결 ${r.precursor_hits}번</li><li>지금 징후 규칙 ${r.rules}개 → '징후 규칙' 탭에서 확인</li></ul></div>`:''}
 ${can('settings')?`<div class="acts" style="justify-content:flex-start;margin-top:12px"><button class="btn" type="button" id="bReset">학습 초기화…</button></div>`:''}</div>`}
function bReadFile(inp){const f=inp.files[0];if(!f)return;if(f.size>30e6){toast('warn','파일이 큼','30MB 까지 넣을 수 있습니다. 나눠서 넣으세요');return}
 const st=$('#bFileSt');st.textContent='학습 중…';const rd=new FileReader();
 rd.onload=async()=>{try{AG.bimp=await api('brain/import',{method:'POST',body:JSON.stringify({tid:S.cur,text:rd.result})});toast('ok','학습 완료',`장애 ${AG.bimp.incidents}건 · 징후 규칙 ${AG.bimp.rules}개`);AG.bst=await api('brain/status?tid='+encodeURIComponent(S.cur));AG.bins=await api('brain/insights?tid='+encodeURIComponent(S.cur));bLearn()}catch(e){st.textContent='';toast('crit','학습 실패',e.message)}};
 rd.readAsText(f)}
function bPbDlg(p){p=p||{};const v=k=>esc(p[k]||'');
 dialog(`<h3>${p.id?'플레이북 고치기':'새 플레이북'}</h3><p class="mute" style="font-size:12.5px;margin:0 0 6px">${p.id&&p.approved?'⚠ 조건 · 명령을 바꾸면 사전 승인이 풀립니다. ':''}명령은 설정 모드 안에서 들어갑니다 (configure terminal · end · write memory 는 자동). 되돌리기는 필수입니다.</p>
 <div class="form"><label>이름<input class="f" id="pN" value="${v('name')}" maxlength="120" required></label><label>알람 조건 (정규식, 비우면 모든 알람)<input class="f mono" id="pM" value="${v('match')}"></label><label>장비 이름 조건 (정규식, 비우면 모든 장비)<input class="f mono" id="pD" value="${v('nodes')}"></label></div>
 <small class="mute">조치</small><textarea class="f mono" id="pC" rows="4" required>${v('cmds')}</textarea><small class="mute">되돌리기</small><textarea class="f mono" id="pR" rows="3" required>${v('rollback')}</textarea><small class="mute">확인 (show 명령)</small><textarea class="f mono" id="pV" rows="2">${v('verify')}</textarea>
 ${can('settings')?`<label style="display:flex;gap:8px;align-items:flex-start;margin-top:8px;font-size:13px"><input type="checkbox" id="pS" ${p.allow_syslog?'checked':''}><span>syslog 로만 들어온 장애에도 자동 실행 허용 <span class="mute">— 기본은 FabricOps 가 직접 확인한 장애(응답 없음 · 포트 점검 실패 등)에만 자동 실행합니다. syslog 는 UDP 라 출발지를 위조할 수 있어, 켜면 위조된 로그로 이 조치가 실행될 수 있습니다</span></span></label>`:''}
 <div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">저장</button></div>`,
 async()=>{const body=JSON.stringify({name:$('#pN').value,match:$('#pM').value,nodes:$('#pD').value,cmds:$('#pC').value,rollback:$('#pR').value,verify:$('#pV').value,...($('#pS')?{allow_syslog:$('#pS').checked}:{}),...(p.id?{}:{tid:S.cur,...(p.from_case?{from_case:p.from_case}:{})})});
  try{await api('brain/playbooks'+(p.id?'/'+p.id:''),{method:p.id?'PUT':'POST',body});toast('ok','플레이북 저장',p.id?'수정했습니다':'만들었습니다. 관리자가 사전 승인해야 자동 실행할 수 있습니다');AG.bsub='pb';lsSet('fabricops.agBsub','pb');agBrain();return true}catch(e){toast('crit','저장 실패',e.message);return false}},{cls:'wide'})}
async function bClick(t){const d=t.dataset;
 if(d.bsub){AG.bsub=d.bsub;lsSet('fabricops.agBsub',d.bsub);document.querySelectorAll('[data-bsub]').forEach(x=>x.classList.toggle('on',x.dataset.bsub===d.bsub));bSub();return true}
 if(t.id==='bQGo'){AG.bq=$('#bQ').value.trim();bCases();return true}
 if(d.bnote){const c=AG.bcases.find(x=>x.id===d.bnote);if(!c)return true;
  dialog(`<h3>원인 · 조치 기록</h3><p class="mute" style="font-size:12.5px;margin:0 0 6px">${esc(c.name)} · ${esc(c.msg.slice(0,120))}</p><div class="form"><label>원인<textarea class="f" id="cC" rows="2">${esc(c.cause)}</textarea></label><label>조치<textarea class="f" id="cA" rows="2">${esc(c.action)}</textarea></label><label>재발 방지<textarea class="f" id="cP" rows="2">${esc(c.prevent)}</textarea></label>
  <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="cU" ${c.useful===false?'checked':''}>이 사례는 다른 장애 판단에 도움이 안 됨 (검색 순위를 낮춤)</label></div><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">저장</button></div>`,
  async()=>{try{await api('brain/cases/'+encodeURIComponent(c.id),{method:'PUT',body:JSON.stringify({cause:$('#cC').value,action:$('#cA').value,prevent:$('#cP').value,useful:$('#cU').checked?false:null})});toast('ok','기록 저장','다음 장애부터 이 기록을 찾아 씁니다');bCases();return true}catch(e){toast('crit','저장 실패',e.message);return false}});return true}
 if(d.bpbc){const c=AG.bcases.find(x=>x.id===d.bpbc);const f=(c&&c.fixed_by[0])||{};bPbDlg({from_case:d.bpbc,name:f.title||((c?.name||'')+' 장애 조치'),cmds:f.cmds||'',match:c?c.msg.replace(/^\[[^\]]+\]\s*/,'').slice(0,80).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'):'',nodes:c?'^'+c.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$':''});return true}
 if(t.id==='bPbNew'){bPbDlg();return true}
 if(d.bpbe){bPbDlg(AG.bpb.find(x=>x.id===d.bpbe));return true}
 if(d.bpba){const p=AG.bpb.find(x=>x.id===d.bpba);confirmDlg('플레이북 사전 승인',`'${p.name}' 의 조건과 명령을 검토했고, 자동 실행을 켜면 사람 없이 이 명령이 장비에 들어갈 수 있다는 것을 확인합니다.\n\n${p.cmds}`,'사전 승인',async()=>{try{await api('brain/playbooks/'+p.id+'/approve',{method:'POST',body:'{}'});toast('ok','사전 승인','승인했습니다');bPb()}catch(e){toast('crit','실패',e.message)}},false);return true}
 if(d.bpbt){const p=AG.bpb.find(x=>x.id===d.bpbt);try{await api('brain/playbooks/'+p.id,{method:'PUT',body:JSON.stringify({auto:!p.auto})});bPb()}catch(e){toast('crit','실패',e.message)}return true}
 if(d.bpbd){const p=AG.bpb.find(x=>x.id===d.bpbd);confirmDlg('플레이북 삭제',`'${p.name}' 을(를) 지웁니다.`,'삭제',async()=>{await api('brain/playbooks/'+p.id,{method:'DELETE'});bPb()});return true}
 if(t.id==='bReset'){dialog(`<h3>학습 초기화</h3><div class="form"><label>지울 것<select class="f" id="rW"><option value="imported">가져온 로그로 만든 사례만</option><option value="patterns">로그 패턴 · 징후 통계</option><option value="all">전부 (패턴 · 사례 · 경고 기록)</option></select></label></div><p class="mute" style="font-size:12.5px">플레이북은 지우지 않습니다. 되돌릴 수 없습니다.</p><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn danger">초기화</button></div>`,
  async()=>{try{await api('brain/reset',{method:'POST',body:JSON.stringify({what:$('#rW').value})});toast('ok','초기화','학습 내용을 지웠습니다');AG.bimp=null;agBrain();return true}catch(e){toast('crit','실패',e.message);return false}});return true}
 return false}

/* ---------- 이벤트 ---------- */
async function agClick(e){const t=e.target.closest('button,[data-job],[data-bcase]');if(!t)return;
 if(t.dataset.agt){AG.tab=t.dataset.agt;lsSet('fabricops.agTab',AG.tab);renderAgent();return}
 if(t.id==='agRe')return agRisk(true);
 if(t.id==='agCol'){t.disabled=true;t.textContent='수집 중…';try{const r=await api('agent/collect/'+encodeURIComponent(S.cur),{method:'POST',body:'{}'});const ok=r.results.filter(x=>x.ok).length,bad=r.results.filter(x=>!x.ok);
   toast(bad.length?'warn':'ok','설정 수집',`성공 ${ok} · 실패 ${bad.length}${bad[0]?` (예: ${bad[0].name} — ${bad[0].msg.slice(0,80)})`:''}`)}catch(err){toast('crit','설정 수집 실패',err.message)}return agRisk(true)}
 if(t.id==='agAsk'){AG.tab='ai';lsSet('fabricops.agTab','ai');await renderAgent();$('#agQ').value='위험 점검 결과에서 우선순위가 높은 것부터 근거를 확인하고, 예방 조치를 제안해줘';return}
 if(t.dataset.fix){const f=AG.ins.findings.find(x=>x.id===t.dataset.fix);if(f)fixDlg(f);return}
 if(t.dataset.wf){AG.wsel=[t.dataset.wf];AG.tab='whatif';lsSet('fabricops.agTab','whatif');await renderAgent();$('#agWRun')?.click();return}
 if(t.id==='agWClr'){AG.wsel=[];AG.wres=null;return agWhat()}
 if(t.id==='agWRun'){AG.wsel=[...document.querySelectorAll('[data-wn]:checked')].map(x=>x.dataset.wn);if(!AG.wsel.length){toast('warn','장애 가정','장비를 하나 이상 고르세요');return}
   try{AG.wres=await api('agent/whatif',{method:'POST',body:JSON.stringify({tid:S.cur,nodes:AG.wsel})});$('#agWOut').innerHTML=agWOut()}catch(err){toast('crit','계산 실패',err.message)}return}
 if(t.id==='agRun'){t.disabled=true;try{const r=await api('agent/run',{method:'POST',body:JSON.stringify({tid:S.cur,event:$('#agEv').value,question:$('#agQ').value})});AG.job=await api('agent/jobs/'+r.id);await agAI()}catch(err){toast('crit','분석 시작 실패',err.message);t.disabled=false}return}
 if(t.dataset.job){try{AG.job=await api('agent/jobs/'+t.dataset.job)}catch(err){return}$('#agJob').innerHTML=agJobHTML();document.querySelectorAll('[data-job]').forEach(r=>r.classList.toggle('sel',r.dataset.job===AG.job.id));if(AG.job.status==='running')agPoll();return}
 if(t.dataset.prop){const p=AG.job.proposals.find(x=>x.id===t.dataset.prop);if(!p)return;if(!p.rollback.length&&!confirmNoRb())return;
   try{const c=await api('agent/change',{method:'POST',body:JSON.stringify({tid:AG.job.tid,job:AG.job.id,proposal:p.id,title:p.title,reason:p.reason,nodes:p.nodes,cmds:p.cmds,rollback:p.rollback,verify:p.verify,risk:p.risk})});
    toast('ok','변경 요청 생성',`${c.title} — 관리자 승인 후 실행됩니다`,[['변경 관리 열기',()=>go('changes')]]);AG.job=await api('agent/jobs/'+AG.job.id);$('#agJob').innerHTML=agJobHTML()}catch(err){toast('crit','실패',err.message)}return}
 if(t.dataset.go){go(t.dataset.go);return}
 if(t.dataset.xc){$('#agXC').value=t.dataset.xc;agXCheck();return}
 if(t.id==='agXRun'){const E=AG.exec;E.node=$('#agXN').value;E.cmd=$('#agXC').value.trim();E.busy=true;agExec();
   try{E.out=await api('agent/exec',{method:'POST',body:JSON.stringify({tid:S.cur,node:E.node,cmd:E.cmd})})}catch(err){toast('crit','실행 안 됨',err.message)}finally{E.busy=false}if(AG.tab==='exec'&&location.hash==='#agent')agExec();return}
 if(t.id==='agSave'){try{AG.cfg=await api('agent/config',{method:'PUT',body:JSON.stringify({provider:document.querySelector('[name=agPv]:checked')?.value||'internal',local_url:$('#agLu').value.trim(),local_model:$('#agLm').value.trim(),model:$('#agMd').value.trim(),auto:$('#agAuto').checked,auto_exec:$('#agAX').checked,max_per_hour:+$('#agMax').value,mgmt_regex:$('#agMg').value,ext_regex:$('#agEx').value})});
   const bc=await api('brain/config',{method:'PUT',body:JSON.stringify({enabled:$('#bEn').checked,auto_propose:$('#bAp').checked,auto_fix:$('#bAf').checked,window_min:+$('#bWin').value,warn_threshold:+$('#bTh').value,min_support:+$('#bSup').value,fix_max_per_hour:+$('#bFm').value,label_regex:$('#bLr').value})});
   if(AG.bst)AG.bst.config=bc;AG.ins=null;toast('ok','저장','AI 운영 설정을 저장했습니다');renderAgent()}catch(err){toast('crit','저장 실패',err.message)}return}
 if(t.id==='agLt'){t.disabled=true;try{AG.ltest=await api('agent/local/test',{method:'POST',body:JSON.stringify({url:$('#agLu').value.trim()})})}catch(err){AG.ltest={ok:false,why:err.message,models:[]}}const keep={u:$('#agLu').value,m:$('#agLm').value};agSet();$('#agLu').value=keep.u;$('#agLm').value=keep.m;return}
 if(await bClick(t))return}
function confirmNoRb(){toast('warn','되돌리기 없음','되돌리기 명령이 없는 제안은 보낼 수 없습니다. AI 분석을 다시 요청하거나 변경 관리에서 직접 작성하세요.');return false}
function agChange(e){if(e.target.id==='agSev'){AG.sev=e.target.value;agRisk()}if(e.target.id==='agXN')AG.exec.node=e.target.value
 if(e.target.name==='agPv'){const v=e.target.value;document.querySelectorAll('.agpvi').forEach(l=>l.classList.toggle('on',l.querySelector('input').value===v));$('#agPvLocal').style.display=v==='local'?'':'none';$('#agPvAnt').style.display=v==='anthropic'?'':'none'}
 if(e.target.id==='bFile')bReadFile(e.target)}
document.addEventListener('input',e=>{if(e.target.id==='agXC')agXCheck()});

/* ---------- 화면 등록 ---------- */
Object.assign(VIEWS,{agent:'AI 운영'});
window.EXTV=Object.assign(window.EXTV||{},{agent:()=>renderAgent()});
try{Object.assign(EN,{'AI 운영':'AI Ops','자체 AI':'In-house AI','지금 상태':'Now','장애 사례':'Incident cases','징후 규칙':'Precursor rules','플레이북':'Playbooks','학습 데이터 넣기':'Training data','비슷한 장애 찾기':'Find similar','새 플레이북':'New playbook','사전 승인':'Pre-approve','분석에 쓸 AI':'AI engine','자체 AI 엔진':'In-house AI engine','위험 점검':'Risk check','장애 가정':'What-if','AI 분석':'AI analysis','읽기 명령':'Read-only command','다시 점검':'Re-check','분석 시작':'Start analysis','분석 기록':'Analyses','영향 계산':'Calculate impact','선택 해제':'Clear','조치안 보기':'View fix','이 결과로 AI 분석':'Analyze with AI','설정 수집 (읽기 명령)':'Collect configs (read-only)','심각':'Critical','경고':'Warning','정보':'Info','단일 장애점':'Single points of failure','설정 미수집':'No config','변경 제안 (실행 안 됨)':'Proposed changes (not executed)','자동 분석':'Auto analysis','이름 규칙 (정규식)':'Naming rules (regex)','AI 연결':'AI connection'})}catch(e){}
window.AGENT_VER='18.0';
