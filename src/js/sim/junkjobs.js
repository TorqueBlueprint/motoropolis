//@ sim/junkjobs.js - the Junkyard as a business (TORQUEBLUEPRINT SALVAGE): JUNKJOBS = SHOPS.make({...}) (sim/shopjobs.js).
//@ A wreck every 14 min (840 s), 31-41 min each. Every job keeps the same clock from its start (t0), so the shared machines never
//@ clash: the weighbridge (0-330 s), the gantry crane (three 90 s lifts at 330, 1440 and 1740 s: mod 840 they fall at 330, 600
//@ and 60) and the crusher (1530-1740 s). Stages: TOWED IN -> WEIGH-IN -> TO THE BAY (crane) -> DEPOLLUTION -> PARTS OUT ->
//@ TO THE CRUSHER (crane) -> CRUSHING -> CUBE TO THE STACK (crane) -> PAID OUT (the seller collects) -> DONE.
//@ Three stripping bays (job g on bay g % 3); bays 1-2 have a Dismantler (staffOf('sucata','Dismantler',k)), bay 3 is run by the
//@ yard crew until a third one is hired (DISMANTLER JOB OPEN). The Crusher Operator runs the crane and the crusher, the
//@ Weighbridge Clerk weighs and pays. The seller is a Wall resident ("their old car": an older model, not their home-garage car)
//@ or a car known only by its plate (insurance write-off, abandoned). Weight from the drag specs (kg / lb), the steel price per
//@ tonne changes once a day (UTC). The usable parts go to the used-parts shelf of the Auto Parts store (display only).
//@ TC is display-only (nothing is saved). The city's own scrap loop (sim/services.js: worn-out cars -> B.sucata) is unchanged.
//@ closure scope (top level of the page IIFE). Ordered partial: see src/manifest.txt; //@ lines are dropped by tools/build.py
const JUNKJOBS=(()=>{
 const STEP=840,ARR=150,WEIGH=180,LIFT=90,CRUSH=210,L2=1440;
 // names that never appear on the junkyard's boards (besides the recorder's window.__HIDE)
 const BAN=['hunter-is-gay-af'];
 const hidden=n=>!!n&&(SHOPS.hidden(n)||BAN.some(b=>String(n).toLowerCase().includes(b)));
 // the wrecks: every model with a 3D car (not the fixed-colour ones), old everyday cars far more often than dear ones
 let PL=null;const pool=()=>PL||(PL=MODELS.filter(m=>m.glb&&CAR_GLB[m.glb]&&!CAR_GLB[m.glb].keep));
 const wOf=m=>m.price<=60000?3:m.price<=130000?1.6:m.price<=300000?.45:.06;
 // faded, sun-bleached paint
 const FADE=['#8c3b32','#3b5a86','#c9c7bf','#2c2f34','#6f7a6a','#a36a2c','#b9a35a','#6d7278','#5a3f5e','#7d2e2e','#d8d4c8','#4f6b5a'];
 const WHY=[{svc:'END OF LIFE',w:.34,km:[230000,410000]},{svc:'CRASH WRITE-OFF',w:.3,km:[20000,180000],crash:1},{svc:'BLOWN ENGINE',w:.14,km:[120000,320000]},
  {svc:'FAILED INSPECTION · RUST',w:.12,km:[180000,360000]},{svc:'FLOOD DAMAGE',w:.06,km:[30000,200000],flood:1},{svc:'ABANDONED VEHICLE',w:.04,km:[90000,300000],anon:1}];
 // parts worth pulling: [part, SKU, TC at the parts store, kg, needs]
 const PARTS=[['Alternator','UP-ALT',62,6],['Starter motor','UP-STR',48,4],['Headlight unit','UP-HDL',40,3],['Tail light','UP-TLL',22,1],['Door · front left','UP-DFL',75,24],
  ['Door · front right','UP-DFR',75,24],['Seats · front pair','UP-SFP',90,36],['Radiator','UP-RAD',44,7],['Engine ECU','UP-ECU',85,1],['Gearbox','UP-GBX',260,45],
  ['Wing mirror','UP-MIR',18,1],['Infotainment screen','UP-SCR',70,2],['Rear axle','UP-RAX',140,40],['Turbocharger','UP-TRB',210,9,'turbo'],['Engine · complete','UP-ENG',520,140,'engine']];
 const GR=[['A','like new'],['B','light wear'],['C','worn · tested']];
 // the steel price today (TC per tonne), the same for everyone: changes at 00:00 UTC
 const ppt=day=>170+SHOPS.h32('steel',day)%36;
 const R10=v=>Math.round(v/10)*10;
 const E=SHOPS.make({b:'sucata',role:'Dismantler',bays:3,act:3,step:STEP,out:10,seed:'junk',prefix:'S-',nameOff:37,resident:.55,crew:'The yard crew',
  open:()=>isOpen('sucata'),
  stages:['TOWED IN','WEIGH-IN','TO THE BAY','DEPOLLUTION','PARTS OUT','TO THE CRUSHER','CRUSHING','CUBE TO THE STACK','PAID OUT','DONE'],
  split:[ARR,WEIGH,LIFT,360,720,LIFT,CRUSH,LIFT,300].map(s=>s/2130),
  fill(r,c){const L=pool(),m=SHOPS.pickW(L.map(q=>({q,w:wOf(q)})),r).q||MODELS[0],why=SHOPS.pickW(WHY.filter(w=>!(w.anon&&c.name)),r);
   const col=FADE[Math.floor(r()*FADE.length)];
   const sp=(typeof DRAG!=='undefined'&&DRAG.SPEC&&DRAG.SPEC[m.glb])||null,kg0=sp&&sp.kg?sp.kg:Math.round(900+m.len*18);
   const kg=R10(kg0*(.97+r()*.05)),lb=Math.round(kg*2.20462),day=Math.floor(c.g*STEP/86400),pt=ppt(day),k=SHOPS.cls(m.price);
   const diesel=!!m.pickup||(sp&&/diesel/i.test(sp.fuel||'')),ev=sp&&/elec/i.test(sp.fuel||'');
   const km=Math.round(why.km[0]+r()*(why.km[1]-why.km[0]));
   // the tow: crashes, floods and abandoned cars always come on the hook; a few old cars are driven in for the last time
   const towed=why.crash||why.flood||why.anon||r()<.72,truck=SHOPS.h32('tow',c.g)%3;
   // the parts pulled (3-6; more on a dearer car, fewer on a flood car); grade A-C
   const want=Math.max(2,Math.min(6,Math.round(2.6+(k-1)*1.5+r()*2.2-(why.flood?1.5:0)))),cand=PARTS.filter(p=>p[4]==='turbo'?SHOPS.hasTurbo(m)&&!ev:p[4]==='engine'?why.svc!=='BLOWN ENGINE'&&!why.flood:true).slice();
   const parts=[];while(parts.length<want&&cand.length){const p=cand.splice(Math.floor(r()*cand.length),1)[0],g=why.crash&&/Door|Head/.test(p[0])?2:Math.floor(r()*3);parts.push({n:p[0],sku:p[1],each:Math.round(p[2]*k*(1-g*.18)),kg:p[3],grade:GR[g][0],gd:GR[g][1]})}
   const wheels=r()<.8;if(wheels)parts.push({n:'Alloy wheels ×4',sku:'UP-WHL',each:Math.round(120*k),kg:36,grade:'B',gd:'light wear',wh:1});
   // fluids drained at the depollution rig (L and US gal / qt), battery and airbags out
   const fuel=ev?0:Math.round(4+r()*22),oil=ev?0:Math.round((3.5+r()*2.5)*10)/10,cool=Math.round((4+r()*4)*10)/10;
   const fkg=Math.round(fuel*.75+oil*.9+cool*1.05+(ev?0:16)),pkg=parts.reduce((a,p)=>a+p.kg,0),cube=Math.max(420,kg-fkg-pkg);
   // what the seller is paid: steel by the tonne (weigh-in), the catalytic converter, the battery, a parts bonus; less depollution and the tow
   const lines=[[`Scrap steel · ${(kg/1000).toFixed(2)} t / ${lb.toLocaleString('en-US')} lb × ${pt} TC/t`,Math.round(kg/1000*pt)]];
   if(!ev)lines.push([diesel?'Catalytic converter + DPF':'Catalytic converter',Math.round((diesel?70:55)*(.8+k*.4)+r()*30)]);
   lines.push([ev?'Traction battery · to the recycler':'Battery · lead-acid',ev?Math.round(160+r()*80):8]);
   lines.push([`Reusable parts bonus · ${parts.length} parts`,Math.round(parts.reduce((a,p)=>a+p.each,0)*.08)]);
   lines.push(['Depollution · fluids, airbags',-18]);if(towed)lines.push(['Tow-in · 24H TOWING',-35]);
   const total=Math.max(40,lines.reduce((a,q)=>a+q[1],0));
   // the clock: weigh-in, crane, depollution, parts out, crane, crusher, crane at fixed times from t0; the seller's wait (PAID OUT) varies
   const dep=300+Math.round(r()*180),tail=60+Math.round(r()*560),sec=[ARR,WEIGH,LIFT,dep,L2-ARR-WEIGH-LIFT-dep,LIFT,CRUSH,LIFT,tail],dur=sec.reduce((a,b)=>a+b,0);
   return{dur,split:sec.map(s=>s/dur),m,model:m.n,color:col,svc:why.svc,why,crash:!!why.crash,flood:!!why.flood,anon:!!why.anon,kg,lb,pt,diesel,ev,km,towed,truck,parts,wheels,
    fuel,oil,cool,fkg,pkg,cube,cubeLb:Math.round(cube*2.20462),lines,total,seller:c.name&&!why.anon?c.name:null,tc:total,
    ticket:'WB-'+String(100000+(c.g%900000+900000)%900000)}},
  ready:' · seller paid',done:' · done',
  doing:()=>''});
 E.hidden=hidden;
 const ROLE_CR='Crusher Operator',ROLE_CL='Weighbridge Clerk';
 const crusherOp=()=>staffOf('sucata',ROLE_CR,0),clerk=()=>staffOf('sucata',ROLE_CL,0);
 const towDriver=j=>isOpen('reboques')?staffOf('reboques','Tow Truck Driver',j.truck):null;
 const nm=(n,fb)=>n&&!hidden(n)?n:fb;
 const whose=j=>j.name&&!hidden(j.name)?`${j.name}’s old ${j.model}`:`the ${j.model} ${j.plate}`;
 // the panel line: who is doing what to which wreck
 E.line=function(j,s,left){const w=whose(j),dm=nm(E.staffName(j),'The yard crew'),co=nm(crusherOp(),'The crane crew'),cl=nm(clerk(),'The weighbridge');
  const kg=`${j.kg.toLocaleString('en-US')} kg / ${j.lb.toLocaleString('en-US')} lb`;
  const d=s===0?(j.towed?`${nm(towDriver(j),'A tow truck')} is towing in ${w}`:`${w} is driving in to the weighbridge`)
   :s===1?`${cl} is weighing ${w} · ${kg}`:s===2?`${co} is craning ${w} to bay ${j.bay+1}`
   :s===3?`${dm} is draining the fluids from ${w}`:s===4?`${dm} is pulling parts from ${w} · ${j.parts.slice(0,2).map(p=>p.n.toLowerCase()).join(', ')}`
   :s===5?`${co} is craning ${w} into the crusher`:s===6?`${co} is crushing ${w} into a cube`:s===7?`${co} is stacking the cube from ${w} · ${j.cube.toLocaleString('en-US')} kg / ${j.cubeLb.toLocaleString('en-US')} lb`
   :j.name&&!hidden(j.name)?`${cl} paid ★ ${j.name} ${E.tc(j.total)} for the ${j.model}`:`${cl} paid out ${E.tc(j.total)} for the ${j.model} ${j.plate}`;
  const tl=s<E.RD?` · ${Math.max(1,Math.ceil(left/60))} min left`:'';
  const open=s>=3&&s<=4&&!E.staffName(j)?` · ${E.ROLE} JOB OPEN`:'';
  return `${d} · ${j.no}${tl}${open}`};
 // today since 00:00 UTC: cars in, tonnes in, TC paid out, cubes made, parts pulled (cached per job)
 let TK='',TV=null;
 function log(t){t=t==null?SHOPS.now():t;const g1=Math.floor(t/STEP),d0=Math.floor(t/86400)*86400,key=g1+':'+E.open()+':'+Math.floor((t-d0)/30);if(key===TK)return TV;
  let n=0,kg=0,tc=0,cubes=0,parts=0;if(E.open())for(let g=Math.floor(d0/STEP)-4;g<=g1;g++){const j=E.job(g);if(j.st[1]>=d0&&j.st[1]<=t){n++;kg+=j.kg}if(j.st[8]>=d0&&j.st[8]<=t){cubes++;tc+=j.total}if(j.st[5]>=d0&&j.st[5]<=t)parts+=j.parts.length}
  TK=key;return TV={n,kg,tc,cubes,parts}}
 // the parts pulled lately (newest first): {p, j}
 function partsOut(t,n){t=t==null?SHOPS.now():t;const L=[];if(!E.open())return L;for(let g=Math.floor(t/STEP);L.length<(n||8)&&g>Math.floor(t/STEP)-60;g--){const j=E.job(g);if(j.st[5]>t)continue;for(const p of j.parts){if(L.length>=(n||8))break;L.push({p,j})}}return L}
 // the residents whose cars went through the crusher in the last 7 days (newest first, each once, hidden names left out)
 function honour(t,n){t=t==null?SHOPS.now():t;const L=[],seen=new Set();if(!E.open())return L;for(let g=Math.floor(t/STEP);L.length<(n||24)&&g>Math.floor((t-7*86400)/STEP);g--){const j=E.job(g);if(j.st[6]>t||!j.name||hidden(j.name)||seen.has(j.name))continue;seen.add(j.name);L.push(j)}return L}
 // the cube stack: one load = 12 cubes; the cubes of the current load (job numbers g, oldest first)
 const LOAD=12;
 function stack(t){t=t==null?SHOPS.now():t;if(!E.open())return[];let gd=null;for(let g=Math.floor(t/STEP);g>Math.floor(t/STEP)-6;g--){if(E.job(g).st[8]<=t){gd=g;break}}if(gd==null)return[];
  const c0=gd-(((gd%LOAD)+LOAD)%LOAD),out=[];for(let g=c0;g<=gd;g++)out.push(g);return out}
 return Object.assign(E,{STEP_S:STEP,L2,LIFT,CRUSH,LOAD,ppt,log,partsOut,honour,stack,crusherOp,clerk,towDriver,whose,ROLE_CR,ROLE_CL,hiddenName:hidden})})();
