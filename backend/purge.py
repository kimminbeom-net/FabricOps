"""FabricOps · 고객사 자료 완전히 지우기: 유지보수 계약이 끝난 고객사의 계정 · 설정 · 기록을 이 PC 에서 없앤다.

토폴로지만 지우면 접속 계정 · 설정 백업 · 콘솔 기록은 디스크에 그대로 남는다(실수로 지웠을 때 되살리려고). 이 모듈은 그것까지 지운다.
지우지 않는 것: 작업 기록(해시로 이어져 있어 중간을 지울 수 없음), 학습 엔진이 모은 로그, 이미 받아 둔 전체 백업 파일.
"""
from __future__ import annotations

import re
import shutil

import app as A

DIRS = ("backups", "snaps", "checkups", "visits", "history")
MAPS = ("versions.json", "checkup.json", "parts.json", "provision.json", "backup_state.json")
WORK = ("cal", "chg", "note", "net", "ipr", "inc")


def _map_drop(p, tid: str) -> int:
    v = A.jread(p, {})
    if isinstance(v, dict) and tid in v:
        v.pop(tid)
        A.jwrite(p, v)
        return 1
    return 0


def session_logs(tid: str) -> list[str]:
    """그 고객사 장비에 접속한 콘솔 기록 파일. 어느 고객사인지는 작업 기록에만 있음"""
    out = []
    for l in A.audit_rev():
        if '"log"' in l:
            try:
                r = A.json.loads(l)
            except ValueError:
                continue
            if r.get("tid") == tid and r.get("log"):
                out.append(str(r["log"]))
    return list(dict.fromkeys(out))


def wipe(tid: str) -> dict:
    """지운 것의 수. 토폴로지 파일은 부르는 쪽에서 먼저 뺌"""
    import agent as G
    import ext as E
    import metrics_db as M
    import snmp as S
    sid, n = A.safe_id(tid), {}
    logs, left = 0, []
    for name in session_logs(tid):
        try:
            p = A.inside(A.DATA / "sessions", A.safe_id(name))
        except A.HTTPException:
            continue
        if p.is_file():
            try:
                p.unlink()
                logs += 1
            except OSError:                            # 지금 열려 있는 콘솔 (Windows)
                left.append(f"sessions/{name}")
    n["콘솔 기록"] = logs
    n["폴더"] = 0
    for d in DIRS:
        p = A.inside(A.DATA / d, sid)
        if p.is_dir():
            shutil.rmtree(p, ignore_errors=True)
            n["폴더"] += 1
            if p.exists():
                left.append(f"{d}/{sid}")
    for p in (A.DATA / "trash").glob(f"{sid}.*.json"):
        if re.fullmatch(re.escape(sid) + r"\.\d+\.json", p.name):       # 'a' 를 지울 때 'a.b' 의 것을 건드리지 않게
            p.unlink()
    for f in MAPS:
        _map_drop(A.DATA / f, tid)
    c = A.jread(A.CRED_FILE, {})
    if tid in (c.get("topologies") or {}):
        c["topologies"].pop(tid)
        A.jwrite(A.CRED_FILE, c)
        n["접속 계정"] = 1
    k = A.jread(A.HOSTKEY_FILE, {})
    k2 = {x: v for x, v in k.items() if not x.startswith(tid + "|")}
    if len(k2) != len(k):
        A.jwrite(A.HOSTKEY_FILE, k2)
    sec = A.jread(S.SEC_FILE, {})
    if isinstance(sec, dict) and any(x.startswith(tid + "/") for x in sec):
        A.jwrite(S.SEC_FILE, {x: v for x, v in sec.items() if not x.startswith(tid + "/")})
    sc = S.cfg()
    if sc["targets"].pop(tid, None) is not None:
        S._save(sc)
    for box in (S.HIST, S.SNAP, S.FIRED):
        for x in [x for x in box if x[0] == tid]:
            box.pop(x, None)
    S.OVERLAY.pop(tid, None)
    if A.MAINT.pop(tid, None) is not None:
        A.jwrite(A.MAINT_FILE, A.MAINT)
    n["업무 기록"] = 0
    evs = {e.get("id") for e in A.EVENTS if e.get("tid") == tid}
    for x in WORK:
        L = E.col_all(x)
        L2 = [i for i in L if i.get("tid") != tid and not (x == "inc" and i.get("ev") in evs)]
        if len(L2) != len(L):
            E.col_save(x, L2)
            n["업무 기록"] += len(L) - len(L2)
    ev = [e for e in A.EVENTS if e.get("tid") != tid]
    if len(ev) != len(A.EVENTS):
        A.EVENTS[:] = ev
        A.EVENTS_FILE.write_text("".join(A.json.dumps(e, ensure_ascii=False) + "\n" for e in ev[-2000:]), encoding="utf-8")
    jb = G.jobs()
    old = [j for j in jb if j.get("tid") == tid]
    for j in old:
        jb.remove(j)
    if old:
        G.save_jobs()
    import askbox as AB
    n["질문함"] = AB.wipe(tid)
    us, hit = A.users(), False
    for r in us.values():
        if isinstance(r.get("topos"), list) and tid in r["topos"]:
            r["topos"], hit = [x for x in r["topos"] if x != tid], True
    if hit:
        A.jwrite(A.USERS_FILE, us)
    M.tid_delete(tid)
    A._MEMO.clear()
    if left:
        n["못 지운 것"] = left[:20]
    return n
