# Story-only calm voxel materials. Creates NEW assets; does not rewrite M_VoxelBlock, M_VoxelGrass or M_VoxelPath.
import unreal

SW = "/Game/SW"
assets = unreal.EditorAssetLibrary
tools = unreal.AssetToolsHelpers.get_asset_tools()
edit = unreal.MaterialEditingLibrary

def say(msg):
    unreal.log("[story-calm] " + str(msg))

def material(name):
    path = "%s/%s" % (SW, name)
    if assets.does_asset_exist(path):
        m = unreal.load_asset(path)
        edit.delete_all_material_expressions(m)
    else:
        m = tools.create_asset(name, SW, unreal.Material, unreal.MaterialFactoryNew())
    m.set_editor_property("tangent_space_normal", False)
    return m

def node(m, cls, x=-600, y=0, **settings):
    n = edit.create_material_expression(m, cls, x, y)
    for key, value in settings.items():
        n.set_editor_property(key, value)
    return n

def code(m, text, inputs, out, y=0):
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

def done(m):
    for usage in (
        unreal.MaterialUsage.MATUSAGE_INSTANCED_STATIC_MESHES,
        unreal.MaterialUsage.MATUSAGE_STATIC_MESH,
    ):
        try:
            edit.set_base_material_usage(m, usage)
        except Exception:
            edit.set_material_usage(m, usage)
    edit.recompile_material(m)
    assets.save_loaded_asset(m)

BLOCK = r"""
// Story calm block material. Fine local contrast reduced; block seams stay readable up close and vanish by 60 m.
float matId = (MatCh >= 0.0) ? MatCh : VcA;
float3 N = normalize(Wn);
float3 P = Wp - N * 1.3;
float px = max(length(ddx(Wp)), length(ddy(Wp)));
float camD = length(Wp - CamPos) / 100.0;

float3 an = abs(N);
float3 dom = (an.z * 1.002 >= an.x && an.z * 1.002 >= an.y) ? float3(0,0,1) : ((an.x * 1.001 >= an.y) ? float3(1,0,0) : float3(0,1,0));

// 1 m blocks up close, so the world still reads as blocks. Soft, low-contrast seams.
float3 d100 = abs(frac(Wp / 100.0 + 0.5) - 0.5) * 100.0 + dom * 100000.0;
float e100 = min(d100.x, min(d100.y, d100.z));
float bw = max(3.2, px * 1.35);
float seam = (1.0 - smoothstep(0.0, bw, e100)) * saturate(4.2 / bw);
float seamFade = 1.0 - smoothstep(28.0, 60.0, camD);

// Broad 4-8 m patches, about +-4% brightness.
float2 mp = Wp.xz * 0.0017 + Wp.y * 0.0011;
float broad = sin(mp.x * 1.15 + sin(mp.y * 0.85) * 1.4) * 0.6 + sin(mp.y * 1.35 - mp.x * 0.55) * 0.4;

// Larger masonry units: 32 cm instead of 16 cm, and only a whisper of tone change.
float3 c32 = floor(P / 32.0);
float3 q = frac(c32 * 0.1031);
q += dot(q, q.yzx + 33.33);
float h32 = frac((q.x + q.y) * q.z);
float fade32 = saturate(22.0 / max(px, 0.001));
float g32 = (h32 - 0.5) * fade32;

float3 col = Vc * Tint;
float seamStr = 0.045;

if (matId < 0.18)
{
    // Stone. Near masonry keeps a larger, calmer block pattern; distant mountain stone is calmer still.
    float farStone = smoothstep(70.0, 160.0, camD);
    float stoneKeep = lerp(0.50, 0.30, farStone);
    float warp = sin(Wp.x * 0.012 + Wp.y * 0.008) * 10.0;
    float strata = sin((Wp.z + warp) * 0.045);
    col *= lerp(float3(0.96, 0.97, 1.01), float3(1.04, 1.02, 0.97), saturate(strata * 0.5 + 0.5) * stoneKeep + (1.0 - stoneKeep) * 0.5);
    col *= 1.0 + broad * 0.040 + g32 * 0.10 * stoneKeep;
    seamStr = lerp(0.070, 0.040, farStone);
}
else if (matId < 0.42)
{
    // Grass / foliage: fine contrast down about 60%, broad patches remain.
    float meadow = sin(dot(Wp.xy, float2(0.0042, 0.0031)) + 1.3 * sin(dot(Wp.xy, float2(-0.0022, 0.0036))));
    col *= lerp(float3(0.96, 0.98, 0.97), float3(1.04, 1.03, 0.96), meadow * 0.5 + 0.5);
    col *= 1.0 + broad * 0.035 + g32 * 0.045;
    seamStr = 0.035;
}
else if (matId < 0.65)
{
    float across = (dom.z > 0.5) ? Wp.y : Wp.z;
    float plank = floor(across / 42.0);
    float ph = frac(sin(plank * 12.9898) * 43758.5453);
    float gapD = abs(frac(across / 42.0 + 0.5) - 0.5) * 42.0;
    float gap = (1.0 - smoothstep(0.0, max(1.4, px), gapD)) * saturate(3.0 / max(px, 0.001));
    col *= lerp(float3(0.94, 0.93, 0.92), float3(1.06, 1.04, 0.99), ph);
    col *= 1.0 - gap * 0.12 * seamFade;
    seamStr = 0.050;
}
else if (matId < 0.88)
{
    // Roofs: larger tiles, about 40% less internal contrast.
    float v = (an.z > 0.95) ? Wp.y : Wp.z;
    float u = (dom.x > 0.5) ? Wp.y : Wp.x;
    float row = floor(v / 44.0);
    float uu = u / 44.0 + frac(row * 0.5);
    float th = frac(sin(dot(float2(floor(uu), row), float2(12.9898, 78.233))) * 43758.5453);
    float tfade = saturate(6.0 / max(px, 0.001));
    col *= lerp(float3(0.94, 0.92, 0.92), float3(1.07, 1.04, 0.97), lerp(0.5, th, tfade));
    col *= 1.0 + broad * 0.025;
    seamStr = 0.045;
}
else
{
    float drift = sin(dot(Wp.xy, float2(0.006, 0.004)));
    col *= lerp(float3(0.98, 0.99, 1.01), float3(1.01, 1.005, 0.995), drift * 0.5 + 0.5);
    seamStr = 0.025;
}

col *= 1.0 - seam * seamStr * seamFade;
return saturate(col);
"""

NORMAL = r"""
float3 N = normalize(Wn);
return N;
"""

GRASS = r"""
// Story lawn: same emerald family as M_VoxelGrass, with fine contrast reduced about 60%.
float px = max(length(ddx(Wp)), length(ddy(Wp)));
float camD = length(Wp - CamPos) / 100.0;
float2 uv = Wp.xy * 0.01;
float macro = sin(uv.x * 0.26 + sin(uv.y * 0.20) * 1.2) * 0.55 + sin(uv.y * 0.32 - uv.x * 0.15) * 0.45;
float mid = sin(uv.x * 0.85 + uv.y * 0.62);
float3 deepEmerald  = float3(0.040, 0.300, 0.020);
float3 springGreen  = float3(0.070, 0.430, 0.028);
float3 sunlitMeadow = float3(0.095, 0.500, 0.034);
float3 baseGrass = lerp(deepEmerald, springGreen, smoothstep(0.18, 0.70, macro * 0.5 + 0.5));
baseGrass = lerp(baseGrass, sunlitMeadow, smoothstep(0.55, 0.92, macro * 0.5 + 0.5));
// Block-scale two-tone mowing: 1 m cells, about +-7%, so the lawn reads as voxels not cloth.
float2 cell = floor(Wp.xy / 100.0);
float hcell = frac(sin(dot(cell, float2(12.9898, 78.233))) * 43758.5453);
float tone = (hcell > 0.5) ? 0.07 : -0.07;
float band = (fmod(floor(Wp.y / 400.0), 2.0) < 1.0) ? 0.035 : -0.035;
float3 col = baseGrass * (1.0 + macro * 0.03 + tone + band);
float3 d100 = abs(frac(Wp / 100.0 + 0.5) - 0.5) * 100.0;
float e = min(d100.x, d100.y);
float bw = max(3.0, px * 1.3);
float seam = (1.0 - smoothstep(0.0, bw, e)) * saturate(4.0 / bw);
float seamFade = 1.0 - smoothstep(28.0, 60.0, camD);
col *= 1.0 - seam * 0.028 * seamFade;
float vcLum = dot(Vc, float3(0.299, 0.587, 0.114));
col *= lerp(0.86, 1.02, saturate(vcLum * 1.25));
return saturate(col);
"""

PATH = r"""
float px = max(length(ddx(Wp)), length(ddy(Wp)));
float camD = length(Wp - CamPos) / 100.0;
float fadePix = saturate(18.0 / max(px, 0.001));
float row = floor(Wp.x / 45.0);
float2 cobCell = floor(float2(Wp.x / 45.0, (Wp.y + frac(row * 0.5) * 45.0) / 45.0));
float hCob = frac(sin(dot(cobCell, float2(39.346, 11.135))) * 43758.5453);
float2 cobF = frac(float2(Wp.x / 45.0, (Wp.y + frac(row * 0.5) * 45.0) / 45.0));
float cobEdge = min(min(cobF.x, 1.0 - cobF.x), min(cobF.y, 1.0 - cobF.y));
float3 packedEarth = float3(0.40, 0.30, 0.19);
float3 cobCol = lerp(float3(0.46, 0.36, 0.24), float3(0.52, 0.42, 0.29), hCob);
float hasCobble = step(0.42, hCob) * step(0.16, cobEdge);
float3 col = lerp(packedEarth, cobCol, hasCobble * fadePix * 0.55);
float broad = sin(Wp.x * 0.0015 + sin(Wp.y * 0.0012) * 1.3);
col *= 1.0 + broad * 0.030;
float vcLum = dot(Vc, float3(0.299, 0.587, 0.114));
col *= lerp(0.72, 1.03, saturate(vcLum * 1.25));
float seamFade = 1.0 - smoothstep(28.0, 60.0, camD);
col *= 1.0 - (1.0 - smoothstep(0.0, max(2.0, px), cobEdge * 45.0)) * 0.05 * seamFade * hasCobble;
return saturate(col);
"""

def build_block():
    m = material("M_StoryVoxelCalm")
    vc = node(m, unreal.MaterialExpressionVertexColor, -1100, -240)
    wp = node(m, unreal.MaterialExpressionWorldPosition, -1100, -100)
    wn = node(m, unreal.MaterialExpressionVertexNormalWS, -1100, 40)
    tint = node(m, unreal.MaterialExpressionVectorParameter, -1100, 180, parameter_name="Tint", default_value=unreal.LinearColor(1.0, 1.0, 1.0, 1.0))
    mch = node(m, unreal.MaterialExpressionScalarParameter, -1100, 320, parameter_name="MatChannel", default_value=-1.0)
    cam = node(m, unreal.MaterialExpressionCameraPositionWS, -1100, 440)
    col = code(m, BLOCK, {"Vc": (vc, ""), "VcA": (vc, "A"), "Wp": (wp, ""), "Wn": (wn, ""), "Tint": (tint, ""), "MatCh": (mch, ""), "CamPos": (cam, "")}, 3, -200)
    nrm = code(m, NORMAL, {"Wn": (wn, "")}, 3, 40)
    plug(col, unreal.MaterialProperty.MP_BASE_COLOR)
    plug(nrm, unreal.MaterialProperty.MP_NORMAL)
    # Match M_VoxelBlock: low specular so red roofs stay saturated instead of washing pink.
    rough = node(m, unreal.MaterialExpressionConstant, -250, 320, r=0.78)
    spec = node(m, unreal.MaterialExpressionConstant, -250, 380, r=0.28)
    plug(rough, unreal.MaterialProperty.MP_ROUGHNESS)
    plug(spec, unreal.MaterialProperty.MP_SPECULAR)
    done(m)
    say("built M_StoryVoxelCalm")

def build_grass():
    m = material("M_StoryGrassCalm")
    vc = node(m, unreal.MaterialExpressionVertexColor, -1100, -240)
    wp = node(m, unreal.MaterialExpressionWorldPosition, -1100, -100)
    wn = node(m, unreal.MaterialExpressionVertexNormalWS, -1100, 40)
    cam = node(m, unreal.MaterialExpressionCameraPositionWS, -1100, 440)
    col = code(m, GRASS, {"Vc": (vc, ""), "Wp": (wp, ""), "Wn": (wn, ""), "CamPos": (cam, "")}, 3, -180)
    plug(col, unreal.MaterialProperty.MP_BASE_COLOR)
    done(m)
    say("built M_StoryGrassCalm")

def build_path():
    m = material("M_StoryPathCalm")
    vc = node(m, unreal.MaterialExpressionVertexColor, -1100, -240)
    wp = node(m, unreal.MaterialExpressionWorldPosition, -1100, -100)
    cam = node(m, unreal.MaterialExpressionCameraPositionWS, -1100, 440)
    col = code(m, PATH, {"Vc": (vc, ""), "Wp": (wp, ""), "CamPos": (cam, "")}, 3, -180)
    plug(col, unreal.MaterialProperty.MP_BASE_COLOR)
    done(m)
    say("built M_StoryPathCalm")

build_block()
build_grass()
build_path()
say("DONE_STORY_CALM")
