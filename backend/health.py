"""FabricOps · 장비 상태 읽기: 조회 명령의 결과(글자)를 점검 항목별 판정으로 바꿈. 접속은 하지 않는 순수 함수 모음이라 시험하기 쉽다.

판정: ok 정상 · warn 확인 · bad 이상 · none 해당 없음(그 기능을 안 쓰거나 장비가 지원하지 않음) · unk 읽지 못함(출력은 있는데 뜻을 알 수 없음)
원칙: 확실히 읽은 것만 정상이라고 한다. 모르는 모양이면 unk 로 두어 사람이 원문을 보게 한다.
"""
from __future__ import annotations

import re
from datetime import datetime

ITEMS = [("up", "가동 시간"), ("cpu", "CPU"), ("mem", "메모리"), ("power", "전원"), ("fan", "팬"), ("temp", "온도"), ("alarm", "장비 알람"), ("ha", "장비 이중화"),
         ("gw", "게이트웨이 이중화"), ("po", "포트 채널"), ("ospf", "OSPF 이웃"), ("bgp", "BGP 이웃"), ("errdis", "차단된 포트"), ("err", "포트 에러"), ("lost", "끊긴 포트"),
         ("optic", "광 신호"), ("ntp", "시간 동기화"), ("saved", "설정 저장"), ("disk", "저장 공간"), ("log", "장비 로그")]
NAME = dict(ITEMS)
HINT = {
    "up": "계획한 재시작이 아니면 정전 · 장비 오류(crashinfo)를 확인하세요",
    "cpu": "어떤 프로세스가 쓰는지(show processes cpu sorted), 루프나 브로드캐스트가 있는지 보세요",
    "mem": "지난 점검보다 계속 늘면 메모리 누수일 수 있습니다. 재시작이나 OS 교체를 계획하세요",
    "power": "전원 케이블 · 멀티탭 · UPS 를 먼저 보고, 그래도 같으면 전원 모듈을 바꾸세요",
    "fan": "먼지와 흡기 · 배기 방향을 보고, 팬 모듈을 바꾸세요",
    "temp": "항온항습기, 앞뒤 공간, 팬 상태를 보세요",
    "alarm": "장비가 직접 올린 알람입니다. 내용을 보고 조치하세요",
    "ha": "한쪽이 죽어도 서비스가 되는 상태가 아닙니다. 상대 장비와 연결 케이블을 확인하세요",
    "gw": "상대 장비와 VLAN 이 이어져 있는지, 인터페이스가 살아 있는지 보세요",
    "po": "묶음에서 빠진 포트의 케이블과 양쪽 설정(LACP 방식 · 속도 · VLAN)을 맞춰 보세요",
    "ospf": "MTU · 영역 · hello 시간 · 인증이 양쪽 같은지 보세요",
    "bgp": "상대 주소로 핑이 되는지, AS 번호와 인증이 맞는지 보세요",
    "errdis": "막힌 이유(BPDU guard · port-security 등)를 먼저 없앤 뒤 shutdown / no shutdown 하세요",
    "err": "CRC 는 대부분 케이블 · SFP · 접촉 문제입니다. 케이블을 바꾸고 카운터를 지운 뒤 다시 보세요. 출력 버림은 대역폭이 모자란 것입니다",
    "lost": "지난 점검 때 연결돼 있던 포트입니다. 일부러 뺀 것이 아니면 상대 장비와 케이블을 보세요",
    "optic": "커넥터 청소 → 패치 코드 교체 → SFP 교체 순서로 보세요",
    "ntp": "시간이 틀리면 로그 시각과 인증서가 어긋납니다. NTP 서버까지 통신되는지 보세요",
    "saved": "재시작하면 바뀐 설정이 사라집니다. 내용을 확인하고 저장하세요",
    "disk": "안 쓰는 OS 이미지와 crashinfo 파일을 정리하세요",
    "log": "반복되는 메시지부터 원인을 찾으세요",
}
LIMITS = {"cpu_w": 70, "cpu_b": 90, "mem_w": 80, "mem_b": 90, "disk": 10, "err": 100, "rx_db": 3}
LIMIT_RANGE = {"cpu_w": (10, 100), "cpu_b": (10, 100), "mem_w": (10, 100), "mem_b": (10, 100), "disk": (1, 50), "err": (1, 1000000), "rx_db": (1, 20)}

# 항목에 필요한 출력 -> 명령 후보 (앞의 것이 안 되면 다음 것). 모두 조회 명령
CMDS: dict[str, dict[str, list[str]]] = {
    "ios": {"ver": ["show version"], "cpu": ["show processes cpu | include CPU utilization"], "mem": ["show processes memory | include Total"], "env": ["show environment all", "show environment"],
            "stack": ["show switch"], "ring": ["show switch stack-ports summary"], "hsrp": ["show standby brief"], "vrrp": ["show vrrp brief"], "po": ["show etherchannel summary"],
            "ospf": ["show ip ospf neighbor"], "bgp": ["show ip bgp summary"], "ifs": ["show interfaces"], "optic": ["show interfaces transceiver"], "ntp": ["show ntp status"],
            "saved": ["show running-config | include Last configuration|NVRAM config"], "disk": ["dir | include free"], "log": ["show logging"]},
    "nxos": {"ver": ["show version"], "cpu": ["show processes cpu | include utilization", "show system resources"], "mem": ["show system resources"], "env": ["show environment"], "vpc": ["show vpc"],
             "hsrp": ["show hsrp brief"], "vrrp": ["show vrrp"], "po": ["show port-channel summary"], "ospf": ["show ip ospf neighbors"], "bgp": ["show ip bgp summary"], "ifs": ["show interface"],
             "optic": ["show interface transceiver details"], "ntp": ["show ntp peer-status"], "saved": ["show running-config diff"], "disk": ["dir"], "log": ["show logging logfile", "show logging"]},
    "eos": {"ver": ["show version"], "cpu": ["show processes top once"], "env_p": ["show environment power", "show system environment power"], "env_f": ["show environment cooling", "show system environment cooling"],
            "env_t": ["show environment temperature", "show system environment temperature"], "mlag": ["show mlag"], "vrrp": ["show vrrp brief"], "po": ["show port-channel summary"], "ospf": ["show ip ospf neighbor"],
            "bgp": ["show ip bgp summary"], "ifs": ["show interfaces"], "optic": ["show interfaces transceiver"], "ntp": ["show ntp status"], "saved": ["show running-config diffs"], "disk": ["dir flash:"],
            "log": ["show logging"]},
    "asa": {"ver": ["show version"], "cpu": ["show cpu usage"], "mem": ["show memory"], "env": ["show environment"], "fo": ["show failover"], "ifs": ["show interface"], "ntp": ["show ntp status"],
            "disk": ["dir"], "log": ["show logging"]},
    "junos": {"ver": ["show version"], "boot": ["show system uptime"], "re": ["show chassis routing-engine"], "env": ["show chassis environment"], "alarm": ["show chassis alarms"], "alarm2": ["show system alarms"],
              "vrrp": ["show vrrp summary"], "ospf": ["show ospf neighbor"], "bgp": ["show bgp summary"],
              "ifs": ['show interfaces extensive | match "Physical interface|Description|Link-mode|Errors: "'], "optic": ["show interfaces diagnostics optics"], "ntp": ["show ntp status"], "disk": ["show system storage"]},
    "vrp": {"ver": ["display version"], "cpu": ["display cpu-usage", "display cpu"], "mem": ["display memory-usage", "display memory"], "env": ["display device"], "env_p": ["display power"], "env_f": ["display fan"],
            "env_t": ["display temperature all", "display temperature"], "stack": ["display stack"], "vrrp": ["display vrrp brief"], "po": ["display eth-trunk"], "ospf": ["display ospf peer brief"], "bgp": ["display bgp peer"],
            "ifs": ["display interface"], "optic": ["display transceiver verbose"], "ntp": ["display ntp-service status", "display ntp status"], "saved": ["compare configuration"], "disk": ["dir"], "log": ["display logbuffer"]},
    "comware": {"ver": ["display version"], "cpu": ["display cpu-usage"], "mem": ["display memory"], "env_p": ["display power"], "env_f": ["display fan"], "env_t": ["display environment"], "stack": ["display irf"],
                "vrrp": ["display vrrp"], "po": ["display link-aggregation verbose"], "ospf": ["display ospf peer"], "bgp": ["display bgp peer ipv4", "display bgp peer"], "ifs": ["display interface"],
                "optic": ["display transceiver diagnosis interface"], "ntp": ["display ntp-service status"], "saved": ["display current-configuration diff"], "disk": ["dir"], "log": ["display logbuffer"]},
    "aoscx": {"ver": ["show system"], "env_p": ["show environment power-supply"], "env_f": ["show environment fan"], "env_t": ["show environment temperature"], "vsx": ["show vsx status"], "vrrp": ["show vrrp brief"],
              "po": ["show lacp interfaces"], "ospf": ["show ip ospf neighbors"], "bgp": ["show bgp ipv4 unicast summary"], "ifs": ["show interface"], "ntp": ["show ntp status"],
              "saved": ["checkpoint diff startup-config running-config"]},
    "fortios": {"ver": ["get system status"], "cpu": ["get system performance status"], "env": ["execute sensor list"], "fo": ["get system ha status"], "ospf": ["get router info ospf neighbor"],
                "bgp": ["get router info bgp summary"], "ntp": ["diagnose sys ntp status"]},
}
CMDS["nxos"]["ver"].append("show version | no-more")
PAGER = {"aoscx": ["no page"]}

UNSUP = re.compile(r"(% ?Invalid|% ?Incomplete|% ?Ambiguous|% ?Unrecognized|Unrecognized command|Wrong parameter|Incomplete command|syntax error|unknown command|Unknown action|Command fail|Invalid input|"
                   r"command parse error|Error: ?(Unrecognized|Incomplete|Wrong|Ambiguous|The)|Too many parameters|Permission denied|not authorized|Command authorization failed|Cmd exec error|Invalid interface)", re.I)
UNUSED = re.compile(r"(not (active|enabled|running|configured|supported|present|in use)|isn't running|is disabled|no .{0,30}(configured|found|running)|feature .* (disabled|not enabled)|no information|does not (exist|support))", re.I)


def unsupported(o: str) -> bool:
    return bool(UNSUP.search((o or "")[:400]))


def item(st: str, val: str = "", why: str = "", rows=None) -> dict:
    return {"st": st, "val": val, "why": why, "rows": (rows or [])[:40]}


NONE = item("none", "", "이 장비에서 지원하지 않거나 쓰지 않는 기능입니다")
UNK = item("unk", "", "출력은 받았지만 읽지 못했습니다. 원문을 보고 직접 판단하세요")
RANK = {"none": 0, "ok": 0, "unk": 1, "warn": 2, "bad": 3}


def worst(sts) -> str:
    sts = [s for s in sts if s != "none"]
    return max(sts, key=lambda s: (RANK[s], s == "ok")) if sts else "none"


# ================================================================ 숫자 · 시간
def uptime_sec(t: str) -> int | None:
    """'3 weeks, 2 days, 1 hour' · '68 days, 15 min' · '3w2d 01:02' 를 초로"""
    n, hit = 0, False
    for v, u in re.findall(r"(\d+)\s*(years?|weeks?|days?|hours?|hrs?|minutes?|mins?|seconds?|secs?|y|w|d|h|m|s)(?:\(s\))?(?![A-Za-z])", t):
        k = u[0] if u[:2] not in ("mi", "se") else {"mi": "m", "se": "s"}[u[:2]]
        n += int(v) * {"y": 31536000, "w": 604800, "d": 86400, "h": 3600, "m": 60, "s": 1}[k]
        hit = True
    m = re.search(r"(?<![\d:])(\d{1,2}):(\d{2})(?::(\d{2}))?(?![\d:])", t)
    if m:
        n += int(m[1]) * 3600 + int(m[2]) * 60 + int(m[3] or 0)
        hit = True
    return n if hit else None


def boot_of(f: str, r: dict) -> tuple[int | None, str]:
    """(가동 시간 초, 재시작 이유)"""
    v = r.get("ver") or ""
    why = re.search(r"(?:System returned to ROM by|Last reload reason:?|Reload reason:|^\s*Reason:|Reboot Cause\s*:?)\s*(.+)", v, re.M | re.I)
    why = why[1].strip()[:120] if why else ""
    if f == "junos":
        m = re.search(r"System booted:.*?\((.+?) ago\)", r.get("boot") or "")
        return (uptime_sec(m[1]) if m else None), why
    src = (r.get("cpu") or "") if f == "fortios" else v
    for rx in (r"^\S+ uptime is (.+)$", r"[Uu]ptime is (.+)$", r"^\s*Up ?[Tt]ime\s*:\s*(.+)$", r"^\S+ up (\d.+)$"):
        m = re.search(rx, src, re.M)
        if m:
            return uptime_sec(m[1]), why
    return None, why


def p_up(f, r, prev, gap, lim):
    s, why = boot_of(f, r)
    if s is None:
        return UNK if r.get({"junos": "boot", "fortios": "cpu"}.get(f, "ver")) else NONE
    d = f"{s // 86400}일" if s >= 86400 else f"{s // 3600}시간 {s % 3600 // 60}분"
    if gap and s < gap - 600:
        return item("warn", d, "지난 점검 뒤에 재시작했습니다", [f"재시작 이유: {why}"] if why else [])
    return item("ok", d)


def _lvl(v: float, w: float, b: float) -> str:
    return "bad" if v >= b else "warn" if v >= w else "ok"


def cpu_of(f: str, r: dict) -> float | None:
    t = (r.get("cpu") or "") + "\n" + (r.get("re") or "") + "\n" + ((r.get("ver") or "") if f == "aoscx" else "")
    if f == "aoscx":
        m = re.search(r"CPU Util \(% avg 5 min\)\s*:\s*(\d+)", t) or re.search(r"CPU Util \(%\)\s*:\s*(\d+)", t)
        return float(m[1]) if m else None
    v = [float(x) for x in re.findall(r"(?:five minutes?|5 minutes?)\s*[:=]\s*(\d+(?:\.\d+)?)\s*%", t, re.I)]           # Cisco · 화웨이
    v += [float(x) for x in re.findall(r"(\d+(?:\.\d+)?)%\s+in last 5 minutes", t, re.I)]                               # H3C (슬롯마다)
    if v:
        return max(v)
    if f == "junos":
        m = re.search(r"5 min CPU utilization:.*?Idle\s+(\d+) percent", t, re.S) or re.search(r"Idle\s+(\d+) percent", t)
        return 100.0 - float(m[1]) if m else None
    m = re.search(r"(\d+(?:\.\d+)?)\s*%?\s*id(?:le)?\b", t)
    if m:
        return round(100 - float(m[1]), 1)
    m = re.search(r"CPU (?:Usage|utilization)\s*:\s*(\d+(?:\.\d+)?)\s*%", t, re.I)
    return float(m[1]) if m else None


def mem_of(f: str, r: dict) -> float | None:
    t = "\n".join(r.get(k) or "" for k in (("mem",) if f in ("ios", "nxos", "asa", "vrp", "comware") else ("re", "ver", "cpu")))
    m = re.search(r"Processor\s+Pool Total:\s*(\d+)\s+Used:\s*(\d+)", t) or re.search(r"^\s*Total:\s*(\d+),\s*Used:\s*(\d+)", t, re.M) or re.search(r"Memory usage:\s*(\d+)K total,\s*(\d+)K used", t)
    if m:
        return round(100 * int(m[2]) / max(1, int(m[1])), 1)
    if f == "eos":                                     # 캐시는 언제든 비울 수 있으므로 쓰는 중으로 세지 않음
        a, b = re.search(r"Mem\s*:\s*([\d.]+)k? total", t), re.search(r"([\d.]+) avail Mem", t)
        if a and b:
            return round(100 - 100 * float(b[1]) / max(1.0, float(a[1])), 1)
        c = [re.search(rx, t) for rx in (r"Mem:.*?([\d.]+)k? free", r"Mem:.*?([\d.]+)k? buffers", r"Swap:.*?([\d.]+)k? cached")]
        if a and all(c):
            return round(max(0.0, 100 - 100 * sum(float(x[1]) for x in c) / max(1.0, float(a[1]))), 1)
    m = re.search(r"Total memory:\s*(\d+) kB.*?Free memory:\s*(\d+) kB", t, re.S)
    if m:
        return round(100 - 100 * int(m[2]) / max(1, int(m[1])), 1)
    fr = [float(x) for x in re.findall(r"^\s*(?:Mem:)?\s*(?:\d+\s+){5,6}(\d+(?:\.\d+)?)%", t, re.M)]                     # H3C FreeRatio
    if fr:
        return round(100 - min(fr), 1)
    v = [float(x) for x in re.findall(r"(?:Memory Usage \(%\)\s*:|Memory Using Percentage(?: Is)?:|Used Rate:|Memory utilization|Used memory:[^\n(]*\(\s*|Memory states:|Memory:[^\n(]*used \()\s*(\d+(?:\.\d+)?)", t, re.I)]
    return max(v) if v else None


def p_cpu(f, r, prev, gap, lim):
    v = cpu_of(f, r)
    if v is None:
        return UNK if (r.get("cpu") or r.get("re") or f == "aoscx" and r.get("ver")) else NONE
    s = _lvl(v, lim["cpu_w"], lim["cpu_b"])
    return item(s, f"{v:g}%", "" if s == "ok" else f"기준 {lim['cpu_w' if s == 'warn' else 'cpu_b']}% 이상입니다")


def p_mem(f, r, prev, gap, lim):
    v = mem_of(f, r)
    if v is None:
        return UNK if any(r.get(k) for k in ("mem", "re")) else NONE
    s, why = _lvl(v, lim["mem_w"], lim["mem_b"]), ""
    if s != "ok":
        why = f"기준 {lim['mem_w' if s == 'warn' else 'mem_b']}% 이상입니다"
    elif prev:
        o = mem_of(f, prev)
        if o is not None and v - o >= 15:
            s, why = "warn", f"지난 점검({o:g}%)보다 {v - o:g}%p 늘었습니다"
    return item(s, f"{v:g}%", why)


# ================================================================ 전원 · 팬 · 온도 (줄마다 어느 묶음인지와 상태 낱말을 봄)
SEC = [("temp", re.compile(r"(?i)\btemp(erature)?s?\b|celsius|thermal|\binlet\b|\boutlet\b|hot ?spot|\bsensor\b")), ("fan", re.compile(r"(?i)\bfans?\b|cooling|\bfan[\d_(]|\bfan-|\brpm\b")),
       ("power", re.compile(r"(?i)power suppl|\bpsu?\b|\bps[ -]?\d|\bpem ?\d|\bpwr\b|pwr\d|sys pwr|power source|\bpower\b|external adapter|internal ps|\b[vi](in|out)\b|^p:?$"))]
HEAD = re.compile(r"(?i)^(?=.*\b(status|state|sensor|limit|description|supply|model|thresh\w*|measurement|speed|online|item|register|temp(erature)?|alert)\b)(?!.*\b(ok|good|normal|green|bad|fail\w*|absent|present|is)\b)(?:[^\d:]|I2C)*$")
SKIPL = re.compile(r"(?i)\b(threshold|air filter|zone speed|persistency)\b|^\s*(total\b|n/a -)")
_W = r"(?<![\w\-])(?:%s)(?![\w\-])"                     # 모델 이름(PWR-1011-AC-RED 같은)의 일부를 상태로 읽지 않게
E_BAD = re.compile("(?i)" + _W % r"fail(?:ed|ure|sure)?|faulty|(?!default)\w*fault(?:_\w+)?|lost|notsupply|bad|not ?ok|shutdown|shut|fail/shut|red|no input(?: power)?|power loss|loss|abnormal|offline|powered-dn|power denied|error|out of range|critical|major|over ?temp\w*|unregistered|check")
E_OK0 = re.compile(r"(?i)\b(fault|error|alarm|fail\w*)s?\s*[:=]\s*(none|no|0)\b|\bno (faults?|alarms?|errors?)\b")
E_WARN = re.compile("(?i)" + _W % "yellow|warning|minor|unknown|testing|degraded")
E_OK = re.compile("(?i)" + _W % "ok|good|normal|green|powered-up|available|supply|active|spinning")
E_EMPTY = re.compile("(?i)" + _W % "not present|absent|empty|not installed|no fan|vacant")
DEG = re.compile(r"(?i)(?<![\w.])(\d{1,3}(?:\.\d+)?)\s*(?:°\s*)?(?:c\b|celsius|degrees? c)")


def env_rows(txt: str, sec: str = "") -> dict[str, list]:
    """{'power': [(상태, 줄), ...], 'fan': ..., 'temp': ...}. sec 이 있으면 모두 그 묶음"""
    out: dict[str, list] = {"power": [], "fan": [], "temp": []}
    cur, blk = sec, ""
    for raw in txt.replace("\r", "").split("\n"):
        l = raw.strip()
        if not l or re.match(r"^[-=+\s|]+$", l):
            continue
        jc = re.match(r"^(Temp|Power|Fans?|Misc|Routing Engines|Cooling)\s{2,}\S", raw)                                # Junos: 첫 칸이 분류
        if jc:
            cur = {"T": "temp", "P": "power", "F": "fan", "C": "fan"}.get(jc[1][0], "")
        elif not sec:
            if re.match(r"^(Clock|Module\s+Model|Misc)\b", l):
                cur = ""
                continue
            hit = next((k for k, rx in SEC if rx.search(l)), None)
            lead = next((k for k, rx in SEC if rx.match(l) or rx.search(re.split(r"[:]|\s{3,}", l)[0])), None)
            head = bool(HEAD.match(l)) or l.endswith(":")
            if re.match(r"(?i)^(SW|Power)\s.*(sys pwr|watts)", l) or re.match(r"(?i)^(power suppl|power source|supply )", l):
                cur = "power"
            elif head and hit:
                cur = lead or hit
            elif lead:
                cur = lead
        if HEAD.match(l) or l.endswith(":"):
            blk = l.rstrip(":")[:40]
            continue
        if not cur or cur not in out or SKIPL.search(l):
            continue
        txt_l = E_OK0.sub("", l)
        st = ("empty" if E_EMPTY.search(txt_l) else "bad" if E_BAD.search(txt_l) else "ok" if E_OK.search(txt_l) else "warn" if E_WARN.search(txt_l) else "")
        if re.search(r"(?i)redundancy mode", l):
            st = "warn" if re.search(r"(?i)\(operational\)\s+non-redundant", l) and not re.search(r"(?i)redundancy mode \(configured\)\s+non-redundant", txt) else ""
        if st:
            out[cur].append((st, (f"{blk} · " if blk and re.match(r"(?i)(state|status)\b", l) else "") + re.sub(r"\s{2,}", "  ", l)[:140]))
    return out


def huawei_dev(txt: str) -> dict[str, list]:
    """display device: PWR · FAN 줄과 나머지 카드"""
    out: dict[str, list] = {"power": [], "fan": [], "card": []}
    for l in txt.split("\n"):
        if not re.search(r"\b(Present|Absent|Offline)\b", l):
            continue
        k = "power" if re.search(r"(?i)\bpwr\d*\b", l) else "fan" if re.search(r"(?i)\bfan\d*\b", l) else "card"
        st = "empty" if "Absent" in l else "bad" if re.search(r"\b(Offline|Abnormal|Unregistered|Fault|PowerOff)\b", l) else "ok" if "Normal" in l else "warn"
        out[k].append((st, re.sub(r"\s{2,}", "  ", l.strip())[:140]))
    return out


def env_all(f: str, r: dict) -> dict[str, list]:
    out: dict[str, list] = {"power": [], "fan": [], "temp": []}
    if f == "vrp" and r.get("env"):
        d = huawei_dev(r["env"])
        out["power"] += d["power"]
        out["fan"] += d["fan"]
    elif f == "fortios":
        for l in (r.get("env") or "").split("\n"):
            m = re.search(r"\balarm=(\d)", l)
            if m:
                k = "fan" if re.search(r"(?i)fan", l) else "temp" if re.search(r"(?i)temp|therm|\btd\d|lm\d", l) else "power"
                out[k].append(("bad" if m[1] != "0" else "ok", re.sub(r"\s{2,}", "  ", l.strip())[:140]))
    elif r.get("env"):
        out = env_rows(r["env"])
    if f == "comware":                                 # H3C 는 상태 대신 기준 온도를 같이 줌
        for m in re.finditer(r"^\s*(\d+\s+[A-Za-z]\w*\s+\d+)\s+(\d{1,3})\s+(?:-?\d+|NA)\s+(\d+|NA)\s+(\d+|NA)(?:\s+\S+)?\s*$", r.get("env_t") or "", re.M):
            v = int(m[2])
            out["temp"].append(("bad" if m[4] != "NA" and v >= int(m[4]) else "warn" if m[3] != "NA" and v >= int(m[3]) else "ok", f"{re.sub(chr(32) + '+', ' ', m[1])} · {v} C"))
    for src, k in (("env_p", "power"), ("env_f", "fan"), ("env_t", "temp")):
        if r.get(src) and not out[k]:
            out[k] = env_rows(r[src], k)[k]
    return out


def _env_item(k: str, f: str, r: dict) -> dict:
    rows = env_all(f, r)[k]
    src = [r.get(x) for x in ("env", {"power": "env_p", "fan": "env_f", "temp": "env_t"}[k])]
    if not rows and any(re.search(r"(?i)\bno (power supplies|fans?|temperature sensors?)\b", x or "") for x in src):
        return item("none", "", "장비에 해당 부품이 없습니다")
    if not rows:
        return UNK if r.get({"power": "env_p", "fan": "env_f", "temp": "env_t"}[k]) else item("none", "", "장비가 이 정보를 주지 않습니다") if any(src) else NONE
    use = [x for x in rows if x[0] != "empty"]
    bad, warn, empty = [x[1] for x in rows if x[0] == "bad"], [x[1] for x in rows if x[0] == "warn"], len(rows) - len(use)
    st = "bad" if bad else "warn" if warn else "ok" if use else "none"
    if k == "temp":
        t = "\n".join(x for x in src if x)
        now = [float(re.search(r"(\d+) C$", x[1])[1]) for x in rows if f == "comware" and re.search(r"(\d+) C$", x[1])] or [float(m[1]) for l in t.split("\n") if not SKIPL.search(l) for m in [DEG.search(l)] if m]
        val = f"최고 {max(now):g}℃" if now and max(now) < 130 else f"{len(use)}곳 확인"
    else:
        val = f"{len(use)}개" + (f" · 빈 자리 {empty}" if empty else "")
    return item(st, val, f"{len(bad) + len(warn)}개가 정상이 아닙니다" if st in ("bad", "warn") else "", bad + warn)


def p_power(f, r, prev, gap, lim):
    x = _env_item("power", f, r)
    if x["st"] == "ok" and prev:                       # 지난번에는 두 개였는데 하나가 통째로 안 보이는 경우
        a = [y for y in env_all(f, prev)["power"] if y[0] == "ok"]
        b = [y for y in env_all(f, r)["power"] if y[0] == "ok"]
        if len(b) < len(a):
            return item("warn", x["val"], f"지난 점검 때는 정상 전원이 {len(a)}개였습니다", [y[1] for y in b])
    return x


def p_fan(f, r, prev, gap, lim):
    return _env_item("fan", f, r)


def p_temp(f, r, prev, gap, lim):
    return _env_item("temp", f, r)


def p_alarm(f, r, prev, gap, lim):
    if f == "vrp" and r.get("env"):
        c = [x for x in huawei_dev(r["env"])["card"] if x[0] in ("bad", "warn")]
        return item("bad", f"{len(c)}건", "정상이 아닌 보드가 있습니다", [x[1] for x in c]) if c else item("ok", "없음")
    t = [r.get("alarm"), r.get("alarm2")]
    if not any(x is not None and x.strip() for x in t if x):
        return NONE
    rows = [l.strip() for x in t if x for l in x.split("\n") if re.match(r"^\d{4}-\d{2}-\d{2}", l.strip())]
    if rows:
        return item("bad" if any("Major" in l for l in rows) else "warn", f"{len(rows)}건", "장비가 올린 알람이 있습니다", rows)
    return item("ok", "없음") if any(re.search(r"No alarms", x or "", re.I) for x in t) else UNK


# ================================================================ 이중화
def rows_ha(f: str, r: dict) -> list[tuple[str, str]]:
    out = []
    s = r.get("stack") or ""
    if f == "ios" and s:
        mem = re.findall(r"^\s*(\*?\s*\d+)\s+(Active|Standby|Member|Master)[ \t]+(\S+)[ \t]+(\d+)[ \t]+(\S+)?[ \t]+(\S.*?)[ \t]*$", s, re.M)
        if len(mem) > 1:
            for n, role, _, _, _, st in mem:
                out.append(("ok" if re.fullmatch(r"(?i)ready", st.strip()) else "bad", f"스택 {n.strip(' *')}번 ({role}) {st.strip()}"))
            for l in (r.get("ring") or "").split("\n"):
                m = re.match(r"^\s*(\d/\d)\s+(\w+)\s", l)
                if m and m[2].lower() in ("down", "absent"):
                    out.append(("warn", f"스택 케이블 {m[1]} {m[2]} (한 줄만 이어져 있음)"))
    if f == "vrp" and s:
        mem = re.findall(r"^\s*(\d+)\s+(Master|Standby|Slave)\s+([0-9a-f\-]+)\s+(\d+)", s, re.M | re.I)
        if len(mem) > 1:
            out += [("ok", f"스택 {m[0]}번 ({m[1]})") for m in mem]
        if re.search(r"Stack topology type:\s*Link", s) and len(mem) > 2:
            out.append(("warn", "스택이 링이 아니라 한 줄(Link)로 이어져 있습니다"))
    if f == "comware" and s:
        mem = re.findall(r"^\s*([*+]*)\s*(\d+)\s+(\d+)?\s*(Master|Standby|Slave|Loading)\s", s, re.M)
        if len(mem) > 1:
            out += [("bad" if m[3] == "Loading" else "ok", f"IRF {m[1]}번 ({m[3]})") for m in mem]
    v = r.get("vpc") or ""
    if v and re.search(r"vPC domain id\s*:\s*\d+", v):
        for k, good in (("Peer status", r"peer adjacency formed ok"), ("vPC keep-alive status", r"peer is alive"), ("Configuration consistency status", r"success")):
            m = re.search(rf"^{k}\s*:\s*(.+)$", v, re.M)
            if m:
                out.append(("ok" if re.search(good, m[1], re.I) else "bad", f"{k}: {m[1].strip()}"))
        for m in re.finditer(r"^(\d+)\s+(Po\d+)\s+(\S+)\s+(\S+)", v, re.M):
            if int(m[1]) != 1 or "Peer-link" not in v or m[2] not in v.split("vPC status")[0]:
                if m[3].lower().startswith("down"):
                    out.append(("warn", f"vPC {m[1]} ({m[2]}) {m[3]}"))
    m = re.search(r"^state\s*:\s*(\S+)", r.get("mlag") or "", re.M)
    if m and m[1].lower() != "disabled":
        t = r["mlag"]
        for k, good in (("state", "active"), ("negotiation status", "connected"), ("peer-link status", "up"), ("local-int status", "up")):
            x = re.search(rf"^{k}\s*:\s*(\S+)", t, re.M)
            if x:
                out.append(("ok" if x[1].lower() == good else "bad", f"MLAG {k}: {x[1]}"))
        x = re.search(r"^Active-partial\s*:\s*(\d+)", t, re.M)
        if x and int(x[1]):
            out.append(("warn", f"MLAG 포트 {x[1]}개가 한쪽만 연결됨"))
    t = r.get("fo") or ""
    if f == "asa" and re.search(r"^Failover On", t, re.M):
        ho = re.findall(r"(This host|Other host):\s*(\w+)\s*-\s*(.+)", t)
        for h, unit, st in ho:
            out.append(("ok" if re.match(r"(Active|Standby Ready)\s*$", st.strip()) else "bad", f"{'이 장비' if h.startswith('This') else '상대 장비'} ({unit}) {st.strip()}"))
        for h, body in re.findall(r"^\s*(This host|Other host):\s*\w+[ \t]*\n(.*?)(?=^\s*(?:This|Other) host:|\Z)", t, re.S | re.M):        # Active/Active: 그룹마다 상태
            for g, st in re.findall(r"Group (\d+)\s+State:\s*(.+)", body):
                ho.append((h, g, st))
                out.append(("ok" if re.match(r"(Active|Standby Ready)\s*$", st.strip()) else "bad", f"{'이 장비' if h.startswith('This') else '상대 장비'} 그룹 {g} {st.strip()}"))
        if len(ho) < 2:
            out.append(("bad", "상대 장비 정보가 없습니다"))
        for m in re.finditer(r"Interface (\S+) \([^)]*\):\s*(Failed|No Link|Unknown)[^\n]*", t):
            out.append(("warn", f"감시 포트 {m[0].strip()}"))
        m = re.search(r"Version: Ours (\S+), Mate (\S+)", t)
        if m and m[1] != m[2]:
            out.append(("warn", f"OS 버전이 다릅니다 (이 장비 {m[1]} · 상대 {m[2]})"))
    if f == "fortios" and re.search(r"^Mode:\s*HA", t, re.M):
        m = re.search(r"HA Health Status:\s*(.+)", t)
        if m:
            out.append(("ok" if m[1].strip() == "OK" else "bad", f"HA {m[1].strip()}"))
        for x in re.finditer(r"^\s+(\S+?)\(updated[^)]*\):\s*(in-sync|out-of-sync)", t, re.M):
            out.append(("ok" if x[2] == "in-sync" else "bad", f"설정 동기화 {x[1]}: {x[2]}"))
    t = r.get("vsx") or ""
    if t and re.search(r"ISL", t):
        for k, good in (("ISL channel", r"In-Sync"), ("ISL mgmt channel", r"operational"), ("Config Sync Status", r"in-sync")):
            m = re.search(rf"{k}\s*:\s*(.+)", t, re.I)
            if m:
                out.append(("ok" if re.search(good, m[1], re.I) else "bad", f"VSX {k}: {m[1].strip()}"))
    return out


def _rows_item(rows, unit: str, src, bad_why: str) -> dict:
    if not rows:
        return UNK if src == "unk" else item("none", "", "쓰지 않는 기능입니다") if src else NONE
    b, w = [x[1] for x in rows if x[0] == "bad"], [x[1] for x in rows if x[0] == "warn"]
    st = "bad" if b else "warn" if w else "ok"
    return item(st, f"{len(rows)}{unit}", bad_why if st != "ok" else "", b + w)


def p_ha(f, r, prev, gap, lim):
    rows = rows_ha(f, r)
    if prev:
        o = [x for x in rows_ha(f, prev) if x[1].startswith(("스택 ", "IRF "))]
        n = [x for x in rows if x[1].startswith(("스택 ", "IRF "))]
        if len(o) > max(1, len(n)):
            rows = rows or [("bad", "스택에 한 대만 남았습니다")]
            rows.append(("bad", f"지난 점검 때는 스택이 {len([x for x in o if '케이블' not in x[1]])}대였습니다"))
    return _rows_item(rows, "개 확인", any(r.get(k) for k in ("stack", "vpc", "mlag", "fo", "vsx")), "이중화가 온전하지 않습니다")


def rows_gw(f: str, r: dict) -> list[tuple[str, str]]:
    out = []
    t = re.sub(r"^(\S+)\s*\n\s+(?=\d+\s+\d+)", r"\1 ", r.get("hsrp") or "", flags=re.M)      # 이름이 길어 두 줄로 나온 것을 한 줄로
    for m in re.finditer(r"^\s*(\S+)\s+(\d+)\s+(\d+)\s+(?:P\s+)?(Active|Standby|Init|Listen|Speak|Learn)\s+(\S+)\s+(\S+)", t, re.M | re.I):
        st = m[4].lower()
        s = "bad" if st == "init" else "ok" if st in ("active", "standby") else "warn"
        if st == "active" and m[6].lower() == "unknown":
            s = "warn"
        out.append((s, f"{m[1]} 그룹 {m[2]} {m[4]}" + (" · 상대(Standby)가 없습니다" if st == "active" and m[6].lower() == "unknown" else "")))
    t = r.get("vrrp") or ""
    if f == "comware":
        for m in re.finditer(r"^\s*(\S+)\s+(\d+)\s+(Master|Backup|Initialize|Inactive)\s", t, re.M):
            out.append(("ok" if m[3] in ("Master", "Backup") else "bad", f"{m[1]} VRID {m[2]} {m[3]}"))
    elif f == "vrp":
        for m in re.finditer(r"^\s*(\d+)\s+(Master|Backup|Initialize)\s+(\S+)", t, re.M):
            out.append(("ok" if m[2] != "Initialize" else "bad", f"{m[3]} VRID {m[1]} {m[2]}"))
    elif f == "junos":
        for m in re.finditer(r"^(\S+)\s+(up|down)\s+(\d+)\s+(master|backup|init\w*|unknown|idle)", t, re.M | re.I):
            out.append(("ok" if m[4].lower() in ("master", "backup") else "bad", f"{m[1]} 그룹 {m[3]} {m[4]}"))
    else:
        for m in re.finditer(r"^\s*(\S+)\s+(\d+)\s.*?\b(Master|Backup|Init|Active|Standby|Disabled|Stopped)\b", t, re.M | re.I):
            if m[1].lower() not in ("interface", "vlan") or m[2]:
                out.append(("ok" if m[3].lower() in ("master", "backup", "active", "standby") else "bad", f"{m[1]} 그룹 {m[2]} {m[3]}"))
    return out


def p_gw(f, r, prev, gap, lim):
    x = _rows_item(rows_gw(f, r), "그룹", bool(r.get("hsrp") or r.get("vrrp")), "게이트웨이 이중화가 온전하지 않습니다")
    if x["st"] == "ok" and prev:
        a = {y[1].rsplit(" ", 1)[0]: y[1].rsplit(" ", 1)[1] for y in rows_gw(f, prev) if y[0] == "ok"}
        b = {y[1].rsplit(" ", 1)[0]: y[1].rsplit(" ", 1)[1] for y in rows_gw(f, r)}
        ch = [f"{k}: {a[k]} → {b[k]}" for k in a if k in b and a[k].lower() != b[k].lower()]
        if ch:
            return item("warn", x["val"], "지난 점검 뒤에 역할이 바뀌었습니다", ch)
    return x


def rows_po(f: str, r: dict) -> list[tuple[str, str]]:
    t, out = r.get("po") or "", []
    if f in ("ios", "nxos", "eos"):
        cur = None
        for l in t.split("\n"):
            m = re.search(r"\b(Po\d+)\(([A-Za-z*]+)\)\s*(.*)$", l) or (re.match(r"^(\s{20,})()(\S+\([\w*+\-^/]+\).*)$", l) if cur else None)
            if not m:
                if l.strip():
                    cur = None if not cur or re.match(r"^\S", l) else cur
                continue
            if m[1].startswith("Po"):
                cur = [m[1], m[2], ""]
                out.append(cur)
            cur[2] += " " + m[3]
        res = []
        for nm, fl, ports in out:
            ps = re.findall(r"([A-Z][A-Za-z\-]*\d[\d/.]*)\(([^)]+)\)", ports)
            good = [p for p, x in ps if re.search(r"P|bndl|H|hot", x)]
            off = [f"{p}({x})" for p, x in ps if not re.search(r"P|bndl|H|hot", x)]
            down = "U" not in fl or "D" in fl
            if not ps and down:
                res.append(("none", nm))
            else:
                res.append(("bad" if down and not good else "warn" if off else "ok", f"{nm}" + (" 전체 끊김" if down and not good else "") + (f" · 빠진 포트 {', '.join(off)}" if off else "")))
        return [x for x in res if x[0] != "none"]
    if f == "vrp":
        for b in re.split(r"(?=^Eth-Trunk\d+'s state)", t, flags=re.M):
            m = re.match(r"(Eth-Trunk\d+)'s state", b)
            if m:
                b0 = b.split("Partner:")[0]
                off = re.findall(r"^(\S+\d/\d\S*)\s+(Down|Unselect)", b0, re.M)
                up = re.search(r"Operate status:\s*(\w+)", b0)
                res = "bad" if up and up[1].lower() != "up" else "warn" if off else "ok"
                out.append((res, m[1] + (" 전체 끊김" if res == "bad" else "") + (f" · 빠진 포트 {', '.join(x[0] for x in off)}" if off else "")))
    if f == "comware":
        for b in re.split(r"(?=^Aggregat(?:e|ion) Interface:)", t, flags=re.M):
            m = re.match(r"Aggregat(?:e|ion) Interface:\s*(\S+)", b)
            if m:
                loc = re.split(r"^Remote:", b, flags=re.M)[0]
                ps = re.findall(r"^\s*(\S*\d+/\d+/\d+\S*?)(?:\([RMAC]+\))?\s+(S|U|I)\s", loc, re.M)
                off = [p for p, s in ps if s != "S"]
                out.append(("bad" if ps and len(off) == len(ps) else "warn" if off else "ok", m[1] + (f" · 빠진 포트 {', '.join(off)}" if off else "")))
    if f == "aoscx":
        loc = re.split(r"^Partner details", t, flags=re.M)[0]
        for m in re.finditer(r"^(\d+/\d+/\d+)\s+(\S+)\s+\d+\s+\d+\s+(\S+)\s+(?:\S+\s+\d+\s+\d+\s+)?(up|down|lacp-block|\S+)?\s*$", loc, re.M):
            ok = "C" in m[3] and "D" in m[3]
            out.append(("ok" if ok else "warn", f"{m[2]} · {m[1]} ({m[3]})"))
    return out


def p_po(f, r, prev, gap, lim):
    return _rows_item(rows_po(f, r), "개", bool(r.get("po")), "묶음에서 빠진 포트가 있습니다")


IPL = re.compile(r"(?<![\d.])(\d{1,3}(?:\.\d{1,3}){3})(?![\d.])")


def rows_ospf(f: str, r: dict) -> list[tuple[str, str]]:
    out = []
    for l in (r.get("ospf") or "").split("\n"):
        m = re.search(r"\b(FULL|2-?WAY|EXSTART|EXCHANGE|LOADING|INIT|DOWN|ATTEMPT)\b", l, re.I)
        ip = IPL.findall(l)
        if m and ip and not re.search(r"(?i)process|router id|total", l):
            out.append(("ok" if re.match(r"(?i)full|2-?way", m[1]) else "bad", f"{ip[0]} {m[1].upper()}"))
    return out


def rows_bgp(f: str, r: dict) -> list[tuple[str, str]]:
    out, seen = [], set()
    for l in (r.get("bgp") or "").split("\n"):
        if re.search(r"(?i)router id|identifier|local (router|as)|table version|activity|groups:|peers:", l):
            continue
        m = IPL.search(l)
        if not m or len(l.split()) < 6 or m[1] in seen:
            continue
        tail = l[m.end():]
        w = re.search(r"\b(Idle|Active|Connect|OpenSent|OpenConfirm|Estab\w*)\b(\s*\((?:Admin|PfxCt|NoIf)\))?", tail)
        seen.add(m[1])
        if w and not w[1].startswith("Estab"):
            out.append(("off" if w[2] and "Admin" in w[2] else "bad", f"{m[1]} {w[1]}{w[2] or ''}"))
        elif w or re.search(r"(\s\d+|\d+/\d+/\d+(?:/\d+)?.*)\s*$", tail):
            out.append(("ok", f"{m[1]} Established"))
    return out


def _nbr(rows, old, src) -> dict:
    x = _rows_item([y for y in rows if y[0] != "off"], "개", src, "연결되지 않은 이웃이 있습니다")
    gone = [y[1].split()[0] for y in old if y[0] == "ok" and y[1].split()[0] not in {z[1].split()[0] for z in rows}]
    if gone:
        return item("bad", x["val"] or "0개", "지난 점검 때 있던 이웃이 없습니다", x["rows"] + [f"사라진 이웃 {g}" for g in gone])
    return x


def p_ospf(f, r, prev, gap, lim):
    return _nbr(rows_ospf(f, r), rows_ospf(f, prev) if prev else [], bool(r.get("ospf")))


def p_bgp(f, r, prev, gap, lim):
    return _nbr(rows_bgp(f, r), rows_bgp(f, prev) if prev else [], bool(r.get("bgp")))


# ================================================================ 인터페이스
SHORT = [("HundredGigE", "Hu"), ("HundredGigabitEthernet", "Hu"), ("FortyGigabitEthernet", "Fo"), ("FortyGigE", "Fo"), ("TwentyFiveGigE", "Twe"), ("TwentyFiveGigabitEthernet", "Twe"), ("TenGigabitEthernet", "Te"),
         ("FiveGigabitEthernet", "Fi"), ("TwoGigabitEthernet", "Tw"), ("GigabitEthernet", "Gi"), ("FastEthernet", "Fa"), ("Ethernet", "Et"), ("port-channel", "Po"), ("Port-Channel", "Po"), ("Port-channel", "Po")]
VIRTUAL = re.compile(r"(?i)^(vl|vlan|lo|null|nu|tu|bvi|bdi|vlanif|vlan-interface|loopback|nve|virtual|dialer|cellular|nas|lsi|\.local|gr-|ip-|mt-|pp0|st0|irb|jsrv|vme|dsc|ipip|pim|tap|gre|mtun|demux|cbp|pip|esi|rbeb|fti|vtep|bme|inloop|register|aux|async|vs|control|in[bB])")
BLK = {"ios": r"^(?P<n>[A-Za-z][\w\-]*[\d/.:]*\d?)\s+is\s+(?P<s>administratively down|up|down|reset|deleted|standby mode)(?P<w>[^\n]*)$", "asa": r"^Interface (?P<n>\S+) \"[^\"]*\", is (?P<s>administratively down|up|down)(?P<w>[^\n]*)$",
       "aoscx": r"^Interface (?P<n>\S+) is (?P<s>up|down)(?P<w>[^\n]*)$", "vrp": r"^(?P<n>\S+) current state\s*:\s*(?P<s>Administratively DOWN|UP|DOWN)(?P<w>[^\n]*)$",
       "junos": r"^Physical interface: (?P<n>[^,]+), (?P<w>Enabled|Administratively down|Disabled)[^\n]*?Physical link is (?P<s>Up|Down)"}
CW = re.compile(r"^ ?(?P<n>[A-Z][\w\-]*\d+(?:/\d+)*(?::\d+)?)(?:\s*\n\s*Current state| current state)\s*:\s*(?P<s>UP|DOWN|Administratively DOWN)(?P<w>[^\n]*)$", re.M)


def short(n: str) -> str:
    for a, b in SHORT:
        if n.startswith(a):
            return b + n[len(a):]
    return n


def _n(rx: str, t: str) -> int:
    m = re.search(rx, t, re.I | re.S)
    return int(m[1]) if m else 0


def ifs_of(f: str, t: str) -> dict[str, dict]:
    if not t:
        return {}
    rx = CW if f == "comware" else re.compile(BLK["ios" if f in ("ios", "nxos", "eos") else f], re.M) if f in ("ios", "nxos", "eos", *BLK) else None
    if not rx:
        return {}
    ms, out = list(rx.finditer(t)), {}
    for i, m in enumerate(ms):
        b = t[m.end():ms[i + 1].start() if i + 1 < len(ms) else len(t)]
        s, w = m["s"].lower(), m["w"] or ""
        d = re.search(r"^\s*Description\s*:\s*(\S.*)$", b, re.M)
        if f in ("vrp", "comware") and re.search(r"^\s*Line protocol (?:current )?state\s*:\s*DOWN", b[:400], re.M):
            w += " line protocol is down"
        adm = "administratively" in (s + w).lower() or w == "Disabled" or bool(re.search(r"^\s*admin state is down", b, re.M | re.I))
        x = {"up": s == "up" and "protocol is down" not in w.lower(), "adm": adm, "dis": bool(re.search(r"err-?disabled|error ?disabled", w, re.I)), "desc": d[1].strip()[:80] if d else "",
             "half": bool(re.search(r"half-?duplex|Duplex:\s*HALF", b, re.I)) and s == "up"}
        if f == "aoscx":
            rx_, _, tx_ = b.partition("\n Tx")
            x.update(pin=_n(r"(\d+)\s+total packets", rx_), ein=_n(r"(\d+)\s+errors", rx_), crc=_n(r"(\d+)\s+CRC", rx_), eout=_n(r"(\d+)\s+errors", tx_), drop=_n(r"(\d+)\s+dropped", tx_), pout=_n(r"(\d+)\s+total packets", tx_))
        elif f == "junos":
            er = [int(v) for v in re.findall(r"\bErrors: (\d+)", b)]
            x.update(pin=0, pout=0, ein=er[0] if er else 0, eout=er[1] if len(er) > 1 else 0, crc=_n(r"Framing errors: (\d+)", b), drop=0)
        elif f == "vrp":
            i_, _, o_ = b.partition("Output:")
            x.update(pin=_n(r"Input:\s*(\d+) packets", i_), pout=_n(r"^\s*(\d+) packets", o_), ein=_n(r"Total Error:\s*(\d+)", i_), crc=_n(r"\bCRC:\s*(\d+)", i_), eout=_n(r"Total Error:\s*(\d+)", o_),
                     drop=_n(r"Discard:\s*(\d+)", o_))
        elif f == "comware":
            x.update(pin=_n(r"Input \(total\):\s*(\d+)", b), pout=_n(r"Output \(total\):\s*(\d+)", b), ein=_n(r"(\d+) input errors", b), crc=_n(r"(\d+) CRC", b), eout=_n(r"(\d+) output errors", b), drop=0)
        else:
            x.update(pin=_n(r"(\d+)\s+(?:packets input|input packets)", b), pout=_n(r"(\d+)\s+(?:packets output|output packets)", b), ein=_n(r"(\d+)\s+input errors?\b", b), crc=_n(r"(\d+)\s+CRC", b),
                     eout=_n(r"(\d+)\s+output errors?\b", b), drop=_n(r"(?:Total )?output drops:\s*(\d+)", b) or _n(r"(\d+)\s+output discards?", b))
        out[m["n"]] = x
    return out


def p_errdis(f, r, prev, gap, lim):
    p = ifs_of(f, r.get("ifs") or "")
    if not p:
        return UNK if r.get("ifs") else NONE
    if f not in ("ios", "nxos", "eos"):
        return item("none", "", "이 장비 종류는 확인하지 못합니다")
    b = [f"{short(k)}" + (f" ({x['desc']})" if x["desc"] else "") for k, x in p.items() if x["dis"]]
    return item("bad", f"{len(b)}개", "장비가 스스로 막은 포트입니다 (err-disabled)", b) if b else item("ok", "없음")


def p_err(f, r, prev, gap, lim):
    p = {k: x for k, x in ifs_of(f, r.get("ifs") or "").items() if not VIRTUAL.match(k)}
    if not p:
        return NONE if not r.get("ifs") else item("none", "", "물리 포트가 없습니다") if ifs_of(f, r["ifs"]) else UNK
    old = ifs_of(f, prev.get("ifs") or "") if prev else {}
    rows, big = [], False
    for k, x in p.items():
        o = old.get(k)
        d = {c: (x[c] - o[c] if o and x[c] >= o[c] else x[c]) for c in ("ein", "crc", "eout", "drop", "pin", "pout")}       # 재시작 · 카운터 초기화면 지금 값 그대로
        t = []
        for c, l, tot in (("ein", "입력 에러", "pin"), ("eout", "출력 에러", "pout")):
            if d[c] >= lim["err"] and (o or not d[tot] or d[c] / d[tot] >= 1e-6):
                t.append(f"{l} {d[c]:,}" + (f" (CRC {d['crc']:,})" if c == "ein" and d["crc"] else ""))
                big = big or bool(d[tot] and d[c] / d[tot] >= 0.01)
        if d["drop"] >= max(10000, lim["err"]) and d["pout"] and d["drop"] / d["pout"] >= 0.001:
            t.append(f"출력 버림 {d['drop']:,}")
        if x["half"]:
            t.append("반이중(half duplex)으로 연결됨")
        if t:
            rows.append(f"{short(k)}" + (f" ({x['desc']})" if x["desc"] else "") + " · " + " · ".join(t))
    since = "지난 점검 뒤 늘어난 수" if old else "처음 점검이라 카운터 전체 값"
    n = len([1 for x in p.values() if x["up"]])
    return item("bad" if big else "warn", f"{len(rows)}개 포트", since, rows) if rows else item("ok", f"연결된 포트 {n}개", since)


def p_lost(f, r, prev, gap, lim):
    p = ifs_of(f, r.get("ifs") or "")
    if not p:
        return UNK if r.get("ifs") else NONE
    if not prev or not prev.get("ifs"):
        return item("none", "", "지난 점검이 없어 다음부터 비교합니다")
    o = ifs_of(f, prev["ifs"])
    gone = [(k, x) for k, x in p.items() if o.get(k, {}).get("up") and not x["up"] and not x["dis"]]
    named = [f"{short(k)} ({x['desc'] or o[k]['desc']})" + (" · 관리자가 끔" if x["adm"] else "") for k, x in gone if x["desc"] or o[k]["desc"] or re.match(r"(?i)po|bridge-agg|eth-trunk|ae\d|lag", k)]
    if named:
        return item("warn", f"{len(named)}개", "설명이 적힌 포트가 지난 점검 뒤 끊겼습니다", named)
    return item("ok", "없음" + (f" · 단말 포트 {len(gone)}개는 꺼져 있음" if gone else ""))


# ================================================================ 광모듈
def optics_of(f: str, t: str) -> dict[str, dict]:
    """포트 -> {tx, rx, fl}. fl: '--' '++' 알람, '-' '+' 경고"""
    out: dict[str, dict] = {}
    if not t:
        return out
    num = lambda s: float(s) if re.fullmatch(r"-?\d+(?:\.\d+)?", s) else None                    # noqa: E731
    if f in ("ios", "eos"):
        for l in t.split("\n"):
            m = re.match(r"^\s*([A-Z][a-zA-Z]*\d[\d/.]*)\s+(.+)$", l)
            if not m:
                continue
            v, fl = [], ""
            for w in re.sub(r"\S+ ago\s*$", "", m[2]).split():
                if w in ("++", "+", "-", "--"):
                    fl = w if v and len(w) >= len(fl) else fl
                elif num(w) is not None or w == "N/A":
                    v.append(num(w))
            if len(v) >= 4:
                out[m[1]] = {"tx": v[-2] if len(v) < 6 else v[3], "rx": v[-1] if len(v) < 6 else v[4], "fl": fl}
    elif f == "nxos":
        for b in re.split(r"(?=^Ethernet\S+\s*$)", t, flags=re.M):
            m = re.match(r"(Ethernet\S+)", b)
            tx = re.findall(r"Tx Power\s+(-?[\d.]+|N/A)(?: dBm)?\s*(\+\+|--|\+|-(?=\s))?", b)
            rx = re.findall(r"Rx Power\s+(-?[\d.]+|N/A)(?: dBm)?\s*(\+\+|--|\+|-(?=\s))?", b)
            if m and rx:
                fls = [x[1] for x in tx + rx if x[1]]
                rv = [num(x[0]) for x in rx if num(x[0]) is not None]
                tv = [num(x[0]) for x in tx if num(x[0]) is not None]
                out[m[1]] = {"tx": min(tv) if tv else None, "rx": min(rv) if rv else None, "fl": max(fls, key=len) if fls else ""}
    elif f == "junos":
        for b in re.split(r"(?=^Physical interface:)", t, flags=re.M):
            m = re.match(r"Physical interface: (\S+)", b)
            rx = re.search(r"(?:Receiver signal average optical power|Laser receiver power)\s*:.*?/\s*(-?[\d.]+|- Inf) dBm", b)
            tx = re.search(r"Laser output power\s*:.*?/\s*(-?[\d.]+|- Inf) dBm", b)
            if m and (rx or tx):
                al = re.findall(r"(?:Laser|Module)[^\n]*(alarm|warning)\s*:\s*On", b)
                out[m[1].rstrip(",")] = {"tx": num(tx[1]) if tx else None, "rx": (num(rx[1]) if num(rx[1]) is not None else -40.0) if rx else None, "fl": "--" if "alarm" in al else "-" if al else ""}
    elif f == "vrp":
        for b in re.split(r"(?=^\S+ transceiver information:)", t, flags=re.M):
            m = re.match(r"(\S+) transceiver information", b)
            rx, tx = re.search(r"RX Power\s*\(dBM\)\s*:\s*(-?[\d.]+)", b, re.I), re.search(r"TX Power\s*\(dBM\)\s*:\s*(-?[\d.]+)", b, re.I)
            if m and rx:
                hi = lambda k: (re.search(rf"{k}\s*\(dBM\)\s*:\s*(-?[\d.]+)", b, re.I) or [None, None])[1]            # noqa: E731
                lo, up = hi(r"RX Power Low Threshold"), hi(r"RX Power High Threshold")
                v = float(rx[1])
                out[m[1]] = {"tx": float(tx[1]) if tx else None, "rx": v, "fl": "--" if lo and v < float(lo) else "++" if up and v > float(up) else ""}
    elif f == "comware":
        for b in re.split(r"(?=^\S+ transceiver diagnostic information:)", t, flags=re.M):
            m = re.match(r"(\S+) transceiver", b)
            v = re.search(r"^\s*(?:\[\w+\]\s*)?(-?\d+)\s+([\d.]+)\s+([\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*$", b, re.M)
            if m and v:
                out[m[1]] = {"tx": float(v[5]), "rx": float(v[4]), "fl": ""}
    return out


def p_optic(f, r, prev, gap, lim):
    p = optics_of(f, r.get("optic") or "")
    if not p:
        return item("none", "", "신호 세기를 알려 주는 광모듈이 없습니다") if r.get("optic") is not None else NONE
    up = {short(k): x for k, x in ifs_of(f, r.get("ifs") or "").items()}
    old = optics_of(f, prev.get("optic") or "") if prev else {}
    rows, bad, lit = [], False, 0
    for k, x in p.items():
        i = up.get(short(k))
        if i and not i["up"] or x["rx"] is None:       # 꺼진 포트는 빛이 없는 것이 당연함
            continue
        lit += 1
        nm = f"{short(k)}" + (f" ({i['desc']})" if i and i["desc"] else "")
        o = old.get(k)
        if x["fl"]:
            bad = bad or len(x["fl"]) == 2
            rows.append(f"{nm} · 받는 빛 {x['rx']:g} dBm · 보내는 빛 {x['tx'] if x['tx'] is not None else '-'} dBm · 장비 기준 {'벗어남' if len(x['fl']) == 2 else '경고'}")
        elif o and o["rx"] is not None and o["rx"] - x["rx"] >= lim["rx_db"]:
            rows.append(f"{nm} · 받는 빛이 지난 점검보다 {o['rx'] - x['rx']:.1f} dB 약해짐 ({o['rx']:g} → {x['rx']:g} dBm)")
    if rows:
        return item("bad" if bad else "warn", f"{len(rows)}개 포트", "빛의 세기가 정상 범위가 아니거나 약해졌습니다", rows)
    return item("ok", f"{lit}개 포트") if lit else item("none", "", "빛을 받고 있는 광 포트가 없습니다")


# ================================================================ 시간 · 저장 · 저장 공간 · 로그
def p_ntp(f, r, prev, gap, lim):
    t = r.get("ntp")
    if not t:
        return NONE
    if f == "nxos":
        if re.search(r"^\s*\*\s*\S+", t, re.M) or re.search(r"^\*", t, re.M):
            return item("ok", "맞음")
        return item("warn", "안 맞음", "NTP 서버를 쓰지 않거나 동기화되지 않았습니다") if re.search(r"Total peers|peer", t, re.I) else UNK
    if re.search(r"unsynchroni[sz]ed|not synchroni[sz]ed|leap_alarm|sync_unspec|synchronized:\s*no", t, re.I):
        return item("warn", "안 맞음", "NTP 서버와 동기화되지 않았습니다")
    if re.search(r"synchroni[sz]ed|leap_none|synchronised to", t, re.I):
        return item("ok", "맞음")
    if UNUSED.search(t):
        return item("warn", "안 씀", "NTP 를 쓰지 않습니다. 로그 시각이 틀릴 수 있습니다")
    return UNK


MON = {m: i for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}


def _ios_time(s: str) -> datetime | None:
    m = re.search(r"(\d{1,2}):(\d{2}):(\d{2})(?:\.\d+)?\s+\S+\s+\w{3}\s+(\w{3})\s+(\d{1,2})\s+(\d{4})", s)
    try:
        return datetime(int(m[6]), MON[m[4]], int(m[5]), int(m[1]), int(m[2]), int(m[3])) if m else None
    except (KeyError, ValueError):
        return None


def p_saved(f, r, prev, gap, lim):
    if f in ("junos", "fortios"):
        return item("none", "", "설정이 바로 저장되는 장비입니다")
    t = r.get("saved")
    if t is None:
        return NONE
    if f == "ios":
        a, b = re.search(r"Last configuration change at (.+)", t), re.search(r"NVRAM config last updated at (.+)", t)
        if not a:
            return item("ok", "저장됨", "켠 뒤로 바뀐 설정이 없습니다") if b or not t.strip() else UNK
        by = re.search(r" by (\S+)", a[1])
        who = f"마지막 변경 {a[1].strip()[:70]}"
        if not b:
            return item("warn", "저장 안 됨", "바꾼 뒤 저장한 기록이 없습니다", [who])
        x, y = _ios_time(a[1]), _ios_time(b[1])
        if not x or not y:
            return UNK
        return item("warn", "저장 안 됨", f"마지막 저장 뒤에 설정이 바뀌었습니다{' (' + by[1] + ')' if by else ''}", [who, f"마지막 저장 {b[1].strip()[:70]}"]) if (x - y).total_seconds() > 60 else item("ok", "저장됨")
    if f == "vrp":
        if re.search(r"(is|are) the same|no difference", t, re.I) and not re.search(r"not the same", t, re.I):
            return item("ok", "저장됨")
        return item("warn", "저장 안 됨", "저장한 설정과 지금 설정이 다릅니다", [l.strip() for l in t.split("\n") if l.strip()][:8]) if re.search(r"not the same|differ|=====", t, re.I) else UNK
    if re.search(r"No difference", t, re.I):
        return item("ok", "저장됨")
    d = [l.rstrip() for l in t.split("\n") if re.match(r"^\s*[+\-](?![+\-])\s*\S", l) and not re.match(r"^\s*[+\-]\s*(!|Time|\*)", l)]
    return item("warn", "저장 안 됨", "저장한 설정과 지금 설정이 다릅니다", d[:12]) if d else item("ok", "저장됨")


def p_disk(f, r, prev, gap, lim):
    t = r.get("disk")
    if not t:
        return NONE
    if f == "junos":
        v = [(int(m[1]), m[2]) for m in re.finditer(r"\s(\d+)%\s+(/|/var|/\.mount/var|/\.mount|/config|/mfs)\s*$", t, re.M)]
        if not v:
            return UNK
        u, w = max(v)
        free = 100 - u
        return item("warn" if free < lim["disk"] else "ok", f"{free}% 남음", f"{w} 가 거의 찼습니다" if free < lim["disk"] else "")
    m = re.search(r"(\d[\d,]*)\s*(?:K?B|bytes?)\s+total\s*\((\d[\d,]*)\s*(?:K?B|bytes?)\s+free", t, re.I)
    if m:
        tot, fr = int(m[1].replace(",", "")), int(m[2].replace(",", ""))
    else:
        a, b = re.search(r"(\d+) bytes free", t), re.search(r"(\d+) bytes total", t)
        if not (a and b):
            return UNK
        tot, fr = int(b[1]), int(a[1])
    if not tot:
        return NONE
    p = round(100 * fr / tot)
    return item("warn" if p < lim["disk"] else "ok", f"{p}% 남음", f"남은 공간이 {lim['disk']}% 아래입니다" if p < lim["disk"] else "")


LOGRX = [re.compile(r"%(?P<n>[A-Z][A-Z0-9_]*(?:-[A-Z0-9_]+)*?)-(?P<s>[0-7])-(?P<m>[A-Z0-9_]+)\s*:"), re.compile(r"(?:%%\d+)?(?P<n>[A-Z][A-Z0-9_]+)/(?P<s>[0-7])/(?P<m>[A-Za-z0-9_]+)")]
LOGNOISE = re.compile(r"^(LINK-3-UPDOWN|LINEPROTO|ETHPORT-3-IF_DOWN|ETH_PORT_CHANNEL|SYS-3-LOGGINGHOST|DOT1X|MAB|AUTHMGR|SEC_LOGIN|ILPOWER-[3-5]-(CONTROLLER_PORT_ERR|DETECT)|ASA-3-(710003|713\d+|106\d+|305\d+|313\d+)|IFNET/3/PHY_UPDOWN|SHELL)")


def logs_of(t: str) -> list[tuple[int, str, str]]:
    """(심각도, 메시지 이름, 줄)"""
    out = []
    for l in (t or "").split("\n"):
        for rx in LOGRX:
            m = rx.search(l)
            if m:
                sep = "-" if rx is LOGRX[0] else "/"
                out.append((int(m["s"]), f"{m['n']}{sep}{m['s']}{sep}{m['m']}", l.strip()[:220]))
                break
    return out


def p_log(f, r, prev, gap, lim):
    t = r.get("log")
    if not t:
        return NONE
    L = logs_of(t)
    if not L:
        return item("ok", "중요한 로그 없음") if re.search(r"(?i)(log buffer|logging buffer|syslog logging|logbuffer|logfile)", t) or len(t.strip()) < 40 else UNK
    seen = {x[2] for x in logs_of(prev.get("log") or "")} if prev else set()
    new = [x for x in L if x[0] <= 3 and x[2] not in seen]
    real = [x for x in new if not LOGNOISE.match(x[1])]
    cnt: dict[str, list] = {}
    for s, n, l in real:
        c = cnt.setdefault(n, [s, 0, l])
        c[1] += 1
        c[2] = l
    rows = [f"{n} {c[1]}번 · 마지막 {c[2]}" for n, c in sorted(cnt.items(), key=lambda kv: (kv[1][0], -kv[1][1]))[:12]]
    since = "지난 점검 뒤에 새로 나온 것만 셈" if prev else "장비에 남아 있는 로그 전체"
    if real:
        return item("bad" if min(x[0] for x in real) <= 2 else "warn", f"{len(cnt)}종류 {len(real)}건", since, rows)
    return item("ok", "중요한 로그 없음" + (f" · 포트 연결/끊김 {len(new)}건" if new else ""), since)


FN = {"up": p_up, "cpu": p_cpu, "mem": p_mem, "power": p_power, "fan": p_fan, "temp": p_temp, "alarm": p_alarm, "ha": p_ha, "gw": p_gw, "po": p_po, "ospf": p_ospf, "bgp": p_bgp, "errdis": p_errdis, "err": p_err,
      "lost": p_lost, "optic": p_optic, "ntp": p_ntp, "saved": p_saved, "disk": p_disk, "log": p_log}


def judge(f: str, raw: dict, prev: dict | None = None, gap: float = 0, lim: dict | None = None) -> dict[str, dict]:
    """장비 한 대의 출력 묶음(raw: 이름 -> 글자, 지원 안 하는 명령은 빠짐) → 항목별 판정. gap: 지난 점검부터 지난 시간(초)"""
    lim = {**LIMITS, **(lim or {})}
    out = {}
    for k, _ in ITEMS:
        try:
            x = FN[k](f, raw, prev or {}, gap, lim)
        except Exception as e:                         # 처음 보는 출력 모양 때문에 점검 전체가 멈추지 않게
            x = item("unk", "", f"읽다가 멈췄습니다 ({type(e).__name__}). 원문을 보고 직접 판단하세요")
        out[k] = x
    return out
