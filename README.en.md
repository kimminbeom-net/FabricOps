# FabricOps

[한국어](README.md) | English

[![tests](https://github.com/kimminbeom-net/FabricOps/actions/workflows/tests.yml/badge.svg)](https://github.com/kimminbeom-net/FabricOps/actions/workflows/tests.yml)

A web tool for watching network devices on a map and managing config changes from approval to rollback.
It also has an AI chat that runs on an in-house model, a rack designer, and a simulation lab for practicing failures.

![Monitoring map](docs/images/map.png)

This is demo mode. The topology is an example based on my team project's diagram, not real equipment.

## Why I made it

I was the PM of a team project called PacketON, where we built a network for a distribution company. My part was the HQ office network, the internet and VPN edges, and the WEB/WAS/DB servers.

Once it was built, running it was the next problem. One dead upstream device sets off a flood of alerts, config backups and change approvals live in separate places, and there is nowhere to practice handling an outage. I made this to work through those one at a time.

I used an AI tool (Claude) for the implementation. I decided the requirements and design and checked the behavior myself.

## Features

### Monitoring

Devices are checked every 10 seconds, and two missed checks in a row count as an outage. Devices that went down because of an upstream failure are grouped under that one cause. Alerts can go to Slack, Teams, Discord, Telegram or email.

It takes in SNMP, syslog, NetFlow and sFlow, and you can open an SSH or Telnet console in the browser.

### Change management

You write a change plan, an admin approves it, and it runs as backup, apply, verify. If the commands or target devices change after approval, it won't run. Rollback is never automatic; an operator starts it.

Configs are backed up daily, and you get an alert when lines change.

### In-house AI

A chat that looks up device status, past outages and documents before answering. It only uses Ollama on an in-house server and refuses models that run externally. I didn't train a model; it attaches the material it finds to the question (RAG).

586 networking topics are built in, so it works without adding manuals. If you add vendor PDFs, it can find the English source for a Korean question and give the page number. The PDFs aren't in the repository for copyright reasons.

![Evidence search](docs/images/ai-search.png)

This screen shows what material the AI would read for a question. It understands Korean field slang too.

Ask something like "where do I back up configs?" and it marks the button to press.

![Button guide](docs/images/ai-guide.png)

The AI can't log in to devices or change configs. More in [docs/ASSIST.md](docs/ASSIST.md) (Korean).

### Rack design

Place racks on a floor plan and drag equipment into them. Drag one port to another to connect a cable. It warns about U overlaps, power and cable length. There is a 3D view, and you can export a wiring diagram and a parts list.

![Rack design](docs/images/rack.png)

### Simulation lab

Works out STP, OSPF, BGP, HSRP, NAT and ACL behavior in a space separate from monitoring. It has per-vendor CLIs, packet tracing and 56 failure scenarios. You can also import PNETLab or EVE-NG labs and open their real consoles.

There are also config checks, CVE lookup, IP management, a calendar, handover notes and Notion sync. The full list is in [docs/FEATURES.md](docs/FEATURES.md) (Korean).

## Running it

On Windows, double-click `start-fabricops.bat` and open `https://127.0.0.1:8080`. You set the admin password on first run. Python 3.12 is recommended.

With Docker:

```bash
cp .env.example .env    # fill in ADMIN_PASSWORD and SECRET_KEY
docker compose up -d --build
```

On the devices, point logging and SNMP at this server.

```
logging host <FabricOps IP>
snmp-server community <string> RO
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

Other features were checked with simulated devices and automated tests. All test items and results are in [docs/VERIFICATION.md](docs/VERIFICATION.md) (Korean).

Not checked yet:

- It has not been run on physical devices.
- Commands for vendors other than Cisco were written from documentation and not tried on real equipment.
- The in-house AI's accuracy has not been measured with a real model. Small models get things wrong, so read the attached sources too.
- Answers are slow. Two runs on a PC with 4 GB of graphics memory took 97 and 157 seconds. I worked on speed after that but haven't measured again.
- 236 of the 586 built-in topics have not been compared with vendor documentation.

## Next

I plan to run automated fault injection in PNETLab, measure the AI's accuracy, and add SNMP v3. Reasons and order are in [docs/ROADMAP.md](docs/ROADMAP.md), and past changes in [CHANGELOG.md](CHANGELOG.md) (both mostly Korean).

## License

[PolyForm Noncommercial 1.0.0](LICENSE). Free for personal learning, research and non-commercial use. Commercial use needs permission.
Third-party libraries are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Minbeom Kim, 2722kim@naver.com
