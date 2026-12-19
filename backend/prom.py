"""Prometheus 형식 내보내기 (읽기 전용).

GET /metrics 로 장비 상태와 SNMP 수치를 text/plain (exposition format 0.0.4) 로 내보낸다.
Prometheus 는 로그인 쿠키를 쓸 수 없으므로, 로그인 대신 읽기 전용 토큰으로 지킨다.

  METRICS_TOKEN  24자 이상의 임의 값. 비워 두면 이 기능은 꺼져 있고 /metrics 는 404.
  요청 헤더       Authorization: Bearer <METRICS_TOKEN>

내보내는 것은 숫자뿐이다. 장비 접속 정보, 커뮤니티 문자열, 설정은 들어 있지 않다.
"""
from __future__ import annotations

import hmac
import os

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import PlainTextResponse

import app as A
import metrics_db as M
import snmp as S

router = APIRouter()
TOKEN = os.getenv("METRICS_TOKEN", "")
MIN_LEN = 24
ENABLED = bool(TOKEN) and len(TOKEN) >= MIN_LEN
if TOKEN and not ENABLED:
    print(f"METRICS_TOKEN 이 너무 짧아 /metrics 를 켜지 않습니다 ({MIN_LEN}자 이상 필요)")


def _esc(v) -> str:
    """라벨 값에 들어갈 수 있는 \\, \", 줄바꿈을 막는다 (장비 이름은 사용자가 정하는 값)"""
    return str(v).replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n").replace("\r", "")


def _fmt(v: float) -> str:
    """정수는 정수로, 그 밖에는 반올림 없이 (예: 유닉스 시각 1797641936.78 이 1.79764e+09 로 잘리지 않게)"""
    return str(int(v)) if v.is_integer() and abs(v) < 1e15 else repr(v)


def _num(v):
    if isinstance(v, bool) or v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if f != f or f in (float("inf"), float("-inf")):
        return None
    return f


class _Out:
    def __init__(self) -> None:
        self.lines: list[str] = []
        self._seen: set[str] = set()

    def add(self, name: str, help_: str, labels: dict, value, typ: str = "gauge") -> None:
        v = _num(value)
        if v is None:
            return
        if name not in self._seen:
            self._seen.add(name)
            self.lines.append(f"# HELP {name} {help_}")
            self.lines.append(f"# TYPE {name} {typ}")
        lab = ",".join(f'{k}="{_esc(x)}"' for k, x in labels.items())
        self.lines.append(f"{name}{{{lab}}} {_fmt(v)}" if lab else f"{name} {_fmt(v)}")


def render() -> str:
    o = _Out()
    names = {}
    for t in A.all_topos():
        names[t["id"]] = {n["id"]: n.get("name", n["id"]) for n in t.get("nodes", [])}
    for tid, st in list(A.STATE.items()):
        nm = names.get(tid)
        if nm is None:                                     # 지워진 토폴로지의 남은 상태는 내보내지 않음
            continue
        for nid, s in (st.get("nodes") or {}).items():
            lab = {"topology": tid, "node": nid, "name": nm.get(nid, nid)}
            state = s.get("state")
            if state in ("up", "down"):
                o.add("fabricops_device_up", "1 if the device answers the health check, 0 if it is down", lab, 1 if state == "up" else 0)
            o.add("fabricops_device_response_ms", "Response time of the last health check in milliseconds", lab, ((st.get("metrics") or {}).get(nid) or {}).get("lat"))
    for (tid, nid), sn in list(S.SNAP.items()):
        nm = names.get(tid)
        if nm is None or nid not in nm:
            continue
        lab = {"topology": tid, "node": nid, "name": nm[nid]}
        o.add("fabricops_snmp_cpu_percent", "CPU usage read over SNMP", lab, sn.get("cpu"))
        o.add("fabricops_snmp_memory_percent", "Memory usage read over SNMP", lab, sn.get("mem"))
        o.add("fabricops_snmp_uptime_seconds", "sysUpTime read over SNMP", lab, sn.get("uptime_s"))
        o.add("fabricops_snmp_last_poll_timestamp_seconds", "Unix time of the last successful SNMP poll", lab, sn.get("t"))
        for ifn, d in (sn.get("ifs") or {}).items():
            il = {**lab, "interface": ifn}
            if d.get("oper") in ("up", "down"):
                o.add("fabricops_snmp_interface_up", "1 if ifOperStatus is up, 0 if down", il, 1 if d["oper"] == "up" else 0)
            o.add("fabricops_snmp_interface_in_bps", "Inbound traffic in bits per second", il, d.get("in_bps"))
            o.add("fabricops_snmp_interface_out_bps", "Outbound traffic in bits per second", il, d.get("out_bps"))
            o.add("fabricops_snmp_interface_errors_per_minute", "Input errors per minute", il, d.get("err_per_min"))
            o.add("fabricops_snmp_interface_utilization_percent", "Link utilization in percent", il, d.get("util_pct"))
    s = M.stats()
    o.add("fabricops_store_rows", "Rows in the metric store", {"table": "samples"}, s.get("rows"))
    o.add("fabricops_store_rows", "Rows in the metric store", {"table": "status"}, s.get("status_rows"))
    return "\n".join(o.lines) + "\n"


@router.get("/metrics")
async def metrics(req: Request):
    if not ENABLED:
        raise HTTPException(404, "not found")
    ip = (req.client.host if req.client else "?")
    got = req.headers.get("authorization", "")
    ok = got.startswith("Bearer ") and hmac.compare_digest(got[7:].encode(), TOKEN.encode())
    if not ok:
        A.rate("ip:" + ip, "metrics-auth", 30)             # 토큰 추측을 늦춤 (분당 30번까지만 응답)
        raise HTTPException(401, "bearer token required")
    return PlainTextResponse(render(), media_type="text/plain; version=0.0.4; charset=utf-8", headers={"Cache-Control": "no-store"})


A.app.include_router(router)
