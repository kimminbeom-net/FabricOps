/* FabricOps · 랩 엔진 확장 3 — 타이머 · BFD · 수렴 시간
   타이머 설정: OSPF hello/dead(서로 다르면 인접 안 됨) · SPF throttle · IS-IS hello/multiplier · EIGRP hold · BGP keepalive/hold(작은 값으로 협상)
   · BFD(양쪽 다 켜야 세션) · HSRP hello/hold · VRRP advertise · STP hello/forward-delay/max-age(루트 값 사용) · LACP rate · carrier-delay
   수렴 시간: 장애를 넣으면 흐름마다 "장애 → 감지 → 전파 → 재계산 → 새 경로" 시간을 계산하고 타임라인으로 보여 줌
   (직접 연결 링크 다운은 즉시 감지, 스위치 너머 장애는 프로토콜 dead/hold 타이머나 BFD 로 감지, L2 는 STP/RSTP, 게이트웨이는 HSRP/VRRP) */
'use strict';
(() => {
const SIF = window.PROTO_SIF;
const ov = (mode, spec, fn) => { SPECS[mode] = (SPECS[mode] || []).filter(s => s[0] !== spec); SPECS[mode].unshift([spec, fn]) };
const P = x => ifObj(x.c, x.s);
const TM = p => p.tm || (p.tm = {});
const ms = (tk, i) => { const m = /^msec$/i.test(tk[i]); return m ? +tk[i + 1] / 1000 : +tk[i] };   // [msec] N → 초
const fmtS = s => s === Infinity ? '∞' : s >= 1 ? (+s.toFixed(2)) + 's' : Math.round(s * 1000) + 'ms';
window.PROTO_FMTS = fmtS;

/* ---------------- 기본값 ---------------- */
const D = { ohello: 10, odead: 40, ihello: 10, imult: 3, ehold: 15, bka: 60, bhold: 180, hhello: 3, hhold: 10, vadv: 1, stpHello: 2, stpFwd: 15, stpAge: 20, spf: 0.05, carrier: 0.01 };
window.PROTO_TIMERS = D;
const ospfT = x => { if (x?.v6?.o3 && x.addrs) { const o = x.v6.o3, h = o.hello ?? 10; return { h, d: o.dead ?? h * 4 } } const t = x?.ref?.tm || {}; const h = t.ohello ?? (x?.tun ? 10 : D.ohello); return { h, d: t.odead ?? h * 4 } };
window.ospfTmMismatch = (x, y) => { const a = ospfT(x), b = ospfT(y); return a.h !== b.h || a.d !== b.d };
const bfdOf = (c, x, client) => { const b = x?.ref?.tm?.bfd; if (!b) return null; const on = client === 'ospf' ? (c.ospf && (x.ref.tm.ospfBfd || c.ospf.bfdAll)) : client === 'isis' ? (c.isis && (x.ref.tm.isisBfd || c.isis.bfdAll)) : client === 'bgp' ? Object.values(c.bgp?.nbrs || {}).some(n => n.bfd) : client === 'hsrp' ? (x.ref.tm.hsrpBfd && x.ref.hsrp) : false; return on ? b : null };
// 양쪽 다 BFD 를 켜야 세션이 올라옴 → 감지 시간 = 큰 쪽 간격 × 상대 multiplier
function bfdDetect(C, a, xa, b, xb, client) {
  if (!xa || !xb) return null; const ba = bfdOf(C.cfg[a], xa, client), bb = bfdOf(C.cfg[b], xb, client); if (!ba || !bb) return null;
  return Math.max(ba.int, bb.rx) * (bb.mult || 3) / 1000
}
window.bfdDetect = bfdDetect;

/* ---------------- CLI: 타이머 설정 ---------------- */
ov('config-if', 'ip ospf hello-interval <n>', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; const t = TM(p); if (x.neg) delete t.ohello; else t.ohello = Math.max(1, +a.n); x.ch() });
ov('config-if', 'ip ospf dead-interval <n>', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; const t = TM(p); if (x.neg) delete t.odead; else t.odead = Math.max(1, +a.n); x.ch() });
ov('config-if', 'ip ospf dead-interval minimal hello-multiplier <m>', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; const t = TM(p); if (x.neg) { delete t.odead; delete t.ohello } else { t.odead = 1; t.ohello = 1 / Math.max(3, +a.m) } x.ch() });
ov('config-if', 'ip ospf bfd', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; TM(p).ospfBfd = !x.neg; x.ch() });
ov('config-if', 'bfd interval <i> min_rx <r> multiplier <m>', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; const t = TM(p); if (x.neg) delete t.bfd; else t.bfd = { int: Math.max(15, +a.i), rx: Math.max(15, +a.r), mult: Math.max(1, +a.m) }; x.ch() });
ov('config-if', 'isis hello-interval <n> <...>', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; const t = TM(p); if (x.neg) delete t.ihello; else t.ihello = /^minimal$/i.test(a.n) ? 1 / (t.imult || 3) : Math.max(1, +a.n); x.ch() });
ov('config-if', 'isis hello-multiplier <n> <...>', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; const t = TM(p); if (x.neg) delete t.imult; else t.imult = Math.max(3, +a.n); x.ch() });
ov('config-if', 'isis bfd', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; TM(p).isisBfd = !x.neg; x.ch() });
ov('config-if', 'ip hold-time eigrp <as> <n>', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; const t = TM(p); if (x.neg) delete t.ehold; else t.ehold = Math.max(1, +a.n); x.ch() });
ov('config-if', 'ip hello-interval eigrp <as> <n>', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; const t = TM(p); if (x.neg) delete t.ehello; else t.ehello = +a.n; x.ch() });
ov('config-if', 'carrier-delay <...>', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; const t = TM(p); if (x.neg) delete t.carrier; else t.carrier = ms(a.restTk, 0) || 0; x.ch() });
ov('config-if', 'lacp rate {r:fast|normal}', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; TM(p).lacpFast = !x.neg && a.r === 'fast'; x.ch() });
ov('config-if', 'standby <g> timers <...>', (a, x) => { const p = P(x); if (!p?.hsrp) return '% 먼저 standby G ip 를 설정하세요'; const tk = a.restTk; if (x.neg) { delete p.hsrp.timers; x.ch(); return '' } const h = ms(tk, 0), j = /^msec$/i.test(tk[0]) ? 2 : 1, hd = ms(tk, j); if (!(h > 0 && hd > h)) return '% hold time 은 hello 보다 커야 합니다 (예: standby 1 timers 1 3 · standby 1 timers msec 250 msec 750)'; p.hsrp.timers = { hello: h, hold: hd }; x.ch() });
ov('config-if', 'standby <g> bfd', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; TM(p).hsrpBfd = !x.neg; x.ch() });
ov('config-if', 'vrrp <g> timers advertise <...>', (a, x) => { const p = P(x); if (!p?.vrrp) return '% 먼저 vrrp G ip 를 설정하세요'; if (x.neg) { delete p.vrrp.adv; x.ch(); return '' } p.vrrp.adv = ms(a.restTk, 0); x.ch() });
for (const [k, f] of [['hello-time', 'hello'], ['forward-time', 'fwd'], ['max-age', 'age']]) ov('config', `spanning-tree vlan <v> ${k} <n>`, (a, x) => { x.c.stpt = x.c.stpt || {}; for (const v of vlist(a.v)) { const o = x.c.stpt[v] = x.c.stpt[v] || {}; if (x.neg) delete o[f]; else o[f] = +a.n } x.ch() });
ov('config-router', 'timers throttle spf <a> <b> <c>', (a, x) => { const R = routerObj(x.c, x.s); if (!R) return '% 라우팅 프로세스 안에서 쓰는 명령입니다'; if (x.neg) delete R.spf; else R.spf = { start: +a.a / 1000, hold: +a.b / 1000, max: +a.c / 1000 }; x.ch() });
ov('config-router', 'bfd all-interfaces', (a, x) => { const R = routerObj(x.c, x.s); if (!R) return '% 라우팅 프로세스 안에서 쓰는 명령입니다'; R.bfdAll = !x.neg; x.ch() });
ov('config-router', 'timers bgp <ka> <hold> <...>', (a, x) => { const g = x.c.bgp; if (!g) return '% router bgp 안에서 쓰는 명령입니다'; if (x.neg) delete g.timers; else { if (+a.hold && +a.hold < 3) return '% hold time 은 0 또는 3 이상'; g.timers = { ka: +a.ka, hold: +a.hold } } x.ch() });
ov('config-router', 'neighbor <ip> timers <ka> <hold> <...>', (a, x) => { const nb = routerObj(x.c, x.s)?.nbrs?.[a.ip]; if (!nb) return '% 먼저 neighbor remote-as 를 설정하세요'; if (x.neg) delete nb.timers; else nb.timers = { ka: +a.ka, hold: +a.hold }; x.ch() });
ov('config-router', 'neighbor <ip> fall-over bfd <...>', (a, x) => { const nb = routerObj(x.c, x.s)?.nbrs?.[a.ip]; if (!nb) return '% 먼저 neighbor remote-as 를 설정하세요'; nb.bfd = !x.neg; x.ch() });
ov('config-router', 'neighbor <ip> advertisement-interval <n>', (a, x) => { const nb = routerObj(x.c, x.s)?.nbrs?.[a.ip]; if (!nb) return '% 먼저 neighbor remote-as 를 설정하세요'; if (x.neg) delete nb.mrai; else nb.mrai = +a.n; x.ch() });
SPECS['config-router-isis'].unshift(['spf-interval <...>', (a, x) => { const t = a.restTk.map(Number).filter(n => !isNaN(n)); if (x.neg) delete x.c.isis.spf; else x.c.isis.spf = { max: t[0] || 10, start: (t[1] ?? 50) / 1000 }; x.ch() }], ['bfd all-interfaces', (a, x) => { x.c.isis.bfdAll = !x.neg; x.ch() }]);

/* ---------------- 타이머 값 구하기 ---------------- */
const ifx = (C, id, ifn) => (C.IF[id] || []).find(y => y.name === ifn);
const peerX = (C, a, xa, b) => (C.IF[b] || []).find(y => y.up && y.dom === xa?.dom && xa && inPfx(y.ip, xa.ip, xa.len));
function bgpHold(C, a, b) {
  const A = C.cfg[a].bgp, B = C.cfg[b]?.bgp; if (!A || !B) return D.bhold;
  const nbA = Object.entries(A.nbrs || {}).find(([ip]) => (C.owner[ip] || []).some(o => o.id === b))?.[1], nbB = Object.entries(B.nbrs || {}).find(([ip]) => (C.owner[ip] || []).some(o => o.id === a))?.[1];
  const h1 = nbA?.timers?.hold ?? A.timers?.hold ?? D.bhold, h2 = nbB?.timers?.hold ?? B.timers?.hold ?? D.bhold;
  return { hold: Math.min(h1, h2), bfd: !!(nbA?.bfd && nbB?.bfd), ebgp: A.asn !== B.asn, mrai: nbA?.mrai ?? (A.asn !== B.asn ? 30 : 0) }
}
function stpTimers(C, dev, dom) { const d = C.D.stp?.doms?.[dom]; const root = d ? (d.B[dev] ? d.R.roots[d.R.f(dev)] : null) || Object.values(d.R.roots)[0] : null; const v = root?.vlan ?? 1; const t = (root && C.cfg[root.id].stpt?.[v]) || {}; return { hello: t.hello ?? D.stpHello, fwd: t.fwd ?? D.stpFwd, age: t.age ?? D.stpAge, mode: root ? root.mode : 'pvst' } }
window.stpTimers = stpTimers;

/* ---------------- 수렴 분석 ---------------- */
function hops(C, tr) {   // L3 홉마다 지나는 L2 링크
  const st = tr.steps.filter(s => !s.sub), out = [];
  for (let i = 0; i < st.length - 1; i++) { const a = st[i].dev, b = st[i + 1].dev, x = ifx(C, a, st[i].out); const ls = x ? (C.l2path(x.dom, a, b) || []).filter(q => typeof q === 'number') : []; out.push({ a, b, out: st[i].out, x, ls, src: st[i].route || '' }) }
  return out
}
const routeSrc = r => { const m = String(r).match(/^(O E2|O|D EX|D|R|B|S\*|S|i L1|i L2|C)\b/); return m ? m[1] : '' };
function analyze(t, C0, C1, tr0, tr1, failN, failL, dir) {
  const H = hops(C0, tr0), TL = [];
  // 기준 경로에서 처음 장애가 걸린 홉
  let k = -1, hit = null;
  for (let i = 0; i < H.length; i++) { const h = H[i]; const mids = new Set(); for (const l of h.ls) { mids.add(t.links[l].a); mids.add(t.links[l].b) } mids.delete(h.a); mids.delete(h.b);
    const fl = h.ls.find(l => failL.has(l)), fm = [...mids].find(n => failN.has(n)), fb = failN.has(h.b);
    if (fl != null || fm || fb) { k = i; hit = { link: fl, mid: fm, node: fb ? h.b : null, adj: !fm && ((fl != null && h.ls[0] === fl) || (h.ls.length === 1 && fb)) || (h.ls.length === 0 && fb) }; break } }
  if (k < 0) return { t: 0, why: '경로에 장애 없음 — 영향 없음', tl: [] };
  if (!tr1.ok) return { t: Infinity, why: `대체 경로 없음 — ${tr1.why}`, tl: [{ t: 0, x: '장애 발생' }, { t: Infinity, x: '복구될 때까지 끊김' }] };
  const h = H[k], F = h.a, cF = C0.cfg[F], what = hit.node ? `${C0.cfg[hit.node].host} 다운` : hit.mid ? `${C0.cfg[hit.mid].host}(중간 스위치) 다운` : `링크 ${C0.cfg[t.links[hit.link].a]?.host}–${C0.cfg[t.links[hit.link].b]?.host} 다운`;
  TL.push({ t: 0, x: what });
  const S1 = tr1.steps.filter(s => !s.sub), S0 = tr0.steps.filter(s => !s.sub);
  const sameL3 = S0.length === S1.length && S0.every((s, i) => s.dev === S1[i].dev && (s.out || '') === (S1[i].out || ''));
  let tt = 0, why = '';
  if (sameL3) {   // L3 경로 그대로 → L2 에서만 바뀜 (LACP 멤버 · STP)
    const l = hit.link != null ? t.links[hit.link] : null; const pa = l && portOf(t, l.a, l.id);
    if (pa?.p.chg) { const fast = TM(C0.cfg[l.a].pos[pa.p.chg.n] || {}).lacpFast; tt = 0.1; why = `EtherChannel 멤버 장애 — 남은 멤버로 즉시 분산 (LACP rate ${fast ? 'fast 1s' : 'normal 30s'} 는 링크가 살아 있는데 상대가 멈춘 경우에만 영향)`; TL.push({ t: tt, x: '남은 멤버로 해시 재분배' }) }
    else { const st = stpTimers(C0, F, h.x?.dom || (C0.IF[F] || [])[0]?.dom); const rapid = st.mode === 'rapid-pvst' || st.mode === 'mst';
      // 장애로 루트 포트를 잃은 스위치에게 대체(Altn) 포트가 있으면 30초, 없으면 다른 스위치의 막힌 포트가 max-age 를 기다려야 해서 50초
      let direct = true; const li = hit.link; const pr = li != null ? (C0.D.linkDom[li] || [])[0] : null; const dm = pr && C0.D.stp?.doms?.[C0.D.f(pr[0])];
      if (dm) { const e = dm.edges.find(q => q.links.includes(li)); if (e) { const s0 = dm.R.roles[e.key + '|0']?.role === 'Root' ? 0 : dm.R.roles[e.key + '|1']?.role === 'Root' ? 1 : -1;
        if (s0 >= 0) { const loser = s0 ? e.b : e.a; direct = dm.edges.some(q => [0, 1].some(sd => dm.side(q, sd).id === loser && dm.R.roles[q.key + '|' + sd]?.role === 'Altn')) } } }
      else if (hit.mid) direct = true;
      if (rapid) { tt = direct ? 0.05 : 0.5; why = `RSTP — 대체(Alternate) 포트가 바로 forwarding (proposal/agreement)`; TL.push({ t: 0.01, x: '링크 다운 감지 (스위치 포트)' }, { t: tt, x: '대체 포트 → 루트 포트, 즉시 FWD' }) }
      else { tt = direct ? 2 * st.fwd : st.age + 2 * st.fwd; why = `PVST(802.1D) — ${direct ? `막혀 있던 포트가 listening ${st.fwd}s + learning ${st.fwd}s` : `max-age ${st.age}s 동안 BPDU 를 기다린 뒤 listening/learning ${2 * st.fwd}s`} (rapid-pvst 로 바꾸면 1초 이내)`;
        if (!direct) TL.push({ t: st.age, x: `max-age ${st.age}s 만료 (상위 BPDU 끊김 인지)` }); TL.push({ t: tt - st.fwd, x: 'listening → learning' }, { t: tt, x: '대체 포트 forwarding — 통신 재개' }) } }
    return { t: tt, why, tl: TL }
  }
  // 게이트웨이(HSRP/VRRP) 전환
  if (C0.cfg[F].kind === 'host' && C0._v6R && window.PROTO6?.hostConv6) { const r6 = window.PROTO6.hostConv6(C0, F, TL); if (r6) return r6 }
  if (C0.cfg[F].kind === 'host') {
    const gw = C0.cfg[F].dgw, F0 = window.fhrpState(C0), g = F0.G.find(q => q.vip === gw);
    if (g) { const o = g.stb?.x?.ref?.[g.proto] || g.act?.x?.ref?.[g.proto] || {};
      const bfd = g.proto === 'hsrp' && g.stb && g.act && bfdDetect(C0, g.act.id, g.act.x, g.stb.id, g.stb.x, 'hsrp');
      const hold = bfd || (g.proto === 'hsrp' ? (g.act?.o?.timers?.hold ?? o.timers?.hold ?? D.hhold) : 3 * (o.adv ?? D.vadv) + (256 - (g.stb?.pri ?? 100)) / 256 * (o.adv ?? D.vadv));
      tt = hold + 0.05; why = `${g.proto.toUpperCase()} — ${bfd ? 'BFD 로' : g.proto === 'hsrp' ? `hold ${fmtS(hold)} 동안 hello 가 없으면` : `master down interval(3×advertise+skew) ${fmtS(hold)} 뒤`} Standby 가 Active 로 전환`;
      TL.push({ t: hold, x: `${g.proto === 'hsrp' ? 'HSRP hold' : 'VRRP master down'} 만료${bfd ? ' (BFD)' : ''}` }, { t: tt, x: `${C0.cfg[g.stb?.id]?.host || '대기 라우터'} Active · gratuitous ARP` });
      return { t: tt, why, tl: TL } }
    return { t: Infinity, why: 'PC 의 기본 게이트웨이가 죽음 — 게이트웨이 이중화(HSRP/VRRP) 없음', tl: TL }
  }
  // 라우터: 감지
  let det, dwhy; const src = routeSrc(h.src), xb = h.x && peerX(C0, F, h.x, h.b);
  if (hit.adj) { det = h.x?.ref?.tm?.carrier ?? D.carrier; dwhy = `${cF.host} ${SIF(h.out)} 링크 다운 즉시 감지 (carrier-delay ${fmtS(det)})` }
  else if (src === 'O' || src === 'O E2') { const b = bfdDetect(C0, F, h.x, h.b, xb, 'ospf'); det = b || ospfT(h.x).d; dwhy = b ? `BFD 로 ${fmtS(b)} 만에 감지` : `스위치 너머 장애라 링크는 살아 있음 → OSPF dead ${fmtS(det)} 만료로 감지 (BFD 를 켜면 수백 ms)` }
  else if (src.startsWith('i')) { const b = bfdDetect(C0, F, h.x, h.b, xb, 'isis'); const tm = h.x?.ref?.tm || {}; det = b || (tm.ihello ?? D.ihello) * (tm.imult ?? D.imult); dwhy = b ? `BFD ${fmtS(b)}` : `IS-IS hold ${fmtS(det)} (hello×multiplier) 만료로 감지` }
  else if (src.startsWith('D')) { det = h.x?.ref?.tm?.ehold ?? D.ehold; dwhy = `EIGRP hold ${fmtS(det)} 만료로 감지` }
  else if (src === 'R') { det = 180; dwhy = 'RIP invalid 180s 만료 + holddown 동안 다른 경로를 안 받음 (RIP 는 수렴이 매우 느림)'; det = 180 }
  else if (src === 'B') { const g = bgpHold(C0, F, h.b); det = g.bfd ? (bfdDetect(C0, F, h.x, h.b, xb, 'bgp') || 0.3) : g.hold || Infinity; dwhy = g.bfd ? 'BGP fall-over bfd 로 감지' : g.hold ? `BGP hold ${g.hold}s 만료로 감지 (keepalive 끊김)` : 'BGP hold 0 — keepalive 를 안 보내 감지 못함' }
  else if (src.startsWith('S')) { return { t: Infinity, why: `정적 경로 — 다음 홉이 스위치 너머라 장애를 감지하지 못하고 계속 보냄 (블랙홀). ip sla + track 또는 동적 라우팅 필요`, tl: TL } }
  else { det = 1; dwhy = '감지' }
  TL.push({ t: det, x: dwhy });
  // 전파 + 재계산
  const S1i = S1.findIndex((s, i) => !S0[i] || s.dev !== S0[i].dev || (s.out || '') !== (S0[i].out || '')); const Dv = S1[Math.max(0, S1i)]?.dev || F;
  const r0 = routeSrc(S0[Math.max(0, S1i)]?.route || ''), r1 = routeSrc(S1[Math.max(0, S1i)]?.route || '');
  let react = 0.1, rwhy = '';
  const P0 = r1.startsWith('O') ? (C1.cfg[Dv].ospf?.spf) : r1.startsWith('i') ? C1.cfg[Dv].isis?.spf : null;
  if (r1.startsWith('O') || r1.startsWith('i')) { const spf = P0?.start ?? D.spf; const flood = Dv === F ? 0 : 0.02 * Math.max(1, Math.abs(S0.findIndex(s => s.dev === F) - S0.findIndex(s => s.dev === Dv))); react = flood + spf + 0.05; rwhy = `${Dv === F ? '' : `LSP/LSA 전파 ${fmtS(flood)} → `}${C1.cfg[Dv].host} SPF 대기 ${fmtS(spf)} + RIB/FIB 갱신`; }
  else if (r1.startsWith('D')) { const fs = S0[Math.max(0, S1i)] && /ECMP|feasible/.test(S0[Math.max(0, S1i)].route); react = fs ? 0.02 : 1; rwhy = fs ? 'EIGRP feasible successor 로 바로 전환' : 'EIGRP DUAL 질의(query)/응답 후 새 후계자'; }
  else if (r1 === 'B') { const g = bgpHold(C0, Dv, S1[S1i + 1]?.dev || F); react = 0.1 + (Dv !== F && g.ebgp ? g.mrai : 0); rwhy = `BGP 최적 경로 재선택${Dv !== F && g.ebgp && g.mrai ? ` + eBGP 광고 간격(MRAI) ${g.mrai}s` : ''}`; }
  else if (r1.startsWith('S')) { react = 0.01; rwhy = '떠 있던(floating) 정적 경로로 전환' }
  else if (r1 === 'C') { react = 0.01; rwhy = '연결망으로 전환' }
  if (r0 === r1 && /ECMP/.test(S0[Math.max(0, S1i)]?.route || '')) { react = 0.01; rwhy = 'ECMP 남은 경로만 사용 (재계산 거의 없음)' }
  tt = det + react; TL.push({ t: tt, x: `${rwhy} → 새 경로로 통신 재개` });
  return { t: tt, why: `${dwhy} · ${rwhy}`, tl: TL }
}
function convergence(t, f, r0, r1, failN, failL) {
  let C0 = labCompute(t, new Set(), new Set()), C1 = labCompute(t, failN, failL);
  if (!r0?.ok) return null; if (r0.fwd?.v6 && window.PROTO6?.v6C) { C0 = window.PROTO6.v6C(t, C0); C1 = window.PROTO6.v6C(t, C1) }
  const fw = analyze(t, C0, C1, r0.fwd, r1.fwd, failN, failL, 'fwd');
  const rt = r0.ret && r1.fwd.ok ? analyze(t, C0, C1, r0.ret, r1.ret || { ok: false, why: '응답 경로 없음' }, failN, failL, 'ret') : { t: 0, tl: [] };
  const w = fw.t >= rt.t ? { ...fw, side: '가는 길' } : { ...rt, side: '돌아오는 길' };
  return { t: Math.max(fw.t, rt.t), why: w.why, side: w.side, tl: w.tl, fwd: fw, ret: rt }
}
const _sim = labSimulate;
labSimulate = function (t, flows, failN, failL) {
  const out = _sim(t, flows, failN, failL);
  if (!failN.size && !failL.size) return out;
  for (const f of flows) { const v6 = !!out.res[f.id]?.v6; const s = v6 ? devIp6(t, f.src) : devIp(t, f.src), d = v6 ? (f.dstIp && String(f.dstIp).includes(':') ? f.dstIp : devIp6(t, f.dst)) : (f.dstIp || devIp(t, f.dst)); if (!s || !d) continue;
    const pk = { proto: f.proto || 'tcp', src: s, dst: d, port: f.port || 80 };
    const r0 = labPing(t, f.src, d, pk, new Set(), new Set()); const r1 = labPing(t, f.src, d, pk, failN, failL);
    const cv = convergence(t, f, r0, r1, failN, failL); if (!cv) continue; const R = out.res[f.id] || (out.res[f.id] = {});
    R.conv = { ...cv, text: cv.t === 0 ? '영향 없음' : cv.t === Infinity ? '복구 안 됨' : `수렴 ${fmtS(cv.t)}` } }
  return out
};
window.labConvergence = convergence;

/* ---------------- show ---------------- */
ov('exec', 'show ip ospf interface [ifn]', (a, x) => { const C = x.C(); if (!x.c.ospf && !Object.keys(x.c.ospfv || {}).length) return '% OSPF not enabled'; const want = a.ifn ? (resolveIf(x.c, a.ifn) || {}) : null;
  const xs = (C.IF[x.id] || []).filter(y => y.up && (protoOn('ospf', x.c, y) || Object.values(x.c.ospfv || {}).some(P0 => protoOn('ospf', null, y, P0))) && (!want || y.name.toLowerCase().includes(String(want.name || '').toLowerCase())));
  return xs.map(y => { const T0 = ospfT(y), nb = []; for (const [o, ys] of Object.entries(C.IF)) if (o !== x.id) for (const z of ys) if (z.up && z.dom === y.dom && inPfx(z.ip, y.ip, y.len) && C.cfg[o].ospf) { const T1 = ospfT(z); if (T1.h !== T0.h || T1.d !== T0.d) nb.push(`  !! ${C.cfg[o].host} ${z.ip}: Hello/Dead ${T1.h}/${T1.d} ≠ ${T0.h}/${T0.d} → 인접 안 됨 (타이머가 같아야 함)`) }
    const b = bfdOf(x.c, y, 'ospf');
    return `${y.name} is up, line protocol is up\n  Internet Address ${y.ip}/${y.len}, Area ${y.ref.ospfArea ?? 0}\n  Process ID ${x.c.ospf?.pid || 1}, Router ID ${x.c.ospf?.rid || devIp(x.t, x.id)}, Network Type ${y.loop ? 'LOOPBACK' : 'BROADCAST'}, Cost: ${ifCostOf(x.t, x.id, y, 'ospf')}\n  Timer intervals configured, Hello ${T0.h < 1 ? Math.round(T0.h * 1000) + 'ms' : T0.h}, Dead ${T0.d}, Wait ${T0.d}, Retransmit 5${b ? `\n  BFD enabled (${b.int}ms × ${b.mult})` : ''}${nb.length ? '\n' + nb.join('\n') : ''}` }).join('\n') || '(OSPF 인터페이스 없음)' });
ov('exec', 'show bfd neighbors [~details]', (a, x) => { const C = x.C(), rows = [];
  for (const y of C.IF[x.id] || []) { if (!y.up || !y.ref.tm?.bfd) continue; for (const [o, ys] of Object.entries(C.IF)) if (o !== x.id) for (const z of ys) if (z.up && z.dom === y.dom && inPfx(z.ip, y.ip, y.len)) {
    const cl = ['ospf', 'isis', 'bgp', 'hsrp'].filter(k => bfdOf(x.c, y, k) && bfdOf(C.cfg[o], z, k)); const up = !!z.ref.tm?.bfd && cl.length;
    rows.push(`${z.ip.padEnd(16)}${('4097/' + (4096 + (hash(o) % 900))).padEnd(14)}${(up ? 'Up' : 'Down').padEnd(8)}${(up ? 'Up' : 'Down').padEnd(8)}${SIF(y.name)}${up ? `   (${cl.join(',')}, 감지 ${fmtS(bfdDetect(C, x.id, y, o, z, cl[0]))})` : `   ← ${z.ref.tm?.bfd ? '같은 클라이언트(ospf bfd 등)를 양쪽에 켜야 함' : `${C.cfg[o].host} 에 bfd interval 없음`}`}`) } }
  return 'IPv4 Sessions\nNeighAddr       LD/RD         RH/RS   State   Int\n' + (rows.join('\n') || '(BFD 세션 없음 — interface 에 bfd interval 50 min_rx 50 multiplier 3)') });
ov('exec', 'show ip bgp neighbors [ip]', (a, x) => { const g = x.c.bgp; if (!g) return '% BGP not active'; const C = x.C(), ss = C.bgp.sess[x.id] || {};
  return Object.entries(ss).filter(([ip]) => !a.ip || ip === a.ip).map(([ip, st]) => { const o = (C.owner[ip] || [])[0]; const h = o ? bgpHold(C, x.id, o.id) : { hold: D.bhold }; const nb = g.nbrs[ip] || {};
    return `BGP neighbor is ${ip},  remote AS ${st.ras}, ${st.ebgp ? 'external' : 'internal'} link\n  BGP state = ${st.state}${st.why ? '  (' + st.why + ')' : ''}\n  Hold time is ${h.hold}, keepalive interval is ${Math.floor(h.hold / 3)} seconds\n  Configured hold time is ${nb.timers?.hold ?? g.timers?.hold ?? D.bhold}, keepalive interval is ${nb.timers?.ka ?? g.timers?.ka ?? D.bka} seconds\n  Minimum advertisement interval ${nb.mrai ?? (st.ebgp ? 30 : 0)} secs${nb.bfd ? '\n  Fall over configured for session (BFD)' : ''}` }).join('\n\n') || '(이웃 없음)' });
// 기존 show 의 고정 타이머 문구를 실제 값으로
const fixStp = (txt, x) => { const C = x.C(); return txt.replace(/VLAN(\d{4})([\s\S]*?)(?=\nVLAN\d{4}|$)/g, (m, v) => { const dom = C.D.f(`v:${x.id}:${+v}`); const T0 = stpTimers(C, x.id, dom); return m.replace(/Hello Time\s+2 sec\s+Max Age 20 sec\s+Forward Delay 15 sec/g, `Hello Time   ${T0.hello} sec  Max Age ${T0.age} sec  Forward Delay ${T0.fwd} sec`) }) };
const wrapSpec = (mode, spec, fx) => { const e = SPECS[mode].find(s => s[0] === spec); if (!e) return; const f0 = e[1]; e[1] = (a, x) => { const r = f0(a, x); return typeof r === 'string' ? fx(r, x, a) : r } };
wrapSpec('exec', 'show spanning-tree [~vlan] [v]', fixStp);
wrapSpec('exec', 'show standby [~brief]', (r, x) => r.replace(/(\S+) - Group (\d+)([\s\S]*?)Hello time 3 sec, hold time 10 sec/g, (m, ifn, g) => { const p = x.c.ports[ifn] || x.c.subifs[ifn] || x.c.svis[String(ifn).replace(/^Vlan/, '')] || x.c.pos?.[String(ifn).replace(/^Port-channel/, '')]; const T0 = p?.hsrp?.timers; return m.replace('Hello time 3 sec, hold time 10 sec', T0 ? `Hello time ${fmtS(T0.hello)}, hold time ${fmtS(T0.hold)}` : 'Hello time 3 sec, hold time 10 sec') }));
wrapSpec('exec', 'show vrrp [~brief]', (r, x) => r.replace(/(\S+) - Group (\d+)([\s\S]*?)Advertisement interval is 1\.000 sec/g, (m, ifn) => { const p = x.c.ports[ifn] || x.c.subifs[ifn] || x.c.svis[String(ifn).replace(/^Vlan/, '')]; return m.replace('Advertisement interval is 1.000 sec', `Advertisement interval is ${(p?.vrrp?.adv ?? 1).toFixed(3)} sec`) }));

/* ---------------- running-config ---------------- */
window.protoCfgHooks.push({
  global: c => { const L = []; for (const [v, o] of Object.entries(c.stpt || {})) { if (o.hello) L.push(`spanning-tree vlan ${v} hello-time ${o.hello}`); if (o.fwd) L.push(`spanning-tree vlan ${v} forward-time ${o.fwd}`); if (o.age) L.push(`spanning-tree vlan ${v} max-age ${o.age}`) } return L },
  ifLines: (c, n, p) => { const t = p.tm || {}, L = []; if (t.ohello != null && t.ohello >= 1) L.push(` ip ospf hello-interval ${t.ohello}`); if (t.odead === 1 && t.ohello < 1) L.push(` ip ospf dead-interval minimal hello-multiplier ${Math.round(1 / t.ohello)}`); else if (t.odead != null) L.push(` ip ospf dead-interval ${t.odead}`);
    if (t.bfd) L.push(` bfd interval ${t.bfd.int} min_rx ${t.bfd.rx} multiplier ${t.bfd.mult}`); if (t.ospfBfd) L.push(' ip ospf bfd'); if (t.isisBfd) L.push(' isis bfd'); if (t.ihello != null) L.push(` isis hello-interval ${t.ihello < 1 ? 'minimal' : t.ihello}`); if (t.imult != null) L.push(` isis hello-multiplier ${t.imult}`);
    if (t.ehold != null) L.push(` ip hold-time eigrp ${c.eigrp?.asn || 1} ${t.ehold}`); if (t.carrier != null) L.push(` carrier-delay msec ${Math.round(t.carrier * 1000)}`); if (t.lacpFast) L.push(' lacp rate fast'); if (t.hsrpBfd && p.hsrp) L.push(` standby ${p.hsrp.grp} bfd`);
    if (p.hsrp?.timers) L.push(` standby ${p.hsrp.grp} timers ${p.hsrp.timers.hello < 1 ? 'msec ' + Math.round(p.hsrp.timers.hello * 1000) : p.hsrp.timers.hello} ${p.hsrp.timers.hold < 1 || p.hsrp.timers.hello < 1 ? 'msec ' + Math.round(p.hsrp.timers.hold * 1000) : p.hsrp.timers.hold}`);
    if (p.vrrp?.adv != null) L.push(` vrrp ${p.vrrp.grp} timers advertise ${p.vrrp.adv < 1 ? 'msec ' + Math.round(p.vrrp.adv * 1000) : p.vrrp.adv}`); return L },
  post: (txt, c) => { const ins = (head, lines) => { if (!lines.length) return; const re = new RegExp(`^(${head.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})$`, 'm'); txt = txt.replace(re, `$1\n${lines.join('\n')}`) };
    if (c.ospf) ins(`router ospf ${c.ospf.pid}`, [...(c.ospf.spf ? [` timers throttle spf ${c.ospf.spf.start * 1000} ${c.ospf.spf.hold * 1000} ${c.ospf.spf.max * 1000}`] : []), ...(c.ospf.bfdAll ? [' bfd all-interfaces'] : [])]);
    if (c.bgp) { ins(`router bgp ${c.bgp.asn}`, c.bgp.timers ? [` timers bgp ${c.bgp.timers.ka} ${c.bgp.timers.hold}`] : []); for (const [ip, nb] of Object.entries(c.bgp.nbrs || {})) { const L = []; if (nb.timers) L.push(` neighbor ${ip} timers ${nb.timers.ka} ${nb.timers.hold}`); if (nb.bfd) L.push(` neighbor ${ip} fall-over bfd`); if (nb.mrai != null) L.push(` neighbor ${ip} advertisement-interval ${nb.mrai}`); ins(` neighbor ${ip} remote-as ${nb.ras}`, L) } }
    if (c.isis) ins(`router isis${c.isis.tag ? ' ' + c.isis.tag : ''}`, [...(c.isis.spf ? [` spf-interval ${c.isis.spf.max} ${Math.round(c.isis.spf.start * 1000)}`] : []), ...(c.isis.bfdAll ? [' bfd all-interfaces'] : [])]);
    return txt }
});
const _help = helpFor;
helpFor = function (mode) { const h = _help(mode) || ''; const add = { exec: '\n[타이머 · 수렴] show ip ospf interface · show bfd neighbors · show ip bgp neighbors · (시뮬레이션에서 장애를 넣으면 흐름마다 수렴 시간 표시)',
  'config-if': '\nip ospf hello-interval N · ip ospf dead-interval N|minimal hello-multiplier M · ip ospf bfd · bfd interval 50 min_rx 50 multiplier 3 · isis hello-interval N · isis hello-multiplier N · isis bfd · ip hold-time eigrp AS N · carrier-delay msec N · lacp rate fast · standby G timers [msec] H [msec] D · standby G bfd · vrrp G timers advertise [msec] N',
  config: '\nspanning-tree vlan N hello-time|forward-time|max-age S', 'config-router': '\ntimers throttle spf 50 200 5000 · bfd all-interfaces · timers bgp KA HOLD · neighbor IP timers KA HOLD · neighbor IP fall-over bfd · neighbor IP advertisement-interval N' }[mode]; return h + (add || '') };
})();
