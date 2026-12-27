"""FabricOps · 시리얼 콘솔 (콘솔 케이블). 이 프로그램이 도는 PC 의 COM 포트를 브라우저 터미널에 연결한다.

- 콘솔 포트는 보통 비밀번호 없이 관리자 권한이 열리는 곳이라, 같은 PC 에서 연 화면에서만 쓸 수 있게 막는다 (SERIAL_REMOTE=true 로 풀 수 있음).
- 한 포트는 한 번에 한 사람만. 화면 기록은 다른 콘솔과 같이 암호화해 남긴다.
"""
from __future__ import annotations

import asyncio
import ipaddress
import json
import os
import queue
import re
import threading
import time
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request, WebSocket

import app as A

try:
    import serial
    from serial.tools import list_ports
except ImportError:                                    # 설치 전이면 이 화면만 안내를 보여 줌
    serial = None

router = APIRouter()
REMOTE = os.getenv("SERIAL_REMOTE", "false").lower() == "true"
BAUDS = (9600, 115200, 19200, 38400, 57600, 4800, 2400, 1200)
BUSY: dict = {}                                        # 포트 -> 사용자
TESTPORT = os.getenv("SERIAL_TEST_PORT", "")            # 시험할 때만: 목록에 넣을 포트 (예: loop://, /dev/pts/3)
PORT_RX = re.compile(r"^(COM\d{1,3}|/dev/(tty(USB|ACM|S|AMA)\d{1,3}|cu\.[\w.\-]{1,40}|tty\.[\w.\-]{1,40}))$")


def local_only(client, host: str = "") -> bool:
    """이 PC 에서 연 화면인지. 앞에 프록시를 둔 경우 접속 주소가 모두 127.0.0.1 로 보일 수 있어 주소창의 이름(Host)도 같이 봄"""
    name = (host or "").lower()
    name = name.split("]")[0] + "]" if name.startswith("[") else name.rsplit(":", 1)[0]
    if name not in ("localhost", "127.0.0.1", "[::1]"):
        return False
    try:
        ip = ipaddress.ip_address((client.host if client else "") or "0.0.0.0")
    except ValueError:
        return False
    return ip.is_loopback or bool(getattr(ip, "ipv4_mapped", None) and ip.ipv4_mapped.is_loopback)


def port_ok(p: str) -> bool:
    return bool(PORT_RX.match(p)) or bool(TESTPORT and p == TESTPORT)


def ports() -> list[dict]:
    out = [{"port": TESTPORT, "desc": "시험용 포트", "busy": BUSY.get(TESTPORT, "")}] if TESTPORT else []
    if serial:
        for p in sorted(list_ports.comports(), key=lambda x: (len(x.device), x.device)):
            if port_ok(p.device) and not (p.device.startswith("/dev/ttyS") and p.hwid == "n/a"):
                out.append({"port": p.device, "desc": re.sub(r"\s*\(COM\d+\)$", "", p.description or "")[:80], "busy": BUSY.get(p.device, ""), "usb": f"{p.vid:04x}:{p.pid:04x}" if p.vid else ""})
    return out


@router.get("/api/serial/ports")
async def api_ports(req: Request):
    A.need(req, "operator")
    if not serial:
        return {"ok": False, "why": "시리얼 구성요소(pyserial)가 없습니다. 프로그램을 껐다 켜면 자동으로 설치합니다.", "ports": []}
    if not REMOTE and not local_only(req.client, req.headers.get("host", "")):
        return {"ok": False, "why": "콘솔 케이블은 FabricOps 가 켜진 그 PC 의 브라우저에서만 쓸 수 있습니다.", "ports": []}
    return {"ok": True, "ports": await asyncio.to_thread(ports), "bauds": BAUDS}


def _open(port: str, o: dict):
    par = {"N": serial.PARITY_NONE, "E": serial.PARITY_EVEN, "O": serial.PARITY_ODD}[o["parity"]]
    kw = {"baudrate": o["baud"], "bytesize": o["bits"], "parity": par, "stopbits": o["stop"], "timeout": 0.1, "write_timeout": 5, "xonxoff": o["flow"] == "xonxoff", "rtscts": o["flow"] == "rtscts"}
    s = serial.serial_for_url(port, **kw)
    if "exclusive" in getattr(s, "__dict__", {}) or os.name != "nt":
        try:
            s.exclusive = True
        except (AttributeError, ValueError, OSError):
            pass
    return s


def readable(b: bytes) -> float:
    """사람이 읽을 수 있는 글자 비율. 속도가 틀리면 깨진 글자가 많이 나옴"""
    return sum(32 <= c < 127 or c in (8, 9, 10, 13, 27) for c in b) / len(b) if b else 0.0


def guess(port: str, o: dict, stop: threading.Event) -> tuple[int, str]:
    """속도 자동 찾기: 속도마다 Enter 를 보내고 읽을 수 있는 글자가 돌아오는지 봄"""
    best = (0.0, 0)
    for bd in BAUDS:
        if stop.is_set():
            break
        s = _open(port, {**o, "baud": bd})
        try:
            s.reset_input_buffer()
            s.write(b"\r")
            end, buf = time.time() + 1.0, b""
            while time.time() < end and len(buf) < 200:
                buf += s.read(200)
            if len(buf) < 3:
                s.write(b"\r")
                buf += s.read(200)
            r = readable(buf)
            if len(buf) >= 3 and r > best[0]:
                best = (r, bd)
            if len(buf) >= 3 and r > 0.95 and re.search(rb"[>#\]:$]\s*$", buf):
                return bd, ""
        finally:
            s.close()
    return (best[1], "") if best[0] > 0.9 else (0, "응답이 없습니다. 케이블 · 포트 · 장비 전원을 확인하고, 장비에서 Enter 를 눌러 보세요." if best[0] == 0 else "읽을 수 있는 속도를 찾지 못했습니다. 속도를 직접 골라 보세요.")


def options(m: dict) -> dict:
    try:
        o = {"baud": int(m.get("baud") or 9600), "bits": int(m.get("bits") or 8), "stop": float(m.get("stop") or 1), "parity": str(m.get("parity") or "N"), "flow": str(m.get("flow") or "none")}
    except (TypeError, ValueError):
        raise ValueError("시리얼 설정을 확인하세요")
    o["stop"] = int(o["stop"]) if o["stop"] in (1, 2) else o["stop"]
    if not 300 <= o["baud"] <= 921600 or o["bits"] not in (7, 8) or o["stop"] not in (1, 1.5, 2) or o["parity"] not in ("N", "E", "O") or o["flow"] not in ("none", "xonxoff", "rtscts"):
        raise ValueError("시리얼 설정을 확인하세요")
    return o


def why(e: Exception) -> str:
    s = str(e)
    if "PermissionError" in s or "Access is denied" in s or "액세스" in s or "Errno 13" in s or "Errno 16" in s:
        return "포트가 다른 프로그램(PuTTY · SecureCRT 등)에서 열려 있습니다. 그 프로그램을 닫고 다시 여세요."
    if "FileNotFoundError" in s or "Errno 2" in s:
        return "포트를 찾을 수 없습니다. 케이블을 다시 꽂고 [새로 고침]을 누르세요."
    return f"포트를 열지 못했습니다: {s[:160]}"


def visit_tag(user: str) -> dict:
    import visits as V                                 # 불러오는 순서 때문에 여기서
    v = V.current(user)
    return {"tid": v["tid"], "visit": v["id"]} if v else {}


@router.websocket("/ws/serial")
async def ws_serial(ws: WebSocket):
    await ws.accept()
    user, role = A.ws_user(ws)

    async def ctl(**m):
        await ws.send_text("\x00" + json.dumps(m, ensure_ascii=False))

    async def refuse(msg):
        await ctl(type="error", message=msg)
        await ws.close()
    if not user or A.ROLE_N.get(role, 0) < A.ROLE_N["operator"]:
        return await refuse("로그인이 필요하거나 콘솔 권한이 없습니다.")
    if not serial:
        return await refuse("시리얼 구성요소(pyserial)가 없습니다. 프로그램을 껐다 켜세요.")
    if not REMOTE and not local_only(ws.client, ws.headers.get("host", "")):
        return await refuse("콘솔 케이블은 FabricOps 가 켜진 그 PC 에서만 쓸 수 있습니다.")
    try:
        m = json.loads(await asyncio.wait_for(ws.receive_text(), 20))
        port, o = str(m.get("port") or ""), options(m)
    except ValueError as e:
        return await refuse(str(e) if "시리얼" in str(e) else "요청 형식을 확인하세요")
    except Exception:
        return await ws.close()
    if not port_ok(port):
        return await refuse("포트 이름을 확인하세요")
    if BUSY.get(port):
        return await refuse(f"{port} 는 {BUSY[port]} 님이 쓰고 있습니다")
    BUSY[port] = user
    stop, guard, rec, s, tag = threading.Event(), None, None, None, {}
    t0 = time.time()
    try:
        if m.get("auto"):
            await ctl(type="info", message="속도를 찾는 중입니다 (최대 10초)")
            bd, msg = await asyncio.to_thread(guess, port, o, stop)
            if not bd:
                return await refuse(msg)
            o["baud"] = bd
        try:
            s = await asyncio.to_thread(_open, port, o)
        except Exception as e:
            A.audit(user, "시리얼 콘솔", port, False, error=str(e)[:160])
            return await refuse(why(e))
        name = f"{datetime.now():%Y%m%d-%H%M%S}-serial_{re.sub(r'[^A-Za-z0-9]', '_', port)[-20:]}-{re.sub(r'[^A-Za-z0-9_.-]', '_', user)}.log"
        rec = A.inside(A.DATA / "sessions", name).open("a", encoding="utf-8")
        tag = {"log": name, **visit_tag(user)}         # 방문 중이면 그 방문의 기록으로 (콘솔 케이블은 어느 고객사 장비인지 알 수 없음)
        A.audit(user, "시리얼 콘솔 접속", port, True, baud=o["baud"], **tag)
        await ctl(type="ready", baud=o["baud"])
        guard = asyncio.create_task(A.ws_guard(ws, user, "operator"))
        loop, rx, tx = asyncio.get_running_loop(), asyncio.Queue(), queue.Queue(maxsize=2000)

        def reader():
            try:
                while not stop.is_set():
                    d = s.read(1)
                    if d:
                        n = getattr(s, "in_waiting", 0)
                        d += s.read(min(n, 4096)) if n else b""
                        loop.call_soon_threadsafe(rx.put_nowait, d)
            except Exception as e:                     # 케이블을 뽑음
                if not stop.is_set():
                    loop.call_soon_threadsafe(rx.put_nowait, e)

        def writer():
            while not stop.is_set():
                try:
                    k, d = tx.get(timeout=0.2)
                except queue.Empty:
                    continue
                try:
                    if k == "break":
                        s.send_break(0.4)
                    elif k == "sleep":
                        time.sleep(d)
                    else:
                        s.write(d)
                except Exception as e:
                    if not stop.is_set():
                        loop.call_soon_threadsafe(rx.put_nowait, e)
                    return
        ths = [threading.Thread(target=f, daemon=True) for f in (reader, writer)]
        for t in ths:
            t.start()

        async def dev_to_web():
            while True:
                d = await rx.get()
                if isinstance(d, Exception):
                    await ctl(type="error", message="포트 연결이 끊겼습니다. 케이블이 빠졌는지 확인하세요.")
                    return
                x = d.decode("utf-8", "replace").replace("\x00", "")
                rec.write(x)
                rec.flush()
                ws.state.shown = time.time()
                await ws.send_text(x)

        async def web_to_dev():
            while True:
                g = json.loads(await A.ws_typed(ws))
                if g.get("type") == "data":
                    tx.put_nowait(("w", str(g.get("data") or "").encode("utf-8")[:65536]))
                elif g.get("type") == "paste":         # 콘솔은 버퍼가 작아 한꺼번에 붙이면 글자가 빠짐 → 한 줄씩 쉬어 가며
                    gap = max(0, min(2000, int(g.get("gap") or 100))) / 1000
                    for l in str(g.get("data") or "").replace("\r\n", "\n").split("\n")[:3000]:
                        tx.put_nowait(("w", l.encode("utf-8") + b"\r"))
                        tx.put_nowait(("sleep", gap))
                elif g.get("type") == "break":          # 비밀번호 복구(ROMMON) 진입
                    tx.put_nowait(("break", b""))
                    A.audit(user, "시리얼 Break 전송", port)
        ts = [asyncio.create_task(dev_to_web()), asyncio.create_task(web_to_dev())]
        done, pend = await asyncio.wait(ts, return_when=asyncio.FIRST_COMPLETED)
        for p in pend:
            p.cancel()
        await asyncio.gather(*ts, return_exceptions=True)
        for d in done:
            if isinstance(d.exception(), queue.Full):
                await ctl(type="error", message="붙여넣은 양이 너무 많습니다. 나눠서 붙여넣으세요.")
    except Exception:
        pass
    finally:
        stop.set()
        if guard:
            guard.cancel()
        if s:
            await asyncio.sleep(0.25)
            try:
                s.close()
            except Exception:
                pass
            A.audit(user, "시리얼 콘솔 종료", port, True, seconds=int(time.time() - t0), **tag)
        if rec:
            rec.close()
            A.seal_log(Path(rec.name))
        BUSY.pop(port, None)
        try:
            await ws.close()
        except Exception:
            pass
