"""FabricOps · SNMP v2c 수집기 (읽기 전용, 순수 파이썬)
- GET / GETNEXT 만 사용 (SET 은 구현하지 않음). v2c 는 커뮤니티 문자열이 평문으로 오가므로 관리망 안에서만 쓰세요. v3 는 아직 없습니다.
- 수집: sysUpTime · 인터페이스 상태/트래픽/오류 · 시스코 CPU · 메모리
- 임계값을 넘으면 알람, 그리고 '서서히 오르는 수치'는 자체 AI 에 로그 형식 이벤트(%FABRICOPS-4-CPU_ELEVATED …)로 넣어 징후 학습에 씀
- 커뮤니티 문자열은 data/snmp_secrets.json (암호화, 권한 600) 에만 저장하고 화면 · API · 감사 로그에 내보내지 않습니다
"""
from __future__ import annotations

import asyncio
import ipaddress
import json
import os
import random
import re
import struct
import time
from collections import deque
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

import app as A
import metrics_db as M
import oidcfg as OC

router = APIRouter()
CFG_FILE = A.DATA / "snmp.json"                    # 대상 장비 목록 (비밀 없음)
SEC_FILE = A.DATA / "snmp_secrets.json"            # 커뮤니티 문자열
METRICS_DB = A.DATA / "metrics.db"                 # 수집한 수치 (SQLite). 지워도 수집은 계속됨
OVERLAY = A.__dict__.setdefault("METRIC_OVERLAY", {})   # tid -> nid -> {cpu, mem, up}
HIST: dict = {}                                    # (tid, nid) -> deque 최근 지표
SNAP: dict = {}                                    # (tid, nid) -> 마지막 수집 결과
PREV: dict = {}                                    # 카운터 속도 계산용
FIRED: dict = {}                                   # 알람 중복 방지
LOCK = asyncio.Semaphore(8)


# ================================================================ BER (ASN.1) 최소 구현
def _len(n: int) -> bytes:
    if n < 0x80:
        return bytes([n])
    b = n.to_bytes((n.bit_length() + 7) // 8, "big")
    return bytes([0x80 | len(b)]) + b


def tlv(tag: int, body: bytes) -> bytes:
    return bytes([tag]) + _len(len(body)) + body


def enc_int(v: int) -> bytes:
    n = max(1, (v.bit_length() + 8) // 8) if v >= 0 else max(1, ((-v - 1).bit_length() + 8) // 8)
    return tlv(0x02, v.to_bytes(n, "big", signed=True))


def _vlq(x: int) -> bytes:
    s = [x & 0x7F]
    x >>= 7
    while x:
        s.append(0x80 | (x & 0x7F))
        x >>= 7
    return bytes(reversed(s))


def enc_oid(oid: str) -> bytes:
    p = [int(x) for x in oid.strip(".").split(".")]
    if len(p) < 2 or p[0] > 2 or (p[0] < 2 and p[1] >= 40) or min(p) < 0:
        raise ValueError("OID 형식")
    out = bytearray(_vlq(p[0] * 40 + p[1]))      # 첫 두 값은 하나로 합쳐 (2.x 는 80 이상이라 여러 바이트가 될 수 있음)
    for x in p[2:]:
        out += _vlq(x)
    return tlv(0x06, bytes(out))


def read_tlv(b: bytes, i: int) -> tuple[int, bytes, int]:
    if i + 2 > len(b):
        raise ValueError("짧은 패킷")
    tag, l = b[i], b[i + 1]
    i += 2
    if l & 0x80:
        k = l & 0x7F
        if k == 0 or k > 4 or i + k > len(b):
            raise ValueError("길이 형식")
        l = int.from_bytes(b[i:i + k], "big")
        i += k
    if i + l > len(b):
        raise ValueError("길이 초과")
    return tag, b[i:i + l], i + l


def dec_oid(body: bytes) -> str:
    if not body:
        raise ValueError("빈 OID")
    vals, v = [], 0
    for c in body:
        v = (v << 7) | (c & 0x7F)
        if not c & 0x80:
            vals.append(v)
            v = 0
    if body[-1] & 0x80:
        raise ValueError("OID 가 잘림")
    f = vals[0]
    first = [0, f] if f < 40 else [1, f - 40] if f < 80 else [2, f - 80]
    return ".".join(str(x) for x in first + vals[1:])


def dec_value(tag: int, body: bytes):
    if tag == 0x02:
        return int.from_bytes(body, "big", signed=True)
    if tag in (0x41, 0x42, 0x43, 0x46):          # Counter32 · Gauge32 · TimeTicks · Counter64 (부호 없음)
        return int.from_bytes(body, "big", signed=False)
    if tag == 0x04:
        return body
    if tag == 0x06:
        return dec_oid(body)
    if tag == 0x40 and len(body) == 4:
        return ".".join(str(x) for x in body)
    if tag == 0x05:
        return None
    if tag in (0x80, 0x81, 0x82):
        return {0x80: "noSuchObject", 0x81: "noSuchInstance", 0x82: "endOfMibView"}[tag]
    return body


def build(pdu_tag: int, rid: int, community: str, oids: list[str], extra=(0, 0)) -> bytes:
    vb = b"".join(tlv(0x30, enc_oid(o) + tlv(0x05, b"")) for o in oids)
    pdu = tlv(pdu_tag, enc_int(rid) + enc_int(extra[0]) + enc_int(extra[1]) + tlv(0x30, vb))
    return tlv(0x30, enc_int(1) + tlv(0x04, community.encode()) + pdu)      # version 1 = v2c


def parse(pkt: bytes) -> dict:
    t, body, _ = read_tlv(pkt, 0)
    if t != 0x30:
        raise ValueError("SNMP 메시지가 아님")
    t, v, i = read_tlv(body, 0)
    t2, comm, i = read_tlv(body, i)
    pt, pdu, _ = read_tlv(body, i)
    j = 0
    _, rid, j = read_tlv(pdu, j)
    _, es, j = read_tlv(pdu, j)
    _, ei, j = read_tlv(pdu, j)
    _, vbl, _ = read_tlv(pdu, j)
    out, k = [], 0
    while k < len(vbl):
        _, vb, k = read_tlv(vbl, k)
        _, o, m = read_tlv(vb, 0)
        tg, val, _ = read_tlv(vb, m)
        out.append((dec_oid(o), dec_value(tg, val), tg))
    return {"version": int.from_bytes(v, "big"), "pdu": pt, "rid": int.from_bytes(rid, "big", signed=True),
            "err": int.from_bytes(es, "big"), "eidx": int.from_bytes(ei, "big"), "vars": out}


# ================================================================ UDP 클라이언트 (GET · GETNEXT 만)
class SnmpError(Exception):
    pass


class _Proto(asyncio.DatagramProtocol):
    def __init__(self):
        self.fut: asyncio.Future | None = None
        self.rid = 0

    def datagram_received(self, data, addr):
        try:
            m = parse(data)
        except Exception:
            return
        if self.fut and not self.fut.done() and m["rid"] == self.rid:
            self.fut.set_result(m)


async def request(host: str, port: int, community, pdu_tag: int, oids: list[str], timeout: float = 2.5, retries: int = 1) -> dict:
    """community 가 글자면 v2c, 사전이면 v3 계정"""
    if isinstance(community, dict):
        import snmpv3
        return await snmpv3.request(host, port, community, pdu_tag, oids, timeout, retries)
    loop = asyncio.get_running_loop()
    last = None
    for _ in range(retries + 1):
        pr = _Proto()
        pr.rid = random.randint(1, 0x7FFFFFFE)
        tr, _ = await loop.create_datagram_endpoint(lambda: pr, remote_addr=(host, port))
        try:
            pr.fut = loop.create_future()
            tr.sendto(build(pdu_tag, pr.rid, community, oids))
            m = await asyncio.wait_for(pr.fut, timeout)
            if m["err"]:
                raise SnmpError(f"SNMP 오류 {m['err']} (index {m['eidx']})")
            return m
        except asyncio.TimeoutError:
            last = SnmpError("응답 없음 (커뮤니티 · 방화벽 · SNMP 설정 확인)")
        finally:
            tr.close()
    raise last or SnmpError("실패")


async def get(host, port, comm, oids: list[str], **kw) -> dict:
    m = await request(host, port, comm, 0xA0, oids, **kw)
    return {o: v for o, v, _t in m["vars"]}


async def walk(host, port, comm, base: str, max_rows: int = 400, **kw) -> dict:
    """GETNEXT 로 base 아래를 끝까지 (장비 부하를 줄이려고 최대 max_rows 줄)"""
    out, cur = {}, base
    pre = base + "."
    for _ in range(max_rows):
        m = await request(host, port, comm, 0xA1, [cur], **kw)
        if not m["vars"]:
            break
        o, v, _t = m["vars"][0]
        if v in ("endOfMibView", "noSuchObject") or not o.startswith(pre) or o == cur:
            break
        out[o[len(pre):]] = v
        cur = o
    return out


# ================================================================ 수집 · 계산
OIDS_SHIPPED = Path(__file__).with_name("oids.json")    # 배포본 (표준 MIB + 제조사 프로필)
OIDS_CUSTOM = A.DATA / "oids.json"                       # 사용자가 추가한 프로필 (없어도 됨)
DEFAULT_PROFILE = "cisco"                                # 프로필을 고르지 않은 기존 대상은 이것으로 동작


def oids() -> dict:
    return OC.get(OIDS_SHIPPED, OIDS_CUSTOM)


def pick(profile: str = "") -> tuple[dict, dict]:
    """(표준 OID, 장비 프로필). 설정을 못 읽거나 프로필이 없으면 SnmpError"""
    c = oids()
    std = c["standard"]
    if any(k not in std for k in OC.STD_KEYS):
        raise SnmpError("OID 설정을 읽지 못했습니다: " + "; ".join(c["warnings"][:2]))
    name = profile or DEFAULT_PROFILE
    prof = c["profiles"].get(name)
    if prof is None:
        raise SnmpError(f"OID 프로필 '{name}' 이 없습니다")
    return std, prof


def _name(b) -> str:
    return b.decode("utf-8", "replace") if isinstance(b, (bytes, bytearray)) else str(b)


def _rate(key, now, cur, bits=64):
    """카운터 두 번 사이 증가량 / 시간. 줄어들면 장비가 재시작했거나 카운터가 한 바퀴 돈 것 (한 바퀴는 32비트만 보정)"""
    p = PREV.get(key)
    PREV[key] = (now, cur)
    if not p or now <= p[0]:
        return None
    d = cur - p[1]
    if d < 0:
        if bits == 32 and p[1] > 2 ** 31:
            d += 2 ** 32
        else:
            return None
    return d / (now - p[0])


async def collect(tid: str, nid: str, tg: dict, comm) -> dict:
    host, port = tg["host"], int(tg.get("port") or 161)
    OID, prof = pick(tg.get("profile") or "")
    now = time.time()
    base = await get(host, port, comm, [OID["descr"], OID["uptime"]])
    snap = {"t": now, "descr": _name(base.get(OID["descr"], b""))[:120], "uptime_s": (base.get(OID["uptime"]) or 0) / 100.0, "ifs": {}, "errors": []}
    names = await walk(host, port, comm, OID["ifname"]) or await walk(host, port, comm, OID["ifdescr"])
    oper = await walk(host, port, comm, OID["oper"])
    inerr = await walk(host, port, comm, OID["inerr"])
    hcin = await walk(host, port, comm, OID["hcin"])
    hcout = await walk(host, port, comm, OID["hcout"])
    bits = 64
    if not hcin:
        hcin, hcout, bits = await walk(host, port, comm, OID["in32"]), await walk(host, port, comm, OID["out32"]), 32
    speed = await walk(host, port, comm, OID["speed"])
    for idx, nm in names.items():
        n = _name(nm)
        if re.match(r"(?i)^(null|lo|loopback|nu0|stack|vlan\d+$)", n) and idx not in oper:
            continue
        st = {1: "up", 2: "down"}.get(oper.get(idx), "other")
        d = {"oper": st}
        k = (tid, nid, idx)
        if idx in hcin:
            r = _rate(k + ("in",), now, hcin[idx], bits)
            d["in_bps"] = None if r is None else round(r * 8)
        if idx in hcout:
            r = _rate(k + ("out",), now, hcout[idx], bits)
            d["out_bps"] = None if r is None else round(r * 8)
        if idx in inerr:
            r = _rate(k + ("err",), now, inerr[idx], 32)
            d["err_per_min"] = None if r is None else round(r * 60, 2)
        if speed.get(idx):
            d["mbps"] = speed[idx]
            if d.get("in_bps") is not None:
                d["util_pct"] = round(100 * max(d["in_bps"], d.get("out_bps") or 0) / (speed[idx] * 1e6), 1)
        snap["ifs"][n] = d
    try:                                              # 프로필에 CPU · 메모리 OID 가 있을 때만 (없으면 건너뜀)
        cpu = await walk(host, port, comm, prof["cpu"], 8) if prof.get("cpu") else {}
        if cpu:
            snap["cpu"] = max(int(v) for v in cpu.values())
        if prof.get("memused") and prof.get("memfree"):
            mu, mf = await walk(host, port, comm, prof["memused"], 8), await walk(host, port, comm, prof["memfree"], 8)
            if mu and mf:
                u, f = sum(mu.values()), sum(mf.values())
                if u + f > 0:
                    snap["mem"] = round(100 * u / (u + f), 1)
    except SnmpError as e:
        snap["errors"].append("CPU · 메모리: " + str(e))
    return snap


# ================================================================ 임계값 · 알람 · 자체 AI 징후
def defaults() -> dict:
    return {"interval_s": 60, "cpu_warn": 85, "cpu_elev": 70, "mem_warn": 90, "mem_elev": 80, "err_warn": 30, "err_elev": 5, "util_warn": 90, "retention_days": 14}


def cfg() -> dict:
    d = A.jread(CFG_FILE, {})
    return {"settings": {**defaults(), **(d.get("settings") or {})}, "targets": d.get("targets") or {}}


def _save(c: dict):
    A.jwrite(CFG_FILE, c)


ENC = "enc:v1:"


def _secrets() -> dict:
    """커뮤니티 문자열 (복호화된 값). 평문으로 남은 옛 파일은 읽는 즉시 암호화해서 다시 저장한다"""
    raw = A.jread(SEC_FILE, {})
    if not isinstance(raw, dict):
        return {}
    f = A._fernet()
    out, plain = {}, False
    for k, v in raw.items():
        if not isinstance(v, str):
            continue
        if v.startswith(ENC):
            try:
                out[k] = f.decrypt(v[len(ENC):].encode()).decode()
            except Exception:                         # 키가 달라 풀 수 없는 값은 건너뜀 (다시 입력해야 함)
                pass
        else:
            out[k] = v
            plain = True
    if plain and f:
        try:
            _put_secrets(out)
        except Exception as e:
            print("snmp secrets migrate", e)
    return out


def _put_secrets(sec: dict) -> None:
    f = A._fernet()
    A.jwrite(SEC_FILE, {k: (ENC + f.encrypt(v.encode()).decode() if f else v) for k, v in sec.items()})
    try:
        os.chmod(SEC_FILE, 0o600)
    except OSError:
        pass


def account(tid: str, nid: str, tg: dict):
    """그 장비에 쓸 커뮤니티 문자열(v2c) 또는 v3 계정"""
    v = _secrets().get(f"{tid}/{nid}", "")
    if tg.get("ver") != "3":
        return "" if v.startswith("v3:") else v
    try:
        return json.loads(v[3:]) if v.startswith("v3:") else None
    except ValueError:
        return None


async def evaluate(tid: str, tname: str, n: dict, snap: dict, s: dict):
    nid, name = n["id"], n["name"]
    prev = SNAP.get((tid, nid))
    hist = HIST.setdefault((tid, nid), deque(maxlen=240))
    hist.append({"t": snap["t"], "cpu": snap.get("cpu"), "mem": snap.get("mem"), "up": snap["uptime_s"]})
    try:                                              # 저장에 실패해도 수집과 알람은 계속
        await asyncio.to_thread(M.insert, tid, nid, snap)
    except Exception as e:
        print("snmp store", e)
    SNAP[(tid, nid)] = snap
    ov = OVERLAY.setdefault(tid, {})
    ov[nid] = {k: v for k, v in (("cpu", snap.get("cpu")), ("mem", snap.get("mem")), ("up", int(snap["uptime_s"]))) if v is not None}

    async def level(key: str, val, elev: float, warn: float, label: str, unit: str = ""):
        if val is None:
            return
        f = FIRED.get((tid, nid, key), 0)
        if val >= warn and f < 2:
            FIRED[(tid, nid, key)] = 2
            await A.emit(tid, tname, nid, "warn", f"[SNMP] {label} {val}{unit} (기준 {warn}{unit})", name, key="snmp-" + key)
        elif val >= elev and f < 1:
            FIRED[(tid, nid, key)] = 1
            _feed(tid, nid, f"%FABRICOPS-4-{key.upper()}_ELEVATED: {label} {val}{unit} (주의 기준 {elev}{unit})")
        elif val < elev - 5 and f:
            if f == 2:
                await A.emit(tid, tname, nid, "ok", f"[SNMP] {label} 정상으로 돌아옴 ({val}{unit})", name, key="snmp-" + key)
            FIRED[(tid, nid, key)] = 0
    await level("cpu", snap.get("cpu"), s["cpu_elev"], s["cpu_warn"], "CPU", "%")
    await level("mem", snap.get("mem"), s["mem_elev"], s["mem_warn"], "메모리", "%")
    for ifn, d in snap["ifs"].items():
        await level("err_" + ifn, d.get("err_per_min"), s["err_elev"], s["err_warn"], f"{ifn} 입력 오류", "/분")
        if d.get("util_pct") is not None:
            await level("util_" + ifn, d["util_pct"], s["util_warn"] - 10, s["util_warn"], f"{ifn} 사용률", "%")
        if prev and prev["ifs"].get(ifn, {}).get("oper") == "up" and d["oper"] == "down":
            _feed(tid, nid, f"%FABRICOPS-4-IF_OPER_DOWN: {ifn} oper status up -> down (SNMP)")
    if prev and snap["uptime_s"] + 5 < prev["uptime_s"]:
        _feed(tid, nid, "%FABRICOPS-4-UPTIME_RESET: sysUpTime 이 줄어듦 (장비 재시작 의심)")


def _feed(tid: str, nid: str, msg: str):
    """수치 징후를 자체 AI 의 로그 흐름에 넣음 (장애로 세지는 않고, 징후 후보로만 쌓임)"""
    try:
        import brain as B
        B.signal(tid, nid, msg, "snmp")
        asyncio.get_running_loop().create_task(B.check_warn(tid, nid))
    except Exception as e:
        print("snmp feed", e)


async def poll_one(tid: str, tname: str, n: dict, tg: dict, s: dict) -> dict:
    comm = account(tid, n["id"], tg)
    if not comm:
        raise SnmpError("SNMP v3 계정이 없습니다" if tg.get("ver") == "3" else "커뮤니티 문자열이 없습니다")
    async with LOCK:
        snap = await collect(tid, n["id"], tg, comm)
    await evaluate(tid, tname, n, snap, s)
    return snap


async def poll_all(tid_only: str = "") -> int:
    c = cfg()
    cnt = 0
    for tid, nodes in c["targets"].items():
        if (tid_only and tid != tid_only) or not A.F.monitored(tid):
            continue
        try:
            t = A.load_topo(tid)
        except HTTPException:
            continue
        byid = {x["id"]: x for x in t["nodes"]}
        jobs = []
        for nid, tg in nodes.items():
            if tg.get("enabled", True) and nid in byid:
                jobs.append((byid[nid], tg))

        async def one(n, tg):
            try:
                await poll_one(tid, t.get("name", tid), n, tg, c["settings"])
                tg["err"] = ""
            except Exception as e:
                tg["err"] = str(e)[:120]
        await asyncio.gather(*[one(n, tg) for n, tg in jobs])
        cnt += len(jobs)
    if cnt:
        _save(c)
        for tid in OVERLAY:
            st = A.STATE.get(tid)
            if st:
                for nid, m in OVERLAY[tid].items():
                    st["metrics"].setdefault(nid, {})
                    for k, v in m.items():
                        if st["metrics"][nid].get(k) is None:
                            st["metrics"][nid][k] = v
    return cnt


def _open_store():
    """DB 를 열고, 서버를 다시 켠 뒤에도 최근 이력이 이어지도록 메모리에 복원"""
    try:
        M.init(METRICS_DB)
        for tid, nid in M.nodes():
            HIST[(tid, nid)] = deque(M.recent(tid, nid, 240), maxlen=240)
    except Exception as e:
        print("snmp store open", e)


async def snmp_loop():
    await asyncio.sleep(20)
    last_prune = 0.0
    while True:
        try:
            await poll_all()
            if time.time() - last_prune > 3600:       # 보존 기간이 지난 값은 한 시간에 한 번 정리
                last_prune = time.time()
                n = await asyncio.to_thread(M.prune, float(cfg()["settings"]["retention_days"]))
                if n:
                    print(f"snmp store: {n} 개 정리")
        except Exception as e:
            print("snmp loop", e)
        await asyncio.sleep(max(15, int(cfg()["settings"]["interval_s"])))


# ================================================================ API
def _check_host(h: str):
    try:
        ip = ipaddress.ip_address(h)
    except ValueError:
        raise HTTPException(400, "SNMP 대상은 IP 주소로 적어 주세요")
    if ip.is_link_local or ip.is_unspecified or ip.is_multicast or ip.is_reserved:
        raise HTTPException(400, f"쓸 수 없는 주소입니다 ({ip})")
    if ip.is_loopback and not A.OUT_ALLOW_LOOPBACK:
        raise HTTPException(400, "이 서버 자신(루프백)은 쓸 수 없습니다 (OUTBOUND_ALLOW_LOOPBACK=true 로 허용)")
    if ip.is_private and not ip.is_loopback and not A.OUT_ALLOW_PRIVATE:
        raise HTTPException(400, "사설 주소는 쓸 수 없습니다 (OUTBOUND_ALLOW_PRIVATE)")


def _v3_view(tid: str, nid: str, tg: dict) -> dict | None:
    a = account(tid, nid, tg) if tg.get("ver") == "3" else None
    return {k: a.get(k, "") for k in ("user", "auth", "priv")} if a else None


@router.get("/api/snmp/status")
async def api_status(req: Request, tid: str = ""):
    A.need(req)
    c = cfg()
    sec = _secrets()
    out = []
    for t_, nodes in c["targets"].items():
        if (tid and t_ != tid) or not A.F.can_topo(A.F.CTX_USER.get(), t_):
            continue
        for nid, tg in nodes.items():
            sn = SNAP.get((t_, nid)) or {}
            out.append({"tid": t_, "node": nid, "host": tg["host"], "port": tg.get("port", 161), "enabled": tg.get("enabled", True), "err": tg.get("err", ""),
                        "profile": tg.get("profile") or DEFAULT_PROFILE, "has_secret": bool(sec.get(f"{t_}/{nid}")), "ver": tg.get("ver") or "2", "v3": _v3_view(t_, nid, tg), "last": sn.get("t"), "cpu": sn.get("cpu"), "mem": sn.get("mem"),
                        "uptime_s": sn.get("uptime_s"), "descr": sn.get("descr"), "ifs": sn.get("ifs") or {}})
    return {"settings": c["settings"], "targets": out, "note": "읽기 전용입니다. 비밀번호와 커뮤니티 문자열은 저장만 하고 다시 보여 주지 않습니다. v2c 는 암호화하지 않으므로 가능하면 v3 를 쓰세요."}


@router.get("/api/snmp/profiles")
async def api_profiles(req: Request):
    """고를 수 있는 OID 프로필과, 설정 파일을 읽다가 건너뛴 항목(경고)"""
    A.need(req)
    c = oids()
    return {"default": DEFAULT_PROFILE,
            "profiles": [{"name": k, "label": v.get("label", k), "note": v.get("note", ""), "cpu": bool(v.get("cpu")), "mem": bool(v.get("memused")), "custom": bool(v.get("custom"))}
                         for k, v in c["profiles"].items()],
            "warnings": c["warnings"]}


@router.put("/api/snmp/target")
async def api_target(req: Request):
    u = A.need(req, "admin")
    b = await A.jbody(req)
    tid, nid = str(b.get("tid") or ""), str(b.get("node") or "")
    t = A.load_topo(tid)
    n = next((x for x in t["nodes"] if x["id"] == nid), None)
    if not n:
        raise HTTPException(404, "노드가 없습니다")
    host = str(b.get("host") or "").strip()
    _check_host(host)
    port = int(b.get("port") or 161)
    if not 1 <= port <= 65535:
        raise HTTPException(400, "포트")
    c = cfg()
    tg = c["targets"].setdefault(tid, {}).setdefault(nid, {})
    tg.update({"host": host, "port": port, "enabled": bool(b.get("enabled", True)), "err": ""})
    if b.get("profile"):                                # 보내지 않으면 기존 값을 그대로 둠
        pf = str(b["profile"])
        if pf not in oids()["profiles"]:
            raise HTTPException(400, f"OID 프로필 '{pf[:32]}' 이 없습니다")
        tg["profile"] = pf
    ver = "3" if str(b.get("ver") or tg.get("ver") or "2") == "3" else "2"
    if ver == "3":
        import snmpv3
        v3 = b.get("v3") if isinstance(b.get("v3"), dict) else None
        old = account(tid, nid, {"ver": "3"}) or {}
        if v3 is not None:
            for k in ("auth_key", "priv_key"):         # 비워 두면 저장된 값을 그대로 씀
                if not v3.get(k):
                    v3[k] = old.get(k, "")
            v3 = snmpv3.check(v3)
            sec = _secrets()
            sec[f"{tid}/{nid}"] = "v3:" + json.dumps(v3)
            _put_secrets(sec)
        elif not old:
            raise HTTPException(400, "SNMP v3 계정을 넣으세요")
        snmpv3.ENG.pop((host, port), None)
    tg["ver"] = ver
    comm = str(b.get("community") or "") if ver == "2" else ""
    if comm:
        if len(comm) > 64 or not re.fullmatch(r"[\x21-\x7e]+", comm):
            raise HTTPException(400, "커뮤니티 문자열 형식 (공백 없는 영문 · 숫자 · 기호, 64자 이하)")
        sec = _secrets()
        sec[f"{tid}/{nid}"] = comm
        _put_secrets(sec)
    _save(c)
    A.audit(u, "SNMP 대상 저장", f"{n['name']} {host}:{port} v{'3' if ver == '3' else '2c'} 프로필 {tg.get('profile') or DEFAULT_PROFILE}")      # 커뮤니티는 기록하지 않음
    return {"ok": True}


@router.delete("/api/snmp/target")
async def api_target_del(req: Request, tid: str, node: str):
    u = A.need(req, "admin")
    c = cfg()
    c["targets"].get(tid, {}).pop(node, None)
    _save(c)
    sec = _secrets()
    sec.pop(f"{tid}/{node}", None)
    _put_secrets(sec)
    SNAP.pop((tid, node), None)
    HIST.pop((tid, node), None)
    try:
        M.delete_node(tid, node)
    except Exception as e:
        print("snmp store delete", e)
    A.audit(u, "SNMP 대상 삭제", node)
    return {"ok": True}


@router.put("/api/snmp/settings")
async def api_settings(req: Request):
    u = A.need(req, "admin")
    b = await A.jbody(req)
    c = cfg()
    for k, lo, hi in (("interval_s", 15, 3600), ("cpu_warn", 10, 100), ("cpu_elev", 5, 100), ("mem_warn", 10, 100), ("mem_elev", 5, 100),
                      ("err_warn", 1, 100000), ("err_elev", 1, 100000), ("util_warn", 20, 100), ("retention_days", 1, 365)):
        if k in b:
            try:
                c["settings"][k] = max(lo, min(hi, float(b[k])))
            except (TypeError, ValueError):
                raise HTTPException(400, f"{k} 숫자")
    _save(c)
    A.audit(u, "SNMP 설정 변경", "")
    return c["settings"]


@router.post("/api/snmp/test")
async def api_test(req: Request):
    """저장하기 전 연결 시험: sysDescr · sysUpTime 한 번만 읽음"""
    u = A.need(req, "admin")
    A.rate(u, "snmp-test", 20)
    b = await A.jbody(req)
    host = str(b.get("host") or "").strip()
    _check_host(host)
    A.F.gate(str(b.get("tid") or ""))
    A.load_topo(str(b.get("tid") or "")) if b.get("tid") else None
    if str(b.get("ver") or "2") == "3":
        import snmpv3
        v3 = dict(b.get("v3") or {})
        old = account(str(b.get("tid") or ""), str(b.get("node") or ""), {"ver": "3"}) or {}
        for k in ("user", "auth", "priv", "auth_key", "priv_key"):
            v3[k] = v3.get(k) or old.get(k, "")
        comm = snmpv3.check(v3)
        snmpv3.ENG.pop((host, int(b.get("port") or 161)), None)
    else:
        comm = str(b.get("community") or "") or account(str(b.get("tid") or ""), str(b.get("node") or ""), {})
        if not comm:
            raise HTTPException(400, "커뮤니티 문자열을 넣으세요")
    try:
        OID, _ = pick("")
        r = await get(host, int(b.get("port") or 161), comm, [OID["descr"], OID["uptime"]])
    except SnmpError as e:
        raise HTTPException(409, str(e))
    return {"descr": _name(r.get(OID["descr"], b""))[:200], "uptime_s": (r.get(OID["uptime"]) or 0) / 100.0}


@router.post("/api/snmp/poll")
async def api_poll(req: Request):
    A.need(req, "operator")
    b = await A.jbody(req) if req.headers.get("content-length", "0") != "0" else {}
    n = await poll_all(str(b.get("tid") or ""))
    return {"polled": n}


@router.get("/api/snmp/history")
async def api_hist(req: Request, tid: str, node: str, hours: float = 0, limit: int = 2000):
    """hours=0: 메모리의 최근 값 (240개). hours>0: 저장소에서 그 시간만큼의 값 (보존 기간까지)"""
    A.need(req)
    if hours != hours:                                 # NaN
        raise HTTPException(400, "시간을 확인하세요")
    if hours <= 0:
        return {"points": list(HIST.get((tid, node), []))}
    days = float(cfg()["settings"]["retention_days"])
    hours = min(hours, days * 24)
    pts = await asyncio.to_thread(M.history, tid, node, time.time() - hours * 3600, max(1, min(limit, 20000)))
    return {"points": pts, "hours": hours}


@router.get("/api/snmp/store")
async def api_store(req: Request):
    A.need(req)
    return {**M.stats(), "retention_days": cfg()["settings"]["retention_days"]}


_open_store()                                     # 서버를 켜자마자 열어서, 첫 수집 전에도 지난 이력을 볼 수 있게 함
A.EXT_START.append(snmp_loop)
A.app.include_router(router)
