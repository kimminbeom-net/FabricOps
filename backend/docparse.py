"""문서 한 개 → 쪽별 글자 (따로 띄운 프로세스에서 실행: 큰 PDF 를 읽는 동안에도 관제가 멈추지 않고, 망가진 파일이 서버를 죽이지 못하게)
사용: python docparse.py 입력파일 출력.jsonl"""
import html.parser
import json
import re
import sys
from collections import Counter
from pathlib import Path

MAX_PAGES = 40000
WS = re.compile(r"[ \t\u00a0]+")
NUM = re.compile(r"\d+")


def clean(s: str) -> str:
    s = s.replace("\x00", "").replace("\u00ad", "").replace("\ufb01", "fi").replace("\ufb02", "fl")
    return "\n".join(x for x in (WS.sub(" ", ln).rstrip() for ln in s.splitlines()) if x.strip())


def _sections(items, n: int) -> dict:
    """책갈피 [(깊이, 제목, 쪽)] → {쪽: ["상위 > 제목"]}"""
    sec, trail = {}, []
    for lv, t, i in items:
        t = WS.sub(" ", str(t or "").replace("\x00", "")).strip()[:120]
        trail = trail[:lv] + [""] * (lv - len(trail)) + [t]
        if t and isinstance(i, int) and 0 <= i < n:
            sec.setdefault(i, []).append(" > ".join(x for x in trail[-2:] if x))
    return sec


def tick(i: int, n: int) -> None:
    if i % 25 == 0:
        print(json.dumps({"p": i, "n": n}), flush=True)


def pdf_fast(p: Path):
    import pypdfium2 as P
    d = P.PdfDocument(str(p))
    n, pages, toc = min(len(d), MAX_PAGES), [], []
    try:
        for b in d.get_toc():
            x = b.get_dest()
            toc.append((min(int(b.level), 8), b.get_title(), x.get_index() if x else None))
    except Exception:
        pass
    for i in range(n):
        try:
            pg = d[i]
            tp = pg.get_textpage()
            pages.append(clean(tp.get_text_range()))
            tp.close()
            pg.close()
        except Exception:
            pages.append("")
        tick(i, n)
    try:
        meta = str(d.get_metadata_dict().get("Title") or "")
    except Exception:
        meta = ""
    return pages, _sections(toc, n), meta


def pdf_slow(p: Path):
    from pypdf import PdfReader
    r = PdfReader(str(p), strict=False)
    if r.is_encrypted and not r.decrypt(""):
        raise ValueError("암호가 걸린 PDF 입니다")
    n, pages, toc = min(len(r.pages), MAX_PAGES), [], []

    def walk(o, lv=0):
        for x in o:
            if isinstance(x, list):
                if lv < 6:
                    walk(x, lv + 1)
                continue
            try:
                toc.append((lv, x.title, r.get_destination_page_number(x)))
            except Exception:
                continue
    try:
        walk(r.outline)
    except Exception:
        pass
    for i in range(n):
        try:
            pages.append(clean(r.pages[i].extract_text() or ""))
        except Exception:
            pages.append("")
        tick(i, n)
    return pages, _sections(toc, n), str((r.metadata or {}).get("/Title") or "")


def pdf(p: Path):
    try:
        return pdf_fast(p)
    except Exception as e:      # 부품이 없거나 못 여는 파일이면 느리지만 너그러운 방식으로
        print(json.dumps({"note": f"{type(e).__name__}"}), flush=True)
        return pdf_slow(p)


class _T(html.parser.HTMLParser):
    BLOCK = {"p", "div", "li", "tr", "br", "h1", "h2", "h3", "h4", "h5", "pre", "table", "section", "article"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.o, self.skip = [], 0

    def handle_starttag(self, t, a):
        if t in ("script", "style", "nav", "header", "footer", "noscript"):
            self.skip += 1
        elif t in self.BLOCK:
            self.o.append("\n")

    def handle_endtag(self, t):
        if t in ("script", "style", "nav", "header", "footer", "noscript"):
            self.skip = max(0, self.skip - 1)
        elif t in self.BLOCK:
            self.o.append("\n")

    def handle_data(self, d):
        if not self.skip:
            self.o.append(d)


def text(p: Path):
    b = p.read_bytes()
    for e in ("utf-8-sig", "cp949", "latin-1"):
        try:
            s = b.decode(e)
            break
        except UnicodeDecodeError:
            continue
    if p.suffix.lower() in (".html", ".htm"):
        h = _T()
        h.feed(s)
        s = "".join(h.o)
    s = clean(s)
    out, cur = [], ""
    for ln in s.split("\n"):
        if len(cur) + len(ln) > 3000:
            out.append(cur)
            cur = ""
        cur += ln + "\n"
    return out + [cur], {}, ""


def drop_running(pages: list[str]) -> list[str]:
    """쪽마다 되풀이되는 머리글 · 바닥글 줄 지우기 (맨 위 · 맨 아래 3줄만 봄, 쪽 번호는 숫자를 가리고 비교)"""
    if len(pages) < 8:
        return pages
    c: Counter = Counter()
    key = lambda s: NUM.sub("#", s.strip())
    for t in pages:
        L = t.split("\n")
        c.update({key(x) for x in L[:3] + L[-3:] if x.strip()})
    lim = max(5, len(pages) * 0.12)
    bad = {k for k, v in c.items() if v >= lim and len(k) < 140}
    out = []
    for t in pages:
        L = t.split("\n")
        out.append("\n".join(x for i, x in enumerate(L) if not ((i < 3 or i >= len(L) - 3) and key(x) in bad)))
    return out


TOC = re.compile(r"(\.\s?){5,}\s*\d+\s*$|\s\d{1,4}$")


def main(src: str, dst: str):
    p = Path(src)
    pages, sec, meta = pdf(p) if p.suffix.lower() == ".pdf" else text(p)
    head = "\n".join(pages[:4])[:6000]
    chars = sum(len(t) for t in pages)
    pages = drop_running(pages)
    cur = ""
    with open(dst, "w", encoding="utf-8") as f:
        for i, t in enumerate(pages):
            heads = sec.get(i) or []
            L = [x for x in t.split("\n") if x.strip()]
            if len(L) > 4 and sum(bool(TOC.search(x)) for x in L) > len(L) * 0.5:      # 목차 · 색인 쪽은 검색을 흐리므로 뺌
                cur = heads[-1] if heads else cur
                continue
            # 쪽 안에서 소제목이 바뀌는 자리를 찾아 나눔
            marks, low = [], [x.strip().lower() for x in L]
            at = 0
            for h in heads:
                leaf = h.split(" > ")[-1].lower()
                j = next((k for k in range(at, len(low)) if low[k] and (low[k] == leaf or leaf.startswith(low[k]) and len(low[k]) > 12 or low[k].startswith(leaf))), None)
                if j is not None:
                    marks.append((j, h))
                    at = j + 1
                elif not marks:
                    marks.append((0, h))
            segs, s0, name = [], 0, cur
            for j, h in marks:
                if j > s0:
                    segs.append((name, L[s0:j]))
                s0, name = j, h
            segs.append((name, L[s0:]))
            cur = name
            for nm, ls in segs:
                if ls:
                    f.write(json.dumps({"p": i + 1, "s": nm, "t": "\n".join(ls)}, ensure_ascii=False) + "\n")
        f.write(json.dumps({"end": True, "pages": len(pages), "chars": chars, "meta": meta[:300], "head": head}, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    try:
        main(sys.argv[1], sys.argv[2])
    except Exception as e:
        print(json.dumps({"err": f"{type(e).__name__}: {str(e)[:200]}"}), flush=True)
        sys.exit(3)
