"""저장한 비밀번호를 푸는 키(data/master.key)를 여는 범위를 바꿈 (윈도우 전용).

python svckey.py <data 폴더> machine   로그인 없이 켜지는 서버 방식. 이 PC 의 어느 계정에서나 열리므로 폴더 권한으로 보호해야 함 (install-server.bat 이 설정)
python svckey.py <data 폴더> user      지금 로그인한 사용자만 (기본)
"""
import os
import sys
from pathlib import Path


def main(d: str, scope: str) -> int:
    if os.name != "nt" or scope not in ("machine", "user"):
        print("[!] Windows only: python svckey.py <data> machine|user")
        return 1
    import ctypes
    from ctypes import wintypes

    class BLOB(ctypes.Structure):
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]

    def call(fn, data: bytes, flags: int) -> bytes:
        buf = ctypes.create_string_buffer(data, len(data))
        a, b = BLOB(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))), BLOB()
        if not fn(ctypes.byref(a), None, None, None, None, flags, ctypes.byref(b)):
            raise OSError("DPAPI")
        try:
            return ctypes.string_at(b.pbData, b.cbData)
        finally:
            ctypes.windll.kernel32.LocalFree(b.pbData)
    f = Path(d) / "master.key"
    if not f.exists():
        print("[OK] no key yet")
        return 0
    raw = f.read_bytes()
    try:
        key = call(ctypes.windll.crypt32.CryptUnprotectData, bytes.fromhex(raw[6:].decode()), 1) if raw.startswith(b"DPAPI:") else raw.strip()
    except (OSError, ValueError):
        print("[!] data\\master.key cannot be opened by this Windows account. Run this as the account that first started FabricOps.")
        return 1
    new = b"DPAPI:" + call(ctypes.windll.crypt32.CryptProtectData, key, 5 if scope == "machine" else 1).hex().encode()
    if call(ctypes.windll.crypt32.CryptUnprotectData, bytes.fromhex(new[6:].decode()), 1) != key:
        print("[!] key check failed")
        return 1
    t = f.with_name("master.key.new")
    t.write_bytes(new)
    os.replace(t, f)                                   # 쓰다가 꺼져도 예전 키가 남게
    print(f"[OK] key scope: {scope}")
    return 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:3]) if len(sys.argv) > 2 else 1)
