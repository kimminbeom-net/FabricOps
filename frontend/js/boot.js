/* FabricOps · 토폴로지 전환 · 시작 */
'use strict';
function fillTopoSel(){$('#topoSel').innerHTML=S.topos.map(t=>`<option value="${esc(t.id)}" ${t.id===S.cur?'selected':''}>${esc(t.name)}</option>`).join('');fillNsSel()}
$('#topoSel').onchange=e=>switchTopo(e.target.value);
function switchTopo(id){setTimeout(()=>{const t=MT();if($('#brandSub'))$('#brandSub').textContent=t?.customer||t?.name||'통합 관제'},0);if(S.edit&&S.ctx==='mon')exitEdit(false);S.cur=id;S.status={};clearSel();S.fitted=false;S.inv.vendor=S.inv.model=S.inv.site='';
 lsSet('fabricops.cur',id);seedMetrics(MT()||{nodes:[]});
 $('#mapNote').textContent='';
 fillTopoSel();fillSiteSel();renderUp();
 if(S.mode==='live'){loadLive();if(evWS?.readyState===1)evWS.send(JSON.stringify({type:'sub',tid:id}))}else demoTick();
 route()}
let pollT=null;
async function boot(afterLogin){
 if(!afterLogin){try{const r=await fetch('api/health',{credentials:'same-origin'});const j=r.ok?await r.json():null;
  if(j&&j.app==='fabricops'){S.mode='live';if(!j.auth){applyTheme();renderSoundB();$('#modeB').textContent='로그인 필요';showLogin();return}S.user=j.user;S.role=j.role||'viewer';if(j.need2fa||j.must_change){applyTheme();secGate(j);return}}}catch(e){}}
 applyTheme();renderSoundB();
 const mb=$('#modeB');if(S.mode==='live'){mb.textContent='실시간';mb.className='pill hide-s';$('#userB').hidden=false;$('#userB').textContent=S.user}else{mb.textContent='데모 모드';mb.className='pill hide-s demo'}
 try{S.topos=await store.list();S.topos.forEach(normLinks)}catch(e){S.topos=[];toast('crit','토폴로지를 불러오지 못했습니다',e.message)}
 const cur=lsGet('fabricops.cur',null);S.cur=S.topos.some(t=>t.id===cur)?cur:(S.topos.find(t=>t.id==='saegil')||S.topos[0])?.id;   // 처음 열면 새길유통(PacketON) 토폴로지
 syncMapBtns();
 if(S.mode==='demo'){seedMetrics(T()||{nodes:[]});const ms=(T()?.nodes||[]).filter(isM);
  const pick=(f)=>ms.find(f)?.id;
  const seed=[['info',pick(n=>n.id==='NMS-SRV-1'),'Zabbix 8.0 점검 주기 정상 (10초)',40],['warn',pick(n=>n.id==='WH-FW-1'),'전원 공급 장치 2 이중화 손실',25],['ok',pick(n=>n.id==='GS-VPN-2'),'IPsec VTI Tunnel 1 복구',18],['warn',pick(n=>n.id==='L4-SW-1'),'Real server 10.30.10.12 응답 지연',9],['info',pick(n=>n.id==='HQ-CORE-1'),'설정 변경 감지 (running-config)',4]];
  for(const[sev,id,msg,min]of seed)if(id)S.alarms.unshift(normAlarm({sev,node:id,msg,t:new Date(Date.now()-min*60000).toISOString(),ack:sev==='info'}));
  addLog('설정 백업 (일일)','전체 102대');addLog('로그인','127.0.0.1')}
 await labsLoad();fillTopoSel();
 if(!location.hash)history.replaceState(null,'','#dashboard');
 switchTopo(S.cur);
 clearInterval(pollT);
 if(S.mode==='live'){connectEvents();pollT=setInterval(()=>{if(evWS?.readyState!==1)loadLive()},15000)}
 else pollT=setInterval(demoTick,4000);
 aiStatus();siteInit();
}
boot();
