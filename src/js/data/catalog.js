//@ data/catalog.js
//@ closure scope (top level of the page IIFE). Ordered partial: see src/manifest.txt; //@ lines are dropped by tools/build.py
// ---------- data ----------
const MODELS=@@JSON:cars/models.json@@;
// Per-person car assignment is a hash over the model list, so appending a model would reshuffle everyone's car.
// The list is frozen per cohort: Wall of Mechanics names that joined before a model was added (index in
// state.json "names", which only grows by appending) and anonymous subscriber slots before that point keep hashing
// over the old list; later people hash over the full list. One row per growth step: [models, names, anonymous slots].
const MODEL_COHORTS=[[32,52,91],[33,53,95]]; // 2026-11-28: WRX STI added as model 33 (52 named + 91 anonymous slots existed: 143 subscribers); 2026-11-29: Ford F-150 Raptor added as model 34 (53 named + 95 anonymous: 148 subscribers)
function modelPool(named,idx,list){list=list||MODELS;for(const[nm,nn,na]of MODEL_COHORTS)if(idx>=0&&idx<(named?nn:na))return list.filter(m=>MODELS.indexOf(m)<nm);return list}
// low-poly car models (real make/model names as text in models.json `n`; no logos or badges): file in assets/cars, body colour cell in the palette texture
const CAR_GLB=@@JSON:cars/car_glb.json@@;
const ASSET_BASE=/\/(world|remake|xmas|perf)\//.test(location.pathname)?'../':'';
const COLORS=@@JSON:cars/colors.json@@;
const FAULTS=@@JSON:cars/faults.json@@;
const INSP=@@JSON:cars/inspections.json@@;
const PARTS=@@JSON:cars/parts.json@@;
function pickFault(kind){const list=kind?FAULTS.filter(f=>f.k===kind):FAULTS;let tw=0;for(const f of list)tw+=f.w;let r=R()*tw;for(const f of list){r-=f.w;if(r<=0)return f}return list[0]}
const L2='ABCDEFGHJKLMNPRSTUVWXYZ';
function plate(){const l=()=>L2[Math.floor(R()*L2.length)];return `${l()}${l()}${l()} ${String(Math.floor(R()*10000)).padStart(4,'0')}`}

