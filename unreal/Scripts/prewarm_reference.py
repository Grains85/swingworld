import unreal,time
for kind in ['Black_Alder','European_Beech','European_Ash','Nordmann_Fir']:
    start=time.monotonic()
    path=f"/Game/Megaplant_Library/Tree_{kind}/Tree_{kind}_01/Tree_{kind}_01_A"
    unreal.log(f"[Stand] Preparing {kind}")
    tree=unreal.load_asset(path)
    if not tree: raise RuntimeError(path)
    # Force pending render builds to complete before the next tree.
    bounds=tree.get_bounds()
    unreal.log(f"[Stand] Prepared {kind} in {time.monotonic()-start:.1f}s, bounds {bounds}")
