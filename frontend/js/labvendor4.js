/* FabricOps · 벤더별 랩 CLI 2차 (남은 벤더 전부)
   IOS-XR · ASA · FTD · Ruijie RGOS · Allied Telesis AW+ · DASAN NOS · Dell OS6 · Extreme VSP · Aruba 컨트롤러 · Radware Alteon · A10 ACOS · Piolink · SubGATE
   Ruckus FastIron · Nokia SR OS
   같은 랩 모델(lab.js)과 같은 라우팅 · ACL · NAT 엔진을 쓰고, 프롬프트 · 명령 문법 · show 출력 · 설정 출력만 벤더 방식으로 바뀝니다.
   실제 장비 OS가 아닌 학습용 모델입니다. */
'use strict';
const V4={},OS4={};
function vnd4(key,sp){sp.key=key;V4[key]=sp;DIALECTS[key]=sp.name;DSHORT[key]=sp.short;for(const o of sp.os||[])OS4[o]=key;return sp}
const S4=s=>s.v4||(s.v4={});
const CFG4=s=>s.labT.lab.cfg[s.node.id];
const host4=s=>CFG4(s)?.host||s.node.name;
const ERR4=e=>e.length?e.map(x=>'% '+x).join('\n'):'';
const run4=(s,...groups)=>iosRun(s,groups);
const ipOnPort=(s,pn,ip,len)=>{const c=CFG4(s);if(!c.ports[pn])return`포트 ${pn} 은(는) 케이블이 연결되어 있지 않습니다`;
 if(c.kind==='host'){c.ports[pn].ip=ip;c.ports[pn].len=len;c.ports[pn].shut=false;labChanged(s.labT);return''}
 if(c.kind==='switch')return ERR4(run4(s,['interface vlan 1',`ip address ${ip} ${maskOf(len)}`,'no shutdown']));
 return ERR4(run4(s,[`interface ${pn}`,...(c.kind==='switch'||c.kind==='mls'?['no switchport']:[]),`ip address ${ip} ${maskOf(len)}`,'no shutdown']))};
const mask2wild=l=>l.replace(/\b(\d+\.\d+\.\d+\.\d+) (\d+\.\d+\.\d+\.\d+)\b/g,(m,a,b)=>{const n=maskLen(b);return n==null?m:`${a} ${wildOf(n)}`});
const pbase=s=>{const m=String(labPromptIOS(s)).match(/^(.*?)((?:\([^()]*\))*)([#>])$/)||[0,host4(s),'','#'];return{h:m[1],sfx:m[2],ch:m[3]}};
const cmdExit4=(l,S)=>/^(exit|quit)$/i.test(l)&&S.stk?.length;
const upT=()=>'0 weeks, 0 days, 1 hour, 12 minutes';

/* 벤더 지정 이름 → 방언 */
{const _d=dialectOf;dialectOf=function(n,c){if(c?.os&&V4[c.os])return c.os;const k=OS4[n?.os];if(k)return k;return _d(n,c)}}
{const _p=portName;portName=function(n,i){const k=OS4[n?.os],sp=k&&V4[k];if(sp?.port&&(sp.host||KINDOF(n)!=='host'))return sp.port(i,n);return _p(n,i)}}
/* 이 세션이 쓸 방언 (서버류는 host 종류라도 BMC 셸을 씁니다) */
const dd4=s=>{const c=CFG4(s);if(!c)return null;const n=s.labT.nodes.find(x=>x.id===s.node.id)||s.node;const k=dialectOf(n,c),sp=V4[k];if(!sp)return null;return c.kind==='host'&&!sp.host?null:k};

/* ======================= IOS 엔진 기반 방언 공통 ======================= */
function flavCli(sp){return(s,t,c,line)=>{const S=S4(s);let l=line.trim();if(!l)return'';if(l==='?'||/\s\?$/.test(l))return labHelp(s);
 if(sp.ver&&/^(do\s+)?show\s+ver(sion)?$/i.test(l))return sp.ver(s);
 const x=sp.pre?.(s,t,c,l,S);if(x&&x.out!=null)return sp.post?sp.post(x.out):x.out;if(x?.line!=null)l=x.line;
 for(const[re,to]of sp.alias||[])if(re.test(l)){l=typeof to==='function'?l.replace(re,to):l.replace(re,to);break}
 const n=normIOS(l,'ios');if(n==='!')return'';const o=labCliIOS(s,n);return sp.post?sp.post(o):o}}
function flavPrompt(sp){return s=>{const b=pbase(s);return sp.prompt?sp.prompt(b.h,b.sfx,b.ch,s):b.h+b.sfx+b.ch}}
function flavConf(sp){return(t,id)=>{let o=runCfg(t,id);return sp.conf?sp.conf(o,t,id):o}}
function flav(key,sp){sp.engine=sp.engine!==false&&!sp.cli;sp.cli=sp.cli||flavCli(sp);sp.promptFn=sp.promptFn||flavPrompt(sp);sp.confFn=sp.confFn||flavConf(sp);return vnd4(key,sp)}
const verTxt=(s,L)=>L.replace(/\$\{model\}/g,s.node.model||'-').replace(/\$\{host\}/g,host4(s))+'\n(FabricOps 랩 모델 — 실제 OS 아님)';
const vlanDb=(s,l,S,fmt)=>{ /* awplus · os6: vlan database 모드 */
 if(/^vlan\s+database$/i.test(l)){S.vdb=true;return{out:''}}
 if(S.vdb){if(/^(exit|end)$/i.test(l)){S.vdb=false;return{out:''}}let m;
  if(m=l.match(/^vlan\s+(\S+)(?:\s+name\s+(\S+))?(?:\s+state\s+\S+)?$/i)){const e=run4(s,[`vlan ${m[1]}`,...(m[2]?[`name ${m[2]}`]:[])]);return{out:ERR4(e)}}
  if(m=l.match(/^no vlan\s+(\S+)$/i))return{out:ERR4(run4(s,[`no vlan ${m[1]}`]))};return{out:'% Invalid input'}}};

/* ---------------- Ruijie RGOS ---------------- */
flav('rgos',{name:'Ruijie RGOS',short:'RGOS',os:['RGOS'],port:i=>'GigabitEthernet0/'+(i+1),
 ver:s=>verTxt(s,`System description : Ruijie \${model} By Ruijie Networks\nSystem start time : 2026-01-01 09:00:00\nSystem uptime : 0:1:12:05\nSystem hardware version : 1.00\nSystem software version : RGOS 12.5(4)B0703\nSystem boot version : 1.2.3.0\nSystem serial number : G1QH00000001`),
 post:o=>String(o).replace(/\b(GigabitEthernet|TenGigabitEthernet|FastEthernet)(\d+\/)/g,'$1 $2'),
 prompt:(h,sfx,ch)=>h+sfx.replace('(config-if)','(config-if-GigabitEthernet)')+ch,
 alias:[[/^show\s+interfaces?\s+status$/i,'show ip interface brief'],[/^show\s+mac-address-table$/i,'show mac address-table']],
 help:'Ruijie RGOS: enable · configure terminal · interface GigabitEthernet 0/1 · switchport mode trunk · switchport access vlan 10 · ip address 10.0.0.1 255.255.255.0 · show running-config · show interfaces status · show vlan · write'});

/* ---------------- Allied Telesis AlliedWare Plus ---------------- */
flav('awplus',{name:'Allied Telesis AlliedWare Plus',short:'AW+',os:['AlliedWare Plus'],port:i=>'port1.0.'+(i+1),
 ver:s=>verTxt(s,`AlliedWare Plus (TM) 5.5.3 Software\nBuild name : \${model}-5.5.3-1.2.rel\nBuild type : RELEASE\nSystem uptime : 0 days 01:12:05`),
 pre:(s,t,c,l,S)=>vlanDb(s,l,S)||(/^show\s+interface\s+brief$/i.test(l)?{line:'show ip interface brief'}:undefined),
 prompt:(h,sfx,ch,s)=>S4(s).vdb?h+'(config-vlan)'+ch:h+sfx+ch,
 alias:[[/^show\s+vlan\s+(all|brief)$/i,'show vlan brief'],[/^write(\s+(memory|file))?$/i,'write memory']],
 help:'AW+: enable · configure terminal · vlan database → vlan 10 name USERS state enable · interface port1.0.1 · switchport mode access · switchport access vlan 10 · ip address 10.0.0.1/24 · show interface brief · show running-config · write'});

/* ---------------- DASAN NOS ---------------- */
flav('dasan',{name:'DASAN Networks NOS',short:'DASAN',os:['DASAN NOS'],port:i=>'GigabitEthernet1/'+(i+1),
 ver:s=>verTxt(s,`DASAN Networks \${model}\nNOS Version 6.2.1 (build 20240115)\nUptime : 0 day 1 hour 12 min`),
 alias:[[/^show\s+port\s+status$/i,'show ip interface brief']],
 help:'DASAN NOS: enable · configure terminal · interface GigabitEthernet 1/1 · switchport mode access|trunk · ip address · show interface brief · show running-config · write memory'});

/* ---------------- Dell OS6 (PowerConnect · N-Series) ---------------- */
flav('os6',{name:'Dell Networking OS6',short:'OS6',os:['OS6'],port:i=>'Gi1/0/'+(i+1),
 ver:s=>verTxt(s,`Machine Description............... Dell Networking \${model}\nSystem Model ID.................. \${model}\nBurned In MAC Address............ 0000.0000.0001\nSoftware Version................. 6.7.1.5\nSystem Up Time (days,hour:min:sec) 0,01:12:05`),
 pre:(s,t,c,l,S)=>vlanDb(s,l,S),
 prompt:(h,sfx,ch,s)=>S4(s).vdb?'console(config-vlan)'+ch:(h+sfx.replace('(config-if)',`(config-if-${s.ctx?.name||'Gi1/0/1'})`)+ch),
 alias:[[/^show\s+interfaces?\s+status$/i,'show ip interface brief']],
 help:'Dell OS6: enable · configure · vlan database → vlan 10 → exit · interface gi1/0/1 · switchport mode access · switchport access vlan 10 · ip address · show vlan · show running-config · copy running-config startup-config'});

/* ---------------- Radware Alteon (ISCLI) ---------------- */
flav('alteon',{name:'Radware Alteon OS (ISCLI)',short:'Alteon',os:['Alteon OS'],port:i=>String(i+1),
 ver:s=>verTxt(s,`Alteon Application Switch \${model}\nSoftware Version 33.5.4.0, Boot Version 33.5.4.0\nSwitch is up 0 days, 1 hour, 12 minutes`),
 pre:(s,t,c,l,S)=>{let m;
  if(m=l.match(/^interface ip (\d+)$/i)){S.ifip=+m[1];S.ifv=S.ifv||{};S.ifv[m[1]]=S.ifv[m[1]]||{};S.inIp=true;return{out:''}}
  if(S.inIp){if(/^(exit|end)$/i.test(l)){S.inIp=false;return{out:''}}
   if(m=l.match(/^ip address (\d+\.\d+\.\d+\.\d+) (\d+\.\d+\.\d+\.\d+)(?: .*)?$/i)){S.ifv[S.ifip].ip=m[1];S.ifv[S.ifip].mask=m[2];return{out:alteonApply(s,S,S.ifip)}}
   if(m=l.match(/^vlan (\d+)$/i)){S.ifv[S.ifip].vlan=+m[1];return{out:alteonApply(s,S,S.ifip)}}
   if(/^(no\s+)?(enable|disable|description|ipv6)\b/i.test(l))return{out:''};return{out:'% Invalid input'}}
  if(m=l.match(/^ip gateway (\d+) address (\S+)$/i))return{out:ERR4(run4(s,[`ip route 0.0.0.0 0.0.0.0 ${m[2]}`]))};
  if(m=l.match(/^ip gateway (\d+) (enable|vlan \d+|interval \d+|retry \d+)$/i))return{out:''};
  if(/^show interface ip$/i.test(l))return{out:'IP interfaces:\nIntf  Address         Mask            Broadcast       VLAN  Status\n'+Object.entries(S.ifv||{}).map(([n,v])=>`${n.padEnd(6)}${(v.ip||'0.0.0.0').padEnd(16)}${(v.mask||'0.0.0.0').padEnd(16)}${'-'.padEnd(16)}${String(v.vlan||1).padEnd(6)}up`).join('\n')}
  if(/^(slb|server|real|group|virt|ip\s+slb)\b/i.test(l)){(c._x=c._x||[]).push(l);return{out:''}}},
 prompt:(h,sfx,ch,s)=>S4(s).inIp?h+'(config-ip)'+ch:h+sfx+ch,
 conf:(o,t,id)=>o+((t.lab.cfg[id]._x||[]).length?'\n!\n'+t.lab.cfg[id]._x.join('\n'):''),
 help:'Alteon ISCLI: enable · configure terminal · interface ip 1 → ip address 10.0.0.1 255.255.255.0 → vlan 10 → exit · ip gateway 1 address 10.0.0.2 · show interface ip · show ip route · show running-config · (slb real/group/virt 은 설정 문구로 저장)'});
function alteonApply(s,S,n){const v=S.ifv[n];if(!v.ip||!v.mask)return'';const c=CFG4(s),len=maskLen(v.mask);if(len==null)return'% 잘못된 마스크';
 const pn=v.vlan?null:Object.keys(c.ports)[n-1];if(pn)return ipOnPort(s,pn,v.ip,len);
 return ERR4(run4(s,[`vlan ${v.vlan}`],[`interface Vlan${v.vlan}`,`ip address ${v.ip} ${v.mask}`,'no shutdown']))}

/* ---------------- A10 ACOS ---------------- */
flav('acos',{name:'A10 Networks ACOS',short:'ACOS',os:['ACOS'],port:i=>'ethernet'+(i+1),
 ver:s=>verTxt(s,`Thunder Series Unified Application Service Gateway \${model}\nAdvanced Core OS (ACOS) version 5.2.1-p6, build 183\nSerial Number: A1000000001\nuptime is 0 days, 1 hours, 12 minutes`),
 pre:(s,t,c,l,S)=>{let m;
  if(m=l.match(/^(?:ve|interface ve)\s+(\d+)$/i)&&/^interface ve/i.test(l)){run4(s,[`vlan ${m[1]}`]);return{line:`interface Vlan${m[1]}`}}
  if(m=l.match(/^interface\s+ethernet\s*(\d+)$/i))return{line:'interface ethernet'+m[1]};
  if(m=l.match(/^ip route (\S+) \/(\d+) (\S+)$/i))return{line:`ip route ${m[1]} ${maskOf(+m[2])} ${m[3]}`};
  if(m=l.match(/^ip route (\S+) (\d+\.\d+\.\d+\.\d+) (\S+)$/i))return{line:l};
  if(/^enable$/i.test(l)&&s.mode==='config-if')return{line:'no shutdown'};
  if(/^disable$/i.test(l)&&s.mode==='config-if')return{line:'shutdown'};
  if(/^(slb|health|aflex|class-list|ha|vrrp-a|web-service|ntp|syslog-server|snmp-server)\b/i.test(l)){(c._x=c._x||[]).push(l);return{out:''}}
  if(/^show\s+interfaces?\s+brief$/i.test(l))return{line:'show ip interface brief'};
  if(/^show\s+slb\s+(virtual-server|server|service-group)/i.test(l))return{out:'(랩 모델: slb 설정은 문구로만 저장됩니다)\n'+(c._x||[]).filter(x=>/^slb/.test(x)).join('\n')}},
 prompt:(h,sfx,ch,s)=>h+sfx.replace('(config-if)',`(config-if:${(s.ctx?.name||'ethernet1').replace(/^ethernet/i,'ethernet')})`).replace(/^/,'')+ch,
 conf:(o,t,id)=>o.replace(/^(ip address )(\S+) (\S+)$/gm,(m,a,ip,mask)=>`${a}${ip} ${mask}`)+((t.lab.cfg[id]._x||[]).length?'\n!\n'+t.lab.cfg[id]._x.join('\n'):''),
 help:'ACOS: enable · configure terminal · interface ethernet 1 → ip address 10.0.0.1 255.255.255.0 → enable · interface ve 10 → ip address … · ip route 0.0.0.0 /0 10.0.0.2 · slb server s1 10.1.1.1 · slb virtual-server vs1 10.0.0.100 (문구로 저장) · show interfaces brief · show running-config · write memory'});

/* ---------------- Piolink PAS-K · WEBFRONT-K · TiFRONT ---------------- */
for(const[key,osn,nm,sh]of[['paSK','PAS-K','Piolink PAS-K','PAS-K'],['webfrontk','WEBFRONT-K','Piolink WEBFRONT-K','WEBFRONT-K'],['tifront','TiFRONT','Piolink TiFRONT','TiFRONT']])
 flav(key,{name:nm,short:sh,os:[osn],port:i=>key==='tifront'?'Gi1/0/'+(i+1):'GigabitEthernet0/'+i,
  ver:s=>verTxt(s,`${nm} \${model}\nSoftware version : ${key==='tifront'?'TiOS 4.2.3':'PIOS 5.3.2'}\nSystem uptime : 0 days 01:12:05`),
  prompt:(h,sfx,ch)=>h+sfx+ch,
  alias:[[/^show\s+system$/i,'show version'],[/^write(\s+memory)?$/i,'write memory']],
  help:`${nm}: enable · configure terminal · interface … · ip address · switchport … · show running-config · show interface · write memory`});
/* ---------------- 한드림넷 SubGATE ---------------- */
flav('subgate',{name:'HANDREAMNET SubGATE',short:'SubGATE',os:['SubGATE'],port:i=>'Gi1/0/'+(i+1),
 ver:s=>verTxt(s,`HANDREAMNET SubGATE \${model}\nSystem uptime : 0 days 01:12:05`),
 help:'SubGATE: enable · configure terminal · interface · switchport … · show running-config · write memory'});

/* ======================= Cisco IOS-XR ======================= */
const xrIf=n=>String(n).replace(/^(?:gi|gigabitethernet)(\d)/i,'GigabitEthernet$1');
flav('xr',{name:'Cisco IOS-XR',short:'IOS-XR',os:['IOS-XR'],port:i=>'GigabitEthernet0/0/0/'+i,
 ver:s=>verTxt(s,`Cisco IOS XR Software, Version 7.9.2\nCopyright (c) 2013-2023 by Cisco Systems, Inc.\n\ncisco \${model}\n\${host} uptime is 1 hour, 12 minutes`),
 pre:(s,t,c,l,S)=>{S.stk=S.stk||[];const cur=S.stk.at(-1)||'';let m;
  if(/^commit(\s.*)?$/i.test(l))return{out:''};
  if(/^(end|root)$/i.test(l)){S.stk=[];return{line:'end'}}
  if(cmdExit4(l,S)){S.stk.pop();return{out:''}}
  if(m=l.match(/^(no\s+)?ipv4 address (\S+)\/(\d+)$/i))return{line:`${m[1]||''}ip address ${m[2]} ${maskOf(+m[3])}`};
  if(m=l.match(/^(no\s+)?ipv4 address (.+)$/i))return{line:`${m[1]||''}ip address ${m[2]}`};
  if(/^show\s+ipv4\s+interfaces?\s+brief$|^show\s+interfaces?\s+brief$/i.test(l))return{line:'show ip interface brief'};
  if(/^show\s+route(\s+ipv4(\s+unicast)?)?$/i.test(l))return{line:'show ip route'};
  if(/^show\s+ospf\s+neighbor/i.test(l))return{line:'show ip ospf neighbor'};
  if(/^show\s+bgp(\s+ipv4\s+unicast)?\s+summary$/i.test(l))return{line:'show ip bgp summary'};
  if(/^show\s+(configuration|running-config)(\s+.*)?$/i.test(l))return{line:'show running-config'};
  if(cur===''&&/^router static$/i.test(l)){S.stk.push('static');return{out:''}}
  if(cur==='static'){if(/^address-family ipv4 unicast$/i.test(l)){S.stk.push('safi');return{out:''}}}
  if(cur==='safi'||cur==='static'){if(m=l.match(/^(no\s+)?(\d+\.\d+\.\d+\.\d+)\/(\d+)\s+(\S+)(?:\s+(\d+))?$/i))return{out:ERR4(run4(s,[`${m[1]||''}ip route ${m[2]} ${maskOf(+m[3])} ${m[4]}${m[5]?' '+m[5]:''}`]))}}
  if(s.mode==='config-router'&&cur===''&&(m=l.match(/^area (\S+)$/i))){S.area=areaNum(m[1]);S.stk.push('oarea');return{out:''}}
  if(cur==='oarea'&&(m=l.match(/^interface (\S+)$/i))){S.oif=xrIf(m[1]);S.stk.push('oif');return{out:ERR4(run4(s,[`interface ${S.oif}`,`ip ospf ${S.pid||1} area ${S.area}`]))}}
  if(cur==='oif'){if(/^passive(\s+enable)?$/i.test(l))return{out:ERR4(run4(s,[`router ospf ${S.pid||1}`,`passive-interface ${S.oif}`]))};if(m=l.match(/^cost (\d+)$/i))return{out:ERR4(run4(s,[`interface ${S.oif}`,`ip ospf cost ${m[1]}`]))};if(/^network point-to-point$/i.test(l))return{out:ERR4(run4(s,[`interface ${S.oif}`,'ip ospf network point-to-point']))};return{out:''}}
  if(m=l.match(/^router (ospf|bgp) (\S+)$/i)){S.pid=m[2];S.proto=m[1].toLowerCase();S.stk=[]}
  if(s.mode==='config-router'&&cur===''&&(m=l.match(/^neighbor (\d+\.\d+\.\d+\.\d+)$/i))){S.nbr=m[1];S.stk.push('bnbr');return{out:''}}
  if(cur==='bnbr'){if(m=l.match(/^remote-as (\d+)$/i))return{out:labCliIOS(s,`neighbor ${S.nbr} remote-as ${m[1]}`)||''};if(m=l.match(/^update-source (\S+)$/i))return{out:labCliIOS(s,`neighbor ${S.nbr} update-source ${xrIf(m[1])}`)||''};
   if(m=l.match(/^ebgp-multihop (\d+)$/i))return{out:labCliIOS(s,`neighbor ${S.nbr} ebgp-multihop ${m[1]}`)||''};if(/^address-family ipv4 unicast$/i.test(l)){S.stk.push('bnaf');return{out:''}}return{out:''}}
  if(cur==='bnaf'){if(/^next-hop-self$/i.test(l))return{out:labCliIOS(s,`neighbor ${S.nbr} next-hop-self`)||''};return{out:''}}
  if(s.mode==='config-router'&&cur===''&&/^address-family ipv4 unicast$/i.test(l)){S.stk.push('baf');return{out:''}}
  if(cur==='baf'){if(m=l.match(/^network (\d+\.\d+\.\d+\.\d+)\/(\d+)$/i))return{out:labCliIOS(s,`network ${m[1]} mask ${maskOf(+m[2])}`)||''};if(m=l.match(/^redistribute (\S+)(?: (\S+))?$/i))return{out:labCliIOS(s,l)||''};return{out:''}}
  if(/^(logging|ssh|telnet|username|aaa|tacacs|snmp-server|ntp|line|domain|clock|banner|netconf|grpc)\b/i.test(l))return{out:''}},
 prompt:(h,sfx,ch,s)=>{const S=S4(s),cur=S.stk?.at(-1);const m={static:'(config-static)',safi:'(config-static-afi)',oarea:'(config-ospf-ar)',oif:'(config-ospf-ar-if)',bnbr:'(config-bgp-nbr)',bnaf:'(config-bgp-nbr-af)',baf:'(config-bgp-af)'}[cur];
  return `RP/0/RP0/CPU0:${h}${m||sfx.replace('(config-router)',S.proto==='bgp'?'(config-bgp)':'(config-ospf)')}${ch}`},
 conf:(o)=>{const L=[];let rs=[];for(const ln of o.split('\n')){let m;
   if(m=ln.match(/^ip route (\S+) (\S+) (\S+)(.*)$/)){rs.push(` ${m[1]}/${maskLen(m[2])} ${m[3]}${m[4]}`);continue}
   if(m=ln.match(/^(\s*)ip address (\S+) (\S+)$/)){L.push(`${m[1]}ipv4 address ${m[2]} ${m[3]}`);continue}
   if(/^\s*no shutdown$/.test(ln))continue;L.push(ln)}
  if(rs.length)L.push('router static',' address-family ipv4 unicast',...rs.map(x=>' '+x),' !','!');return L.join('\n')},
 help:'IOS-XR: configure · interface GigabitEthernet0/0/0/0 → ipv4 address 10.0.0.1 255.255.255.252 → no shutdown · router static → address-family ipv4 unicast → 0.0.0.0/0 10.0.0.2\n  router ospf 1 → router-id 1.1.1.1 → area 0 → interface Gi0/0/0/0 [passive|cost 10] · router bgp 65001 → neighbor 10.0.0.2 → remote-as 65002 · address-family ipv4 unicast → network 10.1.0.0/16\n  commit · end · show ipv4 interface brief · show route · show ospf neighbor · show bgp summary · show configuration'});

/* ======================= Cisco ASA · FTD ======================= */
const asaOf=c=>c._asa||(c._asa={if:{},obj:{}});
const asaNameOf=(c,pn)=>asaOf(c).if[pn]?.name||'';
const asaPortOf=(c,nm)=>Object.keys(asaOf(c).if).find(k=>asaOf(c).if[k].name===nm)||null;
const aclConv=l=>mask2wild(l);
flav('asa',{name:'Cisco ASA',short:'ASA',os:['ASA'],port:i=>'GigabitEthernet0/'+i,
 ver:s=>verTxt(s,`Cisco Adaptive Security Appliance Software Version 9.18(4)\nFirepower Extensible Operating System Version 2.12(0.8)\nHardware:   \${model}, 8192 MB RAM, CPU Atom C2000 series 2000 MHz\n\${host} up 1 hour 12 mins`),
 pre:(s,t,c,l,S)=>{const A=asaOf(c);let m;
  if(S.obj){if(/^(exit|end)$/i.test(l)){S.obj=null;return{out:''}}
   if(m=l.match(/^subnet (\S+) (\S+)$/i)){A.obj[S.obj].subnet={ip:m[1],len:maskLen(m[2])};return{out:''}}
   if(m=l.match(/^host (\S+)$/i)){A.obj[S.obj].subnet={ip:m[1],len:32};return{out:''}}
   if(m=l.match(/^nat \((\S+),(\S+)\) dynamic interface$/i)){const op=asaPortOf(c,m[2]);if(!op)return{out:`ERROR: 인터페이스 이름 ${m[2]} 이(가) 없습니다`};const o=A.obj[S.obj].subnet,acl=String(1900+Object.keys(A.obj).indexOf(S.obj));return{out:ERR4(run4(s,patLines(c,op,o?{ip:o.ip,len:o.len}:null,acl)))}}
   if(/^(description|range|fqdn|nat)\b/i.test(l))return{out:''};return{out:'ERROR: % Invalid input detected'}}
  if(s.mode==='config-if'&&s.ctx?.name){const pn=s.ctx.name;
   if(m=l.match(/^nameif (\S+)$/i)){A.if[pn]=A.if[pn]||{};A.if[pn].name=m[1];if(A.if[pn].sec==null)A.if[pn].sec=m[1].toLowerCase()==='inside'?100:0;return{out:`INFO: Security level for "${m[1]}" set to ${A.if[pn].sec} by default.`}}
   if(m=l.match(/^no nameif$/i)){delete A.if[pn];return{out:''}}
   if(m=l.match(/^security-level (\d+)$/i)){A.if[pn]=A.if[pn]||{};A.if[pn].sec=+m[1];return{out:''}}
   if(/^(speed|duplex|mtu|management-only|vlan|delay|ipv6|ospf|hold-time|no\s+(speed|duplex))\b/i.test(l))return{out:''}}
  if(m=l.match(/^object network (\S+)$/i)){A.obj[m[1]]=A.obj[m[1]]||{};S.obj=m[1];return{out:''}}
  if(m=l.match(/^route (\S+) (\S+) (\S+) (\S+)(?: (\d+))?$/i)){if(!asaPortOf(c,m[1]))return{out:`ERROR: 인터페이스 이름 ${m[1]} 이(가) 없습니다`};return{out:ERR4(run4(s,[`ip route ${m[2]} ${m[3]} ${m[4]}`]))}}
  if(m=l.match(/^no route (\S+) (\S+) (\S+) (\S+)/i))return{out:ERR4(run4(s,[`no ip route ${m[2]} ${m[3]} ${m[4]}`]))};
  if(m=l.match(/^access-list (\S+) (?:extended )?(permit|deny) (.+)$/i)){return{out:ERR4(run4(s,[`ip access-list extended ${m[1]}`,aclConv(`${m[2].toLowerCase()} ${m[3]}`)]))}}
  if(m=l.match(/^access-list (\S+) standard (permit|deny) (.+)$/i))return{out:ERR4(run4(s,[`ip access-list standard ${m[1]}`,aclConv(`${m[2].toLowerCase()} ${m[3]}`)]))};
  if(/^access-list \S+ remark /i.test(l))return{out:''};
  if(m=l.match(/^(no\s+)?access-group (\S+) (in|out) interface (\S+)$/i)){const pn=asaPortOf(c,m[4]);if(!pn)return{out:`ERROR: 인터페이스 이름 ${m[4]} 이(가) 없습니다`};return{out:ERR4(run4(s,[`interface ${pn}`,`${m[1]?'no ':''}ip access-group ${m[2]} ${m[3]}`]))}}
  if(m=l.match(/^nat \((\S+),(\S+)\) (?:source )?dynamic (?:any|\S+) interface$/i)){const op=asaPortOf(c,m[2]);if(!op)return{out:`ERROR: 인터페이스 이름 ${m[2]} 이(가) 없습니다`};return{out:ERR4(run4(s,patLines(c,op,null,'1900')))}}
  if(/^show\s+nameif$/i.test(l))return{out:'Interface                Name                     Security\n'+Object.entries(A.if).map(([k,v])=>`${k.replace('GigabitEthernet','GigabitEthernet').padEnd(25)}${(v.name||'').padEnd(25)}${String(v.sec??0).padStart(3)}`).join('\n')};
  if(/^show\s+interfaces?\s+ip\s+brief$/i.test(l))return{line:'show ip interface brief'};
  if(/^show\s+route$/i.test(l))return{line:'show ip route'};
  if(/^show\s+access-lists?$/i.test(l))return{line:'show access-lists'};
  if(/^show\s+(conn|xlate)(\s+.*)?$/i.test(l))return{out:'0 in use, 0 most used'};
  if(/^write\s+(memory|mem)$|^copy\s+run\S*\s+start\S*$/i.test(l))return{out:'Building configuration...\nCryptochecksum: 5d41402a bc4b2a76 b9719d91 1017c592 \n\n1327 bytes copied in 0.380 secs\n[OK]'};
  if(/^(ssh|telnet|http|aaa|aaa-server|username|crypto|dns|logging|snmp-server|ntp|class-map|policy-map|service-policy|failover|domain-name|enable password|passwd|clock|names|same-security-traffic|icmp|threat-detection|prefetch|call-home|timeout|monitor-interface|mtu|asdm|boot|firewall|dhcpd|policy-list|object-group|webvpn|group-policy|tunnel-group)\b/i.test(l))return{out:''}},
 prompt:(h,sfx,ch,s)=>S4(s).obj?`${h}(config-network-object)${ch}`:`${h}${sfx}${ch}`,
 conf:(o,t,id)=>{const c=t.lab.cfg[id],A=asaOf(c),L=[],tail=[];let cur=null;
  const natif=ip=>{for(const[k,p]of Object.entries(c.ports))if(p.ip&&ipMatch4(p.ip,p.len,ip))return A.if[k]?.name||'inside';return'inside'};
  for(const ln of o.split('\n')){let m;
   if(m=ln.match(/^interface (\S+)$/)){cur=m[1];L.push(ln);const f=A.if[cur];if(f?.name)L.push(` nameif ${f.name}`,` security-level ${f.sec??0}`);continue}
   if(/^\S/.test(ln))cur=null;
   if(m=ln.match(/^ip route (\S+) (\S+) (\S+)(.*)$/)){L.push(`route ${natif(m[3])} ${m[1]} ${m[2]} ${m[3]}${m[4]}`);continue}
   if(m=ln.match(/^\s*ip access-group (\S+) (in|out)$/)){tail.push(`access-group ${m[1]} ${m[2]} interface ${A.if[cur]?.name||cur}`);continue}
   if(m=ln.match(/^ip access-list (extended|standard) (\S+)$/)){cur='acl:'+m[2];L.push(`! access-list ${m[2]}`);continue}
   if(cur?.startsWith('acl:')&&(m=ln.match(/^\s+(permit|deny) (.+)$/))){L.push(`access-list ${cur.slice(4)} extended ${m[1]} ${m[2]}`);continue}
   L.push(ln)}
  for(const[n,ob]of Object.entries(A.obj))if(ob.subnet)L.push(`object network ${n}`,` subnet ${ob.subnet.ip} ${maskOf(ob.subnet.len)}`);
  return L.filter(x=>!/^! access-list/.test(x)).concat(tail).join('\n')},
 help:'ASA: enable · configure terminal · interface GigabitEthernet0/0 → nameif outside → security-level 0 → ip address 203.0.113.2 255.255.255.0 → no shutdown\n  route outside 0.0.0.0 0.0.0.0 203.0.113.1 · access-list OUT extended permit tcp any host 10.0.0.5 eq 80 · access-group OUT in interface outside\n  object network LAN → subnet 192.168.1.0 255.255.255.0 → nat (inside,outside) dynamic interface · show nameif · show interface ip brief · show route · show running-config · write memory\n  (보안 레벨에 따른 상태 기반 차단은 랩에서 통과로 계산합니다)'});
const ipMatch4=(ip,len,x)=>netOf(ip,len)===netOf(x,len);

flav('ftd',{name:'Cisco Secure Firewall (FTD)',short:'FTD',os:['FTD'],port:i=>i?'GigabitEthernet1/'+i:'Management1/1',host:false,
 cli:(s,t,c,l)=>{const S=S4(s),w=l.trim();if(!w)return'';if(w==='?'||/\s\?$/.test(w))return labHelp(s);
  if(S.diag){if(/^(exit|logout)$/i.test(w)&&s.mode==='exec'){S.diag=false;return''}if(/^(exit)$/i.test(w)&&s.mode==='config'){return labCliIOS(s,'end')||''}return V4.asa.cli(s,t,c,w)}
  if(/^system support diagnostic-cli$/i.test(w)){S.diag=true;return'Attaching to Diagnostic CLI ... Press \'Ctrl+a then d\' to detach.\nType help or \'?\' for a list of available commands.'}
  if(/^(exit|logout)$/i.test(w))return'__close__';
  if(/^show version$/i.test(w))return verTxt(s,`-------------------[ ${host4(s)} ]--------------------\nModel                     : Cisco \${model} Threat Defense (76) Version 7.4.1 (Build 172)\nUUID                      : 00000000-0000-0000-0000-000000000001\nVDB version               : 392\n---------------------------------------------------`);
  if(/^show (interface|network)$/i.test(w)||/^show interface ip brief$/i.test(w))return labCliIOS({node:s.node,labT:s.labT,mode:'exec'},'show ip interface brief');
  if(/^show route$/i.test(w))return labCliIOS({node:s.node,labT:s.labT,mode:'exec'},'show ip route');
  if(/^show managers$/i.test(w))return'Managed locally.';
  let m;if(m=w.match(/^configure network ipv4 manual (\S+) (\S+)(?: (\S+))?$/i)){const pn=Object.keys(c.ports)[0],len=maskLen(m[2]);if(!pn||len==null)return'Error: 인터페이스 또는 마스크가 올바르지 않습니다';const e=ipOnPort(s,pn,m[1],len);if(m[3])run4(s,[`ip route 0.0.0.0 0.0.0.0 ${m[3]}`]);return e||'Setting IPv4 network configuration.\nNetwork settings changed.'}
  if(m=w.match(/^ping (?:system )?(\S+)$/i))return pingOut(s,m[1]);if(m=w.match(/^traceroute (\S+)$/i))return traceOut(s,m[1]);
  return`Command not recognized. Type "?" for help. (데이터 인터페이스 설정은 "system support diagnostic-cli" → enable → configure terminal)`},
 prompt:(h,sfx,ch,s)=>S4(s).diag?`${h}${sfx}${ch}`:'>',
 conf:o=>V4.asa.conf?V4.asa.conf(o):o,confFn:(t,id)=>V4.asa.confFn(t,id),
 help:'FTD(clish): show version · show interface · show route · configure network ipv4 manual IP MASK GW · ping IP · traceroute IP · system support diagnostic-cli (ASA 방식 설정 모드) · exit'});

/* ======================= Extreme VSP (Fabric Engine) ======================= */
flav('vsp',{name:'Extreme Fabric Engine (VSP)',short:'VSP',os:['Fabric Engine'],port:i=>'1/'+(i+1),
 ver:s=>verTxt(s,`General Info :\n\n  SysDescr     : VSP Operating System Software Release 8.10.0.0\n  SysName      : \${host}\n  Chassis      : \${model}\n  SysUpTime    : 0 day(s), 01:12:05`),
 pre:(s,t,c,l,S)=>{let m;S.tag=S.tag||{};
  if(m=l.match(/^vlan create (\d+) type \S+(?: \d+)?(?: name (\S+))?$/i))return{out:ERR4(run4(s,[`vlan ${m[1]}`,...(m[2]?[`name ${m[2]}`]:[])]))};
  if(m=l.match(/^vlan delete (\d+)$/i))return{out:ERR4(run4(s,[`no vlan ${m[1]}`]))};
  if(m=l.match(/^(vlan members (add|remove)) (\d+) (\S+)$/i)){const add=m[2].toLowerCase()==='add',errs=[];for(const p of vspPorts(m[4])){const r=pvLines(c,p,m[3],!!S.tag[p],!add);if(r.err)errs.push(r.err);else errs.push(...run4(s,r.g))}return{out:ERR4(errs)}}
  if(m=l.match(/^(?:interface )?(?:gigabitEthernet|ethernet|fastEthernet|ge)\s*(\S+)$/i)&&/^interface /i.test(l)){return{line:'interface '+vspPorts(m[1])[0]}}
  if(s.mode==='config-if'&&/^encapsulation dot1q$/i.test(l)){S.tag[s.ctx?.name]=true;return{line:'switchport mode trunk'}}
  if(m=l.match(/^interface vlan (\d+)$/i)){run4(s,[`vlan ${m[1]}`]);return{line:`interface Vlan${m[1]}`}}
  if(m=l.match(/^ip route (\S+) (\S+) (\S+)(?: weight \d+)?$/i))return{line:`ip route ${m[1]} ${m[2]} ${m[3]}`};
  if(s.mode==='config-if'&&(m=l.match(/^ip ospf area (\S+)$/i)))return{out:ERR4(run4(s,['router ospf 1'],[`interface ${s.ctx.name}`,`ip ospf 1 area ${areaNum(m[1])}`]))};
  if(s.mode==='config-if'&&/^ip ospf (enable|interface-type.*|cost.*)$/i.test(l))return{out:''};
  if(/^router ospf$/i.test(l))return{line:'router ospf 1'};if(/^router ospf enable$/i.test(l))return{out:''};
  if(/^show\s+ip\s+interface$/i.test(l))return{line:'show ip interface brief'};
  if(/^show\s+vlan\s+basic$/i.test(l))return{line:'show vlan brief'};
  if(/^show\s+sys-info$/i.test(l))return{out:`General Info :\n  SysName: ${host4(s)}\n  Chassis: ${s.node.model||''}`};
  if(/^(ntp|snmp-server|banner|boot|spbm|i-sid|isis|mlt|slpp|lldp|cfm|qos|spanning-tree|mac-address-table|password|cli|logging|clock|web-server|ssh|telnet)\b/i.test(l))return{out:''}},
 prompt:(h,sfx,ch)=>`${h}:1${sfx}${ch}`,
 help:'Fabric Engine: enable · configure terminal · vlan create 10 type port-mstprstp 0 · vlan members add 10 1/1-1/4 · interface gigabitEthernet 1/5 → encapsulation dot1q (태그 포트) · interface vlan 10 → ip address 10.0.0.1 255.255.255.0\n  ip route 0.0.0.0 0.0.0.0 10.0.0.2 weight 1 · router ospf → router-id 1.1.1.1 · interface vlan 10 → ip ospf area 0.0.0.0 · show vlan basic · show ip interface · show ip route · show running-config · save config'});
function vspPorts(str){const out=[];for(const p of String(str).split(',')){const m=p.match(/^(\d+)\/(\d+)-(?:(\d+)\/)?(\d+)$/);if(m){for(let i=+m[2];i<=+m[4];i++)out.push(m[1]+'/'+i)}else if(p)out.push(p)}return out}

/* ======================= Aruba 컨트롤러 / 게이트웨이 (ArubaOS 8) ======================= */
flav('arubaos',{name:'Aruba ArubaOS (Mobility Controller)',short:'ArubaOS',os:['ArubaOS'],port:i=>'GigabitEthernet0/0/'+i,
 ver:s=>verTxt(s,`Aruba Operating System Software.\nArubaOS (MODEL: \${model}), Version 8.10.0.6\nCompiled on 2024-01-15 at 00:09:11 PST (build 85000)\nSystem Uptime is 0 days 1 hours 12 minutes 5 seconds`),
 pre:(s,t,c,l)=>{let m;
  if(m=l.match(/^interface (?:gigabitethernet|ge) ?(\S+)$/i))return{line:`interface GigabitEthernet${m[1]}`};
  if(/^show\s+ap\s+(database|active)/i.test(l))return{out:'AP Database\n-----------\nName  Group  AP Type  IP Address  Status  Flags  Switch IP\n\nTotal APs:0'};
  if(/^show\s+switches$/i.test(l))return{out:'All Switches\n------------\nIP Address  IPv6 Address  Name  Location  Type  Model  Version  Status  Configuration State  Config Sync Time (sec)\n\nTotal Switches:0'};
  if(/^(mgmt-user|aaa|ap-group|ap-name|wlan|ntp|snmp-server|logging|clock|controller-ip|uplink|netservice|netdestination|ip access-list session|user-role|firewall)\b/i.test(l))return{out:''}},
 prompt:(h,sfx,ch,s)=>{const q=s.mode==='config-if'?`(gigabitethernet "${String(s.ctx?.name||'').replace(/^GigabitEthernet/i,'')}")`:sfx;return`(${h}) ${s.mode==='exec'?'':'*'}[mynode] ${q}${q?' ':''}${ch}`},
 alias:[[/^show\s+interface\s+brief$/i,'show ip interface brief'],[/^write\s+memory$/i,'write memory']],
 help:'ArubaOS: enable · configure terminal · vlan 10 · interface vlan 10 → ip address 10.0.0.1 255.255.255.0 · interface gigabitethernet 0/0/1 → switchport mode trunk · switchport trunk allowed vlan 10,20 · ip route 0.0.0.0 0.0.0.0 10.0.0.2 · show ip interface brief · show vlan · show running-config · write memory'});

/* ======================= Ruckus ICX (FastIron) ======================= */
function icxPorts(w){const out=[];const s=w.join(' ').replace(/\bethe(rnet)?\b/gi,' ').replace(/\s*,\s*/g,' ').trim().split(/\s+/);
 for(let i=0;i<s.length;i++){if(!s[i])continue;if(s[i+1]==='to'&&s[i+2]){const a=s[i].split('/'),b=s[i+2].split('/');for(let n=+a[2];n<=+b[2];n++)out.push(`${a[0]}/${a[1]}/${n}`);i+=2}else out.push(s[i])}return out}
vnd4('fastiron',{name:'Ruckus ICX (FastIron)',short:'FastIron',os:['FastIron'],port:i=>'1/1/'+(i+1),
 promptFn:s=>{const S=S4(s),h=host4(s);const m=S.am||'exec';
  const sfx={exec:'',config:'(config)',vlan:`(config-vlan-${S.v})`,if:`(config-if-e1000-${S.ps?.[0]||''})`,ve:`(config-vif-${S.ve})`,ospf:'(config-ospf-router)'}[m]||'';
  return`SSH@${h}${sfx}#`},
 confFn:(t,id)=>{const c=t.lab.cfg[id],L=['Current configuration:','!','ver 09.0.10T213',`!`,`hostname ${c.host}`];
  for(const v of allVlans(c)){const{u,t:tg}=vlanMembers(c,v);if(v===1&&!u.length&&!tg.length)continue;L.push('!',`vlan ${v} name ${c.vlans[v]&&c.vlans[v]!=='default'?c.vlans[v]:'VLAN'+v} by port`);if(tg.length)L.push(` tagged ethe ${tg.join(' ')}`);if(u.length)L.push(` untagged ethe ${u.join(' ')}`);if(c.svis[v])L.push(` router-interface ve ${v}`)}
  for(const[k,p]of Object.entries(c.ports))if(p.shut||p.desc){L.push('!',`interface ethernet ${k}`);if(p.desc)L.push(` port-name ${p.desc}`);if(p.shut)L.push(' disable')}
  for(const[v,sv]of Object.entries(c.svis)){L.push('!',`interface ve ${v}`);if(sv.ip)L.push(` ip address ${sv.ip} ${maskOf(sv.len)}`);if(sv.helper)L.push(` ip helper-address 1 ${sv.helper}`);if(sv.ospfArea!=null)L.push(` ip ospf area ${n2ip(sv.ospfArea>>>0)}`)}
  for(const[k,p]of Object.entries(c.ports))if(p.ip&&p.mode==='routed')L.push('!',`interface ethernet ${k}`,` ip address ${p.ip} ${maskOf(p.len)}`);
  for(const r of c.routes)L.push(`ip route ${r.p}/${r.l} ${r.nh||r.ifn}`);
  if(c.ospf){L.push('!','router ospf');if(c.ospf.rid)L.push(` ip router-id ${c.ospf.rid}`);L.push(' area 0')}
  L.push('!','end');return L.join('\n')},
 cli:(s,t,c,line)=>{const raw=line.trim();if(!raw)return'';if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);const S=S4(s);S.am=S.am||'exec';
  let w=raw.split(/\s+/),k=w[0].toLowerCase(),neg=false;const E=m=>`Invalid input -> ${m||w.slice(1).join(' ')||w[0]}\nType ? for a list`;const o=e=>ERR4(e);
  if(k==='exit'||k==='quit'){if(S.am==='exec')return'__close__';S.am=S.am==='config'?'exec':'config';return''}
  if(k==='end'){S.am='exec';return''}
  if(k==='ping')return pingOut(s,w.at(-1));if(k==='traceroute')return traceOut(s,w.at(-1));
  if(k==='write'||k==='wr')return'Write startup-config done.';
  if(k==='skip-page-display'||k==='terminal')return'';
  if(k==='show'||(k==='do'&&w[1]==='show')){if(k==='do')w=w.slice(1);const r=w.slice(1).join(' ').toLowerCase(),id=s.node.id;
   if(/^(run|running-config|config)$/.test(r))return cfgTextOf(t,id);
   if(/^ver/.test(r))return`System: ${s.node.model||'ICX'}, Stackable (FabricOps 랩 모델 — 실제 OS 아님)\nUNIT 1: compiled on Jan 15 2024 at 00:09:11 labeled as ICX90010\n  SW: Version 9.0.10T213\nSystem uptime is 0 day(s) 1 hour(s) 12 minute(s) 5 second(s)`;
   if(/^vlan( brief)?$/.test(r))return'PORT-VLAN '+allVlans(c).map(v=>{const{u,t:tg}=vlanMembers(c,v);return`${v}, Name ${c.vlans[v]&&c.vlans[v]!=='default'?c.vlans[v]:v===1?'DEFAULT-VLAN':'VLAN'+v}, Priority Level0, Spanning tree On\n Untagged Ports: ${u.length?u.join(' '):'None'}\n   Tagged Ports: ${tg.length?tg.join(' '):'None'}`}).join('\nPORT-VLAN ');
   {const m=r.match(/^vlan (\d+)$/);if(m){const{u,t:tg}=vlanMembers(c,m[1]);return`PORT-VLAN ${m[1]}, Name ${c.vlans[m[1]]||'VLAN'+m[1]}\n Untagged Ports: ${u.join(' ')||'None'}\n   Tagged Ports: ${tg.join(' ')||'None'}`}}
   if(/^ip route/.test(r))return'Total number of IP routes: '+ribOf(s).length+'\nType Codes - B:BGP D:Connected I:ISIS S:Static R:RIP O:OSPF; Cost - Dist/Metric\n        Destination        Gateway         Port        Cost     Type Uptime\n'+ribOf(s).map((e,i)=>`${i+1}       ${(e.p+'/'+e.l).padEnd(19)}${(e.nhs[0]?.ip||'DIRECT').padEnd(16)}${String(e.nhs[0]?.ifn||'').replace(/^Vlan/,'ve ').padEnd(12)}${(e.src==='C'?'0/0':'1/1').padEnd(9)}${({C:'D',S:'S','S*':'S',O:'O',B:'B',R:'R'}[e.src]||e.src).padEnd(5)}1h`).join('\n');
   if(/^ip( int|erface)/.test(r)&&!/ospf/.test(r))return iosShow(s,'show ip interface brief');
   if(/^int(erfaces?)? br/.test(r)||/^int(erfaces?)?$/.test(r))return'Port    Link   State   Dupl Speed Trunk Tag Pvid Pri MAC             Name\n'+ifsOf3(s).filter(x=>x.kind==='port').map(x=>`${x.name.padEnd(8)}${(x.link?'Up':'Down').padEnd(7)}${(x.link?'Forward':'None').padEnd(8)}${x.link?'Full 1G   ':'None None '}None ${x.mode==='trunk'?'Yes':'No '} ${String(x.ref.vlan||1).padEnd(5)}0   0000.0000.0001  ${x.ref.desc||''}`).join('\n');
   if(/^ip ospf nei/.test(r))return iosShow(s,'show ip ospf neighbor');if(/^arp/.test(r))return iosShow(s,'show arp');
   return E(r)}
  if(S.am==='exec'){if(k==='enable'||k==='disable')return'';if(/^conf/.test(k)){S.am='config';return''}return E()}
  if(k==='no'){neg=true;w=w.slice(1);k=(w[0]||'').toLowerCase()}
  if(k==='hostname')return o(run4(s,[neg?'no hostname':`hostname ${w[1]}`]));
  if(S.am==='config'||S.am==='ospf'){
   if(k==='vlan'&&/^\d+$/.test(w[1]||'')){if(neg)return o(run4(s,[`no vlan ${w[1]}`]));const nm=w[2]==='name'?w[3]:null;const e=run4(s,[`vlan ${w[1]}`,...(nm?[`name ${nm}`]:[])]);S.am='vlan';S.v=+w[1];return o(e)}
   if(k==='interface'||k==='int'){if(w[1]==='ve'||w[1]==='ve'.toUpperCase()){const v=+w[2];if(!c.svis[v])return`Error - VLAN ${v} does not have a router-interface (먼저 vlan ${v} → router-interface ve ${v})`;S.am='ve';S.ve=v;return''}
    const ps=icxPorts(w.slice(1).filter(x=>x!=='ethernet'&&x!=='ethe'));if(!ps.length||ps.some(p=>!c.ports[p]))return`Error - 포트 ${ps.find(p=>!c.ports[p])||''} 은(는) 케이블이 연결되어 있지 않습니다. 있는 포트: ${Object.keys(c.ports).join(', ')||'없음'}`;S.am='if';S.ps=ps;return''}
   if(k==='ip'&&w[1]==='route'){let p,m,nh;const x=cidr(w[2]);if(x){p=n2ip(netOf(x.ip,x.len));m=maskOf(x.len);nh=w[3]}else{p=w[2];m=w[3];nh=w[4]}if(!nh)return E('ip route 0.0.0.0/0 10.0.0.1');return o(run4(s,[`${neg?'no ':''}ip route ${p} ${m} ${nh}`]))}
   if(k==='ip'&&w[1]==='router-id')return o(run4(s,['router ospf 1',`${neg?'no ':''}router-id ${w[2]}`]));
   if(k==='router'&&w[1]==='ospf'){if(neg)return o(run4(s,['no router ospf 1']));const e=run4(s,['router ospf 1']);S.am='ospf';return o(e)}
   if(S.am==='ospf'){if(k==='area'||k==='enable')return'';if(k==='redistribute')return o(run4(s,['router ospf 1',`${neg?'no ':''}redistribute ${w[1]}`]));if(k==='default-information-originate')return o(run4(s,['router ospf 1','default-information originate']))}
   if(k==='ip'&&w[1]==='dhcp-server')return'';return E()}
  if(S.am==='vlan'){const v=S.v;
   if(k==='name')return'';if(k==='by'||k==='spanning-tree'||k==='static-mac-address')return'';
   if(k==='tagged'||k==='untagged'){const errs=[];for(const p of icxPorts(w.slice(1))){const r=pvLines(c,p,v,k==='tagged',neg);if(r.err){errs.push(r.err);continue}errs.push(...run4(s,r.g))}return o(errs)}
   if(k==='router-interface'){const n=+w[2];if(neg)return o(run4(s,[`no interface Vlan${n}`]));return o(run4(s,[`vlan ${v}`],[`interface Vlan${n}`,'no shutdown']))}
   return E()}
  if(S.am==='ve'){const v=S.ve;const vi=l=>run4(s,[`interface Vlan${v}`,l]);
   if(k==='ip'&&w[1]==='address'){if(neg)return o(vi('no ip address'));const a=ipMask(w[2],w[3]);if(!a)return E('ip address 10.0.0.1/24');return o(vi(`ip address ${ipm(a)}`))}
   if(k==='ip'&&w[1]==='helper-address')return o(vi(`${neg?'no ':''}ip helper-address ${w.at(-1)}`));
   if(k==='ip'&&w[1]==='ospf'&&w[2]==='area')return o([...run4(s,['router ospf 1']),...vi(`ip ospf 1 area ${areaNum(w[3])}`)]);
   if(k==='ip'&&w[1]==='ospf')return'';if(k==='disable'||k==='enable'||k==='port-name')return o(vi(k==='disable'?'shutdown':k==='enable'?'no shutdown':`description ${w.slice(1).join(' ')}`));
   return E()}
  if(S.am==='if'){const errs=[];for(const p of S.ps){const ii=l=>run4(s,[`interface ${p}`,l]);
    if(k==='disable')errs.push(...ii('shutdown'));else if(k==='enable')errs.push(...ii('no shutdown'));else if(k==='port-name')errs.push(...ii(`description ${w.slice(1).join(' ')}`));
    else if(k==='ip'&&w[1]==='address'){const a=ipMask(w[2],w[3]);if(!a)return E('ip address 10.0.0.1/30');errs.push(...ipOnPort(s,p,a.ip,a.len)?[ipOnPort(s,p,a.ip,a.len).replace(/^% /,'')]:[])}
    else if(/^(speed-duplex|spanning-tree|lldp|dual-mode|inline|broadcast|flow-control|link-error-disable|loop-detection)$/.test(k))continue;else return E()}return o(errs)}
  return E()},
 words:['configure','terminal','vlan','tagged','untagged','ethe','router-interface','ve','interface','ethernet','ip','address','route','ospf','area','redistribute','disable','enable','port-name','show','running-config','write','memory'],
 help:'FastIron: enable · configure terminal · hostname ICX1 · vlan 10 name USERS by-port → untagged ethe 1/1/1 to 1/1/12 → tagged ethe 1/1/24 → router-interface ve 10\n  interface ve 10 → ip address 192.168.10.1/24 · ip ospf area 0 · interface ethernet 1/1/5 → disable | enable | port-name X · ip route 0.0.0.0/0 10.0.0.1 · router ospf → area 0 · redistribute connected\n  show vlan · show ip route · show ip interface · show interfaces brief · show running-config · write memory · ping · traceroute'});

/* ======================= Nokia SR OS (클래식 CLI) ======================= */
const srPath=S=>S.p||(S.p=[]);
vnd4('sros',{name:'Nokia SR OS',short:'SR OS',os:['SR OS'],port:i=>'1/1/'+(i+1),
 promptFn:s=>{const S=S4(s),p=srPath(S);return`A:${host4(s)}${p.length?'>'+p.map(x=>x.split(' ')[0]).join('>'):''}#`},
 confFn:(t,id)=>{const c=t.lab.cfg[id],A=c._sr||{ifs:{}},L=['# TiMOS-B-23.10.R1 both/x86_64 Nokia 7750 SR Copyright (c) 2000-2023 Nokia.','echo "System Configuration"','    configure','        system',`            name "${c.host}"`,'        exit'];
  L.push('        router Base');const done=new Set();
  for(const[nm,i]of Object.entries(A.ifs)){done.add(i.port);L.push(`            interface "${nm}"`);if(i.addr)L.push(`                address ${i.addr}`);if(i.port&&!i.lo)L.push(`                port ${i.port}`);if(i.lo)L.push('                loopback');if(i.desc)L.push(`                description "${i.desc}"`);L.push(`                ${i.shut?'shutdown':'no shutdown'}`,'            exit')}
  for(const[k,p]of Object.entries(c.ports))if(p.ip&&!done.has(k)){L.push(`            interface "int-${k.replace(/\//g,'-')}"`,`                address ${p.ip}/${p.len}`,`                port ${k}`,'                no shutdown','            exit')}
  if(c.routes.length){L.push('            static-route-entry-block');for(const r of c.routes)L.push(`            static-route-entry ${r.p}/${r.l}`,`                next-hop ${r.nh||r.ifn}`,'                    no shutdown','                exit')}
  if(c.ospf){L.push('            ospf');if(c.ospf.rid)L.push(`                router-id ${c.ospf.rid}`);for(const n of c.ospf.nets)L.push(`                area ${n2ip(+n.area>>>0)}`,'                exit');L.push('                no shutdown','            exit')}
  L.push('        exit','    exit','exit all');return L.join('\n')},
 cli:(s,t,c,line)=>{const raw=line.trim();if(!raw)return'';if(raw==='?'||/\s\?$/.test(raw))return labHelp(s);const S=S4(s),P=srPath(S),A=c._sr||(c._sr={ifs:{}});
  const w=(raw.match(/"[^"]*"|\S+/g)||[]).map(x=>x.replace(/^"|"$/g,'')),k=w[0].toLowerCase();const E=m=>`MINOR: CLI Invalid command${m?' "'+m+'"':''}.`;const o=e=>ERR4(e);
  const top=P.length?P[P.length-1].split(' ')[0]:'';
  if(k==='exit'){if(/^all$/i.test(w[1]||'')){S.p=[];return''}if(!P.length)return'__close__';P.pop();return''}
  if(k==='back'){P.pop();return''}if(k==='logout')return'__close__';
  if(k==='ping')return pingOut(s,w.at(-1)).replace(/^PING.*\n/,'PING '+w.at(-1)+' 56 data bytes\n');if(k==='traceroute')return traceOut(s,w.at(-1));
  if(raw==='admin save'||k==='save')return'Writing configuration to cf3:\\config.cfg\nSaving configuration ... OK\nCompleted.';
  if(k==='info'){return cfgTextOf(t,s.node.id)}
  if(k==='show'||k==='/show'){const r=w.slice(1).join(' ').toLowerCase();
   if(/^version/.test(r))return`TiMOS-B-23.10.R1 both/x86_64 Nokia ${s.node.model||'SR'} Copyright (c) 2000-2023 Nokia.\n(FabricOps 랩 모델 — 실제 OS 아님)`;
   if(/^router( base)? interface/.test(r)){const R=ifsOf3(s).filter(x=>x.ip);return'==============================================================================\nInterface Table (Router: Base)\n==============================================================================\nInterface-Name                   Adm       Opr(v4/v6)  Mode    Port/SapId\n   IP-Address                                          PfxState\n------------------------------------------------------------------------------\n'+R.map(x=>{const nm=Object.entries(A.ifs).find(([,i])=>i.port===x.name)?.[0]||(x.kind==='loop'?'system':`int-${x.name.replace(/\//g,'-')}`);return`${nm.padEnd(33)}${x.admin?'Up ':'Down'}      ${x.link?'Up/Down  ':'Down/Down'}Network ${x.name}\n   ${(x.ip+'/'+x.len).padEnd(52)}n/a`}).join('\n')+`\n------------------------------------------------------------------------------\nInterfaces : ${R.length}\n==============================================================================`}
   if(/^router( base)? route-table/.test(r)){const R=ribOf(s);return'==============================================================================\nRoute Table (Router: Base)\n==============================================================================\nDest Prefix[Flags]                            Type    Proto     Age        Pref\n      Next Hop[Interface Name]                                    Metric\n------------------------------------------------------------------------------\n'+R.map(e=>`${(e.p+'/'+e.l).padEnd(46)}${(e.src==='C'?'Local':'Remote').padEnd(8)}${({C:'Local',S:'Static','S*':'Static',O:'OSPF',B:'BGP'}[e.src]||e.src).padEnd(10)}01h12m00s  ${e.src==='C'?0:e.src==='S'?5:10}\n      ${(e.nhs[0]?.ip||e.nhs[0]?.ifn||'')}`.padEnd(70)+'0').join('\n')+`\n------------------------------------------------------------------------------\nNo. of Routes: ${R.length}\n==============================================================================`}
   if(/^router( base)? ospf neighbor/.test(r))return iosShow(s,'show ip ospf neighbor');if(/^router( base)? arp/.test(r))return iosShow(s,'show arp');
   if(/^port/.test(r))return'==============================================================================\nPorts on Slot 1\n==============================================================================\nPort          Admin Link Port    Cfg  Oper LAG/ Port Port   Port   C/QS/S/XFP/\nId            State      State   MTU  MTU  Bndl Mode Encp   Type   MDIMDX\n------------------------------------------------------------------------------\n'+ifsOf3(s).filter(x=>x.kind==='port').map(x=>`${x.name.padEnd(14)}${x.admin?'Up   ':'Down '}${x.link?'Yes':'No '}  ${x.link?'Up   ':'Down '}  1514 1514 -    netw null  GIGE-T`).join('\n')+'\n==============================================================================';
   return E(r)}
  if(!P.length){if(k==='configure'||k==='config'){S.p=['config'];if(w[1]==='router'){S.p.push('router');}return''}if(k==='environment'||k==='environment')return'';return E(raw)}
  const E2=()=>E(raw);let neg=false,ww=w;if(k==='no'){neg=true;ww=w.slice(1)}const k2=(ww[0]||'').toLowerCase();
  if(top==='config'){if(k2==='router'){P.push('router');return''}if(k2==='system'){P.push('system');return''}if(k2==='port'){P.push('port '+ww[1]);return''}return E2()}
  if(top==='system'){if(k2==='name'){return o(run4(s,[`hostname ${ww[1]}`]))}return''}
  if(top==='port')return'';
  if(top==='router'){
   if(k2==='interface'){const nm=ww[1];if(!nm)return E2();if(neg){const i=A.ifs[nm];if(i?.port&&c.ports[i.port])run4(s,[`interface ${i.port}`,'no ip address']);delete A.ifs[nm];return''}A.ifs[nm]=A.ifs[nm]||{};P.push('if');S.ifn=nm;return''}
   if(k2==='autonomous-system'){S.asn=+ww[1];return''}
   if(k2==='router-id')return o(run4(s,['router ospf 1',`router-id ${ww[1]}`]));
   if(k2==='static-route'||k2==='static-route-entry'){const x=cidr(ww[1]);if(!x)return E2();S.sre=x;if(ww[2]==='next-hop'&&ww[3])return o(run4(s,[`${neg?'no ':''}ip route ${n2ip(netOf(x.ip,x.len))} ${maskOf(x.len)} ${ww[3]}`]));P.push('sre');return''}
   if(k2==='ospf'){run4(s,['router ospf 1']);P.push('ospf');return''}
   if(k2==='bgp'){P.push('bgp');return''}
   if(k2==='static-route-entry-block')return'';return E2()}
  if(top==='sre'){if(k2==='next-hop'){const x=S.sre;S.nh=ww[1];return o(run4(s,[`ip route ${n2ip(netOf(x.ip,x.len))} ${maskOf(x.len)} ${ww[1]}`]))}if(k2==='no'||k2==='shutdown'||k2==='metric'||k2==='preference')return'';return E2()}
  if(top==='if'){const nm=S.ifn,I=A.ifs[nm];
   if(k2==='address'){if(neg){I.addr=''; if(I.port&&c.ports[I.port])run4(s,[`interface ${I.port}`,'no ip address']);return''}const x=cidr(ww[1]);if(!x)return E('address 10.0.0.1/30');I.addr=x.ip+'/'+x.len;return srApply(s,nm,I)}
   if(k2==='port'){I.port=ww[1];return srApply(s,nm,I)}
   if(k2==='loopback'){I.lo=true;return srApply(s,nm,I)}
   if(k2==='description'){I.desc=ww.slice(1).join(' ');return''}
   if(k2==='shutdown'){I.shut=!neg;if(I.port&&c.ports[I.port])run4(s,[`interface ${I.port}`,neg?'no shutdown':'shutdown']);return''}
   if(/^(qos|egress|ingress|sap|bfd|mac|icmp|ldp|ipv6|arp-timeout|mtu|cflowd)$/.test(k2))return'';return E2()}
  if(top==='ospf'){if(k2==='area'){S.area=ww[1];P.push('area');return''}if(k2==='router-id')return o(run4(s,['router ospf 1',`router-id ${ww[1]}`]));if(/^(shutdown|import|export|overload|timers|reference-bandwidth)/.test(k2))return'';return E2()}
  if(top==='area'){if(k2==='interface'){const nm=ww[1],I=A.ifs[nm];if(!I)return`MINOR: CLI Interface "${nm}" is not configured.`;S.oif=nm;P.push('aif');return I.port&&c.ports[I.port]?o(run4(s,[`interface ${I.port}`,`ip ospf 1 area ${areaNum(S.area)}`])):(I.lo?o(run4(s,[`interface Loopback${Object.keys(A.ifs).indexOf(nm)}`,`ip ospf 1 area ${areaNum(S.area)}`])):'')}return E2()}
  if(top==='aif'){const I=A.ifs[S.oif];if(k2==='passive'&&I?.port)return o(run4(s,['router ospf 1',`${neg?'no ':''}passive-interface ${I.port}`]));if(/^(interface-type|metric|hello-interval|dead-interval|authentication-type)$/.test(k2))return'';return E2()}
  if(top==='bgp'){if(k2==='group'){S.grp=ww[1];S.gras=S.gras||{};P.push('grp');return''}if(k2==='router-id')return o(run4(s,[`router bgp ${S.asn||65000}`,`bgp router-id ${ww[1]}`]));return''}
  if(top==='grp'){if(k2==='peer-as'){S.gras[S.grp]=+ww[1];return''}if(k2==='neighbor'){S.nbr=ww[1];const as=S.gras[S.grp];return o(run4(s,[`router bgp ${S.asn||65000}`,`neighbor ${ww[1]} remote-as ${as||65000}`]))}return''}
  return E2()},
 words:['configure','router','interface','address','port','no','shutdown','static-route-entry','next-hop','ospf','area','router-id','autonomous-system','bgp','group','neighbor','peer-as','exit','all','info','admin','save','show','port','route-table','loopback','description'],
 help:'SR OS(클래식): configure router → interface "to-R2" → address 10.0.0.1/30 → port 1/1/1 → no shutdown → exit\n  interface "system" → address 1.1.1.1/32 → loopback · static-route-entry 0.0.0.0/0 next-hop 10.0.0.2 · router-id 1.1.1.1 · ospf → area 0 → interface "to-R2" [passive]\n  autonomous-system 65001 · bgp → group "EBGP" → peer-as 65002 → neighbor 10.0.0.2 · exit all · info · admin save\n  show router interface · show router route-table · show router ospf neighbor · show port · show version · ping IP · traceroute IP'});
function srApply(s,nm,I){const c=CFG4(s);if(!I.addr)return'';const x=cidr(I.addr);if(!x)return'';
 if(I.lo){const n=Math.max(0,Object.keys(c._sr.ifs).indexOf(nm));return ERR4(run4(s,[`interface Loopback${n}`,`ip address ${x.ip} ${maskOf(x.len)}`]))}
 if(!I.port)return'';return ipOnPort(s,I.port,x.ip,x.len)}

const routeAny=(s,p,m,nh,neg)=>{const c=CFG4(s);if(c.kind==='host'){if(p==='0.0.0.0'){c.dgw=neg?'':nh;labChanged(s.labT)}return''}return ERR4(run4(s,[`${neg?'no ':''}ip route ${p} ${m} ${nh}`]))};
const pingAny=(s,t,c,ip,src)=>c.kind==='host'?vpcsCli(s,t,c,'ping '+ip):pingOut(s,ip,src);
const traceAny=(s,t,c,ip)=>c.kind==='host'?vpcsCli(s,t,c,'trace '+ip):traceOut(s,ip);
const portsInfo=s=>{const c=CFG4(s),rows=c.kind==='host'?[]:ifsOf3(s);return Object.entries(c.ports).map(([k,p])=>({name:k,ip:p.ip||'',len:p.len||24,up:!p.shut&&(rows.find(x=>x.name===k)?.link??!!p.link)}))};

/* ======================= 진입점 연결 (모든 V4 방언) ======================= */
{const _cli=labCli;labCli=function(s,line){const t=s.labT||T();labSync(t);const c=t.lab.cfg[s.node.id];if(c){const k=dd4(s);if(k)return V4[k].cli(s,t,c,line)}return _cli(s,line)}}
{const _p=labPrompt;labPrompt=function(s){const k=dd4(s);if(k)return V4[k].promptFn(s);return _p(s)}}
{const _c=cfgTextOf;cfgTextOf=function(t,id){const n=t.nodes.find(x=>x.id===id),c=t.lab.cfg[id];const k=c&&dd4({labT:t,node:n});if(k)return V4[k].confFn(t,id);return _c(t,id)}}
{const _h=labHelp;labHelp=function(s){const k=dd4(s);if(k){const sp=V4[k];return(sp.help||'')+(sp.engine?'\n\n'+_h(s):'')}return _h(s)}}
{const _w=vendorWords;vendorWords=function(s){const k=dd4(s);if(k)return V4[k].words||[];return _w(s)}}
{const _b=labBanner;labBanner=function(s){const k=dd4(s);if(!k)return _b(s);const sp=V4[k],n=s.labT.nodes.find(x=>x.id===s.node.id)||s.node;
 let L=`\x1b[90m[랩 장비 · ${s.labT.name}] ${n.name}${n.vendor?' · '+n.vendor:''}${n.model?' '+n.model:''}\r\n${sp.name} 방식 명령 · ? 로 목록 · Tab 자동완성\r\n`;
 if(sp.motd)L+=sp.motd.replace(/\n/g,'\r\n')+'\r\n';
 return L+'설정 기반 시뮬레이션이며 실제 장비 OS가 아닙니다. 관제 중인 장비에는 영향이 없습니다.\x1b[0m\r\n\r\n'}}
