"""사내 AI 대화 보관: 사용자마다 따로 저장해 새로고침하거나 다른 PC 에서 열어도 이어짐

- 자기 대화만 볼 수 있다. 관리자도 화면이나 API 로는 남의 대화를 열 수 없다.
- 질문, 답, 근거의 비밀 값은 저장할 때 가린다. 사용자를 지우면 대화도 지운다.
"""
from __future__ import annotations

import hashlib
import re
import shutil
import threading
import time
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from starlette.concurrency import run_in_threadpool

import app as A
import howto as H
import kb as K

router = APIRouter()
CDIR = K.ADIR / "chats"
CID = re.compile(r"[a-z0-9]{8,32}")
DIAG = re.compile(r"[a-z]{2,12}\|[0-9,]{0,40}\|[a-z0-9]{0,12}\|[a-z0-9]{0,12}")
MAX_CHATS, MAX_MSGS = 100, 80
_LK = threading.Lock()


def _dir(u: str) -> Path:
    return A.inside(CDIR, hashlib.sha256(u.encode()).hexdigest()[:32])


def _file(u: str, cid: str) -> Path:
    if not CID.fullmatch(cid):
        raise HTTPException(400, "bad id")
    return A.inside(_dir(u), cid + ".json")


def _s(v, n: int) -> str:
    return K.scrub(v[:n]) if isinstance(v, str) else ""


def _n(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v < 1e12 else 0


def _l(v) -> list:
    return v if isinstance(v, list) else []


def _u(v) -> str:
    v = _s(v, 400)
    return v if v.startswith("https://") else ""


def _ref(r) -> dict:
    return {"t": _s(r.get("t"), 300), "u": _u(r.get("u")), "q": _s(r.get("q"), 200)} if isinstance(r, dict) and r.get("t") else {}


def _msg(m) -> dict | None:
    """화면에서 온 값은 아는 칸만, 아는 형식으로만 저장"""
    if not isinstance(m, dict) or m.get("role") not in ("user", "assistant"):
        return None
    if m["role"] == "user":
        return {"role": "user", "content": _s(m.get("content"), 20000)}
    o = {"role": "assistant", "content": _s(m.get("content"), 20000), "err": _s(m.get("err"), 300), "dev": _s(m.get("dev"), 80), "fb": m["fb"] if m.get("fb") in ("good", "bad") else "",
         "src": [{**{k: _s(s.get(k), 200) for k in ("id", "kind", "title", "label", "view", "node", "t")}, "text": _s(s.get("text"), 3000), "n": _n(s.get("n")), "fid": _n(s.get("fid")), "page": _n(s.get("page")), "pdf": bool(s.get("pdf")), "ref": _ref(s.get("ref"))}
                 for s in _l(m.get("src"))[:20] if isinstance(s, dict)],
         "more": [{**{k: _s(x.get(k), 200) for k in ("title", "words", "find")}, "page": _n(x.get("page")), "url": _u(x.get("url"))} for x in _l(m.get("more"))[:5] if isinstance(x, dict)]}
    d = m.get("done")
    if isinstance(d, dict):
        st = d.get("stat") if isinstance(d.get("stat"), dict) else {}
        o["done"] = {"stat": {k: _n(st.get(k)) for k in ("sec", "first", "tps", "load", "read", "write")}, "used": [x for x in _l(d.get("used"))[:20] if isinstance(x, int)], "ips": [_s(x, 40) for x in _l(d.get("ips"))[:8]],
                     "direct": bool(d.get("direct")), "choose": bool(d.get("choose")), "cut": bool(d.get("cut")), "guide": bool(d.get("guide")), "long": bool(d.get("long"))}
        if d.get("rule") in ("paste", "calc", "draft", "diag", "help", "ask", "qa", "learn"):      # 규칙으로 바로 낸 답은 다시 열어도 이어서 고를 수 있게
            o["done"].update(direct=True, rule=d["rule"], ask=bool(d.get("ask")), box=v if re.fullmatch(r"[a-f0-9]{12}", v := _s(d.get("box"), 12)) else "", diag=v if DIAG.fullmatch(v := _s(d.get("diag"), 80)) else "",
                             opts=[{"t": _s(x.get("t"), 80), "q": _s(x.get("q"), 700), **({"c": 1} if x.get("c") else {})} for x in _l(d.get("opts"))[:20] if isinstance(x, dict)])
    fx = [[_s(a, 40), _s(b, 40)] for x in _l(m.get("fix"))[:6] if isinstance(x, list) and len(x) == 2 for a, b in [x]]
    if fx:
        o["fix"] = fx
    h = m.get("how")
    if isinstance(h, dict):      # 안내는 번호만 저장하고, 열 때 지금 버전의 안내로 채움
        o["how"] = {"ids": [_s(x.get("id"), 40) for x in _l(h.get("items"))[:5] if isinstance(x, dict)], "sure": bool(h.get("sure"))}
    return o


def _how(m: dict) -> dict:
    h = m.pop("how", None)
    if h:
        by = {x["id"]: x for x in H._load()["G"]}
        it = [{k: by[i][k] for k in ("id", "title", "role", "steps", "path", "hi")} for i in h["ids"] if i in by]
        if it:
            m["how"] = {"items": it, "sure": h["sure"]}
    return m


def _all(u: str) -> list[dict]:
    out = []
    for p in _dir(u).glob("*.json") if _dir(u).is_dir() else []:
        d = A.jread(p, None)
        if isinstance(d, dict) and CID.fullmatch(p.stem):
            out.append({"id": p.stem, "title": d.get("title", ""), "made": d.get("made", 0), "t": d.get("t", 0), "open": bool(d.get("open")), "n": sum(m["role"] == "user" for m in d.get("msgs", []))})
    return sorted(out, key=lambda x: -x["t"])


def _save(u: str, cid: str, b: dict) -> None:
    p = _file(u, cid)
    with _LK:
        old = A.jread(p, None)
        if not old and "msgs" not in b:
            raise HTTPException(404, "not found")
        d = old or {"made": time.time(), "msgs": []}
        if "msgs" in b:
            d["msgs"] = [x for x in map(_msg, _l(b["msgs"])[-MAX_MSGS:]) if x]
            d["t"] = time.time()
        if isinstance(b.get("title"), str):
            d["title"] = _s(b["title"], 60).strip()
        d["open"] = b.get("open") is not False
        p.parent.mkdir(parents=True, exist_ok=True)
        A.jwrite(p, d)
        if not old:      # 넘치면 닫아 둔 것 가운데 오래된 것부터 지움
            L = [x for x in _all(u) if x["id"] != cid]
            for x in sorted(L, key=lambda x: (x["open"], x["t"]))[:max(0, len(L) + 1 - MAX_CHATS)]:
                _file(u, x["id"]).unlink(missing_ok=True)


def drop(u: str) -> None:
    shutil.rmtree(_dir(u), ignore_errors=True)


@router.get("/api/assist/chats")
async def api_chats(req: Request):
    return await run_in_threadpool(_all, A.need(req))


@router.get("/api/assist/chats/{cid}")
async def api_chat_get(cid: str, req: Request):
    u = A.need(req)
    d = await run_in_threadpool(A.jread, _file(u, cid), None)
    if not d:
        raise HTTPException(404, "대화가 없습니다")
    return {"id": cid, "title": d.get("title", ""), "msgs": [_how(m) for m in d["msgs"]]}


@router.put("/api/assist/chats/{cid}")
async def api_chat_put(cid: str, req: Request):
    u = A.need(req)
    A.rate(u, "assist-chat", 240)
    b = await A._body(req)
    await run_in_threadpool(_save, u, cid, b if isinstance(b, dict) else {})
    return {"ok": True}


@router.delete("/api/assist/chats/{cid}")
async def api_chat_del(cid: str, req: Request):
    u = A.need(req)
    p = _file(u, cid)
    with _LK:
        p.unlink(missing_ok=True)
    return {"ok": True}
