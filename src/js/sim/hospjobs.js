//@ sim/hospjobs.js - the Hospital as a place that works (same idea as the shops, sim/shopjobs.js): HOSPJOBS, one seeded patient timetable.
//@ Pure and deterministic: every patient comes from the UTC clock (SHOPS.h32 / SHOPS.rng, no Math.random), so everyone sees the same
//@ hospital at the same time. Patients are ANONYMOUS NPCs: a case number (C-1234), a queue ticket (A-041 walk-in, E-043 ambulance)
//@ and a generic, non-graphic reason for the visit (sprained ankle, flu, check-up...). A patient is never a Wall name.
//@ A patient arrives every STEP s (600 / number of consultation rooms). Walk-in: ARRIVED (in through the door, takes a ticket) ->
//@ TRIAGE (the nurse at the desk) -> WAITING (a seat) -> IN CONSULTATION (room = g % rooms, that room's doctor) -> OBSERVATION
//@ (only every 3rd patient may get a ward bed: bed = (g / 3) % 4, so two patients never share a bed) -> DISCHARGED (discharge desk,
//@ out of the door). Every 6th patient (g % 6 == 3) usually comes by ambulance: the ambulance leaves the bay 7 min before, reverses
//@ back in, the paramedics wheel the stretcher to the ward bed and the triage and the consultation happen at the bed.
//@ Consultation rooms in use = the Doctor posts of w_hosp in job_list.json (1..3); the posts past them show JOB OPEN in the interior.
//@ TC (Torque Coins) on the discharge note are display-only, like the shops. Used by interiors/hospital.js and view3d/labels.js.
//@ closure scope (top level of the page IIFE). Ordered partial: see src/manifest.txt; //@ lines are dropped by tools/build.py
const HOSPJOBS=(()=>{
 const H=SHOPS.h32,RNG=SHOPS.rng,BEDS=4,OBS_EVERY=3,AMB_EVERY=6,AMB_OUT=420,STAGES=['ARRIVED','TRIAGE','WAITING','IN CONSULTATION','OBSERVATION','DISCHARGED','GONE HOME'];
 // walk-in reasons: [name, weight, consultation s, chance of a short observation, the care note, feverish?]
 const WALKIN=[['Sprained ankle',.13,420,0,'Ice, strapping and rest',0],['Flu symptoms',.15,360,.2,'Fluids, rest, paracetamol',1],['Routine check-up',.14,330,0,'All clear · see you next year',0],
  ['Minor cut',.1,400,0,'Cleaned and dressed',0],['Mild fever',.1,360,.5,'Fluids and rest',1],['Sore throat',.08,300,0,'Warm drinks and lozenges',0],
  ['Twisted wrist',.08,420,0,'X-ray clear · wrist support',0],['Allergy check',.06,330,.35,'Antihistamine',0],['Back strain',.08,390,0,'Gentle stretches and rest',0],
  ['Headache',.08,330,.3,'Rest, water and quiet',0]].map(a=>({n:a[0],w:a[1],c:a[2],obs:a[3],care:a[4],fev:a[5]}));
 // ambulance reasons (always a little observation on the ward)
 const AMBC=[['Fender-bender check-up',.4,'Precaution check · all clear'],['Twisted knee (sports)',.25,'Knee support and rest'],['Dizzy spell',.2,'Fluids · monitored · fine'],
  ['Fall at home · check-up',.15,'Bruising only · rest']].map(a=>({n:a[0],w:a[1],c:390,obs:1,care:a[2],fev:0}));
 const now=()=>Date.now()/1000,mod=(a,n)=>((a%n)+n)%n,pad3=n=>String(mod(n,1000)).padStart(3,'0');
 // rooms in use = the Doctor posts in the job list (read lazily: people/jobs.js comes later in the page)
 let R=0,STEP=300,SLOT=600,OBSMAX=2400,LOOK=12;
 function setup(){if(R)return;let n=0;try{for(const j of JOB_LIST)if(j[0]==='w_hosp'&&j[1]==='Doctor')n+=j[2]}catch(e){}R=Math.min(3,Math.max(1,n||2));
  STEP=Math.round(600/R);SLOT=R*STEP;OBSMAX=Math.min(2400,OBS_EVERY*BEDS*STEP+40-(330+SLOT-120)-30);LOOK=Math.ceil((340+SLOT+OBSMAX+160)/STEP)+1}
 const cache=new Map();
 function pat(g){setup();let p=cache.get(g);if(p)return p;const r=RNG(H('hosp',g)),base=g*STEP;
  const bed=mod(g,OBS_EVERY)===0?mod(Math.floor(g/OBS_EVERY),BEDS):-1,amb=mod(g,AMB_EVERY)===3&&r()<.75,room=mod(g,R);
  const c=SHOPS.pickW(amb?AMBC:WALKIN,r);
  const t0=base+(amb?0:Math.floor(r()*40)),arr=amb?100:30+Math.floor(r()*12),tri=Math.min(STEP-80,120+Math.floor(r()*50));
  const cs=base+300+Math.floor(r()*30),cl=Math.min(SLOT-120,c.c+Math.floor(r()*60)),ce=cs+cl;
  const obs=bed>=0&&(amb||r()<c.obs)?Math.min(OBSMAX,1200+Math.floor(r()*1000)):0,dis=90+Math.floor(r()*30);
  const st=[t0,t0+arr,t0+arr+tri,cs,ce,ce+obs,ce+obs+dis];
  // triage numbers (dual units): temperature, pulse; priority from the reason
  const tc=Math.round((c.fev?37.7+r()*.8:36.4+r()*.7)*10)/10,tf=Math.round((tc*9/5+32)*10)/10,hr=62+Math.floor(r()*26)+(c.fev?12:0);
  const pri=amb?['URGENT','#e8b931']:c.n==='Routine check-up'||c.n==='Allergy check'?['NON-URGENT','#2f6fd9']:['STANDARD','#2e8b57'];
  // the discharge note: what the visit cost, all of it covered by the city health plan (TC, display only)
  const lines=[['Consultation',25]];if(c.n==='Twisted wrist')lines.push(['X-ray',30]);if(c.n==='Minor cut')lines.push(['Dressing',6]);if(obs)lines.push([`Observation · ${Math.round(obs/60)} min`,40]);if(amb)lines.push(['Ambulance',60]);
  const total=lines.reduce((a,q)=>a+q[1],0);
  p={g,no:'C-'+(1000+mod(g,9000)),tk:(amb?'E-':'A-')+pad3(g),room,bed:obs?bed:-1,amb,c:c.n,care:c.care,t0,t1:st[6],st,cs,ce,obs,tc,tf,hr,pri,lines,total,seat:mod(g*5,14)};
  cache.set(g,p);if(cache.size>900)cache.delete(cache.keys().next().value);return p}
 const stageAt=(p,t)=>{if(t<p.t0)return-1;if(t>=p.t1)return 6;for(let i=5;i>=0;i--)if(t>=p.st[i])return i;return 0};
 // everyone in the building at time t: [{p, s, inS (s into the stage), left (s to the end of the stage)}], oldest first
 function active(t){t=t==null?now():t;setup();const g1=Math.floor(t/STEP),out=[];
  for(let g=g1-LOOK;g<=g1+1;g++){const p=pat(g);if(t<p.t0||t>=p.t1)continue;const s=stageAt(p,t);out.push({p,s,inS:t-p.st[s],left:p.st[s+1]-t})}return out}
 // the ambulance: {st: 'bay' | 'out' | 'in' (reversing in, u 0..1) | 'unload' (stretcher, u 0..1 to the bed) | 'back' (stretcher back, u 0..1), p: the call's patient, eta}
 function amb(t){t=t==null?now():t;setup();const g1=Math.floor((t+AMB_OUT+40)/STEP);
  for(let g=g1;g>g1-LOOK;g--){if(mod(g,AMB_EVERY)!==3)continue;const p=pat(g);if(!p.amb)continue;const d=t-p.t0;
   if(d>=-AMB_OUT&&d<0)return{st:'out',p,eta:-d,u:Math.min(1,(d+AMB_OUT)/10)};if(d>=0&&d<12)return{st:'in',p,u:d/12};if(d>=12&&d<20)return{st:'open',p,u:(d-12)/8};
   if(d>=20&&d<100)return{st:'unload',p,u:(d-20)/80};if(d>=100&&d<150)return{st:'back',p,u:(d-100)/50};if(d>=150)return{st:'bay',p,last:p}}
  return{st:'bay',p:null}}
 // the next ambulance call after t (for the board)
 function nextCall(t){t=t==null?now():t;setup();for(let g=Math.floor(t/STEP);g<Math.floor(t/STEP)+AMB_EVERY*3;g++){if(mod(g,AMB_EVERY)!==3)continue;const p=pat(g);if(p.amb&&p.t0-AMB_OUT>t)return p}return null}
 // the last n patients discharged (stage DISCHARGED reached) before t, newest first
 function discharged(t,n){t=t==null?now():t;setup();const L=[];for(let g=Math.floor(t/STEP);L.length<(n||6)&&g>Math.floor(t/STEP)-LOOK-400;g--){const p=pat(g);if(p.st[5]<=t)L.push(p)}return L}
 // today since 00:00 UTC: patients discharged, by ambulance, average wait (arrival -> consultation, minutes)
 let TK='',TV=null;
 function today(t){t=t==null?now():t;setup();const d0=Math.floor(t/86400)*86400,key=d0+':'+Math.floor(t/STEP);if(key===TK)return TV;let n=0,na=0,w=0;
  for(let g=Math.floor(d0/STEP)-LOOK;g<=Math.floor(t/STEP);g++){const p=pat(g);if(p.st[5]>=d0&&p.st[5]<=t){n++;if(p.amb)na++;w+=p.cs-p.t0}}TK=key;return TV={n,amb:na,wait:n?Math.round(w/n/60):0}}
 const tc=v=>`${Math.round(v).toLocaleString('en-US')} TC`;
 return{STAGES,BEDS,get R(){setup();return R},get STEP(){setup();return STEP},pat,stageAt,active,amb,nextCall,discharged,today,tc,now,AMB_OUT}})();
