/* FabricOps · 랙 설계 핵심: 장비 카탈로그 · 검증 엔진 · 자동 배치 · BOM  (화면 코드 없음, node 로도 시험 가능)
   모든 계산은 mm · W · kg · m 단위로 같은 입력이면 같은 결과를 냅니다.
   카탈로그의 규격 값은 "참고값"입니다. 제조사 데이터시트로 확인한 뒤 장비 속성에서 고치세요. */
'use strict';
(function(root){
const U_MM=44.45, RAIL_MM=482.6;

/* ---------------- 장비 카탈로그 ----------------
   C(키, 제조사, 모델, 종류, 높이U, 깊이mm, 평균W, 무게kg, 옵션)
   종류: switch router firewall lb server storage ups pdu patch fiber mgr blank kvm shelf other */
const KIND={switch:'스위치',router:'라우터',firewall:'방화벽',lb:'L4·ADC',server:'서버',storage:'스토리지',ups:'UPS',pdu:'PDU',patch:'패치패널',fiber:'광 패널',mgr:'케이블 정리',blank:'블랭킹 패널',kvm:'KVM·콘솔',shelf:'선반',other:'기타'};
const KCOL={switch:'#2f9bd6',router:'#26a69a',firewall:'#e5533d',lb:'#9b6bd6',server:'#6b7a86',storage:'#d49a2a',ups:'#4caf6a',pdu:'#8d6e63',patch:'#5c6bc0',fiber:'#7e57c2',mgr:'#455a64',blank:'#2b3135',kvm:'#78909c',shelf:'#546e7a',other:'#607d8b'};
const DB0={switch:50,router:52,firewall:54,lb:58,server:62,storage:60,ups:48};
const PSU0={switch:'AB',router:'AB',firewall:'AB',lb:'AB',server:'AB',storage:'AB',ups:'A'};
const C=(key,v,m,k,h,d,w,kg,o={})=>({key,v,m,k,h,depth:d,w,kg,wmax:o.wmax||Math.round(w*1.6),air:o.air||(['patch','fiber','mgr','blank','shelf','kvm'].includes(k)?'none':'fb'),
 db:o.db??(DB0[k]??0),ports:o.ports||[],poe:o.poe||0,poeUse:o.poeUse||0,psu:o.psu||(PSU0[k]||'none'),face:o.face||(['server','storage'].includes(k)?'rear':'front'),ref:true});
const P=(id,kind,n,g)=>({id,kind,n,g});
const CAT=[
 /* 네트워크 */
 C('c-9200-24t','Cisco','Catalyst 9200-24T','switch',1,350,60,4.5,{ports:[P('e','rj45',24,1),P('u','sfp',4,1)],db:42}),
 C('c-9200-48p','Cisco','Catalyst 9200-48P','switch',1,340,150,6,{ports:[P('e','rj45',48,1),P('u','sfp',4,1)],poe:370,wmax:700}),
 C('c-9300-24t','Cisco','Catalyst 9300-24T','switch',1,445,110,6.5,{ports:[P('e','rj45',24,1),P('u','sfp+',8,10)]}),
 C('c-9300-48p','Cisco','Catalyst 9300-48P','switch',1,445,180,8,{ports:[P('e','rj45',48,1),P('u','sfp+',8,10)],poe:437,wmax:1100}),
 C('c-9500-24y','Cisco','Catalyst 9500-24Y4C','switch',1,470,230,10,{ports:[P('d','sfp28',24,25),P('u','qsfp28',4,100)],wmax:650}),
 C('c-n93180','Cisco','Nexus 93180YC-FX3','switch',1,550,220,9.5,{ports:[P('d','sfp28',48,25),P('u','qsfp28',6,100)],wmax:650,face:'rear'}),
 C('c-n9336','Cisco','Nexus 9336C-FX2','switch',1,600,350,12,{ports:[P('d','qsfp28',36,100)],wmax:800,face:'rear'}),
 C('c-n9364','Cisco','Nexus 9364C','switch',2,640,650,22,{ports:[P('d','qsfp28',64,100),P('u','sfp+',2,10)],wmax:1400,face:'rear'}),
 C('c-isr4331','Cisco','ISR 4331','router',1,440,60,6.5,{ports:[P('e','rj45',3,1),P('u','sfp',1,1)]}),
 C('c-isr4451','Cisco','ISR 4451-X','router',2,470,180,15,{ports:[P('e','rj45',4,1),P('u','sfp',4,1)],wmax:420}),
 C('c-c8300','Cisco','Catalyst 8300-1N1S','router',1,520,150,12,{ports:[P('e','rj45',4,1),P('u','sfp+',2,10)]}),
 C('c-asa5545','Cisco','ASA 5545-X','firewall',1,420,130,10,{ports:[P('e','rj45',8,1),P('u','sfp',6,1)]}),
 C('c-fpr2130','Cisco','Firepower 2130','firewall',1,500,150,11,{ports:[P('e','rj45',12,1),P('u','sfp+',4,10)]}),
 C('c-fpr4115','Cisco','Firepower 4115','firewall',1,640,300,18,{ports:[P('e','rj45',1,1),P('u','sfp+',8,10),P('q','qsfp28',2,100)],wmax:650}),
 C('j-ex4300','Juniper','EX4300-48T','switch',1,470,120,8.5,{ports:[P('e','rj45',48,1),P('u','sfp+',4,10)]}),
 C('j-qfx5120','Juniper','QFX5120-48Y','switch',1,510,210,9,{ports:[P('d','sfp28',48,25),P('u','qsfp28',8,100)],wmax:550,face:'rear'}),
 C('j-mx204','Juniper','MX204','router',1,600,300,14,{ports:[P('d','qsfp28',4,100),P('u','qsfp28',8,40)],wmax:600}),
 C('j-srx345','Juniper','SRX345','firewall',1,380,70,6,{ports:[P('e','rj45',16,1),P('u','sfp',4,1)],poe:0}),
 C('a-7050x3','Arista','7050X3-48YC8','switch',1,470,190,9,{ports:[P('d','sfp28',48,25),P('u','qsfp28',8,100)],wmax:480,face:'rear'}),
 C('a-7280r3','Arista','7280R3','switch',1,640,350,13,{ports:[P('d','qsfp28',32,100)],wmax:800,face:'rear'}),
 C('f-fg100f','Fortinet','FortiGate 100F','firewall',1,230,40,2.4,{ports:[P('e','rj45',22,1),P('u','sfp',2,1)]}),
 C('f-fg600f','Fortinet','FortiGate 600F','firewall',1,420,160,10,{ports:[P('e','rj45',18,1),P('u','sfp+',8,10)],wmax:400}),
 C('f-fg1800f','Fortinet','FortiGate 1800F','firewall',2,500,420,20,{ports:[P('e','rj45',2,1),P('u','sfp28',16,25),P('q','qsfp28',4,100)],wmax:800}),
 C('p-pa3220','Palo Alto','PA-3220','firewall',2,420,200,14,{ports:[P('e','rj45',12,1),P('u','sfp+',4,10),P('q','sfp',8,1)],wmax:450}),
 C('p-pa5220','Palo Alto','PA-5220','firewall',3,510,500,27,{ports:[P('e','rj45',4,1),P('u','sfp+',16,10),P('q','qsfp28',4,100)],wmax:1000}),
 C('b-i5800','F5','BIG-IP i5800','lb',1,610,250,16,{ports:[P('e','rj45',1,1),P('u','sfp+',8,10)],wmax:480}),
 C('b-i10800','F5','BIG-IP i10800','lb',2,700,470,24,{ports:[P('e','rj45',1,1),P('u','sfp+',16,10),P('q','qsfp28',4,100)],wmax:900}),
 /* 서버 */
 C('s-r650','Dell','PowerEdge R650','server',1,750,350,18,{ports:[P('e','rj45',2,1),P('u','sfp+',2,10),P('m','rj45',1,1)],wmax:1100}),
 C('s-r660','Dell','PowerEdge R660','server',1,760,400,19,{ports:[P('e','rj45',2,1),P('u','sfp28',2,25),P('m','rj45',1,1)],wmax:1400}),
 C('s-r750','Dell','PowerEdge R750','server',2,750,550,28,{ports:[P('e','rj45',2,1),P('u','sfp28',2,25),P('m','rj45',1,1)],wmax:1400}),
 C('s-r760','Dell','PowerEdge R760','server',2,760,600,30,{ports:[P('e','rj45',2,1),P('u','sfp28',2,25),P('m','rj45',1,1)],wmax:1400}),
 C('s-r760xa','Dell','PowerEdge R760xa (GPU)','server',2,800,1100,36,{ports:[P('e','rj45',2,1),P('u','sfp28',2,25),P('m','rj45',1,1)],wmax:2400}),
 C('s-r960','Dell','PowerEdge R960','server',4,800,1300,48,{ports:[P('e','rj45',2,1),P('u','sfp28',4,25),P('m','rj45',1,1)],wmax:2800}),
 C('s-dl360','HPE','ProLiant DL360 Gen11','server',1,770,380,17,{ports:[P('e','rj45',2,1),P('u','sfp28',2,25),P('m','rj45',1,1)],wmax:1000}),
 C('s-dl380','HPE','ProLiant DL380 Gen11','server',2,780,520,25,{ports:[P('e','rj45',2,1),P('u','sfp28',2,25),P('m','rj45',1,1)],wmax:1600}),
 C('s-sr630','Lenovo','ThinkSystem SR630 V3','server',1,760,380,17,{ports:[P('e','rj45',2,1),P('u','sfp28',2,25),P('m','rj45',1,1)],wmax:1100}),
 C('s-sr650','Lenovo','ThinkSystem SR650 V3','server',2,780,520,26,{ports:[P('e','rj45',2,1),P('u','sfp28',2,25),P('m','rj45',1,1)],wmax:1400}),
 C('s-c220','Cisco','UCS C220 M7','server',1,760,380,17,{ports:[P('e','rj45',2,1),P('u','sfp28',2,25),P('m','rj45',1,1)],wmax:1050}),
 C('s-c240','Cisco','UCS C240 M7','server',2,780,520,26,{ports:[P('e','rj45',2,1),P('u','sfp28',2,25),P('m','rj45',1,1)],wmax:1400}),
 C('s-sm1u','Supermicro','1U 서버 (일반)','server',1,650,300,14,{ports:[P('e','rj45',2,1),P('m','rj45',1,1)],wmax:800,psu:'AB'}),
 /* 스토리지 */
 C('t-ps500','Dell','PowerStore 500T','storage',2,700,900,35,{ports:[P('u','sfp28',8,25),P('m','rj45',2,1)],wmax:1400}),
 C('t-a250','NetApp','AFF A250','storage',2,780,700,32,{ports:[P('u','sfp28',8,25),P('m','rj45',2,1)],wmax:1200}),
 C('t-me5024','Dell','PowerVault ME5024','storage',2,560,600,30,{ports:[P('u','sfp+',8,10),P('m','rj45',2,1)],wmax:1100}),
 C('t-jbod60','일반','JBOD 60베이','storage',4,950,850,60,{ports:[P('u','sfp+',2,10)],wmax:1400,db:68}),
 /* 전원 */
 C('u-srt3k','APC','Smart-UPS SRT 3000','ups',2,580,120,45,{wmax:3000,psu:'none'}),
 C('u-srt5k','APC','Smart-UPS SRT 5000','ups',3,640,160,60,{wmax:5000,psu:'none'}),
 C('u-pdu1u','APC','랙 PDU 1U (스위치형)','pdu',1,50,10,2.5,{psu:'none'}),
 C('u-ats','APC','ATS (자동 전원 절체)','pdu',1,250,15,5,{psu:'none'}),
 /* 패시브 */
 C('x-pp24','일반','패치패널 24포트 Cat6A','patch',1,50,0,0.6,{ports:[P('e','rj45',24,10)],face:'front'}),
 C('x-pp48','일반','패치패널 48포트 Cat6A','patch',2,50,0,1.2,{ports:[P('e','rj45',48,10)],face:'front'}),
 C('x-fp24','일반','광 패널 LC 24코어','fiber',1,250,0,2.2,{ports:[P('e','lc',24,100)],face:'front'}),
 C('x-mgr1','일반','케이블 정리대 1U','mgr',1,60,0,0.8),
 C('x-mgr2','일반','케이블 정리대 2U','mgr',2,60,0,1.4),
 C('x-bl1','일반','블랭킹 패널 1U','blank',1,5,0,0.2),
 C('x-bl2','일반','블랭킹 패널 2U','blank',2,5,0,0.4),
 C('x-bl4','일반','블랭킹 패널 4U','blank',4,5,0,0.8),
 C('x-bl8','일반','블랭킹 패널 8U','blank',8,5,0,1.6),
 C('x-kvm','일반','KVM 콘솔 서랍 1U','kvm',1,550,25,9),
 C('x-shelf','일반','고정 선반 2U','shelf',2,500,0,4,{})
];
const catIndex=()=>Object.fromEntries(CAT.map(c=>[c.key,c]));
const fillCat=(list)=>{const idx=catIndex();(list||[]).forEach(c=>{if(c&&c.key&&!idx[c.key])CAT.push(Object.assign({ref:false},c))})};

/* 토폴로지 장비 종류 → 기본 규격 (모델이 카탈로그에 없을 때) */
const TYPE_GUESS={l2switch:['switch',1,300,70,5],l3switch:['switch',1,450,150,8],nexus:['switch',1,550,220,10],router:['router',1,450,100,8],firewall:['firewall',1,450,150,10],l4:['lb',2,650,350,20],server:['server',2,750,500,26],storage:['storage',2,700,700,32],ap:null,wlc:['server',1,500,150,9]};

function fromCatalog(c,over={}){
 const it={id:over.id||('i'+Math.random().toString(36).slice(2,9)),key:c.key,name:over.name||c.m,vendor:c.v,model:c.m,kind:c.k,u:over.u??null,h:c.h,depth:c.depth,
  w:c.w,wmax:c.wmax,kg:c.kg,air:c.air,db:c.db,poe:c.poe||0,poeUse:c.poeUse||0,psu:c.psu||'none',face:c.face||'front',side:(c.face==='rear'&&['switch','router','firewall','lb'].includes(c.k))?'rear':'full', // 포트가 뒤인 네트워크 장비는 뒤(핫 아일) 레일에 포트 면을 맞춰 단다
  
  ports:JSON.parse(JSON.stringify(c.ports||[])),dev:over.dev||'',note:'',color:''};
 return Object.assign(it,over);
}
function guessFromNode(n){
 const idx=catIndex(),m=String(n.model||'').toLowerCase();
 let c=CAT.find(x=>x.m.toLowerCase()===m)||CAT.find(x=>m&&(x.m.toLowerCase().includes(m)||m.includes(x.m.toLowerCase().replace(/^(catalyst|powere?dge|nexus|proliant|thinksystem|ucs) /,''))));
 if(c)return fromCatalog(c,{name:n.name||c.m,dev:n.id});
 const g=TYPE_GUESS[n.type];if(!g)return null;
 const [k,h,d,w,kg]=g;
 const ports=k==='server'?[{id:'e',kind:'rj45',n:2,g:1},{id:'u',kind:'sfp+',n:2,g:10},{id:'m',kind:'rj45',n:1,g:1}]:k==='storage'?[{id:'u',kind:'sfp+',n:4,g:10},{id:'m',kind:'rj45',n:1,g:1}]:[{id:'e',kind:'rj45',n:n.type==='l2switch'?24:8,g:1},{id:'u',kind:'sfp+',n:2,g:10}];
 return fromCatalog({key:'g-'+n.type,v:n.vendor||'일반',m:n.model||KIND[k],k,h,depth:d,w,kg,wmax:Math.round(w*1.6),air:'fb',db:DB0[k]||50,ports,poe:0,poeUse:0,psu:PSU0[k]||'AB',face:['server','storage'].includes(k)?'rear':'front'},{name:n.name,dev:n.id});
}

/* ---------------- 기본 랙 ---------------- */
function newRack(o={}){
 return Object.assign({id:'r'+Math.random().toString(36).slice(2,9),name:'새 랙',room:'전산실 1',x:0,y:0,facing:'S',u:42,depth:1000,widthIn:19,maxKg:1000,
  maxKw:6,coolKw:8,ambient:24,airflow:'fb',feeds:[{id:'A',name:'PDU-A',cap:7000,volt:220},{id:'B',name:'PDU-B',cap:7000,volt:220}],items:[],cables:[]},o);
}
const rackH=r=>r.items.filter(i=>i.u!=null);
const topU=i=>i.u+i.h-1;

/* ---------------- 검증 엔진 (5단계) ---------------- */
const SEV={error:0,warn:1,info:2};
// 앞판 위 포트 위치 (패널 폭 482.6mm · 높이 h×44.45mm 기준 비율). 2D 정면도, 3D 앞판 그림, 케이블 끝점이 모두 이 값을 씀
const portLayout=it=>{
 const gs=(it.ports||[]).filter(g=>g.kind!=='none'&&g.n>0),out={};if(!gs.length)return out;
 const FW=482.6,FH=U_MM*(it.h||1),tot=gs.reduce((a,g)=>a+g.n,0),rows=(it.h>=2||tot>16)?2:1;
 const wf=k=>k==='rj45'?1:k.startsWith('qsfp')?1.35:0.95,X0=FW*0.34,X1=FW*0.92,GAP=7,PAD=1.6;
 const units=gs.reduce((a,g)=>a+Math.ceil(g.n/rows)*wf(g.kind),0);
 const cw=Math.min(15,(X1-X0-GAP*(gs.length-1))/units-PAD);
 const bh=Math.min(cw*0.82,rows===2?U_MM*0.3:U_MM*0.42),cy=FH/2;
 let x=X0;
 gs.forEach(g=>{const bw=cw*wf(g.kind);
  for(let n=1;n<=g.n;n++){const col=rows===2?Math.floor((n-1)/2):n-1,row=rows===2?(n-1)%2:0;
   const px=x+col*(bw+PAD),py=rows===2?cy-bh-0.8+row*(bh+1.6):cy-bh/2;
   out[g.id+':'+n]={fx:px/FW,fy:py/FH,fw:bw/FW,fh:bh/FH,kind:g.kind}}
  x+=Math.ceil(g.n/rows)*(bw+PAD)+GAP});
 return out};
/* ---------------- 데이터 정리: 가져오기 · 브라우저 저장소에서 읽은 값을 화면에 쓰기 전에 (서버 rack.py 와 같은 규칙) ---------------- */
const SAFE={id:/^[A-Za-z0-9_-]{1,40}$/,color:/^#[0-9a-fA-F]{3,8}$/,air:['fb','bf','side','none'],psu:['AB','A','B','none'],side:['full','front','rear'],face:['front','rear'],
 port:['rj45','sfp','sfp+','sfp28','sfp56','qsfp','qsfp+','qsfp28','qsfp56','qsfp-dd','osfp','lc','sc','console','none'],facing:['N','S','E','W']};
const sStr=(v,n=80)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,n);
const sNum=(v,lo,hi,d=0)=>{const x=typeof v==='number'?v:typeof v==='string'&&v.trim()!==''?Number(v):NaN;return Number.isFinite(x)?Math.max(lo,Math.min(hi,x)):d};
const sOne=(v,list,d)=>list.includes(v)?v:d;
const sColor=v=>SAFE.color.test(String(v||''))?String(v):'';
function sanitizeItem(i){
 if(!i||typeof i!=='object'||!SAFE.id.test(String(i.id||'')))return null;
 const ports=(Array.isArray(i.ports)?i.ports:[]).slice(0,12).filter(p=>p&&SAFE.id.test(String(p.id||''))).map(p=>({id:String(p.id),kind:sOne(p.kind,SAFE.port,'rj45'),n:Math.round(sNum(p.n,0,128)),g:sNum(p.g,0,800,1)}));
 return {id:String(i.id),key:sStr(i.key,40),name:sStr(i.name),vendor:sStr(i.vendor,40),model:sStr(i.model,80),kind:KIND[i.kind]?i.kind:'other',
  u:i.u==null?null:Math.round(sNum(i.u,1,120,1)),h:Math.round(sNum(i.h,1,60,1)),depth:sNum(i.depth,0,2000),w:sNum(i.w,0,60000),wmax:sNum(i.wmax,0,60000),kg:sNum(i.kg,0,2000),
  air:sOne(i.air,SAFE.air,'fb'),db:sNum(i.db,0,140),poe:sNum(i.poe,0,20000),poeUse:sNum(i.poeUse,0,500),psu:sOne(i.psu,SAFE.psu,'none'),face:sOne(i.face,SAFE.face,'front'),
  side:sOne(i.side,SAFE.side,'full'),ports,dev:sStr(i.dev,60),note:sStr(i.note,300),color:sColor(i.color),offrack:!!i.offrack}}
function sanitizeRack(r){
 if(!r||typeof r!=='object'||!SAFE.id.test(String(r.id||'')))return null;
 const items=(Array.isArray(r.items)?r.items:[]).slice(0,120).map(sanitizeItem).filter(Boolean),seen=new Set(),its=items.filter(i=>!seen.has(i.id)&&seen.add(i.id));
 const pid=v=>/^[A-Za-z0-9_-]{1,20}:\d{1,3}$/.test(String(v||''))?String(v):'';
 const cables=(Array.isArray(r.cables)?r.cables:[]).slice(0,3000).filter(c=>c&&SAFE.id.test(String(c.id||''))&&c.a&&c.b).map(c=>({id:String(c.id),
  a:{i:sStr(c.a.i,40),p:pid(c.a.p)},b:{i:sStr(c.b.i,40),p:pid(c.b.p),...(c.b.r&&SAFE.id.test(String(c.b.r))?{r:String(c.b.r)}:{})},
  kind:CABLE[c.kind]?c.kind:'cat6a',len:sNum(c.len,0,10000),color:sColor(c.color),vlan:sStr(c.vlan,20),label:sStr(c.label,40),breakout:!!c.breakout})).filter(c=>c.a.p&&c.b.p);
 const feeds=(Array.isArray(r.feeds)?r.feeds:[]).slice(0,6).filter(f=>f&&SAFE.id.test(String(f.id||''))).map(f=>({id:String(f.id),name:sStr(f.name,30),cap:sNum(f.cap,0,200000),volt:sNum(f.volt,0,480)}));
 const out={id:String(r.id),name:sStr(r.name,60)||'랙',room:sStr(r.room,60),x:Math.round(sNum(r.x,0,99)),y:Math.round(sNum(r.y,0,99)),facing:sOne(r.facing,SAFE.facing,'S'),
  u:Math.round(sNum(r.u,1,60,42)),depth:sNum(r.depth,200,2000,1000),widthIn:r.widthIn===10?10:19,maxKg:sNum(r.maxKg,0,5000,1000),maxKw:sNum(r.maxKw,0,100,6),
  coolKw:sNum(r.coolKw,0,100,8),ambient:sNum(r.ambient,0,50,24),airflow:r.airflow==='bf'?'bf':'fb',feeds,items:its,cables,note:sStr(r.note,400)};
 if(Number.isInteger(r.rev))out.rev=r.rev;return out}
// 두 장비 사이에 다른 장비(정리대 포함)가 없으면 true: 짧은 점퍼로 바로 이을 수 있음
const adjacent=(rack,a,b)=>{if(a===b)return true;if(a.u==null||b.u==null)return false;const lo=Math.min(topU(a),topU(b)),hi=Math.max(a.u,b.u);return !rack.items.some(i=>i!==a&&i!==b&&i.u!=null&&i.u<hi&&topU(i)>lo)};
const portOf=(it,pid)=>{const [g,n]=String(pid).split(':');const grp=(it.ports||[]).find(p=>p.id===g);return grp&&n>=1&&n<=grp.n?{grp,n:+n}:null};
const CU=new Set(['cat5e','cat6','cat6a']);
const CABLE={cat5e:{n:'Cat5e',cu:1,g:1,max:100},cat6:{n:'Cat6',cu:1,g:10,max:100,g10:55},cat6a:{n:'Cat6A',cu:1,g:10,max:100},
 om3:{n:'OM3 광',fib:1},om4:{n:'OM4 광',fib:1},os2:{n:'OS2 광',fib:1,max:10000},dac:{n:'DAC',dac:1},aoc:{n:'AOC',aoc:1,max:30},power:{n:'전원',pw:1}};
const FIB_MAX={om3:{10:300,25:70,40:100,100:70},om4:{10:400,25:100,40:150,100:100}};
const DAC_MAX={1:3,10:7,25:5,40:5,100:3};
const FORM=k=>({rj45:'cu','sfp':'sfp','sfp+':'sfp+','sfp28':'sfp28','qsfp':'qsfp','qsfp28':'qsfp28','lc':'lc'}[k]||k);
const isCu=k=>k==='rj45';
const estLen=(a,b)=>{ if(a.u==null||b.u==null)return 0; return Math.round((Math.abs(a.u-b.u)*U_MM/1000*1.3+0.8)*10)/10 };

function validate(rack,all=[]){
 const D=[];const add=(code,sev,stage,msg,items,fix,action)=>D.push({code,sev,stage,msg,items:items||[],fix:fix||'',action:action||null});
 const items=rack.items,placed=rackH(rack),byId=Object.fromEntries(items.map(i=>[i.id,i]));
 const name=i=>i.name||i.model;

 /* 1단계 범위 */
 placed.forEach(i=>{
  if(!(i.h>=1)||!(i.u>=1))add('RK101','error',1,`${name(i)}: 높이 또는 위치 값이 잘못됐습니다`,[i.id],'높이는 1U 이상, 위치는 1 이상이어야 합니다');
  else if(topU(i)>rack.u)add('RK102','error',1,`${name(i)}: 랙 높이(${rack.u}U)를 벗어납니다 (${i.u}~${topU(i)}U)`,[i.id],'아래로 옮기거나 더 높은 랙을 쓰세요',{t:'slot',id:i.id});
 });

 /* 2단계 충돌 · 깊이 */
 for(let a=0;a<placed.length;a++)for(let b=a+1;b<placed.length;b++){
  const x=placed[a],y=placed[b];
  if(x.u<=topU(y)&&y.u<=topU(x)){
   const half=(x.side==='front'&&y.side==='rear'||x.side==='rear'&&y.side==='front')&&x.depth+y.depth<=rack.depth;
   if(!half)add('RK201','error',2,`${name(x)} 와 ${name(y)} 가 같은 U 를 씁니다 (${Math.max(x.u,y.u)}U)`,[x.id,y.id],'한쪽을 빈 자리로 옮기세요',{t:'slot',id:y.id});
  }
 }
 placed.forEach(i=>{
  const need=i.depth+(['server','storage','ups'].includes(i.kind)?80:60);
  if(i.depth>rack.depth)add('RK202','error',2,`${name(i)}: 깊이 ${i.depth}mm 가 랙 깊이 ${rack.depth}mm 보다 깁니다`,[i.id],'깊은 랙으로 바꾸거나 짧은 모델을 쓰세요');
  else if(need>rack.depth)add('RK203','warn',2,`${name(i)}: 뒤 문과 케이블 여유가 ${rack.depth-i.depth}mm 뿐입니다 (${need-i.depth}mm 이상 권장)`,[i.id],'뒤쪽 케이블이 꺾이거나 문이 안 닫힐 수 있습니다');
 });

 /* 3단계 전원 · PoE */
 const feeds=Object.fromEntries((rack.feeds||[]).map(f=>[f.id,{f,load:0,fail:0}]));
 let total=0;
 items.forEach(i=>{ if(i.u==null&&!i.offrack)return; const w=+i.w||0;total+=w;
  const p=i.psu||'none';
  if(p==='AB'){ if(feeds.A)feeds.A.load+=w/2; if(feeds.B)feeds.B.load+=w/2; if(feeds.A)feeds.A.fail+=w; if(feeds.B)feeds.B.fail+=w;
    if(!feeds.A||!feeds.B)add('RK303','warn',3,`${name(i)}: 전원 이중화(A+B)인데 ${!feeds.A?'A':'B'} 급전이 없습니다`,[i.id],'랙 설정에서 급전을 추가하거나 전원을 한쪽으로 바꾸세요'); }
  else if(feeds[p]){feeds[p].load+=w;feeds[p].fail+=w}
  else if(p!=='none')add('RK303','warn',3,`${name(i)}: 전원 ${p} 급전이 랙에 없습니다`,[i.id],'랙 설정에서 급전을 추가하세요');
 });
 const feedStat={};
 Object.values(feeds).forEach(({f,load,fail})=>{
  const pct=f.cap?load/f.cap:0;feedStat[f.id]={name:f.name,load:Math.round(load),cap:f.cap,pct,fail:Math.round(fail)};
  if(pct>1)add('RK301','error',3,`${f.name}: 부하 ${Math.round(load)}W 가 용량 ${f.cap}W 를 넘습니다`,[],'장비를 다른 랙으로 옮기거나 용량을 올리세요');
  else if(pct>0.8)add('RK302','warn',3,`${f.name}: 부하 ${Math.round(pct*100)}% (상시 부하는 80% 이하 권장)`,[],'여유를 두세요');
 });
 if(feeds.A&&feeds.B){
  const fa=feeds.A,fb=feeds.B;
  const dual=items.filter(i=>(i.u!=null||i.offrack)&&i.psu==='AB').reduce((s,i)=>s+(+i.w||0),0);
  const onlyA=fa.load-dual/2,onlyB=fb.load-dual/2;
  if(dual+onlyB>fb.f.cap&&dual>0)add('RK304','error',3,`A 급전이 끊기면 B 가 ${Math.round(dual+onlyB)}W 를 감당해야 하는데 용량은 ${fb.f.cap}W 입니다`,[],'이중화가 의미 없어집니다. 용량을 올리거나 부하를 줄이세요');
  else if(dual+onlyA>fa.f.cap&&dual>0)add('RK304','error',3,`B 급전이 끊기면 A 가 ${Math.round(dual+onlyA)}W 를 감당해야 하는데 용량은 ${fa.f.cap}W 입니다`,[],'이중화가 의미 없어집니다. 용량을 올리거나 부하를 줄이세요');
  const d=Math.abs(fa.load-fb.load),m=Math.max(fa.load,fb.load,1);
  if(d/m>0.25&&m>500)add('RK307','warn',3,`A/B 부하가 ${Math.round(fa.load)}W / ${Math.round(fb.load)}W 로 한쪽에 치우쳤습니다`,[],'단일 전원 장비를 양쪽에 나눠 배치하세요');
 }
 if(rack.maxKw&&total/1000>rack.maxKw)add('RK308','error',3,`랙 전력 ${(total/1000).toFixed(1)}kW 가 랙 허용치 ${rack.maxKw}kW 를 넘습니다`,[],'장비를 나누거나 허용치를 확인하세요');
 /* PoE */
 const poe={};
 rack.cables.forEach(c=>{const a=byId[c.a?.i],b=byId[c.b?.i];if(!a||!b)return;
  const src=a.poe>0?a:b.poe>0?b:null,dst=src===a?b:a;
  if(dst&&dst.poeUse>0){ if(!src){add('RK306','error',3,`${name(dst)}: PoE 전원이 필요한데 연결된 ${name(a===dst?b:a)} 는 PoE 를 주지 않습니다`,[dst.id],'PoE 스위치로 옮기거나 어댑터를 쓰세요')}
   else{poe[src.id]=(poe[src.id]||0)+dst.poeUse} } });
 Object.entries(poe).forEach(([id,use])=>{const s=byId[id];if(use>s.poe)add('RK305','error',3,`${name(s)}: PoE 예산 ${s.poe}W 인데 연결된 장비는 ${Math.round(use)}W 를 씁니다`,[id],'PoE 장비를 나누거나 전원을 더 큰 모델로 바꾸세요')});

 /* 4단계 케이블 */
 const used={};
 rack.cables.forEach(c=>{
  const a=byId[c.a?.i],bLocal=byId[c.b?.i];
  const bx=!bLocal&&c.b?.r?(all.find(r=>r.id===c.b.r)||null):null;
  const b=bLocal||(bx?bx.items.find(i=>i.id===c.b.i):null);
  const lab=`${a?name(a):'?'}:${c.a?.p||'?'} ↔ ${b?name(b):'?'}:${c.b?.p||'?'}`;
  if(!a||!b){add('RK400','error',4,`케이블 ${c.label||lab}: 끝점 장비가 없습니다`,[],'케이블을 지우거나 다시 연결하세요',{t:'delcable',id:c.id});return}
  const pa=portOf(a,c.a.p),pb=portOf(b,c.b.p);
  if(!pa||!pb){add('RK400','error',4,`케이블 ${c.label||lab}: 없는 포트를 가리킵니다`,[a.id,b.id],'다시 연결하세요',{t:'delcable',id:c.id});return}
  [[a,c.a.p,'a'],[b,c.b.p,'b']].forEach(([it,p])=>{const k=(bx&&it===b?bx.id+'/':'')+it.id+'|'+p;(used[k]=used[k]||[]).push(c)});
  const k=CABLE[c.kind];if(!k){add('RK402','warn',4,`케이블 ${lab}: 종류 ${c.kind} 를 알 수 없습니다`,[a.id,b.id]);return}
  const ka=pa.grp.kind,kb=pb.grp.kind,g=Math.min(pa.grp.g,pb.grp.g);
  if(k.pw)return;
  if(k.cu&&!(isCu(ka)&&isCu(kb)))add('RK402','error',4,`${lab}: 구리 케이블(${k.n})인데 포트가 ${ka}/${kb} 입니다`,[a.id,b.id],'광 · DAC 케이블로 바꾸세요');
  else if(!k.cu&&(isCu(ka)||isCu(kb)))add('RK402','error',4,`${lab}: ${k.n} 케이블은 RJ45 포트에 꽂을 수 없습니다`,[a.id,b.id],'Cat6A 로 바꾸세요');
  else if(ka!==kb&&!(['sfp+','sfp28'].includes(ka)&&['sfp+','sfp28'].includes(kb)||ka.startsWith('qsfp')&&kb.startsWith('qsfp')||(ka.startsWith('qsfp')&&kb.startsWith('sfp')||kb.startsWith('qsfp')&&ka.startsWith('sfp'))&&c.breakout))
   add('RK402','warn',4,`${lab}: 포트 규격이 ${ka} ↔ ${kb} 로 다릅니다`,[a.id,b.id],'트랜시버 · 속도 호환을 확인하세요');
  if(pa.grp.g!==pb.grp.g&&!isCu(ka))add('RK403','warn',4,`${lab}: 포트 속도가 ${pa.grp.g}G ↔ ${pb.grp.g}G 로 달라 ${g}G 로 연결됩니다`,[a.id,b.id],'트랜시버가 낮은 속도를 지원하는지 확인하세요');
  const len=+c.len||0;
  if(k.cu){ if(len>100)add('RK404','error',4,`${lab}: 구리 케이블 ${len}m 는 100m 한계를 넘습니다`,[a.id,b.id],'광으로 바꾸세요');
   else if(g>=10&&c.kind==='cat5e')add('RK403','error',4,`${lab}: ${g}G 는 Cat5e 로 안 됩니다`,[a.id,b.id],'Cat6A 로 바꾸세요');
   else if(g>=10&&c.kind==='cat6'&&len>55)add('RK404','warn',4,`${lab}: Cat6 10G 는 55m 까지입니다 (${len}m)`,[a.id,b.id],'Cat6A 로 바꾸세요');
   else if(g>1&&g<10&&c.kind==='cat5e'&&g>1)add('RK403','warn',4,`${lab}: Cat5e 로 ${g}G 는 보장되지 않습니다`,[a.id,b.id]) }
  else if(k.dac){const m=DAC_MAX[g]||3;if(len>m)add('RK404','error',4,`${lab}: ${g}G DAC 는 ${m}m 까지입니다 (${len}m)`,[a.id,b.id],'AOC 나 광으로 바꾸세요')}
  else if(k.aoc){if(len>30)add('RK404','error',4,`${lab}: AOC 는 30m 까지입니다 (${len}m)`,[a.id,b.id],'광으로 바꾸세요')}
  else if(FIB_MAX[c.kind]){const m=FIB_MAX[c.kind][g]||0;if(m&&len>m)add('RK404','warn',4,`${lab}: ${k.n} ${g}G 는 ${m}m 까지입니다 (${len}m)`,[a.id,b.id],'OS2 단일모드로 바꾸세요')}
  if(!bx&&a.u!=null&&b.u!=null&&len>0){const e=estLen(a,b);if(len<e)add('RK405','warn',4,`${lab}: 케이블 ${len}m 는 짧을 수 있습니다 (경로 약 ${e}m)`,[a.id,b.id],'여유 길이를 확인하세요')}
 });
 if(rack.cables.length>=4&&!rack.items.some(i=>i.kind==='mgr'&&i.u!=null))add('RK406','info',4,'수평 케이블 정리대가 없습니다. 케이블이 장비 앞판을 가로질러 포트와 바람길을 가립니다',[],'스위치 · 패치 패널 바로 위나 아래에 1U 정리대를 두세요');
 Object.entries(used).forEach(([k,cs])=>{if(cs.length>1){const [id,p]=k.split('|');const it=byId[id.split('/').pop()];add('RK401','error',4,`${it?name(it):id}:${p} 포트에 케이블이 ${cs.length}개 꽂혀 있습니다`,[it?.id].filter(Boolean),'하나만 남기세요',{t:'delcable',id:cs[1].id})}});

 /* 5단계 열 · 소음 · 무게 */
 const kw=total/1000;
 if(rack.coolKw&&kw>rack.coolKw)add('RK501','error',5,`발열 ${kw.toFixed(1)}kW 가 냉방 용량 ${rack.coolKw}kW 를 넘습니다`,[],'냉방 용량을 올리거나 장비를 나누세요');
 else if(rack.coolKw&&kw>rack.coolKw*0.8)add('RK501','warn',5,`발열 ${kw.toFixed(1)}kW 는 냉방 용량(${rack.coolKw}kW)의 ${Math.round(kw/rack.coolKw*100)}% 입니다`,[],'80% 이하를 권장합니다');
 placed.forEach(i=>{
  if(['fb','bf'].includes(i.air)&&i.air!==(rack.airflow||'fb')&&(+i.w||0)>0)add('RK502','warn',5,`${name(i)}: 바람 방향이 랙과 반대입니다 (뜨거운 공기를 다시 빨아들임)`,[i.id],'장비를 뒤집어 달거나 흡기 방향 옵션이 있는 모델을 쓰세요');
  if(i.air==='side'&&(+i.w||0)>0)add('RK509','info',5,`${name(i)}: 좌우 흡배기 장비입니다 (옆 장비와 간격 · 에어 덕트 필요)`,[i.id],'');
 });
 const sorted=[...placed].sort((a,b)=>a.u-b.u);
 const win=5;let worst=0,worstAt=0;
 for(let u=1;u<=rack.u-win+1;u++){let s=0;sorted.forEach(i=>{const lo=Math.max(u,i.u),hi=Math.min(u+win-1,topU(i));if(hi>=lo)s+=(+i.w||0)*(hi-lo+1)/i.h});if(s>worst){worst=s;worstAt=u}}
 if(worst>4000)add('RK503','warn',5,`${worstAt}~${worstAt+win-1}U 5칸에 ${(worst/1000).toFixed(1)}kW 가 몰려 있습니다 (열 집중)`,[],'발열이 큰 장비를 위아래로 나누세요');
 const occ=new Array(rack.u+2).fill(false);placed.forEach(i=>{for(let u=i.u;u<=topU(i);u++)occ[u]=true});
 const gaps=[];let s=null;
 for(let u=1;u<=rack.u+1;u++){ if(u<=rack.u&&!occ[u]){if(s===null)s=u}else if(s!==null){gaps.push([s,u-1]);s=null} }
 const firstOcc=occ.indexOf(true),lastOcc=occ.lastIndexOf(true);
 gaps.filter(g=>g[0]>firstOcc&&g[1]<lastOcc).forEach(g=>add('RK504','warn',5,`${g[0]===g[1]?g[0]+'U':g[0]+'~'+g[1]+'U'} 가 비어 있습니다 (장비 사이 빈 칸은 공기가 새어 냉각이 나빠집니다)`,[],'블랭킹 패널로 막으세요',{t:'blank',from:g[0],to:g[1]}));
 const dbs=placed.map(i=>+i.db||0).filter(x=>x>0),db=dbs.length?10*Math.log10(dbs.reduce((s,x)=>s+Math.pow(10,x/10),0)):0;
 if(db>80)add('RK505','warn',5,`랙 소음 합계 약 ${db.toFixed(0)}dB 입니다 (80dB 초과: 작업자 보호구 권장)`,[],'');
 const kg=items.filter(i=>i.u!=null||i.offrack).reduce((s,i)=>s+(+i.kg||0),0);
 if(rack.maxKg&&kg>rack.maxKg)add('RK506','error',5,`무게 ${Math.round(kg)}kg 가 랙 하중 ${rack.maxKg}kg 를 넘습니다`,[],'장비를 나누세요');
 placed.filter(i=>(+i.kg||0)>=25&&i.u>Math.ceil(rack.u*0.6)).forEach(i=>add('RK507','warn',5,`${name(i)}: ${i.kg}kg 무거운 장비가 위쪽(${i.u}U)에 있습니다`,[i.id],'무거운 장비는 아래쪽에 두세요 (전도 위험 · 설치 안전)',{t:'slot',id:i.id,low:true}));

 D.sort((a,b)=>SEV[a.sev]-SEV[b.sev]||a.stage-b.stage||a.code.localeCompare(b.code));
 const usedU=occ.slice(1,rack.u+1).filter(Boolean).length;
 const err=D.filter(d=>d.sev==='error').length,wn=D.filter(d=>d.sev==='warn').length;
 return {diags:D,stats:{usedU,freeU:rack.u-usedU,watt:Math.round(total),kw,btu:Math.round(total*3.412),kg:Math.round(kg*10)/10,db:Math.round(db),feeds:feedStat,poe,
  heatPct:rack.coolKw?kw/rack.coolKw:0,powerPct:rack.maxKw?kw/rack.maxKw:0},err,warn:wn,score:Math.max(0,100-err*15-wn*4)};
}

/* ---------------- 빈 자리 찾기 · 자동 배치 ---------------- */
function occupancy(rack,skipId){const o=new Array(rack.u+2).fill(null);rackH(rack).forEach(i=>{if(i.id===skipId)return;for(let u=i.u;u<=Math.min(topU(i),rack.u);u++)o[u]=i.id});return o}
function findSlot(rack,h,o={}){
 const occ=occupancy(rack,o.skip),near=o.near||1;let best=null;
 for(let u=1;u+h-1<=rack.u;u++){let ok=true;for(let k=0;k<h;k++)if(occ[u+k]){ok=false;break}
  if(ok){const d=o.low?u:Math.abs(u-near);if(!best||d<best.d)best={u,d}}}
 return best?best.u:null;
}
const ZONE={ups:0,storage:1,server:2,lb:3,firewall:4,router:5,switch:6,kvm:7,patch:8,fiber:8,mgr:9,pdu:2,shelf:2,other:3,blank:10};
/* 무거운 것은 아래, 네트워크는 위쪽, 같은 종류끼리 묶고 사이는 블랭킹 패널 없이 붙입니다. */
function optimize(rack){
 const items=rack.items.filter(i=>i.kind!=='blank'),off=rack.items.filter(i=>i.u==null&&i.kind==='blank');
 const order=[...items].sort((a,b)=>(ZONE[a.kind]??3)-(ZONE[b.kind]??3)||(+b.kg||0)-(+a.kg||0)||(b.w||0)-(a.w||0));
 const lowGroup=order.filter(i=>(ZONE[i.kind]??3)<=3),topGroup=order.filter(i=>(ZONE[i.kind]??3)>3);
 const move=[];let u=1;
 lowGroup.forEach(i=>{move.push({id:i.id,from:i.u,to:u});u+=i.h});
 const topH=topGroup.reduce((s,i)=>s+i.h,0);let t=Math.max(u,rack.u-topH+1);
 topGroup.forEach(i=>{move.push({id:i.id,from:i.u,to:t});t+=i.h});
 const fits=t-1<=rack.u;
 return {moves:move.filter(m=>m.from!==m.to),all:move,fits,gap:Math.max(0,rack.u-topH+1-u)};
}
function applyMoves(rack,moves){const m=Object.fromEntries(moves.map(x=>[x.id,x.to]));rack.items.forEach(i=>{if(i.id in m)i.u=m[i.id]})}
function fillBlanks(rack){
 const occ=occupancy(rack),cat=catIndex();let n=0;const first=occ.findIndex((x,u)=>u>0&&x),last=occ.map((x,u)=>x?u:0).reduce((a,b)=>Math.max(a,b),0);
 let u=first<0?1:first;
 while(u<=last){ if(occ[u]){u++;continue}
  let e=u;while(e+1<=last&&!occ[e+1])e++;
  let rem=e-u+1,at=u;while(rem>0){const h=rem>=8?8:rem>=4?4:rem>=2?2:1,c=cat['x-bl'+h];rack.items.push(fromCatalog(c,{u:at,name:'블랭킹 '+h+'U'}));n++;at+=h;rem-=h}
  u=e+1 }
 return n;
}

/* ---------------- BOM · 요약 ---------------- */
function bom(racks){
 const rows=new Map();
 racks.forEach(r=>r.items.forEach(i=>{const k=(i.vendor||'')+'|'+(i.model||i.name)+'|'+i.h;const x=rows.get(k)||{vendor:i.vendor,model:i.model||i.name,kind:i.kind,h:i.h,qty:0,w:0,kg:0,racks:new Set()};
  x.qty++;x.w+=+i.w||0;x.kg+=+i.kg||0;x.racks.add(r.name);rows.set(k,x)}));
 const cab=new Map();
 racks.forEach(r=>r.cables.forEach(c=>{const k=c.kind+'|'+Math.ceil(+c.len||0);const x=cab.get(k)||{kind:c.kind,len:Math.ceil(+c.len||0),qty:0};x.qty++;cab.set(k,x)}));
 return {equip:[...rows.values()].map(x=>({...x,racks:[...x.racks].join(', ')})).sort((a,b)=>a.kind.localeCompare(b.kind)||a.model.localeCompare(b.model)),
  cables:[...cab.values()].sort((a,b)=>a.kind.localeCompare(b.kind)||a.len-b.len)};
}
// 엑셀 · 구글 시트가 수식으로 실행하지 않도록 = + - @ 탭 CR 로 시작하는 글자 칸 앞에 ' 를 붙임 (숫자는 그대로)
const csv=rows=>rows.map(r=>r.map(v=>{if(typeof v!=='number'){v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v}else v=String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')).join('\r\n');
function bomCsv(racks){
 const b=bom(racks);
 return '\ufeff'+csv([['종류','제조사','모델','높이(U)','수량','전력(W)','무게(kg)','설치 랙'],...b.equip.map(x=>[KIND[x.kind]||x.kind,x.vendor,x.model,x.h,x.qty,Math.round(x.w),Math.round(x.kg*10)/10,x.racks]),[],['케이블','종류','길이(m)','수량'],...b.cables.map(x=>['',CABLE[x.kind]?.n||x.kind,x.len,x.qty])]);
}

/* ---------------- 샘플 (예시 데이터) ---------------- */
function sample(){
 const cat=catIndex(),mk=(k,o)=>fromCatalog(cat[k],o);
 const r1=newRack({name:'R01 · 코어 · 방화벽',room:'예시 전산실',x:0,y:0,facing:'S',maxKw:8,coolKw:10});
 const r2=newRack({name:'R02 · 서버',room:'예시 전산실',x:1,y:0,facing:'S'});
 const r3=newRack({name:'R03 · 서버',room:'예시 전산실',x:2,y:0,facing:'S'});
 const r4=newRack({name:'R04 · 스토리지',room:'예시 전산실',x:0,y:2,facing:'N',depth:1200});
 const r5=newRack({name:'R05 · GPU (일부러 문제를 넣은 예시)',room:'예시 전산실',x:1,y:2,facing:'N',maxKw:12,coolKw:14});
 const put=(r,k,u,name,o={})=>{const it=mk(k,Object.assign({u,name},o));r.items.push(it);return it};
 const L=(r,a,pa,b,pb,kind,o={})=>{const len=Math.max(1,Math.ceil(estLen(a,b)*2)/2);r.cables.push(Object.assign({id:'c'+Math.random().toString(36).slice(2,8),a:{i:a.id,p:pa},b:{i:b.id,p:pb},kind,len,color:kind==='dac'?'#2f9bd6':'#e5a93a',vlan:''},o))};
 put(r1,'u-srt5k',1,'UPS-1');
 const fw1=put(r1,'c-fpr4115',4,'FW-01'),fw2=put(r1,'c-fpr4115',5,'FW-02'),rt1=put(r1,'c-c8300',6,'RT-CORE-1'),rt2=put(r1,'c-c8300',7,'RT-CORE-2');
 const c1=put(r1,'c-n9336',8,'CORE-SW-1'),c2=put(r1,'c-n9336',9,'CORE-SW-2');put(r1,'x-mgr1',10,'정리대');put(r1,'x-pp24',11,'패치 A');
 L(r1,c1,'d:1',c2,'d:2','dac',{label:'vPC peer'});L(r1,c1,'d:3',fw1,'q:1','dac');L(r1,c2,'d:3',fw2,'q:1','dac');L(r1,fw1,'u:1',rt1,'u:1','dac');L(r1,fw2,'u:1',rt2,'u:1','dac');
 const sw2=put(r2,'c-n93180',17,'TOR-2A'),sw2b=put(r2,'c-n93180',18,'TOR-2B');
 [['s-r760',1],['s-r760',3],['s-r660',5],['s-r660',6],['s-r660',7],['s-r660',8],['s-r750',9],['s-r750',11],['s-r750',13],['s-r750',15]].forEach(([k,u],n)=>{const s=put(r2,k,u,'SVR-2'+String.fromCharCode(65+n));
  L(r2,s,'u:1',sw2,'d:'+(n+1),'dac');L(r2,s,'u:2',sw2b,'d:'+(n+1),'dac')});
 put(r3,'c-9300-24t',17,'ACC-3A');put(r3,'x-pp24',18,'패치 3');
 [['s-dl380',1],['s-dl380',3],['s-dl360',5],['s-dl360',6],['s-sr650',7],['s-sr650',9],['s-sr630',11],['s-sr630',12],['s-c240',13],['s-c220',15]].forEach(([k,u],n)=>put(r3,k,u,'SVR-3'+String.fromCharCode(65+n)));
 put(r4,'u-srt3k',1,'UPS-4');put(r4,'t-ps500',4,'STOR-PS500');put(r4,'t-a250',6,'STOR-A250');put(r4,'t-jbod60',8,'JBOD-1');put(r4,'t-jbod60',12,'JBOD-2');put(r4,'c-n93180',16,'TOR-4');put(r4,'x-fp24',17,'광 패널');
 for(let n=0;n<6;n++)put(r5,'s-r760xa',1+n*2,'GPU-'+(n+1));put(r5,'c-n9364',13,'TOR-5',{u:13});
 [r1,r2,r3,r4,r5].forEach(r=>{fillBlanks(r);r.items.sort((a,b)=>a.u-b.u)});
 return [r1,r2,r3,r4,r5];
}

const RK={portLayout,adjacent,sanitizeRack,sanitizeItem,SAFE,U_MM,RAIL_MM,KIND,KCOL,CAT,CABLE,catIndex,fillCat,fromCatalog,guessFromNode,newRack,validate,findSlot,optimize,applyMoves,fillBlanks,bom,bomCsv,sample,estLen,portOf,occupancy,topU,rackH,CU:[...CU]};
if(typeof module!=='undefined'&&module.exports)module.exports=RK;else root.RK=RK;
})(typeof window!=='undefined'?window:globalThis);
