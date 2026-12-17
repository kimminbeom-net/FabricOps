/* FabricOps · 랩 엔진 확장 5c — IPv6 확장 CLI
   VRF IPv6 · VPNv6(6VPE) · EIGRPv6 · IS-IS IPv6 · ipv6 prefix-list · route-map · 재분배(route-map 포함, OSPFv3 ← BGP) · 터널(GRE · IPsec VTI · DMVPN · ipv6ip) */
'use strict';
(() => {
const { parse6, fmt6, norm6, pfx6, net6, kind6, IP6, V6, canonIf, lpm, fp, areaStr } = window.PROTO6;
const v6 = window.PROTO6.v6, U = window.PROTO6.U;
const ov = (mode, spec, fn) => { (SPECS[mode] = SPECS[mode] || []).unshift([spec, fn]) };
const P = x => ifObj(x.c, x.s);
const UP = s => String(s).toUpperCase();
const VRF6 = (c, v) => { const G = IP6(c); G.vrfs = G.vrfs || {}; return G.vrfs[v] = G.vrfs[v] || { routes: [], o3: null, rip: null, eig: null } };
const G6 = (c, p) => p?.vrf ? VRF6(c, p.vrf) : IP6(c);
const noRt = x => x.c.kind === 'host' || x.c.kind === 'switch' ? '% 이 장비는 IPv6 라우팅을 하지 않습니다' : null;
const tables = (R, id) => Object.keys(R.IF).filter(k => R.base(k) === id);
const wrap = (mode, spec, fn) => { const L = SPECS[mode] || [], i = L.findIndex(q => q[0] === spec); if (i < 0) return; const h = L[i][1]; L[i] = [spec, (a, x) => fn(a, x, h)] };
const MU = (m, up) => { MODEUP[m] = up };
const SIF = n => (window.PROTO_SIF || (q => q))(n);
/* 재분배 인자: redistribute <from> [pid] [metric N | metric bw dly rel load mtu] [metric-type 1|2] [route-map RM] [level-1|level-2] */
function parseRedist(fromRaw, tk0, allow) {
  const from = allow.find(k => k.startsWith(String(fromRaw).toLowerCase())); if (!from) return { err: `% 재분배 대상: ${allow.join(' | ')}` };
  const tk = tk0.map(w => w.toLowerCase()), r = { from }; let i = 0;
  if (['ospf', 'eigrp', 'bgp', 'rip', 'isis'].includes(from) && tk[0] && !['metric', 'metric-type', 'route-map', 'level-1', 'level-2', 'level-1-2', 'include-connected'].includes(tk[0])) { r.pid = tk0[0]; i = 1 }
  for (; i < tk.length; i++) { const w = tk[i];
    if (w === 'metric') { const nums = []; while (/^\d+$/.test(tk[i + 1] || '')) nums.push(+tk[++i]); if (nums.length >= 5) r.metric = { bw: nums[0], dly: nums[1] }; else if (nums.length) r.m = nums[0] }
    else if (w === 'metric-type') r.t = +(String(tk[++i]).replace(/\D/g, '')) || 2;
    else if (w === 'route-map') r.rm = tk0[++i];
    else if (/^level-/.test(w)) r.lv = w }
  return { r }
}
const rdLine = r => ` redistribute ${r.from}${r.pid ? ' ' + r.pid : ''}${r.metric ? ` metric ${r.metric.bw} ${r.metric.dly} 255 1 1500` : r.m != null && r.m !== 20 ? ' metric ' + r.m : ''}${r.t === 1 ? ' metric-type 1' : ''}${r.lv ? ' ' + r.lv : ''}${r.rm ? ' route-map ' + r.rm : ''}`;

/* ================= VRF IPv6 ================= */
ov('config-vrf', 'address-family ipv6 [x]', (a, x) => { const V = x.c.vrfs[x.s.ctx.vrf]; if (!V) return '% VRF 없음'; V.af6 = !x.neg; x.ch(); if (x.neg) return ''; x.s.mode = 'config-vrf-af'; x.s.ctx = { vrf: x.s.ctx.vrf, af: 'ipv6', up: { vrf: x.s.ctx.vrf } } });
ov('config', 'ipv6 route vrf <v> <...>', (a, x) => {
  const e = noRt(x); if (e) return e; if (!x.c.vrfs?.[a.v]) return `% VRF ${a.v} 가 없습니다 (vrf definition ${a.v})`; const tk = a.restTk || [];
  const pf = pfx6(tk[0]); if (!pf) return '% 사용법: ipv6 route vrf A 2001:db8::/48 <다음홉|인터페이스> [AD]';
  let nh = '', ifn = '', ad = 1; for (const w of tk.slice(1)) { if (parse6(w) != null) nh = fmt6(parse6(w)); else if (/^\d+$/.test(w)) ad = +w; else { const n = /^null0?$/i.test(w) ? 'Null0' : canonIf(x.c, w); if (!n) return `% 알 수 없는 인터페이스 또는 주소: ${w}`; ifn = n } }
  if (!nh && !ifn) return '% 다음 홉 주소나 인터페이스가 필요합니다';
  const V = VRF6(x.c, a.v), p = fmt6(pf.a); V.routes = V.routes.filter(r => !(r.p === p && r.l === pf.l && (x.neg || (r.nh === nh && r.ifn === ifn)))); if (!x.neg) V.routes.push({ p, l: pf.l, nh, ifn, ad }); x.ch(); return '' });
ov('config', 'ipv6 router ospf <pid> vrf <v>', (a, x) => { const e = noRt(x); if (e) return e; if (!x.c.vrfs?.[a.v]) return `% VRF ${a.v} 가 없습니다`; const V = VRF6(x.c, a.v);
  if (x.neg) { V.o3 = null; x.ch(); return '' } V.o3 = V.o3 || { pid: +a.pid, rid: '', passive: [], redist: [], stub: {} }; V.o3.pid = +a.pid; x.s.mode = 'config-rtr-ospf6'; x.s.ctx = { proto: 'ospf6', vrf: a.v, up: null }; x.ch(); return '' });

/* ================= EIGRPv6 ================= */
const EG = x => x.s.ctx?.vrf ? VRF6(x.c, x.s.ctx.vrf).eig : x.c.ip6?.eig;
ov('config', 'ipv6 router eigrp <asn>', (a, x) => { const e = noRt(x); if (e) return e; if (!/^\d+$/.test(a.asn)) return '% AS 번호가 필요합니다'; const G = IP6(x.c);
  if (x.neg) { G.eig = null; x.ch(); return '' } G.eig = G.eig && +G.eig.asn === +a.asn ? G.eig : { asn: +a.asn, rid: '', passive: [], redist: [], shut: false }; x.s.mode = 'config-rtr-eigrp6'; x.s.ctx = { proto: 'eigrp6', up: null }; x.ch();
  return G.routing ? '' : '% 주의: ipv6 unicast-routing 이 꺼져 있어 EIGRPv6 가 동작하지 않습니다' });
SPECS['config-rtr-eigrp6'] = [
  ['eigrp router-id <id>', (a, x) => { if (ip2n(a.id) == null) return '% A.B.C.D 형식'; EG(x).rid = x.neg ? '' : a.id; x.ch() }],
  ['router-id <id>', (a, x) => { if (ip2n(a.id) == null) return '% A.B.C.D 형식'; EG(x).rid = x.neg ? '' : a.id; x.ch() }],
  ['shutdown', (a, x) => { EG(x).shut = !x.neg; x.ch() }],
  ['passive-interface default', (a, x) => { EG(x).passiveDef = !x.neg; if (x.neg) EG(x).nopas = []; x.ch() }],
  ['passive-interface <ifn>', (a, x) => { const n = canonIf(x.c, a.ifn); if (!n) return '% 알 수 없는 인터페이스'; const g = EG(x); if (g.passiveDef) { g.nopas = (g.nopas || []).filter(q => q !== n); if (x.neg) g.nopas.push(n) } else { g.passive = (g.passive || []).filter(q => q !== n); if (!x.neg) g.passive.push(n) } x.ch() }],
  ['redistribute <from> <...>', (a, x) => { const { r, err } = parseRedist(a.from, a.restTk || [], ['static', 'connected', 'ospf', 'rip', 'bgp', 'isis']); if (err) return err; const g = EG(x); g.redist = (g.redist || []).filter(q => q.from !== r.from); if (!x.neg) g.redist.push(r); x.ch();
    return !x.neg && !['static', 'connected'].includes(r.from) && !r.metric && !g.dmetric ? '% 주의: metric(대역폭 지연 신뢰도 부하 MTU) 이나 default-metric 이 없으면 재분배된 경로가 광고되지 않습니다' : '' }],
  ['default-metric <bw> <dly> <...>', (a, x) => { EG(x).dmetric = x.neg ? null : { bw: +a.bw, dly: +a.dly }; x.ch() }],
  ['stub [...]', (a, x) => { EG(x).stub = !x.neg; x.ch() }],
  ['maximum-paths <...>', () => ''], ['variance <...>', () => ''], ['distance <...>', () => ''], ['eigrp <...>', () => ''], ['timers <...>', () => ''], ['metric <...>', () => '']];
MU('config-rtr-eigrp6', 'config');
const ifOk6 = x => { const p = P(x); if (!p) return '% 인터페이스 모드가 아닙니다'; if (x.c.kind === 'switch' && x.s.ctx?.kind !== 'svi') return '% L2 스위치 포트에는 IPv6 를 쓸 수 없습니다'; return null };
ov('config-if', 'ipv6 eigrp <asn>', (a, x) => { const e = ifOk6(x); if (e) return e; const p = P(x), v = V6(p); if (x.neg) { v.eig = null; x.ch(); return '' } v.on = true; v.eig = +a.asn;
  const G = G6(x.c, p); if (!G.eig) G.eig = { asn: +a.asn, rid: '', passive: [], redist: [], shut: false }; x.ch(); return IP6(x.c).routing ? '' : '% 주의: ipv6 unicast-routing 이 꺼져 있습니다' });
ov('config-if', 'ipv6 hello-interval eigrp <asn> <n>', (a, x) => { const v = V6(P(x)); v.eigHello = x.neg ? undefined : +a.n; x.ch() });
ov('config-if', 'ipv6 hold-time eigrp <asn> <n>', (a, x) => { const v = V6(P(x)); v.eigHold = x.neg ? undefined : +a.n; x.ch() });
ov('config-if', 'ipv6 summary-address eigrp <...>', () => '% 이 랩은 EIGRPv6 요약 경로를 계산하지 않습니다 (명령은 무시)');
ov('config-if', 'ipv6 bandwidth-percent eigrp <...>', () => '');
ov('config-if', 'delay <n>', (a, x) => { const p = P(x); if (!p) return null; if (x.neg) delete p.delay; else p.delay = +a.n; x.ch() });

/* ================= IS-IS IPv6 ================= */
ov('config-if', 'ipv6 router isis [tag]', (a, x) => { const e = ifOk6(x); if (e) return e; const v = V6(P(x)); v.on = true; v.isis = x.neg ? null : { on: true, tag: a.tag || '' }; x.ch(); return !x.neg && !x.c.isis && !Object.values(x.c.isisv || {}).length ? '% 주의: router isis (net …) 가 아직 없습니다' : '' });
ov('config-router-isis', 'address-family ipv6 [x]', (a, x) => { if (!x.c.isis) return '% router isis 가 없습니다'; if (x.neg) { delete x.c.isis.v6; x.ch(); return '' } x.c.isis.v6 = x.c.isis.v6 || { redist: [], dio: false }; x.s.mode = 'config-isis-af6'; x.s.ctx = { proto: 'isis6', up: x.s.ctx }; x.ch() });
SPECS['config-isis-af6'] = [
  ['redistribute <from> <...>', (a, x) => { const { r, err } = parseRedist(a.from, a.restTk || [], ['static', 'connected', 'ospf', 'eigrp', 'rip', 'bgp']); if (err) return err; const g = (x.s.ctx?.vrf ? x.c.isisv[x.s.ctx.vrf].v6 : x.c.isis.v6); g.redist = g.redist.filter(q => q.from !== r.from); if (!x.neg) g.redist.push(r); x.ch() }],
  ['default-information originate [...]', (a, x) => { (x.s.ctx?.vrf ? x.c.isisv[x.s.ctx.vrf].v6 : x.c.isis.v6).dio = !x.neg; x.ch() }],
  ['multi-topology [...]', (a, x) => { (x.s.ctx?.vrf ? x.c.isisv[x.s.ctx.vrf].v6 : x.c.isis.v6).mt = !x.neg; x.ch() }],
  ['maximum-paths <...>', () => ''], ['distance <...>', () => ''], ['summary-prefix <...>', () => '% 이 랩은 IS-IS IPv6 요약을 계산하지 않습니다 (명령은 무시)']];
MU('config-isis-af6', 'config-router-isis');

/* ================= prefix-list · route-map ================= */
ov('config', 'ipv6 prefix-list <name> <...>', (a, x) => {
  const G = IP6(x.c); G.pl = G.pl || {}; const tk = (a.restTk || []).slice(); let L = G.pl[a.name];
  if (/^description$/i.test(tk[0] || '')) return '';
  if (x.neg && !tk.length) { delete G.pl[a.name]; x.ch(); return '' }
  let seq = null; if (/^seq$/i.test(tk[0] || '')) { seq = +tk[1]; tk.splice(0, 2) }
  const act = (tk[0] || '').toLowerCase(); if (!['permit', 'deny'].includes(act)) return '% 사용법: ipv6 prefix-list NAME [seq N] permit|deny 2001:db8::/32 [ge N] [le N]';
  const pf = pfx6(tk[1]); if (!pf) return '% 접두사 형식 오류 (예: 2001:db8:1::/48)';
  let ge = null, le = null; for (let i = 2; i < tk.length; i++) { if (/^ge$/i.test(tk[i])) ge = +tk[++i]; else if (/^le$/i.test(tk[i])) le = +tk[++i] }
  if ((ge != null && (ge <= pf.l || ge > 128)) || (le != null && (le < (ge ?? pf.l) || le > 128))) return `% ge/le 범위 오류 (길이 ${pf.l} < ge ≤ le ≤ 128)`;
  L = G.pl[a.name] = G.pl[a.name] || []; const ent = { seq: seq ?? ((L.reduce((m, q) => Math.max(m, q.seq), 0)) + 5), act, p: fp(net6(pf.a, pf.l), pf.l), ge, le };
  if (x.neg) { const b = L.length; G.pl[a.name] = L.filter(q => !(q.p === ent.p && q.act === ent.act && (seq == null || q.seq === seq))); x.ch(); return b === G.pl[a.name].length ? '% 해당 줄 없음' : '' }
  G.pl[a.name] = L.filter(q => q.seq !== ent.seq); G.pl[a.name].push(ent); x.ch(); return '' });
ov('config', 'route-map <name> [a] [b]', (a, x) => {
  x.c.rmaps = x.c.rmaps || {}; let act = 'permit', seq = 10; for (const w of [a.a, a.b]) { if (!w) continue; if (/^(permit|deny)$/i.test(w)) act = w.toLowerCase(); else if (/^\d+$/.test(w)) seq = +w; else return '% 사용법: route-map NAME [permit|deny] [순번]' }
  if (x.neg) { if (!a.a && !a.b) delete x.c.rmaps[a.name]; else if (x.c.rmaps[a.name]) x.c.rmaps[a.name] = x.c.rmaps[a.name].filter(e => e.seq !== seq); x.ch(); return '' }
  const L = x.c.rmaps[a.name] = x.c.rmaps[a.name] || []; let e = L.find(q => q.seq === seq); if (!e) { e = { seq, act, match: {}, set: {} }; L.push(e) } else e.act = act;
  x.s.mode = 'config-route-map'; x.s.ctx = { rm: a.name, seq, up: null }; x.ch(); return '' });
const RE = x => (x.c.rmaps?.[x.s.ctx.rm] || []).find(e => e.seq === x.s.ctx.seq);
const rmm = (k, v) => (a, x) => { const e = RE(x); if (!e) return '% route-map 없음'; if (x.neg) delete e.match[k]; else e.match[k] = v(a); x.ch() };
const rms = (k, v) => (a, x) => { const e = RE(x); if (!e) return '% route-map 없음'; if (x.neg) delete e.set[k]; else { const r = v(a); if (r == null) return '% 값 오류'; e.set[k] = r } x.ch() };
SPECS['config-route-map'] = [
  ['match ipv6 address prefix-list <n>', rmm('pl6', a => a.n)],
  ['match ipv6 address <n>', rmm('acl6', a => a.n)],
  ['match tag <n>', rmm('tag', a => +a.n)],
  ['match ip address <...>', (a, x) => { const e = RE(x); if (e) { e.match.v4 = !x.neg; x.ch() } return '% 참고: IPv4 match 는 이 랩의 IPv6 경로 정책에는 영향이 없습니다' }],
  ['match <...>', () => '% 이 랩의 route-map 은 match ipv6 address prefix-list · match ipv6 address ACL · match tag 만 계산합니다'],
  ['set metric <n>', rms('metric', a => /^\d+$/.test(a.n) ? +a.n : null)],
  ['set metric-type <t>', rms('mtype', a => /1|internal/i.test(a.t) ? 1 : /2|external/i.test(a.t) ? 2 : null)],
  ['set local-preference <n>', rms('lp', a => +a.n)],
  ['set weight <n>', rms('weight', a => +a.n)],
  ['set tag <n>', rms('tag', a => +a.n)],
  ['set as-path prepend <...>', rms('prepend', a => (a.restTk || []).every(w => /^\d+$/.test(w)) && a.restTk.length ? a.restTk.map(Number) : null)],
  ['set <...>', () => '% 이 랩의 route-map 은 set metric · metric-type · local-preference · weight · tag · as-path prepend 만 계산합니다'],
  ['description <...>', () => ''], ['continue [...]', () => '']];
MU('config-route-map', 'config');

/* ================= 재분배 (route-map · 다른 프로토콜 포함) ================= */
ov('config-rtr-ospf6', 'redistribute <from> <...>', (a, x) => { const o = x.s.ctx?.vrf ? VRF6(x.c, x.s.ctx.vrf).o3 : x.c.ip6?.o3; if (!o) return '% OSPFv3 없음';
  const { r, err } = parseRedist(a.from, a.restTk || [], ['static', 'connected', 'rip', 'eigrp', 'isis', 'bgp']); if (err) return err; if (r.m == null) r.m = 20; if (!r.t) r.t = 2;
  o.redist = (o.redist || []).filter(q => q.from !== r.from); if (!x.neg) o.redist.push(r); x.ch();
  return !x.neg && r.from === 'bgp' ? '% 참고: IOS 처럼 eBGP 로 받은 경로만 재분배합니다 (iBGP 경로는 router bgp 아래 bgp redistribute-internal)' : '' });
ov('config-rtr-rip6', 'redistribute <from> <...>', (a, x) => { const g = x.c.ip6.rip; const { r, err } = parseRedist(a.from, a.restTk || [], ['static', 'connected', 'ospf', 'eigrp', 'isis', 'bgp']); if (err) return err;
  g.redist = (g.redist || []).map(q => typeof q === 'string' ? { from: q } : q).filter(q => q.from !== r.from); if (!x.neg) g.redist.push(r); x.ch() });
ov('config-router-af', 'redistribute {from:connected|static|ospf|rip|eigrp|isis|bgp} <...>', (a, x) => { if (x.s.ctx?.proto !== 'bgp' || x.s.ctx.af !== 'ipv6') return null; const c = x.c, g = x.s.ctx.vrf ? (c.bgp.v6vrf = c.bgp.v6vrf || {}, c.bgp.v6vrf[x.s.ctx.vrf] = c.bgp.v6vrf[x.s.ctx.vrf] || { nbrs: {}, nets: [], redist: [], aggr: [] }) : (c.bgp.v6 = c.bgp.v6 || { nbrs: {}, nets: [], redist: [], aggr: [] });
  const { r, err } = parseRedist(a.from, a.restTk || [], ['connected', 'static', 'ospf', 'rip', 'eigrp', 'isis']); if (err) return err; g.redist = g.redist.filter(q => q.from !== r.from); if (!x.neg) g.redist.push(r); x.ch(); return '' });
ov('config-router', 'bgp redistribute-internal', (a, x) => { if (x.s.ctx?.proto !== 'bgp') return null; x.c.bgp.redistInternal = !x.neg; x.ch() });

/* ================= BGP: VRF IPv6 · VPNv6 ================= */
ov('config-router', 'address-family ipv6 vrf <v>', (a, x) => { if (x.s.ctx?.proto !== 'bgp') return '% BGP 에서 쓰는 명령입니다'; if (!x.c.vrfs?.[a.v]) return `% VRF ${a.v} 가 없습니다 (vrf definition ${a.v})`;
  const g = x.c.bgp; g.v6vrf = g.v6vrf || {}; if (x.neg) { delete g.v6vrf[a.v]; x.ch(); return '' } g.v6vrf[a.v] = g.v6vrf[a.v] || { nbrs: {}, nets: [], redist: [], aggr: [] };
  x.s.mode = 'config-router-af'; x.s.ctx = { proto: 'bgp', af: 'ipv6', vrf: a.v, up: { proto: 'bgp' } }; x.ch();
  return x.c.vrfs[a.v].af6 ? '' : `% 주의: vrf definition ${a.v} 에 address-family ipv6 이 없습니다` });
ov('config-router', 'address-family vpnv6 [~unicast]', (a, x) => { if (x.s.ctx?.proto !== 'bgp') return '% BGP 에서 쓰는 명령입니다'; x.s.mode = 'config-router-af'; x.s.ctx = { proto: 'bgp', af: 'vpnv6', up: { proto: 'bgp' } } });
ov('config-router-af', 'neighbor <ip> activate', (a, x) => { if (x.s.ctx?.af !== 'vpnv6') return null; const nb = x.c.bgp?.nbrs?.[a.ip]; if (!nb) return '% VPNv6 이웃은 IPv4 주소(PE 루프백)로 router bgp 아래에서 neighbor remote-as 를 먼저 설정하세요'; nb.vpnv6 = !x.neg; x.ch(); return '' });
ov('config-router-af', 'neighbor <ip> send-community [x]', (a, x) => x.s.ctx?.af === 'vpnv6' ? '' : null);

/* ================= 터널 ================= */
ov('config-if', 'tunnel mode <...>', (a, x) => { if (x.s.ctx?.kind !== 'tun') return null; const tu = P(x), w = (a.restTk || []).map(q => q.toLowerCase()).join(' ');
  if (w === 'ipv6ip') { if (x.neg) { delete tu.m6; x.ch(); return '' } tu.m6 = 'ipv6ip'; tu.mode = 'gre'; delete tu.prof; x.ch(); return '' }
  if (/ipv6$/.test(w) && w !== 'ipv6ip') return '% 이 랩은 IPv4 underlay 터널만 지원합니다 (gre ip · ipsec ipv4 · gre multipoint · ipv6ip). IPv6 underlay(gre ipv6 · ipsec ipv6)는 지원하지 않습니다';
  delete tu.m6; return null });
for (const it of SPECS['config-if']) if (/^=?tunnel mode /.test(it[0]) && it[0] !== 'tunnel mode <...>') { const h = it[1]; it[1] = (a, x) => { const tu = x.s.ctx?.kind === 'tun' ? P(x) : null; const m6 = tu?.m6; if (tu) delete tu.m6; const r = h(a, x); if (r === null && tu && m6) tu.m6 = m6; return r } }

/* ================= running-config ================= */
const ifLines = (c, n, p) => { const v = p.v6, L = []; if (v) { if (v.eig != null) L.push(` ipv6 eigrp ${v.eig}`); if (v.eigHello) L.push(` ipv6 hello-interval eigrp ${v.eig} ${v.eigHello}`); if (v.eigHold) L.push(` ipv6 hold-time eigrp ${v.eig} ${v.eigHold}`); if (v.isis?.on) L.push(` ipv6 router isis${v.isis.tag ? ' ' + v.isis.tag : ''}`) }
  if (p.delay != null) L.push(` delay ${p.delay}`); if (p.m6 === 'ipv6ip') L.push(' tunnel mode ipv6ip'); return L };
const globalLines = c => { const G = c.ip6, L = []; if (!G && !c.rmaps) return L;
  for (const [v, V] of Object.entries(G?.vrfs || {})) for (const r of V.routes || []) L.push(`ipv6 route vrf ${v} ${UP(r.p)}/${r.l}${r.ifn ? ' ' + longIf(r.ifn) : ''}${r.nh ? ' ' + UP(norm6(r.nh)) : ''}${r.ad && r.ad !== 1 ? ' ' + r.ad : ''}`);
  for (const [v, V] of Object.entries(G?.vrfs || {})) if (V.o3) { L.push(`ipv6 router ospf ${V.o3.pid} vrf ${v}`); if (V.o3.rid) L.push(` router-id ${V.o3.rid}`); for (const r of V.o3.redist || []) L.push(rdLine(r)); if (V.o3.dio) L.push(' default-information originate'); L.push('!') }
  const E = G?.eig; if (E && !E.named) { L.push(`ipv6 router eigrp ${E.asn}`); if (E.rid) L.push(` eigrp router-id ${E.rid}`); if (E.passiveDef) L.push(' passive-interface default'); for (const n of E.passive || []) L.push(` passive-interface ${longIf(n)}`); if (E.dmetric) L.push(` default-metric ${E.dmetric.bw} ${E.dmetric.dly} 255 1 1500`); for (const r of E.redist || []) L.push(rdLine(r)); if (E.stub) L.push(' eigrp stub'); L.push(E.shut ? ' shutdown' : ' no shutdown', '!') }
  for (const [n, list] of Object.entries(G?.pl || {})) for (const e of list.slice().sort((a, b) => a.seq - b.seq)) L.push(`ipv6 prefix-list ${n} seq ${e.seq} ${e.act} ${UP(e.p)}${e.ge != null ? ' ge ' + e.ge : ''}${e.le != null ? ' le ' + e.le : ''}`);
  if (Object.keys(G?.pl || {}).length) L.push('!');
  for (const [n, list] of Object.entries(c.rmaps || {})) for (const e of list.slice().sort((a, b) => a.seq - b.seq)) { L.push(`route-map ${n} ${e.act} ${e.seq}`); const m = e.match, s = e.set;
    if (m.pl6) L.push(` match ipv6 address prefix-list ${m.pl6}`); if (m.acl6) L.push(` match ipv6 address ${m.acl6}`); if (m.tag != null) L.push(` match tag ${m.tag}`);
    if (s.metric != null) L.push(` set metric ${s.metric}`); if (s.mtype) L.push(` set metric-type type-${s.mtype}`); if (s.lp != null) L.push(` set local-preference ${s.lp}`); if (s.weight != null) L.push(` set weight ${s.weight}`); if (s.tag != null) L.push(` set tag ${s.tag}`); if (s.prepend) L.push(` set as-path prepend ${s.prepend.join(' ')}`); L.push('!') }
  return L };
const post = (txt, c) => { let L = txt.split('\n');
  const blockEnd = i => { let j = i + 1; while (j < L.length && L[j].startsWith(' ')) j++; return j };
  for (const [v, V] of Object.entries(c.vrfs || {})) if (V.af6) { const i = L.findIndex(l => l === `vrf definition ${v}`); if (i >= 0 && !L.slice(i, blockEnd(i)).includes(' address-family ipv6')) L.splice(blockEnd(i), 0, ' !', ' address-family ipv6', ' exit-address-family') }
  if (c.isis?.v6) { const i = L.findIndex(l => l === 'router isis' || l.startsWith('router isis ')); if (i >= 0) { const add = [' !', ' address-family ipv6']; if (c.isis.v6.mt) add.push('  multi-topology'); for (const r of c.isis.v6.redist || []) add.push(' ' + rdLine(r)); if (c.isis.v6.dio) add.push('  default-information originate'); add.push(' exit-address-family'); L.splice(blockEnd(i), 0, ...add) } }
  const g = c.bgp; if (g && (g.redistInternal || Object.keys(g.v6vrf || {}).length || Object.values(g.nbrs || {}).some(n => n.vpnv6) || Object.values(g.v6?.nbrs || {}).some(n => n.rmIn || n.rmOut || n.plIn || n.plOut || n.weight))) {
    const i = L.findIndex(l => /^router bgp /.test(l)); if (i >= 0) { const add = [];
      if (g.redistInternal) add.push(' bgp redistribute-internal');
      const pol = (k, n, sp) => { if (n.rmIn) add.push(`${sp}neighbor ${UP(norm6(k))} route-map ${n.rmIn} in`); if (n.rmOut) add.push(`${sp}neighbor ${UP(norm6(k))} route-map ${n.rmOut} out`); if (n.plIn) add.push(`${sp}neighbor ${UP(norm6(k))} prefix-list ${n.plIn} in`); if (n.plOut) add.push(`${sp}neighbor ${UP(norm6(k))} prefix-list ${n.plOut} out`); if (n.weight) add.push(`${sp}neighbor ${UP(norm6(k))} weight ${n.weight}`) };
      if (g.v6) { const ext = []; const a0 = add.length; for (const [k, n] of Object.entries(g.v6.nbrs || {})) pol(k, n, '  '); if (add.length > a0) { const pl = add.splice(a0); const j = L.findIndex((l, q) => q > i && l === ' address-family ipv6'); if (j >= 0) L.splice(j + 1, 0, ...pl) } }
      const v6n = Object.entries(g.nbrs || {}).filter(([, n]) => n.vpnv6); if (v6n.length) { add.push(' !', ' address-family vpnv6'); for (const [k] of v6n) add.push(`  neighbor ${k} activate`, `  neighbor ${k} send-community extended`); add.push(' exit-address-family') }
      for (const [v, G2] of Object.entries(g.v6vrf || {})) { add.push(' !', ` address-family ipv6 vrf ${v}`);
        for (const [k, n] of Object.entries(G2.nbrs || {})) { add.push(`  neighbor ${UP(norm6(k))} remote-as ${n.ras}`); if (n.act) add.push(`  neighbor ${UP(norm6(k))} activate`); pol(k, n, '  ') }
        for (const n of G2.nets || []) add.push(`  network ${UP(n.p)}/${n.l}`); for (const r of G2.redist || []) add.push(' ' + rdLine(r)); add.push(' exit-address-family') }
      L.splice(blockEnd(i), 0, ...add);
    } }
  return L.join('\n') };
window.protoCfgHooks.push({ ifLines, global: globalLines, post });

/* ================= show ================= */
const CODES = 'Codes: C - Connected, L - Local, S - Static, R - RIP, B - BGP\n       D - EIGRP, EX - EIGRP external, ND - ND Default\n       O - OSPF Intra, OI - OSPF Inter, OE1 - OSPF ext 1, OE2 - OSPF ext 2\n       I1 - ISIS L1, I2 - ISIS L2, IA - ISIS interarea';
const KNOWN = { C: 'connected', L: 'local', S: 'static', R: 'rip', O: 'ospf', OI: 'ospf', OE1: 'ospf', OE2: 'ospf', B: 'bgp', ND: 'nd', D: 'eigrp', EX: 'eigrp', I1: 'isis', I2: 'isis', IA: 'isis' };
const rline = e => { const head = `${e.src.padEnd(4)}${U(e.p)}/${e.l} [${e.ad}/${e.m}]`;
  if (e.src === 'L') return `${head}\n     via ${longIf(e.nhs[0].ifn)}, receive`; if (e.src === 'C') return `${head}\n     via ${longIf(e.nhs[0].ifn)}, directly connected`;
  if (e.vpn) return `${head}\n     via ${e.vpn.peIp}%default, indirectly connected (${e.vpn.kind === 'evpn' ? 'EVPN type-5 · L3VNI ' + e.vpn.vni : 'VPNv6 RD ' + e.vpn.rd})`;
  return head + '\n' + e.nhs.map(h => h.ifn === 'Null0' ? '     via Null0, directly connected' : `     via ${h.ip ? U(h.ip) + (kind6(h.ip) === 'll' ? ', ' + longIf(h.ifn) : '') : longIf(h.ifn)}`).join('\n') };
ov('exec', 'show ipv6 route <...>', (a, x) => {
  const C = x.C(), R = v6(x.t, C); let tk = (a.restTk || []).slice(), id = x.id, vrf = '';
  if (/^vrf$/i.test(tk[0] || '')) { vrf = tk[1]; tk = tk.slice(2); if (vrf !== '*') { id = x.id + '%' + vrf; if (!R.rib[id]) return `% VRF ${vrf} 에 IPv6 테이블이 없음 (vrf definition ${vrf} → address-family ipv6, 인터페이스 vrf forwarding ${vrf})` } }
  let rib = R.rib[id] || []; const f = tk[0];
  if (f) { const ad = parse6(f), pf = pfx6(f);
    if (ad != null || pf) { const e = lpm(rib.filter(q => !q.local), ad ?? pf.a); return e ? `Routing entry for ${U(e.p)}/${e.l}\n  Known via "${KNOWN[e.src]}", distance ${e.ad}, metric ${e.m}${e.tag ? ', tag ' + e.tag : ''}\n` + (e.vpn ? `  VPNv6 · RD ${e.vpn.rd} · RT ${e.vpn.rt} · PE ${R.cfg[e.vpn.pe]?.host} (${e.vpn.peIp})` : `  Route count is ${e.nhs.length}/1\n` + e.nhs.map(h => `    ${h.ip ? U(h.ip) : 'directly connected'}, ${longIf(h.ifn)}`).join('\n')) : '% 네트워크가 라우팅 테이블에 없음' }
    const m = { connected: ['C'], local: ['L'], static: ['S'], ospf: ['O', 'OI', 'OE1', 'OE2'], rip: ['R'], bgp: ['B'], nd: ['ND'], eigrp: ['D', 'EX'], isis: ['I1', 'I2', 'IA'], summary: null }; const k = Object.keys(m).find(q => q.startsWith(f.toLowerCase()));
    if (!k) return '% 사용법: show ipv6 route [vrf A] [connected|local|static|ospf|rip|eigrp|isis|bgp|summary|<주소 또는 접두사>]';
    if (k === 'summary') { const cnt = {}; for (const e of rib) cnt[KNOWN[e.src]] = (cnt[KNOWN[e.src]] || 0) + 1; return `IPv6 routing table name is ${vrf || 'default'}(0) global scope - ${rib.length} entries\n` + Object.entries(cnt).map(([q, n]) => `${q.padEnd(12)} ${n}`).join('\n') }
    rib = rib.filter(e => m[k].includes(e.src)) }
  return `IPv6 Routing Table - ${vrf || 'default'} - ${rib.length} entries\n${CODES}\n` + (rib.map(rline).join('\n') || '(IPv6 경로 없음)') + (rib.length && !f ? '\nL   FF00::/8 [0/0]\n     via Null0, receive' : '') });
// EIGRPv6
const eigOf = x => { const R = v6(x.t, x.C()); return { R, list: tables(R, x.id).map(k => R.eig[k]).filter(Boolean) } };
ov('exec', 'show ipv6 eigrp neighbors [...]', (a, x) => { const { R, list } = eigOf(x); if (!list.length) return '% EIGRPv6 가 설정되어 있지 않음';
  return list.map(o => o.off ? `% EIGRPv6 동작 안 함: ${o.off}` : `EIGRP-IPv6 Neighbors for AS(${o.asn})${R.vrfOf(o.id) ? ' VRF(' + R.vrfOf(o.id) + ')' : ''}\nH   Address                 Interface              Hold Uptime   SRTT   RTO  Q  Seq\n                                                   (sec)         (ms)       Cnt Num\n` +
    (o.adj.map((ad, i) => `${String(i).padEnd(4)}Link-local address:     ${longIf(ad.a.x.name).padEnd(22)} ${String(ad.hold - 2).padStart(2)} 00:05:${String(10 + i).padStart(2, '0')}    4   100  0  ${9 + i}\n    ${U(ad.y.ll)}`).join('\n') || '(이웃 없음)') + (o.diag.length ? '\n\n% 이웃이 맺어지지 않는 이유:\n' + o.diag.map(d => `  ${d.k} — ${d.why}`).join('\n') : '')).join('\n\n') });
ov('exec', 'show ipv6 eigrp topology [...]', (a, x) => { const { R, list } = eigOf(x); if (!list.length) return '% EIGRPv6 가 설정되어 있지 않음';
  return list.map(o => o.off ? `% EIGRPv6 동작 안 함: ${o.off}` : `EIGRP-IPv6 Topology Table for AS(${o.asn})/ID(${o.rid})\nCodes: P - Passive, A - Active, U - Update, Q - Query, R - Reply,\n       r - reply Status, s - sia Status\n\n` +
    [...o.topo.values()].sort((p, q) => p.l - q.l || (p.p < q.p ? -1 : 1)).map(e => { const sc = e.paths.filter(q => q.succ).length; return `P ${U(e.p)}/${e.l}, ${e.own ? 1 : sc} successors, FD is ${e.fd}${e.ext ? ', external' : ''}\n` + (e.own ? `        via Connected${e.ext ? ' (Redistributed)' : ''}` : e.paths.filter(q => q.succ || q.fs).map(q => `        via ${U(q.ip)} (${q.met}/${q.rd}), ${longIf(q.ifn)}${q.fs ? '  ← feasible successor' : ''}`).join('\n')) }).join('\n')).join('\n\n') });
ov('exec', 'show ipv6 eigrp interfaces [...]', (a, x) => { const { list } = eigOf(x); if (!list.length) return '% EIGRPv6 가 설정되어 있지 않음';
  return list.map(o => `EIGRP-IPv6 Interfaces for AS(${o.asn})\n                              Xmit Queue   PeerQ        Mean   Pacing Time   Multicast    Pending\nInterface              Peers  Un/Reliable  Un/Reliable  SRTT   Un/Reliable   Flow Timer   Routes\n` + (o.ifs || []).map(e => `${SIF(e.x.name).padEnd(23)}${String(o.adj.filter(q => q.a === e).length).padEnd(7)}0/0          0/0           4       0/0            50           0${e.pas ? '  (passive)' : ''}`).join('\n')).join('\n\n') });
// IS-IS
ov('exec', 'show isis ipv6 [...]', (a, x) => { const R = v6(x.t, x.C()), o = R.isis[x.id]; if (!o) return '% 이 장비 인터페이스에 ipv6 router isis 가 없음'; if (o.off) return `% IS-IS IPv6 동작 안 함: ${o.off}`;
  return `IS-IS IPv6 (System ${o.net.sys}, Area ${o.net.area}, ${o.lv.length === 2 ? 'L1L2' : 'L' + o.lv[0]})\n\nSystem Id            Type Interface        State Holdtime Circuit Id\n` + (o.adj.map(ad => `${(R.isis[ad.nb]?.I?.host || R.cfg[ad.nb].host).padEnd(21)}${(ad.lv.length === 2 ? 'L1L2' : 'L' + ad.lv[0]).padEnd(5)}${SIF(ad.a.x.name).padEnd(17)}UP    27       ${R.cfg[ad.nb].host}.01`).join('\n') || '(인접 없음)') +
    (o.diag.length ? '\n\n% 인접이 맺어지지 않는 이유:\n' + o.diag.map(d => `  ${d.k} — ${d.why}`).join('\n') : '') + (R.isisAtt?.size && o.lv.length === 1 && o.lv[0] === 1 ? `\n\n기본 경로(ATT 비트): ${[...R.isisAtt].map(q => R.cfg[q].host).join(', ')}` : '') });
// 정책
ov('exec', 'show ipv6 prefix-list [n]', (a, x) => { const G = x.c.ip6?.pl || {}; const ns = a.n ? [a.n] : Object.keys(G); if (!ns.length) return '(IPv6 prefix-list 없음)';
  return ns.map(n => G[n] ? `ipv6 prefix-list ${n}: ${G[n].length} entries\n` + G[n].slice().sort((p, q) => p.seq - q.seq).map(e => `   seq ${e.seq} ${e.act} ${UP(e.p)}${e.ge != null ? ' ge ' + e.ge : ''}${e.le != null ? ' le ' + e.le : ''}`).join('\n') : `% ${n} 없음`).join('\n') });
ov('exec', 'show route-map [n]', (a, x) => { const M = x.c.rmaps || {}; const ns = a.n ? [a.n] : Object.keys(M); if (!ns.length) return '(route-map 없음)';
  return ns.map(n => (M[n] || []).slice().sort((p, q) => p.seq - q.seq).map(e => `route-map ${n}, ${e.act}, sequence ${e.seq}\n  Match clauses:\n${e.match.pl6 ? `    ipv6 address prefix-lists: ${e.match.pl6}\n` : ''}${e.match.acl6 ? `    ipv6 address (access-lists): ${e.match.acl6}\n` : ''}${e.match.tag != null ? `    tag ${e.match.tag}\n` : ''}  Set clauses:\n${Object.entries(e.set).map(([k, v]) => `    ${{ metric: 'metric', mtype: 'metric-type type-', lp: 'local-preference', weight: 'weight', tag: 'tag', prepend: 'as-path prepend' }[k] || k}${k === 'mtype' ? '' : ' '}${Array.isArray(v) ? v.join(' ') : v}`).join('\n')}`).join('\n') || `% ${n} 없음`).join('\n') });
// BGP VRF · VPNv6
ov('exec', 'show bgp ipv6 unicast vrf <v> [~summary]', (a, x) => { const R = v6(x.t, x.C()), id = x.id + '%' + a.v; if (!R.cfg[id]) return `% VRF ${a.v} 에 IPv6 BGP 가 없음 (address-family ipv6 vrf ${a.v})`;
  const L = SPECS.exec.find(q => q[0] === 'show bgp ipv6 [~unicast] [~summary] [p]'); return L ? L[1]({ unicast: true, summary: a.summary }, { ...x, id, c: R.cfg[id], C: x.C }) : '' });
ov('exec', 'show bgp vrf <v> ipv6 unicast [~summary]', (a, x) => cmdRun(SPECS.exec, ['show', 'bgp', 'ipv6', 'unicast', 'vrf', a.v, ...(a.summary ? ['summary'] : [])], x));
ov('exec', 'show bgp vpnv6 unicast [~all] [~summary]', (a, x) => { const R = v6(x.t, x.C()), V = R.vpn || {}; const mine = (V.sess || []).filter(s => s.a === x.id); const rid = x.c.bgp?.rid || (x.C().IF[x.id] || []).filter(y => y.up && y.ip).sort((p, q) => (q.loop - p.loop) || (ip2n(q.ip) - ip2n(p.ip)))[0]?.ip || '-';
  if (a.summary) return `BGP router identifier ${rid}, local AS number ${x.c.bgp?.asn || '-'}\n\nNeighbor        V    AS   Up/Down  State/PfxRcd\n` + (mine.map(s => `${s.ip.padEnd(16)}4 ${String(x.c.bgp?.nbrs?.[s.ip]?.ras || '').padStart(5)}  ${s.up ? '00:05:12' : 'never   '} ${s.up ? Object.values(V.inst || {}).flat().filter(e => e.vpn.from === x.id && e.vpn.pe === s.b).length : 'Idle'}`).join('\n') || '(VPNv6 이웃 없음 — address-family vpnv6 → neighbor X activate)') +
    (mine.some(s => !s.up) ? '\n\n% 세션 상태 설명:\n' + mine.filter(s => !s.up).map(s => `  ${s.ip} — ${s.why}`).join('\n') : '');
  const out = []; for (const [id, list] of Object.entries(V.exp || {})) { if (R.base(id) !== x.id) continue; const vr = R.vrfOf(id), rd = x.c.vrfs?.[vr]?.rd; out.push(`Route Distinguisher: ${rd || '(rd 없음)'} (default for vrf ${vr})`); for (const q of list) out.push(` *>  ${(U(q.p) + '/' + q.l).padEnd(28)}::                        (내보냄, RT ${q.rts.join(' ') || '없음'})`);
    for (const e of V.inst?.[id] || []) out.push(` *>i ${(U(e.p) + '/' + e.l).padEnd(28)}::FFFF:${e.vpn.peIp}      ${e.bgp.path.join(' ')} (PE ${R.cfg[e.vpn.pe].host} · RT ${e.vpn.rt})`) }
  return `BGP table version is 1, local router ID is ${rid}\nStatus codes: * valid, > best, i - internal\n\n     Network                     Next Hop                  Path\n` + (out.join('\n') || '(VPNv6 경로 없음)') });
// OSPF/RIP 등 VRF 테이블도 함께 보이기
for (const sp of ['show ipv6 ospf neighbor', 'show ipv6 ospf interface [~brief] [ifn]', 'show ipv6 protocols']) wrap('exec', sp, (a, x, h) => { const R = v6(x.t, x.C()); const ks = tables(R, x.id); if (ks.length < 2) return h(a, x); const outs = ks.map(k => [k, h(a, { ...x, id: k, c: R.cfg[k] })]); const good = outs.filter(([, o]) => !/^% OSPFv3 가 설정/.test(o)); return (good.length ? good : outs).map(([k, o]) => (R.vrfOf(k) ? `[VRF ${R.vrfOf(k)}]\n` : '') + o).join('\n\n') });
wrap('exec', 'show ipv6 protocols', (a, x, h) => { const R = v6(x.t, x.C()), out = [h(a, x)]; for (const k of tables(R, x.id)) { const e = R.eig[k]; if (e) out.push(`IPv6 Routing Protocol is "eigrp ${e.asn || e.g?.asn}"${R.vrfOf(k) ? ' (VRF ' + R.vrfOf(k) + ')' : ''}\n  EIGRP-IPv6 Protocol for AS(${e.asn || e.g?.asn})${e.off ? '\n  % 동작 안 함: ' + e.off : ''}\n  Router-ID: ${e.rid || '-'}\n  Interfaces:\n${(e.ifs || []).map(q => '    ' + longIf(q.x.name) + (q.pas ? ' (passive)' : '')).join('\n')}${(e.g?.redist || []).length ? '\n  Redistribution:\n' + e.g.redist.map(r => '    ' + rdLine(r).trim()).join('\n') : ''}`) }
  const i = R.isis[x.id]; if (i) out.push(`IPv6 Routing Protocol is "isis"\n${i.off ? '  % 동작 안 함: ' + i.off : `  Interfaces:\n${i.ifs.map(q => '    ' + longIf(q.x.name)).join('\n')}`}`); return out.join('\n') });
// ping vrf
ov('exec', 'ping vrf <v> <ip> [~source] [src]', (a, x) => { if (!String(a.ip).includes(':')) return null; const pa = parse6(a.ip); if (pa == null) return '% IPv6 주소 형식 오류';
  const C = x.C(), R = v6(x.t, C), id = x.id + '%' + a.v; if (!R.IF[id]) return `% VRF ${a.v} 에 IPv6 인터페이스가 없음`;
  const y = R.IF[id].find(q => q.up && (!a.src || q.name === canonIf(x.c, a.src)) && q.addrs.some(z => z.kind === 'global' || z.kind === 'ula')); if (!y) return `% VRF ${a.v} 에 쓸 수 있는 IPv6 출발 주소가 없음`;
  const src = fmt6(y.addrs.find(z => z.kind === 'global' || z.kind === 'ula').a), [fn, fl] = labFails(x.t);
  const r = labPing(x.t, x.id, fmt6(pa), { proto: 'icmp', src, dst: fmt6(pa) }, fn, fl); showTrace(x.t, { ok: r.ok, fwd: r.fwd, ret: r.ret });
  return `Type escape sequence to abort.\nSending 5, 100-byte ICMP Echos to ${U(pa)}, timeout is 2 seconds:\n${r.ok ? '!!!!!' : '.....'}\nSuccess rate is ${r.ok ? '100 percent (5/5), round-trip min/avg/max = 1/2/4 ms' : '0 percent (0/5)'}${r.ok ? '' : `\n% 원인: ${r.fwd.ok ? '응답(돌아오는 길) — ' + r.ret.why : r.fwd.why}`}` });

/* ================= 프롬프트 · 도움말 · 모드 ================= */
const _prompt = labPromptIOS;
labPromptIOS = function (s) { const m = { 'config-rtr-eigrp6': '(config-rtr)#', 'config-isis-af6': '(config-router-af)#', 'config-route-map': '(config-route-map)#' }[s.mode] || (s.mode === 'config-vrf-af' && s.ctx?.af === 'ipv6' ? '(config-vrf-af)#' : null); if (!m) return _prompt(s); const c = s.labT?.lab?.cfg[s.node.id]; return (c?.host || s.node.name) + m };
const _help = helpFor;
helpFor = function (mode) { const h = _help(mode) || ''; const add = {
  exec: '\n[IPv6 확장] show ipv6 route vrf A · show ipv6 route eigrp|isis · show ipv6 eigrp neighbors|topology|interfaces · show isis ipv6 · show bgp ipv6 unicast vrf A [summary] · show bgp vpnv6 unicast all [summary] · show ipv6 prefix-list · show route-map · ping vrf A 2001:db8::1',
  config: '\n[IPv6 확장] ipv6 route vrf A P/L NH · ipv6 router ospf N vrf A · ipv6 router eigrp ASN · ipv6 prefix-list NAME [seq N] permit|deny P/L [ge N] [le N] · route-map NAME permit|deny N · router isis → address-family ipv6 · router bgp → address-family ipv6 vrf A | vpnv6',
  'config-if': '\n[IPv6 확장] ipv6 eigrp ASN · ipv6 hello-interval eigrp ASN N · ipv6 hold-time eigrp ASN N · ipv6 router isis [tag] · delay N · (터널) tunnel mode ipv6ip · ipv6 address …',
  'config-rtr-eigrp6': 'eigrp router-id A.B.C.D · passive-interface IF|default · redistribute static|connected|ospf N|bgp ASN|isis|rip NAME [metric bw dly rel load mtu] [route-map RM] · default-metric bw dly rel load mtu · shutdown · exit',
  'config-isis-af6': 'redistribute static|connected|ospf N|eigrp N|bgp ASN [route-map RM] [level-1|level-2] · default-information originate · multi-topology · exit-address-family',
  'config-route-map': 'match ipv6 address prefix-list PL · match ipv6 address ACL · match tag N · set metric N · set metric-type type-1|type-2 · set local-preference N · set weight N · set tag N · set as-path prepend ASN… · exit',
  'config-rtr-ospf6': '\nredistribute … route-map RM · redistribute bgp ASN · redistribute eigrp ASN · redistribute isis' }[mode]; return h + (add || '') };
SPECS['config-subif'] = SPECS['config-if'];
})();
