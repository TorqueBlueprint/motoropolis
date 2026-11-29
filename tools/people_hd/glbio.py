import json,struct,numpy as np
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
class GLB:
    def __init__(s,f):
        b=open(f,'rb').read(); jl=struct.unpack('<I',b[12:16])[0]; s.J=json.loads(b[20:20+jl]); s.bin=b[20+jl+8:]
        s.par={c:i for i,n in enumerate(s.J['nodes']) for c in n.get('children',[])}
    def bv(s,i):
        v=s.J['bufferViews'][i]; o=v.get('byteOffset',0); return s.bin[o:o+v['byteLength']]
    def acc(s,i):
        a=s.J['accessors'][i]; n=NC[a['type']]; dt=np.dtype(CT[a['componentType']])
        v=s.J['bufferViews'][a['bufferView']]; st=v.get('byteStride',0) or dt.itemsize*n
        off=v.get('byteOffset',0)+a.get('byteOffset',0)
        raw=np.frombuffer(s.bin,np.uint8,count=st*(a['count']-1)+dt.itemsize*n,offset=off)
        arr=np.lib.stride_tricks.as_strided(raw,shape=(a['count'],dt.itemsize*n),strides=(st,1)).copy().view(dt).reshape(a['count'],n)
        if a.get('normalized'): arr=arr.astype(np.float32)/np.iinfo(dt).max
        return arr
    def local(s,i):
        n=s.J['nodes'][i]
        if 'matrix' in n: return np.array(n['matrix'],float).reshape(4,4).T
        T=np.eye(4); t=n.get('translation',[0,0,0]); q=n.get('rotation',[0,0,0,1]); sc=n.get('scale',[1,1,1])
        x,y,z,w=q; R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
        T[:3,:3]=R*np.array(sc); T[:3,3]=t; return T
    def world(s,i):
        M=s.local(i)
        while i in s.par: i=s.par[i]; M=s.local(i)@M
        return M
