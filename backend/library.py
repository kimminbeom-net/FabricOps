"""FabricOps AI · 제조사 공식 문서 보관함

data/assist/library/<제조사>/<제품 · 버전>/파일.pdf 를 읽어 SQLite 전문 검색(FTS5)에 넣는다. 수만 쪽도 메모리에 올리지 않고 찾는다.
인터넷에서 문서를 긁어 오지 않는다. 관리자가 직접 받은 파일만 넣는다 (제조사 이용 약관 때문).
한국어 질문은 영어 검색어로도 바꿔 찾고, 답에는 문서 이름과 쪽 번호가 붙는다.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import math
import os
import re
import shutil
import sqlite3
import sys
import threading
import time
from collections import Counter
from pathlib import Path

import app as A
import kb as K

LIB = K.ADIR / "library"
TMP = K.ADIR / "tmp"
DB = K.ADIR / "library.db"
for _d in (LIB, TMP):
    _d.mkdir(parents=True, exist_ok=True)
EXTS = {".pdf", ".txt", ".md", ".html", ".htm"}
MAX_FILE = 2048 * 1024 * 1024        # 서버 폴더에 직접 넣는 파일
MAX_UP = 400 * 1024 * 1024           # 화면에서 올리는 파일
MIN_FREE = 1024 ** 3
PIECE = 1100
PARSE_SEC = 3 * 3600
NAME_RX = re.compile(r"[^\w .()\[\]+,&·\-]", re.U)
LOCK = threading.Lock()
JOB: dict = {"on": False, "file": "", "p": 0, "n": 0, "left": 0, "again": False}
EN_STOP = set("the a an and or of to in on for is are be by with as at from this that it its if you your can will when not use using used how what which into than then these those may must should do does".split())


# ---------------------------------------------------------------- 저장소
def _con() -> sqlite3.Connection:
    c = sqlite3.connect(DB, timeout=30)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA journal_mode=WAL")
    return c


def _init():
    with _con() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS files(id INTEGER PRIMARY KEY, rel TEXT UNIQUE, vendor TEXT, product TEXT, name TEXT, size INTEGER, mtime INTEGER,
          pages INTEGER DEFAULT 0, pieces INTEGER DEFAULT 0, state TEXT DEFAULT 'wait', why TEXT DEFAULT '', t TEXT);
        CREATE TABLE IF NOT EXISTS pieces(id INTEGER PRIMARY KEY, fid INTEGER, page INTEGER, sec TEXT, body TEXT);
        CREATE INDEX IF NOT EXISTS ix_pieces_f ON pieces(fid);
        CREATE VIRTUAL TABLE IF NOT EXISTS ft USING fts5(head, body, tokenize="unicode61 tokenchars '_'");
        """)


_init()
with _con() as _c:      # 앞 버전에서 만든 목록에 칸 추가
    _have = {r["name"] for r in _c.execute("PRAGMA table_info(files)")}
    for _n in ("sha", "auto"):
        if _n not in _have:
            _c.execute(f"ALTER TABLE files ADD COLUMN {_n} TEXT DEFAULT ''")


# ---------------------------------------------------------------- 첫 장으로 제조사 · 제품 · 제목 알아내기
V = r"(\d{1,2}(?:\.\d{1,2}){0,2})(?:\.?x|\(x\))?"
MACHINE = re.compile(r"(?=.*(?:[\d_]|-.*-))[a-z0-9_.\-]+( ?\(\d+\))?")      # b_1718_sec_9300_cg, 13699-29 처럼 사람이 짓지 않은 이름


OWN = [(r"(?i)\bSD-WAN\b", "SD-WAN"), (r"(?i)\bAPIC\b|\bCisco ACI\b", "ACI"), (r"(?i)Identity Services Engine", "ISE"), (r"(?i)Management Center|Threat Defense|\bFirepower\b", "Secure Firewall FMC"),
       (r"(?i)Firewall ASA|\bASA (?:Series|Firewall)|Adaptive Security Appliance", "ASA"), (r"(?i)Catalyst Center|DNA Center", "Catalyst Center")]


def _title(t: str) -> str:
    t = re.sub(r"\s+", " ", t).strip(" ,|-·")
    return safe_name(re.sub(r"(?i)^cisco (?=\w+ .*guide)", "", t), 100)


def classify(head: str, meta: str, stem: str) -> dict:
    """{vendor, product, name}. 확실하지 않은 칸은 비움"""
    first = re.sub(r"\s+", " ", head[:2500])
    low = (meta + " " + first).lower()
    mt = meta.strip() if len(meta.strip()) >= 12 and not re.search(r"(?i)microsoft|untitled|\.docx?$|please read", meta) else ""      # 믿을 만한 문서 정보의 제목
    # 책 제목: 'Something Guide, Cisco IOS XE 17.18.x (Catalyst 9300 Switches)' 처럼 한 줄 또는 여러 줄에 걸친 첫 제목
    m = re.search(r"(?i)((?:(?:Layer [23](?:/3)?|[A-Z][\w/\-]*)[ ,:]+(?:(?:and|of|for|the|in|to|a|with|over) )*){0,14}(?:Configuration Guide|Troubleshooting Guide|Reference|Administration Guide|Administrator Guide|Redundancy Guide|Deployment Guide|Design Guide|Command Reference))((?:,? (?:Cisco )?(?:IOS XE|Release|NX-OS)[^\n]{0,60})?)", mt or first)
    book, tail = (m.group(1), m.group(2)) if m else ("", "")
    ctx = f"{book} {tail} {meta} {first[:700]}"
    vendor = product = ""
    if re.search(r"vmware by broadcom|broadcom|\bvmware\b", low[:3000]) and not re.search(r"cisco (nexus|ios|catalyst|systems)", low[:1200]):
        vendor = "Broadcom"
        for rx, nm in ((r"VMware Cloud Foundation (?:\(VCF\) )?" + V, "VCF"), (r"VMware vSphere Foundation " + V, "vSphere Foundation"), (r"vSAN " + V, "vSAN"), (r"NSX " + V, "NSX"), (r"vDefend (?:Firewall )?" + V, "vDefend"), (r"vSphere " + V, "vSphere"), (r"ESXi? " + V, "ESX")):
            x = re.search(rx, ctx)
            if x:
                product = f"{nm} {x.group(1)}"
                break
    elif "cisco" in low or re.search(r"\bnx-os\b|\bios xe\b|\bcatalyst (?:\d|switch)|\bwith asa\b", low):
        vendor = "Cisco"
        nx = re.search(r"(?i)nexus (\d)000", ctx)
        cat = re.search(r"(?i)catalyst (\d{4}[A-Z]?)(?:[^()]{0,40}(?:switch|wireless|controller|series))", ctx)
        xe = re.search(r"(?i)IOS XE (?:[A-Z][a-z]+ )?" + V, ctx)
        rel = re.search(r"(?i)Release " + V, ctx)
        own = next((nm for rx, nm in OWN if re.search(rx, book + " " + meta)), "")      # 책 제목에 제품 이름이 있으면 그것이 우선
        if own:
            v = re.search(r"(?i)(?:Guide|Reference),? (?:.{0,45}?Release |Version )?" + V, ctx)
            product = own + (f" {v.group(1)}" if v else "")
        elif nx:
            product = f"Nexus {nx.group(1)}000 NX-OS" + (f" {rel.group(1)}" if rel else "")
        elif cat:
            product = f"Catalyst {cat.group(1)} IOS XE" + (f" {xe.group(1)}" if xe else "")
        elif xe:
            product = f"IOS XE {xe.group(1)}"
        else:
            product = "기술 문서"
    name = _title(book)
    if vendor == "Cisco" and name:
        name = re.sub(r"(?i)^(cisco )?(nexus \d000 (series )?(nx-os )?|catalyst \d{4}\w? series )", "", name).strip(" ,") or name
        name = re.sub(r"^(Series )(NX-OS )?", "", name) or name
    if vendor == "Broadcom" and not name:
        name = f"VMware {product}" if product else ""
    if not name and mt and re.fullmatch(r"[A-Za-z0-9_.\-]+", stem):      # 13699-29, ref-cli 처럼 내려받은 그대로의 이름이면 문서 정보의 제목
        name = _title(mt)
    if not name and not MACHINE.fullmatch(stem) and len(stem) >= 4:      # 사람이 지은 파일 이름이 있으면 그것이 가장 알아보기 쉬움
        name = safe_name(re.sub(r"[_]+", " ", stem), 100)
    if not name:      # 제목 형식이 다른 기술 문서: 문서 정보의 제목, 없으면 첫 줄
        ln = next((x.strip() for x in head.split("\n") if 12 <= len(x.strip()) <= 110 and re.search(r"[A-Za-z가-힣]{4}", x)), "")
        name = _title(mt or ln)
    return {"vendor": vendor, "product": product, "name": name if len(name) >= 5 else safe_name(stem, 100)}


def _stem(w: str) -> str:
    """아주 가벼운 영어 어미 떼기 (neighbors=neighbor, configuring≈configure). 명령 · 숫자가 섞인 말은 그대로"""
    if not w.isascii() or not w.isalpha() or len(w) < 5:
        return w
    for a, b in (("ations", ""), ("ation", ""), ("ating", ""), ("ated", ""), ("ates", ""), ("ate", ""), ("ions", ""), ("ion", ""), ("ies", "y"), ("ings", ""), ("ing", ""), ("ed", ""), ("es", ""), ("s", ""), ("e", "")):
        if w.endswith(a) and len(w) - len(a) >= 4 and not (a == "s" and w.endswith("ss")):
            return w[:-len(a)] + b
    return w


def terms(s: str) -> list[str]:
    return [re.sub(r"[^0-9a-z가-힣]", "_", _stem(w)) for w in K.toks(s) if w not in EN_STOP]


# ---------------------------------------------------------------- 한국어 질문 → 영어 검색어
_KE: list | None = None


def ko_en(q: str) -> list[str]:
    out: list = []
    for g in ko_groups(q):
        out += [w for w in g if w not in out]
    return out


def ko_groups(q: str) -> list[list[str]]:
    """우리말 하나가 영어 여러 말로 풀리면 한 묶음 (같은 뜻이 겹쳐 점수가 부풀지 않게 묶음마다 셈)"""
    global _KE
    if _KE is None:
        _KE = sorted(K._parse_gloss1((K.KDIR / "ko_en.txt").read_text(encoding="utf-8")), key=lambda x: -len(x[0]))
    out, low = [], q
    for a, b in _KE:
        if a in low:
            out.append(b.split())
            low = low.replace(a, " ")
    return out


# ---------------------------------------------------------------- 넣기
def safe_name(s: str, n: int = 80) -> str:
    s = NAME_RX.sub(" ", str(s or "")).strip(" .")
    return re.sub(r"\s+", " ", s)[:n].strip(" .")


def _files_on_disk() -> dict:
    out = {}
    for root, ds, fs in os.walk(LIB, followlinks=False):
        ds[:] = [d for d in ds if not d.startswith(".") and not (Path(root) / d).is_symlink()]
        for f in fs:
            p = Path(root) / f
            if p.suffix.lower() in EXTS and not f.startswith(".") and not p.is_symlink():
                st = p.stat()
                out[p.relative_to(LIB).as_posix()] = (st.st_size, int(st.st_mtime))
    return out


def _drop(c: sqlite3.Connection, fid: int) -> None:
    c.execute("DELETE FROM ft WHERE rowid IN (SELECT id FROM pieces WHERE fid=?)", (fid,))
    c.execute("DELETE FROM pieces WHERE fid=?", (fid,))


def sync() -> int:
    """폴더와 목록 맞추기 → 읽어야 할 파일 수"""
    disk = _files_on_disk()
    with LOCK, _con() as c:
        have = {r["rel"]: r for r in c.execute("SELECT * FROM files")}
        for rel in set(have) - set(disk):
            _drop(c, have[rel]["id"])
            c.execute("DELETE FROM files WHERE id=?", (have[rel]["id"],))
        for rel, (sz, mt) in disk.items():
            r = have.get(rel)
            if r and (r["size"], r["mtime"]) == (sz, mt):
                if r["state"] == "read":      # 읽다가 서버가 꺼진 파일은 다시
                    c.execute("UPDATE files SET state='wait' WHERE id=?", (r["id"],))
                continue
            ps = rel.split("/")
            auto = "1" if len(ps) == 1 else ""      # 폴더 없이 넣은 문서는 읽은 뒤에 첫 장을 보고 분류
            v = (ps[0] if len(ps) > 1 else "분류 전", " ".join(ps[1:-1]), Path(ps[-1]).stem)
            if r:
                _drop(c, r["id"])
                c.execute("UPDATE files SET size=?,mtime=?,state='wait',why='',pages=0,pieces=0 WHERE id=?", (sz, mt, r["id"]))
            else:
                c.execute("INSERT INTO files(rel,vendor,product,name,size,mtime,t,auto) VALUES(?,?,?,?,?,?,?,?)", (rel, *v, sz, mt, A.now_iso(), auto))
        return c.execute("SELECT count(*) FROM files WHERE state='wait'").fetchone()[0]


def _pieces(path: Path):
    """쪽별 글자 → 검색 조각. 같은 소제목은 쪽이 넘어가도 이어 붙임"""
    cur, page, sec, end, at = "", 0, "", {}, 0
    with path.open(encoding="utf-8") as f:
        for ln in f:
            j = json.loads(ln)
            if j.get("end"):
                end = j
                break
            if j["s"] != sec or not cur or (j["p"] != at and (not sec or len(cur) > 500)):      # 쪽이 바뀌면 되도록 끊어 쪽 번호를 맞춤
                if len(cur) > 60:
                    yield page, sec, cur, None
                cur, page, sec = "", j["p"], j["s"]
            at = j["p"]
            for x in j["t"].split("\n"):
                while len(x) > PIECE:
                    x, rest = x[:PIECE], x[PIECE:]
                    yield j["p"], sec, x, None
                    x = rest
                if len(cur) + len(x) > PIECE:
                    yield page, sec, cur, None
                    cur, page = "", j["p"]
                cur += ("\n" if cur else "") + x
    if len(cur) > 20:
        yield page, sec, cur, None
    yield 0, "", "", end


async def _parse(row: dict) -> None:
    src, out = LIB / row["rel"], TMP / f"p{row['id']}.jsonl"
    err, proc = "", None
    try:
        if src.stat().st_size > MAX_FILE:
            raise ValueError(f"파일이 너무 큽니다 ({MAX_FILE // 1024 ** 3}GB 이하)")
        sha = await asyncio.to_thread(_sha, src)
        same = await asyncio.to_thread(_same, row["id"], sha)
        if same:
            await asyncio.to_thread(_mark, row["id"], "dup", f"'{same}' 와 같은 파일이라 넣지 않았습니다")
            return
        proc = await asyncio.create_subprocess_exec(sys.executable, "-I", str(Path(__file__).parent / "docparse.py"), str(src), str(out),
                                                    stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
                                                    env={k: v for k, v in os.environ.items() if k.upper() in ("PATH", "SYSTEMROOT", "TEMP", "TMP", "HOME", "LANG", "VIRTUAL_ENV")})

        async def watch():
            nonlocal err
            async for ln in proc.stdout:
                try:
                    j = json.loads(ln)
                except ValueError:
                    continue
                if "err" in j:
                    err = j["err"]
                else:
                    JOB.update(p=j["p"], n=j["n"])
            await proc.wait()
        await asyncio.wait_for(watch(), PARSE_SEC)
        if proc.returncode:
            raise ValueError("암호가 걸린 PDF 입니다" if "암호" in err else "파일을 읽지 못했습니다. 깨졌거나 지원하지 않는 형식입니다")
        await asyncio.to_thread(_store, row["id"], row, out)
    except asyncio.TimeoutError:
        await asyncio.to_thread(_mark, row["id"], "fail", "읽는 데 너무 오래 걸려 멈췄습니다. 문서를 나눠서 넣으세요")
    except ValueError as e:
        print("library", row["name"], err or e)
        await asyncio.to_thread(_mark, row["id"], "fail", str(e))
    except Exception as e:
        print("library", row["name"], type(e).__name__, str(e)[:200])
        await asyncio.to_thread(_mark, row["id"], "fail", f"읽는 중 오류 ({type(e).__name__})")
    finally:
        if proc and proc.returncode is None:
            proc.kill()
            await proc.wait()
        out.unlink(missing_ok=True)


def _sha(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        while b := f.read(1 << 20):
            h.update(b)
    return h.hexdigest()


def _same(fid: int, sha: str) -> str:
    with LOCK, _con() as c:
        c.execute("UPDATE files SET sha=? WHERE id=?", (sha, fid))
        r = c.execute("SELECT name FROM files WHERE sha=? AND id<>? AND state='ok'", (sha, fid)).fetchone()
        return r["name"] if r else ""


def _last(path: Path) -> dict:
    """결과 파일의 마지막 줄 (쪽수 · 첫 장)"""
    with path.open("rb") as f:
        f.seek(max(0, path.stat().st_size - 200_000))
        t = f.read().decode("utf-8", "ignore").strip().split("\n")[-1]
    try:
        return json.loads(t)
    except ValueError:
        return {}


def _mark(fid: int, st: str, why: str = "") -> None:
    with LOCK, _con() as c:
        c.execute("UPDATE files SET state=?, why=? WHERE id=?", (st, why, fid))


def _store(fid: int, row: dict, path: Path) -> None:
    info = _last(path)
    c0 = classify(info.get("head", ""), info.get("meta", ""), row["name"])
    if row.get("auto"):
        row = {**row, "vendor": c0["vendor"] or "기타", "product": c0["product"], "name": c0["name"]}
    elif MACHINE.fullmatch(row["name"]) and c0["name"]:      # b_1718_sec_9300_cg 같은 파일 이름은 책 제목으로
        row = {**row, "name": c0["name"]}
    head0 = " ".join(terms(f"{row['vendor']} {row['product']} {row['name']}"))
    n, end = 0, {}
    with LOCK, _con() as c:
        if not c.execute("SELECT 1 FROM files WHERE id=?", (fid,)).fetchone():
            return            # 읽는 사이에 지운 문서
        _drop(c, fid)
        for page, sec, body, e in _pieces(path):
            if e is not None:
                end = e
                break
            cur = c.execute("INSERT INTO pieces(fid,page,sec,body) VALUES(?,?,?,?)", (fid, page, sec[:200], body))
            c.execute("INSERT INTO ft(rowid,head,body) VALUES(?,?,?)", (cur.lastrowid, head0 + " " + " ".join(terms(sec)), " ".join(terms(body))))
            n += 1
        few = end.get("chars", 0) < 40 * max(1, end.get("pages", 1))
        c.execute("UPDATE files SET vendor=?,product=?,name=?,state=?,why=?,pages=?,pieces=?,t=? WHERE id=?",
                  (row["vendor"], row["product"], row["name"], "fail" if not n else "ok", "글자가 없는 스캔 문서입니다. 글자를 선택할 수 있는 PDF 를 넣으세요" if not n else "글자가 적은 문서입니다. 그림이나 스캔 쪽은 찾지 못합니다" if few else "", end.get("pages", 0), n, A.now_iso(), fid))


async def run() -> None:
    """기다리는 문서를 하나씩 읽음 (한 번에 하나만)"""
    if JOB["on"]:
        JOB["again"] = True
        return
    JOB["on"] = True
    try:
        while True:
            JOB["again"] = False
            await asyncio.to_thread(sync)
            while True:
                def nxt():
                    with _con() as c:
                        r = c.execute("SELECT * FROM files WHERE state='wait' ORDER BY id LIMIT 1").fetchone()
                        return (dict(r) if r else None), c.execute("SELECT count(*) FROM files WHERE state='wait'").fetchone()[0]
                r, left = await asyncio.to_thread(nxt)
                if not r:
                    break
                JOB.update(file=r["name"], p=0, n=0, left=left)
                await asyncio.to_thread(_mark, r["id"], "read")
                await _parse(r)
            if not JOB["again"]:
                break
    except Exception as e:
        print("library run", type(e).__name__, str(e)[:200])
    finally:
        JOB.update(on=False, file="", p=0, n=0, left=0)


async def loop() -> None:
    """켤 때 한 번, 그 뒤 10분마다 폴더에 새로 넣은 문서가 있는지"""
    for f in TMP.glob("*"):
        f.unlink(missing_ok=True)
    try:
        await asyncio.to_thread(pages_build)
        await asyncio.to_thread(fix_names)
    except Exception as e:
        print("library pages", type(e).__name__, str(e)[:200])
    while True:
        try:
            if await asyncio.to_thread(sync):
                await run()
        except Exception as e:
            print("library loop", type(e).__name__, str(e)[:200])
        await asyncio.sleep(600)


def listing() -> dict:
    with _con() as c:
        fs = [dict(r) for r in c.execute("SELECT id,rel,vendor,product,name,size,pages,pieces,state,why FROM files ORDER BY vendor,product,name")]
    return {"wish": wish(fs), "files": fs, "pages": sum(f["pages"] for f in fs), "pieces": sum(f["pieces"] for f in fs), "job": {k: JOB[k] for k in ("on", "file", "p", "n", "left")}, "dir": str(LIB.resolve())}


def get(fid: int) -> dict | None:
    with _con() as c:
        r = c.execute("SELECT * FROM files WHERE id=?", (fid,)).fetchone()
        return dict(r) if r else None


def remove(fid: int) -> dict | None:
    r = get(fid)
    if not r:
        return None
    p = A.inside(LIB, *r["rel"].split("/"))
    with LOCK, _con() as c:
        _drop(c, fid)
        c.execute("DELETE FROM files WHERE id=?", (fid,))
    p.unlink(missing_ok=True)
    for d in list(p.parents)[:3]:          # 비게 된 폴더 정리
        if d == LIB or LIB not in d.parents:
            break
        try:
            d.rmdir()
        except OSError:
            break
    return r


def has_docs() -> bool:
    with _con() as c:
        return c.execute("SELECT 1 FROM pieces LIMIT 1").fetchone() is not None


# ---------------------------------------------------------------- 찾기
SYM = re.compile(r"안\s*(붙|돼|되|올라|뜨|맺|보|열|나와|넘어|잡|먹|켜)|못\s|끊|멈|막|느려|느린|실패|에러|오류|장애|문제|죽|다운|루프|원인|왜|높아|높은|플래핑|드롭")
NOTES = re.compile(r"(?i)release notes|resolved issues|known issues|fixed issues|\bPR \d{7}")
FIX = re.compile(r"(?i)troubleshoot|common .{0,40}(issues|problems)|debugs?\b|recover")


def search(q: str, k: int = 3, extra: str = "", hint: str = "") -> list[dict]:
    """hint: 질문에 나온 장비의 제조사 · OS (그 제조사 문서를 먼저)"""
    en = ko_en(q)
    own = set(terms(q)) | set(terms(extra))
    grp = {w: i for i, g in enumerate(ko_groups(q)) for w in terms(" ".join(g)) if w not in own}

    def total(v: dict) -> float:      # 묶음 안에서는 가장 큰 것만 다 세고 나머지는 조금만
        by: dict = {}
        for w, x in v.items():
            by.setdefault(grp.get(w, w), []).append(x)
        return sum(max(g) + 0.3 * (sum(g) - max(g)) for g in by.values())
    W: dict = {}
    for w in terms(q):
        W[w] = max(W.get(w, 0), 1.4 if w[0] < "가" else 0.5)
    for w in terms(extra):
        W[w] = max(W.get(w, 0), 1.0)
    for w in terms(" ".join(en)):
        W[w] = max(W.get(w, 0), 0.8)
    if not W:
        return []
    ws = sorted(W, key=lambda w: -W[w])[:28]
    with _con() as c:
        N = c.execute("SELECT count(*) FROM pieces").fetchone()[0]
        if not N:
            return []
        df = {}
        for w in ws:
            df[w] = c.execute("SELECT count(*) FROM (SELECT rowid FROM ft WHERE ft MATCH ? LIMIT 20000)", (f'"{w}"',)).fetchone()[0]
        idf = {w: math.log(1 + (N - df[w] + 0.5) / (df[w] + 0.5)) * W[w] for w in ws if df[w]}
        if not idf:
            return []
        use = sorted(idf, key=lambda w: -idf[w])[:14]
        rows = c.execute("SELECT ft.rowid id, bm25(ft, 2.5, 1.0) b FROM ft WHERE ft MATCH ? ORDER BY b LIMIT 80", (" OR ".join(f'"{w}"' for w in use),)).fetchall()
        got = {r["id"]: dict(r) for r in c.execute(f"SELECT p.id,p.fid,p.page,p.sec,p.body,f.vendor,f.product,f.name,f.rel FROM pieces p JOIN files f ON f.id=p.fid WHERE p.id IN ({','.join('?' * len(rows))})", [r["id"] for r in rows])}
    tot = total(dict(sorted(((w, max(0.0, x)) for w, x in idf.items()), key=lambda t: -t[1])[:9])) or 1
    hs, qw = set(terms(hint)), {w for w in terms(q) if w.isascii()}
    sym, rel = bool(SYM.search(q)), bool(re.search(r"(?i)릴리스|릴리즈|버그|release|패치|알려진", q))
    out = []
    for r in rows:
        x = got.get(r["id"])
        if not x:
            continue
        hd, sc = set(terms(f"{x['vendor']} {x['product']} {x['name']}")), set(terms(x["sec"]))
        bd = Counter(terms(x["body"]))
        s = total({w: v * ((min(3, bd[w]) ** 0.5 if w in bd else 0) + (0.9 if w in sc else 0) + (0.35 if w in hd else 0)) for w, v in idf.items()})
        cov = total({w: v for w, v in idf.items() if w in bd or w in sc or w in hd} or {"": 0.0}) / tot
        s *= 1.8 if sym and FIX.search(f"{x['name']} {x['sec']}") and bool(qw & (sc | hd)) else 1.0      # 증상을 물으면 설정 안내보다 장애 해결 문서를 먼저
        s *= 1.12 if qw & set(terms(x["product"])) else 1.0                       # 질문에 적은 제품(ASA, ISE, vSphere …)의 문서를 먼저
        s *= 0.35 if not rel and NOTES.search(f"{x['name']} {x['sec']} {x['body'][:300]}") else 1.0      # 버전별 고친 버그 목록이 설명을 밀어내지 않게
        out.append((s * (1.25 if hs & hd else 1.0) * (0.85 if x["vendor"] == "기타" else 1.0), cov, x))
    out.sort(key=lambda x: -x[0])
    res, seen = [], set()
    for s, cov, x in out:
        if cov < 0.34 or (res and s < out[0][0] * 0.55):
            continue
        key = (x["fid"], x["sec"], x["page"])
        if key in seen:
            continue
        seen.add(key)
        ttl = " · ".join(t for t in (" ".join(t for t in (x["vendor"], x["product"]) if t), x["name"], x["sec"].split(" > ")[-1]) if t)
        res.append({"id": f"lib:{x['fid']}#{x['id']}", "kind": "lib", "title": ttl, "text": x["body"], "t": "", "view": "", "node": "", "score": round(min(1, cov), 3), "raw": s, "fid": x["fid"], "page": x["page"], "pdf": x["rel"].lower().endswith(".pdf")})
        if len(res) >= k:
            break
    return res


# ---------------------------------------------------------------- 공식 문서 색인 (PDF 가 없어도 '어느 문서 몇 쪽'을 알려 줌)
PAGES, PDB = K.KDIR / "pages.tsv", K.ADIR / "pages.db"
PLOCK = threading.Lock()
_PG: dict = {"ok": False}


def _pcon() -> sqlite3.Connection:
    c = sqlite3.connect(PDB, timeout=30)
    c.row_factory = sqlite3.Row
    return c


def pages_build() -> None:
    """낱말 색인 파일이 바뀌었을 때만 검색 표를 다시 만듦 (몇 초)"""
    with PLOCK:
        if _PG["ok"]:
            return
        sig = "v1 " + _sha(PAGES)
        with _pcon() as c:
            c.execute("CREATE TABLE IF NOT EXISTS sig(v TEXT)")
            r = c.execute("SELECT v FROM sig").fetchone()
            if not r or r["v"] != sig:
                c.executescript("DELETE FROM sig; DROP TABLE IF EXISTS pg; DROP TABLE IF EXISTS pf; CREATE TABLE pg(id INTEGER PRIMARY KEY, d INTEGER, p INTEGER, h TEXT, w TEXT); CREATE VIRTUAL TABLE pf USING fts5(h, w, tokenize=\"unicode61 tokenchars '_'\");")
                with PAGES.open(encoding="utf-8") as f:
                    for ln in f:
                        x = ln.rstrip("\n").split("\t")
                        if len(x) != 4:
                            continue
                        i = c.execute("INSERT INTO pg(d,p,h,w) VALUES(?,?,?,?)", (int(x[0]), int(x[1]), x[2], x[3])).lastrowid
                        c.execute("INSERT INTO pf(rowid,h,w) VALUES(?,?,?)", (i, " ".join(terms(x[2])), " ".join(terms(x[3]))))
                c.execute("INSERT INTO sig VALUES(?)", (sig,))
        _PG["ok"] = True


def pages_find(q: str, k: int = 3, extra: str = "", hint: str = "") -> list[dict]:
    pages_build()
    q = re.sub(r"(?i)\bftd\b", "threat defense", re.sub(r"(?i)\bfmc\b", "management center", q))      # 문서에는 줄임말이 거의 나오지 않음
    W: dict = {}
    for src, w0 in ((q, 1.4), (extra, 1.0), (" ".join(ko_en(q)), 0.8)):
        for w in terms(src):
            if w.isascii() and len(w) > 1:
                W[w] = max(W.get(w, 0), w0)
    if not any(w.isascii() and len(w) > 1 for w in terms(q + " " + extra)):      # 제품 · 기술 이름이 없는 말에는 쪽을 권하지 않음
        return []
    docs = K.manifest()
    grp = {w: i for i, g in enumerate(ko_groups(q)) for w in terms(" ".join(g)) if W.get(w) == 0.8}
    with _pcon() as c:
        N = c.execute("SELECT count(*) FROM pg").fetchone()[0] or 1
        df = {w: c.execute("SELECT count(*) FROM (SELECT rowid FROM pf WHERE pf MATCH ? LIMIT 20000)", (f'"{w}"',)).fetchone()[0] for w in list(W)[:24]}
        idf = {w: math.log(1 + N / df[w]) * W[w] for w in df if df[w]}
        if not idf:
            return []
        use = sorted(idf, key=lambda w: -idf[w])[:12]
        rows = [dict(r) for r in c.execute("SELECT pg.d,pg.p,pg.h,pg.w FROM pf JOIN pg ON pg.id=pf.rowid WHERE pf MATCH ? ORDER BY bm25(pf, 3.0, 1.0) LIMIT 150", (" OR ".join(f'"{w}"' for w in use),))]

    def total(v: dict) -> float:
        by: dict = {}
        for w, x in v.items():
            by.setdefault(grp.get(w, w), []).append(x)
        return sum(max(g) + 0.3 * (sum(g) - max(g)) for g in by.values())
    tot, qw, hs = total(idf) or 1, {w for w in terms(q) if w.isascii()}, set(terms(hint))
    sym, out = bool(SYM.search(q)), []
    core = {w for w in idf if w in qw}      # 질문에 직접 적은 기술 이름
    ct = sum(idf[w] for w in core)
    for r in rows:
        d = docs[r["d"]]
        h, w = set(terms(r["h"])), set(terms(r["w"]))
        dt = set(terms(f"{d['vendor']} {d['product']} {d['title']}"))
        cov = total({x: v for x, v in idf.items() if x in h or x in w or x in dt} or {"": 0}) / tot
        s = total({x: v * ((1.6 if x in h else 0) + (0.8 if x in w else 0) + (0.4 if x in dt else 0)) for x, v in idf.items()})
        s *= 0.7 + 0.3 * len(h & set(idf)) / max(3, len(h))      # 제목이 질문과 꼭 맞는 쪽을 먼저
        s *= (1.3 if qw & dt else 1.0) * (1.25 if hs & dt else 1.0) * (1.3 if sym and FIX.search(d["title"] + " " + r["h"]) else 1.0)
        s *= {"SD-WAN": 0.8, "가상화": 0.9, "스위치": 1.12, "장애 해결": 1.2 if sym else 1.0}.get(d["cat"], 1.0) if not qw & dt else 1.0      # 제품을 대지 않았으면 흔한 장비와 장애 해결 문서를 먼저
        ck = sum(v for x, v in idf.items() if x in core and (x in h or x in w or x in dt)) / ct if ct else 0
        if (cov >= 0.5 or ck >= 0.7) and (h | w) & set(idf):
            out.append((s, r, d))
    out.sort(key=lambda x: -x[0])
    res, per = [], Counter()
    for s, r, d in out:
        if s < out[0][0] * 0.6 or len(res) >= k:
            break
        if per[r["d"]] >= 2 or any(x["doc"] == d["id"] and abs(x["page"] - r["p"]) < 4 for x in res):
            continue
        per[r["d"]] += 1
        res.append({"doc": d["id"], "title": f"{d['vendor']} {d['product']} · {d['title']}", "page": r["p"], "words": " ".join((r["h"] or r["w"]).split()[:8]), "url": d["url"], "find": f"{d['vendor']} {d['product']} {d['title']}"})
    return res


def _known(rel: str) -> str:
    """내려받은 그대로의 파일 이름 → 공식 문서 목록의 이름표 (브라우저가 붙인 ' (1)' 은 무시)"""
    return re.sub(r"\s*\(\d+\)$", "", rel.split("/")[-1].rsplit(".", 1)[0]).lower()


def fix_names() -> int:
    """앞 버전이 첫 장을 잘못 읽어 이상한 제목이 붙은 문서를 목록의 제목으로 바로잡음 (자동으로 이름 붙인 것만)"""
    D, n = {d["id"].lower(): d for d in K.manifest()}, 0
    with LOCK, _con() as c:
        for r in c.execute("SELECT id,rel,vendor,product,name FROM files WHERE auto<>'' AND state='ok'").fetchall():
            d = D.get(_known(r["rel"]))
            if d and (r["vendor"] in ("", "기타") or len((t := set(terms(d["title"]))) & set(terms(r["name"]))) < 0.5 * len(t)):
                c.execute("UPDATE files SET vendor=?,product=?,name=? WHERE id=?", (d["vendor"], d["product"], d["title"], r["id"]))
                n += 1
    return n


def wish(files: list[dict]) -> list[dict]:
    """받으면 좋은 공식 문서 목록과 이미 넣었는지"""
    ok = [f for f in files if f["state"] == "ok"]
    drop, out = {"cisco", "releas", "seri", "vmwar", "broadcom", "x"}, []
    fs = [(set(terms(f"{f['vendor']} {f['product']} {f['name']}")), f["product"]) for f in ok]
    ids = {_known(f["rel"]) for f in ok}
    for d in K.manifest():
        t, p = set(terms(d["title"])) - drop, set(terms(d["product"])) - drop

        def same(h: set, pr: str) -> bool:
            if d["cat"] == "가상화":      # 제품 전체가 한 파일
                return p <= h
            return len(t & h) >= 0.85 * len(t) and (pr == "기술 문서" or ("Guide" not in d["title"] and len(t) >= 3) or len(p & (q := set(terms(pr)))) >= 0.5 * len(p | q))
        out.append({**d, "have": d["id"].lower() in ids or any(same(h, pr) for h, pr in fs)})
    return out


def room(size: int) -> bool:
    return shutil.disk_usage(LIB).free - size > MIN_FREE


def clean_tmp() -> None:
    for f in TMP.glob("up_*"):
        if time.time() - f.stat().st_mtime > 3600:
            f.unlink(missing_ok=True)
