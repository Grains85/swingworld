import bpy,mathutils
from pathlib import Path
folder=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(folder.parents[1]/'public/models/sol.glb'))
s=bpy.context.scene
s.world=bpy.data.worlds.new("Sky")
s.world.color=(.52,.62,.76)
s.render.engine='CYCLES'
s.cycles.samples=6
s.cycles.use_denoising=True
s.render.resolution_x=1000
s.render.resolution_y=820
s.render.resolution_percentage=100
s.render.filepath=str(folder/'Sol.png')
def aim(obj,target):
 obj.rotation_euler=(mathutils.Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
for location,power,size in [((4,-6,9),920,5),((-3,4,7),1100,4),((-4,-5,4),370,5)]:
 bpy.ops.object.light_add(type='AREA',location=location)
 light=bpy.context.object
 light.data.energy=power
 light.data.size=size
 aim(light,(0,0,2))
bpy.ops.mesh.primitive_plane_add(size=200)
bpy.ops.object.camera_add(location=(8,-10,5.1))
s.camera=bpy.context.object
s.camera.data.type='ORTHO'
s.camera.data.ortho_scale=7.15
aim(s.camera,(0,-.55,2.38))
bpy.ops.wm.save_as_mainfile(filepath=str(folder/'Sol.blend'))
bpy.ops.render.render(write_still=True)
