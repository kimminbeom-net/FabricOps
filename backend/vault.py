"""FabricOps · 전체 백업과 복원 (암호화 파일 하나)

- 백업: data 폴더의 설정 · 토폴로지 · 계정 · 설정 백업 · 기록을 묶어 암호로 잠근다 (scrypt + AES-256-GCM).
  노트북의 암호 키(master.key)는 윈도우에서 그 PC 계정에 묶여 있어 폴더째 복사하면 열리지 않는다. 그래서 풀린 키를 잠긴 묶음 안에 같이 넣는다.
- 복원: 암호와 내용을 끝까지 검사한 뒤 옆에 풀어 두고, 다음에 켤 때 바꿔 넣는다. 지금 자료는 data/before-restore-… 로 남긴다.
암호를 잃어버리면 되살릴 방법이 없다.
"""
from __future__ import annotations

import asyncio
import hashlib
import io
import json
import os
import re
import secrets
import shutil
import sqlite3
import struct
import tarfile
import time
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

MAGIC = b"FABRICOPS-BACKUP-1\n"
CHUNK = 1 << 20
SCRYPT = {"n": 2 ** 16, "r": 8, "p": 1}
PENDING, READY = ".restore", "READY"
SKIP_TOP = {"tls", ".restore", ".vault", "files", "secret.txt", "field-local.json", "server.log", "server.old.log"}      # 이 PC 전용 · 다시 만들 수 있는 것 · 따로 옮길 큰 파일
SKIP_RX = re.compile(r"(\.tmp|\.part|-wal|-shm|-journal)$")
MAX_TOTAL = int(os.getenv("RESTORE_MAX_MB", "8192")) * 1024 * 1024
MAX_FILES = 200_000


class VaultError(Exception):
    pass


def derive(pw: str, salt: bytes) -> bytes:
    return hashlib.scrypt(pw.encode("utf-8"), salt=salt, dklen=32, maxmem=256 * 1024 * 1024, **SCRYPT)


class Seal(io.RawIOBase):
    """1MB 씩 나눠 잠그는 쓰기. 조각마다 순번과 '마지막' 표시를 인증해 잘림 · 순서 바꿈을 알아챔"""
    def __init__(self, out, key: bytes, head: bytes):
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        self.out, self.g, self.head, self.buf, self.i = out, AESGCM(key), head, bytearray(), 0

    def writable(self):
        return True

    def write(self, b):
        self.buf += b
        while len(self.buf) > CHUNK:
            self._put(bytes(self.buf[:CHUNK]), False)
            del self.buf[:CHUNK]
        return len(b)

    def _put(self, d: bytes, last: bool):
        c = self.g.encrypt(struct.pack("!IQ", 0, self.i), d, self.head + struct.pack("!Q?", self.i, last))
        self.out.write(struct.pack("!I?", len(c), last) + c)
        self.i += 1

    def finish(self):
        self._put(bytes(self.buf), True)
        self.buf.clear()


class Open(io.RawIOBase):
    def __init__(self, f, key: bytes, head: bytes):
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        self.f, self.g, self.head, self.i, self.buf, self.end = f, AESGCM(key), head, 0, b"", False

    def readable(self):
        return True

    def readinto(self, b):
        while not self.buf and not self.end:
            h = self.f.read(5)
            if len(h) < 5:
                raise VaultError("백업 파일이 중간에 잘렸습니다")
            n, last = struct.unpack("!I?", h)
            if n > CHUNK + 64:
                raise VaultError("백업 파일이 손상됐습니다")
            try:
                self.buf = self.g.decrypt(struct.pack("!IQ", 0, self.i), self.f.read(n), self.head + struct.pack("!Q?", self.i, last))
            except Exception:
                raise VaultError("암호가 틀렸거나 파일이 손상됐습니다" if self.i == 0 else "백업 파일이 손상됐습니다")
            self.i += 1
            if last:
                self.end = True
                if self.f.read(1):
                    raise VaultError("백업 파일 뒤에 다른 내용이 붙어 있습니다")
        n = min(len(b), len(self.buf))
        b[:n], self.buf = self.buf[:n], self.buf[n:]
        return n


def pack(data: Path, out: Path, pw: str, raw_key: bytes, ver: str, with_library: bool = False) -> dict:
    """data 폴더 → 잠긴 파일. raw_key 는 풀린 master.key"""
    salt = secrets.token_bytes(16)
    head = json.dumps({"salt": salt.hex(), **SCRYPT}, separators=(",", ":")).encode()
    n = 0
    tmpdb = out.with_suffix(".db")
    with out.open("wb") as f:
        f.write(MAGIC + struct.pack("!H", len(head)) + head)
        s = Seal(f, derive(pw, salt), head)
        with tarfile.open(fileobj=s, mode="w|", format=tarfile.PAX_FORMAT) as t:
            def add(name: str, b: bytes):
                i = tarfile.TarInfo(name)
                i.size, i.mtime = len(b), int(time.time())
                t.addfile(i, io.BytesIO(b))
            add("MANIFEST.json", json.dumps({"app": "fabricops", "ver": ver, "t": datetime.now().astimezone().isoformat(timespec="seconds"), "library": with_library}).encode())
            add("KEY", raw_key)
            for p in sorted(data.rglob("*")):
                rel = p.relative_to(data)
                if p.is_symlink() or not p.is_file() or rel.parts[0] in SKIP_TOP or rel.parts[0].startswith("before-restore-") or SKIP_RX.search(p.name) or str(rel) == "master.key":
                    continue
                if rel.parts[0] == "assist" and len(rel.parts) > 1 and (rel.parts[1] == "library" or rel.name in ("library.db", "pages.db")) and not with_library:
                    continue
                nm = "data/" + rel.as_posix()
                if p.suffix == ".db":                   # 쓰는 중인 DB 는 SQLite 백업 기능으로 깨끗한 사본을 만듦
                    try:
                        a, b = sqlite3.connect(p), sqlite3.connect(tmpdb)
                        a.backup(b)
                        a.close()
                        b.close()
                        t.add(tmpdb, nm, recursive=False)
                    except sqlite3.Error:
                        continue
                    finally:
                        tmpdb.unlink(missing_ok=True)
                else:
                    try:
                        add(nm, p.read_bytes()) if p.stat().st_size < 50_000_000 else t.add(p, nm, recursive=False)
                    except OSError:
                        continue
                n += 1
        s.finish()
    return {"files": n, "size": out.stat().st_size}


def unpack(src: Path, data: Path, pw: str, wrap_key) -> dict:
    """검사하면서 data/.restore 에 풀어 둠. 끝까지 확인되지 않으면 아무것도 남기지 않음"""
    dst = data / PENDING
    shutil.rmtree(dst, ignore_errors=True)
    dst.mkdir()
    try:
        with src.open("rb") as f:
            if f.read(len(MAGIC)) != MAGIC:
                raise VaultError("FabricOps 백업 파일이 아닙니다")
            (hl,) = struct.unpack("!H", f.read(2))
            head = f.read(hl)
            try:
                h = json.loads(head)
                salt = bytes.fromhex(h["salt"])
                assert {k: h[k] for k in SCRYPT} == SCRYPT and len(salt) == 16      # 파일이 정한 값을 믿으면 메모리를 다 쓰게 만들 수 있음
            except Exception:
                raise VaultError("백업 파일 머리글이 손상됐습니다")
            r, total, files, man, key = Open(f, derive(pw, salt), head), 0, 0, None, None
            try:
                with tarfile.open(fileobj=io.BufferedReader(r, CHUNK), mode="r|") as t:
                    for m in t:
                        if not m.isreg():
                            raise VaultError("백업에 파일이 아닌 항목이 있습니다")
                        total, files = total + m.size, files + 1
                        if total > MAX_TOTAL or files > MAX_FILES:
                            raise VaultError("백업이 너무 큽니다")
                        if m.name in ("MANIFEST.json", "KEY"):
                            b = t.extractfile(m).read(100_000)
                            if m.name == "KEY":
                                key = b
                            else:
                                man = json.loads(b)
                            continue
                        parts = m.name.split("/")
                        if parts[0] != "data" or len(parts) < 2 or any(x in ("", ".", "..") or "\\" in x or ":" in x or x.startswith(".restore") for x in parts[1:]):
                            raise VaultError("백업에 허용되지 않은 경로가 있습니다")
                        q = dst.joinpath(*parts[1:])
                        if not str(q.resolve()).startswith(str(dst.resolve()) + os.sep):
                            raise VaultError("백업에 허용되지 않은 경로가 있습니다")
                        q.parent.mkdir(parents=True, exist_ok=True)
                        with q.open("wb") as o:
                            shutil.copyfileobj(t.extractfile(m), o, CHUNK)
            except (tarfile.TarError, EOFError) as e:
                raise VaultError(f"백업 내용을 읽지 못했습니다 ({type(e).__name__})")
            while r.read(CHUNK):                       # 마지막 조각까지 확인 (잘린 파일을 복원하지 않게)
                pass
        if not man or man.get("app") != "fabricops" or not key or not re.fullmatch(rb"[A-Za-z0-9_\-]{43}=", key):
            raise VaultError("백업에 필요한 정보가 빠져 있습니다")
        (dst / "master.key").write_bytes(wrap_key(key))
        (dst / READY).write_text(json.dumps({"man": man, "files": files - 2}), encoding="utf-8")
        return {"files": files - 2, "from": man}
    except BaseException:
        shutil.rmtree(dst, ignore_errors=True)
        raise


def apply_pending(data: Path) -> str:
    """켜질 때 맨 먼저 부름. 풀어 둔 복원 자료가 있으면 바꿔 넣고, 지금 자료는 옆에 남김"""
    src = data / PENDING
    if not (src / READY).exists():
        if src.exists():
            shutil.rmtree(src, ignore_errors=True)
        return ""
    keep = data / f"before-restore-{datetime.now():%Y%m%d-%H%M%S}"
    keep.mkdir()
    moved, placed = [], []
    try:
        for p in list(data.iterdir()):
            if p.name in (PENDING, "tls", "secret.txt", "files", ".vault", "env.txt", "server.log", "server.old.log") or p.name.startswith("before-restore-"):
                continue
            p.rename(keep / p.name)
            moved.append(p.name)
        (src / READY).unlink()
        for p in list(src.iterdir()):
            if (data / p.name).exists():                # env.txt 처럼 이 PC 것을 그대로 쓰는 것
                continue
            p.rename(data / p.name)
            placed.append(p.name)
        shutil.rmtree(src, ignore_errors=True)
        lib = keep / "assist" / "library"               # 백업에 넣지 않은 문서(PDF)는 원래 것을 이어서 씀
        if lib.exists() and not (data / "assist" / "library").exists():
            (data / "assist").mkdir(exist_ok=True)
            for n in ("library", "library.db", "pages.db"):
                if (keep / "assist" / n).exists():
                    (keep / "assist" / n).rename(data / "assist" / n)
        return keep.name
    except OSError as e:                                # 중간에 실패하면 새로 넣은 것을 빼고 원래대로. 준비한 복원은 버려서 켤 때마다 되풀이하지 않게
        for n in placed:
            (data / n).rename(src / n)
        for n in moved:
            if not (data / n).exists() and (keep / n).exists():
                (keep / n).rename(data / n)
        shutil.rmtree(src, ignore_errors=True)
        try:
            keep.rmdir()
        except OSError:
            pass
        print(f"[!] 복원하지 못해 원래 자료로 켰습니다. 다른 프로그램이 data 폴더의 파일을 열고 있는지 확인하고 다시 복원하세요: {e}")
        return ""


# ================================================================ API (app.py 가 불러온 뒤에만 씀)
def routes(A):
    router = APIRouter()
    TMP = A.DATA / ".vault"
    shutil.rmtree(TMP, ignore_errors=True)              # 지난번에 남은 임시 파일 정리
    LOCK = asyncio.Lock()
    UP = {"by": "", "t": 0.0}

    def raw_key() -> bytes:
        if not A._fernet():
            raise HTTPException(500, "암호화 구성요소가 없어 백업할 수 없습니다")
        return A.RAW_KEY["k"]

    def wrap(k: bytes) -> bytes:
        if A.IS_WIN:
            try:
                return b"DPAPI:" + A._dpapi(k, True).hex().encode()
            except Exception:
                pass
        return k

    def confirm(u: str, b: dict) -> str:
        """백업에는 모든 장비 비밀번호가 들어 있어, 로그인한 화면을 잠시 빌린 사람이 빼 가지 못하게 비밀번호를 다시 확인"""
        A.rate(u, "vault", 6)
        if not A.check_login(u, str(b.get("password") or "")[:256]):
            A.audit(u, "전체 백업 · 복원 (비밀번호 틀림)", "-", False)
            raise HTTPException(403, "로그인 비밀번호가 맞지 않습니다")
        ph = str(b.get("passphrase") or "")
        if len(ph) < 12:
            raise HTTPException(400, "백업 암호는 12자 이상으로 정하세요")
        return ph

    @router.post("/api/vault/export")
    async def export(req: Request):
        u = A.need(req, "admin")
        b = await A._body(req)
        ph = confirm(u, b)
        async with LOCK:
            TMP.mkdir(exist_ok=True)
            out = TMP / f"{secrets.token_hex(8)}.fobak"
            try:
                r = await asyncio.to_thread(pack, A.DATA, out, ph, raw_key(), A.VERSION, bool(b.get("library")))
            except Exception:
                out.unlink(missing_ok=True)
                raise
        A.audit(u, "전체 백업 내려받기", f"파일 {r['files']}개", size=r["size"])
        A.sec_alert(f"{u} 가 전체 백업(장비 계정 포함)을 내려받았습니다")
        return FileResponse(out, media_type="application/octet-stream", filename=f"FabricOps-{datetime.now():%Y%m%d-%H%M}.fobak",
                            headers={"X-Files": str(r["files"])}, background=BackgroundTask(lambda: out.unlink(missing_ok=True)))

    @router.put("/api/vault/upload")
    async def upload(req: Request):
        u = A.need(req, "admin")
        A.rate(u, "vault-up", 6)
        async with LOCK:
            TMP.mkdir(exist_ok=True)
            p, n = TMP / "in.fobak", 0
            with p.open("wb") as f:
                async for c in req.stream():
                    n += len(c)
                    if n > MAX_TOTAL:
                        raise HTTPException(413, "파일이 너무 큽니다")
                    f.write(c)
            with p.open("rb") as f:
                good = f.read(len(MAGIC)) == MAGIC
            if not good:                               # 윈도우는 열어 둔 파일을 지울 수 없어, 닫은 뒤에 지움
                p.unlink(missing_ok=True)
                raise HTTPException(400, "FabricOps 백업 파일이 아닙니다")
            UP.update(by=u, t=time.time())
        return {"size": n}

    @router.post("/api/vault/restore")
    async def restore(req: Request):
        u = A.need(req, "admin")
        ph = confirm(u, await A._body(req))
        p = TMP / "in.fobak"
        if UP["by"] != u or time.time() - UP["t"] > 1800 or not p.exists():
            raise HTTPException(400, "백업 파일을 먼저 올리세요")
        async with LOCK:
            try:
                r = await asyncio.to_thread(unpack, p, A.DATA, ph, wrap)
            except VaultError as e:
                A.audit(u, "전체 복원", str(e), False)
                raise HTTPException(400, str(e))
            p.unlink(missing_ok=True)
            UP.update(by="", t=0.0)
        A.audit(u, "전체 복원 준비", f"파일 {r['files']}개 · {r['from'].get('t', '')}")
        return r

    @router.post("/api/vault/cancel")
    async def cancel(req: Request):
        u = A.need(req, "admin")
        shutil.rmtree(A.DATA / PENDING, ignore_errors=True)
        A.audit(u, "전체 복원 취소", "-")
        return {"ok": True}

    @router.get("/api/vault")
    async def info(req: Request):
        A.need(req, "admin")
        olds = sorted((p.name for p in A.DATA.glob("before-restore-*")), reverse=True)
        return {"pending": (A.DATA / PENDING / READY).exists(), "olds": olds}
    return router
