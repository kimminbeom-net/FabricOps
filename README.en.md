# FabricOps

[한국어](README.md) | **English**

A web tool for monitoring multi-vendor networks on a map and applying config changes safely through approval.
It also includes a simulation lab for practicing failures without touching real equipment.

![FabricOps monitoring map](docs/images/map.png)

> Built with the help of an AI tool (Claude). I defined the requirements, made the design decisions and checked the behavior myself. What has and has not been verified is listed under [Verification](#verification).

## Contents

- [Why I built it](#why-i-built-it)
- [Features](#features)
- [Architecture](#architecture)
- [Safety design](#safety-design)
- [Data storage](#data-storage)
- [Scope](#scope)
- [About the AI](#about-the-ai)
- [Verification](#verification)
- [Getting started](#getting-started)
- [Limitations and next steps](#limitations-and-next-steps)
- [License](#license)

## Why I built it

I was PM and team lead on the team project PacketON, a network build-out for a retail and logistics company.
I personally built the HQ office network, the Internet edge, the VPN edge and the WEB/WAS/DB servers, and I managed operations for the whole team topology.

When the build was done, one question was left: what does the person running this network do next?
FabricOps is what I built on my own to work through that question.

- Can failures be reproduced safely and repeatedly? → Simulation lab separated from monitoring, PNETLab integration
- When an upstream device fails and alerts pile up, can I see just the cause? → Root-cause grouping, impact scope
- Can config backups lead into change approval and rollback? → Change plan, approval, verification, rollback
- Can I see signs before a failure happens? → Log precursor learning, replay evaluation

The default topology is based on the PacketON network design. It is demo data, not real devices.

## Features

**Monitoring**

- Device status, links, zones and impact scope on a map
- ICMP and management-port checks every 10 seconds; a device is marked down only after consecutive failures
- Alerts to Slack, Teams, Discord, Telegram, email and webhooks, with escalation
- Devices cut off by an upstream failure are grouped under one cause

**Operations and change**

- SSH and Telnet console in the browser
- Daily config backup, changed-line alerts, standard config checks (no Telnet, SSH v2, NTP, AAA, …)
- Change plan → admin approval → pre-change backup → apply → verify → rollback
- Run the same command on many devices (show commands for operators, config commands for admins only)
- Topology editor: drag from a device's 8 connection handles to add a link and set ports. IP and MAC appear only when a device is clicked

**Simulation lab**

- A space separated from monitoring that computes STP, VLAN, OSPF, BGP, HSRP, NAT, ACL and more
- Vendor CLIs for Cisco IOS, NX-OS, Arista, Junos, Huawei and others
- Packet trace showing path, ACL and NAT at each hop

**PNETLab integration and fault learning**

- Import PNETLab and EVE-NG labs onto the map and open the real consoles
- 56 fault scenarios, fault injection on lab nodes (8 scenarios)
- A built-in statistical engine that learns log patterns and pre-failure signs, plus replay evaluation

The full feature list is in [docs/FEATURES.md](docs/FEATURES.md) (Korean).

## Architecture

```mermaid
flowchart LR
    U["Browser"] -- "HTTPS, WebSocket" --> S["FabricOps server"]
    D["Network devices"] -- "ICMP, SNMP, Syslog, Flow" --> S
    Z["Zabbix (optional)"] -. "API" .-> S
    S -- "SSH, Telnet (after approval)" --> D
    S -- "Console (lab-only fault injection)" --> L["PNETLab, EVE-NG nodes"]
    S --- F[("data folder (JSON files)")]
```

| File | Role |
|---|---|
| `backend/app.py` | Auth, monitoring, alarms, topology, console |
| `backend/ext.py` | Change management, config checks, backup |
| `backend/agent.py` | Risk checks, what-if, AI agent (optional) |
| `backend/brain.py` | Built-in statistical engine |
| `backend/snmp.py` | SNMP v2c collector |
| `backend/metrics_db.py` | SNMP metric storage (SQLite) |
| `backend/oids.json`, `oidcfg.py` | SNMP OID config and vendor profiles ([guide](docs/OIDS.md), Korean) |
| `backend/trainer.py` and 2 more | Fault scenarios, replay, fault injection |
| `frontend/` | UI (plain JavaScript, no build tools) |

Stack: Python 3.12, FastAPI, asyncssh, httpx, xterm.js

## Safety design

These rules are enforced in code so the tool itself does not cause an outage.

- **Changes run after approval.** Formal changes need admin approval and go through a pre-change backup and post-change verification. Bulk config and console input by an admin run without approval, but with permission limits, input checks and an audit record.
- **AI is read-only.** It uses read-only commands and only suggests config changes.
- **External AI is off by default.** It cannot be enabled from the UI, only by a server environment variable.
- **Fault injection only in the lab.** Admin only, lab nodes only, the confirmation word `LAB` must be typed, one at a time. Recovery always runs and `write memory` is never used.
- **Access control.** Binds to `127.0.0.1` by default, 3 roles (admin, operator, viewer), login lockout, TOTP two-factor auth, and an audit log with a hash chain to detect tampering.

## Data storage

Settings and records are stored as JSON files under `data/`. SNMP metrics go into a SQLite file (`metrics.db`) in the same folder. It assumes one server and a small deployment.

| Location | Contents | Retention |
|---|---|---|
| `topologies/`, `labs/` | Topologies, simulation labs | Permanent |
| `users.json`, `admin.json` | Accounts, password hash | Permanent |
| `credentials.json` | Device credentials (encrypted) | Permanent |
| `audit.jsonl` | Audit log | Append-only |
| `events.jsonl` | Alarm events | Last 2,000 |
| `backups/` | Config backups | Permanent |
| `brain/` | Learning results, real syslog record | Permanent (syslog: last 200k lines or so) |
| `oids.json` | SNMP OID profiles added by the user (optional) | Permanent |
| `metrics.db` | SNMP metrics (CPU, memory, uptime, per-interface state, traffic, errors) | 14 days by default, 1 to 365 days configurable |
| Memory | Device status history (last 24 hours) | Lost on restart |

The `data/` folder is not in the repository. There is no metric export to external tools yet.

## Scope

**Supported**

- Monitoring with built-in checks, no Zabbix needed (if Zabbix is configured it is used first, falling back to built-in checks on failure)
- SNMP v2c, UDP syslog, NetFlow v5/v9, IPFIX, sFlow
- Backup and change over direct SSH and Telnet
- Local accounts, 3 roles, two-factor auth

**Not supported**

- Ansible, NETCONF, RESTCONF (the team project used Ansible; FabricOps does not)
- SNMP v3, SNMP traps, metric export (Prometheus etc.)
- SSO such as SAML or OIDC, LDAP or AD
- Server redundancy, deployments of thousands of devices

## About the AI

No trained AI model is shipped.

- **Default: a built-in statistical engine.** It groups logs into patterns and warns based on how often a pattern appeared right before failures. Similar past incidents are found with TF-IDF similarity. It runs on the CPU and sends nothing out.
- **Optional: language models.** A local model through Ollama, or the Claude API (default model `claude-sonnet-5-5`). Both are off by default, and real calls have not been verified yet.
- SNMP numbers are not learned directly. They are turned into events such as threshold exceeded, interface down or device restart.

On synthetic logs I generated (70k to 140k lines), the hit rate was about 23–28%, about 86% of warnings were correct, and false alarms were around one per day.
These numbers show that the engine learns the scenario structure, not accuracy on a real network. Details are in [docs/REPORT_v16.md](docs/REPORT_v16.md) (Korean).

## Verification

**Checked myself in a PNETLab lab**

- Importing the team project's lab nodes and links onto the map
- Connecting to nodes and applying config
- Node status reflected on the map and in alarms, and status changes during failures
- SNMP v2c collection from a Cisco IOS node (system description, uptime, CPU and memory values)

PNETLab nodes are virtual, so this is kept separate from behavior on physical devices.

**Tested with mock devices during development**

| Item | Result |
|---|---|
| SNMP codec (packets compared with pysnmp) | 36/36 |
| Lab fault injection | 23/23 |
| Built-in statistical engine | 44/44 |
| Vendor commands (8 vendors) | 42/42 |
| Map editing (browser test) | 13/13 |
| Security (no-login access, lockout, path traversal) | All blocked |
| SNMP metric storage (unit tests, restore after restart with a mock device) | 14/14, restore confirmed |
| SNMP OID config loading (unit tests, custom OID read from a mock device) | 24/24, read confirmed |
| Dependency vulnerabilities (pip-audit, 2026-12-16) | None |

**Not verified yet**

- Changes, fault injection and SNMP collection on physical devices
- Automated fault injection on PNETLab nodes
- Long-running metric storage against real equipment
- OID profiles for non-Cisco equipment (`generic`, custom)
- Interface error and traffic metrics and threshold alarms on real equipment
- AI accuracy on real logs
- Command syntax for vendors other than Cisco (reviewed against documentation only)
- Real calls to Ollama and the Claude API

## Getting started

**Windows**

1. Install Python 3.12. If it is missing, the start script tries to install it with winget.
2. Double-click `start-fabricops.bat`. On first run you set the admin password.
3. Open `https://127.0.0.1:8080` in a browser.

**Docker**

```bash
cp .env.example .env          # set ADMIN_PASSWORD and SECRET_KEY
docker compose up -d --build
```

**Connecting devices (Cisco example)**

```
logging host <FabricOps IP>
snmp-server community <string> RO <ACL>
```

Put device credentials in `data/credentials.json` (see `data/credentials.example.json`). Start with a read-only account.
All settings are listed in [docs/FEATURES.md](docs/FEATURES.md) (Korean).

## Limitations and next steps

**Limitations**

- Not yet verified on physical devices.
- Device status history (last 24 hours) lives in memory and is lost on restart.
- SNMP metrics accumulate in a single SQLite file, so this does not suit large-scale collection.
- Vendor OIDs can be added through a config file ([docs/OIDS.md](docs/OIDS.md), Korean), but Cisco IOS is the only profile checked on real equipment.
- Fault injection supports only Cisco IOS and NX-OS nodes and 8 scenarios.
- Some server-generated text stays in Korean in the English UI.

**Next steps**

1. Run automated fault injection on PNETLab and record the results
2. Prometheus-format export
3. SNMP v3
4. Read-only monitoring trial on real equipment
5. Evaluate SSO (SAML, OIDC)

## License

[PolyForm Noncommercial 1.0.0](LICENSE) · Copyright (c) 2026 Minbeom Kim

Free for personal learning, research and nonprofit use. Commercial use, such as company work or paid services, requires permission.
Contact: 2722kim@naver.com

Third-party licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
