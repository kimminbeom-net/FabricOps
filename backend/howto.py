"""FabricOps AI · 버튼 길 안내

"백업은 어디서 해?" 같은 질문은 모델에게 맡기지 않고 knowledge/howto.json 의 순서를 그대로 보여 준다 (없는 버튼을 지어내지 않게).
화면은 그 메뉴로 이동해 눌러야 할 버튼을 표시만 한다. 버튼을 대신 누르지 않는다.
모든 안내의 버튼이 실제로 있는지는 tests/howto_e2e.py 가 확인한다.
"""
from __future__ import annotations

import json
import math
import re
from collections import Counter

import kb as K

ASK = re.compile(r"려면|려고|꺼|어디|어떻게|어케|방법|버튼|눌러|누르|하려면|하고\s*싶|싶어|메뉴|들어가|켜|끄|바꿔|바꾸|바꾸려|만들|추가|등록|보려면|볼\s*수|보고\s*싶|보여|하는\s*법|할\s*수|가능|설정하|찾아|확인하려|내보내|가져오")
WHERE = re.compile(r"어디|버튼|메뉴|어느\s*화면|눌러|누르")
FILL = re.compile(r"설정해|설정하나요|어디서|어디에서|어디에|어디|어떻게|어케|방법|버튼|눌러야|눌러|누르면|누르|하려면|하고\s*싶어?|싶은데|싶어|메뉴|해야\s*해|해야\s*돼|해야\s*하|되나요|되나|하는\s*법|하는|할\s*수\s*있어|할\s*수|있어|있나|가능해|가능|알려\s*줘|보여\s*줘|기능|화면|좀|이\s*앱|여기서|에서|으로|하나요|하지|해\?|돼\?")
# 장비 명령 · 프로토콜 질문은 길 안내가 아님
TECH = re.compile(r"(?<![a-z])(ospf|bgp|eigrp|hsrp|vrrp|stp|vpc|lacp|acl|nat|ipsec|dmvpn|mtu|vtp|bfd|qos|trunk|interface|router|conf|ntp|mpls|vxlan|evpn|vmfs|vmotion|esxi|vsphere|nsx)", re.I)
JOSA = re.compile(r"(?<=[가-힣]{2})(은|는|이|가|을|를|에|도|만|로|의|한테|에게|부터|까지)(?=\s|$|[?!.,])")
ONE = [(re.compile(r"(?<![가-힣])핑(?![가-힣])|(?<![가-힣])핑(?=을|은|\s)"), " ping "), (re.compile(r"(?<![가-힣])랙(?![가-힣])|(?<![가-힣])랙(?=을|은|에|이|\s)"), " rack ")]
_C: dict = {}


def _norm(s: str) -> str:
    for rx, rp in ONE:
        s = rx.sub(rp, s)
    return JOSA.sub("", s)


def _load():
    if not _C:
        G = json.loads((K.KDIR / "howto.json").read_text(encoding="utf-8"))
        tf = []
        for x in G:
            t = Counter(K.toks(_norm(x["title"])))
            for w in K.toks(x["keys"]):
                t[w] += 1
            tf.append(t)
        df = Counter()
        for t in tf:
            df.update(t.keys())
        _C.update(G=G, tf=tf, df=df)
    return _C


def text(h: dict) -> str:
    """안내 하나의 글. 질문의 낱말이 여기 있는지 볼 때 씀"""
    return " ".join([h["title"], h["keys"], *h["steps"]])


def find(q: str, k: int = 3) -> list[dict]:
    """[{…, sure: 모델을 거치지 않고 바로 안내해도 되는지}]"""
    c = _load()
    core = _norm(FILL.sub(" ", _norm(q)))
    ws = set(K.toks(core))
    if not ws:
        return []
    N = len(c["G"])
    idf = {w: math.log(1 + (N - c["df"].get(w, 0) + 0.5) / (c["df"].get(w, 0) + 0.5)) for w in ws}
    tot = sum(idf.values()) or 1
    out = []
    for x, t in zip(c["G"], c["tf"]):
        hit = [w for w in ws if w in t]
        if not hit:
            continue
        cov = sum(idf[w] for w in hit) / tot
        dens = sum(idf[w] * (1 + 0.25 * (t[w] > 1)) for w in hit) / math.sqrt(8 + sum(t.values()))
        out.append((cov * 0.75 + min(1.0, dens / 3) * 0.25, cov, x))
    out.sort(key=lambda r: -r[0])
    if not out:
        return []
    ask, tech = bool(ASK.search(q)), bool(TECH.search(q))
    if not ask:
        return []
    best, need = out[0], 0.7 if tech else 0.3 if WHERE.search(q) else 0.39      # '어디서' · '버튼'은 앱 사용법을 묻는 말
    sure = best[1] >= need
    near = [r for r in out[:k] if r[0] >= best[0] * (0.88 if sure else 0.75) and r[1] >= need * 0.75]      # 비슷한 기능이 여럿이면 골라 볼 수 있게 함께
    return [{**x, "score": round(s_, 3), "cov": round(cov, 3), "sure": sure} for s_, cov, x in near]
