from grid import *
import struct,os,math
from math import sin,cos
root=Path(os.environ['RIDGE_LAB_DIR'])/'s01'
root.mkdir(exist_ok=True)
def ease(a,b,x):
 t=np.clip((x-a)/(b-a),0,1)
 return t*t*(3-2*t)
def ground(x,z):
 q=-z
 h=base(x,z)
 def l(cx,cy,w,v):return np.exp(-((x-cx)/w)**2-((q-cy)/v)**2)
 # Short tee table. Sweep two bays towards the tee wings and leave
 # an off-centre tongue in the near shallows.
 h+=ease(101.,108.,q)*(-1.9*l(22,114,15,10)-.75*l(34,113,8,7)+1.4*l(11,132,5,8))
 h+=1.17*l(21,174,7,9)+2.35*l(56,175,8,12)-1.32*l(39,180,4.2,12)
 h+=.72*l(-1,150,6,9)+1.05*l(77,155,8,12)
 h+=.24*(np.sin(.64*x+.21*q)+.48*np.sin(1.47*x-.25*q)+.24*np.cos(2.4*x+1.65*q))*np.exp(-((h+.8)/1.9)**2)
 # Interrupted ridge and shoulder above the pond. Preserve landing corridor.
 h+=4.5*l(-4,208,15,19)-2.4*l(22,223,13,35)+5.1*l(75,220,18,16)
 h+=3.4*l(59,260,14,24)-4.5*l(28,281,26,32)+2.35*l(9,256,14,20)
 h+=.67*l(48,198,22,17)*np.sin(.22*x-.15*q)
 h+=1.6*l(-5,135,13,11)+2.2*l(67,116,17,26)
 return h
def terrain(x0,x1,q0,q1):
 # One continuous top surface. No internal skirt vertices to corrupt normals.
 xx=np.r_[np.arange(x0,-20,1.),np.arange(-20,12,.4),np.arange(12,40,.2),np.arange(40,100,.4),np.arange(100,x1+1)]
 qq=np.r_[np.arange(q0,134,.2),np.arange(134,164,.75),np.arange(164,200,.25),np.arange(200,265,.5),np.arange(265,q1+1)]
 nx,nq=len(xx),len(qq)
 x,q=np.meshgrid(xx,qq)
 h=ground(x,-q)
 centre=np.array([(q1+q0)/2,(x1+x0)/2,0])
 v=np.stack([q-centre[0],centre[1]-x,h],-1).reshape(-1,3)
 ids=np.arange(nx*nq).reshape(nq,nx);a0=ids[:-1,:-1].ravel()
 tris=np.vstack([np.column_stack([a0,a0+1,a0+nx]),np.column_stack([a0+1,a0+nx+1,a0+nx])])
 ring=np.r_[ids[0,:-1],ids[:-1,-1],ids[-1,:0:-1],ids[:0:-1,0]]
 btm=v[ring].copy();btm[:,2]=h.min()-4
 ix=np.arange(len(ring))+len(v);end=len(v)+len(ring)
 u=np.roll(ring,-1);t=np.roll(ix,-1)
 tris=np.vstack([tris,np.column_stack([ring,ix,u]),np.column_stack([ix,t,u]),np.column_stack([ix,np.full(len(t),end),t])])
 v=np.vstack([v,btm,[0.,0.,h.min()-4]])
 name='SM_Rolling02'
 with (root/(name+'.obj')).open('w') as f:
  np.savetxt(f,v*100,fmt='v %.4f %.4f %.4f')
  np.savetxt(f,np.clip(v[:,:2]/350+.5,.01,.99),fmt='vt %.6f %.6f')
  f.write('s 1\n')
  for a1,b1,c1 in tris+1:f.write(f'f {a1}/{a1} {b1}/{b1} {c1}/{c1}\n')
 return [name,(centre*100).tolist(),len(tris)]
def maps():
 A=a.copy();B=b.copy()
 v,u=np.meshgrid((np.arange(1024)+.5)/1024,(np.arange(1024)+.5)/1024,indexing='ij')
 x=r['minX']+u*r['width'];q=-r['minZ']-v*r['depth']
 y=ground(x,-q)
 fw=abs(x-(32+8*np.sin((q-190)*.037)))-(19+5*np.cos((q-178)*.074)+3*np.sin(q*.157))
 fw=np.maximum(fw,185+2*np.sin(x*.31)-q)
 A[:,:,0]=np.clip(128+fw*10,0,255)
 A[:,:,3]=np.clip(128+(np.maximum(abs(x-22.8-.17*(q-98))-5.5,abs(q-98.2)-3.65))*10,0,255)
 B[:,:,1]=np.clip((1+(y+.8)*.21)*100,0,255)
 B[:,:,0]=np.clip((ease(2,17,fw)*.63+.06)*170,0,255)
 for n,t in [('A',A),('B',B)]:
  with (root/('T_Mask'+n+'.tga')).open('wb') as f:
   f.write(struct.pack('<BBBHHBHHHHBB',0,0,2,0,0,0,0,0,1024,1024,32,40))
   f.write(t[:,:,[2,1,0,3]].tobytes())
if __name__=='__main__':
 assert os.statvfs(root).f_bavail*os.statvfs(root).f_frsize>=20*1024**3
 tiles=[terrain(-135,155,90,360)]
 maps()
 print('tiles/triangles',len(tiles),sum(t[2] for t in tiles))
 (root/'tiles.json').write_text(json.dumps(tiles))
