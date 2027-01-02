# FabricOps

[한국어](README.md) | English

[![tests](https://github.com/kimminbeom-net/FabricOps/actions/workflows/tests.yml/badge.svg)](https://github.com/kimminbeom-net/FabricOps/actions/workflows/tests.yml)

A web tool for network engineers that puts monitoring, health checks, config changes and customer visits in one place.
Carry it on a laptop from customer to customer, or install it on one server and leave it monitoring.

![Monitoring map](docs/images/map.png)

This is demo mode. The topology is an example based on my team project's diagram, not real equipment. The health check and visit screens below were also taken with programs that imitate devices.

| | |
|---|---|
| Type | Personal project, a web app that runs on one server (Windows, Docker) |
| Stack | Python 3.12, FastAPI, asyncssh, SQLite, JavaScript, three.js |
| Works with | SNMP v2c and v3, syslog, NetFlow, sFlow, PNETLab, EVE-NG, Ollama, Zabbix, Notion |
| Devices | Mainly Cisco IOS and NX-OS. Support for other vendors varies by feature |
| Checked on | PNETLab. Not on physical devices yet |

To try it, go to [Running it](#running-it). For what has and hasn't been checked, see [Verification](#verification).

## Why I made it

I was the PM of a team project called PacketON, where we built a network for a distribution company. My part was the HQ office network, the internet and VPN edges, and the WEB/WAS/DB servers, and I also looked after operations for the whole topology.

Once it was built, running it was the next problem. One dead upstream device sets off a flood of alerts, config backups and change approvals live in separate places, and there is nowhere to practice handling an outage. During one, time goes into digging through manuals and old records, and company network details can't be pasted into an outside AI. I made this to work through those one at a time.

I used an AI tool (Claude) for the implementation. I decided the requirements and design and checked the behavior myself.

## Day to day: monitoring

Devices are checked every 10 seconds by ICMP and management port. To avoid false alarms from a single drop, only two missed checks in a row count as an outage.

When a core switch dies, everything below it stops answering too. Instead of one alert per device, they are grouped under the device that caused it, and the map shows how far it reaches.

![Dashboard](docs/images/dashboard.png)

The dashboard lists outages, unacknowledged alarms and overloaded devices in order of urgency. Alerts go to Slack, Teams, Discord, Telegram, email or a webhook, and repeat if nobody acknowledges them within a set time.

SNMP reads CPU, memory, interface traffic and errors every 60 seconds and keeps them for 14 days by default. Each outage gets a report with its knock-on effects, the config changes just before it and the logs in time order. You write the cause and prevention notes.

You can draw the map yourself, or let it read CDP and LLDP neighbors to fill in missing devices and links. SSH and Telnet consoles open in the browser.

## On a customer visit

Press start when you arrive and end when you leave. The devices you opened, the commands you typed and the config that changed in between become one record. Anything you note as unfinished comes up again when the next visit starts.

![Site visit](docs/images/visit.png)

### Health check

Logging in to every device, typing the same commands and comparing by eye is now one button. It reads 20 items with show commands (power, fans, temperature, port errors, redundancy, OSPF and BGP neighbors, optics, unsaved config and so on) and sorts them into ok, warning and bad.

![Health check](docs/images/checkup.png)

From the second check on, results are compared with the last one, so you can tell a port that always had CRC errors from one that got worse this month. Output it can't understand is marked unreadable, never ok, and the raw text is one click away.

Results paste into Excel or download as CSV. Serials, models, power supplies and optics are also read from the devices to fill the asset list, and a serial can be searched across all customers when an RMA comes up.

### Installing a new device

Save the values each customer always uses, such as the management VLAN, NTP, syslog server and management networks. After that, a device name, an IP and the ports are enough to build the initial config.

The config goes in over a console cable, one line at a time. If the device rejects a line, it stops there and shows the error. If the cable is plugged into a device already in use, it asks before sending anything. It never saves (`write memory`) for you.

![Sending the initial config](docs/images/config-send.png)

### Field tools

To find which switch port a PC is on, enter its IP or MAC. It follows the ARP tables, MAC tables and CDP neighbors.

![Port finder](docs/images/field-find.png)

There are a few more:

- Open a USB console cable in the browser. It detects the speed, and pastes long configs line by line so nothing is lost.
- Check ping, ports, DNS, path, MTU and certificate expiry. It tells a blocked port from a stopped service.
- Turn on SCP or TFTP briefly to load an OS image. Only listed devices can connect, and it turns itself off.
- Device accounts are stored separately per customer, with a login test for all devices at once.

In laptop mode only the site you are at is monitored. If the gateway's IP and MAC change, it treats that as a different network and stops, so customer A's password never goes to customer B's device even if their IPs overlap.

## Changing configs

A change plan holds the target devices, the commands, how to verify, and the rollback commands.

```mermaid
flowchart LR
    A["Change plan"] --> B["Admin approval"] --> C["Backup"] --> D["Apply"] --> E["Verify"] --> F["Record"]
    F -. "if needed" .-> G["Rollback"]
```

If the commands or target devices change after approval, it won't run until it is approved again. Rollback is never automatic; an operator starts it.

For remote work where you might lose access, turn on automatic rollback: it schedules a reload on IOS (`reload in`) or uses `commit confirmed` on Junos, and saves only after it can connect again. Hard-to-undo commands, such as `write erase` or replacing a trunk's whole VLAN list, need a second confirmation.

Interface, neighbor, routing and STP state can be saved before and after the work and compared side by side.

Configs are backed up at a set time (off at first), and you get an alert when lines change. A backup missed because the laptop was off runs when it wakes up. Backups are also compared with rules such as no Telnet, SSH v2, NTP and AAA, and shown in a table per device.

## Asking the in-house AI

A chat that looks up device status, past outages and documents before answering. It only uses Ollama on an in-house server and refuses models that run externally. I didn't train a model; it attaches the material it finds to the question (RAG).

It is built for questions in Korean, such as:

- What is down right now, and what should I do first?
- If GS-CORE-1 dies, what gets cut off?
- Only the third floor has no internet
- An OSPF neighbor is stuck in EXSTART
- Create VLANs 10 and 20 and make port 24 a trunk

Device status and impact range are computed by the server and handed to the model, so it doesn't make up numbers. Answers carry source numbers, and anything without evidence, or an IP that isn't in the sources, is flagged. Passwords and community strings are masked first.

![Evidence search](docs/images/ai-search.png)

This screen shows what material the AI would read for a question. It understands Korean field slang too.

2,923 knowledge cards are built in, so it works without adding manuals. They cover command sheets by vendor, sample configs, what to check for each symptom, basic concepts, and running a server room or an air-gapped network. Topics next to networking are covered too: servers, AD, virtualization, cloud, databases, mail, security, power and cabling, carrier lines, quotes and proposals. When a card clearly matches the question, as with "show me the BGP commands", the card itself is the answer and the model doesn't rewrite it. Asking about a technology, as in "what is IPsec VTI?", gives a full write-up: what it is, why it is used, how it works, strengths and limits, a sample config and common problems. Questions such as "GRE over IPsec or VTI?" get a side-by-side table and how to choose. That is faster, and a small model gets no chance to change the facts. Where no model is allowed, the cards work on their own.

There is also a command dictionary: 11,018 commands for 46 kinds of devices and systems, each with what it does, where to type it and what it affects. "NX-OS commands" opens a list by topic, abbreviations such as `sh ip int br` are understood, and it translates between vendors ("show vlan brief on Juniper"). Commands that can cut traffic are marked. Questions and answers are in Korean.

Rarer Cisco commands come from a second index: 40,712 commands, each with a short Korean gloss and a link to where the name came from. Most are from the official command references; gaps were filled from Cisco's published YANG models and the pyATS parser list. 16,618 of them say what the command does. The rest are the command name put into Korean, enough to tell what it is about but not a substitute for the reference.

Cisco hardware specs can be looked up by model number ("C9300-48P specs", "C9300-48P vs C9200L-48P-4X"): ports, PoE budget, switching capacity, MAC and route scale for 838 models in 122 product families, copied from Cisco data sheets. Campus and industrial switches, ISR, ASR and NCS routers, Nexus, ASA and Firepower, access points, MDS and UCS are covered, including older gear such as Catalyst 4500, 6500 and ASA 5500-X. Values missing from the data sheet are shown as `?`. A model that is not in the table gets a plain "not in the table" instead of a similar model's numbers.

Often one command isn't enough. Asking for "Nexus anycast gateway config" returns the whole configuration in the order you would type it, with check commands, what they should show, and how to undo it. Every line comes with a short note on what it does. There are 177 technologies with 1,392 vendor-specific versions, covering Cisco, Arista, Juniper, HPE Aruba and Comware, Huawei, Fortinet, Palo Alto, Radware Alteon and others. Describing a symptom, such as "OSPF neighbors won't come up", returns a step-by-step playbook (100 of them): what to look at first, what each state in the output means, and how to fix it. Follow-ups like "and on Juniper?", "how do I check it?" or "what if it fails?" keep the context.

Trouble reports usually arrive as "only the third floor has no internet". For those it asks one thing at a time (did the PC get an IP, does the gateway answer) and narrows down where to look. Paste the output of a show command and it points out the odd lines and what to run next. It also does subnet math and drafts simple configs. Small models often get these wrong, so fixed rules answer them instead of the model. Typos are understood too.

The cards are summaries rather than copied text, and 870 of them carry a source page or address. The Cisco and VMware part was written by picking the useful chapters out of 54 official guides and regrouping them by technology; products missing from those guides, such as Catalyst Center, Intersight, Meraki, Duo and Brocade, were filled in from vendor web pages. It is far from complete, since vendors publish a guide per product and version.

There is also a page index of 54 Cisco and VMware documents, so it can tell you which page to read. If you add the PDFs yourself, it finds the English source for a Korean question. The PDFs aren't in the repository for copyright reasons.

Ask something like "where do I back up configs?" and it marks the button to press.

![Button guide](docs/images/ai-guide.png)

The AI can't log in to devices or change configs. More in [docs/ASSIST.md](docs/ASSIST.md) (Korean).

## Design and practice

### Rack design

Place racks on a floor plan and drag in equipment from a catalog of about 60 models. Drag one port to another to connect a cable.

![Rack design](docs/images/rack.png)

It checks U overlaps, depth, power and A/B redundancy, cable type and length, cooling and weight, and fixes what it can with one click. There is a 3D view, and you can export front views, a wiring diagram, a parts list and labels. Catalog dimensions and power are reference values, so check the vendor datasheet before real use.

### Simulation lab

Build a lab separate from monitoring and see how STP, VLAN, OSPF, BGP, HSRP, NAT and ACL work out. You configure it with per-vendor CLIs and trace which ACL and NAT a packet passes at each hop.

There are 56 failure scenarios to practice with, and you can import PNETLab or EVE-NG labs onto the map and open their real consoles.

## Also included

OS versions and end-of-support dates, public vulnerability (CVE) lookup, IP usage per subnet and duplicate IPs, and top conversations from NetFlow and sFlow. Work schedules and on-call shifts go on a calendar that syncs both ways with Notion. There are also handover notes, contract expiry reminders, a statistical engine that looks for warning signs in log patterns, and Prometheus export.

The full list is in [docs/FEATURES.md](docs/FEATURES.md) (Korean).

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

When you first point it at equipment in service, start with a health check using a read-only account. Get permission first if the devices belong to your company or a customer.

## Safety rules

An operations tool shouldn't cause an outage, so these are enforced in code, not settings.

- Change jobs don't run without admin approval. Config an admin enters directly through the console or bulk commands has no approval step, but it is written to the audit log.
- Health checks and inventory scans use only the show commands fixed in the code. They can't be changed from the UI.
- Fault injection is admin only, lab nodes only, and always restores afterwards.
- External AI can't be enabled from the UI, only through a server environment variable.
- If a device's SSH fingerprint changes, it disconnects without sending the password.
- Each audit entry is chained to the previous one's hash, so edits show up.

It listens on `127.0.0.1` by default. There are three roles (admin, operator, viewer) and two-factor authentication, and a partner's account can be limited to chosen customers. A console left alone for 30 minutes is disconnected. When a contract ends, that customer's accounts, config backups and console logs can be erased in one go.

The security design and known limits are in [SECURITY.md](SECURITY.md).

## Things I fixed along the way

- Devices that had never responded were counted as healthy, because the count was "total minus outages". Now only devices that actually responded count, and every screen uses the same calculation.
- The health check had a similar mistake: devices that timed out were counted as ok. They are now counted as failures, and items whose output was cut off are marked unreadable.
- When two customers used the same management IP, customer A's password was sent to customer B's device first. The host key is now checked before the password, and keys are remembered per customer.
- Unplugging the laptop's cable showed all 102 devices as down. It now tells a lost local link from dead devices.
- A web console stayed open for up to 12 hours after you walked away. It now closes after 30 minutes without input or output, and waits if a file copy is still running.
- Other secrets were encrypted, but SNMP community strings sat in a plaintext file. They are encrypted now, and old files are migrated.
- Attacking a test server showed that HTML could be injected into the rack view and formulas into exported CSV files. Both are blocked and have tests.
- A FortiGate question brought up Cisco and VMware documents as evidence. When a question names a vendor, other vendors' documents are now left out.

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

File roles and storage are described in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (Korean).

## Verification

In PNETLab I checked lab import, console access, applying config, outage detection, and SNMP polling from a Cisco IOS node.

Everything else was checked with programs that imitate devices and with automated tests. The field tool and change safety tests were also run on a Windows laptop; the health check, inventory scan, initial config and site visits were tested on Linux only.

| Test | Result |
|---|---|
| Lab fault injection | 23/23 |
| Health check, inventory, initial config, visits | 112/112 |
| Change safety (automatic rollback, risky commands) | 17/17 |
| SNMP v3, full backup and restore (including against net-snmp) | 52/52 |
| Per-customer permissions (214 APIs) | 1037/1037 |
| Attacks from outside | 59/59 |
| In-house AI card search, 122 newly worded questions | right card first for 74, within the top six for 103 |

To see how it copes with more devices, I ran a health check on 105 imitated ones at once. It took 98 seconds and the UI stayed responsive. Real devices answer more slowly, so expect longer.

The full list is in [docs/VERIFICATION.md](docs/VERIFICATION.md) (Korean). Unit tests run in GitHub Actions on every push.

Not checked yet:

- It has not been run on physical devices. The console cable was checked only with a fake port.
- Automatic rollback and the initial config were checked only with imitated devices. Try them on a lab device first.
- The health check's parsing was matched against about 250 published device outputs. Some items may be unreadable depending on the OS version.
- Commands for vendors other than Cisco were written from documentation and not tried on real equipment.
- For the start-at-boot mode I confirmed that it starts, but not the installer that needs administrator rights or an actual reboot.
- Config drafts from the in-house AI have not been tried on real devices. Read them and test in a lab first.
- The in-house AI's accuracy has not been measured with a real model. A 4B model can get facts wrong while rewording them, which is why matching cards are shown as they are.
- The in-house AI is slow. Two runs on a PC with 4 GB of graphics memory took 97 and 157 seconds. I worked on speed after that but haven't measured again.
- 2,053 of the 2,923 knowledge cards have not been compared with vendor documentation page by page.
- The command dictionary was written from known syntax and checked against whatever material I had. 1,034 of 1,138 IOS-XE commands and 570 of 719 NX-OS commands were found in vendor documents or public sources; for other vendors it is around half or less. Check with `?` before using a command for the first time.
- The configurations and playbooks have not been run on real devices either. I looked up the doubtful parts in vendor documents but did not compare every line. Addresses and names are examples; test in a lab first.
- On the last set of 68 questions written fresh, 45 went straight to the right configuration or playbook. The rest gave a related card, a list of candidates, or a wrong answer.

## Next

1. Check the health check, initial config, console cable and automatic rollback in PNETLab and on a real switch
2. Run automated fault injection in PNETLab and record the results
3. Measure the in-house AI's accuracy and speed with a real model
4. Connect a real Prometheus and Grafana
5. Monitor real equipment with a read-only account

Reasons and completion criteria are in [docs/ROADMAP.md](docs/ROADMAP.md), and past changes in [CHANGELOG.md](CHANGELOG.md) (both mostly Korean).

## License

[PolyForm Noncommercial 1.0.0](LICENSE). Free for personal learning, research and non-commercial use. Commercial use needs permission.
Third-party libraries are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Minbeom Kim, 2722kim@naver.com
