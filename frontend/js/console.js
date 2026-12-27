/* FabricOps · 웹 원격 콘솔 (xterm.js) */
'use strict';
const termTheme=()=>effTheme()==='light'?{background:'#fbfbf8',foreground:'#1b2226',cursor:'#14181a',selectionBackground:'#cfe2ff',black:'#1b2226',yellow:'#9a6a00',red:'#c62a20',green:'#127a43',brightBlack:'#6b7378'}:{background:'#07090a',foreground:'#d7e6dc',cursor:'#ffe600',selectionBackground:'#3a4a44',yellow:'#ffe600',brightBlack:'#7d8a86'};
window.onTheme=()=>{for(const s of S.sessions)s.term.options.theme=termTheme();for(const w of LTABS)w.s.term.options.theme=termTheme();if(curView()==='map')render()};
function fillNsSel(){const t=T();if(!t)return;const ns=t.nodes.filter(isM);const byV={};for(const n of ns)(byV[n.vendor||'기타']=byV[n.vendor||'기타']||[]).push(n);
 $('#nsSel').innerHTML=Object.entries(byV).map(([v,arr])=>`<optgroup label="${esc(v)}">${arr.map(n=>`<option value="${esc(n.id)}">${esc(n.name)} · ${esc(n.model||'')}</option>`).join('')}</optgroup>`).join('')}
$('#nsB').onclick=()=>{const v=$('#nsSel').value;if(v)openConsole(v)};
$('#bcast').onchange=e=>{$('#bcastL').classList.toggle('on',e.target.checked);if(e.target.checked)toast('warn','모든 세션에 입력','입력한 내용이 열린 모든 콘솔에 같이 들어갑니다. 설정 변경 명령에 주의하세요.')};
function openConsole(id){const n=node(id);if(!n||!isM(n))return;if(!can('console')){toast('warn','권한 없음','콘솔은 운영자 이상만 열 수 있습니다.');return}
 closeDrawer();go('console');
 if(S.mode==='live'&&n.mgmt?.proto==='telnet'){if(!n.mgmt.port){toast('warn','콘솔 포트 없음',`${n.name} 노드가 꺼져 있습니다. 상세에서 '노드 시작'을 누르세요.`);return}newSession(n,{});return}
 if(S.mode==='live'){dialog(`<h3>${esc(n.name)} 접속</h3><p class="mute" style="margin:0;font-size:13px">${esc(n.mgmt.host)}:${esc(n.mgmt.port||22)} · ${esc(n.vendor||'')} ${esc(n.os||'')}<br>비워 두면 서버에 저장된 계정을 씁니다. 입력한 비밀번호는 저장하지 않습니다.</p>
<div class="form"><label>사용자<input class="f" name="u" autocomplete="username"></label><label>비밀번호<input class="f" name="p" type="password" autocomplete="current-password"></label></div><div class="acts"><button class="btn" type="button" data-cancel>취소</button><button class="btn pri">접속</button></div>`,
  f=>{newSession(n,{username:f.u.value,password:f.p.value});return true})}
 else newSession(n,null)}
function newSession(n,cred,kind){
 if(!window.Terminal){$('#termEmpty').innerHTML='<div><b>터미널 구성요소를 불러오지 못했습니다</b>vendor/xterm.js 파일을 확인하세요.</div>';return}
 const el=document.createElement('div');el.className='tm';$('#termbox').appendChild(el);
 const term=new Terminal({fontFamily:"\"Cascadia Mono\",\"D2Coding\",Consolas,\"JetBrains Mono\",Menlo,\"DejaVu Sans Mono\",\"Liberation Mono\",\"Noto Sans Mono\",\"Pretendard\",\"Malgun Gothic\",monospace",fontSize:P.font,cursorBlink:true,scrollback:5000,theme:termTheme()}),fitA=new FitAddon.FitAddon();term.loadAddon(fitA);term.open(el);
 const s={id:uid('s'),node:clone(n),topo:kind==='lab'?(S._labT||simProj())?.name:T().name,term,fit:fitA,el,state:'connecting',t0:new Date(),lab:kind==='lab'};S.sessions.push(s);activate(s.id);
 if(s.lab)labShell(s);else if(kind==='serial')serialShell(s,cred);else if(S.mode==='live')liveShell(s,cred);else demoShell(s);
 addLog(s.lab?'랩 콘솔':'콘솔 접속',n.name);
 s.ro=new ResizeObserver(()=>{if(S.active===s.id&&!el.hidden){try{fitA.fit()}catch(e){}s.sendResize?.()}});s.ro.observe(el)}
function activate(id){S.active=id;for(const s of S.sessions)s.el.hidden=s.id!==id;$('#termEmpty').hidden=S.sessions.length>0;renderTabs();fitActive();S.sessions.find(x=>x.id===id)?.term.focus()}
function fitActive(){const s=S.sessions.find(x=>x.id===S.active);if(s){try{s.fit.fit()}catch(e){}s.sendResize?.()}}
function closeSession(id){const s=S.sessions.find(x=>x.id===id);if(!s)return;s.ws?.close();s.ro?.disconnect();s.term.dispose();s.el.remove();
 S.sessions=S.sessions.filter(x=>x.id!==id);addLog('콘솔 종료',s.node.name);activate(S.sessions.at(-1)?.id||null)}
function renderTabs(){$('#tabs').innerHTML=S.sessions.map(s=>`<div class="ctab ${s.id===S.active?'on':''}"><span class="dot ${s.state==='open'?'':s.state==='closed'?'bad':'warn'}"></span><button type="button" data-tab="${s.id}">${s.lab?'[랩] ':''}${esc(s.node.name)}</button><button class="x" type="button" data-x="${s.id}" aria-label="${esc(s.node.name)} 세션 닫기">✕</button></div>`).join('');
 const s=S.sessions.find(x=>x.id===S.active);
 $('#cinfo').innerHTML=s&&s.lab?`<span class="chip info">랩 장비</span><span>설정 기반 시뮬레이션 · 실제 장비에 영향 없음 · 설정은 자동 저장</span><span class="sp"></span><button class="btn sm" type="button" id="cCopy">화면 내용 복사</button><button class="btn sm" type="button" id="cSim">시뮬레이션 지도 보기</button>`:s?.serial?`<span class="chip info">콘솔 케이블</span><span>포트 <b>${esc(s.node.name)}</b>${s.baud?` · ${s.baud} bps`:''}</span><span>시작 <b>${hhmmss(s.t0)}</b></span><span>화면 기록 중</span><span class="sp"></span><button class="btn sm" type="button" id="cBrk" title="비밀번호 복구(ROMMON)로 들어갈 때 부팅 중에 누릅니다">Break 보내기</button><button class="btn sm" type="button" id="cCopy">화면 내용 복사</button>`:s?`${vend(s.node.vendor)}<span>${esc(s.node.model||'')} · ${esc(s.node.os||'')}</span><span>접속 <b>${esc(s.node.mgmt.host)}:${esc(s.node.mgmt.port||22)}</b></span><span>시작 <b>${hhmmss(s.t0)}</b></span><span>${S.mode==='live'?(s.node.mgmt.proto==='telnet'?'텔넷':'SSH')+' · 관제 서버 경유 · 화면 기록 중':'데모 응답'}</span><span class="sp"></span><button class="btn sm" type="button" id="cCopy">화면 내용 복사</button><button class="btn sm" type="button" id="cFind">장비 상세</button>`:'';
 $('#quick').innerHTML=s?`<span class="mute" style="font-size:12.5px;align-self:center">${s.lab?'랩 명령':s.serial?'Cisco 명령':esc(s.node.os||'')+' 명령'}</span>`+(s.lab?(s.labT?.lab?.cfg?.[s.node.id]?.kind==='host'?['show ip','ip dhcp','ping 8.8.8.8','trace 8.8.8.8','?']:['show ip route','show ip interface brief','show running-config','show vlan brief','show interfaces trunk','show ip ospf neighbor','show ip bgp summary','show ip nat translations','show access-lists','show cdp neighbors','configure terminal','?']):s.serial?['enable','terminal length 0','show version','show ip interface brief','show running-config','show inventory','write memory']:qcOf(s.node)).map(c=>`<button type="button">${esc(c)}</button>`).join(''):''}
$('#tabs').addEventListener('click',e=>{const t=e.target.closest('[data-tab]'),x=e.target.closest('[data-x]');if(t)activate(t.dataset.tab);if(x)closeSession(x.dataset.x)});
$('#quick').addEventListener('click',e=>{const b=e.target.closest('button');const s=S.sessions.find(x=>x.id===S.active);if(b&&s){send(s,b.textContent+'\r');s.term.focus()}});
$('#cinfo').addEventListener('click',e=>{const s=S.sessions.find(x=>x.id===S.active);if(!s)return;
 if(e.target.id==='cCopy'){const buf=s.term.buffer.active,lines=[];for(let i=0;i<buf.length;i++)lines.push(buf.getLine(i)?.translateToString(true)||'');copyText(lines.join('\n').replace(/\n+$/,''))}
 if(e.target.id==='cBrk'){s.brk?.();s.term.focus()}
 if(e.target.id==='cFind')openDrawer(s.node.id);if(e.target.id==='cSim')go('sim')});
function send(s,d){if($('#bcast').checked){for(const x of S.sessions)x.input?.(d)}else s.input?.(d)}

/* 실제 SSH: 백엔드 WebSocket 중계 */
function liveShell(s,cred){const{term}=s;const base=location.pathname.replace(/[^/]*$/,'');
 const ws=new WebSocket(`${location.protocol==='https:'?'wss':'ws'}://${location.host}${base}ws/console/${encodeURIComponent(S.cur)}/${encodeURIComponent(s.node.id)}`);s.ws=ws;ws.binaryType='arraybuffer';
 term.write(`\x1b[90m관제 서버를 거쳐 ${s.node.mgmt.host}:${s.node.mgmt.port||22} ${s.node.mgmt.proto==='telnet'?'(텔넷 콘솔 · Enter를 한 번 누르세요) ':''}에 접속 중...\x1b[0m\r\n`);
 s.sendResize=()=>{if(ws.readyState===1)ws.send(JSON.stringify({type:'resize',cols:term.cols,rows:term.rows}))};
 ws.onopen=()=>ws.send(JSON.stringify({type:'auth',username:cred?.username||'',password:cred?.password||'',accept:cred?.accept||'',cols:term.cols,rows:term.rows}));
 ws.onmessage=e=>{if(typeof e.data==='string'){if(e.data.startsWith('\x00{')){const m=JSON.parse(e.data.slice(1));if(m.type==='ready'){s.state='open';renderTabs();fitActive();if(S.active===s.id)term.focus()}if(m.type==='error')term.write(`\r\n\x1b[31m${m.message}\x1b[0m\r\n`);if(m.type==='hostkey'){term.write(`\r\n처음 접속하는 장비입니다. 비밀번호를 보내기 전에 지문을 확인하세요.\r\n${m.fp}\r\n`);const n=s.node;fpDlg(m.host,m.fp,fp=>{closeSession(s.id);newSession(n,{...cred,accept:fp})})}return}term.write(e.data);s.rx?.(e.data)}else term.write(new Uint8Array(e.data))};
 ws.onclose=()=>{s.state='closed';renderTabs();term.write('\r\n\x1b[90m[연결 종료]\x1b[0m\r\n')};
 s.input=d=>{if(ws.readyState===1)ws.send(JSON.stringify({type:'data',data:d}))};
 term.onData(d=>send(s,d))}

/* 데모: 벤더별 응답 흉내 */
function demoShell(s){const{term,node:n}=s;let buf='',hist=[],hi=0;
 const prompt=n.vendor==='Radware'?'>> Main# ':/ubuntu/i.test(n.os||'')?`admin@${n.name.toLowerCase()}:~$ `:/windows/i.test(n.os||'')?`PS C:\\Users\\admin> `:`${n.name}# `;
 const P_=()=>term.write(`\x1b[1;33m${prompt}\x1b[0m`);
 const run=c=>{c=c.trim();if(!c)return;hist.push(c);hi=hist.length;
  if(c==='clear'||c==='cls'){term.clear();return}if(c==='exit'||c==='logout'){closeSession(s.id);return true}
  if(c==='help'||c==='?'){term.write(('데모 명령 (아래 버튼과 같음):\n  '+qcOf(n).join('\n  ')+'\n  clear · exit').replace(/\n/g,'\r\n')+'\r\n');return}
  if(S.status[n.id]?.state==='down'&&!/show|\/info|uptime/.test(c)){term.write('\x1b[31m% Connection to device lost\x1b[0m\r\n');return}
  const o=demoOut(n,c);term.write((o??`% Invalid input detected at '^' marker.  (데모: help 로 명령 목록)`).replace(/\n/g,'\r\n')+'\r\n')};
 s.input=d=>{for(const ch of d){if(ch==='\r'){term.write('\r\n');if(run(buf))return;buf='';P_()}else if(ch==='\x7f'){if(buf){buf=buf.slice(0,-1);term.write('\b \b')}}else if(ch==='\x03'){term.write('^C\r\n');buf='';P_()}else if(ch>=' '){buf+=ch;term.write(ch)}}};
 term.onData(d=>{if(d==='\x1b[A'||d==='\x1b[B'){if(!hist.length)return;hi=Math.max(0,Math.min(hist.length,hi+(d==='\x1b[A'?-1:1)));term.write('\b \b'.repeat(buf.length));buf=hist[hi]||'';term.write(buf);return}send(s,d)});
 term.write(`\x1b[90m관제 서버를 거쳐 ${n.mgmt.host}:${n.mgmt.port||22} 에 접속 중...\x1b[0m\r\n`);
 setTimeout(()=>{term.write(`\x1b[90m데모 모드: 실제 장비가 아닌 ${n.vendor||''} ${n.os||''} 예시 응답입니다. help 로 명령 목록.\x1b[0m\r\n\r\n${n.vendor==='Radware'?'Alteon Application Switch\r\n':'User Access Verification\r\n'}Last login: ${new Date().toLocaleString('ko-KR')} from 10.99.12.10\r\n\r\n`);s.state='open';renderTabs();P_()},450)}
