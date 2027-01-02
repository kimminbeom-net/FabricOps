"""FabricOps · 사내 AI: 서버와 PC에서 친 명령의 출력 읽기. readout.py 가 불러 씀.

네트워크 문제인지 서버 문제인지 가릴 때 쓰는 출력들: 이름 풀이, 포트 시험, 인증서, 웹 응답, 열린 포트, 서비스 상태, 디스크와 메모리, 커널 기록, DB 오류.
원칙은 readout 과 같음: 확실히 읽은 것만 말하고, 모르는 모양이면 None.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone

import readout as RO

IP = RO.IP
_b, _res, raw = RO._b, RO._res, RO.raw
WHERE = {"net": "네트워크 쪽을 먼저 봅니다.", "srv": "네트워크 문제가 아닙니다. 서버 담당자에게 이 출력을 보여 주세요.", "app": "네트워크 문제가 아닙니다. 프로그램 담당자에게 이 출력을 보여 주세요."}


def _f(s: str) -> float:
    return float(s.replace(",", ""))


# ---------------------------------------------------------------- 이름 풀이
def r_dns(t: str, f: str) -> dict | None:
    dig = "HEADER" in t and "status:" in t
    if dig:
        st = re.search(r"status: (\w+)", t)[1]
        q = re.search(r"(?m)^;(\S+?)\.?\s+IN\s+(\S+)", t)
        srv = re.search(r"SERVER: ([^#(\s]+)", t)
        ms = re.search(r"Query time: (\d+) msec", t)
        name, srv = (q[1] if q else ""), (srv[1] if srv else "")
        ans = re.findall(r"(?m)^(?!;)\S+\s+(\d+)\s+IN\s+(A|AAAA|CNAME|MX|TXT|NS|PTR)\s+(.+)$", t.split("ANSWER SECTION:", 1)[1].split("\n;;", 1)[0]) if "ANSWER SECTION:" in t else []
        A = [x[2].strip().rstrip(".") for x in ans]
        ttl, slow = (min(int(x[0]) for x in ans) if ans else None), bool(ms and int(ms[1]) >= 500)
    else:
        if not re.search(r"(?mi)^\s*(?:서버|server|기본 서버|default server)\s*:", t):
            return None
        srv = re.search(rf"(?mi)^\s*(?:서버|server|기본 서버|default server)\s*:.*?\n\s*Address(?:es)?:\s*({IP})", t)
        srv = srv[1] if srv else ""
        rest = t[t.lower().index("address") + 7:] if "address" in t.lower() else t
        nm = re.search(r"(?mi)^\s*(?:이름|name)\s*:\s*(\S+)", rest) or re.search(r"(?:can't find|find)\s+([^\s:]+)|\S+이\(가\)\s+(\S+?)을\(를\)", t)
        name = next((x for x in nm.groups() if x), "") if nm else ""
        body = rest[rest.index("\n"):] if "\n" in rest else ""
        A = re.findall(rf"(?m)^\s*(?:Address(?:es)?:\s*)?({IP})\s*$", re.split(r"(?i)(?:이름|name)\s*:", body, maxsplit=1)[1]) if re.search(r"(?i)(?:이름|name)\s*:", body) else []
        st = "NXDOMAIN" if re.search(r"Non-existent domain|NXDOMAIN|can't find \S+: No answer|찾을 수 없습니다", t) and not A else "SERVFAIL" if re.search(r"SERVFAIL|Server failed", t) else "REFUSED" if re.search(r"Query refused|REFUSED", t) else "TIMEOUT" if re.search(r"timed out|timed-out|시간이 초과|no servers could be reached", t) and not A else "NOERROR"
        ttl, slow, ms = None, bool(re.search(r"timed out", t)) and bool(A), None
    bad, nxt = [], []
    if st == "NXDOMAIN":
        bad.append(_b(f"{name} 이름이 없음", "DNS 서버는 살아 있고 '그런 이름은 없다'고 답했습니다. 오타이거나, 기록이 지워졌거나, 사내 이름을 외부 DNS에 물은 것입니다."))
        nxt.append(raw(f"nslookup {name or '이름'} 사내DNS주소", "사내 이름이면 사내 DNS 서버에 직접 물어보기"))
    elif st == "SERVFAIL":
        bad.append(_b("DNS 서버가 답을 만들지 못함", "그 도메인을 맡은 서버에 닿지 못했거나 DNSSEC 검증이 실패했습니다. 다른 DNS 서버(8.8.8.8)에도 물어 비교합니다."))
    elif st == "REFUSED":
        bad.append(_b("DNS 서버가 거절", "이 PC의 대역에는 답하지 않게 되어 있습니다. DNS 서버의 허용 대역을 봅니다."))
    elif st == "TIMEOUT":
        bad.append(_b(f"DNS 서버 {srv} 가 답하지 않음".replace("  ", " "), "서버가 멈췄거나 UDP 53이 막혔습니다. 그 서버로 핑이 되는지, 다른 DNS로는 되는지 봅니다."))
        nxt += [raw(f"ping {srv}", "DNS 서버까지 닿는지") if srv else "", raw(f"nslookup {name or 'example.com'} 8.8.8.8", "다른 DNS 서버에 물어 비교")]
    elif not A:
        bad.append(_b("답에 주소가 없음", "이름은 있지만 물어본 종류의 기록이 없습니다. A 기록이 있는지, 종류를 맞게 물었는지 봅니다."))
    if slow:
        bad.append(_b("답이 느림" + (f" ({ms[1]}ms)" if ms else ""), "첫 화면이 늦게 뜨는 원인이 됩니다. 첫 번째 DNS 서버가 멈춰 있고 두 번째가 답하는 경우가 많습니다."))
    ok = (f"{name + ' 은(는) ' if name else ''}{', '.join(A[:4])}{' 등' if len(A) > 4 else ''} 입니다." if A else "") + (f" 답한 서버는 {srv} 입니다." if srv else "")
    tip = f"TTL이 {ttl}초입니다. 주소를 바꾸면 길게는 그 시간만큼 옛 주소로 갑니다." if ttl and ttl >= 3600 else "이 주소가 실제 서버의 주소와 같은지 비교하세요. 다르면 옛 기록이 남은 것입니다." if A else ""
    return _res("이름 풀이(DNS)", "**이름을 IP로 바꾸지 못합니다.**" if not A else "**답은 왔지만 느립니다.**" if slow else "이름 풀이는 정상입니다.", bad, nxt, ok.strip(), tip)


# ---------------------------------------------------------------- 포트 시험
def r_tnc(t: str, f: str) -> dict | None:
    R = re.findall(r"TcpTestSucceeded\s*:\s*(True|False)", t, re.I)
    nc = re.findall(r"(?mi)^(?:Connection to|nc: connect to)\s+(\S+)\s+(?:\([^)]*\)\s+)?(?:port\s+)?(\d+)\s*(?:port)?.*?(succeeded|refused|timed out|open)", t)
    if not R and not nc:
        return None
    g = lambda k: (m[1].strip() if (m := re.search(rf"(?mi)^\s*{k}\s*:\s*(.*)$", t)) else "")      # noqa: E731
    if R:
        ip, port, ok = g("RemoteAddress"), g("RemotePort"), R[-1].lower() == "true"
        ping = g("PingSucceeded").lower()
        refused = False
    else:
        ip, port, w = nc[-1]
        ok, refused, ping = w.lower() in ("succeeded", "open"), w.lower() == "refused", ""
    if ok:
        return _res("포트 시험", f"**{ip} 의 TCP {port} 가 열려 있습니다.** 여기까지의 네트워크와 방화벽은 정상입니다.", [], [], "그런데도 화면이 안 나오면 서버 프로그램, 인증서, 로그인 쪽을 봅니다. " + WHERE["app"])
    bad = []
    if refused:
        bad.append(_b(f"TCP {port} 거절", "서버까지는 닿았고 그 포트를 듣는 프로그램이 없습니다. 서비스가 멈췄는지 봅니다. " + WHERE["srv"]))
    elif ping == "true":
        bad.append(_b(f"핑은 되고 TCP {port} 만 안 됨", "서버는 살아 있습니다. 서비스가 멈췄거나, 서버 방화벽이나 중간 방화벽이 이 포트를 막은 것입니다."))
    elif ping == "false":
        bad.append(_b(f"핑도 TCP {port} 도 안 됨", "서버가 꺼졌거나 서버까지 길이 없습니다. 서버가 핑을 막아 두었을 수도 있으니 되는 다른 PC의 결과와 비교하세요."))
    else:
        bad.append(_b(f"TCP {port} 안 열림", "서비스가 멈췄거나 중간에서 막혔습니다."))
    return _res("포트 시험", f"**{ip} 의 TCP {port} 에 접속되지 않습니다.**", bad, [raw(f"netstat -ano | findstr :{port}", "서버(윈도우)에서. LISTENING 이 있어야 함"), raw(f"ss -lntp | grep :{port}", "서버(리눅스)에서. LISTEN 이 있어야 함"), raw(f"tracert -d {ip}", "어디까지 가는지") if ip else ""],
                "서버에서 LISTEN 이 보이는데 밖에서 안 되면 방화벽, 보이지 않으면 서비스가 멈춘 것입니다.")


# ---------------------------------------------------------------- 웹 응답
CODE = {301: "다른 주소로 옮겼다고 알려 주는 것", 302: "다른 주소로 잠깐 보내는 것", 304: "바뀐 것이 없다는 뜻", 400: "요청의 모양이 틀림", 401: "로그인이 필요함", 403: "권한이 없거나 웹 방화벽이 막음", 404: "그 주소에 페이지가 없음", 407: "프록시 로그인이 필요함", 408: "요청이 늦음", 413: "보낸 파일이 너무 큼", 429: "너무 자주 요청함",
        500: "서버 프로그램 안에서 오류가 남", 502: "앞단은 살아 있고 뒤 서버가 답하지 못함", 503: "보낼 서버가 없거나 점검 중", 504: "뒤 서버가 제시간에 답하지 못함"}


def r_curl(t: str, f: str) -> dict | None:
    e = re.search(r"curl: \((\d+)\)\s*([^\n]*)", t)
    H = re.findall(r"(?m)^(?:<\s*)?HTTP/([\d.]+)\s+(\d{3})", t)
    tm = {k: float(v) for k, v in re.findall(r"(?i)(dns|이름|tcp|연결|tls|암호화|첫\s?응답|전체)\s*[=:]?\s*(\d+\.\d+)", t)}
    if not e and not H and len(tm) < 2:
        return None
    if e:
        n = int(e[1])
        W = {6: ("이름을 찾지 못함", "DNS 문제입니다. IP로 접속해서 되면 이름 풀이만 고치면 됩니다."), 7: ("접속하지 못함", "서버까지 닿지 않았거나 그 포트를 듣는 프로그램이 없습니다. refused 면 서비스가 멈춘 것, timed out 이면 막히거나 꺼진 것입니다."),
             28: ("시간 초과", "연결되기 전이면 방화벽이나 경로, 연결된 뒤면 서버 프로그램이 답하지 않는 것입니다."), 35: ("암호화 연결 실패", "TLS 버전이나 암호 방식이 서로 맞지 않거나, 중간 장비가 끊었습니다."), 51: ("인증서 이름이 다름", "인증서에 적힌 이름과 접속한 이름이 다릅니다."),
             52: ("빈 답", "연결은 됐는데 서버가 아무것도 보내지 않고 끊었습니다. 프로그램이 죽었거나 http 로 https 포트에 접속한 것입니다."), 56: ("받는 중에 끊김", "서버나 중간 장비가 RST 로 끊었습니다. 방화벽의 차단이나 서버 프로그램 오류입니다."),
             60: ("인증서를 믿을 수 없음", "사내 인증서이거나 중간 인증서가 빠졌거나 만료됐습니다. -k 로 넘기지 말고 체인을 확인합니다.")}
        a, b = W.get(n, ("curl 오류", "뒤에 적힌 문장이 이유입니다."))
        return _res("웹 접속 시험(curl)", f"**{a}** (curl 오류 {n}).", [_b(e[2].strip()[:120] or a, b)], [])
    bad, ok = [], []
    if H:
        c = int(H[-1][1])
        loc = re.search(r"(?mi)^(?:<\s*)?location:\s*(\S+)", t)
        srv = re.search(r"(?mi)^(?:<\s*)?(?:server|via):\s*([^\n]+)", t)
        if c >= 400:
            bad.append(_b(f"HTTP {c}", CODE.get(c, "오류") + ". 답이 왔으므로 네트워크는 정상입니다. " + ("뒤쪽 프로그램 서버를 봅니다." if c in (502, 503, 504) else "프로그램 로그에서 이 시각을 봅니다." if c >= 500 else "")))
        elif 300 <= c < 400:
            ok.append(f"HTTP {c}: {CODE.get(c, '다른 주소로 보냄')}" + (f" → {loc[1]}" if loc else ""))
            if len(H) >= 8:
                bad.append(_b("같은 곳을 계속 돌려보냄", "http 와 https 를 서로 넘기는 설정이 겹쳤습니다. 로드밸런서에서 HTTPS 를 풀 때 자주 생깁니다."))
        else:
            ok.append(f"HTTP {c}: 정상으로 답했습니다.")
        if srv:
            ok.append(f"답한 곳: {srv[1].strip()[:60]}")
    g = lambda *k: next((tm[x] for x in tm if x.lower().replace(" ", "") in k), None)      # noqa: E731
    d, c1, s1, fst, tot = g("dns", "이름"), g("tcp", "연결"), g("tls", "암호화"), g("첫응답"), g("전체")
    if c1 is not None and fst is not None:
        base = max(x for x in (s1 or 0, c1))
        if d is not None and d >= 1:
            bad.append(_b(f"이름 풀이에 {d:g}초", "DNS 가 느립니다. 첫 번째 DNS 서버가 멈춰 있는지 봅니다."))
        if c1 - (d or 0) >= 0.5:
            bad.append(_b(f"연결에 {c1 - (d or 0):.2f}초", "여기까지는 네트워크만 관여합니다. 손실이나 먼 거리, 방화벽 부하를 봅니다."))
        if fst - base >= 1:
            bad.append(_b(f"서버가 첫 답을 만드는 데 {fst - base:.2f}초", "연결은 금방 됐고 서버 프로그램이 오래 걸렸습니다. " + WHERE["app"]))
        if tot is not None and tot - fst >= 2:
            bad.append(_b(f"내려받는 데 {tot - fst:.2f}초", "답이 크거나 회선이 느린 것입니다."))
        ok.append(f"연결 {c1:g}초, 첫 응답 {fst:g}초" + (f", 전체 {tot:g}초" if tot is not None else ""))
    return _res("웹 접속 시험(curl)", "**응답에 볼 것이 있습니다.**" if bad else "정상으로 응답했습니다.", bad, [], "\n- ".join(ok))


# ---------------------------------------------------------------- 인증서
def _day(s: str):
    for p in ("%b %d %H:%M:%S %Y", "%Y-%m-%d %H:%M:%S"):
        try:
            return datetime.strptime(re.sub(r"\s+", " ", s.strip()).removesuffix(" GMT").removesuffix(" UTC"), p).replace(tzinfo=timezone.utc)
        except ValueError:
            pass
    return None


def r_ssl(t: str, f: str) -> dict | None:
    na = re.search(r"notAfter=([^\n]+)|Not After\s*:\s*([^\n]+)|NotAfter:\s*([^;\n]+)", t)
    ver = re.search(r"Verif(?:y return code|ication(?: error)?):\s*(?:(\d+) \()?([^)\n]+)", t)
    chain = re.findall(r"(?m)^\s*(\d) s:(.*)$", t)
    if not na and not ver and not chain:
        return None
    bad, ok = [], []
    d = _day(next(x for x in na.groups() if x)) if na else None
    if d:
        left = (d - datetime.now(timezone.utc)).days
        s = d.strftime("%Y-%m-%d")
        if left < 0:
            bad.append(_b(f"인증서가 {-left}일 전에 만료 ({s})", "모든 사용자가 경고를 보거나 접속하지 못합니다. 바로 새 인증서로 바꿉니다."))
        elif left <= 30:
            bad.append(_b(f"만료까지 {left}일 ({s})", "지금 갱신을 시작합니다."))
        else:
            ok.append(f"만료일은 {s}, {left}일 남았습니다.")
    if ver and ver[1] not in (None, "0") or ver and re.search(r"error|unable|expired|self", ver[2], re.I):
        v = ver[2].strip()
        why = "중간 인증서가 빠졌거나 사내 CA 입니다. PC 에서는 되고 휴대폰이나 서버 연동만 실패하면 중간 인증서를 넣습니다." if re.search(r"unable to (?:get|verify)", v) else "스스로 서명한 인증서입니다. 사내 CA 나 공인 인증서로 바꿉니다." if "self" in v else "만료된 인증서입니다." if "expired" in v else "검증에 실패했습니다."
        bad.append(_b(v[:80], why))
    elif ver:
        ok.append("인증서 검증이 통과했습니다.")
    if len(chain) == 1 and not re.search(r"self.?signed", t):
        bad.append(_b("서버가 인증서를 한 장만 보냄", "중간 인증서가 빠졌습니다. 서버 인증서 뒤에 중간 인증서를 이어 붙입니다."))
    p = re.search(r"Protocol\s*(?:version)?\s*:\s*(\S+)|New, (TLSv[\d.]+)", t)
    if p and re.search(r"TLSv1(?:\.1)?$|SSLv", p[1] or p[2]):
        bad.append(_b(f"{p[1] or p[2]} 사용", "오래된 방식입니다. TLS 1.2 이상만 쓰게 바꿉니다."))
    elif p:
        ok.append(f"암호화 방식은 {p[1] or p[2]} 입니다.")
    return _res("인증서", "**인증서에 문제가 있습니다.**" if bad else "인증서는 정상입니다.", bad, [], "\n- ".join(ok))


# ---------------------------------------------------------------- 열린 포트와 연결
PORT = {22: "SSH", 25: "메일", 53: "DNS", 80: "웹", 443: "웹(HTTPS)", 445: "공유 폴더", 1433: "MSSQL", 1521: "오라클", 3306: "MySQL", 3389: "원격 데스크톱", 5432: "PostgreSQL", 6379: "Redis", 8080: "웹(WAS)", 8443: "웹(WAS)"}


def r_ports(t: str, f: str) -> dict | None:
    L = []
    for l in t.split("\n"):
        if m := re.search(rf"(?i)(?:tcp\S*\s+)?(?:LISTEN(?:ING)?\s+\d+\s+\d+\s+)((?:{IP}|\[[^\]]*\]|\*|::)(?:%\w+)?):(\d+)\s", l + " ") or re.search(rf"(?i)^\s*tcp\S*\s+(?:\d+\s+\d+\s+)?({IP}|\[[^\]]*\]|\*|::1?|:::?):(\d+)\s+\S+\s+LISTEN(?:ING)?", l):
            L.append((m[1].strip("[]"), int(m[2])))
    st = Counter_(re.findall(r"\b(TIME[_-]WAIT|CLOSE[_-]WAIT|SYN[_-](?:SENT|RECV|RECEIVED)|ESTAB(?:LISHED)?|FIN[_-]WAIT[_-]?\d)\b", t))
    if not L and sum(st.values()) < 3:
        return None
    bad, ok = [], []
    loc = sorted({p for a, p in L if a.startswith("127.") or a == "::1"} - {p for a, p in L if not a.startswith("127.") and a != "::1"})
    pub = sorted({p for a, p in L if not a.startswith("127.") and a != "::1"})
    if loc:
        ok.append(f"이 서버 안에서만 접속되는 포트(127.0.0.1): {', '.join(map(str, loc[:12]))}. 밖에서 접속해야 하는 포트라면 프로그램 설정에서 듣는 주소를 바꿔야 합니다.")
    if pub:
        ok.append("밖에서 접속할 수 있는 포트: " + ", ".join(f"{p}({PORT[p]})" if p in PORT else str(p) for p in pub[:20]))
    cw = st.get("CLOSE_WAIT", 0)
    tw, sy = st.get("TIME_WAIT", 0), st.get("SYN_SENT", 0)
    if cw >= 20:
        bad.append(_b(f"CLOSE_WAIT {cw}개", "상대는 끊었는데 우리 프로그램이 연결을 닫지 않고 있습니다. 프로그램의 연결 누수입니다. " + WHERE["app"]))
    if sy >= 5:
        bad.append(_b(f"SYN_SENT {sy}개", "나가는 접속이 답을 받지 못하고 있습니다. 상대가 꺼졌거나 방화벽이 막은 것입니다."))
    if tw >= 5000:
        bad.append(_b(f"TIME_WAIT {tw}개", "짧은 연결을 너무 자주 만듭니다. 나가는 포트가 모자랄 수 있으니 연결을 다시 쓰게(keep-alive) 바꿉니다."))
    if (sr := st.get("SYN_RECV", 0) + st.get("SYN_RECEIVED", 0)) >= 100:
        bad.append(_b(f"SYN_RECV {sr}개", "절반만 열린 연결이 쌓입니다. SYN 공격이거나 답이 돌아가는 길이 끊겼습니다."))
    return _res("열린 포트와 연결", "**연결 상태에 볼 것이 있습니다.**" if bad else f"듣고 있는 포트 {len(set(pub) | set(loc))}개를 읽었습니다." if L else "연결 상태는 특별한 점이 없습니다.", bad, [], "\n- ".join(ok))


def Counter_(L: list) -> dict:
    d: dict = {}
    for x in L:
        x = x.replace("-", "_").upper()
        d[x] = d.get(x, 0) + 1
    return d


# ---------------------------------------------------------------- mtr, WinMTR
def r_mtr(t: str, f: str) -> dict | None:
    R = []
    for l in t.split("\n"):
        if m := re.match(r"^\s*\|?-?-?\s*(\d+)\.\s*(?:\|--)?\s*(\S+)\s+(\d+(?:\.\d+)?)%\s+(\d+)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)", l):      # mtr -r: 손실 보낸수 마지막 평균 최소 최대
            R.append((int(m[1]), m[2], float(m[3]), float(m[6]), float(m[8])))
        elif m := re.match(r"^\s*\|?\s*(\S+)\s*-\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)", l):      # WinMTR: 호스트 - 손실 | 보냄 | 받음 | 최소 | 평균 | 최대 | 마지막
            R.append((len(R) + 1, m[1], float(m[2]), float(m[6]), float(m[7])))
    if len(R) < 2:
        return None
    end = R[-1]
    bad, ok = [], []
    if end[2] >= 1:
        i = len(R) - 1
        while i > 0 and R[i - 1][2] >= max(1, end[2] * 0.5):
            i -= 1
        bad.append(_b(f"{R[i][0]}번째 {R[i][1]} 부터 끝까지 손실 ({R[i][2]:g}% → 끝 {end[2]:g}%)", "여기서부터 진짜로 빠집니다. " + ("첫 홉부터면 내 PC의 선이나 무선, 스위치 포트입니다." if i == 0 else "앞 장비와 이 장비 사이의 회선이나 이 장비의 부하입니다. 통신사 구간이면 이 결과를 붙여 접수합니다.")))
    mid = [r for r in R[:-1] if r[2] >= 5 and end[2] < 1]
    if mid:
        ok.append(f"중간의 {mid[0][1]} 등에서 손실이 보이지만 목적지는 {end[2]:g}% 라 문제가 아닙니다. 그 장비가 추적 패킷에 천천히 답하는 것뿐입니다.")
    j = next(((a, b) for a, b in zip(R, R[1:]) if b[3] - a[3] >= 50 and end[3] >= b[3] * 0.8), None)
    if j:
        ok.append(f"{j[0][1]} 와 {j[1][1]} 사이에서 평균 {j[1][3] - j[0][3]:.0f}ms 가 늘고 끝까지 이어집니다. 먼 구간이거나 붐비는 구간입니다.")
    ok.append(f"목적지 평균 {end[3]:g}ms, 가장 느린 것 {end[4]:g}ms")
    return _res("구간별 손실(mtr)", f"**목적지까지 {end[2]:g}% 가 빠집니다.**" if bad else "목적지까지 손실이 없습니다.", bad, [], "\n- ".join(ok), "반대 방향에서도 재면 가는 길과 오는 길 중 어느 쪽인지 갈립니다." if bad else "")


# ---------------------------------------------------------------- 서비스, 디스크, 메모리, 부하
def r_sysd(t: str, f: str) -> dict | None:
    a = re.search(r"(?m)^\s*Active:\s*(\w+)(?:\s*\(([^)]*)\))?([^\n]*)", t)
    if not a:
        return None
    nm = re.search(r"(?m)^\s*[●○×*]?\s*(\S+\.(?:service|socket|timer|mount))", t)
    nm = nm[1] if nm else "서비스"
    ld = re.search(r"Loaded:\s*(\S+)[^;\n]*(?:;\s*(\w+))?", t)
    ex = re.search(r"status=(\d+)(?:/([\w-]+))?|code=(\w+), signal=(\w+)|\(code=exited, status=(\d+)", t)
    L = [x.strip() for x in re.findall(r"(?m)^.*\]:\s*(.*(?:[Ee]rror|[Ff]ailed|denied|refused|in use|No such|cannot|not found|invalid).*)$", t)]
    bad, nxt = [], []
    if a[1] == "active" and a[2] != "exited" or a[1] == "active":
        ok = f"{nm} 은(는) 돌고 있습니다{a[3].split(';')[-1].strip() and ' (' + a[3].split(';')[-1].strip() + ')'}."
        if ld and ld[2] == "disabled":
            bad.append(_b("재부팅하면 켜지지 않음", f"자동 시작이 꺼져 있습니다. `systemctl enable {nm}` 을 해 둡니다."))
        if "auto-restart" in t:
            bad.append(_b("계속 죽었다 켜짐", "켜지자마자 죽어 다시 켜는 중입니다."))
        return _res("서비스 상태(systemctl)", ok if not bad else ok + " 다만 볼 것이 있습니다.", bad, nxt)
    code = next((x for x in ex.groups() if x), "") if ex else ""
    if ld and ld[1] in ("not-found", "masked"):
        bad.append(_b("서비스가 없음" if ld[1] == "not-found" else "막아 둔 서비스(masked)", "이름이 틀렸거나 설치되지 않았습니다." if ld[1] == "not-found" else "일부러 켜지 못하게 해 둔 것입니다. `systemctl unmask` 로 풉니다."))
    else:
        W = {"203": "실행 파일이 없거나 실행할 수 없습니다. 경로와 권한, SELinux 를 봅니다.", "200": "작업 폴더(WorkingDirectory)가 없습니다.", "217": "적어 둔 사용자(User)가 없습니다.", "226": "네임스페이스 설정 문제입니다. 보안 옵션의 폴더가 있는지 봅니다.", "1": "프로그램이 스스로 오류로 끝났습니다. 로그에 이유가 있습니다.", "KILL": "강제로 죽었습니다. 메모리 부족(OOM)인지 dmesg 를 봅니다.", "SEGV": "프로그램이 비정상 종료했습니다. 버그이거나 라이브러리 문제입니다."}
        bad.append(_b(f"{nm} 멈춤 ({a[1]}{', ' + a[2] if a[2] else ''}{', 코드 ' + code if code else ''})", W.get(code, W.get(ex[4] or "" if ex else "", "아래 로그에서 이유를 찾습니다.")) if a[1] == "failed" else "꺼져 있습니다. 누가 껐는지, 자동 시작인지 봅니다."))
    for x in L[:3]:
        w = "다른 프로그램이 그 포트를 이미 쓰고 있습니다." if "in use" in x else "권한 문제입니다. 파일 소유자와 SELinux 를 봅니다." if "denied" in x else "파일이나 폴더가 없습니다." if "No such" in x else "상대 서비스가 꺼져 있거나 막혔습니다." if "refused" in x else "이 문장이 실제 이유입니다."
        bad.append(_b(x[:140], w))
    nxt = [raw(f"journalctl -u {nm} -b --no-pager | tail -50", "이유가 적힌 로그"), raw(f"systemctl restart {nm}", "고친 뒤 다시 켜기")]
    return _res("서비스 상태(systemctl)", f"**{nm} 이(가) 멈춰 있습니다.** " + WHERE["srv"], bad, nxt)


def r_df(t: str, f: str) -> dict | None:
    if not re.search(r"(?m)^(?:Filesystem|파일 ?시스템)\s", t):
        return None
    ino = bool(re.search(r"IUse%|아이노드|Inodes", t))
    R = [(m[3], int(m[2]), m[1]) for m in re.finditer(r"(?m)^\S+(?:\s+\S+)?\s+[\d.,]+[KMGTPi]*\s+[\d.,]+[KMGTPi]*\s+([\d.,]+[KMGTPi]*)\s+(\d+)%\s+(/\S*)", t)]
    R = [r for r in R if not re.match(r"/(?:snap|boot/efi|run|dev|sys|proc)\b", r[0])]
    if not R:
        return None
    bad = [_b(f"{p} {u}%", ("파일 개수(inode)가 바닥나 용량이 남아도 파일을 못 만듭니다. 작은 파일이 쌓인 폴더를 찾습니다." if ino else "꽉 차면 로그와 DB 가 멈춥니다. 지금 비워야 합니다.") if u >= 95 else "곧 찹니다. 늘어나는 폴더를 찾습니다.") for p, u, _ in sorted(R, key=lambda x: -x[1]) if u >= 85]
    p0 = max(R, key=lambda x: x[1])[0]
    nxt = [raw(f"du -xh --max-depth=2 {p0} 2>/dev/null | sort -rh | head -20", "큰 폴더 찾기"), raw("lsof +L1", "지웠는데 아직 잡고 있는 파일"), raw("journalctl --disk-usage", "시스템 로그가 쓰는 양")] if bad else []
    m = max(R, key=lambda x: x[1])
    return _res("디스크 " + ("파일 개수(inode)" if ino else "용량"), "**디스크가 찼거나 곧 찹니다.** 서비스가 멈춘 이유일 수 있습니다." if bad else "디스크는 여유가 있습니다.", bad, nxt, f"가장 많이 찬 곳은 {m[0]} {m[1]}% 입니다.")


_UN = {"K": 1 / 1024 / 1024, "M": 1 / 1024, "G": 1.0, "T": 1024.0, "": 1 / 1024 / 1024, "B": 1 / 1024 ** 3}


def _g(s: str) -> float:
    m = re.fullmatch(r"([\d.]+)([KMGTB]?)i?", s)
    return float(m[1]) * _UN[m[2]] if m else 0.0


def r_free(t: str, f: str) -> dict | None:
    h = re.search(r"(?m)^\s*(?:total|합계)\s+(?:used|사용)\s.*$", t)
    m = re.search(r"(?m)^\s*(?:Mem|메모리)\s*:((?:\s+[\d.]+[KMGTB]?i?)+)\s*$", t)
    if not h or not m:
        return None
    v = m[1].split()
    if re.search(r"available|사용\s?가능", h[0]) and len(v) >= 6:
        a = v[-1]
    else:      # 옛 버전의 모양은 쓸 수 있는 양을 따로 적지 않아 정확히 알 수 없음
        return None
    unit = "M" if re.search(r"free\s+-m", t) or (v[0].isdigit() and int(v[0]) < 1_000_000) else ""
    tot, av = (_g(x if not x.isdigit() else x + unit) for x in (v[0], a))
    s = re.search(r"(?m)^\s*(?:Swap|스왑)\s*:\s+(\S+)\s+(\S+)", t)
    su, st = (_g(s[2] if not s[2].isdigit() else s[2] + unit), _g(s[1] if not s[1].isdigit() else s[1] + unit)) if s else (0, 0)
    if tot <= 0:
        return None
    p, bad = av / tot * 100, []
    if p < 10:
        bad.append(_b(f"쓸 수 있는 메모리 {av:.1f}GB ({p:.0f}%)", "부족합니다. 많이 쓰는 프로그램을 찾고, 스왑까지 쓰면 몹시 느려집니다."))
    if st and su / st > 0.5:
        bad.append(_b(f"스왑 {su:.1f}GB 사용", "메모리가 모자라 디스크로 밀려났던 적이 있습니다. vmstat 1 에서 si, so 가 계속 0이 아니면 지금 느린 상태입니다."))
    return _res("메모리", "**메모리가 모자랍니다.**" if bad else f"메모리는 여유가 있습니다. {tot:.0f}GB 가운데 {av:.1f}GB 를 쓸 수 있습니다.", bad, [raw("ps aux --sort=-%mem | head", "메모리를 많이 쓰는 순서"), raw("dmesg -T | grep -i 'out of memory'", "강제 종료된 적이 있는지")] if bad else [], "free 칸이 작은 것은 문제가 아닙니다. 남는 메모리를 캐시로 쓰는 것이라 available 칸을 봅니다.")


def r_top(t: str, f: str) -> dict | None:
    la = re.search(r"load average[s]?:\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)", t)
    cpu = re.search(r"%?Cpu\(s\)[^\n]*?([\d.]+)%?\s*us[^\n]*?([\d.]+)%?\s*sy[^\n]*?([\d.]+)%?\s*id[^\n]*?([\d.]+)%?\s*wa(?:[^\n]*?([\d.]+)%?\s*st)?", t)
    if not la or not (cpu or "Tasks:" in t):
        return None
    bad, ok = [], []
    if cpu:
        us, sy, idl, wa, stl = (float(x or 0) for x in cpu.groups())
        if wa >= 15:
            bad.append(_b(f"디스크 기다림(wa) {wa:g}%", "CPU 가 아니라 디스크가 느립니다. iostat -xz 1 로 응답 시간을 봅니다."))
        if stl >= 10:
            bad.append(_b(f"빼앗긴 CPU(st) {stl:g}%", "가상 서버인데 물리 CPU 를 제때 배정받지 못합니다. 호스트가 붐빕니다. 가상화 담당자에게 알립니다."))
        if idl < 10 and wa < 15:
            bad.append(_b(f"CPU 가 {100 - idl:.0f}% 사용 중", "아래에서 가장 위에 있는 프로그램이 원인입니다."))
        ok.append(f"CPU 는 {idl:g}% 놀고 있습니다.")
    P = re.findall(r"(?m)^\s*(\d+)\s+(\S+)\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+[RSDZTI]\s+([\d.]+)\s+([\d.]+)\s+\S+\s+(\S+)", t)
    if P:
        x = max(P, key=lambda r: float(r[2]))
        ok.append(f"가장 바쁜 프로그램은 {x[4]} (번호 {x[0]}, CPU {x[2]}%, 메모리 {x[3]}%) 입니다.")
    ok.append(f"부하 평균은 {la[1]}, {la[2]}, {la[3]} 입니다. 코어 수(nproc)보다 크면 밀리는 것입니다." + (" 갈수록 늘고 있습니다." if float(la[1]) > float(la[3]) * 1.5 and float(la[1]) > 1 else ""))
    z = re.search(r"(\d+) zombie", t)
    if z and int(z[1]) > 20:
        bad.append(_b(f"좀비 {z[1]}개", "부모 프로그램이 뒤처리를 하지 않습니다."))
    return _res("서버 부하(top)", "**서버가 바쁩니다.** 네트워크보다 서버를 먼저 봅니다." if bad else "서버 부하는 높지 않습니다.", bad, [], "\n- ".join(ok))


def r_io(t: str, f: str) -> dict | None:
    h = next((l for l in t.split("\n") if re.match(r"\s*Device\S*\s", l) and "%util" in l), "")
    if not h:
        return None
    C = h.split()
    R = {}
    for l in t[t.index(h) + len(h):].split("\n"):
        v = l.split()
        if len(v) == len(C) and re.fullmatch(r"[a-z][\w-]*", v[0]):
            try:
                R[v[0]] = dict(zip(C[1:], map(_f, v[1:])))      # 여러 번 나오면 마지막 것
            except ValueError:
                continue
    if not R:
        return None
    bad = []
    for d, r in R.items():
        w = max(r.get("await", 0), r.get("r_await", 0) if r.get("r/s", 1) else 0, r.get("w_await", 0) if r.get("w/s", 1) else 0)
        if w >= 20:
            bad.append(_b(f"{d} 응답 {w:g}ms, 사용률 {r['%util']:g}%", "느립니다. SSD 는 1~2ms, 하드디스크도 20ms 안쪽이 정상입니다. 저장소가 원인일 가능성이 큽니다."))
    m = max(R, key=lambda d: R[d]["%util"])
    return _res("디스크 응답(iostat)", "**디스크가 느립니다.** " + WHERE["srv"] if bad else "디스크 응답은 정상 범위입니다.", bad, [raw("iotop -oPa", "어느 프로그램이 디스크를 쓰는지"), raw("multipath -ll", "SAN 이면 경로가 모두 살아 있는지")] if bad else [], f"가장 바쁜 것은 {m} {R[m]['%util']:g}% 입니다.", "첫 번째 묶음은 부팅한 뒤의 평균입니다. 두 번째부터 봅니다. iostat -xz 1 5 처럼 여러 번 재세요.")


# ---------------------------------------------------------------- 커널 기록, 윈도우 이벤트, DB 오류
SAY = [
    (r"Out of memory: Killed process \d+ \(([^)]+)\)|oom-kill|invoked oom-killer", "메모리 부족으로 {0} 강제 종료", "서버 메모리가 바닥나 커널이 프로그램을 죽였습니다. 메모리를 많이 쓴 것을 찾거나 늘립니다."),
    (r"Remounting filesystem read-only|EXT4-fs error|XFS \(\S+\): (?:Corruption|metadata I/O error)", "파일 시스템 오류, 읽기 전용으로 바뀜", "디스크나 저장소 연결에 문제가 있어 더 망가지지 않게 쓰기를 막은 것입니다. 저장소를 확인하고 백업부터 받습니다."),
    (r"(?:blk_update_request: )?I/O error,? dev (\w+)|Buffer I/O error on dev(?:ice)? (\w+)", "디스크 읽기 쓰기 오류 {0}", "디스크 고장이거나 SAN 경로가 끊겼습니다."),
    (r"soft lockup|hard LOCKUP|rcu_sched (?:self-)?detected stall", "CPU 가 멈춘 듯 묶임", "가상 서버면 호스트가 과하게 붐비는 것, 물리 서버면 드라이버나 하드웨어입니다."),
    (r"task (\S+):\d+ blocked for more than \d+ seconds", "{0} 가 오래 기다림", "대개 디스크나 NFS 의 답을 기다리는 것입니다."),
    (r"nf_conntrack: table full, dropping packet", "연결 추적 표가 가득 참", "리눅스가 새 연결을 버리고 있습니다. net.netfilter.nf_conntrack_max 를 늘리고 많은 연결의 원인을 찾습니다."),
    (r"(?<!\w)(\w{1,40}): (?:NIC )?Link is Down|(?<!\w)(\w{1,40}): link down|(?<!\S)(\S{1,40}): carrier lost", "랜카드 {0} 링크 끊김", "케이블이나 스위치 포트입니다. 같은 시각의 스위치 로그와 비교합니다."),
    (r"NETDEV WATCHDOG: (\w+)", "랜카드 {0} 가 멈춤", "드라이버나 펌웨어 문제입니다. 업데이트합니다."),
    (r"possible SYN flooding on port (\d+)", "포트 {0} 에 접속이 몰림", "공격이거나 프로그램이 접속을 제때 받지 못하는 것입니다."),
    (r"Hardware Error|Machine check events logged|EDAC .* (?:CE|UE)", "하드웨어(메모리) 오류", "iDRAC 이나 iLO 의 기록에서 어느 부품인지 확인합니다."),
    (r"segfault at", "프로그램이 비정상 종료", "그 프로그램의 버그이거나 라이브러리 문제입니다."),
    (r"Too many open files", "열 수 있는 파일 수를 넘음", "서비스의 LimitNOFILE 을 올리고, 연결이 새는지 봅니다."),
    (r"No space left on device", "디스크가 가득 참", "df -h 와 df -i 를 모두 봅니다."),
    (r"Address already in use", "포트를 다른 프로그램이 쓰는 중", "ss -lntp 로 누가 쓰는지 봅니다."),
    (r"java\.lang\.OutOfMemoryError: ([^\n]{0,60})", "자바 메모리 부족: {0}", "힙 크기와 누수를 봅니다. 재시작은 임시 조치입니다."),
    (r"Connection pool[^\n]{0,60}(?:exhausted|timeout|timed out)|Timeout waiting for (?:idle object|connection from pool)|HikariPool-\d+ - Connection is not available", "DB 연결 풀이 꽉 참", "DB 에서 오래 도는 쿼리나 잠금을 먼저 봅니다."),
    (r"ORA-12541", "ORA-12541 리스너가 없음", "DB 서버에서 리스너가 꺼졌거나 주소, 포트가 틀렸습니다. lsnrctl status 로 봅니다."),
    (r"ORA-12154", "ORA-12154 접속 이름을 못 찾음", "접속하는 쪽의 tnsnames.ora 문제입니다. 네트워크 문제가 아닙니다."),
    (r"ORA-12514|ORA-12505", "리스너가 그 DB 서비스를 모름", "DB 가 꺼져 있거나 서비스 이름이 틀렸습니다."),
    (r"ORA-12170|ORA-12535|TNS-12535", "오라클 접속 시간 초과", "방화벽이나 경로를 봅니다. DB 포트로 포트 시험을 합니다."),
    (r"ORA-03113|ORA-03135|ORA-12537|ORA-12547", "쓰던 DB 연결이 끊김", "방화벽이 쉬는 연결을 지웠거나 DB 쪽 프로세스가 죽었습니다. 쉬었다가 쓸 때만 그러면 방화벽의 유휴 시간입니다."),
    (r"ORA-00257|ORA-00255|ORA-19809", "아카이브 로그 자리가 가득 참", "DB 전체가 멈추는 급한 상황입니다. DB 담당자에게 바로 알립니다."),
    (r"ORA-0165[34]|ORA-01652", "테이블스페이스 부족", "DB 담당자가 파일을 더해야 합니다."),
    (r"ORA-01017", "오라클 계정이나 비밀번호 틀림", "비밀번호가 바뀌었는지 봅니다."), (r"ORA-28000", "오라클 계정 잠김", "틀린 비밀번호로 여러 번 시도한 프로그램을 찾은 뒤 풉니다."), (r"ORA-00060", "데드락", "두 작업이 서로를 기다려 한쪽이 취소됐습니다. 되풀이되면 프로그램을 고칩니다."),
    (r"ERROR 1040|Too many connections", "MySQL 연결 수를 넘음", "쉬는 연결이 쌓였는지 SHOW PROCESSLIST 로 봅니다."), (r"ERROR 1045|Access denied for user '([^']*)'@'([^']*)'", "MySQL 이 {0} 의 접속을 거부", "비밀번호가 틀렸거나 그 IP 에서 허용되지 않은 계정입니다."),
    (r"ERROR 2003|Can't connect to MySQL server", "MySQL 서버에 닿지 못함", "3306 포트와 듣는 주소(bind-address), 방화벽을 봅니다."), (r"Lost connection to MySQL server|MySQL server has gone away", "MySQL 연결이 끊김", "쉬는 연결이 방화벽이나 wait_timeout 으로 끊겼거나 한 번에 보낸 양이 너무 큽니다."),
    (r"no pg_hba\.conf entry for host \"([^\"]+)\"", "PostgreSQL 이 {0} 를 허용하지 않음", "pg_hba.conf 에 그 대역을 넣고 다시 읽힙니다. 네트워크는 정상입니다."),
    (r"Login failed for user '([^']*)'", "MSSQL 로그인 실패: {0}", "포트까지는 닿았습니다. 서버 오류 로그의 상태 번호로 이유를 봅니다."), (r"error: 40 - Could not open a connection|A network-related or instance-specific error", "MSSQL 서버에 닿지 못함", "TCP/IP 사용 여부, 1433, 이름 있는 인스턴스면 UDP 1434 를 봅니다."),
    (r"The transaction log for database '([^']*)' is full", "MSSQL {0} 의 트랜잭션 로그가 가득 참", "로그 백업을 하면 비워집니다. DB 담당자에게 알립니다."), (r"deadlock victim|Deadlock found", "데드락", "두 작업이 서로를 기다려 한쪽이 취소됐습니다."),
    (r"KDC_ERR|KRB_AP_ERR_SKEW|Clock skew too great", "시각 차이로 인증 실패", "두 서버의 시각을 NTP 로 맞춥니다."), (r"certificate has expired|NET::ERR_CERT_DATE_INVALID", "인증서 만료", "새 인증서로 바꿉니다."),
    (r"PKIX path building failed|unable to get local issuer certificate|x509: certificate signed by unknown authority", "인증서 발급 기관을 모름", "사내 CA 를 등록하거나 서버에 중간 인증서를 넣습니다."),
    (r"CrashLoopBackOff", "파드가 켜지자마자 죽기를 되풀이", "kubectl logs 파드 --previous 로 죽기 직전 로그를 봅니다."), (r"ImagePullBackOff|ErrImagePull", "이미지를 받지 못함", "이름과 태그, 저장소 로그인, 인증서를 봅니다."), (r"OOMKilled", "메모리 한도를 넘어 종료", "한도를 올리거나 누수를 찾습니다."),
]
_SAY = [(re.compile(a), b, c) for a, b, c in SAY]
EVT = {41: ("정상 종료 없이 재부팅", "전원이 끊겼거나 멈춘 것입니다. 전원과 하드웨어, 덤프를 봅니다."), 6008: ("예기치 않은 종료", "이 시각 앞뒤의 기록을 봅니다."), 1074: ("누군가 또는 업데이트가 재시작", "기록에 프로그램과 사용자가 적혀 있습니다."), 7031: ("서비스가 예기치 않게 종료", "그 서비스의 로그를 봅니다."), 7034: ("서비스가 예기치 않게 종료", "그 서비스의 로그를 봅니다."),
       7000: ("서비스가 시작하지 못함", "실행 계정의 비밀번호와 파일을 봅니다."), 7009: ("서비스 시작 시간 초과", "부팅 때 서버가 바빴거나 프로그램이 멈춘 것입니다."), 1001: ("블루스크린 또는 프로그램 오류 보고", "중지 코드와 덤프를 봅니다."), 4625: ("로그인 실패", "계정과 출발지 IP, 상태 코드를 봅니다. 여러 번이면 대입 공격일 수 있습니다."), 4740: ("계정 잠김", "어느 PC 에서 틀린 비밀번호를 쓰는지 기록에 있습니다."),
       5719: ("도메인 컨트롤러에 닿지 못함", "부팅 때 네트워크가 늦게 붙었거나 DNS 가 틀렸습니다."), 1014: ("이름 풀이 시간 초과", "DNS 서버가 답하지 않습니다."), 4199: ("IP 충돌", "같은 IP 를 쓰는 장비의 MAC 이 적혀 있습니다."), 27: ("랜카드 연결 끊김", "케이블과 스위치 포트를 봅니다."), 153: ("디스크 다시 시도", "저장소 응답이 느립니다."), 129: ("저장소 응답 없음, 재설정", "디스크나 SAN 경로를 봅니다."),
       11: ("디스크 컨트롤러 오류", "디스크나 케이블, 컨트롤러입니다."), 7: ("디스크 불량 블록", "디스크를 교체할 준비를 합니다."), 55: ("파일 시스템 손상", "백업을 확인하고 chkdsk 를 합니다."), 2019: ("커널 메모리(비페이지) 부족", "드라이버의 메모리 누수입니다.")}


def r_msg(t: str, f: str) -> dict | None:
    hit, seen = [], set()
    for rx, a, b in _SAY:
        ms = list(rx.finditer(t))
        if not ms:
            continue
        m = ms[-1]
        g = next((x for x in m.groups() if x), "") if m.groups() else ""
        a = re.sub(r"\s+", " ", a.replace("{0}", g)).strip()
        if a not in seen:
            seen.add(a)
            hit.append((m.start(), a + (f" ({len(ms)}번)" if len(ms) > 1 else ""), b))
    if not hit:
        return None
    hit.sort()
    return _res("오류 문장", f"**{hit[0][1]}.**" + (" 여러 개면 가장 먼저 난 것이 원인인 경우가 많습니다." if len(hit) > 1 else ""), [_b(a, b) for _, a, b in hit], [])


def r_winev(t: str, f: str) -> dict | None:
    ids = [int(x) for x in re.findall(r"(?:이벤트 ID|Event ID|EventID|^\s*Id)\s*:?\s*(\d{1,5})\b", t, re.M)]
    ids += [int(m[1]) for m in re.finditer(r"(?m)^\s*(?:\d{4}-\d\d-\d\d|\d{1,2}/\d{1,2}/\d{4})\s+(?:오전|오후|)?\s*\d{1,2}:\d\d(?::\d\d)?\s*(?:AM|PM)?\s+(\d{1,5})\s+(?:오류|경고|위험|정보|Error|Warning|Critical|Information)", t)]
    if not ids:
        return None
    c = {i: ids.count(i) for i in dict.fromkeys(ids)}
    bad = [_b(f"이벤트 {i}" + (f" ({n}번)" if n > 1 else "") + f": {EVT[i][0]}", EVT[i][1]) for i, n in c.items() if i in EVT]
    un = [i for i in c if i not in EVT]
    if not bad:
        return None
    return _res("윈도우 이벤트", "**이벤트에서 볼 것을 찾았습니다.**", bad, [], f"뜻을 정해 두지 않은 번호: {', '.join(map(str, un[:8]))}" if un else "", "장애 시각 바로 앞의 첫 번째 오류가 원인인 경우가 많습니다.")


def r_pods(t: str, f: str) -> dict | None:
    if not re.search(r"(?m)^\s*(?:NAMESPACE\s+)?NAME\s+READY\s+STATUS\s+RESTARTS", t):
        return None
    ns = bool(re.search(r"(?m)^\s*NAMESPACE\s+NAME", t))
    bad, n = [], 0
    W = {"CrashLoopBackOff": "켜지자마자 죽습니다. logs --previous 로 이유를 봅니다.", "ImagePullBackOff": "이미지를 받지 못합니다. 이름, 로그인, 저장소 인증서를 봅니다.", "ErrImagePull": "이미지를 받지 못합니다.", "Pending": "올릴 노드를 찾지 못했습니다. 자원 부족, 저장 공간(PVC), 노드 조건을 describe 로 봅니다.", "OOMKilled": "메모리 한도를 넘었습니다.",
         "Evicted": "노드의 디스크나 메모리가 모자라 쫓겨났습니다.", "CreateContainerConfigError": "ConfigMap 이나 Secret 이름이 틀렸습니다.", "Error": "프로그램이 오류로 끝났습니다.", "Terminating": "지우는 중입니다. 오래 이러면 노드가 죽었거나 정리 작업(finalizer)이 걸린 것입니다.", "ContainerCreating": "만드는 중입니다. 몇 분 넘게 이러면 볼륨이나 CNI 를 봅니다.", "Unknown": "노드와 연락이 끊겼습니다."}
    for l in t.split("\n"):
        v = l.split()
        v = v[1:] if ns else v
        if len(v) < 4 or not re.fullmatch(r"\d+/\d+", v[1]):
            continue
        n += 1
        a, b = map(int, v[1].split("/"))
        rs = int(re.match(r"\d+", v[3])[0]) if re.match(r"\d+", v[3]) else 0
        st = v[2].split(":")[-1]
        if st in W:
            bad.append(_b(f"{v[0]} {v[2]}", W[st]))
        elif st == "Running" and a < b:
            bad.append(_b(f"{v[0]} {v[1]}", "돌고는 있지만 준비(readiness)가 안 돼 요청을 받지 않습니다."))
        elif rs >= 10:
            bad.append(_b(f"{v[0]} 재시작 {rs}번", "지금은 돌지만 자주 죽습니다. 메모리 한도와 상태 확인(liveness)을 봅니다."))
    if not n:
        return None
    x = next((re.match(r"- \*\*(\S+)", b)[1] for b in bad), "")
    return _res("쿠버네티스 파드", f"**{n}개 가운데 {len(bad)}개에 문제가 있습니다.**" if bad else f"파드 {n}개가 모두 정상입니다.", bad, [raw(f"kubectl describe pod {x}", "맨 아래 Events 에 이유"), raw(f"kubectl logs {x} --previous", "죽기 직전 로그")] if bad else [])


# (모양, 읽는 함수, 명령)
KINDS = [
    (r"TcpTestSucceeded\s*:|(?m:^(?:Connection to|nc: connect to) \S+)", r_tnc, r"Test-NetConnection|\btnc\b|\bnc\b"),
    (r";; ->>HEADER<<-|(?mi:^\s*(?:서버|server|기본 서버|default server)\s*:\s*\S*[^\n]*\n\s*Address)|(?i:DNS request timed out)", r_dns, r"nslookup|\bdig\b"),
    (r"curl: \(\d+\)|(?m:^(?:<\s*)?HTTP/[\d.]+ \d{3})|(?:첫\s?응답|time_starttransfer)\s*[=:]?\s*\d+\.\d+", r_curl, r"\bcurl"),
    (r"notAfter=|Not After\s*:|Verify return code|Verification(?: error)?:|(?m:^Certificate chain)", r_ssl, r"openssl"),
    (r"(?m:^\s*Active:\s*(?:active|inactive|failed|activating))", r_sysd, r"systemctl"),
    (r"(?m:^\s*Device\S*\s.*%util)", r_io, r"iostat"),
    (r"(?m:^\s*(?:total|합계)\s+(?:used|사용)\s)", r_free, r"\bfree\b"),
    (r"load average[s]?:[^\n]*\n(?:.*\n)?.*(?:Tasks:|Cpu)", r_top, r"\btop\b"),
    (r"(?m:^(?:Filesystem|파일 ?시스템)\s)", r_df, r"\bdf\b"),
    (r"(?m:^\s*(?:HOST:|Start:)[^\n]*\n(?:[^\n]*\n)?\s*1\.)|Loss%\s+Snt|WinMTR", r_mtr, r"mtr"),
    (r"(?m:^\s*(?:NAMESPACE\s+)?NAME\s+READY\s+STATUS\s+RESTARTS)", r_pods, r"kubectl"),
    (r"(?i:\bLISTEN(?:ING)?\b)|CLOSE[_-]WAIT|TIME[_-]WAIT", r_ports, r"\bss\b|netstat"),
    (r"(?:이벤트 ID|Event ID|EventID)\s*:?\s*\d|(?m:^\s*(?:\d{4}-\d\d-\d\d|\d{1,2}/\d{1,2}/\d{4})\s+.{0,20}\d{1,5}\s+(?:오류|경고|위험|Error|Warning|Critical)\s)", r_winev, r"Get-(?:WinEvent|EventLog)|wevtutil"),
    ("|".join(x[0] for x in SAY), r_msg, r"dmesg|journalctl|tail|cat|grep|sqlplus"),
]
