/* 메뉴 말풍선 + 메뉴 너비 조절 (v16.4b)
   - 아이콘만 보이거나 이름이 잘릴 때, 마우스를 올리면 메뉴 이름을 보여 줍니다 (한국어/영어 화면을 따라감).
   - 메뉴와 본문 사이 경계를 끌어서 너비를 바꿉니다. 두 번 클릭하면 기본 너비로 돌아갑니다. */
'use strict';
window.NAVTIP_VER='16.4b';
(()=>{
 const KEY='fabricops.sideW',MIN=64,MAX=360,MINI=150;
 const get=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
 const set=(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}};
 const isMobile=()=>innerWidth<=760;
 const nav=()=>document.querySelector('nav.side');

 /* ---------- 말풍선 ---------- */
 let tip=null,cur=null;
 const mk=()=>{if(tip)return tip;tip=document.createElement('div');tip.id='navTip';tip.setAttribute('role','tooltip');document.body.appendChild(tip);return tip};
 const label=a=>{const l=a.querySelector('.lb');let t=(l?l.textContent:a.getAttribute('title')||'').trim();const nb=a.querySelector('.nb');if(nb&&!nb.hidden&&nb.textContent.trim())t+=` (${nb.textContent.trim()})`;return t};
 const needTip=a=>{const l=a.querySelector('.lb');if(!l)return true;if(getComputedStyle(l).display==='none'||l.offsetWidth===0)return true;return l.scrollWidth>l.clientWidth+1};
 function show(a){
  const t=label(a);if(!t)return;
  a.setAttribute('aria-label',t);
  if(!needTip(a)){hide();return}
  const el=mk();el.textContent=t;el.classList.add('on');cur=a;
  const r=a.getBoundingClientRect(),w=el.offsetWidth,h=el.offsetHeight;
  if(isMobile()){el.style.left=Math.max(6,Math.min(innerWidth-w-6,r.left+r.width/2-w/2))+'px';el.style.top=Math.max(6,r.top-h-8)+'px'}
  else{el.style.left=(r.right+10)+'px';el.style.top=Math.max(6,Math.min(innerHeight-h-6,r.top+r.height/2-h/2))+'px'}
 }
 function hide(){if(tip)tip.classList.remove('on');cur=null}
 const find=e=>e.target&&e.target.closest?e.target.closest('nav.side a, nav.side .side-foot button, nav.side .side-foot .pill'):null;
 document.addEventListener('pointerover',e=>{const a=find(e);if(a){if(a!==cur)show(a)}else if(cur&&!e.target.closest?.('nav.side'))hide()});
 document.addEventListener('pointerout',e=>{const a=find(e);if(a&&!(e.relatedTarget&&a.contains(e.relatedTarget)))hide()});
 document.addEventListener('focusin',e=>{const a=find(e);if(a)show(a)});
 document.addEventListener('focusout',e=>{if(find(e))hide()});
 document.addEventListener('click',e=>{if(find(e))hide()});
 document.addEventListener('scroll',hide,true);
 addEventListener('keydown',e=>{if(e.key==='Escape')hide()});

 /* ---------- 너비 조절 ---------- */
 let rz=null;
 function apply(w){
  const b=document.body,h=document.documentElement;
  if(w==null){h.style.removeProperty('--sideW');b.classList.remove('navmini','navfull')}
  else{w=Math.round(Math.max(MIN,Math.min(MAX,w)));h.style.setProperty('--sideW',w+'px');b.classList.toggle('navmini',w<MINI);b.classList.toggle('navfull',w>=MINI)}
  place();
 }
 function place(){
  if(!rz)return;const n=nav();
  if(!n||isMobile()||document.body.classList.contains('wall')){rz.hidden=true;return}
  rz.hidden=false;const r=n.getBoundingClientRect();rz.style.left=(r.right-5)+'px';
  rz.setAttribute('aria-valuenow',Math.round(r.width));
 }
 function init(){
  if(!nav()||document.getElementById('sideRz'))return;
  rz=document.createElement('div');rz.id='sideRz';rz.tabIndex=0;
  rz.setAttribute('role','separator');rz.setAttribute('aria-orientation','vertical');
  rz.setAttribute('aria-valuemin',MIN);rz.setAttribute('aria-valuemax',MAX);
  const en=(()=>{try{return localStorage.getItem('fabricops.lang')==='en'}catch(e){return false}})();
  const ttl=en?'Drag to resize the menu · double-click to reset':'끌어서 메뉴 너비 조절 · 두 번 클릭하면 기본값';
  rz.title=ttl;rz.setAttribute('aria-label',ttl);
  document.body.appendChild(rz);
  const saved=parseInt(get(KEY),10);apply(Number.isFinite(saved)?saved:null);
  let drag=false,x0=0;
  rz.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag=true;x0=nav().getBoundingClientRect().left;rz.setPointerCapture(e.pointerId);document.body.classList.add('rzing');hide();e.preventDefault()});
  rz.addEventListener('pointermove',e=>{if(!drag)return;apply(e.clientX-x0)});
  const end=e=>{if(!drag)return;drag=false;document.body.classList.remove('rzing');set(KEY,String(Math.round(nav().getBoundingClientRect().width)));dispatchEvent(new Event('resize'))};
  rz.addEventListener('pointerup',end);rz.addEventListener('pointercancel',end);
  rz.addEventListener('dblclick',()=>{set(KEY,null);apply(null);dispatchEvent(new Event('resize'))});
  rz.addEventListener('keydown',e=>{const d=e.key==='ArrowLeft'?-16:e.key==='ArrowRight'?16:0;if(!d)return;e.preventDefault();apply(nav().getBoundingClientRect().width+d);set(KEY,String(Math.round(nav().getBoundingClientRect().width)));dispatchEvent(new Event('resize'))});
  addEventListener('resize',()=>{hide();requestAnimationFrame(place)});
  new MutationObserver(place).observe(document.body,{attributes:true,attributeFilter:['class']});
 }
 if(document.readyState==='loading')addEventListener('DOMContentLoaded',init);else init();
})();
