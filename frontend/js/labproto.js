/* FabricOps · 랩 엔진 확장 1 — L2 · 게이트웨이 이중화 · 주소 할당을 실제로 계산
   STP(PVST/RPVST: 루트 선출 · 루트/지정/대체 포트 · 차단 포트 · 루트 가드 · BPDU 가드 err-disable · STP 끔+루프=브로드캐스트 스톰)
   EtherChannel(멤버 속도 불일치 suspended · max-bundle 핫 스탠바이 · min-links)
   HSRP · VRRP(그룹 · 우선순위 · preempt 기억 · track · 인증/버전/그룹 불일치 → split-brain · VRRP 소유자 255)
   DHCP(로컬 서버 · 릴레이 경로 실제 추적 · giaddr 풀 선택 · 소진 · 여러 서버 응답 · DHCP snooping 신뢰 포트)
   기존 함수(labDomains · hsrpActive · vipActive · dhcpAssign · runCfg · vpcsCli)를 감싸서 확장합니다. */
'use strict';
(() => {
const SIF = n => String(n).replace(/^GigabitEthernet/, 'Gi').replace(/^TenGigabitEthernet/, 'Te').replace(/^FastEthernet/, 'Fa').replace(/^Ethernet/, 'Eth').replace(/^Port-channel/, 'Po');
const lkIdx = (t, lid) => t.links.findIndex(l => l.id === lid);
const keyVlan = k => +String(k).slice(String(k).lastIndexOf(':') + 1);
const isBridgeKind = c => c && (c.kind === 'switch' || c.kind === 'mls');
const STPX = c => c.stpx || (c.stpx = { mode: 'pvst', off: [], pfDef: false, bgDef: false, long: false });
const stpOn = (c, v) => isBridgeKind(c) && STPX(c).mode !== 'none' && !STPX(c).off.includes(+v);
const effPort = (c, ifn, p) => p.chg ? { name: 'Port-channel' + p.chg.n, o: c.pos[p.chg.n] || p } : { name: ifn, o: p };
const isSwitchport = o => o && (o.mode === 'access' || o.mode === 'trunk');
const stpCostOf = (bw, long) => long ? Math.max(1, Math.round(20000000 / Math.max(bw, 1))) : bw >= 10000 ? 2 : bw >= 2000 ? 3 : bw >= 1000 ? 4 : bw >= 100 ? 19 : 100;
const portNo = (c, name) => { const m = String(name).match(/^Port-channel(\d+)$/); if (m) return 64 + +m[1]; return Object.keys(c.ports).indexOf(name) + 1 };
window.PROTO_SIF = SIF;
// labCompute 결과에 토폴로지를 붙이고, 계산 상태가 바뀔 때마다 세대 번호를 올림 (HSRP/VRRP preempt 기억용)
let FH_GEN = 0, LAST_KEY = '';
const _labCompute = labCompute;
labCompute = function (t, ...a) { const r = _labCompute(t, ...a); if (!r._t) Object.defineProperty(r, '_t', { value: t, writable: true }); if (r.key !== LAST_KEY) { LAST_KEY = r.key; FH_GEN++ } return r };

/* ================= EtherChannel 사전 판정 ================= */
function lagPre(t, failN, failL) {
  const cfg = t.lab.cfg, fail = new Set(), mark = {};   // mark[id|ifn] = {st, why}
  for (const [id, c] of Object.entries(cfg)) {
    const groups = {};
    for (const [k, p] of Object.entries(c.ports)) {
      if (!p.chg) continue; const i = lkIdx(t, p.link); if (i < 0) continue;
      (groups[p.chg.n] = groups[p.chg.n] || []).push({ k, p, i, bw: bwOf(t.links[i]) })
    }
    for (const [n, ms] of Object.entries(groups)) {
      const live = ms.filter(m => !failL.has(m.i) && !failN.has(id));
      const cnt = {}; for (const m of live) cnt[m.bw] = (cnt[m.bw] || 0) + 1;
      const major = +Object.entries(cnt).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0];
      const ok = [];
      for (const m of live) {
        if (m.bw !== major) { fail.add(m.i); mark[id + '|' + m.k] = { st: 's', why: `속도 불일치 (${m.bw >= 1000 ? m.bw / 1000 + 'G' : m.bw + 'M'} ≠ 묶음 ${major >= 1000 ? major / 1000 + 'G' : major + 'M'}) → suspended` } }
        else ok.push(m)
      }
      const po = c.pos[n] || {}, maxb = Math.max(1, Math.min(16, +po.maxb || 8));
      ok.sort((a, b) => (+(a.p.lacpPri ?? 32768)) - (+(b.p.lacpPri ?? 32768)) || a.k.localeCompare(b.k, undefined, { numeric: true }));
      ok.slice(maxb).forEach(m => { fail.add(m.i); mark[id + '|' + m.k] = { st: 'H', why: `핫 스탠바이 — 묶음 최대 ${maxb}개 (lacp max-bundle) 초과, 활성 멤버가 빠지면 대신 들어감` } })
    }
  }
  return { fail, mark }
}
function minLinks(t, D) {
  const cfg = t.lab.cfg, fail = new Set(), mark = {};
  for (const [id, g] of Object.entries(D.po)) for (const [n, x] of Object.entries(g)) {
    const ml = +(cfg[id].pos[n]?.minl || 0); if (!ml) continue;
    const act = x.members.filter(m => m.state === 'P').length;
    if (act < ml) for (const m of x.members) { const p = cfg[id].ports[m.ifn]; const i = lkIdx(t, p?.link); if (i >= 0) fail.add(i); mark[id + '|' + m.ifn] = { st: 'D', why: `port-channel min-links ${ml} 미달 (활성 ${act}개) → Po${n} 다운` } }
  }
  return { fail, mark }
}

/* ================= BPDU 가드 (err-disable) ================= */
function bpduPre(t, failN, failL) {
  const cfg = t.lab.cfg, fail = new Set(), errdis = {};
  t.links.forEach((l, i) => {
    if (failL.has(i) || failN.has(l.a) || failN.has(l.b)) return;
    const pa = portOf(t, l.a, l.id), pb = portOf(t, l.b, l.id); if (!pa || !pb || pa.p.shut || pb.p.shut) return;
    for (const [me, mp, oth, op] of [[l.a, pa, l.b, pb], [l.b, pb, l.a, pa]]) {
      const c = cfg[me], co = cfg[oth]; if (!isBridgeKind(c)) continue;
      const e = effPort(c, mp.ifn, mp.p), o = e.o; if (!isSwitchport(o)) continue;
      const pf = o.stp?.portfast ?? (STPX(c).pfDef && o.mode === 'access');
      const bg = o.stp?.bpduguard ?? (STPX(c).bgDef && pf);
      if (!bg) continue;
      const oe = effPort(co, op.ifn, op.p);
      const vl = oe.o.mode === 'access' ? [+oe.o.vlan] : [+oe.o.native || 1];
      if (isBridgeKind(co) && isSwitchport(oe.o) && vl.some(v => stpOn(co, v))) {
        fail.add(i); (errdis[me] = errdis[me] || {})[e.name] = `bpduguard — ${co.host} 에서 BPDU 수신 (스위치를 연결한 포트) → err-disabled`
      }
    }
  });
  return { fail, errdis }
}

/* ================= STP 계산 ================= */
function bidCmp(a, b) { return (a.pri + a.vlan) - (b.pri + b.vlan) || (a.mac < b.mac ? -1 : a.mac > b.mac ? 1 : 0) }
function stpCompute(t, D, failN) {
  const cfg = t.lab.cfg, S = { doms: {}, storm: new Set(), blocked: [] };
  const E = {};
  for (const [i, pairs] of Object.entries(D.linkDom)) {
    const l = t.links[i], P = D.phys[i]; if (!P) continue;
    const ea = effPort(cfg[l.a], P.pa.ifn, P.pa.p), eb = effPort(cfg[l.b], P.pb.ifn, P.pb.p);
    for (const [ka, kb] of pairs) {
      const va = ka.startsWith('v:'), vb = kb.startsWith('v:'); if (!va && !vb) continue;
      const dom = D.f(ka), key = [l.a, ea.name, l.b, eb.name].join('|'), m = (E[dom] = E[dom] || new Map());
      if (!m.has(key)) m.set(key, { key, a: l.a, ai: ea.name, ao: ea.o, b: l.b, bi: eb.name, bo: eb.o, va: va ? keyVlan(ka) : null, vb: vb ? keyVlan(kb) : null, links: [], pair: [ka, kb], bw: 0 });
      const ed = m.get(key); ed.links.push(+i); ed.bw += bwOf(l)
    }
  }
  for (const [dom, M] of Object.entries(E)) {
    const edges = [...M.values()], B = {};
    const brOf = (id, v) => { if (B[id]) return B[id]; const c = cfg[id]; return (B[id] = { id, vlan: v, pri: +(c.stp?.[v] ?? 32768), mac: macOf(id).replace(/\./g, ''), on: stpOn(c, v), mode: STPX(c).mode, long: STPX(c).long }) };
    for (const e of edges) { if (e.va != null && isBridgeKind(cfg[e.a])) brOf(e.a, e.va); if (e.vb != null && isBridgeKind(cfg[e.b])) brOf(e.b, e.vb) }
    const side = (e, s) => { const id = s ? e.b : e.a, o = s ? e.bo : e.ao, ifn = s ? e.bi : e.ai, br = B[id]; const v = br?.vlan;
      return { id, ifn, o, br, cost: +(o.stp?.vcost?.[v] ?? o.stp?.cost ?? stpCostOf(e.bw / (e.ifnPo ? 1 : 1), br?.long)), pid: (+(o.stp?.prio ?? 128)) * 1000 + portNo(cfg[id], ifn), guard: o.stp?.guard === 'root' } };
    const stpEdge = e => B[e.a]?.on && B[e.b]?.on;
    const cut = new Set(); let R = null;
    for (let iter = 0; iter < 5; iter++) {
      const live = edges.filter(e => stpEdge(e) && !cut.has(e.key));
      // 구성 요소별 루트
      const par = {}, f = k => par[k] === undefined ? (par[k] = k) : par[k] === k ? k : (par[k] = f(par[k]));
      for (const b of Object.values(B)) if (b.on) f(b.id);
      for (const e of live) { const x = f(e.a), y = f(e.b); if (x !== y) par[x] = y }
      const roots = {}; for (const b of Object.values(B)) if (b.on) { const r = f(b.id); if (!roots[r] || bidCmp(b, roots[r]) < 0) roots[r] = b }
      const dist = {}, rp = {};
      for (const r of Object.values(roots)) dist[r.id] = 0;
      for (let k = 0; k < 64; k++) {
        let ch = false;
        for (const e of live) for (const s of [0, 1]) {
          const me = side(e, s), nb = side(e, 1 - s); if (dist[nb.id] == null) continue;
          if (roots[f(me.id)].id === me.id) continue;
          const cand = { c: dist[nb.id] + me.cost, nb: B[nb.id], npid: nb.pid, mpid: me.pid, e, ifn: me.ifn };
          const cur = rp[me.id];
          const better = !cur || cand.c < cur.c || (cand.c === cur.c && (bidCmp(cand.nb, cur.nb) < 0 || (bidCmp(cand.nb, cur.nb) === 0 && (cand.npid < cur.npid || (cand.npid === cur.npid && cand.mpid < cur.mpid)))));
          if (better && (!cur || cur.e !== e || cur.ifn !== me.ifn || cur.c !== cand.c)) { rp[me.id] = cand; dist[me.id] = cand.c; ch = true }
        }
        if (!ch) break
      }
      // 역할
      const roles = {};   // key|s -> {role, sts}
      let newCut = false;
      for (const e of edges) {
        const A = side(e, 0), Bs = side(e, 1);
        if (!stpEdge(e) || cut.has(e.key)) {
          for (const [s, me] of [[0, A], [1, Bs]]) {
            if (cut.has(e.key) && me.guard) roles[e.key + '|' + s] = { role: 'Desg', sts: 'BKN', why: '루트 가드 — 더 좋은 BPDU 수신 (root inconsistent)' };
            else roles[e.key + '|' + s] = { role: 'Desg', sts: cut.has(e.key) ? 'FWD' : 'FWD', why: !me.br ? '' : !me.br.on ? 'STP 꺼짐 (BPDU 안 보냄)' : '' };
          }
          if (cut.has(e.key)) roles[e.key + '|' + (A.guard ? 1 : 0)].sts = 'FWD';
          continue
        }
        const ta = [dist[A.id] ?? 1e9, B[A.id], A.pid], tb = [dist[Bs.id] ?? 1e9, B[Bs.id], Bs.pid];
        const aBetter = ta[0] < tb[0] || (ta[0] === tb[0] && (bidCmp(ta[1], tb[1]) < 0 || (bidCmp(ta[1], tb[1]) === 0 && ta[2] < tb[2])));
        const des = aBetter ? 0 : 1, nd = 1 - des, ndSide = nd ? Bs : A;
        roles[e.key + '|' + des] = { role: 'Desg', sts: 'FWD', why: '' };
        const isRoot = rp[ndSide.id]?.e === e && rp[ndSide.id]?.ifn === ndSide.ifn;
        roles[e.key + '|' + nd] = isRoot ? { role: 'Root', sts: 'FWD', why: '' } : { role: 'Altn', sts: 'BLK', why: `대체 경로 — ${cfg[(des ? Bs : A).id].host} 쪽이 지정 포트` };
        if (ndSide.guard) { cut.add(e.key); newCut = true }
      }
      R = { roots, dist, rp, roles, f };
      if (!newCut) break
    }
    // 차단 링크를 L2 경로 계산에서 뺌 + 스톰 판정
    const fwdEdges = [];
    for (const e of edges) {
      const ra = R.roles[e.key + '|0'], rb = R.roles[e.key + '|1'];
      const blocked = ra.sts !== 'FWD' || rb.sts !== 'FWD';
      if (blocked) { S.blocked.push(e); for (const i of e.links) if (D.linkDom[i]) D.linkDom[i] = D.linkDom[i].filter(p => !(p[0] === e.pair[0] && p[1] === e.pair[1])) }
      else fwdEdges.push(e)
    }
    const par = {}, f = k => par[k] === undefined ? (par[k] = k) : par[k] === k ? k : (par[k] = f(par[k]));
    let storm = false;
    for (const e of fwdEdges) { const na = B[e.a] ? e.a : e.a + '|' + e.ai, nb = B[e.b] ? e.b : e.b + '|' + e.bi; const x = f(na), y = f(nb); if (x === y) { storm = true; break } par[x] = y }
    if (storm) S.storm.add(dom);
    S.doms[dom] = { B, edges, R, side, storm }
  }
  return S
}

const _labDomains = labDomains;
labDomains = function (t, failN, failL) {
  const lag = lagPre(t, failN, failL), bg = bpduPre(t, failN, failL);
  const fl = new Set([...failL, ...lag.fail, ...bg.fail]);
  let D = _labDomains(t, failN, fl);
  const ml = minLinks(t, D);
  if (ml.fail.size) { for (const i of ml.fail) fl.add(i); D = _labDomains(t, failN, fl) }
  const mark = { ...lag.mark, ...ml.mark };
  for (const [id, g] of Object.entries(D.po)) for (const x of Object.values(g)) for (const m of x.members) {
    const k = mark[id + '|' + m.ifn]; if (k) { m.state = k.st; m.why = k.why; continue }
    // 상대 쪽 멤버가 suspended/H 면 이쪽도 같은 상태
    const p = t.lab.cfg[id].ports[m.ifn], l = t.links.find(q => q.id === p?.link); if (!l) continue;
    const peer = l.a === id ? l.b : l.a, pp = portOf(t, peer, l.id), pk = pp && mark[peer + '|' + pp.ifn];
    if (pk && pk.st !== 'D') { m.state = pk.st; m.why = '상대 ' + pk.why }
    if (bg.errdis[id]?.[m.ifn] || bg.errdis[id]?.['Port-channel' + p.chg?.n]) { m.state = 'D'; m.why = 'err-disabled (bpduguard)' }
  }
  for (const x of Object.values(D.po)) for (const g of Object.values(x)) g.up = g.members.some(m => m.state === 'P');
  D.stp = stpCompute(t, D, failN); D.stp.errdis = bg.errdis;
  return D
};

/* ================= HSRP · VRRP ================= */
const FHRP_MEM = window.FHRP_MEM = window.FHRP_MEM || {};
function trackUp(C, id, k) {
  const c = C.cfg[id]; let ifn = k.ifn; if (k.obj != null) { const o = c.tracks?.[k.obj]; if (!o) return true; ifn = o.ifn }
  const r = resolveIf(c, ifn || ''); const nm = !r ? ifn : r.kind === 'port' ? r.name : r.kind === 'po' ? 'Port-channel' + r.name : r.kind === 'svi' ? 'Vlan' + r.name : r.kind === 'loop' ? 'Loopback' + r.name : r.kind === 'tun' ? 'Tunnel' + r.name : r.name;
  const x = (C.IF[id] || []).find(y => y.name === nm); if (x) return x.up;
  const p = c.ports[nm]; if (!p) return false; const i = lkIdx(C._t, p.link); return i >= 0 && !!C.D.phys[i]
}
function fhrpState(C) {
  if (C._fh && C._fhGen === FH_GEN) return C._fh;
  const tid = (() => { try { return JSON.parse(C.key)[0] } catch (e) { return '' } })();
  const G = {};
  for (const [id, xs] of Object.entries(C.IF)) for (const x of xs) {
    if (!x.up) continue;
    for (const [proto, o] of [['hsrp', x.ref.hsrp], ['vrrp', x.ref.vrrp]]) {
      if (!o?.vip) continue;
      const own = proto === 'vrrp' && o.vip === x.ip;
      let pri = own ? 255 : +(o.pri ?? 100); const trk = [];
      for (const k of o.track || []) { const up = trackUp(C, id, k); trk.push({ ...k, up }); if (!up && !own) pri -= +(k.dec ?? 10) }
      const key = [x.dom, proto, o.grp, proto === 'hsrp' ? (o.ver || 1) : '', o.auth || ''].join('|');
      (G[key] = G[key] || { key, dom: x.dom, proto, grp: o.grp, ver: o.ver || 1, auth: o.auth || '', mem: [] }).mem.push({ id, x, o, pri, cfgPri: own ? 255 : +(o.pri ?? 100), trk, inSub: inPfx(o.vip, x.ip, x.len), own, pre: proto === 'vrrp' ? o.pre !== false : !!o.pre })
    }
  }
  const byVip = {};
  for (const g of Object.values(G)) {
    const vc = {}; for (const m of g.mem) vc[m.o.vip] = (vc[m.o.vip] || 0) + 1;
    g.vip = Object.entries(vc).sort((a, b) => b[1] - a[1])[0][0];
    for (const m of g.mem) m.why = !m.inSub ? `가상 IP ${m.o.vip} 가 인터페이스 서브넷(${x2n(m.x)}) 밖` : m.o.vip !== g.vip ? `가상 IP 불일치 (그룹은 ${g.vip})` : '';
    const cand = g.mem.filter(m => !m.why).sort((a, b) => b.pri - a.pri || ip2n(b.x.ip) - ip2n(a.x.ip));
    let act = cand[0] || null; const mk = `${tid}|${g.proto}|${g.grp}|${g.vip}`, prev = FHRP_MEM[mk], pm = prev && cand.find(m => m.id === prev);
    if (act && pm && pm !== act && !act.pre && !act.own) act = pm;   // preempt 가 없으면 지금 Active 가 그대로 유지
    if (act) FHRP_MEM[mk] = act.id;
    g.act = act; g.stb = cand.find(m => m !== act) || null;
    for (const m of g.mem) m.state = m.why ? 'Init' : m === act ? (g.proto === 'vrrp' ? 'Master' : 'Active') : m === g.stb && g.proto === 'hsrp' ? 'Standby' : g.proto === 'vrrp' ? 'Backup' : 'Listen';
    if (act) (byVip[g.dom + '|' + g.vip] = byVip[g.dom + '|' + g.vip] || []).push(g)
  }
  for (const L of Object.values(byVip)) if (L.length > 1) for (const g of L) g.conflict = L.filter(h => h !== g).map(h => `${h.proto.toUpperCase()} 그룹 ${h.grp}${h.proto === 'hsrp' ? ' v' + h.ver : ''}${h.auth !== g.auth ? ' (인증 다름)' : ''} Active=${C.cfg[h.act.id].host}`);
  C._fhGen = FH_GEN; return (C._fh = { G: Object.values(G), byVip })
}
const x2n = x => `${n2ip(netOf(x.ip, x.len))}/${x.len}`;
hsrpActive = function (C, dom, vip) { const L = fhrpState(C).byVip[dom + '|' + vip]; if (!L) return null; const g = L[0]; return { id: g.act.id, x: g.act.x, sc: g.act.pri, split: L.length > 1 } };
vipActive = function (t, C, ip) { for (const [k, L] of Object.entries(fhrpState(C).byVip)) if (k.endsWith('|' + ip)) return L[0].act.id; return null };
window.fhrpState = fhrpState;

/* ================= DHCP ================= */
const dhcpOn = c => !c.dhcpOff && Object.keys(c.dhcp?.pools || {}).length > 0;
const poolFor = (c, ip) => Object.entries(c.dhcp?.pools || {}).find(([, p]) => p.net && inPfx(ip, p.net, p.len));
function vlanIn(C, dev, dom) { const c = C.cfg[dev]; const vs = new Set([1, ...Object.keys(c.vlans).map(Number), ...Object.values(c.ports).map(p => +p.vlan), ...Object.keys(c.svis).map(Number)]); for (const v of vs) if (C.D.f(`v:${dev}:${v}`) === dom) return v; return null }
function snoopCheck(t, C, dom, from, hid) {
  const path = C.l2path(dom, from, hid); if (!path) return null;
  let prev = from;
  for (const it of path) {
    if (typeof it !== 'number') continue; const l = t.links[it], nx = l.a === prev ? l.b : l.a, c = C.cfg[nx];
    if (c?.snoop?.on && nx !== hid) { const v = vlanIn(C, nx, dom); const pp = portOf(t, nx, l.id); const e = pp && effPort(c, pp.ifn, pp.p);
      if (v != null && (c.snoop.vlans || []).includes(v) && !e?.o.snoopTrust) return { dev: nx, ifn: e?.name || pp?.ifn, why: `DHCP snooping — ${c.host} ${SIF(e?.name || pp?.ifn)} 이(가) trust 포트가 아니라 서버 응답(OFFER) 차단` } }
    prev = nx
  }
  return null
}
const _dhcpAssign = dhcpAssign;
dhcpAssign = function (t, hid) {
  const [fn, fl] = labFails(t), C = labCompute(t, fn, fl), c = C.cfg[hid];
  const port = Object.entries(c.ports)[0]; if (!port || !port[1].link) return { ok: false, why: '연결된 포트 없음' };
  const dom = C.D.f(`p:${hid}:${port[0]}`);
  if (C.D.stp?.storm?.has(dom)) return { ok: false, why: '브로드캐스트 스톰 — 이 VLAN 에 STP 가 꺼진 루프가 있어 DISCOVER 가 끝없이 돎' };
  const offers = [], whys = [];
  for (const [id, xs] of Object.entries(C.IF)) for (const x of xs) {
    if (!x.up || x.dom !== dom || id === hid) continue; const sv = C.cfg[id];
    if (dhcpOn(sv)) { const pl = poolFor(sv, x.ip); if (pl) offers.push({ sv: id, pool: pl, from: id, via: `${sv.host} (로컬 서버, ${x.name})` }); else whys.push(`${sv.host}: ${x.name} 서브넷(${x2n(x)})에 맞는 풀 없음`) }
    const helpers = [].concat(x.ref.helpers || [], x.ref.helper ? [x.ref.helper] : []).filter((v, i, a) => v && a.indexOf(v) === i);
    for (const h of helpers) {
      const o = (C.owner[h] || [])[0]; if (!o) { whys.push(`${sv.host} ${x.name}: helper-address ${h} 를 가진 장비 없음`); continue }
      const go = labTrace(t, id, h, { proto: 'udp', src: x.ip, dst: h, port: 67 }, fn, fl);
      if (!go.ok) { whys.push(`릴레이 ${sv.host} → ${h} 실패: ${go.why}`); continue }
      const back = labTrace(t, o.id, x.ip, { proto: 'udp', src: h, dst: x.ip, port: 67 }, fn, fl);
      if (!back.ok) { whys.push(`서버 ${C.cfg[o.id].host} → 릴레이 ${x.ip} 응답 실패: ${back.why}`); continue }
      const srv = C.cfg[o.id];
      if (srv.dhcpOff) { whys.push(`${srv.host}: no service dhcp`); continue }
      const pl = poolFor(srv, x.ip); if (!pl) { whys.push(`${srv.host}: giaddr ${x.ip} 에 맞는 풀 없음 (풀 network 확인)`); continue }
      offers.push({ sv: o.id, pool: pl, from: id, via: `${srv.host} (릴레이 ${sv.host} ${x.name} → ${h})` })
    }
  }
  if (!offers.length) return { ok: false, why: whys.length ? whys.join(' / ') : 'DHCP 서버를 찾지 못함 (같은 VLAN 에 ip dhcp pool 이 있거나 게이트웨이에 ip helper-address 필요)' };
  for (const of of offers) {
    const sn = snoopCheck(t, C, dom, of.from, hid); if (sn) { of.blocked = sn.why; continue }
    const sv = C.cfg[of.sv], [nm, pl] = of.pool, b = sv.dhcp.bind;
    let ip = Object.keys(b).find(k => b[k].hid === hid && inPfx(k, pl.net, pl.len));
    if (!ip) {
      const used = new Set(Object.keys(b)); for (const xs of Object.values(C.IF)) for (const y of xs) used.add(y.ip);
      const ex = n => (sv.dhcp.excl || []).some(e => n >= ip2n(e.a) && n <= ip2n(e.b || e.a)), base = ip2n(pl.net);
      for (let i = 1; i < (2 ** (32 - pl.len)) - 1; i++) { const n = base + i, cand = n2ip(n); if (used.has(cand) || ex(n) || cand === pl.gw) continue; ip = cand; break }
      if (!ip) { of.blocked = `${sv.host} pool ${nm} 주소 소진 (excluded-address · 이미 쓰는 주소 제외)`; continue }
      for (const k of Object.keys(b)) if (b[k].hid === hid) delete b[k];
      b[ip] = { mac: macOf(hid), host: c.host, hid, t: Date.now() }
    }
    const notes = [];
    if (pl.gw && !inPfx(pl.gw, pl.net, pl.len)) notes.push(`주의: default-router ${pl.gw} 가 풀 서브넷 밖`);
    if (!pl.gw) notes.push('주의: default-router 없음 — 다른 망으로 못 나감');
    const others = offers.filter(o => o !== of && !o.blocked && o.sv !== of.sv);
    if (others.length) notes.push(`DHCP 서버 ${others.length + 1}대가 응답 — 먼저 온 OFFER 사용 (${others.map(o => C.cfg[o.sv].host).join(', ')} 도 응답: 의도치 않은 서버인지 확인)`);
    for (const [sid, sc] of Object.entries(C.cfg)) if (sc.snoop?.on) { const p = C.l2path(dom, of.from, hid); if (p && p.some(i => typeof i === 'number' && (t.links[i].a === sid || t.links[i].b === sid))) { sc.snoopBind = sc.snoopBind || {}; sc.snoopBind[ip] = { mac: macOf(hid), vlan: vlanIn(C, sid, dom), host: c.host, t: Date.now() } } }
    return { ok: true, ip, len: pl.len, gw: pl.gw, server: `${of.via} pool ${nm}${notes.length ? '\n  ' + notes.join('\n  ') : ''}` }
  }
  return { ok: false, why: offers.map(o => o.blocked).filter(Boolean).join(' / ') }
};

/* ================= CLI ================= */
const ov = (mode, spec, fn) => { SPECS[mode] = (SPECS[mode] || []).filter(s => s[0] !== spec); SPECS[mode].unshift([spec, fn]) };
const P = x => ifObj(x.c, x.s);
const needSw = x => { const p = P(x); if (!p) return '% 인터페이스 모드에서 쓰는 명령입니다'; return '' };

// --- STP 설정
ov('config', 'spanning-tree mode {m:pvst|rapid-pvst|mst}', (a, x) => { STPX(x.c).mode = x.neg ? 'pvst' : a.m; x.ch() });
ov('config', 'spanning-tree vlan <v>', (a, x) => { const s = STPX(x.c); for (const v of vlist(a.v)) { s.off = s.off.filter(q => q !== v); if (x.neg) s.off.push(v) } x.ch(); return x.neg ? '% 경고: 이 VLAN 에 루프가 있으면 브로드캐스트 스톰이 납니다' : '' });
ov('config', 'spanning-tree vlan <v> priority <p>', (a, x) => { if (!x.neg && (+a.p % 4096 || +a.p > 61440)) return '% Bridge Priority must be in increments of 4096 (0-61440)'; for (const v of vlist(a.v)) { if (x.neg) delete x.c.stp[v]; else x.c.stp[v] = +a.p } x.ch() });
ov('config', 'spanning-tree vlan <v> root {r:primary|secondary}', (a, x) => { for (const v of vlist(a.v)) { if (x.neg) delete x.c.stp[v]; else x.c.stp[v] = a.r === 'primary' ? 24576 : 28672 } x.ch() });
ov('config', 'spanning-tree portfast default', (a, x) => { STPX(x.c).pfDef = !x.neg; x.ch() });
ov('config', 'spanning-tree portfast bpduguard default', (a, x) => { STPX(x.c).bgDef = !x.neg; x.ch() });
ov('config', 'spanning-tree pathcost method {m:short|long}', (a, x) => { STPX(x.c).long = !x.neg && a.m === 'long'; x.ch() });
ov('config', 'spanning-tree extend system-id', OK);
ov('config', 'spanning-tree <...>', OK);
const ifStp = (x, fn) => { const p = P(x); if (!p) return '% 인터페이스 모드에서 쓰는 명령입니다'; p.stp = p.stp || {}; fn(p.stp); x.ch(); return '' };
ov('config-if', 'spanning-tree cost <n>', (a, x) => ifStp(x, s => { if (x.neg) delete s.cost; else s.cost = +a.n }));
ov('config-if', 'spanning-tree vlan <v> cost <n>', (a, x) => ifStp(x, s => { s.vcost = s.vcost || {}; for (const v of vlist(a.v)) { if (x.neg) delete s.vcost[v]; else s.vcost[v] = +a.n } }));
ov('config-if', 'spanning-tree port-priority <n>', (a, x) => { if (!x.neg && (+a.n % 16 || +a.n > 240)) return '% Port Priority in increments of 16 (0-240)'; return ifStp(x, s => { if (x.neg) delete s.prio; else s.prio = +a.n }) });
ov('config-if', 'spanning-tree portfast [~trunk]', (a, x) => ifStp(x, s => { s.portfast = !x.neg }));
ov('config-if', 'spanning-tree portfast {d:disable}', (a, x) => ifStp(x, s => { s.portfast = false }));
ov('config-if', 'spanning-tree bpduguard {m:enable|disable}', (a, x) => ifStp(x, s => { s.bpduguard = !x.neg && a.m === 'enable' }));
ov('config-if', 'spanning-tree guard {m:root|loop|none}', (a, x) => ifStp(x, s => { s.guard = x.neg || a.m === 'none' ? '' : a.m }));
ov('config-if', 'spanning-tree <...>', OK);
// --- EtherChannel 옵션
ov('config-if', 'port-channel min-links <n>', (a, x) => { if (x.s.ctx?.kind !== 'po') return '% interface Port-channel 에서 쓰는 명령입니다'; x.c.pos[x.s.ctx.name].minl = x.neg ? 0 : +a.n; x.ch() });
ov('config-if', 'lacp max-bundle <n>', (a, x) => { if (x.s.ctx?.kind !== 'po') return '% interface Port-channel 에서 쓰는 명령입니다'; x.c.pos[x.s.ctx.name].maxb = x.neg ? 0 : +a.n; x.ch() });
ov('config-if', 'lacp port-priority <n>', (a, x) => { const p = P(x); if (x.s.ctx?.kind !== 'port') return '% 물리 포트에서 쓰는 명령입니다'; p.lacpPri = x.neg ? null : +a.n; x.ch() });
ov('config', 'port-channel load-balance <m>', (a, x) => { x.c.lagLb = x.neg ? '' : a.m; x.ch() });

// --- HSRP · VRRP
const hs = (x, proto, g) => { const p = P(x); if (!p) return null; const cur = p[proto]; if (!cur || +cur.grp !== +g) p[proto] = { ...(cur && +cur.grp === +g ? cur : {}), grp: +g, vip: cur && +cur.grp === +g ? cur.vip : (cur?.vip || ''), pri: cur?.pri ?? 100, pre: proto === 'vrrp' ? (cur?.pre ?? true) : (cur?.pre ?? false), track: cur?.track || [], auth: cur?.auth || '', ver: cur?.ver || p.hsrpVer || 1 }; return p[proto] };
ov('config-if', 'standby version {v:1|2}', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; p.hsrpVer = x.neg ? 1 : +a.v; if (p.hsrp) p.hsrp.ver = p.hsrpVer; x.ch() });
ov('config-if', 'standby <g> ip', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; if (x.neg && p.hsrp && +p.hsrp.grp === +a.g) { p.hsrp = null; x.ch(); return '' } return x.neg ? '' : '% 사용법: standby 10 ip 10.1.1.1' });
ov('config-if', 'standby <g> ip <vip>', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; if (x.neg) { p.hsrp = null; x.ch(); return '' } if (ip2n(a.vip) == null) return '% 주소 오류'; if (p.ip && !inPfx(a.vip, p.ip, p.len)) return `% ${a.vip} 는 이 인터페이스 서브넷(${p.ip}/${p.len}) 밖입니다`; hs(x, 'hsrp', a.g).vip = a.vip; x.ch() });
ov('config-if', 'standby <g> priority <p>', (a, x) => { const o = hs(x, 'hsrp', a.g); if (!o) return '% 인터페이스 아님'; o.pri = x.neg ? 100 : Math.max(0, Math.min(255, +a.p)); x.ch() });
ov('config-if', 'standby <g> preempt <...>', (a, x) => { const o = hs(x, 'hsrp', a.g); if (!o) return '% 인터페이스 아님'; o.pre = !x.neg; x.ch() });
ov('config-if', 'standby <g> authentication <...>', (a, x) => { const o = hs(x, 'hsrp', a.g); if (!o) return '% 인터페이스 아님'; o.auth = x.neg ? '' : a.restTk.filter(w => !/^(md5|key-string|text|key-chain)$/i.test(w)).join(' '); x.ch() });
const trackSpec = proto => (a, x) => { const o = hs(x, proto, a.g); if (!o) return '% 인터페이스 아님'; const tk = a.restTk; const obj = /^\d+$/.test(tk[0]) ? +tk[0] : null; const di = tk.findIndex(w => /^decrement$/i.test(w)); const dec = di >= 0 ? +tk[di + 1] : (/^\d+$/.test(tk.at(-1)) && tk.length > 1 ? +tk.at(-1) : 10);
  const k = obj != null ? { obj, dec } : { ifn: tk[0], dec }; o.track = (o.track || []).filter(q => (q.obj ?? q.ifn) !== (k.obj ?? k.ifn)); if (!x.neg) o.track.push(k); x.ch() };
ov('config-if', 'standby <g> track <...>', trackSpec('hsrp'));
ov('config-if', 'standby <g> timers <...>', OK); ov('config-if', 'standby <g> name <...>', OK);
ov('config-if', 'vrrp <g> ip', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; if (x.neg && p.vrrp && +p.vrrp.grp === +a.g) { p.vrrp = null; x.ch(); return '' } return x.neg ? '' : '% 사용법: vrrp 5 ip 10.1.1.1' });
ov('config-if', 'vrrp <g> ip <vip>', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; if (x.neg) { p.vrrp = null; x.ch(); return '' } if (ip2n(a.vip) == null) return '% 주소 오류'; hs(x, 'vrrp', a.g).vip = a.vip; x.ch() });
ov('config-if', 'vrrp <g> address <vip>', (a, x) => cmdRun(SPECS['config-if'], ['vrrp', a.g, 'ip', a.vip], x));
ov('config-if', 'vrrp <g> priority <p>', (a, x) => { const o = hs(x, 'vrrp', a.g); if (!o) return '% 인터페이스 아님'; o.pri = x.neg ? 100 : Math.max(1, Math.min(254, +a.p)); x.ch() });
ov('config-if', 'vrrp <g> preempt <...>', (a, x) => { const o = hs(x, 'vrrp', a.g); if (!o) return '% 인터페이스 아님'; o.pre = !x.neg; x.ch() });
ov('config-if', 'vrrp <g> authentication <...>', (a, x) => { const o = hs(x, 'vrrp', a.g); if (!o) return '% 인터페이스 아님'; o.auth = x.neg ? '' : a.restTk.filter(w => !/^(md5|key-string|text|key-chain)$/i.test(w)).join(' '); x.ch() });
ov('config-if', 'vrrp <g> track <...>', trackSpec('vrrp'));
ov('config-if', 'vrrp <g> timers <...>', OK); ov('config-if', 'vrrp <g> description <...>', OK);
// NX-OS 식 하위 모드: hsrp 10 → ip X / priority / preempt
for (const proto of ['hsrp', 'vrrp']) ov('config-if', `${proto} <g>`, (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; if (x.neg) { p[proto] = null; x.ch(); return '' } hs(x, proto, a.g); x.s.mode = 'config-if-fhrp'; x.s.ctx = { ...x.s.ctx, fh: { proto, g: a.g }, up: { ...x.s.ctx } }; x.ch() });
MODEUP['config-if-fhrp'] = 'config-if';
const FH = x => { const r = { ...x, s: { ...x.s, ctx: x.s.ctx.up } }; return [r, x.s.ctx.fh] };
SPECS['config-if-fhrp'] = [
  ['ip <vip>', (a, x) => { const [y, f] = FH(x); return cmdRun(SPECS['config-if'], [f.proto === 'hsrp' ? 'standby' : 'vrrp', f.g, 'ip', a.vip], y) }],
  ['address <vip>', (a, x) => { const [y, f] = FH(x); return cmdRun(SPECS['config-if'], [f.proto === 'hsrp' ? 'standby' : 'vrrp', f.g, 'ip', a.vip], y) }],
  ['priority <p> <...>', (a, x) => { const [y, f] = FH(x); return cmdRun(SPECS['config-if'], [f.proto === 'hsrp' ? 'standby' : 'vrrp', f.g, 'priority', a.p], { ...y, neg: x.neg }) }],
  ['preempt <...>', (a, x) => { const [y, f] = FH(x); return cmdRun(SPECS['config-if'], [f.proto === 'hsrp' ? 'standby' : 'vrrp', f.g, 'preempt'], { ...y, neg: x.neg }) }],
  ['authentication <...>', (a, x) => { const [y, f] = FH(x); return cmdRun(SPECS['config-if'], [f.proto === 'hsrp' ? 'standby' : 'vrrp', f.g, 'authentication', ...a.restTk], { ...y, neg: x.neg }) }],
  ['track <...>', (a, x) => { const [y, f] = FH(x); return cmdRun(SPECS['config-if'], [f.proto === 'hsrp' ? 'standby' : 'vrrp', f.g, 'track', ...a.restTk], { ...y, neg: x.neg }) }],
  ['shutdown', OK], ['timers <...>', OK], ['name <...>', OK], ['mac-address <...>', OK]];
// track 객체
ov('config', 'track <n> interface <ifn> {k:line-protocol|ip}', (a, x) => { x.c.tracks = x.c.tracks || {}; if (x.neg) delete x.c.tracks[a.n]; else x.c.tracks[a.n] = { ifn: a.ifn }; x.ch() });
ov('config', 'track <n> interface <ifn> ip routing', (a, x) => { x.c.tracks = x.c.tracks || {}; if (x.neg) delete x.c.tracks[a.n]; else x.c.tracks[a.n] = { ifn: a.ifn }; x.ch() });
// --- DHCP
ov('config', 'ip dhcp snooping', (a, x) => { x.c.snoop = x.c.snoop || { vlans: [] }; x.c.snoop.on = !x.neg; x.ch() });
ov('config', 'ip dhcp snooping vlan <v>', (a, x) => { const s = x.c.snoop = x.c.snoop || { on: false, vlans: [] }; for (const v of vlist(a.v)) { s.vlans = s.vlans.filter(q => q !== v); if (!x.neg) s.vlans.push(v) } x.ch() });
SPECS.config.push(['ip dhcp snooping <...>', OK]);
ov('config-if', 'ip dhcp snooping trust', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; p.snoopTrust = !x.neg; x.ch() });
ov('config-if', 'ip dhcp snooping <...>', OK);
ov('config', 'service dhcp', (a, x) => { x.c.dhcpOff = !!x.neg; x.ch() });
ov('config-if', 'ip helper-address <ip>', (a, x) => { const p = P(x); if (!p) return '% 인터페이스 아님'; if (ip2n(a.ip) == null) return '% 주소 오류'; const hl = new Set([...(p.helpers || []), ...(p.helper ? [p.helper] : [])]); if (x.neg) hl.delete(a.ip); else hl.add(a.ip); p.helpers = [...hl]; p.helper = p.helpers[0] || ''; x.ch() });

// --- show
const devStp = (C, id) => { const S = C.D.stp; const out = []; if (!S) return out; for (const [dom, d] of Object.entries(S.doms)) if (d.B[id]) out.push({ dom, d, br: d.B[id] }); return out.sort((a, b) => a.br.vlan - b.br.vlan) };
const bidStr = b => `Priority    ${b.pri + b.vlan}\n             Address     ${b.mac.replace(/(.{4})(.{4})(.{4})/, '$1.$2.$3')}`;
function stpVlanText(x, C, dom, d, br) {
  const id = x.id, c = x.c, S = C.D.stp, R = d.R, root = R.roots[R.f(id)] || br;
  const proto = !br.on ? 'disabled' : { 'rapid-pvst': 'rstp', mst: 'mstp', pvst: 'ieee' }[br.mode] || 'ieee';
  const L = [`VLAN${String(br.vlan).padStart(4, '0')}`, `  Spanning tree enabled protocol ${proto}`];
  if (!br.on) return `VLAN${String(br.vlan).padStart(4, '0')}\n  Spanning tree instance for VLAN ${br.vlan} does not exist. (no spanning-tree vlan ${br.vlan})` + (d.storm ? '\n  !! 이 VLAN 에 루프가 있어 브로드캐스트 스톰 상태 — 트래픽이 지나가지 못함' : '');
  const rp = R.rp[id];
  L.push(`  Root ID    ${bidStr(root)}`);
  if (root.id === id) L.push('             This bridge is the root'); else L.push(`             Cost        ${R.dist[id]}`, `             Port        ${portNo(c, rp.ifn)} (${rp.ifn})`);
  L.push('             Hello Time   2 sec  Max Age 20 sec  Forward Delay 15 sec', '', `  Bridge ID  Priority    ${br.pri + br.vlan}  (priority ${br.pri} sys-id-ext ${br.vlan})`, `             Address     ${br.mac.replace(/(.{4})(.{4})(.{4})/, '$1.$2.$3')}`, '             Hello Time   2 sec  Max Age 20 sec  Forward Delay 15 sec', '             Aging Time  300 sec', '',
    'Interface           Role Sts Cost      Prio.Nbr Type', '------------------- ---- --- --------- -------- --------------------------------');
  const rows = [], notes = [];
  for (const e of d.edges) for (const s of [0, 1]) {
    const me = d.side(e, s); if (me.id !== id) continue; const r = R.roles[e.key + '|' + s]; if (!r) continue;
    const pf = me.o.stp?.portfast ?? (STPX(c).pfDef && me.o.mode === 'access'), other = d.side(e, 1 - s);
    const rr = proto === 'ieee' && r.role === 'Altn' ? { ...r, role: 'Altn' } : r;
    rows.push([me.ifn, `${SIF(me.ifn).padEnd(19)} ${rr.role.padEnd(4)} ${rr.sts.padEnd(3)} ${String(me.cost).padEnd(9)} ${(Math.floor(me.pid / 1000) + '.' + (me.pid % 1000)).padEnd(8)} P2p${pf ? ' Edge' : ''}${isBridgeKind(C.cfg[other.id]) ? '' : ''}`]);
    if (r.why) notes.push(`  ${SIF(me.ifn)}: ${r.why}`);
    if (pf && isBridgeKind(C.cfg[other.id]) && d.B[other.id]?.on) notes.push(`  ${SIF(me.ifn)}: 주의 — portfast 포트에 스위치(${C.cfg[other.id].host})가 연결됨`)
  }
  for (const [ifn, why] of Object.entries(S.errdis?.[id] || {})) { rows.push([ifn, `${SIF(ifn).padEnd(19)} Desg BKN*${' '.repeat(29)}*ERR-DIS`]); notes.push(`  ${SIF(ifn)}: ${why}`) }
  rows.sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  return L.concat(rows.map(r => r[1])).join('\n') + (d.storm ? '\n\n!! 브로드캐스트 스톰: STP 가 꺼진 스위치 때문에 이 VLAN 에 루프가 남음' : '') + (notes.length ? '\n\n' + notes.join('\n') : '')
}
ov('exec', 'show spanning-tree [~vlan] [v]', (a, x) => {
  const C = x.C(), c = x.c; if (!isBridgeKind(c)) return '% 스위치에서 쓰는 명령입니다';
  let L = devStp(C, x.id); if (a.v) L = L.filter(q => q.br.vlan === +a.v);
  if (!L.length) { if (a.v && STPX(c).off.includes(+a.v)) return `Spanning tree instance(s) for vlan ${a.v} does not exist.`; return a.v ? `No spanning tree instance exists. (VLAN ${a.v} 에 연결된 스위치 포트 없음)` : 'No spanning tree instances exist. (스위치끼리 연결된 VLAN 없음)' }
  return L.map(q => stpVlanText(x, C, q.dom, q.d, q.br)).join('\n\n')
});
ov('exec', 'show spanning-tree root', (a, x) => { const C = x.C(); const L = devStp(C, x.id); if (!L.length) return 'No spanning tree instances exist.';
  return 'Vlan                   Root ID          Cost    Time  Age Dly  Root Port\n---------------- -------------------- --------- ----- --- ---  ------------\n' + L.map(({ d, br }) => { const root = d.R.roots[d.R.f(x.id)] || br; const rp = d.R.rp[x.id]; return `VLAN${String(br.vlan).padStart(4, '0')}         ${String(root.pri + root.vlan).padEnd(5)} ${root.mac.replace(/(.{4})(.{4})(.{4})/, '$1.$2.$3')}  ${String(d.R.dist[x.id] ?? 0).padStart(9)}    2   20  15  ${rp ? SIF(rp.ifn) : ''}` }).join('\n') });
ov('exec', 'show spanning-tree blockedports', (a, x) => { const C = x.C(), rows = []; for (const { d, br } of devStp(C, x.id)) for (const e of d.edges) for (const s of [0, 1]) { const me = d.side(e, s); const r = d.R.roles[e.key + '|' + s]; if (me.id === x.id && r && r.sts !== 'FWD') rows.push(`VLAN${String(br.vlan).padStart(4, '0')}             ${SIF(me.ifn)}${r.sts === 'BKN' ? ' (root inconsistent)' : ''}`) }
  return 'Name                 Blocked Interfaces List\n-------------------- ------------------------------------\n' + rows.join('\n') + `\n\nNumber of blocked ports (segments) in the system : ${rows.length}` });
ov('exec', 'show spanning-tree summary', (a, x) => { const C = x.C(), s = STPX(x.c); const L = devStp(C, x.id); return `Switch is in ${s.mode} mode\nRoot bridge for: ${L.filter(q => (q.d.R.roots[q.d.R.f(x.id)] || q.br).id === x.id && q.br.on).map(q => 'VLAN' + String(q.br.vlan).padStart(4, '0')).join(', ') || 'none'}\nPortFast Default             is ${s.pfDef ? 'enabled' : 'disabled'}\nPortFast BPDU Guard Default  is ${s.bgDef ? 'enabled' : 'disabled'}\nPathcost method used         is ${s.long ? 'long' : 'short'}\n\nName                   Blocking Listening Learning Forwarding STP Active\n---------------------- -------- --------- -------- ---------- ----------\n` + L.map(({ d, br }) => { let b = 0, f = 0; for (const e of d.edges) for (const sd of [0, 1]) { if (d.side(e, sd).id !== x.id) continue; const r = d.R.roles[e.key + '|' + sd]; if (r?.sts === 'FWD') f++; else b++ } return `VLAN${String(br.vlan).padStart(4, '0')}                 ${String(b).padStart(8)} ${'0'.padStart(9)} ${'0'.padStart(8)} ${String(f).padStart(10)} ${String(b + f).padStart(10)}` }).join('\n') });
ov('exec', 'show interfaces status err-disabled', (a, x) => { const E = x.C().D.stp?.errdis?.[x.id] || {}; const k = Object.keys(E); return 'Port      Name               Status       Reason\n' + (k.map(n => `${SIF(n).padEnd(9)} ${''.padEnd(18)} err-disabled bpduguard\n          → ${E[n]}`).join('\n') || '(없음)') });
ov('exec', 'show errdisable recovery', (a, x) => 'ErrDisable Reason            Timer Status\n-----------------            --------------\nbpduguard                    Disabled\n\n(랩: 원인(스위치 연결)이 없어지면 바로 풀립니다)');

const fhRows = (x, proto) => { const C = x.C(), F = fhrpState(C), out = []; for (const g of F.G) if (g.proto === proto) for (const m of g.mem) if (m.id === x.id) out.push({ g, m }); return out };
ov('exec', 'show standby [~brief]', (a, x) => {
  const L = fhRows(x, 'hsrp'); if (!L.length) return '';
  const C = x.C();
  if (a.brief) return '                     P indicates configured to preempt.\n                     |\nInterface   Grp  Pri P State   Active          Standby         Virtual IP\n' + L.map(({ g, m }) => `${SIF(m.x.name).padEnd(11)} ${String(g.grp).padEnd(4)} ${String(m.pri).padEnd(3)} ${m.pre ? 'P' : ' '} ${m.state.padEnd(7)} ${(g.act ? (g.act === m ? 'local' : g.act.x.ip) : 'unknown').padEnd(15)} ${(g.stb ? (g.stb === m ? 'local' : g.stb.x.ip) : 'unknown').padEnd(15)} ${g.vip}`).join('\n') + L.filter(q => q.g.conflict || q.m.why).map(q => `\n! ${SIF(q.m.x.name)} grp ${q.g.grp}: ${q.m.why || '같은 가상 IP 를 다른 그룹도 Active 로 가짐 — ' + q.g.conflict.join(', ') + ' (게이트웨이 중복 · split-brain)'}`).join('');
  return L.map(({ g, m }) => [`${m.x.name} - Group ${g.grp}${g.ver === 2 ? ' (version 2)' : ''}`, `  State is ${m.state}${m.why ? '  (' + m.why + ')' : ''}`, `  Virtual IP address is ${g.vip}`,
    `  Active virtual MAC address is 0000.${g.ver === 2 ? '0c9f.f' + String((+g.grp).toString(16)).padStart(3, '0') : '0c07.ac' + String((+g.grp).toString(16)).padStart(2, '0')}`, '  Hello time 3 sec, hold time 10 sec', `  Preemption ${m.pre ? 'enabled' : 'disabled'}`,
    `  Active router is ${g.act ? (g.act === m ? 'local' : `${g.act.x.ip}, priority ${g.act.pri}`) : 'unknown'}`, `  Standby router is ${g.stb ? (g.stb === m ? 'local' : `${g.stb.x.ip}, priority ${g.stb.pri}`) : 'unknown'}`,
    `  Priority ${m.pri}${m.pri !== m.cfgPri ? ` (configured ${m.cfgPri})` : ''}`, ...m.trk.map(k => `    Track ${k.obj != null ? 'object ' + k.obj : 'interface ' + k.ifn} state ${k.up ? 'Up' : 'Down'} decrement ${k.dec}`),
    ...(g.auth ? ['  Authentication configured'] : []), ...(g.conflict ? [`  !! 같은 가상 IP 를 다른 그룹도 Active 로 가짐: ${g.conflict.join(', ')} — 인증 · 버전 · 그룹 번호 확인 (split-brain)`] : []),
    `  Group name is "hsrp-${SIF(m.x.name)}-${g.grp}" (default)`].join('\n')).join('\n\n')
});
ov('exec', 'show vrrp [~brief]', (a, x) => {
  const L = fhRows(x, 'vrrp'); if (!L.length) return '';
  if (a.brief) return 'Interface          Grp Pri Time  Own Pre State   Master addr     Group addr\n' + L.map(({ g, m }) => `${SIF(m.x.name).padEnd(18)} ${String(g.grp).padEnd(3)} ${String(m.pri).padEnd(3)} 3609       ${m.pre ? 'Y' : ' '}   ${m.state.padEnd(7)} ${(g.act ? g.act.x.ip : '-').padEnd(15)} ${g.vip}`).join('\n');
  return L.map(({ g, m }) => [`${m.x.name} - Group ${g.grp}`, `  State is ${m.state}${m.why ? '  (' + m.why + ')' : ''}`, `  Virtual IP address is ${g.vip}`, `  Virtual MAC address is 0000.5e00.01${(+g.grp).toString(16).padStart(2, '0')}`, '  Advertisement interval is 1.000 sec',
    `  Preemption ${m.pre ? 'enabled' : 'disabled'}`, `  Priority is ${m.pri}${m.own ? ' (주소 소유자)' : ''}${m.pri !== m.cfgPri ? ` (configured ${m.cfgPri})` : ''}`, ...m.trk.map(k => `    Track ${k.obj != null ? 'object ' + k.obj : k.ifn} state ${k.up ? 'Up' : 'Down'} decrement ${k.dec}`),
    `  Master Router is ${g.act ? (g.act === m ? `${m.x.ip} (local)` : g.act.x.ip) + `, priority is ${g.act.pri}` : 'unknown'}`, ...(g.conflict ? [`  !! 같은 가상 IP 를 다른 그룹도 Master 로 가짐: ${g.conflict.join(', ')}`] : [])].join('\n')).join('\n\n')
});
ov('exec', 'show track', (a, x) => { const C = x.C(); return Object.entries(x.c.tracks || {}).map(([n, o]) => `Track ${n}\n  Interface ${o.ifn} line-protocol\n  Line protocol is ${trackUp(C, x.id, { obj: +n }) ? 'Up' : 'Down'}`).join('\n') || '(track 없음)' });
ov('exec', 'show ip dhcp snooping', (a, x) => { const s = x.c.snoop || { on: false, vlans: [] }; return `Switch DHCP snooping is ${s.on ? 'enabled' : 'disabled'}\nDHCP snooping is configured on following VLANs:\n${s.vlans.join(',') || 'none'}\n\nInterface                  Trusted    Allow option    Rate limit (pps)\n-----------------------    -------    ------------    ----------------\n` + [...Object.entries(x.c.ports), ...Object.entries(x.c.pos || {}).map(([n, p]) => ['Port-channel' + n, p])].filter(([, p]) => p.snoopTrust).map(([k]) => `${k.padEnd(27)}yes        yes             unlimited`).join('\n') });
ov('exec', 'show ip dhcp snooping binding', (a, x) => 'MacAddress          IpAddress        Lease(sec)  Type           VLAN  Interface\n------------------  ---------------  ----------  -------------  ----  --------------------\n' + Object.entries(x.c.snoopBind || {}).map(([ip, b]) => `${b.mac.padEnd(20)}${ip.padEnd(17)}86400       dhcp-snooping  ${String(b.vlan ?? '').padEnd(6)}(${b.host})`).join('\n'));
ov('exec', 'show ip dhcp server statistics', (a, x) => { const b = x.c.dhcp?.bind || {}; return `Memory usage         ${12000 + Object.keys(b).length * 64}\nAddress pools        ${Object.keys(x.c.dhcp?.pools || {}).length}\nAutomatic bindings   ${Object.keys(b).length}\nService              ${x.c.dhcpOff ? 'disabled (no service dhcp)' : 'enabled'}` });

/* ================= running-config 에 새 설정 넣기 ================= */
window.protoCfgHooks = window.protoCfgHooks || [];
function insertIf(txt, ifn, lines) {
  if (!lines.length) return txt; const L = txt.split('\n'); const lg = (typeof longIf === 'function' ? longIf(ifn) : ifn); let i = L.findIndex(l => l === `interface ${ifn}`); if (i < 0) i = L.findIndex(l => l === `interface ${lg}`); if (i < 0) ifn = lg;
  if (i < 0) { const e = L.lastIndexOf('end'); L.splice(e < 0 ? L.length : e, 0, `interface ${ifn}`, ...lines, '!'); return L.join('\n') }
  let j = i + 1; while (j < L.length && L[j].startsWith(' ')) j++; const have = new Set(L.slice(i + 1, j)); L.splice(j, 0, ...lines.filter(l => !have.has(l))); return L.join('\n')
}
function insertGlobal(txt, lines) { if (!lines.length) return txt; const L = txt.split('\n'); const e = L.lastIndexOf('end'); L.splice(e < 0 ? L.length : e, 0, ...lines); return L.join('\n') }
window.protoInsertIf = insertIf; window.protoInsertGlobal = insertGlobal;
const _runCfg = runCfg;
runCfg = function (t, id) {
  let txt = _runCfg(t, id); const c = t.lab.cfg[id]; if (!c || c.kind === 'host') return txt;
  txt = txt.split('\n').filter(l => !/^spanning-tree vlan \d+ priority/.test(l)).join('\n');
  const G = [], s = c.stpx;
  if (s) { if (s.mode !== 'pvst') G.push(`spanning-tree mode ${s.mode}`); if (s.pfDef) G.push('spanning-tree portfast default'); if (s.bgDef) G.push('spanning-tree portfast bpduguard default'); if (s.long) G.push('spanning-tree pathcost method long'); if (s.off.length) G.push(`no spanning-tree vlan ${s.off.sort((a, b) => a - b).join(',')}`) }
  for (const [v, p] of Object.entries(c.stp || {})) G.push(`spanning-tree vlan ${v} priority ${p}`);
  if (c.snoop?.on) G.push('ip dhcp snooping'); if (c.snoop?.vlans?.length) G.push(`ip dhcp snooping vlan ${c.snoop.vlans.join(',')}`);
  if (c.dhcpOff) G.push('no service dhcp');
  for (const [n, o] of Object.entries(c.tracks || {})) G.push(`track ${n} interface ${o.ifn} line-protocol`);
  if (c.lagLb) G.push(`port-channel load-balance ${c.lagLb}`);
  if (G.length) G.push('!');
  txt = insertGlobal(txt, G);
  const ifs = [...Object.entries(c.ports), ...Object.entries(c.pos || {}).map(([n, p]) => ['Port-channel' + n, p]), ...Object.entries(c.svis).map(([v, p]) => ['Vlan' + v, p]), ...Object.entries(c.subifs), ...Object.entries(c.loops || {}).map(([k, p]) => ['Loopback' + k, p]), ...Object.entries(c.tuns || {}).map(([k, p]) => [/^\d/.test(k) ? 'Tunnel' + k : k, p])];
  for (const [n, p] of ifs) {
    const I = [], st = p.stp || {};
    if (st.portfast) I.push(' spanning-tree portfast'); if (st.portfast === false && STPX(c).pfDef) I.push(' spanning-tree portfast disable');
    if (st.bpduguard != null) I.push(` spanning-tree bpduguard ${st.bpduguard ? 'enable' : 'disable'}`); if (st.guard) I.push(` spanning-tree guard ${st.guard}`);
    if (st.cost) I.push(` spanning-tree cost ${st.cost}`); for (const [v, k] of Object.entries(st.vcost || {})) I.push(` spanning-tree vlan ${v} cost ${k}`); if (st.prio != null) I.push(` spanning-tree port-priority ${st.prio}`);
    if (p.minl) I.push(` port-channel min-links ${p.minl}`); if (p.maxb) I.push(` lacp max-bundle ${p.maxb}`); if (p.lacpPri != null) I.push(` lacp port-priority ${p.lacpPri}`);
    if (p.snoopTrust) I.push(' ip dhcp snooping trust');
    for (const h of (p.helpers || []).slice(1)) I.push(` ip helper-address ${h}`);
    if (p.hsrp?.vip) { if ((p.hsrp.ver || 1) === 2) I.push(' standby version 2'); if (p.hsrp.auth) I.push(` standby ${p.hsrp.grp} authentication ${p.hsrp.auth}`); for (const k of p.hsrp.track || []) I.push(` standby ${p.hsrp.grp} track ${k.obj ?? k.ifn} decrement ${k.dec}`) }
    if (p.vrrp?.vip) { I.push(` vrrp ${p.vrrp.grp} ip ${p.vrrp.vip}`); if (p.vrrp.pri !== 100) I.push(` vrrp ${p.vrrp.grp} priority ${p.vrrp.pri}`); if (p.vrrp.pre === false) I.push(` no vrrp ${p.vrrp.grp} preempt`); if (p.vrrp.auth) I.push(` vrrp ${p.vrrp.grp} authentication ${p.vrrp.auth}`); for (const k of p.vrrp.track || []) I.push(` vrrp ${p.vrrp.grp} track ${k.obj ?? k.ifn} decrement ${k.dec}`) }
    for (const h of window.protoCfgHooks) if (h.ifLines) I.push(...h.ifLines(c, n, p));
    txt = insertIf(txt, n, I)
  }
  for (const h of window.protoCfgHooks) if (h.global) txt = insertGlobal(txt, h.global(c, t, id));
  for (const h of window.protoCfgHooks) if (h.post) txt = h.post(txt, c);
  return txt
};

/* ================= 트레이스: 브로드캐스트 스톰 ================= */
const _labTrace = labTrace;
labTrace = function (t, srcId, dstIp, pk0, failN, failL, ctx = {}) {
  const r = _labTrace(t, srcId, dstIp, pk0, failN, failL, ctx);
  if (!r.ok) return r;
  const C = labCompute(t, failN, failL), S = C.D.stp; if (!S?.storm?.size) return r;
  for (const i of r.links) { const pairs = C.D.linkDom[i] || []; for (const p of pairs) if (S.storm.has(C.D.f(p[0]))) {
    const why = `브로드캐스트 스톰 — VLAN 루프(STP 꺼짐)로 ${C.cfg[t.links[i].a]?.host} ↔ ${C.cfg[t.links[i].b]?.host} 구간이 포화`;
    const st = r.steps.find(s => s.dev === t.links[i].a || s.dev === t.links[i].b) || r.steps.at(-1); st.drop = why; return { ...r, ok: false, why, at: st.dev } } }
  return r
};
const _help = helpFor;
helpFor = function (mode) { const h = _help(mode); const add = { exec: '\n[L2 · 이중화] show spanning-tree [vlan N] · show spanning-tree root|blockedports|summary · show interfaces status err-disabled · show standby [brief] · show vrrp [brief] · show track · show ip dhcp snooping [binding] · show ip dhcp server statistics',
  config: '\nspanning-tree mode pvst|rapid-pvst · spanning-tree vlan N priority P|root primary · no spanning-tree vlan N · spanning-tree portfast [bpduguard] default · track N interface IF line-protocol · ip dhcp snooping [vlan N] · no service dhcp',
  'config-if': '\nspanning-tree cost N|port-priority N|portfast|bpduguard enable|guard root · standby G ip|priority|preempt|track|authentication|version 2 · vrrp G ip|priority|preempt|track · ip dhcp snooping trust · port-channel min-links N · lacp max-bundle N · lacp port-priority N' }[mode]; return h + (add || '') };
})();
