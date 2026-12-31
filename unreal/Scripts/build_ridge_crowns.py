"""Generate local, optional crown assemblies. Never change the source library."""
import unreal as u

assets = u.EditorAssetLibrary
species_list = ('Hornbeam', 'Norway_Spruce', 'Ginkgo', 'Silver_Birch', 'Rowan')
second = '-RidgeSprays' in u.SystemLibrary.get_command_line().split()
for species in (('Norway_Spruce',) if second else species_list):
    tree = 'Tree_' + species
    source = f'/Game/Megaplant_Library/{tree}/{tree}_01/{tree}_01_A'
    destination = f'/Game/RidgeCrowns/V{2 if second else 1}/{tree}_01_A'
    if not assets.does_asset_exist(source):
        u.log_warning('Local source missing ' + source)
        continue
    if assets.does_asset_exist(destination):
        u.log('Keeping existing ' + destination)
        continue
    local = assets.duplicate_asset(source, destination)
    changed = u.RidgeCrownTools.build_local_crown(local, 2 if second else 1)
    if changed <= 0 or not assets.save_loaded_asset(local, False):
        raise RuntimeError(f'Could not rebuild {tree}: {changed}')
    u.log(f'[RidgeCrown] {species} changed={changed}')
