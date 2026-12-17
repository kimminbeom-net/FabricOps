"""FabricOps · 재생 평가 — 과거 로그를 시간 순서대로 다시 흘려 보내며 자체 AI 가 장애를 미리 알아챘는지 채점

실제 운영과 같은 규칙(brain.py 의 징후 학습 · 사전 경고)을 그대로 흉내 냅니다.
 - 시간 순서대로 한 줄씩 읽는다 (미래 정보는 쓰지 않음)
 - 장애 줄을 만나면: 직전에 경고가 나가 있었는지(적중), 몇 분 전에 났는지(예측 시점)를 기록한 뒤에야 그 장애를 학습한다
 - 경고가 났는데 W분 안에 장애가 없으면 헛경보
세 가지 시작 방식: cold(빈 상태에서 온라인 학습) · warm(현재 모델에서 시작해 계속 학습) · frozen(현재 모델 그대로, 학습 없이 시험 = 합성으로 배운 것이 실제 로그에 통하는지)
"""
from __future__ import annotations

import json
import re
import statistics
import time
from collections import defaultdict, deque

import brain as B


def prepare(rows: list[tuple[float, str, str]], label_rx: str) -> list[tuple]:
    """(ts, host, msg) → (ts, host, 패턴 id, 장애 줄인지). 문구 → 패턴 변환은 한 번만 (여러 설정을 빠르게 비교하려고)"""
    lab = re.compile(label_rx, re.I)
    out = []
    for ts, host, msg in sorted(rows, key=lambda r: r[0]):
        tpl = B.template(msg)
        if not tpl:
            continue
        out.append((ts, host, B.tid_of(tpl), bool(lab.search(msg)), tpl))
    return out


tokens = B.tokens


def simulate(evs: list[tuple], window_min: float = 30, thr: float = 0.6, min_support: float = 2, mode: str = "cold", warm: dict | None = None,
             syn_w: float = 0.5, labels: list[dict] | None = None, cooldown_min: float | None = None, feat: bool = True, combine: str = "max", warm_combo: dict | None = None) -> dict:
    w = window_min * 60
    cool = (cooldown_min if cooldown_min is not None else window_min) * 60
    n: dict[str, float] = defaultdict(float)
    hit: dict[str, float] = defaultdict(float)
    tpls: dict[str, str] = {}
    if mode in ("warm", "frozen") and warm:
        for i, x in warm.items():
            n[i] = x.get("n", 0) + syn_w * x.get("syn_n", 0)
            hit[i] = x.get("hit", 0) + syn_w * x.get("syn_hit", 0)
            tpls[i] = x.get("t", "")
    if mode in ("warm", "frozen") and warm_combo:
        for i, x in warm_combo.items():
            n[i] = x.get("n", 0) + syn_w * x.get("syn_n", 0)
            hit[i] = x.get("hit", 0) + syn_w * x.get("syn_hit", 0)
    learn = mode != "frozen"
    q: dict[str, deque] = defaultdict(deque)
    last: dict[tuple, float] = {}
    lastlab: dict[tuple, float] = {}
    lastany: dict[str, float] = defaultdict(lambda: -1e18)
    cool_until: dict[str, float] = defaultdict(lambda: -1e18)
    open_w: dict[str, list] = defaultdict(list)
    active: dict[str, set] = defaultdict(set)
    warns: list[dict] = []
    incs: list[dict] = []
    t0 = t1 = None
    for ts, host, i, is_lab, tpl in evs:
        t0 = ts if t0 is None else t0
        t1 = ts
        tpls.setdefault(i, tpl)
        dq = q[host]
        while dq and ts - dq[0][0] > w:
            dq.popleft()
        if is_lab:
            burst = ts - lastany[host] <= 10
            lastany[host] = ts
            if burst or ts - lastlab.get((host, i), -1e18) <= w:
                lastlab[(host, i)] = ts
                continue
            lastlab[(host, i)] = ts
            ptoks = tokens(dq, skip=i, combos=feat)
            pre = ptoks
            ow = [x for x in open_w[host] if x["hit"] is None and ts - x["t"] <= w]
            lead = None
            if ow:
                for x in ow:
                    x["hit"] = True
                lead = ts - min(x["t"] for x in ow)
            rk = _risk(dq, n, hit, min_support, feat, combine)
            incs.append({"t": ts, "host": host, "tpl": tpl, "detected": bool(ow), "lead": lead, "n_pre": len(pre), "risk_before": rk[0], "top": rk[1]})
            if learn:
                for p in pre:
                    hit[p] += 1
                    n[p] = max(n[p], hit[p])
            continue
        if ts - last.get((host, i), -1e18) > w and learn:
            n[i] += 1
        last[(host, i)] = ts
        dq.append((ts, i))
        if feat and learn:
            toks = tokens(dq, combos=True)
            cur = set(toks)
            for t in cur - active[host]:
                if "#" in t or "+" in t:
                    n[t] += 1
            active[host] = cur
        if ts >= cool_until[host]:
            r, top = _risk(dq, n, hit, min_support, feat, combine)
            if r >= thr and top:
                cool_until[host] = ts + cool
                wr = {"t": ts, "host": host, "risk": r, "top": top, "tpl": " + ".join(tpls.get(p, p) for p in re.split(r"[+#]", top) if p and not p.isdigit())[:300], "hit": None}
                warns.append(wr)
                open_w[host].append(wr)
    span = (t1 - t0) if t0 is not None and t1 is not None else 0
    for x in warns:
        if x["hit"] is None and (t1 - x["t"]) >= w:
            x["hit"] = False
    judged = [x for x in warns if x["hit"] is not None]
    true_w = sum(1 for x in judged if x["hit"])
    false_w = len(judged) - true_w
    det = [x for x in incs if x["detected"]]
    leads = [x["lead"] / 60 for x in det if x["lead"] is not None]
    # 학습 곡선: 장애를 시간 순서로 4등분해서 각 구간의 적중률 (갈수록 오르면 학습이 되고 있다는 뜻)
    q4 = []
    if len(incs) >= 8:
        k = len(incs) // 4
        for a in range(4):
            part = incs[a * k:(a + 1) * k if a < 3 else len(incs)]
            q4.append({"n": len(part), "rate": round(sum(1 for x in part if x["detected"]) / len(part), 3)})
    res = {"incidents": len(incs), "detected": len(det), "rate": round(len(det) / len(incs), 3) if incs else None,
           "lead_median_min": round(statistics.median(leads), 1) if leads else None, "lead_mean_min": round(statistics.mean(leads), 1) if leads else None,
           "warnings": len(warns), "judged": len(judged), "true_warn": true_w, "false_warn": false_w,
           "precision": round(true_w / len(judged), 3) if judged else None,
           "false_per_day": round(false_w / max(span / 86400, 1e-9), 2) if span else None, "span_days": round(span / 86400, 2),
           "curve": q4, "params": {"window_min": window_min, "thr": thr, "min_support": min_support, "mode": mode, "feat": feat, "combine": combine}}
    if labels is not None:
        res["by_scn"], res["independent"] = _by_scn(incs, labels)
    res["_incs"], res["_warns"] = incs, warns
    res["_state"] = {t: {"n": n[t], "hit": hit[t], "t": tpls.get(t, "")} for t in set(n) | set(hit)}
    return res


def _risk(dq, n, hit, min_support, feat=True, combine="max"):
    parts = []
    for t in tokens(dq, combos=feat):
        h = hit.get(t, 0)
        if h >= min_support:
            parts.append(((h + 0.5) / (max(n.get(t, 0), h) + 1.5), t))
    if not parts:
        return 0.0, None
    parts.sort(reverse=True)
    if combine == "max":
        return round(parts[0][0], 3), parts[0][1]
    r = 1.0
    for p, _ in parts:
        r *= 1 - p
    return round(1 - r, 3), parts[0][1]


def _by_scn(incs: list[dict], labels: list[dict]):
    """정답표(생성기/랩 주입)와 장애를 이어서 시나리오별 · 독립 장애(이웃에서 따라 생긴 것 제외)별로 셈"""
    idx = defaultdict(list)
    for l in labels:
        idx[str(l["host"]).lower()].append(l)
    per = defaultdict(lambda: {"n": 0, "det": 0, "leads": []})
    ind = {"n": 0, "det": 0, "leads": []}
    for x in incs:
        lab = next((l for l in idx.get(str(x["host"]).lower(), []) if abs(l["t"] - x["t"]) <= 3), None)
        if not lab:
            continue
        p = per[lab["scn"]]
        p["n"] += 1
        p["det"] += 1 if x["detected"] else 0
        if x["lead"] is not None:
            p["leads"].append(x["lead"] / 60)
        if not lab.get("peer"):
            ind["n"] += 1
            ind["det"] += 1 if x["detected"] else 0
            if x["lead"] is not None:
                ind["leads"].append(x["lead"] / 60)
    out = [{"scn": k, "n": v["n"], "detected": v["det"], "rate": round(v["det"] / v["n"], 3) if v["n"] else None,
            "lead_median_min": round(statistics.median(v["leads"]), 1) if v["leads"] else None} for k, v in per.items()]
    out.sort(key=lambda r: (r["rate"] if r["rate"] is not None else -1))
    return out, {"n": ind["n"], "detected": ind["det"], "rate": round(ind["det"] / ind["n"], 3) if ind["n"] else None,
                 "lead_median_min": round(statistics.median(ind["leads"]), 1) if ind["leads"] else None}


def sweep(evs: list[tuple], window_min: float, min_support: float, mode: str, warm: dict | None, syn_w: float, labels, thrs=(0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9)) -> list[dict]:
    out = []
    for t in thrs:
        r = simulate(evs, window_min, t, min_support, mode, warm, syn_w, labels)
        out.append({"thr": t, "rate": r["rate"], "precision": r["precision"], "false_per_day": r["false_per_day"], "lead_median_min": r["lead_median_min"],
                    "warnings": r["warnings"], "false_warn": r["false_warn"]})
    return out


def rows_from_text(text: str) -> list[tuple[float, str, str]]:
    import datetime as _dt
    year = _dt.datetime.now().year
    rows = []
    for l in text.splitlines()[:400000]:
        p = B.parse_line(l.strip(), year)
        if p:
            rows.append((p[0], p[1], p[2]))
    return rows


def public(res: dict) -> dict:
    """응답에 넣을 수 있게 내부 목록을 요약으로 바꿈"""
    r = {k: v for k, v in res.items() if not k.startswith("_")}
    incs, warns = res.get("_incs", []), res.get("_warns", [])
    r["missed"] = [{"t": x["t"], "host": x["host"], "tpl": x["tpl"][:140], "n_pre": x["n_pre"]} for x in incs if not x["detected"]][:25]
    r["false_samples"] = [{"t": x["t"], "host": x["host"], "risk": x["risk"], "tpl": x.get("tpl", "")[:140]}
                          for x in warns if x["hit"] is False][:25]
    return r
