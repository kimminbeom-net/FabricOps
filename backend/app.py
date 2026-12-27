"""FabricOps 백엔드

- 화면(frontend/) 서비스
- 토폴로지 저장/조회
- 상시 감시: 서버가 MONITOR_INTERVAL 초마다 모든 토폴로지의 장비를 점검
  (Zabbix API 또는 관리 포트 TCP 접속) → 상태가 바뀌면 이벤트 생성
- 장애 즉시 알림: 브라우저(WebSocket 푸시) + Slack · Teams · Discord · Telegram · 일반 웹훅 · 이메일
- 점검 모드(알림 보류), 알람 확인
- 웹 원격 콘솔: 브라우저 WebSocket <-> 서버 <-> 장비 SSH (asyncssh), 세션 화면 기록
- Ping, 설정 백업(running-config) 저장 · 비교
- 사용자 · 역할 (admin / operator / viewer), 작업 기록

실행:  uvicorn app:app --host 0.0.0.0 --port 8080   (backend 폴더에서)
설정은 환경변수로 합니다. README.md 참고.
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import ipaddress
import itertools
import socket
import hmac
import json
import os
import platform
import re
import secrets
import shutil
import ssl
from collections import Counter, deque
import smtplib
import struct
import sys
import time
import uuid
from urllib.parse import quote, urlparse
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path

import asyncssh
import httpx
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware

import metrics_db as M   # 수치와 상태 이력 저장 (SQLite)
import sites as F        # 현장(고객사) 구분 · SSH 접속 안전 · 토폴로지 권한

VERSION = "18.0"
BASE = Path(__file__).resolve().parent
FRONT = Path(os.getenv("FRONTEND_DIR", BASE.parent / "frontend"))
DATA = Path(os.getenv("DATA_DIR", BASE.parent / "data")).resolve()
DATA.mkdir(parents=True, exist_ok=True)
import vault  # noqa: E402  전체 백업 · 복원
_RESTORED = vault.apply_pending(DATA)   # 복원 자료가 준비돼 있으면 다른 파일을 읽기 전에 바꿔 넣음
if _RESTORED:
    print(f"[*] 백업을 복원했습니다. 이전 자료는 data/{_RESTORED} 에 있습니다")
TOPO_DIR = DATA / "topologies"
LAB_DIR = DATA / "labs"  # 시뮬레이션 랩: 관제(모니터링 루프 · 알림)와 완전히 분리된 저장소
CRED_FILE = DATA / "credentials.json"
USERS_FILE = DATA / "users.json"
SETTINGS_FILE = DATA / "settings.json"
MAINT_FILE = DATA / "maintenance.json"
AUDIT_FILE = DATA / "audit.jsonl"
EVENTS_FILE = DATA / "events.jsonl"
EVE_FILE = DATA / "eve.json"

ADMIN_USER = os.getenv("ADMIN_USER", "admin")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "")
SECRET_KEY = os.getenv("SECRET_KEY", "")
ZBX_ENV = {"url": os.getenv("ZABBIX_URL", ""), "token": os.getenv("ZABBIX_TOKEN", ""),
           "verify": os.getenv("ZABBIX_VERIFY_TLS", "true").lower() != "false"}
SYSLOG_PORT = int(os.getenv("SYSLOG_PORT", "5514"))        # 0 이면 끔 (514는 root 권한 필요 → Docker에서 514/udp → 5514 연결)
SYSLOG_ALARM = int(os.getenv("SYSLOG_ALARM_LEVEL", "3"))   # 이 심각도 이하(0 emerg … 3 err)는 알람으로 올림
SSH_KNOWN_HOSTS = os.getenv("SSH_KNOWN_HOSTS", "")
HTTPS_ON = os.getenv("HTTPS", "").lower() in ("1", "true", "on")
# HTTPS 로 서비스하면 쿠키는 항상 Secure (COOKIE_SECURE 를 빠뜨려도 평문 HTTP 로 쿠키가 새지 않게)
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true" or HTTPS_ON
MONITOR_INTERVAL = max(5, int(os.getenv("MONITOR_INTERVAL", "10")))
FAIL_THRESHOLD = max(1, int(os.getenv("FAIL_THRESHOLD", "2")))
CHECK_METHOD = os.getenv("CHECK_METHOD", "icmp+tcp").lower()   # icmp+tcp | tcp | icmp
PING = shutil.which("ping")
IS_WIN = platform.system() == "Windows"   # 연속 실패 횟수만큼 확인 후 장애로 판정 (오탐 방지)

ADMIN_FILE = DATA / "admin.json"   # admin 비밀번호 해시 (처음 실행 때 ADMIN_PASSWORD 로 만들고, 이후엔 이 파일로 로그인)
if not SECRET_KEY:
    raise SystemExit("SECRET_KEY 환경변수를 설정하세요. (.env.example 참고)")
if len(SECRET_KEY) < 32 or SECRET_KEY.lower() in ("changeme", "secret", "fabricops"):
    raise SystemExit("SECRET_KEY 가 너무 짧거나 추측하기 쉽습니다. 32자 이상 임의 값을 쓰세요:\n"
                     "  python -c \"import secrets;print(secrets.token_hex(32))\"")
if not ADMIN_PASSWORD and not ADMIN_FILE.exists():
    raise SystemExit("처음 실행입니다. ADMIN_PASSWORD 환경변수로 admin 비밀번호를 정하세요.")

if not IS_WIN:
    os.umask(0o077)   # 새로 만드는 파일 · 폴더는 이 계정만 읽고 씀
for d in (TOPO_DIR, DATA / "backups", DATA / "sessions"):
    d.mkdir(parents=True, exist_ok=True)
if not IS_WIN:
    try:
        os.chmod(DATA, 0o700)
    except Exception:
        pass
ID_RE = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_.\-]{0,79}$")   # 첫 글자는 영숫자·_ (".", ".." 불가)
ROLE_N = {"viewer": 1, "operator": 2, "admin": 3}
MANAGED = {"router", "l3switch", "l2switch", "firewall", "nexus", "l4", "server"}


# ---------------------------------------------------------------- 공통
def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------- 저장 비밀 값 암호화
# 장비 비밀번호 · 알림 토큰 · Zabbix 토큰 · EVE 비밀번호는 파일에 "enc:v1:..." 로 암호화해 저장합니다.
# 키: data/master.key (Windows 는 DPAPI 로 현재 사용자에 묶어 보관) 또는 FABRICOPS_MASTER_KEY 환경변수.
SECRET_FIELDS = {"password", "passphrase", "enable_password", "enable", "secret", "token", "bot_token", "url", "api_key", "community", "auth_key", "priv_key"}
_FERNET = None


def _dpapi(data: bytes, protect: bool) -> bytes:
    import ctypes
    from ctypes import wintypes

    class BLOB(ctypes.Structure):
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]
    buf = ctypes.create_string_buffer(data, len(data))
    inb, out = BLOB(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))), BLOB()
    fn = ctypes.windll.crypt32.CryptProtectData if protect else ctypes.windll.crypt32.CryptUnprotectData
    # 0x1 = 창을 띄우지 않음 · 0x4 = 이 PC 의 어느 계정에서나 열림 (로그인 없이 켜는 서버 방식. master.key 는 폴더 권한으로 보호)
    if not fn(ctypes.byref(inb), None, None, None, None, 0x5 if protect and os.getenv("FABRICOPS_KEY_SCOPE") == "machine" else 0x1, ctypes.byref(out)):
        raise OSError("DPAPI 실패")
    try:
        return ctypes.string_at(out.pbData, out.cbData)
    finally:
        ctypes.windll.kernel32.LocalFree(out.pbData)


RAW_KEY: dict = {}   # 풀린 암호 키 (전체 백업을 만들 때만 씀, 파일 · 기록에 남기지 않음)


def _fernet():
    global _FERNET
    if _FERNET is not None:
        return _FERNET or None
    try:
        from cryptography.fernet import Fernet
    except Exception:
        print("[!] cryptography 패키지가 없어 저장 비밀 값을 암호화하지 못합니다 (pip install -r requirements.txt)")
        _FERNET = False
        return None
    env = os.getenv("FABRICOPS_MASTER_KEY", "").strip()
    kf = DATA / "master.key"
    if env:
        key = env.encode()
    elif kf.exists():
        raw = kf.read_bytes()
        if raw.startswith(b"DPAPI:"):
            try:
                key = _dpapi(bytes.fromhex(raw[6:].decode()), False)
            except Exception:
                raise SystemExit("data/master.key 를 풀 수 없습니다. 이 키는 처음 만든 Windows 사용자 계정에서만 열립니다.\n"
                                 "같은 계정으로 실행하거나, 키를 잃었다면 master.key 를 지우고 장비 · 알림 비밀번호를 다시 입력하세요.")
        else:
            key = raw.strip()
    else:
        key = Fernet.generate_key()
        if IS_WIN:
            try:
                kf.write_bytes(b"DPAPI:" + _dpapi(key, True).hex().encode())
            except Exception:
                kf.write_bytes(key)
        else:
            kf.write_bytes(key)
            try:
                os.chmod(kf, 0o600)
            except Exception:
                pass
    _FERNET, RAW_KEY["k"] = Fernet(key), key
    return _FERNET


def _crypt(v, enc: bool, key: str = ""):
    if isinstance(v, dict):
        return {k: _crypt(x, enc, k) for k, x in v.items()}
    if isinstance(v, list):
        return [_crypt(x, enc, key) for x in v]
    if isinstance(v, str) and v and key.lower() in SECRET_FIELDS:
        f = _fernet()
        if not f:
            return v
        if enc and not v.startswith("enc:v1:") and v != "********":
            return "enc:v1:" + f.encrypt(v.encode()).decode()
        if not enc and v.startswith("enc:v1:"):
            try:
                return f.decrypt(v[7:].encode()).decode()
            except Exception:
                return ""
    return v


def _has_plain(v, key: str = "") -> bool:
    if isinstance(v, dict):
        return any(_has_plain(x, k) for k, x in v.items())
    if isinstance(v, list):
        return any(_has_plain(x, key) for x in v)
    return isinstance(v, str) and bool(v) and key.lower() in SECRET_FIELDS and not v.startswith("enc:v1:")


_sensitive_extra: set = set()
EXT_START: list = []   # ext.py 가 등록하는 백그라운드 작업


def _sensitive(p: Path) -> bool:
    return p.name in ("credentials.json", "settings.json", "zabbix.json", "eve.json", "users.json", "admin.json") or p.name in _sensitive_extra


def jread(p: Path, default):
    try:
        v = json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return default
    if _sensitive(p):
        if _has_plain(v) and _fernet():
            try:      # 손으로 적어 넣은 평문 비밀번호는 읽는 즉시 암호화해 다시 저장
                jwrite(p, v)
            except Exception:
                pass
        v = _crypt(v, False)
    return v


def jwrite(p: Path, v) -> None:
    if _sensitive(p):
        v = _crypt(v, True)
    tmp = p.with_suffix(p.suffix + ".tmp")
    tmp.write_text(json.dumps(v, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(p)
    if _sensitive(p):
        try:
            os.chmod(p, 0o600)
        except Exception:
            pass


_AUDIT_PREV = {"h": None}
AUDIT_SYSLOG = os.getenv("AUDIT_SYSLOG", "").strip()   # 예: 10.0.0.5:514
_AUDIT_SOCK = socket.socket(socket.AF_INET, socket.SOCK_DGRAM) if AUDIT_SYSLOG else None


def audit_rev():
    """작업 기록을 최근 줄부터 하나씩. 파일 전체를 읽지 않아 기록이 몇 년치 쌓여도 느려지지 않음"""
    if not AUDIT_FILE.exists():
        return
    with AUDIT_FILE.open("rb") as f:
        f.seek(0, 2)
        pos, rest = f.tell(), b""
        while pos > 0:
            n = min(262144, pos)
            pos -= n
            f.seek(pos)
            parts = (f.read(n) + rest).split(b"\n")
            rest = parts[0]
            for x in reversed(parts[1:]):
                if x.strip():
                    yield x.decode("utf-8", "replace")
        if rest.strip():
            yield rest.decode("utf-8", "replace")


def _audit_last() -> str:
    """작업 기록 해시 사슬: 마지막 줄의 해시 (파일 끝만 읽음)"""
    if _AUDIT_PREV["h"] is None:
        h = ""
        try:
            with AUDIT_FILE.open("rb") as f:
                f.seek(0, 2)
                f.seek(max(0, f.tell() - 65536))
                tail = f.read().decode("utf-8", "replace").strip().splitlines()
            if tail:
                h = json.loads(tail[-1]).get("h", "")
        except Exception:
            pass
        _AUDIT_PREV["h"] = h
    return _AUDIT_PREV["h"]


def audit(user: str, action: str, target: str, ok: bool = True, **extra) -> None:
    """작업 기록. 줄마다 직전 줄 해시를 이어 붙여(h) 중간 줄을 고치거나 지우면 드러나게 함 (GET /api/audit/verify)"""
    if "tid" not in extra and user != "system" and F.CTX_TID.get():      # 어느 고객사 일인지 (방문 기록에서 모아 봄)
        extra["tid"] = F.CTX_TID.get()
    row = {"t": now_iso(), "user": str(user)[:80], "action": action, "target": str(target)[:500], "ok": ok, **extra}
    prev = _audit_last()
    row["h"] = hashlib.sha256((prev + json.dumps(row, ensure_ascii=False, sort_keys=True)).encode()).hexdigest()[:32]
    with AUDIT_FILE.open("a", encoding="utf-8") as f:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")
    _AUDIT_PREV["h"] = row["h"]
    if AUDIT_SYSLOG:   # 작업 기록을 SIEM/로그 서버로도 보냄 (서버 PC 가 털려도 기록이 남게)
        try:
            host, _, port = AUDIT_SYSLOG.rpartition(":")
            msg = f"<{13 * 8 + (6 if ok else 4)}>1 {row['t']} fabricops fabricops - audit - {json.dumps(row, ensure_ascii=False)}"
            _AUDIT_SOCK.sendto(msg.encode("utf-8")[:8000], (host or AUDIT_SYSLOG, int(port or 514)))
        except Exception:
            pass


# ---------------------------------------------------------------- 사용자가 넣는 정규식 (점검 규칙 · 검증 기대값 · 수명 주기 모델)
# 파이썬 re 는 시간 제한이 없어 "(a+)+$" 같은 식 하나로 서버 전체(이벤트 루프)가 멈춥니다(ReDoS).
# regex 패키지가 있으면 시간 제한(기본 0.5초)을 걸고, 없으면 위험한 모양(중첩 반복)을 미리 거절합니다.
try:
    import regex as _rx
except Exception:   # pragma: no cover
    _rx = None
RX_TIMEOUT = float(os.getenv("REGEX_TIMEOUT", "0.5"))
def _nested_q_has(p: str) -> bool:
    """(a+)+ 처럼 반복이 든 괄호를 다시 반복하는 패턴 (정규식 폭주 방지). 한 번 훑는 방식이라 입력이 길어도 선형 시간"""
    stack, i, n = [], 0, len(p)
    while i < n:
        ch = p[i]
        if ch == "\\":
            i += 2
            continue
        if ch == "(":
            stack.append(False)
        elif ch in "+*}" and stack:
            stack[-1] = True
        elif ch == ")" and stack:
            has = stack.pop()
            if has and p[i + 1:i + 2] and p[i + 1] in "+*{":
                return True
            if has and stack:
                stack[-1] = True
        i += 1
    return False


def rx_check(p: str, what: str = "정규식") -> str:
    p = str(p or "")
    if len(p) > 500:
        raise HTTPException(400, f"{what}이 너무 깁니다 (500자 이하)")
    try:
        (_rx or re).compile(p)
    except Exception as e:
        raise HTTPException(400, f"{what} 오류: {str(e)[:120]}")
    if _rx is None and _nested_q_has(p):
        raise HTTPException(400, f"{what}에 중첩 반복(예: (a+)+)이 있어 서버를 멈출 수 있습니다")
    return p


def rx_search(p: str, s: str, flags: int = 0):
    """시간 제한이 있는 re.search. 제한을 넘기면 TimeoutError"""
    if len(p) > 500:
        raise ValueError("pattern too long")
    if _rx is not None:
        f = (_rx.I if flags & re.I else 0) | (_rx.M if flags & re.M else 0) | (_rx.S if flags & re.S else 0)
        return _rx.search(p, s, f, timeout=RX_TIMEOUT)
    if _nested_q_has(p):
        raise ValueError("nested quantifier")
    return re.search(p, s, flags)


# ---------------------------------------------------------------- 토폴로지 · 랩 그래프 검증 (화면 속성에 그대로 들어가는 ID 를 안전한 글자로 제한)
GID_RE = re.compile(r"^[A-Za-z0-9_.:\-]{1,80}$")
MAX_NODES = int(os.getenv("MAX_NODES", "5000"))


def check_graph(t, what: str = "토폴로지") -> dict:
    if not isinstance(t, dict) or not isinstance(t.get("nodes"), list):
        raise HTTPException(400, "nodes required")
    for k in ("links", "groups"):
        if t.get(k) is not None and not isinstance(t[k], list):
            raise HTTPException(400, f"{k} 형식 오류")
    for k in ("name", "customer"):
        if t.get(k) is not None and (not isinstance(t[k], str) or len(t[k]) > 200):
            raise HTTPException(400, f"{what} 이름이 올바르지 않습니다")
    if len(t["nodes"]) > MAX_NODES or len(t.get("links") or []) > MAX_NODES * 4:
        raise HTTPException(413, f"{what}이 너무 큽니다 (장비 {MAX_NODES}대 이하)")
    ids = set()
    for n in t["nodes"]:
        if not isinstance(n, dict) or not GID_RE.match(str(n.get("id", ""))):
            raise HTTPException(400, f"장비 ID 는 영문 · 숫자 · _ . : - 만 쓸 수 있습니다: {str(n.get('id', '') if isinstance(n, dict) else n)[:40]!r}")
        if not isinstance(n.get("name", ""), str) or len(n.get("name", "")) > 200:
            raise HTTPException(400, "장비 이름이 올바르지 않습니다")
        for k in ("x", "y"):
            if k in n and not isinstance(n[k], (int, float)):
                raise HTTPException(400, f"좌표({k})는 숫자여야 합니다")
        for k in ("ip", "vendor", "model", "os", "site", "role", "note", "zabbix"):        # 화면이 글자로 다루는 칸
            if n.get(k) is not None and (not isinstance(n[k], str) or len(n[k]) > 4000):
                raise HTTPException(400, f"장비 {k} 형식 오류")
        m = n.get("mgmt")
        if m is not None and not isinstance(m, dict):
            raise HTTPException(400, "mgmt 형식 오류")
        if m and m.get("host") and not re.match(r"^[A-Za-z0-9][A-Za-z0-9.\-:]{0,252}$", str(m["host"])):
            raise HTTPException(400, f"관리 주소 형식 오류: {str(m['host'])[:40]!r}")
        ifs = n.get("ifs")
        if ifs is not None:
            if not isinstance(ifs, list) or len(ifs) > 512:
                raise HTTPException(400, "인터페이스 목록 형식 오류")
            seen = set()
            for f in ifs:
                if not isinstance(f, dict) or not re.match(r"^[A-Za-z][A-Za-z0-9/._:\-]{0,39}$", str(f.get("name", ""))):
                    raise HTTPException(400, f"인터페이스 이름 형식 오류: {str(f.get('name', '') if isinstance(f, dict) else f)[:40]!r}")
                if f["name"] in seen:
                    raise HTTPException(400, f"인터페이스 이름이 겹칩니다: {f['name']}")
                seen.add(f["name"])
                for k in ("desc", "addr"):
                    if k in f and (not isinstance(f[k], str) or len(f[k]) > 120):
                        raise HTTPException(400, f"인터페이스 {k} 형식 오류")
                if "mac" in f and not re.fullmatch(r"(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}|[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4}\.[0-9A-Fa-f]{4}", str(f["mac"])):
                    raise HTTPException(400, "인터페이스 MAC 형식 오류")
        ids.add(n["id"])
    for l in t.get("links") or []:
        if not isinstance(l, dict) or not GID_RE.match(str(l.get("a", ""))) or not GID_RE.match(str(l.get("b", ""))):
            raise HTTPException(400, "링크 양 끝(a · b)은 장비 ID 여야 합니다")
        if l.get("id") is not None and not GID_RE.match(str(l["id"])):
            raise HTTPException(400, "링크 ID 형식 오류")
    for g in t.get("groups") or []:
        if not isinstance(g, dict) or (g.get("id") is not None and not GID_RE.match(str(g["id"]))):
            raise HTTPException(400, "그룹 ID 형식 오류")
    return t


def safe_id(s: str) -> str:
    if not ID_RE.fullmatch(s or "") or ".." in s:
        raise HTTPException(400, "bad id")
    return s


def inside(base: Path, *parts: str) -> Path:
    """base 아래 경로만 허용 (.. · 절대경로로 밖으로 나가는 것을 막음). 모든 데이터 폴더 경로는 이 함수를 거침"""
    root = os.path.normpath(str(base))
    full = os.path.normpath(os.path.join(root, *[str(x) for x in parts]))
    if full != root and not full.startswith(root + os.sep):
        raise HTTPException(400, "bad path")
    return Path(full)


def lab_path(lid: str) -> Path:
    LAB_DIR.mkdir(parents=True, exist_ok=True)
    return inside(LAB_DIR, f"{safe_id(lid)}.json")


def topo_path(tid: str) -> Path:
    return inside(TOPO_DIR, f"{safe_id(tid)}.json")


def load_topo(tid: str) -> dict:
    p = topo_path(tid)
    F.check_topo_access(tid)
    if not p.exists():
        raise HTTPException(404, "topology not found")
    F.note_tid(tid)
    return json.loads(p.read_text(encoding="utf-8"))


def all_topos() -> list[dict]:
    out, may = [], F.allowed_topos(F.CTX_USER.get())
    for p in sorted(TOPO_DIR.glob("*.json")):
        t = jread(p, None)
        if t and (may is None or t.get("id") in may):
            out.append(t)
    return out


def node_of(tid: str, nid: str) -> dict:
    t = load_topo(tid)
    for n in t["nodes"]:
        if n["id"] == nid:
            return n
    raise HTTPException(404, "device not found")


def managed(n: dict) -> bool:
    return n.get("type") in MANAGED and bool((n.get("mgmt") or {}).get("host"))


F.bind(sys.modules[__name__])


def seed() -> None:
    if any(TOPO_DIR.glob("*.json")) or (DATA / "field.json").exists():   # 예시를 지우고 빈 상태로 시작한 경우 다시 만들지 않음
        return
    samples = FRONT / "samples.json"
    for t in jread(samples, []):
        jwrite(TOPO_DIR / f"{t['id']}.json", t)


seed()
for _p in (DATA / 'credentials.json', DATA / 'settings.json', DATA / 'zabbix.json', DATA / 'eve.json'):
    if _p.exists():
        jread(_p, None)   # 평문으로 남아 있던 비밀 값을 암호화
F.upgrade()


# ---------------------------------------------------------------- 사용자 · 권한
def hash_pw(pw: str, salt: str | None = None) -> tuple[str, str]:
    salt = salt or secrets.token_hex(16)
    return "s2:" + _kdf(pw, salt, 2 ** 15, 3), salt


def _kdf(pw: str, salt: str, n: int, p: int) -> str:
    return hashlib.scrypt(pw.encode("utf-8", "replace"), salt=bytes.fromhex(salt), n=n, r=8, p=p, maxmem=256 * n * 8).hex()


def pw_ok(pw: str, rec: dict) -> bool:
    """저장된 해시와 비교. 's2:' 가 없으면 v18.0 까지 쓰던 약한 계산(n=2^14, p=1)"""
    h = str(rec.get("hash") or "")
    if h.startswith("s2:"):
        return hmac.compare_digest(hash_pw(pw, rec["salt"])[0], h)
    return hmac.compare_digest(_kdf(pw, rec["salt"], 2 ** 14, 1), h)


def users() -> dict:
    return jread(USERS_FILE, {})


def admin_rec() -> dict:
    rec = jread(ADMIN_FILE, {})
    if ADMIN_PASSWORD and not (rec and pw_ok(ADMIN_PASSWORD, rec)):
        # 처음 실행이거나 ADMIN_PASSWORD_RESET=true 일 때만 환경변수 비밀번호로 덮어씀
        if not rec or os.getenv("ADMIN_PASSWORD_RESET", "false").lower() == "true":
            h, salt = hash_pw(ADMIN_PASSWORD)
            rec = {**{k: v for k, v in (rec or {}).items() if k == "ph"}, "hash": h, "salt": salt, "pwt": int(time.time())}
            jwrite(ADMIN_FILE, rec)
    return rec


_ADMIN = admin_rec()


_DUMMY_SALT = secrets.token_hex(16)


def _rehash(u: str, pw: str, rec: dict) -> None:
    """예전 계산으로 저장된 비밀번호는 맞게 로그인한 순간 새 계산으로 다시 저장"""
    if not str(rec.get("hash") or "").startswith("s2:"):
        h, salt = hash_pw(pw)
        user_save(u, {**user_rec(u), "hash": h, "salt": salt})


def check_login(u: str, pw: str) -> str | None:
    if hmac.compare_digest(u.encode("utf-8", "replace"), ADMIN_USER.encode()):      # 한글 이름이 와도 되게 바이트로 비교
        rec = jread(ADMIN_FILE, _ADMIN)
        if not pw_ok(pw, rec):
            return None
        _rehash(ADMIN_USER, pw, rec)
        return "admin"
    rec = users().get(u)
    if not rec:
        hash_pw(pw, _DUMMY_SALT)   # 없는 계정도 같은 시간이 걸리게 (계정 이름 추측 방지)
        return None
    if pw_ok(pw, rec):
        _rehash(u, pw, rec)
        return rec.get("role", "viewer")
    return None


SESSION_IDLE = max(5, int(os.getenv("SESSION_IDLE_MIN", "30"))) * 60   # 이 시간 동안 아무 요청이 없으면 로그아웃
LOCK_MAX = max(3, int(os.getenv("LOGIN_LOCK_FAILS", "5")))              # 계정별 연속 실패 허용 횟수
LOCK_MIN = max(1, int(os.getenv("LOGIN_LOCK_MIN", "15")))               # 잠금 시간(분)
LOCK_FILE = DATA / "lockout.json"


WEAK_PW = {"password", "passw0rd", "p@ssw0rd", "qwerty", "admin", "administrator", "welcome", "letmein", "fabricops", "cisco", "juniper", "huawei",
           "fortinet", "changeme", "iloveyou", "1q2w3e4r", "1qaz2wsx", "qwer1234", "asdf1234", "zxcv1234", "abc123", "abcd1234", "test", "root", "network"}
PW_HIST = 5
PW_MAX_DAYS = max(0, int(os.getenv("PASSWORD_MAX_DAYS", "0")))   # 0 이면 만료 없음


def pw_policy(pw: str, user: str = "", rec: dict | None = None) -> str | None:
    if len(pw) < 10:
        return "비밀번호는 10자 이상이어야 합니다"
    if len(pw) > 256:
        return "비밀번호가 너무 깁니다"
    kinds = sum(bool(re.search(r, pw)) for r in (r"[a-z]", r"[A-Z]", r"\d", r"[^A-Za-z0-9]"))
    if kinds < 3:
        return "영문 대문자 · 소문자 · 숫자 · 특수문자 중 3종류 이상을 섞어 주세요"
    low = re.sub(r"[^a-z0-9]", "", pw.lower().replace("@", "a").replace("0", "o").replace("1", "i").replace("$", "s").replace("3", "e"))
    if any(w.replace("0", "o").replace("@", "a") in low for w in WEAK_PW if len(w) >= 5) or re.search(r"(.)\1{3,}|0123|1234|2345|abcd|qwer", pw.lower()):
        return "흔히 쓰는 단어 · 키보드 순서 · 반복 글자가 들어 있습니다"
    if user and len(user) >= 3 and user.lower() in pw.lower():
        return "비밀번호에 사용자 이름을 넣을 수 없습니다"
    for h in ([{"hash": rec["hash"], "salt": rec["salt"]}] if rec and rec.get("hash") else []) + list((rec or {}).get("ph", [])):
        if pw_ok(pw, h):
            return f"최근 {PW_HIST}개 안에 쓴 비밀번호는 다시 쓸 수 없습니다"
    return None


def pw_store(rec: dict, pw: str) -> dict:
    """새 비밀번호 저장 + 이전 해시를 이력으로 (재사용 방지)"""
    old = [{"hash": rec["hash"], "salt": rec["salt"]}] if rec.get("hash") else []
    h, salt = hash_pw(pw)
    rec.update(hash=h, salt=salt, pwt=int(time.time()), ph=(old + list(rec.get("ph", [])))[:PW_HIST])
    return rec


# ---------------------------------------------------------------- 2단계 인증 (TOTP · RFC 6238, Google/Microsoft Authenticator 호환)
REQUIRE_2FA = os.getenv("REQUIRE_2FA", "off").lower()   # off | admin | all


def _totp(secret: str, ctr: int) -> str:
    key = base64.b32decode(secret.upper() + "=" * (-len(secret) % 8))
    d = hmac.new(key, struct.pack(">Q", ctr), hashlib.sha1).digest()
    o = d[-1] & 15
    return str((struct.unpack(">I", d[o:o + 4])[0] & 0x7FFFFFFF) % 1_000_000).zfill(6)


def totp_check(t: dict, code: str) -> int | None:
    """맞으면 사용한 시간 칸(counter). 앞뒤 30초 허용, 같은 코드 재사용 거부"""
    code = re.sub(r"\s", "", str(code or ""))
    if not re.fullmatch(r"\d{6}", code) or not t.get("secret"):
        return None
    now = int(time.time() // 30)
    for ctr in (now - 1, now, now + 1):
        if ctr > int(t.get("last", 0)) and hmac.compare_digest(_totp(t["secret"], ctr), code):
            return ctr
    return None


def user_rec(u: str) -> dict:
    return jread(ADMIN_FILE, {}) if u == ADMIN_USER else (users().get(u) or {})


def user_save(u: str, rec: dict) -> None:
    if u == ADMIN_USER:
        jwrite(ADMIN_FILE, rec)
    else:
        us = users()
        us[u] = rec
        jwrite(USERS_FILE, us)


def needs_2fa(u: str, role: str) -> bool:
    return REQUIRE_2FA == "all" or (REQUIRE_2FA == "admin" and role == "admin")


LOCK_GLOBAL = max(LOCK_MAX, int(os.getenv("LOGIN_LOCK_GLOBAL", "30")))   # 여러 IP 를 합쳐 이 횟수를 넘으면 계정 전체 잠금


def lock_state(u: str) -> dict:
    return jread(LOCK_FILE, {}).get(u, {})


def lock_left(u: str, ip: str = "") -> int:
    """잠금 남은 초: 그 IP 에서의 잠금(계정+IP) 또는 계정 전체 잠금"""
    d = jread(LOCK_FILE, {})
    now = time.time()
    return max(0, int(max(d.get(u, {}).get("until", 0), d.get(f"{u}|{ip}", {}).get("until", 0) if ip else 0) - now))


def lock_fail(u: str, ip: str = "") -> int:
    d = jread(LOCK_FILE, {})
    now = time.time()
    for k, lim in ((f"{u}|{ip}", LOCK_MAX), (u, LOCK_GLOBAL)):
        st = d.get(k, {"fails": []})
        st["fails"] = [t for t in st.get("fails", []) if now - t < LOCK_MIN * 60] + [now]
        if len(st["fails"]) >= lim:
            st["until"] = now + LOCK_MIN * 60
            st["fails"] = []
        d[k] = st
    jwrite(LOCK_FILE, d)
    return lock_left(u, ip)


_GHOST: dict = {}   # 없는 계정도 있는 계정과 똑같이 잠긴 것처럼 답함 (잠기는지로 계정이 있는지 알아낼 수 없게). 파일에는 남기지 않음


def ghost_left(u: str, ip: str) -> int:
    g = _GHOST.get((u, ip)) or {}
    return max(0, int(g.get("until", 0) - time.time()))


def ghost_fail(u: str, ip: str) -> bool:
    now = time.time()
    if len(_GHOST) > 2000:
        for k in list(_GHOST)[:1000]:
            _GHOST.pop(k, None)
    g = _GHOST.setdefault((u, ip), {"f": []})
    g["f"] = [t for t in g["f"] if now - t < LOCK_MIN * 60] + [now]
    if len(g["f"]) >= LOCK_MAX:
        g.update(until=now + LOCK_MIN * 60, f=[])
        return True
    return False


def lock_clear(u: str, ip: str | None = None) -> None:
    d = jread(LOCK_FILE, {})
    keys = [f"{u}|{ip}"] if ip else [k for k in d if k == u or k.startswith(u + "|")]
    if any(k in d for k in keys):
        for k in keys:
            d.pop(k, None)
        jwrite(LOCK_FILE, d)


SESSION_MAX = max(1, int(os.getenv("SESSION_MAX_HOURS", "12"))) * 3600   # 활동이 있어도 이 시간이 지나면 다시 로그인
SESS_FILE = DATA / "session_state.json"   # {"epoch": {사용자: 세대}, "revoked": {세션ID: 만료 시각}}
_SS: dict = {}


def _ss() -> dict:
    if not _SS:
        v = jread(SESS_FILE, {})
        _SS.update(epoch=v.get("epoch", {}), revoked={k: t for k, t in v.get("revoked", {}).items() if t > time.time()})
    return _SS


def _ss_save() -> None:
    s = _ss()
    s["revoked"] = {k: t for k, t in s["revoked"].items() if t > time.time()}
    jwrite(SESS_FILE, {"epoch": s["epoch"], "revoked": s["revoked"]})


def bump_epoch(u: str) -> None:
    """이 사용자의 모든 세션 무효화 (비밀번호 변경 · 계정 삭제 · 권한 변경 · 전체 로그아웃)"""
    s = _ss()
    s["epoch"][u] = int(s["epoch"].get(u, 0)) + 1
    _ss_save()


def new_session(req, u: str) -> None:
    req.session.clear()
    req.session.update(user=u, sid=secrets.token_urlsafe(18), ep=int(_ss()["epoch"].get(u, 0)), iat=int(time.time()), la=int(time.time()))


def who(req) -> tuple[str | None, str]:
    u = req.session.get("user")
    if not u:
        return None, ""
    now = int(time.time())
    st = _ss()
    if (now - int(req.session.get("la", now)) > SESSION_IDLE or now - int(req.session.get("iat", 0)) > SESSION_MAX
            or req.session.get("sid") in st["revoked"] or int(req.session.get("ep", -1)) != int(st["epoch"].get(u, 0))):
        req.session.clear()
        return None, ""
    if now - int(req.session.get("la", 0)) > 30:
        req.session["la"] = now
    if u == ADMIN_USER:
        return u, "admin"
    rec = users().get(u)
    if not rec:
        return None, ""
    return u, rec.get("role", "viewer")


LIMITED_OK = ("/api/me", "/api/logout", "/api/health")


_RL: dict = {}


def rate(u: str, key: str, per_min: int) -> None:
    """무거운 작업(일괄 명령 · 탐색 · 백업 · 외부 조회)을 사용자마다 분당 N회로"""
    now = time.time()
    q = [t for t in _RL.get((u, key), []) if now - t < 60]
    if len(q) >= per_min:
        raise HTTPException(429, f"너무 자주 요청했습니다 — 1분에 {per_min}번까지")
    _RL[(u, key)] = q + [now]


def need(req: Request, role: str = "viewer") -> str:
    u, r = who(req)
    if not u:
        raise HTTPException(401, "login required")
    if (req.session.get("need2fa") or req.session.get("mustpw")) and not req.url.path.startswith(LIMITED_OK):
        raise HTTPException(403, "2단계 인증 등록이 필요합니다" if req.session.get("need2fa") else "비밀번호를 바꿔야 합니다 (만료)")
    if ROLE_N.get(r, 0) < ROLE_N[role]:
        raise HTTPException(403, "forbidden")
    F.CTX_USER.set(u)   # 이 요청이 끝날 때까지 load_topo · all_topos 가 이 사용자의 권한을 봄
    F.check_path(req.url.path)
    for v in (req.path_params.get("tid"), req.query_params.get("tid"), req.query_params.get("topo")):
        F.check_topo_access(v or "")
    return u


# ---------------------------------------------------------------- 실시간 상태 · 이벤트
STATE: dict[str, dict] = {}       # tid -> {"source", "nodes": {nid: {...}}, "metrics": {...}, "t"}
FAILS: dict[tuple, int] = {}      # (tid, nid) -> 연속 실패 수
SUBS: dict[int, tuple] = {}       # WebSocket 구독자: id -> (ws, {"tid": ...})
EVENTS: list[dict] = []           # 최근 이벤트 (메모리)
MAINT = jread(MAINT_FILE, {})     # tid -> nid -> {until, note, by}


def load_events() -> None:
    if EVENTS_FILE.exists():
        for line in EVENTS_FILE.read_text(encoding="utf-8").splitlines()[-2000:]:
            try:
                EVENTS.append(json.loads(line))
            except json.JSONDecodeError:
                pass


load_events()


def persist_events() -> None:
    EVENTS_FILE.write_text("".join(json.dumps(e, ensure_ascii=False) + "\n" for e in EVENTS[-2000:]), encoding="utf-8")


def maint_of(tid: str) -> dict:
    now = time.time()
    m = MAINT.get(tid, {})
    expired = [k for k, v in m.items() if v.get("until", 0) / 1000 < now]
    for k in expired:
        m.pop(k, None)
    if expired:
        jwrite(MAINT_FILE, MAINT)
    return {k: v for k, v in m.items() if v.get("from", 0) / 1000 <= now}


def plan_of(tid: str) -> dict:
    """예약된 점검 (아직 시작 전)"""
    now = time.time()
    return {k: v for k, v in MAINT.get(tid, {}).items() if v.get("from", 0) / 1000 > now and v.get("until", 0) / 1000 >= now}


async def broadcast(msg: dict, tid: str | None = None) -> None:
    dead = []
    for k, (ws, sub) in list(SUBS.items()):
        if msg.get("type") == "status" and tid and sub.get("tid") != tid:
            continue
        may = F.allowed_topos(sub.get("user") or "")
        if may is not None:
            mt = tid or (msg.get("event") or msg.get("log") or {}).get("tid") or (msg.get("active") if msg.get("type") == "site" else "")
            if msg.get("type") not in ("ack", "escalated", "x") and mt not in may:
                continue
        try:
            await ws.send_text(json.dumps(msg, ensure_ascii=False))
        except Exception:
            dead.append(k)
    for k in dead:
        SUBS.pop(k, None)


async def emit(tid: str, tname: str, nid: str, sev: str, msg: str, name: str = "", **extra) -> dict:
    """extra: key(같은 문제끼리 묶는 값 · 해결 시 이 값으로 해제), zbx(Zabbix eventid), cause(원인 장비 이름)"""
    ev = {"id": uuid.uuid4().hex[:12], "t": now_iso(), "tid": tid, "tname": tname, "node": nid, "name": name or nid,
          "sev": sev, "msg": msg, "ack": False, "ackBy": "", "maint": nid in maint_of(tid),
          **{k: v for k, v in extra.items() if v not in (None, "")}}
    if sev == "ok":
        key = extra.get("key") or "node"
        for e in EVENTS:
            if e["tid"] == tid and e["node"] == nid and e["sev"] != "ok" and not e.get("cleared") \
                    and (e.get("key") or ("node" if e["sev"] == "crit" else "")) == key:
                e["cleared"] = True
                e["clearedAt"] = ev["t"]
        persist_events()
    EVENTS.append(ev)
    del EVENTS[:-2000]
    with EVENTS_FILE.open("a", encoding="utf-8") as f:
        f.write(json.dumps(ev, ensure_ascii=False) + "\n")
    await broadcast({"type": "event", "event": ev})
    if not ev["maint"] and not ev.get("cause"):   # 상위 장비 장애로 함께 끊긴 장비는 외부 알림을 따로 보내지 않음
        asyncio.create_task(notify(ev))
    return ev


# ---------------------------------------------------------------- Zabbix 연결 설정 (화면에서 입력 → data/zabbix.json, 없으면 환경변수)
ZBX_FILE = DATA / "zabbix.json"
_zc: dict = {"t": 0, "v": None}


def zurl(u: str) -> str:
    u = (u or "").strip().rstrip("/")
    if u and not u.endswith("api_jsonrpc.php"):
        u += "/api_jsonrpc.php"
    if u and not re.match(r"^https?://", u):
        u = "http://" + u
    return u


def zcfg() -> dict:
    if time.time() - _zc["t"] > 5 or _zc["v"] is None:
        f = jread(ZBX_FILE, {})
        v = {"url": zurl(f.get("url") or ZBX_ENV["url"]), "token": f.get("token") or ZBX_ENV["token"],
             "verify": f.get("verify", ZBX_ENV["verify"]), "src": "ui" if f.get("url") else ("env" if ZBX_ENV["url"] else "")}
        _zc.update(t=time.time(), v=v)
    return _zc["v"]


def zon() -> bool:
    c = zcfg()
    return bool(c["url"] and c["token"])


# ---------------------------------------------------------------- 상태 점검
CHECK_SEM = asyncio.Semaphore(int(os.getenv("CHECK_CONCURRENCY", "48")))   # 장비 수백 대를 한꺼번에 찌르지 않게
async def tcp_check(host: str, port: int) -> float | None:
    t0 = time.perf_counter()
    try:
        _, w = await asyncio.wait_for(asyncio.open_connection(host, port), timeout=2)
        w.close()
        return round((time.perf_counter() - t0) * 1000, 1)
    except Exception:
        return None


async def icmp_check(host: str) -> float | None:
    if not PING or not re.match(r"^[A-Za-z0-9][A-Za-z0-9.\-:]*$", host):
        return None
    cmd = [PING, "-n", "1", "-w", "1000", host] if IS_WIN else [PING, "-c", "1", "-W", "1", host]
    try:
        p = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        out, _ = await asyncio.wait_for(p.communicate(), timeout=3)
    except Exception:
        return None
    if p.returncode != 0:
        return None
    m = re.search(r"(?:time|시간)[=<]\s*([\d.]+)", out.decode("cp949" if IS_WIN else "utf-8", errors="replace"))
    return float(m.group(1)) if m else 0.5


async def check_node(n: dict) -> tuple[bool, float | None, str]:
    async with CHECK_SEM:
        return await _check_node(n)


async def _check_node(n: dict) -> tuple[bool, float | None, str]:
    host, port = n["mgmt"]["host"], int(n["mgmt"].get("port") or 22)
    if n["mgmt"].get("proto") == "telnet":   # PNETLab/EVE 콘솔 포트: 서버 IP는 항상 응답하므로 포트만 확인
        lat = await tcp_check(host, port) if port else None
        return lat is not None, lat, "telnet" if lat is not None else "none"
    jobs = {}
    if "icmp" in CHECK_METHOD:
        jobs["icmp"] = icmp_check(host)
    if "tcp" in CHECK_METHOD or not PING:
        jobs["tcp"] = tcp_check(host, port)
    res = dict(zip(jobs, await asyncio.gather(*jobs.values())))
    ok = [k for k, v in res.items() if v is not None]
    lat = res.get("icmp") if res.get("icmp") is not None else res.get("tcp")
    return bool(ok), lat, "+".join(ok) or "none"


class ZbxError(RuntimeError):
    pass


async def zabbix(method: str, params: dict):
    async with httpx.AsyncClient(timeout=10, verify=zcfg()["verify"]) as c:
        r = await c.post(zcfg()["url"], json={"jsonrpc": "2.0", "method": method, "params": params, "id": 1},
                         headers={"Authorization": f"Bearer {zcfg()['token']}", "Content-Type": "application/json-rpc"})
        r.raise_for_status()
        j = r.json()
        if "error" in j:
            raise ZbxError(j["error"])
        return j["result"]


async def status_zabbix(nodes: list[dict]) -> tuple[dict, dict, dict]:
    names = {n.get("zabbix") or n["name"]: n["id"] for n in nodes}
    hosts = await zabbix("host.get", {"output": ["hostid", "host"], "filter": {"host": list(names)},
                                      "selectInterfaces": ["available"]})
    hid = {h["hostid"]: names.get(h["host"]) for h in hosts}
    out = {nid: {"state": "unknown", "problems": []} for nid in names.values()}
    met: dict = {}
    for h in hosts:
        avail = {str(i.get("available")) for i in h.get("interfaces", [])}
        # 1 사용 가능 · 2 사용 불가 · 0 아직 모름 (ICMP 템플릿 트리거가 따로 down 을 알려 줌)
        st = "up" if "1" in avail else "down" if "2" in avail else "up_unknown"
        out[hid[h["hostid"]]]["state"] = "up" if st == "up_unknown" else st
        out[hid[h["hostid"]]]["zavail"] = st
    if hid:
        trig = await zabbix("trigger.get", {"hostids": list(hid), "only_true": True, "monitored": True,
                                            "skipDependent": True, "filter": {"value": 1}, "expandDescription": True,
                                            "output": ["triggerid", "description", "priority", "lastchange"],
                                            "selectHosts": ["hostid"], "selectLastEvent": ["eventid"]})
        for t in trig:
            for h in t.get("hosts", []):
                nid = hid.get(h["hostid"])
                if not nid:
                    continue
                sev = int(t.get("priority", 0))
                out[nid]["problems"].append({"severity": sev, "desc": t["description"], "since": int(t["lastchange"]),
                                             "eventid": (t.get("lastEvent") or {}).get("eventid")})
                if sev >= 4:
                    out[nid]["state"] = "down"
        # 지표 (템플릿마다 이름이 달라 이름으로 찾음: CPU utilization / Memory utilization / Temperature / Uptime)
        # 장비가 많을 때 Zabbix 부담을 줄이려고 30초마다만 다시 읽음
        ck = ",".join(sorted(hid))
        if MET_CACHE.get(ck, (0, None))[0] > time.time() - 30:
            return out, MET_CACHE[ck][1], {nid: h for h, nid in hid.items() if nid}
        items = await zabbix("item.get", {"hostids": list(hid), "output": ["hostid", "name", "key_", "lastvalue"],
                                          "monitored": True, "search": {"name": ["CPU utilization", "Memory utilization", "Temperature", "uptime"]},
                                          "searchByAny": True})
        for it in items:
            nid = hid.get(it["hostid"])
            if not nid:
                continue
            m = met.setdefault(nid, {})
            nm = it["name"].lower()
            try:
                v = float(it["lastvalue"])
            except (TypeError, ValueError):
                continue
            if "cpu utilization" in nm and "cpu" not in m:
                m["cpu"] = round(v, 1)
            elif "memory utilization" in nm and "mem" not in m:
                m["mem"] = round(v, 1)
            elif "temperature" in nm and "tmp" not in m:
                m["tmp"] = round(v, 1)
            elif "uptime" in nm and "up" not in m:
                m["up"] = int(v)
    nid2host = {nid: h for h, nid in hid.items() if nid}
    if hid:
        MET_CACHE[",".join(sorted(hid))] = (time.time(), met)
    return out, met, nid2host


MET_CACHE: dict = {}


async def zabbix_links(t: dict, nid2host: dict) -> dict:
    """링크에 a_if(포트 이름)가 있으면 그 장비 인터페이스의 Bits received/sent 로 사용률 계산"""
    want = [(i, l) for i, l in enumerate(t["links"]) if l.get("a_if") and l["a"] in nid2host]
    if not want:
        return {}
    items = await zabbix("item.get", {"hostids": list({nid2host[l["a"]] for _, l in want}), "output": ["hostid", "name", "lastvalue"],
                                      "monitored": True, "search": {"name": ["Bits received", "Bits sent"]}, "searchByAny": True})
    out = {}
    for i, l in want:
        hid = nid2host[l["a"]]
        rx = tx = 0.0
        for it in items:
            if it["hostid"] != hid or f"Interface {l['a_if']}" not in it["name"] and f"{l['a_if']}(" not in it["name"] and f"{l['a_if']}:" not in it["name"]:
                continue
            try:
                v = float(it["lastvalue"]) / 1e6
            except (TypeError, ValueError):
                continue
            if "received" in it["name"]:
                rx = max(rx, v)
            else:
                tx = max(tx, v)
        bw = float(l.get("bw") or {"utp": 1000, "fiber": 10000, "ha": 40000, "leased": 1000, "tunnel": 500}.get(l.get("kind", "utp"), 1000))
        if rx or tx:
            out[str(i)] = {"u": round(max(rx, tx) / bw, 3), "mbps": round(max(rx, tx), 1), "dir": 0 if tx >= rx else 1, "bw": bw, "a": tx, "b": rx}
    return out


async def check_topo(t: dict) -> dict:
    tid = t["id"]
    if t.get("eve"):
        try:
            await eve_refresh(t)
        except Exception as e:
            print("eve refresh", e)
    nodes = [n for n in t["nodes"] if managed(n)]
    source, err, met = "tcp", None, {}
    raw: dict = {}
    links: dict = {}
    if zon():
        try:
            raw, met, nid2host = await status_zabbix(nodes)
            source = "zabbix"
            try:
                links = await zabbix_links(t, nid2host)
            except Exception as e:
                print("zabbix link util", e)
        except Exception as e:
            err = str(e)[:200]
    if source == "tcp":
        res = await asyncio.gather(*(check_node(n) for n in nodes))
        for n, (ok, lat, via) in zip(nodes, res):
            raw[n["id"]] = {"state": "up" if ok else "down", "problems": [], "via": via}
            met[n["id"]] = {"lat": lat}
    prev = {k: ({**v, "state": v["was"]} if v.get("reason") == "local_down" and v.get("was") else v) for k, v in STATE.get(tid, {}).get("nodes", {}).items()}
    was_up = [k for k, v in prev.items() if v.get("state") == "up" and k in raw]
    lost_all = source == "tcp" and len(was_up) >= 2 and not any(v["state"] == "up" for v in raw.values())
    if lost_all and not (await F.net_now())["gw"]:     # 장비가 아니라 내 쪽 연결이 끊긴 것: 장비 장애로 세지 않음
        if not LOCAL.get(tid):
            LOCAL[tid] = time.time()
            await emit(tid, t.get("name", tid), "", "crit", f"이 PC 의 네트워크 연결이 끊겼습니다 (랜선 · 무선랜 확인). 장비 {len(was_up)}대의 상태를 알 수 없습니다", "내 연결", key="local")
        final = {k: {"state": "unknown", "reason": "local_down", "was": prev.get(k, {}).get("state", ""), "problems": []} for k in raw}
        STATE[tid] = {"source": source, "error": "local_down", "nodes": final, "metrics": {}, "links": {}, "t": now_iso()}
        record_history(tid, final, {})
        await broadcast({"type": "status", "tid": tid, "source": source, "nodes": final, "metrics": {}, "links": {}, "maint": maint_of(tid), "plan": plan_of(tid), "local_down": True}, tid)
        return STATE[tid]
    if LOCAL.pop(tid, None):
        for n in nodes:
            FAILS.pop((tid, n["id"]), None)
        await emit(tid, t.get("name", tid), "", "ok", "이 PC 의 네트워크 연결이 돌아왔습니다", "내 연결", key="local")
    final = {}
    byid = {n["id"]: n for n in nodes}
    eve_stopped = {n["id"] for n in nodes if n.get("eve") and n["eve"].get("status") == "stopped"}
    for nid, s in raw.items():
        key = (tid, nid)
        old = prev.get(nid, {})
        if nid in eve_stopped:   # 랩에서 꺼 둔 노드는 장애가 아님
            final[nid] = {"state": "unknown", "reason": "stopped", "problems": []}
            continue
        if s["state"] == "down":
            FAILS[key] = FAILS.get(key, 0) + 1
            if FAILS[key] < FAIL_THRESHOLD and old.get("state") == "up":
                s = {**s, "state": "up"}          # 한 번 실패는 재확인 (오탐 방지)
            elif source == "tcp" and old.get("state") not in ("up", "down"):
                # 한 번도 응답한 적 없는 장비는 장애가 아니라 '연결 안 됨' (예시 IP · 경로 미설정 · SSH 미허용)
                s = {**s, "state": "unknown", "reason": "never_reached"}
        else:
            FAILS[key] = 0
        final[nid] = s
    # 이번 주기의 장애 장비 전체를 먼저 구한 뒤 알림 (상위 장비 장애로 함께 끊긴 장비를 원인과 묶기 위해)
    down_all = {k for k, v in final.items() if v.get("state") == "down"}
    tname = t.get("name", tid)
    newly = {k for k in down_all if prev.get(k, {}).get("state") == "up"}
    why = F.causes(t, down_all, impacted_py, topo_root) if newly else {}
    total = len(newly) >= 3 and not any(v.get("state") == "up" for v in final.values())
    if total and not TOTAL.get(tid):                   # 하나도 응답하지 않으면 장비마다 알리지 않고 한 건으로
        TOTAL[tid] = time.time()
        rt = topo_root(t)
        await emit(tid, tname, "", "crit", f"장비 {len(down_all)}대가 한꺼번에 응답하지 않습니다. 이 PC 의 연결은 정상이므로 VPN · 방화벽 · "
                   + (f"기준 장비({byid[rt]['name']})" if rt in byid else "코어 장비") + " 부터 확인하세요", "전체", key="total")
    elif TOTAL.get(tid) and any(v.get("state") == "up" for v in final.values()):
        TOTAL.pop(tid, None)
        await emit(tid, tname, "", "ok", "장비 응답이 다시 들어옵니다", "전체", key="total")
    for nid, s in final.items():
        old = prev.get(nid, {})
        name = byid[nid]["name"]
        if s.get("reason") == "stopped":
            continue
        if old.get("state") == "up" and s["state"] == "down":
            p0 = s["problems"][0] if s.get("problems") else {}
            desc = p0.get("desc") or ("장비 응답 없음 (Zabbix 수집 실패)" if source == "zabbix" else "장비 응답 없음 (ICMP · SSH 모두 실패)")
            cause = "전체 응답 없음" if TOTAL.get(tid) else byid[why[nid]]["name"] if why.get(nid) in byid else ""
            if cause:
                desc = f"{desc} · 상위 장애 영향 (원인: {cause})"
            else:
                imp = impacted_py(t, {nid})
                if imp:
                    desc += f" · 영향(고립) {len(imp)}대"
            await emit(tid, tname, nid, "crit", desc, name, key="node", zbx=p0.get("eventid"), cause=cause)
        elif old.get("state") == "down" and s["state"] == "up":
            await emit(tid, tname, nid, "ok", "장비 응답 복구", name, key="node")
        if not old:
            continue
        oldp = {p["desc"]: p for p in old.get("problems", [])}
        newp = {p["desc"]: p for p in s.get("problems", [])}
        for d, p in newp.items():
            if d not in oldp and s["state"] != "down":
                await emit(tid, tname, nid, "crit" if p["severity"] >= 4 else "warn", d, name,
                           key="p:" + d, zbx=p.get("eventid"))
        for d in oldp:
            if d not in newp and s["state"] != "down" and old.get("state") != "down":
                await emit(tid, tname, nid, "ok", "해결 · " + d, name, key="p:" + d)
    # 응답 지연 경고 (설정값 ms 이상이 3번 연속이면 경고, 내려가면 해제)
    thr = int((settings().get("notify") or {}).get("lat_ms") or 0)
    if thr:
        for nid, s in final.items():
            lat = (met.get(nid) or {}).get("lat")
            k = (tid, nid)
            if s.get("state") == "up" and lat is not None and lat >= thr:
                LATN[k] = LATN.get(k, 0) + 1
                if LATN[k] == 3:
                    await emit(tid, t.get("name", tid), nid, "warn", f"응답 지연 {lat:.0f}ms (기준 {thr}ms)", byid[nid]["name"], key="lat")
            else:
                if LATN.get(k, 0) >= 3 and s.get("state") == "up":
                    await emit(tid, t.get("name", tid), nid, "ok", "응답 지연 해소", byid[nid]["name"], key="lat")
                LATN[k] = 0
    for _nid, _m in (globals().get("METRIC_OVERLAY") or {}).get(tid, {}).items():   # SNMP 수집값 (Zabbix 값이 없을 때만 채움)
        if _nid in final:
            _d = met.setdefault(_nid, {})
            for _k, _v in _m.items():
                if _d.get(_k) is None:
                    _d[_k] = _v
    STATE[tid] = {"source": source, "error": err, "nodes": final, "metrics": met, "links": links, "t": now_iso()}
    _new = record_history(tid, final, met)
    if _new:
        try:
            await asyncio.to_thread(M.status_insert_many, _new)
        except Exception as e:                       # 저장에 실패해도 감시는 멈추지 않음
            print("상태 이력 저장 실패", e)
    await broadcast({"type": "status", "tid": tid, "source": source, "nodes": final, "metrics": met, "links": links,
                     "maint": maint_of(tid), "plan": plan_of(tid)}, tid)
    return STATE[tid]


NOTRANSIT = {"pc", "ap", "pda"}
LATN: dict = {}


LOCAL: dict = {}     # tid -> 내 연결이 끊긴 시각
TOTAL: dict = {}     # tid -> 전체 응답 없음으로 묶어 알린 시각


def _reach(t: dict, root: str, down: set) -> set:
    ty = {n["id"]: n.get("type") for n in t["nodes"]}
    adj: dict = {n["id"]: [] for n in t["nodes"]}
    for l in t["links"]:
        if l["a"] in down or l["b"] in down or l["a"] not in adj or l["b"] not in adj:
            continue
        adj[l["a"]].append(l["b"])
        adj[l["b"]].append(l["a"])
    seen, q = {root}, [root]
    while q:
        u = q.pop()
        if u != root and ty.get(u) in NOTRANSIT:
            continue
        for v in adj[u]:
            if v not in seen:
                seen.add(v)
                q.append(v)
    return seen


def topo_root(t: dict, deg: dict | None = None, ms: list | None = None) -> str | None:
    """기준 장비: 직접 정한 것, 없으면 연결이 가장 많은 관리 장비"""
    if any(n["id"] == t.get("root") for n in t["nodes"]):
        return t["root"]
    if deg is None:
        deg = {}
        for l in t["links"]:
            deg[l["a"]] = deg.get(l["a"], 0) + 1
            deg[l["b"]] = deg.get(l["b"], 0) + 1
    ms = [n for n in t["nodes"] if managed(n)] if ms is None else ms
    return max(ms, key=lambda n: deg.get(n["id"], 0))["id"] if ms else None


def impacted_py(t: dict, down: set) -> set:
    """장애 장비 때문에 기준 장비에서 닿을 수 없게 된 관리 장비 (화면의 영향 분석과 같은 방식)"""
    deg: dict = {}
    for l in t["links"]:
        deg[l["a"]] = deg.get(l["a"], 0) + 1
        deg[l["b"]] = deg.get(l["b"], 0) + 1
    ms = [n for n in t["nodes"] if managed(n)]
    root = topo_root(t, deg, ms)
    if not root or root in down:
        return set()
    base, now = _reach(t, root, set()), _reach(t, root, down)
    return {n["id"] for n in ms if n["id"] not in down and n["id"] in base and n["id"] not in now}


HIST: dict = {}   # tid -> nid -> deque[[ts, lat, cpu, mem, state]]  (1분 간격, 24시간)


def record_history(tid: str, nodes: dict, met: dict) -> list:
    """메모리 이력에 1분 간격으로 쌓고, 이번에 새로 쌓은 줄을 돌려준다 (파일에 저장하는 쪽에서 씀)"""
    now = int(time.time())
    h = HIST.setdefault(tid, {})
    new = []
    for nid, s in nodes.items():
        d = h.setdefault(nid, deque(maxlen=1440))
        if d and now - d[-1][0] < 55:
            continue
        m = met.get(nid, {})
        row = [now, m.get("lat"), m.get("cpu"), m.get("mem"), s.get("state")]
        d.append(row)
        new.append((now, tid, nid, row[1], row[2], row[3], row[4]))
    return new


def restore_history() -> int:
    """서버를 켤 때 파일에 남은 최근 24시간 이력을 메모리로 되살린다. 실패해도 서버는 그대로 시작."""
    try:
        alive = {t["id"]: {n["id"] for n in t.get("nodes", [])} for t in all_topos()}
        n = 0
        for (tid, nid), rows in M.status_recent(24, 1440).items():
            if nid in alive.get(tid, ()):
                HIST.setdefault(tid, {})[nid] = deque(rows, maxlen=1440)
                n += len(rows)
        return n
    except Exception as e:
        print("상태 이력 복원 실패", e)
        return 0


LOOP = {"t": 0.0, "wall": 0.0, "gap": 0.0}   # 마지막으로 점검을 끝낸 시각 (관제가 멈췄는지 볼 때 씀)


async def monitor_loop() -> None:
    while True:
        t0 = time.time()
        gap = t0 - LOOP["wall"] if LOOP["wall"] else 0
        if gap > max(90, MONITOR_INTERVAL * 4):        # 노트북이 잠들었다 깨어남 (또는 서버가 멈췄다 이어짐)
            FAILS.clear()
            LOOP["gap"] = gap
            print(f"점검 공백 {gap / 60:.0f}분 (절전 등)")
            for t in all_topos():
                if F.monitored(t.get("id", "")):
                    await emit(t["id"], t.get("name", t["id"]), "", "info", f"{datetime.fromtimestamp(LOOP['wall']):%H:%M}부터 {gap / 60:.0f}분 동안 관제가 멈춰 있었습니다 (절전 · 종료). 이 사이의 장애는 알 수 없습니다", "관제", key="gap")
            for _ in range(6):                         # 무선랜이 다시 붙을 때까지 최대 30초 기다림 (깨어나자마자 전체 장애로 보지 않게)
                if (await F.net_now())["gw"]:
                    break
                await asyncio.sleep(5)
        LOOP["wall"] = time.time()
        try:
            await F.watch_net()
        except Exception as e:
            print("net watch", type(e).__name__, e)
        for t in all_topos():
            if not F.monitored(t.get("id", "")):
                continue
            try:
                await check_topo(t)
            except Exception as e:
                print("monitor error", t.get("id"), e)
        LOOP["t"] = LOOP["wall"] = time.time()
        await asyncio.sleep(max(1, MONITOR_INTERVAL - (time.time() - t0)))


async def escalate_loop() -> None:
    """미확인 장애 에스컬레이션: 설정한 시간(분) 동안 아무도 확인하지 않은 장애를 한 번 더 알림"""
    while True:
        await asyncio.sleep(30)
        try:
            m = int(settings()["notify"].get("escalate_min") or 0)
            if not m:
                continue
            now = time.time()
            for e in list(EVENTS):
                if e["sev"] != "crit" or e.get("ack") or e.get("cleared") or e.get("maint") or e.get("cause") or e.get("escalated"):
                    continue
                age = now - datetime.fromisoformat(e["t"]).timestamp()
                if age < m * 60 or age > 86400:
                    continue
                e["escalated"] = now_iso()
                persist_events()
                audit("system", "장애 에스컬레이션", e.get("name", e["node"]), minutes=m)
                await broadcast({"type": "escalated", "id": e["id"], "t": e["escalated"]})
                asyncio.create_task(notify({**e, "escalated": True, "escMin": m}))
        except Exception as ex:
            print("escalate", ex)


# ---------------------------------------------------------------- Syslog 수신
SYSLOG: deque = deque(maxlen=20000)       # {t, tid, node, name, host, sev, fac, msg}
SYSLOG_HOOKS: list = []                   # brain.py 등이 모든 syslog 한 줄을 받아 학습 (동기 · 가벼운 함수만)
_hostmap: dict = {"t": 0, "m": {}}
_sl_last: dict = {}
SLSEV = ["emerg", "alert", "crit", "err", "warning", "notice", "info", "debug"]


def host_index() -> dict:
    """관리 IP → (토폴로지, 장비) 를 60초마다 다시 만듦"""
    if time.time() - _hostmap["t"] > 60:
        m = {}
        for t in all_topos():
            for n in t["nodes"]:
                for ip in {(n.get("mgmt") or {}).get("host"), n.get("ip")}:
                    if ip:
                        m.setdefault(ip, (t["id"], t.get("name", t["id"]), n["id"], n["name"]))
        _hostmap.update(t=time.time(), m=m)
    return _hostmap["m"]


def parse_syslog(data: bytes) -> tuple[int, int, str]:
    txt = data.decode("utf-8", "replace").strip()
    mm = re.match(r"^<(\d{1,3})>(.*)$", txt, re.S)
    if not mm:
        return 1, 6, txt[:1000]
    pri, rest = int(mm.group(1)), mm.group(2)
    rest = re.sub(r"^1 \S+ \S+ \S+ \S+ \S+ (?:-|\[.*?\]) ?", "", rest)                   # RFC5424 머리
    rest = re.sub(r"^[A-Z][a-z]{2} +\d{1,2} \d\d:\d\d:\d\d (?:\S+ )?", "", rest)    # RFC3164 시각 · 호스트
    return pri >> 3, pri & 7, rest.strip()[:1000]


SL_RATE = max(1, int(os.getenv("SYSLOG_RATE", "200")))            # 출발지마다 초당 받는 최대 건수 (넘으면 버림)
SL_KNOWN_ONLY = os.getenv("SYSLOG_KNOWN_ONLY", "false").lower() == "true"   # true 면 토폴로지에 있는 장비 IP 만 받음
SL_ALARM_CAP = max(1, int(os.getenv("SYSLOG_ALARM_CAP", "20")))   # 장비마다 5분에 올리는 syslog 알람 최대 수
_sl_bucket: dict = {}
_sl_alarms: dict = {}
SL_DROPS = {"rate": 0, "unknown": 0, "cap": 0}


def _sl_allow(src: str) -> bool:
    now = time.time()
    tok, t0 = _sl_bucket.get(src, (SL_RATE, now))
    tok = min(SL_RATE, tok + (now - t0) * SL_RATE)
    if tok < 1:
        _sl_bucket[src] = (tok, now)
        return False
    _sl_bucket[src] = (tok - 1, now)
    if len(_sl_bucket) > 10000:   # 위조 출발지가 많아도 메모리가 늘지 않게
        for k in list(_sl_bucket)[:5000]:
            _sl_bucket.pop(k, None)
    return True


async def on_syslog(data: bytes, addr: tuple) -> None:
    if len(data) > 8192 or not _sl_allow(addr[0]):
        SL_DROPS["rate"] += 1
        return
    hit = host_index().get(addr[0])
    if SL_KNOWN_ONLY and not hit:
        SL_DROPS["unknown"] += 1
        return
    fac, sev, msg = parse_syslog(data)
    tid, tname, nid, name = hit if hit else ("", "", "", addr[0])
    rec = {"t": now_iso(), "tid": tid, "node": nid, "name": name, "host": addr[0], "sev": sev, "fac": fac, "msg": msg}
    SYSLOG.append(rec)
    for h in SYSLOG_HOOKS:
        try:
            h(rec)
        except Exception as e:
            print("syslog hook", e)
    await broadcast({"type": "syslog", "log": rec}, tid or None)
    if hit and sev <= SYSLOG_ALARM and nid not in maint_of(tid):
        key = (tid, nid, re.sub(r"\d+", "#", msg)[:120])
        win = [t for t in _sl_alarms.get((tid, nid), []) if time.time() - t < 300]
        if len(win) >= SL_ALARM_CAP:   # 문구를 바꿔 가며 쏟아부어도 알림 폭주가 안 나게
            SL_DROPS["cap"] += 1
            _sl_alarms[(tid, nid)] = win
            return
        if time.time() - _sl_last.get(key, 0) > 300:   # 같은 내용은 5분에 한 번만 알람
            _sl_last[key] = time.time()
            _sl_alarms[(tid, nid)] = win + [time.time()]
            if len(_sl_last) > 20000:
                _sl_last.clear()
            await emit(tid, tname, nid, "crit" if sev <= 2 else "warn", f"[syslog {SLSEV[sev]}] {msg[:300]}", name, key="syslog")


class SyslogProto(asyncio.DatagramProtocol):
    def datagram_received(self, data, addr):
        asyncio.create_task(on_syslog(data, addr))


@asynccontextmanager
async def lifespan(_app):
    restore_history()
    tasks = [asyncio.create_task(monitor_loop()), asyncio.create_task(escalate_loop()), asyncio.create_task(backup_loop()), asyncio.create_task(housekeeping_loop())]
    tasks += [asyncio.create_task(f()) for f in EXT_START]
    tr = None
    if SYSLOG_PORT:
        try:
            tr, _ = await asyncio.get_running_loop().create_datagram_endpoint(SyslogProto, local_addr=("0.0.0.0", SYSLOG_PORT))
            print(f"syslog: udp/{SYSLOG_PORT} 수신 중")
        except OSError as e:
            print("syslog 수신 실패", e)
    yield
    for t in tasks:
        t.cancel()
    if tr:
        tr.close()


app = FastAPI(title="FabricOps", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
PUBLIC_API = {("GET", "/api/health"), ("POST", "/api/login"), ("POST", "/api/logout")}


class AuthGate:
    """로그인하지 않은 요청은 어떤 API 에도 닿지 못하게 함. API 마다 하는 권한 검사(need)와 별개의 두 번째 잠금"""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope.get("path", "").startswith("/api") and (scope["method"], scope["path"]) not in PUBLIC_API:
            if not who(Request(scope))[0]:
                return await _plain(send, 401, "login required")
        return await self.app(scope, receive, send)


app.add_middleware(AuthGate)          # SessionMiddleware 보다 안쪽 (먼저 추가한 것이 안쪽)
app.add_middleware(SessionMiddleware, secret_key=SECRET_KEY, same_site="strict", session_cookie="__Host-fabricops" if COOKIE_SECURE else "fabricops_session",
                   https_only=COOKIE_SECURE, max_age=12 * 3600)

CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
       "font-src 'self' data:; connect-src 'self'{ws}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; worker-src 'none'; manifest-src 'self'"
       + ("; upgrade-insecure-requests" if HTTPS_ON else ""))
TRUSTED_ORIGINS = {o.strip().rstrip("/").lower() for o in os.getenv("TRUSTED_ORIGINS", "").split(",") if o.strip()}
MAX_BODY = max(1, int(os.getenv("MAX_BODY_MB", "12"))) * 1024 * 1024
UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}
BIG_BODY = ("/api/files/up/", "/api/vault/upload")   # 여기만 큰 파일을 받음 (관리자, 조금씩 디스크에 씀)
BIG_MAX = max(64, int(os.getenv("BIG_BODY_MB", "4200"))) * 1024 * 1024
HOST_RE = re.compile(r"^[A-Za-z0-9.\-:\[\]]{1,260}$")


def origin_ok(headers: dict) -> bool:
    """브라우저가 보낸 Origin 이 이 서버(Host)와 같은지. 다른 사이트 · 같은 PC 다른 포트의 페이지는 거부"""
    o = headers.get("origin")
    if o is None:
        return True
    o = o.strip().rstrip("/").lower()
    if o in TRUSTED_ORIGINS:
        return True
    if o == "null":
        return False
    return urlparse(o).netloc == (headers.get("host") or "").lower()


ALLOW_NETS = [ipaddress.ip_network(x.strip(), strict=False) for x in os.getenv("ALLOW_NETS", "").split(",") if x.strip()]
ALLOWED_HOSTS = {h.strip().lower() for h in os.getenv("ALLOWED_HOSTS", "").split(",") if h.strip()}


def host_ok(h: dict) -> bool:
    if not ALLOWED_HOSTS:
        return True
    host = (h.get("host") or "").lower()
    name = host.rsplit(":", 1)[0] if not host.startswith("[") else host.split("]")[0] + "]"
    return host in ALLOWED_HOSTS or name in ALLOWED_HOSTS


def client_ok(scope) -> bool:
    if not ALLOW_NETS:
        return True
    try:
        ip = ipaddress.ip_address((scope.get("client") or ("0.0.0.0",))[0])
    except ValueError:
        return False
    return any(ip in n for n in ALLOW_NETS)


class TooBig(Exception):
    pass


class Guard:
    """CSRF · WebSocket 하이재킹 · 큰 본문 차단 (모든 요청의 가장 바깥에서 검사)"""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] not in ("http", "websocket"):
            return await self.app(scope, receive, send)
        h = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
        path = scope.get("path", "")
        if not client_ok(scope) or not host_ok(h):   # 허용 대역 밖 · 모르는 Host 이름(DNS rebinding) 거부
            if scope["type"] == "websocket":
                await receive()
                return await send({"type": "websocket.close", "code": 4403})
            return await _plain(send, 403, "forbidden")
        if scope["type"] == "websocket":
            if not origin_ok(h):
                await receive()
                return await send({"type": "websocket.close", "code": 4403})
            return await self.app(scope, receive, send)
        method = scope.get("method", "GET")
        if method in UNSAFE and path.startswith("/api/"):
            site = h.get("sec-fetch-site", "")
            if not origin_ok(h) or (site in ("cross-site", "same-site") and (h.get("origin") or "").rstrip("/").lower() not in TRUSTED_ORIGINS):
                return await _plain(send, 403, "cross-site request blocked")
            ct = h.get("content-type", "").split(";")[0].strip().lower()
            has_body = h.get("content-length", "0") not in ("", "0") or "transfer-encoding" in h
            big = path.startswith(BIG_BODY) and method == "PUT" and ct == "application/octet-stream" and h.get("x-fabricops") == "1"   # 파일 올리기 (사용자 정의 헤더라 다른 사이트는 못 보냄)
            if has_body and ct != "application/json" and not big:   # 다른 사이트의 <form> 은 application/json 을 보낼 수 없음
                return await _plain(send, 415, "content-type must be application/json")
        limit = BIG_MAX if path.startswith(BIG_BODY) and method == "PUT" and h.get("x-fabricops") == "1" else MAX_BODY
        try:
            if int(h.get("content-length") or 0) > limit:
                return await _plain(send, 413, "request body too large")
        except ValueError:
            return await _plain(send, 400, "bad content-length")
        seen, over = 0, False

        async def snd(m):
            if not over:                               # 이미 413 으로 답한 뒤에 안쪽에서 보내는 오류 응답은 버림
                await send(m)

        async def rcv():
            nonlocal seen, over
            m = await receive()
            if m["type"] == "http.request":
                seen += len(m.get("body", b""))
                if seen > limit and not over:
                    over = True
                    await _plain(send, 413, "request body too large")
                if over:
                    raise TooBig()
            return m
        try:
            return await self.app(scope, rcv, snd)
        except Exception:                              # 미들웨어를 지나며 다른 예외로 바뀌어 나옴 (ExceptionGroup)
            if not over:
                raise


async def _plain(send, code: int, msg: str) -> None:
    body = json.dumps({"detail": msg}).encode()
    await send({"type": "http.response.start", "status": code, "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode()), (b"cache-control", b"no-store")]})
    await send({"type": "http.response.body", "body": body})


@app.middleware("http")
async def sec_headers(req: Request, call_next):
    r = await call_next(req)
    h = r.headers
    host = req.headers.get("host", "")
    h.setdefault("Content-Security-Policy", CSP.format(ws=f" wss://{host} ws://{host}" if HOST_RE.match(host) else ""))
    h.setdefault("Cross-Origin-Opener-Policy", "same-origin")
    h.setdefault("Cross-Origin-Resource-Policy", "same-origin")
    h.setdefault("X-Permitted-Cross-Domain-Policies", "none")
    h.setdefault("X-Content-Type-Options", "nosniff")
    h.setdefault("X-Frame-Options", "DENY")
    h.setdefault("Referrer-Policy", "no-referrer")
    h.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if req.url.path.startswith("/api/"):
        h.setdefault("Cache-Control", "no-store")
    if req.url.scheme == "https" or COOKIE_SECURE:
        h.setdefault("Strict-Transport-Security", "max-age=31536000")
    if "server" in h:
        del h["server"]
    return r


# ---------------------------------------------------------------- 밖으로 나가는 요청 주소 검사 · 비밀 가리기
OUT_ALLOW_PRIVATE = os.getenv("OUTBOUND_ALLOW_PRIVATE", "true").lower() != "false"   # 사내 Zabbix · 웹훅 허용 (false 면 공인 주소만)
OUT_ALLOW_LOOPBACK = os.getenv("OUTBOUND_ALLOW_LOOPBACK", "false").lower() == "true"


def _strip_legacy(u: str) -> str:
    """주소 끝의 '/legacy' 또는 '/legacy/…' 를 뗌 (정규식을 쓰지 않아 긴 입력에도 선형 시간)"""
    s = str(u or "").rstrip("/")
    i = s.find("/legacy")
    while i >= 0:
        if i + 7 == len(s) or s[i + 7] == "/":
            return s[:i]
        i = s.find("/legacy", i + 1)
    return s


def check_url(u: str, what: str = "주소") -> str:
    """http(s) 만, 클라우드 메타데이터 · 링크 로컬 · 0.0.0.0 · 멀티캐스트는 항상 거부 (서버를 통한 내부망 탐색 방지)"""
    try:
        pu = urlparse(str(u or ""))
        good = pu.scheme in ("http", "https") and bool(pu.hostname) and (pu.port or 1) > 0
    except ValueError:                                 # 대괄호 짝이 안 맞는 주소, 범위를 벗어난 포트
        good = False
    if not good:
        raise HTTPException(400, f"{what}는 http:// 또는 https:// 로 시작하는 올바른 주소여야 합니다")
    try:
        infos = socket.getaddrinfo(pu.hostname, pu.port or (443 if pu.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
    except OSError:
        return u   # 지금 이름을 못 찾으면 연결도 안 되므로 통과 (보낼 때 다시 검사)
    for fam, *_, sa in infos:
        ip = ipaddress.ip_address(sa[0].split("%")[0])
        if ip.is_link_local or ip.is_unspecified or ip.is_multicast or ip.is_reserved or str(ip) in ("169.254.169.254", "100.100.100.200", "fd00:ec2::254"):
            raise HTTPException(400, f"{what}로 쓸 수 없는 주소입니다 ({ip})")
        if ip.is_loopback and not OUT_ALLOW_LOOPBACK:
            raise HTTPException(400, f"{what}에 이 서버 자신(루프백)은 쓸 수 없습니다 (OUTBOUND_ALLOW_LOOPBACK=true 로 허용)")
        if ip.is_private and not ip.is_loopback and not OUT_ALLOW_PRIVATE:
            raise HTTPException(400, f"{what}에 사설 주소는 쓸 수 없습니다 (OUTBOUND_ALLOW_PRIVATE)")
    return u


_RED = [(re.compile(r"(bot)\d+:[A-Za-z0-9_\-]{20,}"), r"\1***"), (re.compile(r"(https?://[^/\s:@]+(?::\d+)?)/[^\s'\"]*"), r"\1/***"),
        (re.compile(r"(?i)(token|key|secret|password|sig|signature)=([^&\s'\"]+)"), r"\1=***"), (re.compile(r"(?i)(authorization: ?bearer )\S+"), r"\1***")]


def redact(s: str) -> str:
    for rx, rp in _RED:
        s = rx.sub(rp, s)
    return s


def sec_alert(msg: str) -> None:
    """보안 이벤트를 알람 · 알림 채널로 (잠금 · 새 위치 관리자 로그인 · 2단계 인증 변경 · 작업 기록 변조)"""
    try:
        asyncio.get_running_loop().create_task(emit("", "보안", "", "warn", msg, "보안", key="sec"))
    except RuntimeError:
        pass


# ---------------------------------------------------------------- 알림 발송
def settings() -> dict:
    return jread(SETTINGS_FILE, {"notify": {"min_severity": "crit", "on_recover": True, "channels": []}})


SECRET_KEYS = ("password", "bot_token", "url", "token", "secret", "api_key")


def mask(s: dict) -> dict:
    s = json.loads(json.dumps(s))
    for c in s.get("notify", {}).get("channels", []):
        for k in SECRET_KEYS:
            if c.get(k):
                c[k] = "********"
    return s


def fmt(ev: dict) -> str:
    head = {"crit": "🔴 장애", "warn": "🟠 경고", "ok": "🟢 복구", "info": "ℹ️ 정보"}.get(ev["sev"], ev["sev"])
    if ev.get("escalated"):
        head = f"🚨 미확인 {ev.get('escMin', '')}분 · " + head
    t = datetime.fromisoformat(ev["t"]).astimezone().strftime("%m-%d %H:%M:%S")
    return f"[FabricOps] {head} · {ev.get('tname', ev['tid'])} · {ev.get('name', ev['node'])}\n{ev['msg']}\n{t}"


async def send_one(c: dict, text: str) -> None:
    typ = c.get("type")
    if typ in ("slack", "teams", "discord", "webhook"):
        await asyncio.to_thread(check_url, c.get("url", ""), "웹훅 주소")   # 보낼 때마다 다시 확인 (DNS 바꿔치기 방지)
    async with httpx.AsyncClient(timeout=10, follow_redirects=False) as h:
        if typ in ("slack", "teams"):
            r = await h.post(c["url"], json={"text": text})
        elif typ == "discord":
            r = await h.post(c["url"], json={"content": text})
        elif typ == "webhook":
            r = await h.post(c["url"], json={"text": text, "source": "fabricops"})
        elif typ == "telegram":
            r = await h.post(f"https://api.telegram.org/bot{c['bot_token']}/sendMessage",
                             json={"chat_id": c["chat_id"], "text": text})
        elif typ == "email":
            def _send():
                m = EmailMessage()
                m["Subject"] = text.split("\n")[0]
                m["From"] = c.get("from_addr") or c.get("username")
                m["To"] = c["to"]
                m.set_content(text)
                ctx = ssl.create_default_context()   # 메일 서버 인증서 검증 (중간자 공격으로 SMTP 비밀번호가 새지 않게)
                if c.get("tls_verify") is False:
                    ctx.check_hostname, ctx.verify_mode = False, ssl.CERT_NONE
                port = int(c.get("smtp_port") or 587)
                if port == 465:
                    srv = smtplib.SMTP_SSL(c["smtp_host"], port, timeout=15, context=ctx)
                else:
                    srv = smtplib.SMTP(c["smtp_host"], port, timeout=15)
                with srv as s:
                    if port != 465:
                        s.starttls(context=ctx)
                    if c.get("username"):
                        s.login(c["username"], c.get("password", ""))
                    s.send_message(m)
            await asyncio.to_thread(_send)
            return
        else:
            raise ValueError("unknown channel")
        r.raise_for_status()


async def notify(ev: dict, force: bool = False) -> list[dict]:
    s = settings()["notify"]
    sevn = {"crit": 3, "warn": 2, "info": 1, "ok": 0}
    if not force:
        if ev["sev"] == "ok" and not s.get("on_recover", True):
            return []
        if ev["sev"] != "ok" and sevn.get(ev["sev"], 0) < sevn.get(s.get("min_severity", "crit"), 3):
            return []
    out = []
    esc = bool(ev.get("escalated"))
    chans = [c for c in s.get("channels", []) if c.get("enabled") is not False]
    if not force:
        if esc:   # 에스컬레이션: '에스컬레이션 전용' 채널이 있으면 그곳으로, 없으면 전체로
            only = [c for c in chans if c.get("esc")]
            chans = only or chans
        else:
            chans = [c for c in chans if not c.get("esc")]
    for c in chans:
        try:
            await send_one(c, fmt(ev))
            out.append({"channel": c["type"], "ok": True})
        except Exception as e:
            out.append({"channel": c["type"], "ok": False, "error": redact(str(getattr(e, "detail", e)))[:160]})
            print("notify failed", c.get("type"), redact(str(e)))
    return out


# ---------------------------------------------------------------- 로그인
@app.get("/api/health")
async def health(req: Request):
    u, r = who(req)
    if not u:
        return {"app": "fabricops", "auth": False}
    return {"app": "fabricops", "auth": True, "user": u, "role": r, "ver": VERSION, "zabbix": bool(zcfg()["url"]),
            "interval": MONITOR_INTERVAL, "need2fa": bool(req.session.get("need2fa")), "must_change": bool(req.session.get("mustpw"))}


@app.get("/api/syslog")
async def syslog_list(req: Request, tid: str = "", node: str = "", q: str = "", sev: int = 7, limit: int = 300):
    need(req)
    ql = q.lower()
    out = [r for r in F.visible(list(reversed(SYSLOG))) if (not tid or r["tid"] == tid) and (not node or r["node"] == node)
           and r["sev"] <= sev and (not ql or ql in r["msg"].lower() or ql in r["name"].lower())]
    return {"port": SYSLOG_PORT, "logs": out[:max(1, min(limit, 2000))], "dropped": SL_DROPS}


@app.exception_handler(httpx.HTTPError)
async def _zbx_http_err(req: Request, e: Exception):
    n = type(e).__name__
    hint = {"ConnectTimeout": "서버에 연결되지 않습니다 (15초 초과). 주소·포트·방화벽, 그리고 이 앱이 PC에서 직접 실행 중인지(Docker/WSL이면 사설망에 못 나갈 수 있음) 확인하세요",
            "ReadTimeout": "연결은 됐지만 서버가 15초 안에 응답하지 않습니다. 이 주소가 PNET/EVE API가 맞는지, 서버가 부팅 중이 아닌지 확인하세요",
            "ConnectError": "서버에 연결할 수 없습니다 (거부 또는 경로 없음). 주소와 포트를 확인하세요",
            "ConnectionResetError": "서버가 연결을 끊었습니다",
            "RemoteProtocolError": "서버 응답이 HTTP 형식이 아닙니다. http/https 를 바꿔 보세요",
            "UnsupportedProtocol": "주소는 http:// 또는 https:// 로 시작해야 합니다"}.get(n, "")
    msg = redact(str(e))[:200]
    return JSONResponse({"detail": f"외부 서버 응답 오류 [{n}]: {hint or msg or '자세한 내용 없음'}" + (f" ({msg})" if hint and msg else "")}, status_code=502)


@app.exception_handler(json.JSONDecodeError)
async def bad_json(req: Request, e: json.JSONDecodeError):
    """요청 본문이 JSON 이 아니면 500 대신 400 (req.json() 을 쓰는 모든 API 공통)"""
    return JSONResponse({"detail": "요청 본문이 올바른 JSON 이 아닙니다"}, status_code=400)


def _no_nan(x: str):
    raise json.JSONDecodeError("NaN · Infinity 는 JSON 이 아님", x, 0)


async def _strict_json(self):
    """NaN · Infinity 를 저장하면 브라우저가 그 파일을 다시 읽지 못하므로 받을 때 거절 (파이썬 기본값은 허용)"""
    if not hasattr(self, "_json"):
        self._json = json.loads(await self.body(), parse_constant=_no_nan)
    return self._json


Request.json = _strict_json


@app.exception_handler(RecursionError)
@app.exception_handler(UnicodeDecodeError)
async def bad_body(req: Request, e: Exception):
    """수만 번 겹친 JSON 이나 깨진 글자"""
    return JSONResponse({"detail": "요청 본문이 올바른 JSON 이 아닙니다"}, status_code=400)


@app.exception_handler(Exception)
async def _any_err(req: Request, e: Exception):   # 예상 못 한 오류는 내부 내용을 숨기고 기록만
    if isinstance(e, TooBig) or any(isinstance(x, TooBig) for x in getattr(e, "exceptions", ())):
        return Response(status_code=413)
    print("unhandled", req.url.path, type(e).__name__, redact(str(e))[:300])
    return JSONResponse({"detail": "서버 내부 오류 (관리자에게 문의)"}, status_code=500)


@app.exception_handler(ZbxError)
async def _zbx_rt_err(req: Request, e: Exception):
    msg = e.args[0] if e.args else str(e)
    if isinstance(msg, dict):
        msg = msg.get("data") or msg.get("message")
    return JSONResponse({"detail": f"Zabbix: {str(msg)[:200]}"}, status_code=502)


@app.get("/api/zabbix/config")
async def zbx_get(req: Request):
    need(req, "admin")
    c = zcfg()
    return {"url": c["url"], "token_set": bool(c["token"]), "verify": c["verify"], "src": c["src"]}


@app.put("/api/zabbix/config")
async def zbx_put(req: Request):
    u = need(req, "admin")
    b = await _body(req)
    cur = jread(ZBX_FILE, {})
    url = zurl(str(b.get("url") or ""))
    tok = str(b.get("token") or "").strip() or cur.get("token", "")
    if url:
        check_url(url, "Zabbix 주소")
    if url and not tok:
        raise HTTPException(400, "API 토큰을 입력하세요 (Zabbix → 사용자 설정 → API 토큰)")
    v = {"url": url, "token": tok if url else "", "verify": bool(b.get("verify", True))}
    if url:   # 저장 전에 실제로 붙는지 확인
        try:
            async with httpx.AsyncClient(timeout=8, verify=v["verify"]) as c:
                r = await c.post(url, json={"jsonrpc": "2.0", "method": "host.get", "params": {"countOutput": True}, "id": 1},
                                 headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json-rpc"})
                j = r.json()
                if "error" in j:
                    raise RuntimeError(j["error"].get("data") or j["error"].get("message"))
        except Exception as e:
            raise HTTPException(400, f"Zabbix 연결 실패: {str(e)[:200]}")
    jwrite(ZBX_FILE, v)
    _zc["t"] = 0
    audit(u, "Zabbix 연결 설정", url or "해제")
    return {"ok": True}


# 벤더 · OS → Zabbix 기본 템플릿 후보 (설치된 템플릿 중 처음 찾은 것 사용, 없으면 일반 SNMP 템플릿)
ZBX_TPL = {
    "NX-OS": ["Cisco Nexus 9000 Series by SNMP", "Cisco IOS by SNMP"], "IOS": ["Cisco IOS by SNMP"], "IOS-XE": ["Cisco IOS by SNMP"],
    "IOS-XR": ["Cisco IOS by SNMP"], "ASA": ["Cisco ASAv by HTTP", "Cisco IOS by SNMP"], "FTD": ["Cisco IOS by SNMP"],
    "JunOS": ["Juniper by SNMP"], "EOS": ["Arista by SNMP"], "VRP": ["Huawei VRP by SNMP"], "Comware": ["HP Comware HH3C by SNMP"],
    "AOS-CX": ["HPE Aruba CX by SNMP", "HP Enterprise Switch by SNMP"], "ArubaOS-Switch": ["HP Enterprise Switch by SNMP"],
    "FortiOS": ["FortiGate by SNMP", "Fortinet FortiGate by SNMP"], "PAN-OS": ["Palo Alto PA-440 by HTTP", "Palo Alto by SNMP"],
    "Gaia": ["Check Point Next Generation Firewall by SNMP"], "RouterOS": ["Mikrotik by SNMP", "MikroTik by SNMP"],
    "Switch Engine": ["Extreme EXOS by SNMP"], "EXOS": ["Extreme EXOS by SNMP"], "OS10": ["Dell Force S-Series by SNMP"],
    "FastIron": ["Brocade_Foundry Stackable by SNMP"], "TMOS": ["F5 Big-IP by SNMP"], "Alteon OS": [],
    "iDRAC": ["Dell iDRAC by SNMP"], "iLO": ["HPE iLO by HTTP"], "XCC": [],
}
ZBX_GENERIC = "Network Generic Device by SNMP"


@app.post("/api/zabbix/sync/{tid}")
async def zbx_sync(tid: str, req: Request):
    """FabricOps 토폴로지의 관리 장비를 Zabbix 호스트로 등록 (미리 보기 → 등록)"""
    u = need(req, "admin")
    if not zon():
        raise HTTPException(400, "Zabbix 연결을 먼저 설정하세요")
    b = await _body(req)
    t = load_topo(tid)
    comm = str(b.get("community") or "").strip()
    group = str(b.get("group") or f"FabricOps/{t.get('name', tid)}").strip()[:120]
    nodes = [n for n in t["nodes"] if managed(n)]
    names = {(n.get("zabbix") or n["name"]): n for n in nodes}
    have = {h["host"] for h in await zabbix("host.get", {"output": ["host"], "filter": {"host": list(names)}})} if names else set()
    cands = sorted({x for v in ZBX_TPL.values() for x in v} | {ZBX_GENERIC, "ICMP Ping"})
    tpls = await zabbix("template.get", {"output": ["templateid", "host", "name"], "filter": {"name": cands}})
    tpls += await zabbix("template.get", {"output": ["templateid", "host", "name"], "filter": {"host": cands}})
    tid_of = {}
    for x in tpls:
        tid_of[x["name"]] = x["templateid"]
        tid_of[x["host"]] = x["templateid"]
    rows = []
    for nm, n in names.items():
        ip = (n.get("mgmt") or {}).get("host") or n.get("ip") or ""
        os_ = n.get("os") or ""
        srv = n.get("type") == "server"
        pick = next((c for c in ZBX_TPL.get(os_, []) if c in tid_of), None)
        if not pick and not srv and ZBX_GENERIC in tid_of:
            pick = ZBX_GENERIC
        st = "exists" if nm in have else ("no_ip" if not re.match(r"^\d+\.\d+\.\d+\.\d+$", ip) else "create")
        rows.append({"node": n["id"], "host": nm, "ip": ip, "os": os_, "template": pick or "", "icmp": "ICMP Ping" in tid_of, "status": st})
    if not b.get("apply"):
        return {"group": group, "rows": rows, "missing_generic": ZBX_GENERIC not in tid_of}
    if not comm:
        raise HTTPException(400, "SNMP community 를 입력하세요")
    g = await zabbix("hostgroup.get", {"output": ["groupid"], "filter": {"name": [group]}})
    gid = g[0]["groupid"] if g else (await zabbix("hostgroup.create", {"name": group}))["groupids"][0]
    ok, fail = 0, []
    for r in rows:
        if r["status"] != "create":
            continue
        n = next(x for x in nodes if x["id"] == r["node"])
        tl = [{"templateid": tid_of[r["template"]]}] if r["template"] else []
        if r["icmp"]:
            tl.append({"templateid": tid_of["ICMP Ping"]})
        snmp = n.get("type") != "server" or r["template"] in ("Dell iDRAC by SNMP",)
        iface = {"type": 2, "main": 1, "useip": 1, "ip": r["ip"], "dns": "", "port": "161",
                 "details": {"version": 2, "community": "{$SNMP_COMMUNITY}", "bulk": 1}} if snmp else \
                {"type": 1, "main": 1, "useip": 1, "ip": r["ip"], "dns": "", "port": "10050"}
        try:
            await zabbix("host.create", {"host": r["host"], "groups": [{"groupid": gid}], "interfaces": [iface], "templates": tl,
                                         "macros": [{"macro": "{$SNMP_COMMUNITY}", "value": comm, "type": 1}],
                                         "tags": [{"tag": "fabricops", "value": t.get("name", tid)}, {"tag": "site", "value": n.get("site") or "-"},
                                                  {"tag": "vendor", "value": n.get("vendor") or "-"}]})
            r["status"] = "created"
            ok += 1
        except Exception as e:
            r["status"] = "error"
            r["error"] = str(e)[:160]
            fail.append(r["host"])
    audit(u, "Zabbix 호스트 등록", t.get("name", tid), created=ok, failed=len(fail))
    return {"group": group, "rows": rows, "created": ok, "failed": fail}


async def zhost(tid: str, nid: str) -> str:
    n = node_of(tid, nid)
    h = await zabbix("host.get", {"output": ["hostid"], "filter": {"host": [n.get("zabbix") or n["name"]]}})
    if not h:
        raise HTTPException(404, f"Zabbix 에 '{n.get('zabbix') or n['name']}' 호스트가 없습니다")
    return h[0]["hostid"]


IF_RE = re.compile(r"^Interface (.+?)(?:\((.*)\))?: (.+)$")


@app.get("/api/zabbix/ifaces/{tid}/{nid}")
async def zbx_ifaces(tid: str, nid: str, req: Request):
    """장비 인터페이스: 상태 · 속도 · 들어오는/나가는 트래픽 · 오류 (Zabbix SNMP 템플릿 항목 이름 기준)"""
    need(req)
    if not zon():
        raise HTTPException(400, "Zabbix 연결이 설정되지 않았습니다")
    hid = await zhost(tid, nid)
    items = await zabbix("item.get", {"hostids": [hid], "output": ["itemid", "name", "lastvalue", "value_type", "lastclock"], "monitored": True,
                                      "search": {"name": "Interface "}, "startSearch": True})
    ifs: dict = {}
    for it in items:
        m = IF_RE.match(it["name"])
        if not m:
            continue
        x = ifs.setdefault(m.group(1), {"name": m.group(1), "alias": m.group(2) or ""})
        k = m.group(3).lower()
        try:
            v = float(it["lastvalue"])
        except (TypeError, ValueError):
            v = None
        if k.startswith("bits received"):
            x["in"], x["in_id"], x["vt"] = v, it["itemid"], it["value_type"]
        elif k.startswith("bits sent"):
            x["out"], x["out_id"] = v, it["itemid"]
        elif k.startswith("operational status"):
            x["oper"] = v
        elif k.startswith("speed"):
            x["speed"] = v
        elif "errors" in k and "inbound" in k:
            x["ierr"] = v
        elif "errors" in k and "outbound" in k:
            x["oerr"] = v
        elif "discarded" in k:
            x["disc"] = (x.get("disc") or 0) + (v or 0)
        elif k.startswith("duplex"):
            x["duplex"] = v
    out = sorted(ifs.values(), key=lambda x: [int(p) if p.isdigit() else p for p in re.split(r"(\d+)", x["name"])])
    return {"ifaces": out, "at": now_iso()}


@app.get("/api/zabbix/history")
async def zbx_history(req: Request, itemids: str, hours: int = 24, vt: int = 3):
    need(req)
    ids = [x for x in itemids.split(",") if x.isdigit()][:4]
    hours = max(1, min(24 * 31, hours))
    t0 = int(time.time()) - hours * 3600
    out: dict = {i: [] for i in ids}
    if hours <= 48:
        rows = await zabbix("history.get", {"itemids": ids, "history": vt if vt in (0, 3) else 3, "time_from": t0,
                                            "sortfield": "clock", "sortorder": "ASC", "output": ["itemid", "clock", "value"], "limit": 20000})
        for r in rows:
            out[r["itemid"]].append([int(r["clock"]), float(r["value"])])
    else:
        rows = await zabbix("trend.get", {"itemids": ids, "time_from": t0, "output": ["itemid", "clock", "value_avg", "value_max"]})
        for r in rows:
            out[r["itemid"]].append([int(r["clock"]), float(r["value_avg"]), float(r["value_max"])])
    for k, v in out.items():   # 화면에 그릴 만큼만 (최대 ~400점)
        if len(v) > 400:
            step = len(v) / 400
            out[k] = [v[int(i * step)] for i in range(400)]
    return {"series": out, "hours": hours}


@app.post("/api/me/password")
async def my_pw(req: Request):
    u = need(req)
    b = await _body(req)
    old, new = str(b.get("old") or ""), str(b.get("new") or "")
    rate(u, "pwcheck", 6)                              # 열려 있는 화면에서 비밀번호를 계속 찍어 보지 못하게
    if not check_login(u, old):
        raise HTTPException(400, "현재 비밀번호가 맞지 않습니다")
    rec = user_rec(u)
    bad = pw_policy(new, u, rec)
    if bad:
        raise HTTPException(400, bad)
    user_save(u, pw_store(rec, new))
    bump_epoch(u)
    keep2 = req.session.get("need2fa")
    new_session(req, u)   # 지금 브라우저만 남기고 다른 곳의 세션은 끊김
    if keep2:
        req.session["need2fa"] = 1
    audit(u, "비밀번호 변경", u)
    return {"ok": True}


@app.get("/api/zabbix/status")
async def zabbix_status(req: Request, tid: str = ""):
    """Zabbix 연결 확인 + 토폴로지 장비 ↔ Zabbix 호스트 이름 매칭 결과"""
    need(req)
    out: dict = {"configured": bool(zon()), "url": zcfg()["url"]}
    if not out["configured"]:
        return out
    try:
        async with httpx.AsyncClient(timeout=8, verify=zcfg()["verify"]) as c:
            r = await c.post(zcfg()["url"], json={"jsonrpc": "2.0", "method": "apiinfo.version", "params": {}, "id": 1})
            out["version"] = r.json().get("result")
        nodes = [n for n in (load_topo(tid)["nodes"] if tid else []) if managed(n)]
        names = {n.get("zabbix") or n["name"]: n for n in nodes}
        hosts = await zabbix("host.get", {"output": ["host"], "filter": {"host": list(names)}}) if names else []
        found = {h["host"] for h in hosts}
        out.update(ok=True, matched=len(found), total=len(names), missing=sorted(set(names) - found)[:200],
                   source=STATE.get(tid, {}).get("source"), error=STATE.get(tid, {}).get("error"))
    except HTTPException:
        raise
    except Exception as e:
        out.update(ok=False, error=str(e)[:200])
    return out


_fail: dict[str, list[float]] = {}


@app.post("/api/login")
async def login(req: Request):
    ip = req.client.host if req.client else "?"
    if len(_fail) > 5000:   # 주소가 많아도 메모리가 계속 늘지 않게
        for k in [k for k, v in _fail.items() if not v or time.time() - v[-1] > 300]:
            _fail.pop(k, None)
    recent = [t for t in _fail.get(ip, []) if time.time() - t < 300]
    if len(recent) >= 10:
        raise HTTPException(429, "too many attempts")
    body = await _body(req)
    u, pw = str(body.get("username", ""))[:40], str(body.get("password", ""))[:256]
    known = u == ADMIN_USER or u in users()
    left = lock_left(u, ip) or (0 if known else ghost_left(u, ip))
    if left:
        audit(u if known else "(없는 계정)", "로그인 (잠긴 계정)", ip, False)
        raise HTTPException(423, f"로그인 실패가 반복돼 계정이 잠겼습니다. {left // 60 + 1}분 뒤에 다시 시도하거나 관리자에게 잠금 해제를 요청하세요.")
    role = check_login(u, pw)
    if not role:
        _fail[ip] = recent + [time.time()]
        audit(u if known else "(없는 계정)", "로그인", ip, False)   # 잘못 넣은 비밀번호가 기록에 남지 않게
        if u and known:
            lk = lock_fail(u, ip)
            if lk:
                audit(u, "계정 잠금", f"{ip} · {LOCK_MIN}분", False)
                sec_alert(f"로그인 실패가 반복돼 계정 {u} 를 잠갔습니다 (출발지 {ip})")
                raise HTTPException(423, f"로그인 실패가 반복돼 이 위치에서 계정이 {LOCK_MIN}분 동안 잠겼습니다.")
        elif ghost_fail(u, ip):
            raise HTTPException(423, f"로그인 실패가 반복돼 이 위치에서 계정이 {LOCK_MIN}분 동안 잠겼습니다.")
        raise HTTPException(401, "bad credentials")
    rec = user_rec(u)
    t2 = rec.get("totp") or {}
    if t2.get("on"):
        otp = str(body.get("otp") or "").strip()
        if not otp:
            return JSONResponse({"detail": "otp_required", "otp": True}, status_code=401)
        ctr = totp_check(t2, otp)
        if ctr is None:
            rc = hashlib.sha256(re.sub(r"[\s-]", "", otp).lower().encode()).hexdigest()
            if rc in t2.get("rc", []):   # 복구 코드 (한 번만)
                t2["rc"] = [x for x in t2["rc"] if x != rc]
                audit(u, "2단계 인증 복구 코드 사용", ip)
                sec_alert(f"{u} 가 2단계 인증 복구 코드로 로그인했습니다 (남은 코드 {len(t2['rc'])}개, 출발지 {ip})")
            else:
                _fail[ip] = recent + [time.time()]
                lock_fail(u, ip)
                audit(u, "로그인 (2단계 인증 실패)", ip, False)
                return JSONResponse({"detail": "인증 코드가 맞지 않습니다", "otp": True}, status_code=401)
        else:
            t2["last"] = ctr
        rec["totp"] = t2
        user_save(u, rec)
    lock_clear(u, ip)
    new_session(req, u)   # 로그인 전 세션 값은 버리고 새 세션 ID 발급 (세션 고정 방지)
    flags = {}
    if needs_2fa(u, role) and not t2.get("on"):
        req.session["need2fa"] = 1
        flags["need2fa"] = True
    if PW_MAX_DAYS and time.time() - int(rec.get("pwt", 0) or 0) > PW_MAX_DAYS * 86400:
        req.session["mustpw"] = 1
        flags["must_change"] = True
    seen = jread(DATA / "known_ips.json", {})
    if seen.get(u) and ip not in seen[u] and role == "admin":
        sec_alert(f"관리자 {u} 가 처음 보는 주소 {ip} 에서 로그인했습니다")
    seen.setdefault(u, [])
    if ip not in seen[u]:
        seen[u] = (seen[u] + [ip])[-50:]
        jwrite(DATA / "known_ips.json", seen)
    audit(u, "로그인", ip, **({"flags": list(flags)} if flags else {}))
    return {"user": u, "role": role, **flags}


@app.post("/api/logout")
async def logout(req: Request):
    u, _ = who(req)
    sid = req.session.get("sid")
    if sid:   # 서명 쿠키라 지워도 복사본이 남을 수 있으므로 서버에서 세션 ID 를 폐기
        _ss()["revoked"][sid] = int(req.session.get("iat", time.time())) + SESSION_MAX + 60
        _ss_save()
    req.session.clear()
    if u:
        audit(u, "로그아웃", "-")
    return Response(status_code=204)


@app.get("/api/me")
async def me(req: Request):
    u, r = who(req)
    if not u:
        raise HTTPException(401, "login required")
    rec = user_rec(u)
    return {"user": u, "role": r, "totp": bool((rec.get("totp") or {}).get("on")), "rc_left": len((rec.get("totp") or {}).get("rc", [])),
            "need2fa": bool(req.session.get("need2fa")), "must_change": bool(req.session.get("mustpw")),
            "pw_age_days": int((time.time() - int(rec.get("pwt", 0) or time.time())) // 86400), "require_2fa": REQUIRE_2FA}


@app.post("/api/me/2fa/setup")
async def tfa_setup(req: Request):
    u = need(req)
    rec = user_rec(u)
    sec = base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")
    rec["totp"] = {**(rec.get("totp") or {}), "pending": sec}
    user_save(u, rec)
    return {"secret": sec, "uri": f"otpauth://totp/FabricOps:{quote(u)}?secret={sec}&issuer=FabricOps&digits=6&period=30"}


@app.post("/api/me/2fa/enable")
async def tfa_enable(req: Request):
    u = need(req)
    b = await _body(req)
    rec = user_rec(u)
    t2 = rec.get("totp") or {}
    if not t2.get("pending"):
        raise HTTPException(400, "먼저 2단계 인증 설정을 시작하세요")
    ctr = totp_check({"secret": t2["pending"]}, b.get("code"))
    if ctr is None:
        raise HTTPException(400, "인증 앱의 6자리 코드가 맞지 않습니다 (휴대폰 시각이 맞는지 확인)")
    codes = ["-".join(secrets.token_hex(2) for _ in range(3)) for _ in range(10)]
    rec["totp"] = {"on": True, "secret": t2["pending"], "last": ctr, "rc": [hashlib.sha256(c.replace("-", "").encode()).hexdigest() for c in codes], "t": now_iso()}
    user_save(u, rec)
    req.session.pop("need2fa", None)
    bump_epoch(u)
    new_session(req, u)
    audit(u, "2단계 인증 켬", u)
    return {"ok": True, "recovery_codes": codes}


@app.post("/api/me/2fa/disable")
async def tfa_disable(req: Request):
    u = need(req)
    b = await _body(req)
    rate(u, "pwcheck", 6)
    if not check_login(u, str(b.get("password") or "")):
        raise HTTPException(400, "비밀번호가 맞지 않습니다")
    rec = user_rec(u)
    t2 = rec.get("totp") or {}
    if t2.get("on") and totp_check(t2, b.get("code")) is None:
        raise HTTPException(400, "인증 코드가 맞지 않습니다")
    if needs_2fa(u, who(req)[1]):
        raise HTTPException(403, "이 서버는 2단계 인증이 필수입니다 (REQUIRE_2FA)")
    rec.pop("totp", None)
    user_save(u, rec)
    audit(u, "2단계 인증 끔", u)
    sec_alert(f"{u} 가 2단계 인증을 껐습니다")
    return {"ok": True}


@app.post("/api/users/{u}/2fa/reset")
async def tfa_reset(u: str, req: Request):
    me_ = need(req, "admin")
    rec = user_rec(u)
    if not rec:
        raise HTTPException(404, "사용자 없음")
    rec.pop("totp", None)
    user_save(u, rec)
    bump_epoch(u)
    audit(me_, "2단계 인증 초기화", u)
    sec_alert(f"{me_} 가 {u} 의 2단계 인증을 초기화했습니다")
    return {"ok": True}


@app.post("/api/me/logout-all")
async def logout_all(req: Request):
    u = need(req)
    bump_epoch(u)
    new_session(req, u)
    audit(u, "다른 곳의 세션 모두 종료", u)
    return {"ok": True}


@app.post("/api/users/{u}/logout")
async def force_logout(u: str, req: Request):
    me = need(req, "admin")
    bump_epoch(u)
    audit(me, "사용자 세션 강제 종료", u)
    return {"ok": True}


@app.get("/api/users")
async def list_users(req: Request):
    need(req, "admin")
    return [{"username": ADMIN_USER, "role": "admin", "builtin": True, "locked": lock_left(ADMIN_USER), "totp": bool((jread(ADMIN_FILE, {}).get("totp") or {}).get("on"))}] + \
        [{"username": k, "role": v.get("role", "viewer"), "locked": lock_left(k), "totp": bool((v.get("totp") or {}).get("on")), "topos": v.get("topos") if v.get("role") != "admin" else None} for k, v in users().items()]


@app.post("/api/users/{u}/unlock")
async def unlock_user(u: str, req: Request):
    me = need(req, "admin")
    lock_clear(u)   # 이 계정의 모든 IP 잠금
    audit(me, "계정 잠금 해제", u)
    return {"ok": True}


@app.post("/api/users")
async def add_user(req: Request):
    me = need(req, "admin")
    b = await _body(req)
    u, pw, role = str(b.get("username", "")), str(b.get("password", "")), b.get("role", "viewer")
    if not re.match(r"^[A-Za-z0-9_.\-]{2,32}$", u) or u == ADMIN_USER:
        raise HTTPException(400, "사용자 이름은 영문·숫자 2~32자")
    if role not in ROLE_N:
        raise HTTPException(400, "권한을 확인하세요")
    us = users()
    prev = us.get(u) or {}
    bad = pw_policy(pw, u, prev)
    if bad:
        raise HTTPException(400, bad)
    existed = u in us
    rec = pw_store({k: v for k, v in prev.items() if k in ("hash", "salt", "ph", "totp")}, pw)
    rec["role"] = role
    tp = b.get("topos")
    if isinstance(tp, list) and role != "admin":      # 비워 두면(값이 없으면) 전체. 목록이 있으면 그 토폴로지만
        rec["topos"] = [safe_id(str(x)) for x in tp][:500]
    us[u] = rec
    jwrite(USERS_FILE, us)
    if existed:
        bump_epoch(u)
    audit(me, "사용자 추가", f"{u} ({role})")
    return {"ok": True}


@app.put("/api/users/{u}")
async def edit_user(u: str, req: Request):
    """권한 · 볼 수 있는 토폴로지 바꾸기 (비밀번호는 그대로)"""
    me = need(req, "admin")
    b, us = await _body(req), users()
    if u not in us:
        raise HTTPException(404, "사용자가 없습니다")
    role = b.get("role", us[u].get("role", "viewer"))
    if role not in ROLE_N:
        raise HTTPException(400, "권한을 확인하세요")
    us[u]["role"] = role
    if "topos" in b:
        us[u].pop("topos", None)
        if isinstance(b["topos"], list) and role != "admin":
            us[u]["topos"] = [safe_id(str(x)) for x in b["topos"]][:500]
    elif role == "admin":
        us[u].pop("topos", None)
    jwrite(USERS_FILE, us)
    bump_epoch(u)                                      # 열려 있던 화면 · 콘솔은 끊고 새 권한으로 다시 로그인하게
    audit(me, "사용자 권한 변경", f"{u} ({role}{' · 토폴로지 ' + str(len(us[u]['topos'])) + '개만' if 'topos' in us[u] else ''})")
    return {"ok": True}


@app.delete("/api/users/{u}")
async def del_user(u: str, req: Request):
    me = need(req, "admin")
    us = users()
    if us.pop(u, None) is not None:
        jwrite(USERS_FILE, us)
        bump_epoch(u)
        chats.drop(u)
        audit(me, "사용자 삭제", u)
    return Response(status_code=204)


# ---------------------------------------------------------------- 토폴로지
@app.get("/api/topologies")
async def list_topos(req: Request):
    need(req)
    return all_topos()


def store_topo(tid: str, t: dict) -> None:
    """이전 것을 history 에 남기고 저장"""
    p = topo_path(tid)
    if p.exists():
        bak = inside(DATA / "history", safe_id(tid))
        bak.mkdir(parents=True, exist_ok=True)
        (bak / f"{int(time.time())}.json").write_text(p.read_text(encoding="utf-8"), encoding="utf-8")
    jwrite(p, t)


@app.put("/api/topologies/{tid}")
async def save_topo(tid: str, req: Request):
    u = need(req, "admin")
    t = check_graph(await req.json())
    t["id"] = safe_id(tid)
    store_topo(tid, t)
    audit(u, "토폴로지 저장", t.get("name", tid), tid=tid)
    return t


@app.delete("/api/topologies/{tid}")
async def delete_topo(tid: str, req: Request, purge: bool = False):
    """purge: 계약이 끝난 고객사의 계정 · 설정 백업 · 점검과 방문 · 콘솔 기록까지 되살릴 수 없게 지움"""
    u = need(req, "admin")
    p = topo_path(tid)
    if p.exists():
        import jobs as J
        if purge and any(J.running(k, tid) for k in ("checkup", "parts", "visit")):
            raise HTTPException(409, "이 고객사에서 진행 중인 작업이 있습니다. 끝난 뒤 다시 하세요")
        name = jread(p, {}).get("name", tid)
        trash = DATA / "trash"
        trash.mkdir(exist_ok=True)
        p.rename(inside(trash, f"{safe_id(tid)}.{int(time.time())}.json"))
        STATE.pop(tid, None)
        HIST.pop(tid, None)
        try:
            await asyncio.to_thread(M.status_delete, tid)
        except Exception as e:
            print("상태 이력 삭제 실패", e)
        gone = {}
        if purge:
            import purge as PG
            gone = PG.wipe(tid)                        # 같은 파일을 쓰는 다른 요청과 섞이지 않게 한 번에
            sec_alert(f"{u} 가 고객사 자료를 완전히 지웠습니다: {name}")
        audit(u, "고객사 자료 완전 삭제" if purge else "토폴로지 삭제", name, **({"gone": gone} if gone else {}))
    return Response(status_code=204)


@app.get("/api/audit")
async def get_audit(req: Request, limit: int = 500):
    need(req, os.getenv("AUDIT_MIN_ROLE", "viewer") if os.getenv("AUDIT_MIN_ROLE", "viewer") in ROLE_N else "viewer")
    limit = max(1, min(5000, limit))
    out = []
    for x in itertools.islice(audit_rev(), limit):
        try:
            out.append(json.loads(x))
        except json.JSONDecodeError:
            pass
    return out


@app.get("/api/audit/verify")
async def audit_verify(req: Request):
    """작업 기록 해시 사슬 확인: 중간 줄을 고치거나 지웠으면 그 위치를 알려 줌"""
    need(req, "admin")
    return await asyncio.to_thread(audit_check)


def audit_check() -> dict:
    if not AUDIT_FILE.exists():
        return {"ok": True, "rows": 0}
    prev, n, first = "", 0, None
    for i, line in enumerate(AUDIT_FILE.read_text(encoding="utf-8").splitlines(), 1):
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            return {"ok": False, "line": i, "why": "JSON 아님"}
        h = row.pop("h", None)
        if h is None:
            prev = ""   # 해시 사슬 도입 전 기록
            continue
        first = first or i
        if hashlib.sha256((prev + json.dumps(row, ensure_ascii=False, sort_keys=True)).encode()).hexdigest()[:32] != h:
            return {"ok": False, "line": i, "why": "해시 불일치 — 이 줄이나 앞 줄이 바뀌었거나 지워짐"}
        prev, n = h, n + 1
    return {"ok": True, "rows": n, "chain_from_line": first}


# ---------------------------------------------------------------- 상태 · 이벤트 · 점검
@app.get("/api/status/{tid}")
async def status(tid: str, req: Request):
    need(req)
    t = load_topo(tid)
    if not F.monitored(tid):                           # 노트북 모드에서 지금 현장이 아닌 곳은 점검하지 않음
        st = {"source": "off", "error": None, "nodes": {n["id"]: {"state": "unknown", "reason": "not_here", "problems": []} for n in t["nodes"] if managed(n)}, "metrics": {}, "links": {}, "t": now_iso()}
    else:
        st = STATE.get(tid) or await check_topo(t)
    return {**st, "maint": maint_of(tid), "plan": plan_of(tid)}


@app.get("/api/history/{tid}/{nid}")
async def history(tid: str, nid: str, req: Request):
    need(req)
    return list(HIST.get(tid, {}).get(nid, []))


# ---------------- 시뮬레이션 랩 (관제와 분리) ----------------
@app.get("/api/labs")
async def list_labs(req: Request):
    need(req, "viewer")
    LAB_DIR.mkdir(parents=True, exist_ok=True)
    out = []
    for p in sorted(LAB_DIR.glob("*.json")):
        v = jread(p, None)
        if isinstance(v, dict):
            out.append(v)
    return out


@app.put("/api/labs/{lid}")
async def save_lab(lid: str, req: Request):
    u = need(req, "operator")
    t = check_graph(await req.json(), "랩")
    p = lab_path(lid)
    old = jread(p, None) if p.exists() else None
    t["id"] = lid
    t["owner"] = (old or {}).get("owner") or u   # 소유자는 처음 만든 사람으로 고정 (본문으로 바꿀 수 없음)
    if old and json.dumps(old, sort_keys=True) != json.dumps(t, sort_keys=True):
        hd = inside(DATA / "history" / "labs", safe_id(lid))   # 다른 사람이 덮어써도 되돌릴 수 있게 직전 버전 보관 (최근 20개)
        hd.mkdir(parents=True, exist_ok=True)
        (hd / f"{int(time.time() * 1000)}.json").write_text(json.dumps(old, ensure_ascii=False), encoding="utf-8")
        for q in sorted(hd.glob("*.json"))[:-20]:
            q.unlink(missing_ok=True)
    jwrite(p, t)
    return {"ok": True, "id": lid}


@app.delete("/api/labs/{lid}")
async def del_lab(lid: str, req: Request):
    u = need(req, "operator")
    p = lab_path(lid)
    if p.exists():
        owner = (jread(p, {}) or {}).get("owner")
        if owner and owner != u and who(req)[1] != "admin":
            raise HTTPException(403, f"다른 사람({owner})의 랩은 만든 사람이나 관리자만 지울 수 있습니다")
        trash = DATA / "trash" / "labs"
        trash.mkdir(parents=True, exist_ok=True)
        p.rename(inside(trash, f"{safe_id(lid)}.{int(time.time())}.json"))
        audit(u, "시뮬레이션 랩 삭제", lid)
    return {"ok": True}


@app.put("/api/topologies/{tid}/nodes/{nid}/note")
async def save_note(tid: str, nid: str, req: Request):
    u = need(req, "operator")
    t = load_topo(tid)
    b = await jbody(req)
    for n in t["nodes"]:
        if n["id"] == nid:
            n["note"] = str(b.get("note", ""))[:2000]
            n["noteBy"], n["noteAt"] = u, now_iso()
            jwrite(topo_path(tid), t)
            audit(u, "장비 메모", n["name"])
            return {"ok": True, "noteBy": u, "noteAt": n["noteAt"]}
    raise HTTPException(404, "device not found")


@app.get("/api/events")
async def events(req: Request, tid: str = "", limit: int = 300):
    need(req)
    ev = F.visible([e for e in EVENTS if not tid or e["tid"] == tid])
    return list(reversed(ev[-limit:]))


async def zabbix_ack(eventids: list[str], note: str = "") -> str | None:
    """FabricOps에서 확인한 알람을 Zabbix 문제에도 확인(+메모) 처리. 실패해도 FabricOps 확인은 유지"""
    ids = [x for x in eventids if x]
    if not (zon() and ids):
        return None
    try:
        await zabbix("event.acknowledge", {"eventids": ids, "action": 2 | (4 if note else 0),
                                           **({"message": note[:2000]} if note else {})})
        return None
    except Exception as e:
        print("zabbix ack", type(e).__name__, redact(str(e))[:200])   # 자세한 내용은 서버 로그에만
        return f"Zabbix 확인 처리에 실패했습니다 ({type(e).__name__}). Zabbix 설정과 연결을 확인하세요"


_req_json = Request.json


async def _json_clean(self):
    """짝 없는 유니코드 조각(\\ud800)은 파일에 쓸 수 없어 여러 곳에서 오류가 남. 본문을 읽을 때 한 번에 바꿈"""
    v = await _req_json(self)
    if b"\\ud" in (await self.body()).lower():
        v = json.loads(json.dumps(v, ensure_ascii=False).encode("utf-8", "replace"))
    return v


Request.json = _json_clean


def _shape(b: dict) -> dict:
    """장비 · 링크 고르기 칸은 이름 목록이어야 함 (숫자나 객체가 오면 여러 API 가 처리하다 멈춤)"""
    for k in ("nodes", "links", "keys"):
        v = b.get(k)
        if v is not None and not (isinstance(v, list) and len(v) <= 5000 and all(isinstance(x, (str, int)) for x in v)):
            raise HTTPException(400, f"{k}: 목록을 확인하세요")
    return b


async def _body(req: Request) -> dict:
    """요청 본문 (비었거나 JSON 이 아니면 빈 객체)"""
    try:
        b = await req.json()
    except Exception:
        return {}
    return _shape(b) if isinstance(b, dict) else {}


async def jbody(req: Request) -> dict:
    """요청 본문. 객체가 아니면 400"""
    b = await req.json()
    if not isinstance(b, dict):
        raise HTTPException(400, "요청 형식을 확인하세요")
    return _shape(b)


def num(v, lo: float, hi: float, default: float, what: str = "숫자") -> int:
    """숫자 칸. 숫자가 아니면 400"""
    try:
        x = default if v is None or v == "" else float(v)
        if x != x or abs(x) > 1e18:
            raise ValueError
    except (TypeError, ValueError):
        raise HTTPException(400, f"{what}를 확인하세요")
    return int(max(lo, min(hi, x)))


@app.post("/api/events/{eid}/ack")
async def ack(eid: str, req: Request):
    u = need(req, "operator")
    note = str((await _body(req)).get("note") or "").strip()[:500]
    for e in F.visible(EVENTS):
        if e["id"] == eid:
            first = not e["ack"]
            if first:
                e["ack"], e["ackBy"], e["ackAt"] = True, u, now_iso()
            if note:
                e.setdefault("notes", []).append({"by": u, "t": now_iso(), "text": note})
            persist_events()
            audit(u, "알람 확인" if first else "알람 메모", e.get("name", e["node"]))
            zerr = await zabbix_ack([e.get("zbx")], note)
            await broadcast({"type": "ack", "ids": [eid], "by": u, "notes": {eid: e.get("notes", [])}})
            return {"ok": True, "zabbix_error": zerr}
    raise HTTPException(404, "event not found")


@app.post("/api/events/ack-all")
async def ack_all(req: Request):
    u = need(req, "operator")
    b = await jbody(req)
    ids = []
    for e in F.visible(EVENTS):
        if (not b.get("tid") or e["tid"] == b["tid"]) and not e["ack"] and e["sev"] != "ok":
            e["ack"], e["ackBy"], e["ackAt"] = True, u, now_iso()
            ids.append(e["id"])
    persist_events()
    audit(u, "알람 일괄 확인", f"{len(ids)}건")
    await zabbix_ack([e.get("zbx") for e in EVENTS if e["id"] in set(ids)])
    await broadcast({"type": "ack", "ids": ids, "by": u})
    return {"ok": True, "count": len(ids)}


@app.put("/api/maintenance/{tid}/{nid}")
async def maint_on(tid: str, nid: str, req: Request):
    u = need(req, "operator")
    n = node_of(tid, nid)
    b = await jbody(req)
    minutes = num(b.get("minutes"), 5, 7 * 1440, 60)
    start = time.time()
    if b.get("from"):   # 예약 점검 (ms)
        start = num(b["from"], time.time() * 1000, (time.time() + 90 * 86400) * 1000, 0, "시작 시각") / 1000
    MAINT.setdefault(tid, {})[nid] = {"from": int(start * 1000), "until": int((start + minutes * 60) * 1000),
                                      "note": str(b.get("note", ""))[:200], "by": u}
    jwrite(MAINT_FILE, MAINT)
    audit(u, "점검 예약" if start > time.time() + 5 else "점검 모드 시작", n["name"], minutes=minutes)
    await broadcast({"type": "status", "tid": tid, **{k: v for k, v in STATE.get(tid, {}).items() if k in ("source", "nodes", "metrics")}, "maint": maint_of(tid), "plan": plan_of(tid)}, tid)
    return {"maint": maint_of(tid), "plan": plan_of(tid)}


@app.delete("/api/maintenance/{tid}/{nid}")
async def maint_off(tid: str, nid: str, req: Request):
    u = need(req, "operator")
    n = node_of(tid, nid)
    MAINT.get(tid, {}).pop(nid, None)
    jwrite(MAINT_FILE, MAINT)
    audit(u, "점검 모드 종료", n["name"])
    return {"maint": maint_of(tid), "plan": plan_of(tid)}


CONSOLE_IDLE = max(0.0, float(os.getenv("CONSOLE_IDLE_MIN", "30"))) * 60    # 콘솔에 이 시간 동안 아무것도 치지 않으면 접속을 끊음 (0 이면 끊지 않음)


def ws_user(ws: WebSocket) -> tuple[str | None, str]:
    """WebSocket 의 로그인. 2단계 인증 등록이나 비밀번호 변경을 아직 안 한 세션은 쓸 수 없음 (need 와 같은 기준)"""
    u, r = who(ws)
    return (None, "") if ws.session.get("need2fa") or ws.session.get("mustpw") else (u, r)


async def ws_typed(ws: WebSocket) -> str:
    ws.state.typed = time.time()
    t = await ws.receive_text()
    ws.state.typed = time.time()
    return t


def ws_alive(ws: WebSocket, u: str, role: str = "") -> bool:
    """열려 있는 WebSocket 의 로그인이 아직 유효한지 (로그아웃 · 계정 삭제 · 비밀번호 · 권한 변경을 뒤늦게라도 반영)"""
    st, s = _ss(), ws.session
    if s.get("sid") in st["revoked"] or int(s.get("ep", -1)) != int(st["epoch"].get(u, 0)) or time.time() - int(s.get("iat", 0)) > SESSION_MAX:
        return False
    if u == ADMIN_USER:
        return True
    rec = users().get(u)
    return bool(rec) and (not role or ROLE_N.get(rec.get("role", "viewer"), 0) >= ROLE_N[role])


async def ws_guard(ws: WebSocket, u: str, role: str = "", tid: str = "") -> None:
    """10초마다 확인해서 로그인이 끝난 사용자의 연결을 끊음. 화면만 로그아웃하고 콘솔이 계속 살아 있는 일을 막음"""
    while True:
        await asyncio.sleep(10)
        now = time.time()                              # 자리를 비운 노트북의 콘솔을 다른 사람이 쓰지 못하게. 파일 복사처럼 장비가 계속 뭔가 내보내는 중이면 기다림
        if CONSOLE_IDLE and now - getattr(ws.state, "typed", now) > CONSOLE_IDLE and now - getattr(ws.state, "shown", 0) > min(600, CONSOLE_IDLE):
            try:
                await ws.send_text("\x00" + json.dumps({"type": "error", "message": f"{max(1, round(CONSOLE_IDLE / 60))}분 동안 입력이 없어 접속을 끊었습니다"}, ensure_ascii=False))
                await ws.close(code=4408)
            except Exception:
                pass
            return
        if not ws_alive(ws, u, role) or not F.can_topo(u, tid):
            try:
                await ws.close(code=4401)
            except Exception:
                pass
            return


@app.websocket("/ws/events")
async def ws_events(ws: WebSocket):
    await ws.accept()
    u, _ = ws_user(ws)
    if not u:
        await ws.close(code=4401)
        return
    sub = {"tid": None, "user": u}
    SUBS[id(ws)] = (ws, sub)
    guard = asyncio.create_task(ws_guard(ws, u))
    try:
        while True:
            m = json.loads(await ws.receive_text())
            if m.get("type") == "sub":
                if not F.can_topo(u, str(m.get("tid") or "")):
                    continue
                sub["tid"] = m.get("tid")
                st = STATE.get(sub["tid"])
                if st:
                    await ws.send_text(json.dumps({"type": "status", "tid": sub["tid"], "source": st["source"], "nodes": st["nodes"],
                                                   "metrics": st["metrics"], "links": st.get("links", {}), "maint": maint_of(sub["tid"]), "plan": plan_of(sub["tid"])}, ensure_ascii=False))
    except Exception:
        pass
    finally:
        guard.cancel()
        SUBS.pop(id(ws), None)


# ---------------------------------------------------------------- 설정 (알림 채널)
@app.get("/api/settings")
async def get_settings(req: Request):
    need(req, "admin")
    return mask(settings())


@app.put("/api/settings")
async def put_settings(req: Request):
    u = need(req, "admin")
    b = await _body(req)
    if any(b.get(k) is not None and not isinstance(b[k], dict) for k in ("notify", "backup")) or not isinstance((b.get("notify") or {}).get("channels") or [], list):
        raise HTTPException(400, "설정 형식을 확인하세요")
    b = {**b, "notify": b.get("notify") or {}}
    if b["notify"].get("min_severity", "crit") not in ("crit", "warn", "info"):
        raise HTTPException(400, "보낼 등급을 확인하세요")
    old = settings()
    olds = old.get("notify", {}).get("channels", [])
    chans = []
    byid = {o.get("id"): o for o in olds if o.get("id")}
    for i, c in enumerate((b.get("notify") or {}).get("channels") or []):
        if not isinstance(c, dict):
            continue
        c = {k: v for k, v in c.items() if isinstance(v, (str, bool, int)) and len(str(v)) < 4000}
        prev = byid.get(c.get("id"))
        if prev is None and not c.get("id") and i < len(olds) and not olds[i].get("id") and olds[i].get("type") == c.get("type"):
            prev = olds[i]   # 예전 형식(ID 없음): 같은 자리 · 같은 종류일 때만
        for k in SECRET_KEYS:  # 가려진 값은 같은 채널(ID)의 기존 값 유지 — 채널을 지우거나 순서를 바꿔도 다른 채널 비밀이 섞이지 않음
            if c.get(k) == "********":
                c[k] = (prev or {}).get(k, "")
        if c.get("type") in ("slack", "teams", "discord", "webhook") and c.get("url") and c.get("url") != (prev or {}).get("url"):
            check_url(c["url"], "웹훅 주소")
        c["id"] = c.get("id") if re.match(r"^[A-Za-z0-9_\-]{6,40}$", str(c.get("id") or "")) else uuid.uuid4().hex[:12]
        chans.append(c)
    try:
        escm = max(0, min(1440, int((b.get("notify") or {}).get("escalate_min") or 0)))
        latm = max(0, min(5000, int((b.get("notify") or {}).get("lat_ms") or 0)))
        bkh = max(0, min(23, int((b.get("backup") or {}).get("hour", 2) or 0)))
    except (TypeError, ValueError):
        raise HTTPException(400, "숫자 값을 확인하세요")
    new = {"notify": {"min_severity": b.get("notify", {}).get("min_severity", "crit"),
                      "on_recover": bool(b.get("notify", {}).get("on_recover", True)), "channels": chans,
                      "escalate_min": escm,
                      "lat_ms": latm},
           "backup": {"enabled": bool((b.get("backup") or {}).get("enabled")), "hour": bkh}}
    jwrite(SETTINGS_FILE, new)
    audit(u, "알림 설정 변경", f"채널 {len(chans)}개")
    return mask(new)


@app.post("/api/settings/test-notify")
async def test_notify(req: Request):
    u = need(req, "admin")
    rate(u, "testnotify", 5)
    ev = {"id": "test", "t": now_iso(), "tid": "-", "tname": "테스트", "node": "TEST", "name": "TEST-DEVICE",
          "sev": "crit", "msg": f"FabricOps 테스트 알림입니다 ({u})"}
    return {"result": await notify(ev, force=True)}


# ---------------------------------------------------------------- 도구: Ping · 설정 백업
@app.post("/api/tools/ping/{tid}/{nid}")
async def ping(tid: str, nid: str, req: Request):
    u = need(req, "operator")
    rate(u, "ping", 30)
    F.gate(tid)
    n = node_of(tid, nid)
    host = n["mgmt"]["host"]
    if not re.match(r"^[A-Za-z0-9][A-Za-z0-9.\-:]*$", host):   # '-' 로 시작하면 ping 옵션으로 해석됨
        raise HTTPException(400, "bad host")
    win = platform.system() == "Windows"
    cmd = ["ping", "-n", "4", "-w", "1000", host] if win else ["ping", "-c", "4", "-W", "1", host]
    try:
        p = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        out, _ = await asyncio.wait_for(p.communicate(), timeout=15)
        text = out.decode("cp949" if win else "utf-8", errors="replace")
    except (FileNotFoundError, PermissionError):
        port = int(n["mgmt"].get("port") or 22)
        rs = [await tcp_check(host, port) for _ in range(4)]
        text = "\n".join(f"TCP {host}:{port} " + (f"time={r} ms" if r is not None else "timeout") for r in rs) + \
            "\n(ping 명령을 쓸 수 없어 TCP 접속 시간으로 대신 측정)"
    except asyncio.TimeoutError:
        text = "시간 초과"
    audit(u, "Ping", n["name"])
    return {"output": text}


def backup_cmd(n: dict) -> str:
    os_ = (n.get("os") or "").lower()
    if "alteon" in os_:
        return "/cfg/dump"
    if "ubuntu" in os_ or "linux" in os_ or "esxi" in os_:
        return "cat /etc/hostname; ip -br a"
    return "show running-config"


BK_ENC = os.getenv("BACKUP_ENCRYPT", "true").lower() != "false"
_BK_MAGIC = "FOENC1\n"
SECRET_LINE = re.compile(r"(?i)\b(secret|password|passwd|key-string|pre-shared-key|psk|community|authentication-key|auth-key|md5|sha|cipher|encrypted-password|private-key|key|wpa|radius-server key|tacacs-server key|snmp-agent usm-user|set .*pass)\b")


def bk_write(p: Path, body: str) -> None:
    f = _fernet() if BK_ENC else None
    p.write_text(_BK_MAGIC + f.encrypt(body.encode("utf-8")).decode() if f else body, encoding="utf-8")


def bk_read(p: Path) -> str:
    raw = p.read_text(encoding="utf-8", errors="replace")
    if raw.startswith(_BK_MAGIC):
        f = _fernet()
        try:
            return f.decrypt(raw[len(_BK_MAGIC):].encode()).decode("utf-8", "replace") if f else ""
        except Exception:
            return "(복호화 실패 — master.key 가 바뀌었습니다)"
    return raw


_MEMO: dict[str, tuple] = {}


def bk_memo(p: Path, fn):
    """암호화해 둔 결과에서 목록에 쓸 요약만 뽑아 기억. 파일이 바뀌면 다시 읽음 (목록을 열 때마다 수백 개를 풀지 않게)"""
    st = p.stat()
    k, sig = str(p), (st.st_mtime_ns, st.st_size)
    hit = _MEMO.get(k)
    if hit and hit[0] == sig:
        return hit[1]
    v = fn(bk_read(p))
    if len(_MEMO) > 20000:
        _MEMO.clear()
    _MEMO[k] = (sig, v)
    return v


_MASK = re.compile(r"(?i)\b(community|secret|password|passwd|key-string|pre-shared-key|authentication-key|auth-key|key|psk|cipher|encrypted-password|private-key|auth-password|priv-password|authentication-password|privacy-password|plain-text-password-value)\b"
                   r"(\s+(?:irreversible-cipher\s+|\d\s+|md5\s+|sha\S*\s+|ascii-text\s+|plaintext\s+|cipher\s+|simple\s+|value\s+)?)(\"[^\"]*\"|\S+)")


_MASK3 = re.compile(r"(?i)(\b(?:auth|priv)\s+(?:(?:md5|sha\S*|aes\S*|3?des\S*)\s+)?(?:(?:128|192|256)\s+)?(?:(?:auth|priv)-pass\s+)?(?:(?:plain|cipher)text\s+)?)(\S+)")


def mask_cfg(txt: str) -> str:
    """비밀 값(커뮤니티 · secret · password · 키)만 ******** 로 (설정 구조는 그대로 보이게)"""
    return "\n".join(_MASK3.sub(r"\1********", l) if re.search(r"(?i)snmp\S* (user|usm-user)|snmpv3 user", l) else _MASK.sub(r"\1\2********", l) if SECRET_LINE.search(l) else l for l in txt.splitlines())


def bk_dir(tid: str, nid: str) -> Path:
    d = inside(DATA / "backups", safe_id(tid), safe_id(nid))
    d.mkdir(parents=True, exist_ok=True)
    return d


@app.get("/api/backups/{tid}/{nid}")
async def list_bk(tid: str, nid: str, req: Request):
    need(req)
    return [{"name": p.stem, "t": datetime.fromtimestamp(p.stat().st_mtime, timezone.utc).isoformat(), "size": p.stat().st_size}
            for p in sorted(bk_dir(tid, nid).glob("*.txt"))]


@app.get("/api/backups/{tid}/{nid}/{name}")
async def get_bk(tid: str, nid: str, name: str, req: Request):
    u = need(req)
    p = inside(bk_dir(tid, nid), f"{safe_id(name)}.txt")
    if not p.exists():
        raise HTTPException(404, "not found")
    body = bk_read(p)
    if who(req)[1] == "viewer":   # 조회 전용은 비밀번호 · 키 · 커뮤니티 줄을 가려서
        body = mask_cfg(body)
    return {"body": body}


def stored_cred(tid: str, nid: str) -> dict:
    return F.cred_for(tid, nid)


HOSTKEY_FILE = DATA / "ssh_hostkeys.json"
SESSION_LOG_DAYS = max(1, int(os.getenv("SESSION_LOG_DAYS", "180")))


def seal_log(path: Path) -> None:
    """콘솔 세션 기록(장비 출력에 설정 · 비밀이 섞일 수 있음)을 끝나면 암호화"""
    try:
        if BK_ENC and path.exists():
            bk_write(path, path.read_text(encoding="utf-8", errors="replace"))
    except Exception as e:
        print("seal log", e)


async def housekeeping_loop() -> None:
    """하루 한 번: 오래된 세션 기록 지우기 · 작업 기록 해시 사슬 확인"""
    while True:
        await asyncio.sleep(3600)
        try:
            await asyncio.to_thread(M.status_prune)
            if int(time.time() // 3600) % 24:
                continue
            cut = time.time() - SESSION_LOG_DAYS * 86400
            for f in (DATA / "sessions").glob("*.log"):
                if f.stat().st_mtime < cut:
                    f.unlink(missing_ok=True)
            r = audit_check()
            if not r["ok"]:
                sec_alert(f"작업 기록(audit.jsonl) {r['line']}번째 줄이 바뀌었거나 지워졌습니다 — {r['why']}")
        except Exception as e:
            print("housekeeping", e)


async def ssh_connect(host, port, username, password, cred, tid: str = "", legacy: bool = False, **kw):
    """모든 SSH 접속은 여기로. 호스트 키를 비밀번호보다 먼저 확인 (sites.py)"""
    return await F.ssh_connect(host, port, username, password, cred, tid=tid, legacy=legacy, **kw)


@app.get("/api/ssh-hostkeys")
async def list_hostkeys(req: Request):
    need(req, "admin")
    return jread(HOSTKEY_FILE, {})


@app.delete("/api/ssh-hostkeys/{k}")
async def del_hostkey(k: str, req: Request):
    me = need(req, "admin")
    db = jread(HOSTKEY_FILE, {})
    db.pop(k, None)
    jwrite(HOSTKEY_FILE, db)
    audit(me, "SSH 호스트 키 초기화", k)
    return {"ok": True}


CFG_NOISE = re.compile(r"^(! ?Last configuration change|! ?NVRAM config last updated|Current configuration :|Building configuration|!Time:|!Running configuration last done|ntp clock-period|## Last commit|# Generated|!Command:)", re.I)


def cfg_norm(txt: str) -> list[str]:
    return [l.rstrip() for l in txt.splitlines() if l.strip() and not CFG_NOISE.match(l.strip())]


BACKUP_CHECK: list = []   # [출력이 설정인지 검사하는 함수, 대화형으로 다시 받는 함수] — agent.py 가 채움


async def do_backup(tid: str, t: dict, n: dict, user: str) -> dict:
    """SSH로 설정을 받아 저장하고, 직전 백업과 달라졌으면 '설정 변경' 이벤트를 남김"""
    cred = stored_cred(tid, n["id"])
    if not cred.get("username"):
        raise HTTPException(400, "이 장비의 접속 계정이 없습니다. [현장 도구 → 접속 계정]에서 등록하세요")
    try:
        conn = await ssh_connect(n["mgmt"]["host"], int(n["mgmt"].get("port") or 22), cred["username"], cred.get("password"), cred, tid=tid, legacy=bool(n["mgmt"].get("legacy")))
        async with conn:
            r = await asyncio.wait_for(conn.run(backup_cmd(n), check=False), timeout=60)
            body = (r.stdout or "") + (r.stderr or "")
        if BACKUP_CHECK and not BACKUP_CHECK[0](body):   # 일부 네트워크 OS 는 SSH 실행 채널(exec)을 받지 않음 → 대화형 셸로 다시
            body = await BACKUP_CHECK[1](tid, n)
            if not BACKUP_CHECK[0](body):
                raise RuntimeError("설정 출력이 아닙니다 (오류 문구가 나왔거나 비어 있음). 장비 종류(OS)가 맞는지, 계정 권한이 있는지 확인하세요")
    except Exception as e:
        audit(user, "설정 백업", n["name"], False, error=str(e)[:200])
        raise HTTPException(502, f"백업 실패: {F.why(e)}")
    d = bk_dir(tid, n["id"])
    prev = sorted(d.glob("*.txt"))
    name = datetime.now().strftime("%Y%m%d-%H%M%S")
    bk_write(d / f"{name}.txt", body)
    changed, add, rem = False, 0, 0
    if prev:
        a, b = cfg_norm(bk_read(prev[-1])), cfg_norm(body)
        import difflib
        for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
            if op in ("replace", "delete"):
                rem += i2 - i1
            if op in ("replace", "insert"):
                add += j2 - j1
        changed = bool(add or rem)
        if changed:
            await emit(tid, t.get("name", tid), n["id"], "info", f"설정 변경 감지 (+{add} / −{rem}줄 · 백업 {name})", n["name"], key="cfg")
    audit(user, "설정 백업", n["name"], size=len(body), changed=changed, node=n["id"])
    return {"name": name, "size": len(body), "changed": changed, "add": add, "rem": rem}


@app.post("/api/backups/{tid}/{nid}")
async def run_bk(tid: str, nid: str, req: Request):
    u = need(req, "operator")
    rate(u, "backup", 20)
    n = node_of(tid, nid)
    return await do_backup(tid, load_topo(tid), n, u)


BKSTATE = DATA / "backup_state.json"   # tid -> {"day": 마지막으로 백업한 날, "try": 마지막 시도 시각}


def backup_due(st: dict, hour: int, now: datetime) -> bool:
    """오늘 정한 시각이 지났는데 아직 안 받았으면 True. 그 시각에 꺼져 있었어도 켜진 뒤 바로 보충"""
    return now.hour >= hour and st.get("day") != now.strftime("%Y%m%d") and time.time() - float(st.get("try") or 0) > 1800


async def backup_loop() -> None:
    """설정 자동 백업: 하루 한 번, 계정이 등록된 관리 장비 전체. 노트북이 꺼져 있었거나 다른 현장이면 다음에 이어서 받음"""
    while True:
        await asyncio.sleep(60)
        try:
            b = settings().get("backup") or {}
            if not b.get("enabled"):
                continue
            now, bs = datetime.now(), jread(BKSTATE, {})
            for t in all_topos():
                tid = t["id"]
                if not F.monitored(tid) or LOCAL.get(tid) or TOTAL.get(tid) or not backup_due(bs.get(tid) or {}, int(b.get("hour", 2)), now):
                    continue
                todo = [n for n in t["nodes"] if managed(n) and stored_cred(tid, n["id"]).get("username")
                        and ((STATE.get(tid) or {}).get("nodes") or {}).get(n["id"], {}).get("state") == "up"]
                if not todo:
                    continue
                ok, bad = 0, []
                for n in todo:
                    if not F.monitored(tid):           # 도중에 현장을 옮김
                        break
                    try:
                        await do_backup(tid, t, n, "system")
                        ok += 1
                    except Exception:
                        bad.append(n["name"])
                bs = jread(BKSTATE, {})
                bs[tid] = {"day": now.strftime("%Y%m%d") if ok else (bs.get(tid) or {}).get("day", ""), "try": time.time(), "ok": ok, "fail": bad[:50]}
                jwrite(BKSTATE, bs)
                audit("system", "자동 백업", f"{t.get('name', tid)} · 성공 {ok} · 실패 {len(bad)}")
                if bad:
                    await emit(tid, t.get("name", tid), "", "warn", f"자동 백업 실패 {len(bad)}대: {', '.join(bad[:5])}{' 외' if len(bad) > 5 else ''}", "백업", key="bk")
        except Exception as e:
            print("backup loop", e)


# ---------------------------------------------------------------- PNETLab · EVE-NG 연동
def eve_cfg() -> dict:
    return jread(EVE_FILE, {})


async def eve_session(c: dict) -> httpx.AsyncClient:
    # PNETLab 4.x 는 EVE 호환 API 를 /legacy/api 아래에 두는 경우가 있어 두 경로를 모두 시도한다.
    root = _strip_legacy(c["url"])
    last = None
    for prefix in ("", "/legacy"):
        h = httpx.AsyncClient(base_url=root + prefix, timeout=15, verify=bool(c.get("verify")))
        try:
            r = await h.post("/api/auth/login", json={"username": c["username"], "password": c["password"], "html5": "-1"})
        except Exception:
            await h.aclose()
            raise
        if r.status_code == 200:
            return h
        last = (prefix, r)
        await h.aclose()
        if r.status_code != 404:
            break
    prefix, r = last
    raise HTTPException(502, f"EVE 로그인 실패 ({r.status_code}, 경로 {prefix or '/'}api/auth/login): {r.text[:120]}")


def eve_lab_path(lab: str) -> str:
    lab = lab.strip().strip("/")
    if not lab.endswith(".unl"):
        lab += ".unl"
    return "/".join(quote(x) for x in lab.split("/"))


EVE_TYPE = [("l4", ("alteon", "load balancer", "loadbalancer", "bigip", "big-ip", "f5-", "netscaler", "citrix", "vthunder", "a10", "fortiadc", "piolink", "haproxy")),   # L4 스위치 · ADC (라우터로 보이던 것)
            ("firewall", ("asa", "fortinet", "palo", "fw", "firewall", "checkpoint", "srx", "ftd", "pfsense")),
            ("nexus", ("nxos", "nexus", "titanium")), ("l3switch", ("iosvl2", "viosl2", "l2-", "switch", "vios-l2", "cumulus", "arista", "veos", "aoscx", "aruba")),
            ("router", ("iol", "vios", "csr", "xrv", "router", "mikrotik", "vyos", "junos", "vmx", "c8000", "dynamips")),
            ("pc", ("vpcs", "win", "linux", "docker", "ubuntu", "kali")), ("server", ("server", "centos"))]


def eve_vendor(nd: dict) -> str:
    key = f'{nd.get("template", "")} {nd.get("icon", "")} {nd.get("image", "")}'.lower()
    for v, keys in (("Radware", ("alteon",)), ("F5", ("bigip", "big-ip", "f5-")), ("NetScaler", ("netscaler", "citrix")), ("A10 Networks", ("vthunder", "a10")),
                    ("Fortinet", ("forti",)), ("Palo Alto", ("palo", "pan-os")), ("Huawei", ("huawei", "ce12800", "ne40", "ar1000", "usg6000")), ("H3C", ("h3c", "hcl", "comware")), ("Juniper", ("vmx", "vsrx", "junos", "vqfx")), ("Arista", ("veos", "arista")),
                    ("Cisco", ("iol", "i86bi", "vios", "csr", "nxos", "asav", "xrv", "c8000"))):
        if any(k in key for k in keys):
            return v
    return ""


def eve_type(nd: dict) -> str:
    key = f'{nd.get("template", "")} {nd.get("icon", "")} {nd.get("image", "")}'.lower()
    for ty, keys in EVE_TYPE:
        if any(k in key for k in keys):
            return ty
    return "router"


def eve_console(url: str, default_host: str) -> tuple[str, int]:
    u = urlparse(url or "")
    if u.scheme == "telnet" and u.port:
        host = u.hostname if u.hostname not in ("127.0.0.1", "localhost", "0.0.0.0") else default_host
        return host, u.port
    return default_host, 0


async def eve_refresh(t: dict) -> None:
    if (t.get("eve") or {}).get("kind") == "pnet4":
        return   # PNETLab 4.x 는 로그인에 캡차가 필요해 자동 갱신을 하지 않는다 (반복 로그인 실패 방지)
    c = eve_cfg()
    if not c or not t.get("eve"):
        return
    h = await eve_session(c)
    try:
        r = await h.get(f"/api/labs/{eve_lab_path(t['eve']['lab'])}/nodes")
        data = r.json().get("data", {}) or {}
    finally:
        await h.aclose()
    host = urlparse(c["url"]).hostname
    changed = False
    for n in t["nodes"]:
        e = n.get("eve")
        if not e:
            continue
        nd = data.get(str(e["id"]))
        if not nd:
            continue
        ch, cp = eve_console(nd.get("url", ""), host)
        st = "running" if int(nd.get("status", 0) or 0) >= 2 else "stopped"
        if n["mgmt"].get("port") != cp or e.get("status") != st:
            n["mgmt"] = {"host": ch, "port": cp, "proto": "telnet"}
            e["status"] = st
            changed = True
    if changed:
        jwrite(topo_path(t["id"]), t)


def eve_finish(u: str, c: dict, lab: str, b: dict, nodes: dict, topo: list, nets: dict, kind: str = "eve", host: str = "") -> dict:
    host = host or urlparse(c["url"]).hostname
    base = re.sub(r"[^A-Za-z0-9_.\-]", "", lab.replace(".unl", "").split("/")[-1])[:40]
    to_lab = b.get("target") == "lab"
    tid = f"{'lab-' if to_lab else ''}eve-{base + '-' if base else ''}{hashlib.md5(lab.encode(), usedforsecurity=False).hexdigest()[:6]}"
    if kind == "pnet4" and host:
        # 서버가 여러 대(예: 10.0.0.50 · .51 …)여도 랩마다 따로 남게: 같은 랩 이름이 다른 서버에서 오면 서버 주소까지 넣어 id 를 나눔
        old_t = jread(lab_path(tid) if to_lab else topo_path(tid), None)
        if old_t and (old_t.get("eve") or {}).get("host") not in (None, "", c["url"]):
            tid = f"{'lab-' if to_lab else ''}eve-{base + '-' if base else ''}{hashlib.md5((host + '|' + lab).encode(), usedforsecurity=False).hexdigest()[:6]}"
    ev = {"lab": lab, "kind": kind} if kind != "eve" else {"lab": lab}
    if kind == "pnet4":
        ev["host"] = c["url"]
    t = {"id": tid, "name": b.get("name") or (f"PNET · {lab.replace('.unl', '')}" + (f" ({host})" if kind == "pnet4" and host else "")),
         "customer": "PNETLab / EVE-NG 랩", "eve": ev, "groups": [], "nodes": [], "links": []}
    for k, nd in list(nodes.items())[:MAX_NODES]:
        if not re.match(r"^\d{1,6}$", str(k)):
            continue   # EVE 응답의 노드 키가 숫자가 아니면 버림 (화면 속성 주입 방지)
        ch, cp = eve_console(nd.get("url", ""), host)
        t["nodes"].append({"id": f"n{k}", "name": nd.get("name") or f"node{k}", "type": eve_type(nd),
                           "x": int(nd.get("left", 100) or 100), "y": int(nd.get("top", 100) or 100), "ip": "",
                           "model": nd.get("template", ""), "os": nd.get("image", ""), "site": "PNETLab", "vendor": eve_vendor(nd),
                           "mgmt": {"host": ch, "port": cp, "proto": "telnet"},
                           "eve": {"id": int(k) if str(k).isdigit() else k, "status": "running" if int(nd.get("status", 0) or 0) >= 2 else "stopped"}})
    # 연결: topology 응답의 node ↔ network/node 관계로 링크 만들기
    by_net: dict = {}
    for e in topo or []:
        s, d = str(e.get("source", "")), str(e.get("destination", ""))
        st, dt = e.get("source_type", ""), e.get("destination_type", "")
        if st == "node" and dt == "node":
            t["links"].append({"a": "n" + s.replace("node", ""), "b": "n" + d.replace("node", ""), "kind": "utp",
                               "a_if": e.get("source_label", ""), "b_if": e.get("destination_label", "")})
        elif st == "node" and dt == "network":
            by_net.setdefault(d.replace("network", ""), []).append(("n" + s.replace("node", ""), e.get("source_label", "")))
    ids = {n["id"] for n in t["nodes"]}
    for net, ends in by_net.items():
        ends = [x for x in ends if x[0] in ids]
        nn0 = nets.get(net, {}) if isinstance(nets, dict) else {}
        # 화면에 보이는 PNET 클라우드(ISP · MGMT · LEASED · DMZ 등, visibility 1)는 연결 수와 상관없이 노드로 남김
        shown = isinstance(nn0, dict) and (str(nn0.get("visibility", "")) == "1" or str(nn0.get("type", "")).startswith("pnet"))
        if len(ends) == 2 and not shown:
            t["links"].append({"a": ends[0][0], "b": ends[1][0], "kind": "utp", "a_if": ends[0][1], "b_if": ends[1][1]})
        elif len(ends) > 2 or (shown and ends):
            if not re.match(r"^\d{1,6}$", str(net)):
                continue
            nn = nets.get(net, {}) if isinstance(nets, dict) else {}
            bid = f"net{net}"
            t["nodes"].append({"id": bid, "name": nn.get("name") or f"Net{net}", "type": "l2switch",
                               "x": int(nn.get("left", 0) or sum(t["nodes"][[n["id"] for n in t["nodes"]].index(x[0])]["x"] for x in ends) // len(ends)),
                               "y": int(nn.get("top", 0) or sum(t["nodes"][[n["id"] for n in t["nodes"]].index(x[0])]["y"] for x in ends) // len(ends) + 60),
                               "ip": "", "mgmt": {"host": "", "port": 22}, "site": "PNETLab", "role": "랩 네트워크(브리지)"})
            for nid, lab_if in ends:
                t["links"].append({"a": nid, "b": bid, "kind": "utp", "a_if": lab_if})
    t["links"] = [l for l in t["links"] if l["a"] in {n["id"] for n in t["nodes"]} and l["b"] in {n["id"] for n in t["nodes"]}]
    for l in t["links"]:
        l["a_if"], l["b_if"] = str(l.get("a_if") or "")[:60], str(l.get("b_if") or "")[:60]
    check_graph(t)
    if kind != "pnet4":   # 붙여넣기 가져오기는 서버 주소를 토폴로지(eve.host)에 저장 — EVE-NG 로그인 설정(eve.json)은 건드리지 않음
        jwrite(EVE_FILE, c)
    if to_lab:
        t["kind"] = "lab"
        jwrite(lab_path(tid), t)
        audit(u, "PNET/EVE 랩 → 시뮬레이션 랩", f"{lab} · 노드 {len(nodes)}개")
        return t
    jwrite(topo_path(tid), t)
    audit(u, "PNET/EVE 랩 가져오기", f"{lab} · 노드 {len(nodes)}개")
    return t


@app.post("/api/eve/import")
async def eve_import(req: Request):
    u = need(req, "admin")
    b = await jbody(req)
    c = {"url": str(b.get("url", "")).rstrip("/"), "username": b.get("username", ""), "password": b.get("password", ""), "verify": bool(b.get("verify"))}
    check_url(c["url"], "PNET/EVE 서버 주소")
    lab = str(b.get("lab", "")).strip()
    h = await eve_session(c)
    try:
        lp = eve_lab_path(lab)
        rn = await h.get(f"/api/labs/{lp}/nodes")
        if rn.status_code != 200:
            raise HTTPException(502, f"랩을 찾을 수 없습니다 ({rn.status_code}): {rn.text[:120]}")
        nodes = rn.json().get("data", {}) or {}
        rt = await h.get(f"/api/labs/{lp}/topology")
        topo = rt.json().get("data", []) if rt.status_code == 200 else []
        rnet = await h.get(f"/api/labs/{lp}/networks")
        nets = rnet.json().get("data", {}) if rnet.status_code == 200 else {}
    finally:
        await h.aclose()
    return eve_finish(u, c, lab, b, nodes, topo, nets)


# ---------------------------------------------------------------- PNETLab 4.x (캡차 로그인)
def pnet_root(u: str) -> str:
    return _strip_legacy(str(u or "").strip())


def pnet_ifaces(nd: dict) -> list:
    """노드 응답 안의 인터페이스 → 네트워크 연결 정보를 찾는다 (필드 이름이 버전마다 달라 여러 형태를 허용)."""
    out = []
    for key in ("ethernets", "interfaces", "ethernet", "ifaces", "eth"):
        v = nd.get(key)
        items = v.items() if isinstance(v, dict) else enumerate(v) if isinstance(v, list) else []
        for k, it in items:
            if isinstance(it, dict):
                net = it.get("network_id", it.get("network"))
                if net not in (None, "", 0, "0"):
                    out.append((str(it.get("name") or k), str(net)))
            elif isinstance(it, (int, str)) and str(it) not in ("", "0"):
                out.append((str(k), str(it)))
    return out


@app.post("/api/pnet4/paste")
async def pnet4_paste(req: Request):
    """브라우저에서 이미 로그인해 받은 PNET topology 응답(JSON)을 붙여 넣어 가져온다. 서버 접속 · 로그인 없음."""
    u = need(req, "admin")
    b = await jbody(req)
    raw = str(b.get("json", ""))
    if len(raw) > 4_000_000:
        raise HTTPException(413, "내용이 너무 큽니다")
    try:
        j = json.loads(raw)
    except ValueError:
        raise HTTPException(400, "JSON 형식이 아닙니다. 개발자 도구에서 topology 요청의 Response 탭 내용 전체를 복사하세요")
    d = j.get("data", j) if isinstance(j, dict) else {}
    nodes = d.get("nodes") if isinstance(d, dict) else None
    if not isinstance(nodes, dict) or not nodes:
        raise HTTPException(400, "nodes 항목이 없습니다. topology 요청(약 58 kB)의 응답인지 확인하세요")
    nets = d.get("networks", {}) if isinstance(d.get("networks", {}), dict) else {}
    lab = str((d.get("labinfo") or {}).get("filename") or b.get("lab") or "lab.unl")
    topo = []
    for k, nd in nodes.items():
        for lbl, net in pnet_ifaces(nd if isinstance(nd, dict) else {}):
            topo.append({"source": f"node{k}", "destination": f"network{net}", "source_type": "node", "destination_type": "network", "source_label": lbl})
    host = str(b.get("host", "")).strip()
    if host:
        # 콘솔 주소가 127.0.0.1 인 노드를 PNET 서버 주소로 바꾸기 위해 서버 주소를 같이 받는다
        check_url(host, "PNET 서버 주소")
    # 파일 안의 콘솔 주소(telnet://10.0.0.51:300xx)가 진짜 서버 주소. 입력칸과 다르면 파일 쪽을 씀 (.50 랩 · .51 랩을 번갈아 붙여도 섞이지 않게)
    seen = Counter(urlparse(str(nd.get("url", ""))).hostname for nd in nodes.values() if isinstance(nd, dict))
    seen.pop(None, None)
    for x in ("127.0.0.1", "localhost", "0.0.0.0"):
        seen.pop(x, None)
    note = ""
    if seen:
        fh = seen.most_common(1)[0][0]
        if host and urlparse(pnet_root(host)).hostname != fh:
            note = f"입력한 서버 주소({host}) 대신 파일의 콘솔 주소({fh})를 썼습니다"
        host = f"http://{fh}"
        check_url(host, "PNET 서버 주소")
    if not host:
        raise HTTPException(400, "파일에 콘솔 주소가 없어 PNET 서버 주소를 알 수 없습니다. 서버 주소 칸을 채우세요")
    c = {"url": pnet_root(host)}
    t = eve_finish(u, c, lab, b, nodes, topo, nets, kind="pnet4", host=urlparse(c["url"]).hostname or "")
    if note:
        t["import_note"] = note
    if not topo:
        sample = next((nd for nd in nodes.values() if isinstance(nd, dict)), {})
        nsample = next((x for x in nets.values() if isinstance(x, dict)), {})
        t["import_note"] = f"노드 {len(nodes)}개는 가져왔지만 연결 정보를 찾지 못했습니다 (노드 항목: {','.join(list(sample)[:30])} / 네트워크 항목: {','.join(list(nsample)[:30])})"
    return t


@app.post("/api/eve/push")
async def eve_push(req: Request):
    """시뮬레이션 랩에서 만든 설정을 PNETLab/EVE 노드 콘솔(telnet)에 입력합니다.
    보안: 시뮬레이션 랩에 있는 노드만, 그리고 등록된 PNET/EVE 서버 주소의 콘솔 포트로만 보냅니다."""
    u = need(req, "operator")
    b = await jbody(req)
    t = jread(lab_path(str(b.get("lab", ""))), None)
    if not t:
        raise HTTPException(404, "시뮬레이션 랩을 찾을 수 없습니다")
    n = next((x for x in t.get("nodes", []) if x.get("id") == b.get("node")), None)
    if not n or not n.get("eve"):
        raise HTTPException(400, "PNET/EVE에서 가져온 노드만 보낼 수 있습니다")
    host = urlparse((t.get("eve") or {}).get("host") or eve_cfg().get("url", "")).hostname or ""   # 랩마다 가져온 서버 (.50 · .51 …)
    m = n.get("mgmt") or {}
    if not host or m.get("host") not in (host, "127.0.0.1", "localhost") or not str(m.get("port", "")).isdigit():
        raise HTTPException(403, "등록된 PNET/EVE 서버의 콘솔로만 보낼 수 있습니다")
    # 장비 OS별 진입 · 마무리 명령 (화이트리스트)
    dialect = str(b.get("dialect", "ios"))
    PUSH = {
        "ios": (["enable", "terminal length 0", "configure terminal"], ["end", "write memory"], ["% Invalid", "% Incomplete", "% Ambiguous"]),
        "eos": (["enable", "terminal length 0", "configure terminal"], ["end", "write memory"], ["% Invalid", "% Incomplete", "% Ambiguous"]),
        "nxos": (["terminal length 0", "configure terminal"], ["end", "copy running-config startup-config"], ["% Invalid", "% Incomplete", "% Ambiguous"]),
        "junos": (["cli", "configure"], ["commit and-quit"], ["syntax error", "unknown command", "error:"]),
        "vrp": (["screen-length 0 temporary", "system-view"], ["return", "save", "y"], ["Error:"]),
        "fortios": ([], [], ["Command fail", "command parse error"]),
        "panos": (["set cli pager off", "configure"], ["commit"], ["Invalid syntax", "Unknown command", "Commit failed"]),
        "gaia": (["set clienv rows 0"], ["save config"], ["CLINFR", "Invalid command"]),
    }
    if dialect not in PUSH:
        raise HTTPException(400, "지원하지 않는 CLI 종류입니다")
    pre, post, errpat = PUSH[dialect]
    ios_like = dialect in ("ios", "eos", "nxos")
    lines = [ln.rstrip() for ln in str(b.get("config", "")).splitlines()]
    lines = [ln for ln in lines if ln.strip() and not ln.strip().startswith("#" if not ios_like else "!") and not (ios_like and ln.strip() == "end") and not (dialect == "vrp" and ln.strip() in ("#", "return"))][:3000]
    if not lines:
        raise HTTPException(400, "보낼 설정이 없습니다")
    try:
        reader, writer = await asyncio.wait_for(asyncio.open_connection(m["host"], int(m["port"])), timeout=10)
    except Exception as e:
        raise HTTPException(502, f"콘솔 연결 실패: {e}")
    out = bytearray()

    async def drain(sec: float):
        end = time.time() + sec
        while time.time() < end:
            try:
                d = await asyncio.wait_for(reader.read(4096), timeout=max(0.05, end - time.time()))
            except asyncio.TimeoutError:
                break
            if not d:
                break
            # telnet 협상(IAC)은 모두 거절하고 글자만 모읍니다
            i = 0
            while i < len(d):
                if d[i] == 255 and i + 2 < len(d) and d[i + 1] in (251, 252, 253, 254):
                    writer.write(bytes([255, 254 if d[i + 1] in (251, 252) else 252, d[i + 2]])); i += 3; continue
                out.append(d[i]); i += 1

    def send(x: str):
        writer.write(x.encode() + b"\r\n")

    try:
        send(""); await drain(1.0); send(""); await drain(0.8)
        for x in pre:
            send(x); await drain(0.4)
        for x in lines:
            send(x); await drain(0.12)
        for x in post:
            send(x); await drain(1.5)
    finally:
        writer.close()
    txt = out.decode("utf-8", "replace")
    errs = [ln for ln in txt.splitlines() if any(p in ln for p in errpat)]
    audit(u, "랩 설정 → PNET 노드", f"{t.get('name')} · {n.get('name')} · {dialect} · {len(lines)}줄")
    return {"ok": True, "lines": len(lines), "errors": errs[:50], "output": txt[-6000:]}


@app.post("/api/eve/{tid}/{nid}/{action}")
async def eve_node(tid: str, nid: str, action: str, req: Request):
    u = need(req, "admin" if action == "wipe" else "operator")   # wipe 는 노드 설정을 지우므로 관리자만
    if action not in ("start", "stop", "wipe"):
        raise HTTPException(400, "start | stop | wipe")
    t = load_topo(tid)
    n = next((x for x in t["nodes"] if x["id"] == nid), None)
    if not n or not n.get("eve") or not t.get("eve"):
        raise HTTPException(404, "EVE 노드가 아닙니다")
    if (t.get("eve") or {}).get("kind") == "pnet4":
        raise HTTPException(400, "PNETLab 4.x 는 로그인에 캡차가 필요해 여기서 노드를 시작 · 중지할 수 없습니다. PNET 웹 화면에서 시작하세요 (콘솔은 이 앱에서 열립니다)")
    c = eve_cfg()
    if not c:
        raise HTTPException(400, "EVE 연결 정보가 없습니다. 랩을 다시 가져오세요")
    h = await eve_session(c)
    try:
        r = await h.get(f"/api/labs/{eve_lab_path(t['eve']['lab'])}/nodes/{n['eve']['id']}/{action}")
        msg = r.json().get("message", "") if r.headers.get("content-type", "").startswith("application/json") else r.text[:120]
    finally:
        await h.aclose()
    audit(u, f"PNET 노드 {action}", n["name"], r.status_code == 200)
    await asyncio.sleep(1.5)
    await eve_refresh(load_topo(tid))
    return {"ok": r.status_code == 200, "message": msg, "node": next(x for x in load_topo(tid)["nodes"] if x["id"] == nid)}


async def telnet_bridge(ws: WebSocket, host: str, port: int, rec, ctl) -> None:
    IAC, DONT, DO, WONT, WILL, SB, SE = 255, 254, 253, 252, 251, 250, 240
    reader, writer = await asyncio.wait_for(asyncio.open_connection(host, port), timeout=10)
    await ctl(type="ready")

    async def dev_to_web():
        state, cmd = 0, 0
        while True:
            data = await reader.read(4096)
            if not data:
                break
            out = bytearray()
            for b in data:
                if state == 0:
                    if b == IAC:
                        state = 1
                    else:
                        out.append(b)
                elif state == 1:
                    if b == IAC:
                        out.append(IAC); state = 0
                    elif b in (DO, DONT, WILL, WONT):
                        cmd, state = b, 2
                    elif b == SB:
                        state = 3
                    else:
                        state = 0
                elif state == 2:
                    if cmd == DO:
                        writer.write(bytes([IAC, WILL if b in (3, 24, 31) else WONT, b]))
                    elif cmd == WILL:
                        writer.write(bytes([IAC, DO if b in (1, 3) else DONT, b]))
                    state = 0
                elif state == 3:
                    if b == IAC:
                        state = 4
                elif state == 4:
                    state = 0 if b == SE else 3
            if out:
                text = out.decode("utf-8", errors="replace")
                text = text.replace("\x00", "")   # \x00 으로 시작하는 장비 출력이 화면 제어 메시지로 오인되지 않게
                rec.write(text)
                ws.state.shown = time.time()
                await ws.send_text(text)
            await writer.drain()

    async def web_to_dev():
        while True:
            m = json.loads(await ws_typed(ws))
            if m.get("type") == "data":
                # Enter 는 CR 하나만 보냄. RFC 식 CR NUL 을 보내면 PNET/EVE(QEMU) 콘솔이 NUL 을 ^@ 로 되울림
                writer.write(m.get("data", "").encode("utf-8").replace(b"\xff", b"\xff\xff"))
                await writer.drain()

    tasks = [asyncio.create_task(dev_to_web()), asyncio.create_task(web_to_dev())]
    try:
        await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    finally:
        for x in tasks:
            x.cancel()
        writer.close()
        await asyncio.gather(*tasks, return_exceptions=True)     # 창을 닫은 것은 오류가 아니므로 서버 기록에 남기지 않음


# ---------------------------------------------------------------- 웹 원격 콘솔
@app.websocket("/ws/console/{tid}/{nid}")
async def console(ws: WebSocket, tid: str, nid: str):
    await ws.accept()
    user, role = ws_user(ws)

    async def ctl(**m):
        await ws.send_text("\x00" + json.dumps(m, ensure_ascii=False))

    if not user or ROLE_N.get(role, 0) < ROLE_N["operator"]:
        await ctl(type="error", message="로그인이 필요하거나 콘솔 권한이 없습니다.")
        await ws.close()
        return
    F.CTX_USER.set(user)
    try:
        n = node_of(tid, nid)
        host, port = n["mgmt"]["host"], int(n["mgmt"].get("port") or 22)
    except Exception:
        await ctl(type="error", message="장비를 찾을 수 없습니다.")
        await ws.close()
        return
    if not F.monitored(tid):
        await ctl(type="error", message=F.why_not(tid))
        await ws.close()
        return
    guard = asyncio.create_task(ws_guard(ws, user, "operator", tid))
    try:
        await _console_run(ws, ctl, user, tid, nid, n, host, port)
    finally:
        guard.cancel()


async def _console_run(ws: WebSocket, ctl, user: str, tid: str, nid: str, n: dict, host: str, port: int) -> None:
    try:
        first = json.loads(await asyncio.wait_for(ws.receive_text(), timeout=30))
    except Exception:
        await ws.close()
        return
    if n["mgmt"].get("proto") == "telnet":
        if not port:
            await ctl(type="error", message="콘솔 포트가 없습니다. PNETLab에서 노드를 먼저 시작하세요.")
            await ws.close()
            return
        rec = inside(DATA / "sessions", f"{datetime.now():%Y%m%d-%H%M%S}-{safe_id(nid)}-{re.sub(r'[^A-Za-z0-9_.-]', '_', str(user))}.log").open("a", encoding="utf-8")
        log = Path(rec.name).name
        audit(user, "콘솔 접속 (telnet)", n["name"], True, host=f"{host}:{port}", node=nid, log=log)
        t0 = time.time()
        try:
            await telnet_bridge(ws, host, port, rec, ctl)
        except Exception as e:
            try:
                await ctl(type="error", message=f"텔넷 접속 실패: {e}")
            except Exception:
                pass
        finally:
            rec.close()
            seal_log(Path(rec.name))
            audit(user, "콘솔 종료", n["name"], True, seconds=int(time.time() - t0), node=nid, log=log)
            try:
                await ws.close()
            except Exception:
                pass
        return
    cred = stored_cred(tid, nid)
    username = first.get("username") or cred.get("username") or ""
    password = first.get("password") or cred.get("password") or None
    cols, rows = max(10, min(500, int(first.get("cols") or 120))), max(5, min(200, int(first.get("rows") or 32)))
    if not username:
        await ctl(type="error", message="사용자 이름이 없습니다. 입력하거나 [현장 도구 → 접속 계정]에 등록하세요.")
        await ws.close()
        return
    started = time.time()
    try:
        conn = await ssh_connect(host, port, username, password, cred, tid=tid, legacy=bool(n["mgmt"].get("legacy")), accept=str(first.get("accept") or "")[:100], batch=False)
    except Exception as e:
        d = e.detail if isinstance(e, HTTPException) else F.why(e)
        if isinstance(d, dict) and d.get("kind") == "new":      # 처음 보는 장비: 화면에서 지문을 확인받은 뒤 다시 접속
            await ctl(type="hostkey", fp=d["fp"], host=f"{host}:{port}")
            await ws.close()
            return
        msg = d.get("msg") if isinstance(d, dict) else str(d)
        audit(user, "콘솔 접속", n["name"], False, error=msg[:200])
        await ctl(type="error", message=f"SSH 접속 실패: {msg}")
        await ws.close()
        return
    rec = inside(DATA / "sessions", f"{datetime.now():%Y%m%d-%H%M%S}-{safe_id(nid)}-{re.sub(r'[^A-Za-z0-9_.-]', '_', str(user))}.log").open("a", encoding="utf-8")
    log = Path(rec.name).name
    audit(user, "콘솔 접속", n["name"], True, host=f"{host}:{port}", as_user=username, node=nid, log=log)
    try:
        proc = await conn.create_process(term_type="xterm-256color", term_size=(cols, rows), encoding="utf-8", errors="replace")
        await ctl(type="ready")

        async def dev_to_web():
            while True:
                data = await proc.stdout.read(4096)
                if not data:
                    break
                data = data.replace("\x00", "")
                rec.write(data)
                ws.state.shown = time.time()
                await ws.send_text(data)

        async def web_to_dev():
            while True:
                m = json.loads(await ws_typed(ws))
                if m.get("type") == "data":
                    proc.stdin.write(m.get("data", ""))
                elif m.get("type") == "resize":
                    proc.change_terminal_size(max(10, min(500, int(m["cols"]))), max(5, min(200, int(m["rows"]))))

        tasks = [asyncio.create_task(dev_to_web()), asyncio.create_task(web_to_dev())]
        done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for p in pending:
            p.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
    except WebSocketDisconnect:
        pass
    except Exception as e:
        try:
            await ctl(type="error", message=str(e))
        except Exception:
            pass
    finally:
        rec.close()
        seal_log(Path(rec.name))
        conn.close()
        audit(user, "콘솔 종료", n["name"], True, seconds=int(time.time() - started), node=nid, log=log)
        try:
            await ws.close()
        except Exception:
            pass


# ---------------------------------------------------------------- 화면
@app.exception_handler(HTTPException)
async def http_err(_, e: HTTPException):
    return JSONResponse({"detail": e.detail}, status_code=e.status_code)


app.add_middleware(Guard)   # 마지막에 추가한 미들웨어가 가장 바깥

app.include_router(F.router)
import ext  # noqa: E402  업무 기능 (캘린더 · 변경 관리 · 점검 · IPAM · 탐색 · 일괄 명령 · 트래픽 · 장애 보고서)
app.include_router(ext.router)
import rack  # noqa: E402  랙 설계 저장소
app.include_router(rack.router)
import agent  # noqa: E402,F401  AgenticOps: 읽기 전용 명령 실행기 · 점검 엔진 · AI 에이전트 (라우터는 agent.py 가 등록)
import brain  # noqa: E402,F401  자체 AI 엔진: 로그 패턴 · 장애 사례 · 징후 학습 · 플레이북 (CPU 만, 외부 전송 없음)
import snmp  # noqa: E402,F401  SNMP v2c 수집기 (읽기 전용)
import prom  # noqa: E402,F401  Prometheus 형식 내보내기 (읽기 전용 토큰, 기본은 꺼짐)
import trainer  # noqa: E402,F401  장애 시나리오 학습 · 재생 평가 · 랩 장애 주입 (라우터는 trainer.py 가 등록)
import assist  # noqa: E402,F401  사내 AI: 사내 기록 검색 + 사내 모델 서버로 질문 답변 (기본은 꺼짐, 라우터는 assist.py 가 등록)
import chats  # noqa: E402  사내 AI 대화 보관 (자기 것만 볼 수 있음)
app.include_router(chats.router)
import field  # noqa: E402  현장 도구: 작업 전후 비교 · 포트 찾기 · 현장 진단
app.include_router(field.router)
import jobs  # noqa: E402  오래 걸리는 작업의 진행 상황
app.include_router(jobs.router)
import checkup  # noqa: E402  정기점검
app.include_router(checkup.router)
import parts  # noqa: E402  장비 정보 자동 수집 (시리얼 · 부품)
app.include_router(parts.router)
import provision  # noqa: E402  신규 장비 초기 설정 만들기
app.include_router(provision.router)
import visits  # noqa: E402  방문 기록
app.include_router(visits.router)
import serialcon  # noqa: E402  시리얼 콘솔 (콘솔 케이블)
app.include_router(serialcon.router)
app.include_router(vault.routes(sys.modules[__name__]))
import guard  # noqa: E402  보안 점검 · 관제 멈춤 감시
app.include_router(guard.router)
import fileserv  # noqa: E402  장비 파일 서버 (TFTP · SCP, 필요할 때만)
app.include_router(fileserv.router)
app.mount("/", StaticFiles(directory=FRONT, html=True), name="front")
