import os
exec(open(os.path.join(os.path.dirname(__file__),'foundation.py')).read())
s=os.path.join(os.environ['RIDGE_LAB_DIR'],'s01')+os.sep
import shutil
if shutil.disk_usage(s).free < 20*1024**3: raise RuntimeError('Insufficient free space')
for name,pos,count in json.load(open(s+'tiles.json')):
 m=fetch(name,s+name+'.obj',True)
 unreal.log('[NIGHT] '+name+' '+str(m.get_bounding_box()))
for name in ['T_MaskA','T_MaskB']:
 t=fetch(name,s+name+'.tga')
 t.set_editor_property('srgb',False)
 t.set_editor_property('compression_settings',unreal.TextureCompressionSettings.TC_VECTOR_DISPLACEMENTMAP)
 t.set_editor_property('mip_gen_settings',unreal.TextureMipGenSettings.TMGS_NO_MIPMAPS)
 assets.save_loaded_asset(t)
