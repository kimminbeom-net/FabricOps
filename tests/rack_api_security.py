"""랙 API 공격 시험 (시험 서버 전용). 사용: FO_ADMIN_PASSWORD=... FO_VIEWER_PASSWORD=... python3 tests/rack_api_security.py"""
import os
import json,urllib.request,http.cookiejar,sys
B=os.environ.get('FO_URL','http://127.0.0.1:8090').rstrip('/')
def S():return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(o,m,p,b=None,raw=None):
    r=urllib.request.Request(B+p,method=m,data=raw if raw is not None else (json.dumps(b).encode() if b is not None else None),headers={'Content-Type':'application/json','Origin':B})
    try:x=o.open(r);return x.status,json.loads(x.read() or b'null')
    except urllib.error.HTTPError as e:return e.code,e.read()[:120].decode()
A=S();call(A,'POST','/api/login',{'username':'admin','password':os.environ.get('FO_ADMIN_PASSWORD','')})
def ok(name,cond,info=''):print(('통과 ' if cond else '실패 ')+name,'' if cond else info)
base={'id':'api9','name':'t','u':20,'items':[],'cables':[]}
call(A,'DELETE','/api/racks/api9')
c,o=call(A,'PUT','/api/racks/api9',base);ok('생성',c==200,o)
c,o=call(A,'PUT','/api/racks/api9',{**base,'rev':'abc'});ok('rev 문자열 → 409 (500 아님)',c==409,(c,o))
c,o=call(A,'PUT','/api/racks/api9',{**base,'rev':True});ok('rev true → 409',c==409,(c,o))
c,o=call(A,'PUT','/api/racks/api9',{**base,'rev':1,'items':[{'id':'a','name':'x','kind':'"><svg','air':'x"','psu':'"','side':'"','color':'red;x','ports':[{'id':'e','kind':'"x','n':2,'g':1}]}],
  'cables':[{'id':'c1','a':{'i':'a','p':'e:1"><'},'b':{'i':'a','p':'e:2'},'kind':'"','color':'#fff" x'},{'id':'c2','a':'str','b':5},{'id':'c3','a':{'i':'a','p':'e:1'},'b':{'i':'a','p':'e:2','r':'../x'},'kind':'dac','color':'#2f9bd6'}]})
it=o['items'][0] if c==200 else {}
ok('허용 목록 밖 값 정리',c==200 and it['kind']=='other' and it['air']=='fb' and it['psu']=='none' and it['side']=='full' and it['color']=='' and it['ports'][0]['kind']=='rj45',(c,str(o)[:200]))
ok('잘못된 케이블 버림 · 다른 랙 id 검사',c==200 and [x['id'] for x in o['cables']]==['c3'] and 'r' not in o['cables'][0]['b'],str(o.get('cables') if c==200 else o)[:200])
c,o=call(A,'PUT','/api/racks/api9',{**base,'rev':2,'items':{'a':1}});ok('items 가 객체 → 400',c==400,(c,o))
c,o=call(A,'PUT','/api/racks/api9',{**base,'rev':2,'items':[{'id':'i%d'%k} for k in range(121)]});ok('장비 121개 → 400',c==400,(c,o))
c,o=call(A,'PUT','/api/racks/..%2f..%2fx',{**base,'id':'../../x'});ok('경로 조작 id 거절',c in(400,404,405),(c,o))
c,o=call(A,'PUT','/api/racks/api9',raw=b'[1,2');ok('깨진 JSON → 4xx',400<=c<500,(c,o))
c,o=call(A,'PUT','/api/racks/api9',{**base,'rev':2,'name':'a\u0000b\u202e'});ok('제어 문자 제거',c==200 and '\u0000' not in o['name'],(c,o))
c,o=call(A,'POST','/api/rack/catalog',{'model':''});ok('빈 이름 카탈로그 → 400',c==400,(c,o))
c,o=call(A,'POST','/api/rack/catalog',{'model':'M1','kind':'"x'});ok('카탈로그 추가 · kind 정리',c==200 and o['kind']=='other',(c,o));key=o.get('key') if c==200 else ''
c,o=call(A,'DELETE','/api/rack/catalog/..%2fx');ok('카탈로그 삭제 키 검사',c in(400,404,405),(c,o))
c,o=call(A,'DELETE','/api/rack/catalog/cu-nope');ok('없는 키 → 404',c==404,(c,o))
c,o=call(A,'DELETE','/api/rack/catalog/'+key);ok('카탈로그 삭제',c==200,(c,o))
c,o=call(A,'PUT','/api/incidents/'+'x'*200,{'cause':'a'});ok('장애 보고서 긴 id → 400',c==400,(c,o))
V=S();import secrets
c,o=call(V,'POST','/api/login',{'username':'vtest','password':os.environ.get('FO_VIEWER_PASSWORD','')})
c,o=call(V,'GET','/api/racks');ok('뷰어 읽기',c==200,(c,o))
c,o=call(V,'PUT','/api/racks/api9',base);ok('뷰어 쓰기 거절',c==403,(c,o))
c,o=call(V,'POST','/api/racks/replace',[]);ok('뷰어 전체 교체 거절',c==403,(c,o))
call(A,'DELETE','/api/racks/api9')
