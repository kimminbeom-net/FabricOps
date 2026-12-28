"""FabricOps · 장비 파일 서버 (OS 업그레이드 · 설정 복구용 TFTP 와 SCP/SFTP)

TFTP 는 로그인도 암호화도 없는 방식이라 늘 켜 두면 위험하다. 그래서
- 필요할 때만 켜고, 정한 시간이 지나면 저절로 꺼진다 (기본 30분, 최대 4시간)
- 허용한 장비 주소에서 온 요청만 받는다
- data/files 폴더 안의 파일만 주고받는다. 받는 것(업로드)은 따로 허용해야 하고, 있는 파일을 덮어쓰지 않는다
- SCP 는 켤 때마다 새로 만든 계정을 쓰고, 끄면 그 계정은 사라진다
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import inspect
import ipaddress
import os
import re
import secrets
import struct
import time
from pathlib import Path

import asyncssh
from fastapi import APIRouter, HTTPException, Request

import app as A
import sites as F

router = APIRouter()
DIR = A.DATA / "files"
# 옛 스위치는 ssh-rsa(SHA-1) 서명만 알아들음. asyncssh 2.25 부터 기본에서 빠져서 따로 적음 (2.24 에는 이 옵션이 없고 원래 켜져 있음)
OLD_SIGN = {"server_host_key_algs": ["rsa-sha2-256", "rsa-sha2-512", "ssh-rsa"]} if "server_host_key_algs" in inspect.signature(asyncssh.SSHServerConnectionOptions.prepare).parameters else {}
DIR.mkdir(parents=True, exist_ok=True)
NAME_RX = re.compile(r"^[A-Za-z0-9_\-+][A-Za-z0-9._\-+() ]{0,126}$")
MAX_FILE = int(os.getenv("FILES_MAX_MB", "4096")) * 1024 * 1024
MAX_XFER = 8
ST: dict = {"tftp": None, "scp": None}                  # 켜진 서버 {until, allow, write, port, by, ...}
LOG: list = []                                          # 최근 전송 (화면용)


def fpath(name: str) -> Path:
    n = str(name or "").strip()
    if not NAME_RX.match(n) or ".." in n or n.endswith((".", " ", ".part")) or re.match(r"(?i)^(con|prn|aux|nul|com\d|lpt\d)(\.|$)", n):
        raise HTTPException(400, "파일 이름은 영문 · 숫자 · . _ - 만 쓸 수 있습니다")
    return A.inside(DIR, n)


def note(kind: str, who: str, what: str, ok: bool, size: int = 0, sec: float = 0) -> None:
    LOG.insert(0, {"t": A.now_iso(), "kind": kind, "who": who, "what": what[:160], "ok": ok, "size": size, "sec": round(sec, 1)})
    del LOG[60:]
    A.audit("system", f"{kind.upper()} 전송", f"{who} · {what[:160]}", ok, size=size)


def parse_allow(v, tid: str) -> list:
    """허용 주소. 비우면 지금 토폴로지의 관리 IP 만"""
    out = []
    items = v if isinstance(v, list) else re.split(r"[,\s]+", str(v or "").strip())
    for x in [str(i).strip() for i in items if str(i).strip()][:200]:
        try:
            n = ipaddress.ip_network(x, strict=False)
        except ValueError:
            raise HTTPException(400, f"허용 주소를 확인하세요: {x[:40]}")
        if n.prefixlen < (16 if n.version == 4 else 48):
            raise HTTPException(400, f"허용 범위가 너무 넓습니다 ({x}). /16 보다 좁게 넣으세요")
        out.append(n)
    if not out and tid:
        for n in A.load_topo(tid)["nodes"]:
            if A.managed(n):
                try:
                    out.append(ipaddress.ip_network(n["mgmt"]["host"]))
                except ValueError:
                    pass
    if not out:
        raise HTTPException(400, "허용할 장비 주소를 넣으세요")
    return out


def allowed(st: dict, ip: str) -> bool:
    try:
        a = ipaddress.ip_address(ip.split("%")[0])
        a = getattr(a, "ipv4_mapped", None) or a
    except ValueError:
        return False
    return any(a.version == n.version and a in n for n in st["allow"])


# ================================================================ TFTP (RFC 1350 + 2347 옵션 · 2348 blksize · 2349 timeout/tsize)
def tftp_err(code: int, msg: str) -> bytes:
    return struct.pack("!HH", 5, code) + msg.encode("ascii", "replace") + b"\0"


def parse_rq(d: bytes) -> tuple[int, str, str, dict] | None:
    if len(d) < 4 or len(d) > 600:
        return None
    op = struct.unpack("!H", d[:2])[0]
    if op not in (1, 2):
        return None
    f = d[2:].split(b"\0")
    try:
        s = [x.decode("ascii") for x in f]
    except UnicodeDecodeError:
        return None
    if len(s) < 3 or not s[0]:
        return None
    return op, s[0], s[1].lower(), {s[i].lower(): s[i + 1] for i in range(2, len(s) - 2, 2)}


class Xfer(asyncio.DatagramProtocol):
    """전송 하나 (장비마다 새 포트). 상대 주소 · 포트가 다른 패킷은 무시"""
    def __init__(self):
        self.q: asyncio.Queue = asyncio.Queue(maxsize=64)
        self.peer = None

    def datagram_received(self, data, addr):
        if self.peer and (addr[0], addr[1]) != self.peer:
            return
        try:
            self.q.put_nowait(data)
        except asyncio.QueueFull:
            pass


class Tftp(asyncio.DatagramProtocol):
    def __init__(self, st: dict):
        self.st, self.live, self.shut = st, set(), asyncio.Event()
        st["shut"] = self.shut

    def connection_lost(self, exc):
        self.shut.set()

    def datagram_received(self, d, addr):
        if not allowed(self.st, addr[0]) or time.time() > self.st["until"]:
            if self.st.get("denied", 0) < 200:
                self.st["denied"] = self.st.get("denied", 0) + 1
            return                                     # 대답하지 않음 (서버가 있다는 것도 알려 주지 않음)
        r = parse_rq(d)
        if not r:
            return
        if (addr[0], addr[1]) in self.live:            # 같은 요청의 재전송
            return
        if len(self.live) >= MAX_XFER:
            return                                     # 장비가 몇 초 뒤 다시 보냄. 여기서 답을 보내면 윈도우에서는 상대 포트가 닫혔을 때 듣는 소켓까지 멈춤
        self.live.add((addr[0], addr[1]))
        t = asyncio.create_task(self.serve(r, (addr[0], addr[1])))
        t.add_done_callback(lambda _: self.live.discard((addr[0], addr[1])))

    async def serve(self, r, peer):
        op, name, mode, opt = r
        t0 = time.time()
        pr = Xfer()
        pr.peer = peer
        bind = self.st.get("bind") or "0.0.0.0"
        tr, _ = await asyncio.get_running_loop().create_datagram_endpoint(lambda: pr, local_addr=(bind, 0))
        base = name.replace("\\", "/").rsplit("/", 1)[-1]     # 'flash:/a.bin' 처럼 경로가 붙어 와도 파일 이름만 봄. 폴더 밖은 볼 수 없음
        size, ok, why = 0, False, ""
        try:
            try:
                p = fpath(base)
            except HTTPException:
                tr.sendto(tftp_err(2, "bad file name"), peer)
                why = "이름 거절"
                return
            if op == 1:
                if not p.is_file():
                    tr.sendto(tftp_err(1, "file not found"), peer)
                    why = "파일 없음"
                    return
                size = p.stat().st_size
                ok = await self.send(tr, pr, peer, p, size, opt)
            else:
                if not self.st["write"]:
                    tr.sendto(tftp_err(2, "write disabled"), peer)
                    why = "받기 꺼짐"
                    return
                if p.exists():
                    tr.sendto(tftp_err(6, "file exists"), peer)
                    why = "같은 이름이 있음"
                    return
                ok, size = await self.recv(tr, pr, peer, p, opt)
        except Exception as e:
            why = type(e).__name__
        finally:
            tr.close()
            note("tftp", peer[0], f"{'보냄' if op == 1 else '받음'} {base[:100]}{' (' + why + ')' if why else ''}", ok, size, time.time() - t0)

    def opts(self, opt: dict, size: int | None) -> tuple[dict, int, float]:
        ack, blk, tmo = {}, 512, 3.0
        if opt.get("blksize", "").isdigit() and int(opt["blksize"]) >= 8:
            blk = min(int(opt["blksize"]), 8192)
            ack["blksize"] = str(blk)
        if opt.get("timeout", "").isdigit() and 1 <= int(opt["timeout"]) <= 30:
            tmo = float(opt["timeout"])
            ack["timeout"] = opt["timeout"]
        if "tsize" in opt:
            ack["tsize"] = str(size) if size is not None else opt["tsize"]
        return ack, blk, tmo

    @staticmethod
    def oack(a: dict) -> bytes:
        return struct.pack("!H", 6) + b"".join(k.encode() + b"\0" + v.encode() + b"\0" for k, v in a.items())

    async def ask(self, tr, pr, peer, pkt: bytes, want, tmo: float):
        """보내고 기다림. 답이 없으면 5번까지 다시 보냄"""
        for _ in range(6):
            tr.sendto(pkt, peer)
            end = time.time() + tmo
            while True:
                left = end - time.time()
                if left <= 0:
                    break
                try:
                    d = await asyncio.wait_for(pr.q.get(), left)
                except (asyncio.TimeoutError, TimeoutError):
                    break
                if len(d) >= 4 and d[:2] == b"\0\x05":
                    raise ConnectionError("상대가 중단")
                r = want(d)
                if r is not None:
                    return r
        raise TimeoutError("응답 없음")

    async def send(self, tr, pr, peer, p: Path, size: int, opt: dict) -> bool:
        ack, blk, tmo = self.opts(opt, size)

        def acked(n):
            return lambda d: True if len(d) >= 4 and d[:2] == b"\0\x04" and struct.unpack("!H", d[2:4])[0] == n else None
        if ack:
            await self.ask(tr, pr, peer, self.oack(ack), acked(0), tmo)
        with p.open("rb") as f:
            n = 0
            while time.time() < self.st["until"]:
                b = f.read(blk)
                n = (n + 1) & 0xFFFF                   # 32MB(512바이트×65535)보다 큰 파일은 번호가 0 부터 다시 돎
                await self.ask(tr, pr, peer, struct.pack("!HH", 3, n) + b, acked(n), tmo)
                self.st["sent"] = self.st.get("sent", 0) + len(b)
                if len(b) < blk:
                    return True
        tr.sendto(tftp_err(0, "server stopped"), peer)
        return False

    async def recv(self, tr, pr, peer, p: Path, opt: dict) -> tuple[bool, int]:
        if opt.get("tsize", "").isdigit() and int(opt["tsize"]) > MAX_FILE:
            tr.sendto(tftp_err(3, "too large"), peer)
            return False, 0
        ack, blk, tmo = self.opts(opt, None)
        tmp, size, n = p.with_name(p.name + ".part"), 0, 0
        pkt = self.oack(ack) if ack else struct.pack("!HH", 4, 0)
        try:
            with tmp.open("wb") as f:
                while True:
                    want = (n + 1) & 0xFFFF
                    d = await self.ask(tr, pr, peer, pkt, lambda d, w=want: d[4:] if d[:2] == b"\0\x03" and struct.unpack("!H", d[2:4])[0] == w else None, tmo)
                    size += len(d)
                    if size > MAX_FILE or time.time() > self.st["until"]:
                        tr.sendto(tftp_err(3, "limit"), peer)
                        return False, size
                    f.write(d)
                    n = want
                    pkt = struct.pack("!HH", 4, n)
                    if len(d) < blk:
                        break
            if p.exists():
                tr.sendto(tftp_err(6, "file exists"), peer)
                return False, size
            tmp.replace(p)
            tr.sendto(pkt, peer)                       # 파일을 다 저장한 뒤에 '받았음'을 알림
            return True, size
        finally:
            tmp.unlink(missing_ok=True)


# ================================================================ SCP / SFTP (asyncssh, 한 번 쓰고 버리는 계정)
def scp_factory(st: dict):
    class S(asyncssh.SSHServer):
        def connection_made(self, conn):
            self.conn, self.ip = conn, (conn.get_extra_info("peername") or ("?",))[0]
            if not allowed(st, self.ip) or time.time() > st["until"]:
                conn.abort()
                return
            st.setdefault("conns", set()).add(conn)

        def connection_lost(self, exc):
            st.get("conns", set()).discard(self.conn)

        def begin_auth(self, u):
            return True

        def password_auth_supported(self):
            return True

        def validate_password(self, u, p):
            st["fails"] = st.get("fails", 0)
            if st["fails"] >= 20:                       # 한 번 켠 동안 20번 틀리면 더 받지 않음
                return False
            good = hmac.compare_digest(u.encode(), st["user"].encode()) & hmac.compare_digest(p.encode(), st["pw"].encode())
            if not good:
                st["fails"] += 1
                note("scp", self.ip, "로그인 실패", False)
            return good
    return S


def sftp_factory(st: dict):
    class Box(asyncssh.SFTPServer):
        """data/files 안의 파일만. 폴더 만들기 · 지우기 · 이름 바꾸기 · 링크는 모두 거절"""
        def __init__(self, chan):
            super().__init__(chan, chroot=str(DIR))
            self.ip = (chan.get_connection().get_extra_info("peername") or ("?",))[0]

        def _p(self, path: bytes) -> Path:
            b = path.decode("utf-8", "replace").replace("\\", "/").rsplit("/", 1)[-1]
            try:
                return fpath(b)
            except HTTPException:
                raise asyncssh.SFTPPermissionDenied("bad file name")

        def map_path(self, path):
            if path.strip(b"/.") == b"":
                return os.fsencode(str(DIR))
            return os.fsencode(str(self._p(path)))

        def open(self, path, pflags, attrs):
            p, w = self._p(path), bool(pflags & (asyncssh.FXF_WRITE | asyncssh.FXF_APPEND | asyncssh.FXF_CREAT))
            if w and (not st["write"] or p.exists()):
                raise asyncssh.SFTPPermissionDenied("write disabled or file exists")
            if not w and not p.is_file():
                raise asyncssh.SFTPNoSuchFile("not found")
            note("scp", self.ip, f"{'받음' if w else '보냄'} {p.name}", True, 0 if w else p.stat().st_size)
            return open(p, "xb" if w else "rb")

        def open56(self, path, desired_access, flags, attrs):
            raise asyncssh.SFTPOpUnsupported("v3 only")

        def write(self, f, offset, data):
            if offset + len(data) > MAX_FILE:
                raise asyncssh.SFTPFailure("too large")
            return super().write(f, offset, data)

        def _no(self, *a, **k):
            raise asyncssh.SFTPPermissionDenied("not allowed")
        remove = mkdir = rmdir = rename = posix_rename = symlink = link = setstat = lsetstat = readlink = _no

        def fsetstat(self, f, attrs):
            return None
    return Box


async def _hostkey():
    p = A.DATA / "scp_hostkey.json"
    A._sensitive_extra.add(p.name)
    d = A.jread(p, {})
    if not d.get("secret"):
        d = {"secret": asyncssh.generate_private_key("ssh-rsa", key_size=2048).export_private_key().decode()}
        A.jwrite(p, d)
    return asyncssh.import_private_key(d["secret"])


async def stop(kind: str, why: str = "") -> None:
    st, ST[kind] = ST[kind], None
    if not st:
        return
    st["until"] = 0                                    # 주고받던 것도 그만둠
    try:
        st["srv"].close()
        for c in list(st.get("conns") or ()):          # 이미 붙어 있던 장비도 끊음
            c.abort()
        await asyncio.wait_for(st["shut"].wait() if kind == "tftp" else st["srv"].wait_closed(), 3)      # 윈도우는 조금 뒤에 닫혀, 기다리지 않고 다시 켜면 포트를 열지 못함
    except Exception:
        pass
    if st.get("timer"):
        st["timer"].cancel()
    A.audit("system" if why else st["by"], f"{kind.upper()} 서버 끔", why or "직접 끔")


async def _timer(kind: str, sec: float):
    await asyncio.sleep(sec)
    st = ST[kind]
    if st:
        st["timer"] = None
        await stop(kind, "시간이 지나 자동으로 끔")


def view(kind: str, creds: bool = False) -> dict | None:
    st = ST[kind]
    if not st:
        return None
    r = {"port": st["port"], "until": int(st["until"] * 1000), "write": st["write"], "allow": [str(n) for n in st["allow"]][:200], "by": st["by"], "denied": st.get("denied", 0)}
    if kind == "scp" and creds:
        r.update(user=st["user"], pw=st["pw"])
    return r


@router.get("/api/files")
async def files_list(req: Request):
    u = A.need(req, "operator")
    fs = [{"name": p.name, "size": p.stat().st_size, "t": int(p.stat().st_mtime * 1000)} for p in sorted(DIR.iterdir()) if p.is_file() and not p.name.endswith(".part") and NAME_RX.match(p.name)]
    return {"files": fs, "dir": str(DIR), "tftp": view("tftp"), "scp": view("scp", ST["scp"] is not None and (ST["scp"]["by"] == u or A.who(req)[1] == "admin")),
            "log": LOG[:40], "ip": F.NET["id"].get("ip", "") or F._my_ip(), "admin": A.who(req)[1] == "admin"}


@router.post("/api/files/serve")
async def files_serve(req: Request):
    """켜기 · 끄기 (관리자)"""
    u = A.need(req, "admin")
    b = await A._body(req)
    kind = str(b.get("kind") or "")
    if kind not in ST:
        raise HTTPException(400, "tftp 또는 scp")
    if not b.get("on"):
        await stop(kind)
        return {"ok": True}
    await stop(kind, "다시 켬") if ST[kind] else None
    mins = max(5, min(240, int(b.get("minutes") or 30)))
    st = {"until": time.time() + mins * 60, "allow": parse_allow(b.get("allow"), str(b.get("tid") or "")), "write": bool(b.get("write")), "by": u, "bind": os.getenv("FILES_BIND", "0.0.0.0")}
    if kind == "tftp":
        port = int(os.getenv("TFTP_PORT", "69"))
        try:
            tr, _ = await asyncio.get_running_loop().create_datagram_endpoint(lambda: Tftp(st), local_addr=(st["bind"], port))
        except OSError as e:
            raise HTTPException(409, f"UDP {port} 포트를 열지 못했습니다. 다른 TFTP 프로그램이 켜져 있는지 확인하세요 ({e.strerror or type(e).__name__})")
        st.update(srv=tr, port=port)
    else:
        st.update(user="fo" + secrets.token_hex(2), pw=secrets.token_urlsafe(12).replace("-", "x").replace("_", "y"))
        key, err = await _hostkey(), None
        for port in [int(x) for x in os.getenv("SCP_PORT", "22,2222").split(",")]:
            try:
                st["srv"] = await asyncssh.create_server(scp_factory(st), st["bind"], port, server_host_keys=[key], **OLD_SIGN, sftp_factory=sftp_factory(st), allow_scp=True, process_factory=None,
                                                         kex_algs="+diffie-hellman-group14-sha1,diffie-hellman-group-exchange-sha1", encryption_algs="+aes128-cbc,aes256-cbc",
                                                         agent_forwarding=False, line_editor=False, login_timeout=30, keepalive_interval=30)
                st["port"] = port
                break
            except OSError as e:
                err = e
        else:
            raise HTTPException(409, f"SCP 포트를 열지 못했습니다 ({err.strerror if err else ''})")
    st["timer"] = asyncio.create_task(_timer(kind, mins * 60))
    ST[kind] = st
    A.audit(u, f"{kind.upper()} 서버 켬", f"{mins}분 · 허용 {len(st['allow'])}곳 · 받기 {'허용' if st['write'] else '안 함'} · 포트 {st['port']}")
    return view(kind, True)


@router.put("/api/files/up/{name}")
async def files_up(name: str, req: Request):
    """파일 올리기 (관리자). 큰 OS 이미지도 받게 조금씩 디스크에 씀"""
    u = A.need(req, "admin")
    p = fpath(name)
    if p.exists():
        raise HTTPException(409, "같은 이름의 파일이 있습니다. 먼저 지우거나 이름을 바꾸세요")
    tmp, size, t0 = p.with_name(f"{p.name}.{secrets.token_hex(3)}.part"), 0, time.time()
    md5, sha = hashlib.md5(usedforsecurity=False), hashlib.sha512()
    try:
        with tmp.open("wb") as f:
            async for c in req.stream():
                size += len(c)
                if size > MAX_FILE:
                    raise HTTPException(413, "파일이 너무 큽니다")
                md5.update(c)
                sha.update(c)
                f.write(c)
        if not size:
            raise HTTPException(400, "빈 파일입니다")
        if p.exists():
            raise HTTPException(409, "같은 이름의 파일이 있습니다")
        tmp.replace(p)
    finally:
        tmp.unlink(missing_ok=True)
    A.audit(u, "장비 파일 올림", p.name, size=size, sec=round(time.time() - t0, 1))
    return {"name": p.name, "size": size, "md5": md5.hexdigest(), "sha512": sha.hexdigest()}


@router.get("/api/files/hash/{name}")
async def files_hash(name: str, req: Request):
    """제조사 홈페이지의 값과 비교할 MD5 · SHA512"""
    u = A.need(req, "operator")
    A.rate(u, "hash", 10)
    p = fpath(name)
    if not p.is_file():
        raise HTTPException(404, "파일이 없습니다")

    def run():
        a, b = hashlib.md5(usedforsecurity=False), hashlib.sha512()
        with p.open("rb") as f:
            while c := f.read(1 << 20):
                a.update(c)
                b.update(c)
        return {"name": p.name, "md5": a.hexdigest(), "sha512": b.hexdigest()}
    return await asyncio.to_thread(run)


@router.delete("/api/files/{name}")
async def files_del(name: str, req: Request):
    u = A.need(req, "admin")
    p = fpath(name)
    if not p.is_file():
        raise HTTPException(404, "파일이 없습니다")
    p.unlink()
    A.audit(u, "장비 파일 삭제", p.name)
    return {"ok": True}
