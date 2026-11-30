//@ buildings/sucata_ext.js - the Junkyard outside (BUILD.sucata in buildings/exteriors.js calls sucataExt): TORQUEBLUEPRINT SALVAGE.
//@ A corrugated fence round the lot (ribs, rust patches) with the gate on the door (lot x 9): two posts and an arch with the lit
//@ "TORQUEBLUEPRINT SALVAGE" sign on both faces, chain-link leaves swung open. Inside: the weighbridge on the lane with its display,
//@ the weighbridge office (portacabin), the crusher on the city's scrap slot (lot x 9, z 14; its press plate is userData.press, moved
//@ by view3d/details.js while a city car is crushed), stacks of wrecks along the left fence and the back, a material-handler crane
//@ with a wreck in its grab (it swings slowly via CON_ANIM), the used-parts lean-to (PARTS OUT · → AUTO PARTS) with racks and wheels,
//@ skips for steel / aluminium, oil drums, tyre piles, lamp posts. The crushed-car pile (buildings/junk_pile.js) keeps its place.
//@ Statics are merged (vertex colours + one small atlas canvas, lit at night via signMats); no brand logos. Locked: the blueprint
//@ ghost uses the box edges (userData.bp) and hides the wreck in the grab (userData.bpHide). Seeded: no Math.random.
//@ inside make3D(T,X): uses T (three), X (remake extras), scene, mat, box(), U(), LOT, cam, hctx.... Ordered partial: see src/manifest.txt; //@ lines are dropped by tools/build.py
 const SJX={vc:null,swing:null};
 // atlas: 1024 x 512 canvas; regions handed to OFG (square 2048 atlas) as x * 2, y * 4
 const SJR4=(x0,y0,w,h)=>[x0*2,y0*4,w*2,h*4];
 const SJR={gate:SJR4(0,0,1024,110),off:SJR4(0,118,512,80),parts:SJR4(512,118,512,80),wb:SJR4(0,206,512,80),steel:SJR4(512,206,256,60),alu:SJR4(768,206,256,60),buy:SJR4(0,294,512,150),disp:SJR4(512,294,256,80)};
 function sjPaint(){const c=document.createElement('canvas');c.width=1024;c.height=512;const x=c.getContext('2d'),FN="'Barlow Condensed','Arial Narrow',sans-serif",MONO="'JetBrains Mono',monospace";
  x.textAlign='center';x.textBaseline='middle';x.fillStyle='#22252b';x.fillRect(0,0,1024,512);
  const P=(x0,y0,w,h,f)=>{x.save();x.translate(x0,y0);x.beginPath();x.rect(0,0,w,h);x.clip();f(w,h);x.restore()};
  const T_=(t,cx,cy,mw,sz,col,w,fam)=>{let s=sz;x.font=`${w||800} ${s}px ${fam||FN}`;while(x.measureText(t).width>mw&&s>10){s--;x.font=`${w||800} ${s}px ${fam||FN}`}x.fillStyle=col;x.fillText(t,cx,cy)};
  P(0,0,1024,110,(W,H)=>{x.fillStyle='#16181c';x.fillRect(0,0,W,H);x.fillStyle='#a08a66';x.fillRect(0,0,W,8);x.fillRect(0,H-8,W,8);T_('TORQUEBLUEPRINT SALVAGE',W/2,H/2+2,W-150,76,'#ffffff');
   x.strokeStyle='#ffd34d';x.lineWidth=5;for(const s of[-1,1]){x.beginPath();x.moveTo(W/2+s*(W/2-24),H*.35);x.lineTo(W/2+s*(W/2-62),H*.35);x.moveTo(W/2+s*(W/2-24),H*.65);x.lineTo(W/2+s*(W/2-76),H*.65);x.stroke()}});
  P(0,118,512,80,(W,H)=>{x.fillStyle='#16181c';x.fillRect(0,0,W,H);T_('WEIGHBRIDGE OFFICE',W/2,H/2,W-30,52,'#ffd34d')});
  P(512,118,512,80,(W,H)=>{x.fillStyle='#16181c';x.fillRect(0,0,W,H);T_('PARTS OUT · → AUTO PARTS',W/2,H/2,W-30,48,'#ffb36b')});
  P(0,206,512,80,(W,H)=>{x.fillStyle='#ffd34d';x.fillRect(0,0,W,H);T_('WEIGHBRIDGE · DRIVE ON SLOWLY',W/2,H/2,W-30,44,'#16181c')});
  P(512,206,256,60,(W,H)=>{x.fillStyle='#2f6fd9';x.fillRect(0,0,W,H);T_('STEEL',W/2,H/2,W-20,44,'#ffffff')});
  P(768,206,256,60,(W,H)=>{x.fillStyle='#2e8b57';x.fillRect(0,0,W,H);T_('ALUMINIUM',W/2,H/2,W-20,40,'#ffffff')});
  P(0,294,512,150,(W,H)=>{x.fillStyle='#ffffff';x.fillRect(0,0,W,H);x.strokeStyle='#c8231c';x.lineWidth=8;x.strokeRect(4,4,W-8,H-8);T_('WE BUY SCRAP CARS',W/2,48,W-40,52,'#c8231c');T_('Paid by the tonne · in TC',W/2,98,W-40,30,'#16181c',700);T_('Tow-ins welcome · 24H TOWING',W/2,128,W-40,22,'#4a4f57',700)});
  P(512,294,256,80,(W,H)=>{x.fillStyle='#050807';x.fillRect(0,0,W,H);T_('0 kg',W/2,30,W-20,38,'#ff3b30',800,MONO);T_('0 lb · READY',W/2,62,W-20,20,'#ffb36b',800,MONO)});
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t}
 function sucataExt(L){const g=new T.Group(),{bx,cyl}=OFG,V=[],Q=[],LM=[],BP=[],X0=L.x0,Z0=L.z0,Y=Y0;
  const b=(Ls,w,h,d,c,lx,ly,lz,ry,rx,rz)=>bx(Ls,w,h,d,c,X0+lx,Y+ly,Z0+lz,ry,rx,rz);
  const c3=(Ls,rt,rb,h,n,c,lx,ly,lz,rx,ry,rz)=>cyl(Ls,rt,rb,h,n,c,X0+lx,Y+ly,Z0+lz,rx,ry,rz);
  const q=(k,w,h,lx,ly,lz,ry,rx)=>Q.push({g:new T.PlaneGeometry(w,h),c:0xffffff,r:SJR[k],m:OFG.xf(X0+lx,Y+ly,Z0+lz,rx||0,ry||0,0)});
  const r=SHOPS.rng(SHOPS.h32('junkyard-ext')),s=B.sucata.slots[0],sx=U(s.ux)-X0,sz=U(s.uy)-Z0,DX=U(B.sucata.door.ux)-X0,W_=L.w,D_=L.d;
  const FEN=0x7b828a,RIB=0x6f767e,RUST=0x8a5a3a,DARK=0x22252b,YEL=0xf2c12e,CONC=0x9a9d9f,STEEL=0x9aa4b0,ORANGE=0xff7a1a;
  // ---- ground: packed dirt, gravel lane from the gate to the crusher, concrete pads (crusher, office, parts lean-to) ----
  b(V,W_-.4,.04,D_-.4,0x7a6a52,W_/2,0,D_/2);for(let k=0;k<16;k++)b(V,1+r()*3,.045,.8+r()*2,[0x6e5f49,0x857356][k%2],1.5+r()*(W_-3),0,1.5+r()*(D_-3),r()*3);
  b(V,4.4,.05,sz+1,0x5e5a53,DX,0,(sz+1)/2);b(V,7.2,.06,8.6,CONC,sx,0,sz);b(V,6.2,.06,4.2,CONC,3.6,0,3.6);b(V,11.4,.06,5.4,CONC,27.6,0,3.4);
  // ---- the fence (front with the gate gap, both sides, the back) ----
  const FH=2.6,fence=(x0,x1,z,ry)=>{const Lf=x1-x0,P=[];bx(P,Lf,FH,.1,FEN,0,0,0);for(let x=-Lf/2+.2;x<Lf/2;x+=.45)bx(P,.07,FH,.16,RIB,x,0,0);
    for(let k=0;k<Math.floor(Lf/4);k++)if(r()<.6)bx(P,.8+r()*1.8,.5+r()*1.2,.18,r()<.5?RUST:0x9a6a44,-Lf/2+r()*Lf,r()*1.6,0);
    for(let x=-Lf/2;x<=Lf/2+.01;x+=2.8)bx(P,.14,FH+.2,.2,0x50565e,x,0,0);const px=ry?z:(x0+x1)/2,pz=ry?(x0+x1)/2:z;OFG.place(P,X0+px,Z0+pz,ry);for(const p of P)p.m.premultiply(new T.Matrix4().makeTranslation(0,Y,0));V.push(...P);BP.push({g:OFG.UB,box:1,m:OFG.xf(X0+px,Y+FH/2,Z0+pz,0,ry||0,0,Lf,FH,.1)})};
  fence(.3,DX-2.9,.3);fence(DX+2.9,W_-.3,.3);fence(.3,D_-.3,.3,Math.PI/2);fence(.3,D_-.3,W_-.3,Math.PI/2);fence(.3,W_-.3,D_-.3);
  // ---- the gate: posts, arch beam, the sign (both faces), chain-link leaves swung open ----
  for(const s2 of[-1,1]){b(V,.45,5.6,.45,DARK,DX+s2*2.9,0,.3);b(V,.6,.25,.6,YEL,DX+s2*2.9,5.6,.3);
   const lp=[];bx(lp,2.6,2.2,.06,0x9aa3ae,s2*1.3,0,0);bx(lp,2.6,.08,.1,0x5a6068,s2*1.3,2.2,0);bx(lp,2.6,.08,.1,0x5a6068,s2*1.3,0,0);bx(lp,.08,2.2,.1,0x5a6068,s2*2.6,0,0);
   OFG.place(lp,X0+DX+s2*2.9,Z0+.3,s2*-1.25);for(const p of lp)p.m.premultiply(new T.Matrix4().makeTranslation(0,Y+.05,0));V.push(...lp)}
  b(V,6.4,1.15,.3,DARK,DX,4.35,.3);q('gate',6.1,.66,DX,4.92,.13,Math.PI);q('gate',6.1,.66,DX,4.92,.47,0);b(LM,6.2,.06,.2,0xffffff,DX,4.3,.1);
  b(BP,6.4,5.6,.45,DARK,DX,0,.3);
  // ---- the weighbridge on the lane, its display post, the office (portacabin) ----
  const WZ=4.6;b(V,4,.14,6.2,0x6d737b,DX,0,WZ);for(let k=0;k<8;k++)b(V,3.8,.01,.05,0x5a6068,DX,.14,WZ-2.8+k*.8);for(const s2 of[-1,1])for(let k=0;k<6;k++)b(V,.16,.015,1.03,k%2?DARK:0xffd34d,DX+s2*1.94,.14,WZ-2.6+k*1.04);
  b(V,.14,2.6,.14,DARK,DX-2.8,0,WZ-1.4);b(V,1.3,.5,.12,DARK,DX-2.8,2.5,WZ-1.4);q('disp',1.2,.42,DX-2.8,2.75,WZ-1.47,Math.PI);q('wb',2.2,.34,DX,.17,WZ-3.3,Math.PI,-Math.PI/2);
  {const ox=3.6,oz=3.8,ow=5,od=2.6,oh=2.6;b(V,ow,oh,od,0x3d5a73,ox,.06,oz);for(let x=-ow/2+.25;x<ow/2;x+=.5)b(V,.06,oh,.04,0x35506a,ox+x,.06,oz-od/2-.02);b(V,ow+.2,.18,od+.2,0xd8dde3,ox,oh+.06,oz);
   b(V,1.6,.9,.05,0xbfe6ff,ox+1,1.2,oz-od/2-.04);b(V,.8,1.9,.05,0x2a3a4c,ox-1.5,.06,oz-od/2-.04);b(V,3.8,.5,.08,DARK,ox,oh+.24,oz-od/2-.05);q('off',3.7,.46,ox,oh+.49,oz-od/2-.1,Math.PI);
   b(V,.12,1.6,.12,DARK,ox+3.4,0,oz-1.9);b(V,2,1.3,.08,DARK,ox+3.4,1.4,oz-1.9);q('buy',1.9,1.15,ox+3.4,2.05,oz-1.95,Math.PI);
   b(BP,ow,oh,od,0x3d5a73,ox,.06,oz);hvac(g,X0+ox+1,Y+oh+.3,Z0+oz+.4)}
  // ---- the crusher on the city's scrap slot: bed, side walls with hazard stripes, four posts, head beam, press plate, ram, panel ----
  b(V,4.8,.4,7.4,DARK,sx,0,sz);for(const s2 of[-1,1]){b(V,.45,1.7,7,YEL,sx+s2*1.85,.4,sz);for(let k=0;k<7;k++)b(V,.47,.14,1,k%2?DARK:0xffd34d,sx+s2*1.85,2.1,sz-3+k*1)}
  for(const s2 of[-1,1])for(const e of[-1,1])b(V,.32,5.2,.32,DARK,sx+s2*1.85,0,sz+e*2.9);for(const e of[-1,1])b(V,4.2,.45,.45,YEL,sx,5.2,sz+e*2.9);b(V,.5,.45,6.2,YEL,sx,5.2,sz);
  c3(V,.24,.24,1.6,12,0xc8ccd2,sx,4.4,sz);b(V,3.4,1.6,1.6,0xc9971a,sx,0,sz+4.4);c3(V,.24,.24,1.6,12,0xc8ccd2,sx,1,sz+3.4,Math.PI/2);
  b(V,.8,1.1,.6,0x3a3f46,sx+3.2,0,sz+2.6);b(V,.9,.2,.7,DARK,sx+3.2,1.1,sz+2.6);b(BP,4.8,5.6,7.4,YEL,sx,0,sz);
  {const press=box(3.1,.45,5.4,mat.yellow,X0+sx,0,Z0+sz);press.position.y=Y+3.2;press.castShadow=true;g.add(press);g.userData.press=press}
  // ---- wreck stacks: left fence (cars along x, three high) and the back fence (two high) ----
  const SC2=[0x8c3b32,0x3b5a86,0xc9c7bf,0x2c2f34,0x6f7a6a,0xa36a2c,0xb9a35a,0x6d7278,0x5a3f5e,0x7d2e2e];
  const shell=(lx,ly,lz,ry,col,fl,O)=>{const P=[],h=fl?.42:.66;bx(P,4.2,h,1.85,col,0,0,0);bx(P,4.1,.05,1.75,0x2a2a2a,0,-.01,0);if(!fl){bx(P,2.1,.52,1.65,col,-.2,h,0);bx(P,2,.4,1.67,0x20262e,-.2,h+.05,0)}
   for(const s2 of[-1,1])for(const e of[-1,1])bx(P,.65,.34,.08,0x15171a,e*1.35,0,s2*.93);OFG.place(P,X0+lx,Z0+lz,ry);for(const p of P)p.m.premultiply(new T.Matrix4().makeTranslation(0,Y+ly,0));(O||V).push(...P)};
  for(const z of[9.2,11.4,13.6,15.8,18])for(let lv=0;lv<3;lv++){if(lv===2&&r()<.4)continue;shell(2.8+(r()-.5)*.3,lv*1.2+.04,z+(r()-.5)*.2,(r()-.5)*.1,SC2[Math.floor(r()*SC2.length)],lv<2&&r()<.5)}
  for(let k=0;k<4;k++)for(let lv=0;lv<2;lv++)shell(16+k*4.5+(r()-.5)*.3,lv*1.2+.04,20.2,(r()-.5)*.08,SC2[Math.floor(r()*SC2.length)],lv===0&&r()<.5);
  for(let k=0;k<4;k++)for(let lv=0;lv<3;lv++)b(BP,4.2,1.2,1.85,0x6d7278,16+k*4.5,lv*1.2,20.2);
  // ---- the material-handler crane (tracked base, cab, boom, stick, grab) on the right; it swings slowly; a wreck hangs in the grab ----
  const CX=30.6,CZ=11.8;b(V,4,.9,3.4,DARK,CX,0,CZ);for(const s2 of[-1,1])b(V,4.4,.8,.8,0x2b2f36,CX,0,CZ+s2*1.5);b(BP,4,7,3.4,DARK,CX,0,CZ);
  const cr=new T.Group();cr.position.set(X0+CX,Y+.9,Z0+CZ);g.add(cr);
  {const P=[];bx(P,3,1.1,2.6,YEL,0,0,0);bx(P,1.4,1.5,1.4,YEL,-.6,1.1,.5);bx(P,1.3,.9,1.42,0x2a3a4c,-.6,1.5,.5);bx(P,1.2,1,2.2,DARK,1.2,1.1,0);
   P.push({g:OFG.UB,c:YEL,m:OFG.xf(-2.6,3.9,0,0,0,-.58,6.2,.55,.6)});P.push({g:OFG.UB,c:YEL,m:OFG.xf(-5.7,3.6,0,0,0,-.24,.5,4.1,.5)});P.push({g:OFG.UB,c:0x5a6068,m:OFG.xf(-6.2,1.8,0,0,0,0,.08,1.4,.08)});
   for(const s2 of[-1,1])P.push({g:OFG.UB,c:0x3a3f46,m:OFG.xf(-6.2,.9,s2*.55,s2*.35,0,0,.25,1.1,.12)});
   const m=new T.Mesh(OFG.merge(P),SJX.vc||(SJX.vc=new T.MeshStandardMaterial({vertexColors:true,roughness:.62,metalness:.12})));m.castShadow=true;m.userData.nm=1;cr.add(m);
   const w=[];shell(0,0,0,0,0x7d2e2e,false,w);for(const p of w)p.m.premultiply(new T.Matrix4().makeTranslation(-X0,-Y,-Z0));
   const wm=new T.Mesh(OFG.merge(w),SJX.vc);wm.position.set(-6.2,.1,0);wm.rotation.set(0,Math.PI/2,.08);wm.scale.setScalar(.95);wm.castShadow=true;wm.userData.nm=1;wm.userData.bpHide=1;cr.add(wm)}
  cr.rotation.y=.5;SJX.cr=cr;if(typeof CITY2!=='undefined'&&CITY2&&!SJX.swing){SJX.swing={g:{parent:1},f:t=>{if(SJX.cr)SJX.cr.rotation.y=.5+Math.sin(t*.12)*.45}};CON_ANIM.push(SJX.swing)}
  // ---- the parts lean-to (front right): posts, sloped roof, racks with parts, wheels, the sign; skips, drums, tyres, lamps ----
  {const px=27.6,pz=3.4;for(const dx of[-5.4,5.4])for(const dz of[-2.4,2.4])b(V,.18,dz<0?3.4:3,.18,DARK,px+dx,0,pz+dz);b(V,11.4,.12,5.4,0x9aa3ae,px,3.1,pz,0,.07);
   b(V,11,2.6,.12,0x8a9099,px,0,pz+2.6);for(let k=0;k<3;k++){const rx=px-3.6+k*3.6;for(let lv=0;lv<3;lv++){b(V,3,.06,1,STEEL,rx,.3+lv*.8,pz+1.8);for(let n=0;n<3;n++)b(V,.6,.4,.6,[0xc79a62,0x3a3f46,0xd8dde3][(n+lv+k)%3],rx-.9+n*.9,.36+lv*.8,pz+1.8)}for(const dx of[-1.5,1.5])b(V,.08,2.6,1,ORANGE,rx+dx,0,pz+1.8)}
   for(let k=0;k<6;k++)c3(V,.42,.42,.3,14,0x1b1c20,px-4.2+k*.02,.15+k*.31,pz-1);for(let k=0;k<4;k++)c3(V,.42,.42,.3,14,0x1b1c20,px-3.1,.15+k*.31,pz-1.2);
   b(V,6,.5,.1,DARK,px,3.25,pz-2.5);q('parts',5.8,.46,px,3.5,pz-2.56,Math.PI);b(BP,11.4,3.4,5.4,0x9aa3ae,px,0,pz)}
  [[16.4,'steel',0x2f6fd9],[19.6,'alu',0x2e8b57]].forEach(([x,k,c])=>{b(V,2.8,1.3,1.9,c,x,0,3);b(V,3,.1,2.1,DARK,x,1.3,3);q(k,1.5,.36,x,.75,2.03,Math.PI);for(let n=0;n<4;n++)b(V,.5+r()*.5,.25,.4+r()*.4,[0x9aa3ae,0xb87333,0x6d7278][n%3],x-.8+n*.5,1.3,3+(r()-.5)*1,r())});
  for(let k=0;k<4;k++)c3(V,.3,.3,.9,12,[0x2f6fd9,0xc8231c,0x2f6fd9,0x3f8f45][k],12.6+(k%2)*.7,.45,1.4+Math.floor(k/2)*.7);
  for(let k=0;k<5;k++)c3(V,.42,.42,.3,14,0x1b1c20,13.2,.15+k*.31,6.4);
  for(const[x,z]of[[1.2,7.2],[13,.9],[33.4,9],[22,18.6]]){b(V,.16,5.4,.16,DARK,x,0,z);b(V,1.1,.14,.32,DARK,x+(x>17?-.45:.45),5.3,z);b(LM,.85,.05,.26,0xffffff,x+(x>17?-.45:.45),5.27,z)}
  // ---- merge: one vertex-coloured mesh, the lamp heads, the atlas ----
  const edges=OFG.edges(BP.concat(V.filter(e=>e.box&&e.m.elements[5]>2.4)));
  const sm=new T.Mesh(OFG.merge(V),SJX.vc||(SJX.vc=new T.MeshStandardMaterial({vertexColors:true,roughness:.62,metalness:.12})));sm.castShadow=true;sm.receiveShadow=true;g.add(sm);
  if(LM.length)g.add(new T.Mesh(OFG.merge(LM),mat.lamp));
  const tex=sjPaint(),am=new T.MeshStandardMaterial({map:tex,emissiveMap:tex,emissive:0xffffff,emissiveIntensity:0,roughness:.55});signMats.push(am);g.add(new T.Mesh(OFG.merge(Q),am));
  const ln=new T.LineSegments(edges,edgeMat);ln.visible=false;ln.userData.bp=1;g.add(ln);
  return g}
