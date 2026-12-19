"""SNMP 커뮤니티 문자열 저장 시험 (암호화, 옛 평문 파일 이전). 실행: python tests/test_snmp_secrets.py"""
import json
import os
import sys
import tempfile
from pathlib import Path

d = tempfile.mkdtemp()
os.environ.update(SECRET_KEY="testkey_testkey_testkey_testkey_1234", ADMIN_PASSWORD="Test-Pass-12345x", DATA_DIR=d, SYSLOG_PORT="0")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import snmp as S  # noqa: E402

fails = 0


def check(name, cond):
    global fails
    print(("PASS " if cond else "FAIL ") + name)
    fails += 0 if cond else 1


f = S.SEC_FILE
S._put_secrets({"t1/n1": "ro-test-a", "t1/n2": "other-ro"})
raw = f.read_text(encoding="utf-8")
check("파일에 평문 커뮤니티가 없음", "ro-test-a" not in raw and "other-ro" not in raw)
check("암호문 표시(enc:v1:)로 저장", json.loads(raw)["t1/n1"].startswith("enc:v1:"))
check("읽으면 원래 값", S._secrets() == {"t1/n1": "ro-test-a", "t1/n2": "other-ro"})
check("같은 값도 저장할 때마다 암호문이 다름", json.loads(raw)["t1/n1"] != (S._put_secrets({"t1/n1": "ro-test-a"}), json.loads(f.read_text(encoding="utf-8"))["t1/n1"])[1])
check("파일 권한 600 (POSIX)", sys.platform.startswith("win") or (f.stat().st_mode & 0o777) == 0o600)

# 옛 버전이 남긴 평문 파일은 읽을 때 암호화해서 다시 저장
f.write_text(json.dumps({"t1/n1": "legacy-ro"}), encoding="utf-8")
check("옛 평문 파일도 값을 읽음", S._secrets() == {"t1/n1": "legacy-ro"})
raw2 = f.read_text(encoding="utf-8")
check("읽는 즉시 암호화되어 다시 저장됨", "legacy-ro" not in raw2 and json.loads(raw2)["t1/n1"].startswith("enc:v1:"))
check("이전 뒤에도 값이 그대로", S._secrets() == {"t1/n1": "legacy-ro"})

# 깨진 값, 엉뚱한 형식
f.write_text(json.dumps({"a": "enc:v1:이건복호화안됨", "b": 5, "c": "ok-ro"}), encoding="utf-8")
got = S._secrets()
check("풀 수 없는 값은 건너뛰고 나머지는 읽음", "a" not in got and "b" not in got and got.get("c") == "ok-ro")
f.write_text("[1,2]", encoding="utf-8")
check("형식이 틀린 파일은 빈 값", S._secrets() == {})
f.write_text("{깨짐", encoding="utf-8")
check("깨진 파일도 예외 없이 빈 값", S._secrets() == {})
f.unlink()
check("파일이 없어도 빈 값", S._secrets() == {})

print("실패", fails)
sys.exit(1 if fails else 0)
