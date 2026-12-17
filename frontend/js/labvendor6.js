/* FabricOps · 벤더별 랩 CLI 4차 — 실제 명령 체계로 재구성 + 누락 장비 보강
   · 벤더/모델만 입력하고 OS를 비워 둔 장비도 카탈로그로 OS를 찾아 그 벤더 CLI로 엽니다.
   · Radware Alteon(클래식 메뉴 CLI) · DefensePro · DASAN(bridge) · Piolink PLOS(PAS-K · WEBFRONT-K) · TiFRONT · SubGATE
   · FortiSwitch · FortiAP · Cisco AP(capwap) · Aruba Instant AP · Ruckus AP(rkscli) · Mist · SECUI MF2 · SNIPER · TrusGuard
   · 서버/관리 장비: Windows · Ubuntu/Linux · VMware ESXi · Catalyst 9800 WLC · Panorama · FortiManager/Analyzer · Check Point Smart-1 · Huawei AirEngine WLC · Arista CVP
   실제 장비 OS가 아닌 학습용 모델입니다. 명령 이름과 순서는 각 제조사 공개 문서를 따릅니다. */
'use strict';

/* ======================= 공통 도우미 ======================= */
const X6=c=>c._x6||(c._x6={});
const qv=v=>String(v??'').replace(/^["']|["']$/g,'');
/* 게이트웨이: 호스트는 dgw, L2 장비는 ip default-gateway, 나머지는 기본 경로 */
function gwAny(s,g,neg){const c=CFG4(s);if(c.kind==='host'){c.dgw=neg?'':g;labChanged(s.labT);return''}
 if(c.kind==='switch')return ERR4(run4(s,[`${neg?'no ':''}ip default-gateway${neg?'':' '+g}`]));return routeAny(s,'0.0.0.0','0.0.0.0',g,neg)}
/* 호스트 포트 하나에 IP */
function hostIp(s,pn,ip,len){const c=CFG4(s);const p=c.ports[pn];if(!p)return`${pn} 포트에 케이블이 연결되어 있지 않습니다`;if(ip==null){p.ip='';labChanged(s.labT);return''}p.ip=ip;p.len=len;p.shut=false;labChanged(s.labT);return''}
/* VLAN 기반 IP(로드밸런서 · 보안장비): VLAN 멤버 포트를 찾아 라우티드 포트 또는 서브인터페이스로 반영 */
function vlanIp(s,key,vid,members,ip,len){const c=CFG4(s),X=X6(c);X.ap=X.ap||{};const prev=X.ap[key];
 const undo=()=>{if(!prev)return;if(prev.k==='port'&&c.ports[prev.n])run4(s,[`interface ${prev.n}`,'no ip address']);if(prev.k==='sub')run4(s,[`no interface ${prev.n}`]);if(prev.k==='svi')run4(s,[`interface Vlan${prev.n}`,'no ip address']);delete X.ap[key]};
 if(!ip){undo();return''}
 if(c.kind==='switch'||c.kind==='mls'){undo();X.ap[key]={k:'svi',n:vid};return ERR4(run4(s,[`interface Vlan${vid}`,`ip address ${ip} ${maskOf(len)}`,'no shutdown']))}
 const ps=Object.keys(members).filter(p=>c.ports[p]);const un=ps.find(p=>!members[p]),tg=ps.find(p=>members[p]);
 if(un){if(!(prev?.k==='port'&&prev.n===un))undo();X.ap[key]={k:'port',n:un};return ipOnPort(s,un,ip,len)}
 if(tg){const nm=`${tg}.${vid}`;if(!(prev?.k==='sub'&&prev.n===nm))undo();X.ap[key]={k:'sub',n:nm};return ERR4(run4(s,[`interface ${nm}`,`encapsulation dot1q ${vid}`,`ip address ${ip} ${maskOf(len)}`,'no shutdown']))}
 undo();return`VLAN ${vid} 에 케이블이 연결된 포트가 없습니다 (연결된 포트: ${Object.keys(c.ports).join(', ')||'없음'})`}
const ipLen=(a,m)=>{if(/\//.test(a)){const x=cidr(a);return x?{ip:x.ip,len:x.len}:null}if(ip2n(a)==null)return null;if(m==null)return{ip:a,len:24};const l=/^\d+$/.test(m)?+m:maskLen(m);return l==null?null:{ip:a,len:l}};
const ok6=()=>'';
/* 리눅스 셸 확장: ip addr add/del · ip link · sudo · nmcli · hostnamectl */
function linux2(s,t,c,line,S,opt={}){let raw=line.trim().replace(/^sudo\s+/,'');if(!raw)return'';const w=raw.split(/\s+/);let m;
 if(m=raw.match(/^ip (?:-4 )?a(?:ddr(?:ess)?)? (add|del) (\S+) dev (\S+)/)){const x=cidr(m[2]);if(!x)return`Error: inet prefix is expected rather than "${m[2]}".`;const pn=Object.keys(c.ports).find(p=>p===m[3]);if(!pn)return`Cannot find device "${m[3]}"`;
  if(m[1]==='del')return c.kind==='host'?hostIp(s,pn,null):ERR4(run4(s,[`interface ${pn}`,'no ip address']));return c.kind==='host'?hostIp(s,pn,x.ip,x.len):ipOnPort(s,pn,x.ip,x.len)}
 if(m=raw.match(/^ip link set (?:dev )?(\S+) (up|down)$/)){const p=c.ports[m[1]];if(!p)return`Cannot find device "${m[1]}"`;p.shut=m[2]==='down';labChanged(t);return''}
 if(m=raw.match(/^hostnamectl set-hostname (\S+)$/)){c.host=m[1];labChanged(t);return''}
 if(/^hostnamectl$/.test(raw))return` Static hostname: ${host4(s)}\n  Operating System: ${opt.osn||'Ubuntu 24.04.1 LTS'}\n            Kernel: Linux 6.8.0-49-generic\n      Architecture: x86-64`;
 if(m=raw.match(/^nmcli con(?:nection)? mod(?:ify)? (\S+) (.+)$/)){const pn=Object.keys(c.ports).find(p=>p===qv(m[1]));if(!pn)return`Error: unknown connection '${m[1]}'.`;const a=m[2].match(/ipv4\.addresses\s+(\S+)/),g=m[2].match(/ipv4\.gateway\s+(\S+)/);S.nm=S.nm||{};S.nm[pn]={a:a&&qv(a[1]),g:g&&qv(g[1])};return''}
 if(m=raw.match(/^nmcli con(?:nection)? up (\S+)$/)){const pn=qv(m[1]),q=S.nm?.[pn];if(!q)return`Connection successfully activated (D-Bus active path: /org/freedesktop/NetworkManager/ActiveConnection/2)`;let e='';if(q.a){const x=cidr(q.a);if(x)e=c.kind==='host'?hostIp(s,pn,x.ip,x.len):ipOnPort(s,pn,x.ip,x.len)}if(!e&&q.g)e=gwAny(s,q.g);return e||'Connection successfully activated (D-Bus active path: /org/freedesktop/NetworkManager/ActiveConnection/3)'}
 if(/^nmcli (dev|device)( status)?$/.test(raw))return'DEVICE  TYPE      STATE      CONNECTION\n'+portsInfo(s).map(x=>`${x.name.padEnd(8)}ethernet  ${(x.up?'connected':'unavailable').padEnd(11)}${x.up?x.name:'--'}`).join('\n');
 if(/^netplan (apply|try)$/.test(raw))return'';
 if(/^(cat )?\/etc\/os-release$/.test(raw)||/^lsb_release -a$/.test(raw))return`PRETTY_NAME="${opt.osn||'Ubuntu 24.04.1 LTS'}"\n(FabricOps 랩 모델 — 실제 OS 아님)`;
 if(/^ip -br a(ddr)?$/.test(raw))return portsInfo(s).map(x=>`${x.name.padEnd(16)}${(x.up?'UP':'DOWN').padEnd(14)}${x.ip?x.ip+'/'+x.len:''}`).join('\n');
 if(/^ip r(oute)?( show)?$/.test(raw)&&c.kind==='host'){const P=portsInfo(s).filter(x=>x.ip);return(c.dgw?`default via ${c.dgw} dev ${P[0]?.name||'eth0'} proto static\n`:'')+P.map(x=>`${n2ip(netOf(x.ip,x.len))}/${x.len} dev ${x.name} proto kernel scope link src ${x.ip}`).join('\n')}
 return linuxCli(s,t,c,raw,S)}

/* ======================= OS 추정 (벤더 · 모델만 있어도 해당 CLI) ======================= */
const OS_ALL=new Set(CATALOG.flatMap(V=>V.m.map(x=>x[2])));
const HOSTOS=[[/windows/i,'windows'],[/esxi|vsphere/i,'esxi'],[/ubuntu|debian|centos|rocky|rhel|red ?hat|alma|linux|suse/i,'linux']];
const CGC=new Map();
function catGuessOs(n){if(!n)return'';const os=n.os||'';if(os&&(OS_ALL.has(os)||HOSTOS.some(([r])=>r.test(os))))return os;if(!n.vendor&&!n.model)return os;const ck=[n.vendor,n.model,n.type,os].join('|');if(CGC.has(ck))return CGC.get(ck);const r=catGuess0(n,os);if(CGC.size>5000)CGC.clear();CGC.set(ck,r);return r}
function catGuess0(n,os){
 const v=String(n.vendor||'').trim().toLowerCase(),m=String(n.model||'').trim().toLowerCase();
 const ex=v?CATALOG.filter(V=>V.v.toLowerCase()===v||V.s?.toLowerCase()===v):[];const vend=ex.length?ex:v?CATALOG.filter(V=>V.v.toLowerCase().includes(v)||v.includes(V.v.toLowerCase())):CATALOG;
 const all=vend.flatMap(V=>V.m.map(x=>({v:V.v,model:x[0].toLowerCase(),type:x[1],os:x[2]})));if(!all.length)return os;
 if(m){const ex=all.find(x=>x.model===m);if(ex)return ex.os;
  const hit=all.filter(x=>x.model.includes(m)||m.includes(x.model)||x.model.split(/[\s-]+/)[0]===m.split(/[\s-]+/)[0]);const ht=hit.find(x=>x.type===n.type)||hit[0];if(ht&&(v||hit.length))return ht.os}
 if(!v)return os;const st=all.find(x=>x.type===n.type);if(st)return st.os;
 /* 같은 계열 종류(L2↔L3 · 방화벽↔L4)로 한 번 더 */
 const near={l2switch:['l3switch'],l3switch:['l2switch'],l4:['firewall'],firewall:['l4','router'],router:['l3switch','firewall'],nexus:['l3switch'],ap:[],server:[],pc:[],pda:[]}[n.type]||[];
 const nr=all.find(x=>near.includes(x.type));return nr?nr.os:(KINDOF(n)==='host'?os:all[0].os)}
const effN=n=>{if(!n)return n;const o=catGuessOs(n);return o&&o!==n.os?Object.assign({},n,{os:o}):n};

/* 호스트(서버 · PC) OS → 셸 */
function hostDia(n){const os=n.os||'';for(const[r,k]of HOSTOS)if(r.test(os))return k;
 if(n.type!=='server')return null;
 return{'IOS-XE':'wlc9800','PAN-OS':'panorama','FortiOS':'fortimgr','Gaia':'gaiamgr','VRP':'airengine','CVP':'cvp','Comware':'airengine'}[os]||null}
/* AP · 스위치 종류별로 다른 CLI를 쓰는 OS */
function typeDia(n){const os=n.os||'';if(n.type==='ap'){if(os==='IOS-XE'||os==='IOS')return'ciscoap';if(os==='ArubaOS')return'arubaap';if(os==='FortiOS'||os==='FortiAP')return'fortiap';if(os==='Mist')return'mistap';if(os==='Meraki')return'meraki'}return null}

/* ======================= 방언 등록 (아래에서 사용) ======================= */
const NETHOST=new Set();
const vnd6=(k,sp)=>{if(sp.netHost)NETHOST.add(k);return vnd4(k,sp)};

/* ======================= Radware Alteon — 클래식 메뉴 CLI ======================= */
const AL0=()=>({ifs:{},gws:{},routes:[],vlans:{'1':{name:'Default VLAN',ports:null,ena:true}},ptag:{},real:{},group:{},virt:{},mm:{}});
const alOf=c=>c._al||(c._al=AL0());
const alClone=o=>JSON.parse(JSON.stringify(o));
const alPorts=c=>Object.keys(c.ports);
const AL_TITLE={'':'Main',cfg:'Configuration',info:'Information',stats:'Statistics',oper:'Operations',boot:'Boot Options',maint:'Maintenance',
 'cfg/l2':'Layer 2','cfg/l3':'Layer 3','cfg/slb':'Server Load Balancing','cfg/sys':'System','cfg/port':'Port','info/l3':'Layer 3 Information','info/l2':'Layer 2 Information','info/sys':'System Information','info/slb':'SLB Information','cfg/sys/mmgmt':'Management Port'};
const AL_ALIAS={c:'cfg',i:'info',s:'stats',o:'oper',b:'boot',m:'maint'};
function alTitle(P){const p=P.map(x=>x.split(' ')[0]).join('/');const last=P.at(-1)||'';const[k,id]=last.split(' ');
 if(id!=null)return({if:`IP Interface ${id}`,gw:`Default gateway ${id}`,vlan:`VLAN ${id}`,real:`Real Server ${id}`,group:`Real Server Group ${id}`,virt:`Virtual Server ${id}`,port:`Port ${id}`,service:`Virtual Server ${P.at(-2)?.split(' ')[1]} ${id} Service`})[k]||last;
 if(p==='cfg/l3/route')return'IP Static Route';return AL_TITLE[p]||k}
function alSync(s){const c=CFG4(s),A=alOf(c);const P=alPorts(c);
 const mem=v=>{const V=A.vlans[v];if(!V)return{};const ps=V.ports==null?(v==='1'?P.filter(p=>!Object.entries(A.vlans).some(([k,x])=>k!=='1'&&x.ports?.includes(p)&&!A.ptag[p])):[]):V.ports;const o={};for(const p of ps)if(c.ports[p])o[p]=!!A.ptag[p];return o};
 const err=[];for(const[id,I]of Object.entries(A.ifs)){const on=I.ena&&I.addr&&I.mask;const L=on&&maskLen(I.mask);const e=vlanIp(s,'al'+id,String(I.vlan||1),mem(String(I.vlan||1)),on&&L!=null?I.addr:null,L);if(e)err.push(`IP interface ${id}: ${e}`)}
 c.routes=c.routes.filter(r=>!r.al);const gw=Object.values(A.gws).find(g=>g.ena&&g.addr);
 if(c.kind==='host'){c.dgw=gw?.addr||''}else{if(gw)c.routes.push({p:'0.0.0.0',l:0,nh:gw.addr,ifn:null,ad:1,al:1});for(const r of A.routes){const l=maskLen(r.m);if(l!=null)c.routes.push({p:n2ip(netOf(r.d,l)),l,nh:r.g,ifn:null,ad:1,al:1})}}
 labChanged(s.labT);return err}
function alDump(c,id){const A=alOf(c),L=['script start "Alteon Application Switch" 4  /**** DO NOT EDIT THIS LINE!',`/* Configuration dump taken ${new Date().toUTCString()}`,'/* Version 33.5.4.0, Base MAC address 00:03:b2:aa:00:01',`/c/sys/ssnmp\n\tname "${c.host}"`];
 if(A.mm.addr)L.push(`/c/sys/mmgmt\n\taddr ${A.mm.addr}\n\tmask ${A.mm.mask||'255.255.255.0'}${A.mm.gw?`\n\tgw ${A.mm.gw}`:''}\n\tena`);
 for(const[p,t]of Object.entries(A.ptag))if(t)L.push(`/c/port ${p}\n\ttag ena`);
 for(const[v,V]of Object.entries(A.vlans)){if(v==='1'&&V.ports==null)continue;L.push(`/c/l2/vlan ${v}\n\tena\n\tname "${V.name||'VLAN '+v}"${V.ports?`\n\tdef ${V.ports.join(' ')}`:''}`)}
 for(const[i,I]of Object.entries(A.ifs))L.push(`/c/l3/if ${i}\n\t${I.ena?'ena':'dis'}\n\tipver v4\n\taddr ${I.addr||'0.0.0.0'}\n\tmask ${I.mask||'255.255.255.0'}\n\tvlan ${I.vlan||1}`);
 for(const[i,g]of Object.entries(A.gws))L.push(`/c/l3/gw ${i}\n\t${g.ena?'ena':'dis'}\n\tipver v4\n\taddr ${g.addr}`);
 if(A.routes.length)L.push('/c/l3/route/ip4\n'+A.routes.map(r=>`\tadd ${r.d} ${r.m} ${r.g}`).join('\n'));
 for(const[i,r]of Object.entries(A.real))L.push(`/c/slb/real ${i}\n\t${r.ena?'ena':'dis'}\n\tipver v4\n\trip ${r.rip||'0.0.0.0'}${r.name?`\n\tname "${r.name}"`:''}`);
 for(const[i,g]of Object.entries(A.group))L.push(`/c/slb/group ${i}\n\tipver v4${g.metric?`\n\tmetric ${g.metric}`:''}${g.health?`\n\thealth ${g.health}`:''}\n${(g.add||[]).map(r=>`\tadd ${r}`).join('\n')}`);
 for(const[i,v]of Object.entries(A.virt)){L.push(`/c/slb/virt ${i}\n\t${v.ena?'ena':'dis'}\n\tipver v4\n\tvip ${v.vip||'0.0.0.0'}`);for(const[p,sv]of Object.entries(v.svc||{}))L.push(`/c/slb/virt ${i}/service ${p} ${sv.proto||'http'}\n\tgroup ${sv.group||1}${sv.rport?`\n\trport ${sv.rport}`:''}`)}
 if(Object.keys(A.real).length||Object.keys(A.virt).length)L.push('/c/slb\n\ton');
 L.push('/\nscript end  /**** DO NOT EDIT THIS LINE!');return L.join('\n')}
vnd6('alteon',{name:'Radware Alteon (메뉴 CLI)',short:'Alteon',os:['Alteon OS'],port:i=>String(i+1),
 promptFn:s=>{const S=S4(s);if(S.ask)return S.ask.q;return`>> ${alTitle(S.P||[])}# `},
 motd:'Alteon Application Switch — 변경 후 apply 로 적용, save 로 플래시 저장 (diff 로 대기 중인 변경 확인)',
 confFn:(t,id)=>alDump(t.lab.cfg[id],id),
 cli:(s,t,c,line)=>{const S=S4(s);S.P=S.P||[];let raw=line.trim();
  if(S.ask){const a=S.ask;S.ask=null;if(/^y(es)?$/i.test(raw))return a.yes();return a.no||''}
  if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return alMenu(S.P)+'\n\n'+labHelp(s).split('\n').map(x=>'  '+x).join('\n');
  const A=alOf(c);const pend=()=>S.pd||(S.pd=alClone(A));const out=[];
  if(raw.startsWith('/')){S.P=[];raw=raw.slice(1)}
  const segs=raw.split('/').map(x=>x.trim()).filter(x=>x!=='');if(!segs.length)return'';
  for(let si=0;si<segs.length;si++){const seg=segs[si];const w=seg.split(/\s+/);let k=w[0].toLowerCase();k=AL_ALIAS[k]&&!S.P.length?AL_ALIAS[k]:k;const path=S.P.map(x=>x.split(' ')[0]).join('/');
   const E=()=>{out.push(`Command not found: "${seg}"   ("help" 로 이 메뉴의 명령 확인)`);return true};
   if(k==='..'||k==='up'){S.P.pop();continue}
   if(k==='exit'||k==='quit'||k==='logout'){if(S.pd&&JSON.stringify(S.pd)!==JSON.stringify(A)){S.ask={q:'Unapplied changes exist. Confirm logout without apply [y/n]: ',yes:()=>{S.pd=null;return'__close__'},no:''};return out.join('\n')}return'__close__'}
   if(k==='apply'){if(!S.pd){out.push('No changes to apply.');continue}c._al=S.pd;S.pd=null;const e=alSync(s);out.push('------------------------------------------------------------------\nApply complete; don\'t forget to "save" updated configuration.'+(e.length?'\n'+e.map(x=>'Error: '+x).join('\n'):''));continue}
   if(k==='revert'){S.pd=null;out.push('Configuration reverted.');continue}
   if(k==='diff'){if(!S.pd){out.push('No pending changes.');continue}const a=alDump(Object.assign({},c,{_al:A}),s.node.id).split('\n'),b=alDump(Object.assign({},c,{_al:S.pd}),s.node.id).split('\n');out.push(b.filter(x=>!a.includes(x)).join('\n')||'(변경 없음)');continue}
   if(k==='save'){if(S.pd){S.ask={q:'Confirm saving without first applying changes [y/n]: ',yes:()=>'Request will first copy the FLASH "active" config to "backup",\nthen overlay FLASH "active" with new config.\nNew config successfully saved to FLASH.',no:''};return out.join('\n')}S.ask={q:'Request will first copy the FLASH "active" config to "backup",\nthen overlay FLASH "active" with new config.\nConfirm saving to FLASH [y/n]: ',yes:()=>'New config successfully saved to FLASH.',no:''};return out.join('\n')}
   if(k==='ping'){out.push(pingAny(s,t,c,w[1]));continue}if(k==='traceroute'){out.push(traceAny(s,t,c,w[1]));continue}
   if(k==='lines'||k==='verbose'||k==='pwd'){if(k==='pwd')out.push('/'+S.P.map(x=>x.replace(' ',' ')).join('/'));continue}
   if(k==='dump'&&path==='cfg'){out.push(alDump(c,s.node.id));continue}
   if(k==='cur'){out.push(alCur(S.P,S.pd||A,c,s));continue}
   /* 메뉴 이동 */
   const subs={'':['cfg','info','stats','oper','boot','maint'],cfg:['l2','l3','slb','sys','port'],info:['l2','l3','sys','slb','link'],'cfg/l2':['vlan'],'cfg/l3':['if','gw','route'],'cfg/slb':['real','group','virt'],'cfg/sys':['mmgmt'],'info/l3':['ip','route','arp'],'info/l2':['vlan'],'info/sys':['general'],'info/slb':['dump'],'cfg/l3/route':['ip4'],'cfg/slb/virt':['service']};
   const needId=['if','gw','vlan','real','group','virt','port','service'];
   const ok=subs[path]||[];
   if(ok.includes(k)||(path==='cfg'&&k==='port')){if(needId.includes(k)){if(!w[1]){out.push(`Enter ${k} number: (예: ${k} 1)`);continue}S.P.push(k+' '+w[1]);if(k==='service'){const vid=S.P.at(-2).split(' ')[1],V=pend().virt[vid]||(pend().virt[vid]={ena:false,svc:{}});V.svc=V.svc||{};V.svc[w[1]]=V.svc[w[1]]||{proto:w[2]||'http',group:1}}}
    else S.P.push(k);
    /* 정보 메뉴의 잎 명령은 바로 출력 */
    const p2=S.P.map(x=>x.split(' ')[0]).join('/');const info=alInfo(p2,s,c);if(info!=null){out.push(info);S.P.pop()}
    continue}
   /* 잎 명령 */
   if(alLeaf(S,pend,w,k,s,c,out))continue;
   E()}
  return out.filter(x=>x!=='').join('\n')},
 words:['cfg','info','stats','oper','boot','maint','l2','l3','slb','sys','port','vlan','if','gw','route','real','group','virt','service','addr','mask','ena','dis','del','add','rem','def','rip','vip','metric','health','tag','apply','save','diff','revert','cur','dump','ping','traceroute','exit'],
 help:'Alteon 메뉴 CLI (경로를 / 로 이어서 한 줄로도 입력 가능)\n  /c/l3/if 1 → addr 10.0.0.1 → mask 255.255.255.0 → vlan 1 → ena\n  /c/l3/gw 1/addr 10.0.0.254/ena   ·   /c/l3/route/ip4/add 172.16.0.0 255.255.0.0 10.0.0.2\n  /c/l2/vlan 10/ena/def 2 3   ·   /c/port 2/tag ena (태그 포트)\n  /c/slb/real 1/ena/rip 10.1.1.11   ·   /c/slb/group 1/add 1/metric leastconns   ·   /c/slb/virt 1/ena/vip 10.0.0.100/service 80 http/group 1\n  apply · save · diff · revert · cur · /c/dump · /i/l3/ip · /i/sys/general · /i/link · ping · traceroute · .. (위로) · / (처음으로) · exit'});
function alMenu(P){const path=P.map(x=>x.split(' ')[0]).join('/');const M={'':'[Main Menu]\n     info     - Information Menu\n     stats    - Statistics Menu\n     cfg      - Configuration Menu\n     oper     - Operations Command Menu\n     boot     - Boot Options Menu\n     maint    - Maintenance Menu\n     diff     - Show pending config changes\n     apply    - Apply pending config changes\n     save     - Save updated config to FLASH\n     revert   - Revert pending or applied changes\n     exit     - Exit [global command, always available]',
 cfg:'[Configuration Menu]\n     sys      - System-wide Parameter Menu\n     port     - Port Menu\n     l2       - Layer 2 Menu\n     l3       - Layer 3 Menu\n     slb      - Server Load Balancing Menu\n     dump     - Dump current configuration to script file',
 'cfg/l3':'[Layer 3 Menu]\n     if       - Interface Menu\n     gw       - Default Gateway Menu\n     route    - Static Route Menu\n     cur      - Display current IP configuration','cfg/l3/if':'[IP Interface Menu]\n     addr     - Set IP address\n     mask     - Set subnet mask\n     vlan     - Set VLAN number\n     ena      - Enable IP interface\n     dis      - Disable IP interface\n     del      - Delete IP interface\n     cur      - Display current interface configuration',
 'cfg/l3/gw':'[Default gateway Menu]\n     addr     - Set IP address\n     ena      - Enable default gateway\n     dis      - Disable default gateway\n     del      - Delete default gateway\n     cur      - Display current default gateway configuration','cfg/l3/route':'[IP Static Route Menu]\n     ip4      - IPv4 Static Route Menu','cfg/l3/route/ip4':'[IP4 Static Route Menu]\n     add      - Add static route\n     rem      - Remove static route\n     cur      - Display current static routes',
 'cfg/l2':'[Layer 2 Menu]\n     vlan     - VLAN Menu','cfg/l2/vlan':'[VLAN Menu]\n     name     - Set VLAN name\n     add      - Add port to VLAN\n     rem      - Remove port from VLAN\n     def      - Define VLAN as list of ports\n     ena      - Enable VLAN\n     dis      - Disable VLAN\n     del      - Delete VLAN\n     cur      - Display current VLAN configuration','cfg/port':'[Port Menu]\n     tag      - Enable/disable VLAN tagging\n     ena      - Enable port\n     dis      - Disable port\n     cur      - Display current port configuration',
 'cfg/slb':'[Server Load Balancing Menu]\n     real     - Real Server Menu\n     group    - Real Server Group Menu\n     virt     - Virtual Server Menu\n     on       - Globally turn Server Load Balancing ON\n     off      - Globally turn Server Load Balancing OFF\n     cur      - Display current SLB configuration','cfg/slb/real':'[Real Server Menu]\n     rip      - Set real server IP address\n     name     - Set real server name\n     ena      - Enable real server\n     dis      - Disable real server\n     del      - Delete real server\n     cur      - Display current real server configuration',
 'cfg/slb/group':'[Real Server Group Menu]\n     add      - Add real server\n     rem      - Remove real server\n     metric   - Set metric used to select next server in group\n     health   - Set health check type\n     del      - Delete real server group\n     cur      - Display current group configuration','cfg/slb/virt':'[Virtual Server Menu]\n     service  - Virtual Service Menu\n     vip      - Set IP addr of virtual server\n     ena      - Enable virtual server\n     dis      - Disable virtual server\n     del      - Delete virtual server\n     cur      - Display current virtual configuration','cfg/slb/virt/service':'[Virtual Service Menu]\n     group    - Set real server group number\n     rport    - Set real server port\n     cur      - Display current virtual service configuration',
 info:'[Information Menu]\n     sys      - System Information Menu\n     l2       - Layer 2 Information Menu\n     l3       - Layer 3 Information Menu\n     slb      - SLB Information Menu\n     link     - Show link status','cfg/sys':'[System Menu]\n     mmgmt    - Management Port Menu','cfg/sys/mmgmt':'[Management Port Menu]\n     addr     - Set management port IP address\n     mask     - Set management port subnet mask\n     gw       - Set default gateway address\n     ena      - Enable management port\n     dis      - Disable management port\n     cur      - Display current management port configuration'};
 return M[path]||M['']}
function alCur(P,A,c,s){const path=P.map(x=>x.split(' ')[0]).join('/'),id=P.at(-1)?.split(' ')[1];
 if(path==='cfg/l3/if'){const I=A.ifs[id]||{};return`Current IP Interface ${id}:\n  ${I.ena?'enabled':'disabled'}, v4, addr ${I.addr||'0.0.0.0'}, mask ${I.mask||'0.0.0.0'}, vlan ${I.vlan||1}`}
 if(path==='cfg/l3/gw'){const g=A.gws[id]||{};return`Current default gateway ${id}:\n  ${g.ena?'enabled':'disabled'}, v4, addr ${g.addr||'0.0.0.0'}`}
 if(path==='cfg/l3/route'||path==='cfg/l3/route/ip4')return'Current IP4 static routes:\n      Destination         Mask            Gateway           If\n    --------------- --------------- --------------- ----\n'+A.routes.map(r=>`    ${r.d.padEnd(16)}${r.m.padEnd(16)}${r.g.padEnd(16)}`).join('\n');
 if(path==='cfg/l2/vlan'){const V=A.vlans[id]||{};return`Current VLAN ${id}:\n  ${V.ena?'enabled':'disabled'}, name "${V.name||'VLAN '+id}"\n  ports ${(V.ports==null?alPorts(c):V.ports).join(' ')||'empty'}`}
 if(path==='cfg/slb/real'){const r=A.real[id]||{};return`${id}: ${r.rip||'0.0.0.0'}, ${r.name||''}, ${r.ena?'enabled':'disabled'}`}
 if(path==='cfg/slb/group'){const g=A.group[id]||{};return`${id}: ${g.metric||'leastconns'}, health ${g.health||'icmp'}\n    real servers: ${(g.add||[]).join(', ')||'empty'}`}
 if(path==='cfg/slb/virt'){const v=A.virt[id]||{};return`${id}: IP4 ${v.vip||'0.0.0.0'}, ${v.ena?'enabled':'disabled'}\n${Object.entries(v.svc||{}).map(([p,x])=>`    ${x.proto||'http'}: rport ${x.rport||p}, group ${x.group||1}`).join('\n')}`}
 if(path==='cfg/l3'||path==='cfg')return alDump(Object.assign({},c,{_al:A}),s.node.id);
 return alDump(Object.assign({},c,{_al:A}),s.node.id)}
function alInfo(p,s,c){
 if(p==='info/l3/ip'){const A=alOf(c);return'IP information:\n  AS number 0\n\nInterface information:\n'+Object.entries(A.ifs).map(([i,I])=>`  ${String(i).padStart(3)}: IP4 ${String(I.addr||'0.0.0.0').padEnd(16)}${String(I.mask||'').padEnd(16)}${n2ip(netOf(I.addr||'0.0.0.0',maskLen(I.mask||'255.255.255.0')??24)|(~lenMask(maskLen(I.mask||'255.255.255.0')??24)>>>0)>>>0).padEnd(16)}vlan ${I.vlan||1}, ${I.ena?'up':'DOWN'}`).join('\n')+'\n\nDefault gateway information: metric strict\n'+Object.entries(A.gws).map(([i,g])=>`  ${i}: ${g.addr.padEnd(16)}vlan any        ${g.ena?'up':'DOWN'}`).join('\n')}
 if(p==='info/l3/route'){const R=ribOf(s);return'Status code: * - best\n      Destination         Mask            Gateway           Type      Tag    Metr If\n    --------------- --------------- --------------- --------- --------- ---- --\n'+R.map(e=>`  * ${e.p.padEnd(16)}${maskOf(e.l).padEnd(16)}${(e.nhs[0]?.ip||e.p).padEnd(16)}${(e.src==='C'?'direct':'indirect').padEnd(10)}${(e.src==='C'?'fixed':'static').padEnd(10)}`).join('\n')}
 if(p==='info/l3/arp')return iosShow(s,'show arp');
 if(p==='info/sys/general')return`System Information at ${new Date().toTimeString().slice(0,8)}, ${new Date().toDateString()}\nAlteon Application Switch ${s.node.model||''}\nSwitch is up 0 days, 1 hour, 12 minutes and 5 seconds.\nLast boot: power cycle\nMAC address: 00:03:b2:aa:00:01    IP (If 1) address: ${alOf(c).ifs[1]?.addr||'0.0.0.0'}\nSoftware Version 33.5.4.0 (FLASH image1), active configuration.\n(FabricOps 랩 모델 — 실제 OS 아님)`;
 if(p==='info/link'){return'------------------------------------------------------------------\nPort   Speed    Duplex     Flow Ctrl      Link\n----   -----   --------  --TX-----RX--   ------\n'+portsInfo(s).map(x=>`${x.name.padEnd(7)}1000     full      no     no       ${x.up?'up':'down'}`).join('\n')}
 if(p==='info/l2/vlan'){const A=alOf(c);return'VLAN                Name                Status  Ports\n----  --------------------------------  ------  ------------------------\n'+Object.entries(A.vlans).map(([v,V])=>`${v.padEnd(6)}${(V.name||'VLAN '+v).padEnd(34)}${V.ena?'ena':'dis'}     ${(V.ports==null?alPorts(c):V.ports).join(' ')}`).join('\n')}
 if(p==='info/slb/dump'){const A=alOf(c);return Object.entries(A.virt).map(([i,v])=>`${i}: IP4 ${v.vip}, ${v.ena?'enabled':'disabled'}\n`+Object.entries(v.svc||{}).map(([pt,sv])=>`    ${sv.proto||'http'}: rport ${sv.rport||pt}, group ${sv.group}, health ${(A.group[sv.group]?.health)||'tcp'}\n`+((A.group[sv.group]?.add)||[]).map(r=>`        ${r}: ${A.real[r]?.rip||'?'}, ${A.real[r]?.ena?'UP':'DISABLED'}`).join('\n')).join('\n')).join('\n')||'(가상 서버 없음)'}
 return null}
function alLeaf(S,pend,w,k,s,c,out){const path=S.P.map(x=>x.split(' ')[0]).join('/'),id=S.P.at(-1)?.split(' ')[1],v=w[1];const D=()=>pend();
 const IPE=x=>{if(ip2n(x)==null){out.push(`Invalid IP address: ${x||''}`);return true}return false};
 if(path==='cfg/l3/if'){const I=D().ifs[id]||(D().ifs[id]={ena:false,vlan:1});
  if(k==='addr'){if(IPE(v))return true;I.addr=v;out.push(`Current IP address:     0.0.0.0\nNew pending IP address: ${v}`);return true}
  if(k==='mask'){if(maskLen(v)==null){out.push(`Invalid subnet mask: ${v||''}`);return true}I.mask=v;out.push(`New pending subnet mask: ${v}`);return true}
  if(k==='vlan'){if(!/^\d+$/.test(v||'')){out.push('Invalid VLAN number');return true}I.vlan=+v;if(!D().vlans[v])out.push(`Warning: VLAN ${v} is not configured (/c/l2/vlan ${v})`);return true}
  if(k==='ena'){I.ena=true;out.push(`Current status: disabled\nNew status:     enabled`);return true}if(k==='dis'){I.ena=false;return true}if(k==='del'){delete D().ifs[id];S.P.pop();out.push(`IP Interface ${id} deleted.`);return true}if(k==='ipver')return true}
 if(path==='cfg/l3/gw'){const g=D().gws[id]||(D().gws[id]={ena:false,addr:'0.0.0.0'});if(k==='addr'){if(IPE(v))return true;g.addr=v;out.push(`New pending default gateway ${id}: ${v}`);return true}if(k==='ena'){g.ena=true;return true}if(k==='dis'){g.ena=false;return true}if(k==='del'){delete D().gws[id];S.P.pop();return true}if(k==='ipver')return true}
 if(path==='cfg/l3/route/ip4'||path==='cfg/l3/route'){if(k==='add'){const[d,m,g]=w.slice(1);if(IPE(d)||IPE(g))return true;if(maskLen(m)==null){out.push('Invalid mask');return true}D().routes.push({d,m,g});return true}
  if(k==='rem'){const[d,m]=w.slice(1);const R=D().routes;const i=R.findIndex(r=>r.d===d&&(!m||r.m===m));if(i<0){out.push('Route not found');return true}R.splice(i,1);return true}}
 if(path==='cfg/l2/vlan'){const V=D().vlans[id]||(D().vlans[id]={name:'VLAN '+id,ports:[],ena:false});const P=alPorts(c);const chk=ps=>{const bad=ps.filter(p=>!P.includes(p));if(bad.length){out.push(`Port ${bad.join(',')} : 케이블이 연결된 포트가 아닙니다 (연결된 포트: ${P.join(' ')||'없음'})`);return true}return false};
  const mat=()=>{if(V.ports==null)V.ports=P.filter(p=>!Object.entries(D().vlans).some(([x,y])=>x!==id&&y.ports?.includes(p)))};
  if(k==='name'){V.name=w.slice(1).join(' ').replace(/"/g,'');return true}
  if(k==='add'){if(chk(w.slice(1)))return true;mat();for(const p of w.slice(1)){if(!V.ports.includes(p))V.ports.push(p);if(!D().ptag[p])for(const[x,y]of Object.entries(D().vlans))if(x!==id){if(y.ports==null&&x==='1')y.ports=P.filter(q=>q!==p&&!Object.entries(D().vlans).some(([z,u])=>z!=='1'&&u.ports?.includes(q)));else if(y.ports)y.ports=y.ports.filter(q=>q!==p)}}out.push(D().ptag[w[1]]?'':`Port ${w.slice(1).join(' ')} is an UNTAGGED port and its current PVID is 1.\nConfirm changing PVID from 1 to ${id} : (자동 확인)`);return true}
  if(k==='rem'){mat();V.ports=V.ports.filter(p=>!w.slice(1).includes(p));return true}
  if(k==='def'){if(chk(w.slice(1)))return true;V.ports=w.slice(1);for(const p of V.ports)if(!D().ptag[p])for(const[x,y]of Object.entries(D().vlans))if(x!==id){if(y.ports==null&&x==='1')y.ports=P.filter(q=>!V.ports.includes(q));else if(y.ports)y.ports=y.ports.filter(q=>q!==p)}return true}
  if(k==='ena'){V.ena=true;return true}if(k==='dis'){V.ena=false;return true}if(k==='del'){if(id==='1'){out.push('VLAN 1 cannot be deleted.');return true}delete D().vlans[id];S.P.pop();return true}}
 if(path==='cfg/port'){if(k==='tag'){D().ptag[id]=/^(ena|e)$/i.test(v||'');out.push(`Current VLAN tag support: disabled\nNew VLAN tag support:     ${D().ptag[id]?'enabled':'disabled'}`);return true}if(k==='ena'||k==='dis'){const p=c.ports[id];if(p){p.shut=k==='dis';labChanged(s.labT)}return true}if(k==='pvid'){return true}}
 if(path==='cfg/sys/mmgmt'){const M=D().mm;if(k==='addr'){if(IPE(v))return true;M.addr=v;return true}if(k==='mask'){M.mask=v;return true}if(k==='gw'){M.gw=v;return true}if(k==='ena'||k==='dis'){M.ena=k==='ena';return true}}
 if(path==='cfg/slb/real'){const r=D().real[id]||(D().real[id]={ena:false});if(k==='rip'){if(IPE(v))return true;r.rip=v;return true}if(k==='name'){r.name=w.slice(1).join(' ').replace(/"/g,'');return true}if(k==='ena'){r.ena=true;return true}if(k==='dis'){r.ena=false;return true}if(k==='del'){delete D().real[id];S.P.pop();return true}if(k==='ipver'||k==='weight'||k==='maxcon')return true}
 if(path==='cfg/slb/group'){const g=D().group[id]||(D().group[id]={add:[]});if(k==='add'){if(!D().real[v]){out.push(`Real server ${v} is not defined.`);return true}if(!g.add.includes(v))g.add.push(v);return true}if(k==='rem'){g.add=g.add.filter(x=>x!==v);return true}if(k==='metric'){g.metric=v;return true}if(k==='health'){g.health=v;return true}if(k==='del'){delete D().group[id];S.P.pop();return true}if(k==='ipver')return true}
 if(path==='cfg/slb/virt'){const V=D().virt[id]||(D().virt[id]={ena:false,svc:{}});if(k==='vip'){if(IPE(v))return true;V.vip=v;return true}if(k==='ena'){V.ena=true;return true}if(k==='dis'){V.ena=false;return true}if(k==='del'){delete D().virt[id];S.P.pop();return true}if(k==='ipver')return true}
 if(path==='cfg/slb/virt/service'){const vid=S.P.at(-2).split(' ')[1],sv=D().virt[vid].svc[id];if(k==='group'){if(!D().group[v]){out.push(`Group ${v} is not defined.`);return true}sv.group=v;return true}if(k==='rport'){sv.rport=v;return true}}
 if(path==='cfg/slb'&&(k==='on'||k==='off'))return true;
 return false}

/* ======================= Radware DefensePro ======================= */
vnd6('defensepro',{name:'Radware DefensePro',short:'DefensePro',os:['DefensePro'],port:i=>i===0?'MNG-1':i===1?'MNG-2':String(i-1),
 promptFn:s=>`${host4(s)}# `,
 confFn:(t,id)=>{const c=t.lab.cfg[id],X=X6(c);return(X.dpIf||[]).map(x=>`net ip-interface create ${x.ip} ${x.mask} ${x.port}`).concat((X.dpRt||[]).map(r=>`net route table create ${r.d} ${r.m} ${r.g} -i ${r.i}`)).join('\n')||'(구성 없음)'},
 cli:(s,t,c,line)=>{const raw=line.trim();if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return labHelp(s);const X=X6(c);X.dpIf=X.dpIf||[];X.dpRt=X.dpRt||[];const w=raw.split(/\s+/);let m;
  if(/^(exit|logout|quit)$/i.test(raw))return'__close__';
  if(m=raw.match(/^net ip-interface (create|add|set) (\S+) (\S+) (\S+)/i)){const L=maskLen(m[3]);if(ip2n(m[2])==null||L==null)return'Error: Invalid IP address or mask';const pn=Object.keys(c.ports).find(p=>p.toLowerCase()===m[4].toLowerCase());if(!pn)return`Error: Interface ${m[4]} does not exist or is not connected (연결된 포트: ${Object.keys(c.ports).join(', ')||'없음'})`;
   X.dpIf=X.dpIf.filter(x=>x.port!==pn);X.dpIf.push({ip:m[2],mask:m[3],port:pn});const e=ipOnPort(s,pn,m[2],L);return e?'Error: '+e:''}
  if(m=raw.match(/^net ip-interface (delete|del) (\S+)/i)){const x=X.dpIf.find(y=>y.ip===m[2]);if(!x)return'Error: Entry not found';X.dpIf=X.dpIf.filter(y=>y!==x);run4(s,[`interface ${x.port}`,'no ip address']);return''}
  if(/^net ip-interface( get)?$/i.test(raw))return'IP Address       Network Mask     If Num  Fwd Broadcast  Broadcast Type  VLAN Tag\n'+X.dpIf.map(x=>`${x.ip.padEnd(17)}${x.mask.padEnd(17)}${x.port.padEnd(8)}enable         one-fill        0`).join('\n');
  if(m=raw.match(/^net route table (create|add) (\S+) (\S+) (\S+)(?: -i (\S+))?/i)){if(maskLen(m[3])==null||ip2n(m[4])==null)return'Error: Invalid parameter';X.dpRt.push({d:m[2],m:m[3],g:m[4],i:m[5]||X.dpIf[0]?.port||''});return routeAny(s,m[2],m[3],m[4])?'Error: route':''}
  if(m=raw.match(/^net route table (delete|del) (\S+) (\S+) (\S+)/i)){X.dpRt=X.dpRt.filter(r=>!(r.d===m[2]&&r.m===m[3]));routeAny(s,m[2],m[3],m[4],true);return''}
  if(/^net route table$/i.test(raw)){const R=ribOf(s);return'Destination      Network Mask     Next Hop         If Num  Type\n'+R.map(e=>`${e.p.padEnd(17)}${maskOf(e.l).padEnd(17)}${(e.nhs[0]?.ip||'0.0.0.0').padEnd(17)}${(e.nhs[0]?.ifn||'').padEnd(8)}${e.src==='C'?'local':'remote'}`).join('\n')}
  if(/^system (version|software)$/i.test(raw)||/^system device-information$/i.test(raw))return`Product Name: ${s.node.model||'DefensePro'}\nSoftware Version: 8.32.0.0\nBuild: 38\n(FabricOps 랩 모델 — 실제 OS 아님)`;
  if(m=raw.match(/^manage terminal prompt set (\S+)$/i)){c.host=qv(m[1]);labChanged(t);return''}
  if(/^net (physical-interface|port)( get)?$/i.test(raw))return'Port    Speed  Duplex  Auto-Neg  Status\n'+portsInfo(s).map(x=>`${x.name.padEnd(8)}1000   full    on        ${x.up?'up':'down'}`).join('\n');
  if(w[0].toLowerCase()==='ping')return pingAny(s,t,c,w.at(-1));if(w[0].toLowerCase()==='traceroute')return traceAny(s,t,c,w.at(-1));
  if(/^(dp|classes|system|manage|services|security|net)\b/i.test(raw))return'(랩 모델: 이 명령은 저장만 하고 동작은 계산하지 않습니다)';
  return`Unknown command: ${w[0]}. Type help for list of commands.`},
 words:['net','ip-interface','create','delete','route','table','system','version','device-information','manage','terminal','prompt','set','physical-interface','ping','traceroute','exit'],
 help:'DefensePro: net ip-interface create 10.0.0.5 255.255.255.0 MNG-1 · net ip-interface · net ip-interface delete 10.0.0.5\n  net route table create 0.0.0.0 0.0.0.0 10.0.0.1 -i MNG-1 · net route table · net physical-interface · system version · manage terminal prompt set DP1 · ping · exit\n  (DefensePro는 인라인 L2 장비라 IP는 관리용입니다)'});

/* ======================= DASAN NOS (bridge 방식) ======================= */
vnd6('dasan',{name:'DASAN NOS',short:'DASAN',os:['DASAN NOS'],port:i=>String(i+1),
 promptFn:s=>{const S=S4(s),h=host4(s);if(S.m==='br')return`${h}(bridge)# `;if(S.m==='if')return`${h}(config-if[${S.ifn}])# `;if(S.m==='cfg')return`${h}(config)# `;return S.en?`${h}# `:`${h}> `},
 confFn:(t,id)=>{const c=t.lab.cfg[id],X=X6(c),L=['!',`hostname ${c.host}`,'!','bridge'];for(const v of Object.keys(c.vlans).filter(v=>v!=='1'))L.push(` vlan create ${v}`);
  for(const[p,P]of Object.entries(c.ports)){if(P.mode==='trunk')L.push(` vlan add ${P.allowed==='all'?'1-4094':P.allowed} ${p} tagged`);else if(P.vlan&&P.vlan!==1)L.push(` vlan add ${P.vlan} ${p} untagged`,` vlan pvid ${p} ${P.vlan}`)}
  L.push('!');for(const[v,x]of Object.entries(c.svis||{}))if(x.ip)L.push(`interface ${v}`,` ip address ${x.ip}/${x.len}`,` no shutdown`,'!');for(const r of c.routes)L.push(`ip route ${r.p}/${r.l} ${r.nh}`);if(c.dgw)L.push(`ip default-gateway ${c.dgw}`);return L.join('\n')},
 cli:(s,t,c,line)=>{const S=S4(s);let raw=line.trim();if(!raw)return'';if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);const w=raw.split(/\s+/),k=w[0].toLowerCase();let m;const E=()=>`% Invalid input detected. (${raw})`;
  if(/^(do )?show (running-config|run)$/i.test(raw))return cfgTextOf(t,s.node.id);
  if(/^(do )?show vlan$/i.test(raw)){const V=['1',...Object.keys(c.vlans).filter(v=>v!=='1')];return'u: untagged port, t: tagged port\n-------------------------------------------\n VLAN  PORTS\n-------------------------------------------\n'+V.map(v=>` ${v.padEnd(5)} `+Object.entries(c.ports).map(([p,P])=>P.mode==='trunk'&&(P.allowed==='all'||vlist(P.allowed).includes(+v))?p+'t':(P.mode!=='trunk'&&String(P.vlan||1)===v)?p+'u':'').filter(Boolean).join(',')).join('\n')}
  if(/^(do )?show (ip interface brief|interface brief|ip int brief)$/i.test(raw))return iosShow(s,'show ip interface brief');
  if(/^(do )?show ip route$/i.test(raw))return iosShow(s,'show ip route');if(/^(do )?show version$/i.test(raw))return`DASAN NOS ${s.node.model||''}\nSoftware version : 5.08 #1520\n(FabricOps 랩 모델 — 실제 OS 아님)`;
  if(k==='ping')return pingAny(s,t,c,w.at(-1));if(k==='traceroute')return traceAny(s,t,c,w.at(-1));
  if(/^(write memory|wr|write)$/i.test(raw))return'[OK]';
  if(k==='end'){S.m=null;return''}
  if(k==='exit'){if(S.m==='if'||S.m==='br'){S.m='cfg';return''}if(S.m==='cfg'){S.m=null;return''}return'__close__'}
  if(!S.m){if(k==='enable'){S.en=true;return''}if(/^conf(igure)?( t(erminal)?)?$/i.test(raw)){S.en=true;S.m='cfg';return''}return E()}
  if(S.m==='cfg'){if(k==='bridge'){S.m='br';return''}if(k==='hostname'){c.host=w[1];labChanged(t);return''}
   if(m=raw.match(/^interface (?:br)?(\d+)$/i)){S.ifn=m[1];S.m='if';run4(s,[`vlan ${m[1]}`]);return''}
   if(m=raw.match(/^ip route (\S+)\/(\d+) (\S+)$/i))return routeAny(s,m[1],maskOf(+m[2]),m[3]);if(m=raw.match(/^ip route (\S+) (\S+) (\S+)$/i))return routeAny(s,m[1],m[2],m[3]);
   if(m=raw.match(/^(no )?ip default-gateway (\S+)$/i)){const e=gwAny(s,m[2],!!m[1]);if(!e)c.dgw=m[1]?'':m[2];return e}
   if(/^(service|snmp|ntp|logging|username|flow|policy|ip dhcp)\b/i.test(raw))return'';return E()}
  if(S.m==='br'){if(m=raw.match(/^vlan create (\S+)$/i)){for(const v of vlist(m[1].replace(/^br/i,'')))run4(s,[`vlan ${v}`]);return''}
   if(m=raw.match(/^vlan add (\S+) (\S+) (tagged|untagged)$/i)){const vs=vlist(m[1].replace(/^br/i,'')),ps=String(m[2]).split(',').flatMap(x=>{const[a,b]=x.split('-');return b?Array.from({length:+b-+a+1},(_,i)=>String(+a+i)):[x]});const bad=ps.filter(p=>!c.ports[p]);if(bad.length===ps.length)return`% port ${m[2]} 은(는) 케이블이 연결된 포트가 아닙니다 (연결된 포트: ${Object.keys(c.ports).join(',')||'없음'})`;
    const G=[];for(const p of ps.filter(p=>c.ports[p])){const P=c.ports[p];if(m[3].toLowerCase()==='untagged'&&P.mode!=='trunk')G.push([`interface ${p}`,'switchport mode access',`switchport access vlan ${vs[0]}`]);else{const cur=P.mode==='trunk'&&P.allowed!=='all'?vlist(P.allowed):[];const al=[...new Set([...cur,...vs])].sort((a,b)=>a-b).join(',');G.push([`interface ${p}`,'switchport mode trunk',`switchport trunk allowed vlan ${al}`,...(P.mode!=='trunk'&&P.vlan&&P.vlan!==1?[`switchport trunk native vlan ${P.vlan}`]:[])])}}
    return ERR4(iosRun(s,G))}
   if(m=raw.match(/^vlan del (\S+) (\S+)$/i)){const vs=vlist(m[1]);for(const p of m[2].split(','))if(c.ports[p]){const P=c.ports[p];if(P.mode==='trunk'){const al=(P.allowed==='all'?[]:vlist(P.allowed)).filter(v=>!vs.includes(v));run4(s,[`interface ${p}`,`switchport trunk allowed vlan ${al.join(',')||'none'}`])}else if(vs.includes(P.vlan||1))run4(s,[`interface ${p}`,'switchport access vlan 1'])}return''}
   if(m=raw.match(/^vlan pvid (\S+) (\d+)$/i)){for(const p of m[1].split(','))if(c.ports[p]){const P=c.ports[p];run4(s,P.mode==='trunk'?[`interface ${p}`,`switchport trunk native vlan ${m[2]}`]:[`interface ${p}`,'switchport mode access',`switchport access vlan ${m[2]}`])}return''}
   if(/^(vlan description|lacp|stp|mstp|vlan dot1q-tunnel|port)\b/i.test(raw))return'';return E()}
  if(S.m==='if'){if(m=raw.match(/^ip address (\S+)(?: (\S+))?$/i)){const x=ipLen(m[1],m[2]);if(!x)return'% Invalid address';return ERR4(run4(s,[`interface Vlan${S.ifn}`,`ip address ${x.ip} ${maskOf(x.len)}`]))}
   if(/^no shutdown$/i.test(raw))return ERR4(run4(s,[`interface Vlan${S.ifn}`,'no shutdown']));if(/^shutdown$/i.test(raw))return ERR4(run4(s,[`interface Vlan${S.ifn}`,'shutdown']));if(/^(description|mtu|ip dhcp)/i.test(raw))return'';return E()}
  return E()},
 words:['enable','configure','terminal','bridge','vlan','create','add','del','pvid','tagged','untagged','interface','ip','address','route','default-gateway','no','shutdown','show','running-config','vlan','write','memory','exit','end'],
 help:'DASAN NOS: enable · configure terminal · bridge → vlan create 10 → vlan add 10 1-4 untagged → vlan add 10 24 tagged → vlan pvid 1 10 → exit\n  interface 10 (또는 interface br10) → ip address 10.0.10.1/24 → no shutdown → exit · ip route 0.0.0.0/0 10.0.0.1 · ip default-gateway 10.0.0.1\n  show vlan · show ip interface brief · show ip route · show running-config · write memory'});

/* ======================= Piolink PLOS (PAS-K · WEBFRONT-K) ======================= */
const plOf=c=>c._pl||(c._pl={vlans:{default:{vid:1,ports:null}},ifs:{},gw:[],nets:[],real:{},slb:{},hc:{}});
function plMembers(c,name){const L=plOf(c),V=L.vlans[name];if(!V)return{};const P=Object.keys(c.ports);if(V.ports==null){const used=new Set(Object.entries(L.vlans).filter(([n,x])=>n!==name&&x.ports).flatMap(([,x])=>Object.entries(x.ports).filter(([,t])=>!t).map(([p])=>p)));const o={};for(const p of P)if(!used.has(p))o[p]=false;return o}return V.ports}
function plSync(s){const c=CFG4(s),L=plOf(c),err=[];for(const[n,I]of Object.entries(L.ifs)){const V=L.vlans[n];if(!V){err.push(`VLAN ${n} 이(가) 없습니다`);continue}const e=vlanIp(s,'pl'+n,String(V.vid),plMembers(c,n),I.up!==false&&I.ip?I.ip:null,I.len);if(e)err.push(e)}
 c.routes=c.routes.filter(r=>!r.pl);for(const g of L.gw)c.routes.push({p:'0.0.0.0',l:0,nh:g,ifn:null,ad:1,pl:1});for(const r of L.nets){const x=cidr(r.d);if(x)c.routes.push({p:n2ip(netOf(x.ip,x.len)),l:x.len,nh:r.g||null,ifn:null,ad:1,pl:1})}labChanged(s.labT);return err}
const plCli=(prod)=>(s,t,c,line)=>{const S=S4(s);const raw=line.trim();if(!raw)return'';if(raw==='?'||/^help$/i.test(raw)||/\s\?$/.test(raw))return labHelp(s);const L=plOf(c);const w=raw.split(/\s+/),k=w[0].toLowerCase();let m;
 const E=()=>`% Unknown command or invalid input: ${raw}`;const sync=()=>{const e=plSync(s);return e.length?e.map(x=>'% '+x).join('\n'):''};
 if(k==='quit'||k==='logout')return'__close__';
 if(k==='exit'||k==='end'){if(S.sub&&k==='exit'){S.sub=null;return''}if(S.sub){S.sub=null}if(S.m==='cfg'){S.m=null;return''}return k==='exit'?'__close__':''}
 if(/^show /i.test(raw)){const r=raw.slice(5).trim().toLowerCase();
  if(r==='system')return`System Name     : ${host4(s)}\nModel           : ${s.node.model||prod}\nPLOS Version    : ${prod==='PAS-K'?'2.2.6.3':'4.0.5.1'}\nPLOS File       : plos-${prod.toLowerCase()}-latest.bin\nUptime          : 0 days 01:12:05\n(FabricOps 랩 모델 — 실제 OS 아님)`;
  if(r==='vlan')return'Name             VID   Ports\n---------------- ----  ----------------------------------\n'+Object.entries(L.vlans).map(([n,V])=>`${n.padEnd(17)}${String(V.vid).padEnd(6)}${Object.entries(plMembers(c,n)).map(([p,t])=>p+(t?'(t)':'(u)')).join(', ')}`).join('\n');
  if(/^interface( \S+)?$/.test(r)){const nm=w[2];return Object.entries(L.ifs).filter(([n])=>!nm||n===nm).map(([n,I])=>`Interface ${n}\n  status    : ${I.up===false?'down':'up'}\n  ip        : ${I.ip?I.ip+'/'+I.len:'-'}\n  vlan id   : ${L.vlans[n]?.vid??'-'}`).join('\n\n')||'(설정된 인터페이스 없음)'}
  if(/^route/.test(r)){const R=ribOf(s);return'Destination        Gateway          Interface\n------------------ ---------------- ----------\n'+R.map(e=>`${(e.p+'/'+e.l).padEnd(19)}${(e.nhs[0]?.ip||'0.0.0.0').padEnd(17)}${e.nhs[0]?.ifn||''}`).join('\n')}
  if(r==='real')return Object.entries(L.real).map(([i,x])=>`real ${i}\n  name   : ${x.name||''}\n  rip    : ${x.rip||''}\n  rport  : ${x.rport||'-'}\n  status : ${x.status||'disable'}`).join('\n')||'(real 없음)';
  if(r==='slb'||r==='info slb')return Object.entries(L.slb).map(([n,x])=>`slb ${n}\n  vip      : ${x.vip||''}\n  protocol : ${x.proto||''}\n  vport    : ${x.vport||''}\n  real     : ${(x.real||[]).join(',')}\n  lb-method: ${x.lb||'rr'}\n  status   : ${x.status||'disable'}`).join('\n')||'(slb 없음)';
  if(r==='running-config')return cfgTextOf(t,s.node.id);if(r==='port')return'Port   Status  Speed\n'+portsInfo(s).map(x=>`${x.name.padEnd(7)}${(x.up?'up':'down').padEnd(8)}1000`).join('\n');
  return E()}
 if(k==='ping')return pingAny(s,t,c,w.at(-1));if(k==='traceroute')return traceAny(s,t,c,w.at(-1));
 if(k==='write-memory')return'Saving current configuration to startup-config ... done';
 if(!S.m){if(k==='configure'||/^conf(ig(ure)?)?( t(erminal)?)?$/i.test(raw)){S.m='cfg';return''}if(k==='enable')return'';return E()}
 if(S.sub){const X=S.sub;if(k==='apply'){S.sub=null;return sync()||''}
  if(X.t==='real'){const R=L.real[X.id];if(k==='name'){R.name=w[1];return''}if(k==='rip'){if(ip2n(w[1])==null)return'% invalid ip';R.rip=w[1];return''}if(k==='rport'){R.rport=w[1];return''}if(k==='status'){R.status=w[1];return''}if(/^(priority|weight|max-connection|health-check)$/.test(k)){R[k]=w.slice(1).join(' ');return''}return E()}
  if(X.t==='slb'){const B=L.slb[X.id];if(k==='vip'){const a=raw.match(/^vip (\S+) protocol (\S+) vport (\S+)/i);if(!a)return'% usage: vip <IP> protocol <PROTOCOL> vport <VPORT>';B.vip=a[1];B.proto=a[2];B.vport=a[3];return''}if(k==='real'){for(const id of w[1].split(',')){if(!L.real[id])return`% real ${id} 이(가) 없습니다`;B.real=B.real||[];if(!B.real.includes(id))B.real.push(id)}return''}if(k==='status'){B.status=w[1];return''}if(k==='lb-method'){B.lb=w[1];return''}if(/^(priority|nat-mode|health-check|sticky|current)$/.test(k))return k==='current'?JSON.stringify(B):'';return E()}
  if(X.t==='hc'){return k==='apply'?'':''}}
 /* config 모드 */
 if(k==='hostname'){c.host=w[1];labChanged(t);return''}
 if(m=raw.match(/^vlan (\S+) vid (\d+)$/i)){if(+m[2]<2||+m[2]>4080)return'% VID 범위는 2 ~ 4080 입니다';L.vlans[m[1]]={vid:+m[2],ports:{}};run4(s,[`vlan ${m[2]}`]);return sync()}
 if(m=raw.match(/^vlan (\S+) port (\S+) (tagged|untagged)$/i)){const V=L.vlans[m[1]];if(!V)return`% VLAN ${m[1]} 이(가) 없습니다 (vlan ${m[1]} vid <VID> 먼저)`;const ps=m[2].split(',');const bad=ps.filter(p=>!c.ports[p]);if(bad.length)return`% port ${bad.join(',')} 은(는) 케이블이 연결된 포트가 아닙니다 (연결된 포트: ${Object.keys(c.ports).join(', ')||'없음'})`;
  if(V.ports==null)V.ports=plMembers(c,m[1]);for(const p of ps){V.ports[p]=m[3].toLowerCase()==='tagged';if(!V.ports[p])for(const[n,x]of Object.entries(L.vlans))if(n!==m[1]){if(x.ports==null){x.ports=plMembers(c,n);}delete x.ports[p]}}return sync()}
 if(m=raw.match(/^no vlan (\S+) port (\S+)$/i)){const V=L.vlans[m[1]];if(V){if(V.ports==null)V.ports=plMembers(c,m[1]);for(const p of m[2].split(','))delete V.ports[p]}return sync()}
 if(m=raw.match(/^no vlan (\S+)$/i)){if(m[1]==='default')return'% default VLAN 은 지울 수 없습니다';delete L.vlans[m[1]];delete L.ifs[m[1]];vlanIp(s,'pl'+m[1],'0',{},null);return sync()}
 if(m=raw.match(/^interface (\S+) ip (\S+)(?: (\S+))?(?: broadcast \S+)?$/i)){if(!L.vlans[m[1]])return`% VLAN 인터페이스 ${m[1]} 이(가) 없습니다`;const x=ipLen(m[2],m[3]&&!/^broadcast$/i.test(m[3])?m[3]:null);if(!x)return'% 주소 형식은 10.0.0.1/24 입니다';L.ifs[m[1]]={...(L.ifs[m[1]]||{}),ip:x.ip,len:x.len};return sync()}
 if(m=raw.match(/^interface (\S+) status (up|down)$/i)){if(!L.ifs[m[1]])L.ifs[m[1]]={};L.ifs[m[1]].up=m[2].toLowerCase()==='up';return sync()}
 if(m=raw.match(/^no interface (\S+) ip/i)){delete L.ifs[m[1]];vlanIp(s,'pl'+m[1],'0',{},null);return sync()}
 if(m=raw.match(/^route default-gateway (\S+)$/i)){L.gw=m[1].split(',');return sync()}if(/^no route default-gateway/i.test(raw)){L.gw=[];return sync()}
 if(m=raw.match(/^route network (\S+) (?:gateway (\S+)|interface (\S+))$/i)){if(!cidr(m[1]))return'% 목적지 형식은 10.1.0.0/16 입니다';L.nets.push({d:m[1],g:m[2],i:m[3]});return sync()}
 if(m=raw.match(/^no route network (\S+)/i)){L.nets=L.nets.filter(r=>r.d!==m[1]);return sync()}
 if(m=raw.match(/^real (\d+)$/i)){L.real[m[1]]=L.real[m[1]]||{status:'disable'};S.sub={t:'real',id:m[1]};return''}
 if(m=raw.match(/^slb (\S+)$/i)){L.slb[m[1]]=L.slb[m[1]]||{status:'disable'};S.sub={t:'slb',id:m[1]};return''}
 if(m=raw.match(/^health-check (\S+)$/i)){L.hc[m[1]]=true;S.sub={t:'hc',id:m[1]};return''}
 if(m=raw.match(/^port (\S+) (status) (enable|disable)$/i)){const p=c.ports[m[1]];if(!p)return`% port ${m[1]} 없음`;p.shut=m[3]==='disable';labChanged(t);return''}
 if(/^(port|snmp|logging|ntp|user|timezone|session-timeout|warranty-license)\b/i.test(raw))return'';
 return E()};
const plPrompt=s=>{const S=S4(s),h=host4(s);if(S.sub)return`${h}(config-${S.sub.t==='hc'?'health-check':S.sub.t}[${S.sub.id}])# `;return S.m==='cfg'?`${h}(config)# `:`${h}# `};
const plConf=(t,id)=>{const c=t.lab.cfg[id],L=plOf(c),o=[`hostname ${c.host}`];for(const[n,V]of Object.entries(L.vlans)){if(n!=='default')o.push(`vlan ${n} vid ${V.vid}`);if(V.ports)for(const[p,tg]of Object.entries(V.ports))o.push(`vlan ${n} port ${p} ${tg?'tagged':'untagged'}`)}
 for(const[n,I]of Object.entries(L.ifs))if(I.ip)o.push(`interface ${n} ip ${I.ip}/${I.len}`);if(L.gw.length)o.push(`route default-gateway ${L.gw.join(',')}`);for(const r of L.nets)o.push(`route network ${r.d} ${r.g?'gateway '+r.g:'interface '+r.i}`);
 for(const[i,r]of Object.entries(L.real))o.push(`real ${i}`,...(r.name?[`  name ${r.name}`]:[]),`  rip ${r.rip||''}`,...(r.rport?[`  rport ${r.rport}`]:[]),`  status ${r.status}`,'  apply');
 for(const[n,b]of Object.entries(L.slb))o.push(`slb ${n}`,`  vip ${b.vip} protocol ${b.proto} vport ${b.vport}`,...(b.real||[]).map(r=>`  real ${r}`),`  status ${b.status}`,'  apply');return o.join('\n')};
const plHelp=p=>`${p} (PLOS): configure → vlan SVC vid 10 → vlan SVC port ge2 untagged (태그: tagged) → interface SVC ip 10.0.10.1/24 → interface SVC status up\n  interface default ip 10.0.0.1/24 (기본 VLAN) · route default-gateway 10.0.0.254 · route network 172.16.0.0/16 gateway 10.0.0.2\n  real 1 → name web1 → rip 10.0.10.11 → rport 80 → status enable → apply   ·   slb web → vip 10.0.0.100 protocol tcp vport 80 → real 1,2 → status enable → apply\n  show vlan · show interface · show route · show real · show slb · show system · write-memory · ping · exit · quit`;
vnd6('paSK',{name:'Piolink PAS-K (PLOS)',short:'PAS-K',os:['PAS-K'],port:i=>'ge'+(i+1),promptFn:plPrompt,confFn:plConf,cli:plCli('PAS-K'),help:plHelp('PAS-K'),
 words:['configure','vlan','vid','port','tagged','untagged','interface','ip','status','up','down','route','default-gateway','network','gateway','real','name','rip','rport','enable','disable','apply','slb','vip','protocol','vport','show','system','write-memory','ping','exit','quit']});
vnd6('webfrontk',{name:'Piolink WEBFRONT-K (PLOS)',short:'WEBFRONT-K',os:['WEBFRONT-K'],port:i=>'ge'+(i+1),promptFn:plPrompt,confFn:plConf,cli:plCli('WEBFRONT-K'),help:plHelp('WEBFRONT-K')+'\n  (웹 방화벽 정책 · 시그니처는 GUI 기능이라 랩에서는 네트워크 설정만 반영합니다)',
 words:['configure','vlan','vid','port','tagged','untagged','interface','ip','status','route','default-gateway','network','gateway','show','system','write-memory','ping','exit','quit']});

/* ======================= TiFRONT · SubGATE (IOS 계열, 포트 geN) ======================= */
const cidrIp=l=>l.replace(/^(ip address) (\d+\.\d+\.\d+\.\d+)\/(\d+)( secondary)?$/i,(x,a,ip,len,sec)=>`${a} ${ip} ${maskOf(+len)}${sec||''}`);
flav('tifront',{name:'Piolink TiFRONT',short:'TiFRONT',os:['TiFRONT'],port:i=>'ge'+(i+1),
 ver:s=>verTxt(s,`TiFRONT \${model}\nSoftware Version : 4.3.4\nUptime : 0 days 01:12:05`),
 pre:(s,t,c,l)=>{let m;if(m=l.match(/^interface vlan\s*(\d+)$/i))return{line:'interface Vlan'+m[1]};if(m=l.match(/^interface (ge|xg)\s*(\d+)$/i))return{line:'interface '+m[1].toLowerCase()+m[2]};if(/^ip address \S+\/\d+/i.test(l))return{line:cidrIp(l)};if(/^write( memory)?$/i.test(l))return{out:'Building configuration...\n[OK]'}},
 prompt:(h,sfx,ch,s)=>h+sfx.replace('(config-if)',`(config-if-${String(s.ctx?.name||'').replace(/^Vlan/i,'vlan')})`)+ch,
 help:'TiFRONT: enable · configure terminal · vlan 10 · interface ge1 → switchport access vlan 10 · interface vlan1 → ip address 10.0.0.2/24 → no shutdown · ip default-gateway 10.0.0.1 · show vlan · show ip interface brief · show running-config · write memory'});
flav('subgate',{name:'Handreamnet SubGATE',short:'SubGATE',os:['SubGATE'],port:i=>'ge'+(i+1),
 ver:s=>verTxt(s,`HANDREAMNET \${model}\nSoftware version : 3.1a\nUptime : 0 days 01:12:05`),
 pre:(s,t,c,l)=>{let m;if(m=l.match(/^interface vlan(\d+)\.(\d+)$/i))return{line:'interface Vlan'+m[2]};if(m=l.match(/^interface ge\s*(\d+)$/i))return{line:'interface ge'+m[1]};if(/^ip address \S+\/\d+/i.test(l))return{line:cidrIp(l)};
  if(m=l.match(/^interface mgmt ip (\S+)$/i)){const x=cidr(m[1]);return x?{out:ERR4(run4(s,['interface Vlan1',`ip address ${x.ip} ${maskOf(x.len)}`,'no shutdown']))}:{out:'% invalid address'}}
  if(m=l.match(/^interface mgmt ip route (\S+)$/i))return{out:gwAny(s,m[1])};if(/^write( memory)?$/i.test(l))return{out:'[OK]'}},
 prompt:(h,sfx,ch,s)=>h+sfx.replace('(config-if)',/^Vlan/i.test(s.ctx?.name||'')?`(config-if)`:'(config-if)')+ch,
 help:'SubGATE: enable · configure terminal · interface ge1 → switchport access vlan 10 · interface vlan1.1 → ip address 10.0.0.2/24 · interface mgmt ip 192.168.0.2/24 · interface mgmt ip route 192.168.0.1 · ip default-gateway 10.0.0.1 · show vlan · show ip interface brief · show running-config · write memory'});

/* ======================= FortiSwitch (FortiSwitchOS) ======================= */
const fswOf=c=>c._fsw||(c._fsw={vlan:{},sif:{},sysif:{},rt:{},order:{vlan:[],sif:[],sysif:[],rt:[]}});
function fswApply(s){const c=CFG4(s),F=fswOf(c),G=[];
 for(const v of Object.keys(F.vlan))G.push([`vlan ${v}`,...(F.vlan[v].description?[`name ${String(F.vlan[v].description).replace(/\s+/g,'_')}`]:[])]);
 for(const[p,e]of Object.entries(F.sif)){if(!c.ports[p])continue;const nv=e['native-vlan']||'1',al=e['allowed-vlans'];if(al)G.push([`interface ${p}`,'switchport mode trunk',`switchport trunk native vlan ${nv}`,`switchport trunk allowed vlan ${[nv,...al.split(/[,\s]+/)].join(',')}`]);else G.push([`interface ${p}`,'switchport mode access',`switchport access vlan ${nv}`]);if(e.status)G.push([`interface ${p}`,e.status==='down'?'shutdown':'no shutdown'])}
 for(const[n,e]of Object.entries(F.sysif)){const vid=e.vlanid||(['internal','mgmt'].includes(n)?'1':null);if(!vid)continue;if(e.ip){const x=ipLen(e.ip[0],e.ip[1]);if(x)G.push([`interface Vlan${vid}`,`ip address ${x.ip} ${maskOf(x.len)}`,'no shutdown'])}}
 for(const e of Object.values(F.rt)){if(!e.gateway)continue;const d=e.dst?ipLen(e.dst[0],e.dst[1]):{ip:'0.0.0.0',len:0};if(!d)continue;if(d.len===0&&c.kind==='switch')G.push([`ip default-gateway ${e.gateway}`]);else G.push([`ip route ${n2ip(netOf(d.ip,d.len))} ${maskOf(d.len)} ${e.gateway}`])}
 return ERR4(iosRun(s,G))}
vnd6('fortisw',{name:'Fortinet FortiSwitchOS',short:'FortiSwitch',os:['FortiSwitchOS'],port:i=>'port'+(i+1),
 promptFn:s=>{const S=S4(s),h=host4(s),f=(S.fw||[]).at(-1);return f?`${h} (${f.t==='edit'?f.key:f.path.split(' ').at(-1)}) # `:`${h} # `},
 confFn:(t,id)=>{const c=t.lab.cfg[id],F=fswOf(c),o=['config system global',`    set hostname "${c.host}"`,'end'];const blk=(path,obj)=>{if(!Object.keys(obj).length)return;o.push(`config ${path}`);for(const[k,e]of Object.entries(obj)){o.push(`    edit ${/^\d+$/.test(k)?k:`"${k}"`}`);for(const[kk,v]of Object.entries(e))o.push(`        set ${kk} ${Array.isArray(v)?v.join(' '):v}`);o.push('    next')}o.push('end')};
  blk('system interface',F.sysif);blk('switch vlan',F.vlan);blk('switch interface',F.sif);blk('router static',F.rt);return o.join('\n')},
 cli:(s,t,c,line)=>{const S=S4(s);S.fw=S.fw||[];const raw=line.trim();if(!raw)return'';if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);const F=fswOf(c);const w=(raw.match(/"[^"]*"|\S+/g)||[]).map(qv),k=w[0];const top=S.fw.at(-1);
  const MAP={'system interface':'sysif','switch vlan':'vlan','switch interface':'sif','router static':'rt'};
  if(k==='config'){const p=w.slice(1).join(' ');if(p==='system global'){S.fw.push({t:'config',path:p,glob:true});return''}if(!MAP[p])return`command parse error before '${w[1]}'\nCommand fail. Return code -61`;S.fw.push({t:'config',path:p,obj:F[MAP[p]]});return''}
  if(k==='edit'){if(top?.t!=='config'||top.glob)return'command parse error';let key=w[1];if(top.path==='router static'&&key==='0')key=String(Object.keys(top.obj).length+1);if(top.path==='switch interface'&&!c.ports[key])return`entry not found in datasource (연결된 포트: ${Object.keys(c.ports).join(', ')||'없음'})\nvalue parse error before '${key}'\nCommand fail. Return code -3`;top.obj[key]=top.obj[key]||{};S.fw.push({t:'edit',key,ent:top.obj[key],path:top.path});return''}
  if(k==='set'){const cur=top?.t==='edit'?top.ent:top?.glob?null:null;if(top?.glob&&w[1]==='hostname'){c.host=w[2];labChanged(t);return''}if(!cur)return"command parse error before 'set'";cur[w[1]]=w[1]==='ip'||w[1]==='dst'?w.slice(2):w.slice(2).join(' ');return''}
  if(k==='unset'){if(top?.t==='edit')delete top.ent[w[1]];return''}
  if(k==='next'){if(top?.t!=='edit')return'command parse error';S.fw.pop();return fswApply(s)}
  if(k==='end'){while(S.fw.length&&S.fw.at(-1).t==='edit')S.fw.pop();S.fw.pop();return fswApply(s)}
  if(k==='delete'){if(top?.t==='config'&&top.obj){delete top.obj[w[1]];return fswApply(s)}return'command parse error'}
  if(k==='abort'){S.fw.pop();return''}
  if(k==='exit'&&!S.fw.length)return'__close__';
  if(S.fw.length)return`command parse error before '${k}'`;
  if(k==='get'&&/^system status$/.test(w.slice(1).join(' ')))return`Version: ${s.node.model||'FortiSwitch'} v7.4.4,build0830,240715 (GA)\nSerial-Number: S248EPTF00000001\nHostname: ${host4(s)}\nSystem time: ${new Date().toString().slice(0,24)}\n(FabricOps 랩 모델 — 실제 OS 아님)`;
  if(k==='get'&&/^router info routing-table/.test(w.slice(1).join(' '))){const R=ribOf(s);return R.map(e=>`${e.src==='C'?'C':'S'}       ${e.p}/${e.l} ${e.src==='C'?'is directly connected, '+(e.nhs[0]?.ifn||''):'[10/0] via '+(e.nhs[0]?.ip||'')}`).join('\n')||'(경로 없음)'}
  if(k==='get'&&/^system interface/.test(w.slice(1).join(' ')))return Object.entries(F.sysif).map(([n,e])=>`== [ ${n} ]\nname: ${n}   ip: ${e.ip?e.ip.join(' '):'0.0.0.0 0.0.0.0'}   vlanid: ${e.vlanid||'-'}   status: up`).join('\n')||'(system interface 없음)';
  if(k==='diagnose'&&/^switch vlan list/.test(w.slice(1).join(' '))){const V=['1',...Object.keys(F.vlan).filter(v=>v!=='1')];return V.map(v=>`VlanId: ${v}\n    Ports: ${Object.entries(c.ports).filter(([,P])=>P.mode==='trunk'?(P.allowed==='all'||vlist(P.allowed).includes(+v)):String(P.vlan||1)===v).map(([p])=>p).join(' ')}`).join('\n\n')}
  if(k==='diagnose'&&/^switch physical-ports summary/.test(w.slice(1).join(' ')))return'Portname    Status  Tpid  Vlan  Duplex  Speed  Flags\n'+portsInfo(s).map(x=>`${x.name.padEnd(12)}${(x.up?'up':'down').padEnd(8)}8100  ${String(c.ports[x.name]?.vlan||1).padEnd(6)}full    1G`).join('\n');
  if(k==='show'){if(!w[1]||w[1]==='full-configuration')return cfgTextOf(t,s.node.id);const all=cfgTextOf(t,s.node.id).split('\n'),p=w.slice(1).join(' ');const i=all.indexOf('config '+p);if(i<0)return'';let j=i+1;while(j<all.length&&all[j]!=='end')j++;return all.slice(i,j+1).join('\n')}
  if(k==='execute'){if(w[1]==='ping')return pingAny(s,t,c,w[2]);if(w[1]==='traceroute')return traceAny(s,t,c,w[2]);if(/^(reboot|shutdown|backup|factoryreset)$/.test(w[1]||''))return'(랩에서는 실행하지 않습니다)'}
  return`Unknown action 0\nCommand fail. Return code -1`},
 words:['config','edit','set','unset','next','end','show','get','execute','diagnose','system','interface','global','hostname','switch','vlan','native-vlan','allowed-vlans','vlanid','ip','router','static','gateway','dst','device','ping','status'],
 help:'FortiSwitchOS: config switch vlan → edit 10 → set description "USERS" → next → end\n  config switch interface → edit port1 → set native-vlan 10 → next → edit port24 → set native-vlan 1 → set allowed-vlans 10 20 → end\n  config system interface → edit "vlan10" → set ip 10.0.10.2 255.255.255.0 → set vlanid 10 → set interface "internal" → end   (internal = 관리 VLAN 1)\n  config router static → edit 1 → set gateway 10.0.0.1 → set device "internal" → end\n  get system status · diagnose switch vlan list · diagnose switch physical-ports summary · show switch interface · execute ping 10.0.0.1'});

/* ======================= AP 계열 ======================= */
/* FortiAP: cfg -a 변수=값 → cfg -c 로 저장 */
vnd6('fortiap',{name:'Fortinet FortiAP',short:'FortiAP',os:['FortiAP'],port:i=>i?'lan'+i:'wan1',
 promptFn:s=>`${(s.node.model||'FortiAP').replace(/\s+/g,'-')} # `,
 confFn:(t,id)=>{const X=X6(t.lab.cfg[id]);return Object.entries(X.fap||{}).map(([k,v])=>`${k}=${v}`).join('\n')||'(기본값: ADDR_MODE=DHCP)'},
 cli:(s,t,c,line)=>{const S=S4(s),X=X6(c);X.fap=X.fap||{};S.fp=S.fp||{};const raw=line.trim();if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return labHelp(s);const w=raw.split(/\s+/);let m;
  if(/^(exit|quit|logout)$/i.test(raw))return'__close__';
  if(m=raw.match(/^cfg -a (\w+)=(.*)$/)){S.fp[m[1]]=qv(m[2]);return''}
  if(m=raw.match(/^cfg -r (\w+)$/)){S.fp[m[1]]=null;return''}
  if(/^cfg -x$/.test(raw)){X.fap={};S.fp={};return'Factory reset. (랩: 설정만 초기화)'}
  if(/^cfg -s$/.test(raw)){const V=Object.assign({ADDR_MODE:'DHCP',AP_IPADDR:'192.168.1.2',AP_NETMASK:'255.255.255.0',IPGW:'192.168.1.1',AC_DISCOVERY_TYPE:'0',AP_MGMT_VLAN_ID:'0'},X.fap);for(const[k,v]of Object.entries(S.fp)){if(v==null)delete V[k];else V[k]=v}return Object.entries(V).map(([k,v])=>`${k}:=${v}`).join('\n')+(Object.keys(S.fp).length?'\n(저장 안 된 변경이 있습니다 — cfg -c)':'')}
  if(/^cfg -e$/.test(raw))return Object.entries(X.fap).map(([k,v])=>`${k}=${v}`).join('\n');
  if(/^cfg -c$/.test(raw)){for(const[k,v]of Object.entries(S.fp))if(v==null)delete X.fap[k];else X.fap[k]=v;S.fp={};const V=X.fap;if(V.ADDR_MODE==='STATIC'&&V.AP_IPADDR){const L=maskLen(V.AP_NETMASK||'255.255.255.0');const e=ipOnPort(s,Object.keys(c.ports)[0],V.AP_IPADDR,L??24);if(e)return'Error: '+e;if(V.IPGW){const e2=gwAny(s,V.IPGW);if(e2)return e2}}labChanged(t);return'Config committed. (실장비는 재부팅 후 적용 — 랩은 즉시 반영)'}
  if(/^cw_diag -c (wtp-cfg|ap-cfg)$/.test(raw)){const V=X.fap;return`WTP Configuration\n    name             : ${host4(s)}\n    ip addr          : ${V.ADDR_MODE==='STATIC'?V.AP_IPADDR:'(dhcp)'}\n    netmask          : ${V.AP_NETMASK||'-'}\n    gateway          : ${V.IPGW||'-'}\n    AC discovery type: ${V.AC_DISCOVERY_TYPE||0}\n    AC ip addr 1     : ${V.AC_IPADDR_1||'-'}`}
  if(/^cw_diag -c/.test(raw)||/^cw_diag /.test(raw))return'(랩 모델: 무선 진단 값은 계산하지 않습니다)';
  if(/^(ifconfig|ip a)/.test(raw))return linux2(s,t,c,raw.replace(/^ifconfig$/,'ifconfig'),S);
  if(w[0]==='ping')return pingAny(s,t,c,w.at(-1));if(w[0]==='traceroute')return traceAny(s,t,c,w.at(-1));
  if(/^(reboot|factoryreset)$/.test(raw))return'(랩에서는 재부팅하지 않습니다)';if(/^passwd$/.test(raw))return'(랩에서는 비밀번호를 바꾸지 않습니다)';
  return`${w[0]}: command not found`},
 words:['cfg','-a','-s','-c','-x','-r','-e','ADDR_MODE=STATIC','AP_IPADDR=','AP_NETMASK=','IPGW=','AC_DISCOVERY_TYPE=1','AC_IPADDR_1=','cw_diag','ping','reboot','exit'],
 help:'FortiAP: cfg -s (현재 값) · cfg -a ADDR_MODE=STATIC · cfg -a AP_IPADDR="10.0.0.20" · cfg -a AP_NETMASK="255.255.255.0" · cfg -a IPGW="10.0.0.1"\n  cfg -a AC_DISCOVERY_TYPE=1 · cfg -a AC_IPADDR_1="10.0.0.1" · cfg -c (저장 · 적용) · cfg -x (초기화) · cw_diag -c wtp-cfg · ping · exit'});
/* Cisco Catalyst AP (IOS-XE 계열 AP · capwap) */
vnd6('ciscoap',{name:'Cisco Catalyst AP (capwap)',short:'Cisco AP',os:[],port:i=>'GigabitEthernet'+i,
 promptFn:s=>`${host4(s)}${S4(s).en?'#':'>'}`,
 confFn:(t,id)=>{const X=X6(t.lab.cfg[id]).cap||{};return[`capwap ap hostname ${t.lab.cfg[id].host}`,...(X.ip?[`capwap ap ip ${X.ip} ${X.mask} ${X.gw||''}`]:[]),...(X.wlc?[`capwap ap primary-base ${X.wlc}`]:[])].join('\n')},
 cli:(s,t,c,line)=>{const S=S4(s),X=X6(c);X.cap=X.cap||{};const raw=line.trim();if(!raw)return'';if(raw==='?')return labHelp(s);const w=raw.split(/\s+/);let m;
  if(/^(exit|logout|quit)$/i.test(raw))return'__close__';if(/^en(able)?$/i.test(raw)){S.en=true;return''}if(/^disable$/i.test(raw)){S.en=false;return''}
  if(/^show (version|ver)$/i.test(raw))return`Cisco AP Software, (ap1g7), C9120, RELEASE SOFTWARE\nTechnical Support: http://www.cisco.com/techsupport\nAP Running Image     : 17.12.4.0\ncisco ${s.node.model||'C9120AXI'} ARMv8 Processor\n${host4(s)} uptime is 0 days, 1 hours, 12 minutes\n(FabricOps 랩 모델 — 실제 OS 아님)`;
  if(/^show capwap ip config$/i.test(raw)){const st=X.cap;return`LWAPP Static IP Configuration\nIP Address         ${st.ip||'(dhcp)'}\nIP netmask         ${st.mask||'-'}\nDefault Gateway    ${st.gw||'-'}\nPrimary Controller ${st.wlc||'-'}`}
  if(/^show ip interface brief$/i.test(raw)){const v=c.svis?.['1'];return`Interface            IP-Address      OK? Method Status   Protocol\nwired0               ${(v?.ip||'unassigned').padEnd(16)}YES ${X.cap.ip?'manual':'DHCP  '} up       up`}
  if(/^show capwap client rcb$/i.test(raw))return`AdminState                  : ADMIN_ENABLED\nPrimary SwVer               : 17.12.4.0\nName                        : ${host4(s)}\nMwarName                    : ${(X.cap.wlc||'').split(' ')[0]||'-'}\nMwarApMgrIp                 : ${(X.cap.wlc||'').split(' ')[1]||'-'}`;
  if(w[0]==='ping')return pingAny(s,t,c,w.at(-1));if(w[0]==='traceroute')return traceAny(s,t,c,w.at(-1));
  if(!S.en)return'% Invalid input detected (enable 먼저)';
  if(m=raw.match(/^capwap ap ip address (\S+) (\S+)$/i)){const L=maskLen(m[2]);if(L==null)return'% Invalid mask';X.cap.ip=m[1];X.cap.mask=m[2];return ipOnPort(s,Object.keys(c.ports)[0],m[1],L)}
  if(m=raw.match(/^capwap ap ip default-gateway (\S+)$/i)){X.cap.gw=m[1];return gwAny(s,m[1])}
  if(m=raw.match(/^capwap ap ip (\S+) (\S+) (\S+)(?: \S+)*$/i)){const L=maskLen(m[2]);if(ip2n(m[1])==null||L==null)return'% Invalid IP';X.cap.ip=m[1];X.cap.mask=m[2];X.cap.gw=m[3];const e=ipOnPort(s,Object.keys(c.ports)[0],m[1],L);return e||gwAny(s,m[3])}
  if(m=raw.match(/^capwap ap ip address (\S+) (\S+)$/i)){const L=maskLen(m[2]);if(L==null)return'% Invalid mask';X.cap.ip=m[1];X.cap.mask=m[2];return ipOnPort(s,Object.keys(c.ports)[0],m[1],L)}
  if(m=raw.match(/^capwap ap ip default-gateway (\S+)$/i)){X.cap.gw=m[1];return gwAny(s,m[1])}
  if(m=raw.match(/^capwap ap hostname (\S+)$/i)){c.host=m[1];labChanged(t);return''}
  if(m=raw.match(/^capwap ap (primary|secondary|tertiary)-base (\S+) (\S+)$/i)){if(m[1].toLowerCase()==='primary')X.cap.wlc=`${m[2]} ${m[3]}`;return''}
  if(/^clear capwap ap ip address$/i.test(raw)||/^capwap ap erase static-ip$/i.test(raw)){X.cap={};run4(s,['interface Vlan1','no ip address']);return''}
  if(/^(reload|clear capwap ap all-config)$/i.test(raw))return'(랩에서는 재부팅하지 않습니다)';
  return'% Invalid input detected at \'^\' marker.'},
 words:['enable','capwap','ap','ip','address','default-gateway','hostname','primary-base','show','version','capwap','config','interface','brief','ping','exit'],
 help:'Cisco AP: enable · capwap ap ip 10.0.0.20 255.255.255.0 10.0.0.1 (Wave2/Catalyst) · capwap ap ip address 10.0.0.20 255.255.255.0 · capwap ap ip default-gateway 10.0.0.1\n  capwap ap hostname AP1 · capwap ap primary-base WLC1 10.0.0.5 · show capwap ip config · show capwap client rcb · show version · ping · exit'});
/* Aruba Instant AP */
vnd6('arubaap',{name:'Aruba Instant AP',short:'Aruba IAP',os:[],port:i=>'eth'+i,
 promptFn:s=>`${host4(s)}${S4(s).m==='cfg'?' (config)':''} # `,
 confFn:(t,id)=>{const X=X6(t.lab.cfg[id]).iap||{};return[`hostname ${t.lab.cfg[id].host}`,...(X.ip?[`ip-address ${X.ip} ${X.mask} ${X.gw} ${X.dns||'0.0.0.0'} ${X.dom||'""'}`]:[])].join('\n')},
 cli:(s,t,c,line)=>{const S=S4(s),X=X6(c);X.iap=X.iap||{};const raw=line.trim();if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return labHelp(s);const w=raw.split(/\s+/);let m;
  if(/^(exit|logout)$/i.test(raw)){if(S.m){S.m=null;return''}return'__close__'}if(/^end$/i.test(raw)){S.m=null;return''}
  if(/^conf(igure)?( t(erminal)?)?$/i.test(raw)){S.m='cfg';return'We now support CLI commit model, please type "commit apply" for configuration to take effect.'}
  if(m=raw.match(/^ip-address (\S+) (\S+) (\S+) (\S+)(?: (\S+))?$/i)){const L=maskLen(m[2]);if(ip2n(m[1])==null||L==null)return'Invalid IP address or netmask';Object.assign(X.iap,{ip:m[1],mask:m[2],gw:m[3],dns:m[4],dom:m[5]||''});const e=ipOnPort(s,Object.keys(c.ports)[0],m[1],L);return e||gwAny(s,m[3])||'Note: the IP address will take effect after reboot. (랩: 즉시 반영)'}
  if(S.m==='cfg'){if(m=raw.match(/^hostname (\S+)$/i)){c.host=m[1];labChanged(t);return''}if(/^(wlan|ssid-profile|virtual-controller|name|ntp-server|syslog-server)/i.test(raw))return'';return`Parse error`}
  if(/^commit apply$/i.test(raw))return'committing configuration...\nconfiguration committed.';
  if(/^show (version|ap-env)$/i.test(raw))return`Aruba Operating System Software.\nArubaOS (MODEL: ${s.node.model||'AP-515'}), Version 8.12.0.1\nAP uptime is 1 hours 12 minutes\n(FabricOps 랩 모델 — 실제 OS 아님)`;
  if(/^show ip interface brief$/i.test(raw)){const v=c.svis?.['1'];return`Interface      IP Address / IP Netmask        Admin  Protocol\nbr0            ${v?.ip?v.ip+' / '+maskOf(v.len):'unassigned'}   up     up`}
  if(/^show ip route$/i.test(raw))return`default via ${X.iap.gw||'-'}`;
  if(/^show (ap info|running-config)$/i.test(raw))return cfgTextOf(t,s.node.id);
  if(w[0]==='ping')return pingAny(s,t,c,w.at(-1));if(w[0]==='traceroute')return traceAny(s,t,c,w.at(-1));
  return'Parse error'},
 words:['ip-address','configure','terminal','hostname','commit','apply','show','version','ip','interface','brief','route','ping','exit'],
 help:'Aruba Instant AP: ip-address 10.0.0.20 255.255.255.0 10.0.0.1 10.0.0.53 corp.local · configure terminal → hostname AP1 → exit · commit apply\n  show version · show ip interface brief · show ip route · ping · exit'});
/* Ruckus AP (rkscli) */
vnd6('ruckusap',{name:'Ruckus AP (rkscli)',short:'rkscli',os:['Ruckus'],port:i=>'eth'+i,
 promptFn:()=>'rkscli: ',
 confFn:(t,id)=>{const X=X6(t.lab.cfg[id]).rk||{};return[`set device-name ${t.lab.cfg[id].host}`,...(X.ip?[`set ipaddr wan ${X.vlan?'vlan '+X.vlan+' ':''}${X.ip} ${X.mask} ${X.gw}`]:['set ipaddr wan dynamic'])].join('\n')},
 cli:(s,t,c,line)=>{const X=X6(c);X.rk=X.rk||{};const raw=line.trim();if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return labHelp(s);const w=raw.split(/\s+/);let m;
  if(/^(quit|exit)$/i.test(raw))return'__close__';
  if(m=raw.match(/^set ipaddr wan(?: vlan (\d+))? (\S+) (\S+) (\S+)$/i)){const L=maskLen(m[3]);if(ip2n(m[2])==null||L==null)return'Invalid IP address or netmask';Object.assign(X.rk,{vlan:m[1]||'',ip:m[2],mask:m[3],gw:m[4]});const e=ipOnPort(s,Object.keys(c.ports)[0],m[2],L);if(e)return e;const e2=gwAny(s,m[4]);return e2||'OK'}
  if(/^set ipaddr wan dynamic$/i.test(raw)){X.rk={};run4(s,['interface Vlan1','no ip address']);return'OK'}
  if(/^get ipaddr wan$/i.test(raw))return X.rk.ip?`IP: ${X.rk.ip}  Netmask ${X.rk.mask}  Gateway ${X.rk.gw}\nIP Address Mode: static${X.rk.vlan?'  Vlan: '+X.rk.vlan:''}\nOK`:'IP Address Mode: dynamic (DHCP)\nOK';
  if(/^get version$/i.test(raw))return`Ruckus ${s.node.model||'R750'} Multimedia Hotzone Wireless AP\nVersion: 200.15.6.12.304\nOK\n(FabricOps 랩 모델 — 실제 OS 아님)`;
  if(/^get device-name$/i.test(raw))return`device name : '${host4(s)}'\nOK`;if(m=raw.match(/^set device-name (\S+)$/i)){c.host=qv(m[1]);labChanged(t);return'OK'}
  if(/^get boarddata$/i.test(raw))return`name: ${s.node.model||'R750'}\nCustomer ID: 4bss\nModel: ${s.node.model||'R750'}\nSerial#: 501234567890\nV54 MAC Address Pool: base ${macOf(s.node.id)}\nOK`;
  if(/^get ipmode( wan)?$/i.test(raw))return'Mode: IPv4 only\nOK';
  if(/^get scg$/i.test(raw))return`SCG Service is enabled.\nServer List: ${X.rk.scg||'-'}\nOK`;if(m=raw.match(/^set scg ip (\S+)$/i)){X.rk.scg=m[1];return'OK'}
  if(w[0]==='ping')return pingAny(s,t,c,w[1]);if(w[0]==='traceroute')return traceAny(s,t,c,w[1]);
  if(/^reboot$/i.test(raw))return'(랩에서는 재부팅하지 않습니다)\nOK';
  return`Unknown command: ${w[0]} (help 로 목록)`},
 words:['get','set','ipaddr','wan','vlan','dynamic','version','device-name','boarddata','ipmode','scg','ip','ping','reboot','quit'],
 help:'rkscli: get ipaddr wan · set ipaddr wan 10.0.0.20 255.255.255.0 10.0.0.1 · set ipaddr wan vlan 10 10.0.10.20 255.255.255.0 10.0.10.1 · set ipaddr wan dynamic\n  get version · get device-name · set device-name AP1 · get boarddata · get scg · set scg ip 10.0.0.5 · ping 10.0.0.1 · reboot · quit'});
/* Juniper Mist AP — 고객용 CLI가 없는 클라우드 관리 AP */
vnd6('mistap',{name:'Juniper Mist AP (클라우드 관리)',short:'Mist',os:['Mist'],port:i=>'eth'+i,
 promptFn:()=>'mist-ap (랩)> ',
 motd:'Mist AP는 고객이 쓰는 CLI가 없고 Mist 클라우드(대시보드 · API)로 설정합니다.\n랩에서는 대시보드의 [IP Configuration] 항목과 같은 값을 아래 명령으로 넣습니다.',
 confFn:(t,id)=>{const X=X6(t.lab.cfg[id]).mist||{};return JSON.stringify({ip_config:X.ip?{type:'static',ip:X.ip,netmask:X.mask,gateway:X.gw,vlan_id:+X.vlan||0}:{type:'dhcp'}},null,2)},
 cli:(s,t,c,line)=>{const X=X6(c);X.mist=X.mist||{};const raw=line.trim();if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return labHelp(s);let m;
  if(/^(exit|quit)$/i.test(raw))return'__close__';
  if(m=raw.match(/^ip_config static (\S+) (\S+) (\S+)(?: vlan (\d+))?$/i)){const L=maskLen(m[2]);if(ip2n(m[1])==null||L==null)return'invalid ip_config';Object.assign(X.mist,{ip:m[1],mask:m[2],gw:m[3],vlan:m[4]||''});return ipOnPort(s,Object.keys(c.ports)[0],m[1],L)||gwAny(s,m[3])}
  if(/^ip_config dhcp$/i.test(raw)){X.mist={};run4(s,['interface Vlan1','no ip address']);return''}
  if(/^show (ip_config|config)$/i.test(raw))return cfgTextOf(t,s.node.id);
  if(/^ping /i.test(raw))return pingAny(s,t,c,raw.split(/\s+/)[1]);
  return'Mist AP 는 대시보드/API 로 설정합니다. (랩 명령: ip_config static IP MASK GW [vlan N] · ip_config dhcp · show ip_config · ping IP)'},
 words:['ip_config','static','dhcp','vlan','show','ping','exit'],
 help:'Mist AP(랩): ip_config static 10.0.0.20 255.255.255.0 10.0.0.1 [vlan 10] · ip_config dhcp · show ip_config · ping · exit\n  (실제 Mist AP는 대시보드 Access Points → IP Configuration 또는 API의 ip_config 로 설정합니다)'});

/* ======================= 국산 보안장비 콘솔 ======================= */
/* SECUI MF2: 콘솔 show/execute 명령 + execute gorootshell(리눅스 셸)에서 ip 명령으로 인터페이스 설정 */
vnd6('secui',{name:'SECUI MF2 콘솔',short:'SECUI',os:['SECUI OS'],port:i=>'eth'+i,
 promptFn:s=>S4(s).sh?`[root@${host4(s)} ~]# `:`${host4(s)}> `,
 motd:'관리 포트 기본 IP 192.168.10.10 (웹 GUI). 인터페이스 IP는 GUI 또는 execute gorootshell → ip 명령으로 설정합니다.',
 confFn:(t,id)=>{const c=t.lab.cfg[id];return Object.entries(c.ports).filter(([,p])=>p.ip).map(([k,p])=>`ip addr add ${p.ip}/${p.len} dev ${k}`).concat(c.routes.map(r=>`ip route add ${r.p}/${r.l} via ${r.nh}`)).join('\n')||'(구성 없음)'},
 cli:(s,t,c,line)=>{const S=S4(s);const raw=line.trim();if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return labHelp(s);
  if(S.sh){if(/^(exit|logout)$/.test(raw)){S.sh=false;return''}if(/^rpm -qa mfi$/.test(raw))return'mf2-4.2.6-1.el7.x86_64';if(/^uptime$/.test(raw))return' 11:00:00 up  1:12,  1 user,  load average: 0.10, 0.12, 0.09';return linux2(s,t,c,raw,S,{osn:'SECUI MF2 (CentOS 7 기반)'})}
  if(/^(exit|logout|quit)$/i.test(raw))return'__close__';
  if(/^execute gorootshell$/i.test(raw)){S.sh=true;return'(랩: root 셸로 전환 — 실장비는 비밀번호를 묻습니다)'}
  if(/^show version$/i.test(raw))return`SECUI ${s.node.model||'MF2'}\nVersion : 4.2.6\nBuild   : 20240611\n(FabricOps 랩 모델 — 실제 OS 아님)`;
  if(/^show system-info$/i.test(raw))return`Hostname : ${host4(s)}\nModel    : ${s.node.model||'MF2'}\nUptime   : 0 days 01:12\nCPU      : 3%\nMemory   : 21%`;
  if(/^show interface$/i.test(raw))return portsInfo(s).map(x=>`${x.name.padEnd(8)}${(x.up?'UP':'DOWN').padEnd(6)}${x.ip?x.ip+'/'+x.len:'-'}`).join('\n');
  if(/^show ip route$/i.test(raw)){const R=ribOf(s);return R.map(e=>`${(e.p+'/'+e.l).padEnd(20)}${e.src==='C'?'connected '+(e.nhs[0]?.ifn||''):'via '+(e.nhs[0]?.ip||'')}`).join('\n')||'(경로 없음)'}
  if(/^show license$/i.test(raw))return'License : valid (랩)';
  if(/^execute (fw|nat|ha) show /i.test(raw))return'(랩 모델: 정책 · 세션 · HA 값은 계산하지 않습니다)';
  if(/^ping /i.test(raw))return pingAny(s,t,c,raw.split(/\s+/).at(-1));
  return`Unknown command: ${raw}`},
 words:['show','version','system-info','interface','ip','route','license','execute','gorootshell','fw','nat','ha','ping','exit'],
 help:'SECUI MF2: show version · show system-info · show interface · show ip route · show license · execute fw show config · execute ha show status · ping\n  execute gorootshell → ip addr add 10.0.0.1/24 dev eth1 · ip route add default via 10.0.0.254 · ip a · ip route · exit'});
/* WINS SNIPER: 콘솔 + 리눅스 셸 (공개 CLI 문서가 거의 없어 리눅스 기본 명령 기준) */
vnd6('sniper',{name:'WINS SNIPER 콘솔',short:'SNIPER',os:['SNIPER'],port:i=>'eth'+i,
 promptFn:s=>S4(s).sh?`[root@${host4(s)} ~]# `:`SNIPER(${host4(s)})> `,
 motd:'SNIPER 정책은 관리 콘솔(GUI)로 설정합니다. 랩에서는 쉘 명령으로 네트워크만 설정합니다.',
 confFn:(t,id)=>{const c=t.lab.cfg[id];return Object.entries(c.ports).filter(([,p])=>p.ip).map(([k,p])=>`ip addr add ${p.ip}/${p.len} dev ${k}`).concat(c.routes.map(r=>`ip route add ${r.p}/${r.l} via ${r.nh}`)).join('\n')||'(구성 없음)'},
 cli:(s,t,c,line)=>{const S=S4(s);const raw=line.trim();if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return labHelp(s);
  if(S.sh){if(/^(exit|logout)$/.test(raw)){S.sh=false;return''}return linux2(s,t,c,raw,S,{osn:'SNIPER (Linux 기반)'})}
  if(/^(exit|logout|quit)$/i.test(raw))return'__close__';if(/^(shell|sh|bash)$/i.test(raw)){S.sh=true;return''}
  if(/^show (version|ver)$/i.test(raw))return`WINS SNIPER ${s.node.model||''}\nEngine Version : 6.0.1\n(FabricOps 랩 모델 — 실제 OS 아님)`;
  if(/^show interface$/i.test(raw))return portsInfo(s).map(x=>`${x.name.padEnd(8)}${(x.up?'UP':'DOWN').padEnd(6)}${x.ip?x.ip+'/'+x.len:'-'}`).join('\n');
  if(/^show route$/i.test(raw))return linux2(s,t,c,'ip route',S);if(/^ping /i.test(raw))return pingAny(s,t,c,raw.split(/\s+/).at(-1));
  return`Unknown command: ${raw}  (show version · show interface · show route · shell · ping · exit)`},
 words:['show','version','interface','route','shell','ping','exit','ip','addr','add','dev','link','set','up'],
 help:'SNIPER: show version · show interface · show route · ping · shell → ip addr add 10.0.0.1/24 dev eth1 · ip link set eth1 up · ip route add default via 10.0.0.254 · exit\n  (공개 CLI 문서가 거의 없어 리눅스 기본 명령 기준입니다)'});
/* AhnLab TrusGuard: admin · diagnostic · sroute 모드 + 설정은 IOS식 엔진 */
{const base=V4.trusguard;const _cli=base.cli,_pr=base.promptFn;
 base.cli=(s,t,c,line)=>{const S=S4(s);const raw=line.trim();let m;
  if(S.tg){if(/^(exit|quit)$/i.test(raw)){S.tg=null;return''}
   if(S.tg==='admin'){if(/^nosinfo$/i.test(raw))return`Product : AhnLab TrusGuard ${s.node.model||''}\nNOS Version : 4.0.1 (build 20231215)\n(FabricOps 랩 모델 — 실제 OS 아님)`;if(/^show_all$/i.test(raw))return cfgTextOf(t,s.node.id);return'Unknown command (nosinfo · show_all · exit)'}
   if(S.tg==='diagnostic'){if(/^session total_count$/i.test(raw))return'total session count : 0';if(/^uptime$/i.test(raw))return' 11:00:00 up  1:12';if(/^ifconfig$/i.test(raw)||/^ip a(ddr)?$/i.test(raw))return linux2(s,t,c,'ip a',S);if(/^ping /i.test(raw))return pingAny(s,t,c,raw.split(/\s+/).at(-1));return'Unknown command (session total_count · uptime · ifconfig · ping · exit)'}
   if(S.tg==='sroute'){if(/^show$/i.test(raw))return iosShow(s,'show ip route static')||'(정적 경로 없음)';if(m=raw.match(/^add (\S+) (\S+) (\S+)$/i)){const x=ipLen(m[1],m[2]);if(!x)return'invalid';return routeAny(s,n2ip(netOf(x.ip,x.len)),maskOf(x.len),m[3])}if(m=raw.match(/^del (\S+) (\S+) (\S+)$/i)){const x=ipLen(m[1],m[2]);return x?routeAny(s,n2ip(netOf(x.ip,x.len)),maskOf(x.len),m[3],true):'invalid'}return'Unknown command (show · add NET MASK GW · del NET MASK GW · exit)'}
   if(S.tg==='droute')return _cli(s,t,c,line)}
  if(/^(admin|diagnostic|sroute)$/i.test(raw)){S.tg=raw.toLowerCase();return''}
  if(/^droute$/i.test(raw)){S.tg='droute';return _cli(s,t,c,'configure terminal')}
  return _cli(s,t,c,line)};
 base.promptFn=s=>{const S=S4(s);return S.tg&&S.tg!=='droute'?`TrusGuard(${S.tg})# `:_pr(s)};
 base.help='TrusGuard: admin → nosinfo · show_all   ·   diagnostic → session total_count · uptime · ifconfig · ping   ·   sroute → show · add 10.1.0.0 255.255.0.0 10.0.0.2 · del …\n  droute (동적 라우팅) → router ospf 1 → network … · 인터페이스: configure terminal → interface eth1 → ip address 10.0.0.1 255.255.255.0\n  (인터페이스 설정 명령은 공개 문서가 없어 IOS식으로 근사합니다)'}

/* ======================= 서버 · 관리 장비 셸 (host 종류) ======================= */
const hostPorts=s=>Object.keys(CFG4(s).ports);
/* Windows */
const winAlias=(i,ko)=>i===0?(ko?'이더넷':'Ethernet'):`${ko?'이더넷':'Ethernet'} ${i+1}`;
const winPort=(s,name)=>{const P=hostPorts(s),n=qv(name).trim();const i=P.findIndex((p,j)=>n.toLowerCase()===winAlias(j).toLowerCase()||n===winAlias(j,true)||n.toLowerCase()===p.toLowerCase());return i<0?null:P[i]};
vnd6('windows',{name:'Windows (cmd · PowerShell)',short:'Windows',os:[],host:true,port:i=>'Ethernet'+(i+1),
 promptFn:s=>S4(s).ps?'PS C:\\Users\\Administrator> ':'C:\\Users\\Administrator>',
 confFn:(t,id)=>{const c=t.lab.cfg[id];return Object.keys(c.ports).map((p,i)=>{const P=c.ports[p];return P.ip?`netsh interface ipv4 set address name="${winAlias(i)}" static ${P.ip} ${maskOf(P.len)}${i===0&&c.dgw?' '+c.dgw:''}`:`netsh interface ipv4 set address name="${winAlias(i)}" dhcp`}).join('\n')},
 cli:(s,t,c,line)=>{const S=S4(s);let raw=line.trim();if(!raw)return'';const P=hostPorts(s);let m;const lc=raw.toLowerCase();
  if(lc==='exit'){if(S.ps){S.ps=false;return''}return'__close__'}if(lc==='powershell'){S.ps=true;return'Windows PowerShell\nCopyright (C) Microsoft Corporation. All rights reserved.'}
  if(lc==='hostname')return host4(s);if(lc==='ver')return'\nMicrosoft Windows [Version 10.0.20348.2700]';
  if(/^ipconfig( \/all)?$/i.test(raw)){const all=/all/i.test(raw);return'\nWindows IP Configuration\n'+(all?`\n   Host Name . . . . . . . . . . . . : ${host4(s)}\n`:'')+P.map((p,i)=>{const x=c.ports[p];return`\nEthernet adapter ${winAlias(i)}:\n\n${all?`   Physical Address. . . . . . . . . : ${macOf(s.node.id+p).replace(/\./g,'').replace(/(..)(?!$)/g,'$1-').toUpperCase()}\n   DHCP Enabled. . . . . . . . . . . : ${x.ip?'No':'Yes'}\n`:''}   ${x.ip?`IPv4 Address. . . . . . . . . . . : ${x.ip}\n   Subnet Mask . . . . . . . . . . . : ${maskOf(x.len)}\n   Default Gateway . . . . . . . . . : ${i===0?c.dgw||'':''}`:'Media State . . . . . . . . . . . : '+(x.link?'Autoconfiguration IPv4 Address . . : 169.254.12.34':'Media disconnected')}`}).join('\n')}
  if(m=raw.match(/^netsh int(?:erface)? ip(?:v4)? set addr(?:ess)? (?:name=)?("[^"]+"|\S+) (static|dhcp)(?: (?:address=)?(\S+))?(?: (?:mask=)?(\S+))?(?: (?:gateway=)?(\S+))?/i)){const pn=winPort(s,m[1]);if(!pn)return`The filename, directory name, or volume label syntax is incorrect.\n(인터페이스 이름: ${P.map((p,i)=>'"'+winAlias(i)+'"').join(', ')})`;
   if(m[2].toLowerCase()==='dhcp'){hostIp(s,pn,null);return''}const L=maskLen(m[4]||'');if(ip2n(m[3])==null||L==null)return'The parameter is incorrect.';hostIp(s,pn,m[3],L);if(m[5]&&m[5]!=='none'){c.dgw=m[5];labChanged(t)}return''}
  if(/^netsh int(erface)? ip(v4)? show (config|addresses)$/i.test(raw))return P.map((p,i)=>{const x=c.ports[p];return`\nConfiguration for interface "${winAlias(i)}"\n    DHCP enabled:                         ${x.ip?'No':'Yes'}\n    IP Address:                           ${x.ip||'-'}\n    Subnet Prefix:                        ${x.ip?n2ip(netOf(x.ip,x.len))+'/'+x.len+' (mask '+maskOf(x.len)+')':'-'}\n    Default Gateway:                      ${i===0?c.dgw||'-':'-'}`}).join('\n');
  if(/^route print( -4)?$/i.test(raw)){const L=['===========================================================================','IPv4 Route Table','===========================================================================','Active Routes:','Network Destination        Netmask          Gateway       Interface  Metric'];if(c.dgw)L.push(`          0.0.0.0          0.0.0.0     ${c.dgw.padEnd(14)}${(c.ports[P[0]]?.ip||'').padEnd(14)} 25`);for(const p of P){const x=c.ports[p];if(x.ip)L.push(`${n2ip(netOf(x.ip,x.len)).padStart(17)}  ${maskOf(x.len).padStart(15)}         On-link  ${x.ip.padStart(14)}    281`)}for(const r of (c._wr||[]))L.push(`${r.d.padStart(17)}  ${r.m.padStart(15)}  ${r.g.padStart(14)}  ${(c.ports[P[0]]?.ip||'').padStart(14)}     26`);return L.join('\n')}
  if(m=raw.match(/^route (?:-p )?add (\S+) mask (\S+) (\S+)/i)){if(m[1]==='0.0.0.0'){c.dgw=m[3];labChanged(t);return' OK!'}(c._wr=c._wr||[]).push({d:m[1],m:m[2],g:m[3]});return' OK!\n(랩: 호스트 정적 경로는 기본 게이트웨이만 경로 계산에 쓰입니다)'}
  if(m=raw.match(/^route delete (\S+)/i)){if(m[1]==='0.0.0.0'){c.dgw='';labChanged(t)}c._wr=(c._wr||[]).filter(r=>r.d!==m[1]);return' OK!'}
  if(/^arp -a$/i.test(raw))return vpcsCli(s,t,c,'arp');
  if(m=raw.match(/^ping (?:-n \d+ )?(\S+)$/i)){const o=vpcsCli(s,t,c,'ping '+m[1]);const ok=/bytes from/.test(o);return`\nPinging ${m[1]} with 32 bytes of data:\n`+[1,2,3,4].map(()=>ok?`Reply from ${m[1]}: bytes=32 time<1ms TTL=${/ttl=(\d+)/.exec(o)?.[1]||64}`:'Request timed out.').join('\n')+`\n\nPing statistics for ${m[1]}:\n    Packets: Sent = 4, Received = ${ok?4:0}, Lost = ${ok?0:4} (${ok?0:100}% loss),`}
  if(m=raw.match(/^tracert (?:-d )?(\S+)$/i))return`\nTracing route to ${m[1]} over a maximum of 30 hops\n\n`+vpcsCli(s,t,c,'trace '+m[1]);
  /* PowerShell cmdlet (cmd 에서도 powershell -c 없이 그대로 허용) */
  if(m=raw.match(/^New-NetIPAddress (.+)$/i)){const a=m[1];const al=a.match(/-InterfaceAlias\s+("[^"]+"|\S+)/i),ip=a.match(/-IPAddress\s+(\S+)/i),pl=a.match(/-PrefixLength\s+(\d+)/i),gw=a.match(/-DefaultGateway\s+(\S+)/i);const pn=al&&winPort(s,al[1]);if(!pn)return'New-NetIPAddress : No MSFT_NetAdapter objects found with property \'Name\' equal to the alias.';if(!ip||!pl)return'New-NetIPAddress : Cannot validate argument.';hostIp(s,pn,ip[1],+pl[1]);if(gw){c.dgw=gw[1];labChanged(t)}const i=P.indexOf(pn);return`\nIPAddress         : ${ip[1]}\nInterfaceIndex    : ${12+i}\nInterfaceAlias    : ${winAlias(i)}\nAddressFamily     : IPv4\nType              : Unicast\nPrefixLength      : ${pl[1]}\nPrefixOrigin      : Manual\nAddressState      : Preferred`}
  if(m=raw.match(/^Remove-NetIPAddress .*-InterfaceAlias\s+("[^"]+"|\S+)/i)){const pn=winPort(s,m[1]);if(pn)hostIp(s,pn,null);return''}
  if(m=raw.match(/^(?:New-NetRoute|Set-NetRoute) .*-DestinationPrefix\s+0\.0\.0\.0\/0 .*-NextHop\s+(\S+)/i)){c.dgw=m[1];labChanged(t);return''}
  if(/^Remove-NetRoute .*0\.0\.0\.0\/0/i.test(raw)){c.dgw='';labChanged(t);return''}
  if(/^Get-NetIPAddress/i.test(raw))return P.map((p,i)=>{const x=c.ports[p];return x.ip?`\nIPAddress         : ${x.ip}\nInterfaceAlias    : ${winAlias(i)}\nAddressFamily     : IPv4\nPrefixLength      : ${x.len}\nPrefixOrigin      : Manual`:''}).join('\n');
  if(/^Get-NetIPConfiguration/i.test(raw))return P.map((p,i)=>{const x=c.ports[p];return`\nInterfaceAlias       : ${winAlias(i)}\nInterfaceIndex       : ${12+i}\nIPv4Address          : ${x.ip||'-'}\nIPv4DefaultGateway   : ${i===0?c.dgw||'':''}`}).join('\n');
  if(/^Get-NetAdapter/i.test(raw))return'\nName        InterfaceDescription                  ifIndex Status       LinkSpeed\n----        --------------------                  ------- ------       ---------\n'+P.map((p,i)=>`${winAlias(i).padEnd(12)}Intel(R) Ethernet Controller X710      ${String(12+i).padEnd(8)}${(c.ports[p].link?'Up':'Disconnected').padEnd(13)}1 Gbps`).join('\n');
  if(m=raw.match(/^Test-Connection (?:-ComputerName )?(\S+)/i))return vpcsCli(s,t,c,'ping '+m[1]);
  if(m=raw.match(/^Rename-Computer (?:-NewName )?(\S+)/i)){c.host=qv(m[1]);labChanged(t);return'WARNING: The changes will take effect after you restart the computer.'}
  return S.ps?`${raw.split(/\s+/)[0]} : The term '${raw.split(/\s+/)[0]}' is not recognized as the name of a cmdlet, function, script file, or operable program.`:`'${raw.split(/\s+/)[0]}' is not recognized as an internal or external command,\noperable program or batch file.`},
 words:['ipconfig','/all','netsh','interface','ipv4','set','address','name=','static','dhcp','show','config','route','print','add','mask','delete','ping','tracert','arp','-a','hostname','powershell','New-NetIPAddress','-InterfaceAlias','-IPAddress','-PrefixLength','-DefaultGateway','Get-NetIPAddress','Get-NetIPConfiguration','Get-NetAdapter','Test-Connection','exit'],
 help:'Windows: ipconfig /all · netsh interface ipv4 set address name="Ethernet" static 10.0.0.10 255.255.255.0 10.0.0.1 · netsh interface ipv4 set address name="Ethernet" dhcp\n  netsh interface ipv4 show config · route print · route add 0.0.0.0 mask 0.0.0.0 10.0.0.1 · ping · tracert · arp -a\n  PowerShell: New-NetIPAddress -InterfaceAlias "Ethernet" -IPAddress 10.0.0.10 -PrefixLength 24 -DefaultGateway 10.0.0.1 · Get-NetIPConfiguration · Get-NetAdapter · Test-Connection 10.0.0.1\n  (2번째 NIC 이름은 "Ethernet 2" — 한글 윈도우는 "이더넷" 도 됩니다)'});
/* Linux (Ubuntu · RHEL 계열) */
vnd6('linux',{name:'Linux (bash)',short:'Linux',os:[],host:true,port:i=>'eno'+(i+1),
 promptFn:s=>`${S4(s).root?'root':'admin'}@${host4(s)}:~${S4(s).root?'#':'$'} `,
 confFn:(t,id)=>{const c=t.lab.cfg[id];return['# /etc/netplan/50-cloud-init.yaml','network:','  version: 2','  ethernets:',...Object.entries(c.ports).flatMap(([k,p],i)=>[`    ${k}:`,...(p.ip?[`      addresses: [${p.ip}/${p.len}]`,...(i===0&&c.dgw?['      routes:',`        - to: default`,`          via: ${c.dgw}`]:[])]:['      dhcp4: true'])])].join('\n')},
 cli:(s,t,c,line)=>{const S=S4(s),raw=line.trim();if(/^sudo (-i|su)$|^sudo su -$/.test(raw)){S.root=true;return''}if(/^exit$/.test(raw)&&S.root){S.root=false;return''}if(/^(cat )?\/etc\/netplan/.test(raw))return cfgTextOf(t,s.node.id);
  const n=t.nodes.find(x=>x.id===s.node.id)||s.node;return linux2(s,t,c,raw,S,{osn:n.os||'Ubuntu 24.04.1 LTS'})},
 words:['ip','addr','add','del','dev','link','set','up','down','route','default','via','ifconfig','ping','traceroute','nmcli','con','mod','ipv4.addresses','ipv4.gateway','ipv4.method','manual','netplan','apply','hostnamectl','sudo','exit'],
 help:'Linux: ip a · sudo ip addr add 10.0.0.10/24 dev eno1 · sudo ip link set eno1 up · sudo ip route add default via 10.0.0.1 · ip route\n  nmcli con mod eno1 ipv4.addresses 10.0.0.10/24 ipv4.gateway 10.0.0.1 ipv4.method manual → nmcli con up eno1 (RHEL 계열)\n  cat /etc/netplan/50-cloud-init.yaml · netplan apply · hostnamectl set-hostname web1 · ping · traceroute · exit'});
/* VMware ESXi */
vnd6('esxi',{name:'VMware ESXi Shell (esxcli)',short:'ESXi',os:[],host:true,port:i=>'vmnic'+i,
 promptFn:s=>`[root@${host4(s)}:~] `,
 confFn:(t,id)=>{const c=t.lab.cfg[id],p=Object.values(c.ports)[0];return[`esxcli system hostname set --host=${c.host}`,...(p?.ip?[`esxcli network ip interface ipv4 set -i vmk0 -t static -I ${p.ip} -N ${maskOf(p.len)}${c.dgw?' -g '+c.dgw:''}`]:[]),...(c.dgw?[`esxcli network ip route ipv4 add -n default -g ${c.dgw}`]:[])].join('\n')},
 cli:(s,t,c,line)=>{const raw=line.trim();if(!raw)return'';if(raw==='?')return labHelp(s);const P=hostPorts(s);const p0=P[0];let m;
  if(/^(exit|logout)$/.test(raw))return'__close__';
  if(m=raw.match(/^esxcli network ip interface ipv4 set (.+)$/)){const a=m[1];const I=a.match(/-I\s+(\S+)|--ipv4[= ](\S+)/),N=a.match(/-N\s+(\S+)|--netmask[= ](\S+)/),G=a.match(/-g\s+(\S+)|--gateway[= ](\S+)/),ty=a.match(/-t\s+(\S+)|--type[= ](\S+)/),i=a.match(/-i\s+(\S+)|--interface-name[= ](\S+)/);
   if(!i||!/^vmk\d+$/.test(i[1]||i[2]))return'Error: Missing required parameter -i|--interface-name';const vk=+(i[1]||i[2]).slice(3);const pn=P[vk];if(!pn)return`Error: Unable to find vmknic for dvsName[] portgroupName[] interface [vmk${vk}] (vmk${vk} ↔ ${P.map((p,j)=>'vmk'+j+'='+p).join(', ')||'포트 없음'})`;
   if((ty?.[1]||ty?.[2])==='dhcp'){hostIp(s,pn,null);return''}const ip=I?.[1]||I?.[2],L=maskLen(N?.[1]||N?.[2]||'');if(ip2n(ip)==null||L==null)return'Error: Invalid IPv4 address or netmask';hostIp(s,pn,ip,L);const g=G?.[1]||G?.[2];if(g){c.dgw=g;labChanged(t)}return''}
  if(/^esxcli network ip interface ipv4 get$/.test(raw))return'Name  IPv4 Address    IPv4 Netmask     IPv4 Broadcast   Address Type  Gateway   DHCP DNS\n----  --------------  ---------------  ---------------  ------------  --------  --------\n'+P.map((p,i)=>{const x=c.ports[p];return`vmk${i}  ${(x.ip||'0.0.0.0').padEnd(16)}${(x.ip?maskOf(x.len):'0.0.0.0').padEnd(17)}${(x.ip?n2ip((netOf(x.ip,x.len)|(~lenMask(x.len)>>>0))>>>0):'0.0.0.0').padEnd(17)}${(x.ip?'STATIC':'DHCP').padEnd(14)}${(c.dgw||'0.0.0.0').padEnd(10)}false`}).join('\n');
  if(m=raw.match(/^esxcli network ip route ipv4 add (?:-n|--network)[= ](\S+) (?:-g|--gateway)[= ](\S+)$/)){if(m[1]==='default'||m[1]==='0.0.0.0/0'){c.dgw=m[2];labChanged(t);return''}return'(랩: 호스트 정적 경로는 기본 경로만 계산합니다)'}
  if(m=raw.match(/^esxcli network ip route ipv4 remove (?:-n|--network)[= ](\S+)/)){if(m[1]==='default'||m[1]==='0.0.0.0/0'){c.dgw='';labChanged(t)}return''}
  if(/^esxcli network ip route ipv4 list$/.test(raw))return'Network        Netmask        Gateway       Interface  Source\n-------------  -------------  ------------  ---------  ------\n'+(c.dgw?`default        0.0.0.0        ${c.dgw.padEnd(14)}vmk0       MANUAL\n`:'')+P.map((p,i)=>{const x=c.ports[p];return x.ip?`${n2ip(netOf(x.ip,x.len)).padEnd(15)}${maskOf(x.len).padEnd(15)}0.0.0.0       vmk${i}       MANUAL`:''}).filter(Boolean).join('\n');
  if(m=raw.match(/^esxcfg-route(?: -a default)? (\S+)$/)){c.dgw=m[1];labChanged(t);return`Adding default route ${m[1]}`}if(/^esxcfg-route$/.test(raw))return`VMkernel default gateway is ${c.dgw||'0.0.0.0'}`;
  if(/^esxcfg-vmknic -l$/.test(raw))return'Interface  Port Group/DVPort/Opaque Network        IP Family IP Address      Netmask         Enabled Type\n'+P.map((p,i)=>{const x=c.ports[p];return`vmk${i}       Management Network                      IPv4      ${(x.ip||'0.0.0.0').padEnd(16)}${(x.ip?maskOf(x.len):'0.0.0.0').padEnd(16)}true    STATIC`}).join('\n');
  if(/^esxcli network nic list$/.test(raw))return'Name    PCI Device    Driver  Admin Status  Link Status  Speed  Duplex\n------  ------------  ------  ------------  -----------  -----  ------\n'+P.map(p=>`${p.padEnd(8)}0000:18:00.0  i40en   Up            ${(c.ports[p].link?'Up':'Down').padEnd(13)}${c.ports[p].link?'10000':'0'}  Full`).join('\n');
  if(/^esxcli system version get$/.test(raw))return'   Product: VMware ESXi\n   Version: 8.0.3\n   Build: Releasebuild-24022510\n   Update: 3\n(FabricOps 랩 모델 — 실제 OS 아님)';
  if(m=raw.match(/^esxcli system hostname set --host[= ](\S+)$/)){c.host=m[1];labChanged(t);return''}if(/^esxcli system hostname get$/.test(raw))return`   Domain Name: localdomain\n   Fully Qualified Domain Name: ${host4(s)}.localdomain\n   Host Name: ${host4(s)}`;
  if(m=raw.match(/^vmkping (?:-I vmk\d+ )?(\S+)$/)){const o=vpcsCli(s,t,c,'ping '+m[1]);return`PING ${m[1]} (${m[1]}): 56 data bytes\n${o}`}
  if(/^(ping|traceroute) /.test(raw))return vpcsCli(s,t,c,raw.replace(/^traceroute/,'trace'));
  if(/^(hostname|uname -a)$/.test(raw))return raw==='hostname'?host4(s):`VMkernel ${host4(s)} 8.0.3 #1 SMP Release build-24022510 x86_64 x86_64 x86_64 ESXi`;
  return`-sh: ${raw.split(/\s+/)[0]}: not found`},
 words:['esxcli','network','ip','interface','ipv4','set','get','-i','vmk0','-t','static','dhcp','-I','-N','-g','route','add','list','remove','-n','default','nic','system','version','hostname','--host=','esxcfg-route','esxcfg-vmknic','-l','vmkping','exit'],
 help:'ESXi: esxcli network ip interface ipv4 set -i vmk0 -t static -I 10.0.0.30 -N 255.255.255.0 -g 10.0.0.1 · esxcli network ip interface ipv4 get\n  esxcli network ip route ipv4 add -n default -g 10.0.0.1 · esxcli network ip route ipv4 list · esxcfg-route 10.0.0.1 · esxcfg-vmknic -l\n  esxcli network nic list · esxcli system version get · esxcli system hostname set --host=esx01 · vmkping 10.0.0.1 · exit\n  (vmk0 = 첫 번째 포트, vmk1 = 두 번째 포트)'});
/* Catalyst 9800 WLC (IOS-XE · 관리 IP 하나) */
vnd6('wlc9800',{name:'Cisco Catalyst 9800 WLC (IOS-XE)',short:'C9800',os:[],host:true,port:i=>'TenGigabitEthernet0/1/'+i,
 promptFn:s=>{const S=S4(s),h=host4(s);return`${h}${S.m==='cfg'?'(config)':S.m==='if'?'(config-if)':''}#`},
 confFn:(t,id)=>bmcConfText(t,id,(ip,m,g,h)=>`hostname ${h}\n!\ninterface Vlan${X6(t.lab.cfg[id]).wv||1}\n ip address ${ip} ${m}\n!\nwireless management interface Vlan${X6(t.lab.cfg[id]).wv||1}\nip route 0.0.0.0 0.0.0.0 ${g}\nend`),
 cli:hostIosCli({exec:(s,t,c,raw)=>{if(/^show version$/i.test(raw))return`Cisco IOS XE Software, Version 17.12.04\nCisco IOS Software [Dublin], C9800 Software (C9800_IOSXE-K9), Version 17.12.4\ncisco ${s.node.model||'C9800-L-F-K9'} (KATAR) processor\n${host4(s)} uptime is 1 hour, 12 minutes\n(FabricOps 랩 모델 — 실제 OS 아님)`;
   if(/^show ip interface brief$/i.test(raw)){const st=bmcStat(s);return`Interface              IP-Address      OK? Method Status                Protocol\nVlan${X6(c).wv||1}                  ${st.ip==='0.0.0.0'?'unassigned':st.ip}    YES manual up                    up`}
   if(/^show ip route$/i.test(raw))return`Gateway of last resort is ${bmcStat(s).gw} to network 0.0.0.0\n\nS*    0.0.0.0/0 [1/0] via ${bmcStat(s).gw}`;
   if(/^show (ap summary|wireless summary)$/i.test(raw))return'Number of APs: 0\n(랩 모델: AP 조인은 계산하지 않습니다)';if(/^show wireless interface summary$/i.test(raw))return`Wireless Interface Summary\nInterface Name   Interface Type  VLAN ID  IP Address      IP Netmask\nVlan${X6(c).wv||1}            Management      ${X6(c).wv||1}        ${bmcStat(s).ip}   ${bmcStat(s).mask}`;
   if(/^show running-config$/i.test(raw))return cfgTextOf(t,s.node.id);if(/^(write memory|wr|copy running-config startup-config)$/i.test(raw))return'Building configuration...\n[OK]';return undefined},
  cfg:(s,t,c,raw,w,k,st,S)=>{let m;if(m=raw.match(/^interface vlan\s*(\d+)$/i)){X6(c).wv=+m[1];S.m='if';return''}if(/^interface /i.test(raw)){S.m='if';return''}
   if(S.m==='if'){if(m=raw.match(/^ip address (\S+) (\S+)$/i)){const e=bmcSet(s,m[1],m[2]);return e?'% '+e:''}if(/^(no shutdown|shutdown|description|switchport|no switchport)/i.test(raw))return''}
   if(m=raw.match(/^ip route 0\.0\.0\.0 0\.0\.0\.0 (\S+)$/i)){const e=bmcSet(s,null,null,m[1]);return e?'% '+e:''}if(m=raw.match(/^ip default-gateway (\S+)$/i)){const e=bmcSet(s,null,null,m[1]);return e?'% '+e:''}
   if(/^(wireless management interface|vlan |wlan |ap |wireless |ntp |aaa |username |ip http|ip domain|crypto |radius )/i.test(raw))return'';return undefined}}),
 words:['configure','terminal','interface','Vlan','ip','address','route','wireless','management','show','version','ap','summary','running-config','write','memory','exit'],
 help:'C9800: configure terminal → vlan 10 → interface Vlan10 → ip address 10.0.10.5 255.255.255.0 → exit → wireless management interface Vlan10 → ip route 0.0.0.0 0.0.0.0 10.0.10.1\n  show ip interface brief · show wireless interface summary · show ap summary · show version · write memory'});
/* Panorama (PAN-OS 관리) */
vnd6('panorama',{name:'Palo Alto Panorama (PAN-OS)',short:'Panorama',os:[],host:true,port:i=>i?'eth'+i:'management',
 promptFn:s=>`admin@${host4(s)}${S4(s).cf?'#':'>'} `,
 confFn:(t,id)=>bmcConfText(t,id,(ip,m,g,h)=>`set deviceconfig system hostname ${h}\nset deviceconfig system ip-address ${ip} netmask ${m} default-gateway ${g}`),
 cli:(s,t,c,line)=>{const S=S4(s);S.pp=S.pp||{};const raw=line.trim();if(!raw)return'';if(raw==='?')return labHelp(s);let m;
  if(/^exit$/i.test(raw)){if(S.cf){if(Object.keys(S.pp).length)return'There are uncommitted changes. Exit with uncommitted changes? (랩: 그대로 나갑니다)'+(S.cf=false,'');S.cf=false;return''}return'__close__'}
  if(/^configure$/i.test(raw)){S.cf=true;return'Entering configuration mode\n[edit]'}
  if(S.cf){if(m=raw.match(/^set deviceconfig system (.+)$/i)){const a=m[1];const ip=a.match(/ip-address (\S+)/),nm=a.match(/netmask (\S+)/),gw=a.match(/default-gateway (\S+)/),hn=a.match(/^hostname (\S+)/);if(ip)S.pp.ip=ip[1];if(nm)S.pp.nm=nm[1];if(gw)S.pp.gw=gw[1];if(hn)S.pp.hn=hn[1];if(!ip&&!nm&&!gw&&!hn&&!/^(dns-setting|ntp-servers|timezone|login-banner|panorama-server)/.test(a))return'Invalid syntax.';return''}
   if(/^commit/i.test(raw)){const q=S.pp;let e='';if(q.ip||q.nm||q.gw)e=bmcSet(s,q.ip??null,q.nm??null,q.gw??null);if(q.hn){c.host=q.hn;labChanged(t)}S.pp={};return e?'Commit failed: '+e:'Commit job 2 is in progress. Use Ctrl+C to return to command prompt\n....55%...100%\nConfiguration committed successfully'}
   if(/^show deviceconfig system$/i.test(raw)){const st=bmcStat(s);return`system {\n  hostname ${host4(s)};\n  ip-address ${S.pp.ip||st.ip};\n  netmask ${S.pp.nm||st.mask};\n  default-gateway ${S.pp.gw||st.gw};\n}`}
   if(/^(set|delete|edit|top|up|show)\b/i.test(raw))return'';return'Unknown command: '+raw.split(/\s+/)[0]}
  if(/^show system info$/i.test(raw)){const st=bmcStat(s);return`hostname: ${host4(s)}\nip-address: ${st.ip}\nnetmask: ${st.mask}\ndefault-gateway: ${st.gw}\nmac-address: ${st.mac}\nmodel: Panorama\nsw-version: 11.1.4\nsystem-mode: panorama\n(FabricOps 랩 모델 — 실제 OS 아님)`}
  if(/^show interface management$/i.test(raw)){const st=bmcStat(s);return`Name: Management Interface\nLink status:\n  Runtime link speed/duplex/state: 1000/full/up\nIp address: ${st.ip}\nNetmask: ${st.mask}\nDefault gateway: ${st.gw}`}
  if(m=raw.match(/^ping host (\S+)$/i))return pingAny(s,t,c,m[1]);if(m=raw.match(/^traceroute host (\S+)$/i))return traceAny(s,t,c,m[1]);
  if(/^show (devices|jobs)/i.test(raw))return'(랩 모델: 관리 대상 장비는 계산하지 않습니다)';
  return`Unknown command: ${raw.split(/\s+/)[0]}`},
 words:['configure','set','deviceconfig','system','ip-address','netmask','default-gateway','hostname','commit','show','info','interface','management','ping','host','exit'],
 help:'Panorama: configure → set deviceconfig system ip-address 10.0.0.40 netmask 255.255.255.0 default-gateway 10.0.0.1 → set deviceconfig system hostname pano1 → commit → exit\n  show system info · show interface management · ping host 10.0.0.1 · traceroute host 10.0.0.1'});
/* FortiManager · FortiAnalyzer · FortiAuthenticator */
vnd6('fortimgr',{name:'FortiManager / FortiAnalyzer (FortiOS 방식)',short:'FortiMgr',os:[],host:true,port:i=>'port'+(i+1),
 promptFn:s=>{const S=S4(s),h=host4(s),f=(S.fm||[]).at(-1);return f?`${h} (${f.k||f.p.split(' ').at(-1)}) # `:`${h} # `},
 confFn:(t,id)=>{const c=t.lab.cfg[id];return['config system global',`    set hostname "${c.host}"`,'end','config system interface',...Object.entries(c.ports).flatMap(([k,p])=>[`    edit "${k}"`,...(p.ip?[`        set ip ${p.ip} ${maskOf(p.len)}`,'        set allowaccess ping https ssh']:[]),'    next']),'end',...(c.dgw?['config system route','    edit 1',`        set device "${Object.keys(c.ports)[0]}"`,`        set gateway ${c.dgw}`,'    next','end']:[])].join('\n')},
 cli:(s,t,c,line)=>{const S=S4(s);S.fm=S.fm||[];const raw=line.trim();if(!raw)return'';if(raw==='?')return labHelp(s);const w=(raw.match(/"[^"]*"|\S+/g)||[]).map(qv),k=w[0],top=S.fm.at(-1);
  if(k==='config'){const p=w.slice(1).join(' ');if(!['system interface','system route','system global','system dns','system ntp','system admin user'].includes(p))return`command parse error before '${w[1]}'`;S.fm.push({p,e:{}});return''}
  if(k==='edit'){if(!top)return'command parse error';if(top.p==='system interface'&&!c.ports[w[1]])return`entry not found in datasource (포트: ${Object.keys(c.ports).join(', ')})`;S.fm.push({p:top.p,k:w[1],e:{}});return''}
  if(k==='set'){if(!top)return"command parse error before 'set'";top.e[w[1]]=w.slice(2);if(top.p==='system global'&&w[1]==='hostname'){c.host=w[2];labChanged(t)}return''}
  if(k==='next'||k==='end'){const L=k==='next'?[S.fm.pop()]:S.fm.splice(0);for(const f of L.filter(Boolean)){if(f.p==='system interface'&&f.k&&f.e.ip){const x=ipLen(f.e.ip[0],f.e.ip[1]);if(x)hostIp(s,f.k,x.ip,x.len)}if(f.p==='system route'&&f.e.gateway){c.dgw=f.e.gateway[0];labChanged(t)}}return''}
  if(k==='exit'&&!S.fm.length)return'__close__';
  if(S.fm.length)return`command parse error before '${k}'`;
  if(/^get system status$/.test(raw)){const n=t.nodes.find(x=>x.id===s.node.id)||s.node;return`Platform Type                   : ${n.model||'FortiManager'}\nVersion                         : v7.4.5-build2464 (GA)\nHostname                        : ${host4(s)}\n(FabricOps 랩 모델 — 실제 OS 아님)`}
  if(/^(show|get) system interface$/.test(raw))return cfgTextOf(t,s.node.id).split('\n').filter((x,i,a)=>true).join('\n');
  if(/^(show|get) system route$/.test(raw))return c.dgw?`== [ 1 ]\nseq_num: 1   device: ${Object.keys(c.ports)[0]}   dst: 0.0.0.0 0.0.0.0   gateway: ${c.dgw}`:'';
  if(k==='execute'&&w[1]==='ping')return pingAny(s,t,c,w[2]);if(k==='execute'&&w[1]==='traceroute')return traceAny(s,t,c,w[2]);
  return'command parse error'},
 words:['config','system','interface','route','global','edit','set','ip','allowaccess','gateway','device','hostname','next','end','get','status','show','execute','ping','traceroute','exit'],
 help:'FortiManager/Analyzer: config system interface → edit "port1" → set ip 10.0.0.50 255.255.255.0 → set allowaccess ping https ssh → next → end\n  config system route → edit 1 → set device "port1" → set gateway 10.0.0.1 → end · config system global → set hostname FMG1 → end\n  get system status · show system interface · execute ping 10.0.0.1'});
/* Check Point Smart-1 (Gaia clish) */
vnd6('gaiamgr',{name:'Check Point Gaia (clish · 관리 서버)',short:'Gaia',os:[],host:true,port:i=>'eth'+i,
 promptFn:s=>S4(s).ex?`[Expert@${host4(s)}:0]# `:`${host4(s)}> `,
 confFn:(t,id)=>{const c=t.lab.cfg[id];return[`set hostname ${c.host}`,...Object.entries(c.ports).filter(([,p])=>p.ip).map(([k,p])=>`set interface ${k} ipv4-address ${p.ip} mask-length ${p.len}`),...(c.dgw?[`set static-route default nexthop gateway address ${c.dgw} on`]:[])].join('\n')},
 cli:(s,t,c,line)=>{const S=S4(s);const raw=line.trim();if(!raw)return'';if(raw==='?')return labHelp(s);let m;
  if(S.ex){if(/^exit$/.test(raw)){S.ex=false;return''}return linux2(s,t,c,raw,S,{osn:'Gaia R81.20'})}
  if(/^(exit|quit)$/.test(raw))return'__close__';if(/^expert$/.test(raw)){S.ex=true;return'Enter expert password: (랩: 생략)'}
  if(m=raw.match(/^set interface (\S+) ipv4-address (\S+) (mask-length|subnet-mask) (\S+)$/)){const pn=c.ports[m[1]]?m[1]:null;if(!pn)return`Interface ${m[1]} does not exist (포트: ${Object.keys(c.ports).join(', ')})`;const L=m[3]==='mask-length'?+m[4]:maskLen(m[4]);if(L==null||ip2n(m[2])==null)return'Invalid value';return hostIp(s,pn,m[2],L)}
  if(m=raw.match(/^set interface (\S+) state (on|off)$/)){const p=c.ports[m[1]];if(!p)return`Interface ${m[1]} does not exist`;p.shut=m[2]==='off';labChanged(t);return''}
  if(m=raw.match(/^set static-route default nexthop gateway address (\S+) (on|off)$/)){c.dgw=m[2]==='on'?m[1]:'';labChanged(t);return''}if(/^set static-route default off$/.test(raw)){c.dgw='';labChanged(t);return''}
  if(m=raw.match(/^set hostname (\S+)$/)){c.host=m[1];labChanged(t);return''}
  if(m=raw.match(/^show interface (\S+)$/)){const p=c.ports[m[1]];if(!p)return`Interface ${m[1]} does not exist`;return`state ${p.shut?'off':'on'}\nmac-addr ${macOf(s.node.id+m[1])}\ntype ethernet\nlink-state ${p.link?'link up':'link down'}\nmtu 1500\nauto-negotiation on\nipv4-address ${p.ip?p.ip+'/'+p.len:'Not configured'}`}
  if(/^show interfaces( all)?$/.test(raw))return Object.keys(c.ports).join(' ');
  if(/^show route( static)?$/.test(raw))return(c.dgw?`S         0.0.0.0/0           via ${c.dgw}, ${Object.keys(c.ports)[0]}, cost 0, age 120\n`:'')+Object.entries(c.ports).filter(([,p])=>p.ip).map(([k,p])=>`C         ${n2ip(netOf(p.ip,p.len))}/${p.len}          is directly connected, ${k}`).join('\n');
  if(/^show version all$/.test(raw))return`Product version Check Point Gaia R81.20\nOS build 631\nOS kernel version 3.10.0-1160.15.2cpx86_64\nOS edition 64-bit\n(FabricOps 랩 모델 — 실제 OS 아님)`;
  if(/^show configuration$/.test(raw))return cfgTextOf(t,s.node.id);if(/^save config$/.test(raw))return'';
  if(m=raw.match(/^ping (\S+)$/))return pingAny(s,t,c,m[1]);if(m=raw.match(/^traceroute (\S+)$/))return traceAny(s,t,c,m[1]);
  return`CLINFR0329  Invalid command:'${raw}'.`},
 words:['set','interface','ipv4-address','mask-length','subnet-mask','state','on','off','static-route','default','nexthop','gateway','address','hostname','show','interfaces','all','route','version','configuration','save','config','expert','ping','exit'],
 help:'Gaia clish: set interface eth0 ipv4-address 10.0.0.60 mask-length 24 · set interface eth0 state on · set static-route default nexthop gateway address 10.0.0.1 on\n  set hostname smart1 · show interface eth0 · show route · show version all · save config · expert (bash) · ping · exit'});
/* Huawei AirEngine WLC (VRP) */
vnd6('airengine',{name:'Huawei AirEngine WLC (VRP)',short:'VRP AC',os:[],host:true,port:i=>'GigabitEthernet0/0/'+i,
 promptFn:s=>{const S=S4(s),h=host4(s);return S.sv?(S.ifn?`[${h}-${S.ifn}]`:`[${h}]`):`<${h}>`},
 confFn:(t,id)=>bmcConfText(t,id,(ip,m,g,h)=>`sysname ${h}\n#\ninterface Vlanif${X6(t.lab.cfg[id]).vv||1}\n ip address ${ip} ${m}\n#\nip route-static 0.0.0.0 0.0.0.0 ${g}\n#\nreturn`),
 cli:(s,t,c,line)=>{const S=S4(s);const raw=line.trim();if(!raw)return'';if(raw==='?')return labHelp(s);let m;
  if(/^system-view$/i.test(raw)){S.sv=true;return'Enter system view, return user view with return command.'}
  if(/^return$/i.test(raw)){S.sv=false;S.ifn=null;return''}
  if(/^quit$/i.test(raw)){if(S.ifn){S.ifn=null;return''}if(S.sv){S.sv=false;return''}return'__close__'}
  if(/^display version$/i.test(raw))return`Huawei Versatile Routing Platform Software\nVRP (R) software, Version 5.170 (AirEngine9700-M1 V200R024C00)\nCopyright (C) 2011-2024 HUAWEI TECH CO., LTD\n(FabricOps 랩 모델 — 실제 OS 아님)`;
  if(/^display ip interface brief$/i.test(raw)){const st=bmcStat(s);return`Interface                         IP Address/Mask      Physical   Protocol\nVlanif${X6(c).vv||1}                           ${st.ip==='0.0.0.0'?'unassigned':st.ip+'/'+maskLen(st.mask)}       up         up`}
  if(/^display ip routing-table$/i.test(raw))return`Route Flags: R - relay, D - download to fib\n Destination/Mask    Proto   Pre  Cost      Flags NextHop         Interface\n        0.0.0.0/0   Static  60   0           RD   ${bmcStat(s).gw.padEnd(16)}Vlanif${X6(c).vv||1}`;
  if(/^display current-configuration$/i.test(raw))return cfgTextOf(t,s.node.id);if(/^save$/i.test(raw))return'The current configuration will be written to the device. Continue? [Y/N]:y\nSave the configuration successfully.';
  if(m=raw.match(/^ping (\S+)$/i))return pingAny(s,t,c,m[1]);if(m=raw.match(/^tracert (\S+)$/i))return traceAny(s,t,c,m[1]);
  if(!S.sv)return`Error: Unrecognized command found at '^' position.`;
  if(m=raw.match(/^interface vlanif\s*(\d+)$/i)){X6(c).vv=+m[1];S.ifn='Vlanif'+m[1];return''}if(m=raw.match(/^interface (\S+)$/i)){S.ifn=m[1];return''}
  if(S.ifn&&(m=raw.match(/^ip address (\S+) (\S+)$/i))){const L=/^\d+$/.test(m[2])?+m[2]:maskLen(m[2]);if(L==null)return'Error: Wrong parameter found';const e=bmcSet(s,m[1],maskOf(L));return e?'Error: '+e:''}
  if(m=raw.match(/^ip route-static 0\.0\.0\.0 (?:0|0\.0\.0\.0) (\S+)$/i)){const e=bmcSet(s,null,null,m[1]);return e?'Error: '+e:''}
  if(m=raw.match(/^sysname (\S+)$/i)){c.host=m[1];labChanged(t);return''}
  if(/^(vlan|port|wlan|capwap|undo|stelnet|ssh|aaa|ntp)/i.test(raw))return'';return`Error: Unrecognized command found at '^' position.`},
 words:['system-view','interface','Vlanif','ip','address','route-static','sysname','display','version','brief','routing-table','current-configuration','save','quit','return','ping','tracert'],
 help:'AirEngine WLC(VRP): system-view → sysname AC1 → interface Vlanif10 → ip address 10.0.10.5 255.255.255.0 (또는 24) → quit → ip route-static 0.0.0.0 0.0.0.0 10.0.10.1 → return → save\n  display ip interface brief · display ip routing-table · display version · display current-configuration · ping · tracert'});
/* Arista CloudVision (CVP) — AlmaLinux 기반 */
vnd6('cvp',{name:'Arista CloudVision Portal (Linux)',short:'CVP',os:[],host:true,port:i=>'eth'+i,
 promptFn:s=>`[root@${host4(s)} ~]# `,confFn:(t,id)=>V4.linux.confFn(t,id),
 cli:(s,t,c,line)=>{const raw=line.trim();if(/^cvpi status( all)?$/.test(raw))return'Executing command. This may take some time...\nCVP Cluster: Healthy (랩 모델)';if(/^exit$/.test(raw))return'__close__';return linux2(s,t,c,raw,S4(s),{osn:'AlmaLinux 9 (CloudVision Portal 2024.3)'})},
 words:V4.linux.words.concat(['cvpi','status']),help:'CVP: ip a · nmcli con mod eth0 ipv4.addresses 10.0.0.70/24 ipv4.gateway 10.0.0.1 ipv4.method manual → nmcli con up eth0 · ip route · cvpi status all · ping · exit'});

/* ======================= 방언 결정 (최종) ======================= */
const OS6={'FortiAP':'fortiap','FortiSwitchOS':'fortisw','Mist':'mistap','Ruckus':'ruckusap'};
{const _d=dialectOf;dialectOf=function(n,c){if(c?.os&&(V4[c.os]||DIALECTS[c.os]))return _d(n,c);const e=effN(n);if(!e)return _d(n,c);
 if(KINDOF(e)==='host'){const h=hostDia(e);if(h)return h}
 const td=typeDia(e);if(td)return td;if(OS6[e.os])return OS6[e.os];return _d(e,c)}}
{const _p=portName;portName=function(n,i){const e=effN(n);if(!e)return _p(n,i);let k=null;
 if(KINDOF(e)==='host')k=hostDia(e);else k=typeDia(e)||OS6[e.os]||null;
 if(k&&V4[k]?.port)return V4[k].port(i,e);return _p(e,i)}}

/* 벤더 · OS가 바뀌면 (아직 설정이 없을 때) 포트 이름도 그 벤더 방식으로 바꿉니다 */
const cfgBlank=c=>!Object.values(c.ports).some(p=>p.ip||p.mode==='trunk'||(p.vlan&&p.vlan!==1)||p.desc)&&!Object.values(c.svis||{}).some(v=>v.ip)&&!Object.keys(c.subifs||{}).length&&!c.routes.length&&!c.ospf&&!c.bgp&&!c.dgw&&!Object.keys(c.loops||{}).length&&!c._al&&!c._pl&&!c._f5&&!c._ns&&!c._sr&&!c._fsw;
{const _s=labSync;labSync=function(t){const L=_s(t);for(const n of t.nodes){const c=L.cfg[n.id];if(!c)continue;const N=Object.keys(c.ports).length;if(!N)continue;const sig=[n.vendor,n.model,n.os,n.type,N,c.os||''].join('|');if(c._pn===sig)continue;c._pn=sig;if(!cfgBlank(c))continue;
  const want=[];for(let i=0;i<N;i++)want.push(portName(n,i));const have=Object.keys(c.ports);if(have.every(p=>want.includes(p)))continue;
  const lbl=l=>String((l.a===n.id?l.a_if:l.b_if)||'').trim();const np={};let i=0;
  for(const[k,p]of Object.entries(c.ports)){const l=t.links.find(x=>x.id===p.link);if(l&&lbl(l)){np[k]=p;continue}let nm;do{nm=portName(n,i++)}while(np[nm]);np[nm]=p}
  if(Object.keys(np).length===N)c.ports=np}
 return L}}

/* 속성 패널: 벤더만 바꿔도 OS를 맞추고, OS 목록에 카탈로그 전체 + 서버 OS 표시 */
const OS_LIST=['',...[...OS_ALL].sort((a,b)=>a.localeCompare(b)),'Ubuntu 24.04','Rocky Linux 9','VMware ESXi','Windows Server 2022','Windows 11'];
window.FO_OS_LIST=OS_LIST;window.catGuessOs=catGuessOs;
