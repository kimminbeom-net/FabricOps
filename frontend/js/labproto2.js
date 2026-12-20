/* FabricOps · 랩 엔진 확장 2 — 실제로 계산하는 프로토콜
   IS-IS(L1/L2 · 영역 · 회선 유형 · hello/영역/도메인 암호 · 오버로드 · 재분배 · ATT 기본 경로 · L1→L2 누설)
   MPLS LDP(발견 · 전송 주소(라우터 ID) 도달성 · 암호 · 라벨 바인딩 · LFIB · LSP 끊김 판정)
   BGP 경로 반사기(route-reflector-client) · EVPN(VTEP 사이 BGP l2vpn evpn 세션 · RR/eBGP 경유 · RT 일치)
   QoS(class-map · policy-map · police · shape · priority · bandwidth · set dscp → 흐름 시뮬레이션에 반영)
   SNMP(v2c 커뮤니티 · ACL · v3 사용자/보안 수준 · 트랩 대상 도달성, PC 에서 snmpget/snmpwalk)
   NTP(master · server · 계층(stratum) 전파 · 도달성 · 인증 키 · access-group · 동기화 루프) */
'use strict';
(() => {
const SIF = window.PROTO_SIF;
const ov = (mode, spec, fn) => { SPECS[mode] = (SPECS[mode] || []).filter(s => s[0] !== spec); SPECS[mode].unshift([spec, fn]) };
const P = x => ifObj(x.c, x.s);
const hooks = window.protoCfgHooks;
function canonIf(c, raw) { const r = resolveIf(c, String(raw || '')); if (!r) return String(raw || ''); return r.kind === 'port' || r.kind === 'sub' ? r.name : r.kind === 'po' ? 'Port-channel' + r.name : r.kind === 'svi' ? 'Vlan' + r.name : r.kind === 'loop' ? 'Loopback' + r.name : r.kind === 'tun' ? 'Tunnel' + r.name : r.name }
const egressIp = (C, id, dst) => { const e = lpm(C.ribi[id], dst); if (!e) return null; const x = (C.IF[id] || []).find(y => y.name === e.nhs[0].ifn); return x?.ip || null };
const ifIp = (C, id, ifn) => (C.IF[id] || []).find(y => y.name === ifn && y.up)?.ip || null;

/* ===================================================== IS-IS ===================================================== */
const NET_RE = /^[0-9a-f]{2}(\.[0-9a-f]{4}){0,6}\.[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}\.00$/i;
const isisNet = n => { if (!n || !NET_RE.test(n)) return null; const p = n.toLowerCase().split('.'); return { area: p.slice(0, -4).join('.'), sys: p.slice(-4, -1).join('.') } };
const lvSet = t => t === 'level-1' ? [1] : t === 'level-2-only' ? [2] : [1, 2];
const ifMetric = (x, L) => { const m = x.ref.isis?.metric || {}; return +(m[L] ?? m.all ?? 10) };
function isisCompute(INST, RIB, routing) {
  const R = {};
  for (const [k, I] of Object.entries(INST)) {
    if (I.vrf || !routing(k) || !I.c.isis) continue;
    const net = isisNet(I.c.isis.net); if (!net) { R[k] = { k, I, bad: 'NET 미설정 또는 형식 오류 (예: net 49.0001.0000.0000.0001.00)' }; continue }
    const pas = new Set((I.c.isis.passive || []).map(n => canonIf(I.c, n)));
    const ifs = I.ifs.filter(x => x.up && (x.ref.isis?.on || pas.has(x.name)));
    R[k] = { k, I, net, lv: lvSet(I.c.isis.type), ifs, pas, adj: [], ol: !!I.c.isis.ol, sp: {} }
  }
  const rs = Object.values(R).filter(r => !r.bad);
  const sysSeen = {}; for (const r of rs) (sysSeen[r.net.sys] = sysSeen[r.net.sys] || []).push(r);
  // 인접
  for (const r of rs) for (const x of r.ifs) {
    if (x.loop || r.pas.has(x.name) || !x.ref.isis?.on) continue;
    const ct = lvSet(x.ref.isis.ct || 'level-1-2').filter(l => r.lv.includes(l));
    for (const o of rs) { if (o === r || o.I.id === r.I.id) continue;
      for (const y of o.ifs) {
        if (y.loop || o.pas.has(y.name) || !y.ref.isis?.on || y.dom !== x.dom || !inPfx(y.ip, x.ip, x.len)) continue;
        const ct2 = lvSet(y.ref.isis.ct || 'level-1-2').filter(l => o.lv.includes(l));
        let why = '', lv = [];
        if (sysSeen[r.net.sys].length > 1 && r.net.sys === o.net.sys) why = `시스템 ID 중복 (${r.net.sys})`;
        else if ((x.ref.isis.pw || '') !== (y.ref.isis.pw || '')) why = 'hello 암호(isis password) 불일치';
        else if (!!x.ref.isis.p2p !== !!y.ref.isis.p2p) why = `네트워크 유형 불일치 (${x.ref.isis.p2p ? 'point-to-point' : 'broadcast'} ↔ ${y.ref.isis.p2p ? 'point-to-point' : 'broadcast'})`;
        else { if (ct.includes(1) && ct2.includes(1) && r.net.area === o.net.area) lv.push(1); if (ct.includes(2) && ct2.includes(2)) lv.push(2);
          if (!lv.length) why = ct.includes(1) && ct2.includes(1) && r.net.area !== o.net.area && !(ct.includes(2) && ct2.includes(2)) ? `L1 인접은 같은 영역만 가능 (${r.net.area} ≠ ${o.net.area})` : `레벨 불일치 (${ct.map(l => 'L' + l).join('')} ↔ ${ct2.map(l => 'L' + l).join('')})` }
        r.adj.push({ o, x, y, lv, why, c: { 1: ifMetric(x, 1), 2: ifMetric(x, 2) } })
      } }
  }
  // 광고하는 접두사 (레벨별)
  const adv = new Map();
  for (const r of rs) {
    const A = { 1: [], 2: [] };
    for (const x of r.ifs) { const ct = x.loop || r.pas.has(x.name) ? r.lv : lvSet(x.ref.isis?.ct || 'level-1-2').filter(l => r.lv.includes(l));
      for (const L of ct) A[L].push({ p: n2ip(netOf(x.ip, x.len)), l: x.len, m: ifMetric(x, L) }) }
    for (const rd of r.I.c.isis.redist || []) { const srcs = { connected: ['C'], static: ['S'], ospf: ['O', 'O E2'], eigrp: ['D', 'D EX'], rip: ['R'], bgp: ['B'] }[rd.from] || [];
      for (const e of RIB[r.k] || []) if (srcs.includes(e.src)) for (const L of lvSet(rd.lv || 'level-2-only')) if (r.lv.includes(L)) A[L].push({ p: e.p, l: e.l, m: 0, ext: true }) }
    if (r.I.c.isis.dio && r.lv.includes(2)) A[2].push({ p: '0.0.0.0', l: 0, m: 0, ext: true });
    adv.set(r, A)
  }
  const spf = (r, L, okNode) => {
    const dist = new Map([[r, 0]]), fh = new Map([[r, []]]), done = new Set();
    for (;;) { let u = null, b = Infinity; for (const [k, d] of dist) if (!done.has(k) && d < b) { b = d; u = k } if (!u) break; done.add(u);
      if (u !== r && u.ol) continue;   // 오버로드 비트: 경유 안 함
      for (const a of u.adj) { if (!a.lv.includes(L) || !okNode(a.o)) continue; const back = a.o.adj.find(q => q.o === u && q.lv.includes(L)); if (!back) continue;
        const d = b + a.c[L], f0 = u === r ? [{ ip: a.y.ip, ifn: a.x.name }] : fh.get(u);
        if (d < (dist.get(a.o) ?? Infinity)) { dist.set(a.o, d); fh.set(a.o, f0.slice()) } else if (d === dist.get(a.o)) for (const h of f0) if (!fh.get(a.o).some(q => q.ip === h.ip)) fh.get(a.o).push(h) } }
    return { dist, fh }
  };
  const pwOk = (r, o, L) => L === 1 ? (r.I.c.isis.apw || '') === (o.I.c.isis.apw || '') : (r.I.c.isis.dpw || '') === (o.I.c.isis.dpw || '');
  // L1/L2 라우터가 L2 로 누설할 L1 경로 (L1 SPF 결과)
  const l1spf = new Map();
  for (const r of rs) if (r.lv.includes(1)) l1spf.set(r, spf(r, 1, o => o.net.area === r.net.area && pwOk(r, o, 1)));
  const att = r => r.lv.includes(2) && r.adj.some(a => a.lv.includes(2) && a.o.net.area !== r.net.area);
  const leak = new Map();
  for (const r of rs) { if (!(r.lv.includes(1) && r.lv.includes(2))) continue; const S = l1spf.get(r), out = [];
    for (const [o, d] of S.dist) for (const pf of adv.get(o)[1]) out.push({ p: pf.p, l: pf.l, m: d + pf.m }); leak.set(r, out) }
  const routes = {}, db = {};
  for (const r of rs) {
    const best = {}, conn = new Set((RIB[r.k] || []).filter(e => e.src === 'C').map(e => e.p + '/' + e.l));
    const put = (pf, m, src, nhs) => { const key = pf.p + '/' + pf.l; if (conn.has(key) || !nhs.length) return; const cur = best[key];
      const rank = s => s === 'i L1' ? 1 : 2;
      if (!cur || rank(src) < rank(cur.src) || (rank(src) === rank(cur.src) && m < cur.m)) best[key] = { p: pf.p, l: pf.l, ad: 115, m, src, nhs: nhs.slice() };
      else if (rank(src) === rank(cur.src) && m === cur.m) for (const h of nhs) if (!cur.nhs.some(q => q.ip === h.ip)) cur.nhs.push(h) };
    if (r.lv.includes(1)) { const S = l1spf.get(r); for (const [o, d] of S.dist) if (o !== r) for (const pf of adv.get(o)[1]) put(pf, d + pf.m, 'i L1', S.fh.get(o));
      if (!r.lv.includes(2)) { let nb = null; for (const [o, d] of S.dist) if (o !== r && att(o) && (!nb || d < nb.d)) nb = { o, d }; if (nb) put({ p: '0.0.0.0', l: 0 }, nb.d, 'i L1', S.fh.get(nb.o)) } }
    if (r.lv.includes(2)) { const S = spf(r, 2, o => pwOk(r, o, 2)); for (const [o, d] of S.dist) if (o !== r) { for (const pf of adv.get(o)[2]) put(pf, d + pf.m, 'i L2', S.fh.get(o)); for (const pf of leak.get(o) || []) put(pf, d + pf.m, 'i L2', S.fh.get(o)) } }
    routes[r.k] = Object.values(best)
  }
  for (const r of rs) { db[r.I.id] = { lsp: adv.get(r), leak: leak.get(r) || [], att: att(r) }; if (r.lv.includes(1)) r.sp[1] = l1spf.get(r); if (r.lv.includes(2)) r.sp[2] = spf(r, 2, o => pwOk(r, o, 2)) }
  return { R, rs, routes, db }
}
const _computeBgp = computeBgp;
computeBgp = function (INST, RIB, learned, owner, routing) {
  let IS = null;
  if (Object.values(INST).some(I => I.c.isis)) { IS = isisCompute(INST, RIB, routing); for (const [k, rr] of Object.entries(IS.routes)) learned[k].push(...rr) }
  const r = _computeBgp(INST, RIB, learned, owner, routing); r.isis = IS; return r
};
const _routeAll = routeAll;
let LAST_R = null;
routeAll = function (...a) { LAST_R = _routeAll(...a); return LAST_R };
for (const m of ['config-router']) ov(m, 'redistribute isis <...>', (a, x) => { const Pr = routerObj(x.c, x.s); if (!Pr) return '% 라우팅 프로세스 안에서 쓰는 명령입니다'; Pr.redist = (Pr.redist || []).filter(r => r.from !== 'isis'); if (!x.neg) Pr.redist.push({ from: 'isis', id: '' }); x.ch() });
ov('config', 'router isis [tag]', (a, x) => { if (x.neg) { delete x.c.isis; x.ch(); return '' } x.c.isis = x.c.isis || { tag: a.tag || '', net: '', type: 'level-1-2', passive: [], redist: [], dio: false, wide: false, apw: '', dpw: '', ol: false }; x.s.mode = 'config-router-isis'; x.s.ctx = { proto: 'isis' }; x.ch() });
const IS = x => x.c.isis;
SPECS['config-router-isis'] = [
  ['net <n>', (a, x) => { if (x.neg) { IS(x).net = ''; x.ch(); return '' } if (!isisNet(a.n)) return '% Invalid NET — 예: 49.0001.0000.0000.0001.00 (영역.시스템ID 3묶음.00)'; IS(x).net = a.n.toLowerCase(); x.ch() }],
  ['is-type {t:level-1|level-1-2|level-2-only}', (a, x) => { IS(x).type = x.neg ? 'level-1-2' : a.t; x.ch() }],
  ['metric-style {m:wide|narrow|transition}', (a, x) => { IS(x).wide = !x.neg && a.m !== 'narrow'; x.ch() }],
  ['passive-interface <ifn>', (a, x) => { const n = canonIf(x.c, a.ifn); IS(x).passive = IS(x).passive.filter(q => q !== n); if (!x.neg) IS(x).passive.push(n); x.ch() }],
  ['redistribute {from:connected|static|ospf|eigrp|rip|bgp} <...>', (a, x) => { const lv = a.restTk.find(w => /^level-(1|2|1-2)$/i.test(w)); IS(x).redist = IS(x).redist.filter(r => r.from !== a.from); if (!x.neg) IS(x).redist.push({ from: a.from, lv: lv ? (lv === 'level-1' ? 'level-1' : lv === 'level-2' ? 'level-2-only' : 'level-1-2') : 'level-2-only' }); x.ch() }],
  ['default-information originate <...>', (a, x) => { IS(x).dio = !x.neg; x.ch() }],
  ['area-password <p> <...>', (a, x) => { IS(x).apw = x.neg ? '' : a.p; x.ch() }], ['domain-password <p> <...>', (a, x) => { IS(x).dpw = x.neg ? '' : a.p; x.ch() }],
  ['set-overload-bit <...>', (a, x) => { IS(x).ol = !x.neg; x.ch() }],
  ['log-adjacency-changes <...>', OK], ['address-family <...>', OK], ['max-lsp-lifetime <...>', OK], ['lsp-refresh-interval <...>', OK], ['spf-interval <...>', OK], ['nsf <...>', OK], ['bfd <...>', OK], ['hostname dynamic', OK]];
const isIf = x => { const p = P(x); if (!p) return null; p.isis = p.isis || { on: false }; return p.isis };
ov('config-if', 'ip router isis [tag]', (a, x) => { const o = isIf(x); if (!o) return '% 인터페이스 아님'; o.on = !x.neg; o.tag = a.tag || ''; x.ch() });
ov('config-if', 'isis metric <n> [lv]', (a, x) => { const o = isIf(x); if (!o) return '% 인터페이스 아님'; o.metric = o.metric || {}; const k = a.lv === 'level-1' ? 1 : a.lv === 'level-2' ? 2 : 'all'; if (x.neg) delete o.metric[k]; else o.metric[k] = Math.max(1, +a.n); x.ch() });
ov('config-if', 'isis circuit-type {t:level-1|level-1-2|level-2-only}', (a, x) => { const o = isIf(x); if (!o) return '% 인터페이스 아님'; o.ct = x.neg ? '' : a.t; x.ch() });
ov('config-if', 'isis network point-to-point', (a, x) => { const o = isIf(x); if (!o) return '% 인터페이스 아님'; o.p2p = !x.neg; x.ch() });
ov('config-if', 'isis password <p> <...>', (a, x) => { const o = isIf(x); if (!o) return '% 인터페이스 아님'; o.pw = x.neg ? '' : a.p; x.ch() });
ov('config-if', 'isis priority <n> <...>', (a, x) => { const o = isIf(x); if (!o) return '% 인터페이스 아님'; o.prio = x.neg ? null : +a.n; x.ch() });
ov('config-if', 'isis <...>', OK);
// NX-OS · EOS: 인터페이스 아래 "isis enable TAG" / "ip router isis TAG"
ov('config-if', 'isis enable <tag>', (a, x) => { const o = isIf(x); if (!o) return '% 인터페이스 아님'; o.on = !x.neg; o.tag = a.tag; x.ch() });
ov('config', 'feature isis', OK);

const isisOf = x => x.C().bgp.isis;
const lvTxt = lv => lv.length === 2 ? 'L1L2' : lv.length ? 'L' + lv[0] : '-';
ov('exec', 'show isis neighbors [~detail]', (a, x) => { const S = isisOf(x); const r = S?.R[x.id]; if (!r) return '% IS-IS 가 이 장비에서 동작하지 않음'; if (r.bad) return '% ' + r.bad;
  const rows = r.adj.map(q => `${(q.o.I.c.host).padEnd(14)} ${(q.lv.length ? lvTxt(q.lv) : '-').padEnd(4)} ${SIF(q.x.name).padEnd(13)} ${q.y.ip.padEnd(15)} ${(q.lv.length ? 'UP' : 'INIT').padEnd(5)} ${q.lv.length ? '27' : '-'.padEnd(2)}       ${q.x.ref.isis.p2p ? '00' : q.o.I.c.host + '.01'}${q.why ? '\n    ↳ ' + q.why : ''}`);
  return `Tag ${x.c.isis.tag || 'null'}:\nSystem Id      Type Interface     IP Address      State Holdtime Circuit Id\n` + (rows.join('\n') || '(인접 없음 — 인터페이스에 ip router isis, 같은 서브넷 확인)') });
ov('exec', 'show clns neighbors', (a, x) => cmdRun(SPECS.exec, ['show', 'isis', 'neighbors'], x));
ov('exec', 'show isis database [~detail]', (a, x) => { const S = isisOf(x); if (!S?.R[x.id] || S.R[x.id].bad) return '% IS-IS 가 이 장비에서 동작하지 않음'; const me = S.R[x.id], out = [];
  for (const L of [1, 2]) { if (!me.lv.includes(L)) continue; out.push(`\nIS-IS Level-${L} Link State Database:`, 'LSPID                 LSP Seq Num  LSP Checksum  LSP Holdtime/Rcvd  ATT/P/OL');
    for (const r of S.rs) { if (!r.lv.includes(L) || (L === 1 && r.net.area !== me.net.area)) continue; const d = S.db[r.I.id];
      out.push(`${(r.I.c.host + '.00-00' + (r === me ? ' *' : '')).padEnd(22)}0x${(hash(r.I.id + L) % 0xffff).toString(16).padStart(8, '0')}   0x${(hash(r.I.id) % 0xffff).toString(16).padStart(4, '0')}        1101/*             ${L === 1 && d.att ? 1 : 0}/0/${r.ol ? 1 : 0}`);
      if (a.detail) { out.push(`  Area Address: ${r.net.area}`, ...d.lsp[L].map(p => `  ${p.ext ? 'IP-External' : 'IP'} ${p.p}/${p.l}  Metric: ${p.m}`), ...(L === 2 ? d.leak.map(p => `  IP ${p.p}/${p.l}  Metric: ${p.m} (L1 누설)`) : []), ...r.adj.filter(q => q.lv.includes(L)).map(q => `  Metric: ${q.c[L]}  IS ${q.o.I.c.host}.00`)) } } }
  return out.join('\n') });
ov('exec', 'show isis topology', (a, x) => { const C = x.C(), S = C.bgp.isis; if (!S?.R[x.id]) return '% IS-IS 가 이 장비에서 동작하지 않음'; const rib = C.ribi[x.id] || [];
  const me = S.R[x.id]; return [1, 2].filter(L => me.sp?.[L]).map(L => `IS-IS paths to level-${L} routers\nSystem Id            Metric     Next-Hop             Interface   SNPA\n` + S.rs.filter(r => r !== me && (L === 2 || r.net.area === me.net.area) && r.lv.includes(L)).map(r => { const d = me.sp[L].dist.get(r), h = me.sp[L].fh.get(r)?.[0]; return `${r.I.c.host.padEnd(20)} ${(d != null ? String(d) : '**').padEnd(10)} ${h ? (C.owner[h.ip]?.[0] ? C.cfg[C.owner[h.ip][0].id].host : h.ip).padEnd(20) : ''} ${h ? SIF(h.ifn) : ''}` }).join('\n')).join('\n\n') });
ov('exec', 'show ip route isis', (a, x) => { const t = showRoute(x.t, x.C(), x.id); const L = t.split('\n'); const i = L.findIndex(l => /^Gateway/.test(l)); return L.slice(0, i + 2).join('\n') + '\n' + (L.slice(i + 2).filter(l => /^i/.test(l)).join('\n') || '(IS-IS 경로 없음)') });
const _showRoute = showRoute;
showRoute = function (...a) { const s = _showRoute(...a); return s.replace('* - candidate default', '* - candidate default, i - IS-IS, L1 - IS-IS level-1, L2 - IS-IS level-2') };
hooks.push({
  global: c => { const s = c.isis; if (!s) return []; const L = [`router isis${s.tag ? ' ' + s.tag : ''}`]; if (s.net) L.push(` net ${s.net}`); if (s.type !== 'level-1-2') L.push(` is-type ${s.type}`); if (s.wide) L.push(' metric-style wide'); if (s.apw) L.push(` area-password ${s.apw}`); if (s.dpw) L.push(` domain-password ${s.dpw}`); if (s.ol) L.push(' set-overload-bit');
    for (const p of s.passive) L.push(` passive-interface ${p}`); for (const r of s.redist) L.push(` redistribute ${r.from}${r.lv !== 'level-2-only' ? ' ' + (r.lv === 'level-1' ? 'level-1' : 'level-1-2') : ''}`); if (s.dio) L.push(' default-information originate'); L.push('!'); return L },
  ifLines: (c, n, p) => { const o = p.isis; if (!o) return []; const L = []; if (o.on) L.push(` ip router isis${o.tag ? ' ' + o.tag : ''}`); for (const [k, v] of Object.entries(o.metric || {})) L.push(` isis metric ${v}${k === 'all' ? '' : ' level-' + k}`); if (o.ct) L.push(` isis circuit-type ${o.ct}`); if (o.p2p) L.push(' isis network point-to-point'); if (o.pw) L.push(` isis password ${o.pw}`); if (o.prio != null) L.push(` isis priority ${o.prio}`); return L }
});

/* ===================================================== MPLS LDP ===================================================== */
function ldpCompute(C) {
  if (C._ldp) return C._ldp;
  const rid = {}, ifs = {}, sess = {}, disc = {};
  for (const [id, c] of Object.entries(C.cfg)) {
    const xs = (C.IF[id] || []).filter(y => y.up && y.ref.mpls && !y.vrf); if (!xs.length) continue; ifs[id] = xs;
    const forced = c.ldpRid && (C.IF[id] || []).find(y => y.name === canonIf(c, c.ldpRid) && y.up);
    const lo = (C.IF[id] || []).filter(y => y.loop && y.up && !y.vrf).sort((a, b) => ip2n(b.ip) - ip2n(a.ip))[0];
    const any = (C.IF[id] || []).filter(y => y.up && !y.vrf && !y.tun).sort((a, b) => ip2n(b.ip) - ip2n(a.ip))[0];
    rid[id] = (forced || lo || any)?.ip || null
  }
  for (const [id, xs] of Object.entries(ifs)) for (const x of xs) for (const [o, ys] of Object.entries(ifs)) { if (o === id) continue;
    for (const y of ys) if (y.dom === x.dom && inPfx(y.ip, x.ip, x.len)) { (disc[id] = disc[id] || []).push({ x, o, y });
      const k = [id, o].sort().join('|'); if (sess[k]) { sess[k].links.push(x.name); continue }
      const A = C.cfg[id], B = C.cfg[o]; let why = '';
      if (!rid[id] || !rid[o]) why = 'LDP 라우터 ID 없음';
      else if (!lpm(C.ribi[id], rid[o])) why = `${A.host} 에서 상대 LDP ID ${rid[o]} 로 가는 경로 없음 (IGP 에 루프백 광고 확인)`;
      else if (!lpm(C.ribi[o], rid[id])) why = `${B.host} 에서 상대 LDP ID ${rid[id]} 로 가는 경로 없음 (IGP 에 루프백 광고 확인)`;
      else { const pa = A.ldpPw?.[rid[o]] ?? A.ldpPw?.['*'] ?? '', pb = B.ldpPw?.[rid[id]] ?? B.ldpPw?.['*'] ?? ''; if (pa !== pb) why = 'LDP 암호(TCP MD5) 불일치' }
      sess[k] = { a: id, b: o, up: !why, why, links: [x.name] } } }
  // 라벨: 장비마다 FEC(전역 IGP 경로 · 연결망)에 지역 라벨
  const lbl = {};
  for (const id of Object.keys(ifs)) { const rib = (C.ribi[id] || []).filter(e => !e.vpn && e.src !== 'B'); const m = {}; let n = 16 + (hash(id) % 50) * 10; for (const e of rib) m[e.p + '/' + e.l] = e.src === 'C' ? 'imp-null' : n++; lbl[id] = m }
  const sessOf = (a, b) => sess[[a, b].sort().join('|')];
  return (C._ldp = { rid, ifs, sess, disc, lbl, sessOf })
}
window.ldpCompute = ldpCompute;
// LSP 구간(라벨 붙임 → 제거)에서 이웃끼리 LDP 세션이 실제로 올라와 있어야 통과
const _labTrace = labTrace;
labTrace = function (t, srcId, dstIp, pk0, failN, failL, ctx = {}) {
  const r = _labTrace(t, srcId, dstIp, pk0, failN, failL, ctx); if (!r.ok) return r;
  const st = r.steps.filter(s => !s.sub), i0 = st.findIndex(s => /MPLS 라벨 붙임/.test(s.route || '')); if (i0 < 0) return r;
  const i1 = st.findIndex((s, i) => i > i0 && /MPLS 라벨 제거/.test(s.route || '')); const end = i1 < 0 ? st.length - 1 : i1;
  const C = labCompute(t, failN, failL), L = ldpCompute(C);
  for (let i = i0; i < end; i++) { const a = st[i].dev, b = st[i + 1].dev; const s = L.sessOf(a, b);
    if (!s || !s.up) { const why = `MPLS LSP 끊김 — ${C.cfg[a].host} ↔ ${C.cfg[b].host} LDP 세션 ${s ? '없음: ' + s.why : '없음 (mpls ip · 같은 서브넷 확인)'}`; st[i].drop = why; return { ...r, ok: false, why, at: a } } }
  return r
};
ov('config', 'mpls ldp router-id <ifn> <...>', (a, x) => { x.c.ldpRid = x.neg ? '' : canonIf(x.c, a.ifn); x.ch() });
ov('config', 'mpls ldp neighbor <ip> password <...>', (a, x) => { x.c.ldpPw = x.c.ldpPw || {}; if (x.neg) delete x.c.ldpPw[a.ip]; else x.c.ldpPw[a.ip] = a.restTk.filter(w => !/^\d$/.test(w)).join(' '); x.ch() });
ov('config', 'mpls ldp password fallback <...>', (a, x) => { x.c.ldpPw = x.c.ldpPw || {}; if (x.neg) delete x.c.ldpPw['*']; else x.c.ldpPw['*'] = a.restTk.filter(w => !/^\d$/.test(w)).join(' '); x.ch() });
ov('exec', 'show mpls ldp neighbor [~detail]', (a, x) => { const C = x.C(), L = ldpCompute(C), me = L.rid[x.id]; if (!L.ifs[x.id]) return '% LDP 가 켜진 인터페이스 없음 (interface 아래 mpls ip)';
  return Object.values(L.sess).filter(s => s.a === x.id || s.b === x.id).map(s => { const o = s.a === x.id ? s.b : s.a;
    return s.up ? `    Peer LDP Ident: ${L.rid[o]}:0; Local LDP Ident ${me}:0\n        TCP connection: ${L.rid[o]}.646 - ${me}.${11000 + hash(o) % 50000}\n        State: Oper; Msgs sent/rcvd: 42/41; Downstream\n        Up time: 00:12:31\n        LDP discovery sources:\n${(L.disc[x.id] || []).filter(d => d.o === o).map(d => `          ${d.x.name}, Src IP addr: ${d.y.ip}`).join('\n')}\n        Addresses bound to peer LDP Ident:\n          ${(C.IF[o] || []).filter(y => y.up && !y.vrf).map(y => y.ip).join('  ')}`
      : `    Peer ${C.cfg[o].host} (${L.rid[o] || '?'}): 발견(hello)만 됨 — 세션 안 열림\n        원인: ${s.why}` }).join('\n') || '(LDP 이웃 없음)' });
ov('exec', 'show mpls ldp discovery', (a, x) => { const C = x.C(), L = ldpCompute(C); if (!L.ifs[x.id]) return '% LDP 가 켜진 인터페이스 없음'; return ` Local LDP Identifier:\n    ${L.rid[x.id]}:0\n    Discovery Sources:\n    Interfaces:\n` + L.ifs[x.id].map(y => `        ${y.name} (ldp): xmit/recv\n` + (L.disc[x.id] || []).filter(d => d.x === y).map(d => `            LDP Id: ${L.rid[d.o]}:0`).join('\n')).join('\n') });
ov('exec', 'show mpls ldp bindings', (a, x) => { const C = x.C(), L = ldpCompute(C), m = L.lbl[x.id]; if (!m) return '% LDP 가 켜진 인터페이스 없음';
  return Object.entries(m).map(([f, lb]) => { const rem = Object.values(L.sess).filter(s => s.up && (s.a === x.id || s.b === x.id)).map(s => { const o = s.a === x.id ? s.b : s.a; const r = L.lbl[o]?.[f]; return r != null ? `        remote binding: lsr: ${L.rid[o]}:0, label: ${r}` : null }).filter(Boolean);
    return `  lib entry: ${f}, rev 2\n        local binding:  label: ${lb}\n${rem.join('\n')}` }).join('\n') });
ov('exec', 'show mpls forwarding-table', (a, x) => { const C = x.C(), L = ldpCompute(C), m = L.lbl[x.id]; if (!m) return '% LDP 가 켜진 인터페이스 없음';
  const rows = (C.ribi[x.id] || []).filter(e => e.src !== 'C' && !e.vpn && e.src !== 'B').map(e => { const f = e.p + '/' + e.l, h = e.nhs[0], nb = (C.owner[h.ip] || [])[0]; const s = nb && L.sessOf(x.id, nb.id);
    const out = !nb ? 'No Label' : !s?.up ? 'No Label' : L.lbl[nb.id]?.[f] === 'imp-null' ? 'Pop Label' : L.lbl[nb.id]?.[f] ?? 'No Label';
    return `${String(m[f]).padEnd(10)} ${String(out).padEnd(10)} ${f.padEnd(16)} 0             ${SIF(h.ifn).padEnd(10)} ${h.ip || ''}${out === 'No Label' && nb && !s?.up ? '   ← ' + (s?.why || 'LDP 이웃 아님') : ''}` });
  return 'Local      Outgoing   Prefix           Bytes Label   Outgoing   Next Hop\nLabel      Label      or Tunnel Id     Switched      interface\n' + rows.join('\n') });
hooks.push({ global: c => { const L = []; if (c.ldpRid) L.push(`mpls ldp router-id ${c.ldpRid} force`); for (const [ip, pw] of Object.entries(c.ldpPw || {})) L.push(ip === '*' ? `mpls ldp password fallback ${pw}` : `mpls ldp neighbor ${ip} password ${pw}`); if (L.length) L.push('!'); return L } });

/* ===================================================== BGP RR · EVPN ===================================================== */
for (const m of ['config-router', 'config-router-af']) ov(m, 'neighbor <ip> route-reflector-client', (a, x) => { const nb = x.c.bgp?.nbrs?.[a.ip]; if (!nb) return '% 먼저 neighbor remote-as 를 설정하세요'; nb.rrc = !x.neg; x.ch() });
hooks.push({ post: (txt, c) => { for (const [ip, nb] of Object.entries(c.bgp?.nbrs || {})) if (nb.rrc) txt = txt.replace(new RegExp(`^( neighbor ${ip.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} remote-as \\d+)$`, 'm'), `$1\n neighbor ${ip} route-reflector-client`); return txt } });
// EVPN VNI 별 RT (evpn → vni N l2 → route-target import/export/both X|auto)
ov('config', 'evpn', (a, x) => { x.c.evpn = x.c.evpn || { vni: {} }; x.s.mode = 'config-evpn'; x.s.ctx = {} });
SPECS['config-evpn'] = [['vni <n> l2', (a, x) => { const E = x.c.evpn; if (x.neg) { delete E.vni[a.n]; x.ch(); return '' } E.vni[a.n] = E.vni[a.n] || { imp: [], exp: [] }; x.s.mode = 'config-evpn-evi'; x.s.ctx = { vni: a.n, up: {} }; x.ch() }]];
MODEUP['config-evpn-evi'] = 'config-evpn';
SPECS['config-evpn-evi'] = [['route-target {d:import|export|both} <rt>', (a, x) => { const V = x.c.evpn.vni[x.s.ctx.vni]; for (const k of a.d === 'both' ? ['imp', 'exp'] : [a.d === 'import' ? 'imp' : 'exp']) { V[k] = V[k].filter(r => r !== a.rt); if (!x.neg) V[k].push(a.rt) } x.ch() }], ['rd <...>', OK]];
const rtsOf = (c, vni, k) => { const V = c.evpn?.vni?.[vni]; const L = (V?.[k] || []); return L.length ? L.map(r => r === 'auto' ? `${c.bgp?.asn}:${vni}` : r) : [`${c.bgp?.asn}:${vni}`] };
function evpnPath(C, R, A, B) {
  const sess = R?.bgp?.sess || {}, est = (a, b) => { for (const [ip, st] of Object.entries(sess[a] || {})) if (st.state === 'Established' && ikDev(st.peer) === b) return { ip, st, nb: C.cfg[a].bgp.nbrs[ip] }; return null };
  const evOk = (a, b) => { const s1 = est(a, b), s2 = est(b, a); return s1 && s2 && s1.nb.evpn && s2.nb.evpn ? { s1, s2 } : null };
  const d = evOk(A, B); if (d) return { ok: true, via: '직접 BGP EVPN 세션' };
  for (const S of Object.keys(C.cfg)) { if (S === A || S === B) continue; const a = evOk(A, S), b = evOk(B, S); if (!a || !b) continue;
    const ibA = !a.s1.st.ebgp, ibB = !b.s1.st.ebgp;
    if (ibA && ibB && !(a.s2.nb.rrc || b.s2.nb.rrc)) return { ok: false, why: `${C.cfg[S].host} 경유 iBGP 인데 route-reflector-client 가 없어 EVPN 경로가 반사되지 않음` };
    return { ok: true, via: `${C.cfg[S].host} 경유 (${ibA && ibB ? 'RR' : 'eBGP'})` } }
  const any = est(A, B) || est(B, A);
  if (any) return { ok: false, why: 'BGP 세션은 있지만 address-family l2vpn evpn 에서 neighbor activate 가 안 됨' };
  return { ok: false, why: 'VTEP 사이에 BGP EVPN 세션(직접 또는 RR/스파인 경유)이 없음' }
}
const _evalOverlay = evalOverlay;
evalOverlay = function (t, cfg, IF, RIB, D, owner, failN, l2, down) {
  const pend = [], D2 = { ...D, U: (a, b) => pend.push([a, b]) };
  const OV = _evalOverlay(t, cfg, IF, RIB, D2, owner, failN, l2, down);
  const C0 = { cfg };
  const bad = new Set();
  for (const e of OV.VX) { if (!e.ok) continue; const A = cfg[e.a], B = cfg[e.b]; if (!(A.vxlan?.vnis?.[e.vni]?.bgp && B.vxlan?.vnis?.[e.vni]?.bgp)) continue;
    const p = evpnPath(C0, LAST_R, e.a, e.b); if (!p.ok) { e.ok = false; e.why = 'EVPN: ' + p.why; bad.add(`v:${e.a}:${e.vlA}|v:${e.b}:${e.vlB}`); continue }
    const ia = rtsOf(A, e.vni, 'imp'), xa = rtsOf(A, e.vni, 'exp'), ib = rtsOf(B, e.vni, 'imp'), xb = rtsOf(B, e.vni, 'exp');
    if (!ib.some(r => xa.includes(r)) || !ia.some(r => xb.includes(r))) { e.ok = false; e.why = `EVPN: route-target 불일치 (${A.host} export ${xa.join(',')} / ${B.host} export ${xb.join(',')})${A.bgp?.asn !== B.bgp?.asn ? ' — eBGP 설계에서 RT auto 는 AS 번호가 달라 안 맞음: route-target 을 직접 지정' : ''}`; bad.add(`v:${e.a}:${e.vlA}|v:${e.b}:${e.vlB}`); continue }
    e.via = p.via }
  for (const [a, b] of pend) if (!bad.has(a + '|' + b)) D.U(a, b);
  for (const xs of Object.values(IF)) for (const x of xs) x.dom = D.f(x.key);
  return OV
};
ov('exec', 'show bgp l2vpn evpn summary', (a, x) => { const g = x.c.bgp; if (!g) return '% BGP not active'; const ss = x.C().bgp.sess[x.id] || {};
  return `BGP router identifier ${g.rid || devIp(x.t, x.id)}, local AS number ${g.asn}\nNeighbor        V    AS MsgRcvd MsgSent Up/Down  State/PfxRcd\n` + Object.entries(ss).filter(([ip]) => g.nbrs[ip]?.evpn).map(([ip, st]) => `${ip.padEnd(15)} 4 ${String(st.ras).padStart(5)}      30      30 00:09:12 ${st.state === 'Established' ? (g.nbrs[ip].evpn ? '6' : 'NoNeg') : st.state}`).join('\n') });
ov('exec', 'show nve peers', (a, x) => { const C = x.C(); const rows = (C.vx || []).filter(e => e.a === x.id || e.b === x.id).map(e => { const me = e.a === x.id, peer = me ? e.srcB : e.srcA; return `nve1      ${peer.padEnd(16)} ${(e.ok ? 'Up' : 'Down').padEnd(6)} ${x.c.vxlan?.vnis?.[e.vni]?.bgp ? 'CP' : 'DP'}    ${e.vni}${e.ok ? (e.via ? '   (' + e.via + ')' : '') : '   ← ' + e.why}` });
  return 'Interface Peer-IP          State  LearnType  VNI\n--------- ---------------  -----  ---------  -----\n' + (rows.join('\n') || '(VTEP 이웃 없음)') });
hooks.push({ global: c => { const E = c.evpn; if (!E || !Object.keys(E.vni).length) return []; const L = ['evpn']; for (const [n, V] of Object.entries(E.vni)) { L.push(`  vni ${n} l2`, '    rd auto'); for (const r of V.imp) L.push(`    route-target import ${r}`); for (const r of V.exp) L.push(`    route-target export ${r}`) } L.push('!'); return L } });

/* ===================================================== QoS ===================================================== */
const DSCP = { default: 0, be: 0, ef: 46, af11: 10, af12: 12, af13: 14, af21: 18, af22: 20, af23: 22, af31: 26, af32: 28, af33: 30, af41: 34, af42: 36, af43: 38, cs0: 0, cs1: 8, cs2: 16, cs3: 24, cs4: 32, cs5: 40, cs6: 48, cs7: 56 };
const dscpN = v => { const k = String(v).toLowerCase(); return DSCP[k] ?? (/^\d+$/.test(k) && +k < 64 ? +k : null) };
const dscpName = n => Object.entries(DSCP).find(([k, v]) => v === n && k !== 'be' && k !== 'cs0')?.[0] || String(n);
const PROTO = { ipv6: ['ipv6', null], http: ['tcp', 80], 'secure-http': ['tcp', 443], https: ['tcp', 443], ssh: ['tcp', 22], telnet: ['tcp', 23], dns: ['udp', 53], snmp: ['udp', 161], ntp: ['udp', 123], sip: ['udp', 5060], ftp: ['tcp', 21], smtp: ['tcp', 25], bgp: ['tcp', 179], rdp: ['tcp', 3389], citrix: ['tcp', 1494], icmp: ['icmp', null], rtp: ['udp', 'rtp'] };
const rateMbps = s => { const m = String(s).toLowerCase().match(/^([\d.]+)\s*([kmg]?)(bps)?$/); if (!m) return null; const n = +m[1]; return m[2] === 'g' ? n * 1000 : m[2] === 'm' ? n : m[2] === 'k' ? n / 1000 : n / 1e6 };
const Q = c => c.qos || (c.qos = { cm: {}, pm: {} });
ov('config', 'class-map [k] <name>', (a, x) => { const k = (a.k || '').toLowerCase(); let name = a.name, any = false; if (k && !['match-any', 'match-all'].includes(k)) return '% 사용법: class-map [match-any|match-all] NAME'; any = k === 'match-any';
  if (x.neg) { delete Q(x.c).cm[name]; x.ch(); return '' } const cm = Q(x.c).cm[name] = Q(x.c).cm[name] || { any, m: [] }; cm.any = any; x.s.mode = 'config-cmap'; x.s.ctx = { cm: name }; x.ch() });
ov('config', 'class-map <name>', (a, x) => cmdRun(SPECS.config, ['class-map', 'match-all', a.name], x));
const CM = x => Q(x.c).cm[x.s.ctx.cm];
const cmAdd = (x, m) => { const c = CM(x); const k = JSON.stringify(m); c.m = c.m.filter(q => JSON.stringify(q) !== k); if (!x.neg) c.m.push(m); x.ch() };
SPECS['config-cmap'] = [
  ['match access-group name <acl>', (a, x) => cmAdd(x, { acl: a.acl })], ['match access-group <acl>', (a, x) => cmAdd(x, { acl: a.acl })],
  ['match dscp <...>', (a, x) => { const v = a.restTk.map(dscpN); if (v.some(q => q == null)) return '% DSCP 값 오류 (ef, af41, cs3, 0-63)'; cmAdd(x, { dscp: v }) }],
  ['match ip dscp <...>', (a, x) => { const v = a.restTk.map(dscpN); if (v.some(q => q == null)) return '% DSCP 값 오류'; cmAdd(x, { dscp: v }) }],
  ['match ip precedence <...>', (a, x) => cmAdd(x, { dscp: a.restTk.map(p => +p * 8) })],
  ['match protocol <p>', (a, x) => { if (!PROTO[a.p.toLowerCase()]) return `% 지원 프로토콜: ${Object.keys(PROTO).join(', ')}`; cmAdd(x, { proto: a.p.toLowerCase() }) }],
  ['match any', (a, x) => cmAdd(x, { any: true })], ['description <...>', OK]];
ov('config', 'policy-map <name>', (a, x) => { if (x.neg) { delete Q(x.c).pm[a.name]; x.ch(); return '' } Q(x.c).pm[a.name] = Q(x.c).pm[a.name] || { cls: [] }; x.s.mode = 'config-pmap'; x.s.ctx = { pm: a.name }; x.ch() });
const pmClass = (a, x) => { const pm = Q(x.c).pm[x.s.ctx.pm]; if (x.neg) { pm.cls = pm.cls.filter(c => c.name !== a.cls); x.ch(); return '' } if (a.cls !== 'class-default' && !Q(x.c).cm[a.cls]) return `% class-map ${a.cls} not configured`; if (!pm.cls.some(c => c.name === a.cls)) pm.cls.push({ name: a.cls }); x.s.mode = 'config-pmap-c'; x.s.ctx = { pm: x.s.ctx.pm, cls: a.cls, up: { pm: x.s.ctx.pm } }; x.ch() };
SPECS['config-pmap'] = [['class <cls>', pmClass], ['description <...>', OK]];
MODEUP['config-pmap-c'] = 'config-pmap';
const PC = x => Q(x.c).pm[x.s.ctx.pm].cls.find(c => c.name === x.s.ctx.cls);
const pcSet = (x, k, v) => { const c = PC(x); if (x.neg) delete c[k]; else c[k] = v; x.ch() };
SPECS['config-pmap-c'] = [
  ['police <...>', (a, x) => { const tk = a.restTk.filter(w => !/^(cir|rate|bc|be)$/i.test(w)); let r = null; if (/^percent$/i.test(tk[0])) r = { pct: +tk[1] }; else { const v = rateMbps(tk[0]); if (v == null) return '% 사용법: police 10000000 (bps) 또는 police cir 10m · police rate percent 10'; r = { mbps: v } }
    const ex = a.restTk.join(' ').match(/exceed-action (\S+)(?: (\S+))?/i); r.exceed = ex ? ex[1].toLowerCase() : 'drop'; r.mark = ex && /set-dscp-transmit/i.test(ex[1]) ? dscpN(ex[2]) : null; pcSet(x, 'police', r) }],
  ['shape average <...>', (a, x) => { const tk = a.restTk; const r = /^percent$/i.test(tk[0]) ? { pct: +tk[1] } : { mbps: rateMbps(tk[0]) }; if (r.mbps == null && r.pct == null) return '% 사용법: shape average 50000000'; pcSet(x, 'shape', r) }],
  ['priority <...>', (a, x) => { const tk = a.restTk; pcSet(x, 'prio', !tk.length ? { mbps: null } : /^percent$/i.test(tk[0]) ? { pct: +tk[1] } : { mbps: +tk[0] / 1000 }) }],
  ['bandwidth <...>', (a, x) => { const tk = a.restTk.filter(w => !/^remaining$/i.test(w)); pcSet(x, 'bw', /^percent$/i.test(tk[0]) ? { pct: +tk[1] } : { mbps: +tk[0] / 1000 }) }],
  ['set dscp <v>', (a, x) => { const v = dscpN(a.v); if (v == null) return '% DSCP 값 오류'; pcSet(x, 'set', v) }], ['set ip dscp <v>', (a, x) => { const v = dscpN(a.v); if (v == null) return '% DSCP 값 오류'; pcSet(x, 'set', v) }],
  ['fair-queue <...>', OK], ['random-detect <...>', OK], ['queue-limit <...>', OK], ['service-policy <...>', OK], ['class <cls>', pmClass], ['policy-map <name>', (a, x) => cmdRun(SPECS.config, ['policy-map', a.name], x)]];
ov('config-if', 'service-policy {d:input|output} <name>', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; if (!x.neg && !Q(x.c).pm[a.name]) return `% policy map ${a.name} not configured`; p.sp = p.sp || {}; if (x.neg) delete p.sp[a.d]; else p.sp[a.d] = a.name; x.ch() });
function classify(c, pm, pk, dscp) {
  for (const cl of pm.cls) { if (cl.name === 'class-default') continue; const cm = c.qos.cm[cl.name]; if (!cm) continue;
    const hit = m => m.any ? true : m.acl ? (pk.v6 ? !!c.ip6?.acls?.[m.acl] && window.PROTO6.aclEval6(c.ip6.acls[m.acl], pk).act === 'permit' : aclEval(c.acls[m.acl], pk).act === 'permit' && !!c.acls[m.acl]) : m.dscp ? m.dscp.includes(dscp) : m.proto === 'ipv6' ? !!pk.v6 : m.proto ? (() => { const [pr, po] = PROTO[m.proto]; return pk.proto === pr && (po == null || (po === 'rtp' ? pk.port >= 16384 && pk.port <= 32767 : pk.port === po)) })() : false;
    if (cm.m.length && (cm.any ? cm.m.some(hit) : cm.m.every(hit))) return cl }
  return pm.cls.find(c => c.name === 'class-default') || { name: 'class-default' }
}
const rOf = (r, bw) => r ? (r.pct != null ? bw * r.pct / 100 : r.mbps) : null;
window.QOSSTAT = window.QOSSTAT || {};
const _labSimBase = labSimulate; const _labSimulate = (t, fl, a, b) => window.labSimV6 ? window.labSimV6(_labSimBase, t, fl, a, b) : _labSimBase(t, fl, a, b);
labSimulate = function (t, flows, failN, failL) {
  const out = _labSimulate(t, flows, failN, failL); const cfg = t.lab.cfg;
  const any = Object.values(cfg).some(c => c.qos && Object.keys(c.qos.pm || {}).length);
  const ST = window.QOSSTAT[t.id] = {}; const stat = (dev, ifn, dir, cls) => { const k = `${dev}|${ifn}|${dir}`; const s = ST[k] = ST[k] || {}; return s[cls] = s[cls] || { off: 0, conf: 0, exc: 0, drop: 0, n: 0 } };
  const Qs = {}, F = {};
  for (const f of flows) { const r = out.res[f.id]; if (!r?.ok || !r.trace) continue;
    let rate = +f.mbps, dscp = +(f.dscp || 0); const pk = r.v6 ? { v6: true, proto: f.proto || 'tcp', src: devIp6(t, f.src), dst: f.dstIp && String(f.dstIp).includes(':') ? f.dstIp : devIp6(t, f.dst), port: f.port || null } : { proto: f.proto || 'tcp', src: devIp(t, f.src), dst: f.dstIp || devIp(t, f.dst), port: f.port || null };
    const fr = F[f.id] = { f, notes: [], hops: [], off: rate };
    for (const st of r.trace.steps.filter(s => !s.sub)) { const c = cfg[st.dev]; if (!c) continue;
      for (const [dir, ifn] of [['input', st.inIf], ['output', st.out]]) { if (!ifn) continue; const ref = (r.v6 ? window.PROTO6.ifsOf(t, labCompute(t, failN, failL), st.dev) : (labCompute(t, failN, failL).IF[st.dev] || [])).find(y => y.name === ifn)?.ref; const pmN = ref?.sp?.[dir]; const pm = pmN && c.qos?.pm?.[pmN];
        const bw = linkBw(t, st.dev, ifn.replace(/\.\d+$/, ''));
        if (pm) { const cl = classify(c, pm, pk, dscp); const s = stat(st.dev, ifn, dir, cl.name); s.off += rate; s.n++;
          if (cl.set != null && cl.set !== dscp) { fr.notes.push(`${c.host} ${SIF(ifn)} ${dir === 'input' ? '입력' : '출력'}: class ${cl.name} → DSCP ${dscpName(dscp)}→${dscpName(cl.set)}`); dscp = cl.set }
          if (cl.police) { const cir = rOf(cl.police, bw); if (rate > cir) { const ex = rate - cir; s.conf += cir; s.exc += ex;
              if (cl.police.exceed === 'drop') { fr.notes.push(`${c.host} ${SIF(ifn)}: class ${cl.name} police ${fmtM(cir)} 초과 ${fmtM(ex)} 버림`); rate = cir } else if (cl.police.mark != null) fr.notes.push(`${c.host} ${SIF(ifn)}: police 초과분 DSCP ${dscpName(cl.police.mark)} 로 낮춤`) } else s.conf += rate }
          if (cl.shape) { const sh = rOf(cl.shape, bw); if (rate > sh) { fr.notes.push(`${c.host} ${SIF(ifn)}: class ${cl.name} shape ${fmtM(sh)} — 초과분 대기열 지연 후 버림`); s.drop += rate - sh; rate = sh } }
          if (dir === 'output') (Qs[st.dev + '|' + ifn] = Qs[st.dev + '|' + ifn] || { dev: st.dev, ifn, bw, pm, items: [] }).items.push({ fr, cl, rate, hop: fr.hops.length });
        } else if (dir === 'output') (Qs[st.dev + '|' + ifn] = Qs[st.dev + '|' + ifn] || { dev: st.dev, ifn, bw, pm: null, items: [] }).items.push({ fr, cl: null, rate, hop: fr.hops.length });
        if (dir === 'output') fr.hops.push(rate) } }
    fr.after = rate
  }
  // 출구 혼잡: 우선(priority) → 보장(bandwidth) → 나머지 비례 / 정책 없으면 FIFO 비례 손실
  for (const q of Object.values(Qs)) { const tot = q.items.reduce((s, i) => s + i.rate, 0); if (tot <= q.bw + 1e-9) continue; let cap = q.bw; const give = new Map();
    if (q.pm) { const byC = new Map(); for (const it of q.items) { const k = it.cl?.name || 'class-default'; (byC.get(k) || byC.set(k, []).get(k)).push(it) }
      const share = (items, amt) => { const d = items.reduce((s, i) => s + (i.rate - (give.get(i) || 0)), 0); for (const i of items) { const want = i.rate - (give.get(i) || 0); const g = d > 0 ? Math.min(want, amt * want / d) : 0; give.set(i, (give.get(i) || 0) + g) } return Math.min(amt, d) };
      for (const [k, items] of byC) { const cl = items[0].cl; if (!cl?.prio) continue; const lim = cl.prio.mbps == null && cl.prio.pct == null ? cap : Math.min(cap, rOf(cl.prio, q.bw)); cap -= share(items, lim) }
      for (const [k, items] of byC) { const cl = items[0].cl; if (!cl?.bw || cl.prio) continue; cap -= share(items, Math.min(cap, rOf(cl.bw, q.bw))) }
      const rest = [...byC.values()].flat().filter(i => !i.cl?.prio); const w = rest.reduce((s, i) => s + (i.rate - (give.get(i) || 0)), 0); if (w > 0) for (const i of rest) give.set(i, (give.get(i) || 0) + Math.min(i.rate - (give.get(i) || 0), cap * (i.rate - (give.get(i) || 0)) / w)) }
    else for (const i of q.items) give.set(i, i.rate * q.bw / tot);
    for (const i of q.items) { const g = give.get(i) || 0; if (g < i.rate - 1e-6) { i.fr.notes.push(`${cfg[q.dev].host} ${SIF(q.ifn)} 혼잡 (${fmtM(tot)} > ${fmtM(q.bw)}) — ${i.cl ? 'class ' + i.cl.name + ' ' : 'FIFO '}${fmtM(i.rate - g)} 손실`); i.fr.after = Math.min(i.fr.after, g); if (i.cl) stat(q.dev, q.ifn, 'output', i.cl.name).drop += i.rate - g } } }
  for (const fr of Object.values(F)) { const r = out.res[fr.f.id]; const drop = fr.off - fr.after; if (!fr.notes.length && !any) continue; r.qos = { off: fr.off, got: fr.after, drop, notes: fr.notes, text: `${fmtM(fr.after)} / ${fmtM(fr.off)} 전달${drop > 0.005 ? ` · ${fmtM(drop)} 손실 (${Math.round(100 * drop / fr.off)}%)` : ''}${fr.f.dscp ? '' : ''}` } }
  return out
};
const fmtM = v => v >= 1000 ? (v / 1000).toFixed(2) + 'Gbps' : v >= 1 ? (+v.toFixed(2)) + 'Mbps' : Math.round(v * 1000) + 'kbps';
ov('exec', 'show policy-map', (a, x) => Object.entries(Q(x.c).pm).map(([n, pm]) => `  Policy Map ${n}\n` + pm.cls.map(c => `    Class ${c.name}\n${c.prio ? `      priority ${c.prio.pct != null ? c.prio.pct + '%' : c.prio.mbps != null ? c.prio.mbps * 1000 + ' (kbps)' : ''}\n` : ''}${c.bw ? `      bandwidth ${c.bw.pct != null ? c.bw.pct + '%' : c.bw.mbps * 1000 + ' (kbps)'}\n` : ''}${c.police ? `      police ${c.police.pct != null ? 'rate percent ' + c.police.pct : 'cir ' + c.police.mbps * 1e6} exceed ${c.police.exceed}\n` : ''}${c.shape ? `      shape average ${c.shape.pct != null ? 'percent ' + c.shape.pct : c.shape.mbps * 1e6}\n` : ''}${c.set != null ? `      set dscp ${dscpName(c.set)}\n` : ''}`).join('')).join('\n') || '(policy-map 없음)');
ov('exec', 'show class-map', (a, x) => Object.entries(Q(x.c).cm).map(([n, cm]) => ` Class Map ${cm.any ? 'match-any' : 'match-all'} ${n}\n` + cm.m.map(m => `   Match ${m.any ? 'any' : m.acl ? 'access-group name ' + m.acl : m.dscp ? 'dscp ' + m.dscp.map(dscpName).join(' ') : 'protocol ' + m.proto}`).join('\n')).join('\n') || '(class-map 없음)');
ov('exec', 'show policy-map interface [ifn]', (a, x) => { const C = x.C(), ST = window.QOSSTAT[x.t.id] || {}, rows = [];
  for (const y of C.IF[x.id] || []) { if (a.ifn && y.name !== canonIf(x.c, a.ifn)) continue; for (const dir of ['input', 'output']) { const n = y.ref.sp?.[dir]; if (!n) continue; const pm = x.c.qos?.pm?.[n]; const S = ST[`${x.id}|${y.name}|${dir}`] || {};
    rows.push(` ${y.name}\n\n  Service-policy ${dir}: ${n}\n` + (pm?.cls || []).map(c => { const s = S[c.name] || { off: 0, conf: 0, exc: 0, drop: 0, n: 0 }; return `\n    Class-map: ${c.name} (${c.name === 'class-default' ? 'match-any' : x.c.qos.cm[c.name]?.any ? 'match-any' : 'match-all'})\n      ${s.n} flows, offered rate ${Math.round(s.off * 1e6)} bps, drop rate ${Math.round((s.drop + (c.police?.exceed === 'drop' ? s.exc : 0)) * 1e6)} bps${c.police ? `\n      police: cir ${Math.round(rOf(c.police, linkBw(x.t, x.id, y.name)) * 1e6)} bps\n        conformed ${Math.round(s.conf * 1e6)} bps, actions: transmit\n        exceeded ${Math.round(s.exc * 1e6)} bps, actions: ${c.police.exceed}` : ''}${c.prio ? '\n      Priority: Strict' : ''}${c.bw ? `\n      Queueing\n      bandwidth ${c.bw.pct != null ? c.bw.pct + '%' : c.bw.mbps * 1000 + ' kbps'}` : ''}${c.set != null ? `\n      QoS Set\n        dscp ${dscpName(c.set)}` : ''}` }).join('\n')) } }
  return rows.join('\n\n') || '(service-policy 가 붙은 인터페이스 없음)\n※ 카운터는 시뮬레이션 탭에서 넣은 흐름으로 계산합니다' });
hooks.push({
  global: c => { const q = c.qos; if (!q) return []; const L = []; for (const [n, cm] of Object.entries(q.cm)) { L.push(`class-map ${cm.any ? 'match-any' : 'match-all'} ${n}`); for (const m of cm.m) L.push(` match ${m.any ? 'any' : m.acl ? 'access-group name ' + m.acl : m.dscp ? 'dscp ' + m.dscp.map(dscpName).join(' ') : 'protocol ' + m.proto}`); L.push('!') }
    for (const [n, pm] of Object.entries(q.pm)) { L.push(`policy-map ${n}`); for (const cl of pm.cls) { L.push(` class ${cl.name}`); if (cl.prio) L.push(`  priority${cl.prio.pct != null ? ' percent ' + cl.prio.pct : cl.prio.mbps != null ? ' ' + Math.round(cl.prio.mbps * 1000) : ''}`); if (cl.bw) L.push(`  bandwidth ${cl.bw.pct != null ? 'percent ' + cl.bw.pct : Math.round(cl.bw.mbps * 1000)}`); if (cl.police) L.push(`  police ${cl.police.pct != null ? 'rate percent ' + cl.police.pct : 'cir ' + Math.round(cl.police.mbps * 1e6)} conform-action transmit exceed-action ${cl.police.exceed}${cl.police.mark != null ? ' ' + dscpName(cl.police.mark) : ''}`); if (cl.shape) L.push(`  shape average ${cl.shape.pct != null ? 'percent ' + cl.shape.pct : Math.round(cl.shape.mbps * 1e6)}`); if (cl.set != null) L.push(`  set dscp ${dscpName(cl.set)}`) } L.push('!') } return L },
  ifLines: (c, n, p) => Object.entries(p.sp || {}).map(([d, nm]) => ` service-policy ${d} ${nm}`)
});

/* ===================================================== SNMP ===================================================== */
const SN = c => c.snmp || (c.snmp = { comm: {}, hosts: [], users: {}, groups: {}, loc: '', contact: '', traps: false, trapSrc: '' });
ov('config', 'snmp-server community <c> <...>', (a, x) => { const S = SN(x.c); if (x.neg) { delete S.comm[a.c]; x.ch(); return '' } const tk = [...a.restTk]; const vi = tk.findIndex(w => /^view$/i.test(w)); if (vi >= 0) tk.splice(vi, 2); const rw = tk.some(w => /^rw$/i.test(w)); const acl = tk.filter(w => !/^(ro|rw)$/i.test(w))[0] || '';
  S.comm[a.c] = { rw, acl }; x.ch(); return /^(public|private)$/i.test(a.c) ? '% 경고: 기본 커뮤니티 이름(public/private)은 추측되기 쉽습니다' : '' });
ov('config', 'snmp-server location <...>', (a, x) => { SN(x.c).loc = x.neg ? '' : a.rest; x.ch() });
ov('config', 'snmp-server contact <...>', (a, x) => { SN(x.c).contact = x.neg ? '' : a.rest; x.ch() });
ov('config', 'snmp-server host <ip> <...>', (a, x) => { const S = SN(x.c); S.hosts = S.hosts.filter(h => h.ip !== a.ip); if (!x.neg) { const tk = a.restTk; const vi = tk.findIndex(w => /^version$/i.test(w)); const ver = vi >= 0 ? tk[vi + 1] : '1'; const rest = tk.filter((w, i) => !(i === vi || i === vi + 1) && !/^(traps|informs|auth|priv|noauth)$/i.test(w)); S.hosts.push({ ip: a.ip, ver, comm: rest[0] || '', inform: tk.some(w => /^informs$/i.test(w)) }) } x.ch() });
ov('config', 'snmp-server enable traps <...>', (a, x) => { SN(x.c).traps = !x.neg; x.ch() });
ov('config', 'snmp-server source-interface {k:traps|informs} <ifn>', (a, x) => { SN(x.c).trapSrc = x.neg ? '' : canonIf(x.c, a.ifn); x.ch() });
ov('config', 'snmp-server group <g> v3 {l:noauth|auth|priv} <...>', (a, x) => { const S = SN(x.c); if (x.neg) delete S.groups[a.g]; else S.groups[a.g] = { lvl: a.l }; x.ch() });
ov('config', 'snmp-server user <u> <g> v3 <...>', (a, x) => { const S = SN(x.c); if (x.neg) { delete S.users[a.u]; x.ch(); return '' } const tk = a.restTk, lc = tk.map(w => w.toLowerCase()); const ai = lc.indexOf('auth'), pi = lc.indexOf('priv');
  S.users[a.u] = { grp: a.g, auth: ai >= 0 ? { alg: lc[ai + 1], key: tk[ai + 2] } : null, priv: pi >= 0 ? { alg: lc[pi + 1], key: /^(128|192|256)$/.test(tk[pi + 2]) ? tk[pi + 3] : tk[pi + 2] } : null }; x.ch(); return S.groups[a.g] ? '' : `% 경고: snmp-server group ${a.g} 가 없습니다` });
ov('config', 'snmp-server <...>', OK);
ov('exec', 'show snmp', (a, x) => { const S = x.c.snmp; if (!S || (!Object.keys(S.comm).length && !Object.keys(S.users).length)) return '%SNMP agent not enabled'; return `Chassis: ${x.c.host}\nContact: ${S.contact || '-'}\nLocation: ${S.loc || '-'}\n0 SNMP packets input\nSNMP logging: ${S.hosts.length ? 'enabled' : 'disabled'}\n` + S.hosts.map(h => `    Logging to ${h.ip}.162, 0/10, 0 sent, 0 dropped.`).join('\n') });
ov('exec', 'show snmp community', (a, x) => Object.entries(x.c.snmp?.comm || {}).map(([n, c]) => `Community name: ${n}\nCommunity Index: ${n}\nstorage-type: nonvolatile        active\naccess: ${c.rw ? 'read-write' : 'read-only'}${c.acl ? `\naccess-list: ${c.acl}${x.c.acls[c.acl] ? '' : '  (!! 이 ACL 이 없음 — IOS 는 모두 거부)'}` : ''}`).join('\n\n') || '(커뮤니티 없음)');
ov('exec', 'show snmp user', (a, x) => Object.entries(x.c.snmp?.users || {}).map(([u, s]) => `User name: ${u}\nEngine ID: 800000090300${macOf(x.id).replace(/\./g, '').toUpperCase()}\nstorage-type: nonvolatile        active\nAuthentication Protocol: ${s.auth ? s.auth.alg.toUpperCase() : 'None'}\nPrivacy Protocol: ${s.priv ? s.priv.alg.toUpperCase() : 'None'}\nGroup-name: ${s.grp}${x.c.snmp.groups[s.grp] ? '' : '  (!! 그룹 없음)'}`).join('\n\n') || '(SNMPv3 사용자 없음)');
ov('exec', 'show snmp host', (a, x) => { const S = x.c.snmp; if (!S?.hosts.length) return '(트랩 대상 없음)'; const C = x.C(); const [fn, fl] = labFails(x.t);
  return S.hosts.map(h => { const src = S.trapSrc ? ifIp(C, x.id, S.trapSrc) : egressIp(C, x.id, h.ip); const r = src ? labTrace(x.t, x.id, h.ip, { proto: 'udp', src, dst: h.ip, port: 162 }, fn, fl) : { ok: false, why: '출발 주소 없음' };
    return `Notification host: ${h.ip}\tudp-port: 162\ttype: ${h.inform ? 'inform' : 'trap'}\nuser: ${h.comm}\tsecurity model: ${h.ver === '3' ? 'v3' : h.ver === '2c' ? 'v2c' : 'v1'}\n  랩 도달성: ${r.ok ? `OK (출발 ${src})` : '실패 — ' + r.why}${S.traps ? '' : '\n  주의: snmp-server enable traps 가 없어 트랩을 보내지 않음'}` }).join('\n\n') });
hooks.push({ global: c => { const S = c.snmp; if (!S) return []; const L = []; for (const [n, o] of Object.entries(S.comm)) L.push(`snmp-server community ${n} ${o.rw ? 'RW' : 'RO'}${o.acl ? ' ' + o.acl : ''}`); if (S.loc) L.push(`snmp-server location ${S.loc}`); if (S.contact) L.push(`snmp-server contact ${S.contact}`);
  for (const [g, o] of Object.entries(S.groups)) L.push(`snmp-server group ${g} v3 ${o.lvl}`); for (const [u, o] of Object.entries(S.users)) L.push(`snmp-server user ${u} ${o.grp} v3${o.auth ? ` auth ${o.auth.alg} ${o.auth.key}` : ''}${o.priv ? ` priv ${o.priv.alg} 128 ${o.priv.key}` : ''}`);
  if (S.traps) L.push('snmp-server enable traps'); if (S.trapSrc) L.push(`snmp-server source-interface traps ${S.trapSrc}`); for (const h of S.hosts) L.push(`snmp-server host ${h.ip}${h.inform ? ' informs' : ''}${h.ver !== '1' ? ' version ' + h.ver : ''} ${h.comm}`); if (L.length) L.push('!'); return L } });
function snmpQuery(t, hid, ip, opt) {
  const [fn, fl] = labFails(t), C = labCompute(t, fn, fl), hc = C.cfg[hid]; const src = Object.values(hc.ports)[0]?.ip; if (!src) return { err: 'IP 없음 — 먼저 ip 명령으로 주소를 넣으세요' };
  const o = (C.owner[ip] || [])[0]; const r = labPing(t, hid, ip, { proto: 'udp', src, dst: ip, port: 161 }, fn, fl);
  const to = why => ({ err: `Timeout: No Response from ${ip}.\n  (랩 원인: ${why})` });
  if (!r.ok) return to(r.fwd.ok ? '응답 경로 — ' + r.ret.why : r.fwd.why);
  if (!o || C.cfg[o.id].kind === 'host') return to('SNMP 에이전트가 없는 장비');
  const dev = o.id, c = C.cfg[dev], S = c.snmp; if (!S) return to(`${c.host} 에 SNMP 설정 없음 (snmp-server community)`);
  if (opt.v3) { const u = S.users[opt.user]; if (!u) return { err: `snmpwalk: Unknown user name\n  (랩 원인: ${c.host} 에 snmp-server user ${opt.user} 없음)` }; const g = S.groups[u.grp]; if (!g) return to(`사용자 ${opt.user} 의 그룹 ${u.grp} 없음`);
    const need = g.lvl, have = opt.priv ? 'priv' : opt.auth ? 'auth' : 'noauth'; if (need === 'priv' && have !== 'priv' || need === 'auth' && have === 'noauth') return { err: `Error in packet: unsupportedSecurityLevel\n  (랩 원인: 그룹 ${u.grp} 는 ${need} 를 요구)` };
    if (opt.auth && (!u.auth || u.auth.alg.slice(0, 3) !== opt.auth.alg.slice(0, 3) || u.auth.key !== opt.auth.key)) return { err: 'snmpwalk: Authentication failure (incorrect password, community or key)' };
    if (opt.priv && (!u.priv || u.priv.alg.slice(0, 3) !== opt.priv.alg.slice(0, 3) || u.priv.key !== opt.priv.key)) return { err: 'snmpwalk: Decryption error\n  (랩 원인: priv 알고리즘 또는 키 불일치)' } }
  else { const cm = S.comm[opt.comm]; if (!cm) return to(`커뮤니티 '${opt.comm}' 가 ${c.host} 에 없음 (장비는 틀린 커뮤니티에 응답하지 않음)`);
    if (cm.acl) { const acl = c.acls[cm.acl]; if (!acl || aclEval(acl, { proto: 'udp', src, dst: ip, port: 161 }).act !== 'permit') return to(`커뮤니티 ${opt.comm} 의 ACL ${cm.acl} 이 ${src} 를 허용하지 않음`) } }
  const n = C.nd[dev], up = 360000 + (hash(dev) % 900000), V = [];
  V.push(['SNMPv2-MIB::sysDescr.0', `STRING: ${n?.vendor || 'Cisco'} ${n?.os || 'IOS'} Software, ${n?.model || ''}`], ['SNMPv2-MIB::sysObjectID.0', 'OID: SNMPv2-SMI::enterprises.9.1.1'], ['DISMAN-EVENT-MIB::sysUpTimeInstance', `Timeticks: (${up}) 0:${Math.floor(up / 6000)}:00.00`], ['SNMPv2-MIB::sysContact.0', `STRING: ${S.contact}`], ['SNMPv2-MIB::sysName.0', `STRING: ${c.host}`], ['SNMPv2-MIB::sysLocation.0', `STRING: ${S.loc}`]);
  const ifl = [...Object.keys(c.ports), ...Object.keys(c.pos || {}).map(k => 'Port-channel' + k), ...Object.keys(c.svis).map(k => 'Vlan' + k), ...Object.keys(c.loops).map(k => 'Loopback' + k)];
  ifl.forEach((nm, i) => V.push([`IF-MIB::ifDescr.${i + 1}`, `STRING: ${nm}`])); ifl.forEach((nm, i) => { const y = (C.IF[dev] || []).find(q => q.name === nm); const p = c.ports[nm]; const up2 = y ? y.up : p ? !p.shut && !!p.link && (() => { const k = t.links.findIndex(l => l.id === p.link); return k >= 0 && !!C.D.phys[k] })() : false; V.push([`IF-MIB::ifOperStatus.${i + 1}`, `INTEGER: ${up2 ? 'up(1)' : 'down(2)'}`]) });
  for (const y of C.IF[dev] || []) if (y.up) V.push([`IP-MIB::ipAdEntAddr.${y.ip}`, `IpAddress: ${y.ip}`]);
  for (const e of C.ribi[dev] || []) V.push([`IP-FORWARD-MIB::ipCidrRouteNextHop.${e.p}.${n2ip(lenMask(e.l))}.0.${e.nhs[0].ip || '0.0.0.0'}`, `IpAddress: ${e.nhs[0].ip || '0.0.0.0'}`]);
  const f = (opt.oid || '').toLowerCase(); const flt = !f ? V : V.filter(([k]) => k.toLowerCase().includes(f.replace(/^\.?1\.3\.6\.1\.2\.1\.1(\.|$)/, 'snmpv2-mib::sys').replace(/^\.?1\.3\.6\.1\.2\.1\.2(\.|$)/, 'if-mib::').replace(/^system$/, 'snmpv2-mib::sys').replace(/^(interfaces|iftable)$/, 'if-mib::')));
  return { rows: opt.get ? flt.slice(0, 1) : flt, dev }
}
window.snmpQuery = snmpQuery;
const _vpcs = vpcsCli;
vpcsCli = function (s, t, c, line) {
  const tk = line.trim().split(/\s+/), w = (tk[0] || '').toLowerCase();
  if (w === 'snmpget' || w === 'snmpwalk') {
    const opt = { get: w === 'snmpget' }; const rest = []; for (let i = 1; i < tk.length; i++) { const k = tk[i];
      if (k === '-v') { opt.v3 = tk[++i] === '3'; continue } if (/^-v(1|2c|3)$/.test(k)) { opt.v3 = k === '-v3'; continue } if (k === '-c') { opt.comm = tk[++i]; continue } if (k === '-u') { opt.user = tk[++i]; continue } if (k === '-l') { i++; continue }
      if (k === '-a') { opt.auth = { ...(opt.auth || {}), alg: (tk[++i] || '').toLowerCase() }; continue } if (k === '-A') { opt.auth = { ...(opt.auth || { alg: 'sha' }), key: tk[++i] }; continue }
      if (k === '-x') { opt.priv = { ...(opt.priv || {}), alg: (tk[++i] || '').toLowerCase() }; continue } if (k === '-X') { opt.priv = { ...(opt.priv || { alg: 'aes' }), key: tk[++i] }; continue } rest.push(k) }
    const ip = rest.find(q => ip2n(q) != null); const others = rest.filter(q => q !== ip);
    if (!opt.v3 && !opt.comm) opt.comm = others.shift(); opt.oid = others[0] || '';
    if (!ip || (!opt.v3 && !opt.comm)) return '사용법: snmpwalk 10.1.1.1 public [system|interfaces|OID]\n       snmpwalk -v3 -u USER -a SHA -A 인증암호 -x AES -X암호화암호 10.1.1.1';
    const r = snmpQuery(t, s.node.id, ip, opt); if (r.err) return r.err;
    return r.rows.map(([k, v]) => `${k} = ${v}`).join('\n') || `${opt.oid}: No Such Object available on this agent at this OID`
  }
  if (w === '?' || w === 'help') return _vpcs(s, t, c, line) + ' · snmpwalk IP COMMUNITY [system|interfaces] · snmpget IP COMMUNITY sysName';
  return _vpcs(s, t, c, line)
};

/* ===================================================== NTP ===================================================== */
const NT = c => c.ntp || (c.ntp = { servers: [], master: null, auth: false, keys: {}, trusted: [], src: '', acl: {} });
ov('config', 'ntp server <ip> <...>', (a, x) => { const N = NT(x.c); N.servers = N.servers.filter(q => q.ip !== a.ip); if (!x.neg) { const tk = a.restTk.map(q => q.toLowerCase()); const ki = tk.indexOf('key'), si = tk.indexOf('source'); N.servers.push({ ip: a.ip, key: ki >= 0 ? +tk[ki + 1] : null, prefer: tk.includes('prefer'), src: si >= 0 ? canonIf(x.c, a.restTk[si + 1]) : '' }) } x.ch() });
ov('config', 'ntp peer <ip> <...>', (a, x) => cmdRun(SPECS.config, ['ntp', 'server', a.ip, ...a.restTk], x));
ov('config', 'ntp master [s]', (a, x) => { NT(x.c).master = x.neg ? null : Math.max(1, Math.min(15, +(a.s || 8))); x.ch() });
ov('config', 'ntp authenticate', (a, x) => { NT(x.c).auth = !x.neg; x.ch() });
ov('config', 'ntp authentication-key <n> md5 <k> <...>', (a, x) => { const N = NT(x.c); if (x.neg) delete N.keys[a.n]; else N.keys[a.n] = a.k; x.ch() });
ov('config', 'ntp trusted-key <n>', (a, x) => { const N = NT(x.c); N.trusted = N.trusted.filter(q => q !== +a.n); if (!x.neg) N.trusted.push(+a.n); x.ch() });
ov('config', 'ntp source <ifn>', (a, x) => { NT(x.c).src = x.neg ? '' : canonIf(x.c, a.ifn); x.ch() });
ov('config', 'ntp access-group {k:peer|serve|serve-only|query-only} <acl>', (a, x) => { const N = NT(x.c); if (x.neg) delete N.acl[a.k]; else N.acl[a.k] = a.acl; x.ch() });
ov('config', 'ntp <...>', OK);
ov('config', 'clock timezone <z> <h> [m]', (a, x) => { x.c.tz = x.neg ? null : { z: a.z, h: +a.h, m: +(a.m || 0) }; x.ch() });
function ntpCompute(t, C) {
  if (C._ntp) return C._ntp;
  const S = {}, fn = C.failN, fl = C.failL;
  for (const [id, c] of Object.entries(C.cfg)) if (c.ntp && (c.ntp.servers.length || c.ntp.master)) S[id] = { st: c.ntp.master || 16, sync: c.ntp.master ? 'master' : null, assoc: [] };
  const reach = {};
  const probe = (id, sv) => { const k = id + '>' + sv.ip; if (reach[k]) return reach[k]; const c = C.cfg[id];
    const src = sv.src ? ifIp(C, id, sv.src) : c.ntp.src ? ifIp(C, id, c.ntp.src) : egressIp(C, id, sv.ip); if (!src) return (reach[k] = { ok: false, why: '출발 주소 없음 (ntp source 인터페이스 확인)' });
    const o = (C.owner[sv.ip] || [])[0]; if (!o) return (reach[k] = { ok: false, why: `${sv.ip} 를 가진 장비 없음` });
    const r = labPing(t, id, sv.ip, { proto: 'udp', src, dst: sv.ip, port: 123 }, fn, fl); if (!r.ok) return (reach[k] = { ok: false, why: r.fwd.ok ? '응답 경로 — ' + r.ret.why : r.fwd.why });
    const sc = C.cfg[o.id]; if (!sc.ntp || !(sc.ntp.master || sc.ntp.servers.length)) return (reach[k] = { ok: false, why: `${sc.host} 가 NTP 서버가 아님 (ntp master 또는 상위 ntp server 필요)` });
    for (const kk of ['serve-only', 'serve', 'peer']) { const an = sc.ntp.acl?.[kk]; if (an) { const acl = sc.acls[an]; if (!acl || aclEval(acl, { proto: 'udp', src, dst: sv.ip, port: 123 }).act !== 'permit') return (reach[k] = { ok: false, why: `${sc.host} ntp access-group ${kk} ${an} 이 ${src} 를 거부` }); break } }
    if (c.ntp.auth) { if (sv.key == null) return (reach[k] = { ok: false, why: 'ntp authenticate 인데 이 서버에 key 지정 없음' }); if (!c.ntp.trusted.includes(sv.key)) return (reach[k] = { ok: false, why: `key ${sv.key} 가 trusted-key 아님` });
      if (!c.ntp.keys[sv.key]) return (reach[k] = { ok: false, why: `authentication-key ${sv.key} 없음` }); if (sc.ntp.keys?.[sv.key] !== c.ntp.keys[sv.key]) return (reach[k] = { ok: false, why: `인증 키 ${sv.key} 가 서버(${sc.host})와 다름` }) }
    return (reach[k] = { ok: true, dev: o.id, src }) };
  for (let it = 0; it < 16; it++) { let ch = false;
    for (const [id, s] of Object.entries(S)) { if (C.cfg[id].ntp.master && !C.cfg[id].ntp.servers.length) continue; let best = null; s.assoc = [];
      for (const sv of C.cfg[id].ntp.servers) { const r = probe(id, sv); const up = r.ok ? S[r.dev] : null; const st = up && up.st < 16 ? up.st : 16; s.assoc.push({ sv, r, st });
        if (r.ok && st < 15 && (!best || st < best.st || (st === best.st && sv.prefer))) best = { sv, st, dev: r.dev } }
      const ns = best ? best.st + 1 : (C.cfg[id].ntp.master || 16), sy = best ? best.sv.ip : C.cfg[id].ntp.master ? 'master' : null;
      if (ns !== s.st || sy !== s.sync) { s.st = ns; s.sync = sy; s.dev = best?.dev; ch = true } }
    if (!ch) break }
  return (C._ntp = S)
}
window.ntpCompute = ntpCompute;
const fmtClock = (c, sync) => { const d = new Date(Date.now() + ((c.tz?.h || 9) * 60 + (c.tz?.m || 0)) * 60000 - (sync ? 0 : 137000)); const p = n => String(n).padStart(2, '0'); const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], mons = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${sync ? '' : '*'}${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}.${String(d.getUTCMilliseconds()).padStart(3, '0')} ${c.tz?.z || 'KST'} ${days[d.getUTCDay()]} ${mons[d.getUTCMonth()]} ${d.getUTCDate()} ${d.getUTCFullYear()}` };
ov('exec', 'show ntp status', (a, x) => { const S = ntpCompute(x.t, x.C())[x.id]; if (!S) return '%NTP is not enabled.'; const ok = S.st < 16;
  return ok ? `Clock is synchronized, stratum ${S.st}, reference is ${S.sync === 'master' ? '127.127.1.1' : S.sync}\nnominal freq is 250.0000 Hz, actual freq is 250.0000 Hz, precision is 2**10\nntp uptime is 120000 (1/100 of seconds), resolution is 4000\nreference time is ${fmtClock(x.c, true)}\nclock offset is 0.5000 msec, root delay is 1.00 msec\nroot dispersion is 3.21 msec, peer dispersion is 1.94 msec\nsystem poll interval is 64, last update was 12 sec ago.`
    : `Clock is unsynchronized, stratum 16, no reference clock\n` + (S.assoc.map(q => `  ${q.sv.ip}: ${q.r.ok ? (q.st >= 16 ? '서버 자신도 동기화 안 됨 (상위 NTP 없음 또는 동기화 루프)' : '') : q.r.why}`).join('\n') || '  ntp server 설정 없음') });
ov('exec', 'show ntp associations [~detail]', (a, x) => { const S = ntpCompute(x.t, x.C())[x.id]; if (!S) return '%NTP is not enabled.';
  const rows = S.assoc.map(q => `${q.sv.ip === S.sync ? '*~' : q.r.ok && q.st < 16 ? '+~' : ' ~'}${q.sv.ip.padEnd(15)} ${(q.r.ok ? (q.st >= 16 ? '.INIT.' : x.C().cfg[q.r.dev].ntp.master && q.st === x.C().cfg[q.r.dev].ntp.master ? '127.127.1.1' : '.SYNC.') : '.INIT.').padEnd(15)} ${String(q.st).padStart(2)}    ${q.r.ok ? '12' : ' -'}    64  ${q.r.ok ? '377' : '  0'} ${q.r.ok ? ' 1.000   0.500   1.900' : ' 0.000   0.000 15937.'}${q.r.ok ? '' : '\n    ↳ ' + q.r.why}`);
  if (x.c.ntp.master && !x.c.ntp.servers.length) rows.unshift(`*~127.127.1.1     .LOCL.          ${String(x.c.ntp.master - 1).padStart(2)}     0    16  377  0.000   0.000   0.240`);
  return '  address         ref clock       st   when   poll reach  delay  offset   disp\n' + rows.join('\n') + '\n * sys.peer, # selected, + candidate, - outlyer, x falseticker, ~ configured' });
ov('exec', 'show clock [~detail]', (a, x) => { const S = x.c.ntp ? ntpCompute(x.t, x.C())[x.id] : null; const sync = S && S.st < 16; return fmtClock(x.c, sync) + (a.detail ? `\nTime source is ${sync ? 'NTP' : 'hardware calendar'}${sync ? '' : '\n(* 표시: 시간이 NTP 로 맞춰지지 않음)'}` : '') });
hooks.push({ global: c => { const N = c.ntp, L = []; if (c.tz) L.push(`clock timezone ${c.tz.z} ${c.tz.h}${c.tz.m ? ' ' + c.tz.m : ''}`); if (N) { if (N.auth) L.push('ntp authenticate'); for (const [k, v] of Object.entries(N.keys)) L.push(`ntp authentication-key ${k} md5 ${v}`); for (const k of N.trusted) L.push(`ntp trusted-key ${k}`); if (N.src) L.push(`ntp source ${N.src}`); for (const [k, v] of Object.entries(N.acl)) L.push(`ntp access-group ${k} ${v}`); if (N.master) L.push(`ntp master ${N.master}`); for (const s of N.servers) L.push(`ntp server ${s.ip}${s.key != null ? ' key ' + s.key : ''}${s.src ? ' source ' + s.src : ''}${s.prefer ? ' prefer' : ''}`) } if (L.length) L.push('!'); return L } });

/* ===================================================== 프롬프트 · 도움말 ===================================================== */
const _prompt = labPromptIOS;
labPromptIOS = function (s) { const P0 = _prompt(s); const m = { 'config-router-isis': '(config-router)#', 'config-cmap': '(config-cmap)#', 'config-pmap': '(config-pmap)#', 'config-pmap-c': '(config-pmap-c)#', 'config-evpn': '(config-evpn)#', 'config-evpn-evi': '(config-evpn-evi)#', 'config-if-fhrp': `(config-if-${s.ctx?.fh?.proto || 'hsrp'})#` }[s.mode]; return m ? P0.replace(/#$/, '').replace(/\(.*\)$/, '') + m : P0 };
const _help = helpFor;
helpFor = function (mode) { const h = _help(mode) || ''; const add = {
  exec: '\n[IS-IS · MPLS · EVPN] show isis neighbors|database [detail]|topology · show ip route isis · show mpls ldp neighbor|discovery|bindings · show mpls forwarding-table · show bgp l2vpn evpn summary · show nve peers\n[QoS · 관리] show policy-map [interface IF] · show class-map · show snmp [community|user|host] · show ntp status|associations · show clock',
  config: '\nrouter isis [TAG] · mpls ldp router-id Loopback0 force · mpls ldp neighbor IP password P · evpn → vni N l2 → route-target both X\nclass-map [match-any] C → match dscp ef|access-group name ACL|protocol rtp · policy-map P → class C → priority|bandwidth|police|shape|set dscp\nsnmp-server community C RO [ACL] · snmp-server user U G v3 auth sha P priv aes 128 P · snmp-server host IP version 2c C · ntp master [N] · ntp server IP [key N] · ntp authenticate · ntp authentication-key N md5 K · ntp trusted-key N',
  'config-if': '\nip router isis [TAG] · isis metric N [level-1|level-2] · isis circuit-type level-1|level-2-only · isis network point-to-point · isis password P · service-policy input|output P',
  'config-router-isis': 'net 49.0001.0000.0000.0001.00 · is-type level-1|level-1-2|level-2-only · metric-style wide · passive-interface IF · redistribute connected|static [level-1|level-2|level-1-2] · default-information originate · area-password P · domain-password P · set-overload-bit · exit',
  'config-cmap': 'match dscp ef|af41|cs3 … · match access-group name ACL · match protocol http|https|ssh|dns|sip|rtp|icmp … · match any · exit',
  'config-pmap': 'class NAME|class-default · exit', 'config-pmap-c': 'priority [kbps|percent N] · bandwidth kbps|percent N · police cir BPS [exceed-action drop|set-dscp-transmit X] · shape average BPS · set dscp X · exit',
  'config-evpn': 'vni N l2 · exit', 'config-evpn-evi': 'route-target import|export|both X|auto · rd auto · exit', 'config-if-fhrp': 'ip VIP · priority N · preempt · track N decrement D · authentication K · exit' }[mode]; return h + (add || '') };
})();
