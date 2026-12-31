"""Generate once on the user's machine. No source material is edited."""
import unreal as u

assets = u.EditorAssetLibrary
edit = u.MaterialEditingLibrary
src = '/Game/RidgeNight/M_Studio03'
dst = '/Game/SW/M_SeasonalTurf01'
if not assets.does_asset_exist(src):
    raise RuntimeError('Build the local Studio03 scans first. M_Ground remains available.')
if assets.does_asset_exist(dst):
    raise RuntimeError('Refusing to overwrite an existing turf material')
material = assets.duplicate_asset(src, dst)
node = edit.get_material_property_input_node(material, u.MaterialProperty.MP_BASE_COLOR)
code = node.get_editor_property('code')
anchor = 'return lerp(colour,sand,sandMask);'
if code.count(anchor) != 1:
    raise RuntimeError('Unexpected local Studio03 shader')
pins = list(node.get_editor_property('inputs'))
for key in ('RoughTone', 'SandTone'):
    pin = u.CustomInput()
    pin.set_editor_property('input_name', key)
    pins.append(pin)
node.set_editor_property('inputs', pins)
for i, key in enumerate(('RoughTone', 'SandTone')):
    param = edit.create_material_expression(material, u.MaterialExpressionVectorParameter, -1100, 900+160*i)
    param.set_editor_property('parameter_name', key)
    param.set_editor_property('default_value', u.LinearColor(1,1,1,1))
    if not edit.connect_material_expressions(param, '', node, key):
        raise RuntimeError('Missing input ' + key)
# Keep playable turf bright. Drying follows the existing patch map, preserving paths and water.
node.set_editor_property('code', code.replace(anchor, """
float fringeDry = saturate(.35 + .45*drift + .20*grain);
float marginSeason = saturate(offLine * (1.-wetEdge) * (.54+.46*fringeDry));
colour *= lerp(float3(1.,1.,1.), RoughTone.rgb, marginSeason);
sand *= SandTone.rgb;
""" + anchor))
edit.recompile_material(material)
if not assets.save_loaded_asset(material, False):
    raise RuntimeError('Could not save seasonal turf')
u.log('[Seasonal] local turf ready')
