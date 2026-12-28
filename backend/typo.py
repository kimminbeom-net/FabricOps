"""FabricOps · 사내 AI: 질문의 오타 알아듣기.

- 자료 어디에도 없는 낱말만 고침. 자료에 한 번이라도 나오는 말, 숫자가 섞인 이름(HQ-CORE-01), 장비 이름은 그대로 둠
- 우리말은 자모로 풀어 견줌: 이더체널 → 이더채널, 명렁어 → 명령어
- 영문은 글자 하나가 빠지거나 바뀌거나 자리가 바뀐 것: valn → vlan, trunck → trunk
- 한영 전환을 잊은 것: ㅠ헤 → bgp, audfuddj → 명령어
- 무엇을 무엇으로 알아들었는지 늘 화면에 보여 줌. 비슷한 후보가 둘이면 고치지 않음
"""
from __future__ import annotations

import re
import threading
from collections import Counter, defaultdict

import cmds as C
import kb as K

CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
JONG = ["", *"ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"]
# 두벌식 자판
KEY = dict(zip("rRseEfaqQtTdwWczxvgkoiOjpuPhynbml", "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎㅏㅐㅑㅒㅓㅔㅕㅖㅗㅛㅜㅠㅡㅣ"))
YEK = {v: k for k, v in KEY.items()}
MIX = {"ㅘ": "ㅗㅏ", "ㅙ": "ㅗㅐ", "ㅚ": "ㅗㅣ", "ㅝ": "ㅜㅓ", "ㅞ": "ㅜㅔ", "ㅟ": "ㅜㅣ", "ㅢ": "ㅡㅣ",
       "ㄳ": "ㄱㅅ", "ㄵ": "ㄴㅈ", "ㄶ": "ㄴㅎ", "ㄺ": "ㄹㄱ", "ㄻ": "ㄹㅁ", "ㄼ": "ㄹㅂ", "ㄽ": "ㄹㅅ", "ㄾ": "ㄹㅌ", "ㄿ": "ㄹㅍ", "ㅀ": "ㄹㅎ", "ㅄ": "ㅂㅅ"}
XIM = {v: k for k, v in MIX.items()}


def jamo(s: str) -> str:
    """'명령' → 'ㅁㅕㅇㄹㅕㅇ'"""
    out = []
    for c in s:
        n = ord(c) - 0xAC00
        out.append(CHO[n // 588] + JUNG[n % 588 // 28] + JONG[n % 28] if 0 <= n < 11172 else c)
    return "".join(out)


def to_eng(s: str) -> str:
    """한글 자판으로 친 영문: 'ㅠ헤' → 'bgp'"""
    return "".join(YEK.get(y, "") for x in jamo(s) for y in MIX.get(x, x))


def to_kor(s: str) -> str:
    """영문 자판으로 친 한글: 'audfuddj' → '명령어'. 한글이 되지 않으면 빈 글자"""
    s = "".join(c if c in "RQWTEOP" else c.lower() for c in s)
    J = [KEY.get(c, "") for c in s]
    if not all(J):
        return ""
    out, i = [], 0
    while i < len(J):
        if J[i] not in CHO or i + 1 >= len(J) or J[i + 1] not in JUNG:
            return ""
        c, v, i = J[i], J[i + 1], i + 2
        if i < len(J) and (x := XIM.get(v + J[i])) and x in JUNG:
            v, i = x, i + 1
        t = ""
        if i < len(J) and J[i] in JONG[1:] and not (i + 1 < len(J) and J[i + 1] in JUNG):
            t, i = J[i], i + 1
            if i < len(J) and (x := XIM.get(t + J[i])) and x in JONG and not (i + 1 < len(J) and J[i + 1] in JUNG):
                t, i = x, i + 1
        out.append(chr(0xAC00 + CHO.index(c) * 588 + JUNG.index(v) * 28 + JONG.index(t)))
    return "".join(out)


def gap(a: str, b: str, most: int) -> int:
    """글자가 빠지거나 끼거나 바뀌거나 이웃끼리 자리가 바뀐 횟수. most 를 넘으면 most + 1"""
    if abs(len(a) - len(b)) > most:
        return most + 1
    p2: list = []
    p = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        n = [i]
        for j, y in enumerate(b, 1):
            v = min(p[j] + 1, n[j - 1] + 1, p[j - 1] + (x != y))
            if i > 1 and j > 1 and x == b[j - 2] and a[i - 2] == y:
                v = min(v, p2[j - 2] + 1)
            n.append(v)
        if min(n) > most:
            return most + 1
        p2, p = p, n
    return p[-1]


# 자주 틀리는 말투. 앞뒤가 다른 낱말이면 건드리지 않음 ('모임', '모듈', '머신')
_SAY = [(re.compile(r), b) for r, b in (
    (r"(?<![가-힣])[머모](?=(?:야|얌|였|더라|예요|에요|냐|길래|임\?|죠|지(?![가-힣]))|하는|하냐|라고)", "뭐"),
    (r"(?<![가-힣])뭐(?=얌(?![가-힣]))얌", "뭐야"), (r"(?<![가-힣])(?:무야|뭥미|뭬야)(?![가-힣])", "뭐야"),
    (r"어떻해|어뜨케|어뜩해|어떻케|어똫게|어떢게|어떠케|어떠캐|어떡게", "어떻게"), (r"됬", "됐"), (r"않(?= ?(?:돼|되|됨|됐|된|붙|올라|떠|뜨|나와|나오|열|켜|보여|보이))", "안"),
    (r"(?:갈켜|갈쳐|알켜|알랴|가르켜|갈으쳐)(?= ?(?:줘|주|줄|죠|조))", "알려"), (r"알려 ?(?:죠|조|져|줭|쥬|주셈)(?![가-힣])", "알려줘"), (r"보여 ?(?:죠|조|져|줭)(?![가-힣])", "보여줘"), (r"해 ?(?:죠|줭)(?![가-힣])", "해줘"))]
_LONE = re.compile(r"(?<=[가-힣])[ㄱ-ㅎㅏ-ㅣ]+(?=[가-힣]|(?![ㄱ-ㅎㅏ-ㅣ]))|[ㄱ-ㅎㅏ-ㅣ]+(?=[가-힣])")
_TOK = re.compile(r"[A-Za-z][A-Za-z0-9_.\-/]*|[가-힣ㄱ-ㅎㅏ-ㅣ]+")
_ENDS = re.compile(r"(?:이라는|이란|에서의|에서는|에서|에는|에게|으로|이랑|하고|까지|부터|이나|이야|이지|처럼|보다|마다|이|가|은|는|을|를|의|에|로|와|과|랑|도|만|란|나|야|요|좀)$")
_JOSA = "이 가 은 는 을 를 의 에 로 으로 에서 과 와 도".split()
_ASK = ("명령어 인터페이스 알려줘 설명해줘 보여줘 가르쳐줘 정리해줘 만들어줘 해주세요 알려주세요 설정방법 어떻게 네트워크 라우터 스위치 게이트웨이 방화벽 이중화 트러블슈팅 업그레이드 초기화 비밀번호 서브넷마스크 브로드캐스트 "
        "멀티캐스트 패스워드 케이블 컨트롤러 액세스포인트 포트포워딩 로드밸런서 데이터센터 대역폭 트래픽 콘솔케이블").split()


class Words:
    """자료에 나오는 낱말과, 고칠 때 후보가 되는 기술 낱말"""

    def __init__(self):
        self.stamp, self.lock = None, threading.Lock()
        self.ko: set = set()
        self.en: set = set()
        self.kt: dict = {}
        self.et: dict = {}

    def load(self) -> "Words":
        K.IDX.build()
        I = K.IDX.items
        st = (id(I), len(I))
        if st == self.stamp:
            return self
        with self.lock:
            if st != self.stamp:
                self._read(I)
                self.stamp = st
        return self

    def _read(self, I: list) -> None:
        raw, en, name = Counter(), Counter(), Counter()
        rk, re_ = re.compile(r"[가-힣]{2,}"), re.compile(r"[a-z][a-z0-9]+")

        def eat(t: str):
            raw.update(rk.findall(t))
            en.update(re_.findall(t.lower()))
        for x in I:
            hd = x["title"] + " " + (x.get("keys") or "")
            eat(hd + " " + x["text"])
            if x["kind"] == "base":
                name.update({*rk.findall(hd), *re_.findall(hd.lower())})
        for f in (K.KDIR / "words.txt", K.KDIR / "asks.txt", K.KDIR / "howto.json", K.KDIR / "glossary.txt", K.KDIR / "ko_en.txt", C.DIR / "ways.map", C.DIR / "notes.map"):
            if f.exists():
                eat(f.read_text(encoding="utf-8"))
        for o in C.BOOK.load().values():
            for a in (*o["al"], o["name"], *(t["title"] + " " + t["words"] for t in o["topics"].values())):
                eat(a)
                name.update({y: 2 for y in {*rk.findall(a), *re_.findall(a.lower())}})
            for r in o["rows"]:
                eat(r.desc)
                en.update(re_.findall(r.cmd.lower()))
        ko = Counter(raw)
        for x, n in raw.items():
            if (y := _ENDS.sub("", x)) != x and len(y) > 1:
                ko[y] += n
        for x in [x for x in name if x[0] >= "가"]:
            if len(y := _ENDS.sub("", x)) > 2 and y != x:
                name[y] += name.pop(x)
        for w in _ASK:
            ko[w] += 50
            name[w] += 50
        self.ko, self.en = set(ko), set(en)
        # 후보: 제목이나 부르는 이름에 나오는 낱말. 우리말은 세 글자부터, 영문은 세 글자부터(숫자 없는 것)
        self.kt, self.et = defaultdict(list), defaultdict(list)
        sure = {y for x in I if x["kind"] == "base" and x.get("sec") for y in rk.findall(x.get("keys") or "")} | {y for o in C.BOOK.os.values() for a in o["al"] for y in rk.findall(a)} | set(_ASK)
        for w, n in name.items():
            if w in ("반이중", "전이중"):      # 뜻이 반대라 잘못 고치면 위험
                continue
            if w[0] >= "가":
                # 조사가 두 가지 넘게 붙어 쓰이면 이름씨 ('명령어를 · 명령어가'). '들어오는', '점검할' 은 아님
                if len(w) >= 3 and (w in sure or sum(w + j in raw for j in _JOSA) >= 2) and not (w not in sure and w[-1] in "이가은는을를의에로와과도만한할된될함됨면고지게" and w[:-1] in ko):
                    self.kt[len(w)].append((w, n * 3 + ko[w]))
            elif len(w) >= 3 and w.isalpha() and en[w] >= 3:
                self.et[len(w)].append((w, n * 3 + en[w]))
        self.star = {y for x in I if x["kind"] == "base" and x.get("sec") for y in re_.findall((x.get("keys") or "").lower())} | {y for o in C.BOOK.os.values() for a in o["al"] for y in re_.findall(a.lower())}
        self.ew = {w for L in self.et.values() for w, _ in L}
        self.kw = {w for L in self.kt.values() for w, _ in L} | {w for w in ko if len(w) == 2 and ko[w] >= 5} | {"뭐야", "알려줘"}


W = Words()


def _best(L: list) -> str:
    """(차이, 자주 쓰는 정도, 낱말) 가운데 하나. 비슷한 후보가 둘이면 빈 글자"""
    if not L:
        return ""
    L.sort(key=lambda x: (x[0], -x[1]))
    if len(L) > 1 and L[1][0] == L[0][0] and L[1][1] * 4 > L[0][1]:
        return ""
    return L[0][2]


def _eng(w: str) -> str:
    s, n = w.lower(), len(w)
    if n < 3 or s in W.en or (s.endswith("s") and s[:-1] in W.en) or not s.isalpha():
        return ""
    k = to_kor(w)
    if k and len(k) >= 2:      # 한영 전환을 잊음
        b = _ENDS.sub("", k)
        if k in W.kw or k in W.ko or (len(b) > 1 and b in W.ko):
            return k
    if w != s and not (w.isupper() and n > 3 or w[0].isupper() and w[1:].islower() and s[0] in "bcdefghijklmnopqrstvw" and n > 8):      # iPhone, Apple, TOTP 같은 고유한 이름
        return ""
    most = 1 if n < 10 else 2
    L = []
    for m in range(n - most, n + most + 1):
        for t, f in W.et.get(m, ()):
            swap = m == n and sorted(s) == sorted(t)
            if min(m, n) <= 4 and not (swap or n == m + 1 and re.sub(r"(.)\1", r"\1", s) == t or n == 4 and m == 5 and t in W.star and any(t[:i] + t[i + 1:] == s for i in range(1, 5))):      # 짧은 낱말은 자리가 바뀌거나 겹쳐 친 것, 기술 이름에서 하나 빠진 것만
                continue
            if w.isupper() and not swap or t in s and re.sub(r"(.)\1", r"\1", s) != re.sub(r"(.)\1", r"\1", t) or s in t and not t.startswith(s):      # rebinding, unreachable 처럼 온전한 다른 낱말
                continue
            if not swap and s[0] != t[0]:      # 첫 글자를 틀리는 일은 드묾
                continue
            if (d := gap(s, t, most)) <= most:
                L.append((d - 0.5 * swap, f, t))
    return _best(L)


_TAIL = set("이가은는을를의에로와과도만한할된될함됨인들요다고면서라란")
_LIKE = ("ㄱㄲㅋ", "ㄷㄸㅌ", "ㅂㅃㅍ", "ㅈㅉㅊㅅㅆ", "ㅇㅎ", "ㄴㄹ", "ㄴㅁㅇ")      # 소리가 비슷한 닿소리
_ROWS = ("qwertyuiop", "asdfghjkl", "zxcvbnm")


def _slip(x: str, y: str) -> bool:
    """한 글자 안에서 있을 만한 실수인가: 홀소리 하나, 받침이 빠지거나 낌, 비슷한 소리나 옆 글쇠의 닿소리"""
    a, b = ([CHO[n // 588], JUNG[n % 588 // 28], JONG[n % 28]] for n in (ord(x) - 0xAC00, ord(y) - 0xAC00))
    d = [i for i in range(3) if a[i] != b[i]]
    if len(d) != 1:
        return False
    if d[0] == 1:
        return True
    u, v = a[d[0]], b[d[0]]
    if not u or not v:
        return True
    if any(u in g and v in g for g in _LIKE):
        return True
    ku, kv = YEK.get(u, "").lower(), YEK.get(v, "").lower()
    return any(ku and kv and ku in r and kv in r and abs(r.index(ku) - r.index(kv)) == 1 for r in _ROWS)


def _near(b: str, t: str) -> int:
    """글자마다 견줌. 한 글자 안에서 자모 하나까지만 다를 수 있음 (체널 · 채널). 데이터시트와 데이터포트는 다른 말. 9 면 다름"""
    if len(b) == len(t):
        d = [(x, y) for x, y in zip(b, t) if x != y]
        if len(d) <= (1 if len(b) < 5 else 2) and all(_slip(x, y) for x, y in d) and (len(b) > 3 or jamo(b[0])[0] == jamo(t[0])[0]):
            return len(d)
        i = next((i for i in range(len(b)) if b[i] != t[i]), 0)      # 이웃한 두 글자가 바뀜: 이터페인스
        return 1 if len(b) >= 4 and i + 1 < len(b) and b[:i] + b[i + 1] + b[i] + b[i + 2:] == t else 9
    a, c = (b, t) if len(b) > len(t) else (t, b)      # 한 글자를 빠뜨리거나 더 침. 다섯 글자부터
    return 1 if len(c) >= 4 and len(a) == len(c) + 1 and any(a[:i] + a[i + 1:] == c for i in range(1, len(a) - 1)) else 9


def _known(w: str) -> bool:
    """자료에 있는 말이거나, 있는 말에 조사나 어미가 붙은 것이거나, 있는 말 둘을 붙여 쓴 것"""
    if w in W.ko:
        return True
    b = _ENDS.sub("", w)
    if b in W.ko or _ENDS.sub("", b) in W.ko and len(_ENDS.sub("", b)) > 1:
        return True
    return any(w[:i] in W.ko and (w[i:] in _TAIL or w[i:] in W.ko or _ENDS.sub("", w[i:]) in W.ko) for i in range(2, len(w)))


def _kor(w: str) -> str:
    odd = bool(re.search(r"[ㄱ-ㅎㅏ-ㅣ]", w))
    if odd or 2 <= len(w) <= 3 and not _known(w):      # 한영 전환을 잊음: 'ㅠ헤가' 는 'bgp' + '가'
        for x in (w, _ENDS.sub("", w)):
            e = to_eng(x).lower() if len(x) > 1 else ""
            if len(e) >= 3 and e in W.ew and (odd or len(e) > 3):
                return e + w[len(x):]
    if odd or len(w) < 3 or _known(w):
        return ""
    for b in dict.fromkeys((_ENDS.sub("", w), w)):
        if len(b) >= 3 and (r := _best([(d, f, t + w[len(b):]) for m in (len(b) - 1, len(b), len(b) + 1) for t, f in W.kt.get(m, ()) if (d := _near(b, t)) < 9])):
            return r
    return ""


def fix(q: str, keep: set | None = None) -> tuple[str, list[tuple[str, str]]]:
    """고친 질문과 [(쓴 말, 알아들은 말)]. keep: 장비 이름처럼 그대로 둘 낱말"""
    if len(q) > 300 or "\n" in q:      # 붙여 넣은 출력이나 긴 글은 그대로
        return q, []
    W.load()
    keep = {x.lower() for x in keep or ()}
    s = q if _switched(q) else _LONE.sub("", q)      # 'ㅇ뭐ㅓ야' → '뭐야'
    done: list = []
    for rx, b in _SAY:
        s = rx.sub(b, s)

    def one(m: re.Match) -> str:
        w = m[0]
        if w.lower() in keep or re.search(r"[0-9_./\-]", w):
            return w
        r = _eng(w) if w[0].isascii() else _kor(w)
        if r and r.lower() != w.lower():
            done.append((w, r))
            return r
        return w
    out = _TOK.sub(one, s)
    return out, done


def _switched(q: str) -> bool:
    """낱자가 섞인 낱말이 한영 전환을 잊은 것인가"""
    for w in re.findall(r"[가-힣ㄱ-ㅎㅏ-ㅣ]+", q):
        if re.search(r"[ㄱ-ㅎㅏ-ㅣ]", w) and any(len(e := to_eng(x).lower()) >= 3 and e in W.ew for x in (w, _ENDS.sub("", w))):
            return True
    return False
