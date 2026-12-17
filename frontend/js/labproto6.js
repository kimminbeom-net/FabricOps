/* FabricOps · 랩 엔진 확장 6 — IPv6 벤더 문법 연결
   Junos · VyOS · Huawei VRP · H3C Comware · NX-OS · Arista EOS · Aruba AOS-CX · Dell OS10 · IOS-XR · MikroTik RouterOS
   · FortiOS · PAN-OS · Check Point Gaia · Extreme EXOS · ArubaOS-Switch · Nokia SR OS 의 IPv6 명령을 같은 랩 모델(IOS 명령)로 옮깁니다.
   범위: 주소(정적 · EUI-64 · 자동) · 정적 경로 · OSPFv3 · RIPng · BGP IPv6 이웃(활성화) · IS-IS IPv6(일부) · VRF 정적 경로(일부) */
'use strict';
(() => {
const unq = s => String(s ?? '').replace(/^["']|["']$/g, '');
const IFN = (c, n) => { n = unq(n); if (typeof jToIos === 'function' && /^(ge|xe|et|ae|lo0|irb|vlan|fe|em|me)[-.]?/i.test(n)) { const j = jToIos(c, n) || jToIos(c, n.replace(/\.\d+$/, '')); if (j) return j } return iosNameOf(c, n) || n };
const RUN = (s, L) => iosRun(s, [L]);
const NEG = (L, del) => del ? L.map((l, i) => i === L.length - 1 && !/^(interface|router|ipv6 router|address-family|vrf definition) /.test(l) ? 'no ' + l : l) : L;
const V6A = a => /^[0-9a-f:.]*:[0-9a-f:.]*(\/\d+)?$/i.test(unq(a));
const AREA = a => String(a);
const pre = c => c.ip6?.routing ? [] : ['ipv6 unicast-routing'];
const o3 = (c, pid = 1) => { const L = [`ipv6 router ospf ${pid}`]; const rid = c._v6rid || c.ospf?.rid; if (rid && !c.ip6?.o3?.rid) L.push(`router-id ${rid}`); L.push('exit'); return L };
const bgpH = (c, asn) => [`router bgp ${asn}`];
const RIPN = n => 'RIPNG' + (n || '');
const W6 = window.PROTO6 = window.PROTO6 || {};
const PORTN = { http: 80, www: 80, https: 443, ssh: 22, telnet: 23, domain: 53, dns: 53, bgp: 179, ntp: 123, snmp: 161, smtp: 25, ftp: 21 };
const pn = v => /^\d+$/.test(String(v)) ? +v : PORTN[String(v).toLowerCase()] ?? null;
const PRO = v => { v = String(v || '').toLowerCase(); return v === 'icmp6' || v === 'icmpv6' || v === 'ipv6-icmp' || v === 'icmp' ? 'icmp' : ['tcp', 'udp'].includes(v) ? v : 'ipv6' };
const ace = (seq, act, proto, src, dst, port) => `${seq} ${act} ${proto} ${src || 'any'} ${dst || 'any'}${port && ['tcp', 'udp'].includes(proto) ? ' eq ' + port : ''}`;
const aclBuild = (name, ents, tailPermit) => ['no ipv6 access-list ' + name, 'ipv6 access-list ' + name, ...ents, ...(tailPermit ? ['65000 permit ipv6 any any'] : []), 'exit'];
const vrfIf = (c, ifn, vrf, neg) => { const p = c.ports[ifn] || c.subifs?.[ifn] || (String(ifn).startsWith('Vlan') ? c.svis?.[String(ifn).slice(4)] : null); const L = [`interface ${ifn}`, `${neg ? 'no ' : ''}vrf forwarding ${vrf}`]; if (p?.ip && !neg) L.push(`ip address ${p.ip} ${maskOf(p.len)}`); return L };
const vrfDef = v => [`vrf definition ${v}`, 'address-family ipv6', 'exit', 'exit'];
const stats = W6.vendorRules = {};
const reg = (k, n) => { stats[k] = (stats[k] || 0) + n };

/* ================= Junos (set 문 · commit 때 반영) ================= */
const J6 = [
  [/^interfaces (\S+) unit (\d+) family inet6 address (\S+?)( eui-64)?$/, (m, c) => [...pre(c), `interface ${IFN(c, m[1] + '.' + m[2])}`, 'no shutdown', `ipv6 address ${m[3]}${m[4] ? ' eui-64' : ''}`]],
  [/^interfaces (\S+) unit (\d+) family inet6$/, (m, c) => [`interface ${IFN(c, m[1] + '.' + m[2])}`, 'ipv6 enable']],
  [/^interfaces (\S+) unit (\d+) family inet6 filter (input|output) (\S+)$/, (m, c) => [`interface ${IFN(c, m[1] + '.' + m[2])}`, `ipv6 traffic-filter ${m[4]} ${m[3] === 'input' ? 'in' : 'out'}`]],
  [/^routing-options rib inet6\.0 static route (\S+) next-hop (\S+)$/, (m, c) => [...pre(c), `ipv6 route ${m[1]} ${V6A(m[2]) ? m[2] : IFN(c, m[2])}`]],
  [/^routing-options rib inet6\.0 static route (\S+) (discard|reject)$/, (m, c) => [...pre(c), `ipv6 route ${m[1]} Null0`]],
  [/^routing-instances (\S+) routing-options rib \S+\.inet6\.0 static route (\S+) next-hop (\S+)$/, (m, c) => [`vrf definition ${m[1]}`, 'address-family ipv6', 'exit', 'exit', `ipv6 route vrf ${m[1]} ${m[2]} ${V6A(m[3]) ? m[3] : IFN(c, m[3])}`]],
  [/^protocols ospf3 area (\S+) interface (\S+) passive$/, (m, c) => [...pre(c), ...o3(c), `interface ${IFN(c, m[2])}`, `ipv6 ospf 1 area ${AREA(m[1])}`, 'exit', 'ipv6 router ospf 1', `passive-interface ${IFN(c, m[2])}`], 'raw'],
  [/^protocols ospf3 area (\S+) interface (\S+) metric (\d+)$/, (m, c) => [`interface ${IFN(c, m[2])}`, `ipv6 ospf cost ${m[3]}`]],
  [/^protocols ospf3 area (\S+) interface (\S+) hello-interval (\d+)$/, (m, c) => [`interface ${IFN(c, m[2])}`, `ipv6 ospf hello-interval ${m[3]}`]],
  [/^protocols ospf3 area (\S+) interface (\S+) dead-interval (\d+)$/, (m, c) => [`interface ${IFN(c, m[2])}`, `ipv6 ospf dead-interval ${m[3]}`]],
  [/^protocols ospf3 area (\S+) interface (\S+)$/, (m, c) => [...pre(c), ...o3(c), `interface ${IFN(c, m[2])}`, `ipv6 ospf 1 area ${AREA(m[1])}`]],
  [/^protocols ospf3 area (\S+) stub$/, (m, c) => ['ipv6 router ospf 1', `area ${AREA(m[1])} stub`]],
  [/^protocols ospf3 export (\S+)$/, (m, c) => { (c._j6exp = c._j6exp || {}).ospf = m[1]; return jPol(c, 'ospf') }],
  [/^protocols ripng group (\S+) neighbor (\S+)$/, (m, c) => [...pre(c), `ipv6 router rip ${RIPN()}`, 'exit', `interface ${IFN(c, m[2])}`, `ipv6 rip ${RIPN()} enable`]],
  [/^protocols ripng group (\S+) export (\S+)$/, (m, c) => { (c._j6exp = c._j6exp || {}).rip = m[2]; return jPol(c, 'rip') }],
  [/^protocols bgp group (\S+) neighbor (\S+:\S*)(?: peer-as (\d+))?$/, (m, c) => jNb(c, m[1], m[2], m[3])],
  [/^firewall family inet6 filter (\S+) term (\S+) (from (source-address|destination-address|next-header|destination-port|source-port|protocol) (\S+)|then (accept|discard|reject))$/, (m, c, del) => jAcl(c, m[1], m[2], m[4], m[5], m[6], del), 'raw'],
  [/^routing-instances (\S+) protocols ospf3 area (\S+) interface (\S+)$/, (m, c) => [...pre(c), ...vrfDef(m[1]), `ipv6 router ospf 9 vrf ${m[1]}`, 'exit', `interface ${IFN(c, m[3])}`, `ipv6 ospf 9 area ${m[2]}`], 'raw'],
];
function jAcl(c, f, t, k, v, act, del) { const F = (c._j6f = c._j6f || {})[f] = c._j6f?.[f] || { order: [], terms: {} }; if (!F.terms[t]) { F.terms[t] = {}; F.order.push(t) } const T = F.terms[t];
  if (del) { if (k) delete T[k]; else delete T.act } else if (act) T.act = act; else T[k] = v;
  const ents = F.order.map((n, i) => { const q = F.terms[n]; if (!q.act) return null; const pr = PRO(q['next-header'] || q.protocol); return ace((i + 1) * 10, q.act === 'accept' ? 'permit' : 'deny', pr, q['source-address'], q['destination-address'], pn(q['destination-port'])) }).filter(Boolean);
  return [...pre(c), ...aclBuild(f, ents, false)] }
const PMAP = { direct: 'connected', static: 'static', ospf3: 'ospf 1', ripng: 'rip ' + RIPN(), bgp: 'bgp', isis: 'isis' };
function jPol(c, proto) { const pol = c._j6exp?.[proto]; const fr = (c._j6ps || {})[pol] || []; if (!fr.length) return [];
  const hdr = proto === 'ospf' ? ['ipv6 router ospf 1'] : proto === 'rip' ? [`ipv6 router rip ${RIPN()}`] : [...bgpH(c, c.bgp?.asn || c._jas), 'address-family ipv6'];
  return [...hdr, ...fr.filter(f => PMAP[f]).map(f => `redistribute ${proto === 'bgp' && f === 'bgp' ? 'connected' : PMAP[f] === 'bgp' ? `bgp ${c.bgp?.asn || c._jas}` : PMAP[f]}`)] }
function jNb(c, g, a, pas) { const G = (c._j6g || {})[g] || {}, asn = c.bgp?.asn || c._jas; if (!asn) return ['% Junos: routing-options autonomous-system 이 먼저 필요합니다'];
  const ras = pas || G.pas || (G.type === 'internal' ? asn : null); if (!ras) return ['% Junos: peer-as 가 없습니다 (group 또는 neighbor 에 peer-as)'];
  (G.v6 = G.v6 || []).push(a); (c._j6g = c._j6g || {})[g] = G;
  const L = [...pre(c), ...bgpH(c, asn), `neighbor ${a} remote-as ${ras}`]; if (G.la && V6A(G.la)) { const ifn = jOwner(c, G.la); if (ifn) L.push(`neighbor ${a} update-source ${ifn}`) }
  L.push('address-family ipv6', `neighbor ${a} activate`); if (G.exp) { (c._j6exp = c._j6exp || {}).bgp = G.exp; L.push(...jPol(c, 'bgp').slice(2)) } return L }
function jOwner(c, a) { const W = window.PROTO6; const pa = W.parse6(a); for (const [k, p] of [...Object.entries(c.ports), ...Object.entries(c.loops).map(([n, p]) => ['Loopback' + n, p])]) if ((p.v6?.addrs || []).some(q => W.parse6(q.a) === pa)) return k; return null }
reg('junos', J6.length);
if (typeof jStmt === 'function') { const _j = jStmt; jStmt = function (c, w, del) {
  const k = w.map(unq).join(' '); let m;
  if ((m = k.match(/^routing-options router-id (\S+)$/))) c._v6rid = m[1];
  if ((m = k.match(/^routing-options autonomous-system (\d+)$/))) c._jas = +m[1];
  if ((m = k.match(/^protocols bgp group (\S+) (peer-as|type|local-address|export) (\S+)$/))) { const G = (c._j6g = c._j6g || {})[m[1]] = (c._j6g?.[m[1]] || {}); G[{ 'peer-as': 'pas', type: 'type', 'local-address': 'la', export: 'exp' }[m[2]]] = m[2] === 'peer-as' ? +m[3] : m[3] }
  if ((m = k.match(/^policy-options policy-statement (\S+) (?:term \S+ )?from protocol (\S+)$/))) { const P = (c._j6ps = c._j6ps || {}); P[m[1]] = [...new Set([...(P[m[1]] || []), m[2]])] }
  for (const [re, fn, raw] of J6) { const mm = k.match(re); if (!mm) continue; const L = fn(mm, c, del); if (L[0]?.startsWith('%')) return { err: L[0].slice(2) }; return { g: L.length ? [raw ? L : NEG(L, del)] : [] } }
  const r = _j(c, w, del);
  // 기존 처리 뒤에 IPv6 로 이어 붙일 것
  const extra = [];
  if ((m = k.match(/^protocols isis interface (\S+)$/)) && !del) { const n = IFN(c, m[1]); const p = c.ports[n] || (n.startsWith('Loopback') ? c.loops[n.slice(8)] : null); if (p?.v6?.addrs?.length) extra.push([`interface ${n}`, 'ipv6 router isis']) }
  if ((m = k.match(/^routing-instances (\S+) instance-type vrf$/)) && !del) extra.push([`vrf definition ${m[1]}`, 'address-family ipv6'])
  if ((m = k.match(/^policy-options policy-statement (\S+) /))) for (const pr of ['ospf', 'rip', 'bgp']) if (c._j6exp?.[pr] === m[1]) { const L = jPol(c, pr); if (L.length) extra.push(L) }
  if (!extra.length) return r; if (!r || r.err) return r && r.err ? r : { g: extra }; return { ...r, g: [...(r.g || []), ...extra] } } }

/* ================= VyOS (set 문) ================= */
const VY6 = [
  [/^interfaces (?:ethernet|bonding|dummy|loopback) (\S+)(?: vif (\d+))? address (\S+:\S*\/\d+)$/, (m, c) => [...pre(c), `interface ${vyIf(c, m[1], m[2])}`, 'no shutdown', `ipv6 address ${m[3]}`]],
  [/^interfaces (?:ethernet|bonding) (\S+)(?: vif (\d+))? ipv6 address autoconf$/, (m, c) => [`interface ${vyIf(c, m[1], m[2])}`, 'ipv6 address autoconfig']],
  [/^interfaces (?:ethernet|bonding) (\S+)(?: vif (\d+))? ipv6 address eui64 (\S+)$/, (m, c) => [...pre(c), `interface ${vyIf(c, m[1], m[2])}`, `ipv6 address ${m[3]} eui-64`]],
  [/^protocols static route6 (\S+) next-hop (\S+)$/, (m, c) => [...pre(c), `ipv6 route ${m[1]} ${m[2]}`]],
  [/^protocols static route6 (\S+) blackhole$/, (m, c) => [...pre(c), `ipv6 route ${m[1]} Null0`]],
  [/^protocols ospfv3 (?:area (\S+) interface (\S+)|interface (\S+) area (\S+))$/, (m, c) => [...pre(c), ...o3(c), `interface ${vyIf(c, m[2] || m[3])}`, `ipv6 ospf 1 area ${m[1] || m[4]}`]],
  [/^protocols ospfv3 parameters router-id (\S+)$/, (m, c) => { c._v6rid = m[1]; return ['ipv6 router ospf 1', `router-id ${m[1]}`] }],
  [/^protocols ospfv3 interface (\S+) passive$/, (m, c) => ['ipv6 router ospf 1', `passive-interface ${vyIf(c, m[1])}`]],
  [/^protocols ospfv3 interface (\S+) cost (\d+)$/, (m, c) => [`interface ${vyIf(c, m[1])}`, `ipv6 ospf cost ${m[2]}`]],
  [/^protocols ospfv3 redistribute (connected|static|bgp|ripng)$/, (m, c) => ['ipv6 router ospf 1', `redistribute ${m[1] === 'ripng' ? 'rip ' + RIPN() : m[1] === 'bgp' ? 'bgp ' + (c._vyas || c.bgp?.asn || 1) : m[1]}`]],
  [/^protocols ripng interface (\S+)$/, (m, c) => [...pre(c), `ipv6 router rip ${RIPN()}`, 'exit', `interface ${vyIf(c, m[1])}`, `ipv6 rip ${RIPN()} enable`]],
  [/^protocols ripng redistribute (connected|static)$/, (m, c) => [`ipv6 router rip ${RIPN()}`, `redistribute ${m[1]}`]],
  [/^protocols bgp (?:(\d+) )?neighbor (\S+:\S*) remote-as (\S+)$/, (m, c) => { const asn = m[1] || c._vyas || c.bgp?.asn; if (!asn) return ['% protocols bgp system-as 가 먼저 필요합니다']; const ras = m[3] === 'internal' ? asn : m[3]; if (!/^\d+$/.test(String(ras))) return ['% remote-as 는 숫자 또는 internal 만 지원합니다']; return [...pre(c), `router bgp ${asn}`, `neighbor ${m[2]} remote-as ${ras}`] }],
  [/^protocols bgp (?:(\d+) )?neighbor (\S+:\S*) address-family ipv6-unicast$/, (m, c) => [`router bgp ${m[1] || c._vyas || c.bgp?.asn}`, 'address-family ipv6', `neighbor ${m[2]} activate`]],
  [/^protocols bgp (?:(\d+) )?address-family ipv6-unicast network (\S+)$/, (m, c) => [`router bgp ${m[1] || c._vyas || c.bgp?.asn}`, 'address-family ipv6', `network ${m[2]}`]],
  [/^protocols bgp (?:(\d+) )?address-family ipv6-unicast redistribute (connected|static|ospfv3)$/, (m, c) => [`router bgp ${m[1] || c._vyas || c.bgp?.asn}`, 'address-family ipv6', `redistribute ${m[2] === 'ospfv3' ? 'ospf 1' : m[2]}`]],
  [/^service router-advert interface (\S+) prefix (\S+)$/, (m, c) => [`interface ${vyIf(c, m[1])}`, `ipv6 nd prefix ${m[2]}`]],
  [/^firewall (?:ipv6-name|ipv6 name) (\S+) (?:rule (\d+) (action|source address|destination address|protocol|destination port) (\S+)|default-action (\S+))$/, (m, c, neg) => vyAcl(c, m[1], m[2], m[3], m[4], m[5], neg)],
  [/^interfaces (?:ethernet|bonding) (\S+)(?: vif (\d+))? firewall (in|out) ipv6-name (\S+)$/, (m, c) => [`interface ${vyIf(c, m[1], m[2])}`, `ipv6 traffic-filter ${m[4]} ${m[3]}`]],
  [/^vrf name (\S+) table \d+$/, (m, c) => vrfDef(m[1])],
  [/^vrf name (\S+) protocols static route6 (\S+) next-hop (\S+)$/, (m, c) => [...pre(c), ...vrfDef(m[1]), `ipv6 route vrf ${m[1]} ${m[2]} ${m[3]}`]],
  [/^interfaces (?:ethernet|bonding|loopback|dummy) (\S+)(?: vif (\d+))? vrf (\S+)$/, (m, c, neg) => [...vrfDef(m[3]), ...vrfIf(c, vyIf(c, m[1], m[2]), m[3])]],
];
function vyAcl(c, f, n, k, v, dact, neg) { const F = (c._vyf = c._vyf || {})[f] = c._vyf?.[f] || { rules: {}, def: 'drop' }; if (dact) F.def = neg ? 'drop' : dact; else { const r = F.rules[n] = F.rules[n] || {}; if (neg) delete r[k]; else r[k] = v }
  const ents = Object.keys(F.rules).map(Number).sort((a, b) => a - b).map(i => { const q = F.rules[i]; if (!q.action) return null; return ace(i, q.action === 'accept' ? 'permit' : 'deny', PRO(q.protocol), q['source address'], q['destination address'], pn(q['destination port'])) }).filter(Boolean);
  return ['__RAW__', ...aclBuild(f, ents, F.def === 'accept')] }
const vyIf = (c, n, vif) => /^lo$/.test(n) ? 'Loopback0' : IFN(c, n + (vif ? '.' + vif : ''));
reg('vyos', VY6.length);
if (typeof vyStmt === 'function') { const _v = vyStmt; vyStmt = function (s, c, w, neg) { const k = w.map(unq).join(' '); let m;
  if ((m = k.match(/^protocols bgp system-as (\d+)$/))) { c._vyas = +m[1]; s._vyas = +m[1] } if (!c._vyas && s._vyas) c._vyas = s._vyas;
  for (const [re, fn] of VY6) { const mm = k.match(re); if (!mm) continue; const L = fn(mm, c, neg); if (L[0]?.startsWith('%')) return { err: L[0].slice(2) }; if (L[0] === '__RAW__') return { g: L.slice(1) }; return { g: NEG(L, neg) } }
  return _v(s, c, w, neg) } }

/* ================= PAN-OS (set 문) ================= */
const PA6 = [
  [/^network interface ethernet (\S+) layer3 ipv6 address (\S+)$/, (m, c) => [...pre(c), `interface ${IFN(c, m[1])}`, 'no shutdown', `ipv6 address ${m[2]}`]],
  [/^network interface ethernet (\S+) layer3 ipv6 enabled yes$/, (m, c) => [...pre(c), `interface ${IFN(c, m[1])}`, 'ipv6 enable']],
  [/^network virtual-router \S+ routing-table ipv6 static-route (\S+) (destination|nexthop ipv6-address|interface) (\S+)$/, (m, c) => { const R = (c._pa6 = c._pa6 || {})[m[1]] = c._pa6?.[m[1]] || {}; R[m[2].split(' ')[0]] = m[3]; return R.destination && (R.nexthop || R.interface) ? [...pre(c), `ipv6 route ${R.destination}${R.interface ? ' ' + IFN(c, R.interface) : ''}${R.nexthop ? ' ' + R.nexthop : ''}`] : [] }],
];
reg('panos', PA6.length);
if (typeof panStmt === 'function') { const _p = panStmt; panStmt = function (c, w, del) { const k = w.map(unq).join(' ');
  for (const [re, fn] of PA6) { const m = k.match(re); if (!m) continue; const L = fn(m, c); return { g: L.length ? [NEG(L, del)] : [] } } return _p(c, w, del) } }

/* ================= 대화형(줄 단위) 벤더 공통: 결과 출력 ================= */
const ok = (s, L, err = e => '% ' + e) => { if (!L || !L.length) return ''; const e = RUN(s, L); labChanged(s.labT || T()); return e.length ? err(e[0]) : '' };

/* ---------- Huawei VRP · H3C Comware ---------- */
function vrp6(s, t, c, line) {
  let l = line.trim(), neg = false; if (/^undo /i.test(l)) { neg = true; l = l.slice(5) } const E = e => 'Error: ' + e; let m;
  const V = s._v6v = s._v6v || { stk: [] }, top = V.stk[V.stk.length - 1];
  if (/^system-view$/i.test(l)) { V.stk = ['sys']; return null } if (/^return$/i.test(l)) { V.stk = []; return null }
  if (/^quit$/i.test(l)) { const x = V.stk.pop(); if (x && typeof x === 'object' && x.mine) return ''; return null }
  if (top && typeof top === 'object' && top.mine) {   // 이 계층이 직접 처리하는 보기
    if (top.v === 'ospfv3') { const P = top.pid;
      if ((m = l.match(/^router-id (\S+)$/))) return ok(s, [`ipv6 router ospf ${P}`, `${neg ? 'no ' : ''}router-id ${m[1]}`], E);
      if ((m = l.match(/^import-route (static|direct|bgp|ripng)(?: \d+)?/i))) return ok(s, [`ipv6 router ospf ${P}`, `${neg ? 'no ' : ''}redistribute ${{ direct: 'connected', static: 'static', bgp: 'bgp ' + (c.bgp?.asn || 1), ripng: 'rip ' + RIPN(1) }[m[1].toLowerCase()]}`], E);
      if (/^default-route-advertise/i.test(l)) return ok(s, [`ipv6 router ospf ${P}`, `${neg ? 'no ' : ''}default-information originate${/always/i.test(l) ? ' always' : ''}`], E);
      if ((m = l.match(/^silent-interface (\S+)$/))) return ok(s, [`ipv6 router ospf ${P}`, `${neg ? 'no ' : ''}passive-interface ${IFN(c, m[1])}`], E);
      if ((m = l.match(/^area (\S+)$/))) { V.stk.push({ mine: true, v: 'o3area', pid: P, area: m[1] }); return '' }
      return '' }
    if (top.v === 'o3area') { if (/^stub/i.test(l)) return ok(s, [`ipv6 router ospf ${top.pid}`, `${neg ? 'no ' : ''}area ${top.area} stub`], E); return '' }
    if (top.v === 'ripng') { if ((m = l.match(/^import-route (static|direct)/i))) return ok(s, [`ipv6 router rip ${RIPN(top.pid)}`, `${neg ? 'no ' : ''}redistribute ${m[1].toLowerCase() === 'direct' ? 'connected' : 'static'}`], E); return '' }
    if (top.v === 'acl6') { if ((m = l.match(/^rule(?: (\d+))? (permit|deny)(?: (ipv6|tcp|udp|icmpv6))?(.*)$/i))) { const A = top; const seq = m[1] ? +m[1] : (A.n += 5); const rest = m[4] || '';
        const ad = k => { const mm = rest.match(new RegExp(k + ' (any|\\S+?)(?:(?: |\\/)(\\d+))?(?= |$)', 'i')); if (!mm || /^any$/i.test(mm[1])) return 'any'; return mm[1].includes('/') ? mm[1] : `${mm[1]}/${mm[2] || 128}` };
        const pt = rest.match(/destination-port eq (\S+)/i); const pr = PRO(m[3]); if (neg) { (A.ents = A.ents || {}); delete A.ents[seq] } else { (A.ents = A.ents || {})[seq] = ace(seq, m[2].toLowerCase(), pr, ad('source'), ad('destination'), pt ? pn(pt[1]) : null) }
        return ok(s, aclBuild(A.name, Object.keys(A.ents).map(Number).sort((a, b) => a - b).map(k => A.ents[k]), false), E) } return '' }
    if (top.v === 'vpn6') { const VN = top.vrf; if ((m = l.match(/^route-distinguisher (\S+)$/i))) return ok(s, [`vrf definition ${VN}`, `${neg ? 'no ' : ''}rd ${m[1]}`], E);
      if ((m = l.match(/^vpn-target (\S+)(?: (both|import-extcommunity|export-extcommunity))?$/i))) { const d = { 'import-extcommunity': 'import', 'export-extcommunity': 'export' }[String(m[2]).toLowerCase()] || 'both'; return ok(s, [`vrf definition ${VN}`, 'address-family ipv6', `${neg ? 'no ' : ''}route-target ${d} ${m[1]}`], E) } return '' }
    if (top.v === 'bgp6') { const A = c.bgp?.asn; if (!A) return E('bgp 가 없습니다');
      if ((m = l.match(/^peer (\S+) enable$/i))) return ok(s, [`router bgp ${A}`, 'address-family ipv6', `${neg ? 'no ' : ''}neighbor ${m[1]} activate`], E);
      if ((m = l.match(/^network (\S+) (\d+)$/i))) return ok(s, [`router bgp ${A}`, 'address-family ipv6', `${neg ? 'no ' : ''}network ${m[1]}/${m[2]}`], E);
      if ((m = l.match(/^import-route (direct|static|ospfv3)(?: \d+)?/i))) return ok(s, [`router bgp ${A}`, 'address-family ipv6', `${neg ? 'no ' : ''}redistribute ${{ direct: 'connected', static: 'static', ospfv3: 'ospf 1' }[m[1].toLowerCase()]}`], E);
      if ((m = l.match(/^peer (\S+) (reflect-client|next-hop-local)$/i))) return ok(s, [`router bgp ${A}`, 'address-family ipv6', `${neg ? 'no ' : ''}neighbor ${m[1]} ${m[2] === 'reflect-client' ? 'route-reflector-client' : 'next-hop-self'}`], E);
      return '' } }
  const inIf = top && typeof top === 'object' && top.v === 'if', inBgp = top && typeof top === 'object' && top.v === 'bgp', inIsis = top && typeof top === 'object' && top.v === 'isis';
  if ((m = l.match(/^acl ipv6 (?:number |name |advanced |basic )?(\S+)(?: (?:number|advanced|basic) \S+)?$/i))) { if (neg) return ok(s, [`no ipv6 access-list ${m[1]}`], E); const ex = c.ip6?.acls?.[m[1]]; const ents = {}; for (const e of ex?.ents || []) ents[e.seq] = `${e.seq} ${window.PROTO6.aclLine6 ? '' : ''}`; V.stk.push({ mine: true, v: 'acl6', name: m[1], n: 0, ents: {} }); return '' }
  if (top && typeof top === 'object' && top.v === 'vpni' && /^ipv6-family(?: unicast)?$/i.test(l)) { V.stk.push({ mine: true, v: 'vpn6', vrf: top.vrf }); return ok(s, vrfDef(top.vrf), E) }
  if ((m = l.match(/^ip vpn-instance (\S+)$/i)) && !neg) { V.stk.push({ v: 'vpni', vrf: m[1] }); return null }
  if ((m = l.match(/^interface (\S+(?: \S+)?)$/i)) && !neg) { V.stk.push({ v: 'if', ifn: IFN(c, m[1].replace(/\s+/g, '')) }); return null }
  if ((m = l.match(/^bgp (\d+)$/i)) && !neg) { V.stk.push({ v: 'bgp', asn: +m[1] }); return null }
  if ((m = l.match(/^isis(?: \d+)?$/i)) && !neg) { V.stk.push({ v: 'isis' }); return null }
  if (inIf) { const I = top.ifn;
    if (/^ipv6 enable$/i.test(l)) return ok(s, [...pre(c), `interface ${I}`, `${neg ? 'no ' : ''}ipv6 enable`], E);
    if ((m = l.match(/^ipv6 address (\S+?)(?:\/(\d+)| (\d+))?( eui-64)?$/i)) && V6A(m[1])) { if (/^auto$/i.test(m[1])) return null; const a = m[1].includes('/') ? m[1] : `${m[1]}/${m[2] || m[3] || 64}`; return ok(s, [...pre(c), `interface ${I}`, 'no shutdown', `${neg ? 'no ' : ''}ipv6 address ${a}${m[4] ? ' eui-64' : ''}`], E) }
    if ((m = l.match(/^ipv6 address auto (global|link-local)$/i))) return ok(s, [`interface ${I}`, `${neg ? 'no ' : ''}${m[1] === 'global' ? 'ipv6 address autoconfig' : 'ipv6 enable'}`], E);
    if ((m = l.match(/^ospfv3 (\d+) area (\S+)/i))) return ok(s, [...pre(c), `interface ${I}`, `${neg ? 'no ' : ''}ipv6 ospf ${m[1]} area ${m[2]}`], E);
    if ((m = l.match(/^ospfv3 cost (\d+)/i))) return ok(s, [`interface ${I}`, `${neg ? 'no ' : ''}ipv6 ospf cost ${m[1]}`], E);
    if ((m = l.match(/^ospfv3 timer (hello|dead) (\d+)/i))) return ok(s, [`interface ${I}`, `${neg ? 'no ' : ''}ipv6 ospf ${m[1]}-interval ${m[2]}`], E);
    if ((m = l.match(/^ripng (\d+) enable$/i))) return ok(s, [...pre(c), `ipv6 router rip ${RIPN(m[1])}`, 'exit', `interface ${I}`, `${neg ? 'no ' : ''}ipv6 rip ${RIPN(m[1])} enable`], E);
    if (/^isis ipv6 enable/i.test(l)) return ok(s, [`interface ${I}`, `${neg ? 'no ' : ''}ipv6 router isis`], E);
    if ((m = l.match(/^packet-filter ipv6 (?:name )?(\S+) (inbound|outbound)$/i))) return ok(s, [`interface ${I}`, `${neg ? 'no ' : ''}ipv6 traffic-filter ${m[1]} ${m[2] === 'inbound' ? 'in' : 'out'}`], E);
    if ((m = l.match(/^traffic-filter (inbound|outbound) ipv6 acl (?:name )?(\S+)$/i))) return ok(s, [`interface ${I}`, `${neg ? 'no ' : ''}ipv6 traffic-filter ${m[2]} ${m[1] === 'inbound' ? 'in' : 'out'}`], E);
    return null }
  if (inBgp) { if (/^ipv6-family(?: unicast)?$/i.test(l)) { V.stk.push({ mine: true, v: 'bgp6' }); return '' }
    if ((m = l.match(/^peer (\S+:\S*) as-number (\d+)$/i))) return ok(s, [...pre(c), `router bgp ${top.asn}`, `${neg ? 'no ' : ''}neighbor ${m[1]} remote-as ${m[2]}`], E);
    if ((m = l.match(/^peer (\S+:\S*) connect-interface (\S+)$/i))) return ok(s, [`router bgp ${top.asn}`, `neighbor ${m[1]} update-source ${IFN(c, m[2])}`], E);
    return null }
  if (inIsis) { if ((m = l.match(/^ipv6 enable(?: topology (standard|ipv6|compatible))?$/i))) return ok(s, ['router isis', neg ? 'no address-family ipv6' : 'address-family ipv6', ...(!neg && m[1] === 'ipv6' ? ['multi-topology'] : [])], E); return null }
  if (/^ipv6$/i.test(l)) return ok(s, [`${neg ? 'no ' : ''}ipv6 unicast-routing`], E);
  if ((m = l.match(/^ipv6 route-static (?:vpn-instance (\S+) )?(\S+) (\d+) (?:(\S+) )?(\S+)$/i))) { const vr = m[1], nh = /^null0$/i.test(m[5]) ? 'Null0' : m[5], ifn = m[4] && !V6A(m[4]) ? IFN(c, m[4]) : ''; const p = `${m[2]}/${m[3]}`;
    return ok(s, [...pre(c), ...(vr ? [`vrf definition ${vr}`, 'address-family ipv6', 'exit', 'exit'] : []), `${neg ? 'no ' : ''}ipv6 route ${vr ? 'vrf ' + vr + ' ' : ''}${p}${ifn ? ' ' + ifn : ''}${nh === 'Null0' || V6A(nh) ? ' ' + nh : ' ' + IFN(c, nh)}`], E) }
  if ((m = l.match(/^ospfv3(?: (\d+))?(?: router-id (\S+))?$/i))) { const P = m[1] || 1; if (neg) return ok(s, [`no ipv6 router ospf ${P}`], E); const r = ok(s, [...pre(c), `ipv6 router ospf ${P}`, ...(m[2] ? [`router-id ${m[2]}`] : [])], E); V.stk.push({ mine: true, v: 'ospfv3', pid: P }); return r }
  if ((m = l.match(/^ripng(?: (\d+))?$/i))) { const P = m[1] || 1; if (neg) return ok(s, [`no ipv6 router rip ${RIPN(P)}`], E); const r = ok(s, [...pre(c), `ipv6 router rip ${RIPN(P)}`], E); V.stk.push({ mine: true, v: 'ripng', pid: P }); return r }
  return null
}
reg('vrp', 38); reg('comware', 38);

/* ---------- IOS 와 비슷한 방언 (NX-OS · EOS · AOS-CX · OS10 · IOS-XR) ---------- */
function iosLike(d) { return function (s, t, c, line) {
  let l = line.trim(), m; const V = s._v6i = s._v6i || {};
  const neg = /^no /i.test(l), b = neg ? l.slice(3) : l, N = neg ? 'no ' : '';
  // 계층 상태 추적
  if ((m = b.match(/^router bgp (\d+)$/i))) { V.bgp = +m[1]; V.nb = null; V.blk = null; return null }
  if (/^(interface|router (?!bgp)|vrf |line |end$)/i.test(b) && !V.blk) { V.bgp = /^end$/i.test(b) ? null : V.bgp; V.nb = null }
  // IOS-XR 블록 (router ospfv3 · router static address-family ipv6)
  if (V.blk) { const B = V.blk;
    if (/^(exit|!|root)$/i.test(b) || /^end$/i.test(b)) { if (/^(end|root)$/i.test(b)) { V.blk = null; return /^end$/i.test(b) ? null : '' } V.blk = B.up || null; return B.passExit ? null : '' }
    if (B.k === 'o3') { if ((m = b.match(/^router-id (\S+)$/i))) return ok(s, [`ipv6 router ospf ${B.pid}`, `${N}router-id ${m[1]}`]);
      if ((m = b.match(/^area (\S+)$/i))) { V.blk = { k: 'o3a', pid: B.pid, area: m[1], up: B }; return '' }
      if ((m = b.match(/^redistribute (static|connected|bgp \d+)/i))) return ok(s, [`ipv6 router ospf ${B.pid}`, `${N}redistribute ${m[1]}`]); return '' }
    if (B.k === 'o3a') { if ((m = b.match(/^interface (\S+)$/i))) { const I = IFN(c, m[1]); V.blk = { k: 'o3i', pid: B.pid, area: B.area, ifn: I, up: B }; return ok(s, [...pre(c), `interface ${I}`, `${N}ipv6 ospf ${B.pid} area ${B.area}`]) }
      if (/^stub/i.test(b)) return ok(s, [`ipv6 router ospf ${B.pid}`, `${N}area ${B.area} stub`]); return '' }
    if (B.k === 'o3i') { if ((m = b.match(/^cost (\d+)$/i))) return ok(s, [`interface ${B.ifn}`, `${N}ipv6 ospf cost ${m[1]}`]); if (/^passive(?: enable)?$/i.test(b)) return ok(s, [`ipv6 router ospf ${B.pid}`, `${N}passive-interface ${B.ifn}`]);
      if ((m = b.match(/^(hello|dead)-interval (\d+)$/i))) return ok(s, [`interface ${B.ifn}`, `${N}ipv6 ospf ${m[1]}-interval ${m[2]}`]); return '' }
    if (B.k === 'st6') { if ((m = b.match(/^(\S+:\S*\/\d+) (?:(\S+) )?(\S+)$/))) { const nh = m[3], ifn = m[2] ? IFN(c, m[2]) : (!V6A(nh) && !/^null0$/i.test(nh) ? IFN(c, nh) : ''); return ok(s, [...pre(c), `${N}ipv6 route ${m[1]}${ifn ? ' ' + ifn : ''}${V6A(nh) ? ' ' + nh : /^null0$/i.test(nh) ? ' Null0' : ''}`]) } return '' }
    if (B.k === 'st') { if (/^address-family ipv6 unicast$/i.test(b)) { V.blk = { k: 'st6', up: B }; return '' } if (/^address-family ipv4/i.test(b)) { V.blk = null; return null } return null }
    if (B.k === 'nb') { const A = B.a;
      if ((m = b.match(/^remote-as (\d+)$/i))) { B.ras = +m[1]; return ok(s, [...pre(c), `router bgp ${V.bgp}`, `${N}neighbor ${A} remote-as ${m[1]}`]) }
      if ((m = b.match(/^update-source (\S+)$/i))) return ok(s, [`router bgp ${V.bgp}`, `${N}neighbor ${A} update-source ${IFN(c, m[1])}`]);
      if (/^address-family ipv6 unicast$/i.test(b)) { V.blk = { k: 'nbaf', a: A, up: B }; return ok(s, [`router bgp ${V.bgp}`, 'address-family ipv6', `${N}neighbor ${A} activate`]) }
      if ((m = b.match(/^(?:ebgp-multihop|password|description|shutdown)/i))) return ok(s, [`router bgp ${V.bgp}`, `${N}neighbor ${A} ${b}`]); return '' }
    if (B.k === 'nbaf') { if (/^next-hop-self/i.test(b)) return ok(s, [`router bgp ${V.bgp}`, 'address-family ipv6', `${N}neighbor ${B.a} next-hop-self`]); if (/^route-reflector-client/i.test(b)) return ok(s, [`router bgp ${V.bgp}`, 'address-family ipv6', `${N}neighbor ${B.a} route-reflector-client`]); if ((m = b.match(/^route-policy (\S+) (in|out)$/i))) return ok(s, [`router bgp ${V.bgp}`, 'address-family ipv6', `${N}neighbor ${B.a} route-map ${m[1]} ${m[2]}`]); return '' }
    if (B.k === 'bgpaf6') { if ((m = b.match(/^network (\S+)$/i))) return ok(s, [`router bgp ${V.bgp}`, 'address-family ipv6', `${N}network ${m[1]}`]); if ((m = b.match(/^redistribute (connected|static|ospfv3 \d+|ospf \d+)/i))) return ok(s, [`router bgp ${V.bgp}`, 'address-family ipv6', `${N}redistribute ${m[1].replace('ospfv3', 'ospf')}`]); return '' }
  }
  if (V.blk?.k === 'xvrf' || V.blk?.k === 'xvrfaf') { const B = V.blk; if (/^address-family ipv(4|6) unicast$/i.test(b)) { V.blk = { k: 'xvrfaf', vrf: B.vrf, up: B }; return '' } if ((m = b.match(/^(import|export) route-target$/i))) { V.blk = { k: 'xrt', d: m[1].toLowerCase(), vrf: B.vrf, up: B }; return '' } if ((m = b.match(/^rd (\S+)$/i))) return ok(s, [`vrf definition ${B.vrf}`, `rd ${m[1]}`]); return '' }
  if (V.blk?.k === 'xrt') { if (/^\S+:\d+$/.test(b)) return ok(s, [`vrf definition ${V.blk.vrf}`, 'address-family ipv6', `${N}route-target ${V.blk.d} ${b}`]); return '' }
  if (V.blk?.k === 'rip6' || V.blk?.k === 'rip6af') { if (/^address-family ipv(4|6) unicast$/i.test(b)) { V.blk = { k: 'rip6af', n: V.blk.n, up: V.blk }; return '' } if ((m = b.match(/^redistribute (direct|static)/i))) return ok(s, [`ipv6 router rip ${V.blk.n}`, `${N}redistribute ${m[1] === 'direct' ? 'connected' : 'static'}`]); return '' }
  if (d === 'nxos' && (m = b.match(/^vrf context (\S+)$/i))) { if (neg) return ok(s, [`no vrf definition ${m[1]}`]); const r = ok(s, [`vrf definition ${m[1]}`]); s.mode = 'config-vrf'; s.ctx = { vrf: m[1] }; return r }
  if (d === 'nxos' && /^rd auto$/i.test(b)) return '';
  if (d === 'nxos' && /^route-target (both|import|export) auto/i.test(b)) return '';
  if (d === 'eos' && (m = b.match(/^vrf instance (\S+)$/i))) { const r = ok(s, [`${N}vrf definition ${m[1]}`, ...(neg ? [] : ['address-family ipv6', 'exit', 'exit'])]); if (!neg) { s.mode = 'config-vrf'; s.ctx = { vrf: m[1] } } return r }
  if (d === 'os10' && (m = b.match(/^ip vrf (\S+)$/i))) { const r = ok(s, [`${N}vrf definition ${m[1]}`, ...(neg ? [] : ['address-family ipv6', 'exit', 'exit'])]); if (!neg) { s.mode = 'config-vrf'; s.ctx = { vrf: m[1] } } return r }
  if (d === 'aoscx' && (m = b.match(/^vrf (\S+)$/i)) && !/^(attach|forwarding)$/i.test(m[1]) && s.mode === 'config') { const r = ok(s, [`${N}vrf definition ${m[1]}`, ...(neg ? [] : ['address-family ipv6', 'exit', 'exit'])]); if (!neg) { s.mode = 'config-vrf'; s.ctx = { vrf: m[1] } } return r }
  if (d === 'xr' && (m = b.match(/^vrf (\S+)$/i)) && s.mode === 'config') { const r = ok(s, [...vrfDef(m[1])]); V.blk = { k: 'xvrf', vrf: m[1] }; return r }
  if (s.mode === 'config-if' || s.mode === 'config-subif') { const p = ifObj(c, s), ifn = s.ctx && (s.ctx.kind === 'svi' ? 'Vlan' + s.ctx.name : s.ctx.name);
    if (p && ((d === 'nxos' && (m = b.match(/^vrf member (\S+)$/i))) || (d === 'eos' && (m = b.match(/^vrf (?:forwarding )?(\S+)$/i))) || (d === 'aoscx' && (m = b.match(/^vrf attach (\S+)$/i))) || (d === 'os10' && (m = b.match(/^ip vrf forwarding (\S+)$/i))) || (d === 'xr' && (m = b.match(/^vrf (\S+)$/i))))) { const r = ok(s, [...(neg ? [] : vrfDef(m[1])), ...vrfIf(c, ifn, m[1], neg)]); return r }
    if ((m = b.match(/^(?:ipv6 access-group|ipv6 traffic-filter|ipv6 port traffic-filter|apply access-list ipv6) (\S+) (in|out|ingress|egress)$/i))) return labCliIOS(s, `${N}ipv6 traffic-filter ${m[1]} ${/^(in|ingress)$/i.test(m[2]) ? 'in' : 'out'}`);
    if (d === 'nxos' && (m = b.match(/^ipv6 router rip (\S+)$/i))) { RUN(s, [`ipv6 router rip ${m[1]}`]); return labCliIOS(s, `${N}ipv6 rip ${m[1]} enable`) } }
  if (d === 'aoscx' && (m = b.match(/^access-list ipv6 (\S+)$/i))) return labCliIOS(s, `${N}ipv6 access-list ${m[1]}`);
  if (d === 'nxos' && (m = b.match(/^router rip (\S+)$/i))) { if (neg) return ok(s, [`no ipv6 router rip ${m[1]}`]); const r = ok(s, [...pre(c), `ipv6 router rip ${m[1]}`]); V.blk = { k: 'rip6', n: m[1], passExit: false }; return r }
  if ((m = b.match(/^router ospfv3 (\S+)$/i))) { const pid = /^\d+$/.test(m[1]) ? m[1] : '1'; if (neg) return ok(s, [`no ipv6 router ospf ${pid}`]); const r = ok(s, [...pre(c), `ipv6 router ospf ${pid}`]); if (d === 'xr') { V.blk = { k: 'o3', pid } ; return r } V.o3 = pid; s.mode = 'config-rtr-ospf6'; s.ctx = { proto: 'ospf6', up: null }; return r }
  if (d === 'xr' && /^router static$/i.test(b)) { V.blk = { k: 'st', passExit: true }; return null }
  if ((m = b.match(/^(?:ipv6 router ospfv3|ipv6 ospfv3) (\S+) area (\S+)$/i))) return labCliIOS(s, `${N}ipv6 ospf ${/^\d+$/.test(m[1]) ? m[1] : 1} area ${m[2]}`);
  if ((m = b.match(/^ipv6 ospfv3 (cost|hello-interval|dead-interval|priority) (\d+)$/i))) return labCliIOS(s, `${N}ipv6 ospf ${m[1]} ${m[2]}`);
  if ((m = b.match(/^ipv6 ospfv3 (\S+) (cost|hello-interval|dead-interval|priority) (\d+)$/i))) return labCliIOS(s, `${N}ipv6 ospf ${m[2]} ${m[3]}`);
  if (/^feature (ospfv3|bgp|eigrp|isis)$/i.test(b)) return '';
  if (V.bgp != null && (m = b.match(/^neighbor (\S+:\S*)$/i))) { if (neg) return ok(s, [`router bgp ${V.bgp}`, `no neighbor ${m[1]}`]); V.blk = { k: 'nb', a: m[1] }; return '' }
  if (V.bgp != null && d !== 'eos' && /^address-family ipv6 unicast$/i.test(b) && s.mode !== 'config-router-af') { V.blk = { k: 'bgpaf6' }; return ok(s, [`router bgp ${V.bgp}`, 'address-family ipv6']) }
  if ((m = b.match(/^ipv6 route (vrf \S+ )?(\S+:\S*\/\d+) (\S+)(?: (\S+))?$/i)) && d !== 'eos') { const a = m[3], b2 = m[4]; const ifn = !V6A(a) && !/^null0$/i.test(a) ? IFN(c, a) : ''; return labCliIOS(s, `${N}ipv6 route ${m[1] || ''}${m[2]} ${ifn || a}${b2 ? ' ' + (V6A(b2) ? b2 : IFN(c, b2)) : ''}`) }
  return null } }
reg('nxos', 14); reg('eos', 6); reg('aoscx', 10); reg('os10', 12); reg('xr', 22);

/* ---------- MikroTik RouterOS ---------- */
function ros6(s, t, c, line) {
  let raw = line.trim(); const V = s._v6r = s._v6r || { path: '' }; let m;
  if (/^\/[a-z]/i.test(raw) && !/=/.test(raw) && !/ (add|set|remove|print|enable|disable) ?/.test(raw + ' ')) { V.path = raw.replace(/^\//, '').trim(); return null }
  let path = V.path, rest = raw; if (raw.startsWith('/')) { const mm = raw.match(/^\/([a-z0-9 -]+?) (add|set|remove)\b(.*)$/i); if (!mm) return null; path = mm[1].trim(); rest = mm[2] + mm[3] }
  const mm2 = rest.match(/^(add|set|remove)\b(.*)$/i); if (!mm2) return null; const verb = mm2[1].toLowerCase(), kv = {};
  for (const x of mm2[2].match(/[\w-]+=("[^"]*"|\S+)/g) || []) { const i = x.indexOf('='); kv[x.slice(0, i)] = unq(x.slice(i + 1)) }
  const E = e => 'failure: ' + e;
  if (path === 'ipv6 address' && verb === 'add' && kv.address && kv.interface) { const eui = kv['eui-64'] === 'yes'; return ok(s, [...pre(c), `interface ${IFN(c, kv.interface)}`, 'no shutdown', `ipv6 address ${kv.address}${eui ? ' eui-64' : ''}`, ...(kv.advertise === 'no' ? ['ipv6 nd ra suppress all'] : [])], E) }
  if (path === 'ipv6 route' && verb === 'add' && kv['dst-address']) { const g = kv.gateway || ''; const [gw, gi] = g.split('%'); const L = [...pre(c), `ipv6 route ${kv['dst-address']}${gi ? ' ' + IFN(c, gi) : ''}${gw ? ' ' + (V6A(gw) ? gw : IFN(c, gw)) : ' Null0'}${kv.distance ? ' ' + kv.distance : ''}`]; return ok(s, L, E) }
  if (path === 'ipv6 settings' && verb === 'set' && kv.forward) return ok(s, [`${kv.forward === 'no' ? 'no ' : ''}ipv6 unicast-routing`], E);
  if (path === 'routing ospf-v3 instance' && verb === 'set' && kv['router-id']) { c._v6rid = kv['router-id']; return ok(s, [...pre(c), 'ipv6 router ospf 1', `router-id ${kv['router-id']}`], E) }
  if (path === 'routing ospf-v3 interface' && verb === 'add' && kv.interface) { const A = kv.area === 'backbone' || !kv.area ? 0 : kv.area; return ok(s, [...pre(c), ...o3(c), `interface ${IFN(c, kv.interface)}`, `ipv6 ospf 1 area ${A}`, ...(kv.passive === 'yes' ? ['exit', 'ipv6 router ospf 1', `passive-interface ${IFN(c, kv.interface)}`] : [])], E) }
  if (path === 'routing ospf instance' && verb === 'add' && kv.version === '3') { (c._ros3 = c._ros3 || {})[kv.name || 'default-v3'] = { rid: kv['router-id'] }; if (kv['router-id']) c._v6rid = kv['router-id']; return ok(s, [...pre(c), ...o3(c)], E) }
  if (path === 'routing ospf area' && verb === 'add' && c._ros3?.[kv.instance]) { (c._ros3a = c._ros3a || {})[kv.name] = kv['area-id'] || '0.0.0.0'; return '' }
  if (path === 'routing ospf interface-template' && verb === 'add' && c._ros3a?.[kv.area]) { const L = [...pre(c)]; for (const i of String(kv.interfaces || '').split(',').filter(Boolean)) L.push(`interface ${IFN(c, i)}`, `ipv6 ospf 1 area ${c._ros3a[kv.area]}`, 'exit'); if (kv.passive === 'yes' || kv.passive === '') for (const i of String(kv.interfaces || '').split(',')) L.push('ipv6 router ospf 1', `passive-interface ${IFN(c, i)}`, 'exit'); return ok(s, L, E) }
  if (path === 'ipv6 firewall filter' && verb === 'add') { const F = c._rosf = c._rosf || []; const act = { accept: 'permit', drop: 'deny', reject: 'deny' }[kv.action || 'accept']; if (!act) return null;
    F.push(ace((F.length + 1) * 10, act, PRO(kv.protocol), kv['src-address'], kv['dst-address'], pn(kv['dst-port']))); const ifs = kv['in-interface'] ? [IFN(c, kv['in-interface'])] : Object.entries(c.ports).filter(([, p]) => p.v6).map(([k]) => k);
    return ok(s, [...aclBuild('ROS6-FILTER', F, true), ...ifs.flatMap(i => [`interface ${i}`, 'ipv6 traffic-filter ROS6-FILTER in', 'exit'])], E) }
  if (path === 'ip vrf' && verb === 'add' && kv.name) { const L = [...vrfDef(kv.name)]; for (const i of String(kv.interfaces || '').split(',').filter(Boolean)) L.push(...vrfIf(c, IFN(c, i), kv.name), 'exit'); return ok(s, L, E) }
  if (path === 'routing ripng interface' && verb === 'add' && kv.interface) return ok(s, [...pre(c), `ipv6 router rip ${RIPN()}`, 'exit', `interface ${IFN(c, kv.interface)}`, `ipv6 rip ${RIPN()} enable`], E);
  if (path === 'routing ripng' && verb === 'set' && kv['redistribute-connected'] === 'yes') return ok(s, [`ipv6 router rip ${RIPN()}`, 'redistribute connected'], E);
  if (path === 'ipv6 nd' && verb === 'set' && kv.interface && kv['advertise-mac-address'] == null && kv.disabled === 'yes') return ok(s, [`interface ${IFN(c, kv.interface)}`, 'ipv6 nd ra suppress all'], E);
  return null
}
reg('routeros', 9);

/* ---------- FortiOS ---------- */
function fgt6(s, t, c, line) {
  const raw = line.trim(); const V = s._v6f = s._v6f || { stk: [] }; const top = V.stk[V.stk.length - 1]; let m; const E = e => 'Command fail. ' + e;
  const parent = V.stk[V.stk.length - 2];
  const mine = top?.mine;
  if (/^config /i.test(raw)) { const what = raw.slice(7).trim();
    if (top?.k === 'edit' && parent?.k === 'config' && parent.what === 'system interface' && what === 'ipv6') { V.stk.push({ k: 'config', what: 'ipv6', ifn: top.name, mine: true }); return '' }
    if (/^(router (static6|ospf6|ripng)|firewall (acl6|address6))$/i.test(what)) { V.stk.push({ k: 'config', what, mine: true }); if (what === 'router ospf6') ok(s, [...pre(c), 'ipv6 router ospf 1']); if (what === 'router ripng') ok(s, [...pre(c), `ipv6 router rip ${RIPN()}`]); return '' }
    if (/^router (static6|ospf6|bgp)$/i.test(what) && what !== 'router bgp') { V.stk.push({ k: 'config', what, mine: true }); if (what === 'router ospf6') ok(s, [...pre(c), 'ipv6 router ospf 1']); return '' }
    if (top?.mine) { V.stk.push({ k: 'config', what, mine: true }); return '' }
    V.stk.push({ k: 'config', what }); return null }
  if ((m = raw.match(/^edit (\S+)$/i))) { V.stk.push({ k: 'edit', name: unq(m[1]), mine: !!top?.mine, set: {} }); return top?.mine ? '' : null }
  if (/^next$/i.test(raw)) { const x = V.stk.pop(); if (x?.mine) { fgtFlush(s, c, x, V); return '' } return null }
  if (/^end$/i.test(raw)) { const x = V.stk.pop(); if (x?.k === 'edit') V.stk.pop(); return x?.mine ? '' : null }
  if ((m = raw.match(/^set (\S+) (.+)$/i))) { const k = m[1], v = m[2].split(/\s+/).map(unq);
    if (top?.k === 'config' && top.what === 'ipv6' && k === 'ip6-address') return ok(s, [...pre(c), `interface ${IFN(c, top.ifn)}`, 'no shutdown', `ipv6 address ${v[0]}`], E);
    if (top?.k === 'config' && top.what === 'ipv6') return '';
    if (top?.k === 'edit' && parent?.what === 'system interface' && k === 'vrf' && /^\d+$/.test(v[0])) { const vn = 'VRF' + v[0]; ok(s, [...vrfDef(vn), ...(+v[0] ? vrfIf(c, IFN(c, top.name), vn) : [])]); return null }
    if (top?.mine) { if (top.k === 'edit') top.set[k] = v; else if (top.k === 'config' && top.what === 'router ospf6' && k === 'router-id') { c._v6rid = v[0]; return ok(s, ['ipv6 router ospf 1', `router-id ${v[0]}`], E) } return '' } }
  return mine ? '' : null
}
function fgtFlush(s, c, x, V) { const P = V.stk.map(q => q.what).filter(Boolean).join('/'), S = x.set;
  if (P === 'router static6' && S.dst) { const gw = S.gateway?.[0], dev = S.device?.[0]; ok(s, [...pre(c), `ipv6 route ${S.dst[0]}${dev ? ' ' + IFN(c, dev) : ''}${gw ? ' ' + gw : ''}`]) }
  if (P === 'router ospf6/ospf6-interface' && S.interface) { const ar = S['area-id']?.[0] || '0.0.0.0'; ok(s, [...pre(c), `interface ${IFN(c, S.interface[0])}`, `ipv6 ospf 1 area ${ar}`]) }
  if (P === 'router ospf6/area') { /* 영역만 정의 */ }
  if (P === 'router ripng/interface' && x.name) ok(s, [`interface ${IFN(c, x.name)}`, `ipv6 rip ${RIPN()} enable`]);
  if (P === 'firewall address6' && S.ip6) (c._fa6 = c._fa6 || {})[x.name] = S.ip6[0];
  if (P === 'firewall acl6' && S.interface) { const A = c._fac = c._fac || {}, ifn = S.interface[0], ad = n => !n || /^all$/i.test(n) ? 'any' : (c._fa6?.[n] || n); const svc = String(S.service?.[0] || 'ALL').toUpperCase(); const map = { HTTP: ['tcp', 80], HTTPS: ['tcp', 443], SSH: ['tcp', 22], TELNET: ['tcp', 23], DNS: ['udp', 53], PING6: ['icmp', null], ALL_ICMP6: ['icmp', null], ALL: ['ipv6', null] }[svc] || ['ipv6', null];
    (A[ifn] = A[ifn] || {})[x.name] = ace(+x.name * 10 || 10, 'deny', map[0], ad(S.srcaddr?.[0]), ad(S.dstaddr?.[0]), map[1]); const nm = 'FGT6-' + ifn; ok(s, [...aclBuild(nm, Object.keys(A[ifn]).sort((a, b) => a - b).map(k => A[ifn][k]), true), `interface ${IFN(c, ifn)}`, `ipv6 traffic-filter ${nm} in`]) } }
reg('fortios', 6);

/* ---------- Check Point Gaia ---------- */
function gaia6(s, t, c, line) { const raw = line.trim(); let m; const E = e => 'CLINFR0409 ' + e;
  if ((m = raw.match(/^set interface (\S+) ipv6-address (\S+) mask-length (\d+)$/i))) return ok(s, [...pre(c), `interface ${IFN(c, m[1])}`, 'no shutdown', `ipv6 address ${m[2]}/${m[3]}`], E);
  if ((m = raw.match(/^set interface (\S+) ipv6-autoconfig on$/i))) return ok(s, [`interface ${IFN(c, m[1])}`, 'ipv6 address autoconfig'], E);
  if ((m = raw.match(/^set ipv6 static-route (\S+) nexthop gateway address (\S+) on$/i))) return ok(s, [...pre(c), `ipv6 route ${m[1] === 'default' ? '::/0' : m[1]} ${m[2]}`], E);
  if ((m = raw.match(/^set ipv6 static-route (\S+) nexthop blackhole$/i))) return ok(s, [...pre(c), `ipv6 route ${m[1] === 'default' ? '::/0' : m[1]} Null0`], E);
  if (/^set ipv6-state on$/i.test(raw)) return ok(s, ['ipv6 unicast-routing'], E) + '\n(실제 장비는 재부팅 후 적용 — 랩은 즉시 적용)';
  if ((m = raw.match(/^set ipv6 ospf3 (?:instance \S+ )?interface (\S+) area (\S+) on$/i)) || (m = raw.match(/^set ospf3 (?:instance \S+ )?interface (\S+) area (\S+) on$/i))) return ok(s, [...pre(c), ...o3(c), `interface ${IFN(c, m[1])}`, `ipv6 ospf 1 area ${m[2] === 'backbone' ? 0 : m[2]}`], E);
  if ((m = raw.match(/^set router-id (\S+)$/i))) { c._v6rid = m[1]; return null }
  return null }
reg('gaia', 7);

/* ---------- Extreme EXOS ---------- */
const exV = (c, name) => { name = unq(name); const X = c.exv || {}; const xk = Object.keys(X).find(k => k.toLowerCase() === name.toLowerCase()); if (xk && X[xk] != null) return String(X[xk]); const e = Object.entries(c.vlans).find(([, n]) => n === name); return e ? e[0] : /^\d+$/.test(name) ? name : null };
function exos6(s, t, c, line) { const raw = line.trim(); let m; const E = e => 'Error: ' + e;
  if ((m = raw.match(/^configure vlan (\S+) ipaddress (\S+:\S*\/\d+)$/i)) || (m = raw.match(/^configure vlan (\S+) ipv6 address (\S+)$/i))) { const v = exV(c, m[1]); if (!v) return '\nError: VLAN 이 없습니다'; return ok(s, [...pre(c), `interface Vlan${v}`, 'no shutdown', `ipv6 address ${m[2]}`], E) }
  if (/^enable ipforwarding ipv6(?: vlan \S+)?$/i.test(raw)) return ok(s, ['ipv6 unicast-routing'], E);
  if ((m = raw.match(/^configure iproute add (\S+:\S*\/\d+) (\S+)(?: vr \S+)?$/i))) return ok(s, [...pre(c), `ipv6 route ${m[1]} ${m[2]}`], E);
  if ((m = raw.match(/^configure ospfv3 routerid (\S+)$/i))) { c._v6rid = m[1]; return ok(s, [...pre(c), 'ipv6 router ospf 1', `router-id ${m[1]}`], E) }
  if ((m = raw.match(/^configure ospfv3 add vlan (\S+) area (\S+)$/i))) { const v = exV(c, m[1]); if (!v) return '\nError: VLAN 이 없습니다'; return ok(s, [...pre(c), ...o3(c), `interface Vlan${v}`, `ipv6 ospf 1 area ${m[2]}`], E) }
  if (/^enable ospfv3$/i.test(raw)) return ok(s, [...pre(c), ...o3(c)], E);
  return null }
reg('exos', 6);

/* ---------- ArubaOS-Switch ---------- */
function pc6(s, t, c, line) { const raw = line.trim(); let m; const V = s._v6p = s._v6p || {}; const E = e => 'Invalid input: ' + e; const neg = /^no /i.test(raw), b = neg ? raw.slice(3) : raw, N = neg ? 'no ' : '';
  if ((m = b.match(/^vlan (\d+)$/i)) && !neg) { V.vl = m[1]; V.o3 = false; return ok(s, [`vlan ${m[1]}`], E) }
  if (V.vl && (m = b.match(/^(untagged|tagged) (\S+)$/i))) { const L = [`vlan ${V.vl}`, 'exit']; for (const p of m[2].split(',')) { const n = IFN(c, p); L.push(`interface ${n}`, m[1].toLowerCase() === 'untagged' ? `switchport access vlan ${V.vl}` : `switchport trunk allowed vlan add ${V.vl}`, ...(m[1].toLowerCase() === 'tagged' ? ['switchport mode trunk'] : []), 'exit') } return ok(s, L, E) }
  if (/^exit$/i.test(b) && (V.vl || V.o3)) { V.vl = null; V.o3 = false; return '' }
  if (/^(end|interface )/i.test(b)) { V.vl = null; V.o3 = false; return null }
  if ((m = b.match(/^vlan (\d+) ipv6 address (\S+)$/i))) return ok(s, [...pre(c), `interface Vlan${m[1]}`, 'no shutdown', `${N}ipv6 address ${m[2]}`], E);
  if (V.vl && (m = b.match(/^ipv6 address (\S+:\S*\/\d+)$/i))) return ok(s, [...pre(c), `interface Vlan${V.vl}`, 'no shutdown', `${N}ipv6 address ${m[1]}`], E);
  if (V.vl && /^ipv6 enable$/i.test(b)) return ok(s, [`interface Vlan${V.vl}`, `${N}ipv6 enable`], E);
  if (V.vl && (m = b.match(/^ipv6 ospf3 area (\S+)$/i))) return ok(s, [...pre(c), ...o3(c), `interface Vlan${V.vl}`, `${N}ipv6 ospf 1 area ${m[1] === 'backbone' ? 0 : m[1]}`], E);
  if ((m = b.match(/^ipv6 access-list (\S+)$/i))) { V.acl = unq(m[1]); V.ents = {}; for (const e of c.ip6?.acls?.[V.acl]?.ents || []) if (!e.remark) V.ents[e.seq] = null; return ok(s, [...pre(c), `${N}ipv6 access-list ${V.acl}`], E) }
  if (V.acl && (m = b.match(/^(?:(\d+) )?(permit|deny) (.+)$/i))) { const r = RUN(s, [`ipv6 access-list ${V.acl}`, `${m[1] ? m[1] + ' ' : ''}${m[2]} ${m[3]}`]); labChanged(t); return r.length ? E(r[0]) : '' }
  if (V.vl && (m = b.match(/^ipv6 access-group (\S+) (in|out)$/i))) return ok(s, [`interface Vlan${V.vl}`, `${N}ipv6 traffic-filter ${unq(m[1])} ${m[2]}`], E);
  if (V.acl && /^exit$/i.test(b)) { V.acl = null; return '' }
  if ((m = b.match(/^ipv6 route (\S+) (\S+)$/i))) return ok(s, [...pre(c), `${N}ipv6 route ${m[1]} ${m[2]}`], E);
  if (/^ipv6 unicast-routing$/i.test(b)) return ok(s, [`${N}ipv6 unicast-routing`], E);
  if (/^router ospf3(?: enable)?$/i.test(b)) { V.o3 = true; return ok(s, [...pre(c), ...o3(c)], E) }
  if (V.o3 && (m = b.match(/^router-id (\S+)$/i))) return ok(s, ['ipv6 router ospf 1', `router-id ${m[1]}`], E);
  return null }
reg('arubasw', 9);

/* ---------- Nokia SR OS (한 줄 경로 입력) ---------- */
function sr6(s, t, c, line) { const raw = line.trim().replace(/^\/?configure /i, 'configure '); let m; const E = e => 'MINOR: CLI ' + e;
  const srIf = n => { n = unq(n); const A = c._sr?.ifs?.[n]; return A?.lo ? 'Loopback0' : A?.port ? IFN(c, A.port) : IFN(c, n) };
  if ((m = raw.match(/^configure router(?: "?Base"?)? interface (\S+) ipv6 address (\S+)$/i))) return ok(s, [...pre(c), `interface ${srIf(m[1])}`, 'no shutdown', `ipv6 address ${m[2]}`], E);
  if ((m = raw.match(/^configure router(?: "?Base"?)? interface (\S+) ipv6$/i))) return ok(s, [`interface ${srIf(m[1])}`, 'ipv6 enable'], E);
  if ((m = raw.match(/^configure router(?: "?Base"?)? static-route(?:-entry)? (\S+:\S*\/\d+) next-hop (\S+)/i)) || (m = raw.match(/^configure router(?: "?Base"?)? static-routes route (\S+:\S*\/\d+) route-type unicast next-hop (\S+)/i))) return ok(s, [...pre(c), `ipv6 route ${m[1]} ${unq(m[2])}`], E);
  if ((m = raw.match(/^configure router(?: "?Base"?)? ospf3(?: \d+)? area (\S+) interface (\S+)$/i))) return ok(s, [...pre(c), ...o3(c), `interface ${srIf(m[2])}`, `ipv6 ospf 1 area ${m[1]}`], E);
  if ((m = raw.match(/^configure router(?: "?Base"?)? ospf3(?: \d+)? router-id (\S+)$/i))) { c._v6rid = m[1]; return ok(s, [...pre(c), 'ipv6 router ospf 1', `router-id ${m[1]}`], E) }
  if ((m = raw.match(/^configure router(?: "?Base"?)? bgp group (\S+) neighbor (\S+:\S*) (?:peer-as|family ipv6) ?(\d*)$/i))) { const asn = c.bgp?.asn || c._srAs; if (!asn) return E('router autonomous-system 이 먼저 필요합니다'); const ras = m[3] || (c._srg?.[m[1]] || asn); return ok(s, [...pre(c), `router bgp ${asn}`, `neighbor ${m[2]} remote-as ${ras}`, 'address-family ipv6', `neighbor ${m[2]} activate`], E) }
  if ((m = raw.match(/^configure router(?: "?Base"?)? autonomous-system (\d+)$/i))) { c._srAs = +m[1]; return null }
  if ((m = raw.match(/^configure router(?: "?Base"?)? bgp group (\S+) peer-as (\d+)$/i))) { (c._srg = c._srg || {})[unq(m[1])] = +m[2]; return null }
  return null }
reg('sros', 7);

/* ================= 진입점 ================= */
const D6 = { vrp: vrp6, comware: vrp6, nxos: iosLike('nxos'), eos: iosLike('eos'), aoscx: iosLike('aoscx'), os10: iosLike('os10'), xr: iosLike('xr'), routeros: ros6, fortios: fgt6, gaia: gaia6, exos: exos6, arubasw: pc6, sros: sr6 };
const _cli = labCli;
labCli = function (s, line) { const t = s.labT || T(); labSync(t); const c = t.lab.cfg[s.node.id]; if (!c || c.kind === 'host') return _cli(s, line);
  const d = devDialect(s), h = D6[d]; if (h && line.trim() && !/^\s*(show|display|ping|tracert|traceroute|do |\?|run )/i.test(line)) { const r = h(s, t, c, line); if (r != null) return r } return _cli(s, line) };
window.PROTO_V6_VENDOR = stats;
})();
