"""FabricOps: admin 웹 로그인 비밀번호를 정합니다 (두 번 입력 · 정책 확인 · 해시만 저장)."""
import getpass
import hashlib
import json
import re
import secrets
import sys
from pathlib import Path

data = Path(sys.argv[1] if len(sys.argv) > 1 else "../data")
data.mkdir(parents=True, exist_ok=True)


def policy(pw: str):
    if len(pw) < 10:
        return "10자 이상이어야 합니다"
    kinds = sum(bool(re.search(r, pw)) for r in (r"[a-z]", r"[A-Z]", r"\d", r"[^A-Za-z0-9]"))
    if kinds < 3:
        return "영문 대문자 · 소문자 · 숫자 · 특수문자 중 3종류 이상을 섞어 주세요"
    return None


for _ in range(5):
    a = getpass.getpass("  admin 비밀번호 (10자 이상, 입력 내용은 보이지 않음): ")
    bad = policy(a)
    if bad:
        print("  [!]", bad)
        continue
    b = getpass.getpass("  한 번 더 입력: ")
    if a != b:
        print("  [!] 두 번 입력한 비밀번호가 다릅니다. 다시 입력하세요.")
        continue
    salt = secrets.token_hex(16)
    h = "s2:" + hashlib.scrypt(a.encode(), salt=bytes.fromhex(salt), n=2 ** 15, r=8, p=3, maxmem=2 ** 26).hex()     # app.hash_pw 와 같은 계산
    (data / "admin.json").write_text(json.dumps({"hash": h, "salt": salt}), encoding="utf-8")
    lk = data / "lockout.json"
    if lk.exists():
        try:
            d = json.loads(lk.read_text(encoding="utf-8"))
            d.pop("admin", None)
            lk.write_text(json.dumps(d), encoding="utf-8")
        except Exception:
            pass
    print("  비밀번호를 저장했습니다.")
    sys.exit(0)
print("  [!] 5번 실패했습니다. 다시 실행하세요.")
sys.exit(1)
