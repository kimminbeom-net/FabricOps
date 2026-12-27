"""FabricOps AI · 사내 지식 검색 (외부 전송 없음, 그래픽카드 없이 CPU 만)

여러 곳에 흩어진 기록(기본 네트워크 지식 · 올린 문서 · 장애 보고서 · 과거 장애 사례 · 변경 작업 · 인수인계 · 최신 설정 백업)을
작은 조각으로 나눠 BM25 로 찾는다. 한국어는 띄어쓰기와 조사가 제각각이라 두 글자씩 겹쳐 자른 조각으로 비교한다.
비밀 값(비밀번호 · 키 · 커뮤니티)은 조각을 만들 때 가린다. AI 에게는 이 조각만 간다.
"""
from __future__ import annotations

import json
import math
import re
import secrets
import threading
import time
from collections import Counter
from pathlib import Path

import app as A
import ext as E

KDIR = Path(__file__).parent / "knowledge"
ADIR = A.DATA / "assist"
DOCS = ADIR / "docs"
GLOSS = ADIR / "glossary.txt"
for _d in (ADIR, DOCS):
    _d.mkdir(parents=True, exist_ok=True)

KIND = {"base": "기본 지식", "doc": "사내 문서", "inc": "장애 보고서", "case": "과거 장애", "chg": "변경 작업", "note": "인수인계", "cfg": "설정 백업", "lib": "공식 문서", "screen": "지금 화면"}
MAX_DOCS, MAX_DOC_CHARS, CHUNK = 500, 400_000, 700
DOC_ID = re.compile(r"[a-f0-9]{12}")
ASCII_RX = re.compile(r"[a-z0-9][a-z0-9_./:\-]*[a-z0-9]|[a-z0-9]")
KO_RX = re.compile(r"[가-힣]+")
CTRL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
STOP = set("알려 려줘 해줘 뭐야 왜그 그래 어떻 떻게 하면 되나 인가 나요 어요 아요 습니 니다 합니 됩니 입니 는데 에서 으로 하는 하고 해요 있어 있는 없어 이야 거야 뭘해 해야 야해 언제 어떤 무엇 무슨 얼마 누가".split())
_SECRET_EXTRA = [
    (re.compile(r"(비밀번호|패스워드|암호|비번)(\s*(?:는|은|:|=)?\s*)([!-~]{4,})"), r"\1\2********"),
    (re.compile(r"(?i)\b(password|passwd|secret|api[_-]?key|token|community|psk|pre-shared-key)(\s*[:=]\s*)([!-~]+)"), r"\1\2********"),
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|\Z)", re.S), "(개인 키 가림)"),
    (re.compile(r"\b(?:sk|ghp|gho|ntn|xox[bap])[-_][A-Za-z0-9_\-]{16,}"), "(토큰 가림)"),
    (re.compile(r"(?i)(authorization: ?bearer )\S+"), r"\1********"),
]
_HAN = re.compile(r"[가-힣]")


def _mask_line(ln: str) -> str:
    if not A.SECRET_LINE.search(ln):
        return ln
    if not _HAN.search(ln):
        return A._MASK.sub(r"\1\2********", ln)
    # 사람이 쓴 문장: 'key 불일치' 의 '불일치' 는 비밀이 아니므로 값이 영문 · 숫자일 때만 가림
    return A._MASK.sub(lambda m: m.group(0) if _HAN.search(m.group(3)) else m.group(1) + m.group(2) + "********", ln)


def scrub(s: str) -> str:
    """AI 와 화면에 내보내기 전에 비밀 값을 가림 (설정 문법 + 사람이 쓴 문장)"""
    s = "\n".join(_mask_line(x) for x in CTRL.sub(" ", str(s or "")).splitlines())
    for rx, rp in _SECRET_EXTRA:
        s = rx.sub(rp, s)
    return s


# ---------------------------------------------------------------- 글자 → 비교 단위
def toks(s: str) -> list[str]:
    s = str(s or "").lower()
    out = []
    for w in ASCII_RX.findall(s):
        out.append(w)
        parts = [p for p in re.split(r"[_./:\-]", w) if p]
        if len(parts) > 1:
            out += [p for p in parts if len(p) > 1 or p.isdigit()]
        m = re.fullmatch(r"([a-z]+)(\d+)", w)     # vlan20 ↔ vlan 20
        if m:
            out += [m.group(1), m.group(2)]
    for w in KO_RX.findall(s):
        if len(w) == 1:
            continue
        out += [g for g in (w[i:i + 2] for i in range(len(w) - 1)) if g not in STOP]
    return out


# ---------------------------------------------------------------- 현장 용어
def _parse_gloss(txt: str) -> list[tuple[str, str]]:
    out = []
    for ln in txt.splitlines():
        if ln.strip().startswith("#") or "=" not in ln:
            continue
        a, b = (x.strip() for x in ln.split("=", 1))
        if 1 < len(a) <= 40 and b:
            out.append((a, b[:120]))
    return out


def _parse_gloss1(txt: str) -> list[tuple[str, str]]:
    return [(a.strip(), b.strip()) for a, b in (ln.split("=", 1) for ln in txt.splitlines() if "=" in ln and not ln.startswith("#")) if a.strip() and b.strip()]


def glossary() -> list[tuple[str, str]]:
    g = dict(_parse_gloss((KDIR / "glossary.txt").read_text(encoding="utf-8")))
    if GLOSS.exists():
        g.update(_parse_gloss(GLOSS.read_text(encoding="utf-8")))   # 회사 용어가 기본 용어보다 우선
    return sorted(g.items(), key=lambda x: -len(x[0]))


def terms_in(q: str) -> list[tuple[str, str]]:
    low, out = q.lower(), []
    for a, b in glossary():
        k = a.lower()
        if k in low:
            out.append((a, b))
            low = low.replace(k, " ")
    return out[:6]


# ---------------------------------------------------------------- 조각 만들기
def _split(text: str) -> list[str]:
    out, cur = [], ""
    for para in re.split(r"\n\s*\n", text):
        para = para.strip()
        while para:
            if len(cur) + len(para) + 1 <= CHUNK:
                cur, para = (cur + "\n" + para).strip(), ""
            elif cur:
                out.append(cur)
                cur = ""
            else:
                cut = max(para.rfind("\n", 200, CHUNK), para.rfind(". ", 200, CHUNK) + 1)
                cut = cut if cut > 200 else CHUNK
                out.append(para[:cut].strip())
                para = para[cut:].strip()
    return out + ([cur] if cur else [])


_MAN: list | None = None


def manifest() -> list[dict]:
    """공식 문서 목록 (이름 · 제품 · 확인한 주소). 원문은 들어 있지 않음"""
    global _MAN
    if _MAN is None:      # 여러 스레드가 동시에 불러도 목록이 겹치지 않게 다 읽은 뒤 한 번에 바꿈
        _MAN = json.loads((KDIR / "docs.json").read_text(encoding="utf-8"))["docs"]
    return _MAN


def _ref(s: str) -> dict:
    """'문서:쪽' 또는 'url~제목~주소' → 화면에 보여 줄 출처"""
    if s.startswith("url~"):
        _, t, u = s.split("~", 2)
        return {"t": t, "u": u}
    k, _, p = s.rpartition(":")
    d = next((x for x in manifest() if x["id"] == k), None)
    if not d:
        return {}
    a, _, b = p.partition("-")
    pg = f"{a}쪽, {b}쪽" if b else f"{a}쪽"
    return {"t": f"{d['vendor']} {d['product']} · {d['title']} {pg}", "u": d["url"], "q": f"{d['vendor']} {d['product']} {d['title']}"}


VENDOR = [("fortinet", r"포티|forti"), ("paloalto", r"팔로|palo|pan-?os|파노라마|panorama"), ("juniper", r"주니퍼|juniper|junos"), ("aruba", r"아루바|aruba"),
          ("aws", r"\baws\b|\bec2\b|아마존"), ("windows", r"윈도우|windows|active directory|\bad\b|\bgpo\b|그룹 ?정책|도메인 (?:로그인|컨트롤러)|\brdp\b|원격 ?데스크톱"),
          ("linux", r"리눅스|linux|우분투|ubuntu|rhel|rocky|centos|systemctl|nmcli"), ("nexus", r"nexus|넥서스|nx-?os"), ("asa", r"\basa\b|아사"), ("ftd", r"\bftd\b|\bfmc\b|firepower|파이어파워"),
          ("aci", r"\baci\b|\bapic\b"), ("ise", r"\bise\b"), ("vmware", r"vmware|vsphere|esxi?\b|vcenter|vsan|\bnsx\b|브이엠웨어|브이센터"), ("wlc", r"\bwlc\b|\b9800\b|무선 ?컨트롤러"), ("sdwan", r"sd-?wan"),
          ("veeam", r"veeam|\b빔\b"), ("piolink", r"파이오링크|piolink|pas-?k"), ("ubiquoss", r"유비쿼스|ubiquoss"), ("dasan", r"다산|dasan"), ("secui", r"시큐아이|secui|bluemax|블루맥스"),
          ("ahnlab", r"안랩|ahnlab|trusguard|트러스가드"), ("wins", r"윈스|sniper"), ("genian", r"지니안|genian"), ("arista", r"아리스타|arista"), ("extreme", r"익스트림|extreme|exos"), ("meraki", r"머라키|meraki"),
          ("iosxr", r"ios[ -]?xr|asr ?9"), ("checkpoint", r"체크포인트|check ?point"), ("huawei", r"화웨이|huawei"), ("ruckus", r"루커스|ruckus"), ("a10", r"\ba10\b"), ("netscaler", r"netscaler|넷스케일러|citrix|시트릭스"),
          ("alteon", r"알테온|alteon"), ("f5", r"\bf5\b|big-?ip"), ("cucm", r"cucm|콜매니저|callmanager"), ("ucs", r"\bucs\b"), ("nutanix", r"nutanix|뉴타닉스"), ("proxmox", r"proxmox|프록스목스"), ("netapp", r"netapp|넷앱|ontap"),
          ("gcp", r"\bgcp\b|구글 ?클라우드|google cloud"), ("azure", r"azure|애저"), ("ncloud", r"ncloud|네이버 ?클라우드"), ("ktcloud", r"kt ?cloud|nhn ?cloud|kt ?클라우드"), ("zabbix", r"zabbix|자빅스"), ("docker", r"docker|도커"), ("k8s", r"kubernetes|쿠버|k8s|kubectl")]
_VRX = [(v, re.compile("(?i)" + r)) for v, r in VENDOR]
OTHER = {v for v, _ in VENDOR} - {"nexus", "asa", "ftd", "aci", "ise", "vmware", "wlc", "sdwan", "iosxr", "cucm", "ucs"}      # 이름을 대지 않으면 Cisco · 일반 지식을 먼저


# 묻는 뜻에 맞는 항목을 먼저: 증상 → 장애 항목, 설정 예시 → c-, 뜻과 차이 → b-
ASK_SYM = re.compile(r"안\s*(붙|돼|되|된|됨|올라|뜨|맺|보|열|나와|넘어|잡|먹|켜)|못\s|끊|멈|막혀|막힘|느려|느린|실패|에러|오류|장애|죽|다운|높아|이상해")
ASK_CFG = re.compile(r"예시|설정\s*(명령|방법|하는|해\s*줘|법)|명령어|템플릿|세팅")
ASK_WHAT = re.compile(r"뭐야|뭐지|뭔가|무엇|뜻|차이|원리|설명|개념|왜\s*(써|쓰|나눠|필요)|달라")


def _want(i: str, ask: str) -> float:
    c = i[:2] if i[1:2] == "-" else ""
    if ask == "sym":
        return 0.7 if c in ("b-", "c-", "a-") else 0.85 if c in ("d-", "h-") else 1.0
    if ask == "cfg":
        return 1.25 if c in ("c-", "a-") else 0.85 if c == "b-" else 1.0
    if ask == "what":
        return 1.2 if c == "b-" else 0.75 if c == "c-" else 1.0
    return 0.9 if c in ("b-", "c-") else 1.0


def makers(s: str) -> set:
    return {v for v, r in _VRX if r.search(s)}


def _base() -> list[dict]:
    """network.md 와 topics/*.md. 한 항목: '## id | 제목 | 찾을 말 | 출처' 와 본문. 출처는 비어 있을 수 있음"""
    out: dict = {}
    for f in [KDIR / "network.md", *sorted((KDIR / "topics").glob("*.md"))]:
        cur = None
        for ln in f.read_text(encoding="utf-8").splitlines():
            if ln.startswith("## "):
                i, t, k, src = (x.strip() for x in (ln[3:].split("|") + ["", "", ""])[:4])
                cur = {"id": "base:" + i, "kind": "base", "title": t, "keys": k, "text": "", "ref": _ref(src) if src else {}, "mk": makers(t)}
                out[i] = cur
            elif cur is not None:
                cur["text"] += ln + "\n"
    return [{**x, "text": x["text"].strip()} for x in out.values()]


def docs_list() -> list[dict]:
    out = []
    for p in DOCS.glob("*.json"):
        d = A.jread(p, None)
        if isinstance(d, dict) and d.get("id"):
            out.append({"id": d["id"], "name": d["name"], "by": d.get("by", ""), "t": d.get("t", 0), "chars": len(d.get("text", ""))})
    return sorted(out, key=lambda x: -x["t"])


def doc_add(name: str, text: str, by: str) -> dict:
    d = {"id": secrets.token_hex(6), "name": CTRL.sub(" ", name).strip()[:120], "text": scrub(text)[:MAX_DOC_CHARS], "by": by, "t": int(time.time() * 1000)}
    A.jwrite(A.inside(DOCS, d["id"] + ".json"), d)
    IDX.stamp = None
    return {k: d[k] for k in ("id", "name", "by", "t")} | {"chars": len(d["text"])}


def _names(tid: str, ids) -> str:
    try:
        return E.node_names(tid, list(ids or []))
    except Exception:
        return ""


def _records() -> list[dict]:
    """업무 기록 → 조각. 장애 보고서와 자동 사례가 겹치면 사람이 쓴 보고서만"""
    out, seen = [], set()
    evs = {e["id"]: e for e in list(A.EVENTS)}
    for x in E.col_all("inc"):
        if not (x.get("cause") or x.get("action") or x.get("prevent")):
            continue
        e = evs.get(x.get("ev")) or {}
        seen.add(x.get("ev"))
        out.append({"id": f"inc:{x.get('ev')}", "kind": "inc", "tid": e.get("tid", ""), "t": e.get("t", ""), "view": "incidents",
                    "title": f"{e.get('name') or '장애'} · {e.get('msg', '')[:80]}".strip(" ·"),
                    "text": f"증상: {e.get('msg', '')}\n원인: {x.get('cause', '')}\n조치: {x.get('action', '')}\n재발 방지: {x.get('prevent', '')}"})
    try:
        import brain as B
        for c in list(B.M.cases)[-2000:]:
            if c["id"] in seen or not (c.get("cause") or c.get("action")) or c.get("useful") is False:
                continue
            out.append({"id": f"case:{c['id']}", "kind": "case", "tid": c.get("tid", ""), "t": c.get("t", ""), "view": "agent",
                        "title": f"{c.get('name') or '장애'} · {c.get('msg', '')[:80]}",
                        "text": f"증상: {c.get('msg', '')}\n원인: {c.get('cause', '')}\n조치: {c.get('action', '')}\n재발 방지: {c.get('prevent', '')}"})
    except Exception as ex:
        print("kb cases", type(ex).__name__)
    ST = {"draft": "초안", "review": "승인 대기", "approved": "승인됨", "running": "실행 중", "done": "완료", "failed": "실패", "rolledback": "롤백함", "rejected": "반려", "cancelled": "취소"}
    for x in E.col_all("chg"):
        if x.get("_deleted"):
            continue
        t = (x.get("runs") or [{}])[-1].get("t", "")
        out.append({"id": f"chg:{x.get('id')}", "kind": "chg", "tid": x.get("tid", ""), "t": t, "view": "changes", "title": f"{x.get('title', '변경')} ({ST.get(x.get('status'), x.get('status', ''))})",
                    "text": f"대상: {_names(x.get('tid', ''), x.get('nodes'))}\n내용: {x.get('desc', '')}\n적용 명령:\n{x.get('cmds', '')}\n롤백:\n{x.get('rollback', '')}"})
    for x in E.col_all("note"):
        if x.get("_deleted"):
            continue
        cm = "\n".join(f"{c.get('by', '')}: {c.get('text', '')}" for c in x.get("comments") or [] if isinstance(c, dict))
        out.append({"id": f"note:{x.get('id')}", "kind": "note", "tid": x.get("tid", ""), "t": str(x.get("updated", "")), "view": "notes",
                    "title": f"{x.get('title', '메모')}{' (완료)' if x.get('done') else ''}", "text": f"{x.get('body', '')}\n{cm}"})
    return out


def _cfg_chunks(name: str, body: str) -> list[tuple[str, str]]:
    """설정을 덩어리(interface · router · acl …)별로. 짧은 전역 줄은 모아서"""
    out, cur, glob = [], [], []
    for ln in body.splitlines():
        if not ln.strip() or ln.strip() == "!":
            continue
        if ln[:1] in (" ", "\t") and cur:
            cur.append(ln)
            continue
        if len(cur) > 1:
            out.append((cur[0].strip(), "\n".join(cur)))
        elif cur:
            glob.append(cur[0])
        cur = [ln]
    if len(cur) > 1:
        out.append((cur[0].strip(), "\n".join(cur)))
    elif cur:
        glob.append(cur[0])
    for i in range(0, len(glob), 14):
        out.append(("전역 설정", "\n".join(glob[i:i + 14])))
    return [(h[:80], t[:CHUNK * 2]) for h, t in out]


class Index:
    """원본이 바뀌었을 때만 다시 만듦. 장비 설정은 백업 파일 이름이 바뀐 장비만 다시 읽음"""

    def __init__(self):
        self.stamp = None
        self.items: list[dict] = []
        self.df: Counter = Counter()
        self.avg = 1.0
        self.cfg_cache: dict = {}
        self.checked = 0.0
        self.lock = threading.Lock()

    def _stamp(self):
        fs = [E.col_path(c) for c in ("inc", "chg", "note")] + [KDIR / "network.md", *(KDIR / "topics").glob("*.md"), A.DATA / "brain" / "cases.json"]
        s = [(p.name, p.stat().st_mtime_ns) for p in fs if p.exists()]
        s += sorted((p.name, p.stat().st_mtime_ns) for p in DOCS.glob("*.json"))
        root = A.DATA / "backups"
        s += sorted((str(d), d.stat().st_mtime_ns) for d in root.glob("*/*") if d.is_dir())
        return tuple(s)

    def _configs(self) -> list[dict]:
        out, live = [], set()
        for t in A.all_topos():
            for n in t.get("nodes", []):
                try:
                    d = A.inside(A.DATA / "backups", A.safe_id(t["id"]), A.safe_id(n["id"]))   # bk_dir 은 폴더를 만들어서 쓰지 않음
                    fs = sorted(d.glob("*.txt")) if d.is_dir() else []
                except Exception:
                    continue
                if not fs:
                    continue
                k = (t["id"], n["id"])
                live.add(k)
                if self.cfg_cache.get(k, ("",))[0] != (fs[-1].name, n["name"]):
                    ch = [{"id": f"cfg:{t['id']}/{n['id']}#{i}", "kind": "cfg", "tid": t["id"], "node": n["id"], "t": fs[-1].stem, "view": "map",
                           "title": f"{n['name']} 설정 · {h}", "keys": n["name"], "text": x} for i, (h, x) in enumerate(_cfg_chunks(n["name"], scrub(A.bk_read(fs[-1])[:600_000])))]
                    self.cfg_cache[k] = ((fs[-1].name, n["name"]), [self._prep(c) for c in ch])
                out += self.cfg_cache[k][1]
        for k in set(self.cfg_cache) - live:
            self.cfg_cache.pop(k)
        return out

    @staticmethod
    def _prep(it: dict) -> dict:
        tf = Counter(toks(it["text"]))
        for w in toks(it["title"]):
            tf[w] += 2
        for w in toks(it.get("keys", "")):
            tf[w] += 3
        return {**it, "tf": tf, "len": sum(tf.values()) or 1}

    def build(self) -> None:
        tok = A.F.CTX_USER.set(None)                    # 색인은 전체 자료로 만들고, 찾을 때 사용자 권한으로 거름
        try:
            with self.lock:      # 여러 사람이 동시에 물어도 한 번만 다시 만듦
                self._build()
        finally:
            A.F.CTX_USER.reset(tok)

    def _build(self) -> None:
        now = time.time()
        if self.stamp is not None and now - self.checked < 3:
            return
        st = self._stamp()
        self.checked = now
        if st == self.stamp:
            return
        items = [self._prep(x) for x in _base()]
        for p in DOCS.glob("*.json"):
            d = A.jread(p, None)
            if not isinstance(d, dict):
                continue
            for i, c in enumerate(_split(d.get("text", ""))):
                items.append(self._prep({"id": f"doc:{d['id']}#{i}", "kind": "doc", "title": d["name"], "text": c, "t": str(d.get("t", ""))}))
        for r in _records():
            r["title"], text = scrub(r["title"]), scrub(r["text"])
            for i, c in enumerate(_split(text)[:6]):
                items.append(self._prep({**r, "id": f"{r['id']}#{i}" if i else r["id"], "text": c}))
        items += self._configs()
        df = Counter()
        for it in items:
            df.update(it["tf"].keys())
        self.items, self.df = items, df
        self.avg = sum(x["len"] for x in items) / max(1, len(items))
        self.stamp = st

    def search(self, q: str, k: int = 6, tid: str = "", kinds: set | None = None, extra: str = "", hint: str = "") -> list[dict]:
        may = A.F.allowed_topos(A.F.CTX_USER.get())
        self.build()
        qt = Counter({w: 1.3 if w[0] < "가" else 1.0 for w in toks(q)})   # 프로토콜 · 명령 이름(영문)이 조사보다 중요
        for w in toks(extra):                      # 용어 사전에서 온 말
            qt[w] = max(qt[w], 0.9)
        if not qt or not self.items:
            return []
        N, out = len(self.items), []
        idf = {w: math.log(1 + (N - self.df.get(w, 0) + 0.5) / (self.df.get(w, 0) + 0.5)) for w in qt}
        top = sum(sorted((idf[w] * qt[w] for w in qt if self.df.get(w)), reverse=True)[:8]) or 1
        past = bool(re.search(r"지난|예전|전에|과거|그때|저번|이력|사례", q))
        confq = bool(re.search(r"설정|config|콘피그|interface|인터페이스|acl|vlan \d|걸려", q, re.I))
        mk = makers(q) or makers(hint)
        ask = "sym" if ASK_SYM.search(q) else "cfg" if ASK_CFG.search(q) else "what" if ASK_WHAT.search(q) else ""
        for it in self.items:
            if kinds and it["kind"] not in kinds:
                continue
            if may is not None and (it.get("tid") not in may if it.get("tid") else it["kind"] in ("inc", "case", "chg", "note", "cfg")):
                continue
            if it.get("tid") and tid and it["tid"] != tid:
                continue
            s = 0.0
            for w, qw in qt.items():
                f = it["tf"].get(w)
                if f:
                    s += qw * idf[w] * f * 2.2 / (f + 1.2 * (0.35 + 0.65 * it["len"] / self.avg))
            if s <= 0:
                continue
            kd = it["kind"]
            s *= 1.35 if past and kd in ("inc", "case", "chg", "note") else 1.0
            s *= 0.45 if kd == "cfg" and not confq else 1.0
            s *= 1.15 if kd in ("inc", "doc") else 1.0
            if kd == "base":      # 물어본 장비의 항목을 먼저, 다른 제조사 항목은 뒤로
                m = it["mk"]
                s *= _want(it["id"][5:], ask)
                s *= (1.35 if m & mk else 0.45 if m else 0.9) if mk else (0.6 if m & OTHER else 0.82 if m else 1.0)
            out.append((s, it))
        out.sort(key=lambda x: -x[0])
        res, per = [], Counter()
        for s, it in out:
            rel = s / (top * 1.6)
            if rel < 0.16 or (res and s < res[0]["raw"] * 0.5):      # 겨우 겹치는 자료는 넣지 않음 (엉뚱한 근거 방지)
                break
            src = it["id"].split("#")[0]
            if per[src] >= 2:
                continue
            per[src] += 1
            res.append({x: it[x] for x in ("id", "kind", "title", "text", "ref") if x in it} | {"t": it.get("t", ""), "view": it.get("view", ""), "node": it.get("node", ""), "score": round(min(1, rel), 3), "raw": s})
            if len(res) >= k:
                break
        return res


IDX = Index()


def eval_questions() -> list[dict]:
    return json.loads((KDIR / "eval.json").read_text(encoding="utf-8"))["questions"]


def stats() -> dict:
    IDX.build()
    c = Counter(x["kind"] for x in IDX.items)
    return {"total": len(IDX.items), "kinds": [{"kind": k, "name": KIND[k], "n": c.get(k, 0)} for k in KIND if k not in ("lib", "screen")]}
