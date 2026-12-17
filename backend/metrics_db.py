"""SNMP 수치 저장소 (SQLite, 표준 라이브러리만 사용).

수집한 값을 data/metrics.db 에 쌓아 두어 서버를 다시 켜도 이력이 남게 한다.
저장에 실패해도 수집과 알람은 멈추지 않는다 (호출하는 쪽에서 예외를 삼킴).
"""
from __future__ import annotations

import json
import sqlite3
import threading
import time
from pathlib import Path

_LOCK = threading.Lock()
_CONN: sqlite3.Connection | None = None
_PATH: Path | None = None

SCHEMA = """
CREATE TABLE IF NOT EXISTS samples (
    t    REAL NOT NULL,          -- 수집 시각 (epoch 초)
    tid  TEXT NOT NULL,          -- 토폴로지 id
    nid  TEXT NOT NULL,          -- 장비 id
    cpu  REAL,
    mem  REAL,
    up   REAL,                   -- sysUpTime (초)
    ifs  TEXT                    -- 인터페이스별 값 (JSON)
);
CREATE INDEX IF NOT EXISTS ix_samples_node_t ON samples (tid, nid, t);
CREATE INDEX IF NOT EXISTS ix_samples_t ON samples (t);
"""

IF_KEYS = ("oper", "in_bps", "out_bps", "err_per_min", "util_pct")


def init(path: Path) -> None:
    """DB 파일을 열고 표를 만든다. 이미 열려 있으면 닫고 다시 연다."""
    global _CONN, _PATH
    with _LOCK:
        if _CONN is not None:
            _CONN.close()
        _PATH = Path(path)
        _PATH.parent.mkdir(parents=True, exist_ok=True)
        c = sqlite3.connect(str(_PATH), check_same_thread=False, timeout=10)
        c.execute("PRAGMA journal_mode=WAL")
        c.execute("PRAGMA synchronous=NORMAL")
        c.executescript(SCHEMA)
        c.commit()
        _CONN = c
    try:                                             # 비밀이 아니지만 다른 사용자가 읽을 필요는 없음
        _PATH.chmod(0o600)
    except OSError:
        pass


def close() -> None:
    global _CONN
    with _LOCK:
        if _CONN is not None:
            _CONN.close()
            _CONN = None


def _compact_ifs(ifs: dict) -> str:
    out = {}
    for name, d in (ifs or {}).items():
        out[name] = {k: d[k] for k in IF_KEYS if d.get(k) is not None}
    return json.dumps(out, ensure_ascii=False, separators=(",", ":"))


def insert(tid: str, nid: str, snap: dict) -> None:
    if _CONN is None:
        return
    row = (float(snap["t"]), tid, nid, snap.get("cpu"), snap.get("mem"), snap.get("uptime_s"), _compact_ifs(snap.get("ifs")))
    with _LOCK:
        _CONN.execute("INSERT INTO samples (t, tid, nid, cpu, mem, up, ifs) VALUES (?,?,?,?,?,?,?)", row)
        _CONN.commit()


def recent(tid: str, nid: str, n: int = 240) -> list[dict]:
    """가장 최근 n 개 (오래된 것부터). 서버를 켤 때 메모리 이력을 복원하는 데 쓴다."""
    if _CONN is None:
        return []
    with _LOCK:
        rows = _CONN.execute("SELECT t, cpu, mem, up FROM samples WHERE tid=? AND nid=? ORDER BY t DESC LIMIT ?", (tid, nid, n)).fetchall()
    return [{"t": r[0], "cpu": r[1], "mem": r[2], "up": r[3]} for r in reversed(rows)]


def nodes() -> list[tuple[str, str]]:
    if _CONN is None:
        return []
    with _LOCK:
        return [(r[0], r[1]) for r in _CONN.execute("SELECT DISTINCT tid, nid FROM samples")]


def history(tid: str, nid: str, since: float, limit: int = 2000, with_ifs: bool = False) -> list[dict]:
    """since(epoch) 이후 값. limit 을 넘으면 가장 최근 것만 돌려준다."""
    if _CONN is None:
        return []
    cols = "t, cpu, mem, up, ifs" if with_ifs else "t, cpu, mem, up"
    with _LOCK:
        rows = _CONN.execute(f"SELECT {cols} FROM samples WHERE tid=? AND nid=? AND t>=? ORDER BY t DESC LIMIT ?", (tid, nid, since, limit)).fetchall()
    out = []
    for r in reversed(rows):
        d = {"t": r[0], "cpu": r[1], "mem": r[2], "up": r[3]}
        if with_ifs:
            d["ifs"] = json.loads(r[4]) if r[4] else {}
        out.append(d)
    return out


def prune(days: float) -> int:
    """days 일보다 오래된 값을 지우고 지운 개수를 돌려준다."""
    if _CONN is None:
        return 0
    cut = time.time() - days * 86400
    with _LOCK:
        n = _CONN.execute("DELETE FROM samples WHERE t<?", (cut,)).rowcount
        _CONN.commit()
    return n


def delete_node(tid: str, nid: str) -> int:
    """수집 대상에서 장비를 지울 때 그 장비의 저장값도 지운다."""
    if _CONN is None:
        return 0
    with _LOCK:
        n = _CONN.execute("DELETE FROM samples WHERE tid=? AND nid=?", (tid, nid)).rowcount
        _CONN.commit()
    return n


def stats() -> dict:
    if _CONN is None:
        return {"rows": 0, "bytes": 0}
    with _LOCK:
        rows = _CONN.execute("SELECT COUNT(*) FROM samples").fetchone()[0]
    size = _PATH.stat().st_size if _PATH and _PATH.exists() else 0
    return {"rows": rows, "bytes": size}
