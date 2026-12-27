"""FabricOps · SNMP v3 (USM, RFC 3414 · 3826 · 7860). 읽기(GET · GETNEXT)만.

- 보안 수준: authPriv(인증+암호화) · authNoPriv · noAuthNoPriv. 새로 등록할 때는 authPriv 만 받는다.
- 인증: SHA-256 · SHA-512 · SHA-1 · MD5(구형), 암호화: AES-128 · AES-256(Cisco 방식 키 늘리기) · DES(구형)
- 응답의 인증 값을 확인하고, 엔진 시간이 150초 넘게 어긋난 응답은 버린다 (재전송 공격 방지).
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import os
import random
import secrets
import time

import snmp as S

AUTH = {"MD5": ("md5", 12), "SHA": ("sha1", 12), "SHA224": ("sha224", 16), "SHA256": ("sha256", 24), "SHA384": ("sha384", 32), "SHA512": ("sha512", 48)}
PRIV = {"DES": 16, "AES": 16, "AES192": 24, "AES256": 32}
ENG: dict = {}                                         # (host, port) -> {id, boots, time, at}
KEYS: dict = {}                                        # 키 만들기는 1MB 를 해시해서 느림 → 기억
REPORT = {"1.3.6.1.6.3.15.1.1.1.0": "보안 수준이 맞지 않습니다 (장비의 그룹 설정: priv 인지 확인)", "1.3.6.1.6.3.15.1.1.2.0": "시간이 맞지 않습니다",
          "1.3.6.1.6.3.15.1.1.3.0": "사용자 이름이 장비에 없습니다", "1.3.6.1.6.3.15.1.1.4.0": "엔진 ID 가 맞지 않습니다",
          "1.3.6.1.6.3.15.1.1.5.0": "인증 비밀번호나 방식(SHA · MD5)이 맞지 않습니다", "1.3.6.1.6.3.15.1.1.6.0": "암호화 비밀번호나 방식(AES · DES)이 맞지 않습니다"}
T_TIME, T_ENGINE = "1.3.6.1.6.3.15.1.1.2.0", "1.3.6.1.6.3.15.1.1.4.0"


def _h(alg: str):
    return AUTH[alg][0]


def new(name: str, data: bytes = b""):
    return hashlib.new(name, data, usedforsecurity=False)   # 구형 장비용 MD5 · SHA1 은 규격이 정한 것


def ku(alg: str, pw: str) -> bytes:
    p = pw.encode("utf-8")
    return new(_h(alg), (p * (1048576 // len(p) + 1))[:1048576]).digest()


def localize(alg: str, k: bytes, eng: bytes) -> bytes:
    return new(_h(alg), k + eng + k).digest()


def keys(u: dict, eng: bytes) -> tuple[bytes, bytes]:
    a = u.get("auth") or ""
    ck = (a, u.get("priv") or "", hashlib.sha256(f"{u.get('auth_key', '')}\0{u.get('priv_key', '')}".encode()).digest(), eng)
    if ck in KEYS:
        return KEYS[ck]
    ak = localize(a, ku(a, u["auth_key"]), eng) if a else b""
    pk = b""
    if a and u.get("priv"):
        need, base = PRIV[u["priv"]], ku(a, u["priv_key"])
        pk = localize(a, base, eng)
        while len(pk) < need:                          # AES-192 · 256: 표준에 없어 Cisco(Reeder 초안) 방식으로 늘림
            pk += localize(a, ku_raw(a, pk), eng)
        pk = pk[:need]
    if len(KEYS) > 2000:
        KEYS.clear()
    KEYS[ck] = (ak, pk)
    return ak, pk


def ku_raw(alg: str, b: bytes) -> bytes:
    return new(_h(alg), (b * (1048576 // len(b) + 1))[:1048576]).digest()


def _cipher(priv: str, key: bytes, boots: int, t: int, salt: bytes):
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
    if priv == "DES":
        from cryptography.hazmat.decrepit.ciphers.algorithms import TripleDES
        iv = bytes(a ^ b for a, b in zip(salt, key[8:16]))
        return Cipher(TripleDES(key[:8] * 3), modes.CBC(iv))   # 같은 키를 세 번 쓰면 DES 와 같음
    try:
        from cryptography.hazmat.decrepit.ciphers.modes import CFB
    except ImportError:
        CFB = modes.CFB
    return Cipher(algorithms.AES(key), CFB(boots.to_bytes(4, "big") + t.to_bytes(4, "big") + salt))


def crypt(priv: str, key: bytes, boots: int, t: int, salt: bytes, d: bytes, enc: bool) -> bytes:
    c = _cipher(priv, key, boots, t, salt)
    x = c.encryptor() if enc else c.decryptor()
    if enc and priv == "DES" and len(d) % 8:
        d += b"\0" * (8 - len(d) % 8)
    if not enc and priv == "DES" and len(d) % 8:
        raise ValueError("DES 길이")
    return x.update(d) + x.finalize()


def octet(b: bytes) -> bytes:
    return S.tlv(0x04, b)


def build(u: dict, eng: dict, pdu: bytes, mid: int, level: int) -> bytes:
    """level: 0 없음 · 1 인증 · 3 인증+암호화"""
    ak, pk = keys(u, eng["id"]) if level else (b"", b"")
    now = max(0, min(0x7FFFFFFF, eng["time"] + int(time.monotonic() - eng["at"]))) if eng["id"] else 0
    scoped = S.tlv(0x30, octet(eng["id"]) + octet((u.get("context") or "").encode()) + pdu)
    salt = b""
    if level == 3:
        salt = secrets.token_bytes(8) if u["priv"] != "DES" else eng["boots"].to_bytes(4, "big") + secrets.token_bytes(4)
        scoped = octet(crypt(u["priv"], pk, eng["boots"], now, salt, scoped, True))
    n = AUTH[u["auth"]][1] if level else 0
    hdr = S.tlv(0x30, S.enc_int(mid) + S.enc_int(65507) + octet(bytes([level | 4])) + S.enc_int(3))

    def msg(mac: bytes) -> bytes:
        usm = S.tlv(0x30, octet(eng["id"]) + S.enc_int(eng["boots"]) + S.enc_int(now) + octet((u["user"] if eng["id"] else "").encode()) + octet(mac) + octet(salt))
        return S.tlv(0x30, S.enc_int(3) + hdr + octet(usm) + scoped)
    if not level:
        return msg(b"")
    return msg(hmac.new(ak, msg(b"\0" * n), _h(u["auth"])).digest()[:n])


def _i(b: bytes) -> int:
    return int.from_bytes(b, "big", signed=True)


def parse(pkt: bytes, u: dict, sent_level: int, eng: dict) -> dict:
    """응답을 풀고 확인. 인증이 틀리면 ValueError"""
    t, body, _ = S.read_tlv(pkt, 0)
    if t != 0x30:
        raise ValueError("SNMP 메시지가 아님")
    _, v, i = S.read_tlv(body, 0)
    if _i(v) != 3:
        raise ValueError("v3 가 아님")
    _, hdr, i = S.read_tlv(body, i)
    _, sec, i = S.read_tlv(body, i)
    _, mid, j = S.read_tlv(hdr, 0)
    _, _, j = S.read_tlv(hdr, j)
    _, fl, j = S.read_tlv(hdr, j)
    lvl = (fl[0] if fl else 0) & 3
    _, usm, _ = S.read_tlv(sec, 0)
    _, eid, j = S.read_tlv(usm, 0)
    _, bo, j = S.read_tlv(usm, j)
    _, ti, j = S.read_tlv(usm, j)
    _, un, j = S.read_tlv(usm, j)
    at, mac, j = S.read_tlv(usm, j)
    _, salt, _ = S.read_tlv(usm, j)
    boots, tm = _i(bo), _i(ti)
    if lvl & 1:
        ak, pk = keys(u, eid)
        k = pkt.rfind(octet(mac) + octet(salt), 0, len(pkt) - len(body) + len(body))
        if len(mac) != AUTH[u["auth"]][1] or k < 0:
            raise ValueError("인증 값 길이")
        z = pkt[:k + 2] + b"\0" * len(mac) + pkt[k + 2 + len(mac):]
        if not hmac.compare_digest(hmac.new(ak, z, _h(u["auth"])).digest()[:len(mac)], mac):
            raise ValueError("인증 값이 맞지 않음")
        if eng.get("id") and (boots < eng["boots"] or boots == eng["boots"] and tm < eng["time"] + int(time.monotonic() - eng["at"]) - 150):
            raise ValueError("오래된 응답 (재전송)")
    dt, d, _ = S.read_tlv(body, i)
    if lvl == 3:
        _, d2 = dt, crypt(u["priv"], pk, boots, tm, salt, d, False)
        dt, d, _ = S.read_tlv(d2, 0)
    if dt != 0x30:
        raise ValueError("내용 형식")
    _, _, j = S.read_tlv(d, 0)
    _, _, j = S.read_tlv(d, j)
    pt, pdu, _ = S.read_tlv(d, j)
    m = S.parse(S.tlv(0x30, S.enc_int(1) + octet(b"") + S.tlv(pt, pdu)))
    if pt != 0xA8 and lvl < sent_level:                # 낮은 보안 수준으로 온 답은 받지 않음 (누구나 만들 수 있음)
        raise ValueError("보안 수준이 낮은 응답")
    return {**m, "mid": _i(mid), "eng": {"id": eid, "boots": boots, "time": tm, "at": time.monotonic()}, "lvl": lvl, "user": un}


async def _send(host: str, port: int, pkt: bytes, accept, timeout: float) -> dict | None:
    fut = asyncio.get_running_loop().create_future()

    class P(asyncio.DatagramProtocol):
        def datagram_received(self, data, addr):
            try:
                m = accept(data)
            except Exception:
                return
            if m and not fut.done():
                fut.set_result(m)
    tr, _ = await asyncio.get_running_loop().create_datagram_endpoint(P, remote_addr=(host, port))
    try:
        tr.sendto(pkt)
        return await asyncio.wait_for(fut, timeout)
    except (asyncio.TimeoutError, TimeoutError):
        return None
    finally:
        tr.close()


async def request(host: str, port: int, u: dict, pdu_tag: int, oids: list[str], timeout: float = 2.5, retries: int = 1) -> dict:
    level = 3 if u.get("priv") else 1 if u.get("auth") else 0
    empty = {"id": b"", "boots": 0, "time": 0, "at": 0.0}
    k = (host, port)

    def pdu(rid):
        vb = b"".join(S.tlv(0x30, S.enc_oid(o) + S.tlv(0x05, b"")) for o in oids)
        return S.tlv(pdu_tag, S.enc_int(rid) + S.enc_int(0) + S.enc_int(0) + S.tlv(0x30, vb))
    for attempt in range(retries + 2):
        e = ENG.get(k)
        if not e:                                      # 1) 엔진 ID · 시간 알아내기
            mid = random.randint(1, 0x7FFFFFF0)
            r = await _send(host, port, build({"user": ""}, empty, pdu(mid), mid, 0), lambda d, x=mid: (m := parse(d, u, 0, {})) if parse(d, u, 0, {})["mid"] == x else None, timeout)
            if not r:
                if attempt >= retries:
                    raise S.SnmpError("응답 없음 (방화벽 · SNMP v3 설정 · 허용 주소 확인)")
                continue
            if not 5 <= len(r["eng"]["id"]) <= 32:
                raise S.SnmpError("장비가 알려 준 엔진 ID 가 이상합니다")
            e = ENG[k] = r["eng"]
            if len(ENG) > 5000:
                ENG.clear()
                ENG[k] = e
        mid = random.randint(1, 0x7FFFFFF0)
        r = await _send(host, port, build(u, e, pdu(mid), mid, level), lambda d, x=mid: m if (m := parse(d, u, level, e))["mid"] == x else None, timeout)
        if not r:
            if attempt >= retries:
                ENG.pop(k, None)
                raise S.SnmpError("응답 없음 (장비가 재시작했거나 인증 · 암호화 설정이 다를 수 있음)")
            continue
        if r["pdu"] == 0xA8:                           # 장비의 '보고': 왜 거절했는지
            o = r["vars"][0][0] if r["vars"] else ""
            if o in (T_TIME, T_ENGINE) and attempt <= retries:
                ENG[k] = r["eng"]
                continue
            raise S.SnmpError("SNMP v3: " + REPORT.get(o, "장비가 거절했습니다"))
        ENG[k] = r["eng"] if r["lvl"] else e
        if r["err"]:
            raise S.SnmpError(f"SNMP 오류 {r['err']} (index {r['eidx']})")
        return r
    raise S.SnmpError("SNMP v3: 시간을 맞추지 못했습니다")


def check(u: dict, new_entry: bool = True) -> dict:
    """화면에서 받은 v3 계정 확인"""
    from fastapi import HTTPException
    import re
    r = {"user": str(u.get("user") or "").strip(), "auth": str(u.get("auth") or "").upper().replace("-", ""), "priv": str(u.get("priv") or "").upper().replace("-", ""),
         "auth_key": str(u.get("auth_key") or ""), "priv_key": str(u.get("priv_key") or ""), "context": str(u.get("context") or "")[:32]}
    if not re.fullmatch(r"[\x21-\x7e]{1,32}", r["user"]):
        raise HTTPException(400, "v3 사용자 이름은 공백 없는 영문 · 숫자 32자까지입니다")
    if r["auth"] == "SHA1":
        r["auth"] = "SHA"
    if r["priv"] == "AES128":
        r["priv"] = "AES"
    if r["auth"] not in AUTH or r["priv"] not in PRIV:
        raise HTTPException(400, "인증(SHA 등)과 암호화(AES 등) 방식을 모두 고르세요")
    for k, n in (("auth_key", "인증"), ("priv_key", "암호화")):
        if not 8 <= len(r[k]) <= 64 or not re.fullmatch(r"[\x20-\x7e]+", r[k]):
            raise HTTPException(400, f"{n} 비밀번호는 영문 · 숫자 · 기호 8~64자입니다")
    return r
