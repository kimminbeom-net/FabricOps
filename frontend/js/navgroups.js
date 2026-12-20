/* 메뉴 묶음 접기 · 펴기
   - 묶음 이름을 누르면 접히고, 상태는 이 브라우저에 저장됩니다.
   - 다른 화면으로 가면 그 화면이 든 묶음을 펼칩니다. 접힌 묶음에 지금 화면이 있으면 점으로 표시합니다.
   - 접힌 묶음 안에 알림 숫자가 있으면 묶음 이름 옆에 점으로 보여 줍니다.
   - 아이콘만 보이는 좁은 메뉴와 휴대폰 하단 메뉴에서는 접지 않습니다. */
'use strict';
(()=>{
 const KEY='fabricops.navShut',DEF=['ana','work','sys'];
 const load=()=>{try{const v=JSON.parse(localStorage.getItem(KEY));return Array.isArray(v)?v:DEF}catch(e){return DEF}};
 const save=a=>{try{localStorage.setItem(KEY,JSON.stringify(a))}catch(e){}};
 let shut=new Set(load());
 const groups=()=>[...document.querySelectorAll('nav.side .ngrp')];
 const curV=()=>(location.hash||'#dashboard').slice(1).split('/')[0];
 function paint(){
  const cur=curV();
  groups().forEach(g=>{
   const has=!!g.querySelector(`a[data-v="${cur}"]`),off=shut.has(g.dataset.g);
   g.classList.toggle('shut',off);g.classList.toggle('cur',has);
   const b=g.querySelector('.ng');b.setAttribute('aria-expanded',String(!off));b.title=off?'펼치기':'접기';
   const dot=g.querySelector('.ngd');dot.hidden=!(off&&(has||[...g.querySelectorAll('.nb')].some(n=>!n.hidden&&n.textContent.trim()&&n.textContent.trim()!=='0')));
  });
 }
 // 다른 화면으로 가면 그 화면이 든 묶음을 펼침
 function openCur(){const a=document.querySelector(`nav.side a[data-v="${curV()}"]`),g=a&&a.closest('.ngrp');if(g&&shut.delete(g.dataset.g))save([...shut]);paint()}
 document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('nav.side .ng');if(!b)return;
  const k=b.closest('.ngrp').dataset.g;shut.has(k)?shut.delete(k):shut.add(k);save([...shut]);paint()});
 addEventListener('hashchange',openCur);
 const start=()=>{openCur();const n=document.getElementById('navAl');if(n)new MutationObserver(paint).observe(n,{attributes:true,childList:true,characterData:true,subtree:true})};
 document.readyState==='loading'?document.addEventListener('DOMContentLoaded',start):start();
})();
