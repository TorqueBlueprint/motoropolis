// node cutcomp.mjs <in.glb> <out.glb> <node> <xmin,xmax,ymin,ymax,zmin,zmax> -> deletes connected components of <node> lying entirely inside the world-space box (separate lettering pieces)
import {io,F} from './common.mjs';
const [, , inp, outp, nodeName, boxS]=process.argv;const B=boxS.split(',').map(Number);
const d=await io.read(inp);const n=d.getRoot().listNodes().find(n=>n.getName()===nodeName);const M=n.getWorldMatrix();let cut=0,comps=0;
for(const p of n.getMesh().listPrimitives()){const a=p.getAttribute('POSITION'),I=p.getIndices().getArray();const v=[0,0,0];const W=[];
 for(let i=0;i<a.getCount();i++){a.getElement(i,v);W.push([0,1,2].map(k=>M[k]*v[0]+M[4+k]*v[1]+M[8+k]*v[2]+M[12+k]))}
 const km=new Map();const id=W.map(w=>{const k=w.map(x=>Math.round(x*1e4)).join();if(!km.has(k))km.set(k,km.size);return km.get(k)});
 const par=[...Array(km.size).keys()];const f=x=>par[x]===x?x:(par[x]=f(par[x]));
 for(let t=0;t<I.length;t+=3){const r=f(id[I[t]]);par[f(id[I[t+1]])]=r;par[f(id[I[t+2]])]=r}
 const inside=new Map();for(let i=0;i<W.length;i++){const c=f(id[i]);const w=W[i];const ok=w[0]>=B[0]&&w[0]<=B[1]&&w[1]>=B[2]&&w[1]<=B[3]&&w[2]>=B[4]&&w[2]<=B[5];inside.set(c,(inside.get(c)??true)&&ok)}
 comps+=[...inside.values()].filter(Boolean).length;
 const keep=[];for(let t=0;t<I.length;t+=3){if(inside.get(f(id[I[t]]))){cut++;continue}keep.push(I[t],I[t+1],I[t+2])}
 p.getIndices().setArray(new I.constructor(keep));F.compactPrimitive(p)}
await io.write(outp,d);console.log(JSON.stringify({node:nodeName,comps,cut}));
