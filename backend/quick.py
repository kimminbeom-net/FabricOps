"""모델을 부르지 않고 정해진 규칙으로 바로 답하는 것들을 한곳에서 고름

  붙여 넣은 장비 출력(readout) · IP 계산(calc) · 값을 넣은 설정 초안(draft) · 되물으며 장애 좁히기(triage)

작은 모델은 숫자를 틀리고 없는 명령을 지어내므로, 답이 정해져 있는 일은 모델에게 맡기지 않는다.
여기서 None 이 나오면 지금까지처럼 사용법 안내, 명령어 사전, 지식 카드, 모델 순서로 답한다.
"""
from __future__ import annotations

import re

import askbox as AB
import calc as CA
import cmds as C
import draft as DR
import kb as K
import learn as LN
import readout as RO
import recipes as RC
import specs as SP
import triage as TR
import typo as TY

MAX_PASTE = 20000
LABEL = {"paste": "붙여 넣은 출력", "calc": "계산", "draft": "설정 초안", "diag": "장애 좁히기", "help": "안내", "ask": "모르는 질문", "qa": "사내 답변", "learn": "쉬운 설명", "recipe": "설정서", "scene": "장애 대응서", "spec": "장비 사양"}
_HI = re.compile(r"(?:안녕(?:하세요|하십니까)?|하이|헬로|hi|hello|ㅎㅇ|반가워요?|고마워요?|감사합니다|감사해요|땡큐|thanks?|ㄱㅅ|수고(?:했어|하셨습니다|해)?|오케이|ok|[ㅋㅎㅠㅜ]+)[\s.!~?ㅎㅋ^]*", re.I)
_WHAT = re.compile(r"(?:너는?|넌|네가|니가|여기서|이거|ai|에이아이)?\s*(?:뭐|뭘|무엇을?|무슨\s*일을?|어떤\s*(?:걸|것을?|질문을?))\s*(?:를|을)?\s*(?:할|해\s*줄|도와\s*줄|물어\s*볼|물어봐도|답할)\s*(?:수\s*)?(?:있어|있니|있나|있냐|있나요|있어요|있습니까|돼|되)\S*[\s?!.]*|(?:사용법|도움말|help|기능)\s*(?:알려\s*줘|좀|이?\s*뭐야)?[\s?!.]*", re.I)
_KO = re.compile(r"[가-힣]")
_VEND = re.compile(r"^[\s,.?!]*(?:용?\s*(?:으로|로|에서|에서는|는|은|도|로는|로도|버전|버전으로|것도|문법으로|명령으로|장비로)?\s*(?:도|는)?\s*(?:바꿔|만들어|해|보여|알려|다시)?\s*(?:줘|주세요|줄래|볼래)?)?[\s.?!]*$")


def _out(kind: str, r: dict, cards: list | None = None) -> dict:
    return {"kind": kind, "label": LABEL[kind], "title": r["title"], "md": r["md"], "opts": r.get("opts") or [], "diag": r.get("diag", ""), "end": r.get("end", True), "cards": cards or []}


def _cards(ids: list) -> list:
    d = K.cards_by(ids) if ids else {}
    return [d[i] for i in ids if i in d]      # 적어 둔 순서대로


def said(raw: str) -> str:
    """붙여 넣은 출력 위아래에 사람이 적은 말만"""
    return " ".join(l.strip() for l in raw.split("\n") if len(_KO.findall(l)) >= 2 and not re.search(r"::|\s{3,}\S+\s{3,}", l))[:300]


def is_paste(raw: str) -> bool:
    return "\n" in raw.strip() and RO.looks(raw)


def paste(raw: str, diag: str = "") -> dict | None:
    """붙여 넣은 장비 출력이나 설정의 풀이. 읽을 줄 모르면 None"""
    r = RO.read(raw)
    if not r or "\n" not in raw.strip() and "%" not in raw and r["parts"][0]["name"] in ("명령 오류", "오류 문장"):      # 'no matching key exchange 오류' 는 그 뜻을 묻는 질문
        return None
    q = said(raw)
    cards = [c for c in K.IDX.search(q, 3, kinds={"base"}, loose=True) if c["fit"] and c["cover"] >= 0.75][:2] if q and "\n" in raw.strip() else []
    o = _out("paste", r, cards)
    if n := TR.again(diag):      # 장애를 좁히던 중이면 읽어 준 뒤 그 물음을 이어서
        o.update(md=o["md"] + "\n### 이어서 여쭤보겠습니다\n" + n["md"], opts=n["opts"], diag=n["diag"], end=False)
    return o


def unread(raw: str) -> dict:
    """장비 출력 같은데 읽을 줄 모를 때"""
    return _out("paste", {"title": "아직 읽을 줄 모르는 출력입니다", "md": "\n".join([
        "정확히 읽지 못한 것을 짐작으로 답하지 않습니다. 아래를 확인해 주세요.",
        "- 프롬프트와 명령까지 함께 붙여 넣으면 더 잘 알아봅니다. 예: `SW1#show interfaces status`",
        "- 출력이 중간에 잘렸다면 제목 줄부터 다시 복사해 주세요.",
        "- 특정 줄이 궁금하면 그 줄만 넣거나 무엇이 궁금한지 적어 주세요.",
        "#### 읽을 수 있는 출력",
        "- **이웃과 경로:** BGP, OSPF 이웃 목록, 라우팅 표, ping, traceroute",
        "- **포트:** 포트 상태, err-disabled, 오류 수, 광 세기, PoE, 인터페이스 상세, ip interface brief",
        "- **스위치:** 트렁크, EtherChannel, STP, vPC, MLAG, 스택, HSRP, VRRP",
        "- **그 밖:** IPsec과 IKE 상태, CPU, 로그, 버전과 재부팅 이유, 전원과 팬, PC의 ipconfig, 명령 오류, Cisco 모양의 설정"])})


def fix(q: str, names: set) -> tuple[str, list]:
    return TY.fix(q, {p for n in names for p in (n, *re.split(r"[\s_\-./]+", n))})


def hello(q: str) -> dict | None:
    """인사나 '뭐 할 수 있어' 에는 할 수 있는 일을 예시로"""
    q = q.strip()
    if not (_WHAT.fullmatch(q) or _HI.fullmatch(q)):
        return None
    ex = ["3층만 인터넷이 안 돼", "VLAN 10,20 만들고 24번 포트를 트렁크로 설정해 줘", "10.10.20.0/24를 4개로 나눠줘", "OSPF와 BGP 차이", "넥서스 vPC 설정 명령어", "OSPF 이웃이 안 맺어져", "설정서 목록", "장애 대응 시나리오 목록", "장비 설정 백업은 어디서 해?"]
    return _out("help", {"title": "이런 것을 물어보세요", "opts": [{"t": x, "q": x} for x in ex], "md": "\n".join([
        "- **장애:** 증상을 한 줄로 적으면 하나씩 여쭤보며 원인을 좁혀 드립니다.",
        "- **장비 출력:** show 명령의 결과를 그대로 붙여 넣으면 이상한 곳과 다음 명령을 알려 드립니다.",
        "- **설정:** VLAN 번호와 포트, IP를 적으면 넣을 수 있는 설정 초안을 만들어 드립니다. 장비에 직접 넣지는 않습니다.",
        "- **설정 전체:** 'OSPF 설정 명령어' 처럼 물으면 칠 순서대로의 설정, 확인 명령, 되돌리기까지 장비별로 보여 드립니다. 이어서 '주니퍼는?', '확인은?', '안 되면?' 하고 물어도 됩니다.",
        "- **계산:** 서브넷, 대역 나누기와 합치기, 전송 시간을 계산합니다.",
        "- **지식과 명령어:** 기술 설명, 비교, 제조사별 명령을 찾아 드립니다.",
        "- **우리 회사:** 지금 장애, 장비 상태, 장애 기록과 올린 문서를 읽고 답합니다."])})


def _follow(q: str, prev: str) -> dict | None:
    """설정 초안 뒤에 '넥서스로도 해줘' 처럼 장비만 바꿔 달라는 말"""
    if not prev or len(q) > 25:
        return None
    q = re.sub(r"^\s*(?:그럼|그러면|그렇다면|이번엔|이번에는|같은\s*걸?|이걸?|이거)\s*", "", q)
    os_, rest = C.which(q)
    if not os_ or not _VEND.match(rest) or not DR.answer(prev):
        return None
    base = C.which(prev)
    return DR.answer(base[1] if base[0] else prev, q)


def known(q: str, tid: str = "", may=None) -> dict | None:
    """전에 답하지 못했다가 아는 사람이 답을 남긴 질문"""
    x = AB.match(q, tid, may)
    return _out("qa", AB.reply_known(x)) if x else None


def learn(q: str, last: str = "", text: str = "") -> dict | None:
    r = LN.answer(q, last, text)
    return _out("learn", r) | {"id": r["id"]} if r else None


def _with(x: str) -> str:
    """'OSPF 와', 'VLAN 과'"""
    w = x.split("(")[0].strip()
    if "가" <= w[-1:] <= "힣":
        return x + (" 과" if (ord(w[-1]) - 0xAC00) % 28 else " 와")
    return x + (" 과" if w[-1:].upper() in "LMNR136780" else " 와")


def pair(q: str) -> dict | None:
    """비교 카드가 없는 둘을 견주어 달라면 두 설명서를 나란히"""
    K.IDX.build()
    L = [] if K.said(q) else K.pair(q, K.IDX.items)
    if not L:
        return None
    t = [x["title"] for x in L]
    return _out("learn", {"title": " ".join(_with(x) for x in t[:-1]) + f" {t[-1]} 비교", "md": K.pair_md(L), "opts": [{"t": f"{x} 자세히", "q": f"{x} 뭐야"} for x in t]}, L) | {"id": "pair:" + "+".join(x["id"][5:] for x in L)}


_PICK = re.compile(r"(?:중에?|중에서|가운데) ?(?:뭐|뭘|어떤|어느|무엇|더)|(?:뭐가|어느 ?쪽이|어떤 ?게|어느 ?게|뭘|뭐를|어떤 ?걸) ?(?:더 ?)?(?:나아|나은|나을|좋|쓰|써|골라|선택|적합|맞|유리)|(?:쓸까|할까|갈까|나아|나을까|좋아|좋을까|낫나|쓸지|할지|갈지).{1,40}(?:쓸까|할까|갈까|나아|나을까|좋아|좋을까|낫나|쓸지|할지|갈지)")


_THEN = re.compile(r"^(?:그럼|그러면|그렇다면|근데|그런데)?\s?([A-Za-z가-힣][\w가-힣 .\-]{0,24}?)\s?(?:이?랑은|이?랑|와는|과는|하고는|하고|와|과)\s?(?:뭐가|무엇이|뭔가|어떻게|무슨)?\s?(?:달라|다르|다른|차이)[가-힣 ]{0,8}[?.!]*$")


def then(q: str, prev: str) -> str:
    """'BGP 가 뭐야' 다음의 '그럼 OSPF 랑은 뭐가 달라' → 'BGP 와 OSPF 차이'"""
    m = _THEN.match(q.strip()) if prev and len(q) < 50 else None
    if not m:
        return ""
    K.IDX.build()
    hit = sorted((x.start() - x.end(), x.start(), x[0].strip()) for it in K.IDX.items for _, _, rx in it.get("gn") or () for x in [rx.search(prev)] if x)
    a = hit[0][2] if hit else ""
    return f"{a} 와 {m[1].strip()} 차이" if a and a.lower() != m[1].strip().lower() else ""


def choice(q: str) -> str:
    """'지점 30개인데 DMVPN 이랑 SD-WAN 중에 뭐가 나아' 처럼 둘 가운데 고르는 말을 '둘의 차이' 로 바꿈. 아니면 빈 글자"""
    if len(q) > 120 or "\n" in q or not _PICK.search(q):
        return ""
    K.IDX.build()
    best: tuple = ()
    for it in K.IDX.items:
        got: dict = {}
        for n, w, rx in it.get("vs") or ():
            if m := rx.search(q):
                got.setdefault(n, (m.start(), m[0].strip()))
        if len(got) > 1:
            x = (len(got) - 0.1 * len(it["vs"]), sum(len(b) for _, b in got.values()))
            if not best or x > best[0]:
                best = (x, [b for _, b in sorted(got.values())])
    if not best:
        hit = sorted({(m.start(), m.end()) for it in K.IDX.items for _, _, rx in it.get("gn") or () for m in rx.finditer(q)}, key=lambda x: x[0] - x[1])
        at: list = []
        for a, b in hit:
            if all(b <= y or a >= z for y, z in at):
                at.append((a, b))
        L = list(dict.fromkeys(q[a:b].strip() for a, b in sorted(at)))
        best = (0, L) if len(L) == 2 else ()
    return " 와 ".join(best[1][:3]) + " 차이" if best else ""


ADVICE = re.compile(r"(?:써|해|꺼|켜|둬|꽂아|섞어|없어|안 ?해|안 ?써)도 ?(?:돼|되|괜찮)|필요(?:해|한가|하나|할까|없|성)|안전(?:해|한가|하나)|위험(?:해|한가|하나)|(?:해|써|켜|꺼|둬)야 ?(?:해|돼|하나|되나|할까)|같이 ?(?:써|쓰)|(?<![가-힣])왜(?![가-힣])|언제|뭐가 ?(?:좋|나아|문제)|효과|이유|안 ?좋아|괜찮|나은 ?점|충분|몇 ?(?:대|개|퍼센트|%|비트|분|초|번|메가|기가)\S{0,3} ?(?:좋|적당|해|둬|써|필요|까지)")
_HOWTO = re.compile(r"설정|명령|커맨드|방법|어떻게|하는 ?법|구성|예시|알려 ?줘")


def advice(q: str) -> bool:
    """'써도 돼?', '꼭 필요해?', '왜 위험해?' 처럼 명령이 아니라 판단이나 까닭을 물었나"""
    return len(q) < 80 and (bool(ADVICE.search(q)) and not _HOWTO.search(q) or len(K.sides(q)) > 1 and not re.search(r"설정|명령|커맨드", q))


def better(q: str, kind_: str) -> bool:
    """설정서나 대응서보다 다른 규칙의 답이 나은 질문: 값을 적어 준 설정(그 값으로 만든 초안), 되물어 좁힐 말('인터넷이 안 돼요')"""
    if kind_ == "recipe" and advice(q):      # '써도 돼?', '꼭 필요해?' 는 명령이 아니라 판단을 물은 것
        return True
    if kind_ == "scene":
        return "장애 대응" not in q and bool(TR.start(q))
    return bool(re.search(r"\d", q) and DR.answer(q, ""))


def recipe(r: dict, q: str) -> dict:
    """설정서나 대응서를 답으로. 같은 것을 다룬 지식 카드를 함께 볼 자료로"""
    c = [x for x in K.IDX.search(q, 6, kinds={"base"}, loose=True) if x["fit"] and x["cover"] >= 0.6][:4] if r["id"] else []
    return _out(r["kind"], r, c) | {"id": r["id"]}


def valued(q: str, hint: str = "") -> dict | None:
    """주소나 번호를 적어 설정을 물었으면 그 값을 넣은 설정서. 초안이 모두 알아들은 것이면 초안이 먼저"""
    r = RC.valued(q, hint)
    if not r:
        return None
    d = DR.answer(q, hint)
    if d and not (d.get("req") and d["req"].miss) and (d["kinds"] > 1 or r["t"] in ("ospf", "dhcp", "dhcprelay", "hsrp", "vrrp")):
        return None
    return recipe(r, q)


def unknown(q: str, why: str, cards: list, names: list, odd: list, box: dict | None) -> dict:
    return _out("ask", AB.reply(q, why, cards, names, odd, bool(box))) | {"box": (box or {}).get("id", "")}


def spec(q: str, prev: str = "") -> dict | None:
    """모델 번호나 제품 이름으로 사양을 물음"""
    r = SP.answer(q, prev)
    return _out("spec", r) | {"id": r["id"], "ref": r["ref"]} if r else None


def found(L: list) -> dict:
    """회사마다 다른 질문의 답을 올려 둔 문서나 인수인계에서 찾음. 요약하지 않고 그 부분을 그대로"""
    md = ["회사마다 답이 다른 질문이라 올려 둔 자료에서 찾은 부분을 그대로 보여 드립니다."]
    md += [f"#### {s['title']}\n" + "\n".join(x.strip() for x in s["text"].strip()[:900].split("\n") if x.strip()) for s in L[:2]]
    return _out("qa", {"title": "사내 자료에서 찾았습니다", "md": "\n".join(md)})


def step(diag: str, first: str, q: str) -> dict | None:
    """장애를 좁히던 중이면 앞 물음에 대한 답으로 읽어 봄"""
    r = (TR.step(diag, first) or TR.step(diag, q)) if diag else None
    return _out("diag", r, _cards(r["cards"])) if r else None


def answer(q: str, diag: str = "", prev: str = "", hint: str = "", named: bool = False, plain: bool = False) -> dict | None:
    """q: 오타를 고친 질문, named: 지도에 있는 장비 이름이 나옴, plain: '안내 말고 다시' 를 누름"""
    if r := hello(q):
        return r
    if r := CA.answer(q):
        return _out("calc", r)
    if r := DR.answer(q, hint) or _follow(q, prev):
        return _out("draft", r)
    if plain or named:      # 이름을 댄 장비는 실시간 상태를 보고 답하는 쪽이 정확
        return None
    if r := TR.start(q):
        return _out("diag", r, _cards(r["cards"]))
    if diag and TR.vague(q) and not K.terms_in(q) and not any(c["fit"] and c["cover"] >= 0.9 for c in K.IDX.search(q, 1, kinds={"base"})) and (r := TR.again(diag)):
        r = {**r, "md": "어느 쪽인지 알아듣지 못했습니다. 아래에서 고르거나 조금 더 풀어서 적어 주세요. 다른 것을 물으시는 거라면 문장으로 물어보세요.\n" + r["md"]}
        return _out("diag", r)
    return None
