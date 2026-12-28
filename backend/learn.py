"""FabricOps · 사내 AI: 모르는 말 바로 배우기.

- 더 쉽게: 처음 듣는 사람에게 하는 설명 (knowledge/easy.txt)
- 먼저 알 것: 이 기술을 알려면 먼저 봐야 할 설명서를 쉬운 것부터 차례로
- 말 풀이: 방금 본 답에 나온 용어를 한 줄씩
모두 정해 둔 글이라 모델을 부르지 않는다.
"""
from __future__ import annotations

import re

import askbox as AB
import kb as K

FILE = K.KDIR / "easy.txt"
_MEM: dict = {"t": 0.0, "d": {}, "of": None, "rx": None, "w": {}}
EASY = re.compile(r"(?:더|좀|아주|제일|완전)?\s*쉽게(?:\s*(?:좀|다시|한\s*번))?\s*(?:설명|알려|말|풀|가르)|쉬운\s*말|비유(?:로|해|를)|초등\s*학생|유치원|아이한테|너무\s*어려|어려워(?:요)?[\s?.!]*$|이해(?:가|를)?\s*(?:잘|하나도|전혀)?\s*(?:안\s*(?:돼|되|가)|못\s*하)", re.I)
PRE = re.compile(r"먼저\s*(?:알아야|알\s*(?:것|거|면)|배워야|배울|공부|봐야\s*(?:할|하는)\s*(?:것|거|기술|개념))|선행\s*(?:지식|학습)|(?:뭐|무엇|무얼|어떤\s*(?:것|걸))\s*(?:부터|를\s*먼저|을\s*먼저)\s*(?:알아|배워|공부|이해)|(?:공부|배우는|학습)\s*(?:하는\s*)?순서|기초부터", re.I)
WORDS = re.compile(r"(?:말|용어|단어)\s*(?:풀이|뜻\s*(?:풀이|정리|좀|다))|(?:모르는|어려운)\s*(?:말|용어|단어)", re.I)
_JOSA = ("이", "가", "은", "는", "을", "를", "의", "에 대해", "에 대해서", "에대해", "에대해서", "이란", "란")
_ASK = tuple("알려면 배우려면 공부하려면 이해하려면 설명 줘 주세요 좀 더 다시 한번 요 것 거 게 이 은 뭐야 뭔지 있어 있나 할까 하나 되나 해야 해 돼 야 걸 를 을".split()) + ("한 번",)
_ASKX = ("알려", "말해", "풀어", "가르쳐")      # 뒤에 무엇이 붙어도 됨: '알려주세요'


def _cut(s: str) -> str:
    """'OSPF 에 대해 좀 더 알려줘' → 'OSPF'. 묻는 말을 뒤에서부터 한 번만 훑어 뗌. 빈칸은 하나로 줄인 글이어야 함.
    한 정규식으로 하면 '해야' 를 '해'+'야' 로도 볼 수 있어, 길게 되풀이한 글에서 멈춤"""
    n, e = len(s), len(s.rstrip(" ?.!"))
    ok = [False] * e + [True] * (n + 1 - e)      # ok[i]: i 부터 끝까지가 모두 묻는 말
    for i in range(e - 1, -1, -1):
        ok[i] = any(ok[i + len(t)] for t in _ASK if s.startswith(t, i))
        if not ok[i] and (t := next((t for t in _ASKX if s.startswith(t, i)), "")):
            r = s.find(" ", i)
            ok[i] = any(ok[i + len(t):(n if r < 0 else r) + 1])
    for i in range(n + 1):
        for j in (i, *(i + len(t) for t in _JOSA if s.startswith(t, i))):
            if ok[j] or s[j:j + 1] == " " and ok[j + 1]:
                return s[:i]
    return s


_MODE = re.compile("(?:" + "|".join(x.pattern.replace("[\\s?.!]*$", "") for x in (EASY, PRE, WORDS)) + r")\S*|너무", re.I)


def easy() -> dict:
    """설명서 이름 → (먼저 알 것, 쉬운 설명)"""
    t = FILE.stat().st_mtime
    if _MEM["t"] != t:
        d = {}
        for ln in FILE.read_text(encoding="utf-8").splitlines():
            if ln.strip() and ln[0] != "#":
                a, b, c = (x.strip() for x in ln.split(" | ", 2))
                d["base:gd-" + a] = (["base:gd-" + x for x in b.split() if x != "-"], c)
        _MEM.update(t=t, d=d)
    return _MEM["d"]


def _by() -> dict:
    K.IDX.build()
    return {it["id"]: it for it in K.IDX.base_cache[1]}


def path(i: str) -> list[str]:
    """먼저 알 것을 쉬운 것부터 차례로. 자기 자신은 뺌"""
    E, out = easy(), []

    def go(x: str, depth: int):
        for p in E.get(x, ([], ""))[0]:
            if p not in out and depth < 6:
                go(p, depth + 1)
                if p not in out:
                    out.append(p)
    go(i, 0)
    return out


def topic(q: str, last: str = "") -> str:
    """무엇을 묻는지. 질문에 기술 이름이 있으면 그것, 없으면 방금 본 답"""
    by = _by()
    q = " ".join(rx_.sub(" ", x) for x in [q] for rx_ in [_MODE])
    q = _cut(K.flat(q)).strip()
    if any(not re.match(r"풀이|나온|나오|용어|단어|내용|카드|뜻|답변|기술|개념|공부|순서|기초|여기", w) for w in AB.words(q)):
        i, _ = K.guide(q + " 뭐야", K.IDX.items)
        return i
    return last if last in by else "?"


def near(i: str) -> str:
    """카드에 가장 가까운 설명서: 제목에 이름이 나오는 것 가운데 가장 긴 이름"""
    by = _by()
    it = by.get(i)
    if not it:
        return ""
    if i in easy():
        return i
    if i.startswith("base:wd-"):
        return next((g for x in it.get("more", []) if (g := "base:" + x) in easy()), "")
    best, n = "", 0
    for g in easy():
        for _, w, rx in by[g]["gn"] if g in by else []:
            if w > n and rx.search(it["title"]):
                best, n = g, w
    return best


def _terms():
    """글에서 찾을 용어들. 긴 이름부터"""
    by = _by()
    if _MEM["of"] is not K.IDX.base_cache:
        w = {}
        for i, it in by.items():
            if i.startswith(("base:wd-", "base:gd-")):
                for x in it["keys"].split(","):
                    x = x.strip()
                    if len(x) > 1 and not re.fullmatch(r"[가-힣]{2}|\d+", x):      # 두 글자 한글('서버', '세션')은 어디에나 나와서 뺌
                        k = x.lower()
                        if k not in w or i.startswith("base:wd-") and w[k].startswith("base:gd-") and it["title"].lower() == k:
                            w[k] = i
        L = sorted(w, key=len, reverse=True)
        en, ko = [re.escape(x) for x in L if x[-1].isascii()], [re.escape(x) for x in L if not x[-1].isascii()]
        rx = re.compile(r"(?<![A-Za-z0-9가-힣/._-])(?:(" + "|".join(ko) + r")|(" + "|".join(en) + r")(?![A-Za-z0-9/_-]|\.\w))", re.I)
        _MEM.update(of=K.IDX.base_cache, rx=rx, w=w)
    return _MEM["rx"], _MEM["w"]


def names() -> list[str]:
    """화면이 답에서 밑줄 그을 용어 이름들"""
    return sorted(_terms()[1])


def known() -> list[str]:
    """뜻을 보여 줄 수 있는 이름 모두(회사 용어 사전 포함). 소문자"""
    return names() + [K.flat(a).lower() for a, _ in K.glossary()]


def term(w: str) -> dict | None:
    """용어 하나의 짧은 뜻"""
    by = _by()
    i = _terms()[1].get(K.flat(w).lower())
    if not i:
        g = next(((a, b) for a, b in K.glossary() if a.lower() == K.flat(w).lower()), None)
        return {"t": g[0], "a": g[1], "b": "", "q": ""} if g else None
    it = by[i]
    a = it["sec"][0][1].strip().split("\n")[0] if it["sec"] else ""
    b = easy()[i][1] if i in easy() else next((y for x, y in it["sec"] if x == "실무에서"), "").strip().split("\n")[0]
    return {"t": it["title"], "a": a, "b": b, "q": f"{it['title']} 설명해줘"}


def found(text: str, skip: str = "", most: int = 12) -> list[dict]:
    """글에 나온 용어. 나온 순서대로, 같은 것은 한 번만"""
    rx, w = _terms()
    text = re.sub(r"```.*?```|`[^`\n]*`", " ", text, flags=re.S)
    out, seen = [], {skip}
    for m in rx.finditer(text):
        i = w[m[0].lower()]
        if i not in seen:
            seen.add(i)
            if t := term(m[0]):
                out.append(t)
            if len(out) >= most:
                break
    return out


def _chip(i: str, by: dict) -> dict:
    return {"t": by[i]["title"], "q": f"{by[i]['title']} 설명해줘"}


def answer(q: str, last: str = "", text: str = "") -> dict | None:
    """'더 쉽게', '먼저 알아야 할 것', '말 풀이'. 해당하지 않으면 None"""
    q = K.flat(q)
    if len(q) > 80:
        return None
    mode = "words" if WORDS.search(q) else "pre" if PRE.search(q) else "easy" if EASY.search(q) else ""
    if not mode:
        return None
    by = _by()
    i = topic(q, last)
    if i == "?":      # 무엇을 가리키는지 알 수 없음
        ex = ["OSPF", "VLAN", "NAT", "방화벽", "도커"]
        return {"title": "무엇을 설명해 드릴까요?", "md": "기술이나 용어 이름을 함께 적어 주세요. 예: `VLAN 쉽게 설명해줘`, `VXLAN 배우려면 뭐부터 알아야 해`", "opts": [{"t": x, "q": f"{x} 쉽게 설명해줘"} for x in ex], "id": ""}
    if not i:
        return None
    t = by[i]["title"]
    if mode == "words":
        L = found(text or by[i]["text"], i)
        if not L:
            return {"title": f"{t}: 말 풀이", "md": "이 답에서 따로 풀이할 용어를 찾지 못했습니다. 궁금한 말을 적어 주시면 그 뜻을 알려 드립니다.", "opts": [], "id": i}
        return {"title": f"{t}: 나온 말 풀이", "md": "\n".join(f"- **{x['t']}:** {x['a']}" for x in L), "opts": [{"t": x["t"], "q": x["q"]} for x in L[:8] if x["q"]], "id": i}
    g = near(i)
    if not g:
        return None if last != i else {"title": f"{t}: 말 풀이", "md": "이 카드는 쉬운 설명을 따로 적어 두지 않았습니다. 대신 나온 말을 풀어 드립니다.\n" + "\n".join(f"- **{x['t']}:** {x['a']}" for x in found(text or by[i]["text"], i)), "opts": [], "id": i}
    P, e = path(g), easy()[g][1]
    gt = by[g]["title"]
    if mode == "pre":
        if not P:
            return {"title": f"{gt}: 먼저 알 것", "md": f"{gt}은(는) 따로 먼저 배울 것 없이 바로 시작해도 되는 주제입니다.\n#### 쉽게 말하면\n{e}", "opts": [_chip(g, by)], "id": g}
        md = [f"아래를 위에서부터 차례로 보면 {gt}을(를) 이해하기 쉽습니다. 이미 아는 것은 건너뛰세요."]
        md += [f"{n}. **{by[p]['title']}:** {easy()[p][1]}" for n, p in enumerate(P, 1)]
        md += [f"{len(P) + 1}. **{gt}:** {e}"]
        return {"title": f"{gt}: 먼저 알 것", "md": _fix("\n".join(md), gt), "opts": [_chip(p, by) for p in [*P, g]], "id": g}
    first = by[g]["sec"][0][1].strip()
    md = [e] if g == i else [f"이 카드의 바탕이 되는 {gt}부터 쉽게 설명하겠습니다.", e]
    md += ["#### 조금 더 정확하게", first]
    if P:
        md += ["#### 먼저 알면 좋은 것", *(f"- **{by[p]['title']}:** {easy()[p][1]}" for p in easy()[g][0])]
    return {"title": f"{gt}: 쉬운 설명", "md": "\n".join(md), "opts": [{"t": f"{gt} 자세히", "q": f"{gt} 설명해줘"}] + [_chip(p, by) for p in easy()[g][0]], "id": g}


def _fix(s: str, w: str) -> str:
    c = w[-1]
    if c == ")":
        c = re.sub(r"\([^)]*\)$", "", w).strip()[-1:]
    f = (ord(c) - 0xAC00) % 28 > 0 if "가" <= c <= "힣" else c.lower() in "lmnr1360780"
    return s.replace("은(는)", "은" if f else "는").replace("을(를)", "을" if f else "를")
