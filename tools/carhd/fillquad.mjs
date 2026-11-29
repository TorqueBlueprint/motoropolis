// node fillquad.mjs <in> <out> <node> <xmin,xmax,ymin,ymax,z>  -> adds a flat front-facing quad (world space, normal +z) to <node>, e.g. to close the slot left by cutbox
import {io} from './common.mjs';
function inv4(m){const a=m,o=new Array(16);const [a00,a01,a02,a03,a10,a11,a12,a13,a20,a21,a22,a23,a30,a31,a32,a33]=a;
const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12,b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
let det=b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;det=1/det;
o[0]=(a11*b11-a12*b10+a13*b09)*det;o[1]=(a02*b10-a01*b11-a03*b09)*det;o[2]=(a31*b05-a32*b04+a33*b03)*det;o[3]=(a22*b04-a21*b05-a23*b03)*det;o[4]=(a12*b08-a10*b11-a13*b07)*det;o[5]=(a00*b11-a02*b08+a03*b07)*det;o[6]=(a32*b02-a30*b05-a33*b01)*det;o[7]=(a20*b05-a22*b02+a23*b01)*det;o[8]=(a10*b10-a11*b08+a13*b06)*det;o[9]=(a01*b08-a00*b10-a03*b06)*det;o[10]=(a30*b04-a31*b02+a33*b00)*det;o[11]=(a21*b02-a20*b04-a23*b00)*det;o[12]=(a11*b07-a10*b09-a12*b06)*det;o[13]=(a00*b09-a01*b07+a02*b06)*det;o[14]=(a31*b01-a30*b03-a32*b00)*det;o[15]=(a20*b03-a21*b01+a22*b00)*det;return o}
const tp=(m,v)=>[0,1,2].map(k=>m[k]*v[0]+m[4+k]*v[1]+m[8+k]*v[2]+m[12+k]);
const [, , inp, outp, nodeName, s]=process.argv;const [x0,x1,y0,y1,z]=s.split(',').map(Number);
const d=await io.read(inp);const n=d.getRoot().listNodes().find(n=>n.getName()===nodeName);const p=n.getMesh().listPrimitives()[0];
const M=n.getWorldMatrix(),iv=inv4(M);
// local normal = M^T * (0,0,1)
let ln=[M[2],M[6],M[10]];const L=Math.hypot(...ln);ln=ln.map(x=>x/L);
const W=[[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]];const base=p.getAttribute('POSITION').getCount();
for(const sem of p.listSemantics()){const a=p.getAttribute(sem);const el=a.getElementSize();const arr=a.getArray();const out=new arr.constructor(arr.length+4*el);out.set(arr);
 for(let k=0;k<4;k++){const val=sem==='POSITION'?tp(iv,W[k]):sem==='NORMAL'?ln:Array.from(arr.slice(0,el));out.set(val.slice(0,el),(base+k)*el)}a.setArray(out)}
const I=p.getIndices().getArray();const o=new (base+4>65535?Uint32Array:I.constructor)(I.length+6);o.set(I);o.set([base,base+1,base+2,base,base+2,base+3],I.length);p.getIndices().setArray(o);
await io.write(outp,d);console.log('quad added');
