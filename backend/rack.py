"""FabricOps · 랙 설계 저장소 (랙 · 장비 · 케이블 · 사용자 정의 카탈로그)

계산(검증 · 자동 배치)은 화면 쪽 rackcore.js 가 하고, 서버는 저장 · 권한 · 동시 수정 충돌만 맡는다.
"""
from __future__ import annotations

import re
import secrets
import time

from fastapi import APIRouter, HTTPException, Request

import app as A

router = APIRouter()
RACKS = A.DATA / "x_racks.json"
CATF = A.DATA / "x_rackcat.json"
MAX_RACKS, MAX_ITEMS, MAX_CABLES = 300, 120, 3000
ID_RX = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
NUM = (int, float)
# 화면(rackcore.js SAFE)과 같은 허용 목록. HTML/SVG 속성에 들어가는 값은 여기 있는 값만 저장한다
KINDS = {"switch", "router", "firewall", "lb", "server", "storage", "ups", "pdu", "patch", "fiber", "mgr", "blank", "kvm", "shelf", "other"}
CABLES = {"cat5e", "cat6", "cat6a", "om3", "om4", "os2", "dac", "aoc", "power"}
PORTS = {"rj45", "sfp", "sfp+", "sfp28", "sfp56", "qsfp", "qsfp+", "qsfp28", "qsfp56", "qsfp-dd", "osfp", "lc", "sc", "console", "none"}
AIRS, PSUS, SIDES = {"fb", "bf", "side", "none"}, {"AB", "A", "B", "none"}, {"full", "front", "rear"}
COLOR_RX = re.compile(r"^#[0-9a-fA-F]{3,8}$")
PID_RX = re.compile(r"^[A-Za-z0-9_-]{1,20}:\d{1,3}$")
CTRL_RX = re.compile(r"[\x00-\x1f\x7f]")


def _one(v, allowed: set, d: str) -> str:
    return v if isinstance(v, str) and v in allowed else d


def _color(v) -> str:
    return v if isinstance(v, str) and COLOR_RX.match(v) else ""


def secrets_hex() -> str:
    return secrets.token_hex(3)


def _ms() -> int:
    return int(time.time() * 1000)


def _s(v, n=80) -> str:
    return CTRL_RX.sub(" ", str(v if v is not None else ""))[:n]


def _num(v, lo, hi, d=0.0):
    if isinstance(v, bool) or not isinstance(v, NUM):
        return d
    return max(lo, min(hi, v))


def clean_item(i: dict) -> dict:
    if not isinstance(i, dict) or not ID_RX.match(str(i.get("id", ""))):
        raise HTTPException(400, "장비 id 가 잘못됐습니다")
    ports = []
    for p in (i.get("ports") if isinstance(i.get("ports"), list) else [])[:12]:
        if isinstance(p, dict) and ID_RX.match(str(p.get("id", ""))):
            ports.append({"id": p["id"], "kind": _one(p.get("kind"), PORTS, "rj45"), "n": int(_num(p.get("n"), 0, 128)), "g": _num(p.get("g"), 0, 800, 1)})
    u = i.get("u")
    return {"id": i["id"], "key": _s(i.get("key"), 40), "name": _s(i.get("name")), "vendor": _s(i.get("vendor"), 40), "model": _s(i.get("model"), 80),
            "kind": _one(i.get("kind"), KINDS, "other"), "u": None if u is None else int(_num(u, 1, 120, 1)), "h": int(_num(i.get("h"), 1, 60, 1)),
            "depth": _num(i.get("depth"), 0, 2000), "w": _num(i.get("w"), 0, 60000), "wmax": _num(i.get("wmax"), 0, 60000), "kg": _num(i.get("kg"), 0, 2000),
            "air": _one(i.get("air"), AIRS, "fb"), "db": _num(i.get("db"), 0, 140), "poe": _num(i.get("poe"), 0, 20000), "poeUse": _num(i.get("poeUse"), 0, 500),
            "psu": _one(i.get("psu"), PSUS, "none"), "face": "rear" if i.get("face") == "rear" else "front", "side": _one(i.get("side"), SIDES, "full"),
            "ports": ports, "dev": _s(i.get("dev"), 60), "note": _s(i.get("note"), 300), "color": _color(i.get("color")),
            "offrack": bool(i.get("offrack"))}


def clean_rack(r: dict) -> dict:
    if not isinstance(r, dict) or not ID_RX.match(str(r.get("id", ""))):
        raise HTTPException(400, "랙 id 가 잘못됐습니다")
    items = r.get("items") or []
    cables = r.get("cables") or []
    if not isinstance(items, list) or not isinstance(cables, list) or len(items) > MAX_ITEMS or len(cables) > MAX_CABLES:
        raise HTTPException(400, f"장비는 랙당 {MAX_ITEMS}개, 케이블은 {MAX_CABLES}개까지입니다")
    feeds = []
    for f in (r.get("feeds") if isinstance(r.get("feeds"), list) else [])[:6]:
        if isinstance(f, dict) and ID_RX.match(str(f.get("id", ""))):
            feeds.append({"id": f["id"], "name": _s(f.get("name"), 30), "cap": _num(f.get("cap"), 0, 200000), "volt": _num(f.get("volt"), 0, 480)})
    out_items = [clean_item(i) for i in items]
    ids = {i["id"] for i in out_items}
    if len(ids) != len(out_items):
        raise HTTPException(400, "장비 id 가 겹칩니다")
    cs = []
    for c in cables:
        if not isinstance(c, dict) or not ID_RX.match(str(c.get("id", ""))):
            continue
        a, b = c.get("a") or {}, c.get("b") or {}
        if not isinstance(a, dict) or not isinstance(b, dict) or not PID_RX.match(str(a.get("p", ""))) or not PID_RX.match(str(b.get("p", ""))):
            continue
        br = b.get("r")
        cs.append({"id": c["id"], "a": {"i": _s(a.get("i"), 40), "p": a["p"]},
                   "b": {"i": _s(b.get("i"), 40), "p": b["p"], **({"r": br} if isinstance(br, str) and ID_RX.match(br) else {})},
                   "kind": _one(c.get("kind"), CABLES, "cat6a"), "len": _num(c.get("len"), 0, 10000), "color": _color(c.get("color")), "vlan": _s(c.get("vlan"), 20),
                   "label": _s(c.get("label"), 40), "breakout": bool(c.get("breakout"))})
    return {"id": r["id"], "name": _s(r.get("name"), 60) or "랙", "room": _s(r.get("room"), 60), "x": int(_num(r.get("x"), 0, 99)), "y": int(_num(r.get("y"), 0, 99)),
            "facing": r.get("facing") if r.get("facing") in ("N", "S", "E", "W") else "S", "u": int(_num(r.get("u"), 1, 60, 42)), "depth": _num(r.get("depth"), 200, 2000, 1000),
            "widthIn": 10 if r.get("widthIn") == 10 else 19, "maxKg": _num(r.get("maxKg"), 0, 5000, 1000), "maxKw": _num(r.get("maxKw"), 0, 100, 6),
            "coolKw": _num(r.get("coolKw"), 0, 100, 8), "ambient": _num(r.get("ambient"), 0, 50, 24), "airflow": "bf" if r.get("airflow") == "bf" else "fb",
            "feeds": feeds, "items": out_items, "cables": cs, "note": _s(r.get("note"), 400)}


def load() -> list:
    v = A.jread(RACKS, [])
    return v if isinstance(v, list) else []


@router.get("/api/racks")
async def racks_list(req: Request):
    A.need(req)
    return load()


@router.put("/api/racks/{rid}")
async def racks_put(rid: str, req: Request):
    u = A.need(req, "operator")
    b = await req.json()
    if not isinstance(b, dict) or b.get("id") != rid:
        raise HTTPException(400, "bad body")
    rack = clean_rack(b)
    items = load()
    cur = next((x for x in items if x["id"] == rid), None)
    if cur is None:
        if len(items) >= MAX_RACKS:
            raise HTTPException(400, f"랙은 {MAX_RACKS}개까지입니다")
        rack.update(rev=1, updated=_ms(), by=u)
        items.append(rack)
        act = "랙 추가"
    else:
        rev = b.get("rev")
        if isinstance(rev, bool) or not isinstance(rev, int) or rev != cur.get("rev", 1):
            raise HTTPException(409, f"{cur.get('by', '다른 사람')} 님이 먼저 고쳤습니다. 새로 고친 뒤 다시 하세요")
        rack.update(rev=cur.get("rev", 1) + 1, updated=_ms(), by=u)
        items[items.index(cur)] = rack
        act = "랙 수정"
    A.jwrite(RACKS, items)
    if cur is None or cur.get("name") != rack["name"] or len(cur.get("items", [])) != len(rack["items"]):
        A.audit(u, act, f"{rack['name']} (장비 {len(rack['items'])}대 · 케이블 {len(rack['cables'])}개)")
    return rack


@router.delete("/api/racks/{rid}")
async def racks_del(rid: str, req: Request):
    u = A.need(req, "operator")
    items = load()
    hit = next((x for x in items if x["id"] == rid), None)
    if not hit:
        raise HTTPException(404, "not found")
    A.jwrite(RACKS, [x for x in items if x["id"] != rid])
    A.audit(u, "랙 삭제", hit.get("name", rid))
    return {"ok": True}


@router.post("/api/racks/replace")
async def racks_replace(req: Request):
    """전체 교체 (가져오기 · 예시 불러오기). 관리자만."""
    u = A.need(req, "admin")
    b = await req.json()
    if not isinstance(b, list) or len(b) > MAX_RACKS:
        raise HTTPException(400, "bad body")
    out = []
    for r in b:
        c = clean_rack(r)
        c.update(rev=1, updated=_ms(), by=u)
        out.append(c)
    A.jwrite(RACKS, out)
    A.audit(u, "랙 전체 교체", f"{len(out)}개")
    return out


@router.get("/api/rack/catalog")
async def cat_list(req: Request):
    A.need(req)
    v = A.jread(CATF, [])
    return v if isinstance(v, list) else []


@router.post("/api/rack/catalog")
async def cat_add(req: Request):
    u = A.need(req, "operator")
    b = await req.json()
    if not isinstance(b, dict):
        raise HTTPException(400, "bad body")
    b = dict(b)
    b["id"] = "cu" + str(_ms()) + secrets_hex()
    it = clean_item(b)
    if not (it["model"] or it["name"]).strip():
        raise HTTPException(400, "모델 이름을 넣으세요")
    it["key"] = "cu-" + b["id"]
    it["m"] = it["model"] or it["name"]
    it["v"] = it["vendor"] or "사용자"
    it["k"] = it["kind"] or "other"
    cat = A.jread(CATF, [])
    cat = cat if isinstance(cat, list) else []
    if len(cat) >= 500:
        raise HTTPException(400, "사용자 장비는 500개까지입니다")
    cat.append(it)
    A.jwrite(CATF, cat)
    A.audit(u, "랙 카탈로그 추가", it["m"])
    return it


@router.delete("/api/rack/catalog/{key}")
async def cat_del(key: str, req: Request):
    u = A.need(req, "operator")
    if not re.match(r"^cu-[A-Za-z0-9_-]{1,60}$", key):
        raise HTTPException(400, "bad key")
    cat0 = A.jread(CATF, [])
    cat = [x for x in cat0 if x.get("key") != key]
    if len(cat) == len(cat0):
        raise HTTPException(404, "not found")
    A.jwrite(CATF, cat)
    A.audit(u, "랙 카탈로그 삭제", key)
    return {"ok": True}
