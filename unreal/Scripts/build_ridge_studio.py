"""Generate a local-only terrain material from the owner's R2 scan graph."""
import unreal as u

assets = u.EditorAssetLibrary
edit = u.MaterialEditingLibrary
source = "/Game/Megascans/Hostsjon_R2/M_Woodland02"
target = "/Game/RidgeNight/M_Studio02"
if not assets.does_asset_exist(source):
    raise RuntimeError("The local Woodland02 scan graph is required")
if assets.does_asset_exist(target):
    raise RuntimeError("Target exists, refusing to replace local work")
material = assets.duplicate_asset(source, target)
node = edit.get_material_property_input_node(material, u.MaterialProperty.MP_BASE_COLOR)
code = node.get_editor_property("code")
anchor = "return lerp(colour,sand,sandMask);"
if code.count(anchor) != 1 or "float3 shortScan" not in code:
    raise RuntimeError("Unexpected local woodland shader revision")
code = code.replace(anchor, """
// Mowing follows broad curves on the upslope. Filter the bands at grazing angles.
float laneStudio = xz.x + 0.17*xz.y + 6.4*sin(.046*xz.y+.8) + .8*sin(.097*xz.y);
float stripeStudio = sin(.71*laneStudio);
float fadeStudio = (1.-smoothstep(.65,3.8,fwidth(laneStudio))) * (1.-smoothstep(.03,.16,1.-Up.z));
float passStudio = (smoothstep(-.36,.36,stripeStudio)*2.-1.) * fadeStudio;
float playableStudio = wFair*(1.-max(wGreen,max(wTee,wFringe)));
float meadowStudio = (1.-max(max(wPath,wetEdge),max(gravel,wWood))) * offLine;
colour *= lerp(float3(1.,1.,1.),float3(1.13,1.14,.94)*(1.+.070*passStudio*along),playableStudio);
colour *= 1.-.20*meadowStudio;
float tuftStudio = clamp(shortScan.g*3.-.34,-.6,.6);
float2 cellStudio = xz*float2(112.,154.);
float mixStudio = frac(52.982*frac(dot(floor(cellStudio),float2(.06711,.005837))));
float bladeStudio = (mixStudio-.5)*(1.-smoothstep(.42,1.55,length(fwidth(cellStudio))));
colour *= 1.+wTee*(.37*tuftStudio+.38*grain+.36*bladeStudio-.085);
return lerp(colour,sand,sandMask);
""")
node.set_editor_property("code", code)
edit.recompile_material(material)
assets.save_loaded_asset(material)
u.log("[Studio] local surface ready")
