"""FabricOps · 현장 도구: 작업 전후 비교 · 포트 찾기 · 현장 진단

- 작업 전후 비교: 장비 상태를 명령 결과로 저장해 두고, 작업 뒤 달라진 것만 보여 준다. 시간 · 카운터처럼 늘 바뀌는 값은 빼고 비교.
- 포트 찾기: IP 나 MAC 이 어느 스위치 몇 번 포트에 꽂혀 있는지 ARP 표 → MAC 표 → 이웃 정보 순서로 따라간다.
- 현장 진단: 이 PC 의 IP · 게이트웨이, 핑, 포트 열림, DNS, 경로, MTU, 인증서 만료일.
모두 조회 명령만 쓴다 (설정은 바꾸지 않음).
"""
from __future__ import annotations

import asyncio
import ipaddress
import json
import re
import socket
import ssl
import time
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request

import agent as G
import app as A
import ext as E
import sites as F

router = APIRouter()
SNAPS = A.DATA / "snaps"
SNAP_KEEP = 60

# ================================================================ 1. 작업 전후 비교
# (항목, 이름, 중요도). 중요도 3 = 끊기면 장애, 2 = 확인 필요, 1 = 참고
ITEMS = [("if", "인터페이스", 3), ("nbr", "CDP · LLDP 이웃", 3), ("ospf", "OSPF 이웃", 3), ("bgp", "BGP 이웃", 3), ("hsrp", "게이트웨이 이중화", 3),
         ("po", "포트 채널", 3), ("stp", "STP 루트", 2), ("route", "라우팅 표", 2), ("vlan", "VLAN", 2), ("mac", "MAC 표", 1), ("arp", "ARP 표", 1),
         ("ver", "OS 버전", 2), ("cfg", "실행 설정", 2)]
NAME = {k: n for k, n, _ in ITEMS}
SEV = {k: s for k, _, s in ITEMS}
CMDS = {
    "ios": {"if": "show ip interface brief", "if2": "show interfaces status", "nbr": "show cdp neighbors", "ospf": "show ip ospf neighbor", "bgp": "show ip bgp summary",
            "hsrp": "show standby brief", "po": "show etherchannel summary", "stp": "show spanning-tree root", "route": "show ip route", "vlan": "show vlan brief",
            "mac": "show mac address-table", "arp": "show ip arp", "ver": "show version", "cfg": "show running-config"},
    "nxos": {"if": "show interface brief", "nbr": "show cdp neighbors", "ospf": "show ip ospf neighbors", "bgp": "show ip bgp summary", "hsrp": "show hsrp brief",
             "po": "show port-channel summary", "stp": "show spanning-tree root", "route": "show ip route", "vlan": "show vlan brief", "mac": "show mac address-table",
             "arp": "show ip arp", "ver": "show version", "cfg": "show running-config"},
    "eos": {"if": "show interfaces status", "nbr": "show lldp neighbors", "ospf": "show ip ospf neighbor", "bgp": "show ip bgp summary", "hsrp": "show vrrp brief",
            "po": "show port-channel summary", "stp": "show spanning-tree root", "route": "show ip route", "vlan": "show vlan brief", "mac": "show mac address-table",
            "arp": "show ip arp", "ver": "show version", "cfg": "show running-config"},
    "asa": {"if": "show interface ip brief", "route": "show route", "arp": "show arp", "ver": "show version", "cfg": "show running-config"},
    "junos": {"if": "show interfaces terse", "nbr": "show lldp neighbors", "ospf": "show ospf neighbor", "bgp": "show bgp summary", "hsrp": "show vrrp summary",
              "route": "show route terse", "vlan": "show vlans brief", "mac": "show ethernet-switching table", "arp": "show arp no-resolve", "ver": "show version",
              "cfg": "show configuration | display set"},
    "vrp": {"if": "display interface brief", "nbr": "display lldp neighbor brief", "ospf": "display ospf peer brief", "bgp": "display bgp peer", "hsrp": "display vrrp brief",
            "po": "display eth-trunk", "stp": "display stp brief", "route": "display ip routing-table", "vlan": "display vlan brief", "mac": "display mac-address",
            "arp": "display arp", "ver": "display version", "cfg": "display current-configuration"},
    "comware": {"if": "display interface brief", "nbr": "display lldp neighbor-information list", "ospf": "display ospf peer", "bgp": "display bgp peer ipv4", "hsrp": "display vrrp",
                "po": "display link-aggregation summary", "stp": "display stp brief", "route": "display ip routing-table", "vlan": "display vlan brief", "mac": "display mac-address",
                "arp": "display arp", "ver": "display version", "cfg": "display current-configuration"},
    "fortios": {"if": "get system interface physical", "ospf": "get router info ospf neighbor", "bgp": "get router info bgp summary", "hsrp": "get system ha status",
                "route": "get router info routing-table all", "arp": "get system arp", "ver": "get system status", "cfg": "show"},
}
NOISE = re.compile(r"^(\s*$|[-=+ |]+$|Building configuration|Current configuration|!|# ?Generated|.*Last configuration change|.*NVRAM config last|ntp clock-period|\s*P indicates|\s*\|$|"
                   r"Capability Codes|Codes:|Total |.*Mac Address Table|.*uptime is|.*Uptime|.*System restarted|Neighbor ID|Interface  |Protocol  Address|"
                   r"VLAN Name|Vlan  |Vlan    Mac|Group  Port|Device ID|Port  |NAME|BGP router identifier|BGP table version|Neighbor  |Load for|Time source|.*Root ID|.*Fwd\s*$|----)", re.I)
TIME = re.compile(r"\b(\d+[wdhm]\d+[dhms]|\d{1,3}:\d{2}:\d{2}|\d+d\d+h|never|\d+y\d+w)\b")


def norm(key: str, txt: str) -> list[str]:
    """늘 바뀌는 값(시간 · 받은 메시지 수 · Holdtime 등)을 뺀 줄 목록"""
    out = []
    for l in txt.replace("\r", "").split("\n"):
        if key == "cfg":
            if l.strip() and not re.match(r"^(!|Building|Current configuration|.*Last configuration change|ntp clock-period|## Last|# )", l):
                out.append(l.rstrip())
            continue
        if NOISE.match(l):
            continue
        x = l.strip()
        if key == "nbr" and out and re.match(r"^\s{8,}", l) and " " not in out[-1]:     # 긴 이름이라 두 줄로 나온 이웃을 한 줄로
            out[-1] += " " + x
            continue
        out.append(x)
    r = []
    for x in out:
        if key == "nbr":                                                          # 이웃 이름 · 내 포트 · 상대 포트만 (Holdtime 제외)
            x = re.sub(r"(?<=\d)\s+\d{1,3}(?=\s+[A-Z](\s|$))", "", x)
        elif key == "bgp":
            f = x.split()
            if len(f) >= 9 and re.match(r"^[\d.:a-fA-F]+$", f[0]):
                x = f"{f[0]} AS{f[2]} {'Established · 받은 경로 ' + f[-1] if f[-1].isdigit() else f[-1]}"
        elif key == "arp":
            f = x.split()
            if len(f) >= 6 and f[0] == "Internet":
                x = f"{f[1]} {f[3]} {f[-1]}"
        elif key == "mac":
            x = re.sub(r"\s+(DYNAMIC|dynamic|Dynamic)\s+", " ", x)
        elif key == "ver" and re.match(r"(?i).*(processor board|bytes of|configuration register|last reload|reload reason|copyright|compiled)", x):
            continue
        if key != "cfg":
            x = TIME.sub("", x)
            x = re.sub(r"\s*,\s*(?=,|$)", "", x)
            x = re.sub(r"\s{2,}", "  ", x).strip(" ,")
        if x:
            r.append(x)
    return r


def ident(key: str, line: str) -> str:
    """같은 대상인지 볼 이름표. 이름표가 같은데 내용이 다르면 '바뀜'으로 보여 줌"""
    f = line.split()
    if not f:
        return line
    if key in ("if", "bgp", "po", "stp", "vlan", "hsrp"):
        return " ".join(f[:2]) if key == "hsrp" and len(f) > 1 else f[0]
    if key == "ospf":
        return f[0] + " " + f[-1]
    if key == "nbr":
        return line
    if key == "route":
        m = re.search(r"\d+\.\d+\.\d+\.\d+(/\d+)?", line)
        return m[0] if m else line
    if key == "mac":
        m = re.search(r"([0-9a-f]{4}\.){2}[0-9a-f]{4}|([0-9a-f]{2}[:-]){5}[0-9a-f]{2}", line, re.I)
        return (f[0] + " " + m[0]) if m else line
    if key == "arp":
        return f[0]
    return line


def compare(key: str, a: str, b: str) -> dict:
    x, y = norm(key, a), norm(key, b)
    if key == "cfg":
        import difflib
        d = [l for l in difflib.unified_diff(x, y, lineterm="", n=2)][2:]
        return {"gone": [l for l in d if l.startswith("-")], "new": [l for l in d if l.startswith("+")], "chg": [], "diff": d[:600], "n": [len(x), len(y)]}
    ia, ib = {ident(key, l): l for l in x}, {ident(key, l): l for l in y}
    gone = [l for k, l in ia.items() if k not in ib]
    new = [l for k, l in ib.items() if k not in ia]
    chg = [[ia[k], ib[k]] for k in ia if k in ib and ia[k] != ib[k]]
    return {"gone": gone, "new": new, "chg": chg, "n": [len(ia), len(ib)]}


def worst(key: str, r: dict) -> int:
    """0 같음 · 1 참고 · 2 확인 · 3 문제로 보임"""
    if not (r["gone"] or r["new"] or r["chg"]):
        return 0
    s = SEV[key]
    if s < 3:
        return s
    bad = bool(r["gone"])
    for a, b in r["chg"]:
        up_a, up_b = _good(key, a), _good(key, b)
        bad = bad or (up_a and not up_b)
    return 3 if bad else 2


def _good(key: str, l: str) -> bool:
    x = l.lower()
    if key == "if":
        return bool(re.search(r"\bup\b.*\bup\b|\bconnected\b|\bup\b(?!.*\bdown\b)", x)) and "notconnect" not in x
    if key == "ospf":
        return "full" in x or "2way" in x
    if key == "bgp":
        return "established" in x
    if key == "po":
        return "(d)" not in x and "(sd)" not in x
    return True


def fam_of(n: dict) -> str:
    f = G.fam(n)
    return f if f in CMDS else ""


async def take(tid: str, n: dict, keys: list[str], user: str) -> dict:
    """장비 한 대의 상태. 한 번 접속해 항목마다 실행 (안 되는 명령은 '지원 안 함')"""
    f = fam_of(n)
    if not f:
        raise HTTPException(400, f"{n['name']}: 이 장비 종류({n.get('os') or '미지정'})는 아직 지원하지 않습니다")
    want = [(k, c) for k, c in CMDS[f].items() if k.rstrip("2") in keys]
    marks, lines = {}, []
    for i, (k, c) in enumerate(want):
        lines.append(c)
        marks[k] = i
    outs = await _run_each(tid, n, f, [c for _, c in want])
    res: dict = {}
    for (k, c), o in zip(want, outs):
        bad = bool(re.search(r"(% ?Invalid input|% ?Incomplete|% ?Ambiguous|Unrecognized command|Error:|syntax error|unknown command|not enabled|is not running)", o[:600], re.I))
        k = k.rstrip("2")
        if bad:
            res.setdefault(k, "")
            continue
        res[k] = (res.get(k, "") + "\n" + o).strip("\n") if res.get(k) else o
    A.audit(user, "상태 저장 (조회)", n["name"], items=len(res))
    return res


async def _run_each(tid: str, n: dict, f: str, cmds: list[str], cap: float = 45, cut: set | None = None) -> list[str]:
    """명령마다 결과를 나눠 돌려줌. 한 번 접속해 표시 문자로 자름. cut: 접속이 끊기거나 시간이 다 돼 출력이 끝까지 오지 않은 명령을 담아 줌"""
    txt = await E.ssh_script(tid, n, E.PAGER.get(f, []) + cmds, cap)
    out, pos = [], 0
    for i, c in enumerate(cmds):                       # 장비가 되돌려 보낸 명령 줄을 찾아 그 사이를 결과로
        m = re.compile(r"^[^\n]*?[#>$%]\s*" + re.escape(c).replace(r"\ ", r"\s+") + r"\s*$", re.M).search(txt, pos)
        if not m:
            m = re.compile(re.escape(c), re.M).search(txt, pos)
        if not m:
            out.append("")
            if cut is not None:
                cut.add(c)
            continue
        start = m.end()
        nx = None
        if i + 1 < len(cmds):
            nx = re.compile(r"^[^\n]*?[#>$%]\s*" + re.escape(cmds[i + 1]).replace(r"\ ", r"\s+") + r"\s*$", re.M).search(txt, start)
        body = txt[start:nx.start() if nx else len(txt)]
        if cut is not None and not nx and (i + 1 < len(cmds) or not re.search(r"[#>\]%$]\s*(exit)?\s*$", body[-200:])):
            cut.add(c)                                 # 다음 명령이나 프롬프트가 보이지 않음
        body = re.sub(r"\n[^\n]*[#>]\s*(exit)?\s*$", "\n", body)
        out.append(body.strip("\n"))
        pos = nx.start() if nx else len(txt)
    return out


def _sdir(tid: str):
    d = A.inside(SNAPS, A.safe_id(tid))
    d.mkdir(parents=True, exist_ok=True)
    return d


def _sread(tid: str, sid: str) -> dict:
    p = A.inside(_sdir(tid), f"{A.safe_id(sid)}.snap")
    if not p.exists():
        raise HTTPException(404, "저장한 상태가 없습니다")
    try:
        return json.loads(A.bk_read(p))
    except ValueError:
        raise HTTPException(500, "저장한 상태를 읽지 못했습니다 (암호 키가 바뀌었을 수 있음)")


def _meta(s: dict) -> dict:
    return {k: s.get(k) for k in ("id", "t", "title", "by", "keys", "chg")} | {"nodes": [{"id": i, "name": d["name"], "ok": not d.get("err"), "err": d.get("err", "")} for i, d in s["nodes"].items()]}


async def snapshot(tid: str, ids: list[str], title: str, user: str, keys: list[str] | None = None, chg: str = "") -> dict:
    t = A.load_topo(tid)
    keys = [k for k in (keys or [x[0] for x in ITEMS]) if k in NAME] or [x[0] for x in ITEMS]
    ns = [n for n in t["nodes"] if n["id"] in set(ids) and A.managed(n)][:60]
    if not ns:
        raise HTTPException(400, "장비를 고르세요")
    sem, res = asyncio.Semaphore(6), {}

    async def one(n):
        async with sem:
            try:
                res[n["id"]] = {"name": n["name"], "data": await take(tid, n, keys, user)}
            except HTTPException as e:
                res[n["id"]] = {"name": n["name"], "data": {}, "err": str(e.detail)[:300]}
            except Exception as e:
                res[n["id"]] = {"name": n["name"], "data": {}, "err": F.why(e)[:300]}
    await asyncio.gather(*(one(n) for n in ns))
    s = {"id": f"{datetime.now():%Y%m%d-%H%M%S}-{uuid.uuid4().hex[:4]}", "t": A.now_iso(), "title": title[:120] or "상태 저장", "by": user, "keys": keys, "chg": chg, "nodes": res}
    d = _sdir(tid)
    A.bk_write(d / f"{s['id']}.snap", json.dumps(s, ensure_ascii=False))
    for old in sorted(d.glob("*.snap"))[:-SNAP_KEEP]:
        old.unlink(missing_ok=True)
    return s


def diff(a: dict, b: dict) -> dict:
    devs, tot = [], {1: 0, 2: 0, 3: 0}
    for nid, x in a["nodes"].items():
        y = b["nodes"].get(nid)
        if not y:
            continue
        row = {"id": nid, "name": x["name"], "items": [], "err": x.get("err") or y.get("err") or ""}
        if not row["err"]:
            for k, nm, _ in ITEMS:
                if k not in x["data"] or k not in y["data"]:
                    continue
                r = compare(k, x["data"][k], y["data"][k])
                w = worst(k, r)
                if k == "cfg":
                    r["diff"] = A.mask_cfg("\n".join(r["diff"])).split("\n") if r["diff"] else []
                    r["gone"], r["new"] = len(r["gone"]), len(r["new"])
                else:
                    r["gone"], r["new"], r["chg"] = r["gone"][:200], r["new"][:200], r["chg"][:200]
                row["items"].append({"k": k, "name": nm, "sev": w, **r})
                if w:
                    tot[w] += 1
        devs.append(row)
    devs.sort(key=lambda d: -max([i["sev"] for i in d["items"]] or [9 if d["err"] else 0]))
    return {"a": _meta(a), "b": _meta(b), "devs": devs, "tot": {"bad": tot[3], "check": tot[2], "note": tot[1]}}


@router.get("/api/field/snaps/{tid}")
async def snaps_list(tid: str, req: Request):
    A.need(req, "operator")
    A.load_topo(tid)
    out = []
    for p in sorted(_sdir(tid).glob("*.snap"), reverse=True):
        try:
            out.append(_meta(json.loads(A.bk_read(p))))
        except ValueError:
            continue
    return {"items": out, "keys": [{"k": k, "name": n} for k, n, _ in ITEMS]}


@router.post("/api/field/snaps/{tid}")
async def snaps_take(tid: str, req: Request):
    u = A.need(req, "operator")
    A.rate(u, "snap", 6)
    F.gate(tid)
    b = await A._body(req)
    return _meta(await snapshot(tid, [str(x) for x in b.get("nodes") or []], str(b.get("title") or ""), u, b.get("keys")))


@router.get("/api/field/snaps/{tid}/diff")
async def snaps_diff(tid: str, req: Request, a: str, b: str):
    A.need(req, "operator")
    A.load_topo(tid)
    x, y = _sread(tid, a), _sread(tid, b)
    if x["t"] > y["t"]:
        x, y = y, x
    return diff(x, y)


@router.delete("/api/field/snaps/{tid}/{sid}")
async def snaps_del(tid: str, sid: str, req: Request):
    u = A.need(req, "operator")
    A.load_topo(tid)
    s = _sread(tid, sid)
    A.inside(_sdir(tid), f"{A.safe_id(sid)}.snap").unlink(missing_ok=True)
    A.audit(u, "저장한 상태 삭제", s.get("title", sid))
    return {"ok": True}


# ================================================================ 2. 포트 찾기
def mac_norm(s: str) -> str:
    h = re.sub(r"[^0-9a-f]", "", s.lower())
    return h if len(h) == 12 else ""


def mac_fmt(h: str, f: str) -> str:
    if f in ("junos", "fortios"):
        return ":".join(h[i:i + 2] for i in range(0, 12, 2))
    if f in ("vrp", "comware"):
        return "-".join(h[i:i + 4] for i in range(0, 12, 4))
    return ".".join(h[i:i + 4] for i in range(0, 12, 4))


MACRX = re.compile(r"\b(?:[0-9a-f]{4}[.-]){2}[0-9a-f]{4}\b|\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b", re.I)
PORTRX = re.compile(r"\b((?:Gi|Te|Fa|Et|Eth|Hu|Fo|Twe|Tw|Po|Gig|Ten|XGE|GE|MEth|BAGG|Eth-Trunk|ge-|xe-|et-|ae|port-channel|GigabitEthernet|TenGigabitEthernet|Ethernet|XGigabitEthernet|FastEthernet|10GE|25GE|100GE)[\w/.\-]*\d)\b")
ARP_CMD = {"ios": "show ip arp {ip}", "nxos": "show ip arp {ip}", "eos": "show ip arp {ip}", "asa": "show arp", "junos": "show arp no-resolve", "vrp": "display arp", "comware": "display arp {ip}", "fortios": "get system arp"}
MAC_CMD = {"ios": "show mac address-table address {mac}", "nxos": "show mac address-table address {mac}", "eos": "show mac address-table address {mac}", "junos": "show ethernet-switching table {mac}",
           "vrp": "display mac-address {mac}", "comware": "display mac-address {mac}"}
NBR_CMD = {"ios": "show cdp neighbors", "nxos": "show cdp neighbors", "eos": "show lldp neighbors", "junos": "show lldp neighbors", "vrp": "display lldp neighbor brief", "comware": "display lldp neighbor-information list"}


def short_if(p: str) -> str:
    m = re.match(r"([A-Za-z\-]+)\s*([\d/.:]+)", p.strip())
    if not m:
        return p.lower()
    w = m[1].lower()
    w = {"gigabitethernet": "gi", "gig": "gi", "ge": "gi", "tengigabitethernet": "te", "ten": "te", "xgigabitethernet": "te", "xge": "te", "fastethernet": "fa", "fas": "fa",
         "ethernet": "et", "eth": "et", "port-channel": "po", "eth-trunk": "po", "bagg": "po"}.get(w, w)
    return w + m[2]


def pick_arp(txt: str, ip: str) -> str:
    for l in txt.splitlines():
        if re.search(rf"(?<![\d.]){re.escape(ip)}(?![\d.])", l):
            m = MACRX.search(l)
            if m:
                return mac_norm(m[0])
    return ""


def pick_mac(txt: str, mac: str) -> tuple[str, str]:
    """(포트, VLAN)"""
    for l in txt.splitlines():
        m = MACRX.search(l)
        if m and mac_norm(m[0]) == mac:
            p = PORTRX.search(l[m.end():]) or PORTRX.search(l)
            v = re.search(r"(?:^|\s)\*?\s*(\d{1,4})\b", l[:m.start()]) or re.search(r"\s(\d{1,4})(?:/|\s)", l[m.end():])
            if p:
                return p[1], v[1] if v else ""
    return "", ""


def uplinks(txt: str) -> dict:
    """이웃 장비가 붙은 포트 → 이웃 이름 (CDP · LLDP 짧은 목록)"""
    out, name = {}, ""
    for l in txt.splitlines():
        if not l.strip() or re.match(r"^(Capability|Device ID|Local|Total|\s+[SDrPCMI] -)", l):
            continue
        m = re.match(r"^(\S+)\s*$", l)
        if m:
            name = m[1]
            continue
        m = re.match(r"^\s*(?:(\S+)\s+)?((?:Gig|Ten|Fas|Eth|Two|Twe|Hun|For|Et|Gi|Te|Fa|ge-|xe-|XGE|GE)[A-Za-z\-]*\s*[\d/.:]+)\s", l)
        if m:
            out[short_if(m[2])] = (m[1] or name or "?").split(".")[0]
    return out


@router.post("/api/field/find/{tid}")
async def port_find(tid: str, req: Request):
    u = A.need(req, "operator")
    A.rate(u, "find", 12)
    F.gate(tid)
    t = A.load_topo(tid)
    q = str((await A._body(req)).get("q") or "").strip()
    steps, mac, ip = [], "", ""
    try:
        ip = str(ipaddress.ip_address(q))
    except ValueError:
        mac = mac_norm(q) if re.fullmatch(r"[0-9A-Fa-f.:\-]{12,17}", q) else ""
        if not mac:
            raise HTTPException(400, "IP(예: 10.10.10.21) 나 MAC(예: 0050.56aa.0021) 을 넣으세요")
    ns = [n for n in t["nodes"] if A.managed(n) and fam_of(n) and (A.stored_cred(tid, n["id"]).get("username") or (t.get("eve") and (n.get("mgmt") or {}).get("proto") == "telnet"))
          and ((A.STATE.get(tid) or {}).get("nodes") or {}).get(n["id"], {}).get("state") != "down"][:120]
    if not ns:
        raise HTTPException(400, "접속 계정이 등록된 장비가 없습니다. [접속 계정]에서 먼저 등록하세요")
    sem, errs = asyncio.Semaphore(10), []

    async def ask(n, cmds):
        async with sem:
            try:
                return await _run_each(tid, n, fam_of(n), cmds)
            except Exception as e:
                errs.append({"name": n["name"], "err": str(getattr(e, "detail", e))[:160]})
                return None
    if ip:
        l3 = [n for n in ns if n["type"] in ("router", "l3switch", "nexus", "firewall") and fam_of(n) in ARP_CMD]

        async def arp(n):
            r = await ask(n, [ARP_CMD[fam_of(n)].format(ip=ip)])
            return n, pick_arp(r[0], ip) if r else ""
        hits = [(n, m) for n, m in await asyncio.gather(*(arp(n) for n in l3)) if m]
        if not hits:
            A.audit(u, "포트 찾기", q, False)
            return {"q": q, "ip": ip, "mac": "", "found": [], "steps": [], "errs": errs,
                    "msg": f"{len(l3)}대의 ARP 표에 {ip} 가 없습니다. 그 PC 로 핑을 한 번 보낸 뒤 다시 찾거나, MAC 주소로 찾아 보세요."}
        mac = hits[0][1]
        steps += [{"dev": n["name"], "what": f"ARP: {ip} → {mac_fmt(m, 'ios')}"} for n, m in hits]
    sw = [n for n in ns if fam_of(n) in MAC_CMD and n["type"] in ("l3switch", "l2switch", "nexus")]

    async def find(n):
        f = fam_of(n)
        r = await ask(n, [MAC_CMD[f].format(mac=mac_fmt(mac, f)), NBR_CMD[f]])
        if not r:
            return None
        p, v = pick_mac(r[0], mac)
        return {"n": n, "port": p, "vlan": v, "up": uplinks(r[1])} if p else None
    hits = [h for h in await asyncio.gather(*(find(n) for n in sw)) if h]
    names = {n["name"].lower(): n for n in t["nodes"]}
    out = []
    for h in hits:
        nb = h["up"].get(short_if(h["port"]), "")
        if not nb:                                     # CDP 가 꺼져 있으면 지도에 그린 연결로 판단
            for l in t["links"]:
                for me, other, pk in ((l["a"], l["b"], "a_if"), (l["b"], l["a"], "b_if")):
                    if me == h["n"]["id"] and l.get(pk) and short_if(str(l[pk])) == short_if(h["port"]):
                        o = next((x for x in t["nodes"] if x["id"] == other), {})
                        nb = o.get("name", "") if o.get("type") in ("l3switch", "l2switch", "nexus", "router", "firewall") else ""
        out.append({"id": h["n"]["id"], "name": h["n"]["name"], "port": h["port"], "vlan": h["vlan"], "to": nb, "known": nb.lower() in names, "edge": not nb})
    out.sort(key=lambda x: (not x["edge"], x["name"]))
    steps += [{"dev": x["name"], "what": f"MAC 표: {x['port']} (VLAN {x['vlan'] or '?'})" + (f" → 이웃 {x['to']} 쪽" if x["to"] else " → 단말이 직접 붙은 포트")} for x in sorted(out, key=lambda x: x["edge"])]
    detail = ""
    edge = [x for x in out if x["edge"]]
    if len(edge) == 1 and fam_of(next(n for n in ns if n["id"] == edge[0]["id"])) in ("ios", "nxos", "eos"):
        r = await ask(next(n for n in ns if n["id"] == edge[0]["id"]), [f"show interfaces {edge[0]['port']}"])
        detail = (r[0] if r else "")[:2500]
    msg = ("" if len(edge) == 1 else "MAC 표에 없습니다. 단말이 꺼져 있거나 오래 통신하지 않았을 수 있습니다." if not out else
           "마지막 스위치를 정하지 못했습니다. 이웃 스위치가 등록되지 않았거나 접속하지 못했을 수 있습니다." if not edge else
           "단말 포트로 보이는 곳이 여러 개입니다. 허브 · 무선 AP · 이웃 정보(CDP/LLDP)가 꺼진 스위치가 있는지 확인하세요.")
    A.audit(u, "포트 찾기", q, bool(edge))
    return {"q": q, "ip": ip, "mac": mac_fmt(mac, "ios"), "found": out, "steps": steps, "errs": errs, "detail": detail, "msg": msg}


# ================================================================ 3. 현장 진단 (이 프로그램이 도는 PC 에서 본 결과)
HOST = re.compile(r"^(?=.{1,253}$)[A-Za-z0-9]([A-Za-z0-9.\-]*[A-Za-z0-9])?$")


def chk_host(h: str) -> str:
    h = str(h or "").strip()
    try:
        ip = ipaddress.ip_address(h)
        if ip.is_multicast or ip.is_unspecified:
            raise HTTPException(400, "쓸 수 없는 주소입니다")
        return str(ip)
    except ValueError:
        pass
    if not HOST.match(h) or ".." in h:                 # '-' 로 시작하는 값이 명령 옵션으로 읽히지 않게
        raise HTTPException(400, "주소를 확인하세요 (IP 또는 이름)")
    return h


def parse_ps(txt: str) -> list[dict]:
    try:
        v = json.loads(txt)
    except ValueError:
        return []
    return v if isinstance(v, list) else [v]


PS_NET = ("[Console]::OutputEncoding=[Text.Encoding]::UTF8;Get-NetAdapter -ErrorAction SilentlyContinue|Where-Object {$_.Status -eq 'Up'}|ForEach-Object{$a=$_;"
          "$c=Get-NetIPConfiguration -InterfaceIndex $a.ifIndex -ErrorAction SilentlyContinue;"
          "[pscustomobject]@{name=$a.Name;desc=$a.InterfaceDescription;mac=$a.MacAddress;speed=[string]$a.LinkSpeed;"
          "ip=@($c.IPv4Address|ForEach-Object{$_.IPAddress+'/'+$_.PrefixLength});gw=@($c.IPv4DefaultGateway|ForEach-Object{$_.NextHop});"
          "dns=@($c.DNSServer|Where-Object{$_.AddressFamily -eq 2}|ForEach-Object{$_.ServerAddresses}|ForEach-Object{$_});"
          "dhcp=[string](Get-NetIPInterface -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue).Dhcp}}|ConvertTo-Json -Depth 4 -Compress")


async def adapters() -> list[dict]:
    out = []
    if F.IS_WIN:
        for x in parse_ps(await F._run(["powershell", "-NoProfile", "-NonInteractive", "-Command", PS_NET], 15)):
            if not isinstance(x, dict):
                continue

            def arr(v):
                return [str(i) for i in (v if isinstance(v, list) else [v]) if i]
            out.append({"name": str(x.get("name") or ""), "desc": str(x.get("desc") or ""), "mac": str(x.get("mac") or "").replace("-", ":").lower(), "speed": str(x.get("speed") or ""),
                        "ip": arr(x.get("ip")), "gw": arr(x.get("gw")), "dns": arr(x.get("dns")), "dhcp": {"1": "DHCP", "2": "수동"}.get(str(x.get("dhcp")), {"Enabled": "DHCP", "Disabled": "수동"}.get(str(x.get("dhcp")), ""))})
        return out
    try:
        gws = F.parse_gateway(await F._run(["ip", "-4", "route", "show", "default"]))
        for x in json.loads(await F._run(["ip", "-j", "addr"]) or "[]"):
            ips = [f"{a['local']}/{a['prefixlen']}" for a in x.get("addr_info", []) if a.get("family") == "inet"]
            if x.get("ifname") != "lo" and ips:
                out.append({"name": x["ifname"], "desc": "", "mac": x.get("address", ""), "speed": "", "ip": ips, "gw": [g[1] for g in gws][:1], "dns": [], "dhcp": ""})
    except ValueError:
        pass
    return out


@router.get("/api/field/me")
async def diag_me(req: Request):
    A.need(req, "operator")
    ads, now = await asyncio.gather(adapters(), F.net_now())
    F.NET["id"] = now
    gw_ms = await A.icmp_check(now["gw"]) if now["gw"] else None
    hint = []
    if not ads:
        hint.append("켜진 네트워크 어댑터가 없습니다. 랜선이나 무선랜을 확인하세요.")
    for a in ads:
        if any(i.startswith("169.254.") for i in a["ip"]):
            hint.append(f"{a['name']}: 169.254.x.x 주소입니다. DHCP 서버에서 주소를 받지 못했습니다. VLAN 이나 DHCP 설정을 확인하거나 IP 를 직접 넣으세요.")
        for i in a["ip"]:
            for g in a["gw"]:
                try:
                    if ipaddress.ip_address(g) not in ipaddress.ip_interface(i).network and not i.startswith("169.254."):
                        hint.append(f"{a['name']}: 게이트웨이 {g} 가 내 주소 {i} 의 대역 밖에 있습니다. 서브넷 마스크를 확인하세요.")
                except ValueError:
                    pass
    if now["gw"] and gw_ms is None:
        hint.append(f"게이트웨이 {now['gw']} 가 핑에 응답하지 않습니다. 장비가 핑을 막아 두었거나 연결이 잘못됐을 수 있습니다.")
    if now["gw"] and not now["mac"]:
        hint.append("게이트웨이의 MAC 을 알 수 없습니다 (ARP 응답 없음). 같은 VLAN 에 있는지 확인하세요.")
    return {"adapters": ads, "gw": now, "gw_ms": gw_ms, "hint": hint}


async def _tcp(h: str, p: int) -> dict:
    t0 = time.perf_counter()
    try:
        _, w = await asyncio.wait_for(asyncio.open_connection(h, p), 3)
        w.close()
        return {"port": p, "state": "open", "ms": round((time.perf_counter() - t0) * 1000, 1)}
    except (asyncio.TimeoutError, TimeoutError):
        return {"port": p, "state": "filtered"}
    except ConnectionRefusedError:
        return {"port": p, "state": "closed"}
    except OSError as e:
        return {"port": p, "state": "error", "err": e.strerror or type(e).__name__}


async def _ping_df(h: str, size: int) -> bool:
    """쪼개지 않는 핑. size 는 ICMP 데이터 크기"""
    cmd = [A.PING, "-n", "1", "-w", "1000", "-f", "-l", str(size), h] if F.IS_WIN else [A.PING, "-c", "1", "-W", "1", "-M", "do", "-s", str(size), h]
    return bool(re.search(r"(?i)ttl=", await F._run(cmd, 4)))


@router.post("/api/field/diag")
async def diag_run(req: Request):
    """핑 · 포트 · DNS · 경로 · MTU · 인증서. 한 번에 한 주소만, 포트는 20개까지 (스캐너로 쓰지 못하게)"""
    u = A.need(req, "operator")
    A.rate(u, "diag", 30)
    b = await A._body(req)
    kind, h = str(b.get("kind") or ""), chk_host(b.get("host"))
    ok, r = True, {}
    if kind == "ping":
        if not A.PING:
            raise HTTPException(400, "이 PC 에서 ping 명령을 쓸 수 없습니다")
        r["out"] = await F._run([A.PING, "-n", "5", "-w", "1000", h] if F.IS_WIN else [A.PING, "-c", "5", "-W", "1", "-i", "0.3", h], 15) or "응답 없음"
        ok = bool(re.search(r"(?i)ttl=", r["out"]))
    elif kind == "tcp":
        try:
            ports = [int(x) for x in re.split(r"[,\s]+", str(b.get("ports") or "").strip()) if x]
        except ValueError:
            raise HTTPException(400, "포트는 숫자로, 여러 개면 쉼표로 나누세요")
        if not ports or len(ports) > 20 or any(not 1 <= p <= 65535 for p in ports):
            raise HTTPException(400, "포트는 1~65535 사이에서 20개까지 넣으세요")
        r["ports"] = await asyncio.gather(*(_tcp(h, p) for p in dict.fromkeys(ports)))
        ok = any(x["state"] == "open" for x in r["ports"])
    elif kind == "dns":
        t0 = time.perf_counter()
        try:
            loop = asyncio.get_running_loop()
            try:
                ipaddress.ip_address(h)
                r["names"] = [(await asyncio.wait_for(loop.run_in_executor(None, socket.gethostbyaddr, h), 8))[0]]
            except ValueError:
                inf = await asyncio.wait_for(loop.getaddrinfo(h, None, proto=socket.IPPROTO_TCP), 8)
                r["addrs"] = list(dict.fromkeys(x[4][0] for x in inf))
        except (OSError, asyncio.TimeoutError, TimeoutError) as e:
            ok, r["err"] = False, "이름을 찾지 못했습니다" if not isinstance(e, (asyncio.TimeoutError, TimeoutError)) else "DNS 서버 응답 없음"
        r["ms"] = round((time.perf_counter() - t0) * 1000, 1)
    elif kind == "trace":
        import shutil
        exe = "tracert" if F.IS_WIN else shutil.which("traceroute") or shutil.which("tracepath")
        if not exe:
            raise HTTPException(400, "이 PC 에 traceroute 가 없습니다")
        r["out"] = await F._run([exe, "-d", "-h", "15", "-w", "700", h] if F.IS_WIN else [exe, "-n", "-m", "15", h] if "path" in exe else [exe, "-n", "-m", "15", "-w", "1", "-q", "1", h], 50) or "결과 없음 (50초 안에 끝나지 않음)"
    elif kind == "mtu":
        if not A.PING:
            raise HTTPException(400, "이 PC 에서 ping 명령을 쓸 수 없습니다")
        if not await _ping_df(h, 56):
            ok, r["err"] = False, "핑에 응답하지 않아 잴 수 없습니다"
        else:
            lo, hi = 56, 1473
            if await _ping_df(h, 8972):
                r["mtu"] = 9000
            else:
                while hi - lo > 1:
                    mid = (lo + hi) // 2
                    lo, hi = (mid, hi) if await _ping_df(h, mid) else (lo, mid)
                r["mtu"] = lo + 28
            r["note"] = ("1500 까지 쪼개지지 않고 지나갑니다" if r["mtu"] == 1500 else "점보 프레임이 지나갑니다" if r["mtu"] >= 9000 else
                         f"중간에 {r['mtu']} 보다 큰 패킷이 막힙니다. VPN · 터널 구간이면 TCP MSS 를 {r['mtu'] - 40} 이하로 맞추세요")
    elif kind == "cert":
        p = int(b.get("port") or 443)
        if not 1 <= p <= 65535:
            raise HTTPException(400, "포트")
        r = await _cert(h, p)
        ok = not r.get("err") and r.get("days", 0) > 0
    else:
        raise HTTPException(400, "진단 종류를 고르세요")
    A.audit(u, "현장 진단", f"{kind} {h}", ok)
    return {"kind": kind, "host": h, "ok": ok, **r}


async def _cert(h: str, p: int) -> dict:
    from cryptography import x509
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    ctx.check_hostname, ctx.verify_mode = False, ssl.CERT_NONE   # 만료 · 사설 인증서도 읽어 보여 주려는 것. 이 연결로 비밀 값을 보내지 않음
    try:
        _, w = await asyncio.wait_for(asyncio.open_connection(h, p, ssl=ctx, server_hostname=h), 8)
    except (OSError, asyncio.TimeoutError, TimeoutError) as e:
        return {"err": f"TLS 연결 실패: {type(e).__name__}"}
    try:
        so = w.get_extra_info("ssl_object")
        c = x509.load_der_x509_certificate(so.getpeercert(True))
        end = c.not_valid_after_utc
        try:
            san = c.extensions.get_extension_for_class(x509.SubjectAlternativeName).value.get_values_for_type(x509.DNSName)[:20]
        except x509.ExtensionNotFound:
            san = []
        return {"subject": c.subject.rfc4514_string()[:200], "issuer": c.issuer.rfc4514_string()[:200], "end": end.isoformat(), "days": (end - datetime.now(timezone.utc)).days,
                "self": c.subject == c.issuer, "san": san, "tls": so.version()}
    finally:
        w.close()
