/* FabricOps · 트래픽 시뮬레이터 · 영향 분석 · 단일 장애점(SPOF) 점검
   - 링크 비용 = 기준대역폭(100G) / 링크 대역폭 (OSPF 방식), HA·피어 링크는 마지막 수단
   - 같은 비용 경로가 여럿이면 트래픽을 나눠 보냄 (ECMP)
   - PC · AP · PDA 는 출발/도착만 되고 중간 경유는 안 됨 */
'use strict';
const KDEF={utp:{bw:1000,lat:.1,l:'1G'},fiber:{bw:10000,lat:.05,l:'10G'},ha:{bw:40000,lat:.05,pen:5000,l:'40G'},leased:{bw:1000,lat:3,l:'1G'},tunnel:{bw:500,lat:8,l:'500M'}};
const bwOf=l=>+l.bw||KDEF[l.kind||'utp']?.bw||1000;
const costOf=l=>(+l.cost||Math.max(1,Math.round(100000/bwOf(l))))+((l.role==='ha'||l.kind==='ha')&&!l.cost?KDEF.ha.pen:0);
const NOTRANSIT=new Set(['pc','ap','pda']);
const fmtBw=m=>m>=1000?(m/1000).toFixed(m%1000?1:0)+'G':Math.round(m)+'M';

function buildAdj(t,failN,failL){const adj={};for(const n of t.nodes)adj[n.id]=[];
 t.links.forEach((l,i)=>{if(failL.has(i)||failN.has(l.a)||failN.has(l.b)||!adj[l.a]||!adj[l.b])return;const c=costOf(l);adj[l.a].push({v:l.b,i,c});adj[l.b].push({v:l.a,i,c})});return adj}
function dijkstra(t,adj,dst){const dist={},done=new Set(),ty={};for(const n of t.nodes){dist[n.id]=Infinity;ty[n.id]=n.type}dist[dst]=0;
 for(;;){let u=null,b=Infinity;for(const k in dist)if(!done.has(k)&&dist[k]<b){b=dist[k];u=k}if(u==null)break;done.add(u);
  if(u!==dst&&NOTRANSIT.has(ty[u]))continue;for(const e of adj[u]||[]){const d=b+e.c;if(d<dist[e.v])dist[e.v]=d}}return dist}
function routeFlow(t,adj,f,load){const nd=id=>t.nodes.find(n=>n.id===id);if(!nd(f.src)||!nd(f.dst)||f.src===f.dst)return{ok:false,why:'출발 · 도착 확인'};
 const dist=dijkstra(t,adj,f.dst);if(!isFinite(dist[f.src]))return{ok:false,why:'경로 없음'};
 const ty={};for(const n of t.nodes)ty[n.id]=n.type;
 const nh=u=>(adj[u]||[]).filter(e=>Math.abs(dist[e.v]+e.c-dist[u])<1e-9&&(e.v===f.dst||!NOTRANSIT.has(ty[e.v])));
 const amt={[f.src]:f.mbps},order=Object.keys(dist).filter(k=>isFinite(dist[k])).sort((a,b)=>dist[b]-dist[a]);
 const used=new Set();
 for(const u of order){const a=amt[u];if(!a||u===f.dst)continue;if(u!==f.src&&NOTRANSIT.has(ty[u]))continue;const hs=nh(u);if(!hs.length)continue;const sh=a/hs.length;
  for(const e of hs){const l=t.links[e.i],dir=l.a===u?0:1;if(load){load[e.i]=load[e.i]||[0,0];load[e.i][dir]+=sh}used.add(e.i);amt[e.v]=(amt[e.v]||0)+sh}}
 const paths=[];(function dfs(u,p,ls){if(paths.length>=6)return;if(u===f.dst){paths.push({nodes:p.slice(),links:ls.slice()});return}for(const e of nh(u)){p.push(e.v);ls.push(e.i);dfs(e.v,p,ls);p.pop();ls.pop()}})(f.src,[f.src],[]);
 const lat=paths[0]?paths[0].links.reduce((a,i)=>a+(KDEF[t.links[i].kind||'utp']?.lat||.1)+.02,0):0;
 return{ok:true,cost:dist[f.src],paths,links:used,lat,ecmp:paths.length>1}}
function simulate(t,flows,failN,failL){const adj=buildAdj(t,failN,failL),load={},res={};
 for(const f of flows)res[f.id]=routeFlow(t,adj,f,load);
 const util={};for(const[i,[a,b]]of Object.entries(load)){const bw=bwOf(t.links[i]);util[i]={u:Math.max(a,b)/bw,dir:b>a?1:0,mbps:Math.max(a,b),a,b,bw}}
 return{res,util}}

/* 영향 범위: 기준 장비에서 출발해 도달할 수 없는 관리 장비 */
function autoRoot(t){const deg={};for(const l of t.links){deg[l.a]=(deg[l.a]||0)+1;deg[l.b]=(deg[l.b]||0)+1}
 return t.nodes.filter(isM).sort((a,b)=>(deg[b.id]||0)-(deg[a.id]||0))[0]?.id}
const rootOf=t=>(t.root&&t.nodes.some(n=>n.id===t.root))?t.root:autoRoot(t);
function reach(t,root,failN,failL){const adj=buildAdj(t,failN,failL),seen=new Set([root]),q=[root],ty={};for(const n of t.nodes)ty[n.id]=n.type;
 while(q.length){const u=q.shift();if(u!==root&&NOTRANSIT.has(ty[u]))continue;for(const e of adj[u]||[])if(!seen.has(e.v)){seen.add(e.v);q.push(e.v)}}return seen}
const _baseReach={};
function baseReach(t){const root=rootOf(t),k=t.id+':'+root+':'+t.links.length+':'+t.nodes.length;if(!_baseReach[k])_baseReach[k]=reach(t,root,new Set(),new Set());return _baseReach[k]}
function impacted(t,failN,failL=new Set()){const root=rootOf(t);if(!root||failN.has(root))return new Set();const b=baseReach(t),r=reach(t,root,failN,failL);
 return new Set(t.nodes.filter(n=>isM(n)&&!failN.has(n.id)&&b.has(n.id)&&!r.has(n.id)).map(n=>n.id))}
function spofScan(t,flows){const root=rootOf(t),out=[];if(!root)return out;const base=flows.length?simulate(t,flows,new Set(),new Set()).res:{};
 const brokenFlows=(fn,fl)=>{if(!flows.length)return 0;const r=simulate(t,flows,fn,fl).res;return flows.filter(f=>base[f.id]?.ok&&!r[f.id].ok).length};
 for(const n of t.nodes){if(!isM(n)||n.id===root)continue;const fn=new Set([n.id]);const iso=impacted(t,fn).size,bf=brokenFlows(fn,new Set());if(iso>=2||bf)out.push({k:'n',id:n.id,name:n.name,iso,bf})}
 t.links.forEach((l,i)=>{const fl=new Set([i]);const iso=impacted(t,new Set(),fl).size,bf=brokenFlows(new Set(),fl);const a=node(l.a),b=node(l.b);if((iso>=2||bf)&&isM(a)&&isM(b))out.push({k:'l',id:i,name:`${a.name} ↔ ${b.name}`,iso,bf})});
 return out.sort((x,y)=>(y.iso+y.bf*3)-(x.iso+x.bf*3))}

/* ---------------- 시뮬레이터 상태 ---------------- */
const SIM={mode:'lab',trace:null,tr:{src:'',dst:'',ip:'',proto:'icmp',port:''},on:false,flows:[],failN:new Set(),failL:new Set(),real:true,pick:null,selFlow:null,result:null,base:null,spof:null,tid:null};
const BG={flows:[],result:null,tid:null};
const presetsOf=tid=>({
 saegil:{flows:[['경상 지사 사용자 → 본사 메일·DB','GS-USER','MAIL-DB',200],['물류센터 사용자 → WMS','WH-USER','WH-WMS-1',300],['물류센터 → 본사 ISE 인증 (전용선)','WH-USER','ISE-1',80],['본사 사용자 → 인터넷','OA-USER','HQ-EDGE-1',800],['원격 사용자 → 본사 AD','RU-1','AD-DNS',20],['지점 → 본사 메일 (DMVPN)','BR-01','MAIL-DB',30],['대외 고객 → 온라인몰 WEB','PUB-EDGE-1','HV-1',1500],['대외 고객 → 온라인몰 WAS','PUB-EDGE-2','HV-3',1200]],
  scen:[['전용선 2회선 모두 장애 → 물류센터 VPN 우회',{l:[['WH-CE-1','HQ-CE-1'],['WH-CE-2','HQ-CE-2']]}],['본사 코어 1대 장애 (vPC 이중화 검증)',{n:['HQ-CORE-1']}],['Spine 1대 장애 (ECMP 검증)',{n:['SPINE-1']}],['경상 지사 VPN 1대 장애 (VTI 이중화)',{n:['GS-VPN-1']}],['DMZ 방화벽 1대 장애 (Failover)',{n:['DMZ-FW-1']}],['물류센터 코어 2대 동시 장애 (최악)',{n:['WH-CORE-1','WH-CORE-2']}]]},
 multivendor:{flows:[['지사 A → DB 서버','BR-A-SW','SRV-3',100],['지사 C → 백업 서버','BR-C-ACC','SRV-4',200],['캠퍼스 → 가상화 호스트','ACC-2','SRV-1',600],['인터넷 → 웹 (F5 경유)','EDGE-1','SRV-2',1500],['무선 → DB','AP-1','SRV-3',150]],
  scen:[['Spine 1대 장애 (ECMP)',{n:['SPINE-1']}],['Palo Alto 1대 장애',{n:['PA-FW-1']}],['캠퍼스 코어 1대 장애',{n:['CORE-1']}],['인터넷 Edge 2대 장애',{n:['EDGE-1','EDGE-2']}]]}})[tid]||{flows:[],scen:[]};
function findLink(t,a,b){return t.links.findIndex(l=>(l.a===a&&l.b===b)||(l.a===b&&l.b===a))}
function randomFlows(t,k=8){const ends=t.nodes.filter(n=>['pc','ap','pda'].includes(n.type)||n.type==='l2switch'),srv=t.nodes.filter(n=>n.type==='server'&&isM(n)),edge=t.nodes.filter(n=>n.type==='router'&&/edge|inet/i.test(n.name+n.role));
 const out=[];for(let i=0;i<k&&ends.length&&srv.length;i++){const a=(i%4===3&&edge.length?edge:ends)[Math.random()*(i%4===3&&edge.length?edge.length:ends.length)|0],b=srv[Math.random()*srv.length|0];out.push({id:uid('f'),name:`${a.name} → ${b.name}`,src:a.id,dst:b.id,mbps:[50,100,200,300,500,800][Math.random()*6|0]})}return out}

/* 평소 관제용 배경 트래픽 (데모: 링크 사용률 흉내 / 실시간: 서버가 준 Zabbix 값 사용) */
function bgEnsure(){const t=MT();if(!t)return;if(BG.tid!==t.id){BG.tid=t.id;const p=presetsOf(t.id).flows;BG.flows=(p.length?p.map(([nm,s,d,m])=>({id:uid('f'),name:nm,src:s,dst:d,mbps:m})):randomFlows(t,10)).filter(f=>mnode(f.src)&&mnode(f.dst))}}
function bgCompute(){const t=MT();if(!t)return;bgEnsure();for(const f of BG.flows)f.cur=Math.max(5,f.mbps*(0.55+Math.random()*0.7));
 const down=new Set(t.nodes.filter(n=>S.status[n.id]?.state==='down').map(n=>n.id));BG.result=simulate(t,BG.flows.map(f=>({...f,mbps:f.cur})),down,new Set())}
function curUtil(){if(S.ctx==='sim')return SIM.on?SIM.result?.util||{}:{};if(S.mode==='live')return S.linkUtil||{};return BG.result?.util||{}}
const utilColor=u=>u>=1?'#ff3b30':u>=.8?'#ff7a1a':u>=.5?'#ffb020':'#3ccf7e';

/* ---------------- 계산 ---------------- */
function simRun(){if(S.ctx!=='sim')return;const t=T();if(!t)return;if(SIM.tid!==t.id){SIM.tid=t.id;SIM.flows=(t.flows||[]).filter(f=>t.nodes.some(n=>n.id===f.src)&&t.nodes.some(n=>n.id===f.dst));SIM.failN=new Set();SIM.failL=new Set();SIM.spof=null;SIM.trace=null;SIM.selFlow=null;SIM.tr={src:'',dst:'',ip:'',proto:'icmp',port:''}}
 for(const id of [...SIM.failN])if(!t.nodes.some(n=>n.id===id))SIM.failN.delete(id);for(const i of [...SIM.failL])if(!t.links[i])SIM.failL.delete(i);
 const fn=new Set(SIM.failN);
 const run=SIM.mode==='lab'?labSimulate:simulate;SIM.result=run(t,SIM.flows,fn,SIM.failL);SIM.base=run(t,SIM.flows,new Set(),new Set());
 if(SIM.trace&&SIM.mode==='lab'&&SIM.trace.auto)SIM.trace=labDoTrace();t.flows=SIM.flows.map(({id,name,src,dst,mbps,proto,port})=>({id,name,src,dst,mbps,proto,port}));SIM.imp=impacted(t,fn,SIM.failL);SIM.fnAll=fn}
function flowState(f){const r=SIM.result?.res[f.id],b=SIM.base?.res[f.id];if(!r)return['','—'];if(!r.ok)return['bad','불가'];
 const sig=x=>x.paths.map(p=>p.links.join('-')).sort().join('|');if(b?.ok&&sig(b)!==sig(r))return['warn','우회'];return['ok','정상']}

