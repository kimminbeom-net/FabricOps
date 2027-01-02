"""장비 사양: 모델 번호나 제품 이름으로 물으면 데이터시트에서 옮긴 값을 바로 답함 (모델을 쓰지 않음)

  "C9300-48P 사양"              → 그 모델의 포트, PoE, 속도와 그 제품군에 똑같은 한도
  "9200L 48포트 PoE 전력"        → 제품군의 모델 표
  "C9300-48P 랑 C9200-48P 차이"   → 나란히 비교
  "시스코 48포트 PoE 10G 업링크 스위치 모델"  → 조건에 맞는 모델

파일은 knowledge/specs/*.txt. '% id | 이름 | 부르는 이름들 | 종류 | 한마디로 | 문서 | 주소 | 확인한 때',
'= 항목 | 값' (모든 모델에 같음), '@ 모델 | 칸 이름들' 아래로 모델마다 한 줄, '! 조심할 것'
"""
from __future__ import annotations

import re
import threading
from pathlib import Path

DIR = Path(__file__).resolve().parent / "knowledge" / "specs"
WANT = re.compile(r"사양|(?:소비|소모)\s?전력|전력\s?(?:소모|소비|사용)|스펙|제원|데이터\s?시트|data\s?sheet|\bspecs?\b|성능|처리량|스루풋|throughput|스위칭 용량|전달 속도|포트\s?(?:수|구성|몇)|몇\s?포트|모델\s?(?:종류|목록|별)|라인업|얼마나|몇\s?(?:대|개|와트|w\b|기가|g\b|u\b|명)|최대|한도", re.I)
VERSUS = re.compile(r"차이|비교|중에?\s?(?:뭐|뭘|어느|어떤|무엇|더)|(?:뭘|뭐를|어느 걸|어떤 걸) (?:사|골라|고르)|\bvs\b|뭐가 (?:달라|다르|좋|나아)|어떤 게 (?:좋|나)|다른 점", re.I)
WORK = re.compile(r"설정|처럼|만들|열기|열려|명령|안\s?(?:돼|되|됨|붙|켜|나와|보여)|장애|고장|업그레이드|초기화|재부팅|비밀번호|올리는|교체|연결하는|묶는|버그|오류|에러|로그|라이선스|느려|끊", re.I)
# 묻는 말 → 표의 항목 이름에 들어 있는 낱말
ASK = [("PoE", r"poe|피오이|급전"), ("스택", r"스택|stack"), ("MAC", r"\bmac\b|맥 주소"), ("IPv4 경로", r"경로|라우팅 테이블|route|ipv4"), ("IPv6", r"ipv6"), ("ACL", r"\bacl\b"), ("버퍼", r"버퍼|buffer"),
       ("메모리", r"메모리|dram|\bram\b"), ("전원", r"전원|파워|psu"), ("전력", r"전력 ?(?:소모|소비|사용)|소모 ?전력|소비 ?전력|전기|몇 ?와트|최대 전력"), ("업링크", r"업링크|uplink"), ("포트", r"포트|port|인터페이스"), ("스위칭 용량", r"스위칭|용량|대역폭|bandwidth"), ("전달", r"전달 ?속도|mpps|bpps|포워딩"),
       ("VLAN", r"\bvlan\b"), ("VRF", r"\bvrf\b"), ("온도", r"온도"), ("IPsec", r"ipsec|\bvpn\b"), ("VPN 상대", r"vpn (?:상대|접속자|사용자|peer)|동시 ?접속"), ("세션", r"세션|session|동시 연결"), ("새 연결", r"새 연결|\bcps\b|초당"), ("TLS", r"\btls\b|\bssl\b|복호화"), ("NAT", r"\bnat\b"),
       ("침입 방지", r"\bips\b|침입|ngfw|위협"), ("AP", r"\bap\b.{0,6}(?:몇|대|수|개)|몇 대"), ("단말", r"단말|클라이언트|client|몇 명"), ("높이", r"높이|몇 ?u\b|랙"), ("터널", r"터널|tunnel"), ("SPAN", r"span|미러링"), ("ECMP", r"ecmp"), ("클러스터", r"클러스터|cluster"), ("점보", r"점보|jumbo|\bmtu\b")]
ASK = [(a, re.compile(b, re.I)) for a, b in ASK]


class Shelf:
    def __init__(self):
        self.lock, self.stamp, self.fam, self.sku, self.al, self.long = threading.Lock(), None, {}, {}, {}, []

    def load(self) -> "Shelf":
        st = tuple((p.name, p.stat().st_mtime_ns) for p in sorted(DIR.glob("*.txt")))
        if st != self.stamp:
            with self.lock:
                if st != self.stamp:
                    self._read()
                    self.stamp = st
        return self

    def _read(self) -> None:
        fam, sku, al, f = {}, {}, {}, None
        for p in sorted(DIR.glob("*.txt")):
            for raw in p.read_text(encoding="utf-8").splitlines():
                l = raw.strip()
                if not l or l[0] == "#":
                    continue
                c = [x.strip() for x in (l[1:] if l[0] in "%=@!" else l).split("|")]
                if l[0] == "%":
                    i, name, names, kind, one, doc, url, at = c
                    f = fam[i] = {"id": i, "name": name, "kind": kind, "one": one, "doc": doc, "url": url, "at": at, "same": [], "cols": [], "rows": {}, "warn": []}
                    for a in [i, name, *names.split(",")]:
                        al.setdefault(_key(a), i)
                elif l[0] == "=":
                    f["same"].append((c[0], " | ".join(c[1:])))
                elif l[0] == "!":
                    f["warn"].append(l[1:].strip())
                elif l[0] == "@":
                    f["cols"] = c[1:]
                else:
                    f["rows"][c[0]] = c[1:]
                    for a in _short(c[0]):
                        sku.setdefault(a, (f["id"], c[0]))
        self.fam, self.sku, self.al = fam, sku, al
        self.long = sorted((a for a in al if re.search(r"secure(?:router|firewall)|라인카드|^sup\d|nexus\d|컨트롤러", a)), key=len, reverse=True)


def _key(s: str) -> str:
    return re.sub(r"[\s\-_]+", "", s).lower()


def _short(m: str) -> list[str]:
    """C9300-48P 는 9300-48P 로도, N9K-C93180YC-FX3 은 93180YC-FX3 으로도 부름"""
    k, out = m.lower(), [m.lower(), _key(m)]
    for a in ("n9k-", "ws-", "n3k-", "n77-", "ucsc-", "ucsx-", "ucs-", "ucsb-", "ws-x45-", "n5k-c", "n6k-c", "air-ap", "asa", "mds ", "c", "cw", "csf", "fpr"):
        if k.startswith(a) and len(k) > len(a) + 3:
            k2 = k[len(a):]
            out.append(k2)
            if a == "n9k-":
                out += [k2[1:], "n" + k2[1:]]
            out.append(_key(k2))
            if a == "ws-" and k2[0] == "c":
                out.append(k2[1:])
            if a == "air-ap":
                out += ["ap" + k2, k2[:-1] + "e"] if k2[-1] == "i" and "1562" not in k2 else ["ap" + k2]
    if re.fullmatch(r"asa55\d\d-x|ws-c2960l-.+-ll", k):      # 끝 글자를 빼고도 부름
        out += [x for y in list(out) if (x := re.sub(r"-?(?:x|ll)$", "", y)) and re.search(r"[a-z]", x)]
    return out


BOOK = Shelf()
_TOK = re.compile(r"[A-Za-z0-9]{2,16}(?:-[A-Za-z0-9]{1,12}){0,4}")


def _found(q: str) -> tuple[list[tuple[str, str]], list[str], list[str]]:
    """(정확한 모델, 제품군, 모델처럼 생겼는데 없는 것)"""
    B, sk, fa, no = BOOK.load(), [], [], []
    T = _TOK.findall(q)
    for a, b in zip(T, T[1:]):      # 'c240 m7', 'mds 9148t', '8300 secure router' 처럼 띄어 쓴 이름
        if re.search(r"\d{3}", a + b) and re.search(r"[a-z]", a + b, re.I):
            k = _key(a + b)
            if k in B.sku:
                sk.append(B.sku[k])
            elif k in B.al:
                fa.append(B.al[k])
            else:
                continue
            T = [x for x in T if x not in (a, b)]
    low = _key(q)
    for a in B.long:
        if not sk and not fa and a in low:
            fa.append(B.al[a])
            T = [x for x in T if _key(x) not in a]
    for t in T:
        k = t.lower()
        k = k if k in B.sku else k[3:] if k.startswith("ws-") else k
        if not re.search(r"\d{3}", k):
            continue
        if k not in B.sku and (m := re.fullmatch(r"(.{6,40}?)-(?:a|e|m|10a|10e|edu|k9|1a|1e)", k)) and m[1] in B.sku:      # 주문할 때 붙는 라이선스 글자(-A, -E)
            k = m[1]
        if k in B.sku:
            sk.append(B.sku[k])
        elif _key(k) in B.al:
            fa.append(B.al[_key(k)])
        elif "-" in k and (h := [v for s, v in B.sku.items() if s.startswith(k + "-")]):      # C9200L-48P → 업링크마다 다른 모델들
            sk += list(dict.fromkeys(h))[:4]
        elif _key(k) in B.sku:
            sk.append(B.sku[_key(k)])
        elif re.fullmatch(r"(?:c[2-9]\d|c1[0-3]|n9k-|n3k-|n77-|n7k-|n2k-|cw9|fpr|csf|ie-?\d|isr-?\d|asr-?\d|ncs-?5|n540|asa55|n[56]k-|ds-c9|ucs[cx]-|air-)[a-z0-9\-]{2,24}", k):
            no.append(t)
    if not sk and not fa:
        for a, i in sorted(B.al.items(), key=lambda x: -len(x[0])):
            if (len(a) >= 6 or a in ("ftdv", "asav", "sm40", "sm48", "sm56")) and a in low and not a.isdigit():
                fa.append(i)
                break
    return list(dict.fromkeys(sk)), list(dict.fromkeys(fa)), no


def _val(v: str) -> str:
    return {"-": "없음", "?": "데이터시트에서 확인하지 못함"}.get(v, v)


def _all(i: str, m: str) -> dict:
    f = BOOK.fam[i]
    return dict(zip(f["cols"], f["rows"][m])) | dict(f["same"])


def _asked(q: str, names: list[str]) -> list[str]:
    hit = [a for a, rx in ASK if rx.search(q)]
    return [n for n in names if any(a.lower() in n.lower() for a in hit)][:5]


def _ref(f: dict) -> dict:
    return {"t": f"{f['doc']} ({f['at']})", "u": f["url"]}


def _foot(f: dict) -> str:
    return ("#### 조심할 것\n" + "\n".join(f"- {x}" for x in f["warn"]) + "\n" if f["warn"] else "") + "숫자는 시스코 데이터시트의 최대값입니다. 켠 기능과 소프트웨어 버전에 따라 줄어듭니다. 살 때는 아래 공식 페이지로 한 번 더 확인하세요."


def one(i: str, m: str, q: str) -> dict:
    f, v = BOOK.fam[i], _all(i, m)
    top = _asked(re.sub(re.escape(m), " ", q, flags=re.I), list(v))
    md = "".join(f"- **{k}:** {_val(v[k])}\n" for k in top)
    md += f"{f['one']}.\n" + "| 항목 | 값 |\n| --- | --- |\n" + "\n".join(f"| {k} | {_val(x)} |" for k, x in v.items()) + "\n"
    oth = [x for x in f["rows"] if x != m]
    return {"title": f"{m} 사양", "md": md + _foot(f), "opts": [{"t": f"{f['name']} 모델 모두", "q": f"{f['name']} 모델별 사양"}, *({"t": x, "q": f"{x} 사양"} for x in oth[:7])], "ref": _ref(f), "id": f"spec:{m}"}


def family(i: str, q: str) -> dict:
    f = BOOK.fam[i]
    top = _asked(q, [k for k, _ in f["same"]])
    same = dict(f["same"])
    md = "".join(f"- **{k}:** {same[k]}\n" for k in top) + f"{f['one']}.\n"
    md += "| 모델 | " + " | ".join(f["cols"]) + " |\n|" + " --- |" * (len(f["cols"]) + 1) + "\n" + "\n".join(f"| {m} | " + " | ".join("-" if x == "-" else "확인 못 함" if x == "?" else x for x in r) + " |" for m, r in f["rows"].items()) + "\n"
    if f["same"]:
        md += "#### 모든 모델에 같은 값\n| 항목 | 값 |\n| --- | --- |\n" + "\n".join(f"| {a} | {b} |" for a, b in f["same"]) + "\n"
    kin = [x for x in BOOK.fam.values() if x["kind"] == f["kind"] and x["id"] != i]
    return {"title": f"{f['name']} 사양", "md": md + _foot(f), "opts": [*({"t": m, "q": f"{m} 사양"} for m in list(f["rows"])[:5]), *({"t": x["name"], "q": f"{x['name']} 사양"} for x in kin[:5])], "ref": _ref(f), "id": f"spec:{i}"}


def versus(L: list[tuple[str, str]], q: str) -> dict:
    """모델 둘에서 넷을 나란히. 모델 이름이 비었으면 제품군끼리"""
    B, V = BOOK.fam, []
    for i, m in L:
        V.append((m or B[i]["name"], _all(i, m) if m else dict(B[i]["same"]) | {"모델": ", ".join(list(B[i]["rows"])[:4]) + (" 등" if len(B[i]["rows"]) > 4 else "")}))
    keys = [k for k in dict.fromkeys(k for _, v in V for k in v) if sum(k in v for _, v in V) > 1 or len(V) == 1]
    diff = [k for k in keys if len({v.get(k) for _, v in V}) > 1]
    eq = [k for k in keys if k not in diff]
    top = [k for k in _asked(q, diff)]
    diff = top + [k for k in diff if k not in top]
    md = "| 다른 점 | " + " | ".join(n for n, _ in V) + " |\n|" + " --- |" * (len(V) + 1) + "\n" + "\n".join(f"| {k} | " + " | ".join(_val(v.get(k, "?")) for _, v in V) + " |" for k in diff) + "\n"
    md += "".join(f"- **{n}:** {B[i]['one']}\n" for (i, _), (n, _) in zip(L, V) if i) if len({i for i, _ in L}) > 1 else ""
    if eq:
        md += "#### 같은 값\n" + "\n".join(f"- {k}: {_val(V[0][1][k])}" for k in eq) + "\n"
    f = B[L[0][0]]
    return {"title": " / ".join(n for n, _ in V) + " 사양 비교", "md": md + "숫자는 시스코 데이터시트의 최대값입니다. 살 때는 공식 페이지로 한 번 더 확인하세요.", "opts": [{"t": n, "q": f"{n} 사양"} for n, _ in V], "ref": _ref(f), "id": "spec:vs"}


def choose(q: str) -> dict | None:
    """'시스코 48포트 PoE 10G 업링크 스위치 모델 뭐 있어'"""
    if not re.search(r"시스코|cisco|카탈리스트|catalyst", q, re.I) or not re.search(r"스위치|switch", q, re.I) or not re.search(r"모델|추천|뭐\s?있|골라|찾아|어떤", q):
        return None
    n = re.search(r"(?<!\d)(8|12|24|48)\s?(?:포트|port|구)", q, re.I)
    poe, up, mg = re.search(r"poe|upoe", q, re.I), re.search(r"(10|25|40)\s?g[^가-힣]{0,2}(?:업링크|uplink)|(?:업링크|uplink).{0,6}?(10|25|40)\s?g", q, re.I), re.search(r"m\s?gig|멀티\s?기가|2\.5g|5g", q, re.I)
    if sum(map(bool, (n, poe, up, mg))) < 2:
        return None
    out = []
    for f in BOOK.load().fam.values():
        if f["kind"] != "스위치" or not f["id"].startswith(("c9", "c1")):
            continue
        for m, r in f["rows"].items():
            v = dict(zip(f["cols"], r))
            p, u, w = v.get("포트", ""), v.get("업링크", ""), " ".join(str(v.get(k, "")) for k in v if "PoE" in k)
            t = sum(int(x) for x in re.findall(r"(\d{1,3})개", p.split("(")[0]))
            if n and t != int(n[1]) or poe and "PoE" not in p + w and "UPOE" not in p + w or up and not (f"{up[1] or up[2]}G" in u or u == "모듈") or mg and not re.search(r"10G까지|2\.5G|5G ", p):
                continue
            out.append((f, m, p, u or f["cols"] and "모듈", next((v[k] for k in v if k.startswith("PoE 전력")), "")))
    if not out:
        return None
    md = "| 모델 | 포트 | 업링크 | PoE 전력 |\n| --- | --- | --- | --- |\n" + "\n".join(f"| {m} | {p} | {u} | {w or '?'} |" for _, m, p, u, w in out[:24])
    return {"title": f"조건에 맞는 시스코 스위치 {len(out)}개", "md": md + "\n업링크가 \"모듈\" 이면 업링크 모듈을 따로 사서 꽂습니다. 가격과 단종 여부는 들어 있지 않으니 파트너에게 확인하세요.", "opts": [{"t": m, "q": f"{m} 사양"} for _, m, *_ in out[:10]], "ref": _ref(out[0][0]), "id": "spec:pick"}


_G = {"1": r"(?<![\\d.])1G|1/10G", "10": r"(?<![\\d.])10G|1/10G|10/25G", "25": r"25G", "40": r"40G", "100": r"100G", "400": r"400G"}


def pick(q: str) -> dict | None:
    """'서버 40대 랙에 넣을 스위치 추천 25g': 포트 속도와 개수에 맞는 모델. 서버실 이야기면 Nexus 에서"""
    if not re.search(r"스위치|switch", q, re.I) or not re.search(r"추천|골라|고를|뭐가\s?좋|뭘\s?사|어떤\s?(?:걸|게|모델)|살\s?만한|적당", q) or WORK.search(q):
        return None
    sp = re.search(r"(?<![\d.])(1|10|25|40|100|400)\s?(?:g(?:bps|be)?|기가)(?![a-z])", q, re.I)
    n = re.search(r"(?<!\d)(\d{1,2})\s?(?:포트|port|구)", q, re.I)
    sv = re.search(r"(?:서버|장비|pc|단말)\s?(\d{1,3})\s?대|(\d{1,3})\s?대\s?(?:서버|장비)", q, re.I)
    dc = bool(re.search(r"서버|랙|데이터\s?센터|idc|tor|리프|leaf|전산실", q, re.I))
    if not sp:
        return None
    want = int(n[1]) if n else int(sv[1] or sv[2]) if sv else 0
    out = []
    for f in BOOK.load().fam.values():
        if f["kind"] != "스위치" or dc and not f["id"].startswith("n9") or not dc and not f["id"].startswith(("c9", "c1")):
            continue
        for m, r in f["rows"].items():
            v = dict(zip(f["cols"], r))
            t = sum(int(x[1]) for x in re.finditer(r"(?:" + _G[sp[1]] + r")\D{0,12}?(\d{1,3})개", v.get("포트", "")))
            if t and t >= want:
                out.append((t, f, m, v.get("포트", ""), v.get("업링크", "") or "-"))
    if not out:
        return None
    out.sort(key=lambda x: x[0])
    md = (f"서버 {want}대를 꽂을 수 있게 " if sv and not n else "") + f"{sp[1]}G 포트가 {want}개 넘는 모델입니다. 가까운 것부터 적었습니다.\n" if want else f"{sp[1]}G 포트가 있는 모델입니다.\n"
    md += "| 모델 | 포트 | 업링크 |\n| --- | --- | --- |\n" + "\n".join(f"| {m} | {p} | {u} |" for _, _, m, p, u in out[:14])
    md += "\n#### 고를 때 볼 것\n" + ("- 서버마다 선을 두 대에 나눠 꽂아야(vPC) 스위치 한 대가 죽어도 서비스가 이어집니다. 같은 모델로 **2대** 가 필요합니다.\n" if dc else "") + "- 업링크 속도 합이 아래 포트 합의 3분의 1은 되는지 봅니다(3:1).\n- 바람 방향(앞에서 뒤, 뒤에서 앞)이 랙의 다른 장비와 같은지 봅니다.\n- 광모듈과 케이블 값이 스위치만큼 들 수 있습니다.\n- 가격과 단종 여부는 들어 있지 않으니 파트너에게 확인하세요."
    return {"title": f"조건에 맞는 시스코 스위치 {len(out)}개", "md": md, "opts": [{"t": m, "q": f"{m} 사양"} for _, _, m, *_ in out[:10]], "ref": _ref(out[0][1]), "id": "spec:pick"}


def group(q: str) -> dict | None:
    """'nexus 9300 사양' 처럼 세대가 여럿인 이름: 어느 세대인지 고르게 함"""
    if not (m := re.search(r"(?:nexus|넥서스|n9k)[\s-]?(93|95|97|77|70)00(?![\s-]?(?:ex|fx|gx|h|se))|(?<![가-힣A-Za-z])(?:ie|산업용)(?=\s?(?:스위치|switch))", q, re.I)) or not WANT.search(q) and not VERSUS.search(q):
        return None
    if m[0] in ("ie", "IE", "산업용"):
        L = [f for f in BOOK.load().fam.values() if f["kind"] == "산업용 스위치"]
        return {"title": f"시스코 산업용 스위치 {len(L)}가지", "md": "| 제품 | 어떤 것 | 모델 |\n| --- | --- | --- |\n" + "\n".join(f"| {f['name']} | {f['one']} | {len(f['rows'])}개 |" for f in L), "opts": [{"t": f["name"], "q": f"{f['name']} 사양"} for f in L], "ref": _ref(L[0]), "id": "spec:ie"}
    L = [f for f in BOOK.load().fam.values() if f["id"].startswith("n" + m[1] + "00")]
    if len(L) < 2:
        return None
    md = "이름이 같아도 세대마다 값이 다릅니다. 모델 이름 끝의 글자가 세대입니다.\n| 세대 | 어떤 것 | 모델 |\n| --- | --- | --- |\n" + "\n".join(f"| {f['name']} | {f['one']} | {', '.join(x.replace('N9K-', '') for x in list(f['rows'])[:4])}{' 등' if len(f['rows']) > 4 else ''} |" for f in L)
    return {"title": f"Nexus {m[1]}00 은 {len(L)}가지", "md": md, "opts": [{"t": f["name"], "q": f"{f['name']} 사양"} for f in L], "ref": _ref(L[0]), "id": f"spec:n{m[1]}00"}


def none(t: str) -> dict:
    """사양표에 없는 모델. 비슷한 모델의 값을 그 모델 것처럼 보여 주지 않음"""
    L = list(BOOK.load().fam.values())
    return {"title": f"{t} 은(는) 사양표에 없습니다", "md": "비슷한 모델의 값을 대신 보여 드리면 틀릴 수 있어 답하지 않습니다. 모델 이름의 글자를 한 번 더 확인하거나, 데이터시트 PDF 를 AI 화면에 넣어 주세요.\n#### 들어 있는 제품\n" + "\n".join(f"- {k}: " + ", ".join(f["name"] for f in L if f["kind"] == k) for k in dict.fromkeys(f["kind"] for f in L)), "opts": [{"t": f["name"], "q": f"{f['name']} 사양"} for f in L[:12]], "ref": {}, "id": "spec:none"}


OLDWLC = re.compile(r"(?<!\d)(2504|3504|5508|5520|8510|8540|7510|5760)(?!\d)")


def want_old(q: str) -> bool:
    """예전 무선 컨트롤러(WLC 5508 같은 것)는 표에 없음. 번호가 같은 방화벽의 값을 보여 주지 않음"""
    return bool(re.search(r"wlc|컨트롤러|controller|air-ct", q, re.I) and OLDWLC.search(q) and re.search(r"사양|스펙|제원|성능|처리량|데이터\s?시트|몇\s?대", q))


def answer(q: str, prev: str = "") -> dict | None:
    if len(q) < 60 and not WORK.search(q) and (g := group(q)):
        return g
    if want_old(q):
        return none("WLC " + OLDWLC.search(q)[1])
    sk, fa, no = _found(q)
    if not re.search(r"사양|스펙|제원|성능|처리량|차이|비교|데이터\s?시트|파이어|firepower|secure|시큐어|\bmds\b|\bucs\b|\b[ia]sr\b|\bncs\b|\bsns\b|ftdv|asav|\bfex\b|라우터|스위치|방화벽|서버|aironet|에어로넷|\bsup\d|nexus|넥서스|시스코|cisco|카탈|catalyst|\bvs\b", q, re.I) and not re.search(r"[A-Za-z]\d{3}|\d{3}[A-Za-z]|\d{4}-\d\d", q):      # '포트 3110 열기' 의 숫자는 모델이 아님
        sk, fa = [], []
    want, vs = bool(WANT.search(q)), bool(VERSUS.search(q))
    if not sk and not fa and prev and len(q) < 26 and not WORK.search(q) and (_asked(q, [a for a, _ in ASK]) or want) and WANT.search(prev):      # '그럼 버퍼는?'
        sk, fa, no = _found(prev)
        want = True
        if len(sk) + len(fa) != 1:
            return None
    if not sk and not fa and no and want and not WORK.search(q):
        return none(no[0])
    if not sk and not fa:
        return choose(q) or pick(q)
    if WORK.search(q) and not re.search(r"사양|스펙|제원|데이터\s?시트", q):
        return None
    rest = re.sub(r"[^가-힣A-Za-z]", "", re.sub(r"시스코|cisco|카탈리스트|catalyst|nexus|넥서스|스위치|라우터|방화벽|알려\s?줘|보여\s?줘|뭐야|이?란|은|는|이|가|[?]", "", _TOK.sub(" ", q), flags=re.I))
    if (vs or len(sk) > 1) and len(sk) + len(fa) > 1:
        L = [(i, m) for i, m in sk]
        if fa and not sk and not (want or re.search(r"사양|스펙", q)) and not vs:
            return None
        L += [(i, "") for i in fa if not sk]
        if len(L) > 1:
            return versus(L[:4], q)
    if sk and (want or len(rest) <= 2 or _asked(q, list(_all(*sk[0])))):
        return versus(sk[:4], q) if len(sk) > 1 else one(*sk[0], q)
    if fa and (want or _asked(q, [*BOOK.fam[fa[0]]["cols"], *(k for k, _ in BOOK.fam[fa[0]]["same"])]) and len(rest) <= 8 and re.search(r"얼마|몇|최대|크기|용량|전력|종류|모델", q)):
        return family(fa[0], q)
    return None


def stats() -> dict:
    B = BOOK.load()
    return {"fam": len(B.fam), "sku": sum(len(f["rows"]) for f in B.fam.values())}
