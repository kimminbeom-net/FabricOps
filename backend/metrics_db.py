"""수치 저장소 (SQLite, 표준 라이브러리만 사용).

두 가지를 data/metrics.db 에 쌓아 두어 서버를 다시 켜도 이력이 남게 한다.
  samples : SNMP 로 수집한 값 (보존 기간은 SNMP 설정의 retention_days)
  status  : 지도의 상태와 응답 지연 이력 (장비당 1분에 한 줄, 기본 48시간 보관)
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

CREATE TABLE IF NOT EXISTS status (
    t     REAL NOT NULL,         -- 기록 시각 (epoch 초)
    tid   TEXT NOT NULL,
    nid   TEXT NOT NULL,
    lat   REAL,                  -- 응답 지연 (ms)
    cpu   REAL,
    mem   REAL,
    state TEXT                   -- up / down / warn 등
);
CREATE INDEX IF NOT EXISTS ix_status_node_t ON status (tid, nid, t);
CREATE INDEX IF NOT EXISTS ix_status_t ON status (t);
"""

STATUS_KEEP_H = 48                                   # 지도 그래프는 24시간이지만 여유를 두고 보관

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
        return {"rows": 0, "bytes": 0, "status_rows": 0}
    with _LOCK:
        rows = _CONN.execute("SELECT COUNT(*) FROM samples").fetchone()[0]
        srows = _CONN.execute("SELECT COUNT(*) FROM status").fetchone()[0]
    size = _PATH.stat().st_size if _PATH and _PATH.exists() else 0
    return {"rows": rows, "bytes": size, "status_rows": srows}


# ---------------------------------------------------------------- 지도의 상태 이력

def status_insert_many(rows: list) -> None:
    """rows: [(t, tid, nid, lat, cpu, mem, state), ...] 를 한 번에 저장"""
    if _CONN is None or not rows:
        return
    with _LOCK:
        _CONN.executemany("INSERT INTO status (t, tid, nid, lat, cpu, mem, state) VALUES (?,?,?,?,?,?,?)", rows)
        _CONN.commit()


def status_recent(hours: float = 24, per_node: int = 1440) -> dict:
    """{(tid, nid): [[t, lat, cpu, mem, state], ...]} 오래된 것부터. 서버를 켤 때 메모리 이력을 채우는 데 쓴다."""
    if _CONN is None:
        return {}
    cut = time.time() - hours * 3600
    with _LOCK:
        cur = _CONN.execute("SELECT t, tid, nid, lat, cpu, mem, state FROM status WHERE t>=? ORDER BY tid, nid, t", (cut,))
        data = cur.fetchall()
    out: dict = {}
    for t, tid, nid, lat, cpu, mem, state in data:
        out.setdefault((tid, nid), []).append([int(t), lat, cpu, mem, state])
    return {k: v[-per_node:] for k, v in out.items()}


def status_prune(hours: float = STATUS_KEEP_H) -> int:
    if _CONN is None:
        return 0
    cut = time.time() - hours * 3600
    with _LOCK:
        n = _CONN.execute("DELETE FROM status WHERE t<?", (cut,)).rowcount
        _CONN.commit()
    return n


def tid_delete(tid: str) -> None:
    """고객사 자료를 완전히 지울 때: 지운 자리도 0 으로 덮어 파일에 남지 않게"""
    if _CONN is None:
        return
    with _LOCK:
        _CONN.execute("PRAGMA secure_delete=ON")
        _CONN.execute("DELETE FROM samples WHERE tid=?", (tid,))
        _CONN.execute("DELETE FROM status WHERE tid=?", (tid,))
        _CONN.commit()
        _CONN.execute("PRAGMA secure_delete=OFF")


def status_delete(tid: str, nid: str | None = None) -> int:
    """토폴로지(또는 그 안의 장비 하나)를 지울 때 이력도 같이 지운다."""
    if _CONN is None:
        return 0
    with _LOCK:
        if nid is None:
            n = _CONN.execute("DELETE FROM status WHERE tid=?", (tid,)).rowcount
        else:
            n = _CONN.execute("DELETE FROM status WHERE tid=? AND nid=?", (tid, nid)).rowcount
        _CONN.commit()
    return n
