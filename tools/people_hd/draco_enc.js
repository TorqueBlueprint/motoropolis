// Draco-encode a skinned triangle mesh (POSITION, NORMAL, TEXCOORD_0, JOINTS_0 u8, WEIGHTS_0) with edgebreaker, then decode it back to get
// the decoded point count for the glTF accessors. Uses three's emscripten Draco builds (examples/jsm/libs/draco/gltf/), set DRACO_DIR.
// usage: DRACO_DIR=.../three/examples/jsm/libs/draco/gltf node draco_enc.js in.bin out.drc nverts nfaces [qpos=14 qnrm=10 quv=14 qgen=12 speed=2]
const fs=require('fs');const DD=process.env.DRACO_DIR||__dirname;const [,,inp,out,nv_,nf_,qp='14',qn='10',qu='14',qg='12',sp='2']=process.argv;const nv=+nv_,nf=+nf_;
const buf=fs.readFileSync(inp);let o=0;const take=(T,n)=>{const a=new T(buf.buffer.slice(buf.byteOffset+o,buf.byteOffset+o+n*T.BYTES_PER_ELEMENT));o+=n*T.BYTES_PER_ELEMENT;return a};
const P=take(Float32Array,nv*3),N=take(Float32Array,nv*3),U=take(Float32Array,nv*2),J=take(Uint8Array,nv*4),W=take(Float32Array,nv*4),I=take(Uint32Array,nf*3);
const E=require(DD+'/draco_encoder.js');
const mod=E();const go=m=>{
  const mb=new m.MeshBuilder(),mesh=new m.Mesh(),enc=new m.Encoder();
  mb.AddFacesToMesh(mesh,nf,I);
  const ids={POSITION:mb.AddFloatAttributeToMesh(mesh,m.POSITION,nv,3,P),NORMAL:mb.AddFloatAttributeToMesh(mesh,m.NORMAL,nv,3,N),TEXCOORD_0:mb.AddFloatAttributeToMesh(mesh,m.TEX_COORD,nv,2,U),
    JOINTS_0:mb.AddUInt8Attribute(mesh,m.GENERIC,nv,4,J),WEIGHTS_0:mb.AddFloatAttributeToMesh(mesh,m.GENERIC,nv,4,W)};
  enc.SetAttributeQuantization(m.POSITION,+qp);enc.SetAttributeQuantization(m.NORMAL,+qn);enc.SetAttributeQuantization(m.TEX_COORD,+qu);enc.SetAttributeQuantization(m.GENERIC,+qg);
  enc.SetSpeedOptions(+sp,+sp);enc.SetEncodingMethod(m.MESH_EDGEBREAKER_ENCODING);
  const da=new m.DracoInt8Array();const len=enc.EncodeMeshToDracoBuffer(mesh,da);if(!len)throw new Error('encode failed');
  const ob=Buffer.alloc(len);for(let i=0;i<len;i++)ob[i]=da.GetValue(i);fs.writeFileSync(out,ob);
  const D=require(DD+'/draco_decoder.js');D({wasmBinary:fs.readFileSync(DD+'/draco_decoder.wasm')}).then(dm=>{const db=new dm.DecoderBuffer();db.Init(new Int8Array(ob),ob.length);const dec=new dm.Decoder();const mo=new dm.Mesh();const st=dec.DecodeBufferToMesh(db,mo);if(!st.ok())throw new Error('decode '+st.error_msg());
const pts=mo.num_points(),fc=mo.num_faces();
// verify attribute round trip on joints (sum check)
const att=dec.GetAttributeByUniqueId(mo,ids.JOINTS_0);const arr=new dm.DracoUInt8Array();dec.GetAttributeUInt8ForAllPoints(mo,att,arr);let js=0;for(let i=0;i<arr.size();i++)js+=arr.GetValue(i);
console.log(JSON.stringify({ids,len,points:pts,faces:fc,jsum:js}));});
};
if(mod&&mod.then)mod.then(go);else console.error('no promise');
