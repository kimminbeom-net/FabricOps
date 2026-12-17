/* FabricOps · 랩 엔진 확장 5d — IPv6 2차 확장
   IPv6 underlay 터널(gre ipv6 · ipsec ipv6) · HSRP(v2)/VRRPv3 IPv6 · EIGRP named mode · VRF IS-IS(IPv6) · EIGRP/IS-IS 요약
   · route-map community/next-hop · NAT64(stateful · static) · EVPN type-5(IPv6 접두사, L3VNI) · type-2 IPv6 호스트 표시 */
'use strict';
(() => {
const W = window.PROTO6, { parse6, fmt6, norm6, pfx6, net6, in6, kind6, IP6, V6, canonIf, lpm, fp } = W;
const v6 = W.v6, U = W.U;
const ov = (mode, spec, fn) => { (SPECS[mode] = SPECS[mode] || []).unshift([spec, fn]) };
const P = x => ifObj(x.c, x.s);
const UP = s => String(s).toUpperCase();
const VRF6 = (c, v) => { const G = IP6(c); G.vrfs = G.vrfs || {}; return G.vrfs[v] = G.vrfs[v] || { routes: [], o3: null, rip: null, eig: null } };
const wrap = (mode, spec, fn) => { const L = SPECS[mode] || [], i = L.findIndex(q => q[0] === spec); if (i < 0) return false; const h = L[i][1]; L[i] = [spec, (a, x) => fn(a, x, h)]; return true };
const MU = (m, up) => { MODEUP[m] = up };
const secs = (tk, i) => { if (/^msec$/i.test(tk[i])) return +tk[i + 1] / 1000; return +tk[i] };

/* ================= 1. IPv6 underlay 터널: labCompute 2단계 ================= */
{ const _lc = labCompute; let busy = false;
  labCompute = function (t, failN = new Set(), failL = new Set()) {
    const r = _lc(t, failN, failL); if (busy || r._t6) return r;
    const has = Object.values(t.lab.cfg).some(c => Object.values(c.tuns || {}).some(tu => tu.m6 === 'gre6' || tu.m6 === 'ipsec6'));
    if (!has) { r._t6 = true; return r }
    busy = true; try { const R6 = v6(t, r), st = W.tun6State(t, r, R6); LABCM.delete(r.key); window._t6cur = st; const r2 = _lc(t, failN, failL); r2._t6 = true; r2._t6st = st; return r2 } finally { busy = false; window._t6cur = null } } }
ov('config-if', 'tunnel mode gre ipv6', (a, x) => { if (x.s.ctx?.kind !== 'tun') return '% 터널 인터페이스에서 쓰는 명령입니다'; const tu = P(x); if (x.neg) { delete tu.m6; x.ch(); return '' } tu.m6 = 'gre6'; tu.mode = 'gre'; x.ch(); return tu.dst6 ? '' : '% 주의: tunnel destination 에 IPv6 주소를 넣으세요' });
ov('config-if', 'tunnel mode ipsec ipv6', (a, x) => { if (x.s.ctx?.kind !== 'tun') return '% 터널 인터페이스에서 쓰는 명령입니다'; const tu = P(x); if (x.neg) { delete tu.m6; x.ch(); return '' } tu.m6 = 'ipsec6'; tu.mode = 'gre'; x.ch(); return '' });
ov('config-if', 'tunnel destination <ip>', (a, x) => { if (!String(a.ip).includes(':')) return null; if (x.s.ctx?.kind !== 'tun') return '% 터널 인터페이스에서 쓰는 명령입니다'; const pa = parse6(a.ip); if (pa == null) return '% IPv6 주소 형식 오류'; const tu = P(x); tu.dst6 = x.neg ? '' : fmt6(pa); x.ch(); return tu.m6 ? '' : '% 주의: IPv6 목적지는 tunnel mode gre ipv6 또는 tunnel mode ipsec ipv6 와 함께 씁니다' });
ov('config', 'crypto isakmp key <k> address ipv6 <p>', (a, x) => { const X = typeof X2 === 'function' ? X2(x) : (x.c.crypto = x.c.crypto || { isakmp: {}, keys: {}, ts: {}, prof: {} }); const pp = pfx6(a.p.includes('/') ? a.p : a.p + '/128'); if (!pp) return '% 사용법: crypto isakmp key 키 address ipv6 2001:db8::2/128 (또는 ::/0)'; X.keys6 = X.keys6 || {}; const k = fp(pp.a, pp.l); if (x.neg) delete X.keys6[k]; else X.keys6[k] = a.k; x.ch() });

/* ================= 2. HSRP(v2) · VRRPv3 IPv6 ================= */
const FH = (p, proto, g) => (p.v6?.fh || []).find(f => f.proto === proto && +f.grp === +g);
const mkFH = (p, proto, g) => { const v = V6(p); v.fh = v.fh || []; let f = FH(p, proto, g); if (!f) { f = { proto, grp: +g, vll: '', vgl: [], pri: 100, pre: proto === 'vrrp', track: [] }; v.fh.push(f) } v.on = true; return f };
ov('config-if', 'standby <g> ipv6 <a> [x]', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; if (x.neg) { if (p.v6?.fh) p.v6.fh = p.v6.fh.filter(f => !(f.proto === 'hsrp' && +f.grp === +a.g)); x.ch(); return '' }
  if ((p.hsrpVer || 1) !== 2 && (p.hsrp?.ver || 1) !== 2) return '% HSRP IPv6 는 standby version 2 가 먼저 필요합니다';
  if (p.hsrp && +p.hsrp.grp === +a.g && p.hsrp.vip) return '% 같은 그룹 번호를 IPv4 와 IPv6 에 함께 쓸 수 없습니다 (다른 그룹 번호 사용)';
  const f = mkFH(p, 'hsrp', a.g), w = a.a.toLowerCase();
  if (w === 'autoconfig') { f.vll = ''; x.ch(); return '' } const pa = parse6(w.split('/')[0]); if (pa == null) return '% 사용법: standby 1 ipv6 autoconfig | standby 1 ipv6 FE80::1 | standby 1 ipv6 2001:db8:1::1/64';
  if (kind6(pa) === 'll') f.vll = fmt6(pa); else { const pf = pfx6(w.includes('/') ? w : w + '/128'); f.vgl = [...new Set([...f.vgl, fp(pf.ip ?? pa, pf.l)])] } x.ch(); return '' });
const fhSet = (proto, fn) => (a, x) => { const p = P(x); if (!p) return null; const f = FH(p, proto, a.g); if (!f || (p[proto] && +p[proto].grp === +a.g)) return null; const r = fn(f, a, x); x.ch(); return r ?? '' };
for (const sp of ['standby <g> priority <p>']) ov('config-if', sp, fhSet('hsrp', (f, a, x) => { f.pri = x.neg ? 100 : Math.max(0, Math.min(255, +a.p)) }));
for (const sp of ['standby <g> preempt', 'standby <g> preempt <...>']) ov('config-if', sp, fhSet('hsrp', (f, a, x) => { f.pre = !x.neg }));
ov('config-if', 'standby <g> timers <...>', fhSet('hsrp', (f, a, x) => { const tk = a.restTk; if (x.neg) { delete f.hello; delete f.hold; return } const h = secs(tk, 0), j = /^msec$/i.test(tk[0]) ? 2 : 1, hd = secs(tk, j); if (!(h > 0 && hd > h)) return '% hold 는 hello 보다 커야 합니다'; f.hello = h; f.hold = hd }));
ov('config-if', 'standby <g> track <o> [~decrement] [n]', fhSet('hsrp', (f, a, x) => { f.track = f.track.filter(q => String(q.obj) !== String(a.o)); if (!x.neg) f.track.push({ obj: a.o, dec: +(a.n || 10) }) }));
// VRRPv3
ov('config', 'fhrp version vrrp v3', (a, x) => { x.c.vrrpV3 = !x.neg; x.ch() });
ov('config-if', 'vrrp <g> address-family ipv6', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; if (x.neg) { if (p.v6?.fh) p.v6.fh = p.v6.fh.filter(f => !(f.proto === 'vrrp' && +f.grp === +a.g)); x.ch(); return '' } mkFH(p, 'vrrp', a.g); x.s.mode = 'config-if-vrrp6'; x.s.ctx = { ...x.s.ctx, vr6: +a.g, up: { ...x.s.ctx } }; x.ch(); return x.c.vrrpV3 ? '' : '% 참고: 실제 IOS 는 fhrp version vrrp v3 가 먼저 필요합니다 (랩은 그대로 진행)' });
ov('config-if', 'vrrp <g> address-family ipv4', (a, x) => cmdRun(SPECS['config-if'], ['vrrp', a.g], x));
const VF = x => { const r = { ...x, s: { ...x.s, ctx: x.s.ctx.up } }; return FH(P(r), 'vrrp', x.s.ctx.vr6) };
SPECS['config-if-vrrp6'] = [
  ['address <a> [~primary]', (a, x) => { const f = VF(x); if (!f) return '% VRRP 그룹 없음'; const pa = parse6(a.a.split('/')[0]); if (pa == null) return '% IPv6 주소가 필요합니다'; if (kind6(pa) === 'll') { if (!a.primary && !x.neg) return '% link-local 주소는 primary 로 지정해야 합니다 (address FE80::1 primary)'; f.vll = x.neg ? '' : fmt6(pa) } else { const pf = pfx6(a.a.includes('/') ? a.a : a.a + '/128'), k = fp(pf.ip, pf.l); f.vgl = f.vgl.filter(q => q !== k); if (!x.neg) f.vgl.push(k) } x.ch() }],
  ['priority <p>', (a, x) => { const f = VF(x); f.pri = x.neg ? 100 : Math.max(1, Math.min(254, +a.p)); x.ch() }],
  ['preempt [...]', (a, x) => { const f = VF(x); f.pre = !x.neg; x.ch() }],
  ['timers advertise <...>', (a, x) => { const f = VF(x); const tk = a.restTk || []; f.adv = x.neg ? undefined : /^msec$/i.test(tk[0]) ? +tk[1] : +tk[0]; x.ch() }],
  ['track <o> [~decrement] [n]', (a, x) => { const f = VF(x); f.track = f.track.filter(q => String(q.obj) !== String(a.o)); if (!x.neg) f.track.push({ obj: a.o, dec: +(a.n || 10) }); x.ch() }],
  ['shutdown', (a, x) => { const f = VF(x); f.shut = !x.neg; x.ch() }], ['description <...>', () => ''], ['exit-vrrp', (a, x) => { x.s.mode = 'config-if'; x.s.ctx = x.s.ctx.up; return '' }]];
MU('config-if-vrrp6', 'config-if');
const fhRole = (R, id) => { const out = []; for (const k of Object.keys(R.IF).filter(q => R.base(q) === id)) for (const xx of R.IF[k]) for (const r of xx.fhr || []) out.push({ x: xx, r }); return out };
for (const [sp, proto] of [['show standby [~brief]', 'hsrp'], ['show vrrp [~brief]', 'vrrp']]) wrap('exec', sp, (a, x, h) => { const R = v6(x.t, x.C()), L = fhRole(R, x.id).filter(q => q.r.G.proto === proto); const base0 = h(a, x) || '';
  if (!L.length) return base0; const ad = vll => vll != null ? U(vll) : '(없음)';
  const lines = L.map(({ x: y, r }) => { const G = r.G, ot = G.mem.find(m => m.id !== y.id); return a.brief ? `${SIF(y.name).padEnd(11)}${String(G.grp).padEnd(5)}${String(r.pri).padEnd(5)}${(G.mem.find(m => m.x === y)?.f.pre ? 'P' : ' ').padEnd(2)}${r.role.padEnd(8)}${(r.role === 'Active' || r.role === 'Master' ? 'local' : U(G.act.x.ll)).padEnd(26)}${ad(G.vll)}`
    : `${longIf(y.name)} - Group ${G.grp} (version ${proto === 'hsrp' ? 2 : 3}, IPv6)\n  State is ${r.role}\n  Virtual IP address is ${ad(G.vll)}${G.vgl.length ? '\n  Secondary virtual IP address ' + G.vgl.map(q => UP(q)).join(', ') : ''}\n  Active virtual MAC address is ${proto === 'hsrp' ? '0005.73a0.' + G.grp.toString(16).padStart(4, '0') : '0000.5e00.02' + G.grp.toString(16).padStart(2, '0')}\n  Priority ${r.pri}${G.mem.find(m => m.x === y)?.f.track?.length ? ' (tracking)' : ''}\n  ${proto === 'hsrp' ? 'Active router is ' + (r.role === 'Active' ? 'local' : U(G.act.x.ll)) + ', Standby router is ' + (G.stb ? (G.stb.x === y ? 'local' : U(G.stb.x.ll)) : 'unknown') : 'Master Router is ' + (r.role === 'Master' ? 'local' : U(G.act.x.ll))}${G.bad.length ? '\n  % ' + G.bad.join(' · ') : ''}` });
  return base0 + (base0 ? '\n' : '') + (a.brief ? `\n[IPv6]\nInterface  Grp  Pri  P State   Active/Master             Virtual IP\n` : '\n') + lines.join('\n') });
// 수렴: PC(IPv6) 게이트웨이
W.hostConv6 = (C0, F, TL) => { const R = C0._v6R; if (!R) return null; const x = (R.IF[F] || []).find(q => q.up && q.dgw); if (!x) return null;
  if (x.dgw.fh) { const G = R.fh.find(g => g.key === x.dgw.fh); if (!G) return null; const sb = G.stb || G.mem[1];
    if (!sb) return { t: Infinity, why: `${G.proto === 'hsrp' ? 'HSRP' : 'VRRPv3'} IPv6 그룹 ${G.grp} 에 대기 라우터가 없음`, tl: TL };
    const f = G.act.f, s2 = sb.f; let hold, why;
    if (G.proto === 'hsrp') { hold = s2.hold ?? f.hold ?? 10; why = `HSRP(IPv6) hold ${hold}s 동안 hello 가 없으면 ${C0.cfg[sb.id]?.host || '대기 라우터'} 가 Active — 가상 link-local ${U(G.vll)} 를 이어받아 PC 의 기본 게이트웨이(RA)가 그대로 유지됨` }
    else { const adv = (s2.adv ?? f.adv ?? 1000) / 1000; hold = 3 * adv + (256 - sb.pri) * adv / 256; why = `VRRPv3(IPv6) master down interval(3×advertise ${adv}s + skew) ${hold.toFixed(2)}s 뒤 ${C0.cfg[sb.id]?.host || '백업'} 가 Master — 가상 link-local 유지` }
    TL.push({ t: hold, x: `${G.proto === 'hsrp' ? 'HSRP hold' : 'VRRPv3 master down'} 만료` }, { t: hold + 0.05, x: '새 Active/Master 가 Unsolicited NA · RA 전송' }); return { t: hold + 0.05, why, tl: TL } }
  if ((x.ra || []).length >= 2) { TL.push({ t: 30, x: 'Reachable Time 30s 만료' }, { t: 35, x: 'DELAY_FIRST_PROBE 5s' }, { t: 38, x: 'NS 3회 무응답 → 기본 라우터 목록에서 다음 RA 라우터 사용' }); return { t: 38, why: 'IPv6 NUD(이웃 도달 불가 감지)로 기본 라우터 장애를 알아챈 뒤 다른 RA 라우터로 전환 (최대 약 38s — HSRP/VRRPv3 를 쓰면 수 초)', tl: TL } }
  return { t: Infinity, why: 'PC 의 IPv6 기본 게이트웨이(RA 라우터)가 하나뿐 — HSRP/VRRPv3 IPv6 또는 두 번째 RA 라우터 없음', tl: TL } };
{ const _c = W.v6C; W.v6C = (t, C) => { const o = _c(t, C); o._v6R = v6(t, C); return o } }

/* ================= 3. EIGRP named mode · VRF IS-IS ================= */
ov('config', 'router eigrp <name>', (a, x) => { if (/^\d+$/.test(a.name)) return null; if (x.c.kind === 'host' || x.c.kind === 'switch') return '% 라우팅 장비가 아닙니다'; x.c.eigN = x.c.eigN || {};
  if (x.neg) { const N = x.c.eigN[a.name]; for (const af of N?.afs || []) { if (af.v === 6) { const G = af.vrf ? VRF6(x.c, af.vrf) : IP6(x.c); if (G.eig?.named === a.name) G.eig = null } else iosRun(x.s, [[`no router eigrp ${af.asn}`]]) } delete x.c.eigN[a.name]; x.ch(); return '' }
  x.c.eigN[a.name] = x.c.eigN[a.name] || { afs: [] }; x.s.mode = 'config-eigrp-n'; x.s.ctx = { en: a.name, up: null }; x.ch() });
SPECS['config-eigrp-n'] = [
  ['address-family <...>', (a, x) => { const tk = (a.restTk || []).map(w => w.toLowerCase()), raw = a.restTk || []; const v = tk[0] === 'ipv6' ? 6 : tk[0] === 'ipv4' ? 4 : 0; if (!v) return '% address-family ipv4|ipv6 [unicast] [vrf A] autonomous-system N';
    const vi = tk.indexOf('vrf'), vrf = vi >= 0 ? raw[vi + 1] : '', ai = tk.indexOf('autonomous-system'), asn = ai >= 0 ? +tk[ai + 1] : null; if (!asn) return '% autonomous-system 번호가 필요합니다'; if (vrf && !x.c.vrfs?.[vrf]) return `% VRF ${vrf} 가 없습니다`;
    const N = x.c.eigN[x.s.ctx.en]; N.afs = N.afs.filter(q => !(q.v === v && (q.vrf || '') === vrf));
    if (x.neg) { if (v === 6) { const G = vrf ? VRF6(x.c, vrf) : IP6(x.c); G.eig = null } x.ch(); return '' }
    N.afs.push({ v, vrf, asn });
    if (v === 6) { const G = vrf ? VRF6(x.c, vrf) : IP6(x.c); if (!G.eig || G.eig.named !== x.s.ctx.en) G.eig = { asn, named: x.s.ctx.en, rid: '', ifcfg: {}, redist: [], shut: false }; x.s.mode = 'config-eigrp-af6'; x.s.ctx = { en: x.s.ctx.en, vrf, asn, up: x.s.ctx }; x.ch(); return IP6(x.c).routing ? '' : '% 주의: ipv6 unicast-routing 이 꺼져 있습니다' }
    if (vrf) return '% 이 랩의 IPv4 EIGRP 는 VRF 를 지원하지 않습니다 (IPv6 address-family 는 가능)';
    const e = iosRun(x.s, [[`router eigrp ${asn}`]]); x.s.mode = 'config-eigrp-af4'; x.s.ctx = { en: x.s.ctx.en, asn, up: x.s.ctx }; x.ch(); return e[0] || '' }]];
MU('config-eigrp-n', 'config');
const EG = x => (x.s.ctx.vrf ? VRF6(x.c, x.s.ctx.vrf) : IP6(x.c)).eig;
SPECS['config-eigrp-af6'] = [
  ['eigrp router-id <id>', (a, x) => { if (ip2n(a.id) == null) return '% A.B.C.D 형식'; EG(x).rid = x.neg ? '' : a.id; x.ch() }],
  ['af-interface <ifn>', (a, x) => { const n = /^default$/i.test(a.ifn) ? 'default' : canonIf(x.c, a.ifn); if (!n) return '% 알 수 없는 인터페이스'; EG(x).ifcfg[n] = EG(x).ifcfg[n] || {}; x.s.mode = 'config-eigrp-afif'; x.s.ctx = { ...x.s.ctx, afif: n, up: x.s.ctx }; x.ch() }],
  ['topology base', (a, x) => { x.s.mode = 'config-eigrp-topo'; x.s.ctx = { ...x.s.ctx, up: x.s.ctx } }],
  ['shutdown', (a, x) => { EG(x).shut = !x.neg; x.ch() }],
  ['eigrp stub [...]', (a, x) => { EG(x).stub = !x.neg; x.ch() }], ['eigrp log-neighbor-changes', () => ''], ['metric <...>', () => ''],
  ['exit-address-family', (a, x) => { x.s.mode = 'config-eigrp-n'; x.s.ctx = x.s.ctx.up; return '' }]];
MU('config-eigrp-af6', 'config-eigrp-n');
const AI = x => EG(x).ifcfg[x.s.ctx.afif];
SPECS['config-eigrp-afif'] = [
  ['passive-interface', (a, x) => { AI(x).pas = !x.neg; x.ch() }], ['shutdown', (a, x) => { AI(x).shut = !x.neg; x.ch() }],
  ['summary-address <p> [ad]', (a, x) => { const pf = pfx6(a.p); if (!pf) return '% 사용법: summary-address 2001:db8::/48'; const k = fp(net6(pf.a, pf.l), pf.l), I = AI(x); I.sum = (I.sum || []).filter(q => q !== k); if (!x.neg) I.sum.push(k); x.ch() }],
  ['hello-interval <n>', (a, x) => { AI(x).hello = x.neg ? undefined : +a.n; x.ch() }], ['hold-time <n>', (a, x) => { AI(x).hold = x.neg ? undefined : +a.n; x.ch() }],
  ['authentication <...>', () => ''], ['bandwidth-percent <...>', () => ''], ['split-horizon', () => ''],
  ['exit-af-interface', (a, x) => { x.s.mode = 'config-eigrp-af6'; x.s.ctx = x.s.ctx.up; return '' }]];
MU('config-eigrp-afif', 'config-eigrp-af6');
const parseRd = (from, tk0) => { const allow = ['static', 'connected', 'ospf', 'rip', 'bgp', 'isis']; const f = allow.find(k => k.startsWith(String(from).toLowerCase())); if (!f) return { err: `% 재분배 대상: ${allow.join(' | ')}` };
  const tk = tk0.map(w => w.toLowerCase()), r = { from: f }; let i = 0; if (['ospf', 'bgp', 'rip', 'isis'].includes(f) && tk[0] && !['metric', 'route-map'].includes(tk[0])) { r.pid = tk0[0]; i = 1 }
  for (; i < tk.length; i++) { if (tk[i] === 'metric') { const n = []; while (/^\d+$/.test(tk[i + 1] || '')) n.push(+tk[++i]); if (n.length >= 2) r.metric = { bw: n[0], dly: n[1] } } else if (tk[i] === 'route-map') r.rm = tk0[++i] } return { r } };
SPECS['config-eigrp-topo'] = [
  ['redistribute <from> <...>', (a, x) => { const { r, err } = parseRd(a.from, a.restTk || []); if (err) return err; const g = EG(x); g.redist = (g.redist || []).filter(q => q.from !== r.from); if (!x.neg) g.redist.push(r); x.ch() }],
  ['default-metric <bw> <dly> <...>', (a, x) => { EG(x).dmetric = x.neg ? null : { bw: +a.bw, dly: +a.dly }; x.ch() }],
  ['variance <...>', () => ''], ['maximum-paths <...>', () => ''], ['distance <...>', () => ''], ['timers <...>', () => ''],
  ['exit-af-topology', (a, x) => { x.s.mode = 'config-eigrp-af6'; x.s.ctx = x.s.ctx.up; return '' }]];
MU('config-eigrp-topo', 'config-eigrp-af6');
// IPv4 address-family (named) → 기존 IPv4 EIGRP 로 옮김
const r4 = (x, line) => { const e = iosRun(x.s, [[`router eigrp ${x.s.ctx.asn}`, line]]); x.ch(); return e[0] || '' };
SPECS['config-eigrp-af4'] = [
  ['network <...>', (a, x) => r4(x, `${x.neg ? 'no ' : ''}network ${(a.restTk || []).join(' ')}`)],
  ['eigrp router-id <id>', (a, x) => r4(x, `${x.neg ? 'no ' : ''}eigrp router-id ${a.id}`)],
  ['af-interface <ifn>', (a, x) => { x.s.mode = 'config-eigrp-afif4'; x.s.ctx = { ...x.s.ctx, afif: a.ifn, up: x.s.ctx } }],
  ['topology base', (a, x) => { x.s.mode = 'config-eigrp-topo4'; x.s.ctx = { ...x.s.ctx, up: x.s.ctx } }],
  ['exit-address-family', (a, x) => { x.s.mode = 'config-eigrp-n'; x.s.ctx = x.s.ctx.up; return '' }], ['<...>', () => '']];
SPECS['config-eigrp-afif4'] = [['passive-interface', (a, x) => r4(x, `${x.neg ? 'no ' : ''}passive-interface ${x.s.ctx.afif}`)], ['exit-af-interface', (a, x) => { x.s.mode = 'config-eigrp-af4'; x.s.ctx = x.s.ctx.up; return '' }], ['<...>', () => '']];
SPECS['config-eigrp-topo4'] = [['redistribute <...>', (a, x) => r4(x, `${x.neg ? 'no ' : ''}redistribute ${(a.restTk || []).join(' ')}`)], ['exit-af-topology', (a, x) => { x.s.mode = 'config-eigrp-af4'; x.s.ctx = x.s.ctx.up; return '' }], ['<...>', () => '']];
MU('config-eigrp-af4', 'config-eigrp-n'); MU('config-eigrp-afif4', 'config-eigrp-af4'); MU('config-eigrp-topo4', 'config-eigrp-af4');
// 클래식 인터페이스 요약
ov('config-if', 'ipv6 summary-address eigrp <asn> <p> [ad]', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; const pf = pfx6(a.p); if (!pf) return '% 사용법: ipv6 summary-address eigrp 10 2001:db8::/48'; const v = V6(p), k = fp(net6(pf.a, pf.l), pf.l); v.eigSum = (v.eigSum || []).filter(q => q !== k); if (!x.neg) v.eigSum.push(k); x.ch() });
// VRF IS-IS
ov('config', 'router isis <tag>', (a, x) => { if (x.neg) { if (x.c.isisv) for (const [v, I] of Object.entries(x.c.isisv)) if (I.tag === a.tag) { delete x.c.isisv[v]; x.ch(); return '' } return null }
  const hit = Object.entries(x.c.isisv || {}).find(([, I]) => I.tag === a.tag); if (hit) { x.s.mode = 'config-isis-vrf'; x.s.ctx = { proto: 'isisv', vrf: hit[0], tag: a.tag, up: null }; return '' }
  x.s._isisPrev = x.c.isis ? JSON.parse(JSON.stringify(x.c.isis)) : null; x.s._isisTag = a.tag; return null });
ov('config-router-isis', 'vrf <v>', (a, x) => { if (!x.c.vrfs?.[a.v]) return `% VRF ${a.v} 가 없습니다`; const tag = x.s._isisTag || x.c.isis?.tag || ''; if (!tag) return '% VRF IS-IS 는 router isis <태그> 로 만든 프로세스에서 씁니다';
  x.c.isisv = x.c.isisv || {}; const cur = x.c.isis || {}; x.c.isisv[a.v] = { tag, net: cur.net || '', type: cur.type || 'level-1-2', passive: [], redist: [], v6: { redist: [] }, vrf: a.v };
  if (x.s._isisPrev) x.c.isis = x.s._isisPrev; else delete x.c.isis; x.s._isisPrev = null; x.s.mode = 'config-isis-vrf'; x.s.ctx = { proto: 'isisv', vrf: a.v, tag, up: null }; x.ch(); return '' });
const IV = x => x.c.isisv[x.s.ctx.vrf];
SPECS['config-isis-vrf'] = [
  ['net <n>', (a, x) => { if (!/^[0-9a-f]{2}(\.[0-9a-f]{4}){3,}\.00$/i.test(a.n)) return '% NET 형식 예: 49.0001.0000.0000.0001.00'; IV(x).net = x.neg ? '' : a.n; x.ch() }],
  ['is-type <t>', (a, x) => { const t = ['level-1', 'level-2-only', 'level-1-2'].find(k => k.startsWith(a.t.toLowerCase())); if (!t) return '% level-1 | level-2-only | level-1-2'; IV(x).type = x.neg ? 'level-1-2' : t; x.ch() }],
  ['passive-interface <ifn>', (a, x) => { const n = canonIf(x.c, a.ifn); if (!n) return '% 알 수 없는 인터페이스'; const I = IV(x); I.passive = I.passive.filter(q => q !== n); if (!x.neg) I.passive.push(n); x.ch() }],
  ['address-family ipv6 [x]', (a, x) => { IV(x).v6 = IV(x).v6 || { redist: [] }; x.s.mode = 'config-isis-vrf-af6'; x.s.ctx = { proto: 'isis6', vrf: x.s.ctx.vrf, up: x.s.ctx } }],
  ['metric-style <...>', () => ''], ['vrf <v>', () => ''], ['log-adjacency-changes [...]', () => ''], ['<...>', () => '% 이 VRF IS-IS 모드는 net · is-type · passive-interface · address-family ipv6 를 지원합니다']];
MU('config-isis-vrf', 'config');
const IS6 = x => x.s.ctx?.vrf ? x.c.isisv[x.s.ctx.vrf].v6 : x.c.isis.v6;
SPECS['config-isis-vrf-af6'] = SPECS['config-isis-af6']; MU('config-isis-vrf-af6', 'config-isis-vrf');
ov('config-isis-af6', 'summary-prefix <p> [lv]', (a, x) => { const pf = pfx6(a.p); if (!pf) return '% 사용법: summary-prefix 2001:db8::/48 [level-2]'; const g = IS6(x), k = fp(net6(pf.a, pf.l), pf.l); g.sum = (g.sum || []).filter(q => q.p !== k); if (!x.neg) g.sum.push({ p: k, lv: a.lv || 'level-2' }); x.ch() });

/* ================= 4. community · next-hop ================= */
ov('config', 'ip community-list <...>', (a, x) => { const tk = a.restTk || []; let i = 0; if (/^(standard|expanded)$/i.test(tk[0])) i = 1; const name = tk[i], act = (tk[i + 1] || '').toLowerCase(); if (!name || !['permit', 'deny'].includes(act)) return '% 사용법: ip community-list standard NAME permit 65000:100 [no-export]';
  const comms = tk.slice(i + 2).map(w => w.toLowerCase()); if (comms.some(w => !/^\d+:\d+$/.test(w) && !['no-export', 'no-advertise', 'local-as', 'internet'].includes(w))) return '% community 형식: AA:NN | no-export | no-advertise | local-as';
  x.c.clist = x.c.clist || {}; if (x.neg) { delete x.c.clist[name]; x.ch(); return '' } (x.c.clist[name] = x.c.clist[name] || []).push({ act, comms }); x.ch() });
const RE = x => (x.c.rmaps?.[x.s.ctx.rm] || []).find(e => e.seq === x.s.ctx.seq);
ov('config-route-map', 'set community <...>', (a, x) => { const e = RE(x); if (!e) return '% route-map 없음'; if (x.neg) { delete e.set.comm; delete e.set.commAdd; delete e.set.commNone; x.ch(); return '' } const tk = (a.restTk || []).map(w => w.toLowerCase());
  if (tk[0] === 'none') { e.set.commNone = true; delete e.set.comm; x.ch(); return '' } const add = tk.includes('additive'), cs = tk.filter(w => w !== 'additive');
  if (!cs.length || cs.some(w => !/^\d+:\d+$/.test(w) && !['no-export', 'no-advertise', 'local-as', 'internet'].includes(w))) return '% 사용법: set community 65000:100 [no-export] [additive]'; e.set.comm = cs; e.set.commAdd = add; delete e.set.commNone; x.ch() });
ov('config-route-map', 'match community <n> [...]', (a, x) => { const e = RE(x); if (!e) return '% route-map 없음'; if (x.neg) delete e.match.clist; else e.match.clist = a.n; x.ch(); return x.neg || x.c.clist?.[a.n] ? '' : `% 주의: ip community-list ${a.n} 이(가) 아직 없음` });
ov('config-route-map', 'set ipv6 next-hop <a>', (a, x) => { const e = RE(x); if (!e) return '% route-map 없음'; if (x.neg) { delete e.set.nh6; x.ch(); return '' } const pa = parse6(a.a); if (pa == null) return '% IPv6 주소가 필요합니다'; e.set.nh6 = fmt6(pa); x.ch() });

/* ================= 5. NAT64 ================= */
const N64 = c => c.nat64 = c.nat64 || { prefix: '', pools: {}, lists: [], st: [], st46: [] };
ov('config-if', 'nat64 enable', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; p.nat64 = !x.neg; x.ch() });
ov('config', 'nat64 prefix stateful <p>', (a, x) => { const pf = pfx6(a.p); if (!pf || ![32, 40, 48, 56, 64, 96].includes(pf.l)) return '% 사용법: nat64 prefix stateful 64:FF9B::/96 (길이 32·40·48·56·64·96 — 이 랩은 /96 내장 방식으로 계산)'; N64(x.c).prefix = x.neg ? '' : fp(pf.a, pf.l); x.ch(); return pf.l !== 96 ? '% 참고: 이 랩은 마지막 32비트에 IPv4 주소를 넣는 /96 방식으로 계산합니다' : '' });
ov('config', 'nat64 v4 pool <n> <a> <b>', (a, x) => { if (ip2n(a.a) == null || ip2n(a.b) == null) return '% 사용법: nat64 v4 pool POOL 203.0.113.10 203.0.113.20'; const N = N64(x.c); if (x.neg) delete N.pools[a.n]; else N.pools[a.n] = { a: a.a, b: a.b }; x.ch() });
ov('config', 'nat64 v6v4 list <acl> pool <n> [~overload]', (a, x) => { const N = N64(x.c); N.lists = N.lists.filter(q => q.acl !== a.acl); if (!x.neg) N.lists.push({ acl: a.acl, pool: a.n, ovl: !!a.overload }); x.ch(); return x.neg || x.c.ip6?.acls?.[a.acl] ? '' : `% 주의: ipv6 access-list ${a.acl} 이(가) 아직 없음` });
ov('config', 'nat64 v6v4 static <v6> <v4>', (a, x) => { if (parse6(a.v6) == null || ip2n(a.v4) == null) return '% 사용법: nat64 v6v4 static 2001:db8:1::10 203.0.113.50'; const N = N64(x.c); N.st = N.st.filter(q => q.v6 !== norm6(a.v6)); if (!x.neg) N.st.push({ v6: norm6(a.v6), v4: a.v4 }); x.ch() });
ov('config', 'nat64 v4v6 static <v4> <v6>', (a, x) => { if (parse6(a.v6) == null || ip2n(a.v4) == null) return '% 사용법: nat64 v4v6 static 203.0.113.60 2001:db8:1::60'; const N = N64(x.c); N.st46 = N.st46.filter(q => q.v4 !== a.v4); if (!x.neg) N.st46.push({ v4: a.v4, v6: norm6(a.v6) }); x.ch() });
window.NAT64TX = window.NAT64TX || {};
const txAdd = (t, dev, e) => { const L = (window.NAT64TX[t.id] = window.NAT64TX[t.id] || {})[dev] = (window.NAT64TX[t.id]?.[dev] || []); const k = JSON.stringify(e); if (!L.some(q => JSON.stringify(q) === k)) { L.push(e); if (L.length > 200) L.shift() } };
const emb = (pfx, v4) => { const pp = pfx6(pfx); return pp.a | BigInt(ip2n(v4) >>> 0) };
W.nat64Step = (X) => { const { t, C, R, cur, c, inX, e, pk, dst, dstA, st, steps, links, addNodes, failN, failL, fin, bs } = X; const N = c.nat64 || {};
  const v4dst = n2ip(Number(dstA & 0xffffffffn)); const D = m => { st.drop = m; return fin(false, m, cur) };
  if (!inX) return D('라우터가 스스로 보낸 패킷은 NAT64 로 변환하지 않음 (IPv6 호스트에서 보내세요)');
  if (!inX.ref.nat64) return D(`들어온 인터페이스 ${inX.name} 에 nat64 enable 이 없음`);
  let v4src = null, how = ''; const sm = (N.st || []).find(q => parse6(q.v6) === parse6(pk.src)); if (sm) { v4src = sm.v4; how = `static ${U(parse6(sm.v6))} ↔ ${sm.v4}` }
  else for (const L of N.lists || []) { const A = c.ip6?.acls?.[L.acl]; if (!A || W.aclEval6(A, pk).act !== 'permit') continue; const Pl = N.pools?.[L.pool]; if (!Pl) return D(`nat64 v4 pool ${L.pool} 이(가) 없음`); v4src = Pl.a; how = `ACL ${L.acl} → pool ${L.pool}${L.ovl ? ' overload' : ''}`; break }
  if (!v4src) return D(`NAT64 변환 규칙이 없음 — 출발지 ${pk.src} 가 nat64 v6v4 list/static 에 해당하지 않음`);
  st.route += `NAT64 ${U(e.p)}/${e.l} — 출발지 ${U(parse6(pk.src))} ⇒ ${v4src}, 목적지 ${U(dstA)} ⇒ ${v4dst} (${how})`;
  const u4 = labTrace(t, bs(cur), v4dst, { proto: pk.proto, src: v4src, dst: v4dst, port: pk.port }, failN, failL, {});
  const o4 = u4.steps[0]?.out, op = o4 && (C.IF[bs(cur)] || []).find(y => y.name === o4)?.ref;
  if (o4 && op && !op.nat64) return D(`IPv4 쪽 출구 ${o4} 에 nat64 enable 이 없음`);
  st.out = o4 || ''; if (u4.steps[0]?.acl) st.acl += (st.acl ? ' · ' : '') + u4.steps[0].acl; if (u4.steps[0]?.drop) st.drop = u4.steps[0].drop;
  for (const s of u4.steps.slice(1)) steps.push({ ...s, name: s.name }); for (const i of u4.links) links.push(i); addNodes(u4.nodes);
  const end = u4.steps[u4.steps.length - 1]?.dev; if (u4.ok) txAdd(t, bs(cur), { proto: pk.proto, v6s: pk.src, v6d: dst, v4s: v4src, v4d: v4dst, how });
  const r = fin(u4.ok, u4.ok ? undefined : 'NAT64 뒤 IPv4 구간: ' + u4.why, u4.at); r.nat64 = { dev: bs(cur), v4src, v4dst, v6src: pk.src, v6dst: dst, end }; return r };
const nat64Hit = (t, d) => { const pa = parse6(d); if (pa == null) return false; return Object.values(t.lab.cfg).some(c => { const pp = c.nat64?.prefix && pfx6(c.nat64.prefix); return pp && in6(pa, pp.a, pp.l) }) };
const st46 = (t, d) => { for (const [id, c] of Object.entries(t.lab.cfg)) for (const q of c.nat64?.st46 || []) if (q.v4 === d && c.nat64.prefix) return { id, c, q }; return null };
const poolTgt = (t, C, dev, ip) => { const y = (C.IF[dev] || []).find(z => z.up && z.ip && inPfx(ip, z.ip, z.len)); return y ? y.ip : ip };
{ const _lt = labTrace;   // IPv4 → IPv6 (v4v6 static)
  labTrace = function (t, srcId, dst, pk0, failN, failL, ...r) { const d = String(dst); if (d.includes(':') || pk0?.raw || r[0]?.raw) return _lt(t, srcId, dst, pk0, failN, failL, ...r); const m = st46(t, d); if (!m) return _lt(t, srcId, dst, pk0, failN, failL, ...r);
    const C = labCompute(t, failN, failL), tgt = poolTgt(t, C, m.id, d), u4 = _lt(t, srcId, tgt, { ...pk0, dst: tgt }, failN, failL, ...r);
    if (!(u4.ok || u4.at === m.id)) return u4; const last = u4.steps[u4.steps.length - 1]; const inIf = last?.inIf, ip = inIf && (C.IF[m.id] || []).find(y => y.name === inIf)?.ref;
    if (last && last.dev === m.id && ip && !ip.nat64) { last.drop = `들어온 인터페이스 ${inIf} 에 nat64 enable 이 없음`; return { ...u4, ok: false, why: last.drop, at: m.id } }
    const src6 = fmt6(emb(m.c.nat64.prefix, pk0.src)), u6 = W.trace6(t, m.id, m.q.v6, { proto: pk0.proto, src: src6, dst: m.q.v6, port: pk0.port, reply: pk0.reply }, failN, failL, {});
    if (last) { last.route = (last.route ? last.route + ' · ' : '') + `NAT64 (v4v6 static) ${d} ⇒ ${U(parse6(m.q.v6))}, 출발지 ${pk0.src} ⇒ ${U(parse6(src6))}`; last.drop = undefined }
    const steps = [...u4.steps, ...u6.steps.slice(1)], links = [...u4.links, ...u6.links], nodes = [...new Set([...u4.nodes, ...u6.nodes])];
    if (u6.ok) txAdd(t, m.id, { proto: pk0.proto, v6s: src6, v6d: m.q.v6, v4s: pk0.src, v4d: d, how: 'v4v6 static' });
    return { ok: u6.ok, why: u6.ok ? undefined : 'NAT64 뒤 IPv6 구간: ' + u6.why, steps, links, nodes, fw: u4.fw || new Set(), xl: u4.xl || {}, pk: pk0, at: u6.at, nat46: { dev: m.id, v4src: pk0.src, v4dst: d, v6src: src6, v6dst: m.q.v6, end: u6.steps[u6.steps.length - 1]?.dev } } } }
{ const _lp = labPing;
  labPing = function (t, srcId, dst, pk, fn, fl) { const d = String(dst);
    if (d.includes(':') && nat64Hit(t, d)) { const f = labTrace(t, srcId, d, pk, fn, fl); if (!f.ok) return { ok: false, fwd: f }; if (!f.nat64) return _lp(t, srcId, dst, pk, fn, fl);
      const N = f.nat64, C = labCompute(t, fn, fl), tgt = poolTgt(t, C, N.dev, N.v4src), r4 = labTrace(t, N.end, tgt, { proto: pk.proto, src: N.v4dst, dst: tgt, port: pk.port, reply: true }, fn, fl);
      const ok4 = r4.ok || r4.at === N.dev; const r6 = labTrace(t, N.dev, N.v6src, { proto: pk.proto, src: N.v6dst, dst: N.v6src, port: pk.port, reply: true }, fn, fl);
      const ret = { ok: ok4 && r6.ok, why: !ok4 ? 'NAT64 응답(IPv4 구간): ' + r4.why : r6.why, steps: [...r4.steps.filter(s => !(s.drop && s.dev === N.dev)), ...r6.steps], links: [...r4.links, ...r6.links], nodes: [...new Set([...r4.nodes, ...r6.nodes])], fw: new Set(), xl: {} };
      return { ok: ret.ok, fwd: f, ret } }
    if (!d.includes(':') && st46(t, d)) { const f = labTrace(t, srcId, d, pk, fn, fl); if (!f.ok || !f.nat46) return f.ok ? _lp(t, srcId, dst, pk, fn, fl) : { ok: false, fwd: f };
      const N = f.nat46, r6 = W.trace6(t, N.end, N.v6src, { proto: pk.proto, src: N.v6dst, dst: N.v6src, reply: true }, fn, fl, {}); const r4 = labTrace(t, N.dev, N.v4src, { proto: pk.proto, src: N.v4dst, dst: N.v4src, reply: true }, fn, fl);
      const ok6 = r6.ok || r6.at === N.dev; const ret = { ok: ok6 && r4.ok, why: !ok6 ? 'NAT64 응답(IPv6 구간): ' + r6.why : r4.why, steps: [...r6.steps.filter(s => !(s.drop && s.dev === N.dev)), ...r4.steps], links: [...r6.links, ...r4.links], nodes: [...new Set([...r6.nodes, ...r4.nodes])], fw: new Set(), xl: {} };
      return { ok: ret.ok, fwd: f, ret } }
    return _lp(t, srcId, dst, pk, fn, fl) } }
ov('exec', 'show nat64 translations [...]', (a, x) => { const L = window.NAT64TX[x.t.id]?.[x.id] || []; if (!x.c.nat64) return '% NAT64 가 설정되어 있지 않음';
  return 'Proto  Original IPv4         Translated IPv4\n       Translated IPv6       Original IPv6\n----------------------------------------------------------------------------\n' + (L.map(q => `${(q.proto || 'icmp').padEnd(7)}${q.v4d.padEnd(22)}${q.v4s}\n       ${UP(norm6(q.v6d)).padEnd(22)}${UP(norm6(q.v6s))}   (${q.how})`).join('\n') || '(변환 기록 없음 — IPv6 호스트에서 64:FF9B::<IPv4> 로 ping 해 보세요)') });
ov('exec', 'show nat64 statistics', (a, x) => { const N = x.c.nat64; if (!N) return '% NAT64 가 설정되어 있지 않음'; const ifs = Object.entries(x.c.ports).concat(Object.entries(x.c.subifs)).filter(([, p]) => p.nat64).map(([k]) => longIf(k)); const L = window.NAT64TX[x.t.id]?.[x.id] || [];
  return `NAT64 Statistics\n\nTotal active translations: ${L.length}\nNumber of interfaces configured for NAT64: ${ifs.length}\n${ifs.map(i => '  ' + i).join('\n')}\nStateful Prefix: ${N.prefix ? UP(N.prefix) : '(없음)'}\nPools: ${Object.entries(N.pools).map(([n, p]) => `${n} ${p.a}-${p.b}`).join(', ') || '(없음)'}\nv6v4 lists: ${N.lists.map(q => `${q.acl}→${q.pool}${q.ovl ? ' overload' : ''}`).join(', ') || '(없음)'}\nStatic: ${N.st.map(q => `${UP(q.v6)}⇒${q.v4}`).concat(N.st46.map(q => `${q.v4}⇒${UP(q.v6)}`)).join(', ') || '(없음)'}` });
ov('exec', 'show nat64 prefix stateful [...]', (a, x) => x.c.nat64?.prefix ? `Global Stateful Prefix: ${UP(x.c.nat64.prefix)}` : '% stateful prefix 없음');

/* ================= 6. EVPN type-5 · type-2 IPv6 ================= */
ov('config-vrf', 'vni <n>', (a, x) => { const V = x.c.vrfs[x.s.ctx.vrf]; if (!V) return '% VRF 없음'; if (x.neg) delete V.l3vni; else V.l3vni = +a.n; x.ch() });
ov('config-vrf', 'vnid <n> [...]', (a, x) => { const V = x.c.vrfs[x.s.ctx.vrf]; if (!V) return '% VRF 없음'; if (x.neg) delete V.l3vni; else V.l3vni = +a.n; x.ch() });
ov('config-nve', 'member vni <n> vrf <v>', (a, x) => { if (!x.c.vrfs?.[a.v]) return `% VRF ${a.v} 가 없습니다`; const X = x.c.vxlan; X.l3 = X.l3 || {}; if (x.neg) delete X.l3[a.n]; else { X.l3[a.n] = a.v; x.c.vrfs[a.v].l3vni = x.c.vrfs[a.v].l3vni || +a.n } x.ch(); return x.c.vrfs[a.v].l3vni === +a.n ? '' : `% 주의: vrf ${a.v} 의 vni 가 ${x.c.vrfs[a.v].l3vni} 로 다릅니다` });
ov('config-nve', 'member vni <n> associate-vrf', (a, x) => { const v = Object.entries(x.c.vrfs || {}).find(([, V]) => V.l3vni === +a.n)?.[0]; if (!v) return `% vni ${a.n} 을(를) 가진 VRF 가 없습니다 (vrf context/definition → vni ${a.n})`; const X = x.c.vxlan; X.l3 = X.l3 || {}; if (x.neg) delete X.l3[a.n]; else X.l3[a.n] = v; x.ch() });
ov('config-router-af', 'advertise l2vpn evpn', (a, x) => { if (x.s.ctx?.proto !== 'bgp' || !x.s.ctx.vrf) return '% address-family ipv6 vrf A 아래에서 쓰는 명령입니다'; if (x.s.ctx.af !== 'ipv6') return '% 이 랩은 IPv6 VRF 의 EVPN type-5 만 계산합니다'; const g = x.c.bgp.v6vrf = x.c.bgp.v6vrf || {}; const G = g[x.s.ctx.vrf] = g[x.s.ctx.vrf] || { nbrs: {}, nets: [], redist: [], aggr: [] }; G.evpn = !x.neg; x.ch() });
const evpnShow = (x) => { const R = v6(x.t, x.C()), V = R.vpn || {}, out = [];
  for (const [id, list] of Object.entries(V.evx || {})) { if (R.base(id) !== x.id) continue; for (const q of list) out.push(` *>  [5][${q.rd}][0][${q.l}][${U(q.p)}]/${q.l + 160}   (내보냄 · L3VNI ${q.vni} · RT ${q.rts.join(' ') || '없음'})`) }
  for (const [id, list] of Object.entries(V.inst || {})) { if (R.base(id) !== x.id) continue; for (const e of list) if (e.vpn.kind === 'evpn') out.push(` *>i [5][${e.vpn.rd}][0][${e.l}][${U(e.p)}]/${e.l + 160}   via VTEP ${e.vpn.peIp} (${R.cfg[e.vpn.pe].host}) · L3VNI ${e.vpn.vni} · RT ${e.vpn.rt}`) }
  const C = x.C(); for (const [vni, vv] of Object.entries(x.c.vxlan?.vnis || {})) { if (!vv.bgp) continue; const vl = Object.entries(x.c.vlanVni || {}).find(([, n]) => String(n) === vni)?.[0]; if (!vl) continue; const dom = C.D.f(`v:${x.id}:${vl}`);
    for (const [hid, xs] of Object.entries(R.IF)) for (const y of xs) if (y.up && y.dom === dom && R.cfg[hid].kind === 'host') for (const ad of y.addrs) if (ad.kind === 'global' || ad.kind === 'ula') out.push(` *>  [2][0][48][${y.mac}][128][${U(ad.a)}]/36   (L2VNI ${vni} · ${R.cfg[hid].host})`) }
  const ss = (V.sess || []).filter(s => s.a === x.id && s.evpn && !s.up); return out.length || ss.length ? `BGP L2VPN EVPN (IPv6)\n     Network                                              Next Hop / 설명\n${out.join('\n') || '(IPv6 EVPN 경로 없음)'}${ss.length ? '\n\n% EVPN 세션 상태:\n' + ss.map(s => `  ${s.ip} — ${s.why}`).join('\n') : ''}` : '' };
ov('exec', 'show bgp l2vpn evpn route-type <n>', (a, x) => { const s = evpnShow(x); return s ? s.split('\n').filter(l => !/^\s\*/.test(l) || l.includes(`[${a.n}]`)).join('\n') : '(IPv6 EVPN 경로 없음)' });
ov('exec', 'show bgp l2vpn evpn', (a, x) => evpnShow(x) || '(EVPN 경로 없음 — IPv4 EVPN 은 show nve peers · show bgp l2vpn evpn summary)');

/* ================= 표시용 IF 이름 ================= */
const SIF = n => (window.PROTO_SIF || (q => q))(n);

/* ================= running-config ================= */
const ifLines = (c, n, p) => { const L = [], v = p.v6; if (p.nat64) L.push(' nat64 enable'); if (p.m6 === 'gre6') L.push(' tunnel mode gre ipv6'); if (p.m6 === 'ipsec6') L.push(' tunnel mode ipsec ipv6'); if (p.dst6) L.push(` tunnel destination ${UP(p.dst6)}`);
  for (const q of v?.eigSum || []) L.push(` ipv6 summary-address eigrp ${v.eig || c.ip6?.eig?.asn || 1} ${UP(q)}`);
  for (const f of v?.fh || []) { if (f.proto === 'hsrp') { L.push(` standby ${f.grp} ipv6 ${f.vll ? UP(f.vll) : 'autoconfig'}`); for (const g of f.vgl) L.push(` standby ${f.grp} ipv6 ${UP(g)}`); if (f.pri !== 100) L.push(` standby ${f.grp} priority ${f.pri}`); if (f.pre) L.push(` standby ${f.grp} preempt`); if (f.hold) L.push(` standby ${f.grp} timers ${f.hello} ${f.hold}`); for (const k of f.track) L.push(` standby ${f.grp} track ${k.obj} decrement ${k.dec}`) }
    else { L.push(` vrrp ${f.grp} address-family ipv6`); if (f.vll) L.push(`  address ${UP(f.vll)} primary`); for (const g of f.vgl) L.push(`  address ${UP(g)}`); if (f.pri !== 100) L.push(`  priority ${f.pri}`); if (f.pre === false) L.push('  no preempt'); if (f.adv) L.push(`  timers advertise ${f.adv}`); for (const k of f.track) L.push(`  track ${k.obj} decrement ${k.dec}`); L.push(' exit-vrrp') } }
  return L };
const globalLines = c => { const L = []; if (c.vrrpV3) L.push('fhrp version vrrp v3');
  for (const [n, list] of Object.entries(c.clist || {})) for (const q of list) L.push(`ip community-list standard ${n} ${q.act} ${q.comms.join(' ')}`);
  const N = c.nat64; if (N) { if (N.prefix) L.push(`nat64 prefix stateful ${UP(N.prefix)}`); for (const [n, p] of Object.entries(N.pools)) L.push(`nat64 v4 pool ${n} ${p.a} ${p.b}`); for (const q of N.lists) L.push(`nat64 v6v4 list ${q.acl} pool ${q.pool}${q.ovl ? ' overload' : ''}`); for (const q of N.st) L.push(`nat64 v6v4 static ${UP(q.v6)} ${q.v4}`); for (const q of N.st46) L.push(`nat64 v4v6 static ${q.v4} ${UP(q.v6)}`); L.push('!') }
  for (const [nm, E] of Object.entries(c.eigN || {})) { L.push(`router eigrp ${nm}`); for (const af of E.afs) { if (af.v === 6) { const G = (af.vrf ? c.ip6?.vrfs?.[af.vrf] : c.ip6)?.eig; L.push(` !`, ` address-family ipv6 unicast${af.vrf ? ' vrf ' + af.vrf : ''} autonomous-system ${af.asn}`); if (G) { if (G.rid) L.push(`  eigrp router-id ${G.rid}`); for (const [k, I] of Object.entries(G.ifcfg || {})) { const sub = []; if (I.pas) sub.push('   passive-interface'); if (I.shut) sub.push('   shutdown'); for (const q of I.sum || []) sub.push(`   summary-address ${UP(q)}`); if (I.hello) sub.push(`   hello-interval ${I.hello}`); if (I.hold) sub.push(`   hold-time ${I.hold}`); if (sub.length) L.push(`  af-interface ${k === 'default' ? 'default' : longIf(k)}`, ...sub, '  exit-af-interface') } if ((G.redist || []).length || G.dmetric) { L.push('  topology base'); if (G.dmetric) L.push(`   default-metric ${G.dmetric.bw} ${G.dmetric.dly} 255 1 1500`); for (const r of G.redist) L.push(`   redistribute ${r.from}${r.pid ? ' ' + r.pid : ''}${r.metric ? ` metric ${r.metric.bw} ${r.metric.dly} 255 1 1500` : ''}${r.rm ? ' route-map ' + r.rm : ''}`); L.push('  exit-af-topology') } if (G.shut) L.push('  shutdown') } L.push(' exit-address-family') } else L.push(' !', ` address-family ipv4 unicast autonomous-system ${af.asn}`, '  (IPv4 설정은 router eigrp ' + af.asn + ' 로 표시)', ' exit-address-family') } L.push('!') }
  for (const [v, I] of Object.entries(c.isisv || {})) { L.push(`router isis ${I.tag}`, ` vrf ${v}`); if (I.net) L.push(` net ${I.net}`); if (I.type && I.type !== 'level-1-2') L.push(` is-type ${I.type}`); for (const n of I.passive || []) L.push(` passive-interface ${longIf(n)}`); if (I.v6) { L.push(' !', ' address-family ipv6'); for (const r of I.v6.redist || []) L.push(`  redistribute ${r.from}${r.pid ? ' ' + r.pid : ''}${r.rm ? ' route-map ' + r.rm : ''}`); for (const q of I.v6.sum || []) L.push(`  summary-prefix ${UP(q.p)} ${q.lv}`); if (I.v6.dio) L.push('  default-information originate'); L.push(' exit-address-family') } L.push('!') }
  return L };
const post = (txt, c) => { let L = txt.split('\n'); const blockEnd = i => { let j = i + 1; while (j < L.length && L[j].startsWith(' ')) j++; return j };
  for (const [v, V] of Object.entries(c.vrfs || {})) if (V.l3vni) { const i = L.findIndex(l => l === `vrf definition ${v}`); if (i >= 0) L.splice(i + 1, 0, ` vnid ${V.l3vni}`) }
  if (c.isis?.v6?.sum?.length) { const i = L.findIndex(l => l === ' address-family ipv6' && L.slice(0, L.indexOf(l)).reverse().find(q => !q.startsWith(' '))?.startsWith('router isis')); if (i >= 0) L.splice(i + 1, 0, ...c.isis.v6.sum.map(q => `  summary-prefix ${UP(q.p)} ${q.lv}`)) }
  if (c.vxlan?.l3) { const i = L.findIndex(l => /^interface nve/i.test(l)); if (i >= 0) L.splice(blockEnd(i), 0, ...Object.entries(c.vxlan.l3).map(([n, v]) => ` member vni ${n} vrf ${v}`)) }
  for (const [v, G] of Object.entries(c.bgp?.v6vrf || {})) if (G.evpn) { const i = L.findIndex(l => l === ` address-family ipv6 vrf ${v}`); if (i >= 0) L.splice(i + 1, 0, '  advertise l2vpn evpn') }
  return L.join('\n') };
window.protoCfgHooks.push({ ifLines, global: globalLines, post });
// 터널 소스에 IPv6 underlay 만 있는 경우 IPv4 running-config 의 tunnel destination 줄 보정 (IPv4 목적지 없음)

/* ================= 프롬프트 · 도움말 ================= */
const _prompt = labPromptIOS;
labPromptIOS = function (s) { const m = { 'config-if-vrrp6': '(config-if-vrrp)#', 'config-eigrp-n': '(config-router)#', 'config-eigrp-af6': '(config-router-af)#', 'config-eigrp-af4': '(config-router-af)#', 'config-eigrp-afif': '(config-router-af-interface)#', 'config-eigrp-afif4': '(config-router-af-interface)#', 'config-eigrp-topo': '(config-router-af-topology)#', 'config-eigrp-topo4': '(config-router-af-topology)#', 'config-isis-vrf': '(config-router)#', 'config-isis-vrf-af6': '(config-router-af)#' }[s.mode]; if (!m) return _prompt(s); const c = s.labT?.lab?.cfg[s.node.id]; return (c?.host || s.node.name) + m };
const _help = helpFor;
helpFor = function (mode) { const h = _help(mode) || ''; const add = {
  exec: '\n[IPv6 2차] show standby [brief] · show vrrp [brief] (IPv6 그룹 포함) · show nat64 translations|statistics · show bgp l2vpn evpn [route-type 5]',
  config: '\n[IPv6 2차] router eigrp NAME (named mode) · router isis TAG → vrf A · ip community-list standard N permit AA:NN · nat64 prefix stateful 64:FF9B::/96 · nat64 v4 pool P A B · nat64 v6v4 list ACL pool P overload · nat64 v6v4|v4v6 static … · crypto isakmp key K address ipv6 ::/0 · fhrp version vrrp v3',
  'config-if': '\n[IPv6 2차] standby version 2 → standby G ipv6 autoconfig|FE80::1|P/L · vrrp G address-family ipv6 · nat64 enable · ipv6 summary-address eigrp ASN P/L · (터널) tunnel mode gre ipv6|ipsec ipv6 · tunnel destination 2001:db8::2',
  'config-if-vrrp6': 'address FE80::1 primary · address 2001:db8::1/64 · priority N · preempt · timers advertise MSEC · track OBJ decrement N · exit-vrrp',
  'config-eigrp-n': 'address-family ipv6 unicast [vrf A] autonomous-system N · address-family ipv4 unicast autonomous-system N · exit',
  'config-eigrp-af6': 'eigrp router-id A.B.C.D · af-interface default|IF · topology base · shutdown · exit-address-family',
  'config-eigrp-afif': 'passive-interface · shutdown · summary-address P/L · hello-interval N · hold-time N · exit-af-interface',
  'config-eigrp-topo': 'redistribute static|connected|ospf N|bgp ASN [metric bw dly rel load mtu] [route-map RM] · default-metric … · exit-af-topology',
  'config-isis-vrf': 'net … · is-type … · passive-interface IF · address-family ipv6 · exit',
  'config-route-map': '\nset community AA:NN [no-export|no-advertise] [additive] · set community none · match community LIST · set ipv6 next-hop X',
  'config-isis-af6': '\nsummary-prefix P/L [level-1|level-2]' }[mode]; return h + (add || '') };
SPECS['config-subif'] = SPECS['config-if'];
})();
