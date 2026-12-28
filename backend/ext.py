"""FabricOps 업무 기능: 캘린더(+노션 양방향) · 변경 관리 · 설정 표준 점검 · OS 버전/취약점 · IPAM
· 토폴로지 자동 탐색 · 일괄 명령 · 트래픽(NetFlow/IPFIX/sFlow) · 장애 보고서 · 인수인계/협업"""
from __future__ import annotations

import asyncio
import calendar as _cal
import hashlib
import ipaddress
import json
import os
import re
import socket
import struct
import time
import uuid
from collections import Counter, defaultdict, deque
from datetime import date, datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, HTTPException, Request

import app as A

router = APIRouter()
DATA = A.DATA

# ================================================================ 공통 컬렉션 저장소
COLS = {"cal": "calendar", "chg": "changes", "rule": "rules", "net": "subnets", "ipr": "ipres", "note": "notes",
        "lc": "lifecycle", "inc": "incidents"}
WRITE_ROLE = {"rule": "operator", "lc": "operator"}


def col_path(c: str):
    return DATA / f"x_{COLS[c]}.json"


def col_all(c: str) -> list:
    v = A.jread(col_path(c), [])
    return v if isinstance(v, list) else []


def col_save(c: str, items: list) -> None:
    A.jwrite(col_path(c), items)


def col_get(c: str, iid: str) -> dict:
    for x in col_all(c):
        if x.get("id") == iid:
            return x
    raise HTTPException(404, "not found")


def col_put(c: str, item: dict) -> dict:
    items = col_all(c)
    for i, x in enumerate(items):
        if x.get("id") == item["id"]:
            items[i] = item
            break
    else:
        items.append(item)
    col_save(c, items)
    return item


def ms() -> int:
    return int(time.time() * 1000)


def _chk(c: str):
    if c not in COLS:
        raise HTTPException(404, "unknown collection")


PROTECT = {"id", "created", "by", "notion_id", "notion_edited", "synced", "_notified", "_deleted"}
# 변경 요청에서 사용자가 직접 넣으면 안 되는 값 (승인 · 실행 기록은 서버만 씀)
CHG_PROTECT = {"status", "approver", "approved_at", "approved_hash", "runs", "log"}
CHG_CONTENT = ("tid", "nodes", "cmds", "rollback", "verify", "expect", "raw")
ITEM_MAX = 256 * 1024


def chg_hash(x: dict) -> str:
    """승인받은 내용(대상 · 명령 · 롤백 · 검증)의 지문. 실행할 때 다시 계산해 바뀌었으면 거부"""
    v = {k: x.get(k) for k in CHG_CONTENT}
    if x.get("safe"):                                  # 새로 생긴 항목은 켰을 때만 넣어, 전에 승인받은 요청의 지문이 달라지지 않게
        v["safe"] = _safe_min(x)
    return hashlib.sha256(json.dumps(v, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def _safe_min(x: dict) -> int:
    """연결이 끊기면 자동으로 되돌릴 때까지의 시간(분). 0 이면 쓰지 않음"""
    try:
        return max(5, min(60, int(x.get("safe") or 0))) if x.get("safe") else 0
    except (TypeError, ValueError):
        return 10


# 되돌리기 어려운 명령. 승인할 때 한 번 더 확인받음
DANGER = [(re.compile(p, re.I | re.M), w) for p, w in (
    (r"^\s*(wr(ite)?\s+erase|erase\s+(startup|nvram|flash)|delete\s+\S*(startup-config|vlan\.dat)|reset\s+saved-configuration|format\s+\S+|execute\s+factoryreset|request\s+system\s+zeroize|load\s+factory-default)", "저장된 설정이나 파일을 지웁니다"),
    (r"^\s*(reload|reboot|request\s+system\s+(reboot|halt|power-off)|execute\s+(reboot|shutdown)|boot\s+system\s+reset)\b", "장비를 재시작하거나 끕니다"),
    (r"^\s*(default\s+interface|no\s+interface)\s+\S", "인터페이스 설정을 모두 지웁니다"),
    (r"^\s*(no\s+router\s+(ospf|bgp|eigrp|isis)|delete\s+protocols\s+(ospf|bgp|isis)\s*$|undo\s+(ospf|bgp))\b", "라우팅 프로토콜을 통째로 지웁니다"),
    (r"^\s*(no\s+vlan\s+\d|undo\s+vlan\s|vtp\s+mode\s+server)", "VLAN 이 사라져 여러 포트가 한꺼번에 끊길 수 있습니다"),
    (r"^\s*switchport\s+trunk\s+allowed\s+vlan\s+(?!add\b|remove\b|except\b)[\d,\- ]+\s*$", "트렁크 허용 VLAN 을 통째로 바꿉니다. 하나만 더할 때는 allowed vlan add 를 쓰세요"),
    (r"^\s*(no\s+spanning-tree\s+vlan|undo\s+stp\s+enable|delete\s+protocols\s+(rstp|mstp))", "루프가 생기면 막아 줄 STP 를 끕니다"),
    (r"^\s*(crypto\s+key\s+zeroize|no\s+(username|aaa\s+new-model|enable\s+secret))", "관리 접속이 막힐 수 있습니다"),
    (r"^\s*debug\s+(all|ip\s+packet)", "장비 CPU 를 다 써서 멈출 수 있습니다"),
    (r"^\s*(clear\s+ip\s+bgp\s+\*(?!\s+soft)|reset\s+bgp\s+all)", "모든 BGP 이웃을 끊습니다"))]


def dangers(cmds: str) -> list[dict]:
    out = []
    for l in (cmds or "").splitlines():
        for rx, w in DANGER:
            if rx.search(l):
                out.append({"cmd": l.strip()[:160], "why": w})
                break
    return out[:20]


# 화면이 글자로 다루는 칸에 숫자 · 목록 · 객체가 들어오면 목록 화면 전체가 멈추므로 저장하기 전에 막음
TEXT_F = {"title", "desc", "cmds", "rollback", "verify", "expect", "tid", "pattern", "os", "model", "name", "cidr", "body", "win_start", "win_end", "start", "end", "risk", "kind", "person", "vendor", "ip", "note", "sev", "mode",
          "symptom", "cause", "action", "prevent", "customer", "status", "text", "host", "fix", "desc2"}
LIST_F = {"nodes", "assignees", "tags"}


def check_item(c: str, it: dict) -> None:
    for k in TEXT_F & set(it):
        if it[k] is not None and not isinstance(it[k], str):
            raise HTTPException(400, f"{k}: 글자를 넣으세요")
    for k in LIST_F & set(it):
        if it[k] is not None and not (isinstance(it[k], list) and len(it[k]) <= 2000 and all(isinstance(x, str) for x in it[k])):
            raise HTTPException(400, f"{k}: 목록을 확인하세요")
    if len(json.dumps(it, ensure_ascii=False)) > ITEM_MAX:
        raise HTTPException(413, "항목이 너무 큽니다 (256KB 이하)")
    if c == "rule":
        A.rx_check(it.get("pattern", ""), "점검 규칙 정규식")
        if it.get("os"):
            A.rx_check(it["os"], "OS 조건 정규식")
    if c == "lc" and it.get("model"):
        A.rx_check(it["model"], "모델 정규식")
    if c == "chg":
        it["safe"] = _safe_min(it)
        it["danger"] = dangers(it.get("cmds") or "")
    if c == "chg" and it.get("expect"):
        A.rx_check(it["expect"], "검증 기대값 정규식")


@router.get("/api/x/{c}")
async def x_list(c: str, req: Request):
    _chk(c)
    u = A.need(req)
    return [x for x in A.F.mine(col_all(c), u) if not x.get("_deleted")]


def own(x: dict, u: str) -> dict:
    """이 사용자가 볼 수 있는 자료인지. 아니면 없는 것처럼 대답"""
    if not A.F.mine([x], u):
        raise HTTPException(404, "not found")
    return x


@router.post("/api/x/{c}")
async def x_add(c: str, req: Request):
    _chk(c)
    u = A.need(req, WRITE_ROLE.get(c, "operator"))
    b = await req.json()
    if not isinstance(b, dict):
        raise HTTPException(400, "bad body")
    A.F.check_topo_access(str(b.get("tid") or ""))
    it = {k: v for k, v in b.items() if k not in PROTECT and not (c == "chg" and k in CHG_PROTECT)}
    it.update(id=uuid.uuid4().hex[:12], created=ms(), updated=ms(), by=u)
    if c == "chg":
        it.update(status="draft", log=[])   # 새 변경 요청은 항상 초안 (승인 상태로 만들 수 없음)
    check_item(c, it)
    col_put(c, it)
    await after_change(c, it, u, "add")
    A.audit(u, f"{COLS[c]} 추가", it.get("title") or it.get("name") or it.get("cidr") or it["id"])
    return it


@router.put("/api/x/{c}/{iid}")
async def x_upd(c: str, iid: str, req: Request):
    _chk(c)
    u = A.need(req, WRITE_ROLE.get(c, "operator"))
    old = own(col_get(c, iid), u)
    b = await req.json()
    if not isinstance(b, dict):
        raise HTTPException(400, "bad body")
    A.F.check_topo_access(str(b.get("tid") or ""))
    b = {k: v for k, v in b.items() if k not in PROTECT and k != "status" and not (c == "chg" and k in CHG_PROTECT)}
    if c == "chg" and old.get("status") not in ("draft", "rejected", "review") and set(b) - {"title", "desc", "status_note"}:
        raise HTTPException(409, "승인 이후에는 내용을 바꿀 수 없습니다. 새 변경 요청을 만드세요.")
    it = dict(old)
    it.update(b)
    it["updated"] = ms()
    if c == "chg" and old.get("status") == "review" and any(it.get(k) != old.get(k) for k in CHG_CONTENT):
        it["status"] = "draft"   # 승인 대기 중 내용을 바꾸면 다시 초안 → 승인 요청부터 다시
        it.setdefault("log", []).append({"t": A.now_iso(), "by": u, "what": "승인 대기 중 내용 수정 → 초안으로 되돌림"})
    check_item(c, it)
    col_put(c, it)
    await after_change(c, it, u, "upd")
    A.audit(u, f"{COLS[c]} 수정", it.get("title") or it.get("name") or it.get("cidr") or iid)
    return it


@router.delete("/api/x/{c}/{iid}")
async def x_del(c: str, iid: str, req: Request):
    _chk(c)
    u = A.need(req, WRITE_ROLE.get(c, "operator"))
    items = col_all(c)
    hit = next((x for x in items if x.get("id") == iid), None)
    if not hit:
        raise HTTPException(404, "not found")
    own(hit, u)
    if c == "chg" and hit.get("status") not in ("draft", "rejected", "cancelled") and A.who(req)[1] != "admin":
        raise HTTPException(403, "승인 · 실행된 변경 기록은 관리자만 지울 수 있습니다")
    if c == "cal" and hit.get("notion_id"):   # 노션에서도 지우기 위해 다음 동기화까지 표시만 남김
        hit.update(_deleted=True, updated=ms())
    else:
        items = [x for x in items if x.get("id") != iid]
    col_save(c, items)
    await after_change(c, hit, u, "del")
    A.audit(u, f"{COLS[c]} 삭제", hit.get("title") or hit.get("name") or iid)
    return {"ok": True}


@router.get("/api/people")
async def people(req: Request):
    A.need(req)
    return [A.ADMIN_USER] + [k for k in A.users().keys()]


async def after_change(c: str, it: dict, u: str, op: str) -> None:
    if c == "cal":
        cal_apply_maint()
        await A.broadcast({"type": "x", "col": "cal"})
    elif c == "chg":
        await A.broadcast({"type": "x", "col": "chg"})
    elif c == "note" and op in ("add", "upd"):
        await mention_notify(it, u)
        await A.broadcast({"type": "x", "col": "note"})


# ================================================================ 캘린더 반복 일정 · 점검 모드 · 당직
def parse_dt(s) -> datetime | None:
    if not s:
        return None
    try:
        if len(str(s)) == 10:
            return datetime.fromisoformat(str(s)).replace(tzinfo=datetime.now().astimezone().tzinfo)
        d = datetime.fromisoformat(str(s).replace("Z", "+00:00"))
        return d if d.tzinfo else d.astimezone()
    except Exception:
        return None


def occurrences(it: dict, frm: datetime, to: datetime, cap: int = 500) -> list[tuple[datetime, datetime]]:
    s, e = parse_dt(it.get("start")), parse_dt(it.get("end")) or None
    if not s:
        return []
    if not e or e <= s:
        e = s + (timedelta(days=1) if it.get("allDay") else timedelta(hours=1))
    dur = e - s
    r = it.get("rrule") or {}
    f = r.get("freq")
    if not f:
        return [(s, e)] if s < to and e > frm else []
    iv = max(1, int(r.get("interval") or 1))
    until = parse_dt(r.get("until")) or to
    out, k = [], 0
    days = [int(d) for d in (r.get("byday") or [])]
    if f == "weekly" and days:
        base = s - timedelta(days=(s.weekday() + 1) % 7)   # 그 주 일요일 (시각은 시작 시각 유지)
        while base <= min(to, until) and k < cap * 4:
            k += 1
            for d in sorted(days):
                x = base + timedelta(days=d)
                if s <= x <= until and x < to and x + dur > frm:
                    out.append((x, x + dur))
            base = base + timedelta(weeks=iv)
        return sorted(set(out))[:cap]
    cur = s
    while cur <= min(to, until) and k < cap * 4:
        k += 1
        if cur + dur > frm and cur < to:
            out.append((cur, cur + dur))
        if f == "daily":
            cur = cur + timedelta(days=iv)
        elif f == "weekly":
            cur = cur + timedelta(weeks=iv)
        elif f == "monthly":
            m = cur.month - 1 + iv
            y, m = cur.year + m // 12, m % 12 + 1
            cur = cur.replace(year=y, month=m, day=min(s.day, _cal.monthrange(y, m)[1]))
        elif f == "yearly":
            cur = cur.replace(year=cur.year + iv)
        else:
            break
    return sorted(set(out))[:cap]


def cal_apply_maint() -> None:
    """캘린더 '작업/점검' 일정에 장비가 지정되면 그 시간 동안 점검 모드(알람 억제)를 자동으로 걸어 둠.
    반복 일정은 지금 진행 중이거나 다음에 올 회차 하나만 걸고, 1분마다 다시 계산."""
    now = datetime.now().astimezone()
    want: dict = {}
    for it in col_all("cal") + [c for c in col_all("chg") if c.get("status") in ("approved", "running") and c.get("maint", True)]:
        if it.get("_deleted") or not it.get("tid") or not it.get("nodes"):
            continue
        if "status" not in it and not (it.get("maint") and it.get("kind") in ("work", "maint")):
            continue
        st = it.get("start") or it.get("win_start")
        en = it.get("end") or it.get("win_end")
        occ = occurrences({**it, "start": st, "end": en}, now - timedelta(minutes=1), now + timedelta(days=400), cap=3)
        if not occ:
            continue
        s, e = occ[0]
        for nid in it["nodes"]:
            want.setdefault(it["tid"], {})[nid] = {"from": int(s.timestamp() * 1000), "until": int(e.timestamp() * 1000),
                                                    "note": ("변경: " if "status" in it else "캘린더: ") + str(it.get("title", ""))[:80],
                                                    "by": it.get("by", "calendar"), "cal": it["id"]}
    changed = False
    for tid, m in list(A.MAINT.items()):
        for nid, v in list(m.items()):
            if v.get("cal") and want.get(tid, {}).get(nid, {}).get("cal") != v["cal"]:
                m.pop(nid)
                changed = True
    for tid, m in want.items():
        cur = A.MAINT.setdefault(tid, {})
        for nid, v in m.items():
            if cur.get(nid, {}).get("cal") and cur[nid].get("cal") != v["cal"] and cur[nid]["from"] <= v["from"]:
                continue
            if not cur.get(nid) or cur[nid].get("cal"):
                if cur.get(nid) != v:
                    cur[nid] = v
                    changed = True
    if changed:
        A.jwrite(A.MAINT_FILE, A.MAINT)


def oncall_now() -> list[str]:
    now = datetime.now().astimezone()
    out = []
    for it in col_all("cal"):
        if it.get("_deleted") or it.get("kind") != "oncall" or not it.get("person"):
            continue
        if occurrences(it, now, now + timedelta(seconds=1), cap=1):
            out.append(it["person"])
    return out


@router.get("/api/oncall")
async def oncall_api(req: Request):
    A.need(req)
    return {"now": oncall_now()}


# 알림: 개인 채널(owner)은 그 사람이 당직일 때만 받고, 알림 문구에 당직자를 붙임
async def notify_oncall(ev: dict, force: bool = False) -> list[dict]:
    """app.notify 와 같은 규칙 + 개인 채널(owner)은 그 사람이 당직일 때만 받음 · 문구에 당직자 표시"""
    s = A.settings()["notify"]
    sevn = {"crit": 3, "warn": 2, "info": 1, "ok": 0}
    if not force:
        if ev["sev"] == "ok" and not s.get("on_recover", True):
            return []
        if ev["sev"] != "ok" and sevn.get(ev["sev"], 0) < sevn.get(s.get("min_severity", "crit"), 3):
            return []
    oc = oncall_now()
    chans = [c for c in s.get("channels", []) if c.get("enabled") is not False]
    if not force:
        chans = [c for c in chans if not c.get("owner") or c.get("owner") in oc]
        if ev.get("escalated"):
            only = [c for c in chans if c.get("esc")]
            chans = only or chans
        else:
            chans = [c for c in chans if not c.get("esc")]
    text = A.fmt(ev) + (f"\n당직: {', '.join(oc)}" if oc and not force else "")
    out = []
    for c in chans:
        try:
            await A.send_one(c, text)
            out.append({"channel": c["type"], "ok": True})
        except Exception as e:
            out.append({"channel": c["type"], "ok": False, "error": str(e)[:120]})
            print("notify failed", c.get("type"), e)
    return out


A.notify = notify_oncall


async def mention_notify(it: dict, u: str) -> None:
    names = set(re.findall(r"@([A-Za-z0-9_.\-]+)", (it.get("body") or "") + " " + " ".join(c.get("text", "") for c in it.get("comments", []))))
    names |= set(it.get("assignees") or [])
    sent = set(it.get("_notified") or [])
    new = [n for n in names if n not in sent and n != u]
    if not new:
        return
    chans = A.settings()["notify"].get("channels", [])
    for n in new:
        for c in chans:
            if c.get("owner") == n and c.get("enabled") is not False:
                try:
                    await A.send_one(c, f"[FabricOps] 📝 {u} 님이 인수인계에서 언급했습니다\n{it.get('title', '')}\n{(it.get('body') or '')[:300]}")
                except Exception as e:
                    print("mention notify", e)
    it["_notified"] = sorted(sent | set(new))
    col_put("note", it)


# ================================================================ 노션 양방향 동기화
NOTION_FILE = DATA / "notion.json"
NOTION_API = os.getenv("NOTION_API", "https://api.notion.com").rstrip("/")
NV = "2025-09-03"
KIND_LABEL = {"work": "작업", "maint": "점검", "oncall": "당직", "meeting": "회의", "change": "변경", "etc": "기타"}
LABEL_KIND = {v: k for k, v in KIND_LABEL.items()}
NSTATE = {"last": "", "err": "", "pulled": 0, "pushed": 0, "running": False}


def ncfg() -> dict:
    c = A.jread(NOTION_FILE, {})
    c.setdefault("enabled", False)
    c.setdefault("interval", 2)
    c.setdefault("map", {})
    return c


def nmask(c: dict) -> dict:
    o = dict(c)
    if o.get("token"):
        o["token"] = "********"
    return o


def _nid(s: str) -> str:
    s = (s or "").strip()
    m = re.search(r"([0-9a-f]{32})", s.replace("-", ""))
    if not m:
        return s
    h = m.group(1)
    return f"{h[:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:]}"


async def nreq(method: str, path: str, token: str, body: dict | None = None) -> dict:
    async with httpx.AsyncClient(timeout=30) as h:
        for attempt in range(4):
            r = await h.request(method, NOTION_API + path, json=body,
                                headers={"Authorization": f"Bearer {token}", "Notion-Version": NV, "Content-Type": "application/json"})
            if r.status_code == 429:
                await asyncio.sleep(float(r.headers.get("retry-after", "1")) + attempt)
                continue
            if r.status_code >= 400:
                try:
                    j = r.json()
                    msg = j.get("message") or r.text
                except Exception:
                    msg = r.text
                raise HTTPException(502, f"노션 오류 {r.status_code}: {str(msg)[:300]}")
            return r.json()
    raise HTTPException(502, "노션 요청 제한(429)이 계속됩니다")


async def n_schema(c: dict) -> tuple[str, dict]:
    if not c.get("token") or not c.get("database_id"):
        raise HTTPException(400, "노션 토큰과 데이터베이스 ID 를 먼저 저장하세요 (설정 → 노션 연동 → 저장)")
    db = await nreq("GET", f"/v1/databases/{_nid(c['database_id'])}", c["token"])
    dss = db.get("data_sources") or []
    if dss:
        dsid = dss[0]["id"]
        ds = await nreq("GET", f"/v1/data_sources/{dsid}", c["token"])
        props = ds.get("properties") or {}
    else:   # 예전 형식 응답
        dsid, props = "", db.get("properties") or {}
    return dsid, props


def n_guess(props: dict) -> dict:
    by_t = defaultdict(list)
    for k, v in props.items():
        by_t[v.get("type")].append(k)
    def pick(types, names):
        for n in names:
            for k in props:
                if k.lower() == n.lower() and props[k].get("type") in types:
                    return k
        for t in types:
            if by_t.get(t):
                return by_t[t][0]
        return ""
    return {"title": (by_t.get("title") or [""])[0],
            "date": pick(["date"], ["날짜", "일정", "Date", "When"]),
            "kind": pick(["select"], ["종류", "구분", "Type", "Kind"]) if any(k.lower() in ("종류", "구분", "type", "kind") for k in props) else "",
            "person": next((k for k in props if k.lower() in ("담당", "담당자", "person", "owner") and props[k].get("type") in ("rich_text", "select", "people")), ""),
            "nodes": next((k for k in props if k.lower() in ("장비", "devices", "nodes") and props[k].get("type") == "rich_text"), ""),
            "desc": next((k for k in props if k.lower() in ("메모", "설명", "notes", "description") and props[k].get("type") == "rich_text"), ""),
            "fid": next((k for k in props if k.lower() in ("fabricops id", "fabricops_id") and props[k].get("type") == "rich_text"), "")}


@router.get("/api/notion/config")
async def notion_get(req: Request):
    A.need(req, "admin")
    return {**nmask(ncfg()), "state": NSTATE}


@router.put("/api/notion/config")
async def notion_put(req: Request):
    u = A.need(req, "admin")
    b = await A.jbody(req)
    c = ncfg()
    if not isinstance(b, dict):
        raise HTTPException(400, "bad body")
    for k in ("database_id", "enabled", "interval", "map", "tid"):
        if k in b:
            c[k] = b[k]
    if c.get("database_id") and not re.fullmatch(r"[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}", _nid(str(c["database_id"]))):
        raise HTTPException(400, "노션 데이터베이스 주소 또는 ID 형식이 아닙니다")
    if not isinstance(c.get("map"), dict):
        c["map"] = {}
    if b.get("token") and b["token"] != "********":
        c["token"] = str(b["token"]).strip()
    try:
        c["interval"] = max(1, min(30, int(c.get("interval") or 2)))
    except (TypeError, ValueError):
        c["interval"] = 2
    A.jwrite(NOTION_FILE, c)
    A.audit(u, "노션 연동 설정", "켜짐" if c.get("enabled") else "꺼짐")
    return nmask(c)


@router.post("/api/notion/test")
async def notion_test(req: Request):
    A.need(req, "admin")
    c = ncfg()
    if not c.get("token") or not c.get("database_id"):
        raise HTTPException(400, "토큰과 데이터베이스 주소(ID)를 먼저 넣으세요")
    dsid, props = await n_schema(c)
    g = n_guess(props)
    m = {**g, **{k: v for k, v in (c.get("map") or {}).items() if v}}
    c["map"], c["ds"] = m, dsid
    A.jwrite(NOTION_FILE, c)
    return {"ok": True, "data_source": dsid, "properties": {k: v.get("type") for k, v in props.items()}, "map": m,
            "missing": [k for k in ("date", "kind", "person", "nodes", "desc", "fid") if not m.get(k)]}


@router.post("/api/notion/setup")
async def notion_setup(req: Request):
    """노션 데이터베이스에 FabricOps 가 쓰는 속성(날짜 · 종류 · 담당 · 장비 · 메모 · FabricOps ID)이 없으면 추가"""
    u = A.need(req, "admin")
    c = ncfg()
    dsid, props = await n_schema(c)
    m = {**n_guess(props), **{k: v for k, v in (c.get("map") or {}).items() if v and v in props}}
    add = {}
    want = {"date": ("날짜", {"date": {}}), "kind": ("종류", {"select": {"options": [{"name": v} for v in KIND_LABEL.values()]}}),
            "person": ("담당", {"rich_text": {}}), "nodes": ("장비", {"rich_text": {}}), "desc": ("메모", {"rich_text": {}}),
            "fid": ("FabricOps ID", {"rich_text": {}})}
    for k, (name, spec) in want.items():
        if not m.get(k):
            add[name] = spec
            m[k] = name
    if add:
        if dsid:
            await nreq("PATCH", f"/v1/data_sources/{dsid}", c["token"], {"properties": add})
        else:
            await nreq("PATCH", f"/v1/databases/{_nid(c['database_id'])}", c["token"], {"properties": add})
    c["map"], c["ds"] = m, dsid
    A.jwrite(NOTION_FILE, c)
    A.audit(u, "노션 속성 추가", ", ".join(add) or "없음")
    return {"ok": True, "added": list(add), "map": m}


def _rt(s: str) -> list:
    s = str(s or "")
    return [{"type": "text", "text": {"content": s[i:i + 1900]}} for i in range(0, len(s), 1900)] if s else []


def _plain(p: dict) -> str:
    if not p:
        return ""
    t = p.get("type")
    if t in ("title", "rich_text"):
        return "".join(x.get("plain_text") or x.get("text", {}).get("content", "") for x in p.get(t) or [])
    if t == "select":
        return (p.get("select") or {}).get("name", "")
    if t == "people":
        return ", ".join(x.get("name", "") for x in p.get("people") or [])
    return ""


def node_names(tid: str, ids: list) -> str:
    try:
        t = A.load_topo(tid)
        nm = {n["id"]: n["name"] for n in t["nodes"]}
    except Exception:
        nm = {}
    return ", ".join(nm.get(i, i) for i in ids or [])


def node_ids(tid: str, names: str) -> list:
    if not tid or not names:
        return []
    try:
        t = A.load_topo(tid)
    except Exception:
        return []
    by = {n["name"].lower(): n["id"] for n in t["nodes"]}
    return [by[x.strip().lower()] for x in names.split(",") if x.strip().lower() in by]


def to_props(it: dict, m: dict, ptypes: dict) -> dict:
    p = {m["title"]: {"title": _rt(it.get("title") or "(제목 없음)")}}
    if m.get("date"):
        s, e = it.get("start") or "", it.get("end") or ""
        if it.get("allDay"):
            s, e = s[:10], (e[:10] if e and e[:10] != s[:10] else None)
            if e:   # 종일 일정: 앱은 끝 날짜 다음 0시, 노션은 마지막 날짜
                e = (date.fromisoformat(e) - timedelta(days=1)).isoformat()
                if e <= s:
                    e = None
        p[m["date"]] = {"date": {"start": s, "end": e or None}}
    if m.get("kind"):
        p[m["kind"]] = {"select": {"name": KIND_LABEL.get(it.get("kind") or "etc", "기타")}}
    if m.get("person") and ptypes.get(m["person"]) == "rich_text":
        p[m["person"]] = {"rich_text": _rt(it.get("person") or "")}
    elif m.get("person") and ptypes.get(m["person"]) == "select" and it.get("person"):
        p[m["person"]] = {"select": {"name": it["person"]}}
    if m.get("nodes"):
        p[m["nodes"]] = {"rich_text": _rt(node_names(it.get("tid", ""), it.get("nodes") or []))}
    if m.get("desc"):
        rr = it.get("rrule") or {}
        extra = f"\n(반복: {({'daily': '매일', 'weekly': '매주', 'monthly': '매월', 'yearly': '매년'}).get(rr.get('freq'), '')})" if rr.get("freq") else ""
        p[m["desc"]] = {"rich_text": _rt((it.get("desc") or "") + extra)}
    if m.get("fid"):
        p[m["fid"]] = {"rich_text": _rt(it["id"])}
    return p


def from_page(pg: dict, m: dict, base: dict) -> dict:
    pr = pg.get("properties") or {}
    it = dict(base)
    it["title"] = _plain(pr.get(m.get("title"), {})) or "(제목 없음)"
    d = (pr.get(m.get("date") or "", {}) or {}).get("date") if m.get("date") else None
    if d and d.get("start"):
        s, e = d["start"], d.get("end")
        if len(s) == 10:
            it["allDay"] = True
            it["start"] = s
            it["end"] = (date.fromisoformat(e[:10]) + timedelta(days=1)).isoformat() if e else (date.fromisoformat(s) + timedelta(days=1)).isoformat()
        else:
            it["allDay"] = False
            it["start"] = s
            it["end"] = e or (parse_dt(s) + timedelta(hours=1)).isoformat()
    if m.get("kind"):
        k = _plain(pr.get(m["kind"], {}))
        if k:
            it["kind"] = LABEL_KIND.get(k, it.get("kind") or "etc")
    if m.get("person"):
        it["person"] = _plain(pr.get(m["person"], {}))
    if m.get("nodes"):
        names = _plain(pr.get(m["nodes"], {}))
        ids = node_ids(it.get("tid", ""), names)
        if ids or not names:
            it["nodes"] = ids
    if m.get("desc"):
        it["desc"] = re.sub(r"\n?\(반복: [^)]*\)$", "", _plain(pr.get(m["desc"], {})))
    it.setdefault("kind", "etc")
    return it


def _t(s: str) -> float:
    try:
        return datetime.fromisoformat(str(s).replace("Z", "+00:00")).timestamp()
    except Exception:
        return 0


async def notion_sync_once() -> dict:
    c = ncfg()
    if not c.get("token") or not c.get("database_id"):
        raise HTTPException(400, "노션 토큰 · 데이터베이스가 설정되지 않았습니다")
    if NSTATE["running"]:
        return {"busy": True}
    NSTATE["running"] = True
    pulled = pushed = 0
    try:
        dsid, props = await n_schema(c)
        ptypes = {k: v.get("type") for k, v in props.items()}
        m = {**n_guess(props), **{k: v for k, v in (c.get("map") or {}).items() if v and v in props}}
        if not m.get("title") or not m.get("date"):
            raise HTTPException(400, "노션 데이터베이스에 제목 · 날짜 속성이 필요합니다 (설정 → 노션 → 필요한 속성 추가)")
        items = col_all("cal")
        by_n = {x["notion_id"]: x for x in items if x.get("notion_id")}
        by_id = {x["id"]: x for x in items}
        tid_default = c.get("tid") or ""
        # ---- 노션 → 앱
        q: dict = {"page_size": 100}
        since = c.get("last_pull")
        if since:
            q["filter"] = {"timestamp": "last_edited_time", "last_edited_time": {"on_or_after": since}}
        start_pull = datetime.now(timezone.utc) - timedelta(minutes=2)
        path = f"/v1/data_sources/{dsid}/query" if dsid else f"/v1/databases/{_nid(c['database_id'])}/query"
        cursor = None
        while True:
            if cursor:
                q["start_cursor"] = cursor
            res = await nreq("POST", path, c["token"], q)
            for pg in res.get("results", []):
                pid = pg["id"]
                fid = _plain((pg.get("properties") or {}).get(m.get("fid") or "", {})) if m.get("fid") else ""
                loc = by_n.get(pid) or by_id.get(fid)
                gone = pg.get("in_trash") or pg.get("archived")
                redt = _t(pg.get("last_edited_time"))
                if gone:
                    if loc and not loc.get("_deleted"):
                        items = [x for x in items if x is not loc]
                        pulled += 1
                    continue
                if loc and loc.get("_deleted"):
                    continue
                if loc:
                    if redt <= _t(loc.get("notion_edited") or 0) + 0.5:
                        continue
                    local_dirty = (loc.get("updated") or 0) > (loc.get("synced") or 0)
                    if local_dirty and (loc.get("updated") or 0) / 1000 > redt:
                        continue   # 둘 다 바뀌면 나중에 바뀐 쪽이 이김 (여기선 앱 쪽)
                    new = from_page(pg, m, loc)
                    new.update(notion_id=pid, notion_edited=pg.get("last_edited_time"), updated=ms())
                    new["synced"] = new["updated"]
                    items = [new if x is loc else x for x in items]
                    pulled += 1
                else:
                    new = from_page(pg, m, {"id": uuid.uuid4().hex[:12], "created": ms(), "by": "notion", "tid": tid_default, "kind": "etc", "nodes": []})
                    new.update(notion_id=pid, notion_edited=pg.get("last_edited_time"), updated=ms())
                    new["synced"] = new["updated"]
                    items.append(new)
                    pulled += 1
            if not res.get("has_more"):
                break
            cursor = res.get("next_cursor")
        col_save("cal", items)
        # ---- 앱 → 노션
        items = col_all("cal")
        keep = []
        for it in items:
            if it.get("_deleted"):
                if it.get("notion_id"):
                    try:
                        await nreq("PATCH", f"/v1/pages/{it['notion_id']}", c["token"], {"in_trash": True})
                    except HTTPException:
                        try:
                            await nreq("PATCH", f"/v1/pages/{it['notion_id']}", c["token"], {"archived": True})
                        except HTTPException as e:
                            if "404" not in str(e.detail):
                                keep.append(it)
                                continue
                    pushed += 1
                continue
            if it.get("auto"):
                keep.append(it)
                continue
            if not it.get("notion_id"):
                parent = {"type": "data_source_id", "data_source_id": dsid} if dsid else {"database_id": _nid(c["database_id"])}
                pg = await nreq("POST", "/v1/pages", c["token"], {"parent": parent, "properties": to_props(it, m, ptypes)})
                it.update(notion_id=pg["id"], notion_edited=pg.get("last_edited_time"), synced=it.get("updated") or ms())
                pushed += 1
            elif (it.get("updated") or 0) > (it.get("synced") or 0):
                pg = await nreq("PATCH", f"/v1/pages/{it['notion_id']}", c["token"], {"properties": to_props(it, m, ptypes)})
                it.update(notion_edited=pg.get("last_edited_time"), synced=it.get("updated"))
                pushed += 1
            keep.append(it)
        col_save("cal", keep)
        c = ncfg()
        c["last_pull"] = start_pull.isoformat().replace("+00:00", "Z")
        c["map"], c["ds"] = m, dsid
        A.jwrite(NOTION_FILE, c)
        NSTATE.update(last=A.now_iso(), err="", pulled=pulled, pushed=pushed)
        if pulled or pushed:
            cal_apply_maint()
            await A.broadcast({"type": "x", "col": "cal"})
        return {"ok": True, "pulled": pulled, "pushed": pushed}
    except HTTPException as e:
        NSTATE.update(last=A.now_iso(), err=str(e.detail))
        raise
    except Exception as e:
        NSTATE.update(last=A.now_iso(), err=str(e)[:300])
        raise HTTPException(502, f"노션 동기화 실패: {e}")
    finally:
        NSTATE["running"] = False


@router.post("/api/notion/sync")
async def notion_sync(req: Request):
    u = A.need(req, "operator")
    r = await notion_sync_once()
    A.audit(u, "노션 동기화", f"가져옴 {r.get('pulled', 0)} · 보냄 {r.get('pushed', 0)}")
    return r


async def notion_loop() -> None:
    last = 0.0
    while True:
        await asyncio.sleep(20)
        try:
            c = ncfg()
            if c.get("enabled") and c.get("token") and c.get("database_id") and time.time() - last >= int(c.get("interval") or 2) * 60:
                last = time.time()
                await notion_sync_once()
        except Exception as e:
            print("notion sync", getattr(e, "detail", e))


async def cal_loop() -> None:
    while True:
        await asyncio.sleep(60)
        try:
            cal_apply_maint()
        except Exception as e:
            print("cal loop", e)


# ================================================================ SSH 대화형 실행 (변경 · 일괄 명령 · 탐색 · 버전)
def fam(n: dict) -> str:
    o = (n.get("os") or "").lower()
    v = (n.get("vendor") or "").lower()
    if "junos" in o or "juniper" in v:
        return "junos"
    if "nx-os" in o:
        return "nxos"
    if "eos" == o or "arista" in v:
        return "eos"
    if "vrp" in o or "huawei" in v:
        return "vrp"
    if "comware" in o or "h3c" in v:
        return "comware"
    if "fortios" in o or "fortinet" in v:
        return "fortios"
    if "pan-os" in o or "palo" in v:
        return "panos"
    if "alteon" in o:
        return "alteon"
    if any(x in o for x in ("ubuntu", "linux", "esxi")):
        return "linux"
    return "ios"


PAGER = {"ios": ["terminal length 0"], "nxos": ["terminal length 0"], "eos": ["terminal length 0"], "junos": ["set cli screen-length 0"],
         "vrp": ["screen-length 0 temporary"], "comware": ["screen-length disable"], "panos": ["set cli pager off"], "fortios": [], "alteon": ["lines 0"], "linux": []}
CFG_WRAP = {"ios": (["configure terminal"], ["end", "write memory"]), "eos": (["configure terminal"], ["end", "write memory"]),
            "nxos": (["configure terminal"], ["end", "copy running-config startup-config"]), "junos": (["configure"], ["commit and-quit"]),
            "vrp": (["system-view"], ["return", "save", "y"]), "comware": (["system-view"], ["return", "save force"]),
            "panos": (["configure"], ["commit", "exit"]), "fortios": ([], []), "alteon": ([], ["apply", "save", "y"]), "linux": ([], [])}
ERR_RE = re.compile(r"^\s*(% ?Invalid|% ?Incomplete|% ?Ambiguous|% ?Unknown|Error:|error:|syntax error|Command fail|Invalid command|Unrecognized command)", re.M)


ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")


def prompt_stem(txt: str) -> str:
    """프롬프트에서 장비 이름 부분만: 'SW1#' · '<SW1>' · 'user@fw1>' → SW1 · user@fw1. 못 찾으면 빈 글자"""
    l = ANSI.sub("", txt[-300:]).replace("\r", "").split("\n")[-1].strip()
    m = re.match(r"^[<\[]?([\w.\-@/~:]{1,80}?)(?:\s?\([^)]{0,40}\))?\s?[#>$%\]]$", l)
    return m[1].lstrip("~*") if m else ""


def at_prompt(txt: str, stem: str) -> bool:
    l = ANSI.sub("", txt[-300:]).replace("\r", "").split("\n")[-1].strip().lstrip("<[~*")
    return bool(stem) and l.startswith(stem) and l[-1:] in "#>$%]"


def asking(txt: str) -> bool:
    """장비가 되묻고 있는 모양 ([yes/no]: 등). 이때는 더 기다려도 소용없음"""
    return bool(re.search(r"[?:\])]\s*$", ANSI.sub("", txt[-120:])))


async def ssh_script(tid: str, n: dict, lines: list[str], per_line: float = 20.0) -> str:
    cred = A.stored_cred(tid, n["id"])
    if not cred.get("username"):
        raise HTTPException(400, f"{n['name']}: 접속 계정이 없습니다. [현장 도구 → 접속 계정]에서 등록하세요")
    m = n.get("mgmt") or {}
    host = m.get("host") or n.get("ip")
    if not host:
        raise HTTPException(400, f"{n['name']}: 관리 IP 가 없습니다")
    conn = await A.ssh_connect(host, int(m.get("port") or 22), cred["username"], cred.get("password"), cred, tid=tid, legacy=bool(m.get("legacy")))
    out = []
    async with conn:
        proc = await conn.create_process(term_type="vt100", term_size=(200, 50), encoding="utf-8", errors="replace")

        stem = ""

        async def drain(idle: float, cap: float, wait: bool = False) -> str:
            """더 나올 것이 없을 때까지 읽음. wait: 느린 장비가 중간에 쉬어도 프롬프트가 돌아올 때까지 최대 12초 더 기다림"""
            nonlocal stem
            buf, end, quiet = "", time.time() + cap, 0.0
            while time.time() < end:
                try:
                    ch = await asyncio.wait_for(proc.stdout.read(4096), timeout=0.25 if wait and at_prompt(buf, stem) else idle)
                except asyncio.TimeoutError:
                    quiet += idle
                    if wait and stem and not at_prompt(buf, stem) and not asking(buf):
                        if quiet < 12:
                            continue
                        stem = ""                      # 이름이 바뀌었거나(hostname) 프롬프트 모양이 다름: 다음 줄부터 기다리지 않음
                    break
                if not ch:
                    break
                buf, quiet = buf + ch, 0.0
                if re.search(r"--\s*More\s*--|<--- More --->", buf[-40:]):
                    proc.stdin.write(" ")
            return buf
        head = await drain(1.2, 8)
        out.append(head)
        if cred.get("enable") and re.search(r"[\w.\-/()]+>\s*$", head[-80:]) and fam(n) in ("ios", "eos", "asa"):   # 사용자 모드면 enable (등록된 비밀번호가 있을 때만)
            proc.stdin.write("enable\n")
            if re.search(r"(?i)password", (await drain(0.8, 6))[-60:]):
                proc.stdin.write(cred["enable"] + "\n")
                out.append(await drain(0.8, 6))
        stem = prompt_stem("".join(out))
        for ln in lines:
            ln, ask = ln if isinstance(ln, tuple) else (ln, [])
            proc.stdin.write(ln + "\n")
            out.append(await drain(0.9, per_line, wait=not ask))
            for _ in range(5 if ask else 0):           # 장비가 되묻는 말에 정해 둔 답만 함. 답이 None 이면 취소하고 멈춤
                hit = next(((rx, a) for rx, a in ask if rx.search(out[-1][-300:])), None)
                if not hit:
                    break
                if hit[1] is None:
                    proc.stdin.write("\x03")
                    raise HTTPException(409, f"{n['name']}: 장비가 물은 말에 답하지 않고 멈췄습니다 — {out[-1].strip()[-160:]}")
                proc.stdin.write(hit[1] + "\n")
                out.append(await drain(0.9, per_line))
        try:
            proc.stdin.write("exit\n")
        except Exception:
            pass
        proc.close()
    txt = "".join(out).replace("\r\n", "\n").replace("\r", "")
    for k in ("password", "enable"):                   # 장비가 입력을 되돌려 보내도 결과에 비밀번호가 남지 않게
        if len(cred.get(k) or "") >= 4:
            txt = txt.replace(cred[k], "********")
    return ANSI.sub("", txt)


# ================================================================ 1. 변경 관리
def _chg_tx(cid: str, fn):
    items = col_all("chg")
    for i, x in enumerate(items):
        if x["id"] == cid:
            fn(x)
            x["updated"] = ms()
            items[i] = x
            col_save("chg", items)
            return x
    raise HTTPException(404, "not found")


def _clog(x: dict, u: str, what: str, **kw) -> None:
    x.setdefault("log", []).append({"t": A.now_iso(), "by": u, "what": what, **kw})


@router.post("/api/changes/{cid}/{action}")
async def chg_action(cid: str, action: str, req: Request):
    b = {}
    try:
        b = await A.jbody(req)
    except Exception:
        pass
    note = str(b.get("note") or "")[:500]
    own(col_get("chg", cid), A.need(req, "operator"))
    if action in ("submit", "cancel"):
        u = A.need(req, "operator")
        ok = {"submit": ("draft", "rejected", "approved"), "cancel": ("draft", "review", "approved", "rejected")}[action]

        def f(x):
            if x["status"] not in ok:
                raise HTTPException(409, f"지금 상태({x['status']})에서는 할 수 없습니다")
            if action == "submit" and not (x.get("nodes") and (x.get("cmds") or "").strip()):
                raise HTTPException(400, "대상 장비와 적용 명령을 넣어야 승인 요청할 수 있습니다")
            x["status"] = "review" if action == "submit" else "cancelled"
            _clog(x, u, "승인 요청" if action == "submit" else "취소", note=note)
        x = _chg_tx(cid, f)
        if action == "submit":
            await A.emit(x.get("tid", ""), "", "", "info", f"변경 승인 요청: {x.get('title')} ({u})", "변경 관리", key="chg")
    elif action in ("approve", "reject"):
        u = A.need(req, "admin")
        dg = dangers(col_get("chg", cid).get("cmds") or "")
        if action == "approve" and dg and not b.get("danger_ok"):
            raise HTTPException(428, "되돌리기 어려운 명령이 있습니다. 내용을 확인하고 다시 승인하세요: " + " / ".join(f"{d['cmd']} ({d['why']})" for d in dg[:3]))

        def f(x):
            if x["status"] != "review":
                raise HTTPException(409, "승인 대기 상태가 아닙니다")
            x["status"] = "approved" if action == "approve" else "rejected"
            x["approver"] = u
            if action == "approve":
                x["approved_hash"], x["approved_at"] = chg_hash(x), A.now_iso()
                if x.get("by") == u:
                    _clog(x, u, "자가 승인 (요청자 = 승인자)")
            _clog(x, u, "승인" if action == "approve" else "반려", note=note)
        x = _chg_tx(cid, f)
        cal_apply_maint()
    elif action in ("run", "rollback"):
        u = A.need(req, "operator")
        x = col_get("chg", cid)
        if action == "run" and x["status"] != "approved":
            raise HTTPException(409, "승인된 변경만 실행할 수 있습니다")
        if action == "run" and not x.get("approved_hash"):
            raise HTTPException(409, "이전 버전에서 승인된 요청입니다. 보안 업데이트 후에는 다시 승인받아야 실행할 수 있습니다 (승인 요청 → 관리자 승인).")
        if action == "run" and x.get("approved_hash") != chg_hash(x):
            raise HTTPException(409, "승인 뒤에 대상 · 명령이 바뀌었습니다. 다시 승인받으세요.")
        if action == "rollback" and x["status"] not in ("done", "failed"):
            raise HTTPException(409, "실행한 변경만 롤백할 수 있습니다")
        if action == "run" and x.get("enforce_window") and x.get("win_start"):
            now = datetime.now().astimezone()
            s, e = parse_dt(x["win_start"]), parse_dt(x.get("win_end"))
            if s and now < s or e and now > e:
                raise HTTPException(409, "작업 시간 창 밖입니다")
        _chg_tx(cid, lambda y: (y.update(status="running"), _clog(y, u, "실행 시작" if action == "run" else "롤백 시작")))
        x = await chg_execute(x, u, action)
    else:
        raise HTTPException(404, "unknown action")
    A.audit(u, f"변경 {action}", x.get("title", cid))
    await A.broadcast({"type": "x", "col": "chg"})
    return x


# ---------------------------------------------------------------- 안전 적용: 내 접속이 끊기면 장비가 스스로 이전 설정으로 돌아감
RELOAD_ASK = [(re.compile(r"save\?\s*\[yes/no\]", re.I), None), (re.compile(r"\[confirm\]\s*$|proceed with reload", re.I), "")]


async def safe_arm(tid: str, n: dict, f: str, mins: int) -> str:
    """IOS: 저장하지 않은 채 N분 뒤 재시작을 예약 → 접속이 끊기면 재시작하며 저장된(이전) 설정으로 돌아감"""
    try:
        o = await ssh_script(tid, n, PAGER.get(f, []) + [(f"reload in {mins} reason FabricOps-safe-change", RELOAD_ASK), "show reload"])
    except HTTPException as e:
        if "Save" in str(e.detail) or "save" in str(e.detail):
            raise HTTPException(409, "저장하지 않은 설정이 있어 안전 적용을 시작하지 않았습니다. 자동으로 되돌리면 그 설정도 사라집니다. 장비에서 먼저 저장하세요")
        raise
    if not re.search(r"reload scheduled|scheduled (for|in)", o, re.I) or re.search(r"no reload is scheduled", o, re.I):
        raise HTTPException(409, "이 장비에서 재시작 예약(reload in)이 되지 않아 안전 적용을 시작하지 않았습니다")
    return f"{mins}분 뒤 재시작 예약 (적용이 확인되면 취소)"


async def safe_disarm(tid: str, n: dict, f: str) -> str:
    o = await ssh_script(tid, n, PAGER.get(f, []) + ["reload cancel", "show reload"])
    if not re.search(r"no reload is scheduled", o, re.I):
        raise HTTPException(502, "재시작 예약을 취소하지 못했습니다. 지금 바로 장비에서 'reload cancel' 을 실행하세요")
    return "재시작 예약 취소"


async def chg_execute(x: dict, u: str, action: str) -> dict:
    t = A.load_topo(x["tid"])
    nodes = [n for n in t["nodes"] if n["id"] in (x.get("nodes") or [])]
    lines = [l for l in (x.get("cmds" if action == "run" else "rollback") or "").splitlines() if l.strip()]
    verify = [l for l in (x.get("verify") or "").splitlines() if l.strip()]
    results = {}
    safe = _safe_min(x) if action == "run" and not x.get("raw") else 0
    armed = {i for r in x.get("runs", []) for i, v in (r.get("results") or {}).items() if v.get("armed")} if action == "rollback" else set()
    snap = {}
    import field as FT                                 # 작업 전후 비교 (불러오는 순서 때문에 여기서)

    async def shot(title: str) -> str:
        try:
            s = await FT.snapshot(x["tid"], [n["id"] for n in nodes], f"{x.get('title', '')[:80]} · {title}", u, chg=x["id"])
            return s["id"]
        except Exception as e:
            print("change snapshot", type(e).__name__, e)
            return ""
    if action == "run" and x.get("snap"):
        snap["a"] = await shot("작업 전")

    async def one(n):
        r = {"node": n["name"], "ok": True, "steps": []}

        def st(step, out, ok=True):
            r["steps"].append({"step": step, "out": out, "ok": ok})
        try:
            if action == "run":
                try:
                    bk = await A.do_backup(x["tid"], t, n, u)
                    r["steps"].append({"step": "사전 백업", "out": f"백업 {bk['name']}", "ok": True})
                    r["pre"] = bk["name"]
                except Exception as e:
                    r["steps"].append({"step": "사전 백업", "out": str(getattr(e, "detail", e)), "ok": False})
            f = fam(n)
            pre, post = CFG_WRAP.get(f, ([], []))
            if x.get("raw"):
                pre, post = [], []
            if safe:
                if (n.get("mgmt") or {}).get("proto") == "telnet" or f not in ("ios", "junos"):
                    raise HTTPException(400, "안전 적용은 SSH 로 접속하는 Cisco IOS · IOS-XE · Junos 장비에서만 됩니다")
                if f == "ios":
                    st("안전 장치", await safe_arm(x["tid"], n, f, safe))
                    r["armed"] = True
                    post = ["end"]                     # 확인되기 전에는 저장하지 않음 (저장하면 재시작해도 못 돌아감)
                else:
                    post = [f"commit confirmed {safe} and-quit"]
                    st("안전 장치", f"{safe}분 안에 확정하지 않으면 장비가 스스로 되돌림 (commit confirmed)")
            body = await ssh_script(x["tid"], n, PAGER.get(f, []) + pre + lines + post)
            bad = ERR_RE.findall(body)
            r["steps"].append({"step": "적용" if action == "run" else "롤백", "out": body[-6000:], "ok": not bad})
            if bad:
                r["ok"] = False
            if verify and action == "run":
                vb = await ssh_script(x["tid"], n, PAGER.get(f, []) + verify)
                vbad = ERR_RE.findall(vb)
                exp = (x.get("expect") or "").strip()
                try:
                    good = (not vbad) and (not exp or A.rx_search(exp, vb, re.M) is not None)
                except (TimeoutError, ValueError):
                    good = False
                    exp = exp + "  (정규식 시간 초과)"
                r["steps"].append({"step": "검증", "out": vb[-6000:], "ok": good})
                if not good:
                    r["ok"] = False
            if safe:                                   # 새로 접속해 봄으로써 관리 접속이 살아 있는지 확인한 뒤 확정
                if not r["ok"]:
                    st("안전 장치", f"문제가 있어 확정하지 않았습니다. 그대로 두면 최대 {safe}분 뒤 장비가 이전 설정으로 돌아갑니다. 바로 되돌리려면 [롤백 실행]을 누르세요", False)
                elif f == "ios":
                    st("안전 장치", await safe_disarm(x["tid"], n, f))
                    r["armed"] = False
                    st("저장", (await ssh_script(x["tid"], n, ["write memory"]))[-300:])
                else:
                    st("확정", (await ssh_script(x["tid"], n, PAGER.get(f, []) + ["configure", "commit and-quit"], 60))[-400:])
            elif n["id"] in armed and r["ok"]:         # 안전 적용 중에 롤백한 경우: 예약해 둔 재시작도 취소하고 저장
                st("안전 장치", await safe_disarm(x["tid"], n, f))
                st("저장", (await ssh_script(x["tid"], n, ["write memory"]))[-300:])
            try:
                bk2 = await A.do_backup(x["tid"], t, n, u)
                r["steps"].append({"step": "사후 백업", "out": f"백업 {bk2['name']} · +{bk2['add']} / −{bk2['rem']}줄", "ok": True})
            except Exception as e:
                r["steps"].append({"step": "사후 백업", "out": str(getattr(e, "detail", e)), "ok": False})
        except Exception as e:
            r["ok"] = False
            r["steps"].append({"step": "접속", "out": A.F.why(e), "ok": False})
            if safe and any(z["step"] == "안전 장치" and z["ok"] for z in r["steps"]):
                st("안전 장치", f"장비에 다시 접속하지 못했거나 확정하지 못했습니다. 최대 {safe}분 뒤 장비가 스스로 이전 설정으로 돌아가는지 지켜보세요", False)
        results[n["id"]] = r

    await asyncio.gather(*(one(n) for n in nodes))
    allok = all(r["ok"] for r in results.values()) and bool(results)
    if snap.get("a"):
        await asyncio.sleep(max(0, min(60, int(os.getenv("SNAP_WAIT", "15")))))      # 라우팅 · STP 가 다시 자리 잡을 시간
        snap["b"] = await shot("작업 후")
        if snap["b"]:
            try:
                snap["tot"] = FT.diff(FT._sread(x["tid"], snap["a"]), FT._sread(x["tid"], snap["b"]))["tot"]
            except Exception as e:
                print("change diff", type(e).__name__, e)

    def f(y):
        y.setdefault("runs", []).append({"t": A.now_iso(), "by": u, "action": action, "ok": allok, "results": results, **({"snap": snap} if snap.get("b") else {})})
        y["status"] = ("done" if allok else "failed") if action == "run" else ("rolledback" if allok else "failed")
        _clog(y, u, ("실행 " if action == "run" else "롤백 ") + ("성공" if allok else "실패"))
    x = _chg_tx(x["id"], f)
    await A.emit(x["tid"], t.get("name", ""), "", "info" if allok else "warn",
                 f"변경 {'실행' if action == 'run' else '롤백'} {'완료' if allok else '실패'}: {x.get('title')} ({len(results)}대)", "변경 관리", key="chg")
    cal_apply_maint()
    return x


# ================================================================ 2. 설정 표준 점검
IOSF = "IOS|IOS-XE|NX-OS|EOS|AOS-CX|RGOS|AlliedWare|OS6|ArubaOS|DASAN|SubGATE|TiFRONT|ASA|FTD|Meraki|SECUI"
DEFAULT_RULES = [
    ("텔넷 접속 금지", "crit", "must_not", r"^\s*transport input .*telnet|^\s*feature telnet|^\s*set system services telnet|^\s*set allowaccess .*telnet", ""),
    ("SSH 버전 2", "warn", "must", r"^ip ssh version 2|^ssh version 2|^\s*set system services ssh protocol-version v2|^feature ssh|^management ssh", IOSF),   # ASA 는 'ssh version 2'
    ("비밀번호 암호화 저장", "warn", "must", r"^service password-encryption|^\s*password encryption aes", "IOS|IOS-XE"),
    ("NTP 서버 지정", "warn", "must", r"^\s*ntp server|^\s*set system ntp server|^\s*ntp(-service)? unicast-server|^\s*set server \S+$|^\s*sntp server", ""),
    ("로그 서버(syslog) 지정", "warn", "must", r"^\s*logging (host|server|\d+\.\d+)|^\s*set system syslog host|^\s*info-center loghost|^\s*config log syslogd setting", ""),
    ("AAA 사용", "warn", "must", r"^aaa new-model|^aaa authentication|^\s*set system authentication-order", IOSF + "|Junos"),
    ("기본 SNMP 커뮤니티 금지", "crit", "must_not", r"snmp-server community (public|private)\b|community (public|private)\b", ""),
    ("HTTP 관리 비활성", "warn", "must_not", r"^ip http server$", "IOS|IOS-XE"),
    ("로그인 배너", "info", "must", r"^banner (login|motd)|^\s*set system login message|^\s*header login", ""),
    ("콘솔 · VTY 세션 시간 제한", "info", "must", r"^\s*exec-timeout [1-9]|^\s*set system login idle-timeout|^\s*idle-timeout [1-9]|^\s*set admintimeout", ""),
]


def rules() -> list:
    rs = col_all("rule")
    if not rs and not (DATA / "x_rules.json").exists():
        rs = [{"id": uuid.uuid4().hex[:12], "name": n, "sev": s, "type": t, "pattern": p, "os": o, "enabled": True, "created": ms(), "updated": ms(), "by": "system"}
              for n, s, t, p, o in DEFAULT_RULES]
        col_save("rule", rs)
    return rs


def latest_bk(tid: str, nid: str) -> tuple[str, str] | None:
    d = A.bk_dir(tid, nid)
    fs = sorted(d.glob("*.txt"))
    if not fs:
        return None
    return fs[-1].stem, A.bk_read(fs[-1])


@router.get("/api/compliance/{tid}")
async def compliance(tid: str, req: Request):
    A.need(req)
    t = A.load_topo(tid)
    rs = [r for r in rules() if r.get("enabled", True)]
    out = []
    for n in t["nodes"]:
        if not A.managed(n):
            continue
        bk = latest_bk(tid, n["id"])
        row = {"id": n["id"], "name": n["name"], "os": n.get("os", ""), "vendor": n.get("vendor", ""), "backup": bk[0] if bk else "", "results": []}
        if bk:
            for r in rs:
                try:
                    if r.get("os") and not A.rx_search(r["os"], n.get("os", "") or "", re.I):
                        continue
                    m = A.rx_search(r["pattern"], bk[1], re.M | re.I)
                except (TimeoutError, ValueError, Exception):
                    row["results"].append({"rule": r["id"], "name": r["name"], "sev": r["sev"], "ok": False, "line": "정규식 오류 또는 시간 초과 — 규칙을 고치세요"})
                    continue
                ok = bool(m) if r["type"] == "must" else not m
                line = ""
                if m:
                    s = bk[1].rfind("\n", 0, m.start()) + 1
                    e = bk[1].find("\n", m.end())
                    line = bk[1][s:e if e > 0 else None].strip()[:200]
                row["results"].append({"rule": r["id"], "name": r["name"], "sev": r["sev"], "ok": ok, "line": line})
        tot = len(row["results"])
        row["score"] = round(100 * sum(x["ok"] for x in row["results"]) / tot) if tot else None
        out.append(row)
    return {"rules": rs, "nodes": out}


# ================================================================ 3. OS 버전 · 수명 주기 · 취약점(NVD)
VER_FILE = DATA / "versions.json"
VER_CMD = {"ios": "show version", "nxos": "show version", "eos": "show version", "junos": "show version", "vrp": "display version",
           "comware": "display version", "fortios": "get system status", "panos": "show system info", "alteon": "/info/sys/general", "linux": "uname -a; cat /etc/os-release"}
VER_RX = [r"Adaptive Security Appliance Software Version (\S+)", r"Cisco IOS XE Software, Version ([\w.()]+)", r"Cisco IOS Software.*Version ([\w.()]+)", r"NXOS: version ([\w.()]+)", r"system:\s+version ([\w.()]+)",
          r"Software image version:\s*([\w.\-]+)", r"Junos: ([\w.\-]+)", r"JUNOS [^\n\[]*\[([\w.\-]+)\]", r"VRP \(R\) software, Version ([\w.() ]+)",
          r"Comware Software, Version ([\w.,() ]+)", r"Version: \S+ v([\d.]+),build(\d+)", r"sw-version: ([\w.\-]+)", r"Software Version ([\w.]+)",
          r"^version ([\w.()]+)", r"Version ([\d][\w.()\-]+)", r"PRETTY_NAME=\"([^\"]+)\""]
CPE = {"IOS-XE": "cisco:ios_xe", "IOS": "cisco:ios", "NX-OS": "cisco:nx-os", "ASA": "cisco:adaptive_security_appliance_software",
       "FTD": "cisco:firepower_threat_defense", "Junos": "juniper:junos", "EOS": "arista:eos", "FortiOS": "fortinet:fortios",
       "PAN-OS": "paloaltonetworks:pan-os", "FortiSwitchOS": "fortinet:fortiswitch", "TMOS": "f5:big-ip_local_traffic_manager"}


def parse_ver(txt: str) -> str:
    for rx in VER_RX:
        m = re.search(rx, txt, re.M)
        if m:
            v = m.group(1).strip()
            if len(m.groups()) > 1 and m.group(2):
                v = f"{v} build{m.group(2)}"
            return v
    return ""


@router.get("/api/versions/{tid}")
async def versions(tid: str, req: Request):
    A.need(req)
    t = A.load_topo(tid)
    db = A.jread(VER_FILE, {}).get(tid, {})
    lcs = col_all("lc")
    out = []
    for n in t["nodes"]:
        if not A.managed(n):
            continue
        v = db.get(n["id"]) or {}
        if not v.get("ver"):
            bk = latest_bk(tid, n["id"])
            if bk:
                pv = parse_ver(bk[1])
                if pv:
                    v = {"ver": pv, "src": "백업", "t": bk[0]}
        lc = next((x for x in lcs if (not x.get("vendor") or x["vendor"].lower() in (n.get("vendor") or "").lower())
                   and x.get("model") and _rx_safe(x["model"], n.get("model") or "")), None)
        out.append({"id": n["id"], "name": n["name"], "vendor": n.get("vendor", ""), "model": n.get("model", ""), "os": n.get("os", ""),
                    **v, "cpe": cpe_of(n), "lc": lc})
    return out


def _rx_safe(p: str, s: str) -> bool:
    try:
        return bool(A.rx_search(p, s, re.I))
    except Exception:
        return False


def cpe_of(n) -> str:
    os_ = (n.get("os") or "").lower().replace("_", "-").replace(" ", "")
    low = {k.lower().replace(" ", ""): v for k, v in CPE.items()}
    if os_ in low:
        return low[os_]
    v = (n.get("vendor") or "").lower()
    alias = {"ios": "ios", "iosxe": "ios-xe", "nxos": "nx-os", "junos": "junos", "eos": "eos", "fortios": "fortios", "panos": "pan-os", "pan-os": "pan-os", "asa": "asa", "vrp": "vrp"}
    k = alias.get(os_.replace("-", ""))
    if k and k in low:
        return low[k]
    if "cisco" in v and os_ in ("", "ios"):
        return low.get("ios", "")
    return ""


@router.post("/api/versions/{tid}/collect")
async def collect_versions(tid: str, req: Request):
    u = A.need(req, "operator")
    A.rate(u, "versions", 5)
    t = A.load_topo(tid)
    db = A.jread(VER_FILE, {})
    cur = db.setdefault(tid, {})
    sem = asyncio.Semaphore(8)
    res = {"ok": 0, "fail": []}

    async def one(n):
        async with sem:
            try:
                f = fam(n)
                txt = await ssh_script(tid, n, PAGER.get(f, []) + [VER_CMD.get(f, "show version")])
                v = parse_ver(txt)
                if not v:
                    raise ValueError("버전 문자열을 찾지 못했습니다")
                cur[n["id"]] = {"ver": v, "src": "장비", "t": A.now_iso()}
                res["ok"] += 1
            except Exception as e:
                res["fail"].append({"name": n["name"], "error": A.F.why(e)[:160]})
    await asyncio.gather(*(one(n) for n in t["nodes"] if A.managed(n) and A.stored_cred(tid, n["id"]).get("username")))
    A.jwrite(VER_FILE, db)
    A.audit(u, "OS 버전 수집", f"성공 {res['ok']} · 실패 {len(res['fail'])}")
    return res


CVE_FILE = DATA / "cve_cache.json"
NVD_API = os.getenv("NVD_API", "https://services.nvd.nist.gov/rest/json/cves/2.0")


@router.get("/api/cve")
async def cve(req: Request, cpe: str, ver: str):
    A.rate(A.need(req), "cve", 30)
    if not ver.strip() or len(ver) > 60 or len(cpe) > 120:
        raise HTTPException(400, "잘못된 CPE · 버전")
    ver = re.sub(r"[()]", ".", ver.split()[0]).strip(".").lower()
    key = f"{cpe}:{ver}"
    cache = A.jread(CVE_FILE, {})
    hit = cache.get(key)
    if hit and time.time() - hit["t"] < 86400:
        return hit["d"]
    vend, _, prod = cpe.partition(":")
    ok = set("abcdefghijklmnopqrstuvwxyz0123456789_-")
    if len(cpe) > 120 or len(ver) > 60 or not vend or not prod or not set(vend) <= ok or not set(prod) <= ok | {"."} \
            or not ver or not set(ver) <= ok | {"."}:
        raise HTTPException(400, "잘못된 CPE · 버전")
    q = {"virtualMatchString": f"cpe:2.3:o:{cpe}:{ver}", "resultsPerPage": 200}
    hdr = {"apiKey": os.getenv("NVD_API_KEY")} if os.getenv("NVD_API_KEY") else {}
    try:
        async with httpx.AsyncClient(timeout=40) as h:
            r = await h.get(NVD_API, params=q, headers=hdr)
            if r.status_code == 404 or (r.status_code == 200 and not r.json().get("vulnerabilities")):
                q["virtualMatchString"] = f"cpe:2.3:a:{cpe}:{ver}"
                r = await h.get(NVD_API, params=q, headers=hdr)
            r.raise_for_status()
            j = r.json()
    except Exception as e:
        raise HTTPException(502, f"NVD 조회 실패 (인터넷 연결 · 요청 제한 확인): {e}")
    out = []
    for v in j.get("vulnerabilities", []):
        c = v.get("cve", {})
        mt = c.get("metrics", {})
        sc, sev = None, ""
        for k in ("cvssMetricV40", "cvssMetricV31", "cvssMetricV30", "cvssMetricV2"):
            if mt.get(k):
                d = mt[k][0].get("cvssData", {})
                sc, sev = d.get("baseScore"), d.get("baseSeverity") or mt[k][0].get("baseSeverity", "")
                break
        desc = next((d["value"] for d in c.get("descriptions", []) if d.get("lang") == "en"), "")
        out.append({"id": c.get("id"), "score": sc, "sev": sev, "published": (c.get("published") or "")[:10], "desc": desc[:400],
                    "kev": bool(c.get("cisaExploitAdd"))})
    out.sort(key=lambda x: -(x["score"] or 0))
    d = {"cpe": f"{cpe}:{ver}", "total": len(out), "items": out}
    cache[key] = {"t": time.time(), "d": d}
    A.jwrite(CVE_FILE, cache)
    return d


# ================================================================ 4. IPAM
IFIP_RX = [(re.compile(r"^interface (\S+)"), None),
           (re.compile(r"^\s+ip(?:v4)? address (\d+\.\d+\.\d+\.\d+)[ /](\d+\.\d+\.\d+\.\d+|\d+)"), "ip")]


def cfg_ips(txt: str) -> list[tuple[str, str, int]]:
    out, cur = [], ""
    for ln in txt.splitlines():
        m = re.match(r"^interface (\S+)", ln)
        if m:
            cur = m.group(1)
            continue
        m = re.match(r"^\s+ip(?:v4)? address (\d+\.\d+\.\d+\.\d+)[ /](\d+\.\d+\.\d+\.\d+|\d+)", ln)
        if m and cur:
            mk = m.group(2)
            ln_ = int(mk) if mk.isdigit() else ipaddress.IPv4Network(f"0.0.0.0/{mk}").prefixlen
            out.append((cur, m.group(1), ln_))
        m = re.match(r"^set interfaces (\S+) unit (\d+) family inet address (\d+\.\d+\.\d+\.\d+)/(\d+)", ln)
        if m:
            out.append((f"{m.group(1)}.{m.group(2)}", m.group(3), int(m.group(4))))
        m = re.match(r"^\s+ip address (\d+\.\d+\.\d+\.\d+) (\d+\.\d+\.\d+\.\d+|\d+)$", ln)
        if m and not cur:
            pass
    return out


@router.get("/api/ipam/{tid}")
async def ipam(tid: str, req: Request):
    A.need(req)
    t = A.load_topo(tid)
    used = defaultdict(list)   # ip -> [{owner, src, node}]
    found_nets = set()
    for n in t["nodes"]:
        for ip in {(n.get("mgmt") or {}).get("host"), n.get("ip")}:
            if ip and re.fullmatch(r"\d+\.\d+\.\d+\.\d+", ip):
                used[ip].append({"owner": n["name"], "src": "관리 IP", "node": n["id"]})
        bk = latest_bk(tid, n["id"]) if A.managed(n) else None
        if bk:
            for ifn, ip, ln in cfg_ips(bk[1]):
                if not any(x["node"] == n["id"] for x in used[ip]):
                    used[ip].append({"owner": f"{n['name']} {ifn}", "src": "설정", "node": n["id"]})
                try:
                    found_nets.add(str(ipaddress.IPv4Interface(f"{ip}/{ln}").network))
                except ValueError:
                    pass
    for r in col_all("ipr"):
        if r.get("tid") in ("", None, tid) and r.get("ip"):
            used[r["ip"]].append({"owner": r.get("owner") or r.get("title") or "예약", "src": "예약", "node": "", "res": r["id"], "note": r.get("note", "")})
    nets = []
    subs = [s for s in col_all("net") if s.get("tid") in ("", None, tid)]
    placed = set()
    for s in subs:
        try:
            net = ipaddress.IPv4Network(s["cidr"], strict=False)
        except (ValueError, KeyError):
            continue
        ips = []
        for ip, owners in used.items():
            try:
                if ipaddress.IPv4Address(ip) in net:
                    ips.append({"ip": ip, "owners": owners, "conflict": len({o["node"] or o["owner"] for o in owners}) > 1})
                    placed.add(ip)
            except ValueError:
                pass
        ips.sort(key=lambda x: ipaddress.IPv4Address(x["ip"]))
        total = max(1, net.num_addresses - (2 if net.prefixlen < 31 else 0))
        nets.append({**s, "total": total, "used": len(ips), "pct": round(100 * len(ips) / total, 1), "ips": ips,
                     "conflicts": sum(1 for x in ips if x["conflict"])})
    nets.sort(key=lambda x: ipaddress.IPv4Network(x["cidr"], strict=False))
    loose = [{"ip": ip, "owners": o, "conflict": len({x["node"] or x["owner"] for x in o}) > 1} for ip, o in used.items() if ip not in placed]
    loose.sort(key=lambda x: ipaddress.IPv4Address(x["ip"]))
    known = {str(ipaddress.IPv4Network(s["cidr"], strict=False)) for s in subs if s.get("cidr")}
    return {"subnets": nets, "unplaced": loose, "suggest": sorted(found_nets - known)}


# ================================================================ 5. 토폴로지 자동 탐색 (CDP · LLDP)
SHORT = [("TenGigabitEthernet", "Te"), ("GigabitEthernet", "Gi"), ("FastEthernet", "Fa"), ("TwentyFiveGigE", "Twe"), ("FortyGigabitEthernet", "Fo"),
         ("HundredGigE", "Hu"), ("Ethernet", "Eth"), ("Port-channel", "Po")]


def short_if(s: str) -> str:
    s = (s or "").strip()
    for a, b in SHORT:
        if s.startswith(a):
            return b + s[len(a):]
    return s


def parse_cdp(txt: str) -> list[dict]:
    out = []
    for blk in re.split(r"\n-{5,}\n|\n(?=Device ID:)", txt):
        m = re.search(r"Device ID:\s*(\S+)", blk)
        if not m:
            continue
        name = m.group(1).split("(")[0].split(".")[0]
        ip = re.search(r"IP(?:v4)? [Aa]ddress:\s*(\d+\.\d+\.\d+\.\d+)", blk)
        pf = re.search(r"Platform:\s*([^,\n]+)", blk)
        li = re.search(r"Interface:\s*([^,\n]+),\s*Port ID \(outgoing port\):\s*(\S+)", blk)
        if li:
            out.append({"name": name, "ip": ip.group(1) if ip else "", "platform": pf.group(1).strip() if pf else "", "local": short_if(li.group(1)), "remote": short_if(li.group(2)), "via": "CDP"})
    return out


def parse_lldp(txt: str) -> list[dict]:
    out = []
    for blk in re.split(r"\n-{5,}\n", txt):
        li = re.search(r"Local (?:Intf|Interface|Port id)\s*:\s*(\S+)", blk)
        sn = re.search(r"System Name\s*:\s*(\S+)", blk) or re.search(r"System name\s*:\s*(\S+)", blk)
        pi = re.search(r"Port id\s*:\s*(\S+)", blk, re.I)
        ip = re.search(r"(?:IP|Management address|IPv4)\s*:\s*(\d+\.\d+\.\d+\.\d+)", blk)
        sd = re.search(r"System Description\s*:\s*\n?\s*([^\n]+)", blk)
        if li and sn:
            out.append({"name": sn.group(1).split(".")[0], "ip": ip.group(1) if ip else "", "platform": sd.group(1).strip()[:60] if sd else "",
                        "local": short_if(li.group(1)), "remote": short_if(pi.group(1)) if pi else "", "via": "LLDP"})
    return out


def guess_type(platform: str) -> tuple[str, str]:
    p = platform.lower()
    if re.search(r"asa|firepower|fortigate|pa-\d|srx|firewall", p):
        return "firewall", ""
    if re.search(r"nexus|n\dk|n9k", p):
        return "nexus", "NX-OS"
    if re.search(r"ws-c|c9[23]\d{2}|catalyst|cbs|switch|s\d{4}|dcs-|7050|7280", p):
        return "l3switch" if re.search(r"9300|9400|9500|3850|3650|dcs|7050|7280", p) else "l2switch", "EOS" if "dcs" in p or "arista" in p else "IOS-XE"
    if re.search(r"air-|c91\d\d|ap\b|aironet", p):
        return "ap", "IOS-XE"
    if re.search(r"isr|asr|c8\d{3}|router|mx\d|cisco \d{4}", p):
        return "router", "IOS-XE"
    if re.search(r"linux|windows|vmware|server", p):
        return "server", ""
    return "l2switch", ""


@router.post("/api/discover/{tid}")
async def discover(tid: str, req: Request):
    u = A.need(req, "operator")
    A.rate(u, "discover", 5)
    t = A.load_topo(tid)
    b = {}
    try:
        b = await A.jbody(req)
    except Exception:
        pass
    seeds = [n for n in t["nodes"] if A.managed(n) and A.stored_cred(tid, n["id"]).get("username") and (not b.get("nodes") or n["id"] in b["nodes"])]
    by_name = {n["name"].lower(): n for n in t["nodes"]}
    by_ip = {}
    for n in t["nodes"]:
        for ip in {(n.get("mgmt") or {}).get("host"), n.get("ip")}:
            if ip:
                by_ip[ip] = n
    sem = asyncio.Semaphore(8)
    nb: dict = {}
    errs = []

    async def one(n):
        async with sem:
            f = fam(n)
            cmds = {"junos": ["show lldp neighbors detail"], "vrp": ["display lldp neighbor"], "comware": ["display lldp neighbor-information verbose"],
                    "eos": ["show lldp neighbors detail"], "nxos": ["show cdp neighbors detail", "show lldp neighbors detail"]}.get(f, ["show cdp neighbors detail", "show lldp neighbors detail"])
            try:
                txt = await ssh_script(tid, n, PAGER.get(f, []) + cmds)
                L = parse_cdp(txt) + parse_lldp(txt)
                seen = set()
                nb[n["id"]] = [x for x in L if (x["local"], x["name"].lower()) not in seen and not seen.add((x["local"], x["name"].lower()))]
            except Exception as e:
                errs.append({"name": n["name"], "error": A.F.why(e)[:160]})
    await asyncio.gather(*(one(n) for n in seeds))
    new_nodes: dict = {}
    links = []
    have = {(l["a"], l["b"]) for l in t.get("links", [])} | {(l["b"], l["a"]) for l in t.get("links", [])}
    for nid, L in nb.items():
        for x in L:
            peer = by_ip.get(x["ip"]) or by_name.get(x["name"].lower())
            pid = peer["id"] if peer else None
            if not peer:
                key = x["name"].lower()
                if key not in new_nodes:
                    ty, os_ = guess_type(x["platform"])
                    new_nodes[key] = {"name": x["name"], "ip": x["ip"], "platform": x["platform"], "type": ty, "os": os_, "via": x["via"]}
                pid = "new:" + key
            if (nid, pid) in have or any((l["a"] == pid and l["b"] == nid and l["b_if"] == x["local"]) for l in links):
                continue
            links.append({"a": nid, "b": pid, "a_if": x["local"], "b_if": x["remote"], "via": x["via"]})
            have.add((nid, pid))
            have.add((pid, nid))
    A.audit(u, "토폴로지 탐색", f"장비 {len(seeds)}대 조회 · 새 장비 {len(new_nodes)} · 새 링크 {len(links)}")
    return {"scanned": len(seeds), "errors": errs, "neighbors": nb, "new_nodes": list(new_nodes.values()), "new_links": links}


# ================================================================ 6. 일괄 명령
# 조회 명령만: 앞부분이 맞아도 셸 연결 기호 · 파일로 저장하는 파이프 · 설정 변경 하위 명령이 있으면 거부
SHOW_RX = re.compile(r"^(show|display|get|ping|traceroute|tracert|dir|more|uname|cat|ip (-br |-4 )?(a|addr|r|route)( show)?$|/i(nfo)?/|/s(tats)?/)", re.I)
SHOW_BAD = re.compile(r"[;&`$<>\n\r]|\|\|"
                      r"|\|\s*(save|redirect|tee|append|copy|write|out|exec|run|request)\b"
                      r"|\b(rm|del|delete|erase|format|reload|reboot|shutdown|kill|configure|conf\s+t|set|unset|commit|clear)\b", re.I)


def show_only(c: str) -> bool:
    c = c.strip()
    if not SHOW_RX.match(c) or SHOW_BAD.search(c):
        return False
    if re.match(r"^ip\b", c, re.I) and re.search(r"\b(add|del|flush|change|replace|set)\b", c, re.I):
        return False
    return True


@router.post("/api/bulk")
async def bulk(req: Request):
    b = await A.jbody(req)
    cfg = bool(b.get("config"))
    u = A.need(req, "admin" if cfg else "operator")
    A.rate(u, "bulk", 10)
    tid = str(b.get("tid") or "")
    t = A.load_topo(tid)
    cmds = [c.strip() for c in str(b.get("cmds") or "").splitlines() if c.strip()][:50]
    if not cmds:
        raise HTTPException(400, "명령을 입력하세요")
    if not cfg:
        bad = [c for c in cmds if not show_only(c)]
        if bad:
            raise HTTPException(400, f"조회 명령만 실행할 수 있습니다 (설정 명령은 관리자가 '설정 명령 허용'을 켜야 함): {bad[0]}")
    dg = dangers("\n".join(cmds)) if cfg else []
    if dg and not b.get("danger_ok"):
        raise HTTPException(428, "되돌리기 어려운 명령이 있습니다: " + " / ".join(f"{d['cmd']} ({d['why']})" for d in dg[:3]))
    nodes = [n for n in t["nodes"] if n["id"] in (b.get("nodes") or [])][:500]
    try:
        par = max(1, min(40, int(b.get("parallel") or 10)))
    except (TypeError, ValueError):
        par = 10
    sem = asyncio.Semaphore(par)
    res = []

    async def one(n):
        async with sem:
            t0 = time.time()
            try:
                f = fam(n)
                pre, post = CFG_WRAP.get(f, ([], [])) if cfg else ([], [])
                out = await ssh_script(tid, n, PAGER.get(f, []) + pre + cmds + post)
                res.append({"id": n["id"], "name": n["name"], "ok": not ERR_RE.search(out), "out": out[-20000:], "sec": round(time.time() - t0, 1)})
            except Exception as e:
                res.append({"id": n["id"], "name": n["name"], "ok": False, "out": A.F.why(e), "sec": round(time.time() - t0, 1)})
    await asyncio.gather(*(one(n) for n in nodes))
    A.audit(u, "일괄 명령" + (" (설정)" if cfg else ""), f"{len(nodes)}대 · {cmds[0]}{' 외' if len(cmds) > 1 else ''}")
    res.sort(key=lambda x: x["name"])
    return {"results": res}


# ================================================================ 7. 트래픽 (NetFlow v5/v9 · IPFIX · sFlow v5)
FLOW_PORT = int(os.getenv("FLOW_PORT", "2055"))
SFLOW_PORT = int(os.getenv("SFLOW_PORT", "6343"))
FLOWS: dict = defaultdict(lambda: deque(maxlen=120))   # exporter -> deque[(minute, Counter{(src,dst,proto,sport,dport): [bytes,pkts]})]
TPL: dict = {}
FSTAT = Counter()
PROTO = {1: "ICMP", 6: "TCP", 17: "UDP", 47: "GRE", 50: "ESP", 89: "OSPF", 132: "SCTP"}


FLOW_MAX_EXP = int(os.getenv("FLOW_MAX_EXPORTERS", "300"))
FLOW_MAX_KEYS = int(os.getenv("FLOW_MAX_KEYS", "50000"))     # 분당 · 장비당 대화 수 상한 (메모리 보호)
FLOW_KNOWN_ONLY = os.getenv("FLOW_KNOWN_ONLY", "false").lower() == "true"


def _add(exp: str, src: str, dst: str, proto: int, sp: int, dp: int, by: int, pk: int) -> None:
    mi = int(time.time() // 60)
    if exp not in FLOWS and len(FLOWS) >= FLOW_MAX_EXP:
        FSTAT["drop_exporter"] += 1
        return
    dq = FLOWS[exp]
    if not dq or dq[-1][0] != mi:
        dq.append((mi, defaultdict(lambda: [0, 0])))
    c = dq[-1][1]
    k = (src, dst, proto, sp, dp)
    if k not in c and len(c) >= FLOW_MAX_KEYS:
        k = ("기타", "기타", proto, 0, 0)   # 상한을 넘은 대화는 하나로 묶음
    c[k][0] += by
    c[k][1] += pk
    FSTAT["records"] += 1


def _int(b: bytes) -> int:
    return int.from_bytes(b, "big")


def _apply_tpl(exp: str, fields: list, rec: bytes, sampling: int = 1) -> None:
    v = {}
    o = 0
    for fid, ln in fields:
        if ln == 65535:   # IPFIX 가변 길이
            ln = rec[o]
            o += 1
            if ln == 255:
                ln = _int(rec[o:o + 2])
                o += 2
        v[fid] = rec[o:o + ln]
        o += ln
    if 8 not in v or 12 not in v:
        return
    _add(exp, socket.inet_ntoa(v[8]), socket.inet_ntoa(v[12]), _int(v.get(4, b"\0")), _int(v.get(7, b"\0\0")), _int(v.get(11, b"\0\0")),
         _int(v.get(1, b"\0")) * sampling, _int(v.get(2, b"\0")) * sampling)


def _rec_len(fields: list, data: bytes, o: int) -> int:
    n = 0
    for _, ln in fields:
        if ln == 65535:
            l2 = data[o + n]
            n += 1
            if l2 == 255:
                l2 = _int(data[o + n:o + n + 2])
                n += 2
            n += l2
        else:
            n += ln
    return n


def parse_flow(data: bytes, exp: str) -> None:
    ver = _int(data[:2])
    if ver == 5:
        cnt = _int(data[2:4])
        samp = _int(data[22:24]) & 0x3FFF or 1
        for i in range(cnt):
            r = data[24 + i * 48: 72 + i * 48]
            if len(r) < 48:
                break
            _add(exp, socket.inet_ntoa(r[0:4]), socket.inet_ntoa(r[4:8]), r[38], _int(r[32:34]), _int(r[34:36]), _int(r[20:24]) * samp, _int(r[16:20]) * samp)
        FSTAT["v5"] += 1
    elif ver in (9, 10):
        o = 20 if ver == 9 else 16
        dom = _int(data[16:20]) if ver == 9 else _int(data[12:16])
        while o + 4 <= len(data):
            sid, ln = _int(data[o:o + 2]), _int(data[o + 2:o + 4])
            if ln < 4:
                break
            body = data[o + 4:o + ln]
            if (ver == 9 and sid == 0) or (ver == 10 and sid == 2):
                p = 0
                while p + 4 <= len(body):
                    tid_, fc = _int(body[p:p + 2]), _int(body[p + 2:p + 4])
                    p += 4
                    fields = []
                    for _ in range(fc):
                        fid, fl = _int(body[p:p + 2]), _int(body[p + 2:p + 4])
                        p += 4
                        if ver == 10 and fid & 0x8000:
                            fid &= 0x7FFF
                            p += 4
                            fid = -fid   # 벤더 전용 필드는 무시
                        fields.append((fid, fl))
                    if len(TPL) < 5000 or (exp, dom, tid_) in TPL:
                        TPL[(exp, dom, tid_)] = fields
            elif sid >= 256:
                fields = TPL.get((exp, dom, sid))
                if fields:
                    p = 0
                    while p < len(body):
                        rl = _rec_len(fields, body, p)
                        if rl == 0 or p + rl > len(body):
                            break
                        _apply_tpl(exp, fields, body[p:p + rl])
                        p += rl
                else:
                    FSTAT["no_template"] += 1
            o += ln
        FSTAT["v9" if ver == 9 else "ipfix"] += 1


def _eth_ip(h: bytes) -> tuple | None:
    if len(h) < 14:
        return None
    et, o = _int(h[12:14]), 14
    while et in (0x8100, 0x88A8) and len(h) >= o + 4:
        et, o = _int(h[o + 2:o + 4]), o + 4
    if et != 0x0800 or len(h) < o + 20:
        return None
    ihl = (h[o] & 0xF) * 4
    pr = h[o + 9]
    src, dst = socket.inet_ntoa(h[o + 12:o + 16]), socket.inet_ntoa(h[o + 16:o + 20])
    sp = dp = 0
    if pr in (6, 17) and len(h) >= o + ihl + 4:
        sp, dp = _int(h[o + ihl:o + ihl + 2]), _int(h[o + ihl + 2:o + ihl + 4])
    return src, dst, pr, sp, dp


def parse_sflow(data: bytes, peer: str) -> None:
    if _int(data[0:4]) != 5:
        return
    at = _int(data[4:8])
    o = 8
    agent = socket.inet_ntoa(data[o:o + 4]) if at == 1 else peer
    o += 4 if at == 1 else 16
    o += 12
    ns = _int(data[o:o + 4])
    o += 4
    for _ in range(ns):
        fmt_, ln = _int(data[o:o + 4]), _int(data[o + 4:o + 8])
        s = data[o + 8:o + 8 + ln]
        o += 8 + ln
        f = fmt_ & 0xFFF
        if f not in (1, 3):
            continue
        p = 4 + (8 if f == 3 else 4)
        rate = _int(s[p:p + 4]) or 1
        p += 12 + (16 if f == 3 else 8)
        nr = _int(s[p:p + 4])
        p += 4
        for _ in range(nr):
            rf, rl = _int(s[p:p + 4]), _int(s[p + 4:p + 8])
            r = s[p + 8:p + 8 + rl]
            p += 8 + rl
            if rf & 0xFFF == 1 and _int(r[0:4]) == 1:
                flen, hl = _int(r[4:8]), _int(r[12:16])
                x = _eth_ip(r[16:16 + hl])
                if x:
                    _add(agent, *x, flen * rate, rate)
    FSTAT["sflow"] += 1


class FlowProto(asyncio.DatagramProtocol):
    def __init__(self, kind: str):
        self.kind = kind

    def datagram_received(self, data, addr):
        if FLOW_KNOWN_ONLY and addr[0] not in A.host_index():
            FSTAT["drop_unknown"] += 1
            return
        try:
            if self.kind == "sflow":
                parse_sflow(data, addr[0])
            else:
                parse_flow(data, addr[0])
        except Exception:
            FSTAT["errors"] += 1


async def flow_start() -> None:
    loop = asyncio.get_running_loop()
    for port, kind in ((FLOW_PORT, "netflow"), (SFLOW_PORT, "sflow")):
        if port:
            try:
                await loop.create_datagram_endpoint(lambda k=kind: FlowProto(k), local_addr=("0.0.0.0", port))
                print(f"{kind}: udp/{port} 수신 중")
            except OSError as e:
                print(f"{kind} 수신 실패", e)
    await asyncio.Future()


@router.get("/api/flows/top")
async def flows_top(req: Request, minutes: int = 15, by: str = "pair", exporter: str = "", limit: int = 20):
    A.need(req)
    since = int(time.time() // 60) - max(1, min(120, minutes)) + 1
    agg: dict = defaultdict(lambda: [0, 0])
    tot = [0, 0]
    series = defaultdict(int)
    hi = A.host_index()
    exps = []
    for exp, dq in FLOWS.items():
        if exporter and exp != exporter:
            continue
        for mi, c in dq:
            if mi < since:
                continue
            for (s, d, p, sp, dp), (bb, pp) in c.items():
                k = {"src": (s,), "dst": (d,), "pair": (s, d), "port": (PROTO.get(p, str(p)), min(sp, dp) if sp and dp else sp or dp),
                     "proto": (PROTO.get(p, str(p)),), "flow": (s, d, PROTO.get(p, str(p)), dp)}.get(by, (s, d))
                agg[k][0] += bb
                agg[k][1] += pp
                tot[0] += bb
                tot[1] += pp
                series[mi] += bb
    for exp, dq in FLOWS.items():
        h = hi.get(exp)
        exps.append({"ip": exp, "name": h[3] if h else exp, "last": (dq[-1][0] * 60) if dq else 0})
    top = sorted(agg.items(), key=lambda kv: -kv[1][0])[:max(1, min(200, limit))]
    return {"by": by, "minutes": minutes, "total_bytes": tot[0], "total_pkts": tot[1],
            "top": [{"key": list(k), "bytes": v[0], "pkts": v[1], "pct": round(100 * v[0] / tot[0], 1) if tot[0] else 0} for k, v in top],
            "series": [{"t": mi * 60, "bytes": series.get(mi, 0)} for mi in range(since, int(time.time() // 60) + 1)],
            "exporters": exps, "stat": dict(FSTAT), "ports": {"netflow": FLOW_PORT, "sflow": SFLOW_PORT}}


# ================================================================ 8. 장애 보고서
@router.get("/api/incidents")
async def incidents(req: Request, tid: str = "", days: int = 7):
    A.need(req)
    since = datetime.now(timezone.utc) - timedelta(days=max(1, min(90, days)))
    notes = {x.get("ev"): x for x in col_all("inc")}
    evs = [e for e in A.F.visible(A.EVENTS) if (not tid or e["tid"] == tid) and datetime.fromisoformat(e["t"]) >= since]
    out = []
    for e in evs:
        if e["sev"] != "crit" or e.get("cause") or e.get("key") in ("cfg", "chg"):
            continue
        st = datetime.fromisoformat(e["t"])
        en = datetime.fromisoformat(e["clearedAt"]) if e.get("clearedAt") else None
        rel = [x for x in evs if x is not e and x.get("node") and (x.get("cause") == e.get("name") or
               (x["node"] == e["node"] and x["sev"] == "ok" and datetime.fromisoformat(x["t"]) >= st and (not en or datetime.fromisoformat(x["t"]) <= en + timedelta(seconds=5))))]
        cfgs = [x for x in evs if x["node"] == e["node"] and x.get("key") == "cfg" and st - timedelta(hours=24) <= datetime.fromisoformat(x["t"]) <= st]
        chgs = [c for c in col_all("chg") if e["node"] in (c.get("nodes") or []) and any(
            st - timedelta(hours=24) <= datetime.fromisoformat(r["t"]) <= st for r in c.get("runs", []))]
        sl = [s for s in A.SYSLOG if s.get("node") == e["node"] and abs((datetime.fromisoformat(s["t"]) - st).total_seconds()) <= 600][-30:]
        tl = [{"t": e["t"], "kind": "장애", "text": e["msg"]}]
        for x in rel:
            tl.append({"t": x["t"], "kind": "복구" if x["sev"] == "ok" else "연쇄 영향", "text": f"{x.get('name')}: {x['msg']}"})
        if e.get("ackAt"):
            tl.append({"t": e["ackAt"], "kind": "확인", "text": f"{e.get('ackBy')} 확인"})
        for nt in e.get("notes", []):
            tl.append({"t": nt["t"], "kind": "메모", "text": f"{nt['by']}: {nt['text']}"})
        for x in cfgs:
            tl.append({"t": x["t"], "kind": "직전 설정 변경", "text": x["msg"]})
        for c in chgs:
            tl.append({"t": c["runs"][-1]["t"], "kind": "직전 변경 작업", "text": c.get("title", "")})
        for s in sl:
            tl.append({"t": s["t"], "kind": "syslog", "text": f"[{A.SLSEV[s['sev']]}] {s['msg'][:200]}"})
        tl.sort(key=lambda x: x["t"])
        dur = ((en or datetime.now(timezone.utc)) - st).total_seconds()
        n = notes.get(e["id"]) or {}
        out.append({"id": e["id"], "tid": e["tid"], "tname": e.get("tname", ""), "node": e["node"], "name": e.get("name"), "start": e["t"],
                    "end": e.get("clearedAt"), "open": not e.get("clearedAt"), "dur": int(dur), "msg": e["msg"],
                    "impacted": sorted({x.get("name") for x in rel if x.get("cause") == e.get("name")}), "ack": e.get("ackBy", ""),
                    "assignee": e.get("assignee", ""), "timeline": tl, "cause": n.get("cause", ""), "action": n.get("action", ""),
                    "prevent": n.get("prevent", ""), "note_id": n.get("id", "")})
    out.sort(key=lambda x: x["start"], reverse=True)
    return out


@router.put("/api/incidents/{eid}")
async def incident_note(eid: str, req: Request):
    u = A.need(req, "operator")
    if not re.match(r"^[A-Za-z0-9_.:-]{1,64}$", eid):
        raise HTTPException(400, "bad event id")
    if A.F.restricted() and not any(e["id"] == eid for e in A.F.visible(A.EVENTS)):
        raise HTTPException(404, "not found")
    b = await A.jbody(req)
    items = col_all("inc")
    it = next((x for x in items if x.get("ev") == eid), None) or {"id": uuid.uuid4().hex[:12], "ev": eid, "created": ms()}
    for k in ("cause", "action", "prevent"):
        if k in b:
            it[k] = str(b[k])[:4000]
    it.update(updated=ms(), by=u)
    col_put("inc", it)
    A.audit(u, "장애 보고서 작성", eid)
    return it


# ================================================================ 9. 협업: 알람 담당자 · 댓글
@router.post("/api/events/{eid}/assign")
async def ev_assign(eid: str, req: Request):
    u = A.need(req, "operator")
    who = str((await A.jbody(req)).get("user") or "")[:40]
    for e in A.F.visible(A.EVENTS):
        if e["id"] == eid:
            e["assignee"] = who
            e.setdefault("notes", []).append({"by": u, "t": A.now_iso(), "text": f"담당자 지정 → {who or '없음'}"})
            A.persist_events()
            await A.broadcast({"type": "ack", "ids": [], "notes": {eid: e["notes"]}, "assign": {eid: who}})
            for c in A.settings()["notify"].get("channels", []):
                if who and c.get("owner") == who and c.get("enabled") is not False:
                    try:
                        await A.send_one(c, f"[FabricOps] 👤 {u} 님이 알람 담당자로 지정했습니다\n{e.get('name')} · {e['msg'][:200]}")
                    except Exception as ex:
                        print("assign notify", ex)
            A.audit(u, "알람 담당자 지정", f"{e.get('name')} → {who}")
            return {"ok": True}
    raise HTTPException(404, "event not found")


# ================================================================ 시작 작업 등록
A.EXT_START.extend([notion_loop, cal_loop, flow_start])
A._sensitive_extra.add("notion.json")
