//@ people/job_models.js
//@ inside make3D(T,X): uses T (three), X (remake extras), scene, mat, box(), U(), LOT, cam, hctx.... Ordered partial: see src/manifest.txt; //@ lines are dropped by tools/build.py
 // job outfits made in Tripo (Mixamo rig): the MID level (src/data/people/anim_roles.json levels.mid) loaded on demand; HD swap and Mixamo animations in people/people_anim.js
 const JOB_GLB=@@JSON:jobs/job_models.json@@,CIV_GLB=['p_young_man_civil','p_young_woman_civil'],JOBP={};
 // TEST ONLY (A/B Short): ?mech=v2 swaps the mechanic for the new realistic model, ?people=v2 swaps the mechanic and both civilians (assets/people/{mid,hd}/*_v2.glb); default unchanged
 {const v2p=/[?&]people=v2(&|$)/.test(location.search),v2m=v2p||/[?&]mech=v2(&|$)/.test(location.search);if(v2m)for(const k in JOB_GLB)if(JOB_GLB[k]==='p_car_mechanic')JOB_GLB[k]='p_car_mechanic_v2';if(v2p)for(let i=0;i<CIV_GLB.length;i++)CIV_GLB[i]+='_v2'}
 const jobScene=f=>JOBP[f]||(JOBP[f]=X.ready1.then(()=>X.ld.loadAsync(ASSET_BASE+PCFG.levels.mid+f+'.glb')).then(g=>{g.scene.userData.clip=g.animations[0]||null;g.scene.userData.key=f;return g.scene}));

