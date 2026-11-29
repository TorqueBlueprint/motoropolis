import { NodeIO } from '@gltf-transform/core';import { ALL_EXTENSIONS } from '@gltf-transform/extensions';import draco3d from 'draco3dgltf';
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder':await draco3d.createDecoderModule()});
const eq=(a,b)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<1e-6);
for(const n of process.argv.slice(2)){
 const A=await io.read('/home/claude/motoropolis/assets/people/hd/'+n), B=await io.read('/home/claude/motoropolis/assets/people/mid/'+n);
 const nA=A.getRoot().listNodes(), nB=B.getRoot().listNodes(); let ok=nA.length===nB.length;
 nA.forEach((x,i)=>{const y=nB[i];if(!y||x.getName()!==y.getName()||!eq(x.getTranslation(),y.getTranslation())||!eq(x.getRotation(),y.getRotation())||!eq(x.getScale(),y.getScale()))ok=false});
 const sA=A.getRoot().listSkins()[0], sB=B.getRoot().listSkins()[0];
 const jok=eq(sA.listJoints().map(j=>nA.indexOf(j)),sB.listJoints().map(j=>nB.indexOf(j)))&&eq(Array.from(sA.getInverseBindMatrices().getArray()),Array.from(sB.getInverseBindMatrices().getArray()));
 const aA=A.getRoot().listAnimations(), aB=B.getRoot().listAnimations(); let aok=aA.length===aB.length;
 aA.forEach((a,i)=>{const b=aB[i];if(!b||a.getName()!==b.getName())return aok=false;const ca=a.listChannels(),cb=b.listChannels();if(ca.length!==cb.length)return aok=false;
  ca.forEach((c,k)=>{const d=cb[k];if(c.getTargetPath()!==d.getTargetPath()||c.getTargetNode().getName()!==d.getTargetNode().getName()||!eq(Array.from(c.getSampler().getInput().getArray()),Array.from(d.getSampler().getInput().getArray()))||!eq(Array.from(c.getSampler().getOutput().getArray()),Array.from(d.getSampler().getOutput().getArray())))aok=false})});
 // weights sane
 const w=B.getRoot().listMeshes()[0].listPrimitives()[0].getAttribute('WEIGHTS_0');let wbad=0;for(let i=0;i<w.getCount();i++){const e=w.getElement(i,[]);const s=e.reduce((p,q)=>p+q,0);if(Math.abs(s-1)>0.01)wbad++}
 console.log(n,'nodes',ok,'skin',jok,'anim',aok,'joints',sB.listJoints().length,'badWeights',wbad);
}
