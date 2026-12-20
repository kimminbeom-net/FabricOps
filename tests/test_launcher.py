"""Windows 시작 파일이 문서에 적힌 옵션을 받아들이는지 확인한다.

start-fabricops.bat 은 data\\env.txt 의 알려진 옵션 이름만 받는다.
새 옵션을 문서에 적고 이 목록에 넣지 않으면 조용히 무시되므로 여기서 잡는다.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
bat = (ROOT / "start-fabricops.bat").read_text(encoding="utf-8", errors="replace")

m = re.search(r"^echo (;[A-Z0-9_;]+;)", bat, re.M)
if not m:
    print("FAIL 허용 옵션 목록을 찾지 못했습니다")
    sys.exit(1)
allowed = set(x for x in m.group(1).split(";") if x)

# 문서(docs/METRICS.md)가 data\env.txt 에 적으라고 안내하는 옵션
required = {"METRICS_TOKEN"}

fails = 0
for name in sorted(required):
    ok = name in allowed
    print(("ok   " if ok else "FAIL ") + "start-fabricops.bat 이 " + name + " 을(를) 받아들임")
    fails += 0 if ok else 1

# 목록에 같은 이름이 두 번 들어가 있어도 동작에는 문제가 없지만, 형식이 깨졌는지는 확인한다
ok = len(allowed) >= 30
print(("ok   " if ok else "FAIL ") + "허용 옵션 목록 형식 (%d개)" % len(allowed))
fails += 0 if ok else 1

print("%d checks, %d failed" % (len(required) + 1, fails))
sys.exit(1 if fails else 0)
