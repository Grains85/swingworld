# Makes everything under /Game/SW: imports the meshes and pictures in unreal/SourceAssets and builds
# the materials. Run by `npm run hq:setup`; it can be run again at any time and starts from scratch.
# (Your own trees in /Game/SW/Own are left alone.)
import json
import glob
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
    MANIFEST["textures"]["T_Sward"] = {"kind": "packed", "file": "../Saved/Setup/T_Sward.tga"}
    MANIFEST["textures"]["T_CutNap"] = {"kind": "packed", "file": "../Saved/Setup/T_CutNap.tga"}
    for name, t in MANIFEST["textures"].items():
        asset_path = "%s/Textures/%s" % (SW, name)
        if not rebuild_all and name not in ("T_CutNap", "T_Sward") and assets.does_asset_exist(asset_path):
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
        elif kind == "leaf":
            # Crisp high-res foliage: BC7 avoids DXT5 blocky artifacts, trilinear + sharpen mips keep
            # distant canopies crisp, and alpha_coverage_thresholds preserves lush silhouette coverage across mips.
            tex.set_editor_property("compression_settings", C.TC_BC7)
            tex.set_editor_property("mip_gen_settings", unreal.TextureMipGenSettings.TMGS_SHARPEN1)
            tex.set_editor_property("filter", unreal.TextureFilter.TF_TRILINEAR)
            try:
                tex.set_editor_property("alpha_coverage_thresholds", unreal.Vector4(0.0, 0.0, 0.0, 0.33 if name == "T_fescue_tuft_A" else 0.44))
            except Exception as e:
                unreal.log_warning("[HQ] alpha_coverage_thresholds unavailable for %s: %s" % (name, e))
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
float greenWarp = sin(xz.x * 0.21 + xz.y * 0.17) * 0.042 + cos(xz.x * 0.37 - xz.y * 0.29) * 0.026 + wander * 0.038;
float wGreen = 1.0 - smoothstep(0.955, 1.015, green + greenWarp);
float wFringe = 1.0 - smoothstep(1.0 + Fringe - 0.02, 1.0 + Fringe + 0.02, green);
float wTee = 1.0 - smoothstep(-0.08, 0.08, tee + wander * 0.04);
float wFair = 1.0 - smoothstep(-0.24, 0.44, fairway + wander * 0.18);
float wSemi = 1.0 - smoothstep(0.95, 2.55, fairway + wander * 0.38);
float wSand = 1.0 - smoothstep(0.91, 1.00, bunker);
float wSandInnerWall = smoothstep(0.76, 0.99, bunker) * (1.0 - smoothstep(0.99, 1.005, bunker));
float wLip = (1.0 - smoothstep(1.00, 1.18, bunker)) * (1.0 - wSand);
float wWood = smoothstep(0.26, 0.76, shade + wander * 0.36) * (1.0 - wSemi) * (1.0 - wFringe) * (1.0 - wTee) * (1.0 - wFair) * (1.0 - wLip) * (1.0 - wSand);
float edgeWarp = sin(xz.x * 0.19 + xz.y * 0.14) * 3.1 + cos(xz.x * 0.43 - xz.y * 0.37) * 1.55 + wander * 5.4;
float fescuePatch = smoothstep(0.32, 0.84, 0.52 + 0.32 * sin(xz.x * 0.055 + xz.y * 0.042 + wander * 1.6) + 0.22 * cos(xz.x * 0.11 - xz.y * 0.085));
float wStraw = smoothstep(4.2, 14.5, fairway + edgeWarp * 0.65) * fescuePatch * (1.0 - wWood) * (1.0 - wTee) * (1.0 - wFair) * (1.0 - wSemi) * lerp(0.16, 0.72, FescueAmt);
float wHeather = smoothstep(0.18, 0.65, sin(xz.x * 0.27 - xz.y * 0.21 + wander * 2.4) * cos(xz.x * 0.33 + xz.y * 0.29)) * (1.0 - wFair) * (1.0 - wTee) * (1.0 - wGreen) * (1.0 - wSand) * (1.0 - wWood);
float mudVar = 0.05 + 0.11 * (0.5 + 0.5 * sin(xz.x * 0.23 - xz.y * 0.19 + wander * 2.2));
float wMud = (1.0 - smoothstep(0.96, 1.02 + mudVar, water + (fineW - 1.0) * 0.03)) * (1.0 - wTee) * (1.0 - wGreen);
float cartPath = sb.b;
float pathMask = (1.0 - wFair) * (1.0 - wGreen) * (1.0 - wSand) * (1.0 - wTee) * (1.0 - wMud);
float wPath = smoothstep(0.18, 0.50, cartPath) * pathMask;
float wPathEdge = smoothstep(0.05, 0.24, cartPath) * (1.0 - wPath) * pathMask;
float2 turned = float2(xz.x * 0.809 - xz.y * 0.588, xz.x * 0.588 + xz.y * 0.809);
float blend = smoothstep(0.32, 0.68, 0.5 + wander);
"""

GROUND_COLOUR = GROUND + """
#define MEAN(T) max(Texture2DSampleLevel(T, T##Sampler, float2(0.5, 0.5), 12).rgb, 0.004)
#define TWICE(T, s) (lerp(Texture2DSample(T, T##Sampler, xz / s).rgb, Texture2DSample(T, T##Sampler, turned / (s * 1.37)).rgb, blend))
float3 fw = TWICE(Fairway, 2.2) / MEAN(Fairway);
float3 fwMicro = Texture2DSample(Fairway, FairwaySampler, xz / 0.85).rgb / MEAN(Fairway);
float3 fwBlade = Texture2DSample(Fairway, FairwaySampler, turned / 0.36).rgb / MEAN(Fairway);
float3 rg = TWICE(Rough, 2.6) / MEAN(Rough);
float3 rgMicro = Texture2DSample(Rough, RoughSampler, xz / 1.05).rgb / MEAN(Rough);
float3 fs = TWICE(Fescue, 2.9) / MEAN(Fescue);
float3 fo = TWICE(Forest, 3.1);
float3 sd = TWICE(Sand, 2.0) / MEAN(Sand);
float3 sdFine = Texture2DSample(Sand, SandSampler, turned / 0.58).rgb / MEAN(Sand);
float isCoast = smoothstep(0.5, 1.5, CourseBiome) * (1.0 - smoothstep(1.5, 2.5, CourseBiome));
float isHeath = smoothstep(1.5, 2.05, CourseBiome) * (1.0 - smoothstep(2.25, 2.65, CourseBiome));
// Crisp championship mowing stripes (EA Sports PGA Tour / Augusta / Pebble Beach)
float2 along = float2(sin(Heading), -cos(Heading));
float2 across = float2(cos(Heading), sin(Heading));
float stripe = smoothstep(-0.14, 0.14, sin(dot(xz, across) * 0.78));
float swTeeMow = smoothstep(-0.14, 0.14, sin(dot(xz, across) * 1.45));
float fine = smoothstep(-0.16, 0.16, sin(dot(xz, along + across * 0.55) * 2.3));
float rake = 0.93 + 0.07 * sin(dot(xz, along * 0.7 + across * 0.7) * 12.0 + wander * 3.2);
// Natural championship emerald-olive golf turf (ZERO artificial neon-green carpet!)
float3 turfTex = fw * 0.45 + fwMicro * 0.35 + fwBlade * 0.20;
float3 roughTex = rg * 0.65 + rgMicro * 0.35;
// Per-course biome weights (0=parkland, 1=coastal/pirate, 2=heath/zombie, 3=enchanted/giant, 3.5=meadow/candy/horse, 4=scifi/robot)
float isEnchant = smoothstep(2.6, 2.95, CourseBiome) * (1.0 - smoothstep(3.15, 3.35, CourseBiome));
float isMeadow  = smoothstep(3.25, 3.45, CourseBiome) * (1.0 - smoothstep(3.65, 3.85, CourseBiome));
float isSciFi   = smoothstep(3.75, 3.95, CourseBiome) * (1.0 - smoothstep(4.2, 4.5, CourseBiome));

// GSPro/OPCD-grade warm sunlit olive-emerald rough + distinct darker first-cut + golden-ochre fescue edge!
float3 roughBase = lerp(float3(0.020, 0.056, 0.012), float3(0.028, 0.060, 0.015), Autumn);
roughBase = lerp(roughBase, float3(0.036, 0.060, 0.015), isCoast);
roughBase = lerp(roughBase, float3(0.022, 0.046, 0.015), isHeath);
roughBase = lerp(roughBase, float3(0.022, 0.056, 0.016), isEnchant);
roughBase = lerp(roughBase, float3(0.044, 0.072, 0.016), isMeadow);
roughBase = lerp(roughBase, float3(0.022, 0.042, 0.048), isSciFi);
float3 cRough = roughBase * lerp(float3(1, 1, 1), roughTex, 0.88);

// Warm golden-russet fescue & tawny pond/rough borders (matches GSPro Autumn Parkland & Ombergs!)
float3 cStraw = lerp(float3(0.105, 0.088, 0.026), float3(0.128, 0.078, 0.022), Autumn) * lerp(float3(1, 1, 1), fs, 0.86);
float3 heathSummer = lerp(float3(0.062, 0.086, 0.024), float3(0.132, 0.036, 0.142), isHeath);
float3 heathAutumn = lerp(float3(0.088, 0.076, 0.030), float3(0.122, 0.042, 0.076), isHeath);
float3 cHeather = lerp(heathSummer, heathAutumn, Autumn) * lerp(float3(1, 1, 1), fs, 0.78);

// Clearly distinct darker first-cut semi-rough collar framing every fairway & green
float3 cSemi = lerp(roughBase * 1.16, float3(0.028, 0.068, 0.015), 0.35) * lerp(float3(1, 1, 1), roughTex, 0.76);

// Rich organic macro grass variation + CRISP GSPro-grade mowing stripes (+-9% contrast!)
float midTurf = 0.96 + 0.08 * sin(xz.x * 0.31 - xz.y * 0.27 + wander * 1.4) * cos(xz.x * 0.22 + xz.y * 0.35);
float macroTurf = (0.88 + 0.22 * smoothstep(-0.55, 0.55, sin(xz.x * 0.062 + xz.y * 0.047) * cos(xz.x * 0.041 - xz.y * 0.068) + wander * 0.45)) * midTurf;
float3 stripeTint = lerp(float3(0.946, 0.955, 0.942), float3(1.054, 1.048, 1.022), stripe);

// Rich green fairway with per-course hue. The midday sun multiplies red by ~1.18x more than green,
// so red/green albedo above ~0.42 reads as a yellow cast on screen; keep luminance, not red, for brightness.
float3 fairBase = float3(0.030, 0.090, 0.018);
fairBase = lerp(fairBase, float3(0.040, 0.097, 0.018), isCoast);
fairBase = lerp(fairBase, float3(0.032, 0.080, 0.020), isHeath);
fairBase = lerp(fairBase, float3(0.036, 0.088, 0.020), isEnchant);
fairBase = lerp(fairBase, float3(0.040, 0.095, 0.018), isMeadow);
fairBase = lerp(fairBase, float3(0.030, 0.082, 0.046), isSciFi);
float3 fairAut = fairBase * float3(1.04, 0.96, 0.98);

// Directional terrain hillshade relief so fairway undulations & mounds read with real light & shade!
float hillShade = 0.76 + 0.38 * saturate(dot(Up, normalize(float3(0.46, -0.34, 0.82))));
float3 cFair = lerp(fairBase, fairAut, Autumn) * lerp(float3(1, 1, 1), turfTex, 0.84) * stripeTint * macroTurf * hillShade;
float3 cTee  = lerp(fairBase * 1.08, fairAut * 1.08, Autumn) * lerp(float3(1, 1, 1), fwMicro * 0.55 + fwBlade * 0.45, 0.74) * lerp(0.91, 1.09, swTeeMow) * hillShade;
float3 cGreen = lerp(float3(0.039, 0.114, 0.024), float3(0.040, 0.108, 0.023), Autumn) * lerp(float3(1, 1, 1), fwMicro * 0.5 + fwBlade * 0.5, 0.64) * lerp(0.94, 1.06, fine) * (0.95 + 0.10 * macroTurf) * hillShade;
// Deep mossy forest floor (Summer) & blazing crimson-copper-gold fallen maple/birch leaf carpet (Autumn)
float3 autumnLeaf = lerp(float3(0.068, 0.052, 0.028), float3(0.105, 0.074, 0.034), smoothstep(0.20, 0.80, 0.5 + wander));
float3 cWood = lerp(fo * float3(0.24, 0.42, 0.18), fo * autumnLeaf, Autumn);
// Warm crushed-granite gravel cart path
float3 cPath = float3(0.135, 0.118, 0.095) * lerp(float3(1, 1, 1), sd * 0.55 + sdFine * 0.45, 0.72) * lerp(0.94, 1.06, fine);
float3 cPathEdge = float3(0.062, 0.048, 0.028) * lerp(float3(1, 1, 1), roughTex, 0.65);
// Natural warm ivory-tan granular championship bunker sand (never blown-out flat white under midday sun!)
float sandRipple = 0.88 + 0.20 * sin(xz.x * 0.68 + xz.y * 0.54 + wander * 3.0);
float3 cSand = float3(0.235, 0.190, 0.128) * lerp(float3(1, 1, 1), sd * 0.40 + sdFine * 0.60, 0.94) * rake * sandRipple;
float3 cSandWall = float3(0.072, 0.054, 0.034) * lerp(float3(1, 1, 1), sd, 0.86);
// Organic sweeping coastal fescue & Scottish heather drifts
float isLushWorld = max(isEnchant, max(isMeadow, isSciFi)); float strawDrift = smoothstep(0.32, 0.80, 0.5 + 0.5 * sin(xz.x * 0.085 + wander * 2.1) * cos(xz.y * 0.078 - wander * 1.7)); float strawEdge = smoothstep(6.5, 18.0, fairway) * strawDrift * (0.16 + 0.28 * max(isHeath, Autumn)) * (1.0 - isLushWorld) * (1.0 - wWood) * (1.0 - wTee) * (1.0 - wFair) * (1.0 - wSemi); float strawBoost = saturate(wStraw * 0.72 * (1.0 - isLushWorld * 0.92) + strawEdge);
float heatherSweep = smoothstep(0.08, 0.58, 0.42 + 0.38 * sin(xz.x * 0.065 - xz.y * 0.052 + wander * 1.8) * cos(xz.x * 0.048 + xz.y * 0.072)) * (1.0 - wFair) * (1.0 - wTee) * (1.0 - wGreen) * (1.0 - wSand) * (1.0 - wSemi) * (1.0 - wWood * 0.6);
float wHeathFinal = lerp(wHeather * 0.42 * (1.0 - isLushWorld), saturate(max(wHeather, heatherSweep) * 0.88), isHeath);
float3 c = lerp(cRough, cStraw, strawBoost);
c = lerp(c, cHeather, wHeathFinal);
float3 cWoodLush = lerp(cWood, roughBase * 0.68, isLushWorld * 0.88); c = lerp(c, cWoodLush, wWood);
c = lerp(c, cSemi, wSemi);
c = lerp(c, cFair, wFair);
c = lerp(c, cFair * 0.90, wFringe);
float wTeeTight = smoothstep(0.20, 0.76, wTee);
float swTeeRing = smoothstep(0.14, 0.36, wTee) * (1.0 - wTeeTight);
c = lerp(c, cSemi * 0.82, swTeeRing * 0.45);
c = lerp(c, cTee * (1.10 + 0.09 * swTeeMow), wTeeTight);
c = lerp(c, cGreen, wGreen);
// Restrained organic tone variation (kills patchy blotchy noise!)
c *= 1.0 + clamp(wander, -0.35, 0.35) * lerp(0.18, 0.09, max(max(wFair, wGreen), wTee));
c *= lerp(1.0, 0.80, smoothstep(0.25, 0.85, shade) * (1.0 - wFair * 0.65));
float3 shoreCol = lerp(float3(0.105, 0.074, 0.038), float3(0.34, 0.28, 0.18) * lerp(float3(1,1,1), sd, 0.65), isCoast); c = lerp(c, shoreCol, wMud * lerp(0.85, 0.96, isCoast));
c = lerp(c, cSemi * 0.82, wLip * 0.88);
c = lerp(c, cRough * 0.86, wPathEdge * 0.35);
c = lerp(c, cRough * 0.80, wPath * 0.28);
c = lerp(c, lerp(cSand, cSandWall, wSandInnerWall * 0.82), wSand);
// Slope-dependent layered granite/slate cliff rock (coastal cliffs expose at ~26 deg, highlands at ~28 deg, alpine at ~32 deg)
float cliffStart = lerp(lerp(0.84, 0.56, isLushWorld), lerp(0.90, 0.88, isHeath), max(isCoast, isHeath));
float cliffFull = cliffStart - 0.26;
float cliffMask = smoothstep(cliffStart, cliffFull, saturate(Up.z)) * (1.0 - max(wFair, max(wGreen, max(wSand, wTee))));
float strata = 0.5 + 0.5 * sin(xz.x * 0.16 + xz.y * 0.12 + sin(xz.x * 0.045) * 3.2 + wander * 2.2);
float fineRock = 0.5 + 0.5 * sin(xz.x * 0.85 - xz.y * 0.72 + strata * 2.5);
float3 rockDark = lerp(float3(0.034, 0.036, 0.040), float3(0.042, 0.038, 0.044), isHeath);
float3 rockWarm = lerp(float3(0.096, 0.088, 0.076), float3(0.088, 0.076, 0.068), isCoast);
float3 cliffCol = lerp(rockDark, rockWarm, strata * 0.68 + fineRock * 0.22);
c = lerp(c, cliffCol, cliffMask * 0.94);
// Painterly animated fantasy golf turf (CourseBiome >= 4.5 -> Tecknat / Cartoon style, Kena / Pixar quality — ZERO neon lime!)
float isCartoon = smoothstep(4.2, 4.8, CourseBiome);
if (isCartoon > 0.01)
{
    float2 acrossC = float2(cos(Heading), sin(Heading));
    float stripeC = smoothstep(-0.16, 0.16, sin(dot(xz, acrossC) * 0.56));
    float brush = smoothstep(0.18, 0.82, 0.5 + wander * 0.65);
    float fineBrush = 0.5 + 0.5 * sin(xz.x * 0.42 + xz.y * 0.35 + wander * 2.4);
    float3 cFairA = lerp(float3(0.048, 0.195, 0.044), float3(0.088, 0.190, 0.042), Autumn);
    float3 cFairB = lerp(float3(0.132, 0.365, 0.072), float3(0.158, 0.325, 0.062), Autumn);
    float3 cFairC = lerp(cFairA, cFairB, stripeC * 0.78 + brush * 0.22);
    float3 cGreenC = lerp(float3(0.088, 0.315, 0.070), float3(0.145, 0.395, 0.088), stripeC * 0.55 + brush * 0.25);
    float3 cRoughC = lerp(float3(0.105, 0.430, 0.082), float3(0.175, 0.365, 0.072), Autumn);
    cRoughC = lerp(cRoughC, float3(0.178, 0.545, 0.108), smoothstep(0.22, 0.78, brush));
    float3 cWoodC = lerp(float3(0.085, 0.375, 0.075), float3(0.42, 0.22, 0.055), Autumn) * lerp(0.92, 1.12, brush);
    float3 cSandC = float3(0.68, 0.58, 0.35) * lerp(0.96, 1.04, brush);
    float3 cSandWallC = float3(0.58, 0.47, 0.27) * lerp(0.96, 1.04, brush);
    float3 cPathC = float3(0.38, 0.35, 0.31) * lerp(0.90, 1.08, brush);
    float3 cCliffC = lerp(float3(0.14, 0.17, 0.16), float3(0.24, 0.28, 0.22), strata * 0.7 + fineBrush * 0.3);
    float3 cc = cRoughC;
    cc = lerp(cc, cWoodC, wWood);
    cc = lerp(cc, lerp(cRoughC, cFairC, 0.55), wSemi);
    cc = lerp(cc, cFairC, wFair);
    float swTeeRingC = smoothstep(0.06, 0.36, wTee) * (1.0 - smoothstep(0.68, 0.96, wTee));
    cc = lerp(cc, cFairA * 0.84, swTeeRingC * 0.55);
    cc = lerp(cc, lerp(cFairB, cGreenC, 0.50) * 1.14, wTee);
    cc = lerp(cc, cGreenC, wGreen);
    cc = lerp(cc, cRoughC * 0.96, wLip * 0.12);
    cc = lerp(cc, lerp(cSandC, cSandWallC, wSandInnerWall * 0.86), wSand);
    cc = lerp(cc, cPathC, wPath);
    cc = lerp(cc, cCliffC, cliffMask * 0.92);
    c = lerp(c, cc, isCartoon);
}

// Pass 3 (Claude Sonnet 5.6): Multi-scale photographic Scottish Heathland, Autumn Ridge rough & crisp recessed GSPro bunkers!
{
    #define SW_N(P) (lerp(lerp(frac(sin(dot(floor(P), float2(127.1, 311.7))) * 43758.5453), frac(sin(dot(floor(P) + float2(1.0, 0.0), float2(127.1, 311.7))) * 43758.5453), frac(P).x * frac(P).x * (3.0 - 2.0 * frac(P).x)), lerp(frac(sin(dot(floor(P) + float2(0.0, 1.0), float2(127.1, 311.7))) * 43758.5453), frac(sin(dot(floor(P) + float2(1.0, 1.0), float2(127.1, 311.7))) * 43758.5453), frac(P).x * frac(P).x * (3.0 - 2.0 * frac(P).x)), frac(P).y * frac(P).y * (3.0 - 2.0 * frac(P).y)))
    float swPx = max(length(ddx(xz)), length(ddy(xz)));
    float swFadeTuft = saturate(1.5 - swPx * 3.0);
    float swFadeFine = saturate(1.5 - swPx * 14.0);
    float2 swWarp = float2(SW_N(xz / 17.0), SW_N(xz / 17.0 + 41.7)) - 0.5;
    float swMacro = SW_N(xz / 43.0 + swWarp * 1.3);
    float swDrift = SW_N(float2(dot(xz, float2(0.80, 0.60)) / 19.0, dot(xz, float2(-0.60, 0.80)) / 7.0) + swWarp * 2.0);
    float swPatch = SW_N(xz / 5.3 + swWarp * 3.0 + 13.1);
    float swClump = lerp(0.5, SW_N(xz / 0.85 + 7.3), saturate(1.5 - swPx * 1.2));
    float swTuft = lerp(0.5, SW_N(xz / 0.23), swFadeTuft);
    float swFine = lerp(0.5, SW_N(xz / 0.055), swFadeFine);

    float swHeath = isHeath * (1.0 - isCartoon);
    float swAut = saturate(Autumn) * (1.0 - swHeath) * (1.0 - isCartoon);
    float swReal = 1.0 - isCartoon;
    float swKeep = max(max(max(wGreen, wFringe), max(wTee, wFair)), max(wSemi, wSand));
    swKeep = max(swKeep, max(max(wPath, wPathEdge), wWood));
    // v8: same clean-surface mask as PlaceGrass (tee + surround, fairway, first cut, green + fringe, bunker lip)
    swKeep = max(swKeep, 1.0 - smoothstep(2.35, 2.60, tee));
    swKeep = max(swKeep, 1.0 - smoothstep(2.45, 2.70, fairway));
    swKeep = max(swKeep, 1.0 - smoothstep(1.10 + Fringe, 1.16 + Fringe * 1.25, green));
    swKeep = max(swKeep, 1.0 - smoothstep(1.18, 1.30, bunker));
    float swRough = 1.0 - saturate(swKeep);

    // Old Heath: rich Scottish highland emerald-olive turf, golden fescue drifts, muted plum heather, sandy pine soil & granite slopes
    float3 swH = lerp(float3(0.018, 0.048, 0.013), float3(0.054, 0.095, 0.022), smoothstep(0.20, 0.78, swMacro * 0.6 + swPatch * 0.4));
    float swGold = smoothstep(0.46, 0.74, swDrift + (swClump - 0.5) * 0.35 + saturate(wStraw) * 0.28);
    swH = lerp(swH, lerp(float3(0.115, 0.098, 0.028), float3(0.205, 0.165, 0.048), swTuft), swGold * 0.62);
    float swPlum = saturate(wHeather) * smoothstep(0.36, 0.72, swPatch + (swClump - 0.5) * 0.5);
    swH = lerp(swH, lerp(float3(0.078, 0.038, 0.048), float3(0.135, 0.068, 0.082), swTuft), swPlum * 0.70);
    float swSandy = smoothstep(0.68, 0.85, SW_N(xz / 2.7 + 91.0) * 0.7 + swClump * 0.3);
    swH = lerp(swH, lerp(float3(0.145, 0.092, 0.042), float3(0.280, 0.200, 0.105), swFine), swSandy * 0.48);
    swH = lerp(swH, float3(0.055, 0.038, 0.022), saturate(wMud) * 0.55);

    // Autumn Ridge: rich olive-green rough with organic warm dry-grass ground matching 3D fescue bands (pond rim, fairway-to-forest band, bank drifts), zero orange paint blobs, warm wet brown mud rim
    float swBandWarp = sin(xz.x * 0.16 + xz.y * 0.13) * 1.85 + cos(xz.x * 0.34 - xz.y * 0.29) * 0.95;
    float swEdgeFw = fairway + swBandWarp * 0.75;
    float swBandStrip = smoothstep(3.0, 5.8, swEdgeFw) * (1.0 - smoothstep(10.5, 16.5, swEdgeFw) * 0.45);
    float swPondBed = (1.0 - smoothstep(1.02, 1.48 + swBandWarp * 0.06, water)) * (1.0 - wTee);
    // v8: ground under the rough fields = dry straw in the same noise fields as the 3D fescue,
    // so 5-20 m fields read all the way to the horizon (never a thin strip along the first cut)
    float swFBig = SW_N((xz + swWarp * 5.0) / 13.0) * 0.65 + SW_N((xz + swWarp * 5.0) / 6.5 + 11.0) * 0.35;
    float swFSmall = SW_N((xz + swWarp * 5.0) / 2.3 + float2(5.0, 2.0));
    float swFieldM = max(smoothstep(0.30, 0.46, swFBig), smoothstep(0.55, 0.68, swFSmall) * 0.85);
    float swFieldIn = smoothstep(2.7, 5.2, fairway + swBandWarp * 0.6);
    float swPondFld = (1.0 - smoothstep(1.05, 1.9, water)) * smoothstep(1.02, 1.18, water) * (1.0 - wTee);
    float swFescueBand = saturate(max(swFieldIn * swFieldM, swPondFld));
    float3 swLawnRough = lerp(float3(0.030, 0.064, 0.016), float3(0.048, 0.076, 0.020), swMacro);
    float3 swDryGrass  = lerp(float3(0.046, 0.062, 0.020), float3(0.096, 0.080, 0.028), smoothstep(0.22, 0.78, swDrift * 0.55 + swClump * 0.45)); // A: olive/ochre, not yellow sand
    float3 swA = lerp(swLawnRough, swDryGrass, swFescueBand * 0.58);
    // v8: forest floor leaf litter driven by canopy (shade), soft-edged, ochre/copper leaves over soil
    float swCanopy = smoothstep(0.42, 0.86, shade + wander * 0.22) * wWood * (1.0 - wLip) * (1.0 - wSemi) * (1.0 - wFair) * (1.0 - wTee) * (1.0 - wGreen);
    float swLitterN = SW_N(xz / 1.6 + swWarp * 2.0) * 0.55 + SW_N(xz / 0.45 + 3.7) * 0.45;
    float swLitter = swCanopy * smoothstep(0.28, 0.70, swLitterN * 0.7 + swPatch * 0.3);
    float3 swLeafLitter = lerp(float3(0.150, 0.092, 0.034), float3(0.235, 0.140, 0.048), swLitterN);
    swLeafLitter = lerp(swLeafLitter, float3(0.175, 0.070, 0.026), smoothstep(0.62, 0.85, SW_N(xz / 0.9 + 17.0)));
    float3 swSoilC = lerp(float3(0.070, 0.052, 0.030), float3(0.100, 0.074, 0.040), swFine);
    // v8: soft leaf litter and soil only under the canopy (wWood), never on short grass
    float swShort = max(max(wTee, wFair), max(wGreen, wSemi));
    swShort = max(swShort, 1.0 - smoothstep(2.35, 2.60, tee));
    swShort = max(swShort, 1.0 - smoothstep(2.45, 2.70, fairway));
    swLitter *= (1.0 - swShort);
    swCanopy *= (1.0 - swShort);
    swA = lerp(swA, swSoilC, swCanopy * 0.28);
    swA = lerp(swA, swLeafLitter, swLitter * 0.42);
    // Warm wet brown mud pond rim (0.3-1.0 m variable width, warm earthen brown instead of dark charcoal/grey)
    swA = lerp(swA, lerp(float3(0.105, 0.072, 0.036), float3(0.155, 0.108, 0.054), swClump), saturate(wMud) * 0.85);

    float3 swGround = lerp(swH, swA, swAut);
    swGround *= lerp(0.72, 1.26, swClump * 0.45 + swTuft * 0.35 + swFine * 0.20);

    // Steep faces on Heath: broken sandy earth then weathered granite bedrock
    float swSlope = 1.0 - saturate(normalize(Up).z) + (swPatch - 0.5) * 0.08;
    float swScarp = smoothstep(0.10, 0.22, swSlope);
    float swRock = smoothstep(0.20, 0.34, swSlope);
    float3 swSoil = lerp(float3(0.175, 0.120, 0.062), float3(0.320, 0.240, 0.135), swTuft);
    float3 swStone = lerp(float3(0.080, 0.076, 0.070), float3(0.220, 0.205, 0.182), SW_N(xz / 1.4 + swWarp * 4.0) * 0.7 + swFine * 0.3);
    swGround = lerp(swGround, swSoil, swScarp * smoothstep(0.35, 0.65, swClump) * swHeath * 0.80);
    swGround = lerp(swGround, swStone, swRock * swHeath * 0.88);

    c = lerp(c, swGround, swRough * max(swHeath, swAut));


    // STEP 1b: far canopy ground, levelled directly. canopy = lerp(mean, texture, k)
    float2 cP = float2(xz.y, -xz.x);
    float2 cWarp = float2(SW_N(cP / 7.0 + 2.3), SW_N(cP / 7.0 + 9.1)) - 0.5;
    float2 cQ = cP + cWarp * 2.2;
    float cPx = swPx;
    // stretched noise sampled at two directions +-35 deg, stretch ratio 2.2:1
    float cA1 = 0.6109, cA2 = -0.6109;
    float2 cR1 = float2(cQ.x * cos(cA1) - cQ.y * sin(cA1), cQ.x * sin(cA1) + cQ.y * cos(cA1));
    float2 cR2 = float2(cQ.x * cos(cA2) - cQ.y * sin(cA2), cQ.x * sin(cA2) + cQ.y * cos(cA2));
    float cNearW = saturate(1.0 - cPx / 0.30);
    float cNn = (SW_N(float2(cR1.x / 1.76, cR1.y / 0.8) + 6.6) + SW_N(float2(cR2.x / 1.76, cR2.y / 0.8) + 21.3)) * 0.5;
    float cNf = (SW_N(float2(cR1.x / 9.0, cR1.y / 4.1) + 3.1) + SW_N(float2(cR2.x / 9.0, cR2.y / 4.1) + 17.9)) * 0.5;
    float cN03 = SW_N(cQ / 0.45 + 1.7);
    float cN1 = SW_N(cQ / 1.0 + 4.2);
    float cN10 = SW_N(cQ / 10.0 + 8.4);
    float cFade03 = saturate(1.0 - cPx / 0.22);
    float cMid = cNn * 0.55 + cN1 * 0.45;
    float cVar = (cN03 - 0.5) * 0.62 * cFade03
               + (cMid - 0.5) * 0.62 * (1.0 + 0.7 * (1.0 - cFade03))
               + (cNf - 0.5) * 0.46 * (1.0 - cNearW * 0.5)
               + (cN10 - 0.5) * 0.26;
    float cH = saturate(0.5 + (cMid - 0.5) * 1.3 + (cN03 - 0.5) * 0.5 * cFade03 + (cNf - 0.5) * 0.5);
    float cPatch = SW_N(cQ / 13.0 + 12.0) * 0.7 + SW_N(cQ / 8.0 + 15.0) * 0.3;
    float3 cMean = float3(0.094, 0.074, 0.0185);
    float3 cGreenM = float3(0.066, 0.089, 0.020);
    float cGreenMix = smoothstep(0.42, 0.60, cPatch) * 0.23;
    cMean = lerp(cMean, cGreenM, cGreenMix);
    float3 cTex = cMean * (0.45 + 1.15 * cH);
    cTex *= 1.0 + cVar * 0.9;
    float2 cSun = normalize(float2(0.6, 0.8));
    float cHs = SW_N((cQ + cSun * 0.45) / 1.0 + 4.2);
    float cShadow = saturate((cHs - cN1) * 2.0);
    cTex *= lerp(1.0, 0.80, cShadow * CanopyRelief);
    float k = saturate(CanopyContrast * 0.85);
    float3 cCan = lerp(cMean, cTex, k);
    cCan = clamp(cCan, cMean * 0.35, cMean * 1.45);
    cCan *= CanopyGain;
    float cEdge = fairway + (SW_N(cP / 3.0 + 5.5) - 0.5) * 0.30;
    float cCover = smoothstep(0.0, 0.4, cEdge) * 0.45 + smoothstep(0.4, 1.2, cEdge) * 0.35 + smoothstep(1.2, 2.0, cEdge) * 0.20;
    float cClean = max(max(wTee, wGreen), max(wSand, max(wPath, 1.0 - smoothstep(0.99, 1.02, water))));
    cClean = max(cClean, 1.0 - smoothstep(2.2, 2.6, tee));
    cClean = max(cClean, 1.0 - smoothstep(1.12, 1.25, green));
    // bank at the water: canopy runs to the waterline
    float cBank = (1.0 - smoothstep(1.02, 1.9, water)) * (1.0 - wTee);
    cCover = max(cCover, cBank);
    float cOn = swAut * (1.0 - saturate(cClean)) * saturate(cCover) * CanopyOn; // v12: canopy off by default, ground = v9_e
    c = lerp(c, cCan, cOn);
    // dark wet edge and stones at the waterline
    float cWetN = SW_N(cP / 0.6 + 31.0);
    float cWet = CanopyOn * smoothstep(0.985, 1.015, water) * (1.0 - smoothstep(1.03 + cWetN * 0.05, 1.12 + cWetN * 0.08, water)) * swAut * (1.0 - wTee);
    c = lerp(c, float3(0.030, 0.028, 0.016), cWet * 0.85);
    float cStoneN = SW_N(cP / 0.22 + 41.0) * 0.6 + SW_N(cP / 0.5 + 43.0) * 0.4;
    float cStoneBand = smoothstep(1.0, 1.04, water) * (1.0 - smoothstep(1.10, 1.32, water));
    float cStone = CanopyOn * smoothstep(0.62, 0.70, cStoneN) * cStoneBand * swAut * (1.0 - wTee) * saturate(1.0 - cPx * 2.0);
    float3 cStoneC = lerp(float3(0.070, 0.068, 0.060), float3(0.20, 0.19, 0.17), SW_N(cP / 0.3 + 47.0));
    c = lerp(c, cStoneC, cStone * 0.85);
    // =====================================================================
    // v12 p5 colour calibration (Autumn Ridge h1, midday tee, exposure locked EV 0.34)
    // Measured: linear albedo 0.18 grey displays sRGB (186,173,164) = linear (0.491,0.418,0.371).
    // Midday tee light multiplies albedo by about (2.73, 2.32, 2.06) per channel.
    // Inverse: albedo_linear = lin(target_sRGB) / (2.73, 2.32, 2.06).
    // Linear albedos for the autumn rough (texture normalised by its mean). Green leads, as on main;
    // dry olive and ochre are drifts. R close to G shows as brown under this light.
    //   mostly  rich green  (0.034, 0.072, 0.017)
    //   drifts  dry olive   (0.058, 0.076, 0.020)
    //   accents ochre       (0.090, 0.074, 0.021)
    //   rare    thatch      (0.041, 0.031, 0.012)
    // AHqWorld::PlaceGrass repeats these colours, thresholds and noise: change both together.
    // Tufts: ground colour at the root x 1.12, tips at most x 1.35, atlas as luminance only.
    // Use this table for the other 13 courses.
    // =====================================================================
    float2 p5Dir = float2(0.80, 0.60);
    float2 p5Along = float2(-0.60, 0.80);
    float p5Clump = SW_N(xz / 0.8 + 3.3) * 0.6 + SW_N(xz / 0.4 + 8.1) * 0.4;
    float p5Patch = SW_N(xz / 5.0 + 14.2) * 0.65 + SW_N(xz / 3.4 + 2.7) * 0.35;
    float p5Drift = SW_N(float2(dot(xz, p5Dir) / 6.0, dot(xz, p5Along) / 18.0) + 5.5);
    float p5Sel = saturate(p5Patch * 0.6 + p5Drift * 0.4);
    float3 p5Liv = float3(0.034, 0.072, 0.017);
    float3 p5Dry = float3(0.058, 0.076, 0.020);
    float3 p5Och = ReferenceTurf > 0.5 ? float3(0.060, 0.072, 0.022) : float3(0.090, 0.074, 0.021);
    float3 p5Tha = float3(0.041, 0.031, 0.012);
    // wide smooth transitions
    float3 p5Pal = p5Liv;
    p5Pal = lerp(p5Pal, p5Dry, smoothstep(0.42, 0.62, p5Sel));
    p5Pal = lerp(p5Pal, p5Och, smoothstep(0.56, 0.76, p5Sel) * 0.8);
    p5Pal = lerp(p5Pal, p5Tha, smoothstep(0.90, 0.99, p5Sel) * 0.6);
    float p5Lum = dot(roughTex, float3(0.299, 0.587, 0.114));
    p5Pal *= lerp(1.0, p5Lum, ReferenceTurf > 0.5 ? 0.30 : 0.55);
    // strong contrast only at the 0.3-1.2 m clump scale
    p5Pal *= 1.0 + (p5Clump - 0.5) * 0.40;
    // first 2-4 m beyond the first cut: mostly olive green, irregular boundary
    float p5CutN = (SW_N(xz / 4.0 + 6.0) - 0.5) * 3.0;
    float p5NearCut = 1.0 - smoothstep(2.0, 4.5, fairway - 3.0 - p5CutN);
    p5Pal = lerp(p5Pal, p5Liv * lerp(1.0, p5Lum, 0.5), p5NearCut * 0.8);
    // near trees: thatch, softly
    float p5Tree = smoothstep(0.35, 0.75, shade);
    p5Pal = lerp(p5Pal, p5Tha * 1.15, p5Tree * 0.35);
    // near water: olive green
    float p5Water = (1.0 - smoothstep(1.30, 1.75, water)) * smoothstep(1.04, 1.14, water);
    p5Pal = lerp(p5Pal, p5Liv, p5Water * 0.7);
    float uEdge = fairway + (SW_N(xz / 3.0 + 5.5) - 0.5) * 1.2;
    float uRough = smoothstep(2.4, 3.6, uEdge) * swAut;
    uRough *= smoothstep(1.30, 1.55, bunker) * smoothstep(1.14 + Fringe * 1.25, 1.30 + Fringe * 1.25, green) * smoothstep(2.6, 3.2, tee);
    uRough *= smoothstep(1.02, 1.10, water) * (1.0 - wPath);
    c = lerp(c, p5Pal, uRough);

    // Warm granular ivory-tan championship bunker sand (zero white plaster, zero moulded inner rim, zero dark halo!)
    float swRake = (SW_N(xz / 0.07 + 2.0) - 0.5) * 0.9 * saturate(1.0 - swPx * 10.0);
    float swSandMacro = 0.91 + 0.16 * (swPatch * 0.55 + swClump * 0.45);
    float3 swSandCol = float3(0.470, 0.405, 0.295) * swSandMacro * (0.90 + 0.13 * swFine + 0.05 * swRake);
    float3 swWallCol = float3(0.25, 0.195, 0.128) * lerp(0.90, 1.08, swTuft);
    float swSoftEdge = smoothstep(0.986, 1.004, bunker + (swPatch - 0.5) * 0.008);
    c = lerp(c, lerp(swSandCol, swWallCol, saturate(wSandInnerWall) * 0.58), (1.0 - swSoftEdge) * swReal);
    // v8: thin contact shade only where the raw bunker value is really at the sand edge (no warp, no seam)
    float swContact = smoothstep(0.975, 1.0, bunker) * (1.0 - smoothstep(1.0, 1.035, bunker));
    c = lerp(c, c * 0.62, swContact * 0.55 * swReal);
    if (ReferenceTurf > 0.5)
    {
        // Preserve the leaf bed underneath canopy shade instead of
        // applying the open rough palette continuously through the trees.
        c = lerp(c, cWood, wWood * uRough * 0.68);
        // World-space moisture streaks and wear follow the cut. Suppress subpixel detail at distance.
        float drift = SW_N(xz / float2(4.5, 11.0) + 1.7) - 0.5;
        float nap = (SW_N(xz / 0.31) - 0.5) * saturate(1.0 - swPx * 4.0);
        float turf = saturate(wFair + wTee + wGreen + wFringe) * (1.0 - wSand);
        float3 pigment = lerp(float3(0.69,0.83,0.94), float3(1.0,0.98,0.87), 0.5 + drift);
        c *= lerp(1.0, pigment * (1.0 + 0.24 * nap), turf);
        float lip = smoothstep(0.895, 0.995, bunker) * (1.0 - smoothstep(1.0, 1.06, bunker));
        float furrows = sin(74.0 * (xz.x + 0.14 * sin(xz.y * 1.8))) * saturate(1.0 - swPx * 24.0);
        c *= 1.0 - lip * (0.25 + 0.27 * nap) + wSand * (0.046 * furrows + 0.16 * drift);
    }
    #undef SW_N
}
return c;
"""

# Single terrain pass for the autumn pilot. All bands sample the same
# unwarped bunker contour as the sculpted course. Match the filter footprint
# to the camera so the narrow cut face disappears smoothly at distance.
PARKLAND_COLOUR = GROUND + """
#define REL(T,U) (Texture2DSample(T, T##Sampler, U).rgb / max(0.005, Texture2DSampleLevel(T, T##Sampler, float2(0.5,0.5),12).rgb))
float2 across = float2(cos(Heading), sin(Heading));
float2 along = float2(-across.y, across.x);
float2 cut = float2(dot(xz, across), dot(xz, along));
// Bake normal and reflectance together so the lit ridge tracks the
// blade. Mips converge to the measured mean, preserving distant tones.
float3 clipped = Texture2DSample(CutNap,CutNapSampler,cut).rgb;
float bladeTone = clipped.b * (255.0/152.27);
float3 blades = bladeTone.xxx;
float3 nap = 0.82 + 0.18 * REL(Fairway, turned / 2.7);
float3 wear = REL(Rough, cut / float2(7.5,17.0));
float3 wild = REL(Rough, xz / 1.8);
float3 tufts = REL(Fescue, turned / 0.72);
float3 grit = REL(Sand, turned / 0.47);
float3 dune = REL(Sand, xz / 3.8);
float stripe = smoothstep(-0.15,0.15,sin(cut.x * 0.78 + 0.04 * wander));
float crossCut = sin(cut.y * 1.5 + cut.x * 0.28);
float3 colour;
// SurfaceB alpha stores the same dry fraction as the 3D grass (MeadowColour).
float dry = smoothstep(2.0,8.0,fairway) * sb.a;
float3 meadow = lerp(float3(0.037,0.068,0.017),float3(0.071,0.065,0.020),dry);
colour = meadow * clamp(0.49 + 0.27 * wild + 0.24 * tufts,0.67,1.32);
colour = lerp(colour,float3(0.038,0.033,0.016) * wild, wWood);
float3 shortGrass = clamp(0.28 * nap + 0.62 * blades + 0.10 * wear,0.48,1.58);
colour = lerp(colour,float3(0.030,0.070,0.016) * (0.55*wild+0.45*nap),wSemi);
colour = lerp(colour,float3(0.039,0.084,0.016) * shortGrass * (0.962+0.076*stripe+0.008*crossCut),wFair);
colour = lerp(colour,float3(0.037,0.088,0.017) * (0.50*nap+0.50*blades),wFringe);
float puttEdge = max(0.008, fwidth(green));
float puttMask = 1.0-smoothstep(1.0-puttEdge,1.0+puttEdge,green);
float3 putting = float3(0.061,0.125,0.023) * (0.58+0.42*blades) * (0.971+0.058*stripe+0.021*crossCut);
colour = lerp(colour,putting,puttMask);
// Keep the tee cut distinct at foot distance. Sample the fine nap
// in the direction of play and break up the repeating coarse albedo.
float3 closeNap = Texture2DSample(CutNap,CutNapSampler,float2(cut.y,-cut.x)*1.36).bbb*(255.0/152.27);
float3 lie = clamp(0.05*nap+0.64*blades+0.31*closeNap,0.32,1.64);
float mower = smoothstep(-0.2,0.2,sin(3.1*cut.y+0.05*wander));
colour = lerp(colour,float3(0.043,0.086,0.015)*lie*(0.969+0.062*mower),wTee);
colour *= 1.0 + clamp(wander,-0.35,0.35) * 0.22;
// Damp organic sediment at the foot of the bank and a broken band
// of rush roots on higher ground. Do not cover cut grass or paths.
float bank = water + 0.035*clamp(wander,-0.6,0.6);
float marsh = (1.0-smoothstep(1.015,1.15,bank))*pathMask*(1.0-wPath);
float3 roots = lerp(float3(0.028,0.035,0.009),float3(0.082,0.078,0.019),smoothstep(0.994,1.09,bank));
colour = lerp(colour,roots*(0.42*wild+0.58*tufts),marsh);
colour = lerp(colour,float3(0.039,0.027,0.014)*wild,wMud*0.86);
// Recover the gradient in metres even on oblique views. The texture's
// bunker channel is normalized by bunker size, so a fixed mask width is wrong.
float2 dx = ddx(xz), dy = ddy(xz);
float2 grad = ddx(bunker) * float2(dy.y,-dy.x) + ddy(bunker) * float2(-dx.y,dx.x);
float magnitude = length(grad) / max(1e-8,abs(dx.x*dy.y-dx.y*dy.x));
float distM = (bunker - 1.0) / clamp(magnitude,0.035,1.0);
float footprint = clamp(fwidth(bunker),0.006,0.085);
float sandMask = 1.0 - smoothstep(1.0-footprint,1.0+footprint,bunker);
float side = smoothstep(0.86,1.0,bunker) * saturate((1.0-Up.z)*7.0+0.24);
// Keep the cut-earth band registered to BankRise. Fade it into the
// sand over a pixel footprint, retaining the underlying grass at distance.
float sectionAA = clamp(0.5 * fwidth(bunker),0.002,0.045);
float cutFace = smoothstep(0.968-sectionAA,0.977+sectionAA,bunker)
              * (1.0-smoothstep(1.000-sectionAA,1.008+sectionAA,bunker));
float occlusion = smoothstep(0.85,0.971,bunker) * (1.0-smoothstep(0.977,1.016,bunker));
float rakePhase = 58.0*(xz.x+0.12*sin(xz.y*1.35)+0.014*xz.y);
float rake = sin(rakePhase)*(1.0-smoothstep(0.75,2.8,fwidth(rakePhase)));
float3 sand = float3(0.255,0.205,0.139) * clamp(0.59*grit+0.41*dune,0.65,1.4) * (1.0+0.085*rake);
float3 damp = float3(0.13,0.085,0.042)*dune;
sand = lerp(sand,damp,0.34*smoothstep(-1.25,0.0,distM));
colour = lerp(colour,sand * (1.0-0.42*side),sandMask);
// Sod only shows through on steep, cut faces. Sand runs up shallower slopes.
float exposed = smoothstep(0.014,0.12,1.0-Up.z);
float3 soil = lerp(float3(0.134,0.092,0.054),float3(0.038,0.031,0.015),smoothstep(0.977,1.005,bunker));
colour = lerp(colour,soil * (0.65*wild+0.35*grit),cutFace*exposed*saturate(0.015/sectionAA));
colour *= 1.0-0.20*occlusion*exposed;
#undef REL
return colour;
"""

# Summer grass retains deep cool roots under yellow-green sunlit stems.
# Keep the maintenance boundaries tied to the measured course maps.
SUMMER_COLOUR = GROUND + """
float2 row = float2(cos(Heading),sin(Heading));
float2 cut = float2(dot(xz,row),dot(xz,float2(-row.y,row.x)));
float3 shortLeaf = Texture2DSample(CutNap,CutNapSampler,cut).rgb;
float fine = shortLeaf.b*(255.0/152.27);
float3 grass = Texture2DSample(Rough,RoughSampler,xz/2.6).rgb;
float textureMean = max(0.005,dot(Texture2DSampleLevel(Rough,RoughSampler,float2(0.5,0.5),12).rgb,1.0/3.0));
float grassTone = clamp(dot(grass,1.0/3.0)/textureMean,0.40,1.60);
// Coarser clusters survive the pixel footprint of a standing player.
// The second scale breaks the tile period and exposes broad growth variation.
float2 grainUv = float2(0.8*cut.x+0.6*cut.y,0.8*cut.y-0.6*cut.x);
float3 clusters = Texture2DSample(Sward,SwardSampler,grainUv/2.0).rgb;
float growthTone = Texture2DSample(Sward,SwardSampler,cut.yx/13.7).g;
float grain = (clusters.r-0.5)*0.63 + (clusters.g-0.5)*0.29 + (growthTone-0.5)*0.28;
// A shaded basal layer of clipped leaves between the geometry.
float3 low = lerp(float3(0.037,0.068,0.017),float3(0.071,0.065,0.020),
                  sb.a * smoothstep(2.0,8.0,fairway));
float3 floorTufts = Texture2DSample(Sward,SwardSampler,turned*1.52).rgb;
float floorTone = 0.80 + 0.29*floorTufts.r - 0.25*floorTufts.b + 0.19*grassTone;
float3 colour = low*clamp(floorTone + 0.66*grain,0.41,1.56);
colour *= lerp(1.0,0.48,wWood);
float nap = clamp(0.48*fine+0.52+grain,0.53,1.56);
// World X is -course Z. The light/dark sides of reel passes swap when viewed in reverse.
float2 look = float2(Eye.y,-Eye.x);
float along = dot(look,float2(-row.y,row.x));
float lane = cut.x+0.18*sin(cut.y*0.058);
float mowPass = smoothstep(-0.15,0.15,sin(lane*0.78))*2.0-1.0;
float swath = 1.0+0.072*mowPass*along;
float narrow = sin(grainUv.x*3.85);
float crossing = sin(grainUv.y*3.85);
float toe = max(fwidth(green),0.006);
float putting = 1.0-smoothstep(1.0-toe,1.0+toe,green);
float sheen = dot(look,float2(-row.y,row.x)*0.8-row*0.6);
float reel = 1.0+sheen*(0.039*narrow+0.017*crossing)*(1.0-smoothstep(0.18,0.60,fwidth(grainUv.x)));
colour = lerp(colour,float3(0.033,0.064,0.012)*nap,wSemi);
colour = lerp(colour,float3(0.053,0.091,0.017)*nap*swath,wFair);
colour = lerp(colour,float3(0.048,0.085,0.017)*nap,wFringe);
colour = lerp(colour,float3(0.079,0.124,0.025)*(0.72+0.28*fine+0.65*grain)*reel,putting);
colour = lerp(colour,float3(0.047,0.087,0.014)*nap*(1.0+0.044*along*cos(3.2*cut.x)),wTee);
// Resolve groups of clipped leaves in world space. A metre-scale
// individual blade bake converges to the mean under grazing-angle mips.
// Use groups with correlated sun-facing tips and dark thatch between them.
float2 fibreUV = float2(grainUv.x*0.37,grainUv.y*0.25);
float3 fibre = Texture2DSample(CutNap,CutNapSampler,fibreUV).rgb;
float3 thatch = Texture2DSample(Sward,SwardSampler,cut*0.82).rgb;
float pore = saturate(thatch.b * 1.3);
float bladeLight = dot(fibre.rg-float2(0.5,0.44),float2(-0.88,0.63));
float sparkle = (fibre.b-0.597)*2.8 + bladeLight*1.08;
float body = clamp(0.97+sparkle+0.93*(thatch.r-0.5)-0.25*pore,0.21,2.1);
float3 strand = lerp(float3(0.90,0.85,0.51),float3(1.13,1.02,0.79),thatch.g);
float coverage = max(wFair,wTee)*(1.0-wFringe)*(1.0-smoothstep(0.012,0.045,fwidth(xz.x)+fwidth(xz.y)));
colour *= lerp(float3(1,1,1),strand*body,coverage);
// The grass at the lip shades the upper cut face and sand immediately below it.
float edgeWidth = clamp(fwidth(bunker),0.003,0.022);
float rim = smoothstep(0.956-edgeWidth,0.985,bunker)*(1.0-smoothstep(1.0,1.07,bunker));
colour = lerp(colour,float3(0.028,0.050,0.009)*(0.78+0.22*grassTone+grain),rim);
float silt = (1.0-smoothstep(0.974,1.064,water+0.023*wander))*(1.0-wFair);
colour = lerp(colour,float3(0.036,0.026,0.012)*grassTone,silt);
float3 grit = Texture2DSample(Sand,SandSampler,xz/1.36).rgb;
float3 meanSand = max(0.01,Texture2DSampleLevel(Sand,SandSampler,float2(0.5,0.5),12).rgb);
float edge = max(0.005,0.6*fwidth(bunker));
float sandMask = 1.0-smoothstep(1.0-edge,1.0+edge,bunker);
float3 sand = float3(0.30,0.245,0.175)*clamp(grit/meanSand,0.65,1.35);
float face = smoothstep(0.939,0.977,bunker)*(1.0-smoothstep(0.984,1.012,bunker));
sand *= 1.0-0.37*face;
sand = lerp(sand,float3(0.078,0.048,0.022)*grassTone,face*saturate((1.0-Up.z)*7.0));
float gravel = smoothstep(0.16,0.60,cartPath)*pathMask;
colour = lerp(colour,float3(0.125,0.108,0.076)*clamp(grit/meanSand,0.58,1.48),gravel);
return lerp(colour,sand,sandMask);
"""

GROUND_NR = GROUND + """
#define READ(T, s) (Texture2DSample(T, T##Sampler, xz / s).rgb)
float3 fw = READ(FairwayN, 2.0) * 0.40 + READ(FairwayN, 0.55) * 0.35 + READ(FairwayN, 0.16) * 0.25;
float3 rg = READ(RoughN, 2.4);
float3 fs = READ(FescueN, 2.6);
float3 fo = READ(ForestN, 2.9);
float3 sd = READ(SandN, 1.7);
float isCoast = smoothstep(0.5, 1.5, CourseBiome) * (1.0 - smoothstep(1.5, 2.5, CourseBiome));
float isHeath = smoothstep(1.5, 2.5, CourseBiome);
float cliffStart = lerp(0.84, lerp(0.90, 0.88, isHeath), max(isCoast, isHeath));
float cliffMask = smoothstep(cliffStart, cliffStart - 0.26, saturate(Up.z)) * (1.0 - max(wFair, max(wGreen, max(wSand, wTee))));
float2 across = float2(cos(Heading), sin(Heading));
float stripe = smoothstep(-0.12, 0.12, sin(dot(xz, across) * StripeFrequency));
float3 n = lerp(rg, fs, wStraw);
n = lerp(n, fo, wWood);
n = lerp(n, lerp(float3(0.5, 0.5, 0.88), fw, 0.80), max(wSemi, wTee));
n = lerp(n, lerp(float3(0.5, 0.5, 0.86), fw, 0.68), wFair);
n = lerp(n, lerp(float3(0.5, 0.5, 0.82), fw, 0.42), wGreen);
n = lerp(n, sd, max(wSand, max(wPath * 0.75, cliffMask * 0.85)));
float strength = lerp(1.25, 0.90, max(max(wFair, wGreen), wTee));
strength = lerp(strength, 1.55, cliffMask);
float2 t = (n.xy * 2.0 - 1.0) * strength;
float3 nrm = normalize(Up + float3(t.y, t.x, 0.0));
float baseR = clamp(n.z, 0.70, 0.96);
baseR = lerp(baseR, lerp(0.86, 0.74, stripe), wFair * 0.72);
baseR = lerp(baseR, 0.78, wTee * 0.65);
baseR = lerp(baseR, 0.75, wGreen * 0.55);
baseR = lerp(baseR, 0.92, max(wSand * 0.80, wPath * 0.88));
baseR = lerp(baseR, 0.84, cliffMask * 0.90);
baseR = lerp(baseR, 0.46, wMud * 0.82);
float isCartoonN = smoothstep(4.2, 4.8, CourseBiome);
nrm = normalize(lerp(nrm, Up, isCartoonN * 0.94));
baseR = lerp(baseR, 0.88, isCartoonN * 0.90);
    {
    #define SW_N(P) (lerp(lerp(frac(sin(dot(floor(P), float2(127.1, 311.7))) * 43758.5453), frac(sin(dot(floor(P) + float2(1.0, 0.0), float2(127.1, 311.7))) * 43758.5453), frac(P).x * frac(P).x * (3.0 - 2.0 * frac(P).x)), lerp(frac(sin(dot(floor(P) + float2(0.0, 1.0), float2(127.1, 311.7))) * 43758.5453), frac(sin(dot(floor(P) + float2(1.0, 1.0), float2(127.1, 311.7))) * 43758.5453), frac(P).x * frac(P).x * (3.0 - 2.0 * frac(P).x)), frac(P).y * frac(P).y * (3.0 - 2.0 * frac(P).y)))
    float isAutN = saturate(Autumn) * (1.0 - smoothstep(1.5, 2.5, CourseBiome)) * (1.0 - smoothstep(4.2, 4.8, CourseBiome));
    float2 cP = float2(xz.y, -xz.x);
    float2 cWarp = float2(SW_N(cP / 7.0 + 2.3), SW_N(cP / 7.0 + 9.1)) - 0.5;
    float e = 0.25;
    float h0 = SW_N((cP + cWarp * 2.2) / 1.1 + 4.2);
    float hx = SW_N((cP + float2(e, 0) + cWarp * 2.2) / 1.1 + 4.2);
    float hz = SW_N((cP + float2(0, e) + cWarp * 2.2) / 1.1 + 4.2);
    float2 g = float2(hx - h0, hz - h0) / e;
    float cEdge = fairway + (SW_N(cP / 3.0 + 5.5) - 0.5) * 0.30;
    float m = smoothstep(0.3, 1.6, cEdge) * isAutN * (1.0 - max(wTee, max(wGreen, wSand))) * CanopyRelief * CanopyOn;
    nrm = normalize(nrm + float3(g.y, -g.x, 0.0) * 0.55 * m);
    #undef SW_N
    }
if (ReferenceTurf > 0.5)
{
    // Match the albedo's 85 mm rake pitch. Fade before the grooves alias.
    float2 rakeUV = float2(xz.x + 0.14 * sin(xz.y * 1.8), xz.y);
    float phase = 74.0 * rakeUV.x;
    float slope = 0.12 * cos(phase) * (1.0 - smoothstep(0.75, 2.8, fwidth(phase)));
    float2 grad = slope * float2(1.0, 0.252 * cos(xz.y * 1.8));
    nrm = normalize(nrm + wSand * float3(grad.y, -grad.x, 0.0));
}
return float4(nrm, baseR);
"""

GROUND_AO = """
bool away = Map.x < -0.5;
float4 sa = away ? float4(1, 1, 1, 1) : Texture2DSampleLevel(SurfaceA, SurfaceASampler, Map, 0);
float4 sb = away ? float4(0.45, 1, 0, 1) : Texture2DSampleLevel(SurfaceB, SurfaceBSampler, Map, 0);
float fairway = (sa.r * 255.0 - 128.0) / 10.0;
float bunker = sa.b * 2.55;
float shade = sb.r * 1.5;
float wFair = 1.0 - smoothstep(-0.08, 0.08, fairway);
float wSand = 1.0 - smoothstep(0.96, 1.00, bunker);
float wSandInnerWall = (1.0 - smoothstep(0.88, 0.98, bunker)) * (1.0 - (1.0 - smoothstep(0.82, 0.91, bunker)));
float wLip = (1.0 - smoothstep(1.00, 1.18, bunker)) * (1.0 - wSand);
float ao = 1.0;
ao *= lerp(1.0, 0.64, smoothstep(0.28, 0.90, shade) * (1.0 - wFair * 0.5));
ao *= lerp(1.0, 0.52, wLip);
ao *= lerp(1.0, 0.58, wSandInnerWall * wSand);
    {
    float2 xz = Metres;
    #define SW_N(P) (lerp(lerp(frac(sin(dot(floor(P), float2(127.1, 311.7))) * 43758.5453), frac(sin(dot(floor(P) + float2(1.0, 0.0), float2(127.1, 311.7))) * 43758.5453), frac(P).x * frac(P).x * (3.0 - 2.0 * frac(P).x)), lerp(frac(sin(dot(floor(P) + float2(0.0, 1.0), float2(127.1, 311.7))) * 43758.5453), frac(sin(dot(floor(P) + float2(1.0, 1.0), float2(127.1, 311.7))) * 43758.5453), frac(P).x * frac(P).x * (3.0 - 2.0 * frac(P).x)), frac(P).y * frac(P).y * (3.0 - 2.0 * frac(P).y)))
    float2 cP = float2(xz.y, -xz.x);
    float2 cWarp = float2(SW_N(cP / 7.0 + 2.3), SW_N(cP / 7.0 + 9.1)) - 0.5;
    float h = SW_N((cP + cWarp * 2.2) / 1.1 + 4.2) * 0.7 + SW_N((cP + cWarp * 2.2) / 0.45 + 1.7) * 0.3;
    float pocket = 1.0 - smoothstep(0.15, 0.55, h);
    float cEdge = fairway + (SW_N(cP / 3.0 + 5.5) - 0.5) * 0.30;
    ao *= lerp(1.0, lerp(0.80, 0.65, pocket), pocket * smoothstep(0.3, 1.6, cEdge) * saturate(Autumn) * CanopyRelief * CanopyOn);
    #undef SW_N
    }
return saturate(ao);
"""


def ridge_surface():
    # Keep the optional landscape independent of stock summer and autumn assets.
    material_code = SUMMER_COLOUR.replace("0.072*mowPass", "0.047*mowPass")
    return material_code.replace("return lerp(colour,sand,sandMask);", """
// Sod over the upper cut shades the steepest faces. The pale floor picks up
// skylight. Use the same hazard field as the gameplay lie.
float pitch = saturate((1.0-Up.z)*4.);
float cutSide = smoothstep(.56,.94,bunker) * (1.-smoothstep(.97,1.14,bunker));
float cavity = cutSide * (.23+.77*pitch);
float3 bed = float3(.345,.296,.229)*clamp(grit/meanSand,.73,1.29);
float ledge = smoothstep(.962,.992,bunker)*saturate(pitch+.18+.18*grain);
sand = lerp(bed*lerp(float3(1.,1.,1.),float3(.56,.61,.66),cavity),
            float3(.074,.049,.027)*grassTone,ledge);
// Dry straw grades into dark, wet sedge beds. Decouple large areas of growth
// from the reel pattern and leave the mown playing surfaces bright.
float margin = (1.-max(max(wFair,wTee),max(wGreen,wPath)))*(1.-wWood);
float wetEdge = 1.-smoothstep(1.01,1.16+.023*wander,water);
float drift = smoothstep(-.35,.54,grain+.25*sin(.47*xz.x+.14*xz.y)+.24*sin(.23*xz.y-.31*xz.x));
float3 meadow = lerp(float3(.025,.046,.008),float3(.099,.095,.028),drift);
colour = lerp(colour,meadow*clamp(.92+grain,.51,1.38),margin*.46);
colour = lerp(colour,float3(.029,.032,.011)*grassTone,wetEdge*margin*.72);
colour *= 1.-.26*cavity-.26*wWood;
return lerp(colour,sand,sandMask);
""")


def ground(tex, parkland=False, summer=False, ridge=False):
    m = material("M_RidgeLandscape01" if ridge else "M_SummerLinks" if summer else "M_Parkland" if parkland else "M_Ground", tangent_space_normal=False)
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

    # Let the shader compiler fold unused seasonal and canopy layers out
    # of the pilot. Keep the general material dynamic for the other courses.
    def setting(name, default, y):
        if parkland and name in ("Autumn", "CourseBiome", "CanopyOn"):
            return node(m, unreal.MaterialExpressionConstant, -900, y, r=default)
        return value(name, default, y)

    if parkland:
        # A half-precision metre UV at 570 m cannot resolve the new 12.5 cm
        # bank segments. Use the interpolated world position for both the
        # surface field and detail sampling. Preserve the apron sentinel.
        wp = node(m, unreal.MaterialExpressionWorldPosition, -1300, -460)
        metres = code(m, "return float2(Pos.y, -Pos.x) * 0.01;", {"Pos": (wp, "")}, 2, -470)
        where = code(m, """
if (Original.x < -0.5) return float2(-1.0, -1.0);
return (XZ - float2(MinX, MinZ)) * float2(InverseWidth, InverseDepth);
""", {
            "XZ": (metres, ""), "Original": (where, ""),
            "MinX": (value("BankMinX", 0.0, -580), ""),
            "MinZ": (value("BankMinZ", 0.0, -650), ""),
            "InverseWidth": (value("BankInvWidth", 1.0, -720), ""),
            "InverseDepth": (value("BankInvDepth", 1.0, -790), ""),
        }, 2, -360)

    base = {
        "Metres": (metres, ""),
        "Map": (where, ""),
        "SurfaceA": (surface("SurfaceA", -100), ""),
        "SurfaceB": (surface("SurfaceB", 0), ""),
        "Autumn": (setting("Autumn", 0.0 if summer else 1.0, 100), ""),
        "Fringe": (value("Fringe", 0.2, 170), ""),
        "Heading": (value("Heading", 0.0, 240), ""),
        "FescueAmt": (value("FescueAmt", 0.68, 300), ""),
        "CanopyGain": (value("CanopyGain", 1.0, 380), ""),
        "CanopyOn": (setting("CanopyOn", 0.0, 440), ""),
        "P4Gain": (value("P4Gain", 0.62, 460), ""),
        "CanopyContrast": (value("CanopyContrast", 1.0, 400), ""),
        "CanopyRelief": (value("CanopyRelief", 1.0, 420), ""),
        "CourseBiome": (setting("CourseBiome", 0.0, 360), ""),
        "Forest": (picture("T_forest_albedo", 0), ""),
    }
    if parkland:
        base["CutNap"] = (picture("T_CutNap", 965, linear), "")
    colours = {n: (picture("T_%s_albedo" % n.lower(), 100 + 90 * i), "") for i, n in enumerate(["Fairway", "Rough", "Fescue", "Sand"])}
    bumps = {n + "N": (picture("T_%s_nr" % n.lower(), 500 + 90 * i, linear), "") for i, n in enumerate(["Fairway", "Rough", "Fescue", "Forest", "Sand"])}
    up = {"Up": (node(m, unreal.MaterialExpressionVertexNormalWS, -900, 320), "")}
    turf_code = PARKLAND_COLOUR if parkland else GROUND_COLOUR
    if summer:
        colours["Eye"] = (node(m, unreal.MaterialExpressionCameraVectorWS, -900, -450), "")
        colours["Sward"] = (picture("T_Sward", 1130, linear), "")
        turf_code = ridge_surface() if ridge else SUMMER_COLOUR
    plug(code(m, turf_code, {**base, **colours, **up, "ReferenceTurf": (node(m, unreal.MaterialExpressionConstant, -900, 340, r=float(parkland)), "")}, 3, -200), P.MP_BASE_COLOR)
    frequency = node(m, unreal.MaterialExpressionConstant, -900, 620, r=0.78 if parkland else 0.58)
    normal_code = GROUND_NR
    if parkland:
        normal_code = GROUND_NR.replace("return float4(nrm, baseR);", """
float2 forward = float2(-across.y,across.x);
float2 grainUv = float2(dot(xz,across),dot(xz,forward));
float2 cutSlope = Texture2DSample(CutNap,CutNapSampler,grainUv).rg * 2.0 - float2(1.0,0.875);
float2 cutWorld = across*cutSlope.x + forward*(cutSlope.y+0.055*(stripe*2.0-1.0));
float3 cutNormal = normalize(Up+float3(-cutWorld.y,cutWorld.x,0.0)*lerp(0.82,0.38,wGreen));
nrm = normalize(lerp(nrm,cutNormal,max(wTee,max(wFair,wGreen))*(1.0-wSand)));
return float4(nrm,baseR);
""")
    nr = code(m, normal_code, {**base, **bumps, **up, "StripeFrequency": (frequency, ""), "ReferenceTurf": (node(m, unreal.MaterialExpressionConstant, -900, 680, r=float(parkland)), "")}, 4, 140)
    plug(code(m, "return NR.xyz;", {"NR": (nr, "")}, 3, 100), P.MP_NORMAL)
    plug(code(m, "return NR.w;", {"NR": (nr, "")}, 1, 260), P.MP_ROUGHNESS)
    ao_in = {"Map": base["Map"], "SurfaceA": base["SurfaceA"], "SurfaceB": base["SurfaceB"], "Metres": base["Metres"], "Autumn": base["Autumn"], "CanopyRelief": base["CanopyRelief"], "CanopyOn": base["CanopyOn"]}
    plug(code(m, GROUND_AO, ao_in, 1, 400), P.MP_AMBIENT_OCCLUSION)
    number(m, 0.15, P.MP_SPECULAR, 560)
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



def build_fescue_tuft_meshes():
    # v12 p3: a tuft = 3 quads crossed at 60 degrees through the centre, 0.7-0.9 m wide, 0.55-0.75 m high,
    # slightly curved outward at the top, sunk 6 cm. One mesh per atlas cell (2x2). Atlas UVs baked;
    # OBJ V is written flipped because the importer flips V (roots at cell bottom = high V).
    import math, random
    nl = chr(10)
    MG = 3.0 / 2048.0

    def build(name, cell, width_cm, height_cm):
        rng = random.Random(100 + cell)
        cx, cy = cell % 2, cell // 2
        verts, uvs, norms, faces = [], [], [], []
        base_ang = rng.uniform(0, math.pi)
        for k in range(3):
            ang = base_ang + k * math.pi / 3.0
            dx, dy = math.cos(ang), math.sin(ang)
            nx, ny = -dy, dx
            w = width_cm
            h = height_cm
            NU, NV = 6, 4
            b0 = len(verts) + 1
            for j in range(NV + 1):
                v = j / NV
                for i in range(NU + 1):
                    u = i / NU
                    x = (u - 0.5) * w * (1.0 + 0.12 * v)
                    curve = 6.0 * v * v * (0.3 + abs(u - 0.5))  * (1 if k % 2 == 0 else -1)
                    verts.append((dx * x + nx * curve, dy * x + ny * curve, -14.0 + (h + 14.0) * v))
                    au = cx * 0.5 + MG + u * (0.5 - 2 * MG)
                    # root (v=0) at bottom of cell = high V; tip at top of cell = low V
                    av = (cy + 1) * 0.5 - MG - v * (0.5 - 2 * MG)
                    uvs.append((au, 1.0 - av))
                    norms.append((0.0, 0.0, 1.0))
            for j in range(NV):
                for i in range(NU):
                    a = b0 + j * (NU + 1) + i
                    bq = a + 1
                    c = a + NU + 1
                    d = c + 1
                    faces.append((a, bq, d))
                    faces.append((a, d, c))
        obj_path = "/tmp/sw_%s.obj" % name
        with open(obj_path, "w") as f:
            for v in verts: f.write("v %.3f %.3f %.3f" % v + nl)
            for u in uvs: f.write("vt %.5f %.5f" % u + nl)
            for n in norms: f.write("vn %.3f %.3f %.3f" % n + nl)
            for a, bb, c in faces: f.write("f %d/%d/%d %d/%d/%d %d/%d/%d" % (a, a, a, bb, bb, bb, c, c, c) + nl)
        task = unreal.AssetImportTask()
        task.filename = obj_path
        task.destination_path = "/Game/SW/Meshes"
        task.destination_name = name
        task.replace_existing = True
        task.automated = True
        task.save = True
        opts = unreal.FbxImportUI()
        opts.import_mesh = True
        opts.import_materials = False
        opts.import_textures = False
        opts.static_mesh_import_data.combine_meshes = True
        opts.static_mesh_import_data.auto_generate_collision = False
        opts.static_mesh_import_data.normal_import_method = unreal.FBXNormalImportMethod.FBXNIM_IMPORT_NORMALS
        task.options = opts
        unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
        sm = unreal.EditorAssetLibrary.load_asset("/Game/SW/Meshes/" + name)
        mat = unreal.EditorAssetLibrary.load_asset("/Game/SW/M_Grass")
        if sm and mat:
            sm.set_material(0, mat)
            unreal.EditorAssetLibrary.save_loaded_asset(sm)
        unreal.log("Built fescue tuft %s" % name)

    build("SM_FescueTuftA", 0, 80.0, 62.0)
    build("SM_FescueTuftB", 1, 86.0, 70.0)
    build("SM_FescueTuftC", 2, 76.0, 58.0)
    build("SM_FescueTuftD", 3, 90.0, 66.0)


def build_fescue_clump_mesh():
    # A2: fine fescue. 25-45 blades, 3-6 mm wide at the base tapering to a point, 25-60 cm,
    # natural arc/droop, a few lying blades and thin seed-head stems, bases buried 4 cm.
    # Variants B/C and a far LOD (fewer, 8-10 mm blades). Uv.y = 0 at the buried base .. 1 at the tip.
    import math, random

    def build(name, seed, blades, width_cm, spread, lod_far=False, drift=False, sod=False):
        rng = random.Random(seed)
        verts, uvs, norms, faces = [], [], [], []
        bury = -19.0 if drift else -4.0
        for b in range(blades):
            ang = rng.uniform(0.0, math.tau)
            rad = spread * math.sqrt(rng.uniform(0.0, 1.0))
            bx, by = math.cos(ang) * rad, math.sin(ang) * rad
            dir_ang = ang + rng.uniform(-0.9, 0.9)
            dx, dy = math.cos(dir_ang), math.sin(dir_ang)
            sx, sy = -dy, dx
            kind = rng.random()
            lying = kind < 0.12
            seed_stem = (not lying) and kind > 0.90
            h = rng.uniform(25.0, 60.0)
            if seed_stem:
                h *= 1.12
            lean = rng.uniform(10.0, 30.0) if not lying else rng.uniform(30.0, 48.0)
            droop = rng.uniform(0.25, 0.7) if not lying else 0.9
            w0 = rng.uniform(width_cm[0], width_cm[1]) * 0.5
            if seed_stem:
                w0 *= 0.45
            if drift:
                h *= 1.82 - 0.40 * (rad / spread) ** 2
                lean *= 1.6
            if sod:
                # A tussock consists of the previous cut, fresh leaves and
                # occasional flowering culms on the same rootstock.
                if b % 12 == 0:
                    root_x, root_y = bx, by
                    bearing = rng.uniform(-0.88, 0.88)
                    vigour = rng.uniform(0.52, 1.12) * (1.0 - 0.32 * (rad / spread) ** 2)
                bx = root_x + rng.uniform(-3.1, 3.1)
                by = root_y + rng.uniform(-3.1, 3.1)
                # Alternate successive leaves around the root. Keep a small
                # shared wind bias while allowing blades to cross in silhouette.
                leaf_angle = bearing + (b % 12) * 2.39996323 + rng.uniform(-0.31, 0.31)
                wind = math.atan2(math.sin(leaf_angle), math.cos(leaf_angle) + 0.32)
                dx, dy = math.cos(wind), math.sin(wind)
                # Keep the width axis perpendicular to the actual growth direction.
                sx, sy = -dy, dx
                seed_stem = b % 12 == 0 and vigour > 0.78
                # Spread a second generation over the interstices instead
                # of burying short, reclining blades below the root plane.
                lying = False
                basal = b % 12 in (1, 2, 3, 4, 5)
                if basal:
                    bx += rng.uniform(-10, 10)
                    by += rng.uniform(-10, 10)
                h = vigour * (46.0 if seed_stem else rng.uniform(13.0, 36.0))
                lean = h * (0.25 if seed_stem else rng.uniform(0.40, 1.14))
                droop = 0.20 if seed_stem else rng.uniform(0.23, 0.77)
                w0 = 0.11 if seed_stem else rng.uniform(0.20, 0.42)
                if basal:
                    h = rng.uniform(8.0, 15.0)
                    lean = rng.uniform(5.5, 10.5)
                    w0 = rng.uniform(0.35, 0.60)
                bury = -4.5
            segs = 3 if sod else 2 if drift else 5
            base_v = len(verts) + 1
            for k in range(segs + 1):
                tt = k / float(segs)
                arch = lean * (tt * tt * 0.55 + droop * tt ** 3)
                z = bury + (h - bury) * tt
                if lying:
                    z = bury + (h * 0.35) * math.sin(tt * math.pi * 0.5) - 6.0 * tt * tt
                elif droop > 0.5:
                    z -= (h * 0.22 * droop) * tt ** 3
                w = w0 * (1.0 - tt) ** 0.8
                cx, cy = bx + dx * arch, by + dy * arch
                # normals mostly up so clumps light like the terrain
                tilt = 0.3 + tt * 0.44 if drift else 0.15
                n = (dx * tilt, dy * tilt, math.sqrt(1.0 - tilt * tilt)) if drift else (dx * 0.15, dy * 0.15, 0.99)
                if sod:
                    n = (-dx * 0.8, -dy * 0.8, 0.6)
                if k < segs:
                    verts.append((cx - sx * w, cy - sy * w, z))
                    verts.append((cx + sx * w, cy + sy * w, z))
                    uvs.append((0.0, tt)); uvs.append((1.0, tt))
                    norms.append(n); norms.append(n)
                else:
                    verts.append((cx, cy, z))
                    uvs.append((0.5, 1.0))
                    norms.append(n)
            for k in range(segs - 1):
                i0 = base_v + k * 2
                faces.append((i0, i0 + 1, i0 + 2))
                faces.append((i0 + 1, i0 + 3, i0 + 2))
            it = base_v + (segs - 1) * 2
            faces.append((it, it + 1, it + 2))
            if seed_stem:
                # small seed head: a narrow diamond near the tip
                top = verts[-1]
                hw = 0.35 if not lod_far else 0.6
                b0 = len(verts) + 1
                verts.append((top[0] - sx * hw, top[1] - sy * hw, top[2] - 7.0))
                verts.append((top[0] + sx * hw, top[1] + sy * hw, top[2] - 7.0))
                verts.append((top[0] + dx * 1.2, top[1] + dy * 1.2, top[2] + 1.0))
                uvs.extend([(0.0, 0.85), (1.0, 0.85), (0.5, 1.0)])
                norms.extend([n, n, n])
                faces.append((b0, b0 + 1, b0 + 2))
        nl = chr(10)
        obj_path = "/tmp/sw_%s.obj" % name
        with open(obj_path, "w") as f:
            for v in verts: f.write("v %.3f %.3f %.3f" % v + nl)
            for u in uvs: f.write("vt %.3f %.3f" % u + nl)
            for n in norms: f.write("vn %.3f %.3f %.3f" % n + nl)
            for a, bb, c in faces: f.write("f %d/%d/%d %d/%d/%d %d/%d/%d" % (a, a, a, bb, bb, bb, c, c, c) + nl)
        task = unreal.AssetImportTask()
        task.filename = obj_path
        task.destination_path = "/Game/SW/Meshes"
        task.destination_name = name
        task.replace_existing = True
        task.automated = True
        task.save = True
        opts = unreal.FbxImportUI()
        opts.import_mesh = True
        opts.import_materials = False
        opts.import_textures = False
        opts.static_mesh_import_data.combine_meshes = True
        opts.static_mesh_import_data.auto_generate_collision = False
        opts.static_mesh_import_data.normal_import_method = unreal.FBXNormalImportMethod.FBXNIM_IMPORT_NORMALS
        task.options = opts
        unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
        sm = unreal.EditorAssetLibrary.load_asset("/Game/SW/Meshes/" + name)
        mat = unreal.EditorAssetLibrary.load_asset("/Game/SW/M_Grass")
        if sm and mat:
            if sod:
                ns = sm.get_editor_property("nanite_settings")
                # Keep real triangles on the few local patches whose tips bend.
                local = name.startswith("SM_PressedSod")
                ns.set_editor_property("enabled", not local)
                if not local:
                    ns.set_editor_property("shape_preservation", unreal.NaniteShapePreservation.VOXELIZE)
                sm.set_editor_property("nanite_settings", ns)
                mat = unreal.EditorAssetLibrary.load_asset("/Game/SW/M_Sod")
            sm.set_material(0, mat)
            unreal.EditorAssetLibrary.save_loaded_asset(sm)
            unreal.log("Built fescue %s: %d blades" % (name, blades))

    build("SM_FescueClump", 4219, 45, (0.45, 0.65), 18.0)
    build("SM_FescueClumpB", 7717, 40, (0.4, 0.6), 15.0)
    build("SM_FescueClumpC", 1543, 45, (0.45, 0.65), 21.0)
    build("SM_FescueFar", 991, 22, (0.8, 1.0), 24.0, lod_far=True)

    for letter, seed in zip("ABCD", (2273, 9811, 3971, 5711)):
        build("SM_Sod" + letter, seed, 768, (0.4, 0.8), 47.0, sod=True)
        build("SM_PressedSod" + letter, seed, 768, (0.4, 0.8), 47.0, sod=True)

    # Broad opaque ribbons represent groups of stems at 40–120 metres.
    build("SM_SedgeDrift", 7933, 112, (4.6, 9.5), 87.0, lod_far=True, drift=True)

    # Fallback combine: v9 clump (mass) for everything beyond 25 m, as SM_FescueV9
    rng = random.Random(4219)
    verts, uvs, norms, faces = [], [], [], []
    for b in range(34):
        ang = (b / 34.0) * math.tau + rng.uniform(-0.18, 0.18)
        rad = rng.uniform(0.0, 34.0)
        bx, by = math.cos(ang) * rad, math.sin(ang) * rad
        dir_ang = ang + rng.uniform(-0.55, 0.55)
        dx, dy = math.cos(dir_ang), math.sin(dir_ang)
        sx, sy = -dy, dx
        h = rng.uniform(34.0, 56.0)
        lean = rng.uniform(8.0, 24.0)
        w0 = rng.uniform(1.1, 1.7)
        segs = 3
        base_v = len(verts) + 1
        for k in range(segs + 1):
            tt = k / float(segs)
            arch = tt * tt * lean
            z = h * (tt - 0.12 * tt * tt * tt)
            w = w0 * (1.0 - 0.88 * tt)
            cx, cy = bx + dx * arch, by + dy * arch
            if k < segs:
                verts.append((cx - sx * w, cy - sy * w, z)); verts.append((cx + sx * w, cy + sy * w, z))
                uvs.append((0.0, tt)); uvs.append((1.0, tt))
                norms.append((0.0, 0.0, 1.0)); norms.append((0.0, 0.0, 1.0))
            else:
                verts.append((cx, cy, z)); uvs.append((0.5, 1.0)); norms.append((0.0, 0.0, 1.0))
        for k in range(segs - 1):
            i0 = base_v + k * 2
            faces.append((i0, i0 + 1, i0 + 2)); faces.append((i0 + 1, i0 + 3, i0 + 2))
        it = base_v + (segs - 1) * 2
        faces.append((it, it + 1, it + 2))
    nl = chr(10)
    with open("/tmp/sw_SM_FescueV9.obj", "w") as f:
        for v in verts: f.write("v %.3f %.3f %.3f" % v + nl)
        for u in uvs: f.write("vt %.3f %.3f" % u + nl)
        for n in norms: f.write("vn %.3f %.3f %.3f" % n + nl)
        for a, bb, c in faces: f.write("f %d/%d/%d %d/%d/%d %d/%d/%d" % (a, a, a, bb, bb, bb, c, c, c) + nl)
    task = unreal.AssetImportTask()
    task.filename = "/tmp/sw_SM_FescueV9.obj"
    task.destination_path = "/Game/SW/Meshes"
    task.destination_name = "SM_FescueV9"
    task.replace_existing = True
    task.automated = True
    task.save = True
    opts = unreal.FbxImportUI()
    opts.import_mesh = True
    opts.import_materials = False
    opts.import_textures = False
    opts.static_mesh_import_data.combine_meshes = True
    opts.static_mesh_import_data.auto_generate_collision = False
    task.options = opts
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    sm = unreal.EditorAssetLibrary.load_asset("/Game/SW/Meshes/SM_FescueV9")
    mat = unreal.EditorAssetLibrary.load_asset("/Game/SW/M_Grass")
    if sm and mat:
        sm.set_material(0, mat)
        unreal.EditorAssetLibrary.save_loaded_asset(sm)

def plants(tex):
    leafy = dict(shading_model=unreal.MaterialShadingModel.MSM_TWO_SIDED_FOLIAGE, two_sided=True)

    # Photorealistic matte foliage with 3D canopy interior AO and restrained warm backlit translucency (zero milky glow)
    # (the clip value must stay next to the 0.44 alpha-coverage threshold in pictures(): a lower one fattens leaves in the far mips into blocks)
    leaf = material("M_Leaf", blend_mode=unreal.BlendMode.BLEND_MASKED, opacity_mask_clip_value=0.42, **leafy)
    sample = node(leaf, unreal.MaterialExpressionTextureSampleParameter2D, -950, -320, parameter_name="Albedo", texture=tex["T_oak_2_A"])
    own_leaf = node(leaf, unreal.MaterialExpressionPerInstanceRandom, -950, 260)
    world_pos = node(leaf, unreal.MaterialExpressionWorldPosition, -950, 340)
    obj_pos = node(leaf, unreal.MaterialExpressionObjectPositionWS, -950, 420)
    obj_rad = node(leaf, unreal.MaterialExpressionObjectRadius, -950, 500)
    vtx_nrm = node(leaf, unreal.MaterialExpressionVertexNormalWS, -950, 580)

    canopy_ao = code(
        leaf,
        """
float rad = max(ObjRad, 150.0);
float3 rel = (WorldPos - ObjPos) / rad;
float r = length(rel.xy);
float h = saturate(rel.z * 0.55 + 0.35);
float radialAO = smoothstep(0.10, 0.72, r);
float heightAO = smoothstep(0.05, 0.78, h);
float upAO = saturate(VtxNrm.z * 0.45 + 0.55);
float ao = lerp(0.42, 1.0, saturate(radialAO * 0.52 + heightAO * 0.33 + upAO * 0.15));
return ao;
""",
        {"WorldPos": (world_pos, ""), "ObjPos": (obj_pos, ""), "ObjRad": (obj_rad, ""), "VtxNrm": (vtx_nrm, "")},
        1,
        360,
    )

    colour = code(
        leaf,
        """
float3 c = Tex.rgb;
float3 tinted = lerp(c, float3(R, G, B) * clamp(dot(c, 1.0 / 3.0) / 0.082, 0.28, 2.05), Amount);
float lumVar = lerp(0.76, 1.12, Own);
float3 warmVar = lerp(float3(0.92, 1.03, 0.94), float3(1.09, 0.96, 0.86), frac(Own * 7.31));
float crownDepth = lerp(0.54, 1.04, AO);
float3 outCol = tinted * lumVar * warmVar * crownDepth;
float luma = dot(outCol, float3(0.2126, 0.7152, 0.0722));
return max(lerp(float3(luma, luma, luma), outCol, 1.20), 0.0);
""",
        {"Tex": (sample, "RGB"), "Own": (own_leaf, ""), "AO": (canopy_ao, ""), **tint_inputs(leaf, -40)},
        3,
        -200,
    )
    plug(colour, P.MP_BASE_COLOR)
    plug(
        code(
            leaf,
            "return C * float3(0.36, 0.28, 0.11) * smoothstep(0.30, 0.95, AO);",
            {"C": (colour, ""), "AO": (canopy_ao, "")},
            3,
            -20,
        ),
        P.MP_SUBSURFACE_COLOR,
    )
    leaf_nrm = node(
        leaf,
        unreal.MaterialExpressionTextureSampleParameter2D,
        -700,
        120,
        parameter_name="Normal",
        texture=tex["T_oak_2_N"],
        sampler_type=unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL,
    )
    leaf_nrm_soft = code(
        leaf,
        "return normalize(lerp(float3(0.0, 0.0, 1.0), N, 0.65));",
        {"N": (leaf_nrm, "RGB")},
        3,
        120,
    )
    plug(leaf_nrm_soft, P.MP_NORMAL)
    plug(sample, P.MP_OPACITY_MASK, "A")
    plug(canopy_ao, P.MP_AMBIENT_OCCLUSION)
    number(leaf, 0.84, P.MP_ROUGHNESS, 120)
    number(leaf, 0.10, P.MP_SPECULAR, 180)
    # Lightweight base-rooted canopy breeze sway (only evaluated on near instances; trunks stay anchored!)
    leaf_sway = code(
        leaf,
        """
float hW = smoothstep(0.15, 0.95, saturate((WorldPos.z - ObjPos.z) / max(ObjRad, 180.0)));
float phase = Time * 1.45 + Own * 6.283 + (WorldPos.x + WorldPos.y) * 0.0028;
float gust = 0.72 + 0.28 * sin(Time * 0.42 + Own * 3.1);
float dx = (sin(phase) + 0.35 * sin(phase * 2.3 + 1.1)) * 3.4 * hW * gust;
float dy = (cos(phase * 0.85 + 0.6) + 0.25 * sin(phase * 2.7)) * 2.4 * hW * gust;
return float3(dx, dy, 0.0);
""",
        {
            "Time": (node(leaf, unreal.MaterialExpressionTime, -950, 660), ""),
            "Own": (own_leaf, ""),
            "WorldPos": (world_pos, ""),
            "ObjPos": (obj_pos, ""),
            "ObjRad": (obj_rad, ""),
        },
        3,
        660,
    )
    plug(leaf_sway, P.MP_WORLD_POSITION_OFFSET)
    done(leaf, *PLANT)

    wood = material("M_Wood")
    wood_alb = node(wood, unreal.MaterialExpressionTextureSampleParameter2D, -900, -220, parameter_name="Albedo", texture=tex["T_oak_0_A"])
    own_wood = node(wood, unreal.MaterialExpressionPerInstanceRandom, -900, -40)
    wood_col = code(wood, "return Tex.rgb * float3(0.62, 0.56, 0.48) * lerp(0.74, 1.08, Own);", {"Tex": (wood_alb, "RGB"), "Own": (own_wood, "")}, 3, -180)
    plug(wood_col, P.MP_BASE_COLOR)
    plug(node(wood, unreal.MaterialExpressionTextureSampleParameter2D, -700, 100, parameter_name="Normal", texture=tex["T_oak_0_N"], sampler_type=unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL), P.MP_NORMAL, "RGB")
    number(wood, 0.90, P.MP_ROUGHNESS, 260)
    number(wood, 0.12, P.MP_SPECULAR, 320)
    done(wood, *PLANT)

    grass = material("M_Grass", tangent_space_normal=False, blend_mode=unreal.BlendMode.BLEND_MASKED, opacity_mask_clip_value=0.33, two_sided=True)
    uv = {"Uv": (node(grass, unreal.MaterialExpressionTextureCoordinate, -900, -400), "")}
    own_g = {"Own": (node(grass, unreal.MaterialExpressionPerInstanceRandom, -900, -320), "")}
    grass_alb = node(grass, unreal.MaterialExpressionTextureSampleParameter2D, -900, -240, parameter_name="Albedo", texture=tex["T_grass_A"])
    strip_tex = node(grass, unreal.MaterialExpressionTextureObjectParameter, -1200, -240, parameter_name="StripAtlas", texture=tex["T_fescue_tuft_A"])
    strip_smp = node(grass, unreal.MaterialExpressionTextureSampleParameter2D, -1200, -140, parameter_name="StripAlpha", texture=tex["T_fescue_tuft_A"])
    grass_nrm = node(grass, unreal.MaterialExpressionTextureSampleParameter2D, -700, 80, parameter_name="Normal", texture=tex["T_grass_N"], sampler_type=unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL)
    colour = code(
        grass,
        """
// v12 p3: tuft atlas UVs are baked per mesh. Plain base colour = texture x per-instance tint (0.9-1.1).
float4 t = Texture2DSample(Strip, StripSampler, Uv);
// v12 p4: per-instance palette (linear) chosen by the same world noise as the ground.
// v12 p5: pal = ground colour at the tuft (linear). Atlas is luminance only, normalised to ~1.
float3 pal = (Amount > 0.5) ? float3(R, G, B) : float3(0.046, 0.074, 0.018);
float lum = dot(t.rgb, float3(0.299, 0.587, 0.114));
float ln = clamp(lum / 0.30, 0.55, 1.45);
// Imported Uv.y = 1 at the root: root x 1.12, tips x 1.35
float mul = lerp(1.35, 1.12, saturate(Uv.y));
float3 col = pal * ln * mul;
return col;
""",
        {"Strip": (strip_tex, ""), **uv, **own_g, **tint_inputs(grass, 0)},
        3,
        -200,
    )
    plug(colour, P.MP_BASE_COLOR)
    cam = node(grass, unreal.MaterialExpressionCameraPositionWS, -1200, 600)
    wp = node(grass, unreal.MaterialExpressionWorldPosition, -1200, 680)
    plug(code(grass, """
float al = Texture2DSample(Strip, StripSampler, Uv).a;
float d = length(WP - Cam) / 100.0;
// dithered fade out beyond 220 m
float fade = 1.0 - smoothstep(60.0, 80.0, d);
float2 pix = floor(Px);
float dn = frac(52.9829189 * frac(dot(pix, float2(0.06711056, 0.00583715))));
return al - 0.001 - (1.0 - fade) - (dn - 0.5) * 0.0 - step(fade, dn) * step(0.0001, 1.0 - fade);
""", {"Strip": (strip_tex, ""), **uv, "Own": own_g["Own"], "Cam": (cam, ""), "WP": (wp, ""), "Px": (node(grass, unreal.MaterialExpressionScreenPosition, -1200, 760), "")}, 1, 620), P.MP_OPACITY_MASK)
    # A2: world-space normal straight up so blades take the same light as the ground
    # p4: normals 70 % terrain (approximated by world up) + 30 % card normal
    card_n = node(grass, unreal.MaterialExpressionVertexNormalWS, -700, 20)
    plug(code(grass, "return normalize(lerp(CN, float3(0.0, 0.0, 1.0), 0.70));", {"CN": (card_n, "")}, 3, 60), P.MP_NORMAL)
    plug(code(grass, "return lerp(0.78, 1.0, saturate(Uv.y));", uv, 1, 240), P.MP_AMBIENT_OCCLUSION)
    number(grass, 0.90, P.MP_ROUGHNESS, 120)
    number(grass, 0.10, P.MP_SPECULAR, 180)
    # Lightweight root-anchored fescue breeze wave (base stays locked to ground via Uv.y^1.6)
    grass_sway = code(
        grass,
        """
float tip = pow(saturate(Uv.y), 1.6);
float phase = Time * 2.1 + Own * 6.283 + (WorldPos.x * 0.0045 + WorldPos.y * 0.0038);
float w = (sin(phase) + 0.38 * sin(phase * 2.4 + 0.9)) * 2.8 * tip;
return float3(w, w * 0.55, 0.0);
""",
        {
            "Time": (node(grass, unreal.MaterialExpressionTime, -900, 320), ""),
            "Own": own_g["Own"],
            "Uv": uv["Uv"],
            "WorldPos": (node(grass, unreal.MaterialExpressionWorldPosition, -900, 400), ""),
        },
        3,
        320,
    )
    plug(grass_sway, P.MP_WORLD_POSITION_OFFSET)
    done(grass, *PLANT)
    # Dedicated opaque ribbons. OBJ import flips V. The atlas material used
    # by the legacy tufts would cut transparent holes into each individual stem.
    meadow = material("M_Meadow", two_sided=True, tangent_space_normal=False)
    uv_stem = node(meadow, unreal.MaterialExpressionTextureCoordinate, -900, -410)
    rnd = node(meadow, unreal.MaterialExpressionPerInstanceRandom, -900, -320)
    stem = code(meadow, """
float t = saturate(1.0 - Uv.y);
float3 pigment = float3(R, G, B) * lerp(float3(0.67,0.93,0.73),float3(1.30,1.08,0.82),Variant);
return pigment * lerp(0.34, 1.47, t) * (0.84 + 0.22 * Uv.x);
""", {**tint_inputs(meadow, -220), "Uv": (uv_stem, ""), "Variant": (rnd, "")}, 3, -120)
    plug(stem, P.MP_BASE_COLOR)
    plug(code(meadow, "return float3(0,0,1);", {}, 3, 0), P.MP_NORMAL)
    number(meadow, 0.88, P.MP_ROUGHNESS, 120)
    number(meadow, 0.12, P.MP_SPECULAR, 220)
    done(meadow, *PLANT)
    drift = material("M_SedgeDrift", two_sided=True)
    grain = node(drift, unreal.MaterialExpressionTextureCoordinate, -900, -410)
    rnd = node(drift, unreal.MaterialExpressionPerInstanceRandom, -900, -320)
    plug(code(drift, """
float t = saturate(1.0 - Uv.y);
float3 straw = float3(R,G,B) * lerp(float3(0.82,1.02,0.87),float3(1.38,1.13,0.93),Variant);
return straw * lerp(float3(0.22,0.25,0.18),float3(1.95,1.66,1.14),smoothstep(0.08,0.98,t));
""", {**tint_inputs(drift, -220), "Uv": (grain, ""), "Variant": (rnd, "")}, 3, -120), P.MP_BASE_COLOR)
    number(drift, 0.85, P.MP_ROUGHNESS, 120)
    number(drift, 0.1, P.MP_SPECULAR, 220)
    done(drift, *PLANT)
    # Keep the ordinary, static shader on the course and its shadow pass.
    for reactive in (False, True):
        sod = material("M_PressedSod" if reactive else "M_Sod", two_sided=True, tangent_space_normal=False)
        span = node(sod, unreal.MaterialExpressionTextureCoordinate, -900, -380)
        variety = node(sod, unreal.MaterialExpressionPerInstanceRandom, -900, -270)
        plug(code(sod, """
    float t = saturate(1.0-Uv.y);
    float3 pigment = float3(R,G,B)*lerp(float3(0.75,1.04,0.82),float3(1.21,1.10,0.87),Variant);
    return pigment * lerp(float3(0.41,0.49,0.28),float3(2.15,1.93,1.36),smoothstep(0.08,0.94,t));
    """, {**tint_inputs(sod, -120), "Uv": (span, ""), "Variant": (variety, "")}, 3, -120), P.MP_BASE_COLOR)
        plug(code(sod, "return float3(0,0,1);", {}, 3, 0), P.MP_NORMAL)
        number(sod, 0.81, P.MP_ROUGHNESS, 120)
        number(sod, 0.12, P.MP_SPECULAR, 220)
        if reactive:
            # Bend only the leaves next to a resting ball. All distances in cm.
            # A distant default also keeps decorative patches independent.
            centre = node(sod, unreal.MaterialExpressionVectorParameter, -900, 520,
                          parameter_name="LieCentre", default_value=unreal.LinearColor(1e9,1e9,1e9,1.0))
            world = node(sod, unreal.MaterialExpressionWorldPosition, -900, 660)
            eye = node(sod, unreal.MaterialExpressionVectorParameter, -900, 800,
                       parameter_name="LieEye", default_value=unreal.LinearColor(0,0,0,1))
            radius = node(sod, unreal.MaterialExpressionScalarParameter, -900, 940,
                          parameter_name="LieRadius", default_value=2.135)
            plug(code(sod, """
float3 rel = Pos.xyz-Ball.xyz;
float3 ray = Eye.xyz-Ball.xyz;
float run = max(0.01,length(ray.xy));
float2 axis = ray.xy/run;
float along = dot(rel.xy,axis);
float side = length(rel.xy-axis*along);
// Include the width swept between successive blade vertices. Otherwise
// the tip may lie outside the ray while a whole segment crosses the ball.
float padding = 3.2*Radius + 0.035*max(0.0,along);
float lid = along*ray.z/run - 1.08*Radius + 1.4*max(0.0,side-padding)
            + 4.0*max(0.0,-along-1.2*Radius);
float over = clamp(rel.z-lid,-50.0,50.0);
return float3(0,0,-0.5*(over+sqrt(over*over+4.0)));
""", {"Pos": (world, ""), "Ball": (centre, ""), "Eye": (eye, ""), "Radius": (radius, "")},
                 3, 380), P.MP_WORLD_POSITION_OFFSET)
        done(sod, *PLANT, unreal.MaterialUsage.MATUSAGE_VOXELS)
    build_fescue_clump_mesh()
    build_fescue_tuft_meshes()
    return {"leaf": leaf, "wood": wood, "grass": grass}


def plain(name, colour, roughness):
    m = material(name)
    plug(node(m, unreal.MaterialExpressionConstant3Vector, -400, 0, constant=unreal.LinearColor(*colour, 1.0)), P.MP_BASE_COLOR)
    number(m, roughness, P.MP_ROUGHNESS, 150)
    return done(m)


WAVES = """
// Pass 3 (Claude Sonnet 5.6): Multi-scale anti-aliased wind-chopped Atlantic swells (ocean) + gentle ripples (inland mirror lake)
float2 p = WorldPos.xy / 100.0;
float isOcean = saturate(Coastal) * (1.0 - step(1.5, Coastal));
float3 n = float3(0, 0, 1);
for (int i = 0; i < 6; i++)
{
    float a = 0.42 + i * 2.39996;
    float k = 0.55 * pow(1.52, i);
    float2 d = float2(cos(a), sin(a));
    float amp = (i < 3) ? 0.0034 : 0.0018;
    float phase = dot(p, d) * k + Time * sqrt(9.8 * k) * 0.68 + i * 1.73;
    n.xy += d * cos(phase) * amp;
}
// Short, oblique wave packets. Rotate wind locally and attenuate
// slopes once the pixel footprint exceeds a quarter wavelength.
if (PondWind > 0.5)
{
    float gust = sin(dot(p,float2(0.34,0.51))+Time*0.67);
    float2 q = p+float2(0.15,0.21)*gust;
    for (int j=0; j<5; ++j)
    {
        float a = 0.68+0.76*sin(float(j)*4.3);
        float2 heading = float2(cos(a),sin(a));
        float k = 6.0*pow(1.74,j);
        float phase = dot(q,heading)*k-Time*sqrt(9.81*k);
        float visible = 1.0-smoothstep(0.7,2.4,fwidth(phase));
        n.xy += heading*cos(phase)*(0.012+0.005*gust)*visible;
    }
}
float3 lakeN = normalize(n);
float swPx = max(length(ddx(p)), length(ddy(p)));
float2 grad = float2(0.0, 0.0);
float lenW = 46.0;
float ang = 0.6435;
for (int oi = 0; oi < 8; oi++)
{
    float a = ang + sin(float(oi) * 2.399) * 0.75;
    float2 d = float2(cos(a), sin(a));
    float k = 6.2831853 / lenW;
    float2 side = float2(-d.y, d.x);
    float bend = sin(dot(p, side) * k * 0.37 + float(oi) * 1.7) * 1.4;
    float ph = dot(p, d) * k - Time * sqrt(9.81 * k) + bend + float(oi) * 4.13;
    float aa = saturate((lenW / max(swPx, 0.001) - 2.5) / 3.5);
    float slope = lerp(0.085, 0.125, saturate(float(oi) / 5.0));
    float crest = exp(sin(ph) - 1.0);
    grad += d * cos(ph) * crest * slope * 1.45 * aa;
    lenW *= 0.66;
}
float3 seaN = normalize(float3(-grad, 1.0));
return normalize(lerp(lakeN, seaN, isOcean));
"""

WATER_COLOR = """
#define SW_WN(P) (lerp(lerp(frac(sin(dot(floor(P), float2(127.1, 311.7))) * 43758.5453), frac(sin(dot(floor(P) + float2(1.0, 0.0), float2(127.1, 311.7))) * 43758.5453), frac(P).x * frac(P).x * (3.0 - 2.0 * frac(P).x)), lerp(frac(sin(dot(floor(P) + float2(0.0, 1.0), float2(127.1, 311.7))) * 43758.5453), frac(sin(dot(floor(P) + float2(1.0, 1.0), float2(127.1, 311.7))) * 43758.5453), frac(P).x * frac(P).x * (3.0 - 2.0 * frac(P).x)), frac(P).y * frac(P).y * (3.0 - 2.0 * frac(P).y)))
float ndv = saturate(dot(NormalWS, ViewWS));
float fresnel = pow(1.0 - ndv, 4.0);
float2 p = WorldPos.xy / 100.0;
float swell = 0.5 + 0.5 * sin(p.x * 0.045 + p.y * 0.062 + Time * 0.48) * cos(p.x * 0.058 - p.y * 0.036 - Time * 0.38);
// Inland mirror lake: deep crystal sapphire-emerald letting SSR reflect blazing autumn trees & sky!
float3 lakeDeep = lerp(float3(0.002, 0.014, 0.022), float3(0.002, 0.012, 0.030), Autumn);
float3 lakeRefl = lerp(float3(0.028, 0.072, 0.135), float3(0.044, 0.068, 0.125), Autumn);
float3 lakeCol = lerp(lakeDeep, lakeRefl, saturate(fresnel * 0.34 + 0.04));
lakeCol *= 0.68;

// Pass 3 R2: Zero-banding wind-chopped deep Atlantic Ocean (3 non-parallel domain-warped octaves + intermittent broken whitecaps!)
float swPx = max(length(ddx(p)), length(ddy(p)));
float2 warp1 = float2(SW_WN(p / 31.0 + Time * 0.04), SW_WN(p / 31.0 + float2(17.3, 9.1) - Time * 0.03)) - 0.5;
float2 pW = p + warp1 * 18.0;
// 3 non-parallel rotated coordinates (zero horizontal horizon banding!)
float2 r1 = float2(dot(pW, float2(0.84, 0.54)), dot(pW, float2(-0.54, 0.84)));
float2 r2 = float2(dot(pW, float2(-0.32, 0.95)), dot(pW, float2(-0.95, -0.32)));
float2 r3 = float2(dot(pW, float2(0.58, -0.81)), dot(pW, float2(0.81, 0.58)));
float nMacro = SW_WN(r1 / 62.0 - float2(Time * 0.03, 0.0));
float nMid   = SW_WN(r2 / 19.0 + float2(Time * 0.09, -Time * 0.06));
float nChop  = SW_WN(r3 / 5.8  - float2(Time * 0.22, Time * 0.14));
float oWave = saturate(nMacro * 0.40 + nMid * 0.38 + nChop * 0.22);
// Deep marine Atlantic sapphire-navy to rich coastal marine teal (never washed pale silver!)
float3 seaDeep = float3(0.004, 0.024, 0.072);
float3 seaTeal = float3(0.008, 0.076, 0.118);
float3 seaCol = lerp(seaDeep, seaTeal, smoothstep(0.22, 0.82, oWave));
seaCol *= lerp(0.82, 1.24, nMacro);
// Intermittent organic broken whitecaps (strictly localized to steep chop crests, zero horizontal bars!)
float crestNoise = SW_WN(r3 / 3.4 + warp1 * 3.5 - Time * 0.35) * 0.55 + SW_WN(r2 / 8.5 + Time * 0.18) * 0.45;
float farFlecks = SW_WN(r1 / 14.0 + warp1 * 2.2 - Time * 0.12) * SW_WN(r2 / 11.5 + 7.3);
float capNear = smoothstep(0.66, 0.86, crestNoise * 0.55 + oWave * 0.45);
float capFar  = smoothstep(0.52, 0.74, farFlecks) * 0.58;
float foamMask = lerp(capNear, capFar, smoothstep(0.45, 2.4, swPx));
foamMask *= smoothstep(0.32, 0.70, nMacro);
seaCol = lerp(seaCol, float3(0.82, 0.88, 0.92), saturate(foamMask * 0.88));

float isFantasyWater = smoothstep(1.5, 2.5, Coastal);
float3 baseWater = lerp(lakeCol, seaCol, saturate(Coastal));
float patchN = 0.5 + 0.5 * sin(p.x * 0.08 + p.y * 0.06 + Time * 0.12) * cos(p.x * 0.05 - p.y * 0.09);
float c1 = 1.0 - abs(sin(p.x * 1.15 + p.y * 0.85 + Time * 0.95));
float c2 = 1.0 - abs(cos(p.x * 0.92 - p.y * 1.25 - Time * 0.82));
float caustic = pow(saturate(c1 * c2), 4.0);
float3 fanDeep = lerp(float3(0.005, 0.032, 0.095), float3(0.010, 0.030, 0.075), Autumn);
float3 fanEmerald = lerp(float3(0.008, 0.115, 0.098), float3(0.016, 0.092, 0.082), Autumn);
float3 fanRefl = float3(0.22, 0.48, 0.68);
float3 fanCol = lerp(fanDeep, fanEmerald, smoothstep(0.25, 0.75, patchN * 0.65 + swell * 0.35));
fanCol += float3(0.025, 0.165, 0.145) * caustic * (0.25 + 0.75 * ndv);
fanCol = lerp(fanCol, fanRefl, saturate(fresnel * 0.62));
// Coastal ~3.0: Block pixelated voxel azure water (3 discrete azure depth bands + crisp voxel sparkle)
float isBlockWater = smoothstep(2.5, 3.2, Coastal) * (1.0 - smoothstep(3.5, 4.0, Coastal));
float2 vCell = floor(p / 1.40);
float vHash = frac(sin(dot(vCell, float2(127.1, 311.7))) * 43758.5453);
float vWave = 0.5 + 0.5 * sin(vCell.x * 0.45 + vCell.y * 0.35 + Time * 1.2);
float vStep = floor((vHash * 0.50 + vWave * 0.50) * 3.0) / 2.0;
float3 blkCol = lerp(float3(0.032, 0.25, 0.66), float3(0.095, 0.48, 0.86), vStep);
blkCol += float3(0.14, 0.24, 0.30) * step(0.88, vHash * 0.6 + vWave * 0.4);

// Coastal ~4.0: Tecknat storybook illustrated turquoise water (broad organic swells, zero grid stripes!)
float isCartWater = smoothstep(3.5, 4.2, Coastal);
float cWarp = sin(p.x * 0.08 + p.y * 0.06 + Time * 0.35) * 2.8 + cos(p.x * 0.05 - p.y * 0.09) * 2.2;
float cSwell = 0.5 + 0.5 * sin((p.x * 0.11 + p.y * 0.07) + cWarp * 0.45 + Time * 0.45);
float cRim = smoothstep(0.78, 0.94, 0.5 + 0.5 * sin(p.x * 0.16 - p.y * 0.12 + cWarp * 0.65));
float3 cartCol = lerp(float3(0.045, 0.44, 0.74), float3(0.13, 0.70, 0.86), smoothstep(0.22, 0.78, cSwell));
cartCol = lerp(cartCol, float3(0.84, 0.96, 0.98), cRim * 0.28);

#undef SW_WN
float3 outW = lerp(baseWater, fanCol, isFantasyWater);
outW = lerp(outW, blkCol, isBlockWater);
outW = lerp(outW, cartCol, isCartWater);
return outW;
"""

OCEAN_FOAM_CODE = """
// Organic domain-warped lacy Atlantic breaking surf (golden-angle rotated octaves — ZERO grid/polka-dots!)
float2 p = WorldPos.xy / 100.0;
float2 c = (Uv - 0.5) * 2.0;
float dist2 = dot(c, c);
float warpX = sin(p.x * 0.27 + p.y * 0.19 + Time * 0.55) + 0.5 * cos(p.x * 0.61 - p.y * 0.48 - Time * 0.42);
float warpY = cos(p.x * 0.23 - p.y * 0.31 + Time * 0.48) + 0.5 * sin(p.x * 0.53 + p.y * 0.67 + Time * 0.38);
float2 q = p + float2(warpX, warpY) * 1.85;
float edgeWarp = (warpX * 0.14 + warpY * 0.11);
float radial = pow(saturate(1.0 - dist2 + edgeWarp), 1.45);
float fbm = 0.0;
float amp = 0.52;
for (int i = 0; i < 4; i++)
{
    float ang = 0.37 + i * 2.39996;
    float2 d = float2(cos(ang), sin(ang));
    float freq = 0.34 * pow(1.88, i);
    fbm += (0.5 + 0.5 * sin(dot(q, d) * freq + Time * (0.8 + i * 0.35) + i * 1.9)) * amp;
    amp *= 0.54;
}
float lace = pow(smoothstep(0.32, 0.84, fbm), 1.65);
float fine = 0.5 + 0.5 * sin(q.x * 2.1 - q.y * 1.7 + Time * 1.4) * cos(q.x * 1.5 + q.y * 2.4 - Time * 1.1);
float surfRing = smoothstep(0.08, 0.55, radial) * (0.18 + 0.82 * lace) * (0.62 + 0.38 * fine);
float core = pow(radial, 3.0) * (0.42 + 0.58 * fine);
return saturate(surfRing * 1.15 + core * 0.72);
"""


def mirror_pond():
    # A local, once-per-hole HDR capture. Intersect the reflected ray with
    # a bank proxy to reduce sliding when the player moves along the shore.
    m = material("M_MirrorPond", shading_model=unreal.MaterialShadingModel.MSM_UNLIT)
    wp = node(m, unreal.MaterialExpressionWorldPosition, -1300, 40)
    eye = node(m, unreal.MaterialExpressionCameraVectorWS, -1300, 150)
    clock = node(m, unreal.MaterialExpressionTime, -1300, 250)
    surface = code(m, """
float2 p = WorldPos.xy * 0.01;
float2 slope = 0;
float gust = 0.64+0.29*sin(dot(p,float2(0.43,-0.27))+Time*0.55);
for (int i=0;i<7;++i) {
    float a=0.36+0.89*sin(i*3.86);
    float2 d=float2(cos(a),sin(a));
    float k=3.31*pow(1.70,i);
    float phi=k*dot(p,d)-sqrt(9.81*k)*Time+0.83*sin(p.y*0.36+p.x*0.53+i);
    float aa=1.0-smoothstep(0.66,2.4,fwidth(phi));
    slope+=d*cos(phi)*(0.012+0.008*gust)*aa;
}
float3 n=normalize(float3(slope,1.0));
float3 r=reflect(-Eye,n);
float3 ray=r;
float fresnel=0.021+0.979*pow(1.0-saturate(dot(Eye,n)),5);
return float4(ray,fresnel);
""", {"WorldPos": (wp,""), "Eye": (eye,""), "Time": (clock,"")}, 4, -280)
    def sample(direction, step):
        probe = node(m, unreal.MaterialExpressionTextureSampleParameterCube, -450, -400-300*step,
                     parameter_name="BankSky", texture=unreal.EditorAssetLibrary.load_asset("/Engine/EngineResources/DefaultTextureCube"))
        if not edit.connect_material_expressions(direction,"",probe,"UVs"):
            raise RuntimeError("Missing pond reflection coordinate")
        return probe
    ray = code(m,"return Ray.xyz;", {"Ray": (surface,"")},3,-510)
    cube = sample(ray,0)
    # Alpha holds axial scene depth in cm. Correct for cube face
    # orientation and project the hit back onto the water reflection ray.
    for step in (1,2):
        ray = code(m, """
float3 q = WorldPos*0.01 - float3(144.0,36.0,-0.15);
float radial = Depth*0.01 / max(abs(D.x),max(abs(D.y),abs(D.z)));
float3 r = Reflected.xyz;
float along = dot(q,r);
float disc = radial*radial-dot(q,q)+along*along;
float distance = max(0.0,sqrt(max(disc,0.0))-along);
float3 nearRay = normalize(q + r*distance);
float reliable = smoothstep(0.5,4.0,disc)*(1.0-smoothstep(150.0,460.0,radial));
return normalize(lerp(r,nearRay,reliable));
""", {"Depth":(cube,"A"),"D":(ray,""),"WorldPos":(wp,""),"Reflected":(surface,"")},3,-500-step*300)
        cube = sample(ray,step)
    plug(code(m, """
float3 bed = float3(0.013,0.038,0.022);
return lerp(bed,clamp(Environment,0.0,8.0),saturate(Ray.w));
""", {"Environment": (cube,"RGB"),"Ray": (surface,"")},3,120),P.MP_EMISSIVE_COLOR)
    done(m)


def water(tex):
    m = material("M_Water", tangent_space_normal=False)
    wp = node(m, unreal.MaterialExpressionWorldPosition, -1100, 120)
    coastal = node(m, unreal.MaterialExpressionScalarParameter, -1100, 260, parameter_name="Coastal", default_value=0.0)
    autumn = node(m, unreal.MaterialExpressionScalarParameter, -1100, 310, parameter_name="Autumn", default_value=0.0)
    tm = node(m, unreal.MaterialExpressionTime, -1100, 370)
    n_wave = code(m, WAVES, {
        "PondWind": (node(m, unreal.MaterialExpressionScalarParameter, -1100, 410, parameter_name="PondWind", default_value=0.0), ""),
        "WorldPos": (wp, ""),
        "Time": (tm, ""),
        "Coastal": (coastal, ""),
    }, 3, 150)
    col = code(m, WATER_COLOR, {
        "NormalWS": (n_wave, ""),
        "ViewWS": (node(m, unreal.MaterialExpressionCameraVectorWS, -900, -100), ""),
        "WorldPos": (wp, ""),
        "Time": (tm, ""),
        "Coastal": (coastal, ""),
        "Autumn": (autumn, ""),
    }, 3, -180)
    rough = code(m, "float isOcean = saturate(Coastal) * (1.0 - step(1.5, Coastal)); float isStyl = step(2.5, Coastal); return lerp(lerp(0.020, 0.28, isOcean), 0.30, isStyl);", {"Coastal": (coastal, "")}, 1, 20)
    spec = code(m, "float isOcean = saturate(Coastal) * (1.0 - step(1.5, Coastal)); float isStyl = step(2.5, Coastal); return lerp(lerp(0.72, 0.08, isOcean), 0.14, isStyl);", {"Coastal": (coastal, "")}, 1, 90)
    plug(spec, P.MP_SPECULAR)
    plug(col, P.MP_BASE_COLOR)
    number(m, 0.06, P.MP_METALLIC, -40)
    plug(rough, P.MP_ROUGHNESS)
    plug(n_wave, P.MP_NORMAL)
    done(m)

    # Frothy turquoise-white breaking shoreline surf & sea foam along coastal cliffs
    foam = material("M_OceanFoam", blend_mode=unreal.BlendMode.BLEND_TRANSLUCENT, two_sided=True)
    f_wp = node(foam, unreal.MaterialExpressionWorldPosition, -900, -100)
    f_uv = node(foam, unreal.MaterialExpressionTextureCoordinate, -900, 20)
    f_tm = node(foam, unreal.MaterialExpressionTime, -900, 120)
    froth = code(foam, OCEAN_FOAM_CODE, {"WorldPos": (f_wp, ""), "Uv": (f_uv, ""), "Time": (f_tm, "")}, 1, 0)
    f_col = code(foam, "return lerp(float3(0.14, 0.28, 0.36), float3(0.94, 0.97, 0.99), smoothstep(0.18, 0.62, F));", {"F": (froth, "")}, 3, -120)
    plug(f_col, P.MP_BASE_COLOR)
    plug(code(foam, "return saturate(pow(F, 1.25) * 0.76);", {"F": (froth, "")}, 1, 100), P.MP_OPACITY)
    number(foam, 0.32, P.MP_ROUGHNESS, 180)
    done(foam)

    # Animated cascading waterfall sheet (scrolling foam ribbons, parameterized Tint & Glow)
    wf = material("M_Waterfall", blend_mode=unreal.BlendMode.BLEND_TRANSLUCENT, two_sided=True)
    wf_wp = node(wf, unreal.MaterialExpressionWorldPosition, -950, -140)
    wf_uv = node(wf, unreal.MaterialExpressionTextureCoordinate, -950, -20)
    wf_tm = node(wf, unreal.MaterialExpressionTime, -950, 90)
    wf_tint = node(wf, unreal.MaterialExpressionVectorParameter, -950, 210, parameter_name="Tint", default_value=unreal.LinearColor(0.10, 0.68, 0.82, 1.0))
    wf_glow = node(wf, unreal.MaterialExpressionScalarParameter, -950, 340, parameter_name="Glow", default_value=0.18)
    wf_data = code(wf, WATERFALL_CODE, {"WorldPos": (wf_wp, ""), "Uv": (wf_uv, ""), "Time": (wf_tm, "")}, 2, -20)
    wf_col = code(wf, "return lerp(Tint.rgb, float3(0.95, 0.99, 1.00), smoothstep(0.18, 0.78, D.x));", {"D": (wf_data, ""), "Tint": (wf_tint, "")}, 3, -140)
    wf_em = code(wf, "return lerp(Tint.rgb * 0.65, float3(0.92, 0.98, 1.00), D.x) * Glow;", {"D": (wf_data, ""), "Tint": (wf_tint, ""), "Glow": (wf_glow, "")}, 3, 20)
    wf_op = code(wf, "return saturate(D.y * 0.92);", {"D": (wf_data, "")}, 1, 140)
    plug(wf_col, P.MP_BASE_COLOR)
    plug(wf_em, P.MP_EMISSIVE_COLOR)
    plug(wf_op, P.MP_OPACITY)
    number(wf, 0.16, P.MP_ROUGHNESS, 220)
    done(wf)

    # Radiant enchanted crystal spire material for Magic Golf (parameterized Tint)
    crys = material("M_MagicCrystal")
    c_tint = node(crys, unreal.MaterialExpressionVectorParameter, -700, -80, parameter_name="Tint", default_value=unreal.LinearColor(0.18, 0.72, 1.0, 1.0))
    c_col = code(crys, "return Tint.rgb * 0.85 + float3(0.15, 0.15, 0.18);", {"Tint": (c_tint, "")}, 3, -100)
    c_em = code(crys, "return Tint.rgb * 1.35;", {"Tint": (c_tint, "")}, 3, 40)
    plug(c_col, P.MP_BASE_COLOR)
    plug(c_em, P.MP_EMISSIVE_COLOR)
    number(crys, 0.10, P.MP_ROUGHNESS, 140)
    done(crys)

    # Monumental textured alpine/volcanic mountain range material with real triplanar rock normal mapping & crag texture
    peak = material("M_AlpinePeak", tangent_space_normal=False)
    pk_wp = node(peak, unreal.MaterialExpressionWorldPosition, -1100, -240)
    pk_wn = node(peak, unreal.MaterialExpressionVertexNormalWS, -1100, -120)
    pk_rt = node(peak, unreal.MaterialExpressionVectorParameter, -1100, 0, parameter_name="RockTint", default_value=unreal.LinearColor(0.18, 0.20, 0.22, 1.0))
    pk_sn = node(peak, unreal.MaterialExpressionScalarParameter, -1100, 130, parameter_name="SnowAmt", default_value=0.0)
    pk_bz = node(peak, unreal.MaterialExpressionScalarParameter, -1100, 240, parameter_name="BaseZ", default_value=0.0)
    pk_ph = node(peak, unreal.MaterialExpressionScalarParameter, -1100, 350, parameter_name="PeakH", default_value=18000.0)
    pk_det = node(peak, unreal.MaterialExpressionTextureObject, -1100, 470, texture=tex["T_forest_albedo"])
    pk_det.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_COLOR)
    pk_nrm_t = node(peak, unreal.MaterialExpressionTextureObject, -1100, 600, texture=tex["T_sand_nr"])
    pk_nrm_t.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_LINEAR_COLOR)
    pk_col = code(peak, """
float3 n = normalize(WorldNrm);
float slope = 1.0 - saturate(n.z);
float h = saturate((WorldPos.z - BaseZ) / max(1000.0, PeakH));
float2 uvA = (WorldPos.xy + WorldPos.z * 0.7) / 1400.0;
float2 uvB = (WorldPos.yz * 1.1 - WorldPos.x * 0.6) / 420.0;
float lumA = dot(Texture2DSample(Det, DetSampler, uvA).rgb, float3(0.33, 0.34, 0.33));
float lumB = dot(Texture2DSample(Det, DetSampler, uvB).rgb, float3(0.33, 0.34, 0.33));
float crag = saturate(lumA * 1.2 + lumB * 0.85);
float3 rockCol = RockTint.rgb * lerp(0.52, 1.38, crag);
float3 lushCol = lerp(float3(0.028, 0.088, 0.024), float3(0.055, 0.135, 0.036), crag);
float rockMask = smoothstep(0.20, 0.54, h + slope * 0.65 - (lumA - 0.3) * 0.4);
float3 col = lerp(lushCol, rockCol, rockMask);
float snowMask = smoothstep(0.58, 0.82, h - slope * 0.38 + (lumB - 0.3) * 0.35) * SnowAmt;
col = lerp(col, float3(0.84, 0.89, 0.96), saturate(snowMask));
return col;
""", {
        "WorldPos": (pk_wp, ""), "WorldNrm": (pk_wn, ""), "RockTint": (pk_rt, ""),
        "SnowAmt": (pk_sn, ""), "BaseZ": (pk_bz, ""), "PeakH": (pk_ph, ""), "Det": (pk_det, ""),
    }, 3, -80)
    pk_nrm = code(peak, """
float2 uvN1 = (WorldPos.xy + WorldPos.z * 0.65) / 680.0;
float2 uvN2 = (WorldPos.yz - WorldPos.x * 0.55) / 240.0;
float3 s1 = Texture2DSample(NrmT, NrmTSampler, uvN1).rgb * 2.0 - 1.0;
float3 s2 = Texture2DSample(NrmT, NrmTSampler, uvN2).rgb * 2.0 - 1.0;
float2 t = s1.xy * 0.75 + s2.xy * 0.55;
return normalize(WorldNrm + float3(t.x, t.y, (t.x - t.y) * 0.30));
""", {"WorldPos": (pk_wp, ""), "WorldNrm": (pk_wn, ""), "NrmT": (pk_nrm_t, "")}, 3, 140)
    plug(pk_col, P.MP_BASE_COLOR)
    plug(pk_nrm, P.MP_NORMAL)
    number(peak, 0.90, P.MP_ROUGHNESS, 220)
    return done(peak)



WATERFALL_CODE = """
// Translucent 3-layer cascading water filaments + wispy organic sides + dissolving mist foot (ZERO horizontal bar!)
struct FWf
{
    float H(float2 p) { float3 q = frac(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return frac((q.x + q.y) * q.z); }
    float N(float2 p)
    {
        float2 i = floor(p), f = frac(p); f = f * f * (3.0 - 2.0 * f);
        return lerp(lerp(H(i), H(i + float2(1.0, 0.0)), f.x), lerp(H(i + float2(0.0, 1.0)), H(i + 1.0), f.x), f.y);
    }
    float F(float2 p) { return 0.57 * N(p) + 0.29 * N(p * 2.03 + 11.7) + 0.14 * N(p * 4.01 + 37.1); }
} W;
float u = saturate(Uv.x), v = saturate(Uv.y), t = Time;
float seed = (WorldPos.x + WorldPos.y) * 0.0006;
float fall = sqrt(v + 0.12);
float warp = (W.F(float2(u * 3.0 + seed, v * 3.0 - t * 0.55)) - 0.5) * 0.11;
float x = u + warp * (0.35 + v);
float a = W.F(float2(x *  9.0 + seed,       fall *  4.0 - t * 1.10));
float b = W.F(float2(x * 19.0 + seed + 5.3, fall *  7.0 - t * 2.05));
float c = W.F(float2(x * 41.0 + seed + 9.1, fall * 11.0 - t * 3.20));
float body    = smoothstep(0.40, 0.72, a);
float strands = smoothstep(0.48, 0.76, b);
float streaks = smoothstep(0.62, 0.84, c);
float gaps    = smoothstep(0.30, 0.52, W.F(float2(x * 6.0 - seed, fall * 2.2 - t * 0.7)));
float wisp = (W.F(float2(v * 9.0 - t * 1.4, u * 3.0 + seed)) - 0.5) * 0.20;
float side = smoothstep(0.02, 0.27, min(u, 1.0 - u) + wisp) * smoothstep(0.0, 0.06, min(u, 1.0 - u));
float n     = W.F(float2(u * 11.0 + seed, t * 0.8));
float crest = smoothstep(0.0, 0.18, v - n * 0.07);
float foot  = (1.0 - smoothstep(0.68, 0.98, v + (n - 0.5) * 0.22)) * (1.0 - smoothstep(0.90, 1.0, v));
float water = saturate(body * 0.34 + strands * 0.36 + streaks * 0.30) * lerp(0.18, 1.0, gaps);
float puff  = W.F(float2(u * 7.0 + t * 0.18, v * 9.0 - t * 0.45));
float mist  = smoothstep(0.66, 0.84, v) * (1.0 - smoothstep(0.86, 1.0, v)) * smoothstep(0.30, 0.80, puff);
float alpha = saturate(water * foot * 0.86 + mist * 0.30) * side * crest;
float foam  = saturate(strands * 0.40 + streaks * 0.55 + mist * 0.50 + body * 0.12);
return float2(foam, alpha);
"""

ALPINE_PEAK_CODE = """
// Triplanar rocky alpine/volcanic mountain strata with slope-dependent cliffs, forested base & optional snow-dusted peaks
float3 n = normalize(WorldNrm);
float slope = 1.0 - saturate(n.z);
float h = saturate((WorldPos.z - BaseZ) / max(1000.0, PeakH));
float2 p = WorldPos.xy * 0.00014;
float n1 = 0.5 + 0.5 * sin(p.x * 9.3 + p.y * 7.1 + WorldPos.z * 0.0007);
float n2 = 0.5 + 0.5 * cos(p.x * 21.7 - p.y * 18.4 - WorldPos.z * 0.0014);
float n3 = 0.5 + 0.5 * sin(p.x * 47.0 + cos(p.y * 39.0) * 1.7 + WorldPos.z * 0.0031);
float crag = saturate(n1 * 0.48 + n2 * 0.34 + n3 * 0.18);
float3 rockDark = RockTint.rgb * (0.58 + 0.24 * crag);
float3 rockLight = RockTint.rgb * (0.90 + 0.22 * crag);
float3 rockCol = lerp(rockDark, rockLight, saturate(slope * 0.85 + crag * 0.35));
float3 lushCol = lerp(float3(0.034, 0.100, 0.028), float3(0.064, 0.152, 0.040), crag);
float rockMask = smoothstep(0.22, 0.56, h + slope * 0.48 - 0.10 * crag);
float3 col = lerp(lushCol, rockCol, rockMask);
// Natural high-altitude alpine snow ridges when SnowAmt > 0 (e.g. Magic Golf alpine peaks)
float snowMask = smoothstep(0.54, 0.78, h - slope * 0.30 + (crag - 0.5) * 0.18) * SnowAmt;
col = lerp(col, float3(0.86, 0.91, 0.97), saturate(snowMask));
return col;
"""

FLAG_WAVE = """
float pin = saturate(Uv.x);
float w = sin(Time * 5.2 - pin * 6.5) * 4.5 + sin(Time * 8.7 - pin * 11.0 + Uv.y * 3.0) * 1.8;
return float3(w * pin * pin, 0.0, sin(Time * 3.4 - pin * 4.0) * 1.2 * pin);
"""


def sky_cloud():
    """Soft-edged low clouds, shaded from below and lit along the crown."""
    m = material("M_SkyCloud", blend_mode=unreal.BlendMode.BLEND_TRANSLUCENT, two_sided=False)
    m.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_UNLIT)
    n = node(m, unreal.MaterialExpressionVertexNormalWS, -900, -160)
    v = node(m, unreal.MaterialExpressionCameraVectorWS, -900, 0)
    w = node(m, unreal.MaterialExpressionWorldPosition, -900, 160)
    data = code(m, """
float3 p = Wp * .00052;
float broad = sin(p.x + sin(p.y * 1.4)) * cos(p.y * .73 + p.z);
float detail = cos(p.z * 2.7 + p.x * 2.3) * sin(p.y * 3.5 + broad);
float facing = saturate(dot(normalize(N), normalize(V)));
float haze = smoothstep(.10,.93,facing + .15*broad + .07*detail);
float sun = saturate(.62 + .32*N.z - .16*N.y + .14*broad + .06*detail);
return float2(haze*(.49 + .19*broad + .09*detail),sun);
""", {"N": (n, ""), "V": (v, ""), "Wp": (w, "")}, 2, 0)
    plug(code(m, "return D.x;", {"D": (data, "")}, 1, 200), P.MP_OPACITY)
    plug(code(m, "return lerp(float3(.45,.64,.85),float3(1.7,1.64,1.48),D.y);",
              {"D": (data, "")}, 3, -120), P.MP_EMISSIVE_COLOR)
    done(m, unreal.MaterialUsage.MATUSAGE_INSTANCED_STATIC_MESHES)


def sky_cliff(tex):
    """Continuous grass, moss and stone for the floating shelves only."""
    m = material("M_SkyCliff")
    wp = node(m, unreal.MaterialExpressionWorldPosition, -950, -240)
    uv = node(m, unreal.MaterialExpressionTextureCoordinate, -950, -100)
    grain = node(m, unreal.MaterialExpressionTextureObject, -950, 30, texture=tex["T_forest_albedo"])
    grain.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_COLOR)
    colour = code(m, """
// Two oblique projections keep the detail visible on the walls and keel.
float3 p = Wp * 0.01;
float2 a = p.xy + p.z * float2(0.61, -0.84);
float2 b = p.yz + p.x * float2(-0.74, 0.43);
float fine = Texture2DSample(Grain, GrainSampler, a / 3.8).g;
float coarse = Texture2DSample(Grain, GrainSampler, b / 19.0).g;
float vein = sin(dot(p, float3(0.37, 0.28, 0.53)) + 4.0 * coarse + sin(b.x * 0.83));
float fracture = smoothstep(-0.5, 0.55, vein + fine * 1.8);
float3 rock = lerp(float3(0.105,0.091,0.073), float3(0.26,0.215,0.153), fracture);
rock *= (0.72 + 1.8 * fine + coarse) * lerp(1.0,0.58,smoothstep(2.0,11.0,Rim.x));
float3 grass = lerp(float3(0.14,0.26,0.035), float3(0.31,0.20,0.041), Rim.y);
float fringe = Rim.x - 2.8 * coarse - 1.3 * fine - 0.27 * vein;
float3 moss = lerp(float3(0.048,0.091,0.017), grass, 1.0-smoothstep(0.0,1.1,Rim.x));
return lerp(moss * (0.74 + 1.7 * fine), rock, smoothstep(0.48,1.15,fringe));
""", {"Wp": (wp, ""), "Rim": (uv, ""), "Grain": (grain, "")}, 3, -120)
    plug(colour, P.MP_BASE_COLOR)
    number(m, 0.92, P.MP_ROUGHNESS, 60)
    number(m, 0.14, P.MP_SPECULAR, 120)
    done(m)


def course_details(tex):
    # Waving tournament crimson flag
    # Per-hole championship flag cloth: FlagTex (crimson fabric + hole number) on UV1,
    # while UV0 stays the pole-to-fly coordinate that drives the flutter.
    flag = material("M_Flag", two_sided=True)
    f_tex = node(flag, unreal.MaterialExpressionTextureSampleParameter2D, -600, -120, parameter_name="FlagTex", texture=tex["T_oak_2_A"])
    f_tex.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_COLOR)
    f_uv1 = node(flag, unreal.MaterialExpressionTextureCoordinate, -900, -120, coordinate_index=1)
    edit.connect_material_expressions(f_uv1, "", f_tex, "UVs")
    plug(f_tex, P.MP_BASE_COLOR, "RGB")
    number(flag, 0.78, P.MP_ROUGHNESS, 0)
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
    t_nrm = node(timber, unreal.MaterialExpressionTextureSampleParameter2D, -700, 120, parameter_name="Normal", texture=tex["T_oak_0_N"], sampler_type=unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL)
    plug(t_nrm, P.MP_NORMAL, "RGB")
    number(timber, 0.78, P.MP_ROUGHNESS, 60)
    number(timber, 0.22, P.MP_SPECULAR, 120)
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
    dt_nrm = node(dtimber, unreal.MaterialExpressionTextureSampleParameter2D, -700, 120, parameter_name="Normal", texture=tex["T_oak_0_N"], sampler_type=unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL)
    plug(dt_nrm, P.MP_NORMAL, "RGB")
    number(dtimber, 0.82, P.MP_ROUGHNESS, 60)
    number(dtimber, 0.20, P.MP_SPECULAR, 120)
    done(dtimber)


    # Warm weathered gravel / slate cart path (GSPro-grade winding paths)
    gpath = material("M_GravelPath")
    gp_wp = node(gpath, unreal.MaterialExpressionWorldPosition, -1100, -160)
    gp_col = code(gpath, """
float2 p = Wp.xy / 120.0;
float n1 = frac(sin(dot(floor(p * 18.0), float2(12.9898, 78.233))) * 43758.5453);
float n2 = 0.5 + 0.5 * sin(p.x * 3.1 + sin(p.y * 2.4)) * cos(p.y * 2.7 - p.x * 1.9);
float3 base = lerp(float3(0.095, 0.082, 0.065), float3(0.155, 0.138, 0.112), n2 * 0.7 + n1 * 0.3);
return base;
""" , {"Wp": (gp_wp, "")}, 3, -120)
    plug(gp_col, P.MP_BASE_COLOR)
    number(gpath, 0.88, P.MP_ROUGHNESS, 60)
    number(gpath, 0.18, P.MP_SPECULAR, 120)
    done(gpath)

    # Lush golden-ochre tall fescue & autumn wildflower bank tufts
    wf = material("M_Wildflower", two_sided=True)
    wf_wp = node(wf, unreal.MaterialExpressionWorldPosition, -1100, -160)
    wf_uv = node(wf, unreal.MaterialExpressionTextureCoordinate, -1100, -20)
    wf_col = code(wf, """
float h = saturate(Uv.y);
float patch = 0.5 + 0.5 * sin(Wp.x * 0.0085 + cos(Wp.y * 0.0072) * 2.0);
float blossom = step(0.86, h) * step(0.76, frac(sin(dot(floor(Wp.xy * 0.045), float2(37.1, 91.7))) * 43758.5));
float3 base = lerp(float3(0.18, 0.14, 0.032), float3(0.48, 0.34, 0.058), h);
float3 warm = lerp(base, float3(0.42, 0.21, 0.032), patch * 0.45);
float3 flower = lerp(float3(0.55, 0.44, 0.12), float3(0.48, 0.28, 0.36), frac(Wp.x * 0.013));
return lerp(warm, flower, blossom);
""" , {"Wp": (wf_wp, ""), "Uv": (wf_uv, "")}, 3, -120)
    plug(wf_col, P.MP_BASE_COLOR)
    number(wf, 0.68, P.MP_ROUGHNESS, 60)
    number(wf, 0.22, P.MP_SPECULAR, 120)
    done(wf)
    # Deep russet-brown & pine-moss autumn forest floor for forested mountain slopes
    ff = material("M_DarkForestFloor")
    ff_wp = node(ff, unreal.MaterialExpressionWorldPosition, -1100, -160)
    ff_col = code(ff, """
float2 p = Wp.xy / 900.0;
float n = 0.5 + 0.5 * sin(p.x * 2.3 + cos(p.y * 2.1) * 1.8) * cos(p.y * 1.9 - p.x * 1.4);
return lerp(float3(0.038, 0.030, 0.012), float3(0.095, 0.052, 0.014), n);
""", {"Wp": (ff_wp, "")}, 3, -120)
    plug(ff_col, P.MP_BASE_COLOR)
    number(ff, 0.94, P.MP_ROUGHNESS, 60)
    number(ff, 0.08, P.MP_SPECULAR, 120)
    done(ff)

    lipm = material("M_TurfLip")
    lip_wp = node(lipm, unreal.MaterialExpressionWorldPosition, -1100, -160)
    lip_col = code(lipm, """
float2 p = Wp.xy / 100.0;
float n = 0.5 + 0.5 * sin(p.x * 3.1 + p.y * 2.3) * cos(p.y * 2.7 - p.x * 1.9);
float f = 0.5 + 0.5 * sin(p.x * 17.0 - p.y * 13.0);
float3 c = lerp(float3(0.040, 0.070, 0.018), float3(0.075, 0.105, 0.028), n);
return lerp(c, float3(0.110, 0.105, 0.036), f * 0.25);
""", {"Wp": (lip_wp, "")}, 3, -120)
    plug(lip_col, P.MP_BASE_COLOR)
    number(lipm, 0.92, P.MP_ROUGHNESS, 60)
    number(lipm, 0.10, P.MP_SPECULAR, 120)
    done(lipm)

    # Bespoke championship tee sign plaque driven by dynamic per-hole 1024x640 SignTex
    plaque = material("M_Plaque")
    p_tex = node(plaque, unreal.MaterialExpressionTextureSampleParameter2D, -600, -120, parameter_name="SignTex", texture=tex["T_oak_2_A"])
    p_tex.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_COLOR)
    plug(p_tex, P.MP_BASE_COLOR, "RGB")
    number(plaque, 0.38, P.MP_ROUGHNESS, 40)
    number(plaque, 0.34, P.MP_SPECULAR, 100)
    done(plaque)

    block_turf(tex)

    # Commercial-grade PBR micro-textured voxel block shader (supports BOTH VertexColor ProceduralMesh AND ISM Tint+MatChannel!)
    vb = material("M_VoxelBlock", tangent_space_normal=False)
    vb_vc = node(vb, unreal.MaterialExpressionVertexColor, -1100, -240)
    vb_wp = node(vb, unreal.MaterialExpressionWorldPosition, -1100, -100)
    vb_wn = node(vb, unreal.MaterialExpressionVertexNormalWS, -1100, 40)
    vb_tint = node(vb, unreal.MaterialExpressionVectorParameter, -1100, 180, parameter_name="Tint", default_value=unreal.LinearColor(1.0, 1.0, 1.0, 1.0))
    vb_mch  = node(vb, unreal.MaterialExpressionScalarParameter, -1100, 320, parameter_name="MatChannel", default_value=-1.0)
    vb_col = code(vb, "// matId bands: stone < 0.18, grass < 0.42, timber < 0.65, terracotta < 0.88, snow >= 0.88\n// Assumes albedo = vertex colour * Tint\nfloat matId = (MatCh >= 0.0) ? MatCh : VcA;\nfloat3 N = normalize(Wn);\nfloat3 P = Wp - N * 1.3;\nfloat px = max(length(ddx(Wp)), length(ddy(Wp)));\n\nfloat3 an = abs(N);\nfloat3 dom = (an.z * 1.002 >= an.x && an.z * 1.002 >= an.y) ? float3(0,0,1) : ((an.x * 1.001 >= an.y) ? float3(1,0,0) : float3(0,1,0));\nfloat3 tang = 1.0 - dom;\n\nfloat3 d50 = abs(frac(Wp / 50.0 + 0.5) - 0.5) * 50.0 + dom * 100000.0;\nfloat3 d100 = abs(frac(Wp / 100.0 + 0.5) - 0.5) * 100.0 + dom * 100000.0;\nfloat e50 = min(d50.x, min(d50.y, d50.z));\nfloat e100 = min(d100.x, min(d100.y, d100.z));\nfloat bw = max(2.4, px * 1.25);\nfloat bfade = saturate(3.6 / bw);\nfloat seam50 = (1.0 - smoothstep(0.0, bw, e50)) * bfade;\nfloat seam100 = (1.0 - smoothstep(0.0, bw * 1.4, e100)) * bfade;\nfloat rim = smoothstep(bw * 0.8, bw * 1.5, e50) * (1.0 - smoothstep(bw * 1.5, bw * 2.8, e50)) * bfade;\nfloat contact = 1.0 - smoothstep(0.0, 11.0, e100);\n\nfloat3 c16 = floor(P / 16.0);\nfloat3 q = frac(c16 * 0.1031);\nq += dot(q, q.yzx + 33.33);\nfloat h16 = frac((q.x + q.y) * q.z);\nq = frac(floor(P / 100.0) * 0.1137 + 0.19);\nq += dot(q, q.yzx + 33.33);\nfloat h100 = frac((q.x + q.y) * q.z);\nq = frac(floor(P / 8.0) * 0.0973 + 0.41);\nq += dot(q, q.yzx + 33.33);\nfloat h8 = frac((q.x + q.y) * q.z);\nfloat fade16 = saturate(14.0 / max(px, 0.001));\nfloat fade8 = saturate(7.0 / max(px, 0.001));\nfloat g16 = (h16 - 0.5) * fade16;\nfloat g8 = (h8 - 0.5) * fade8;\n\nfloat3 col = Vc * Tint;\nfloat camD0 = length(Wp - CamPos) / 100.0;\nfloat seamStr = 0.110;\nfloat rimStr = 0.07;\n\nif (matId < 0.18)\n{\n    float warp = sin(Wp.x * 0.021 + Wp.y * 0.013) * 13.0 + sin(Wp.y * 0.037 - Wp.x * 0.009) * 7.0;\n    float strata = sin((Wp.z + warp) * 0.085) * 0.65 + sin((Wp.z - warp * 0.6) * 0.031) * 0.35;\n    col *= lerp(float3(0.86, 0.91, 1.02), float3(1.12, 1.03, 0.89), saturate(strata * 0.8 + 0.5));\n    col *= 1.0 + (h100 - 0.5) * 0.22 + g16 * 0.24 + g8 * 0.16;\n    col *= 1.0 - step(0.91, h16) * 0.18 * fade16;\n    seamStr = 0.190;\n    rimStr = 0.18;\n}\nelse if (matId < 0.42)\n{\n    float meadow = sin(dot(Wp.xy, float2(0.00913, 0.00524)) + 1.7 * sin(dot(Wp.xy, float2(-0.0041, 0.0083))));\n    float patchv = sin(dot(Wp.xy, float2(-0.0177, 0.0231)) + 2.0 * sin(dot(Wp.xy, float2(0.0199, 0.0071))));\n    col *= lerp(float3(0.84, 0.93, 0.92), float3(1.13, 1.08, 0.82), meadow * 0.5 + 0.5);\n    col *= lerp(float3(0.91, 0.96, 1.04), float3(1.08, 1.04, 0.91), h100);\n    col *= 1.0 + patchv * 0.055 + g16 * 0.24 + g8 * 0.10;\n    col = lerp(col, col * float3(1.30, 1.20, 0.68), step(0.90, h16) * 0.55 * fade16);\n    col = lerp(col, col * float3(0.68, 0.80, 0.72), step(h16, 0.11) * 0.60 * fade16);\n    float side = (1.0 - saturate(N.z)) * ((camD0 > 15.0) ? 0.45 : 1.0);\n    col *= 1.0 - side * (0.10 + 0.08 * h8 * fade8);\n    seamStr = 0.080;\n    rimStr = 0.07;\n}\nelse if (matId < 0.65)\n{\n    float across = (dom.z > 0.5) ? Wp.y : Wp.z;\n    float along = (dom.z > 0.5) ? Wp.x : ((dom.x > 0.5) ? Wp.y : Wp.x);\n    float plank = floor(across / 25.0);\n    float ph = frac(sin(plank * 12.9898) * 43758.5453);\n    float grain = sin(across * 0.9 + sin(along * 0.035 + ph * 6.28) * 2.8 + ph * 17.0);\n    float gfade = saturate(2.5 / max(px, 0.001));\n    float gapD = abs(frac(across / 25.0 + 0.5) - 0.5) * 25.0;\n    float gap = (1.0 - smoothstep(0.0, max(1.1, px), gapD)) * saturate(2.5 / max(px, 0.001));\n    col *= lerp(float3(0.82, 0.80, 0.78), float3(1.16, 1.09, 0.96), ph);\n    col *= 1.0 + grain * 0.13 * gfade + g8 * 0.10;\n    col *= 1.0 - gap * 0.34;\n    seamStr = 0.150;\n    rimStr = 0.10;\n}\nelse if (matId < 0.88)\n{\n    float v = (an.z > 0.95) ? Wp.y : Wp.z;\n    float u = (dom.x > 0.5) ? Wp.y : Wp.x;\n    float row = floor(v / 25.0);\n    float uu = u / 25.0 + frac(row * 0.5);\n    float th = frac(sin(dot(float2(floor(uu), row), float2(12.9898, 78.233))) * 43758.5453);\n    float tfade = saturate(5.0 / max(px, 0.001));\n    float fv = frac(v / 25.0);\n    float fu = abs(frac(uu) - 0.5) * 2.0;\n    col *= lerp(float3(0.82, 0.76, 0.76), float3(1.20, 1.09, 0.90), lerp(0.5, th, tfade));\n    col *= 1.0 + ((fv - 0.5) * 0.22 - smoothstep(0.86, 1.0, fu) * 0.22) * tfade + g8 * 0.10;\n    seamStr = 0.120;\n    rimStr = 0.11;\n}\nelse\n{\n    float drift = sin(dot(Wp.xy, float2(0.011, 0.007)) + sin(Wp.y * 0.009) * 1.6);\n    col *= lerp(float3(0.90, 0.95, 1.05), float3(1.03, 1.01, 0.98), drift * 0.5 + 0.5);\n    col *= 1.0 + g16 * 0.07 + (h100 - 0.5) * 0.05;\n    q = frac(floor(P / 4.0) * 0.1031 + 0.73);\n    q += dot(q, q.yzx + 33.33);\n    float hs = frac((q.x + q.y) * q.z);\n    col += step(0.975, hs) * saturate(4.0 / max(px, 0.001)) * 0.28;\n    seamStr = 0.055;\n    rimStr = 0.04;\n}\n\nfloat camD = length(Wp - CamPos) / 100.0;float distFade = camD < 15.0 ? lerp(1.0, 0.4, camD / 15.0) : lerp(0.4, 0.0, saturate((camD - 15.0) / 25.0));float farHalf = (camD > 15.0) ? 0.5 : 1.0;float surfFade = ((matId < 0.42) ? 0.5 : 1.0) * farHalf;float seamFade = distFade * surfFade;col *= 1.0 - seam50 * seamStr * 0.5 * seamFade - seam100 * seamStr * 0.28 * seamFade;\ncol *= 1.0 - contact * seamStr * 0.22 * seamFade;\ncol *= 1.0 + rim * rimStr * seamFade;\nreturn saturate(col);", {"Vc": (vb_vc, ""), "VcA": (vb_vc, "A"), "Wp": (vb_wp, ""), "Wn": (vb_wn, ""), "Tint": (vb_tint, ""), "MatCh": (vb_mch, ""), "CamPos": (node(vb, unreal.MaterialExpressionCameraPositionWS, -1100, 440), "")}, 3, -200)
    vb_n = code(vb, "// Returns a WORLD-SPACE normal: the material must have tangent_space_normal = False\nfloat matId = (MatCh >= 0.0) ? MatCh : VcA;\nfloat3 N = normalize(Wn);\nfloat3 P = Wp - N * 1.3;\nfloat px = max(length(ddx(Wp)), length(ddy(Wp)));\n\nfloat3 an = abs(N);\nfloat3 dom = (an.z * 1.002 >= an.x && an.z * 1.002 >= an.y) ? float3(0,0,1) : ((an.x * 1.001 >= an.y) ? float3(1,0,0) : float3(0,1,0));\nfloat3 tang = 1.0 - dom;\n\nfloat3 s50 = (frac(Wp / 50.0 + 0.5) - 0.5) * 50.0;\nfloat3 s100 = (frac(Wp / 100.0 + 0.5) - 0.5) * 100.0;\nfloat bw = max(3.2, px * 1.5);\nfloat bfade = saturate(4.8 / bw);\nfloat3 t50 = saturate(1.0 - abs(s50) / bw);\nfloat3 t100 = saturate(1.0 - abs(s100) / (bw * 1.4));\nfloat3 bend = -(sign(s50) * t50 * 0.65 + sign(s100) * t100 * 0.30) * tang * bfade;\n\nfloat grainAmp = 0.06;\nif (matId < 0.18) grainAmp = 0.26;\nelse if (matId < 0.42) grainAmp = 0.16;\nelse if (matId < 0.65) grainAmp = 0.07;\nelse if (matId < 0.88) grainAmp = 0.08;\n\nfloat3 q = frac(floor(P / 8.0) * 0.1031);\nq += dot(q, q.yzx + 33.33);\nfloat3 jitter = frac((q.xxy + q.yzz) * q.zyx) - 0.5;\nbend += jitter * grainAmp * 2.0 * saturate(6.0 / max(px, 0.001));\n\nif (matId >= 0.65 && matId < 0.88)\n{\n    float v = (an.z > 0.95) ? Wp.y : Wp.z;\n    float3 axisV = (an.z > 0.95) ? float3(0,1,0) : float3(0,0,1);\n    bend += axisV * (0.5 - frac(v / 25.0)) * 0.42 * saturate(5.0 / max(px, 0.001));\n}\n\nbend -= N * dot(bend, N);\nreturn normalize(N + bend);", {"Wp": (vb_wp, ""), "Wn": (vb_wn, ""), "VcA": (vb_vc, "A"), "MatCh": (vb_mch, "")}, 3, 20)
    vb_r = code(vb, "float matId = (MatCh >= 0.0) ? MatCh : VcA;\nfloat px = max(length(ddx(Wp)), length(ddy(Wp)));\n\nfloat3 q = frac(floor((Wp + 0.37) / 8.0) * 0.1031);\nq += dot(q, q.yzx + 33.33);\nfloat h8 = frac((q.x + q.y) * q.z);\nfloat g = (h8 - 0.5) * saturate(7.0 / max(px, 0.001));\n\nfloat r = 0.8;\nif (matId < 0.18)\n{\n    r = 0.80 + g * 0.22;\n}\nelse if (matId < 0.42)\n{\n    r = 0.90 + g * 0.12;\n}\nelse if (matId < 0.65)\n{\n    r = 0.68 + g * 0.16;\n}\nelse if (matId < 0.88)\n{\n    r = 0.52 + g * 0.18;\n}\nelse\n{\n    q = frac(floor((Wp + 0.37) / 4.0) * 0.1031 + 0.73);\n    q += dot(q, q.yzx + 33.33);\n    float hs = frac((q.x + q.y) * q.z);\n    r = lerp(0.56 + g * 0.10, 0.18, step(0.975, hs) * saturate(4.0 / max(px, 0.001)));\n}\n\nr += saturate(px / 100.0) * 0.08;\nreturn clamp(r, 0.15, 1.0);", {"Wp": (vb_wp, ""), "VcA": (vb_vc, "A"), "MatCh": (vb_mch, "")}, 1, 140)
    plug(vb_col, P.MP_BASE_COLOR)
    plug(vb_n, P.MP_NORMAL)
    plug(vb_r, P.MP_ROUGHNESS)
    number(vb, 0.28, P.MP_SPECULAR, 220)
    done(vb, *PLANT)

    # Warm glowing voxel lantern, crystal & castle/cottage window emissive shader (ProceduralMesh + ISM)
    ve = material("M_VoxelEmissive")
    ve_vc = node(ve, unreal.MaterialExpressionVertexColor, -750, -120)
    ve_tint = node(ve, unreal.MaterialExpressionVectorParameter, -750, 40, parameter_name="Tint", default_value=unreal.LinearColor(1.0, 1.0, 1.0, 1.0))
    plug(code(ve, "return Vc.rgb * Tint.rgb;", {"Vc": (ve_vc, ""), "Tint": (ve_tint, "")}, 3, -100), P.MP_BASE_COLOR)
    plug(code(ve, "return Vc.rgb * Tint.rgb * 4.6;", {"Vc": (ve_vc, ""), "Tint": (ve_tint, "")}, 3, 20), P.MP_EMISSIVE_COLOR)
    number(ve, 0.32, P.MP_ROUGHNESS, 120)
    done(ve, *PLANT)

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

    # Architectural reflective dark glass with subtle warm interior glow for Nordic Clubhouse Lodge
    glass = material("M_Glass")
    plug(node(glass, unreal.MaterialExpressionConstant3Vector, -400, -80, constant=unreal.LinearColor(0.014, 0.026, 0.040, 1.0)), P.MP_BASE_COLOR)
    plug(node(glass, unreal.MaterialExpressionConstant3Vector, -400, 180, constant=unreal.LinearColor(0.016, 0.011, 0.004, 1.0)), P.MP_EMISSIVE_COLOR)
    number(glass, 0.48, P.MP_METALLIC, 0)
    number(glass, 0.04, P.MP_ROUGHNESS, 60)
    number(glass, 0.95, P.MP_SPECULAR, 120)
    done(glass)

    # Distant misty blue-grey mountain range silhouettes (soft aerial perspective)
    mtn = material("M_DistantMountain")
    m_uv = node(mtn, unreal.MaterialExpressionTextureCoordinate, -900, -120)
    m_haze = node(mtn, unreal.MaterialExpressionVectorParameter, -900, -40, parameter_name="HazeTint", default_value=unreal.LinearColor(0.18, 0.24, 0.34, 1.0))
    m_peak = node(mtn, unreal.MaterialExpressionVectorParameter, -900, 40, parameter_name="PeakTint", default_value=unreal.LinearColor(0.06, 0.09, 0.14, 1.0))
    m_col = code(mtn, """
float h = saturate(Uv.y);
return lerp(HazeTint.rgb, PeakTint.rgb, pow(h, 0.82));
""", {"Uv": (m_uv, ""), "HazeTint": (m_haze, ""), "PeakTint": (m_peak, "")}, 3, -120)
    plug(m_col, P.MP_BASE_COLOR)
    number(mtn, 0.96, P.MP_ROUGHNESS, 60)
    number(mtn, 0.04, P.MP_SPECULAR, 120)
    done(mtn)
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
float strata = 0.5 + 0.5 * sin(Wp.z * 0.045 + lumA * 4.2 + sin(Wp.x * 0.012) * 1.8);
float3 baseRock = lerp(float3(0.12, 0.11, 0.105), float3(0.36, 0.32, 0.27), clamp(lumA * 1.35 + strata * 0.32, 0.0, 1.0));
baseRock *= lerp(0.76, 1.12, saturate(Wn.z * 0.6 + 0.4));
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
float2 t = (sn.xy * 2.0 - 1.0) * 0.88;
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
float3 root = float3(0.085, 0.115, 0.032);
float3 tip = float3(0.40, 0.32, 0.115);
return lerp(root, tip, pow(v, 0.85)) * patchVar;
""", {"Uv": (r_uv, ""), "Wp": (r_wp, "")}, 3, -150)
    plug(r_col, P.MP_BASE_COLOR)
    plug(code(reed, "return C * float3(0.26, 0.22, 0.10);", {"C": (r_col, "")}, 3, 0), P.MP_SUBSURFACE_COLOR)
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
    done(reed, *PLANT)

    cattail = material("M_Cattail")
    plug(node(cattail, unreal.MaterialExpressionConstant3Vector, -400, -80, constant=unreal.LinearColor(0.085, 0.038, 0.018, 1.0)), P.MP_BASE_COLOR)
    number(cattail, 0.94, P.MP_ROUGHNESS, 40)
    number(cattail, 0.12, P.MP_SPECULAR, 100)
    done(cattail, *PLANT)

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
            nanite.set_editor_property("enabled", not name.startswith("birch"))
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


SKY_DOME_CODE = """
struct SkyFn
{
    float hash(float2 p)
    {
        float3 p3 = frac(float3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return frac((p3.x + p3.y) * p3.z);
    }
    float noise(float2 p)
    {
        float2 i = floor(p);
        float2 f = frac(p);
        float2 u = f * f * (3.0 - 2.0 * f);
        return lerp(
            lerp(hash(i), hash(i + float2(1.0, 0.0)), u.x),
            lerp(hash(i + float2(0.0, 1.0)), hash(i + float2(1.0, 1.0)), u.x),
            u.y
        );
    }
    // Crisp billowy cumulus FBM (4 octaves = 2x faster than 5-octave warped, AND sharper cauliflower silhouettes!)
    float cumulusFbm(float2 p)
    {
        float v = 0.0;
        float a = 0.52;
        float2x2 rot = float2x2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++)
        {
            float n = noise(p);
            // Blend smooth puff with subtle billow crest for natural cumulus domes
            float b = lerp(n, 1.0 - abs(n * 2.0 - 1.0), 0.28);
            v += a * b;
            p = mul(rot, p) * 2.12 + float2(17.3, 9.1);
            a *= 0.48;
        }
        return v;
    }
};
SkyFn S;

float3 dir = normalize(WorldPos - CamPos);
float3 sun = normalize(SunDir.xyz);
float elev = saturate(dir.z);
float sunCos = saturate(dot(dir, sun));

// Vivid, crisp, natural Nordic sky blue (zero grey-lavender washout on projector)
float3 zenithSum = float3(0.025, 0.145, 0.480);
float3 midSum    = float3(0.095, 0.305, 0.650);
float3 horizSum  = float3(0.360, 0.585, 0.820);

float3 zenithAut = float3(0.038, 0.155, 0.440);
float3 midAut    = float3(0.125, 0.300, 0.590);
float3 horizAut  = float3(0.410, 0.575, 0.745);

float3 zenith = lerp(zenithSum, zenithAut, Autumn);
float3 midSky = lerp(midSum,    midAut,    Autumn);
float3 horiz  = lerp(horizSum,  horizAut,  Autumn);

float3 sky = lerp(horiz, midSky, smoothstep(0.0, 0.34, elev));
sky = lerp(sky, zenith, smoothstep(0.22, 0.88, elev));

// Subtle warm horizon glow toward the sun
float horizBand = pow(1.0 - elev, 5.0);
float3 warmHaze = lerp(float3(0.95, 0.85, 0.68), float3(1.00, 0.78, 0.54), Autumn);
sky = lerp(sky, warmHaze, horizBand * (0.10 + 0.22 * pow(sunCos, 2.5)));

// Crisp solar Mie halo + moderate sun disc
float mie = pow(sunCos, 12.0) * 0.22 + pow(sunCos, 96.0) * 0.48;
float disc = smoothstep(0.9994, 0.99975, sunCos) * 2.2;
sky += float3(1.0, 0.93, 0.80) * (mie + disc) * smoothstep(0.0, 0.05, dir.z);

// Deterministic, 100% flicker-free sculpted Nordic fair-weather cumulus + wispy cirrus
if (dir.z > 0.006)
{
    float2 drift = float2(Time * 0.0032, Time * 0.0012);
    float2 uv = dir.xy / (dir.z + 0.19);
    float2 p1 = uv * 0.94 + drift;

    // Crisp multi-octave autumn fair-weather cumulus (no low-res blur!)
    float macro = S.cumulusFbm(p1);
    float midC  = S.noise(p1 * 4.6 - drift * 1.8) * 0.52 + S.noise(p1 * 9.8 + drift * 1.3) * 0.30 + S.noise(p1 * 19.5 - drift * 0.9) * 0.18;
    float field = macro * 0.74 + midC * 0.28;
    float cumulus = smoothstep(0.52, 0.64, field);

    // Directional sun-lit tops + cool shadowed cloud bases (1 extra sample = super fast!)
    float2 sunStep = normalize(sun.xy + float2(0.0001, 0.0001)) * 0.12;
    float litSample = S.cumulusFbm(p1 + sunStep);
    float thickness = smoothstep(0.51, 0.78, field);
    float lightFace = saturate(0.58 + (macro - litSample) * 3.4 - thickness * 0.22 + pow(sunCos, 4.0) * 0.30);

    float3 cloudLit    = lerp(float3(1.00, 0.99, 0.97), float3(1.00, 0.95, 0.88), Autumn * 0.55);
    float3 cloudShadow = lerp(float3(0.30, 0.43, 0.60), float3(0.34, 0.42, 0.55), Autumn);
    float3 cloudCol = lerp(cloudShadow, cloudLit, smoothstep(0.16, 0.84, lightFace));
    // Subtle sunlit silver-lining on thin cloud edges facing the sun
    cloudCol += float3(1.0, 0.95, 0.84) * pow(sunCos, 5.0) * (1.0 - thickness) * 0.30;

    // Delicate high-altitude cirrus streaks
    float2 p2 = uv * float2(1.45, 0.52) + drift * 0.45 + float2(19.4, 7.2);
    float cirrus = smoothstep(0.58, 0.84, S.noise(p2) * 0.65 + S.noise(p2 * 2.4) * 0.35) * 0.26;
    float3 cirrusCol = lerp(float3(0.88, 0.93, 1.00), float3(0.96, 0.93, 0.89), Autumn);

    float fade = smoothstep(0.012, 0.16, dir.z);
    sky = lerp(sky, cirrusCol, cirrus * fade);
    sky = lerp(sky, cloudCol, cumulus * fade * 0.95);
}

return sky;
"""


def sky_dome():
    m = material(
        "M_SkyDome",
        shading_model=unreal.MaterialShadingModel.MSM_UNLIT,
        two_sided=True,
    )
    sun_param = node(
        m,
        unreal.MaterialExpressionVectorParameter,
        -900,
        -220,
        parameter_name="SunDir",
        default_value=unreal.LinearColor(0.52, 0.42, 0.44, 1.0),
    )
    autumn_param = node(
        m,
        unreal.MaterialExpressionScalarParameter,
        -900,
        -60,
        parameter_name="Autumn",
        default_value=1.0,
    )
    sky_col = code(
        m,
        SKY_DOME_CODE,
        {
            "WorldPos": (node(m, unreal.MaterialExpressionWorldPosition, -900, 60), ""),
            "CamPos": (node(m, unreal.MaterialExpressionCameraPositionWS, -900, 140), ""),
            "SunDir": (sun_param, ""),
            "Autumn": (autumn_param, ""),
            "Time": (node(m, unreal.MaterialExpressionTime, -900, 220), ""),
        },
        3,
        0,
    )
    plug(sky_col, P.MP_EMISSIVE_COLOR)
    return done(m)



def import_local_megascans(tex):
    """Optional local Quixel Megascans importer (gitignored under unreal/*-<8hex>/ -> /Game/Megascans/).
    Automatically skipped when local Fab packs are absent so open-source builds keep clean CC0 fallback."""
    ms_root = "/Game/Megascans"
    cliff_specs = [
        ("Huge Nordic Coastal Cliff-*", "Huge_Nordic_Coastal_Cliff"),
        ("Massive Nordic Coastal Cliff-*", "Massive_Nordic_Coastal_Cliff"),
        ("Nordic Beach Rock Formation-*", "Nordic_Beach_Rock_Formation"),
        ("Granite Cliff-*", "Granite_Cliff"),
        ("Nordic Forest Cliff Large-*", "Nordic_Forest_Cliff_Large"),
        ("Volcanic Dolerite Cliff-*", "Volcanic_Dolerite_Cliff"),
    ]
    imported_cliffs = 0
    for pattern, slug in cliff_specs:
        dirs = sorted(glob.glob(os.path.join(ROOT, pattern)))
        if not dirs:
            continue
        glbs = sorted(glob.glob(os.path.join(dirs[0], "*_high.glb")))
        if not glbs:
            glbs = sorted(glob.glob(os.path.join(dirs[0], "*.glb")))
        if not glbs:
            continue
        src = glbs[0]
        if os.path.exists(src + ".fabresume"):
            continue
        dest_folder = "%s/Cliffs/%s" % (ms_root, slug)
        existing = assets.list_assets(dest_folder, recursive=True) if assets.does_directory_exist(dest_folder) else []
        if any(isinstance(unreal.load_asset(p), unreal.StaticMesh) for p in existing):
            imported_cliffs += 1
            continue
        say("Importing local Megascans cliff: %s" % slug)
        task = unreal.AssetImportTask()
        task.set_editor_property("filename", src)
        task.set_editor_property("destination_path", dest_folder)
        task.set_editor_property("automated", True)
        task.set_editor_property("replace_existing", True)
        task.set_editor_property("save", True)
        tools.import_asset_tasks([task])
        # Enable Nanite on imported StaticMeshes for crisp detail & low draw cost
        for p in assets.list_assets(dest_folder, recursive=True):
            obj = unreal.load_asset(p)
            if isinstance(obj, unreal.StaticMesh):
                try:
                    ns = obj.get_editor_property("nanite_settings")
                    ns.enabled = True
                    obj.set_editor_property("nanite_settings", ns)
                    obj.post_edit_change()
                    assets.save_loaded_asset(obj)
                except Exception as e:
                    unreal.log_warning("[HQ] Nanite enable skipped for %s: %s" % (p, e))
        imported_cliffs += 1
    if imported_cliffs:
        say("%d local Megascans cliff packs ready under %s/Cliffs" % (imported_cliffs, ms_root))

    # Optional local 4K Megascans bunker sand (Rippled Sand or Beach Sand) -> upgrades M_Ground sand locally
    sand_dirs = sorted(glob.glob(os.path.join(ROOT, "Beach Sand-*", "*"))) + sorted(glob.glob(os.path.join(ROOT, "Rippled Sand-*", "*")))
    for sdir in sand_dirs:
        if not os.path.isdir(sdir):
            continue
        albedos = glob.glob(os.path.join(sdir, "*_BaseColor.jpg"))
        if not albedos or os.path.exists(albedos[0] + ".fabresume"):
            continue
        dest_tex = "%s/Textures" % ms_root
        alb_asset = "%s/T_MS_Sand_Albedo" % dest_tex
        if not assets.does_asset_exist(alb_asset):
            say("Importing local Megascans 4K sand albedo from %s" % os.path.basename(sdir))
            task = unreal.AssetImportTask()
            task.set_editor_property("filename", albedos[0])
            task.set_editor_property("destination_path", dest_tex)
            task.set_editor_property("destination_name", "T_MS_Sand_Albedo")
            task.set_editor_property("automated", True)
            task.set_editor_property("replace_existing", True)
            task.set_editor_property("save", True)
            tools.import_asset_tasks([task])
        ms_sand = unreal.load_asset(alb_asset)
        if ms_sand:
            ms_sand.set_editor_property("srgb", True)
            assets.save_loaded_asset(ms_sand)
            tex["T_sand_albedo"] = ms_sand
            say("M_Ground upgraded locally with 4K Megascans sand albedo")
        break




def magic_golf_materials():
    bark = material("M_EnchantedBark", tangent_space_normal=False)
    wp_b = node(bark, unreal.MaterialExpressionWorldPosition, -1000, -100)
    uv_b = node(bark, unreal.MaterialExpressionTextureCoordinate, -1000, 20)
    up_b = node(bark, unreal.MaterialExpressionVertexNormalWS, -1000, 140)
    rune_s = node(bark, unreal.MaterialExpressionScalarParameter, -1000, 240, parameter_name="RuneStrength", default_value=1.0)
    tm_b = node(bark, unreal.MaterialExpressionTime, -1000, 320)
    bark_col = code(bark, """
float2 p = WorldPos.xy / 100.0;
float z = WorldPos.z / 100.0;
float grain = 0.5 + 0.5 * sin(Uv.x * 26.0 + sin(z * 2.2) * 3.5) * cos(z * 5.2 + Uv.x * 8.0);
float ridge = smoothstep(0.25, 0.78, grain);
float3 darkBark = float3(0.065, 0.044, 0.032);
float3 warmBark = float3(0.145, 0.098, 0.064);
float3 moss = float3(0.055, 0.195, 0.052);
float mossMask = smoothstep(0.28, 0.72, Up.z) * smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(p.x * 1.4 + p.y * 1.1));
return lerp(lerp(darkBark, warmBark, ridge), moss, mossMask * 0.65);
""", {"WorldPos": (wp_b, ""), "Uv": (uv_b, ""), "Up": (up_b, "")}, 3, -140)
    plug(bark_col, P.MP_BASE_COLOR)
    rune_em = code(bark, """
float z = WorldPos.z / 100.0;
float ang = Uv.x * 6.28318;
float spiralA = abs(sin(ang * 2.0 + z * 1.65 + sin(z * 0.9) * 1.4));
float spiralB = abs(sin(ang * 3.0 - z * 1.15 + cos(ang * 2.0) * 1.1));
float lineA = 1.0 - smoothstep(0.0, 0.12, spiralA);
float lineB = 1.0 - smoothstep(0.0, 0.095, spiralB);
float pulse = 0.86 + 0.14 * sin(Time * 2.2 + z * 1.8);
float bandMask = lerp(0.35, 1.0, smoothstep(0.18, 0.82, sin(z * 0.65 + ang) * 0.5 + 0.5));
float glow = saturate(lineA * 1.0 + lineB * 0.68) * bandMask * RuneStrength * pulse;
return float3(0.14, 0.95, 1.0) * glow * 9.5;
""", {"WorldPos": (wp_b, ""), "Uv": (uv_b, ""), "RuneStrength": (rune_s, ""), "Time": (tm_b, "")}, 3, 120)
    plug(rune_em, P.MP_EMISSIVE_COLOR)
    number(bark, 0.86, P.MP_ROUGHNESS, 260)
    number(bark, 0.10, P.MP_SPECULAR, 340)
    done(bark, *PLANT)

    lant = material("M_LanternGlow")
    tm_l = node(lant, unreal.MaterialExpressionTime, -900, 100)
    plug(node(lant, unreal.MaterialExpressionConstant3Vector, -600, -100, constant=unreal.LinearColor(1.0, 0.72, 0.24, 1.0)), P.MP_BASE_COLOR)
    plug(code(lant, "float f = 0.92 + 0.08 * sin(Time * 3.1); return float3(12.5, 6.4, 1.35) * f;", {"Time": (tm_l, "")}, 3, 80), P.MP_EMISSIVE_COLOR)
    number(lant, 0.22, P.MP_ROUGHNESS, 200)
    done(lant, *PLANT)

    toad = material("M_ToadstoolCap", tangent_space_normal=False)
    uv_t = node(toad, unreal.MaterialExpressionTextureCoordinate, -950, -60)
    up_t = node(toad, unreal.MaterialExpressionVertexNormalWS, -950, 80)
    toad_col = code(toad, """
float2 u = Uv * float2(6.0, 3.2);
float2 cell = floor(u);
float2 f = frac(u) - 0.5;
float h = frac(sin(dot(cell, float2(127.1, 311.7))) * 43758.5453);
float2 off = float2(frac(h * 13.7) - 0.5, frac(h * 29.3) - 0.5) * 0.34;
float r = lerp(0.15, 0.26, frac(h * 53.1));
float spot = (1.0 - smoothstep(r * 0.72, r, length(f - off))) * step(0.18, h) * smoothstep(0.18, 0.42, Up.z);
float3 redCap = lerp(float3(0.42, 0.032, 0.028), float3(0.76, 0.075, 0.048), smoothstep(0.15, 0.85, Up.z));
float3 creamDot = float3(0.95, 0.91, 0.80);
return lerp(redCap, creamDot, spot);
""", {"Uv": (uv_t, ""), "Up": (up_t, "")}, 3, -60)
    plug(toad_col, P.MP_BASE_COLOR)
    number(toad, 0.58, P.MP_ROUGHNESS, 140)
    number(toad, 0.28, P.MP_SPECULAR, 220)
    done(toad, *PLANT)

    beam = material("M_Sunbeam", blend_mode=unreal.BlendMode.BLEND_TRANSLUCENT, two_sided=True)
    beam.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_UNLIT)
    uv_s = node(beam, unreal.MaterialExpressionTextureCoordinate, -950, 0)
    plug(node(beam, unreal.MaterialExpressionConstant3Vector, -600, -100, constant=unreal.LinearColor(1.05, 0.92, 0.68, 1.0)), P.MP_EMISSIVE_COLOR)
    beam_op = code(beam, """
float x = Uv.x * 2.0 - 1.0, y = saturate(Uv.y);
float radial = exp(-4.5 * x * x) * (1.0 - smoothstep(0.65, 1.0, abs(x)));
float along  = smoothstep(0.0, 0.30, y) * (1.0 - smoothstep(0.42, 1.0, y));
float rays   = 0.72 + 0.18 * sin(x * 17.0 + sin(x * 5.0) * 2.0) + 0.10 * sin(x * 41.0 + y * 2.0);
return saturate(0.062 * radial * along * saturate(rays));
""", {"Uv": (uv_s, "")}, 1, 80)
    plug(beam_op, P.MP_OPACITY)
    done(beam)

    lily = material("M_Waterlily", two_sided=True)
    uv_w = node(lily, unreal.MaterialExpressionTextureCoordinate, -950, 0)
    lily_col = code(lily, """
float r = length(Uv - 0.5) * 2.0;
float3 pad = lerp(float3(0.06, 0.28, 0.08), float3(0.14, 0.42, 0.12), saturate(r));
float3 petal = lerp(float3(0.98, 0.88, 0.92), float3(0.95, 0.46, 0.68), smoothstep(0.0, 0.45, r));
return lerp(petal, pad, smoothstep(0.32, 0.44, r));
""", {"Uv": (uv_w, "")}, 3, -60)
    plug(lily_col, P.MP_BASE_COLOR)
    plug(code(lily, "float r = length(Uv - 0.5) * 2.0; return float3(0.85, 0.42, 0.62) * (1.0 - smoothstep(0.0, 0.36, r)) * 0.55;", {"Uv": (uv_w, "")}, 3, 100), P.MP_EMISSIVE_COLOR)
    number(lily, 0.45, P.MP_ROUGHNESS, 220)
    done(lily, *PLANT)
    # 6. M_StylizedFoliage: soft painterly animated-film foliage (uses vertex color + warm sun top / cool shadow underside)
    sfol = material("M_StylizedFoliage", tangent_space_normal=False)
    vc_f = node(sfol, unreal.MaterialExpressionVertexColor, -950, -140)
    wp_f = node(sfol, unreal.MaterialExpressionWorldPosition, -950, -20)
    up_f = node(sfol, unreal.MaterialExpressionVertexNormalWS, -950, 100)
    sfol_col = code(sfol, """
float3 p = WorldPos / 100.0;
float dapple = 0.5 + 0.5 * sin(p.x * 2.4 + p.y * 1.9 + p.z * 2.1) * cos(p.x * 1.7 - p.y * 2.6 + p.z * 1.4);
float fine = 0.5 + 0.5 * sin(p.x * 6.5 - p.y * 5.8 + p.z * 5.2);
float sunLift = smoothstep(-0.35, 0.85, Up.z);
float3 base = VCol.rgb;
float3 shadowCol = base * float3(0.46, 0.62, 0.72);
float3 sunlitCol = base * float3(1.24, 1.18, 0.92);
return lerp(shadowCol, sunlitCol, saturate(sunLift * 0.72 + dapple * 0.22 + fine * 0.08));
""", {"VCol": (vc_f, ""), "WorldPos": (wp_f, ""), "Up": (up_f, "")}, 3, -80)
    plug(sfol_col, P.MP_BASE_COLOR)
    number(sfol, 0.78, P.MP_ROUGHNESS, 140)
    number(sfol, 0.12, P.MP_SPECULAR, 220)
    done(sfol, *PLANT)

    # Reference rough. Preserve the graded root and blade edge colours
    # supplied by the mesh, without the painted canopy pattern.
    meadow = material("M_MeadowBlade", tangent_space_normal=False)
    blade = node(meadow, unreal.MaterialExpressionVertexColor)
    plug(blade, P.MP_BASE_COLOR)
    number(meadow, 0.63, P.MP_ROUGHNESS, 140)
    number(meadow, 0.18, P.MP_SPECULAR, 220)
    done(meadow)





def voxel_ground_and_sky_materials():
    """Additive Blockkaos Unreal HQ ground & sky materials (M_VoxelGrass, M_VoxelPath, M_VoxelSky).
    Zero bathroom-tile grout lines on top faces; 3-scale world-space organic detail + +-6% per-block variation."""

    # 1) M_VoxelGrass — saturated emerald/spring meadow green, 3 noise scales, +-6% per-block tone, ZERO top-face grid lines!
    vg = material("M_VoxelGrass", tangent_space_normal=False)
    vg_vc = node(vg, unreal.MaterialExpressionVertexColor, -1100, -240)
    vg_wp = node(vg, unreal.MaterialExpressionWorldPosition, -1100, -100)
    vg_wn = node(vg, unreal.MaterialExpressionVertexNormalWS, -1100, 40)
    vg_col = code(vg, """
#define VGN(P) (lerp(lerp(frac(sin(dot(floor(P), float2(127.1, 311.7))) * 43758.5453), frac(sin(dot(floor(P) + float2(1.0, 0.0), float2(127.1, 311.7))) * 43758.5453), frac(P).x * frac(P).x * (3.0 - 2.0 * frac(P).x)), lerp(frac(sin(dot(floor(P) + float2(0.0, 1.0), float2(127.1, 311.7))) * 43758.5453), frac(sin(dot(floor(P) + float2(1.0, 1.0), float2(127.1, 311.7))) * 43758.5453), frac(P).x * frac(P).x * (3.0 - 2.0 * frac(P).x)), frac(P).y * frac(P).y * (3.0 - 2.0 * frac(P).y)))
float3 N = normalize(Wn);
float px = max(length(ddx(Wp)), length(ddy(Wp)));
float2 uv = Wp.xy * 0.01;

// Macro rolling meadow tone (6m) + quantized 50cm voxel block steps (+-9%, NO grout lines!) + crisp 16.6cm voxel texels!
float nMacro = VGN(uv * 0.15 + float2(3.1, 7.4)) * 0.65 + VGN(uv * 0.31 + float2(11.2, 2.7)) * 0.35;
float2 b50 = floor(Wp.xy / 50.0);
float h50  = frac(sin(dot(b50, float2(12.9898, 78.233))) * 43758.5453);
float blkTone = 1.0 + (h50 - 0.5) * 0.18; // crisp +-9% per-voxel block step!

float2 t16 = floor(Wp.xy / 16.67);
float h16  = frac(sin(dot(t16, float2(93.9898, 67.345))) * 24634.6345);
float fade16 = saturate(16.0 / max(px, 0.001));
float pixGrain = lerp(1.0, lerp(0.86, 1.14, h16), fade16 * 0.72);

// Rich saturated spring/emerald meadow (target sunlit RGB ~95-115, 172-186, 54-68)
float3 deepEmerald  = float3(0.072, 0.305, 0.018);
float3 springGreen  = float3(0.148, 0.435, 0.030);
float3 sunlitMeadow = float3(0.228, 0.498, 0.038);
float3 baseGrass = lerp(deepEmerald, springGreen, smoothstep(0.18, 0.70, nMacro));
baseGrass = lerp(baseGrass, sunlitMeadow, smoothstep(0.54, 0.92, nMacro * 0.72 + h50 * 0.28));

float vcLum = dot(Vc, float3(0.299, 0.587, 0.114));
float ao = saturate(vcLum * 2.15);
float3 col = baseGrass * blkTone * pixGrain * lerp(0.40, 1.06, ao);

// Slight edge darkening ONLY at real vertical height steps
float isStep = 1.0 - smoothstep(0.45, 0.85, N.z);
col *= (1.0 - isStep * 0.18);
return saturate(col);
""", {"Vc": (vg_vc, ""), "Wp": (vg_wp, ""), "Wn": (vg_wn, "")}, 3, -180)
    vg_rgh = code(vg, """
float2 p = floor(Wp.xy / 28.0);
float h = frac(sin(dot(p, float2(127.1, 311.7))) * 43758.5453);
return lerp(0.80, 0.93, h);
""", {"Wp": (vg_wp, "")}, 1, 20)
    vg_nrm = code(vg, """
float3 N = normalize(Wn);
float px = max(length(ddx(Wp)), length(ddy(Wp)));
float fade = saturate(10.0 / max(px, 0.001));
float2 u = Wp.xy * 0.065;
float gx = sin(u.x * 2.3 + sin(u.y * 1.9)) * 0.055 * fade;
float gy = cos(u.y * 2.5 - sin(u.x * 2.1)) * 0.055 * fade;
return normalize(N + float3(gx, gy, 0.0) * saturate(N.z));
""", {"Wp": (vg_wp, ""), "Wn": (vg_wn, "")}, 3, 180)
    plug(vg_col, P.MP_BASE_COLOR)
    plug(vg_rgh, P.MP_ROUGHNESS)
    plug(vg_nrm, P.MP_NORMAL)
    done(vg)

    # 2) M_VoxelPath — warm packed earth & organic cobble/gravel stones (ZERO bathroom-tile square grid!)
    vp = material("M_VoxelPath", tangent_space_normal=False)
    vp_vc = node(vp, unreal.MaterialExpressionVertexColor, -1100, -240)
    vp_wp = node(vp, unreal.MaterialExpressionWorldPosition, -1100, -100)
    vp_wn = node(vp, unreal.MaterialExpressionVertexNormalWS, -1100, 40)
    vp_col = code(vp, """
float3 N = normalize(Wn);
float px = max(length(ddx(Wp)), length(ddy(Wp)));
float fadePix = saturate(16.0 / max(px, 0.001));

// Quantized 50cm base earth blocks + staggered 25cm pixel-crisp voxel cobbles + 12.5cm pebble texels!
float2 b50 = floor(Wp.xy / 50.0);
float h50  = frac(sin(dot(b50, float2(12.9898, 78.233))) * 43758.5453);

float row = floor(Wp.x / 25.0);
float2 cobCell = floor(float2(Wp.x / 25.0, (Wp.y + frac(row * 0.5) * 25.0) / 25.0));
float hCob = frac(sin(dot(cobCell, float2(39.346, 11.135))) * 43758.5453);
float2 cobF = frac(float2(Wp.x / 25.0, (Wp.y + frac(row * 0.5) * 25.0) / 25.0));
float cobEdge = min(min(cobF.x, 1.0 - cobF.x), min(cobF.y, 1.0 - cobF.y));

float2 t12 = floor(Wp.xy / 12.5);
float h12  = frac(sin(dot(t12, float2(127.1, 311.7))) * 43758.5453);

// Warm sunlit packed earth + distinct pixel-crisp sandstone/ochre cobbles (no blurry blotches, no bathroom tiles!)
float3 packedEarth = float3(0.32, 0.22, 0.12) * lerp(0.92, 1.08, h50);
float3 cobLight    = float3(0.56, 0.45, 0.30);
float3 cobWarm     = float3(0.45, 0.32, 0.19);
float3 cobCol      = lerp(cobWarm, cobLight, hCob);

// Only ~58% of cells have raised cobbles (irregular rustic village path, NOT a uniform tile grid!)
float hasCobble = step(0.42, hCob) * step(0.11, cobEdge);
float3 col = lerp(packedEarth, cobCol, hasCobble * fadePix);
col *= lerp(1.0, lerp(0.88, 1.12, h12), fadePix * 0.65);

float vcLum = dot(Vc, float3(0.299, 0.587, 0.114));
float ao = saturate(vcLum * 1.65);
col *= lerp(0.46, 1.05, ao);
float isStep = 1.0 - smoothstep(0.45, 0.85, N.z);
col *= (1.0 - isStep * 0.18);
return saturate(col);
""", {"Vc": (vp_vc, ""), "Wp": (vp_wp, ""), "Wn": (vp_wn, "")}, 3, -180)
    vp_rgh = code(vp, """
float2 p = floor(Wp.xy / 22.0);
float h = frac(sin(dot(p, float2(127.1, 311.7))) * 43758.5453);
return lerp(0.84, 0.96, h);
""", {"Wp": (vp_wp, "")}, 1, 20)
    plug(vp_col, P.MP_BASE_COLOR)
    plug(vp_rgh, P.MP_ROUGHNESS)
    done(vp)

    # 3) M_VoxelSky — crisp luminous cerulean-to-pale-horizon unlit gradient dome (calibrated for ACES tonemapper!)
    # Target rendered pixels: Zenith ~RGB(60, 150, 235), Horizon ~RGB(175, 215, 245)
    vs = material("M_VoxelSky", shading_model=unreal.MaterialShadingModel.MSM_UNLIT, two_sided=True)
    try:
        vs.set_editor_property("bApplyCloudFogging", False)
    except Exception:
        pass
    try:
        vs.set_editor_property("bUseTranslucencyVertexFog", False)
    except Exception:
        pass
    vs_wp = node(vs, unreal.MaterialExpressionWorldPosition, -900, -100)
    vs_cp = node(vs, unreal.MaterialExpressionCameraPositionWS, -900, 60)
    vs_col = code(vs, """
float3 dir = normalize(Wp - Cp);
float h = saturate(dir.z);

// ACES-calibrated HDR gradient targeting rendered Zenith ~RGB(60,150,235) and Horizon ~RGB(175,215,245)
float3 horizonCol = float3(1.35, 2.15, 3.35);
float3 midSkyCol  = float3(0.42, 1.68, 4.65);
float3 zenithCol  = float3(0.20, 1.12, 4.10);

float t1 = smoothstep(0.05, 0.38, h);
float t2 = smoothstep(0.24, 0.50, h);
float3 sky = lerp(horizonCol, midSkyCol, t1);
sky = lerp(sky, zenithCol, t2);

float3 sunDir = normalize(float3(-0.37, -0.38, 0.85));
float sunDot = saturate(dot(dir, sunDir));
sky += float3(0.70, 0.56, 0.32) * pow(sunDot, 7.0) * 0.40;
return sky;
""", {"Wp": (vs_wp, ""), "Cp": (vs_cp, "")}, 3, 0)
    plug(vs_col, P.MP_EMISSIVE_COLOR)
    done(vs)
    say("Built M_VoxelGrass, M_VoxelPath, M_VoxelSky")


def blast_soft_material():
    m = material("M_BlastSoft", blend_mode=unreal.BlendMode.BLEND_TRANSLUCENT, two_sided=False)
    m.set_editor_property("shading_model", unreal.MaterialShadingModel.MSM_UNLIT)
    n = node(m, unreal.MaterialExpressionVertexNormalWS, -900, -160)
    v = node(m, unreal.MaterialExpressionCameraVectorWS, -900, 0)
    w = node(m, unreal.MaterialExpressionWorldPosition, -900, 160)
    t = node(m, unreal.MaterialExpressionVectorParameter, -900, 320, parameter_name="Tint", default_value=unreal.LinearColor(1.0, 0.7, 0.2, 1.0))
    o = node(m, unreal.MaterialExpressionScalarParameter, -900, 480, parameter_name="Opacity", default_value=0.5)
    g = node(m, unreal.MaterialExpressionScalarParameter, -900, 640, parameter_name="Glow", default_value=1.0)
    noise = """float3 q = Wp / 170.0;
float n1 = sin(q.x * 1.7 + sin(q.y * 1.3) * 1.4) * sin(q.y * 2.1 + q.z * 1.1) ;
float n2 = sin(q.z * 3.1 + q.x * 2.7 + sin(q.y * 2.9)) ;
float noise = saturate(0.72 + 0.18 * n1 + 0.10 * n2);
float facing = saturate(abs(dot(normalize(N), normalize(V))));
"""
    op = code(m, noise + "return saturate(Opacity * pow(facing, 1.45) * noise);",
              {"N": (n, ""), "V": (v, ""), "Wp": (w, ""), "Opacity": (o, "")}, 1, 200)
    plug(op, P.MP_OPACITY)
    em = code(m, "float facing = saturate(abs(dot(normalize(N), normalize(V)))); return Tint.rgb * Glow * lerp(0.78, 1.0, facing);",
              {"N": (n, ""), "V": (v, ""), "Tint": (t, ""), "Glow": (g, "")}, 3, -100)
    plug(em, P.MP_EMISSIVE_COLOR)
    done(m, unreal.MaterialUsage.MATUSAGE_INSTANCED_STATIC_MESHES)



def ball_contact(m, colour, pin=""):
    # Centre XY and radius in Unreal centimetres. Radius zero disables the shadow.
    return code(m, """
float2 delta = (WorldCm.xy - ContactBall.xy) / max(.001, ContactBall.z);
float ao = 1.0 - smoothstep(.3, 1.65, length(delta));
return AlbedoIn.rgb * (1.0 - .78*ao*step(.01,ContactBall.z));
""", {
        "WorldCm": (node(m, unreal.MaterialExpressionWorldPosition, -600, 540), ""),
        "ContactBall": (node(m, unreal.MaterialExpressionVectorParameter, -600, 640,
            parameter_name="ContactBall", default_value=unreal.LinearColor(0,0,0,0)), ""),
        "AlbedoIn": (colour, pin)
    }, 3, 410)


def block_turf(tex):
    # Matte voxel turf ground material (zero glossy white glare on Block Kingdom / Block Valley hills!)
    bg = material("M_BlockGround")
    bg_tex = node(bg, unreal.MaterialExpressionTextureSampleParameter2D, -600, -120, parameter_name="SignTex", texture=tex["T_oak_2_A"])
    bg_tex.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_COLOR)
    plug(ball_contact(bg, bg_tex, "RGB"), P.MP_BASE_COLOR)
    number(bg, 0.90, P.MP_ROUGHNESS, 40)
    number(bg, 0.10, P.MP_SPECULAR, 100)
    done(bg)


def ridge_storybook(tex):
    """Two lightweight materials for the Autumn Ridge cartoon pilot only."""
    m = material("M_RidgeStoryTurf", tangent_space_normal=False)
    def field(name, y):
        return node(m, unreal.MaterialExpressionTextureObjectParameter, -900, y,
                    parameter_name=name, texture=tex["T_surface_none"],
                    sampler_type=unreal.MaterialSamplerType.SAMPLERTYPE_LINEAR_COLOR)
    colour = code(m, """
float2 p = float2(Pos.y, -Pos.x) * .01;
bool outside = Map.x < -.5;
float4 a = outside ? float4(1,1,1,1) : Texture2DSampleLevel(SurfaceA,SurfaceASampler,Map,0);
float4 b = outside ? float4(.45,1,0,1) : Texture2DSampleLevel(SurfaceB,SurfaceBSampler,Map,0);
float fair = (a.r * 255. - 128.) * .1;
float green = a.g * 2.55;
float sand = a.b * 2.55;
float tee = (a.a * 255. - 128.) * .1;
float blade = dot(p,float2(cos(Heading),sin(Heading)));
float bands = smoothstep(-.13,.13,sin(blade*.56));
float brush = sin(p.x*.31+p.y*.23) * cos(p.y*.54-p.x*.18);
float wash = .5+.5*sin(p.x*.105+p.y*.074+brush*.5);
float3 rough = lerp(float3(.028,.114,.057),float3(.069,.188,.079),wash);
float3 cut = lerp(float3(.073,.244,.065),float3(.129,.343,.083),bands);
float3 c = lerp(rough,cut*.72,1.-smoothstep(1.3,1.52,fair));
c = lerp(c,cut,1.-smoothstep(-.16,.16,fair));
c = lerp(c,float3(.051,.196,.059),1.-smoothstep(.38,.47,tee));
c = lerp(c,float3(.085,.245,.068)*(.95+.05*bands),1.-smoothstep(-.07,.08,tee));
c = lerp(c,float3(.054,.198,.061),1.-smoothstep(1.055,1.073,green));
float3 putting = lerp(float3(.158,.384,.095),float3(.176,.412,.101),bands);
c = lerp(c,putting,1.-smoothstep(.989,1.005,green));
c = lerp(c,float3(.065,.204,.059),1.-smoothstep(1.006,1.025,sand));
c = lerp(c,lerp(float3(.81,.645,.357),float3(.55,.36,.175),smoothstep(.90,.975,sand)),1.-smoothstep(.983,1.0,sand));
c = lerp(c,float3(.42,.32,.227),smoothstep(.2,.52,b.b)*smoothstep(.6,1.8,fair)*step(1.1,green)*step(1.1,sand)*step(.5,tee));
float cupDistance = length(p-float2(PinX,PinZ));
float contact = (1.-smoothstep(.06,.32,cupDistance)) * (1.-smoothstep(.8,1.,green));
return c*(1.+brush*.029)*(1.-.52*contact);
""", {
        "Pos": (node(m, unreal.MaterialExpressionWorldPosition, -900, -310), ""),
        "Map": (node(m, unreal.MaterialExpressionTextureCoordinate, -900, -210, coordinate_index=1), ""),
        "Heading": (node(m, unreal.MaterialExpressionScalarParameter, -900, -110, parameter_name="Heading", default_value=0.), ""),
        "PinX": (node(m, unreal.MaterialExpressionScalarParameter, -900, 200, parameter_name="PinX", default_value=0.), ""),
        "PinZ": (node(m, unreal.MaterialExpressionScalarParameter, -900, 300, parameter_name="PinZ", default_value=0.), ""),
        "SurfaceA": (field("SurfaceA", 0), ""), "SurfaceB": (field("SurfaceB", 100), "")
    }, 3, -120)
    plug(ball_contact(m, colour), P.MP_BASE_COLOR)
    number(m, .88, P.MP_ROUGHNESS, 150)
    number(m, .14, P.MP_SPECULAR, 220)
    done(m)
    pond = material("M_RidgeStoryPond", tangent_space_normal=False)
    tint = code(pond, """
float2 p = Pos.xy*.01;
float v = saturate(abs(ViewWS.z));
float ripple = sin(p.x*.64 + sin(p.y*.84 + T*.7)*1.3 + T*.53);
float crossWave = sin(dot(p,float2(1.69,1.18))-T*.83+sin(p.y*.77));
float crest = sin(p.x*2.06 + sin(p.y*.9 + T*.65) + T*.91 + ripple*1.15 + crossWave);
float glint = smoothstep(.91,.995,crest)*smoothstep(.34,.79,ripple)*smoothstep(.26,.9,sin(p.y*2.7+T));
float3 lagoon = lerp(float3(.012,.175,.366),float3(.024,.432,.421),saturate(v*2.+.13*ripple));
return lagoon + glint*float3(.24,.32,.29) + .009*(crest+crossWave);
""", {"Pos": (node(pond, unreal.MaterialExpressionWorldPosition, -900, -150), ""),
      "T": (node(pond, unreal.MaterialExpressionTime, -900, 0), ""),
      "ViewWS": (node(pond, unreal.MaterialExpressionCameraVectorWS, -900, 150), "")}, 3, -150)
    plug(tint, P.MP_BASE_COLOR)
    number(pond, .21, P.MP_ROUGHNESS, 140)
    number(pond, .19, P.MP_SPECULAR, 210)
    done(pond)


def main():
    if os.environ.get("HQ_BLAST_MAT_ONLY") == "1":
        blast_soft_material()
        say("DONE_BLAST_MAT")
        return
    if os.environ.get("HQ_VOXEL_MATS_ONLY") == "1":
        for name in ("M_VoxelGrass", "M_VoxelPath", "M_VoxelSky", "M_VoxelBlock"):
            if assets.does_asset_exist("%s/%s" % (SW, name)):
                assets.delete_asset("%s/%s" % (SW, name))
        # M_VoxelBlock is built inside course_details; recreate it in the same run that deleted it.
        course_details(pictures())
        voxel_ground_and_sky_materials()
        say("DONE_VOXEL_MATS")
        return
    if os.environ.get("HQ_REBUILD_ALL") == "1":
        for name in ("M_Ground", "M_Leaf", "M_Wood", "M_Grass", "M_White", "M_Flag", "M_Cup", "M_Water", "M_Rock", "M_SkyCliff", "M_SkyCloud", "M_TeeMarker", "M_Pole", "M_Bronze", "M_Timber", "M_DarkTimber", "M_Plaque", "M_RedPaint", "M_YellowPaint", "M_SlateRoof", "M_Reed", "M_Cattail", "M_FallingLeaf", "M_GolfBall", "M_SkyDome", "M_Waterfall", "M_MagicCrystal", "M_AlpinePeak"):
            if assets.does_asset_exist("%s/%s" % (SW, name)):
                assets.delete_asset("%s/%s" % (SW, name))
        for folder in ("Meshes", "Raw", "Textures"):
            if assets.does_directory_exist("%s/%s" % (SW, folder)):
                assets.delete_directory("%s/%s" % (SW, folder))
    tex = pictures()
    import_local_megascans(tex)
    parents = plants(tex)
    plain("M_White", (0.86, 0.86, 0.84), 0.35)
    course_details(tex)
    sky_cliff(tex)
    sky_cloud()
    plain("M_Cup", (0.004, 0.004, 0.004), 0.95)
    water(tex)
    ridge_storybook(tex)
    mirror_pond()
    blast_soft_material()
    magic_golf_materials()
    sky_dome()
    voxel_ground_and_sky_materials()
    meshes(tex, parents)
    # Prepare the newly used spindle scan at content-build time. Its
    # initial derived mesh build can consume the whole hole-load budget.
    spindle = "/Game/Megaplant_Library/Shrub_European_Spindle/Shrub_European_Spindle_01/Shrub_European_Spindle_01_A"
    if assets.does_asset_exist(spindle):
        shrub = unreal.load_asset(spindle)
        if shrub:
            say(f"Spindle bounds {shrub.get_bounds()}")
    ground(tex, parkland=True, summer=True)
    ground(tex, parkland=True)
    ground(tex)  # last: its file is what says that all of this is in place
    say("DONE")


def preview_summer_ground(ridge=False):
    """Rebuild only the study material against previously imported textures."""
    if os.environ.get("HQ_REBUILD_ALL") == "1":
        raise RuntimeError("Preview cannot be combined with a full content build")
    names = ["T_surface_none", "T_CutNap", "T_Sward"]
    names += ["T_" + family + "_" + suffix
              for family in ("fairway", "rough", "forest", "fescue", "sand")
              for suffix in ("albedo", "nr")]
    tex = {name: unreal.load_asset(SW + "/Textures/" + name) for name in names}
    missing = [name for name, value in tex.items() if not value]
    if missing or not assets.does_asset_exist(SW + "/M_SummerLinks"):
        raise RuntimeError("Run full HQ setup first. Missing study inputs: " + str(missing))
    ground(tex, parkland=True, summer=True, ridge=ridge)
    say("SUMMER PREVIEW COMPLETE")


def preview_summer_crown():
    """Atlas alpha preserves leaf edges. Instance-space distances are in cm."""
    m = material("M_SummerCrownProbe", blend_mode=unreal.BlendMode.BLEND_MASKED,
                 opacity_mask_clip_value=0.42, two_sided=True,
                 shading_model=unreal.MaterialShadingModel.MSM_TWO_SIDED_FOLIAGE)
    tex = node(m, unreal.MaterialExpressionTextureSampleParameter2D, -800, -200,
               parameter_name="Scan", texture=unreal.load_asset("/Game/SW/Textures/T_oak_2_A"))
    pos = node(m, unreal.MaterialExpressionLocalPosition, -850, 50)

    def vector(label, y):
        return node(m, unreal.MaterialExpressionVectorParameter, -850, y,
                    parameter_name=label, default_value=unreal.LinearColor(0, 0, 1, 1))

    # Do not normalise after transforming the sunlight into the scaled instance.
    tr = node(m, unreal.MaterialExpressionTransform, -630, 700,
              transform_source_type=unreal.MaterialVectorCoordTransformSource.TRANSFORMSOURCE_WORLD,
              transform_type=unreal.MaterialVectorCoordTransform.TRANSFORM_INSTANCE)
    if not edit.connect_material_expressions(vector("SunDir", 700), "RGB", tr, ""):
        raise RuntimeError("Cannot connect crown sun direction")
    params = {"LocalPoint": (pos, ""), "Centre": (vector("CrownCentre", 270), "RGB"),
              "Radii": (vector("CrownRadii", 490), "RGB"), "Incoming": (tr, ""),
              "ScanRGB": (tex, "RGB"), "LeafTone": (vector("LeafTone", 900), "RGB")}
    rgb = code(m, """
float3 R=max(Radii,1.0);
float3 q=(LocalPoint-Centre)/R, d=Incoming/R;
float a=max(dot(d,d),1.e-10), b=dot(q,d);
float h=b*b-a*(dot(q,q)-1);
float distanceM=h>0 ? max(0.0,(sqrt(max(h,0.0))-b)/a)*0.01 : 0;
float light=lerp(0.35,1.0,exp(-0.35*distanceM));
float lum=dot(ScanRGB,float3(0.2126,0.7152,0.0722));
float detail=lerp(1,clamp(lum/0.115,0.36,1.86),0.58);
return LeafTone*detail*light;
""", params, 3)
    plug(rgb, P.MP_BASE_COLOR)
    plug(code(m, "return c*0.52;", {"c": (rgb, "")}, 3, 130), P.MP_SUBSURFACE_COLOR)
    number(m, 0.85, P.MP_ROUGHNESS, 240)
    number(m, 0.12, P.MP_SPECULAR, 320)
    plug(tex, P.MP_OPACITY_MASK, "A")
    usages = ["SKELETAL_MESH", "NANITE", "VOXELS", "NANITE_ASSEMBLIES", "INSTANCED_SKINNED_MESH"]
    done(m, *(getattr(unreal.MaterialUsage, "MATUSAGE_" + k) for k in usages))
    say("CROWN PREVIEW COMPLETE")


def preview_needle():
    """Same alpha in both passes. Chroma key separates needles from bright sky."""
    m = material("M_NeedleDiagnostics", blend_mode=unreal.BlendMode.BLEND_MASKED,
                 opacity_mask_clip_value=0.42, two_sided=True,
                 shading_model=unreal.MaterialShadingModel.MSM_TWO_SIDED_FOLIAGE)
    tex = node(m, unreal.MaterialExpressionTextureSampleParameter2D, -800, -200,
               parameter_name="Scan", texture=unreal.load_asset("/Game/SW/Textures/T_oak_2_A"))
    plug(tex, P.MP_OPACITY_MASK, "A")
    for i, (name, prop) in enumerate([("Diffuse", P.MP_BASE_COLOR), ("KeyColour", P.MP_EMISSIVE_COLOR)]):
        plug(node(m, unreal.MaterialExpressionVectorParameter, -530, i*210, parameter_name=name,
                  default_value=unreal.LinearColor(0, 0, 0, 1)), prop, "RGB")
    number(m, 0.9, P.MP_ROUGHNESS, 420)
    number(m, 0.0, P.MP_SPECULAR, 540)
    usages = ["SKELETAL_MESH", "NANITE", "VOXELS", "NANITE_ASSEMBLIES", "INSTANCED_SKINNED_MESH"]
    done(m, *(getattr(unreal.MaterialUsage, "MATUSAGE_" + k) for k in usages))
    say("NEEDLE PREVIEW COMPLETE")


if "-HqSkyCloud" in unreal.SystemLibrary.get_command_line().split():
    sky_cloud()
    say("SKY CLOUD COMPLETE")
elif "-HqSkyCliff" in unreal.SystemLibrary.get_command_line().split():
    sky_cliff({"T_forest_albedo": unreal.load_asset(SW + "/Textures/T_forest_albedo")})
    say("SKY CLIFF COMPLETE")
elif "-HqBlockkaos" in unreal.SystemLibrary.get_command_line().split():
    voxel_ground_and_sky_materials()
    blast_soft_material()
    say("BLOCKKAOS MATERIALS COMPLETE")
elif "-HqRidgeStory" in unreal.SystemLibrary.get_command_line().split():
    block_turf({"T_oak_2_A": unreal.load_asset(SW + "/Textures/T_oak_2_A")})
    ridge_storybook({"T_surface_none": unreal.load_asset(SW + "/Textures/T_surface_none")})
    say("RIDGE STORY COMPLETE")
elif "-HqPreviewNeedle" in unreal.SystemLibrary.get_command_line().split():
    preview_needle()
elif "-HqPreviewSummerCrown" in unreal.SystemLibrary.get_command_line().split():
    preview_summer_crown()
elif "-HqPreviewRidgeLandscape" in unreal.SystemLibrary.get_command_line().split():
    if assets.does_asset_exist(SW + "/M_RidgeLandscape01"):
        raise RuntimeError("Ridge material exists. Use a new revision.")
    preview_summer_ground(ridge=True)
elif "-HqPreviewSummerGround" in unreal.SystemLibrary.get_command_line().split():
    preview_summer_ground()
else:
    main()
