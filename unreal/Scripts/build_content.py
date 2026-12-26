# Makes everything under /Game/SW: imports the meshes and pictures in unreal/SourceAssets and builds
# the materials. Run by `npm run hq:setup`; it can be run again at any time and starts from scratch.
# (Your own trees in /Game/SW/Own are left alone.)
import json
import os
import shutil

import unreal

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, "SourceAssets")
SW = "/Game/SW"
edit = unreal.MaterialEditingLibrary
assets = unreal.EditorAssetLibrary
tools = unreal.AssetToolsHelpers.get_asset_tools()
P = unreal.MaterialProperty

with open(os.path.join(SOURCE, "manifest.json"), encoding="utf-8") as f:
    MANIFEST = json.load(f)


def say(text):
    unreal.log("[HQ] " + text)


def bring_in(file, folder, name):
    task = unreal.AssetImportTask()
    task.set_editor_property("filename", os.path.join(SOURCE, file))
    task.set_editor_property("destination_path", folder)
    if name:
        task.set_editor_property("destination_name", name)
    task.set_editor_property("automated", True)
    task.set_editor_property("replace_existing", True)
    task.set_editor_property("save", False)
    tools.import_asset_tasks([task])


# ---------------------------------------------------------------------------
# Pictures
# ---------------------------------------------------------------------------
C = unreal.TextureCompressionSettings


def pictures():
    made = {}
    rebuild_all = os.environ.get("HQ_REBUILD_ALL") == "1"
    for name, t in MANIFEST["textures"].items():
        asset_path = "%s/Textures/%s" % (SW, name)
        if not rebuild_all and assets.does_asset_exist(asset_path):
            tex = unreal.load_asset(asset_path)
            if tex:
                made[name] = tex
                continue
        bring_in(t["file"], SW + "/Textures", name)
        tex = unreal.load_asset(asset_path)
        if not tex:
            raise RuntimeError("picture not imported: " + name)
        kind = t["kind"]
        tex.set_editor_property("srgb", kind in ("albedo", "leaf"))
        if kind == "normal":
            tex.set_editor_property("compression_settings", C.TC_NORMALMAP)
            tex.set_editor_property("flip_green_channel", True)  # (made for y up)
        elif kind == "packed":
            if name == "T_surface_none":
                tex.set_editor_property("compression_settings", C.TC_VECTOR_DISPLACEMENTMAP)
                tex.set_editor_property("mip_gen_settings", unreal.TextureMipGenSettings.TMGS_NO_MIPMAPS)
                tex.set_editor_property("never_stream", True)
            else:
                tex.set_editor_property("compression_settings", C.TC_BC7)
        assets.save_loaded_asset(tex)
        made[name] = tex
    splash_src = os.path.join(SOURCE, "Textures", "T_splash.png")
    splash_asset = "%s/Textures/T_Splash" % SW
    if os.path.exists(splash_src) and (rebuild_all or not assets.does_asset_exist(splash_asset)):
        bring_in("Textures/T_splash.png", SW + "/Textures", "T_Splash")
        tex = unreal.load_asset(splash_asset)
        if tex:
            tex.set_editor_property("srgb", True)
            tex.set_editor_property("mip_gen_settings", unreal.TextureMipGenSettings.TMGS_NO_MIPMAPS)
            tex.set_editor_property("never_stream", True)
            assets.save_loaded_asset(tex)
            made["T_Splash"] = tex
            say("splash texture imported")
    splash_bmp_src = os.path.join(SOURCE, "Splash", "Splash.bmp")
    splash_bmp_dst = os.path.join(ROOT, "Content", "Splash", "Splash.bmp")
    if os.path.exists(splash_bmp_src):
        os.makedirs(os.path.dirname(splash_bmp_dst), exist_ok=True)
        shutil.copy2(splash_bmp_src, splash_bmp_dst)
    say("%d pictures" % len(made))
    return made


# ---------------------------------------------------------------------------
# Materials
# ---------------------------------------------------------------------------
def material(name, **settings):
    path = "%s/%s" % (SW, name)
    m = unreal.load_asset(path) if assets.does_asset_exist(path) else tools.create_asset(name, SW, unreal.Material, unreal.MaterialFactoryNew())
    edit.delete_all_material_expressions(m)
    for key, value in settings.items():
        m.set_editor_property(key, value)
    return m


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


def compiled(how, m):
    """Compile a material now, so that a fault in it is said here. Without a renderer it is compiled when it is first shown."""
    try:
        how(m)
    except RuntimeError as e:
        if "no renderer" not in str(e):
            raise
        say("%s queued for first-run compile" % m.get_name())


def done(m, *usages):
    for usage in usages:
        edit.set_material_usage(m, usage)
    compiled(edit.recompile_material, m)
    assets.save_loaded_asset(m)
    return m


# What lies where on the ground: the weights every part of the ground material starts from.
GROUND = """
float2 xz = Metres;
bool away = Map.x < -0.5;
float4 sa = away ? float4(1, 1, 1, 1) : Texture2DSampleLevel(SurfaceA, SurfaceASampler, Map, 0);
float4 sb = away ? float4(0.45, 1, 0, 1) : Texture2DSampleLevel(SurfaceB, SurfaceBSampler, Map, 0);
float fairway = (sa.r * 255.0 - 128.0) / 10.0;
float green = sa.g * 2.55;
float bunker = sa.b * 2.55;
float tee = (sa.a * 255.0 - 128.0) / 10.0;
float shade = sb.r * 1.5;
float water = sb.g * 2.55;
// slow, wandering organic variation so nothing repeats in view
float forestMean = max(0.01, dot(Texture2DSampleLevel(Forest, ForestSampler, float2(0.5, 0.5), 12).rgb, 1.0 / 3.0));
float big = dot(Texture2DSample(Forest, ForestSampler, xz / 79.0).rgb, 1.0 / 3.0) / forestMean;
float mid = dot(Texture2DSample(Forest, ForestSampler, xz.yx / 15.0 + 0.37).rgb, 1.0 / 3.0) / forestMean;
float fineW = dot(Texture2DSample(Forest, ForestSampler, xz / 5.5 + 0.19).rgb, 1.0 / 3.0) / forestMean;
float wander = (big - 1.0) * 0.65 + (mid - 1.0) * 0.45 + (fineW - 1.0) * 0.22;
float wGreen = 1.0 - smoothstep(0.985, 1.005, green);
float wFringe = 1.0 - smoothstep(1.0 + Fringe - 0.02, 1.0 + Fringe + 0.02, green);
float wTee = 1.0 - smoothstep(-0.08, 0.08, tee + wander * 0.04);
float wFair = 1.0 - smoothstep(-0.08, 0.08, fairway + wander * 0.12);
float wSemi = 1.0 - smoothstep(1.35, 1.95, fairway + wander * 0.35);
float wSand = 1.0 - smoothstep(0.96, 1.00, bunker);
float wSandInnerWall = (1.0 - smoothstep(0.88, 0.98, bunker)) * (1.0 - (1.0 - smoothstep(0.82, 0.91, bunker)));
float wLip = (1.0 - smoothstep(1.00, 1.18, bunker)) * (1.0 - wSand);
float wWood = smoothstep(0.32, 0.92, shade + wander * 0.55) * (1.0 - wSemi) * (1.0 - wFringe) * (1.0 - wTee);
float edgeWarp = sin(xz.x * 0.19 + xz.y * 0.14) * 3.1 + cos(xz.x * 0.43 - xz.y * 0.37) * 1.55 + wander * 5.4;
float wStraw = smoothstep(1.6, 9.2, fairway + edgeWarp) * (1.0 - wWood) * (1.0 - wTee) * (1.0 - wFair) * (1.0 - wSemi * 0.78) * lerp(0.48, 0.92, Autumn);
float wHeather = smoothstep(0.18, 0.65, sin(xz.x * 0.27 - xz.y * 0.21 + wander * 2.4) * cos(xz.x * 0.33 + xz.y * 0.29)) * (1.0 - wFair) * (1.0 - wTee) * (1.0 - wGreen) * (1.0 - wSand) * (1.0 - wWood);
float wMud = 1.0 - smoothstep(0.96, 1.14, water + wander * 0.06);
float2 turned = float2(xz.x * 0.809 - xz.y * 0.588, xz.x * 0.588 + xz.y * 0.809);
float blend = smoothstep(0.32, 0.68, 0.5 + wander);
"""

GROUND_COLOUR = GROUND + """
#define MEAN(T) max(Texture2DSampleLevel(T, T##Sampler, float2(0.5, 0.5), 12).rgb, 0.004)
#define TWICE(T, s) (lerp(Texture2DSample(T, T##Sampler, xz / s).rgb, Texture2DSample(T, T##Sampler, turned / (s * 1.37)).rgb, blend))
float3 fw = TWICE(Fairway, 1.9) / MEAN(Fairway);
float3 fwMicro = Texture2DSample(Fairway, FairwaySampler, xz / 0.85).rgb / MEAN(Fairway);
float3 rg = TWICE(Rough, 2.5) / MEAN(Rough);
float3 fs = TWICE(Fescue, 2.8) / MEAN(Fescue);
float3 fo = TWICE(Forest, 3.1);
float3 sd = TWICE(Sand, 2.1) / MEAN(Sand);
// crisp championship mowing stripes along the line of play, tee box stripes, and cross-cut green stripes
float2 along = float2(sin(Heading), -cos(Heading));
float2 across = float2(cos(Heading), sin(Heading));
float stripe = smoothstep(-0.10, 0.10, sin(dot(xz, across) * 0.62));
float teeStripe = smoothstep(-0.12, 0.12, sin(dot(xz, across) * 1.55));
float fine = smoothstep(-0.15, 0.15, sin(dot(xz, along + across * 0.55) * 2.4));
float rake = 0.94 + 0.06 * sin(dot(xz, along * 0.7 + across * 0.7) * 11.0 + wander * 3.0);
// rich, saturated championship golf turf palette (calibrated for projector punch)
float3 cRough = lerp(float3(0.030, 0.095, 0.016), float3(0.038, 0.082, 0.017), Autumn) * lerp(float3(1, 1, 1), rg, 0.85);
float3 cStraw = lerp(float3(0.064, 0.136, 0.022), float3(0.225, 0.148, 0.050), Autumn) * lerp(float3(1, 1, 1), fs, 0.9);
float3 cHeather = lerp(float3(0.085, 0.142, 0.034), float3(0.185, 0.112, 0.058), Autumn) * lerp(float3(1, 1, 1), fs, 0.85);
float3 cSemi = lerp(float3(0.036, 0.112, 0.018), float3(0.044, 0.098, 0.019), Autumn) * lerp(float3(1, 1, 1), rg, 0.62);
float3 cFair = lerp(float3(0.044, 0.146, 0.021), float3(0.052, 0.128, 0.022), Autumn) * lerp(float3(1, 1, 1), fw * 0.7 + fwMicro * 0.3, 0.52) * lerp(0.80, 1.18, stripe);
float3 cTee = lerp(float3(0.048, 0.156, 0.023), float3(0.056, 0.136, 0.024), Autumn) * lerp(float3(1, 1, 1), fw * 0.55 + fwMicro * 0.45, 0.48) * lerp(0.86, 1.14, teeStripe);
float3 cGreen = lerp(float3(0.052, 0.168, 0.025), float3(0.058, 0.148, 0.026), Autumn) * lerp(float3(1, 1, 1), fwMicro, 0.28) * lerp(0.91, 1.09, fine);
float3 cWood = lerp(fo * float3(0.46, 0.72, 0.34), fo * float3(0.95, 0.72, 0.44), Autumn);
float3 cSand = float3(0.62, 0.52, 0.35) * lerp(float3(1, 1, 1), sd, 0.82) * rake;
float3 cSandWall = float3(0.32, 0.25, 0.15) * lerp(float3(1, 1, 1), sd, 0.7);
float3 c = lerp(cRough, cStraw, wStraw);
c = lerp(c, cHeather, wHeather * 0.42);
c = lerp(c, cWood, wWood);
c = lerp(c, cSemi, wSemi);
c = lerp(c, cFair, wFair);
c = lerp(c, cSemi * 0.92, wFringe);
c = lerp(c, cTee, wTee);
c = lerp(c, cGreen, wGreen);
c *= 1.0 + clamp(wander, -0.45, 0.45) * lerp(0.38, 0.14, max(max(wFair, wGreen), wTee));
// wet shoreline bank darkening
c = lerp(c, float3(0.045, 0.038, 0.024), wMud * 0.85);
// sculpted bunker lip: overhanging lush dark-green grass collar + shadowed inner sand wall
c = lerp(c, cSemi * 0.46, wLip);
c = lerp(c, lerp(cSand, cSandWall, wSandInnerWall * 0.78), wSand);
return c;
"""

GROUND_BUMP = GROUND + """
#define READ(T, s) (Texture2DSample(T, T##Sampler, xz / s).rgb)
float3 fw = lerp(READ(FairwayN, 1.9), READ(FairwayN, 0.85), 0.4);
float3 rg = READ(RoughN, 2.5);
float3 fs = READ(FescueN, 2.8);
float3 fo = READ(ForestN, 3.1);
float3 sd = READ(SandN, 2.1);
float2 across = float2(cos(Heading), sin(Heading));
float stripe = smoothstep(-0.10, 0.10, sin(dot(xz, across) * 0.62));
float3 n = lerp(rg, fs, wStraw);
n = lerp(n, fo, wWood);
n = lerp(n, lerp(float3(0.5, 0.5, 0.88), fw, 0.68), max(wSemi, wTee));
n = lerp(n, lerp(float3(0.5, 0.5, 0.84), fw, 0.48), wFair);
n = lerp(n, lerp(float3(0.5, 0.5, 0.80), fw, 0.28), wGreen);
n = lerp(n, sd, wSand);
"""

# (the picture's right is the game's x: Unreal's y; its top is away from the viewer: Unreal's x)
GROUND_NORMAL = GROUND_BUMP + """
float strength = lerp(1.15, 0.72, max(max(wFair, wGreen), wTee));
float2 t = (n.xy * 2.0 - 1.0) * strength;
return normalize(Up + float3(t.y, t.x, 0.0));
"""

GROUND_ROUGHNESS = GROUND_BUMP + """
float baseR = clamp(n.z, 0.52, 0.96);
// subtle mower-lay sheen difference across fairway stripes
baseR = lerp(baseR, lerp(0.76, 0.62, stripe), wFair * 0.65);
baseR = lerp(baseR, 0.68, wGreen * 0.5);
baseR = lerp(baseR, 0.88, wSand * 0.75);
return lerp(baseR, 0.22, wMud * 0.8);
"""


def ground(tex):
    m = material("M_Ground", tangent_space_normal=False)
    metres = node(m, unreal.MaterialExpressionTextureCoordinate, -900, -300, coordinate_index=0)
    where = node(m, unreal.MaterialExpressionTextureCoordinate, -900, -220, coordinate_index=1)
    linear = unreal.MaterialSamplerType.SAMPLERTYPE_LINEAR_COLOR

    def surface(name, y):
        return node(m, unreal.MaterialExpressionTextureObjectParameter, -900, y, parameter_name=name, texture=tex["T_surface_none"], sampler_type=linear)

    def value(name, default, y):
        return node(m, unreal.MaterialExpressionScalarParameter, -900, y, parameter_name=name, default_value=default)

    def picture(name, y, sampler=None):
        n = node(m, unreal.MaterialExpressionTextureObject, -1200, y, texture=tex[name])
        n.set_editor_property("sampler_type", sampler or unreal.MaterialSamplerType.SAMPLERTYPE_COLOR)
        return n

    base = {
        "Metres": (metres, ""),
        "Map": (where, ""),
        "SurfaceA": (surface("SurfaceA", -100), ""),
        "SurfaceB": (surface("SurfaceB", 0), ""),
        "Autumn": (value("Autumn", 1.0, 100), ""),
        "Fringe": (value("Fringe", 0.2, 170), ""),
        "Heading": (value("Heading", 0.0, 240), ""),
        "Forest": (picture("T_forest_albedo", 0), ""),
    }
    colours = {n: (picture("T_%s_albedo" % n.lower(), 100 + 90 * i), "") for i, n in enumerate(["Fairway", "Rough", "Fescue", "Sand"])}
    bumps = {n + "N": (picture("T_%s_nr" % n.lower(), 500 + 90 * i, linear), "") for i, n in enumerate(["Fairway", "Rough", "Fescue", "Forest", "Sand"])}
    up = {"Up": (node(m, unreal.MaterialExpressionVertexNormalWS, -900, 320), "")}
    plug(code(m, GROUND_COLOUR, {**base, **colours}, 3, -200), P.MP_BASE_COLOR)
    plug(code(m, GROUND_NORMAL, {**base, **bumps, **up}, 3, 100), P.MP_NORMAL)
    plug(code(m, GROUND_ROUGHNESS, {**base, **bumps}, 1, 300), P.MP_ROUGHNESS)
    number(m, 0.28, P.MP_SPECULAR, 420)
    return done(m)


SWAY = """
float t = Time * 1.6 + Own * 6.283;
return float3(sin(t) + 0.4 * sin(t * 2.7 + Uv.x * 5.0), cos(t * 0.8 + 1.0) + 0.3 * sin(t * 3.1 + Uv.y * 5.0), 0.0) * %s;
"""


def swaying(m, amount, y):
    return code(m, SWAY % amount, {
        "Time": (node(m, unreal.MaterialExpressionTime, -900, y), ""),
        "Own": (node(m, unreal.MaterialExpressionPerInstanceRandom, -900, y + 60), ""),
        "Uv": (node(m, unreal.MaterialExpressionTextureCoordinate, -900, y + 120), ""),
    }, 3, y)


def tint_inputs(m, y):
    return {n: (node(m, unreal.MaterialExpressionPerInstanceCustomData, -900, y + 70 * i, data_index=i, const_default_value=d), "") for i, (n, d) in enumerate([("R", 0.05), ("G", 0.1), ("B", 0.02), ("Amount", 0.0)])}


PLANT = (unreal.MaterialUsage.MATUSAGE_INSTANCED_STATIC_MESHES, unreal.MaterialUsage.MATUSAGE_NANITE)


def plants(tex):
    leafy = dict(shading_model=unreal.MaterialShadingModel.MSM_TWO_SIDED_FOLIAGE, two_sided=True)

    leaf = material("M_Leaf", blend_mode=unreal.BlendMode.BLEND_MASKED, opacity_mask_clip_value=0.38, **leafy)
    sample = node(leaf, unreal.MaterialExpressionTextureSampleParameter2D, -900, -300, parameter_name="Albedo", texture=tex["T_oak_2_A"])
    own_leaf = node(leaf, unreal.MaterialExpressionPerInstanceRandom, -900, 320)
    colour = code(
        leaf,
        """
float3 c = Tex.rgb;
float3 tinted = lerp(c, float3(R, G, B) * clamp(dot(c, 1.0 / 3.0) / 0.072, 0.30, 2.3), Amount);
float lumVar = lerp(0.86, 1.18, Own);
float3 warmVar = lerp(float3(0.94, 1.03, 0.96), float3(1.10, 0.97, 0.88), frac(Own * 7.31));
return tinted * lumVar * warmVar;
""",
        {"Tex": (sample, "RGB"), "Own": (own_leaf, ""), **tint_inputs(leaf, 0)},
        3,
        -200,
    )
    plug(colour, P.MP_BASE_COLOR)
    plug(code(leaf, "return C * float3(1.55, 1.35, 0.72);", {"C": (colour, "")}, 3, 0), P.MP_SUBSURFACE_COLOR)
    plug(sample, P.MP_OPACITY_MASK, "A")
    number(leaf, 0.54, P.MP_ROUGHNESS, 120)
    number(leaf, 0.34, P.MP_SPECULAR, 180)
    plug(swaying(leaf, "3.2", 300), P.MP_WORLD_POSITION_OFFSET)
    done(leaf, *PLANT)

    wood = material("M_Wood")
    wood_alb = node(wood, unreal.MaterialExpressionTextureSampleParameter2D, -900, -220, parameter_name="Albedo", texture=tex["T_oak_0_A"])
    own_wood = node(wood, unreal.MaterialExpressionPerInstanceRandom, -900, -40)
    wood_col = code(wood, "return Tex.rgb * lerp(0.82, 1.18, Own);", {"Tex": (wood_alb, "RGB"), "Own": (own_wood, "")}, 3, -180)
    plug(wood_col, P.MP_BASE_COLOR)
    plug(node(wood, unreal.MaterialExpressionTextureSampleParameter2D, -700, 100, parameter_name="Normal", texture=tex["T_oak_0_N"], sampler_type=unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL), P.MP_NORMAL, "RGB")
    number(wood, 0.84, P.MP_ROUGHNESS, 300)
    done(wood, *PLANT)

    grass = material("M_Grass", **leafy)
    uv = {"Uv": (node(grass, unreal.MaterialExpressionTextureCoordinate, -900, -400), "")}
    own_g = {"Own": (node(grass, unreal.MaterialExpressionPerInstanceRandom, -900, -320), "")}
    # rich emerald root, sunlit golden-russet tip with per-clump variation
    colour = code(
        grass,
        """
float v = saturate(Uv.y);
float var = lerp(0.82, 1.22, Own);
float3 base = float3(R, G, B) * var * lerp(0.42, 1.38, v);
return base * lerp(float3(0.95, 1.0, 0.92), float3(1.28, 1.08, 0.82), v * v);
""",
        {**uv, **own_g, **tint_inputs(grass, 0)},
        3,
        -200,
    )
    plug(colour, P.MP_BASE_COLOR)
    plug(code(grass, "return C * float3(1.28, 1.16, 0.68);", {"C": (colour, "")}, 3, 0), P.MP_SUBSURFACE_COLOR)
    number(grass, 0.62, P.MP_ROUGHNESS, 120)
    number(grass, 0.25, P.MP_SPECULAR, 180)
    plug(swaying(grass, "2.8 * saturate(Uv.y) * saturate(Uv.y)", 300), P.MP_WORLD_POSITION_OFFSET)
    done(grass, *PLANT)
    return {"leaf": leaf, "wood": wood, "grass": grass}


def plain(name, colour, roughness):
    m = material(name)
    plug(node(m, unreal.MaterialExpressionConstant3Vector, -400, 0, constant=unreal.LinearColor(*colour, 1.0)), P.MP_BASE_COLOR)
    number(m, roughness, P.MP_ROUGHNESS, 150)
    return done(m)


WAVES = """
float2 p = Metres * 4000.0;
float3 n = float3(0, 0, 1);
for (int i = 0; i < 6; i++)
{
    float a = 0.8 + i * 2.15;
    float k = 0.42 * pow(1.78, i);
    float2 d = float2(cos(a), sin(a));
    float amp = (i < 2) ? 0.028 : 0.016;
    n.xy += d * cos(dot(p, d) * k + Time * sqrt(9.8 * k) * 0.65) * amp;
}
return normalize(n);
"""

WATER_COLOR = """
float ndv = saturate(dot(NormalWS, ViewWS));
float fresnel = pow(1.0 - ndv, 3.2);
float3 deep = float3(0.008, 0.030, 0.044);
float3 skyTint = float3(0.08, 0.17, 0.24);
return lerp(deep, skyTint, fresnel * 0.65);
"""


def water():
    m = material("M_Water", tangent_space_normal=False)
    n_wave = code(m, WAVES, {
        "Metres": (node(m, unreal.MaterialExpressionTextureCoordinate, -900, 150), ""),
        "Time": (node(m, unreal.MaterialExpressionTime, -900, 230), ""),
    }, 3, 150)
    col = code(m, WATER_COLOR, {
        "NormalWS": (n_wave, ""),
        "ViewWS": (node(m, unreal.MaterialExpressionCameraVectorWS, -900, -100), ""),
    }, 3, -180)
    plug(col, P.MP_BASE_COLOR)
    number(m, 0.08, P.MP_METALLIC, -40)
    number(m, 0.025, P.MP_ROUGHNESS, 20)
    number(m, 0.90, P.MP_SPECULAR, 80)
    plug(n_wave, P.MP_NORMAL)
    return done(m)


FLAG_WAVE = """
float pin = saturate(Uv.x);
float w = sin(Time * 5.2 - pin * 6.5) * 4.5 + sin(Time * 8.7 - pin * 11.0 + Uv.y * 3.0) * 1.8;
return float3(w * pin * pin, 0.0, sin(Time * 3.4 - pin * 4.0) * 1.2 * pin);
"""


def course_details(tex):
    # Waving tournament crimson flag
    flag = material("M_Flag", two_sided=True)
    plug(node(flag, unreal.MaterialExpressionConstant3Vector, -400, -120, constant=unreal.LinearColor(0.82, 0.045, 0.028, 1.0)), P.MP_BASE_COLOR)
    number(flag, 0.64, P.MP_ROUGHNESS, 0)
    number(flag, 0.25, P.MP_SPECULAR, 60)
    plug(code(flag, FLAG_WAVE, {
        "Time": (node(flag, unreal.MaterialExpressionTime, -700, 160), ""),
        "Uv": (node(flag, unreal.MaterialExpressionTextureCoordinate, -700, 230), ""),
    }, 3, 160), P.MP_WORLD_POSITION_OFFSET)
    done(flag)

    # Glossy fiberglass flagstick
    pole = material("M_Pole")
    plug(node(pole, unreal.MaterialExpressionConstant3Vector, -400, -80, constant=unreal.LinearColor(0.95, 0.95, 0.92, 1.0)), P.MP_BASE_COLOR)
    number(pole, 0.22, P.MP_ROUGHNESS, 40)
    number(pole, 0.6, P.MP_SPECULAR, 100)
    done(pole)

    # Brushed championship gold tee marker
    marker = material("M_TeeMarker")
    plug(node(marker, unreal.MaterialExpressionConstant3Vector, -400, -80, constant=unreal.LinearColor(0.84, 0.64, 0.20, 1.0)), P.MP_BASE_COLOR)
    number(marker, 0.72, P.MP_METALLIC, 0)
    number(marker, 0.22, P.MP_ROUGHNESS, 60)
    number(marker, 0.80, P.MP_SPECULAR, 120)
    done(marker)

    # Brushed antique bronze / dark metal hardware (collars, plaque trim, rake heads)
    bronze = material("M_Bronze")
    plug(node(bronze, unreal.MaterialExpressionConstant3Vector, -400, -80, constant=unreal.LinearColor(0.22, 0.17, 0.11, 1.0)), P.MP_BASE_COLOR)
    number(bronze, 0.78, P.MP_METALLIC, 0)
    number(bronze, 0.32, P.MP_ROUGHNESS, 60)
    number(bronze, 0.70, P.MP_SPECULAR, 120)
    done(bronze)

    # Warm Nordic larch/cedar timber (bench slats, bridge deck, rake handles, tee peg)
    timber = material("M_Timber")
    t_wp = node(timber, unreal.MaterialExpressionWorldPosition, -1100, -160)
    t_alb = node(timber, unreal.MaterialExpressionTextureObject, -1100, -20, texture=tex["T_oak_0_A"])
    t_alb.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_COLOR)
    t_col = code(timber, """
float2 uv = float2((Wp.x + Wp.y) / 95.0, Wp.z / 70.0);
float3 bark = Texture2DSample(Alb, AlbSampler, uv).rgb;
float lum = clamp(dot(bark, float3(0.33, 0.34, 0.33)) * 2.4, 0.45, 1.35);
return float3(0.28, 0.17, 0.085) * lum;
""", {"Wp": (t_wp, ""), "Alb": (t_alb, "")}, 3, -120)
    plug(t_col, P.MP_BASE_COLOR)
    number(timber, 0.74, P.MP_ROUGHNESS, 60)
    number(timber, 0.32, P.MP_SPECULAR, 120)
    done(timber)

    # Oiled dark walnut / weathered pine timber (posts, bridge rails, bench frame, fence, tee edging)
    dtimber = material("M_DarkTimber")
    dt_wp = node(dtimber, unreal.MaterialExpressionWorldPosition, -1100, -160)
    dt_alb = node(dtimber, unreal.MaterialExpressionTextureObject, -1100, -20, texture=tex["T_oak_0_A"])
    dt_alb.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_COLOR)
    dt_col = code(dtimber, """
float2 uv = float2((Wp.x + Wp.y) / 110.0, Wp.z / 80.0);
float3 bark = Texture2DSample(Alb, AlbSampler, uv).rgb;
float lum = clamp(dot(bark, float3(0.33, 0.34, 0.33)) * 2.2, 0.40, 1.28);
return float3(0.085, 0.056, 0.036) * lum;
""", {"Wp": (dt_wp, ""), "Alb": (dt_alb, "")}, 3, -120)
    plug(dt_col, P.MP_BASE_COLOR)
    number(dtimber, 0.78, P.MP_ROUGHNESS, 60)
    number(dtimber, 0.28, P.MP_SPECULAR, 120)
    done(dtimber)

    # Championship forest-green lacquered tee sign plaque
    plaque = material("M_Plaque")
    plug(node(plaque, unreal.MaterialExpressionConstant3Vector, -400, -80, constant=unreal.LinearColor(0.022, 0.095, 0.042, 1.0)), P.MP_BASE_COLOR)
    number(plaque, 0.30, P.MP_ROUGHNESS, 40)
    number(plaque, 0.62, P.MP_SPECULAR, 100)
    done(plaque)

    # Tournament red & yellow enamel paints (hazard stakes, 100m/150m yardage stakes)
    redp = material("M_RedPaint")
    plug(node(redp, unreal.MaterialExpressionConstant3Vector, -400, -80, constant=unreal.LinearColor(0.76, 0.035, 0.024, 1.0)), P.MP_BASE_COLOR)
    number(redp, 0.28, P.MP_ROUGHNESS, 40)
    number(redp, 0.60, P.MP_SPECULAR, 100)
    done(redp)

    yel = material("M_YellowPaint")
    plug(node(yel, unreal.MaterialExpressionConstant3Vector, -400, -80, constant=unreal.LinearColor(0.88, 0.66, 0.03, 1.0)), P.MP_BASE_COLOR)
    number(yel, 0.28, P.MP_ROUGHNESS, 40)
    number(yel, 0.60, P.MP_SPECULAR, 100)
    done(yel)

    # Weathered Nordic charcoal-slate roof for halfway shelter
    slate = material("M_SlateRoof")
    plug(node(slate, unreal.MaterialExpressionConstant3Vector, -400, -80, constant=unreal.LinearColor(0.068, 0.075, 0.084, 1.0)), P.MP_BASE_COLOR)
    number(slate, 0.72, P.MP_ROUGHNESS, 40)
    number(slate, 0.36, P.MP_SPECULAR, 100)
    done(slate)

    # Craggy Nordic mossy granite rock material (multi-scale triplanar mineral grain + micro-normal + moss/lichen)
    rock = material("M_Rock", tangent_space_normal=False)
    wp = node(rock, unreal.MaterialExpressionWorldPosition, -1100, -240)
    wn = node(rock, unreal.MaterialExpressionVertexNormalWS, -1100, -120)
    fo_tex = node(rock, unreal.MaterialExpressionTextureObject, -1100, 20, texture=tex["T_forest_albedo"])
    fo_tex.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_COLOR)
    sand_n = node(rock, unreal.MaterialExpressionTextureObject, -1100, 160, texture=tex["T_sand_nr"])
    sand_n.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_LINEAR_COLOR)
    rock_col = code(rock, """
float2 uvA = (Wp.xy + Wp.z * 0.72) / 115.0;
float2 uvB = (Wp.yz * 1.15 - Wp.x * 0.55) / 42.0;
float3 detA = Texture2DSample(Det, DetSampler, uvA).rgb;
float3 detB = Texture2DSample(Det, DetSampler, uvB).rgb;
float lumA = dot(detA, float3(0.33, 0.34, 0.33));
float lumB = dot(detB, float3(0.33, 0.34, 0.33));
// Nordic granite mineral variation (charcoal-grey + warm feldspar flecks)
float3 baseRock = lerp(float3(0.11, 0.11, 0.115), float3(0.28, 0.25, 0.22), clamp(lumA * 1.6, 0.0, 1.0));
baseRock *= lerp(0.72, 1.32, clamp(lumB * 1.5, 0.0, 1.0));
// subtle crevice darkening on steeper/underhang faces
baseRock *= lerp(0.58, 1.06, saturate(Wn.z * 0.65 + 0.45));
// olive-emerald moss & pale sage lichen on upward-facing granite ledges
float mossMask = smoothstep(0.52, 0.84, Wn.z + (lumA - 0.32) * 0.55);
float3 mossCol = float3(0.065, 0.105, 0.032) * lerp(0.75, 1.30, lumB);
float lichenMask = smoothstep(0.68, 0.90, Wn.z + (lumB - 0.28) * 0.65) * (1.0 - mossMask * 0.5);
float3 lichenCol = float3(0.22, 0.24, 0.18);
float3 col = lerp(baseRock, mossCol, mossMask * 0.68);
col = lerp(col, lichenCol, lichenMask * 0.28);
return col;
""", {"Wp": (wp, ""), "Wn": (wn, ""), "Det": (fo_tex, "")}, 3, -180)
    rock_n = code(rock, """
float2 uvN = (Wp.xy + Wp.z * 0.65) / 55.0;
float3 sn = Texture2DSample(SandN, SandNSampler, uvN).rgb;
float2 t = (sn.xy * 2.0 - 1.0) * 0.55;
return normalize(Wn + float3(t.x, t.y, (t.x - t.y) * 0.35));
""", {"Wp": (wp, ""), "Wn": (wn, ""), "SandN": (sand_n, "")}, 3, 60)
    plug(rock_col, P.MP_BASE_COLOR)
    plug(rock_n, P.MP_NORMAL)
    number(rock, 0.88, P.MP_ROUGHNESS, 180)
    number(rock, 0.32, P.MP_SPECULAR, 240)
    done(rock)

    # Shoreline reeds (swaying two-sided foliage) & velvety cattail heads
    reed = material("M_Reed", shading_model=unreal.MaterialShadingModel.MSM_TWO_SIDED_FOLIAGE, two_sided=True)
    r_uv = node(reed, unreal.MaterialExpressionTextureCoordinate, -900, -200)
    r_wp = node(reed, unreal.MaterialExpressionWorldPosition, -900, -80)
    r_col = code(reed, """
float v = saturate(Uv.y);
float patchVar = 0.85 + 0.30 * sin(Wp.x * 0.015 + Wp.y * 0.019);
float3 root = float3(0.045, 0.078, 0.020);
float3 tip = float3(0.24, 0.19, 0.068);
return lerp(root, tip, pow(v, 0.85)) * patchVar;
""", {"Uv": (r_uv, ""), "Wp": (r_wp, "")}, 3, -150)
    plug(r_col, P.MP_BASE_COLOR)
    plug(code(reed, "return C * float3(1.25, 1.15, 0.65);", {"C": (r_col, "")}, 3, 0), P.MP_SUBSURFACE_COLOR)
    number(reed, 0.65, P.MP_ROUGHNESS, 80)
    number(reed, 0.25, P.MP_SPECULAR, 140)
    plug(code(reed, """
float v = saturate(Uv.y);
float phase = Wp.x * 0.021 + Wp.y * 0.017;
float sw = sin(Time * 1.9 + phase) * 5.5 + sin(Time * 3.4 + phase * 1.7) * 2.2;
return float3(sw * v * v, cos(Time * 1.5 + phase) * 3.2 * v * v, 0.0);
""", {
        "Time": (node(reed, unreal.MaterialExpressionTime, -900, 220), ""),
        "Uv": (r_uv, ""),
        "Wp": (r_wp, ""),
    }, 3, 240), P.MP_WORLD_POSITION_OFFSET)
    done(reed)

    cattail = material("M_Cattail")
    plug(node(cattail, unreal.MaterialExpressionConstant3Vector, -400, -80, constant=unreal.LinearColor(0.085, 0.038, 0.018, 1.0)), P.MP_BASE_COLOR)
    number(cattail, 0.94, P.MP_ROUGHNESS, 40)
    number(cattail, 0.12, P.MP_SPECULAR, 100)
    done(cattail)

    # Drifting sunlit autumn leaves (GPU swirling breeze motion + warm backlit SSS)
    fleaf = material("M_FallingLeaf", shading_model=unreal.MaterialShadingModel.MSM_TWO_SIDED_FOLIAGE, two_sided=True)
    fl_wp = node(fleaf, unreal.MaterialExpressionWorldPosition, -900, -180)
    fl_col = code(fleaf, """
float h = frac(sin(dot(floor(Wp.xy / 35.0), float2(12.9898, 78.233))) * 43758.5453);
float3 crimson = float3(0.58, 0.08, 0.02);
float3 amber = float3(0.68, 0.28, 0.03);
float3 gold = float3(0.76, 0.52, 0.05);
return h < 0.35 ? lerp(crimson, amber, h / 0.35) : lerp(amber, gold, (h - 0.35) / 0.65);
""", {"Wp": (fl_wp, "")}, 3, -150)
    plug(fl_col, P.MP_BASE_COLOR)
    plug(code(fleaf, "return C * float3(1.6, 1.3, 0.6);", {"C": (fl_col, "")}, 3, -10), P.MP_SUBSURFACE_COLOR)
    number(fleaf, 0.50, P.MP_ROUGHNESS, 90)
    plug(code(fleaf, """
float ph = Wp.x * 0.017 + Wp.y * 0.023 + Wp.z * 0.013;
float t = Time * 0.85 + ph;
float driftX = sin(t) * 48.0 + sin(t * 2.1 + ph) * 18.0;
float driftY = cos(t * 0.78 + ph) * 42.0;
float driftZ = sin(t * 1.15) * 28.0;
return float3(driftX, driftY, driftZ);
""", {
        "Time": (node(fleaf, unreal.MaterialExpressionTime, -900, 180), ""),
        "Wp": (fl_wp, ""),
    }, 3, 200), P.MP_WORLD_POSITION_OFFSET)
    done(fleaf)

    # Crisp tour-white dimpled golf ball shader
    gball = material("M_GolfBall", tangent_space_normal=False)
    gb_wp = node(gball, unreal.MaterialExpressionWorldPosition, -900, -140)
    gb_wn = node(gball, unreal.MaterialExpressionVertexNormalWS, -900, -20)
    plug(node(gball, unreal.MaterialExpressionConstant3Vector, -400, -180, constant=unreal.LinearColor(0.95, 0.95, 0.93, 1.0)), P.MP_BASE_COLOR)
    gb_n = code(gball, """
float3 p = Wp * 2.6;
float d = sin(p.x) * sin(p.y) * sin(p.z);
float3 grad = float3(cos(p.x)*sin(p.y)*sin(p.z), sin(p.x)*cos(p.y)*sin(p.z), sin(p.x)*sin(p.y)*cos(p.z));
return normalize(Wn + grad * 0.14);
""", {"Wp": (gb_wp, ""), "Wn": (gb_wn, "")}, 3, 40)
    plug(gb_n, P.MP_NORMAL)
    number(gball, 0.16, P.MP_ROUGHNESS, 140)
    number(gball, 0.88, P.MP_SPECULAR, 200)
    done(gball)


# ---------------------------------------------------------------------------
# Meshes
# ---------------------------------------------------------------------------
def meshes(tex, parents):
    rebuild_all = os.environ.get("HQ_REBUILD_ALL") == "1"
    dress = {}
    for name, spec in MANIFEST["meshes"].items():
        target = "%s/Meshes/SM_%s" % (SW, name)
        if not rebuild_all and assets.does_asset_exist(target):
            continue
        raw = "%s/Raw/%s" % (SW, name)
        bring_in(spec["file"], raw, None)
        found = [a for a in (unreal.load_asset(p) for p in assets.list_assets(raw, True, False)) if isinstance(a, unreal.StaticMesh)]
        if len(found) != 1:
            raise RuntimeError("%s: %d meshes came out of %s" % (name, len(found), spec["file"]))
        target = "%s/Meshes/SM_%s" % (SW, name)
        mesh = assets.duplicate_asset(found[0].get_path_name(), target)
        slots = [str(s.get_editor_property("material_slot_name")) for s in mesh.get_editor_property("static_materials")]
        for index, slot in enumerate(slots):
            part = next((s for s in spec["slots"] if s["slot"] == slot), spec["slots"][min(index, len(spec["slots"]) - 1)])
            key = (part["kind"], part["albedo"], part["normal"])
            if key not in dress:
                if part["kind"] == "grass":
                    dress[key] = parents["grass"]
                else:
                    mi = tools.create_asset("MI_" + part["slot"], SW + "/Meshes", unreal.MaterialInstanceConstant, unreal.MaterialInstanceConstantFactoryNew())
                    edit.set_material_instance_parent(mi, parents[part["kind"]])
                    edit.set_material_instance_texture_parameter_value(mi, "Albedo", tex[part["albedo"]])
                    if part["normal"]:
                        edit.set_material_instance_texture_parameter_value(mi, "Normal", tex[part["normal"]])
                    compiled(edit.update_material_instance, mi)
                    assets.save_loaded_asset(mi)
                    dress[key] = mi
            mesh.set_material(index, dress[key])
        try:
            nanite = mesh.get_editor_property("nanite_settings")
            nanite.set_editor_property("enabled", True)
            try:
                nanite.set_editor_property("preserve_area", True)
            except Exception:
                nanite.set_editor_property("shape_preservation", unreal.NaniteShapePreservation.PRESERVE_AREA)
            # (setting the property builds the mesh anew; the editor's subsystem for it is not there in a commandlet)
            mesh.set_editor_property("nanite_settings", nanite)
        except Exception as e:
            unreal.log_warning("[HQ] Nanite is not on for %s: %s" % (name, e))
        assets.save_loaded_asset(mesh)
        say("mesh %s (%d parts)" % (name, len(slots)))
    assets.delete_directory(SW + "/Raw")


def main():
    if os.environ.get("HQ_REBUILD_ALL") == "1":
        for name in ("M_Ground", "M_Leaf", "M_Wood", "M_Grass", "M_White", "M_Flag", "M_Cup", "M_Water", "M_Rock", "M_TeeMarker", "M_Pole", "M_Bronze", "M_Timber", "M_DarkTimber", "M_Plaque", "M_RedPaint", "M_YellowPaint", "M_SlateRoof", "M_Reed", "M_Cattail", "M_FallingLeaf", "M_GolfBall"):
            if assets.does_asset_exist("%s/%s" % (SW, name)):
                assets.delete_asset("%s/%s" % (SW, name))
        for folder in ("Meshes", "Raw", "Textures"):
            if assets.does_directory_exist("%s/%s" % (SW, folder)):
                assets.delete_directory("%s/%s" % (SW, folder))
    tex = pictures()
    parents = plants(tex)
    plain("M_White", (0.86, 0.86, 0.84), 0.35)
    course_details(tex)
    plain("M_Cup", (0.004, 0.004, 0.004), 0.95)
    water()
    meshes(tex, parents)
    ground(tex)  # last: its file is what says that all of this is in place
    say("DONE")


main()
