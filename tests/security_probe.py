"""보안 점검 (시험 서버 전용 · 운영 서버에 쓰지 마세요): 로그인 없이 · 역할별 · 다른 사이트 요청 · Host · 큰 본문
사용: 서버를 띄운 뒤 python3 tests/security_probe.py http://127.0.0.1:8090 관리자암호  (routes.txt 는 같은 폴더에 FastAPI 경로 목록)"""
import os
"""FabricOps 보안 점검 (시험 서버 전용): 로그인 없이 · 역할별 · 다른 사이트 요청 · 큰 본문"""
import json,sys,re,urllib.request,http.cookiejar,secrets
B=sys.argv[1].rstrip('/');ADMINPW=sys.argv[2]
ORI={'Origin':B}
def S():
    cj=http.cookiejar.CookieJar();return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
def call(op,m,p,body=None,h=None,raw=None):
    hd={'Content-Type':'application/json',**ORI,**(h or {})}
    data=raw if raw is not None else (json.dumps(body).encode() if body is not None else (b'{}' if m in('POST','PUT','PATCH') else None))
    r=urllib.request.Request(B+p,method=m,data=data,headers=hd)
    try:x=(op or urllib.request.build_opener()).open(r,timeout=15);return x.status,x.read()[:300]
    except urllib.error.HTTPError as e:return e.code,e.read()[:300]
    except Exception as e:return -1,str(e)[:100].encode()
def login(u,pw):
    o=S();c,b=call(o,'POST','/api/login',{'username':u,'password':pw});assert c==200,(u,c,b);return o
A=login('admin',ADMINPW)
PW='Zq7!'+secrets.token_hex(8)+'xY'
for u,r in [('vtest','viewer'),('otest','operator')]:
    c,b=call(A,'POST','/api/users',{'username':u,'password':PW,'role':r});print('create',u,c,b[:80])
V=login('vtest',PW);O=login('otest',PW)
routes=[l.split(' ',1) for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'routes.txt')).read().split('\n') if l.strip()]
OPEN_OK={'/api/health','/api/login','/api/logout','/api/me','/api/setup','/api/auth','/api/session'}
def fill(p):return re.sub(r'\{[^}]+\}','zz_probe',p)
res={'unauth':[],'viewer':[],'operator':[]}
SKIP=('/api/login','/api/logout','/api/users','/api/password','/api/2fa')
for ms,p in routes:
    for m in ms.split(','):
        if m in('HEAD','OPTIONS','WS'):continue
        pp=fill(p)
        c,b=call(None,m,pp)
        if 200<=c<300 and p not in OPEN_OK:res['unauth'].append((m,p,c,b[:80]))
        if p.startswith(SKIP):continue
        if m!='GET':
            c,b=call(V,m,pp)
            if 200<=c<300:res['viewer'].append((m,p,c,b[:80]))
            c,b=call(O,m,pp)
            if 200<=c<300:res['operator'].append((m,p,c,b[:80]))
for k,v in res.items():
    print(f'\n== {k}: 2xx {len(v)}개');[print(' ',*x) for x in v]
print('\n== 다른 사이트 요청 (CSRF)')
print(' 다른 Origin POST →',call(A,'POST','/api/racks/replace',[],h={'Origin':'https://evil.example'})[0],'(403 기대)')
print(' text/plain POST →',call(A,'POST','/api/racks/replace',raw=b'[]',h={'Content-Type':'text/plain'})[0],'(415 기대)')
print(' Origin 없이 Sec-Fetch-Site: cross-site →',call(A,'PUT','/api/racks/x1',{'id':'x1'},h={'Origin':'','Sec-Fetch-Site':'cross-site'})[0],'(403 기대)')
print(' Host 바꾸기(DNS rebinding) →',call(None,'GET','/api/health',h={'Host':'evil.example'})[0],'(ALLOWED_HOSTS 를 정했으면 403. Windows 시작 파일은 이 PC 전용일 때 자동으로 정함)')
big=b'{"id":"big","name":"'+b'A'*(30*1024*1024)+b'"}'
print(' 30MB 본문 →',call(A,'PUT','/api/racks/big',raw=big)[0],'(413, 또는 보내는 도중 끊겨 -1)')
