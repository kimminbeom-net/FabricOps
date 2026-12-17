# FabricOps

[한국어](README.md) | **English**

**Multi-vendor network monitoring · safe change management · fault-injection lab**

![FabricOps monitoring map](docs/images/map.png)

See your devices on a map, get alerted the moment something fails, narrow down the cause, and run changes only after approval.
A **simulation lab, fully separated from monitoring**, lives in the same UI, so you can practice incident response and test AI fault prediction without touching real equipment.

> **How this was built** — I built this project with the help of an AI tool (Claude). I defined the requirements, made the design decisions, and verified the behavior myself. What was verified and what was not is listed separately in [Verification status](#verification-status).

---

## Contents

1. [At a glance](#at-a-glance)
2. [Background](#background)
3. [Key features](#key-features)
4. [Safety principles](#safety-principles)
5. [Fault learning and AI](#fault-learning-and-ai)
6. [Verification status](#verification-status)
7. [Quick start](#quick-start)
8. [Limitations and next steps](#limitations-and-next-steps)
9. [License](#license)

---

## At a glance

| Item | Description |
|---|---|
| What it is | A network device monitoring web app (map · alarms · console · change management · config compliance) |
| Devices | Catalog of 34 vendors / 298 models. Focused on Cisco IOS and NX-OS; syntax support for Arista, Juniper, Huawei, H3C, Aruba, Fortinet and others |
| Integrations | Zabbix, SNMP v2c, Syslog, NetFlow/sFlow, PNETLab · EVE-NG, Slack · Teams · Discord · Telegram · email · webhooks |
| Tech | Python (FastAPI · asyncssh · httpx) · plain JavaScript (no build tools) · xterm.js |
| Run | Double-click the Windows `.bat`, or Docker Compose |
| Design | Changes run **after approval**, AI is **read-only** and only suggests, fault injection is **lab-only** |

---

## Background

This started from the team project **PacketON — Saegil Distribution smart distribution network build-out and upgrade**, where I was **PM and team leader**. I personally built the **HQ office (OA) network, the Internet edge, the VPN edge, and the WEB / WAS / DB servers**, and I also managed operations for the whole team topology (HQ, private/public data centers, logistics centers, branch VPNs, regional office, cloud).

After the build, looking at the network from the operator's side, one question remained: **"What does the person running this network do next?"** I continued on my own to answer the operations-phase questions I had listed.

| What the project covered | Remaining operations question | What I built in FabricOps |
|---|---|---|
| Verified redundancy by powering devices off | Can failures be reproduced **safely and repeatedly** to practice response? | Separated simulation lab, PNET integration, lab fault injection |
| Central monitoring + automatic failure email | How do I see the blast radius without alert storms from downstream devices? | Root-cause grouping, isolation scope, multi-channel alerts and escalation |
| Ansible config backup · Syslog collection | How do I connect backups to change detection, approval and rollback, and narrow causes from logs? | Config change detection, change plan → approval → verify → rollback, incident reports |
| ACLs · least privilege · management network separation | Can the ops tool itself follow the same principles? | AI is read-only, approval before change, audit log, fault injection only in the lab |
| Manual post-build checks | Can I spot signs **before** a failure? | Log precursor learning, replay evaluation, SNMP metric signals |

> The "remaining operations question" column is my own framing of what was outside the project's scope. It is not an assessment of the project's results.

---

## Key features

**Monitoring**
- Network map with device icons, link types, zones, status colors and isolation scope
- 10-second ICMP + management-port checks, failure only after consecutive misses (to avoid false alarms), maintenance mode
- Browser push, Slack · Teams · Discord · Telegram · email · webhooks, escalation
- Root-cause grouping: devices cut off by an upstream failure are folded under "cause X"
- Collectors: Zabbix, SNMP v2c (CPU · memory · interfaces), Syslog (UDP), NetFlow v5/v9 · IPFIX · sFlow

**Operations**
- Web console (SSH · Telnet) with per-device tabs and frequently used commands per vendor
- Daily config backup, change detection, standard compliance checks (no Telnet, SSH v2, NTP, AAA, …)
- Change management: change plan (apply · rollback · verify commands) → admin approval → pre-backup → apply → verify → rollback, every step logged
- Bulk commands across up to 500 selected devices: read-only `show` commands for operators; configuration commands for admins only, with error detection and audit logging
- Topology editor: drag from **8-direction connection handles** to link devices, set ports on both ends, manage interfaces (IP · MAC), and generate commands as a **change request**
- Map display rule: **interface names** (e.g. Gi1/0/1) are shown on links; **IP and MAC are shown only when a device is clicked**
- Asset / IP / vulnerability tracking, handover notes, calendar and Notion sync

**Simulation lab (fully separated from monitoring)**
- A separate workspace to add devices, connect them, configure them and test traffic
- Real computation: STP, VLAN/trunk, EtherChannel, OSPF · EIGRP · BGP · IS-IS, HSRP/VRRP, NAT, ACL, QoS, MPLS/EVPN, timers and convergence
- Vendor CLIs: Cisco IOS · NX-OS, Arista, Junos, Huawei VRP, H3C Comware and more
- Packet trace showing path, ACL, NAT and ARP at each hop

**PNETLab · EVE-NG integration**
- Import lab nodes, links and consoles onto the map and connect to the real consoles
- PNETLab 4.x import works by pasting the browser's `topology` JSON (no authentication is automated)

**AI operations (built-in learning engine, nothing sent externally)**
- Risk checks (single points of failure, weak configs, external exposure), what-if failure impact, log pattern learning, similar-incident search, precursor warnings, and approved-playbook execution only

---

## Safety principles

The ops tool should never become the cause of an outage, so these rules are enforced in code.

| Principle | Implementation |
|---|---|
| **Approval path by default** | Formal changes (change plans, topology edits, AI suggestions) wait for admin approval, then pre-backup → apply → verify. Exceptions are direct actions by privileged users (admin bulk config, web console), which run without approval but with **permission limits, input validation and audit records** |
| **AI is read-only** | AI uses only a read-only command allowlist and only suggests changes. Auto-execution is limited to playbooks pre-approved by an admin (off by default) |
| **External AI blocked** | Not selectable from the UI. Only enabled by a server environment variable; the API key is read only from the environment |
| **Fault injection in the lab only** | Admin only · lab (PNET/EVE) topology and lab nodes only · typed confirmation `LAB` · one at a time. Recovery commands always run, never `write memory`, stops and alerts if recovery fails |
| **Secret protection** | Device credentials in `data/credentials.json`, SNMP community in a separate file (mode 600), never shown in UI, API or audit logs; only password hashes are stored |
| **Access control** | Binds to `127.0.0.1` by default, roles (admin / operator / viewer), login lockout, optional 2FA, session expiry |
| **Input defense** | Command / regex / address validation, SSRF protection, cloud-metadata addresses blocked |

---

## Fault learning and AI

```
56 scenarios ──▶ synthetic logs ──▶ built-in AI learning ──▶ replay evaluation (on unseen data)
      │            (with labels)             ▲
      └──▶ lab fault injection (PNET node) ──▶ real logs + labels ─┘   ← real evidence comes from here
```

- **56 scenarios** (link · L2 · routing · redundancy · device · security · change · NX-OS) with precursor → failure → follow-up logs and cause / action / prevention labels
- **Synthetic learning** counts at 50% weight, is marked "synthetic" in the UI and can be deleted separately
- **Replay evaluation** replays logs in time order and computes hit rate, lead time, false alarms and learning curve (`cold` / `warm` / `frozen`)
- **Lab fault injection**: 8 scenarios (interface down/flap, duplex, STP root, OSPF · EIGRP · BGP, static route) applied to PNET nodes, saved with labels
- **SNMP collection**: CPU, memory and interface errors feed both threshold alarms and AI precursor learning

**Measured results (synthetic logs, unseen data, threshold 0.5, 70k lines · 24 devices · 45 days)**

| Training size | Hit rate | Warnings that were correct | False alarms |
|---|---|---|---|
| 70k lines | ~23–26% | ~86% | ~1 per day |
| 140k+ lines | ~24–28% | ~86% | ~1.2–1.3 per day |

> **How to read these numbers:** they were measured on **logs I generated myself**. The message formats imitate Cisco logs but were not collected from real equipment, and the probabilities and timing of precursors are my own assumptions. They show that **the engine learns the scenario structure, not accuracy on a real network.** Real evidence requires replay evaluation on logs from lab fault injection and real syslog records. Gains stop after about 140k lines because many failures leave no precursor in the logs at all.

---

## Verification status

**Confirmed by the author in a real PNETLab lab** (using the real team topology)

| Area | What was checked |
|---|---|
| Lab import | Imported PNETLab nodes, links and console info onto the monitoring map |
| Device config and access | Connected to real nodes and confirmed configuration was applied |
| Monitoring | Node status reflected on the map and in alarms |
| Failure and status checks | State changes and alarms during failure situations |

PNETLab nodes are virtual images, so this is **kept separate from behavior on physical devices.**

**Checked during development (mock devices and independent-implementation comparison)**

| Area | Method | Result |
|---|---|---|
| SNMP codec / collector | Compared against a mock agent built with pysnmp; GET packets were byte-identical to the independent encoder | 36/36 |
| Lab fault injection | Mock console: rejects real topologies / missing confirmation / command injection, fault → recovery order, recovery-failure alert | 23/23 (browser 8/8) |
| Built-in AI | Patterns, cases, precursors, playbooks, import, synthetic separation | 44/44 |
| Vendor commands | 8 vendors on mock consoles | 42/42 |
| Interface editing / change request | Device add, ports, command generation, approval flow | 26/26 |
| Map editing | Browser test: 8-direction handles → drag link → set ports → port labels; IP/MAC only on click | 13/13 |
| Security (live server) | Unauthenticated calls to 9 APIs, cross-origin login, repeated bad passwords, path traversal | all blocked (401 / 403 / 423 / 404), security headers present |
| Security (static) | `pip-audit` and `bandit` (as of 2026-12-16) | no known vulnerabilities; bandit findings were false positives |

**Not verified**

| Area | Status |
|---|---|
| **Physical devices** (fault injection · change execution · SNMP) | **Unverified.** Start with a read-only account and watch the first change |
| **Automated fault injection and SNMP on PNET nodes** | **Unverified** (added in v16.9; tested only with mock consoles / agents) |
| **AI accuracy on real logs** | **Not measured** (synthetic-log numbers only) |
| Real SNMP agents (net-snmp, etc.), non-Cisco CPU / memory | Unverified |
| Command syntax of non-Cisco vendors | Reviewed against documentation only |
| Real Ollama / Anthropic API calls | Unverified |

---

## Quick start

**Windows**
1. Install Python 3.12 (`start-fabricops.bat` tries winget if it is missing)
2. Double-click `start-fabricops.bat`. On first run it installs packages and asks for an **admin password** (hidden input, only the hash is stored)
3. Open `https://127.0.0.1:8080` in a browser
4. Autostart: `install-autostart.bat` · forgot password: `start-fabricops.bat /resetpw`

**Docker**
```bash
cp .env.example .env
python3 -c "import secrets;print(secrets.token_hex(32))"   # → SECRET_KEY
vi .env                                                      # set ADMIN_PASSWORD and SECRET_KEY
docker compose up -d --build
```

Put device credentials in `data/credentials.json` (see `data/credentials.example.json`) and **start with read-only accounts**.
The default topology that opens first is **demo data, not real devices.**

More details: [docs/FEATURES.md](docs/FEATURES.md) (Korean) · [docs/REPORT_v16.md](docs/REPORT_v16.md) (Korean)

---

## Limitations and next steps

**Limitations**
- Not yet verified on physical devices. PNET lab monitoring and access were confirmed; automated fault injection and SNMP have not yet been run on PNET.
- AI accuracy is measured on synthetic logs, and many failures leave no precursor in logs, so no amount of learning can catch them.
- Fault injection supports Cisco IOS / NX-OS nodes and 8 scenarios only.
- SNMP is v2c only (no v3, community in plain text). Use it with an ACL inside the management network.
- Some server-generated text (scenario cause / action sentences, error messages) stays in Korean in English mode.

**Next steps**
1. Collect **real logs + labels** with automated fault-injection campaigns on a PNET lab
2. Run replay evaluation on them, compare with the synthetic results, tune the engine
3. Try read-only monitoring of real equipment
4. Add SNMP v3 and non-Cisco CPU / memory collection

---

## License

**[PolyForm Noncommercial License 1.0.0](LICENSE)** · Copyright (c) 2026 Minbeom Kim

| Allowed | Requires permission |
|---|---|
| Reading the code, learning, personal use, nonprofit, education and research use | Company work, paid services, resale and other **commercial use** |

Commercial licensing inquiries: **2722kim@naver.com**

Third-party components (xterm.js, Pretendard font, Python packages) follow their own licenses → [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

> Always validate in a lab before applying to a production network.
