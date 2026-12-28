"""FabricOps · 현장(고객사) 구분과 접속 안전

노트북 한 대에 고객사 여러 곳을 등록해 두고 쓰는 경우와, 고객사 서버에 설치해 24시간 쓰는 경우를 나눈다.

- 노트북 모드(laptop): 지금 가 있는 고객사 한 곳만 점검하고, 그 고객사 장비에만 접속한다. 망(게이트웨이)이 바뀌면 관제를 멈추고 묻는다.
- 서버 모드(server): 등록된 토폴로지를 모두 24시간 점검한다. (예전과 같은 동작, 기본값)
- SSH 호스트 키는 토폴로지마다 따로 기억하고, 비밀번호를 보내기 '전에' 확인한다.
- 사용자마다 볼 수 있는 토폴로지를 제한할 수 있다.
"""
from __future__ import annotations

import asyncio
import contextvars
import ipaddress
import os
import re
import shutil
import socket
import time

import asyncssh
from fastapi import APIRouter, HTTPException, Request

router = APIRouter()
A = None                                              # app.py 가 bind() 로 넣음 (서로 불러오는 문제를 피하려고)
IS_WIN = os.name == "nt"
CTX_USER: contextvars.ContextVar = contextvars.ContextVar("fo_user", default=None)   # 지금 요청한 사용자. 백그라운드 작업은 None (제한 없음)
CTX_TID: contextvars.ContextVar = contextvars.ContextVar("fo_tid", default=None)     # 이 요청이 다루는 토폴로지 (작업 기록에 남김). 둘 이상을 다루면 ""


def note_tid(tid: str) -> None:
    cur = CTX_TID.get()
    if cur is None:
        CTX_TID.set(tid)
    elif cur != tid:
        CTX_TID.set("")

DEFAULTS = {"mode": "server", "active": "", "net": {}, "ssh_first": "auto", "cred_global": False, "welcomed": False,
            "hb_url": "", "hb_min": 5}
NET = {"id": {}, "t": 0.0, "changed": False}           # 지금 붙어 있는 망의 지문 {gw, mac, ip}


def bind(app_module) -> None:
    global A
    A = app_module


def _file():
    return A.DATA / "field.json"


def cfg() -> dict:
    d = A.jread(_file(), {})
    return {**DEFAULTS, **(d if isinstance(d, dict) else {})}


def save(**kw) -> dict:
    c = cfg()
    c.update(kw)
    A.jwrite(_file(), c)
    return c


def upgrade() -> None:
    """v17 까지는 모든 토폴로지가 계정 하나를 같이 썼음. 그렇게 쓰던 곳은 올린 뒤에도 백업이 멈추지 않게 그대로 두고, 보안 점검에서 바꾸라고 알려 줌"""
    if not _file().exists() and (A.jread(A.CRED_FILE, {}).get("default") or {}).get("username") and len(A.all_topos()) > 1:
        save(cred_global=True)


# ================================================================ 어느 토폴로지를 점검하고 접속할 수 있나
def laptop() -> bool:
    return cfg()["mode"] == "laptop"


def monitored(tid: str) -> bool:
    c = cfg()
    if c["mode"] != "laptop":
        return True
    return bool(tid) and tid == c["active"] and not NET["changed"]


def why_not(tid: str) -> str:
    c = cfg()
    if NET["changed"] and tid == c["active"]:
        return "노트북이 다른 망에 연결돼 관제를 멈췄습니다. 위쪽 현장 표시를 눌러 지금 어느 고객사인지 확인해 주세요."
    return "지금 관제 중인 현장이 아닙니다. 위쪽 현장 표시를 눌러 이 토폴로지의 관제를 시작한 뒤 다시 하세요."


def gate(tid: str) -> None:
    """장비로 나가는 모든 접속 앞에서 부른다. 노트북 모드에서 다른 고객사 장비로 잘못 접속하는 것을 막음"""
    if not monitored(tid):
        raise HTTPException(409, why_not(tid))


# ================================================================ 사용자별 토폴로지 권한
def allowed_topos(u: str | None) -> set | None:
    """None 이면 제한 없음"""
    if u is None or u == A.ADMIN_USER:
        return None
    rec = A.users().get(u)
    if rec is None:
        return set()
    v = rec.get("topos")
    if rec.get("role") == "admin" or not isinstance(v, list):
        return None
    return {str(x) for x in v}


def can_topo(u: str | None, tid: str) -> bool:
    a = allowed_topos(u)
    return a is None or not tid or tid in a


# 일부 토폴로지만 볼 수 있는 계정이 쓸 수 있는 API. 여기 없는 것은 모두 거절 (고객사 구분 없이 자료를 모아 보여 주는 기능을 새로 만들어도 새지 않게)
SCOPED_OK = re.compile(r"^/api/(me|logout|health|site|topologies|status|history|events|syslog|maintenance|tools/ping|backups|x/(cal|chg|note|net|ipr)|changes|compliance|versions|cve|ipam|discover|bulk|"
                       r"incidents|field|serial|jobs|checkup|checkup-opts|parts|parts-find|provision|visits|visits-open|snmp/(status|history|profiles)|agent/(check|inspect|collect|whatif|exec|change|config)|topo/ifcmd|people|oncall|rack/catalog|eve/(?!import|push)|"
                       r"assist/(status|chat|chats|warm|search|feedback|glossary|asks|word|words))(/|$)")


def check_path(path: str) -> None:
    if restricted() and not SCOPED_OK.match(path):
        raise HTTPException(403, "이 계정은 지정된 토폴로지만 볼 수 있어 이 기능을 쓸 수 없습니다")


def mine(items: list, u: str) -> list:
    """제한 계정: 허용된 토폴로지 것과, 토폴로지를 적지 않은 자기 것만"""
    a = allowed_topos(CTX_USER.get())
    if a is None:
        return items
    return [x for x in items if isinstance(x, dict) and (x.get("tid") in a or not x.get("tid") and (x.get("by") or x.get("owner")) == u)]


def restricted() -> bool:
    """지금 요청한 사용자가 일부 토폴로지만 볼 수 있는 계정인지"""
    return allowed_topos(CTX_USER.get()) is not None


def check_topo_access(tid: str) -> None:
    if tid and not can_topo(CTX_USER.get(), tid):
        raise HTTPException(404, "topology not found")   # 있는지 없는지도 알려 주지 않음


def visible(items: list, key: str = "tid") -> list:
    """목록에서 이 사용자가 볼 수 있는 토폴로지 것만. 토폴로지가 적히지 않은 항목은 제한 계정에 보여 주지 않음"""
    a = allowed_topos(CTX_USER.get())
    if a is None:
        return items
    return [x for x in items if isinstance(x, dict) and x.get(key) in a]


# ================================================================ SSH: 비밀번호보다 지문을 먼저 확인
LEGACY = {"kex_algs": "+diffie-hellman-group-exchange-sha1,diffie-hellman-group14-sha1,diffie-hellman-group1-sha1",
          "encryption_algs": "+aes256-cbc,aes192-cbc,aes128-cbc,3des-cbc",
          "mac_algs": "+hmac-sha1,hmac-sha1-96,hmac-md5",
          "server_host_key_algs": "+ssh-rsa,ssh-dss",
          "signature_algs": "+ssh-rsa,ssh-dss"}
# asyncssh 2.25 부터 ssh-rsa(SHA-1) 서명이 기본에서 빠짐. 그 방식만 되는 스위치가 아직 많아 맨 뒤 순위로 남겨 둠. 새 방식이 되는 장비는 새 방식을 씀
COMMON = {"server_host_key_algs": "+ssh-rsa", "signature_algs": "+ssh-rsa"}


class HostKeyError(Exception):
    """호스트 키 때문에 접속하지 않음. 이 오류가 나면 비밀번호는 보내지 않은 상태다"""
    def __init__(self, kind: str, msg: str, fp: str = "", key: str = ""):
        super().__init__(msg)
        self.kind, self.fp, self.key = kind, fp, key


def pin_key(tid: str, host: str, port: int) -> str:
    return f"{tid}|{host}:{port}" if tid else f"{host}:{port}"


def _sharing(host: str, port: int) -> int:
    """같은 주소를 쓰는 토폴로지가 몇 개인지 (고객사끼리 사설 IP 가 겹치는 경우)"""
    n = 0
    for t in A.all_topos():
        if any((x.get("mgmt") or {}).get("host") == host and int((x.get("mgmt") or {}).get("port") or 22) == port for x in t.get("nodes", [])):
            n += 1
    return n


def judge(tid: str, host: str, port: int, fp: str, accept: str = "", batch: bool = True) -> HostKeyError | None:
    """지문을 보고 접속해도 되는지. 처음 보는 장비면 정책(ssh_first)에 따라 기억하거나 묻는다"""
    db, k = A.jread(A.HOSTKEY_FILE, {}), pin_key(tid, host, port)
    rec, old = db.get(k), db.get(f"{host}:{port}")
    if rec is None and tid and old:                    # 예전 버전의 지문(토폴로지 구분 없음)을 이어받음
        if old["fp"] == fp or _sharing(host, port) <= 1:
            rec = old
            if old["fp"] == fp:
                db[k] = old
                A.jwrite(A.HOSTKEY_FILE, db)
    if rec is None:
        if cfg()["ssh_first"] == "ask" and accept != fp:
            return HostKeyError("new", f"{host}:{port} 는 처음 접속하는 장비입니다. 지문 {fp} 가 맞는지 확인해야 합니다"
                                + (" — 콘솔로 한 번 접속해 지문을 확인하세요" if batch else ""), fp, k)
        db[k] = {"fp": fp, "t": A.now_iso()}
        A.jwrite(A.HOSTKEY_FILE, db)
        A.audit("system", "SSH 호스트 키 등록", k, fp=fp, how="확인함" if accept == fp else "처음 접속")
        return None
    if rec["fp"] != fp:
        A.audit("system", "SSH 호스트 키 불일치", k, False, old=rec["fp"], new=fp)
        return HostKeyError("changed", f"{host}:{port} 의 SSH 호스트 키가 처음 접속 때와 다릅니다. 비밀번호를 보내지 않고 끊었습니다. "
                            "장비를 교체했거나 초기화했다면 [현장 도구 → 접속 계정]에서 이 장비의 지문을 지우고 다시 접속하세요. "
                            "그런 적이 없다면 다른 장비에 붙었거나 중간에서 가로채는 것일 수 있습니다.", fp, k)
    return None


def _client(tid: str, host: str, port: int, accept: str, batch: bool, box: dict):
    class Pin(asyncssh.SSHClient):
        def validate_host_public_key(self, h, addr, p, key):   # 인증(비밀번호 전송) 전에 불림
            try:
                box["err"] = judge(tid, host, port, key.get_fingerprint("sha256"), accept, batch)
            except Exception as e:
                box["err"] = HostKeyError("error", f"호스트 키 확인 실패: {type(e).__name__}")
            return box["err"] is None
    return Pin


def why(e: Exception) -> str:
    """접속 오류를 사람이 바로 조치할 수 있는 말로"""
    d = getattr(e, "detail", None)
    if d:
        return str(d.get("msg") if isinstance(d, dict) else d)
    if isinstance(e, asyncssh.PermissionDenied):
        return "로그인하지 못했습니다. 사용자 이름이나 비밀번호가 맞는지 확인하세요"
    if isinstance(e, ConnectionRefusedError):
        return "장비가 접속을 거부했습니다. SSH 가 꺼져 있거나 포트 번호가 다릅니다"
    if isinstance(e, (TimeoutError, asyncio.TimeoutError)):
        return "응답이 없습니다. 장비가 켜져 있는지, 중간에 방화벽이 막는지 확인하세요"
    if isinstance(e, asyncssh.ConnectionLost) or isinstance(e, (ConnectionResetError, BrokenPipeError)):
        return "장비가 접속을 끊었습니다. 동시에 접속한 세션이 너무 많거나 접속 제한(access-class)에 걸렸을 수 있습니다"
    if isinstance(e, socket.gaierror):
        return "장비 이름을 IP 로 바꾸지 못했습니다. 관리 주소를 확인하세요"
    if isinstance(e, OSError):
        return f"장비까지 가는 길이 없습니다. 관리 IP 와 이 PC 의 네트워크를 확인하세요 ({str(e)[:80]})"
    return f"{type(e).__name__}: {str(e)[:200]}"


async def ssh_connect(host, port, username, password, cred, tid: str = "", legacy: bool = False, accept: str = "", batch: bool = True):
    if tid:
        gate(tid)
    port, box = int(port), {"err": None}
    kw = {"client_keys": [cred["key_file"]] if cred.get("key_file") else None, "agent_path": None, "config": None, "x509_trusted_certs": None}
    kw.update(LEGACY if legacy else COMMON)
    if A.SSH_KNOWN_HOSTS:
        kw["known_hosts"] = A.SSH_KNOWN_HOSTS
    else:
        kw["known_hosts"] = ([], [], [])               # 믿는 키가 없다고 하면 아래 validate_host_public_key 로 물어봄
        kw["client_factory"] = _client(tid, host, port, accept, batch, box)
    try:
        return await asyncio.wait_for(asyncssh.connect(host, port=port, username=username, password=password, **kw), timeout=15)
    except asyncssh.HostKeyNotVerifiable as e:
        err = box["err"] or HostKeyError("unknown", f"호스트 키를 확인하지 못했습니다: {e}")
        raise HTTPException(409, {"kind": err.kind, "msg": str(err), "fp": err.fp} if not batch else str(err))
    except asyncssh.KeyExchangeFailed as e:
        if legacy:
            raise HTTPException(502, f"SSH 방식이 맞지 않습니다: {str(e)[:160]}")
        raise HTTPException(409, "이 장비는 오래된 SSH 방식만 지원합니다. 장비 편집에서 [구형 SSH 허용]을 켠 뒤 다시 접속하세요. "
                                 "암호화가 약하므로 관리망 안에서만 쓰고, 가능하면 장비 OS 를 올리는 것이 좋습니다.")
    except asyncssh.PermissionDenied:
        raise HTTPException(401 if not batch else 502, "로그인 실패: 사용자 이름이나 비밀번호가 맞지 않습니다")
    except (asyncio.TimeoutError, TimeoutError):
        raise HTTPException(504, f"{host}:{port} 응답 없음 (15초)")


# ================================================================ 지금 붙어 있는 망의 지문 (게이트웨이 IP · MAC)
async def _run(cmd: list[str], timeout: float = 6) -> str:
    kw = {"creationflags": 0x08000000} if IS_WIN else {}    # 윈도우에서 검은 창이 깜박이지 않게
    try:
        p = await asyncio.create_subprocess_exec(*cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL, **kw)
    except (OSError, ValueError):
        return ""
    try:
        out, _ = await asyncio.wait_for(p.communicate(), timeout)
    except asyncio.TimeoutError:
        try:
            p.kill()
        except ProcessLookupError:
            pass
        return ""
    for enc in ("utf-8", "cp949"):
        try:
            return out.decode(enc)
        except UnicodeDecodeError:
            continue
    return out.decode("latin-1")


def _my_ip() -> str:
    """인터넷 쪽으로 나갈 때 쓰는 내 IP (패킷은 보내지 않음)"""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("192.0.2.1", 9))                    # 문서용 주소(RFC 5737). UDP connect 는 경로만 고르고 아무것도 보내지 않음
        ip = s.getsockname()[0]
        return "" if ip.startswith(("0.", "127.", "169.254.")) else ip
    except OSError:
        return ""
    finally:
        s.close()


def parse_gateway(txt: str) -> list[tuple[int, str, str]]:
    """기본 경로 목록 [(메트릭, 게이트웨이, 내 IP)]. 윈도우 route print 와 리눅스 ip route 출력을 모두 읽음"""
    out = []
    for l in txt.splitlines():
        m = re.match(r"^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+(?:\.\d+){3})\s+(\d+(?:\.\d+){3})\s+(\d+)\s*$", l)
        if m:
            out.append((int(m[3]), m[1], m[2]))
            continue
        m = re.match(r"^default via (\d+(?:\.\d+){3})\b(.*)$", l.strip())
        if m:
            mt, src = re.search(r"\bmetric (\d+)", m[2]), re.search(r"\bsrc (\S+)", m[2])
            out.append((int(mt[1]) if mt else 0, m[1], src[1] if src else ""))
    return sorted(out)


def parse_mac(txt: str, ip: str) -> str:
    for l in txt.splitlines():
        if re.search(rf"(?<![\d.]){re.escape(ip)}(?![\d.])", l):
            m = re.search(r"\b([0-9A-Fa-f]{2}(?:[:-][0-9A-Fa-f]{2}){5})\b", l)
            if m and not re.fullmatch(r"(00[:-]){5}00|(ff[:-]){5}ff", m[1], re.I):
                return m[1].lower().replace("-", ":")
    return ""


async def net_now() -> dict:
    """{ip, gw, mac}. 게이트웨이가 없으면 gw 가 빈 값"""
    ip = _my_ip()
    if IS_WIN:
        gws = parse_gateway(await _run(["route", "print", "-4", "0.0.0.0"]))
    else:
        gws = parse_gateway(await _run(["ip", "-4", "route", "show", "default"]) if shutil.which("ip") else "")
    gw = next((g for g in gws if ip and g[2] == ip), gws[0] if gws else (0, "", ""))[1]
    mac = ""
    if gw:
        arp = ["arp", "-a", gw] if IS_WIN else ["ip", "neigh", "show", gw]
        mac = parse_mac(await _run(arp), gw)
        if not mac and A.PING:                          # ARP 표에 없으면 한 번 불러 본 뒤 다시 봄
            await A.icmp_check(gw)
            mac = parse_mac(await _run(arp), gw)
    return {"ip": ip, "gw": gw, "mac": mac}


def same_net(a: dict, b: dict) -> bool | None:
    """같은 망인지. 판단할 정보가 모자라면 None (함부로 멈추지 않음)"""
    if a.get("mac") and b.get("mac"):
        return a["mac"] == b["mac"]
    if a.get("gw") and b.get("gw") and a["gw"] != b["gw"]:
        return False
    return None


async def watch_net() -> dict:
    """10초마다 지금 망을 확인. 노트북 모드에서 관제를 시작한 망과 달라지면 멈춤"""
    n = await net_now()
    NET.update(id=n, t=time.time())
    c = cfg()
    if c["mode"] != "laptop" or not c["active"]:
        NET["changed"] = False
        return n
    if not c["net"].get("mac") and not c["net"].get("gw"):
        if n["gw"]:                                    # 게이트웨이 없이 시작했다가 나중에 연결됨 → 그때의 망을 기준으로
            save(net=n)
        return n
    s = same_net(c["net"], n)
    if s is False and not NET["changed"]:
        NET["changed"] = True
        t = A.jread(A.topo_path(c["active"]), {})
        await A.emit(c["active"], t.get("name", c["active"]), "", "warn",
                     f"노트북이 연결된 망이 바뀌어 관제를 멈췄습니다 (게이트웨이 {c['net'].get('gw') or '-'} → {n['gw'] or '-'}). 지금 어느 고객사인지 골라 주세요", "현장", key="net")
        await A.broadcast({"type": "site", **state()})
    elif s is True and NET["changed"]:                  # 원래 망으로 돌아옴
        NET["changed"] = False
        t = A.jread(A.topo_path(c["active"]), {})
        await A.emit(c["active"], t.get("name", c["active"]), "", "ok", "원래 망으로 돌아와 관제를 다시 시작합니다", "현장", key="net")
        await A.broadcast({"type": "site", **state()})
    return n


# ================================================================ 함께 끊긴 장비의 원인
def causes(t: dict, down: set, impacted, reach_root) -> dict:
    """down 중에서 다른 장비 때문에 끊긴 것 → 원인 장비 id. impacted(t, {d}) 는 d 가 죽으면 고립되는 장비"""
    out: dict = {}
    if len(down) < 2:
        return out
    root = reach_root(t)
    if root in down:
        # 기준 장비(코어)가 죽으면 그 뒤가 모두 안 보인다. 기준 장비에서 끊긴 장비를 따라 이어지는 것은 기준 장비 탓으로 본다
        adj: dict = {}
        for l in t["links"]:
            adj.setdefault(l["a"], set()).add(l["b"])
            adj.setdefault(l["b"], set()).add(l["a"])
        ids = {n["id"] for n in t["nodes"] if A.managed(n)}
        seen, q = {root}, [root]
        while q:
            for v in adj.get(q.pop(), ()):
                if v in seen or (v in ids and v not in down):
                    continue                            # 살아 있는 장비에서 멈춤 (그 너머는 다른 원인)
                seen.add(v)
                q.append(v)
        for d in down & seen - {root}:
            out[d] = root
        return out
    solo = {d: impacted(t, {d}) for d in down}
    for n in down:
        c = [d for d in sorted(down) if d != n and n in solo[d]]
        if c:
            out[n] = max(c, key=lambda d: len(solo[d]))   # 가장 위쪽 장비를 원인으로
    rest = [n for n in sorted(down) if n not in out]
    if len(rest) > 1:                                  # 이중화한 두 대가 같이 죽은 경우: 혼자서는 고립시키지 못하지만 둘이 합쳐 고립
        for n in rest:
            others = set(rest) - {n}
            if n in impacted(t, others):
                near = [d for d in sorted(others) if n not in impacted(t, others - {d})]
                pick = near or sorted(others)
                out[n] = pick[0]
        loop = [n for n in rest if n in out and out.get(out[n]) == n]
        for n in loop[1:]:
            out.pop(n, None)
    return out


# ================================================================ API
def state() -> dict:
    c = cfg()
    return {"mode": c["mode"], "active": c["active"], "changed": NET["changed"], "net": NET["id"], "base": c["net"],
            "ssh_first": c["ssh_first"], "cred_global": c["cred_global"], "welcomed": c["welcomed"], "offline": (A.STATE.get(c["active"]) or {}).get("error") == "local_down"}


@router.get("/api/site")
async def api_site(req: Request):
    A.need(req)
    s = state()
    if restricted():
        s = {k: s[k] for k in ("mode", "active", "changed", "offline")}
        if not can_topo(CTX_USER.get(), s["active"]):
            s["active"] = ""
    return s


@router.put("/api/site")
async def api_site_put(req: Request):
    """현장 바꾸기 (운영자 이상) · 사용 방식 바꾸기 (관리자)"""
    b = await A._body(req)
    adm = set(b) & {"mode", "ssh_first", "cred_global", "welcomed"}
    u = A.need(req, "admin" if adm else "operator")
    kw: dict = {}
    if "mode" in b:
        if b["mode"] not in ("server", "laptop"):
            raise HTTPException(400, "사용 방식은 laptop 또는 server 입니다")
        kw["mode"] = b["mode"]
    if "ssh_first" in b:
        if b["ssh_first"] not in ("auto", "ask"):
            raise HTTPException(400, "처음 보는 장비 설정을 확인하세요")
        kw["ssh_first"] = b["ssh_first"]
    if "cred_global" in b:
        kw["cred_global"] = bool(b["cred_global"])
    if "welcomed" in b:
        kw["welcomed"] = bool(b["welcomed"])
    if "active" in b:
        tid = str(b["active"] or "")
        if tid:
            A.load_topo(tid)
        n = await net_now()
        NET.update(id=n, t=time.time(), changed=False)
        kw.update(active=tid, net=n)
        for k in [k for k in A.FAILS if k[0] != tid]:
            A.FAILS.pop(k, None)
        for k in [k for k in A.STATE if k != tid]:       # 떠난 현장의 마지막 상태를 '지금 상태'처럼 보여 주지 않음
            A.STATE.pop(k, None)
    if kw.get("mode") == "server":
        NET["changed"] = False
    save(**kw)
    A.audit(u, "현장 설정", " · ".join(f"{k}={v}" for k, v in kw.items() if k != "net"), gw=(kw.get("net") or {}).get("gw", ""))
    s = state()
    await A.broadcast({"type": "site", **s})
    return s


# ---------------------------------------------------------------- 접속 계정 (토폴로지마다 따로, 암호화 저장)
def _cred_doc() -> dict:
    c = A.jread(A.CRED_FILE, {})
    return c if isinstance(c, dict) else {}


def cred_for(tid: str, nid: str) -> dict:
    c = _cred_doc()
    t = (c.get("topologies") or {}).get(tid) or {}
    r = (t.get("nodes") or {}).get(nid) or t.get("default")
    if r:
        return r
    # 모든 고객사가 같이 쓰는 계정은 다른 고객사 장비로 비밀번호가 나갈 수 있어, 토폴로지가 하나뿐이거나 관리자가 허용했을 때만 씀
    if c.get("default") and (cfg()["cred_global"] or len(A.all_topos()) <= 1):
        return c["default"]
    return {}


@router.get("/api/creds/{tid}")
async def creds_get(tid: str, req: Request):
    A.need(req, "admin")
    t = A.load_topo(tid)
    c = _cred_doc()
    tc = (c.get("topologies") or {}).get(tid) or {}
    pins = A.jread(A.HOSTKEY_FILE, {})

    def show(r):
        return {"username": r.get("username", ""), "password": bool(r.get("password")), "enable": bool(r.get("enable")), "key_file": bool(r.get("key_file"))} if r else None
    rows = []
    for n in t["nodes"]:
        if not A.managed(n):
            continue
        m = n["mgmt"]
        p = pins.get(pin_key(tid, m["host"], int(m.get("port") or 22))) or pins.get(f"{m['host']}:{int(m.get('port') or 22)}")
        rows.append({"id": n["id"], "name": n["name"], "host": m["host"], "port": int(m.get("port") or 22), "proto": m.get("proto") or "ssh",
                     "legacy": bool(m.get("legacy")), "cred": show((tc.get("nodes") or {}).get(n["id"])), "fp": (p or {}).get("fp", ""), "fp_t": (p or {}).get("t", "")})
    glob = c.get("default")
    return {"default": show(tc.get("default")), "nodes": rows, "global": show(glob), "global_used": bool(glob) and (cfg()["cred_global"] or len(A.all_topos()) <= 1)}


@router.put("/api/creds/{tid}")
async def creds_put(tid: str, req: Request):
    u = A.need(req, "admin")
    t = A.load_topo(tid)
    b = await A._body(req)
    nid = str(b.get("node") or "")
    if nid and not any(n["id"] == nid for n in t["nodes"]):
        raise HTTPException(404, "장비가 없습니다")
    c = _cred_doc()
    tc = c.setdefault("topologies", {}).setdefault(tid, {})
    cur = (tc.setdefault("nodes", {}).get(nid) if nid else tc.get("default")) or {}
    un = str(b.get("username") or "").strip()
    if not un:
        raise HTTPException(400, "사용자 이름을 넣으세요")
    if len(un) > 64 or re.search(r"[\x00-\x1f]", un):
        raise HTTPException(400, "사용자 이름을 확인하세요")
    rec = {k: v for k, v in cur.items() if k == "key_file"}
    rec["username"] = un
    for k in ("password", "enable"):                    # 비워 두면 전에 저장한 값을 그대로 둠
        v = str(b.get(k) or "")
        if len(v) > 256 or re.search(r"[\x00\r\n]", v):
            raise HTTPException(400, "비밀번호에 쓸 수 없는 글자가 있습니다")
        if v:
            rec[k] = v
        elif cur.get(k) and not b.get(f"clear_{k}"):
            rec[k] = cur[k]
    if nid:
        tc["nodes"][nid] = rec
    else:
        tc["default"] = rec
    A.jwrite(A.CRED_FILE, c)
    A.audit(u, "접속 계정 저장", f"{t.get('name', tid)} · {next((n['name'] for n in t['nodes'] if n['id'] == nid), '전체 공통')}", as_user=un)
    return {"ok": True}


@router.delete("/api/creds/{tid}")
async def creds_del(tid: str, req: Request, node: str = ""):
    u = A.need(req, "admin")
    t = A.load_topo(tid)
    c = _cred_doc()
    tc = (c.get("topologies") or {}).get(tid) or {}
    if node:
        (tc.get("nodes") or {}).pop(node, None)
    else:
        tc.pop("default", None)
    A.jwrite(A.CRED_FILE, c)
    A.audit(u, "접속 계정 삭제", f"{t.get('name', tid)} · {node or '전체 공통'}")
    return {"ok": True}


@router.delete("/api/creds/{tid}/hostkey/{nid}")
async def hostkey_del(tid: str, nid: str, req: Request):
    u = A.need(req, "admin")
    n = A.node_of(tid, nid)
    h, p = n["mgmt"]["host"], int(n["mgmt"].get("port") or 22)
    db = A.jread(A.HOSTKEY_FILE, {})
    old = db.pop(pin_key(tid, h, p), None) or db.pop(f"{h}:{p}", None)
    if _sharing(h, p) <= 1:
        db.pop(f"{h}:{p}", None)
    A.jwrite(A.HOSTKEY_FILE, db)
    A.audit(u, "SSH 호스트 키 초기화", n["name"], fp=(old or {}).get("fp", ""))
    return {"ok": True}


@router.post("/api/creds/{tid}/test/{nid}")
async def cred_test(tid: str, nid: str, req: Request):
    """저장한 계정으로 한 번 접속해 보고 끊음. 처음 보는 장비면 지문을 돌려주고, 사람이 확인한 지문(accept)일 때만 저장"""
    u = A.need(req, "admin")
    A.rate(u, "credtest", 240)
    n = A.node_of(tid, nid)
    if not A.managed(n):
        raise HTTPException(400, "접속 주소가 없는 장비입니다")
    m, b = n["mgmt"], await A._body(req)
    gate(tid)
    if m.get("proto") == "telnet":
        return {"ok": None, "msg": "텔넷 장비는 콘솔을 열어 확인하세요"}
    c = A.stored_cred(tid, nid)
    if not c.get("username"):
        return {"ok": False, "msg": "저장한 계정이 없습니다"}
    try:
        conn = await ssh_connect(m["host"], m.get("port") or 22, c["username"], c.get("password"), c, tid=tid, legacy=bool(m.get("legacy")), accept=str(b.get("accept") or "")[:100], batch=False)
        conn.close()
        r = {"ok": True, "msg": "접속됨"}
    except HTTPException as e:
        d = e.detail
        r = {"ok": False, "msg": d["msg"], "kind": d["kind"], "fp": d["fp"]} if isinstance(d, dict) else {"ok": False, "msg": str(d)}
    except (OSError, asyncssh.Error) as e:
        r = {"ok": False, "msg": why(e)}
    A.audit(u, "접속 시험", n["name"], bool(r["ok"]))
    return r
