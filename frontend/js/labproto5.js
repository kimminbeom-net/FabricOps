/* FabricOps · 랩 엔진 확장 5 — IPv6 (계산 엔진)
   주소(전역 · ULA · 링크 로컬 · EUI-64) · SLAAC/RA · DHCPv6(서버 · 릴레이) · 정적 경로 · RIPng
   OSPFv3(영역 · ABR · 스텁 · 외부 E1/E2 · 라우터 ID 필수 · 타이머/영역 불일치) · BGP IPv6(eBGP · iBGP · RR · next-hop-self · 집계)
   IPv6 ACL(암묵 ND 허용) · 홉 단위 패킷 추적(ND · ACL · 홉 리미트)
   IPv4 엔진의 L2 도메인 · 링크 상태 · 장애 주입을 그대로 쓰고, 그 위에 IPv6 계산을 얹습니다. 결과는 labCompute 결과(C._v6)에 붙어 캐시됩니다. */
'use strict';
(() => {
/* ================= 주소 계산 (BigInt) ================= */
const ALL = (1n << 128n) - 1n;
const mask6 = l => l <= 0 ? 0n : l >= 128 ? ALL : (ALL ^ ((1n << BigInt(128 - l)) - 1n));
const net6 = (a, l) => a & mask6(l);
const in6 = (a, p, l) => ((a ^ p) & mask6(l)) === 0n;
function parse6(s) {
  s = String(s ?? '').trim().toLowerCase();
  if (!s || !s.includes(':') || !/^[0-9a-f:.]+$/.test(s) || s.includes(':::')) return null;
  if (s.includes('.')) { const i = s.lastIndexOf(':'), n = ip2n(s.slice(i + 1)); if (n == null) return null; s = s.slice(0, i + 1) + (n >>> 16).toString(16) + ':' + (n & 0xffff).toString(16) }
  const d = s.split('::'); if (d.length > 2) return null;
  const pp = x => x === '' ? [] : x.split(':'), h = pp(d[0]), t = d.length === 2 ? pp(d[1]) : [];
  if (d.length === 1 && h.length !== 8) return null;
  if (d.length === 2 && h.length + t.length > 7) return null;
  const g = d.length === 2 ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  let n = 0n; for (const x of g) { if (!/^[0-9a-f]{1,4}$/.test(x)) return null; n = (n << 16n) | BigInt(parseInt(x, 16)) }
  return n
}
function fmt6(n) {
  const g = []; for (let i = 7; i >= 0; i--) g.push(Number((n >> BigInt(i * 16)) & 0xffffn));
  let bs = -1, bl = 0; for (let i = 0; i < 8;) { if (g[i] === 0) { let j = i; while (j < 8 && g[j] === 0) j++; if (j - i > bl) { bl = j - i; bs = i } i = j } else i++ }
  const hx = x => x.toString(16);
  return bl >= 2 ? g.slice(0, bs).map(hx).join(':') + '::' + g.slice(bs + bl).map(hx).join(':') : g.map(hx).join(':')
}
const norm6 = s => { const n = parse6(s); return n == null ? null : fmt6(n) };
function pfx6(s) { const m = String(s || '').trim().match(/^([0-9a-fA-F:.]+)\/(\d{1,3})$/); if (!m) return null; const a = parse6(m[1]), l = +m[2]; if (a == null || l > 128) return null; return { a: net6(a, l), l, ip: a } }
const kind6 = a => a === 0n ? 'unspec' : a === 1n ? 'loopback' : (a >> 118n) === 0x3fan ? 'll' : (a >> 120n) === 0xffn ? 'mc' : (a >> 121n) === 0x7en ? 'ula' : 'global';
const iid = mac => { const h = String(mac).replace(/\./g, ''); const b = [0, 2, 4, 6, 8, 10].map(i => parseInt(h.slice(i, i + 2), 16)); b[0] ^= 2; let n = 0n; for (const x of [b[0], b[1], b[2], 0xff, 0xfe, b[3], b[4], b[5]]) n = (n << 8n) | BigInt(x); return n };
const LLP = 0xfe80n << 112n;
const fp = (a, l) => `${fmt6(a)}/${l}`;
const K = (a, l) => `${a}/${l}`;
const upper = s => s.toUpperCase();
window.PROTO6 = { parse6, fmt6, norm6, pfx6, net6, in6, kind6, iid, mask6 };

/* ================= 설정 모델 ================= */
const V6 = p => p.v6 || (p.v6 = { on: false, addrs: [], ll: null, auto: false, autoDef: true, raSup: false, raLife: 1800, m: false, o: false, pfx: [], ain: '', aout: '', o3: null, rip: '', dh: null });
const IP6 = c => c.ip6 || (c.ip6 = { routing: false, routes: [], o3: null, rip: null, dgw: '', pools: {}, acls: {} });
const has6 = p => !!(p && p.v6 && (p.v6.on || p.v6.addrs.length || p.v6.ll || p.v6.auto || p.v6.dh));
const ifnOfCtx = ctx => !ctx ? '' : ctx.kind === 'po' ? 'Port-channel' + ctx.name : ctx.kind === 'svi' ? 'Vlan' + ctx.name : ctx.kind === 'loop' ? 'Loopback' + ctx.name : ctx.name;
const canonIf = (c, raw) => { const r = resolveIf(c, String(raw || '')); if (!r) return null; return r.kind === 'port' || r.kind === 'sub' ? r.name : r.kind === 'po' ? 'Port-channel' + r.name : r.kind === 'svi' ? 'Vlan' + r.name : r.kind === 'loop' ? 'Loopback' + r.name : r.kind === 'tun' ? 'Tunnel' + r.name : r.name };
const ifMac = (id, c, name) => c.kind === 'host' ? macOf(id) : macOf(id + ':' + name);
const areaNum = s => { s = String(s); if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) { const n = ip2n(s); return n == null ? null : n } return /^\d+$/.test(s) ? +s : null };
const areaStr = n => n == null ? '-' : String(n);
const AD6 = { L: 0, C: 0, ND: 2, S: 1, eB: 20, O: 110, R: 120, iB: 200 };
window.PROTO6.IP6 = IP6; window.PROTO6.V6 = V6; window.PROTO6.has6 = has6; window.PROTO6.canonIf = canonIf; window.PROTO6.ifnOfCtx = ifnOfCtx;

/* ================= VRF 보기 · 정책(prefix-list · route-map) ================= */
const base = id => String(id).split('%')[0];
const vrfOf = id => { const s = String(id), i = s.indexOf('%'); return i < 0 ? '' : s.slice(i + 1) };
const refsOf = c => [...Object.values(c.ports || {}), ...Object.values(c.pos || {}), ...Object.values(c.svis || {}), ...Object.values(c.subifs || {}), ...Object.values(c.loops || {}), ...Object.values(c.tuns || {})];
function mkView(C) {
  const vcfg = {};
  for (const [id, c] of Object.entries(C.cfg)) { vcfg[id] = c; if (!c.vrfs || c.kind === 'host' || c.kind === 'switch') continue;
    for (const v of Object.keys(c.vrfs)) {
      const used = refsOf(c).some(p => (p.vrf || '') === v && has6(p)) || c.ip6?.vrfs?.[v] || c.bgp?.v6vrf?.[v]; if (!used) continue;
      const VR = c.ip6?.vrfs?.[v] || {}, vc = Object.create(c);
      vc.ip6 = { routing: !!c.ip6?.routing, routes: VR.routes || [], o3: VR.o3 || null, rip: VR.rip || null, eig: VR.eig || null, pools: c.ip6?.pools || {}, acls: c.ip6?.acls || {}, pl: c.ip6?.pl || {}, dgw: '', vrfs: {} };
      vc.bgp = c.bgp ? { asn: c.bgp.asn, rid: c.bgp.rid, nbrs: {}, v6: c.bgp.v6vrf?.[v] || null } : null;
      vc.isis = c.isisv?.[v] || null; vc._vrf = v; vc._base = id; vcfg[id + '%' + v] = vc } }
  return vcfg
}
function plMatch(c, name, p, l) {
  const L = c.ip6?.pl?.[name]; if (!L) return { ok: false, why: `prefix-list ${name} 없음` };
  for (const e of L.slice().sort((a, b) => a.seq - b.seq)) { const pp = pfx6(e.p); if (!pp) continue; if (!in6(p, pp.a, pp.l) || l < pp.l) continue;
    const lo = e.ge ?? (e.le != null ? pp.l : pp.l), hi = e.le ?? (e.ge != null ? 128 : pp.l); if (l < lo || l > hi) continue; return { ok: e.act === 'permit', seq: e.seq } }
  return { ok: false, why: '암시적 deny' }
}
function rmApply(c, name, r) {
  const M = c.rmaps?.[name]; if (!M) return null;
  for (const e of M.slice().sort((a, b) => a.seq - b.seq)) { const m = e.match || {}; let hit = true;
    if (m.pl6 && !plMatch(c, m.pl6, r.p, r.l).ok) hit = false;
    if (hit && m.acl6) { const A = c.ip6?.acls?.[m.acl6]; hit = !!A && A.ents.some(q => !q.remark && q.act === 'permit' && (q.s?.any || in6(r.p, pfx6(q.s.ip + '/' + q.s.l).a, q.s.l))) }
    if (hit && m.tag != null && (r.tag ?? null) !== m.tag) hit = false;
    if (hit && m.clist) { const CL = c.clist?.[m.clist] || []; let ok = false; for (const q of CL) { if (q.comms.every(z => (r.comm || []).includes(z))) { ok = q.act === 'permit'; break } } if (!ok) hit = false }
    if (!hit) continue; return e.act === 'deny' ? null : { ...(e.set || {}), seq: e.seq } }
  return null
}
window.PROTO6.plMatch = plMatch; window.PROTO6.rmApply = rmApply; window.PROTO6.base = base; window.PROTO6.vrfOf = vrfOf;

/* ================= 인터페이스 목록 (IPv6 주소가 있는 것) ================= */
function ifs6(t, C, id) {
  const bid = base(id), vr = vrfOf(id), c = C.cfg[id], D = C.D, failN = C.failN, failL = C.failL, out = []; if (!c || failN.has(bid)) return out;
  const lk = lid => t.links.findIndex(l => l.id === lid);
  const physUp = ifn => {
    const m = String(ifn).match(/^Port-channel(\d+)$/); if (m) return !!D.po[bid]?.[m[1]]?.up && !c.pos[m[1]]?.shut;
    const p = c.ports[ifn]; if (!p || p.shut || !p.link || p.chg) return false; const i = lk(p.link); if (i < 0 || failL.has(i)) return false;
    const l = t.links[i], peer = l.a === bid ? l.b : l.a; if (failN.has(peer)) return false; const pp = portOf(t, peer, p.link); return !!pp && !pp.p.shut
  };
  const af6 = !vr || !!c.vrfs?.[vr]?.af6;
  const L2 = [...Object.entries(c.ports).filter(([, p]) => !p.chg), ...Object.entries(c.pos || {}).map(([n, p]) => ['Port-channel' + n, p])];
  const add = (name, p, key, up, extra) => { if (!has6(p) || (p.vrf || '') !== vr) return;
    if (!af6) { C._v6notes.push(`${c.host} ${name}: vrf definition ${vr} 에 address-family ipv6 이 없어 IPv6 가 동작하지 않음`); return }
    out.push({ id, name, ref: p, v6: p.v6, key, up, dom: D.f(key), ...extra }) };
  for (const [k, p] of Object.entries(c.ports)) if (!p.chg && p.mode === 'routed') add(k, p, `p:${bid}:${k}`, physUp(k));
  for (const [n, p] of Object.entries(c.pos || {})) if (p.mode === 'routed') add('Port-channel' + n, p, `p:${bid}:Port-channel${n}`, physUp('Port-channel' + n));
  for (const [k, s] of Object.entries(c.subifs)) add(k, s, `s:${bid}:${k}`, !s.shut && !!s.vlan && physUp(s.parent));
  for (const [v, s] of Object.entries(c.svis)) add('Vlan' + v, s, `v:${bid}:${v}`, !s.shut && L2.some(([k, p]) => physUp(k) && ((p.mode === 'access' && +p.vlan === +v) || (p.mode === 'trunk' && (+p.native === +v || p.allowed === 'all' || p.allowed.includes(+v))))));
  for (const [k, s] of Object.entries(c.loops)) add('Loopback' + k, s, `lo:${bid}:${k}`, !s.shut, { loop: true });
  for (const T of C.tun || []) { if (T.id !== bid) continue; const x0 = T.x; let up = x0.up, why = x0.tun.why || '';
    if (up && x0.tun.peer) { const pt = (C.tun || []).find(q => q.id === x0.tun.peer.dev && q.x.name === x0.tun.peer.name); if (pt && (pt.x.ref.m6 || 'gre') !== (x0.ref.m6 || 'gre')) { up = false; why = `터널 모드 불일치 (${x0.ref.m6 || 'gre'} ↔ ${pt.x.ref.m6 || 'gre'})` } }
    add(x0.name, x0.ref, x0.key, up, { tunX: x0, tunWhy: why }) }
  for (const x of out) { x.mac = ifMac(bid, C.cfg[bid], x.name); x.addrs = []; const v = x.v6;
    const llA = v.ll ? parse6(v.ll) : (LLP | iid(x.mac)); x.ll = llA;
    for (const a of v.addrs) { const pa = parse6(a.a); if (pa == null) continue; const full = a.eui ? net6(pa, a.l) | iid(x.mac) : pa; x.addrs.push({ a: full, l: a.l, kind: kind6(full), src: a.eui ? 'eui' : 'cfg', cfg: a }) } }
  return out
}

/* ================= 전체 계산 ================= */
const SRC = { rip: ['R'], ospf: ['O', 'OI', 'OE1', 'OE2'], eigrp: ['D', 'EX'], isis: ['I1', 'I2', 'IA'], bgp: ['B'] };
function v6Compute(t, C0) {
  const vcfg = mkView(C0), C = Object.create(C0); C.cfg = vcfg; C._v6notes = [];
  const cfg = vcfg, ids = Object.keys(cfg), R = { cfg, base, vrfOf, IF: {}, rib: {}, rib0: {}, owner: new Map(), ll: new Map(), ospf: {}, rip: {}, eig: {}, isis: {}, bgp: { sess: {}, best: {}, bad: {} }, dh: {}, ra: {}, notes: C._v6notes, vpn: {} };
  const fwd = id => { const c = cfg[id]; return c.kind !== 'host' && c.kind !== 'switch' && !!c.ip6?.routing };
  R.fwd = fwd;
  for (const id of ids) R.IF[id] = ifs6(t, C, id);
  const byDom = {}; for (const id of ids) for (const x of R.IF[id]) if (x.up) (byDom[x.dom] = byDom[x.dom] || []).push(x);
  /* ---- HSRP(v2) · VRRPv3 IPv6 선출 — 가상 link-local 을 활성 라우터가 가짐 ---- */
  R.fh = []; { const grp = {};
    const trk = (c, id, tr) => { let d = 0; for (const k of tr || []) { const T = c.tracks?.[k.obj ?? k.ifn]; const ifn = T ? T.ifn : k.ifn; const up = [...(C.IF[base(id)] || []), ...R.IF[id]].some(y => y.name === ifn && y.up); if (!up) d += +k.dec || 10 } return d };
    for (const id of ids) for (const x of R.IF[id]) { x.fhr = []; if (!x.up) continue; for (const f of x.v6.fh || []) { const k = x.dom + '|' + f.proto + '|' + f.grp; (grp[k] = grp[k] || []).push({ id, x, f, pri: Math.max(1, (f.pri ?? 100) - trk(cfg[id], id, f.track)) }) } }
    for (const [k, L] of Object.entries(grp)) { const hi = a => a.x.addrs.find(q => q.kind === 'global' || q.kind === 'ula')?.a ?? a.x.ll;
      L.sort((a, b) => b.pri - a.pri || (hi(b) > hi(a) ? 1 : hi(b) < hi(a) ? -1 : 0)); const f0 = L[0].f;
      const vll = f0.vll ? parse6(f0.vll) : f0.proto === 'hsrp' ? (0xfe80n << 112n) | 0x0005_73ffn << 32n | 0xfea0_0000n | BigInt(f0.grp & 0xffff) : null;
      const G = { key: k, proto: f0.proto, grp: f0.grp, dom: L[0].x.dom, vll, vgl: [...new Set(L.flatMap(a => a.f.vgl || []))], mem: L, act: L[0], stb: L[1] || null, bad: [] };
      if (vll == null) G.bad.push('VRRPv3 IPv6 는 address FE80::… primary (가상 link-local) 가 필요함');
      if (L.some(a => (a.f.vll || '') !== (f0.vll || ''))) G.bad.push('그룹 구성원끼리 가상 link-local 주소가 다름');
      R.fh.push(G); L.forEach((a, i) => a.x.fhr.push({ G, role: i === 0 ? (f0.proto === 'hsrp' ? 'Active' : 'Master') : i === 1 && f0.proto === 'hsrp' ? 'Standby' : f0.proto === 'hsrp' ? 'Listen' : 'Backup', pri: a.pri })) } }
  /* ---- RA 발신자 → SLAAC · 기본 경로 ---- */
  const ras = {}; for (const id of ids) if (fwd(id)) for (const x of R.IF[id]) {
    if (!x.up || x.v6.raSup || x.loop || x.tunX) continue; const pf = new Map(); const fa = (x.fhr || []).find(r => r.role === 'Active' || r.role === 'Master'); if ((x.fhr || []).length && !fa) continue;
    for (const a of x.addrs) if ((a.kind === 'global' || a.kind === 'ula') && a.l === 64) pf.set(K(net6(a.a, 64), 64), { p: net6(a.a, 64), l: 64, A: true, L: true });
    for (const q of x.v6.pfx || []) { const pp = pfx6(q.p); if (pp) pf.set(K(pp.a, pp.l), { p: pp.a, l: pp.l, A: !q.noauto, L: !q.offlink }) }
    if (!pf.size && !x.v6.m && !x.v6.o) continue; (ras[x.dom] = ras[x.dom] || []).push({ id, x, ll: fa?.G.vll ?? x.ll, vfh: fa ? fa.G : null, pfx: [...pf.values()], life: +(x.v6.raLife ?? 1800), M: !!x.v6.m, O: !!x.v6.o })
  }
  R.ras = ras;
  for (const id of ids) { const c = cfg[id]; for (const x of R.IF[id]) {
    x.ra = []; x.dgw = null; x.onlink = []; if (!x.up) continue; const v = x.v6;
    const listen = v.auto || v.dh || (c.kind === 'host' && v.auto); if (!listen) continue;
    for (const ra of (ras[x.dom] || []).filter(r => r.id !== id).sort((p, q) => p.id < q.id ? -1 : 1)) {
      x.ra.push(ra);
      for (const pf of ra.pfx) { if (pf.L) x.onlink.push(pf); if (v.auto && pf.A && pf.l === 64) { const a = net6(pf.p, 64) | iid(x.mac); if (!x.addrs.some(y => y.a === a)) x.addrs.push({ a, l: 64, kind: kind6(a), src: 'slaac', from: ra.id }) } }
      if (!x.dgw && ra.life > 0 && (c.kind === 'host' || v.autoDef !== false)) x.dgw = { ip: ra.ll ?? ra.x.ll, from: ra.id, ifn: x.name, fh: ra.vfh ? ra.vfh.key : null }
    } } }
  /* ---- 중복 주소 검사 (DAD) ---- */
  { const all = []; for (const id of ids) for (const x of R.IF[id]) { x.dup = []; if (!x.up) continue; for (const a of x.addrs) all.push({ x, a, ts: a.cfg?.ts ?? 0 }) }
    all.sort((p, q) => p.ts - q.ts); const seen = new Map();
    for (const { x, a } of all) { if (a.kind === 'll') continue; const k = a.a + '|' + x.dom; if (seen.has(k) && seen.get(k) !== x) { x.dup.push(a); x.addrs = x.addrs.filter(q => q !== a) } else seen.set(k, x) } }
  /* ---- 소유자 ---- */
  const ownKey = (a, dom) => a + '|' + (kind6(a) === 'll' ? dom : '');
  R.own = (a, dom) => (R.owner.get(ownKey(a, dom)) || []).filter(o => dom == null || o.x.dom === dom);
  R.ownAny = a => R.owner.get(ownKey(a, '')) || [];
  const reown = () => { R.owner = new Map(); for (const id of ids) for (const x of R.IF[id]) { if (!x.up) continue;
    const vx = []; for (const r of x.fhr || []) if ((r.role === 'Active' || r.role === 'Master') && r.G.vll != null) { vx.push(r.G.vll); for (const g of r.G.vgl) { const pa = pfx6(g) || (parse6(g) != null ? { a: parse6(g) } : null); if (pa) vx.push(pa.a) } }
    for (const a of [...x.addrs.map(y => y.a), x.ll, ...vx]) { const k = ownKey(a, x.dom); (R.owner.get(k) || R.owner.set(k, []).get(k)).push({ id, x, a }) } } };
  reown();
  const sel = list => { const best = new Map(); for (const e of list) { const k = K(e.p, e.l), b = best.get(k); if (!b || e.ad < b.ad || (e.ad === b.ad && e.m < b.m)) best.set(k, { ...e, nhs: e.nhs.slice() }); else if (e.ad === b.ad && e.m === b.m && e.src !== 'C' && e.src !== 'L') for (const h of e.nhs) if (!b.nhs.some(y => y.ip === h.ip && y.ifn === h.ifn)) b.nhs.push(h) } return [...best.values()].sort((a, b) => b.l - a.l || (a.p < b.p ? -1 : 1)) };
  R.sel = sel;
  const lpmIn = (list, a) => { let b = null; for (const e of list) if (in6(a, e.p, e.l) && (!b || e.l > b.l)) b = e; return b };
  const ifOf = (id, name) => R.IF[id].find(x => x.name === name);
  const redists = id => { const g = cfg[id].ip6, n = r => typeof r === 'string' ? { from: r } : r; return [...(g?.o3?.redist || []), ...(g?.eig?.redist || []), ...(g?.rip?.redist || []).map(n), ...(cfg[id].isis?.v6?.redist || [])] };
  const needP2 = ids.some(id => redists(id).some(r => ['bgp', 'ospf', 'eigrp', 'isis', 'rip'].includes(r.from)));
  let prevCand = null, cand, conn, staticOK;
  for (let pass = 0; pass < (needP2 ? 2 : 1); pass++) {
    R.ospf = {}; R.rip = {}; R.eig = {}; R.isis = {}; R.bgp = { sess: {}, best: {}, bad: {} }; R.vpn = {};
    cand = {}; for (const id of ids) cand[id] = [];
    const E = (id, e) => { cand[id].push(e); return e };
    conn = {};
    for (const id of ids) { conn[id] = [];
      for (const x of R.IF[id]) { if (!x.up) continue;
        for (const a of x.addrs) { if (a.kind !== 'global' && a.kind !== 'ula') continue;
          const e = a.l < 128 ? { p: net6(a.a, a.l), l: a.l, src: 'C', ad: 0, m: 0, nhs: [{ ip: null, ifn: x.name }] } : { p: a.a, l: 128, src: 'C', ad: 0, m: 0, nhs: [{ ip: null, ifn: x.name }] };
          if (!conn[id].some(y => y.p === e.p && y.l === e.l)) { E(id, e); conn[id].push(e) }
          E(id, { p: a.a, l: 128, src: 'L', ad: 0, m: 0, nhs: [{ ip: null, ifn: x.name }], local: true }) }
        for (const pf of x.onlink) if (!conn[id].some(y => y.p === pf.p && y.l === pf.l)) { const e = { p: pf.p, l: pf.l, src: 'C', ad: 0, m: 0, nhs: [{ ip: null, ifn: x.name }], ra: true }; E(id, e); conn[id].push(e) } } }
    staticOK = {};
    const resolveStatic = (id, r, listForRec) => {
      const nh = r.nh ? parse6(r.nh) : null, p = pfx6(r.p + '/' + r.l); if (!p) return null;
      if (r.ifn === 'Null0') return { p: p.a, l: p.l, src: 'S', ad: r.ad || 1, m: 0, nhs: [{ ip: null, ifn: 'Null0' }] };
      if (r.ifn) { const x = ifOf(id, r.ifn); if (!x || !x.up) return null; return { p: p.a, l: p.l, src: 'S', ad: r.ad || 1, m: 0, nhs: [{ ip: nh, ifn: r.ifn }] } }
      if (nh == null || kind6(nh) === 'll') return null;
      const e = lpmIn(conn[id], nh);
      if (e && !(e.p === p.a && e.l === p.l)) return { p: p.a, l: p.l, src: 'S', ad: r.ad || 1, m: 0, nhs: [{ ip: nh, ifn: e.nhs[0].ifn }] };
      if (listForRec) { const e2 = lpmIn(listForRec.filter(y => !y.local && !(y.p === p.a && y.l === p.l)), nh); if (e2 && e2.nhs[0]) return { p: p.a, l: p.l, src: 'S', ad: r.ad || 1, m: 0, nhs: [{ ip: e2.nhs[0].ip ? nh : nh, ifn: e2.nhs[0].ifn, rec: true }], vpn: e2.vpn } }
      return null
    };
    for (const id of ids) { const c = cfg[id]; staticOK[id] = [];
      for (const r of c.ip6?.routes || []) { const e = resolveStatic(id, r, null); if (e) { E(id, e); staticOK[id].push(e) } }
      if (c.kind === 'host' && c.ip6?.dgw && !R.IF[id].some(x => x.dgw)) { const g = parse6(c.ip6.dgw); const x = g != null && R.IF[id].find(y => y.up && (kind6(g) === 'll' || y.addrs.some(a => in6(g, net6(a.a, a.l), a.l)))); if (x) E(id, { p: 0n, l: 0, src: 'S', ad: 1, m: 0, nhs: [{ ip: g, ifn: x.name }] }) }
      for (const x of R.IF[id]) if (x.dgw) E(id, { p: 0n, l: 0, src: 'ND', ad: 2, m: 0, nhs: [{ ip: x.dgw.ip, ifn: x.name }], ra: x.dgw.from }) }
    /* NAT64 접두사 (stateful) — NVI0 로 받아 IPv4 로 변환 */
    for (const id of ids) { if (vrfOf(id)) continue; const N = cfg[id].nat64; if (!N?.prefix || !fwd(id)) continue; const pp = pfx6(N.prefix); if (!pp) continue; if (!refsOf(cfg[id]).some(q => q.nat64)) continue; E(id, { p: pp.a, l: pp.l, src: 'N', ad: 0, m: 0, nhs: [{ ip: null, ifn: 'NVI0' }], nat64: true }) }
    /* 재분배 원천 · 정책 */
    const srcR = (id, from, skipIf) => {
      if (from === 'static') return (staticOK[id] || []).map(e => ({ p: e.p, l: e.l, m: 0, via: e.nhs[0]?.ifn }));
      if (from === 'connected') { const o = []; for (const x of R.IF[id]) { if (!x.up || (skipIf && skipIf(x))) continue; for (const a of x.addrs) if (a.kind === 'global' || a.kind === 'ula') o.push({ p: a.l < 128 ? net6(a.a, a.l) : a.a, l: a.l, m: 0, via: x.name }) } return o }
      const codes = SRC[from]; if (!codes) return [];
      const pool = sel([...(prevCand?.[id] || []), ...cand[id]]).filter(e => codes.includes(e.src));
      return pool.filter(e => from !== 'bgp' || e.vpn || e.bgp?.ebgp || cfg[id].bgp?.redistInternal).map(e => ({ p: e.p, l: e.l, m: e.m, tag: e.tag, via: e.nhs[0]?.ifn }))
    };
    const pol = (id, rm, list) => !rm ? list.map(e => ({ ...e })) : list.map(e => { const s = rmApply(cfg[id], rm, e); return s && { ...e, set: s } }).filter(Boolean);
    const X = { srcR, pol, sel, cand, conn, staticOK, E, byDom, ids, fwd };
    /* RIPng */
    for (const id of ids) { const c = cfg[id], P = c.ip6?.rip; if (!P || !fwd(id)) continue; R.rip[id] = { nm: P.name || '', ifs: R.IF[id].filter(x => x.up && x.v6.rip), adj: [] } }
    for (const [id, r] of Object.entries(R.rip)) for (const x of r.ifs) for (const y of byDom[x.dom] || []) { if (y.id === id || !R.rip[y.id] || !y.v6.rip) continue; r.adj.push({ x, y, nb: y.id }) }
    { const tbl = {}; for (const id of Object.keys(R.rip)) { tbl[id] = new Map();
        for (const x of R.rip[id].ifs) for (const a of x.addrs) { if (a.kind !== 'global' && a.kind !== 'ula') continue; const pp = a.l < 128 ? net6(a.a, a.l) : a.a; tbl[id].set(K(pp, a.l), { p: pp, l: a.l, m: 1, nhs: [], own: true }) }
        const P = cfg[id].ip6.rip; for (const r0 of P.redist || []) { const rd = typeof r0 === 'string' ? { from: r0 } : r0; for (const e of pol(id, rd.rm, srcR(id, rd.from, x => !!x.v6.rip))) if (e.l !== 0 || rd.from !== 'static') tbl[id].set(K(e.p, e.l), { p: e.p, l: e.l, m: Math.min(15, e.set?.metric ?? rd.m ?? 1), nhs: [], own: true }) }
        if (P.dio) tbl[id].set(K(0n, 0), { p: 0n, l: 0, m: 1, nhs: [], own: true }) }
      const OWN = {}; for (const id of Object.keys(tbl)) OWN[id] = new Map(tbl[id]);
      const sig = M => [...M].map(([k, e]) => `${k}:${e.m}:${e.nhs.map(h => h.via + h.ifn).sort().join(',')}`).sort().join('|');
      for (let it = 0; it < 20; it++) { let ch = false; const NT = {};
        for (const [id, r] of Object.entries(R.rip)) { const M = new Map(OWN[id]);
          for (const ad of r.adj) for (const [k, e] of tbl[ad.nb]) { const m = Math.min(16, e.m + 1); if (m >= 16) continue; if (e.nhs.some(h => h.via === id)) continue;
            const cur = M.get(k), hop = { ip: ad.y.ll, ifn: ad.x.name, via: ad.nb }; if (cur?.own) continue;
            if (!cur || m < cur.m) M.set(k, { p: e.p, l: e.l, m, nhs: [hop] }); else if (m === cur.m && !cur.nhs.some(h => h.ip === hop.ip && h.ifn === hop.ifn)) cur.nhs.push(hop) }
          NT[id] = M; if (sig(M) !== sig(tbl[id])) ch = true }
        for (const id of Object.keys(NT)) tbl[id] = NT[id]; if (!ch) break }
      for (const [id, m] of Object.entries(tbl)) for (const e of m.values()) if (!e.own && e.nhs.length) E(id, { p: e.p, l: e.l, src: 'R', ad: 120, m: e.m, nhs: e.nhs.map(h => ({ ip: h.ip, ifn: h.ifn })) }) }
    /* OSPFv3 · EIGRPv6 · IS-IS */
    ospf3(t, C, R, cand, conn, staticOK, byDom, ids, fwd, E, X);
    eigrp6(t, C, R, X);
    isis6(t, C, R, X);
    for (const id of ids) R.rib0[id] = sel(cand[id]);
    /* 정적 경로 재귀 해석 */
    for (const id of ids) { const c = cfg[id]; let add = false;
      for (const r of c.ip6?.routes || []) { if (r.ifn) continue; const p = pfx6(r.p + '/' + r.l); if (!p || staticOK[id].some(e => e.p === p.a && e.l === p.l && e.nhs.some(h => h.ip === parse6(r.nh)))) continue; const e = resolveStatic(id, r, R.rib0[id]); if (e) { cand[id].push(e); staticOK[id].push(e); add = true } }
      if (add) R.rib0[id] = sel(cand[id]) }
    /* BGP · VPNv6 */
    bgp6(t, C, R, cand, ids, null);
    const imp = vpn6(t, C0, C, R, ids);
    if (imp.any) { for (const id of ids) cand[id] = cand[id].filter(e => e.src !== 'B'); const keepS = R.bgp; R.bgp = { sess: {}, best: {}, bad: {} }; bgp6(t, C, R, cand, ids, imp.extra); R.vpn = keepS.vpn || R.vpn;
      for (const [id, list] of Object.entries(imp.inst)) for (const e of list) cand[id].push(e) }
    R.vpn = imp;
    for (const id of ids) R.rib[id] = sel(cand[id]);
    prevCand = cand;
  }
  /* ---- DHCPv6 ---- */
  dhcp6(t, C, R, ids, fwd);
  reown();
  return R
}

/* ================= 공용: 다익스트라 · IPv4 라우터 ID ================= */
function spfG(adj, root) { const dist = new Map([[root, { d: 0, fh: [] }]]), done = new Set();
  for (;;) { let u = null, ud = Infinity; for (const [k, v] of dist) if (!done.has(k) && v.d < ud) { u = k; ud = v.d } if (u == null) break; done.add(u);
    for (const e of adj.get(u) || []) { const nd = ud + e.cost, fh = u === root ? [{ ip: e.y.ll, ifn: e.x.name }] : dist.get(u).fh, cur = dist.get(e.to);
      if (!cur || nd < cur.d) dist.set(e.to, { d: nd, fh: fh.slice() }); else if (nd === cur.d) for (const h of fh) if (!cur.fh.some(q => q.ip === h.ip && q.ifn === h.ifn)) cur.fh.push(h) } }
  return dist }
const v4rid = (C, id) => { const xs = (C.IF[base(id)] || []).filter(x => x.up && x.ip && (x.vrf || '') === vrfOf(id)); const pick = l => l.sort((a, b) => ip2n(b.ip) - ip2n(a.ip))[0]?.ip; return pick(xs.filter(x => x.loop)) || pick(xs.slice()) || null };

/* ================= EIGRPv6 ================= */
function eigrp6(t, C, R, X) {
  const cfg = C.cfg, P = {}, { ids, fwd, E, byDom, srcR, pol } = X;
  for (const id of ids) { const c = cfg[id], g = c.ip6?.eig, IC = n => ({ ...(g?.ifcfg?.default || {}), ...(g?.ifcfg?.[n] || {}) }), ifs = g?.named ? R.IF[id].filter(x => !IC(x.name).shut).map(x => (x._eigAsn = g.asn, x)) : R.IF[id].filter(x => x.v6.eig != null);
    if (!g && !ifs.length) continue;
    const mk = off => { R.eig[id] = { id, g, off, ifs: [], adj: [], diag: [], topo: new Map() } };
    if (!fwd(id)) { mk('ipv6 unicast-routing 이 꺼져 있어 동작하지 않음'); continue }
    if (!g) { mk(`ipv6 router eigrp ${ifs[0].v6.eig} 가 없음 (인터페이스에만 ipv6 eigrp 설정됨)`); continue }
    if (g.shut) { mk('EIGRPv6 프로세스가 shutdown 상태 — ipv6 router eigrp 아래에서 no shutdown'); continue }
    const rid = g.rid || v4rid(C, id); if (!rid) { mk('router-id 를 정할 수 없음 — IPv4 주소가 없으면 eigrp router-id 를 지정해야 함'); continue }
    const pas = new Set((g.passive || []).map(n => canonIf(c, n))), diag = [];
    for (const x of ifs) if (!g.named && +x.v6.eig !== +g.asn) diag.push({ k: x.name, why: `인터페이스는 ipv6 eigrp ${x.v6.eig} 인데 프로세스는 AS ${g.asn}` });
    const en = ifs.filter(x => x.up && (g.named || +x.v6.eig === +g.asn)).map(x => ({ x, pas: g.named ? !!IC(x.name).pas : g.passiveDef ? !(g.nopas || []).map(n => canonIf(c, n)).includes(x.name) : pas.has(x.name), sum: g.named ? (IC(x.name).sum || []) : (x.v6.eigSum || []), hold: g.named ? IC(x.name).hold : x.v6.eigHold }));
    P[id] = R.eig[id] = { id, g, rid, asn: +g.asn, ifs: en, adj: [], diag, topo: new Map() } }
  const md = (id, x) => { const k = ifCostOf(t, base(id), { ref: { bw: x.ref.bw }, name: x.name, loop: !!x.loop, tun: x.tunX ? 1 : null }, 'eigrp'); return { bw: k.bw, dly: x.ref.delay ?? k.delay } };
  const metric = (bw, dly) => 256 * (Math.floor(1e7 / Math.max(1, bw * 1000)) + dly);
  R.eigMetric = metric;
  for (const [id, r] of Object.entries(P)) for (const a of r.ifs) { if (a.pas || a.x.loop) continue;
    for (const y of byDom[a.x.dom] || []) { const o = P[y.id]; if (!o || y.id === id) continue; const b = o.ifs.find(z => z.x === y); if (!b) continue;
      const nm = `${cfg[id].host}:${a.x.name} ↔ ${cfg[y.id].host}:${y.name}`;
      if (b.pas) { r.diag.push({ k: nm, why: `${cfg[y.id].host} ${y.name} 이(가) passive-interface` }); continue }
      if (o.asn !== r.asn) { r.diag.push({ k: nm, why: `AS 번호 불일치 (${r.asn} ↔ ${o.asn})` }); continue }
      r.adj.push({ a, y, b, nb: y.id, hold: b.hold ?? 15 }) } }
  const T = {};
  for (const [id, r] of Object.entries(P)) { T[id] = new Map();
    for (const e of r.ifs) for (const ad of e.x.addrs) { if (ad.kind !== 'global' && ad.kind !== 'ula') continue; const m = md(id, e.x), p = ad.l < 128 ? net6(ad.a, ad.l) : ad.a; T[id].set(K(p, ad.l), { p, l: ad.l, bw: m.bw, dly: m.dly, ext: false, nhs: [], own: true }) }
    for (const rd of r.g.redist || []) { const igp = !['static', 'connected'].includes(rd.from), dm = rd.metric || r.g.dmetric;
      if (igp && !dm) { r.diag.push({ k: 'redistribute ' + rd.from, why: '재분배 메트릭이 없어 광고하지 않음 — redistribute … metric 대역폭 지연 신뢰도 부하 MTU 또는 default-metric 필요' }); continue }
      for (const e of pol(id, rd.rm, srcR(id, rd.from, x => x.v6.eig != null))) { const k = K(e.p, e.l); if (T[id].has(k)) continue; let bw, dly;
        if (dm) { bw = dm.bw / 1000; dly = dm.dly } else { const x = R.IF[id].find(y => y.name === e.via); const m = x ? md(id, x) : { bw: 1000, dly: 10 }; bw = m.bw; dly = m.dly }
        T[id].set(k, { p: e.p, l: e.l, bw, dly, ext: true, nhs: [], own: true, tag: e.set?.tag }) } } }
  const sig = M => [...M].map(([k, e]) => `${k}:${e.bw}:${e.dly}:${e.ext}:${e.nhs.map(h => h.via + h.ifn).sort().join(',')}`).sort().join('|');
  const advOf = ad => { const sums = (ad.b?.sum || []).map(q => pfx6(q)).filter(Boolean); if (!sums.length) return T[ad.nb]; const out = new Map();
    for (const [k, e] of T[ad.nb]) { if (sums.some(q => e.l > q.l && in6(e.p, q.a, q.l))) continue; out.set(k, e) }
    for (const q of sums) { const cs = [...T[ad.nb].values()].filter(e => e.l > q.l && in6(e.p, q.a, q.l) && !e.nhs.some(h => h.via === ad.a.x.id)); if (!cs.length) continue; const b0 = cs.reduce((a, b) => metric(b.bw, b.dly) < metric(a.bw, a.dly) ? b : a); out.set(K(q.a, q.l), { p: q.a, l: q.l, bw: b0.bw, dly: b0.dly, ext: false, nhs: [], own: true, sum: true }) }
    return out };
  const OWN = {}; for (const id of Object.keys(T)) OWN[id] = new Map(T[id]);
  for (let it = 0; it < 60; it++) { const NT = {}; let ch = false;
    for (const [id, r] of Object.entries(P)) { const M = new Map(OWN[id]);
      for (const ad of r.adj) { const m = md(id, ad.a.x);
        for (const [k, e] of advOf(ad)) { if (e.nhs.some(h => h.via === id)) continue; const cur = M.get(k); if (cur?.own) continue;
          const bw = Math.min(e.bw, m.bw), dly = e.dly + m.dly, met = metric(bw, dly), hop = { ip: ad.y.ll, ifn: ad.a.x.name, via: ad.nb };
          if (!cur || (cur.ext && !e.ext) || (cur.ext === e.ext && met < metric(cur.bw, cur.dly))) M.set(k, { p: e.p, l: e.l, bw, dly, ext: e.ext, nhs: [hop], tag: e.tag });
          else if (cur.ext === e.ext && met === metric(cur.bw, cur.dly) && !cur.nhs.some(h => h.ip === hop.ip && h.ifn === hop.ifn)) cur.nhs.push(hop) } }
      NT[id] = M; if (sig(M) !== sig(T[id])) ch = true }
    for (const id of Object.keys(NT)) T[id] = NT[id]; if (!ch) break }
  for (const [id, r] of Object.entries(P)) { const done = new Set(); for (const q0 of r.ifs) for (const z of q0.sum || []) { const q = pfx6(z); if (!q || done.has(z)) continue; const cs = [...T[id].values()].filter(e => e.l > q.l && in6(e.p, q.a, q.l)); if (!cs.length) continue; done.add(z); const b0 = cs.reduce((a, b) => metric(b.bw, b.dly) < metric(a.bw, a.dly) ? b : a); E(id, { p: q.a, l: q.l, src: 'D', ad: 5, m: metric(b0.bw, b0.dly), nhs: [{ ip: null, ifn: 'Null0' }], sum: true }); r.topo.set(K(q.a, q.l), { p: q.a, l: q.l, fd: metric(b0.bw, b0.dly), ext: false, own: true, paths: [], sum: true }) } }
  for (const [id, r] of Object.entries(P)) for (const [k, e] of T[id]) { const fd = metric(e.bw, e.dly), paths = [];
    for (const ad of r.adj) { const ne = T[ad.nb].get(k); if (!ne || ne.nhs.some(h => h.via === id)) continue; const m = md(id, ad.a.x), met = metric(Math.min(ne.bw, m.bw), ne.dly + m.dly), rdv = metric(ne.bw, ne.dly);
      const succ = !e.own && e.nhs.some(h => h.via === ad.nb && h.ifn === ad.a.x.name); paths.push({ ip: ad.y.ll, ifn: ad.a.x.name, nb: ad.nb, met, rd: rdv, succ, fs: !succ && rdv < fd }) }
    r.topo.set(k, { p: e.p, l: e.l, fd, ext: e.ext, own: !!e.own, paths });
    if (!e.own && e.nhs.length && !(r.ifs.some(q => (q.sum || []).some(z => { const pp = pfx6(z); return pp && pp.a === e.p && pp.l === e.l })))) E(id, { p: e.p, l: e.l, src: e.ext ? 'EX' : 'D', ad: e.ext ? 170 : 90, m: fd, nhs: e.nhs.map(h => ({ ip: h.ip, ifn: h.ifn })), tag: e.tag, fs: paths.some(q => q.fs) }) }
}

/* ================= IS-IS (IPv6) ================= */
function isis6(t, C, R, X) {
  const cfg = C.cfg, { ids, fwd, E, byDom, srcR, pol } = X, P = {};
  const lvSet = s => s === 'level-1' ? [1] : s === 'level-2-only' ? [2] : [1, 2];
  const netP = n => { const p = String(n || '').toLowerCase().split('.'); if (p.length < 6 || p[p.length - 1] !== '00') return null; return { area: p.slice(0, -4).join('.'), sys: p.slice(-4, -1).join('.') } };
  for (const id of ids) { const c = cfg[id], I = c.isis, ifs = R.IF[id].filter(x => x.v6.isis?.on);
    if (!ifs.length) continue;
    const mk = off => { R.isis[id] = { id, off, ifs: [], adj: [], diag: [] } };
    if (!fwd(id)) { mk('ipv6 unicast-routing 이 꺼져 있어 동작하지 않음'); continue } if (!I) { mk('router isis 가 없음'); continue }
    const net = netP(I.net); if (!net) { mk('NET 미설정 또는 형식 오류 (예: net 49.0001.0000.0000.0001.00)'); continue }
    const pas = new Set((I.passive || []).map(n => canonIf(c, n))), lv = lvSet(I.type);
    P[id] = R.isis[id] = { id, I, net, lv, ifs: ifs.filter(x => x.up).map(x => ({ x, pas: pas.has(x.name) || !!x.loop, ct: lvSet(x.ref.isis?.ct || 'level-1-2').filter(l => lv.includes(l)) })), adj: [], diag: [] } }
  const met = (x, L) => { const m = x.ref.isis?.metric || {}; return +(m[L] ?? m.all ?? 10) };
  const G = { 1: new Map(), 2: new Map() }, ens = (L, id) => G[L].get(id) || G[L].set(id, []).get(id);
  for (const id of Object.keys(P)) { ens(1, id); ens(2, id) }
  for (const [id, r] of Object.entries(P)) for (const a of r.ifs) { if (a.pas) continue;
    for (const y of byDom[a.x.dom] || []) { const o = P[y.id]; if (!o || y.id === id) continue; const b = o.ifs.find(z => z.x === y); if (!b || b.pas) continue;
      const nm = `${cfg[id].host}:${a.x.name} ↔ ${cfg[y.id].host}:${y.name}`; let why = ''; const lv = [];
      if (r.net.sys === o.net.sys) why = `시스템 ID 중복 (${r.net.sys})`;
      else if ((a.x.ref.isis?.pw || '') !== (y.ref.isis?.pw || '')) why = 'hello 암호(isis password) 불일치';
      else { if (a.ct.includes(1) && b.ct.includes(1) && r.net.area === o.net.area) lv.push(1); if (a.ct.includes(2) && b.ct.includes(2)) lv.push(2);
        if (!lv.length) why = a.ct.includes(1) && b.ct.includes(1) && r.net.area !== o.net.area ? `L1 인접은 같은 영역만 가능 (${r.net.area} ≠ ${o.net.area})` : '레벨 불일치' }
      if (why) { if (!r.diag.some(d => d.k === nm)) r.diag.push({ k: nm, why }); continue }
      for (const L of lv) ens(L, id).push({ to: y.id, cost: met(a.x, L), x: a.x, y });
      r.adj.push({ a, y, nb: y.id, lv }) } }
  const own = (r, L) => { const o = []; for (const e of r.ifs) if (e.ct.includes(L) || (e.pas && r.lv.includes(L))) for (const ad of e.x.addrs) if (ad.kind === 'global' || ad.kind === 'ula') o.push({ p: ad.l < 128 ? net6(ad.a, ad.l) : ad.a, l: ad.l, m: met(e.x, L) }); return o };
  const ext = id => { const r = P[id], o = []; for (const rd of r.I.v6?.redist || []) for (const e of pol(id, rd.rm, srcR(id, rd.from, x => !!x.v6.isis?.on))) o.push({ p: e.p, l: e.l, m: e.set?.metric ?? rd.m ?? 0 }); if (r.I.v6?.dio && r.lv.includes(2)) o.push({ p: 0n, l: 0, m: 0 }); return o };
  const T = {}; for (const id of Object.keys(P)) T[id] = new Map();
  const rk = s => ({ I1: 0, I2: 1, IA: 2 })[s];
  const put = (id, e) => { const k = K(e.p, e.l), cur = T[id].get(k);
    if (!cur || rk(e.src) < rk(cur.src) || (rk(e.src) === rk(cur.src) && e.m < cur.m)) T[id].set(k, e); else if (cur.src === e.src && cur.m === e.m) for (const h of e.nhs) if (!cur.nhs.some(q => q.ip === h.ip && q.ifn === h.ifn)) cur.nhs.push(h) };
  const L1db = {};
  const sumL2 = (s, list) => { const S = (P[s].I.v6?.sum || []).filter(q => q.lv !== 'level-1').map(q => ({ ...pfx6(q.p), q })).filter(q => q.a != null); if (!S.length) return list; const out = [];
    for (const e of list) if (!S.some(q => e.l > q.l && in6(e.p, q.a, q.l))) out.push(e);
    for (const q of S) { const cs = list.filter(e => e.l > q.l && in6(e.p, q.a, q.l)); if (cs.length) out.push({ p: q.a, l: q.l, m: Math.min(...cs.map(e => e.m)) }) } return out };
  for (const [id, r] of Object.entries(P)) { if (!r.lv.includes(1)) continue; const d = spfG(G[1], id); L1db[id] = [];
    for (const [s, v] of d) { const o = P[s]; if (!o.lv.includes(1)) continue; const ps = own(o, 1).concat(!o.lv.includes(2) ? ext(s) : []);
      for (const q of ps) { L1db[id].push({ ...q, m: q.m + v.d }); if (s !== id) put(id, { p: q.p, l: q.l, src: 'I1', m: v.d + q.m, nhs: v.fh.map(h => ({ ...h })) }) } } }
  const att = new Set(Object.keys(P).filter(id => P[id].lv.includes(2) && P[id].lv.includes(1) && G[2].get(id).length));
  for (const [id, r] of Object.entries(P)) { if (!r.lv.includes(2)) continue; const d = spfG(G[2], id);
    for (const [s, v] of d) { if (s === id) continue; const o = P[s]; const ps = own(o, 2).concat(sumL2(s, ext(s).concat(o.lv.includes(1) ? (L1db[s] || []) : [])));
      for (const q of ps) put(id, { p: q.p, l: q.l, src: 'I2', m: v.d + q.m, nhs: v.fh.map(h => ({ ...h })) }) } }
  for (const [id, r] of Object.entries(P)) { if (r.lv.includes(2)) continue; const d = spfG(G[1], id); let best = null;
    for (const [s, v] of d) if (s !== id && att.has(s) && (!best || v.d < best.v.d)) best = { s, v };
    if (best) put(id, { p: 0n, l: 0, src: 'I1', m: best.v.d, nhs: best.v.fh.map(h => ({ ...h })), att: best.s }) }
  R.isisT = T; R.isisAtt = att;
  for (const id of Object.keys(P)) for (const q0 of P[id].I.v6?.sum || []) { const q = pfx6(q0.p); if (!q || !P[id].lv.includes(2)) continue; const src = (L1db[id] || []).concat(ext(id)); if (src.some(e => e.l > q.l && in6(e.p, q.a, q.l))) E(id, { p: q.a, l: q.l, src: 'I2', ad: 115, m: 0, nhs: [{ ip: null, ifn: 'Null0' }], sum: true }) }
  for (const id of Object.keys(P)) { const mine = new Set(own(P[id], 1).concat(own(P[id], 2)).map(q => K(q.p, q.l)));
    for (const [k, e] of T[id]) { if (mine.has(k) || !e.nhs.length) continue; E(id, { p: e.p, l: e.l, src: e.src, ad: 115, m: e.m, nhs: e.nhs.map(h => ({ ip: h.ip, ifn: h.ifn })) }) } }
}

/* ================= VPNv6 (6VPE: IPv4 MPLS 코어 위로 VRF IPv6 경로 교환) ================= */
function vpn6(t, C0, C, R, ids) {
  const cfg = C.cfg, out = { any: false, extra: {}, inst: {}, sess: [], exp: {} }, B4 = C0.bgp || {}, own4 = ip => (C0.owner?.[ip] || []);
  const pes = {};
  for (const id of ids) { if (vrfOf(id)) continue; const g = cfg[id].bgp; if (!g?.nbrs) continue;
    for (const [ip, nb] of Object.entries(g.nbrs)) { if (!nb.vpnv6) continue; const st = B4.sess?.[id]?.[ip], o = own4(ip)[0], rec = { a: id, ip, b: o?.id || null, up: false, why: '' }; out.sess.push(rec);
      if (!o) { rec.why = `${ip} 주소를 가진 장비 없음`; continue }
      if (!st || st.state !== 'Established') { rec.why = `IPv4 BGP 세션이 Established 가 아님${st?.why ? ' — ' + st.why : ''}`; continue }
      const back = Object.entries(cfg[o.id].bgp?.nbrs || {}).find(([k, n]) => n.vpnv6 && own4(k).some(q => q.id === id));
      if (!back) { rec.why = `상대 ${cfg[o.id].host} 의 address-family vpnv6 에서 neighbor activate 가 없음`; continue }
      rec.up = true; (pes[id] = pes[id] || []).push({ peer: o.id, ip }) } }
  for (const id of ids) { const v = vrfOf(id); if (!v) continue; const V = cfg[base(id)].vrfs?.[v]; if (!V) continue; out.exp[id] = [];
    for (const c of R.bgp.best[id] || []) { if (c.vpn) continue; out.exp[id].push({ p: c.p, l: c.l, path: c.path, org: c.org, med: c.med, rd: V.rd, rts: V.exp || [], pe: base(id), vrf: v }) } }
  for (const id of ids) { const v = vrfOf(id); if (!v) continue; const b = base(id), V = cfg[b].vrfs?.[v]; if (!V) continue;
    for (const pr of pes[b] || []) for (const [eid, list] of Object.entries(out.exp)) { if (base(eid) !== pr.peer) continue;
      for (const q of list) { const rt = (q.rts || []).find(r => (V.imp || []).includes(r)); if (!rt || !q.rd) continue;
        const vpn = { pe: pr.peer, peIp: pr.ip, vrf: q.vrf, rd: q.rd, rt, from: b };
        (out.extra[id] = out.extra[id] || []).push({ p: q.p, l: q.l, path: q.path.slice(), org: q.org, med: q.med, vpn });
        (out.inst[id] = out.inst[id] || []).push({ p: q.p, l: q.l, src: 'B', ad: 200, m: 0, nhs: [{ ip: null, ifn: 'MPLS' }], vpn, bgp: { ebgp: false, path: q.path, vpn: true } }); out.any = true } } }
  /* EVPN type-5 (IPv6 접두사 · L3VNI · VXLAN) */
  const vt = {}; for (const id of ids) { if (vrfOf(id)) continue; const v = cfg[id].vxlan; if (!v || v.shut) continue; const s0 = (C0.IF[id] || []).find(y => y.name === v.src && y.up); if (s0) vt[id] = s0.ip }
  const evp = {};
  for (const id of Object.keys(vt)) for (const [ip, nb] of Object.entries(cfg[id].bgp?.nbrs || {})) { if (!nb.evpn) continue; const st = B4.sess?.[id]?.[ip], o = own4(ip)[0], rec = { a: id, ip, b: o?.id || null, up: false, why: '', evpn: true }; out.sess.push(rec);
    if (!o) { rec.why = `${ip} 주소를 가진 장비 없음`; continue } if (!st || st.state !== 'Established') { rec.why = `IPv4 BGP 세션이 Established 가 아님${st?.why ? ' — ' + st.why : ''}`; continue }
    if (!vt[o.id]) { rec.why = `상대 ${cfg[o.id].host} 에 동작하는 nve(VTEP) 가 없음`; continue }
    if (!Object.entries(cfg[o.id].bgp?.nbrs || {}).some(([k, n]) => n.evpn && own4(k).some(q => q.id === id))) { rec.why = `상대 ${cfg[o.id].host} 의 address-family l2vpn evpn 에서 activate 가 없음`; continue }
    rec.up = true; (evp[id] = evp[id] || []).push({ peer: o.id, ip }) }
  const l3 = (b, v) => { const c = cfg[b], vni = c.vrfs?.[v]?.l3vni; if (!vni) return null; return c.vxlan?.l3?.[vni] === v ? vni : null };
  out.evx = {};
  for (const id of ids) { const v = vrfOf(id); if (!v) continue; const b = base(id); if (!vt[b] || !l3(b, v) || !cfg[b].bgp?.v6vrf?.[v]?.evpn) continue; const V = cfg[b].vrfs[v];
    out.evx[id] = (R.bgp.best[id] || []).filter(c => !c.vpn).map(c => ({ p: c.p, l: c.l, path: c.path, org: c.org, rd: V.rd || `${vt[b]}:${l3(b, v)}`, rts: V.exp || [], pe: b, vrf: v, vni: l3(b, v) })) }
  for (const id of ids) { const v = vrfOf(id); if (!v) continue; const b = base(id), V = cfg[b].vrfs?.[v], vni = l3(b, v); if (!V || !vni) continue;
    for (const pr of evp[b] || []) for (const [eid, list] of Object.entries(out.evx)) { if (base(eid) !== pr.peer) continue;
      for (const q of list) { if (q.vni !== vni) continue; const rt = (q.rts || []).find(r => (V.imp || []).includes(r)); if (!rt) continue;
        const vpn = { kind: 'evpn', pe: pr.peer, peIp: vt[pr.peer], lsrc: vt[b], vni, vrf: q.vrf, rd: q.rd, rt, from: b };
        (out.extra[id] = out.extra[id] || []).push({ p: q.p, l: q.l, path: q.path.slice(), org: q.org, vpn });
        (out.inst[id] = out.inst[id] || []).push({ p: q.p, l: q.l, src: 'B', ad: 200, m: 0, nhs: [{ ip: null, ifn: 'nve1' }], vpn, bgp: { ebgp: false, path: q.path, vpn: true } }); out.any = true } } }
  return out
}

/* ================= OSPFv3 ================= */
function ospf3(t, C, R, cand, conn, staticOK, byDom, ids, fwd, E, X) {
  const cfg = C.cfg, P = {};
  for (const id of ids) { const c = cfg[id], p = c.ip6?.o3; const ifs = R.IF[id].filter(x => x.v6.o3 && x.v6.o3.area != null);
    if (!p && !ifs.length) continue; if (!fwd(id)) { R.ospf[id] = { id, off: 'ipv6 unicast-routing 이 꺼져 있어 동작하지 않음', ifs: [], adj: [] }; continue }
    const proc = p || { pid: ifs[0]?.v6.o3.pid || 1 }, rid = proc.rid || v4rid(C, id);
    if (!rid) { R.ospf[id] = { id, proc, off: 'router-id 를 정할 수 없음 — IPv4 주소가 하나도 없으면 ipv6 router ospf 아래에서 router-id 를 직접 지정해야 함', ifs: [], adj: [] }; continue }
    const pas = new Set((proc.passive || []).map(n => canonIf(c, n))), pdef = !!proc.passiveDef;
    const en = ifs.filter(x => x.up).map(x => ({ x, area: x.v6.o3.area ?? 0, pas: proc.passiveDef ? !(proc.nopas || []).map(n => canonIf(c, n)).includes(x.name) : pas.has(x.name) }));
    P[id] = R.ospf[id] = { id, proc, rid, ifs: en, adj: [], ras: ifs.filter(x => !x.up), diag: [], stub: proc.stub || {}, cost: {} } }
  const hello = x => x.v6.o3.hello ?? 10, dead = x => x.v6.o3.dead ?? (x.v6.o3.hello ? x.v6.o3.hello * 4 : 40);
  const cost = (id, x) => { const o = x.v6.o3; if (o.cost) return o.cost; if (x.loop) return 1; const rf = P[id]?.proc?.refbw; const bw = x.ref.bw ? x.ref.bw / 1000 : null; if (rf && !bw) { const m = ifCostOf(t, base(id), { ref: { bw: 0 }, name: x.name, loop: false, tun: null }, 'ospf'); return Math.min(65535, Math.max(1, Math.round(rf * m / 100000))) } return ifCostOf(t, base(id), { ref: { bw: x.ref.bw }, name: x.name, loop: false, tun: null }, 'ospf') };
  const G = {};   // area → Map(id → [{to,cost,x,y}])
  const ensure = (a, id) => { G[a] = G[a] || new Map(); if (!G[a].has(id)) G[a].set(id, []); return G[a].get(id) };
  for (const [id, r] of Object.entries(P)) for (const e of r.ifs) ensure(e.area, id);
  for (const [id, r] of Object.entries(P)) for (const a of r.ifs) { if (a.pas) continue;
    for (const y of byDom[a.x.dom] || []) { const o = P[y.id]; if (!o || y.id === id) continue; const b = o.ifs.find(z => z.x === y); if (!b) continue;
      const nm = `${cfg[id].host}:${a.x.name} ↔ ${cfg[y.id].host}:${y.name}`;
      if (b.pas) { if (!r.diag.some(d => d.k === nm)) r.diag.push({ k: nm, why: `${cfg[y.id].host} ${y.name} 이(가) passive-interface 라 hello 를 보내지 않음` }); continue }
      let why = '';
      if (a.area !== b.area) why = `영역 불일치 (${areaStr(a.area)} ↔ ${areaStr(b.area)})`;
      else if (hello(a.x) !== hello(y)) why = `hello 간격 불일치 (${hello(a.x)}초 ↔ ${hello(y)}초)`;
      else if (dead(a.x) !== dead(y)) why = `dead 간격 불일치 (${dead(a.x)}초 ↔ ${dead(y)}초)`;
      else if (r.rid === o.rid) why = `라우터 ID 중복 (${r.rid})`;
      else if (!!r.stub[a.area] !== !!o.stub[a.area]) why = `스텁 영역 설정 불일치 (area ${areaStr(a.area)} stub 를 양쪽에 설정해야 함)`;
      else if ((a.x.v6.o3.net || 'broadcast') !== (y.v6.o3.net || 'broadcast') && ((a.x.v6.o3.net === 'point-to-point') !== (y.v6.o3.net === 'point-to-point'))) { /* 네트워크 유형 달라도 인접은 맺히므로 경고만 */ }
      if (why) { if (!r.diag.some(d => d.k === nm)) r.diag.push({ k: nm, why }); continue }
      ensure(a.area, id).push({ to: y.id, cost: cost(id, a.x), x: a.x, y, area: a.area }); r.adj.push({ a, y, nb: y.id, area: a.area }) } }
  const spf = (area, root) => spfG(G[area], root); const _spfOld = (area, root) => { const adj = G[area]; const dist = new Map([[root, { d: 0, fh: [] }]]), done = new Set();
    for (;;) { let u = null, ud = Infinity; for (const [k, v] of dist) if (!done.has(k) && v.d < ud) { u = k; ud = v.d } if (u == null) break; done.add(u);
      for (const e of adj.get(u) || []) { const nd = ud + e.cost, fh = u === root ? [{ ip: e.y.ll, ifn: e.x.name }] : dist.get(u).fh, cur = dist.get(e.to);
        if (!cur || nd < cur.d) dist.set(e.to, { d: nd, fh: fh.slice() }); else if (nd === cur.d) for (const h of fh) if (!cur.fh.some(q => q.ip === h.ip && q.ifn === h.ifn)) cur.fh.push(h) } }
    return dist };
  const advPfx = (id, area) => { const out = []; for (const e of P[id].ifs) { if (e.area !== area) continue; for (const a of e.x.addrs) { if (a.kind !== 'global' && a.kind !== 'ula') continue; out.push({ p: a.l < 128 ? net6(a.a, a.l) : a.a, l: a.l, cost: cost(id, e.x) }) } } return out };
  const asbr = {};   // id → { ext:[{p,l,m,t}] }
  const redistList = id => { const o = P[id], pr = o.proc, out = [];
    for (const rd of pr.redist || []) { const m = rd.m ?? 20, ty = rd.t || 2;
      for (const e of X.pol(id, rd.rm, X.srcR(id, rd.from, x => !!x.v6.o3)).filter(e => e.l !== 0)) out.push({ p: e.p, l: e.l, m: e.set?.metric ?? m, t: e.set?.mtype ?? ty, tag: e.set?.tag }) }
    if (pr.dio) { const has = cand[id].some(e => e.l === 0 && e.src !== 'O'); if (pr.dio === 'always' || has) out.push({ p: 0n, l: 0, m: pr.dioM ?? 1, t: pr.dioT || 2 }) }
    return out };
  for (const id of Object.keys(P)) { const l = redistList(id); if (l.length || P[id].proc.redist?.length) asbr[id] = l; }
  // 후보 테이블: id → Map(key → entry)
  const T = {}; for (const id of Object.keys(P)) T[id] = new Map();
  const areasOf = id => [...new Set(P[id].ifs.map(e => e.area))];
  const DST = {};  // area → id → dist map
  const distIn = (area, id) => { DST[area] = DST[area] || {}; return DST[area][id] || (DST[area][id] = spf(area, id)) };
  const put = (id, k, e) => { const cur = T[id].get(k); const rank = x => (x.type === 'I' ? 0 : x.type === 'IA' ? 1 : x.type === 'E1' ? 2 : 3);
    if (!cur || rank(e) < rank(cur) || (rank(e) === rank(cur) && (e.m1 !== undefined ? (e.m1 < cur.m1 || (e.m1 === cur.m1 && e.cost < cur.cost)) : e.cost < cur.cost))) { T[id].set(k, e); return true }
    if (rank(e) === rank(cur) && (e.m1 !== undefined ? e.m1 === cur.m1 && e.cost === cur.cost : e.cost === cur.cost)) { let ch = false; for (const h of e.nhs) if (!cur.nhs.some(q => q.ip === h.ip && q.ifn === h.ifn)) { cur.nhs.push(h); ch = true } return ch }
    return false };
  // 1) 영역 내부 (intra) + ASBR 의사 접두사
  for (const id of Object.keys(P)) for (const area of areasOf(id)) { const d = distIn(area, id);
    for (const [s, v] of d) { if (!P[s]) continue;
      const list = advPfx(s, area).map(q => ({ ...q, key: K(q.p, q.l) })); if (asbr[s]) list.push({ p: 0n, l: -1, cost: 0, key: 'A:' + P[s].rid, asbr: s });
      for (const q of list) { const e = { type: 'I', p: q.p, l: q.l, cost: v.d + q.cost, nhs: v.fh.map(h => ({ ...h })), area, own: s === id, asbr: q.asbr, from: s }; put(id, q.key, e) } } }
  // 2) 영역 간 (ABR)
  const abrs = Object.keys(P).filter(id => { const a = areasOf(id); return a.length > 1 && a.includes(0) && (G[0]?.get(id) || []).length > 0 });
  R.o3abr = abrs;
  for (let round = 0; round < 6; round++) { let ch = false;
    for (const b of abrs) for (const A of areasOf(b)) {
      const sum = []; for (const [k, e] of T[b]) { if (e.area === A) continue; if (e.type === 'E1' || e.type === 'E2') continue;
        if (A === 0) { if (e.type !== 'I' || e.area === 0) continue } else if (e.type === 'IA' && e.area !== 0) continue;
        if (P[b].stub?.[A] && e.asbr != null) continue; sum.push([k, e]) }
      if (P[b].stub?.[A]) sum.push([K(0n, 0), { p: 0n, l: 0, cost: 1, type: 'I' }]);
      const db = distIn(A, b);
      for (const r of Object.keys(P)) { if (r === b || !areasOf(r).includes(A)) continue; const dr = distIn(A, r).get(b); if (!dr) continue;
        for (const [k, e] of sum) { if (e.own && false) continue; if (P[r].stub?.[A] && e.asbr != null) continue; const n = { type: 'IA', p: e.p, l: e.l, cost: dr.d + e.cost, nhs: dr.fh.map(h => ({ ...h })), area: A, asbr: e.asbr, from: b }; if (put(r, k, n)) ch = true } } }
    if (!ch) break }
  // 3) 외부 경로
  for (const [s, list] of Object.entries(asbr)) { const key = 'A:' + P[s].rid;
    for (const q of list) for (const r of Object.keys(P)) { if (r === s) continue; const a = T[r].get(key); if (!a) continue;
      const inNonStub = areasOf(r).some(x => !P[r].stub?.[x]); if (!inNonStub) continue;
      const k = K(q.p, q.l), e = q.t === 1 ? { type: 'E1', p: q.p, l: q.l, cost: q.m + a.cost, nhs: a.nhs.map(h => ({ ...h })), from: s } : { type: 'E2', p: q.p, l: q.l, cost: a.cost, m1: q.m, nhs: a.nhs.map(h => ({ ...h })), from: s };
      const cur = T[r].get(k); if (cur && (cur.type === 'I' || cur.type === 'IA')) continue;
      if (cur && cur.type === 'E2' && e.type === 'E2') { if (e.m1 < cur.m1 || (e.m1 === cur.m1 && e.cost < cur.cost)) T[r].set(k, e); else if (e.m1 === cur.m1 && e.cost === cur.cost) for (const h of e.nhs) if (!cur.nhs.some(y => y.ip === h.ip && y.ifn === h.ifn)) cur.nhs.push(h); continue }
      if (!cur || (cur.type === 'E2' && e.type === 'E1') || (cur.type === e.type && e.cost < cur.cost)) T[r].set(k, e) } }
  R.o3T = T;
  for (const id of Object.keys(P)) for (const [k, e] of T[id]) { if (k.startsWith('A:') || e.own || !e.nhs.length) continue;
    E(id, { p: e.p, l: e.l, src: e.type === 'I' ? 'O' : e.type === 'IA' ? 'OI' : e.type === 'E1' ? 'OE1' : 'OE2', ad: 110, m: e.type === 'E2' ? e.m1 : e.cost, nhs: e.nhs.map(h => ({ ip: h.ip, ifn: h.ifn })), fcost: e.cost, o3: true }) }
}

/* ================= BGP IPv6 ================= */
function bgp6(t, C, R, cand, ids, extra) {
  const cfg = C.cfg, B = R.bgp; const rrs = {};
  const rr = (id) => R.rib0[id];
  const lpmRib = (id, a) => { let b = null; for (const e of R.rib0[id]) if (!e.local && in6(a, e.p, e.l) && (!b || e.l > b.l)) b = e; return b };
  const resolve = (id, a, depth = 0) => { const e = lpmRib(id, a); if (!e) return null; const h = e.nhs[0]; if (e.src === 'C' || !h.ip) return { ifn: h.ifn, ip: a, e, igp: e.m }; if (depth > 3) return null; const r = resolve(id, h.ip, depth + 1); return r ? { ifn: h.ifn, ip: h.ip, e, igp: e.m } : null };
  const G = {};
  for (const id of ids) { const g = cfg[id].bgp; if (!g?.v6 || !R.fwd(id)) continue; const n6 = Object.keys(g.v6.nbrs || {}).length, nets = (g.v6.nets || []).length + (g.v6.redist || []).length + (g.v6.aggr || []).length; if (!n6 && !nets) continue;
    const rid = g.rid || (C.IF[base(id)] || []).filter(x => x.up && x.ip).sort((a, b) => (b.loop - a.loop) || (ip2n(b.ip) - ip2n(a.ip)))[0]?.ip || null;
    if (!rid) { B.bad[id] = 'BGP router-id 를 정할 수 없음 (IPv4 주소가 없으면 bgp router-id 를 지정해야 함)'; continue }
    G[id] = { id, g, v6: g.v6, asn: g.asn, rid, nb: {}, local: [] } }
  B.G = G;
  // 세션
  const srcOf = (id, nb, peerA) => { if (nb.us) { const x = R.IF[id].find(y => y.name === canonIf(cfg[id], nb.us)); if (!x || !x.up) return null; const a = x.addrs.find(y => y.kind === 'global' || y.kind === 'ula'); return a ? { a: a.a, x } : null }
    const r = resolve(id, peerA); if (!r) return null; const x = R.IF[id].find(y => y.name === r.ifn); if (!x) return null; const a = x.addrs.find(y => (y.kind === 'global' || y.kind === 'ula') && (in6(peerA, net6(y.a, y.l), y.l))) || x.addrs.find(y => y.kind === 'global' || y.kind === 'ula'); return a ? { a: a.a, x } : null };
  for (const [id, S] of Object.entries(G)) for (const [ks, nb] of Object.entries(S.v6.nbrs || {})) {
    const pa = parse6(ks), st = { id, ks, nb, up: false, why: '', peer: null, ebgp: nb.ras !== S.asn }; B.sess[id] = B.sess[id] || {}; B.sess[id][ks] = st;
    if (pa == null) { st.why = '주소 형식 오류'; continue } if (nb.shut) { st.why = 'neighbor shutdown (관리 목적으로 내림)'; continue }
    const owners = []; for (const od of ids) for (const x of R.IF[od]) if (x.up && od !== id) for (const a of x.addrs) if (a.a === pa) owners.push({ id: od, x });
    if (!owners.length) { st.why = `${ks} 주소를 가진 장비가 없음 (또는 그 인터페이스가 down)`; continue }
    const r0 = resolve(id, pa), ox = r0 && R.IF[id].find(y => y.name === r0.ifn); const o = owners.find(q => ox && q.x.dom === ox.dom) || owners[0], T = G[o.id]; if (!T) { st.why = `${cfg[o.id].host} 에 router bgp 의 IPv6 설정이 없음`; continue }
    if (T.asn !== nb.ras) { st.why = `상대 AS 불일치 — ${cfg[o.id].host} 는 AS ${T.asn} 인데 remote-as ${nb.ras} 로 설정됨`; continue }
    const s1 = srcOf(id, nb, pa); if (!s1) { st.why = `${ks} 로 가는 IPv6 경로가 없음 (TCP 179 연결 불가)`; continue }
    const back = Object.entries(T.v6.nbrs || {}).find(([k2]) => parse6(k2) === s1.a);
    if (!back) { st.why = `${cfg[o.id].host} 에 neighbor ${fmt6(s1.a)} remote-as ${S.asn} 설정이 없음 (상대는 ${fmt6(s1.a)} 에서 오는 연결을 기다림)`; continue }
    if (back[1].ras !== S.asn) { st.why = `상대(${cfg[o.id].host})의 remote-as ${back[1].ras} 가 이쪽 AS ${S.asn} 와 다름`; continue }
    if (back[1].shut) { st.why = `상대 ${cfg[o.id].host} 에서 neighbor 가 shutdown`; continue }
    const s2 = srcOf(o.id, back[1], s1.a); if (!s2 || s2.a !== pa) { st.why = `상대가 ${ks} 가 아닌 다른 주소(${s2 ? fmt6(s2.a) : '없음'})에서 연결하려 함 — update-source 확인`; continue }
    const direct = s1.x.dom === o.x.dom && in6(pa, net6(s1.a, 64), 64) || R.IF[id].some(y => y.up && y.dom === o.x.dom && y.addrs.some(a => in6(pa, net6(a.a, a.l), a.l)));
    if (st.ebgp && !direct && !(nb.multihop || back[1].multihop)) { st.why = 'eBGP 이웃이 직접 연결이 아님 — ebgp-multihop (또는 직접 연결 주소) 필요'; continue }
    if (st.ebgp && !direct && !(nb.multihop && back[1].multihop)) { st.why = '양쪽 모두 ebgp-multihop 필요'; continue }
    if ((nb.pw || '') !== (back[1].pw || '')) { st.why = 'MD5 암호 불일치 (TCP 세션이 맺히지 않음)'; continue }
    if (!resolve(o.id, s1.a)) { st.why = `상대(${cfg[o.id].host})에서 ${fmt6(s1.a)} 로 돌아오는 경로가 없음`; continue }
    st.up = true; st.peer = { id: o.id, ks: back[0], nb: back[1] }; st.src = s1; st.act = !!nb.act; st.peerAct = !!back[1].act; st.rrc = !!nb.rrc; st.nhs = !!nb.nhs }
  // 광고 · 선택 (고정점 반복)
  const adjIn = {}, best = {}; for (const id of Object.keys(G)) { adjIn[id] = []; best[id] = new Map() }
  const orig = id => { const S = G[id], out = [];
    const rib = R.rib0[id];
    for (const q of S.v6.nets || []) { const p = pfx6(q.p + '/' + q.l); if (!p) continue; if (rib.some(e => !e.local && e.p === p.a && e.l === p.l)) out.push({ p: p.a, l: p.l, path: [], lp: 100, org: 'i', nh: 0n, from: 'local', ebgp: false, rid: S.rid, src: 'network' }) }
    const codes = { connected: ['C'], static: ['S'], ospf: ['O', 'OI', 'OE1', 'OE2'], rip: ['R'], eigrp: ['D', 'EX'], isis: ['I1', 'I2', 'IA'] };
    for (const rd of S.v6.redist || []) for (const e of rib) { if (e.local || e.l === 0 && rd.from !== 'static') continue; if (!(codes[rd.from] || []).includes(e.src)) continue;
      let q = { p: e.p, l: e.l, path: [], lp: 100, org: 'incomplete', nh: 0n, from: 'local', ebgp: false, rid: S.rid, src: 'redistribute ' + rd.from, med: e.m };
      if (rd.rm) { const st = rmApply(cfg[id], rd.rm, e); if (!st) continue; if (st.comm) q.comm = st.comm.slice(); if (st.lp != null) q.lp = st.lp; if (st.metric != null) q.med = st.metric; if (st.weight != null) q.weight = st.weight; if (st.prepend) q.path = [...st.prepend] }
      out.push(q) }
    for (const q of extra?.[id] || []) out.push({ ...q, lp: 100, nh: 0n, from: 'local', ebgp: false, rid: S.rid, src: 'vpnv6', imp: true });
    return out };
  const polNb = (id, nbk, dir, c0) => { const nb = G[id].v6.nbrs?.[nbk]; if (!nb) return c0; const pl = nb['pl' + dir], rm = nb['rm' + dir]; let c = c0;
    if (pl && !plMatch(cfg[id], pl, c.p, c.l).ok) return null;
    if (rm) { const s = rmApply(cfg[id], rm, c); if (!s) return null; c = { ...c }; if (s.comm) c.comm = s.commAdd ? [...new Set([...(c.comm || []), ...s.comm])] : s.comm.slice(); if (s.commNone) c.comm = []; if (s.nh6 && parse6(s.nh6) != null) c.nh = parse6(s.nh6); if (s.lp != null) c.lp = s.lp; if (s.metric != null) c.med = s.metric; if (s.prepend) c.path = [...s.prepend, ...c.path]; if (s.weight != null) c.weight = s.weight }
    return c };
  const better = (a, b) => { if ((a.weight || (a.from === 'local' ? 32768 : 0)) !== (b.weight || (b.from === 'local' ? 32768 : 0))) return (a.weight || (a.from === 'local' ? 32768 : 0)) > (b.weight || (b.from === 'local' ? 32768 : 0)); if (a.lp !== b.lp) return a.lp > b.lp; if (a.path.length !== b.path.length) return a.path.length < b.path.length; const o = { i: 0, e: 1, incomplete: 2 }; if (o[a.org] !== o[b.org]) return o[a.org] < o[b.org]; if ((a.med || 0) !== (b.med || 0)) return (a.med || 0) < (b.med || 0); if (a.ebgp !== b.ebgp) return a.ebgp; if ((a.igp || 0) !== (b.igp || 0)) return (a.igp || 0) < (b.igp || 0); if (a.rid !== b.rid) return ip2n(a.rid) < ip2n(b.rid); return String(a.fromK) < String(b.fromK) };
  for (let round = 0; round < 12; round++) { let ch = false;
    for (const id of Object.keys(G)) { const S = G[id]; const cands = new Map();
      const addC = c => { const k = K(c.p, c.l); const cur = cands.get(k); if (!cur || better(c, cur)) cands.set(k, c) };
      for (const c of orig(id)) addC(c);
      for (const c0 of adjIn[id]) { const c = polNb(id, c0.from, 'In', c0); if (!c) continue;
        if (c.nh === 0n) continue; const r = resolve(id, c.nh); if (!r) { c.inacc = true; continue } c.inacc = false; c.igp = r.igp; addC(c) }
      for (const a of S.v6.aggr || []) { const p = pfx6(a.p + '/' + a.l); if (!p) continue; const has = [...cands.values()].some(c => c.l > p.l && in6(c.p, p.a, p.l)); if (has) { addC({ p: p.a, l: p.l, path: [], lp: 100, org: 'i', nh: 0n, from: 'local', ebgp: false, rid: S.rid, src: 'aggregate', aggr: !!a.sum }) } }
      const old = best[id], nw = new Map(); for (const [k, c] of cands) nw.set(k, c);
      const same = old.size === nw.size && [...nw].every(([k, c]) => old.get(k) && old.get(k).fromK === c.fromK && old.get(k).path.join() === c.path.join() && old.get(k).nh === c.nh);
      if (!same) { best[id] = nw; ch = true } }
    if (!ch && round > 0) break;
    // 광고 만들기
    for (const id of Object.keys(G)) adjIn[id] = [];
    for (const [id, S] of Object.entries(G)) for (const [ks, st] of Object.entries(B.sess[id] || {})) { if (!st.up || !st.act || !st.peerAct) continue; const O = st.peer, T = G[O.id];
      for (const [k, c] of best[id]) { if (c.aggr === undefined && c.src === 'aggregate') continue;
        // 요약 억제
        if (c.from !== 'local' || c.src !== 'aggregate') { const supp = (S.v6.aggr || []).some(a => a.sum && (() => { const p = pfx6(a.p + '/' + a.l); return p && c.l > p.l && in6(c.p, p.a, p.l) })()); if (supp) continue }
        if (c.from === st.ks && c.from !== 'local') continue;
        const fromIb = c.from !== 'local' && !c.ebgp;
        if (!st.ebgp && fromIb) { const fromSt = B.sess[id]?.[c.from]; const ok = S.v6.nbrs[c.from]?.rrc || st.rrc; if (!ok) continue }
        if (st.ebgp && c.path.includes(O.nb.ras)) continue;
        if (st.ebgp && false) continue;
        const cm = c.comm || []; if (cm.includes('no-advertise')) continue; if (st.ebgp && (cm.includes('no-export') || cm.includes('local-as'))) continue;
        const nx = { comm: S.v6.nbrs[ks]?.sc ? cm.slice() : [], p: c.p, l: c.l, med: st.ebgp ? undefined : c.med, lp: st.ebgp ? 100 : c.lp, org: c.org, ebgp: st.ebgp, rid: S.rid, from: O.ks, fromK: id + '>' + ks, path: st.ebgp ? [S.asn, ...c.path] : c.path.slice(), src: c.src };
        nx.nh = st.ebgp || c.from === 'local' || st.nhs ? st.src.a : c.nh; if (!st.ebgp && c.med != null) nx.med = c.med; if (c.imp) nx.vpnSrc = c.vpn;
        const nx2 = polNb(id, ks, 'Out', nx); if (nx2) adjIn[O.id].push(nx2) } }
  }
  for (const id of Object.keys(G)) { B.best[id] = [...best[id].values()].sort((a, b) => b.l - a.l || (a.p < b.p ? -1 : 1)); B.adj = B.adj || {}; B.adj[id] = adjIn[id] }
  // RIB 설치
  for (const id of Object.keys(G)) for (const c of B.best[id]) { if (c.from === 'local') continue; const r = resolve(id, c.nh); if (!r) continue;
    const e = lpmRib(id, c.p); /* 더 낮은 AD 경로가 있으면 선택 단계에서 밀림 */
    cand[id].push({ p: c.p, l: c.l, src: 'B', ad: c.ebgp ? 20 : 200, m: 0, nhs: [{ ip: r.ip === c.nh ? (r.e.src === 'C' ? c.nh : r.ip) : r.ip, ifn: r.ifn }], bgp: c }) }
}

/* ================= IPv6 underlay 터널 (gre ipv6 · ipsec ipv6) 상태 ================= */
function ike6Check(cA, cB, ipA, ipB, pA, pB) { const XA = cA.crypto, XB = cB.crypto; if (!XA || !XB) return 'crypto 설정이 없는 쪽이 있음';
  const tsA = XA.ts?.[pA.ts], tsB = XB.ts?.[pB.ts]; if (!tsA) return `${cA.host}: transform-set ${pA.ts || '(지정 안 함)'} 없음`; if (!tsB) return `${cB.host}: transform-set ${pB.ts || '(지정 안 함)'} 없음`;
  if ([...tsA.t].sort().join() !== [...tsB.t].sort().join()) return `IPsec transform-set 불일치 (${tsA.t.join(' ')} ↔ ${tsB.t.join(' ')})`;
  const a = Object.values(XA.isakmp || {}), b = Object.values(XB.isakmp || {}); if (!a.length || !b.length) return 'crypto isakmp policy 가 없는 쪽이 있음';
  if (!a.some(x => b.some(y => x.enc === y.enc && x.hash === y.hash && x.auth === y.auth && x.group === y.group))) return 'ISAKMP(IKEv1) 정책 불일치';
  const key = (X, ip) => { const pa = parse6(ip); for (const [k, v] of Object.entries(X.keys6 || {})) { const pp = pfx6(k); if (pp && in6(pa, pp.a, pp.l)) return v } return null };
  const ka = key(XA, ipB), kb = key(XB, ipA); if (ka == null) return `${cA.host}: crypto isakmp key … address ipv6 ${ipB}/128 (또는 ::/0) 없음`; if (kb == null) return `${cB.host}: crypto isakmp key … address ipv6 ${ipA}/128 (또는 ::/0) 없음`; if (ka !== kb) return 'pre-shared key 불일치'; return '' }
function tun6State(t, C, R) { const out = {}, cfg = C.cfg, all = [];
  for (const [id, c] of Object.entries(cfg)) for (const [n, tu] of Object.entries(c.tuns || {})) { if (tu.m6 !== 'gre6' && tu.m6 !== 'ipsec6') continue; const name = /^\d/.test(n) ? 'Tunnel' + n : n, k = id + '|' + name, st = out[k] = { why: '', srcIp: '', dst: tu.dst6 || '', peer: null };
    all.push({ id, c, tu, name, st });
    if (C.failN.has(id)) { st.why = '장비 다운'; continue } if (tu.shut) { st.why = 'administratively down'; continue }
    const tk = (tu.tvrf ? id + '%' + tu.tvrf : id), sn = canonIf(c, tu.src || ''), x = (R.IF[tk] || []).find(y => y.name === sn);
    if (!tu.src) { st.why = 'tunnel source 없음'; continue } if (!x) { st.why = `tunnel source ${tu.src} 에 IPv6 가 없음`; continue } if (!x.up) { st.why = `tunnel source ${x.name} 다운`; continue }
    const a = x.addrs.find(q => q.kind === 'global' || q.kind === 'ula'); if (!a) { st.why = `tunnel source ${x.name} 에 전역 IPv6 주소가 없음`; continue } st.srcIp = fmt6(a.a); st.tk = tk;
    if (!tu.dst6) { st.why = 'tunnel destination (IPv6) 없음'; continue } const d = parse6(tu.dst6); const e = (R.rib[tk] || []).filter(q => !q.local); let b = null; for (const q of e) if (in6(d, q.p, q.l) && (!b || q.l > b.l)) b = q; if (!b) { st.why = `destination ${tu.dst6} 로 가는 IPv6 경로 없음`; continue } }
  for (const A of all) { const st = A.st; if (st.why) continue; const B = all.find(q => q !== A && q.st.srcIp && parse6(q.st.srcIp) === parse6(A.tu.dst6) && parse6(q.tu.dst6 || '') === parse6(st.srcIp));
    if (!B) { st.why = '상대 터널 없음 (소스 · 목적지가 반대인 IPv6 터널이 없음)'; continue } if (B.st.why && !/상대 터널/.test(B.st.why)) { st.why = `상대 터널 ${B.c.host} ${B.name}: ${B.st.why}`; continue }
    if (A.tu.m6 !== B.tu.m6) { st.why = `양쪽 터널 모드 불일치 (${A.tu.m6 === 'gre6' ? 'gre ipv6' : 'ipsec ipv6'} ↔ ${B.tu.m6 === 'gre6' ? 'gre ipv6' : 'ipsec ipv6'})`; continue }
    if ((A.tu.key ?? null) !== (B.tu.key ?? null)) { st.why = 'tunnel key 불일치'; continue }
    if (A.tu.m6 === 'ipsec6') { const pr = (c, tu) => { const q = c.crypto?.prof?.[tu.prof]; return q ? { ts: q.ts, ik2: q.ik2 } : { ts: null } }; if (!A.tu.prof || !B.tu.prof) { st.why = 'tunnel protection ipsec profile 이 없는 쪽이 있음'; continue } const e = ike6Check(A.c, B.c, st.srcIp, B.st.srcIp, pr(A.c, A.tu), pr(B.c, B.tu)); if (e) { st.why = 'IPsec: ' + e; continue } }
    st.peer = { dev: B.id, name: B.name } }
  return out }

/* ================= DHCPv6 ================= */
function dhcp6(t, C, R, ids, fwd) {
  const cfg = C.cfg; R.dh = {};
  const owner = a => { const o = []; for (const id of ids) for (const x of R.IF[id]) if (x.up) for (const q of x.addrs) if (q.a === a) o.push({ id, x }); return o };
  const used = new Set(); for (const id of ids) for (const x of R.IF[id]) for (const a of x.addrs) used.add(a.a);
  const serverOf = (id, x) => {
    const c = cfg[id]; const pools = c.ip6?.pools || {};
    for (const y of R.IF[id]) { if (!y.up || y.dom !== x.dom || id === y.id && false) continue }
    const res = [];
    const here = [];
    for (const od of ids) for (const y of R.IF[od]) { if (!y.up || y.dom !== x.dom || od === id) continue; here.push({ id: od, y }) }
    for (const h of here) { const d = h.y.v6.dh; if (!d) continue;
      if (d.mode === 'server' && cfg[h.id].ip6?.pools?.[d.pool]) res.push({ id: h.id, pool: cfg[h.id].ip6.pools[d.pool], pn: d.pool, via: null });
      if (d.mode === 'relay' && (d.relay || []).length) { for (const ra of d.relay) { const pa = parse6(ra); if (pa == null) continue; const o = owner(pa).find(q => q.id !== h.id);
          if (!o) { res.push({ err: `릴레이 ${cfg[h.id].host} 의 서버 주소 ${ra} 를 가진 장비가 없음` }); continue }
          const sv = cfg[o.id].ip6?.pools; const pn = Object.keys(sv || {}).find(n => sv[n].prefix && h.y.addrs.some(a => in6(a.a, pfx6(sv[n].prefix)?.a ?? 0n, pfx6(sv[n].prefix)?.l ?? 128))) || Object.keys(sv || {})[0];
          if (!pn) { res.push({ err: `서버 ${cfg[o.id].host} 에 ipv6 dhcp pool 이 없음` }); continue }
          // 릴레이 → 서버 경로
          const e = R.rib[h.id]?.find(q => !q.local && in6(pa, q.p, q.l)); if (!e) { res.push({ err: `릴레이 ${cfg[h.id].host} 에서 서버 ${ra} 로 가는 IPv6 경로가 없음` }); continue }
          res.push({ id: o.id, pool: sv[pn], pn, via: h.id }) } } }
    return res };
  for (const id of ids) { const c = cfg[id]; for (const x of R.IF[id]) { if (!x.up || x.v6.dh?.mode !== 'client') continue;
    const sv = serverOf(id, x), good = sv.filter(s => !s.err); const rec = { ifn: x.name, ok: false, why: '', server: null };
    (R.dh[id] = R.dh[id] || []).push(rec);
    if (!good.length) { rec.why = sv.find(s => s.err)?.err || '같은 링크에 DHCPv6 서버(ipv6 dhcp server) 또는 릴레이가 없음'; continue }
    const s = good[0], pf = pfx6(s.pool.prefix); if (!pf) { rec.why = `서버 풀 ${s.pn} 에 address prefix 가 없음`; continue }
    const bind = (cfg[s.id].ip6.dhBind = cfg[s.id].ip6.dhBind || {}); const mine = Object.entries(bind).find(([, v]) => v.hid === id && v.ifn === x.name);
    let ad = mine ? parse6(mine[0]) : null;
    if (ad == null) { for (let n = 0x100; n < 0x100 + 4096; n++) { const cand = pf.a | BigInt(n); if (!used.has(cand) && !bind[fmt6(cand)]) { ad = cand; break } } if (ad == null) { rec.why = `풀 ${s.pn} 의 주소가 모두 사용 중`; continue } bind[fmt6(ad)] = { hid: id, ifn: x.name, host: c.host, mac: x.mac, t: 0 } }
    used.add(ad); x.addrs.push({ a: ad, l: 128, kind: kind6(ad), src: 'dhcp', pool: s.pn, server: s.id }); rec.ok = true; rec.addr = ad; rec.server = `${cfg[s.id].host} pool ${s.pn}${s.via ? ' (릴레이 ' + cfg[s.via].host + ')' : ''}`; rec.dns = s.pool.dns || ''; rec.domain = s.pool.domain || '';
    const E2 = R.rib[id]; E2.push({ p: ad, l: 128, src: 'L', ad: 0, m: 0, nhs: [{ ip: null, ifn: x.name }], local: true }); } }
}

/* ================= 접근 함수 ================= */
function V(t, C) { return C._v6 || (C._v6 = v6Compute(t, C)) }
window.PROTO6.v6 = V; window.PROTO6.lpm = (rib, a) => { let b = null; for (const e of rib || []) if (in6(a, e.p, e.l) && (!b || e.l > b.l)) b = e; return b };
window.PROTO6.tun6State = tun6State; window.PROTO6.ike6Check = ike6Check; window.PROTO6.fp = fp; window.PROTO6.areaNum = areaNum; window.PROTO6.areaStr = areaStr;
})();
