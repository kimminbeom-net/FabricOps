"""시험용 장비: Cisco IOS 흉내를 내는 SSH · 텔넷 서버 (127.0.0.1 에서만 열림). 실제 장비가 아니라 정해진 글자를 돌려줍니다.

  python tests/fake_devices.py            # 2201~2204 SSH, 2305 텔넷, 2206 구형 SSH
  상태 바꾸기: 콘솔에서 'test break' (이웃 · 링크 하나 끊기) / 'test fix'
"""
import asyncio
import sys

import asyncssh

USER, PW, EN = "netadmin", "Lab-Pass-1", "Lab-Enable-1"
DEV: dict = {}                                         # 장비 -> {"run": 넣은 설정 줄, "saved": 저장된 줄, "reload": 예약(분), "cut": 관리 접속 끊김}
SEEN: list = []                                        # (장비, 사용자, 비밀번호) 누가 비밀번호를 받았는지 시험에서 확인
BROKEN: set = set()
PCS = {"10.10.10.21": ("0050.56aa.0021", "SW-ACC-1", "Gi1/0/5", 10), "10.10.10.22": ("0050.56aa.0022", "SW-ACC-1", "Gi1/0/6", 10),
       "10.10.20.31": ("0050.56bb.0031", "SW-ACC-2", "Gi1/0/9", 20)}


def dev_of(d: str) -> dict:
    return DEV.setdefault(d, {"run": [], "saved": [], "reload": 0, "cut": False})


def show(dev: str, c: str) -> str:
    b, core = dev in BROKEN or "ALL" in BROKEN, dev == "SW-CORE"
    c = " ".join(c.split())
    if c.startswith(("sh ", "sho ")):
        c = "show " + c.split(" ", 1)[1]
    if c.startswith("show running-config | include Last"):
        return f"! Last configuration change at 10:{'30' if b else '01'}:00 KST Sat Dec 26 2026 by netadmin\n! NVRAM config last updated at 10:02:00 KST Sat Dec 26 2026 by netadmin"
    if c.startswith("show running-config"):
        return (f"Building configuration...\n\nCurrent configuration : 1423 bytes\n!\nversion 15.2\nservice password-encryption\n!\nhostname {dev}\n!\nenable secret 9 $9$abcdefg\n!\n"
                "username netadmin privilege 15 secret 9 $9$hijk\nip domain-name lab.local\n!\ninterface GigabitEthernet1/0/1\n description UPLINK\n switchport mode trunk\n!\n"
                + ("" if b else "interface GigabitEthernet1/0/24\n description to-SERVER\n switchport access vlan 30\n!\n")
                + "".join(f"{l}\n" for l in dev_of(dev)["run"]) + "snmp-server community S3cretRO RO\nlogging host 10.0.0.9\n!\nline vty 0 4\n transport input ssh\n!\nend")
    if c.startswith("show reload"):
        return f"Reload scheduled for 12:00:00 KST in {dev_of(dev)['reload']} minutes" if dev_of(dev)["reload"] else "No reload is scheduled."
    if c.startswith("show processes cpu"):
        return f"CPU utilization for five seconds: 9%/0%; one minute: 8%; five minutes: {93 if b else 7}%"
    if c.startswith("show processes memory"):
        return "Processor Pool Total: 900000000 Used: 270000000 Free: 630000000\n lsmpi_io Pool Total: 6295128 Used: 6294296 Free: 832"
    if c == "show environment all":
        return ("FAN 1 is OK\nFAN 2 is " + ("FAULTY" if b else "OK") + "\nSYSTEM TEMPERATURE is OK\nSystem Temperature Value: 34 Degree Celsius\nYellow Threshold : 65 Degree Celsius\nRed Threshold    : 75 Degree Celsius\n"
                "SW  PID                 Serial#     Status           Sys Pwr  PoE Pwr  Watts\n--  ------------------  ----------  ---------------  -------  -------  -----\n1A  PWR-C1-350WAC       DCB1843X001  OK              Good     Good     350\n"
                + ("1B  PWR-C1-350WAC       DCB1843X002  No Input Power  Bad      Bad      350" if b else "1B  PWR-C1-350WAC       DCB1843X002  OK              Good     Good     350"))
    if c == "show interfaces":
        e = 5200 if b else 0
        return "\n".join(f"GigabitEthernet{n} is {st}\n" + (f"  Description: {ds}\n" if ds else "") + "  Full-duplex, 1000Mb/s, media type is 10/100/1000BaseTX\n  Input queue: 0/75/0/0 (size/max/drops/flushes); Total output drops: 0\n"
                         f"     {9000000 + er * 10} packets input, 812345678 bytes, 0 no buffer\n     {er} input errors, {er} CRC, 0 frame, 0 overrun, 0 ignored\n     8000000 packets output, 712345678 bytes, 0 underruns\n     0 output errors, 0 collisions, 1 interface resets"
                         for n, st, ds, er in (("1/0/1", "up, line protocol is up (connected)", "UPLINK", e), ("1/0/7", "down, line protocol is down (err-disabled)" if b else "down, line protocol is down (notconnect)", "", 0),
                                               ("1/0/24", "down, line protocol is down (notconnect)" if b else "up, line protocol is up (connected)", "to-SERVER", 0)))
    if c == "show interfaces transceiver":
        return ("                                 Optical   Optical\n           Temperature  Voltage  Tx Power  Rx Power\nPort       (Celsius)    (Volts)  (dBm)     (dBm)\n---------  -----------  -------  --------  --------\n"
                f"Gi1/0/1      31.1       3.29      -5.2      {'-9.9' if b else '-6.1'}")
    if c == "show ntp status":
        return "Clock is " + ("unsynchronized, stratum 16, no reference clock" if b else "synchronized, stratum 3, reference is 10.0.0.5")
    if c.startswith("dir"):
        return "122185728 bytes total (60825600 bytes free)"
    if c == "show logging":
        return ("Syslog logging: enabled\nLog Buffer (64000 bytes):\n\nDec 26 09:00:01: %SYS-5-CONFIG_I: Configured from console by netadmin on vty0\nDec 26 09:10:01: %LINK-3-UPDOWN: Interface GigabitEthernet1/0/5, changed state to up\n"
                + ("Dec 26 10:31:00: %PLATFORM_ENV-1-FRU_PS_SIGNAL_FAULTY: signal on power supply 1B is faulty" if b else ""))
    if c.startswith("show version"):
        return (f"Cisco IOS Software, C2960X Software (C2960X-UNIVERSALK9-M), Version 15.2(7)E8, RELEASE SOFTWARE (fc3)\n{dev} uptime is 3 weeks, 2 days, 1 hour\n"
                "System returned to ROM by power-on\nSystem image file is \"flash:/c2960x-universalk9-mz.152-7.E8.bin\"\ncisco WS-C2960X-24TS-L (APM86XXX) processor\nProcessor board ID FOC1234X0AB")
    if c.startswith("show ip interface brief"):
        return ("Interface              IP-Address      OK? Method Status                Protocol\nVlan1                  unassigned      YES NVRAM  administratively down down\n"
                f"Vlan10                 10.10.10.1      YES NVRAM  up                    up\nVlan20                 10.10.20.1      YES NVRAM  {'down                  down' if b else 'up                    up'}\n"
                f"GigabitEthernet1/0/1   unassigned      YES unset  up                    up\nGigabitEthernet1/0/24  unassigned      YES unset  {'down                  down' if b else 'up                    up'}")
    if c.startswith("show interfaces status"):
        return ("Port      Name               Status       Vlan       Duplex  Speed Type\nGi1/0/1   UPLINK             connected    trunk      a-full a-1000 10/100/1000BaseTX\n"
                f"Gi1/0/5   user-21            connected    10         a-full a-1000 10/100/1000BaseTX\nGi1/0/24  to-SERVER          {'notconnect  ' if b else 'connected   '} 30         a-full a-1000 10/100/1000BaseTX")
    if c.startswith("show cdp neighbors detail") or c.startswith("show cdp neighbors gi") and "detail" in c:
        return ""
    if c.startswith("show cdp neighbors"):
        h = "Capability Codes: R - Router, T - Trans Bridge, S - Switch\n\nDevice ID        Local Intrfce     Holdtme    Capability  Platform  Port ID\n"
        if core:
            return h + "SW-ACC-1.lab.local\n                 Gig 1/0/1         151              S I   WS-C2960X Gig 1/0/1\n" + ("" if b else "SW-ACC-2.lab.local\n                 Gig 1/0/2         163              S I   WS-C2960X Gig 1/0/1\n")
        return h + f"SW-CORE.lab.local\n                 Gig 1/0/1         140              R S I  WS-C3850- Gig 1/0/{1 if dev == 'SW-ACC-1' else 2}\n"
    if c.startswith("show ip ospf neighbor"):
        r = "Neighbor ID     Pri   State           Dead Time   Address         Interface\n1.1.1.2           1   FULL/DR         00:00:3" + str(3 + b) + "    10.0.12.2       GigabitEthernet1/0/23\n"
        return r + ("" if b else "1.1.1.3           1   FULL/BDR        00:00:36    10.0.13.3       GigabitEthernet1/0/22\n")
    if c.startswith("show ip bgp summary"):
        return ("BGP router identifier 1.1.1.1, local AS number 65001\n\nNeighbor        V           AS MsgRcvd MsgSent   TblVer  InQ OutQ Up/Down  State/PfxRcd\n"
                f"203.0.113.1     4        65010   {8123 + 5 * b}    8011       41    0    0 5d0{2 + b}h    {'Idle' if b else 12}")
    if c.startswith("show ip route"):
        return ("Codes: L - local, C - connected, S - static, O - OSPF\n\nGateway of last resort is 10.0.12.2 to network 0.0.0.0\n\nS*    0.0.0.0/0 [1/0] via 10.0.12.2\n"
                "C        10.10.10.0/24 is directly connected, Vlan10\nO        10.30.0.0/16 [110/2] via 10.0.12.2, 01:1" + ("2:04" if b else "1:59") + ", GigabitEthernet1/0/23\n"
                + ("" if b else "O        10.40.0.0/16 [110/2] via 10.0.13.3, 01:12:03, GigabitEthernet1/0/22\n"))
    if c.startswith("show standby brief"):
        return f"                     P indicates configured to preempt.\n                     |\nInterface   Grp  Pri P State   Active          Standby         Virtual IP\nVl10        10   110 P {'Standby 10.10.10.3      local           ' if b else 'Active  local           10.10.10.3      '}10.10.10.254"
    if c.startswith("show etherchannel summary"):
        return "Group  Port-channel  Protocol    Ports\n------+-------------+-----------+-----------------------------------------------\n1      Po1(SU)         LACP      Gi1/0/21(P)    Gi1/0/20(" + ("D" if b else "P") + ")"
    if c.startswith("show spanning-tree root"):
        return "                                        Root    Hello Max Fwd\nVlan                   Root ID          Cost    Time  Age Dly  Root Port\n---------------- -------------------- --------- ----- --- ---  ------------\nVLAN0010         24586 0011.2233.4455         0    2   20  15"
    if c.startswith("show vlan brief"):
        return "VLAN Name                             Status    Ports\n---- -------------------------------- --------- -------------------------------\n1    default                          active\n10   OFFICE                           active    Gi1/0/5, Gi1/0/6\n20   VOICE                            active"
    if c.startswith(("show mac address-table", "show mac-address-table")):
        h = "          Mac Address Table\n-------------------------------------------\n\nVlan    Mac Address       Type        Ports\n----    -----------       --------    -----\n"
        rows = []
        for ip, (mac, sw, port, vl) in PCS.items():
            if core:
                rows.append((vl, mac, "Gi1/0/1" if sw == "SW-ACC-1" else "Gi1/0/2"))
            elif dev == sw:
                rows.append((vl, mac, port))
            elif dev in ("SW-ACC-1", "SW-ACC-2"):
                rows.append((vl, mac, "Gi1/0/1"))
        want = c.split("address ")[-1] if "table address " in c else ""
        return h + "\n".join(f"{v:4}    {m}    DYNAMIC     {p}" for v, m, p in rows if not want or m == want.strip()) + f"\nTotal Mac Addresses for this criterion: {len(rows)}"
    if c.startswith(("show ip arp", "show arp")):
        if not core:
            return "Protocol  Address          Age (min)  Hardware Addr   Type   Interface\n"
        f = c.split("arp", 1)[1].replace("|", " ").replace("include", " ").split()
        return "Protocol  Address          Age (min)  Hardware Addr   Type   Interface\n" + "\n".join(f"Internet  {ip:15} {7:6}   {m}  ARPA   Vlan{v}" for ip, (m, s, p, v) in PCS.items() if not f or f[0] in (ip, m))
    if c.startswith("show interfaces "):
        n = c.split()[2]
        return (f"{n} is up, line protocol is up (connected)\n  Hardware is Gigabit Ethernet, address is 0011.2233.4401\n  Description: user-21\n  Full-duplex, 1000Mb/s, media type is 10/100/1000BaseTX\n"
                "     1200 packets input, 0 input errors, 0 CRC, 0 frame\n     5 minute input rate 12000 bits/sec, 9 packets/sec")
    if c.startswith("show inventory"):
        sn = {"SW-CORE": "FOC1234X0AB", "SW-ACC-1": "FOC1234X0AC"}.get(dev, "FOC1234X0AD")
        return (f'NAME: "1", DESCR: "WS-C2960X-24TS-L"\nPID: WS-C2960X-24TS-L  , VID: V05  , SN: {sn}\n\nNAME: "Switch 1 - Power Supply B", DESCR: "FRU Power Supply"\nPID: PWR-C1-350WAC     , VID: V02  , SN: '
                + ("DCB9999X777" if b else "DCB1843X002") + '\n\nNAME: "GigabitEthernet1/0/1", DESCR: "1000BaseSX SFP"\nPID: GLC-SX-MMD          , VID: V01  , SN: FNS1843X11A')
    return "% Invalid input detected at '^' marker."


async def cli(dev: str, read, write, priv: bool) -> None:
    cfg = False

    def pr():
        return f"{dev}{'(config)#' if cfg else '#' if priv else '>'}"
    write("\r\n" + pr())
    while True:
        l = await read()
        if l is None:
            return
        c = l.strip()
        if c in ("exit", "quit", "logout") and not cfg:
            return
        if c == "enable" and not priv:
            write("\r\nPassword: ")
            p = await read(False)
            if (p or "").strip() == EN:
                priv = True
            else:
                write("\r\n% Bad secrets\r\n")
        elif c.startswith("reload in"):
            if dev_of(dev)["run"] != dev_of(dev)["saved"]:
                write("\r\nSystem configuration has been modified. Save? [yes/no]: ")
                if "\x03" in (await read() or "\x03"):
                    pass
            else:
                write("\r\nProceed with reload? [confirm]")
                if not (await read() or "").strip():
                    dev_of(dev)["reload"] = int(c.split()[2])
        elif c == "reload cancel":
            dev_of(dev)["reload"] = 0
            write("\r\n***\r\n*** --- SHUTDOWN ABORTED ---\r\n***\r\n")
        elif c == "write memory" and priv:
            dev_of(dev)["saved"] = list(dev_of(dev)["run"])
            write("\r\nBuilding configuration...\r\n[OK]\r\n")
        elif cfg and c not in ("end", "exit"):
            d = dev_of(dev)
            if c.startswith("no ") and c[3:] in d["run"]:
                d["run"].remove(c[3:])
            elif not c.startswith("no "):
                d["run"].append(c)
            if c == "shutdown-mgmt":                    # 시험: 관리 접속이 끊기는 명령
                d["cut"] = True
        elif c.startswith(("conf t", "configure t")):
            cfg = priv
        elif c in ("end", "exit"):
            cfg = False
        elif c in ("test break", "test fix"):
            (BROKEN.add if c == "test break" else BROKEN.discard)("ALL")
        elif c.startswith("terminal ") or not c or cfg or c.startswith("write"):
            pass
        elif c.startswith("show running") and not priv:
            write("\r\n% Invalid input detected at '^' marker.\r\n")
        elif dev == "SW-SLOW" and c == "show interfaces":        # 낡은 장비: 결과를 내다가 중간에 한참 쉼
            o = show(dev, c).replace("\n", "\r\n")
            write("\r\n" + o[:len(o) // 2])
            await asyncio.sleep(3)
            write(o[len(o) // 2:] + "\r\n")
        elif dev == "SW-CUT" and c == "show interfaces":         # 결과를 내다가 접속이 끊기는 장비
            o = show(dev, c).replace("\n", "\r\n")
            write("\r\n" + o[:len(o) // 2])
            await asyncio.sleep(0.2)
            return
        else:
            write("\r\n" + show(dev, c).replace("\n", "\r\n") + "\r\n")
        write("\r\n" + pr())


def ssh_server(dev: str):
    class S(asyncssh.SSHServer):
        def begin_auth(self, u):
            return True

        def password_auth_supported(self):
            return True

        def validate_password(self, u, p):
            SEEN.append((dev, u, p))
            if dev_of(dev)["cut"]:
                return False
            return u.startswith(USER) and p == PW
    return S


async def start_ssh(dev: str, port: int, key=None, priv: bool | None = None, **kw):
    async def proc(p):
        priv1 = priv if priv is not None else not (p.get_extra_info("username") or "").endswith("-ro")
        if p.command:                                  # 'ssh 장비 show ...' 방식
            p.stdout.write((show(dev, p.command) if priv1 or "running" not in p.command else "% Invalid input detected at '^' marker.") + "\n")
            p.exit(0)
            return

        async def read(echo=True):
            try:
                l = await p.stdin.readline()
            except (asyncssh.BreakReceived, asyncssh.TerminalSizeChanged):
                return ""
            return l if l else None
        try:
            await cli(dev, read, p.stdout.write, priv1)
        except (BrokenPipeError, ConnectionError):
            pass
        p.exit(0)
    return await asyncssh.create_server(ssh_server(dev), "127.0.0.1", port, server_host_keys=[key or asyncssh.generate_private_key("ssh-rsa", key_size=2048)],
                                        process_factory=proc, line_editor=True, **kw)


async def start_telnet(dev: str, port: int, login: bool = True):
    async def conn(r, w):
        async def read(echo=True):
            b = bytearray()
            while True:
                x = await r.read(1)
                if not x:
                    return None
                if x == b"\xff":
                    await r.read(2)
                    continue
                if x in b"\r\n":
                    return b.decode("utf-8", "replace")
                b += x
                if echo:
                    w.write(x)

        def write(s):
            w.write(s.encode())
        try:
            if login:
                write("\r\nUser Access Verification\r\n\r\n")
                for _ in range(3):
                    write("Username: ")
                    u = ""
                    while not u:
                        u = await read()
                        if u is None:
                            return
                    write("\r\nPassword: ")
                    p = await read(False)
                    SEEN.append((dev, u, p))
                    if u == USER and p == PW:
                        break
                    write("\r\n% Login invalid\r\n\r\n")
                else:
                    return
            await cli(dev, read, write, True)
        except (ConnectionError, asyncio.IncompleteReadError):
            pass
        finally:
            w.close()
    return await asyncio.start_server(conn, "127.0.0.1", port)


OLD = {"kex_algs": ["diffie-hellman-group1-sha1"], "encryption_algs": ["aes128-cbc", "3des-cbc"], "mac_algs": ["hmac-sha1"], "signature_algs": ["ssh-rsa"]}


async def main():
    for d, p in (("SW-CORE", 2201), ("SW-ACC-1", 2202), ("SW-ACC-2", 2203), ("RT-EDGE", 2204)):
        await start_ssh(d, p)
    await start_telnet("SW-OLD-TN", 2305)
    await start_ssh("SW-OLD-SSH", 2206, **OLD)
    print(f"시험용 장비 켜짐 (127.0.0.1) 계정 {USER}", flush=True)
    await asyncio.Event().wait()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        sys.exit(0)
