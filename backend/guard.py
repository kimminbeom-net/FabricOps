"""FabricOps · 보안 점검과 관제 멈춤 감시

- 보안 점검: 이 설치가 안전하게 쓰이고 있는지 항목별로 보고, 고칠 방법을 알려 준다.
- 관제 멈춤 감시: 관제가 멈추면 화면에 알리고, 바깥의 감시 서비스(정해진 시간 안에 신호가 없으면 알려 주는 곳)에 주기적으로 신호를 보낸다.
  FabricOps 가 통째로 멈추면 스스로 알릴 수 없으므로, 신호가 끊긴 것을 바깥에서 알아채게 하는 방식이다.
"""
from __future__ import annotations

import asyncio
import os
import re
import time

import httpx
from fastapi import APIRouter, HTTPException, Request

import app as A
import sites as F

router = APIRouter()
A._sensitive_extra.add("heartbeat.json")
HB_FILE = A.DATA / "heartbeat.json"                    # {"url": 암호화, "min": 5}
HB = {"t": 0.0, "ok": None, "err": ""}
START = time.time()


def stale() -> float:
    """마지막 점검이 끝난 지 몇 초인지. 정상이면 0"""
    if not any(F.monitored(t.get("id", "")) for t in A.all_topos()):
        return 0
    last = A.LOOP["t"] or START
    gap = time.time() - last
    return gap if gap > max(180, A.MONITOR_INTERVAL * 6) else 0


async def hb_send(url: str) -> str:
    """신호 한 번. 문제가 없으면 빈 글자"""
    A.check_url(url, "신호 주소")
    try:
        async with httpx.AsyncClient(timeout=10, follow_redirects=False) as c:
            r = await c.get(url, headers={"User-Agent": "FabricOps-heartbeat"})
        return "" if r.status_code < 400 else f"HTTP {r.status_code}"
    except httpx.HTTPError as e:
        return type(e).__name__


async def hb_loop() -> None:
    await asyncio.sleep(30)
    while True:
        c = A.jread(HB_FILE, {})
        mins = max(1, min(60, int(c.get("min") or 5)))
        if c.get("url"):
            if stale():                                # 프로그램은 살아 있어도 관제가 멈췄으면 신호를 보내지 않음 → 바깥에서 알림
                HB.update(ok=False, err="관제가 멈춰 신호를 보내지 않음", t=time.time())
            else:
                try:
                    e = await hb_send(c["url"])
                except HTTPException as x:
                    e = str(x.detail)
                HB.update(ok=not e, err=e, t=time.time())
        await asyncio.sleep(mins * 60)


A.EXT_START.append(hb_loop)


@router.get("/api/guard/heartbeat")
async def hb_get(req: Request):
    A.need(req, "admin")
    c = A.jread(HB_FILE, {})
    return {"url": A.redact(c["url"]) if c.get("url") else "", "on": bool(c.get("url")), "min": c.get("min") or 5, "last": int(HB["t"] * 1000), "ok": HB["ok"], "err": HB["err"], "loop_age": round(time.time() - A.LOOP["t"]) if A.LOOP["t"] else None}


@router.put("/api/guard/heartbeat")
async def hb_put(req: Request):
    u = A.need(req, "admin")
    A.rate(u, "hb", 6)
    b = await A._body(req)
    if not b.get("url"):
        HB_FILE.unlink(missing_ok=True)
        HB.update(t=0.0, ok=None, err="")
        A.audit(u, "관제 멈춤 감시 끔", "-")
        return {"ok": True}
    url = str(b["url"]).strip()[:500]
    e = await hb_send(url)
    if e:
        raise HTTPException(400, f"신호를 보내지 못했습니다: {e}")
    A.jwrite(HB_FILE, {"url": url, "min": max(1, min(60, int(b.get("min") or 5)))})
    HB.update(t=time.time(), ok=True, err="")
    A.audit(u, "관제 멈춤 감시 켬", A.redact(url))
    return {"ok": True}


# ================================================================ 보안 점검
def _item(k: str, sev: str, name: str, detail: str, fix: str = "", go: str = "") -> dict:
    return {"k": k, "sev": sev, "name": name, "detail": detail, "fix": fix, "go": go}


def loopback_only() -> bool:
    return os.getenv("LISTEN", "").strip() in ("127.0.0.1", "localhost", "::1")


async def disk_encrypted() -> bool | None:
    """윈도우 디스크 암호화(BitLocker) 여부. 관리자 권한 없이 볼 수 있는 값만 씀"""
    if not A.IS_WIN:
        return None
    d = (A.DATA.drive or "C:")[:2]
    if not re.fullmatch(r"[A-Za-z]:", d):
        return None
    o = (await F._run(["powershell", "-NoProfile", "-NonInteractive", "-Command",
                       f"(New-Object -ComObject Shell.Application).NameSpace('{d}').Self.ExtendedProperty('System.Volume.BitLockerProtection')"], 12)).strip()
    return {"1": True, "3": True, "5": True, "2": False, "0": False}.get(o)


async def items() -> list[dict]:
    out, c = [], F.cfg()
    adm = A.jread(A.ADMIN_FILE, {})
    us = A.users()
    lb = loopback_only()
    # 계정
    no2 = [] if (adm.get("totp") or {}).get("on") else [A.ADMIN_USER]
    no2 += [u for u, r in us.items() if r.get("role") in ("admin", "operator") and not (r.get("totp") or {}).get("on")]
    out.append(_item("2fa", "ok" if not no2 else "warn" if lb else "bad", "2단계 인증", "장비에 접속할 수 있는 계정이 모두 켰습니다" if not no2 else f"켜지 않은 계정: {', '.join(no2[:6])}",
                     "오른쪽 위 사용자 이름 → 2단계 인증 켜기" if no2 else ""))
    # 접속 범위
    out.append(_item("listen", "ok" if lb else "warn", "접속 범위", "이 PC 에서만 열 수 있습니다" if lb else "다른 PC 에서도 접속할 수 있습니다",
                     "" if lb else "ALLOW_NETS 로 접속할 수 있는 대역을 관리자 PC 로 좁히세요" if not A.ALLOW_NETS else ""))
    if not lb and A.ALLOW_NETS:
        out[-1].update(sev="ok", detail=f"허용한 대역에서만 접속할 수 있습니다 ({len(A.ALLOW_NETS)}곳)")
    out.append(_item("https", "ok" if A.COOKIE_SECURE else "warn" if lb else "bad", "HTTPS", "켜짐" if A.COOKIE_SECURE else "꺼짐. 비밀번호가 암호화되지 않고 오갑니다", "" if A.COOKIE_SECURE else "data/env.txt 에서 HTTPS=1"))
    # 저장된 비밀
    f = A._fernet()
    out.append(_item("enc", "ok" if f else "bad", "비밀번호 암호화 저장", "장비 계정 · 설정 백업 · 콘솔 기록을 암호화해 저장합니다" if f else "암호화하지 못하고 있습니다", "" if f else "cryptography 설치를 확인하세요"))
    be = await disk_encrypted()
    if be is not None:
        out.append(_item("disk", "ok" if be else "warn", "디스크 암호화 (BitLocker)", "켜짐" if be else "꺼짐. 노트북을 잃어버리면 디스크를 떼어 토폴로지와 기록을 볼 수 있습니다", "" if be else "윈도우 설정 → 개인 정보 및 보안 → 장치 암호화 (또는 BitLocker)"))
    # 현장 분리
    ts = A.all_topos()
    if len(ts) > 1:
        if c["mode"] != "laptop" and lb:
            out.append(_item("mode", "warn", "사용 방식", f"토폴로지 {len(ts)}개를 한꺼번에 점검합니다. 노트북을 들고 다닌다면 다른 고객사 망에서도 모든 주소를 확인하게 됩니다", "사용 방식을 '노트북'으로 바꾸세요", "site"))
        g = A.jread(A.CRED_FILE, {}).get("default")
        if g and c["cred_global"]:
            out.append(_item("cred", "bad", "전체 공통 계정", "모든 토폴로지가 같은 비밀번호를 씁니다. 한 곳에서 새면 모두 위험합니다", "토폴로지마다 계정을 따로 등록하고 공통 사용을 끄세요", "creds"))
    out.append(_item("hostkey", "ok" if c["ssh_first"] == "ask" or A.SSH_KNOWN_HOSTS else "warn", "처음 보는 장비", "지문을 확인한 뒤에만 접속합니다" if c["ssh_first"] == "ask" or A.SSH_KNOWN_HOSTS else "처음 접속하는 장비의 지문을 자동으로 믿습니다",
                     "" if c["ssh_first"] == "ask" or A.SSH_KNOWN_HOSTS else "'처음 보는 장비는 물어보기'로 바꾸세요", "site"))
    # 약한 접속 방식
    tag = (lambda t, n: f"{t.get('customer') or t.get('name')} {n['name']}") if len(ts) > 1 else (lambda t, n: n["name"])
    tn = [tag(t, n) for t in ts if not t.get("eve") for n in t["nodes"] if A.managed(n) and n["mgmt"].get("proto") == "telnet"]
    lg = [tag(t, n) for t in ts for n in t["nodes"] if A.managed(n) and n["mgmt"].get("legacy")]
    out.append(_item("telnet", "warn" if tn else "ok", "텔넷 장비", f"{len(tn)}대: {', '.join(tn[:5])}" if tn else "없습니다", "비밀번호가 그대로 보이는 방식입니다. 장비에서 SSH 를 켜세요" if tn else ""))
    if lg:
        out.append(_item("legacy", "warn", "구형 SSH 장비", f"{len(lg)}대: {', '.join(lg[:5])}", "장비 OS 를 올리면 더 안전한 방식으로 접속할 수 있습니다"))
    import snmp as S
    v2 = sum(1 for t, ns in S.cfg()["targets"].items() for x in ns.values() if x.get("ver") != "3" and x.get("enabled", True))
    weak = [k for k, v in S._secrets().items() if v.lower() in ("public", "private", "cisco", "admin", "community", "snmp", "test")]
    out.append(_item("snmp", "bad" if weak else "warn" if v2 else "ok", "SNMP", f"추측하기 쉬운 커뮤니티 문자열을 쓰는 장비 {len(weak)}대" if weak else f"암호화하지 않는 v2c 를 쓰는 장비 {v2}대" if v2 else "v2c 를 쓰는 장비가 없습니다",
                     "장비와 FabricOps 에서 v3 로 바꾸세요" if weak or v2 else ""))
    # 기록 · 백업
    a = await asyncio.to_thread(A.audit_check)
    out.append(_item("audit", "ok" if a["ok"] else "bad", "작업 기록", f"{a.get('rows', 0)}줄이 이어져 있습니다" if a["ok"] else f"{a['line']}번째 줄이 바뀌었거나 지워졌습니다", "" if a["ok"] else "누가 data 폴더를 고쳤는지 확인하세요"))
    b = A.settings().get("backup") or {}
    out.append(_item("backup", "ok" if b.get("enabled") else "warn", "장비 설정 자동 백업", "켜짐" if b.get("enabled") else "꺼짐", "" if b.get("enabled") else "설정 → 설정 자동 백업", "settings"))
    import fileserv as FS
    on = [k.upper() for k, v in FS.ST.items() if v]
    if on:
        out.append(_item("files", "warn", "파일 서버", f"{' · '.join(on)} 가 켜져 있습니다. 다 쓰면 끄세요", "현장 도구 → 파일 서버", "files"))
    return out


@router.get("/api/guard/check")
async def check(req: Request):
    u = A.need(req, "admin")
    A.rate(u, "seccheck", 20)
    r = await items()
    r.sort(key=lambda x: {"bad": 0, "warn": 1, "ok": 2}[x["sev"]])
    return {"items": r, "bad": sum(x["sev"] == "bad" for x in r), "warn": sum(x["sev"] == "warn" for x in r)}
