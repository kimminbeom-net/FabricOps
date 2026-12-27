"""Windows 시작 파일이 코드에서 읽는 옵션을 모두 받아들이는지 확인한다.

start-fabricops.bat 은 data\\env.txt 의 알려진 옵션 이름만 받는다. 새 옵션을 만들고 이 목록에 넣지 않으면 조용히 무시되므로 여기서 잡는다.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
raw = (ROOT / "start-fabricops.bat").read_bytes()
bat = raw.decode("utf-8", "replace")
fails = 0


def ok(name, cond, info=""):
    global fails
    print(("ok   " if cond else "FAIL ") + name + ("" if cond else f"  {info}"))
    fails += not cond


m = re.search(r"^echo (;[A-Z0-9_;]+;)", bat, re.M)
allowed = set(x for x in (m.group(1) if m else "").split(";") if x)
ok("허용 옵션 목록 형식 (%d개)" % len(allowed), len(allowed) >= 30)

# 코드가 읽는 옵션 가운데 env.txt 에 적을 일이 없는 것 (시작 파일이 정하거나 시험 · 도커 전용)
INTERNAL = {"DATA_DIR", "SECRET_KEY", "ADMIN_PASSWORD", "COOKIE_SECURE", "FABRICOPS_MASTER_KEY", "FABRICOPS_KEY_SCOPE", "SERIAL_TEST_PORT", "FRONTEND_DIR", "ADMIN_PASSWORD_RESET", "NOTION_API", "NVD_API",
            "FABRICOPS_EXTERNAL_AI", "FABRICOPS_LOCAL_AI_PUBLIC", "ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "ANTHROPIC_MODEL", "AGENT_MAX_STEPS"}     # 외부 AI 는 파일 한 줄로 켜지지 않게 일부러 받지 않음
used = set()
for p in (ROOT / "backend").glob("*.py"):
    used |= set(re.findall(r"""(?:getenv|environ\.get)\(\s*["']([A-Z][A-Z0-9_]+)["']""", p.read_text(encoding="utf-8")))
ok("코드가 읽는 옵션을 모두 받아들임", not used - allowed - INTERNAL, sorted(used - allowed - INTERNAL))
for name in ("METRICS_TOKEN",):
    ok(f"문서가 안내하는 {name}", name in allowed)
for f in ROOT.glob("*.bat"):
    b = f.read_bytes()
    ok(f"{f.name}: 줄바꿈 CRLF · ASCII (한글 윈도우에서 깨지지 않게)", b.count(b"\n") == b.count(b"\r\n") and b.isascii())
    t = b.decode()
    labels = {x.lower() for x in re.findall(r"^:([A-Za-z]\w*)", t, re.M)}
    gos = {x.lower() for x in re.findall(r"\b(?:goto|call)\s+:?([A-Za-z]\w*)\b(?!\\)", t) if x.lower() not in ("eof",)}
    gos = {g for g in gos if re.search(rf"goto\s+:?{g}\b|call\s+:{g}\b", t, re.I)}
    ok(f"{f.name}: 없는 곳으로 건너뛰지 않음", not gos - labels, gos - labels)
print("%d failed" % fails)
sys.exit(1 if fails else 0)
