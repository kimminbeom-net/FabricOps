/* FabricOps · 랩 엔진 확장 4 — 벤더 문법 연결
   STP · HSRP/VRRP · LACP 옵션 · DHCP 릴레이/snooping · IS-IS · MPLS LDP · BGP RR/EVPN · QoS · SNMP · NTP · 타이머/BFD 를
   Junos · Huawei VRP · H3C Comware · Aruba AOS-CX · Dell OS10 · ArubaOS-Switch · Extreme EXOS · MikroTik RouterOS · VyOS
   · FortiOS · PAN-OS · Check Point Gaia · Cisco IOS-XR · Nokia SR OS 문법으로도 넣을 수 있게, 각 벤더 명령을 같은 랩 모델로 옮깁니다.
   (IOS 와 비슷한 문법의 RGOS · AW+ · DASAN · OS6 · ASA · FTD · VSP · ArubaOS · FastIron 은 IOS 명령이 그대로 통함) */
'use strict';
(() => {
const ios = (s, lines) => iosRun(s, [lines]);
const IFN = (c, n) => { n = String(n || '').replace(/^"|"$/g, ''); if (typeof jToIos === 'function' && /^(ge|xe|et|ae|lo0|irb|vlan|fe|em|me)[-.]?/i.test(n)) { const j = jToIos(c, n) || jToIos(c, n.replace(/\.\d+$/, '')); if (j) return j } return iosNameOf(c, n) || n };
const VLS = c => [...new Set([1, ...Object.keys(c.vlans).map(Number), ...Object.values(c.ports).map(p => +p.vlan).filter(Boolean)])].sort((a, b) => a - b).join(',');
const K4 = v => /k$/i.test(v) ? parseFloat(v) * 1024 : +v;   // Junos 4k → 4096
const NEG = (lines, del) => del ? lines.map((l, i) => i === lines.length - 1 && !/^(interface|router|policy-map|class-map|class) /.test(l) ? 'no ' + l : l) : lines;
const mbps = v => { const m = String(v).toLowerCase().match(/^([\d.]+)\s*(g|m|k)?(bit|bps|b)?$/); if (!m) return null; const n = +m[1]; return m[2] === 'g' ? n * 1e9 : m[2] === 'm' ? n * 1e6 : m[2] === 'k' ? n * 1e3 : n };
const vOK = e => e.length ? 'Error: ' + e[0] : '';
const firstIp = c => Object.values(c.loops || {}).find(p => p.ip)?.ip || Object.values(c.ports).find(p => p.ip)?.ip || '0.0.0.1';
const sysIdOf = ip => { const d = ip.split('.').map(n => n.padStart(3, '0')).join(''); return `${d.slice(0, 4)}.${d.slice(4, 8)}.${d.slice(8, 12)}` };

/* ===================================================== Junos (set 문 · commit 때 반영) ===================================================== */
const JR = [
  [/^protocols (rstp|mstp|stp|vstp)$/, (m, c) => [`spanning-tree mode ${m[1] === 'stp' ? 'pvst' : m[1] === 'mstp' ? 'mst' : 'rapid-pvst'}`]],
  [/^protocols (?:rstp|mstp|stp|vstp) bridge-priority (\S+)$/, (m, c) => [`spanning-tree vlan ${VLS(c)} priority ${K4(m[1])}`]],
  [/^protocols (?:rstp|mstp|stp) (hello-time|forward-delay|max-age) (\d+)$/, (m, c) => [`spanning-tree vlan ${VLS(c)} ${{ 'hello-time': 'hello-time', 'forward-delay': 'forward-time', 'max-age': 'max-age' }[m[1]]} ${m[2]}`]],
  [/^protocols (?:rstp|mstp|stp) interface (\S+) edge$/, (m, c) => [`interface ${IFN(c, m[1])}`, 'spanning-tree portfast']],
  [/^protocols (?:rstp|mstp|stp) interface (\S+) no-root-port$/, (m, c) => [`interface ${IFN(c, m[1])}`, 'spanning-tree guard root']],
  [/^protocols (?:rstp|mstp|stp) interface (\S+) cost (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `spanning-tree cost ${m[2]}`]],
  [/^protocols (?:rstp|mstp|stp) bpdu-block-on-edge$/, () => ['spanning-tree portfast bpduguard default']],
  [/^protocols layer2-control bpdu-block interface (\S+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, 'spanning-tree bpduguard enable']],
  [/^interfaces (\S+) unit (\d+) family inet address \S+ vrrp-group (\d+) virtual-address (\S+)$/, (m, c) => [`interface ${IFN(c, m[1] + '.' + m[2])}`, `vrrp ${m[3]} ip ${m[4]}`]],
  [/^interfaces (\S+) unit (\d+) family inet address \S+ vrrp-group (\d+) priority (\d+)$/, (m, c) => [`interface ${IFN(c, m[1] + '.' + m[2])}`, `vrrp ${m[3]} priority ${m[4]}`]],
  [/^interfaces (\S+) unit (\d+) family inet address \S+ vrrp-group (\d+) no-preempt$/, (m, c, del) => [`interface ${IFN(c, m[1] + '.' + m[2])}`, `${del ? '' : 'no '}vrrp ${m[3]} preempt`], 'raw'],
  [/^interfaces (\S+) unit (\d+) family inet address \S+ vrrp-group (\d+) (?:fast-interval (\d+)|advertise-interval (\d+))$/, (m, c) => [`interface ${IFN(c, m[1] + '.' + m[2])}`, `vrrp ${m[3]} timers advertise ${m[4] ? 'msec ' + m[4] : m[5]}`]],
  [/^interfaces (\S+) unit (\d+) family inet address \S+ vrrp-group (\d+) track interface (\S+) priority-cost (\d+)$/, (m, c) => [`interface ${IFN(c, m[1] + '.' + m[2])}`, `vrrp ${m[3]} track ${IFN(c, m[4])} decrement ${m[5]}`]],
  [/^interfaces (\S+) unit (\d+) family inet address \S+ vrrp-group (\d+) authentication-key (\S+)$/, (m, c) => [`interface ${IFN(c, m[1] + '.' + m[2])}`, `vrrp ${m[3]} authentication ${unq(m[4])}`]],
  [/^interfaces (\S+) unit (\d+) family inet address \S+ vrrp-group \d+ (accept-data|authentication-type .*)$/, () => []],
  [/^interfaces (ae\d+) aggregated-ether-options minimum-links (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `port-channel min-links ${m[2]}`]],
  [/^interfaces (ae\d+) aggregated-ether-options lacp periodic fast$/, (m, c) => [`interface ${IFN(c, m[1])}`, 'lacp rate fast']],
  [/^interfaces (\S+) unit (\d+) family inet filter (input|output) (\S+)$/, (m, c) => c._jpol?.[m[4]] ? [`interface ${IFN(c, m[1] + '.' + m[2])}`, `service-policy ${m[3]} JPOL-${m[4]}`] : null],
  [/^interfaces (\S+) unit (\d+) family inet policer (input|output) (\S+)$/, (m, c) => [`interface ${IFN(c, m[1] + '.' + m[2])}`, `service-policy ${m[3]} JPOL-${m[4]}`]],
  [/^firewall policer (\S+) if-exceeding bandwidth-limit (\S+)$/, (m, c) => { (c._jpol = c._jpol || {})[m[1]] = mbps(m[2]); return ['policy-map JPOL-' + m[1], 'class class-default', `police ${mbps(m[2])} conform-action transmit exceed-action drop`] }],
  [/^firewall policer \S+ (if-exceeding burst-size-limit \S+|then discard)$/, () => []],
  [/^interfaces lo0 unit \d+ family iso address (\S+)$/, (m) => ['router isis', `net ${m[1]}`]],
  [/^interfaces (\S+) unit \d+ family iso$/, () => []],
  [/^protocols isis interface (\S+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, 'ip router isis']],
  [/^protocols isis interface (\S+) passive$/, (m, c) => ['router isis', `passive-interface ${IFN(c, m[1])}`]],
  [/^protocols isis interface (\S+) point-to-point$/, (m, c) => [`interface ${IFN(c, m[1])}`, 'isis network point-to-point']],
  [/^protocols isis interface (\S+) level (1|2) metric (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `isis metric ${m[3]} level-${m[2]}`]],
  [/^protocols isis interface (\S+) level (1|2) disable$/, (m, c) => [`interface ${IFN(c, m[1])}`, `isis circuit-type ${m[2] === '1' ? 'level-2-only' : 'level-1'}`]],
  [/^protocols isis interface (\S+) (?:level \d )?hello-interval (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `isis hello-interval ${m[2]}`]],
  [/^protocols isis interface (\S+) (?:level \d )?hold-time (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `isis hello-multiplier ${Math.max(3, Math.round(+m[2] / 10))}`]],
  [/^protocols isis interface (\S+) bfd-liveness-detection minimum-interval (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `bfd interval ${m[2]} min_rx ${m[2]} multiplier 3`, 'isis bfd']],
  [/^protocols isis level (1|2) disable$/, m => ['router isis', `is-type ${m[1] === '1' ? 'level-2-only' : 'level-1'}`]],
  [/^protocols isis level (1|2) (?:authentication-key|hello-authentication-key) (\S+)$/, (m) => ['router isis', `${m[1] === '1' ? 'area' : 'domain'}-password ${unq(m[2])}`]],
  [/^protocols isis overload$/, () => ['router isis', 'set-overload-bit']],
  [/^protocols isis (export \S+|level \d wide-metrics-only|reference-bandwidth .*)$/, () => ['router isis']],
  [/^protocols (?:ldp|mpls) interface (\S+)$/, (m, c) => /^lo0/.test(m[1]) || m[1] === 'all' ? [] : [`interface ${IFN(c, m[1])}`, 'mpls ip']],
  [/^protocols ldp (transport-address router-id|track-igp-metric)$/, () => []],
  [/^protocols ldp session (\S+) authentication-key (\S+)$/, m => [`mpls ldp neighbor ${m[1]} password ${unq(m[2])}`]],
  [/^protocols ospf area \S+ interface (\S+) hello-interval (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `ip ospf hello-interval ${m[2]}`]],
  [/^protocols ospf area \S+ interface (\S+) dead-interval (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `ip ospf dead-interval ${m[2]}`]],
  [/^protocols ospf area \S+ interface (\S+) bfd-liveness-detection minimum-interval (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `bfd interval ${m[2]} min_rx ${m[2]} multiplier 3`, 'ip ospf bfd']],
  [/^protocols ospf area \S+ interface (\S+) bfd-liveness-detection multiplier (\d+)$/, (m, c) => { const p = c.ports[IFN(c, m[1])]; const b = p?.tm?.bfd || { int: 300, rx: 300 }; return [`interface ${IFN(c, m[1])}`, `bfd interval ${b.int} min_rx ${b.rx} multiplier ${m[2]}`] }],
  [/^protocols ospf spf-options delay (\d+)$/, (m, c) => [`router ospf ${c.ospf?.pid || 1}`, `timers throttle spf ${m[1]} 1000 5000`]],
  [/^protocols bgp group (\S+) cluster (\S+)$/, (m, c) => { (c._jrr = c._jrr || {})[m[1]] = m[2]; return [] }],
  [/^protocols bgp group (\S+) family evpn signaling$/, (m, c) => { (c._jev = c._jev || {})[m[1]] = true; return [] }],
  [/^protocols bgp group (\S+) hold-time (\d+)$/, (m, c) => { (c._jht = c._jht || {})[m[1]] = +m[2]; return [] }],
  [/^protocols bgp group (\S+) bfd-liveness-detection minimum-interval (\d+)$/, (m, c) => { (c._jbfd = c._jbfd || {})[m[1]] = +m[2]; return [] }],
  [/^protocols evpn (encapsulation vxlan|extended-vni-list .*)$/, () => []],
  [/^switch-options vrf-target (?:target:)?(\S+)$/, (m, c) => { const out = ['evpn']; for (const n of Object.keys(c.vxlan?.vnis || {})) out.push(`vni ${n} l2`, `route-target import ${m[1]}`, `route-target export ${m[1]}`, 'exit'); return out }],
  [/^snmp community (\S+) authorization (read-only|read-write)$/, m => [`snmp-server community ${unq(m[1])} ${m[2] === 'read-write' ? 'RW' : 'RO'}`]],
  [/^snmp community (\S+) clients (\S+)$/, (m, c) => { const acl = 'JSNMP-' + unq(m[1]); const a = cidr(m[2]); if (!a) return null; const ro = c.snmp?.comm?.[unq(m[1])]?.rw ? 'RW' : 'RO'; return [`ip access-list standard ${acl}`, `permit ${a.ip} ${n2ip((~lenMask(a.len)) >>> 0)}`, 'exit', `snmp-server community ${unq(m[1])} ${ro} ${acl}`] }],
  [/^snmp (location|contact) (.+)$/, m => [`snmp-server ${m[1]} ${unq(m[2])}`]],
  [/^snmp trap-group (\S+) targets (\S+)$/, m => ['snmp-server enable traps', `snmp-server host ${m[2]} version 2c ${unq(m[1])}`]],
  [/^snmp v3 usm local-engine user (\S+) authentication-(sha|md5|sha256) authentication-password (\S+)$/, (m, c) => { const u = c.snmp?.users?.[m[1]]; return ['snmp-server group JV3 v3 ' + (u?.priv ? 'priv' : 'auth'), `snmp-server user ${m[1]} JV3 v3 auth ${m[2]} ${unq(m[3])}${u?.priv ? ` priv aes 128 ${u.priv.key}` : ''}`] }],
  [/^snmp v3 usm local-engine user (\S+) privacy-(aes128|des) privacy-password (\S+)$/, (m, c) => { const u = c.snmp?.users?.[m[1]]; return ['snmp-server group JV3 v3 priv', `snmp-server user ${m[1]} JV3 v3${u?.auth ? ` auth ${u.auth.alg} ${u.auth.key}` : ''} priv aes 128 ${unq(m[3])}`] }],
  [/^system ntp server (\S+)(?: key (\d+))?(?: prefer)?$/, m => [`ntp server ${m[1]}${m[2] ? ' key ' + m[2] : ''}`]],
  [/^system ntp authentication-key (\d+) type md5 value (\S+)$/, m => ['ntp authenticate', `ntp authentication-key ${m[1]} md5 ${unq(m[2])}`]],
  [/^system ntp trusted-key (\d+)$/, m => [`ntp trusted-key ${m[1]}`]],
  [/^system ntp source-address (\S+)$/, (m, c) => { const n = Object.entries(c.loops).find(([, p]) => p.ip === m[1]); return n ? [`ntp source Loopback${n[0]}`] : [] }],
  [/^forwarding-options dhcp-relay server-group (\S+) (\S+)$/, (m, c) => { const R = c._jdr = c._jdr || { sg: {}, ifs: {} }; (R.sg[m[1]] = R.sg[m[1]] || []).push(m[2]); return jdr(c) }],
  [/^forwarding-options dhcp-relay group (\S+) active-server-group (\S+)$/, (m, c) => { const R = c._jdr = c._jdr || { sg: {}, ifs: {} }; R.g = R.g || {}; R.g[m[1]] = m[2]; return jdr(c) }],
  [/^forwarding-options dhcp-relay group (\S+) interface (\S+)$/, (m, c) => { const R = c._jdr = c._jdr || { sg: {}, ifs: {} }; (R.ifs[m[1]] = R.ifs[m[1]] || []).push(m[2]); return jdr(c) }],
  [/^forwarding-options dhcp-relay (active-server-group|overrides .*)( \S+)?$/, () => []],
];
function jdr(c) { const R = c._jdr, out = []; for (const [g, ifs] of Object.entries(R.ifs)) { const sg = R.g?.[g]; for (const ip of R.sg[sg] || []) for (const i of ifs) out.push(`interface ${IFN(c, i)}`, `ip helper-address ${ip}`) } return out }
function setRules(rules, c, w, del) { const k = w.map(unq).join(' '); for (const [re, fn, raw] of rules) { const m = k.match(re); if (m) { const L = fn(m, c, del); if (L === null) return null; return { g: L.length ? [raw ? L : NEG(L, del)] : [] } } } return null }
const _jStmt = jStmt;
jStmt = function (c, w, del) { const r = setRules(JR, c, w, del); return r || _jStmt(c, w, del) };
// commit 뒤: BGP 그룹 → 이웃별 RR/EVPN/hold/BFD
const _jc = junosCommit;
junosCommit = function (s, t, c) { const r = _jc(s, t, c); if (r?.ok && c.bgp) { const J = jx(c); for (const [g, G] of Object.entries(J.groups || {})) { const L = []; for (const ip of Object.keys(G.nbrs || G.neighbors || G.peers || {})) { if (!c.bgp.nbrs[ip]) continue;
  if (c._jrr?.[g]) L.push(`neighbor ${ip} route-reflector-client`); if (c._jev?.[g]) L.push('address-family l2vpn evpn', `neighbor ${ip} activate`, 'exit-address-family'); if (c._jht?.[g]) L.push(`neighbor ${ip} timers ${Math.floor(c._jht[g] / 3)} ${c._jht[g]}`); if (c._jbfd?.[g]) L.push(`neighbor ${ip} fall-over bfd`) }
  if (L.length) ios(s, [`router bgp ${c.bgp.asn}`, ...L]) } labChanged(t) } return r };

/* ===================================================== VyOS (set 문 · commit) ===================================================== */
const VR = [
  [/^protocols isis net (\S+)$/, m => ['router isis', `net ${m[1]}`]],
  [/^protocols isis level (level-1|level-2|level-1-2)$/, m => ['router isis', `is-type ${m[1] === 'level-2' ? 'level-2-only' : m[1]}`]],
  [/^protocols isis interface (\S+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, 'ip router isis']],
  [/^protocols isis interface (\S+) passive$/, (m, c) => ['router isis', `passive-interface ${IFN(c, m[1])}`]],
  [/^protocols isis interface (\S+) network point-to-point$/, (m, c) => [`interface ${IFN(c, m[1])}`, 'isis network point-to-point']],
  [/^protocols isis interface (\S+) metric (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `isis metric ${m[2]}`]],
  [/^protocols isis interface (\S+) hello-interval (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `isis hello-interval ${m[2]}`]],
  [/^protocols isis interface (\S+) bfd$/, (m, c) => [`interface ${IFN(c, m[1])}`, 'isis bfd']],
  [/^protocols isis redistribute ipv4 (connected|static) level-(1|2)$/, m => ['router isis', `redistribute ${m[1]} level-${m[2]}`]],
  [/^high-availability vrrp group (\S+) (interface|vrid|virtual-address|priority|no-preempt|advertise-interval|authentication password) ?(\S*)$/, (m, c, del) => { const G = (c._vyv = c._vyv || {})[m[1]] = c._vyv[m[1]] || {}; G[m[2]] = del ? undefined : (m[3] || true); return vyVrrp(c, G) }, 'raw'],
  [/^service dhcp-relay interface (\S+)$/, (m, c) => { (c._vyr = c._vyr || { ifs: [], srv: [] }).ifs.push(m[1]); return vyRelay(c) }],
  [/^service dhcp-relay server (\S+)$/, (m, c) => { (c._vyr = c._vyr || { ifs: [], srv: [] }).srv.push(m[1]); return vyRelay(c) }],
  [/^service snmp community (\S+) authorization (ro|rw)$/, m => [`snmp-server community ${m[1]} ${m[2].toUpperCase()}`]],
  [/^service snmp community (\S+) (?:network|client) (\S+)$/, (m, c) => { const a = cidr(m[2].includes('/') ? m[2] : m[2] + '/32'); return [`ip access-list standard VSNMP-${m[1]}`, `permit ${a.ip} ${n2ip((~lenMask(a.len)) >>> 0)}`, 'exit', `snmp-server community ${m[1]} ${c.snmp?.comm?.[m[1]]?.rw ? 'RW' : 'RO'} VSNMP-${m[1]}`] }],
  [/^service snmp (location|contact) (.+)$/, m => [`snmp-server ${m[1]} ${m[2]}`]],
  [/^service snmp trap-target (\S+) community (\S+)$/, m => ['snmp-server enable traps', `snmp-server host ${m[1]} version 2c ${m[2]}`]],
  [/^(?:system|service) ntp server (\S+)$/, m => [`ntp server ${m[1]}`]],
  [/^service ntp allow-client address (\S+)$/, (m, c) => [`ip access-list standard VNTP`, `permit ${cidr(m[1])?.ip || m[1]} ${n2ip((~lenMask(cidr(m[1])?.len ?? 32)) >>> 0)}`, 'exit', 'ntp access-group serve-only VNTP', 'ntp master 4']],
  [/^protocols mpls ldp interface (\S+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, 'mpls ip']],
  [/^protocols mpls ldp router-id (\S+)$/, (m, c) => { const n = Object.entries(c.loops).find(([, p]) => p.ip === m[1]); return n ? [`mpls ldp router-id Loopback${n[0]} force`] : [] }],
  [/^protocols mpls ldp (discovery .*|interface)$/, () => []],
  [/^protocols bgp (?:\d+ )?neighbor (\S+) address-family (?:l2vpn-evpn|ipv4-unicast) route-reflector-client$/, (m, c) => [`router bgp ${c.bgp?.asn}`, `neighbor ${m[1]} route-reflector-client`]],
  [/^protocols bgp (?:\d+ )?neighbor (\S+) address-family l2vpn-evpn$/, (m, c) => [`router bgp ${c.bgp?.asn}`, 'address-family l2vpn evpn', `neighbor ${m[1]} activate`]],
  [/^protocols bgp (?:\d+ )?neighbor (\S+) timers holdtime (\d+)$/, (m, c) => [`router bgp ${c.bgp?.asn}`, `neighbor ${m[1]} timers ${Math.floor(+m[2] / 3)} ${m[2]}`]],
  [/^protocols bgp (?:\d+ )?neighbor (\S+) bfd$/, (m, c) => [`router bgp ${c.bgp?.asn}`, `neighbor ${m[1]} fall-over bfd`]],
  [/^protocols ospf interface (\S+) (hello-interval|dead-interval) (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `ip ospf ${m[2]} ${m[3]}`]],
  [/^protocols ospf interface (\S+) bfd$/, (m, c) => [`interface ${IFN(c, m[1])}`, 'bfd interval 300 min_rx 300 multiplier 3', 'ip ospf bfd']],
  [/^protocols bfd peer (\S+)(?: interval (?:transmit|receive) (\d+))?$/, () => []],
  [/^(?:qos policy|traffic-policy) shaper (\S+) (bandwidth|class|default) ?(.*)$/, (m, c) => { const Q = (c._vyq = c._vyq || {})[m[1]] = c._vyq[m[1]] || { cls: {} }; const r = m[3].split(/\s+/);
    if (m[2] === 'bandwidth') Q.bw = mbps(r[0]); else if (m[2] === 'default') { Q.def = Q.def || {}; if (r[0] === 'bandwidth') Q.def.bw = r[1] } else { const C0 = Q.cls[r[0]] = Q.cls[r[0]] || {}; if (r[1] === 'match') { C0.match = C0.match || []; C0.match.push(r.slice(2)) } else if (r[1] === 'bandwidth') C0.bw = r[2]; else if (r[1] === 'ceiling') C0.ceil = r[2]; else if (r[1] === 'priority') C0.prio = r[2] } return vyQos(c, m[1]) }],
  [/^(?:qos interface (\S+) egress|interfaces ethernet (\S+) traffic-policy out) (\S+)$/, (m, c) => [`interface ${IFN(c, m[1] || m[2])}`, `service-policy output VQ-${m[3]}`]],
  [/^interfaces bridge \S+ stp$/, () => ['spanning-tree mode rapid-pvst']],
  [/^interfaces bridge \S+ priority (\d+)$/, (m, c) => [`spanning-tree vlan ${VLS(c)} priority ${Math.round(+m[1] / 4096) * 4096}`]],
];
function vyVrrp(c, G) { if (!G.interface || !G.vrid || !G['virtual-address']) return []; const i = IFN(c, G.interface), v = String(G['virtual-address']).split('/')[0], g = G.vrid;
  return [`interface ${i}`, `vrrp ${g} ip ${v}`, `vrrp ${g} priority ${G.priority || 100}`, G['no-preempt'] ? `no vrrp ${g} preempt` : `vrrp ${g} preempt`, ...(G['advertise-interval'] ? [`vrrp ${g} timers advertise ${G['advertise-interval']}`] : []), ...(G['authentication password'] ? [`vrrp ${g} authentication ${G['authentication password']}`] : [])] }
function vyRelay(c) { const R = c._vyr, out = []; for (const i of R.ifs) for (const s of R.srv) out.push(`interface ${IFN(c, i)}`, `ip helper-address ${s}`); return out }
function vyQos(c, n) { const Q = c._vyq[n], L = [], P = ['policy-map VQ-' + n]; for (const [id, C0] of Object.entries(Q.cls)) { L.push(`class-map match-any VQ-${n}-${id}`); for (const m of C0.match || []) { const j = m.indexOf('dscp'), p = m.indexOf('port'); if (j >= 0) L.push(`match dscp ${m[j + 1]}`); else if (p >= 0) { const pr = Object.entries({ http: 80, https: 443, ssh: 22, dns: 53, sip: 5060 }).find(([, v]) => v === +m[p + 1]); if (pr) L.push(`match protocol ${pr[0]}`) } else L.push('match any') } L.push('exit');
    P.push(`class VQ-${n}-${id}`); const bw = String(C0.bw || ''); if (C0.prio != null && +C0.prio <= 1) P.push(bw.endsWith('%') ? `priority percent ${parseFloat(bw)}` : 'priority'); else if (bw) P.push(bw.endsWith('%') ? `bandwidth percent ${parseFloat(bw)}` : `bandwidth ${Math.round(mbps(bw) / 1000)}`); if (C0.ceil && !String(C0.ceil).endsWith('%')) P.push(`police ${mbps(C0.ceil)}`) }
  if (Q.bw) P.push('class class-default', `shape average ${Q.bw}`); return [...L, `no policy-map VQ-${n}`, ...P] }
const _vy = vyStmt;
vyStmt = function (s, c, w, neg) { const r = setRules(VR, c, w, neg); if (r) return { g: r.g.flat() }; return _vy(s, c, w, neg) };   // VyOS 는 줄 목록 하나를 받음

/* ===================================================== PAN-OS (set 문 · commit) ===================================================== */
const PR = [
  [/^deviceconfig system snmp-setting access-setting version v2c snmp-community-string (\S+)$/, m => [`snmp-server community ${unq(m[1])} RO`]],
  [/^deviceconfig system snmp-setting snmp-system (location|contact) (.+)$/, m => [`snmp-server ${m[1]} ${unq(m[2])}`]],
  [/^deviceconfig system snmp-setting access-setting version v3 users (\S+) (authpwd|privpwd) (\S+)$/, (m, c) => { const u = c.snmp?.users?.[m[1]] || {}; const a = m[2] === 'authpwd' ? unq(m[3]) : u.auth?.key, p = m[2] === 'privpwd' ? unq(m[3]) : u.priv?.key; return [`snmp-server group PV3 v3 ${p ? 'priv' : 'auth'}`, `snmp-server user ${m[1]} PV3 v3${a ? ' auth sha ' + a : ''}${p ? ' priv aes 128 ' + p : ''}`] }],
  [/^deviceconfig system ntp-servers (?:primary|secondary)-ntp-server ntp-server-address (\S+)$/, m => [`ntp server ${m[1]}`]],
  [/^network dhcp interface (\S+) relay ip server (\S+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `ip helper-address ${m[2]}`]],
  [/^network dhcp interface \S+ relay ip enabled (yes|no)$/, () => []],
  [/^network virtual-router \S+ protocol ospf area \S+ interface (\S+) (hello-interval|dead-counts) (\d+)$/, (m, c) => { const i = IFN(c, m[1]); const h = c.ports[i]?.tm?.ohello ?? 10; return [`interface ${i}`, m[2] === 'hello-interval' ? `ip ospf hello-interval ${m[3]}` : `ip ospf dead-interval ${h * +m[3]}`] }],
  [/^network virtual-router \S+ protocol ospf area \S+ interface (\S+) bfd profile (\S+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, 'bfd interval 750 min_rx 750 multiplier 3', 'ip ospf bfd']],
  [/^network virtual-router \S+ protocol bgp peer-group \S+ peer \S+ (?:connection-options )?hold-time (\d+)$/, () => []],
  [/^network qos profile (\S+) aggregate-bandwidth egress-max (\d+)$/, (m) => ['policy-map PQ-' + m[1], 'class class-default', `shape average ${+m[2] * 1e6}`]],
  [/^network qos interface (\S+) (?:regular-traffic default-group )?qos-profile (\S+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `service-policy output PQ-${m[2]}`]],
  [/^network qos interface \S+ enabled yes$/, () => []],
];
const _pan = panStmt;
panStmt = function (c, w, del) { const r = setRules(PR, c, w, del); return r || _pan(c, w, del) };

/* ===================================================== Huawei VRP · H3C Comware (보기 기반) ===================================================== */
const VCK = v => +v >= 100 ? +v / 100 : +v;   // VRP STP 타이머는 1/100초 단위
const VRPR = {
  sys: [
    [/^stp mode (stp|rstp|mstp)$/, m => [`spanning-tree mode ${{ stp: 'pvst', rstp: 'rapid-pvst', mstp: 'mst' }[m[1]]}`]],
    [/^stp (?:instance \d+ )?priority (\d+)$/, (m, s, c) => [`spanning-tree vlan ${VLS(c)} priority ${m[1]}`]],
    [/^stp (?:instance \d+ )?root (primary|secondary)$/, (m, s, c) => [`spanning-tree vlan ${VLS(c)} root ${m[1]}`]],
    [/^stp bpdu-protection$/, () => ['spanning-tree portfast bpduguard default']],
    [/^stp timer (hello|forward-delay|max-age) (\d+)$/, (m, s, c) => [`spanning-tree vlan ${VLS(c)} ${{ hello: 'hello-time', 'forward-delay': 'forward-time', 'max-age': 'max-age' }[m[1]]} ${VCK(m[2])}`]],
    [/^undo stp enable$/, (m, s, c) => [`no spanning-tree vlan ${VLS(c)}`]],
    [/^stp enable$/, (m, s, c) => [`spanning-tree vlan ${VLS(c)}`]],
    [/^dhcp snooping enable$/, () => ['ip dhcp snooping']],
    [/^dhcp snooping enable vlan (.+)$/, m => [`ip dhcp snooping vlan ${m[1].replace(/ to /g, '-').replace(/ /g, ',')}`]],
    [/^dhcp enable$/, () => []],
    [/^isis (\d+)$/, (m, s) => { s.px = { v: 'isis', p: m[1] }; return ['router isis'] }],
    [/^mpls lsr-id (\S+)$/, (m, s, c) => { const n = Object.entries(c.loops).find(([, p]) => p.ip === m[1]); return n ? [`mpls ldp router-id Loopback${n[0]} force`] : [] }],
    [/^mpls$|^mpls ldp$/, (m, s) => { s.px = { v: 'mplsv' }; return [] }],
    [/^traffic classifier (\S+)(?: operator (and|or))?$/, (m, s, c) => { const Q = vq(c); Q.cls[m[1]] = Q.cls[m[1]] || { or: false, m: [] }; Q.cls[m[1]].or = m[2] === 'or'; s.px = { v: 'tc', n: m[1] }; return vqBuild(c) }],
    [/^traffic behavior (\S+)$/, (m, s, c) => { vq(c).beh[m[1]] = vq(c).beh[m[1]] || {}; s.px = { v: 'tb', n: m[1] }; return [] }],
    [/^traffic policy (\S+)$/, (m, s, c) => { vq(c).pol[m[1]] = vq(c).pol[m[1]] || []; s.px = { v: 'tp', n: m[1] }; return [] }],
    [/^snmp-agent community (read|write) (?:cipher )?(\S+)(?: acl (\S+))?$/, m => [`snmp-server community ${m[2]} ${m[1] === 'write' ? 'RW' : 'RO'}${m[3] ? ' ' + m[3] : ''}`]],
    [/^snmp-agent sys-info (location|contact) (.+)$/, m => [`snmp-server ${m[1]} ${m[2]}`]],
    [/^snmp-agent target-host trap address udp-domain (\S+) params securityname (?:cipher )?(\S+)(?: v2c)?.*$/, m => ['snmp-server enable traps', `snmp-server host ${m[1]} version 2c ${m[2]}`]],
    [/^snmp-agent usm-user v3 (\S+)(?: group (\S+))?$/, (m, s, c) => [`snmp-server group ${m[2] || 'VG-' + m[1]} v3 noauth`, `snmp-server user ${m[1]} ${m[2] || 'VG-' + m[1]} v3`]],
    [/^snmp-agent usm-user v3 (\S+) authentication-mode (sha|md5|sha2-256) (?:cipher )?(\S+)$/, (m, s, c) => { const u = c.snmp?.users?.[m[1]] || {}; const g = u.grp || 'VG-' + m[1]; return [`snmp-server group ${g} v3 ${u.priv ? 'priv' : 'auth'}`, `snmp-server user ${m[1]} ${g} v3 auth ${m[2].slice(0, 3)} ${m[3]}${u.priv ? ` priv aes 128 ${u.priv.key}` : ''}`] }],
    [/^snmp-agent usm-user v3 (\S+) privacy-mode (aes128|des56) (?:cipher )?(\S+)$/, (m, s, c) => { const u = c.snmp?.users?.[m[1]] || {}; const g = u.grp || 'VG-' + m[1]; return [`snmp-server group ${g} v3 priv`, `snmp-server user ${m[1]} ${g} v3${u.auth ? ` auth ${u.auth.alg} ${u.auth.key}` : ''} priv aes 128 ${m[3]}`] }],
    [/^snmp-agent(?: sys-info version .*)?$/, () => []],
    [/^ntp-service unicast-(?:server|peer) (\S+)(?: authentication-keyid (\d+))?.*$/, m => [`ntp server ${m[1]}${m[2] ? ' key ' + m[2] : ''}`]],
    [/^ntp-service refclock-master(?: (\d+))?$/, m => [`ntp master ${m[1] || 8}`]],
    [/^ntp-service authentication enable$/, () => ['ntp authenticate']],
    [/^ntp-service authentication-keyid (\d+) authentication-mode md5 (?:cipher )?(\S+)$/, m => [`ntp authentication-key ${m[1]} md5 ${m[2]}`]],
    [/^ntp-service reliable authentication-keyid (\d+)$/, m => [`ntp trusted-key ${m[1]}`]],
    [/^ntp-service source-interface (\S+)$/, (m, s, c) => [`ntp source ${IFN(c, m[1])}`]],
    [/^bfd$/, () => []],
  ],
  if: [
    [/^stp edged-port enable$/, () => ['spanning-tree portfast']],
    [/^stp root-protection$/, () => ['spanning-tree guard root']],
    [/^stp bpdu-protection$|^stp edged-port bpdu-protection$/, () => ['spanning-tree bpduguard enable']],
    [/^stp (?:instance \d+ )?cost (\d+)$/, m => [`spanning-tree cost ${m[1]}`]],
    [/^stp (?:instance \d+ )?port priority (\d+)$/, m => [`spanning-tree port-priority ${m[1]}`]],
    [/^vrrp vrid (\d+) virtual-ip (\S+)$/, m => [`vrrp ${m[1]} ip ${m[2]}`]],
    [/^vrrp vrid (\d+) priority (\d+)$/, m => [`vrrp ${m[1]} priority ${m[2]}`]],
    [/^vrrp vrid (\d+) preempt-mode timer delay \d+$/, m => [`vrrp ${m[1]} preempt`]],
    [/^undo vrrp vrid (\d+) preempt-mode$/, m => [`no vrrp ${m[1]} preempt`], 'neg'],
    [/^vrrp vrid (\d+) timer advertise (\d+)$/, m => [`vrrp ${m[1]} timers advertise ${m[2]}`]],
    [/^vrrp vrid (\d+) track interface (\S+) reduced (\d+)$/, (m, s, c) => [`vrrp ${m[1]} track ${IFN(c, m[2])} decrement ${m[3]}`]],
    [/^vrrp vrid (\d+) authentication-mode (?:md5|simple) (?:cipher )?(\S+)$/, m => [`vrrp ${m[1]} authentication ${m[2]}`]],
    [/^least active-linknumber (\d+)$/, m => [`port-channel min-links ${m[1]}`]],
    [/^max active-linknumber (\d+)$/, m => [`lacp max-bundle ${m[1]}`]],
    [/^lacp timeout fast$/, () => ['lacp rate fast']],
    [/^lacp priority (\d+)$/, m => [`lacp port-priority ${m[1]}`]],
    [/^dhcp select relay$/, () => []],
    [/^dhcp relay (?:server-ip|server-select) (\S+)$/, m => [`ip helper-address ${m[1]}`]],
    [/^dhcp snooping trusted$/, () => ['ip dhcp snooping trust']],
    [/^isis enable(?: \d+)?$/, () => ['ip router isis']],
    [/^isis cost (\d+)(?: (level-1|level-2))?$/, m => [`isis metric ${m[1]}${m[2] ? ' ' + m[2] : ''}`]],
    [/^isis circuit-level (level-1|level-2|level-1-2)$/, m => [`isis circuit-type ${m[1] === 'level-2' ? 'level-2-only' : m[1]}`]],
    [/^isis circuit-type p2p$/, () => ['isis network point-to-point']],
    [/^isis authentication-mode (?:md5|simple) (?:cipher )?(\S+)$/, m => [`isis password ${m[1]}`]],
    [/^isis timer hello (\d+)$/, m => [`isis hello-interval ${m[1]}`]],
    [/^isis timer holding-multiplier (\d+)$/, m => [`isis hello-multiplier ${m[1]}`]],
    [/^isis bfd enable$/, () => ['bfd interval 10 min_rx 10 multiplier 3', 'isis bfd']],
    [/^mpls$/, () => []], [/^mpls ldp$/, () => ['mpls ip']],
    [/^ospf timer hello (\d+)$/, m => [`ip ospf hello-interval ${m[1]}`]],
    [/^ospf timer dead (\d+)$/, m => [`ip ospf dead-interval ${m[1]}`]],
    [/^ospf bfd enable$/, () => ['bfd interval 10 min_rx 10 multiplier 3', 'ip ospf bfd']],
    [/^ospf bfd min-(?:tx|rx)-interval (\d+)(?: detect-multiplier (\d+))?$/, m => [`bfd interval ${m[1]} min_rx ${m[1]} multiplier ${m[2] || 3}`]],
    [/^traffic-policy (\S+) (inbound|outbound)$/, m => [`service-policy ${m[2] === 'inbound' ? 'input' : 'output'} ${m[1]}`]],
  ],
  isis: [
    [/^network-entity (\S+)$/, m => ['router isis', `net ${m[1]}`]],
    [/^is-level (level-1|level-2|level-1-2)$/, m => ['router isis', `is-type ${m[1] === 'level-2' ? 'level-2-only' : m[1]}`]],
    [/^cost-style (wide|narrow|compatible|wide-compatible)$/, m => ['router isis', `metric-style ${m[1] === 'narrow' ? 'narrow' : 'wide'}`]],
    [/^import-route (direct|static|ospf \d+|bgp)(?: level-(1|2|1-2))?$/, m => ['router isis', `redistribute ${m[1] === 'direct' ? 'connected' : m[1].split(' ')[0]}${m[2] ? ' level-' + m[2] : ''}`]],
    [/^silent-interface (\S+)$/, (m, s, c) => ['router isis', `passive-interface ${IFN(c, m[1])}`]],
    [/^area-authentication-mode (?:md5|simple) (?:cipher )?(\S+)$/, m => ['router isis', `area-password ${m[1]}`]],
    [/^domain-authentication-mode (?:md5|simple) (?:cipher )?(\S+)$/, m => ['router isis', `domain-password ${m[1]}`]],
    [/^set-overload$/, () => ['router isis', 'set-overload-bit']],
    [/^timer spf (\d+)(?: (\d+))?.*$/, m => ['router isis', `spf-interval ${m[1]} ${m[2] || 50}`]],
    [/^bfd all-interfaces enable$/, () => ['router isis', 'bfd all-interfaces']],
    [/^default-route-advertise$/, () => ['router isis', 'default-information originate']],
  ],
  tc: [[/^if-match dscp (.+)$/, (m, s, c) => { vq(c).cls[s.px.n].m.push({ dscp: m[1] }); return vqBuild(c) }], [/^if-match acl (\S+)$/, (m, s, c) => { vq(c).cls[s.px.n].m.push({ acl: m[1] }); return vqBuild(c) }], [/^if-match any$/, (m, s, c) => { vq(c).cls[s.px.n].m.push({ any: 1 }); return vqBuild(c) }]],
  tb: [[/^car cir (\d+).*$/, (m, s, c) => { vq(c).beh[s.px.n].car = +m[1]; return vqBuild(c) }], [/^remark dscp (\S+)$/, (m, s, c) => { vq(c).beh[s.px.n].dscp = m[1]; return vqBuild(c) }], [/^queue (ef|af) bandwidth (?:pct )?(\d+)$/, (m, s, c) => { vq(c).beh[s.px.n].q = { t: m[1], bw: +m[2], pct: /pct/.test(m[0]) }; return vqBuild(c) }], [/^gts cir (\d+).*$/, (m, s, c) => { vq(c).beh[s.px.n].gts = +m[1]; return vqBuild(c) }]],
  tp: [[/^classifier (\S+) behavior (\S+)$/, (m, s, c) => { const P0 = vq(c).pol[s.px.n]; if (!P0.some(q => q.c === m[1])) P0.push({ c: m[1], b: m[2] }); return vqBuild(c) }]],
  bgp: [
    [/^peer (\S+) reflect-client$/, (m, s, c) => [`router bgp ${c.bgp?.asn}`, `neighbor ${m[1]} route-reflector-client`]],
    [/^peer (\S+) timer keepalive (\d+) hold (\d+)$/, (m, s, c) => [`router bgp ${c.bgp?.asn}`, `neighbor ${m[1]} timers ${m[2]} ${m[3]}`]],
    [/^peer (\S+) bfd enable$/, (m, s, c) => [`router bgp ${c.bgp?.asn}`, `neighbor ${m[1]} fall-over bfd`]],
    [/^l2vpn-family evpn$/, (m, s) => { s.px = { v: 'evpn' }; return [] }],
  ],
  evpn: [[/^peer (\S+) enable$/, (m, s, c) => [`router bgp ${c.bgp?.asn}`, 'address-family l2vpn evpn', `neighbor ${m[1]} activate`]], [/^peer (\S+) reflect-client$/, (m, s, c) => [`router bgp ${c.bgp?.asn}`, `neighbor ${m[1]} route-reflector-client`]]],
  ospf: [[/^spf-schedule-interval (?:intelligent-timer )?(\d+)(?: (\d+))?(?: (\d+))?$/, (m, s, c) => [`router ospf ${c.ospf?.pid || 1}`, `timers throttle spf ${m[2] || m[1]} ${m[3] || 1000} ${m[1]}`]], [/^bfd all-interfaces enable$/, (m, s, c) => [`router ospf ${c.ospf?.pid || 1}`, 'bfd all-interfaces']]],
  mplsv: [[/^.*$/, () => []]],
};
const vq = c => c._vq || (c._vq = { cls: {}, beh: {}, pol: {} });
function vqBuild(c) { const Q = vq(c), L = []; for (const [n, C0] of Object.entries(Q.cls)) { L.push(`class-map ${C0.or ? 'match-any' : 'match-all'} ${n}`); for (const m of C0.m) L.push(m.any ? 'match any' : m.acl ? `match access-group name ${m.acl}` : `match dscp ${m.dscp}`); L.push('exit') }
  for (const [n, P0] of Object.entries(Q.pol)) { L.push(`no policy-map ${n}`, `policy-map ${n}`); for (const it of P0) { const b = Q.beh[it.b] || {}; L.push(`class ${it.c}`); if (b.q?.t === 'ef') L.push(b.q.pct ? `priority percent ${b.q.bw}` : `priority ${b.q.bw}`); else if (b.q) L.push(b.q.pct ? `bandwidth percent ${b.q.bw}` : `bandwidth ${b.q.bw}`); if (b.car) L.push(`police ${b.car * 1000} conform-action transmit exceed-action drop`); if (b.gts) L.push(`shape average ${b.gts * 1000}`); if (b.dscp) L.push(`set dscp ${b.dscp}`) } L.push('exit') }
  return L }
function viewRules(s, raw, c) {
  const vm = s.px?.v || (s.vm === 'if' ? 'if' : s.vm === 'sys' ? 'sys' : s.vm === 'bgp' ? 'bgp' : s.vm === 'ospf' ? 'ospf' : null); if (!vm) return null;
  const R = VRPR[vm]; if (!R) return null; let l = raw.trim(), neg = false; if (/^undo /i.test(l) && !/^undo (vrrp vrid \d+ preempt-mode|stp enable)$/i.test(l)) { neg = true; l = l.slice(5) }
  for (const [re, fn, flag] of R) { const m = l.match(re); if (!m) continue; let L = fn(m, s, c) || []; if (!L.length) return '';
    if (vm === 'if' || (vm !== 'sys' && s.px?.v !== 'isis' && !L[0].startsWith('router') && s.vctx?.ifn)) L = [`interface ${s.vctx?.ifn}`, ...L];
    if (neg && flag !== 'neg') L = NEG(L, true); return vOK(ios(s, L)) }
  return null
}
const _vrp = vrpCli;
vrpCli = function (s, t, c, line) {
  const raw = line.trim(), k = raw.split(/\s+/)[0]?.toLowerCase();
  if (s.px?.v) { if (/^(quit|q)$/i.test(raw)) { s.px = s.px.v === 'evpn' ? null : null; if (s.vm !== 'bgp') s.vm = 'sys'; return '' } if (/^return$/i.test(raw)) { s.px = null; return _vrp(s, t, c, line) } if (/^#$/.test(raw)) return ''; const r = viewRules(s, raw, c); if (r != null) return r; if (/^(dis|display|ping|tracert)/.test(k)) return _vrp(s, t, c, line); return vErr() }
  const r = viewRules(s, raw, c); if (r != null) { labChanged(t); return r } return _vrp(s, t, c, line)
};

/* ===================================================== Aruba AOS-CX · Dell OS10 (IOS 비슷 → 줄을 바꿔 넘김) ===================================================== */
const CXR = [
  [/^vrrp (\d+) address-family ipv4$/, m => `vrrp ${m[1]}`], [/^vrrp-group (\d+)$/, m => `vrrp ${m[1]}`],
  [/^address (\S+)(?: primary)?$/, m => `ip ${m[1]}`, 'fhrp'], [/^virtual-address (\S+)$/, m => `ip ${m[1]}`, 'fhrp'],
  [/^timers advertise (\d+)$/, m => `timers ${m[1]}`, 'fhrp'], [/^advertise-interval (?:centisecs )?(\d+)$/, m => `timers ${m[1]}`, 'fhrp'],
  [/^spanning-tree priority (\d+)$/, (m, c) => `spanning-tree vlan ${VLS(c)} priority ${+m[1] <= 15 ? +m[1] * 4096 : m[1]}`],
  [/^spanning-tree (?:rstp|mstp|instance \d+ |vlan \S+ )?priority (\d+)$/, (m, c) => `spanning-tree vlan ${VLS(c)} priority ${+m[1] <= 15 ? +m[1] * 4096 : m[1]}`],
  [/^spanning-tree mode (rstp|mstp|rapid-pvst|pvst)$/, m => `spanning-tree mode ${m[1] === 'rstp' ? 'rapid-pvst' : m[1] === 'mstp' ? 'mst' : m[1]}`],
  [/^spanning-tree$/, () => ''], [/^spanning-tree port-type admin-edge$|^spanning-tree port type edge$/, () => 'spanning-tree portfast'],
  [/^spanning-tree bpdu-guard(?: enable)?$|^spanning-tree bpduguard enable$/, () => 'spanning-tree bpduguard enable'], [/^spanning-tree root-guard(?: enable)?$|^spanning-tree guard root$/, () => 'spanning-tree guard root'],
  [/^lacp rate fast$/, () => 'lacp rate fast'], [/^lacp mode (active|passive)$/, () => ''],
  [/^ntp server (\S+)(?: key (\d+))?(?: iburst| prefer| vrf \S+)*$/, m => `ntp server ${m[1]}${m[2] ? ' key ' + m[2] : ''}`], [/^ntp enable$/, () => ''],
  [/^ntp authentication-key (\d+) md5 (?:plaintext |ciphertext )?(\S+)(?: trusted)?$/, m => `ntp authentication-key ${m[1]} md5 ${m[2]}`],
  [/^snmp-server community (\S+)(?: (ro|rw))?$/, m => `snmp-server community ${m[1]} ${(m[2] || 'ro').toUpperCase()}`],
  [/^snmp-server system-location (.+)$/, m => `snmp-server location ${m[1]}`], [/^snmp-server system-contact (.+)$/, m => `snmp-server contact ${m[1]}`],
  [/^snmp-server host (\S+) (?:trap|traps) version v?2c (?:community )?(\S+).*$/, m => `snmp-server host ${m[1]} version 2c ${m[2]}`],
  [/^dhcp-relay(?: \S+)?$|^ip dhcp-relay$/, () => ''], [/^ip dhcp snooping (?:trust)$/, () => 'ip dhcp snooping trust'],
  [/^ip ospf (hello-interval|dead-interval) (\d+)$/, m => `ip ospf ${m[1]} ${m[2]}`], [/^ip ospf bfd$/, () => 'ip ospf bfd'],
  [/^bfd interval (\d+) min_rx (\d+) multiplier (\d+)$/, m => `bfd interval ${m[1]} min_rx ${m[2]} multiplier ${m[3]}`],
];
const _cx = cxCli;
cxCli = function (s, t, c, line, d) { const l = line.trim(); for (const [re, fn, need] of CXR) { const m = l.match(re); if (!m || (need === 'fhrp' && s.mode !== 'config-if-fhrp')) continue; const out = fn(m, c); if (out === '') return ''; const o = labCliIOS(s, out); labChanged(t); return o } return _cx(s, t, c, line, d) };

/* ===================================================== ArubaOS-Switch (ProCurve) ===================================================== */
const pcIf = (s, c) => s.am === 'vlan' ? `Vlan${s.actx?.v}` : s.am === 'if' ? IFN(c, s.actx?.ps?.[0]) : null;
const PCR = [
  [/^spanning-tree$/, () => ['spanning-tree mode rapid-pvst']], [/^spanning-tree force-version (stp-compatible|rstp-operation|mstp-operation)$/, m => [`spanning-tree mode ${m[1] === 'stp-compatible' ? 'pvst' : m[1] === 'mstp-operation' ? 'mst' : 'rapid-pvst'}`]],
  [/^spanning-tree priority (\d+)$/, (m, s, c) => [`spanning-tree vlan ${VLS(c)} priority ${+m[1] * 4096}`]],
  [/^spanning-tree (\S+) (admin-edge-port|bpdu-protection|root-guard)$/, (m, s, c) => { const out = []; for (const p of String(m[1]).split(',')) out.push(`interface ${IFN(c, p)}`, { 'admin-edge-port': 'spanning-tree portfast', 'bpdu-protection': 'spanning-tree bpduguard enable', 'root-guard': 'spanning-tree guard root' }[m[2]]); return out }],
  [/^ip helper-address (\S+)$/, (m, s, c) => pcIf(s, c) ? [`interface ${pcIf(s, c)}`, `ip helper-address ${m[1]}`] : null],
  [/^vrrp vrid (\d+)$/, (m, s, c) => { s.pvr = { g: m[1], i: pcIf(s, c) }; return [] }],
  [/^virtual-ip-address (\S+)$/, (m, s) => s.pvr ? [`interface ${s.pvr.i}`, `vrrp ${s.pvr.g} ip ${m[1]}`] : null], [/^priority (\d+)$/, (m, s) => s.pvr ? [`interface ${s.pvr.i}`, `vrrp ${s.pvr.g} priority ${m[1]}`] : null],
  [/^(no )?preempt-mode$/, (m, s) => s.pvr ? [`interface ${s.pvr.i}`, `${m[1] ? 'no ' : ''}vrrp ${s.pvr.g} preempt`] : null], [/^enable$/, (m, s) => s.pvr ? [] : null], [/^router vrrp(?: enable)?$/, () => []],
  [/^snmp-server community "?([^"\s]+)"?(?: (operator|manager))?(?: (restricted|unrestricted))?$/, m => [`snmp-server community ${m[1]} ${m[2] === 'manager' && m[3] === 'unrestricted' ? 'RW' : 'RO'}`]],
  [/^snmp-server (location|contact) "?(.+?)"?$/, m => [`snmp-server ${m[1]} ${m[2]}`]],
  [/^snmp-server host (\S+) community "?([^"\s]+)"?.*$/, m => ['snmp-server enable traps', `snmp-server host ${m[1]} version 2c ${m[2]}`]],
  [/^sntp server priority \d+ (\S+)$|^ntp server (\S+)(?: iburst)?$/, m => [`ntp server ${m[1] || m[2]}`]], [/^(timesync (sntp|ntp)|sntp unicast|ntp enable|ntp unicast)$/, () => []],
  [/^ip dhcp-snooping$/, () => ['ip dhcp snooping']], [/^ip dhcp-snooping vlan (.+)$/, m => [`ip dhcp snooping vlan ${m[1].replace(/ /g, ',')}`]],
  [/^ip dhcp-snooping trust (\S+)$/, (m, s, c) => { const out = []; for (const p of m[1].split(',')) out.push(`interface ${IFN(c, p)}`, 'ip dhcp snooping trust'); return out }],
];
const _pc = pcCli;
pcCli = function (s, t, c, line) { const l = line.trim(); if (/^exit$/i.test(l) && s.pvr) { s.pvr = null; return '' } let neg = false, x = l; if (/^no /i.test(x)) { neg = true; x = x.slice(3) }
  for (const [re, fn] of PCR) { const m = x.match(re); if (!m) continue; const L = fn(m, s, c); if (L === null) break; if (!L.length) return ''; const e = ios(s, NEG(L, neg)); labChanged(t); return e.length ? `Invalid input: ${e[0]}` : '' } return _pc(s, t, c, line) };

/* ===================================================== Extreme EXOS ===================================================== */
const exV = (c, name) => { name = unq(name); const e = Object.entries(c.vlans).find(([, n]) => n === name); return e ? e[0] : /^\d+$/.test(name) ? name : null };
const EXR = [
  [/^configure stpd \S+ mode (dot1d|dot1w|mstp)$/, m => [`spanning-tree mode ${{ dot1d: 'pvst', dot1w: 'rapid-pvst', mstp: 'mst' }[m[1]]}`]],
  [/^configure stpd \S+ priority (\d+)$/, (m, c) => [`spanning-tree vlan ${VLS(c)} priority ${m[1]}`]],
  [/^configure stpd \S+ (hellotime|forwarddelay|maxage) (\d+)$/, (m, c) => [`spanning-tree vlan ${VLS(c)} ${{ hellotime: 'hello-time', forwarddelay: 'forward-time', maxage: 'max-age' }[m[1]]} ${m[2]}`]],
  [/^configure stpd \S+ ports edge-safeguard enable (\S+)(?: bpdu-restrict)?.*$/, (m, c) => m[1].split(',').flatMap(p => [`interface ${IFN(c, p)}`, 'spanning-tree portfast', 'spanning-tree bpduguard enable'])],
  [/^configure stpd \S+ ports restricted-role enable (\S+)$/, (m, c) => m[1].split(',').flatMap(p => [`interface ${IFN(c, p)}`, 'spanning-tree guard root'])],
  [/^disable stpd(?: \S+)?$/, (m, c) => [`no spanning-tree vlan ${VLS(c)}`]], [/^enable stpd(?: \S+)?$/, (m, c) => [`spanning-tree vlan ${VLS(c)}`]],
  [/^create vrrp vlan (\S+) vrid (\d+)$/, () => []],
  [/^configure vrrp vlan (\S+) vrid (\d+) add (\S+)$/, (m, c) => [`interface Vlan${exV(c, m[1])}`, `vrrp ${m[2]} ip ${m[3]}`]],
  [/^configure vrrp vlan (\S+) vrid (\d+) priority (\d+)$/, (m, c) => [`interface Vlan${exV(c, m[1])}`, `vrrp ${m[2]} priority ${m[3]}`]],
  [/^configure vrrp vlan (\S+) vrid (\d+) (preempt|dont-preempt)$/, (m, c) => [`interface Vlan${exV(c, m[1])}`, `${m[3] === 'preempt' ? '' : 'no '}vrrp ${m[2]} preempt`]],
  [/^configure vrrp vlan (\S+) vrid (\d+) advertisement-interval (\d+)(?: seconds)?$/, (m, c) => [`interface Vlan${exV(c, m[1])}`, `vrrp ${m[2]} timers advertise ${m[3]}`]],
  [/^configure vrrp vlan (\S+) vrid (\d+) authentication simple-password (\S+)$/, (m, c) => [`interface Vlan${exV(c, m[1])}`, `vrrp ${m[2]} authentication ${m[3]}`]],
  [/^enable vrrp(?: .*)?$/, () => []],
  [/^configure (?:bootprelay|dhcp-relay) add (\S+)$/, (m, c) => Object.keys(c.svis).filter(v => c.svis[v].ip).flatMap(v => [`interface Vlan${v}`, `ip helper-address ${m[1]}`])],
  [/^enable (?:bootprelay|dhcp-relay)(?: .*)?$/, () => []],
  [/^configure snmp add community (readonly|readwrite) (\S+)$/, m => [`snmp-server community ${unq(m[2])} ${m[1] === 'readwrite' ? 'RW' : 'RO'}`]],
  [/^configure snmp sys(location|contact) (.+)$/, m => [`snmp-server ${m[1]} ${unq(m[2])}`]],
  [/^configure snmp add trapreceiver (\S+) community (\S+).*$/, m => ['snmp-server enable traps', `snmp-server host ${m[1]} version 2c ${unq(m[2])}`]],
  [/^enable snmp access.*$/, () => []],
  [/^configure ntp server add (\S+)(?: key (\d+))?.*$/, m => [`ntp server ${m[1]}${m[2] ? ' key ' + m[2] : ''}`]], [/^enable ntp(?: vlan \S+)?$/, () => []],
  [/^configure ntp key (\d+) md5 (\S+)$/, m => [`ntp authentication-key ${m[1]} md5 ${m[2]}`, `ntp trusted-key ${m[1]}`]], [/^enable ntp authentication$/, () => ['ntp authenticate']],
  [/^configure ip-mtu .*|^enable mpls$|^enable mpls protocol ldp$|^configure mpls lsr-id .*$/, () => []],
  [/^configure mpls add vlan (\S+)$/, (m, c) => [`interface Vlan${exV(c, m[1])}`]], [/^enable mpls (?:ldp )?vlan (\S+)$/, (m, c) => [`interface Vlan${exV(c, m[1])}`, 'mpls ip']],
  [/^create isis area (\S+)$/, () => ['router isis']], [/^configure isis area \S+ add area-address (\S+)$/, (m, c) => { c._exa = m[1]; return c._exs ? ['router isis', `net ${m[1]}.${c._exs}.00`] : [] }],
  [/^configure isis area \S+ system-id (\S+)$/, (m, c) => { c._exs = m[1]; return c._exa ? ['router isis', `net ${c._exa}.${m[1]}.00`] : [] }],
  [/^configure isis add vlan (\S+) area \S+$/, (m, c) => [`interface Vlan${exV(c, m[1])}`, 'ip router isis']], [/^configure isis area \S+ is-type (level-1|level-2-only|both)$/, m => ['router isis', `is-type ${m[1] === 'both' ? 'level-1-2' : m[1]}`]], [/^enable isis(?: area \S+)?$/, () => []],
  [/^configure ospf vlan (\S+) timer \d+ \d+ (\d+) (\d+)$/, (m, c) => [`interface Vlan${exV(c, m[1])}`, `ip ospf hello-interval ${m[2]}`, `ip ospf dead-interval ${m[3]}`]],
  [/^configure ospf vlan (\S+) bfd on$/, (m, c) => [`interface Vlan${exV(c, m[1])}`, 'bfd interval 100 min_rx 100 multiplier 3', 'ip ospf bfd']],
  [/^configure sharing \S+ lacp (?:timeout|rate) (fast|short)$/, () => []],
];
const _ex = exCli;
exCli = function (s, t, c, line) { const l = line.trim().replace(/\s+/g, ' '); let neg = false, x = l; if (/^(unconfigure|delete) /i.test(x)) { neg = true; x = x.replace(/^(unconfigure|delete) /i, 'configure ') }
  for (const [re, fn] of EXR) { const m = x.match(re); if (!m) continue; const L = fn(m, c); if (!L.length) return ''; if (L[0].startsWith('interface Vlan') && /Vlannull|Vlanundefined/.test(L[0])) return '\nError: VLAN 이 없습니다'; const e = ios(s, NEG(L, neg)); labChanged(t); return e.length ? '\nError: ' + e[0] : '' } return _ex(s, t, c, line) };

/* ===================================================== MikroTik RouterOS ===================================================== */
const rosKV = toks => { const kv = {}; for (const x of toks) { const i = x.indexOf('='); if (i > 0) kv[x.slice(0, i)] = unq(x.slice(i + 1)) } return kv };
function rosMap(s, c, P, verb, kv) {
  const L = [];
  if (P === 'interface bridge' && (verb === 'set' || verb === 'add')) { if (kv['protocol-mode']) L.push(`spanning-tree mode ${{ stp: 'pvst', rstp: 'rapid-pvst', mstp: 'mst', none: 'pvst' }[kv['protocol-mode']] || 'rapid-pvst'}`); if (kv['protocol-mode'] === 'none') L.push(`no spanning-tree vlan ${VLS(c)}`); if (kv.priority) L.push(`spanning-tree vlan ${VLS(c)} priority ${parseInt(kv.priority)}`); if (kv['forward-delay']) L.push(`spanning-tree vlan ${VLS(c)} forward-time ${parseInt(kv['forward-delay'])}`); if (kv['max-message-age']) L.push(`spanning-tree vlan ${VLS(c)} max-age ${parseInt(kv['max-message-age'])}`); return L }
  if (P === 'interface bridge port' && kv.interface) { const i = IFN(c, kv.interface); L.push(`interface ${i}`); if (kv.edge === 'yes' || kv.edge === 'yes-discover') L.push('spanning-tree portfast'); if (kv['bpdu-guard'] === 'yes') L.push('spanning-tree bpduguard enable'); if (kv['restricted-role'] === 'yes') L.push('spanning-tree guard root'); if (kv['path-cost']) L.push(`spanning-tree cost ${kv['path-cost']}`); if (kv.trusted === 'yes') L.push('ip dhcp snooping trust'); return L.length > 1 ? L : [] }
  if (P === 'interface vrrp' && verb === 'add') { const nm = kv.name || 'vrrp1'; (c._rvr = c._rvr || {})[nm] = { i: IFN(c, kv.interface), g: kv.vrid || 1, pri: kv.priority || 100, pre: kv['preemption-mode'] !== 'no', adv: kv.interval, auth: kv.password }; return rosVr(c) }
  if (P === 'ip address' && verb === 'add' && kv.interface && c._rvr?.[kv.interface]) { c._rvr[kv.interface].vip = String(kv.address).split('/')[0]; return rosVr(c) }
  if (P === 'ip dhcp-relay' && verb === 'add' && kv.interface && kv['dhcp-server']) return [`interface ${IFN(c, kv.interface)}`, `ip helper-address ${kv['dhcp-server']}`];
  if (P === 'snmp' && verb === 'set') { if (kv.contact) L.push(`snmp-server contact ${kv.contact}`); if (kv.location) L.push(`snmp-server location ${kv.location}`); if (kv['trap-target']) L.push('snmp-server enable traps', `snmp-server host ${kv['trap-target']} version 2c ${kv['trap-community'] || 'public'}`); return L }
  if (P === 'snmp community' && (verb === 'add' || verb === 'set')) { const n = kv.name || 'public'; if (kv.addresses && kv.addresses !== '::/0' && kv.addresses !== '0.0.0.0/0') { const a = cidr(kv.addresses.includes('/') ? kv.addresses : kv.addresses + '/32'); L.push(`ip access-list standard RSNMP-${n}`, `permit ${a.ip} ${n2ip((~lenMask(a.len)) >>> 0)}`, 'exit') }
    if (kv['authentication-password'] || kv['security'] === 'private') { L.push(`snmp-server group RG-${n} v3 ${kv['encryption-password'] ? 'priv' : 'auth'}`, `snmp-server user ${n} RG-${n} v3 auth ${(kv['authentication-protocol'] || 'sha1').slice(0, 3)} ${kv['authentication-password']}${kv['encryption-password'] ? ` priv aes 128 ${kv['encryption-password']}` : ''}`); return L }
    L.push(`snmp-server community ${n} ${kv['write-access'] === 'yes' ? 'RW' : 'RO'}${kv.addresses && L.length ? ' RSNMP-' + n : ''}`); return L }
  if (P === 'system ntp client' && verb === 'set' && kv.servers) return kv.servers.split(',').map(x => `ntp server ${x}`);
  if (P === 'system ntp server' && verb === 'set' && kv.enabled === 'yes') return ['ntp master 4'];
  if (P === 'mpls ldp' && (verb === 'set' || verb === 'add') && kv['lsr-id']) { const n = Object.entries(c.loops).find(([, p]) => p.ip === kv['lsr-id']); return n ? [`mpls ldp router-id Loopback${n[0]} force`] : [] }
  if (P === 'mpls ldp interface' && verb === 'add' && kv.interface) return [`interface ${IFN(c, kv.interface)}`, 'mpls ip'];
  if (P === 'routing ospf interface-template' && (verb === 'add' || verb === 'set') && (kv['hello-interval'] || kv['dead-interval'] || kv['use-bfd'])) { for (const i of String(kv.interfaces || '').split(',').filter(Boolean)) { L.push(`interface ${IFN(c, i)}`); if (kv['hello-interval']) L.push(`ip ospf hello-interval ${parseInt(kv['hello-interval'])}`); if (kv['dead-interval']) L.push(`ip ospf dead-interval ${parseInt(kv['dead-interval'])}`); if (kv['use-bfd'] === 'yes') L.push('bfd interval 200 min_rx 200 multiplier 5', 'ip ospf bfd') } return L }
  if (P === 'queue simple' && verb === 'add' && kv['max-limit'] && kv.target) { const [up] = kv['max-limit'].split('/'); const i = IFN(c, kv.target); if (!c.ports[i]) return null; const n = 'RQ-' + (kv.name || i); return ['policy-map ' + n, 'class class-default', `police ${mbps(up)} conform-action transmit exceed-action drop`, 'exit', 'exit', `interface ${i}`, `service-policy output ${n}`] }
  return null
}
function rosVr(c) { const out = []; for (const v of Object.values(c._rvr || {})) if (v.vip && v.i) out.push(`interface ${v.i}`, `vrrp ${v.g} ip ${v.vip}`, `vrrp ${v.g} priority ${v.pri}`, v.pre ? `vrrp ${v.g} preempt` : `no vrrp ${v.g} preempt`, ...(v.adv ? [`vrrp ${v.g} timers advertise ${parseInt(v.adv)}`] : []), ...(v.auth ? [`vrrp ${v.g} authentication ${v.auth}`] : [])); return out }
const _ros = rosCli;
rosCli = function (s, t, c, line) { const raw = line.trim(); if (!raw || /^(quit|exit)$/.test(raw)) return _ros(s, t, c, line);
  let tk = rosTok(raw), path = [...(s.rp || [])]; if (tk[0]?.startsWith('/')) { path = []; const f = tk[0].slice(1); tk = f ? [f, ...tk.slice(1)] : tk.slice(1) }
  while (tk.length && !ROSV.has(tk[0]) && !tk[0].includes('=')) { const x = tk.shift(); if (x === '..') path.pop(); else path.push(x) }
  const verb = tk[0] || ''; if (!ROSV.has(verb)) return _ros(s, t, c, line); const kv = rosKV(tk.slice(1)); const fi = raw.match(/\[\s*find\s+interface\s*=\s*"?([^\]"\s]+)"?\s*\]/); if (fi && !kv.interface) kv.interface = fi[1];
  const L = rosMap(s, c, path.join(' '), verb, kv); if (L == null) return _ros(s, t, c, line); if (!L.length) return ''; const e = ios(s, L); labChanged(t); return e.length ? 'failure: ' + e[0] : '' };

/* ===================================================== FortiOS (config … end 블록) ===================================================== */
const FGT_EXTRA = ['system snmp community', 'system snmp sysinfo', 'system snmp user', 'router isis', 'system ntp', 'firewall shaper traffic-shaper', 'firewall shaping-policy', 'system stp', 'router bfd'];
const _fgtCli = fgtCli;
fgtCli = function (s, t, c, line) { const w = splitQ(line.trim()); if (w[0] === 'config' && !(s.fs || []).length) { const p = w.slice(1).join(' '); if (FGT_EXTRA.some(x => p === x)) { const F = fx(c); F[p] = F[p] || fCont(); s.fs = s.fs || []; s.fs.push({ t: 'config', path: p, cont: F[p] }); return '' } } return _fgtCli(s, t, c, line) };
const _fgtApply = fgtApply;
fgtApply = function (s, t, c) {
  const r = _fgtApply(s, t, c); const F = fx(c), L = [], V = (e, k) => unq((e?.set?.[k] || []).join(' '));
  for (const e of Object.values(F['system snmp community']?.edit || {})) { const n = V(e, 'name'); if (!n) continue; const hs = Object.values(e.sub?.hosts?.edit || {}).map(h => { const [a, m] = V(h, 'ip').split(/\s+/); return a ? (a.includes('/') ? a : `${a}/${m && maskLen(m) != null ? maskLen(m) : 32}`) : '' }).filter(Boolean);
    if (hs.length) { L.push(`ip access-list standard FSNMP-${n}`); for (const h of hs) { const a = cidr(h); if (a) L.push(`permit ${a.ip} ${n2ip((~lenMask(a.len)) >>> 0)}`) } L.push('exit') } L.push(`snmp-server community ${n} RO${hs.length ? ' FSNMP-' + n : ''}`); for (const h of hs) if (/\/32$/.test(h)) L.push('snmp-server enable traps', `snmp-server host ${h.split('/')[0]} version 2c ${n}`) }
  const si = F['system snmp sysinfo']; if (si) { if (V(si, 'location')) L.push(`snmp-server location ${V(si, 'location')}`); if (V(si, 'contact-info')) L.push(`snmp-server contact ${V(si, 'contact-info')}`) }
  for (const [u, e] of Object.entries(F['system snmp user']?.edit || {})) { const a = V(e, 'auth-pwd'), p = V(e, 'priv-pwd'); if (a) L.push(`snmp-server group FG-${u} v3 ${p ? 'priv' : 'auth'}`, `snmp-server user ${u} FG-${u} v3 auth ${(V(e, 'auth-proto') || 'sha').slice(0, 3)} ${a}${p ? ` priv aes 128 ${p}` : ''}`) }
  const nt = F['system ntp']; if (nt) { for (const e of Object.values(nt.sub?.ntpserver?.edit || {})) if (V(e, 'server')) L.push(`ntp server ${V(e, 'server')}${V(e, 'key-id') ? ' key ' + V(e, 'key-id') : ''}`); if (V(nt, 'server-mode') === 'enable') L.push('ntp master 4'); if (V(nt, 'authentication') === 'enable') L.push('ntp authenticate') }
  const is = F['router isis']; if (is) { L.push('router isis'); for (const e of Object.values(is.sub?.['isis-net']?.edit || {})) if (V(e, 'net')) L.push(`net ${V(e, 'net')}`); if (V(is, 'is-type')) L.push(`is-type ${{ 'level-1': 'level-1', 'level-2-only': 'level-2-only', 'level-1-2': 'level-1-2' }[V(is, 'is-type')] || 'level-1-2'}`); L.push('exit');
    for (const [n, e] of Object.entries(is.sub?.['isis-interface']?.edit || {})) if (V(e, 'status') !== 'disable') { L.push(`interface ${IFN(c, unq(n))}`, 'ip router isis'); if (V(e, 'metric-level2') || V(e, 'metric-level1')) L.push(`isis metric ${V(e, 'metric-level2') || V(e, 'metric-level1')}`); if (V(e, 'circuit-type')) L.push(`isis circuit-type ${V(e, 'circuit-type') === 'level-2' ? 'level-2-only' : V(e, 'circuit-type')}`); if (V(e, 'hello-interval-l2')) L.push(`isis hello-interval ${V(e, 'hello-interval-l2')}`); L.push('exit') } }
  for (const [n, e] of Object.entries(F['system interface']?.edit || {})) { const i = IFN(c, unq(n));
    for (const [g, v] of Object.entries(e.sub?.vrrp?.edit || {})) { L.push(`interface ${i}`); if (V(v, 'vrip')) L.push(`vrrp ${g} ip ${V(v, 'vrip')}`); if (V(v, 'priority')) L.push(`vrrp ${g} priority ${V(v, 'priority')}`); if (V(v, 'preempt') === 'disable') L.push(`no vrrp ${g} preempt`); if (V(v, 'adv-interval')) L.push(`vrrp ${g} timers advertise ${V(v, 'adv-interval')}`); L.push('exit') }
    if (V(e, 'dhcp-relay-service') === 'enable') for (const ip of V(e, 'dhcp-relay-ip').split(/\s+/).filter(Boolean)) L.push(`interface ${i}`, `ip helper-address ${ip}`, 'exit');
    if (V(e, 'bfd') === 'enable') { const b = +V(e, 'bfd-desired-min-tx') || 250; L.push(`interface ${i}`, `bfd interval ${b} min_rx ${+V(e, 'bfd-required-min-rx') || b} multiplier ${+V(e, 'bfd-detect-mult') || 3}`, 'exit') } }
  for (const [n, e] of Object.entries(F['router ospf']?.sub?.['ospf-interface']?.edit || {})) { const i = IFN(c, V(e, 'interface') || unq(n)); L.push(`interface ${i}`); if (V(e, 'hello-interval')) L.push(`ip ospf hello-interval ${V(e, 'hello-interval')}`); if (V(e, 'dead-interval')) L.push(`ip ospf dead-interval ${V(e, 'dead-interval')}`); if (V(e, 'bfd') === 'enable') L.push('ip ospf bfd'); L.push('exit') }
  const sh = F['firewall shaper traffic-shaper'], sp = F['firewall shaping-policy'];
  if (sh && sp) for (const [n, e] of Object.entries(sp.edit || {})) { const dst = V(e, 'dstintf').split(/\s+/)[0], ts = V(e, 'traffic-shaper'); const S0 = sh.edit?.[ts] || sh.edit?.[`"${ts}"`]; if (!dst || !S0) continue; const max = +V(S0, 'maximum-bandwidth'), unit = V(S0, 'bandwidth-unit') || 'kbps'; const bps = max * (unit === 'mbps' ? 1e6 : unit === 'gbps' ? 1e9 : 1e3);
    const svc = V(e, 'service').toLowerCase(); const pr = { http: 'http', https: 'https', ssh: 'ssh', dns: 'dns', sip: 'sip' }[svc];
    L.push(`class-map match-any FS-${n}`, pr ? `match protocol ${pr}` : 'match any', 'exit', `policy-map FSP-${dst}`, `class FS-${n}`, V(S0, 'priority') === 'high' ? 'priority' : `police ${bps} conform-action transmit exceed-action drop`, 'exit', 'exit', `interface ${IFN(c, dst)}`, `service-policy output FSP-${dst}`, 'exit') }
  if (L.length) ios(s, L);
  return r
};

/* ===================================================== Check Point Gaia (clish) ===================================================== */
const GR = [
  [/^add snmp community (\S+) (read-only|read-write)$/, m => [`snmp-server community ${unq(m[1])} ${m[2] === 'read-write' ? 'RW' : 'RO'}`]],
  [/^set snmp (location|contact) (.+)$/, m => [`snmp-server ${m[1]} ${unq(m[2])}`]], [/^set snmp agent (on|off)$/, () => []],
  [/^add snmp traps receiver (\S+) version v?2c? ?community (\S+)$/, m => ['snmp-server enable traps', `snmp-server host ${m[1]} version 2c ${unq(m[2])}`]],
  [/^add snmp usm user (\S+) security-level (authNoPriv|authPriv) auth-pass-type (\S+) auth-pass-phrase (\S+)(?: privacy-pass-type \S+ privacy-pass-phrase (\S+))?$/, m => [`snmp-server group GG-${m[1]} v3 ${m[5] ? 'priv' : 'auth'}`, `snmp-server user ${m[1]} GG-${m[1]} v3 auth ${m[3].toLowerCase().slice(0, 3)} ${m[4]}${m[5] ? ` priv aes 128 ${m[5]}` : ''}`]],
  [/^add ntp server (?:primary|secondary) (\S+) version \d+$/, m => [`ntp server ${m[1]}`]], [/^set ntp active (on|off)$/, () => []],
  [/^add bootp interface (\S+) relay-to (\S+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `ip helper-address ${m[2]}`]], [/^set bootp interface \S+ on$/, () => []],
  [/^add vrrp interface (\S+) monitored-circuit vrid (\d+) backup-address (\S+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `vrrp ${m[2]} ip ${m[3]}`]],
  [/^set vrrp interface (\S+) monitored-circuit vrid (\d+) priority (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `vrrp ${m[2]} priority ${m[3]}`]],
  [/^set vrrp interface (\S+) monitored-circuit vrid (\d+) hello-interval (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `vrrp ${m[2]} timers advertise ${m[3]}`]],
  [/^add vrrp interface (\S+) monitored-circuit vrid (\d+) monitor-interface (\S+) priority-delta (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `vrrp ${m[2]} track ${IFN(c, m[3])} decrement ${m[4]}`]],
  [/^set (?:ospf|ospf instance \S+) interface (\S+) (hello-interval|dead-interval) (\d+)$/, (m, c) => [`interface ${IFN(c, m[1])}`, `ip ospf ${m[2]} ${m[3]}`]],
];
const _gaia = gaiaCli;
gaiaCli = function (s, t, c, line) { const l = line.trim().replace(/\s+/g, ' '); let neg = false, x = l; if (/^delete /i.test(x)) { neg = true; x = x.replace(/^delete/i, 'add') }
  for (const [re, fn] of GR) { const m = x.match(re); if (!m) continue; const L = fn(m, c); if (!L.length) return ''; const e = ios(s, NEG(L, neg)); labChanged(t); return e.length ? 'CLINFR0409 ' + e[0] : '' } return _gaia(s, t, c, line) };

/* ===================================================== Cisco IOS-XR (블록식: router isis · mpls ldp · router hsrp/vrrp · router bfd) ===================================================== */
const xr = V4.xr; if (xr) { const _xcli = xr.cli; xr.cli = function (s, t, c, line) {
  const l = line.trim(), X = s.xr = s.xr || { stk: [] }; const top = X.stk.at(-1);
  if (/^(exit|!)$/i.test(l) && X.stk.length) { X.stk.pop(); return '' } if (/^(end|root)$/i.test(l) && X.stk.length) { X.stk = []; return _xcli(s, t, c, line) }
  const run = L => { const e = ios(s, L); labChanged(t); return e.length ? `!!% ${e[0]}` : '' }; let m;
  if ((m = l.match(/^router isis (\S+)$/))) { X.stk = [{ b: 'isis' }]; return run(['router isis']) }
  if ((m = l.match(/^mpls ldp$/))) { X.stk = [{ b: 'ldp' }]; return '' }
  if ((m = l.match(/^router (hsrp|vrrp)$/))) { X.stk = [{ b: m[1] }]; return '' }
  if ((m = l.match(/^router bfd$/))) { X.stk = [{ b: 'bfd' }]; return '' }
  if (!top) return _xcli(s, t, c, line);
  if (top.b === 'isis') { if ((m = l.match(/^net (\S+)$/))) return run(['router isis', `net ${m[1]}`]); if ((m = l.match(/^is-type (level-1|level-2-only|level-1-2)$/))) return run(['router isis', `is-type ${m[1]}`]); if ((m = l.match(/^interface (\S+)$/))) { X.stk.push({ b: 'isis-if', i: IFN(c, m[1]) }); return run([`interface ${IFN(c, m[1])}`, 'ip router isis']) } if (/^address-family/.test(l)) { X.stk.push({ b: 'af' }); return '' } if ((m = l.match(/^lsp-password .* (\S+)$/))) return run(['router isis', `area-password ${m[1]}`]); if (/^set-overload-bit/.test(l)) return run(['router isis', 'set-overload-bit']); return '' }
  if (top.b === 'isis-if') { if ((m = l.match(/^point-to-point$/))) return run([`interface ${top.i}`, 'isis network point-to-point']); if ((m = l.match(/^circuit-type (level-1|level-2-only|level-1-2)$/))) return run([`interface ${top.i}`, `isis circuit-type ${m[1]}`]); if ((m = l.match(/^hello-interval (\d+)$/))) return run([`interface ${top.i}`, `isis hello-interval ${m[1]}`]); if ((m = l.match(/^passive$/))) return run(['router isis', `passive-interface ${top.i}`]); if ((m = l.match(/^bfd fast-detect$/))) return run([`interface ${top.i}`, 'isis bfd']); if ((m = l.match(/^bfd minimum-interval (\d+)$/))) return run([`interface ${top.i}`, `bfd interval ${m[1]} min_rx ${m[1]} multiplier 3`]); if (/^address-family/.test(l)) { X.stk.push({ b: 'isis-if-af', i: top.i }); return '' } return '' }
  if (top.b === 'isis-if-af') { if ((m = l.match(/^metric (\d+)(?: level (1|2))?$/))) return run([`interface ${top.i}`, `isis metric ${m[1]}${m[2] ? ' level-' + m[2] : ''}`]); return '' }
  if (top.b === 'ldp') { if ((m = l.match(/^router-id (\S+)$/))) { const n = Object.entries(c.loops).find(([, p]) => p.ip === m[1]); return n ? run([`mpls ldp router-id Loopback${n[0]} force`]) : '' } if ((m = l.match(/^interface (\S+)$/))) return run([`interface ${IFN(c, m[1])}`, 'mpls ip']); if ((m = l.match(/^neighbor (\S+)(?::0)? password (?:clear |encrypted )?(\S+)$/))) return run([`mpls ldp neighbor ${m[1]} password ${m[2]}`]); return '' }
  if (top.b === 'hsrp' || top.b === 'vrrp') { if ((m = l.match(/^interface (\S+)$/))) { X.stk.push({ b: top.b + '-if', i: IFN(c, m[1]) }); return '' } return '' }
  if (/-if$/.test(top.b) && /^(hsrp|vrrp)/.test(top.b)) { if (/^address-family/.test(l)) { X.stk.push({ ...top }); return '' } if ((m = l.match(/^(?:hsrp|vrrp) (\d+)(?: version \d)?$/))) { X.stk.push({ b: top.b.split('-')[0] + '-g', i: top.i, g: m[1] }); return '' } return '' }
  if (/-g$/.test(top.b)) { const P0 = top.b.startsWith('hsrp') ? 'standby' : 'vrrp'; if ((m = l.match(/^address (\S+)$/))) return run([`interface ${top.i}`, `${P0} ${top.g} ip ${m[1]}`]); if ((m = l.match(/^priority (\d+)$/))) return run([`interface ${top.i}`, `${P0} ${top.g} priority ${m[1]}`]); if (/^preempt/.test(l)) return run([`interface ${top.i}`, `${P0} ${top.g} preempt`]); if ((m = l.match(/^timers (?:msec )?(\d+) (?:msec )?(\d+)$/)) && P0 === 'standby') return run([`interface ${top.i}`, `standby ${top.g} timers ${/msec/.test(l) ? 'msec ' + m[1] + ' msec ' + m[2] : m[1] + ' ' + m[2]}`]); if ((m = l.match(/^timer (?:msec )?(\d+)$/)) && P0 === 'vrrp') return run([`interface ${top.i}`, `vrrp ${top.g} timers advertise ${/msec/.test(l) ? 'msec ' + m[1] : m[1]}`]); if ((m = l.match(/^track (?:interface )?(\S+) (\d+)$/))) return run([`interface ${top.i}`, `${P0} ${top.g} track ${IFN(c, m[1])} ${m[2]}`]); if ((m = l.match(/^bfd fast-detect.*$/))) return run([`interface ${top.i}`, `${P0} ${top.g} bfd`]); return '' }
  if (top.b === 'bfd') return '';
  return _xcli(s, t, c, line) } }

/* ===================================================== Nokia SR OS (한 줄 전체 경로 · MD-CLI/클래식 공통 핵심) ===================================================== */
const sr = V4.sros; if (sr) { const _scli = sr.cli; const srIf = (c, n) => { n = unq(n); const A = c._sr?.ifs?.[n]; return A?.lo ? 'Loopback0' : A?.port ? IFN(c, A.port) : IFN(c, n) };
  const SRR = [
    [/^\/?configure router(?: "?Base"?)? isis(?: \d+)? (?:area-id|area-address) (\S+)$/, (m, c) => { c._sra = m[1]; return ['router isis', `net ${m[1]}.${sysIdOf(firstIp(c))}.00`] }],
    [/^\/?configure router(?: "?Base"?)? isis(?: \d+)? level-capability (level-1|level-2|level-1\/2|1|2|1\/2)$/, m => ['router isis', `is-type ${/^(level-)?1$/.test(m[1]) ? 'level-1' : /^(level-)?2$/.test(m[1]) ? 'level-2-only' : 'level-1-2'}`]],
    [/^\/?configure router(?: "?Base"?)? isis(?: \d+)? interface (\S+)$/, (m, c) => [`interface ${srIf(c, m[1])}`, 'ip router isis']],
    [/^\/?configure router(?: "?Base"?)? isis(?: \d+)? interface (\S+) interface-type point-to-point$/, (m, c) => [`interface ${srIf(c, m[1])}`, 'isis network point-to-point']],
    [/^\/?configure router(?: "?Base"?)? isis(?: \d+)? interface (\S+) level (1|2) metric (\d+)$/, (m, c) => [`interface ${srIf(c, m[1])}`, `isis metric ${m[3]} level-${m[2]}`]],
    [/^\/?configure router(?: "?Base"?)? isis(?: \d+)? interface (\S+) level \d hello-interval (\d+)$/, (m, c) => [`interface ${srIf(c, m[1])}`, `isis hello-interval ${m[2]}`]],
    [/^\/?configure router(?: "?Base"?)? ldp interface-parameters interface (\S+)(?: ipv4)?$/, (m, c) => [`interface ${srIf(c, m[1])}`, 'mpls ip']],
    [/^\/?configure router(?: "?Base"?)? interface (\S+) vrrp (\d+) backup (\S+)$/, (m, c) => [`interface ${srIf(c, m[1])}`, `vrrp ${m[2]} ip ${m[3]}`]],
    [/^\/?configure router(?: "?Base"?)? interface (\S+) vrrp (\d+) priority (\d+)$/, (m, c) => [`interface ${srIf(c, m[1])}`, `vrrp ${m[2]} priority ${m[3]}`]],
    [/^\/?configure router(?: "?Base"?)? interface (\S+) vrrp (\d+) message-interval (\d+)$/, (m, c) => [`interface ${srIf(c, m[1])}`, `vrrp ${m[2]} timers advertise ${m[3]}`]],
    [/^\/?configure router(?: "?Base"?)? interface (\S+) bfd (\d+) receive (\d+) multiplier (\d+)$/, (m, c) => [`interface ${srIf(c, m[1])}`, `bfd interval ${m[2]} min_rx ${m[3]} multiplier ${m[4]}`]],
    [/^\/?configure router(?: "?Base"?)? ospf(?: \d+)? area \S+ interface (\S+) (hello-interval|dead-interval) (\d+)$/, (m, c) => [`interface ${srIf(c, m[1])}`, `ip ospf ${m[2]} ${m[3]}`]],
    [/^\/?configure router(?: "?Base"?)? ospf(?: \d+)? area \S+ interface (\S+) bfd-liveness$/, (m, c) => [`interface ${srIf(c, m[1])}`, 'ip ospf bfd']],
    [/^\/?configure router(?: "?Base"?)? bgp group \S+ neighbor (\S+) cluster(?: cluster-id)? \S+$/, (m, c) => [`router bgp ${c.bgp?.asn}`, `neighbor ${m[1]} route-reflector-client`]],
    [/^\/?configure system time ntp server (\S+)(?: key (\d+))?.*$/, m => [`ntp server ${m[1]}${m[2] ? ' key ' + m[2] : ''}`]],
    [/^\/?configure system time ntp authentication-key (\d+) key (\S+) .*$/, m => ['ntp authenticate', `ntp authentication-key ${m[1]} md5 ${unq(m[2])}`, `ntp trusted-key ${m[1]}`]],
    [/^\/?configure system security snmp community (\S+) (r|rw|rwa)(?: version \S+)?$/, m => [`snmp-server community ${unq(m[1])} ${m[2] === 'r' ? 'RO' : 'RW'}`]],
    [/^\/?configure system (location|contact) (.+)$/, m => [`snmp-server ${m[1]} ${unq(m[2])}`]],
  ];
  sr.cli = function (s, t, c, line) { const l = line.trim(); for (const [re, fn] of SRR) { const m = l.match(re); if (!m) continue; const L = fn(m, c); const e = ios(s, L); labChanged(t); return e.length ? `MINOR: CLI ${e[0]}` : '' } return _scli(s, t, c, line) } }

/* IOS 와 비슷한 V4 방언(IOS-XR · ASA · FTD · RGOS · AW+ · DASAN · OS6 · VSP · ArubaOS · Alteon …): 새 기능 명령은 방언 전처리를 건너뛰고 IOS 엔진으로 */
const NEWCMD = /^(no )?(nat64 |router eigrp [a-z]|fhrp |ip community-list|crypto isakmp key \S+ address ipv6|standby \d+ ipv6|vrrp \d+ address-family|show nat64|ipv6 |route-map |delay \d|ping vrf |router ospfv3|show (isis ipv6|route-map|bgp vpnv6|bgp vrf)|ping ipv6|traceroute ipv6|show (ipv6|bgp ipv6)|ntp |snmp-server |spanning-tree |standby |vrrp |hsrp |track |router isis|ip router isis|isis |mpls ldp|mpls ip|class-map |policy-map |service-policy |bfd |ip ospf (hello|dead|bfd)|carrier-delay|lacp (rate|max-bundle|port-priority)|port-channel min-links|ip dhcp snooping|ip helper-address|evpn$|clock timezone|show (ntp|snmp|isis|clns|bfd|standby|vrrp|track|spanning-tree|policy-map|class-map|mpls ldp|mpls forwarding|ip dhcp snooping|clock|bgp l2vpn))/i;
const MYMODES = new Set(['config-if-vrrp6', 'config-eigrp-n', 'config-eigrp-af6', 'config-eigrp-afif', 'config-eigrp-topo', 'config-eigrp-af4', 'config-eigrp-afif4', 'config-eigrp-topo4', 'config-isis-vrf', 'config-isis-vrf-af6', 'config-rtr-eigrp6', 'config-isis-af6', 'config-route-map', 'config-rtr-ospf6', 'config-rtr-rip6', 'config-acl6', 'config-dhcp6', 'config-router-isis', 'config-cmap', 'config-pmap', 'config-pmap-c', 'config-if-fhrp', 'config-evpn', 'config-evpn-evi']);
for (const [k, sp] of Object.entries(V4)) { if (!sp.engine && k !== 'xr') continue; const f0 = sp.cli; sp.cli = function (s, t, c, line) { const l = line.trim(); const xrBlk = k === 'xr' && (s.xr?.stk?.length || /^(router (isis|hsrp|vrrp|bfd)|mpls ldp$)/i.test(l)); if (!xrBlk && (MYMODES.has(s.mode) || NEWCMD.test(l))) { if (/^(do\s+)?show /i.test(l) && s.mode !== 'exec') return labCliIOS({ ...s, mode: 'exec' }, l.replace(/^do\s+/i, '')); const o = labCliIOS(s, normIOS(l, 'ios')); labChanged(t); return o } return f0(s, t, c, line) } }

window.PROTO_VENDOR_RULES = { JR, VR, PR, VRPR, CXR, PCR, EXR, GR };
window.PROTO_VENDOR_MAP = { junos: JR.length, vyos: VR.length, panos: PR.length, vrp: Object.values(VRPR).flat().length, aoscx: CXR.length, arubasw: PCR.length, exos: EXR.length, gaia: GR.length };
})();
