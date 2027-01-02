"""FabricOps · 사내 AI: 모르는 질문 다루기.

- 자료에 없는 이름이 섞인 질문에 엉뚱한 카드를 답으로 내지 않음 (strange, lacks)
- 우리 회사에만 답이 있는 질문(신청은 누구에게, 비밀번호, 담당자)을 가려 짐작하지 않음 (ours)
- 모르면 모른다고 말하고, 누구에게 무엇을 챙겨 물어야 하는지와 보낼 글을 만들어 줌 (reply, letter)
- 답하지 못한 질문은 질문함에 모이고, 아는 사람이 한 번 답하면 그다음부터 모두에게 그 답을 줌 (keep, match)
"""
from __future__ import annotations

import re
import threading

import kb as K

# ---------------------------------------------------------------- 질문에서 알맹이 낱말만
_TALK = re.compile(r"(?:이|가|은|는|을|를)?(?:어떻게|어떡\S*|어떤|어느|언제|어디\S*|얼마\S*|며칠|누구\S*|누가|뭐\S*|뭘\S*|뭔\S*|무엇\S*|무슨|왜|몇|하는|하면|하려\S*|해야|해도|해줘|할까|할지|한다\S*|했\S*|합니\S*|하나요?|하지|하고|하기|하자\S*|되는\S*|되나\S*|되면|된다\S*|됐\S*|돼\S*|되어\S*|됩니\S*|안돼\S*|안됨|안되\S*|있\S*|없\S*|같\S*|싶\S*|주세요|줄래|좀|그냥|혹시|갑자기|자꾸|계속|정말|진짜|아예|전혀|너무|매우|아주|조금|약간|많이|제일|가장|먼저|다시|또|그럼|근데|그런데|그리고|그러면|우리|저희|제가|내가|나만|이거|그거|이게|그게|이런|그런|저런|이렇게|그렇게|때문\S*|경우\S*|정도\S*|이상\S*|이하|관련\S*|대해\S*|대한|위해\S*|위한|통해\S*|따라\S*|방법\S*|문제\S*|이유\S*|원인\S*|상황\S*|나와\S*|나옴|나왔\S*|나오\S*|떠|떠요|떴\S*|뜨\S*|봐\S*|보는|보고|보면|보여\S*|봤\S*|써|써요|써야\S*|쓰\S*|썼\S*|알려\S*|가르쳐\S*|말해\S*|설명\S*|정리\S*|추천\S*|궁금\S*|모르\S*|몰라\S*|괜찮\S*|좋\S*|나아|나은|맞\S*|틀리\S*|필요\S*|가능\S*|요즘|최근\S*|지난\S*|저번\S*|예전\S*|그때\S*|고쳤\S*|오늘|어제|지금|아까|방금|처음|마지막|전부|모두|다들|하나|둘|서로|각각|사람\S*|회사\S*|사무실\S*)")
_WORD = re.compile(r"[A-Za-z][A-Za-z0-9+]*(?:[./\-][A-Za-z0-9+]+)*|[가-힣]{2,}")
_END = re.compile(r"(?:이라고|라고|이라는|라는|이란|이야|이에요|예요|인가요?|인데|이고|입니다|이랑|에서는|에서|으로|에게|한테|까지|부터|보다|처럼|마다|이나|하고|들이|들은|들을|들|은|는|이|가|을|를|에|로|와|과|랑|도|만|의|란|야|요|죠|지|나|네|다|서|면|고|게|려|기|음|함|임|됨|한|할|해|된|될|돼|됐|하)$")

_LOCK = threading.Lock()
_BLOB: dict = {"stamp": None, "all": "", "card": {}}


def _flat(s: str) -> str:
    return re.sub(r"[\s·,()\"'`]+", " ", K._alias(s, True).lower())


def _blobs() -> dict:
    """모든 카드의 글을 한 덩어리로. 자료 어디에도 없는 말인지 볼 때 씀"""
    K.IDX.build()
    if _BLOB["stamp"] is not K.IDX.base_cache:
        with _LOCK:
            ex: dict = {}
            for q, ids in K._examples():
                for i in ids:
                    ex[i] = ex.get(i, "") + " " + q
            card = {it["id"]: (_flat(it["title"] + " " + it.get("keys", "") + " " + ex.get(it["id"][5:], "")), _flat(it["text"])) for it in K.IDX.base_cache[1]}
            _BLOB.update(card=card, all=" ".join(a + " " + b for a, b in card.values()) + " " + _flat(" ".join(f"{a} {b}" for a, b in K.glossary())), head=" ".join(a for a, b in card.values()), stamp=K.IDX.base_cache)
    return _BLOB


def words(q: str) -> list[str]:
    """묻는 말투를 뺀 알맹이 낱말"""
    q = K.GENERIC.sub(" ", K.chat(q))
    out = []
    for w in _WORD.findall(q):
        w = w[:40]
        if w[0].isascii():
            if len(w) > 1:
                out.append(w.lower())
            continue
        w = K._JOSA.sub("", w)
        if len(w) > 1 and not _TALK.fullmatch(w) and w not in out:
            out.append(w)
    return out


def _stems(w: str) -> list[str]:
    """'재부팅했더니' → 재부팅했더니, 재부팅했더, … 두 글자까지"""
    out = [w]
    x = w
    while len(out) < 9 and (m := _END.search(x)) and len(x) - len(m[0]) >= 2:
        x = x[:m.start()]
        out.append(x)
    if len(w) > 3:
        out.append(w[:-1])
    if len(w) > 4:
        out.append(w[:-2])
    return out


def has(w: str, blob: str) -> bool:
    if w[0].isascii():
        return bool(re.search(r"(?<![a-z0-9])" + re.escape(w) + r"(?![a-z0-9])", blob)) or any(x in blob for x in K._alias(w, False).split() if x != w) or (len(w) > 3 and w.rstrip("0123456789-") != w and len(w.rstrip("0123456789-")) > 1 and has(w.rstrip("0123456789-"), blob))
    return w in blob or any(re.search(r"(?<![가-힣])" + re.escape(x), blob) for x in _stems(w)[1:]) or any(x in blob for x in K._alias(w, False).split() if x[0].isascii())


# 자료에 없어도 이름이 아니라 풀어 쓴 말인 것
_VERB = re.compile(r"(?:려면|려고|어서|아서|했\S*|았\S*|었\S*|겼\S*|렸\S*|졌\S*|갔\S*|왔\S*|어때\S*|할까\S*|는데\S*|던데|더니|거든\S*|잖아\S*|네요|어요|아요|에요|예요|해요|습니\S*|니다|구나|대요|래요|된대|한대|긴대|이야|거야|데야|개야|인지|한지|는지|을까|ㄹ까|해야\S*|돼|봐|줘|져|려|래|냐|니|자|며|면서|지만|다가|도록|적으?로?|스럽\S*|짜리|용|씩|쯤|만큼|대로|끼리)$")


def strange(q: str, more: str = "") -> list[str]:
    """어느 카드에도 나오지 않는 이름. 우리가 모르는 제품이나 말. more: 장비 이름, 회사 용어, 찾은 사내 기록처럼 함께 볼 글"""
    if K.named(q):      # '다크파이버' 처럼 붙여 썼어도 아는 이름
        return []
    b, m = _blobs(), _flat(more) if more else ""
    return [w for w in words(q) if not has(w, b["all"]) and not (m and has(w, m)) and (w[0].isascii() and not re.fullmatch(r"vs|xc?[0-9a-f]{4,}|[a-z]{0,2}\d+[a-z]?", w) or not w[0].isascii() and not _VERB.search(w))]


def lacks(q: str, card: dict, head: bool = False) -> list[str]:
    """질문의 낱말 가운데 이 카드에 없는 것. head: 제목, 찾을 말, 질문 예시에 있어야 함"""
    b = _blobs()["card"].get(card["id"])
    if not b:
        return []
    t = b[0] if head else b[0] + " " + b[1]
    return [w for w in words(q) if not has(w, t)]


def odd(q: str, ask: str = "", more: str = "") -> list[str]:
    """모르는 이름을 묻는 질문이면 그 이름. 맨 앞에 온 이름('루미노스 방화벽 정책')이나 '뭐야' 하고 물은 이름, 영문 이름만 봄"""
    s = strange(q, more)
    w = words(q)
    return [x for x in s if x[0].isascii() or not _WHEN.search(x) and (ask == "what" or x == w[0])]


# 전산과 상관없는 이야기
_OFF = re.compile(r"날씨|다이어트|세금|맛집|요리|레시피|주가|환율|운세|연애|로또|영화|드라마|노래|가사|축구|야구|게임\s*(?:추천|공략)|여행|비행기|부동산|전세|대출|이혼|고양이|강아지|감기|병원\s*(?:예약|추천)|주식|코인")


def off(q: str, od: list) -> bool:
    """전산 업무 밖의 질문. 모르는 한글 이름뿐이고 전산 말이 하나도 없는 말도 여기로. '맥북이 사내망에 안 붙어'는 아님"""
    if owner(q)["id"] != "maker" or any(x[0].isascii() for x in words(q)):
        return False
    return bool(_OFF.search(q)) or bool(od) and not any(w not in od and has(w, _blobs()["head"]) for w in words(q))


def away(q: str) -> bool:
    """짧고, 전산 말이 하나도 없는 바깥 이야기"""
    return len(q) < 40 and bool(_OFF.search(q)) and not re.search(r"[A-Za-z]|서버|장비|네트워크|스위치|방화벽|회선|인터넷|접속|와이파이|사이트|차단|막", q)


_MADE = re.compile(r"(?<![\w가-힣.-])([A-Za-z]{4,20})\s{1,2}(?:방화벽|스위치|라우터|장비|공유기|컨트롤러|무선|로드\s?밸런서|vpn\b)", re.I)


def maker(q: str) -> bool:
    """'Voltrix 방화벽 HA 설정' 처럼 처음 보는 회사나 제품의 장비를 콕 집었나. 다른 회사의 설정을 답으로 내지 않음"""
    return bool(m := _MADE.search(q)) and m[1].lower() in strange(q)


# 때와 자리를 이르는 말. 이름이 아님
_WHEN = re.compile(r"^(?:이번|저번|다음|지난|요즘|오늘|내일|어제|그제|모레|아침|점심|저녁|새벽|한밤|밤중|오전|오후|평일|주말|월말|월초|연말|연초|명절|연휴|휴일|봄|여름|가을|겨울|장마|한여름|한겨울|[가-힣]{1,2}시|메인|서브|예비|옆자리|윗층|아래층|옆방)$")
# 물음을 풀어 쓴 말. 카드에 없어도 '모르는 것'으로 세지 않음
_SOFT = re.compile(_VERB.pattern[:-2] + r"|[가-힣](?:겨|켜|혀|쳐|여|진|된|될|할|한|던|마다|게|지|데|워|와|거나|까지|부터|뭐가|얼마나))$|^(?:뭐가|얼마나|어디서|언제|무엇을|자꾸|갑자기|가끔|계속|하나|두\s*대|바뀌어|신경|이유|걸림|끊고|들여오|내리|[가-힣]*(?:이라|인데|개까지|대까지|명까지))$|" + _WHEN.pattern)


def far(q: str, cards: list[dict]) -> bool:
    """가장 가까운 카드들도 질문의 낱말을 절반 넘게 담고 있지 않은가"""
    w = [x for x in words(q) if not _SOFT.search(x)] or words(q)
    return bool(w) and (not cards or min(len([x for x in lacks(q, c) if x in w]) for c in cards[:5]) > len(w) / 2)


_PLAIN = re.compile(r"(?:이랑|으로|에서|에게|[가-힣](?:아|어|워|와|했을|하고|돼|게|지|기))$|^(?:원리|개념|과정|동작|모드|현재|특정|환경|정도|경우|상황|시스템|테스트|부분|내용|사용|작업|개발자|고객|직원|업체|담당자|사람|처음|요즘|지금|우리|회사|때만|왜|km|ms|gb|mb|ip|pc|xc?[0-9a-f]{4,}|[가-힣]*(?:알아야|해야))$", re.I)


def loose(q: str, card: dict, near: bool = False) -> bool:
    """이 카드 하나만 바로 보여 주기에는 질문의 알맹이가 많이 빠져 있는가. 'CCTV 영상 보관 기간'에 '영상이 끊김' 카드. 앱 사용법이면 text 만 준 것도 됨"""
    w = [x for x in words(q) if not _SOFT.search(x)]
    miss = lacks(q, card) if card.get("id") in _blobs()["card"] else [x for x in w if not has(x, _flat(card.get("text", "")))]
    n = [x for x in miss if x in w and not _PLAIN.search(x)]
    if near and [x for x in lacks(q, card, True) if x in w and not _PLAIN.search(x)]:      # 둘째 카드와 점수가 비슷한데 제목이나 질문 예시에 없는 낱말까지 있음
        return True
    if b := _blobs()["card"].get(card.get("id")):      # '080 번호', '7031 오류' 처럼 숫자가 핵심인데 카드에 없음
        nums = set(re.findall(r"\d+", b[0] + " " + b[1]))
        if any(x not in nums for x in re.findall(r"(?<![\w./:-])\d{3,5}(?![\w./:%-])", q)):
            return True
    return bool(n) and (len(n) >= len(w) / 2 or len(w) > 2 and len(n) > len(w) * 0.3)


# ---------------------------------------------------------------- 우리 회사에만 답이 있는 질문
_OPEN = re.compile(r"\bas\s*번호|도메인\s*(?:등록|구매|이전)|나라장터|입찰|\brma\b|\btac\b|케이스|\bloa\b|direct\s*connect|회선\s*(?:개통|신청|이설)|전용\s*회선|전용선|통신사|번호\s*이동|인증\s*(?:심사|신청)|\bisms|\bcsap|\bcve\b|제조사|공인\s*ip|크로스\s*커넥트|견적|보안\s*사고|침해|개인정보|유출|해킹|신고|포트\s*(?:번호)?|응답|요청\s*(?:이|을|수|패킷|헤더)|dhcp|arp|http|api|서명|인증서\s*신청\s*파일|\bcsr\b|예시|양식\s*(?:예|만들|에\s*(?:뭐|무엇|들어))|(?:넣을|적을|들어갈)\s*(?:것|항목|내용)|만드는|쓰는\s*법|작성|재부팅|메모리|cpu|과할당|암호화|느[려리림린]|끊[기겨]|lun|(?:인증서|인터넷|회선)\s*(?:발급|신청)|뭐부터\s*점검", re.I)
_OURS = [re.compile(x, re.I) for x in (
    r"(?:신청|승인|결재|허가|요청|접수|예약|등록|발급|할당|지급|교체|구매)\S*\s*(?:은|는|을|를|하려면|받으려면)?\s*(?:누구|누가|어디|어느\s*(?:팀|부서)|담당)",
    r"(?:신청|승인|예약|발급|지급|결재|할당|구매\s*요청|주차\s*등록)\S*\s*(?:방법|절차|하려면|받으려면|어떻게(?:\s*(?:해|하\S*|되\S*|돼\S*))?|하는\s*(?:법|방법)|하고\s*싶|양식|서식|해\s*줘|좀|해)?\s*[?.!]*$",
    r"(?:계정|노트북|장비|사원증|권한)\S*\s*.{0,6}(?:언제|며칠)\s*(?:나와|나오|받|줘|돼|되)",
    r"(?:신청서|양식|서식|규정|지침|매뉴얼|계약서|연락망|비상\s*연락\S*|조직도|자산\s*대장|대장|구성도|보고서)\S*\s*(?:은|는|이|가)?\s*(?:어디|어딨|있어|위치|주소|링크)",
    r"(?:담당자?|책임자|관리자|팀장\S*|업체|당직\S*|사수|서버\s*팀|보안\s*팀|네트워크\s*팀|인프라\s*팀|구매\s*팀|시설\s*팀|전산\s*팀|총무\s*팀)\s*(?:은|는|이|가)?\s*(?:누구|누가|어디|연락처|번호|전화\S*|내선|이메일|메일\s*주소)",
    r"(?:연락처|내선\s*번호|전화\s*번호|사번|월급날|회식|휴가|연차|퇴근|출근|점심|식당|통근|복지|법인\s*카드|명함)(?!\S*\s*(?:신호|체계|규칙))",
    r"누구\s*(?:한테|에게|께)\s*(?:물어|말|연락|보고|얘기|신청|요청|해야|해|가야)",
    r"(?:와이파이|wifi|wi-fi|무선|서버|스위치|라우터|방화벽|관리자|콘솔|장비|vpn|공유기|ap|코어\s*스위치|root|admin|손님\S*)\s*(?:의|\S{0,6})?\s*(?:비밀\s*번호|비번|패스워드|암호)\S*\s*(?:이|가|는|은|좀)?\s*(?:뭐|무엇|알려|몇|얼마|\?|$)",
    r"(?:우리|저희|당사)\s*(?:회사|팀|부서|본사|지점|건물)?\S*\s*.{0,24}(?:뭐야|뭐지|뭐예요|언제|어디|몇|누구|주소|번호|규정|정책은|있어\?*$|돌아)",
    r"(?:이번|다음|오늘|내일)\s*(?:달|주|밤)?\s*(?:당직|온콜|작업|점검)\S*\s*(?:은|는|이|가)?\s*(?:누구|누가|언제|있)",
    r"(?:\d+층|본사|지점|erp|그룹웨어|파일|인사|메일|백업|로그|ntp|dns|ad|프린트)\s*(?:서버|프린터|복합기)?\S*\s*(?:ip|아이피|주소|접속\s*주소|url)\s*(?:이|가|는|은|좀)?\s*(?:뭐\S*|알려\S*|몇\S*|\?|$)",
)]


def ours(q: str) -> bool:
    """회사마다 답이 다른 질문인가. 일반 지식으로 답하면 틀린 말이 됨"""
    q = K.flat(q)
    return len(q) <= 80 and any(r.search(q) for r in _OURS) and not _OPEN.search(q)


# ---------------------------------------------------------------- 누구에게 물어야 하나
_OWN: dict = {"t": 0.0, "d": []}


def owners() -> list[dict]:
    p = K.KDIR / "owners.txt"
    t = p.stat().st_mtime
    if _OWN["t"] != t:
        D: list = []
        for ln in p.read_text(encoding="utf-8").splitlines():
            if ln.startswith("@ "):
                a, b, c = (x.strip() for x in ln[2:].split(" | ", 2))
                D.append({"id": a, "name": b, "rx": re.compile(c, re.I | re.A), "take": [], "do": []})
            elif ln.startswith("- "):
                D[-1]["take"].append(ln[2:])
            elif ln.startswith("? "):
                D[-1]["do"].append(ln[2:])
        _OWN.update(t=t, d=D)
    return _OWN["d"]


def owner(q: str, who: str = "") -> dict:
    """질문에 맞는 담당. 낱말이 맞은 자리가 여럿이면 위에 적힌 것"""
    D = owners()
    if who:
        return next((d for d in D if d["id"] == who), D[-1])
    return next(d for d in D if d["rx"].search(q))


# ---------------------------------------------------------------- 밖으로 보낼 글: 이름과 주소 가리기
_IP = re.compile(r"(?<![\d.])(\d{1,3}\.){3}\d{1,3}(?:/\d{1,2})?(?![\d.])")
_MAC = re.compile(r"(?i)(?<![0-9a-f])(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}(?![0-9a-f])|(?<![0-9a-f])[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}(?![0-9a-f])")
_MAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_TEL = re.compile(r"(?<!\d)0\d{1,2}[- ]?\d{3,4}[- ]?\d{4}(?!\d)")
_HOSTN = re.compile(r"(?<![\w.-])(?:[A-Za-z0-9-]+\.)+(?:local|corp|lan|intra|internal|co\.kr|go\.kr|or\.kr|com|net|kr)(?![\w-])")


def mask(s: str, names: list | None = None) -> str:
    """비밀 값, IP, MAC, 메일, 전화번호, 사내 이름, 장비 이름을 가림. 같은 것은 같은 표시로 남겨 글의 뜻은 통하게"""
    s = K.scrub(s)
    seen: dict = {}

    def put(kind: str):
        def f(m):
            v = m[0]
            base, slash, bits = v.partition("/") if kind == "IP" else (v, "", "")
            if kind == "IP" and not all(int(x) < 256 for x in base.split(".")):
                return v
            k = (kind, base.lower())
            if k not in seen:
                n = sum(1 for a, _ in seen if a == kind)
                seen[k] = f"[{kind} {chr(65 + n % 26)}{n // 26 or ''}]"
            return seen[k] + slash + bits
        return f
    for n in sorted({x for x in names or [] if x and len(x) > 1}, key=len, reverse=True):
        s = re.sub(r"(?<![\w-])" + re.escape(n) + r"(?![\w-])", put("장비"), s, flags=re.I)
    for rx, kind in ((_MAIL, "메일"), (_MAC, "MAC"), (_IP, "IP"), (_HOSTN, "주소"), (_TEL, "전화")):
        s = rx.sub(put(kind), s)
    return s


def letter(q: str, o: dict, done: list | None = None, names: list | None = None) -> str:
    """그대로 복사해 보낼 글. done: 이미 확인한 것"""
    q1 = mask(re.sub(r"\s+", " ", q).strip(), names)[:400]
    L = ["안녕하세요. 아래 내용을 확인 부탁드립니다.", "", f"1. 문의 내용: {q1}", "2. 시작된 때: ", "3. 영향 범위: (한 사람 / 한 부서 / 전체)"]
    L.append("4. 지금까지 확인한 것:" + ("" if done else " "))
    L += [f"   - {mask(x, names)}" for x in done or []]
    L += ["5. 함께 보내는 자료:", *(f"   - {x}" for x in o["take"]), "", "확인하신 뒤 원인과 예상 시간을 알려 주시면 감사하겠습니다."]
    return "\n".join(L)


# ---------------------------------------------------------------- 질문함
FILE = K.ADIR / "asks.json"
MAX, SEEN = 1000, 200
_SP = re.compile(r"[\s?!.~,'\"]+")


def load() -> list[dict]:
    d = K.A.jread(FILE, [])
    return [x for x in d if isinstance(x, dict) and x.get("id")] if isinstance(d, list) else []


def _save(L: list[dict]) -> None:
    K.A.jwrite(FILE, L)
    _ANS["t"] = None


def _norm(q: str) -> str:
    return _SP.sub("", K.flat(q).lower())


def keep(q: str, by: str, why: str, tid: str = "") -> dict | None:
    """답하지 못한 질문을 쌓음. 같은 질문은 하나로 모으고 몇 번 물었는지만 늘림"""
    q = K.scrub(K.flat(q))[:300]
    if len(q) < 3:
        return None
    with _LOCK:
        L = load()
        n = _norm(q)
        x = next((x for x in L if x.get("n") == n and x.get("tid", "") == tid), None)
        now = K.A.now_iso()
        if x:
            x["cnt"] = int(x.get("cnt", 1)) + 1
            x["last"] = now
            if by not in x.setdefault("by", []) and len(x["by"]) < SEEN:
                x["by"].append(by)
        else:
            if len(L) >= MAX:      # 오래된 '답 없는 질문'부터 비움. 답이 있는 것은 지우지 않음
                old = sorted((y for y in L if not y.get("a")), key=lambda y: y.get("last", ""))
                if not old:
                    return None
                L.remove(old[0])
            x = {"id": K.secrets.token_hex(6), "q": q, "n": n, "why": why, "tid": tid, "by": [by], "cnt": 1, "t": now, "last": now, "a": "", "alt": []}
            L.append(x)
        _save(L)
        return x


def answer(aid: str, q: str, a: str, alt: list, by: str, only: bool) -> None:
    with _LOCK:
        L = load()
        for x in L:
            if x["id"] == aid:
                x.update(q=q, n=_norm(q), a=a, alt=alt, who=by if a else "", at=K.A.now_iso() if a else "")
                if not only:
                    x["tid"] = ""
        _save(L)


def drop(aid: str) -> None:
    with _LOCK:
        _save([x for x in load() if x["id"] != aid])


def wipe(tid: str) -> int:
    """고객(지도)을 완전히 지울 때 그 고객의 질문도"""
    with _LOCK:
        L = load()
        M = [x for x in L if x.get("tid") != tid]
        if len(M) != len(L):
            _save(M)
        return len(L) - len(M)


_ANS: dict = {"t": None, "L": []}


def _answers() -> list:
    """답이 달린 질문. 물음과 '다르게 묻는 말'을 낱말로 나눠 둠"""
    t = FILE.stat().st_mtime_ns if FILE.exists() else 0
    if _ANS["t"] != t:
        out = []
        for x in load():
            if x.get("a"):
                for q in [x["q"], *x.get("alt", [])]:
                    out.append((_norm(q), frozenset(_keyw(q)), x))
        _ANS.update(t=t, L=out)
    return _ANS["L"]


def _keyw(q: str) -> list[str]:
    q = K._alias(q, False)
    return [_stems(w)[-1] if not w[0].isascii() and len(w) > 3 else w for w in words(q)]


def match(q: str, tid: str = "", may=None) -> dict | None:
    """전에 누가 답해 둔 질문인가. 알맹이 낱말이 거의 같을 때만"""
    n, ws, best, bs = _norm(q), set(_keyw(q)), None, 0.0
    for m, w, x in _answers():
        if x.get("tid") and (x["tid"] != tid or may is not None and x["tid"] not in may):      # 한 고객에만 맞는 답은 그 고객 화면에서만
            continue
        s = 1.0 if m == n else 2 * len(ws & w) / (len(ws) + len(w)) if ws and w else 0.0
        if s > bs:
            best, bs = x, s
    return best if bs >= 0.8 and best else None


def reply_known(x: dict) -> dict:
    return {"title": x["q"].rstrip("?!. ") + "?" if re.search(r"[?]|뭐|누구|어디|언제|어떻게|몇", x["q"]) else x["q"], "md": x["a"] + f"\n\n{x.get('who') or '담당자'} 님이 {str(x.get('at', ''))[:10]}에 남긴 답입니다. 지금과 다르면 AI 운영의 질문함에서 고칠 수 있습니다.", "opts": [], "end": True}


def reply(q: str, why: str, cards: list[dict], names: list | None = None, odd: list | None = None, kept: bool = True) -> dict:
    """모른다는 답. why: ours(회사마다 다름), odd(모르는 이름), none(맞는 자료 없음)"""
    o = owner(q)
    if why == "off":
        return {"title": "제가 아는 분야가 아닙니다", "md": "저는 네트워크, 서버, 클라우드, DB, 보안, 전산실 같은 전산 업무에 관한 질문에 답합니다.\n전산과 관련된 것인데 제가 알아듣지 못했다면 제품 이름이나 증상을 함께 적어서 다시 물어보세요.", "opts": [], "end": True}
    if why == "ours":
        md = ["회사마다 답이 달라서 저는 알 수 없습니다. 짐작으로 답하지 않겠습니다."]
    elif why == "odd":
        L = [m[0] if (m := re.search(re.escape(x), q, re.I)) else x for x in (odd or [])[:3]]
        md = [", ".join(f"'{x}'" for x in L) + (_josa(L[-1]) if L else "") + " 제 자료에 없는 말입니다. 모르는 것을 아는 척하지 않겠습니다."]
    else:
        md = ["이 질문에 맞는 자료를 찾지 못했습니다. 비슷한 자료로 짐작해서 답하지 않겠습니다."]
    if why != "ours":
        md += ["#### 먼저 확인할 것", *(f"- {x}" for x in o["do"])]
    md += [f"#### {o['name']}에게 물어보세요" if o["id"] != "net" or why != "ours" else "#### 팀 선배나 네트워크 담당자에게 물어보세요"]
    if why == "ours":
        md += ["- 사내 게시판이나 위키, 신청 시스템에서 먼저 찾아보세요."]
    else:
        md += [f"- {x}" for x in o["take"]]
        md += ["#### 그대로 보낼 수 있는 글", "```", letter(q, o, None, names), "```", "IP와 장비 이름, 비밀번호로 보이는 것은 가렸습니다. 사내에 보낼 때는 실제 이름으로 바꿔 쓰세요."]
    if kept:
        md += ["#### 질문함", "이 질문을 질문함에 남겼습니다. 아는 분이 한 번 답해 두면 다음부터는 모두에게 그 답을 보여 드립니다."]
    return {"title": "제가 답할 수 없는 질문입니다" if why == "ours" else "모르는 내용입니다", "md": "\n".join(md), "opts": [{"t": f"비슷한 자료: {c['title'][:34]}", "q": c["title"]} for c in cards[:3]], "end": True}


def _josa(w: str) -> str:
    c = w[-1]
    f = (ord(c) - 0xAC00) % 28 > 0 if "가" <= c <= "힣" else c.lower() in "lmnr1360780"
    return "은" if f else "는"
