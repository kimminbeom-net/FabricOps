/* FabricOps · 랩 엔진 확장 5b — IPv6 패킷 추적 · ACL · CLI · 화면 연결
   labproto5.js 의 계산 결과(C._v6)를 써서 ping · traceroute · 흐름 시뮬레이션 · running-config · show 명령을 만듭니다.
   IOS 계열 명령(ipv6 address / ipv6 route / ipv6 router ospf / ipv6 access-list / ipv6 dhcp pool …)과 VPCS(ip auto · ip 주소/길이 · ping6). */
'use strict';
(() => {
const { parse6, fmt6, norm6, pfx6, net6, in6, kind6, iid, IP6, V6, has6, canonIf, ifnOfCtx, lpm, fp, areaNum, areaStr } = window.PROTO6;
const v6 = window.PROTO6.v6;
const ov = (mode, spec, fn) => { (SPECS[mode] = SPECS[mode] || []).unshift([spec, fn]) };
const P = x => ifObj(x.c, x.s);
const U = a => fmt6(a).toUpperCase();
const UP = s => String(s).toUpperCase();
const isRouterKind = c => c.kind !== 'host' && c.kind !== 'switch';
window.PROTO6.U = U;
const IFA = (R, id) => Object.keys(R.IF).filter(k => R.base(k) === id).flatMap(k => R.IF[k]);
window.PROTO6.ifsOf = (t, C, id) => IFA(v6(t, C), id);
window.PROTO6.v6C = (t, C) => { const R = v6(t, C), o = Object.create(C), IF = {}; for (const id of Object.keys(C.cfg)) IF[id] = IFA(R, id); o.IF = IF; return o };

/* ================= IPv6 ACL ================= */
const ICMP6 = ['echo-request', 'echo-reply', 'nd-ns', 'nd-na', 'router-solicitation', 'router-advertisement', 'unreachable', 'time-exceeded', 'packet-too-big', 'parameter-problem'];
const addrTxt = a => !a || a.any ? 'any' : a.l === 128 ? `host ${UP(norm6(a.ip))}` : `${UP(norm6(a.ip))}/${a.l}`;
const aclLine6 = e => e.remark ? `remark ${e.remark}` : `${e.act} ${e.proto} ${addrTxt(e.s)}${e.sport ? portStr(e.sport) : ''} ${addrTxt(e.d)}${e.port ? portStr(e.port) : ''}${e.icmp ? ' ' + e.icmp : ''}${e.est ? ' established' : ''}`;
function parseAddr6(tk, i) {
  const w = (tk[i] || '').toLowerCase(); if (w === 'any') return [{ any: true }, i + 1];
  if (w === 'host') { const a = parse6(tk[i + 1]); return a == null ? [null, i] : [{ ip: fmt6(a), l: 128 }, i + 2] }
  const p = pfx6(w); if (p) return [{ ip: fmt6(p.a), l: p.l }, i + 1]; return [null, i]
}
function parseAce6(tk) {
  let i = 0, seq = null; if (/^\d+$/.test(tk[0] || '')) { seq = +tk[0]; i = 1 }
  const act = (tk[i] || '').toLowerCase(); if (act === 'remark') return { remark: tk.slice(i + 1).join(' '), seq };
  if (!['permit', 'deny'].includes(act)) return null;
  let proto = (tk[i + 1] || '').toLowerCase(); if (proto === 'ahp') proto = 'ah'; if (!['ipv6', 'icmp', 'tcp', 'udp', 'esp', 'ah', 'sctp'].includes(proto)) return null; i += 2;
  const [s, j] = parseAddr6(tk, i); if (!s) return null; let k = j, sport = null;
  if (['tcp', 'udp'].includes(proto)) { const [pp, k2] = parsePort(tk, k); sport = pp; k = k2 }
  const [d, k3] = parseAddr6(tk, k); if (!d) return null; let port = null, k4 = k3;
  if (['tcp', 'udp'].includes(proto)) { [port, k4] = parsePort(tk, k3) }
  const rest = tk.slice(k4).map(x => x.toLowerCase()); let icmp = '';
  if (proto === 'icmp' && rest[0] && !['log', 'log-input', 'sequence'].includes(rest[0])) { if (!ICMP6.includes(rest[0]) && !/^\d+$/.test(rest[0])) return null; icmp = rest[0] }
  return { act, proto, s, d, port, sport, icmp, est: rest.includes('established'), seq }
}
const portStr = p => !p ? '' : p.op === 'range' ? ` range ${p.a} ${p.b}` : ` ${p.op} ${p.a}`;
const mtch = (a, v) => !a || a.any || (v != null && in6(v, pfx6(a.ip + '/' + a.l).a, a.l));
function aclEval6(acl, pk) {
  if (!acl) return { act: 'permit', why: 'ACL 없음 (모두 허용)' };
  const src = parse6(pk.src), dst = parse6(pk.dst), icmpT = pk.proto === 'icmp' ? (pk.icmpT || (pk.reply ? 'echo-reply' : 'echo-request')) : '';
  const ents = acl.ents.filter(e => !e.remark).sort((a, b) => a.seq - b.seq);
  for (const e of ents) {
    if (e.proto !== 'ipv6' && e.proto !== pk.proto) continue; if (!mtch(e.s, src) || !mtch(e.d, dst)) continue;
    if (['tcp', 'udp'].includes(e.proto) && !portMatch(e.port, pk.reply ? null : pk.port)) continue; if (e.est && !pk.reply) continue;
    if (e.proto === 'icmp' && e.icmp && e.icmp !== icmpT) continue;
    e.hits = (e.hits || 0) + 1; return { act: e.act, why: `${e.act} — ${aclLine6(e)}` } }
  if (icmpT === 'nd-ns' || icmpT === 'nd-na') return { act: 'permit', why: '암묵적 permit icmp any any nd-ns/nd-na' };
  return { act: 'deny', why: '일치하는 줄 없음 → 암시적 deny ipv6 any any' }
}
window.PROTO6.aclEval6 = aclEval6;

/* ================= 패킷 추적 ================= */
const V4CODE = { OI: 'O', OE1: 'O E2', OE2: 'O E2', EX: 'D EX', I1: 'i L1', I2: 'i L2', IA: 'i L1', ND: 'S*' };
const codeOf = e => V4CODE[e.src] || e.src;
function trace6(t, srcId, dst, pk0, failN, failL, ctx = {}) {
  const C = labCompute(t, failN, failL), R = v6(t, C), bs = R.base, vf = R.vrfOf, CF = id => R.cfg[id];
  const steps = [], links = [], nodes = [srcId], pk = { ...pk0, dst }, dstA = parse6(dst);
  const fin = (ok, why, at) => ({ ok, why, steps, links, nodes, fw: new Set(), xl: {}, pk, at: at && bs(at), v6: true });
  const addNodes = ns => { for (const x of ns) if (!nodes.includes(x)) nodes.push(x) };
  const under = (from, dIp, sIp, proto, label, vrf) => { const u = _labTrace(t, from, dIp, { proto, src: sIp, dst: dIp, port: proto === 'udp' ? 4789 : null }, failN, failL, { depth: 1, vrf: vrf || '', raw: true });
    for (const s of u.steps) steps.push({ ...s, sub: true, name: `${label} ${s.name}` }); for (const i of u.links) links.push(i); addNodes(u.nodes); return u };
  const sub6 = (u, label) => { for (const s of u.steps) steps.push({ ...s, sub: true, name: `${label} ${s.name}` }); for (const i of u.links) links.push(i); addNodes(u.nodes); return u };
  const addL2 = (dom, a, b) => { const p = C.l2path(dom, bs(a), bs(b)); if (!p) return null;
    for (const it of p) { if (typeof it === 'number') { links.push(it); const l = t.links[it]; addNodes([l.a, l.b]) }
      else if (it?.vx) { const e = it.vx, fa = it.from === e.a, u = under(it.from, fa ? e.srcB : e.srcA, fa ? e.srcA : e.srcB, 'udp', `[VXLAN VNI ${e.vni}]`, ''); if (!u.ok) return `VXLAN underlay(IPv4) 실패 — ${u.why}` } }
    return null };
  if (failN.has(srcId)) return fin(false, '출발 장비가 다운 상태');
  if (dstA == null) return fin(false, `IPv6 주소 형식 오류: ${dst}`);
  let cur = srcId;
  if (ctx.vrf) cur = srcId + '%' + ctx.vrf;
  else if (pk.src) { const sa = parse6(pk.src); const k = Object.keys(R.IF).find(id => bs(id) === srcId && id !== srcId && R.IF[id].some(x => x.addrs.some(a => a.a === sa))); if (k) cur = k }
  if (!R.IF[cur]) return fin(false, `VRF ${vf(cur)} 에 IPv6 인터페이스가 없음 (vrf definition ${vf(cur)} → address-family ipv6 · 인터페이스 vrf forwarding)`);
  let inX = null, hl = ctx.hl ?? 64, first = true, note = '';
  const aclChk = (st, x, dir, c) => { const nm = dir === 'in' ? x.v6.ain : x.v6.aout; if (!nm) return null; const r = aclEval6(c.ip6?.acls?.[nm], pk); st.acl += (st.acl ? ' · ' : '') + `${dir === 'in' ? 'IN' : 'OUT'} ${nm}: ${r.why}`; return r.act === 'deny' ? `${x.name} ${dir === 'in' ? '들어올 때' : '나갈 때'} IPv6 ACL ${nm}에서 차단` : null };
  if (kind6(dstA) === 'll') {
    const sx = R.IF[cur].find(x => x.name === ctx.scope && x.up);
    const st = { dev: bs(cur), name: CF(cur).host, inIf: '', acl: '', route: '', out: ctx.scope || '', nat: '', vrf: vf(cur) }; steps.push(st);
    if (!sx) { st.drop = `링크 로컬 주소는 출력 인터페이스가 필요합니다 (ping ipv6 ${U(dstA)} source <인터페이스>)${ctx.scope ? ' — ' + ctx.scope + ' 가 down 이거나 IPv6 가 꺼져 있음' : ''}`; return fin(false, st.drop, cur) }
    const nx = R.own(dstA, sx.dom).find(o => o.id !== cur);
    if (!nx) { st.drop = `ND 실패 — ${sx.name} 와 같은 링크에 ${U(dstA)} 가 없음`; return fin(false, st.drop, cur) }
    st.route = `링크 로컬 직접 전달 (${sx.name})`; const l2e = addL2(sx.dom, cur, nx.id); if (l2e) { st.drop = l2e; return fin(false, l2e, cur) } addNodes([bs(nx.id)]);
    steps.push({ dev: bs(nx.id), name: CF(nx.id).host, inIf: nx.x.name, acl: '', route: '목적지 도착 (링크 로컬)', out: '', nat: '', vrf: vf(nx.id) }); return fin(true)
  }
  for (let guard = 0; guard < 48; guard++) {
    const c = CF(cur), st = { dev: bs(cur), name: c.host, inIf: inX?.name || '', acl: '', route: note, out: '', nat: '', vrf: vf(cur) }; steps.push(st); note = '';
    if (inX) { const d = aclChk(st, inX, 'in', c); if (d) { st.drop = d; return fin(false, d, cur) } }
    const mine = R.IF[cur].find(x => x.up && (x.addrs.some(a => a.a === dstA) || (x.fhr || []).some(r => (r.role === 'Active' || r.role === 'Master') && r.G.vgl.some(g => (pfx6(g)?.a ?? parse6(g)) === dstA))));
    if (mine) { st.route = (st.route ? st.route + ' · ' : '') + `목적지 도착 (${mine.name}${vf(cur) ? ', VRF ' + vf(cur) : ''})`; return fin(true) }
    if (!first) {
      if (!R.fwd(cur)) { st.drop = c.kind === 'host' ? '호스트는 IPv6 패킷을 전달하지 않음' : 'IPv6 라우팅이 꺼져 있어 전달하지 못함 (ipv6 unicast-routing 필요)'; return fin(false, st.drop, cur) }
      if (--hl <= 0) { st.drop = 'Hop Limit 초과 — ICMPv6 Time Exceeded (라우팅 루프 가능성)'; return fin(false, st.drop, cur) } }
    first = false;
    const e = lpm(R.rib[cur], dstA);
    if (!e || e.local) { const anyV6 = R.IF[cur].some(x => x.up);
      st.drop = !anyV6 && cur === srcId ? `출발 장비에 IPv6 가 켜진 인터페이스가 없음` : `경로 없음 — ${vf(cur) ? 'VRF ' + vf(cur) + ' IPv6 테이블에 ' : ''}${U(dstA)} 와 일치하는 IPv6 경로가 없음${c.kind === 'host' ? ' (기본 게이트웨이/RA 확인)' : ''}`; return fin(false, st.drop, cur) }
    if (e.nat64) { const r64 = window.PROTO6.nat64Step?.({ t, C, R, cur, c, inX, e, pk, dst, dstA, st, steps, links, addNodes, failN, failL, fin, bs }); if (r64) return r64 }
    if (e.vpn?.kind === 'evpn') {
      st.route += `B ${U(e.p)}/${e.l} [EVPN type-5 · L3VNI ${e.vpn.vni} · RT ${e.vpn.rt}] → VTEP ${CF(e.vpn.pe).host} (${e.vpn.peIp}) · VXLAN 캡슐화`;
      const u = under(bs(cur), e.vpn.peIp, e.vpn.lsrc, 'udp', `[VXLAN L3VNI ${e.vpn.vni}]`, ''); if (!u.ok) { st.drop = `VXLAN underlay(IPv4) 실패 — ${u.why}`; return fin(false, st.drop, cur) }
      cur = e.vpn.pe + '%' + e.vpn.vrf; inX = null; note = `VXLAN 해제 (L3VNI ${e.vpn.vni}) → VRF ${e.vpn.vrf} IPv6 테이블에서 조회`; addNodes([e.vpn.pe]); if (!R.IF[cur]) { st.drop = `상대 VTEP 에 VRF ${e.vpn.vrf} IPv6 가 없음`; return fin(false, st.drop, cur) } continue }
    if (e.vpn) {   // 6VPE: IPv4 MPLS 코어를 지나 상대 PE 의 VRF 로
      st.route += `B ${U(e.p)}/${e.l} [VPNv6 RD ${e.vpn.rd} · RT ${e.vpn.rt}] → PE ${CF(e.vpn.pe).host} (${e.vpn.peIp}) · MPLS 라벨 붙임 (6VPE)`;
      const u = under(bs(cur), e.vpn.peIp, devIp(t, bs(cur)), 'icmp', '[MPLS]', '');
      if (!u.ok) { st.drop = `MPLS 코어(IPv4) 경로 실패 — ${u.why}`; return fin(false, st.drop, cur) }
      const L = window.ldpCompute ? window.ldpCompute(C) : null, ss = [bs(cur), ...u.steps.filter(s => s.dev !== bs(cur)).map(s => s.dev)].filter((d, i, a) => a.indexOf(d) === i);
      if (L) for (let i = 0; i < ss.length - 1; i++) { const s = L.sessOf(ss[i], ss[i + 1]); if (!s || !s.up) { st.drop = `MPLS LSP 끊김 — ${C.cfg[ss[i]].host} ↔ ${C.cfg[ss[i + 1]].host} LDP 세션 ${s ? '없음: ' + s.why : '없음 (mpls ip 확인)'}`; return fin(false, st.drop, cur) } }
      cur = e.vpn.pe + '%' + e.vpn.vrf; inX = null; note = `MPLS 라벨 제거 → VRF ${e.vpn.vrf} IPv6 테이블에서 조회`; addNodes([e.vpn.pe]); if (!R.IF[cur]) { st.drop = `상대 PE 에 VRF ${e.vpn.vrf} IPv6 가 없음`; return fin(false, st.drop, cur) } continue }
    const h = e.nhs[hash(pk.src + pk.dst + pk.proto + (pk.port || '')) % e.nhs.length];
    if (h.ifn === 'Null0') { st.route += `${codeOf(e)} ${U(e.p)}/${e.l} → Null0`; st.drop = 'Null0 로 향하는 경로 — 패킷을 버림 (블랙홀/요약 경로)'; return fin(false, st.drop, cur) }
    const outX = R.IF[cur].find(x => x.name === h.ifn && x.up);
    if (!outX) { st.drop = `출구 인터페이스 ${h.ifn} 가 down`; return fin(false, st.drop, cur) }
    st.route += `${codeOf(e)} ${U(e.p)}/${e.l} [${e.ad}/${e.m}] → ${h.ip ? 'via ' + U(h.ip) : '직접 연결'} (${h.ifn})${e.nhs.length > 1 ? ` · ECMP ${e.nhs.length}개 중 하나` : ''}${e.fs ? ' · feasible successor 있음' : ''}`; st.out = h.ifn;
    { const d = aclChk(st, outX, 'out', c); if (d) { st.drop = d; return fin(false, d, cur) } }
    const tgt = h.ip ?? dstA; let nx = R.own(tgt, outX.dom).find(o => o.id !== cur);
    if (!nx && outX.tunX && outX.tunX.tun.mode !== 'mgre' && outX.tunX.tun.peer) { const pr = outX.tunX.tun.peer; for (const [k, xs] of Object.entries(R.IF)) { if (bs(k) !== pr.dev) continue; const y = xs.find(q => q.name === pr.name && q.up); if (y) { nx = { id: k, x: y }; break } } }
    if (!nx) { st.drop = `ND 실패 — ${outX.name} 와 같은 링크에 ${U(tgt)} 를 가진 장비가 없음 (주소 · VLAN · 상대 인터페이스의 ipv6 설정 확인)`; return fin(false, st.drop, cur) }
    if (outX.tunX) { const T = outX.tunX.tun, PT = nx.x.tunX?.tun; const lab = outX.ref.m6 === 'ipv6ip' ? '[IPv6-in-IPv4]' : T.ipsec ? '[IPsec]' : T.mode === 'mgre' ? '[DMVPN]' : '[GRE]';
      st.route += ` · 터널 ${outX.name} 캡슐화 ${lab.slice(1, -1)} ${T.srcIp} → ${PT?.srcIp || '?'}`;
      const u = T.u6 ? sub6(trace6(t, bs(cur), PT?.srcIp, { proto: T.ipsec ? 'esp' : 'gre', src: T.srcIp }, failN, failL, { vrf: outX.ref.tvrf || '' }), lab.slice(0, -1) + ' · IPv6 underlay]') : under(bs(cur), PT?.srcIp, T.srcIp, T.ipsec ? 'esp' : 'gre', lab, outX.ref.tvrf || ''); if (!u.ok) { st.drop = `터널 underlay(IPv4) 실패 — ${u.why}`; return fin(false, st.drop, cur) }
      addNodes([bs(nx.id)]); cur = nx.id; inX = nx.x; continue }
    const l2e = addL2(outX.dom, cur, nx.id); if (l2e) { st.drop = l2e; return fin(false, l2e, cur) }
    addNodes([bs(nx.id)]); cur = nx.id; inX = nx.x
  }
  return fin(false, 'TTL 초과 — 라우팅 루프')
}
window.PROTO6.trace6 = trace6;
const _labTrace = labTrace;
labTrace = function (t, srcId, dstIp, pk0, failN, failL, ...r) { if (typeof dstIp === 'string' && dstIp.includes(':')) return trace6(t, srcId, dstIp, pk0, failN, failL, r[0] || {}); return _labTrace(t, srcId, dstIp, pk0, failN, failL, ...r) };

/* ================= 출발 주소 · 흐름 시뮬레이션 ================= */
function devIp6(t, id) {
  labSync(t); const C = labCompute(t, ...labFails(t)), R = v6(t, C); let xs = R.IF[id] || [];
  const pick = l => { for (const x of l) { const a = x.addrs.find(q => q.kind === 'global' || q.kind === 'ula'); if (a) return fmt6(a.a) } return null }; xs = IFA(R, id).filter(x => !R.vrfOf(x.id)).concat(IFA(R, id).filter(x => R.vrfOf(x.id)));
  return pick(xs.filter(x => x.up && !x.loop)) || pick(xs.filter(x => x.up)) || null
}
window.devIp6 = devIp6;
window.labSimV6 = function (_labSimulate, t, flows, failN, failL) {
  const v6f = flows.filter(f => f.v6 || (f.dstIp && String(f.dstIp).includes(':')));
  if (!v6f.length) return _labSimulate(t, flows, failN, failL);
  const base = _labSimulate(t, flows.filter(f => !v6f.includes(f)), failN, failL), res = base.res, load = {};
  for (const f of v6f) {
    const s = devIp6(t, f.src), d = f.dstIp && String(f.dstIp).includes(':') ? f.dstIp : devIp6(t, f.dst);
    if (!s || !d) { res[f.id] = { ok: false, why: '출발 또는 도착 장비에 IPv6 주소가 없음 (랩 콘솔에서 ipv6 address 설정)' }; continue }
    const pk = { proto: f.proto || 'tcp', src: s, dst: d, port: f.port || 80 }, r = labPing(t, f.src, d, pk, failN, failL);
    if (!r.ok) { res[f.id] = { ok: false, why: r.fwd.ok ? '응답 경로: ' + r.ret.why : r.fwd.why, trace: r.fwd, ret: r.ret }; continue }
    let prev = f.src; for (const i of r.fwd.links) { const l = t.links[i], dir = l.a === prev ? 0 : 1; load[i] = load[i] || [0, 0]; load[i][dir] += f.mbps; prev = l.a === prev ? l.b : l.a }
    res[f.id] = { ok: true, v6: true, paths: [{ nodes: r.fwd.nodes, links: r.fwd.links }], links: new Set(r.fwd.links), lat: r.fwd.links.reduce((a, i) => a + (KDEF[t.links[i].kind || 'utp']?.lat || .1) + .02, 0), cost: r.fwd.steps.length - 1, trace: r.fwd, ret: r.ret }
  }
  const util = { ...base.util };
  for (const [i, [a0, b0]] of Object.entries(load)) { const o = util[i] || { a: 0, b: 0 }, a = (o.a || 0) + a0, b = (o.b || 0) + b0, bw = bwOf(t.links[i]); util[i] = { u: Math.max(a, b) / bw, dir: b > a ? 1 : 0, mbps: Math.max(a, b), a, b, bw } }
  return { res, util }
};

/* ================= IPv6 자동 구성 ================= */
function labAutoConfig6(t) {
  labSync(t); const cfg = t.lab.cfg, segs = labSegments(t), nd = id => t.nodes.find(n => n.id === id); let nSeg = 0, nRtr = 0;
  const rs = t.nodes.filter(n => ['router', 'mls'].includes(cfg[n.id]?.kind)); rs.sort((a, b) => a.name.localeCompare(b.name));
  rs.forEach((n, i) => { const c = cfg[n.id]; IP6(c).routing = true; nRtr++; const k = i + 1;
    let lo = Object.entries(c.loops).find(([, s]) => has6(s)); if (!lo) { const key = '0'; c.loops[key] = c.loops[key] || { ip: '', len: 32, shut: false, ain: '', aout: '', nat: '', hsrp: null, cost: null }; lo = [key, c.loops[key]] }
    const v = V6(lo[1]); v.on = true; if (!v.addrs.length) v.addrs.push({ a: `2001:db8:ffff::${k}`, l: 128 }); v.o3 = { pid: 1, area: 0 };
    IP6(c).o3 = IP6(c).o3 || { pid: 1, rid: `${k}.${k}.${k}.${k}`, passive: [], redist: [], stub: {} } });
  segs.forEach((s, k) => { const ds = s.devs.map(nd).filter(Boolean).sort((a, b) => (HOSTT.has(a.type) ? 1 : 0) - (HOSTT.has(b.type) ? 1 : 0)); if (!ds.length) return;
    let r = 1; const pre = `2001:db8:${(k + 1).toString(16)}`; let any = false;
    for (const n of ds) { const c = cfg[n.id], lk = s.links.find(i => t.links[i].a === n.id || t.links[i].b === n.id), po = portOf(t, n.id, t.links[lk].id); if (!po) continue; const p = po.p; p.shut = false;
      let target = p; if (c.kind === 'mls' && p.mode === 'access' && c.svis[p.vlan]) target = c.svis[p.vlan]; else if (c.kind === 'switch') continue; else p.mode = 'routed';
      const v = V6(target); v.on = true;
      if (HOSTT.has(n.type)) { v.auto = true; any = true; continue }
      if (!v.addrs.length) v.addrs.push({ a: `${pre}::${r++}`, l: 64 }); v.o3 = { pid: 1, area: 0 }; any = true }
    if (any) nSeg++ });
  labChanged(t); return { seg: nSeg, rtr: nRtr }
}
window.labAutoConfig6 = labAutoConfig6;

/* ================= 설정 명령 (IOS 계열) ================= */
const noRt = x => { if (x.c.kind === 'host' || x.c.kind === 'switch') return '% 이 장비는 IPv6 라우팅을 하지 않습니다'; return null };
ov('config', 'ipv6 unicast-routing', (a, x) => { const e = noRt(x); if (e) return e; IP6(x.c).routing = !x.neg; x.ch(); return '' });
for (const sp of ['ipv6 cef', 'ipv6 cef distributed', 'ipv6 icmp error-interval <...>', 'ipv6 neighbor <...>', 'ipv6 hop-limit <...>', 'ipv6 source-route', 'ipv6 general-prefix <...>']) ov('config', sp, () => '');
ov('config', 'ipv6 route <...>', (a, x) => {
  const e = noRt(x); if (e && x.c.kind === 'switch') return e; const tk = a.restTk || [];
  const pf = pfx6(tk[0]); if (!pf) return '% 사용법: ipv6 route 2001:db8::/32 <다음홉|인터페이스> [인터페이스|다음홉] [관리거리]';
  let nh = '', ifn = '', ad = 1; for (const w of tk.slice(1)) { if (parse6(w) != null) nh = fmt6(parse6(w)); else if (/^\d+$/.test(w)) ad = +w; else { const n = /^null0?$/i.test(w) ? 'Null0' : canonIf(x.c, w); if (!n) return `% 알 수 없는 인터페이스 또는 주소: ${w}`; ifn = n } }
  if (!nh && !ifn) return '% 다음 홉 주소나 인터페이스가 필요합니다';
  if (nh && kind6(parse6(nh)) === 'll' && !ifn) return '% 링크 로컬 다음 홉은 인터페이스도 함께 지정해야 합니다';
  const L = IP6(x.c).routes, p = fmt6(pf.a), same = r => r.p === p && r.l === pf.l && (!nh || r.nh === nh) && (!ifn || r.ifn === ifn);
  if (x.neg) { const b = L.length; IP6(x.c).routes = L.filter(r => !same(r)); x.ch(); return b === IP6(x.c).routes.length ? '% 해당 경로 없음' : '' }
  IP6(x.c).routes = L.filter(r => !(r.p === p && r.l === pf.l && r.nh === nh && r.ifn === ifn)); IP6(x.c).routes.push({ p, l: pf.l, nh, ifn, ad }); x.ch(); return '' });
// OSPFv3
ov('config', 'ipv6 router ospf <pid>', (a, x) => { const e = noRt(x); if (e) return e; const G = IP6(x.c);
  if (x.neg) { G.o3 = null; for (const [, , p] of allIfs(x.c)) if (p.v6?.o3) p.v6.o3 = null; x.ch(); return '' }
  G.o3 = G.o3 || { pid: +a.pid, rid: '', passive: [], redist: [], stub: {} }; G.o3.pid = +a.pid; x.s.mode = 'config-rtr-ospf6'; x.s.ctx = { proto: 'ospf6', up: null }; x.ch(); return IP6(x.c).routing ? '' : '% 주의: ipv6 unicast-routing 이 꺼져 있어 OSPFv3 가 동작하지 않습니다' });
const allIfs = c => [...Object.entries(c.ports).map(([k, p]) => ['p', k, p]), ...Object.entries(c.pos || {}).map(([k, p]) => ['po', 'Port-channel' + k, p]), ...Object.entries(c.svis).map(([k, p]) => ['svi', 'Vlan' + k, p]), ...Object.entries(c.subifs).map(([k, p]) => ['sub', k, p]), ...Object.entries(c.loops).map(([k, p]) => ['loop', 'Loopback' + k, p])];
const VRF6 = (c, v) => { const G = IP6(c); G.vrfs = G.vrfs || {}; return G.vrfs[v] = G.vrfs[v] || { routes: [], o3: null, rip: null, eig: null } };
const G6 = (c, p) => p?.vrf ? VRF6(c, p.vrf) : IP6(c);
const O3 = x => x.s.ctx?.vrf ? VRF6(x.c, x.s.ctx.vrf).o3 : x.c.ip6?.o3;
SPECS['config-rtr-ospf6'] = [];
const o6 = (spec, fn) => SPECS['config-rtr-ospf6'].push([spec, fn]);
o6('router-id <id>', (a, x) => { if (ip2n(a.id) == null) return '% 라우터 ID 는 A.B.C.D 형식이어야 합니다'; O3(x).rid = x.neg ? '' : a.id; x.ch() });
o6('passive-interface default', (a, x) => { O3(x).passiveDef = !x.neg; if (x.neg) O3(x).nopas = []; x.ch() });
o6('passive-interface <ifn>', (a, x) => { const n = canonIf(x.c, a.ifn); if (!n) return '% 알 수 없는 인터페이스'; const o = O3(x); if (o.passiveDef) { o.nopas = (o.nopas || []).filter(q => q !== n); if (x.neg) o.nopas.push(n) } else { o.passive = (o.passive || []).filter(q => q !== n); if (!x.neg) o.passive.push(n) } x.ch() });
o6('area <a> stub [~no-summary]', (a, x) => { const n = areaNum(a.a); if (n == null) return '% 영역 번호 오류'; const o = O3(x); o.stub = o.stub || {}; if (x.neg) delete o.stub[n]; else o.stub[n] = true; x.ch() });
o6('area <...>', () => '');
o6('default-information originate <...>', (a, x) => { const o = O3(x); if (x.neg) { o.dio = null; x.ch(); return '' } const tk = (a.restTk || []).map(w => w.toLowerCase()); o.dio = tk.includes('always') ? 'always' : true; const m = tk.indexOf('metric'); o.dioM = m >= 0 ? +tk[m + 1] || 1 : 1; const ty = tk.indexOf('metric-type'); o.dioT = ty >= 0 ? +tk[ty + 1] || 2 : 2; x.ch() });
o6('redistribute <from> <...>', (a, x) => { const o = O3(x), f = a.from.toLowerCase(); const from = ['static', 'connected', 'rip', 'bgp', 'ospf'].find(k => k.startsWith(f)); if (!from) return '% 재분배 대상: static | connected | rip NAME'; if (from === 'bgp' || from === 'ospf') return `% 이 랩은 OSPFv3 로의 ${from} 재분배를 지원하지 않습니다 (static · connected · rip 만)`;
  const tk = (a.restTk || []).map(w => w.toLowerCase()); const mi = tk.indexOf('metric'), ti = tk.indexOf('metric-type'); o.redist = (o.redist || []).filter(r => r.from !== from); if (!x.neg) o.redist.push({ from, m: mi >= 0 ? +tk[mi + 1] || 20 : 20, t: ti >= 0 ? +tk[ti + 1] || 2 : 2 }); x.ch() });
o6('auto-cost reference-bandwidth <n>', (a, x) => { const o = O3(x); if (x.neg) delete o.refbw; else o.refbw = +a.n; x.ch() });
for (const sp of ['log-adjacency-changes <...>', 'timers <...>', 'maximum-paths <...>', 'distance <...>', 'bfd <...>', 'address-family <...>', 'exit-address-family', 'summary-prefix <...>', 'authentication <...>', 'encryption <...>', 'nsr', 'graceful-restart <...>']) o6(sp, () => '');
MODEUPX('config-rtr-ospf6');
// RIPng
ov('config', 'ipv6 router rip <name>', (a, x) => { const e = noRt(x); if (e) return e; const G = IP6(x.c); if (x.neg) { G.rip = null; for (const [, , p] of allIfs(x.c)) if (p.v6?.rip === a.name) p.v6.rip = ''; x.ch(); return '' } G.rip = G.rip || { name: a.name, redist: [] }; G.rip.name = a.name; x.s.mode = 'config-rtr-rip6'; x.s.ctx = { proto: 'rip6', up: null }; x.ch(); return '' });
SPECS['config-rtr-rip6'] = [
  ['redistribute <from> <...>', (a, x) => { const f = ['static', 'connected'].find(k => k.startsWith(a.from.toLowerCase())); if (!f) return '% 이 랩은 RIPng 로 static · connected 만 재분배합니다'; const g = x.c.ip6.rip; g.redist = (g.redist || []).filter(r => r !== f); if (!x.neg) g.redist.push(f); x.ch() }],
  ['split-horizon', () => ''], ['poison-reverse', () => ''], ['port <...>', () => ''], ['timers <...>', () => ''], ['maximum-paths <...>', () => ''], ['distance <...>', () => '']];
MODEUPX('config-rtr-rip6');
// IPv6 ACL
ov('config', 'ipv6 access-list <name>', (a, x) => { const G = IP6(x.c); if (x.neg) { delete G.acls[a.name]; x.ch(); return '' } G.acls[a.name] = G.acls[a.name] || { ents: [] }; x.s.mode = 'config-acl6'; x.s.ctx = { acl6: a.name, up: null }; x.ch(); return '' });
SPECS['config-acl6'] = [['<...>', (a, x) => {
  const A = x.c.ip6.acls[x.s.ctx.acl6], tk = [...(a.restTk || [])]; const first = (a.restTk ? tk : []);
  const all = [x.s._first, ...first].filter(Boolean); return null }]];
// ↑ config-acl6 는 labCliIOS 가 첫 단어를 잘라서 넘기므로 아래 후크로 직접 처리합니다 (labCli 래퍼)
MODEUPX('config-acl6');
// DHCPv6 풀
ov('config', 'ipv6 dhcp pool <name>', (a, x) => { const G = IP6(x.c); if (x.neg) { delete G.pools[a.name]; x.ch(); return '' } G.pools[a.name] = G.pools[a.name] || { prefix: '', dns: '', domain: '' }; x.s.mode = 'config-dhcp6'; x.s.ctx = { pool: a.name, up: null }; x.ch(); return '' });
SPECS['config-dhcp6'] = [
  ['address prefix <p> <...>', (a, x) => { const pf = pfx6(a.p); if (!pf) return '% 사용법: address prefix 2001:db8:1::/64'; x.c.ip6.pools[x.s.ctx.pool].prefix = x.neg ? '' : fp(pf.a, pf.l); x.ch() }],
  ['dns-server <ip>', (a, x) => { if (parse6(a.ip) == null) return '% IPv6 주소가 필요합니다'; x.c.ip6.pools[x.s.ctx.pool].dns = x.neg ? '' : norm6(a.ip); x.ch() }],
  ['domain-name <n>', (a, x) => { x.c.ip6.pools[x.s.ctx.pool].domain = x.neg ? '' : a.n; x.ch() }],
  ['<...>', () => null]];
MODEUPX('config-dhcp6');
function MODEUPX(m) { MODEUP[m] = 'config' }
/* ---- 인터페이스 ---- */
const ifOk = x => { const p = P(x); if (!p) return '% 인터페이스 모드가 아닙니다'; if (x.c.kind === 'switch' && x.s.ctx?.kind !== 'svi') return '% L2 스위치 포트에는 IPv6 주소를 넣을 수 없습니다 (SVI 사용)'; if (x.s.ctx?.kind === 'port' && p.mode !== 'routed' && x.c.kind !== 'host') return '% 스위치포트에는 IPv6 주소를 넣을 수 없습니다 (no switchport 또는 SVI 사용)'; return null };
const addrPlace = (x, p, a, l, eui) => { const v = V6(p); v.on = true; const key = eui ? fp(net6(a, l), l) : fp(a, l); if (v.addrs.some(q => q.a === (eui ? fmt6(net6(a, l)) : fmt6(a)) && q.l === l)) return; v.addrs.push({ a: eui ? fmt6(net6(a, l)) : fmt6(a), l, eui: !!eui, ts: Date.now() + v.addrs.length }) };
ov('config-if', 'ipv6 address <...>', (a, x) => {
  const e = ifOk(x); if (e) return e; const p = P(x), v = V6(p), tk = (a.restTk || []).map(w => w.trim());
  if (x.neg) { if (!tk.length) { v.addrs = []; v.ll = null; v.auto = false; if (v.dh?.mode === 'client') v.dh = null; x.ch(); return '' }
    const w = tk[0].toLowerCase(); if (w === 'autoconfig') v.auto = false; else if (w === 'dhcp') { if (v.dh?.mode === 'client') v.dh = null } else if (tk[1] === 'link-local') v.ll = null; else { const pf = tk[0].includes('/') ? tk[0].split('/') : null; const aa = parse6(pf ? pf[0] : tk[0]); const ll = pf ? +pf[1] : null; v.addrs = v.addrs.filter(q => !(parse6(q.a) === (q.eui && aa != null ? net6(aa, q.l) : aa) && (ll == null || q.l === ll))) } x.ch(); return '' }
  const w = (tk[0] || '').toLowerCase();
  if (w === 'autoconfig') { v.on = true; v.auto = true; v.autoDef = tk[1]?.toLowerCase() === 'default'; x.ch(); return '' }
  if (w === 'dhcp') { v.on = true; v.dh = { mode: 'client' }; x.ch(); return '' }
  if (tk[1]?.toLowerCase() === 'link-local') { const ad = parse6(tk[0]); if (ad == null || kind6(ad) !== 'll') return '% 링크 로컬 주소(FE80::/10)여야 합니다'; v.on = true; v.ll = fmt6(ad); x.ch(); return '' }
  const pf = pfx6(tk[0]); if (!pf) return '% 사용법: ipv6 address 2001:db8:1::1/64 · ipv6 address 2001:db8:1::/64 eui-64 · ipv6 address fe80::1 link-local · ipv6 address autoconfig · ipv6 address dhcp';
  const k = kind6(pf.ip), eui = tk[1]?.toLowerCase() === 'eui-64';
  if (['unspec', 'loopback', 'mc', 'll'].includes(k)) return `% ${k === 'll' ? '링크 로컬 주소는 link-local 키워드로 설정하세요' : '쓸 수 없는 주소입니다'}`;
  if (eui && pf.l > 64) return '% EUI-64 는 접두사 길이 64 이하만 가능합니다';
  addrPlace(x, p, pf.ip, pf.l, eui); x.ch();
  const C2 = x.C(), R = v6(x.t, C2), me = IFA(R, x.id).find(y => y.ref === p); const dup = me?.dup?.[0]; return dup ? `%IPV6_ND-4-DUPLICATE: Duplicate address ${U(dup.a)} on ${me.name}\n% 같은 링크에 이미 같은 주소가 있어 이 주소는 쓰이지 않습니다 (DAD 실패)` : '' });
ov('config-if', 'ipv6 enable', (a, x) => { const e = ifOk(x); if (e) return e; V6(P(x)).on = !x.neg; x.ch() });
ov('config-if', 'ipv6 nd ra suppress [~all]', (a, x) => { const e = ifOk(x); if (e) return e; V6(P(x)).raSup = !x.neg; x.ch() });
ov('config-if', 'ipv6 nd suppress-ra', (a, x) => { const e = ifOk(x); if (e) return e; V6(P(x)).raSup = !x.neg; x.ch() });
ov('config-if', 'ipv6 nd managed-config-flag', (a, x) => { const e = ifOk(x); if (e) return e; V6(P(x)).m = !x.neg; x.ch() });
ov('config-if', 'ipv6 nd other-config-flag', (a, x) => { const e = ifOk(x); if (e) return e; V6(P(x)).o = !x.neg; x.ch() });
ov('config-if', 'ipv6 nd ra lifetime <n>', (a, x) => { const e = ifOk(x); if (e) return e; V6(P(x)).raLife = x.neg ? 1800 : +a.n; x.ch() });
ov('config-if', 'ipv6 nd prefix <...>', (a, x) => { const e = ifOk(x); if (e) return e; const tk = a.restTk || [], pf = pfx6(tk[0]); if (!pf) return '% 사용법: ipv6 nd prefix 2001:db8:5::/64 [valid 선호] [no-autoconfig] [off-link]'; const v = V6(P(x)), s = fp(pf.a, pf.l); v.pfx = (v.pfx || []).filter(q => q.p !== s); if (!x.neg) v.pfx.push({ p: s, noauto: tk.some(w => /^no-?auto/i.test(w)), offlink: tk.includes('off-link') }); x.ch() });
ov('config-if', 'ipv6 nd <...>', () => '');
ov('config-if', 'ipv6 ospf <pid> area <a>', (a, x) => { const e = ifOk(x); if (e) return e; const p = P(x), v = V6(p), n = areaNum(a.a); if (n == null) return '% 영역 번호 오류';
  if (x.neg) { if (v.o3) v.o3.area = null; x.ch(); return '' } v.on = true; v.o3 = { ...(v.o3 || {}), pid: +a.pid, area: n }; const G = G6(x.c, p); if (isRouterKind(x.c)) { G.o3 = G.o3 || { pid: +a.pid, rid: '', passive: [], redist: [], stub: {} } } x.ch();
  return IP6(x.c).routing ? '' : '% 주의: ipv6 unicast-routing 이 꺼져 있어 OSPFv3 가 동작하지 않습니다' });
const o3f = (name, key, parse = v => +v) => ov('config-if', `ipv6 ospf ${name} [n]`, (a, x) => { const e = ifOk(x); if (e) return e; const v = V6(P(x)); v.o3 = v.o3 || { pid: 1, area: null }; if (x.neg) delete v.o3[key]; else v.o3[key] = parse(a.n); x.ch() });
o3f('cost', 'cost'); o3f('hello-interval', 'hello'); o3f('dead-interval', 'dead'); o3f('priority', 'prio');
ov('config-if', 'ipv6 ospf network <t>', (a, x) => { const e = ifOk(x); if (e) return e; const v = V6(P(x)); v.o3 = v.o3 || { pid: 1, area: null }; const t = ['point-to-point', 'broadcast'].find(k => k.startsWith(a.t.toLowerCase())); if (!t) return '% broadcast | point-to-point'; v.o3.net = x.neg ? 'broadcast' : t; x.ch() });
ov('config-if', 'ipv6 ospf <...>', () => '');
ov('config-if', 'ipv6 rip <name> enable', (a, x) => { const e = ifOk(x); if (e) return e; const v = V6(P(x)); if (x.neg) { v.rip = ''; x.ch(); return '' } v.on = true; v.rip = a.name; if (isRouterKind(x.c)) { const G = G6(x.c, P(x)); G.rip = G.rip || { name: a.name, redist: [] } } x.ch(); return '' });
ov('config-if', 'ipv6 rip <name> default-information <...>', (a, x) => { if (x.c.ip6?.rip) x.c.ip6.rip.dio = !x.neg; x.ch() });
ov('config-if', 'ipv6 traffic-filter <name> <dir>', (a, x) => { const e = ifOk(x); if (e) return e; const d = a.dir.toLowerCase(); if (!['in', 'out'].includes(d)) return '% in 또는 out'; const v = V6(P(x)); v[d === 'in' ? 'ain' : 'aout'] = x.neg ? '' : a.name; x.ch(); return !x.neg && !x.c.ip6?.acls?.[a.name] ? `% 주의: ipv6 access-list ${a.name} 이(가) 아직 없습니다 (비어 있는 ACL 은 모두 허용)` : '' });
ov('config-if', 'ipv6 dhcp server <pool> <...>', (a, x) => { const e = ifOk(x); if (e) return e; const v = V6(P(x)); v.on = true; if (x.neg) { v.dh = null; x.ch(); return '' } v.dh = { mode: 'server', pool: a.pool }; x.ch(); return x.c.ip6?.pools?.[a.pool] ? '' : `% 주의: ipv6 dhcp pool ${a.pool} 이(가) 아직 없습니다` });
ov('config-if', 'ipv6 dhcp relay destination <ip> <...>', (a, x) => { const e = ifOk(x); if (e) return e; if (parse6(a.ip) == null) return '% 서버 IPv6 주소가 필요합니다'; const v = V6(P(x)); v.on = true; const n = norm6(a.ip); if (x.neg) { if (v.dh) v.dh.relay = (v.dh.relay || []).filter(q => q !== n); x.ch(); return '' } v.dh = { mode: 'relay', relay: [...new Set([...(v.dh?.mode === 'relay' ? v.dh.relay : []), n])] }; x.ch() });
ov('config-if', 'ipv6 dhcp <...>', (a, x) => /^pool$/i.test((a.restTk || [])[0] || '') ? null : '');
ov('config-if', 'ipv6 dhcp pool <...>', () => null);
for (const sp of ['ipv6 mtu <n>', 'ipv6 redirects', 'ipv6 unreachables', 'ipv6 verify <...>', 'ipv6 flow <...>', 'ipv6 policy <...>', 'ipv6 eigrp <...>']) ov('config-if', sp, () => '');
// BGP
const bgpV6 = x => { const g = x.c.bgp; if (!g) return null; if (x.s.ctx?.vrf && x.s.ctx.af === 'ipv6') { g.v6vrf = g.v6vrf || {}; return g.v6vrf[x.s.ctx.vrf] = g.v6vrf[x.s.ctx.vrf] || { nbrs: {}, nets: [], redist: [], aggr: [] } } g.v6 = g.v6 || { nbrs: {}, nets: [], redist: [], aggr: [] }; return g.v6 };
ov('config-router', 'address-family ipv6 [~unicast]', (a, x) => { if (x.s.ctx?.proto !== 'bgp') return '% BGP 에서 쓰는 명령입니다'; bgpV6(x); x.s.mode = 'config-router-af'; x.s.ctx = { proto: 'bgp', af: 'ipv6', up: { proto: 'bgp' } }; x.ch() });
const bn = (spec, fn) => { for (const m of ['config-router', 'config-router-af']) ov(m, spec, (a, x) => { if (x.s.ctx?.proto !== 'bgp') return null; const pa = a.ip.includes(':') ? parse6(a.ip) : null; if (pa == null) { if (x.s.ctx.af === 'ipv6' && ip2n(a.ip) != null) return '% IPv4 이웃은 IPv6 주소 패밀리에서 쓸 수 없습니다 (이 랩은 IPv6 이웃을 사용)'; return null } const g = bgpV6(x); if (!g) return '% router bgp 가 없습니다'; return fn(a, x, g, fmt6(pa)) }) };
bn('neighbor <ip> remote-as <as>', (a, x, g, k) => { if (x.neg) { delete g.nbrs[k]; x.ch(); return '' } if (!/^\d+$/.test(a.as)) return '% AS 번호가 필요합니다'; g.nbrs[k] = { ...(g.nbrs[k] || {}), ras: +a.as }; x.ch(); return x.c.ip6?.routing ? '' : '% 주의: ipv6 unicast-routing 이 꺼져 있어 IPv6 BGP 가 동작하지 않습니다' });
const nbSet = (spec, fn) => bn(spec, (a, x, g, k) => { const nb = g.nbrs[k]; if (!nb) return '% 먼저 neighbor ' + a.ip + ' remote-as 를 설정하세요'; const r = fn(a, x, nb); x.ch(); return r });
nbSet('neighbor <ip> activate', (a, x, nb) => { if (x.s.ctx.af !== 'ipv6') return '% IPv6 이웃의 activate 는 address-family ipv6 아래에서 합니다'; nb.act = !x.neg; return '' });
nbSet('neighbor <ip> update-source <ifn>', (a, x, nb) => { const n = canonIf(x.c, a.ifn); if (!n) return '% 알 수 없는 인터페이스'; nb.us = x.neg ? '' : n; return '' });
nbSet('neighbor <ip> next-hop-self', (a, x, nb) => { nb.nhs = !x.neg; return '' });
nbSet('neighbor <ip> route-reflector-client', (a, x, nb) => { nb.rrc = !x.neg; return '' });
nbSet('neighbor <ip> ebgp-multihop [n]', (a, x, nb) => { nb.multihop = !x.neg; return '' });
nbSet('neighbor <ip> shutdown', (a, x, nb) => { nb.shut = !x.neg; return '' });
nbSet('neighbor <ip> password <pw>', (a, x, nb) => { nb.pw = x.neg ? '' : a.pw; return '' });
nbSet('neighbor <ip> description <...>', (a, x, nb) => { nb.desc = x.neg ? '' : a.rest; return '' });
nbSet('neighbor <ip> <...>', () => '');
nbSet('neighbor <ip> route-map <rm> <dir>', (a, x, nb) => { const d = a.dir.toLowerCase(); if (!['in', 'out'].includes(d)) return '% in 또는 out'; nb[d === 'in' ? 'rmIn' : 'rmOut'] = x.neg ? '' : a.rm; return !x.neg && !x.c.rmaps?.[a.rm] ? `% 주의: route-map ${a.rm} 이(가) 아직 없음 — 정의되지 않은 route-map 은 모든 경로를 거부` : '' });
nbSet('neighbor <ip> prefix-list <pl> <dir>', (a, x, nb) => { const d = a.dir.toLowerCase(); if (!['in', 'out'].includes(d)) return '% in 또는 out'; nb[d === 'in' ? 'plIn' : 'plOut'] = x.neg ? '' : a.pl; return '' });
nbSet('neighbor <ip> send-community [x]', (a, x, nb) => { nb.sc = !x.neg; return '' });
nbSet('neighbor <ip> weight <n>', (a, x, nb) => { nb.weight = x.neg ? 0 : +a.n; return '' });
ov('config-router-af', 'network <p> <...>', (a, x) => { if (x.s.ctx?.proto !== 'bgp') return null; const pf = a.p.includes(':') ? pfx6(a.p) : null; if (!pf) return null; if (x.s.ctx.af !== 'ipv6') return '% IPv6 접두사는 address-family ipv6 아래에서 network 로 광고합니다'; const g = bgpV6(x), s = fmt6(pf.a); g.nets = g.nets.filter(n => !(n.p === s && n.l === pf.l)); if (!x.neg) g.nets.push({ p: s, l: pf.l }); x.ch(); return '' });
ov('config-router', 'network <p> <...>', (a, x) => { if (x.s.ctx?.proto !== 'bgp' || !a.p.includes(':') || pfx6(a.p) == null) return null; return '% IPv6 접두사는 address-family ipv6 아래에서 network 로 광고합니다' });
ov('config-router-af', 'redistribute <from> <...>', (a, x) => { if (x.s.ctx?.proto !== 'bgp' || x.s.ctx.af !== 'ipv6') return null; const f = ['connected', 'static', 'ospf', 'rip'].find(k => k.startsWith(a.from.toLowerCase())); if (!f) return '% 재분배 대상: connected | static | ospf N | rip NAME'; const g = bgpV6(x); g.redist = g.redist.filter(r => r.from !== f); if (!x.neg) g.redist.push({ from: f }); x.ch(); return '' });
ov('config-router-af', 'aggregate-address <p> [~summary-only]', (a, x) => { if (x.s.ctx?.proto !== 'bgp' || x.s.ctx.af !== 'ipv6') return null; const pf = pfx6(a.p); if (!pf) return '% 사용법: aggregate-address 2001:db8::/32 [summary-only]'; const g = bgpV6(x), s = fmt6(pf.a); g.aggr = g.aggr.filter(r => !(r.p === s && r.l === pf.l)); if (!x.neg) g.aggr.push({ p: s, l: pf.l, sum: !!a['summary-only'] }); x.ch(); return '' });
for (const sp of ['maximum-paths <...>', 'synchronization', 'bgp <...>', 'distance <...>', 'timers <...>', 'default-information <...>']) ov('config-router-af', sp, (a, x) => x.s.ctx?.af === 'ipv6' ? '' : null);

/* ================= show · ping · 호스트 명령 ================= */
const OKS = () => '';
const sf = (spec, fn) => ov('exec', spec, fn);
const ifState = (x, p) => p.shut ? 'administratively down/down' : x.up ? 'up/up' : 'down/down';
const mac2 = m => m;
function ifAll6(R, id, c) { const out = []; for (const x of R.IF[id]) out.push(x); return out }
sf('show ipv6 interface [~brief] [ifn]', (a, x) => {
  const C = x.C(), R = v6(x.t, C), xs = IFA(R, x.id); if (!xs.length) return '(IPv6 가 켜진 인터페이스가 없음 — ipv6 address 또는 ipv6 enable)';
  if (a.brief) return xs.map(y => `${longIf(y.name).padEnd(23)}[${ifState(y, y.ref)}]\n    ${U(y.ll)}${y.addrs.map(q => '\n    ' + U(q.a)).join('')}`).join('\n');
  let list = xs; if (a.ifn) { const n = canonIf(x.c, a.ifn); list = xs.filter(y => y.name === n); if (!list.length) return `% ${a.ifn} 에는 IPv6 가 설정되어 있지 않음` }
  return list.map(y => { const v = y.v6, mc = ['ff02::1', ...(R.fwd(x.id) ? ['ff02::2'] : [])].map(U);
    const sol = y.addrs.concat([{ a: y.ll }]).map(q => 'FF02::1:FF' + (Number(q.a & 0xffffffn).toString(16).padStart(6, '0').replace(/(..)(....)/, '$1:$2').toUpperCase()));
    return `${longIf(y.name)} is ${y.ref.shut ? 'administratively down' : y.up ? 'up' : 'down'}, line protocol is ${y.up ? 'up' : 'down'}\n  IPv6 is ${y.up ? 'enabled' : 'tentative'}, link-local address is ${U(y.ll)}\n  No Virtual link-local address(es):\n  ${y.addrs.some(q => q.kind !== 'll') ? 'Global unicast address(es):\n' + y.addrs.map(q => `    ${U(q.a)}, subnet is ${U(net6(q.a, q.l))}/${q.l}${q.src === 'eui' ? ' [EUI]' : q.src === 'slaac' ? ' [AUTOCONF]' : q.src === 'dhcp' ? ' [DHCP]' : ''}`).join('\n') : 'Global unicast address(es):\n    (없음)'}${(y.dup || []).map(q => `\n    ${U(q.a)} [DUPLICATE]`).join('')}\n  Joined group address(es):\n${[...mc, ...new Set(sol)].map(g => '    ' + g).join('\n')}\n  MTU is 1500 bytes\n  ICMP error messages limited to one every 100 milliseconds\n  ND DAD is enabled, number of DAD attempts: 1\n  ND reachable time is 30000 milliseconds\n  ${R.fwd(x.id) && !v.raSup ? `ND router advertisements are sent every 200 seconds\n  ND router advertisements live for ${v.raLife ?? 1800} seconds${v.m ? '\n  Hosts use DHCP to obtain routable addresses.' : '\n  Hosts use stateless autoconfig for addresses.'}${v.o ? '\n  Hosts use DHCP to obtain other configuration.' : ''}` : 'ND router advertisements are not sent (suppressed or not a router)'}${v.ain ? `\n  Inbound  access list ${v.ain}` : ''}${v.aout ? `\n  Outgoing access list ${v.aout}` : ''}` }).join('\n') });
const codeTxt = { C: 'C', L: 'L', S: 'S', R: 'R', O: 'O', OI: 'OI', OE1: 'OE1', OE2: 'OE2', B: 'B', ND: 'ND' };
const routeLine = (e, R, id) => { const cd = codeTxt[e.src] || e.src; const head = `${cd.padEnd(4)}${U(e.p)}/${e.l} [${e.ad}/${e.m}]`;
  if (e.src === 'L') return `${head}\n     via ${longIf(e.nhs[0].ifn)}, receive`; if (e.src === 'C') return `${head}\n     via ${longIf(e.nhs[0].ifn)}, directly connected`;
  return head + '\n' + e.nhs.map(h => `     via ${h.ip ? U(h.ip) : longIf(h.ifn)}${h.ip && kind6(h.ip) === 'll' ? ', ' + longIf(h.ifn) : h.ip && e.src !== 'B' && e.src !== 'S' ? ', ' + longIf(h.ifn) : h.ip && e.src === 'S' && kind6(h.ip) !== 'll' ? '' : ''}`).join('\n') };
sf('show ipv6 route [f]', (a, x) => {
  const C = x.C(), R = v6(x.t, C); let rib = R.rib[x.id] || [];
  if (a.f) { const w = a.f.toLowerCase(), pf = pfx6(a.f), ad = parse6(a.f);
    if (ad != null || pf) { const t = ad ?? pf.a, e = lpm(rib.filter(q => !q.local), t); return e ? `Routing entry for ${U(e.p)}/${e.l}\n  Known via "${{ C: 'connected', S: 'static', R: 'rip', O: 'ospf', OI: 'ospf', OE1: 'ospf', OE2: 'ospf', B: 'bgp', ND: 'nd' }[e.src]}", distance ${e.ad}, metric ${e.m}\n  Route count is ${e.nhs.length}/1\n` + e.nhs.map(h => `    ${h.ip ? U(h.ip) : 'directly connected'}, ${longIf(h.ifn)}`).join('\n') : '% 네트워크가 라우팅 테이블에 없음' }
    const m = { connected: ['C'], local: ['L'], static: ['S'], ospf: ['O', 'OI', 'OE1', 'OE2'], rip: ['R'], bgp: ['B'], nd: ['ND'] }; const k = Object.keys(m).find(q => q.startsWith(w)); if (!k) return '% 사용법: show ipv6 route [connected|local|static|ospf|rip|bgp|<주소 또는 접두사>]'; rib = rib.filter(e => m[k].includes(e.src)) }
  const body = rib.map(e => routeLine(e, R, x.id)).join('\n') + (rib.length && !a.f ? '\nL   FF00::/8 [0/0]\n     via Null0, receive' : '');
  return `IPv6 Routing Table - default - ${rib.length} entries\nCodes: C - Connected, L - Local, S - Static, R - RIP, B - BGP\n       O - OSPF Intra, OI - OSPF Inter, OE1 - OSPF ext 1, OE2 - OSPF ext 2\n       ND - ND Default\n` + (body || '(IPv6 경로 없음 — ipv6 unicast-routing 과 주소를 확인)') });
sf('show ipv6 neighbors', (a, x) => { const C = x.C(), R = v6(x.t, C), rows = []; const nh = new Set(); for (const e of R.rib[x.id] || []) for (const h of e.nhs) if (h.ip) nh.add(h.ip);
  for (const my of IFA(R, x.id)) { if (!my.up) continue; for (const od of Object.keys(R.IF)) { if (od === x.id) continue; for (const y of R.IF[od]) { if (!y.up || y.dom !== my.dom) continue; for (const ad of [y.ll, ...y.addrs.map(q => q.a)]) rows.push(`${U(ad).padEnd(40)}${String(nh.has(ad) ? 0 : 3).padStart(3)}  ${y.mac}  ${nh.has(ad) ? 'REACH' : 'STALE'}  ${longIf(my.name)}`) } } }
  return 'IPv6 Address                              Age Link-layer Addr State Interface\n' + (rows.join('\n') || '(ND 캐시 비어 있음)') });
sf('show ipv6 routers', (a, x) => { const C = x.C(), R = v6(x.t, C), out = []; for (const y of IFA(R, x.id)) for (const ra of y.ra || []) out.push(`Router ${U(ra.x.ll)} on ${longIf(y.name)}, last update 0 min\n  Hops 64, Lifetime ${ra.life} sec, AddrFlag=${ra.M ? 1 : 0}, OtherFlag=${ra.O ? 1 : 0}, MTU=1500\n  HomeAgentFlag=0, Preference=Medium\n` + ra.pfx.map(pf => `  Prefix ${U(pf.p)}/${pf.l} ${pf.L ? 'onlink' : 'offlink'} ${pf.A ? 'autoconfig' : 'no-autoconfig'}\n    Valid lifetime 2592000, preferred lifetime 604800`).join('\n')); return out.join('\n') || '(받은 라우터 광고(RA) 없음)' });
// OSPFv3
const ospfOf = (x) => v6(x.t, x.C()).ospf[x.id];
function drOf(R, dom, me) { const rs = []; for (const [id, o] of Object.entries(R.ospf)) if (o.ifs) for (const e of o.ifs) if (e.x.dom === dom && !e.pas && (e.x.v6.o3.prio ?? 1) > 0) rs.push({ id, rid: o.rid, pri: e.x.v6.o3.prio ?? 1 }); rs.sort((p, q) => q.pri - p.pri || ip2n(q.rid) - ip2n(p.rid)); return { dr: rs[0]?.id, bdr: rs[1]?.id } }
sf('show ipv6 ospf neighbor', (a, x) => { const C = x.C(), R = v6(x.t, C), o = R.ospf[x.id]; if (!o) return '% OSPFv3 가 설정되어 있지 않음'; if (o.off) return `% OSPFv3 동작 안 함: ${o.off}`;
  const rows = o.adj.map((ad, i) => { const d = drOf(R, ad.a.x.dom), nbrId = R.ospf[ad.nb].rid, p2p = ad.a.x.v6.o3.net === 'point-to-point'; const peerRole = d.dr === ad.nb ? 'DR' : d.bdr === ad.nb ? 'BDR' : 'DROTHER', me = d.dr === x.id ? 'DR' : d.bdr === x.id ? 'BDR' : 'DROTHER';
    const full = p2p || me !== 'DROTHER' || peerRole !== 'DROTHER'; return `${nbrId.padEnd(16)}${String(ad.y.v6.o3.prio ?? 1).padStart(3)}   ${(full ? 'FULL/' + (p2p ? '  -' : peerRole) : '2WAY/DROTHER').padEnd(16)}00:00:${String((ad.a.x.v6.o3.dead ?? 40) - 7).padStart(2, '0')}    ${String(i + 3).padEnd(16)}${longIf(ad.a.x.name)}` });
  return `OSPFv3 Router with ID (${o.rid}) (Process ID ${o.proc.pid})\n\nNeighbor ID     Pri   State           Dead Time   Interface ID    Interface\n` + (rows.join('\n') || '(이웃 없음)') + (o.diag.length ? '\n\n% 인접 관계가 맺어지지 않는 이유:\n' + o.diag.map(d => `  ${d.k} — ${d.why}`).join('\n') : '') });
sf('show ipv6 ospf interface [~brief] [ifn]', (a, x) => { const C = x.C(), R = v6(x.t, C), o = R.ospf[x.id]; if (!o) return '% OSPFv3 가 설정되어 있지 않음'; if (o.off) return `% OSPFv3 동작 안 함: ${o.off}`; const ifs = o.ifs.filter(e => !a.ifn || e.x.name === canonIf(x.c, a.ifn));
  const cost = e => e.x.v6.o3.cost ?? (e.x.loop ? 1 : ifCostOf(x.t, window.PROTO6.base(x.id), { ref: { bw: e.x.ref.bw }, name: e.x.name, loop: false, tun: null }, 'ospf'));
  if (a.brief) return 'Interface    PID   Area            Intf ID    Cost  State Nbrs F/C\n' + ifs.map((e, i) => { const d = drOf(R, e.x.dom), st = e.x.loop ? 'LOOP' : e.pas ? 'DR' : d.dr === x.id ? 'DR' : d.bdr === x.id ? 'BDR' : e.x.v6.o3.net === 'point-to-point' ? 'P2P' : 'DROTHER'; const n = o.adj.filter(q => q.a === e).length; return `${window.PROTO_SIF(e.x.name).padEnd(13)}${String(o.proc.pid).padEnd(6)}${areaStr(e.area).padEnd(16)}${String(i + 3).padEnd(11)}${String(cost(e)).padEnd(6)}${st.padEnd(6)}${n}/${n}` }).join('\n');
  return ifs.map((e, i) => `${longIf(e.x.name)} is up, line protocol is up\n  Link Local Address ${U(e.x.ll)}, Interface ID ${i + 3}\n  Area ${areaStr(e.area)}, Process ID ${o.proc.pid}, Instance ID 0, Router ID ${o.rid}\n  Network Type ${e.x.loop ? 'LOOPBACK' : e.x.v6.o3.net === 'point-to-point' ? 'POINT_TO_POINT' : 'BROADCAST'}, Cost: ${cost(e)}\n  Transmit Delay is 1 sec, State ${e.pas ? 'PASSIVE' : 'UP'}, Priority ${e.x.v6.o3.prio ?? 1}\n  Timer intervals configured, Hello ${e.x.v6.o3.hello ?? 10}, Dead ${e.x.v6.o3.dead ?? 40}, Wait ${e.x.v6.o3.dead ?? 40}, Retransmit 5\n  Neighbor Count is ${o.adj.filter(q => q.a === e).length}${e.pas ? ', passive (hello 를 보내지 않음)' : ''}`).join('\n\n') });
sf('show ipv6 ospf [~database]', (a, x) => { const C = x.C(), R = v6(x.t, C), o = R.ospf[x.id]; if (!o) return '% OSPFv3 가 설정되어 있지 않음'; if (o.off) return `% OSPFv3 동작 안 함: ${o.off}`;
  const areas = [...new Set(o.ifs.map(e => e.area))]; const ex = Object.values(R.ospf).some(q => q.proc?.redist?.length || q.proc?.dio);
  if (a.database) return `OSPFv3 Router with ID (${o.rid}) (Process ID ${o.proc.pid})\n` + areas.map(ar => `\n                Router Link States (Area ${areStr(ar)})\n\nADV Router      Age         Seq#        Fragment ID  Link count  Bits\n` + Object.values(R.ospf).filter(q => q.ifs?.some(e => e.area === ar)).map(q => `${q.rid.padEnd(16)}${'12'.padEnd(12)}0x80000003  0            ${String(q.adj.filter(z => z.area === ar).length).padEnd(12)}${q.proc.redist?.length || q.proc.dio ? 'E' : 'None'}`).join('\n')).join('\n');
  return ` Routing Process "ospfv3 ${o.proc.pid}" with ID ${o.rid}\n Supports NSSA (compatible with RFC 3101)\n ${(R.o3abr || []).includes(x.id) ? 'It is an area border router' : o.proc.redist?.length || o.proc.dio ? 'It is an autonomous system boundary router' : 'Router is not an ABR/ASBR'}\n Number of areas in this router is ${areas.length}. ${areas.filter(q => !o.stub[q]).length} normal ${areas.filter(q => o.stub[q]).length} stub 0 nssa\n Reference bandwidth unit is ${o.proc.refbw || 100000} mbps\n` + areas.map(ar => `    Area ${areStr(ar)}${o.stub[ar] ? ' (stub)' : ''}\n        Number of interfaces in this area is ${o.ifs.filter(e => e.area === ar).length}\n        SPF algorithm executed 3 times`).join('\n') });
function areStr(n) { return areaStr(n) }
sf('show ipv6 protocols', (a, x) => { const C = x.C(), R = v6(x.t, C), out = ['IPv6 Routing Protocol is "connected"', 'IPv6 Routing Protocol is "application"']; const o = R.ospf[x.id]; if (R.rip[x.id]) out.push(`IPv6 Routing Protocol is "rip ${R.rip[x.id].nm}"\n  Interfaces:\n${R.rip[x.id].ifs.map(e => '    ' + longIf(e.name)).join('\n') || '    (없음)'}`);
  if (o) out.push(`IPv6 Routing Protocol is "ospf ${o.proc.pid}"\n  Router ID ${o.rid || '(없음)'}${o.off ? '\n  % 동작 안 함: ' + o.off : ''}\n  Interfaces (Area):\n${(o.ifs || []).map(e => `    ${longIf(e.x.name)} (Area ${areaStr(e.area)})${e.pas ? ' passive' : ''}`).join('\n')}`);
  const g = x.c.bgp?.v6; if (g) out.push(`IPv6 Routing Protocol is "bgp ${x.c.bgp.asn}"\n  IGP synchronization is disabled\n  Neighbor(s):\n${Object.entries(g.nbrs).map(([k, n]) => `    ${U(parse6(k))} remote-as ${n.ras}${n.act ? '' : ' (address-family ipv6 에서 activate 안 됨)'}`).join('\n')}`); return out.join('\n') });
sf('show ipv6 rip [name] [~database]', (a, x) => { const C = x.C(), R = v6(x.t, C), r = R.rip[x.id]; if (!r) return '% RIPng 가 설정되어 있지 않음'; return `RIP process "${r.nm}", port 521, multicast-group FF02::9, pid 1\n     Administrative distance is 120. Maximum paths is 16\n     Updates every 30 seconds, expire after 180\n     Interfaces:\n${r.ifs.map(e => '       ' + longIf(e.name)).join('\n')}\n     Redistribution:\n       None\n\n` + (R.rib[x.id] || []).filter(e => e.src === 'R').map(e => `${U(e.p)}/${e.l}, metric ${e.m}\n    ${e.nhs.map(h => `${U(h.ip)}/${longIf(h.ifn)}, expires in 170 secs`).join('\n    ')}`).join('\n') });
sf('show ipv6 access-list [name]', (a, x) => { const L = x.c.ip6?.acls || {}; const names = a.name ? [a.name] : Object.keys(L); if (!names.length) return '(IPv6 ACL 없음)'; return names.map(n => { const A = L[n]; if (!A) return `% ${n} ACL 이 없음`; return `IPv6 access list ${n}\n` + A.ents.slice().sort((p, q) => p.seq - q.seq).map(e => `    ${aclLine6(e)}${e.hits ? ` (${e.hits} matches)` : ''} sequence ${e.seq}`).join('\n') }).join('\n') });
sf('show ipv6 dhcp pool', (a, x) => { const P2 = x.c.ip6?.pools || {}; if (!Object.keys(P2).length) return '(DHCPv6 풀 없음)'; const bind = x.c.ip6?.dhBind || {}; return Object.entries(P2).map(([n, p]) => `DHCPv6 pool: ${n}\n  Address allocation prefix: ${p.prefix ? U(pfx6(p.prefix).a) + '/' + pfx6(p.prefix).l : '(미설정)'} valid 172800 preferred 86400 (${Object.keys(bind).length} in use, 0 conflicts)\n${p.dns ? `  DNS server: ${U(parse6(p.dns))}\n` : ''}${p.domain ? `  Domain name: ${p.domain}\n` : ''}  Active clients: ${Object.keys(bind).length}`).join('\n') });
sf('show ipv6 dhcp binding', (a, x) => { const b = x.c.ip6?.dhBind || {}; const e = Object.entries(b); if (!e.length) return '(바인딩 없음)'; return e.map(([ad, v], i) => `Client: FE80::${v.mac.replace(/\./g, '').slice(4)}\n  DUID: 0003000100${v.mac.replace(/\./g, '')}\n  Username : unassigned\n  IA NA: IA ID 0x0004000${i + 1}, T1 43200, T2 69120\n    Address: ${U(parse6(ad))}\n            preferred lifetime 86400, valid lifetime 172800\n    (${v.host})`).join('\n') });
sf('show ipv6 dhcp interface', (a, x) => { const C = x.C(), R = v6(x.t, C); return IFA(R, x.id).filter(y => y.v6.dh).map(y => `${longIf(y.name)} is in ${y.v6.dh.mode} mode\n  ${y.v6.dh.mode === 'server' ? 'Using pool: ' + y.v6.dh.pool : y.v6.dh.mode === 'relay' ? 'Relay destinations: ' + (y.v6.dh.relay || []).map(q => U(parse6(q))).join(', ') : 'DHCPv6 client'}`).join('\n') || '(DHCPv6 인터페이스 없음)' });
// BGP
const bgpShowSum = x => { const C = x.C(), R = v6(x.t, C), B = R.bgp, S = B.G?.[x.id], g = x.c.bgp?.v6; if (!g) return '% IPv6 BGP 가 설정되어 있지 않음'; if (!S) return `% BGP IPv6 동작 안 함 — ${!x.c.ip6?.routing ? 'ipv6 unicast-routing 이 꺼져 있음' : 'router-id 를 정할 수 없음 (bgp router-id 지정)'}`;
  const sess = B.sess[x.id] || {}; const nrec = k => (B.adj?.[x.id] || []).filter(c => c.from === k).length;
  return `BGP router identifier ${S.rid}, local AS number ${S.asn}\nBGP table version is ${B.best[x.id].length + 1}, main routing table version ${B.best[x.id].length + 1}\n${B.best[x.id].length} network entries\n\nNeighbor                V           AS MsgRcvd MsgSent   TblVer  InQ OutQ Up/Down  State/PfxRcd\n` + Object.entries(g.nbrs).map(([k, n]) => { const st = sess[k]; const up = st?.up; return `${U(parse6(k)).padEnd(24)}4 ${String(n.ras).padStart(10)} ${up ? '     12      12' : '      0       0'} ${String(B.best[x.id].length + 1).padStart(8)}    0    0 ${up ? '00:05:12' : 'never   '} ${up ? (n.act && st.peerAct ? nrec(k) : '(NoNeg)') : n.shut ? 'Idle (Admin)' : st?.why?.includes('경로가 없음') || st?.why?.includes('주소를 가진') ? 'Idle' : 'Active'}` }).join('\n') + (Object.values(sess).some(s => !s.up || !s.act || !s.peerAct) ? '\n\n% 세션 상태 설명:\n' + Object.entries(sess).map(([k, s]) => s.up ? ((!s.act || !s.peerAct) ? `  ${U(parse6(k))} — 세션은 Established 이지만 IPv6 주소 패밀리에서 ${!s.act ? '이쪽' : '상대'}이 neighbor activate 를 안 해서 경로를 주고받지 않음` : '') : `  ${U(parse6(k))} — ${s.why}`).filter(Boolean).join('\n') : '') };
sf('show bgp ipv6 [~unicast] [~summary] [p]', (a, x) => { if (a.summary) return bgpShowSum(x); const C = x.C(), R = v6(x.t, C), B = R.bgp, S = B.G?.[x.id]; if (!x.c.bgp?.v6) return '% IPv6 BGP 가 설정되어 있지 않음'; if (!S) return bgpShowSum(x);
  const sel = a.p ? pfx6(a.p) : null; const list = (B.best[x.id] || []).filter(c => !sel || (c.p === sel.a && c.l === sel.l)); if (a.p && !list.length) return `% Network not in table`;
  if (a.p) return list.map(c => `BGP routing table entry for ${U(c.p)}/${c.l}, version ${B.best[x.id].length}\nPaths: (1 available, best #1, table default)\n  ${c.path.join(' ') || 'Local'}\n    ${c.nh === 0n ? '::' : U(c.nh)} from ${c.from === 'local' ? '::' : U(parse6(c.from))} (${S.rid})\n      Origin ${c.org === 'i' ? 'IGP' : 'incomplete'}, ${c.lp !== 100 ? 'localpref ' + c.lp + ', ' : 'localpref 100, '}valid, ${c.from === 'local' ? 'sourced' : c.ebgp ? 'external' : 'internal'}, best${c.comm?.length ? '\n      Community: ' + c.comm.join(' ') : ''}${c.med ? '\n      metric ' + c.med : ''}`).join('\n');
  return `BGP table version is ${B.best[x.id].length + 1}, local router ID is ${S.rid}\nStatus codes: s suppressed, * valid, > best, i - internal\nOrigin codes: i - IGP, ? - incomplete\n\n     Network          Next Hop            Metric LocPrf Weight Path\n` + (list.map(c => ` *${c.from === 'local' ? '>' : '>'}${c.ebgp === false && c.from !== 'local' ? 'i' : ' '} ${(U(c.p) + '/' + c.l).padEnd(24)}${(c.nh === 0n ? '::' : U(c.nh)).padEnd(20)}${'0'.padStart(6)} ${String(c.from !== 'local' && !c.ebgp ? c.lp : '').padStart(6)} ${String(c.from === 'local' ? 32768 : 0).padStart(6)} ${c.path.join(' ')}${c.path.length ? ' ' : ''}${c.org === 'i' ? 'i' : '?'}`).join('\n') || '(경로 없음)') });
ov('exec', 'show ipv6 bgp <...>', (a, x) => labCliIOS({ ...x.s, mode: 'exec' }, 'show bgp ipv6 unicast ' + (a.restTk || []).filter(w => !/^unicast$/i.test(w)).join(' ')));
ov('exec', 'show bgp ipv6', (a, x) => bgpShowSum(x));
/* ---- ping · traceroute ---- */
function doPing6(x, ip, srcArg) {
  const pa = parse6(ip); if (pa == null) return '% IPv6 주소 형식 오류'; const [fn, fl] = labFails(x.t), C = x.C(), R = v6(x.t, C); let src = null, scope = null;
  if (srcArg) { const sp = parse6(srcArg); if (sp != null) src = fmt6(sp); else { const n = canonIf(x.c, srcArg); const y = n && IFA(R, x.id).find(q => q.name === n); if (!y) return '% 출발 인터페이스를 찾을 수 없음'; scope = n; const a = y.addrs.find(q => q.kind === 'global' || q.kind === 'ula'); src = a ? fmt6(a.a) : fmt6(y.ll) } }
  if (kind6(pa) === 'll' && !scope) return `% 링크 로컬 주소는 출력 인터페이스가 필요합니다: ping ipv6 ${ip} source <인터페이스>`;
  if (!src) { if (kind6(pa) === 'll') src = null; else { const e = lpm((R.rib[x.id] || []).filter(q => !q.local), pa), y = e && IFA(R, x.id).find(q => q.name === e.nhs[0].ifn); const a = y?.addrs.find(q => q.kind === 'global' || q.kind === 'ula'); src = a ? fmt6(a.a) : devIp6(x.t, x.id) } }
  if (!src) return '% 이 장비에 IPv6 주소가 없습니다';
  const pk = { proto: 'icmp', src, dst: fmt6(pa) }; const r = labPing(x.t, x.id, fmt6(pa), pk, fn, fl, scope ? undefined : undefined);
  const rr = scope ? (() => { const f = trace6(x.t, x.id, fmt6(pa), pk, fn, fl, { scope }); return { ok: f.ok, fwd: f, ret: f.ok ? f : null } })() : r;
  showTrace(x.t, { ok: rr.ok, fwd: rr.fwd, ret: rr.ret });
  return `Type escape sequence to abort.\nSending 5, 100-byte ICMP Echos to ${U(pa)}, timeout is 2 seconds:${srcArg ? `\nPacket sent with a source address of ${U(parse6(src))}` : ''}\n${rr.ok ? '!!!!!' : '.....'}\nSuccess rate is ${rr.ok ? '100 percent (5/5), round-trip min/avg/max = 1/2/4 ms' : '0 percent (0/5)'}${rr.ok ? '' : `\n% 원인: ${rr.fwd.ok ? '응답(돌아오는 길) — ' + rr.ret.why : rr.fwd.why}`}` }
function doTrace6(x, ip) {
  const pa = parse6(ip); if (pa == null) return '% IPv6 주소 형식 오류'; const src = devIp6(x.t, x.id); if (!src) return '% 이 장비에 IPv6 주소가 없습니다'; const [fn, fl] = labFails(x.t), C = x.C(), R = v6(x.t, C);
  const r = labTrace(x.t, x.id, fmt6(pa), { proto: 'icmp', src, dst: fmt6(pa) }, fn, fl); showTrace(x.t, { ok: r.ok, fwd: r, ret: null });
  return `Type escape sequence to abort.\nTracing the route to ${U(pa)}\n\n` + r.steps.slice(1).map((st, i) => { const y = st.inIf && (R.IF[st.dev] || []).find(q => q.name === st.inIf); const a = y?.addrs.find(q => q.kind === 'global' || q.kind === 'ula'); return ` ${String(i + 1).padStart(2)} ${a ? U(a.a) : y ? U(y.ll) : '*'} (${st.name}) ${st.drop ? '!X' : '4 msec'}` }).join('\n') + (r.ok ? '' : `\n  * 중단: ${r.why}`) }
ov('exec', 'ping ipv6 <ip> [~source] [src]', (a, x) => doPing6(x, a.ip, a.src));
ov('exec', 'traceroute ipv6 <ip>', (a, x) => doTrace6(x, a.ip));
const _dpc = doPingCli; doPingCli = function (x, ip, ...r) { return String(ip).includes(':') ? doPing6(x, ip, r[0]) : _dpc(x, ip, ...r) };
const _dtc = doTraceCli; doTraceCli = function (x, ip, ...r) { return String(ip).includes(':') ? doTrace6(x, ip) : _dtc(x, ip, ...r) };
ov('exec', 'clear ipv6 <...>', () => '');

/* ---- config-acl6 / config-dhcp6 : 첫 단어까지 다뤄야 하는 모드는 labCli 앞단에서 처리 ---- */
const _cli = labCliIOS;
labCliIOS = function (s, line) {
  if (s.mode === 'config-acl6') {
    const t = s.labT || T(), c = t.lab.cfg[s.node.id]; let raw = line.trim(); if (!raw || raw.startsWith('!')) return '';
    if (/^(exit|end)$/i.test(raw) || /^do\s/i.test(raw) || raw === '?') return _cli(s, line);
    let tk = raw.split(/\s+/), neg = false; if (tk[0].toLowerCase() === 'no') { neg = true; tk = tk.slice(1) }
    const A = c.ip6.acls[s.ctx.acl6]; if (!A) { s.mode = 'config'; return '% ACL 이 없습니다' }
    if (neg && /^\d+$/.test(tk[0]) && tk.length === 1) { const b = A.ents.length; A.ents = A.ents.filter(e => e.seq !== +tk[0]); labChanged(t); return b === A.ents.length ? '% 해당 순번 없음' : '' }
    const e = parseAce6(tk); if (!e) return `% 형식 오류. 예: permit tcp 2001:db8:1::/64 any eq 80 · deny ipv6 any any · permit icmp any any echo-request · 10 permit udp any any eq 53 · remark 설명`;
    if (neg) { const line2 = aclLine6(e); const b = A.ents.length; A.ents = A.ents.filter(q => aclLine6(q) !== line2); labChanged(t); return b === A.ents.length ? '% 해당 줄 없음' : '' }
    if (e.seq == null) e.seq = (A.ents.reduce((m, q) => Math.max(m, q.seq || 0), 0) || 0) + 10; else if (A.ents.some(q => q.seq === e.seq)) return `% 순번 ${e.seq} 이(가) 이미 있습니다`;
    A.ents.push(e); labChanged(t); return '' }
  return _cli(s, line) };

/* ---- VPCS (PC) ---- */
const _vpcs = vpcsCli;
vpcsCli = function (s, t, c, line) {
  const tk = line.trim().split(/\s+/), w = (tk[0] || '').toLowerCase(), port = Object.entries(c.ports)[0], [fn, fl] = labFails(t);
  const C0 = () => labCompute(t, fn, fl), R0 = () => v6(t, C0());
  const gl = () => { const R = R0(), y = R.IF[s.node.id]?.[0]; return y ? y.addrs.filter(q => q.kind !== 'll') : [] };
  if (w === '?' || w === 'help') return _vpcs(s, t, c, line) + '\nip auto (SLAAC) · ip 2001:db8::10/64 [게이트웨이] · ip dhcp -6 · show ipv6 · clear ipv6 · ping/trace 2001:db8::1';
  if (w === 'ip' && port) { const p = port[1], a1 = (tk[1] || '').toLowerCase();
    if (a1 === 'auto') { const v = V6(p); v.on = true; v.auto = true; v.dh = null; v.addrs = v.addrs.filter(q => !q.static); IP6(c).dgw = ''; labChanged(t); const g = gl().find(q => q.src === 'slaac'); return g ? `GLOBAL SCOPE      : ${fmt6(g.a)}/${g.l}\nROUTER LINK-LAYER : ${R0().IF[s.node.id][0].dgw ? R0().IF[s.node.id][0].dgw.from && R0().cfg[R0().IF[s.node.id][0].dgw.from].host : '-'}` : 'IPv6 자동 구성: 같은 링크에서 라우터 광고(RA)를 받지 못했습니다\n(라우터 인터페이스에 ipv6 address 와 ipv6 unicast-routing 이 있는지, ipv6 nd ra suppress 가 없는지 확인)' }
    if (a1 === 'dhcp' && tk[2] === '-6') { const v = V6(p); v.on = true; v.dh = { mode: 'client' }; labChanged(t); const rec = R0().dh[s.node.id]?.[0]; return rec?.ok ? `DORA IPv6 ${fmt6(rec.addr)}/128  (DHCPv6 서버: ${rec.server})${rec.dns ? '\nDNS : ' + fmt6(parse6(rec.dns)) : ''}` : `DHCPv6 실패: ${rec?.why || '서버 없음'}` }
    if (tk[1] && tk[1].includes(':')) { const pf = pfx6(tk[1].includes('/') ? tk[1] : tk[1] + '/64'); if (!pf) return '사용법: ip 2001:db8:1::10/64 [게이트웨이]'; const k = kind6(pf.ip); if (['unspec', 'loopback', 'mc'].includes(k)) return '쓸 수 없는 주소입니다'; const v = V6(p); v.on = true; v.auto = false; v.dh = null; v.addrs = [{ a: fmt6(pf.ip), l: pf.l, static: true, ts: Date.now() }]; const gw = tk[2] ? parse6(tk[2]) : null; IP6(c).dgw = gw != null ? fmt6(gw) : ''; labChanged(t); const dup = R0().IF[s.node.id][0]?.dup?.length; return `PC ${c.host} : ${fmt6(pf.ip)}/${pf.l}${gw != null ? ' gateway ' + fmt6(gw) : ''}${dup ? '\n중복 주소 감지(DAD 실패): 같은 링크에 같은 주소가 있어 쓰이지 않음' : ''}` } }
  if (w === 'clear' && (tk[1] || '').toLowerCase() === 'ipv6' && port) { port[1].v6 = null; IP6(c).dgw = ''; labChanged(t); return 'IPv6 address, gateway cleared' }
  if (w === 'show' && ['ipv6', 'ipv6all'].includes((tk[1] || '').toLowerCase()) && port) { const R = R0(), y = R.IF[s.node.id]?.[0]; if (!y) return 'IPv6 가 설정되지 않았습니다 (ip auto 또는 ip 2001:db8::10/64)'; const g = y.addrs.filter(q => q.kind !== 'll'), dg = R.rib[s.node.id].find(e => e.l === 0 && !e.local);
    return `NAME               : ${c.host}\nLINK-LOCAL SCOPE   : ${fmt6(y.ll)}/64\nGLOBAL SCOPE       : ${g.map(q => fmt6(q.a) + '/' + q.l + (q.src === 'slaac' ? ' (SLAAC)' : q.src === 'dhcp' ? ' (DHCPv6)' : '')).join(', ') || '(없음)'}\nROUTER LINK-LAYER  : ${dg ? `${fmt6(dg.nhs[0].ip)}${dg.src === 'ND' ? ' (RA)' : ''}` : '(기본 게이트웨이 없음)'}\nMAC                : ${macOf(s.node.id)}\nMTU                : 1500` }
  if ((w === 'ping') && (tk[1] || '').includes(':')) { const ip = tk[1], pa = parse6(ip); if (pa == null) return '사용법: ping 2001:db8::1'; const R = R0(), y = R.IF[s.node.id]?.[0]; const a = y?.addrs.find(q => q.kind === 'global' || q.kind === 'ula'); if (!a) return `host (IPv6 주소 없음) not reachable — ip auto 또는 ip 2001:db8::10/64 로 먼저 설정하세요`;
    const r = labPing(t, s.node.id, fmt6(pa), { proto: 'icmp', src: fmt6(a.a), dst: fmt6(pa) }, fn, fl); showTrace(t, { ok: r.ok, fwd: r.fwd, ret: r.ret });
    return r.ok ? [1, 2, 3, 4, 5].map(i => `${fmt6(pa)} icmp6_seq=${i} ttl=${64 - r.fwd.steps.length + 1} time=${(1 + Math.random() * 3).toFixed(3)} ms`).join('\n') : [1, 2, 3, 4, 5].map(i => `${fmt6(pa)} icmp6_seq=${i} timeout`).join('\n') + `\n(원인: ${r.fwd.ok ? '응답 — ' + r.ret.why : r.fwd.why})` }
  if ((w === 'trace' || w === 'tracert' || w === 'traceroute') && (tk[1] || '').includes(':')) { const x = { t, c, id: s.node.id, s, C: C0 }; return doTrace6(x, tk[1]) }
  return _vpcs(s, t, c, line) };

/* ================= running-config · 프롬프트 · 도움말 ================= */
const ifLines = (c, n, p) => { const v = p.v6; if (!v) return []; const I = [];
  if (v.on && !v.addrs.length && !v.auto && !v.ll && !v.dh && !v.o3) I.push(' ipv6 enable'); else if (v.on && !v.addrs.length && !v.auto && !v.ll && !v.dh) I.push(' ipv6 enable');
  for (const a of v.addrs) I.push(` ipv6 address ${UP(norm6(a.a))}/${a.l}${a.eui ? ' eui-64' : ''}`); if (v.ll) I.push(` ipv6 address ${UP(norm6(v.ll))} link-local`);
  if (v.auto) I.push(` ipv6 address autoconfig${v.autoDef ? ' default' : ''}`); if (v.dh?.mode === 'client') I.push(' ipv6 address dhcp');
  if (v.raSup) I.push(' ipv6 nd ra suppress all'); if (v.m) I.push(' ipv6 nd managed-config-flag'); if (v.o) I.push(' ipv6 nd other-config-flag'); if (v.raLife != null && v.raLife !== 1800) I.push(` ipv6 nd ra lifetime ${v.raLife}`);
  for (const q of v.pfx || []) I.push(` ipv6 nd prefix ${UP(q.p)}${q.noauto ? ' no-autoconfig' : ''}${q.offlink ? ' off-link' : ''}`);
  if (v.ain) I.push(` ipv6 traffic-filter ${v.ain} in`); if (v.aout) I.push(` ipv6 traffic-filter ${v.aout} out`);
  const o = v.o3; if (o) { if (o.area != null) I.push(` ipv6 ospf ${o.pid} area ${o.area}`); if (o.cost) I.push(` ipv6 ospf cost ${o.cost}`); if (o.hello) I.push(` ipv6 ospf hello-interval ${o.hello}`); if (o.dead) I.push(` ipv6 ospf dead-interval ${o.dead}`); if (o.prio != null) I.push(` ipv6 ospf priority ${o.prio}`); if (o.net === 'point-to-point') I.push(' ipv6 ospf network point-to-point') }
  if (v.rip) I.push(` ipv6 rip ${v.rip} enable`);
  if (v.dh?.mode === 'server') I.push(` ipv6 dhcp server ${v.dh.pool}`); if (v.dh?.mode === 'relay') for (const r of v.dh.relay || []) I.push(` ipv6 dhcp relay destination ${UP(norm6(r))}`);
  return I };
const globalLines = (c) => { const G = c.ip6; if (!G) return []; const L = [];
  if (G.routing) L.push('ipv6 unicast-routing'); for (const r of G.routes || []) L.push(`ipv6 route ${UP(r.p)}/${r.l}${r.ifn ? ' ' + longIf(r.ifn) : ''}${r.nh ? ' ' + UP(norm6(r.nh)) : ''}${r.ad && r.ad !== 1 ? ' ' + r.ad : ''}`);
  if (G.o3) { L.push(`ipv6 router ospf ${G.o3.pid}`); if (G.o3.rid) L.push(` router-id ${G.o3.rid}`); if (G.o3.refbw) L.push(` auto-cost reference-bandwidth ${G.o3.refbw}`); for (const [a] of Object.entries(G.o3.stub || {})) L.push(` area ${a} stub`); if (G.o3.passiveDef) { L.push(' passive-interface default'); for (const n of G.o3.nopas || []) L.push(` no passive-interface ${longIf(n)}`) } for (const n of G.o3.passive || []) L.push(` passive-interface ${longIf(n)}`); for (const r of G.o3.redist || []) L.push(` redistribute ${r.from}${r.pid ? ' ' + r.pid : ''}${r.m !== 20 ? ' metric ' + r.m : ''}${r.t === 1 ? ' metric-type 1' : ''}${r.rm ? ' route-map ' + r.rm : ''}`); if (G.o3.dio) L.push(` default-information originate${G.o3.dio === 'always' ? ' always' : ''}`); L.push('!') }
  if (G.rip) { L.push(`ipv6 router rip ${G.rip.name}`); for (const r0 of G.rip.redist || []) { const r = typeof r0 === 'string' ? { from: r0 } : r0; L.push(` redistribute ${r.from}${r.pid ? ' ' + r.pid : ''}${r.rm ? ' route-map ' + r.rm : ''}`) } L.push('!') }
  for (const [n, A] of Object.entries(G.acls || {})) { L.push(`ipv6 access-list ${n}`); for (const e of A.ents.slice().sort((p, q) => p.seq - q.seq)) L.push(` ${e.remark ? 'remark ' + e.remark : 'sequence ' + e.seq + ' ' + aclLine6(e)}`); L.push('!') }
  for (const [n, p] of Object.entries(G.pools || {})) { L.push(`ipv6 dhcp pool ${n}`); if (p.prefix) L.push(` address prefix ${UP(p.prefix)}`); if (p.dns) L.push(` dns-server ${UP(norm6(p.dns))}`); if (p.domain) L.push(` domain-name ${p.domain}`); L.push('!') }
  return L };
const bgpPost = (txt, c) => { const g = c.bgp?.v6; if (!g || (!Object.keys(g.nbrs).length && !g.nets.length && !g.redist.length && !g.aggr.length)) return txt; const L = txt.split('\n'), i = L.findIndex(l => /^router bgp /.test(l)); if (i < 0) return txt; let j = i + 1; while (j < L.length && /^( |!$)/.test(L[j]) && L[j] !== '!') j++;
  const add = []; for (const [k, n] of Object.entries(g.nbrs)) { add.push(` neighbor ${UP(norm6(k))} remote-as ${n.ras}`); if (n.us) add.push(` neighbor ${UP(norm6(k))} update-source ${longIf(n.us)}`); if (n.multihop) add.push(` neighbor ${UP(norm6(k))} ebgp-multihop 2`); if (n.pw) add.push(` neighbor ${UP(norm6(k))} password ${n.pw}`); if (n.shut) add.push(` neighbor ${UP(norm6(k))} shutdown`) }
  add.push(' !', ' address-family ipv6'); for (const [k, n] of Object.entries(g.nbrs)) { if (n.act) add.push(`  neighbor ${UP(norm6(k))} activate`); if (n.nhs) add.push(`  neighbor ${UP(norm6(k))} next-hop-self`); if (n.rrc) add.push(`  neighbor ${UP(norm6(k))} route-reflector-client`) }
  for (const n of g.nets) add.push(`  network ${UP(n.p)}/${n.l}`); for (const r of g.redist) add.push(`  redistribute ${r.from}${r.pid ? ' ' + r.pid : ''}${r.rm ? ' route-map ' + r.rm : ''}`); for (const a of g.aggr) add.push(`  aggregate-address ${UP(a.p)}/${a.l}${a.sum ? ' summary-only' : ''}`); add.push(' exit-address-family'); L.splice(j, 0, ...add); return L.join('\n') };
window.protoCfgHooks.push({ ifLines, global: globalLines, post: bgpPost });
const _prompt = labPromptIOS;
labPromptIOS = function (s) { const m = { 'config-rtr-ospf6': '(config-rtr)#', 'config-rtr-rip6': '(config-rtr)#', 'config-acl6': '(config-ipv6-acl)#', 'config-dhcp6': '(config-dhcpv6)#' }[s.mode]; if (!m) return _prompt(s); const t = s.labT, c = t?.lab?.cfg[s.node.id]; return (c?.host || s.node.name) + m };
const _help = helpFor;
helpFor = function (mode) { const h = _help(mode); const add = {
  exec: '\n[IPv6] show ipv6 interface [brief] · show ipv6 route [connected|static|ospf|rip|bgp|주소] · show ipv6 neighbors · show ipv6 routers · show ipv6 ospf [neighbor|interface [brief]|database] · show ipv6 rip · show bgp ipv6 unicast [summary] · show ipv6 access-list · show ipv6 dhcp pool|binding|interface · show ipv6 protocols · ping ipv6 X [source IF] · traceroute ipv6 X',
  config: '\n[IPv6] ipv6 unicast-routing · ipv6 route P/L 다음홉|IF [IF|다음홉] [AD] · ipv6 router ospf N · ipv6 router rip NAME · ipv6 access-list NAME · ipv6 dhcp pool NAME · router bgp → address-family ipv6 → neighbor X activate · network P/L',
  'config-if': '\n[IPv6] ipv6 enable · ipv6 address X/L [eui-64] | X link-local | autoconfig [default] | dhcp · ipv6 nd ra suppress | managed-config-flag | other-config-flag | prefix P/L | ra lifetime N · ipv6 ospf N area A | cost | hello-interval | dead-interval | priority | network point-to-point · ipv6 rip NAME enable · ipv6 traffic-filter NAME in|out · ipv6 dhcp server POOL | relay destination X',
  'config-rtr-ospf6': 'router-id A.B.C.D · passive-interface IF|default · area N stub · redistribute static|connected|rip NAME [metric N] [metric-type 1|2] · default-information originate [always] · auto-cost reference-bandwidth N · exit',
  'config-rtr-rip6': 'redistribute static|connected · exit', 'config-acl6': 'permit|deny ipv6|icmp|tcp|udp <출발> [포트] <도착> [포트|icmp종류] [established] · [순번] · remark 설명 · no 순번 · exit', 'config-dhcp6': 'address prefix P/L · dns-server X · domain-name N · exit' }[mode]; return h + (add || '') };
SPECS['config-if'] = SPECS['config-if'].filter(s => !/^=?ipv6 <...>$/.test(s[0]));   // 예전의 'ipv6 <...>' 무시 규칙을 빼야 전역 명령(ipv6 route …)이 아래 모드에서 통과함
SPECS['config-subif'] = SPECS['config-if'];
})();
