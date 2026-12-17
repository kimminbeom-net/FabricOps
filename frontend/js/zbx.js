/* FabricOps · Zabbix 연동 화면: 연결 설정 · 장비 일괄 등록 · 인터페이스 / 트래픽 그래프 */
'use strict';
const bps=v=>v==null||isNaN(v)?'—':v>=1e9?(v/1e9).toFixed(2)+' Gbps':v>=1e6?(v/1e6).toFixed(1)+' Mbps':v>=1e3?(v/1e3).toFixed(0)+' Kbps':Math.round(v)+' bps';
const spd=v=>!v?'':v>=1e9?(v/1e9)+'G':(v/1e6)+'M';

/* ---------------- 장비 상세 · 인터페이스 탭 (실시간) ---------------- */
const IFV={};   // 장비별 화면 상태 {q, down, sel, hours, data, at}
function ifTabHTML(n){const v=IFV[n.id]||(IFV[n.id]={q:'',down:false,sel:null,hours:24});
 if(!v.data)return`<div id="ifBox"><p class="mute">Zabbix 에서 인터페이스를 불러오는 중…</p></div>`;return`<div id="ifBox">${ifBody(n,v)}</div>`}
function ifBody(n,v){if(v.err)return`<p class="err" style="margin:0">${esc(v.err)}</p>${/호스트가 없습니다/.test(v.err)&&can('admin')?'<p class="mute" style="font-size:13px">설정 → Zabbix 연동 → "Zabbix에 장비 등록"으로 추가할 수 있습니다.</p>':''}`;
 const all=v.data.ifaces,q=v.q.toLowerCase();const up=all.filter(x=>x.oper===1).length,dn=all.filter(x=>x.oper===2).length;
 const rows=all.filter(x=>(!v.down||x.oper===2)&&(!q||(x.name+' '+x.alias).toLowerCase().includes(q)));
 const sel=all.find(x=>x.name===v.sel);
 return`<div class="iftool"><input class="f" id="ifQ" placeholder="포트 · 설명 검색" value="${esc(v.q)}"><button type="button" class="btn sm ${v.down?'on':''}" data-ifdown>다운만 (${dn})</button><span class="mute" style="font-size:12.5px;margin-left:auto">정상 ${up} · 전체 ${all.length} · ${hhmmss(v.data.at)}</span></div>
 ${sel?`<div class="card ifgraph" style="padding:10px 12px;margin-bottom:10px"><div style="display:flex;align-items:center;gap:8px"><b class="mono">${esc(sel.name)}</b><span class="mute" style="font-size:12.5px">${esc(sel.alias)}</span><span class="sp"></span><span class="seg">${[[1,'1시간'],[6,'6시간'],[24,'24시간'],[168,'7일']].map(([h,l])=>`<button type="button" data-ifh="${h}" class="${v.hours===h?'on':''}">${l}</button>`).join('')}</span><button class="btn sm" type="button" data-ifx>닫기</button></div><div id="ifChart" style="margin-top:8px"><p class="mute" style="font-size:13px">불러오는 중…</p></div></div>`:''}
 <div class="scroll" style="max-height:${sel?'calc(100vh - 520px)':'calc(100vh - 290px)'};min-height:160px"><table class="iftab"><thead><tr><th></th><th>포트</th><th>설명</th><th class="r">들어옴</th><th class="r">나감</th><th class="r">사용률</th><th class="r">오류</th></tr></thead><tbody>
 ${rows.map(x=>{const u=x.speed?Math.max(x.in||0,x.out||0)/x.speed*100:null;return`<tr data-if="${esc(x.name)}" class="${x.name===v.sel?'on':''}"><td><span class="dot ${x.oper===1?'':x.oper===2?'bad':'off'}" title="${x.oper===1?'up':x.oper===2?'down':'알 수 없음'}"></span></td><td class="mono">${esc(x.name)}${x.speed?`<span class="mute"> ${spd(x.speed)}</span>`:''}</td><td class="al">${esc(x.alias)}</td><td class="mono r">${bps(x.in)}</td><td class="mono r">${bps(x.out)}</td><td class="r">${u==null?'<span class="mute">—</span>':`<span class="ubar"><i class="${u>80?'b':u>60?'w':''}" style="width:${Math.min(100,u)}%"></i></span><span class="mono">${u.toFixed(u<10?1:0)}%</span>`}</td><td class="mono r ${(x.ierr||0)+(x.oerr||0)>0?'errn':'mute'}">${x.ierr==null&&x.oerr==null?'—':(x.ierr||0)+(x.oerr||0)}</td></tr>`}).join('')||'<tr><td colspan="7" class="mute">해당 포트 없음</td></tr>'}
 </tbody></table></div>`}
async function ifLoad(n,quiet){const v=IFV[n.id]||(IFV[n.id]={q:'',down:false,sel:null,hours:24});
 if(S.mode==='demo'){v.data=demoIfaces(n);v.err=null}else try{v.data=await api(`zabbix/ifaces/${encodeURIComponent(S.cur)}/${encodeURIComponent(n.id)}`);v.err=null}catch(e){v.err=e.message}
 if(S.drawer?.id===n.id&&S.drawer.tab==='if'){const box=$('#ifBox');if(box){const f=document.activeElement?.id==='ifQ';box.innerHTML=ifBody(n,v);if(f){const i=$('#ifQ');i.focus();i.setSelectionRange(i.value.length,i.value.length)}if(v.sel)ifGraph(n,quiet)}}}
async function ifGraph(n,quiet){const v=IFV[n.id],x=v?.data?.ifaces.find(i=>i.name===v.sel),box=$('#ifChart');if(!x||!box)return;
 const ids=[x.in_id,x.out_id].filter(Boolean);if(!ids.length){box.innerHTML='<p class="mute" style="font-size:13px">이 포트는 트래픽 항목이 없습니다</p>';return}
 let r;if(S.mode==='demo'){box.innerHTML=trafficChart(...demoSeries(n,x,v.hours),x.speed,v.hours);return}
 try{r=await api(`zabbix/history?itemids=${ids.join(',')}&hours=${v.hours}&vt=${x.vt||3}`)}catch(e){box.innerHTML=`<p class="err">${esc(e.message)}</p>`;return}
 box.innerHTML=trafficChart(r.series[x.in_id]||[],r.series[x.out_id]||[],x.speed,v.hours)}
/* 데모: 인터페이스 표 · 트래픽 (데모 모드에서만) */
function demoIfaces(n){const base=ifsOf(n),r=rng(hash(n.id+'tr')),t=Math.floor(Date.now()/30000);const sp=/Te|Eth1|1\/1\//.test(base[0]?.n||'')?1e10:1e9;
 const al=['Uplink','To-Core','AP','PC','Printer','Server','VoIP',''];
 return{at:new Date().toISOString(),ifaces:base.map((i,k)=>{const rr=rng(hash(n.id+k+'x'+t)),load=r()*0.5*sp*(k<2?1.4:0.3);const up=i.st==='up';
  return{name:i.n,alias:k<2?'Uplink-'+(k+1):al[(r()*al.length)|0]+(r()<.5?'-'+(k+1):''),oper:up?1:i.st==='dn'?2:7,speed:sp,in:up?load*(0.7+rr()*0.6):0,out:up?load*0.4*(0.7+rr()*0.6):0,ierr:up&&r()<.05?Math.floor(r()*40):0,oerr:0,in_id:'d'+k,out_id:'e'+k}})}}
function demoSeries(n,x,hours){const N=180,now=Date.now()/1000,a=[],b=[],r=rng(hash(n.id+x.name));for(let i=0;i<N;i++){const tt=now-hours*3600+(i/N)*hours*3600,day=Math.sin((tt/3600-9)/24*Math.PI*2)*0.5+0.6;a.push([tt,Math.max(0,(x.in||x.speed*0.02)*day*(0.8+r()*0.4))]);b.push([tt,Math.max(0,(x.out||x.speed*0.01)*day*(0.8+r()*0.4))])}return[a,b]}
/* 들어옴(파랑 면) · 나감(주황 선) 트래픽 그래프 */
function trafficChart(a,b,speed,hours){const W=700,H=190,P={l:70,r:10,t:10,b:22};if(!a.length&&!b.length)return'<p class="mute" style="font-size:13px">이 기간 기록 없음</p>';
 const all=[...a,...b],t0=Math.min(...all.map(p=>p[0])),t1=Math.max(...all.map(p=>p[0]))||t0+1,mx=Math.max(1,...all.map(p=>p[2]??p[1]))*1.1;
 const X=t=>P.l+(t-t0)/(t1-t0||1)*(W-P.l-P.r),Y=v=>H-P.b-v/mx*(H-P.t-P.b);
 const path=s=>s.map((p,i)=>`${i?'L':'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
 const ticks=[0,.25,.5,.75,1].map(f=>mx*f/1.1);const tl=t=>{const d=new Date(t*1000);return hours>48?`${d.getMonth()+1}/${d.getDate()}`:`${pad(d.getHours())}:${pad(d.getMinutes())}`};
 const avg=s=>s.length?s.reduce((x,p)=>x+p[1],0)/s.length:0,pk=s=>s.length?Math.max(...s.map(p=>p[2]??p[1])):0;
 return`<svg viewBox="0 0 ${W} ${H}" class="tchart" style="width:100%;height:auto;display:block">
 ${ticks.map(v=>`<line x1="${P.l}" x2="${W-P.r}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${P.l-6}" y="${Y(v)+3}" text-anchor="end">${bps(v).replace(' ','')}</text>`).join('')}
 ${[0,.5,1].map(f=>{const t=t0+(t1-t0)*f;return`<text x="${X(t)}" y="${H-5}" text-anchor="${f===0?'start':f===1?'end':'middle'}">${tl(t)}</text>`}).join('')}
 ${speed&&speed<mx?`<line x1="${P.l}" x2="${W-P.r}" y1="${Y(speed)}" y2="${Y(speed)}" class="cap"/>`:''}
 ${a.length?`<path d="${path(a)}L${X(a.at(-1)[0])},${H-P.b}L${X(a[0][0])},${H-P.b}Z" class="ain"/><path d="${path(a)}" class="lin"/>`:''}${b.length?`<path d="${path(b)}" class="lout"/>`:''}</svg>
 <div class="tleg"><span><i class="in"></i>들어옴 평균 ${bps(avg(a))} · 최대 ${bps(pk(a))}</span><span><i class="out"></i>나감 평균 ${bps(avg(b))} · 최대 ${bps(pk(b))}</span>${speed?`<span class="mute">회선 ${spd(speed)}</span>`:''}</div>`}
setInterval(()=>{const d=S.drawer;if(!d||d.tab!=='if'||document.hidden)return;const n=node(d.id);if(n&&isM(n))ifLoad(n,true)},30000);
dr.addEventListener('click',e=>{const d=S.drawer;if(!d||d.tab!=='if')return;const n=node(d.id),v=IFV[d.id];if(!n||!v)return;
 if(e.target.closest('[data-ifdown]')){v.down=!v.down;$('#ifBox').innerHTML=ifBody(n,v);return}
 if(e.target.closest('[data-ifx]')){v.sel=null;$('#ifBox').innerHTML=ifBody(n,v);return}
 const h=e.target.closest('[data-ifh]');if(h){v.hours=+h.dataset.ifh;$('#ifBox').innerHTML=ifBody(n,v);ifGraph(n);return}
 const tr=e.target.closest('tr[data-if]');if(tr){v.sel=tr.dataset.if===v.sel?null:tr.dataset.if;$('#ifBox').innerHTML=ifBody(n,v);if(v.sel)ifGraph(n)}});
dr.addEventListener('input',e=>{if(e.target.id!=='ifQ')return;const d=S.drawer,v=IFV[d?.id];if(!v)return;v.q=e.target.value;const n=node(d.id);const pos=e.target.selectionStart;$('#ifBox').innerHTML=ifBody(n,v);const i=$('#ifQ');i.focus();i.setSelectionRange(pos,pos)});

/* ---------------- 설정 · Zabbix 연결 / 장비 등록 ---------------- */
async function zbxPanel(){const box=$('#zbxBox');if(!box||S.mode!=='live')return;let st,cf=null;
 try{st=await api('zabbix/status?tid='+encodeURIComponent(S.cur))}catch(e){box.innerHTML=`<p class="err" style="margin:0">${esc(e.message)}</p>`;return}
 if(can('admin'))try{cf=await api('zabbix/config')}catch(e){}
 const form=cf?`<form id="zbxForm" class="form" style="margin-top:10px;${st.configured&&st.ok?'display:none':''}"><label>Zabbix 주소<input class="f mono" name="url" value="${esc(cf.url||'')}" placeholder="http://10.0.0.50/zabbix"></label>
  <label>API 토큰<input class="f mono" name="token" type="password" placeholder="${cf.token_set?'저장됨 · 바꿀 때만 입력':'Zabbix → 사용자 설정 → API 토큰'}" autocomplete="off"></label>
  <label class="ck"><input type="checkbox" name="verify" ${cf.verify!==false?'checked':''}> HTTPS 인증서 확인</label>
  <div style="display:flex;gap:6px">${cf.url?'<button class="btn" type="button" id="zbxOff">연결 해제</button>':''}<span class="sp"></span><button class="btn pri">연결 확인 후 저장</button></div>${cf.src==='env'?'<p class="mute" style="font-size:12.5px;margin:0">지금은 환경변수(.env) 값을 쓰는 중 · 여기서 저장하면 이 값이 우선합니다</p>':''}</form>`:'';
 if(!st.configured){box.innerHTML=`<div class="opt"><div><b>연결 안 됨</b><span>장비 응답(ICMP · SSH 포트)만 점검 중 · CPU · 메모리 · 포트 트래픽은 Zabbix 연결 후 표시</span></div><span class="chip">접속 점검</span></div>${form||'<p class="mute" style="margin:6px 0 0;font-size:13px">관리자가 설정합니다</p>'}`;zbxBind();return}
 if(!st.ok){box.innerHTML=`<div class="opt"><div><b>연결 실패</b><span class="mono">${esc(st.url)}</span></div><span class="chip bad">오류</span></div><p class="err" style="margin:6px 0 0">${esc(st.error||'')}</p>${form.replace('display:none','')}`;zbxBind();return}
 const all=st.total&&st.matched===st.total;
 box.innerHTML=`<div class="opt"><div><b>연결됨 · Zabbix ${esc(st.version||'')}</b><span class="mono">${esc(st.url)}</span></div><span class="chip ok">${st.source==='zabbix'?'수집 중':'대기'}</span></div>
 <div class="opt"><div><b>장비 ↔ Zabbix 호스트</b><span>장비 이름과 같은 이름의 Zabbix 호스트를 찾습니다</span></div><span class="chip ${all?'ok':'warn'}">${st.matched}/${st.total}</span></div>
 ${st.missing?.length?`<div style="display:flex;flex-wrap:wrap;gap:5px;margin:8px 0">${st.missing.slice(0,30).map(m=>`<span class="chip warn mono">${esc(m)}</span>`).join('')}${st.missing.length>30?`<span class="chip">외 ${st.missing.length-30}</span>`:''}</div>`:''}
 <div style="display:flex;gap:6px;margin-top:8px">${can('admin')&&st.missing?.length?`<button class="btn pri sm" type="button" id="zbxSync">Zabbix에 장비 등록 (${st.missing.length}대)</button>`:''}${cf?'<button class="btn sm" type="button" id="zbxEdit">연결 설정</button>':''}</div>${form}`;zbxBind()}
function zbxBind(){const f=$('#zbxForm');if(f)f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('.pri');b.disabled=true;b.textContent='확인 중…';
  try{await api('zabbix/config',{method:'PUT',body:JSON.stringify({url:f.url.value.trim(),token:f.token.value.trim(),verify:f.verify.checked})});toast('ok','Zabbix 연결됨','다음 점검 주기부터 Zabbix 값으로 수집합니다');zbxPanel()}catch(err){toast('crit','Zabbix 연결 실패',err.message);b.disabled=false;b.textContent='연결 확인 후 저장'}};
 const off=$('#zbxOff');if(off)off.onclick=()=>confirmDlg('Zabbix 연결 해제','Zabbix 대신 장비 응답(ICMP · SSH 포트)만 점검합니다.','해제',async()=>{try{await api('zabbix/config',{method:'PUT',body:JSON.stringify({url:''})});zbxPanel()}catch(e){toast('crit','실패',e.message)}});
 const ed=$('#zbxEdit');if(ed)ed.onclick=()=>{const f=$('#zbxForm');if(f)f.style.display=f.style.display==='none'?'':'none'};
 const sy=$('#zbxSync');if(sy)sy.onclick=zbxSyncDlg}
async function zbxSyncDlg(){let r;try{r=await api('zabbix/sync/'+encodeURIComponent(S.cur),{method:'POST',body:'{}'})}catch(e){toast('crit','Zabbix',e.message);return}
 const mk=r.rows.filter(x=>x.status==='create'),noip=r.rows.filter(x=>x.status==='no_ip');
 dialog(`<h3>Zabbix에 장비 등록</h3><p class="mute" style="margin:0 0 10px;font-size:13px">새로 만들 호스트 ${mk.length}대 · 이미 있음 ${r.rows.filter(x=>x.status==='exists').length}대${noip.length?` · 관리 IP 없음 ${noip.length}대(건너뜀)`:''}</p>
 <div class="form"><div class="two"><label>SNMP community (v2c)<input class="f mono" name="c" required autocomplete="off" placeholder="장비에 설정된 read community"></label><label>호스트 그룹<input class="f" name="g" value="${esc(r.group)}"></label></div></div>
 <div class="scroll" style="max-height:320px;margin-top:10px"><table class="iftab"><thead><tr><th>장비</th><th>관리 IP</th><th>적용 템플릿</th></tr></thead><tbody>${mk.map(x=>`<tr><td>${esc(x.host)}</td><td class="mono">${esc(x.ip)}</td><td>${x.template?esc(x.template)+(x.icmp?' <span class="mute">+ ICMP Ping</span>':''):x.icmp?'ICMP Ping 만':'<span class="err">템플릿 없음</span>'}</td></tr>`).join('')||'<tr><td colspan="3" class="mute">새로 등록할 장비가 없습니다</td></tr>'}</tbody></table></div>
 ${r.missing_generic?'<p class="err" style="font-size:12.5px">Zabbix에 "Network Generic Device by SNMP" 템플릿이 없어 일부 장비는 ICMP만 감시합니다.</p>':''}
 <div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri" ${mk.length?'':'disabled'}>${mk.length}대 등록</button></div>`,
 async f=>{const b=$('#dlg .pri');b.disabled=true;b.textContent='등록 중…';try{const x=await api('zabbix/sync/'+encodeURIComponent(S.cur),{method:'POST',body:JSON.stringify({apply:true,community:f.c.value.trim(),group:f.g.value.trim()})});
  toast(x.failed.length?'warn':'ok','Zabbix 등록',`등록 ${x.created}대${x.failed.length?` · 실패 ${x.failed.length}대 (${x.failed.slice(0,3).join(', ')})`:''} · 수집이 시작되기까지 몇 분 걸릴 수 있습니다`,[],12000);zbxPanel();return true}catch(e){toast('crit','등록 실패',e.message);b.disabled=false;b.textContent=`${mk.length}대 등록`;return false}})}

/* ---------------- 내 계정 · 비밀번호 변경 ---------------- */
function pwDlg(forced){dialog(`<h3>비밀번호 변경 · ${esc(S.user)}${forced?' (만료 — 바꿔야 계속 쓸 수 있음)':''}</h3><div class="form"><label>현재 비밀번호<input class="f" type="password" name="o" required autocomplete="current-password"></label><label>새 비밀번호 (10자 이상 · 대/소문자 · 숫자 · 특수문자 중 3종류)<input class="f" type="password" name="n" minlength="10" required autocomplete="new-password"></label><label>새 비밀번호 확인<input class="f" type="password" name="n2" minlength="10" required autocomplete="new-password"></label></div><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">변경</button></div>`,
 async f=>{if(f.n.value!==f.n2.value){toast('warn','비밀번호','새 비밀번호가 서로 다릅니다');return false}try{await api('me/password',{method:'POST',body:JSON.stringify({old:f.o.value,new:f.n.value})});toast('ok','비밀번호 변경됨','');if(forced)setTimeout(()=>location.reload(),300);return true}catch(e){toast('crit','변경 실패',e.message);return false}},forced?{lock:true}:undefined)}
