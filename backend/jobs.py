"""FabricOps · 오래 걸리는 작업(정기점검 · 정보 수집 · 방문 상태 저장)을 뒤에서 실행하고 진행 상황을 알려 줌.
화면을 닫아도 계속 돌고, 다시 열면 이어서 보인다. 프로그램을 끄면 멈춘다(정기점검은 끝난 장비까지 저장)."""
from __future__ import annotations

import asyncio
import time
import uuid

from fastapi import APIRouter, HTTPException, Request

import app as A
import sites as F

router = APIRouter()
JOBS: dict[str, dict] = {}
PAR = 6                                                # 한꺼번에 접속하는 장비 수


def running(kind: str, tid: str) -> dict | None:
    return next((j for j in JOBS.values() if j["kind"] == kind and j["tid"] == tid and j["state"] == "run"), None)


def pub(j: dict | None) -> dict | None:
    return {k: v for k, v in j.items() if not k.startswith("_")} if j else None


def start(kind: str, tid: str, user: str, nodes: list[dict], each, finish) -> dict:
    """each(장비) 를 여러 대 동시에, 다 끝나면 finish(작업) 의 값을 결과로. 같은 토폴로지에서 같은 작업은 하나만"""
    if running(kind, tid):
        raise HTTPException(409, "이미 진행 중입니다. 끝난 뒤 다시 하세요")
    for k in [k for k, j in JOBS.items() if j["state"] != "run" and time.time() - j["_end"] > 3600]:
        JOBS.pop(k, None)
    j = {"id": uuid.uuid4().hex[:12], "kind": kind, "tid": tid, "by": user, "t": A.now_iso(), "total": len(nodes), "done": 0, "fail": 0, "cur": [], "state": "run", "res": None, "err": "", "_stop": False, "_end": 0.0}
    JOBS[j["id"]] = j

    async def main():
        sem = asyncio.Semaphore(PAR)

        async def one(n):
            async with sem:
                if j["_stop"]:
                    return
                try:
                    F.gate(tid)                        # 노트북을 다른 망에 꽂으면 남은 장비에는 접속하지 않음
                except HTTPException as e:
                    j["_stop"], j["err"] = True, str(e.detail)
                    return
                j["cur"].append(n["name"])
                try:
                    if await asyncio.wait_for(each(n), 420) is False:
                        j["fail"] += 1
                except Exception as e:                 # 장비 하나가 잘못돼도 나머지는 계속
                    j["fail"] += 1
                    print("job", kind, n.get("name"), type(e).__name__, str(e)[:200])
                finally:
                    j["cur"].remove(n["name"])
                    j["done"] += 1
        try:
            await asyncio.gather(*(one(n) for n in nodes))
            r = finish(j)
            j["res"] = await r if asyncio.iscoroutine(r) else r
            j["state"] = "stop" if j["_stop"] else "done"
        except Exception as e:
            j["state"], j["err"] = "err", str(getattr(e, "detail", e))[:300]
            print("job", kind, type(e).__name__, str(e)[:300])
        finally:
            j["_end"], j["cur"] = time.time(), []
    j["_task"] = asyncio.create_task(main())
    return pub(j)


def _get(jid: str) -> dict:
    j = JOBS.get(jid)
    if not j:
        raise HTTPException(404, "끝났거나 없는 작업입니다")
    F.check_topo_access(j["tid"])
    return j


@router.get("/api/jobs/{jid}")
async def job_get(jid: str, req: Request):
    A.need(req, "operator")
    return pub(_get(jid))


@router.post("/api/jobs/{jid}/stop")
async def job_stop(jid: str, req: Request):
    """지금 접속 중인 장비까지만 하고 멈춤"""
    A.need(req, "operator")
    j = _get(jid)
    j["_stop"] = True
    return pub(j)
