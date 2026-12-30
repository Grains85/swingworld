from shape import *
rng=np.random.default_rng(413)
out=[]
def plant(n,x,q,h,s):
 out.append([n,[q*100,x*100,h*100],float(rng.uniform(0,360)),float(s)])
trees='/Game/NorwayMaple/Geometry/SimpleWind/SM_NorwayMaple_'
for x0,q0,w,d,num in [(6,122,4,6,6),(-6,132,5,11,8),(-22,157,8,13,16),(-18,186,15,12,16),(2,199,7,9,10),(-13,226,11,19,24),(12,255,8,14,12),(69,195,5,7,7),(79,210,9,19,19),(96,182,7,11,12),(106,161,9,13,13),(72,259,10,14,16),(38,313,53,19,55),(114,225,17,30,27),(-53,233,17,22,32)]:
 for j in range(num*5):
  x,q=rng.normal((x0,q0),(w,d))
  if q<107 or x>152 or abs(x-23-.2*(q-92))<12 and q<275 or abs(x-23-.2*(q-92))>1.17*(q-91)+10:continue
  y=ground(x,-q)
  if y<-.48:continue
  if j<num:
   typ='Forest_%02d'%rng.integers(1,9) if j else 'Field_02'
   plant(trees+typ,x,q,y-.18,rng.uniform(.78,1.08))
  else:plant(trees+('Sapling_%02d'%rng.integers(1,4) if j%3 else 'Seedling_01'),x,q,y-.07,rng.uniform(.68,1.26))
x,q=rng.uniform([-30,104],[115,196],(58000,2)).T
h=ground(x,-q)
for i in np.where((h>-.86)&(h<-.14)&(np.sin(x*.77)+np.cos(q*.55)>.1)&(abs(x-23-.2*(q-92))<1.09*(q-91)))[0][:650]:
 plant('/Game/Megascans/Hostsjon_R1/SM_Swamp'+rng.choice(list('ABCD')),x[i],q[i],h[i]-.04,rng.uniform(.91,1.06))
for j in range(330):
 x=rng.choice([15.7,30.7])+rng.normal(0,1.15);q=rng.uniform(98,108)
 if abs(x-22.8-.17*(q-98))>5.9:
  plant('/Game/Megascans/Hostsjon_R1/SM_Wild'+rng.choice(list('ABCD')),x,q,ground(x,-q)-.025,1.)
print(len(out))
(root/'plant.json').write_text(json.dumps(out))
# Rim clusters and secondary growth on the exposed banks.
for x0,q0,w,d in [(11,128,3,3),(3,183,6,4),(24,179,4,2),(59,181,4,2),(76,185,3,4),(92,168,4,3),(16,202,5,4),(65,202,6,5),(49,269,8,7),(27,277,9,7)]:
 for j in range(72):
  x,q=rng.normal((x0,q0),(w,d))
  y=ground(x,-q)
  if y<-.92:continue
  if j<17 and q<196:
   n=rng.choice(['01','03','05'])
   plant('/Game/LandscapePackOne/Environments/Rocks/Rocks/'+n+'/SM_Rock_'+n+'_FBX',x,q,y-.18,rng.uniform(.55,2.5))
  elif y>-.37:
   typ='Forest_06' if q>250 and j%4==0 else 'Sapling_02' if j%5==1 else 'Seedling_01'
   plant(trees+typ,x,q,y-.09,rng.uniform(.69,1.22))
for i in range(96):
 x0=rng.uniform(-12,96)
 qs=np.linspace(164,192,121)
 q0=qs[np.argmin(abs(ground(x0,-qs)+.65))]
 for j in range(22):
  x,q=rng.normal((x0,q0),(1.2,.45))
  y=ground(x,-q)
  if -.99<y<-.05:
   plant('/Game/Megascans/Hostsjon_R1/SM_Swamp'+rng.choice(list('EFGH')),x,q,y-.04,1.)
print(len(out))
(root/'plant.json').write_text(json.dumps(out))
