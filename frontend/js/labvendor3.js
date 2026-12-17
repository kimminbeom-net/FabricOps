/* FabricOps · 벤더별 랩 CLI (추가 방언)
   H3C Comware · Aruba AOS-CX · ArubaOS-Switch(ProCurve) · Dell OS10 · MikroTik RouterOS · Extreme EXOS(Switch Engine) · VyOS/EdgeOS
   모든 방언은 같은 랩 모델(lab.js)을 바꾸고 같은 라우팅 · ACL · NAT 엔진을 씁니다. 실제 장비 OS가 아닌 학습용 모델입니다. */
'use strict';
Object.assign(DIALECTS,{comware:'H3C Comware',aoscx:'Aruba AOS-CX',arubasw:'ArubaOS-Switch',os10:'Dell OS10',routeros:'MikroTik RouterOS',exos:'Extreme EXOS',vyos:'VyOS · EdgeOS'});
Object.assign(DSHORT,{comware:'Comware',aoscx:'AOS-CX',arubasw:'AOS-S',os10:'OS10',routeros:'RouterOS',exos:'EXOS',vyos:'VyOS'});
const OS2D={'Comware':'comware','AOS-CX':'aoscx','ArubaOS-Switch':'arubasw','OS10':'os10','RouterOS':'routeros','Switch Engine':'exos','EXOS':'exos','EdgeOS':'vyos','VyOS':'vyos',
 'JunOS':'junos','EOS':'eos','VRP':'vrp','FortiOS':'fortios','PAN-OS':'panos','Gaia':'gaia','NX-OS':'nxos'};
/* Cisco IOS와 거의 같은 CLI를 쓰는 OS (랩에서는 IOS 엔진 그대로) */
const IOSLIKE=new Set(['IOS','IOS-XE','IOS-XR','RGOS','FastIron','AlliedWare Plus','DASAN NOS','OS6','Fabric Engine','ASA','FTD']);

{const _d=dialectOf;dialectOf=function(n,c){if(c?.os&&DIALECTS[c.os])return c.os;
 const o=OS2D[n?.os];if(o&&!(o==='nxos'&&n?.type!=='nexus'))return o;
 const v=String(n?.vendor||'').toLowerCase(),m=String(n?.model||'');
 if(v.includes('h3c'))return'comware';if(v.includes('mikrotik'))return'routeros';if(v==='vyos'||/edgerouter/i.test(m))return'vyos';
 if(v.includes('extreme')&&!/vsp/i.test(m))return'exos';if(v==='dell'&&n?.type!=='server'&&!/N3\d|N1\d|N2\d/.test(m))return'os10';
 if(v.includes('aruba')&&!['ap','firewall','server'].includes(n?.type))return/^Aruba (25|29|38|54)/i.test(m)?'arubasw':'aoscx';
 return _d(n,c)}}
{const _p=portName;portName=function(n,i){const k=KINDOF(n);if(k==='host')return _p(n,i);const d=dialectOf(n,null);
 return d==='comware'?'GigabitEthernet1/0/'+(i+1):d==='aoscx'?'1/1/'+(i+1):d==='arubasw'||d==='exos'?String(i+1):d==='os10'?'ethernet1/1/'+(i+1):d==='routeros'?'ether'+(i+1):d==='vyos'?'eth'+i:_p(n,i)}}

/* ---------------- 공통 도우미 ---------------- */
const R3=(s,lines)=>iosRun(s,[lines]);
const E3=(e,ok='')=>e.length?e.map(x=>'% '+x).join('\n'):ok;
const seq3=(s,ls)=>ls.map(x=>labCliIOS(s,x)).filter(Boolean).join('\n');
const iosShow=(s,cmd)=>labCliIOS({node:s.node,labT:s.labT,mode:'exec'},cmd);
const host3=s=>s.labT.lab.cfg[s.node.id]?.host||s.node.name;
function plist(str){const out=[];for(const p of String(str||'').split(',')){const m=p.match(/^(.*?)(\d+)-(?:\1)?(\d+)$/);if(m){for(let i=+m[2];i<=+m[3];i++)out.push(m[1]+i)}else if(p)out.push(p)}return out}
function prange(list){const ns=list.map(String).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));const out=[];
 for(let i=0;i<ns.length;i++){const m=ns[i].match(/^(.*?)(\d+)$/);if(!m){out.push(ns[i]);continue}let j=i;while(j+1<ns.length){const q=ns[j+1].match(/^(.*?)(\d+)$/);if(q&&q[1]===m[1]&&+q[2]===+ns[j].match(/(\d+)$/)[1]+1)j++;else break}
  out.push(j>i?`${ns[i]}-${ns[j].match(/(\d+)$/)[1]}`:ns[i]);i=j}return out.join(',')}
const cidrOrMask=(a,b)=>ipMask(a,b);
const ipm=x=>`${x.ip} ${maskOf(x.len)}`;
/* 포트를 VLAN에 넣고 빼기 (untagged = access 또는 trunk native, tagged = trunk allowed) → IOS 명령 */
function pvLines(c,pn,v,tagged,neg){const p=c.ports[pn];if(!p)return{err:`포트 ${pn} 은(는) 케이블이 연결되어 있지 않습니다`};if(p.mode==='routed')return{err:`포트 ${pn} 은(는) L3(라우팅) 포트입니다`};v=+v;const L=[`interface ${pn}`];
 if(!tagged){if(neg){if(p.mode==='trunk'&&+p.native===v)L.push('switchport trunk native vlan 1');else if(p.mode!=='trunk'&&+p.vlan===v)L.push('switchport access vlan 1')}
  else if(p.mode==='trunk')L.push(`switchport trunk native vlan ${v}`,...(p.allowed==='all'?[]:[`switchport trunk allowed vlan add ${v}`]));else L.push('switchport mode access',`switchport access vlan ${v}`)}
 else{if(neg){if(p.mode==='trunk')L.push(`switchport trunk allowed vlan remove ${v}`)}
  else if(p.mode==='trunk')L.push(p.allowed==='all'?`switchport trunk allowed vlan ${[...new Set([+p.native,v])].join(',')}`:`switchport trunk allowed vlan add ${v}`);
  else{const a=+p.vlan||1;L.push('switchport mode trunk',`switchport trunk native vlan ${a}`,`switchport trunk allowed vlan ${[...new Set([a,v])].join(',')}`)}}
 return{g:L}}
function vlanMembers(c,v){v=+v;const u=[],t=[];for(const[k,p]of Object.entries(c.ports)){if(p.mode==='access'&&+p.vlan===v)u.push(k);else if(p.mode==='trunk'){if(+p.native===v)u.push(k);else if(p.allowed==='all'||p.allowed.map(Number).includes(v))t.push(k)}}return{u,t}}
const allVlans=c=>[...new Set([...Object.keys(c.vlans).map(Number),...Object.keys(c.svis).map(Number)])].sort((a,b)=>a-b);
const ribOf=s=>{const C=vC(s);return C.ribi?.[ik(s.node.id,'')]||C.rib?.[s.node.id]||[]};
const ifsOf3=s=>ifTable(s.labT,vC(s),s.node.id);
function pingOut(s,ip,src,style){const r=vPing(s,ip,src);if(r.noip)return style==='ros'?'  SEQ HOST                                     SIZE TTL TIME       STATUS\n    0 '+ip+'                                               no route to host':'connect: Network is unreachable';
 if(style==='ros')return'  SEQ HOST                                     SIZE TTL TIME       STATUS\n'+[0,1,2,3].map(i=>`    ${i} ${ip.padEnd(41)}${r.ok?`56  ${64-r.hops} ${(0.4+i/10).toFixed(1)}ms`:'                  timeout'}`).join('\n')+`\n    sent=4 received=${r.ok?4:0} packet-loss=${r.ok?0:100}%`+(r.ok?'':`\n  (원인: ${r.why})`);
 return`PING ${ip} (${ip}) 56(84) bytes of data.\n`+(r.ok?[1,2,3,4,5].map(i=>`64 bytes from ${ip}: icmp_seq=${i} ttl=${64-r.hops} time=0.${3+i} ms`).join('\n'):'')+`\n\n--- ${ip} ping statistics ---\n5 packets transmitted, ${r.ok?5:0} received, ${r.ok?0:100}% packet loss`+(r.ok?'':`\n(원인: ${r.why})`)}
function traceOut(s,ip){const r=vTrace(s,ip);if(!r)return'IP 없음';return`traceroute to ${ip}, 30 hops max\n`+r.hops.map((h,i)=>` ${i+1}  ${h.ip}  ${h.drop?'* * *':'0.6 ms  0.5 ms  0.5 ms'}`).join('\n')+(r.ok?'':`\n (중단: ${r.why})`)}
/* 출구 인터페이스 PAT (MikroTik masquerade · VyOS masquerade 공용) */
function patLines(c,outIf,src,acl){const ins=[...Object.entries(c.ports).filter(([k,p])=>p.ip&&k!==outIf).map(([k])=>k),...Object.entries(c.subifs).filter(([k,p])=>p.ip&&k!==outIf).map(([k])=>k),...Object.entries(c.svis).filter(([k,p])=>p.ip&&'Vlan'+k!==outIf).map(([k])=>'Vlan'+k)];
 return[...(c.acls[acl]||c.acls[String(acl)]?[`no access-list ${acl}`]:[]),`access-list ${acl} permit ip ${src?`${n2ip(netOf(src.ip,src.len))} ${wildOf(src.len)}`:'any'} any`,`ip nat inside source list ${acl} interface ${outIf} overload`,`interface ${outIf}`,'ip nat outside',...ins.flatMap(k=>[`interface ${k}`,'ip nat inside'])]}

/* ======================= Aruba AOS-CX · Dell OS10 (IOS 엔진 + 문법 변환) ======================= */
function cxCli(s,t,c,line,d){const l=line.trim();if(!l)return'';if(l==='?'||/\s\?$/.test(l))return labHelp(s);
 if(/^(write( mem(ory)?)?|wr|copy run\S* start\S*)$/i.test(l))return d==='os10'?'':'Configuration changes will take time to process, please be patient.';
 if(/^(do )?show run(ning(-config)?)?$/i.test(l))return cfgTextOf(t,s.node.id);
 if(/^(do )?show ver(sion)?$/i.test(l))return d==='os10'?`Dell SmartFabric OS10 Enterprise\nOS Version: 10.5.6 (FabricOps 랩 모델 — 실제 OS 아님)\nSystem Type: ${s.node.model||'-'}\nUp Time: 01:00:00`:`ArubaOS-CX\n(c) Copyright Hewlett Packard Enterprise Development LP\nVersion      : FL.10.13 (FabricOps 랩 모델 — 실제 OS 아님)\nProduct Name : ${s.node.model||'-'}`;
 let m;
 if(d==='aoscx'&&s.mode==='config-if'){
  if(m=l.match(/^(no\s+)?vlan access (\d+)$/i))return m[1]?labCliIOS(s,'switchport access vlan 1'):seq3(s,['switchport mode access',`switchport access vlan ${m[2]}`]);
  if(m=l.match(/^(no\s+)?vlan trunk allowed (.+)$/i)){const v=m[2].replace(/\s+/g,'');return m[1]?labCliIOS(s,`switchport trunk allowed vlan remove ${v}`):seq3(s,['switchport mode trunk',/^all$/i.test(v)?'switchport trunk allowed vlan all':`switchport trunk allowed vlan ${s.ctx&&c.ports[s.ctx.name]?.mode==='trunk'&&c.ports[s.ctx.name]?.allowed!=='all'?'add ':''}${v}`])}
  if(m=l.match(/^vlan trunk native (\d+)$/i))return seq3(s,['switchport mode trunk',`switchport trunk native vlan ${m[1]}`]);
  if(/^routing$/i.test(l))return labCliIOS(s,'no switchport');if(/^no routing$/i.test(l))return labCliIOS(s,'switchport');
  if(/^(no\s+)?(vsx-sync|lag|lldp|mtu|speed|vrf attach)\b/i.test(l))return''}
 if(m=l.match(/^interface vlan\s*(\d+)$/i))iosRun(s,[[`vlan ${m[1]}`]]);
 if(d==='os10'&&s.mode==='config-if'&&(m=l.match(/^switchport trunk allowed vlan (\S+)$/i))&&c.ports[s.ctx?.name]?.mode==='trunk'&&c.ports[s.ctx?.name]?.allowed!=='all')return labCliIOS(s,`switchport trunk allowed vlan add ${m[1]}`);
 if(s.mode==='config-router'&&/^(no\s+)?area \S+$/i.test(l))return'';
 if(/^(no\s+)?(vsx|ntp|snmp-server|ssh|https-server|user|username|aaa|logging|feature|vlt-domain|management|lldp|banner|clock)\b/i.test(l))return'';
 return labCliIOS(s,normIOS(l,'ios'))}
function cxConf(t,id,d){const out=[];for(const ln of runCfg(t,id).split('\n')){let m;
  if(/^\s*switchport mode (access|trunk)$/.test(ln)||/^\s*switchport trunk encapsulation/.test(ln)||(d==='aoscx'&&/^ip routing$/.test(ln)))continue;
  if(d==='aoscx'){if(m=ln.match(/^(\s*)switchport access vlan (\d+)$/)){out.push(`${m[1]}vlan access ${m[2]}`);continue}
   if(m=ln.match(/^(\s*)switchport trunk native vlan (\d+)$/)){out.push(`${m[1]}vlan trunk native ${m[2]}`);continue}
   if(m=ln.match(/^(\s*)switchport trunk allowed vlan (.+)$/)){out.push(`${m[1]}vlan trunk allowed ${m[2]}`);continue}
   if(m=ln.match(/^(\s*)no switchport$/)){out.push(`${m[1]}routing`);continue}
   if(m=ln.match(/^(\s*)switchport$/)){out.push(`${m[1]}no routing`);continue}}
  if(m=ln.match(/^(\s*)ip address (\S+) (\d+\.\d+\.\d+\.\d+)(.*)$/)){out.push(`${m[1]}ip address ${m[2]}/${maskLen(m[3])}${m[4]}`);continue}
  if(m=ln.match(/^interface Vlan(\d+)(.*)$/)){out.push(`interface vlan${d==='aoscx'?' ':''}${m[1]}${m[2]}`);continue}
  if(m=ln.match(/^interface Loopback(\d+)$/)){out.push(`interface loopback ${m[1]}`);continue}
  out.push(ln)}return out.join('\n')}

/* ======================= H3C Comware (VRP 엔진 + 문법 변환) ======================= */
const cwPre=l=>l.replace(/^(undo\s+)?port access vlan\b/i,'$1port default vlan').replace(/^(undo\s+)?port trunk permit vlan\b/i,'$1port trunk allow-pass vlan')
 .replace(/^(undo\s+)?(?:int|interface)\s+vlan(?:-interface)?\s*(\d+)$/i,'$1interface Vlanif$2').replace(/^(undo\s+)?packet-filter\s+(\d+)\s+(inbound|outbound)$/i,'$1traffic-filter $3 acl $2')
 .replace(/^port link-mode route$/i,'undo portswitch').replace(/^port link-mode bridge$/i,'portswitch').replace(/^(undo\s+)?(?:int|interface)\s+loopback\s*(\d+)$/i,'$1interface LoopBack$2');
const cwPost=o=>String(o).replace(/Vlanif/g,'Vlan-interface').replace(/port default vlan/g,'port access vlan').replace(/allow-pass/g,'permit').replace(/traffic-filter (inbound|outbound) acl (\d+)/g,'packet-filter $2 $1').replace(/Huawei Versatile Routing Platform/g,'H3C Comware').replace(/Huawei/g,'H3C');
function cwCli(s,t,c,line){const l=line.trim();if(!l)return'';if(l==='?'||/\s\?$/.test(l))return labHelp(s);
 if(/^dis(p|pl|pla|play)?\s+ver(sion)?$/i.test(l))return`H3C Comware Software, Version 7.1.070 (FabricOps 랩 모델 — 실제 OS 아님)\nH3C ${s.node.model||''} uptime is 0 weeks, 0 days, 1 hour`;
 if(/^dis(p|pl|pla|play)?\s+(current|saved)-configuration$/i.test(l))return cfgTextOf(t,s.node.id);
 if(/^(port link-mode|irf|stp global enable|undo stp|lldp global)/i.test(l))return cwPre(l)===l?'':cwPost(vrpCli(s,t,c,cwPre(l)));
 return cwPost(vrpCli(s,t,c,cwPre(l)))}
function cwPrompt(s){const h=host3(s),v=s.vm||'user';if(v==='user')return`<${h}>`;
 const sfx={sys:'',if:'-'+cwPost(vName(s.vctx?.ifn)),ospf:'-ospf-'+(s.vctx?.pid||1),'ospf-area':`-ospf-${s.vctx?.pid||1}-area-${n2ip((s.vctx?.area||0)>>>0)}`,bgp:'-bgp-default',vlan:'-vlan'+(s.vctx?.vlan||''),acl:`-acl-ipv4-${+s.vctx?.acl>=3000?'adv':'basic'}-${s.vctx?.acl}`,pool:'-dhcp-pool-'+(s.vctx?.pool||''),rip:'-rip-1'}[v]||'';return`[${h}${sfx}]`}

/* ======================= ArubaOS-Switch (ProCurve) ======================= */
function pcRoute(w){const a=w[0],b=w[1],c=w[2];const pm=cidr(a);if(pm)return{p:n2ip(netOf(pm.ip,pm.len)),m:maskOf(pm.len),nh:b};const x=ipMask(a,b);if(x)return{p:n2ip(netOf(x.ip,x.len)),m:maskOf(x.len),nh:c};return null}
function pcCli(s,t,c,line){const raw=line.trim();if(!raw)return'';if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);s.am=s.am||'exec';
 let w=raw.split(/\s+/),k=w[0].toLowerCase();const E=m=>'Invalid input: '+(m||w[0]);const o=e=>E3(e);
 if(k==='exit'){if(s.am==='exec')return'__close__';s.am=s.am==='config'?'exec':'config';s.actx=null;return''}
 if(k==='end'){s.am='exec';s.actx=null;return''}
 if(k==='ping')return pingOut(s,w.at(-1));if(k==='traceroute')return traceOut(s,w.at(-1));
 if(k==='write'||k==='wr')return'';
 if(k==='show'){const r=w.slice(1).join(' ').toLowerCase();const id=s.node.id;
  if(/^run/.test(r))return cfgTextOf(t,id);
  if(/^vlans?$/.test(r)){return' Status and Counters - VLAN Information\n\n  VLAN ID Name                             | Status     Voice Jumbo\n  ------- -------------------------------- + ---------- ----- -----\n'+allVlans(c).map(v=>`  ${String(v).padEnd(8)}${(c.vlans[v]&&c.vlans[v]!=='default'?c.vlans[v]:v===1?'DEFAULT_VLAN':'VLAN'+v).padEnd(33)}| Port-based No    No`).join('\n')}
  {const m=r.match(/^vlans? (\d+)$/);if(m){const{u,t:tg}=vlanMembers(c,m[1]);return` Status and Counters - VLAN Information - Ports - VLAN ${m[1]}\n\n  Port Information Mode     Unknown VLAN Status\n  ---------------- -------- ------------ ----------\n`+[...u.map(p=>[p,'Untagged']),...tg.map(p=>[p,'Tagged'])].map(([p,mo])=>`  ${p.padEnd(17)}${mo.padEnd(9)}Learn        Up`).join('\n')}}
  if(/^ip route/.test(r))return'                                IP Route Entries\n\n  Destination        Gateway         VLAN Type      Sub-Type   Metric     Dist.\n  ------------------ --------------- ---- --------- ---------- ---------- -----\n'+ribOf(s).map(e=>`  ${(e.p+'/'+e.l).padEnd(19)}${(e.nhs[0]?.ip||e.nhs[0]?.ifn||'').padEnd(16)}${String((e.nhs[0]?.ifn||'').replace(/^Vlan/,'')).padEnd(5)}${({C:'connected',S:'static','S*':'static',O:'ospf','O E2':'ospf',R:'rip',B:'bgp'}[e.src]||e.src).padEnd(10)}           ${String(e.m||0).padEnd(11)}${e.ad||0}`).join('\n');
  if(/^ip( |$)/.test(r)&&!/ospf/.test(r))return' Internet (IP) Service\n\n  IP Routing : '+(c.ipRouting?'Enabled':'Disabled')+'\n\n  VLAN         | IP Config  IP Address      Subnet Mask\n  ------------ + ---------- --------------- ---------------\n'+allVlans(c).map(v=>{const sv=c.svis[v];return`  ${(v===1?'DEFAULT_VLAN':'VLAN'+v).padEnd(13)}| ${sv?.ip?'Manual    ':'Disabled  '} ${(sv?.ip||'').padEnd(16)}${sv?.ip?maskOf(sv.len):''}`}).join('\n');
  if(/^int(erfaces?)? br/.test(r))return'  Status and Counters - Port Status\n\n  Port  Type      | Intrusion Alert Enabled Status Mode\n  ----- --------- + --------------- ------- ------ ------\n'+ifsOf3(s).filter(x=>x.kind==='port').map(x=>`  ${x.name.padEnd(6)}100/1000T | No              ${x.admin?'Yes    ':'No     '}${(x.link?'Up':'Down').padEnd(7)}1000FDx`).join('\n');
  if(/^ip ospf nei/.test(r))return iosShow(s,'show ip ospf neighbor');if(/^lldp/.test(r))return iosShow(s,'show cdp neighbors');if(/^ver/.test(r))return`Image stamp: /ws/swbuildm/WC.16.11 (FabricOps 랩 모델 — 실제 OS 아님)\nBoot Image: Primary\nModel: ${s.node.model||''}`;
  return E()}
 if(s.am==='exec'){if(/^conf/.test(k)){s.am='config';return''}return E()}
 let neg=false;if(k==='no'){neg=true;w=w.slice(1);k=(w[0]||'').toLowerCase()}
 if(k==='hostname')return o(R3(s,[neg?'no hostname':`hostname ${unq(w.slice(1).join(' '))}`]));
 if(k==='vlan'&&/^\d+$/.test(w[1]||'')){if(neg)return o(R3(s,[`no vlan ${w[1]}`]));const e=R3(s,[`vlan ${w[1]}`]);s.am='vlan';s.actx={v:+w[1]};if(w[2])return pcCli(s,t,c,w.slice(2).join(' '));return o(e)}
 if(k==='interface'||k==='int'){const ps=plist(w.slice(1).join(''));if(!ps.length||ps.some(p=>!c.ports[p]))return E(`포트 ${ps.find(p=>!c.ports[p])||''} 은(는) 케이블이 연결되어 있지 않습니다. 있는 포트: ${Object.keys(c.ports).join(', ')||'없음'}`);s.am='if';s.actx={ps};return''}
 if(k==='ip'&&w[1]==='route'){const r=pcRoute(w.slice(2));if(!r)return E('ip route 0.0.0.0/0 10.0.0.1 형식');return o(R3(s,[`${neg?'no ':''}ip route ${r.p} ${r.m} ${r.nh}`]))}
 if(k==='ip'&&w[1]==='routing')return o(R3(s,[`${neg?'no ':''}ip routing`]));
 if(k==='ip'&&w[1]==='default-gateway')return o(R3(s,[`${neg?'no ':''}ip default-gateway ${w[2]||''}`]));
 if(k==='router'&&w[1]==='ospf'){if(neg)return o(R3(s,['no router ospf 1']));const e=R3(s,['router ospf 1']);s.am='ospf';return o(e)}
 if(s.am==='ospf'){if(k==='area')return'';if(k==='router-id')return o(R3(s,['router ospf 1',`${neg?'no ':''}router-id ${w[1]}`]));if(k==='redistribute')return o(R3(s,['router ospf 1',`${neg?'no ':''}redistribute ${w[1]}`]));if(k==='enable')return''}
 const vlanIf=(v,lines)=>R3(s,[`interface Vlan${v}`,...lines]);
 if(s.am==='vlan'){const v=s.actx.v;
  if(k==='name')return'';
  if(k==='untagged'||k==='tagged'){const errs=[];for(const p of plist(w.slice(1).join(''))){const r=pvLines(c,p,v,k==='tagged',neg);if(r.err){errs.push(r.err);continue}errs.push(...R3(s,r.g))}return o(errs)}
  if(k==='ip'&&w[1]==='address'){if(neg)return o(vlanIf(v,['no ip address']));if(w[2]==='dhcp-bootp')return'';const a=ipMask(w[2],w[3]);if(!a)return E('ip address 10.0.0.1/24 형식');return o(vlanIf(v,[`ip address ${ipm(a)}`]))}
  if(k==='ip'&&w[1]==='helper-address')return o(vlanIf(v,[`${neg?'no ':''}ip helper-address ${w[2]}`]));
  if(k==='ip'&&w[1]==='ospf'){const ai=w.indexOf('area');const ar=ai>0?w[ai+1]:'0';return o([...R3(s,['router ospf 1']),...vlanIf(v,[neg?'no ip ospf 1 area 0':`ip ospf 1 area ${areaNum(ar)}`])])}
  if(k==='ip'&&w[1]==='access-group')return o(vlanIf(v,[`${neg?'no ':''}ip access-group ${w[2]} ${w[3]==='out'?'out':'in'}`]))}
 if(s.am==='if'){const errs=[];for(const p of s.actx.ps){if(k==='disable')errs.push(...R3(s,[`interface ${p}`,'shutdown']));else if(k==='enable')errs.push(...R3(s,[`interface ${p}`,'no shutdown']));else if(k==='name')errs.push(...R3(s,[`interface ${p}`,`description ${unq(w.slice(1).join(' '))}`]));
   else if((k==='untagged'||k==='tagged')&&w[1]==='vlan'){const r=pvLines(c,p,w[2],k==='tagged',neg);if(r.err)errs.push(r.err);else errs.push(...R3(s,r.g))}else return E()}return o(errs)}
 return E()}
function pcConf(t,id){const c=t.lab.cfg[id],L=[`hostname "${c.host}"`];if(c.ipRouting)L.push('ip routing');
 for(const r of c.routes)L.push(`ip route ${r.p} ${maskOf(r.l)} ${r.nh||r.ifn}`);
 for(const[k,p]of Object.entries(c.ports))if(p.shut||p.desc){L.push(`interface ${k}`);if(p.desc)L.push(`   name "${p.desc}"`);if(p.shut)L.push('   disable');L.push('   exit')}
 if(c.ospf){L.push('router ospf');if(c.ospf.rid)L.push(`   router-id ${c.ospf.rid}`);L.push('   area backbone','   exit')}
 for(const v of allVlans(c)){const{u,t:tg}=vlanMembers(c,v),sv=c.svis[v];L.push(`vlan ${v}`,`   name "${v===1?'DEFAULT_VLAN':c.vlans[v]&&c.vlans[v]!=='default'?c.vlans[v]:'VLAN'+v}"`);if(u.length)L.push(`   untagged ${prange(u)}`);if(tg.length)L.push(`   tagged ${prange(tg)}`);
  if(sv?.ip)L.push(`   ip address ${sv.ip} ${maskOf(sv.len)}`);else if(v===1)L.push('   no ip address');if(sv?.helper)L.push(`   ip helper-address ${sv.helper}`);if(sv?.ospfArea!=null)L.push(`   ip ospf ${sv.ip} area ${sv.ospfArea===0?'backbone':n2ip(sv.ospfArea>>>0)}`);L.push('   exit')}
 return L.join('\n')}

/* ======================= Extreme EXOS (Switch Engine) ======================= */
const xv=c=>c.exv||(c.exv={Default:1});
const xName=(c,v)=>{v=+v;const e=Object.entries(xv(c)).find(([,tg])=>+tg===v);return e?e[0]:v===1?'Default':`VLAN_${String(v).padStart(4,'0')}`};
function exCli(s,t,c,line){const raw=line.trim();if(!raw)return'';if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);const w=splitQ(raw).map(unq),k=(w[0]||'').toLowerCase();const E=m=>`\n${m?'Error: '+m:"%% Invalid input detected at '^' marker."}`;const o=e=>e.length?E(e.join('; ')):'';
 const id=s.node.id,X=xv(c),tag=nm=>X[nm]??(X[Object.keys(X).find(x=>x.toLowerCase()===String(nm).toLowerCase())]);
 if(k==='exit'||k==='logout'||k==='quit')return'__close__';if(k==='ping')return pingOut(s,w.at(-1));if(k==='traceroute')return traceOut(s,w.at(-1));
 if(k==='save')return'The configuration file primary.cfg already exists.\nDo you want to save configuration to primary.cfg and overwrite it? (y/N) Yes\nSaving configuration on master .... done!';
 if(k==='show'){const r=w.slice(1).join(' ').toLowerCase();
  if(/^conf/.test(r))return cfgTextOf(t,id);
  if(/^vlan$/.test(r))return'-----------------------------------------------------------------------------------------------\nName            VID  Protocol Addr       Flags                         Proto  Ports  Virtual\n-----------------------------------------------------------------------------------------------\n'+allVlans(c).map(v=>{const{u,t:tg}=vlanMembers(c,v),sv=c.svis[v];return`${xName(c,v).padEnd(16)}${String(v).padEnd(5)}${(sv?.ip?sv.ip+' /'+sv.len:'------------------').padEnd(19)}${sv?.ip&&c.ipRouting?'-f------------------------------':'--------------------------------'} ANY    ${u.length+tg.length}/${u.length+tg.length}   VR-Default`}).join('\n');
  {const m=r.match(/^vlan (\S+)$/);if(m){const v=tag(m[1]);if(v==null)return E(`VLAN "${m[1]}" 없음`);const{u,t:tg}=vlanMembers(c,v);return`VLAN Interface with name ${xName(c,v)} created by user\n    Tagging:   802.1Q Tag ${v}\n    Ports:     ${u.length+tg.length}.\n       Untag:  ${prange(u)||'-'}\n       Tagged: ${prange(tg)||'-'}`}}
  if(/^iproute/.test(r))return'Ori  Destination        Gateway         Mtr  Flags         VLAN       Duration\n'+ribOf(s).map(e=>`${({C:'#d',S:'#s','S*':'#s',O:'#oa','O E2':'#oe',R:'#r',B:'#be'}[e.src]||e.src).padEnd(5)}${(e.p+'/'+e.l).padEnd(19)}${(e.nhs[0]?.ip||'').padEnd(16)}${String(e.m||1).padEnd(5)}U------um--f-  ${xName(c,String(e.nhs[0]?.ifn||'').replace(/^Vlan/,'')).padEnd(11)}0d:1h:0m:0s`).join('\n');
  if(/^ipconfig/.test(r))return'Router Interfaces          IP Address      Flags          Nsec  Nskip\n'+Object.entries(c.svis).filter(([,sv])=>sv.ip).map(([v,sv])=>`${xName(c,v).padEnd(27)}${(sv.ip+' /'+sv.len).padEnd(16)}E${c.ipRouting?'U':'-'}--f--------`).join('\n');
  if(/^ports?/.test(r))return'Port     Display              VLAN Name          Port  Link\n#        String               (or # VLANs)       State State\n'+ifsOf3(s).filter(x=>x.kind==='port').map(x=>{const p=c.ports[x.name],n=p.mode==='trunk'?`(${p.allowed==='all'?'all':p.allowed.length+(+p.native?1:0)})`:xName(c,p.vlan);return`${x.name.padEnd(9)}${(p.desc||'').padEnd(21)}${n.padEnd(19)}${x.admin?'E':'D'}     ${x.link?'A':'R'}`}).join('\n');
  if(/^ospf nei/.test(r))return iosShow(s,'show ip ospf neighbor');if(/^(lldp|edp)/.test(r))return iosShow(s,'show cdp neighbors');
  if(/^ver/.test(r))return`Switch      : ${s.node.model||''}\nImage   : ExtremeXOS version 31.7 (FabricOps 랩 모델 — 실제 OS 아님)`;
  return E()}
 const pv=(v,ports,tagged,neg)=>{const errs=[];for(const p of ports){const r=pvLines(c,p,v,tagged,neg);if(r.err){errs.push(r.err);continue}errs.push(...R3(s,r.g))}return errs};
 if(k==='create'&&w[1]==='vlan'){let nm=w[2],v=null;if(!nm)return E();const ti=w.indexOf('tag');if(ti>0)v=+w[ti+1];if(/^\d+$/.test(nm)&&v==null){v=+nm;nm=`VLAN_${nm.padStart(4,'0')}`}if(tag(nm)!=null)return E(`VLAN ${nm} 이미 있음`);X[nm]=v;if(v!=null)return o(R3(s,[`vlan ${v}`]));labChanged(t);return''}
 if(k==='delete'&&w[1]==='vlan'){const v=tag(w[2]);if(v==null)return E(`VLAN "${w[2]}" 없음`);delete X[Object.keys(X).find(x=>X[x]===v)];return o(R3(s,[`no vlan ${v}`]))}
 if(k==='configure'||k==='config'||k==='conf'){const a=w.slice(1),a0=(a[0]||'').toLowerCase();
  if(a0==='snmp'&&/sysname/i.test(a[1]))return o(R3(s,[`hostname ${a[2]}`]));
  if(a0==='vlan'){const nm=a[1],r=a.slice(2).map(x=>x.toLowerCase());
   if(r[0]==='tag'){X[nm]=+a[3];return o(R3(s,[`vlan ${a[3]}`]))}
   const v=tag(nm);if(v==null)return E(`VLAN "${nm}" 없음 · create vlan ${nm} tag N 먼저`);
   if((r[0]==='add'||r[0]==='delete')&&r[1]==='ports'){const ps=a[4]==='all'?Object.keys(c.ports):plist(a[4]);return o(pv(v,ps,r[3]==='tagged',r[0]==='delete'))}
   if(r[0]==='ipaddress'){const x=ipMask(a[3],a[4]);if(!x)return E('ipaddress 10.0.0.1/24 형식');return o(R3(s,[`interface Vlan${v}`,`ip address ${ipm(x)}`]))}}
  if(a0==='iproute'){const add=(a[1]||'').toLowerCase()==='add';const q=a.slice(2);let p,m,nh;if((q[0]||'').toLowerCase()==='default'){p='0.0.0.0';m='0.0.0.0';nh=q[1]}else{const r=pcRoute(q);if(!r)return E('configure iproute add 10.0.0.0/8 10.0.0.1');({p,m,nh}=r)}return o(R3(s,[`${add?'':'no '}ip route ${p} ${m} ${nh}`]))}
  if(a0==='ospf'){const r=a.slice(1).map(x=>x.toLowerCase());if(r[0]==='routerid')return o(R3(s,['router ospf 1',`router-id ${a[2]}`]));
   if((r[0]==='add'||r[0]==='delete')&&r[1]==='vlan'){const v=tag(a[3]);if(v==null)return E(`VLAN "${a[3]}" 없음`);const ar=areaNum(a[a.findIndex(x=>x.toLowerCase()==='area')+1]||'0');return o([...R3(s,['router ospf 1',...(r.includes('passive')?[`passive-interface Vlan${v}`]:[])]),...R3(s,[`interface Vlan${v}`,r[0]==='add'?`ip ospf 1 area ${ar}`:'no ip ospf 1 area 0'])])}}
  if(a0==='ports'){const ps=plist(a[1]);if(/display-string/i.test(a[2]))return o(ps.flatMap(p=>R3(s,[`interface ${p}`,`description ${a[3]}`])))}
  if(a0==='ipaddress'||a0==='mgmt')return'';return E()}
 if(k==='unconfigure'&&w[1]==='vlan'&&/ipaddress/i.test(w[3])){const v=tag(w[2]);if(v==null)return E();return o(R3(s,[`interface Vlan${v}`,'no ip address']))}
 if(k==='enable'||k==='disable'){const on=k==='enable',a1=(w[1]||'').toLowerCase();
  if(a1==='ipforwarding')return o(R3(s,[`${on?'':'no '}ip routing`]));if(a1==='ospf')return on?o(R3(s,['router ospf 1'])):o(R3(s,['no router ospf 1']));
  if(a1==='ports'||a1==='port')return o(plist(w[2]).flatMap(p=>R3(s,[`interface ${p}`,on?'no shutdown':'shutdown'])));if(['sharing','stpd','lldp','edp','ssh2','web','telnet','snmp','bgp'].includes(a1))return'';return E()}
 return E()}
function exConf(t,id){const c=t.lab.cfg[id],L=['#','# Module devmgr configuration:','#',`configure snmp sysName "${c.host}"`,'#','# Module vlan configuration:','#'];
 for(const v of allVlans(c))if(v!==1)L.push(`create vlan "${xName(c,v)}"`,`configure vlan ${xName(c,v)} tag ${v}`);
 for(const v of allVlans(c)){const{u,t:tg}=vlanMembers(c,v);if(u.length)L.push(`configure vlan ${xName(c,v)} add ports ${prange(u)} untagged`);if(tg.length)L.push(`configure vlan ${xName(c,v)} add ports ${prange(tg)} tagged`)}
 for(const[v,sv]of Object.entries(c.svis))if(sv.ip){L.push(`configure vlan ${xName(c,v)} ipaddress ${sv.ip} ${maskOf(sv.len)}`);if(c.ipRouting)L.push(`enable ipforwarding vlan ${xName(c,v)}`)}
 for(const[k,p]of Object.entries(c.ports)){if(p.shut)L.push(`disable ports ${k}`);if(p.desc)L.push(`configure ports ${k} display-string ${p.desc}`)}
 L.push('#','# Module rtmgr configuration:','#');for(const r of c.routes)L.push(r.l===0?`configure iproute add default ${r.nh}`:`configure iproute add ${r.p} ${maskOf(r.l)} ${r.nh}`);
 if(c.ospf){L.push('#','# Module ospf configuration:','#');if(c.ospf.rid)L.push(`configure ospf routerid ${c.ospf.rid}`);for(const[v,sv]of Object.entries(c.svis))if(sv.ospfArea!=null)L.push(`configure ospf add vlan ${xName(c,v)} area ${n2ip(sv.ospfArea>>>0)}${c.ospf.passive.includes('Vlan'+v)?' passive':''}`);L.push('enable ospf')}
 return L.join('\n')}

/* ======================= MikroTik RouterOS ======================= */
const ROSV=new Set(['add','set','remove','print','enable','disable','export','edit','find']);
const rIf=(c,nm)=>c._alias?.[String(nm).toLowerCase()]||nm;
const rosName=(c,ifn)=>{for(const[a,r]of Object.entries(c._alias||{}))if(r===ifn)return a;return ifn==='Loopback0'?'lo':ifn};
function rosTok(raw){const out=[];let cur='',q=false;for(const ch of raw){if(ch==='"'){q=!q;continue}if(ch===' '&&!q){if(cur)out.push(cur);cur='';continue}cur+=ch}if(cur)out.push(cur);return out}
function rosFw(s,c){const R=c._rf||[];const L=['no ip access-list extended ROS-FWD'];const tgts=[...Object.entries(c.ports).filter(([,p])=>p.ip).map(([k])=>k),...Object.entries(c.subifs).filter(([,p])=>p.ip).map(([k])=>k)];
 if(!R.length)return[...L,...tgts.flatMap(k=>[`interface ${k}`,'no ip access-group ROS-FWD in'])];
 const ad=x=>!x?'any':x.len===32?`host ${x.ip}`:`${n2ip(netOf(x.ip,x.len))} ${wildOf(x.len)}`;
 return[...L,'ip access-list extended ROS-FWD',...R.map(r=>`${r.act==='accept'?'permit':'deny'} ${r.proto||'ip'} ${ad(r.src)} ${ad(r.dst)}${r.port&&(r.proto==='tcp'||r.proto==='udp')?' eq '+r.port:''}`),'permit ip any any','exit',...tgts.flatMap(k=>[`interface ${k}`,'ip access-group ROS-FWD in'])]}
function rosCli(s,t,c,line){let raw=line.trim();if(!raw)return'';if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);s.rp=s.rp||[];const id=s.node.id;
 if(/^(quit|exit)$/.test(raw))return'__close__';
 let tk=rosTok(raw);let path=[...s.rp];if(tk[0].startsWith('/')){path=[];const f=tk[0].slice(1);tk=f?[f,...tk.slice(1)]:tk.slice(1)}
 while(tk.length&&!ROSV.has(tk[0])&&!tk[0].includes('=')&&!/^\d/.test(tk[0])&&!['ping','traceroute','export'].includes(path.at(-1)||'')){const x=tk.shift();if(x==='..')path.pop();else path.push(x);if(['ping','export'].includes(x))break}
 const P=path.join(' '),verb=tk[0]||'';const kv={},pos=[];for(const x of tk.slice(verb&&ROSV.has(verb)?1:0)){const i=x.indexOf('=');if(i>0)kv[x.slice(0,i)]=x.slice(i+1);else pos.push(x)}
 const E=m=>m?`failure: ${m}`:`bad command name ${tk[0]||P} (line 1 column 1)`;const o=e=>e.length?'failure: '+e.join('; '):'';
 if(!verb&&!tk.length&&!['ping','export','tool traceroute'].includes(P)){if(path.length&&!/^(system|ip|interface|routing|tool)( |$)/.test(P))return E();s.rp=path;return''}
 if(P==='ping'||P==='tool ping'){const ip=pos[0]||kv.address;if(!ip||ip2n(ip)==null)return E('ping 10.0.0.1');return pingOut(s,ip,kv['src-address'],'ros')}
 if(P==='tool traceroute'||P==='traceroute')return traceOut(s,pos[0]||kv.address);
 if(P==='export'||verb==='export')return cfgTextOf(t,id);
 if(P==='system identity'){if(verb==='set'&&kv.name)return o(R3(s,[`hostname ${kv.name}`]));if(verb==='print')return`  name: ${c.host}`;return E()}
 if(P==='system resource'&&verb==='print')return`             uptime: 1h\n            version: 7.16 (stable) (FabricOps 랩 모델 — 실제 OS 아님)\n         board-name: ${s.node.model||''}\n           cpu-load: 1%`;
 if(P==='ip address'){
  if(verb==='add'){const a=cidr(kv.address)||(ip2n(kv.address)!=null?{ip:kv.address,len:32}:null);if(!a)return E('address=10.0.0.1/24 형식');if(!kv.interface)return E('interface= 가 필요합니다');const ifn=rIf(c,kv.interface);const pp=c.ports[ifn];
   if(/^lo/.test(kv.interface))return o(R3(s,['interface Loopback0',`ip address ${ipm(a)}`]));
   return o(R3(s,[`interface ${ifn}`,...(pp&&pp.mode!=='routed'?['no switchport']:[]),`ip address ${ipm(a)}`,...(kv.disabled==='yes'?['shutdown']:['no shutdown'])]))}
  const rows=ifsOf3(s).filter(x=>x.ip);
  if(verb==='remove'){const r=/^\d+$/.test(pos[0]||'')?rows[+pos[0]]:rows.find(x=>raw.includes(`interface=${rosName(c,x.name)}`)||raw.includes(`address=${x.ip}`));if(!r)return E('no such item');return o(R3(s,[`interface ${r.name}`,'no ip address']))}
  if(verb==='print')return'Flags: X - DISABLED, I - INVALID; D - DYNAMIC\nColumns: ADDRESS, NETWORK, INTERFACE\n#   ADDRESS            NETWORK         INTERFACE\n'+rows.map((x,i)=>`${String(i).padEnd(2)}${x.admin?' ':'X'} ${(x.ip+'/'+x.len).padEnd(19)}${n2ip(netOf(x.ip,x.len)).padEnd(16)}${rosName(c,x.name)}`).join('\n');return E()}
 if(P==='ip route'){const st=c.routes;
  if(verb==='add'){const d=cidr(kv['dst-address']||'0.0.0.0/0');if(!d||!kv.gateway)return E('dst-address=0.0.0.0/0 gateway=10.0.0.1');const g=ip2n(kv.gateway)!=null?kv.gateway:rIf(c,kv.gateway);return o(R3(s,[`ip route ${n2ip(netOf(d.ip,d.len))} ${maskOf(d.len)} ${g}${kv.distance?' '+kv.distance:''}`]))}
  if(verb==='remove'){const r=st[+pos[0]];if(!r)return E('no such item');return o(R3(s,[`no ip route ${r.p} ${maskOf(r.l)} ${r.nh||r.ifn}`]))}
  if(verb==='print')return'Flags: D - DYNAMIC; A - ACTIVE; c - CONNECT, s - STATIC, o - OSPF, b - BGP\nColumns: DST-ADDRESS, GATEWAY, DISTANCE\n#     DST-ADDRESS       GATEWAY          DISTANCE\n'+ribOf(s).map(e=>{const f={C:'DAc',S:'As','S*':'As',O:'DAo','O E2':'DAo',B:'DAb',R:'DAr'}[e.src]||'DA';const si=e.src==='S'||e.src==='S*'?String(st.findIndex(r=>r.p===e.p&&r.l===e.l)):'';return`${si.padEnd(2)}${f.padEnd(4)}${(e.p+'/'+e.l).padEnd(18)}${(e.nhs[0]?.ip||rosName(c,e.nhs[0]?.ifn||'')).padEnd(17)}${e.ad||0}`}).join('\n');return E()}
 if(P==='interface'){if((verb==='disable'||verb==='enable')&&pos[0])return o(pos[0].split(',').flatMap(n=>R3(s,[`interface ${rIf(c,n)}`,verb==='disable'?'shutdown':'no shutdown'])));
  if(verb==='set'&&pos[0]){const L=[`interface ${rIf(c,pos[0])}`];if(kv.disabled)L.push(kv.disabled==='yes'?'shutdown':'no shutdown');if(kv.comment)L.push(`description ${kv.comment}`);return o(R3(s,L))}
  if(verb==='print')return'Flags: R - RUNNING; X - DISABLED\nColumns: NAME, TYPE, ACTUAL-MTU\n #    NAME        TYPE    ACTUAL-MTU\n'+ifsOf3(s).filter(x=>x.kind!=='svi').map((x,i)=>` ${String(i).padEnd(2)}${x.admin?(x.link?'R ':'  '):'X '} ${rosName(c,x.name).padEnd(12)}${(x.kind==='sub'?'vlan':x.kind==='loop'?'loopback':'ether').padEnd(8)}1500`).join('\n');return E()}
 if(P==='interface vlan'){if(verb==='add'){const v=+kv['vlan-id'],par=rIf(c,kv.interface||''),nm=kv.name||`vlan${v}`;if(!v||!c.ports[par])return E('name=vlan10 vlan-id=10 interface=ether2');const sub=`${par}.${v}`;const e=R3(s,[`interface ${sub}`,`encapsulation dot1Q ${v}`,'no shutdown']);if(!e.length){(c._alias=c._alias||{})[nm.toLowerCase()]=sub;labChanged(t)}return o(e)}
  if(verb==='print')return'Columns: NAME, MTU, ARP, VLAN-ID, INTERFACE\n#  NAME      MTU   ARP      VLAN-ID  INTERFACE\n'+Object.entries(c._alias||{}).map(([a,r],i)=>`${String(i).padEnd(3)}${a.padEnd(10)}1500  enabled  ${String(c.subifs[r]?.vlan||'').padEnd(9)}${c.subifs[r]?.parent||''}`).join('\n');return E()}
 if(P==='interface bridge'||P==='interface bridge port'||P==='interface bridge vlan')return E('랩에서는 브리지 대신 라우터 포트 · VLAN 서브인터페이스로 구성하세요 (/interface vlan add)');
 if(P==='routing ospf instance'){if(verb==='add'||verb==='set')return o(R3(s,['router ospf 1',...(kv['router-id']?[`router-id ${kv['router-id']}`]:[]),...(kv.redistribute?kv.redistribute.split(',').map(x=>`redistribute ${x==='connected'?'connected':x}`):[]),...(kv['originate-default']==='always'?['default-information originate always']:kv['originate-default']==='if-installed'?['default-information originate']:[])]));if(verb==='print')return iosShow(s,'show ip protocols');return E()}
 if(P==='routing ospf area'){if(verb==='add'){(c._ra=c._ra||{})[kv.name||'backbone']=kv['area-id']||'0.0.0.0';labChanged(t);return''}if(verb==='print')return Object.entries(c._ra||{backbone:'0.0.0.0'}).map(([n,a],i)=>` ${i}  name="${n}" area-id=${a} instance=default-v2`).join('\n');return E()}
 if(P==='routing ospf interface-template'){if(verb!=='add')return verb==='print'?'(템플릿 목록은 /export 로 확인)':E();const ar=areaNum((c._ra||{})[kv.area]||(kv.area==='backbone'||!kv.area?'0.0.0.0':kv.area));const L=['router ospf 1'];
  for(const n of (kv.networks||'').split(',').filter(Boolean)){const a=cidr(n);if(!a)return E('networks=10.0.0.0/24');L.push(`network ${n2ip(netOf(a.ip,a.len))} ${wildOf(a.len)} area ${ar}`)}
  if(kv.interfaces)for(const i of kv.interfaces.split(','))L.push(...(kv.passive!=null||raw.includes(' passive')?[`passive-interface ${rIf(c,i)}`]:[]));if(raw.includes(' passive')&&kv.networks){}return o(R3(s,L))}
 if(P==='routing ospf neighbor'&&verb==='print')return iosShow(s,'show ip ospf neighbor');
 if(P==='routing bgp connection'){if(verb==='add'){const as=kv.as||kv['local.as'],ip=kv['remote.address'],ras=kv['remote.as'];if(!as||!ip||!ras)return E('as=65001 remote.address=10.0.0.2 remote.as=65002');return o(R3(s,[`router bgp ${as}`,`neighbor ${ip.replace(/\/\d+$/,'')} remote-as ${ras}`,...(kv['output.network']?[]:[])]))}if(verb==='print')return iosShow(s,'show ip bgp summary');return E()}
 if(P==='routing bgp session'&&verb==='print')return iosShow(s,'show ip bgp summary');
 if(P==='ip firewall address-list'&&verb==='add'){(c._al=c._al||{})[kv.list]=(c._al[kv.list]||[]).concat(kv.address);labChanged(t);return''}
 if(P==='ip firewall nat'){if(verb==='add'){
   if(kv.chain==='srcnat'&&(kv.action==='masquerade'||kv.action==='src-nat')){const out=rIf(c,kv['out-interface']||'');if(!out||(!c.ports[out]&&!c.subifs[out]))return E('out-interface=ether1 이 필요합니다');const n=(c._rn=(c._rn||0)+1);return o(R3(s,patLines(c,out,cidr(kv['src-address']||''),190+n%9)))}
   if(kv.chain==='dstnat'&&kv.action==='dst-nat'){const g=kv['dst-address'],l=kv['to-addresses'];if(!g||!l)return E('dst-address= to-addresses= 가 필요합니다');return o(R3(s,[`ip nat inside source static ${l} ${g}`]))}
   return E('chain=srcnat action=masquerade 또는 chain=dstnat action=dst-nat 를 지원합니다')}
  if(verb==='print')return iosShow(s,'show ip nat statistics');return E()}
 if(P==='ip firewall filter'){if(verb==='add'){if(kv.chain!=='forward')return kv.chain==='input'?'':E('chain=forward 를 지원합니다');const act=kv.action==='accept'?'accept':'drop';const r={act,proto:kv.protocol,src:cidr(kv['src-address']||'')||(ip2n(kv['src-address'])!=null?{ip:kv['src-address'],len:32}:null),dst:cidr(kv['dst-address']||'')||(ip2n(kv['dst-address'])!=null?{ip:kv['dst-address'],len:32}:null),port:kv['dst-port']};(c._rf=c._rf||[]).push(r);return o(R3(s,rosFw(s,c)))}
  if(verb==='remove'){(c._rf||[]).splice(+pos[0],1);return o(R3(s,rosFw(s,c)))}
  if(verb==='print')return'Flags: X - disabled, I - invalid; D - dynamic\n'+(c._rf||[]).map((r,i)=>` ${i}    chain=forward action=${r.act}${r.proto?' protocol='+r.proto:''}${r.src?` src-address=${r.src.ip}/${r.src.len}`:''}${r.dst?` dst-address=${r.dst.ip}/${r.dst.len}`:''}${r.port?' dst-port='+r.port:''}`).join('\n');return E()}
 if(P==='ip neighbor'&&verb==='print')return iosShow(s,'show cdp neighbors');
 if(P==='ip dhcp-client'||P==='ip dns'||P==='ip service'||P==='system ntp client'||P==='user')return'';
 return E()}
function rosPrompt(s){return`[admin@${host3(s)}] ${s.rp?.length?'/'+s.rp.join('/')+'>':'>'}`}
function rosConf(t,id){const c=t.lab.cfg[id],L=[`# ${new Date().toISOString().slice(0,10)} by RouterOS 7.16 (FabricOps 랩)`];
 const al=Object.entries(c._alias||{});if(al.length){L.push('/interface vlan');for(const[a,r]of al)L.push(`add interface=${c.subifs[r]?.parent} name=${a} vlan-id=${c.subifs[r]?.vlan}`)}
 const ips=[...Object.entries(c.ports).filter(([,p])=>p.ip).map(([k,p])=>[k,p]),...Object.entries(c.subifs).filter(([,p])=>p.ip).map(([k,p])=>[rosName(c,k),p]),...Object.entries(c.loops).filter(([,p])=>p.ip).map(([k,p])=>['lo',p])];
 if(ips.length){L.push('/ip address');for(const[k,p]of ips)L.push(`add address=${p.ip}/${p.len} interface=${k} network=${n2ip(netOf(p.ip,p.len))}`)}
 const dis=Object.entries(c.ports).filter(([,p])=>p.shut);if(dis.length){L.push('/interface ethernet');for(const[k]of dis)L.push(`set [ find default-name=${k} ] disabled=yes`)}
 if(c.nat.dyn.length||c.nat.statics.length){L.push('/ip firewall nat');for(const d of c.nat.dyn)L.push(`add action=masquerade chain=srcnat out-interface=${rosName(c,d.ifn||'')}`);for(const st of c.nat.statics)L.push(`add action=dst-nat chain=dstnat dst-address=${st.g} to-addresses=${st.l}`)}
 if(c._rf?.length){L.push('/ip firewall filter');for(const r of c._rf)L.push(`add action=${r.act} chain=forward${r.proto?' protocol='+r.proto:''}${r.src?` src-address=${r.src.ip}/${r.src.len}`:''}${r.dst?` dst-address=${r.dst.ip}/${r.dst.len}`:''}${r.port?' dst-port='+r.port:''}`)}
 if(c.routes.length){L.push('/ip route');for(const r of c.routes)L.push(`add dst-address=${r.p}/${r.l} gateway=${r.nh||rosName(c,r.ifn)}${r.ad&&r.ad!==1?' distance='+r.ad:''}`)}
 if(c.ospf){L.push('/routing ospf instance',`add name=default-v2${c.ospf.rid?' router-id='+c.ospf.rid:''}`,'/routing ospf area',...Object.entries(c._ra||{backbone:'0.0.0.0'}).map(([n,a])=>`add area-id=${a} instance=default-v2 name=${n}`),'/routing ospf interface-template');
  for(const n of c.ospf.nets)L.push(`add area=${Object.entries(c._ra||{}).find(([,a])=>areaNum(a)===+n.area)?.[0]||'backbone'} networks=${n.ip}/${n.len}`)}
 if(c.bgp){L.push('/routing bgp connection');for(const[ip,nb]of Object.entries(c.bgp.nbrs))L.push(`add as=${c.bgp.asn} local.role=${+nb.ras===+c.bgp.asn?'ibgp':'ebgp'} name=peer-${ip} remote.address=${ip} remote.as=${nb.ras}`)}
 L.push('/system identity',`set name=${c.host}`);return L.join('\n')}

/* ======================= VyOS · Ubiquiti EdgeOS (set/commit) ======================= */
function vyStmt(s,c,w,neg){const k=w.join(' '),E=m=>({err:m});let m;const ifo=n=>/^lo$/.test(n)?'Loopback0':n;
 if(w[0]==='system'&&w[1]==='host-name')return{g:[neg?'hostname '+s.node.name:`hostname ${unq(w[2])}`]};
 if(w[0]==='system'||w[0]==='service')return{g:[]};
 if(w[0]==='interfaces'&&['ethernet','loopback','bonding'].includes(w[1])){let ifn=ifo(w[2]),r=w.slice(3),pre=[];if(!ifn)return E('인터페이스 이름이 필요합니다');
  if(r[0]==='vif'){const v=r[1];if(!/^\d+$/.test(v||''))return E('vif 번호');ifn=`${ifn}.${v}`;pre=[`interface ${ifn}`,`encapsulation dot1Q ${v}`];r=r.slice(2)}else pre=[`interface ${ifn}`];
  if(w[1]==='ethernet'&&!c.ports[w[2]])return E(`${w[2]} 포트가 없습니다 (케이블이 연결된 포트: ${Object.keys(c.ports).join(', ')||'없음'})`);
  if(r[0]==='address'){if(r[1]==='dhcp')return{g:[]};const a=cidr(r[1]);if(!a&&!neg)return E('address 10.0.0.1/24 형식');return{g:[...pre,neg?'no ip address':`ip address ${ipm(a)}`]}}
  if(r[0]==='description')return{g:[...pre,neg?'no description':`description ${unq(r.slice(1).join(' '))}`]};
  if(r[0]==='disable')return{g:[...pre,neg?'no shutdown':'shutdown']};
  if(!r.length)return neg?{g:[`no interface ${ifn}`]}:{g:pre};if(['duplex','speed','mtu','hw-id','firewall'].includes(r[0]))return{g:[]};return E(`interfaces ${w[1]} ${w[2]} ${r[0]} 은(는) 지원하지 않습니다`)}
 if(w[0]==='protocols'&&w[1]==='static'&&w[2]==='route'){const a=cidr(w[3]);if(!a)return E('route 0.0.0.0/0 형식');const net=`${n2ip(netOf(a.ip,a.len))} ${maskOf(a.len)}`;
  if(w[4]==='next-hop'){if(!w[5])return neg?{g:[]}:E('next-hop 주소');const ad=w[6]==='distance'?' '+w[7]:'';return{g:[`${neg?'no ':''}ip route ${net} ${w[5]}${ad}`]}}
  if(w[4]==='interface'||w[4]==='blackhole')return w[4]==='interface'?{g:[`${neg?'no ':''}ip route ${net} ${w[5]}`]}:E('blackhole 은 랩에서 지원하지 않습니다');if(neg)return{g:c.routes.filter(r=>r.p===n2ip(netOf(a.ip,a.len))&&r.l===a.len).map(r=>`no ip route ${net} ${r.nh||r.ifn}`)};return E()}
 if(w[0]==='protocols'&&w[1]==='ospf'){const r=w.slice(2);
  if(r[0]==='area'&&r[2]==='network'){const a=cidr(r[3]);if(!a)return E('network 10.0.0.0/24');return{g:['router ospf 1',`${neg?'no ':''}network ${n2ip(netOf(a.ip,a.len))} ${wildOf(a.len)} area ${areaNum(r[1])}`]}}
  if((r[0]==='parameters'&&r[1]==='router-id')||r[0]==='router-id'){const ip=r[0]==='router-id'?r[1]:r[2];return{g:['router ospf 1',`${neg?'no ':''}router-id ${ip||''}`]}}
  if(r[0]==='passive-interface'&&r[1]!=='default')return{g:['router ospf 1',`${neg?'no ':''}passive-interface ${ifo(r[1])}`]};
  if(r[0]==='interface'&&r[2]==='area')return{g:['router ospf 1',`interface ${ifo(r[1])}`,neg?'no ip ospf 1 area 0':`ip ospf 1 area ${areaNum(r[3])}`]};
  if(r[0]==='interface'&&r[2]==='passive')return{g:['router ospf 1',`${neg?'no ':''}passive-interface ${ifo(r[1])}`]};
  if(r[0]==='interface'&&r[2]==='cost')return{g:[`interface ${ifo(r[1])}`,neg?'no ip ospf cost':`ip ospf cost ${r[3]}`]};
  if(r[0]==='redistribute')return{g:['router ospf 1',`${neg?'no ':''}redistribute ${r[1]==='kernel'?'static':r[1]}`]};
  if(r[0]==='default-information'&&r[1]==='originate')return{g:['router ospf 1',`${neg?'no ':''}default-information originate${r[2]==='always'?' always':''}`]};
  if(!r.length)return{g:[neg?'no router ospf 1':'router ospf 1']};return{g:[]}}
 if(w[0]==='protocols'&&w[1]==='bgp'){let as,r;if(/^\d+$/.test(w[2]||'')){as=w[2];r=w.slice(3)}else{r=w.slice(2);if(r[0]==='system-as'||r[0]==='local-as'){c._vyas=r[1];s._vyasP=r[1];return{g:[`router bgp ${r[1]}`]}}as=c._vyas||s._vyasP;if(!as)return E('먼저 set protocols bgp system-as 65001')}
  if(r[0]==='neighbor'&&r[2]==='remote-as')return{g:[`router bgp ${as}`,`${neg?'no ':''}neighbor ${r[1]} remote-as ${r[3]}`]};
  if(r[0]==='neighbor'&&r[2]==='update-source')return{g:[`router bgp ${as}`,`neighbor ${r[1]} update-source ${ifo(r[3])}`]};
  if(r[0]==='neighbor'&&(r[2]==='ebgp-multihop'))return{g:[`router bgp ${as}`,`neighbor ${r[1]} ebgp-multihop ${r[3]||2}`]};
  if(r[0]==='neighbor'&&(r[2]==='address-family'||r[2]==='nexthop-self'||r.includes('nexthop-self')))return{g:r.includes('nexthop-self')?[`router bgp ${as}`,`neighbor ${r[1]} next-hop-self`]:[]};
  if(r[0]==='network'||(r[0]==='address-family'&&r[2]==='network')){const a=cidr(r[0]==='network'?r[1]:r[3]);if(!a)return E('network 192.168.1.0/24');return{g:[`router bgp ${as}`,`${neg?'no ':''}network ${n2ip(netOf(a.ip,a.len))} mask ${maskOf(a.len)}`]}}
  if((r[0]==='parameters'&&r[1]==='router-id'))return{g:[`router bgp ${as}`,`router-id ${r[2]}`]};
  if(r[0]==='address-family'&&r[2]==='redistribute')return{g:[`router bgp ${as}`,`${neg?'no ':''}redistribute ${r[3]}`]};
  if(!r.length)return{g:[`${neg?'no ':''}router bgp ${as}`]};return{g:[]}}
 if(w[0]==='nat'&&w[1]==='source'&&w[2]==='rule'){const N=w[3],r=w.slice(4),R=(c._vyn=c._vyn||{})[N]||(c._vyn[N]={});
  if(neg&&!r.length){delete c._vyn[N];return{nat:true,g:[]}}
  if(r[0]==='outbound-interface'){R.out=ifo(r[1]==='name'?r[2]:r[1]);return{nat:true,g:[]}}
  if(r[0]==='source'&&r[1]==='address'){R.src=r[2];return{nat:true,g:[]}}
  if(r[0]==='translation'&&r[1]==='address'){R.masq=r[2]==='masquerade'||!!r[2];return{nat:true,g:[]}}
  if(['description','protocol','log'].includes(r[0]))return{g:[]};return E(`nat source rule ${N} ${r[0]} 은(는) 지원하지 않습니다`)}
 if(w[0]==='nat'&&w[1]==='destination')return E('nat destination 은 랩에서 아직 지원하지 않습니다 (source masquerade 사용)');
 if(w[0]==='firewall')return E('firewall 규칙은 랩에서 아직 계산하지 않습니다');
 return E(`Configuration path: [${k}] is not valid`)}
function vyCli(s,t,c,line){const raw=line.trim();if(!raw)return'';if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);s.vym=s.vym||'op';s.vyc=s.vyc||[];let w=splitQ(raw).map(unq);const id=s.node.id;
 if(s.vym==='cfg'){const k=w[0];
  if(k==='set'||k==='delete'){if(w.length<2)return'\n  Invalid command\n';const r=vyStmt(s,{...c,_vyn:JSON.parse(JSON.stringify(c._vyn||{}))},w.slice(1),k==='delete');if(r.err)return`\n  ${r.err}\n\n  ${k==='set'?'Set':'Delete'} failed\n`;s.vyc.push({neg:k==='delete',w:w.slice(1)});return''}
  if(k==='commit'){if(!s.vyc.length)return'No configuration changes to commit';const errs=[];let nat=false;for(const x of s.vyc){const r=vyStmt(s,c,x.w,x.neg);if(r.err){errs.push(r.err);continue}if(r.nat)nat=true;if(r.g.length)errs.push(...R3(s,r.g))}
   if(nat){let i=0;for(const R of Object.values(c._vyn||{}))if(R.out&&R.masq){errs.push(...R3(s,patLines(c,R.out,cidr(R.src||''),180+(i++)%9)))}labChanged(t)}s.vyc=[];return errs.length?'[ commit ]\n'+errs.map(e=>'  '+e).join('\n')+'\n\n[[ 일부 설정이 반영되지 않았습니다 ]]':''}
  if(k==='compare'||(k==='show'&&w.length===1))return s.vyc.map(x=>`${x.neg?'-':'+'} ${x.w.join(' ')}`).join('\n')||'No changes between working and active configurations.';
  if(k==='discard'){s.vyc=[];return'  Changes have been discarded'}
  if(k==='save')return"Saving configuration to '/config/config.boot'...\nDone";
  if(k==='exit'||k==='quit'){if(s.vyc.length&&w[1]!=='discard')return"Cannot exit: configuration modified.\nUse 'exit discard' to discard the changes and exit.";s.vyc=[];s.vym='op';return'exit'}
  if(k==='run')w=w.slice(1);else if(k==='show'){w=['show','configuration',...w.slice(1)]}else return`\n  Invalid command: [${k}]\n`}
 const k=w[0];
 if(k==='configure'||k==='conf'){s.vym='cfg';return'[edit]'}if(k==='exit'||k==='quit')return'__close__';
 if(k==='ping'){const si=w.indexOf('source-address');return pingOut(s,w[1],si>0?w[si+1]:null)}if(k==='traceroute')return traceOut(s,w.at(-1));
 if(k==='show'){const r=w.slice(1).join(' ');
  if(/^conf/.test(r))return cfgTextOf(t,id);
  if(/^ip route/.test(r))return'Codes: K - kernel route, C - connected, S - static, R - RIP,\n       O - OSPF, B - BGP, > - selected route, * - FIB route\n\n'+ribOf(s).map(e=>{const cd=({C:'C',S:'S','S*':'S',O:'O','O E2':'O',R:'R',B:'B'}[e.src]||e.src);return e.src==='C'?`C>* ${e.p}/${e.l} is directly connected, ${e.nhs[0]?.ifn}`:`${cd}>* ${e.p}/${e.l} [${e.ad}/${e.m}] via ${e.nhs.map(h=>`${h.ip}, ${h.ifn}`).join(', ')}`}).join('\n');
  if(/^int/.test(r))return'Codes: S - State, L - Link, u - Up, D - Down, A - Admin Down\nInterface        IP Address                        S/L  Description\n---------        ----------                        ---  -----------\n'+ifsOf3(s).filter(x=>x.kind!=='svi').map(x=>`${(x.kind==='loop'?'lo':x.name).padEnd(17)}${(x.ip?x.ip+'/'+x.len:'-').padEnd(34)}${x.admin?'u':'A'}/${x.link?'u':'D'}  ${x.ref?.desc||''}`).join('\n');
  if(/^ip ospf nei/.test(r))return iosShow(s,'show ip ospf neighbor');if(/^ip bgp( summary)?/.test(r))return iosShow(s,'show ip bgp summary');if(/^nat source trans/.test(r))return iosShow(s,'show ip nat translations');if(/^lldp/.test(r))return iosShow(s,'show cdp neighbors');
  if(/^ver/.test(r))return`Version:          ${/edge/i.test(s.node.model||'')?'EdgeRouter v2.0.9':'VyOS 1.4'} (FabricOps 랩 모델 — 실제 OS 아님)\nHardware model:   ${s.node.model||''}`;
  return'\n  Invalid command: show ['+r+']\n'}
 return`\n  Invalid command: [${k}]\n`}
function vyPrompt(s){const u=/edge/i.test(s.node.model||'')||/ubiquiti/i.test(s.node.vendor||'')?'ubnt':'vyos';return s.vym==='cfg'?`${u}@${host3(s)}#`:`${u}@${host3(s)}:~$`}
function vyConf(t,id){const c=t.lab.cfg[id],L=[`set system host-name '${c.host}'`];
 for(const[k,p]of Object.entries(c.ports)){if(p.ip)L.push(`set interfaces ethernet ${k} address '${p.ip}/${p.len}'`);if(p.desc)L.push(`set interfaces ethernet ${k} description '${p.desc}'`);if(p.shut)L.push(`set interfaces ethernet ${k} disable`)}
 for(const[k,p]of Object.entries(c.subifs))if(p.ip)L.push(`set interfaces ethernet ${p.parent} vif ${p.vlan} address '${p.ip}/${p.len}'`);for(const p of Object.values(c.loops))if(p.ip)L.push(`set interfaces loopback lo address '${p.ip}/${p.len}'`);
 for(const[N,R]of Object.entries(c._vyn||{})){if(R.out)L.push(`set nat source rule ${N} outbound-interface name '${R.out}'`);if(R.src)L.push(`set nat source rule ${N} source address '${R.src}'`);if(R.masq)L.push(`set nat source rule ${N} translation address 'masquerade'`)}
 for(const r of c.routes)L.push(`set protocols static route ${r.p}/${r.l} next-hop ${r.nh||r.ifn}${r.ad&&r.ad!==1?' distance '+r.ad:''}`);
 if(c.ospf){if(c.ospf.rid)L.push(`set protocols ospf parameters router-id '${c.ospf.rid}'`);for(const n of c.ospf.nets)L.push(`set protocols ospf area ${n2ip(+n.area>>>0)} network '${n.ip}/${n.len}'`);for(const p of c.ospf.passive)L.push(`set protocols ospf passive-interface '${p}'`)}
 if(c.bgp){L.push(`set protocols bgp system-as '${c.bgp.asn}'`);for(const[ip,nb]of Object.entries(c.bgp.nbrs))L.push(`set protocols bgp neighbor ${ip} remote-as '${nb.ras}'`,`set protocols bgp neighbor ${ip} address-family ipv4-unicast`);for(const n of c.bgp.nets)L.push(`set protocols bgp address-family ipv4-unicast network '${n.ip||n.p}/${n.len??n.l}'`)}
 return L.join('\n')}

/* ======================= 진입점 연결 ======================= */
{const _cli=labCli;labCli=function(s,line){const t=s.labT||T();labSync(t);const c=t.lab.cfg[s.node.id];if(!c||c.kind==='host')return _cli(s,line);const d=devDialect(s);
 if(d==='comware')return cwCli(s,t,c,line);if(d==='aoscx'||d==='os10')return cxCli(s,t,c,line,d);if(d==='arubasw')return pcCli(s,t,c,line);if(d==='exos')return exCli(s,t,c,line);if(d==='routeros')return rosCli(s,t,c,line);if(d==='vyos')return vyCli(s,t,c,line);return _cli(s,line)}}
{const _p=labPrompt;labPrompt=function(s){const d=devDialect(s);if(d==='comware')return cwPrompt(s);if(d==='routeros')return rosPrompt(s);if(d==='vyos')return vyPrompt(s);
 if(d==='exos')return`* ${host3(s)}.1 #`;if(d==='arubasw'){const h=host3(s),a=s.am||'exec';return h+({exec:'#',config:'(config)#',vlan:`(vlan-${s.actx?.v})#`,if:`(eth-${s.actx?.ps?.join(',')})#`,ospf:'(ospf)#'}[a]||'#')}return _p(s)}}
{const _c=cfgTextOf;cfgTextOf=function(t,id){const n=t.nodes.find(x=>x.id===id),c=t.lab.cfg[id];if(!c||c.kind==='host')return _c(t,id);const d=dialectOf(n,c);
 if(d==='comware')return cwPost(vrpConf(t,id));if(d==='aoscx'||d==='os10')return cxConf(t,id,d);if(d==='arubasw')return pcConf(t,id);if(d==='exos')return exConf(t,id);if(d==='routeros')return rosConf(t,id);if(d==='vyos')return vyConf(t,id);return _c(t,id)}}
{const _h=labHelp;labHelp=function(s){const d=devDialect(s);
 if(d==='comware')return`<사용자 보기> system-view · display … · ping IP · tracert IP · save · quit
[시스템 보기] sysname SW1 · vlan 10 · vlan 10 to 20 · interface GigabitEthernet1/0/1 | Vlan-interface10 | LoopBack0
  ip route-static 0.0.0.0 0 10.0.0.2 · ospf 1 router-id 1.1.1.1 · bgp 65001 · acl advanced 3000 · interface range ...
[인터페이스] port link-mode route|bridge · port link-type access|trunk · port access vlan 10 · port trunk permit vlan 10 20 | all · port trunk pvid vlan 1
  ip address 10.0.0.1 24 · undo shutdown · description … · ospf 1 area 0 · packet-filter 3000 inbound · nat outbound 2000 · vrrp vrid 1 virtual-ip VIP
[ospf] area 0 → network 10.0.0.0 0.0.0.255 · import-route static|direct · default-route-advertise · silent-interface IF
[bgp] peer IP as-number N · peer IP connect-interface LoopBack0 · address-family ipv4 → network P M · import-route direct
display ip interface brief · ip routing-table · current-configuration · ospf peer · bgp peer · vlan · interface brief · arp · acl all · lldp neighbor-information list`;
 if(d==='aoscx')return`configure terminal · hostname SW1 · vlan 10 · interface 1/1/1 → no shutdown · vlan access 10 | vlan trunk allowed 10,20 · vlan trunk native 1
  routing (L3 포트) → ip address 10.0.0.1/30 · ip ospf 1 area 0.0.0.0 · interface vlan 10 → ip address 192.168.10.1/24 · interface loopback 0
ip route 0.0.0.0/0 10.0.0.2 · router ospf 1 → router-id 1.1.1.1 · passive-interface … · router bgp 65001 → neighbor 10.0.0.2 remote-as 65002
access-list ip NAME … · show ip route · show interface brief · show vlan · show ip ospf neighbors · show running-config · write memory · ping · traceroute`;
 if(d==='os10')return`configure terminal · hostname S1 · interface vlan10 → ip address 192.168.10.1/24 · interface ethernet1/1/1 → switchport access vlan 10 | switchport mode trunk · switchport trunk allowed vlan 10,20
  no switchport → ip address 10.0.0.1/30 · ip ospf 1 area 0 · interface loopback0 · ip route 0.0.0.0/0 10.0.0.2 · router ospf 1 → router-id 1.1.1.1 · router bgp 65001 → neighbor 10.0.0.2 → remote-as 65002
show ip route · show ip interface brief · show vlan · show running-configuration · write memory · ping · traceroute`;
 if(d==='arubasw')return`configure · hostname "SW1" · ip routing · ip route 0.0.0.0 0.0.0.0 10.0.0.1
vlan 10 → name "USERS" · untagged 1-12 · tagged 24 · ip address 192.168.10.1 255.255.255.0 · ip helper-address 10.0.0.5 · ip ospf area backbone
interface 5 → disable | enable · name "uplink" · untagged vlan 10 · tagged vlan 20
router ospf → area backbone · router-id 1.1.1.1 · redistribute connected
show vlans [10] · show ip · show ip route · show interfaces brief · show running-config · show ip ospf neighbor · write memory · ping · traceroute`;
 if(d==='exos')return`create vlan V10 tag 10 · configure vlan V10 add ports 1-4 untagged · configure vlan V10 add ports 24 tagged · configure vlan V10 delete ports 3
configure vlan V10 ipaddress 192.168.10.1/24 · enable ipforwarding [vlan V10] · configure iproute add default 10.0.0.1 · configure iproute add 10.1.0.0/16 10.0.0.2
configure ospf routerid 1.1.1.1 · configure ospf add vlan V10 area 0.0.0.0 [passive] · enable ospf · disable ports 5 · configure snmp sysName SW1
show vlan [V10] · show ipconfig · show iproute · show ports · show configuration · show ospf neighbor · save · ping · traceroute`;
 if(d==='routeros')return`/system identity set name=R1 · /interface print · /interface disable ether3
/ip address add address=10.0.0.1/30 interface=ether1 · /ip address print · /ip address remove 0
/interface vlan add name=vlan10 vlan-id=10 interface=ether2 → /ip address add address=192.168.10.1/24 interface=vlan10
/ip route add dst-address=0.0.0.0/0 gateway=10.0.0.2 · /ip route print
/routing ospf instance add name=default-v2 router-id=1.1.1.1 · /routing ospf area add name=backbone area-id=0.0.0.0 instance=default-v2
/routing ospf interface-template add networks=10.0.0.0/30,192.168.10.0/24 area=backbone · /routing ospf neighbor print
/routing bgp connection add name=ISP as=65001 remote.address=10.0.0.2 remote.as=65002 local.role=ebgp
/ip firewall nat add chain=srcnat out-interface=ether1 action=masquerade · chain=dstnat dst-address=G action=dst-nat to-addresses=L
/ip firewall filter add chain=forward action=drop src-address=… dst-address=… protocol=tcp dst-port=80
/ping 10.0.0.2 · /tool traceroute 10.0.0.2 · /export · 경로 이동: /ip address 입력 후 add …`;
 if(d==='vyos')return s.vym==='cfg'?`set system host-name R1
set interfaces ethernet eth0 address 10.0.0.1/30 · ... description 'WAN' · ... disable · set interfaces ethernet eth1 vif 10 address 192.168.10.1/24
set interfaces loopback lo address 1.1.1.1/32 · set protocols static route 0.0.0.0/0 next-hop 10.0.0.2
set protocols ospf area 0 network 10.0.0.0/30 · set protocols ospf parameters router-id 1.1.1.1 · set protocols ospf passive-interface eth1
set protocols bgp system-as 65001 · set protocols bgp neighbor 10.0.0.2 remote-as 65002 · set protocols bgp address-family ipv4-unicast network 192.168.0.0/16
  (EdgeOS: set protocols bgp 65001 neighbor 10.0.0.2 remote-as 65002)
set nat source rule 100 outbound-interface name eth0 · ... source address 192.168.0.0/16 · ... translation address masquerade
delete … · compare · commit · save · discard · exit [discard] · run show …`:`configure · show interfaces · show ip route · show configuration [commands] · show ip ospf neighbor · show ip bgp summary · ping IP · traceroute IP · exit`;
 return _h(s)}}
{const _w=vendorWords;vendorWords=function(s){const d=devDialect(s);return({comware:['system-view','display','current-configuration','interface','GigabitEthernet','Vlan-interface','LoopBack','undo','shutdown','port','link-mode','route','bridge','link-type','access','trunk','permit','pvid','vlan','ip','address','route-static','routing-table','brief','ospf','area','network','import-route','bgp','peer','as-number','acl','rule','packet-filter','inbound','outbound','sysname','save','quit','return'],
 aoscx:['configure','terminal','interface','vlan','access','trunk','allowed','native','routing','ip','address','ospf','area','router','router-id','neighbor','remote-as','show','running-config','write','memory','loopback'],
 os10:['configure','terminal','interface','ethernet','vlan','switchport','access','trunk','allowed','mode','ip','address','ospf','area','router','neighbor','remote-as','show','running-configuration','write','memory','loopback'],
 arubasw:['configure','hostname','vlan','untagged','tagged','name','ip','address','routing','route','helper-address','ospf','area','backbone','interface','disable','enable','router','show','vlans','running-config','write','memory'],
 exos:['create','configure','vlan','tag','add','delete','ports','untagged','tagged','ipaddress','enable','disable','ipforwarding','iproute','default','ospf','routerid','area','show','ipconfig','configuration','save','snmp','sysName'],
 routeros:['/ip','/interface','/routing','/system','/tool','/export','/ping','address','route','print','add','remove','set','enable','disable','interface=','address=','gateway=','dst-address=','vlan','vlan-id=','name=','ospf','instance','area','interface-template','networks=','bgp','connection','firewall','nat','filter','chain=','srcnat','dstnat','action=','masquerade','out-interface=','identity','traceroute'],
 vyos:['configure','commit','save','compare','discard','exit','set','delete','show','run','interfaces','ethernet','loopback','address','description','disable','vif','protocols','static','route','next-hop','ospf','area','network','parameters','router-id','passive-interface','bgp','system-as','neighbor','remote-as','address-family','ipv4-unicast','nat','source','rule','outbound-interface','translation','masquerade','system','host-name','configuration']})[d]||_w(s)}}
{const _b=labBanner;labBanner=function(s){let o=_b(s);const n=s.labT.nodes.find(x=>x.id===s.node.id)||s.node,d=devDialect(s);
 if(d==='ios'&&IOSLIKE.has(n.os)&&n.vendor&&!/^cisco$/i.test(n.vendor))o=o.replace(/\x1b\[33m.*?\x1b\[90m\r\n/,`${n.vendor} ${n.os} CLI는 Cisco IOS와 거의 같은 방식입니다\r\n`);
 if(d==='vyos')o=o.replace('\x1b[0m\r\n\r\n',' 설정은 configure → set … → commit 해야 반영됩니다.\x1b[0m\r\n\r\n');return o}}
