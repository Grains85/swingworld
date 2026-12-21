"""Generate Sol on Quaternius' existing skinned horse, retaining all original clips."""
import json,struct
from pathlib import Path
import numpy as np
root=Path(__file__).resolve().parents[2]
b=(root/'public/models/horse.glb').read_bytes()
sz=struct.unpack_from('<I',b,12)[0]
j=json.loads(b[20:20+sz])
buf=bytearray(b[28+sz:])
prims=j['meshes'][0]['primitives']
def read(idx):
 a=j['accessors'][idx]; v=j['bufferViews'][a['bufferView']]
 return np.frombuffer(buf,dtype={5123:'<u2',5121:'u1',5126:'<f4',5125:'<u4'}[a['componentType']],offset=v.get('byteOffset',0)+a.get('byteOffset',0),count=a['count']*{'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]).reshape(a['count'],-1).copy()
def world(p):
 return read(p['attributes']['POSITION'])[:,[0,2,1]]*[100,100,-100]
def write(x,kind,dtype='f',bounds=False):
 x=np.ascontiguousarray(x,dtype=dtype)
 buf.extend(bytes(-len(buf)%4))
 v=len(j['bufferViews'])
 j['bufferViews'].append(dict(buffer=0,byteOffset=len(buf),byteLength=x.nbytes))
 buf.extend(x.tobytes())
 a=dict(bufferView=v,componentType={'f':5126,'H':5123,'I':5125}[dtype],count=len(x),type=kind)
 if bounds:a.update(min=x.min(0).tolist(),max=x.max(0).tolist())
 j['accessors'].append(a)
 return len(j['accessors'])-1
def unit(x):
 return x/np.maximum(np.linalg.norm(x,axis=-1,keepdims=True),1e-10)
def rgb(code):
 return (np.array(list(bytes.fromhex(code)))/255.)**2.2
out=[]
j['materials']=[]
def emit(name,p,f,w,c,rough=.72,normals=None):
 p=np.array(p);f=np.array(f,dtype=int);w=np.array(w);c=np.array(c)
 a,b,d=p[f].transpose(1,0,2)
 n=np.zeros_like(p,dtype=float)
 normal=np.cross(b-a,d-a)
 for idx in f.T:np.add.at(n,idx,normal)
 n=unit(n) if normals is None else normals
 ids=np.argsort(-w,axis=1)[:,:4]
 val=np.take_along_axis(w,ids,axis=1)
 val/=val.sum(axis=1,keepdims=True)
 attrs=dict(POSITION=write(p[:,[0,2,1]]*[.01,-.01,.01],'VEC3',bounds=True),
            NORMAL=write(n[:,[0,2,1]]*[1,-1,1],'VEC3'),COLOR_0=write(c.clip(0,1),'VEC3'),
            JOINTS_0=write(ids,'VEC4','H'),WEIGHTS_0=write(val,'VEC4'))
 out.append(dict(material=len(out),indices=write(f.flatten(),'SCALAR','I'),attributes=attrs))
 j['materials'].append(dict(name=name,pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=rough)))
# Weld the split flat-shaded source, retaining joint weights.
verts=[];faces=[]
for i in [0,2,3,4,5,6,7]:
 p=prims[i];a=p['attributes'];x=world(p)
 weights=np.zeros((len(x),50))
 np.add.at(weights,(np.arange(len(x))[:,None],read(a['JOINTS_0'])),read(a['WEIGHTS_0']))
 faces.extend(read(p['indices']).reshape(-1,3)+len(verts))
 verts.extend(np.c_[x,weights])
v=np.array(verts)
_,keep,ix=np.unique(v[:,:3].round(5),axis=0,return_index=True,return_inverse=True)
v=v[keep];f=ix.flatten()[np.array(faces)]
# Two rounds of subdivision with relaxed edge points.
for _ in range(2):
 edges=np.stack([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]])
 pairs,idx=np.unique(np.sort(edges.reshape(-1,2),axis=1),axis=0,return_inverse=True)
 ab,bc,ca=idx.reshape(3,-1)+len(v)
 a,b,c=f.T
 f=np.vstack([np.c_[a,ab,ca],np.c_[b,bc,ab],np.c_[c,ca,bc],np.c_[ab,bc,ca]])
 v=np.vstack([v,v[pairs].mean(axis=1)])
 avg=np.zeros_like(v)
 np.add.at(avg,f.flatten(),v[np.roll(f,-1,axis=1).flatten()])
 v=.54*v+.46*avg/np.maximum(1,np.bincount(f.flatten(),minlength=len(v)))[:,None]
x,y,z=v[:,:3].T
def ramp(a):return np.clip(a,0,1)
# Keep the entire skeleton and IK targets in one frame, including the ground contact.
j['nodes'][0]['scale']=[1.06,.855,.94]
leg=ramp((2.25-y)*2)
# Thicken the cannon and feathering around the actual fore/hind limb axes.
center=np.where(z>0,np.interp(y,[0,.55,1.5],[1.48,1.28,1.35]),
                np.interp(y,[0,.6,1.2,1.7],[-1.7,-1.79,-1.72,-1.37]))
fluff=np.exp(-((y-.47)/.32)**2)
z+=ramp((1.82-y)*2)*(z-center)*(.46+.42*fluff)
head=ramp((z-2.14)*2.8)*ramp((y-3.1)*3)
x+=leg*(x-np.sign(x)*.405)*(.94+.7*fluff)
x*=1+.37*(1-leg)+head*.29
y+=head*(y-4.1)*.12
barrel=ramp((1.65-abs(z))*1.6)
y-=.45*np.exp(-((y-2.04)/.58)**2)*barrel
y+=.12*np.exp(-((y-3.5)/.4)**2)*barrel
y+=.16*head*ramp((y-4.25)*3)
z+=head*.045
# Chestnut coat, blaze, four stockings, dark horn.
colors=rgb('c96932')*(.76+.25*ramp((y-1.6)/1.6)+.05*np.sin(z*5))[:,None]
def tint(mask,color):
 global colors
 colors=colors+(rgb(color)-colors)*mask[:,None]
tint(ramp((.82-y+.05*np.sin(z*12))*15),'fff0d3')
tint(ramp((.23-y)*34),'433638')
tint(ramp((.09+.055*np.cos((y-4.32)*7)-abs(x))*32)*ramp((z-2.77)*8),'fff4db')
tint(ramp((3.83-y)*6)*ramp((z-3.02)*6),'dc9076')
emit('Sol_Copper',v[:,:3],f,v[:,3:],colors)
# Short swept tufts inherit barycentrically interpolated skin weights.
# Use the coat normals so the tips catch light without black facets.
def fleece():
 rng=np.random.default_rng(80)
 pts=v[:,:3]
 a,b,c=pts[f].transpose(1,0,2)
 normal=np.cross(b-a,c-a)
 N=np.zeros_like(pts)
 for i in f.T:np.add.at(N,i,normal)
 N=unit(N)
 area=np.linalg.norm(normal,axis=1)
 tri=f[rng.choice(len(f),16000,p=area/area.sum())]
 bary=rng.dirichlet([1,1,1],len(tri))
 def interp(values):return np.einsum('ij,ijk->ik',bary,values[tri])
 base=interp(pts)
 n=unit(interp(N))
 xx,yy,zz=base.T
 length=rng.uniform(.074,.167,len(tri))*np.where(zz>2.42,.24,1.)
 length*=np.where(yy<.85,1.27,1.)
 keep=(yy>.29)&((zz<2.64)|(yy>4.33))
 down=np.stack([xx*.18,-np.ones_like(yy),-.38*ramp(yy-1)],axis=1)
 tangent=unit(down-n*(down*n).sum(axis=1,keepdims=True))
 side=unit(np.cross(n,tangent))
 tangent+=side*rng.normal(0,.18,(len(tri),1))
 L=length[:,None]
 start=base-n*L*.064
 tip=base+L*(tangent+n*.29)
 edge=side*L*.136
 pos=np.stack([start-edge,start+edge,tip],axis=1)[keep]
 weights=np.repeat(interp(v[:,3:])[keep],3,axis=0)
 tint=interp(colors)*rng.uniform(.82,1.17,(len(tri),1))
 col=tint[keep,None,:]*np.array([.92,.94,1.23])[None,:,None]
 emit('Sol_Fleece',pos.reshape(-1,3),np.arange(len(pos)*3).reshape(-1,3)[:,::-1],weights,col.reshape(-1,3),.88,np.repeat(n[keep],3,axis=0))
fleece()
bones=np.eye(50)
def reset():
 global P,F,W,C
 P=[];F=[];W=[];C=[]
reset()
def surface(rings,weights,col):
 base=len(P);m=len(rings[0])
 for i,row in enumerate(rings):
  for k,pt in enumerate(row):
   u=base+i*m+k;t=base+i*m+(k+1)%m
   if i:F.extend([(u-m,t-m,u),(t-m,t,u)])
   P.append(pt);W.append(weights[i]);C.append(col[i,k])
def oval(center,radii,color,yaw=0,bone=8,n=18):
 a=np.linspace(-np.pi/2,np.pi/2,13)[:,None];b=np.arange(n)*2*np.pi/n
 pts=np.stack([np.cos(a)*np.sin(b),np.sin(a)+b*0,np.cos(a)*np.cos(b)],axis=2)*radii
 co,si=np.cos(yaw),np.sin(yaw)
 pts=pts@np.array([[co,0,-si],[0,1,0],[si,0,co]])+center
 surface(pts,[bones[bone]]*len(a),np.ones_like(pts)*rgb(color))
oval([0,3.43,3.33],[.302,.18,.224],'a96454')
oval([0,3.52,3.38],[.326,.202,.234],'f7b19a')
for s in [-1,1]:
 oval([s*.19,3.566,3.539],[.074,.089,.034],'6c382d',s*.49)
 oval([s*.19,3.574,3.55],[.052,.065,.028],'351d20',s*.49)
emit('Sol_Velvet',P,F,W,C)
reset()
for s in [-1,1]:
 center=np.array([s*.333,4.104,3.015]);axis=np.array([s*.575,0,.818])
 # A single curved iris surface, with a warm lower crescent and dark upper lid.
 a=np.linspace(-np.pi/2,np.pi/2,33)[:,None];b=np.arange(48)*np.pi/24
 xx=np.cos(a)*np.sin(b);yy=np.sin(a)+0*b;zz=np.cos(a)*np.cos(b)
 tangent=np.array([axis[2],0,-axis[0]])
 pos=center+xx[:,:,None]*tangent*.158+yy[:,:,None]*[0,.184,0]+zz[:,:,None]*axis*.107
 d=np.hypot(xx+s*.09,yy-.04)
 col=rgb('341815')+ramp((.88-d)*15)[:,:,None]*(rgb('ae5a24')-rgb('341815'))*(.56-.52*yy[:,:,None])
 col+=(rgb('120d14')-col)*ramp((.66-d)*20)[:,:,None]
 col+=(rgb('fffbe4')-col)*ramp((.197-np.hypot(xx+.32,yy-.41))*20)[:,:,None]
 col+=(rgb('fff6de')-col)*ramp((.093-np.hypot(xx-.39,yy+.31))*22)[:,:,None]
 surface(pos,[bones[8]]*len(a),col)
emit('Sol_Eyes',P,F,W,C,.15)
eye_index=len(out)-1
eye=np.array(P)
closed=eye.copy()
closed[:,1]=4.10+.044*(np.abs(eye[:,0])-.333)**2+.035*(eye[:,1]-4.1)
closed[:,2]-=.025
reset()
# Tapered layered locks with a continuous tangent frame and braided highlights.
rng=np.random.default_rng(42)
def lock(points,width,joints,shade):
 ctrl=np.array(points);t=np.linspace(0,1,20)[:,None];u=1-t
 path=u**3*ctrl[0]+3*u*u*t*ctrl[1]+3*u*t*t*ctrl[2]+t**3*ctrl[3]
 if width>.05:
  phase=rng.uniform(-1,1)
  path[:,0]+=width*.52*np.sin(3.1*np.pi*t[:,0]+phase)*t[:,0]
  path[:,2]+=width*.82*np.sin(3.3*np.pi*t[:,0]+phase)*t[:,0]
 tangent=unit(np.gradient(path,axis=0))
 side=unit(np.cross(tangent,[0,0,1]))
 up=np.cross(tangent,side)
 a=np.arange(10)*np.pi/5
 rad=width*(.03+.97*np.sin(t*np.pi)**.67)*(1.25-.65*t)
 pts=path[:,None,:]+rad[:,:,None]*(side[:,None,:]*np.cos(a)[None,:,None]+up[:,None,:]*np.sin(a)[None,:,None]*.64)
 weights=[]
 for d in t[:,0]*(len(joints)-1):
  k=int(d);weights.append(bones[joints[k]]*(1-d+k)+bones[joints[min(k+1,len(joints)-1)]]*(d-k))
 colors=rgb(shade)*(.66+.38*t+.15*np.sin(a*4+2*t))[:,:,None]
 surface(pts,weights,colors)
def flax():return rng.choice(['ffd18b','ffdc9c','fff1c5','edaf63','ffdfaa'])
for s in [-1,1]:
 for i in range(17):
  q=i/16;h=4.46-.61*q;z=2.57-1.29*q
  length=rng.uniform(.77,1.46)*(1 if s==1 else .81)
  lock([[0,h-.19,z],[s*.46,h+.43,z+.15],[s*.62,h-.66*length,z-.32],[s*rng.uniform(.48,.75),h-length,z+.08]],rng.uniform(.14,.21),[8 if q<.24 else 7,7 if q<.55 else 6],flax())
 for i in range(9):
  q=i/8
  lock([[0,4.37,2.51],[s*.13,4.96,2.97],[s*(.21+.34*q),4.48,3.22-.38*q],[s*(.16+.45*q),4.29-.51*q*q,3.175-.47*q]],.115+.028*q,[8],flax())
 for i in range(36):
  q=rng.random();z=2.57-1.29*q;h=4.46-.61*q
  lock([[0,h-.18,z],[s*.52,h+.55,z+.19],[s*.69,h-.48,z-.27],[s*rng.uniform(.49,.73),h-rng.uniform(.45,1.14),z+.12]],rng.uniform(.014,.055),[8 if q<.24 else 7,7 if q<.55 else 6],flax())
 for i in range(14):
  q=rng.random()
  lock([[0,4.46,2.59],[s*.14,5.04,3.03],[s*(.33+.36*q),4.43,3.24-.35*q],[s*(.29+.44*q),4.31-.53*q,3.15-.49*q]],rng.uniform(.014,.039),[8],flax())
for i in range(34):
 angle=i*2.4;x=np.cos(angle)*rng.uniform(.2,.48);z=np.sin(angle)*.34
 lock([[0,3.32,-1.53],[x,3.67,-2.62+z],[x*1.35,1.67,-1.91+z],[x*1.04,rng.uniform(.28,.99),-2.47+z] ],rng.uniform(.11,.23),[31,32,33,34,35,36,37],flax())
lock([[-.17,4.41,2.7],[-.04,4.77,3.16],[.09,4.45,3.22],[-.05,4.24,3.18]],.105,[8],"ffe8b9")
lock([[-.22,3.414,3.53],[-.13,3.35,3.62],[.13,3.35,3.62],[.22,3.414,3.53]],.013,[8],"502827")
emit('Sol_Flax',P,F,W,C,.52)
# The game drives the eyelids separately from all original action tracks.
for i,primitive in enumerate(out):
 if i==eye_index:
  idx=write((closed-eye)[:,[0,2,1]]*[.01,-.01,.01],'VEC3',bounds=True)
 else:
  idx=len(j['accessors'])
  count=j['accessors'][primitive['attributes']['POSITION']]['count']
  j['accessors'].append(dict(type='VEC3',count=count,componentType=5126,min=[0]*3,max=[0]*3))
 primitive['targets']=[dict(POSITION=idx)]
j['meshes'][0].update(primitives=out,weights=[0],extras=dict(targetNames=['Blink']))
buf.extend(bytes(-len(buf)%4))
j['buffers'][0]['byteLength']=len(buf)
meta=json.dumps(j,separators=(',',':')).encode()
meta+=b' '*(-len(meta)%4)
(root/'public/models/sol.glb').write_bytes(struct.pack('<4sIII4s',b'glTF',2,len(meta)+len(buf)+28,len(meta),b'JSON')+meta+struct.pack('<I4s',len(buf),b'BIN\0')+buf)
