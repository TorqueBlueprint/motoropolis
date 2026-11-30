//@ interiors/sucata.js - INSIDE THE JUNKYARD · TORQUEBLUEPRINT SALVAGE (the junkyard as a business, engine JUNKJOBS in sim/junkjobs.js).
//@ An open-air yard behind a corrugated fence. A wreck every 14 min: a tow truck (the city's tow model) pulls it in through the
//@ IN gate on its hook (or an old car drives in for the last time) and leaves it on the weighbridge; the display shows kg / lb.
//@ The gantry crane carries it to one of three stripping bays (bays 1-2: the Dismantlers, staffOf('sucata','Dismantler',k); bay 3:
//@ the yard crew, DISMANTLER JOB OPEN), where the fluids are drained and the usable parts pulled (wheels off onto axle stands, the
//@ parts pile up on the bay's pallet and go on the PARTS OUT board for the Auto Parts store). The crane drops it into the crusher:
//@ the lid closes, presses it flat, the ram squeezes it into a cube; the crane stacks the cube (one load = 12 cubes). The seller
//@ (a resident, ★ name) waits on the bench and is paid at the weighbridge office: the SCRAP PURCHASE RECEIPT with its PAID OUT stamp
//@ (price per tonne, TC). Boards: JOB BOARD (left fence), one card per bay, WEIGHBRIDGE TODAY + the receipt (office), PARTS OUT,
//@ WE BUY SCRAP CARS (right fence) and the WALL OF CRUSHERS: the crew posts (★ name or JOB OPEN · Comment WORKSHOP <ROLE>, with the
//@ next one on the waiting list) and the residents whose cars went through the crusher this week. Hidden names never show.
//@ Static parts: one vertex-coloured mesh + one atlas mesh; the crane, the crusher lid, the tow truck and the wrecks move per frame;
//@ wrecks are the city's car models re-baked by OFC (interiors/_bizkit.js; the HD model swaps in when it lands); cubes are instanced.
//@ inside make3D(T,X): uses T (three), X (remake extras), scene, mat, box(), U(), LOT, cam, hctx.... Ordered partial: see src/manifest.txt; //@ lines are dropped by tools/build.py
 // ===== JUNKYARD =====
 const JY={built:false,home:{tx:0,tz:-1,yaw:.12,pitch:.42,dist:52},v:{},hover:null,pin:null,A:[],H:[]};
 const JYL={CS:1.5,BX:[-11,-2.5,6],BZ:-1.5,SC:-16,LANE:7.5,CR:[17.2,-1.5],FLOOR:.45,HINGE:2.85,LOW:1.55,IDLE:[25.6,-1.6],RB:-7.6,RF:10.6,TROLLEY:10.9,
  STX:25.6,STK:[-4.2,-1.6,1],BH:1.4,PALLET:-4.1,DESK:[-21.4,-4.9],BENCH:[-19.6,3.4]};
 const JYA=bizAtlas({card0:[0,0,384,352],card1:[384,0,384,352],card2:[768,0,384,352],scale:[1152,0,512,160],crane:[1152,160,512,96],
  kan:[0,352,1280,720],inv:[1280,352,512,800],log:[0,1072,640,512],parts:[640,1072,768,512],prices:[1408,1152,512,512],
  sTitle:[0,1736,1536,128],sOff:[0,1872,512,96],sPart:[512,1872,512,96],sBay0:[1024,1872,256,96],sBay1:[1280,1872,256,96],sBay2:[1536,1872,256,96],
  sk0:[1536,1736,256,64],sk1:[1792,1736,256,64],sk2:[1536,1800,256,64],sSWL:[1792,1800,256,64],sIn:[1664,1664,384,64],sOut:[1792,1872,256,96]});
 const jyStageCol=['#7a8088','#e8b931','#3fa7c4','#2f6fd9','#ff7a1a','#7a3fb0','#c8231c','#5a6068','#2e8b57','#22252b'];
 const jyKg=(kg,lb)=>`${Math.round(kg).toLocaleString('en-US')} kg / ${Math.round(lb==null?kg*2.20462:lb).toLocaleString('en-US')} lb`;
 const jyWho=j=>j&&j.name&&!JUNKJOBS.hiddenName(j.name)?j.name:null;
 const JYO={card:{bay:'BAY',free:'FREE',nextTxt:'NEXT WRECK',col:jyStageCol,dark:[1],readyTxt:j=>'PAID · '+JUNKJOBS.tc(j.total),doneTxt:'DONE ✓',
   rows:(x,A,j,a)=>{const txt=A.txt,s=a.s;x.fillStyle='#ebe7dc';x.fillRect(14,186,356,84);
    txt(x,`${jyKg(j.kg,j.lb)} · ${j.why.svc}`,192,200,340,18,'#16181c',800,A.MONO);
    txt(x,s<=3?(j.ev?`TRACTION BATTERY OUT · COOLANT ${j.cool.toFixed(1)} L / ${(j.cool*.264172).toFixed(1)} gal`:`FUEL ${j.fuel} L / ${(j.fuel*.264172).toFixed(1)} gal · OIL ${j.oil.toFixed(1)} L / ${(j.oil*1.05669).toFixed(1)} qt`)
     :s===4?`PARTS OUT ${Math.min(j.parts.length,Math.ceil(j.parts.length*Math.min(1,a.inS/Math.max(1,j.st[5]-j.st[4]))))}/${j.parts.length} · ${j.parts.map(p=>p.n.split(' ')[0]).slice(0,3).join(', ')}`
     :`CUBE ${jyKg(j.cube,j.cubeLb)}`,192,226,340,18,'#4a4f57',700);
    txt(x,`${j.towed?'TOWED IN':'DRIVEN IN'} · SELLER GETS ${JUNKJOBS.tc(j.total)}`,192,252,340,18,'#4a4f57',700)}},
  board:{title:'JOB BOARD · TORQUEBLUEPRINT SALVAGE',bay:'BAY',cols:[['IN · WEIGH-IN',[0,1,2],'#e8b931'],['STRIPPING',[3,4],'#ff7a1a'],['CRUSHER',[5,6,7],'#c8231c'],['PAID OUT',[8,9],'#2e8b57']],
   readyTxt:j=>'SELLER PAID · '+JUNKJOBS.tc(j.total),doneTxt:'DONE · CUBE STACKED ✓',foot:'Hover or click a wreck to see who is working on it'}};
 if(location.hostname==='localhost')window.__JYDBG={JY,JYL,get JYC(){return JYC},E:()=>JUNKJOBS,lot:()=>LOT.sucata};
 // ---------- the yard ----------
 function buildJunk(){const S=new T.Scene();JY.S=S;bizScene(S,{bg:0x93a9bd,sky:0xeaf2ff,key:0xfff1dc,lamps:[-16,0,16],h:12,lampI:16});S.fog=new T.Fog(0x93a9bd,80,150);
  const RW=56,RD=24,X0=-RW/2,Z0=-RD/2,{bx,cyl,quad}=OFG,A=JYA,{BX,BZ,SC,LANE,CR}=JYL;A.init();jyPaintStatic();
  const V=[],Q=[],GL=[],q=(k,w,h,x,y,z,ry)=>quad(Q,k,w,h,x,y,z,ry,0,A);
  const YEL=0xf2c12e,DARK=0x22252b,STEEL=0x8e98a4,RUST=0x8a5a3a,FENCE=0x7b828a,CONC=0x8f9398,ORANGE=0xff7a1a;
  const rr=SHOPS.rng(SHOPS.h32('junkyard-decor'));
  // ground: packed dirt, darker patches, the gravel lane (IN gate left, EXIT right), concrete pads for the bays and the crusher
  bx(V,RW,.1,RD+12,0x7a6a52,0,-.1,5);for(let k=0;k<22;k++)bx(V,1.5+rr()*4,.012,1+rr()*3,[0x6e5f49,0x857356,0x6a5a45][k%3],-26+rr()*52,0,-11+rr()*22,rr()*3);
  bx(V,RW,.02,4.4,0x5e5a53,0,0,LANE);for(let x=-26;x<27;x+=3)bx(V,1.4,.025,.12,0xd9d4c4,x,0,LANE+2.05);
  BX.forEach((x,k)=>{bx(V,8.4,.05,5.8,CONC,x,0,BZ);for(const dx of[-4.1,4.1])bx(V,.14,.06,5.8,0xffd34d,x+dx,0,BZ);q('sBay'+k,1.6,.6,x,.08,BZ+2.45,0);Q[Q.length-1].m=OFG.xf(x-2.8,.08,BZ+2.35,-Math.PI/2,0,0)});
  bx(V,13,.05,7.4,CONC,CR[0],0,CR[1]);
  // the weighbridge: a steel deck on the lane, ramps, black / yellow edges; the display on its pole
  bx(V,9.8,.18,3.9,0x6d737b,SC,0,LANE);for(let k=0;k<12;k++)bx(V,.05,.01,3.7,0x5a6068,SC-4.6+k*.84,.18,LANE);
  for(const s of[-1,1]){bx(V,.8,.09,3.9,0x5a6068,SC+s*5.3,0,LANE);for(let k=0;k<8;k++)bx(V,1.22,.02,.16,k%2?DARK:0xffd34d,SC-4.3+k*1.23,.18,LANE+s*1.88)}
  bx(V,.22,4.4,.22,DARK,-20.6,0,4.9);bx(V,2.8,1,.18,DARK,-20.6,3.05,4.85);q('scale',2.64,.825,-20.6,3.55,4.95,0);
  // the fence: corrugated panels (ribs, rust patches) on posts; the IN gate (left) and the EXIT (right) on the lane
  const FH=4.2,fence=(x0,x1,z,ry)=>{const L=x1-x0,cx=(x0+x1)/2;const P=[];bx(P,L,FH,.14,FENCE,0,0,0);for(let x=-L/2+.25;x<L/2;x+=.5)bx(P,.09,FH,.22,0x6f767e,x,0,0);
    for(let k=0;k<Math.floor(L/5);k++)if(rr()<.55)bx(P,1+rr()*2.2,.6+rr()*1.6,.24,rr()<.5?RUST:0x9a6a44,-L/2+rr()*L,rr()*2.4,0);
    for(let x=-L/2;x<=L/2+.01;x+=3.2)bx(P,.2,FH+.3,.3,0x50565e,x,0,0);bx(P,L,.12,.3,0x50565e,0,FH,0);OFG.place(P,ry?z:cx,ry?cx:z,ry);V.push(...P)};
  fence(X0,-X0,Z0+.1);fence(Z0,4.3,X0+.1,Math.PI/2);fence(10.9,RD/2+4,X0+.1,Math.PI/2);fence(Z0,4.3,-X0-.1,-Math.PI/2);fence(10.9,RD/2+4,-X0-.1,-Math.PI/2);
  for(const s of[-1,1]){const gx=s*(-X0-.1);bx(V,.4,5.6,.4,DARK,gx,0,4.3);bx(V,.4,5.6,.4,DARK,gx,0,10.9);bx(V,.4,.5,7,DARK,gx,5.4,LANE+.1);q(s<0?'sIn':'sOut',s<0?4.6:2.4,s<0?.77:.9,gx-s*.25,4.75,LANE+.1,s<0?Math.PI/2:-Math.PI/2)}
  // the weighbridge office: a portacabin with a window, the service desk in front, the log board, the receipt on its stand
  {const ox=-23.5,oz=-8.8,ow=8,od=5.6,oh=3.6;bx(V,ow,oh,od,0x3d5a73,ox,0,oz);for(let x=-ow/2+.3;x<ow/2;x+=.6)bx(V,.08,oh,.06,0x35506a,ox+x,0,oz+od/2+.02);bx(V,ow+.3,.25,od+.3,0xd8dde3,ox,oh,oz);
   bx(V,ow+.3,.14,.4,0xd8dde3,ox,0,oz+od/2+.05);bx(GL,2.6,1.3,.06,0xbfe6ff,-21.4,1.5,oz+od/2+.04);bx(V,2.8,.12,.2,0xd8dde3,-21.4,1.45,oz+od/2+.1);bx(V,2.8,.12,.2,0xd8dde3,-21.4,2.8,oz+od/2+.1);
   bx(V,6.4,.9,.12,DARK,ox,oh+.25,oz+od/2+.08);q('sOff',6.2,.85,ox,oh+.7,oz+od/2+.16);
   bx(V,2.9,2.3,.1,DARK,-25.3,1.1,oz+od/2+.06);q('log',2.76,2.2,-25.3,2.25,oz+od/2+.12);
   const[dx,dz]=JYL.DESK;bx(V,2.6,1.1,.9,0x8a5a2b,dx,0,dz);bx(V,2.8,.08,1.05,0xe9e5dc,dx,1.1,dz);bx(V,.5,.32,.4,0xdfe3e8,dx+.8,1.18,dz-.1);
   bx(V,.1,1.3,.1,DARK,dx-1.55,0,dz+.3);bx(V,1.66,2.55,.07,DARK,dx-1.55,1.25,dz+.28);q('inv',1.6,2.5,dx-1.55,2.52,dz+.33);
   for(let k=0;k<3;k++){const cx=JYL.BENCH[0]+k*1.1;bx(V,1,.1,.9,0x2b5c8f,cx,.8,JYL.BENCH[1]);bx(V,1,.8,.12,0x2b5c8f,cx,.8,JYL.BENCH[1]+.45);bx(V,.1,.8,.1,DARK,cx,0,JYL.BENCH[1])}}
  // the job board on the left fence; WE BUY SCRAP CARS on the right fence
  bx(V,.22,5.6,9.4,DARK,X0+.4,1.6,-1.2);q('kan',9.2,5.175,X0+.53,4.4,-1.2,Math.PI/2);
  bx(V,.22,5,5,DARK,-X0-.4,1.4,-8.4);q('prices',4.8,4.8,-X0-.53,3.9,-8.4,-Math.PI/2);
  // the stacked wrecks (back left): flattened shells, three high, no wheels
  const shell=(x,y,z,ry,col,fl)=>{const P=[];const h=fl?.62:1.0;bx(P,6.2,h,2.75,col,0,0,0);bx(P,6.0,.08,2.6,0x2a2a2a,0,-.02,0);if(!fl){bx(P,3.1,.78,2.45,col,-.3,h,0);bx(P,3.0,.6,2.47,0x20262e,-.3,h+.08,0)}
   for(const s of[-1,1])for(const e of[-1,1])bx(P,.95,.5,.12,0x15171a,e*2,0,s*1.38);OFG.place(P,x,z,ry);for(const p of P)p.m.premultiply(new T.Matrix4().makeTranslation(0,y,0));V.push(...P)};
  const SC2=[0x8c3b32,0x3b5a86,0xc9c7bf,0x2c2f34,0x6f7a6a,0xa36a2c,0xb9a35a,0x6d7278,0x5a3f5e,0x7d2e2e];
  for(const cx of[-15,-8.6])for(let lv=0;lv<3;lv++){const fl=lv<2&&rr()<.5;shell(cx+(rr()-.5)*.5,lv*1.82+(lv?.0:0),-10.15+(rr()-.5)*.3,(rr()-.5)*.08,SC2[Math.floor(rr()*SC2.length)],fl)}
  for(let k=0;k<5;k++)cyl(V,.62,.62,.42,16,0x1b1c20,-4.2,.21+k*.43,-9.4);for(let k=0;k<3;k++)cyl(V,.62,.62,.42,16,0x1b1c20,-3.1,.21+k*.43,-10.6);
  // the Wall of Crushers on its frame above the stacks, the big sign above it
  for(const x of[-18.2,4.2])bx(V,.35,10.2,.35,DARK,x,0,Z0+.45);bx(V,22.8,4.3,.2,0x3a2a1a,-7,5.75,Z0+.4);
  bx(V,17,1.6,.25,DARK,1,10.5,Z0+.4);for(const x of[-7,9])bx(V,.3,10.6,.3,DARK,x,0,Z0+.55);q('sTitle',16.6,1.38,1,11.3,Z0+.56);
  // the used-parts racks (back centre) with parts on the shelves; PARTS OUT board; the skips
  for(const rx of[-.4,4.6]){for(const dx of[-2,2])for(const dz of[-.5,.5])bx(V,.12,3.6,.12,ORANGE,rx+dx,0,-10.5+dz);for(let lv=0;lv<4;lv++)bx(V,4.2,.07,1.15,STEEL,rx,.15+lv*1.1,-10.5);
   for(let lv=0;lv<4;lv++)for(let k=0;k<4;k++){const px=rx-1.5+k,py=.22+lv*1.1,kind=Math.floor(rr()*4);if(kind===0)cyl(V,.38,.38,.28,14,0x1b1c20,px,py+.38,-10.5,Math.PI/2);else if(kind===1)bx(V,.7,.5,.6,0xc79a62,px,py,-10.5);else if(kind===2)bx(V,.75,.32,.35,0xd8dde3,px,py,-10.5);else bx(V,.6,.45,.55,0x3a3f46,px,py,-10.5)}}
  bx(V,9.6,.6,.12,DARK,2.1,3.65,-10.95);q('sPart',9.2,.5,2.1,3.95,-10.88);
  for(const x of[10.6,16.4])bx(V,.25,10.4,.25,DARK,x,0,Z0+.5);bx(V,6.3,4.3,.18,DARK,13.5,6.1,Z0+.38);q('parts',6.1,4.07,13.5,8.25,Z0+.5);
  [[14.6,0x2f6fd9,'sk0'],[17.6,0x2e8b57,'sk1']].forEach(([x,c,k],i)=>{bx(V,2.8,1.5,2,c,x,0,-10);bx(V,3,.12,2.2,DARK,x,1.5,-10);q(k,1.6,.4,x,.85,-8.98);for(let n=0;n<4;n++)bx(V,.5+rr()*.6,.3,.4+rr()*.5,[0x9aa3ae,0xb87333,0x6d7278][n%3],x-.8+n*.5,1.5,-10+(rr()-.5)*1.2,rr())});
  // the crusher: bed, walls with hazard stripes, ram housing (right end), hinge brackets, the control panel and its cab
  {const[cx,cz]=CR;bx(V,10.6,.45,5.4,DARK,cx,0,cz);for(const s of[-1,1]){bx(V,10.6,2.4,.5,YEL,cx,.45,cz+s*2.45);for(let k=0;k<10;k++)bx(V,1.05,.18,.52,k%2?DARK:0xffd34d,cx-4.75+k*1.06,2.68,cz+s*2.45)}
   bx(V,.5,2.4,4.4,YEL,cx-5.05,.45,cz);bx(V,1.8,2.9,5.4,0xc9971a,cx+6,0,cz);cyl(V,.35,.35,2.6,14,0xc8ccd2,cx+6.6,1.8,cz,0,0,Math.PI/2);bx(V,1.9,.2,5.5,DARK,cx+6,2.9,cz);
   for(const dx of[-4.4,0,4.4]){bx(V,.5,.6,.5,DARK,cx+dx,2.85,cz-2.65);cyl(V,.2,.2,3,10,0xc8ccd2,cx+dx,1.6,cz-3.05,.35,0,0)}
   bx(V,1.1,1.25,.7,0x3a3f46,cx+5.2,0,cz+3.6);bx(V,1.2,.3,.8,DARK,cx+5.2,1.25,cz+3.6);for(const[c,dx]of[[0xff3b30,-.25],[0x3ee08f,.05],[0xffd34d,.35]])cyl(V,.09,.09,.08,10,c,cx+5.2+dx,1.58,cz+3.25,Math.PI/2);
   bx(V,.12,2.2,.12,DARK,cx+4.2,0,cz+3.6);bx(V,.12,.4,.4,0xff7a1a,cx+4.2,2.2,cz+3.6)}
  // the crane rails, and the yard detail: oil drums, cones, a fire extinguisher, lamp posts
  for(const z of[JYL.RB,JYL.RF]){bx(V,46.5,.12,.32,0x5a6068,4.3,0,z);bx(V,46.5,.04,.12,0xc8ccd2,4.3,.12,z)}
  for(let k=0;k<4;k++)cyl(V,.38,.38,1.1,14,[0x2f6fd9,0xc8231c,0x2f6fd9,0x3f8f45][k],-26.6+(k%2)*.85,.55,9.2+Math.floor(k/2)*.85);
  for(let k=0;k<5;k++){bx(V,.5,.06,.5,0xe8601c,-14.5+k*1.6,0,10.4);V.push({g:new T.ConeGeometry(.2,.65,10),c:0xe8601c,m:OFG.xf(-14.5+k*1.6,.4,10.4)})}
  cyl(V,.22,.22,.9,12,0xd93a2f,-19.3,.45,-5.9);
  for(const[x,z]of[[-26.5,-3],[26.5,-1]]){cyl(V,.55,.42,.9,12,0x8a5a3a,x,.45,z+9.5);V.push({g:new T.IcosahedronGeometry(.9,0),c:0x3f8f45,m:OFG.xf(x,1.6,z+9.5,0,0,0,1,1.3,1)})}
  // per bay: the card on its post, the parts pallet, an engine hoist, the fluid drain cart
  BX.forEach((x,k)=>{const px=x+4.5,pz=-4.2;bx(V,.14,3.5,.14,STEEL,px,0,pz);bx(V,.7,.06,.5,DARK,px,0,pz);bx(V,2.24,2.05,.08,DARK,px,3.3,pz);q('card'+k,2.1,1.925,px,4.33,pz+.05);
   bx(V,2.6,.16,1.2,0x8a5a2b,x-1.3,0,JYL.PALLET);for(let n=0;n<3;n++)bx(V,2.6,.04,.14,0x6b4421,x-1.3,.16,JYL.PALLET-.45+n*.45);
   const hx=x+2,hz=-4.5;bx(V,.14,2.8,.14,ORANGE,hx,0,hz);bx(V,1.8,.14,.14,ORANGE,hx+.8,2.7,hz);bx(V,1.4,.1,.1,ORANGE,hx+.2,0,hz+.35);bx(V,1.4,.1,.1,ORANGE,hx+.2,0,hz-.35);cyl(V,.03,.03,1,6,DARK,hx+1.6,2.2,hz);
   bx(V,.9,.7,.6,0xe8b931,x+3.1,0,-3.2);cyl(V,.3,.12,.35,10,DARK,x+3.1,.88,-3.2)});
  const sm=new T.Mesh(OFG.merge(V),OFM.vc);sm.castShadow=true;sm.receiveShadow=true;S.add(sm);
  S.add(new T.Mesh(OFG.merge(GL),OFM.glass));S.add(new T.Mesh(OFG.merge(Q),A.mat()));
  // the Wall of Crushers: its own canvas (redrawn when the crew or the honour roll changes)
  JY.wallC=document.createElement('canvas');JY.wallC.width=4096;JY.wallC.height=744;JY.wallT=new T.CanvasTexture(JY.wallC);JY.wallT.colorSpace=T.SRGBColorSpace;JY.wallT.anisotropy=8;
  {const wm=new T.Mesh(new T.PlaneGeometry(22.4,4.07),new T.MeshStandardMaterial({map:JY.wallT,emissive:0xffffff,emissiveMap:JY.wallT,emissiveIntensity:.35,roughness:.8}));wm.position.set(-7,7.9,Z0+.52);S.add(wm)}
  // the gantry crane: legs on the two rails, the bridge, the trolley, the hoist cables and the grab (spreader + four arms)
  {const L=[];for(const z of[JYL.RB,JYL.RF]){bx(L,3.6,.7,.9,DARK,0,0,z);for(const s of[-1,1])bx(L,.45,10.6,.45,YEL,s*1.25,.6,z,0,0,s*-.12);bx(L,1,.6,.7,YEL,0,10.4,z)}
   for(const s of[-1,1])bx(L,.42,.85,22.6,YEL,s*.55,10.4,-.4);for(let z=-10.8;z<11;z+=1.8)bx(L,1.5,.1,.1,0xd9a520,0,10.45,z);bx(L,.2,.6,.6,DARK,.9,10.2,JYL.RF);
   JY.gan=new T.Mesh(OFG.merge(L),OFM.vc);JY.gan.castShadow=true;S.add(JY.gan)}
  {const L=[];bx(L,1.9,.8,1.7,0x3a3f46,0,0,0);bx(L,.6,.5,1.2,YEL,.9,.1,0);JY.trol=new T.Mesh(OFG.merge(L),OFM.vc);JY.trol.castShadow=true;S.add(JY.trol)}
  JY.cab=new T.InstancedMesh(new T.BoxGeometry(.06,1,.06),new T.MeshStandardMaterial({color:0x2a2d33,roughness:.5,metalness:.6}),2);JY.cab.instanceMatrix.setUsage(T.DynamicDrawUsage);JY.cab.frustumCulled=false;S.add(JY.cab);
  {const L=[];bx(L,4.2,.36,.5,0xc8231c,0,0,0);bx(L,.5,.36,3.6,0xc8231c,0,0,0);bx(L,.8,.5,.8,DARK,0,.36,0);JY.spr=new T.Mesh(OFG.merge(L),OFM.vc);JY.spr.castShadow=true;S.add(JY.spr);
   const a=[];bx(a,.16,1.9,.16,0x5a6068,0,-1.9,0);bx(a,.16,.16,.5,0x5a6068,0,-1.9,.17);JY.arm=new T.InstancedMesh(OFG.merge(a),OFM.vc,4);JY.arm.instanceMatrix.setUsage(T.DynamicDrawUsage);JY.arm.frustumCulled=false;JY.arm.castShadow=true;S.add(JY.arm)}
  // the crusher lid (hinged on the back wall, rises and presses on its guides)
  {const L=[],[cx,cz]=CR;bx(L,9.5,.4,4.3,0xc9971a,0,-.4,2.15);for(let k=-4;k<=4;k++){bx(L,.18,.3,4.2,0xa57b14,k*1.05,0,2.15);bx(L,.18,.22,4.2,0xa57b14,k*1.05,-.62,2.15)}bx(L,9.5,.22,.3,0xa57b14,0,-.62,1.2);bx(L,9.5,.22,.3,0xa57b14,0,-.62,3.1);bx(L,9.5,.18,.3,DARK,0,0,4.2);
   JY.lid=new T.Group();JY.lid.position.set(cx,JYL.HINGE,cz-2.15);const lm=new T.Mesh(OFG.merge(L),OFM.vc);lm.castShadow=true;JY.lid.add(lm);S.add(JY.lid)}
  // cubes: one instanced mesh (index 0 = the cube on the crusher / crane, 1-12 = the stack); colour per cube
  {const L=[],r2=SHOPS.rng(77),BH=JYL.BH;bx(L,2.3,BH,2.3,0xffffff,0,0,0);for(let k=0;k<16;k++){const f=k%4,w=.5+r2()*1.1,h=.2+r2()*.5,y=.1+r2()*(BH-.4),o=(r2()-.5)*1.4,sh=[0xd6d6d6,0xbdbdbd,0xe8e8e8,0x9a9a9a][k%4];
    if(f<2)bx(L,w,h,.07,sh,o,y,(f?1:-1)*1.17,0,0,(r2()-.5)*.5);else bx(L,.07,h,w,sh,(f===2?1:-1)*1.17,y,o,0,(r2()-.5)*.5,0)}
   for(const y of[.42,.92])bx(L,2.34,.05,2.34,0x4a4a4a,0,y,0);bx(L,2.32,.08,2.32,0x7a7a7a,0,BH-.04,0);
   JY.bale=new T.InstancedMesh(OFG.merge(L),OFM.vc,1+JUNKJOBS.LOAD);JY.bale.instanceMatrix.setUsage(T.DynamicDrawUsage);JY.bale.frustumCulled=false;JY.bale.castShadow=true;JY.bale.receiveShadow=true;
   const c=new T.Color(1,1,1),o=new T.Object3D();o.position.set(0,-50,0);o.scale.setScalar(.001);o.updateMatrix();for(let i=0;i<=JUNKJOBS.LOAD;i++){JY.bale.setColorAt(i,c);JY.bale.setMatrixAt(i,o.matrix)}S.add(JY.bale);JY.stackKey=null}
  // axle stands (shown when the wheels come off) and the parts on each bay's pallet
  JY.stands=BX.map(x=>{const L=[];for(const sx of[-2.2,2.2])for(const sz of[-.95,.95]){bx(L,.4,.08,.4,0xc8231c,sx,0,sz);bx(L,.1,.55,.1,0xc8231c,sx,.08,sz);bx(L,.3,.06,.3,DARK,sx,.6,sz)}const m=new T.Mesh(OFG.merge(L),OFM.vc);m.position.set(x,0,BZ);m.visible=false;S.add(m);return m});
  {const kinds=[L=>{bx(L,.9,.65,.7,0x3a3f46,0,0,0);bx(L,.7,.18,.5,0x5a6068,0,.65,0)},L=>{bx(L,.1,.85,1.25,0x9aa3ae,0,0,0,0,0,.12)},L=>{for(let k=0;k<4;k++)cyl(L,.36,.36,.24,14,0x1b1c20,0,.12+k*.25,0)},
    L=>{bx(L,.55,.45,.5,0x2b2f36,0,0,0);bx(L,.5,.6,.1,0x2b2f36,0,.45,-.2)},L=>{bx(L,.7,.5,.08,0xc8ccd2,0,0,0)},L=>{bx(L,.6,.4,.5,0xc79a62,0,0,0)}];
   JY.pal=BX.map(x=>kinds.map((f,i)=>{const L=[];f(L);const m=new T.Mesh(OFG.merge(L),OFM.vc);m.position.set(x-2.3+(i%3)*.95,.2+Math.floor(i/3)*.0,JYL.PALLET+(i<3?-.25:.3));m.visible=false;m.castShadow=true;S.add(m);return m}))}
  // the wrecks: one holder per job track (the pivot turns the car to face +x, tilts it on the hook and squashes it in the crusher)
  JY.H=[0,1,2].map(k=>{const g=new T.Group(),p=new T.Group();p.rotation.order='YXZ';p.rotation.y=Math.PI/2;g.add(p);const car=new T.Group(),wh=new T.Group();p.add(car);p.add(wh);S.add(g);
   return{k,g,p,car,wh,cur:null,id:null,lazy:false,top:2.1,len:6.6,x:0,y:0,z:0,vis:false}});
  // the tow truck (the city's tow model; rebuilt once when its model file lands)
  JY.tow={g:new T.Group(),glb:false};S.add(JY.tow.g);jyTowMesh();
  // people: 3 dismantlers (bay 3: the yard crew until a third is hired), the crusher operator, the clerk, up to 2 sellers
  JY.dm=[0,1,2].map(i=>{const m=mkP(S,'#ff7a1a',70+i,'Dismantler');m.userData.p=null;return m});
  JY.op=mkP(S,'#f2c12e',80,'Crusher Operator');JY.op.userData.p=null;JY.clerk=mkP(S,'#2f6fd9',82,'Weighbridge Clerk');
  JY.cust=[0,1].map(i=>{const m=mkP(S,null,84+i,'civ');m.visible=false;m.userData.p=null;return m});
  bizPointer('sucata',JY,(hx,hy)=>bizHit(hx,hy,JY.H.filter(L=>L.vis&&JY.A[L.k]).map(L=>({k:L.k,x:L.x,y:L.y+1.2,z:L.z,r:2.6})),JY.dm));
  JY.built=true}
 function jyTowMesh(){const T0=JY.tow;while(T0.g.children.length)T0.g.remove(T0.g.children[0]);T0.glb=!!(X&&X.cars&&X.cars.tow&&!X.cars.tow.lazyCar);
  const m=carMesh({kind:'tow',len:46,wid:17,color:'#f2a51a'});m.scale.setScalar(1.5);m.rotation.y=Math.PI/2;m.traverse(o=>{if(o.isMesh)o.castShadow=true});T0.g.add(m);T0.g.visible=false}
 // ---------- atlas painting ----------
 function jyPaintStatic(){const A=JYA,P=A.paint,txt=A.txt;
  const sg=(k,t,bg,fg,sz)=>P(k,(x,W,H)=>{x.fillStyle=bg;x.fillRect(0,0,W,H);x.fillStyle='rgba(255,255,255,.18)';x.fillRect(0,0,W,5);txt(x,t,W/2,H/2+3,W-30,sz||60,fg)});
  P('sTitle',(x,W,H)=>{x.fillStyle='#16181c';x.fillRect(0,0,W,H);x.fillStyle='#a08a66';x.fillRect(0,0,W,10);x.fillRect(0,H-10,W,10);txt(x,'TORQUEBLUEPRINT SALVAGE',W/2,H/2+3,W-120,96,'#ffffff');
   x.strokeStyle='#ffd34d';x.lineWidth=6;for(const s of[-1,1]){x.beginPath();x.moveTo(W/2+s*(W/2-40),H*.3);x.lineTo(W/2+s*(W/2-90),H*.3);x.moveTo(W/2+s*(W/2-40),H*.7);x.lineTo(W/2+s*(W/2-110),H*.7);x.stroke()}});
  sg('sOff','WEIGHBRIDGE OFFICE · WE PAY TC','#16181c','#ffd34d',56);sg('sPart','USED PARTS → AUTO PARTS','#16181c','#ffb36b',58);
  for(let k=0;k<3;k++)sg('sBay'+k,'BAY '+(k+1),'#22252b','#ffd34d',64);
  sg('sk0','STEEL','#16181c','#ffffff',44);sg('sk1','ALUMINIUM','#16181c','#ffffff',44);sg('sk2','COPPER','#16181c','#ffffff',44);sg('sSWL','SWL 5 t · 11,000 lb','#ffd34d','#16181c',40);
  sg('sIn','IN · WEIGHBRIDGE ▶','#ffd34d','#16181c',46);sg('sOut','EXIT ▶','#2e8b57','#ffffff',60);
  P('crane',(x,W,H)=>{x.fillStyle='#ffd34d';x.fillRect(0,0,W,H);txt(x,'GANTRY CRANE · SWL 5 t / 11,000 lb',W/2,H/2+2,W-30,44,'#16181c')});
  // prices: today's steel price and what goes with it (the same for everyone: from the day's jobs)
  const E=JUNKJOBS,d=Math.floor(E.now()/86400),pt=E.ppt(d);
  P('prices',(x,W,H)=>{x.fillStyle='#10161e';x.fillRect(0,0,W,H);x.strokeStyle='#a08a66';x.lineWidth=10;x.strokeRect(5,5,W-10,H-10);txt(x,'WE BUY SCRAP CARS',W/2,44,W-40,42,'#ffd34d');txt(x,'TODAY (UTC) · PAID IN TC',W/2,84,W-40,22,'#9aa3ae',700);
   const L=[['STEEL · per tonne',`${pt} TC/t`],['STEEL · per US ton',`${Math.round(pt/1.10231)} TC`],['Catalytic converter','from 55 TC'],['Battery · lead-acid','8 TC'],['Reusable parts','8% bonus'],['Depollution','−18 TC'],['Tow-in · 24H TOWING','−35 TC']];
   L.forEach(([a,b],i)=>{const y=134+i*46;x.fillStyle=i%2?'#18212c':'#141c26';x.fillRect(18,y-20,W-36,40);txt(x,a,32,y+1,280,22,'#eef3fb',700,null,'left');txt(x,b,W-32,y+1,170,24,'#ffd34d',800,A.MONO,'right')});
   txt(x,`1 t = 1,000 kg = 2,205 lb · bring the V5 or the plate`,W/2,H-30,W-40,18,'#6b7280',600)})}
 // the latest SCRAP PURCHASE RECEIPT with its PAID OUT stamp
 function jyPaintReceipt(j){const A=JYA,txt=A.txt,E=JUNKJOBS;A.paint('inv',(x,W,H)=>{x.fillStyle='#fdfcf8';x.fillRect(0,0,W,H);x.fillStyle='#a08a66';x.fillRect(0,0,W,14);
  txt(x,'TORQUEBLUEPRINT SALVAGE',W/2,48,W-40,32,'#16181c');txt(x,'SCRAP PURCHASE RECEIPT',W/2,86,W-40,28,'#7a5a2a',800);
  if(!j){txt(x,E.open()?'No receipts yet today':'OPENING SOON',W/2,300,W-60,28,'#6b7280',700);return}
  const w=jyWho(j),rows=[['RECEIPT',`${j.ticket} · JOB ${j.no}`],['DATE',`${new Date(j.st[8]*1000).toISOString().slice(0,10)} · ${BIZP.hm(j.st[8])}`],['SELLER',w?`★ ${w}`:j.anon?'City of Motoropolis · abandoned':'Insurance write-off'],
   ['VEHICLE',j.model],['PLATE',j.plate],['ODOMETER',BIZP.kmmi(j.km)],['WEIGH-IN',jyKg(j.kg,j.lb)]];
  rows.forEach(([a,b],i)=>{const y=122+i*29;txt(x,a,24,y,120,19,'#6b7280',700,null,'left');txt(x,b,150,y,W-170,21,'#16181c',700,null,'left')});
  let y=122+rows.length*29+2;x.fillStyle='#22252b';x.fillRect(18,y,W-36,3);y+=26;txt(x,'WEIGHED · PAID',24,y,200,19,'#6b7280',800,null,'left');txt(x,'TC',W-24,y,80,19,'#6b7280',800,null,'right');
  for(const[a,v]of j.lines){y+=31;txt(x,a,24,y,W-140,19,'#16181c',700,null,'left');txt(x,v.toLocaleString('en-US'),W-24,y,100,21,v<0?'#c8231c':'#16181c',700,A.MONO,'right')}
  y+=20;x.fillStyle='#22252b';x.fillRect(18,y,W-36,3);y+=32;txt(x,'PAID TO THE SELLER',24,y,230,24,'#16181c',800,null,'left');txt(x,E.tc(j.total),W-24,y,200,28,'#16181c',800,A.MONO,'right');
  y+=32;txt(x,`${j.why.svc} · CUBE ${jyKg(j.cube,j.cubeLb)}`,W/2,y,W-40,18,'#4a4f57',700);
  BIZP.stamp(A,x,W*.64,H-92,'PAID OUT','200,35,28',270,90,64);
  txt(x,`Steel today ${j.pt} TC per tonne · thank you!`,W/2,H-22,W-40,18,'#4a4f57',700)})}
 // WEIGHBRIDGE · TODAY: cars in, tonnes, TC paid out, cubes, parts; the latest weigh tickets
 function jyPaintLog(t){const A=JYA,txt=A.txt,E=JUNKJOBS,lg=E.log(t);A.paint('log',(x,W,H)=>{x.fillStyle='#0d1014';x.fillRect(0,0,W,H);x.strokeStyle='#a08a66';x.lineWidth=10;x.strokeRect(5,5,W-10,H-10);
  txt(x,'WEIGHBRIDGE · TODAY (UTC)',W/2,40,W-40,34,'#ffd34d');x.fillStyle='#1c1a14';x.fillRect(22,64,W-44,96);
  txt(x,`${lg.n} CARS IN · ${(lg.kg/1000).toFixed(1)} t / ${(lg.kg/907.185).toFixed(1)} US tons`,W/2,94,W-60,30,'#ffffff',800,A.MONO);txt(x,`PAID OUT ${E.tc(lg.tc)} · ${lg.cubes} CUBES · ${lg.parts} PARTS`,W/2,134,W-60,26,'#ffd34d',800,A.MONO);
  txt(x,'LATEST WEIGH TICKETS',W/2,186,W-40,22,'#9aa3ae',800);
  const L=[];if(E.open())for(let g=Math.floor(t/E.STEP);L.length<6&&g>Math.floor(t/E.STEP)-12;g--){const j=E.job(g);if(j.st[1]+20<=t)L.push(j)}
  L.forEach((j,i)=>{const y=222+i*42,w=jyWho(j);x.fillStyle=i%2?'#151a20':'#11161b';x.fillRect(22,y-18,W-44,38);txt(x,j.ticket,34,y+1,120,18,'#9fd0ff',700,A.MONO,'left');
   txt(x,w?`★ ${w}`:j.plate,168,y+1,190,18,'#eef3fb',700,null,'left');txt(x,jyKg(j.kg,j.lb),W-34,y+1,220,18,'#ffd34d',700,A.MONO,'right')});
  if(!L.length)txt(x,E.open()?'Nothing weighed yet today':'CLOSED',W/2,300,W-60,24,'#6b7280',700);
  txt(x,'Torque Coins (TC) · display only for now',W/2,H-22,W-40,17,'#6b7280',600)})}
 // PARTS OUT: the parts pulled lately, on their way to the Auto Parts store's used shelf
 function jyPaintParts(t){const A=JYA,txt=A.txt,E=JUNKJOBS,L=E.partsOut(t,8);A.paint('parts',(x,W,H)=>{x.fillStyle='#10161e';x.fillRect(0,0,W,H);x.strokeStyle='#ff7a1a';x.lineWidth=10;x.strokeRect(5,5,W-10,H-10);
  txt(x,'PARTS OUT · USED PARTS',W/2,40,W-40,38,'#ffb36b');x.fillStyle='#ff7a1a';x.fillRect(24,64,W-48,3);
  txt(x,'SKU',34,86,80,16,'#9aa3ae',800,null,'left');txt(x,'PART · FROM',140,86,200,16,'#9aa3ae',800,null,'left');txt(x,'GRADE',W-170,86,80,16,'#9aa3ae',800,null,'right');txt(x,'SHELF PRICE',W-34,86,130,16,'#9aa3ae',800,null,'right');
  L.forEach(({p,j},i)=>{const y=118+i*40;x.fillStyle=i%2?'#18212c':'#141c26';x.fillRect(18,y-18,W-36,36);txt(x,p.sku,34,y+1,96,18,'#9fd0ff',700,A.MONO,'left');
   txt(x,`${p.n.toUpperCase()} · ${j.model}`,140,y+1,W-370,18,'#eef3fb',700,null,'left');txt(x,p.grade,W-196,y+1,40,20,p.grade==='A'?'#5cc98a':p.grade==='B'?'#ffd34d':'#ffb36b',800,null,'center');txt(x,E.tc(p.each),W-34,y+1,130,18,'#ffd34d',800,A.MONO,'right')});
  if(!L.length)txt(x,E.open()?'No parts pulled yet':'CLOSED',W/2,240,W-60,26,'#6b7280',700);
  x.fillStyle='#22252b';x.fillRect(18,H-58,W-36,40);txt(x,isOpen('pecas')?'TO AUTO PARTS · picked up by the parts van, sold on the USED shelf':'FOR SALE AT THE YARD GATE',W/2,H-38,W-60,18,isOpen('pecas')?'#5cc98a':'#9aa3ae',700)})}
 // the weighbridge display: the weight on the deck (counts up as the wreck settles)
 function jyPaintScale(kg,on){const A=JYA,txt=A.txt;A.paint('scale',(x,W,H)=>{x.fillStyle='#050807';x.fillRect(0,0,W,H);x.strokeStyle='#2a2f36';x.lineWidth=8;x.strokeRect(4,4,W-8,H-8);
  txt(x,on?`${Math.round(kg).toLocaleString('en-US')} kg`:'0 kg',W/2,58,W-30,72,on?'#ff3b30':'#5a1f1a',800,A.MONO);txt(x,on?`${Math.round(kg*2.20462).toLocaleString('en-US')} lb · STABLE`:'READY · DRIVE ON',W/2,124,W-30,34,on?'#ffb36b':'#4a2a20',800,A.MONO)})}
 // the Wall of Crushers: the crew posts and the residents whose cars went through the crusher this week
 function jyCrew(){const E=JUNKJOBS;return[[E.ROLE_CR,0,'CRUSHER · CRANE'],['Dismantler',0,'BAY 1'],['Dismantler',1,'BAY 2'],['Dismantler',2,'BAY 3'],[E.ROLE_CL,0,'WEIGHBRIDGE']].map(([r,k,p])=>({r,k,p,n:staffOf('sucata',r,k)}))}
 function jyNext(r){const L=(typeof WAITING==='object'&&WAITING&&WAITING[r])||[];return L.find(n=>!JUNKJOBS.hiddenName(n))||null}
 function jyPaintWall(t){const E=JUNKJOBS,c=JY.wallC,x=c.getContext('2d'),W=c.width,H=c.height,FN="'Barlow Condensed','Arial Narrow',sans-serif";
  const T_=(s,cx,cy,mw,sz,col,w)=>{s=String(s);let f=sz;x.font=`${w||800} ${f}px ${FN}`;while(x.measureText(s).width>mw&&f>14){f-=2;x.font=`${w||800} ${f}px ${FN}`}x.fillStyle=col;x.fillText(s,cx,cy)};
  x.textAlign='center';x.textBaseline='middle';x.fillStyle='#5a3d22';x.fillRect(0,0,W,H);x.fillStyle='rgba(0,0,0,.35)';for(let i=14;i<W;i+=26)for(let j=14;j<H;j+=26){x.beginPath();x.arc(i,j,3,0,Math.PI*2);x.fill()}
  x.fillStyle='#ffd34d';x.fillRect(W/2-760,12,1520,76);T_('WALL OF CRUSHERS · THE SALVAGE CREW',W/2,52,1460,62,'#071a2d');
  // crew posts
  const crew=jyCrew(),pw=500,px0=40;crew.forEach((q,i)=>{const cx=px0+i*(pw+18),cy=120,ok=q.n&&!E.hiddenName(q.n);x.fillStyle=q.n?'#e9b531':'#3a2c1c';x.fillRect(cx,cy,pw,560);x.fillStyle='rgba(0,0,0,.2)';x.fillRect(cx,cy+552,pw,8);
   x.fillStyle=q.n?'#2b1f05':'#16181c';x.fillRect(cx,cy,pw,92);T_(q.r.toUpperCase(),cx+pw/2,cy+48,pw-30,52,q.n?'#ffd34d':'#ffb36b');T_(q.p,cx+pw/2,cy+132,pw-30,40,q.n?'#5a3d0e':'#9aa3ae',700);
   if(q.n){T_(ok?'★ '+q.n:q.r.toUpperCase(),cx+pw/2,cy+300,pw-36,ok?84:56,'#2b1f05');T_('ON SHIFT',cx+pw/2,cy+420,pw-40,40,'#2e7d4f',800)}
   else{T_('JOB OPEN',cx+pw/2,cy+260,pw-30,96,'#ff5a4f',900);T_(`Comment WORKSHOP ${q.r.toUpperCase()}`,cx+pw/2,cy+356,pw-30,36,'#eef3fb',700);const nx=jyNext(q.r);T_(nx?`NEXT IN LINE: ★ ${nx}`:'BE THE FIRST IN LINE',cx+pw/2,cy+452,pw-30,32,nx?'#ffd34d':'#9aa3ae',700)}});
  // the honour roll
  const hx=px0+5*(pw+18)+20,hw=W-hx-40,L=E.honour(t,12);x.fillStyle='#2b1f05';x.fillRect(hx,120,hw,92);T_('CRUSHED THIS WEEK · THANK YOU',hx+hw/2,166,hw-30,50,'#ffd34d');
  L.forEach((j,i)=>{const col=i%2,row=Math.floor(i/2),cx=hx+col*(hw/2)+8,cy=228+row*76,w=hw/2-16;x.fillStyle='#e9b531';x.fillRect(cx,cy,w,66);x.fillStyle='rgba(0,0,0,.18)';x.fillRect(cx,cy+61,w,5);
   T_(`★ ${j.name}`,cx+w/2,cy+24,w-20,34,'#2b1f05');T_(j.model.toUpperCase(),cx+w/2,cy+50,w-20,22,'#5a3d0e',700)});
  if(!L.length)T_(E.open()?'Sell us your old car: the cube gets your name here':'OPENING SOON',hx+hw/2,420,hw-40,40,'#eef3fb',700);
  JY.wallT.needsUpdate=true}
 // ---------- per frame ----------
 const jyE=bizEase,jyL=(a,b,u)=>a+(b-a)*u;
 // the gantry crane at time t: the lift in progress (stage 2 scale -> bay, 5 bay -> crusher, 7 crusher -> stack) or parked
 const JYC={x:25.6,z:-1.6,y:7,open:1,hold:null,holdY:0,lift:null};
 function jyStackPos(i){return{x:JYL.STX,y:Math.floor(i/3)*JYL.BH,z:JYL.STK[i%3]}}
 function jyPlace(a,i){const j=a.j,L=JY.H[j.bay],{BX,BZ,SC,LANE,CR}=JYL;
  if(i===2)return[{x:SC,y:.18,z:LANE,h:L.top},{x:BX[j.bay],y:0,z:BZ,h:L.top}];
  if(i===5)return[{x:BX[j.bay],y:0,z:BZ,h:L.top},{x:CR[0],y:JYL.FLOOR,z:CR[1],h:L.top}];
  const p=jyStackPos(((j.g%JUNKJOBS.LOAD)+JUNKJOBS.LOAD)%JUNKJOBS.LOAD);return[{x:CR[0],y:JYL.FLOOR,z:CR[1],h:JYL.BH},{x:p.x,y:p.y,z:p.z,h:JYL.BH}]}
 function jyCrane(A0,t){const C=JYC,E=JUNKJOBS,LT=E.LIFT,[ix,iz]=JYL.IDLE;let f=null;
  for(const a of A0){if(!a)continue;for(const i of[2,5,7]){const u=t-a.j.st[i];if(u>=0&&u<LT+25){f={a,i,u};break}}if(f)break}
  C.lift=f;C.hold=null;C.open=1;if(!f){C.x=ix;C.z=iz;C.y=7.2;return C}
  const[P,Q]=jyPlace(f.a,f.i),u=f.u,HI=f.i===7?7.6:Math.max(6.8,3.4+P.h+.3),gs=P.y+P.h+.25,gd=Q.y+Q.h+.25;
  if(u<22){const k=jyE(u/22);C.x=jyL(ix,P.x,k);C.z=jyL(iz,P.z,k);C.y=HI}
  else if(u<30){C.x=P.x;C.z=P.z;C.y=jyL(HI,gs,jyE((u-22)/8));C.open=1-(u-22)/8}
  else if(u<40){C.x=P.x;C.z=P.z;C.y=jyL(gs,HI,jyE((u-30)/10));C.open=0;C.hold=f}
  else if(u<68){const k=jyE((u-40)/28);C.x=jyL(P.x,Q.x,k);C.z=jyL(P.z,Q.z,k);C.y=HI;C.open=0;C.hold=f}
  else if(u<78){C.x=Q.x;C.z=Q.z;C.y=jyL(HI,gd,jyE((u-68)/10));C.open=0;C.hold=f}
  else if(u<LT){C.x=Q.x;C.z=Q.z;C.y=jyL(gd,HI,jyE((u-78)/12));C.open=Math.min(1,(u-78)/4)}
  else{const k=jyE((u-LT)/25);C.x=jyL(Q.x,ix,k);C.z=jyL(Q.z,iz,k);C.y=jyL(HI,7.2,k)}
  C.holdY=C.y-(f.i===7?JYL.BH:P.h)-.25;return C}
 // the crusher at time t: lid angle (0 closed, -PI/2 open), lid height, the squash of the car inside, the cube shown?
 function jyCrush(A0,t){const E=JUNKJOBS,o={rot:-Math.PI/2,y:JYL.HINGE,a:null,u:0};const a=A0.find(q=>q&&q.s===6);if(!a)return o;const u=t-a.j.st[6];o.a=a;o.u=u;
  if(u<25)o.rot=-Math.PI/2*(1-jyE(u/25));else if(u<170){o.rot=0;o.y=jyL(JYL.HINGE,JYL.LOW,jyE(Math.min(1,(u-25)/85)))}else if(u<185){o.rot=0;o.y=jyL(JYL.LOW,JYL.HINGE,jyE((u-170)/15))}else o.rot=-Math.PI/2*jyE((u-185)/25);return o}
 // where a job's wreck is: {x, y, z, tilt, sy, sl (length squash), vis, off (wheels off), bale}
 const JYP={x:0,y:0,z:0,tilt:0,sy:1,sl:1,vis:false,off:false,bale:false};
 function jyPose(a,t,C,K){const o=JYP,j=a.j,s=a.s,L=JY.H[j.bay],{BX,BZ,SC,LANE,CR}=JYL;o.tilt=0;o.sy=1;o.sl=1;o.vis=true;o.off=false;o.bale=false;o.y=0;
  if(C.hold&&C.hold.a.j===j){const[P]=jyPlace(a,C.hold.i);o.x=C.x;o.z=C.z;o.y=C.holdY;if(C.hold.i===7){o.vis=false;o.bale=true}else o.off=C.hold.i===5&&j.wheels;void P;return o}
  if(s===0){const u=t-j.st[0];if(j.towed){const tx=jyTowX(j,L,u);if(u<100){o.x=tx-1.6;o.y=1.05}else{const k=jyE(Math.min(1,(u-100)/40));o.x=jyL(tx-1.6,SC,k);o.y=jyL(1.05,.18,k);o.tilt=.16*Math.sin(Math.PI*k)}o.z=LANE;return o}else o.x=jyL(-40,SC,jyE(Math.min(1,u/110)));o.z=LANE;o.y=o.x>SC-5.4&&o.x<SC+5.4?.18:.02;return o}
  if(s===1||(s===2&&t-j.st[2]<30)){o.x=SC;o.z=LANE;o.y=.18;return o}
  if(s<=4||(s===5&&t-j.st[5]<30)){o.x=BX[j.bay];o.z=BZ;o.off=j.wheels&&(s===5||(s===4&&a.inS>(j.st[5]-j.st[4])*.25));return o}
  if(s===5||s===6){o.x=CR[0];o.z=CR[1];o.y=JYL.FLOOR;o.off=j.wheels;if(s===6&&K.a===a){const u=K.u,H=Math.max(.6,L.top);if(u>=25)o.sy=Math.max(.3,Math.min(1,(K.y-.4-JYL.FLOOR)/H));if(u>=110)o.sl=jyL(1,.36,jyE(Math.min(1,(u-110)/60)));if(u>=170){o.vis=false;o.bale=u>=185}}return o}
  if(s===7){o.vis=false;o.bale=true;const[,Q]=jyPlace(a,7);if(t-j.st[7]<30){o.x=CR[0];o.y=JYL.FLOOR;o.z=CR[1]}else{o.x=Q.x;o.y=Q.y;o.z=Q.z}return o}
  o.vis=false;return o}
 // the tow truck's x along the lane at u seconds into TOWED IN (its wreck hangs behind it), then it drives off through the EXIT
 const jyTowX=(j,L,u)=>{const fx=JYL.SC+3.6+L.len/2;return u<100?jyL(-42,fx,jyE(u/100)):fx};
 function syncJunk(dt){const E=JUNKJOBS,t=E.now(),A0=E.bays(t);JY.A=A0;JY.t=t;
  const C=jyCrane(A0,t),K=jyCrush(A0,t);
  // crane: gantry along x, trolley along z, cables, spreader and arms
  JY.gan.position.set(C.x,0,0);JY.trol.position.set(C.x,JYL.TROLLEY,C.z);JY.spr.position.set(C.x,C.y,C.z);
  const o3=JY._o3||(JY._o3=new T.Object3D()),cl=JYL.TROLLEY-(C.y+.86);
  for(let k=0;k<2;k++){o3.position.set(C.x+(k?.5:-.5),C.y+.86+cl/2,C.z);o3.rotation.set(0,0,0);o3.scale.set(1,Math.max(.01,cl),1);o3.updateMatrix();JY.cab.setMatrixAt(k,o3.matrix)}JY.cab.instanceMatrix.needsUpdate=true;
  const bale=C.lift&&C.lift.i===7,sx=bale?1.32:1.9,sz=(bale?1.32:1.62)+C.open*.45;
  for(let k=0;k<4;k++){const ex=k%2?1:-1,ez=k<2?1:-1;o3.position.set(C.x+ex*sx,C.y,C.z+ez*sz);o3.rotation.set(0,ez>0?Math.PI:0,0);o3.scale.set(1,bale?.85:1,1);o3.updateMatrix();JY.arm.setMatrixAt(k,o3.matrix)}JY.arm.instanceMatrix.needsUpdate=true;
  JY.lid.rotation.x=K.rot;JY.lid.position.y=K.y;
  // wrecks
  let cube=null;JY.H.forEach((L,k)=>{const a=A0[k];
   if(bizCar(L,a,JYL.CS)&&L.cur){const sc=L.p.scale.clone(),rx=L.p.rotation.x;L.p.scale.set(1,1,1);L.p.rotation.x=0;L.g.updateMatrixWorld(true);const bb=JY._bb||(JY._bb=new T.Box3());bb.setFromObject(L.cur.g);
    L.top=Math.max(1.2,bb.max.y-L.g.position.y);L.len=Math.max(4,bb.max.x-bb.min.x);L.p.scale.copy(sc);L.p.rotation.x=rx;
    if(a&&(a.j.crash||a.j.flood))L.cur.g.traverse(m=>{if(m.isMesh&&m.material&&(m.material===OFM.glass||(m.material.transparent&&m.material.opacity<.98)))m.visible=false})}
   if(!a){L.g.visible=false;L.vis=false;JY.stands[k].visible=false;for(const m of JY.pal[k])m.visible=false;return}
   const p=jyPose(a,t,C,K);L.x=p.x;L.y=p.y;L.z=p.z;L.vis=p.vis;L.g.visible=p.vis;L.g.position.set(p.x,p.y,p.z);L.p.rotation.x=-p.tilt;L.p.scale.set(1,p.sy,p.sl);
   L.wh.visible=!p.off;if(L.cur&&L.cur.hub)L.cur.hub.visible=p.off;
   JY.stands[k].visible=p.off&&p.vis&&Math.abs(p.x-JYL.BX[k])<.1&&p.y<.05;
   if(p.bale)cube={a,x:p.x,y:p.y,z:p.z};
   // the parts on the bay's pallet: they pile up during PARTS OUT and stay until the next wreck's depollution
   const j=a.j,s=a.s,N=Math.min(6,j.parts.length),n=s<4?0:s===4?Math.ceil(N*Math.min(1,a.inS/Math.max(1,j.st[5]-j.st[4]))):N;JY.pal[k].forEach((m,i)=>{m.visible=i<n})});
  // cubes: the one on the crusher / crane and the stack of the current load
  {const B=JY.bale,c=JY._c||(JY._c=new T.Color());if(cube){o3.position.set(cube.x,cube.y,cube.z);o3.rotation.set(0,(cube.a.j.g%4)*.04,0);o3.scale.setScalar(1);c.set(cube.a.j.color);B.setColorAt(0,c)}else{o3.position.set(0,-50,0);o3.scale.setScalar(.001)}
   o3.updateMatrix();B.setMatrixAt(0,o3.matrix);
   const S2=E.stack(t),sk=S2.join(',');if(sk!==JY.stackKey){JY.stackKey=sk;for(let i=0;i<E.LOAD;i++){const g=S2[i];if(g==null){o3.position.set(0,-50,0);o3.scale.setScalar(.001)}else{const q=jyStackPos(((g%E.LOAD)+E.LOAD)%E.LOAD);o3.position.set(q.x,q.y,q.z);o3.rotation.set(0,((g*7)%5-2)*.03,0);o3.scale.setScalar(1);c.set(E.job(g).color);B.setColorAt(i+1,c)}o3.updateMatrix();B.setMatrixAt(i+1,o3.matrix)}}
   B.instanceMatrix.needsUpdate=true;if(B.instanceColor)B.instanceColor.needsUpdate=true}
  // the tow truck: TOWED IN (arrives with the wreck on its hook), then drives off through the EXIT in the first 30 s of WEIGH-IN
  {if(!JY.tow.glb&&X&&X.cars&&X.cars.tow&&!X.cars.tow.lazyCar)jyTowMesh();let tx=null,tj=null;
   for(const a of A0){if(!a||!a.j.towed)continue;const j=a.j,L=JY.H[j.bay];if(a.s===0){tx=jyTowX(j,L,t-j.st[0]);tj=j}else if(a.s===1&&t-j.st[1]<30){tx=jyTowX(j,L,999)+jyE((t-j.st[1])/30)*44;tj=j}if(tj)break}
   JY.tow.g.visible=tx!=null&&tx>-31&&tx<31;if(tx!=null)JY.tow.g.position.set(tx,0,JYL.LANE);JY.towJ=tj}
  jyBoards(A0,t,C);jyPeople(A0,t,dt,C,K)}
 function jyBoards(A0,t,C){const V=JY.v,E=JUNKJOBS;let up=0;
  A0.forEach((a,k)=>{const key=a?[a.j.g,a.s,a.s<E.RD?Math.ceil(a.left/60):0,a.s===4?Math.floor(a.inS/30):0,E.staffName(a.j),jyWho(a.j)].join('|'):'free'+Math.floor(t/E.STEP)+E.open();if(V['c'+k]!==key){V['c'+k]=key;BIZP.card(JYA,'card'+k,k,a,t,E,JYO.card);up=1}});
  const ak=A0.map(a=>a?a.j.g+':'+a.s+':'+(a.s<E.RD?Math.ceil(a.left/60):0)+':'+E.staffName(a.j):'-').join(',')+'#'+BIZP.hm(t);if(V.kan!==ak){V.kan=ak;BIZP.board(JYA,'kan',A0,t,E,JYO.board);up=1}
  // the receipt + the log: when a seller is paid; the parts board when a car leaves its bay
  let pj=null;if(E.open())for(let g=Math.floor(t/E.STEP);g>Math.floor(t/E.STEP)-6;g--){const j=E.job(g);if(j.st[8]<=t){pj=j;break}}
  const rk=(pj?pj.g:'-')+E.open();if(V.inv!==rk){V.inv=rk;jyPaintReceipt(pj);up=1}
  const lk=E.log(t);const lkk=[lk.n,lk.kg,lk.tc,lk.cubes,lk.parts,Math.floor(t/E.STEP),E.open()].join('|');if(V.log!==lkk){V.log=lkk;jyPaintLog(t);up=1}
  const pk=E.partsOut(t,1).map(q=>q.j.g).join()+isOpen('pecas')+E.open();if(V.parts!==pk){V.parts=pk;jyPaintParts(t);up=1}
  // the scale: the wreck on the deck (counts up for 6 s once it is down)
  let kg=0,on=false;for(const a of A0){if(!a)continue;const j=a.j,u0=t-j.st[0],u2=t-j.st[2];if((a.s===0&&u0>(j.towed?140:110))||a.s===1||(a.s===2&&u2<30)){on=true;const since=a.s===0?u0-(j.towed?140:110):a.s===1?t-j.st[1]+(j.st[1]-j.st[0]-(j.towed?140:110)):99;kg=j.kg*Math.min(1,since/6);break}}
  const sck=on?String(Math.round(kg/10)):'off';if(V.sc!==sck){V.sc=sck;jyPaintScale(Math.round(kg/10)*10,on);up=1}
  if(up)JYA.tex.needsUpdate=true;
  // the Wall of Crushers: when the crew, the waiting list or the honour roll changes
  const wk=jyCrew().map(q=>q.n+':'+jyNext(q.r)).join('|')+'#'+E.honour(t,12).map(j=>j.g).join(',')+(window.__HIDE||[]).length+E.open();if(V.wall!==wk){V.wall=wk;jyPaintWall(t)}}
 // people: dismantlers at their bay, the crusher operator follows the crane / runs the crusher, the clerk at the desk, sellers
 const JY_IDLE=JYL.BX.map(x=>[x-1.6,3.2,Math.PI]);
 function jyPeople(A0,t,dt,C,K){const{BX,BZ}=JYL;
  JY.dm.forEach((m,i)=>{const a=A0[i];let x,z,ang;const s=a?a.s:-1,bx=BX[i];
   if(s===3){x=bx+4.3;z=BZ+1.3;ang=-Math.PI/2}else if(s===4){const L=JY.H[i],ph=simTime*.22+i*2.1;x=bx+Math.sin(ph)*Math.min(2.6,L.len/2-.6);z=BZ+2.45;ang=Math.PI}
   else{[x,z,ang]=JY_IDLE[i];x+=Math.sin(simTime*.3+i)*.3}bizMove(m,x,z,ang,dt);m.visible=true});
  // crusher operator: on the remote under the crane while it lifts, at the control panel otherwise
  {const px=JYL.CR[0]+4.5;let x=px+.2,z=3.7,ang=-2.4;if(C.lift){x=clamp(C.x-1.6,-13.5,px);z=4.7;ang=Math.atan2(C.x-x,C.z-z)}else if(K.a){x=px-.1;z=3.6;ang=-2.5}bizMove(JY.op,x,z,ang,dt,3.6);JY.op.visible=true}
  putP(JY.clerk,{x:JYL.DESK[0],z:JYL.DESK[1]-.85,ang:Math.sin(simTime*.6)*.35},false);
  // sellers: residents only (never the yard's own staff), the first two by job
  const staff=['Dismantler','Dismantler','Dismantler'].map((r,k)=>staffOf('sucata',r,k)).concat(staffOf('sucata',JUNKJOBS.ROLE_CR,0),staffOf('sucata',JUNKJOBS.ROLE_CL,0));
  const cs=A0.filter(a=>a&&jyWho(a.j)&&!staff.includes(a.j.name)&&a.s>=1).sort((p,q)=>p.j.g-q.j.g).slice(0,2);
  JY.cust.forEach((m,i)=>{const a=cs[i];if(!a){m.visible=false;m.userData.a=null;m.userData.p=null;return}const j=a.j,[dx,dz]=JYL.DESK;let x,z,ang=Math.PI,vis=true;
   if(a.s===1){x=dx-.4+i*.9;z=dz+1.25}else if(a.s===8&&t-j.st[8]<45){x=dx-.4+i*.9;z=dz+1.25}else if(a.s>=8){x=-31;z=JYL.LANE+1.5;ang=-Math.PI/2;const p=m.userData.p;if(p&&p.x<-28.6)vis=false}else{x=JYL.BENCH[0]+i*1.1;z=JYL.BENCH[1]-.2;ang=Math.PI}
   if(!m.userData.p)m.userData.p={x:a.s===1?-30:x,z:a.s===1?JYL.LANE:z};m.visible=vis;m.userData.a=vis?a:null;bizMove(m,x,z,ang,dt,3)})}
 function labelsJunk(){const E=JUNKJOBS;hctx.textAlign='center';hctx.textBaseline='middle';const sz=clamp(1100/cam.dist,14,26),sel=(JY.pin||JY.hover||{});
  JY.H.forEach(L=>{const a=JY.A[L.k];if(!a||!L.vis)return;const s=toHud(L.x,L.y+L.top*(L.p.scale.y)+.9,L.z);if(!s)return;const w=jyWho(a.j),on=sel.k===L.k;
   pill(w?'★ '+w:a.j.plate,s.x,s.y,sz*(on?1.08:1),w?'rgba(255,122,26,.95)':'#fafafa',w?'#1d0f02':'#111',on?'#ffffff':undefined)});
  if(JY.tow.g.visible&&JY.towJ){const n=E.towDriver(JY.towJ),p=JY.tow.g.position;tag(p.x,5.2,p.z,n&&!E.hiddenName(n)?`★ ${n} · TOW TRUCK DRIVER`:'24H TOWING',n?'rgba(242,165,26,.95)':'rgba(16,19,24,.8)',n?'#1d0f02':'#ffd34d')}
  // staff tags (hidden names show the role only)
  const st=(m,n,role,extra,y)=>{if(!m||!m.visible)return;const R=role.toUpperCase(),ok=n&&!E.hiddenName(n);tag(m.position.x,y||4.6,m.position.z,n?(ok?`★ ${n} · ${R}`:R)+(extra||''):`${R} · JOB OPEN · Comment WORKSHOP ${R}`,n?'rgba(46,139,87,.95)':'rgba(16,19,24,.8)',n?'#fff':'#9aa3ae')};
  JY.dm.forEach((m,i)=>{const a=JY.A[i];st(m,staffOf('sucata','Dismantler',i),'Dismantler',a&&a.s>=3&&a.s<=4?' · '+a.j.no:'')});
  st(JY.op,E.crusherOp(),E.ROLE_CR,JYC.lift?' · ON THE CRANE':'');st(JY.clerk,E.clerk(),E.ROLE_CL,'',4.4);
  JY.cust.forEach(m=>{const a=m.userData.a;if(!m.visible||!a)return;const w=jyWho(a.j);if(!w)return;
   tag(m.position.x,3.6,m.position.z,`★ ${w} · `+(a.s===1?`WEIGH-IN · ${jyKg(a.j.kg,a.j.lb)}`:a.s>=8?`PAID ${E.tc(a.j.total)}`:`SELLING THE ${a.j.model.toUpperCase()}`))});
  if(E.open()){const S2=E.stack(JY.t),s=toHud(JYL.STX,Math.ceil(Math.max(1,S2.length)/3)*JYL.BH+1.2,JYL.STK[1]);if(s)pill(`NEXT LOAD · ${S2.length}/${E.LOAD} CUBES`,s.x,s.y,sz*.8,'rgba(16,19,24,.85)','#ffd34d')}
  hctx.globalAlpha=1;lockedNote('sucata');header('INSIDE THE JUNKYARD · TORQUEBLUEPRINT SALVAGE');
  bizPanelLine(bizLine(E,JY,JY.A,JY.A.map((a,k)=>a&&a.s>=3&&a.s<=4?a:null),'is between wrecks · sorting the parts shelf'),'#a08a66')}
