"""SNMP OID 설정 읽기.

backend/oids.json (배포본)에 data/oids.json (사용자 추가분)을 겹쳐서 쓴다.
- 잘못된 항목은 건너뛰고 경고만 남긴다. 파일이 깨져도 서버는 멈추지 않는다.
- 파일이 바뀌면 다시 읽는다 (서버 재시작 불필요).
"""
from __future__ import annotations

import json
import re
import threading
from pathlib import Path

STD_KEYS = ("descr", "uptime", "ifname", "ifdescr", "oper", "inerr", "hcin", "hcout", "in32", "out32", "speed")
PROFILE_OIDS = ("cpu", "memused", "memfree")
PROFILE_TEXT = ("label", "note")
OID_RE = re.compile(r"^[0-9]+(\.[0-9]+){2,39}$")
NAME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")
MAX_BYTES = 256 * 1024

_LOCK = threading.Lock()
_CACHE: dict = {"key": None, "val": None}


def _read(path: Path, warns: list, what: str):
    try:
        if not path.exists():
            return None
        if path.stat().st_size > MAX_BYTES:
            warns.append(f"{what}: 파일이 너무 큽니다 ({MAX_BYTES // 1024}KB 이하)")
            return None
        d = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(d, dict):
            warns.append(f"{what}: 최상위가 객체가 아닙니다")
            return None
        return d
    except (OSError, ValueError) as e:
        warns.append(f"{what}: 읽지 못했습니다 ({str(e)[:80]})")
        return None


def _oid(v, where: str, warns: list):
    if isinstance(v, str) and OID_RE.match(v.strip()):
        return v.strip()
    warns.append(f"{where}: OID 형식이 아닙니다 → 건너뜀")
    return None


def _merge(base: dict, src: dict, tag: str, warns: list, custom: bool):
    for k, v in (src.get("standard") or {}).items():
        if k not in STD_KEYS:
            warns.append(f"{tag} standard.{k}: 알 수 없는 항목 → 건너뜀")
            continue
        o = _oid(v, f"{tag} standard.{k}", warns)
        if o:
            base["standard"][k] = o
    profs = src.get("profiles") or {}
    if not isinstance(profs, dict):
        warns.append(f"{tag} profiles: 객체가 아닙니다")
        return
    for name, p in profs.items():
        if not NAME_RE.match(str(name)) or not isinstance(p, dict):
            warns.append(f"{tag} 프로필 이름 '{str(name)[:20]}': 영문 소문자·숫자·-_ 만, 32자까지 → 건너뜀")
            continue
        cur = dict(base["profiles"].get(name) or {})
        cur["custom"] = custom or bool(cur.get("custom"))
        for k, v in p.items():
            if k in PROFILE_TEXT:
                cur[k] = str(v)[:120]
            elif k in PROFILE_OIDS:
                o = _oid(v, f"{tag} {name}.{k}", warns)
                if o:
                    cur[k] = o
            else:
                warns.append(f"{tag} {name}.{k}: 알 수 없는 항목 → 건너뜀")
        if bool(cur.get("memused")) != bool(cur.get("memfree")):
            warns.append(f"{tag} {name}: memused 와 memfree 는 함께 있어야 합니다 → 메모리 제외")
            cur.pop("memused", None)
            cur.pop("memfree", None)
        cur.setdefault("label", name)
        base["profiles"][name] = cur


def load(shipped: Path, custom: Path) -> dict:
    warns: list = []
    out = {"standard": {}, "profiles": {}, "warnings": warns}
    a = _read(shipped, warns, "oids.json")
    if a is None:
        warns.append("oids.json 이 없거나 읽을 수 없어 SNMP 수집을 쓸 수 없습니다")
    else:
        _merge(out, a, "oids.json", warns, False)
    b = _read(custom, warns, "data/oids.json")
    if b is not None:
        _merge(out, b, "data/oids.json", warns, True)
    missing = [k for k in STD_KEYS if k not in out["standard"]]
    if a is not None and missing:
        warns.append("표준 OID 누락: " + ", ".join(missing))
    return out


def _sig(p: Path):
    try:
        s = p.stat()
        return (s.st_mtime_ns, s.st_size)
    except OSError:
        return None


def get(shipped: Path, custom: Path) -> dict:
    """두 파일이 그대로면 이전 결과를 다시 쓰고, 바뀌었으면 다시 읽는다."""
    key = (_sig(shipped), _sig(custom))
    with _LOCK:
        if _CACHE["key"] != key or _CACHE["val"] is None:
            _CACHE["val"] = load(shipped, custom)
            _CACHE["key"] = key
        return _CACHE["val"]


def profile_names(cfg: dict) -> list[str]:
    return list(cfg["profiles"])
