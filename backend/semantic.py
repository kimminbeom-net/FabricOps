"""FabricOps AI · 뜻으로 찾기 (선택). 낱말이 달라도 뜻이 비슷한 카드와 기록을 찾음

사내 모델 서버(Ollama)의 임베딩 모델이 글을 숫자 묶음으로 바꾸면, 그 숫자가 가까운 것을 고른다. 글을 쓰는 모델보다 훨씬 가벼워
그래픽카드가 없는 서버에서도 쓸 수 있다. 켜지 않거나 모델 서버가 죽으면 낱말 검색만으로 그대로 동작한다.
"""
from __future__ import annotations

import asyncio
import hashlib
import math
import operator
import sqlite3
import time
from array import array

import httpx
from starlette.concurrency import run_in_threadpool

import app as A
import kb as K

DB = K.ADIR / "semantic.db"
BATCH, MAX_ROWS = 32, 9000
ST: dict = {"model": "", "n": 0, "total": 0, "why": "", "on": False, "rows": [], "stamp": None, "task": None}
_dot = getattr(math, "sumprod", None) or (lambda a, b: sum(map(operator.mul, a, b)))


def _db() -> sqlite3.Connection:
    c = sqlite3.connect(DB, timeout=20)
    c.execute("CREATE TABLE IF NOT EXISTS emb (m TEXT, h TEXT, v BLOB, PRIMARY KEY (m, h))")
    return c


def _texts() -> list[tuple[str, str]]:
    """(카드나 기록 id, 견줄 글). 설정 백업은 낱말 검색이 더 정확해서 넣지 않음"""
    K.IDX.build()
    out = [(it["id"], f"{it['title']}\n{it['text'][:500]}") for it in K.IDX.items if it["kind"] != "cfg"]
    out += [("base:" + i, q) for q, ids in K._examples() for i in ids]
    return out[:MAX_ROWS]


def _unit(v) -> list[float]:
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / n for x in v]


async def _embed(c: dict, texts: list[str], read: float = 120) -> list[list[float]]:
    import assist as S
    base, hdr = await run_in_threadpool(S._target, c)
    try:
        async with S._client(read) as h:
            r = await h.post(base + "/api/embed", json={"model": c["embed"], "input": texts, "truncate": True, "keep_alive": S.KEEP}, headers=hdr)
            if r.status_code != 200:
                raise S.ModelError("뜻 검색 모델이 없거나 멈췄습니다. 서버 PC 에서 ollama pull " + c["embed"] + " 을 실행하세요")
            v = r.json().get("embeddings")
    except (httpx.HTTPError, ValueError, AttributeError) as e:
        raise S.ModelError(f"모델 서버와 연결이 끊겼습니다 ({type(e).__name__})")
    if not isinstance(v, list) or len(v) != len(texts) or not all(isinstance(x, list) and x and len(x) == len(v[0]) and all(isinstance(y, (int, float)) for y in x) for x in v):
        raise S.ModelError("뜻 검색 모델의 응답 형식이 다릅니다. 임베딩 모델인지 확인하세요")
    return [_unit(x) for x in v]


async def build(c: dict) -> None:
    """바뀐 글만 새로 계산. 처음 한 번은 몇 분 걸릴 수 있어 뒤에서 돌고, 그동안은 낱말 검색을 씀"""
    import assist as S
    m = c["embed"]
    if S.CLOUD_RX.search(m):
        raise S.ModelError("외부에서 도는 cloud 모델은 쓸 수 없습니다")
    inf = await S.server_info(c)
    if any(x["blocked"] for x in inf["models"] if x["name"] in (m, m + ":latest")):
        raise S.ModelError("이 모델은 외부 서버에서 도는 모델이라 쓸 수 없습니다")
    rows = await run_in_threadpool(_texts)
    stamp = K.IDX.stamp
    hs = [hashlib.sha1(t.encode()).hexdigest() for _, t in rows]

    def load():
        with _db() as d:
            have = {h: v for h, v in d.execute("SELECT h, v FROM emb WHERE m=?", (m,))}
        d.close()
        return have
    have = await run_in_threadpool(load)
    todo = list({h: t for h, (_, t) in zip(hs, rows) if h not in have}.items())
    ST.update(model=m, total=len(todo), n=0, why="")
    for i in range(0, len(todo), BATCH):
        part = todo[i:i + BATCH]
        vs = await _embed(c, [t for _, t in part])
        new = [(m, h, array("f", v).tobytes()) for (h, _), v in zip(part, vs)]

        def save():
            d = _db()
            with d:
                d.executemany("INSERT OR REPLACE INTO emb VALUES (?,?,?)", new)
            d.close()
        await run_in_threadpool(save)
        have.update({h: b for _, h, b in new})
        ST["n"] = min(len(todo), i + BATCH)

    def done():
        d = _db()
        keep = set(hs)
        with d:
            d.executemany("DELETE FROM emb WHERE m=? AND h=?", [(m, h) for h in have if h not in keep])
            d.execute("DELETE FROM emb WHERE m<>?", (m,))
        d.close()
        out = []
        for (i, _), h in zip(rows, hs):
            a = array("f")
            a.frombytes(have[h])
            out.append((i, a.tolist()))
        return out
    ST["rows"] = await run_in_threadpool(done)
    ST["stamp"] = stamp


def start(c: dict) -> None:
    if not c.get("embed") or not c.get("enabled") or ST["on"]:
        if not c.get("embed"):
            ST.update(rows=[], model="", why="", stamp=None)
        return

    async def go():
        try:
            await build(c)
        except Exception as e:
            ST["why"] = str(e)[:200] if type(e).__name__ == "ModelError" else f"준비 중 오류 ({type(e).__name__})"
        finally:
            ST["on"] = False
            ST["t"] = time.time()
    ST["on"] = True
    ST["task"] = asyncio.create_task(go())


def _near(v: list[float]) -> dict:
    """카드마다 가장 가까운 글과의 거리. 모델마다 점수 폭이 달라, 이 질문의 평균에서 얼마나 튀는지로 바꿈 (0~1)"""
    best: dict = {}
    tot = 0.0
    rows = ST["rows"]
    for i, w in rows:
        s = _dot(v, w)
        tot += s
        if s > best.get(i, -1.0):
            best[i] = s
    mean = tot / max(1, len(rows))
    return {i: max(0.0, (s - mean) / max(0.05, 1 - mean)) for i, s in best.items()}


async def query(c: dict, q: str) -> dict:
    """{카드 id: 0~1}. 준비가 안 됐거나 실패하면 빈 값 (낱말 검색만 씀)"""
    if not c.get("embed") or ST["model"] != c["embed"] or not ST["rows"]:
        if c.get("embed") and not ST["on"] and time.time() - ST.get("t", 0) > 60:
            start(c)
        return {}
    if ST["stamp"] != K.IDX.stamp and not ST["on"] and time.time() - ST.get("t", 0) > 30:
        start(c)      # 새로 쓴 기록을 뒤에서 넣음. 지금 질문은 있던 것으로 답함
    try:
        v = (await _embed(c, [q], 15))[0]
        if len(v) != len(ST["rows"][0][1]):
            return {}
        return await run_in_threadpool(_near, v)
    except Exception as e:
        print("semantic", type(e).__name__)
        return {}


def state() -> dict:
    return {"model": ST["model"], "on": ST["on"], "n": ST["n"], "total": ST["total"], "why": ST["why"], "rows": len(ST["rows"])}


async def loop() -> None:
    """서버가 켜질 때 한 번 준비"""
    import assist as S
    await asyncio.sleep(5)
    start(S.cfg())


A.EXT_START.append(loop)
