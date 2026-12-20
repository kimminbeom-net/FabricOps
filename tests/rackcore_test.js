// 랙 검증 엔진 시험: node tests/rackcore_test.js
const RK=require('../frontend/js/rackcore.js');const assert=require('assert');
let n=0;const ok=(c,m)=>{assert.ok(c,m);n++};
const cat=RK.catIndex(),mk=(k,o)=>RK.fromCatalog(cat[k],o);
const codes=r=>RK.validate(r).diags.map(d=>d.code);
// 범위
let r=RK.newRack({u:10});r.items.push(mk('s-r650',{u:10,h:2}));ok(codes(r).includes('RK102'),'랙 높이 초과');
// 충돌
r=RK.newRack();r.items.push(mk('s-r650',{u:5}),mk('s-r650',{u:5}));ok(codes(r).includes('RK201'),'U 겹침');
r=RK.newRack();r.items.push(mk('s-r650',{u:5}),mk('s-r650',{u:6}));ok(!codes(r).includes('RK201'),'인접은 충돌 아님');
// 깊이
r=RK.newRack({depth:700});r.items.push(mk('s-r650',{u:1}));ok(codes(r).includes('RK202'),'깊이 초과');
r=RK.newRack({depth:800});r.items.push(mk('s-r650',{u:1}));ok(codes(r).includes('RK203'),'뒤 여유 부족');
// 전원: 이중화
r=RK.newRack({feeds:[{id:'A',name:'A',cap:1000,volt:220},{id:'B',name:'B',cap:1000,volt:220}]});
for(let i=0;i<4;i++)r.items.push(mk('s-r760',{u:1+i*2,w:400}));
let v=RK.validate(r);ok(v.stats.feeds.A.load===800&&v.stats.feeds.B.load===800,'A/B 반반 부하');
ok(v.diags.some(d=>d.code==='RK304'),'한쪽 장애 시 과부하');

r.feeds[0].cap=r.feeds[1].cap=900;v=RK.validate(r);ok(v.diags.some(d=>d.code==='RK302'),'80% 초과 경고');r.feeds[0].cap=r.feeds[1].cap=2000;v=RK.validate(r);ok(!v.diags.some(d=>d.code==='RK304'),'용량 늘리면 해소');
r.feeds[0].cap=r.feeds[1].cap=700;v=RK.validate(r);ok(v.diags.some(d=>d.code==='RK301'),'용량 초과');
// PoE
r=RK.newRack();const sw=mk('c-9300-48p',{u:1,poe:100}),ap=mk('c-9200-24t',{u:3,poeUse:60,name:'AP'}),ap2=mk('c-9200-24t',{u:4,poeUse:60,name:'AP2'});
r.items.push(sw,ap,ap2);
r.cables.push({id:'x1',a:{i:sw.id,p:'e:1'},b:{i:ap.id,p:'e:1'},kind:'cat6a',len:2},{id:'x2',a:{i:sw.id,p:'e:2'},b:{i:ap2.id,p:'e:1'},kind:'cat6a',len:2});
ok(codes(r).includes('RK305'),'PoE 예산 초과');
// 케이블 규격
r=RK.newRack();const a=mk('c-n93180',{u:1}),b=mk('c-9300-24t',{u:3});r.items.push(a,b);
r.cables.push({id:'k1',a:{i:a.id,p:'d:1'},b:{i:b.id,p:'e:1'},kind:'dac',len:1});ok(codes(r).includes('RK402'),'SFP28 ↔ RJ45 DAC 불가');
r.cables=[{id:'k2',a:{i:a.id,p:'d:1'},b:{i:b.id,p:'u:1'},kind:'dac',len:9}];ok(codes(r).includes('RK404'),'10G DAC 7m 초과');
r.cables=[{id:'k3',a:{i:a.id,p:'d:1'},b:{i:b.id,p:'u:1'},kind:'dac',len:2},{id:'k4',a:{i:a.id,p:'d:1'},b:{i:b.id,p:'u:2'},kind:'dac',len:2}];ok(codes(r).includes('RK401'),'포트 중복 사용');
r.cables=[{id:'k5',a:{i:a.id,p:'d:99'},b:{i:b.id,p:'u:1'},kind:'dac',len:2}];ok(codes(r).includes('RK400'),'없는 포트');
// 열 · 무게 · 블랭킹
r=RK.newRack({coolKw:0.5});r.items.push(mk('s-r760',{u:1}));ok(codes(r).includes('RK501'),'냉방 용량 초과');
r=RK.newRack();r.items.push(mk('s-r650',{u:1}),mk('s-r650',{u:5}));ok(codes(r).includes('RK504'),'장비 사이 빈 칸');
const added=RK.fillBlanks(r);ok(added>0&&!codes(r).includes('RK504'),'블랭킹 패널 채움');
r=RK.newRack({maxKg:30});r.items.push(mk('s-r760',{u:1}),mk('s-r760',{u:3}));ok(codes(r).includes('RK506'),'랙 하중 초과');
r=RK.newRack();r.items.push(mk('t-ps500',{u:35}));ok(codes(r).includes('RK507'),'무거운 장비가 위쪽');
r=RK.newRack({airflow:'fb'});r.items.push(mk('s-r650',{u:1,air:'bf'}));ok(codes(r).includes('RK502'),'바람 방향 반대');
// 빈 자리 · 자동 배치
r=RK.newRack({u:6});r.items.push(mk('s-r650',{u:1}),mk('s-r650',{u:2}));ok(RK.findSlot(r,2)===3,'빈 자리 찾기');ok(RK.findSlot(r,5)===null,'자리 없음');
r=RK.newRack();r.items.push(mk('c-9300-24t',{u:1}),mk('t-ps500',{u:30}),mk('s-r650',{u:20}));
const o=RK.optimize(r);RK.applyMoves(r,o.moves);const byK=Object.fromEntries(r.items.map(i=>[i.kind,i.u]));
ok(byK.storage<byK.server&&byK.server<byK.switch,'자동 배치: 무거운 것 아래, 스위치 위');
ok(RK.validate(r).diags.every(d=>d.code!=='RK201'),'자동 배치 후 충돌 없음');
// 같은 입력 → 같은 결과
const s1=JSON.stringify(RK.validate(RK.sample()[1]).diags),s2=JSON.stringify(RK.validate(RK.sample()[1]).diags);
// 샘플은 id 가 무작위라 코드만 비교
ok(RK.validate(RK.sample()[1]).diags.map(d=>d.code).join()===RK.validate(RK.sample()[1]).diags.map(d=>d.code).join(),'결정적');
// BOM
const bb=RK.bom(RK.sample());ok(bb.equip.length>5&&bb.cables.length>0,'BOM');ok(RK.bomCsv(RK.sample()).includes('수량'),'CSV');
// 토폴로지 가져오기
ok(RK.guessFromNode({id:'n1',name:'sw1',vendor:'Cisco',model:'Catalyst 9300-48P',type:'l3switch'}).key==='c-9300-48p','모델 일치');
ok(RK.guessFromNode({id:'n2',name:'x',vendor:'Foo',model:'Zed',type:'firewall'}).kind==='firewall','종류로 추정');
ok(RK.guessFromNode({id:'n3',name:'ap',type:'ap'})===null,'AP 는 랙 장비 아님');
// 보안: 데이터 정리 (가져오기 · 브라우저 저장소)
{const P='"><img src=x onerror=alert(1)>';
 const bad={id:'x1',name:P,u:'42',items:[{id:'a',name:P,kind:'switch" onx="',air:'x"',psu:'"',side:'"',face:'"',color:'red;x',u:'5',h:'1',ports:[{id:'e',kind:'"x',n:'4',g:1},{id:'../x',kind:'rj45',n:1}]},{id:'a',name:'중복'},{id:'b"'}],
  cables:[{id:'c1',a:{i:'a',p:'e:1"><'},b:{i:'a',p:'e:2'}},{id:'c2',a:{i:'a',p:'e:1'},b:{i:'a',p:'e:2',r:'../r'},kind:'"',color:'#fff" x'},{id:'c3',a:'s',b:5}],feeds:[{id:'A',name:P,cap:'9'}]};
 const c=RK.sanitizeRack(bad),i=c.items[0];
 ok(c.u===42&&i.u===5&&typeof i.h==='number','정리: 숫자 문자열 → 숫자');
 ok(i.kind==='other'&&i.air==='fb'&&i.psu==='none'&&i.side==='full'&&i.face==='front'&&i.color==='','정리: 허용 목록 밖 값 → 기본값');
 ok(i.ports.length===1&&i.ports[0].kind==='rj45','정리: 포트 id · 종류');
 ok(c.items.length===1,'정리: 중복 · 잘못된 장비 id 버림');
 ok(c.cables.length===1&&c.cables[0].id==='c2'&&!c.cables[0].b.r&&c.cables[0].kind==='cat6a'&&c.cables[0].color==='','정리: 케이블 포트 · 다른 랙 id · 색');
 ok(c.name===P,'정리: 이름은 그대로 (화면에서 이스케이프)');
 ok(RK.sanitizeRack({id:'../x'})===null&&RK.sanitizeRack(null)===null&&RK.sanitizeRack('x')===null,'정리: 잘못된 랙 거절');}
// 보안: CSV 수식 주입
{const r=RK.newRack();r.items.push({...mk('s-r650',{u:1}),vendor:'=HYPERLINK("http://e")',model:'+cmd'});const t=RK.bomCsv([r]);
 ok(!/(^|,)"?[=+@]/m.test(t.split('\n').slice(1).join('\n'))&&t.includes("'=HYPERLINK"),'CSV: 수식 시작 칸 앞에 \'');
 ok(/,1,/.test(t),'CSV: 숫자는 그대로');}
// 포트 배치 · 점퍼 판정
{const it=mk('c-9200-24t',{u:1}),L=RK.portLayout(it);ok(Object.keys(L).length===28&&L['e:1'].fx<L['e:24'].fx&&L['u:1'].fx>L['e:24'].fx,'포트 배치: 순서');
 const a=mk('c-9200-24t',{u:10}),b=mk('c-9200-24t',{u:9}),m=mk('x-mgr1',{u:8}),d=mk('c-9200-24t',{u:7}),r=RK.newRack();r.items.push(a,b,m,d);
 ok(RK.adjacent(r,a,b)&&!RK.adjacent(r,a,d)&&RK.adjacent(r,b,m),'점퍼: 바로 붙은 장비만');}
// 뒤 포트 네트워크 장비는 뒤 레일 (방화벽 키 포함)
ok(mk('c-n93180',{u:1}).side==='rear'&&mk('s-r650',{u:1}).side==='full','장착 레일 기본값');
console.log(n+' passed');
