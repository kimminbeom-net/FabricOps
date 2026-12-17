/* FabricOps · 랩 동작 엔진 보강
   1) Cisco ASA · FTD 보안 수준(security-level) — 높은→낮은 허용, 낮은→높은 차단, access-group 이 있으면 ACL 우선,
      same-security-traffic, 상태 기반 응답(ICMP 는 inspect icmp 가 있어야 상태 추적), 다른 인터페이스 주소로의 ping 거부
   2) 로드밸런서 실제 분산 — F5 · NetScaler · Alteon · A10 · Piolink PAS-K · FortiADC
      VIP 가 ARP 에 응답하고, 서비스 포트가 맞으면 헬스체크(실제 도달성)로 살아 있는 real 서버 중 하나로 목적지 변환.
      분산 방식: round-robin · least-connections · weighted · source-hash. 요청 수 · 상태는 각 벤더 show 명령에 표시. */
'use strict';

/* ======================= 1. ASA 보안 수준 ======================= */
function asaGate(C,cur,c,inX,outX,pk,stateful){const A=c._asa;if(!A||!inX||!outX)return null;const I=A.if||{};const fi=I[inX.name],fo=I[outX.name];
 if(!fi?.name)return{drop:`${inX.name} 에 nameif 가 없어 ASA가 트래픽을 받지 않습니다`};if(!fo?.name)return{drop:`${outX.name} 에 nameif 가 없어 ASA가 트래픽을 내보내지 않습니다`};
 const si=fi.sec??0,so=fo.sec??0,tag=`${fi.name}(${si}) → ${fo.name}(${so})`;
 if(stateful&&!(pk.proto==='icmp'&&!A.icmp))return{why:`상태 기반: 기존 연결의 응답 (${tag})`};
 if(inX.name===outX.name&&!A.intra)return{drop:`같은 인터페이스로 되돌아 나가는 트래픽은 same-security-traffic permit intra-interface 가 있어야 합니다 (${fi.name})`};
 if(inX.ref.ain)return{why:`access-group ${inX.ref.ain} 허용 → 보안 수준 대신 ACL 적용 (${tag})`,conn:{k:[pk.proto,pk.src,pk.dst,pk.port||''].join('|'),proto:pk.proto,o:fo.name,s:pk.dst,dp:pk.port,i:fi.name,d:pk.src,n:1}};
 const cn=()=>{const k=[pk.proto,pk.src,pk.dst,pk.port||''].join('|');const o=ASACONN[cur]?.[k];return{k,proto:pk.proto,o:fo.name,s:pk.dst,dp:pk.port,i:fi.name,d:pk.src,n:(o?.n||0)+1}};
 if(si>so)return{why:`보안 수준 ${tag} 높은→낮은 허용`,conn:cn()};
 if(si===so&&inX.name!==outX.name){if(A.inter)return{why:`보안 수준 같음 ${tag} — same-security-traffic permit inter-interface 로 허용`,conn:cn()};return{drop:`보안 수준이 같은 인터페이스 사이 ${tag} 는 기본 차단 (same-security-traffic permit inter-interface 필요)`}}
 const icmpNote=stateful&&pk.proto==='icmp'?' — ICMP 응답은 inspect icmp 가 없으면 상태 추적이 안 돼 새 트래픽으로 검사됩니다':'';
 return{drop:`보안 수준 ${tag} 낮은→높은 차단. ${fi.name} 에 access-list 를 만들고 access-group … in interface ${fi.name} 로 허용해야 합니다${icmpNote}`}}
/* to-the-box: ASA는 들어온 인터페이스의 주소만 응답 */
function asaBox(C,cur,c,inX,pk){if(!c._asa||!inX)return null;const own=(C.IF[cur]||[]).some(x=>x.ip===pk.dst);if(!own||inX.ip===pk.dst)return null;return`ASA는 다른 인터페이스(${pk.dst}) 주소로 오는 트래픽에 응답하지 않습니다 — ${inX.name} 의 주소 ${inX.ip} 로 시험하세요`}
/* ASA CLI: same-security-traffic · inspect icmp 기록 */
{const sp=V4.asa,_cli=sp.cli,_conf=sp.confFn;
 sp.cli=(s,t,c,line)=>{const l=line.trim(),A=asaOf(c);let m;
  if(m=l.match(/^(no\s+)?same-security-traffic permit (inter|intra)-interface$/i)){A[m[2].toLowerCase()]=!m[1];labChanged(t);return''}
  if(m=l.match(/^(no\s+)?inspect icmp\b/i)){A.icmp=!m[1];labChanged(t);return''}
  if(m=l.match(/^(no\s+)?fixup protocol icmp$/i)){A.icmp=!m[1];labChanged(t);return''}
  if(/^policy-map (global_policy|\S+)$/i.test(l)){S4(s).pm=true;return''}if(S4(s).pm&&/^class \S+$/i.test(l))return'';if(S4(s).pm&&/^(exit|end)$/i.test(l)){S4(s).pm=false;if(/^end$/i.test(l))return _cli(s,t,c,'end');return''}
  if(S4(s).pm&&/^(no\s+)?inspect \S+/i.test(l))return'';
  if(/^show (run|running-config) same-security-traffic$/i.test(l))return[A.inter?'same-security-traffic permit inter-interface':'',A.intra?'same-security-traffic permit intra-interface':''].filter(Boolean).join('\n');
  if(/^show conn( .*)?$/i.test(l)){const L=Object.values(ASACONN[s.node.id]||{});return`${L.length} in use, ${L.length} most used\n`+L.map(x=>`${x.proto.toUpperCase()} ${x.o} ${x.s}${x.sp?':'+x.sp:''} ${x.i} ${x.d}${x.dp?':'+x.dp:''}, idle 0:00:0${x.n%10}, bytes ${x.n*84}, flags ${x.proto==='tcp'?'UIO':'-'}`).join('\n')}
  return _cli(s,t,c,line)};
 sp.confFn=(t,id)=>{const A=asaOf(t.lab.cfg[id]);return _conf(t,id)+[A.inter?'\nsame-security-traffic permit inter-interface':'',A.intra?'\nsame-security-traffic permit intra-interface':'','\npolicy-map global_policy\n class inspection_default\n  inspect ftp\n  inspect dns preset_dns_map\n  inspect sip\n  inspect tftp'+(A.icmp?'\n  inspect icmp':'')].join('')};
 sp.help+=`\n  보안 수준: 높은→낮은 자동 허용 · 낮은→높은은 access-group 필요 · same-security-traffic permit inter-interface\n  ping 응답까지 통과시키려면: policy-map global_policy → class inspection_default → inspect icmp · show conn`}
const ASACONN={};

/* ======================= 2. 로드밸런서 ======================= */
const LBST={};   /* 장비별 VIP 통계 {dev:{vipKey:{rr,hits:{rip:n},conns:{rip:n}}}} */
const lbMeth=m=>{m=String(m||'').toLowerCase();if(/least|leastconn|lc\b|^lc$|leastconnection/.test(m))return'lc';if(/hash|source|ip-hash|sourceip|persist/.test(m))return'hash';if(/weight|wrr|ratio/.test(m))return'wrr';return'rr'};
/* F5 LTM 구조 */
const f5L=c=>{const F=f5Of(c);return F.ltm||(F.ltm={node:{},pool:{},virtual:{}})};
function f5Members(txt){const out=[];const m=txt.match(/members\s+(?:add\s+|replace-all-with\s+)?\{(.*)\}/);if(!m)return out;const body=m[1];
 for(const x of body.matchAll(/([A-Za-z0-9_.\-/]+):(\d+)(\s*\{[^{}]*\})?/g))out.push({ref:x[1].replace(/^\/Common\//,''),port:+x[2],opt:x[3]||''});return out}
function f5Cmd(c,raw){const L=f5L(c);let m;const kv=(s,k)=>{const r=s.match(new RegExp('\\b'+k+'\\s+(\\S+)'));return r?r[1].replace(/[{}]/g,''):null};
 if(m=raw.match(/^(create|modify) ltm node (\S+)(.*)$/i)){const n=L.node[m[2]]||(L.node[m[2]]={state:'up'});const a=kv(m[3],'address');if(a)n.addr=a;const st=kv(m[3],'state'),se=kv(m[3],'session');if(st)n.state=st;if(se)n.session=se;return true}
 if(m=raw.match(/^delete ltm node (\S+)$/i)){delete L.node[m[1]];return true}
 if(m=raw.match(/^(create|modify) ltm pool (\S+)(.*)$/i)){const p=L.pool[m[2]]||(L.pool[m[2]]={members:[],mode:'round-robin',monitor:''});const r=m[3];
  if(/members\s+(replace-all-with|\{)/.test(r)||m[1].toLowerCase()==='create')p.members=[];
  if(/members\s+delete/.test(r)){const del=f5Members(r.replace('members delete','members add'));p.members=p.members.filter(x=>!del.some(d=>d.ref===x.ref&&d.port===x.port));}
  else for(const x of f5Members(r)){if(!p.members.some(y=>y.ref===x.ref&&y.port===x.port))p.members.push({ref:x.ref,port:x.port,ratio:+(x.opt.match(/ratio\s+(\d+)/)?.[1]||1),down:/session user-disabled|state user-down/.test(x.opt)})}
  const md=kv(r,'load-balancing-mode');if(md)p.mode=md;const mo=kv(r,'monitor');if(mo)p.monitor=mo;return true}
 if(m=raw.match(/^delete ltm pool (\S+)$/i)){delete L.pool[m[1]];return true}
 if(m=raw.match(/^(create|modify) ltm virtual (\S+)(.*)$/i)){const v=L.virtual[m[2]]||(L.virtual[m[2]]={enabled:true});const d=kv(m[3],'destination');if(d){const x=d.replace(/^\/Common\//,'').match(/^(\d+\.\d+\.\d+\.\d+)[:.](\d+|any)$/);if(x){v.ip=x[1];v.port=x[2]==='any'?0:+x[2]}}const p=kv(m[3],'pool');if(p)v.pool=p;if(/\bdisabled\b/.test(m[3]))v.enabled=false;if(/\benabled\b/.test(m[3]))v.enabled=true;const pr=kv(m[3],'ip-protocol');if(pr)v.proto=pr;return true}
 if(m=raw.match(/^delete ltm virtual (\S+)$/i)){delete L.virtual[m[1]];return true}
 return false}
/* NetScaler 구조 (objs 원문에서 해석) */
function nsModel(c){const N=nsOf(c),srv={},svc={},sg={},vs={};const fl=(w,k)=>{const i=w.findIndex(x=>x.toLowerCase()==='-'+k.toLowerCase());return i>=0?w[i+1]:null};
 for(const raw of N.objs){const w=raw.split(/\s+/),k=w[0].toLowerCase(),o=(w[1]||'').toLowerCase();
  if(k==='add'&&o==='server')srv[w[2]]={ip:w[3],ena:true};
  else if(k==='add'&&o==='service')svc[w[2]]={srv:w[3],proto:w[4],port:+w[5],ena:true};
  else if(k==='add'&&o==='servicegroup')sg[w[2]]={proto:w[3],members:[]};
  else if(k==='bind'&&o==='servicegroup'&&sg[w[2]])sg[w[2]].members.push({srv:w[3],port:+w[4],w:+(fl(w,'weight')||1)});
  else if(k==='add'&&o==='lb'&&(w[2]||'').toLowerCase()==='vserver')vs[w[3]]={proto:w[4],ip:w[5],port:+w[6],meth:fl(w,'lbMethod')||'LEASTCONNECTION',binds:[],ena:true};
  else if(k==='set'&&o==='lb'&&vs[w[3]]){const m=fl(w,'lbMethod');if(m)vs[w[3]].meth=m}
  else if(k==='bind'&&o==='lb'&&vs[w[3]])vs[w[3]].binds.push({name:w[4],w:+(fl(w,'weight')||1)});
  else if(k==='unbind'&&o==='lb'&&vs[w[3]])vs[w[3]].binds=vs[w[3]].binds.filter(b=>b.name!==w[4]);
  else if((k==='disable'||k==='enable')&&o==='server'&&srv[w[2]])srv[w[2]].ena=k==='enable';
  else if((k==='disable'||k==='enable')&&o==='service'&&svc[w[2]])svc[w[2]].ena=k==='enable';
  else if((k==='disable'||k==='enable')&&o==='lb'&&vs[w[3]])vs[w[3]].ena=k==='enable';
  else if(k==='rm'&&o==='lb'&&vs[w[3]])delete vs[w[3]];else if(k==='rm'&&o==='service')delete svc[w[2]];else if(k==='rm'&&o==='server')delete srv[w[2]]}
 return{srv,svc,sg,vs}}
/* A10 구조 */
const a10=c=>c._a10||(c._a10={srv:{},sg:{},vs:{}});
/* FortiADC 구조 */
const adc=c=>c._adc||(c._adc={});

/* 장비 하나의 VIP 목록(공통 형식) */
function lbList(c){const out=[];
 if(c._f5?.ltm){const L=c._f5.ltm;for(const[n,v]of Object.entries(L.virtual)){if(!v.ip)continue;const P=L.pool[v.pool];out.push({key:'f5:'+n,name:n,ip:v.ip,port:v.port||0,proto:v.proto||'tcp',ena:v.enabled!==false,meth:lbMeth(P?.mode),reals:(P?.members||[]).map(m=>{const nd=L.node[m.ref];const ip=nd?.addr||(ip2n(m.ref)!=null?m.ref:null);return{name:m.ref+':'+m.port,ip,port:m.port,w:m.ratio||1,ena:!m.down&&!(nd&&(/user-down/.test(nd.state||'')||/user-disabled/.test(nd.session||'')))}}).filter(r=>r.ip),pool:v.pool})}}
 if(c._ns){const M=nsModel(c);for(const[n,v]of Object.entries(M.vs)){const reals=[];for(const b of v.binds){const s=M.svc[b.name];if(s){const sv=M.srv[s.srv];reals.push({name:b.name,ip:sv?.ip||(ip2n(s.srv)!=null?s.srv:null),port:s.port,w:b.w,ena:s.ena&&(sv?.ena!==false)});continue}const g=M.sg[b.name];if(g)for(const m of g.members){const sv=M.srv[m.srv];reals.push({name:`${b.name}/${m.srv}:${m.port}`,ip:sv?.ip||(ip2n(m.srv)!=null?m.srv:null),port:m.port,w:m.w,ena:sv?.ena!==false})}}
  out.push({key:'ns:'+n,name:n,ip:v.ip,port:v.port,proto:/udp|dns/i.test(v.proto)?'udp':'tcp',ena:v.ena,meth:lbMeth(v.meth),reals:reals.filter(r=>r.ip)})}}
 if(c._al){const A=c._al;for(const[i,v]of Object.entries(A.virt||{})){if(!v.vip)continue;for(const[p,sv]of Object.entries(v.svc||{})){const g=A.group[sv.group]||{};out.push({key:`al:${i}:${p}`,name:`virt ${i} service ${p}`,ip:v.vip,port:+p||({http:80,https:443}[p]||0),proto:'tcp',ena:!!v.ena,meth:lbMeth(g.metric||'leastconns'),reals:(g.add||[]).map(r=>({name:'real '+r,id:r,ip:A.real[r]?.rip,port:+(sv.rport||p)||80,w:1,ena:!!A.real[r]?.ena})).filter(r=>r.ip)})}}}
 if(c._a10){const X=c._a10;for(const[n,v]of Object.entries(X.vs)){for(const[p,vp]of Object.entries(v.ports||{})){const g=X.sg[vp.sg]||{};out.push({key:`a10:${n}:${p}`,name:`${n} port ${p}`,ip:v.ip,port:+p,proto:/udp/.test(vp.proto)?'udp':'tcp',ena:v.ena!==false,meth:lbMeth(g.method),reals:(g.members||[]).map(m=>({name:`${m.srv}:${m.port}`,ip:X.srv[m.srv]?.ip,port:m.port,w:1,ena:X.srv[m.srv]?.ena!==false})).filter(r=>r.ip),sg:vp.sg})}}}
 if(c._pl){const L=c._pl;for(const[n,b]of Object.entries(L.slb||{})){if(!b.vip)continue;for(const vip of String(b.vip).split(','))for(const vp of String(b.vport||'').split(','))out.push({key:`pl:${n}:${vip}:${vp}`,name:`slb ${n}`,ip:vip,port:+vp||0,proto:/udp/i.test(b.proto||'')?'udp':'tcp',ena:b.status==='enable',meth:lbMeth(b.lb),reals:(b.real||[]).map(r=>({name:'real '+r,id:r,ip:L.real[r]?.rip,port:+(L.real[r]?.rport||vp)||80,w:+(L.real[r]?.weight||1),ena:L.real[r]?.status==='enable'})).filter(r=>r.ip)})}}
 if(c._adc){const D=c._adc,RS=D['load-balance real-server']||{},PL=D['load-balance pool']||{},VS=D['load-balance virtual-server']||{};
  for(const[n,v]of Object.entries(VS)){const ip=v.address||v.ip;if(!ip)continue;const P=PL[v.pool]||{};const mem=Object.values(P.pool_member||{});
   out.push({key:'adc:'+n,name:n,ip,port:+(v.port||80),proto:'tcp',ena:(v.status||'enable')==='enable',meth:lbMeth(v['load-balance-method']||P['load-balance-method']),reals:mem.map(m=>{const r=RS[m.real_server||m['real-server']];return{name:(m.real_server||m['real-server'])+':'+(m.port||80),ip:r?.ip||r?.address,port:+(m.port||80),w:+(m.weight||1),ena:(m.status||'enable')==='enable'&&(r?.status||'enable')==='enable'}}).filter(r=>r.ip)})}}
 return out}
/* VIP 소유(ARP 응답): 같은 대역의 인터페이스로 */
{const _lc=labCompute;labCompute=function(t,failN,failL){const R=_lc(t,failN,failL);if(R._lbo)return R;R._lbo=1;R._hc={};R._lbv={};
 for(const[id,c]of Object.entries(R.cfg)){if(R.failN?.has?.(id))continue;const L=lbList(c);if(!L.length)continue;R._lbv[id]=L;
  for(const v of L){if(!v.ena)continue;const x=(R.IF[id]||[]).find(y=>y.up&&y.ip&&netOf(y.ip,y.len)===netOf(v.ip,y.len))||(R.IF[id]||[]).find(y=>y.up&&y.ip===v.ip);if(!x)continue;
   const os=R.owner[v.ip]=R.owner[v.ip]||[];if(!os.some(o=>o.id===id))os.push({id,x:Object.assign({},x,{ip:v.ip,vip:true})})}}
 return R}}
/* 헬스체크: LB 에서 real 까지 실제로 닿는가 */
function lbHealth(t,C,id,r,failN,failL,depth){const k=id+'|'+r.ip;if(k in C._hc)return C._hc[k];C._hc[k]={up:false,why:'검사 중'};
 if(!r.ena)return C._hc[k]={up:false,why:'관리자 비활성'};const o=(C.owner[r.ip]||[]).find(z=>!z.x.vip);if(!o){const dn=Object.entries(C.cfg).find(([nid,cc])=>failN.has(nid)&&(Object.values(cc.ports).some(p=>p.ip===r.ip)||Object.values(cc.svis||{}).some(p=>p.ip===r.ip)));return C._hc[k]={up:false,why:dn?`서버 ${C.cfg[dn[0]].host} 다운 — 헬스체크 응답 없음`:'이 주소를 가진 장비 없음'}}
 if(failN.has(o.id))return C._hc[k]={up:false,why:'서버 다운'};
 const src=(C.IF[id]||[]).find(x=>x.up&&x.ip&&!x.vip)?.ip;const u=labTrace(t,id,r.ip,{proto:'icmp',src,dst:r.ip},failN,failL,{depth:(depth||0)+1,raw:true,nolb:true});
 return C._hc[k]=u.ok?{up:true,why:'응답'}:{up:false,why:'헬스체크 실패 — '+u.why}}
/* 패킷이 LB 에 도착했을 때 */
function lbIn(t,C,cur,pk,failN,failL,depth){const L=C._lbv?.[cur];if(!L)return null;const hit=L.filter(v=>v.ip===pk.dst);if(!hit.length)return null;
 if(pk.reply)return null;
 if(!hit.some(v=>v.ena))return{drop:`VIP ${pk.dst} 이(가) 비활성 상태입니다`};
 if(pk.proto==='icmp')return{arrive:`VIP ${pk.dst} 가 ICMP 에 응답`};
 const v=hit.find(x=>x.ena&&(x.port===0||x.port===pk.port)&&(x.proto===pk.proto||!pk.proto));if(!v)return{drop:`VIP ${pk.dst} 에 ${pk.proto}/${pk.port} 서비스가 없습니다 (설정된 포트: ${hit.map(x=>x.port||'any').join(', ')})`};
 const H=v.reals.map(r=>({r,h:lbHealth(t,C,cur,r,failN,failL,depth)}));const up=H.filter(x=>x.h.up);
 if(!up.length)return{drop:`${v.name}: 살아 있는 real 서버가 없습니다 (${H.map(x=>`${x.r.ip} ${x.h.why}`).join(' · ')||'real 서버 미지정'})`};
 const st=(LBST[cur]=LBST[cur]||{})[v.key]=(LBST[cur]||{})[v.key]||{rr:0,hits:{},conns:{}};let pick;
 if(v.meth==='hash')pick=up[hash(pk.src)%up.length];
 else if(v.meth==='lc')pick=up.slice().sort((a,b)=>((st.conns[a.r.ip]||0)/(a.r.w||1))-((st.conns[b.r.ip]||0)/(b.r.w||1))||up.indexOf(a)-up.indexOf(b))[0];
 else if(v.meth==='wrr'){const ring=up.flatMap(x=>Array(Math.max(1,x.r.w||1)).fill(x));pick=ring[st.rr++%ring.length]}
 else pick=up[st.rr++%up.length];
 st.hits[pick.r.ip]=(st.hits[pick.r.ip]||0)+1;st.conns[pick.r.ip]=(st.conns[pick.r.ip]||0)+1;
 const ml={rr:'round-robin',lc:'least-connections',wrr:'weighted round-robin',hash:'source-IP hash'}[v.meth];
 return{dst:pick.r.ip,port:pick.r.port,how:`SLB ${v.name} ${pk.dst}:${pk.port} → ${pick.r.ip}:${pick.r.port} (${ml} · 정상 ${up.length}/${v.reals.length})`}}
/* 벤더 show 에서 쓰는 상태 */
function lbStatus(t,id){const fl=labFails(t);const C=labCompute(t,...fl);const L=C._lbv?.[id]||[];return L.map(v=>({...v,reals:v.reals.map(r=>({...r,h:lbHealth(t,C,id,r,fl[0],fl[1],0),hits:LBST[id]?.[v.key]?.hits[r.ip]||0})),hits:Object.values(LBST[id]?.[v.key]?.hits||{}).reduce((a,b)=>a+b,0),vipUp:!!(C.owner[v.ip]||[]).some(o=>o.id===id)}))}

/* ---- 벤더별 CLI 보강 ---- */
/* F5 tmsh */
{const sp=V4.tmos,_cli=sp.cli,_conf=sp.confFn;
 sp.cli=(s,t,c,line)=>{const S=S4(s);let raw=line.trim();const tm=S.tm||/^tmsh\s+/i.test(raw);const r2=raw.replace(/^tmsh\s+/i,'');let m;
  if(tm&&/^(create|modify|delete) ltm (node|pool|virtual)\b/i.test(r2)){f5Cmd(c,r2);labChanged(t);return''}
  if(tm&&(m=r2.match(/^show ltm pool(?: (\S+))?(?: members)?$/i))){const st=lbStatus(t,s.node.id);const L=f5L(c);const names=m[1]?[m[1]]:Object.keys(L.pool);
   return names.map(pn=>{const P=L.pool[pn];if(!P)return`01020036:3: The requested pool (/Common/${pn}) was not found.`;const v=st.find(x=>x.pool===pn);const rs=v?.reals||P.members.map(x=>({name:x.ref+':'+x.port,h:{up:false,why:'VIP 없음'},hits:0}));const avail=rs.filter(x=>x.h.up).length;
    return`-------------------------------------------------------------\nLtm::Pool: ${pn}\n-------------------------------------------------------------\nStatus\n  Availability : ${avail?'available':'offline'}\n  State        : enabled\n  Reason       : ${avail?`The pool is available (${avail}/${rs.length} members up)`:'The children pool member(s) are down'}\n  Load Balancing Mode : ${P.mode}\n\n  Ltm::Pool Member: ${''}\n`+rs.map(x=>`  | ${x.name.padEnd(22)} ${(x.h.up?'available':'offline').padEnd(10)} Total Requests ${String(x.hits).padStart(5)}  ${x.h.up?'':'('+x.h.why+')'}`).join('\n')}).join('\n')}
  if(tm&&(m=r2.match(/^show ltm virtual(?: (\S+))?$/i))){const st=lbStatus(t,s.node.id).filter(v=>v.key.startsWith('f5:')&&(!m[1]||v.name===m[1]));return st.map(v=>`------------------------------------------------------------------\nLtm::Virtual Server: ${v.name}\n------------------------------------------------------------------\nStatus\n  Availability     : ${!v.ena?'unknown':v.reals.some(r=>r.h.up)?'available':'offline'}\n  State            : ${v.ena?'enabled':'disabled'}\n  Destination      : ${v.ip}:${v.port||'any'}\n  Pool             : ${v.pool||'-'}\nTraffic\n  Total Requests   : ${v.hits}`).join('\n')||'(ltm virtual 없음)'}
  if(tm&&(m=r2.match(/^list ltm (node|pool|virtual)(?: (\S+))?$/i))){const L=f5L(c),o=L[m[1].toLowerCase()];return Object.entries(o).filter(([n])=>!m[2]||n===m[2]).map(([n,x])=>f5Text(m[1].toLowerCase(),n,x,L)).join('\n')||''}
  return _cli(s,t,c,line)};
 sp.confFn=(t,id)=>{const L=f5L(t.lab.cfg[id]);const base=_conf(t,id).split('\n').filter(x=>!/^ltm (node|pool|virtual)\b/.test(x)).join('\n');return base+['node','pool','virtual'].flatMap(k=>Object.entries(L[k]).map(([n,x])=>'\n'+f5Text(k,n,x,L))).join('')};
 sp.help=sp.help.replace('(VIP · 풀은 문구로 저장되며 부하분산 동작은 계산하지 않습니다)','  modify ltm pool P1 load-balancing-mode least-connections-member · modify ltm node N1 state user-down · show ltm pool P1 members · show ltm virtual\n  (VIP 로 보낸 TCP/UDP 는 헬스체크로 살아 있는 멤버에 실제로 분산됩니다)')}
function f5Text(k,n,x,L){if(k==='node')return`ltm node ${n} {\n    address ${x.addr||''}${x.state&&x.state!=='up'?`\n    state ${x.state}`:''}${x.session?`\n    session ${x.session}`:''}\n}`;
 if(k==='pool')return`ltm pool ${n} {\n    load-balancing-mode ${x.mode}\n    members {\n${x.members.map(m=>`        ${m.ref}:${m.port} {\n            address ${L?.node?.[m.ref]?.addr||m.ref}${m.ratio>1?`\n            ratio ${m.ratio}`:''}\n        }`).join('\n')}\n    }${x.monitor?`\n    monitor ${x.monitor}`:''}\n}`;
 return`ltm virtual ${n} {\n    destination ${x.ip}:${x.port||'any'}\n    ip-protocol ${x.proto||'tcp'}${x.pool?`\n    pool ${x.pool}`:''}${x.enabled===false?'\n    disabled':''}\n    profiles {\n        tcp { }\n    }\n}`}
/* NetScaler */
{const sp=V4.netscaler,_cli=sp.cli;
 sp.cli=(s,t,c,line)=>{const raw=line.trim();const w=raw.split(/\s+/),k=(w[0]||'').toLowerCase();let m;
  if(/^(enable|disable)$/.test(k)&&/^(server|service|lb)$/i.test(w[1]||'')){nsOf(c).objs.push(raw);labChanged(t);return' Done'}
  if(m=raw.match(/^show lb vserver(?: (\S+))?$/i)){const st=lbStatus(t,s.node.id).filter(v=>v.key.startsWith('ns:')&&(!m[1]||v.name===m[1]));if(!st.length)return m[1]?'ERROR: No such resource':' Done';
   return st.map((v,i)=>`${m[1]?'':(i+1)+')\t'}${v.name} (${v.ip}:${v.port}) - ${nsModel(c).vs[v.name]?.proto||'HTTP'}\tType: ADDRESS\n\tState: ${!v.ena?'OUT OF SERVICE':v.reals.some(r=>r.h.up)?'UP':'DOWN'}\n\tEffective State: ${v.reals.some(r=>r.h.up)?'UP':'DOWN'}\n\tLB Method: ${nsModel(c).vs[v.name]?.meth||'LEASTCONNECTION'}\n\tHits: ${v.hits}\n${v.reals.map((r,j)=>`${j+1}) ${r.name} (${r.ip}: ${r.port}) - State : ${r.h.up?'UP':'DOWN'}\tWeight: ${r.w}\tHits: ${r.hits}${r.h.up?'':'  ('+r.h.why+')'}`).join('\n')}`).join('\n\n')+'\n Done'}
  if(m=raw.match(/^show service(?: (\S+))?$/i)){const M=nsModel(c);const st=lbStatus(t,s.node.id);const hp=ip=>{for(const v of st)for(const r of v.reals)if(r.ip===ip)return r.h;return null};
   return Object.entries(M.svc).filter(([n])=>!m[1]||n===m[1]).map(([n,x],i)=>{const ip=M.srv[x.srv]?.ip||x.srv,h=hp(ip);return`${i+1})\t${n} (${ip}:${x.port}) - ${x.proto}\tState: ${!x.ena?'OUT OF SERVICE':h?.up?'UP':'DOWN'}`}).join('\n')+'\n Done'}
  return _cli(s,t,c,line)};
 sp.help+='\n  분산 방식: add lb vserver VS1 HTTP 10.0.10.100 80 -lbMethod ROUNDROBIN|LEASTCONNECTION|SOURCEIPHASH · disable server S1 · show lb vserver VS1 · show service (VIP 로 보낸 트래픽이 실제로 분산됩니다)'}
/* Alteon: 상태 · 통계 */
{const sp=V4.alteon,_cli=sp.cli;
 sp.cli=(s,t,c,line)=>{const raw=line.trim();let m;
  if(m=raw.match(/^\/(?:i|info)\/slb\/(?:dump|virt)$/i)||/^\/(?:i|info)\/slb\/real$/i.test(raw)){const st=lbStatus(t,s.node.id).filter(v=>v.key.startsWith('al:'));if(/real$/i.test(raw)){const seen={};for(const v of st)for(const r of v.reals)seen[r.id]=r;return Object.values(seen).map(r=>`${r.id}: ${r.ip}, ${r.h.up?'UP':'DOWN'}${r.h.up?'':' ('+r.h.why+')'}, health ${r.h.up?'icmp':'failed'}`).join('\n')||'(real 없음)'}
   return st.map(v=>`${v.name.replace('virt ','').replace(/ service \S+/,'')}: IP4 ${v.ip}, ${v.ena?'enabled':'disabled'}\n    ${v.port}: rport ${v.reals[0]?.port||v.port}, metric ${{rr:'roundrobin',lc:'leastconns',wrr:'weighted',hash:'hash'}[v.meth]}\n`+v.reals.map(r=>`        ${r.id}: ${r.ip}, ${r.h.up?'UP':'DOWN'}${r.h.up?'':' ('+r.h.why+')'}, sessions ${r.hits}`).join('\n')).join('\n')||'(가상 서버 없음)'}
  if(/^\/(?:s|stats)\/slb\/(?:real|virt)(?: \S+)?$/i.test(raw)){const st=lbStatus(t,s.node.id).filter(v=>v.key.startsWith('al:'));return st.map(v=>`Virtual server ${v.name}: total sessions ${v.hits}\n`+v.reals.map(r=>`  Real ${r.id} ${r.ip}: total sessions ${r.hits}`).join('\n')).join('\n')}
  return _cli(s,t,c,line)};
 sp.help+='\n  분산 상태: /i/slb/dump · /i/slb/real · /s/slb/virt (metric roundrobin|leastconns|hash · VIP 로 보낸 트래픽이 실제로 분산)'}
/* A10 ACOS: slb 하위 모드 */
{const sp=V4.acos,_cli=sp.cli,_pr=sp.promptFn,_conf=sp.confFn;
 sp.cli=(s,t,c,line)=>{const S=S4(s),X=a10(c);const raw=line.trim();let m;
  if(m=raw.match(/^slb server (\S+) (\S+)$/i)){if(ip2n(m[2])==null)return'% Invalid IP';X.srv[m[1]]=X.srv[m[1]]||{ports:[],ena:true};X.srv[m[1]].ip=m[2];S.ax={k:'srv',n:m[1]};labChanged(t);return''}
  if(m=raw.match(/^slb service-group (\S+)(?: (tcp|udp))?$/i)){X.sg[m[1]]=X.sg[m[1]]||{proto:m[2]||'tcp',members:[],method:'round-robin'};S.ax={k:'sg',n:m[1]};labChanged(t);return''}
  if(m=raw.match(/^slb virtual-server (\S+) (\S+)(?: \S+)?$/i)){X.vs[m[1]]=X.vs[m[1]]||{ports:{},ena:true};X.vs[m[1]].ip=m[2];S.ax={k:'vs',n:m[1]};labChanged(t);return''}
  if(S.ax){const a=S.ax;
   if(/^exit$/i.test(raw)){if(a.k==='vport'){S.ax={k:'vs',n:a.n};return''}S.ax=null;return''}if(/^end$/i.test(raw)){S.ax=null;return _cli(s,t,c,'end')}
   if(a.k==='srv'){if(m=raw.match(/^port (\d+) (tcp|udp)$/i)){X.srv[a.n].ports.push({port:+m[1],proto:m[2]});return''}if(/^disable$/i.test(raw)){X.srv[a.n].ena=false;labChanged(t);return''}if(/^enable$/i.test(raw)){X.srv[a.n].ena=true;labChanged(t);return''}if(/^(health-check|weight|conn-limit)/i.test(raw))return''}
   if(a.k==='sg'){const g=X.sg[a.n];if(m=raw.match(/^member (\S+) (\d+)$/i)){if(!X.srv[m[1]])return`% slb server ${m[1]} 이(가) 없습니다`;if(!g.members.some(x=>x.srv===m[1]&&x.port===+m[2]))g.members.push({srv:m[1],port:+m[2]});labChanged(t);return''}
    if(m=raw.match(/^no member (\S+) (\d+)$/i)){g.members=g.members.filter(x=>!(x.srv===m[1]&&x.port===+m[2]));labChanged(t);return''}if(m=raw.match(/^method (\S+)$/i)){g.method=m[1];labChanged(t);return''}if(/^(health-check|stats-data)/i.test(raw))return''}
   if(a.k==='vs'){if(m=raw.match(/^port (\d+) (\S+)$/i)){const V=X.vs[a.n];V.ports[m[1]]=V.ports[m[1]]||{proto:m[2].toLowerCase()};S.ax={k:'vport',n:a.n,p:m[1]};labChanged(t);return''}if(/^disable$/i.test(raw)){X.vs[a.n].ena=false;labChanged(t);return''}if(/^enable$/i.test(raw)){X.vs[a.n].ena=true;labChanged(t);return''}}
   if(a.k==='vport'){const P=X.vs[a.n].ports[a.p];if(m=raw.match(/^service-group (\S+)$/i)){if(!X.sg[m[1]])return`% slb service-group ${m[1]} 이(가) 없습니다`;P.sg=m[1];labChanged(t);return''}if(/^(source-nat|template|aflex|access-list)/i.test(raw))return''}
   return`% Invalid input detected (slb ${a.k==='srv'?'server':a.k==='sg'?'service-group':'virtual-server'} 모드)`}
  if(/^(do )?show run(ning-config)?$/i.test(raw)&&!S.ax)return cfgTextOf(t,s.node.id);
  if(/^show slb virtual-server( \S+)?( detail)?$/i.test(raw)){const st=lbStatus(t,s.node.id).filter(v=>v.key.startsWith('a10:'));return'Total Number of Virtual Services configured: '+st.length+'\nVirtual Server Name      IP              Current    Total      Request  Response Peak\nService-Group            Service         connection connection packets  packets  connection\n----------------------------------------------------------------------------------------\n'+st.map(v=>`*${v.name.split(' ')[0]}(${v.reals.some(r=>r.h.up)?'A':'D'})     ${v.ip.padEnd(16)}0          ${String(v.hits).padEnd(11)}${v.hits}        ${v.hits}        1\n  port ${v.port}  ${v.sg||''}\n`+v.reals.map(r=>`    ${r.name.padEnd(20)}${r.h.up?'Up':'Down'}  hits ${r.hits}${r.h.up?'':'  ('+r.h.why+')'}`).join('\n')).join('\n')}
  if(/^show slb server( \S+)?$/i.test(raw)){const st=lbStatus(t,s.node.id);const seen={};for(const v of st)for(const r of v.reals)seen[r.name]=r;return'Total Number of Servers configured: '+Object.keys(X.srv).length+'\n                   Curr-conn  Total-conn  Fwd-pkt  Rev-pkt  Peak-conn  State\n----------------------------------------------------------------------------\n'+Object.entries(X.srv).map(([n,x])=>{const r=Object.values(seen).find(y=>y.ip===x.ip);return`${n.padEnd(19)}0          ${String(r?.hits||0).padEnd(12)}${r?.hits||0}        ${r?.hits||0}        1          ${!x.ena?'Disabled':r?.h.up?'Up':'Down'}`}).join('\n')}
  if(/^show slb service-group( \S+)?$/i.test(raw))return Object.entries(X.sg).map(([n,g])=>`Service group name: ${n}  State: ${g.members.length?'All Up':'Down'}\nMethod: ${g.method}\n${g.members.map(m=>`  ${m.srv}:${m.port}`).join('\n')}`).join('\n');
  return _cli(s,t,c,line)};
 sp.promptFn=s=>{const a=S4(s).ax;if(!a)return _pr(s);const h=host4(s);return a.k==='srv'?`${h}(config-real server)#`:a.k==='sg'?`${h}(config-slb svc group)#`:a.k==='vs'?`${h}(config-slb vserver)#`:`${h}(config-slb vserver-vport)#`};
 sp.confFn=(t,id)=>{const X=a10(t.lab.cfg[id]);let o=_conf(t,id).split('\n').filter(x=>!/^slb /.test(x)).join('\n');
  for(const[n,x]of Object.entries(X.srv))o+=`\nslb server ${n} ${x.ip}${x.ena?'':'\n  disable'}`+x.ports.map(p=>`\n  port ${p.port} ${p.proto}`).join('');
  for(const[n,g]of Object.entries(X.sg))o+=`\nslb service-group ${n} ${g.proto}${g.method!=='round-robin'?`\n  method ${g.method}`:''}`+g.members.map(m=>`\n  member ${m.srv} ${m.port}`).join('');
  for(const[n,v]of Object.entries(X.vs))o+=`\nslb virtual-server ${n} ${v.ip}`+Object.entries(v.ports).map(([p,x])=>`\n  port ${p} ${x.proto}${x.sg?`\n    service-group ${x.sg}`:''}`).join('');return o};
 sp.help=sp.help.replace(/ · slb server s1 10\.1\.1\.1 · slb virtual-server vs1 10\.0\.0\.1.*$/,'')+'\n  slb server s1 10.1.1.11 → port 80 tcp → exit · slb service-group sg1 tcp → method least-connection → member s1 80 → exit\n  slb virtual-server vs1 10.0.0.100 → port 80 http → service-group sg1 → exit · show slb virtual-server · show slb server · show slb service-group'}
/* Piolink PLOS: 상태 표시 */
for(const k of ['paSK','webfrontk']){const sp=V4[k],_cli=sp.cli;
 sp.cli=(s,t,c,line)=>{const raw=line.trim();
  if(/^show (slb|info slb|real)$/i.test(raw)){const st=lbStatus(t,s.node.id).filter(v=>v.key.startsWith('pl:'));const L=plOf(c);
   if(/real$/i.test(raw))return Object.entries(L.real).map(([i,x])=>{let h=null,hits=0;for(const v of st)for(const r of v.reals)if(r.id===i){h=r.h;hits+=r.hits}return`real ${i}\n  name   : ${x.name||''}\n  rip    : ${x.rip||''}\n  rport  : ${x.rport||'-'}\n  status : ${x.status||'disable'}\n  health : ${h?h.up?'up':'down ('+h.why+')':'-'}\n  session: ${hits}`}).join('\n')||'(real 없음)';
   return Object.entries(L.slb).map(([n,b])=>{const vs=st.filter(v=>v.name==='slb '+n);return`slb ${n}\n  vip      : ${b.vip||''}\n  protocol : ${b.proto||''}\n  vport    : ${b.vport||''}\n  lb-method: ${b.lb||'rr'}\n  status   : ${b.status||'disable'}\n  real     :\n`+(vs[0]?.reals||[]).map(r=>`    ${r.id} ${r.ip}:${r.port}  ${r.h.up?'UP':'DOWN'}  session ${r.hits}${r.h.up?'':'  ('+r.h.why+')'}`).join('\n')}).join('\n')||'(slb 없음)'}
  return _cli(s,t,c,line)};
 sp.help+='\n  분산 방식: (slb 모드) lb-method rr|wrr|lc|hash · show slb 에 real 상태 · 세션 수 표시'}

/* FortiADC: load-balance 설정 트리 + 나머지는 FortiOS 방식 */
vnd4('fortiadc',{name:'Fortinet FortiADC',short:'FortiADC',os:['FortiADC'],port:i=>'port'+(i+1),
 promptFn:s=>{const f=(S4(s).ad||[]).at(-1);return f?`${host4(s)} (${f.k||f.p.split(' ').at(-1)}) # `:labPromptBase(s)},
 confFn:(t,id)=>{const D=adc(t.lab.cfg[id]);let o=fgtConf(t,id);const rec=(obj,ind)=>Object.entries(obj).map(([k,v])=>`${ind}edit "${k}"\n`+Object.entries(v).map(([kk,vv])=>typeof vv==='object'?`${ind}    config ${kk}\n${rec(vv,ind+'        ')}\n${ind}    end`:`${ind}    set ${kk} ${vv}`).join('\n')+`\n${ind}next`).join('\n');
  for(const p of ['load-balance real-server','load-balance pool','load-balance virtual-server'])if(D[p]&&Object.keys(D[p]).length)o+=`\nconfig ${p}\n${rec(D[p],'    ')}\nend`;return o},
 cli:(s,t,c,line)=>{const S=S4(s);S.ad=S.ad||[];const raw=line.trim();if(!raw)return'';const w=(raw.match(/"[^"]*"|\S+/g)||[]).map(qv),k=w[0];const D=adc(c);const top=S.ad.at(-1);
  if(!S.ad.length&&k==='config'&&/^load-balance (real-server|pool|virtual-server)$/.test(w.slice(1).join(' '))){const p=w.slice(1).join(' ');D[p]=D[p]||{};S.ad.push({p,obj:D[p]});return''}
  if(S.ad.length){if(k==='edit'){const o=top.obj;o[w[1]]=o[w[1]]||{};S.ad.push({p:top.p,k:w[1],obj:o[w[1]],ent:true});return''}
   if(k==='config'&&top.ent){const o=top.obj;o[w[1]]=o[w[1]]||{};S.ad.push({p:w[1],obj:o[w[1]]});return''}
   if(k==='set'&&top.ent){top.obj[w[1]]=w.slice(2).join(' ');return''}if(k==='unset'&&top.ent){delete top.obj[w[1]];return''}
   if(k==='next'){if(top.ent)S.ad.pop();labChanged(t);return''}if(k==='end'){while(S.ad.length&&S.ad.at(-1).ent)S.ad.pop();S.ad.pop();labChanged(t);return''}
   if(k==='delete'&&!top.ent){delete top.obj[w[1]];labChanged(t);return''}if(k==='show'){return JSON.stringify(top.obj,null,2)}
   return`command parse error before '${k}'`}
  if(/^get load-balance virtual-server( \S+)?$/.test(raw)||/^diagnose load-balance (virtual-server|real-server)/.test(raw)){const st=lbStatus(t,s.node.id).filter(v=>v.key.startsWith('adc:'));return st.map(v=>`== [ ${v.name} ]\naddress: ${v.ip}   port: ${v.port}   status: ${v.ena?'enable':'disable'}   method: ${v.meth}   hits: ${v.hits}\n`+v.reals.map(r=>`   real-server ${r.name}  ${r.ip}  ${r.h.up?'HEALTHY':'UNHEALTHY'}  hits ${r.hits}${r.h.up?'':' ('+r.h.why+')'}`).join('\n')).join('\n')||'(virtual-server 없음)'}
  return fgtCli(s,t,c,line)},
 words:['config','load-balance','real-server','pool','virtual-server','pool_member','edit','set','ip','address','port','real_server','load-balance-method','LB_METHOD_ROUND_ROBIN','LB_METHOD_LEAST_CONNECTION','LB_METHOD_SOURCE_IP_HASH','status','enable','disable','next','end','get','system','interface','router','static','execute','ping'],
 help:'FortiADC: config system interface → edit "port1" → set ip 10.0.0.5 255.255.255.0 → end · config router static → edit 1 → set gateway 10.0.0.1 → set device port1 → end\n  config load-balance real-server → edit "rs1" → set ip 10.1.1.11 → set status enable → next → end\n  config load-balance pool → edit "pool1" → config pool_member → edit 1 → set real_server rs1 → set port 80 → next → end → next → end\n  config load-balance virtual-server → edit "vs1" → set address 10.0.0.100 → set port 80 → set pool pool1 → set load-balance-method LB_METHOD_ROUND_ROBIN → set status enable → end\n  get load-balance virtual-server · execute ping 10.1.1.11'});
const labPromptBase=s=>{const h=host4(s),f=(s.fs||[]).at(-1);return f?`${h} (${f.t==='edit'?f.key:f.path.split(' ').at(-1)}) # `:`${h} # `};
