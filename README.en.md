# FabricOps

[한국어](README.md) | English

[![tests](https://github.com/kimminbeom-net/FabricOps/actions/workflows/tests.yml/badge.svg)](https://github.com/kimminbeom-net/FabricOps/actions/workflows/tests.yml)

A web tool for watching network devices on a map and managing config changes from approval to rollback.
It also has an AI chat that runs on an in-house model, a rack designer, and a simulation lab for practicing failures.

![Monitoring map](docs/images/map.png)

This is demo mode. The topology is an example based on my team project's diagram, not real equipment.

| | |
|---|---|
| Type | Personal project, a web app that runs on one server (Windows, Docker) |
| Stack | Python 3.12, FastAPI, asyncssh, SQLite, JavaScript, three.js |
| Works with | SNMP v2c and v3, syslog, NetFlow, sFlow, PNETLab, EVE-NG, Ollama, Zabbix, Notion |
| Devices | Mainly Cisco IOS and NX-OS |
| Checked on | PNETLab. Not on physical devices yet |

## Why I made it

I was the PM of a team project called PacketON, where we built a network for a distribution company. My part was the HQ office network, the internet and VPN edges, and the WEB/WAS/DB servers, and I also looked after operations for the whole topology.

Once it was built, running it was the next problem. One dead upstream device sets off a flood of alerts, config backups and change approvals live in separate places, and there is nowhere to practice handling an outage. During one, time goes into digging through manuals and old records, and company network details can't be pasted into an outside AI. I made this to work through those one at a time.

I used an AI tool (Claude) for the implementation. I decided the requirements and design and checked the behavior myself.

## Features

### Monitoring

Devices are checked every 10 seconds by ICMP and management port. To avoid false alarms from a single drop, only two missed checks in a row count as an outage. Devices that went down because of an upstream failure are grouped under that one cause, and the map shows how far it reaches.

![Dashboard](docs/images/dashboard.png)

- The dashboard lists outages, unacknowledged alarms and overloaded devices in order of urgency.
- Alerts go to Slack, Teams, Discord, Telegram, email or a webhook, and repeat if nobody acknowledges them within a set time.
- SNMP reads CPU, memory, interface traffic and errors every 60 seconds. Values are kept for 14 days by default and can be exported in Prometheus format.
- Each outage gets a report with its knock-on effects, the config changes just before, and logs in time order. You write the cause and prevention notes.
- It reads CDP and LLDP neighbors to find devices and links missing from the map.
- SSH and Telnet consoles open in the browser.

### Change management

A change plan holds the target devices, the commands, how to verify, and the rollback commands.

```mermaid
flowchart LR
    A["Change plan"] --> B["Admin approval"] --> C["Backup"] --> D["Apply"] --> E["Verify"] --> F["Record"]
    F -. "if needed" .-> G["Rollback"]
```

If the commands or target devices change after approval, it won't run until it is approved again. Rollback is never automatic; an operator starts it.

Interface, neighbor, routing and STP state is saved before and after the work, and the differences are shown. For remote work where you might lose access, turn on automatic rollback: it schedules a reload on IOS (`reload in`) or uses `commit confirmed` on Junos, and saves only after it can connect again. Hard-to-undo commands, such as `write erase` or replacing a trunk's whole VLAN list, need a second confirmation.

Configs are backed up at a set time (off at first), and you get an alert when lines change. A backup missed because the laptop was off runs when it wakes up. Backups are also compared with rules such as no Telnet, SSH v2, NTP and AAA, and shown in a table per device.

### Health checks and site visits

On a maintenance visit you log in to every device, type the same commands and compare the output by eye. This turns that into one button.

![Health check](docs/images/checkup.png)

- **Health check**: runs show commands on every device and sorts 20 items (power, fans, port errors, redundancy, OSPF and BGP neighbors, optics, unsaved config and so on) into ok, warning and bad. It compares with the last check to find port errors that grew or neighbors that disappeared. Output it can't understand is marked unreadable, never ok. Results paste into Excel or download as CSV.
- **Inventory scan**: reads serials, models, power supplies and optics from the devices to fill the asset list, and finds which customer's device a serial belongs to.
- **Initial config**: save a customer's standard values once, then build a new switch's config from its name, IP and ports. It can type the config over a console cable line by line, and stops at the line the device rejects. Saving is left to you.
- **Site visits**: everything between start and end of a visit (devices opened, commands typed, config that changed) becomes one record. Whatever is left to do shows up when the next visit starts.

### Field tools

For working at a customer site with a laptop.

![Port finder](docs/images/field-find.png)

- **Port finder**: enter an IP or MAC and it follows ARP tables, MAC tables and CDP neighbors to the switch port.
- **Console cable**: open a USB console cable in the browser. It detects the speed, and pastes long configs line by line so nothing is lost.
- **Diagnostics**: ping, port, DNS, path, MTU and certificate expiry. It tells a blocked port from a stopped service. A subnet calculator is included.
- **File server**: turn on SCP or TFTP briefly to load an OS image. Only listed devices can connect, and it turns itself off.
- **Credentials**: stored separately per customer, with a login test for all devices at once.

In laptop mode only the site you are at is monitored. If the gateway's IP and MAC change, it treats that as a different network and stops, so customer A's password never goes to customer B's device even if their IPs overlap.

### In-house AI

A chat that looks up device status, past outages and documents before answering. It only uses Ollama on an in-house server and refuses models that run externally. I didn't train a model; it attaches the material it finds to the question (RAG).

It is built for questions in Korean, such as:

- What is down right now, and what should I do first?
- If GS-CORE-1 dies, what gets cut off?
- An OSPF neighbor is stuck in EXSTART
- Show me an HSRP config example
- Explain what is on this screen

Device status and impact range are computed by the server and handed to the model, so it doesn't make up numbers. Answers carry source numbers, and anything without evidence, or an IP that isn't in the sources, is flagged. Passwords and community strings are masked first.

![Evidence search](docs/images/ai-search.png)

This screen shows what material the AI would read for a question. It understands Korean field slang too.

586 networking topics are built in, so it works without adding manuals. They are summaries rather than copied text, covering switching, routing, security, wireless, data center, VMware, servers, cloud, and Korean vendors and regulations. 350 of them carry a source page or address.

There is also a page index of 54 Cisco and VMware documents, so it can tell you which page to read. If you add the PDFs yourself, it finds the English source for a Korean question. The PDFs aren't in the repository for copyright reasons.

Ask something like "where do I back up configs?" and it marks the button to press.

![Button guide](docs/images/ai-guide.png)

The AI can't log in to devices or change configs. More in [docs/ASSIST.md](docs/ASSIST.md) (Korean).

### Rack design

Place racks on a floor plan and drag in equipment from a catalog of about 60 models. Drag one port to another to connect a cable.

![Rack design](docs/images/rack.png)

It checks U overlaps, depth, power and A/B redundancy, cable type and length, cooling and weight, and fixes what it can with one click. There is a 3D view, and you can export front views, a wiring diagram, a parts list and labels. Catalog dimensions and power are reference values, so check the vendor datasheet before real use.

### Simulation lab

Build a lab separate from monitoring and see how STP, VLAN, OSPF, BGP, HSRP, NAT and ACL work out. You configure it with per-vendor CLIs and trace which ACL and NAT a packet passes at each hop.

There are 56 failure scenarios to practice with, and you can import PNETLab or EVE-NG labs onto the map and open their real consoles.

### Also included

- OS versions and end-of-support dates, public vulnerability (CVE) lookup
- IP usage per subnet, duplicate IP checks
- Top conversations and ports from NetFlow and sFlow
- Work calendar and on-call shifts, two-way Notion sync
- Handover notes, maintenance contract reminders
- A statistical engine that looks for warning signs in log patterns

The full list is in [docs/FEATURES.md](docs/FEATURES.md) (Korean).

## Things I fixed along the way

- Devices that had never responded were counted as healthy, because the count was "total minus outages". Now only devices that actually responded count, and every screen uses the same calculation.
- SNMP values lived only in memory and vanished on restart. They now go to SQLite and are restored.
- Other secrets were encrypted, but SNMP community strings sat in a plaintext file. They are encrypted now, and old files are migrated.
- Attacking a test server showed that HTML could be injected into the rack view and formulas into exported CSV files. Both are blocked and have tests.
- When two customers used the same management IP, customer A's password was sent to customer B's device first. The host key is now checked before the password, and keys are remembered per customer.
- Unplugging the laptop's cable showed all 102 devices as down. It now tells a lost local link from dead devices.
- A FortiGate question brought up Cisco and VMware documents as evidence. When a question names a vendor, other vendors' documents are now left out.

## Safety rules

An operations tool shouldn't cause an outage, so these are enforced in code, not settings.

- Change jobs don't run without admin approval. Config an admin enters directly through the console or bulk commands has no approval step, but it is written to the audit log.
- Fault injection is admin only, lab nodes only, and always restores afterwards. It never runs `write memory`.
- External AI can't be enabled from the UI, only through a server environment variable.
- It listens on `127.0.0.1` by default. There are three roles (admin, operator, viewer) and two-factor authentication.
- New devices can require you to confirm their fingerprint, and if a known fingerprint changes it disconnects without sending the password.
- A partner's account can be limited to chosen customers.
- Each audit entry is chained to the previous one's hash, so edits show up.

## Running it

On Windows, double-click `start-fabricops.bat` and open `https://127.0.0.1:8080`. You set the admin password on first run. Python 3.12 is recommended.

The first login asks whether you carry it on a laptop or leave it running in one place. To start it at boot without anyone logging on, run `install-server.bat`; to start it at logon, `install-autostart.bat`. When changing PCs, download a full backup from the 보안 · 백업 (Security & backup) menu and restore it on the new one.

With Docker:

```bash
cp .env.example .env    # fill in ADMIN_PASSWORD and SECRET_KEY
docker compose up -d --build
```

On the devices, point logging and SNMP at this server. Use SNMP v3 if the device supports it. With v2c, avoid default community strings such as `public`, and keep it read-only.

```
logging host <FabricOps IP>
snmp-server group MON v3 priv
snmp-server user <user> MON v3 auth sha <password> priv aes 128 <password>
```

For the in-house AI, install [Ollama](https://ollama.com/download) on the server, pull a model, and turn it on in the 사내 AI (in-house AI) tab of the AI 운영 (AI operations) menu. It is off by default.

```bash
ollama pull qwen3.5:4b
```

## Architecture

```mermaid
flowchart LR
    U["Browser"] --> S["FabricOps server"]
    D["Network devices"] -- "ICMP, SNMP, Syslog, Flow" --> S
    S -- "SSH, Telnet" --> D
    S --> L["PNETLab, EVE-NG"]
    S --> M["Ollama (optional)"]
    S --- F[("data folder")]
```

The backend is Python with FastAPI, and the frontend is plain JavaScript with no build step. Data is stored as JSON and SQLite in `data/`. It is meant for a small setup on one server.

File roles, safety rules and storage are described in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (Korean), and the security design in [SECURITY.md](SECURITY.md).

## Verification

In PNETLab I checked lab import, console access, applying config, outage detection, and SNMP polling from a Cisco IOS node.

I also ran the field tool and change safety tests and clicked through those screens on a Windows laptop, against programs that imitate devices. The health check, inventory scan, initial config and site visits were tested on Linux only.

Other features were checked with simulated devices and automated tests. Some of the results:

| Test | Result |
|---|---|
| SNMP packets compared with pysnmp | 36/36 |
| Lab fault injection | 23/23 |
| Integration test on a running server | 29/29 |
| Rack engine | 43/43 |
| In-house AI server (with a fake model server) | 93/93 |
| Field tools UI (simulated devices, real browser) | 37/37 |
| Health check, inventory, initial config, visits (simulated devices) | 112/112 |
| UI for those four (simulated devices, real browser) | 43/43 |
| Change safety (automatic rollback, risky commands) | 17/17 |
| SNMP v3, full backup and restore (including against net-snmp) | 52/52 |
| Attacks from outside | 59/59 |
| In-house AI search, 236 unseen questions | right source first for 207 |

The full list is in [docs/VERIFICATION.md](docs/VERIFICATION.md) (Korean). Unit tests run in GitHub Actions on every push.

Not checked yet:

- It has not been run on physical devices. The console cable was checked only with a fake port.
- For the start-at-boot mode I confirmed that it starts, but not the installer that needs administrator rights or an actual reboot.
- Automatic rollback was checked only with simulated devices. Try it on a lab device first.
- Commands for vendors other than Cisco were written from documentation and not tried on real equipment.
- The in-house AI's accuracy has not been measured with a real model. Small models get things wrong, so read the attached sources too.
- Answers are slow. Two runs on a PC with 4 GB of graphics memory took 97 and 157 seconds. I worked on speed after that but haven't measured again.
- 236 of the 586 built-in topics have not been compared with vendor documentation.

## Next

1. Run automated fault injection in PNETLab and record the results
2. Measure the in-house AI's accuracy and speed with a real model
3. Connect a real Prometheus and Grafana
4. Check the console cable and automatic rollback on a real switch
5. Monitor real equipment with a read-only account

Reasons and completion criteria are in [docs/ROADMAP.md](docs/ROADMAP.md), and past changes in [CHANGELOG.md](CHANGELOG.md) (both mostly Korean).

## License

[PolyForm Noncommercial 1.0.0](LICENSE). Free for personal learning, research and non-commercial use. Commercial use needs permission.
Third-party libraries are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Minbeom Kim, 2722kim@naver.com
