"""FabricOps · 자체 AI 엔진 — 외부 AI 없이, 그래픽카드 없이 CPU 만으로 동작
1) 로그 패턴 학습: syslog · 알람 문구를 패턴(템플릿)으로 묶음 (숫자 · IP · MAC · 인터페이스 번호를 가림)
2) 장애 사례 기억: 장애(심각 알람)마다 직전 징후 · 원인 메모 · 실행한 조치 · 결과를 사례로 저장
3) 유사 장애 검색: 새 장애가 나면 가장 비슷한 과거 사례와 효과 있었던 조치를 찾음 (TF-IDF 코사인 유사도)
4) 징후 학습 · 사전 경고: 장애 직전에 자주 나온 패턴을 세어 두고, 같은 징후가 보이면 장애 전에 경고
5) 플레이북: 관리자가 미리 승인한 조치만 자동 실행 (기본 꺼짐). 나머지는 변경 관리 '승인 대기'로 제안만
6) 학습 데이터 가져오기: 과거 syslog 파일을 넣어 징후 · 사례를 학습

모든 학습 결과는 data/brain/ 에만 저장됩니다 (밖으로 보내지 않음).
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import math
import re
import time
import uuid
from collections import Counter, defaultdict, deque
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Request

import app as A
import ext as E

router = APIRouter()
BDIR = A.DATA / "brain"
BDIR.mkdir(parents=True, exist_ok=True)
MODEL_FILE, CASES_FILE, PB_FILE, CFG_FILE, WARN_FILE = (BDIR / x for x in ("model.json", "cases.json", "playbooks.json", "config.json", "warnings.json"))
MAX_TPL, MAX_CASES = 20000, 5000
SKIP_KEYS = ("chg", "cfg", "sec", "brain")     # 변경 작업 · 설정 감지 · 보안 · 자체 AI 경고 알람은 '장애'로 보지 않음
DEFAULT_LABEL = (r"%(LINK-3-UPDOWN|LINEPROTO-5-UPDOWN)\b.*\bdown\b|%OSPF(V3)?-5-ADJCHG.*\bto DOWN\b|%BGP-5-ADJCHANGE.*\bDown\b"
                 r"|%DUAL-5-NBRCHANGE.*\bdown\b|%SYS-5-RESTART|%SYS-2-MALLOCFAIL|%PLATFORM.*(FAIL|CRASH)|%HSRP-5-STATECHANGE.*Active -> Speak|%STP.*LOOP")


def cfg() -> dict:
    d = {"enabled": True, "window_min": 30, "warn_threshold": 0.6, "min_support": 2, "auto_propose": True,
         "auto_fix": False, "synthetic_weight": 0.5, "fix_max_per_hour": 3, "fix_check_min": 10, "label_regex": DEFAULT_LABEL}
    c = A.jread(CFG_FILE, {})
    return {**d, **(c if isinstance(c, dict) else {})}


# ================================================================ 1. 로그 패턴 (템플릿)
MNEM = re.compile(r"%[A-Z0-9_]+(?:-[A-Z0-9_]+)*-\d-[A-Z0-9_]+")
MASKS = [
    (re.compile(r"\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}\b", re.I), "<IP6>"),
    (re.compile(r"\b\d{1,3}(?:\.\d{1,3}){3}(?:/\d{1,2})?\b"), "<IP>"),
    (re.compile(r"\b[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}\b|\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b", re.I), "<MAC>"),
    (re.compile(r"\b(?:GigabitEthernet|TenGigabitEthernet|FastEthernet|Ethernet|Port-channel|Loopback|Tunnel|Serial|Vlan|"
                r"Gi|Te|Fa|Eth|Et|Po|Vl|Lo|Tu|Se|mgmt|xe|ge|ae|port)[\-]?\d+(?:[/.:]\d+)*\b", re.I), "<IF>"),
    (re.compile(r"\b0x[0-9a-f]+\b", re.I), "<HEX>"),
    (re.compile(r"(?i)\b(user(?:name)?|by|from user)\s*[:=]?\s*\[?[\w.\-@]+\]?"), r"\1 <USER>"),
    (re.compile(r"\d+"), "<N>"),
]
LEAD = re.compile(r"^(?:<\d{1,3}>)?\s*(?:\d+:\s*)?\*?(?:[A-Z][a-z]{2}\s+\d{1,2}\s+[\d:.]+(?:\s+[A-Z]{2,5})?:\s*)?")


def template(msg: str) -> str:
    s = LEAD.sub("", str(msg or "")).strip()
    s = re.sub(r"^\[(syslog \w+|알람)\]\s*", "", s)
    m = MNEM.search(s)
    head = m.group(0) if m else ""
    if head:
        s = s.replace(head, "\x01", 1)
    for rx, rep in MASKS:
        s = rx.sub(rep, s)
    s = re.sub(r"\s+", " ", s).strip()[:240]
    return s.replace("\x01", head) if head else s


def tid_of(tpl: str) -> str:
    return hashlib.sha1(tpl.encode("utf-8"), usedforsecurity=False).hexdigest()[:10]


def tokens(dq, skip: str = "", combos: bool = True) -> list[str]:
    """창 안의 징후 묶음: 패턴 하나(id) · 같은 패턴이 3번 이상 반복(id#3) · 서로 다른 두 패턴이 함께(a+b). 묶음이 구체적일수록 헛경보가 적다"""
    cnt: dict[str, int] = {}
    order: list[str] = []
    for _, i in dq:
        if i == skip:
            continue
        if i not in cnt:
            order.append(i)
        cnt[i] = cnt.get(i, 0) + 1
    out = list(order)
    if combos:
        out += [i + "#3" for i in order if cnt[i] >= 3]
        top = sorted(order, key=lambda i: -cnt[i])[:6]
        for a in range(len(top)):
            for b in range(a + 1, len(top)):
                x, y = sorted((top[a], top[b]))
                out.append(x + "+" + y)
    return out


def is_combo(t: str) -> bool:
    return "#" in t or "+" in t


def tok_text(t: str) -> str:
    parts = [p for p in re.split(r"[+#]", t) if p and not p.isdigit()]
    out = " + ".join((M.tpl.get(p) or {}).get("t", p) for p in parts)
    return out + (" (반복)" if "#3" in t else "")


def words(s: str) -> list[str]:
    return [w for w in re.findall(r"[a-z][a-z0-9_]+|[가-힣]{2,}|<[a-z0-9]+>", s.lower()) if len(w) > 1]


# ================================================================ 2. 모델 상태 (패턴 통계 · 사례)
class Model:
    def __init__(self):
        m = A.jread(MODEL_FILE, {})
        self.tpl: dict = m.get("tpl", {}) if isinstance(m, dict) else {}          # id -> {t: 문구, n: 에피소드 수, hit: 장애로 이어진 수, first, last, src}
        self.combo: dict = m.get("combo", {}) if isinstance(m, dict) else {}       # 묶음 징후(반복 · 쌍) 통계
        self.active: dict = {}                                                       # (tid, node) -> 지금 창에 있는 묶음 (에피소드 셈용)
        self.imports: list = m.get("imports", []) if isinstance(m, dict) else []  # 가져온 파일 지문
        self.stats: dict = m.get("stats", {"signals": 0, "incidents": 0}) if isinstance(m, dict) else {"signals": 0, "incidents": 0}
        c = A.jread(CASES_FILE, [])
        self.cases: list = c if isinstance(c, list) else []
        p = A.jread(PB_FILE, [])
        self.pbs: list = p if isinstance(p, list) else []
        w = A.jread(WARN_FILE, [])
        self.warns: deque = deque(w if isinstance(w, list) else [], maxlen=300)
        self.buf: dict = defaultdict(deque)     # (tid, node) -> deque[(ts, tpl_id)]   최근 징후 (메모리)
        self.last: dict = {}                     # (tid, node, tpl_id) -> 마지막으로 본 시각 (에피소드 구분)
        self.warned: dict = {}                   # (tid, node) -> 마지막 경고 시각
        self.fixes: deque = deque()              # 자동 조치 실행 시각 (시간당 상한)
        self.fix_node: dict = {}
        self.dirty = False

    def save(self, force: bool = False):
        if not (self.dirty or force):
            return
        if len(self.tpl) > MAX_TPL:
            keep = sorted(self.tpl.items(), key=lambda kv: (kv[1].get("hit", 0) + kv[1].get("syn_hit", 0) > 0, kv[1].get("n", 0) > 1, kv[1].get("last", "")), reverse=True)[:MAX_TPL]
            self.tpl = dict(keep)
        if len(self.cases) > MAX_CASES:
            live = [c for c in self.cases if c.get("src") == "live"]
            imp = [c for c in self.cases if c.get("src") != "live"]
            self.cases = imp[-max(0, MAX_CASES - len(live)):] + live[-MAX_CASES:]
        if len(self.combo) > 60000:
            self.combo = dict(sorted(self.combo.items(), key=lambda kv: kv[1].get("hit", 0) + kv[1].get("syn_hit", 0), reverse=True)[:40000])
        A.jwrite(MODEL_FILE, {"tpl": self.tpl, "combo": self.combo, "imports": self.imports[-200:], "stats": self.stats})
        A.jwrite(CASES_FILE, self.cases)
        A.jwrite(PB_FILE, self.pbs)
        A.jwrite(WARN_FILE, list(self.warns))
        self.dirty = False


M = Model()


def _upd_tpl(tid_: str, tpl: str, ts_iso: str, src: str, field: str = "n"):
    x = M.tpl.get(tid_)
    if not x:
        x = M.tpl[tid_] = {"t": tpl, "n": 0, "hit": 0, "first": ts_iso, "last": ts_iso, "src": src}
    x[field] = x.get(field, 0) + 1
    x["last"] = ts_iso
    return x


def _syn_w() -> float:
    try:
        return max(0.0, min(1.0, float(cfg().get("synthetic_weight", 0.5))))
    except (TypeError, ValueError):
        return 0.5


def n_eff(x: dict) -> float:
    """실제 로그 횟수 + 합성 학습 데이터는 가중치를 곱해 셈"""
    return x.get("n", 0) + _syn_w() * x.get("syn_n", 0)


def hit_eff(x: dict) -> float:
    return x.get("hit", 0) + _syn_w() * x.get("syn_hit", 0)


def prob(x: dict) -> float:
    """이 징후가 나왔을 때 W분 안에 장애로 이어진 비율 (적은 표본은 낮게 보정)"""
    h = hit_eff(x)
    n = max(n_eff(x), h)
    return (h + 0.5) / (n + 1.5) if h > 0 else 0.0


# ================================================================ 3. 실시간 관찰 (syslog · 알람 → 징후 · 사례)
def _ts() -> float:
    return time.time()


def _trim(q: deque, now: float, w: float):
    while q and now - q[0][0] > w:
        q.popleft()


def signal(tid: str, nid: str, msg: str, src: str = "syslog") -> str | None:
    """장애 아닌 로그 · 경고 한 건. 에피소드(같은 장비에서 W분 안 반복은 1번) 단위로 셈"""
    if not (tid and nid) or not cfg().get("enabled"):
        return None
    tpl = template(msg)
    if not tpl:
        return None
    i = tid_of(tpl)
    now, w = _ts(), cfg()["window_min"] * 60
    k = (tid, nid, i)
    if now - M.last.get(k, 0) > w:
        _upd_tpl(i, tpl, A.now_iso(), src)
        M.stats["signals"] = M.stats.get("signals", 0) + 1
        M.dirty = True
    M.last[k] = now
    if len(M.last) > 50000:
        for kk in [kk for kk, v in M.last.items() if now - v > w][:25000]:
            M.last.pop(kk, None)
    q = M.buf[(tid, nid)]
    q.append((now, i))
    _trim(q, now, w)
    cur = {t for t in tokens(q) if is_combo(t)}
    for t in cur - M.active.get((tid, nid), set()):
        x = M.combo.setdefault(t, {"n": 0, "hit": 0})
        x["n"] = x.get("n", 0) + 1
        M.dirty = True
    M.active[(tid, nid)] = cur
    return i


def node_risk(tid: str, nid: str) -> dict:
    c = cfg()
    q = M.buf.get((tid, nid)) or deque()
    _trim(q, _ts(), c["window_min"] * 60)
    parts = []
    for t in tokens(q):
        x = M.combo.get(t) if is_combo(t) else M.tpl.get(t)
        if x and hit_eff(x) >= c["min_support"]:
            parts.append({"id": t, "tpl": tok_text(t) if is_combo(t) else x["t"], "p": round(prob(x), 3), "n": round(n_eff(x), 1), "hit": round(hit_eff(x), 1)})
    parts.sort(key=lambda p: -p["p"])
    return {"risk": parts[0]["p"] if parts else 0.0, "signs": parts[:5]}


async def check_warn(tid: str, nid: str):
    c = cfg()
    now = _ts()
    st = ((A.STATE.get(tid) or {}).get("nodes") or {}).get(nid, {})
    if st.get("state") == "down" or nid in A.maint_of(tid):
        return
    if now - M.warned.get((tid, nid), 0) < c["window_min"] * 60:
        return
    r = node_risk(tid, nid)
    if r["risk"] < c["warn_threshold"] or not r["signs"]:
        return
    M.warned[(tid, nid)] = now
    try:
        t = A.load_topo(tid)
    except HTTPException:
        return
    n = next((x for x in t["nodes"] if x["id"] == nid), {"name": nid})
    s = r["signs"][0]
    w = {"id": uuid.uuid4().hex[:10], "t": A.now_iso(), "tid": tid, "node": nid, "name": n["name"], "risk": r["risk"], "signs": r["signs"], "hit": None}
    M.warns.append(w)
    M.dirty = True
    await A.emit(tid, t.get("name", ""), nid, "warn",
                 f"[자체 AI] 장애 징후 {int(r['risk'] * 100)}% · '{s['tpl'][:90]}' (과거 {s['n']}번 중 {s['hit']}번 {c['window_min']}분 안에 장애)",
                 n["name"], key="brain")


def open_case(ev: dict) -> dict | None:
    c = cfg()
    if not c.get("enabled"):
        return None
    tid, nid = ev["tid"], ev["node"]
    now, w = _ts(), c["window_min"] * 60
    trig = tid_of(template(ev["msg"]))
    q = M.buf.get((tid, nid)) or deque()
    _trim(q, now, w)
    pre = []
    for ts, i in q:
        if i != trig and now - ts > 0.5 and i not in pre:
            pre.append(i)
    for i in pre:      # 징후 학습: 이 장애 직전에 나온 패턴들은 '장애로 이어짐' 1회
        if i in M.tpl:
            M.tpl[i]["hit"] = M.tpl[i].get("hit", 0) + 1
    for t in tokens([(ts, i) for ts, i in q if now - ts > 0.5], skip=trig):
        if is_combo(t):
            x = M.combo.setdefault(t, {"n": 0, "hit": 0})
            x["hit"] = x.get("hit", 0) + 1
            x["n"] = max(x.get("n", 0), x["hit"])
    for wr in M.warns:   # 이 장비에 낸 경고가 W분 안에 장애로 이어졌는지 = 적중
        if wr["tid"] == tid and wr["node"] == nid and wr.get("hit") is None and now - _epoch(wr["t"]) <= w:
            wr["hit"] = True
    try:
        n = next((x for x in A.load_topo(tid)["nodes"] if x["id"] == nid), {})
    except HTTPException:
        n = {}
    cs = {"id": ev["id"], "src": "live", "tid": tid, "tname": ev.get("tname", ""), "node": nid, "name": ev.get("name") or n.get("name", nid),
          "ntype": n.get("type", ""), "vendor": n.get("vendor", ""), "t": ev["t"], "end": None, "dur": None, "key": ev.get("key") or "node",
          "msg": ev["msg"][:400], "tpl": template(ev["msg"]), "pre": pre[:30], "cause": "", "action": "", "prevent": "", "actions": [],
          "similar": [], "useful": None}
    M.cases.append(cs)
    M.stats["incidents"] = M.stats.get("incidents", 0) + 1
    M.dirty = True
    return cs


def close_cases(ev: dict):
    key = ev.get("key") or "node"
    for cs in reversed(M.cases[-500:]):
        if cs.get("src") == "live" and cs["tid"] == ev["tid"] and cs["node"] == ev["node"] and not cs.get("end") and cs.get("key", "node") == key:
            cs["end"] = ev["t"]
            cs["dur"] = int(_epoch(ev["t"]) - _epoch(cs["t"]))
            M.dirty = True


def _epoch(iso: str) -> float:
    try:
        return datetime.fromisoformat(str(iso)).timestamp()
    except Exception:
        return 0.0


def on_syslog(rec: dict):
    try:
        if rec.get("tid") and rec.get("node"):
            signal(rec["tid"], rec["node"], rec.get("msg", ""), "syslog")
            asyncio.get_running_loop().create_task(check_warn(rec["tid"], rec["node"]))
    except Exception as e:
        print("brain syslog", e)


_prev_emit = A.emit


async def _emit_hook(tid, tname, nid, sev, msg, name="", **extra):
    ev = await _prev_emit(tid, tname, nid, sev, msg, name, **extra)
    try:
        k = extra.get("key")
        if not nid or k == "brain" or not cfg().get("enabled"):
            return ev
        if sev in ("warn", "info") and k not in ("chg",):
            signal(tid, nid, msg, "alarm")
            asyncio.create_task(check_warn(tid, nid))
        elif sev == "crit" and not ev.get("maint") and not ev.get("cause") and k not in SKIP_KEYS:
            cs = open_case(ev)
            if cs:
                asyncio.create_task(respond(cs, ev))
        elif sev == "ok":
            close_cases(ev)
    except Exception as e:
        print("brain emit", e)
    return ev


A.emit = _emit_hook
A.SYSLOG_HOOKS.append(on_syslog)


# ================================================================ 4. 학습: 사례에 원인 메모 · 실행한 조치 · 결과 붙이기
def learn() -> dict:
    notes = {x.get("ev"): x for x in E.col_all("inc")}
    chgs = [c for c in E.col_all("chg") if c.get("runs")]
    linked = 0
    for cs in M.cases:
        if cs.get("src") != "live":
            continue
        n = notes.get(cs["id"])
        if n:
            for k in ("cause", "action", "prevent"):
                if n.get(k) and not cs.get(k + "_own"):
                    cs[k] = n[k][:2000]
        st = _epoch(cs["t"])
        en = _epoch(cs["end"]) if cs.get("end") else None
        acts = []
        for c in chgs:
            if cs["node"] not in (c.get("nodes") or []) or c.get("tid") != cs["tid"]:
                continue
            for r in c["runs"]:
                rt = _epoch(r["t"])
                if r.get("action") != "run" or not (st - 5 <= rt <= (en or time.time()) + 600):
                    continue
                fixed = bool(en and rt <= en + 5 and en - rt <= 1800)   # 실행 뒤 30분 안에 복구됨
                acts.append({"change": c["id"], "title": c.get("title", ""), "cmds": c.get("cmds", ""), "rollback": c.get("rollback", ""),
                             "verify": c.get("verify", ""), "t": r["t"], "ok": r.get("ok"), "fixed": fixed, "auto": bool(c.get("brain_pb"))})
        if acts != cs.get("actions"):
            cs["actions"] = acts
            linked += 1
            M.dirty = True
    M.save()
    return {"cases": len(M.cases), "updated": linked}


# ================================================================ 5. 유사 장애 검색 (TF-IDF)
def doc(cs: dict) -> Counter:
    d = Counter()
    for w in words(cs.get("tpl") or template(cs.get("msg", ""))):
        d["w:" + w] += 1
    m = MNEM.search(cs.get("tpl") or "")
    if m:
        d["m:" + m.group(0)] += 3
    for i in cs.get("pre") or []:
        d["p:" + i] += 1
    if cs.get("ntype"):
        d["t:" + cs["ntype"]] += 1
    if cs.get("vendor"):
        d["v:" + cs["vendor"].lower()] += 1
    if cs.get("name"):
        d["n:" + cs["name"].lower()] += 2
    d["k:" + (cs.get("key") or "node")] += 1
    return d


def similar(q: dict, k: int = 5, exclude: str = "", tid: str = "") -> list[dict]:
    pool = [c for c in M.cases if c["id"] != exclude and (not tid or c.get("tid") in (tid, "") or c.get("src") != "live")]
    if not pool:
        return []
    docs = [doc(c) for c in pool]
    df = Counter()
    for d in docs:
        df.update(d.keys())
    N = len(docs)
    idf = {t: math.log((N + 1) / (f + 1)) + 1 for t, f in df.items()}

    qd = doc(q)
    kinds = {t.split(":", 1)[0] for t in qd if not t.startswith("k:")}   # 문구만 넣은 검색이면 문구끼리만 비교

    def vec(d):
        v = {t: (1 + math.log(c)) * idf.get(t, math.log(N + 1) + 1) for t, c in d.items() if t.split(":", 1)[0] in kinds}
        nn = math.sqrt(sum(x * x for x in v.values())) or 1
        return {t: x / nn for t, x in v.items()}
    qv = vec(qd)
    out = []
    for c, d in zip(pool, docs):
        dv = vec(d)
        s = sum(x * dv.get(t, 0) for t, x in qv.items())
        if s > 0.12:
            out.append((s, c))
    # 같은 유사도면 원인 메모 · 복구에 효과 있었던 조치가 있는 사례(배울 게 있는 사례)를 먼저, 그다음 최근 사례
    info = lambda c: (0.08 if any(a.get("fixed") for a in c.get("actions") or []) else 0) + (0.05 if c.get("cause") or c.get("action") else 0) - (0.1 if c.get("useful") is False else 0)
    out.sort(key=lambda x: (-(x[0] + info(x[1])), x[1].get("t", "")), reverse=False)
    return [{"score": round(min(1.0, s), 3), **brief(c)} for s, c in out[:k]]


def brief(c: dict) -> dict:
    fixed = [a for a in c.get("actions") or [] if a.get("fixed")]
    return {"id": c["id"], "src": c.get("src"), "t": c["t"], "name": c.get("name"), "msg": c.get("msg", "")[:200], "tpl": c.get("tpl", "")[:200],
            "dur": c.get("dur"), "cause": c.get("cause", ""), "action": c.get("action", ""), "prevent": c.get("prevent", ""),
            "pre": [M.tpl[i]["t"][:120] for i in (c.get("pre") or [])[:5] if i in M.tpl], "fixed_by": [{"title": a["title"], "cmds": a["cmds"], "auto": a.get("auto")} for a in fixed][:3],
            "useful": c.get("useful"), "node": c.get("node"), "tid": c.get("tid")}


# ================================================================ 6. 장애 대응: 기록 검색 → 알람에 메모 → 플레이북 / 조치 제안
def pb_match(pb: dict, cs: dict) -> bool:
    if not pb.get("enabled", True):
        return False
    try:
        if pb.get("tid") and pb["tid"] != cs["tid"]:
            return False
        if pb.get("match") and A.rx_search(pb["match"], cs.get("msg", "")) is None:
            return False
        if pb.get("nodes") and A.rx_search(pb["nodes"], cs.get("name", "")) is None:
            return False
    except (TimeoutError, ValueError):
        return False
    return True


def pb_hash(pb: dict) -> str:
    return hashlib.sha256(json.dumps([pb.get(k) for k in ("tid", "match", "nodes", "cmds", "rollback", "verify", "allow_syslog")], ensure_ascii=False).encode()).hexdigest()


def make_change(tid: str, by: str, title: str, desc: str, nodes: list, cmds: str, rollback: str, verify: str, risk: str = "medium") -> dict:
    import agent as G
    it = {"id": uuid.uuid4().hex[:12], "created": E.ms(), "updated": E.ms(), "by": by, "tid": tid, "title": title[:200], "desc": desc[:4000],
          "nodes": nodes, "cmds": cmds, "rollback": rollback, "verify": "\n".join(l for l in verify.splitlines() if l.strip() and not G.ro_reason(l))[:3000],
          "expect": "", "risk": risk if risk in ("low", "medium", "high") else "medium", "status": "review", "log": []}
    E._clog(it, by, "승인 요청 (자체 AI 에서 보냄)")
    E.check_item("chg", it)
    E.col_put("chg", it)
    return it


async def note_alarm(ev_id: str, text: str):
    for e in A.EVENTS:
        if e["id"] == ev_id:
            e.setdefault("notes", []).append({"by": "자체 AI", "t": A.now_iso(), "text": text[:1500]})
            A.persist_events()
            await A.broadcast({"type": "ack", "ids": [], "notes": {ev_id: e["notes"]}})
            return


async def respond(cs: dict, ev: dict):
    try:
        c = cfg()
        learn()
        sims = similar(cs, 20, exclude=cs["id"], tid=cs["tid"])
        cs["similar"] = [{"id": s["id"], "score": s["score"]} for s in sims[:5]]
        pbs = [p for p in M.pbs if pb_match(p, cs)]
        lines = []
        if sims:
            s = sims[0]
            lines.append(f"비슷한 과거 장애 {min(len(sims), 20)}건 · 가장 비슷한 사례({int(s['score'] * 100)}%): {s['name']} {s['t'][:16].replace('T', ' ')} '{s['msg'][:80]}'")
            if s.get("cause"):
                lines.append(f"그때 원인: {s['cause'][:200]}")
            if s.get("action"):
                lines.append(f"그때 조치: {s['action'][:200]}")
            if s.get("fixed_by"):
                lines.append(f"복구에 효과 있었던 변경: {s['fixed_by'][0]['title']}")
        if cs.get("pre"):
            lines.append("직전 징후: " + " / ".join(M.tpl[i]["t"][:70] for i in cs["pre"][:3] if i in M.tpl))
        done = False
        for pb in pbs:
            if pb.get("auto") and pb.get("approved_hash") == pb_hash(pb) and c.get("auto_fix"):
                if cs.get("key") == "syslog" and not pb.get("allow_syslog"):
                    lines.append(f"플레이북 '{pb['name']}' 자동 실행 안 함: syslog 로만 들어온 장애입니다 (UDP 라 출발지를 위조할 수 있음). 승인 대기로 제안합니다")
                    break
                r = await auto_fix(pb, cs)
                lines.append(r)
                done = True
                break
        if not done and c.get("auto_propose"):
            prop = None
            if pbs:
                pb = pbs[0]
                prop = (f"[자체 AI 제안 · 플레이북] {pb['name']}", pb["cmds"], pb.get("rollback", ""), pb.get("verify", ""), f"플레이북 '{pb['name']}' 이(가) 이 알람과 맞습니다.")
            else:
                for s in sims:
                    full = next((x for x in M.cases if x["id"] == s["id"]), None)
                    if not full or full.get("node") != cs["node"] or full.get("tid") != cs["tid"] or s["score"] < 0.5:
                        continue
                    a = next((a for a in full.get("actions") or [] if a.get("fixed") and a.get("rollback")), None)
                    if a:
                        prop = (f"[자체 AI 제안 · 과거 사례] {a['title'].replace('[자체 AI 제안 · 과거 사례] ', '')}", a["cmds"], a["rollback"], a.get("verify", ""),
                                f"같은 장비의 비슷한 과거 장애({int(s['score'] * 100)}%, {s['t'][:16].replace('T', ' ')})가 이 변경 실행 뒤 복구됐습니다.")
                        break
            try:
                t = A.load_topo(cs["tid"])
                n = next((x for x in t["nodes"] if x["id"] == cs["node"]), None)
            except HTTPException:
                n = None
            recent = [x for x in E.col_all("chg") if x.get("status") == "review" and cs["node"] in (x.get("nodes") or []) and str(x.get("title", "")).startswith("[자체 AI")]
            if prop and n and A.managed(n) and not recent:
                it = make_change(cs["tid"], "자체 AI", prop[0], f"{prop[4]}\n\n대상 알람: {cs['name']} · {cs['msg'][:200]}\n\n" + "\n".join(lines),
                                 [cs["node"]], prop[1], prop[2], prop[3])
                lines.append(f"조치안을 변경 관리 '승인 대기'로 올렸습니다: {it['title']} (관리자 승인 뒤 실행)")
                A.audit("자체 AI", "조치안 → 변경 요청", it["title"], change=it["id"], case=cs["id"])
                await A.broadcast({"type": "x", "col": "chg"})
        if lines:
            await note_alarm(ev["id"], "\n".join(lines))
        M.dirty = True
        M.save()
    except Exception as e:
        print("brain respond", e)


async def auto_fix(pb: dict, cs: dict) -> str:
    """관리자가 미리 승인한 플레이북만. 시간당 상한 · 장비당 1시간 1번 · 실행 전후 백업 · 결과 확인"""
    c = cfg()
    now = _ts()
    while M.fixes and now - M.fixes[0] > 3600:
        M.fixes.popleft()
    if len(M.fixes) >= int(c.get("fix_max_per_hour") or 3):
        return f"플레이북 '{pb['name']}' 자동 실행 안 함: 시간당 한도({c['fix_max_per_hour']}번)에 닿음"
    if now - M.fix_node.get((cs["tid"], cs["node"]), 0) < 3600:
        return f"플레이북 '{pb['name']}' 자동 실행 안 함: 이 장비에 1시간 안에 이미 자동 조치함 (반복 조치 방지)"
    t = A.load_topo(cs["tid"])
    n = next((x for x in t["nodes"] if x["id"] == cs["node"]), None)
    if not n or not A.managed(n):
        return f"플레이북 '{pb['name']}' 자동 실행 안 함: 관리 장비가 아님"
    M.fixes.append(now)
    M.fix_node[(cs["tid"], cs["node"])] = now
    it = make_change(cs["tid"], "자체 AI", f"[자체 AI 자동 조치] {pb['name']}", f"사전 승인 플레이북 자동 실행\n대상 알람: {cs['name']} · {cs['msg'][:200]}",
                     [cs["node"]], pb["cmds"], pb.get("rollback", ""), pb.get("verify", ""), "low")

    def f(y):
        y["status"], y["approver"], y["brain_pb"] = "approved", pb.get("approved_by", ""), pb["id"]
        y["approved_hash"], y["approved_at"] = E.chg_hash(y), pb.get("approved_at", "")
        E._clog(y, "자체 AI", f"플레이북 사전 승인으로 자동 승인 (승인자 {pb.get('approved_by')}, {str(pb.get('approved_at', ''))[:16]})")
    it = E._chg_tx(it["id"], f)
    E._chg_tx(it["id"], lambda y: (y.update(status="running"), E._clog(y, "자체 AI", "자동 실행 시작")))
    A.audit("자체 AI", "플레이북 자동 실행", pb["name"], change=it["id"], case=cs["id"], node=cs["name"])
    x = await E.chg_execute(it, "자체 AI", "run")
    ok = x.get("status") == "done"
    pb.setdefault("runs", []).append({"t": A.now_iso(), "case": cs["id"], "change": it["id"], "ok": ok, "fixed": None})
    M.dirty = True
    asyncio.create_task(_after_fix(pb, cs, it["id"]))
    return f"사전 승인 플레이북 '{pb['name']}' 을(를) 자동 실행했습니다 ({'적용 성공' if ok else '적용 실패'}). {c['fix_check_min']}분 뒤 복구 여부를 확인합니다."


async def _after_fix(pb: dict, cs: dict, chg_id: str):
    await asyncio.sleep(max(1, int(cfg().get("fix_check_min") or 10)) * 60)
    fixed = bool(cs.get("end"))
    for r in pb.get("runs", []):
        if r["change"] == chg_id:
            r["fixed"] = fixed
    M.dirty = True
    M.save()
    if not fixed:
        await A.emit(cs["tid"], cs.get("tname", ""), cs["node"], "warn",
                     f"[자체 AI] 자동 조치 '{pb['name']}' 뒤에도 장애가 풀리지 않았습니다. 사람이 확인하세요 (재시도하지 않음)", cs["name"], key="brain")


# ================================================================ 7. 학습 데이터 가져오기 (과거 syslog 파일)
MON = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
L_ISO = re.compile(r"^(?:<\d{1,3}>)?(?:1 )?(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)?)\s+(\S+)\s+(.*)$")
L_BSD = re.compile(r"^(?:<\d{1,3}>)?([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d\d):(\d\d):(\d\d)\s+(\S+)\s+(.*)$")


def parse_line(l: str, year: int):
    m = L_ISO.match(l)
    if m:
        try:
            dt = datetime.fromisoformat(m.group(1).replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.timestamp(), m.group(2), m.group(3)
        except ValueError:
            return None
    m = L_BSD.match(l)
    if m and m.group(1).lower() in MON:
        try:
            dt = datetime(year, MON[m.group(1).lower()], int(m.group(2)), int(m.group(3)), int(m.group(4)), int(m.group(5))).astimezone()
        except ValueError:
            return None
        if dt.timestamp() > time.time() + 86400:
            dt = dt.replace(year=year - 1)
        return dt.timestamp(), m.group(6), m.group(7)
    return None


def import_logs(text: str, tid: str, label_rx: str, w: float, names: dict, src: str = "import", annot: dict | None = None) -> dict:
    """스레드에서 계산만 함 (공유 상태를 건드리지 않음) → apply_import 가 메인 루프에서 합침"""
    year = datetime.now().year
    rows, bad = [], 0
    for l in text.splitlines()[:400000]:
        l = l.strip()
        if not l:
            continue
        p = parse_line(l, year)
        if not p:
            bad += 1
            continue
        rows.append(p)
    rows.sort(key=lambda r: r[0])
    hosts = defaultdict(list)
    for ts, h, msg in rows:
        hosts[h.lower()].append((ts, msg))
    lab = re.compile(label_rx or DEFAULT_LABEL, re.I)
    tpl_n, tpl_t, hit, cases = Counter(), {}, Counter(), []
    cn, ch = Counter(), Counter()          # 묶음 징후(반복 · 쌍) 통계
    for h, lines in hosts.items():
        n = names.get(h)
        last, q, lastlab, lastany, act = {}, deque(), {}, -1e18, set()
        for ts, msg in lines:
            tpl = template(msg)
            if not tpl:
                continue
            i = tid_of(tpl)
            tpl_t[i] = tpl
            _trim(q, ts, w)
            if lab.search(msg):
                burst = ts - lastany <= 10                   # 한 장애가 남기는 여러 줄(LINK · LINEPROTO 등)은 한 번만
                lastany = ts
                if burst or ts - lastlab.get(i, -1e18) <= w:     # 흔들림(같은 장애 반복)은 한 번만
                    lastlab[i] = ts
                    continue
                lastlab[i] = ts
                pre = []
                for _, qi in q:
                    if qi != i and qi not in pre:
                        pre.append(qi)
                hit.update(pre)
                for t in tokens(q, skip=i):
                    if is_combo(t):
                        ch[t] += 1
                tpl_n[i] += 1
                an = (annot or {}).get((h, int(ts))) or {}
                cases.append({"id": "imp-" + uuid.uuid4().hex[:10], "src": src, "scn": an.get("scn", ""), "tid": tid if n else "", "tname": "", "node": n["id"] if n else "",
                              "name": n["name"] if n else h, "ntype": n.get("type", "") if n else "", "vendor": n.get("vendor", "") if n else "",
                              "t": datetime.fromtimestamp(ts, timezone.utc).isoformat(), "end": None, "dur": None, "key": "syslog",
                              "msg": msg[:400], "tpl": tpl, "pre": pre[:30], "cause": an.get("cause", ""), "action": an.get("action", ""), "prevent": an.get("prevent", ""), "actions": [], "similar": [], "useful": None})
                continue
            if ts - last.get(i, -1e18) > w:
                tpl_n[i] += 1
            last[i] = ts
            q.append((ts, i))
            cur = {t for t in tokens(q) if is_combo(t)}
            for t in cur - act:
                cn[t] += 1
            act = cur
    return {"combo_n": cn, "combo_hit": ch, "src": src, "rows": len(rows), "bad": bad, "hosts": list(hosts), "tpl_n": tpl_n, "tpl_t": tpl_t, "hit": hit, "cases": cases}


def apply_import(d: dict, fp: str, by: str, names: dict) -> dict:
    ts_iso = A.now_iso()
    src = d.get("src", "import")
    fn, fh = ("syn_n", "syn_hit") if src == "synthetic" else ("n", "hit")
    for i, k in d["tpl_n"].items():
        _upd_tpl(i, d["tpl_t"][i], ts_iso, src, fn)
        M.tpl[i][fn] += k - 1
    for i, k in d["hit"].items():
        if i in M.tpl:
            M.tpl[i][fh] = M.tpl[i].get(fh, 0) + k
    for t, k in d.get("combo_n", {}).items():
        x = M.combo.setdefault(t, {"n": 0, "hit": 0})
        x[fn] = x.get(fn, 0) + k
    for t, k in d.get("combo_hit", {}).items():
        x = M.combo.setdefault(t, {"n": 0, "hit": 0})
        x[fh] = x.get(fh, 0) + k
    M.cases.extend(d["cases"])
    M.imports.append(fp)
    M.stats["imported_lines"] = M.stats.get("imported_lines", 0) + d["rows"]
    M.dirty = True
    M.save()
    A.audit(by, "자체 AI 학습 데이터 가져오기", f"{d['rows']}줄 · 장애 {len(d['cases'])}건", lines=d["rows"], cases=len(d["cases"]))
    return {"lines": d["rows"], "unparsed": d["bad"], "hosts": len(d["hosts"]), "mapped_hosts": sum(1 for h in d["hosts"] if h in names),
            "patterns": len(d["tpl_n"]), "incidents": len(d["cases"]), "precursor_hits": sum(d["hit"].values()), "rules": len(rules(10000))}


# ================================================================ 8. 조회용
def rules(limit: int = 50) -> list[dict]:
    ms = cfg()["min_support"]
    out = [{"id": i, "tpl": x["t"], "n": round(n_eff(x), 1), "hit": round(hit_eff(x), 1), "p": round(prob(x), 3), "src": x.get("src"),
            "real_hit": x.get("hit", 0), "syn_hit": x.get("syn_hit", 0)}
           for i, x in M.tpl.items() if hit_eff(x) >= ms]
    out += [{"id": t, "tpl": tok_text(t), "n": round(n_eff(x), 1), "hit": round(hit_eff(x), 1), "p": round(prob(x), 3), "src": "combo",
             "real_hit": x.get("hit", 0), "syn_hit": x.get("syn_hit", 0)} for t, x in M.combo.items() if hit_eff(x) >= ms]
    out.sort(key=lambda r: (-r["p"], -r["hit"]))
    return out[:limit]


def status(tid: str = "") -> dict:
    ws = [w for w in M.warns if not tid or w["tid"] == tid]
    judged = [w for w in ws if w.get("hit") is not None or _ts() - _epoch(w["t"]) > cfg()["window_min"] * 60]
    hit = sum(1 for w in judged if w.get("hit"))
    runs = [r for p in M.pbs for r in p.get("runs", [])]
    cs = [c for c in M.cases if not tid or c.get("tid") in (tid, "")]
    return {"templates": len(M.tpl), "cases": len(cs), "cases_live": sum(1 for c in cs if c.get("src") == "live"),
            "cases_with_notes": sum(1 for c in cs if c.get("cause") or c.get("action")), "cases_synthetic": sum(1 for c in cs if c.get("src") == "synthetic"),
            "cases_lab": sum(1 for c in cs if c.get("lab")),
            "cases_with_fix": sum(1 for c in cs if any(a.get("fixed") for a in c.get("actions") or [])),
            "rules": len(rules(10000)), "warnings": len(ws), "warn_judged": len(judged), "warn_hit": hit,
            "auto_runs": len(runs), "auto_fixed": sum(1 for r in runs if r.get("fixed")), "imported_lines": M.stats.get("imported_lines", 0),
            "signals": M.stats.get("signals", 0), "playbooks": len(M.pbs), "engine": "CPU · 외부 전송 없음"}


def risks(tid: str) -> list[dict]:
    out = []
    try:
        names = {n["id"]: n["name"] for n in A.load_topo(tid)["nodes"]}
    except HTTPException:
        return out
    for (t, nid) in list(M.buf):
        if t != tid:
            continue
        r = node_risk(t, nid)
        if r["signs"]:
            out.append({"node": nid, "name": names.get(nid, nid), **r})
    out.sort(key=lambda r: -r["risk"])
    return out[:30]


def new_patterns(tid: str, limit: int = 20) -> list[dict]:
    """최근 24시간에 처음 본 패턴 (평소에 없던 로그)"""
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    out = [{"id": i, "tpl": x["t"], "first": x["first"], "n": x["n"]} for i, x in M.tpl.items()
           if x.get("src") not in ("import", "synthetic") and x.get("n", 0) <= 2 and _epoch(x.get("first", "")) >= since.timestamp()]
    out.sort(key=lambda r: r["first"], reverse=True)
    return out[:limit]


def report(tid: str, ev: dict | None, question: str = "") -> str:
    """AI 모델 없이 자체 엔진이 쓰는 분석 (외부 · 로컬 LLM 모두 없을 때) — LLM 이 있을 땐 이 내용을 근거 자료로 붙임"""
    learn()
    q = None
    if ev:
        q = next((c for c in M.cases if c["id"] == ev.get("id")), None) or {"msg": ev.get("msg", ""), "tpl": template(ev.get("msg", "")), "name": ev.get("name", ""), "key": ev.get("key") or "node"}
    elif question:
        q = {"msg": question, "tpl": template(question)}
    out = []
    if q:
        sims = similar(q, 5, exclude=q.get("id", ""), tid=tid)
        out.append("## 비슷한 과거 장애 (자체 AI · 기록 검색)")
        if not sims:
            out.append("- 비슷한 기록이 아직 없습니다. 장애 보고서에 원인 · 조치를 적어 두면 다음부터 찾아 줍니다.")
        for s in sims:
            line = f"- 유사도 {int(s['score'] * 100)}% · {s['t'][:16].replace('T', ' ')} {s['name']}: {s['msg'][:120]}"
            if s.get("cause"):
                line += f"\n  - 원인: {s['cause'][:200]}"
            if s.get("action"):
                line += f"\n  - 조치: {s['action'][:200]}"
            for f in s.get("fixed_by") or []:
                line += f"\n  - 복구에 효과 있었던 변경: {f['title']}"
            if s.get("pre"):
                line += "\n  - 그때 직전 징후: " + " / ".join(p[:70] for p in s["pre"][:3])
            out.append(line)
    rk = risks(tid)
    out.append("## 지금 보이는 장애 징후 (자체 AI · 징후 학습)")
    if not rk:
        out.append("- 학습된 징후와 맞는 최근 로그가 없습니다.")
    for r in rk[:5]:
        s = r["signs"][0]
        out.append(f"- {r['name']}: 장애 가능성 {int(r['risk'] * 100)}% · '{s['tpl'][:90]}' (과거 {s['n']}번 중 {s['hit']}번 장애로 이어짐)")
    pbs = [p for p in M.pbs if q and pb_match(p, {**q, "tid": tid, "name": q.get("name", "")})] if q else []
    if pbs:
        out.append("## 맞는 플레이북")
        for p in pbs[:3]:
            out.append(f"- {p['name']} ({'사전 승인 · 자동 실행 가능' if p.get('auto') and p.get('approved_hash') == pb_hash(p) else '제안만'})")
    np_ = new_patterns(tid, 5)
    if np_:
        out.append("## 처음 보는 로그 (최근 24시간)")
        out += [f"- {p['tpl'][:120]}" for p in np_]
    return "\n".join(out)


# ================================================================ API
@router.get("/api/brain/status")
async def api_status(req: Request, tid: str = ""):
    A.need(req)
    return {**status(tid), "config": cfg()}


@router.put("/api/brain/config")
async def api_cfg(req: Request):
    u = A.need(req, "admin")
    b = await A.jbody(req)
    c = cfg()
    for k in ("enabled", "auto_propose", "auto_fix"):
        if k in b:
            c[k] = bool(b[k])
    for k, lo, hi in (("window_min", 5, 240), ("min_support", 1, 50), ("fix_max_per_hour", 1, 20), ("fix_check_min", 1, 120)):
        if k in b:
            c[k] = max(lo, min(hi, A.num(b[k], lo, hi, lo)))
    if "warn_threshold" in b:
        c["warn_threshold"] = A.num(float(b["warn_threshold"]) * 100 if isinstance(b["warn_threshold"], (int, float)) else b["warn_threshold"], 20, 99, 60, "경고 기준") / 100
    if "label_regex" in b:
        v = str(b["label_regex"] or "")[:1000] or DEFAULT_LABEL
        A.rx_check(v, "장애로 볼 로그 정규식")
        c["label_regex"] = v
    A.jwrite(CFG_FILE, c)
    A.audit(u, "자체 AI 설정", json.dumps({k: c[k] for k in ("enabled", "auto_propose", "auto_fix", "window_min", "warn_threshold", "min_support")}, ensure_ascii=False))
    return c


@router.get("/api/brain/insights")
async def api_insights(req: Request, tid: str = ""):
    A.need(req)
    return {"rules": rules(), "risks": risks(tid) if tid else [], "warnings": [w for w in reversed(M.warns) if not tid or w["tid"] == tid][:50],
            "new_patterns": new_patterns(tid)}


@router.get("/api/brain/cases")
async def api_cases(req: Request, tid: str = "", q: str = "", limit: int = 100):
    A.need(req)
    learn()
    if q.strip():
        return similar({"msg": q, "tpl": template(q)}, min(50, limit), tid=tid)
    cs = [c for c in M.cases if not tid or c.get("tid") in (tid, "")]
    return [brief(c) for c in reversed(cs[-min(500, limit):])]


@router.put("/api/brain/cases/{cid}")
async def api_case_note(cid: str, req: Request):
    u = A.need(req, "operator")
    b = await A.jbody(req)
    cs = next((c for c in M.cases if c["id"] == cid), None)
    if not cs:
        raise HTTPException(404, "사례를 찾을 수 없습니다")
    for k in ("cause", "action", "prevent"):
        if k in b:
            cs[k] = str(b[k] or "")[:2000]
            cs[k + "_own"] = True
    if "useful" in b:
        cs["useful"] = None if b["useful"] is None else bool(b["useful"])
    M.dirty = True
    M.save()
    A.audit(u, "자체 AI 사례 메모", cid)
    return brief(cs)


@router.post("/api/brain/learn")
async def api_learn(req: Request):
    A.need(req, "operator")
    return learn()


@router.post("/api/brain/import")
async def api_import(req: Request):
    u = A.need(req, "operator")
    A.rate(u, "brain-import", 10)
    b = await A.jbody(req)
    text = str(b.get("text") or "")
    if not text.strip():
        raise HTTPException(400, "로그 내용이 없습니다")
    if len(text) > 30_000_000:
        raise HTTPException(413, "30MB 까지 넣을 수 있습니다. 나눠서 넣으세요")
    lr = str(b.get("label_regex") or "") or cfg()["label_regex"]
    A.rx_check(lr, "장애로 볼 로그 정규식")
    tid = str(b.get("tid") or "")
    fp = hashlib.sha256(text.encode("utf-8", "replace")).hexdigest()[:16]
    if fp in M.imports:
        raise HTTPException(409, "이미 학습한 파일입니다 (같은 내용을 두 번 세지 않음)")
    names = {}
    if tid:
        for n in A.load_topo(tid)["nodes"]:
            names[n["name"].lower()] = n
            for ip in {(n.get("mgmt") or {}).get("host"), n.get("ip")}:
                if ip:
                    names[ip] = n
    d = await asyncio.to_thread(import_logs, text, tid, lr, cfg()["window_min"] * 60, names)
    return apply_import(d, fp, u, names)


@router.post("/api/brain/reset")
async def api_reset(req: Request):
    u = A.need(req, "admin")
    b = await A.jbody(req)
    what = b.get("what") or "all"
    if what in ("all", "patterns"):
        M.tpl, M.combo, M.imports, M.stats = {}, {}, [], {"signals": 0, "incidents": 0}
        M.buf.clear()
        M.last.clear()
    if what == "synthetic":
        M.cases = [c for c in M.cases if c.get("src") != "synthetic"]
        for i in list(M.tpl):
            x = M.tpl[i]
            x.pop("syn_n", None)
            x.pop("syn_hit", None)
            if x.get("src") == "synthetic" and not x.get("n") and not x.get("hit"):
                M.tpl.pop(i)
        for t in list(M.combo):
            x = M.combo[t]
            x.pop("syn_n", None)
            x.pop("syn_hit", None)
            if not x.get("n") and not x.get("hit"):
                M.combo.pop(t)
        M.imports = [f for f in M.imports if not str(f).startswith("syn:")]
        M.stats.pop("synthetic_lines", None)
    if what in ("all", "imported"):
        M.cases = [c for c in M.cases if c.get("src") == "live"]
    if what == "all":
        M.cases, M.warns = [], deque(maxlen=300)
    M.dirty = True
    M.save(True)
    A.audit(u, "자체 AI 학습 초기화", what)
    return status()


# ---- 플레이북
def _pb_in(b: dict, old: dict | None = None) -> dict:
    p = dict(old or {"id": uuid.uuid4().hex[:10], "runs": [], "created": A.now_iso()})
    for k, n in (("name", 120), ("match", 500), ("nodes", 300), ("tid", 80)):
        if k in b:
            p[k] = str(b[k] or "")[:n]
    for k in ("cmds", "rollback", "verify"):
        if k in b:
            v = b[k]
            p[k] = "\n".join(str(x)[:300] for x in v)[:4000] if isinstance(v, list) else str(v or "")[:4000]
    for k in ("enabled", "auto", "allow_syslog"):
        if k in b:
            p[k] = bool(b[k])
    if not p.get("name") or not (p.get("cmds") or "").strip():
        raise HTTPException(400, "이름과 조치 명령이 필요합니다")
    if not (p.get("rollback") or "").strip():
        raise HTTPException(400, "되돌리기 명령이 필요합니다")
    for k in ("match", "nodes"):
        if p.get(k):
            A.rx_check(p[k], "플레이북 조건 정규식")
    if old and pb_hash(old) != pb_hash(p):
        p["approved_hash"], p["approved_by"], p["approved_at"] = "", "", ""   # 조건 · 명령이 바뀌면 승인 다시
    return p


@router.get("/api/brain/playbooks")
async def pb_list(req: Request):
    A.need(req)
    return [{**p, "approved": p.get("approved_hash") == pb_hash(p) and bool(p.get("approved_hash"))} for p in M.pbs]


@router.post("/api/brain/playbooks")
async def pb_new(req: Request):
    u = A.need(req, "operator")
    b = await A.jbody(req)
    if b.get("from_case"):
        cs = next((c for c in M.cases if c["id"] == b["from_case"]), None)
        if not cs:
            raise HTTPException(404, "사례를 찾을 수 없습니다")
        a = next((a for a in cs.get("actions") or [] if a.get("fixed")), None) or next(iter(cs.get("actions") or []), None)
        b = {"name": (a or {}).get("title", "").replace("[자체 AI 제안 · 과거 사례] ", "") or f"{cs['name']} 장애 조치", "tid": cs.get("tid", ""),
             "match": re.escape(re.sub(r"^\[[^\]]+\]\s*", "", cs.get("msg", ""))[:80]), "nodes": "^" + re.escape(cs.get("name", "")) + "$",
             "cmds": (a or {}).get("cmds", "") or b.get("cmds", ""), "rollback": (a or {}).get("rollback", "") or b.get("rollback", ""),
             "verify": (a or {}).get("verify", ""), "enabled": True, "auto": False, **{k: v for k, v in b.items() if k not in ("from_case",) and v}}
    if (b.get("auto") or b.get("allow_syslog")) and A.who(req)[1] != "admin":
        raise HTTPException(403, "자동 실행 관련 설정은 관리자만 바꿀 수 있습니다")
    p = _pb_in(b)
    p["by"] = u
    M.pbs.append(p)
    M.dirty = True
    M.save()
    A.audit(u, "플레이북 등록", p["name"])
    return p


@router.put("/api/brain/playbooks/{pid}")
async def pb_edit(pid: str, req: Request):
    u = A.need(req, "operator")
    i = next((i for i, p in enumerate(M.pbs) if p["id"] == pid), None)
    if i is None:
        raise HTTPException(404, "플레이북을 찾을 수 없습니다")
    b = await A.jbody(req)
    for k in ("auto", "allow_syslog"):
        if k in b and bool(b[k]) != bool(M.pbs[i].get(k)) and A.who(req)[1] != "admin":
            raise HTTPException(403, "자동 실행 관련 설정은 관리자만 바꿀 수 있습니다")
    M.pbs[i] = _pb_in(b, M.pbs[i])
    M.dirty = True
    M.save()
    A.audit(u, "플레이북 수정", M.pbs[i]["name"])
    return M.pbs[i]


@router.post("/api/brain/playbooks/{pid}/approve")
async def pb_approve(pid: str, req: Request):
    u = A.need(req, "admin")
    p = next((p for p in M.pbs if p["id"] == pid), None)
    if not p:
        raise HTTPException(404, "플레이북을 찾을 수 없습니다")
    p["approved_hash"], p["approved_by"], p["approved_at"] = pb_hash(p), u, A.now_iso()
    if p.get("by") == u:
        p["self_approved"] = True
    M.dirty = True
    M.save()
    A.audit(u, "플레이북 사전 승인", p["name"], playbook=pid)
    return p


@router.delete("/api/brain/playbooks/{pid}")
async def pb_del(pid: str, req: Request):
    u = A.need(req, "admin")
    p = next((p for p in M.pbs if p["id"] == pid), None)
    if not p:
        raise HTTPException(404, "플레이북을 찾을 수 없습니다")
    M.pbs.remove(p)
    M.dirty = True
    M.save()
    A.audit(u, "플레이북 삭제", p["name"])
    return {"ok": True}


async def brain_loop():
    while True:
        await asyncio.sleep(60)
        try:
            M.save()
            if int(time.time()) % 600 < 60:
                learn()
        except Exception as e:
            print("brain loop", e)


A.EXT_START.append(brain_loop)
A.app.include_router(router)
