//@ people/people_anim.js - every skinned person: Mixamo animations (people/anims.js) + MID/HD level of detail
//@ inside make3D(T,X): uses T (three), X (remake extras), scene, camera, LOD3, personJob/jobScene. Ordered partial: see src/manifest.txt; //@ lines are dropped by tools/build.py
//@ Config and roles: src/data/people/anim_roles.json. Building code keeps calling walkPose(g,phase,moving) and
//@ moving the person; here a per-frame tick (view3d/frame.js, before the render) measures each visible person's
//@ ground speed and drives its controller: loco(speed) while it moves (idle/walk/run matched to the speed: no
//@ sliding), its role's clips once it has stood still for a moment, or a clip asked for with pAct(g,'wave').
//@ Far and off-screen people update less often. HD: the nearest few swap their mesh to the HD file, bound to the
//@ same bones (one animation, no pop when swapping).
 const PCFG=@@JSON:people/anim_roles.json@@;
 const PA={list:[],lib:null,libP:null,n:0,hdQ:0,hdP:{},frus:new T.Frustum(),pm:new T.Matrix4(),v:new T.Vector3(),v2:new T.Vector3(),sph:new T.Sphere(),stat:{live:0,upd:0,hd:0}};
 const paLib=()=>PA.libP||(PA.libP=(X.ready1||Promise.resolve()).then(()=>{const A=makeAnims(T,{url:ASSET_BASE+'assets/people/anims/mixamo_lib.glb',loader:X.ld});return A.load().then(()=>{PA.lib=A;return A})}).catch(e=>{console.warn('people anims',e);return null}));
 // one shared, slightly enlarged bind-pose sphere per geometry: skinned people can be frustum-culled (walk/kneel stay inside it)
 function paSphere(o){const g=o.geometry;if(!g.userData.paS){if(!g.boundingSphere)g.computeBoundingSphere();const s=g.boundingSphere.clone();s.radius*=1.35;g.userData.paS=s}o.boundingSphere=g.userData.paS;o.frustumCulled=true}
 // register a person built by personJob (key = model file name, e.g. p_car_mechanic) or personGLB (key 'man')
 function paReg(g,root,key){let sk=null;root.traverse(o=>{if(o.isSkinnedMesh&&!sk)sk=o});if(!sk)return null;
  const pa={g,root,sk,key,female:PCFG.female.includes(key),ctl:null,on:false,act:null,v:0,still:0,rc:null,rT:0,last:null,acc:0,k:PA.n++,ws:1,wsN:0,hd:null,hdOn:false,gone:0,y0:g.position.y,seat:null};
  paSphere(sk);g.userData.pa=pa;PA.list.push(pa);if(X&&X.ld)paLib();return pa}
 function paDrop(pa){if(!pa)return;const i=PA.list.indexOf(pa);if(i>=0)PA.list.splice(i,1);if(pa.ctl)pa.ctl.dispose();pa.ctl=null;if(pa.g.userData.pa===pa)pa.g.userData.pa=null}
 // building code: ask for a looping clip (e.g. 'wave', 'sit_idle'), null to go back to walking/idle. o.seat: world-space
 // height of the seat (sit clips: the hips are lowered/raised onto it)
 function pAct(m,name,o){const pa=m&&m.userData.pa;if(!pa)return false;pa.act=name||null;pa.seat=name&&o&&o.seat!=null?o.seat:null;return!!pa.ctl}
 function paRole(pa){const ud=(pa.outer||pa.g).userData,r=ud.animRole||PCFG.jobs[pa.job||ud.job||''];return r&&PCFG.roles[r]||null}
 function paPick(L){let s=0;for(const c of L)s+=c[1];let u=Math.random()*s;for(const c of L){u-=c[1];if(u<=0)return c}return L[0]}
 function paLive(o,scn){while(o){if(!o.visible)return 0;if(o===scn)return 1;if(!o.parent)return o.isScene?-1:-2;o=o.parent}return 0}
 // the HD mesh: the HD file's geometry and material (shared by everyone of that model), bound to this person's bones
 function paHDscene(key){return PA.hdP[key]||(PA.hdP[key]=PA.hdQ=Promise.resolve(PA.hdQ).catch(()=>{}).then(()=>X.ready1).then(()=>X.ld.loadAsync(ASSET_BASE+PCFG.levels.hd+key+'.glb')).then(g=>{let s=null;g.scene.traverse(o=>{if(o.isSkinnedMesh&&!s)s=o});return s}).catch(e=>{console.warn('people HD',key,e);return null}))}
 function paHD(pa,on){if(on===pa.hdOn&&(!on||pa.hd))return;pa.hdOn=on;
  if(!on){if(pa.hd){pa.hd.visible=false;pa.sk.visible=true}return}
  if(pa.hd){pa.hd.visible=true;pa.sk.visible=false;return}
  if(pa.hdLoading)return;pa.hdLoading=true;paHDscene(pa.key).then(src=>{if(!src)return;const by={};pa.root.traverse(o=>{if(o.isBone)by[o.name]=o});const bones=src.skeleton.bones.map(b=>by[b.name]);if(bones.some(b=>!b))return console.warn('people HD bones',pa.key);
   const m=new T.SkinnedMesh(src.geometry,src.material);m.name='hd';m.position.copy(pa.sk.position);m.quaternion.copy(pa.sk.quaternion);m.scale.copy(pa.sk.scale);m.castShadow=pa.sk.castShadow;m.receiveShadow=pa.sk.receiveShadow;
   m.bind(new T.Skeleton(bones,src.skeleton.boneInverses),pa.sk.bindMatrix);paSphere(m);pa.sk.parent.add(m);pa.hd=m;m.visible=pa.hdOn;pa.sk.visible=!pa.hdOn}).finally(()=>{pa.hdLoading=false})}
 function paAttach(pa){
  // the old walk clip is no longer needed; back to the rest pose first (the retarget reads the hips' current transform:
  // the same rest for every clone of a model = one shared set of baked clips, and the feet on the ground)
  for(const ud of[pa.g.userData,pa.outer&&pa.outer.userData])if(ud&&ud.mix){ud.mix.stopAllAction();ud.mix=null}
  if(pa.g.userData.rest)for(const[b,q,p]of pa.g.userData.rest){b.quaternion.copy(q);b.position.copy(p)}
  const c=PA.lib.attach(pa.root,{female:pa.female});if(!c)return;pa.ctl=c;
  c.loco(0,{fade:0})}
 // state for one person this frame (cheap; the mixer itself updates at the person's rate)
 function paState(pa,dt){const c=pa.ctl,sc=pa.ws;
  if(pa.act){if(pa.cur!==pa.act){c.play(pa.act,{fade:.35,loop:true});pa.cur=pa.act}pa.still=0;return}
  const mv=pa.v>.25*sc&&(pa.on||pa.v>.7*sc);
  if(mv){c.loco(pa.v);pa.cur='loco';pa.still=0;pa.rc=null;return}
  pa.still+=dt;const L=pa.still>1.2?paRole(pa):null;
  if(!L){c.loco(0);pa.cur='loco';return}
  if((pa.rT-=dt)>0)return;const p=paPick(L),nm=p[0];pa.rc=nm;
  if(nm==='idle'||!c.has(nm)){c.loco(0);pa.cur='loco';pa.rT=p[2]||3;return}
  const once=!p[2];c.play(nm,{fade:.4,loop:!once&&nm!=='kneel'&&nm!=='pick_up',then:null});pa.cur=nm;const d=(c.clip(nm)||{duration:2}).duration;pa.rT=once?d+.3:Math.max(p[2],nm==='kneel'?d:0)}
 // every frame, before the render: scn = the scene being drawn (the city or the interior), inside = interior view
 function paTick(dt,scn,inside){if(!PA.list.length)return;dt=Math.min(dt||0,.25);PA.n++;
  camera.updateMatrixWorld();PA.pm.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);PA.frus.setFromProjectionMatrix(PA.pm);
  const cp=camera.position,lib=PA.lib,near=inside?PCFG.hd.inside:PCFG.hd.near,far=inside?PCFG.hd.inside*1.3:PCFG.hd.far,hdC=[];let attach=6,live=0,upd=0;
  for(let i=PA.list.length-1;i>=0;i--){const pa=PA.list[i];if(pa.outer&&!pa.outer.visible){pa.acc+=dt;continue}
   const lv=paLive(pa.g,scn);if(lv!==1){if(lv===-2){if((pa.gone+=dt)>3){if(pa.ctl)pa.ctl.dispose();PA.list.splice(i,1);pa.g.userData.pa=null;if(pa.outer&&pa.outer.userData.pa===pa)pa.outer.userData.pa=null}}else pa.gone=0;pa.acc=Math.min(1,pa.acc+dt);pa.last=null;if(pa.hdOn)paHD(pa,false);continue}
   pa.gone=0;live++;
   if(!pa.ctl){if(!lib||attach<=0)continue;attach--;paAttach(pa);if(!pa.ctl)continue}
   const g=pa.g;g.updateWorldMatrix(true,false);const p=PA.v.setFromMatrixPosition(g.matrixWorld);
   if(!(pa.wsN--)){pa.wsN=90;pa.ws=PA.v2.setFromMatrixScale(g.matrixWorld).y||1}
   // ground speed from the movement since last frame (a jump of more than 8 m/s is a teleport, not a walk)
   if(pa.last&&dt>0){const s=Math.hypot(p.x-pa.last.x,p.z-pa.last.z)/dt;if(s<8*pa.ws)pa.v+=(s-pa.v)*Math.min(1,dt/.18)}(pa.last||(pa.last=new T.Vector3())).copy(p);
   paState(pa,dt);
   const d=p.distanceTo(cp)/pa.ws;PA.sph.center.copy(p);PA.sph.radius=1.6*pa.ws;const vis=PA.frus.intersectsSphere(PA.sph);
   if(pa.key!=='man'&&vis&&d<far)hdC.push([pa.hdOn?d-3:d,pa,d]);else if(pa.hdOn)paHD(pa,false);
   pa.acc+=dt;const every=!vis?12:d<22?1:d<50?2:d<100?3:6;
   if((PA.n+pa.k)%every===0||pa.act&&pa.acc>.05){pa.ctl.update(pa.acc);pa.uDt=pa.acc;pa.acc=0;upd++;
    if(pa.seat!=null&&pa.ctl.rig.hips){const h=pa.ctl.rig.hips;h.updateWorldMatrix(true,false);const k=Math.min(1,pa.uDt*5);g.position.y+=k*(pa.seat+.1*pa.ws-h.matrixWorld.elements[13])/(g.parent?PA.v2.setFromMatrixScale(g.parent.matrixWorld).y:1)}
    else if(g.position.y!==pa.y0){const k=Math.min(1,pa.uDt*5);g.position.y+=(pa.y0-g.position.y)*k;if(Math.abs(g.position.y-pa.y0)<1e-3)g.position.y=pa.y0}}}
  // HD for the nearest few on screen (hysteresis: the ones already HD keep it until hd.far)
  hdC.sort((a,b)=>a[0]-b[0]);let n=0;for(const[,pa,d]of hdC){const on=n<PCFG.hd.max&&(d<near||pa.hdOn&&d<far);if(on)n++;paHD(pa,on)}
  PA.stat.live=live;PA.stat.upd=upd;PA.stat.hd=n}
 if(/^(localhost|127\.0\.0\.1)$/.test(location.hostname))window.__PA=PA;
