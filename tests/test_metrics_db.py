"""SNMP 수치 저장소 시험. 실행: python tests/test_metrics_db.py (pytest 없이 동작)"""
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import metrics_db as M  # noqa: E402

fails = 0


def check(name, cond):
    global fails
    print(("PASS " if cond else "FAIL ") + name)
    fails += 0 if cond else 1


def snap(t, cpu=5, mem=10.0, up=1000.0, ifs=None):
    return {"t": t, "cpu": cpu, "mem": mem, "uptime_s": up,
            "ifs": ifs if ifs is not None else {"Et0/0": {"oper": "up", "in_bps": 800, "out_bps": 0, "err_per_min": 0.0, "util_pct": 0.0, "mbps": 10, "junk": None}}}


with tempfile.TemporaryDirectory() as d:
    path = Path(d) / "m.db"
    M.init(path)
    now = time.time()
    for i in range(300):
        M.insert("t1", "n1", snap(now - (300 - i) * 60, cpu=i % 100))
    M.insert("t1", "n2", snap(now - 10, cpu=None, mem=None))
    check("행 수 301", M.stats()["rows"] == 301)
    check("recent 240개, 오래된 것부터", len(M.recent("t1", "n1", 240)) == 240 and M.recent("t1", "n1", 240)[0]["t"] < M.recent("t1", "n1", 240)[-1]["t"])
    check("recent 마지막이 가장 최근", M.recent("t1", "n1", 1)[0]["cpu"] == 299 % 100)
    check("값이 없는 항목은 None", M.recent("t1", "n2", 1)[0]["cpu"] is None)
    h = M.history("t1", "n1", now - 3600, with_ifs=True)
    check("history 1시간 = 60개 안팎", 58 <= len(h) <= 61)
    check("ifs 에서 알 수 없는 키와 None 제외", h[0]["ifs"]["Et0/0"] == {"oper": "up", "in_bps": 800, "out_bps": 0, "err_per_min": 0.0, "util_pct": 0.0})
    check("limit 적용 (최근 것만)", len(M.history("t1", "n1", 0, limit=5)) == 5 and M.history("t1", "n1", 0, limit=5)[-1]["cpu"] == 299 % 100)
    check("nodes 목록", sorted(M.nodes()) == [("t1", "n1"), ("t1", "n2")])
    # 재시작 흉내: 닫고 다시 열어도 남아 있음
    M.close()
    M.init(path)
    check("다시 열어도 값 유지", M.stats()["rows"] == 301)
    # 보존 기간
    M.insert("t1", "n1", snap(now - 40 * 86400))
    check("보존 14일: 오래된 1행만 삭제", M.prune(14) == 1 and M.stats()["rows"] == 301)
    check("삭제 후 최근 값은 그대로", len(M.history("t1", "n1", 0, limit=9999)) == 300)
    check("장비 삭제", M.delete_node("t1", "n2") == 1 and M.nodes() == [("t1", "n1")])
    check("파일 권한 600 (POSIX)", sys.platform.startswith("win") or (path.stat().st_mode & 0o777) == 0o600)
    M.close()
    check("닫은 뒤 호출해도 예외 없음", M.recent("t1", "n1") == [] and M.prune(1) == 0)

print("실패", fails)
sys.exit(1 if fails else 0)
