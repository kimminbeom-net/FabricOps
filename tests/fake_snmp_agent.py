"""시험용 SNMP v2c 응답기 (읽기 전용 값만 돌려줌). 통합 시험에서 장비 대신 쓴다.

실행: python tests/fake_snmp_agent.py <UDP 포트> <커뮤니티>
backend/snmp.py 의 BER 코덱을 그대로 써서 GET, GETNEXT 에 답한다. 실제 장비가 아니다.
"""
import os
import socket
import sys
import tempfile
import time
from pathlib import Path

os.environ.setdefault("DATA_DIR", tempfile.mkdtemp(prefix="agent_data_"))
os.environ.setdefault("SECRET_KEY", "x" * 40)
os.environ.setdefault("ADMIN_PASSWORD", "Agent-only-0nce!")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import snmp as S  # noqa: E402

T0 = time.time()


def oidkey(o):
    return tuple(int(x) for x in o.split("."))


def mib():
    up = int((time.time() - T0) * 100) + 360000
    n = int(time.time() - T0)
    m = {"1.3.6.1.2.1.1.1.0": (0x04, b"Test device (simulated Cisco IOS)"), "1.3.6.1.2.1.1.3.0": (0x43, up)}
    for i, nm in ((1, b"Et0/0"), (2, b"Et0/1")):
        m[f"1.3.6.1.2.1.31.1.1.1.1.{i}"] = (0x04, nm)
        m[f"1.3.6.1.2.1.2.2.1.8.{i}"] = (0x02, 1)
        m[f"1.3.6.1.2.1.2.2.1.14.{i}"] = (0x41, 0)
        m[f"1.3.6.1.2.1.31.1.1.1.6.{i}"] = (0x46, 1000 * n * i)
        m[f"1.3.6.1.2.1.31.1.1.1.10.{i}"] = (0x46, 500 * n * i)
        m[f"1.3.6.1.2.1.31.1.1.1.15.{i}"] = (0x42, 100)
    m["1.3.6.1.4.1.9.9.109.1.1.1.1.8.1"] = (0x42, 7)          # CPU 7%
    m["1.3.6.1.4.1.9.9.48.1.1.1.5.1"] = (0x42, 100000)         # 메모리 사용
    m["1.3.6.1.4.1.9.9.48.1.1.1.6.1"] = (0x42, 400000)         # 메모리 여유 (사용률 20%)
    return m


def encval(tag, v):
    if tag == 0x04:
        return S.tlv(0x04, v)
    if tag == 0x02:
        return S.enc_int(v)                                   # enc_int 는 이미 INTEGER 전체(태그 포함)를 돌려줌
    return S.tlv(tag, v.to_bytes(max(1, (v.bit_length() + 8) // 8), "big"))


def main():
    port, comm = int(sys.argv[1]), sys.argv[2].encode()
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.bind(("127.0.0.1", port))
    while True:
        data, addr = sock.recvfrom(65535)
        try:
            p = S.parse(data)
        except Exception:
            continue
        m = mib()
        keys = sorted(m, key=oidkey)
        vb = b""
        for o, _, _ in p["vars"]:
            if p["pdu"] == 0xA0 and o in m:
                k = o
            elif p["pdu"] == 0xA1:
                k = next((x for x in keys if oidkey(x) > oidkey(o)), None)
            else:
                k = None
            vb += S.tlv(0x30, S.enc_oid(o) + bytes([0x82, 0])) if k is None else S.tlv(0x30, S.enc_oid(k) + encval(*m[k]))
        pdu = S.tlv(0xA2, S.enc_int(p["rid"]) + S.enc_int(0) + S.enc_int(0) + S.tlv(0x30, vb))
        sock.sendto(S.tlv(0x30, S.enc_int(1) + S.tlv(0x04, comm) + pdu), addr)


if __name__ == "__main__":
    main()
