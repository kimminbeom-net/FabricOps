"""OID 설정 읽기 시험. 실행: python tests/test_oidcfg.py (pytest 없이 동작)"""
import json
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
import oidcfg as OC  # noqa: E402

SHIPPED = ROOT / "backend" / "oids.json"
fails = 0


def check(name, cond):
    global fails
    print(("PASS " if cond else "FAIL ") + name)
    fails += 0 if cond else 1


with tempfile.TemporaryDirectory() as d:
    cu = Path(d) / "oids.json"
    none = Path(d) / "없는파일.json"

    c = OC.load(SHIPPED, none)
    check("배포본: 경고 없음", c["warnings"] == [])
    check("배포본: 표준 OID 11개 모두 있음", all(k in c["standard"] for k in OC.STD_KEYS))
    check("배포본: cisco 와 generic 프로필", set(c["profiles"]) == {"cisco", "generic"})
    check("cisco: CPU · 메모리 OID", c["profiles"]["cisco"]["cpu"].startswith("1.3.6.1.4.1.9.") and c["profiles"]["cisco"]["memused"] and c["profiles"]["cisco"]["memfree"])
    check("generic: CPU · 메모리 없음", "cpu" not in c["profiles"]["generic"] and "memused" not in c["profiles"]["generic"])
    check("배포본 프로필은 custom 표시가 없음", not c["profiles"]["cisco"]["custom"] if "custom" in c["profiles"]["cisco"] else True)

    cu.write_text(json.dumps({"profiles": {"myvendor": {"label": "내 장비", "cpu": "1.3.6.1.4.1.99999.1.1"}}}), encoding="utf-8")
    c = OC.load(SHIPPED, cu)
    check("사용자 프로필 추가", c["profiles"]["myvendor"]["cpu"] == "1.3.6.1.4.1.99999.1.1" and c["profiles"]["myvendor"]["custom"] is True)
    check("기존 프로필은 그대로", c["profiles"]["cisco"]["cpu"].startswith("1.3.6.1.4.1.9."))

    cu.write_text(json.dumps({"profiles": {"cisco": {"cpu": "1.3.6.1.4.1.9.9.109.1.1.1.1.5"}}}), encoding="utf-8")
    c = OC.load(SHIPPED, cu)
    check("기존 프로필 덮어쓰기 (CPU 만 바뀌고 메모리는 유지)", c["profiles"]["cisco"]["cpu"].endswith(".1.5") and c["profiles"]["cisco"]["memused"].startswith("1.3.6.1.4.1.9.9.48."))

    cu.write_text(json.dumps({"profiles": {"bad": {"cpu": "abc"}, "Bad Name": {"cpu": "1.3.6.1.4.1.1.1"}, "ok": {"cpu": "1.3.6.1.4.1.2.2", "evil": "x"}},
                              "standard": {"nothing": "1.3.6.1.2.1.1.1.0", "descr": "1.3.6.1.2.1.1.1"}}), encoding="utf-8")
    c = OC.load(SHIPPED, cu)
    w = " | ".join(c["warnings"])
    check("잘못된 OID 는 건너뛰고 경고", "bad.cpu" in w and "bad" in c["profiles"] and "cpu" not in c["profiles"]["bad"])
    check("잘못된 프로필 이름은 건너뛰고 경고", "Bad Name" in w and "Bad Name" not in c["profiles"])
    check("알 수 없는 항목은 무시하고 경고", "ok.evil" in w and "evil" not in c["profiles"]["ok"] and "standard.nothing" in w)
    check("표준 OID 덮어쓰기 가능", c["standard"]["descr"] == "1.3.6.1.2.1.1.1")
    check("정상 항목은 같이 있어도 살아 있음", c["profiles"]["ok"]["cpu"] == "1.3.6.1.4.1.2.2")

    cu.write_text(json.dumps({"profiles": {"half": {"memused": "1.3.6.1.4.1.3.3"}}}), encoding="utf-8")
    c = OC.load(SHIPPED, cu)
    check("memused 만 있으면 메모리 제외 + 경고", "memused" not in c["profiles"]["half"] and any("함께" in x for x in c["warnings"]))

    for bad in ("{깨진 json", "[1,2]", ""):
        cu.write_text(bad, encoding="utf-8")
        c = OC.load(SHIPPED, cu)
        check(f"사용자 파일이 깨져도 배포본은 유지: {bad[:8]!r}", set(c["profiles"]) == {"cisco", "generic"} and len(c["warnings"]) >= 1)

    cu.write_text("x" * (OC.MAX_BYTES + 1), encoding="utf-8")
    check("너무 큰 파일은 읽지 않음", any("너무 큽니다" in x for x in OC.load(SHIPPED, cu)["warnings"]))

    broken = Path(d) / "shipped.json"
    broken.write_text("{", encoding="utf-8")
    c = OC.load(broken, none)
    check("배포본이 없거나 깨지면 표준 OID 가 비고 경고", not c["standard"] and any("쓸 수 없습니다" in x for x in c["warnings"]))
    check("OID 형식: 점 구분 숫자만", not OC.OID_RE.match("1.3.6.a") and not OC.OID_RE.match("1.3") and OC.OID_RE.match("1.3.6.1") and not OC.OID_RE.match("1.3.6.1; rm"))

    # 파일이 바뀌면 다시 읽음 (서버 재시작 없이)
    cu.write_text(json.dumps({"profiles": {"a1": {"cpu": "1.3.6.1.4.1.5.5"}}}), encoding="utf-8")
    OC._CACHE["key"] = None
    first = OC.get(SHIPPED, cu)
    check("get: 처음 읽기", "a1" in first["profiles"])
    check("get: 파일이 그대로면 같은 객체 재사용", OC.get(SHIPPED, cu) is first)
    time.sleep(0.01)
    cu.write_text(json.dumps({"profiles": {"a2": {"cpu": "1.3.6.1.4.1.5.6"}}}), encoding="utf-8")
    second = OC.get(SHIPPED, cu)
    check("get: 파일이 바뀌면 다시 읽음", "a2" in second["profiles"] and "a1" not in second["profiles"])

print("실패", fails)
sys.exit(1 if fails else 0)
