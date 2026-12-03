import sys; sys.path.insert(0,'/home/claude/bl')
from scene import *
# story.py outPrefix w h spp step  — раскадровка всего фильма с шагом step кадров, с размытием в движении
pre=sys.argv[1]; w=int(sys.argv[2]); h=int(sys.argv[3]); spp=int(sys.argv[4]); step=int(sys.argv[5]); cfgx=json.loads(sys.argv[6]) if len(sys.argv)>6 else {}
cams=json.load(open(f'{BL}/scene/cams.json'))
cam,door=setup(f'{BL}/scene/scene0.glb',f'{BL}/scene/lamps.json',cfgx,w,h,spp)
animate(cam,door,cams)
sc=bpy.context.scene; sc.render.image_settings.file_format='OPEN_EXR'; sc.render.image_settings.color_depth='16'; sc.render.image_settings.exr_codec='DWAA'
frames=[int(x) for x in sys.argv[7].split(',')] if len(sys.argv)>7 else list(range(0,len(cams),step))
for i in frames:
    sc.frame_set(i); sc.render.filepath=f'{pre}{i:04d}.exr'
    t=time.time(); bpy.ops.render.render(write_still=True); print('## RENDER',i,round(time.time()-t,1),'s',flush=True)
