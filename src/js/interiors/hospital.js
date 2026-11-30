//@ interiors/hospital.js - INSIDE TORQUEBLUEPRINT GENERAL HOSPITAL (world milestone w_hosp): the hospital as a place that works, on the
//@ seeded patient timetable of sim/hospjobs.js (HOSPJOBS, the same for everyone). Left to right: the AMBULANCE BAY (the ambulance
//@ leaves on a call through the open back door, reverses back in, the paramedics wheel the stretcher to a ward bed), WARD A (four
//@ observation beds with curtains, the nurse station), three CONSULTATION ROOMS (glass-topped fronts, a doctor at each desk; rooms past
//@ the Doctor posts of the job list show DOCTOR JOB OPEN), RECEPTION & TRIAGE (ticket machine, the triage desk with its vitals screen,
//@ NOW SERVING screen) and the WAITING AREA, the DISCHARGE desk with today's discharge note (TC, covered by the city health plan).
//@ Boards: the PATIENT BOARD (case numbers, reason, Waiting / Triage / In consultation / Observation / Discharged, where, since),
//@ the WALL OF STAFF (posts by role in Wall order: staffOf('w_hosp', Doctor / Nurse / Paramedic, k); posts past the job list show JOB
//@ OPEN; the waiting list from people/jobs.js), AMBULANCE 1 status, TODAY. Patients are anonymous NPCs (case numbers, generic reasons):
//@ a condition is never shown next to a Wall name. Hidden names (window.__HIDE and HOSP_NOSHOW) never appear, no count of subscribers.
//@ Registers INTS.hosp, W3.hospHit (click on the hospital, view3d/camera.js), W3.hospLbl and W3.hospPill (view3d/labels.js).
//@ City entry only when the hospital is open; ?hosp=1 (HOSP_PV) forces the building open and enterable for testing only.
//@ Static furniture is merged (vertex colours, metal, glass, glow, one static 2048 atlas); the boards share one live 2048 atlas that is
//@ redrawn only when what they show changes. Seeded (no Math.random). Shares the ambulance builder and livery with buildings/hosp_ext.js.
//@ top level of make3D, after world/world3d_end.js (needs W3).
 const HOSP_PV=WORLD&&/[?&]hosp=1\b/.test(location.search);
 const hospOpen=()=>!!(WORLD&&MS.w_hosp&&(HOSP_PV||isOpen('w_hosp')));
 if(WORLD&&MS.w_hosp&&CITY.F.w_hosp){
  // the hospital in the city (buildings/hosp_ext.js: 34 x 20 m block, the 22 m tower, canopies and forecourt on its -z side)
  {const[hx,hz]=CITY.F.w_hosp,hb=new T.Box3(new T.Vector3(hx-18,0,hz-21),new T.Vector3(hx+18,24,hz+11));
   W3.hospHit=ray=>hospOpen()&&ray.intersectsBox(hb);W3.hospLbl={x:hx,y:16.6,z:hz-11}}
  const HP={built:false,v:{},hover:null,pin:null,home:{tx:2,tz:-2,yaw:.1,pitch:.42,dist:46}};
  let sd=20261127;const rnd=()=>{sd=(sd*16807)%2147483647;return sd/2147483647};
  const E=HOSPJOBS,FN="'Barlow Condensed','Arial Narrow',sans-serif",MONO="'JetBrains Mono',monospace";
  // ---------- staff: posts by role (Wall order via staffOf); posts past the job list are shown as JOB OPEN ----------
  const HOSP_NOSHOW=['Hunter-is-gay-af'];
  const hid=n=>!!n&&(HOSP_NOSHOW.some(h=>String(n).includes(h))||SHOPS.hidden(n));
  const cnt=t=>{let n=0;for(const j of JOB_LIST)if(j[0]==='w_hosp'&&j[1]===t)n+=j[2];return n};
  const POSTS=[];for(const[t,min]of[['Doctor',3],['Nurse',2],['Paramedic',2]])for(let k=0;k<Math.max(min,cnt(t));k++)POSTS.push([t,k]);
  // {t, k, n (the resident or null), real (the post is in the job list)}; in the preview (not open yet) residents without a job fill in
  function crew(){const op=isOpen('w_hosp'),spare=op?[]:WALL.filter(n=>!jobOf(n)&&!hid(n));let s=0;
   return POSTS.map(([t,k])=>{const real=k<cnt(t);let n=real?staffOf('w_hosp',t,k):null;if(!n&&real&&!op)n=spare[s++]||null;return{t,k,n,real}})}
  const post=(t,k)=>(HP.cr||[]).find(c=>c.t===t&&c.k===k)||{t,k,n:null,real:false};
  const shown=c=>c&&c.n&&!hid(c.n)?c.n:null;
  const WS=t=>`Comment WORKSHOP ${t.toUpperCase()}`;
  const who=(c,fb)=>shown(c)||(c&&c.n?fb:fb);   // a hidden resident shows as their role only
  // ---------- atlases: static (signs, posters, livery) and live (boards, screens) ----------
  const SA=bizAtlas({street:[0,0,1024,704],dummy:[1024,0,512,704],aid:[1536,0,512,704],side:[0,704,1024,640],rear:[1024,704,512,576],front:[1536,704,512,128],hand:[1536,832,512,448],
   clear:[1024,1280,512,128],ticket:[1536,1280,256,256],screen:[1792,1280,256,160],tri:[0,1344,1024,160],speed:[1024,1408,512,256],dsk:[1792,1440,256,96],target:[1536,1536,128,128],
   mag:[1664,1536,128,160],mag2:[1792,1536,128,160],h:[1920,1536,128,128],bay:[0,1504,1024,160],ward:[0,1664,1024,160],floor:[1024,1664,1024,192],title:[0,1856,1024,128],exit:[1024,1856,256,96],
   cup:[1280,1856,256,96],wait:[1536,1856,512,96],disch:[1024,1952,512,96],nst:[1536,1952,512,96],rooms:[0,1984,1024,64]});
  const DA=bizAtlas({board:[0,0,1280,720],staff:[0,720,1280,560],now:[1280,0,768,400],tri:[1280,400,384,192],amb:[1280,640,768,400],today:[1280,1040,768,560],
   bill:[0,1280,512,720],r0:[512,1280,768,128],r1:[512,1408,768,128],r2:[512,1536,768,128]});
  const hm=BIZP.hm,txtS=(x,t,cx,cy,mw,sz,col,w,fam,al)=>SA.txt(x,t,cx,cy,mw,sz,col,w,fam,al);
  const rr=(x,a,b,w,h,r)=>{x.beginPath();x.moveTo(a+r,b);x.arcTo(a+w,b,a+w,b+h,r);x.arcTo(a+w,b+h,a,b+h,r);x.arcTo(a,b+h,a,b,r);x.arcTo(a,b,a+w,b,r);x.closePath()};
  const target=(x,cx,cy,r)=>{x.fillStyle='#f2d21b';x.beginPath();x.arc(cx,cy,r,0,Math.PI*2);x.fill();x.fillStyle='#16181c';for(const a of[0,Math.PI]){x.beginPath();x.moveTo(cx,cy);x.arc(cx,cy,r,a,a+Math.PI/2);x.closePath();x.fill()}x.strokeStyle='#16181c';x.lineWidth=r*.12;x.beginPath();x.arc(cx,cy,r*.94,0,Math.PI*2);x.stroke()};
  const checker=(x,y,w,h,n,c1,c2)=>{const s=h/n;for(let i=0;i*s<w;i++)for(let j=0;j<n;j++){x.fillStyle=(i+j)%2?c1:c2;x.fillRect(i*s,y+j*s,s+.5,s+.5)}};
  const plus=HOSPX.paint.plus;
  function paintStatic(){const P=SA.paint,txt=txtS;
   // the street seen through the open ambulance door
   P('street',(x,W,H)=>{const sk=x.createLinearGradient(0,0,0,H*.55);sk.addColorStop(0,'#7cc0ee');sk.addColorStop(1,'#e8f2f4');x.fillStyle=sk;x.fillRect(0,0,W,H);
    x.fillStyle='rgba(255,255,255,.8)';for(let k=0;k<4;k++){const cx=rnd()*W,cy=40+rnd()*120;for(let j=0;j<4;j++){x.beginPath();x.ellipse(cx+j*30-45,cy+(j%2)*7,40,15,0,0,Math.PI*2);x.fill()}}
    const WLL=['#e9dcc4','#d9c7a8','#cfd8de','#efe6d2','#c9b79a'],RF=['#c8553a','#a8452f','#5a6a7a','#d9693e'];let px=-10;while(px<W){const w=90+rnd()*80,h=150+rnd()*170,y0=H*.58;x.fillStyle=WLL[Math.floor(rnd()*5)];x.fillRect(px,y0-h,w,h);
     x.fillStyle=RF[Math.floor(rnd()*4)];x.fillRect(px-4,y0-h-12,w+8,14);x.fillStyle='#5f7f9a';for(let wy=y0-h+24;wy<y0-30;wy+=42)for(let wx=px+12;wx<px+w-22;wx+=30)x.fillRect(wx,wy,16,24);px+=w+6}
    for(let k=0;k<6;k++){const tx=60+k*180+rnd()*40,ty=H*.6;x.fillStyle='#6b4a2b';x.fillRect(tx-5,ty-60,10,60);x.fillStyle=k%2?'#4f8a3c':'#5c9445';x.beginPath();x.arc(tx,ty-80,38,0,Math.PI*2);x.fill()}
    x.fillStyle='#c9c6be';x.fillRect(0,H*.58,W,H*.08);x.fillStyle='#55585e';x.fillRect(0,H*.66,W,H*.34);x.fillStyle='#f4f4f0';for(let k=0;k<W;k+=120)x.fillRect(k+20,H*.82,70,8);x.fillStyle='#e8e4da';x.fillRect(0,H*.655,W,8)});
   P('dummy',(x,W,H)=>{x.fillStyle='#fdf7ea';x.fillRect(0,0,W,H);x.fillStyle='#1f6f8b';x.fillRect(0,0,W,150);checker(x,150,W,22,2,'#f2d21b','#16181c');
    txt(x,'CRASH-TEST DUMMY',W/2,52,W-40,58,'#ffffff');txt(x,'SAYS:',W/2,110,W-40,58,'#f2d21b');
    {const cx=W/2,cy=300,r=96;x.fillStyle='#f2c230';x.beginPath();x.arc(cx,cy,r,0,Math.PI*2);x.fill();x.strokeStyle='#8a6a10';x.lineWidth=4;x.stroke();target(x,cx-r*.98,cy,r*.2);target(x,cx+r*.98,cy,r*.2);
     x.fillStyle='#16181c';for(const s of[-1,1]){x.beginPath();x.arc(cx+s*r*.32,cy-r*.12,r*.09,0,Math.PI*2);x.fill()}x.strokeStyle='#16181c';x.lineWidth=r*.07;x.lineCap='round';x.beginPath();x.arc(cx,cy+r*.12,r*.36,.25*Math.PI,.75*Math.PI);x.stroke()}
    txt(x,'Buckle up, every trip.',W/2,442,W-40,32,'#22313a',700);txt(x,'Headrest at eye level.',W/2,482,W-40,32,'#22313a',700);
    x.fillStyle='#1f6f8b';rr(x,40,512,W-80,70,14);x.fill();txt(x,'Tested at 56 km/h (35 mph)',W/2,535,W-110,30,'#ffffff',700);txt(x,'so you don’t have to!',W/2,563,W-110,26,'#f2d21b',700);
    txt(x,'Road safety week · ask at reception',W/2,630,W-50,26,'#22313a',600)});
   P('aid',(x,W,H)=>{x.fillStyle='#b78a55';x.fillRect(0,0,W,H);for(let k=0;k<700;k++){x.fillStyle=rnd()<.5?'rgba(90,58,30,.28)':'rgba(240,210,160,.25)';x.fillRect(rnd()*W,rnd()*H,3,3)}
    x.strokeStyle='#7a5530';x.lineWidth=14;x.strokeRect(7,7,W-14,H-14);
    x.save();x.translate(W/2,286);x.rotate(-.025);x.fillStyle='#ffffff';x.fillRect(-212,-246,424,500);x.fillStyle='rgba(0,0,0,.12)';x.fillRect(-212,254,424,6);
    x.fillStyle='#2e9e5b';x.fillRect(-212,-246,424,86);plus(x,-152,-203,30,'#ffffff');txt(x,"MECHANICS'",28,-224,300,40,'#ffffff');txt(x,'FIRST-AID COURSE',28,-186,300,36,'#ffffff');
    txt(x,'Every Thursday · 7 pm · Room 2',0,-128,390,28,'#2e9e5b',700);
    x.font=`600 25px ${FN}`;x.fillStyle='#22313a';x.textAlign='left';['• A plaster is not duct tape','• Wash the grease off first','• Hot exhaust burn? Cool it under','   running water for 20 minutes','• Sore wrist? Rest, then stretch','• Always wear your safety glasses'].forEach((t,i)=>x.fillText(t,-186,-80+i*40));x.textAlign='center';
    txt(x,'FREE · BRING YOUR OVERALLS',0,180,380,30,'#c0392b',800);x.fillStyle='#d93a2f';x.beginPath();x.arc(0,-236,8,0,Math.PI*2);x.fill();x.restore();
    x.save();x.translate(W-110,H-92);x.rotate(.08);x.fillStyle='#fff3a6';x.fillRect(-88,-60,176,124);x.font="700 24px 'Comic Sans MS','Segoe Print',cursive";x.fillStyle='#3a3a3a';x.fillText('LOST:',0,-30);x.fillText('one 10 mm',0,2);x.fillText('socket :(',0,32);
    x.fillStyle='#2f6fd9';x.beginPath();x.arc(0,-52,7,0,Math.PI*2);x.fill();x.restore()});
   P('side',HOSPX.paint.side);P('rear',HOSPX.paint.rear);P('front',HOSPX.paint.front);P('h',HOSPX.paint.hMark);
   P('hand',(x,W,H)=>{x.fillStyle='#e8f6f2';x.fillRect(0,0,W,H);x.fillStyle='#2a8f86';x.fillRect(0,0,W,96);txt(x,'WASH YOUR HANDS',W/2,50,W-40,56,'#ffffff');
    x.fillStyle='rgba(120,190,230,.6)';for(let k=0;k<18;k++){x.beginPath();x.arc(60+rnd()*(W-120),130+rnd()*170,8+rnd()*18,0,Math.PI*2);x.fill()}
    x.fillStyle='#f1c7a5';for(const s of[-1,1]){x.save();x.translate(W/2+s*58,236);x.rotate(s*.35);rr(x,-48,-70,96,140,40);x.fill();x.restore()}
    txt(x,'at least 20 seconds',W/2,350,W-40,40,'#22313a',700);txt(x,'soap · rinse · dry',W/2,400,W-40,32,'#2a8f86',600)});
   const sg=(k,t,bg,fg,ic)=>P(k,(x,W,H)=>{x.fillStyle=bg;x.fillRect(0,0,W,H);x.fillStyle=fg;x.fillRect(0,H-10,W,4);if(ic){plus(x,H*.6,H/2,H*.32,fg);txt(x,t,W/2+H*.3,H/2+3,W-H*1.6,H*.62,fg)}else txt(x,t,W/2,H/2+3,W-40,H*.62,fg)});
   sg('tri','RECEPTION · TRIAGE','#ffffff','#1f6f8b',true);sg('bay','AMBULANCE BAY','#d93a2f','#ffffff',true);sg('ward','WARD A · OBSERVATION','#2e9e5b','#ffffff');
   sg('wait','WAITING AREA','#1f6f8b','#ffffff');sg('disch','DISCHARGE · PAY HERE','#16324a','#ffffff');sg('nst','NURSE STATION','#2a8f86','#ffffff');sg('rooms','CONSULTATION ROOMS 1 – 3','#16324a','#ffffff');
   P('title',(x,W,H)=>{x.fillStyle='#1f6f8b';x.fillRect(0,0,W,H);plus(x,64,H/2,40,'#ffffff');plus(x,W-64,H/2,40,'#ffffff');txt(x,'TORQUEBLUEPRINT GENERAL HOSPITAL',W/2,H/2+3,W-190,74,'#ffffff')});
   P('clear',(x,W,H)=>{checker(x,0,W,H,1,'#f2d21b','#16181c');x.fillStyle='#f2d21b';x.fillRect(40,12,W-80,H-24);txt(x,'CLEARANCE 3.2 m · 10 ft 6 in',W/2,H/2+2,W-100,56,'#16181c')});
   P('speed',(x,W,H)=>{x.fillStyle='#ffffff';x.fillRect(0,0,W,H);x.strokeStyle='#d93a2f';x.lineWidth=18;x.beginPath();x.arc(110,H/2,92,0,Math.PI*2);x.stroke();txt(x,'8',110,H/2+4,120,110,'#16181c');
    txt(x,'SLOW',W*.66,H*.27,280,62,'#d93a2f');txt(x,'8 km/h · 5 mph',W*.66,H*.56,290,44,'#16181c',700);txt(x,'AMBULANCES TURNING',W*.66,H*.8,290,28,'#5a6472',700)});
   P('ticket',(x,W,H)=>{x.fillStyle='#d93a2f';x.fillRect(0,0,W,H);txt(x,'TAKE A',W/2,50,W-30,44,'#ffffff');txt(x,'TICKET',W/2,96,W-30,44,'#ffffff');x.fillStyle='#16181c';rr(x,60,140,W-120,60,10);x.fill();x.fillStyle='#ffffff';x.fillRect(84,196,W-168,40)});
   P('screen',(x,W,H)=>{x.fillStyle='#071612';x.fillRect(0,0,W,H);x.strokeStyle='#3ee08f';x.lineWidth=4;x.beginPath();let y=H*.42;x.moveTo(0,y);
    for(let px=0;px<W;px+=4){const m=px%84;y=H*.42-(m>40&&m<46?-14:m>=46&&m<52?46:m>=52&&m<58?-20:0);x.lineTo(px,y)}x.stroke();txt(x,'HR 72',60,H*.82,110,34,'#3ee08f',700);txt(x,'SpO2 98%',W-70,H*.82,130,30,'#46c8ff',700)});
   P('dsk',(x,W,H)=>{x.fillStyle='#0e2233';x.fillRect(0,0,W,H);for(let k=0;k<4;k++){x.fillStyle=k?'#46c8ff':'#ffd34d';x.fillRect(16,14+k*20,(k?120:200)-k*14,10)}});
   P('target',(x,W,H)=>{x.clearRect(0,0,W,H);target(x,W/2,H/2,W/2-2)});
   P('mag',(x,W,H)=>{x.fillStyle='#d93a2f';x.fillRect(0,0,W,H);txt(x,'WHEELS',W/2,24,W-10,32,'#ffffff');x.fillStyle='#ffd34d';rr(x,14,70,W-28,46,14);x.fill();x.fillStyle='#16181c';x.beginPath();x.arc(36,118,12,0,Math.PI*2);x.arc(W-36,118,12,0,Math.PI*2);x.fill();txt(x,'WEEKLY',W/2,148,W-10,22,'#ffffff')});
   P('mag2',(x,W,H)=>{x.fillStyle='#1f4fa0';x.fillRect(0,0,W,H);txt(x,'TORQUE',W/2,24,W-10,32,'#ffd34d');x.fillStyle='#c8ccd2';x.beginPath();x.arc(W/2,94,38,0,Math.PI*2);x.fill();x.fillStyle='#1f4fa0';x.beginPath();x.arc(W/2,94,14,0,Math.PI*2);x.fill();txt(x,'TIPS',W/2,148,W-10,22,'#ffffff')});
   P('floor',(x,W,H)=>{x.clearRect(0,0,W,H);txt(x,'AMBULANCE ONLY',W/2,H/2+4,W-40,130,'#f2d21b')});
   P('exit',(x,W,H)=>{x.fillStyle='#2e9e5b';x.fillRect(0,0,W,H);txt(x,'EXIT ▶',W/2,H/2+3,W-30,64,'#ffffff')});
   P('cup',(x,W,H)=>{x.fillStyle='#ffffff';x.fillRect(0,0,W,H);txt(x,'WATER',W/2,H/2+3,W-30,56,'#2a8f86')})}
  // ---------- layout (room 58 x 24 m, back wall z = -12, open towards the camera) ----------
  const RW=58,RD=24,RH=13,Z0=-RD/2,AX=-23.2,AZ=-5.2,DW=7.6,DH=6,BX=[-14.6,-10.4,-6.2,-2.0],BZ=-8.4,RX=[3.4,9.4,15.4],ENT=[24,15.5],TICKET=[19.6,2.1],TRI_P=[23.2,-3.1],DESK=[25.6,6.9];
  const SEAT=i=>[2.2+(i%7)*1.55,i<7?2.9:5.9];
  const DOOR=k=>RX[k]+1.9;
  // ---------- build ----------
  function buildHospital(){const S=new T.Scene();HP.S=S;const{bx,cyl,quad}=OFG;
   S.background=new T.Color(0x0f2028);S.fog=new T.Fog(0x0f2028,80,150);S.add(new T.HemisphereLight(0xeef6ff,0x2a3038,.85));
   const key=new T.DirectionalLight(0xfff6ea,1.35);key.position.set(10,30,24);key.castShadow=true;key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-34,right:34,top:22,bottom:-22,near:2,far:90});key.shadow.bias=-.0006;S.add(key);
   for(const x of[-20,-6,8,22]){const pl=new T.PointLight(0xf6fbff,34,26,1.6);pl.position.set(x,RH-1.5,-2);S.add(pl)}
   const ts=SA.init();paintStatic();const td=DA.init();
   const V=[],M=[],GL=[],GW=[],AS=[],AD=[];const qs=(k,w,h,x,y,z,ry,rx)=>quad(AS,k,w,h,x,y,z,ry,rx,SA),qd=(k,w,h,x,y,z,ry,rx)=>quad(AD,k,w,h,x,y,z,ry,rx,DA);
   const WH=0xf6f6f2,TEAL=0x1f6f8b,MINT=0xcfe6df,MINT2=0xbcd9d1,DK=0x2a3038,STL=0xc8ccd2,YEL=0xf2d21b,RED=0xd93a2f,GRN=0x2e9e5b,WOOD=0xb07a45,SEATC=0x2a8f86;
   // ---- floor, walls (the back wall has the open ambulance door), the outside behind the door ----
   bx(V,RW,.1,RD+8,0xc9d3d6,0,-.1,4);bx(V,.5,RH,RD,MINT2,-RW/2,0,0);bx(V,.5,RH,RD,MINT2,RW/2,0,0);
   // the back wall in three pieces around the open ambulance door
   {const l=AX-DW/2,r=AX+DW/2;bx(V,l+RW/2,RH,.5,MINT,(-RW/2+l)/2,0,Z0);bx(V,RW/2-r,RH,.5,MINT,(r+RW/2)/2,0,Z0);bx(V,DW,RH-DH,.5,MINT,AX,DH,Z0);
    bx(V,12,.1,3.2,0x9a9ea4,AX,-.08,Z0-1.6);qs('street',12,7.5,AX,3.7,Z0-3.1,0);for(const s of[-1,1])bx(V,.4,DH,.6,DK,AX+s*(DW/2+.2),0,Z0)}
   const wallRun=(len,place)=>{place(len,.35,.12,0x7aa9a0,0,0,0);place(len,.14,.18,WH,0,1.9,.04);place(len,.5,.08,TEAL,0,RH-1.4,0)};
   for(const sx of[-1,1])wallRun(RD,(w,h,d,c,s,y,o)=>bx(V,d,h,w,c,sx*(RW/2-.25-d/2-o),y,s));
   for(const[x0,x1]of[[-RW/2,AX-DW/2],[AX+DW/2,RW/2]])wallRun(x1-x0,(w,h,d,c,s,y,o)=>bx(V,w,h,d,c,(x0+x1)/2,y,Z0+.25+d/2+o));
   // floor zones: the ambulance bay (dark, hatched), the ward (light), the waiting area (warm); wayfinding lines from the entrance
   bx(V,11.4,.03,RD+8,0x3b4048,-23.3,0,4);for(const s of[-1,1])bx(V,.25,.04,RD+8,YEL,-23.3+s*5.6,0,4);for(let k=0;k<9;k++)bx(V,.35,.045,3.2,YEL,-27.6+k*1.08,0,-10,.7);qs('floor',7,1.3,AX,.06,3.2,0,-Math.PI/2);
   bx(V,17.4,.035,7,0xd9e7e4,-8.3,0,-8.4);bx(V,16.6,.032,6.4,0xe8dcc6,9.4,0,4.4);
   const line=(c,pts,y)=>{for(let i=1;i<pts.length;i++){const[a,b]=[pts[i-1],pts[i]],len=Math.hypot(b[0]-a[0],b[1]-a[1]);bx(V,.28,y,len+.28,c,(a[0]+b[0])/2,0,(a[1]+b[1])/2,Math.atan2(b[0]-a[0],b[1]-a[1]))}};
   line(GRN,[[22.6,16],[22.6,8.6],[18,8.6],[18,-1.8],[1,-1.8]],.05);line(0x2f6fd9,[[22,16],[22,9.2],[-1,9.2],[-1,-3.8],[-16,-3.8]],.055);line(RED,[[21.4,16],[21.4,9.8],[-16.6,9.8]],.06);
   // ---- title, the AMBULANCE BAY sign over the door, the clearance plate, the speed sign, bollards ----
   qs('title',17,2.12,4,RH-1.15,Z0+.27,0);qs('bay',7.2,1.12,AX,DH+1.1,Z0+.27,0);qs('clear',3.4,.85,AX,DH-.5,Z0+.55,0);bx(V,DW+.2,.9,1,0xaeb8bc,AX,DH,Z0+.5);
   {const sx=-18.4,sz=-9.4;bx(V,.12,1.6,.12,DK,sx,0,sz);bx(V,1.9,.95,.08,WH,sx,1.6,sz);qs('speed',1.8,.9,sx,2.075,sz+.05,0)}
   for(const z of[1.4,4.6,7.8]){cyl(V,.22,.22,1.3,12,YEL,-17.6,.65,z);cyl(V,.23,.23,.18,12,DK,-17.6,1.0,z)}
   // supply shelves on the left wall (restocking the ambulance)
   {const sx=-28.3;for(let lv=0;lv<4;lv++)bx(M,1.2,.06,3.4,STL,sx,.3+lv*.9,4.5);for(const s of[-1,1])bx(M,1.2,3.2,.06,STL,sx,0,4.5+s*1.7);
    for(let lv=0;lv<3;lv++)for(let k=0;k<3;k++)bx(V,.9,.5,.9,[0xf6f6f2,0x8fd0c4,0xffd34d,0x9fd0ff][(k+lv)%4],sx,.36+lv*.9,3.4+k*1.1)}
   // ---- WARD A: four beds with rails, cabinets, monitors, IV stands; curtains between the bays; the nurse station ----
   qs('ward',6.4,.9,-8.3,4.6,-5.45,0);for(const s of[-1,1])bx(M,.04,1,.04,STL,-8.3+s*3,5,-5.45);
   const bed=(x)=>{bx(M,2.3,.12,4.4,STL,x,.95,BZ);for(const a of[-1,1])for(const b of[-1,1]){bx(M,.1,.95,.1,STL,x+a*1.05,0,BZ+b*2.05);cyl(V,.12,.12,.1,8,DK,x+a*1.05,.1,BZ+b*2.05,0,0,Math.PI/2)}
    bx(V,2.4,1.9,.14,WH,x,.7,BZ-2.25);bx(V,2.4,1.1,.12,WH,x,.7,BZ+2.2);bx(V,2.2,.3,4.2,0xeef3f2,x,1.07,BZ);for(const s of[-1,1])bx(M,.06,.06,2.4,STL,x+s*1.2,1.7,BZ+.3);
    bx(V,.95,1.45,.95,0xe8eef0,x+1.65,0,BZ-1.5);bx(V,.97,.08,.97,0xd0dadd,x+1.65,1.45,BZ-1.5);
    cyl(M,.04,.04,3.6,8,STL,x-1.6,1.8,BZ-1.6);for(let k=0;k<4;k++)bx(M,.6,.04,.06,STL,x-1.6,.05,BZ-1.6,k*Math.PI/4);bx(M,.7,.04,.04,STL,x-1.6,3.55,BZ-1.6);
    bx(V,1.1,.75,.25,DK,x+.6,2.9,BZ-2.42);AS.push({g:new T.PlaneGeometry(.98,.62),c:0xffffff,r:SA.RG.screen,m:OFG.xf(x+.6,3.275,BZ-2.28,0,0,0)})};
   BX.forEach(x=>bed(x));
   // flowers on cabinet 1, a get-well balloon by bed 3
   for(let k=0;k<3;k++)V.push({g:new T.SphereGeometry(.12,8,6),c:[0xffd34d,0xf06292,0xff7a1a][k],m:OFG.xf(BX[0]+1.65+(k-1)*.09,1.9,BZ-1.5+(k%2)*.08)});cyl(V,.12,.1,.4,10,0x7ab8d9,BX[0]+1.65,1.73,BZ-1.5);
   V.push({g:new T.SphereGeometry(.38,14,10),c:0x46c8ff,m:OFG.xf(BX[2]+1.65,4.1,BZ-1.5,0,0,0,1,1.18,1)});bx(V,.02,2.2,.02,0x666666,BX[2]+1.65,1.5,BZ-1.5);
   // curtains: rails along the bay sides and the front; side curtains drawn, front ones bunched at the posts
   const RY=4.3;for(const x of[-16.7,-12.5,-8.3,-4.1,-.1])bx(M,.08,.08,5.4,STL,x,RY,-8.3);bx(M,16.6,.08,.08,STL,-8.4,RY,-5.6);for(const x of[-16.7,-12.5,-8.3,-4.1,-.1])bx(M,.05,RH-RY,.05,STL,x,RY,-5.6);
   const shade=c=>new T.Color(c).multiplyScalar(.88).getHex();
   const curtain=(x0,z0,x1,z1,folds,c)=>{const n=folds*2,len=Math.hypot(x1-x0,z1-z0),a=Math.atan2(x1-x0,z1-z0);for(let i=0;i<n;i++){const u=(i+.5)/n;bx(V,.06,RY-.7,len/n*1.08,i%2?c:shade(c),x0+(x1-x0)*u,.6,z0+(z1-z0)*u,a+(i%2?.38:-.38))}};
   const CU=0x86c9bd;for(const x of[-16.7,-12.5,-8.3,-4.1])curtain(x,-10.9,x,-5.8,6,CU);curtain(-.1,-10.9,-.1,-5.8,6,CU);for(const x of[-16.6,-12.4,-8.2,-4.0])curtain(x,-5.6,x+.8,-5.6,2,CU);
   // nurse station
   {const nx=-8.6,nz=-1.4;bx(V,5,1.2,1.1,WH,nx,0,nz);bx(V,5.04,.4,1.14,TEAL,nx,.2,nz);bx(V,5.3,.1,1.4,0xe0ecea,nx,1.2,nz);qs('nst',3.2,.6,nx,.75,nz+.57,0);
    bx(V,1.1,.7,.08,DK,nx-1.2,1.55,nz-.2);AS.push({g:new T.PlaneGeometry(1,.6),c:0xffffff,r:SA.RG.dsk,m:OFG.xf(nx-1.2,1.9,nz-.25,0,Math.PI,0)});bx(V,.8,.3,.5,0x8fd0c4,nx+1.4,1.3,nz);bx(V,.5,.5,.4,0xffffff,nx+.4,1.3,nz)}
   // ---- CONSULTATION ROOMS: partitions, glass-topped fronts with a door, desk, chairs, couch, sink ----
   qs('rooms',9,.56,RX[1],RH-2.6,Z0+.27,0);
   const PZ0=Z0+.25,PZ1=-3.6,PH=3.4;
   for(const x of[RX[0]-3,RX[1]-3,RX[2]-3,RX[2]+3]){bx(V,.18,PH,PZ1-PZ0,0xe9f1ef,x,0,(PZ0+PZ1)/2);bx(V,.24,.12,PZ1-PZ0,TEAL,x,PH,(PZ0+PZ1)/2)}
   RX.forEach((rx,k)=>{const dx=DOOR(k),dl=dx-.95,dr=dx+.95,x0=rx-3,x1=rx+3;
    for(const[a,b]of[[x0,dl],[dr,x1]]){bx(V,b-a,1.1,.16,0xe9f1ef,(a+b)/2,0,PZ1);bx(GL,b-a,PH-1.1,.06,0xcfeaf5,(a+b)/2,1.1,PZ1);bx(V,b-a,.1,.2,TEAL,(a+b)/2,1.1,PZ1);bx(V,b-a,.12,.22,TEAL,(a+b)/2,PH,PZ1)}
    bx(V,1.9,.3,.22,TEAL,dx,PH-.3,PZ1);for(const s of[-1,1])bx(V,.12,PH,.22,DK,dx+s*.95,0,PZ1);
    qd('r'+k,4.2,.7,rx,PH+.5,PZ1+.05,0);bx(V,4.4,.86,.1,DK,rx,PH+.07,PZ1-.03);
    // desk + monitor (turned to the doctor), doctor chair, patient chair, couch along the left side, sink, a poster
    bx(V,2.6,.9,.9,WOOD,rx+.9,0,-7);bx(V,2.7,.08,1,0xe9e5dc,rx+.9,.9,-7);bx(V,.9,.6,.06,DK,rx+.4,1.2,-7.2);bx(V,.12,.3,.12,DK,rx+.4,.98,-7.2);bx(V,.6,.03,.25,DK,rx+1.3,.98,-6.9);
    bx(V,.8,.12,.8,DK,rx+.9,.66,-8.25);bx(V,.8,.9,.12,DK,rx+.9,.72,-8.7);cyl(V,.07,.07,.6,8,DK,rx+.9,.33,-8.25);
    bx(V,.8,.1,.8,SEATC,rx+.9,.62,-5.6);bx(V,.8,.8,.1,SEATC,rx+.9,.66,-5.2);for(const s of[-1,1])bx(V,.06,.62,.06,DK,rx+.9+s*.34,0,-5.6);
    bx(V,1.2,.9,3.2,WH,rx-2.1,0,-8.6);bx(V,1.24,.18,3.24,0x9fd0c8,rx-2.1,.9,-8.6);bx(V,1.24,.3,.7,0x9fd0c8,rx-2.1,1.08,-9.9,0,-.3);bx(V,1.1,.04,2.4,0xf6f6f2,rx-2.1,1.09,-8.2);
    bx(V,1,1,.6,WH,rx-2.1,0,-11.2);bx(M,.7,.12,.5,STL,rx-2.1,1,-11.2);cyl(M,.03,.03,.4,6,STL,rx-2.1,1.3,-11.4);
    AS.push({g:new T.PlaneGeometry(1.2,1.05),c:0xffffff,r:SA.RG.hand,m:OFG.xf(rx+.9,2.4,PZ0+.02,0,0,0)})});
   // ---- RECEPTION & TRIAGE: the desk, vitals screen facing the patient, the nurse's screen, ticket machine, NOW SERVING on the wall ----
   {const dz=-4.6,dx=23.5;bx(V,8,1.45,1,WH,dx,0,dz);bx(V,8.04,.5,1.04,TEAL,dx,.2,dz);bx(V,8.3,.1,1.5,0xe0ecea,dx,1.45,dz-.15);bx(V,8.3,.5,.45,WH,dx,1.55,dz+.3);bx(V,8.4,.08,.6,0xd8e6e3,dx,2.05,dz+.3);
    bx(V,1,1.45,2.6,WH,dx-4.5,0,dz-1.3);bx(V,1.2,.1,2.8,0xe0ecea,dx-4.5,1.45,dz-1.3);
    bx(V,1.3,.85,.08,DK,dx+1.8,1.95,dz-.2);bx(V,.14,.4,.14,DK,dx+1.8,1.55,dz-.15);AS.push({g:new T.PlaneGeometry(1.2,.75),c:0xffffff,r:SA.RG.dsk,m:OFG.xf(dx+1.8,2.375,dz-.25,0,Math.PI,0)});
    bx(V,1.5,.95,.1,DK,dx-.3,2.13,dz+.42,0,-.3);qd('tri',1.38,.69,dx-.3,2.6,dz+.49,0,-.3);
    V.push({g:new T.SphereGeometry(.16,12,6,0,Math.PI*2,0,Math.PI/2),c:0xe8c45a,m:OFG.xf(dx+3.2,2.13,dz+.3)});
    bx(V,.9,.12,.9,DK,dx-.3,1.0,dz-1.9);bx(V,.9,1,.12,DK,dx-.3,1.0,dz-2.35);cyl(V,.07,.07,.95,8,DK,dx-.3,.5,dz-1.9);
    bx(V,1.4,2.6,1,0xaeb8bc,27.2,0,Z0+.75);for(let k=0;k<4;k++)bx(V,1.2,.04,.04,DK,27.2,.5+k*.62,Z0+1.26);
    qs('tri',7,1.1,dx,4.6,dz+.1,0);for(const s of[-1,1])bx(M,.04,8,.04,STL,s*3.1+dx,5.1,dz+.1);bx(V,7.2,1.25,.08,WH,dx,3.98,dz+.05);
    qd('now',6.4,3.33,dx,7.3,Z0+.47,0);bx(V,6.8,3.73,.2,0x30353d,dx,5.43,Z0+.35)}
   {const tx=TICKET[0],tz=.9;bx(V,.9,2.5,.7,RED,tx,0,tz);qs('ticket',.86,.86,tx,2.0,tz+.36,0);bx(V,.5,.08,.2,WH,tx,1.4,tz+.4)}
   // ---- WAITING AREA: two rows of seats facing the boards, magazine table, water cooler, plants, the hanging sign ----
   for(let i=0;i<14;i++){const[x,z]=SEAT(i),c=i%7===3?0xff7a1a:SEATC;bx(V,1.2,.12,1,c,x,.6,z);bx(V,1.2,1,.12,c,x,.66,z+.5,0,.12);if(i%7%2===0)for(const s of[-1,1])bx(V,.08,.6,.08,DK,x+s*.5,0,z+s*.3)}
   for(const z of[2.9,5.9])bx(M,10.6,.1,.1,STL,6.85,.45,z);
   qs('wait',4.2,.8,6.85,4.9,1.2,0);for(const s of[-1,1])bx(M,.04,8,.04,STL,6.85+s*1.9,5.3,1.2);bx(V,4.4,.96,.08,WH,6.85,4.42,1.16);
   {const tx=14.4,tz=4.4;bx(V,1.6,.7,1.6,WOOD,tx,0,tz);AS.push({g:new T.PlaneGeometry(.55,.69),c:0xffffff,r:SA.RG.mag,m:OFG.xf(tx-.3,.72,tz-.2,-Math.PI/2,0,.2)});AS.push({g:new T.PlaneGeometry(.55,.69),c:0xffffff,r:SA.RG.mag2,m:OFG.xf(tx+.35,.725,tz+.25,-Math.PI/2,0,-.3)})}
   {const BR=0x9a6a3a,x0=SEAT(10)[0],z0=SEAT(10)[1];V.push({g:new T.SphereGeometry(.3,12,10),c:BR,m:OFG.xf(x0,1.0,z0)});V.push({g:new T.SphereGeometry(.22,12,10),c:BR,m:OFG.xf(x0,1.45,z0)});for(const s of[-1,1])V.push({g:new T.SphereGeometry(.08,8,6),c:BR,m:OFG.xf(x0+s*.15,1.62,z0)});cyl(V,.24,.24,.1,12,RED,x0,1.6,z0)}
   {const wx=18.2,wz=6.4;bx(V,.9,1.8,.9,WH,wx,0,wz);GL.push({g:new T.CylinderGeometry(.36,.36,.95,14),c:0x9fd0ff,m:OFG.xf(wx,2.28,wz)});qs('cup',.8,.3,wx,1.4,wz+.46,0)}
   const plant=(x,z,s)=>{cyl(V,.55*s,.42*s,.9*s,12,0xe9eef0,x,.45*s,z);for(let k=0;k<5;k++)V.push({g:new T.IcosahedronGeometry(.55*s,0),c:0x3f8f45,m:OFG.xf(x+Math.cos(k*1.26)*.35*s,(1.3+(k%3)*.4)*s,z+Math.sin(k*1.26)*.35*s,rnd(),rnd(),0,1,1.3,1)})};
   plant(.6,7.6,1.1);plant(18.3,-2.4,1);plant(27.8,10.6,1.1);plant(-16,-1.6,.9);
   // ---- DISCHARGE desk with the discharge note on its stand; posters on the right wall ----
   {const dx=DESK[0],dz=DESK[1]-1.3;bx(V,3.2,1.2,1.1,0x16324a,dx,0,dz);bx(V,3.4,.1,1.3,0xe9e5dc,dx,1.2,dz);qs('disch',2.9,.52,dx,.7,dz+.56,0);
    bx(V,.1,1.5,.1,DK,dx+.9,1.3,dz-.2);bx(V,1.56,2.2,.06,DK,dx+.9,2.4,dz-.23);qd('bill',1.44,2.03,dx+.9,3.5,dz-.19,0)}
   qs('dummy',2.6,3.58,RW/2-.3,4.6,-8,-Math.PI/2);qs('aid',2.6,3.58,RW/2-.3,4.6,8.6,-Math.PI/2);
   qd('today',6.6,4.81,RW/2-.48,7.2,-1.6,-Math.PI/2);bx(V,.2,5.2,7,0x30353d,RW/2-.36,4.6,-1.6);
   qd('amb',6.4,3.33,-RW/2+.48,7.2,3.4,Math.PI/2);bx(V,.2,3.73,6.8,0xd93a2f,-RW/2+.36,5.33,3.4);
   qs('exit',1.7,.64,RW/2-.3,8.4,12,-Math.PI/2);qs('h',1.1,1.1,-RW/2+.3,5,-8,Math.PI/2);
   // ---- the boards on the back wall: WALL OF STAFF (over the ward), PATIENT BOARD (over the rooms) ----
   const frame=(c,cx,cy,w,h,t)=>{for(const[a,b,x,y]of[[w+t*2,t,cx,cy-h/2-t],[w+t*2,t,cx,cy+h/2],[t,h,cx-w/2-t/2,cy-h/2],[t,h,cx+w/2+t/2,cy-h/2]])bx(V,a,b,.22,c,x,y,Z0+.36)};
   qd('staff',12.6,5.51,-8.4,7.95,Z0+.4,0);frame(0x7a5530,-8.4,7.95,12.6,5.51,.24);
   qd('board',10.8,6.08,RX[1],7.55,Z0+.4,0);frame(0x30353d,RX[1],7.55,10.8,6.08,.24);
   // ---- the ambulance (merged; moves as one group), its beacons; the stretcher; lying patients for the beds and the stretcher ----
   {const AV=[],AG=[],AQ=[];const bc=HOSPX.amb(AV,AG,(k,w,h,x,y,z,ry)=>quad(AQ,k,w,h,x,y,z,ry,0,SA));HP.amb=new T.Group();
    const a1=new T.Mesh(OFG.merge(AV),OFM.vc);a1.castShadow=true;a1.receiveShadow=true;HP.amb.add(a1,new T.Mesh(OFG.merge(AG),new T.MeshBasicMaterial({vertexColors:true})),new T.Mesh(OFG.merge(AQ),HP.sm=SA.mat()));
    HP.beac=bc.map((p,i)=>{const m=new T.Mesh(new T.BoxGeometry(1.05,.26,.42),new T.MeshBasicMaterial({color:i?0x2f6fd9:0xff3b30}));m.position.set(...p);HP.amb.add(m);return m});
    HP.amb.rotation.y=Math.PI;HP.amb.position.set(AX,0,AZ);S.add(HP.amb)}
   {const L=[];bx(L,1.2,.08,3.1,STL,0,1.0,0);for(const a of[-1,1])for(const b of[-1,1]){bx(L,.07,.95,.07,STL,a*.5,.08,b*1.3);cyl(L,.12,.12,.1,8,DK,a*.5,.1,b*1.3,0,0,Math.PI/2)}bx(L,1.15,.16,2.95,0xeaf2f0,0,1.08,0);bx(L,1.2,.06,.06,STL,0,1.6,1.5);
    HP.str=new T.Mesh(OFG.merge(L),OFM.vc);HP.str.castShadow=true;S.add(HP.str)}
   const SK=['#f1c7a5','#d9a27e','#a8714f','#7a4b32','#f5d3b8'];
   const lying=(blanket,skin)=>{const L=[];bx(L,1.15,.22,.62,0xffffff,0,0,-1.55);bx(L,1.7,.34,2.6,blanket,0,0,.25);bx(L,1.74,.08,.5,0xffffff,0,.3,-.88);L.push({g:new T.SphereGeometry(.17,10,8),c:skin,m:OFG.xf(-.3,.42,-.65)});L.push({g:new T.SphereGeometry(.17,10,8),c:skin,m:OFG.xf(.3,.42,-.65)});
    bx(L,.9,.3,.6,blanket,0,.24,1.35);L.push({g:new T.SphereGeometry(.31,14,10),c:skin,m:OFG.xf(0,.42,-1.5)});L.push({g:new T.SphereGeometry(.32,14,10,0,Math.PI*2,0,Math.PI*.45),c:0x3a2a1c,m:OFG.xf(0,.5,-1.56,-.5,0,0)});
    const m=new T.Mesh(OFG.merge(L),OFM.vc);m.castShadow=true;m.visible=false;S.add(m);return m};
   HP.lie=BX.map((x,b)=>{const m=lying([0x8fc0e6,0xb7dbb0,0xf3b38a,0xc9b6e4][b],new T.Color(SK[b]).getHex());m.position.set(x,1.38,BZ+.1);return m});
   HP.strLie=lying(0x8fc0e6,new T.Color(SK[4]).getHex());
   // ---- merge the statics ----
   const add=(L,m,cast)=>{if(!L.length)return null;const o=new T.Mesh(OFG.merge(L),m);o.castShadow=cast;o.receiveShadow=true;S.add(o);return o};
   add(V,OFM.vc,true);add(M,new T.MeshStandardMaterial({vertexColors:true,roughness:.3,metalness:.55}),true);
   add(AS,new T.MeshStandardMaterial({map:ts,emissive:0xffffff,emissiveMap:ts,emissiveIntensity:.4,roughness:.8,side:T.DoubleSide,transparent:true,alphaTest:.5}),false);
   add(AD,new T.MeshStandardMaterial({map:td,emissive:0xffffff,emissiveMap:td,emissiveIntensity:.55,roughness:.7}),false);
   add(GW,new T.MeshBasicMaterial({vertexColors:true}),false);const gl=add(GL,OFM.glass,false);if(gl)gl.renderOrder=2;
   // ---- people: staff by post (doctors in white, nurses in teal, paramedics in green), anonymous patients ----
   HP.cr=crew();HP.staff=POSTS.map(([t,k],i)=>{if(k>=cnt(t))return null;const m=mkP(S,t==='Doctor'?'#f4f4f0':t==='Nurse'?'#3fa7c4':'#2e7d4f',230+i);m.userData.post=[t,k];m.userData.p=null;return m});
   HP.pat=[...Array(16)].map((_,i)=>{const m=mkP(S,null,300+i,'civ');m.visible=false;m.userData.p=null;return m});
   bizPointer('hosp',HP,hospHit);
   HP.built=true;syncHospital(0)}
  // ---------- sitting (rigged people): thighs forward, knees bent; standing again restores the rest pose ----------
  function sitPose(m,on){const r=m.userData.rig;if(!r)return false;if(on){const A=(k,v)=>{const q=r[k];if(!q)return;const w=new T.Quaternion().setFromAxisAngle(q.ax,v);q.b.quaternion.copy(q.q0).multiply(w)};
    A('UpperLegL',-1.45);A('UpperLegR',-1.45);A('LowerLegL',1.5);A('LowerLegR',1.5);m.userData.sat=1}else if(m.userData.sat){for(const k of['UpperLegL','UpperLegR','LowerLegL','LowerLegR'])if(r[k])r[k].b.quaternion.copy(r[k].q0);m.userData.sat=0}return true}
  function sitAt(m,x,z,ang,y){putP(m,{x,z,ang},false);m.userData.p={x,z,a:ang,w:false};if(sitPose(m,true))m.position.y=-(y==null?.6:y)}
  function standAt(m,x,z,ang,moving){if(m.userData.sat)sitPose(m,false);putP(m,{x,z,ang},moving)}
  // ---------- where an anonymous patient is (a pure function of the timetable: the same for everyone) ----------
  const V_WALK=2.2;
  const along=(pts,d)=>{const p=pathPos(pts,1);let tot=0;for(let i=1;i<pts.length;i++)tot+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);if(d>=tot||tot<1e-6)return{x:p.x,z:p.z,ang:p.ang,moving:false};const q=pathPos(pts,d/tot);return{x:q.x,z:q.z,ang:q.ang,moving:true}};
  const toRoom=k=>[[DOOR(k),-2.4],[DOOR(k),-4.4],[RX[k]+.9,-4.9]];
  const fromRoom=k=>[[RX[k]+.9,-4.9],[DOOR(k),-4.4],[DOOR(k),-2.4]];
  const toBed=b=>[[BX[b]+.3,-3.6],[BX[b]+1.55,-5.4],[BX[b]+1.55,-6.4]];
  // {mode: 'walk' | 'sit' | 'stand' | 'bed' | 'stretcher' | 'gone', x, z, ang, moving}
  function patWhere(a){const p=a.p,s=a.s,d=a.inS*V_WALK;
   if(p.amb&&s===0)return{mode:'stretcher'};
   if(p.amb&&s<5)return{mode:'bed'};
   if(s===0){const w=along([ENT,[20.4,6.4],TICKET],d);return{mode:'walk',...w,ang:w.moving?w.ang:Math.PI}}
   if(s===1){const w=along([TICKET,[21.4,-1.2],TRI_P],d);return{mode:'walk',...w,ang:w.moving?w.ang:Math.PI}}
   if(s===2){const[sx,sz]=SEAT(p.seat),w=along([TRI_P,[21,-.6],[sx,sz-1.1],[sx,sz+.2]],d);return w.moving?{mode:'walk',...w}:{mode:'sit',x:sx,z:sz+.2,ang:Math.PI}}
   if(s===3){const[sx,sz]=SEAT(p.seat),w=along([[sx,sz+.2],[sx,sz-1.1]].concat(toRoom(p.room)).concat([[RX[p.room]+.9,-5.35]]),d);return w.moving?{mode:'walk',...w}:{mode:'sit',x:RX[p.room]+.9,z:-5.35,ang:Math.PI}}
   if(s===4){const w=along(fromRoom(p.room).concat(toBed(p.bed)),d);return w.moving?{mode:'walk',...w}:{mode:'bed'}}
   if(s===5){const start=p.obs?[[BX[p.bed]+1.55,-6.4],[BX[p.bed]+1.55,-5.2],[BX[p.bed]+.3,-3.6],[1,-2.4]]:p.amb?[[BX[p.bed]+1.55,-6.4],[BX[p.bed]+1.55,-5.2],[BX[p.bed]+.3,-3.6],[1,-2.4]]:fromRoom(p.room);
    const toDesk=start.concat([[18.6,-.8],[20.4,7.6],[DESK[0],DESK[1]+.1]]),w=along(toDesk,d);
    if(a.left<6){const o=along([[DESK[0],DESK[1]+.1],[24.4,9.4],ENT],(6-a.left)*V_WALK);return{mode:'walk',...o}}
    return{mode:'walk',...w,ang:w.moving?w.ang:Math.PI}}
   return{mode:'gone'}}
  // ---------- per frame ----------
  function syncHospital(dt){const t=E.now(),A0=E.active(t),am=E.amb(t);HP.A=A0;HP.am=am;HP.t=t;
   if(!HP.ck||simTime-HP.ck>.5){HP.ck=simTime;HP.cr=crew()}
   // the ambulance: out on a call (drives off forward), reversing back in, beacons while it is busy
   {const ez=u=>bizEase(u);let z=AZ,vis=true;if(am.st==='out'){z=AZ+(-26-AZ)*ez(am.u);vis=am.u<1}else if(am.st==='in')z=-26+(AZ+26)*ez(am.u);
    HP.amb.position.z=z;HP.amb.visible=vis;const busy=am.st==='in'||am.st==='open'||am.st==='unload'||(am.st==='out'&&am.u<1),ph=(simTime*1.6)%1;
    HP.beac[0].material.color.setHex(busy&&ph<.5?0xff3b30:0x5a1410);HP.beac[1].material.color.setHex(busy&&ph>=.5?0x2f6fd9:0x10204a)}
   // the stretcher: parked by the ambulance; wheeled to the bed with the patient, then back
   const sp=am.p&&am.p.bed>=0?am.p.bed:0,SPATH=[[AX,-.2],[AX+3.6,1.4],[BX[sp]+.3,-1.6],[BX[sp]+.3,-4.6]];let sx=-19.4,sz=-4.6,sa=0,carry=false;
   if(am.st==='unload'||am.st==='back'){const u=am.st==='unload'?am.u:1-am.u,q=pathPos(SPATH,bizEase(u)),q2=pathPos(SPATH,Math.min(1,bizEase(u)+.02));sx=q.x;sz=q.z;sa=Math.atan2(q2.x-q.x,q2.z-q.z)||sa;if(am.st==='unload'){carry=true}else sa+=Math.PI}
   else if(am.st==='open'){sx=AX;sz=-.2;sa=0}
   HP.str.visible=!(am.st==='out'||am.st==='in');HP.str.position.set(sx,0,sz);HP.str.rotation.y=sa;HP.strLie.visible=carry;if(carry){HP.strLie.position.set(sx,1.24,sz);HP.strLie.rotation.y=sa+Math.PI}
   HP.sa={x:sx,z:sz,a:sa,on:am.st==='unload'||am.st==='back'||am.st==='open'};
   // patients in beds (observation, and ambulance patients from triage on)
   const inBed=[null,null,null,null];for(const a of A0){const w=patWhere(a);a.w=w;if(w.mode==='bed'&&a.p.bed>=0)inBed[a.p.bed]=a}
   HP.lie.forEach((m,b)=>{m.visible=!!inBed[b]});HP.inBed=inBed;
   // walking / sitting patients: mesh g % 16
   const used=new Set();for(const a of A0){const w=a.w;if(w.mode!=='walk'&&w.mode!=='sit')continue;const i=((a.p.g%16)+16)%16;if(used.has(i))continue;used.add(i);const m=HP.pat[i];m.visible=true;m.userData.a=a;
    if(w.mode==='sit')sitAt(m,w.x,w.z,w.ang,.62);else standAt(m,w.x,w.z,w.ang,w.moving)}
   HP.pat.forEach((m,i)=>{if(!used.has(i)){m.visible=false;m.userData.a=null}});
   hospStaff(A0,am,t,dt);hospBoards(A0,am,t)}
  // staff: doctors at their desk or at a bed, rounds on the ward between patients; nurses at triage or on rounds; paramedics with the ambulance
  function hospStaff(A0,am,t,dt){const obs=A0.filter(a=>a.s===4&&a.p.bed>=0&&a.w&&a.w.mode==='bed'),jobs=[];
   HP.staff.forEach((m,i)=>{if(!m)return;const[t0,k]=m.userData.post;let x,z,ang,sit=false,job=null;
    if(t0==='Doctor'){const a=A0.find(q=>q.s===3&&q.p.room===k);
     if(a&&a.p.amb){x=BX[a.p.bed]+1.55;z=BZ+.9;ang=-Math.PI/2;job=a}
     else if(a){x=RX[k]+.9;z=-8.45;ang=0;sit=true;job=a}
     else if(obs.length&&Math.floor(t/75+k)%2===0){const b=obs[(k+Math.floor(t/150))%obs.length].p.bed;x=BX[b]+1.55;z=BZ+.9+(k?.5:0);ang=-Math.PI/2;job={round:b}}
     else{x=RX[k]+.9;z=-8.45;ang=0;sit=true}}
    else if(t0==='Nurse'){const a=A0.find(q=>q.s===1);
     if(k===0&&a&&a.p.amb){x=BX[a.p.bed]-1.55;z=BZ+.9;ang=Math.PI/2;job=a}else if(k===0&&a){x=23.2;z=-6.6;ang=0;job=a}
     else if(obs.length&&(k>0||Math.floor(t/90)%3===1)){const b=obs[(Math.floor(t/120)+k)%obs.length].p.bed;x=BX[b]-1.55;z=BZ+.9;ang=Math.PI/2;job={round:b}}
     else if(k===0){x=23.2;z=-6.6;ang=0}else{x=-8.6;z=-2.4;ang=Math.PI}}
    else{const S=HP.sa,par=k;
     if(am.st==='out'||am.st==='in'){m.visible=false;jobs[i]={amb:am};m.userData.p=null;return}
     if(S.on&&am.st!=='open'){const d=(par?1.9:-1.9),fx=Math.sin(S.a),fz=Math.cos(S.a);x=S.x+fx*d;z=S.z+fz*d;ang=S.a+(par?0:0);job={amb:am}}
     else if(am.st==='open'){x=AX+(par?1:-1);z=.6;ang=Math.PI;job={amb:am}}
     else if(par===0){const ph=(t/40)%1;x=-19.9;z=-7+Math.abs(ph*2-1)*6.4;ang=Math.PI;job={idle:'checking the ambulance'}}
     else{const ph=(t/55)%1;x=-27.2;z=3.4+Math.abs(ph*2-1)*2.2;ang=-Math.PI/2;job={idle:'restocking the ambulance'}}}
    m.visible=true;jobs[i]=job;
    if(t0==='Paramedic'&&HP.sa.on&&am.st!=='open'){standAt(m,x,z,ang,true);m.userData.p={x,z,a:ang,w:false};return}
    const p=m.userData.p,far=!p||Math.hypot(p.x-x,p.z-z)>.5;
    if(sit&&!far){sitAt(m,x,z,ang,.62);return}
    if(m.userData.sat){sitPose(m,false);m.position.y=0}const w=p?route(p.x,p.z,x,z):[x,z];bizMove(m,w[0],w[1],ang,dt,3)});
   HP.jobs=jobs}
  // walking between the zones: out through the room door / round the triage desk / the front of the ward, along the corridor (z -2.6)
  const zoneOf=(x,z)=>z>-3.7?'open':x<-17.4?'open':x<.3?'ward':x<18.4?Math.max(0,Math.min(2,Math.floor((x-.4)/6))):'tri';
  function route(cx,cz,tx,tz){const zc=zoneOf(cx,cz),zt=zoneOf(tx,tz);if(zc===zt)return[tx,tz];
   if(zc!=='open'){if(zc==='ward')return[cx,-3.4];if(zc==='tri')return Math.abs(cx-28.1)>.3?[28.1,Math.min(cz,-5.8)]:[28.1,-2.6];const dx=DOOR(zc);return Math.abs(cx-dx)>.3?[dx,-4.4]:[dx,-2.6]}
   if(zt==='ward')return[tx,-4.4];if(zt==='tri')return Math.abs(cx-28.1)>.3&&cz>-3?[28.1,-2.6]:[28.1,-6.4];const dx=DOOR(zt);return Math.abs(cx-dx)>.3?[dx,-2.6]:[dx,-4.6]}
  // ---------- the live boards (redrawn only when what they show changes) ----------
  const SCOL={0:['ARRIVED','#7a8088'],1:['TRIAGE','#2f6fd9'],2:['WAITING','#e8b931'],3:['IN CONSULTATION','#7a3fb0'],4:['OBSERVATION','#2a8f86'],5:['DISCHARGED','#2e8b57']};
  const where=(p,s)=>s===0?(p.amb?'AMBULANCE 1':'ENTRANCE'):s===1?(p.amb?`WARD A · BED ${p.bed+1}`:'TRIAGE DESK'):s===2?(p.amb?`WARD A · BED ${p.bed+1}`:'WAITING AREA'):s===3?(p.amb?`BED ${p.bed+1} · ROOM ${p.room+1} DR`:`ROOM ${p.room+1}`):s===4?`WARD A · BED ${p.bed+1}`:'HOME';
  const docName=k=>{const c=post('Doctor',k);return shown(c)?`Dr ${shown(c)}`:c.n?'the duty doctor':'the duty doctor'};
  function paintBoard(A0,t){const A=DA,txt=A.txt;A.paint('board',(x,W,H)=>{x.fillStyle='#0f1a22';x.fillRect(0,0,W,H);x.strokeStyle='#2b3a46';x.lineWidth=12;x.strokeRect(6,6,W-12,H-12);
    x.fillStyle='#1f6f8b';x.fillRect(12,12,W-24,74);plus(x,52,49,26,'#ffffff');txt(x,'PATIENT BOARD · CLINIC & EMERGENCY',W/2-60,50,W-320,46,'#ffffff');txt(x,hm(t),W-86,50,140,40,'#ffd34d',700,A.MONO);
    const C=[[30,'CASE',150],[190,'REASON',330],[530,'STATUS',260],[800,'WHERE',290],[1100,'SINCE',150]];x.fillStyle='#16242e';x.fillRect(16,94,W-32,40);C.forEach(([cx,n,w])=>txt(x,n,cx,115,w,24,'#9fb4c4',800,null,'left'));
    const done=E.discharged(t,8).filter(p=>t-p.st[5]<900).map(p=>({p,s:5}));const L=A0.filter(a=>a.s<5).sort((a,b)=>a.p.t0-b.p.t0).concat(done.filter(d=>!A0.some(a=>a.p.g===d.p.g&&a.s<5)));
    L.slice(0,10).forEach((a,i)=>{const p=a.p,s=a.s,y=160+i*52,sc=SCOL[s];x.fillStyle=i%2?'#132029':'#101b23';x.fillRect(16,y-24,W-32,50);
     txt(x,p.no,30,y+2,150,28,'#eef3fb',800,A.MONO,'left');if(p.amb){x.fillStyle='#d93a2f';rr(x,140,y-12,42,24,5);x.fill();txt(x,'AMB',161,y+1,38,16,'#ffffff',800)}
     txt(x,p.c,190,y+2,330,26,'#eef3fb',700,null,'left');x.fillStyle=sc[1];rr(x,530,y-17,240,34,8);x.fill();txt(x,sc[0],650,y+1,226,22,s===2?'#16181c':'#ffffff',800);
     txt(x,where(p,s),800,y+2,290,22,'#c8d6e2',700,null,'left');txt(x,s===5?`OUT ${hm(p.st[5])}`:hm(p.t0),1100,y+2,150,24,s===5?'#5cc98a':'#ffd34d',700,A.MONO,'left')});
    if(!L.length)txt(x,'No patients right now · the next one is on the way',W/2,380,W-80,30,'#6b7f8e',700);
    txt(x,'Patients are shown by case number only · reasons are general · hover or click someone to see who is helping',W/2,H-26,W-60,20,'#6b7f8e',600)})}
  function paintStaff(){const A=DA,txt=A.txt,op=isOpen('w_hosp');A.paint('staff',(x,W,H)=>{x.fillStyle='#5a3d22';x.fillRect(0,0,W,H);x.fillStyle='rgba(0,0,0,.35)';for(let i=14;i<W;i+=26)for(let j=14;j<H;j+=26){x.beginPath();x.arc(i,j,3,0,Math.PI*2);x.fill()}
    x.fillStyle='#ffd34d';x.fillRect(W/2-430,10,860,58);txt(x,'WALL OF STAFF · TORQUEBLUEPRINT GENERAL',W/2,40,820,44,'#071a2d');
    const cols=[['DOCTORS','Doctor','#1f6f8b'],['NURSES','Nurse','#2a8f86'],['PARAMEDICS','Paramedic','#2e7d4f']],cw=(W-40)/3;
    cols.forEach(([hd,t,c],ci)=>{const x0=20+ci*cw;x.fillStyle=c;x.fillRect(x0+8,82,cw-16,40);txt(x,hd,x0+cw/2,103,cw-30,30,'#ffffff');
     const ps=(HP.cr||[]).filter(q=>q.t===t);ps.forEach((q,i)=>{const y=134+i*86,nm=shown(q),open=!q.n;x.fillStyle=open?'#d9d4c8':'#e9b531';x.fillRect(x0+12,y,cw-24,74);x.fillStyle='rgba(0,0,0,.18)';x.fillRect(x0+12,y+69,cw-24,5);
      const sub=t==='Doctor'?`ROOM ${q.k+1}`:t==='Nurse'?(q.k===0?'TRIAGE DESK':'WARD A'):`AMBULANCE 1 · ${q.k?'ATTENDANT':'DRIVER'}`;
      if(open){txt(x,'JOB OPEN',x0+cw/2,y+26,cw-50,34,'#c8231c',900);txt(x,(q.real?'':'NEW POST · ')+WS(t)+' · '+sub,x0+cw/2,y+56,cw-50,19,'#4a4f57',700)}
      else{txt(x,nm?`★ ${nm}`:t.toUpperCase(),x0+cw/2,y+28,cw-50,36,'#2b1f05',800);txt(x,sub,x0+cw/2,y+57,cw-50,20,'#5a4310',700)}})});
    // the waiting list (people/jobs.js): who asked for a hospital job whose posts are taken
    const wl=[];for(const t of['Doctor','Nurse','Paramedic']){const L=(typeof WAITING==='object'&&WAITING[t])||[];if(L.length)wl.push(`${t}: `+L.slice(0,4).map((n,i)=>`${i+1}. ${hid(n)?'A resident':n}`).join(' · '))}
    x.fillStyle='rgba(16,19,24,.75)';x.fillRect(20,H-52,W-40,38);txt(x,wl.length?'WAITING LIST · '+wl.join('   '):op?'Comment WORKSHOP DOCTOR, NURSE or PARAMEDIC to join the hospital':'BLUEPRINT PREVIEW · residents fill the posts in Wall order when the hospital opens',W/2,H-33,W-70,20,'#ffd34d',700)})}
  function paintNow(A0,t){const A=DA,txt=A.txt;const ev=[];for(const a of A0){const p=a.p;if(!p.amb&&a.s>=1)ev.push([p.st[1],p.tk,'TRIAGE']);if(a.s>=3&&!p.amb)ev.push([p.st[3],p.tk,`ROOM ${p.room+1}`]);if(a.s>=5)ev.push([p.st[5],p.tk,'DISCHARGE'])}
   ev.sort((a,b)=>b[0]-a[0]);const L=ev.slice(0,3),hot=L[0]&&t-L[0][0]<4;
   A.paint('now',(x,W,H)=>{x.fillStyle='#10161d';x.fillRect(0,0,W,H);x.strokeStyle='#3a4552';x.lineWidth=10;x.strokeRect(5,5,W-10,H-10);x.fillStyle='#1f6f8b';x.fillRect(10,10,W-20,76);txt(x,'NOW SERVING',W/2,50,W-60,56,'#ffffff');
    L.forEach((r,i)=>{const y=134+i*86,hi=i===0&&hot;if(hi){x.fillStyle='rgba(255,211,77,.18)';x.fillRect(16,y-40,W-32,80)}txt(x,r[1],50,y,250,66,hi?'#ffffff':'#ffd34d',800,A.MONO,'left');txt(x,'▶',330,y,60,52,'#46c8ff',800);txt(x,r[2],W-40,y,330,50,hi?'#ffffff':'#3ee08f',800,null,'right')});
    if(!L.length)txt(x,'PLEASE TAKE A TICKET',W/2,220,W-60,40,'#3ee08f',800)})}
  function paintTri(A0){const A=DA,txt=A.txt,a=A0.find(q=>q.s===1&&!q.p.amb);A.paint('tri',(x,W,H)=>{x.fillStyle='#0e2233';x.fillRect(0,0,W,H);x.fillStyle='#1f6f8b';x.fillRect(0,0,W,40);
    if(!a){txt(x,'TRIAGE',W/2,21,W-20,28,'#ffffff');txt(x,'Please take a ticket',W/2,92,W-30,30,'#9fd0ff',700);txt(x,'and wait to be called',W/2,132,W-30,26,'#9fd0ff',600);return}
    const p=a.p;txt(x,`TRIAGE · ${p.tk}`,W/2,21,W-20,28,'#ffffff');txt(x,`TEMP ${p.tc.toFixed(1)} °C / ${p.tf.toFixed(1)} °F`,W/2,70,W-24,28,'#eef3fb',700,A.MONO);txt(x,`PULSE ${p.hr} bpm`,W/2,108,W-24,26,'#3ee08f',700,A.MONO);
    x.fillStyle=p.pri[1];rr(x,40,134,W-80,44,8);x.fill();txt(x,p.pri[0],W/2,157,W-100,28,p.pri[0]==='URGENT'?'#16181c':'#ffffff',800)})}
  function paintAmb(am,t){const A=DA,txt=A.txt,p0=post('Paramedic',0),p1=post('Paramedic',1),td=E.today(t);A.paint('amb',(x,W,H)=>{x.fillStyle='#f4f8f7';x.fillRect(0,0,W,H);x.fillStyle='#d93a2f';x.fillRect(0,0,W,76);plus(x,46,38,24,'#ffffff');txt(x,'AMBULANCE 1',W/2+20,40,W-140,52,'#ffffff');
    const st=am.st==='out'?(am.u<1?['LEAVING ON A CALL','#d93a2f']:[`ON A CALL · BACK IN ${Math.max(1,Math.ceil(am.eta/60))} min`,'#d93a2f']):am.st==='in'?['ARRIVING · REVERSING IN','#e8b931']:am.st==='open'||am.st==='unload'?[`UNLOADING · CASE ${am.p.no}`,'#e8b931']:am.st==='back'?['RESTOCKING','#2a8f86']:['IN THE BAY · READY','#2e8b57'];
    x.fillStyle=st[1];rr(x,24,92,W-48,64,10);x.fill();txt(x,st[0],W/2,125,W-80,40,st[1]==='#e8b931'?'#16181c':'#ffffff',800);
    const nm=c=>shown(c)||(c.n?'PARAMEDIC':'JOB OPEN');txt(x,'CREW',40,190,120,26,'#6b7280',800,null,'left');txt(x,`${nm(p0)} · ${nm(p1)}`,140,190,W-170,28,'#16232b',800,null,'left');
    const last=am.last||(am.st!=='bay'?am.p:null);txt(x,'LAST CALL',40,240,160,26,'#6b7280',800,null,'left');txt(x,last?`${last.no} · ${last.c}`:'—',200,240,W-230,26,'#16232b',700,null,'left');
    txt(x,'CALLS TODAY',40,288,180,26,'#6b7280',800,null,'left');txt(x,String(td.amb),220,288,120,30,'#16232b',800,A.MONO,'left');txt(x,'Speed in the bay 8 km/h · 5 mph',W/2,H-26,W-40,22,'#6b7280',600)})}
  function paintToday(A0,t){const A=DA,txt=A.txt,td=E.today(t),beds=A0.filter(a=>a.p.bed>=0&&a.w&&a.w.mode==='bed').length,L=E.discharged(t,5);
   A.paint('today',(x,W,H)=>{x.fillStyle='#0d1014';x.fillRect(0,0,W,H);x.strokeStyle='#2a8f86';x.lineWidth=10;x.strokeRect(5,5,W-10,H-10);txt(x,'TODAY (UTC)',W/2,40,W-40,38,'#5cc9b8');
    const tile=(i,lbl,val)=>{const cx=24+(i%2)*(W-48)/2,cy=72+Math.floor(i/2)*92,w=(W-48)/2-10;x.fillStyle='#16241f';x.fillRect(cx,cy,w,82);txt(x,val,cx+w/2,cy+32,w-20,40,'#ffd34d',800,A.MONO);txt(x,lbl,cx+w/2,cy+66,w-20,18,'#9aa3ae',700)};
    tile(0,'PATIENTS SEEN',String(td.n));tile(1,'BY AMBULANCE',String(td.amb));tile(2,'AVERAGE WAIT',`${td.wait} min`);tile(3,'WARD BEDS IN USE',`${beds} / ${E.BEDS}`);
    txt(x,'LATEST DISCHARGES',W/2,282,W-40,24,'#9aa3ae',800);L.forEach((p,i)=>{const y=318+i*38;x.fillStyle=i%2?'#151a20':'#11161b';x.fillRect(22,y-16,W-44,34);txt(x,p.no,36,y+1,110,20,'#9fd0ff',700,A.MONO,'left');txt(x,p.c,150,y+1,300,20,'#eef3fb',700,null,'left');txt(x,hm(p.st[5]),W-36,y+1,90,20,'#5cc98a',700,A.MONO,'right')});
    txt(x,`Consultation rooms open: ${E.R} / 3`,W/2,H-24,W-40,20,'#6b7280',700)})}
  function paintBill(p){const A=DA,txt=A.txt;A.paint('bill',(x,W,H)=>{x.fillStyle='#fdfcf8';x.fillRect(0,0,W,H);x.fillStyle='#1f6f8b';x.fillRect(0,0,W,14);txt(x,'TORQUEBLUEPRINT GENERAL HOSPITAL',W/2,48,W-40,30,'#16181c');txt(x,'DISCHARGE NOTE',W/2,86,W-40,28,'#1f6f8b',800);
    if(!p){txt(x,'No discharges yet today',W/2,300,W-60,28,'#6b7280',700);return}
    const rows=[['CASE',`${p.no} · ticket ${p.tk}`],['DATE',`${new Date(p.st[5]*1000).toISOString().slice(0,10)} · ${hm(p.st[5])}`],['REASON',p.c],['CARE',p.care],['TEMP',`${p.tc.toFixed(1)} °C / ${p.tf.toFixed(1)} °F`]];
    rows.forEach(([a,b],i)=>{const y=124+i*30;txt(x,a,24,y,110,20,'#6b7280',700,null,'left');txt(x,b,140,y,W-160,21,'#16181c',700,null,'left')});
    let y=124+rows.length*30+6;x.fillStyle='#22252b';x.fillRect(18,y,W-36,3);y+=28;txt(x,'VISIT',24,y,200,20,'#6b7280',800,null,'left');txt(x,'TC',W-24,y,80,20,'#6b7280',800,null,'right');
    for(const[a,v]of p.lines){y+=32;txt(x,a,24,y,W-150,22,'#16181c',700,null,'left');txt(x,v.toLocaleString('en-US'),W-24,y,110,22,'#16181c',700,A.MONO,'right')}
    y+=32;txt(x,'City health plan',24,y,W-150,22,'#2e8b57',700,null,'left');txt(x,'−'+p.total.toLocaleString('en-US'),W-24,y,110,22,'#2e8b57',700,A.MONO,'right');
    y+=22;x.fillStyle='#22252b';x.fillRect(18,y,W-36,3);y+=34;txt(x,'TO PAY',24,y,160,28,'#16181c',800,null,'left');txt(x,'0 TC',W-24,y,200,30,'#16181c',800,A.MONO,'right');
    BIZP.stamp(A,x,W*.6,H-118,'COVERED','46,139,87');txt(x,'Get well soon! · Torque Coins (TC) · display only',W/2,H-24,W-40,18,'#4a4f57',700)})}
  function paintRoom(k,A0){const A=DA,txt=A.txt,c=post('Doctor',k),a=A0.find(q=>q.s===3&&q.p.room===k);A.paint('r'+k,(x,W,H)=>{x.fillStyle='#16324a';x.fillRect(0,0,W,H);
    if(k>=E.R||!c.real){x.fillStyle='#22252b';x.fillRect(0,0,W,H);txt(x,`ROOM ${k+1} · DOCTOR JOB OPEN`,W/2,44,W-30,48,'#ffd34d');txt(x,WS('Doctor'),W/2,96,W-30,28,'#9aa3ae',700);return}
    txt(x,`ROOM ${k+1}`,24,44,190,50,'#ffffff',800,null,'left');txt(x,shown(c)?`Dr ${shown(c)}`:c.n?'DOCTOR':'DOCTOR · JOB OPEN',W-24,44,W-230,40,'#ffffff',800,null,'right');
    const busy=a&&!a.p.amb,col=busy?'#d93a2f':a?'#e8b931':'#2e8b57';x.fillStyle=col;x.fillRect(16,82,W-32,36);txt(x,busy?`IN CONSULTATION · ${a.p.no}`:a?`AT BED ${a.p.bed+1} · ${a.p.no}`:'FREE · NEXT PATIENT PLEASE',W/2,101,W-50,26,a&&!busy?'#16181c':'#ffffff',800)})}
  function hospBoards(A0,am,t){const V=HP.v;let up=0;
   const ck=HP.cr.map(c=>c.n||'-').join('|')+'#'+(window.__HIDE||[]).length+'#'+JSON.stringify(typeof WAITING==='object'?WAITING:{});if(V.staff!==ck){V.staff=ck;paintStaff();up=1}
   const bk=A0.map(a=>a.p.g+':'+a.s).join(',')+'#'+hm(t)+'#'+E.discharged(t,1).map(p=>p.g).join('');if(V.board!==bk){V.board=bk;paintBoard(A0,t);up=1}
   const nk=A0.map(a=>a.p.g+':'+a.s).join(',')+'#'+(A0.some(a=>{const p=a.p;return[p.st[1],p.st[3],p.st[5]].some(q=>t-q>=0&&t-q<4)})?1:0);if(V.now!==nk){V.now=nk;paintNow(A0,t);up=1}
   const tk=(A0.find(q=>q.s===1&&!q.p.amb)||{p:{g:-1}}).p.g;if(V.tri!==tk){V.tri=tk;paintTri(A0);up=1}
   const ak=am.st+':'+(am.p?am.p.g:'')+':'+(am.st==='out'?Math.ceil(am.eta/60)+':'+(am.u<1):'')+':'+E.today(t).amb+':'+HP.cr.filter(c=>c.t==='Paramedic').map(c=>c.n).join(',');if(V.amb!==ak){V.amb=ak;paintAmb(am,t);up=1}
   const dk=E.today(t).n+':'+A0.filter(a=>a.w&&a.w.mode==='bed').length+':'+E.discharged(t,1).map(p=>p.g).join('');if(V.today!==dk){V.today=dk;paintToday(A0,t);up=1}
   const L=E.discharged(t,1),bl=L[0]?L[0].g:-1;if(V.bill!==bl){V.bill=bl;paintBill(L[0]||null);up=1}
   for(let k=0;k<3;k++){const a=A0.find(q=>q.s===3&&q.p.room===k),c=post('Doctor',k),rk=(a?a.p.g+':'+a.p.amb:'-')+':'+c.n+':'+c.real;if(V['r'+k]!==rk){V['r'+k]=rk;paintRoom(k,A0);up=1}}
   if(up)DA.tex.needsUpdate=true}
  // ---------- hover / click: a staff member, a patient, a consultation room ----------
  function hospHit(hx,hy){let best=null,bd=1e9;const chk=(x,y,z,y2,sel)=>{const p=toHud(x,y,z),p2=toHud(x,y2,z);if(!p||!p2)return;const r=Math.max(26,Math.abs(p2.y-p.y)*.7),d=Math.min(Math.hypot(hx-p.x,hy-p.y),Math.hypot(hx-p2.x,hy-p2.y));if(d<r&&d<bd){bd=d;best=sel}};
   HP.staff.forEach((m,i)=>{if(m&&m.visible)chk(m.position.x,1.6,m.position.z,4.4,{m:i})});
   HP.pat.forEach((m,i)=>{if(m.visible&&m.userData.a)chk(m.position.x,1.4,m.position.z,3.8,{k:100+i})});
   HP.lie.forEach((m,b)=>{if(m.visible)chk(m.position.x,1.6,m.position.z,2.4,{k:200+b})});
   return best}
  const staffNm=(t,k)=>{const c=post(t,k);return shown(c)||(c.n?(t==='Doctor'?'The duty doctor':`The ${t.toLowerCase()}`):(t==='Doctor'?'The duty doctor':`The ${t.toLowerCase()}`))};
  function patLine(a){const p=a.p,s=a.s,m=Math.max(1,Math.ceil(a.left/60));
   if(s===0)return p.amb?`${staffNm('Paramedic',0)} and ${staffNm('Paramedic',1)} are bringing case ${p.no} in from Ambulance 1 · ${p.c.toLowerCase()} · to bed ${p.bed+1}`:`Ticket ${p.tk} has just arrived · taking a ticket`;
   if(s===1)return`${staffNm('Nurse',0)} is triaging ${p.amb?'case '+p.no+' at bed '+(p.bed+1):'ticket '+p.tk} · ${p.tc.toFixed(1)} °C / ${p.tf.toFixed(1)} °F · ${p.pri[0].toLowerCase()}`;
   if(s===2)return`Case ${p.no} is waiting for Room ${p.room+1} · about ${m} min`;
   if(s===3)return`${docName(p.room).replace(/^the/,'The')} is seeing case ${p.no} · ${p.c.toLowerCase()} · ${p.amb?'at bed '+(p.bed+1):'Room '+(p.room+1)} · ${m} min left`;
   if(s===4)return`Case ${p.no} is resting on Ward A · bed ${p.bed+1} · ${p.care.toLowerCase()} · ${m} min left`;
   return`Case ${p.no} is going home · ${p.care.toLowerCase()} · get well soon!`}
  function panelLine(){const sel=HP.pin||HP.hover,A0=HP.A||[];
   if(sel&&sel.m!=null){const m=HP.staff[sel.m];if(!m)return null;const[t,k]=m.userData.post,c=post(t,k),nm=shown(c),j=HP.jobs&&HP.jobs[sel.m];if(!c.n)return`${t.toUpperCase()} · JOB OPEN · ${WS(t)}`;const me=nm||t;
    if(j&&j.p)return patLine({...j,p:j.p});if(j&&j.round!=null)return`${t==='Doctor'?'Dr ':''}${me} is doing the rounds on Ward A · bed ${j.round+1}`;if(j&&j.amb)return`${me} · Ambulance 1 · ${j.amb.st==='out'?'out on a call':j.amb.st==='in'?'reversing into the bay':'bringing a patient in'}`;
    if(j&&j.idle)return`${me} is ${j.idle}`;return t==='Doctor'?`Dr ${me} is ready in Room ${k+1} · next patient please`:`${me} is at the ${t==='Nurse'?(k?'nurse station':'triage desk'):'ambulance'}`}
   if(sel&&sel.k>=200){const a=HP.inBed&&HP.inBed[sel.k-200];if(a)return patLine(a)}
   if(sel&&sel.k>=100){const m=HP.pat[sel.k-100],a=m&&m.userData.a;if(a)return patLine(a)}
   const L=A0.filter(a=>a.s<5);if(!L.length)return'All quiet · the next patient is on the way';const pr=L.filter(a=>a.s===3||a.s===1||(a.s===0&&a.p.amb)),P=pr.length?pr:L;return patLine(P[Math.floor(simTime/6)%P.length])}
  function labelsHospital(){const sz=clamp(1000/cam.dist,13,22),A0=HP.A||[],am=HP.am||{st:'bay'};
   HP.staff.forEach((m,i)=>{if(!m||!m.visible)return;const[t,k]=m.userData.post,c=post(t,k),nm=shown(c);const tg=t==='Doctor'?`ROOM ${k+1}`:t==='Nurse'?(k?'WARD':'TRIAGE'):'AMBULANCE 1';
    tag(m.position.x,(m.userData.sat?3.8:4.5),m.position.z,nm?`★ ${nm} · ${t.toUpperCase()} · ${tg}`:c.n?`${t.toUpperCase()} · ${tg}`:`${t.toUpperCase()} · JOB OPEN · ${WS(t)}`,c.n?'rgba(46,139,87,.95)':'rgba(16,19,24,.8)',c.n?'#fff':'#9aa3ae')});
   // posts past the job list: a JOB OPEN pill where the person would work
   for(const c of HP.cr||[]){if(c.real)continue;const p=c.t==='Doctor'?toHud(RX[Math.min(2,c.k)],4.9,-3.4):c.t==='Nurse'?toHud(-8.6,3.6,-1.4):toHud(-20,4,-2);if(p)pill(`${c.t.toUpperCase()} · JOB OPEN · ${WS(c.t)}`,p.x,p.y,sz*.9,'rgba(16,19,24,.85)','#ffd34d')}
   HP.pat.forEach(m=>{const a=m.userData.a;if(!m.visible||!a)return;const st=SCOL[a.s][0];tag(m.position.x,m.userData.sat?3.1:3.7,m.position.z,`${a.p.amb?a.p.no:a.p.tk} · ${st}`,'rgba(16,19,24,.78)','#c8defa')});
   HP.lie.forEach((m,b)=>{const a=HP.inBed&&HP.inBed[b];if(m.visible&&a)tag(m.position.x,2.9,m.position.z,`${a.p.no} · ${SCOL[a.s][0]}`,'rgba(16,19,24,.78)','#c8defa')});
   {const p=toHud(AX,7.2,AZ);const s=am.st==='out'?(am.u<1?'LEAVING ON A CALL':`ON A CALL · BACK IN ${Math.max(1,Math.ceil(am.eta/60))} min`):am.st==='in'?'ARRIVING':am.st==='open'||am.st==='unload'?'UNLOADING':'IN THE BAY · READY';if(p)pill(`AMBULANCE 1 · ${s}`,p.x,p.y,sz,'rgba(217,58,47,.95)','#ffffff')}
   if(!isOpen('w_hosp')){const p=toHud(6,.2,10);if(p)pill(`BLUEPRINT PREVIEW · OPENS AT ${MS.w_hosp.n.toLocaleString('en-US')} SUBS`,p.x,p.y,sz*1.1,'rgba(15,47,92,.94)','#c8defa','#9fd0ff')}
   header('INSIDE TORQUEBLUEPRINT GENERAL HOSPITAL');bizPanelLine(panelLine(),'#2a8f86')}
  // the city: under the STEP INSIDE board (view3d/labels.js)
  W3.hospPill=(x,y,sz)=>{const am=E.amb(),n=E.active().filter(a=>a.s<5).length;pill(`EMERGENCY 24 h · ${n?n+' PATIENT'+(n>1?'S':'')+' INSIDE':'ALL QUIET'} · AMBULANCE ${am.st==='out'?'ON A CALL':'IN THE BAY'}`,x,y+sz*1.5,sz*.8,'rgba(42,143,134,.95)','#ffffff')};
  INTS.hosp={get scene(){return HP.S},build:buildHospital,isBuilt:()=>HP.built,sync:syncHospital,labels:labelsHospital,get home(){return HP.home}};
  if(location.hostname==='localhost')window.__HOSPDBG={HP,E};
 }
