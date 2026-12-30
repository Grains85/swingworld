import os,unreal as u
exec(open(os.path.join(os.path.dirname(__file__),'foundation.py')).read())
s=os.path.join(os.environ['RIDGE_LAB_DIR'],'s01')+os.sep
edit=u.MaterialEditingLibrary
w=u.EditorLoadingAndSavingUtils.new_blank_map(False)
def make(n,t,f):
 return assets.load_asset(folder+'/'+n) if assets.does_asset_exist(folder+'/'+n) else tools.create_asset(n,folder,t,f())
mi=make('MI_Slope',u.MaterialInstanceConstant,u.MaterialInstanceConstantFactoryNew)
edit.set_material_instance_parent(mi,assets.load_asset('/Game/Megascans/Hostsjon_R2/M_Woodland02'))
for k in 'AB':
 assert edit.set_material_instance_texture_parameter_value(mi,'Surface'+k,assets.load_asset(folder+'/T_Mask'+k))
for k,v in dict(BankMinX=-139.39877592,BankMinZ=-685.5,BankInvWidth=1/293.13392316,BankInvDepth=1/729.5,Heading=.216219806,Fringe=.1513).items():
 u.log('[NIGHT] '+k+' '+str(edit.set_material_instance_scalar_parameter_value(mi,k,v)))
edit.update_material_instance(mi)
assets.save_loaded_asset(mi)
water=make('M_Water',u.Material,u.MaterialFactoryNew)
edit.delete_all_material_expressions(water)
def node(m, cls, x=-600, y=0, **settings):
    n = edit.create_material_expression(m, cls, x, y)
    for key, value in settings.items():
        n.set_editor_property(key, value)
    return n


def code(m, text, inputs, out, y=0):
    """A node of shader code. inputs: name -> (node, output name)."""
    kinds = {1: "CMOT_FLOAT1", 2: "CMOT_FLOAT2", 3: "CMOT_FLOAT3", 4: "CMOT_FLOAT4"}
    c = node(m, unreal.MaterialExpressionCustom, -250, y)
    pins = []
    for name in inputs:
        pin = unreal.CustomInput()
        pin.set_editor_property("input_name", name)
        pins.append(pin)
    c.set_editor_property("inputs", pins)
    c.set_editor_property("output_type", getattr(unreal.CustomMaterialOutputType, kinds[out]))
    c.set_editor_property("code", text)
    for name, (source, output) in inputs.items():
        if not edit.connect_material_expressions(source, output, c, name):
            raise RuntimeError("could not connect " + name)
    return c


def plug(source, prop, output=""):
    if not edit.connect_material_property(source, output, prop):
        raise RuntimeError("could not connect a material property")


def number(m, value, prop, y):
    plug(node(m, unreal.MaterialExpressionConstant, -250, y, r=value), prop)


P=u.MaterialProperty
plug(node(water,u.MaterialExpressionConstant3Vector,constant=u.LinearColor(.007,.016,.018,1)),P.MP_BASE_COLOR)
number(water,.115,P.MP_ROUGHNESS,180)
number(water,.46,P.MP_SPECULAR,250)
plug(code(water,'float2 p=Pos.xy; return normalize(float3(.018*sin(p.x*.081+sin(p.y*.03))+.011*sin(dot(p,float2(.193,.054))),.009*sin(p.y*.101+p.x*.03),1));',{'Pos':(node(water,u.MaterialExpressionWorldPosition),'')},3,350),P.MP_NORMAL)
edit.recompile_material(water)
assets.save_loaded_asset(water)
actors=u.get_editor_subsystem(u.EditorActorSubsystem)
cache={}
def put(path,pos,yaw=0,scale=1,mat=None):
 if path not in cache:
  cache[path]=assets.load_asset(path)
  assert cache[path],path
 if '/Rocks/' in path:scale=scale*50/max(cache[path].get_bounds().box_extent.x,cache[path].get_bounds().box_extent.y)
 a=actors.spawn_actor_from_class(u.StaticMeshActor,u.Vector(*pos),u.Rotator(yaw=yaw))
 c=a.static_mesh_component
 c.set_static_mesh(cache[path])
 c.set_cast_shadow(True)
 a.set_actor_scale3d(u.Vector(*(scale if isinstance(scale,list) else [scale]*3)))
 if mat:c.set_material(0,mat)
for name,pos,count in json.load(open(s+'tiles.json')):put(folder+'/'+name,pos,mat=mi)
put('/Engine/BasicShapes/Plane',[15100,3200,-80],scale=[112,174,1],mat=water)
put('/Engine/BasicShapes/Sphere',[9818.54,2278.833,588.807],scale=.0427)
for i,row in enumerate(json.load(open(s+'plant.json'))):
 put(*row)
 if not i%250:u.log('[NIGHT] planted '+str(i))
u.log('[NIGHT] save '+str(u.EditorLoadingAndSavingUtils.save_map(w,folder+'/Tee02')))
