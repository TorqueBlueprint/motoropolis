// node cutbox.mjs <in.glb> <out.glb> <node> <xmin,xmax,ymin,ymax,zmin,zmax>  -> deletes triangles of <node> whose world-space centroid is inside the box (e.g. lettering moulded into a grille)
import {io,F} from './common.mjs';
const [, , inp, outp, nodeName, boxS]=process.argv;const B=boxS.split(',').map(Number);
const d=await io.read(inp);const n=d.getRoot().listNodes().find(n=>n.getName()===nodeName);if(!n)throw 'no node '+nodeName;
const M=n.getWorldMatrix();let cut=0;
for(const p of n.getMesh().listPrimitives()){const a=p.getAttribute('POSITION'),I=p.getIndices().getArray();const v=[0,0,0];const W=[];
 for(let i=0;i<a.getCount();i++){a.getElement(i,v);W.push([0,1,2].map(k=>M[k]*v[0]+M[4+k]*v[1]+M[8+k]*v[2]+M[12+k]))}
 const keep=[];for(let t=0;t<I.length;t+=3){const c=[0,1,2].map(k=>(W[I[t]][k]+W[I[t+1]][k]+W[I[t+2]][k])/3);
  if(c[0]>=B[0]&&c[0]<=B[1]&&c[1]>=B[2]&&c[1]<=B[3]&&c[2]>=B[4]&&c[2]<=B[5]){cut++;continue}keep.push(I[t],I[t+1],I[t+2])}
 p.getIndices().setArray(new I.constructor(keep));F.compactPrimitive(p)}
await io.write(outp,d);console.log(JSON.stringify({node:nodeName,cut}));
