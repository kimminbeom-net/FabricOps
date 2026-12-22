# FabricOps

[한국어](README.md) | **English**

[![tests](https://github.com/kimminbeom-net/FabricOps/actions/workflows/tests.yml/badge.svg)](https://github.com/kimminbeom-net/FabricOps/actions/workflows/tests.yml)

A web tool that monitors network devices on a map and manages configuration changes through approval, backup, verification and rollback.
It also includes a simulation lab for practicing failures without touching real equipment, and a rack design view for planning equipment layout, power and cabling in a server room rack.

![FabricOps monitoring map](docs/images/map.png)

I used an AI tool (Claude) during implementation. I defined the requirements, made the design decisions and checked the behavior myself. What I verified, and how far, is separated in [Verification](#verification).

## Contents

1. [At a glance](#at-a-glance)
2. [Why I built it](#why-i-built-it)
3. [Features](#features)
4. [Architecture](#architecture)
5. [How a change gets applied](#how-a-change-gets-applied)
6. [SNMP polling](#snmp-polling)
7. [Safety rules](#safety-rules)
8. [Data storage](#data-storage)
9. [Scope](#scope)
10. [About the AI](#about-the-ai)
11. [Verification](#verification)
12. [Getting started](#getting-started)
13. [Limitations and next steps](#limitations-and-next-steps)
14. [License](#license)

## At a glance

| Item | Details |
|---|---|
| Type | Web tool for network monitoring and change management (personal project) |
| What it does | Device status checks, alerts, config backup, change approval, config and vulnerability checks, scheduling and handover, failure simulation, rack design |
| Integrations | SNMP v2c, syslog, NetFlow, sFlow, PNETLab, EVE-NG, Zabbix (optional), Notion (optional), NVD vulnerability lookup |
| Devices | Centered on Cisco IOS and NX-OS. The simulation lab also has CLIs for Arista, Junos, Huawei and others |
| Runs on | One server, Windows or Docker |
| Stack | Python 3.12, FastAPI, asyncssh, httpx, JavaScript (no build tools), three.js (rack 3D) |
| Verified level | Checked up to a PNETLab lab. Not yet checked on physical devices |

## Why I built it

I was the PM and team lead of the team project PacketON (building and upgrading a smart distribution network for Saegil Distribution).
I built the HQ office network, the internet edge, the VPN edge and the WEB/WAS/DB servers myself, and managed the operations of the whole team topology.

After the build was done, the problems that the person running this network would face next were still open. FabricOps is my attempt to solve them one by one.

| Operational problem | FabricOps' answer |
|---|---|
| You cannot practice failures on real equipment | Simulation lab separated from monitoring, PNETLab integration |
| When an upstream device dies, alerts flood in | Group them under one root cause, show the affected range |
| Config backup and change approval are disconnected | Change plan, approval, verification and rollback in one flow |
| Early signs of a failure get missed | Log precursor learning, replay evaluation |

The default example topology is demo data based on the PacketON diagram. It is not real equipment information.

## Features

| Area | What it does |
|---|---|
| Monitoring | Device status, links, zones and impact range on a map<br>ICMP and management-port checks every 10 seconds by default, declaring an outage only after 2 consecutive failures (interval and count are set by environment variables)<br>Alerts and escalation through Slack, Teams, Discord, Telegram, email and webhooks<br>Downstream devices cut off by an upstream failure are grouped into one cause<br>A "check now" list on the dashboard that puts outages, unacknowledged alarms, overloads and devices in maintenance in priority order. A wallboard view for wall monitors<br>Incident reports that put each outage, its cascading impact, the last config change and change job, and syslog on one timeline, with cause, action and prevention notes |
| Operations | SSH and Telnet console in the browser<br>Daily config backup, alerts on changed lines<br>Run the same command on many devices (read commands for operators, config commands for admins only)<br>Auto discovery that reads CDP and LLDP neighbors to find devices and links (with port names) missing from the map, so you can pick and add them<br>Asset records per device: serial, install date and maintenance contract expiry. Expiry shows on the dashboard from 60 days before |
| Map editing | Drag a device's 8-direction handles to connect links and assign ports<br>IP and MAC appear only when you click a device |
| Analysis and checks | Standard config checks that compare the latest backups with rules (no Telnet, SSH v2, NTP, AAA and others) in a device-by-rule table. Rules can be added as regular expressions<br>OS versions and life cycle (EoS, EoL, recommended version), with NVD public vulnerability (CVE) lookup<br>IP management that collects management IPs and interface addresses from config backups to show usage per subnet, duplicate IPs and free IPs<br>Traffic: NetFlow v5/v9, IPFIX and sFlow collection with top talkers, sources, destinations, ports and protocols (kept for 2 hours) |
| Work | Calendar with month, week, day and list views and repeating events. Devices in a work event go into maintenance mode automatically for that time, contract expiry and end-of-life dates appear on their own, and on-call shifts are tracked<br>Two-way sync with a Notion database (every 1 to 30 minutes; the later edit wins)<br>Change management: change plan, approval, backup, apply, verify and rollback ([How a change gets applied](#how-a-change-gets-applied))<br>Handover notes with @name mentions, alarm owners, and personal alert channels per person |
| Rack design | Drag racks onto a server room floor plan, and drag equipment from a catalog (about 60 models) onto the front or rear of a rack<br>Drag a port onto another port to connect a cable; click a connected port to disconnect it. Add or remove port groups per device<br>5-stage validation (bounds, U overlap and depth, power and A/B redundancy, cable type and length, cooling and weight) with one-click fixes<br>3D view with mounting rails to EIA-310 dimensions, cables routed through horizontal managers and side lanes, and moving up and down while zoomed in<br>Export front/rear SVG, wiring diagram, BOM CSV, labels and an inspection report. Link a rack item to a monitored device and its outage shows on the rack LED |
| In-house AI | A chat that opens from any screen. It finds evidence in device status, incident reports, changes, handover notes, config backups and uploaded documents, and answers with numbered sources<br>Uses an in-house model server (Ollama) only and rejects models that run externally. Nothing to install on staff PCs<br>**AI summary** on the dashboard: separates root failures from devices cut off by them and adds the config changes and logs just before. The current screen can also be used as evidence<br>Button guide: ask how to do something and it opens the screen and marks the button to press (55 guides, no model involved)<br>Add vendor documents (PDF) and Korean questions find the English source with page numbers<br>Field-term glossary, secret masking, one-at-a-time queue, flags for IPs not found in the evidence, accuracy test ([docs/ASSIST.md](docs/ASSIST.md), Korean) |
| Simulation lab | Computes STP, VLAN, OSPF, BGP, HSRP, NAT and ACL in a space separate from monitoring<br>Per-vendor CLI<br>Packet trace showing the path, ACL and NAT at each hop |
| Integration and learning | Import PNETLab and EVE-NG labs onto the map and open the real consoles<br>56 failure scenarios, fault injection into lab nodes (8 scenarios)<br>Built-in statistical engine that learns log patterns and pre-failure signs, plus replay evaluation |
| Interface | Menu in 6 collapsible groups (Monitor, Operations, Analysis, Work, Design & lab, System)<br>Ctrl K search (devices, IPs, vendors, commands) and keyboard shortcuts, English UI, phone layout |

![FabricOps rack design](docs/images/rack.png)

Catalog dimensions and power figures are reference values. Check them against the vendor's datasheet and edit them per device before real use.

The full feature list is in [docs/FEATURES.md](docs/FEATURES.md) (Korean).

## Architecture

```mermaid
flowchart LR
    U["Browser"] -- "HTTPS, WebSocket" --> S["FabricOps server"]
    D["Network devices"] -- "ICMP, SNMP, Syslog, Flow" --> S
    Z["Zabbix (optional)"] -. "API" .-> S
    S -- "SSH, Telnet (after approval)" --> D
    S -- "Console (lab-only fault injection)" --> L["PNETLab, EVE-NG nodes"]
    S --- F[("data folder")]
```

| File | Role |
|---|---|
| `backend/app.py` | Authentication, monitoring, alarms, topology, console |
| `backend/ext.py` | Change management, config checks, backup |
| `backend/agent.py` | Risk checks, what-if, AI agent (optional) |
| `backend/brain.py` | Built-in statistical engine |
| `backend/snmp.py` | SNMP v2c collector |
| `backend/prom.py` | Prometheus-format export ([details](docs/METRICS.md), Korean) |
| `backend/metrics_db.py` | SNMP metric and map status-history storage (SQLite) |
| `backend/oids.json`, `oidcfg.py` | SNMP OID config and vendor profiles ([guide](docs/OIDS.md), Korean) |
| `backend/rack.py` | Storage, permissions and edit-conflict checks for racks, equipment and cables |
| `backend/assist.py`, `kb.py` | In-house AI: model server, failure evidence, queue, answer checks, accuracy test / in-house record search and secret masking |
| `backend/library.py`, `docparse.py`, `howto.py` | Vendor document search (SQLite FTS5) / PDF reading in a separate process / button guide |
| `backend/knowledge/` | In-house AI base knowledge (586 topics: fundamentals, config examples, network, security, wireless, data center, VMware, servers, cloud, Korean vendors and regulations, automation, log messages, field checklists, design and operations), a page index of 54 vendor documents, field terms, 68 test questions |
| `frontend/js/rackcore.js` | Rack engine (validation, auto placement, BOM, data sanitising). Runs in the browser and in Node |
| `frontend/js/rack.js`, `rack3d.js` | Rack design view and 3D view |
| `backend/trainer.py` and 2 more | Failure scenarios, replay evaluation, fault injection |
| `frontend/` | UI |
| `tests/` | Tests for metric and status-history storage, OID config, encrypted community storage, an integration test that boots the server, and rack engine, UI and security tests |

## How a change gets applied

```mermaid
flowchart LR
    A["Change plan"] --> B["Admin approval"] --> C["Backup first"] --> D["Apply"] --> E["Verify"] --> F["Record done or failed"]
    F -. "if needed" .-> G["Run rollback"]
```

- A change plan lists the target devices, the commands to apply, how to verify, and the rollback commands.
- If the target or commands change after approval, execution is refused and the change needs approval again.
- Rollback does not run automatically on a failed check. An operator runs it separately for a change that has finished (done or failed).
- Bulk config and console input done directly by an admin have no approval step. Permission limits, input checks and audit records apply instead.

## SNMP polling

| Item | Details |
|---|---|
| Version | v2c, read-only (v3 is not supported yet) |
| Values read | System description, uptime, CPU, memory, per-interface status, traffic, input errors |
| Interval | 60 seconds by default |
| Alarms | An alarm fires when a threshold is crossed. Values that are rising slowly but have not yet alarmed are fed to the AI's precursor learning |
| Storage | `data/metrics.db` (SQLite). 14 days by default, configurable from 1 to 365 days |
| Export | Prometheus-format `/metrics` (off by default, read-only token). Setup in [docs/METRICS.md](docs/METRICS.md) (Korean) |
| Per-device OIDs | Chosen by profile. `cisco` and `generic` are included, and you can add your own ([docs/OIDS.md](docs/OIDS.md), Korean) |
| Community string | Stored encrypted on the server only, never shown again in the UI, API or audit log |

CPU and memory OIDs differ by vendor, so they live in profile files. Items read through the standard MIB, such as uptime and interface values, are the same for every profile.

## Safety rules

So that the operations tool cannot cause an incident itself, the rules below are enforced in code rather than in settings.

| Situation | Rule |
|---|---|
| Config changes | Formal changes are applied only after admin approval, with a backup before and verification after |
| AI | Uses read-only commands only. Config changes stop at a proposal |
| External AI | Off by default. It cannot be turned on from the UI, only through a server environment variable |
| Fault injection | Admin only, lab nodes only, requires typing the confirmation `LAB`, one at a time. Recovery always runs and `write memory` is never run |
| Access | Binds to `127.0.0.1` by default. 3 roles (admin, operator, viewer), login lockout, two-factor authentication (TOTP) |
| Records | Audit log that chains each entry to the previous hash so tampering can be detected |

The security design, known limits and how to report a vulnerability are in [SECURITY.md](SECURITY.md) (Korean, with an English summary).

## Data storage

Settings and records are stored as JSON files under `data/`, and SNMP metrics go into a SQLite file in the same folder. It assumes one server and a small deployment.

| Location | Contents | Retention |
|---|---|---|
| `topologies/`, `labs/` | Topologies, simulation labs | Permanent |
| `users.json`, `admin.json` | Accounts, password hashes | Permanent |
| `credentials.json` | Device credentials (encrypted) | Permanent |
| `audit.jsonl` | Audit log | Append-only |
| `events.jsonl` | Alarm events | Last 2,000 |
| `backups/` | Config backups | Permanent |
| `brain/` | Learning results, real syslog record | Permanent (syslog: about the last 200k lines) |
| `snmp.json`, `snmp_secrets.json` | SNMP targets, community strings (encrypted) | Permanent |
| `oids.json` | SNMP OID profiles you added (optional) | Permanent |
| `x_racks.json`, `x_rackcat.json` | Rack designs, user-added rack equipment | Permanent |
| `assist/` | In-house AI settings, uploaded documents, company terms, feedback, accuracy results | Permanent (last 20 accuracy runs) |
| `metrics.db` | SNMP metrics, status and response-time history on the map | SNMP metrics: 14 days by default. Status history: 48 hours (the last 24 hours are restored into the map graphs after a restart) |

The `data/` folder is not in the repository. Metrics can be exported in Prometheus format ([docs/METRICS.md](docs/METRICS.md), Korean).

## Scope

| Supported | Not supported |
|---|---|
| Monitoring with built-in checks and no Zabbix (if Zabbix is configured it is used first, and built-in checks take over if it fails) | Ansible, NETCONF, RESTCONF (the team project used Ansible, but FabricOps does not) |
| SNMP v2c, UDP syslog, NetFlow v5/v9, IPFIX, sFlow collection, metric export in Prometheus format | SNMP v3, SNMP traps |
| Direct SSH and Telnet access for backup and changes | SSO such as SAML and OIDC, LDAP, AD integration |
| Own accounts, 3 roles, two-factor authentication | Server redundancy, operation at thousands of devices |

## About the AI

No trained AI model is built in.

| Mode | Details |
|---|---|
| Default: built-in statistical engine | Groups logs into patterns and warns early from the share of patterns that often appeared before outages. Finds similar past outages by TF-IDF similarity. Uses CPU only and sends no data outside |
| Optional: language model connection | A local model such as Ollama, or the Claude API (default model `claude-sonnet-5-5`), can be connected. Both are off by default |
| Optional: in-house AI chat | Answers with an open model on an in-house server plus search results from in-house records. The model itself was not trained here. Read and answer only; it cannot reach devices or change settings |

On synthetic logs I generated myself (70k to 140k lines, data not used for learning, warning threshold 0.5), the hit rate was 23 to 28 percent, about 86 percent of warnings were correct, and there was about one false alarm per day.
These numbers show whether the engine learns the scenario structure, not accuracy on a real network. Details are in [docs/REPORT_v16.md](docs/REPORT_v16.md) (Korean).

## Verification

What I checked is divided into three levels. A simulated test device is a program that imitates SNMP or SSH responses. Keep it separate from real equipment and from PNETLab nodes.

### 1. Checked myself in a PNETLab lab

- Importing the team project's lab nodes and links onto the map
- Connecting to nodes and applying config
- Node status reflected on the map and in alarms, and status changes during failures
- SNMP v2c polling from a Cisco IOS node (system description, uptime, CPU and memory values)
- Additional checks on 2026-12-20 with one PNETLab Cisco IOS node (HQ-EDGE1, IOS 15.4)
  - Importing the lab topology by pasting the response (32 nodes and 70 links: the 27 PNET device nodes plus 5 network objects used by the links (MGMT, DMZ-A, Net, ISP, LEASED), drawn as L2-switch icons)
  - Interface state, in/out bps, error rate and utilization are collected. The community string never appears in server responses and is stored on disk as ciphertext (`enc:v1:`)
  - After restarting the server, the SNMP target remained and polling continued without re-entering the community. SNMP history and the map's response-time graph (about 18 minutes) were restored
  - `/metrics`: 401 without or with a wrong token, 200 with the right one, 12 metric types including HQ-EDGE1 values. No community or token in the body. This was read from a browser, not scraped by a real Prometheus

PNETLab nodes are virtual, so keep this separate from behavior on physical devices.

### 2. Checked with simulated test devices and automated tests

| Item | Result |
|---|---|
| SNMP codec (packets compared with pysnmp) | 36/36 |
| Lab fault injection | 23/23 |
| Built-in statistical engine | 44/44 |
| Vendor commands (8 vendors) | 42/42 |
| Map editing (browser test) | 13/13 |
| SNMP metric storage (unit tests, restore after restart with a simulated device) | 14/14, restore confirmed |
| Map status-history storage (unit tests, restore after restarting a running server) | 13/13, restore confirmed |
| Server integration test (boots the real server; checks `/metrics` and restore after restart) | 29/29 |
| SNMP OID config loading (unit tests, user-added OID read from a simulated device) | 24/24, read confirmed |
| Encrypted SNMP community storage (unit tests, including migration of an old plaintext file) | 12/12 |
| Rack engine (validation, auto placement, BOM, data sanitising) | 43/43 |
| Rack design view (browser tests, live and demo mode each) | 28/28 |
| In-house AI server (permissions, masking, external model blocking, queue, disconnects, scoring), with a fake model server | 93/93 |
| In-house AI view (browser tests, fake model server) | 20/20 |
| Button guide: every guided button exists on the real screen | 55/55 |
| Device counts by state match across the device, dashboard and map views | 15/15 |
| In-house AI search: right source ranked first for 60 test questions (same author wrote both, so easier than real questions) | 60/60 |
| In-house AI search: first run on 236 differently worded questions written after the topics. Missing words were added afterwards | 207/236 |
| Rack API attack tests (values outside the allow-list, bad rev, path tampering, permissions) | 19/19 |
| Security (no-login access, lockout, path traversal) | All blocked |
| Security (attacked a test server myself on 2026-12-20: no-login access and per-role writes on every API route, cross-site requests, HTML injection through rack data, CSV formula injection) | All blocked after fixing what was found ([CHANGELOG.md](CHANGELOG.md), Korean) |
| Dependency vulnerabilities (pip-audit, 2026-12-20) | None. Checked automatically whenever the requirements change and every week |

### 3. Not verified yet

- Changes, fault injection and SNMP polling on physical devices
- Automated fault injection on PNETLab nodes
- Long-running (days or more) metric and status-history storage against real equipment (on 2026-12-20 it ran about 25 minutes, then a restart was used to confirm restore)
- Reading `/metrics` from a real Prometheus server and Grafana (the output format was checked only with the official parser)
- OID profiles for non-Cisco equipment (`generic`, user-added)
- Threshold alarms firing on real equipment (reading the values was checked on one PNETLab node; errors were all 0)
- AI accuracy on real logs
- Whether command syntax for vendors other than Cisco is correct on real equipment (written from official documentation, checked only on simulated test devices)
- EVE-NG server integration (only PNETLab was checked)
- Fault injection on NX-OS nodes
- Real calls to Ollama and the Claude API from AI analysis
- In-house AI answer accuracy and speed (only confirmed that `qwen3.5:4b` runs in Ollama from the command prompt; the accuracy test has not been run yet)
- Several people using the in-house AI together with a real model
- Search accuracy with real vendor PDFs (only checked with test PDFs written for this project)
- Whether rack catalog dimensions and power match real equipment specs (reference values)
- The rack 3D view on a PC with a GPU and on a trackpad (checked only with browser tests on a machine without a GPU)

## Getting started

### Windows

1. Python 3.12 is recommended. The launcher accepts 3.10 or later, but I only tested on 3.12 and 3.13. If it is missing, the launcher tries to install 3.12 with winget.
2. Double-click `start-fabricops.bat`. You set the admin password on first run.
3. Open `https://127.0.0.1:8080` in a browser.

### Docker

```bash
cp .env.example .env          # fill in ADMIN_PASSWORD and SECRET_KEY
docker compose up -d --build
```

### Connecting a device (Cisco example)

Open logging and SNMP from the device to this server.

```
logging host <FabricOps IP>
snmp-server community <string> RO
```

`<string>` is a value you choose. Avoid defaults such as `public` and `private`, and set it read-only (`RO`). If possible, add an ACL after `RO` so that only this server is allowed.

Put device login accounts in `data/credentials.json` (see `data/credentials.example.json`). Start with a read-only account.
All settings are listed in [docs/FEATURES.md](docs/FEATURES.md) (Korean).

## Limitations and next steps

### Limitations

- It has not been verified on physical devices.
- Time while the server was off shows as a gap in the map's status graph, because the status during that time is unknown.
- SNMP metrics accumulate in a single SQLite file, so it does not suit large-scale collection.
- Vendor OIDs can be added through a config file ([docs/OIDS.md](docs/OIDS.md), Korean), but Cisco IOS is the only profile checked on real equipment.
- Fault injection targets Cisco IOS and NX-OS nodes and has 8 scenarios, all written with IOS commands.
- Some sentences generated by the server stay in Korean even in the English UI. In the rack design view only the menu names switch to English.
- The rack 3D view does not draw cables that go to another rack, and it assumes the front-to-rear rail spacing is the rack depth minus 200 mm.

### Next steps

The reason and completion criteria for each step, and what I deliberately will not do, are in [docs/ROADMAP.md](docs/ROADMAP.md) (Korean). The per-version history is in [CHANGELOG.md](CHANGELOG.md) (Korean, with English for the last two versions).

1. Run automated fault injection on PNETLab and record the results
2. Read `/metrics` from a real Prometheus and Grafana and record the result (reading it from a browser is already confirmed)
3. SNMP v3
4. Read-only monitoring trial on real equipment
5. Evaluate SSO (SAML, OIDC)

## License

[PolyForm Noncommercial 1.0.0](LICENSE) · Copyright (c) 2026 Minbeom Kim

Free for personal learning, research and non-commercial use. Commercial use, such as company work or paid services, needs permission.
Contact: 2722kim@naver.com

Licenses of third-party components are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
