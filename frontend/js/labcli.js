/* FabricOps · 랩 CLI (Cisco IOS식) + VPCS식 PC 명령
   명령 표 기반 매처: 줄임말(sh ip ro), 모호한 줄임말 경고, no / do 지원 */
'use strict';
/* ---------------- 명령 매처 ---------------- */
// 표기: 리터럴 | {이름:a|b} 리터럴 선택 | <이름> 값 하나 | [이름] 값 선택 | [~리터럴] 리터럴 선택 | <...> 나머지 전부
function cmdMatch(spec,tk){const W=spec.split(' '),a={};let i=0,lit=0,exact=0;const exp=[];
 for(const w of W){if(w==='<...>'){a.rest=tk.slice(i).join(' ');a.restTk=tk.slice(i);i=tk.length;break}
  if(w.startsWith('[~')){const lw=w.slice(2,-1);if(i<tk.length&&lw.startsWith(tk[i].toLowerCase())){a[lw]=true;exp.push(lw);lit++;if(lw===tk[i].toLowerCase())exact++;i++}continue}
  if(w.startsWith('[')){if(i<tk.length)a[w.slice(1,-1)]=tk[i++];continue}
  if(w.startsWith('<')){if(i>=tk.length)return null;a[w.slice(1,-1)]=tk[i++];continue}
  if(i>=tk.length)return null;const t0=tk[i].toLowerCase();
  if(w.startsWith('{')){const[nm,al]=w.slice(1,-1).split(':');const opts=al.split('|');const m=opts.filter(o=>o.startsWith(t0));const pick=opts.includes(t0)?t0:m.length===1?m[0]:null;if(!pick)return null;a[nm]=pick;exp.push(pick);lit++;if(pick===t0)exact++;i++;continue}
  if(w[0]==='='){if(w.slice(1)!==t0)return null;exp.push(w.slice(1));lit++;exact++;i++;continue}
  if(!w.startsWith(t0))return null;exp.push(w);lit++;if(w===t0)exact++;i++}
 if(i<tk.length)return null;return{a,lit,exact,exp:exp.join(' ')}}
function cmdRun(specs,tk,ctx){const ms=[];for(const sp of specs){const m=cmdMatch(sp[0],tk);if(m)ms.push({m,sp})}
 if(!ms.length)return null;ms.sort((x,y)=>y.m.lit-x.m.lit||y.m.exact-x.m.exact);const top=ms[0];
 const amb=ms.filter(x=>x.m.lit===top.m.lit&&x.m.exact===top.m.exact&&x.m.exp!==top.m.exp);if(amb.length&&top.m.exact<top.m.lit)return `% Ambiguous command: "${tk.join(' ')}" (${[top,...amb].map(x=>x.m.exp).slice(0,3).join(' / ')})`;
 for(const x of ms){const r=x.sp[1](x.m.a,ctx);if(r!==null)return r??''}return null}

/* ---------------- 공통 도우미 ---------------- */
const PFX={tu:'Tunnel',tunnel:'Tunnel',nve:'nve',vx:'Vxlan',vxlan:'Vxlan',ge:'GigabitEthernet',xe:'TenGigabitEthernet',vlanif:'Vlan',g:'GigabitEthernet',gi:'GigabitEthernet',gig:'GigabitEthernet',gigabitethernet:'GigabitEthernet',e:'Ethernet',et:'Ethernet',eth:'Ethernet',ethernet:'Ethernet',f:'FastEthernet',fa:'FastEthernet',fastethernet:'FastEthernet',te:'TenGigabitEthernet',tengigabitethernet:'TenGigabitEthernet',vl:'Vlan',vlan:'Vlan',lo:'Loopback',loopback:'Loopback',po:'Port-channel'};
const fam=s=>{const m=String(s).toLowerCase().match(/^([a-z-]+)\s*([\d/.:]*)$/);if(!m)return null;const k=Object.keys(PFX).filter(x=>x.startsWith(m[1])||m[1].startsWith(x)).sort((a,b)=>b.length-a.length)[0];return{f:PFX[m[1]]||(k&&PFX[k])||m[1],n:m[2]}};
const famOfName=k=>{const m=k.match(/^([A-Za-z-]+)([\d/.:]*)$/);if(!m)return{f:k,n:''};const f=({gi:'GigabitEthernet',ethernet:'Ethernet',eth:'eth'})[m[1].toLowerCase()]||m[1];return{f:f==='Gi'?'GigabitEthernet':f,n:m[2]}};
function resolveIf(c,raw){const r=raw.replace(/\s+/g,'');{const lc=r.toLowerCase();for(const k of Object.keys(c.ports))if(k.toLowerCase()===lc)return{kind:'port',name:k};for(const k of Object.keys(c.subifs))if(k.toLowerCase()===lc)return{kind:'sub',name:k,parent:c.subifs[k].parent};for(const k of Object.keys(c.tuns||{}))if(k.toLowerCase()===lc||('tunnel'+k).toLowerCase()===lc)return{kind:'tun',name:k}}const want=fam(r);if(!want)return null;
 if(want.f==='Port-channel'&&/^\d+$/.test(want.n))return{kind:'po',name:want.n};if(want.f==='Tunnel'&&/^\d+$/.test(want.n))return{kind:'tun',name:want.n};if((want.f==='nve'||want.f==='Vxlan')&&/^\d+$/.test(want.n))return{kind:'nve',name:want.n};
 for(const k of Object.keys(c.ports)){const h=famOfName(k);if(h.n===want.n&&(h.f.toLowerCase().startsWith(want.f.toLowerCase().slice(0,2))||want.f.toLowerCase().startsWith(h.f.toLowerCase().slice(0,2))))return{kind:'port',name:k}}
 if(want.f==='Vlan'&&/^\d+$/.test(want.n))return{kind:'svi',name:want.n};if(want.f==='Loopback'&&/^\d+$/.test(want.n))return{kind:'loop',name:want.n};
 if(want.n.includes('.')){const[pn,sub]=want.n.split('.');const parent=resolveIf(c,want.f+pn);if(parent?.kind==='port')return{kind:'sub',name:`${parent.name}.${sub}`,parent:parent.name};if(parent?.kind==='po')return{kind:'sub',name:`Port-channel${parent.name}.${sub}`,parent:'Port-channel'+parent.name}}return null}
const ifDisp=(x)=>x;
/* IOS 정식 인터페이스 이름 (Gi0/1 → GigabitEthernet0/1) */
const IFLONG={Gi:'GigabitEthernet',Fa:'FastEthernet',Te:'TenGigabitEthernet',Tw:'TwentyFiveGigE',Fo:'FortyGigabitEthernet',Hu:'HundredGigE',Po:'Port-channel',Lo:'Loopback',Tu:'Tunnel',Se:'Serial'};
const longIf=k=>{const m=String(k||'').match(/^([A-Z][a-z])(\d.*)$/);return m&&IFLONG[m[1]]?IFLONG[m[1]]+m[2]:String(k||'')};
/* 포트 링크 상태 (양쪽 no shutdown + 케이블) */
function portLink(t,id,pn){const c=t.lab.cfg[id],p=c?.ports[pn];if(!p||p.shut||!p.link)return{up:false,why:p?.shut?'shut':'nolink'};const lk=t.links.find(l=>l.id===p.link);if(!lk)return{up:false,why:'nolink'};
 const peer=lk.a===id?lk.b:lk.a,pp=portOf(t,peer,lk.id),pn2=t.nodes.find(n=>n.id===peer);if(!pp)return{up:false,why:'nolink'};if(pp.p.shut)return{up:false,why:'peershut',peer:t.lab.cfg[peer]?.host||pn2?.name,pport:pp.ifn};return{up:true}}
const LINKST=new WeakMap();let LABCMD=null;
const IOSLOG=d=>d==='ios'||!!(typeof V4!=='undefined'&&V4[d]?.engine);
function linkMsg(name,up,admin){const n=longIf(name);if(admin)return`%LINK-5-CHANGED: Interface ${n}, changed state to administratively down`+(up===false?`\n%LINEPROTO-5-UPDOWN: Line protocol on Interface ${n}, changed state to down`:'');
 return up?`%LINK-3-UPDOWN: Interface ${n}, changed state to up\n%LINEPROTO-5-UPDOWN: Line protocol on Interface ${n}, changed state to up`:`%LINK-3-UPDOWN: Interface ${n}, changed state to down\n%LINEPROTO-5-UPDOWN: Line protocol on Interface ${n}, changed state to down`}
/* 설정이 바뀔 때 상대편 장비의 열린 CLI 에도 링크 변화 로그를 띄웁니다 (실장비 콘솔처럼) */
function labLinkNotify(t){if(!t?.lab?.cfg)return;const now=new Map();for(const[id,c]of Object.entries(t.lab.cfg))for(const pn of Object.keys(c.ports||{}))now.set(id+'|'+pn,portLink(t,id,pn).up);
 const prev=LINKST.get(t.lab);LINKST.set(t.lab,now);if(!prev||typeof LTABS==='undefined')return;
 for(const[k,up]of now){if(prev.get(k)===undefined||prev.get(k)===up)continue;const i=k.indexOf('|'),id=k.slice(0,i),pn=k.slice(i+1);if(id===LABCMD)continue;
  for(const q of LTABS)if(q.s.labT===t&&q.s.node.id===id&&q.s.log&&IOSLOG(devDialect(q.s)))q.s.log(linkMsg(pn,up))}}
const vlist=s=>{const out=[];for(const part of String(s).split(',')){const[a,b]=part.split('-').map(Number);if(!a)continue;for(let v=a;v<=(b||a);v++)out.push(v)}return out};
const vstr=a=>a==='all'?'1-4094':a.join(',');
const labChanged=t=>{t.lab._ver=(t.lab._ver||0)+1;labInvalidate();try{labLinkNotify(t)}catch(e){}if(S._bld)return;simProjSave(t);labWinTitles();if(S.ctx==='sim'&&T()===t&&!S.edit){simRun();render();if(!document.activeElement?.closest?.('#side2'))renderSide()}};

/* ---------------- show 명령 ---------------- */
function showRoute(t,C,id,filter,vrf){const rib=C.ribi[ik(id,vrf||'')]||[],def=rib.find(e=>e.l===0);const codes={C:'C',S:'S','S*':'S*',O:'O','O E2':'O E2',D:'D','D EX':'D EX',R:'R',B:'B'};
 const fl=filter?rib.filter(e=>({connected:['C'],static:['S','S*'],ospf:['O','O E2'],eigrp:['D','D EX'],rip:['R'],bgp:['B']}[filter]||[]).includes(e.src)):rib;
 return (vrf?`\nRouting Table: ${vrf}\n`:'')+'Codes: C - connected, S - static, R - RIP, B - BGP, D - EIGRP, EX - EIGRP external\n       O - OSPF, E2 - OSPF external type 2, * - candidate default\n\n'+(def?`Gateway of last resort is ${def.nhs[0].ip||'0.0.0.0'} to network 0.0.0.0\n\n`:'Gateway of last resort is not set\n\n')+
  (fl.map(e=>{const cd=(codes[e.src]||e.src)+(e.l===0&&e.src!=='S*'?'*':'');if(e.src==='C')return `${cd.padEnd(6)}${e.p}/${e.l} is directly connected, ${longIf(e.nhs[0].ifn)}`;
   return `${cd.padEnd(6)}${e.p}/${e.l} [${e.ad}/${e.m}] `+e.nhs.map((h,i)=>`${i?' '.repeat(6+e.p.length+String(e.l).length+String(e.ad).length+String(e.m).length+6):''}via ${h.ip||longIf(h.ifn)}${h.ip?', '+longIf(h.ifn):''}`).join('\n')}).join('\n')||'(경로 없음)')}
function showIntBrief(t,C,id){const c=C.cfg[id];const rows=[];const all=[...Object.keys(c.ports).map(k=>({k,kind:'port'})),...Object.keys(c.subifs).map(k=>({k,kind:'sub'})),...Object.keys(c.svis).map(k=>({k:'Vlan'+k,kind:'svi',v:k})),...Object.keys(c.loops).map(k=>({k:'Loopback'+k,kind:'lo'})),...Object.keys(c.pos||{}).map(k=>({k:'Port-channel'+k,kind:'po',n:k})),...Object.keys(c.tuns||{}).map(k=>({k:'Tunnel'+k,kind:'tun',n:k}))];
 for(const r of all){const x=(C.IF[id]||[]).find(y=>y.name===r.k);const p=r.kind==='port'?c.ports[r.k]:r.kind==='sub'?c.subifs[r.k]:r.kind==='svi'?c.svis[r.v]:r.kind==='po'?c.pos[r.n]:r.kind==='tun'?c.tuns[r.n]:c.loops[r.k.replace('Loopback','')];
  let up=x?x.up:false;if(r.kind==='po'&&!x)up=!!C.po?.[id]?.[r.n]?.up&&!p.shut;if(r.kind==='port'){const lk=t.links.find(l=>l.id===p.link);const li=t.links.indexOf(lk);up=!!lk&&!p.shut&&!C.failL.has(li)&&!C.failN.has(lk.a===id?lk.b:lk.a)&&!!portOf(t,lk.a===id?lk.b:lk.a,lk.id)&&!portOf(t,lk.a===id?lk.b:lk.a,lk.id).p.shut}
  rows.push(`${longIf(r.k).padEnd(22)} ${(p.ip||'unassigned').padEnd(15)} YES ${p.ip?'manual':'unset '} ${(p.shut?'administratively down':up?'up':'down').padEnd(21)} ${up?'up':'down'}`)}
 return 'Interface              IP-Address      OK? Method Status                Protocol\n'+rows.join('\n')}
function runCfg(t,id){const c=t.lab.cfg[id],L=[`hostname ${c.host}`,'!'];if(c.kind!=='host'&&c.kind!=='router'&&c.ipRouting&&c.kind==='mls')L.push('ip routing','!');if(c.kind==='mls'&&!c.ipRouting)L.push('no ip routing','!');
 for(const[v,nm]of Object.entries(c.vlans))if(v!=='1')L.push(`vlan ${v}`,` name ${nm}`,'!');
 for(const[v,p]of Object.entries(c.stp||{}))L.push(`spanning-tree vlan ${v} priority ${p}`);
 const ifl=(k,p,sub)=>{L.push(`interface ${longIf(k)}`);if(p.desc)L.push(` description ${p.desc}`);if(sub)L.push(` encapsulation dot1Q ${p.vlan}`);if(p.chg){L.push(` channel-group ${p.chg.n} mode ${p.chg.mode}`,p.shut?' shutdown':' no shutdown','!');return}if(p.vrf)L.push(` vrf forwarding ${p.vrf}`);
  if(p.mode==='access')L.push(' switchport mode access',` switchport access vlan ${p.vlan}`);else if(p.mode==='trunk'){L.push(' switchport trunk encapsulation dot1q',' switchport mode trunk');if(p.allowed!=='all')L.push(` switchport trunk allowed vlan ${vstr(p.allowed)}`);if(+p.native!==1)L.push(` switchport trunk native vlan ${p.native}`)}
  else if(!sub&&p.mode==='routed'&&c.kind==='mls')L.push(' no switchport');
  if(p.mode==='routed'||sub||p.svi||p.loop||p.tun){L.push(p.ip?` ip address ${p.ip} ${n2ip(lenMask(p.len))}`:' no ip address')}
  if(p.tun){const n=p.nhrp||{};if(n.auth)L.push(` ip nhrp authentication ${n.auth}`);for(const[a,b]of Object.entries(n.map||{}))L.push(` ip nhrp map ${a} ${b}`);if(n.nid!=null)L.push(` ip nhrp network-id ${n.nid}`);for(const h of n.nhs||[])L.push(` ip nhrp nhs ${h}`);if(p.src)L.push(` tunnel source ${p.src}`);if(p.mode==='mgre')L.push(' tunnel mode gre multipoint');else if(p.dst)L.push(` tunnel destination ${p.dst}`);if(p.mode==='ipsec')L.push(' tunnel mode ipsec ipv4');if(p.key!=null)L.push(` tunnel key ${p.key}`);if(p.tvrf)L.push(` tunnel vrf ${p.tvrf}`);if(p.prof)L.push(` tunnel protection ipsec profile ${p.prof}`)}
  if(p.mpls)L.push(' mpls ip');if(p.cmap)L.push(` crypto map ${p.cmap}`);
  if(p.helper)L.push(` ip helper-address ${p.helper}`);if(p.nat)L.push(` ip nat ${p.nat}`);if(p.cost)L.push(` ip ospf cost ${p.cost}`);if(p.ospfArea!=null)L.push(` ip ospf 1 area ${p.ospfArea}`);if(p.bw)L.push(` bandwidth ${p.bw}`);
  if(p.ain)L.push(` ip access-group ${p.ain} in`);if(p.aout)L.push(` ip access-group ${p.aout} out`);if(p.hsrp?.vip){L.push(` standby ${p.hsrp.grp} ip ${p.hsrp.vip}`);if(p.hsrp.pri&&p.hsrp.pri!==100)L.push(` standby ${p.hsrp.grp} priority ${p.hsrp.pri}`);if(p.hsrp.pre)L.push(` standby ${p.hsrp.grp} preempt`)}
  L.push(p.shut?' shutdown':' no shutdown','!')};
 for(const[v,V]of Object.entries(c.vrfs||{})){L.push(`vrf definition ${v}`);if(V.rd)L.push(` rd ${V.rd}`);L.push(' address-family ipv4');const both=V.imp.filter(r=>V.exp.includes(r));for(const r of both)L.push(`  route-target both ${r}`);for(const r of V.exp)if(!both.includes(r))L.push(`  route-target export ${r}`);for(const r of V.imp)if(!both.includes(r))L.push(`  route-target import ${r}`);L.push(' exit-address-family','!')}
 for(const[v,n]of Object.entries(c.vlanVni||{}))L.push(`vlan ${v}`,` vn-segment ${n}`,'!');
 cryptoCfg(c,L);
 for(const[k,s]of Object.entries(c.loops))ifl('Loopback'+k,{...s,loop:true});for(const[k,p]of Object.entries(c.pos||{}))ifl('Port-channel'+k,p);for(const[k,p]of Object.entries(c.tuns||{}))ifl('Tunnel'+k,{...p,tun:true});for(const[k,p]of Object.entries(c.ports))ifl(k,p);for(const[k,s]of Object.entries(c.subifs))ifl(k,s,true);for(const[v,s]of Object.entries(c.svis))ifl('Vlan'+v,{...s,svi:true});
 const rp=(nm,P,extra)=>{if(!P)return;L.push(nm);if(P.rid)L.push(` ${nm.startsWith('router bgp')?'bgp ':''}router-id ${P.rid}`);for(const p of P.passive||[])L.push(` passive-interface ${p}`);extra();for(const r of P.redist||[])L.push(` redistribute ${r.from}${r.id?' '+r.id:''}${nm.startsWith('router ospf')?' subnets':''}`);if(P.dio)L.push(` default-information originate${P.dio==='always'?' always':''}`);L.push('!')};
 if(c.vxlan){L.push('interface nve1');if(c.vxlan.shut)L.push(' shutdown');else L.push(' no shutdown');if(c.vxlan.bgp)L.push(' host-reachability protocol bgp');if(c.vxlan.src)L.push(` source-interface ${c.vxlan.src}`);for(const[n,v]of Object.entries(c.vxlan.vnis||{})){L.push(`  member vni ${n}`);if(v.bgp)L.push('   ingress-replication protocol bgp');else{L.push('   ingress-replication protocol static');for(const p of v.peers||[])L.push(`    peer-ip ${p}`)}}L.push('!')}
 rp(`router ospf ${c.ospf?.pid||1}`,c.ospf,()=>c.ospf.nets.forEach(nt=>L.push(` network ${nt.ip} ${n2ip((~lenMask(nt.len))>>>0)} area ${nt.area}`)));
 for(const[v,P]of Object.entries(c.ospfv||{}))rp(`router ospf ${P.pid||1} vrf ${v}`,P,()=>P.nets.forEach(nt=>L.push(` network ${nt.ip} ${n2ip((~lenMask(nt.len))>>>0)} area ${nt.area}`)));
 rp(`router eigrp ${c.eigrp?.asn}`,c.eigrp,()=>{c.eigrp.nets.forEach(nt=>L.push(` network ${nt.ip} ${n2ip((~lenMask(nt.len))>>>0)}`));L.push(' no auto-summary')});
 rp('router rip',c.rip,()=>{L.push(' version 2');c.rip.nets.forEach(nt=>L.push(` network ${nt.ip}`));L.push(' no auto-summary')});
 rp(`router bgp ${c.bgp?.asn}`,c.bgp,()=>{for(const[ip,nb]of Object.entries(c.bgp.nbrs)){L.push(` neighbor ${ip} remote-as ${nb.ras}`);if(nb.us)L.push(` neighbor ${ip} update-source ${nb.us}`);if(nb.nhs)L.push(` neighbor ${ip} next-hop-self`);if(nb.multihop)L.push(` neighbor ${ip} ebgp-multihop 2`);if(nb.shut)L.push(` neighbor ${ip} shutdown`)}c.bgp.nets.forEach(nt=>L.push(` network ${nt.p} mask ${n2ip(lenMask(nt.l))}`));const vp=Object.entries(c.bgp.nbrs).filter(([,nb])=>nb.vpnv4);if(vp.length){L.push(' !',' address-family vpnv4');for(const[ip]of vp)L.push(`  neighbor ${ip} activate`,`  neighbor ${ip} send-community extended`);L.push(' exit-address-family')}const ev=Object.entries(c.bgp.nbrs).filter(([,nb])=>nb.evpn);if(ev.length){L.push(' !',' address-family l2vpn evpn');for(const[ip]of ev)L.push(`  neighbor ${ip} activate`);L.push(' exit-address-family')}
  for(const[v,V]of Object.entries(c.bgp.vrf||{})){L.push(' !',` address-family ipv4 vrf ${v}`);for(const r of V.redist||[])L.push(`  redistribute ${r.from}${r.id?' '+r.id:''}`);for(const nt of V.nets||[])L.push(`  network ${nt.p} mask ${n2ip(lenMask(nt.l))}`);for(const[ip,nb]of Object.entries(V.nbrs||{})){L.push(`  neighbor ${ip} remote-as ${nb.ras}`,`  neighbor ${ip} activate`)}L.push(' exit-address-family')}});
 for(const r of c.routes)L.push(`ip route ${r.vrf?'vrf '+r.vrf+' ':''}${r.p} ${n2ip(lenMask(r.l))} ${r.ifn?r.ifn+(r.nh?' '+r.nh:''):r.nh}${r.global?' global':''}${r.ad&&r.ad!==1?' '+r.ad:''}`);if(c.dgw&&c.kind!=='host')L.push(`ip default-gateway ${c.dgw}`);
 for(const[nm,pl]of Object.entries(c.nat.pools))L.push(`ip nat pool ${nm} ${pl.start} ${pl.end} netmask ${n2ip(lenMask(pl.len))}`);
 for(const d of c.nat.dyn)L.push(`ip nat inside source list ${d.acl} ${d.ifn?'interface '+d.ifn:'pool '+d.pool}${d.ovl||d.ifn?' overload':''}`);for(const s of c.nat.statics)L.push(`ip nat inside source static ${s.l} ${s.g}`);
 for(const e of c.dhcp.excl)L.push(`ip dhcp excluded-address ${e.a}${e.b?' '+e.b:''}`);for(const[nm,pl]of Object.entries(c.dhcp.pools)){L.push(`ip dhcp pool ${nm}`);if(pl.net)L.push(` network ${pl.net} ${n2ip(lenMask(pl.len))}`);if(pl.gw)L.push(` default-router ${pl.gw}`);if(pl.dns)L.push(` dns-server ${pl.dns}`);L.push('!')}
 for(const[nm,a]of Object.entries(c.acls)){if(/^\d+$/.test(nm))for(const e of a.ents)L.push(`access-list ${nm} ${aclLine(e,a.std)}`);else{L.push(`ip access-list ${a.std?'standard':'extended'} ${nm}`);a.ents.forEach((e,i)=>L.push(` ${(i+1)*10} ${aclLine(e,a.std)}`))}}
 L.push('end');return L.join('\n')}
function cdpNbrs(t,id){const c=t.lab.cfg[id],out=[];for(const[k,p]of Object.entries(c.ports)){const l=t.links.find(x=>x.id===p.link);if(!l)continue;const peer=l.a===id?l.b:l.a,pn=node(peer),pp=portOf(t,peer,l.id);if(!pn||!pp)continue;out.push({local:k,dev:t.lab.cfg[peer]?.host||pn.name,remote:pp.ifn,plat:pn.model||TYPES[pn.type]})}return out}
function stpRoot(t,C,id,v){const dom=C.D.f(`v:${id}:${v}`);let best=null;for(const[x,c]of Object.entries(C.cfg)){if(!['switch','mls'].includes(c.kind)||C.failN.has(x))continue;if(C.D.f(`v:${x}:${v}`)!==dom)continue;const pr=+(c.stp?.[v]||32768),mac=macOf(x);const sc=pr*1e12+parseInt(mac.replace(/\./g,'').slice(4),16);if(!best||sc<best.sc)best={id:x,pr,mac,sc}}return{best,dom}}

/* ---------------- 장비 CLI ---------------- */
function labCliIOS(s,line){const t=s.labT||T();labSync(t);const id=s.node.id,c=t.lab.cfg[id];if(!c)return'% 이 장비는 설정할 수 없습니다';
 if(c.kind==='host')return vpcsCli(s,t,c,line);
 let raw=line.trim();if(!raw||raw.startsWith('!'))return'';if(raw==='?'||raw.endsWith(' ?'))return helpFor(s.mode);
 let tk=raw.split(/\s+/),mode=s.mode,neg=false;
 if(tk[0].toLowerCase()==='do'&&mode!=='exec'){tk=tk.slice(1);mode='exec'}
 if(mode!=='exec'&&tk[0].toLowerCase()==='no'){neg=true;tk=tk.slice(1)}
 const[fn,fl]=labFails(t);const C=()=>labCompute(t,fn,fl);const ch=()=>labChanged(t);
 const ctx={t,c,id,s,neg,C,ch};
 if(['exit','end'].includes((tk[0]||'').toLowerCase())||(tk[0]||'').toLowerCase()==='en'&&tk.length===1&&mode!=='exec'&&false){}
 if(/^(end)$/i.test(tk[0])){s.mode='exec';s.ctx=null;return''}
 if(/^(exit|quit|ex|exit-address-family)$/i.test(tk[0])){if(s.mode==='exec')return'__close__';const up=MODEUP[s.mode];if(up){s.mode=up;s.ctx=s.ctx?.up||null}else{s.mode=s.mode==='config'?'exec':'config';s.ctx=null}return''}
 if(mode==='config-if'&&s.ctx?.kind==='range'){const R=s.ctx;let any=false,first='';for(const r of R.list){s.ctx=r;const o=cmdRun(SPECS['config-if'],tk,ctx);s.mode='config-if';if(o==null)break;any=true;if(o&&!first)first=o}s.ctx=R;
  if(!any){const o2=cmdRun(SPECS.config,tk,ctx);if(o2!=null){if(s.ctx===R&&s.mode==='config-if'){s.mode='config';s.ctx=null}return o2}return`% Invalid input detected at '^' marker. ("${raw}")`}return first}
 const out=cmdRun(SPECS[mode]||SPECS.exec,tk,ctx);
 if(out==null){if(mode!=='exec'&&mode!=='config'){const before=s.mode,bctx=s.ctx;const o2=cmdRun(SPECS.config,tk,ctx);if(o2!=null){if(s.mode===before&&s.ctx===bctx){s.mode='config';s.ctx=null}return o2}}
  return `% Invalid input detected at '^' marker. ("${raw}")  · ? 로 명령 목록`}
 return out}
function helpFor(mode){return({exec:`show ip route [ospf|eigrp|rip|bgp|static|connected] · show ip interface brief · show running-config
show ip protocols · show ip ospf neighbor · show ip eigrp neighbors · show ip rip database · show ip bgp [summary]
show ip nat translations · show ip dhcp binding · show standby brief · show access-lists
show vlan brief · show interfaces trunk · show interfaces status · show mac address-table · show spanning-tree · show cdp neighbors
show etherchannel summary · show lacp neighbor · show ip route vrf A · show vrf · show ip bgp vpnv4 all [summary] · show mpls ldp neighbor · show mpls forwarding-table
show crypto isakmp sa · show crypto ikev2 sa · show crypto ipsec sa · show crypto session · show crypto map · show dmvpn · show ip nhrp · show interfaces tunnel 0 · show nve peers · show nve vni · show vxlan vtep
ping vrf A A.B.C.D · traceroute vrf A A.B.C.D
ping A.B.C.D [source IF] · traceroute A.B.C.D · configure terminal · write memory · clear ip nat translation * · exit`,
 config:`hostname · interface IF (Gi0/0, Gi0/0.10, Vlan10, Loopback0) · vlan N · ip routing · ip route NET MASK NH|IF [AD] · ip default-gateway
router ospf N · router eigrp ASN · router rip · router bgp ASN · access-list N ... · ip access-list extended|standard NAME
ip nat inside source static L G · ip nat inside source list ACL interface IF overload · ip nat pool NAME A B netmask M
ip dhcp pool NAME · ip dhcp excluded-address A [B] · spanning-tree vlan N priority P · no ... · end
[가상화] vrf definition A (rd · route-target both) · ip route vrf A … [global] · router ospf N vrf A · interface Port-channel1 · interface Tunnel0 · interface nve1 · vlan 10 → vn-segment 10010
[MPLS] mpls label protocol ldp · (인터페이스) mpls ip · router bgp → address-family vpnv4 → neighbor X activate · address-family ipv4 vrf A
[VPN] crypto isakmp policy N · crypto isakmp key K address IP · crypto ipsec transform-set T esp-aes 256 esp-sha-hmac · crypto ipsec profile P · crypto map M 10 ipsec-isakmp
      crypto ikev2 proposal · policy · keyring (peer → address · pre-shared-key) · profile (match identity remote address · keyring local)`,
 'config-if':`ip address A M · no ip address · shutdown · description · bandwidth KBPS
switchport mode access|trunk · switchport access vlan N · switchport trunk allowed vlan LIST|add LIST|remove LIST · switchport trunk native vlan N · no switchport
encapsulation dot1Q N (서브인터페이스) · ip access-group ACL in|out · ip nat inside|outside · ip helper-address IP
channel-group N mode active|passive|on|desirable|auto · vrf forwarding A · mpls ip · crypto map M
(Tunnel) tunnel source IF|IP · tunnel destination IP · tunnel mode gre ip|gre multipoint|ipsec ipv4 · tunnel protection ipsec profile P · tunnel key N · tunnel vrf A
(DMVPN) ip nhrp network-id N · ip nhrp nhs 허브터널IP [nbma 허브공인IP] · ip nhrp map 허브터널IP 허브공인IP · ip nhrp map multicast dynamic · ip nhrp authentication K
ip ospf cost N · ip ospf PID area A · standby G ip VIP · standby G priority P · standby G preempt · exit`,
 'config-subif':'encapsulation dot1Q N · ip address A M · ip access-group · ip nat inside|outside · standby · shutdown · exit',
 'config-router':`OSPF: network A WILD area N · router-id · passive-interface IF · default-information originate [always] · redistribute static|connected|eigrp N|rip|bgp N subnets
EIGRP: network A [WILD] · passive-interface · redistribute · no auto-summary
RIP: version 2 · network A · passive-interface · redistribute · default-information originate
BGP: neighbor IP remote-as ASN · neighbor IP update-source IF · neighbor IP next-hop-self · neighbor IP ebgp-multihop · network A mask M · redistribute connected|static|ospf N`,
 'config-acl':'[seq] permit|deny ip|tcp|udp|icmp SRC [eq|range P] DST [eq|lt|gt|range P] [established] [echo|echo-reply] · remark TEXT · no SEQ',
 'config-vlan':'name NAME · vn-segment VNI · exit','config-vrf':'rd 65000:1 · route-target import|export|both 65000:1 · address-family ipv4 · exit','config-vrf-af':'route-target import|export|both 65000:1 · exit-address-family','config-isakmp':'encryption aes [256]|3des|des · hash sha|sha256|md5 · authentication pre-share · group 2|5|14 · exit','config-crypto-trans':'mode tunnel|transport · exit','config-crypto-profile':'set transform-set T · set ikev2-profile P · exit','config-crypto-map':'set peer IP · set transform-set T · match address ACL · exit','config-ikev2-proposal':'encryption aes-cbc-256 · integrity sha256 · group 14 · exit','config-ikev2-policy':'proposal P · exit','config-ikev2-keyring':'peer NAME · exit','config-ikev2-keyring-peer':'address IP · pre-shared-key K · exit','config-ikev2-profile':'match identity remote address IP [MASK] · authentication remote|local pre-share · keyring local K · exit','config-router-af':'neighbor IP activate · neighbor IP remote-as N · network P mask M · redistribute connected|static|ospf N · exit-address-family','config-nve':'source-interface loopback0 · host-reachability protocol bgp · member vni N · (EOS) vxlan source-interface Loopback0 · vxlan vlan 10 vni 10010 · vxlan flood vtep IP …','config-nve-vni':'ingress-replication protocol static|bgp · peer-ip IP · exit','config-dhcp':'network A M · default-router IP · dns-server IP · exit','config-line':'password · login · transport input ssh · exit (적용되지 않는 명령도 받아들입니다)'})[mode]||''}
const MODEUP={'config-router-af':'config-router','config-vrf-af':'config-vrf','config-ikev2-keyring-peer':'config-ikev2-keyring','config-nve-vni':'config-nve'};
const OK=()=>'';
const NOOP=msg=>()=>msg||'';
const swObj=x=>x.s.ctx?.kind==='po'?x.c.pos[x.s.ctx.name]:x.s.ctx?.kind==='port'?x.c.ports[x.s.ctx.name]:null;
const ifName=r=>!r?'':r.kind==='svi'?'Vlan'+r.name:r.kind==='loop'?'Loopback'+r.name:r.kind==='po'?'Port-channel'+r.name:r.kind==='tun'?(/^\d/.test(r.name)?'Tunnel'+r.name:r.name):r.name;
const ifObj=(c,s)=>s.ctx?.kind==='po'?c.pos[s.ctx.name]:s.ctx?.kind==='tun'?c.tuns[s.ctx.name]:s.ctx?.kind==='port'?c.ports[s.ctx.name]:s.ctx?.kind==='sub'?c.subifs[s.ctx.name]:s.ctx?.kind==='svi'?c.svis[s.ctx.name]:s.ctx?.kind==='loop'?c.loops[s.ctx.name]:null;
const routerObj=(c,s)=>s.ctx?.vrf?(s.ctx.proto==='ospf'?c.ospfv?.[s.ctx.vrf]:s.ctx.proto==='bgp'?c.bgp?.vrf?.[s.ctx.vrf]:null):c[s.ctx?.proto];
const SPECS={
 exec:[
  ['show ip route [f]',(a,x)=>showRoute(x.t,x.C(),x.id,a.f?{o:'ospf',os:'ospf',e:'eigrp',r:'rip',b:'bgp',s:'static',c:'connected'}[a.f.toLowerCase().slice(0,1)]&&['ospf','eigrp','rip','bgp','static','connected'].find(k=>k.startsWith(a.f.toLowerCase())):null)],
  ['show ip interface brief',(a,x)=>showIntBrief(x.t,x.C(),x.id)],['show interfaces status',(a,x)=>Object.entries(x.c.ports).map(([k,p])=>`${k.padEnd(14)} ${(p.desc||'').slice(0,18).padEnd(18)} ${(p.shut?'disabled':'connected').padEnd(11)} ${p.mode==='trunk'?'trunk':p.mode==='access'?String(p.vlan):'routed'}`).join('\n')],
  ['show running-config [~interface] [ifn]',(a,x)=>runCfg(x.t,x.id)],['show startup-config',(a,x)=>runCfg(x.t,x.id)],
  ['show access-lists',(a,x)=>showAcl(x.c)],['show ip access-lists',(a,x)=>showAcl(x.c)],
  ['show ip protocols',(a,x)=>{const c=x.c,o=[];if(c.ospf)o.push(`Routing Protocol is "ospf ${c.ospf.pid}"\n  Router ID ${c.ospf.rid||devIp(x.t,x.id)}\n  Routing for Networks:\n${c.ospf.nets.map(n=>`    ${n.ip} ${n2ip((~lenMask(n.len))>>>0)} area ${n.area}`).join('\n')}\n  Passive Interface(s): ${c.ospf.passive.join(', ')||'-'}\n  Distance: (default is 110)`);if(c.eigrp)o.push(`Routing Protocol is "eigrp ${c.eigrp.asn}"\n  Routing for Networks:\n${c.eigrp.nets.map(n=>`    ${n.ip}/${n.len}`).join('\n')}\n  Distance: internal 90 external 170`);if(c.rip)o.push(`Routing Protocol is "rip"\n  Default version control: send version 2, receive version 2\n  Routing for Networks:\n${c.rip.nets.map(n=>`    ${n.ip}`).join('\n')}\n  Distance: (default is 120)`);if(c.bgp)o.push(`Routing Protocol is "bgp ${c.bgp.asn}"\n  Neighbor(s): ${Object.keys(c.bgp.nbrs).join(', ')||'-'}\n  Distance: external 20 internal 200`);return o.join('\n\n')||'% 라우팅 프로토콜이 없습니다'}],
  ['show ip ospf neighbor',(a,x)=>nbrTable(x,'ospf')],['show ip ospf [~interface]',(a,x)=>x.c.ospf?` Routing Process "ospf ${x.c.ospf.pid}" with ID ${x.c.ospf.rid||devIp(x.t,x.id)}\n Number of areas in this router is 1. 1 normal 0 stub 0 nssa\n${(x.C().IF[x.id]||[]).filter(y=>y.up&&protoOn('ospf',x.c,y)).map(y=>` ${y.name} is up, line protocol is up\n   Internet Address ${y.ip}/${y.len}, Area 0, Cost: ${ifCostOf(x.t,x.id,y,'ospf')}${x.c.ospf.passive.includes(y.name)?' (passive)':''}`).join('\n')}`:'% OSPF not enabled'],
  ['show ip eigrp neighbors',(a,x)=>nbrTable(x,'eigrp')],['show ip eigrp topology',(a,x)=>showRoute(x.t,x.C(),x.id,'eigrp')],['show ip rip database',(a,x)=>showRoute(x.t,x.C(),x.id,'rip')],
  ['show ip bgp summary',(a,x)=>{const g=x.c.bgp;if(!g)return'% BGP not active';const ss=x.C().bgp.sess[x.id]||{};return `BGP router identifier ${g.rid||devIp(x.t,x.id)}, local AS number ${g.asn}\n\nNeighbor        V    AS MsgRcvd MsgSent Up/Down  State/PfxRcd\n`+Object.entries(ss).map(([ip,st])=>`${ip.padEnd(15)} 4 ${String(st.ras).padStart(5)}      12      12 00:05:12 ${st.state==='Established'?String(st.pfx):st.state}${st.why?'   ← '+st.why:''}`).join('\n')}],
  ['show ip bgp',(a,x)=>{const g=x.c.bgp;if(!g)return'% BGP not active';const B=x.C().bgp;const best=B.best[x.id]||[];const cand=Object.values(B.adjIn[x.id]||{});const rows=[];
   for(const b of best)rows.push(`*> ${(b.p+'/'+b.l).padEnd(18)} ${(b.nh).padEnd(15)} ${b.local?'32768':'    0'} ${b.path.join(' ')} ${b.local?'i':'i'}`);
   for(const cc of cand)if(!best.some(b=>b.p===cc.p&&b.l===cc.l&&b.from===cc.from))rows.push(`*  ${(cc.p+'/'+cc.l).padEnd(18)} ${cc.nh.padEnd(15)}     0 ${cc.path.join(' ')} i`);
   return `BGP table version is 12, local router ID is ${g.rid||devIp(x.t,x.id)}\nStatus codes: * valid, > best\n\n   Network            Next Hop        Weight Path\n`+(rows.join('\n')||'(없음)')}],
  ['show ip nat translations',(a,x)=>{const m=Object.values(SIMNAT[x.id]||{});return 'Pro Inside global      Inside local       Outside global\n'+(m.map(r=>`${r.proto.padEnd(4)}${r.g.padEnd(19)}${r.l.padEnd(19)}${r.dst}`).join('\n')||'(변환 기록 없음 — 패킷을 보내 보세요)')+'\n'+x.c.nat.statics.map(s=>`--- ${s.g.padEnd(19)}${s.l.padEnd(19)}---`).join('\n')}],
  ['show ip nat statistics',(a,x)=>`Total active translations: ${Object.keys(SIMNAT[x.id]||{}).length+x.c.nat.statics.length} (${x.c.nat.statics.length} static)\nOutside interfaces:\n  ${Object.entries(x.c.ports).concat(Object.entries(x.c.subifs)).filter(([,p])=>p.nat==='outside').map(([k])=>k).join(', ')||'-'}\nInside interfaces:\n  ${Object.entries(x.c.ports).concat(Object.entries(x.c.subifs)).filter(([,p])=>p.nat==='inside').map(([k])=>k).join(', ')||'-'}`],
  ['show ip dhcp binding',(a,x)=>'IP address       Client-ID/Hardware address   Lease expiration   Type\n'+(Object.entries(x.c.dhcp.bind).map(([ip,b])=>`${ip.padEnd(17)}${b.mac.padEnd(29)}Infinite           Automatic  (${b.host})`).join('\n')||'(없음)')],
  ['show ip dhcp pool',(a,x)=>Object.entries(x.c.dhcp.pools).map(([nm,p])=>`Pool ${nm} :\n Network ${p.net}/${p.len}  default-router ${p.gw||'-'}  dns ${p.dns||'-'}`).join('\n')||'(없음)'],
  ['show standby [~brief]',(a,x)=>{const C=x.C(),rows=(C.IF[x.id]||[]).filter(y=>y.ref.hsrp?.vip).map(y=>{const act=hsrpActive(C,y.dom,y.ref.hsrp.vip,null,x.t);const me=act&&act.id===x.id;return `${y.name.padEnd(14)} ${String(y.ref.hsrp.grp).padEnd(4)}${String(y.ref.hsrp.pri||100).padEnd(5)}${(me?'Active':'Standby').padEnd(9)}${me?'local':(act?.x.ip||'unknown').padEnd(15)} ${y.ref.hsrp.vip}`});return rows.length?'Interface      Grp Pri  State    Active          Virtual IP\n'+rows.join('\n'):'% HSRP 설정 없음'}],
  ['show vlan [~brief]',(a,x)=>{const c=x.c;if(!['switch','mls'].includes(c.kind))return'% 스위치에서 쓰는 명령입니다';const vs=new Set(Object.keys(c.vlans).map(Number));Object.values(c.ports).forEach(p=>p.mode==='access'&&vs.add(+p.vlan));return 'VLAN Name                             Status    Ports\n---- -------------------------------- --------- ------------------------------\n'+[...vs].sort((a,b)=>a-b).map(v=>`${String(v).padEnd(5)}${(c.vlans[v]||'VLAN'+String(v).padStart(4,'0')).padEnd(33)}active    ${Object.entries(c.ports).filter(([,p])=>p.mode==='access'&&+p.vlan===v).map(([k])=>k).join(', ')}`).join('\n')}],
  ['show interfaces trunk',(a,x)=>{const tr=Object.entries(x.c.ports).filter(([,p])=>p.mode==='trunk');return tr.length?'Port        Mode    Encapsulation  Status    Native vlan\n'+tr.map(([k,p])=>`${k.padEnd(12)}on      802.1q         trunking  ${p.native}`).join('\n')+'\n\nPort        Vlans allowed on trunk\n'+tr.map(([k,p])=>`${k.padEnd(12)}${vstr(p.allowed)}`).join('\n'):'(트렁크 포트 없음)'}],
  ['show mac address-table',(a,x)=>{const C=x.C(),c=x.c;if(!['switch','mls'].includes(c.kind))return'% 스위치에서 쓰는 명령입니다';const rows=[];const vs=new Set();Object.values(c.ports).forEach(p=>{if(p.mode==='access')vs.add(+p.vlan);if(p.mode==='trunk')(p.allowed==='all'?[...vlanUniverse(C.cfg)]:p.allowed.concat([+p.native])).forEach(v=>vs.add(+v))});
   for(const v of vs){const dom=C.D.f(`v:${x.id}:${v}`);for(const[o,xs]of Object.entries(C.IF))for(const y of xs){if(o===x.id||!y.up||y.dom!==dom)continue;const p=C.l2path(dom,x.id,o);if(!p||!p.length)continue;const l=x.t.links[p[0]],pp=portOf(x.t,x.id,l.id);rows.push(`${String(v).padStart(4)}    ${macOf(o+y.name)}    DYNAMIC     ${pp?.ifn||'?'}   (${C.cfg[o].host} ${y.ip})`)}}
   return '          Mac Address Table\n-------------------------------------------\nVlan    Mac Address       Type        Ports\n'+(rows.join('\n')||'(학습된 주소 없음)')}],
  ['show spanning-tree [~vlan] [v]',(a,x)=>{const C=x.C(),c=x.c;if(!['switch','mls'].includes(c.kind))return'% 스위치에서 쓰는 명령입니다';const vs=a.v?[+a.v]:[...new Set(Object.values(c.ports).filter(p=>p.mode!=='routed').map(p=>+p.vlan).concat(Object.keys(c.vlans).map(Number)))].sort((p,q)=>p-q);
   return vs.map(v=>{const{best,dom}=stpRoot(x.t,C,x.id,v);if(!best)return'';const me=best.id===x.id;const rp=me?null:C.l2path(dom,x.id,best.id);const rpn=rp&&rp.length?portOf(x.t,x.id,x.t.links[rp[0]].id)?.ifn:null;
    return `VLAN${String(v).padStart(4,'0')}\n  Spanning tree enabled protocol rstp\n  Root ID    Priority    ${best.pr+v}\n             Address     ${best.mac}\n             ${me?'This bridge is the root':`Cost 4\n             Port        ${rpn} (${C.cfg[best.id].host})`}\n  Bridge ID  Priority    ${+(c.stp?.[v]||32768)+v}\n             Address     ${macOf(x.id)}\n\nInterface           Role Sts Cost      Type\n`+Object.entries(c.ports).filter(([,p])=>p.link&&(p.mode==='access'&&+p.vlan===v||p.mode==='trunk')).map(([k])=>`${k.padEnd(20)}${k===rpn?'Root':'Desg'} FWD 4         P2p`).join('\n')}).join('\n\n')+'\n(단순화된 STP: 루트 선출과 루트 포트만 계산, 차단 포트는 표시하지 않음)'}],
  ['show cdp neighbors [~detail]',(a,x)=>'Device ID        Local Intrfce     Holdtme    Capability  Platform           Port ID\n'+cdpNbrs(x.t,x.id).map(r=>`${r.dev.padEnd(17)}${r.local.padEnd(18)}150        R S I       ${(r.plat||'').slice(0,18).padEnd(19)}${r.remote}`).join('\n')],
  ['show version',(a,x)=>`FabricOps Lab IOS-like Software (${node(x.id)?.vendor||'Cisco'} ${node(x.id)?.model||TYPES[node(x.id)?.type]||''})\n${x.c.host} uptime is 1 hour, 5 minutes\n(설정 기반 시뮬레이션 — 실제 IOS가 아닙니다)`],
  ['show clock',()=>new Date().toString()],['show history',(a,x)=>(x.s.hist||[]).slice(-20).join('\n')],
  ['ping <ip> [~source] [src]',(a,x)=>doPingCli(x,a.ip,a.src)],['traceroute <ip>',(a,x)=>doTraceCli(x,a.ip)],
  ['configure [~terminal]',(a,x)=>{x.s.mode='config';return'Enter configuration commands, one per line.  End with CNTL/Z.'}],
  ['write [~memory]',()=>'Building configuration...\n[OK]  (랩 설정은 자동 저장됩니다)'],['copy running-config startup-config',()=>'Destination filename [startup-config]?\nBuilding configuration...\n[OK]'],
  ['clear ip nat translation <...>',(a,x)=>{delete SIMNAT[x.id];return''}],['clear ip ospf process',()=>'Reset ALL OSPF processes? [no]: yes'],['clear ip bgp <...>',()=>''],['clear mac address-table <...>',()=>''],
  ['enable',OK],['disable',OK],['terminal length <n>',OK],['reload',()=>'% 랩에서는 재시작이 필요 없습니다 (설정이 바로 반영됨)'],['debug <...>',()=>'% debug는 지원하지 않습니다. show 명령과 패킷 추적을 쓰세요'],['undebug <...>',OK]],
 config:[
  ['hostname <n>',(a,x)=>{x.c.host=a.n;x.ch()}],
  ['interface <...>',(a,x)=>{const r=resolveIf(x.c,a.rest);if(!r)return`% 인터페이스 없음. 있는 포트: ${Object.keys(x.c.ports).join(', ')}`;if(x.neg){if(r.kind==='po'){delete x.c.pos[r.name];for(const p of Object.values(x.c.ports))if(p.chg&&String(p.chg.n)===r.name)delete p.chg}if(r.kind==='tun')delete x.c.tuns[r.name];if(r.kind==='nve')x.c.vxlan=null;if(r.kind==='sub')delete x.c.subifs[r.name];if(r.kind==='svi')delete x.c.svis[r.name];if(r.kind==='loop')delete x.c.loops[r.name];x.ch();return''}
   if(r.kind==='sub'&&!x.c.subifs[r.name]){if(x.c.kind==='host')return'% 지원 안 함';x.c.subifs[r.name]={parent:r.parent,vlan:null,ip:'',len:24,shut:false,ain:'',aout:'',nat:'',hsrp:null,helper:''}}
   if(r.kind==='svi'&&!x.c.svis[r.name]){if(!['mls','switch'].includes(x.c.kind))return'% SVI(interface Vlan)는 스위치에서만 만들 수 있습니다';x.c.svis[r.name]={ip:'',len:24,shut:false,ain:'',aout:'',nat:'',hsrp:null,helper:'',cost:null};x.ch()}
   if(r.kind==='nve'){if(!['mls','switch','router'].includes(x.c.kind))return'% 지원 안 함';x.c.vxlan=x.c.vxlan||{src:'',vnis:{},bgp:false,shut:false,flood:[]};x.s.mode='config-nve';x.s.ctx=r;x.ch();return''}
   if(r.kind==='po'&&!x.c.pos[r.name]){x.c.pos[r.name]=newPo({mode:x.c.kind==='router'?'routed':'access'});x.ch()}
   if(r.kind==='tun'&&!x.c.tuns[r.name]){if(x.c.kind==='host'||x.c.kind==='switch')return'% 이 장비는 터널을 만들 수 없습니다';x.c.tuns[r.name]=newTun();x.ch()}
   if(r.kind==='loop'&&!x.c.loops[r.name]){x.c.loops[r.name]={ip:'',len:32,shut:false,ain:'',aout:'',nat:'',hsrp:null,cost:null};x.ch()}
   x.s.mode=r.kind==='sub'?'config-subif':'config-if';x.s.ctx=r;return''}],
  ['vlan <v>',(a,x)=>{for(const v of vlist(a.v)){if(x.neg)delete x.c.vlans[v];else x.c.vlans[v]=x.c.vlans[v]||'VLAN'+String(v).padStart(4,'0')}x.ch();if(!x.neg){x.s.mode='config-vlan';x.s.ctx={vlan:vlist(a.v)[0]}}}],
  ['ip routing',(a,x)=>{if(x.c.kind==='router')return'';x.c.ipRouting=!x.neg;x.ch()}],
  ['ip route <p> <m> <nh> [ad]',(a,x)=>{const l=maskLen(a.m);if(ip2n(a.p)==null||l==null)return'% 사용법: ip route 10.1.0.0 255.255.0.0 10.0.0.1 [AD]  또는  ... Gi0/0';const p=n2ip(netOf(a.p,l));let nh=a.nh,ifn=null;if(ip2n(nh)==null){const r=resolveIf(x.c,nh);if(!r)return'% 다음 홉 주소 또는 인터페이스가 잘못됨';ifn=ifName(r);nh=ip2n(a.ad)!=null?a.ad:null}
   const same=r=>r.p===p&&r.l===l&&(r.nh||null)===(nh||null)&&(r.ifn||null)===(ifn||null);if(x.neg){const b=x.c.routes.length;x.c.routes=x.c.routes.filter(r=>!(r.p===p&&r.l===l&&(!a.nh||r.nh===a.nh||r.ifn===ifn)));x.ch();return b===x.c.routes.length?'% 해당 경로 없음':''}
   x.c.routes=x.c.routes.filter(r=>!same(r));x.c.routes.push({p,l,nh,ifn,ad:ip2n(a.ad)==null?(+a.ad||1):1});x.ch()}],
  ['ip default-gateway <ip>',(a,x)=>{x.c.dgw=x.neg?'':a.ip;x.ch()}],
  ['router {proto:ospf|eigrp|bgp} [n]',(a,x)=>{const P=a.proto;if(x.c.kind==='host'||x.c.kind==='switch')return'% 이 장비는 라우팅을 하지 않습니다';if(x.neg){x.c[P]=null;x.ch();return''}
   if(P==='bgp'&&!a.n)return'% 사용법: router bgp ASN';if(P==='eigrp'&&!a.n)return'% 사용법: router eigrp ASN';
   if(!x.c[P])x.c[P]=P==='bgp'?{asn:+a.n,rid:'',nbrs:{},nets:[],redist:[]}:P==='eigrp'?{asn:+a.n,nets:[],passive:[],redist:[],rid:''}:{pid:+a.n||1,nets:[],passive:[],dio:false,rid:'',redist:[]};
   if(P==='bgp'&&x.c.bgp.asn!==+a.n)return`% BGP is already running; AS is ${x.c.bgp.asn}`;x.s.mode='config-router';x.s.ctx={proto:P};x.ch()}],
  ['router rip',(a,x)=>{if(x.neg){x.c.rip=null;x.ch();return''}if(!x.c.rip)x.c.rip={nets:[],passive:[],redist:[],dio:false};x.s.mode='config-router';x.s.ctx={proto:'rip'};x.ch()}],
  ['access-list <n> <...>',(a,x)=>{if(x.neg){delete x.c.acls[a.n];x.ch();return''}const std=/^\d+$/.test(a.n)&&(+a.n<100||(+a.n>=1300&&+a.n<2000));const e=parseAce(a.restTk,std);if(!e)return std?'% 형식: access-list 10 permit 10.1.1.0 0.0.0.255':'% 형식: access-list 101 permit tcp any host 10.1.2.3 eq 80';x.c.acls[a.n]=x.c.acls[a.n]||{std,ents:[]};x.c.acls[a.n].ents.push(e);x.ch()}],
  ['ip access-list {kind:extended|standard} <n>',(a,x)=>{if(x.neg){delete x.c.acls[a.n];x.ch();return''}x.c.acls[a.n]=x.c.acls[a.n]||{std:a.kind==='standard',ents:[]};x.s.mode='config-acl';x.s.ctx={acl:a.n};x.ch()}],
  ['ip nat inside source static <l> <g>',(a,x)=>{x.c.nat.statics=x.c.nat.statics.filter(s=>s.l!==a.l);if(!x.neg)x.c.nat.statics.push({l:a.l,g:a.g});x.ch()}],
  ['ip nat inside source list <acl> interface <ifn> [~overload]',(a,x)=>{const r=resolveIf(x.c,a.ifn);x.c.nat.dyn=x.c.nat.dyn.filter(d=>d.acl!==a.acl);if(!x.neg){if(!r)return'% 인터페이스 없음';x.c.nat.dyn.push({acl:a.acl,ifn:ifName(r),ovl:true})}x.ch()}],
  ['ip nat inside source list <acl> pool <pool> [~overload]',(a,x)=>{x.c.nat.dyn=x.c.nat.dyn.filter(d=>d.acl!==a.acl);if(!x.neg)x.c.nat.dyn.push({acl:a.acl,pool:a.pool,ovl:!!a.overload});x.ch()}],
  ['ip nat pool <n> <s> <e> netmask <m>',(a,x)=>{if(x.neg)delete x.c.nat.pools[a.n];else x.c.nat.pools[a.n]={start:a.s,end:a.e,len:maskLen(a.m)||24};x.ch()}],
  ['ip dhcp pool <n>',(a,x)=>{if(x.neg){delete x.c.dhcp.pools[a.n];x.ch();return''}x.c.dhcp.pools[a.n]=x.c.dhcp.pools[a.n]||{net:'',len:24,gw:'',dns:''};x.s.mode='config-dhcp';x.s.ctx={pool:a.n};x.ch()}],
  ['ip dhcp excluded-address <a> [b]',(a,x)=>{x.c.dhcp.excl=x.c.dhcp.excl.filter(e=>e.a!==a.a);if(!x.neg)x.c.dhcp.excl.push({a:a.a,b:a.b||''});x.ch()}],
  ['spanning-tree vlan <v> priority <p>',(a,x)=>{for(const v of vlist(a.v)){if(x.neg)delete x.c.stp[v];else x.c.stp[v]=+a.p}x.ch()}],
  ['spanning-tree <...>',OK],['line <...>',(a,x)=>{x.s.mode='config-line'}],
  ...['enable <...>','username <...>','banner <...>','service <...>','ip domain-name <...>','ip domain-lookup','ip domain <...>','crypto <...>','logging <...>','ntp <...>','snmp-server <...>','clock <...>','cdp <...>','lldp <...>','ip ssh <...>','aaa <...>','tacacs <...>','radius <...>','archive','ip http <...>','vtp <...>','errdisable <...>','license <...>','boot <...>','ipv6 <...>','key <...>','track <...>','ip sla <...>','monitor <...>','port-channel <...>','policy-map <...>','class-map <...>','service-policy <...>','zone <...>','zone-pair <...>','object-group <...>'].map(sp=>['='+sp,NOOP()])],
 'config-if':[
  ['ip address <ip> <m> [~secondary]',(a,x)=>{const p=ifObj(x.c,x.s);if(x.neg){p.ip='';x.ch();return''}const l=maskLen(a.m);if(ip2n(a.ip)==null||l==null)return'% 사용법: ip address 10.1.2.1 255.255.255.0';if((x.s.ctx.kind==='port'||x.s.ctx.kind==='po')&&p.mode!=='routed')return x.c.kind==='mls'?'% 먼저 "no switchport" 로 라우티드 포트로 바꾸세요':'% L2 포트에는 IP를 줄 수 없습니다 (interface Vlan 사용)';p.ip=a.ip;p.len=l;x.ch()}],
  ['ip address',(a,x)=>{if(x.neg){ifObj(x.c,x.s).ip='';x.ch()}return x.neg?'':'% 사용법: ip address A.B.C.D MASK'}],
  ['shutdown',(a,x)=>{const p=ifObj(x.c,x.s),k=x.s.ctx.kind,nm=k==='svi'?'Vlan'+x.s.ctx.name:k==='lo'?'Loopback'+x.s.ctx.name:x.s.ctx.name;const was=!!p.shut;
   const before=k==='port'?portLink(x.t,x.s.node.id,x.s.ctx.name).up:!was;p.shut=!x.neg;x.ch();if(was===!x.neg)return'';
   if(!x.neg)return linkMsg(nm,before?false:null,true);
   if(k!=='port')return linkMsg(nm,true);
   const L=portLink(x.t,x.s.node.id,x.s.ctx.name);if(L.up)return linkMsg(nm,true);
   return`%LINK-3-UPDOWN: Interface ${longIf(nm)}, changed state to down`+(L.why==='peershut'?`\n(랩 안내: 상대편 ${L.peer} ${longIf(L.pport)} 이(가) shutdown 상태라 링크가 올라오지 않습니다 — 그 장비에서도 no shutdown)`:L.why==='nolink'?'\n(랩 안내: 이 포트에 연결된 케이블이 없습니다)':'')}],
  ['description <...>',(a,x)=>{ifObj(x.c,x.s).desc=x.neg?'':a.rest;x.ch()}],['bandwidth <k>',(a,x)=>{ifObj(x.c,x.s).bw=x.neg?null:+a.k;x.ch()}],['delay <...>',OK],
  ['switchport mode {m:access|trunk}',(a,x)=>{const p=swObj(x);if(!p||!['switch','mls'].includes(x.c.kind))return'% 스위치 포트에서만 쓸 수 있습니다';p.mode=a.m;p.ip='';x.ch()}],
  ['switchport access vlan <v>',(a,x)=>{const p=swObj(x);if(!p)return'% 포트 아님';p.vlan=x.neg?1:+a.v;if(!x.c.vlans[a.v]&&!x.neg){x.c.vlans[a.v]='VLAN'+String(a.v).padStart(4,'0')}x.ch();return x.c.vlans[a.v]?'':''}],
  ['switchport trunk allowed vlan {op:add|remove|except|all|none} [v]',(a,x)=>{const p=swObj(x);const cur=p.allowed==='all'?[...vlanUniverse(t0()).values()]:p.allowed;const L=vlist(a.v||'');
   p.allowed=a.op==='all'?'all':a.op==='none'?[]:a.op==='add'?[...new Set(cur.concat(L))].sort((q,r)=>q-r):a.op==='remove'?cur.filter(v=>!L.includes(v)):[...vlanUniverse(t0())].filter(v=>!L.includes(v));x.ch()}],
  ['switchport trunk allowed vlan <v>',(a,x)=>{const p=swObj(x);p.allowed=x.neg?'all':vlist(a.v);x.ch()}],
  ['switchport trunk native vlan <v>',(a,x)=>{const p=swObj(x);p.native=x.neg?1:+a.v;x.ch()}],
  ['switchport trunk encapsulation <e>',OK],['switchport nonegotiate',OK],['switchport port-security <...>',OK],['switchport voice <...>',OK],
  ['switchport',(a,x)=>{const p=swObj(x);if(!p)return'% 포트 아님';if(x.c.kind!=='mls')return x.neg?'% L2 스위치는 라우티드 포트를 만들 수 없습니다':'';p.mode=x.neg?'routed':'access';if(!x.neg)p.ip='';x.ch()}],
  ['encapsulation {e:dot1q} <v> [~native]',(a,x)=>{if(x.s.ctx.kind!=='sub')return'% 서브인터페이스(Gi0/0.10)에서 쓰는 명령입니다';x.c.subifs[x.s.ctx.name].vlan=x.neg?null:+a.v;x.ch()}],
  ['ip access-group <n> {d:in|out}',(a,x)=>{const p=ifObj(x.c,x.s);p[a.d==='in'?'ain':'aout']=x.neg?'':a.n;x.ch();return(!x.neg&&!x.c.acls[a.n])?`% 주의: ACL ${a.n} 이 아직 없어 모두 허용으로 동작합니다`:''}],
  ['ip nat {d:inside|outside}',(a,x)=>{ifObj(x.c,x.s).nat=x.neg?'':a.d;x.ch()}],
  ['ip helper-address <ip>',(a,x)=>{ifObj(x.c,x.s).helper=x.neg?'':a.ip;x.ch()}],
  ['ip ospf cost <n>',(a,x)=>{ifObj(x.c,x.s).cost=x.neg?null:+a.n;x.ch()}],
  ['ip ospf <pid> area <ar>',(a,x)=>{const p=ifObj(x.c,x.s);p.ospfArea=x.neg?null:+a.ar;if(!x.neg&&!x.c.ospf)x.c.ospf={pid:+a.pid||1,nets:[],passive:[],dio:false,rid:'',redist:[]};x.ch()}],
  ['ip ospf <...>',OK],
  ['standby <g> ip <vip>',(a,x)=>{const p=ifObj(x.c,x.s);if(x.neg){p.hsrp=null;x.ch();return''}p.hsrp={...(p.hsrp||{pri:100}),grp:+a.g,vip:a.vip};x.ch()}],
  ['standby <g> priority <p>',(a,x)=>{const p=ifObj(x.c,x.s);p.hsrp={...(p.hsrp||{grp:+a.g,vip:''}),pri:x.neg?100:+a.p};x.ch()}],
  ['standby <g> preempt',(a,x)=>{const p=ifObj(x.c,x.s);if(p.hsrp)p.hsrp.pre=!x.neg;x.ch()}],['standby <...>',OK],
  ...['duplex <...>','speed <...>','spanning-tree <...>','mtu <...>','cdp <...>','no cdp <...>','channel-group <...>','negotiation <...>','load-interval <...>','ip proxy-arp','ip redirects','ip unreachables','ipv6 <...>','service-policy <...>','zone-member <...>','media-type <...>','keepalive <...>','storm-control <...>','power <...>','vrf <...>','ip vrf <...>'].map(sp=>['='+sp,NOOP()])],
 'config-router':[
  ['network <ip> <w> area <ar>',(a,x)=>{const P=routerObj(x.c,x.s);if(x.s.ctx.proto!=='ospf')return'% OSPF에서 쓰는 형식입니다';const l=wildLen(a.w);if(ip2n(a.ip)==null||l==null)return'% 사용법: network 10.0.0.0 0.255.255.255 area 0';const nip=n2ip(netOf(a.ip,l));P.nets=P.nets.filter(n=>!(n.ip===nip&&n.len===l));if(!x.neg)P.nets.push({ip:nip,len:l,area:+a.ar});x.ch()}],
  ['network <ip> mask <m>',(a,x)=>{const P=routerObj(x.c,x.s);if(x.s.ctx.proto!=='bgp')return'% BGP에서 쓰는 형식입니다';const l=maskLen(a.m);if(l==null)return'% 마스크 오류';const p=n2ip(netOf(a.ip,l));P.nets=P.nets.filter(n=>!(n.p===p&&n.l===l));if(!x.neg)P.nets.push({p,l});x.ch()}],
  ['network <ip> [w]',(a,x)=>{const P=routerObj(x.c,x.s),pr=x.s.ctx.proto;if(ip2n(a.ip)==null)return'% 주소 오류';
   if(pr==='bgp'){const l=classfulLen(a.ip),p=n2ip(netOf(a.ip,l));P.nets=P.nets.filter(n=>!(n.p===p&&n.l===l));if(!x.neg)P.nets.push({p,l});x.ch();return''}
   if(pr==='ospf')return'% 사용법: network A.B.C.D WILDCARD area N';const l=a.w?wildLen(a.w):classfulLen(a.ip);if(l==null)return'% 와일드카드 오류';const nip=n2ip(netOf(a.ip,l));P.nets=P.nets.filter(n=>!(n.ip===nip&&n.len===l));if(!x.neg)P.nets.push({ip:nip,len:l});x.ch()}],
  ['passive-interface <ifn>',(a,x)=>{const P=routerObj(x.c,x.s);if(a.ifn.toLowerCase()==='default'){P.passive=x.neg?[]:(labCompute(x.t).IF[x.id]||[]).map(y=>y.name);x.ch();return''}const r=resolveIf(x.c,a.ifn);if(!r)return'% 인터페이스 없음';const nm=ifName(r);P.passive=P.passive.filter(p=>p!==nm);if(!x.neg)P.passive.push(nm);x.ch()}],
  ['default-information originate [~always]',(a,x)=>{routerObj(x.c,x.s).dio=x.neg?false:(a.always?'always':true);x.ch()}],
  ['{k:router-id} <ip>',(a,x)=>{routerObj(x.c,x.s).rid=x.neg?'':a.ip;x.ch()}],['bgp router-id <ip>',(a,x)=>{routerObj(x.c,x.s).rid=x.neg?'':a.ip;x.ch()}],['eigrp router-id <ip>',(a,x)=>{routerObj(x.c,x.s).rid=x.neg?'':a.ip;x.ch()}],
  ['redistribute {from:connected|static|ospf|eigrp|rip|bgp} [id] <...>',(a,x)=>{const P=routerObj(x.c,x.s);P.redist=(P.redist||[]).filter(r=>r.from!==a.from);if(!x.neg)P.redist.push({from:a.from,id:a.id&&/^\d+$/.test(a.id)?a.id:''});x.ch()}],
  ['redistribute {from:connected|static|ospf|eigrp|rip|bgp} [id]',(a,x)=>{const P=routerObj(x.c,x.s);P.redist=(P.redist||[]).filter(r=>r.from!==a.from);if(!x.neg)P.redist.push({from:a.from,id:a.id||''});x.ch()}],
  ['neighbor <ip> remote-as <as>',(a,x)=>{const P=routerObj(x.c,x.s);if(x.s.ctx.proto!=='bgp')return'% BGP에서 쓰는 명령입니다';if(x.neg){delete P.nbrs[a.ip];x.ch();return''}P.nbrs[a.ip]={...(P.nbrs[a.ip]||{}),ras:+a.as};x.ch()}],
  ['neighbor <ip> update-source <ifn>',(a,x)=>{const nb=routerObj(x.c,x.s)?.nbrs?.[a.ip];if(!nb)return'% 먼저 neighbor remote-as 를 설정하세요';const r=resolveIf(x.c,a.ifn);nb.us=x.neg?'':ifName(r);x.ch()}],
  ['neighbor <ip> next-hop-self',(a,x)=>{const nb=routerObj(x.c,x.s)?.nbrs?.[a.ip];if(!nb)return'% 먼저 neighbor remote-as 를 설정하세요';nb.nhs=!x.neg;x.ch()}],
  ['neighbor <ip> ebgp-multihop [n]',(a,x)=>{const nb=routerObj(x.c,x.s)?.nbrs?.[a.ip];if(!nb)return'% 먼저 neighbor remote-as 를 설정하세요';nb.multihop=!x.neg;x.ch()}],
  ['neighbor <ip> shutdown',(a,x)=>{const nb=routerObj(x.c,x.s)?.nbrs?.[a.ip];if(nb){nb.shut=!x.neg;x.ch()}}],['neighbor <ip> <...>',OK],
  ['version <v>',OK],['auto-summary',OK],['no auto-summary',OK],['auto-cost <...>',OK],['log-adjacency-changes <...>',OK],['area <...>',OK],['timers <...>',OK],['maximum-paths <...>',OK],['distance <...>',OK],['bgp <...>',OK],['metric <...>',OK],['address-family <...>',OK],['exit-address-family',OK]],
 'config-acl':[
  ['remark <...>',(a,x)=>{x.c.acls[x.s.ctx.acl].ents.push({remark:a.rest});x.ch()}],
  ['<seq> <...>',(a,x)=>{const acl=x.c.acls[x.s.ctx.acl];if(!/^\d+$/.test(a.seq))return null;if(x.neg){const i=+a.seq/10-1;if(acl.ents[i])acl.ents.splice(i,1);x.ch();return''}const e=parseAce(a.restTk,acl.std);if(!e)return'% 형식: 20 permit tcp 10.1.1.0 0.0.0.255 any eq 443';const i=Math.max(0,Math.min(acl.ents.length,Math.ceil(+a.seq/10)-1));acl.ents.splice(i,0,e);x.ch()}],
  ['{act:permit|deny} <...>',(a,x)=>{const acl=x.c.acls[x.s.ctx.acl];const e=parseAce([a.act,...a.restTk],acl.std);if(!e)return acl.std?'% 형식: permit 10.1.1.0 0.0.0.255':'% 형식: permit tcp any host 10.1.2.3 eq 443';acl.ents.push(e);x.ch()}]],
 'config-vlan':[['name <n>',(a,x)=>{x.c.vlans[x.s.ctx.vlan]=x.neg?'VLAN'+String(x.s.ctx.vlan).padStart(4,'0'):a.n;x.ch()}],['state <...>',OK]],
 'config-dhcp':[['network <ip> <m>',(a,x)=>{const p=x.c.dhcp.pools[x.s.ctx.pool];const l=maskLen(a.m);if(l==null)return'% 마스크 오류';p.net=n2ip(netOf(a.ip,l));p.len=l;x.ch()}],['default-router <ip>',(a,x)=>{x.c.dhcp.pools[x.s.ctx.pool].gw=x.neg?'':a.ip;x.ch()}],['dns-server <ip>',(a,x)=>{x.c.dhcp.pools[x.s.ctx.pool].dns=x.neg?'':a.ip;x.ch()}],['domain-name <...>',OK],['lease <...>',OK]],
 'config-line':[['<...>',OK]]};
SPECS['config-subif']=SPECS['config-if'];
const t0=()=>(S.ctx==='sim'?T():null)?.lab?.cfg||{};
function showAcl(c){const e=Object.entries(c.acls);return e.length?e.map(([nm,a])=>`${a.std?'Standard':'Extended'} IP access list ${nm}\n`+a.ents.map((en,i)=>`    ${(i+1)*10} ${aclLine(en,a.std)}${en.hits?` (${en.hits} matches)`:''}`).join('\n')).join('\n'):'(ACL 없음)'}
function nbrTable(x,proto){const P=x.c[proto]||(proto==='ospf'&&Object.values(x.c.ospfv||{})[0]);if(!P)return`% ${proto.toUpperCase()} 이(가) 설정되지 않았습니다`;const NB=x.C().nbrs[proto];const nb=Object.entries(NB).filter(([k])=>ikDev(k)===x.id).flatMap(([k,l])=>l.map(y=>({...y,v:ikDev(y.v),vrf:ikVrf(k)})));
 if(proto==='ospf')return 'Neighbor ID     Pri   State           Dead Time   Address         Interface\n'+(nb.map(y=>`${(x.C().cfg[y.v].ospf?.rid||devIp(x.t,y.v)||'').padEnd(15)} 1     FULL/DR         00:00:35    ${y.nh.padEnd(15)} ${y.ifn}   (${x.C().cfg[y.v].host}${y.vrf?' · VRF '+y.vrf:''})`).join('\n')||'(이웃 없음 — network 문 · 서브넷 · passive · VLAN 확인)');
 return `EIGRP-IPv4 Neighbors for AS(${P.asn})\nH   Address         Interface       Hold Uptime   SRTT   RTO  Q  Seq\n`+(nb.map((y,i)=>`${i}   ${y.nh.padEnd(15)} ${y.ifn.padEnd(15)} 13 00:05:12  1    100  0  12   (${x.C().cfg[y.v].host})`).join('\n')||'(이웃 없음)')}
function doPingCli(x,ip,srcIf){if(ip2n(ip)==null)return'% 사용법: ping A.B.C.D';let src=devIp(x.t,x.id);if(srcIf){const r=resolveIf(x.c,srcIf);const nm=ifName(r);const y=(x.C().IF[x.id]||[]).find(z=>z.name===nm);if(y)src=y.ip;else if(ip2n(srcIf)!=null)src=srcIf}if(!src)return'% 이 장비에 IP가 없습니다';
 const[fn,fl]=labFails(x.t);const r=labPing(x.t,x.id,ip,{proto:'icmp',src,dst:ip},fn,fl);showTrace(x.t,{ok:r.ok,fwd:r.fwd,ret:r.ret})
 return `Type escape sequence to abort.\nSending 5, 100-byte ICMP Echos to ${ip}, timeout is 2 seconds:${srcIf?`\nPacket sent with a source address of ${src}`:''}\n${r.ok?'!!!!!':'.....'}\nSuccess rate is ${r.ok?'100 percent (5/5), round-trip min/avg/max = 1/2/4 ms':'0 percent (0/5)'}${r.ok?'':`\n% 원인: ${r.fwd.ok?'응답(돌아오는 길) — '+r.ret.why:r.fwd.why}`}`}
function doTraceCli(x,ip){if(ip2n(ip)==null)return'% 사용법: traceroute A.B.C.D';const src=devIp(x.t,x.id);if(!src)return'% IP가 없습니다';const[fn,fl]=labFails(x.t);const r=labTrace(x.t,x.id,ip,{proto:'icmp',src,dst:ip},fn,fl);showTrace(x.t,{ok:r.ok,fwd:r,ret:null})
 return `Type escape sequence to abort.\nTracing the route to ${ip}\n\n`+r.steps.slice(1).map((st,i)=>` ${String(i+1).padStart(2)} ${(st.inIf?(labCompute(x.t,fn,fl).IF[st.dev]||[]).find(y=>y.name===st.inIf)?.ip:'')||'*'} (${st.name}) ${st.drop?'!X':'4 msec'}`).join('\n')+(r.ok?'':`\n  * 중단: ${r.why}`)}

const showTrace=(t,tr)=>{if(SIM.tid!==t.id||S._bld)return;SIM.trace=tr;if(S.ctx==='sim'&&!S.edit){render();renderSide()}};
/* ---------------- VPCS식 PC 명령 ---------------- */
function vpcsCli(s,t,c,line){const tk=line.trim().split(/\s+/),w=(tk[0]||'').toLowerCase();const port=Object.entries(c.ports)[0];if(!w)return'';
 const[fn,fl]=labFails(t);
 if(w==='?'||w==='help')return'ip A.B.C.D/24 [GW]  또는  ip A.B.C.D 255.255.255.0 [GW] · ip dhcp · show ip · ping A.B.C.D · trace A.B.C.D · clear ip · save';
 if(w==='ip'){if(!port)return'연결된 포트가 없습니다';const p=port[1];if((tk[1]||'').toLowerCase()==='dhcp'){const r=dhcpAssign(t,s.node.id);if(!r.ok)return`DDORA ... 실패: ${r.why}`;p.ip=r.ip;p.len=r.len;c.dgw=r.gw||'';labChanged(t);return `DDORA IP ${r.ip}/${r.len} GW ${r.gw||'-'}  (DHCP 서버: ${r.server})`}
  let ip=tk[1],len=24,gw=tk[2];if(ip&&ip.includes('/')){[ip,len]=ip.split('/');len=+len}else if(tk[2]&&maskLen(tk[2])!=null){len=maskLen(tk[2]);gw=tk[3]}
  if(ip2n(ip)==null)return'사용법: ip 10.1.1.10/24 10.1.1.1';p.ip=ip;p.len=len;c.dgw=gw&&ip2n(gw)!=null?gw:'';labChanged(t);return `Checking for duplicate address...\n${s.node.name} : ${ip} ${n2ip(lenMask(len))}${c.dgw?' gateway '+c.dgw:''}`}
 if(w==='clear'){if(port){port[1].ip='';c.dgw=''}labChanged(t);return'IPv4 address/mask, gateway, DNS, and DHCP cleared'}
 if(w==='show'||w==='sh'){const p=port?.[1];return `NAME        : ${c.host}\nIP/MASK     : ${p?.ip?p.ip+'/'+p.len:'0.0.0.0/0'}\nGATEWAY     : ${c.dgw||'0.0.0.0'}\nMAC         : ${macOf(s.node.id)}\nLPORT       : ${port?.[0]||'-'}`}
 if(w==='ping'){const ip=tk[1];if(ip2n(ip)==null)return'사용법: ping A.B.C.D';const src=port?.[1].ip;if(!src)return'host (IP 없음) not reachable — 먼저 ip 명령으로 주소를 넣으세요';const r=labPing(t,s.node.id,ip,{proto:'icmp',src,dst:ip},fn,fl);showTrace(t,{ok:r.ok,fwd:r.fwd,ret:r.ret})
  return r.ok?[1,2,3,4,5].map(i=>`84 bytes from ${ip} icmp_seq=${i} ttl=${64-r.fwd.steps.length} time=${(1+Math.random()*3).toFixed(3)} ms`).join('\n'):[1,2,3,4,5].map(i=>`${ip} icmp_seq=${i} timeout`).join('\n')+`\n(원인: ${r.fwd.ok?'응답 — '+r.ret.why:r.fwd.why})`}
 if(w==='trace'||w==='tracert'||w==='traceroute'){const ip=tk[1],src=port?.[1].ip;if(!src||ip2n(ip)==null)return'사용법: trace A.B.C.D (IP 먼저 설정)';const r=labTrace(t,s.node.id,ip,{proto:'icmp',src,dst:ip},fn,fl);showTrace(t,{ok:r.ok,fwd:r,ret:null})
  const C=labCompute(t,fn,fl);return `trace to ${ip}, 8 hops max, press Ctrl+C to stop\n`+r.steps.slice(1).map((st,i)=>` ${i+1}   ${(C.IF[st.dev]||[]).find(y=>y.name===st.inIf)?.ip||'*'}   ${st.drop?'*X':'1.2 ms'}  (${st.name})`).join('\n')+(r.ok?'':`\n * 중단: ${r.why}`)}
 if(w==='save')return'Saving startup configuration to startup.vpc\n.  done';
 return`Bad command: "${line}". Use ? for help.`}
function dhcpAssign(t,hid){const[fn,fl]=labFails(t),C=labCompute(t,fn,fl),c=C.cfg[hid];const port=Object.entries(c.ports)[0];if(!port||!port[1].link)return{ok:false,why:'연결된 포트 없음'};
 const key=`p:${hid}:${port[0]}`,dom=C.D.f(key);
 const gwIfs=[];for(const[id,xs]of Object.entries(C.IF))for(const x of xs)if(x.up&&x.dom===dom)gwIfs.push({id,x});
 for(const g of gwIfs){const servers=[{id:g.id,c:C.cfg[g.id]}];if(g.x.ref.helper){const o=C.owner[g.x.ref.helper]?.[0];if(o)servers.push({id:o.id,c:C.cfg[o.id]})}
  for(const sv of servers)for(const[nm,pl]of Object.entries(sv.c.dhcp.pools)){if(!pl.net||!inPfx(g.x.ip,pl.net,pl.len))continue;const base=ip2n(pl.net),used=new Set(Object.keys(sv.c.dhcp.bind));for(const[,xs]of Object.entries(C.IF))for(const y of xs)used.add(y.ip);
   const ex=n=>sv.c.dhcp.excl.some(e=>n>=ip2n(e.a)&&n<=ip2n(e.b||e.a));for(let i=1;i<(1<<(32-pl.len))-1;i++){const n=base+i,ip=n2ip(n);if(used.has(ip)||ex(n))continue;for(const k of Object.keys(sv.c.dhcp.bind))if(sv.c.dhcp.bind[k].hid===hid)delete sv.c.dhcp.bind[k];sv.c.dhcp.bind[ip]={mac:macOf(hid),host:c.host,hid};return{ok:true,ip,len:pl.len,gw:pl.gw,server:`${sv.c.host} pool ${nm}`}}return{ok:false,why:`pool ${nm} 주소 소진`}}}
 return{ok:false,why:'DHCP 서버를 찾지 못함 (같은 VLAN에 ip dhcp pool 이 있거나 게이트웨이에 ip helper-address 필요)'}}

/* ---------------- 콘솔 연결 ---------------- */
function labPromptIOS(s){const t=s.labT,c=t?.lab?.cfg[s.node.id],h=c?.host||s.node.name;if(c?.kind==='host')return h+'>';return h+({exec:'#',config:'(config)#','config-if':'(config-if)#','config-subif':'(config-subif)#','config-router':'(config-router)#','config-acl':`(config-${t.lab.cfg[s.node.id].acls[s.ctx?.acl]?.std?'std':'ext'}-nacl)#`,'config-vlan':'(config-vlan)#','config-dhcp':'(dhcp-config)#','config-line':'(config-line)#','config-router-af':'(config-router-af)#','config-vrf':'(config-vrf)#','config-vrf-af':'(config-vrf-af)#','config-isakmp':'(config-isakmp)#','config-crypto-trans':'(cfg-crypto-trans)#','config-crypto-profile':'(ipsec-profile)#','config-crypto-map':'(config-crypto-map)#','config-ikev2-proposal':'(config-ikev2-proposal)#','config-ikev2-policy':'(config-ikev2-policy)#','config-ikev2-keyring':'(config-ikev2-keyring)#','config-ikev2-keyring-peer':'(config-ikev2-keyring-peer)#','config-ikev2-profile':'(config-ikev2-profile)#','config-nve':'(config-if-nve)#','config-nve-vni':'(config-if-nve-vni)#'}[s.mode]||'#')}
function openLabConsole(id){const t=T();if(S.ctx==='sim'){labWin(id);return}if(S.ctx!=='sim'){toast('warn','랩 콘솔','시뮬레이션 탭의 랩 장비에서만 설정할 수 있습니다');return}const n=node(id);if(!n)return;labSync(t);if(!t.lab.cfg[id]||n.type==='tunnel'&&false){toast('warn','랩 콘솔','이 장비는 설정할 수 없습니다');return}
 const ex=S.sessions.find(x=>x.lab&&x.labT===t&&x.node.id===id);if(ex){go('console');setTimeout(()=>activate(ex.id),60);return}
 go('console');setTimeout(()=>{S._labT=t;try{newSession({...n,mgmt:{host:'lab',port:0}},null,'lab')}finally{S._labT=null}},60)}
function labShell(s){const{term}=s;s.labT=s.labT||S._labT||simProj();s.mode='exec';s.hist=[];let buf='',hi=0;const P_=()=>term.write(`\x1b[1;36m${labPrompt(s)}\x1b[0m `);
 s.log=m=>{term.write('\r\x1b[2K'+String(m).replace(/\n/g,'\r\n')+'\r\n');P_();term.write(buf)};try{if(!LINKST.has(s.labT.lab))labLinkNotify(s.labT)}catch(e){}
 const SP=['show','configure','terminal','interface','ip','route','address','access-list','access-group','router','ospf','eigrp','rip','bgp','network','area','neighbor','remote-as','passive-interface','default-information','originate','shutdown','hostname','exit','end','ping','traceroute','running-config','access-lists','brief','extended','standard','cost','description','write','memory','switchport','mode','access','trunk','allowed','native','vlan','encapsulation','dot1Q','standby','priority','preempt','nat','inside','outside','source','static','list','overload','pool','dhcp','default-router','excluded-address','helper-address','redistribute','connected','spanning-tree','protocols','translations','binding','summary','mac','address-table','cdp','neighbors','permit','deny','established','update-source','next-hop-self','loopback','routing','default-gateway','etherchannel','channel-group','port-channel','vrf','definition','forwarding','route-target','address-family','vpnv4','activate','mpls','ldp','crypto','isakmp','ipsec','transform-set','profile','protection','tunnel','destination','multipoint','nhrp','network-id','nhs','map','ikev2','proposal','keyring','pre-shared-key','esp-aes','esp-sha-hmac','pre-share','nve','vn-segment','member','vni','ingress-replication','peer-ip','dmvpn','lacp'];
 const SPX=SP.concat(vendorWords(s));
 s.input=d=>{for(const ch of d){if(ch==='\r'){term.write('\r\n');const ln=buf;buf='';if(ln.trim()){s.hist.push(ln);hi=s.hist.length}LABCMD=s.node.id;let o;try{o=labCli(s,ln)}finally{LABCMD=null}if(o==='__close__'){if(s.close)s.close();else closeSession(s.id);return}if(o)term.write(String(o).replace(/\n/g,'\r\n')+'\r\n');P_()}
  else if(ch==='\x7f'){if(buf){buf=buf.slice(0,-1);term.write('\b \b')}}else if(ch==='\x03'||ch==='\x1a'){term.write('^Z\r\n');buf='';if(s.mode!=='exec'){s.mode='exec';s.ctx=null}P_()}
  else if(ch==='\t'){const parts=buf.split(' '),last=parts.pop();if(!last)continue;const m=SPX.filter(k=>k.toLowerCase().startsWith(last.toLowerCase()));if(m.length===1){const add=m[0].slice(last.length)+' ';buf+=add;term.write(add)}else if(m.length>1){term.write('\r\n'+m.join('  ')+'\r\n');P_();term.write(buf)}}
  else if(ch==='?'){term.write('?\r\n'+labHelp(s).replace(/\n/g,'\r\n')+'\r\n');P_();term.write(buf)}else if(ch>=' '){buf+=ch;term.write(ch)}}};
 term.onData(d=>{if(d==='\x1b[A'||d==='\x1b[B'){if(!s.hist.length)return;hi=Math.max(0,Math.min(s.hist.length,hi+(d==='\x1b[A'?-1:1)));term.write('\b \b'.repeat(buf.length));buf=s.hist[hi]||'';term.write(buf);return}s.input(d)});
 term.write(labBanner(s));s.state='open';if(!s.float)renderTabs();P_()}
