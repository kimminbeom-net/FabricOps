"""FabricOps · 벤더별 설정 문법 (백업 명령 · 점검 조치안 · 오류 문구 · 프롬프트)
Cisco IOS/IOS-XE 외 벤더의 문법은 공식 문서 기준으로 쓴 것이고, 실제 장비에서 돌려 확인하지 못했습니다 (level="syntax").
조치안은 항상 변경 관리 '승인 대기'를 거치고, 실행 전후 설정 백업이 남습니다.
"""
from __future__ import annotations

import re

# ---------------------------------------------------------------- 설정 백업 명령 (읽기 전용)
BACKUP = {
    "ios": "show running-config", "nxos": "show running-config", "eos": "show running-config", "asa": "show running-config",
    "junos": "show configuration | display set",
    "vrp": "display current-configuration", "comware": "display current-configuration",
    "fortios": "show full-configuration",
    "panos": "show config running",
    "alteon": "/cfg/dump",
    "linux": "cat /etc/hostname; ip -br a",
}

# 벤더 오류 문구 (줄 처음). 설정을 넣은 뒤 이 중 하나가 나오면 '실패'로 봄
ERR_RE = re.compile(
    r"^\s*(%\s*(Invalid|Incomplete|Ambiguous|Unknown|Unrecognized|Wrong|Error)|Error:|ERROR:|error:|syntax error|Syntax error|Command fail|command parse error|"
    r"value parse error|Unknown action|object check fail|Invalid command|Invalid syntax|Unrecognized command|unknown command|Unknown command|"
    r"Commit failed|Validation Error|Server error|% ?Failed|Failed to|Cannot |cannot )", re.M)
BAD_BACKUP = re.compile(r"(Invalid input|Unrecognized command|unknown command|Unknown action|syntax error|Invalid syntax|Command fail|% Invalid|^\s*Error:)", re.I | re.M)


def after_cmd(body: str, cmd: str) -> str:
    """콘솔 출력에서 백업 명령을 친 뒤의 부분만 (앞의 페이지 설정 명령 오류는 무시)"""
    i = (body or "").rfind(cmd)
    return body[i + len(cmd):] if i >= 0 else body


def looks_like_config(body: str) -> bool:
    """설정 백업 출력인지: 충분히 길고, 끝부분에 오류 문구가 없어야 함 (앞부분은 페이지 설정 명령의 오류가 섞일 수 있어 보지 않음)"""
    b = (body or "").strip()
    if len(b) < 40:
        return False
    tail = "\n".join(b.splitlines()[-8:-1] or b.splitlines()[-1:])
    return not BAD_BACKUP.search(tail)


# ---------------------------------------------------------------- 점검 조치안 (규칙 이름 → 조치)
# 값: (적용 줄, 되돌리기 줄, 확인 명령, 주의). 설정 모드 진입 · 저장은 CFG_WRAP 이 자동으로 붙임
FIX = {
    "ios": {
        "텔넷 접속 금지": (["line vty 0 4", "transport input ssh"], ["line vty 0 4", "transport input telnet ssh"], ["show running-config | section line vty"],
                       "SSH(도메인 이름 · RSA 키 · 로컬 계정)가 먼저 되어 있어야 합니다. 없으면 원격 접속이 끊깁니다 — 콘솔로 작업하세요"),
        "HTTP 관리 비활성": (["no ip http server"], ["ip http server"], ["show running-config | include ip http"], ""),
        "비밀번호 암호화 저장": (["service password-encryption"], ["no service password-encryption"], ["show running-config | include service password"],
                        "되돌려도 이미 암호화된 비밀번호는 평문으로 돌아가지 않습니다"),
        "SSH 버전 2": (["ip ssh version 2"], ["no ip ssh version 2"], ["show ip ssh"], "RSA 키가 있어야 적용됩니다"),
        "콘솔 · VTY 세션 시간 제한": (["line vty 0 4", "exec-timeout 10 0", "line con 0", "exec-timeout 10 0"],
                             ["line vty 0 4", "no exec-timeout", "line con 0", "no exec-timeout"], ["show running-config | section line"], ""),
        "로그인 배너": (["banner login ^C Authorized access only ^C"], ["no banner login"], ["show running-config | section banner"], ""),
    },
    "nxos": {
        "텔넷 접속 금지": (["no feature telnet"], ["feature telnet"], ["show running-config | include telnet"],
                       "SSH(feature ssh · 계정)가 먼저 되어 있어야 합니다. 없으면 원격 접속이 끊깁니다"),
        "로그인 배너": (["banner motd # Authorized access only #"], ["no banner motd"], ["show running-config | include banner"], ""),
        "콘솔 · VTY 세션 시간 제한": (["line vty", "exec-timeout 10", "line console", "exec-timeout 10"], ["line vty", "no exec-timeout", "line console", "no exec-timeout"],
                             ["show running-config | section line"], ""),
    },
    "junos": {
        "텔넷 접속 금지": (["delete system services telnet"], ["set system services telnet"], ["show configuration system services | display set"],
                       "SSH(set system services ssh)가 켜져 있어야 합니다. 없으면 원격 접속이 끊깁니다"),
        "SSH 버전 2": (["set system services ssh protocol-version v2"], ["delete system services ssh protocol-version"], ["show configuration system services ssh | display set"], ""),
        "로그인 배너": (['set system login message "Authorized access only"'], ["delete system login message"], ["show configuration system login | display set"], ""),
    },
    "vrp": {
        "텔넷 접속 금지": (["undo telnet server enable"], ["telnet server enable"], ["display current-configuration | include telnet"],
                       "SSH(stelnet server enable · 계정 · RSA 키)가 먼저 되어 있어야 합니다. VTY 의 protocol inbound 설정도 확인하세요"),
    },
    "comware": {
        "텔넷 접속 금지": (["undo telnet server enable"], ["telnet server enable"], ["display current-configuration | include telnet"],
                       "SSH(ssh server enable · 계정)가 먼저 되어 있어야 합니다. VTY 의 protocol inbound 설정도 확인하세요"),
    },
    "asa": {
        "SSH 버전 2": (["ssh version 2"], ["no ssh version"], ["show running-config | include ssh version"], ""),
        "로그인 배너": (["banner login Authorized access only"], ["clear configure banner login"], ["show running-config | include banner"], ""),
    },
    "eos": {
        "텔넷 접속 금지": (["management telnet", "shutdown"], ["management telnet", "no shutdown"], ["show running-config | section management telnet"],
                       "SSH(management ssh)가 먼저 되어 있어야 합니다"),
        "로그인 배너": (["banner login", "Authorized access only", "EOF"], ["no banner login"], ["show running-config | section banner"], "banner 는 여러 줄 입력이라 EOF 로 끝납니다"),
    },
    "fortios": {
        "콘솔 · VTY 세션 시간 제한": (["config system global", "set admintimeout 10", "end"], ["config system global", "unset admintimeout", "end"],
                             ["get system global | grep admintimeout"], ""),
    },
    "panos": {},
}

# 규칙 이름 중 그 벤더에서 잘못 걸리는 것 (패턴이 그 벤더 문법을 못 읽음) — 이 장비에서는 건너뜀
SKIP_RULES = {"asa": {"SSH 버전 2"}, "eos": {"텔넷 접속 금지"}}


def snmp_fix(fam: str, line: str) -> dict | None:
    """기본 SNMP 커뮤니티(public/private) 줄을 지우는 조치"""
    line = (line or "").strip()
    if not line:
        return None
    if fam == "ios" or fam == "nxos" or fam == "eos":
        return {"cmds": [f"no {line}"], "rollback": [line], "verify": ["show running-config | include snmp-server community"],
                "note": "SNMP 로 이 장비를 보는 관제가 있으면 새 커뮤니티(또는 SNMPv3)를 먼저 넣으세요"}
    if fam == "junos":
        m = re.match(r"set snmp community (public|private)\b", line)
        if m:
            return {"cmds": [f"delete snmp community {m.group(1)}"], "rollback": [line], "verify": ["show configuration snmp | display set"],
                    "note": "SNMP 로 이 장비를 보는 관제가 있으면 새 커뮤니티(또는 SNMPv3)를 먼저 넣으세요"}
    if fam in ("vrp", "comware"):
        m = re.match(r"snmp-agent community (read|write) (?:cipher )?(\S+)", line)
        if m and m.group(2).lower() in ("public", "private"):
            return {"cmds": [f"undo snmp-agent community {m.group(2)}"], "rollback": [line], "verify": ["display current-configuration | include snmp-agent community"],
                    "note": "SNMP 로 이 장비를 보는 관제가 있으면 새 커뮤니티(또는 SNMPv3)를 먼저 넣으세요"}
    return None


# ---------------------------------------------------------------- 설정 본문을 읽어 만드는 조치 (인터페이스 · 프로파일 이름이 필요한 벤더)
def _forti_interfaces(body: str, word: str) -> list[tuple[str, str]]:
    """config system interface 블록에서 allowaccess 에 word 가 들어 있는 (이름, 현재 allowaccess 값)"""
    out, in_if, name = [], False, ""
    for raw in body.splitlines():
        l = raw.strip()
        if re.match(r"^config system interface$", l, re.I):
            in_if = True
            continue
        if in_if and l == "end":
            in_if = False
            continue
        if not in_if:
            continue
        m = re.match(r'^edit "?([^"]+)"?$', l)
        if m:
            name = m.group(1)
            continue
        m = re.match(r"^set allowaccess (.+)$", l)
        if m and name and word in m.group(1).split():
            out.append((name, m.group(1).strip()))
    return out


def _forti_fix(name: str, cur: str, words: set) -> dict:
    new = " ".join(x for x in cur.split() if x not in words)
    return {"cmds": ["config system interface", f'edit "{name}"', f"set allowaccess {new}", "next", "end"],
            "rollback": ["config system interface", f'edit "{name}"', f"set allowaccess {cur}", "next", "end"],
            "verify": [f"show system interface {name}"],
            "note": f"{name} 인터페이스로 {'/'.join(sorted(words))} 접속을 쓰고 있었다면 끊깁니다. https · ssh 로 접속되는지 먼저 확인하세요"}


def _pan_profiles(body: str) -> list[str]:
    """interface-management-profile 안에서 telnet 이 yes 인 프로파일 이름 (중첩 entry 도 가장 가까운 entry 이름을 씀)"""
    out = []
    for blk in re.finditer(r"<interface-management-profile>(.*?)</interface-management-profile>", body, re.S):
        txt = blk.group(1)
        for m in re.finditer(r"<telnet>yes</telnet>", txt):
            before = txt[:m.start()]
            i = before.rfind('<entry name="')
            if i < 0 or "</entry>" in before[i:]:
                continue
            nm = re.match(r'<entry name="([^"]+)"', before[i:])
            if nm and nm.group(1) not in out:
                out.append(nm.group(1))
    return out


def extra_findings(fam: str, body: str) -> list[dict]:
    """규칙 목록과 별개로 벤더 문법을 직접 읽어 찾는 약점. [{name, sev, detail, fix}]"""
    out: list[dict] = []
    if fam == "ios":
        if not re.search(r"^\s*access-class \S+ in", body, re.M | re.I):
            out.append({"name": "VTY 접근 제한(access-class)", "sev": "warn", "detail": "관리 접속을 허용한 대역으로만 제한하세요 (ACL 이름 · 대역은 환경에 맞게)", "fix": None})
        if re.search(r"^enable password ", body, re.M | re.I):
            out.append({"name": "enable password 평문 사용", "sev": "crit", "detail": "enable secret 을 쓰고 enable password 는 지우세요", "fix": None})
        if not re.search(r"^no ip source-route", body, re.M | re.I):
            out.append({"name": "IP source-route 허용", "sev": "info", "detail": "no ip source-route 로 출발지 경로 지정 패킷을 막으세요",
                        "fix": {"cmds": ["no ip source-route"], "rollback": ["ip source-route"], "verify": ["show running-config | include source-route"], "note": ""}})
    elif fam == "asa":
        for m in re.finditer(r"^(telnet (?!timeout)\S+ \S+ \S+)\s*$", body, re.M):
            ln = m.group(1)
            out.append({"name": "텔넷 접속 금지", "sev": "crit", "detail": "찾은 줄: " + ln,
                        "fix": {"cmds": [f"no {ln}"], "rollback": [ln], "verify": ["show running-config | include ^telnet"], "note": "SSH(ssh 허용 대역 · 계정)가 먼저 되어 있어야 합니다"}})
        if not re.search(r"^ssh version 2", body, re.M):
            out.append({"name": "SSH 버전 2", "sev": "warn", "detail": "이 설정이 있어야 합니다", "fix": dict(zip(("cmds", "rollback", "verify", "note"), FIX["asa"]["SSH 버전 2"]))})
    elif fam == "eos":
        if _eos_telnet_on(body):
            out.append({"name": "텔넷 접속 금지", "sev": "crit", "detail": "management telnet 이 켜져 있습니다 (no shutdown)",
                        "fix": dict(zip(("cmds", "rollback", "verify", "note"), FIX["eos"]["텔넷 접속 금지"]))})
    elif fam == "vrp" or fam == "comware":
        if re.search(r"^\s*telnet server enable", body, re.M):
            out.append({"name": "텔넷 접속 금지", "sev": "crit", "detail": "찾은 줄: telnet server enable", "fix": dict(zip(("cmds", "rollback", "verify", "note"), FIX[fam]["텔넷 접속 금지"]))})
        elif re.search(r"^\s*protocol inbound (all|telnet)\b", body, re.M):
            ln = re.search(r"^\s*(protocol inbound (?:all|telnet))\b", body, re.M).group(1)
            out.append({"name": "VTY 에서 텔넷 허용", "sev": "crit", "detail": "찾은 줄: " + ln,
                        "fix": {"cmds": ["user-interface vty 0 4", "protocol inbound ssh"], "rollback": ["user-interface vty 0 4", f"{ln}"],
                                "verify": ["display current-configuration | include protocol inbound"],
                                "note": "VTY 번호 범위(0 4 · 0 15 등)는 장비마다 다릅니다. 실제 설정의 user-interface vty 줄과 맞는지 확인하세요. SSH 가 먼저 되어 있어야 합니다"}})
    elif fam == "fortios":
        seen = {}
        for word in ("telnet", "http"):
            for ifn, cur in _forti_interfaces(body, word):
                seen[ifn] = cur
        for ifn, cur in list(seen.items())[:8]:
            ws = {w for w in ("telnet", "http") if w in cur.split()}
            out.append({"name": "텔넷 접속 금지" if "telnet" in ws else "HTTP 관리 비활성", "sev": "crit" if "telnet" in ws else "warn",
                        "detail": f"{ifn} 인터페이스 allowaccess: {cur}", "fix": _forti_fix(ifn, cur, ws)})
    elif fam == "panos":
        for name in _pan_profiles(body)[:6]:
            out.append({"name": "텔넷 접속 금지", "sev": "crit", "detail": f"관리 프로파일 {name} 에서 telnet 허용",
                        "fix": {"cmds": [f"set network profiles interface-management-profile {name} telnet no"],
                                "rollback": [f"set network profiles interface-management-profile {name} telnet yes"],
                                "verify": ["show config running | match telnet"], "note": "이 프로파일을 쓰는 인터페이스로 telnet 접속하던 것이 끊깁니다. commit 까지 자동으로 합니다"}})
    return [x for x in out if x]


def fix_for(fam: str, rule: str, line: str = "") -> dict | None:
    t = FIX.get(fam, {}).get(rule)
    if t:
        return {"cmds": t[0], "rollback": t[1], "verify": t[2], "note": t[3]}
    if rule == "기본 SNMP 커뮤니티 금지":
        return snmp_fix(fam, line)
    return None


LEVEL = {"ios": "check", "nxos": "syntax", "eos": "syntax", "asa": "syntax", "junos": "syntax", "vrp": "syntax", "comware": "syntax", "fortios": "syntax", "panos": "syntax"}
LEVEL_TEXT = {"check": "", "syntax": "문법 검토만 · 실제 장비에서는 확인하지 못한 조치안입니다. 승인 전에 장비 문서와 비교하세요"}


def _eos_telnet_on(body: str) -> bool:
    """EOS: 'management telnet' 블록 안(들여쓴 줄)에 'no shutdown' 이 있는지 (줄 단위로 한 번만 훑음)"""
    inblk = False
    for ln in body.splitlines():
        if ln.startswith("management telnet"):
            inblk = True
        elif inblk and ln[:1] in (" ", "\t"):
            if ln.strip() == "no shutdown":
                return True
        else:
            inblk = False
    return False


# ---------------------------------------------------------------- 프롬프트
# 일반 프롬프트: Cisco # > · Junos user@host> · Huawei <name> · FortiOS 'name (context) #' · Alteon '>> Main#' · Huawei/H3C 시스템 뷰 [name]
PROMPT = re.compile(r"^<?[\w.\-/:@\[\]~()]{1,64}(?: \([\w\-./ ]{1,40}\))?\s?[#>$%]\s*$|^>>\s?[\w .\-]{1,64}[#>]\s*$|^\[[~*\w.\-/: ]{1,64}\]\s*$")
CFG_CISCO = re.compile(r"\(([\w\-/.]*conf[\w\-/.]*)\)#\s*$|^\[edit|\]\s*$", re.I)
CFG_FORTI = re.compile(r"\([\w\-./ ]+\) ?#\s*$")


def prompt_mode(p: str, fam: str) -> str:
    """'cfg' 설정 모드 · 'shell' 장비 CLI 가 아닌 셸 · 'user' 사용자 모드(>) · 'exec' 나머지"""
    if CFG_CISCO.search(p):
        return "cfg"
    if fam in ("junos", "panos") and p.endswith("#"):
        return "cfg"
    if fam == "fortios" and CFG_FORTI.search(p):
        return "cfg"
    if fam == "junos" and p.endswith("%"):
        return "shell"
    if p.endswith(">") and fam in ("ios", "nxos", "eos", "asa"):
        return "user"
    return "exec"


# ---- 인터페이스 설정 명령 (토폴로지 편집에서 장비에 반영) ----
import ipaddress as _ip
IF_RE = __import__("re").compile(r"^[A-Za-z][A-Za-z0-9/._:\-]{0,39}$")


def iface_cmds(fam: str, name: str, desc: str = "", addr: str = "", up: bool | None = None) -> dict:
    """인터페이스 한 개의 설명 · IP · 사용/중지 명령과 되돌림 명령. 입력 검증을 여기서 한다(명령에 그대로 들어가므로)."""
    if not IF_RE.match(name or ""):
        raise ValueError("인터페이스 이름은 영문으로 시작하고 영문 · 숫자 · / . _ : - 만 쓸 수 있습니다")
    desc = (desc or "").strip()
    if len(desc) > 80 or any(c in desc for c in '\r\n"\'`;|&$<>\\'):
        raise ValueError("설명은 80자 이하, 따옴표 · 줄바꿈 · 특수문자 없이 쓰세요")
    ipa = mask = ""
    if addr:
        try:
            i = _ip.ip_interface(addr.strip())
        except ValueError:
            raise ValueError("IP 는 10.0.0.1/24 형식으로 쓰세요")
        if i.version != 4:
            raise ValueError("IPv4 만 지원합니다")
        ipa, mask = str(i.ip), str(i.netmask)
    pre = str(i.with_prefixlen) if addr else ""
    if not (desc or addr or up is not None):
        raise ValueError("바꿀 내용(설명 · IP · 상태)을 하나 이상 입력하세요")
    c, rb, vf = [], [], []
    if fam in ("ios", "nxos", "eos", "asa", "unknown", ""):
        c.append(f"interface {name}")
        rb.append(f"interface {name}")
        if desc:
            c.append(f"description {desc}"); rb.append("no description")
        if addr and fam != "asa":
            c.append(f"ip address {pre}" if fam in ("nxos", "eos") else f"ip address {ipa} {mask}"); rb.append("no ip address")
        if up is not None:
            c.append("no shutdown" if up else "shutdown"); rb.append("shutdown" if up else "no shutdown")
        vf = [f"show running-config interface {name}"] if fam != "asa" else [f"show running-config interface {name}"]
        note = "ASA 는 nameif · security-level 이 있어야 IP 를 줄 수 있어 IP 는 건너뜁니다" if (fam == "asa" and addr) else ""
    elif fam == "junos":
        if desc:
            c.append(f'set interfaces {name} description "{desc}"'); rb.append(f"delete interfaces {name} description")
        if addr:
            c.append(f"set interfaces {name} unit 0 family inet address {pre}"); rb.append(f"delete interfaces {name} unit 0 family inet address {pre}")
        if up is not None:
            c.append(f"delete interfaces {name} disable" if up else f"set interfaces {name} disable")
            rb.append(f"set interfaces {name} disable" if up else f"delete interfaces {name} disable")
        vf = [f"show configuration interfaces {name} | display set"]; note = ""
    elif fam in ("vrp", "comware"):
        c.append(f"interface {name}"); rb.append(f"interface {name}")
        if desc:
            c.append(f"description {desc}"); rb.append("undo description")
        if addr:
            c.append(f"ip address {ipa} {mask}"); rb.append("undo ip address")
        if up is not None:
            c.append("undo shutdown" if up else "shutdown"); rb.append("shutdown" if up else "undo shutdown")
        vf = [f"display current-configuration interface {name}"]; note = ""
    elif fam == "fortios":
        c += ["config system interface", f"edit {name}"]; rb += ["config system interface", f"edit {name}"]
        if desc:
            c.append(f'set description "{desc}"'); rb.append("unset description")
        if addr:
            c.append(f"set ip {ipa} {mask}"); rb.append("unset ip")
        if up is not None:
            c.append("set status up" if up else "set status down"); rb.append("set status down" if up else "set status up")
        c += ["next", "end"]; rb += ["next", "end"]
        vf = [f"show system interface {name}"]; note = ""
    else:
        raise ValueError("이 계열(PAN-OS 등)은 인터페이스 명령을 만들지 않습니다. 명령 직접 입력을 쓰세요")
    return {"cmds": c, "rollback": rb, "verify": vf, "note": note, "level": LEVEL.get(fam, "syntax")}
