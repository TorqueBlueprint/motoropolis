#!/usr/bin/env python3
"""HD person GLB (assets/people/hd/p_*.glb) from the owner's original Tripo GLB (~95k tris, 2048 jpg, Mixamo rig).
Full triangle count is kept (no decimation): vertices are welded (pos+normal+uv), baked to the rest pose and re-bound onto
the LIGHT model's skeleton (same node names, inverse binds and walk clip as assets/people/p_*.glb), so an HD file is a
drop-in swap for the light one. Geometry: Draco edgebreaker (pos 14 / normal 10 / uv 14 / weights 12 bits); texture: WebP.
Drops FB_ngon_encoding / KHR_materials_volume. Writes out.glb and out.glb.gz.
needs: numpy, Pillow, node; DRACO_DIR=<three>/examples/jsm/libs/draco/gltf (draco_encoder.js + draco_decoder.js/.wasm)
usage: build_hd.py orig.glb light.glb out.glb [tex=2048] [webp_q=90]"""
import sys,os,io,json,struct,gzip,subprocess,numpy as np
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from glbio import GLB
from PIL import Image
HERE=os.path.dirname(os.path.abspath(__file__))
src,lightf,dst=sys.argv[1:4]; TEX=int(sys.argv[4]) if len(sys.argv)>4 else 2048; Q=int(sys.argv[5]) if len(sys.argv)>5 else 90
o=GLB(src); L=GLB(lightf)
p=o.J['meshes'][0]['primitives'][0]; A=p['attributes']
P=o.acc(A['POSITION']).astype(np.float64);N=o.acc(A['NORMAL']).astype(np.float64);T=o.acc(A['TEXCOORD_0']);Jt=o.acc(A['JOINTS_0']).astype(np.int64);W=o.acc(A['WEIGHTS_0']).astype(np.float64);I=o.acc(p['indices']).ravel().astype(np.int64)
# rest-pose skinning matrices of the original (glTF: joint world * inverse bind; mesh node transform ignored)
sk=o.J['skins'][0]; ibm=o.acc(sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
S=np.array([o.world(j)@ibm[k] for k,j in enumerate(sk['joints'])])
M=np.einsum('vk,vkij->vij',W,S[Jt])  # per-vertex blended rest matrix
Pw=np.einsum('vij,vj->vi',M[:,:3,:3],P)+M[:,:3,3]
Nw=np.einsum('vij,vj->vi',M[:,:3,:3],N); Nw/=np.linalg.norm(Nw,axis=1,keepdims=True)+1e-12
# light skeleton must be identity at rest (S_l = I) so world rest positions are used as is
lsk=L.J['skins'][0]; libm=L.acc(lsk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
SL=np.array([L.world(j)@libm[k] for k,j in enumerate(lsk['joints'])]); assert np.abs(SL-np.eye(4)).max()<1e-3,np.abs(SL-np.eye(4)).max()
# joint remap by name
on=[o.J['nodes'][j]['name'] for j in sk['joints']]; ln=[L.J['nodes'][j]['name'] for j in lsk['joints']]
remap=np.array([ln.index(n) for n in on]); Jl=remap[Jt]
# also check rest joint positions agree
dj=max(np.linalg.norm(o.world(sk['joints'][k])[:3,3]-L.world(lsk['joints'][remap[k]])[:3,3]) for k in range(len(on)))
# weld identical (pos,nrm,uv) vertices; joints/weights follow position
key=np.c_[P,N,T.astype(np.float64)]
_,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel()
P2=Pw[first].astype(np.float32);N2=Nw[first].astype(np.float32);T2=T[first].astype(np.float32);J2=Jl[first];W2=W[first]
I2=inv[I].reshape(-1,3); I2=I2[(I2[:,0]!=I2[:,1])&(I2[:,1]!=I2[:,2])&(I2[:,0]!=I2[:,2])]
# sort weights desc, zero joint for zero weight, renormalise
ordr=np.argsort(-W2,axis=1); W2=np.take_along_axis(W2,ordr,1); J2=np.take_along_axis(J2,ordr,1); J2[W2<=0]=0; W2=W2/W2.sum(1,keepdims=True)
W2=W2.astype(np.float32); J2=J2.astype(np.uint8)
nv,nf=len(P2),len(I2)
tmp=dst+'.raw'; open(tmp,'wb').write(P2.tobytes()+N2.tobytes()+T2.tobytes()+J2.tobytes()+W2.tobytes()+I2.astype(np.uint32).tobytes())
r=subprocess.run(['node',os.path.join(HERE,'draco_enc.js'),tmp,dst+'.drc',str(nv),str(nf)],capture_output=True,text=True)
if r.returncode: print(r.stderr); sys.exit(1)
info=json.loads(r.stdout.strip().splitlines()[-1]); drc=open(dst+'.drc','rb').read(); os.remove(tmp); os.remove(dst+'.drc')
# texture
im=Image.open(io.BytesIO(o.bv(o.J['images'][0]['bufferView']))).convert('RGB')
if im.size[0]!=TEX: im=im.resize((TEX,TEX),Image.LANCZOS)
bio=io.BytesIO(); im.save(bio,'WEBP',quality=Q,method=6); webp=bio.getvalue()
# assemble from light JSON
J=json.loads(json.dumps(L.J)); out=bytearray(); bvs=[]
def put(b):
    while len(out)%4: out.append(0)
    bvs.append({'buffer':0,'byteOffset':len(out),'byteLength':len(b)}); out.extend(b); return len(bvs)-1
lp=J['meshes'][0]['primitives'][0]; la=lp['attributes']
dbv=put(drc)
# copy every non-mesh bufferView from the light file, remapping indices
mapbv={}
for i,v in enumerate(L.J['bufferViews']):
    used_by_img=any(im.get('bufferView')==i for im in L.J['images'])
    if used_by_img: continue
    mapbv[i]=put(L.bv(i)); 
    for k in ('byteStride','target'):
        if k in v: bvs[-1][k]=v[k]
for a in J['accessors']:
    if 'bufferView' in a: a['bufferView']=mapbv[a['bufferView']]
ibv=put(webp); J['images']=[{'bufferView':ibv,'mimeType':'image/webp','name':'tex_hd'}]
acc=J['accessors']
for k,nm in (('POSITION',None),('NORMAL',None),('TEXCOORD_0',None),('JOINTS_0',None),('WEIGHTS_0',None)):
    a=acc[la[k]]; a['count']=info['points'] if info['points'] else nv; a.pop('min',None); a.pop('max',None)
acc[la['POSITION']]['min']=P2.min(0).tolist(); acc[la['POSITION']]['max']=P2.max(0).tolist()
acc[la['JOINTS_0']]['componentType']=5121; acc[la['WEIGHTS_0']]['componentType']=5126
acc[lp['indices']]['count']=nf*3; acc[lp['indices']]['componentType']=5125 if nv>65535 else 5123
lp['extensions']={'KHR_draco_mesh_compression':{'bufferView':dbv,'attributes':info['ids']}}
J['bufferViews']=bvs; J['buffers']=[{'byteLength':len(out)}]
J['asset']={'version':'2.0','generator':'motoropolis build_hd.py (Tripo original -> Draco/WebP, light-model rig + walk)'}
while len(out)%4: out.append(0)
js=json.dumps(J,separators=(',',':')).encode(); js+=b' '*((4-len(js)%4)%4)
glb=struct.pack('<III',0x46546C67,2,12+8+len(js)+8+len(out))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(out),0x004E4942)+bytes(out)
open(dst,'wb').write(glb); open(dst+'.gz','wb').write(gzip.compress(glb,9,mtime=0))
print(json.dumps({'out':os.path.basename(dst),'verts':nv,'tris':nf,'drc':len(drc),'webp':len(webp),'glb':len(glb),'gz':os.path.getsize(dst+'.gz'),'height':float(P2[:,1].max()-P2[:,1].min()),'joint_dev':dj,'enc_points':info['points']}))
