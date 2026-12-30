import os,json,unreal
folder="/Game/RidgeNight"
root=os.path.dirname(os.path.abspath(__file__))
tools=unreal.AssetToolsHelpers.get_asset_tools()
assets=unreal.EditorAssetLibrary
if not assets.does_directory_exist(folder):assets.make_directory(folder)
def fetch(name,file,mesh=False):
 path=folder+'/'+name
 if assets.does_asset_exist(path):return assets.load_asset(path)
 t=unreal.AssetImportTask()
 t.filename=file
 t.destination_name=name
 t.destination_path=folder
 t.automated=True
 t.replace_existing=False
 t.save=True
 if mesh:
  o=unreal.FbxImportUI()
  o.import_mesh=True
  o.import_materials=False
  o.import_textures=False
  o.static_mesh_import_data.combine_meshes=True
  o.static_mesh_import_data.auto_generate_collision=False
  o.static_mesh_import_data.normal_import_method=unreal.FBXNormalImportMethod.FBXNIM_COMPUTE_NORMALS
  t.options=o
 tools.import_asset_tasks([t])
 if not assets.does_asset_exist(path):
  raise RuntimeError(str((name,t.imported_object_paths)))
 return assets.load_asset(path)
