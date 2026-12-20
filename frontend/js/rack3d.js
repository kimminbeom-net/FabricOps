/* FabricOps · 랙 3D 뷰어 (three.js r152, 오프라인 번들) — 실제 mm 치수로 그립니다 */
'use strict';
window.RK3D=(function(){
 const U=0.04445,RAILW=0.4826,POST=0.03,HOLE=0.4651,OPEN=0.450,BODYW=0.4445,EAR=(RAILW-BODYW)/2,SET=0.10;
 // EIA-310: 패널 482.6mm, 레일 구멍 중심 간격 465.1mm, 레일 사이 최소 450mm. 장비 본체 폭은 보통 17.5"(444.5mm) 정도이고 귀(브래킷)로 레일에 고정
 function railTex(T,n){const c=document.createElement('canvas');c.width=32;c.height=96;const g=c.getContext('2d');g.fillStyle='#3a4247';g.fillRect(0,0,32,96);g.fillStyle='#0b0e10';
  [6.35,22.225,38.1].forEach(mm=>{const yy=96-mm/44.45*96,sz=9.5/44.45*96;g.fillRect(16-sz/2*0.62,yy-sz/2,sz*0.62,sz)});const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(1,n);return t}
 let st=null;
 const hex=c=>parseInt(String(c).replace('#','').slice(0,6),16);
 function faceTex(it,face,status,px){
  const w=1024,h=Math.max(40,Math.round(w*it.h*44.45/482.6)),cv=document.createElement('canvas');cv.width=w;cv.height=h;const g=cv.getContext('2d');
  const col=RK.KCOL[it.kind]||'#607d8b';
  const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#3a4146');gr.addColorStop(.12,'#2a3135');gr.addColorStop(1,'#1b2124');g.fillStyle=it.kind==='blank'?'#1a1f22':gr;g.fillRect(0,0,w,h);
  if(it.kind==='blank'){g.strokeStyle='#2b3236';g.lineWidth=6;for(let x=-h;x<w+h;x+=22){g.beginPath();g.moveTo(x,h);g.lineTo(x+h,0);g.stroke()}return cv}
  g.fillStyle=col;g.fillRect(0,0,14,h);
  g.fillStyle='#eef2ef';g.font=`700 ${Math.min(46,h*0.34)}px system-ui,"Malgun Gothic",sans-serif`;g.textBaseline='middle';g.fillText((it.name||'').slice(0,26),34,Math.min(h/2,h*0.34+4));
  if(it.h>=2){g.fillStyle='#aab3ae';g.font=`${Math.min(30,h*0.18)}px system-ui,"Malgun Gothic",sans-serif`;g.fillText(((it.vendor?it.vendor+' ':'')+(it.model||'')).slice(0,40),34,h*0.62)}
  const ledc={up:'#3ccf7e',down:'#ff5a4e',maint:'#5aa9ff',unk:'#5c666b'}[status||'unk'];g.fillStyle=ledc;g.beginPath();g.arc(w-30,28,12,0,7);g.fill();
  if(it.face===face){
   const L=RK.portLayout(it);Object.entries(L).forEach(([pid,q])=>{const used=px&&px[it.id+'|'+pid];
    g.fillStyle=used||'#06090a';g.fillRect(q.fx*w,q.fy*h,q.fw*w,q.fh*h);g.strokeStyle='#8a949a';g.lineWidth=1.5;g.strokeRect(q.fx*w,q.fy*h,q.fw*w,q.fh*h)});
  }else if(['server','storage'].includes(it.kind)){const bays=it.h>=2?12:8,bw=(w-250)/bays;for(let i=0;i<bays;i++){g.fillStyle='#0a0d0e';g.fillRect(220+i*bw,h*0.26,bw-8,h*0.48);g.strokeStyle='#ffffff30';g.strokeRect(220+i*bw,h*0.26,bw-8,h*0.48)}}
  g.strokeStyle='#00000099';g.lineWidth=4;g.strokeRect(0,0,w,h);
  return cv;
 }
 function mount(el,rack,opt){
  dispose();
  const T=THREE,W=el.clientWidth||800,H=el.clientHeight||560;
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(2,devicePixelRatio||1));renderer.setSize(W,H);
  const light=document.documentElement.dataset.eff==='light';
  renderer.setClearColor(light?0xe9ecea:0x0b0e0f);el.appendChild(renderer.domElement);renderer.domElement.className='rk-cv';
  const scene=new T.Scene();scene.fog=new T.Fog(light?0xe9ecea:0x0b0e0f,5,14);
  const cam=new T.PerspectiveCamera(38,W/H,0.05,50);
  scene.add(new T.HemisphereLight(0xffffff,0x303a40,1.05));const dl=new T.DirectionalLight(0xffffff,1.1);dl.position.set(2,4,3);scene.add(dl);const dl2=new T.DirectionalLight(0x9db8ff,.4);dl2.position.set(-3,2,-3);scene.add(dl2);
  const D=(rack.depth||1000)/1000,RW=0.6,RH=rack.u*U+0.12,base=0.07;
  const grid=new T.GridHelper(6,24,light?0x9aa3a0:0x3a4247,light?0xc8cecb:0x1f2629);grid.position.y=0;scene.add(grid);
  const floor=new T.Mesh(new T.PlaneGeometry(6,6),new T.MeshStandardMaterial({color:light?0xdfe3e0:0x111517,roughness:.95}));floor.rotation.x=-Math.PI/2;floor.position.y=-0.002;scene.add(floor);
  const root=new T.Group();scene.add(root);
  // 프레임
  const fm=new T.MeshStandardMaterial({color:0x252b2f,metalness:.6,roughness:.45});
  [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([sx,sz])=>{const m=new T.Mesh(new T.BoxGeometry(POST,RH,POST),fm);m.position.set(sx*(RW/2-POST/2),RH/2,sz*(D/2-POST/2));root.add(m)});
  [0,RH-0.02].forEach(y=>{const m=new T.Mesh(new T.BoxGeometry(RW,0.03,D),fm);m.position.set(0,y+0.015,0);root.add(m)});
  const sideMat=new T.MeshStandardMaterial({color:0x151a1c,transparent:true,opacity:.22,side:T.DoubleSide,depthWrite:false});const sides=[];
  [-1,1].forEach(s=>{const m=new T.Mesh(new T.PlaneGeometry(D,RH),sideMat);m.rotation.y=Math.PI/2;m.position.set(s*RW/2,RH/2,0);root.add(m);sides.push(m)});
  const back=new T.Mesh(new T.PlaneGeometry(RW,RH),sideMat);back.position.set(0,RH/2,-D/2);root.add(back);sides.push(back);
  // 장착 레일 4개 (앞 · 뒤). 레일 사이 간격은 랙 깊이 - 200mm 로 가정
  const zF=D/2-SET,zR=-(D/2-SET),railH=rack.u*U,railM=new T.MeshStandardMaterial({map:railTex(T,rack.u),metalness:.5,roughness:.5}),railS=new T.MeshStandardMaterial({color:0x2c3337,metalness:.5,roughness:.5});
  const fw=(RAILW-OPEN)/2;
  [zF,zR].forEach(z=>[-1,1].forEach(sx=>{const xc=sx*(OPEN/2+fw/2);
   const f=new T.Mesh(new T.BoxGeometry(fw,railH,0.003),[railS,railS,railS,railS,railM,railM]);f.position.set(xc,base+railH/2,z);root.add(f);
   const l=new T.Mesh(new T.BoxGeometry(0.003,railH,0.045),railS);l.position.set(sx*(RAILW/2),base+railH/2,z-Math.sign(z)*0.0225);root.add(l);
   const arm=new T.Mesh(new T.BoxGeometry(RW/2-RAILW/2,0.025,0.02),fm);arm.position.set(sx*(RAILW/2+(RW/2-RAILW/2)/2),base+railH-0.02,z-Math.sign(z)*0.01);root.add(arm);
   const arm2=arm.clone();arm2.position.y=base+0.02;root.add(arm2)}));
  // 문 (왼쪽 경첩)
  const doorMat=new T.MeshStandardMaterial({color:0x1a2023,metalness:.4,roughness:.5,transparent:true,opacity:.5,side:T.DoubleSide,depthWrite:false});
  const mkDoor=z=>{const pv=new T.Group();pv.position.set(-RW/2,0,z);const m=new T.Mesh(new T.BoxGeometry(RW,RH,0.02),doorMat);m.position.set(RW/2,RH/2,0);pv.add(m);
   const lg=new T.Group();for(let i=0;i<22;i++){const l=new T.Mesh(new T.BoxGeometry(RW*0.8,0.004,0.004),new T.MeshBasicMaterial({color:0x56626a}));l.position.set(RW/2,0.1+i*(RH-0.2)/22,0.012);lg.add(l)}pv.add(lg);root.add(pv);return pv};
  const doorF=mkDoor(D/2+0.01),doorR=mkDoor(-D/2-0.01);
  // 장비
  const items=[],px=rkPortsUsed(rack),pick=[];
  const front=zF+0.0025;
  RK.rackH(rack).forEach(it=>{
   // 앞 레일 장착: 귀가 앞 레일에, 본체는 뒤로. 뒤 레일 장착(side=rear): 귀가 뒤 레일에, 본체는 앞으로
   const h=it.h*U-0.003,dep=Math.max(0.05,Math.min((it.depth||500)/1000,D-0.04)),y=base+(it.u-1)*U+it.h*U/2,rearM=it.side==='rear';
   const zFace=rearM?zR-0.0025:zF+0.0025,zc=rearM?zFace+dep/2:zFace-dep/2,zFr=rearM?zFace+dep:zFace,zBk=rearM?zFace:zFace-dep;
   const mk=(face,status)=>{const t=new T.CanvasTexture(faceTex(it,face,status,px));t.anisotropy=4;t.colorSpace=T.SRGBColorSpace||undefined;return new T.MeshStandardMaterial({map:t,metalness:.35,roughness:.55})};
   const body=new T.MeshStandardMaterial({color:hex(RK.KCOL[it.kind]||'#607d8b'),metalness:.5,roughness:.6});
   const sMat=rkSt(it);
   const mats=[body,body,body,body,mk('front',sMat),mk('rear',sMat)];
   const mesh=new T.Mesh(new T.BoxGeometry(BODYW,h,dep),mats);mesh.position.set(0,y,zc);mesh.userData={id:it.id,zFr,zBk};root.add(mesh);pick.push(mesh);
   // 귀(브래킷): 레일 앞면에 붙는 판
   const earM=new T.MeshStandardMaterial({color:hex(RK.KCOL[it.kind]||'#607d8b'),metalness:.55,roughness:.5});
   [-1,1].forEach(sx=>{const e=new T.Mesh(new T.BoxGeometry(EAR,h,0.0025),earM);e.position.set(sx*(BODYW/2+EAR/2),y,rearM?zR-0.00125:zF+0.00125);e.userData={id:it.id};root.add(e);pick.push(e)});
   // 깊은 장비(서버 · 스토리지 등)는 슬라이드 레일로 앞 · 뒤 레일에 모두 걸림
   if(dep>=(zF-zR)*0.6){const sm=new T.MeshStandardMaterial({color:0x8c969b,metalness:.7,roughness:.35});[-1,1].forEach(sx=>{const sl=new T.Mesh(new T.BoxGeometry(0.004,Math.min(0.02,h*0.4),zF-zR),sm);sl.position.set(sx*(OPEN/2-0.002),y,(zF+zR)/2);root.add(sl)})}
   const edge=new T.LineSegments(new T.EdgesGeometry(mesh.geometry),new T.LineBasicMaterial({color:0xffe600}));edge.visible=false;mesh.add(edge);
   const led=new T.Mesh(new T.SphereGeometry(0.006,10,10),new T.MeshBasicMaterial({color:0x5c666b}));led.position.set(BODYW/2-0.015,y+h/2-0.01,zFr+0.003);root.add(led);
   items.push({it,mesh,edge,led,mats,body,status:sMat});
  });
  // 케이블
  const cg=new T.Group();root.add(cg);const idx=Object.fromEntries(items.map(x=>[x.it.id,x]));
  // 포트 실제 위치 (앞판 그림과 같은 배치). 뒷면은 뒤에서 볼 때 왼쪽이 +x
  const portPos=(x,pid)=>{const q=RK.portLayout(x.it)[pid];if(!q)return null;const f=x.it.face==='rear'?-1:1,yy=x.mesh.position.y,hh=x.it.h*U-0.003,u=q.fx+q.fw/2;
   return {p:new T.Vector3(f>0?-BODYW/2+u*BODYW:BODYW/2-u*BODYW,yy+hh/2-(q.fy+q.fh/2)*hh,f>0?x.mesh.userData.zFr+0.004:x.mesh.userData.zBk-0.004),f}};
  const mgrs=items.filter(x=>x.it.kind==='mgr');
  // 꺾이는 곳을 둥글게 (굽힘 반경) 이은 경로
  const rounded=pts=>{const P=pts.filter((p,k)=>k===0||p.distanceTo(pts[k-1])>1e-4),cp=new T.CurvePath();if(P.length<2)return null;let cur=P[0].clone();
   for(let k=1;k<P.length-1;k++){const a=P[k-1],b=P[k],c=P[k+1],r=Math.min(0.03,a.distanceTo(b)/2,b.distanceTo(c)/2),p1=b.clone().add(a.clone().sub(b).setLength(r)),p2=b.clone().add(c.clone().sub(b).setLength(r));
    if(cur.distanceTo(p1)>1e-4)cp.add(new T.LineCurve3(cur,p1));cp.add(new T.QuadraticBezierCurve3(p1,b.clone(),p2));cur=p2}
   const last=P[P.length-1];if(cur.distanceTo(last)>1e-4)cp.add(new T.LineCurve3(cur,last));return cp};
  rack.cables.forEach((c,n)=>{const a=idx[c.a.i],b=idx[c.b.i];if(!a||!b||c.b.r)return;const A=portPos(a,c.a.p),B=portPos(b,c.b.p);if(!A||!B)return;
   const mat=new T.MeshStandardMaterial({color:hex(c.color||'#2f9bd6'),roughness:.6});let path;
   const out=(P,d)=>P.p.clone().add(new T.Vector3(0,0,P.f*d));
   if(A.f===B.f&&Math.abs(A.p.z-B.p.z)<0.03&&RK.adjacent(rack,a.it,b.it)&&Math.abs(A.p.y-B.p.y)<=U*2.2&&Math.abs(A.p.x-B.p.x)<0.2){
    // 가까운 포트끼리: 짧은 점퍼. 앞으로 빼서 작게 휘어 꽂음
    const zz=Math.max(A.p.z*A.f,B.p.z*B.f)*A.f+A.f*0.055,mid=new T.Vector3((A.p.x+B.p.x)/2+0.02,(A.p.y+B.p.y)/2,zz);
    path=new T.CatmullRomCurve3([A.p,out(A,0.025),mid,out(B,0.025),B.p],false,'centripetal')}
   else{
    // 포트 → 앞으로 빼고 → 가까운 수평 정리대(없으면 장비 아래 틈) → 옆 세로 통로 → 높이 맞춤 → 앞 · 뒤 이동 → 상대 장비
    const side=(A.p.x+B.p.x)>=0?1:-1,lx=side*(OPEN/2+0.03+(n%4)*0.006);
    const tray=(x,P)=>{const m=mgrs.filter(q=>Math.abs(q.it.u-x.it.u)<=3&&(q.it.side==='rear')===(P.f<0)).sort((p,q)=>Math.abs(p.it.u-x.it.u)-Math.abs(q.it.u-x.it.u))[0];
     return m?m.mesh.position.y:x.mesh.position.y-(x.it.h*U)/2-0.002};
    const lz=P=>P.p.z+P.f*0.045,ya=tray(a,A),yb=tray(b,B);
    path=(A.f===B.f&&Math.abs(ya-yb)<0.002&&Math.abs(lz(A)-lz(B))<0.03)?rounded([A.p,out(A,0.02),new T.Vector3(A.p.x,ya,lz(A)),new T.Vector3(B.p.x,yb,lz(A)),out(B,0.02),B.p]):rounded([A.p,out(A,0.02),new T.Vector3(A.p.x,ya,lz(A)),new T.Vector3(lx,ya,lz(A)),new T.Vector3(lx,yb,lz(A)),new T.Vector3(lx,yb,lz(B)),new T.Vector3(B.p.x,yb,lz(B)),out(B,0.02),B.p])}
   if(path)cg.add(new T.Mesh(new T.TubeGeometry(path,120,0.0035,6,false),mat))});
  // 카메라
  const occTop=Math.max(0.5,...RK.rackH(rack).map(i=>base+RK.topU(i)*U))+0.25,FOC=Math.min(RH,occTop);
  const target=new T.Vector3(0,FOC*0.5,0);let sph={r:Math.max(2.4,FOC*2.5+0.5),th:0.7,ph:1.3};
  const setCam=()=>{cam.position.set(target.x+sph.r*Math.sin(sph.ph)*Math.sin(sph.th),target.y+sph.r*Math.cos(sph.ph),target.z+sph.r*Math.sin(sph.ph)*Math.cos(sph.th));cam.lookAt(target);st.dirty=true};
  st={renderer,scene,cam,root,items,doorF,doorR,sides,cg,pick,el,opt,sph,target,setCam,dirty:true,raf:0,tw:null,doors:{f:true,r:true},xray:false,sel:opt.sel,RH,D,FOC};
  st.sph=sph;
  const dom=renderer.domElement;let drag=null;dom.tabIndex=0;
  const YMAX=base+rack.u*U-U/2,setY=y=>{target.y=Math.max(0,Math.min(YMAX,y));setCam();syncBar()};
  // 오른쪽 높이 막대: 위로 올리면 랙 위쪽을 봄
  const bar=document.createElement('div');bar.className='rk3-h';bar.innerHTML=`<button type="button" data-h="up" title="위로 (↑ · PageUp)" aria-label="위로">▲</button><input type="range" min="0" max="${Math.round(YMAX*1000)}" step="5" aria-label="보는 높이"><button type="button" data-h="dn" title="아래로 (↓ · PageDown)" aria-label="아래로">▼</button><span class="rk3-u"></span>`;
  el.appendChild(bar);const rng=bar.querySelector('input'),ulab=bar.querySelector('.rk3-u');
  const syncBar=()=>{rng.value=Math.round(target.y*1000);const u=Math.max(1,Math.min(rack.u,Math.round((target.y-base)/U)+1));ulab.textContent=u+'U'};
  rng.oninput=()=>setY(+rng.value/1000);
  syncBar();
  bar.querySelectorAll('[data-h]').forEach(b=>b.onclick=()=>setY(target.y+(b.dataset.h==='up'?1:-1)*U*4));
  bar.onwheel=e=>{e.preventDefault();setY(target.y-(e.deltaY||e.deltaX)*0.0015)};
  el.onkeydown=e=>{if(e.target.tagName==='INPUT')return;const st_=U*(e.key.startsWith('Page')?10:2);
   if(e.key==='ArrowUp'||e.key==='PageUp'){e.preventDefault();setY(target.y+st_)}else if(e.key==='ArrowDown'||e.key==='PageDown'){e.preventDefault();setY(target.y-st_)}
   else if(e.key==='Home'){e.preventDefault();setY(YMAX)}else if(e.key==='End'){e.preventDefault();setY(0)}};
  dom.onpointerdown=e=>{dom.focus({preventScroll:true});dom.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,btn:e.button,sh:e.shiftKey,moved:false}};
  dom.onpointermove=e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>3)drag.moved=true;drag.x=e.clientX;drag.y=e.clientY;
   if(drag.btn===2||drag.sh){const k=sph.r*0.0016;const r=new T.Vector3().setFromMatrixColumn(cam.matrix,0);target.addScaledVector(r,-dx*k);target.y+=dy*k;target.y=Math.max(0,Math.min(YMAX,target.y));syncBar()}
   else{sph.th-=dx*0.007;sph.ph=Math.max(0.15,Math.min(Math.PI-0.15,sph.ph-dy*0.007))}setCam()};
  dom.onpointerup=e=>{if(drag&&!drag.moved&&drag.btn===0){const rc=dom.getBoundingClientRect(),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((e.clientX-rc.left)/rc.width*2-1,-(e.clientY-rc.top)/rc.height*2+1),cam);
    const hit=ray.intersectObjects(pick,false)[0];const id=hit?hit.object.userData.id:null;sel(id);opt.onPick&&opt.onPick(id)}drag=null};
  dom.oncontextmenu=e=>e.preventDefault();
  const ndc=e=>{const rc=dom.getBoundingClientRect();return new T.Vector2((e.clientX-rc.left)/rc.width*2-1,-(e.clientY-rc.top)/rc.height*2+1)};
  dom.onwheel=e=>{e.preventDefault();
   const pad=e.deltaMode===0&&!e.ctrlKey&&(Math.abs(e.deltaX)>0||(Math.abs(e.deltaY)<40&&!Number.isInteger(e.deltaY))); // 트랙패드 두 손가락 스크롤
   if(e.shiftKey||pad){setY(target.y-(e.shiftKey?(e.deltaY||e.deltaX):e.deltaY)*sph.r*0.0012);if(pad&&Math.abs(e.deltaX)>Math.abs(e.deltaY)){sph.th+=e.deltaX*0.003;setCam()}return}
   const f=Math.exp(Math.max(-1,Math.min(1,e.deltaY*(e.ctrlKey?0.01:0.0018)))),nr=Math.max(0.5,Math.min(9,sph.r*f));
   // 마우스가 가리키는 곳으로 다가감: 보는 점을 그쪽으로 옮김
   const ray=new T.Raycaster();ray.setFromCamera(ndc(e),cam);const dir=new T.Vector3();cam.getWorldDirection(dir);
   const plane=new T.Plane().setFromNormalAndCoplanarPoint(dir,target),hit=new T.Vector3();
   if(ray.ray.intersectPlane(plane,hit)){const k=1-nr/sph.r;target.addScaledVector(hit.sub(target),k);target.y=Math.max(0,Math.min(YMAX,target.y));target.x=Math.max(-0.28,Math.min(0.28,target.x));target.z=Math.max(-D/2,Math.min(D/2,target.z))}
   sph.r=nr;setCam();syncBar()};
  // 장비를 두 번 누르면 그 장비로 다가감
  dom.ondblclick=e=>{const ray=new T.Raycaster();ray.setFromCamera(ndc(e),cam);const hit=ray.intersectObjects(pick,false)[0];if(!hit)return;
   const m=hit.object,p=new T.Vector3();m.getWorldPosition(p);st.tw={t0:performance.now(),d:450,a:{...sph},b:{r:Math.min(sph.r,0.9),th:sph.th,ph:sph.ph},ay:target.y,by:p.y,ax:target.x,bx:0,az:target.z,bz:p.z>0?D/2-0.2:-(D/2-0.2)}};
  const ro=new ResizeObserver(()=>{const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;renderer.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix();st.dirty=true});ro.observe(el);st.ro=ro;
  const loop=()=>{st.raf=requestAnimationFrame(loop);if(st.tw){const t=st.tw,k=Math.min(1,(performance.now()-t.t0)/t.d),e=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;sph.th=t.a.th+(t.b.th-t.a.th)*e;sph.ph=t.a.ph+(t.b.ph-t.a.ph)*e;sph.r=t.a.r+(t.b.r-t.a.r)*e;target.y=t.ay+(t.by-t.ay)*e;if(t.ax!=null){target.x=t.ax+(t.bx-t.ax)*e;target.z=t.az+(t.bz-t.az)*e}setCam();syncBar();if(k>=1)st.tw=null}
   // 문 애니메이션
   [['f',doorF],['r',doorR]].forEach(([k,d])=>{const goal=st.doors[k]?-Math.PI*0.62*(k==='f'?1:-1):0;if(Math.abs(d.rotation.y-goal)>0.003){d.rotation.y+=(goal-d.rotation.y)*0.14;st.dirty=true}});
   if(st.dirty){renderer.render(scene,cam);st.dirty=false}};
  setCam();loop();sel(opt.sel);
  return st;
 }
 function sel(id){if(!st)return;st.sel=id;st.items.forEach(x=>{x.edge.visible=x.it.id===id});st.dirty=true}
 function set(o){
  if(!st)return;
  if('doors' in o){st.doors.f=st.doors.r=!o.doors}
  if('xray' in o){st.xray=o.xray;st.items.forEach(x=>{x.mats.forEach(m=>{m.transparent=o.xray;m.opacity=o.xray?.42:1;m.depthWrite=!o.xray;m.needsUpdate=true})});st.sides.forEach(s=>s.visible=!o.xray)}
  if('cables' in o)st.cg.visible=o.cables;
  if('status' in o)st.items.forEach(x=>{const s=rkSt(x.it)||'unk';x.led.visible=o.status;x.led.material.color.set({up:0x3ccf7e,down:0xff5a4e,maint:0x5aa9ff,unk:0x5c666b}[s]);
   [x.mats[4],x.mats[5]].forEach(m=>{m.emissive=new THREE.Color(o.status&&s==='down'?0x7a1810:0x000000)})});
  st.dirty=true;
 }
 function cam(k){
  if(!st)return;const P={iso:{th:.65,ph:1.25},front:{th:0,ph:Math.PI/2},rear:{th:Math.PI,ph:Math.PI/2},side:{th:Math.PI/2,ph:Math.PI/2},top:{th:0,ph:0.18}}[k];if(!P)return;
  const a={r:st.sph.r,th:st.sph.th,ph:st.sph.ph},nr=k==='top'?Math.max(2.6,st.RH*1.4):Math.max(2.4,st.FOC*2.5+0.5);
  let th=P.th;const d=th-a.th;th=a.th+Math.atan2(Math.sin(d),Math.cos(d)); // 가까운 쪽으로 회전
  st.tw={t0:performance.now(),d:520,a,b:{r:nr,th,ph:P.ph},ay:st.target.y,by:k==='top'?st.RH*0.5:st.FOC*0.5,ax:st.target.x,bx:0,az:st.target.z,bz:0};
  
 }
 function dispose(){
  if(!st)return;cancelAnimationFrame(st.raf);st.ro&&st.ro.disconnect();
  st.scene.traverse(o=>{if(o.geometry)o.geometry.dispose();const m=o.material;if(m)(Array.isArray(m)?m:[m]).forEach(x=>{x.map&&x.map.dispose();x.dispose&&x.dispose()})});
  st.renderer.dispose();st.renderer.domElement.remove();st.el&&st.el.querySelectorAll('.rk3-h').forEach(x=>x.remove());st=null;
 }
 return {mount,set,cam,dispose,sel,get state(){return st}};
})();
