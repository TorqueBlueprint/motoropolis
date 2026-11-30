//@ buildings/hosp_ext.js - TORQUEBLUEPRINT GENERAL HOSPITAL outside (world/world3d.js calls HOSPX.ext when w_hosp is open or ?hosp=1),
//@ plus what the inside shares with it (interiors/hospital.js): the unbranded ambulance builder (HOSPX.amb) and the painters for its
//@ livery, the H mark and the plus mark (HOSPX.paint). Local frame: the entrances face -z; the 34 x 20 m three-storey block (x +-17,
//@ z -9..11) with the 14 x 14 m ward tower on it (x 1..15, z -5..9, roof at 22 m) and the helipad on the tower; the EMERGENCY canopy
//@ (ambulance bay, the ambulance parked under it, hidden while it is out on a call: HOSPJOBS.amb, the same timetable as inside), the
//@ main entrance canopy with glass doors, the big lit name sign on the parapet, the H pylon by the street, the drop-off lane, visitor
//@ bays, planters, trees, benches and bollards. Night: windows use mat.win, signs glow with signMats, lamp heads use mat.lamp.
//@ Statics are merged (vertex colours, one 2048 x 1024 atlas canvas, glass, glow); seeded (no Math.random). No brand logos, no real emblem.
//@ inside make3D(T,X): uses T (three), X (remake extras), scene, mat, box(), U(), LOT, cam, hctx.... Ordered partial: see src/manifest.txt; //@ lines are dropped by tools/build.py
 const HOSPX=(()=>{
  const FN="'Barlow Condensed','Arial Narrow',sans-serif";
  const fitT=(x,t,cx,cy,mw,sz,col,w)=>{let s=sz;x.font=`${w||800} ${s}px ${FN}`;while(x.measureText(t).width>mw&&s>10){s--;x.font=`${w||800} ${s}px ${FN}`}x.fillStyle=col;x.fillText(t,cx,cy)};
  const rr=(x,a,b,w,h,r)=>{x.beginPath();x.moveTo(a+r,b);x.arcTo(a+w,b,a+w,b+h,r);x.arcTo(a+w,b+h,a,b+h,r);x.arcTo(a,b+h,a,b,r);x.arcTo(a,b,a+w,b,r);x.closePath()};
  // a generic medical mark: a rounded plus in a ring (no protected emblem)
  const plus=(x,cx,cy,r,col,bg)=>{x.save();x.translate(cx,cy);if(bg){x.fillStyle=bg;x.beginPath();x.arc(0,0,r,0,Math.PI*2);x.fill()}x.fillStyle=col;rr(x,-r*.2,-r*.66,r*.4,r*1.32,r*.08);x.fill();rr(x,-r*.66,-r*.2,r*1.32,r*.4,r*.08);x.fill();
   x.strokeStyle=col;x.lineWidth=r*.1;x.beginPath();x.arc(0,0,r*.9,0,Math.PI*2);x.stroke();x.restore()};
  // the road-sign H (white on blue)
  const hMark=(x,W,H)=>{x.fillStyle='#1f5fbf';rr(x,4,4,W-8,H-8,W*.12);x.fill();x.strokeStyle='#ffffff';x.lineWidth=W*.04;rr(x,W*.08,H*.08,W*.84,H*.84,W*.09);x.stroke();fitT(x,'H',W/2,H/2+H*.04,W*.7,H*.72,'#ffffff')};
  const checker=(x,y,w,h,n,c1,c2)=>{const s=h/n;for(let i=0;i*s<w;i++)for(let j=0;j<n;j++){x.fillStyle=(i+j)%2?c1:c2;x.fillRect(i*s,y+j*s,s+.5,s+.5)}};
  // the ambulance livery (unbranded): side, rear doors, the mirrored word on the bonnet
  const paint={plus,hMark,
   side(x,W,H){x.fillStyle='#f6f6f2';x.fillRect(0,0,W,H);checker(x,H*.52,W,H*.15,2,'#f2d21b','#2e9e5b');x.fillStyle='#d93a2f';x.fillRect(0,H*.52+H*.15,W,H*.025);x.fillRect(0,H*.52-H*.025,W,H*.016);
    fitT(x,'AMBULANCE',W/2,H*.22,W*.62,H*.19,'#1f4fa0');plus(x,W*.09,H*.24,H*.09,'#1f4fa0');plus(x,W*.91,H*.24,H*.09,'#1f4fa0');fitT(x,'TORQUEBLUEPRINT GENERAL',W/2,H*.41,W*.66,H*.07,'#1f4fa0',700);
    fitT(x,'EMERGENCY · 24 h',W/2,H*.86,W*.5,H*.06,'#1f4fa0',700)},
   rear(x,W,H){x.fillStyle='#f6f6f2';x.fillRect(0,0,W,H);x.fillStyle='#2a3440';rr(x,W*.08,H*.07,W*.35,H*.24,14);x.fill();rr(x,W*.57,H*.07,W*.35,H*.24,14);x.fill();
    checker(x,H*.5,W,H*.125,2,'#f2d21b','#2e9e5b');x.fillStyle='#9aa3ae';x.fillRect(W/2-3,0,6,H);x.fillRect(0,0,W,6);x.fillStyle='#2a3440';x.fillRect(W/2-60,H*.43,30,10);x.fillRect(W/2+30,H*.43,30,10);
    plus(x,W/2,H*.82,H*.09,'#1f4fa0');x.fillStyle='#d93a2f';x.fillRect(30,H*.8,90,26);x.fillRect(W-120,H*.8,90,26)},
   front(x,W,H){x.fillStyle='#f6f6f2';x.fillRect(0,0,W,H);x.save();x.translate(W,0);x.scale(-1,1);fitT(x,'AMBULANCE',W/2,H/2+4,W-40,H*.72,'#1f4fa0');x.restore()}};
  /* the ambulance, nose to +z, wheels on y = 0 (inside scale: 3 wide, 8.7 long). V: vertex-colour parts, GW: glow parts (lamps),
     q(k, w, h, x, y, z, ry): a livery quad ('side' | 'rear' | 'front'). Returns the two beacon positions [[x, y, z], ...] */
  function amb(V,GW,q){const{bx,cyl,xf}=OFG,UB=OFG.UB,WH=0xf6f6f2,DK=0x2a3038,STL=0xc8ccd2,W=3,BL=5.4,Bz=-1.5,CZ=1.2;
   // the box
   bx(V,W,3.4,BL,WH,0,.62,Bz);bx(V,W*1.01,.16,BL*1.005,0xe6e6e0,0,3.92,Bz);
   // cab and bonnet
   bx(V,W*.97,2.25,1.6,WH,0,.62,CZ+.8);bx(V,W*.97,1.13,1.65,WH,0,.62,CZ+2.4);
   // the sloped windscreen
   {const a=1.045,ny=.5,nz=.862,cz=CZ+1.925,cy=2.31;V.push({g:UB,c:WH,m:xf(0,cy-ny*.3,cz-nz*.3,a,0,0,W*.97,.6,1.3),box:1});V.push({g:UB,c:0x24323f,m:xf(0,cy+ny*.02,cz+nz*.02,a,0,0,W*.86,.04,1.05),box:1})}
   // bumpers and sills
   bx(V,W*1.02,.42,.3,DK,0,.42,CZ+3.27);bx(V,W*1.02,.42,.3,DK,0,.42,Bz-BL/2-.1);bx(V,W*1.02,.28,BL+3.6,0x9aa3ae,0,.38,.3);
   for(const s of[-1,1]){V.push({g:UB,c:0x24323f,m:xf(s*W*.487,2.3,CZ+.85,0,0,0,.04,.85,1.2),box:1});
    for(const z of[CZ+2.4,Bz-BL/2+1.1]){cyl(V,.62,.62,.46,18,0x1b1d22,s*(W/2-.15),.62,z,0,0,Math.PI/2);cyl(V,.32,.32,.48,12,STL,s*(W/2-.13),.62,z,0,0,Math.PI/2)}
    // mirrors
    bx(V,.28,.24,.1,0x30353d,s*(W/2+.12),2.3,CZ+1.7);
    q('side',BL,3.4,s*(W/2+.012),2.32,Bz,s*Math.PI/2)}
   q('rear',W,3.4,0,2.32,Bz-BL/2-.012,Math.PI);q('front',W*.96,.9,0,3.4,Bz+BL/2+.012,0);
   for(const s of[-1,1]){GW.push({g:UB,c:0xfff6d0,m:xf(s*1.05,1.25,CZ+3.24,0,0,0,.6,.28,.06)});GW.push({g:UB,c:0xff5a4a,m:xf(s*1.2,1.0,Bz-BL/2-.04,0,0,0,.3,.5,.06)})}
   bx(V,W*.8,.12,.5,DK,0,2.87,CZ+1.6);return[[-.6,3.12,CZ+1.6],[.6,3.12,CZ+1.6]]}
  // ---------- the exterior ----------
  // atlas: 2048 x 1024 canvas; OFG maps regions on a square 2048 atlas, so the y values handed to OFG are doubled
  const XR={name:[0,0,2048,160],emer:[0,168,1024,140],ambay:[1032,168,1016,140],h:[0,316,256,256],ent:[264,316,760,120],drop:[264,444,760,120],
   side:[1032,316,640,400],rear:[1680,316,368,300],front:[1680,624,368,80],pylon:[0,580,256,440],clear:[264,572,760,110],park:[264,690,500,100],hours:[770,690,254,330],ward:[1032,724,640,120]};
  let XC=null,XM=null;
  // the canvas is drawn once at half size (1024 x 512, scaled 0.5: the UVs are fractions, so the regions stay the same); each build gets a
  // fresh texture and sign material from it, because world3d.js rebuild() disposes sign materials (signMats) and their maps
  function atlas(){if(!XC){const c=XC=document.createElement('canvas');c.width=1024;c.height=512;const x=c.getContext('2d');x.scale(.5,.5);x.textAlign='center';x.textBaseline='middle';
   const P=(k,f)=>{const r=XR[k];x.save();x.translate(r[0],r[1]);x.beginPath();x.rect(0,0,r[2],r[3]);x.clip();f(x,r[2],r[3]);x.restore()};
   x.fillStyle='#22252b';x.fillRect(0,0,2048,1024);
   P('name',(x,W,H)=>{x.fillStyle='#ffffff';x.fillRect(0,0,W,H);x.fillStyle='#1f6f8b';x.fillRect(0,H-16,W,16);plus(x,90,H/2-6,58,'#1f6f8b');plus(x,W-90,H/2-6,58,'#1f6f8b');fitT(x,'TORQUEBLUEPRINT GENERAL HOSPITAL',W/2,H/2-2,W-260,120,'#16324a')});
   P('emer',(x,W,H)=>{x.fillStyle='#d93a2f';x.fillRect(0,0,W,H);x.fillStyle='#ffffff';x.fillRect(0,H-10,W,4);plus(x,80,H/2,46,'#ffffff');fitT(x,'EMERGENCY',W/2+40,H/2+3,W-220,104,'#ffffff')});
   P('ambay',(x,W,H)=>{x.fillStyle='#ffffff';x.fillRect(0,0,W,H);x.fillStyle='#d93a2f';x.fillRect(0,0,W,12);x.fillRect(0,H-12,W,12);fitT(x,'AMBULANCE BAY · AMBULANCES ONLY',W/2,H/2+2,W-60,72,'#d93a2f')});
   P('h',hMark);
   P('ent',(x,W,H)=>{x.fillStyle='#16324a';x.fillRect(0,0,W,H);fitT(x,'MAIN ENTRANCE · RECEPTION',W/2,H/2+3,W-60,72,'#ffffff')});
   P('drop',(x,W,H)=>{x.clearRect(0,0,W,H);fitT(x,'DROP-OFF ONLY',W/2,H/2+4,W-40,96,'#f2f0e8')});
   P('side',paint.side);P('rear',paint.rear);P('front',paint.front);
   P('pylon',(x,W,H)=>{x.fillStyle='#16324a';x.fillRect(0,0,W,H);hMark(x,W,W);fitT(x,'HOSPITAL',W/2,W+44,W-24,52,'#ffffff');x.fillStyle='#d93a2f';x.fillRect(16,W+86,W-32,64);fitT(x,'EMERGENCY ▶',W/2,W+119,W-40,40,'#ffffff');fitT(x,'OPEN 24 h',W/2,H-30,W-30,34,'#9fd0ff',700)});
   P('clear',(x,W,H)=>{checker(x,0,W,H,1,'#f2d21b','#16181c');x.fillStyle='#f2d21b';x.fillRect(48,10,W-96,H-20);fitT(x,'CLEARANCE 3.6 m · 11 ft 10 in',W/2,H/2+3,W-120,58,'#16181c')});
   P('park',(x,W,H)=>{x.fillStyle='#1f5fbf';x.fillRect(0,0,W,H);fitT(x,'P · VISITORS',W/2,H/2+3,W-40,66,'#ffffff')});
   P('hours',(x,W,H)=>{x.fillStyle='#ffffff';x.fillRect(0,0,W,H);x.fillStyle='#1f6f8b';x.fillRect(0,0,W,60);fitT(x,'VISITING',W/2,32,W-20,40,'#ffffff');fitT(x,'14:00 – 20:00',W/2,104,W-20,40,'#16324a');fitT(x,'EMERGENCY',W/2,176,W-20,34,'#d93a2f');fitT(x,'24 h · 7 days',W/2,222,W-20,34,'#16324a',700);fitT(x,'Please park in the',W/2,272,W-20,24,'#4a4f57',600);fitT(x,'visitor bays',W/2,300,W-20,24,'#4a4f57',600)});
   P('ward',(x,W,H)=>{x.fillStyle='#1f6f8b';x.fillRect(0,0,W,H);fitT(x,'WARD TOWER · LEVELS 3 – 6',W/2,H/2+3,W-40,64,'#ffffff')});
}
   const t=new T.CanvasTexture(XC);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t}
  function ext(g,x,z,mkCar){const{bx,cyl,xf}=OFG,V=[],WN=[],GL=[],GW=[],LM=[],Q=[],AV=[],AG=[],AQ=[];
   const q2=(L,k,w,h,lx,ly,lz,ry,rx)=>{const r=XR[k];L.push({g:new T.PlaneGeometry(w,h),c:0xffffff,r:[r[0],r[1]*2,r[2],r[3]*2],m:xf(lx,ly,lz,rx||0,ry||0,0)})};
   const q=(k,w,h,lx,ly,lz,ry,rx)=>q2(Q,k,w,h,lx,ly,lz,ry,rx);
   const WH=0xf1f2ee,WH2=0xdfe3e2,TEAL=0x1f6f8b,NAVY=0x16324a,DK=0x2a2f36,STL=0x9aa4b0,CON=0xc9cbc8,PAVE=0xd6d3cc,ASPH=0x50555d,LINE=0xf2f0e8,RED=0xd93a2f,GRN=0x3f8f45,SOIL=0x6b4a2b,YEL=0xe8b931;
   // ---- ground: the drive (asphalt) by the street, the pavement and forecourt, kerbs, lane paint ----
   bx(V,40,.05,6.2,ASPH,0,0,-20.1);bx(V,40,.07,8.6,PAVE,0,0,-12.9);bx(V,40,.16,.3,CON,0,0,-17.05);
   // centre dashes of the drop-off lane
   for(let k=0;k<10;k++)bx(V,2.4,.06,.18,LINE,-17+k*3.8,.05,-20.1);
   q('drop',6,1.1,4.6,.07,-20.4,Math.PI,-Math.PI/2);
   // the ambulance lane under the canopy: red with white hatching
   bx(V,9.2,.075,7.8,0x8f2a22,-11.2,0,-12.9);for(let k=0;k<7;k++)bx(V,.22,.08,2.6,LINE,-15+k*1.25,0,-16.2,.6);
   // ---- the main block: x -17..17, z -9..11, three storeys of 3.6 m; ground floor glazed at the entrances ----
   const MH=10.8;bx(V,34.4,.4,20.4,CON,0,0,1);bx(V,34,MH,20,WH,0,.4,1);
   // floor bands and window strips on all four sides (WN: lit at night)
   for(const fy of[3.6,7.2]){bx(V,34.3,.35,20.3,WH2,0,fy+.4,1)}
   const strip=(x0,x1,y,face,h)=>{const w=x1-x0,cx=(x0+x1)/2;h=h||1.7;if(face==='f'){bx(WN,w,h,.06,0,cx,y,-9.03);bx(V,w+.2,.12,.3,DK,cx,y-.12,-9.1);for(let k=1;k<Math.round(w/1.6);k++)bx(V,.1,h,.12,DK,x0+k*w/Math.round(w/1.6),y,-9.06)}
    else if(face==='b'){bx(WN,w,h,.06,0,cx,y,11.03);for(let k=1;k<Math.round(w/1.6);k++)bx(V,.1,h,.12,DK,x0+k*w/Math.round(w/1.6),y,11.06)}
    else{const s=face==='l'?-1:1;bx(WN,.06,h,w,0,s*17.03,y,cx);for(let k=1;k<Math.round(w/1.6);k++)bx(V,.12,h,.1,DK,s*17.06,y,x0+k*w/Math.round(w/1.6))}};
   for(const y of[5.0,8.6]){strip(-16.2,16.2,y,'f');strip(-16.2,16.2,y,'b');strip(-8.2,10.2,y,'l');strip(-8.2,10.2,y,'r')}
   strip(-5.6,-.4,1.4,'f',1.8);strip(10.6,16.4,1.4,'f',1.8);strip(-16.2,16.2,1.4,'b',1.8);strip(-8.2,10.2,1.4,'l',1.8);strip(-8.2,10.2,1.4,'r',1.8);
   // parapet with a teal cap; the name sign on its own frame on the front parapet
   bx(V,34.4,.9,20.4,WH,0,MH+.4,1);bx(V,34.6,.14,20.6,TEAL,0,MH+1.3,1);
   bx(V,24.4,1.9,.5,NAVY,-2,MH+1.0,-9.15);q('name',24,1.7,-2,MH+1.95,-9.42,Math.PI);
   // ---- the ward tower: x 1..15, z -5..9, from the block roof to 22 m, window grid, blue H high on the front, helipad on top ----
   const TX=8,TZ=2,TW=14,TT=22.2;bx(V,TW,TT-MH-.4,TW,WH,TX,MH+.4,TZ);
   for(let fl=0;fl<3;fl++){const y=MH+1.9+fl*3.4;bx(V,TW+.2,.3,TW+.2,WH2,TX,y-.9,TZ);
    for(const face of['f','b','l','r'])for(let k=0;k<5;k++){const o=-5.2+k*2.6;if(face==='f'&&fl===2&&k===4)continue;if(face==='f')bx(WN,1.9,1.8,.06,0,TX+o,y,TZ-TW/2-.03);else if(face==='b')bx(WN,1.9,1.8,.06,0,TX+o,y,TZ+TW/2+.03);else{const s=face==='l'?-1:1;bx(WN,.06,1.8,1.9,0,TX+s*(TW/2+.03),y,TZ+o)}}}
   q('h',2.6,2.6,TX+5.2,MH+8.9,TZ-TW/2-.06,Math.PI);q('ward',5.2,1,TX-2.6,MH+.9,TZ-TW/2-.06,Math.PI);
   bx(V,TW+.4,.7,TW+.4,WH,TX,TT,TZ);bx(V,TW+.6,.12,TW+.6,TEAL,TX,TT+.7,TZ);
   // helipad: dark deck, yellow ring, white H, edge lights
   cyl(V,5.6,5.6,.14,40,0x3b4048,TX,TT+.86,TZ);cyl(V,5.15,5.15,.03,40,YEL,TX,TT+.94,TZ);cyl(V,4.85,4.85,.035,40,0x3b4048,TX,TT+.95,TZ);
   bx(V,.5,.04,3.2,LINE,TX-1,TT+.96,TZ);bx(V,.5,.04,3.2,LINE,TX+1,TT+.96,TZ);bx(V,2,.04,.5,LINE,TX,TT+.96,TZ);
   for(let k=0;k<12;k++){const a=k/12*Math.PI*2;bx(LM,.22,.18,.22,0,TX+Math.cos(a)*5.45,TT+.92,TZ+Math.sin(a)*5.45)}
   // the windsock mast
   cyl(V,.05,.05,2.2,6,STL,TX+6.6,TT+1.8,TZ+6.6);bx(V,.5,.9,.05,0xff7a1a,TX+6.85,TT+2.4,TZ+6.6);
   // plant room on the main roof, AC units
   bx(V,6,2.2,4.4,WH2,-10,MH+.4,4);for(const[ux,uz]of[[-13.5,-4],[-9.5,-4],[-5.5,-4]]){bx(V,2.2,1,1.6,0xb9c0c8,ux,MH+.4,uz);cyl(V,.5,.5,.06,14,DK,ux,MH+1.44,uz)}
   // ---- EMERGENCY: glass doors, the drive-through canopy (red fascia), columns, the ambulance under it ----
   {const ex=-11.2;bx(GL,4.4,2.9,.08,0x9fd0ff,ex,.4,-9.05);bx(V,4.8,.25,.3,DK,ex,3.3,-9.1);for(const s of[-1,0,1])bx(V,.12,2.9,.14,DK,ex+s*2.2,.4,-9.1);
    bx(LM,4.2,.06,.4,0,ex,3.9,-9.5);
    bx(V,10,.5,7.8,WH,ex,4.6,-12.9);bx(V,10.1,.12,7.9,DK,ex,4.5,-12.9);bx(V,10.2,1.1,.4,RED,ex,4.4,-16.85);for(const s of[-1,1])bx(V,.4,1.1,7.8,RED,ex+s*5.1,4.4,-12.9);
    q('emer',7.6,1,ex,4.95,-17.07,Math.PI);q('ambay',6.4,.88,ex-5.32,4.95,-12.9,-Math.PI/2);
    for(const s of[-1,1]){bx(V,.4,4.4,.4,STL,ex+s*4.7,.05,-16.4);bx(V,.7,.3,.7,CON,ex+s*4.7,0,-16.4)}q('clear',3.6,.52,ex,4.12,-16.67,Math.PI);
    for(const[lx,lz]of[[-2.6,-11],[2.6,-11],[-2.6,-14.6],[2.6,-14.6]])bx(LM,1.1,.06,.5,0,ex+lx,4.47,lz);
    // the ambulance, reversed in: rear to the doors, nose to the street (exterior scale 0.85)
    const P=xf(ex,.05,-13.1,0,Math.PI,0,.85,.85,.85),aq=(k,w,h,lx,ly,lz,ry)=>q2(AQ,k,w,h,lx,ly,lz,ry);const bc=amb(AV,AG,aq);
    for(const L of[AV,AG,AQ])for(const e of L)e.m.premultiply(P);HX.beac=bc.map(p=>new T.Vector3(...p).applyMatrix4(P))}
   // ---- main entrance: glass curtain wall, revolving-door drum, canopy on two slim columns ----
   {const mx=5.5;bx(GL,10,3.2,.08,0x9fd0ff,mx,.4,-9.05);for(let k=0;k<=5;k++)bx(V,.12,3.2,.14,DK,mx-5+k*2,.4,-9.1);bx(V,10.2,.2,.16,DK,mx,3.6,-9.1);
    cyl(GL,1.25,1.25,2.8,20,0xbfe6ff,mx,1.8,-9.6);cyl(V,1.32,1.32,.2,20,DK,mx,3.3,-9.6);
    bx(V,11,.36,4.6,WH,mx,4.2,-11.2);bx(V,11.1,.1,4.7,DK,mx,4.12,-11.2);bx(V,11.1,.5,.2,NAVY,mx,4.1,-13.5);q('ent',6,.42,mx,4.36,-13.62,Math.PI);
    for(const s of[-1,1])cyl(V,.14,.14,4.1,10,STL,mx+s*5,2.15,-13.1);for(const lx of[-3,0,3])bx(LM,1.2,.05,.4,0,mx+lx,4.08,-11.2);
    for(let k=0;k<6;k++){cyl(V,.17,.17,1,10,DK,mx-4.2+k*1.68,.5,-14.6);cyl(V,.19,.19,.12,10,0xeeeeee,mx-4.2+k*1.68,.9,-14.6)}}
   // ---- forecourt: planters with trees, benches, bins, lamp posts, visitor bays, the H pylon, the visiting hours board ----
   const tree=(tx,tz)=>{bx(V,2.2,.6,2.2,0xb9b4aa,tx,0,tz);bx(V,1.9,.08,1.9,SOIL,tx,.6,tz);cyl(V,.14,.18,2.6,8,0x6b4a2b,tx,1.9,tz);for(let k=0;k<4;k++)V.push({g:new T.IcosahedronGeometry(1.15,0),c:k%2?GRN:0x4f9a45,m:xf(tx+Math.cos(k*1.7)*.5,3.6+(k%2)*.5,tz+Math.sin(k*1.7)*.5,k,k*.7,0,1,.9,1)})};
   tree(-3.2,-12.6);tree(13.4,-15.2);tree(-18.4,-10.6);tree(18.4,-10.6);
   for(const[bxp,ry]of[[-.9,0],[1.6,0]]){bx(V,1.8,.1,.55,0x8a5a2b,bxp,.5,-15.6,ry);bx(V,1.8,.5,.08,0x8a5a2b,bxp,.62,-15.36,ry);for(const s of[-1,1])bx(V,.08,.5,.5,DK,bxp+s*.8,0,-15.6)}
   for(const[lx,lz]of[[-17.4,-16.6],[-1.6,-16.6],[13,-16.6]]){cyl(V,.08,.1,5.4,8,DK,lx,2.7,lz);bx(V,.9,.14,.36,DK,lx+.36,5.4,lz);bx(LM,.7,.05,.26,0,lx+.36,5.36,lz)}
   // visitor bays (front right) with their sign
   for(let k=0;k<3;k++)bx(V,.12,.08,4.4,LINE,10.4+k*2.9,.06,-13.2);bx(V,5.9,.08,.12,LINE,13.3,.06,-11);
   {cyl(V,.06,.06,2.4,6,STL,17.2,1.2,-15.6);q('park',1.6,.32,17.2,2.3,-15.64,Math.PI)}
   // the H pylon by the street (both faces) and the visiting hours board by the entrance
   {const PX=-18.2,PZ=-18.6;bx(V,1.5,4.4,.5,NAVY,PX,0,PZ);bx(V,1.7,.2,.7,TEAL,PX,4.4,PZ);q('pylon',1.36,2.34,PX,2.4,PZ-.26,Math.PI);q('pylon',1.36,2.34,PX,2.4,PZ+.26,0)}
   {bx(V,.1,1.6,.1,DK,-.2,0,-13.4);bx(V,1.15,1.5,.06,DK,-.2,1.3,-13.4);q('hours',1.0,1.3,-.2,2.05,-13.44,Math.PI)}
   // ---- merge ----
   const tex=atlas();if(!XM)XM={vc:new T.MeshStandardMaterial({vertexColors:true,roughness:.62,metalness:.08}),glass:new T.MeshStandardMaterial({vertexColors:true,roughness:.05,metalness:.5,transparent:true,opacity:.42,depthWrite:false}),
     glow:new T.MeshBasicMaterial({vertexColors:true})};
   XM.sign=new T.MeshStandardMaterial({map:tex,emissiveMap:tex,emissive:0xffffff,emissiveIntensity:0,roughness:.55,transparent:true,alphaTest:.4,side:T.DoubleSide});signMats.push(XM.sign);
   const root=new T.Group();root.position.set(x,0,z);g.add(root);
   const mk=(par,L,m,cast)=>{if(!L.length)return null;const o=new T.Mesh(OFG.merge(L),m);o.castShadow=cast;o.receiveShadow=true;par.add(o);return o};
   mk(root,V,XM.vc,true);mk(root,WN,mat.win,false);mk(root,LM,mat.lamp,false);const gm=mk(root,GL,XM.glass,false);if(gm)gm.renderOrder=2;mk(root,Q,XM.sign,false);
   // the ambulance: its own group (hidden while it is out on a call), beacons flash while it is in and the doors are open
   const ag=new T.Group();ag.userData.nm=1;root.add(ag);mk(ag,AV,XM.vc,true);mk(ag,AG,XM.glow,false);mk(ag,AQ,XM.sign,false);
   const bm=XM.beac||(XM.beac=[new T.MeshBasicMaterial({color:0xff3b30}),new T.MeshBasicMaterial({color:0x2f6fd9})]),bg=new T.BoxGeometry(.85*1.05,.85*.26,.85*.42);
   const bs=HX.beac.map((p,i)=>{const m=new T.Mesh(bg,bm[i]);m.position.copy(p);ag.add(m);return m});
   // two visitor cars in the bays (the world's own car picker: keeps the world's random sequence as before)
   if(mkCar)for(let k=0;k<2;k++){const a=mkCar(['#7a8088','#2f6fd9'][k],g,false);a.position.set(x+11.85+k*2.9,0,z-13.2);a.rotation.y=Math.PI}
   if(W3&&W3.anim)W3.anim.push(t=>{const A=HOSPJOBS.amb();ag.visible=A.st!=='out'||A.u<1;const on=A.st==='in'||A.st==='open'||A.st==='unload'||(A.st==='out'&&A.u<1),ph=(t*1.6)%1;
    bm[0].color.setHex(on&&ph<.5?0xff3b30:0x5a1410);bm[1].color.setHex(on&&ph>=.5?0x2f6fd9:0x10204a)});
   return root}
  const HX={beac:null};
  return{amb,paint,ext}})();
