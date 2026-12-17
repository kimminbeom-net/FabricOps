/* FabricOps · 벤더별 랩 CLI
   장비 벤더 · 모델에 따라 CLI 방언을 고릅니다: Cisco IOS · NX-OS, Arista EOS, Juniper Junos, Huawei VRP,
   Fortinet FortiOS, Palo Alto PAN-OS, Check Point Gaia.
   모든 방언은 같은 랩 모델(lab.js)을 바꾸고, 라우팅 · ACL · NAT 계산도 같은 엔진을 씁니다.
   방언마다 명령 · 프롬프트 · 출력 형식 · 설정 내보내기 형식이 다릅니다. 실제 장비 OS가 아닌 학습용 모델입니다. */
'use strict';
const maskOf=l=>n2ip(lenMask(l)),wildOf=l=>n2ip((~lenMask(l))>>>0);
const cidr=s=>{const m=String(s||'').match(/^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/);if(!m||ip2n(m[1])==null||+m[2]>32)return null;return{ip:m[1],len:+m[2]}};
const ipMask=(a,b)=>{const c=cidr(a);if(c)return c;if(ip2n(a)!=null&&b!=null&&maskLen(b)!=null)return{ip:a,len:maskLen(b)};if(ip2n(a)!=null&&b!=null&&/^\d{1,2}$/.test(b))return{ip:a,len:+b};return null};
const areaNum=a=>a==null?0:/^\d+$/.test(a)?+a:a==='backbone'?0:(ip2n(a)??0);
const ANY={ip:'0.0.0.0',len:0};
const unq=s=>String(s??'').replace(/^"(.*)"$/,'$1');
const vC=s=>{const t=s.labT;return labCompute(t,...labFails(t))};
const DSHORT={ios:'IOS',nxos:'NX-OS',eos:'EOS',junos:'Junos',vrp:'VRP',fortios:'FortiOS',panos:'PAN-OS',gaia:'Gaia'};
const devDialect=s=>{const c=s.labT?.lab?.cfg?.[s.node.id];if(c?.kind==='host')return'vpcs';const n=s.labT?.nodes.find(x=>x.id===s.node.id)||s.node;return dialectOf(n,c)};

/* IOS 엔진에 명령을 넣는 도우미: groups = [[줄...], 함수, ...] (그룹마다 설정 모드에서 시작) */
function iosRun(s,groups){const x={node:s.node,labT:s.labT,mode:'config',ctx:null,hist:[]},errs=[],prev=S._bld;S._bld=true;
 try{for(let g of groups){if(typeof g==='function')g=g();if(!g)continue;if(g.err){errs.push(g.err);continue}x.mode='config';x.ctx=null;
  for(const l of g){const o=labCliIOS(x,l);if(o&&/^%/.test(o)&&!/^%LINK|주의/.test(o))errs.push(o.replace(/^% ?/,''))}}}finally{S._bld=prev}
 return errs}
const iosNameOf=(c,raw)=>{const al=c._alias?.[String(raw).toLowerCase()];if(al)return al;{const m=String(raw).match(/^(?:ae|eth-trunk|bond|po)(\d+)$/i);if(m&&c.pos?.[m[1]])return'Port-channel'+m[1]}if(c.tuns?.[raw])return/^\d/.test(raw)?'Tunnel'+raw:raw;const r=resolveIf(c,raw);if(!r)return null;return ifName(r)};
const ifByIp=(c,ip)=>{for(const[k,p]of Object.entries(c.ports))if(p.ip===ip)return k;for(const[k,p]of Object.entries(c.subifs))if(p.ip===ip)return k;for(const[k,p]of Object.entries(c.svis))if(p.ip===ip)return'Vlan'+k;for(const[k,p]of Object.entries(c.loops))if(p.ip===ip)return'Loopback'+k;return null};
function ifTable(t,C,id){const c=C.cfg[id],out=[];
 const phys=p=>{const l=p&&t.links.find(x=>x.id===p.link);if(!l||p.shut||C.failN.has(id))return false;const i=t.links.indexOf(l),peer=l.a===id?l.b:l.a;if(C.failL.has(i)||C.failN.has(peer))return false;const pp=portOf(t,peer,l.id);return!!pp&&!pp.p.shut};
 for(const[k,p]of Object.entries(c.ports))out.push({name:k,kind:'port',ref:p,ip:p.mode==='routed'?p.ip:'',len:p.len,admin:!p.shut,link:phys(p),mode:p.mode});
 for(const[k,s]of Object.entries(c.subifs))out.push({name:k,kind:'sub',ref:s,ip:s.ip,len:s.len,admin:!s.shut,link:!s.shut&&!!s.vlan&&phys(c.ports[s.parent]),vlan:s.vlan,parent:s.parent});
 for(const[v,s]of Object.entries(c.svis)){const x=(C.IF[id]||[]).find(y=>y.name==='Vlan'+v);out.push({name:'Vlan'+v,kind:'svi',v,ref:s,ip:s.ip,len:s.len,admin:!s.shut,link:!!x?.up})}
 for(const[k,s]of Object.entries(c.loops))out.push({name:'Loopback'+k,kind:'loop',k,ref:s,ip:s.ip,len:s.len,admin:!s.shut,link:!s.shut&&!C.failN.has(id)});
 return out}
function vPing(s,ip,srcIp){const t=s.labT,id=s.node.id,[fn,fl]=labFails(t),src=srcIp||devIp(t,id);if(!src)return{ok:false,noip:true,why:'이 장비에 IP가 없습니다'};
 const r=labPing(t,id,ip,{proto:'icmp',src,dst:ip},fn,fl);showTrace(t,{ok:r.ok,fwd:r.fwd,ret:r.ret});return{ok:r.ok,src,why:r.ok?'':(r.fwd.ok?'응답(돌아오는 길) — '+r.ret.why:r.fwd.why),hops:r.fwd.steps?.length||1}}
function vTrace(s,ip){const t=s.labT,id=s.node.id,[fn,fl]=labFails(t),src=devIp(t,id);if(!src)return null;const r=labTrace(t,id,ip,{proto:'icmp',src,dst:ip},fn,fl);showTrace(t,{ok:r.ok,fwd:r,ret:null});const C=labCompute(t,fn,fl);
 return{ok:r.ok,why:r.why,hops:r.steps.slice(1).map(st=>({ip:(C.IF[st.dev]||[]).find(y=>y.name===st.inIf)?.ip||'*',name:st.name,drop:!!st.drop}))}}
const srcIpOf=(s,c,ifn)=>{const nm=iosNameOf(c,ifn);if(!nm)return null;const x=(vC(s).IF[s.node.id]||[]).find(y=>y.name===nm);return x?.ip||null};
const NOTE_NOAPPLY='(랩에서는 받기만 하고 계산에 반영하지 않는 설정입니다)';

/* ---------------- 공통 방화벽 정책 → ACL · NAT 변환 (FortiOS · PAN-OS) ---------------- */
const SVC={ALL:[{proto:'ip'}],any:[{proto:'ip'}],'application-default':[{proto:'ip'}],HTTP:[{proto:'tcp',port:80}],HTTPS:[{proto:'tcp',port:443}],SSH:[{proto:'tcp',port:22}],TELNET:[{proto:'tcp',port:23}],DNS:[{proto:'udp',port:53},{proto:'tcp',port:53}],
 PING:[{proto:'icmp'}],ALL_ICMP:[{proto:'icmp'}],SMTP:[{proto:'tcp',port:25}],FTP:[{proto:'tcp',port:21}],RDP:[{proto:'tcp',port:3389}],NTP:[{proto:'udp',port:123}],SNMP:[{proto:'udp',port:161}],
 'service-http':[{proto:'tcp',port:80}],'service-https':[{proto:'tcp',port:443}],ssl:[{proto:'tcp',port:443}],'web-browsing':[{proto:'tcp',port:80}],ping:[{proto:'icmp'}],ssh:[{proto:'tcp',port:22}],dns:[{proto:'udp',port:53}]};
function l3Refs(c){const out=[];for(const[k,p]of Object.entries(c.ports))if(p.mode==='routed'&&!p.chg)out.push({name:k,ref:p});for(const[k,p]of Object.entries(c.pos||{}))if(p.mode==='routed')out.push({name:'Port-channel'+k,ref:p});for(const[k,p]of Object.entries(c.tuns||{}))out.push({name:/^\d/.test(k)?'Tunnel'+k:k,ref:p});for(const[k,p]of Object.entries(c.subifs))out.push({name:k,ref:p});for(const[k,p]of Object.entries(c.svis))out.push({name:'Vlan'+k,ref:p});for(const[k,p]of Object.entries(c.loops))out.push({name:'Loopback'+k,ref:p});return out}
function fwPolicyApply(c,prefix,enforce,zoneOf,rules,nats,intrazone){
 for(const nm of Object.keys(c.acls))if(nm.startsWith(prefix))delete c.acls[nm];
 const L3=l3Refs(c);for(const x of L3){if(String(x.ref.ain||'').startsWith(prefix))x.ref.ain='';if(String(x.ref.aout||'').startsWith(prefix))x.ref.aout=''}
 c.nat.dyn=c.nat.dyn.filter(d=>!String(d.acl).startsWith(prefix));if(c._fwNat){for(const x of L3)x.ref.nat='';c._fwNat=false}
 if(!enforce)return;
 const own=L3.filter(x=>x.ref.ip).map(x=>x.ref.ip),net=x=>({ip:n2ip(netOf(x.ref.ip,x.ref.len)),len:x.ref.len});
 const aces=(r,act)=>{const o=[];for(const s of (r.src.length?r.src:[ANY]))for(const d of (r.dst.length?r.dst:[ANY]))for(const v of (r.svc.length?r.svc:[{proto:'ip'}]))o.push({act,proto:v.proto,s,d,port:v.port?{op:'eq',a:v.port}:null,icmp:'',est:false});return o};
 for(const x of L3){const z=zoneOf(x.name),inE=[],outE=[];
  for(const ip of own){for(const [pr,pt] of [['icmp',null],['esp',null],['gre',null],['udp',500],['udp',4500],['tcp',179]])inE.push({act:'permit',proto:pr,s:ANY,d:{ip,len:32},port:pt?{op:'eq',a:pt}:null,icmp:'',est:false});outE.push({act:'permit',proto:'ip',s:{ip,len:32},d:ANY,port:null,icmp:'',est:false})}
  if(z!=null){for(const r of rules){if(r.off)continue;if(r.from.includes('any')||r.from.includes(z))inE.push(...aces(r,r.act));if(r.to.includes('any')||r.to.includes(z))outE.push(...aces(r,r.act))}
   if(intrazone)for(const y of L3)if(y!==x&&y.ref.ip&&zoneOf(y.name)===z){inE.push({act:'permit',proto:'ip',s:ANY,d:net(y),port:null,icmp:'',est:false});outE.push({act:'permit',proto:'ip',s:net(y),d:ANY,port:null,icmp:'',est:false})}}
  c.acls[prefix+'IN-'+x.name]={std:false,ents:inE};x.ref.ain=prefix+'IN-'+x.name;c.acls[prefix+'OUT-'+x.name]={std:false,ents:outE};x.ref.aout=prefix+'OUT-'+x.name}
 nats.forEach((n,i)=>{const nm=prefix+'NAT-'+(i+1);c.acls[nm]={std:true,ents:(n.src.length?n.src:[ANY]).map(s=>({act:'permit',proto:'ip',s,d:null}))};
  for(const x of L3){const z=zoneOf(x.name);if(n.from.includes('any')||n.from.includes(z))x.ref.nat=x.ref.nat||'inside'}const o=L3.find(x=>x.name===n.outIf);if(o)o.ref.nat='outside';c.nat.dyn.push({acl:nm,ifn:n.outIf,ovl:true});c._fwNat=true})}

/* ---------------- 공통: Junos식 set 줄을 중괄호 계층으로 ---------------- */
function setTree(lines){const NAMED=new Set(['unit','area','interface','group','neighbor','route','term','filter','policy-statement','peer','rules','units','static-route','peer-group','address','redist-profile']),FLAGS=new Set(['disable','passive','vlan-tagging','multihop','accept','discard','reject']);const root={ch:new Map(),leaf:[]};
 for(const ln of lines){const w=ln.split(' ');const n=w.length<=1?1:FLAGS.has(w.at(-1))?1:2;const path=w.slice(0,w.length-n),leaf=w.slice(w.length-n).join(' ');let node=root;
  for(let i=0;i<path.length;i++){let k=path[i];if(NAMED.has(k)&&i+1<path.length){k+=' '+path[i+1];i++}if(!node.ch.has(k))node.ch.set(k,{ch:new Map(),leaf:[]});node=node.ch.get(k)}if(!node.leaf.includes(leaf))node.leaf.push(leaf)}
 const out=[],rec=(n,ind)=>{for(const l of n.leaf)out.push(ind+l+';');for(const[k,v]of n.ch){out.push(ind+k+' {');rec(v,ind+'    ');out.push(ind+'}')}};rec(root,'');return out.join('\n')}
const splitQ=raw=>(raw.match(/"[^"]*"|\S+/g)||[]);

/* ======================= Juniper Junos ======================= */
const JPREF={C:0,S:5,'S*':5,O:10,'O E2':150,R:100,B:170,D:90,'D EX':150},JNAME={C:'Direct',S:'Static','S*':'Static',O:'OSPF','O E2':'OSPF',R:'RIP',B:'BGP',D:'EIGRP','D EX':'EIGRP'};
const jx=c=>c.jx||(c.jx={as:null,rid:'',groups:{},fw:{},pol:{},vlans:{},irb:{},ospfExp:[]});
function jIfName(c,n){if(!n)return'';let m=n.match(/^Loopback(\d+)$/);if(m)return'lo0.'+m[1];m=n.match(/^Vlan(\d+)$/);if(m){const u=Object.entries(jx(c).irb).find(([,v])=>+v===+m[1])?.[0];return'irb.'+(u??m[1])}if(c.subifs[n])return n;return n+'.0'}
function jToIos(c,name){if(!name)return null;let m=name.match(/^lo0(?:\.(\d+))?$/);if(m)return'Loopback'+(m[1]||0);m=name.match(/^(?:irb|vlan)\.(\d+)$/);if(m)return'Vlan'+(jx(c).irb[m[1]]||m[1]);
 m=name.match(/^(.+)\.(\d+)$/);if(m){const p=iosNameOf(c,m[1]);if(!p)return null;return m[2]==='0'?p:p+'.'+m[2]}return iosNameOf(c,name)}
function jUnitIf(c,IF,U){if(IF==='lo0')return{name:'Loopback'+U,loop:true};if(IF==='irb'||IF==='vlan'){if(!['mls','switch'].includes(c.kind))return{err:'irb 는 스위치(EX · QFX)에서만 쓸 수 있습니다'};return{name:'Vlan'+(jx(c).irb[U]||U),svi:true}}
 const p=iosNameOf(c,IF);if(!p||!c.ports[p])return{err:`인터페이스 ${IF} 이(가) 없습니다. 있는 포트: ${Object.keys(c.ports).join(', ')}`};return U==='0'?{name:p}:{name:p+'.'+U,sub:true}}
function jStmt(c,w,del){const J=jx(c),E=m=>({err:m}),k=w[0];
 if(k==='system'){if(w[1]==='host-name'){if(del)return{g:[]};if(!w[2])return E('host-name 값이 필요합니다');return{g:[['hostname '+unq(w[2])]]}}return{g:[],note:1}}
 if(k==='interfaces'){const IF=w[1];let r=w.slice(2);if(!IF)return E('인터페이스 이름이 필요합니다');if(!r.length)return E('incomplete — 예: set interfaces ge-0/0/0 unit 0 family inet address 10.0.0.1/30');
  const phys=()=>{const u=jUnitIf(c,IF,'0');return u.err?null:u.name};
  if(['description','disable','native-vlan-id'].includes(r[0])){const p=phys();if(!p)return E(`인터페이스 ${IF} 이(가) 없습니다`);
   if(r[0]==='description')return{g:[[`interface ${p}`,del?'no description':'description '+unq(r.slice(1).join(' '))]]};if(r[0]==='disable')return{g:[[`interface ${p}`,del?'no shutdown':'shutdown']]};return{g:[[`interface ${p}`,del?'no switchport trunk native vlan 1':`switchport trunk native vlan ${r[1]}`]]}}
  if(['vlan-tagging','mtu','speed','gigether-options','ether-options','encapsulation','flexible-vlan-tagging'].includes(r[0]))return{g:[]};
  if(r[0]!=='unit'||r[1]==null)return E(`'${r[0]}' 은(는) 지원하지 않습니다`);const U=r[1],u=jUnitIf(c,IF,U);if(u.err)return u;r=r.slice(2);
  if(!r.length)return del&&u.sub?{g:[[`no interface ${u.name}`]]}:{g:[[`interface ${u.name}`]]};
  if(r[0]==='vlan-id'){if(!u.sub)return E('vlan-id 는 unit 1 이상(서브인터페이스)에서 씁니다');return{g:[[`interface ${u.name}`,del?'no encapsulation dot1Q 1':`encapsulation dot1Q ${r[1]}`]]}}
  if(r[0]==='description')return{g:[[`interface ${u.name}`,del?'no description':'description '+unq(r.slice(1).join(' '))]]};
  if(r[0]==='disable')return{g:[[`interface ${u.name}`,del?'no shutdown':'shutdown']]};
  if(r[0]==='family'&&r[1]==='inet'){const q=r.slice(2);if(!q.length)return{g:[[`interface ${u.name}`]]};
   if(q[0]==='address'){if(del)return{g:[[`interface ${u.name}`,'no ip address']]};const a=cidr(q[1]);if(!a)return E('주소는 10.0.0.1/30 형식으로 넣습니다');
    return{g:[()=>{if(!u.sub&&!u.loop&&!u.svi&&c.ports[u.name]&&c.ports[u.name].mode!=='routed')return[`interface ${u.name}`,'no switchport',`ip address ${a.ip} ${maskOf(a.len)}`,'no shutdown'];return[`interface ${u.name}`,`ip address ${a.ip} ${maskOf(a.len)}`,'no shutdown']}]}}
   if(q[0]==='filter'&&['input','output'].includes(q[1]))return{g:[[`interface ${u.name}`,`${del?'no ':''}ip access-group ${q[2]||'x'} ${q[1]==='input'?'in':'out'}`]]};
   if(q[0]==='mtu')return{g:[]};return E(`family inet ${q[0]} 은(는) 지원하지 않습니다`)}
  if(r[0]==='family'&&r[1]==='ethernet-switching'){if(u.sub||u.loop||u.svi)return E('ethernet-switching 은 물리 포트 unit 0 에서 씁니다');const P=u.name,q=r.slice(2);
   if(q[0]==='interface-mode'||q[0]==='port-mode')return{g:[[`interface ${P}`,`switchport mode ${q[1]==='trunk'?'trunk':'access'}`]]};
   if(q[0]==='vlan'&&q[1]==='members'){const ids=q.slice(2).join(' ').replace(/[[\]]/g,' ').trim().split(/\s+/).filter(Boolean).map(x=>x==='all'?'all':J.vlans[x]??(/^\d+(-\d+)?$/.test(x)?x:null));
    if(!ids.length||ids.some(x=>x==null))return E('정의되지 않은 VLAN 이름입니다 (set vlans 이름 vlan-id 번호 먼저)');
    return{g:[()=>{const p=c.ports[P];if(p&&p.mode==='trunk')return[`interface ${P}`,del||ids[0]==='all'?'switchport trunk allowed vlan all':`switchport trunk allowed vlan ${ids.join(',')}`];return[`interface ${P}`,'switchport mode access',del?'no switchport access vlan 1':`switchport access vlan ${ids[0]}`]}]}}
   return{g:[]}}
  return E(`'${r.join(' ')}' 은(는) 지원하지 않습니다`)}
 if(k==='vlans'){const nm=w[1],r=w.slice(2);if(!nm)return E('VLAN 이름이 필요합니다');
  if(del&&!r.length||del&&r[0]==='vlan-id'){const v=J.vlans[nm];delete J.vlans[nm];return{g:v?[[`no vlan ${v}`]]:[]}}
  if(r[0]==='vlan-id'){if(!/^\d+$/.test(r[1]||''))return E('vlan-id 숫자가 필요합니다');J.vlans[nm]=r[1];return{g:[[`vlan ${r[1]}`,`name ${nm}`]]}}
  if(r[0]==='l3-interface'){const u=String(r[1]||'').replace(/^(irb|vlan)\./,''),v=J.vlans[nm];if(!v)return E('먼저 vlan-id 를 정하세요');const old=J.irb[u]||u;J.irb[u]=v;
   return{g:[()=>{if(+old!==+v&&c.svis[old]&&!c.svis[v]){c.svis[v]=c.svis[old];delete c.svis[old]}return[]}]}}
  if(r[0]==='description')return{g:[]};return E(`vlans ${r[0]} 은(는) 지원하지 않습니다`)}
 if(k==='routing-options'){const r=w.slice(1);
  if(r[0]==='static'&&r[1]==='route'){const a=cidr(r[2]);if(!a)return E('route 10.0.0.0/8 형식으로 넣습니다');const net=n2ip(netOf(a.ip,a.len)),m=maskOf(a.len),q=r.slice(3);
   if(del&&!q.length)return{g:[[`no ip route ${net} ${m}`]]};
   if(q[0]==='next-hop'){if(ip2n(q[1])==null){const nm=jToIos(c,q[1]);if(!nm)return E('next-hop 은 주소 또는 인터페이스');return{g:[[`${del?'no ':''}ip route ${net} ${m} ${nm}`]]}}return{g:[[`${del?'no ':''}ip route ${net} ${m} ${q[1]}${JPREF.S!==1?' 5':''}`]]}}
   if(q[0]==='preference'||q[0]==='qualified-next-hop')return{g:[]};if(q[0]==='discard'||q[0]==='reject')return E('discard · reject 경로는 지원하지 않습니다');return E('next-hop 이 필요합니다')}
  if(r[0]==='router-id'){J.rid=del?'':r[1];return{g:[()=>{if(c.ospf)c.ospf.rid=J.rid;if(c.bgp)c.bgp.rid=J.rid;return[]}]}}
  if(r[0]==='autonomous-system'){J.as=del?null:+r[1];return{g:[()=>jBgp(c)]}}
  return E(`routing-options ${r[0]||''} 은(는) 지원하지 않습니다`)}
 if(k==='protocols'&&w[1]==='ospf'){const r=w.slice(2);if(del&&!r.length){J.ospfExp=[];return{g:[['no router ospf 1']]}}
  if(r[0]==='area'){const A=areaNum(r[1]),q=r.slice(2);if(q[0]!=='interface'){if(del||q[0]==='area-range'||q[0]==='stub'||q[0]==='nssa')return{g:[]};return E('area A interface 인터페이스 형식으로 넣습니다')}
   const nm=jToIos(c,q[1]);if(!nm)return E(`인터페이스 ${q[1]} 을(를) 찾을 수 없습니다`);const z=q.slice(2),base=()=>{if(!c.ospf)c.ospf={pid:1,nets:[],passive:[],dio:false,rid:J.rid||'',redist:[]};return[`interface ${nm}`,`ip ospf 1 area ${A}`]};
   if(!z.length)return{g:del?[[`interface ${nm}`,`no ip ospf 1 area ${A}`]]:[base]};
   if(z[0]==='passive')return{g:[base,['router ospf 1',`${del?'no ':''}passive-interface ${nm}`]]};
   if(z[0]==='metric')return{g:[base,[`interface ${nm}`,del?'no ip ospf cost 1':`ip ospf cost ${z[1]}`]]};
   return{g:[base]}}
  if(r[0]==='export'){if(del)J.ospfExp=J.ospfExp.filter(x=>x!==r[1]);else{if(!J.pol[r[1]])return E(`policy ${r[1]} 이(가) 정의되지 않았습니다`);if(!J.ospfExp.includes(r[1]))J.ospfExp.push(r[1])}return{g:[()=>jOspfExp(c)]}}
  if(['reference-bandwidth','traceoptions','overload','graceful-restart'].includes(r[0]))return{g:[]};return E(`protocols ospf ${r[0]||''} 은(는) 지원하지 않습니다`)}
 if(k==='protocols'&&w[1]==='bgp'){const r=w.slice(2);if(del&&!r.length){J.groups={};return{g:[()=>{c.bgp=null;return[]}]}}
  if(r[0]!=='group'||!r[1]){if(['log-updown','family','local-as'].includes(r[0]))return{g:[]};return E('group 이름 ... 형식으로 넣습니다')}
  const G=J.groups[r[1]]||(J.groups[r[1]]={type:'external',peerAs:null,local:'',exp:[],nbrs:{},mh:false}),q=r.slice(2);
  if(del&&!q.length)delete J.groups[r[1]];
  else if(q[0]==='type')G.type=q[1]==='internal'?'internal':'external';else if(q[0]==='peer-as')G.peerAs=del?null:+q[1];else if(q[0]==='local-address')G.local=del?'':q[1];else if(q[0]==='multihop')G.mh=!del;
  else if(q[0]==='export'){const ps=q.slice(1).join(' ').replace(/[[\]]/g,' ').trim().split(/\s+/).filter(Boolean);if(!del)for(const p of ps)if(!J.pol[p])return E(`policy ${p} 이(가) 정의되지 않았습니다`);G.exp=del?[]:ps}
  else if(q[0]==='neighbor'){if(ip2n(q[1])==null)return E('neighbor 주소가 잘못됐습니다');if(del&&q.length===2)delete G.nbrs[q[1]];else{const nb=G.nbrs[q[1]]||(G.nbrs[q[1]]={});if(q[2]==='peer-as')nb.peerAs=+q[3]}}
  else if(!['description','authentication-key','hold-time','family','log-updown','bfd-liveness-detection','import'].includes(q[0]))return E(`bgp group ${q[0]} 은(는) 지원하지 않습니다`);
  return{g:[()=>jBgp(c)]}}
 if(k==='protocols'&&['lldp','rstp','stp','mstp','igmp-snooping','router-advertisement'].includes(w[1]))return{g:[],note:1};
 if(k==='policy-options'&&w[1]==='policy-statement'){const P=w[2];if(!P)return E('policy 이름이 필요합니다');if(del&&w.length===3){delete J.pol[P];return{g:[()=>jOspfExp(c),()=>jBgp(c)]}}
  const pol=J.pol[P]||(J.pol[P]={from:[],nhs:false}),i=w.indexOf('from'),j=w.indexOf('then');if(i>0&&w[i+1]==='protocol'){const x=w[i+2];if(!['direct','static','ospf','bgp','rip','local','aggregate'].includes(x))return E(`protocol ${x} 은(는) 지원하지 않습니다`);if(del)pol.from=pol.from.filter(y=>y!==x);else if(!pol.from.includes(x))pol.from.push(x)}
  if(j>0&&w[j+1]==='next-hop'&&w[j+2]==='self')pol.nhs=!del;return{g:[()=>jOspfExp(c),()=>jBgp(c)]}}
 if(k==='policy-options')return{g:[],note:1};
 if(k==='firewall'){let r=w.slice(1);if(r[0]==='family'){if(r[1]!=='inet')return E('family inet 만 지원합니다');r=r.slice(2)}if(r[0]!=='filter'||!r[1])return E('firewall family inet filter 이름 term 이름 ... 형식');const F=r[1];
  if(del&&r.length===2){delete J.fw[F];return{g:[[`no ip access-list extended ${F}`]]}}const fw=J.fw[F]||(J.fw[F]={terms:{},order:[]});if(r[2]!=='term'||!r[3])return E('term 이름이 필요합니다');const T=r[3],q=r.slice(4);
  if(!fw.terms[T]){fw.terms[T]={src:[],dst:[],proto:'',dport:[],act:''};fw.order.push(T)}const tm=fw.terms[T];
  if(del&&!q.length){delete fw.terms[T];fw.order=fw.order.filter(x=>x!==T)}
  else if(q[0]==='from'){const kk=q[1],v=q[2];if(kk==='source-address'||kk==='destination-address'){const a=cidr(v)||(ip2n(v)!=null?{ip:v,len:32}:null);if(!a)return E('주소는 10.0.0.0/24 형식');(kk==='source-address'?tm.src:tm.dst).push({ip:n2ip(netOf(a.ip,a.len)),len:a.len})}
   else if(kk==='protocol'){if(!['tcp','udp','icmp'].includes(v))return E('protocol 은 tcp · udp · icmp');tm.proto=v}else if(kk==='destination-port'||kk==='port'){const pn=PORTN[v]??(+v||null);if(!pn)return E('포트 번호 또는 이름(http · https · ssh …)');tm.dport.push(pn)}else if(!['source-port','icmp-type','tcp-established'].includes(kk))return E(`from ${kk} 은(는) 지원하지 않습니다`)}
  else if(q[0]==='then'){if(['accept','discard','reject'].includes(q[1]))tm.act=q[1]==='accept'?'permit':'deny';else if(!['count','log','syslog','policer'].includes(q[1]))return E(`then ${q[1]} 은(는) 지원하지 않습니다`)}
  else return E('from 또는 then 이 필요합니다');
  return{g:[()=>jFw(c,F)]}}
 if(['security','snmp','chassis','services','event-options','forwarding-options','class-of-service','applications','access','schema'].includes(k))return{g:[],note:1};
 return E(`'${k}' 은(는) 지원하지 않는 설정입니다`)}
function jOspfExp(c){const J=jx(c);if(!c.ospf)return[];const pr=new Set();for(const p of J.ospfExp)for(const x of J.pol[p]?.from||[])pr.add(x);c.ospf.redist=[...pr].map(x=>({from:x==='direct'?'connected':x,id:x==='bgp'?String(J.as||c.bgp?.asn||''):''})).filter(r=>['connected','static','bgp','rip','ospf'].includes(r.from)&&r.from!=='ospf');return[]}
function jBgp(c){const J=jx(c),gs=Object.values(J.groups);if(!gs.length&&!c.bgp)return[];if(!J.as)return gs.length?{err:'routing-options autonomous-system 을 먼저 정하세요'}:[];
 const old=c.bgp||{nets:[]};c.bgp={asn:J.as,rid:J.rid||'',nbrs:{},nets:old.nets||[],redist:[]};const pr=new Set();
 for(const G of gs){for(const p of G.exp)for(const x of J.pol[p]?.from||[])pr.add(x);const nhs=G.exp.some(p=>J.pol[p]?.nhs);
  for(const[ip,nb]of Object.entries(G.nbrs)){const ras=G.type==='internal'?J.as:(nb.peerAs||G.peerAs);if(!ras)continue;c.bgp.nbrs[ip]={ras,us:G.local?ifByIp(c,G.local)||'':'',nhs,multihop:G.mh}}}
 c.bgp.redist=[...pr].filter(x=>['direct','static','ospf','rip'].includes(x)).map(x=>({from:x==='direct'?'connected':x,id:x==='ospf'?'1':''}));return[]}
function jFw(c,F){const fw=jx(c).fw[F];if(!fw)return[];const ents=[];for(const T of fw.order){const tm=fw.terms[T];if(!tm?.act)continue;const pr=tm.proto||'ip';
  for(const s of (tm.src.length?tm.src:[ANY]))for(const d of (tm.dst.length?tm.dst:[ANY]))for(const p of (tm.dport.length&&['tcp','udp'].includes(pr)?tm.dport:[null]))ents.push({act:tm.act,proto:pr,s,d,port:p?{op:'eq',a:p}:null,icmp:'',est:false})}
 c.acls[F]={std:false,ents};return[]}
function jSetLines(t,id){const c=t.lab.cfg[id],J=jx(c),L=[],C=labCompute(t,...labFails(t));L.push(`system host-name ${c.host}`);
 const vn=v=>Object.entries(J.vlans).find(([,x])=>+x===+v)?.[0]||c.vlans[v]?.replace(/\s/g,'_')||'v'+v;
 for(const[k,p]of Object.entries(c.ports)){if(p.desc)L.push(`interfaces ${k} description "${p.desc}"`);if(p.shut)L.push(`interfaces ${k} disable`);if(Object.values(c.subifs).some(s=>s.parent===k))L.push(`interfaces ${k} vlan-tagging`);
  if(p.mode==='routed'&&p.ip)L.push(`interfaces ${k} unit 0 family inet address ${p.ip}/${p.len}`);
  if(p.mode!=='routed'&&p.link){L.push(`interfaces ${k} unit 0 family ethernet-switching interface-mode ${p.mode}`);L.push(`interfaces ${k} unit 0 family ethernet-switching vlan members ${p.mode==='access'?vn(p.vlan):p.allowed==='all'?'all':'[ '+p.allowed.map(vn).join(' ')+' ]'}`)}
  if(p.ain)L.push(`interfaces ${k} unit 0 family inet filter input ${p.ain}`);if(p.aout)L.push(`interfaces ${k} unit 0 family inet filter output ${p.aout}`)}
 for(const[k,s]of Object.entries(c.subifs)){const u=k.split('.').pop();if(s.vlan)L.push(`interfaces ${s.parent} unit ${u} vlan-id ${s.vlan}`);if(s.ip)L.push(`interfaces ${s.parent} unit ${u} family inet address ${s.ip}/${s.len}`);if(s.ain)L.push(`interfaces ${s.parent} unit ${u} family inet filter input ${s.ain}`)}
 for(const[v,s]of Object.entries(c.svis))if(s.ip)L.push(`interfaces ${jIfName(c,'Vlan'+v).replace('.',' unit ')} family inet address ${s.ip}/${s.len}`);
 for(const[k,s]of Object.entries(c.loops))if(s.ip)L.push(`interfaces lo0 unit ${k} family inet address ${s.ip}/${s.len}`);
 for(const v of Object.keys(c.vlans))if(v!=='1'){L.push(`vlans ${vn(v)} vlan-id ${v}`);if(c.svis[v])L.push(`vlans ${vn(v)} l3-interface ${jIfName(c,'Vlan'+v)}`)}
 for(const r of c.routes)L.push(`routing-options static route ${r.p}/${r.l} next-hop ${r.nh||jIfName(c,r.ifn)}`);
 if(J.rid)L.push(`routing-options router-id ${J.rid}`);if(J.as||c.bgp)L.push(`routing-options autonomous-system ${J.as||c.bgp.asn}`);
 if(c.ospf){for(const x of (C.IF[id]||[]))if(protoOn('ospf',c,x)){const A=x.ref.ospfArea??(c.ospf.nets.find(nt=>inPfx(x.ip,nt.ip,nt.len))?.area)??0;const base=`protocols ospf area ${n2ip(A>>>0)} interface ${jIfName(c,x.name)}`;L.push(base+(c.ospf.passive.includes(x.name)?' passive':''));if(x.ref.cost)L.push(base+' metric '+x.ref.cost)}for(const p of J.ospfExp)L.push(`protocols ospf export ${p}`)}
 const gs=Object.entries(J.groups);if(gs.length)for(const[g,G]of gs){L.push(`protocols bgp group ${g} type ${G.type}`);if(G.peerAs)L.push(`protocols bgp group ${g} peer-as ${G.peerAs}`);if(G.local)L.push(`protocols bgp group ${g} local-address ${G.local}`);for(const p of G.exp)L.push(`protocols bgp group ${g} export ${p}`);for(const[ip,nb]of Object.entries(G.nbrs))L.push(`protocols bgp group ${g} neighbor ${ip}${nb.peerAs?' peer-as '+nb.peerAs:''}`)}
 else if(c.bgp)for(const[ip,nb]of Object.entries(c.bgp.nbrs)){const g=nb.ras===c.bgp.asn?'IBGP':'EBGP-'+nb.ras;L.push(`protocols bgp group ${g} type ${nb.ras===c.bgp.asn?'internal':'external'}`);if(nb.ras!==c.bgp.asn)L.push(`protocols bgp group ${g} peer-as ${nb.ras}`);L.push(`protocols bgp group ${g} neighbor ${ip}`)}
 for(const[P,pol]of Object.entries(J.pol)){for(const x of pol.from)L.push(`policy-options policy-statement ${P} term 1 from protocol ${x}`);if(pol.nhs)L.push(`policy-options policy-statement ${P} term 1 then next-hop self`);L.push(`policy-options policy-statement ${P} term 1 then accept`)}
 for(const[F,fw]of Object.entries(J.fw))for(const T of fw.order){const tm=fw.terms[T];for(const a of tm.src)L.push(`firewall family inet filter ${F} term ${T} from source-address ${a.ip}/${a.len}`);for(const a of tm.dst)L.push(`firewall family inet filter ${F} term ${T} from destination-address ${a.ip}/${a.len}`);if(tm.proto)L.push(`firewall family inet filter ${F} term ${T} from protocol ${tm.proto}`);for(const p of tm.dport)L.push(`firewall family inet filter ${F} term ${T} from destination-port ${p}`);if(tm.act)L.push(`firewall family inet filter ${F} term ${T} then ${tm.act==='permit'?'accept':'discard'}`)}
 return L}
function jRollback(c,snap){const o=JSON.parse(snap);for(const k of Object.keys(c))delete c[k];Object.assign(c,o)}
function junosCommit(s,t,c){if(!s.cand.length)return{ok:1,msg:'commit complete'};const snap=JSON.stringify(c);
 for(const it of s.cand){const r=jStmt(c,it.w,it.del);if(r.err){jRollback(c,snap);return{err:`[${(it.del?'delete ':'set ')+it.w.join(' ')}] ${r.err}`}}const e=iosRun(s,r.g);if(e.length){jRollback(c,snap);return{err:`[${(it.del?'delete ':'set ')+it.w.join(' ')}] ${e[0]}`}}}
 s.cand=[];labChanged(s.labT);return{ok:1}}
function junosCli(s,t,c,line){const raw=line.trim();if(!raw)return'';s.jm=s.jm||'op';s.jpath=s.jpath||[];s.cand=s.cand||[];if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);const w=splitQ(raw);
 if(s.jm==='cfg'){const k=w[0];
  if(k==='run')return junosOp(s,t,c,w.slice(1));
  if(k==='set'||k==='delete'){const full=[...s.jpath,...w.slice(1)];if(!full.length)return'error: 구문 오류';const cc=JSON.parse(JSON.stringify(c));for(const it of s.cand)jStmt(cc,it.w,it.del);const chk=jStmt(cc,full,k==='delete');if(chk.err)return`syntax error: ${chk.err}`;s.cand.push({del:k==='delete',w:full});return chk.note?NOTE_NOAPPLY:''}
  if(k==='edit'){s.jpath=[...s.jpath,...w.slice(1)];return''}if(k==='up'){s.jpath.pop();return''}if(k==='top'){s.jpath=[];return''}
  if(k==='commit'){const r=junosCommit(s,t,c);if(r.err)return`error: ${r.err}\nerror: configuration check-out failed`;if(w[1]==='and-quit'){s.jm='op';s.jpath=[];return'commit complete\nExiting configuration mode'}return'commit complete'}
  if(k==='rollback'){s.cand=[];return'load complete'}
  if(k==='show'){if(/compare/.test(raw))return s.cand.map(x=>(x.del?'- ':'+ ')+x.w.join(' ')).join('\n')||'(커밋하지 않은 변경 없음)';const L=jSetLines(t,s.node.id).concat(s.cand.filter(x=>!x.del).map(x=>x.w.join(' ')));const pre=s.jpath.join(' ');const LL=pre?L.filter(l=>l.startsWith(pre+' ')).map(l=>l.slice(pre.length+1)):L;return/display set/.test(raw)?LL.map(l=>'set '+(pre?pre+' ':'')+l).join('\n'):setTree(LL)}
  if(k==='exit'||k==='quit'){if(k==='exit'&&s.jpath.length&&w[1]!=='configuration-mode'){s.jpath.pop();return''}s.jm='op';s.jpath=[];return(s.cand.length?'The configuration has been changed but not committed\n':'')+'Exiting configuration mode'}
  if(['status','load','save','annotate','activate','deactivate','copy','rename','insert','wildcard','help','configure'].includes(k))return'';
  return`                                       ^\nunknown command.`}
 return junosOp(s,t,c,w)}
function junosOp(s,t,c,w){const k=w[0],sub=w.slice(1).join(' ');
 if(k==='configure'||(k==='edit'&&w.length===1)){s.jm='cfg';s.jpath=[];return'Entering configuration mode'+(s.cand.length?'\nThe configuration has been changed but not committed':'')}
 if(k==='exit'||k==='quit')return'__close__';
 if(k==='cli')return'';
 if(k==='ping'){const ip=w[1];if(ip2n(ip)==null)return'error: ping 대상 주소가 필요합니다';const si=w.indexOf('source'),src=si>0?w[si+1]:null,ci=w.indexOf('count'),cnt=ci>0?Math.min(20,+w[ci+1]||5):5;const r=vPing(s,ip,src);if(r.noip)return'ping: sendto: No route to host';
  const L=[`PING ${ip} (${ip}): 56 data bytes`];for(let i=0;i<cnt;i++)L.push(r.ok?`64 bytes from ${ip}: icmp_seq=${i} ttl=${64-r.hops} time=${(1+Math.random()*2).toFixed(3)} ms`:`Request timeout for icmp_seq ${i}`);L.push('',`--- ${ip} ping statistics ---`,`${cnt} packets transmitted, ${r.ok?cnt:0} packets received, ${r.ok?0:100}% packet loss`);if(!r.ok)L.push(`(원인: ${r.why})`);return L.join('\n')}
 if(k==='traceroute'){const ip=w[1];if(ip2n(ip)==null)return'error: 대상 주소가 필요합니다';const r=vTrace(s,ip);if(!r)return'traceroute: IP 없음';return`traceroute to ${ip} (${ip}), 30 hops max, 52 byte packets\n`+r.hops.map((h,i)=>` ${i+1}  ${h.ip} (${h.name})  ${h.drop?'*  *  *':'1.123 ms  0.987 ms  1.010 ms'}`).join('\n')+(r.ok?'':`\n (중단: ${r.why})`)}
 if(k!=='show'){if(['request','clear','monitor','file','set','start','restart','test'].includes(k))return'';return`                ^\nunknown command.`}
 const C=vC(s),id=s.node.id;
 if(/^route/.test(sub)){const rib=C.rib[id]||[];let rows=rib;const a=w.slice(2);if(a[0]==='protocol'){const pr=(a[1]||'').toLowerCase();rows=rib.filter(e=>(JNAME[e.src]||'').toLowerCase()===pr)}else if(cidr(a[0])||ip2n(a[0])!=null){const ip=(cidr(a[0])||{ip:a[0]}).ip;const e=lpm(rib,ip);rows=e?[e]:[]}else if(a[0]==='summary')return`Router ID: ${jx(c).rid||devIp(t,id)}\n\ninet.0: ${rib.length} destinations, ${rib.length} routes (${rib.length} active, 0 holddown, 0 hidden)\n`+Object.entries(rib.reduce((m,e)=>(m[JNAME[e.src]||e.src]=(m[JNAME[e.src]||e.src]||0)+1,m),{})).map(([p,n])=>`              ${p.padEnd(8)}: ${String(n).padStart(6)} routes, ${String(n).padStart(6)} active`).join('\n');
  const L=['',`inet.0: ${rib.length} destinations, ${rib.length} routes (${rib.length} active, 0 holddown, 0 hidden)`,'+ = Active Route, - = Last Active, * = Both',''];
  for(const e of rows){L.push(`${(e.p+'/'+e.l).padEnd(19)}*[${JNAME[e.src]||e.src}/${JPREF[e.src]??e.ad}] 00:12:34${e.src==='C'?'':', metric '+e.m}`);e.nhs.forEach((h,i)=>L.push(`${' '.repeat(20)}${i===0?'>':' '}  ${h.ip?'to '+h.ip+' ':''}via ${jIfName(c,h.ifn)}`))}return L.join('\n')}
 if(/^interfaces?/.test(sub)){const T=ifTable(t,C,id);const L=['Interface               Admin Link Proto    Local                 Remote'];
  for(const x of T){if(x.kind==='port'){L.push(`${x.name.padEnd(24)}${(x.admin?'up':'down').padEnd(6)}${(x.link?'up':'down')}`);if(x.ip)L.push(`${(x.name+'.0').padEnd(24)}${(x.admin?'up':'down').padEnd(6)}${(x.link?'up':'down').padEnd(5)}inet     ${x.ip}/${x.len}`);else if(x.mode!=='routed'&&x.ref.link)L.push(`${(x.name+'.0').padEnd(24)}${(x.admin?'up':'down').padEnd(6)}${(x.link?'up':'down').padEnd(5)}eth-switch`)}
   else L.push(`${jIfName(c,x.name).padEnd(24)}${(x.admin?'up':'down').padEnd(6)}${(x.link?'up':'down').padEnd(5)}${x.ip?'inet     '+x.ip+'/'+x.len:''}`)}return L.join('\n')}
 if(/^configuration/.test(sub)){const L=jSetLines(t,id);return/display set/.test(sub)?L.map(l=>'set '+l).join('\n'):setTree(L)}
 if(/^ospf neighbor/.test(sub)){const nb=C.nbrs.ospf[id]||[];return'Address          Interface              State     ID               Pri  Dead\n'+(nb.map(y=>`${y.nh.padEnd(17)}${jIfName(c,y.ifn).padEnd(23)}Full      ${(C.cfg[y.v].ospf?.rid||devIp(t,y.v)||'').padEnd(17)}128    35`).join('\n')||'')}
 if(/^ospf interface/.test(sub)){const xs=(C.IF[id]||[]).filter(x=>c.ospf&&protoOn('ospf',c,x));return'Interface           State   Area            DR ID           BDR ID          Nbrs\n'+xs.map(x=>`${jIfName(c,x.name).padEnd(20)}${(x.up?(c.ospf.passive.includes(x.name)?'DRother':'DR'):'Down').padEnd(8)}${n2ip((x.ref.ospfArea??0)>>>0).padEnd(16)}0.0.0.0         0.0.0.0         ${(C.nbrs.ospf[id]||[]).filter(y=>y.ifn===x.name).length}`).join('\n')}
 if(/^bgp (summary|neighbor)/.test(sub)){if(!c.bgp)return'error: the bgp subsystem is not running';const ss=C.bgp.sess[id]||{},n=Object.keys(ss).length,dn=Object.values(ss).filter(x=>x.state!=='Established').length;return`Threading mode: BGP I/O\nGroups: ${Object.keys(jx(c).groups).length||1} Peers: ${n} Down peers: ${dn}\nPeer                     AS      InPkt     OutPkt    OutQ   Flaps Last Up/Dwn State|#Active/Received/Accepted/Damped...\n`+Object.entries(ss).map(([ip,st])=>`${ip.padEnd(25)}${String(st.ras).padEnd(8)}${'15'.padStart(5)}${'15'.padStart(11)}${'0'.padStart(8)}${'0'.padStart(8)}        5:12 ${st.state==='Established'?`Establ\n  inet.0: ${st.pfx}/${st.pfx}/${st.pfx}/0`:st.state==='Active'?'Active':'Idle'}${st.why?'   ← '+st.why:''}`).join('\n')}
 if(/^arp/.test(sub)){const L=['MAC Address       Address         Name                      Interface'];for(const x of (C.IF[id]||[]).filter(y=>y.up))for(const[o,xs]of Object.entries(C.IF))if(o!==id)for(const y of xs)if(y.up&&y.dom===x.dom)L.push(`${macOf(o+y.name).padEnd(18)}${y.ip.padEnd(16)}${y.ip.padEnd(26)}${jIfName(c,x.name)}`);return L.join('\n')}
 if(/^vlans/.test(sub)){const L=['Routing instance        VLAN name             Tag          Interfaces'];for(const v of Object.keys(c.vlans)){L.push(`default-switch          ${(Object.entries(jx(c).vlans).find(([,x])=>+x===+v)?.[0]||c.vlans[v]).padEnd(22)}${String(v).padEnd(13)}${Object.entries(c.ports).filter(([,p])=>p.mode==='access'&&+p.vlan===+v||p.mode==='trunk'&&(p.allowed==='all'||p.allowed.includes(+v))).map(([k])=>k+'.0*').join(', ')}`)}return L.join('\n')}
 if(/^(ethernet-switching table|lldp neighbors)/.test(sub)){if(sub.startsWith('lldp'))return'Local Interface    Parent Interface    Chassis Id          Port info          System Name\n'+cdpNbrs(t,id).map(r=>`${r.local.padEnd(19)}-                   ${macOf(r.dev).padEnd(20)}${r.remote.padEnd(19)}${r.dev}`).join('\n');return labCliIOS({node:s.node,labT:t,mode:'exec'},'show mac address-table')}
 if(/^firewall/.test(sub)){const J=jx(c);return Object.entries(J.fw).map(([F,fw])=>`Filter: ${F}\n`+fw.order.map(T=>`  term ${T}: ${fw.terms[T].act||'(then 없음)'}`).join('\n')).join('\n')||'(필터 없음)'}
 if(/^version/.test(sub)){const n=t.nodes.find(x=>x.id===id);return`Hostname: ${c.host}\nModel: ${(n?.model||'vmx').toLowerCase()}\nJunos: 23.4R1 (FabricOps 랩 모델 — 실제 Junos 아님)`}
 if(/^system uptime/.test(sub))return`Current time: ${new Date().toISOString()}\nSystem booted: 1 hour ago`;
 return`                ^\nsyntax error, expecting <command>.`}

/* ======================= Huawei VRP ======================= */
const VPRE={C:0,S:60,'S*':60,O:10,'O E2':150,R:100,B:255,D:90,'D EX':150};
var vName=n=>String(n||'').replace(/^Vlan(\d+)$/,'Vlanif$1').replace(/^Loopback(\d+)$/,'LoopBack$1');
const vproto=(e,c)=>({C:'Direct',S:'Static','S*':'Static',O:'OSPF','O E2':'O_ASE',R:'RIP',D:'EIGRP','D EX':'EIGRP'}[e.src]||(e.src==='B'?(e.ad===200?'IBGP':'EBGP'):e.src));
const vx=c=>c.vx||(c.vx={ag:{},acl:{}});
const vErr=(m)=>`Error: ${m||"Unrecognized command found at '^' position."}`;
const vOut=e=>e.length?e.map(x=>vErr(x)).join('\n'):'';
function vrpAce(c,acl,r){const std=+acl>=2000&&+acl<3000;let i=0;const act=r[i++];if(!['permit','deny'].includes(act))return null;let proto='ip';if(!std&&['ip','tcp','udp','icmp'].includes(r[i]))proto=r[i++];
 let s=ANY,d=ANY,port=null,icmp='';
 while(i<r.length){const k=r[i++];if(k==='source'){if(r[i]==='any'){i++}else{const a=r[i++],w=r[i++];const l=wildLen(w==='0'?'0.0.0.0':w);if(ip2n(a)==null||l==null)return null;s={ip:n2ip(netOf(a,l)),len:l}}}
  else if(k==='destination'){if(r[i]==='any'){i++}else{const a=r[i++],w=r[i++];const l=wildLen(w==='0'?'0.0.0.0':w);if(ip2n(a)==null||l==null)return null;d={ip:n2ip(netOf(a,l)),len:l}}}
  else if(k==='destination-port'){const op=r[i++];if(op==='range'){port={op:'range',a:+r[i++],b:+r[i++]}}else{const v=r[i++];port={op,a:PORTN[v]??+v}}}
  else if(k==='icmp-type'){icmp=r[i++]==='echo'?'echo':'echo-reply'}else if(k==='source-port'){i+=2}else if(['logging','time-range','vpn-instance'].includes(k)){i++}else return null}
 return{act,proto,s,d:std?null:d,port,icmp,est:false}}
const vAceLine=(e,std,id)=>{const a=x=>x.len===0?'any':`${x.ip} ${x.len===32?'0':wildOf(x.len)}`;if(e.remark)return` description ${e.remark}`;return` rule ${id} ${e.act}${std?'':' '+e.proto}${e.s.len?' source '+a(e.s):''}${!std&&e.d&&e.d.len?' destination '+a(e.d):''}${e.port?` destination-port ${e.port.op} ${e.port.a}${e.port.op==='range'?' '+e.port.b:''}`:''}${e.icmp?' icmp-type '+e.icmp:''}`};
const VSPEC={
 sys:[
  ['sysname <n>',(a,x)=>vOut(iosRun(x.s,[[`hostname ${a.n}`]]))],
  ['interface <...>',(a,x)=>{const nm=a.rest.replace(/\s+/g,'');let ios=nm;let m=nm.match(/^vlanif(\d+)$/i);if(m)ios='Vlan'+m[1];m=nm.match(/^loopback(\d+)$/i);if(m)ios='Loopback'+m[1];
   if(x.neg)return vOut(iosRun(x.s,[[`no interface ${ios}`]]));const e=iosRun(x.s,[[`interface ${ios}`]]);if(e.length)return vErr(e[0]);const real=iosNameOf(x.c,ios)||ios;x.s.vm='if';x.s.vctx={ifn:real};return''}],
  ['vlan batch <...>',(a,x)=>{const ids=[];const tk=a.restTk;for(let i=0;i<tk.length;i++){if(tk[i+1]==='to'){for(let v=+tk[i];v<=+tk[i+2];v++)ids.push(v);i+=2}else ids.push(+tk[i])}return vOut(iosRun(x.s,[ids.map(v=>`${x.neg?'no ':''}vlan ${v}`)]))}],
  ['vlan <v>',(a,x)=>{const e=iosRun(x.s,[[`${x.neg?'no ':''}vlan ${a.v}`]]);if(!x.neg){x.s.vm='vlan';x.s.vctx={vlan:a.v}}return vOut(e)}],
  ['ip route-static <p> <m> <nh> [~preference] [pr]',(a,x)=>{const pm=ipMask(a.p,a.m);if(!pm)return vErr('Wrong parameter found at \'^\' position.');const net=n2ip(netOf(pm.ip,pm.len)),M=maskOf(pm.len);let nh=a.nh;if(ip2n(nh)==null){nh=iosNameOf(x.c,nh);if(!nh)return vErr('The interface does not exist.')}return vOut(iosRun(x.s,[[`${x.neg?'no ':''}ip route ${net} ${M} ${nh}${x.neg?'':' '+(a.pr||60)}`]]))}],
  ['ospf [pid] [~router-id] [rid]',(a,x)=>{const pid=/^\d+$/.test(a.pid||'')?a.pid:'1';if(x.neg)return vOut(iosRun(x.s,[[`no router ospf ${pid}`]]));const e=iosRun(x.s,[[`router ospf ${pid}`,...(a.rid?[`router-id ${a.rid}`]:[])]]);x.s.vm='ospf';x.s.vctx={pid};return vOut(e)}],
  ['bgp <as>',(a,x)=>{if(x.neg)return vOut(iosRun(x.s,[[`no router bgp ${a.as}`]]));const e=iosRun(x.s,[[`router bgp ${a.as}`]]);if(e.length)return vErr(e[0]);x.s.vm='bgp';x.s.vctx={as:a.as};return''}],
  ['rip [pid]',(a,x)=>{if(x.neg)return vOut(iosRun(x.s,[['no router rip']]));const e=iosRun(x.s,[['router rip']]);x.s.vm='rip';return vOut(e)}],
  ['acl [~number] <n>',(a,x)=>{const n=a.n;if(!/^\d+$/.test(n))return vErr();if(x.neg)return vOut(iosRun(x.s,[[`no ip access-list extended ${n}`]]));const std=+n>=2000&&+n<3000;if(!x.c.acls[n])x.c.acls[n]={std,ents:[]};vx(x.c).acl[n]=vx(x.c).acl[n]||[];x.s.vm='acl';x.s.vctx={acl:n};labChanged(x.t);return''}],
  ['ip pool <n>',(a,x)=>{if(x.neg)return vOut(iosRun(x.s,[[`no ip dhcp pool ${a.n}`]]));const e=iosRun(x.s,[[`ip dhcp pool ${a.n}`]]);x.s.vm='pool';x.s.vctx={pool:a.n};return vOut(e)}],
  ['nat address-group <g> <a> <b>',(a,x)=>{vx(x.c).ag[a.g]={a:a.a,b:a.b};return vOut(iosRun(x.s,[[`${x.neg?'no ':''}ip nat pool AG${a.g} ${a.a} ${a.b} netmask 255.255.255.0`]]))}],
  ['stp [~instance] [i] priority <p>',(a,x)=>vOut(iosRun(x.s,[[`${x.neg?'no ':''}spanning-tree vlan 1-4094 priority ${a.p}`]]))],
  ...['dhcp <...>','user-interface <...>','aaa','stp <...>','lldp <...>','ntp-service <...>','snmp-agent <...>','info-center <...>','http <...>','ssh <...>','stelnet <...>','telnet <...>','clock <...>','header <...>','dns <...>'].map(sp=>['='+sp,()=>''])],
 if:[
  ['ip address <ip> <m> [~sub]',(a,x)=>{const pm=ipMask(a.ip,a.m);if(!pm)return vErr('Wrong parameter found at \'^\' position.');const n=x.s.vctx.ifn;const p=x.c.ports[n];const pre=p&&p.mode!=='routed'?(x.c.kind==='mls'?['no switchport']:null):[];if(pre===null)return vErr('This command is not supported on Layer 2 interfaces. (undo portswitch 먼저)');return vOut(iosRun(x.s,[[`interface ${n}`,...pre,`ip address ${pm.ip} ${maskOf(pm.len)}`]]))}],
  ['ip address',(a,x)=>x.neg?vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,'no ip address']])):vErr('Incomplete command found at \'^\' position.')],
  ['shutdown',(a,x)=>vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,x.neg?'no shutdown':'shutdown']]))],
  ['description <...>',(a,x)=>vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,x.neg?'no description':'description '+a.rest]]))],
  ['portswitch',(a,x)=>vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,x.neg?'no switchport':'switchport']]))],
  ['port link-type {m:access|trunk|hybrid}',(a,x)=>vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,`switchport mode ${a.m==='access'?'access':'trunk'}`,...(a.m!=='access'?['switchport trunk allowed vlan 1']:[])]]))],
  ['port default vlan <v>',(a,x)=>vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,x.neg?'no switchport access vlan 1':`switchport access vlan ${a.v}`]]))],
  ['port trunk allow-pass vlan <...>',(a,x)=>{const tk=a.restTk;if(tk[0]==='all')return vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,x.neg?'switchport trunk allowed vlan 1':'switchport trunk allowed vlan all']]));const ids=[];for(let i=0;i<tk.length;i++){if(tk[i+1]==='to'){ids.push(`${tk[i]}-${tk[i+2]}`);i+=2}else ids.push(tk[i])}return vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,`switchport trunk allowed vlan ${x.neg?'remove':'add'} ${ids.join(',')}`]]))}],
  ['port trunk pvid vlan <v>',(a,x)=>vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,x.neg?'no switchport trunk native vlan 1':`switchport trunk native vlan ${a.v}`]]))],
  ['dot1q termination vid <v>',(a,x)=>vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,x.neg?'no encapsulation dot1Q 1':`encapsulation dot1Q ${a.v}`]]))],
  ['ospf cost <n>',(a,x)=>vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,x.neg?'no ip ospf cost 1':`ip ospf cost ${a.n}`]]))],
  ['ospf enable [pid] area <ar>',(a,x)=>vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,`${x.neg?'no ':''}ip ospf ${a.pid||1} area ${areaNum(a.ar)}`]]))],
  ['traffic-filter {d:inbound|outbound} acl <n>',(a,x)=>vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,`${x.neg?'no ':''}ip access-group ${a.n} ${a.d==='inbound'?'in':'out'}`]]))],
  ['nat outbound <acl> [~address-group] [g] [~no-pat]',(a,x)=>{const n=x.s.vctx.ifn;if(x.neg){x.c.nat.dyn=x.c.nat.dyn.filter(d=>d.acl!==a.acl);labChanged(x.t);return''}for(const r of l3Refs(x.c))if(r.name!==n&&r.ref.ip&&!r.ref.nat)r.ref.nat='inside';const g=a.g&&/^\d+$/.test(a.g)?a.g:null;
   return vOut(iosRun(x.s,[[`interface ${n}`,'ip nat outside'],[g?`ip nat inside source list ${a.acl} pool AG${g}${a['no-pat']?'':' overload'}`:`ip nat inside source list ${a.acl} interface ${n} overload`]]))}],
  ['nat static global <g> inside <l>',(a,x)=>{const n=x.s.vctx.ifn;for(const r of l3Refs(x.c))if(r.name!==n&&r.ref.ip&&!r.ref.nat)r.ref.nat='inside';return vOut(iosRun(x.s,[[`interface ${n}`,'ip nat outside'],[`${x.neg?'no ':''}ip nat inside source static ${a.l} ${a.g}`]]))}],
  ['vrrp vrid <g> virtual-ip <vip>',(a,x)=>vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,x.neg?`no standby ${a.g} ip ${a.vip}`:`standby ${a.g} ip ${a.vip}`]]))],
  ['vrrp vrid <g> priority <p>',(a,x)=>vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,`${x.neg?'no ':''}standby ${a.g} priority ${a.p}`]]))],
  ['dhcp relay server-ip <ip>',(a,x)=>vOut(iosRun(x.s,[[`interface ${x.s.vctx.ifn}`,x.neg?'no ip helper-address 0.0.0.0':`ip helper-address ${a.ip}`]]))],
  ...['dhcp select <...>','arp <...>','mtu <...>','speed <...>','duplex <...>','negotiation <...>','stp <...>','lldp <...>','undo negotiation <...>','vrrp <...>','loopback-detect <...>','jumboframe <...>','port-isolate <...>','qos <...>'].map(sp=>['='+sp,()=>''])],
 ospf:[
  ['area <a>',(a,x)=>{x.s.vm='ospf-area';x.s.vctx={...x.s.vctx,area:areaNum(a.a)};return''}],
  ['import-route {from:static|direct|bgp|rip} [~type] [t]',(a,x)=>vOut(iosRun(x.s,[[`router ospf ${x.s.vctx.pid}`,`${x.neg?'no ':''}redistribute ${a.from==='direct'?'connected':a.from}${a.from==='bgp'?' '+(x.c.bgp?.asn||1):''} subnets`]]))],
  ['default-route-advertise [~always]',(a,x)=>vOut(iosRun(x.s,[[`router ospf ${x.s.vctx.pid}`,x.neg?'no default-information originate':`default-information originate${a.always?' always':''}`]]))],
  ['silent-interface <ifn>',(a,x)=>{const n=a.ifn==='all'?'default':iosNameOf(x.c,a.ifn);if(!n)return vErr('The interface does not exist.');return vOut(iosRun(x.s,[[`router ospf ${x.s.vctx.pid}`,`${x.neg?'no ':''}passive-interface ${n}`]]))}],
  ['bandwidth-reference <...>',()=>''],['router-id <ip>',(a,x)=>vOut(iosRun(x.s,[[`router ospf ${x.s.vctx.pid}`,`router-id ${a.ip}`]]))]],
 'ospf-area':[['network <ip> <w>',(a,x)=>vOut(iosRun(x.s,[[`router ospf ${x.s.vctx.pid}`,`${x.neg?'no ':''}network ${a.ip} ${a.w} area ${x.s.vctx.area}`]]))],['authentication-mode <...>',()=>''],['description <...>',()=>''],['stub <...>',()=>NOTE_NOAPPLY]],
 bgp:[
  ['peer <ip> as-number <as>',(a,x)=>vOut(iosRun(x.s,[[`router bgp ${x.s.vctx.as}`,`${x.neg?'no ':''}neighbor ${a.ip} remote-as ${a.as}`]]))],
  ['peer <ip> connect-interface <ifn>',(a,x)=>vOut(iosRun(x.s,[[`router bgp ${x.s.vctx.as}`,`${x.neg?'no ':''}neighbor ${a.ip} update-source ${iosNameOf(x.c,a.ifn)||a.ifn}`]]))],
  ['peer <ip> next-hop-local',(a,x)=>vOut(iosRun(x.s,[[`router bgp ${x.s.vctx.as}`,`${x.neg?'no ':''}neighbor ${a.ip} next-hop-self`]]))],
  ['peer <ip> ebgp-max-hop [n]',(a,x)=>vOut(iosRun(x.s,[[`router bgp ${x.s.vctx.as}`,`${x.neg?'no ':''}neighbor ${a.ip} ebgp-multihop 2`]]))],
  ['peer <ip> enable',()=>''],['peer <ip> <...>',()=>''],
  ['peer <ip>',(a,x)=>x.neg?vOut(iosRun(x.s,[[`router bgp ${x.s.vctx.as}`,`no neighbor ${a.ip} remote-as 1`]])):vErr()],
  ['network <p> [m]',(a,x)=>{const pm=a.m?ipMask(a.p,a.m):{ip:a.p,len:classfulLen(a.p)};if(!pm)return vErr();return vOut(iosRun(x.s,[[`router bgp ${x.s.vctx.as}`,`${x.neg?'no ':''}network ${n2ip(netOf(pm.ip,pm.len))} mask ${maskOf(pm.len)}`]]))}],
  ['import-route {from:static|direct|ospf|rip} [id]',(a,x)=>vOut(iosRun(x.s,[[`router bgp ${x.s.vctx.as}`,`${x.neg?'no ':''}redistribute ${a.from==='direct'?'connected':a.from}${a.from==='ospf'?' '+(a.id||1):''}`]]))],
  ['router-id <ip>',(a,x)=>vOut(iosRun(x.s,[[`router bgp ${x.s.vctx.as}`,`bgp router-id ${a.ip}`]]))],['ipv4-family <...>',()=>''],['undo synchronization',()=>''],['=summary <...>',()=>'']],
 rip:[['version <v>',()=>''],['network <ip>',(a,x)=>vOut(iosRun(x.s,[['router rip',`${x.neg?'no ':''}network ${a.ip}`]]))],['import-route {from:static|direct|ospf} [id]',(a,x)=>vOut(iosRun(x.s,[['router rip',`${x.neg?'no ':''}redistribute ${a.from==='direct'?'connected':a.from}${a.from==='ospf'?' 1':''}`]]))],['=summary',()=>'']],
 acl:[
  ['rule <id> <...>',(a,x)=>{const n=x.s.vctx.acl,acl=x.c.acls[n],ids=vx(x.c).acl[n]||(vx(x.c).acl[n]=[]);if(!/^\d+$/.test(a.id)){const e=vrpAce(x.c,n,[a.id,...a.restTk]);if(!e)return vErr('Wrong parameter found at \'^\' position.');const nid=(ids.length?Math.max(...ids):0)+5;ids.push(nid);acl.ents.push(e);labChanged(x.t);return''}
   const id=+a.id;if(x.neg){const i=ids.indexOf(id);if(i>=0){ids.splice(i,1);acl.ents.splice(i,1);labChanged(x.t)}return''}const e=vrpAce(x.c,n,a.restTk);if(!e)return vErr('Wrong parameter found at \'^\' position.');const old=ids.indexOf(id);if(old>=0){acl.ents[old]=e}else{let i=ids.findIndex(v=>v>id);if(i<0)i=ids.length;ids.splice(i,0,id);acl.ents.splice(i,0,e)}labChanged(x.t);return''}],
  ['rule {act:permit|deny} <...>',(a,x)=>{const n=x.s.vctx.acl,ids=vx(x.c).acl[n]||(vx(x.c).acl[n]=[]);const e=vrpAce(x.c,n,[a.act,...a.restTk]);if(!e)return vErr('Wrong parameter found at \'^\' position.');ids.push((ids.length?Math.max(...ids):0)+5);x.c.acls[n].ents.push(e);labChanged(x.t);return''}],
  ['description <...>',()=>''],['step <n>',()=>'']],
 pool:[['gateway-list <ip>',(a,x)=>vOut(iosRun(x.s,[[`ip dhcp pool ${x.s.vctx.pool}`,`${x.neg?'no ':''}default-router ${a.ip}`]]))],['network <ip> mask <m>',(a,x)=>{const pm=ipMask(a.ip,a.m);if(!pm)return vErr();return vOut(iosRun(x.s,[[`ip dhcp pool ${x.s.vctx.pool}`,`network ${pm.ip} ${maskOf(pm.len)}`]]))}],['dns-list <ip>',(a,x)=>vOut(iosRun(x.s,[[`ip dhcp pool ${x.s.vctx.pool}`,`dns-server ${a.ip}`]]))],['excluded-ip-address <a> [b]',(a,x)=>vOut(iosRun(x.s,[[`ip dhcp excluded-address ${a.a}${a.b?' '+a.b:''}`]]))],['lease <...>',()=>'']],
 vlan:[['{k:description|name} <...>',(a,x)=>vOut(iosRun(x.s,[[`vlan ${x.s.vctx.vlan}`,`name ${a.rest}`]]))]]};
function vrpConf(t,id){const c=t.lab.cfg[id],L=['#',`sysname ${c.host}`,'#'],V=vx(c);const vl=Object.keys(c.vlans).filter(v=>v!=='1');if(vl.length)L.push(`vlan batch ${vl.join(' ')}`,'#');
 for(const[g,ag]of Object.entries(V.ag))L.push(`nat address-group ${g} ${ag.a} ${ag.b}`);
 for(const[n,a]of Object.entries(c.acls)){if(/^(FGT|PAN)-/.test(n))continue;const ids=V.acl[n]||a.ents.map((_,i)=>(i+1)*5);L.push(`acl number ${n}`,...a.ents.map((e,i)=>vAceLine(e,a.std,ids[i]||(i+1)*5)),'#')}
 for(const[nm,p]of Object.entries(c.dhcp.pools))L.push(`ip pool ${nm}`,...(p.gw?[` gateway-list ${p.gw}`]:[]),...(p.net?[` network ${p.net} mask ${maskOf(p.len)}`]:[]),...(p.dns?[` dns-list ${p.dns}`]:[]),'#');
 const ifb=(name,p,{sub,svi}={})=>{L.push(`interface ${vName(name)}`);if(p.desc)L.push(` description ${p.desc}`);if(sub&&p.vlan)L.push(` dot1q termination vid ${p.vlan}`,' arp broadcast enable');
  if(!sub&&!svi&&p.mode){if(p.mode==='access'&&c.kind!=='router')L.push(' port link-type access',...(+p.vlan!==1?[` port default vlan ${p.vlan}`]:[]));else if(p.mode==='trunk'){L.push(' port link-type trunk');if(+p.native!==1)L.push(` port trunk pvid vlan ${p.native}`);L.push(` port trunk allow-pass vlan ${p.allowed==='all'?'2 to 4094':p.allowed.join(' ')}`)}else if(p.mode==='routed'&&c.kind==='mls')L.push(' undo portswitch')}
  if(p.ip)L.push(` ip address ${p.ip} ${maskOf(p.len)}`);if(p.hsrp?.vip){L.push(` vrrp vrid ${p.hsrp.grp} virtual-ip ${p.hsrp.vip}`);if(p.hsrp.pri&&p.hsrp.pri!==100)L.push(` vrrp vrid ${p.hsrp.grp} priority ${p.hsrp.pri}`)}
  if(p.cost)L.push(` ospf cost ${p.cost}`);if(p.ospfArea!=null)L.push(` ospf enable 1 area ${n2ip(p.ospfArea>>>0)}`);if(p.ain)L.push(` traffic-filter inbound acl ${p.ain}`);if(p.aout)L.push(` traffic-filter outbound acl ${p.aout}`);if(p.helper)L.push(' dhcp select relay',` dhcp relay server-ip ${p.helper}`);
  if(p.nat==='outside'){for(const d of c.nat.dyn)if(d.ifn===name||d.pool)L.push(` nat outbound ${d.acl}${d.pool?' address-group '+d.pool.replace(/^AG/,''):''}`);for(const s of c.nat.statics)L.push(` nat static global ${s.g} inside ${s.l}`)}
  if(p.shut)L.push(' shutdown');L.push('#')};
 for(const[v,s]of Object.entries(c.svis))ifb('Vlan'+v,s,{svi:true});for(const[k,p]of Object.entries(c.ports))ifb(k,p);for(const[k,s]of Object.entries(c.subifs))ifb(k,s,{sub:true});for(const[k,s]of Object.entries(c.loops))ifb('Loopback'+k,s);
 if(c.bgp){L.push(`bgp ${c.bgp.asn}`);if(c.bgp.rid)L.push(` router-id ${c.bgp.rid}`);for(const[ip,nb]of Object.entries(c.bgp.nbrs)){L.push(` peer ${ip} as-number ${nb.ras}`);if(nb.us)L.push(` peer ${ip} connect-interface ${vName(nb.us)}`);if(nb.multihop)L.push(` peer ${ip} ebgp-max-hop 2`)}L.push(' #',' ipv4-family unicast','  undo synchronization');for(const nt of c.bgp.nets)L.push(`  network ${nt.p} ${maskOf(nt.l)}`);for(const r of c.bgp.redist||[])L.push(`  import-route ${r.from==='connected'?'direct':r.from}${r.from==='ospf'?' 1':''}`);for(const[ip,nb]of Object.entries(c.bgp.nbrs)){L.push(`  peer ${ip} enable`);if(nb.nhs)L.push(`  peer ${ip} next-hop-local`)}L.push('#')}
 if(c.ospf){L.push(`ospf ${c.ospf.pid||1}${c.ospf.rid?' router-id '+c.ospf.rid:''}`);for(const r of c.ospf.redist||[])L.push(` import-route ${r.from==='connected'?'direct':r.from}`);if(c.ospf.dio)L.push(` default-route-advertise${c.ospf.dio==='always'?' always':''}`);for(const p of c.ospf.passive)L.push(` silent-interface ${vName(p)}`);
  const ar={};for(const nt of c.ospf.nets)(ar[nt.area]=ar[nt.area]||[]).push(nt);for(const[a,ns]of Object.entries(ar)){L.push(` area ${n2ip(+a>>>0)}`);for(const nt of ns)L.push(`  network ${nt.ip} ${wildOf(nt.len)}`)}L.push('#')}
 if(c.rip){L.push('rip 1',' version 2',...c.rip.nets.map(n=>` network ${n.ip}`),'#')}
 for(const r of c.routes)L.push(`ip route-static ${r.p} ${maskOf(r.l)} ${r.nh?r.nh:vName(r.ifn)}${r.ad&&r.ad!==60&&r.ad!==1?' preference '+r.ad:''}`);if(c.routes.length)L.push('#');L.push('return');return L.join('\n')}
const VDISP=[
 ['ip interface brief',(a,x)=>{const T=ifTable(x.t,vC(x.s),x.s.node.id).filter(y=>y.kind!=='port'||y.mode==='routed');return'*down: administratively down\n(l): loopback\n(s): spoofing\nInterface                         IP Address/Mask      Physical   Protocol\n'+T.map(y=>`${vName(y.name).padEnd(34)}${(y.ip?y.ip+'/'+y.len:'unassigned').padEnd(21)}${(y.admin?(y.link?'up':'down'):'*down').padEnd(11)}${y.link?'up':'down'}${y.kind==='loop'?'(s)':''}`).join('\n')}],
 ['interface brief',(a,x)=>{const T=ifTable(x.t,vC(x.s),x.s.node.id);return'PHY: Physical\n*down: administratively down\nInterface                   PHY      Protocol  InUti OutUti   inErrors  outErrors\n'+T.map(y=>`${vName(y.name).padEnd(28)}${(y.admin?(y.link?'up':'down'):'*down').padEnd(9)}${(y.link?'up':'down').padEnd(10)}0%     0%          0          0`).join('\n')}],
 ['ip routing-table [~protocol] [p]',(a,x)=>{const C=vC(x.s),c=x.c,rib=(C.rib[x.s.node.id]||[]).filter(e=>!a.p||vproto(e,c).toLowerCase().includes(a.p.toLowerCase()));return`Route Flags: R - relay, D - download to fib\n------------------------------------------------------------------------------\nRouting Tables: Public\n         Destinations : ${rib.length}        Routes : ${rib.reduce((n,e)=>n+e.nhs.length,0)}\n\nDestination/Mask    Proto   Pre  Cost      Flags NextHop         Interface\n\n`+rib.map(e=>e.nhs.map((h,i)=>`${(i?'':e.p+'/'+e.l).padStart(18)}  ${vproto(e,c).padEnd(8)}${String(VPRE[e.src]??e.ad).padEnd(5)}${String(e.m).padEnd(10)}${(e.src==='C'?'D':'RD').padStart(4)}   ${(h.ip||(C.IF[x.s.node.id]||[]).find(y=>y.name===h.ifn)?.ip||'0.0.0.0').padEnd(16)}${vName(h.ifn)}`).join('\n')).join('\n')}],
 ['current-configuration [~interface] [ifn]',(a,x)=>vrpConf(x.t,x.s.node.id)],['saved-configuration',(a,x)=>vrpConf(x.t,x.s.node.id)],
 ['this',(a,x)=>{const all=vrpConf(x.t,x.s.node.id).split('#');const v=x.s.vctx?.ifn?'interface '+vName(x.s.vctx.ifn):x.s.vm==='ospf'||x.s.vm==='ospf-area'?'ospf':x.s.vm==='bgp'?'bgp':null;return'#'+(v?all.find(b=>b.trim().startsWith(v))||'\n':all.slice(0,2).join('#'))+'#\nreturn'}],
 ['ospf peer [~brief]',(a,x)=>{const C=vC(x.s),nb=C.nbrs.ospf[x.s.node.id]||[];if(!x.c.ospf)return vErr('OSPF 가 설정되지 않았습니다');return`\n\t OSPF Process ${x.c.ospf.pid||1} with Router ID ${x.c.ospf.rid||devIp(x.t,x.s.node.id)}\n\t\t  Peer Statistic Information\n ----------------------------------------------------------------------------\n Area Id          Interface                        Neighbor id      State\n`+nb.map(y=>` ${n2ip(0).padEnd(17)}${vName(y.ifn).padEnd(33)}${(C.cfg[y.v].ospf?.rid||devIp(x.t,y.v)||'').padEnd(17)}Full`).join('\n')+'\n ----------------------------------------------------------------------------'}],
 ['bgp peer',(a,x)=>{if(!x.c.bgp)return vErr('BGP 가 설정되지 않았습니다');const ss=vC(x.s).bgp.sess[x.s.node.id]||{};return`\n BGP local router ID : ${x.c.bgp.rid||devIp(x.t,x.s.node.id)}\n Local AS number : ${x.c.bgp.asn}\n Total number of peers : ${Object.keys(ss).length}\t\t  Peers in established state : ${Object.values(ss).filter(v=>v.state==='Established').length}\n\n  Peer            V          AS  MsgRcvd  MsgSent  OutQ  Up/Down       State  PrefRcv\n\n`+Object.entries(ss).map(([ip,st])=>`  ${ip.padEnd(16)}4 ${String(st.ras).padStart(10)}       12       12     0 00:05:12 ${st.state==='Established'?'Established':st.state.padStart(11)}  ${st.state==='Established'?st.pfx:0}${st.why?'   ← '+st.why:''}`).join('\n')}],
 ['bgp routing-table',(a,x)=>{if(!x.c.bgp)return vErr();const B=vC(x.s).bgp;return' BGP Local router ID is '+(x.c.bgp.rid||devIp(x.t,x.s.node.id))+'\n Status codes: * - valid, > - best, i - internal\n\n     Network            NextHop        MED        LocPrf    PrefVal Path/Ogn\n\n'+(B.best[x.s.node.id]||[]).map(b=>` *>  ${(b.p+'/'+b.l).padEnd(19)}${b.nh.padEnd(15)}0                     0       ${b.path.join(' ')}${b.path.length?' ':''}i`).join('\n')}],
 ['vlan [~brief]',(a,x)=>labCliIOS({node:x.s.node,labT:x.t,mode:'exec'},'show vlan brief').replace('VLAN Name','VID  Name')],
 ['port vlan',(a,x)=>'Port                    Link Type    PVID  Trunk VLAN List\n'+Object.entries(x.c.ports).map(([k,p])=>`${k.padEnd(24)}${(p.mode==='routed'?'-':p.mode).padEnd(13)}${String(p.mode==='trunk'?p.native:p.vlan).padEnd(6)}${p.mode==='trunk'?(p.allowed==='all'?'1-4094':p.allowed.join(' ')):'-'}`).join('\n')],
 ['arp [~all]',(a,x)=>{const C=vC(x.s),id=x.s.node.id,L=['IP ADDRESS      MAC ADDRESS     EXPIRE(M) TYPE        INTERFACE'];for(const y of (C.IF[id]||[]).filter(q=>q.up)){L.push(`${y.ip.padEnd(16)}${macOf(id+y.name).padEnd(16)}          I -         ${vName(y.name)}`);for(const[o,xs]of Object.entries(C.IF))if(o!==id)for(const z of xs)if(z.up&&z.dom===y.dom)L.push(`${z.ip.padEnd(16)}${macOf(o+z.name).padEnd(16)}20        D-0         ${vName(y.name)}`)}return L.join('\n')}],
 ['acl all',(a,x)=>Object.entries(x.c.acls).map(([n,acl])=>`${acl.std?'Basic':'Advanced'} ACL ${n}, ${acl.ents.length} rule\n`+acl.ents.map((e,i)=>vAceLine(e,acl.std,(vx(x.c).acl[n]||[])[i]||(i+1)*5)+(e.hits?` (${e.hits} matches)`:'')).join('\n')).join('\n\n')||'(ACL 없음)'],
 ['nat session all',(a,x)=>'  NAT Session Table Information:\n\n'+(Object.values(SIMNAT[x.s.node.id]||{}).map(r=>`     Protocol          : ${r.proto.toUpperCase()}\n     SrcAddr   Vpn     : ${r.l}\n     DestAddr  Vpn     : ${r.dst}\n     NAT-Info\n       New SrcAddr     : ${r.g}\n`).join('\n')||'  (세션 없음 — 패킷을 보내 보세요)')],
 ['vrrp [~brief]',(a,x)=>{const C=vC(x.s),rows=(C.IF[x.s.node.id]||[]).filter(y=>y.ref.hsrp?.vip).map(y=>{const act=hsrpActive(C,y.dom,y.ref.hsrp.vip,null,x.t);return`${String(y.ref.hsrp.grp).padEnd(6)}${(act&&act.id===x.s.node.id?'Master':'Backup').padEnd(10)}${vName(y.name).padEnd(26)}Normal    ${y.ref.hsrp.vip}`});return rows.length?'VRID  State     Interface                 Type      Virtual IP\n'+rows.join('\n'):'(VRRP 없음)'}],
 ['ip pool [~name] [n]',(a,x)=>Object.entries(x.c.dhcp.pools).map(([n,p])=>`  Pool-name      : ${n}\n  Gateway-0      : ${p.gw||'-'}\n  Network        : ${p.net||'-'}\n  Mask           : ${maskOf(p.len)}\n  Used           : ${Object.keys(x.c.dhcp.bind).length}`).join('\n\n')||'(주소 풀 없음)'],
 ['lldp neighbor [~brief]',(a,x)=>'Local Intf       Neighbor Dev             Neighbor Intf             Exptime(s)\n'+cdpNbrs(x.t,x.s.node.id).map(r=>`${r.local.padEnd(17)}${r.dev.padEnd(25)}${r.remote.padEnd(26)}110`).join('\n')],
 ['stp brief',(a,x)=>labCliIOS({node:x.s.node,labT:x.t,mode:'exec'},'show spanning-tree')],
 ['version',(a,x)=>`Huawei Versatile Routing Platform Software\nVRP (R) software, Version 8.x (FabricOps 랩 모델 — 실제 VRP 아님)\n${x.c.host} uptime is 0 week, 0 day, 1 hour`]];
function vrpCli(s,t,c,line){let raw=line.trim();if(!raw)return'';s.vm=s.vm||'user';if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);let w=raw.split(/\s+/);const k0=w[0].toLowerCase();const x={s,t,c,neg:false};
 if(/^dis(p|pl|pla|play)?$/.test(k0)){const r=cmdRun(VDISP,w.slice(1),x);return r==null||/^% Ambig/.test(r)?vErr():r}
 if(k0==='ping'){let i=1,src=null;if(w[1]==='-a'){src=w[2];i=3}while(w[i]&&w[i].startsWith('-'))i+=2;const ip=w[i];if(ip2n(ip)==null)return vErr('Incomplete command found at \'^\' position.');const r=vPing(s,ip,src);if(r.noip)return vErr('이 장비에 IP가 없습니다');
  return`  PING ${ip}: 56  data bytes, press CTRL_C to break\n`+[1,2,3,4,5].map(n=>r.ok?`    Reply from ${ip}: bytes=56 Sequence=${n} ttl=${255-r.hops} time=${1+(n%3)} ms`:'    Request time out').join('\n')+`\n\n  --- ${ip} ping statistics ---\n    5 packet(s) transmitted\n    ${r.ok?5:0} packet(s) received\n    ${r.ok?'0.00':'100.00'}% packet loss`+(r.ok?'\n    round-trip min/avg/max = 1/2/3 ms':`\n  (원인: ${r.why})`)}
 if(k0==='tracert'){const ip=w.at(-1);if(ip2n(ip)==null)return vErr();const r=vTrace(s,ip);if(!r)return vErr('IP 없음');return` traceroute to  ${ip}(${ip}), max hops: 30 ,packet length: 40,press CTRL_C to break \n`+r.hops.map((h,i)=>` ${i+1} ${h.ip} ${h.drop?'* * *':'10 ms  10 ms  10 ms'}  (${h.name})`).join('\n')+(r.ok?'':`\n (중단: ${r.why})`)}
 if(k0==='return'){s.vm='user';s.vctx=null;return''}
 if(k0==='quit'||k0==='q'){const up={user:null,sys:'user',if:'sys',ospf:'sys','ospf-area':'ospf',bgp:'sys',vlan:'sys',acl:'sys',pool:'sys',rip:'sys'}[s.vm];if(up===null)return'__close__';if(s.vm==='ospf-area')s.vm='ospf';else{s.vm=up;if(up==='sys'||up==='user')s.vctx=null}return''}
 if(k0==='save')return'The current configuration will be written to the device.\nAre you sure to continue?[Y/N]:y\nNow saving the current configuration to the slot 0.\nSave the configuration successfully.';
 if(s.vm==='user'){if(['system-view','sys','system','sy'].includes(k0)){s.vm='sys';return'Enter system view, return user view with Ctrl+Z.'}if(/^(reset|terminal|screen-length|undo)$/.test(k0))return'';return vErr()}
 if(k0==='undo'){x.neg=true;w=w.slice(1)}
 let r=cmdRun(VSPEC[s.vm]||[],w,x);if(r==null&&s.vm!=='sys')r=cmdRun(VSPEC.sys,w,x);
 if(r==null)return vErr();if(/^% Ambig/.test(r))return vErr('Ambiguous command found at \'^\' position.');return r}

/* ======================= Fortinet FortiOS ======================= */
const fx=c=>c.fx||(c.fx={});
const fCont=()=>({set:{},edit:{},order:[],sub:{}});
function fgtCtx(s,c){let cur=null;for(const f of s.fs||[]){if(f.t==='config')cur=f.cont;else if(f.t==='edit')cur=f.ent}return cur}
function fgtApply(s,t,c){const F=fx(c),g=(p,k)=>F[p]?.set?.[k]?.join(' ');
 if(g('system global','hostname'))c.host=unq(g('system global','hostname'));
 const IFS=F['system interface'];if(IFS)for(const k of IFS.order){const e=IFS.edit[k];if(!e)continue;const v=e.set,ty=v.type?.[0];
  if(ty==='vlan'||v.vlanid){const par=iosNameOf(c,v.interface?.[0]||'')||v.interface?.[0];if(!par||!c.ports[par])continue;if(!c.subifs[k])c.subifs[k]={parent:par,vlan:null,ip:'',len:24,shut:false,ain:'',aout:'',nat:'',hsrp:null,helper:''};const sb=c.subifs[k];sb.parent=par;sb.vlan=+(v.vlanid?.[0]||0)||null;const a=v.ip&&ipMask(v.ip[0],v.ip[1]);if(a){sb.ip=a.ip;sb.len=a.len}sb.shut=v.status?.[0]==='down';continue}
  const p=c.ports[iosNameOf(c,k)||k];if(!p)continue;p.mode='routed';const a=v.ip&&ipMask(v.ip[0],v.ip[1]);if(a&&a.ip!=='0.0.0.0'){p.ip=a.ip;p.len=a.len}else if(v.ip)p.ip='';p.shut=v.status?.[0]==='down';if(v.alias||v.description)p.desc=unq((v.alias||v.description).join(' '))}
 const RS=F['router static'];if(RS){c.routes=c.routes.filter(r=>!r.fgt);for(const k of RS.order){const v=RS.edit[k]?.set||{};if(v.status?.[0]==='disable')continue;const d=v.dst?ipMask(v.dst[0],v.dst[1]):ANY;const dev=v.device?iosNameOf(c,unq(v.device[0])):null;if(!d||(!v.gateway&&!dev))continue;c.routes.push({p:n2ip(netOf(d.ip,d.len)),l:d.len,nh:v.gateway?.[0]||null,ifn:dev,ad:+(v.distance?.[0]||10),fgt:k})}}
 const RO=F['router ospf'];if(RO){const nets=RO.sub.network?Object.values(RO.sub.network.edit).map(e=>{const p=e.set.prefix&&ipMask(e.set.prefix[0],e.set.prefix[1]);return p&&{ip:n2ip(netOf(p.ip,p.len)),len:p.len,area:areaNum(e.set.area?.[0]||'0.0.0.0')}}).filter(Boolean):[];
  if(nets.length||c.ospf){c.ospf={pid:1,rid:RO.set['router-id']?.[0]||'',nets,passive:(RO.set['passive-interface']||[]).map(x=>iosNameOf(c,unq(x))).filter(Boolean),dio:RO.set['default-information-originate']?.[0]==='enable'?true:RO.set['default-information-originate']?.[0]==='always'?'always':false,redist:Object.entries(RO.sub.redistribute?.edit||{}).filter(([,e])=>e.set.status?.[0]==='enable').map(([k])=>({from:unq(k)==='connected'?'connected':unq(k),id:unq(k)==='bgp'?String(c.bgp?.asn||''):''}))};
   for(const e of Object.values(RO.sub['ospf-interface']?.edit||{})){const n=iosNameOf(c,unq(e.set.interface?.[0]||''));const r=n&&(c.ports[n]||c.subifs[n]);if(r&&e.set.cost)r.cost=+e.set.cost[0]}}}
 const RB=F['router bgp'];if(RB&&RB.set.as){c.bgp={asn:+RB.set.as[0],rid:RB.set['router-id']?.[0]||'',nbrs:{},nets:[],redist:[]};for(const[ip,e]of Object.entries(RB.sub.neighbor?.edit||{})){const v=e.set;if(!v['remote-as'])continue;c.bgp.nbrs[unq(ip)]={ras:+v['remote-as'][0],us:v['update-source']?iosNameOf(c,unq(v['update-source'][0]))||'':'',nhs:v['next-hop-self']?.[0]==='enable',multihop:v['ebgp-enforce-multihop']?.[0]==='enable'}}
  for(const e of Object.values(RB.sub.network?.edit||{})){const p=e.set.prefix&&ipMask(e.set.prefix[0],e.set.prefix[1]);if(p)c.bgp.nets.push({p:n2ip(netOf(p.ip,p.len)),l:p.len})}c.bgp.redist=Object.entries(RB.sub.redistribute?.edit||{}).filter(([,e])=>e.set.status?.[0]==='enable').map(([k])=>({from:unq(k),id:unq(k)==='ospf'?'1':''}))}
 const DH=F['system dhcp server'];if(DH){for(const k of Object.keys(c.dhcp.pools))if(k.startsWith('FGT-'))delete c.dhcp.pools[k];for(const k of DH.order){const v=DH.edit[k]?.set||{};const gw=v['default-gateway']?.[0],m=v.netmask?.[0];if(!gw||!m)continue;c.dhcp.pools['FGT-'+k]={net:n2ip(netOf(gw,maskLen(m)||24)),len:maskLen(m)||24,gw,dns:v['dns-server1']?.[0]||''}}}
 const AD={};for(const[k,e]of Object.entries(F['firewall address']?.edit||{})){const v=e.set;const p=v.subnet?ipMask(v.subnet[0],v.subnet[1]):null;if(p)AD[unq(k)]={ip:n2ip(netOf(p.ip,p.len)),len:p.len}}
 const SV={...SVC};for(const[k,e]of Object.entries(F['firewall service custom']?.edit||{})){const v=e.set,o=[];for(const pr of ['tcp','udp'])for(const r of v[pr+'-portrange']||[]){const a=+String(r).split(/[-:]/)[0];if(a)o.push({proto:pr,port:a})}if(v.protocol?.[0]==='ICMP')o.push({proto:'icmp'});if(o.length)SV[unq(k)]=o}
 const PO=F['firewall policy'],rules=[],nats=[];const addr=l=>(l||['all']).map(unq).flatMap(n=>n==='all'||n==='any'?[]:AD[n]?[AD[n]]:[]),ifs=l=>(l||[]).map(unq).map(n=>n==='any'?'any':(iosNameOf(c,n)||n));
 if(PO)for(const k of PO.order){const v=PO.edit[k]?.set;if(!v||v.status?.[0]==='disable')continue;const r={from:ifs(v.srcintf),to:ifs(v.dstintf),src:addr(v.srcaddr),dst:addr(v.dstaddr),svc:(v.service||['ALL']).map(unq).flatMap(n=>SV[n]||[]),act:v.action?.[0]==='accept'?'permit':'deny'};rules.push(r);if(r.act==='permit'&&v.nat?.[0]==='enable')for(const o of r.to)if(o!=='any')nats.push({from:r.from,src:r.src,outIf:o})}
 fwPolicyApply(c,'FGT-',!!PO&&PO.order.length>0,n=>n,rules,nats,false);labChanged(t)}
function fgtVal(tk){return tk.map(unq)}
function fgtConf(t,id){const c=t.lab.cfg[id],F=JSON.parse(JSON.stringify(fx(c))),out=[];
 F['system global']=F['system global']||fCont();F['system global'].set.hostname=[`"${c.host}"`];
 const IFS=F['system interface']=F['system interface']||fCont();for(const[k,p]of Object.entries(c.ports)){if(!IFS.edit[k]){IFS.edit[k]={set:{},sub:{}};IFS.order.push(k)}const v=IFS.edit[k].set;v.vdom=['"root"'];if(p.ip)v.ip=[p.ip,maskOf(p.len)];v.allowaccess=v.allowaccess||['ping','https','ssh'];if(p.shut)v.status=['down'];v.type=['physical']}
 const q=x=>/^[\d.:/-]+$/.test(x)||/^(enable|disable|accept|deny|up|down|physical|vlan|ping|https|ssh|http|telnet|fgfm|always)$/.test(x)||x.startsWith('"')?x:`"${x}"`;
 const rec=(cont,ind)=>{for(const[k,v]of Object.entries(cont.set))out.push(`${ind}set ${k} ${v.map(q).join(' ')}`);for(const[k,sc]of Object.entries(cont.sub)){out.push(`${ind}config ${k}`);rec(sc,ind+'    ');out.push(`${ind}end`)}for(const k of cont.order){const e=cont.edit[k];if(!e)continue;out.push(`${ind}edit ${/^\d+$/.test(k)?k:`"${unq(k)}"`}`);rec({set:e.set,sub:e.sub,order:[],edit:{}},ind+'    ');out.push(`${ind}next`)}};
 for(const p of ['system global','system interface','system dhcp server','firewall address','firewall service custom','firewall policy','router static','router ospf','router bgp',...Object.keys(F).filter(k=>!['system global','system interface','system dhcp server','firewall address','firewall service custom','firewall policy','router static','router ospf','router bgp'].includes(k))]){if(!F[p])continue;out.push(`config ${p}`);rec(F[p],'    ');out.push('end')}
 return out.join('\n')}
function fgtCli(s,t,c,line){const raw=line.trim();if(!raw)return'';s.fs=s.fs||[];if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);const w=splitQ(raw),k=w[0],F=fx(c),top=s.fs.at(-1);
 if(k==='config'){const p=w.slice(1).join(' ');if(!p)return'command parse error before \'config\'';if(!s.fs.length){const KNOWN=['system global','system interface','system dhcp server','router static','router ospf','router bgp','firewall address','firewall policy','firewall service custom','system admin','system dns','system ntp','log','firewall addrgrp','vpn','user','router rip'];if(!KNOWN.some(x=>p===x||p.startsWith(x+' ')))return`command parse error before '${w[1]}'\nCommand fail. Return code -61`;
   F[p]=F[p]||fCont();s.fs.push({t:'config',path:p,cont:F[p]});return''}
  const parent=fgtCtx(s,c);if(!parent)return'command parse error';parent.sub=parent.sub||{};parent.sub[p]=parent.sub[p]||fCont();s.fs.push({t:'config',path:p,cont:parent.sub[p]});return''}
 if(k==='exit'&&!s.fs.length)return'__close__';
 if(!s.fs.length){
  if(k==='show'){if(w[1]==='full-configuration'||!w[1])return fgtConf(t,s.node.id);const p=w.slice(1).join(' ');const all=fgtConf(t,s.node.id).split('\n');const i=all.indexOf('config '+p);if(i<0)return'';let j=i+1;while(j<all.length&&all[j]!=='end')j++;return all.slice(i,j+1).join('\n')}
  if(k==='get')return fgtGet(s,t,c,w.slice(1));
  if(k==='execute'){if(w[1]==='ping'){const ip=w[2];if(ip2n(ip)==null)return'Unknown host';const r=vPing(s,ip,s.fsrc||null);if(r.noip)return'connect: Network is unreachable';return`PING ${ip} (${ip}): 56 data bytes\n`+[0,1,2,3,4].map(i=>r.ok?`64 bytes from ${ip}: icmp_seq=${i} ttl=${255-r.hops} time=0.${3+i} ms`:'').filter(Boolean).join('\n')+`\n\n--- ${ip} ping statistics ---\n5 packets transmitted, ${r.ok?5:0} packets received, ${r.ok?0:100}% packet loss`+(r.ok?'':`\n(원인: ${r.why})`)}
   if(w[1]==='ping-options'&&w[2]==='source'){s.fsrc=w[3];return''}if(w[1]==='traceroute'){const r=vTrace(s,w[2]);if(!r)return'IP 없음';return`traceroute to ${w[2]} (${w[2]}), 32 hops max, 3 probe packets per hop, 84 byte packets\n`+r.hops.map((h,i)=>` ${i+1}  ${h.ip}  ${h.drop?'*  *  *':'0.4 ms  0.3 ms  0.3 ms'}  (${h.name})`).join('\n')+(r.ok?'':`\n (중단: ${r.why})`)}
   if(['reboot','shutdown','backup','restore','factoryreset'].includes(w[1]))return'(랩에서는 실행하지 않습니다)';return'command parse error'}
  if(k==='diagnose')return'(diagnose 명령은 지원하지 않습니다. get router info … 를 쓰세요)';
  return`Unknown action 0\nCommand fail. Return code -1`}
 if(k==='end'){while(s.fs.length&&s.fs.at(-1).t==='edit')s.fs.pop();s.fs.pop();fgtApply(s,t,c);return''}
 if(k==='abort'){s.fs.pop();return''}
 if(k==='next'){if(top?.t!=='edit')return'command parse error';s.fs.pop();fgtApply(s,t,c);return''}
 if(k==='edit'){if(top?.t!=='config')return'command parse error';let key=unq(w[1]||'');if(!key)return'command parse error';const cont=top.cont;if(key==='0'&&/policy|static|network|neighbor|server|range/.test(top.path)){key=String((Math.max(0,...cont.order.map(Number).filter(n=>!isNaN(n)))+1));}
  if(top.path==='system interface'&&!cont.edit[key]&&!iosNameOf(c,key)&&false)return'entry not found in datasource';if(!cont.edit[key]){cont.edit[key]={set:{},sub:{}};cont.order.push(key)}s.fs.push({t:'edit',key,ent:cont.edit[key]});return key!==unq(w[1])?`new entry '${key}' added`:''}
 if(k==='delete'){if(top?.t!=='config')return'command parse error';const key=unq(w[1]||'');delete top.cont.edit[key];top.cont.order=top.cont.order.filter(x=>x!==key);fgtApply(s,t,c);return''}
 if(k==='set'||k==='append'){const cur=fgtCtx(s,c);if(!cur||!w[1]||w.length<3)return'command parse error before \'set\'';cur.set[w[1]]=k==='append'?[...(cur.set[w[1]]||[]),...w.slice(2)]:w.slice(2);if(top.t==='config')fgtApply(s,t,c);return''}
 if(k==='unset'){const cur=fgtCtx(s,c);if(cur)delete cur.set[w[1]];if(top.t==='config')fgtApply(s,t,c);return''}
 if(k==='show'||k==='get'){const cur=fgtCtx(s,c);const o=[];for(const[kk,v]of Object.entries(cur.set))o.push(`${k==='get'?kk.padEnd(20)+': ':'    set '+kk+' '}${v.join(' ')}`);if(cur.order)for(const kk of cur.order)o.push(`    edit ${kk}`);return(top.t==='edit'?`config ${s.fs.filter(f=>f.t==='config').at(-1).path}\n    edit "${top.key}"\n`:'')+o.join('\n')}
 return`command parse error before '${k}'\nCommand fail. Return code -61`}
function fgtGet(s,t,c,w){const C=vC(s),id=s.node.id,sub=w.join(' ');const fn=n=>n;
 if(/^router info routing-table/.test(sub)){const rib=C.rib[id]||[];return'Codes: K - kernel, C - connected, S - static, R - RIP, B - BGP\n       O - OSPF, IA - OSPF inter area\n       N1 - OSPF NSSA external type 1, N2 - OSPF NSSA external type 2\n       E1 - OSPF external type 1, E2 - OSPF external type 2\n       * - candidate default\n\nRouting table for VRF=0\n'+rib.map(e=>{const cd=({C:'C','S*':'S',S:'S',O:'O','O E2':'O E2',B:'B',R:'R',D:'D'}[e.src]||e.src)+(e.l===0?'*':'');return e.src==='C'?`${cd.padEnd(8)}${e.p}/${e.l} is directly connected, ${fn(e.nhs[0].ifn)}`:`${cd.padEnd(8)}${e.p}/${e.l} [${e.ad}/${e.m}] `+e.nhs.map((h,i)=>`${i?' '.repeat(10+e.p.length):''}via ${h.ip||h.ifn}, ${fn(h.ifn)}${e.src==='S'||e.src==='S*'?'':', 00:05:12'}`).join('\n')}).join('\n')}
 if(/^system interface/.test(sub)){const T=ifTable(t,C,id);return T.filter(x=>x.kind!=='svi').map(x=>`== [ ${x.name} ]\nname: ${x.name}   mode: static    ip: ${x.ip||'0.0.0.0'} ${x.ip?maskOf(x.len):'0.0.0.0'}   status: ${x.admin?'up':'down'}    netbios-forward: disable    type: ${x.kind==='sub'?'vlan':'physical'}   link-status: ${x.link?'up':'down'}`).join('\n')}
 if(/^router info ospf neighbor/.test(sub)){const nb=C.nbrs.ospf[id]||[];return'OSPF process 0, VRF 0:\nNeighbor ID     Pri   State           Dead Time   Address         Interface\n'+nb.map(y=>`${(C.cfg[y.v].ospf?.rid||devIp(t,y.v)||'').padEnd(16)}1     Full/DR         00:00:35    ${y.nh.padEnd(16)}${y.ifn}`).join('\n')}
 if(/^router info bgp (summary|neighbors)/.test(sub)){if(!c.bgp)return'BGP is not enabled';const ss=C.bgp.sess[id]||{};return`VRF 0 BGP router identifier ${c.bgp.rid||devIp(t,id)}, local AS number ${c.bgp.asn}\nBGP table version is 3\n\nNeighbor        V         AS MsgRcvd MsgSent   TblVer  InQ OutQ Up/Down  State/PfxRcd\n`+Object.entries(ss).map(([ip,st])=>`${ip.padEnd(16)}4 ${String(st.ras).padStart(10)}      12      12        3    0    0 00:05:12 ${st.state==='Established'?st.pfx:st.state}${st.why?'   ← '+st.why:''}`).join('\n')}
 if(/^router info bgp network/.test(sub)){const B=C.bgp;return(B.best[id]||[]).map(b=>`*> ${(b.p+'/'+b.l).padEnd(19)}${b.nh.padEnd(16)}${b.path.join(' ')} i`).join('\n')}
 if(/^system arp/.test(sub)){const L=['Address           Age(min)   Hardware Addr      Interface'];for(const y of (C.IF[id]||[]).filter(q=>q.up))for(const[o,xs]of Object.entries(C.IF))if(o!==id)for(const z of xs)if(z.up&&z.dom===y.dom)L.push(`${z.ip.padEnd(18)}0          ${macOf(o+z.name).padEnd(19)}${y.name}`);return L.join('\n')}
 if(/^system status/.test(sub)){const n=t.nodes.find(x=>x.id===id);return`Version: ${n?.model||'FortiGate-VM64'} v7.4.x (FabricOps 랩 모델 — 실제 FortiOS 아님)\nHostname: ${c.host}\nOperation Mode: NAT\nCurrent virtual domain: root`}
 if(/^firewall policy/.test(sub)){const PO=fx(c)['firewall policy'];return PO?PO.order.map(k=>{const v=PO.edit[k].set;return`== [ ${k} ]\npolicyid: ${k}  srcintf: ${(v.srcintf||[]).join(' ')}  dstintf: ${(v.dstintf||[]).join(' ')}  srcaddr: ${(v.srcaddr||[]).join(' ')}  dstaddr: ${(v.dstaddr||[]).join(' ')}  service: ${(v.service||[]).join(' ')}  action: ${v.action?.[0]||'deny'}  nat: ${v.nat?.[0]||'disable'}`}).join('\n'):'(정책 없음 — 정책이 없으면 랩에서는 모두 통과로 계산합니다)'}
 return'command parse error'}

/* ======================= Palo Alto PAN-OS ======================= */
const pxs=c=>c.px||(c.px={sr:{},zones:{},addr:{},rules:{},ruleOrder:[],nat:{},natOrder:[],bgp:{as:null,rid:'',pg:{}},redist:{}});
function panKV(tk){const o={};for(let i=0;i<tk.length;){const k=tk[i++];if(tk[i]==='['){const a=[];i++;while(i<tk.length&&tk[i]!==']')a.push(tk[i++]);i++;o[k]=a}else o[k]=tk[i]!=null?[tk[i++]]:[]}return o}
function panStmt(c,w,del){const P=pxs(c),E=m=>({err:m});const j=w.join(' ');
 if(/^deviceconfig system hostname /.test(j))return{g:[['hostname '+unq(w[3])]]};
 if(w[0]==='deviceconfig'||w[0]==='mgt-config'||w[0]==='shared'||w[0]==='profiles')return{g:[],note:1};
 if(w[0]==='network'&&w[1]==='interface'){
  if(w[2]==='loopback'){const m=j.match(/^network interface loopback units loopback\.(\d+)(?: ip (?:\[ )?(\S+))?/);if(!m)return{g:[]};const a=cidr(m[2]);if(!a)return del?{g:[[`no interface Loopback${m[1]}`]]}:{g:[[`interface Loopback${m[1]}`]]};return{g:[[`interface Loopback${m[1]}`,`ip address ${a.ip} ${maskOf(a.len)}`]]}}
  if(w[2]!=='ethernet'||!w[3])return E('network interface ethernet 이름 ... 형식');const IF=iosNameOf(c,w[3]);if(!IF||!c.ports[IF])return E(`인터페이스 ${w[3]} 이(가) 없습니다. 있는 포트: ${Object.keys(c.ports).join(', ')}`);const r=w.slice(4);
  if(r[0]==='link-state')return{g:[[`interface ${IF}`,r[1]==='down'&&!del?'shutdown':'no shutdown']]};if(r[0]==='comment')return{g:[]};if(r[0]==='layer2'||r[0]==='virtual-wire'||r[0]==='tap')return E(`${r[0]} 모드는 지원하지 않습니다 (layer3 만)`);
  if(r[0]!=='layer3')return E(`${r[0]} 은(는) 지원하지 않습니다`);const q=r.slice(1);
  if(q[0]==='ip'){const a=cidr(q[1]==='['?q[2]:q[1]);if(del)return{g:[[`interface ${IF}`,'no ip address']]};if(!a)return E('ip 10.0.0.1/24 형식');return{g:[[`interface ${IF}`,`ip address ${a.ip} ${maskOf(a.len)}`,'no shutdown']]}}
  if(q[0]==='units'){const U=q[1],z=q.slice(2),sub=U;if(!/\.\d+$/.test(U))return E('units 이름은 ethernet1/1.10 형식');if(del&&!z.length)return{g:[[`no interface ${sub}`]]};if(z[0]==='tag')return{g:[[`interface ${sub}`,`encapsulation dot1Q ${z[1]}`]]};if(z[0]==='ip'){const a=cidr(z[1]==='['?z[2]:z[1]);if(!a)return E('ip 10.0.0.1/24 형식');return{g:[[`interface ${sub}`,`ip address ${a.ip} ${maskOf(a.len)}`]]}}return{g:[[`interface ${sub}`]]}}
  return{g:[]}}
 if(w[0]==='network'&&w[1]==='virtual-router'){const r=w.slice(3);
  if(r[0]==='interface')return{g:[]};
  if(r[0]==='routing-table'&&r[1]==='ip'&&r[2]==='static-route'){const N=r[3];if(!N)return E('static-route 이름이 필요합니다');if(del&&r.length===4){delete P.sr[N];return{g:[()=>panSR(c)]}}const sr=P.sr[N]||(P.sr[N]={});const kv=r.slice(4);
   for(let i=0;i<kv.length;i++){const k=kv[i];if(k==='destination'){sr.dst=kv[++i]}else if(k==='nexthop'){if(kv[i+1]==='ip-address'){sr.nh=kv[i+2];i+=2}else if(kv[i+1]==='discard'){return E('discard 는 지원하지 않습니다')}else i++}else if(k==='interface'){sr.ifn=kv[++i]}else if(k==='metric'||k==='admin-dist'){sr[k]=+kv[++i]}}
   if(sr.dst&&!cidr(sr.dst))return E('destination 은 10.0.0.0/8 형식');return{g:[()=>panSR(c)]}}
  if(r[0]==='protocol'&&r[1]==='ospf'){const q=r.slice(2);if(q[0]==='enable'||q[0]==='reject-default-route'||q[0]==='allow-redist-default-route')return{g:[]};if(q[0]==='router-id')return{g:[()=>{if(c.ospf)c.ospf.rid=q[1];return[]}]};
   if(q[0]==='area'){const A=areaNum(q[1]),z=q.slice(2);if(z[0]==='type')return{g:[]};if(z[0]!=='interface')return{g:[]};const nm=iosNameOf(c,z[1]);if(!nm)return E(`인터페이스 ${z[1]} 이(가) 없습니다`);const y=z.slice(2);const base=()=>{if(!c.ospf)c.ospf={pid:1,nets:[],passive:[],dio:false,rid:'',redist:[]};return[`interface ${nm}`,`ip ospf 1 area ${A}`]};
    if(del&&!y.length)return{g:[[`interface ${nm}`,`no ip ospf 1 area ${A}`]]};if(y[0]==='enable'&&y[1]==='no')return{g:[[`interface ${nm}`,`no ip ospf 1 area ${A}`]]};if(y[0]==='passive')return{g:[base,['router ospf 1',`${y[1]==='yes'&&!del?'':'no '}passive-interface ${nm}`]]};if(y[0]==='metric')return{g:[base,[`interface ${nm}`,`ip ospf cost ${y[1]}`]]};return{g:[base]}}
   if(q[0]==='export-rules'){const rp=P.redist[q[1]];if(!rp)return E(`redist-profile ${q[1]} 이(가) 없습니다`);return{g:[()=>{if(c.ospf)c.ospf.redist=rp.types.map(x=>({from:x==='connect'?'connected':x,id:''}));return[]}]}}
   return{g:[]}}
  if(r[0]==='protocol'&&r[1]==='redist-profile'){const N=r[2],q=r.slice(3);const rp=P.redist[N]||(P.redist[N]={types:[]});const i=q.indexOf('type');if(i>=0){const ts=q[i+1]==='['?q.slice(i+2,q.indexOf(']')):[q[i+1]];for(const x of ts)if(!rp.types.includes(x))rp.types.push(x)}return{g:[]}}
  if(r[0]==='protocol'&&r[1]==='bgp'){const q=r.slice(2),B=P.bgp;if(q[0]==='enable')return{g:[()=>panBgp(c)]};if(q[0]==='local-as')B.as=+q[1];else if(q[0]==='router-id')B.rid=q[1];
   else if(q[0]==='peer-group'){const G=B.pg[q[1]]||(B.pg[q[1]]={type:'ebgp',peers:{}}),z=q.slice(2);if(z[0]==='type')G.type=/ibgp/.test(z[1])?'ibgp':'ebgp';else if(z[0]==='peer'){const p=G.peers[z[1]]||(G.peers[z[1]]={}),y=z.slice(2);if(del&&!y.length)delete G.peers[z[1]];else if(y[0]==='peer-as')p.as=+y[1];else if(y[0]==='peer-address')p.ip=y[2]||y[1];else if(y[0]==='local-address'){const ii=y.indexOf('interface');if(ii>=0)p.lif=y[ii+1]}}}
   else if(q[0]==='redist-rules'){const rp=P.redist[q[1]];if(!rp)return E(`redist-profile ${q[1]} 이(가) 없습니다`);B.redist=q[1]}
   return{g:[()=>panBgp(c)]}}
  return{g:[]}}
 if(w[0]==='zone'){const Z=w[1];if(!Z)return E('zone 이름이 필요합니다');if(del&&w.length===2){delete P.zones[Z];return{g:[()=>panPolicy(c)]}}const i=w.indexOf('layer3');if(i<0)return{g:[]};const ifs=w[i+1]==='['?w.slice(i+2,w.indexOf(']')):[w[i+1]];for(const n of ifs)if(!iosNameOf(c,n))return E(`인터페이스 ${n} 이(가) 없습니다`);P.zones[Z]=[...new Set([...(P.zones[Z]||[]),...ifs.map(n=>iosNameOf(c,n))])];return{g:[()=>panPolicy(c)]}}
 if(w[0]==='address'){const N=w[1];if(del){delete P.addr[N];return{g:[()=>panPolicy(c)]}}if(w[2]!=='ip-netmask')return E('ip-netmask 만 지원합니다');const a=cidr(w[3])||(ip2n(w[3])!=null?{ip:w[3],len:32}:null);if(!a)return E('ip-netmask 10.0.0.0/24 형식');P.addr[N]={ip:n2ip(netOf(a.ip,a.len)),len:a.len};return{g:[()=>panPolicy(c)]}}
 if(w[0]==='rulebase'&&(w[1]==='security'||w[1]==='nat')&&w[2]==='rules'){const N=w[3];if(!N)return E('rule 이름이 필요합니다');const store=w[1]==='security'?P.rules:P.nat,ord=w[1]==='security'?P.ruleOrder:P.natOrder;
  if(del&&w.length===4){delete store[N];const i=ord.indexOf(N);if(i>=0)ord.splice(i,1);return{g:[()=>panPolicy(c)]}}if(!store[N]){store[N]={};ord.push(N)}Object.assign(store[N],panKV(w.slice(4)));return{g:[()=>panPolicy(c)]}}
 if(w[0]==='rulebase')return{g:[],note:1};
 return E(`'${w[0]}' 은(는) 지원하지 않는 설정입니다`)}
function panSR(c){const P=pxs(c);c.routes=c.routes.filter(r=>!r.pan);for(const[N,sr]of Object.entries(P.sr)){const a=cidr(sr.dst);if(!a||(!sr.nh&&!sr.ifn))continue;c.routes.push({p:n2ip(netOf(a.ip,a.len)),l:a.len,nh:sr.nh||null,ifn:sr.ifn?iosNameOf(c,sr.ifn):null,ad:sr['admin-dist']||10,pan:N})}return[]}
function panBgp(c){const B=pxs(c).bgp;if(!B.as)return[];c.bgp={asn:B.as,rid:B.rid,nbrs:{},nets:c.bgp?.nets||[],redist:[]};for(const G of Object.values(B.pg))for(const p of Object.values(G.peers)){if(!p.ip)continue;const ras=G.type==='ibgp'?B.as:p.as;if(!ras)continue;c.bgp.nbrs[p.ip]={ras,us:p.lif?iosNameOf(c,p.lif)||'':'',nhs:false,multihop:false}}
 const rp=B.redist&&pxs(c).redist[B.redist];if(rp)c.bgp.redist=rp.types.map(x=>({from:x==='connect'?'connected':x,id:x==='ospf'?'1':''}));return[]}
function panPolicy(c){const P=pxs(c),zoneOf=n=>Object.entries(P.zones).find(([,l])=>l.includes(n))?.[0]??null;const addr=l=>(l||['any']).flatMap(n=>n==='any'?[]:P.addr[n]?[P.addr[n]]:cidr(n)?[cidr(n)]:[]);
 const rules=P.ruleOrder.map(N=>{const r=P.rules[N];const app=(r.application||['any'])[0],svcN=(r.service||['application-default']);let svc=svcN.flatMap(x=>SVC[x]||[]);if(svcN[0]==='application-default'&&app!=='any')svc=(r.application||[]).flatMap(a=>SVC[a]||[{proto:'ip'}]);return{from:r.from||['any'],to:r.to||['any'],src:addr(r.source),dst:addr(r.destination),svc,act:(r.action||['deny'])[0]==='allow'?'permit':'deny',off:(r.disabled||[])[0]==='yes'}});
 const nats=P.natOrder.map(N=>{const r=P.nat[N];const st=r['source-translation']||[];return null}).filter(Boolean);
 for(const N of P.natOrder){const r=P.nat[N];const raw=JSON.stringify(r);const m=raw.match(/"interface":\["([^"]+)"\]/);const outIf=m?iosNameOf(c,m[1]):null;if(outIf)nats.push({from:r.from||['any'],src:addr(r.source),outIf})}
 fwPolicyApply(c,'PAN-',Object.keys(P.zones).length>0,zoneOf,rules,nats,true);return[]}
function panSetLines(t,id){const c=t.lab.cfg[id],P=pxs(c),L=[`deviceconfig system hostname ${c.host}`];
 for(const[k,p]of Object.entries(c.ports)){if(p.ip)L.push(`network interface ethernet ${k} layer3 ip ${p.ip}/${p.len}`);if(p.shut)L.push(`network interface ethernet ${k} link-state down`)}
 for(const[k,s]of Object.entries(c.subifs)){if(s.vlan)L.push(`network interface ethernet ${s.parent} layer3 units ${k} tag ${s.vlan}`);if(s.ip)L.push(`network interface ethernet ${s.parent} layer3 units ${k} ip ${s.ip}/${s.len}`)}
 for(const[k,s]of Object.entries(c.loops))if(s.ip)L.push(`network interface loopback units loopback.${k} ip ${s.ip}/${s.len}`);
 const ifs=[...Object.keys(c.ports).filter(k=>c.ports[k].ip),...Object.keys(c.subifs)];if(ifs.length)L.push(`network virtual-router default interface [ ${ifs.join(' ')} ]`);
 for(const r of c.routes)L.push(`network virtual-router default routing-table ip static-route ${r.pan||'SR-'+r.p.replace(/\./g,'-')} destination ${r.p}/${r.l}`,...(r.nh?[`network virtual-router default routing-table ip static-route ${r.pan||'SR-'+r.p.replace(/\./g,'-')} nexthop ip-address ${r.nh}`]:[]));
 if(c.ospf){L.push('network virtual-router default protocol ospf enable yes');if(c.ospf.rid)L.push(`network virtual-router default protocol ospf router-id ${c.ospf.rid}`);for(const[k,p]of [...Object.entries(c.ports),...Object.entries(c.subifs)])if(p.ospfArea!=null)L.push(`network virtual-router default protocol ospf area ${n2ip(p.ospfArea>>>0)} interface ${k} enable yes`+(c.ospf.passive.includes(k)?'':''))}
 if(c.bgp){L.push('network virtual-router default protocol bgp enable yes',`network virtual-router default protocol bgp local-as ${c.bgp.asn}`);for(const[ip,nb]of Object.entries(c.bgp.nbrs)){const g=nb.ras===c.bgp.asn?'IBGP':'EBGP',pn='peer-'+ip.replace(/\./g,'-');L.push(`network virtual-router default protocol bgp peer-group ${g} type ${g==='IBGP'?'ibgp':'ebgp'}`,`network virtual-router default protocol bgp peer-group ${g} peer ${pn} peer-as ${nb.ras}`,`network virtual-router default protocol bgp peer-group ${g} peer ${pn} peer-address ip ${ip}`)}}
 for(const[Z,l]of Object.entries(P.zones))L.push(`zone ${Z} network layer3 [ ${l.join(' ')} ]`);for(const[N,a]of Object.entries(P.addr))L.push(`address ${N} ip-netmask ${a.ip}/${a.len}`);
 const kv=o=>Object.entries(o).map(([k,v])=>`${k} ${v.length>1?'[ '+v.join(' ')+' ]':v[0]}`).join(' ');for(const N of P.ruleOrder)L.push(`rulebase security rules ${N} ${kv(P.rules[N])}`);for(const N of P.natOrder)L.push(`rulebase nat rules ${N} ${kv(P.nat[N])}`);return L}
function panCli(s,t,c,line){const raw=line.trim();if(!raw)return'';s.pm=s.pm||'op';s.cand=s.cand||[];if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);const w=splitQ(raw);
 if(s.pm==='cfg'){const k=w[0];if(k==='run')return panOp(s,t,c,w.slice(1));
  if(k==='set'||k==='delete'){const cc=JSON.parse(JSON.stringify(c));for(const it of s.cand)panStmt(cc,it.w,it.del);const chk=panStmt(cc,w.slice(1),k==='delete');if(chk.err)return`Invalid syntax.\n${chk.err}`;s.cand.push({del:k==='delete',w:w.slice(1)});return chk.note?NOTE_NOAPPLY:''}
  if(k==='commit'){if(!s.cand.length)return'There are no changes to commit.';const snap=JSON.stringify(c);for(const it of s.cand){const r=panStmt(c,it.w,it.del);if(r.err){jRollback(c,snap);return`Commit failed\n ${it.w.join(' ')}: ${r.err}`}const e=iosRun(s,r.g);if(e.length){jRollback(c,snap);return`Commit failed\n ${it.w.join(' ')}: ${e[0]}`}}s.cand=[];labChanged(t);return`Commit job ${++s.job||(s.job=1)} is in progress. Use Ctrl+C to return to command prompt\n....100%\nConfiguration committed successfully`}
  if(k==='show'){const L=panSetLines(t,s.node.id).concat(s.cand.filter(x=>!x.del).map(x=>x.w.join(' ')));return setTree(L)}
  if(k==='exit'||k==='quit'){s.pm='op';return s.cand.length?'There are uncommitted changes. Use \'commit\' to apply them.\nExiting configuration mode':'Exiting configuration mode'}
  if(['edit','up','top','save','load','revert','validate','check','configure'].includes(k))return'';return'Unknown command: '+k}
 return panOp(s,t,c,w)}
function panOp(s,t,c,w){const k=w[0],sub=w.slice(1).join(' '),C=vC(s),id=s.node.id;
 if(k==='configure'){s.pm='cfg';return'Entering configuration mode'}if(k==='exit'||k==='quit')return'__close__';
 if(k==='ping'){const hi=w.indexOf('host'),si=w.indexOf('source'),ip=hi>0?w[hi+1]:w.at(-1);if(ip2n(ip)==null)return'Invalid syntax. (예: ping host 10.0.0.2)';const r=vPing(s,ip,si>0?w[si+1]:null);if(r.noip)return'connect: Network is unreachable';return`PING ${ip} (${ip}) 56(84) bytes of data.\n`+[1,2,3,4,5].map(i=>r.ok?`64 bytes from ${ip}: icmp_seq=${i} ttl=${64-r.hops} time=${(0.5+i/10).toFixed(2)} ms`:'').filter(Boolean).join('\n')+`\n\n--- ${ip} ping statistics ---\n5 packets transmitted, ${r.ok?5:0} received, ${r.ok?0:100}% packet loss`+(r.ok?'':`\n(원인: ${r.why})`)}
 if(k==='traceroute'){const ip=w.at(-1);const r=vTrace(s,ip);if(!r)return'IP 없음';return`traceroute to ${ip} (${ip}), 30 hops max, 60 byte packets\n`+r.hops.map((h,i)=>` ${i+1}  ${h.ip} (${h.ip})  ${h.drop?'* * *':'0.512 ms  0.488 ms  0.470 ms'}`).join('\n')+(r.ok?'':`\n (중단: ${r.why})`)}
 if(k!=='show'){if(['request','clear','debug','test','set','delete','less','tail'].includes(k))return'';return'Unknown command: '+k}
 if(/^routing route/.test(sub)){const rib=C.rib[id]||[];const fl=e=>({C:'A C',S:'A S','S*':'A S',O:'A Oi','O E2':'A O2',B:'A B',R:'A R',D:'A ?'}[e.src]||'A');return`flags: A:active, ?:loose, C:connect, H:host, S:static, ~:internal, R:rip, O:ospf, B:bgp,\n       Oi:ospf intra-area, Oo:ospf inter-area, O1:ospf ext-type-1, O2:ospf ext-type-2, E:ecmp, M:multicast\n\n\nVIRTUAL ROUTER: default (id 1)\n  ==========\ndestination                                 nexthop                                 metric flags      age   interface          next-AS\n`+rib.flatMap(e=>e.nhs.map(h=>`${(e.p+'/'+e.l).padEnd(44)}${(h.ip||(C.IF[id]||[]).find(y=>y.name===h.ifn)?.ip||'0.0.0.0').padEnd(40)}${String(e.m).padEnd(7)}${(fl(e)+(e.nhs.length>1?'E':'')).padEnd(11)}${e.src==='C'||e.src==='S'?'     ':'312  '} ${h.ifn}`)).join('\n')+`\ntotal routes shown: ${rib.length}`}
 if(/^interface/.test(sub)){const T=ifTable(t,C,id),P=pxs(c),zo=n=>Object.entries(P.zones).find(([,l])=>l.includes(n))?.[0]||'';return`total configured hardware interfaces: ${T.filter(x=>x.kind==='port').length}\n\nname                    id    speed/duplex/state            mac address\n--------------------------------------------------------------------------------\n`+T.filter(x=>x.kind==='port').map((x,i)=>`${x.name.padEnd(24)}${String(16+i).padEnd(6)}${(x.link?'1000/full/up':'ukn/ukn/down').padEnd(30)}${macOf(id+x.name)}`).join('\n')+`\n\ntotal configured logical interfaces: ${T.filter(x=>x.ip).length}\n\nname                id    vsys zone             forwarding               tag    address\n------------------- ----- ---- ---------------- ------------------------ ------ ------------------\n`+T.filter(x=>x.ip).map((x,i)=>`${x.name.padEnd(20)}${String(16+i).padEnd(6)}1    ${zo(x.name).padEnd(17)}vr:default               ${String(x.vlan||0).padEnd(7)}${x.ip}/${x.len}`).join('\n')}
 if(/^routing protocol ospf neighbor/.test(sub)){const nb=C.nbrs.ospf[id]||[];return nb.map(y=>`  virtual router:                default\n  neighbor address:              ${y.nh}\n  local address binding:         0.0.0.0\n  type:                          dynamic\n  status:                        full\n  neighbor router ID:            ${C.cfg[y.v].ospf?.rid||devIp(t,y.v)}\n  local interface:               ${y.ifn}`).join('\n\n')||'(이웃 없음)'}
 if(/^routing protocol bgp (summary|peer)/.test(sub)){if(!c.bgp)return'BGP is not enabled';const ss=C.bgp.sess[id]||{};return`  router id:                     ${c.bgp.rid||devIp(t,id)}\n  local AS:                      ${c.bgp.asn}\n\n  peer                    group           remote AS  status       prefixes\n`+Object.entries(ss).map(([ip,st])=>`  ${ip.padEnd(24)}${(st.ras===c.bgp.asn?'IBGP':'EBGP').padEnd(16)}${String(st.ras).padEnd(11)}${st.state.padEnd(13)}${st.pfx||0}${st.why?'   ← '+st.why:''}`).join('\n')}
 if(/^running security-policy/.test(sub)){const P=pxs(c);return P.ruleOrder.map(N=>`"${N}; index: ${P.ruleOrder.indexOf(N)+1}" {\n        from ${(P.rules[N].from||['any']).join(' ')};\n        to ${(P.rules[N].to||['any']).join(' ')};\n        source ${(P.rules[N].source||['any']).join(' ')};\n        destination ${(P.rules[N].destination||['any']).join(' ')};\n        application/service ${(P.rules[N].application||['any']).join(' ')}/${(P.rules[N].service||['application-default']).join(' ')};\n        action ${(P.rules[N].action||['deny'])[0]};\n}`).join('\n\n')||'(보안 규칙 없음 — 존이 없으면 랩에서는 모두 통과로 계산합니다)'}
 if(/^system info/.test(sub)){const n=t.nodes.find(x=>x.id===id);return`hostname: ${c.host}\nmodel: ${n?.model||'PA-VM'}\nsw-version: 11.x (FabricOps 랩 모델 — 실제 PAN-OS 아님)`}
 if(/^arp/.test(sub)){const L=['interface         ip address      hw address        port              status   ttl'];for(const y of (C.IF[id]||[]).filter(q=>q.up))for(const[o,xs]of Object.entries(C.IF))if(o!==id)for(const z of xs)if(z.up&&z.dom===y.dom)L.push(`${y.name.padEnd(18)}${z.ip.padEnd(16)}${macOf(o+z.name).padEnd(18)}${y.name.padEnd(18)}c        1800`);return L.join('\n')}
 if(/^config running/.test(sub))return setTree(panSetLines(t,id));
 return'Invalid syntax.'}

/* ======================= Check Point Gaia (clish) ======================= */
const GSPEC=[
 ['set hostname <n>',(a,x)=>gOut(iosRun(x.s,[[`hostname ${a.n}`]]))],
 ['set interface <ifn> ipv4-address <ip> mask-length <l>',(a,x)=>{const n=iosNameOf(x.c,a.ifn);if(!n)return'Invalid interface';return gOut(iosRun(x.s,[[`interface ${n}`,`ip address ${a.ip} ${maskOf(+a.l)}`,'no shutdown']]))}],
 ['set interface <ifn> ipv4-address <ip> subnet-mask <m>',(a,x)=>{const n=iosNameOf(x.c,a.ifn);if(!n)return'Invalid interface';return gOut(iosRun(x.s,[[`interface ${n}`,`ip address ${a.ip} ${a.m}`,'no shutdown']]))}],
 ['delete interface <ifn> ipv4-address',(a,x)=>{const n=iosNameOf(x.c,a.ifn);return n?gOut(iosRun(x.s,[[`interface ${n}`,'no ip address']])):'Invalid interface'}],
 ['set interface <ifn> state {st:on|off}',(a,x)=>{const n=iosNameOf(x.c,a.ifn);return n?gOut(iosRun(x.s,[[`interface ${n}`,a.st==='on'?'no shutdown':'shutdown']])):'Invalid interface'}],
 ['set interface <ifn> comments <...>',(a,x)=>{const n=iosNameOf(x.c,a.ifn);return n?gOut(iosRun(x.s,[[`interface ${n}`,'description '+unq(a.rest)]])):'Invalid interface'}],
 ['add interface <ifn> vlan <v>',(a,x)=>{const p=iosNameOf(x.c,a.ifn);if(!p)return'Invalid interface';return gOut(iosRun(x.s,[[`interface ${p}.${a.v}`,`encapsulation dot1Q ${a.v}`]]))}],
 ['set static-route default nexthop gateway address <nh> {st:on|off}',(a,x)=>gOut(iosRun(x.s,[[`${a.st==='off'?'no ':''}ip route 0.0.0.0 0.0.0.0 ${a.nh}`]]))],
 ['set static-route <p> nexthop gateway address <nh> {st:on|off}',(a,x)=>{const c2=cidr(a.p);if(!c2)return'Invalid prefix';return gOut(iosRun(x.s,[[`${a.st==='off'?'no ':''}ip route ${n2ip(netOf(c2.ip,c2.len))} ${maskOf(c2.len)} ${a.nh}`]]))}],
 ['set static-route <p> off',(a,x)=>{const c2=a.p==='default'?ANY:cidr(a.p);if(!c2)return'Invalid prefix';return gOut(iosRun(x.s,[[`no ip route ${n2ip(netOf(c2.ip,c2.len))} ${maskOf(c2.len)}`]]))}],
 ['set router-id <ip>',(a,x)=>{x.c.gx={...(x.c.gx||{}),rid:a.ip};if(x.c.ospf)x.c.ospf.rid=a.ip;labChanged(x.t);return''}],
 ['set ospf area <ar> {st:on|off}',(a,x)=>{if(a.st==='off')return gOut(iosRun(x.s,[['no router ospf 1']]));if(!x.c.ospf){x.c.ospf={pid:1,nets:[],passive:[],dio:false,rid:x.c.gx?.rid||'',redist:[]};labChanged(x.t)}return''}],
 ['set ospf interface <ifn> area <ar> {st:on|off}',(a,x)=>{const n=iosNameOf(x.c,a.ifn);if(!n)return'Invalid interface';if(!x.c.ospf)x.c.ospf={pid:1,nets:[],passive:[],dio:false,rid:x.c.gx?.rid||'',redist:[]};return gOut(iosRun(x.s,[[`interface ${n}`,`${a.st==='off'?'no ':''}ip ospf 1 area ${areaNum(a.ar)}`]]))}],
 ['set ospf interface <ifn> cost <n>',(a,x)=>{const n=iosNameOf(x.c,a.ifn);return n?gOut(iosRun(x.s,[[`interface ${n}`,`ip ospf cost ${a.n}`]])):'Invalid interface'}],
 ['set ospf interface <ifn> passive {st:on|off}',(a,x)=>{const n=iosNameOf(x.c,a.ifn);return n?gOut(iosRun(x.s,[['router ospf 1',`${a.st==='off'?'no ':''}passive-interface ${n}`]])):'Invalid interface'}],
 ['show route [p]',(a,x)=>{const C=vC(x.s),rib=(C.rib[x.s.node.id]||[]).filter(e=>!a.p||({ospf:['O','O E2'],static:['S','S*'],direct:['C'],bgp:['B']}[a.p]||[]).includes(e.src));return'Codes: C - Connected, S - Static, R - RIP, B - BGP (D - Default),\n       O - OSPF IntraArea (IA - InterArea, E - External, N - NSSA)\n       A - Aggregate, K - Kernel Remnant, H - Hidden, P - Suppressed,\n       U - Unreachable, i - Inactive\n\n'+rib.map(e=>{const cd={C:'C',S:'S','S*':'S',O:'O','O E2':'O E',B:'B',R:'R'}[e.src]||e.src;return`${(cd+(e.l===0?' D':'')).padEnd(8)}${(e.p+'/'+e.l).padEnd(20)}${e.src==='C'?'is directly connected, '+e.nhs[0].ifn:'via '+e.nhs.map(h=>h.ip+', '+h.ifn).join(' / ')+`, cost ${e.m}, age 312`}`}).join('\n')}],
 ['show interfaces [~all]',(a,x)=>ifTable(x.t,vC(x.s),x.s.node.id).map(y=>`Interface ${y.name}\n    state ${y.admin?'on':'off'}\n    link-state ${y.link?'link up':'link down'}\n    ipv4-address ${y.ip?y.ip+'/'+y.len:'Not Configured'}\n`).join('\n')],
 ['show interface <ifn>',(a,x)=>{const y=ifTable(x.t,vC(x.s),x.s.node.id).find(z=>z.name===iosNameOf(x.c,a.ifn));return y?`state ${y.admin?'on':'off'}\nlink-state ${y.link?'link up':'link down'}\nipv4-address ${y.ip?y.ip+'/'+y.len:'Not Configured'}`:'Invalid interface'}],
 ['show ospf neighbors',(a,x)=>{const C=vC(x.s),nb=C.nbrs.ospf[x.s.node.id]||[];return'Neighbor ID     Pri   State           Dead  Address         Interface\n'+nb.map(y=>`${(C.cfg[y.v].ospf?.rid||devIp(x.t,y.v)||'').padEnd(16)}1     FULL            35    ${y.nh.padEnd(16)}${y.ifn}`).join('\n')}],
 ['show configuration',(a,x)=>gaiaConf(x.t,x.s.node.id)],['show hostname',(a,x)=>x.c.host],['show version all',(a,x)=>`Product version Check Point Gaia R81.x (FabricOps 랩 모델 — 실제 Gaia 아님)\nOS build 000\nOS kernel version 3.10`],
 ['save config',()=>''],['expert',()=>'Expert 모드(bash)는 지원하지 않습니다.'],['set <...>',()=>NOTE_NOAPPLY]];
const gOut=e=>e.length?e.map(x=>'CLINFR0409  '+x).join('\n'):'';
function gaiaConf(t,id){const c=t.lab.cfg[id],L=[`set hostname ${c.host}`];for(const[k,p]of Object.entries(c.ports)){L.push(`set interface ${k} state ${p.shut?'off':'on'}`);if(p.ip)L.push(`set interface ${k} ipv4-address ${p.ip} mask-length ${p.len}`)}for(const[k,s]of Object.entries(c.subifs)){if(s.vlan)L.push(`add interface ${s.parent} vlan ${s.vlan}`);if(s.ip)L.push(`set interface ${k} ipv4-address ${s.ip} mask-length ${s.len}`)}
 for(const r of c.routes)L.push(r.l===0?`set static-route default nexthop gateway address ${r.nh} on`:`set static-route ${r.p}/${r.l} nexthop gateway address ${r.nh} on`);if(c.gx?.rid)L.push(`set router-id ${c.gx.rid}`);if(c.ospf){L.push('set ospf area backbone on');for(const[k,p]of [...Object.entries(c.ports),...Object.entries(c.subifs)])if(p.ospfArea!=null)L.push(`set ospf interface ${k} area ${p.ospfArea===0?'backbone':n2ip(p.ospfArea>>>0)} on`)}return L.join('\n')}
function gaiaCli(s,t,c,line){const raw=line.trim();if(!raw)return'';if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);const w=splitQ(raw);if(w[0]==='exit'||w[0]==='quit')return'__close__';
 if(w[0]==='ping'){const ip=w.at(-1);const r=vPing(s,ip);if(r.noip)return'connect: Network is unreachable';return`PING ${ip} (${ip}) 56(84) bytes of data.\n`+[1,2,3,4,5].map(i=>r.ok?`64 bytes from ${ip}: icmp_seq=${i} ttl=${64-r.hops} time=0.${4+i} ms`:'').filter(Boolean).join('\n')+`\n\n--- ${ip} ping statistics ---\n5 packets transmitted, ${r.ok?5:0} received, ${r.ok?0:100}% packet loss`+(r.ok?'':`\n(원인: ${r.why})`)}
 if(w[0]==='traceroute'){const r=vTrace(s,w.at(-1));if(!r)return'IP 없음';return r.hops.map((h,i)=>` ${i+1}  ${h.ip}  ${h.drop?'* * *':'0.5 ms'}`).join('\n')+(r.ok?'':`\n (중단: ${r.why})`)}
 const r=cmdRun(GSPEC,w,{s,t,c,neg:false});if(r==null||/^% Ambig/.test(r))return'CLINFR0329  Invalid command:\''+raw+'\'.';return r}

/* ======================= 공통: 진입점 · 프롬프트 · 도움말 ======================= */
function normIOS(line,d){let l=line.trim();l=l.replace(/^(\s*(?:no\s+)?ip address) (\d+\.\d+\.\d+\.\d+)\/(\d{1,2})(.*)$/i,(m,a,ip,len,rest)=>`${a} ${ip} ${maskOf(+len)}${rest}`);
 l=l.replace(/^(\s*(?:no\s+)?network) (\d+\.\d+\.\d+\.\d+)\/(\d{1,2}) area (\S+)$/i,(m,a,ip,len,ar)=>`${a} ${n2ip(netOf(ip,+len))} ${wildOf(+len)} area ${areaNum(ar)}`);
 l=l.replace(/\barea (\d+\.\d+\.\d+\.\d+)\b/i,(m,ar)=>`area ${areaNum(ar)}`);
 if(d==='nxos'){l=l.replace(/^(\s*(?:no\s+)?)ip router ospf (\S+) area (\S+)$/i,'$1ip ospf $2 area $3');if(/^\s*(feature|vrf context|license|install|boot|copy run(ning-config)? start(up-config)?)\b/i.test(l)&&!/^copy/i.test(l))return'!'}
 if(d==='eos'&&/^\s*(management|daemon|aaa|transceiver|service routing)\b/i.test(l))return'!';return l}
function labCli(s,line){const t=s.labT||T();labSync(t);const id=s.node.id,c=t.lab.cfg[id];if(!c)return'% 이 장비는 설정할 수 없습니다';
 if(c.kind==='host')return vpcsCli(s,t,c,line);const d=devDialect(s);
 if(d==='junos')return junosCli(s,t,c,line);if(d==='vrp')return vrpCli(s,t,c,line);if(d==='fortios')return fgtCli(s,t,c,line);if(d==='panos')return panCli(s,t,c,line);if(d==='gaia')return gaiaCli(s,t,c,line);
 const n=normIOS(line,d);if(n==='!')return'';if(d==='nxos'&&/^\s*copy\s+run/i.test(n))return'[########################################] 100%\nCopy complete.';return labCliIOS(s,n)}
function labPrompt(s){const t=s.labT,c=t?.lab?.cfg?.[s.node.id],h=c?.host||s.node.name,d=devDialect(s);
 if(d==='junos')return s.jm==='cfg'?`\r\n[edit${s.jpath?.length?' '+s.jpath.join(' '):''}]\r\nroot@${h}#`:`root@${h}>`;
 if(d==='vrp'){const v=s.vm||'user';if(v==='user')return`<${h}>`;const sfx={sys:'',if:'-'+vName(s.vctx?.ifn),ospf:'-ospf-'+(s.vctx?.pid||1),'ospf-area':`-ospf-${s.vctx?.pid||1}-area-${n2ip((s.vctx?.area||0)>>>0)}`,bgp:'-bgp',vlan:'-vlan'+(s.vctx?.vlan||''),acl:`-acl-${+s.vctx?.acl>=3000?'adv':'basic'}-${s.vctx?.acl}`,pool:'-ip-pool-'+(s.vctx?.pool||''),rip:'-rip-1'}[v]||'';return`[${h}${sfx}]`}
 if(d==='fortios'){const f=(s.fs||[]).at(-1);return f?`${h} (${f.t==='edit'?f.key:f.path.split(' ').at(-1)}) #`:`${h} #`}
 if(d==='panos')return`admin@${h}${s.pm==='cfg'?'#':'>'}`;if(d==='gaia')return`${h}>`;return labPromptIOS(s)}
function labHelp(s){const d=devDialect(s);if(d==='vpcs')return'ip A.B.C.D/24 [GW]  또는  ip A.B.C.D 255.255.255.0 [GW] · ip dhcp · show ip · ping · trace · clear ip';
 if(d==='junos')return s.jm==='cfg'?`set system host-name R1
set interfaces ge-0/0/0 unit 0 family inet address 10.0.0.1/30 · set interfaces ge-0/0/1 disable
set interfaces lo0 unit 0 family inet address 1.1.1.1/32 · set interfaces ge-0/0/2 unit 10 vlan-id 10 (+ vlan-tagging)
set vlans V10 vlan-id 10 · set interfaces ge-0/0/3 unit 0 family ethernet-switching interface-mode access|trunk · ... vlan members V10
set interfaces irb unit 10 family inet address 192.168.10.1/24 · set vlans V10 l3-interface irb.10
set routing-options static route 0.0.0.0/0 next-hop 10.0.0.2 · set routing-options router-id 1.1.1.1 · set routing-options autonomous-system 65001
set protocols ospf area 0.0.0.0 interface ge-0/0/0.0 [passive | metric 10] · set protocols ospf export POLICY
set protocols bgp group EXT type external · ... peer-as 65002 · ... neighbor 10.0.0.2 · ... local-address 1.1.1.1 · ... export POLICY
set policy-options policy-statement EXPORT term 1 from protocol direct|static · ... then accept · ... then next-hop self
set firewall family inet filter F term T from source-address 10.0.0.0/8 · from protocol tcp · from destination-port 80 · then accept|discard
set interfaces ge-0/0/0 unit 0 family inet filter input F
delete … · edit … · up · top · show [| compare | display set] · commit [and-quit] · rollback · run 명령 · exit`:`configure · show route [protocol ospf|bgp|static|direct] · show interfaces terse · show configuration [| display set]
show ospf neighbor · show ospf interface · show bgp summary · show arp · show vlans · show lldp neighbors · show firewall
ping 10.0.0.2 [source 1.1.1.1] [count 5] · traceroute 10.0.0.2 · exit`;
 if(d==='vrp')return`<사용자 보기> system-view · display … · ping [-a 출발IP] IP · tracert IP · save · quit
[시스템 보기] sysname · interface GigabitEthernet0/0/1 | Vlanif10 | LoopBack0 | GE0/0/1.10 · vlan 10 · vlan batch 10 20 30 to 40
  ip route-static 0.0.0.0 0 10.0.0.2 [preference 60] · ospf 1 router-id 1.1.1.1 · bgp 65001 · rip 1 · acl number 3000 · ip pool NAME · nat address-group 1 A B
[인터페이스] ip address A M|길이 · undo shutdown · description · undo portswitch · port link-type access|trunk · port default vlan 10
  port trunk allow-pass vlan 10 20 | all · port trunk pvid vlan 1 · dot1q termination vid 10 · ospf cost · ospf enable 1 area 0
  traffic-filter inbound|outbound acl 3000 · nat outbound 2000 [address-group 1] · nat static global G inside L · vrrp vrid 1 virtual-ip VIP · dhcp relay server-ip
[ospf] area 0 → network 10.0.0.0 0.0.0.255 · import-route static|direct|bgp · default-route-advertise [always] · silent-interface IF
[bgp] peer IP as-number N · peer IP connect-interface LoopBack0 · peer IP next-hop-local · network P M · import-route direct|static|ospf
[acl] rule [5] permit|deny ip|tcp|udp|icmp source A W destination A W destination-port eq 80
display ip interface brief · ip routing-table · current-configuration · this · ospf peer brief · bgp peer · vlan · port vlan · arp · acl all · nat session all · vrrp · ip pool · lldp neighbor
undo … · quit · return`;
 if(d==='fortios')return`config system global → set hostname FGT1 → end
config system interface → edit port1 → set ip 10.0.0.1 255.255.255.0 → set allowaccess ping https ssh → set status up|down → next → end
  (VLAN) edit vlan10 → set interface port2 → set vlanid 10 → set ip 192.168.10.1/24 → next
config router static → edit 0 → set dst 0.0.0.0 0.0.0.0 → set gateway 203.0.113.1 → set device port1 → next → end
config router ospf → set router-id 1.1.1.1 → config area → edit 0.0.0.0 → next → end → config network → edit 1 → set prefix 10.0.0.0 255.255.255.0 → set area 0.0.0.0 → next → end → end
config router bgp → set as 65001 → config neighbor → edit 10.0.0.2 → set remote-as 65002 → next → end → config network → edit 1 → set prefix 192.168.1.0 255.255.255.0 → next → end → end
config firewall address → edit LAN → set subnet 192.168.1.0 255.255.255.0 → next → end
config firewall policy → edit 0 → set srcintf port2 → set dstintf port1 → set srcaddr all → set dstaddr all → set service ALL|HTTP|HTTPS|PING → set action accept → set nat enable → next → end
  (정책이 하나라도 있으면 정책에 없는 트래픽은 막힙니다 · 상태 기반)
config system dhcp server → edit 1 → set interface port2 → set default-gateway 192.168.1.1 → set netmask 255.255.255.0 → next → end
show [full-configuration | system interface …] · get system interface · get router info routing-table all · get router info ospf neighbor · get router info bgp summary · get system arp · get firewall policy · get system status
execute ping IP · execute ping-options source IP · execute traceroute IP · abort · exit`;
 if(d==='panos')return s.pm==='cfg'?`set deviceconfig system hostname PA1
set network interface ethernet ethernet1/1 layer3 ip 10.0.0.1/24 · ... layer3 units ethernet1/2.10 tag 10 · ... units ethernet1/2.10 ip 192.168.10.1/24
set network interface loopback units loopback.1 ip 1.1.1.1/32 · set network interface ethernet ethernet1/1 link-state down
set network virtual-router default interface [ ethernet1/1 ethernet1/2 ]
set network virtual-router default routing-table ip static-route DEFAULT destination 0.0.0.0/0 nexthop ip-address 203.0.113.1
set network virtual-router default protocol ospf enable yes · ... ospf area 0.0.0.0 interface ethernet1/2 enable yes [passive yes | metric 10]
set network virtual-router default protocol bgp enable yes · ... bgp local-as 65001 · ... bgp peer-group EXT peer P1 peer-as 65002 · ... peer P1 peer-address ip 10.0.0.2
set zone trust network layer3 ethernet1/2 · set zone untrust network layer3 ethernet1/1 · set address LAN ip-netmask 192.168.1.0/24
set rulebase security rules OUT from trust to untrust source any destination any application any service any action allow
set rulebase nat rules SNAT from trust to untrust source any destination any service any source-translation dynamic-ip-and-port interface-address interface ethernet1/1
  (존이 있으면 존 사이 트래픽은 규칙에 있어야 통과 · 같은 존 안은 허용 · 상태 기반)
delete … · show · commit · run 명령 · exit`:`configure · show routing route · show interface all · show routing protocol ospf neighbor · show routing protocol bgp summary
show running security-policy · show arp all · show system info · show config running · ping host IP [source IP] · traceroute host IP · exit`;
 if(d==='gaia')return`set hostname GW1 · set interface eth1 ipv4-address 10.0.0.1 mask-length 24 · set interface eth1 state on|off · add interface eth1 vlan 10
set static-route default nexthop gateway address 203.0.113.1 on · set static-route 10.1.0.0/16 nexthop gateway address 10.0.0.2 on|off
set router-id 1.1.1.1 · set ospf area backbone on · set ospf interface eth1 area backbone on · set ospf interface eth1 cost 10
show route [ospf|static|direct] · show interfaces all · show interface eth1 · show ospf neighbors · show configuration · show version all
ping IP · traceroute IP · save config · exit   (보안 정책은 SmartConsole에서 설치하므로 랩에서는 통과로 계산합니다)`;
 return helpFor(s.mode)+(d==='nxos'?'\nNX-OS: feature ospf · ip address 10.0.0.1/24 · ip router ospf 1 area 0 · copy run start':d==='eos'?'\nEOS: ip address 10.0.0.1/24 · network 10.0.0.0/24 area 0.0.0.0':'')}
function vendorWords(s){const d=devDialect(s);return({junos:['configure','commit','rollback','compare','display','set','delete','edit','interfaces','unit','family','inet','address','ethernet-switching','interface-mode','vlan','members','vlans','vlan-id','l3-interface','irb','routing-options','static','route','next-hop','router-id','autonomous-system','protocols','ospf','area','passive','metric','export','bgp','group','type','internal','external','peer-as','neighbor','local-address','policy-options','policy-statement','term','from','protocol','then','accept','discard','firewall','filter','input','output','source-address','destination-address','destination-port','show','route','terse','configuration','summary','host-name','system','disable','description'],
 vrp:['system-view','display','current-configuration','interface','GigabitEthernet','Vlanif','LoopBack','undo','shutdown','portswitch','port','link-type','access','trunk','default','allow-pass','pvid','ip','address','route-static','routing-table','brief','ospf','area','network','import-route','default-route-advertise','silent-interface','bgp','peer','as-number','connect-interface','next-hop-local','acl','number','rule','permit','deny','source','destination','destination-port','traffic-filter','inbound','outbound','nat','vrrp','vrid','virtual-ip','sysname','vlan','batch','quit','return','save','tracert'],
 fortios:['config','edit','next','end','set','unset','show','get','execute','system','interface','global','hostname','router','static','ospf','bgp','firewall','policy','address','service','srcintf','dstintf','srcaddr','dstaddr','action','accept','deny','enable','disable','gateway','device','prefix','remote-as','neighbor','network','area','allowaccess','vlanid','status','routing-table','info','ping','traceroute','full-configuration'],
 panos:['configure','commit','set','delete','show','deviceconfig','hostname','network','interface','ethernet','layer3','units','tag','loopback','virtual-router','routing-table','static-route','destination','nexthop','ip-address','protocol','ospf','bgp','area','enable','peer-group','peer','peer-as','peer-address','zone','address','ip-netmask','rulebase','security','nat','rules','from','to','source','application','service','action','allow','routing','route','host','running','security-policy'],
 gaia:['set','show','add','delete','hostname','interface','ipv4-address','mask-length','state','static-route','default','nexthop','gateway','address','router-id','ospf','area','backbone','route','interfaces','configuration','save','config']})[d]||[]}
function labBanner(s){const c=s.labT.lab.cfg[s.node.id],n=s.labT.nodes.find(x=>x.id===s.node.id)||s.node,d=devDialect(s);
 let L=`\x1b[90m[랩 장비 · ${s.labT.name}] ${n.name}${n.vendor?' · '+n.vendor:''}${n.model?' '+n.model:''}\r\n`;
 L+=d==='vpcs'?'VPCS식 PC 명령 · ? 로 목록\r\n':`${DIALECTS[d]} 방식 명령 · ? 로 목록 · Tab 자동완성\r\n`;
 if(d==='ios'&&n.vendor&&!/cisco/i.test(n.vendor))L+=`\x1b[33m${n.vendor} 전용 명령은 아직 없어 Cisco IOS식으로 대신합니다 (지도에서 우클릭 → CLI 종류 바꾸기)\x1b[90m\r\n`;
 if(d==='junos')L+='설정은 후보(candidate)에 쌓였다가 commit 해야 반영됩니다.\r\n';if(d==='panos')L+='설정은 commit 해야 반영됩니다.\r\n';if(d==='gaia')L+='보안 정책은 SmartConsole에서 설치하므로 랩에서는 통과로 계산합니다.\r\n';
 return L+'설정 기반 시뮬레이션이며 실제 장비 OS가 아닙니다. 관제 중인 장비에는 영향이 없습니다.\x1b[0m\r\n\r\n'}
/* 설정 내보내기 · PNET 보내기용: 장비 방언 형식 */
function cfgTextOf(t,id){const n=t.nodes.find(x=>x.id===id),c=t.lab.cfg[id];if(c.kind==='host'){const p=Object.values(c.ports)[0];return`ip ${p?.ip?p.ip+'/'+p.len:''} ${c.dgw||''}`.trim()}const d=dialectOf(n,c);
 if(d==='junos')return jSetLines(t,id).map(l=>'set '+l).join('\n');if(d==='vrp')return vrpConf(t,id);if(d==='fortios')return fgtConf(t,id);if(d==='panos')return panSetLines(t,id).map(l=>'set '+l).join('\n');if(d==='gaia')return gaiaConf(t,id);return runCfg(t,id)}
