/* FabricOps · 네트워크 랩 엔진 v3 (Packet Tracer 방식의 설정 기반 모델)
   v3: EtherChannel(LACP · PAgP · on) · VRF(인스턴스별 라우팅 테이블) · MPLS L3VPN(MP-BGP VPNv4 · RD · RT · LDP)
       GRE · IPsec VTI(IKEv1 · IKEv2) · 정책 기반 IPsec(crypto map) · DMVPN(mGRE + NHRP) · VXLAN(정적 · BGP EVPN)
   포트 기반: 각 링크 양끝에 포트가 있고, 포트는 routed / access(vlan) / trunk(allowed, native)
   L3 인터페이스: routed 포트 · 서브인터페이스(dot1Q) · SVI(interface Vlan) · Loopback
   브로드캐스트 도메인: 링크 양끝 포트 설정(VLAN 태그 일치)으로 계산 → 같은 도메인끼리만 ARP 가능
   라우팅: Connected 0 · Static 1 · eBGP 20 · EIGRP 90(외부 170) · OSPF 110 · RIP 120 · iBGP 200, 재분배 반복 수렴
   포워딩: in ACL → NAT(outside→inside) → 로컬 도착 → 경로 → NAT(inside→outside) → out ACL → ARP/HSRP
   실제 IOS 실행이 아닌 학습 · 설계 검증용 모델입니다. */
'use strict';
const ip2n=s=>{const p=String(s??'').trim().split('.');if(p.length!==4)return null;let n=0;for(const x of p){if(!/^\d{1,3}$/.test(x)||+x>255)return null;n=n*256+(+x)}return n>>>0};
const n2ip=n=>[n>>>24,(n>>>16)&255,(n>>>8)&255,n&255].join('.');
const lenMask=l=>l<=0?0:(0xFFFFFFFF<<(32-l))>>>0;
const maskLen=m=>{const n=ip2n(m);if(n==null)return null;let l=0;while(l<32&&(n&(0x80000000>>>l)))l++;return lenMask(l)===n?l:null};
const wildLen=w=>{const n=ip2n(w);return n==null?null:maskLen(n2ip((~n)>>>0))};
const netOf=(ip,l)=>((ip2n(ip)&lenMask(l))>>>0);
const inPfx=(ip,net,l)=>{const a=ip2n(ip),b=ip2n(net);return a!=null&&b!=null&&((a&lenMask(l))>>>0)===((b&lenMask(l))>>>0)};
const classfulLen=ip=>{const a=ip2n(ip)>>>24;return a<128?8:a<192?16:24};
const HOSTT=new Set(['pc','server','pda']);
const L2T=new Set(['l2switch','ap']);
const KINDOF=n=>HOSTT.has(n.type)?'host':L2T.has(n.type)?'switch':['l3switch','nexus'].includes(n.type)?'mls':'router';
const AD={C:0,S:1,eB:20,D:90,DEX:170,O:110,OE2:110,R:120,iB:200};
const macOf=s=>{const h=hash(s).toString(16).padStart(8,'0');return `aabb.${h.slice(0,4)}.${h.slice(4,8)}`};

/* ---------------- 설정 구조 · 동기화 ---------------- */
/* 벤더별 CLI 방언: 장비의 벤더 · 모델로 고르고, 랩 설정의 c.os 로 바꿀 수 있음 */
const DIALECTS={ios:'Cisco IOS',nxos:'Cisco NX-OS',eos:'Arista EOS',junos:'Juniper Junos',vrp:'Huawei VRP',fortios:'Fortinet FortiOS',panos:'Palo Alto PAN-OS',gaia:'Check Point Gaia'};
function dialectOf(n,c){if(c?.os&&DIALECTS[c.os])return c.os;const v=String(n?.vendor||'').toLowerCase(),m=String(n?.model||'').toLowerCase();
 if(v.includes('juniper'))return'junos';if(v.includes('huawei')||v.includes('h3c'))return'vrp';if(v.includes('fortinet')||m.includes('fortigate'))return'fortios';
 if(v.includes('palo'))return'panos';if(v.includes('check point')||v.includes('checkpoint'))return'gaia';if(v.includes('arista'))return'eos';
 if(v.includes('cisco')&&(n?.type==='nexus'||/nexus|n[3579]k|n\d{4}/.test(m)))return'nxos';if(!v&&n?.type==='nexus')return'nxos';return'ios'}
function portName(n,i){const k=KINDOF(n);const d=k==='host'?'':dialectOf(n,null);
 if(d==='junos')return'ge-0/0/'+i;if(d==='vrp')return'GigabitEthernet0/0/'+i;if(d==='fortios')return'port'+(i+1);if(d==='panos')return'ethernet1/'+(i+1);if(d==='gaia')return'eth'+i;if(d==='eos')return'Ethernet'+(i+1);if(d==='nxos')return'Ethernet1/'+(i+1);if(k==='host')return 'eth'+i;if(n.type==='nexus'||n.type==='firewall')return 'Ethernet1/'+(i+1);if(n.type==='ap')return 'Gi0/'+i;if(k==='switch'||k==='mls')return 'Gi1/0/'+(i+1);return 'Gi0/'+i}
function newDev(n){const k=KINDOF(n);return devFix({host:n.name,kind:k,ports:{},subifs:{},svis:{},loops:{},vlans:{'1':'default'},routes:[],dgw:'',ospf:null,eigrp:null,rip:null,bgp:null,acls:{},nat:{statics:[],pools:{},dyn:[]},dhcp:{pools:{},excl:[],bind:{}},ipRouting:k!=='switch',stp:{}})}
function devFix(c){c.vrfs=c.vrfs||{};c.ospfv=c.ospfv||{};c.pos=c.pos||{};c.tuns=c.tuns||{};c.vlanVni=c.vlanVni||{};return c}
const newL3=()=>({ip:'',len:24,shut:false,desc:'',ain:'',aout:'',nat:'',hsrp:null,helper:'',cost:null,bw:null,ospfArea:null,vrf:'',mpls:false,cmap:''});
function newPo(p){return{...newL3(),mode:p?.mode||'access',vlan:p?.vlan||1,allowed:p?.allowed||'all',native:p?.native||1}}
function newTun(){return{...newL3(),len:30,src:'',dst:'',mode:'gre',tvrf:'',prof:'',key:null,nhrp:{nid:null,nhs:[],map:{},nhsNbma:{},auth:''}}}
function newPort(n,lid){const k=KINDOF(n),d=k==='host'?'':dialectOf(n,null);return{link:lid,shut:k==='router'&&(d==='ios'||d==='nxos'),desc:'',mode:(k==='switch'||k==='mls')?'access':'routed',vlan:1,allowed:'all',native:1,ip:'',len:24,ain:'',aout:'',cost:null,bw:null,hsrp:null,nat:'',helper:'',ospfArea:null}}
function labSync(t){if(!t.lab||t.lab.v!==2)t.lab={v:2,cfg:{},_ver:1};const L=t.lab,ids=new Set(t.nodes.map(n=>n.id));
 for(const l of t.links)if(!l.id)l.id=uid('l');const lids=new Set(t.links.map(l=>l.id));
 for(const id of Object.keys(L.cfg))if(!ids.has(id))delete L.cfg[id];
 for(const n of t.nodes){if(n.type==='tunnel'&&!L.cfg[n.id]){}if(!L.cfg[n.id])L.cfg[n.id]=newDev(n);const c=L.cfg[n.id];
  devFix(c);for(const p of Object.values(c.ports))if(p.link&&!lids.has(p.link))p.link=null;
  const mine=t.links.filter(l=>l.a===n.id||l.b===n.id);
  for(const l of mine){if(Object.values(c.ports).some(p=>p.link===l.id))continue;const free=Object.entries(c.ports).find(([,p])=>!p.link);
   const lbl=normIf(n,(l.a===n.id?l.a_if:l.b_if)||'');
   if(lbl&&/^([A-Za-z][A-Za-z-]*)?\d[\d/.:]*$/.test(lbl)&&!c.ports[lbl]){c.ports[lbl]=newPort(n,l.id);continue}
   if(free)free[1].link=l.id;else{let i=0;while(c.ports[portName(n,i)])i++;c.ports[portName(n,i)]=newPort(n,l.id)}}}
 return L}
const labEnsure=labSync;
/* 입력한 인터페이스 이름을 장비 방식으로 맞춤: g0/1 → Gi0/1, gig1/0/2 → Gi1/0/2, e1/1 → Ethernet1/1, p3 → port3, ge-0/0/1 그대로 */
const IFFAM=[['GigabitEthernet','Gi',/^g(i(g(abit(ethernet)?)?)?)?$|^ge$/],['FastEthernet','Fa',/^f(a(st(ethernet)?)?)?$/],['TenGigabitEthernet','Te',/^t(e(n(g(ig(abit(ethernet)?)?)?)?)?)?$/],['TwentyFiveGigE','Twe',/^tw(e(nty(fivegige)?)?)?$/],['FortyGigabitEthernet','Fo',/^fo(r(ty(g(ig(abit(ethernet)?)?)?)?)?)?$/],['HundredGigE','Hu',/^hu(n(dred(gig(e)?)?)?)?$/],['Ethernet','Eth',/^e(t(h(ernet)?)?)?$/],['Serial','Se',/^s(e(rial)?)?$/]];
function normIf(n,raw){const v=String(raw||'').trim().replace(/\s+/g,'');if(!v||!n)return v;const m=v.match(/^([A-Za-z][A-Za-z]*)?(-)?(\d[\d/.:]*)$/);if(!m)return v;
 const pre=m[1]||'',num=m[3];const P0=portName(n,0),pm=P0.match(/^([A-Za-z][A-Za-z-]*?)(-?)\d/);const dp=pm?pm[1]:'',dsep=pm?pm[2]:'';
 if(!pre)return dp+dsep+num;const lo=pre.toLowerCase();
 if(dsep)return(m[2]?lo:({g:'ge',gi:'ge',gig:'ge',x:'xe',t:'xe',te:'xe',e:'et',et:'et'}[lo]||dp))+'-'+num;   /* Junos ge-0/0/1 · xe-0/0/1 */
 if(dp&&(dp.toLowerCase()===lo||dp.toLowerCase().startsWith(lo)))return dp+num;
 const fam=IFFAM.find(f=>f[2].test(lo)||f[0].toLowerCase()===lo||f[1].toLowerCase()===lo);
 if(fam){if(dp===fam[0]||dp===fam[1])return dp+num;return(dp.length>4?fam[0]:fam[1])+num}
 return pre+num}
const portOf=(t,id,lid)=>{const c=t.lab.cfg[id];if(!c)return null;for(const[k,p]of Object.entries(c.ports))if(p.link===lid)return{ifn:k,p};return null};

/* ---------------- 자동 구성 (관제 토폴로지 복사 · 빠른 시작) ---------------- */
function labSegments(t){const par=t.links.map((_,i)=>i),f=i=>par[i]===i?i:(par[i]=f(par[i]));const by={};
 t.links.forEach((l,i)=>{for(const e of [l.a,l.b]){const n=t.nodes.find(x=>x.id===e);if(n&&L2T.has(n.type)){if(by[e]!=null)par[f(i)]=f(by[e]);else by[e]=i}}});
 const groups={};t.links.forEach((l,i)=>{const r=f(i);(groups[r]=groups[r]||[]).push(i)});
 return Object.values(groups).map((links,k)=>{const devs=new Set();for(const i of links)for(const e of [t.links[i].a,t.links[i].b]){const n=t.nodes.find(x=>x.id===e);if(n&&!L2T.has(n.type))devs.add(e)}return{k,links,devs:[...devs]}})}
function labAutoConfig(t){t.lab={v:2,cfg:{},_ver:Date.now()};labSync(t);const cfg=t.lab.cfg,segs=labSegments(t),nd=id=>t.nodes.find(n=>n.id===id);
 segs.forEach((s,k)=>{const base=ip2n(`10.${1+Math.floor(k/250)}.${k%250}.0`);let r=1,h=101;
  const ds=s.devs.map(nd).sort((a,b)=>(HOSTT.has(a.type)?1:0)-(HOSTT.has(b.type)?1:0));
  const allHa=s.links.every(i=>(t.links[i].role==='ha'||t.links[i].kind==='ha'))&&ds.length===2&&ds[0].type===ds[1].type,fwPair=allHa&&ds[0].type==='firewall';
  const hasL2=s.links.some(i=>[t.links[i].a,t.links[i].b].some(e=>L2T.has(nd(e)?.type))),hosts=ds.some(n=>HOSTT.has(n.type));const vl=100+k;const gws=[];
  for(const n of ds){const c=cfg[n.id],lk=s.links.find(i=>t.links[i].a===n.id||t.links[i].b===n.id),po=portOf(t,n.id,t.links[lk].id);if(!po)continue;const p=po.p,peer=nd(t.links[lk].a===n.id?t.links[lk].b:t.links[lk].a)?.name||'';
   const ip=n2ip(base+(HOSTT.has(n.type)?h++:r++));p.shut=false;
   if(fwPair){p.desc=`FAILOVER LINK to ${peer} (라우팅 안 함)`;continue}
   if(c.kind==='mls'&&(hasL2||hosts)){p.mode='access';p.vlan=vl;c.vlans[vl]=`SEG${k}`;c.svis[vl]={ip,len:24,shut:false,ain:'',aout:'',hsrp:null,nat:'',helper:'',cost:null};gws.push({n,ifc:c.svis[vl]})}
   else{p.mode='routed';p.ip=ip;p.len=24;p.desc=allHa?`PEER/ISL to ${peer}`:`to ${peer}`;if(allHa)p.cost=1000;if(!HOSTT.has(n.type))gws.push({n,ifc:p})}
   if(HOSTT.has(n.type))c._seg=k}
  if(hosts&&gws.length>=2){const vip=n2ip(base+254);gws.forEach((g,j)=>g.ifc.hsrp={grp:1,vip,pri:j===0?110:100})}
  if(hosts){const gw=gws[0];for(const n of ds.filter(x=>HOSTT.has(x.type))){cfg[n.id].dgw=gw?(gw.ifc.hsrp?.vip||gw.ifc.ip):''}}});
 for(const n of t.nodes){const c=cfg[n.id];if(c.kind==='router'||c.kind==='mls')c.ospf={pid:1,nets:[{ip:'0.0.0.0',len:0,area:0}],passive:[],dio:false,rid:'',redist:[]};if(c.kind==='switch')c.ipRouting=false}
 return t.lab}

/* ---------------- 브로드캐스트 도메인 · EtherChannel ---------------- */
function vlanUniverse(cfg){const V=new Set([1]);for(const c of Object.values(cfg)){for(const v of Object.keys(c.vlans))V.add(+v);for(const p of [...Object.values(c.ports),...Object.values(c.pos||{})]){V.add(+p.vlan);V.add(+p.native);if(Array.isArray(p.allowed))p.allowed.forEach(v=>V.add(+v))}for(const s of Object.values(c.subifs))V.add(+s.vlan);for(const v of Object.keys(c.svis))V.add(+v)}return V}
const lagCompat=(a,b)=>(a==='on'&&b==='on')||(['active','passive'].includes(a)&&['active','passive'].includes(b)&&!(a==='passive'&&b==='passive'))||(['desirable','auto'].includes(a)&&['desirable','auto'].includes(b)&&!(a==='auto'&&b==='auto'));
function labDomains(t,failN,failL){const cfg=t.lab.cfg,par={},f=k=>{if(par[k]===undefined)par[k]=k;return par[k]===k?k:(par[k]=f(par[k]))},U=(a,b)=>{if(a&&b){const x=f(a),y=f(b);if(x!==y)par[x]=y}};
 const VALL=vlanUniverse(cfg),PO={};
 for(const[id,c]of Object.entries(cfg))for(const[k,p]of Object.entries(c.ports))if(p.chg){const n=p.chg.n;if(!c.pos[n])c.pos[n]=newPo(p);(PO[id]=PO[id]||{})[n]=PO[id][n]||{members:[],up:false,peer:null};PO[id][n].members.push({ifn:k,p,state:'D',why:''})}
 // 링크별 물리 상태 + 번들 판정
 const phys=t.links.map((l,i)=>{if(failL.has(i)||failN.has(l.a)||failN.has(l.b))return null;const pa=portOf(t,l.a,l.id),pb=portOf(t,l.b,l.id);if(!pa||!pb||pa.p.shut||pb.p.shut)return null;return{pa,pb}});
 const mem=(id,ifn)=>{for(const g of Object.values(PO[id]||{}))for(const m of g.members)if(m.ifn===ifn)return m;return null};
 const bundleOk=new Set();
 t.links.forEach((l,i)=>{const P=phys[i];const ma=P&&P.pa.p.chg,mb=P&&P.pb.p.chg;if(!ma&&!mb)return;
  const A=mem(l.a,P?.pa.ifn??''),B=mem(l.b,P?.pb.ifn??'');if(!P){if(A)A.state='D';if(B)B.state='D';return}
  if(!ma||!mb){const m=A||B;m.state='I';m.why='상대 포트가 EtherChannel 이 아님';return}
  const ca=cfg[l.a].pos[ma.n],cb=cfg[l.b].pos[mb.n];if(ca?.shut||cb?.shut){A.state=B.state='D';return}
  if(!lagCompat(ma.mode,mb.mode)){A.state=B.state='I';A.why=B.why=`모드 불일치 (${ma.mode} ↔ ${mb.mode})`;return}
  const ga=PO[l.a][ma.n],gb=PO[l.b][mb.n],ka=`${l.b}:${mb.n}`,kb=`${l.a}:${ma.n}`;if(!ga.peer)ga.peer=ka;if(!gb.peer)gb.peer=kb;
  if(ga.peer!==ka||gb.peer!==kb){A.state=B.state='s';A.why=B.why='다른 장비 · 다른 묶음으로 연결된 멤버 (suspended)';return}
  A.state=B.state='P';bundleOk.add(i)});
 for(const g of Object.values(PO))for(const x of Object.values(g))x.up=x.members.some(m=>m.state==='P');
 const eff=(id,ifn,p)=>p.chg?{name:'Port-channel'+p.chg.n,cfg:cfg[id].pos[p.chg.n]}:{name:ifn,cfg:p};
 const ep=(id,ifn,p)=>{const c=cfg[id];if(p.mode==='routed'){const tags=new Map();for(const[sn,s]of Object.entries(c.subifs))if(s.parent===ifn&&!s.shut&&s.vlan)tags.set(+s.vlan,`s:${id}:${sn}`);return{u:`p:${id}:${ifn}`,tags}}
  if(p.mode==='access')return{u:`v:${id}:${p.vlan}`,tags:new Map()};const tags=new Map();for(const v of(p.allowed==='all'?[...VALL]:p.allowed))if(+v!==+p.native)tags.set(+v,`v:${id}:${v}`);return{u:`v:${id}:${p.native}`,tags}};
 const linkDom={};t.links.forEach((l,i)=>{const P=phys[i];if(!P)return;if((P.pa.p.chg||P.pb.p.chg)&&!bundleOk.has(i))return;
  const ea=eff(l.a,P.pa.ifn,P.pa.p),eb=eff(l.b,P.pb.ifn,P.pb.p),A=ep(l.a,ea.name,ea.cfg),B=ep(l.b,eb.name,eb.cfg),pairs=[[A.u,B.u]];U(A.u,B.u);for(const[v,k]of A.tags)if(B.tags.has(v)){U(k,B.tags.get(v));pairs.push([k,B.tags.get(v)])}linkDom[i]=pairs});
 return{f,U,linkDom,po:PO,phys}}

/* ---------------- L3 인터페이스 목록 ---------------- */
function l3list(t,id,D,failN,failL){const c=t.lab.cfg[id],out=[];if(!c)return out;const lk=lid=>t.links.findIndex(l=>l.id===lid);
 const physUp=ifn=>{const m=String(ifn).match(/^Port-channel(\d+)$/);if(m)return!!D.po[id]?.[m[1]]?.up&&!c.pos[m[1]]?.shut;const p=c.ports[ifn];if(!p||p.shut||!p.link||p.chg)return false;const i=lk(p.link);if(i<0||failL.has(i))return false;const l=t.links[i];const peer=l.a===id?l.b:l.a;if(failN.has(peer))return false;const pp=portOf(t,peer,p.link);return !!pp&&!pp.p.shut};
 const L2=[...Object.entries(c.ports).filter(([,p])=>!p.chg),...Object.entries(c.pos).map(([n,p])=>['Port-channel'+n,p])];
 for(const[k,p]of Object.entries(c.ports))if(!p.chg&&p.mode==='routed'&&p.ip)out.push({name:k,ip:p.ip,len:p.len,ref:p,key:`p:${id}:${k}`,up:!failN.has(id)&&physUp(k)});
 for(const[n,p]of Object.entries(c.pos))if(p.mode==='routed'&&p.ip)out.push({name:'Port-channel'+n,ip:p.ip,len:p.len,ref:p,key:`p:${id}:Port-channel${n}`,up:!failN.has(id)&&physUp('Port-channel'+n),po:true});
 for(const[k,s]of Object.entries(c.subifs))if(s.ip)out.push({name:k,ip:s.ip,len:s.len,ref:s,key:`s:${id}:${k}`,up:!failN.has(id)&&!s.shut&&!!s.vlan&&physUp(s.parent)});
 for(const[v,s]of Object.entries(c.svis))if(s.ip){const up=!failN.has(id)&&!s.shut&&(L2.some(([k,p])=>physUp(k)&&((p.mode==='access'&&+p.vlan===+v)||(p.mode==='trunk'&&(+p.native===+v||p.allowed==='all'||p.allowed.includes(+v)))))||!!(c.vlanVni?.[v]&&c.vxlan));out.push({name:'Vlan'+v,ip:s.ip,len:s.len,ref:s,key:`v:${id}:${v}`,up})}
 for(const[k,s]of Object.entries(c.loops))if(s.ip)out.push({name:'Loopback'+k,ip:s.ip,len:s.len,ref:s,key:`lo:${id}:${k}`,up:!failN.has(id)&&!s.shut,loop:true});
 for(const x of out){x.dom=D.f(x.key);x.vrf=x.ref.vrf||''}return out}
function linkBw(t,id,ifn){const c=t.lab.cfg[id];const m=String(ifn).match(/^Port-channel(\d+)$/);if(m){let s=0;for(const p of Object.values(c.ports))if(p.chg&&String(p.chg.n)===m[1]){const l=t.links.find(x=>x.id===p.link);if(l)s+=bwOf(l)}return s||1000}
 const port=c.ports[ifn]||c.ports[c.subifs[ifn]?.parent];const l=port&&t.links.find(l=>l.id===port.link);return l?bwOf(l):1000}
const ifCostOf=(t,id,x,kind)=>{const p=x.ref;if(kind==='ospf'&&p.cost)return p.cost;let bw=p.bw?p.bw/1000:null;if(!bw)bw=x.tun?0.1:x.loop?8000:String(x.name).startsWith('Vlan')?1000:linkBw(t,id,x.name.replace(/\.\d+$/,'')=== x.name?x.name:(t.lab.cfg[id].subifs[x.name]?.parent||x.name));
 return kind==='ospf'?Math.min(65535,Math.max(1,Math.round(100000/bw))):kind==='eigrp'?{bw,delay:bw>=10000?1:bw>=1000?10:bw>=100?100:bw>=1?2000:50000}:1};

/* ---------------- 라우팅 계산 (VRF마다 별도 인스턴스) ---------------- */
const ik=(id,vrf)=>vrf?id+'#'+vrf:id,ikDev=k=>String(k).split('#')[0],ikVrf=k=>String(k).includes('#')?String(k).slice(String(k).indexOf('#')+1):'';
const LABCM=new Map();function labInvalidate(){LABCM.clear()}
const protoOn=(proto,c,x,P0)=>{const P=P0||c[proto];if(!P)return false;if(proto==='ospf'&&x.ref.ospfArea!=null)return true;return(P.nets||[]).some(nt=>inPfx(x.ip,nt.ip,nt.len))};
const lpm=(rib,ip)=>(rib||[]).find(e=>inPfx(ip,e.p,e.l));
const rSelect=list=>{const sel={};for(const e of list){const k=e.p+'/'+e.l,c=sel[k];if(!c||e.ad<c.ad||(e.ad===c.ad&&e.m<c.m))sel[k]={...e,nhs:e.nhs.slice()};else if(e.ad===c.ad&&e.m===c.m)for(const h of e.nhs)if(!c.nhs.some(y=>y.ip===h.ip&&y.ifn===h.ifn))c.nhs.push(h)}return Object.values(sel).sort((a,b)=>b.l-a.l||ip2n(a.p)-ip2n(b.p))};
function buildInst(cfg,IF){const INST={};for(const id of Object.keys(cfg)){const c=cfg[id];for(const v of ['',...Object.keys(c.vrfs||{})])INST[ik(id,v)]={id,vrf:v,c,ifs:(IF[id]||[]).filter(x=>(x.vrf||'')===v)}}return INST}
function instProto(I,proto){if(!I.vrf)return I.c[proto];if(proto==='ospf')return I.c.ospfv?.[I.vrf]||null;return null}
function instBgp(I){const g=I.c.bgp;if(!g)return null;if(!I.vrf)return{asn:g.asn,rid:g.rid,nbrs:g.nbrs||{},nets:g.nets||[],redist:g.redist||[]};const v=g.vrf?.[I.vrf];return v?{asn:g.asn,rid:g.rid,nbrs:v.nbrs||{},nets:v.nets||[],redist:v.redist||[],vrf:I.vrf}:null}
function routeAll(t,cfg,IF,failN,owner){const INST=buildInst(cfg,IF),keys=Object.keys(INST);
 const routing=k=>{const I=INST[k];return!failN.has(I.id)&&I.c.kind!=='host'&&(I.c.kind==='router'||I.c.ipRouting)};
 const conn=k=>INST[k].ifs.filter(x=>x.up).map(x=>({p:n2ip(netOf(x.ip,x.len)),l:x.len,ad:0,m:0,src:'C',nhs:[{ifn:x.name}]}));
 const CONN={};for(const k of keys)CONN[k]=conn(k);
 const statics=(k,rib)=>{const I=INST[k],c=I.c,out=[];for(const r of c.routes){if((r.vrf||'')!==I.vrf)continue;
   if(r.ifn){const x=(IF[I.id]||[]).find(y=>y.name===r.ifn&&y.up);if(x)out.push({p:r.p,l:r.l,ad:r.ad||1,m:0,src:'S',nhs:[{ifn:x.name,ip:r.nh||null}]});continue}
   const base=r.global?CONN[I.id]:rib,e=lpm(base,r.nh);if(e&&e.src==='C')out.push({p:r.p,l:r.l,ad:r.ad||1,m:0,src:'S',nhs:[{ip:r.nh,ifn:e.nhs[0].ifn}],...(r.global?{gnh:true}:{})})}
  if(!I.vrf&&(c.kind==='host'||(c.kind!=='router'&&!c.ipRouting))){const g=c.dgw;if(g){const e=lpm(rib,g);if(e&&e.src==='C')out.push({p:'0.0.0.0',l:0,ad:1,m:0,src:'S*',nhs:[{ip:g,ifn:e.nhs[0].ifn}]})}}return out};
 let RIB={};for(const k of keys)RIB[k]=rSelect(CONN[k].concat(statics(k,CONN[k])));
 const nbrs={ospf:{},eigrp:{},rip:{}};let bgpState={sess:{},best:{},adjIn:{}};
 for(let round=0;round<5;round++){const learned={};for(const k of keys)learned[k]=[];
  for(const proto of ['ospf','eigrp','rip']){const R=keys.filter(k=>routing(k)&&instProto(INST[k],proto)),adj={};for(const r of R)adj[r]=[];
   for(const r of R){const Pr=instProto(INST[r],proto);for(const x of INST[r].ifs){if(!x.up||x.loop||!protoOn(proto,null,x,Pr)||Pr.passive.includes(x.name))continue;
    for(const o of R){if(ikDev(o)===ikDev(r))continue;const Po=instProto(INST[o],proto);if(proto==='eigrp'&&Po.asn!==Pr.asn)continue;for(const y of INST[o].ifs){if(!y.up||y.dom!==x.dom||!protoOn(proto,null,y,Po)||Po.passive.includes(y.name)||!inPfx(y.ip,x.ip,x.len))continue;
     if(x.tun?.mode==='mgre'&&y.tun?.mode==='mgre'&&x.tun.spoke&&y.tun.spoke)continue;if(proto==='ospf'&&typeof ospfTmMismatch==='function'&&ospfTmMismatch(x,y))continue;
     const cc=ifCostOf(t,INST[r].id,x,proto);adj[r].push({v:o,c:proto==='ospf'?cc:proto==='eigrp'?cc.delay:1,bw:proto==='eigrp'?cc.bw:0,ifn:x.name,nh:y.ip})}}}}
   nbrs[proto]=adj;
   const adv={};for(const r of R){const P=instProto(INST[r],proto),id=INST[r].id;adv[r]=[];for(const x of INST[r].ifs)if(x.up&&protoOn(proto,null,x,P))adv[r].push({p:n2ip(netOf(x.ip,x.len)),l:x.len,c:proto==='ospf'?ifCostOf(t,id,x,'ospf'):proto==='eigrp'?ifCostOf(t,id,x,'eigrp').delay:0,bw:proto==='eigrp'?ifCostOf(t,id,x,'eigrp').bw:0});
    for(const rd of P.redist||[]){const srcs={connected:['C'],static:['S'],ospf:['O','O E2'],eigrp:['D','D EX'],rip:['R'],bgp:['B'],isis:['i L1','i L2']}[rd.from]||[];for(const e of RIB[r])if(srcs.includes(e.src)&&e.src!==({ospf:'O',eigrp:'D',rip:'R'}[proto]))adv[r].push({p:e.p,l:e.l,c:0,bw:10000,ext:true})}
    if(P.dio&&(RIB[r].some(e=>e.l===0&&e.src!=='C')||P.dio==='always'))adv[r].push({p:'0.0.0.0',l:0,c:1,bw:10000,ext:true})}
   for(const r of R){const dist={[r]:0},fh={[r]:[]},mbw={[r]:Infinity},done=new Set();
    for(;;){let u=null,b=Infinity;for(const k in dist)if(!done.has(k)&&dist[k]<b){b=dist[k];u=k}if(u==null)break;done.add(u);
     for(const e of adj[u]||[]){const d=b+e.c,f0=u===r?[{ip:e.nh,ifn:e.ifn}]:fh[u];if(d<(dist[e.v]??Infinity)){dist[e.v]=d;fh[e.v]=f0.slice();mbw[e.v]=Math.min(mbw[u],e.bw||Infinity)}else if(d===dist[e.v])for(const x of f0)if(!fh[e.v].some(y=>y.ip===x.ip))fh[e.v].push(x)}}
    const best={};for(const a of R){if(a===r||dist[a]==null)continue;if(proto==='rip'&&dist[a]>15)continue;for(const x of adv[a]){if(RIB[r].some(e=>e.src==='C'&&e.p===x.p&&e.l===x.l))continue;
     let m,src,ad;if(proto==='ospf'){m=x.ext?20:dist[a]+x.c;src=x.ext?'O E2':'O';ad=110}else if(proto==='eigrp'){const bw=Math.min(mbw[a],x.bw||Infinity);const dl=dist[a]+x.c;m=Math.round(256*(1e7/(bw*1000)+dl));src=x.ext?'D EX':'D';ad=x.ext?170:90}else{m=dist[a]+1;src='R';ad=120;if(m>15)continue}
     const tie=x.ext?dist[a]:0,k=x.p+'/'+x.l,cur=best[k];if(!cur||m<cur.m||(m===cur.m&&tie<cur.tie))best[k]={p:x.p,l:x.l,ad,m,tie,src,nhs:fh[a].slice()};else if(m===cur.m&&tie===cur.tie)for(const h of fh[a])if(!cur.nhs.some(y=>y.ip===h.ip))cur.nhs.push(h)}}
    learned[r].push(...Object.values(best))}}
  bgpState=computeBgp(INST,RIB,learned,owner,routing);
  const nr={};for(const k of keys){const base=rSelect(CONN[k].concat(statics(k,CONN[k])).concat(learned[k]));const gbase=INST[k].vrf?(nr[INST[k].id]||RIB[INST[k].id]):base;
   const bg=(bgpState.best[k]||[]).map(b=>{if(b.local)return null;if(b.vpn){const e=lpm(gbase,b.nh);if(!e)return null;return{p:b.p,l:b.l,ad:200,m:0,src:'B',vpn:b.vpn,nhs:e.src==='C'?[{ip:b.nh,ifn:e.nhs[0].ifn}]:e.nhs.slice()}}
    const e=lpm(base,b.nh);if(!e)return null;return{p:b.p,l:b.l,ad:b.ebgp?20:200,m:0,src:'B',nhs:e.src==='C'?[{ip:b.nh,ifn:e.nhs[0].ifn}]:e.nhs.slice()}}).filter(Boolean);
   nr[k]=rSelect(base.concat(bg))}
  const same=JSON.stringify(nr)===JSON.stringify(RIB);RIB=nr;if(same&&round>0)break}
 return{RIB,nbrs,bgp:bgpState,INST}}
function computeBgp(INST,RIB,learned,owner,routing){const B=Object.keys(INST).filter(k=>routing(k)&&instBgp(INST[k])),G={};for(const k of B)G[k]=instBgp(INST[k]);const sess={},best={},adjIn={};
 const ribOf=k=>RIB[k].concat(learned[k]),gk=k=>INST[k].id;
 for(const r of B){const g=G[r];sess[r]={};for(const[nip,nb]of Object.entries(g.nbrs)){const st={state:'Idle',ras:nb.ras,pfx:0,why:'',vpn:!!nb.vpnv4};sess[r][nip]=st;if(nb.shut){st.state='Idle (Admin)';continue}
   const os=owner[nip]||[];const o=os.find(x=>G[ik(x.id,x.x.vrf)])||os[0];if(!o){st.why='이웃 주소를 가진 장비 없음';st.state='Active';continue}const yk=ik(o.id,o.x.vrf),gy=G[yk];if(!gy){st.state='Active';st.why=o.x.vrf?`상대의 VRF ${o.x.vrf} 에 BGP 없음 (address-family ipv4 vrf)`:'상대에 BGP 없음';continue}
   if(gy.asn!==nb.ras){st.state='Idle';st.why=`remote-as 불일치 (상대 AS ${gy.asn})`;continue}
   const e=lpm(ribOf(r),nip);if(!e){st.state='Active';st.why='이웃까지 경로 없음';continue}
   const src=nb.us?INST[r].ifs.find(x=>x.name===nb.us&&x.up)?.ip:INST[r].ifs.find(x=>x.name===e.nhs[0].ifn)?.ip;if(!src){st.state='Active';st.why=nb.us?`update-source ${nb.us} 이(가) 이 VRF/인스턴스에 없거나 다운`:'';continue}
   const back=gy.nbrs[src];if(!back){st.state='Active';st.why=`상대에 neighbor ${src} 설정 없음`;continue}if(back.ras!==g.asn){st.state='Idle';st.why='상대의 remote-as 불일치';continue}
   if(!lpm(ribOf(yk),src)){st.state='Active';st.why='상대가 돌아올 경로 없음';continue}if(g.asn!==gy.asn&&!nb.multihop&&!(e.src==='C')){st.state='Active';st.why='eBGP는 직접 연결 필요 (ebgp-multihop 없음)';continue}
   st.state='Established';st.peer=yk;st.src=src;st.ebgp=g.asn!==gy.asn;st.vpn=!!nb.vpnv4&&!!back.vpnv4;if(nb.vpnv4&&!back.vpnv4)st.why='상대가 vpnv4 를 activate 하지 않음'}}
 const loc={};for(const r of B){const g=G[r];loc[r]={};const add=(p,l)=>{loc[r][p+'/'+l]={p,l,path:[],nh:'0.0.0.0',local:true,ebgp:false,from:''}};
  for(const nt of g.nets)if(ribOf(r).some(e=>e.p===nt.p&&e.l===nt.l))add(nt.p,nt.l);
  for(const rd of g.redist||[]){const srcs={connected:['C'],static:['S'],ospf:['O','O E2'],eigrp:['D','D EX'],rip:['R'],isis:['i L1','i L2']}[rd.from]||[];for(const e of ribOf(r))if(srcs.includes(e.src))add(e.p,e.l)}}
 const vrfsOf=id=>B.filter(k=>INST[k].vrf&&INST[k].id===id);
 for(let it=0;it<14;it++){let ch=false;const put=(y,key,cand)=>{adjIn[y]=adjIn[y]||{};if(JSON.stringify(adjIn[y][key])!==JSON.stringify(cand)){adjIn[y][key]=cand;ch=true}};
  for(const r of B){for(const[nip,st]of Object.entries(sess[r])){if(st.state!=='Established')continue;const y=st.peer,yg=G[y];
   for(const[k,rt]of Object.entries(loc[r])){if(!st.ebgp&&!rt.local&&!rt.ebgp&&!(G[r].nbrs[nip]?.rrc||G[r].nbrs[rt.from]?.rrc))continue;if(!st.ebgp&&!rt.local&&rt.from===nip)continue;const path=st.ebgp?[G[r].asn,...rt.path]:rt.path;if(path.includes(yg.asn)&&st.ebgp)continue;
    const nh=st.ebgp||rt.local||G[r].nbrs[nip]?.nhs||rt.vpn?st.src:rt.nh;put(y,k+'@'+st.src,{p:rt.p,l:rt.l,path,nh,ebgp:st.ebgp,from:st.src,local:false})}
   // MP-BGP VPNv4: VRF 경로를 RT로 내보내고 받는 PE의 VRF로 가져옴 (다음 홉 = 보내는 PE의 update-source, 라벨 경로는 MPLS)
   if(st.vpn&&!INST[r].vrf){const dev=INST[r].id,ydev=INST[y].id;for(const vr of vrfsOf(dev)){const V=INST[vr].c.vrfs[INST[vr].vrf];if(!V?.rd||!V.exp?.length)continue;
    for(const[k,rt]of Object.entries(loc[vr])){if(rt.vpn)continue;for(const vy of vrfsOf(ydev)){const VY=INST[vy].c.vrfs[INST[vy].vrf];if(!VY?.imp?.some(x=>V.exp.includes(x)))continue;
     put(vy,k+'@vpn:'+st.src+':'+V.rd,{p:rt.p,l:rt.l,path:rt.path,nh:st.src,ebgp:false,from:st.src,local:false,vpn:{pe:dev,vrf:INST[vr].vrf,nh:st.src,rd:V.rd,rt:V.exp.join(',')}})}}}}}}
  for(const y of B){const cands={};for(const c of Object.values(adjIn[y]||{}))(cands[c.p+'/'+c.l]=cands[c.p+'/'+c.l]||[]).push(c);
   for(const[k,list]of Object.entries(cands)){if(loc[y][k]?.local)continue;const ok=list.filter(c=>lpm(ribOf(c.vpn?gk(y):y),c.nh));if(!ok.length){if(loc[y][k]){delete loc[y][k];ch=true}continue}
    ok.sort((a,b)=>a.path.length-b.path.length||(b.ebgp-a.ebgp)||(!!a.vpn-!!b.vpn)||ip2n(a.from)-ip2n(b.from));if(JSON.stringify(loc[y][k])!==JSON.stringify(ok[0])){loc[y][k]=ok[0];ch=true}}}
  if(!ch)break}
 for(const r of B){best[r]=Object.values(loc[r]);for(const st of Object.values(sess[r]))if(st.state==='Established')st.pfx=Object.values(adjIn[r]||{}).filter(c=>!c.vpn&&owner[c.from]?.some(o=>ik(o.id,o.x.vrf)===st.peer)).length}
 return{sess,best,adjIn}}

/* ---------------- 오버레이: GRE · IPsec VTI · DMVPN · VXLAN ---------------- */
const cryptoOf=c=>c.crypto||(c.crypto={isakmp:{},keys:{},ts:{},prof:{},maps:{},ik2:{prop:{},pol:{},kr:{},prof:{}}});
const sameSet=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
function ikeCheck(cA,cB,ipA,ipB,pA,pB){const XA=cA.crypto,XB=cB.crypto;if(!XA||!XB)return'crypto 설정이 없는 쪽이 있음';
 const tsA=XA.ts[pA.ts],tsB=XB.ts[pB.ts];if(!tsA)return`${cA.host}: transform-set ${pA.ts||'(지정 안 함)'} 없음`;if(!tsB)return`${cB.host}: transform-set ${pB.ts||'(지정 안 함)'} 없음`;if(!sameSet(tsA.t,tsB.t))return`IPsec transform-set 불일치 (${tsA.t.join(' ')} ↔ ${tsB.t.join(' ')})`;
 if(pA.ik2||pB.ik2){if(!pA.ik2||!pB.ik2)return'한쪽만 IKEv2 프로필 사용';const P=(X,n)=>X.ik2.prof[n],a=P(XA,pA.ik2),b=P(XB,pB.ik2);if(!a)return`${cA.host}: ikev2 profile ${pA.ik2} 없음`;if(!b)return`${cB.host}: ikev2 profile ${pB.ik2} 없음`;
  const idm=(p,ip)=>!p.match||p.match==='any'||inPfx(ip,p.match.ip,p.match.len);if(!idm(a,ipB))return`${cA.host}: match identity remote address 가 ${ipB} 와 맞지 않음`;if(!idm(b,ipA))return`${cB.host}: match identity remote address 가 ${ipA} 와 맞지 않음`;
  const psk=(X,p,ip)=>{const kr=X.ik2.kr[p.kr];if(!kr)return null;for(const pe of Object.values(kr.peers||{}))if(pe.addr&&inPfx(ip,pe.addr.ip,pe.addr.len))return pe.psk;return null};const ka=psk(XA,a,ipB),kb=psk(XB,b,ipA);if(!ka)return`${cA.host}: keyring 에 ${ipB} 의 pre-shared-key 없음`;if(!kb)return`${cB.host}: keyring 에 ${ipA} 의 pre-shared-key 없음`;if(ka!==kb)return'IKEv2 pre-shared-key 불일치';
  const props=X=>{const ps=Object.values(X.ik2.pol).flatMap(p=>p.props||[]).map(n=>X.ik2.prop[n]).filter(Boolean);return ps.length?ps:[{enc:['aes-cbc-256'],integ:['sha512'],group:['5']}]};const pa=props(XA),pb=props(XB);
  if(!pa.some(x=>pb.some(y=>x.enc.some(e=>y.enc.includes(e))&&x.integ.some(e=>y.integ.includes(e))&&x.group.some(e=>y.group.includes(e)))))return'IKEv2 proposal 불일치 (encryption · integrity · group)';return''}
 const pol=X=>{const v=Object.values(X.isakmp);return v};const a=pol(XA),b=pol(XB);if(!a.length)return`${cA.host}: crypto isakmp policy 없음`;if(!b.length)return`${cB.host}: crypto isakmp policy 없음`;
 if(!a.some(x=>b.some(y=>x.enc===y.enc&&x.hash===y.hash&&x.auth===y.auth&&x.group===y.group)))return'ISAKMP(IKEv1) 정책 불일치 (encryption · hash · authentication · group)';
 if(!a.some(x=>x.auth==='pre-share'&&b.some(y=>y.auth==='pre-share')))return'authentication pre-share 가 아님 (인증서 방식은 지원 안 함)';
 const key=(X,ip)=>{for(const[k,v]of Object.entries(X.keys)){const m=k.split('/');if(inPfx(ip,m[0],m[1]!=null?+m[1]:32))return v}return null};const ka=key(XA,ipB),kb=key(XB,ipA);
 if(ka==null)return`${cA.host}: crypto isakmp key … address ${ipB} 없음`;if(kb==null)return`${cB.host}: crypto isakmp key … address ${ipA} 없음`;if(ka!==kb)return'pre-shared key 불일치';return''}
function underReach(t,cfg,IF,RIB,D,owner,fromId,vrf,srcIp,dstIp,pk,l2){let cur=fromId,inX=null,inst=ik(fromId,vrf),links=[];const P={proto:pk.proto,src:srcIp,dst:dstIp,port:pk.port||null};
 for(let ttl=0;ttl<24;ttl++){const c=cfg[cur];if(inX?.ref.ain){const r=aclEval(c.acls[inX.ref.ain],P);if(r.act==='deny')return{ok:false,why:`${c.host} ${inX.name} IN ACL ${inX.ref.ain} 에서 ${pk.proto.toUpperCase()} 차단`}}
  if((IF[cur]||[]).some(x=>x.up&&x.ip===dstIp&&(x.vrf||'')===ikVrf(inst)))return{ok:true,links,dev:cur};const e=lpm(RIB[inst],dstIp);if(!e)return{ok:false,why:`${c.host} 에 ${dstIp} 경로 없음`};
  const h=e.nhs[0],outX=(IF[cur]||[]).find(x=>x.name===h.ifn);if(!outX)return{ok:false,why:'출구 인터페이스 없음'};if(outX.ref.aout){const r=aclEval(c.acls[outX.ref.aout],P);if(r.act==='deny')return{ok:false,why:`${c.host} ${outX.name} OUT ACL ${outX.ref.aout} 에서 ${pk.proto.toUpperCase()} 차단`}}
  const tg=h.ip||dstIp,nx=(owner[tg]||[]).find(o=>o.id!==cur&&o.x.dom===outX.dom);if(!nx)return{ok:false,why:`${c.host} 에서 다음 홉 ${tg} ARP 실패`};const p=l2(outX.dom,cur,nx.id);if(p)links.push(...p.filter(x=>typeof x==='number'));cur=nx.id;inX=nx.x;inst=ik(cur,nx.x.vrf)}
 return{ok:false,why:'TTL 초과'}}
function evalOverlay(t,cfg,IF,RIB,D,owner,failN,l2,down){const TUN=[],VX=[],U=D.U;
 for(const[id,c]of Object.entries(cfg))for(const[n,tu]of Object.entries(c.tuns||{})){const name=/^\d/.test(n)?'Tunnel'+n:n,x={name,ip:tu.ip,len:tu.len,ref:tu,key:`t:${id}:${name}`,up:false,vrf:tu.vrf||'',tun:{mode:tu.mode||'gre',ipsec:tu.mode==='ipsec'||!!tu.prof,srcIp:'',dst:tu.dst,why:'',peer:null,spoke:false,dev:id}};
  const T=x.tun,tv=tu.tvrf||'';if(!tu.ip&&T.mode!=='mgre'){}
  if(failN.has(id)){T.why='장비 다운'}else if(tu.shut){T.why='administratively down'}else if(tu.m6==='gre6'||tu.m6==='ipsec6'){T.u6=true;T.ipsec=tu.m6==='ipsec6';const st=window._t6cur?.[id+'|'+name];if(!st)T.why='IPv6 underlay 계산 중';else{T.srcIp=st.srcIp;x.tdst=st.dst;if(st.why)T.why=st.why;else{x.up=true;T.peer=st.peer;T.sa=T.ipsec}}}else{
   const s=tu.src?(ip2n(tu.src)!=null?(IF[id]||[]).find(y=>y.ip===tu.src):(IF[id]||[]).find(y=>y.name===tu.src)):null;
   if(!s)T.why=tu.src?`tunnel source ${tu.src} 이(가) 없음`:'tunnel source 없음';else if(!s.up)T.why=`tunnel source ${s.name} 다운`;else if((s.vrf||'')!==tv)T.why=`tunnel source 가 tunnel vrf(${tv||'global'}) 와 다름`;else{T.srcIp=s.ip;
    if(T.mode==='mgre'){x.up=true;T.spoke=(tu.nhrp?.nhs||[]).length>0}else if(!tu.dst)T.why='tunnel destination 없음';else if(!lpm(RIB[ik(id,tv)],tu.dst))T.why=`destination ${tu.dst} 경로 없음`;else if(down?.has(id+name))T.why='recursive routing (터널 목적지로 가는 경로가 터널 자신을 거침)';else x.up=!T.ipsec;}}
  if(tu.ip||(tu.v6&&(tu.v6.on||tu.v6.addrs?.length))||tu.m6)TUN.push({id,x});}
 const pk=T=>({proto:T.ipsec?'esp':'gre'});
 const reach2=(A,B)=>{const r1=underReach(t,cfg,IF,RIB,D,owner,A.id,A.x.ref.tvrf||'',A.x.tun.srcIp,B.x.tun.srcIp,pk(A.x.tun),l2);if(!r1.ok)return r1;const r2=underReach(t,cfg,IF,RIB,D,owner,B.id,B.x.ref.tvrf||'',B.x.tun.srcIp,A.x.tun.srcIp,pk(B.x.tun),l2);if(!r2.ok)return r2;
  if(A.x.tun.ipsec){const k1=underReach(t,cfg,IF,RIB,D,owner,A.id,A.x.ref.tvrf||'',A.x.tun.srcIp,B.x.tun.srcIp,{proto:'udp',port:500},l2);if(!k1.ok)return{ok:false,why:'IKE(UDP 500) '+k1.why}}return{ok:true}};
 const prof=(c,tu)=>{const p=c.crypto?.prof?.[tu.prof];return p?{ts:p.ts,ik2:p.ik2}:{ts:null}};
 // 점대점 GRE · IPsec VTI
 for(const A of TUN){const T=A.x.tun;if(T.u6){if(A.x.up&&T.peer){const B=TUN.find(b=>b.id===T.peer.dev&&b.x.name===T.peer.name);if(B)U(A.x.key,B.x.key)}continue}if(T.mode==='mgre'||!T.srcIp||!A.x.ref.dst)continue;const B=TUN.find(b=>b!==A&&b.x.tun.mode!=='mgre'&&b.x.tun.srcIp===A.x.ref.dst&&b.x.ref.dst===T.srcIp);
  if(!B){T.why=T.why||(T.ipsec?'IPsec SA 없음 — 상대 터널(소스 · 목적지가 반대인 터널) 없음':'상대 터널 없음 (소스 · 목적지가 반대인 터널이 없어 트래픽이 돌아오지 않음)');continue}
  if(B.x.tun.ipsec!==T.ipsec){T.why='양쪽 터널 모드 불일치 (gre ↔ ipsec)';continue}if((A.x.ref.key??null)!==(B.x.ref.key??null)){T.why='tunnel key 불일치';continue}
  if(!B.x.tun.srcIp)continue;const r=reach2(A,B);if(!r.ok){T.why='underlay: '+r.why;if(T.ipsec)A.x.up=false;continue}
  if(T.ipsec){const e=ikeCheck(cfg[A.id],cfg[B.id],T.srcIp,B.x.tun.srcIp,prof(cfg[A.id],A.x.ref),prof(cfg[B.id],B.x.ref));if(e){T.why='IPsec: '+e;A.x.up=false;continue}A.x.up=!!A.x.tun.srcIp&&!A.x.ref.shut&&!!lpm(RIB[ik(A.id,A.x.ref.tvrf||'')],A.x.ref.dst)&&!down?.has(A.id+A.x.name);T.sa=true}
  T.peer={dev:B.id,name:B.x.name};if(A.x.up)U(A.x.key,B.x.key)}
 // DMVPN (mGRE + NHRP)
 for(const S of TUN){const T=S.x.tun;if(T.mode!=='mgre'||!T.spoke||!S.x.up)continue;const nh=S.x.ref.nhrp;const hubIp=nh.nhs[0];const H=TUN.find(h=>h!==S&&h.x.tun.mode==='mgre'&&h.x.ip===hubIp&&h.x.up);
  if(!H){T.why=`NHRP: NHS ${hubIp} 를 가진 허브 터널 없음`;continue}if((nh.nid??null)!==(H.x.ref.nhrp?.nid??null)){T.why='NHRP network-id 불일치';continue}if((nh.auth||'')!==(H.x.ref.nhrp?.auth||'')){T.why='NHRP authentication 불일치';continue}
  const nbma=nh.map[hubIp]||nh.nhsNbma?.[hubIp];if(!nbma){T.why=`ip nhrp map ${hubIp} <허브 NBMA 주소> 없음`;continue}if(nbma!==H.x.tun.srcIp){T.why=`NHRP map 의 NBMA ${nbma} ≠ 허브 tunnel source ${H.x.tun.srcIp}`;continue}
  if(!inPfx(S.x.ip,H.x.ip,H.x.len)){T.why='허브와 다른 서브넷';continue}if((S.x.ref.key??null)!==(H.x.ref.key??null)){T.why='tunnel key 불일치';continue}const r=reach2(S,H);if(!r.ok){T.why='underlay: '+r.why;continue}
  if(T.ipsec||H.x.tun.ipsec){const e=ikeCheck(cfg[S.id],cfg[H.id],T.srcIp,H.x.tun.srcIp,prof(cfg[S.id],S.x.ref),prof(cfg[H.id],H.x.ref));if(e){T.why='IPsec: '+e;continue}}
  T.reg={hub:H.id,hubIp,nbma};(H.x.tun.spokes=H.x.tun.spokes||[]).push({dev:S.id,ip:S.x.ip,nbma:T.srcIp});U(S.x.key,H.x.key)}
 // VXLAN (정적 ingress-replication 또는 BGP EVPN)
 const VT=[];for(const[id,c]of Object.entries(cfg)){const v=c.vxlan;if(!v||failN.has(id)||v.shut)continue;const s=(IF[id]||[]).find(y=>y.name===v.src&&y.up);if(!s)continue;VT.push({id,c,src:s.ip,vrf:s.vrf||''})}
 for(let i=0;i<VT.length;i++)for(let j=i+1;j<VT.length;j++){const A=VT[i],B=VT[j];for(const[vni,av]of Object.entries(A.c.vxlan.vnis||{})){const bv=B.c.vxlan.vnis?.[vni];if(!bv)continue;
   const vlA=Object.entries(A.c.vlanVni||{}).find(([,x])=>String(x)===vni)?.[0],vlB=Object.entries(B.c.vlanVni||{}).find(([,x])=>String(x)===vni)?.[0];if(!vlA||!vlB)continue;
   const okp=(av.bgp&&bv.bgp)||((av.peers||[]).includes(B.src)&&(bv.peers||[]).includes(A.src));if(!okp)continue;
   const r1=underReach(t,cfg,IF,RIB,D,owner,A.id,A.vrf,A.src,B.src,{proto:'udp',port:4789},l2),r2=r1.ok&&underReach(t,cfg,IF,RIB,D,owner,B.id,B.vrf,B.src,A.src,{proto:'udp',port:4789},l2);
   const ed={a:A.id,b:B.id,vni,srcA:A.src,srcB:B.src,vlA,vlB,ok:!!(r1.ok&&r2.ok),why:r1.ok?(r2.ok?'':r2.why):r1.why};VX.push(ed);if(ed.ok)U(`v:${A.id}:${vlA}`,`v:${B.id}:${vlB}`)}}
 for(const{id,x}of TUN)if(x.ip)(IF[id]=IF[id]||[]).push(x);for(const xs of Object.values(IF))for(const x of xs)x.dom=D.f(x.key);
 return{TUN,VX}}
function labCompute(t,failN=new Set(),failL=new Set()){labSync(t);const key=JSON.stringify([t.id,t.lab._ver,[...failN].sort(),[...failL].sort(),t.links.length,t.nodes.length]);const hit=LABCM.get(key);if(hit){LABCM.delete(key);LABCM.set(key,hit);return hit}
 const cfg=t.lab.cfg,nd={};for(const n of t.nodes)nd[n.id]=n;const D=labDomains(t,failN,failL);let VXE=[];
 const l2path=(dom,a,b)=>{if(a===b)return[];const adj={};for(const[i,pairs]of Object.entries(D.linkDom))if(pairs.some(p=>D.f(p[0])===dom)){const l=t.links[i];(adj[l.a]=adj[l.a]||[]).push([l.b,+i]);(adj[l.b]=adj[l.b]||[]).push([l.a,+i])}
  for(const e of VXE)if(e.ok&&D.f(`v:${e.a}:${e.vlA}`)===dom){(adj[e.a]=adj[e.a]||[]).push([e.b,{vx:e,from:e.a}]);(adj[e.b]=adj[e.b]||[]).push([e.a,{vx:e,from:e.b}])}
  const prev={[a]:null},q=[a];while(q.length){const u=q.shift();if(u===b)break;for(const[v,i]of adj[u]||[])if(!(v in prev)){prev[v]={u,i};q.push(v)}}if(!(b in prev))return null;const p=[];let x=b;while(prev[x]){p.unshift(prev[x].i);x=prev[x].u}return p};
 const mkIF=()=>{const IF={};for(const id of Object.keys(cfg))IF[id]=failN.has(id)?[]:l3list(t,id,D,failN,failL);return IF};
 const mkOwner=IF=>{const o={};for(const[id,xs]of Object.entries(IF))for(const x of xs)if(x.up)(o[x.ip]=o[x.ip]||[]).push({id,x});return o};
 let IF=mkIF(),owner=mkOwner(IF),R=routeAll(t,cfg,IF,failN,owner),OV={TUN:[],VX:[]};
 const hasOv=Object.values(cfg).some(c=>Object.keys(c.tuns||{}).length||c.vxlan);
 if(hasOv){const down=new Set();for(let pass=0;pass<3;pass++){const R0=R;IF=mkIF();OV=evalOverlay(t,cfg,IF,R0.RIB,D,mkOwner(IF),failN,l2path,down);VXE=OV.VX;for(const xs of Object.values(IF))for(const x of xs)x.dom=D.f(x.key);owner=mkOwner(IF);R=routeAll(t,cfg,IF,failN,owner);
   let again=false;for(const{id,x}of OV.TUN){if(!x.up||x.tun.mode==='mgre')continue;const e=lpm(R.RIB[ik(id,x.ref.tvrf||'')],x.ref.dst);if(e&&e.nhs.some(h=>String(h.ifn).startsWith('Tunnel'))){down.add(id+x.name);again=true}}if(!again)break}}
 const RES={key,rib:R.RIB,ribi:R.RIB,IF,D,owner,nd,cfg,nbrs:R.nbrs,bgp:R.bgp,INST:R.INST,tun:OV.TUN,vx:OV.VX,po:D.po,failN,failL,l2path,_sa:{}};LABCM.set(key,RES);while(LABCM.size>12)LABCM.delete(LABCM.keys().next().value);return RES}

/* ---------------- HSRP · ACL · NAT ---------------- */
function hsrpActive(C,dom,vip,from,t){let best=null;for(const[id,xs]of Object.entries(C.IF))for(const x of xs){if(!x.up||x.dom!==dom||x.ref.hsrp?.vip!==vip)continue;const sc=(x.ref.hsrp.pri||100)*1e10+ip2n(x.ip);if(!best||sc>best.sc)best={id,x,sc}}return best}
const PORTN={www:80,http:80,https:443,ssh:22,telnet:23,ftp:21,'ftp-data':20,smtp:25,dns:53,domain:53,snmp:161,ntp:123,rdp:3389,mysql:3306,ldap:389,tftp:69,pop3:110,imap:143,bgp:179};
const addrStr=a=>a.len===0?'any':a.len===32?`host ${a.ip}`:`${a.ip} ${n2ip((~lenMask(a.len))>>>0)}`;
const portStr=p=>!p?'':p.op==='range'?` range ${p.a} ${p.b}`:` ${p.op} ${p.a}`;
const aclLine=(e,std)=>e.remark?`remark ${e.remark}`:`${e.act} ${std?'':e.proto+' '}${addrStr(e.s)}${std?'':' '+addrStr(e.d)+portStr(e.port)}${e.icmp?' '+e.icmp:''}${e.est?' established':''}`;
function parseAddr(tk,i){const w=(tk[i]||'').toLowerCase();if(w==='any')return[{ip:'0.0.0.0',len:0},i+1];if(w==='host'){if(ip2n(tk[i+1])==null)return[null,i];return[{ip:tk[i+1],len:32},i+2]}
 if(w.includes('/')){const[a,l]=w.split('/');if(ip2n(a)==null)return[null,i];return[{ip:n2ip(netOf(a,+l)),len:+l},i+1]}
 if(ip2n(w)!=null){if(tk[i+1]&&ip2n(tk[i+1])!=null){const l=wildLen(tk[i+1]);if(l==null)return[null,i];return[{ip:n2ip(netOf(w,l)),len:l},i+2]}return[{ip:w,len:32},i+1]}return[null,i]}
function parsePort(tk,i){const op=(tk[i]||'').toLowerCase();const pv=x=>PORTN[(x||'').toLowerCase()]??(+x||null);if(['eq','neq','lt','gt'].includes(op)&&tk[i+1])return[{op,a:pv(tk[i+1])},i+2];if(op==='range'&&tk[i+2])return[{op,a:pv(tk[i+1]),b:pv(tk[i+2])},i+3];return[null,i]}
function parseAce(tk,std){const act=(tk[0]||'').toLowerCase();if(act==='remark')return{remark:tk.slice(1).join(' ')};if(!['permit','deny'].includes(act))return null;let i=1,proto='ip';
 if(!std){proto=(tk[1]||'').toLowerCase();if(proto==='ahp')proto='ah';if(!['ip','tcp','udp','icmp','esp','gre','ah','ospf','eigrp'].includes(proto))return null;i=2}
 const[s,j]=parseAddr(tk,i);if(!s)return null;if(std)return{act,proto:'ip',s,d:null};let k=j;if(['tcp','udp'].includes(proto)){const[,k2]=parsePort(tk,k);k=k2}
 const[d,k3]=parseAddr(tk,k);if(!d)return null;let port=null,k4=k3;if(['tcp','udp'].includes(proto)){[port,k4]=parsePort(tk,k3)}
 const rest=tk.slice(k4).map(x=>x.toLowerCase());return{act,proto,s,d,port,icmp:proto==='icmp'&&['echo','echo-reply'].includes(rest[0])?rest[0]:'',est:rest.includes('established')}}
const portMatch=(p,v)=>{if(!p)return true;if(v==null)return false;return p.op==='eq'?v===p.a:p.op==='neq'?v!==p.a:p.op==='lt'?v<p.a:p.op==='gt'?v>p.a:v>=p.a&&v<=p.b};
function aclEval(acl,pk){if(!acl)return{act:'permit',why:'ACL 없음 (모두 허용)'};const ents=acl.ents.filter(e=>!e.remark);for(let i=0;i<ents.length;i++){const e=ents[i];
  if(e.proto!=='ip'&&e.proto!==pk.proto)continue;if(!inPfx(pk.src,e.s.ip,e.s.len))continue;if(!acl.std&&e.d&&!inPfx(pk.dst,e.d.ip,e.d.len))continue;
  if(['tcp','udp'].includes(e.proto)&&!portMatch(e.port,pk.reply?null:pk.port))continue;if(e.est&&!pk.reply)continue;if(e.icmp==='echo'&&pk.reply)continue;if(e.icmp==='echo-reply'&&!pk.reply)continue;
  e.hits=(e.hits||0)+1;return{act:e.act,why:`${e.act} — ${aclLine(e,acl.std)}`}}return{act:'deny',why:'일치하는 줄 없음 → 암시적 deny any'}}
const SIMNAT={};
function natOut(t,C,id,inX,outX,pk){const c=C.cfg[id];if(inX?.ref.nat!=='inside'||outX.ref.nat!=='outside')return null;
 for(const s of c.nat.statics)if(s.l===pk.src)return{g:s.g,how:`static ${s.l} → ${s.g}`};
 for(const d of c.nat.dyn){const acl=c.acls[d.acl];if(!acl||aclEval(acl,{...pk,dst:pk.dst}).act!=='permit')continue;
  if(d.ifn){const x=C.IF[id].find(y=>y.name===d.ifn);if(x)return{g:x.ip,how:`PAT ${pk.src} → ${x.ip} (interface ${d.ifn} overload)`}}
  if(d.pool){const pl=c.nat.pools[d.pool];if(pl)return{g:pl.start,how:`pool ${d.pool} ${pk.src} → ${pl.start}${d.ovl?' overload':''}`}}}return null}
function natIn(C,id,inX,pk,xl){const c=C.cfg[id];if(inX?.ref.nat!=='outside')return null;if(xl?.[pk.dst])return{l:xl[pk.dst],how:`역변환 ${pk.dst} → ${xl[pk.dst]}`};for(const s of c.nat.statics)if(s.g===pk.dst)return{l:s.l,how:`static ${s.g} → ${s.l}`};return null}

/* ---------------- 포워딩 ---------------- */
function cmapMatch(c,name,pk){const m=c.crypto?.maps?.[name];if(!m)return null;for(const seq of Object.keys(m).map(Number).sort((a,b)=>a-b)){const e=m[seq];const acl=c.acls[e.acl];if(acl&&aclEval(acl,pk).act==='permit')return{seq,...e}}return null}
function cmapSA(t,C,cur,outX,ent,failN,failL,depth){const k=[cur,outX.name,ent.seq].join('|');if(C._sa[k])return C._sa[k];const c=C.cfg[cur];let r={why:''};
 const o=(C.owner[ent.peer]||[])[0];if(!ent.peer)r.why='set peer 없음';else if(!o)r.why=`peer ${ent.peer} 를 가진 장비 없음`;else{const cy=C.cfg[o.id],py=o.x,pm=cy.crypto?.maps?.[py.ref.cmap];
  if(!py.ref.cmap||!pm)r.why=`${cy.host} ${py.name} 에 crypto map 이 적용되지 않음`;else{const pe=Object.entries(pm).find(([,e])=>e.peer===outX.ip);if(!pe)r.why=`${cy.host} crypto map 에 set peer ${outX.ip} 항목 없음`;else{
   r.peerDev=o.id;r.peerX=py;r.peerEnt={seq:+pe[0],...pe[1]};const e=ikeCheck(c,cy,outX.ip,ent.peer,{ts:ent.ts,ik2:ent.ik2},{ts:pe[1].ts,ik2:pe[1].ik2});if(e)r.why=e;else{
    const u=labTrace(t,cur,ent.peer,{proto:'udp',src:outX.ip,dst:ent.peer,port:500},failN,failL,{depth:depth+1,vrf:outX.vrf||'',raw:true});if(!u.ok)r.why='IKE(UDP 500) 경로: '+u.why}}}}
 return C._sa[k]=r}
function labTrace(t,srcId,dstIp,pk0,failN,failL,ctx={}){const C=labCompute(t,failN,failL),steps=[],links=[],nodes=[srcId],fw=new Set(),xl={...(ctx.xl||{})};let pk={...pk0};const depth=ctx.depth||0;
 const R=(ok,why,at)=>({ok,why,steps,links,nodes,fw,xl,pk,at});
 if(failN.has(srcId))return R(false,'출발 장비가 다운 상태');
 let cur=srcId,inX=null,ttl=48,lsp=null,vrf=ctx.vrf??((C.IF[srcId]||[]).find(x=>x.ip===pk.src)?.vrf||'');pk.dst=dstIp;
 const addNodes=ns=>{for(const x of ns)if(!nodes.includes(x))nodes.push(x)};
 const sub=(u,tag)=>{for(const s of u.steps)steps.push({...s,name:'  ↳ '+tag+' '+s.name,sub:true});links.push(...u.links);addNodes(u.nodes)};
 const addL2=(dom,a,b,st)=>{const p=C.l2path(dom,a,b);if(!p)return true;for(const it of p){if(typeof it==='number'){links.push(it);const l=t.links[it];addNodes([l.a,l.b])}else{const e=it.vx,fromA=it.from===e.a,s1=fromA?e.srcA:e.srcB,d1=fromA?e.srcB:e.srcA,dev=fromA?e.a:e.b;
   const u=labTrace(t,dev,d1,{proto:'udp',src:s1,dst:d1,port:4789},failN,failL,{depth:depth+1,vrf:'',raw:true});st.route+=` · [VXLAN VNI ${e.vni}] ${C.cfg[e.a].host} ⇄ ${C.cfg[e.b].host}`;if(!u.ok){st.drop=`VXLAN underlay 실패: ${u.why}`;return false}sub(u,'[VXLAN]')}}return true};
 while(ttl-->0){const c=C.cfg[cur],n=C.nd[cur],st={dev:cur,name:c?.host||n?.name,inIf:inX?.name||'',acl:'',route:'',out:'',nat:'',vrf};steps.push(st);
  if(!c){st.drop='랩 설정 없음';return R(false,st.drop,cur)}
  const isFw=n?.type==='firewall';
  if(inX?.ref.ain){const skip=isFw&&ctx.stateful?.has(cur)&&!(c._asa&&pk.proto==='icmp'&&!c._asa.icmp);const r=skip?{act:'permit',why:'상태 기반: 허용된 세션의 응답'}:aclEval(c.acls[inX.ref.ain],pk);st.acl=`IN ${inX.ref.ain}: ${r.why}`;if(r.act==='deny'){st.drop=`${inX.name} 들어올 때 ACL ${inX.ref.ain}에서 차단`;return R(false,st.drop,cur)}}
  if(!lsp){const ni=natIn(C,cur,inX,pk,ctx.xl);if(ni){st.nat=ni.how;pk.dst=ni.l}}
  if(!lsp&&!ctx.nolb&&typeof lbIn==='function'){const lb=lbIn(t,C,cur,pk,failN,failL,depth);if(lb){if(lb.drop){st.drop=lb.drop;return R(false,st.drop,cur)}if(lb.arrive){st.route=(st.route?st.route+' · ':'')+'목적지 도착 — '+lb.arrive;return R(true)}st.nat=(st.nat?st.nat+' · ':'')+lb.how;xl[lb.dst]=pk.dst;pk.dst=lb.dst;pk.port=lb.port}}
  if(!lsp&&c._asa&&!ctx.raw&&!ctx.stateful?.has(cur)&&typeof asaBox==='function'){const bx=asaBox(C,cur,c,inX,pk);if(bx){st.drop=bx;return R(false,bx,cur)}}
  if(isFw)fw.add(cur);
  if(lsp&&cur===lsp.pe){st.route=`MPLS 라벨 제거 → VRF ${lsp.vrf} 에서 조회`;vrf=lsp.vrf;st.vrf=vrf;lsp=null}
  if(!lsp&&((C.IF[cur]||[]).some(x=>x.up&&x.ip===pk.dst&&(x.vrf||'')===vrf)||vipActive(t,C,pk.dst)===cur)){st.route=(st.route?st.route+' · ':'')+'목적지 도착';return R(true)}
  let look=lsp?lsp.nh:pk.dst,e=lpm(C.ribi[ik(cur,lsp?'':vrf)],look);
  if(!e){st.drop=`경로 없음 — ${!lsp&&vrf?`VRF ${vrf} 라우팅 테이블에 `:''}${look} 와 일치하는 경로가 없음${c.kind==='host'?' (게이트웨이 확인)':''}`;return R(false,st.drop,cur)}
  if(e.vpn&&!lsp){lsp={pe:e.vpn.pe,vrf:e.vpn.vrf,nh:e.vpn.nh};st.route=`B ${e.p}/${e.l} [VPNv4 RD ${e.vpn.rd} · RT ${e.vpn.rt}] → PE ${C.cfg[e.vpn.pe]?.host} (${e.vpn.nh}) · MPLS 라벨 붙임 · `;
   e=lpm(C.ribi[ik(cur,'')],lsp.nh);if(!e){st.drop=`원격 PE ${lsp.nh} 로 가는 global 경로 없음 (IGP에 루프백 광고 확인)`;return R(false,st.drop,cur)}}
  const h=e.nhs[hash(pk.src+pk.dst+pk.proto+(pk.port||''))%e.nhs.length],outX=(C.IF[cur]||[]).find(x=>x.name===h.ifn);
  if(!outX){st.drop=`출구 인터페이스 ${h.ifn} 없음`;return R(false,st.drop,cur)}
  st.route+=`${e.src} ${e.p}/${e.l}${e.src!=='C'?` [${e.ad}/${e.m}]`:''} → ${h.ip?'via '+h.ip:'직접 연결'} (${h.ifn})${e.nhs.length>1?` · ECMP ${e.nhs.length}개 중 하나`:''}${e.gnh?' · 다음 홉은 global 테이블':''}`;st.out=h.ifn;
  if(lsp&&!outX.ref.mpls&&!outX.tun){st.drop=`MPLS 라벨 경로 끊김 — ${h.ifn} 에 mpls ip 가 없음 (LDP 이웃 없음)`;return R(false,st.drop,cur)}
  if(lsp){const nb=(C.owner[h.ip||lsp.nh]||[]).find(o=>o.id!==cur&&o.x.dom===outX.dom);if(nb&&nb.id!==lsp.pe&&!nb.x.ref.mpls){st.drop=`MPLS 라벨 경로 끊김 — ${C.cfg[nb.id].host} ${nb.x.name} 에 mpls ip 가 없음`;return R(false,st.drop,cur)}}
  if(!lsp){const no=natOut(t,C,cur,inX,outX,pk);if(no){st.nat=(st.nat?st.nat+' · ':'')+no.how;xl[no.g]=pk.src;pk.src=no.g;(SIMNAT[cur]=SIMNAT[cur]||{})[no.g+'|'+xl[no.g]]={g:no.g,l:xl[no.g],dst:pk.dst,proto:pk.proto,t:Date.now()}}}
  if(!lsp&&c._asa&&!ctx.raw&&typeof asaGate==='function'){const a=asaGate(C,cur,c,inX,outX,pk,ctx.stateful?.has(cur));if(a){if(a.why)st.acl=(st.acl?st.acl+' · ':'')+a.why;if(a.drop){st.drop=a.drop;return R(false,st.drop,cur)}if(a.conn)(ASACONN[cur]=ASACONN[cur]||{})[a.conn.k]=a.conn}}
  if(outX.ref.aout){const skip=isFw&&ctx.stateful?.has(cur)&&!(c._asa&&pk.proto==='icmp'&&!c._asa.icmp);const r=skip?{act:'permit',why:'상태 기반'}:aclEval(c.acls[outX.ref.aout],pk);st.acl+=(st.acl?' · ':'')+`OUT ${outX.ref.aout}: ${r.why}`;if(r.act==='deny'){st.drop=`${h.ifn} 나갈 때 ACL ${outX.ref.aout}에서 차단`;return R(false,st.drop,cur)}}
  // crypto map (정책 기반 IPsec)
  if(!lsp&&!ctx.raw&&outX.ref.cmap){const ent=cmapMatch(c,outX.ref.cmap,pk);if(ent){if(depth>3){st.drop='터널 중첩이 너무 깊음';return R(false,st.drop,cur)}const sa=cmapSA(t,C,cur,outX,ent,failN,failL,depth);
    if(sa.why){st.drop=`IPsec(crypto map ${outX.ref.cmap} ${ent.seq}) 실패 — ${sa.why}`;return R(false,st.drop,cur)}
    const cy=C.cfg[sa.peerDev],pacl=cy.acls[sa.peerEnt.acl];if(!pacl||aclEval(pacl,{...pk,src:pk.dst,dst:pk.src}).act!=='permit'){st.drop=`IPsec 실패 — ${cy.host} 의 crypto ACL ${sa.peerEnt.acl} 이(가) 대칭이 아님 (이 트래픽의 반대 방향이 permit 되지 않음)`;return R(false,st.drop,cur)}
    st.route+=` · [IPsec crypto map ${outX.ref.cmap} ${ent.seq}] ESP ${outX.ip} → ${ent.peer}`;const u=labTrace(t,cur,ent.peer,{proto:'esp',src:outX.ip,dst:ent.peer},failN,failL,{depth:depth+1,vrf:outX.vrf||'',raw:true});
    if(!u.ok){st.drop=`IPsec ESP 경로 실패 — ${u.why}`;return R(false,st.drop,cur)}sub(u,'[ESP]');cur=sa.peerDev;inX=sa.peerX;vrf=sa.peerX.vrf||'';continue}}
  // 터널 (GRE · IPsec VTI · DMVPN)
  if(outX.tun){const T=outX.tun;if(depth>3){st.drop='터널 중첩이 너무 깊음';return R(false,st.drop,cur)}let nbma,px;
   if(T.mode==='mgre'){const tg=h.ip||pk.dst,o=(C.owner[tg]||[]).find(q=>q.id!==cur&&q.x.dom===outX.dom&&q.x.tun);if(!o){st.drop=`NHRP 해석 실패 — ${tg} 의 NBMA 주소를 모름 (등록 안 된 스포크)`;return R(false,st.drop,cur)}nbma=o.x.tun.srcIp;px={dev:o.id,x:o.x}}
   else{if(!T.peer){st.drop=`${outX.name}: ${T.why||'상대 터널 없음'}`;return R(false,st.drop,cur)}nbma=outX.tdst||outX.ref.dst;px={dev:T.peer.dev,x:(C.IF[T.peer.dev]||[]).find(y=>y.name===T.peer.name)}}
   if(!px.x?.up){st.drop=`상대 터널 ${px.x?.name||''} 다운 — ${px.x?.tun?.why||''}`;return R(false,st.drop,cur)}
   const tag=(T.ipsec?(T.mode==='mgre'?'DMVPN+IPsec':'IPsec VTI'):(T.mode==='mgre'?'DMVPN':'GRE'))+(T.u6?' · IPv6 underlay':'');st.route+=` · [${tag}] ${T.srcIp} → ${nbma}`;
   const u=labTrace(t,cur,nbma,{proto:T.ipsec?'esp':'gre',src:T.srcIp,dst:nbma},failN,failL,{depth:depth+1,vrf:outX.ref.tvrf||'',raw:true});if(!u.ok){st.drop=`터널 underlay 실패 — ${u.why}`;return R(false,st.drop,cur)}
   sub(u,`[${T.ipsec?'ESP':'GRE'}]`);cur=px.dev;inX=px.x;vrf=px.x.vrf||'';continue}
  const target=h.ip||(lsp?lsp.nh:pk.dst);let nx=(C.owner[target]||[]).find(o=>o.id!==cur&&o.x.dom===outX.dom);
  if(!nx){const a=hsrpActive(C,outX.dom,target,cur,t);if(a&&a.id!==cur){nx={id:a.id,x:a.x};st.route+=` · HSRP ${target} Active = ${C.cfg[a.id].host}`}}
  if(!nx){st.drop=`ARP 실패 — 같은 VLAN/세그먼트에 ${target} 가 없음 (VLAN · 트렁크 · EtherChannel · 주소 확인)`;return R(false,st.drop,cur)}
  if(!addL2(outX.dom,cur,nx.id,st))return R(false,st.drop,cur);
  cur=nx.id;inX=nx.x;if(!lsp)vrf=nx.x.vrf||''}
 return R(false,'TTL 초과 — 라우팅 루프')}
function vipActive(t,C,ip){for(const xs of Object.values(C.IF))for(const x of xs)if(x.ref.hsrp?.vip===ip&&x.up){const a=hsrpActive(C,x.dom,ip,null,t);return a?.id}return null}
const devIp=(t,id)=>{labSync(t);const c=t.lab.cfg[id];if(!c)return null;const C=labCompute(t,...labFails(t));const x=(C.IF[id]||[]).find(y=>y.up&&!y.loop&&!y.tun&&!y.vrf)||(C.IF[id]||[]).find(y=>y.up&&!y.tun)||(C.IF[id]||[]).find(y=>y.up);return x?.ip||Object.values(c.ports).find(p=>p.ip)?.ip||null};
function labPing(t,srcId,dst,pk,failN,failL){const f=labTrace(t,srcId,dst,pk,failN,failL);if(!f.ok)return{ok:false,fwd:f};
 const back=f.steps.at(-1).dev,rp={proto:pk.proto,src:f.pk.dst,dst:f.pk.src,port:null,reply:true};
 const r=labTrace(t,back,f.pk.src,rp,failN,failL,{stateful:f.fw,xl:f.xl});return{ok:r.ok,fwd:f,ret:r}}
function labFails(t){return t&&SIM.tid===t.id?[new Set(SIM.failN),new Set(SIM.failL)]:[new Set(),new Set()]}

/* ---------------- 흐름 시뮬레이션 (설정 기반) ---------------- */
function labSimulate(t,flows,failN,failL){labSync(t);const res={},load={};
 for(const f of flows){const s=devIp(t,f.src),d=f.dstIp||devIp(t,f.dst);if(!s||!d){res[f.id]={ok:false,why:'출발 또는 도착 장비에 IP가 없음 (랩 콘솔에서 설정)'};continue}
  const pk={proto:f.proto||'tcp',src:s,dst:d,port:f.port||80},r=labPing(t,f.src,d,pk,failN,failL);
  if(!r.ok){res[f.id]={ok:false,why:r.fwd.ok?'응답 경로: '+r.ret.why:r.fwd.why,trace:r.fwd,ret:r.ret};continue}
  let prev=f.src;for(const i of r.fwd.links){const l=t.links[i],dir=l.a===prev?0:1;load[i]=load[i]||[0,0];load[i][dir]+=f.mbps;prev=l.a===prev?l.b:l.a}
  res[f.id]={ok:true,paths:[{nodes:r.fwd.nodes,links:r.fwd.links}],links:new Set(r.fwd.links),lat:r.fwd.links.reduce((a,i)=>a+(KDEF[t.links[i].kind||'utp']?.lat||.1)+.02,0),cost:r.fwd.steps.length-1,trace:r.fwd,ret:r.ret}}
 const util={};for(const[i,[a,b]]of Object.entries(load)){const bw=bwOf(t.links[i]);util[i]={u:Math.max(a,b)/bw,dir:b>a?1:0,mbps:Math.max(a,b),a,b,bw}}
 return{res,util}}
