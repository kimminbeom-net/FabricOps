"""FabricOps · 장비 정보 자동 수집: 시리얼 번호 · 모델 · OS 버전 · 전원 · 팬 · 모듈 · 광모듈을 장비에서 직접 읽어 자산 목록을 채운다.

- 읽기 전용 명령만 쓴다. 토폴로지(자산 정보)에는 사람이 골라서 반영할 때만 쓴다.
- 지난번과 부품이 달라지면(교체 · 추가 · 없어짐) 이력에 남긴다.
- 장비가 스스로 말한 이름이 등록한 이름과 다르면 알려 준다 (IP 를 잘못 넣은 경우를 찾기 위해).
"""
from __future__ import annotations

import re

from fastapi import APIRouter, HTTPException, Request

import app as A
import checkup as C
import ext as E
import field as FT
import health as H
import jobs as J
import sites as F

router = APIRouter()
FILE = A.DATA / "parts.json"                           # {토폴로지: {"dev": {장비: {...}}, "log": [...]}}
CMDS = {"ios": {"ver": ["show version"], "inv": ["show inventory"]}, "nxos": {"ver": ["show version"], "inv": ["show inventory"], "opt": ["show interface transceiver"]},
        "eos": {"ver": ["show version"], "inv": ["show inventory"]}, "asa": {"ver": ["show version"], "inv": ["show inventory"]}, "junos": {"ver": ["show version"], "inv": ["show chassis hardware"]},
        "vrp": {"ver": ["display version"], "inv": ["display device manufacture-info", "display sn"], "sn": ["display sn", "display esn"], "dev": ["display device"], "opt": ["display transceiver"]},
        "comware": {"ver": ["display version"], "inv": ["display device manuinfo"], "opt": ["display transceiver manuinfo interface"]},
        "aoscx": {"ver": ["show system"], "inv": ["show module"], "ps": ["show environment power-supply"], "opt": ["show interface transceiver"]},
        "fortios": {"ver": ["get system status"]}}
KIND = {"chassis": "본체", "power": "전원", "fan": "팬", "module": "모듈", "optic": "광모듈"}
OPT = re.compile(r"(?i)\b(x?sfp\+?|qsfp\w*|xfp|cfp\d?|gbic|transceiver|xcvr)\b|\d+base|base-?(sx|lx|sr|lr|t\b|zx|er)|\bglc-|\bsfp-|\bqsfp-|x2-10gb|\baoc\d*m?\b|\bcu\d+m\b")
EMPTY = re.compile(r"(?i)^(n/?a|none|unknown|-+|builtin|unspecified|not specified|not present)?$")


def kind_of(name: str, desc: str, pid: str = "") -> str:
    s = f"{name} {desc} {pid}"
    if re.search(r"(?i)power supply|\bpsu?\b|\bpem\b|\bpwr|power module|power entry", s):
        return "power"
    if re.search(r"(?i)\bfan", s):
        return "fan"
    if OPT.search(s) and not re.search(r"(?i)module|supervisor|line ?card|switch", desc):
        return "optic"
    if re.fullmatch(r"(?i)(chassis|\d+|switch \d+|.*\bstack|.*\bchassis( \d+)?|.* self|slot \d+ cpu 0)", name.strip()):
        return "chassis"
    return "module"


def _p(slot, desc, pid, sn, vid="", kind="") -> dict:
    v = [re.sub(r"\s+", " ", str(x or "")).strip()[:120] for x in (slot, desc, pid, sn, vid)]
    v[1:] = ["" if EMPTY.match(x) else x for x in v[1:]]
    return {"slot": v[0], "desc": v[1], "pid": v[2], "sn": v[3], "vid": v[4], "kind": kind or kind_of(v[0], v[1], v[2])}


def _dedup(ps: list[dict]) -> list[dict]:
    """같은 부품이 이름만 달리 두 번 나오는 것(스택 전체와 1번 스위치, Chassis 와 Slot 1)을 하나로"""
    out, seen = [], {}
    for p in ps:
        if not p["pid"] and not p["sn"]:
            continue
        k = (p["pid"], p["sn"]) if p["sn"] else None
        if k and k in seen:
            if re.search(r"(?i)stack$", seen[k]["slot"]):          # 'c38xx Stack' 보다 'Switch 1' 이 알아보기 쉬움
                seen[k]["slot"] = p["slot"]
            continue
        out.append(p)
        if k:
            seen[k] = p
    return out


def cisco_inv(t: str) -> list[dict]:
    out = []
    for m in re.finditer(r'NAME:\s*"([^"]*)"\s*,\s*DESCR:\s*"([^"\n]*)"?\s*\n\s*PID:\s*([^,\n]*?)\s*,\s*VID:\s*([^,\n]*?)\s*,\s*SN:[ \t]*([^\s]*)', t, re.I):
        out.append(_p(m[1], m[2], m[3], m[5], m[4]))
    return out


def eos_inv(t: str) -> list[dict]:
    out, sec, model = [], "", ""
    for raw in t.split("\n"):
        l = raw.strip()
        if not l or re.match(r"^-+[\s-]*$", l):
            continue
        m = re.match(r"^System has \d+ (.*)$", l)
        if l.startswith("System information") or m:
            sec = "sys" if not m else "power" if "power" in m[1] else "fan" if "fan" in m[1] else "optic" if "transceiver" in m[1] else "module" if "module" in m[1] or "card" in m[1] else ""
            continue
        if re.match(r"(?i)^(model|hw version|slot|module|port|type)\b.*(serial|description|count|model|status|ports)", l):
            continue
        w = l.split()
        if sec == "sys":
            m = re.match(r"^(\d+\.\d+)\s+(\S+)\s+(\d{4}-\d{2}-\d{2})", l)
            if re.match(r"(?i)^model(\s+description)?$", l):
                continue
            if m:
                out.append(_p("Chassis", model, model.split()[0] if model else "", m[2], m[1], "chassis"))
            elif not model:
                model = l
        elif sec == "power" and len(w) >= 3:
            out.append(_p(f"Power Supply {w[0]}", "", w[1], w[2], kind="power"))
        elif sec == "fan" and len(w) >= 4:
            out.append(_p(f"Fan {w[0]}", "", w[2], w[3], kind="fan"))
        elif sec == "optic" and "Not Present" not in l and len(w) >= 4:
            m = re.match(r"^(\S+)\s+(.+?)\s+(\S+)\s+(\S+)(?:\s+(\S{1,6}))?$", l)
            if m:
                out.append(_p(f"Ethernet{m[1]}", m[2], m[3], m[4], m[5] or "", "optic"))
        elif sec == "module" and len(w) >= 3:
            out.append(_p(w[0], "", w[1], w[3] if len(w) >= 4 else w[-1], w[2] if len(w) >= 4 else "", "module"))
    return out


def junos_inv(t: str) -> list[dict]:
    h = re.search(r"^Item\s+Version\s+Part number\s+Serial number\s+Description", t, re.M)
    if not h:
        return []
    a, b, c, d = (h[0].index(x) for x in ("Version", "Part number", "Serial number", "Description"))
    out, path = [], []
    for l in t[h.end():].split("\n"):
        if not l.strip() or re.match(r"^\S+[@>#%]", l):
            continue
        ind = len(l) - len(l.lstrip())
        name = l[:a].strip()
        path = [x for x in path if x[0] < ind] + [(ind, name)]
        m = re.match(r"^Xcvr\s+(\d+)", name)
        num = [re.search(r"\d+$", x[1]) for x in path if x[1].startswith(("FPC", "PIC", "MIC"))]
        slot = f"{'/'.join(x[0] for x in num[-3:] if x)}/{m[1]}" if m else name
        out.append(_p(slot, l[d:], l[b:c], l[c:d], l[a:b], "optic" if m else "chassis" if name == "Chassis" else ""))
    ch = next((p for p in out if p["kind"] == "chassis"), None)
    if ch and not ch["pid"]:
        ch["pid"] = ch["desc"]
    return out


def h3c_inv(t: str) -> list[dict]:
    out, slot, d = [], "", {}

    def push():
        if d.get("DEVICE_NAME") or d.get("SN"):
            nm = d.get("DEVICE_NAME", "")
            k = "power" if re.match(r"(?i)power", slot) else "fan" if re.match(r"(?i)fan", slot) else "chassis" if re.search(r"(?i)chassis|^slot \d+( cpu 0)?$|^$", slot) and not re.search(r"(?i)subslot", slot) else "module"
            out.append(_p(slot or "Chassis", nm, d.get("PN") or nm, d.get("SN", ""), kind=k))
        d.clear()
    for raw in t.split("\n"):
        l = raw.strip()
        m = re.match(r"^(DEVICE_NAME|DEVICE_SERIAL_NUMBER|MANU SERIAL NUMBER|PRODUCT ID|PRODUCT NUMBER)\s*:\s*(.*)$", l)
        if m:
            d[{"DEVICE_NAME": "DEVICE_NAME", "PRODUCT ID": "PN", "PRODUCT NUMBER": "PN"}.get(m[1], "SN")] = "" if EMPTY.match(m[2].strip()) else m[2].strip()
        elif re.match(r"(?i)^(chassis|slot|subslot|fan|power)\b[^:]*:?$", l):
            if d:
                push()
            slot = f"Chassis {slot.split()[1]}" if re.match(r"(?i)^chassis self", l) and re.match(r"Chassis \d", slot) else l.rstrip(": ")
    push()
    ch = [p for p in out if p["kind"] == "chassis"]
    if any(p["slot"].lower().startswith("chassis") for p in ch):           # 섀시형: Slot 은 보드
        for p in ch:
            if not p["slot"].lower().startswith("chassis"):
                p["kind"] = "module"
    return out


def port_blocks(t: str, head: str, pid: str, sn: str, desc: str = "") -> list[dict]:
    """포트마다 묶음으로 나오는 광모듈 목록"""
    out = []
    hd = re.compile(head, re.M)
    for b in re.split(rf"(?=^{head})", t, flags=re.M):
        b = b if isinstance(b, str) else ""
        m = hd.match(b)
        if not m:
            continue
        g = [re.search(rx, b, re.M | re.I) if rx else None for rx in (desc, pid, sn)]
        if g[1] or g[2]:
            out.append(_p(m[1].rstrip(":"), g[0][1] if g[0] else "", g[1][1] if g[1] else "", g[2][1] if g[2] else "", kind="optic"))
    return out


def parse(f: str, r: dict) -> dict:
    """{host, model, serial, ver, parts}"""
    v, inv, opt = r.get("ver") or "", r.get("inv") or "", r.get("opt") or ""
    ps: list[dict] = []
    host = model = serial = ""

    def g(rx, t=v):
        m = re.search(rx, t, re.M | re.I)
        return m[1].strip() if m and not EMPTY.match(m[1].strip()) else ""
    if f in ("ios", "nxos", "asa"):
        ps = cisco_inv(inv)
        host = g(r"^(\S+) uptime is") if f == "ios" else g(r"^\s*Device name:\s*(\S+)") if f == "nxos" else g(r"^(\S+) up \d")
        model = g(r"^cisco (\S+) .*processor", v) or g(r"^Model Number\s*:\s*(\S+)") or g(r"^Hardware:\s*([^,]+),") if f != "nxos" else g(r"^\s*cisco (Nexus\S* .*?) ?chassis", v)
        serial = g(r"^System Serial Number\s*:\s*(\S+)") or g(r"^Processor board ID (\w+)") or g(r"^Serial Number:\s*(\S+)")
        if f == "nxos":
            ps += port_blocks(opt, r"(Ethernet\S+)\s*$", r"(?:cisco product id is|part number is)\s+(\S+)", r"serial number is\s+(\S+)", r"type is\s+(.+)$")
    elif f == "eos":
        ps = eos_inv(inv)
        serial, model = g(r"^Serial number:[ \t]*(\S*)"), g(r"^Arista (\S+)")
    elif f == "junos":
        ps, host, model = junos_inv(inv), g(r"^Hostname:\s*(\S+)"), g(r"^Model:\s*(\S+)")
        model = model.upper()
    elif f == "comware":
        ps = h3c_inv(inv)
        model = g(r"^(?:H3C|HPE?) (.+?) uptime is")
        ps += port_blocks(opt, r"(\S+\d+/\d+/\d+\S*) transceiver", r"(?:Ordering Name|Transceiver Type)\s*:\s*(\S+)", r"(?:Manu\. )?Serial Number\s*:\s*(\S+)")
    elif f == "vrp":
        for m in re.finditer(r"^\s*(\d+)\s+(\S+)\s+([0-9A-Z]{12,24})(?:\s+(\d{4}-\d{2}-\d{2}))?\s*$", inv, re.M):
            ps.append(_p(f"Slot {m[1]}" + ("" if m[2] in ("-", "--") else f" {m[2]}"), "", "", m[3], kind="chassis" if m[2] in ("-", "--") else kind_of(m[2], "")))
        serial = g(r"(?:ESN[^:\n]*|Equipment SN\(ESN\))\s*:\s*([0-9A-Z]{10,24})", (r.get("sn") or "") + "\n" + inv)
        model = g(r"^(?:HUAWEI|Quidway) (.+?)(?: Routing Switch| Router)? uptime is")
        types = {m[1]: m[2].lstrip("*") for m in re.finditer(r"^\s*(\d+)\s+-\s+(\S+)", r.get("dev") or "", re.M)}
        for p in ps:
            n = re.match(r"Slot (\d+)$", p["slot"])
            if n and n[1] in types:
                p["pid"] = types[n[1]]
        if serial and not any(p["sn"] == serial for p in ps):
            ps.insert(0, _p("Chassis", "", model, serial, kind="chassis"))
        ps += port_blocks(opt, r"(\S+\d+/\d+/\d+) transceiver information", r"(?:Vendor PN|Ordering Name)\s*:\s*(\S+)", r"(?:Manu\. )?Serial Number\s*:\s*(\S+)", r"Transceiver Type\s*:\s*(.+)$")
    elif f == "aoscx":
        host, model, serial = g(r"^Hostname\s*:\s*(\S+)"), g(r"^Product Name\s*:\s*(.+?)\s*$"), g(r"^Chassis Serial Nbr\s*:\s*(\S+)")
        for m in re.finditer(r"^(\d+/\d+)\s+(\S+)\s+(.+?)\s{2,}(\S+)\s+(\S.*)$|^(\d+/\d+)\s+([JRS]\w+)\s+(.+?)\s+([A-Z0-9]{10})\s+(\S.*)$", inv, re.M):
            q = [x for x in m.groups() if x is not None]
            ps.append(_p(q[0], q[2], q[1], q[3], kind="chassis"))
        for m in re.finditer(r"^(\d+/\d+)\s+([JRS]\w+)\s+(\S+)\s+(?:OK|\w+)", r.get("ps") or "", re.M):
            ps.append(_p(f"Power Supply {m[1]}", "", m[2], m[3], kind="power"))
        for m in re.finditer(r"^(\d+/\d+/\d+)\s+(\S+(?: \S+)?)\s{2,}(\S+)\s+(\S+)(?:\s+(\S+))?\s*$", opt, re.M):
            if not re.search(r"(?i)unknown|not present", m[0]):
                ps.append(_p(m[1], m[2], m[3], m[4], kind="optic"))
    elif f == "fortios":
        host, serial, model = g(r"^Hostname:\s*(\S+)"), g(r"^Serial-Number:\s*(\S+)"), g(r"^Version:\s*(\S+)")
        ps = [_p("Chassis", "", model, serial, kind="chassis")]
    ps = _dedup(ps)
    ch = [p for p in ps if p["kind"] == "chassis"]
    if not ch and (serial or model):
        ch = [_p("Chassis", "", model, serial, kind="chassis")]
        ps = ch + ps
    if ch:
        serial = ch[0]["sn"] or serial
        model = ch[0]["pid"] or model
    ver = E.parse_ver(v) or g(r"^(?:Arubas?)?(?:OS|AOS)-CX Version\s*:\s*(\S+)") or g(r"^ArubaOS-CX Version\s*:\s*(\S+)")
    return {"host": host[:80], "model": model[:120], "serial": serial[:64], "ver": ver[:60], "parts": ps[:1200], "chassis": len([p for p in ps if p["kind"] == "chassis" and p["sn"]])}


def changed(a: dict, b: dict) -> list[str]:
    """지난번과 달라진 부품"""
    if not a.get("parts"):
        return []
    x = {(p["kind"], p["slot"]): p for p in a["parts"]}
    y = {(p["kind"], p["slot"]): p for p in b["parts"]}
    out = []
    nm = lambda p: " ".join(v for v in (KIND[p["kind"]], p["slot"], p["pid"]) if v)                 # noqa: E731
    for k, p in y.items():
        o = x.get(k)
        if not o:
            out.append(f"{nm(p)} 추가 ({p['sn'] or '시리얼 없음'})")
        elif o["sn"] and p["sn"] and o["sn"] != p["sn"]:
            out.append(f"{nm(p)} 교체 ({o['sn']} → {p['sn']})")
    out += [f"{nm(p)} 없어짐 ({p['sn'] or '시리얼 없음'})" for k, p in x.items() if k not in y]
    if a.get("ver") and b.get("ver") and a["ver"] != b["ver"]:
        out.append(f"OS 버전 {a['ver']} → {b['ver']}")
    return out[:60]


def db() -> dict:
    v = A.jread(FILE, {})
    return v if isinstance(v, dict) else {}


def _same(a: str, b: str) -> bool:
    n = lambda s: re.sub(r"[^a-z0-9]", "", s.lower().split(".")[0])                                 # noqa: E731
    return n(a) == n(b)


def _model_same(a: str, b: str) -> bool:
    n = lambda s: re.sub(r"[^a-z0-9]", "", re.sub(r"(?i)\b(nexus|catalyst|cisco|arista|juniper|aruba|huawei|h3c|series|ws|n\dk)\b", "", s).lower())        # noqa: E731
    x, y = n(a), n(b)
    return bool(x and y) and (x in y or y in x)


def view(tid: str) -> dict:
    t, d = A.load_topo(tid), db().get(tid) or {}
    rows = []
    for n in t["nodes"]:
        if not A.managed(n):
            continue
        r = (d.get("dev") or {}).get(n["id"]) or {}
        warn = []
        if r.get("host") and not _same(r["host"], n["name"]):
            warn.append(f"장비가 말한 이름은 {r['host']} 입니다. 관리 IP 를 잘못 넣었을 수 있습니다")
        if r.get("serial") and n.get("serial") and r["serial"] != n["serial"]:
            warn.append(f"적어 둔 시리얼({n['serial']})과 다릅니다. 장비를 바꿨는지 확인하세요")
        if r.get("model") and n.get("model") and not _model_same(r["model"], n["model"]):
            warn.append(f"적어 둔 모델({n['model']})과 다릅니다")
        rows.append({"id": n["id"], "name": n["name"], "vendor": n.get("vendor", ""), "reg": {"serial": n.get("serial", ""), "model": n.get("model", "")}, "support_end": n.get("support_end", ""), **r, "warn": warn,
                     "todo": [k for k in ("serial", "model") if r.get(k) and (not n.get(k) or k == "serial" and r[k] != n[k])]})
    return {"dev": rows, "log": list(reversed(d.get("log") or []))[:200], "job": J.pub(J.running("parts", tid)), "kinds": KIND}


@router.get("/api/parts/{tid}")
async def parts_get(tid: str, req: Request):
    A.need(req)
    return view(tid)


@router.post("/api/parts/{tid}/collect")
async def parts_collect(tid: str, req: Request):
    u = A.need(req, "operator")
    A.rate(u, "parts", 12)
    t = A.load_topo(tid)
    F.gate(tid)
    b = await A.jbody(req)
    ids = {str(x) for x in b.get("nodes") or []}
    ns = [n for n in t["nodes"] if A.managed(n) and (not ids or n["id"] in ids)][:500]
    if not ns:
        raise HTTPException(400, "장비를 고르세요")
    new: dict[str, dict] = {}

    async def each(n):
        f = C.famx(n)
        new[n["id"]] = {"err": "읽기를 끝내지 못했습니다 (시간 초과)"}        # 끝까지 가면 바뀜
        try:
            if f not in CMDS:
                raise HTTPException(400, f"이 장비 종류({n.get('os') or '미지정'})는 아직 읽지 못합니다")
            raw, todo = {}, {k: list(v) for k, v in CMDS[f].items()}
            for _ in range(2):
                pick = {k: v.pop(0) for k, v in todo.items() if v}
                if not pick:
                    break
                cmds = list(dict.fromkeys(pick.values()))
                outs = dict(zip(cmds, await FT._run_each(tid, n, f, cmds, 60, cut := set())))
                if cut:                                # 반만 읽은 부품 목록을 저장하면 다음에 부품이 없어진 것처럼 보임
                    raise HTTPException(502, "장비 출력이 끝까지 오지 않았습니다. 다시 읽으세요")
                for k, c in pick.items():
                    if not H.unsupported(outs[c]):
                        raw[k] = outs[c]
                        todo.pop(k)
            r = parse(f, raw)
            if not (r["serial"] or r["model"] or r["parts"]):
                raise HTTPException(502, "결과에서 시리얼 번호와 모델을 찾지 못했습니다")
            new[n["id"]] = {**r, "t": A.now_iso(), "by": u, "err": ""}
            return True
        except Exception as e:
            new[n["id"]] = {"err": F.why(e)[:300]}
            return False

    def finish(j):
        d = db()
        box = d.setdefault(tid, {})
        dev, log = box.setdefault("dev", {}), box.setdefault("log", [])
        names = {n["id"]: n["name"] for n in ns}
        ch = 0
        for nid, r in new.items():
            old = dev.get(nid) or {}
            if r.get("err"):
                dev[nid] = {**old, "err": r["err"]}
                continue
            for w in changed(old, r):
                log.append({"t": r["t"], "node": nid, "name": names[nid], "what": w, "by": u})
                ch += 1
            dev[nid] = r
        box["log"] = log[-1000:]
        keep = {n["id"] for n in t["nodes"]}
        for k in [k for k in dev if k not in keep]:
            dev.pop(k)
        A.jwrite(FILE, d)
        vs = {k: r["ver"] for k, r in new.items() if r.get("ver")}
        if vs:
            vd = A.jread(E.VER_FILE, {})
            for k, v in vs.items():
                vd.setdefault(tid, {})[k] = {"ver": v, "src": "장비", "t": A.now_iso()}
            A.jwrite(E.VER_FILE, vd)
        A.audit(u, "장비 정보 수집", t.get("name", tid), tid=tid, n=len(new), fail=len([1 for r in new.values() if r.get("err")]), changed=ch)
        return {"ok": len([1 for r in new.values() if not r.get("err")]), "changed": ch}
    return J.start("parts", tid, u, ns, each, finish)


@router.post("/api/parts/{tid}/apply")
async def parts_apply(tid: str, req: Request):
    """읽은 시리얼 · 모델을 자산 정보(토폴로지)에 반영. 이전 토폴로지는 history 에 남음"""
    u = A.need(req, "admin")
    b = await A.jbody(req)
    items = b.get("items")
    if not isinstance(items, list) or not items or len(items) > 2000:
        raise HTTPException(400, "반영할 장비를 고르세요")
    t, dev = A.load_topo(tid), (db().get(tid) or {}).get("dev") or {}
    by, done = {n["id"]: n for n in t["nodes"]}, []
    for it in items:
        if not isinstance(it, dict):
            raise HTTPException(400, "형식을 확인하세요")
        n, r = by.get(str(it.get("id"))), dev.get(str(it.get("id"))) or {}
        ks = [k for k in ("serial", "model") if k in (it.get("fields") or []) and r.get(k) and n is not None and n.get(k) != r[k]]
        for k in ks:
            n[k] = r[k]
            if k == "model":
                n.pop("est", None)
        if ks:
            done.append({"id": n["id"], **{k: n[k] for k in ks}})
    if done:
        A.store_topo(tid, t)
        A.audit(u, "자산 정보 반영", t.get("name", tid), n=len(done))
    return {"done": done}


@router.get("/api/parts-find")
async def parts_find(req: Request, q: str = ""):
    """시리얼 · 부품 번호로 어느 고객사 어느 장비인지 (볼 수 있는 토폴로지 안에서만)"""
    A.need(req)
    s = re.sub(r"[\s\-]", "", q).lower()[:60]
    if len(s) < 3:
        raise HTTPException(400, "세 글자 이상 넣으세요")
    d, out = db(), []
    for t in A.all_topos():
        dev = (d.get(t["id"]) or {}).get("dev") or {}
        for n in t["nodes"]:
            hits = [p for p in (dev.get(n["id"]) or {}).get("parts") or [] if s in re.sub(r"[\s\-]", "", p["sn"] + " " + p["pid"]).lower()]
            if not hits and s in re.sub(r"[\s\-]", "", str(n.get("serial") or "")).lower():
                hits = [_p("Chassis", "", n.get("model", ""), n["serial"], kind="chassis")]
            out += [{"tid": t["id"], "topo": t.get("name", ""), "node": n["id"], "name": n["name"], **p} for p in hits]
    return {"hits": out[:200], "more": len(out) > 200}
