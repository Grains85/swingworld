from pathlib import Path
import numpy as np,json
import os
s=Path(os.environ['RIDGE_PACKET']).read_bytes();off=8+int.from_bytes(s[4:8],'little')
d=json.loads(s[8:off]);r=d['rect']
def blob(k):
 b=d['blobs'][k]
 return np.frombuffer(s,dtype='<f4' if b['type']=='f32' else np.uint8,offset=off+b['at'],count=b['count'])
field=blob('heights').reshape(731,295)
a=blob('surfaceA').reshape(1024,1024,4);b=blob('surfaceB').reshape(1024,1024,4)
def coords(x,z):
 return np.clip((x-r['minX'])/r['width'],0,.999999),np.clip((z-r['minZ'])/r['depth'],0,.999999)
def base(x,z):
 u,v=coords(x,z); u*=294;v*=730
 i=u.astype(int);j=v.astype(int);tx=u-i;tz=v-j
 return ((1-tx)*field[j,i]+tx*field[j,i+1])*(1-tz)+((1-tx)*field[j+1,i]+tx*field[j+1,i+1])*tz
if __name__=='__main__':
 x=np.arange(-40,101,10)
 for z in [-98,-114,-124,-135,-150,-165,-179,-190,-210,-230,-250,-280,-315,-345,-375,-410]:
  u,v=coords(x,z); print(z,' '.join('%2d%s'%(round(h),'_' if h<-.8 else 'f' if fw<128 else '.') for h,fw in zip(base(x,z),a[int(v*1024),(u*1024).astype(int),0])))
 print(base(22.788,-98.185))
