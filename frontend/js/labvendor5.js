/* FabricOps · 벤더별 랩 CLI 3차 (어플라이언스 · 서버 BMC · 국산 보안장비)
   F5 TMOS(tmsh) · NetScaler · SonicWall SonicOS · Sophos SFOS · Dell iDRAC · HPE iLO · Lenovo XCC · Cisco CIMC · ISE · FMC · ClearPass · SmartZone · Genian
   Meraki · UniFi · Ruckus AP · SECUI · SNIPER · AhnLab TrusGuard · DefensePro
   실제 장비 OS가 아닌 학습용 모델입니다. */
'use strict';

/* ---------------- 리눅스식 진단 셸 (Sophos 고급 셸 · Ruckus AP 등) ---------------- */
function linuxCli(s,t,c,line,S){const raw=line.trim();if(!raw)return'';const w=raw.split(/\s+/),k=w[0];const P=portsInfo(s);
 if(k==='exit'||k==='logout')return'__close__';
 if(k==='hostname')return host4(s);if(k==='whoami')return'root';if(k==='uname')return'Linux '+host4(s)+' 4.14.200 #1 SMP x86_64 GNU/Linux';
 if(k==='ifconfig'){if(w.length>=3){const ifn=w[1],pn=P.find(x=>x.name===ifn)?.name;if(!pn)return`ifconfig: SIOCSIFADDR: No such device ${ifn}`;
   if(w[2]==='down'||w[2]==='up'){c.ports[pn].shut=w[2]==='down';labChanged(t);return''}
   const mi=w.indexOf('netmask'),ip=w[2];let len=24;if(ip.includes('/')){const[a,b]=ip.split('/');return ipOnPort(s,pn,a,+b)}
   if(mi>0)len=maskLen(w[mi+1])??24;return ipOnPort(s,pn,ip,len)}
  const L=w[1]?P.filter(x=>x.name===w[1]):P;if(!L.length)return`${w[1]}: error fetching interface information: Device not found`;
  return L.map(x=>`${x.name.padEnd(10)}Link encap:Ethernet  HWaddr ${macOf(s.node.id)}\n          ${x.ip?`inet addr:${x.ip}  Bcast:${n2ip((netOf(x.ip,x.len)|(~lenMask(x.len)>>>0))>>>0)}  Mask:${maskOf(x.len)}`:'(no IPv4 address)'}\n          ${x.up?'UP BROADCAST RUNNING MULTICAST':'BROADCAST MULTICAST'}  MTU:1500  Metric:1`).join('\n\n')}
 if(k==='ip'){const r=w.slice(1).join(' ');
  if(/^(-br\s+)?a(ddr(ess)?)?( show)?$/.test(r))return P.map((x,i)=>`${i+1}: ${x.name}: <BROADCAST,MULTICAST${x.up?',UP,LOWER_UP':''}> mtu 1500\n    link/ether ${macOf(s.node.id)} brd ff:ff:ff:ff:ff:ff${x.ip?`\n    inet ${x.ip}/${x.len} scope global ${x.name}`:''}`).join('\n');
  if(/^r(oute)?( show)?$/.test(r)){const R=c.kind==='host'?[]:ribOf(s);return(c.dgw?`default via ${c.dgw}\n`:'')+R.map(e=>e.src==='C'?`${e.p}/${e.l} dev ${e.nhs[0]?.ifn||''} proto kernel scope link`:`${e.p}/${e.l} via ${e.nhs[0]?.ip||''}`).join('\n')}
  let m;if(m=r.match(/^r(?:oute)? (add|del|delete) default via (\S+)/))return routeAny(s,'0.0.0.0','0.0.0.0',m[2],m[1]!=='add');
  if(m=r.match(/^r(?:oute)? (add|del|delete) (\S+) via (\S+)/)){const x=cidr(m[2]);if(!x)return'Error: inet prefix is expected rather than "'+m[2]+'".';return routeAny(s,n2ip(netOf(x.ip,x.len)),maskOf(x.len),m[3],m[1]!=='add')}
  return'Usage: ip [ OPTIONS ] OBJECT { COMMAND | help }'}
 if(k==='route'){if(w[1]==='add'&&w[2]==='default'&&w[3]==='gw')return routeAny(s,'0.0.0.0','0.0.0.0',w[4]);
  if(w[1]==='del'&&w[2]==='default')return routeAny(s,'0.0.0.0','0.0.0.0',c.dgw||'0.0.0.0',true);
  const R=c.kind==='host'?[]:ribOf(s);return'Kernel IP routing table\nDestination     Gateway         Genmask         Flags Metric Ref    Use Iface\n'+(c.dgw?`0.0.0.0         ${c.dgw.padEnd(16)}0.0.0.0         UG    0      0        0 ${P[0]?.name||''}\n`:'')+R.map(e=>`${e.p.padEnd(16)}${(e.nhs[0]?.ip||'0.0.0.0').padEnd(16)}${maskOf(e.l).padEnd(16)}${e.src==='C'?'U ':'UG'}    0      0        0 ${e.nhs[0]?.ifn||''}`).join('\n')}
 if(k==='ping')return pingAny(s,t,c,w.at(-1));if(k==='traceroute'||k==='tracert')return traceAny(s,t,c,w.at(-1));
 if(k==='arp')return iosShow(s,'show arp');
 return`-sh: ${k}: not found`}

/* ======================= F5 BIG-IP (TMOS · tmsh) ======================= */
const f5Of=c=>c._f5||(c._f5={vlans:{},selfs:{},routes:{},objs:[]});
function f5Parse(rest){const o={};const ib=rest.match(/interfaces add \{(.*)\}\s*(?:tag|$)/);if(ib){o.ifs={};for(const m of ib[1].matchAll(/(\S+)\s*\{\s*(tagged|untagged)\s*\}/g))o.ifs[m[1]]=m[2]==='tagged'}
 const kv=rest.replace(/\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g,' ').trim().split(/\s+/);for(let i=0;i<kv.length;i++)o[kv[i]]=kv[i+1];return o}
function f5Apply(s,name){const c=CFG4(s),F=f5Of(c),sf=F.selfs[name];if(!sf)return'';const v=F.vlans[sf.vlan];if(!v)return`01070734:3: 가상 LAN ${sf.vlan} 이(가) 없습니다`;const x=cidr(sf.addr);if(!x)return'';
 const ps=Object.keys(v.ifs||{});const un=ps.find(p=>!v.ifs[p]&&c.ports[p]);if(un)return ipOnPort(s,un,x.ip,x.len);
 const tg=ps.find(p=>v.ifs[p]&&c.ports[p]);if(tg){if(c.kind==='host')return ipOnPort(s,tg,x.ip,x.len);
  return ERR4(run4(s,[`interface ${tg}.${v.tag}`,`encapsulation dot1q ${v.tag}`,`ip address ${x.ip} ${maskOf(x.len)}`,'no shutdown']))}
 return`01070734:3: VLAN ${sf.vlan} 에 연결된 포트가 없습니다 (먼저 interfaces add 로 케이블이 연결된 포트를 지정)`}
const f5Role='Active',f5Mode='Standalone';
vnd4('tmos',{name:'F5 BIG-IP TMOS (tmsh)',short:'TMOS',os:['TMOS'],host:true,port:i=>'1.'+(i+1),
 promptFn:s=>{const S=S4(s),h=host4(s);return S.tm?`root@(${h})(cfg-sync ${f5Mode})(${f5Role})(/Common)(tmos)#`:`[root@${h}:${f5Role}:${f5Mode}] config # `},
 motd:'tmsh 로 들어가려면 tmsh 를 입력하세요',
 confFn:(t,id)=>{const c=t.lab.cfg[id],F=f5Of(c),L=[`sys global-settings {\n    hostname ${c.host}\n}`];
  for(const[n,v]of Object.entries(F.vlans))L.push(`net vlan ${n} {\n    interfaces {\n${Object.entries(v.ifs||{}).map(([p,tg])=>`        ${p} {\n            ${tg?'tagged':'untagged'}\n        }`).join('\n')}\n    }\n    tag ${v.tag}\n}`);
  for(const[n,sf]of Object.entries(F.selfs))L.push(`net self ${n} {\n    address ${sf.addr}\n    allow-service {\n        default\n    }\n    traffic-group traffic-group-local-only\n    vlan ${sf.vlan}\n}`);
  for(const[n,r]of Object.entries(F.routes))L.push(`net route ${n} {\n    ${r.net==='default'?'gw':'gw'} ${r.gw}\n    network ${r.net}\n}`);
  for(const o of F.objs)L.push(o);return L.join('\n')},
 cli:(s,t,c,line)=>{const raw=line.trim();if(!raw)return'';if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);const S=S4(s),F=f5Of(c);
  if(!S.tm){if(/^tmsh$/i.test(raw)){S.tm=true;return''}const m=raw.match(/^tmsh\s+(.+)$/i);if(m){const was=S.tm;S.tm=true;const o=V4.tmos.cli(s,t,c,m[1]);S.tm=was;return o}
   if(/^(exit|logout)$/.test(raw))return'__close__';const w=raw.split(/\s+/);
   if(w[0]==='ping')return pingAny(s,t,c,w.at(-1));if(w[0]==='traceroute')return traceAny(s,t,c,w.at(-1));if(w[0]==='hostname')return host4(s);if(w[0]==='uname')return'Linux '+host4(s)+' 3.10.0-862.14.4.el7.ve.x86_64 #1 SMP x86_64 GNU/Linux';
   return`-bash: ${w[0]}: command not found (tmsh 를 입력하세요)`}
  if(/^(quit|exit)$/i.test(raw)){S.tm=false;return''}
  const E=()=>`01070712:3: Syntax Error: "${raw}"  (? 로 목록)`;let m;
  if(m=raw.match(/^modify sys global-settings hostname (\S+)$/i))return ERR4(c.kind==='host'?(c.host=m[1],labChanged(t),[]):run4(s,[`hostname ${m[1]}`]));
  if(m=raw.match(/^create net vlan (\S+)(.*)$/i)){const o=f5Parse(m[2]);if(F.vlans[m[1]])return`01070711:3: 이미 존재합니다: ${m[1]}`;F.vlans[m[1]]={tag:+o.tag||0,ifs:o.ifs||{}};labChanged(t);return''}
  if(m=raw.match(/^modify net vlan (\S+) (.*)$/i)){const v=F.vlans[m[1]];if(!v)return`01020036:3: net vlan ${m[1]} 이(가) 없습니다`;const o=f5Parse(m[2]);if(o.ifs)Object.assign(v.ifs,o.ifs);if(o.tag)v.tag=+o.tag;labChanged(t);return''}
  if(m=raw.match(/^delete net vlan (\S+)$/i)){delete F.vlans[m[1]];labChanged(t);return''}
  if(m=raw.match(/^create net self (\S+)(.*)$/i)){const o=f5Parse(m[2]);if(!o.address||!o.vlan)return'01070710:3: address 와 vlan 이 필요합니다';if(!cidr(o.address))return'01070711:3: address 는 10.0.0.1/24 형식입니다';F.selfs[m[1]]={addr:o.address,vlan:o.vlan};const e=f5Apply(s,m[1]);if(e){delete F.selfs[m[1]];return e}labChanged(t);return''}
  if(m=raw.match(/^delete net self (\S+)$/i)){delete F.selfs[m[1]];labChanged(t);return''}
  if(m=raw.match(/^create net route (\S+)(.*)$/i)){const o=f5Parse(m[2]);const gw=o.gw||o.gateway,net=m[1]==='default'?'default':(o.network||'default');if(!gw)return'01070710:3: gw 가 필요합니다';const x=net==='default'?{ip:'0.0.0.0',len:0}:cidr(net);if(!x)return'01070711:3: network 형식 오류';F.routes[m[1]]={net,gw};return routeAny(s,n2ip(netOf(x.ip,x.len)),maskOf(x.len),gw)}
  if(m=raw.match(/^delete net route (\S+)$/i)){const r=F.routes[m[1]];if(r){const x=r.net==='default'?{ip:'0.0.0.0',len:0}:cidr(r.net);routeAny(s,n2ip(netOf(x.ip,x.len)),maskOf(x.len),r.gw,true);delete F.routes[m[1]]}return''}
  if(/^create ltm (node|pool|virtual|monitor|profile|snat|snatpool|rule|virtual-address)\b/i.test(raw)){F.objs.push(raw.replace(/^create /i,'').replace(/^(\S+ \S+ \S+)\s*/,'$1 {\n    ')+(/\{/.test(raw)?'':'\n}'));labChanged(t);return''}
  if(/^(save sys config|save sys config partitions all)$/i.test(raw))return'Saving running configuration...\n  /config/bigip.conf\n  /config/bigip_base.conf\nSaving Ethernet map ...done\nSaving PCI map ...done\nSaving compat map ...done';
  if(/^(load sys config|modify sys|create auth|modify auth|create sys|modify ltm|modify net)/i.test(raw))return'';
  if(/^show sys version$/i.test(raw))return`Sys::Version\nMain Package\n  Product     BIG-IP\n  Version     17.1.1.2\n  Build       0.0.10\n  Edition     Point Release 2\n  Date        Fri Jan 12 18:27:55 PST 2024\n(FabricOps 랩 모델 — 실제 OS 아님)`;
  if(/^show sys failover$/i.test(raw))return'Failover active';
  if(/^show net interface$/i.test(raw)||/^show net interface\b/i.test(raw))return'--------------------------------------------------------------------\nNet::Interface\nName  Status  Bits    Bits   Pkts   Pkts  Drops  Errs  Media\n                          In    Out     In    Out\n--------------------------------------------------------------------\n'+portsInfo(s).map(x=>`${x.name.padEnd(6)}${(x.up?'up':'down').padEnd(8)}0      0      0      0      0     0  ${x.up?'1000T-FD':'none'}`).join('\n');
  if(/^list net vlan( \S+)?$/i.test(raw))return Object.entries(F.vlans).map(([n,v])=>`net vlan ${n} {\n    interfaces {\n${Object.entries(v.ifs||{}).map(([p,tg])=>`        ${p} {\n            ${tg?'tagged':'untagged'}\n        }`).join('\n')}\n    }\n    tag ${v.tag}\n}`).join('\n');
  if(/^list net self( \S+)?$/i.test(raw))return Object.entries(F.selfs).map(([n,sf])=>`net self ${n} {\n    address ${sf.addr}\n    allow-service {\n        default\n    }\n    traffic-group traffic-group-local-only\n    vlan ${sf.vlan}\n}`).join('\n');
  if(/^list net route$/i.test(raw)||/^show net route$/i.test(raw)){const R=c.kind==='host'?[]:ribOf(s);return'------------------------------------------------------------------------\nSys::IP Routes\nDestination         Gateway          Type     Interface\n------------------------------------------------------------------------\n'+R.map(e=>`${(e.p+'/'+e.l).padEnd(20)}${(e.nhs[0]?.ip||'').padEnd(17)}${(e.src==='C'?'connected':'static').padEnd(9)}${e.nhs[0]?.ifn||''}`).join('\n')}
  if(m=raw.match(/^(?:list|show) ltm (node|pool|virtual|monitor)(?: .*)?$/i))return F.objs.filter(o=>o.startsWith('ltm '+m[1])).join('\n')||`(ltm ${m[1]} 없음)`;
  if(/^(list|show) (sys hostname|sys global-settings)$/i.test(raw))return`sys global-settings {\n    hostname ${host4(s)}\n}`;
  if(/^(list|show) net arp$/i.test(raw))return iosShow(s,'show arp');
  if(/^(list|show) (sys|ltm|net|cm|auth)\b/i.test(raw))return'';
  return E()},
 words:['tmsh','create','modify','delete','list','show','save','net','vlan','self','route','interfaces','add','tag','tagged','untagged','address','gw','network','ltm','node','pool','virtual','sys','config','global-settings','hostname','quit'],
 help:'tmsh: create net vlan VLAN10 interfaces add { 1.1 { untagged } } tag 10   (태그 포트: { 1.1 { tagged } })\n  create net self SELF10 address 10.0.10.1/24 vlan VLAN10 allow-service default · create net route default gw 10.0.0.2 · create net route R1 network 10.1.0.0/16 gw 10.0.0.2\n  create ltm node N1 address 10.1.1.10 · create ltm pool P1 members add { 10.1.1.10:80 } monitor http · create ltm virtual VS1 destination 10.0.10.100:80 pool P1 ip-protocol tcp profiles add { http }\n  list net vlan · list net self · list net route · show net interface · list ltm virtual · show sys version · save sys config · quit\n  (VIP · 풀은 문구로 저장되며 부하분산 동작은 계산하지 않습니다)'});

/* ======================= Citrix NetScaler (ADC) ======================= */
const nsOf=c=>c._ns||(c._ns={vlans:{},ips:[],objs:[]});
vnd4('netscaler',{name:'Citrix NetScaler ADC',short:'NetScaler',os:['NetScaler'],port:i=>'1/'+(i+1),
 promptFn:()=>'> ',
 confFn:(t,id)=>{const c=t.lab.cfg[id],N=nsOf(c),L=['#NS14.1 Build 43.50',`set ns config -IPAddress ${N.nsip||'0.0.0.0'} -netmask ${N.nsmask||'255.255.255.0'}`,`set ns hostname ${c.host}`];
  for(const[v,x]of Object.entries(N.vlans)){L.push(`add vlan ${v}`);for(const[p,tg]of Object.entries(x.ifs))L.push(`bind vlan ${v} -ifnum ${p}${tg?' -tagged':''}`);if(x.ip)L.push(`bind vlan ${v} -IPAddress ${x.ip} ${x.mask}`)}
  for(const i of N.ips)L.push(`add ns ip ${i.ip} ${i.mask} -type ${i.type}`);for(const r of c.routes)L.push(`add route ${r.p} ${maskOf(r.l)} ${r.nh||r.ifn}`);for(const o of N.objs)L.push(o);return L.join('\n')},
 cli:(s,t,c,line)=>{const raw=line.trim();if(!raw)return'';if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);const N=nsOf(c);const w=raw.split(/\s+/),k=w[0].toLowerCase();const DONE=' Done';const E=()=>'ERROR: Invalid command or syntax - '+raw;
  const flag=(n)=>{const i=w.findIndex(x=>x.toLowerCase()==='-'+n.toLowerCase());return i>=0?w[i+1]:null};
  if(k==='exit'||k==='quit'||k==='logout')return'__close__';if(k==='shell')return'';
  if(k==='ping')return pingAny(s,t,c,w.at(-1));if(k==='traceroute')return traceAny(s,t,c,w.at(-1));
  const first=Object.keys(c.ports)[0];
  if(k==='set'&&w[1]==='ns'&&w[2]==='config'){const ip=flag('IPAddress'),mk=flag('netmask');if(ip){N.nsip=ip;N.nsmask=mk||N.nsmask||'255.255.255.0';if(first){const e=ipOnPort(s,first,ip,maskLen(N.nsmask)??24);if(e)return'ERROR: '+e}labChanged(t)}return DONE}
  if(k==='set'&&w[1]==='ns'&&w[2]==='hostname'){return ERR4(c.kind==='host'?(c.host=w[3],labChanged(t),[]):run4(s,[`hostname ${w[3]}`]))||DONE}
  if(k==='add'&&w[1]==='vlan'){N.vlans[w[2]]=N.vlans[w[2]]||{ifs:{}};labChanged(t);return DONE}
  if(k==='rm'&&w[1]==='vlan'){delete N.vlans[w[2]];labChanged(t);return DONE}
  if(k==='bind'&&w[1]==='vlan'){const v=N.vlans[w[2]];if(!v)return`ERROR: No such resource [id, ${w[2]}]`;const ifn=flag('ifnum'),ip=flag('IPAddress');
   if(ifn){if(!c.ports[ifn])return`ERROR: 인터페이스 ${ifn} 에 케이블이 연결되어 있지 않습니다 (있는 포트: ${Object.keys(c.ports).join(', ')||'없음'})`;v.ifs[ifn]=w.some(x=>x.toLowerCase()==='-tagged')}
   if(ip){const mk=w[w.findIndex(x=>x.toLowerCase()==='-ipaddress')+2];const len=maskLen(mk);if(len==null)return'ERROR: Invalid netmask';v.ip=ip;v.mask=mk;
    const un=Object.keys(v.ifs).find(p=>!v.ifs[p]),tg=Object.keys(v.ifs).find(p=>v.ifs[p]),pn=un||tg||first;if(!pn)return'ERROR: VLAN 에 인터페이스가 없습니다';
    const e=un||c.kind==='host'?ipOnPort(s,pn,ip,len):ERR4(run4(s,[`interface ${pn}.${w[2]}`,`encapsulation dot1q ${w[2]}`,`ip address ${ip} ${mk}`,'no shutdown']));if(e)return'ERROR: '+e}
   labChanged(t);return DONE}
  if(k==='add'&&w[1]==='ns'&&w[2]==='ip'){const ip=w[3],mk=w[4],ty=(flag('type')||'SNIP').toUpperCase();if(ip2n(ip)==null||maskLen(mk)==null)return E();N.ips.push({ip,mask:mk,type:ty});
   if(ty==='SNIP'&&first&&!c.ports[first].ip){const e=ipOnPort(s,first,ip,maskLen(mk));if(e)return'ERROR: '+e}labChanged(t);return DONE}
  if(k==='add'&&w[1]==='route'){const x=ipMask(w[2],w[3]);if(!x)return E();return routeAny(s,w[2],w[3],w[4])||DONE}
  if(k==='rm'&&w[1]==='route')return routeAny(s,w[2],w[3],w[4],true)||DONE;
  if(/^(add|bind|set|enable|disable|link|unbind|rm)$/.test(k)&&/^(server|service|servicegroup|lb|cs|monitor|ns|ssl|authentication|responder|rewrite|cache|gslb|policy|vpn|system|cluster|ha)\b/.test(w[1]||'')){N.objs.push(raw);labChanged(t);return DONE}
  if(k==='save'&&w[1]==='ns')return DONE;
  if(k==='show'){const r=w.slice(1).join(' ').toLowerCase();
   if(/^ns version/.test(r))return'\tNetScaler NS14.1: Build 43.50.nc, Date: Jan 15 2024, 00:09:11   (64-bit)\n(FabricOps 랩 모델 — 실제 OS 아님)\n Done';
   if(/^ns ip$/.test(r)){const rows=[...(N.nsip?[{ip:N.nsip,ty:'NetScaler IP',mode:'Active'}]:[]),...N.ips.map(i=>({ip:i.ip,ty:i.type==='VIP'?'Virtual IP':i.type==='SNIP'?'SNIP':i.type,mode:'Active'}))];
    return'        Ipaddress        Traffic Domain  Type             Mode     Arp      Icmp     Vserver  State\n        ---------        --------------  ----             ----     ---      ----     -------  ------\n'+rows.map((x,i)=>`${i+1})`.padEnd(8)+`${x.ip.padEnd(17)}0               ${x.ty.padEnd(17)}${x.mode.padEnd(9)}Enabled  Enabled  NA       Enabled`).join('\n')+'\n Done'}
   if(/^(interface|interfaces)$/.test(r))return portsInfo(s).map((x,i)=>`${i+1})  Interface ${x.name} (10G Ethernet) #${i+1}\n\tflags=0x4003 <ENABLED, UP, UP>   MTU=1500, native vlan=1\n\tstate: ${x.up?'UP':'DOWN'}`).join('\n')+'\n Done';
   if(/^route$/.test(r)){const R=c.kind==='host'?[]:ribOf(s);return'        Network          Netmask          Gateway/OwnedIP  State        TD   Type\n        -------          -------          ---------------  -----        --   ----\n'+R.map((e,i)=>`${i+1})`.padEnd(8)+`${e.p.padEnd(17)}${maskOf(e.l).padEnd(17)}${(e.nhs[0]?.ip||'-').padEnd(17)}UP           0    ${e.src==='C'?'DIRECT':'STATIC'}`).join('\n')+'\n Done'}
   if(/^vlan$/.test(r))return Object.entries(N.vlans).map(([v,x],i)=>`${i+1})\tVLAN ID: ${v}\n\tInterfaces : ${Object.entries(x.ifs).map(([p,tg])=>p+(tg?' (tagged)':'')).join(', ')||'-'}\n\tIPs : ${x.ip||'-'}`).join('\n')+'\n Done';
   if(/^(ns runningconfig|runningconfig|ns running config)$/.test(r))return cfgTextOf(t,s.node.id);
   if(/^(lb vserver|service|server|servicegroup|cs vserver)/.test(r))return N.objs.filter(o=>o.toLowerCase().includes(r.split(' ')[0])).join('\n')||' Done';
   return E()}
  return E()},
 words:['add','set','bind','show','rm','save','ns','ip','vlan','route','server','service','lb','vserver','ifnum','tagged','IPAddress','netmask','type','SNIP','VIP','version','runningconfig','config','hostname'],
 help:'NetScaler: set ns config -IPAddress 10.0.0.5 -netmask 255.255.255.0 (NSIP) · add ns ip 10.0.10.1 255.255.255.0 -type SNIP · add vlan 10 · bind vlan 10 -ifnum 1/1 [-tagged] · bind vlan 10 -IPAddress 10.0.10.1 255.255.255.0\n  add route 0.0.0.0 0.0.0.0 10.0.0.2 · add server S1 10.1.1.10 · add service SVC1 S1 HTTP 80 · add lb vserver VS1 HTTP 10.0.10.100 80 · bind lb vserver VS1 SVC1 (문구로 저장)\n  show ns version · show ns ip · show interface · show route · show vlan · show ns runningconfig · save ns config · ping · traceroute'});

/* ======================= SonicWall SonicOS ======================= */
vnd4('sonicos',{name:'SonicWall SonicOS',short:'SonicOS',os:['SonicOS'],port:i=>'X'+i,
 promptFn:s=>{const S=S4(s),h=host4(s);if(S.m==='ip')return`(edit-${S.zone}-${S.mode}[${S.ifn}])# `;if(S.m==='if')return`(config-if[${S.ifn}])# `;if(S.m==='cfg')return`config(${h})# `;return`admin@${h}> `},
 confFn:(t,id)=>{const c=t.lab.cfg[id],L=[`hostname ${c.host}`];for(const[k,p]of Object.entries(c.ports)){const z=c._sw?.[k]?.zone||(k==='X1'?'WAN':'LAN');L.push(`interface ${k}`,`  ip-assignment ${z} static`,...(p.ip?[`    ip ${p.ip} netmask ${maskOf(p.len)}`]:[]),...(c._sw?.[k]?.gw?[`    gateway ${c._sw[k].gw}`]:[]),...(c._sw?.[k]?.mgmt||[]).map(m=>`  management ${m}`),'  exit')}return L.join('\n')},
 cli:(s,t,c,line)=>{const raw=line.trim();if(!raw)return'';if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);const S=S4(s),SW=c._sw||(c._sw={});const w=raw.split(/\s+/),k=w[0].toLowerCase();const E=()=>'% Invalid command: '+raw;
  if(k==='ping')return pingAny(s,t,c,w.at(-1));if(k==='traceroute')return traceAny(s,t,c,w.at(-1));
  if(k==='exit'||k==='end'){if(S.m==='ip'){S.m='if';return''}if(S.m==='if'){S.m='cfg';return''}if(S.m==='cfg'){S.m=null;return''}return'__close__'}
  if(!S.m){if(k==='configure'||k==='config'){S.m='cfg';return''}
   if(/^show\s+status$/i.test(raw))return`Model: ${s.node.model||'-'}\nFirmware Version: SonicOS Enhanced 7.1.1-7040\nSerial Number: 18B169000001\nHostname: ${host4(s)}\n(FabricOps 랩 모델 — 실제 OS 아님)`;
   if(/^show\s+interfaces?$/i.test(raw)||/^show\s+current-config$/i.test(raw)||/^show\s+route$/i.test(raw)){if(/route/i.test(raw)){const R=c.kind==='host'?[]:ribOf(s);return R.map(e=>`${(e.p+'/'+e.l).padEnd(20)}${e.nhs[0]?.ip||'directly connected'}`).join('\n')}
    if(/config/i.test(raw))return cfgTextOf(t,s.node.id);return'Interface  Zone   IP Address       Netmask          Link\n'+portsInfo(s).map(x=>`${x.name.padEnd(11)}${(SW[x.name]?.zone||(x.name==='X1'?'WAN':'LAN')).padEnd(7)}${(x.ip||'0.0.0.0').padEnd(17)}${(x.ip?maskOf(x.len):'0.0.0.0').padEnd(17)}${x.up?'Up':'Down'}`).join('\n')}
   return E()}
  if(S.m==='cfg'){let m;if(m=raw.match(/^interface (\S+)$/i)){const pn=Object.keys(c.ports).find(p=>p.toLowerCase()===m[1].toLowerCase());if(!pn)return`% 인터페이스 ${m[1]} 에 케이블이 연결되어 있지 않습니다 (있는 포트: ${Object.keys(c.ports).join(', ')||'없음'})`;S.ifn=pn;S.m='if';S.zone=SW[pn]?.zone||(pn==='X1'?'WAN':'LAN');S.mode='static';return''}
   if(m=raw.match(/^hostname (\S+)$/i)){c.host=m[1];labChanged(t);return'% 변경 후 commit 하세요'}if(k==='commit')return'% Applying changes...\n% Changes made.';
   if(/^(zone|address-object|service-object|access-rule|nat-policy|routing|vpn|dns|ntp|administration|user|log)\b/i.test(raw))return'';return E()}
  if(S.m==='if'){let m;if(m=raw.match(/^ip-assignment (\S+) (static|dhcp)$/i)){S.zone=m[1].toUpperCase();S.mode=m[2].toLowerCase();SW[S.ifn]=SW[S.ifn]||{};SW[S.ifn].zone=S.zone;S.m='ip';return''}
   if(k==='commit')return'% Applying changes...\n% Changes made.';if(/^management /i.test(raw)){SW[S.ifn]=SW[S.ifn]||{};(SW[S.ifn].mgmt=SW[S.ifn].mgmt||[]).includes(w[1])||SW[S.ifn].mgmt.push(w[1]);return''}return E()}
  if(S.m==='ip'){let m;if(m=raw.match(/^ip (\S+) netmask (\S+)$/i)){const len=maskLen(m[2]);if(len==null||ip2n(m[1])==null)return'% IP 또는 넷마스크 오류';S.pend={ip:m[1],len};return''}
   if(m=raw.match(/^gateway (\S+)$/i)){S.gw=m[1];return''}if(/^management /i.test(raw)){SW[S.ifn]=SW[S.ifn]||{};(SW[S.ifn].mgmt=SW[S.ifn].mgmt||[]).includes(w[1])||SW[S.ifn].mgmt.push(w[1]);return''}
   if(k==='commit'){let e='';if(S.pend){e=ipOnPort(s,S.ifn,S.pend.ip,S.pend.len);S.pend=null}if(!e&&S.gw){SW[S.ifn]=SW[S.ifn]||{};SW[S.ifn].gw=S.gw;e=routeAny(s,'0.0.0.0','0.0.0.0',S.gw);S.gw=null}return e||'% Applying changes...\n% Changes made.'}return E()}
  return E()},
 words:['configure','interface','ip-assignment','WAN','LAN','static','dhcp','ip','netmask','gateway','management','https','ssh','ping','commit','exit','show','status','interfaces','current-config'],
 motd:'admin 로그인 후 configure → interface X1 → ip-assignment WAN static → ip A netmask M → gateway G → commit',
 help:'SonicOS: configure · interface X1 → ip-assignment WAN static → ip 203.0.113.2 netmask 255.255.255.0 → gateway 203.0.113.1 → management https → commit → exit\n  interface X0 → ip-assignment LAN static → ip 192.168.1.1 netmask 255.255.255.0 → commit\n  (commit 해야 반영) · show status · show interfaces · show route · show current-config · ping · traceroute · exit'});

/* ======================= Sophos Firewall (SFOS) ======================= */
vnd4('sfos',{name:'Sophos Firewall (SFOS)',short:'SFOS',os:['SFOS'],port:i=>'Port'+(i+1),
 promptFn:s=>{const S=S4(s);if(S.m==='sh')return`[root@${host4(s)} /]# `;if(S.m==='con')return'console> ';if(S.w)return S.w.q;return'Select Menu Number [0-7]: '},
 confFn:(t,id)=>{const c=t.lab.cfg[id];return Object.entries(c.ports).map(([k,p])=>`network interface ${k} ip ${p.ip||'-'} netmask ${p.ip?maskOf(p.len):'-'}`).join('\n')||'(구성 없음)'},
 motd:'Sophos Firewall 콘솔 메뉴: 1 네트워크 설정 · 3 경로 · 4 Device Console · 5 Device Management → 3 Advanced Shell',
 cli:(s,t,c,line)=>{const raw=line.trim();const S=S4(s);if(!S.m&&!S.w&&S.m!==0)S.m='menu';
  const MENU='\nMain Menu\n\n    1.  Network  Configuration\n    2.  System   Configuration\n    3.  Route    Configuration\n    4.  Device Console\n    5.  Device Management\n    6.  VPN Management\n    7.  Shutdown/Reboot Device\n    0.  Exit\n';
  if(S.m==='sh'){if(/^(exit|logout)$/.test(raw)){S.m='menu';return MENU}return linuxCli(s,t,c,line,S)}
  if(S.m==='con'){const w=raw.split(/\s+/);if(/^(exit|quit)$/i.test(raw)){S.m='menu';return MENU}if(!raw)return'';
   if(/^show network interfaces?$/i.test(raw))return portsInfo(s).map(x=>`${x.name} Zonetype:${x.ip?'LAN':'UNBOUND'} MAC Address:${macOf(s.node.id)} MTU:1500\n  IP: ${x.ip||'-'}${x.ip?'/'+x.len:''}  Link: ${x.up?'Up':'Down'}\nSpeed:1000Mb/s Full Duplex Auto Negotiation:yes`).join('\n\n');
   if(/^show (routes|route)$/i.test(raw)){const R=c.kind==='host'?[]:ribOf(s);return R.map(e=>`${(e.p+'/'+e.l).padEnd(20)}via ${e.nhs[0]?.ip||'direct'} dev ${e.nhs[0]?.ifn||''}`).join('\n')||'(경로 없음)'}
   if(w[0]==='ping')return pingAny(s,t,c,w.at(-1));if(w[0]==='traceroute')return traceAny(s,t,c,w.at(-1));
   if(/^system\s+diagnostics/i.test(raw))return'Sophos Firewall V20.0.2 MR-2-Build378\n(FabricOps 랩 모델 — 실제 OS 아님)';
   return'Command not found. (사용 가능: show network interfaces · show routes · ping · traceroute · system diagnostics · exit)'}
  if(S.w){const W=S.w;if(W.step==='if'){const pn=Object.keys(c.ports).find(p=>p.toLowerCase()===raw.toLowerCase());if(!pn)return`${raw} 포트가 없습니다 (있는 포트: ${Object.keys(c.ports).join(', ')||'없음'})\n`+W.q;W.pn=pn;W.step='ip';W.q='Enter IPv4 address: ';return W.q}
   if(W.step==='ip'){if(ip2n(raw)==null)return'잘못된 IP 입니다\n'+W.q;W.ip=raw;W.step='mask';W.q='Enter netmask: ';return W.q}
   if(W.step==='mask'){const len=maskLen(raw);if(len==null)return'잘못된 넷마스크 입니다\n'+W.q;const e=ipOnPort(s,W.pn,W.ip,len);S.w=null;return(e||`Interface ${W.pn} 설정 완료: ${W.ip} ${raw}`)+'\n'+MENU}
   if(W.step==='gw'){const e=routeAny(s,'0.0.0.0','0.0.0.0',raw);S.w=null;return(ip2n(raw)==null?'잘못된 IP 입니다':e||`기본 게이트웨이 ${raw} 설정 완료`)+'\n'+MENU}}
  if(!raw)return MENU;
  if(raw==='0'||/^(exit|quit)$/i.test(raw))return'__close__';
  if(raw==='1'){S.w={step:'if',q:'Enter interface name (예: Port1): '};return'Interface Configuration\n'+S.w.q}
  if(raw==='3'){S.w={step:'gw',q:'Enter default gateway IP: '};return'Route Configuration\n'+S.w.q}
  if(raw==='4'){S.m='con';return'Sophos Firewall Console\n'}
  if(raw==='5'){S.m='dm';return'\nDevice Management\n    1. Reboot\n    2. Shutdown\n    3. Advanced Shell\n    0. Exit\n'}
  if(S.m==='dm'){if(raw==='3'){S.m='sh';return''}if(raw==='0'){S.m='menu';return MENU}return'Select Menu Number [0-3]'}
  if(raw==='2'||raw==='6'||raw==='7')return'(랩 모델: 이 메뉴는 지원하지 않습니다)\n'+MENU;
  return MENU},
 words:['show','network','interfaces','routes','ping','traceroute','system','diagnostics','ifconfig','route','exit'],
 help:'SFOS 메뉴: 1 Network Configuration(포트 · IP · 넷마스크 순서로 입력) · 3 Route Configuration(기본 게이트웨이) · 4 Device Console(show network interfaces · ping · traceroute) · 5 Device Management → 3 Advanced Shell(ifconfig Port3 10.0.0.1 netmask 255.255.255.0 up · route add default gw X · ping) · 0 Exit'});

/* ======================= 서버 BMC · 관리 어플라이언스 (host 종류) ======================= */
const bmcNet=s=>{const c=CFG4(s),e=Object.entries(c.ports)[0];return{c,pn:e?.[0],p:e?.[1]}};
function bmcSet(s,ip,mask,gw){const{c,pn,p}=bmcNet(s);if(!pn)return'연결된 포트가 없습니다';if(ip!=null){if(ip2n(ip)==null)return'잘못된 IP 입니다';p.ip=ip;p.len=p.len||24}if(mask!=null){const l=maskLen(mask);if(l==null)return'잘못된 넷마스크입니다';p.len=l}if(gw!=null){c.dgw=gw}labChanged(s.labT);return''}
const bmcStat=s=>{const{c,p}=bmcNet(s);return{ip:p?.ip||'0.0.0.0',mask:p?.ip?maskOf(p.len):'0.0.0.0',gw:c.dgw||'0.0.0.0',mac:macOf(s.node.id)}};
const bmcConfText=(t,id,fmt)=>{const c=t.lab.cfg[id],p=Object.values(c.ports)[0];return fmt(p?.ip||'0.0.0.0',p?.ip?maskOf(p.len):'0.0.0.0',c.dgw||'0.0.0.0',c.host)};

/* Dell iDRAC (racadm) */
vnd4('idrac',{name:'Dell iDRAC (racadm)',short:'iDRAC',os:['iDRAC'],host:true,promptFn:()=>'racadm>> ',
 confFn:(t,id)=>bmcConfText(t,id,(ip,m,g,h)=>`racadm set iDRAC.IPv4.Address ${ip}\nracadm set iDRAC.IPv4.Netmask ${m}\nracadm set iDRAC.IPv4.Gateway ${g}\nracadm set System.ServerOS.HostName ${h}`),
 cli:(s,t,c,line)=>{let raw=line.trim().replace(/^racadm\s+/i,'');if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return labHelp(s);const w=raw.split(/\s+/),k=w[0].toLowerCase(),st=bmcStat(s),S=S4(s);S.pw=S.pw||'On';
  if(k==='exit'||k==='quit')return'__close__';
  if(k==='getniccfg')return`IPv4 settings:\nNIC Enabled          = 1\nIPv4 Enabled         = 1\nDHCP Enabled         = 0\nIP Address           = ${st.ip}\nSubnet Mask          = ${st.mask}\nGateway              = ${st.gw}\n\nLOM Status:\nNIC Selection        = Dedicated\nLink Detected        = ${bmcNet(s).p?.link?'Yes':'Yes'}\nSpeed                = 1Gb/s`;
  if(k==='getsysinfo')return`RAC Information:\nRAC Date/Time        = Sun Dec 14 11:00:00 2026\nFirmware Version     = 7.00.00.172\nSystem Model         = ${s.node.model||'PowerEdge'}\nService Tag          = FABRIC1\nHost Name            = ${host4(s)}\nPower Status         = ${S.pw}\n\nLocal Area Network (IPv4):\nIP Address           = ${st.ip}\nSubnet Mask          = ${st.mask}\nGateway              = ${st.gw}\nMAC Address          = ${st.mac}`;
  if(k==='get'){const a=(w[1]||'').toLowerCase();if(a==='idrac.ipv4.address')return`Address=${st.ip}`;if(a==='idrac.ipv4.netmask')return`Netmask=${st.mask}`;if(a==='idrac.ipv4.gateway')return`Gateway=${st.gw}`;if(a==='idrac.ipv4'||a==='idrac.ipv4.enable')return`[Key=iDRAC.Embedded.1#IPv4.1]\nAddress=${st.ip}\nDHCPEnable=Disabled\nEnable=Enabled\nGateway=${st.gw}\nNetmask=${st.mask}`;return`ERROR: Invalid object name: ${w[1]||''}`}
  if(k==='set'){const a=(w[1]||'').toLowerCase(),v=w[2];if(a==='idrac.ipv4.address')return bmcSet(s,v)||'[Key=iDRAC.Embedded.1#IPv4.1]\nObject value modified successfully';if(a==='idrac.ipv4.netmask')return bmcSet(s,null,v)||'[Key=iDRAC.Embedded.1#IPv4.1]\nObject value modified successfully';if(a==='idrac.ipv4.gateway')return bmcSet(s,null,null,v)||'[Key=iDRAC.Embedded.1#IPv4.1]\nObject value modified successfully';
   if(a==='idrac.ipv4.dhcpenable'||a==='system.serveros.hostname'){if(a==='system.serveros.hostname'){c.host=v;labChanged(t)}return'Object value modified successfully'}return`ERROR: Invalid object name: ${w[1]||''}`}
  if(k==='serveraction'){const a=(w[1]||'').toLowerCase();if(a==='powerstatus')return`Server power status: ${S.pw.toUpperCase()}`;if(a==='powerup'){S.pw='On';return'Server power operation successful'}if(a==='powerdown'||a==='hardreset'){S.pw=a==='powerdown'?'Off':'On';return'Server power operation successful'}return'ERROR: Invalid action'}
  if(k==='getsel')return'Record:      1\nDate/Time:   12/14/2026 10:00:00\nSource:      system\nSeverity:    Ok\nDescription: Log cleared.';
  if(k==='racreset')return'RAC reset operation initiated successfully.';if(k==='ping')return pingAny(s,t,c,w.at(-1));
  return`ERROR: Unknown command: ${w[0]}`},
 words:['racadm','getniccfg','getsysinfo','get','set','iDRAC.IPv4.Address','iDRAC.IPv4.Netmask','iDRAC.IPv4.Gateway','serveraction','powerstatus','powerup','powerdown','hardreset','getsel','racreset','exit'],
 help:'racadm: getniccfg · getsysinfo · set iDRAC.IPv4.Address 10.0.0.20 · set iDRAC.IPv4.Netmask 255.255.255.0 · set iDRAC.IPv4.Gateway 10.0.0.1 · get iDRAC.IPv4 · serveraction powerstatus|powerup|powerdown|hardreset · getsel · racreset · exit'});

/* HPE iLO (CLP) */
vnd4('ilo',{name:'HPE iLO (CLP)',short:'iLO',os:['iLO'],host:true,promptFn:()=>'</>hpiLO-> ',
 confFn:(t,id)=>bmcConfText(t,id,(ip,m,g)=>`set /map1/enetport1/lanendpt1/ipendpt1 IPv4Address=${ip} SubnetMask=${m}\nset /map1/gateway1 AccessInfo=${g}`),
 cli:(s,t,c,line)=>{const raw=line.trim();if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return labHelp(s);const st=bmcStat(s),S=S4(s);S.pw=S.pw||'on';const w=raw.split(/\s+/),k=w[0].toLowerCase();
  if(k==='exit'||k==='quit')return'__close__';
  const hdr=p=>`status=0\nstatus_tag=COMMAND COMPLETED\n${new Date().toDateString()}\n\n${p}`;
  if(k==='show'){const p=(w[1]||'/').toLowerCase();
   if(/^\/map1\/enetport1\/lanendpt1\/ipendpt1/.test(p))return hdr(`/map1/enetport1/lanendpt1/ipendpt1\n  Targets\n  Properties\n    IPv4Address=${st.ip}\n    SubnetMask=${st.mask}\n    AddressOrigin=Static`);
   if(/^\/map1\/gateway1/.test(p))return hdr(`/map1/gateway1\n  Properties\n    AccessInfo=${st.gw}`);
   if(/^\/map1\/enetport1/.test(p))return hdr(`/map1/enetport1\n  Properties\n    PermanentAddress=${st.mac}\n    SystemName=${host4(s)}`);
   if(/^\/system1/.test(p))return hdr(`/system1\n  Properties\n    name=${s.node.model||'ProLiant'}\n    number=FABRIC0001\n    enabledstate=${S.pw==='on'?'enabled':'disabled'}`);
   if(/^\/map1\/firmware1/.test(p)||p==='/map1')return hdr('/map1\n  Properties\n    name=iLO 5\n    version=2.96');
   return`status=2\nstatus_tag=COMMAND PROCESSING FAILED\nerror_tag=COMMAND SYNTAX ERROR\n\nInvalid path: ${w[1]||''}`}
  if(k==='set'){const p=(w[1]||'').toLowerCase(),kv=Object.fromEntries(w.slice(2).map(x=>x.split('=')));let e='';
   if(/ipendpt1$/.test(p)){if(kv.IPv4Address)e=bmcSet(s,kv.IPv4Address);if(!e&&kv.SubnetMask)e=bmcSet(s,null,kv.SubnetMask)}else if(/gateway1$/.test(p)){if(kv.AccessInfo)e=bmcSet(s,null,null,kv.AccessInfo)}else if(/dhcpendpt1$/.test(p)){}else return'status=2\nstatus_tag=COMMAND PROCESSING FAILED\nerror_tag=COMMAND SYNTAX ERROR';
   return e?`status=2\nstatus_tag=COMMAND PROCESSING FAILED\n${e}`:`status=0\nstatus_tag=COMMAND COMPLETED\n\n(iLO 네트워크 변경은 재시작 후 적용되지만 랩에서는 즉시 반영합니다)`}
  if(k==='power'){const a=(w[1]||'').toLowerCase();if(!a)return`power: server power is currently: ${S.pw.toUpperCase()}`;if(a==='on'||a==='off'||a==='reset'){S.pw=a==='off'?'off':'on';return'status=0\nstatus_tag=COMMAND COMPLETED'}}
  if(k==='ping')return pingAny(s,t,c,w.at(-1));
  return'status=2\nstatus_tag=COMMAND PROCESSING FAILED\nerror_tag=COMMAND NOT RECOGNIZED'},
 words:['show','set','power','exit','/map1','/map1/enetport1/lanendpt1/ipendpt1','/map1/gateway1','/system1','IPv4Address=','SubnetMask=','AccessInfo='],
 help:'iLO CLP: show /map1/enetport1/lanendpt1/ipendpt1 · set /map1/enetport1/lanendpt1/ipendpt1 IPv4Address=10.0.0.21 SubnetMask=255.255.255.0 · set /map1/gateway1 AccessInfo=10.0.0.1 · show /system1 · power [on|off|reset] · exit'});

/* Lenovo XCC */
vnd4('xcc',{name:'Lenovo XCC (IMM CLI)',short:'XCC',os:['XCC'],host:true,promptFn:()=>'system> ',
 confFn:(t,id)=>bmcConfText(t,id,(ip,m,g)=>`ifconfig eth0 -c static -i ${ip} -s ${m} -g ${g}`),
 cli:(s,t,c,line)=>{const raw=line.trim();if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return labHelp(s);const w=raw.split(/\s+/),k=w[0].toLowerCase(),st=bmcStat(s),S=S4(s);S.pw=S.pw||'On';
  if(k==='exit'||k==='quit')return'__close__';
  if(k==='ifconfig'){if(w.length===2||w.length===1)return`-state enabled\n-c static\n-i ${st.ip}\n-g ${st.gw}\n-s ${st.mask}\n-r auto\n-d auto\n-m 1500\n-b ${st.mac}\n-l ${st.mac}`;
   let e='';for(let i=2;i<w.length;i+=2){const f=w[i],v=w[i+1];if(f==='-i')e=e||bmcSet(s,v);else if(f==='-s')e=e||bmcSet(s,null,v);else if(f==='-g')e=e||bmcSet(s,null,null,v);else if(f==='-c'||f==='-r'||f==='-d'||f==='-m'||f==='-state'||f==='-n')continue;else return`Invalid option ${f}`}return e||'ok'}
  if(k==='power'){const a=(w[1]||'').toLowerCase();if(a==='state')return`Power: ${S.pw}\nState: ${S.pw==='On'?'S0':'S5'}`;if(a==='on'||a==='off'||a==='cycle'){S.pw=a==='off'?'Off':'On';return'ok'}return'Syntax: power [on|off|cycle|state]'}
  if(k==='info')return`Product Name: ${s.node.model||'ThinkSystem'}\nFirmware: XCC 9.50 (TGBT00A)\nHostname: ${host4(s)}\nMAC: ${st.mac}`;
  if(k==='users')return'1. USERID (Administrator)';if(k==='hostname')return host4(s);
  if(k==='ping')return pingAny(s,t,c,w.at(-1));
  return`Command not found: ${w[0]}`},
 words:['ifconfig','eth0','-i','-s','-g','-c','static','power','state','on','off','cycle','info','users','exit'],
 help:'XCC: ifconfig eth0 · ifconfig eth0 -c static -i 10.0.0.22 -s 255.255.255.0 -g 10.0.0.1 · power state|on|off|cycle · info · users · exit'});

/* Cisco CIMC (UCS C-Series) */
vnd4('cimc',{name:'Cisco CIMC (UCS)',short:'CIMC',os:['CIMC'],host:true,
 promptFn:s=>{const S=S4(s),h=host4(s),p=S.sc||[],d=S.dirty?'*':'';return p.length?`${h} /${p.join('/')} ${d}# `:`${h}${d}# `},
 confFn:(t,id)=>bmcConfText(t,id,(ip,m,g)=>`scope cimc\n  scope network\n    set dhcp-enabled no\n    set v4-addr ${ip}\n    set v4-netmask ${m}\n    set v4-gateway ${g}\n    commit`),
 cli:(s,t,c,line)=>{const raw=line.trim();if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return labHelp(s);const S=S4(s),P=S.sc=S.sc||[];S.pend=S.pend||{};const w=raw.split(/\s+/),k=w[0].toLowerCase(),st=bmcStat(s);
  const here=P.join('/');
  if(k==='exit'||k==='up'){if(P.length){P.pop();return''}return k==='exit'?'__close__':''}
  if(k==='top'){S.sc=[];return''}
  if(k==='scope'){const n=(w[1]||'').toLowerCase();const ok={'':['cimc','chassis','bios','server','sensor','user'],cimc:['network','firmware','log','ntp','tech-support'],chassis:['inventory','power-cap']};if((ok[here]||[]).includes(n)){P.push(n);return''}if(!here&&n==='cimc'){P.push('cimc');return''}return`Error: Managed object does not exist  (${raw})`}
  if(k==='set'&&here==='cimc/network'){const f=(w[1]||'').toLowerCase(),v=w[2];if(f==='v4-addr'||f==='v4-netmask'||f==='v4-gateway'||f==='dhcp-enabled'||f==='hostname'||f==='dns-use-dhcp'||f==='preferred-dns-server'||f==='vlan-enabled'||f==='vlan-id'||f==='nic-mode'||f==='nic-redundancy'){S.pend[f]=v;S.dirty=true;return''}return`Error: Unknown property ${w[1]||''}`}
  if(k==='commit'){const q=S.pend;let e='';if(q['v4-addr'])e=bmcSet(s,q['v4-addr']);if(!e&&q['v4-netmask'])e=bmcSet(s,null,q['v4-netmask']);if(!e&&q['v4-gateway'])e=bmcSet(s,null,null,q['v4-gateway']);if(q.hostname){c.host=q.hostname;labChanged(t)}S.pend={};S.dirty=false;return e||''}
  if(k==='discard'){S.pend={};S.dirty=false;return''}
  if(k==='show'){const a=(w[1]||'').toLowerCase();
   if(here==='cimc/network'&&(a==='detail'||!a)){const n=S.pend;return`Network Setting:\n    IPv4 Address: ${n['v4-addr']||st.ip}\n    IPv4 Netmask: ${n['v4-netmask']||st.mask}\n    IPv4 Gateway: ${n['v4-gateway']||st.gw}\n    DHCP Enabled: no\n    Hostname: ${n.hostname||host4(s)}\n    MAC Address: ${st.mac}\n    NIC Mode: dedicated`}
   if(here==='cimc'&&a==='detail')return`CIMC:\n    Firmware Version: 4.3(2.240009)\n    Current Time: Sun Dec 14 11:00:00 2026`;
   if(!here&&(a==='detail'||!a))return`Chassis:\n    Power: on\n    Serial Number: FCH0000A001\n    Product Name: ${s.node.model||'UCS C-Series'}`;
   return''}
  if(k==='ping')return pingAny(s,t,c,w.at(-1));
  return`Error: Invalid command: ${raw}`},
 words:['scope','cimc','network','chassis','set','v4-addr','v4-netmask','v4-gateway','dhcp-enabled','hostname','commit','discard','show','detail','top','up','exit'],
 help:'CIMC: scope cimc → scope network → set dhcp-enabled no → set v4-addr 10.0.0.23 → set v4-netmask 255.255.255.0 → set v4-gateway 10.0.0.1 → commit · show detail · up · top · exit'});

/* Cisco ISE · FMC · ClearPass · SmartZone · Genian (host 종류 관리 서버) */
const hostIosCli=(opt)=>(s,t,c,line)=>{const raw=line.trim();if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return labHelp(s);const S=S4(s);S.m=S.m||'exec';const w=raw.split(/\s+/),k=w[0].toLowerCase(),st=bmcStat(s);let m;
 if(k==='exit'||k==='quit'){if(S.m==='if'){S.m='cfg';return''}if(S.m==='cfg'){S.m='exec';return''}return'__close__'}
 if(k==='end'){S.m='exec';return''}if(k==='ping')return pingAny(s,t,c,w.at(-1));
 if(k==='configure'||k==='conf'||(k==='config'&&opt.configAlias)){if(w[1]==='terminal'||k==='config'||!w[1]){S.m='cfg';return''}}
 if(S.m==='exec')return opt.exec(s,t,c,raw,w,k,st,S)??`% Invalid input detected`;
 if(k==='hostname'&&S.m==='cfg'){c.host=w[1];labChanged(t);return''}
 return opt.cfg(s,t,c,raw,w,k,st,S)??'% Invalid input detected'};
vnd4('ise',{name:'Cisco ISE (admin CLI)',short:'ISE',os:['ISE'],host:true,
 promptFn:s=>{const S=S4(s),h=host4(s);return`${h}/admin${S.m==='cfg'?'(config)':S.m==='if'?'(config-GigabitEthernet)':''}# `},
 confFn:(t,id)=>bmcConfText(t,id,(ip,m,g,h)=>`hostname ${h}\ninterface GigabitEthernet 0\n  ip address ${ip} ${m}\n  exit\nip default-gateway ${g}`),
 cli:hostIosCli({exec:(s,t,c,raw,w,k,st)=>{if(/^show version$/i.test(raw))return`Cisco Application Deployment Engine OS Release: 3.2\nCopyright (c) 2005-2024 by Cisco Systems, Inc.\nISE VERSION: 3.3.0.430  (FabricOps 랩 모델 — 실제 OS 아님)`;
  if(/^show application status ise$/i.test(raw))return'ISE PROCESS NAME                       STATE            PROCESS ID\n--------------------------------------------------------------------\nDatabase Listener                      running          2051\nApplication Server                     running          4120\nProfiler Database                      running          2830\nISE Indexing Engine                    running          4410';
  if(/^show interface/i.test(raw))return`eth0      flags=4163<UP,BROADCAST,RUNNING,MULTICAST>  mtu 1500\n          inet ${st.ip}  netmask ${st.mask}\n          ether ${st.mac}`;
  if(/^show running-config$/i.test(raw))return cfgTextOf(s.labT,s.node.id);if(/^show ip route$/i.test(raw))return`default via ${st.gw} dev eth0`;
  if(/^(application (start|stop)|reload|show (clock|uptime|cpu|memory))/i.test(raw))return'';if(/^(write memory|copy running-config startup-config)$/i.test(raw))return'Generating configuration...\n[OK]';
  if(/^(terminal|show terminal)/.test(raw))return'';return undefined},
  cfg:(s,t,c,raw,w,k,st,S)=>{let m;if(/^interface gigabitethernet\s*0$/i.test(raw)||(m=raw.match(/^interface gigabitethernet\s+(\d)$/i))){S.m='if';return''}
   if(S.m==='if'){if(m=raw.match(/^ip address (\S+) (\S+)$/i)){const e=bmcSet(s,m[1],m[2]);return e?'% '+e:''}if(/^(shutdown|no shutdown|ipv6|description)/i.test(raw))return''}
   if(m=raw.match(/^ip default-gateway (\S+)$/i)){const e=bmcSet(s,null,null,m[1]);return e?'% '+e:''}if(/^(ntp|ip name-server|ip domain-name|clock timezone|username|logging|snmp-server|service|ip host)\b/i.test(raw))return'';return undefined}}),
 words:['configure','terminal','interface','GigabitEthernet','ip','address','default-gateway','hostname','show','version','application','status','ise','running-config','write','memory'],
 help:'ISE: show version · show application status ise · configure terminal → hostname ise1 → interface GigabitEthernet 0 → ip address 10.0.0.30 255.255.255.0 → exit → ip default-gateway 10.0.0.1 · show interface · show running-config · write memory · exit'});
vnd4('fmc',{name:'Cisco FMC (clish)',short:'FMC',os:['FMC'],host:true,promptFn:()=>'> ',
 confFn:(t,id)=>bmcConfText(t,id,(ip,m,g,h)=>`configure network hostname ${h}\nconfigure network ipv4 manual ${ip} ${m} ${g}`),
 cli:(s,t,c,line)=>{const raw=line.trim();if(!raw)return'';if(raw==='?')return labHelp(s);const st=bmcStat(s),w=raw.split(/\s+/);let m;
  if(/^(exit|logout)$/i.test(raw))return'__close__';
  if(/^show version$/i.test(raw))return`-------------[ ${host4(s)} ]--------------\nModel                     : Secure Firewall Management Center for VMware (66) Version 7.4.1 (Build 172)\nUUID                      : 00000000-0000-0000-0000-000000000002\n(FabricOps 랩 모델 — 실제 OS 아님)`;
  if(/^show network$/i.test(raw))return`===============[ System Information ]===============\nHostname                  : ${host4(s)}\nManagement port           : 8305\nIPv4 Default route\n  Gateway                 : ${st.gw}\n======================[ eth0 ]======================\nState                     : Enabled\nLink                      : Up\nChannels                  : Management & Events\nMode                      : Non-Autonegotiation\nMDI/MDIX                  : Auto/MDIX\nMTU                       : 1500\nMAC Address               : ${st.mac}\n----------------------[ IPv4 ]----------------------\nConfiguration             : Manual\nAddress                   : ${st.ip}\nNetmask                   : ${st.mask}\nBroadcast                 : ${st.ip==='0.0.0.0'?'0.0.0.0':n2ip((netOf(st.ip,maskLen(st.mask))|(~lenMask(maskLen(st.mask))>>>0))>>>0)}`;
  if(m=raw.match(/^configure network ipv4 manual (\S+) (\S+)(?: (\S+))?$/i)){const e=bmcSet(s,m[1],m[2],m[3]??null);return e||'Setting IPv4 network configuration.\nNetwork settings changed.'}
  if(m=raw.match(/^configure network hostname (\S+)$/i)){c.host=m[1];labChanged(t);return'Setting hostname.'}
  if(w[0]==='ping')return pingAny(s,t,c,w.at(-1));return'Command not recognized. Type "?" for help.'},
 words:['show','version','network','configure','ipv4','manual','hostname','ping','exit'],
 help:'FMC clish: show version · show network · configure network ipv4 manual 10.0.0.31 255.255.255.0 10.0.0.1 · configure network hostname fmc1 · ping IP · exit'});
vnd4('clearpass',{name:'Aruba ClearPass (appadmin)',short:'ClearPass',os:['ClearPass'],host:true,promptFn:s=>`[appadmin@${host4(s)}] # `,
 confFn:(t,id)=>bmcConfText(t,id,(ip,m,g)=>`network ip eth0 ${ip} netmask ${m} gateway ${g}`),
 cli:(s,t,c,line)=>{const raw=line.trim();if(!raw)return'';if(raw==='?'||/^help$/i.test(raw))return labHelp(s);const st=bmcStat(s),w=raw.split(/\s+/);let m;
  if(/^(exit|quit|logout)$/i.test(raw))return'__close__';
  if(m=raw.match(/^network ip eth0 (\S+) netmask (\S+) gateway (\S+)$/i)){const e=bmcSet(s,m[1],m[2],m[3]);return e||'Updated the IP address, netmask and gateway of eth0'}
  if(/^network ip eth0$|^show ip$/i.test(raw)||/^network ip$/i.test(raw))return`eth0: ${st.ip}  netmask ${st.mask}  gateway ${st.gw}  mac ${st.mac}`;
  if(/^network reset$/i.test(raw))return'Network settings reset.';if(w[0]==='network'&&w[1]==='ping')return pingAny(s,t,c,w.at(-1));if(w[0]==='ping')return pingAny(s,t,c,w.at(-1));
  if(/^system version$|^show version$/i.test(raw))return`ClearPass Policy Manager 6.12.0.240000 (FabricOps 랩 모델 — 실제 OS 아님)\nHostname: ${host4(s)}`;
  if(/^service (status|list)$/i.test(raw))return'Policy server  Running\nRADIUS server  Running\nTACACS+ server Running';
  if(m=raw.match(/^system hostname (\S+)$|^configure hostname (\S+)$/i)){c.host=m[1]||m[2];labChanged(t);return'Hostname updated'}
  return'Unknown command: '+raw},
 words:['network','ip','eth0','netmask','gateway','ping','service','status','system','version','exit'],
 help:'ClearPass: network ip eth0 10.0.0.32 netmask 255.255.255.0 gateway 10.0.0.1 · network ip eth0 · network ping IP · system version · service status · exit'});
vnd4('smartzone',{name:'Ruckus SmartZone',short:'SmartZone',os:['SmartZone'],host:true,
 promptFn:s=>{const S=S4(s);return`${host4(s)}${S.m==='cfg'?'(config)':S.m==='if'?'(config-if)':''}# `},
 confFn:(t,id)=>bmcConfText(t,id,(ip,m,g,h)=>`hostname ${h}\ninterface control\n  ip address ${ip} ${m}\n  exit\nip route 0.0.0.0/0 ${g}`),
 cli:hostIosCli({configAlias:true,exec:(s,t,c,raw,w,k,st)=>{if(/^show version$/i.test(raw))return`Ruckus SmartZone ${s.node.model||''}\nController Version: 6.1.2.0.321 (FabricOps 랩 모델 — 실제 OS 아님)`;
  if(/^show interface$/i.test(raw))return`Interface: control\n  IP Address: ${st.ip}\n  Subnet Mask: ${st.mask}\n  Gateway: ${st.gw}\n  MAC: ${st.mac}`;if(/^show running-config$/i.test(raw))return cfgTextOf(s.labT,s.node.id);if(/^(show ap|show cluster)/i.test(raw))return'(AP 없음)';return undefined},
  cfg:(s,t,c,raw,w,k,st,S)=>{let m;if(m=raw.match(/^interface (control|cluster|management)$/i)){S.m='if';return''}if(S.m==='if'&&(m=raw.match(/^ip address (\S+) (\S+)$/i))){const e=bmcSet(s,m[1],m[2]);return e?'% '+e:''}
   if(m=raw.match(/^ip route (?:0\.0\.0\.0\/0|default) (\S+)$/i)){const e=bmcSet(s,null,null,m[1]);return e?'% '+e:''}if(/^(ntp|logging|snmp|username|aaa)\b/i.test(raw))return'';return undefined}}),
 words:['configure','interface','control','ip','address','route','default','show','version','running-config','exit'],
 help:'SmartZone: show version · show interface · config → interface control → ip address 10.0.0.33 255.255.255.0 → exit → ip route 0.0.0.0/0 10.0.0.1 → hostname sz1 · show running-config · exit'});
vnd4('genian',{name:'Genians Genian NAC',short:'Genian',os:['Genian'],host:true,
 promptFn:s=>{const S=S4(s);return`genian${S.m==='cfg'?'(config)':''}# `},
 confFn:(t,id)=>bmcConfText(t,id,(ip,m,g,h)=>`hostname ${h}\ninterface eth0 address ${ip} ${m}\nip route default ${g}`),
 cli:hostIosCli({configAlias:true,exec:(s,t,c,raw,w,k,st)=>{if(/^show (version|system)$/i.test(raw))return`Genian NAC V5.0 (FabricOps 랩 모델 — 실제 OS 아님)\nHostname: ${host4(s)}`;if(/^show (interface|ifconfig)$/i.test(raw))return`eth0: ${st.ip}  netmask ${st.mask}  gw ${st.gw}  mac ${st.mac}`;if(/^show running-config$/i.test(raw))return cfgTextOf(s.labT,s.node.id);return undefined},
  cfg:(s,t,c,raw,w,k,st,S)=>{let m;if(m=raw.match(/^interface eth(\d+) address (\S+) (\S+)$/i)){const e=bmcSet(s,m[2],m[3]);return e?'% '+e:''}if(m=raw.match(/^ip route default (\S+)$/i)){const e=bmcSet(s,null,null,m[1]);return e?'% '+e:''}if(/^(ntp|logging|snmp|username)\b/i.test(raw))return'';return undefined}}),
 words:['configure','interface','eth0','address','ip','route','default','hostname','show','version','exit'],
 help:'Genian: configure terminal → interface eth0 address 10.0.0.34 255.255.255.0 → ip route default 10.0.0.1 · show interface · show version · exit'});

/* ======================= IOS 엔진 기반 어플라이언스 (벤더 이름 · 포트 · 프롬프트) ======================= */
flav('meraki',{name:'Cisco Meraki (Dashboard 대체 CLI)',short:'Meraki',os:['Meraki'],port:i=>'port'+(i+1),
 motd:'Meraki 는 원래 Dashboard(클라우드)로 설정합니다. 랩에서는 같은 설정을 명령으로 넣습니다.',
 ver:s=>verTxt(s,`Meraki \${model}\nFirmware: MS 15.21.1 / MX 18.211 (cloud managed)\nUptime: 0 days 1 hour`),
 prompt:(h,sfx,ch)=>`meraki-${h}${sfx}${ch}`,
 help:'Meraki(랩): enable · configure terminal · interface port1 → switchport mode access|trunk → switchport access vlan 10 → ip address … · vlan 10 · ip route · show ip interface brief · show vlan · show running-config'});
flav('secui',{name:'SECUI (MF2 · BLUEMAX)',short:'SECUI',os:['SECUI OS'],port:i=>'eth'+i,
 ver:s=>verTxt(s,`SECUI \${model}\nOS Version: 4.1.7 build 20231120\nUptime: 0 days 01:12:05`),
 prompt:(h,sfx,ch)=>`secui@${h}${sfx}${ch}`,
 help:'SECUI(공개 문서 한계로 IOS식 기본 명령 기반): enable · configure terminal · interface eth0 → ip address 10.0.0.1 255.255.255.0 → no shutdown · ip route · show ip interface brief · show running-config'});
flav('sniper',{name:'WINS SNIPER',short:'SNIPER',os:['SNIPER'],port:i=>'eth'+i,
 ver:s=>verTxt(s,`WINS SNIPER \${model}\nEngine Version: 6.0.1\nUptime: 0 days 01:12:05`),
 prompt:(h,sfx,ch)=>`sniper@${h}${sfx}${ch}`,
 help:'SNIPER(공개 문서 한계로 IOS식 기본 명령 기반): enable · configure terminal · interface eth0 → ip address … · ip route · show ip interface brief · show running-config'});
flav('trusguard',{name:'AhnLab TrusGuard',short:'TrusGuard',os:['TrusGuard'],port:i=>'eth'+i,
 ver:s=>verTxt(s,`AhnLab \${model}\nSystem Version: 4.0.1 (build 20231215)\nUptime: 0 days 01:12:05`),
 pre:(s,t,c,l)=>{if(/^show_all$/i.test(l))return{out:cfgTextOf(t,s.node.id)};if(/^diagnostic ifconfig$/i.test(l))return{line:'show ip interface brief'};if(/^sroute show$/i.test(l))return{line:'show ip route'}},
 prompt:(h,sfx,ch)=>`TrusGuard${sfx}${ch}`.replace(h,h),
 help:'TrusGuard: show_all (전체 설정) · diagnostic ifconfig · sroute show · configure terminal → interface eth0 → ip address … · ip route … · show running-config'});
flav('defensepro',{name:'Radware DefensePro',short:'DefensePro',os:['DefensePro'],port:i=>'G-'+(i+1),
 ver:s=>verTxt(s,`DefensePro \${model}\nVersion 8.32.0 (build 38)\nUptime: 0 days 01:12:05`),
 prompt:(h,sfx,ch)=>`DefensePro${sfx}${ch}`,
 help:'DefensePro(공개 문서 한계로 IOS식 기본 명령 기반): enable · configure terminal · interface G-1 → ip address … · ip route · show ip interface brief · show running-config'});
flav('ruckusap',{name:'Ruckus AP (rkscli)',short:'rkscli',os:['Ruckus'],port:i=>'eth'+i,
 ver:s=>verTxt(s,`Ruckus \${model} Access Point\nVersion: 200.15.6.12.304\nUptime: 0 days 01:12:05`),
 prompt:()=>'rkscli: ',
 help:'rkscli(랩): configure terminal · interface vlan 1 → ip address 10.0.0.40 255.255.255.0 (AP 관리 IP) · ip route 0.0.0.0 0.0.0.0 GW · show ip interface brief · show running-config'});
/* UniFi: 게이트웨이는 EdgeOS식(VyOS 방언), 스위치는 FASTPATH식, AP는 리눅스 셸 */
flav('unifisw',{name:'Ubiquiti UniFi Switch',short:'UniFi SW',os:['UniFi'],port:i=>'0/'+(i+1),
 pre:(s,t,c,l,S)=>{let m;
  if(/^vlan database$/i.test(l)){S.vdb=true;return{out:''}}
  if(S.vdb){if(/^(exit|end)$/i.test(l)){S.vdb=false;return{out:''}}if(m=l.match(/^vlan (\S+)$/i))return{out:ERR4(run4(s,[`vlan ${m[1]}`]))};if(m=l.match(/^vlan name (\d+) (\S+)$/i))return{out:ERR4(run4(s,[`vlan ${m[1]}`,`name ${m[2]}`]))};return{out:''}}
  if(s.mode==='config-if'){const pn=s.ctx?.name;
   if(m=l.match(/^vlan pvid (\d+)$/i))return{out:ERR4(run4(s,[`interface ${pn}`,'switchport mode access',`switchport access vlan ${m[1]}`]))};
   if(m=l.match(/^vlan participation include (\d+)$/i)){const p=c.ports[pn];return{out:ERR4(run4(s,[`interface ${pn}`,'switchport mode trunk',p?.allowed==='all'||p?.mode!=='trunk'?`switchport trunk allowed vlan ${m[1]}`:`switchport trunk allowed vlan add ${m[1]}`]))}}
   if(/^vlan (tagging|participation exclude)/i.test(l)||/^(spanning-tree|lldp|storm-control|poe|set igmp)\b/i.test(l))return{out:''}}
  if(/^enable$/i.test(l))return{out:''}},
 prompt:(h,sfx,ch,s)=>{const S=S4(s);return`(${h}) ${S.vdb?'(Vlan)':sfx.replace('(config-if)',`(Interface ${String(s.ctx?.name||'').replace(/^.*?(\d+\/\d+)$/,'$1')})`).replace('(config)','(Config)')}${ch} `.replace(/\s+$/,' ')},
 ver:s=>verTxt(s,`UniFi \${model}\nFirmware 7.0.50 (FASTPATH)\nUptime 0 days 1 hours`),
 help:'UniFi Switch: enable · configure · vlan database → vlan 10 → vlan name 10 USERS → exit · interface 0/1 → vlan pvid 10 (access) · vlan participation include 20 (trunk) · ip address … · routing · show vlan · show running-config'});
vnd4('unifiap',{name:'Ubiquiti UniFi AP (BusyBox)',short:'UniFi AP',os:[],port:i=>'eth'+i,
 promptFn:s=>`${(s.node.model||'UAP').replace(/\s+/g,'-')}-BZ.v6.5.62# `,
 confFn:t=>'# UniFi AP 설정은 Controller 에서 관리됩니다',
 cli:(s,t,c,line)=>linuxCli(s,t,c,line,S4(s)),words:['ifconfig','ip','route','ping','traceroute','arp','hostname','exit'],
 help:'UniFi AP: ifconfig eth0 · ifconfig eth0 10.0.0.40 netmask 255.255.255.0 up · route add default gw 10.0.0.1 · ip a · ip route · ping · traceroute · arp'});
{const _d=dialectOf;dialectOf=function(n,c){if(c?.os&&V4[c.os])return c.os;if(n?.os==='UniFi'){return n.type==='firewall'?'vyos':n.type==='ap'?'unifiap':'unifisw'}return _d(n,c)}}
{const _p=portName;portName=function(n,i){if(n?.os==='UniFi'&&(n.type==='firewall'||n.type==='ap'))return'eth'+i;return _p(n,i)}}
