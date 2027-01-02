"""공식 명령 참고서의 명령 색인: 자주 쓰는 명령 사전(cmds.py)에 없는 드문 명령을 찾을 때만 봄

knowledge/cmdindex/장비.txt 한 줄이 명령 하나.
    @ 주소                    아래 명령이 적힌 공식 문서. pyATS 는 Cisco가 공개한 장비 출력 해석 목록, YANG 은 Cisco가 공개한 설정 모델
    명령 안의 <…>             사용자가 정하는 값이 들어가는 자리
    {치는 곳} 명령 :: 설명     참고서를 읽고 적은 설명. 개념 이름과 약자는 영어 그대로 둠
    {치는 곳} 명령 ~~ 설명     참고서에 설명 글이 없어 명령 이름만 보고 적은 것(대부분 show, clear, debug)
"""
from __future__ import annotations

import math
import re
import threading
from collections import Counter
from pathlib import Path

DIR = Path(__file__).resolve().parent / "knowledge" / "cmdindex"
URL = {"iosxr": "https://www.cisco.com/c/en/us/support/routers/asr-9000-series-aggregation-services-routers/products-command-reference-list.html",
       "mds": "https://www.cisco.com/c/en/us/support/storage-networking/mds-9000-nx-os-san-os-software/products-command-reference-list.html",
       "cucm": "https://www.cisco.com/c/en/us/support/unified-communications/unified-communications-manager-callmanager/products-maintenance-guides-list.html",
       "ftd": "https://www.cisco.com/c/en/us/td/docs/security/firepower/command_ref/b_Command_Reference_for_Firepower_Threat_Defense.html",
       "aci": "https://www.cisco.com/c/en/us/support/cloud-systems-management/application-policy-infrastructure-controller-apic/products-command-reference-list.html",
       "ise": "https://www.cisco.com/c/en/us/support/security/identity-services-engine/products-command-reference-list.html",
       "ucs": "https://www.cisco.com/c/en/us/support/servers-unified-computing/ucs-manager/products-installation-and-configuration-guides-list.html"}
LINE = re.compile(r"(?:\{([^{}]{1,60})\} )?(.{1,120}?) (::|~~) (.{1,160})$")
WARN = re.compile(r"^(?:debug|erase|format|reload|delete|write erase)\b|\b(?:shutdown|zeroize|factory-reset|factory-default)$", re.I)
EXEC = re.compile(r"(?:show|clear|debug|undebug|no debug|test|ping|traceroute|copy|utils|run|config|request|reload|delete|erase|format|dir|monitor|attach|install|archive|verify|more|write|file|set|unset)\b", re.I)
RARE = re.compile(r"드문\s*명령")


class Ent:
    __slots__ = ("os", "cmd", "mode", "desc", "hand", "url", "w", "a", "b", "warn", "key")

    def __init__(self, o, cmd, mode, desc, hand, url):
        self.os, self.cmd, self.mode, self.hand, self.url, self.key = o, cmd, mode, hand, url, ""
        self.warn = desc[0] == "!" or bool(WARN.search(cmd))
        self.desc = desc.lstrip("!")
        self.w = tuple(w for w in cmd.lower().split() if w[0] != "<")
        self.a = self.b = None


class Index:
    def __init__(self):
        self.lock, self.stamp, self.os, self.first, self.df = threading.RLock(), None, {}, {}, {}

    def load(self) -> dict:
        st = tuple((p.name, p.stat().st_mtime_ns) for p in sorted(DIR.glob("*.txt"))) if self.stamp is None else self.stamp      # 켤 때 한 번만 읽음
        if st != self.stamp:
            with self.lock:
                if self.stamp is None:
                    os_, first = {}, {}
                    for p in sorted(DIR.glob("*.txt")):
                        i, url, L = p.stem, "", []
                        for ln in p.read_text(encoding="utf-8").splitlines():
                            if ln.startswith("@"):
                                url = ln[1:].strip()
                            elif ln[:1] != "#" and (m := LINE.match(ln)):
                                e = Ent(i, m[2], m[1] or "", m[4], m[3] == "::", url or URL.get(i, ""))
                                L.append(e)
                                first.setdefault(e.w[0], []).append(e)
                        os_[i] = L
                    self.os, self.first, self.stamp = os_, first, st
        return self.os

    def words(self, i: str, tok) -> list[Ent]:
        """찾기에 쓸 낱말로 나누기. 그 장비를 처음 물었을 때 한 번만"""
        L = self.load().get(i, [])
        if i not in self.df:
            with self.lock:
                if i not in self.df:
                    df: Counter = Counter()
                    for e in L:
                        e.a, e.b = frozenset(tok(e.desc + " " + e.mode.replace("-", " "))), frozenset(tok(e.cmd + " " + e.cmd.replace("-", " ")))
                        df.update(e.a | e.b)
                    self.df[i] = df
        return L


IX = Index()
ORDER = ["iosxe", "nxos", "iosxr", "asa", "ftd", "wlc", "aireos", "sdwan", "mds", "aci", "ucs", "cucm", "ise"]


def _eq(t: str, w: str) -> bool:
    return t == w or len(t) >= 3 and w.startswith(t) or len(w) >= 4 and t.startswith(w) and len(t) - len(w) <= 1


_VAL = re.compile(r"\d|^<|[:/]|^[A-Z][A-Z0-9_\-]+$")
_NAMED = {"vrf", "instance", "context", "name", "policy-map", "class-map", "profile", "location"}      # 바로 뒤에 사용자가 지은 이름이 오는 낱말


def exact(T: list[str], os_: list[str]) -> list[Ent]:
    """친 명령과 낱말이 차례로 모두 맞는 것. 낱말이 많이 맞은 것부터"""
    if not T:
        return []
    IX.load()
    t0, out = T[0].lower(), []
    for w0, L in ([(t0, IX.first[t0])] if t0 in IX.first else [(w, x) for w, x in IX.first.items() if len(t0) >= 3 and w.startswith(t0)]):
        for e in L:
            if len(e.w) > len(T):
                continue
            j = 1
            for k in range(1, len(T)):
                if j < len(e.w) and _eq(T[k].lower(), e.w[j]):
                    j += 1
                elif not _VAL.search(T[k]) and T[k - 1].lower() not in _NAMED and not (T[k].lower() in ("active", "standby") and T[k - 1].lower() == "switch"):
                    break
            else:
                if j == len(e.w):
                    out.append((0 if len(T) == j and all(t.lower() == w for t, w in zip(T, e.w)) else 1, -j, 0 if e.os in os_ else 1 + (ORDER.index(e.os) if e.os in ORDER else 99), not e.hand, e))
    out.sort(key=lambda x: x[:4])
    return [x[4] for x in out]


def starts(T: list[str], os_: list[str]) -> list[Ent]:
    """친 말로 시작하는 더 긴 명령"""
    IX.load()
    t0 = T[0].lower()
    L = IX.first.get(t0) or [e for w, x in IX.first.items() if len(t0) >= 3 and w.startswith(t0) for e in x]
    out = [e for e in L if len(e.w) > len(T) and (not os_ or e.os in os_) and all(_eq(t.lower(), w) for t, w in zip(T, e.w))]
    i = os_[0] if os_ else min((e.os for e in out), key=lambda o: ORDER.index(o) if o in ORDER else 99, default="")
    return [e for e in out if e.os == i]


def search(want: list[str], i: str, tok, n: int = 200) -> list[tuple[float, Ent]]:
    """묻는 낱말이 모두 든 명령. 군말이 적은 것부터"""
    L = IX.words(i, tok)
    df, N = IX.df.get(i, {}), len(L) or 1
    ws = set(want)
    if not ws or any(not df.get(w) for w in ws):
        return []
    rare = min(ws, key=lambda w: df[w])
    out = []
    for e in L:
        if rare not in e.a and rare not in e.b or not all(w in e.a or w in e.b for w in ws):
            continue
        out.append((sum(math.log(1 + N / df[w]) for w in ws) / (2 + len(e.a) + len(e.w)) + (0.1 if e.hand else 0) + 0.15 * sum(w in e.b for w in ws) / len(ws) - (0.2 if len(e.w) == 1 and not all(w in e.b for w in ws) else 0), e))
    out.sort(key=lambda x: (-round(x[0], 4), len(x[1].cmd)))
    return out[:n]


def line(e: Ent) -> str:
    tag = ("[!]" if e.warn else "") + (f"[{e.mode}]" if e.mode and e.mode not in ("c", "if") else "[포트 설정]" if e.mode == "if" else "")
    return f"`{e.cmd}` :: {tag + ' ' if tag else ''}{e.desc}"


def ref(e: Ent) -> dict:
    return {"t": "Cisco pyATS 명령 목록" if "genieparser" in e.url else "Cisco 설정 모델(YANG)" if "YangModels" in e.url else "Cisco 공식 명령 참고서", "u": e.url} if e.url else {}


def place(e: Ent) -> str:
    if not e.mode and not EXEC.match(e.cmd):
        return "참고서에 자리가 따로 적혀 있지 않습니다. 아래 공식 문서에서 확인하세요."
    return {"": "관리자 모드(# 화면)", "c": "설정 모드", "if": "포트 설정 자리"}.get(e.mode, f"`{e.mode}` 자리")


NOTE = "참고서에 이름만 있어 이름을 보고 적은 설명이 섞여 있습니다. 옵션은 `?` 나 아래 공식 문서에서 확인하세요."


def stats() -> dict:
    return {i: len(L) for i, L in IX.load().items()}
