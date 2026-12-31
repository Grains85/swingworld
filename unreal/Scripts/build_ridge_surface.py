"""Generate Studio03 from Studio02, keeping derivatives outside divergent branches."""
import unreal as u

assets = u.EditorAssetLibrary
edit = u.MaterialEditingLibrary
source = '/Game/RidgeNight/M_Studio02'
target = '/Game/RidgeNight/M_Studio03'
if not assets.does_asset_exist(source) or assets.does_asset_exist(target):
    raise RuntimeError('Expected Studio02 and unused Studio03')
material = assets.duplicate_asset(source, target)
node = edit.get_material_property_input_node(material, u.MaterialProperty.MP_BASE_COLOR)
code = node.get_editor_property('code')
start = code.index('float3 bankRock=')
end = code.index('float offLine=', start)
layers = code[start:end]
if layers.count('Texture2DSample(') != 7:
    raise RuntimeError('Local graph uses different layer layout')
code = code[:start] + code[end:]
at = code.index('colour=lerp(colour,grassEarth')
rock = 'float rockShelf=smoothstep(.26,.43,1.-Up.z)*smoothstep(1.02,1.3,bunker);'
assert rock in code
code = code.replace(rock, '')
code = code[:at] + rock + """
float2 DxLayer = ddx(uvB);
float2 DyLayer = ddy(uvB);
#define RIDGE_LAYER(V,T,S,W) float3 V=0.; [branch] if ((W)>0.) { V=Texture2DSampleGrad(T,FairwaySampler,uvB/S,DxLayer/S,DyLayer/S).rgb; }
RIDGE_LAYER(bankRock,LayerCliff,10.,rockShelf*offLine)
RIDGE_LAYER(sandScan,LayerDune,2.,sandMask)
RIDGE_LAYER(wetSoil,LayerMud,2.,max(ledge,wetEdge*offLine))
RIDGE_LAYER(grassEarth,LayerGrassSoil,2.,offLine*soilMix)
RIDGE_LAYER(pathGrit,LayerGravel,2.,gravel)
RIDGE_LAYER(leafMould,LayerFloor,1.,offLine*wWood)
RIDGE_LAYER(trefoil,LayerClover,1.5,offLine*shadePatch*(1.-wetEdge))
#undef RIDGE_LAYER
""" + code[at:]
code = code.replace('1.-.20*meadowStudio', '1.-.14*meadowStudio*smoothstep(1.,1.35,bunker)')
code = code.replace('ledge*.75', 'ledge*.48')
node.set_editor_property('code', code)
edit.recompile_material(material)
if not assets.save_loaded_asset(material, False):
    raise RuntimeError('Could not save Studio03')
u.log('[Studio] selective layers ready')
