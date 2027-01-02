"""FabricOps AI · 사내 지식 검색 (외부 전송 없음, 그래픽카드 없이 CPU 만)

여러 곳에 흩어진 기록(기본 네트워크 지식 · 올린 문서 · 장애 보고서 · 과거 장애 사례 · 변경 작업 · 인수인계 · 최신 설정 백업)을
작은 조각으로 나눠 BM25 로 찾는다. 한국어는 띄어쓰기와 조사가 제각각이라 두 글자씩 겹쳐 자른 조각으로 비교한다.
비밀 값(비밀번호 · 키 · 커뮤니티)은 조각을 만들 때 가린다. AI 에게는 이 조각만 간다.
"""
from __future__ import annotations

import json
import math
import re
import secrets
import threading
import time
from collections import Counter
from pathlib import Path

import app as A
import ext as E

KDIR = Path(__file__).parent / "knowledge"
ADIR = A.DATA / "assist"
DOCS = ADIR / "docs"
GLOSS = ADIR / "glossary.txt"
for _d in (ADIR, DOCS):
    _d.mkdir(parents=True, exist_ok=True)

KIND = {"base": "기본 지식", "doc": "사내 문서", "inc": "장애 보고서", "case": "과거 장애", "chg": "변경 작업", "note": "인수인계", "cfg": "설정 백업", "lib": "공식 문서", "screen": "지금 화면"}
MAX_DOCS, MAX_DOC_CHARS, CHUNK = 500, 400_000, 700
DOC_ID = re.compile(r"[a-f0-9]{12}")
ASCII_RX = re.compile(r"[a-z0-9][a-z0-9_./:\-]*[a-z0-9]|[a-z0-9]")
KO_RX = re.compile(r"[가-힣]+")
CTRL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
STOP = set("알려 려줘 해줘 뭐야 왜그 그래 어떻 떻게 하면 되나 인가 나요 어요 아요 습니 니다 합니 됩니 입니 는데 에서 으로 하는 하고 해요 있어 있는 없어 이야 거야 뭘해 해야 야해 언제 어떤 무엇 무슨 얼마 누가".split())
_SECRET_EXTRA = [
    (re.compile(r"(비밀번호|패스워드|암호|비번)(\s*(?:는|은|:|=)?\s*)([!-~]{4,})"), r"\1\2********"),
    (re.compile(r"(?i)\b(password|passwd|secret|api[_-]?key|token|community|psk|pre-shared-key)(\s*[:=]\s*)([!-~]+)"), r"\1\2********"),
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|\Z)", re.S), "(개인 키 가림)"),
    (re.compile(r"\b(?:sk|ghp|gho|ntn|xox[bap])[-_][A-Za-z0-9_\-]{16,}"), "(토큰 가림)"),
    (re.compile(r"(?i)(authorization: ?bearer )\S+"), r"\1********"),
]
_HAN = re.compile(r"[가-힣]")


def _mask_line(ln: str) -> str:
    if not A.SECRET_LINE.search(ln):
        return ln
    if not _HAN.search(ln):
        return A._MASK.sub(r"\1\2********", ln)
    # 사람이 쓴 문장: 'key 불일치' 의 '불일치' 는 비밀이 아니므로 값이 영문 · 숫자일 때만 가림
    return A._MASK.sub(lambda m: m.group(0) if _HAN.search(m.group(3)) else m.group(1) + m.group(2) + "********", ln)


def scrub(s: str) -> str:
    """AI 와 화면에 내보내기 전에 비밀 값을 가림 (설정 문법 + 사람이 쓴 문장)"""
    s = "\n".join(_mask_line(x) for x in CTRL.sub(" ", str(s or "")).splitlines())
    for rx, rp in _SECRET_EXTRA:
        s = rx.sub(rp, s)
    return s


# ---------------------------------------------------------------- 글자 → 비교 단위
def toks(s: str) -> list[str]:
    s = str(s or "").lower()
    out = []
    for w in ASCII_RX.findall(s):
        out.append(w)
        parts = [p for p in re.split(r"[_./:\-]", w) if p]
        if len(parts) > 1:
            out += [p for p in parts if len(p) > 1 or p.isdigit()]
        a = w.rstrip("0123456789")      # vlan20 ↔ vlan 20
        if a != w and a.isalpha():
            out += [a, w[len(a):]]
    for w in KO_RX.findall(s):
        if len(w) == 1:
            continue
        out += [g for g in (w[i:i + 2] for i in range(len(w) - 1)) if g not in STOP]
    return out


# 같은 것을 부르는 여러 이름. 문서와 질문 양쪽을 한 이름으로 맞춰 '스패닝트리'로 물어도 stp 항목을 찾게 함
_ALIAS = [(re.compile(r, re.I | re.A), c) for r, c in (
    (r"스[패파]닝\s*트리|spanning[- ]tree", "stp"), (r"이더\s*채널|포트\s*채널|port-?channels?\b|\blag\b|eth-trunk|bridge-aggregation|link-aggregation|본딩|티밍|(?:포트|회선|링크|업링크|케이블|랜카드|두\s*개|두\s*줄|네\s*줄)\S*\s*(?:하나로\s*)?묶\w*", "etherchannel"),
    (r"비[지쥐]피", "bgp"), (r"오스피에프|오에스피에프", "ospf"), (r"네이버(?=\s*(?:상태|관계|맺|가\s*안|안|확인|보|테이블|추가|설정))", "neighbor"), (r"조닝|\bzon(?:e|es|ing)\b|(?<![가-힣])존(?=\s|을|이|설정|추가|$)", "zoning"),
    (r"리셋(?=\s*(?:패킷|이\s*와|신호))|tcp\s*reset", "rst"), (r"퍼센트|프로(?=\s*(?:까지|이상|이하|면))", "percent"), (r"우선순위|우선\s*처리|\bpriority\b", "priority"), (r"음성|\bvoice\b|보이스", "voice"),
    (r"넥서스|\bnx-?os\b", "nexus"), (r"포트\s*시큐리티|포트\s*보안|port[- ]security", "portsec"), (r"(?<![가-힣])핑(?=[\s은는이을도만치]|$)", "ping"), (r"드[롭랍]|\bdrops?\b", "drop"),
    (r"트렁크", "trunk"), (r"루프백", "loopback"), (r"바인딩", "binding"), (r"페일\s*오버|절체", "failover"), (r"멀티\s*캐스트", "multicast"), (r"브로드\s*캐스트", "broadcast"),
    (r"넷플로우?", "netflow"), (r"스누핑", "snooping"), (r"재분배|redistribut\w*", "redist"), (r"디폴트\s*(?:라우트|라우팅|경로)|기본\s*경로|default\s*route", "defroute"),
    (r"스태틱\s*(?:라우\w*|경로)|정적\s*(?:경로|라우\w*)|static\s*rout\w*", "staticroute"), (r"게이트\s*웨이", "gateway"), (r"브이피엔", "vpn"), (r"포티게이트|포티넷", "fortigate"),
    (r"팔로\s*알토|palo\s*alto|\bpan-os\b", "paloalto"), (r"주니퍼|\bjunos\b", "juniper"), (r"화웨이", "huawei"), (r"아리스타", "arista"), (r"아루바", "aruba"), (r"체크\s*포인트|check\s*point", "checkpoint"),
    (r"브로케이드", "brocade"), (r"윈도우즈?", "windows"), (r"리눅스", "linux"), (r"도커", "docker"), (r"와이어\s*샤크", "wireshark"), (r"브이[랜렌]", "vlan"), (r"맥(?=\s*(?:주소|어드레스|테이블))", "mac"),
    (r"지터", "jitter"), (r"와이파이|wi-fi|무선\s*랜", "wifi"), (r"재부팅|리부팅|재시작|\breload\b|\breboot\b", "reboot"), (r"업그레이드|업데이트|\bupdates?\b", "upgrade"), (r"access-lists?\b|액세스\s*리스트|접근\s*제어\s*목록|에이클", "acl"),
    (r"로드\s*밸런서|\bslb\b|l4\s*스위치", "loadbalancer"), (r"미러링|mirroring", "span"), (r"콘솔", "console"), (r"랜\s*케이블|랜선|케이블", "cable"), (r"포트\s*포워딩|port[- ]forward\w*", "portfwd"),
    (r"핸드\s*[셰쉐]이크|handshake|3-?way", "handshake"), (r"스택", "stack"), (r"세션", "session"), (r"인증서|\bcert\b|certificates?\b", "cert"), (r"서브넷\s*마스크", "netmask"), (r"패스워드|비번|비밀번호", "password"),
    (r"에러|오류|\berrors?\b", "error"), (r"서버\s*두\s*대|이중화|redundancy", "redundancy"), (r"네이버(?:십|쉽)|이웃|\bneighbors?\b", "neighbor"), (r"종료|셧다운|\bshutdown\b", "shutdown"), (r"허브\s*(?:앤|&|와|,)?\s*스포크", "hubspoke"),
    (r"온\s*어\s*스틱|on\s*a\s*stick", "onastick"), (r"폐쇄망|내부망만|인터넷\s*(?:이|도)?\s*안\s*되는", "airgap"), (r"전산실|데이터\s*센터|\bidc\b|\bdc\b", "datacenter"), (r"멈[춰췄춤]|먹통|\bhang\b", "hang"),
    (r"(?:스위치|장비|라우터|서버)\s*이름|호스트\s*네임|\bhostname\b", "hostname"), (r"라우터\s*(?:아이디|id)|router[- ]id", "routerid"), (r"에어리어|에리어", "area"), (r"헬퍼(?:\s*어드레스)?|릴레이|helper-address|\brelay\b", "relay"), (r"트레이스(?:\s*라우트|루트)?|tracert\b|traceroute", "traceroute"),
    (r"컨시스턴시|consistency[\w-]*|일관성", "consistency"), (r"스티키", "sticky"), (r"언\s*태그드?|untagged", "untagged"), (r"태그드|\btagged\b", "tagged"), (r"패킷\s*로스|로스율|손실|\bloss\b", "loss"),
    (r"되돌[리려]\w*|롤백|원복|원래대로|\brollback\b|\brevert\b", "rollback"), (r"지우[기는려]?|지워\w*|삭제\w*", "erase"), (r"교체\w*|바[꾸꿔꿨]\w*|변경\w*", "change"), (r"늘리[기는]|늘려\w*|확장|증설", "extend"),
    (r"캡처|캡쳐|덤프|패킷\s*(?:떠|뜨)\w*|\bcapture\b", "capture"), (r"서버실|기계실", "datacenter"), (r"룰(?![가-힣]*렛)|정책|\bpolic(?:y|ies)\b", "policy"), (r"하드\s*디스크|하드(?=\s|$)|디스크|\bhdd\b", "disk"),
    (r"암페어|전류|전력", "power"), (r"파워(?!쉘)|전원", "psu"), (r"막[혀혔힘히아]\w*|차단\w*", "blocked"), (r"노트북|컴퓨터|피시|\bpc\b", "pc"), (r"옛날|옛|오래된|구형|낡은", "old"), (r"접속자|사용자|유저|\busers?\b", "user"),
    (r"프로세스|\bprocess(?:es)?\b", "process"), (r"버퍼|\bbuffers?\b", "buffer"), (r"터널|\btunnels?\b", "tunnel"), (r"느[려리린림]\w*|느렸\w*|\bslow\b", "slow"), (r"끊[기겨겼긴김어]\w*", "dropout"), (r"로그인|로그온|\blogin\b", "login"),
    (r"라우팅|\brouting\b", "routing"), (r"속도|\bspeed\b", "speed"), (r"온도|뜨거\w*|더워\w*|과열", "temp"), (r"꽉\s*[차찼]\w*|가득\s*[차찼참]?\w*|\bfull\b", "full"), (r"복사|옮기\w*|옮겨\w*|전송|\bcopy\b", "copy"), (r"설치|\binstall\b", "install"),
    (r"예비|백업\s*회선|세컨", "standbyline"), (r"통신사|\bisp\b", "isp"), (r"회선|\bwan\b", "wan"), (r"무선", "wifi"), (r"프린터|복합기", "printer"), (r"사이트|홈페이지|웹\s*페이지|웹", "web"),
    # 뜻이 같은 풀이말과 이름
    (r"비활성화|끄기|끄는|끄고|꺼야|꺼줘|꺼도|내리기", "shutdown"), (r"활성화|켜기|켜는|켜고|켜줘|켜려면|살리기|no\s+shutdown", "enable"), (r"시각|시간(?=\s*(?:이|을|설정|동기|맞|서버|틀|차이|안))", "time"),
    (r"(?:버전|펌웨어|os|ios|이미지)\s*(?:을|를)?\s*올[리려]\w*|새\s*버전", "upgrade"), (r"\b(?:version|버전)\b|버전", "version"), (r"열어\w*|열기|열려면|(?<![가-힣])여는|개방|허용\w*|오픈|\bpermit\b|\ballow\w*", "allow"),
    (r"등록|추가\w*|넣[기는어을]\w*|만들\w*|생성|새로|\badd\b|\bcreate\b", "add"), (r"초기화|\breset\b", "reset"), (r"차이\w*|다른\s*점|뭐가\s*달라\w*|달라[졌진]?\w*|비교|\bdiff\w*", "diff"), (r"소리|목소리|통화", "voice"),
    (r"제한|\blimit\b", "limit"), (r"분리|나누\w*|나눠\w*|격리|쪼개\w*", "separate"), (r"잡아먹\w*|많이\s*쓰\w*|점유", "topuser"), (r"개수|갯수|몇\s*(?:대|개|명)|\bcount\b", "count"), (r"동시에|둘\s*다|양쪽", "both"),
    (r"로컬\s*프리퍼런스|local[- ]pref\w*", "localpref"), (r"블로킹|\bblocking\b", "blocking"), (r"아이피", "ip"), (r"나스(?![가-힣])", "nas"), (r"구글\s*미트|웹엑스|webex|\bzoom\b|줌(?=\s|이|에)|팀즈|\bteams\b|화상\s*회의", "meeting"),
    (r"센터(?![가-힣])", "datacenter"), (r"챙[겨기]\w*|준비물|가져가\w*", "prepare"), (r"지빅|\bgbic\b|광\s*모듈|트랜시버|\btransceiver\b|\bsfp\b", "sfp"), (r"만료\w*|언제까지", "expire"), (r"파드|포드|\bpods?\b", "pod"),
    (r"우분투|ubuntu|centos|로키|\brocky\b|\brhel\b|레드햇|데비안", "linux"), (r"직접\s*지정|수동으로|수동|고정", "fixed"), (r"임대|나간\s*ip|\blease\b", "lease"), (r"재택|집에서|원격\s*근무", "remotework"), (r"지점|지사|\bbranch\b", "branch"),
    (r"마스터|\bmaster\b", "active"), (r"자리(?=\s|에|가)|(?<![가-힣])위치", "location"), (r"옆\s*장비|연결된\s*장비|상대\s*장비|어느\s*장비|어떤\s*장비|이웃\s*장비", "neighbor"), (r"에어컨|항온항습기|냉방", "cooling"), (r"정전", "blackout"),
    (r"전임자|인수인계|인계", "handover"), (r"자동\s*(?:으로)?\s*(?:시작|실행)", "autostart"), (r"강제\s*(?:로|종료)?", "force"), (r"이전\s*설정|직전\s*설정|예전\s*설정", "rollback"), (r"테이블|\btable\b", "table"), (r"어제|오늘", " "))]


def _alias(s: str, keep: bool) -> str:
    for rx, c in _ALIAS:
        s = rx.sub((lambda m, c=c: f"{m[0]} {c} ") if keep else f" {c} ", s)
    return s


_JOSA = re.compile(r"(?<=[가-힣]{2})(?:끼리는|끼리|에서는|에서도|으로는|에게서|이라는|에서|으로|한테|에게|까지|부터|마다|처럼|보다|이랑|하고|이나|라는|이란|에는|에도|은|는|이|가|을|를|에|로|와|과|랑|도|만|의|란|나)(?![가-힣])")
_VERBEND = re.compile(r"(?<![가-힣])(?:보는|보려면|보고|찾는|쓰는|쓰고|하는|되는|만드는|만들기|만들려면|넣는|넣기|넣어|치는|열기|여는|거는|걸기|푸는|바꾸는|바꾸기|추가하는|있는|있나|없는|나오는|나와|나옴|싶은|싶어|했는데|했더니|됐는데|되는데|안돼|안됨|안되|돼|됨|해|어디부터|뭐부터|봐야|어디|언제|누가|왜|뭐|뭐가|어느|얼마나|이게|그게|이런|저런|주로|보통|그냥|갑자기|아예|전혀|너무|자주|모두|전부|다|잘|못|안|내|우리|저희|거|것|건|게|때|수|줘|주세요|돼요|해요|하나요|되나요|인가요|인가|일까|할까|합니까|됩니까|습니다)(?![가-힣])")


def _bare(s: str) -> str:
    """조사와 흔한 풀이말을 뗌. '스위치에서' 의 '치에' 같은 조각이 엉뚱한 카드와 맞지 않게"""
    return _JOSA.sub("", _VERBEND.sub(" ", s))


def dtoks(s: str) -> list[str]:
    """문서 쪽: 원래 말과 대표 이름을 함께"""
    s = str(s or "")
    return toks(_bare(_alias(s, True))) if len(s) < 20_000 else toks(s)


def qtoks(s: str) -> list[str]:
    """질문 쪽: 대표 이름으로 바꿔서"""
    s = _alias(str(s or ""), False)
    return toks(_bare(s)) or toks(s)


# ---------------------------------------------------------------- 현장 용어
def _parse_gloss(txt: str) -> list[tuple[str, str]]:
    out = []
    for ln in txt.splitlines():
        if ln.strip().startswith("#") or "=" not in ln:
            continue
        a, b = (x.strip() for x in ln.split("=", 1))
        if 1 < len(a) <= 40 and b:
            out.append((a, b[:120]))
    return out


def _parse_gloss1(txt: str) -> list[tuple[str, str]]:
    return [(a.strip(), b.strip()) for a, b in (ln.split("=", 1) for ln in txt.splitlines() if "=" in ln and not ln.startswith("#")) if a.strip() and b.strip()]


def glossary() -> list[tuple[str, str]]:
    g = dict(_parse_gloss((KDIR / "glossary.txt").read_text(encoding="utf-8")))
    if GLOSS.exists():
        g.update(_parse_gloss(GLOSS.read_text(encoding="utf-8")))   # 회사 용어가 기본 용어보다 우선
    return sorted(g.items(), key=lambda x: -len(x[0]))


def terms_in(q: str) -> list[tuple[str, str]]:
    low, out = q.lower(), []
    for a, b in glossary():
        k = a.lower()
        if k in low:
            out.append((a, b))
            low = low.replace(k, " ")
    return out[:6]


# ---------------------------------------------------------------- 조각 만들기
def _split(text: str) -> list[str]:
    out, cur = [], ""
    for para in re.split(r"\n\s*\n", text):
        para = para.strip()
        while para:
            if len(cur) + len(para) + 1 <= CHUNK:
                cur, para = (cur + "\n" + para).strip(), ""
            elif cur:
                out.append(cur)
                cur = ""
            else:
                cut = max(para.rfind("\n", 200, CHUNK), para.rfind(". ", 200, CHUNK) + 1)
                cut = cut if cut > 200 else CHUNK
                out.append(para[:cut].strip())
                para = para[cut:].strip()
    return out + ([cur] if cur else [])


_MAN: list | None = None


def manifest() -> list[dict]:
    """공식 문서 목록 (이름 · 제품 · 확인한 주소). 원문은 들어 있지 않음"""
    global _MAN
    if _MAN is None:      # 여러 스레드가 동시에 불러도 목록이 겹치지 않게 다 읽은 뒤 한 번에 바꿈
        _MAN = json.loads((KDIR / "docs.json").read_text(encoding="utf-8"))["docs"]
    return _MAN


def _ref(s: str) -> dict:
    """'문서:쪽' 또는 'url~제목~주소' → 화면에 보여 줄 출처"""
    if s.startswith("url~"):
        _, t, u = s.split("~", 2)
        return {"t": t, "u": u}
    k, _, p = s.rpartition(":")
    d = next((x for x in manifest() if x["id"] == k), None)
    if not d:
        return {}
    a, _, b = p.partition("-")
    pg = f"{a}쪽, {b}쪽" if b else f"{a}쪽"
    return {"t": f"{d['vendor']} {d['product']} · {d['title']} {pg}", "u": d["url"], "q": f"{d['vendor']} {d['product']} {d['title']}"}


VENDOR = [("fortinet", r"포티|forti"), ("paloalto", r"팔로|palo|pan-?os|파노라마|panorama"), ("juniper", r"[주쥬]니퍼|juniper|jupiter|junos|\bsrx\b"), ("aruba", r"아루바|aruba|procurve|프로커브|aos-s"),
          ("aws", r"\baws\b|\bec2\b|아마존|\bs3\b|\biam\b|트랜짓 ?게이트웨이|transit gateway|direct connect"), ("windows", r"윈도우|windows|active directory|\bad\b|\bgpo\b|그룹 ?정책|도메인 (?:로그인|컨트롤러)|\brdp\b|원격 ?데스크톱|블루 ?스크린|이벤트 ?뷰어|\bfsmo\b|\biis\b|\bkms\b|\blaps\b|\bdfsr?\b|레지스트리|작업 ?스케줄러|파워 ?셸|powershell|\bad ?cs\b|sysprep|페이지 ?파일|스풀러"),
          ("linux", r"리눅스|linux|우분투|ubuntu|rhel|rocky|centos|systemctl|nmcli|netplan|\bsudo\b|\binodes?\b|\bfstab\b|crontab|크론|systemd|\bgrub\b|커널 ?패닉|\brsync\b|\bvim?\b|\bswap\b|journalctl|\bsamba\b|삼바|\bsysctl\b|\bchmod\b|oom ?killer|좀비 ?프로세스|too many open files"), ("nexus", r"nexus|넥서스|nx-?os"), ("asa", r"\basa\b|아사(?![가-힣])|anyconnect|애니커넥트|secure client"), ("ftd", r"\bftd\b|\bfmc\b|firepower|파이어파워"),
          ("aci", r"\baci\b|\bapic\b"), ("ise", r"\bise\b"), ("vmware", r"vmware|vsphere|esxi?\b|esxcli|vcenter|vsan|\bnsx\b|브이엠웨어|브이센터"), ("wlc", r"\bwlc\b|\b9800\b|무선 ?컨트롤러"), ("sdwan", r"sd-?wan"),
          ("veeam", r"veeam|\b빔\b"), ("piolink", r"파이오링크|piolink|pas-?k"), ("ubiquoss", r"유비쿼스|ubiquoss"), ("dasan", r"다산|dasan"), ("secui", r"시큐아이|secui|bluemax|블루맥스"),
          ("ahnlab", r"안랩|ahnlab|trusguard|트러스가드"), ("wins", r"윈스|sniper"), ("genian", r"지니안|genian"), ("arista", r"아리스타|arista"), ("extreme", r"익스트림|extreme|exos"), ("meraki", r"머라키|meraki"),
          ("iosxr", r"ios[ -]?xr|asr ?9"), ("checkpoint", r"체크포인트|check ?point"), ("huawei", r"화웨이|huawei"), ("ruckus", r"루커스|ruckus"), ("a10", r"\ba10\b"), ("netscaler", r"netscaler|넷스케일러|citrix|시트릭스"),
          ("alteon", r"알테온|alteon"), ("f5", r"\bf5\b|big-?ip"), ("cucm", r"cucm|콜매니저|callmanager"), ("ucs", r"\bucs\b"), ("h3c", r"\bh3c\b|comware"), ("brocade", r"브로케이드|brocade"), ("mds", r"\bmds\b"), ("korea", r"국산"), ("haproxy", r"haproxy|keepalived"), ("nginx", r"nginx"), ("iosxe-wlc", r"\bwlc\b"), ("nutanix", r"nutanix|뉴타닉스"), ("proxmox", r"proxmox|프록스목스"), ("netapp", r"netapp|넷앱|ontap"),
          ("gcp", r"\bgcp\b|구글 ?클라우드|google cloud"), ("azure", r"azure|애저"), ("ncloud", r"ncloud|네이버 ?클라우드"), ("ktcloud", r"kt ?cloud|nhn ?cloud|kt ?클라우드"), ("zabbix", r"zabbix|자빅스"), ("docker", r"docker|도커|컨테이너 ?(?:가|를|이|로그|볼륨|재시작)|컴포즈"), ("k8s", r"kubernetes|쿠버|k8s|kubectl|파드|\bpods?\b|\bhelm\b|헬름|인그레스|crashloop|imagepull|\betcd\b")]
_VRX = [(v, re.compile("(?ia)" + r)) for v, r in VENDOR]      # a: "asa에서" 처럼 조사가 붙어도 낱말 끝으로 봄
OTHER = {v for v, _ in VENDOR} - {"nexus", "asa", "ftd", "aci", "ise", "vmware", "wlc", "sdwan", "iosxr", "cucm", "ucs", "mds", "haproxy", "nginx", "iosxe-wlc"}      # 이름을 대지 않으면 Cisco · 일반 지식을 먼저


# 묻는 뜻에 맞는 항목을 먼저: 증상 → 장애 항목, 설정 예시 → c-, 뜻과 차이 → b-
ASK_SYM = re.compile(r"안\s*(붙|돼|되|된|될|됨|올라|뜨|맺|보|열|나와|넘어|잡|먹|켜)|못\s|끊|멈|막혀|막힘|느려|느린|실패|에러|오류|장애|죽|다운|높아|이상해")
ASK_CFG = re.compile(r"예시|예제|샘플|설정\s*(명령|방법|하는|하기|해|법|좀|어떻게|$)|명령어|템플릿|세팅|구성\s*(방법|하는|하기|$)|만드는\s*법|만들기|만들려면|넣는\s*법|추가하는|구축")
ASK_CMD = re.compile(r"명령|커맨드|커멘드|cli\b|치는\s*거|입력하|\bshow\b|\bdisplay\b", re.I)
ASK_WHAT = re.compile(r"어떻게 ?(?:뽑|정해[지져]|결정|선출|동작|작동|돌아가)|왜 ?(?:있|생기|생겨|줄어|늘어)|뭐(?:야|지|였|더라|임|예|에요|죠|냐|길래|라고 ?(?:해|하|했|답|말|불러|부르)|래|고|하는|하냐| ?하는| ?하자)|뭔|무엇|무슨 ?(?:뜻|말|의미)|뜻|정체|차이|원리|설명(?! ?(?:넣|달|바꾸|변경|추가))|개념|하는 ?일|왜\s*(써|쓰|나눠|필요)|달라")
TELL = re.compile(ASK_WHAT.pattern + r"|알려|가르쳐|정리|궁금|모르|몰라|알고 ?싶|알아\S*\?|소개|요약|무슨 ?일|대답|(?<!답)답(?:해|하)")
# 뜻 없이 끼는 말. '근데 BGP 가 정확히 뭐였지' 는 'BGP 가 뭐였지' 와 같은 질문
_CHAT = re.compile(r"(?<![가-힣A-Za-z0-9])(?:(?:(?:새로 온|저는|나는|제가|이제) )?(?:신입|초보|학생|비전공자|입문자|초보자|신입사원)(?:인데요?|이라서?|이에요|예요|입니다)(?=[^\n]{0,40}(?:설명|뭔지|뭐야|뭐예요))|근데|그런데|그래서|그러니까|아니|혹시|도대체|정확히|정확하게|진짜|솔직히|대충|일단|잠깐만?|잠시만|엄|헐|야|요새|(?:다시|한 ?번)(?= ?(?:더 ?)?(?:알려|설명|말해|정리|보여|가르쳐)))(?![가-힣A-Za-z0-9])")
_CHATX = re.compile(r"(?<![가-힣A-Za-z0-9])(?:있잖아|저기|갑자기 ?궁금)")      # 뒤에 붙은 말까지 뺌
_WORDS, _HUM, _EMO = re.compile(r"[가-힣A-Za-z0-9]+"), set("아음어흠오"), set("ㅋㅎㅠㅜ")


def _quiet(q: str) -> str:
    """'아아', '음음', 'ㅋㅋㅋ', '있잖아요' 를 빈칸으로. 글자를 한 번씩만 봄. 한영 전환을 잊은 'ㅠ헤' 의 ㅠ 는 둠"""
    n = len(q)
    q = "".join(" " if c in _EMO and (i and q[i - 1] in _EMO or i + 1 == n or not "가" <= q[i + 1] <= "힣") else c for i, c in enumerate(q))
    q = _WORDS.sub(lambda m: " " if m[0][0] in _HUM and len(set(m[0])) == 1 else m[0], q)
    out, at = [], 0
    for m in _CHATX.finditer(q):
        if m.start() >= at:
            out.append(q[at:m.start()] + " ")
            r = q.find(" ", m.end())
            at = len(q) if r < 0 else r
    return "".join(out) + q[at:]
_LOST = re.compile(r"까먹\S*|생각(?:이|도|은)? ?(?:잘 |도저히 )?안 ?나\S*|감(?:이|도)? ?(?:잘 |전혀 )?안 ?\S+|잊어\S*|기억(?:이|도|은)? ?(?:하나도 |전혀 |잘 )?(?:안|못) ?\S+|기억(?:이|도|은)? ?(?:가물\S*|없\S*)|이해(?:가|를|도)? ?(?:하나도 |전혀 |잘 )?(?:안|못) ?\S+|(?:잘|하나도|전혀|아예) ?(?:모르\S*|몰라\S*)")


# 무엇을 묻든 붙는 말. 이 말이 많이 든 항목이 정작 물어본 주제(BGP, NAT …)를 이기지 못하게 뺌
def flat(q: str) -> str:
    """이어진 빈칸을 하나로. 아래 식들은 빈칸이 하나뿐이라고 보고 맞춤 (빈칸을 잔뜩 넣은 질문에도 시간이 늘지 않음)"""
    return " ".join(str(q or "").split())


GENERIC = re.compile(r"명령어|명령|커맨드|커멘드|설정 ?(?:값|법|하는|하기|해 ?줘)?|셋팅|세팅|구성|방법|예시|예제|샘플|알려 ?(?:줘|주세요|달라|줄래)?|보여 ?(?:줘|주세요)?|가르쳐 ?줘?|설명 ?(?:해 ?(?:줘|주세요)?)?|"
                     r"정리 ?(?:해 ?줘)?|모음|목록|리스트|종류|어떻게|어케|하는 ?(?:법|거)|사용법|쓰는 ?법|보는 ?(?:법|방법)|에 ?대해서?|에 ?관해서?|관련|이란|란\s|이? ?뭐야|이? ?뭐지|이? ?뭔가요?|이? ?무엇|확인|기본|자세히|간단히|간단하게|쉽게|"
                     r"시스코|\b(?:cisco|commands?|cmd|cli|config|configuration|configure|show|example|how|what|the|is|to|ios|ios-?xe|catalyst)\b", re.I)


NOISE = re.compile(r"(?<![A-Za-z0-9_.-])(?:run|int|conf|or|and|in|of|on|a|an|my|vs|pc|ip(?= ?(?:설정|주소)))(?![A-Za-z0-9_.-])|하는데|하려면|하고 ?싶\S*|해야 ?(?:해|돼|하나|되나)\S*|있어\S*|같은|좀|계속|자꾸", re.I)


def chat(q: str) -> str:
    """끼는 말을 빼고, '까먹었어 · 기억이 안 나 · 잘 몰라' 는 '뭐야' 로. 다 빠지면 원래 질문"""
    a = re.sub(r"온 어 스틱", "온어스틱", re.sub(r"(비밀번호|비번|패스워드|암호)(를|을)? ?(?:까먹|잊어|기억)\S{0,8}(?: ?안 ?나\S{0,4})?", r"\1 분실", flat(q)))      # '라우터 온 어 스틱' 의 '어' 는 머뭇거리는 말이 아님
    b = flat(_CHAT.sub(" ", _quiet(_LOST.sub(" 뭐야 ", a))))
    return b if re.sub(r"뭐야|\W", "", b) else a


def core(q: str) -> str:
    """묻는 말을 뺀 주제. 남는 것이 없으면 원래 질문"""
    c = NOISE.sub(" ", flat(GENERIC.sub(" ", flat(q))))
    return c if qtoks(c) else q


# 제조사 이름은 따로 견주므로(mk) 주제에서 뺌. 이름만 물었으면 그대로 둠
VNAME = set("esxi vmware vsphere fortigate fortinet 포티 paloalto palo alto 팔로 알토 juniper aruba huawei arista nexus asa ftd windows linux checkpoint brocade extreme cisco h3c 우분투 분투 우분 ubuntu 시스 스코 익스 스트 트림 윈도 도우 리눅 눅스".split())


def subject(q: str) -> set:
    t = set(qtoks(core(q)))
    return (t - VNAME) or t


def about(title: str) -> frozenset:
    """카드가 무엇에 관한 것인지: '설정 예시: X' 는 X, 'BGP 란: 하는 일' 은 BGP"""
    t = re.sub(r"^(?:설정 예시|로그):\s*", "", title)
    return frozenset(subject(re.sub(r"\([^)]*\)", " ", t).split(":")[0]))


def _want(i: str, ask: str) -> float:
    c = i[:2] if i[1:2] == "-" else ""
    if re.match(r"o[cdfiknpsw]-", i):      # 공식 문서에서 뽑은 제품별 세부 카드: 고장이나 뜻을 물으면 두루 다룬 카드가 먼저
        return {"sym": 0.65, "cfg": 1.1, "cmd": 0.9, "what": 0.85}.get(ask, 0.9)
    if ask == "cmd":
        return 1.45 if c == "q-" else 1.15 if c in ("c-", "a-") else 0.8 if c == "b-" else 1.0
    if ask == "sym":
        return 0.55 if c in ("c-", "a-", "q-") else 0.7 if c == "b-" else 0.85 if c in ("d-", "h-") else 1.0
    if ask == "cfg":
        return 1.3 if c in ("c-", "a-") else 1.05 if c == "q-" else 0.8 if c == "b-" else 1.0
    if ask == "what":
        return 1.25 if c == "b-" else 0.7 if c in ("c-", "q-") else 1.0
    return 0.92 if c in ("b-", "c-", "q-") else 1.0


# ---------------------------------------------------------------- 'A 와 B 차이'
DIFF = re.compile(r"차이\S*|(?:(?:어떨|어떤|무슨|어느) ?(?:때|경우|상황|곳|데)|언제)\S{0,4} ?(?:각각 ?)?(?:어떤 ?(?:거|걸)\S{0,2} ?|뭘 ?|뭐 ?)?(?:쓰|써|사용|필요|적합|유리|맞|골라|고르|선택|도입)\S{0,8}|(?:어떨|어떤) ?(?:때|경우|상황)\S{0,4}|각각\S{0,3}|어느 ?(?:게|쪽|것|편|걸|거|거를)\S{0,2} ?(?:더 ?)?(?:좋|나[아은을]|낫|빨|빠르|안전|유리|맞|많|써|쓰|골라|고르)\S{0,6}(?: ?(?:해|돼|하나|되나)\S{0,2})?|(?:둘|셋) ?중\S{0,3}|장단점\S{0,4}|(?:어디에?|어떤 ?곳에?|어디서) ?(?:어울|알맞|맞|적합)\S{0,4}|섞어 ?(?:써|쓰|쓸)\S{0,3}(?: ?수 ?있\S{0,3})?|보다 ?(?:왜 ?)?(?:더 ?)?(?:좋|나[은아]|낫|빠르|빨라|안전|뭐가)\S{0,3} ?(?:점|게|거)?\S{0,2}|(?:어떤|어느|무슨) ?(?:거|걸|것|게)\S{0,2} ?(?:를|을)? ?(?:써|쓰|골라|고르|좋|나아|낫)\S{0,4}(?: ?(?:해|돼|하나|되나)\S{0,2})?|(?:뭘|뭘로|무엇을|뭐로) ?(?:써|나눠|골라|해)\S{0,2} ?(?:해|돼|하나|되나)?\S{0,2}|(?:둘 ?다|같이|함께|동시에) ?(?:써|쓰(?!는)|사용|필요|둬|두|켜)\S{0,4}(?: ?(?:돼|되|괜찮|하나|해)\S{0,4})?|다른 ?(?:점|가|거|건)\S*|뭐가 ?(?:달라\S*|다르\S*|다른\S*|다름\S*|틀려|(?:더 ?)?(?:좋|나[아은을]|낫|빨|빠르|안전)\S*|더 ?\S+)|어떻게 ?(?:달라\S*|다르\S*|다른\S*)|달라\S*|다르\S*|다름\S*|비교\S*|구분\S*|구별\S*|같은 ?(?:거|건|것)\S*|호환\S*|(?:써야|쓰는|써야만) ?(?:하는|되는|할)? ?이유\S*|(?:둘 ?)?중에? ?(?:에서 ?)?(?:뭐|뭘|무엇|어떤|어느|어떻게)\S*(?: ?(?:거|걸|게)? ?(?:써|쓰|골라|고르|선택|좋|나[아은을]|해야)\S*)?(?: ?(?:해|돼|되|하나|하는|할|될까)\S*)?|(?:언제|뭘|뭐|어떤 ?거?|어느 ?거?) ?(?:를|을)? ?(?:써|쓰|골라|고르|선택)\S*|(?<![a-z])(?:vs\.?|versus|differences?|diff|compare)(?![a-z])", re.I)
_LINK = re.compile(r" ?(?:(?<=[가-힣A-Za-z0-9+)])(?:이랑|랑|하고|과|와)(?=\s)|\s(?:이랑|랑|하고|과|와|및|또는|이나|아니면|and|or|between)(?=\s)|(?<![a-z])vs\.?(?![a-z])|[,/&]|\s말고\s) ?", re.I)
_FILL = re.compile(r"(?<![가-힣])(?:말고|대신|의|은|는|이|가|을|를|과|와|랑|이랑|하고|도|좀|그|각각|서로|둘|두|둘의|사이|간|간의|점|점이|에|에서|대해|대한|알려\S*|설명\S*|정리\S*|가르쳐\S*|말해\S*|보여\S*|뭐\S*|뭔\S*|무엇\S*|어떤|어떻게\S*|왜|쉽게|간단히|간단하게|자세히|표로|한눈에|있어\S*|있나\S*|인가\S*|이야|야|임|요|해줘|줘|주세요|궁금\S*|모르겠\S*|헷갈\S*|헷깔\S*|기가비트|1기가|10기가|장단점\S*|특징\S*|개념\S*|우리|회사\S*|사내\S*|사무실\S*|지점\S*|본사\S*|서버실\S*|전산실\S*|보통|요즘|실무\S*|네트워크|프로토콜|방식|기능|장비|제품|방법|기술|인증|vpn|포트|스위치|주소|서버|케이블|모드|버전|레코드|백업|cisco|시스코)(?![가-힣A-Za-z0-9])", re.I)


_TAILED = r"(?![가-힣](?<![은는이가을를의에도로과와랑란하으라뭐뭔무차만야좀부까나처고]))"


def _name(a: str):
    """이름 하나를 찾는 식. 띄어쓰기는 있어도 없어도 되고, SFP 가 SFP+ 나 SFP28 안에서 맞지 않게 함"""
    r = r"[\s-]*".join(re.escape(x) for x in a.lower().split())
    tail = r"(?![a-z0-9+]|[.-]\d)" if a[-1].isascii() else _TAILED if len(a) < 4 else ""      # 짧은 한글 이름은 뒤에 다른 말이 붙으면 다른 낱말 ('런' 과 '런북', '서버' 와 '서버리스')
    return re.compile((r"(?<![a-z0-9])" if a[0].isascii() else r"(?<![가-힣])" if len(a) < 3 else "") + r + tail, re.I | re.A)


def names(keys: str) -> list:
    """비교 카드의 찾을 말: 'OSPF, 오스피에프 / BGP, 비지피' → 편마다 이름 식 (긴 이름부터)"""
    al = [(n, x.strip()) for n, side in enumerate(keys.split(" / ")) for x in side.split(",") if x.strip()]
    return [(n, len(x), _name(x)) for n, x in sorted(al, key=lambda y: -len(y[1]))]


def sides(q: str) -> list[str]:
    """차이를 묻는 말에서 견주는 이름들. 'OSPF 와 BGP 차이가 뭐야' → [OSPF, BGP]"""
    q = flat(q)
    if not DIFF.search(q):
        return []
    a = DIFF.sub(" ", re.sub(r"(?<![a-z])vs\.?(?![a-z])", ",", q, flags=re.I))
    a = flat(a) + " "
    L = [flat(re.sub(r"(?:이랑|랑|의|은|는|이|가|을|를)$", "", _tail(x).strip())).strip(" ?.!") for x in _LINK.split(a)]
    L = [x for x in L if x]
    if len(L) == 1:      # 'HSRP VRRP 차이' 처럼 띄어 쓰기만 한 것
        w = [x for x in L[0].split() if not re.fullmatch(r"방식|종류|버전|기능|모드|설정|명령어?|구성|방법|제품|장비|서로|각각", x)]
        L = w if len(w) == 2 else []
    return L if 2 <= len(L) <= 4 and all(len(x) <= 30 for x in L) else []


def _tail(x: str) -> str:
    return re.sub(r"(?:\s|^)(?:의|은|는|이|가|점이|점|좀|알려\S*|설명\S*|정리\S*|가르쳐\S*|뭐\S*|뭔\S*|무엇\S*|왜|쉽게|간단히|간단하게|자세히|표로|해줘|줘|주세요|인가\S*|있어\S*|야|요|[?.!]+)(?=\s|$)", " ", x)


def versus(q: str, items: list) -> dict:
    """비교 카드마다 이 질문이 그 카드가 견주는 둘을 묻는 것인지. 값은 카드에 없는 남은 말의 길이 (0 이면 딱 그것만 물음)"""
    q = flat(_CHAT.sub(" ", flat(q)))
    ask, out = bool(DIFF.search(q)), {}
    for it in items:
        if not it.get("vs"):
            continue
        rest, seen, size = q, set(), 0
        for n, w, rx in it["vs"]:
            r2 = rx.sub(" \0 ", rest)
            if r2 != rest:
                rest = r2
                seen.add(n)
                size += w
        if len(seen) < 2:
            continue
        rest = _FILL.sub(" ", DIFF.sub(" ", re.sub(r"\0\s*(?:이랑|랑|이|가|은|는|을|를|의|과|와|하고|이나|나|도|로|으로)?(?![가-힣])", " ", rest).replace("\0", " ")))
        ws = re.findall(r"[가-힣]+|[A-Za-z0-9]+", _bare(rest))
        left = sum(len(w) for w in ws if (w.lower() not in it["head"] if w[0] < "가" else w not in it["low"] and w[:max(2, len(w) - 1)] not in it["low"]))
        if ask or not ws:
            out[it["id"]] = (left, -size)
    return out


# ---------------------------------------------------------------- 기술 설명서: 'OSPF 가 뭐야' 처럼 기술 하나를 통째로 물었을 때
# 물어본 부분 → 먼저 보여 줄 항목 이름
ASPECT = [(re.compile(a), re.compile(b)) for a, b in (
    (r"왜\s*(?:쓰|써|필요|사용|하|나[왔눠누온]|있|생|만들)\S*|언제\s?(?:각각\s?)?필요\S{0,6}|꼭\s?(?:해야|써야|필요|있어야|켜야)\S{0,4}(?:\s(?:해|돼|하나|되나|할까)\S{0,3})?|(?:써야|필요)\s?(?:해|하|돼|되|한)\S{0,6}|필요성|필요한\s*이유|쓰는\s*이유|사용\s*이유|이유|목적|용도|쓰임새?|(?:쓰면|도입하면|하면)?\s*뭐가\s*좋\S*|이점|효과\S*|역할|(?:언제|어디에?|어디서)\s*(?:쓰|써|사용)\S*|사용처|활용\S*", r"^왜|언제|어디에 쓰|쓰는 곳|하는 일"),
    (r"(?:켜|써|꺼|해|둬)도\s?(?:돼|되|괜찮)\S{0,6}|괜찮(?:아|은가|나)\S{0,4}|안전(?:해|한가|하나)\S{0,4}|위험(?:해|한가)\S{0,4}|특징|특성|장단점|장점|단점|한계|좋은\s*점|나쁜\s*점", r"특징|장점|나아진|달라졌|한계|부담|위험"),
    (r"(?:동작|작동)\s*(?:원리|방식|과정|순서|방법)?\S*|원리|메커니즘|과정|흐름|절차|어떻게\s*(?:동작|작동|돌아|움직)\S*", r"동작|과정|흐름|원리|순서|지나가는|일어나는"),
    (r"용어|구성\s*요소|구조", r"용어|구성 요소|개념|역할|구조|재료"),
    (r"기본값|타이머|수치|기준값|값", r"값|기준|주소|크기"),
    (r"설계\S*|(?:어떻게|잘)\s*(?:써야|쓰|써|짜|나누)\S*|짜는\s*\S*|주의\s*(?:할\s*)?(?:점|사항)?|유의\s*(?:점|사항)|팁|요령|노하우|고려\s*(?:할\s*)?(?:점|사항)?|베스트\s*프랙티스|권장\S*|운영", r"설계|요령|주의|조심|지킬|기억|정할|운영|권장|할 것|잘 쓰는"),
    (r"종류|유형|방식|모드|타입", r"종류|방식|모드|방법|타입|세 가지|규격|고르기|등급|표준$"),
    (r"문제\S*|장애\S*|트러블\s*슈팅|트러블슈팅|고장|원인|안\s*될\s*때|자주\s*나는\S*", r"문제|안 될|증상|끊겼"),
    (r"확인\S*|점검\S*", r"확인|문제 찾기|보는 법"))]
_ASKED = re.compile(r"(?<![가-힣A-Za-z0-9])(?:이란\S*|란|는|은|이|가|을|를|의|에|도|좀|에\s*대해\S*|에\s*관해\S*|대해\S*|관해\S*|대한|관한|알려\S*|설명\S*|정리\S*|가르쳐\S*|말해\S*|보여\S*|소개\S*|요약\S*|총정리|뭐\S*|뭔\S*|무엇\S*|무슨|어떤\S*|어떻게|왜|정의|뜻\S*|의미\S*|개념\S*|개요|기초\S*|기본\S*|핵심\S*|이해\S*|공부\S*|전체\S*|전반\S*|체계\S*|항목\S*|나눠\S*|나누\S*|쉽게|간단\S*|자세\S*|상세\S*|꼼꼼\S*|처음\S*|초보\S*|신입\S*|현업\S*|실무\S*|현장\S*|(?:프로토콜|기술|방식|장비|서비스|표준|규격)(?:이란|이라\S{0,6}|이|은|는|란|인\S{0,3}|을|를|에|의|도)?|기능\S*|네트워크\S*|이야|야|요|임|인가\S*|인지|건가\S*|거야|것|거|게|데야|데|때|할|장비\S*|시스템\S*|프로그램\S*|해줘\S*|해\S{0,2}|줘|주세요|줄래\S*|궁금\S*|모르겠\S*|싶\S*|하는|되는|쓰는|나는|있어\S*|있나\S*|그리고|또|및|등\S*|각각|cisco|시스코|what|is|explain|about|the|에서|으로|로|까지|부터)(?![가-힣A-Za-z0-9])", re.I)


def _josa(w: str) -> str:
    """'네이버가' → '이웃'"""
    return re.sub(r"(?:이|가|은|는|을|를|의|로|으로)$", "", w).replace("네이버", "이웃") if len(w) > 2 else w


# 생활 말로 제목을 지은 카드(42-everyday 부터). '후배, 공부, 소리' 같은 말이 기술 낱말로 섞이지 않게 함
DAILY = ("ev-", "ex-", "ey-", "ez-")
_HEADS: dict = {"n": 0, "of": None, "L": [], "w": frozenset()}


def _narrow(w: str, names_: list, items: list) -> bool:
    """남은 낱말이 질문을 좁히는 말인가. 그 기술과 이 낱말을 제목에서 함께 다루는 카드가 있거나('OSPF 인증'), 낱말 자체가 카드 제목이면 그렇다고 봄. '소리 · 후배 · 배운' 같은 말투는 아님"""
    if w[0] < "가":
        return True
    if _HEADS["n"] != len(items) or _HEADS["of"] is not items:
        L = [(" " + re.sub(r"[^가-힣a-z0-9.+/-]+", " ", (x["title"] + " , " + (x.get("keys") or "")).lower()), x["title"]) for x in items if x["kind"] == "base"]
        _HEADS.update(n=len(items), of=items, L=[h for h, _ in L], w=frozenset(_josa(y) for x in items if x["kind"] == "base" and x["id"][5:8] not in DAILY and x["id"][5:8] not in ("wk-", "it-") for t in [x["title"]] for y in re.findall(r"[가-힣]+", t)))
    a = _josa(w)
    if a in _SMALL or w in _SMALL:
        return False
    if len(a) < 2 or a.startswith("누구"):      # '맥' 같은 한 글자 기술 낱말
        return True
    return a in _HEADS["w"] or any(" " + a in h and any(rx.search(h) for rx in names_) for h in _HEADS["L"])


_SMALL = set("짧게 길게 짧은 고객 고객이 고객사 회사 회사에서 회사와 사무실 협력사 업체 학교 병원 무엇 무엇부터 어디 어디에 시작하나 너무 바로 아직 전에 안에 앞 뒤에서 한꺼번에 똑같 되나 답하기 물어봄 같을 필요할 없이 대로 아는대로 나 난 내 저 전 걍 그 이 저 더 막 딱 수 말 일 일을 건 걸 걔 얘 애 자 잘 참 꼭 다 네 응 돼 되 줄 한 번 알고 정의 해야 해야지 해야하 이게 이거 그게 그거 저게 이건 그건 하는 하는거 한다 하면 거지 건데 건지 거예요 거임 거냐 거죠 일이 다시 한번 나는 내가 제가 나한테 저는 면접 면접에서 물어보면 처음 들어 말하면 말로 한마디로 한마디 문장 문장으로 한줄 줄로 놈이야 놈이 녀석 애야 같은 그냥 진짜 요즘 알아 알아야 아는 있는 있지 있어 없는 대해서 보통 주로 많이 자주 먼저 그럼 그러면 지금 오늘 어제 아까 방금 사람 친구 팀장님 선배 선배가 회사 회사에서 수업 수업에서 시간 책에서 어디 어디서 언제 얼마나 공부하 배우 배운".split())


def aspects(q: str) -> tuple[str, list]:
    """물은 부분을 떼어 낸 말과, 먼저 보여 줄 항목을 고르는 식"""
    out = []
    for a, b in ASPECT:
        if a.search(q):
            q = a.sub(" ", q)
            out.append(b)
    return q, out


def guide(q: str, items: list) -> tuple[str, list]:
    """이 질문이 기술 하나를 통째로(또는 동작 원리, 특징 같은 한 부분만) 묻는 것이면 그 설명서와 먼저 보여 줄 항목. 다른 말이 남으면(OSPF 인증, BGP 이웃 안 붙음) 따로 있는 카드가 답이므로 빈 값"""
    q = chat(q)
    if ASK_CMD.search(q) or re.search(r"설정|예시|예제|세팅|셋팅|컨피그", q):
        return exact(q, items)
    tell = bool(TELL.search(q))
    best, size, first = "", 0, []
    for it in items:
        if not it.get("gn"):
            continue
        rest, w, own, many = q, 0, False, 0
        for _, _, rx in it["gn"]:
            if m := rx.search(rest):
                many += 1
                own = own or bool(rx.search(it["title"]))
                rest, w = rx.sub(" \0 ", rest), w + len(re.sub(r"[\s-]", "", m[0]))
        w += 0.5 * own if w else 0     # 제목이 바로 그 이름이면 다른 설명서에 곁들여 나온 이름보다 먼저 ('SOAR' 는 SIEM 설명서보다 SOAR 풀이)
        if w <= size:
            continue
        rest = re.sub(r"\0\s*(?:이란|이라는|라는|에서의|에서|에는|으로|이랑|이나|란|는|은|이|가|을|를|의|에|도|로|과|와)?(?![가-힣])", " ", rest).replace("\0", " ")
        if many > 1:      # 메인 모드와 어그레시브 모드처럼 둘을 함께 다룬 풀이면 '차이' 를 물어도 이것
            rest = DIFF.sub(" ", rest)
        rest, asp = aspects(rest)
        if it["id"].startswith("base:wd-") and any(r not in (ASPECT[0][1], ASPECT[2][1]) and not (r is ASPECT[3][1] and "용어" in q) for r in asp):      # 용어 풀이는 짧으므로 종류, 원인, 설계를 물었으면 자세한 카드로
            continue
        left = re.findall(r"[가-힣]+|[A-Za-z0-9]+", _ASKED.sub(" ", _ASKED.sub(" ", rest)))
        if left and (tell or ASPECT[0][1] in asp) and not ASK_SYM.search(rest):      # '뭐야' 하고 물었으면 말투만 남은 것은 넘김. 질문을 좁히는 낱말(이웃, 인증)이나 영문이 남으면 따로 있는 카드가 답
            nm = [rx for _, _, rx in it["gn"]]
            left = [x for x in left if _narrow(x, nm, items)]
        if left and it["id"].startswith("base:gd-"):      # 항목 이름을 콕 집어 물음: 'OSPF 이웃 조건', '802.1X 도입 순서'
            hd = [a for a, _ in it["sec"] if all((_josa(x) or x) in a.replace(" ", "") for x in left)]
            if hd:
                best, size, first = it["id"], w, [re.compile(re.escape(hd[0]))]
                continue
        if not left or (len(asp) == 1 and asp[0] is ASPECT[4][1] and all(x in it["text"] for x in left)):      # 'HSRP 우선순위 기본값' 처럼 값 하나를 물은 것까지
            best, size, first = it["id"], w, asp
    if not best:
        return exact(q, items)
    return best, first if len(first) == 1 else []      # 여러 부분을 함께 물었으면 원래 순서대로 다


def _squash(n: str) -> str:
    return re.sub(r"[\s-]+", "", n).lower()


# 설정서의 이름 가운데 너무 넓거나 '하는 일' 을 말한 것은 설명서 이름으로 쓰지 않음
_WIDE = re.compile(r"설정|구성|명령|추가|만들|켜기|끄기|넣기|바꾸|변경|등록|접속|올리|잊어|까먹|쓰기$|나누기$|^(?:게이트웨이|백업|복구|초기화|롤백|트랙|track|시퀀스|클러스터|클러스터링|캡처|배너|계정|보안|감시|구간|존|zone|포트|회선|dns|ha|rp|rr|ap|vip|api|db|aaa|track)$", re.I)


def _calls(ids: list, rn: dict) -> list:
    return list(dict.fromkeys(n.strip() for i in ids for n in rn.get(i, []) if len(n.strip()) > 2 and not _WIDE.search(n.strip())))


def _traits(sec: list, t: list | None) -> list:
    """설명서에 '왜 쓰나' 나 '특징' 이 없으면 traits.txt 의 것을 넣음. '한마디로' 바로 뒤, 특징은 동작 방식 뒤"""
    if not t:
        return sec
    if t[0] and not any(re.search(r"^왜", a) for a, _ in sec):
        sec = [*sec[:1], ("왜 쓰나", t[0]), *sec[1:]]
    if t[1] and not any(re.search(r"특징|장단점|장점", a) for a, _ in sec):
        n = next((n for n, (a, _) in enumerate(sec) if re.search(r"동작|과정|흐름", a)), next((n for n, (a, _) in enumerate(sec) if a.startswith("왜")), 0))
        sec = [*sec[:n + 1], ("특징", f"- 장점: {t[1]}\n- 한계: {t[2]}"), *sec[n + 1:]]
    return sec


def meant(q: str, rid: str) -> str:
    """설정서가 답하려는 질문이 사실은 뜻을 물은 것이면('초기 설정이 뭐야', 'NTP 시간 맞추기 설명해줘') 그 설명서의 제목. 아니면 빈 글"""
    it = next((x for x in IDX.items if x.get("rcp") and rid in x.get("of", ())), None)
    if not it or not TELL.search(q):
        return ""
    bare = lambda x: flat(re.sub(r"[(),]", " ", x)).lower()
    r = bare(q)
    for n in sorted(map(bare, it["said"].get(rid, ())), key=len, reverse=True):
        if n in r:
            r = r.replace(n, " ", 1)
            if _SETW.search(n) and not (ASK_WHAT.search(r) or re.search(r"대해|관해|특징", r)):      # '초기 설정 알려줘' 는 명령을 달라는 말
                return ""
            return "" if re.search(r"설정|명령|방법|하는 ?법|순서|절차|예시|확인|커맨드|구성", r) or ASK_SYM.search(r) or not TELL.search(r) else it["title"]
    return ""


_SETW = re.compile(r"설정|구성|만들|추가|등록|처음|복구|초기화")
_BARE = re.compile(r"[^가-힣A-Za-z0-9]+")


ABOUT = re.compile(ASK_WHAT.pattern + "|에 ?대해|에 ?관해|" + ASPECT[0][0].pattern + "|" + ASPECT[1][0].pattern)      # 뜻이나 쓰는 까닭을 묻는 말. 'SSH 설정 알려줘' 의 '알려줘' 는 아님


def pair(q: str, items: list) -> list[dict]:
    """둘이나 셋을 견주어 달라는데 그 둘을 다룬 비교 카드가 없으면, 견줄 기술들의 설명서와 용어. 다른 이야기가 더 있으면 빈 목록"""
    q = chat(q)
    if len(q) > 90 or not DIFF.search(q) or ASK_CMD.search(q) or ASK_SYM.search(q) or min((v[0] for v in versus(q, items).values()), default=9) <= 2:
        return []
    hit = []
    for it in items:
        for _, _, rx in it.get("gn") or ():
            hit += [(m.end() - m.start(), m.start(), m.end(), it) for m in rx.finditer(q)]
    got: list = []
    for n, a, b, it in sorted(hit, key=lambda x: (-x[0], not x[3]["id"].startswith("base:gd-"))):      # 긴 이름부터. 겹치는 자리는 한 번만
        if all(b <= y or a >= z for y, z, _ in got):
            got.append((a, b, it))
    got.sort(key=lambda x: x[0])
    out = list({x[2]["id"]: x[2] for x in got}.values())
    if len(got) > 1 and any(all(any(rx.fullmatch(q[a:b]) for _, _, rx in it["gn"]) for a, b, _ in got) for it in items if it.get("gn")):      # 한 설명서가 둘을 함께 다룸(CoS 와 DSCP)
        return []
    if not 2 <= len(out) <= 3 or any(not re.fullmatch(r"[ )]{0,3}(?:설정|기능|방식)? ?(?:이랑|랑|하고|과|와|및|또는|이나|나|은|는|이|가|,|/|vs\.?|or|and|보다|아니면|말고)? ?(?:언제|어떨 때|각각)? ?(?:쓰고|써|쓰는지)?[ ,(]{0,3}", q[a[1]:b[0]], re.I) for a, b in zip(got, got[1:])):
        return []
    rest = q
    for a, b, _ in reversed(got):
        rest = rest[:a] + " \0 " + rest[b:]
    rest = re.sub(r"\0\s*(?:이랑|랑|이|가|은|는|을|를|의|과|와|하고|이나|나|도|로|으로)?(?![가-힣])", " ", rest).replace("\0", " ")
    rest = _ASKED.sub(" ", _ASKED.sub(" ", _FILL.sub(" ", DIFF.sub(" ", _FILL.sub(" ", DIFF.sub(" ", rest))))))
    word = {it["id"]: q[a:b].strip() for a, b, it in reversed(got)}      # '프록시와 CDN' 처럼 여럿을 다룬 설명서는 질문한 말로 부름
    return [{**x, "title": word[x["id"]].upper() if word[x["id"]].isascii() else word[x["id"]]} if re.search(r" [와과] |, ", x["title"]) else x for x in out] if not re.search(r"[A-Za-z0-9]|[가-힣]{2}", rest) else []


def pair_md(L: list[dict]) -> str:
    """설명서 둘이나 셋에서 한마디로, 장점, 한계를 뽑아 표로 나란히 놓고, 저마다 쓰는 까닭을 이어 적음"""
    cell = lambda x: flat(x.replace("|", "/")) or "-"

    def part(it: dict, head: str) -> str:
        return next((b for a, b in it["sec"] if re.search(head, a)), "")

    def mark(it: dict, w: str) -> str:
        return next((ln[len(w) + 3:].strip(" :") for ln in part(it, r"^특징").split("\n") if ln.startswith(f"- {w}")), "")
    first = lambda it: (part(it, r"^한마디로") or it["text"]).split("\n")[0]
    name = [it["title"] for it in L]
    rows = [("한마디로", [first(x) for x in L])] + [(w, [mark(x, w) for x in L]) for w in ("장점", "한계")]
    out = ["| 비교 | " + " | ".join(map(cell, name)) + " |"] + [f"| {h} | " + " | ".join(map(cell, r)) + " |" for h, r in rows if any(r)]
    for it in L:
        if t := part(it, r"^왜|^언제|어디에 쓰|^실무에서"):
            out += [f"#### {it['title']} 쓰는 까닭과 자리", *t.split("\n")[:6]]
    return "\n".join(out)


_CALL: dict = {"of": None, "d": {}}


NEW: list = []


def _deep() -> dict:
    """guides/deep-*.txt: 용어와 짧은 설명서를 길게. 이름 | 왜 필요한가 | 동작과 쓰임 | 장점 | 한계 | 주의할 점. 여러 줄은 ;; 로 나눔"""
    out: dict = {}
    NEW.clear()
    for f in sorted((KDIR / "guides").glob("deep-*.txt")):
        for ln in f.read_text(encoding="utf-8").splitlines():
            if ln.strip() and ln[0] != "#":
                c = [x.strip() for x in re.split(r" \|(?: |$)", ln)]
                if ln[0] == "+":      # 새 용어: 이름들 | 제목 | 한마디로 | 나머지는 같음 | 근거(문서:쪽)
                    NEW.append((c[0][1:].strip(), c[1], c[2], (c[3:] + [""] * 5)[:5], "".join(c[8:9])))
                    continue
                out[c[0]] = (c[1:] + [""] * 5)[:5]
    return out


def _wide(sec: list, d: list | None) -> list:
    """한마디로 → 왜 필요한가 → 동작과 쓰임 → 특징 → (있던 것) → 주의할 점. 이미 있는 항목은 그대로 둠"""
    if not d:
        return sec
    has = lambda r: any(re.search(r, a) for a, _ in sec)
    ls = lambda x: "\n".join("- " + y.strip() + "." * y.strip().endswith("다") for y in x.split(";;") if y.strip())
    new = [("왜 필요한가", d[0])] * bool(d[0] and not has(r"^왜")) + [("동작과 쓰임", ls(d[1]))] * bool(d[1] and not has(r"^동작"))
    if (d[2] or d[3]) and not has(r"특징|장단점"):
        new.append(("특징", "\n".join([f"- 장점: {d[2]}"] * bool(d[2]) + [f"- 한계: {d[3]}"] * bool(d[3]))))
    tail = [("주의할 점" if not has(r"주의할 점") else "더 알아 둘 것", ls(d[4]))] * bool(d[4])
    n = 2 if len(sec) > 1 and re.search(r"^왜", sec[1][0]) else 1
    return [*sec[:n], *new, *sec[n:], *tail]


def of_recipe(rid: str) -> str:
    """설정서와 짝인 설명서의 제목"""
    return next((x["title"] for x in IDX.items if x.get("rcp") and rid in x.get("of", ())), "")


def exact(q: str, items: list) -> tuple[str, list]:
    """설정서 이름을 그대로 부르며 뜻을 물었으면('SSH 접속이 뭐야', '포트 설정 특징') 그 설명서와 물은 항목. '설정' 이 든 이름이라 명령을 물은 것으로 보이기 쉬운 것까지"""
    if len(q) > 60 or not ABOUT.search(q) or ASK_SYM.search(q) or ASK_CMD.search(q):
        return "", []
    if _CALL["of"] is not items:
        _CALL.update(of=items, d={_BARE.sub("", m).lower(): x["id"] for x in sorted(items, key=lambda y: y["id"].startswith("base:gd-")) if x["id"].startswith(("base:gd-", "base:wd-")) for r in [*x.get("said", {}).values(), [k.strip() for k in x["keys"].split(",")]] for n in r for m in (_ASKED.sub(" ", _ASKED.sub(" ", n)), n) if len(m.strip()) > 2})
    names = _CALL["d"]
    r, asp = aspects(re.sub(r"(?:가|이) 뭐", " 뭐", q))
    for c in (q, r):
        c = _BARE.sub("", _ASKED.sub(" ", _ASKED.sub(" ", c))).lower()
        for t in (c, re.sub(r"(?:이란|이라는|란|은|는|이|가|을|를)$", "", c)):
            if t in names:
                return names[t], asp[:1] if len(asp) == 1 else []
    return "", []


def asks_only(q: str) -> bool:
    """묻는 말뿐이고 무엇을 묻는지는 없나: '뭐야?', '왜 써?', '특징은?' """
    return not re.search(r"[가-힣A-Za-z0-9]", _ASKED.sub(" ", _ASKED.sub(" ", aspects(q)[0])))


def named(q: str) -> bool:
    """설정서 이름을 부르며 뜻을 물었나. '초기 설정 알려줘' 는 명령을 달라는 말이므로 아님"""
    return bool(exact(chat(q), IDX.items)[0])


def _guides() -> list[dict]:
    """guides/*.md: '@ id | 제목 | 부르는 이름들 | 설정 예시 카드 | 명령어 카드 | 함께 볼 카드' 와 '= 항목 이름' 으로 나눈 본문"""
    out = []
    p = KDIR / "guides" / "traits.txt"
    tr = {c[0]: c[1:] for ln in (p.read_text(encoding="utf-8").splitlines() if p.exists() else []) if ln.strip() and ln[0] != "#" for c in [[x.strip() for x in (ln + " |").split("|")][:4]]}
    deep = _deep()
    of: dict = {}      # 설정서에 적어 둔 이름들. '음성 vlan 이 뭐야' 처럼 설정서 이름으로 뜻을 물어도 설명서가 답하게
    p = KDIR / "guides" / "of.map"
    for ln in p.read_text(encoding="utf-8").splitlines() if p.exists() else []:
        if ":" in ln and ln[0] != "#":
            a, b = (x.strip() for x in ln.split(":"))
            of.setdefault(b, []).append(a)
    rn = {}
    for f in sorted((KDIR / "recipes").glob("*.txt")):
        for ln in f.read_text(encoding="utf-8").splitlines():
            if ln.startswith("= ") and ln.count(" | ") >= 2:
                a, b, c = (x.strip() for x in ln[2:].split("|")[:3])
                rn[a] = [b, *re.split(r"\(|\)", b)[:1], *c.split(",")]
    for f in sorted((KDIR / "guides").glob("*.md")):
        for c in re.split(r"(?m)^@ ", f.read_text(encoding="utf-8"))[1:]:
            h, body = c.split("\n", 1)
            i, t, k, conf, cmd, more = (x.strip() for x in (h.split("|") + [""] * 5)[:6])
            sec = [tuple(x.strip("\n").split("\n", 1)) for x in re.split(r"(?m)^= ", body)[1:]]
            sec = _wide(_traits(sec, tr.pop(i, None)), deep.pop("gd:" + i, None))
            al = _calls(of.get(i, []), rn)
            out.append({"id": "base:gd-" + i, "kind": "base", "title": t, "keys": k, "text": "\n".join(f"{a}\n{b}" for a, b in sec).strip(), "ref": {}, "mk": makers(t), "sec": sec, "conf": conf, "cmd": cmd, "more": more.split(), "also": al, "rcp": next(iter(of.get(i, [])), ""), "of": of.get(i, []), "said": {r: [n.strip() for n in rn.get(r, []) if len(n.strip()) > 2] for r in of.get(i, [])}})
    have = {_squash(n) for x in out for n in x["keys"].split(",")}
    p = KDIR / "guides" / "terms.txt"      # 용어 사전: 한 줄에 용어 하나
    for ln in p.read_text(encoding="utf-8").splitlines() if p.exists() else []:
        if ln.strip() and ln[0] != "#":
            k, t, a, b, more = (x.strip() for x in ln.split(" | "))
            # 찾는 데 쓰는 text 는 짧게 둠. 길면 엉뚱한 질문의 낱말까지 품어 '모르는 질문' 을 못 가림
            sec = _wide([("한마디로", a), ("실무에서", b)], deep.pop(k.split(",")[0].strip(), None))
            out.append({"id": "base:wd-" + re.sub(r"[^a-z0-9가-힣]+", "-", t.lower()).strip("-"), "kind": "base", "title": t, "keys": k, "text": f"{a}\n{b}", "ref": {}, "mk": makers(t), "sec": sec, "conf": "", "cmd": "", "more": more.split()})
    for k, t, a, d, src in NEW:
        sec = _wide([("한마디로", a)], d)
        out.append({"id": "base:wd-" + re.sub(r"[^a-z0-9가-힣]+", "-", t.lower()).strip("-"), "kind": "base", "title": t, "keys": k, "text": f"{a}\n{d[0]}", "ref": _ref(src) if src else {}, "mk": makers(t), "sec": sec, "conf": "", "cmd": "", "more": []})
    have |= {_squash(n) for x in out if x["id"].startswith("base:wd-") for n in x["keys"].split(",")}
    for x in out:      # 다른 설명서나 용어의 이름과 겹치는 것은 그쪽이 먼저
        x["also"] = [n for n in x.get("also", []) if _squash(n) not in have]
    return out


def guide_md(it: dict, by: dict, first: list = ()) -> str:
    """설명서 하나를 글로. 설정 예시와 확인 명령은 이미 있는 카드에서 가져와 붙이고, 물어본 항목을 앞으로"""
    S = [(a, told(article(b), it.get("mk"))) for a, b in it["sec"]]
    has = lambda r: any(re.search(r, a) for a, _ in S)
    add = []
    cfg = not has(r"^설정|^기본 설정|적는 (?:방법|요령)|켜기|설정 순서")
    chk = not has(r"확인하는 법|자주 쓰는 명령|매일 쓰는|상태 보기")
    if it.get("rcp"):      # 같은 기술의 설정서가 있으면 그것을. 줄마다 설명이 붙고 확인 명령에 무엇이 보여야 하는지까지 있음
        import recipes as R
        if e := R.sample(it["rcp"]):
            add += [("설정 예시", e[0])] * cfg + [("확인 명령", e[1])] * chk
            cfg = chk = False
    c = by.get("base:" + it["conf"]) if it["conf"] else None
    if c and cfg:
        add.append(("설정 예시", told(article(c["text"]), c.get("mk"))))
    c = by.get("base:" + it["cmd"]) if it["cmd"] else None
    if c and chk:
        rows, on = [], True
        for ln in told(article(c["text"]), c.get("mk")).split("\n"):
            if ln.startswith("### "):
                on = not rows or bool(re.search(r"확인|상태|보기", ln))
            elif on and re.match(r"`.+` :: .", ln) and re.match(r"`(?:show|display|get|diagnose|test|ping|ip (?:a|r|-|link|neigh)|ss|ipconfig|esxcli|kubectl|docker|nslookup|Get-|Test-)", ln):
                rows.append(ln)
        if len(rows) > 1:
            add.append(("확인 명령", "\n".join(rows[:8])))
    at = next((n for n, (a, _) in enumerate(S) if re.search(r"문제|안 될 때", a)), len(S))
    S[at:at] = add
    if first:
        hit = [x for x in S if any(r.search(x[0]) for r in first)]
        S = hit + [x for x in S if x not in hit]
    return "\n".join(f"#### {a}\n{b}" for a, b in S)


# ---------------------------------------------------------------- 지식 카드 → 읽기 좋은 글 (모델을 거치지 않고 그대로 보여 줄 때)
_VERB = r"(?:permit|deny|show|display|debug|undebug|clear|reset|diagnose|execute|get|test|ip|ipv6|no|switchport|spanning-tree|channel-group|standby|vrrp|neighbor|network|router|interface|vlan|aaa|snmp-server|logging|ntp|crypto|service-policy|copy|write|reload|install|request|set|commit|rollback|esxcli|vim-cmd|kubectl|docker|systemctl|journalctl|nmcli|firewall-cmd|openssl|ping|traceroute|tracert|nslookup|dig|netstat|ipconfig|gpupdate|gpresult|dcdiag|repadmin|w32tm|chkdsk|sfc|tcpdump|iperf3|packet-tracer|capture|failover)"
_INLINE = re.compile(r"(?<![\w`./\-])(" + _VERB + r"(?: [A-Za-z0-9<][^\s가-힣,()`]*(?:<[^<>]{1,24}>)?){1,9})(?=[\s,.()]|$)")
_ROWS = re.compile(r"^(.*?\S) :: (.*)$")


def _code(ln: str) -> bool:
    """명령이나 설정 줄인가. 한글은 <바꿀 값> 과 따옴표 안에만 있을 수 있음"""
    if ln.startswith("|"):
        return False
    a = ln.split(" :: ")[0]
    return bool(a.strip()) and not _HAN.search(re.sub(r"<[^<>]*>|\"[^\"]*\"", "", a)) and not re.fullmatch(r"[A-Z][^=]*:|[A-Z][A-Za-z ,/]*", a.strip())


def _say(ln: str) -> str:
    ln = _INLINE.sub(lambda m: "`" + m[1].rstrip(".") + "`" + ("." if m[1].endswith(".") else ""), ln)
    return re.sub(r"^(\s*(?:- |\d+[.)] )?)([가-힣A-Za-z0-9][^:`.?!]{0,28}): (?=\S)", r"\1**\2:** ", ln, count=1)


def article(text: str) -> str:
    """명령 줄은 '`명령` :: 설명' 또는 코드 묶음으로, 짧은 줄은 소제목으로"""
    L, out, i = [x.rstrip() for x in text.split("\n") if x.strip()], [], 0
    lst = lambda x: re.match(r"\s*(?:- |\d+[.)] )", x)
    while i < len(L):
        ln = L[i]
        if ln.strip() in ("```", "```cfg"):      # 통째로 복사할 것. 닫는 줄까지 그대로. ```cfg 는 '명령 :: 설명'
            j = next((k for k in range(i + 1, len(L)) if L[k].strip() == "```"), len(L) - 1)
            out += [ln.strip(), *(x.replace(" :: ", "\t", 1) if len(ln) > 3 else x for x in L[i + 1:j]), L[j]]
            i = j + 1
            continue
        if ln.startswith("|"):      # 비교표는 그대로
            out.append(ln)
            i += 1
            continue
        if _code(ln) and not (lst(ln) and not (i and _code(L[i - 1]))):
            j = i
            while j < len(L) and _code(L[j]):
                j += 1
            g, i = L[i:j], j
            ann = [m for m in map(_ROWS.match, g) if m]
            if ann and (len(ann) * 2 >= len(g) or (len(ann) * 4 >= len(g) and not any(x[0] == " " for x in g))):
                out += [f"`{m[1].strip()}` :: {m[2]}" if (m := _ROWS.match(x)) else f"`{x.strip()}` :: " for x in g]
            else:      # 설정은 통째로 복사할 수 있게 한 묶음으로 두고, 적어 둔 설명은 그 줄 옆에
                out += ["```cfg" if ann else "```", *(f"{m[1].rstrip()}\t{m[2]}" if (m := _ROWS.match(x)) else x.rstrip() for x in g), "```"]
            continue
        nx = L[i + 1] if i + 1 < len(L) else ""
        if nx and len(ln) <= 46 and not lst(ln) and not re.search(r"[.다요]$", ln) and " :: " not in ln and (_code(nx) or lst(nx) or nx[0] == "|") and ": " not in ln:
            out.append("### " + ln.rstrip(":"))
        elif m := _ROWS.match(ln):
            out.append(f"- {_say(m[1])}: {m[2]}")
        else:
            out.append(_say(ln))
        i += 1
    return "\n".join(out)


PREFIX = {"vs-": "vmware", "vsan-": "vmware", "nsx-": "vmware", "vs9-": "vmware", "fgt-": "fortinet", "pan-": "paloalto", "win-": "windows", "lin-": "linux", "aws-": "aws", "aci-": "aci", "ise-": "ise", "wlc-": "wlc", "nxos-": "nexus", "vpc-": "nexus",
          "junos-": "juniper", "aruba-": "aruba", "k8s-": "k8s", "docker-": "docker", "ftd-": "ftd", "sdwan-": "sdwan"}


def makers(s: str) -> set:
    return {v for v, r in _VRX if r.search(s)}


def _base() -> list[dict]:
    """network.md 와 topics/*.md. 한 항목: '## id | 제목 | 찾을 말 | 출처' 와 본문. 출처는 비어 있을 수 있음"""
    out: dict = {}
    for f in [KDIR / "network.md", *sorted((KDIR / "topics").glob("*.md"))]:
        cur = None
        for ln in f.read_text(encoding="utf-8").splitlines():
            if ln.startswith("## "):
                i, t, k, src = (x.strip() for x in (ln[3:].split("|") + ["", "", ""])[:4])
                cur = {"id": "base:" + i, "kind": "base", "title": t, "keys": k, "text": "", "ref": _ref(src) if src else {}, "mk": makers(t) | {v for p, v in PREFIX.items() if i.startswith(p)}}
                out[i] = cur
            elif cur is not None:
                cur["text"] += ln + "\n"
    return [{**x, "text": x["text"].strip()} for x in out.values()] + _guides()


def docs_list() -> list[dict]:
    out = []
    for p in DOCS.glob("*.json"):
        d = A.jread(p, None)
        if isinstance(d, dict) and d.get("id"):
            out.append({"id": d["id"], "name": d["name"], "by": d.get("by", ""), "t": d.get("t", 0), "chars": len(d.get("text", ""))})
    return sorted(out, key=lambda x: -x["t"])


def doc_add(name: str, text: str, by: str) -> dict:
    d = {"id": secrets.token_hex(6), "name": CTRL.sub(" ", name).strip()[:120], "text": scrub(text)[:MAX_DOC_CHARS], "by": by, "t": int(time.time() * 1000)}
    A.jwrite(A.inside(DOCS, d["id"] + ".json"), d)
    IDX.stamp = None
    return {k: d[k] for k in ("id", "name", "by", "t")} | {"chars": len(d["text"])}


def _names(tid: str, ids) -> str:
    try:
        return E.node_names(tid, list(ids or []))
    except Exception:
        return ""


def _records() -> list[dict]:
    """업무 기록 → 조각. 장애 보고서와 자동 사례가 겹치면 사람이 쓴 보고서만"""
    out, seen = [], set()
    evs = {e["id"]: e for e in list(A.EVENTS)}
    for x in E.col_all("inc"):
        if not (x.get("cause") or x.get("action") or x.get("prevent")):
            continue
        e = evs.get(x.get("ev")) or {}
        seen.add(x.get("ev"))
        out.append({"id": f"inc:{x.get('ev')}", "kind": "inc", "tid": e.get("tid", ""), "t": e.get("t", ""), "view": "incidents",
                    "title": f"{e.get('name') or '장애'} · {e.get('msg', '')[:80]}".strip(" ·"),
                    "text": f"증상: {e.get('msg', '')}\n원인: {x.get('cause', '')}\n조치: {x.get('action', '')}\n재발 방지: {x.get('prevent', '')}"})
    try:
        import brain as B
        for c in list(B.M.cases)[-2000:]:
            if c["id"] in seen or not (c.get("cause") or c.get("action")) or c.get("useful") is False:
                continue
            out.append({"id": f"case:{c['id']}", "kind": "case", "tid": c.get("tid", ""), "t": c.get("t", ""), "view": "agent",
                        "title": f"{c.get('name') or '장애'} · {c.get('msg', '')[:80]}",
                        "text": f"증상: {c.get('msg', '')}\n원인: {c.get('cause', '')}\n조치: {c.get('action', '')}\n재발 방지: {c.get('prevent', '')}"})
    except Exception as ex:
        print("kb cases", type(ex).__name__)
    ST = {"draft": "초안", "review": "승인 대기", "approved": "승인됨", "running": "실행 중", "done": "완료", "failed": "실패", "rolledback": "롤백함", "rejected": "반려", "cancelled": "취소"}
    for x in E.col_all("chg"):
        if x.get("_deleted"):
            continue
        t = (x.get("runs") or [{}])[-1].get("t", "")
        out.append({"id": f"chg:{x.get('id')}", "kind": "chg", "tid": x.get("tid", ""), "t": t, "view": "changes", "title": f"{x.get('title', '변경')} ({ST.get(x.get('status'), x.get('status', ''))})",
                    "text": f"대상: {_names(x.get('tid', ''), x.get('nodes'))}\n내용: {x.get('desc', '')}\n적용 명령:\n{x.get('cmds', '')}\n롤백:\n{x.get('rollback', '')}"})
    for x in E.col_all("note"):
        if x.get("_deleted"):
            continue
        cm = "\n".join(f"{c.get('by', '')}: {c.get('text', '')}" for c in x.get("comments") or [] if isinstance(c, dict))
        out.append({"id": f"note:{x.get('id')}", "kind": "note", "tid": x.get("tid", ""), "t": str(x.get("updated", "")), "view": "notes",
                    "title": f"{x.get('title', '메모')}{' (완료)' if x.get('done') else ''}", "text": f"{x.get('body', '')}\n{cm}"})
    return out


def _cfg_chunks(name: str, body: str) -> list[tuple[str, str]]:
    """설정을 덩어리(interface · router · acl …)별로. 짧은 전역 줄은 모아서"""
    out, cur, glob = [], [], []
    for ln in body.splitlines():
        if not ln.strip() or ln.strip() == "!":
            continue
        if ln[:1] in (" ", "\t") and cur:
            cur.append(ln)
            continue
        if len(cur) > 1:
            out.append((cur[0].strip(), "\n".join(cur)))
        elif cur:
            glob.append(cur[0])
        cur = [ln]
    if len(cur) > 1:
        out.append((cur[0].strip(), "\n".join(cur)))
    elif cur:
        glob.append(cur[0])
    for i in range(0, len(glob), 14):
        out.append(("전역 설정", "\n".join(glob[i:i + 14])))
    return [(h[:80], t[:CHUNK * 2]) for h, t in out]


P_BASE, P_PREC, P_TIT, P_ALIKE = 0.65, 0.35, 0.2, 1.6


def _examples() -> list[tuple[str, list[str]]]:
    """질문 예시 (asks.txt): '이렇게 물으면 이 카드'. 카드 본문에 없는 말투로 물어도 찾게 함"""
    p = KDIR / "asks.txt"
    out = []
    for ln in p.read_text(encoding="utf-8").splitlines() if p.exists() else []:
        if ln.strip() and ln[0] != "#" and "|" in ln:
            a, b = ln.rsplit("|", 1)
            out += [(x.strip(), b.split()) for x in a.split(" / ") if x.strip()]
    return out


def kd_fit(it: dict, mk: set, ask: str) -> bool:
    """물어본 장비의 카드인가. 화웨이를 물었는데 Cisco 명령을 답으로 내지 않게, 그 반대도"""
    m = it.get("mk") or set()
    if it["kind"] != "base" or it.get("vs") or it.get("sec") or (it["id"][5:7] == "b-" and (ask == "what" or not mk & OTHER)):
        return True
    return bool(m & mk) if mk & OTHER else not m or bool(m & mk)


def _same(q: str) -> str:
    return re.sub(r"[\s?!.,~'\"]+", "", str(q)).lower()


class Index:
    """원본이 바뀌었을 때만 다시 만듦. 장비 설정은 백업 파일 이름이 바뀐 장비만 다시 읽음"""

    def __init__(self):
        self.stamp = None
        self.items: list[dict] = []
        self.df: Counter = Counter()
        self.base_cache: tuple | None = None
        self.ex: list = []
        self.inv: dict = {}
        self.same: dict = {}
        self.avg = 1.0
        self.cfg_cache: dict = {}
        self.checked = 0.0
        self.lock = threading.Lock()

    def _stamp(self):
        fs = [E.col_path(c) for c in ("inc", "chg", "note")] + [KDIR / "network.md", KDIR / "asks.txt", *(KDIR / "topics").glob("*.md"), A.DATA / "brain" / "cases.json"]
        s = [(p.name, p.stat().st_mtime_ns) for p in fs if p.exists()]
        s += sorted((p.name, p.stat().st_mtime_ns) for p in DOCS.glob("*.json"))
        root = A.DATA / "backups"
        s += sorted((str(d), d.stat().st_mtime_ns) for d in root.glob("*/*") if d.is_dir())
        return tuple(s)

    def _configs(self) -> list[dict]:
        out, live = [], set()
        for t in A.all_topos():
            for n in t.get("nodes", []):
                try:
                    d = A.inside(A.DATA / "backups", A.safe_id(t["id"]), A.safe_id(n["id"]))   # bk_dir 은 폴더를 만들어서 쓰지 않음
                    fs = sorted(d.glob("*.txt")) if d.is_dir() else []
                except Exception:
                    continue
                if not fs:
                    continue
                k = (t["id"], n["id"])
                live.add(k)
                if self.cfg_cache.get(k, ("",))[0] != (fs[-1].name, n["name"]):
                    ch = [{"id": f"cfg:{t['id']}/{n['id']}#{i}", "kind": "cfg", "tid": t["id"], "node": n["id"], "t": fs[-1].stem, "view": "map",
                           "title": f"{n['name']} 설정 · {h}", "keys": n["name"], "text": x} for i, (h, x) in enumerate(_cfg_chunks(n["name"], scrub(A.bk_read(fs[-1])[:600_000])))]
                    self.cfg_cache[k] = ((fs[-1].name, n["name"]), [self._prep(c) for c in ch])
                out += self.cfg_cache[k][1]
        for k in set(self.cfg_cache) - live:
            self.cfg_cache.pop(k)
        return out

    @staticmethod
    def _prep(it: dict) -> dict:
        tf = Counter((toks if it["kind"] == "cfg" else dtoks)(it["text"]))      # 설정 백업은 양이 많고 이미 명령어라 말 맞추기가 필요 없음
        for w in dtoks(it["title"]):
            tf[w] += 2
        for w in dtoks(it.get("keys", "")):
            tf[w] += 3
        tt = about(it["title"]) if it["kind"] == "base" else frozenset()
        return {**it, "gn": names(", ".join([it["keys"].replace(" / ", ", "), *it.get("also", [])])) if it.get("sec") else None, "vs": names(it["keys"]) if it["id"].startswith("base:v-") else None, "low": (it["title"] + it["text"]).lower() if it["id"].startswith("base:v-") else "", "tf": tf, "len": sum(tf.values()) or 1, "head": frozenset(dtoks(it["title"] + " " + it.get("keys", ""))), "tt": tt, "ta": tt | frozenset(qtoks(it["title"]))}

    def build(self) -> None:
        tok = A.F.CTX_USER.set(None)                    # 색인은 전체 자료로 만들고, 찾을 때 사용자 권한으로 거름
        try:
            with self.lock:      # 여러 사람이 동시에 물어도 한 번만 다시 만듦
                self._build()
        finally:
            A.F.CTX_USER.reset(tok)

    def _build(self) -> None:
        now = time.time()
        if self.stamp is not None and now - self.checked < 3:
            return
        st = self._stamp()
        self.checked = now
        if st == self.stamp:
            return
        ks = tuple((p.name, p.stat().st_mtime_ns) for p in (KDIR / "network.md", KDIR / "asks.txt", *sorted((KDIR / "topics").glob("*.md")), *sorted((KDIR / "guides").glob("*.*")), *sorted((KDIR / "recipes").glob("*.txt"))) if p.exists())
        if self.base_cache is None or self.base_cache[0] != ks:      # 카드와 질문 예시는 파일이 바뀔 때만 다시 준비 (기록이 하나 늘 때마다 하면 2초씩 걸림)
            E0 = _examples()
            ex = [(frozenset(qtoks(q)), makers(q), ids) for q, ids in E0]
            same: dict = {}
            for q, ids in E0:
                same.setdefault(_same(q), set()).update("base:" + i for i in ids)
            inv: dict = {}
            for n, (ws, _, _) in enumerate(ex):
                for w in ws:
                    inv.setdefault(w, []).append(n)
            self.base_cache = (ks, [self._prep(x) for x in _base()], ex, inv, same)
        items = list(self.base_cache[1])
        for p in DOCS.glob("*.json"):
            d = A.jread(p, None)
            if not isinstance(d, dict):
                continue
            for i, c in enumerate(_split(d.get("text", ""))):
                items.append(self._prep({"id": f"doc:{d['id']}#{i}", "kind": "doc", "title": d["name"], "text": c, "t": str(d.get("t", ""))}))
        for r in _records():
            r["title"], text = scrub(r["title"]), scrub(r["text"])
            for i, c in enumerate(_split(text)[:6]):
                items.append(self._prep({**r, "id": f"{r['id']}#{i}" if i else r["id"], "text": c}))
        items += self._configs()
        df = Counter()
        for it in items:
            df.update(it["tf"].keys())
        self.ex, self.inv, self.same = self.base_cache[2:]
        self.items, self.df = items, df
        self.avg = sum(x["len"] for x in items) / max(1, len(items))
        self.stamp = st

    def _alike(self, q: str, mk: set) -> dict:
        """질문 예시와 얼마나 닮았는지 (0~1). 카드마다 가장 닮은 예시 하나만 봄"""
        N = len(self.ex) + 1
        val = lambda w: math.log(1 + N / (1 + len(self.inv.get(w, ())))) * (1.3 if w[0] < "가" else 0.8)
        ws = set(qtoks(q))
        me, hit = sum(val(w) for w in ws), Counter()
        for w in ws:
            for n in self.inv.get(w, ()):
                hit[n] += val(w)
        out: dict = {}
        for n, h in hit.most_common(400):
            xs, m, ids = self.ex[n]
            if m != mk and (m or mk) and not m & mk:      # 다른 제조사의 예시
                h *= 0.6
            sim = 2 * h / (me + sum(val(w) for w in xs))
            for i in ids:
                if sim > out.get(i, 0):
                    out[i] = sim
        return out

    def search(self, q: str, k: int = 6, tid: str = "", kinds: set | None = None, extra: str = "", hint: str = "", loose: bool = False, near: dict | None = None, whole: bool = True) -> list[dict]:
        may = A.F.allowed_topos(A.F.CTX_USER.get())
        self.build()
        raw, q = q, chat(q)
        subj = subject(q)
        qt = Counter({w: (1.3 if w[0] < "가" else 1.0) * (1.0 if w in subj else 0.2) for w in qtoks(q)})   # 프로토콜 · 명령 이름(영문)이 조사보다 중요
        for w in dtoks(extra):                      # 용어 사전에서 온 말
            qt[w] = max(qt[w], 0.9)
        gd, first = guide(q, self.items) if whole and (not kinds or "base" in kinds) and not versus(q, self.items) else ("", [])
        if gd and any(re.match(r"base:(?:qa|wx|o[cdfiknpsw])-", i) for i in (self.same.get(_same(raw)) or self.same.get(_same(q)) or ())):      # 사람이 정해 둔 짧은 질문과 똑같음
            gd, first = "", []
        if not (qt or gd) or not self.items:
            return []
        N, out = len(self.items), []
        idf = {w: math.log(1 + (N - self.df.get(w, 0) + 0.5) / (self.df.get(w, 0) + 0.5)) for w in qt}
        # 주제 낱말이 항목에 얼마나 들어 있는지. 영문(bgp, nat, 9300)은 빠지면 다른 이야기라 크게 깎음
        sa = {w: idf[w] for w in subj if w in idf and w[0] < "가" and self.df.get(w) and (len(w) > 1)}
        sk = {w: idf[w] for w in subj if w in idf and w[0] >= "가" and self.df.get(w)}
        ta, tk_ = sum(sa.values()), sum(sk.values())

        def cover(d: dict, tot: float, it: dict) -> float:
            return sum(v * (1.0 if w in it["head"] else 0.6 if w in it["tf"] else 0.0) for w, v in d.items()) / tot if tot else 1.0
        top = sum(sorted((idf[w] * qt[w] for w in qt if self.df.get(w)), reverse=True)[:8]) or 1
        past = bool(re.search(r"지난|예전|전에|과거|그때|저번|이력|사례", q))
        confq = bool(re.search(r"설정|config|콘피그|interface|인터페이스|acl|vlan \d|걸려", q, re.I))
        mk = makers(q) or makers(hint)
        ask = "sym" if ASK_SYM.search(q) else "cmd" if ASK_CMD.search(q) else "cfg" if ASK_CFG.search(q) else "what" if ASK_WHAT.search(q) else ""
        like = {"base:" + i: v for i, v in self._alike(q, mk).items()} if not kinds or "base" in kinds else {}
        for i, v in (near or {}).items():      # 뜻으로 찾은 것 (켰을 때만)
            like[i] = max(like.get(i, 0.0), v)
        said = self.same.get(_same(raw), ()) or self.same.get(_same(q), ())      # 질문 예시와 글자까지 같은 질문. 사람이 정해 둔 카드가 하나면 그것이 먼저 (명령어 모음은 사전이 더 콕 집어 답하므로 뺌)
        said = said if len(said) == 1 and (not (i := next(iter(said))).startswith("base:q-") or i in ("base:q-linadm", "base:q-winadm")) else ()
        vs = versus(q, self.items) if not kinds or "base" in kinds else {}
        if any(i.startswith("base:qa-") for i in said):      # 똑같은 질문을 사람이 정해 두었으면 그 카드
            vs = {}
        best = min(vs, key=lambda i: vs[i]) if vs else ""
        for it in self.items:
            if kinds and it["kind"] not in kinds:
                continue
            if may is not None and (it.get("tid") not in may if it.get("tid") else it["kind"] in ("inc", "case", "chg", "note", "cfg")):
                continue
            if it.get("tid") and tid and it["tid"] != tid:
                continue
            s = 0.0
            for w, qw in qt.items():
                f = it["tf"].get(w)
                if f:
                    s += qw * idf[w] * f * 2.2 / (f + 1.2 * (0.35 + 0.65 * it["len"] / self.avg))
            al = like.get(it["id"], 0.0)
            if s <= 0 and al < 0.5 and it["id"] not in (best, gd):
                continue
            kd, bm = it["kind"], 0.0
            ca, ck = cover(sa, ta, it), cover(sk, tk_, it)
            s *= (0.2 + 0.8 * ca) * (0.6 + 0.4 * ck)
            ca, ck = max(ca, al), max(ck, al)
            s *= 1.35 if past and kd in ("inc", "case", "chg", "note") else 1.0
            s *= 0.45 if kd == "cfg" and not confq else 1.0
            s *= 1.15 if kd in ("inc", "doc") else 1.0
            if kd == "base" and it["id"].startswith("base:qa-") and it["id"] not in said:      # 짧은 문답은 비슷하게 물었을 때만 앞으로. 장애나 명령을 물으면 뒤로
                s *= 0.5 if ask in ("sym", "cmd", "cfg") else 0.8
            if kd == "base":      # 물어본 장비의 항목을 먼저, 다른 제조사 항목은 뒤로
                m = it["mk"]
                s *= _want(it["id"][5:], ask)
                wt = lambda ws: sum(1.0 if w[0] < "가" else 0.4 for w in ws)      # 제목이 물어본 것에 딱 맞을수록 앞 (bgp → 'BGP 명령어 모음' > 'Nexus OSPF, BGP, HSRP')
                hit = wt(it["tt"] & subj)
                hit2 = wt(it["ta"] & subj)
                s *= P_BASE + P_PREC * hit / (wt(it["tt"]) or 1) + P_TIT * hit2 / (wt(subj) or 1)
                s *= (1.5 if m & mk else 0.25 if m else 0.42 if mk & OTHER else 0.9) if mk else (0.6 if m & OTHER else 0.82 if m else 1.0)
                if mk and it["id"][5:8] in DAILY:      # 'nexus 재부팅 원인' 처럼 장비를 콕 집었으면, 서버와 PC 이야기를 두루 다룬 카드는 뒤로
                    s *= 0.6
                bm = s
                s += top * P_ALIKE * al ** 2 * (0.4 if mk and m and not m & mk else 1.0)
                if it.get("sec"):      # 기술 하나를 통째로 물었으면 설명서, 아니면 따로 있는 짧은 카드 먼저
                    if it["id"] == gd:
                        s += top * 6
                        ca = ck = 1.0
                    else:
                        s *= 0.3
                if it["id"] in said:
                    s += top * 2.5
                    ca = ck = 1.0
                if it.get("vs") and it["id"] not in vs:      # 둘을 함께 묻지 않았으면 비교 카드는 뒤로
                    s *= 0.35 if ask in ("sym", "cmd", "cfg") else 0.5
                elif it["id"] == best and vs[best][0] <= 2:      # 딱 이 둘을 물음
                    s += top * 6
                    ca = ck = 1.0
                elif it["id"] in vs and vs[it["id"]][0] <= 2:
                    s += top * 0.8
            elif near:
                bm = s
                s += top * P_ALIKE * 0.6 * al ** 2
            out.append((s, it, min(ca, ck if tk_ else 1.0), bm or s))
        out.sort(key=lambda x: -x[0])
        res, per = [], Counter()
        for s, it, cv, bm in out:
            rel = s / (top * 1.3)
            if rel < (0.03 if loose else 0.09 if past and it["kind"] != "base" else 0.12) or (res and s < res[0]["raw"] * (0.12 if loose else 0.5)):      # 겨우 겹치는 자료는 넣지 않음 (엉뚱한 근거 방지)
                break
            src = it["id"].split("#")[0]
            if per[src] >= 2:
                continue
            per[src] += 1
            res.append({x: it[x] for x in ("id", "kind", "title", "text", "ref", "keys") if x in it} | {"t": it.get("t", ""), "view": it.get("view", ""), "node": it.get("node", ""), "score": round(min(1, rel), 3), "raw": s, "bm": bm, "cover": round(cv, 3), "ask": ask, "fit": it["id"] in said or kd_fit(it, mk, ask), "vs": it["id"] == best and vs[best][0] <= 2, "gd": it["id"] == gd, "said": it["id"] in said, "first": first, "head": it["head"]})
            if len(res) >= k:
                break
        return res


IDX = Index()


def said(q: str) -> str:
    """질문 예시와 글자까지 같은 질문이면 그 카드. 여럿이면 빈 글"""
    IDX.build()
    d = IDX.same.get(_same(q)) or ()
    return next(iter(d)) if len(d) == 1 else ""


def cards_by(ids: list) -> dict:
    """색인에 올라 있는 기본 지식 카드 (설명서에 붙일 것과 함께 볼 카드)"""
    w = set(ids)
    return {x["id"]: x for x in IDX.items if x["id"] in w}


def md(c: dict) -> str:
    """카드 하나를 화면에 보일 글로"""
    it = cards_by([c["id"]]).get(c["id"]) if c["id"].startswith(("base:gd-", "base:wd-")) else None
    return guide_md(it, cards_by(["base:" + it["conf"], "base:" + it["cmd"]]), c.get("first") or ()) if it else told(article(c["text"]), c.get("mk") or (cards_by([c["id"]]).get(c["id"]) or {}).get("mk"))


# 카드에 적힌 제조사 → 명령 풀이의 장비. 제조사가 없으면 명령의 꼴로 짐작
_OSOF = {"nexus": "nxos", "juniper": "junos", "arista": "eos", "aruba": "aoscx", "huawei": "huawei", "h3c": "h3c", "fortinet": "fortios", "paloalto": "panos", "asa": "asa", "ftd": "asa", "iosxr": "iosxr", "wlc": "wlc", "mds": "mds", "linux": "linux", "docker": "linux", "nginx": "linux", "windows": "windows", "checkpoint": "checkpoint", "extreme": "exos", "vmware": "esxi", "aci": "aci", "sdwan": "sdwan"}


def _which(L: list[str], mk) -> list[str]:
    a = "\n".join(L)
    g = ["fortios"] if re.search(r"(?m)^\s*(?:config (?:system|firewall|router|vpn|user|log|wireless)|diagnose |execute |get (?:system|router|vpn))", a) else ["huawei", "h3c"] if re.search(r"(?m)^\s*(?:display|undo|system-view|sysname) ?", a) else ["junos", "panos", "srx"] if re.search(r"(?m)^\s*set [a-z]", a) else []
    return list(dict.fromkeys([*g, *(_OSOF[m] for m in ("nexus", *sorted(mk or ())) if m in (mk or ()) and m in _OSOF), "iosxe", "nxos", "linux", "windows"]))


def told(md: str, mk=()) -> str:
    """카드에서 뜻을 적지 않은 명령에, 장비마다의 명령 풀이를 붙임. 절반도 모르는 묶음은 그대로 둠"""
    import cmds as C
    import gloss as G
    L, out, i = md.split("\n"), [], 0
    while i < len(L):
        if L[i] in ("```", "```cfg"):
            j = next((k for k in range(i + 1, len(L)) if L[k] == "```"), len(L))
            g = L[i + 1:j]
            raw = [x.split("\t")[0] for x in g]
            real = [n for n, x in enumerate(raw) if x.strip() and x.strip()[0] not in "!#;"]
            best: list = []
            for o in _which(raw, mk):
                d = [e for _, e in G.block(o, raw)]
                d = [e or (C.see(o, raw[n]) if n in real and re.match(r"\s*(?:show|display|get|diagnose) ", raw[n]) else "") for n, e in enumerate(d)]
                d = ["" if C._VAGUE.match(e) else e for e in d]
                if sum(map(bool, d)) > sum(map(bool, best)):
                    best = d
            if best and sum(map(bool, best)) * 2 >= len(real) or L[i] == "```cfg":
                out += ["```cfg", *(x if "\t" in x or not (best and best[n]) else f"{x}\t{best[n]}" for n, x in enumerate(g)), "```"]
            else:
                out += [L[i], *g, "```"]
            i = j + 1
            continue
        if m := re.match(r"`(.+)` :: *$", L[i]):
            e = next((e for o in _which([m[1]], mk) if (e := C.see(o, m[1]))), "")
            out.append(f"`{m[1]}` :: {e}")
        else:
            out.append(L[i])
        i += 1
    return "\n".join(out)


def beside(c: dict) -> list[dict]:
    """설명서와 함께 볼 카드. 설명서에 적어 둔 순서대로"""
    it = cards_by([c["id"]]).get(c["id"]) or {}
    d = cards_by(["base:" + i for i in it.get("more", [])])
    return [{k: d[i].get(k, "") for k in ("id", "kind", "title", "text", "ref", "keys")} | {"cover": 1.0, "raw": 0.0, "fit": True, "vs": False, "gd": False, "head": d[i]["head"]} for i in ("base:" + x for x in it.get("more", [])) if i in d]


def one(i: str) -> dict | None:
    """카드 하나를 찾은 결과와 같은 모양으로"""
    it = cards_by([i]).get(i)
    return {k: it.get(k, "") for k in ("id", "kind", "title", "text", "ref", "keys")} | {"t": "", "view": "", "node": "", "cover": 0.55, "raw": 1.0, "fit": True, "ask": "", "vs": False, "gd": False, "head": it["head"]} if it else None


def eval_questions() -> list[dict]:
    return json.loads((KDIR / "eval.json").read_text(encoding="utf-8"))["questions"]


def stats() -> dict:
    IDX.build()
    c = Counter(x["kind"] for x in IDX.items)
    return {"total": len(IDX.items), "kinds": [{"kind": k, "name": KIND[k], "n": c.get(k, 0)} for k in KIND if k not in ("lib", "screen")]}
