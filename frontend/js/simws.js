/* FabricOps · 시뮬레이션 작업 공간
   관제 토폴로지와 완전히 분리: 별도 저장소(데모: localStorage fabricops.labs.v1 / 설치판: data/labs/),
   모니터링 루프 · 알림 · 백업 대상이 아니며, 관제 지도에서는 장비 설정을 바꿀 수 없습니다. */
'use strict';
const LABK='fabricops.labs.v1';
const labsStore={
 async list(){if(S.mode==='live'){try{return await api('labs')}catch(e){toast('warn','시뮬레이션 랩','랩 목록을 불러오지 못했습니다: '+e.message);return[]}}return lsGet(LABK,[])},
 async save(t){if(S.mode==='live')return api('labs/'+encodeURIComponent(t.id),{method:'PUT',body:JSON.stringify(t)});localStorage.setItem(LABK,JSON.stringify(S.labs))},
 async del(id){if(S.mode==='live')return api('labs/'+encodeURIComponent(id),{method:'DELETE'});localStorage.setItem(LABK,JSON.stringify(S.labs))}};
async function labsLoad(){S.labs=await labsStore.list();if(!Array.isArray(S.labs))S.labs=[];for(const t of S.labs){t.groups=t.groups||[];normLinks(t);labSync(t)}const c=lsGet('fabricops.labcur',null);S.labCur=S.labs.some(t=>t.id===c)?c:S.labs[0]?.id||null}
const simProj=()=>S.labs.find(t=>t.id===S.labCur);
const labCanEdit=()=>{if(S.mode==='live'&&S.role==='viewer'){toast('warn','권한 없음','조회 전용 계정은 랩을 바꿀 수 없습니다');return false}return true};
const SAVEQ=new Set();let saveT=null,saveWarned=false;
function simProjSave(t=simProj(),now){if(!t)return;SAVEQ.add(t.id);clearTimeout(saveT);saveT=setTimeout(flushLabs,now?0:700)}
async function flushLabs(){const ids=[...SAVEQ];SAVEQ.clear();if(S.mode==='live'&&S.role==='viewer')return;
 try{if(S.mode==='live'){for(const id of ids){const t=S.labs.find(x=>x.id===id);if(t)await labsStore.save(t)}}else await labsStore.save()}
 catch(e){if(!saveWarned){saveWarned=true;toast('warn','랩 저장 실패',S.mode==='live'?e.message:'브라우저 저장 공간이 부족합니다. 안 쓰는 랩을 지우세요.')}}}
function labsEnsureCur(){if(!S.labs.length){const t={id:uid('lab'),name:'내 랩',kind:'lab',groups:[],nodes:[],links:[]};labSync(t);S.labs.push(t);S.labCur=t.id;simProjSave(t,true)}if(!S.labs.some(t=>t.id===S.labCur))S.labCur=S.labs[0].id;lsSet('fabricops.labcur',S.labCur)}

/* ---------------- 관제 ↔ 시뮬레이션 전환 ---------------- */
function setCtx(c){if(S.ctx===c){if(c==='sim')fillSimBar();labWinsShow();return}
 S._cs[S.ctx]={view:S.view,fitted:S.fitted,undo:S.undo,redo:S.redo,edit:S.edit,editOrig:S.editOrig};
 S.ctx=c;Object.assign(S,S._cs[c]||{view:{x:0,y:0,k:1},fitted:false,undo:[],redo:[],edit:false,editOrig:null});
 clearSel();$('#tip').hidden=true;$('#menu').hidden=true;document.body.classList.toggle('simctx',c==='sim');
 if(c==='sim'){labsEnsureCur();SIM.on=!S.edit;labInvalidate();simRun()}else{SIM.on=false;SIM.pick=null}
 $('#editB').classList.toggle('on',S.edit);$('#editB').textContent=S.edit?(c==='sim'?'구성 끝내기 (저장)':'저장하고 끝내기'):(c==='sim'?'장비 구성':'편집');
 syncMapBtns();fillSiteSel();fillSimBar();labWinsShow()}
function switchLab(id){if(S.edit)exitEdit(false);setTimeout(labWinsShow,0);S.labCur=id;lsSet('fabricops.labcur',id);S.fitted=false;clearSel();labInvalidate();simRun();fillSimBar();render();fit();renderSide()}
function fillSimBar(){const el=$('#simBar');if(!el)return;if(S.ctx!=='sim'){el.innerHTML='';return}
 el.innerHTML=`<span class="tag" title="관제 토폴로지와 분리된 실습 공간입니다. 실제 장비에는 아무것도 보내지 않습니다.">시뮬레이션 랩</span><select class="f" id="labSel" aria-label="랩 고르기">${S.labs.map(t=>`<option value="${esc(t.id)}" ${t.id===S.labCur?'selected':''}>${esc(t.name)}</option>`).join('')}</select><button class="btn sm" type="button" id="labNewB">새 랩</button><button class="btn sm" type="button" id="labCfgB">설정 보기 · 내보내기</button><button class="btn sm" type="button" id="labMoreB" aria-label="랩 메뉴">⋯</button>`}
$('#simBar').addEventListener('change',e=>{if(e.target.id==='labSel')switchLab(e.target.value)});
$('#simBar').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const t=T();
 if(b.id==='labNewB')newLabDlg();if(b.id==='labCfgB')cfgDlg();
 if(b.id==='labMoreB'){const r=b.getBoundingClientRect();menu(r.left,r.bottom+4,[{h:t.name},
  {t:'IPv6 자동 구성 (현재 설정 위에 추가)',f:()=>labCanEdit()&&confirmDlg('IPv6 자동 구성','기존 IPv4 설정은 그대로 두고, 세그먼트마다 2001:db8:N::/64 주소 · 라우터 루프백 · OSPFv3(영역 0) · 호스트 SLAAC 를 추가합니다.','IPv6 구성',()=>{const r=labAutoConfig6(t);afterLabChange(t);toast('ok','IPv6 자동 구성',`세그먼트 ${r.seg}개 · 라우터 ${r.rtr}대`)},false)},
  {t:'자동 구성 (IP · OSPF · HSRP 한 번에)',f:()=>labCanEdit()&&confirmDlg('자동 구성','모든 장비의 설정을 지우고, 세그먼트마다 IP · OSPF · (게이트웨이 2대면) HSRP를 자동으로 넣습니다.','자동 구성',()=>{labAutoConfig(t);afterLabChange(t);toast('ok','자동 구성',`${t.nodes.length}대 설정 완료`)},false)},
  {t:'모든 설정 지우기 (빈 장비로)',f:()=>labCanEdit()&&confirmDlg('설정 지우기','장비 · 연결은 그대로 두고 IP · 라우팅 · ACL · VLAN 설정을 모두 지웁니다.','지우기',()=>{t.lab=null;labSync(t);afterLabChange(t)})},
  '-',{t:'이름 바꾸기…',f:()=>dialog(`<h3>랩 이름</h3><div class="form"><input class="f" name="n" value="${esc(t.name)}" required></div><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">저장</button></div>`,f=>{t.name=f.n.value.trim()||t.name;simProjSave(t,true);fillSimBar();return true})},
  {t:'복제',f:()=>{const c=clone(t);c.id=uid('lab');c.name=t.name+' 사본';S.labs.push(c);simProjSave(c,true);switchLab(c.id)}},
  {t:'JSON으로 내보내기',f:()=>downloadText(`${t.name}.lab.json`,JSON.stringify(t,null,1),'application/json')},
  {t:'JSON 랩 불러오기…',f:importLabJson},
  '-',{t:'이 랩 삭제',f:()=>labCanEdit()&&confirmDlg('랩 삭제',`"${t.name}" 랩을 지웁니다. 되돌릴 수 없습니다.`,'삭제',async()=>{S.labs=S.labs.filter(x=>x.id!==t.id);try{await labsStore.del(t.id)}catch(err){toast('warn','삭제 실패',err.message)}labsEnsureCur();switchLab(S.labCur)})}])}});
function afterLabChange(t){t.lab._ver=(t.lab._ver||0)+1;labInvalidate();simProjSave(t);SIM.trace=null;simRun();render();renderSide()}
function downloadText(name,txt,type='text/plain'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:type+';charset=utf-8'}));a.download=name.replace(/[^\w가-힣 .-]/g,'_');document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
function importLabJson(){const inp=document.createElement('input');inp.type='file';inp.accept='.json,application/json';inp.onchange=async()=>{try{const t=normLinks(JSON.parse(await inp.files[0].text()));if(!Array.isArray(t.nodes))throw new Error('nodes 가 없습니다');t.id=uid('lab');t.groups=t.groups||[];t.links=t.links||[];labSync(t);S.labs.push(t);simProjSave(t,true);switchLab(t.id);toast('ok','랩 불러오기',t.name)}catch(e){toast('crit','불러오기 실패',e.message)}};inp.click()}

/* ---------------- 새 랩 ---------------- */
function newLabDlg(mode,tid){if(!labCanEdit())return;
 dialog(`<h3>새 시뮬레이션 랩</h3>
<div class="form"><label>이름<input class="f" name="n" required value="${esc(mode==='copy'?(S.topos.find(x=>x.id===tid)?.name||'')+' 랩':'새 랩')}"></label>
<label>시작 방식<select class="f" name="m">${opts({blank:'빈 랩 (장비를 직접 올리기)',copy:'관제 토폴로지 복사',...(S.mode==='live'?{eve:'PNETLab · EVE-NG 랩 가져오기'}:{})},mode||'blank')}</select></label>
<label id="nlTopo" hidden>복사할 관제 토폴로지<select class="f" name="t">${S.topos.map(x=>`<option value="${esc(x.id)}" ${x.id===(tid||S.cur)?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label>
<label id="nlAuto" hidden style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="a" checked> IP · OSPF 자동 구성 (끄면 빈 설정으로 시작)</label></div>
<div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">만들기</button></div>`,
 f=>{const m=f.m.value;if(m==='eve'){setTimeout(()=>eveImportDlg('lab'),50);return true}
  let t;if(m==='copy'){const src=S.topos.find(x=>x.id===f.t.value);if(!src)return false;t=clone(src);delete t.lab;delete t.history;t.srcTid=src.id;t.id=uid('lab');for(const n of t.nodes){delete n.note;delete n.noteBy}if(f.a.checked)labAutoConfig(t);else labSync(t)}
  else{t={id:uid('lab'),groups:[],nodes:[],links:[]};labSync(t)}
  t.name=f.n.value.trim()||t.name||'새 랩';t.kind='lab';S.labs.push(t);simProjSave(t,true);S.labCur=t.id;lsSet('fabricops.labcur',t.id);
  if(curView()!=='sim')go('sim');else switchLab(t.id);
  return true});
 const sync=()=>{const m=$('#dlg [name=m]').value;$('#nlTopo').hidden=m!=='copy';$('#nlAuto').hidden=m!=='copy';$('#nlAuto').style.display=m==='copy'?'flex':'none'};$('#dlg [name=m]').onchange=sync;sync()}


/* ---------------- 설정 보기 · 내보내기 · PNET에 보내기 ---------------- */
function cfgDlg(id){const t=T();labSync(t);const devs=t.nodes.filter(n=>t.lab.cfg[n.id]).sort((a,b)=>a.name.localeCompare(b.name));if(!devs.length){toast('info','설정 보기','랩에 장비가 없습니다');return}
 id=id&&t.lab.cfg[id]?id:(S.sel.size===1&&t.lab.cfg[[...S.sel][0]]?[...S.sel][0]:devs.find(n=>!HOSTT.has(n.type))?.id||devs[0].id);
 const txt=nid=>cfgTextOf(t,nid);
 const canPush=S.mode==='live'&&!!node(id)?.eve;
 dialog(`<h3>장비 설정 (장비 벤더 형식)</h3>
<div class="tools" style="margin:8px 0"><select class="f" id="cfgDev" style="width:auto">${devs.map(n=>`<option value="${esc(n.id)}" ${n.id===id?'selected':''}>${esc(n.name)} · ${HOSTT.has(n.type)?'VPCS':DSHORT[dialectOf(n,t.lab.cfg[n.id])]}</option>`).join('')}</select><button class="btn sm" type="button" id="cfgCopy">복사</button><button class="btn sm" type="button" id="cfgAll">전체 장비 .txt 받기</button>${S.mode==='live'?`<button class="btn sm pri" type="button" id="cfgPush" ${canPush?'':'disabled title="PNET/EVE에서 가져온 랩의 노드만 보낼 수 있습니다"'}>PNET 노드에 보내기</button>`:''}</div>
<pre class="cfgpre" id="cfgPre">${esc(txt(id))}</pre><div class="acts"><button class="btn pri" type="button" data-cancel>닫기</button></div>`,()=>true,{cls:'wide'});
 $('#cfgDev').onchange=e=>{$('#cfgPre').textContent=txt(e.target.value);const b=$('#cfgPush');if(b)b.disabled=!node(e.target.value)?.eve};
 $('#cfgCopy').onclick=()=>copyText($('#cfgPre').textContent);
 $('#cfgAll').onclick=()=>downloadText(`${t.name}-configs.txt`,devs.map(n=>`!==================== ${n.name} ====================\n${txt(n.id)}`).join('\n\n'));
 const pb=$('#cfgPush');if(pb)pb.onclick=async()=>{const nid=$('#cfgDev').value,n=node(nid);if(HOSTT.has(n.type)){toast('warn','PNET에 보내기','PC(VPCS)는 직접 ip 명령으로 넣으세요');return}
  confirmDlg('PNET 노드에 설정 보내기',`${n.name} 콘솔에 설정 ${txt(nid).split('\n').length}줄을 입력하고 write memory 합니다. 실습 서버의 노드에만 보내며, 관제 장비에는 보내지 않습니다.`,'보내기',async()=>{
   try{await flushLabs();const r=await api('eve/push',{method:'POST',body:JSON.stringify({lab:t.id,node:nid,config:cfgTextOf(t,nid),dialect:dialectOf(n,t.lab.cfg[nid])})});toast(r.errors?.length?'warn':'ok','PNET에 보내기',`${n.name} · ${r.lines}줄 입력${r.errors?.length?` · 거부된 줄 ${r.errors.length}개: ${r.errors[0]}`:''}`,[],12000)}catch(e){toast('crit','PNET에 보내기 실패',e.message)}},false)}}

/* ---------------- 우클릭 메뉴 (랩) ---------------- */
function simMenu(n){const t=T(),fail=SIM.failN.has(n.id),cfg=t.lab?.cfg?.[n.id];
 return[{h:n.name},{t:'이름 바꾸기',f:()=>labRenameDlg(n.id)},{t:'장비 삭제',f:()=>labDelNodes(S.sel.has(n.id)&&S.sel.size>1?[...S.sel]:[n.id])},'-',{t:'랩 콘솔 열기 (설정)',f:()=>openLabConsole(n.id),dis:!cfg},{t:'설정 보기',f:()=>cfgDlg(n.id),dis:!cfg},{t:`CLI 종류 바꾸기… (지금: ${cfg&&cfg.kind!=='host'?DIALECTS[dialectOf(n,cfg)]:'VPCS'})`,f:()=>cliKindDlg(n.id),dis:!cfg||cfg.kind==='host'},'-',
  {t:fail?'장애 복구':'장애 주입 (전원 끄기)',f:()=>simFailNode(n.id)},
  {t:'패킷 출발지로',f:()=>{SIM.mode='lab';SIM.tr.src=n.id;renderSide()},dis:!cfg},{t:'패킷 도착지로',f:()=>{SIM.mode='lab';SIM.tr.dst=n.id;SIM.tr.ip='';renderSide()},dis:!cfg},
  {t:'이 장비가 죽으면? (영향 분석)',f:()=>{SIM.failN=new Set([n.id]);SIM.failL=new Set();simRun();render();renderSide();toast('info','영향 분석',`${n.name} 장애 시 고립 ${SIM.imp.size}대 · 흐름 ${Object.values(SIM.result?.res||{}).filter(r=>!r.ok).length}개 불가`)}},
  '-']}

/* ---------------- 오른쪽 패널 ---------------- */
function renderSimSide(){const t=T();if(!t){side.innerHTML='';return}const p=presetsOf(t.srcTid||t.id),R=SIM.result||{res:{},util:{}};labSync(t);
 const nodesOpt=t.nodes.filter(n=>n.type!=='tunnel').sort((a,b)=>a.name.localeCompare(b.name)).map(n=>`<option value="${esc(n.id)}">${esc(n.name)}</option>`).join('');
 const st=SIM.flows.map(flowState),ok=st.filter(s=>s[0]==='ok').length,warn=st.filter(s=>s[0]==='warn').length,bad=st.filter(s=>s[0]==='bad').length;
 const top=Object.entries(R.util).filter(([i])=>t.links[i]).sort((a,b)=>b[1].u-a[1].u).slice(0,6);
 const sel=SIM.flows.find(f=>f.id===SIM.selFlow),sr=sel&&R.res[sel.id];
 let h=`<section><h2>${esc(t.name)}</h2>`;
 if(!t.nodes.length){side.innerHTML=h+`<p class="mute" style="margin:0;font-size:13px">장비가 없습니다</p></section>`;return}
 h+=`<span class="seg" style="margin-bottom:8px;display:flex"><button type="button" data-smode="lab" class="${SIM.mode==='lab'?'on':''}" style="flex:1">설정 기반 (라우팅 · ACL · NAT)</button><button type="button" data-smode="cost" class="${SIM.mode==='cost'?'on':''}" style="flex:1">비용 기반 (설정 없이)</button></span>
<div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr));margin:0 0 6px;gap:6px"><div class="kpi" style="padding:8px"><small>정상</small><strong style="font-size:22px;color:var(--ok)">${ok}</strong></div><div class="kpi" style="padding:8px"><small>우회</small><strong style="font-size:22px;color:var(--warn)">${warn}</strong></div><div class="kpi" style="padding:8px"><small>불가</small><strong style="font-size:22px;color:var(--bad)">${bad}</strong></div><div class="kpi" style="padding:8px"><small>장애</small><strong style="font-size:22px">${SIM.failN.size+SIM.failL.size}</strong></div></div>
${SIM.pick?`<p class="hint"><b>${SIM.pick==='src'?'출발':'도착'} 장비</b>를 지도에서 누르세요. <button class="lnk" type="button" data-sa="pickx">취소</button></p>`:''}</section>`;
 if(SIM.mode==='lab')h+=labTracePanel(t);
 h+=`<section><h2>트래픽 흐름<small>${SIM.flows.length}개</small></h2><div class="tools">${p.flows.length?'<button class="btn sm pri" type="button" data-sa="preset">업무 트래픽 프리셋</button>':''}<button class="btn sm" type="button" data-sa="rand">무작위 8개</button>${SIM.flows.length?'<button class="btn sm" type="button" data-sa="x2">전체 2배</button><button class="btn sm danger" type="button" data-sa="clear">모두 지우기</button>':''}</div>
<ul class="alarms">${SIM.flows.map((f,i)=>{const[c,l]=st[i],r=R.res[f.id];return `<li style="cursor:pointer;${SIM.selFlow===f.id?'border-color:var(--b)':''}" data-flow="${f.id}"><span class="sev ${c==='ok'?'ok':c==='warn'?'':'crit'}">${l}</span><span class="t">${fmtBw(f.mbps)}bps${f.proto?' · '+esc(f.proto.toUpperCase())+(f.port?' '+f.port:''):''}${r?.ok?` · ${r.paths[0].links.length}링크`:''}${f.dscp?` · DSCP ${f.dscp}`:''}${r?.conv&&r.conv.t>0?` · <b style="color:${r.conv.t===Infinity?'var(--bad)':r.conv.t>5?'var(--warn)':'var(--ok)'}">${esc(r.conv.text)}</b>`:''}</span><button class="ib" type="button" data-fdel="${f.id}" aria-label="삭제">✕</button><span class="m">${esc(f.name)}${r?.ok&&r?.qos?`<br><small style="color:${r.qos.drop>0.05?'var(--warn)':'var(--mute)'}">${esc(r.qos.text)}</small>`:''}${!r?.ok&&r?.why?`<br><small style="color:var(--bad)">${esc(r.why)}</small>`:''}</span></li>`}).join('')}</ul>
<div class="form" style="margin-top:10px"><div class="two"><label>출발<select class="f" id="fSrc">${nodesOpt}</select></label><label>도착<select class="f" id="fDst">${nodesOpt}</select></label></div>
<div class="two"><label>대역폭 (Mbps)<input class="f" id="fMb" value="200" inputmode="numeric"></label><label>프로토콜 · 포트<span style="display:flex;gap:6px"><select class="f" id="fIpv" style="width:70px;flex:none" title="IP 버전"><option value="4">IPv4</option><option value="6">IPv6</option></select><select class="f" id="fPr" style="width:86px;flex:none">${opts({tcp:'TCP',udp:'UDP',icmp:'ICMP'},'tcp')}</select><input class="f" id="fPo" value="80" inputmode="numeric"></span></label></div>
<label>DSCP (QoS 분류 · 표시)<select class="f" id="fDs">${opts({'0':'0 (기본 · BE)','46':'EF (음성 · 46)','34':'AF41 (영상 · 34)','26':'AF31 (26)','18':'AF21 (18)','10':'AF11 (10)','8':'CS1 (낮은 우선 · 8)','48':'CS6 (제어 · 48)'},'0')}</select></label>
<div class="tools" style="margin:0"><button class="btn sm" type="button" data-sa="pick">지도에서 고르기</button><button class="btn sm pri" type="button" data-sa="add">흐름 추가</button></div></div></section>`;
 if(sel)h+=`<section><h2>선택한 흐름 경로<small>${sr?.ok?`약 ${sr.lat.toFixed(1)}ms`:''}</small></h2>${sr?.trace?traceTable(sr.trace,sr.ret):''}${sr?.ok&&!sr.trace?sr.paths.map((pt,k)=>`<p style="margin:0 0 6px;font-size:13px"><b>${sr.paths.length>1?`경로 ${k+1} (ECMP)`:'경로'}</b><br><span class="mono" style="font-size:12px">${pt.nodes.map(id=>esc(node(id)?.name)).join(' → ')}</span></p>`).join(''):''}${!sr?.ok?`<p style="color:var(--bad);margin:0">${esc(sr?.why||'경로 없음')}</p>`:''}${sr?.conv&&sr.conv.t>0?`<p style="margin:8px 0 0;font-size:13px"><b>장애 → 수렴 ${esc(sr.conv.text)}</b> <span class="mute">(${esc(sr.conv.side||'')})</span><br>${esc(sr.conv.why||'')}</p><ul class="itl" style="margin:4px 0 0;font-size:12.5px">${(sr.conv.tl||[]).map(e=>`<li><span class="mono">${esc(PROTO_FMTS(e.t))}</span> ${esc(e.x)}</li>`).join('')}</ul>`:''}${sr?.ok&&sr?.qos?`<p style="margin:8px 0 0;font-size:13px"><b>QoS</b> ${esc(sr.qos.text)}${sr.qos.notes.length?'<br>'+sr.qos.notes.map(esc).join('<br>'):''}</p>`:''}</section>`;
 h+=labDevPanel(t);
 h+=`<section><h2>장애 주입<small>${SIM.failN.size+SIM.failL.size}건</small></h2>${p.scen.length?`<label class="mute" style="font-size:12.5px;display:grid;gap:3px">시나리오<select class="f" id="scenSel"><option value="">시나리오 고르기…</option>${p.scen.map(([nm],i)=>`<option value="${i}">${esc(nm)}</option>`).join('')}</select></label>`:''}
<div style="display:flex;flex-wrap:wrap;gap:6px">${[...SIM.failN].map(id=>`<button class="chip bad" type="button" data-unfn="${esc(id)}" style="border:0;cursor:pointer">✕ ${esc(node(id)?.name)}</button>`).join('')}${[...SIM.failL].map(i=>{const l=t.links[i];return l?`<button class="chip bad" type="button" data-unfl="${i}" style="border:0;cursor:pointer">✕ ${esc(node(l.a)?.name)} ↔ ${esc(node(l.b)?.name)}</button>`:''}).join('')}</div>
${SIM.failN.size+SIM.failL.size?'<div class="tools" style="margin-top:6px"><button class="btn sm" type="button" data-sa="heal">모두 복구</button></div>':''}</section>`;
 if(top.length)h+=`<section><h2>링크 사용률 상위</h2>${top.map(([i,x])=>{const l=t.links[i];return `<div class="srow" data-lk="${i}"><span class="mono" style="font-size:12px;flex:1">${esc(node(l.a)?.name)} ↔ ${esc(node(l.b)?.name)}</span><span style="width:70px" class="bar"><i style="width:${Math.min(100,x.u*100)}%;background:${utilColor(x.u)}"></i></span><b class="mono" style="font-size:12px;width:62px;text-align:right;color:${utilColor(x.u)}">${Math.round(x.u*100)}%</b></div>`}).join('')}</section>`;
 h+=`<section style="border-bottom:0"><h2>설계 점검 (단일 장애점)</h2><div class="tools"><button class="btn sm pri" type="button" data-sa="spof">단일 장애점 찾기</button></div>
${SIM.spof?(SIM.spof.length?`<ul class="alarms" style="margin-top:8px">${SIM.spof.slice(0,20).map(x=>`<li style="cursor:pointer" data-spof="${x.k}:${x.id}"><span class="sev ${x.bf?'crit':''}">${x.k==='n'?'장비':'링크'}</span><span class="t">고립 ${x.iso}대${x.bf?` · 흐름 ${x.bf}개 끊김`:''}</span><span></span><span class="m mono" style="font-size:12.5px">${esc(x.name)}</span></li>`).join('')}</ul>`:'<p class="hint" style="color:var(--ok)">단일 장애점이 없습니다.</p>'):''}</section>`;
 side.innerHTML=h;$('#fDst')&&($('#fDst').selectedIndex=Math.min(1,$('#fDst').options.length-1))}
function labTracePanel(t){const devs=t.nodes.filter(n=>t.lab.cfg[n.id]).sort((a,b)=>a.name.localeCompare(b.name)),tr=SIM.tr;
 if(!tr.src||!t.lab.cfg[tr.src])tr.src=(devs.find(n=>HOSTT.has(n.type))||devs[0])?.id||'';if(!tr.dst||!t.lab.cfg[tr.dst])tr.dst=(devs.find(n=>n.type==='server'&&n.id!==tr.src)||devs.filter(n=>n.id!==tr.src).at(-1))?.id||'';
 const o=sel=>devs.map(n=>`<option value="${esc(n.id)}" ${sel===n.id?'selected':''}>${esc(n.name)} · ${esc(devIp(t,n.id)||'IP 없음')}</option>`).join(''),X=SIM.trace;
 return `<section><h2>패킷 추적</h2><div class="form">
<div class="two"><label>출발<select class="f" id="trSrc">${o(tr.src)}</select></label><label>도착<select class="f" id="trDst">${o(tr.dst)}</select></label></div>
<div class="two"><label>도착 IP (직접 입력)<input class="f" id="trIp" value="${esc(tr.ip)}" placeholder="${esc(devIp(t,tr.dst)||'')}" inputmode="text"></label><label>프로토콜 · 포트<span style="display:flex;gap:6px"><select class="f" id="trProto" style="width:86px;flex:none">${opts({icmp:'ICMP',tcp:'TCP',udp:'UDP'},tr.proto)}</select><input class="f" id="trPort" value="${esc(tr.port)}" placeholder="80" inputmode="numeric"></span></label></div>
<div class="tools" style="margin:0"><button class="btn sm pri" type="button" data-la="trace">패킷 보내기</button>${X?'<button class="btn sm" type="button" data-la="trclear">지우기</button>':''}</div></div>
${X?`<div style="margin-top:10px"><p style="margin:0 0 6px;font-weight:600;color:${X.ok?'var(--ok)':'var(--bad)'}">${X.ok?'✓ 왕복 성공':'✕ 실패: '+esc(X.fwd.ok?'응답 경로 · '+X.ret.why:X.fwd.why)}</p>${traceTable(X.fwd,X.ret)}</div>`:''}</section>`}
function labDevPanel(t){const C=labCompute(t,...labFails(t)),devs=t.nodes.filter(n=>t.lab.cfg[n.id]).sort((a,b)=>(HOSTT.has(a.type)-HOSTT.has(b.type))||a.name.localeCompare(b.name));
 const chips=c=>[c.ospf&&'OSPF',c.eigrp&&'EIGRP',c.rip&&'RIP',c.bgp&&`BGP ${c.bgp.asn}`,Object.keys(c.acls).length&&'ACL',(c.nat.statics.length||c.nat.dyn.length)&&'NAT',Object.keys(c.dhcp.pools).length&&'DHCP',Object.keys(c.vlans).length>1&&'VLAN',Object.values(c.ports).some(p=>p.mode==='trunk')&&'Trunk'].filter(Boolean);
 return `<section><h2>랩 장비<small>${devs.length}대</small></h2><div class="scroll" style="max-height:260px"><table class="trs"><tbody>${devs.map(n=>{const c=t.lab.cfg[n.id],ips=(C.IF[n.id]||[]).filter(x=>x.up).map(x=>x.ip);{const a6=window.devIp6&&devIp6(t,n.id);if(a6)ips.push(a6)}
  return `<tr data-lcon="${esc(n.id)}" style="cursor:pointer"><td>${icon(n.type,22)}</td><td><b style="font-size:12.5px">${esc(c.host)}</b><div class="mute mono" style="font-size:11px">${esc(ips.slice(0,2).join(', ')||'IP 없음')}${ips.length>2?' …':''}</div></td><td style="font-size:11px">${chips(c).map(x=>`<span class="chip" style="margin:1px">${x}</span>`).join('')}</td></tr>`}).join('')}</tbody></table></div>
<div class="tools"><button class="btn sm" type="button" data-sw="cfg">설정 보기 · 내보내기</button></div></section>`}
function traceTable(f,r){const row=(st,i,dir)=>`<tr${st.drop?' style="background:color-mix(in srgb,var(--bad) 10%,transparent)"':''}><td class="mono">${dir}${i+1}</td><td><b class="mono" style="font-size:12px">${esc(st.name)}</b>${st.inIf?`<div class="mute" style="font-size:11.5px">in ${esc(st.inIf)}${st.out?' → out '+esc(st.out):''}</div>`:st.out?`<div class="mute" style="font-size:11.5px">out ${esc(st.out)}</div>`:''}</td><td>${esc(st.route||'')}${st.nat?`<div style="font-size:11.5px;color:#8b5cf6">NAT ${esc(st.nat)}</div>`:''}${st.acl?`<div style="font-size:11.5px;color:${/deny|차단/.test(st.acl)?'var(--bad)':'var(--mute)'}">${esc(st.acl)}</div>`:''}${st.drop?`<div style="color:var(--bad);font-weight:600">✕ ${esc(st.drop)}</div>`:''}</td></tr>`;
 return `<div class="scroll"><table class="trs"><thead><tr><th>홉</th><th>장비 · 포트</th><th>판단</th></tr></thead><tbody>${f.steps.map((s,i)=>row(s,i,'→')).join('')}${r?`<tr><td colspan="3" class="mute" style="font-size:12px;padding-top:10px">응답 (돌아오는 길)</td></tr>`+r.steps.map((s,i)=>row(s,i,'←')).join(''):''}</tbody></table></div>`}
function labDoTrace(){const t=T(),tr=SIM.tr;const[fn,fl]=labFails(t);const v6=(tr.ip&&tr.ip.includes(':'))||(!devIp(t,tr.src)&&devIp6(t,tr.src));if(v6){const s6=devIp6(t,tr.src),d6=tr.ip&&tr.ip.includes(':')?tr.ip:devIp6(t,tr.dst);if(!s6||!d6)return null;const p6={proto:tr.proto,src:s6,dst:d6,port:tr.proto==='icmp'?null:(+tr.port||80)};const r6=labPing(t,tr.src,d6,p6,fn,fl);return{ok:r6.ok,fwd:r6.fwd,ret:r6.ret,auto:true}}
 const src=devIp(t,tr.src),dst=tr.ip&&ip2n(tr.ip)!=null?tr.ip:devIp(t,tr.dst);if(!src||!dst)return null;
 const pk={proto:tr.proto,src,dst,port:tr.proto==='icmp'?null:(+tr.port||80)};const r=labPing(t,tr.src,dst,pk,fn,fl);return{ok:r.ok,fwd:r.fwd,ret:r.ret,auto:true}}

side.addEventListener('click',e=>{if(S.ctx!=='sim'||S.edit)return;const t=T();
 const sw=e.target.closest('[data-sw]');if(sw){({edit:enterEdit,cfg:()=>cfgDlg()})[sw.dataset.sw]?.();return}
 const lc=e.target.closest('[data-lcon]');if(lc){openLabConsole(lc.dataset.lcon);return}
 const sm=e.target.closest('[data-smode]');if(sm){SIM.mode=sm.dataset.smode;SIM.trace=null;simRun();render();renderSide();return}
 const la=e.target.closest('[data-la]');if(la){if(la.dataset.la==='trace'){SIM.trace=labDoTrace();if(!SIM.trace)toast('warn','패킷 추적','출발 장비에 IP가 없거나 도착 IP가 없습니다. 랩 콘솔에서 IP를 넣으세요.');render();renderSide()}if(la.dataset.la==='trclear'){SIM.trace=null;render();renderSide()}return}
 const b=e.target.closest('[data-sa],[data-flow],[data-fdel],[data-unfn],[data-unfl],[data-spof],[data-lk]');if(!b)return;
 if(b.dataset.fdel){SIM.flows=SIM.flows.filter(f=>f.id!==b.dataset.fdel);if(SIM.selFlow===b.dataset.fdel)SIM.selFlow=null;simRun();simProjSave(t);render();renderSide();return}
 if(b.dataset.flow){SIM.selFlow=SIM.selFlow===b.dataset.flow?null:b.dataset.flow;render();renderSide();return}
 if(b.dataset.unfn){simFailNode(b.dataset.unfn);return}if(b.dataset.unfl){simFailLink(+b.dataset.unfl);return}
 if(b.dataset.lk){const l=t.links[+b.dataset.lk];const a=node(l.a),c=node(l.b);fitBox([Math.min(a.x,c.x)-120,Math.min(a.y,c.y)-120,Math.max(a.x,c.x)+120,Math.max(a.y,c.y)+120],1.8);return}
 if(b.dataset.spof){const[k,id]=b.dataset.spof.split(':');SIM.failN=new Set();SIM.failL=new Set();if(k==='n'){SIM.failN.add(id);focusNode(id)}else SIM.failL.add(+id);simRun();render();renderSide();return}
 const act=b.dataset.sa;if(!act)return;
 if(act==='spof'){b.textContent='점검 중…';b.disabled=true;setTimeout(()=>{SIM.spof=spofScan(t,SIM.flows);renderSide()},30);return}
 ({preset:()=>{SIM.flows=presetsOf(t.srcTid||t.id).flows.filter(([,s,d])=>node(s)&&node(d)).map(([nm,s,d,m])=>({id:uid('f'),name:nm,src:s,dst:d,mbps:m}))},
  rand:()=>{SIM.flows=SIM.flows.concat(randomFlows(t,8))},x2:()=>{SIM.flows.forEach(f=>f.mbps*=2)},clear:()=>{SIM.flows=[];SIM.selFlow=null},
  add:()=>{const s=$('#fSrc').value,d=$('#fDst').value;if(s===d){toast('warn','흐름 추가','출발과 도착이 같습니다.');return}SIM.flows.push({id:uid('f'),name:`${node(s).name} → ${node(d).name}`,src:s,dst:d,mbps:+$('#fMb').value||100,proto:$('#fPr').value,port:+$('#fPo').value||null,v6:$('#fIpv')?.value==='6',dscp:+($('#fDs')?.value||0)})},
  pick:()=>{SIM.pick='src';SIM._mb=+$('#fMb').value||100},pickx:()=>{SIM.pick=null},heal:()=>{SIM.failN=new Set();SIM.failL=new Set()}})[act]?.();
 if(act!=='pick'&&act!=='pickx')SIM.spof=null;simRun();if(['preset','rand','x2','clear','add'].includes(act))simProjSave(t);render();renderSide()});
side.addEventListener('change',e=>{if(S.ctx!=='sim'||S.edit)return;const t=T();
 if(e.target.id==='scenSel'&&e.target.value!==''){const sc=presetsOf(t.srcTid||t.id).scen[+e.target.value];simScenario(sc[1]);toast('info','시나리오 적용',sc[0])}
 if(['trSrc','trDst','trIp','trProto','trPort'].includes(e.target.id)){SIM.tr[{trSrc:'src',trDst:'dst',trIp:'ip',trProto:'proto',trPort:'port'}[e.target.id]]=e.target.value;if(e.target.id==='trDst')SIM.tr.ip='';if(e.target.id==='trProto'&&e.target.value!=='icmp'&&!SIM.tr.port){SIM.tr.port='80'}}});
function simFailNode(id){SIM.failN.has(id)?SIM.failN.delete(id):SIM.failN.add(id);SIM.spof=null;simRun();render();renderSide()}
function simFailLink(i){SIM.failL.has(i)?SIM.failL.delete(i):SIM.failL.add(i);simRun();render();renderSide()}
function simAddFlow(src,dst,mbps,name){SIM.flows.push({id:uid('f'),name:name||`${node(src)?.name} → ${node(dst)?.name}`,src,dst,mbps:+mbps||100,proto:'tcp',port:80});SIM.spof=null;simRun();simProjSave();render();renderSide()}
function simScenario(sc){const t=T();SIM.failN=new Set(sc.n||[]);SIM.failL=new Set((sc.l||[]).map(([a,b])=>findLink(t,a,b)).filter(i=>i>=0));simRun();render();renderSide()}
function simTap(d){
 if(SIM.pick&&d.n){if(SIM.pick==='src'){SIM._src=d.n;SIM.pick='dst';toast('info','출발',node(d.n).name+' · 이제 도착 장비를 누르세요',[],2500);renderSide();return}
  if(d.n!==SIM._src)simAddFlow(SIM._src,d.n,SIM._mb);SIM.pick=null;renderSide();return}
 if(d.n){selectOnly(d.n);render();return}
 if(d.l!=null){simFailLink(+d.l);return}}

/* ---------------- CLI 창: 하나의 창 + 장비별 탭 (SecureCRT 방식) ---------------- */
const LTABS=[];const LW={el:null,min:false,max:false,act:{},prev:null};
function labTermEl(){if(LW.el)return LW.el;const el=document.createElement('div');el.id='labTerm';el.className='lwin';el.hidden=true;
 el.innerHTML=`<div class="lwh"><div class="ltabs" role="tablist" aria-label="CLI 탭"></div><span class="lwdrag" title="끌어서 옮기기"></span><button type="button" class="ib" data-w="min" aria-label="최소화" title="최소화">–</button><button type="button" class="ib" data-w="max" aria-label="크게" title="크게 / 원래대로">▢</button><button type="button" class="ib" data-w="close" aria-label="모두 닫기" title="탭 모두 닫기">✕</button></div><div class="lwb"></div>`;
 document.body.appendChild(el);LW.el=el;
 const host=$('.mapwrap')?.getBoundingClientRect()||{left:100,top:100,width:900,height:600};el.style.left=Math.max(8,host.left+host.width-Math.min(680,innerWidth*.9)-16)+'px';el.style.top=Math.max(8,host.top+host.height-400)+'px';
 const hd=el.querySelector('.lwh');
 hd.addEventListener('pointerdown',e=>{if(e.target.closest('button,.ltab')||LW.max)return;e.preventDefault();const r=el.getBoundingClientRect(),ox=e.clientX-r.left,oy=e.clientY-r.top;
  const mv=ev=>{el.style.left=Math.min(innerWidth-el.offsetWidth,Math.max(0,ev.clientX-ox))+'px';el.style.top=Math.min(innerHeight-36,Math.max(0,ev.clientY-oy))+'px'};const up=()=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',up)};addEventListener('pointermove',mv);addEventListener('pointerup',up)});
 hd.addEventListener('dblclick',e=>{if(!e.target.closest('button,.ltab'))labTermMax()});
 hd.addEventListener('click',e=>{const x=e.target.closest('[data-tx]');if(x){e.stopPropagation();const tab=LTABS.find(q=>q.id===x.dataset.tx);if(tab)labTabClose(tab);return}const tb=e.target.closest('.ltab');if(tb){labTabAct(LTABS.find(q=>q.id===tb.dataset.tab));return}
  const b=e.target.closest('[data-w]');if(!b)return;({min:()=>labTermMin(!LW.min),max:labTermMax,close:()=>{for(const q of LTABS.filter(q=>q.s.labT===T()))labTabClose(q,true);labTermRender()}})[b.dataset.w]()});
 hd.addEventListener('auxclick',e=>{const tb=e.target.closest('.ltab');if(tb&&e.button===1){e.preventDefault();labTabClose(LTABS.find(q=>q.id===tb.dataset.tab))}});
 new ResizeObserver(()=>labFitAct()).observe(el);addEventListener('resize',()=>{if(!LW.max)labClamp()});return el}
function labClamp(){const el=LW.el;if(!el)return;const r=el.getBoundingClientRect();if(r.right>innerWidth)el.style.left=Math.max(0,innerWidth-r.width-8)+'px';if(r.bottom>innerHeight)el.style.top=Math.max(0,innerHeight-r.height-8)+'px'}
const curTabs=()=>{const t=T();return LTABS.filter(q=>q.s.labT===t)};
const actTab=()=>{const t=T();return LTABS.find(q=>q.id===LW.act[t?.id])||curTabs().at(-1)};
function labFitAct(){const a=actTab();if(a&&!LW.min&&LW.el&&!LW.el.hidden)requestAnimationFrame(()=>{try{a.fit.fit()}catch(e){}})}
function labTermRender(){const el=labTermEl(),on=curView()==='sim'&&S.ctx==='sim',tabs=on?curTabs():[];el.hidden=!tabs.length;if(!tabs.length)return;const a=actTab();
 el.querySelector('.ltabs').innerHTML=tabs.map(q=>{const c=q.s.labT.lab.cfg[q.s.node.id],n=q.s.labT.nodes.find(x=>x.id===q.s.node.id)||q.s.node,d=devDialect(q.s);return`<div class="ltab ${q===a?'on':''}" role="tab" aria-selected="${q===a}" data-tab="${q.id}" title="${esc(n.name)} · ${esc(n.vendor||'')} ${esc(n.model||'')}">${icon(n.type,16)}<b>${esc(c?.host||n.name)}</b><small>${d==='vpcs'?'VPCS':DSHORT[d]}</small><span class="ltx" data-tx="${q.id}" role="button" aria-label="탭 닫기">×</span></div>`}).join('');
 for(const q of LTABS)q.pane.hidden=q!==a;el.querySelector('.ltab.on')?.scrollIntoView({block:'nearest',inline:'nearest'});labFitAct()}
function labTabAct(q){if(!q)return;LW.act[q.s.labT.id]=q.id;if(LW.min)labTermMin(false);labTermRender();setTimeout(()=>q.s.term.focus(),0)}
function labWin(id){const t=T(),n=node(id);if(!n)return;labSync(t);if(!t.lab.cfg[id]){toast('warn','CLI','이 장비는 설정할 수 없습니다');return}
 const ex=LTABS.find(q=>q.s.labT===t&&q.s.node.id===id);if(ex){labTabAct(ex);return}
 const el=labTermEl(),pane=document.createElement('div');pane.className='lpane';el.querySelector('.lwb').appendChild(pane);el.hidden=false;
 const term=new Terminal({fontFamily:"\"Cascadia Mono\",\"D2Coding\",Consolas,\"JetBrains Mono\",Menlo,\"DejaVu Sans Mono\",\"Liberation Mono\",\"Noto Sans Mono\",\"Pretendard\",\"Malgun Gothic\",monospace",fontSize:Math.max(11,(P.font||14)-1),cursorBlink:true,scrollback:3000,theme:termTheme()}),fit=new FitAddon.FitAddon();term.loadAddon(fit);term.open(pane);
 term.attachCustomKeyEventHandler(e=>{if(e.type==='keydown'&&e.altKey&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){const L=curTabs(),i=L.indexOf(actTab());labTabAct(L[(i+(e.key==='ArrowRight'?1:-1)+L.length)%L.length]);return false}return true});
 const s={id:uid('lt'),node:{...n},labT:t,term,float:true,lab:true},q={id:s.id,s,pane,fit};s.close=()=>labTabClose(q);LTABS.push(q);LW.act[t.id]=q.id;
 labTermRender();try{fit.fit()}catch(e){}labShell(s);labTabAct(q);render()}
function labTabClose(q,quiet){const i=LTABS.indexOf(q);if(i<0)return;LTABS.splice(i,1);try{q.s.term.dispose()}catch(e){}q.pane.remove();if(LW.act[q.s.labT.id]===q.id)delete LW.act[q.s.labT.id];if(!quiet){labTermRender();const a=actTab();if(a)setTimeout(()=>a.s.term.focus(),0)}render()}
function labTermMin(on){LW.min=on;LW.el.classList.toggle('min',on);if(!on)labFitAct()}
function labTermMax(){const el=LW.el;LW.max=!LW.max;if(LW.max){LW.prev=[el.style.left,el.style.top,el.style.width,el.style.height];const r=$('.mapwrap').getBoundingClientRect();Object.assign(el.style,{left:r.left+8+'px',top:r.top+8+'px',width:r.width-16+'px',height:r.height-16+'px'})}else[el.style.left,el.style.top,el.style.width,el.style.height]=LW.prev;el.classList.toggle('max',LW.max);if(LW.min)labTermMin(false);labFitAct()}
function labWinsShow(){for(const q of [...LTABS])if(!S.labs.includes(q.s.labT)||!q.s.labT.nodes.some(n=>n.id===q.s.node.id))labTabClose(q,true);labTermRender()}
function labWinTitles(){if(LW.el&&!LW.el.hidden)for(const q of curTabs()){const b=LW.el.querySelector(`.ltab[data-tab="${q.id}"] b`),c=q.s.labT.lab.cfg[q.s.node.id];if(b&&c)b.textContent=c.host}}
function labWinOpenIds(){return new Set(curTabs().map(q=>q.s.node.id))}
function cliKindDlg(id){const t=T(),n=node(id),c=t.lab.cfg[id],cur=dialectOf(n,c),auto=dialectOf(n,null);
 dialog(`<h3>CLI 종류 · ${esc(n.name)}</h3><p class="mute" style="margin:0;font-size:13px">기본값은 장비 벤더(${esc(n.vendor||'미지정')})에 맞춘 ${esc(DIALECTS[auto])}입니다. 설정 내용은 그대로 두고 명령 방식만 바뀝니다.</p><div class="form"><label>CLI<select class="f" name="d">${Object.entries(DIALECTS).map(([k,v])=>`<option value="${k}" ${k===cur?'selected':''}>${esc(v)}${k===auto?' (벤더 기본)':''}</option>`).join('')}</select></label></div><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">바꾸기</button></div>`,
 f=>{c.os=f.d.value===auto?undefined:f.d.value;if(!c.os)delete c.os;labChanged(t);const tab=LTABS.find(x=>x.s.labT===t&&x.s.node.id===id);if(tab){labTabClose(tab);labWin(id)}renderSide();toast('ok','CLI 종류',`${n.name} · ${DIALECTS[f.d.value]}`);return true})}
