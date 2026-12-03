import sys; sys.path.insert(0,'/home/claude/bl')
from scene import *
# still_k.py outDir w h spp style[,style...]  — виды кухни: тот же ракурс, что и последний кадр фильма
out=sys.argv[1]; w=int(sys.argv[2]); h=int(sys.argv[3]); spp=int(sys.argv[4]); styles=[int(x) for x in sys.argv[5].split(',')]
thr=int(sys.argv[6]) if len(sys.argv)>6 else 2
os.makedirs(out,exist_ok=True)
cams=json.load(open(f'{BL}/scene/cams.json')); c=cams[540]
for st in styles:
    f=f'{out}/k{st}.exr'
    if os.path.exists(f): continue
    cam,door=setup(f'{BL}/scene/scene{st}.glb',f'{BL}/scene/lamps.json',{},w,h,spp)
    sc=bpy.context.scene; sc.render.threads=thr; sc.render.use_motion_blur=False
    sc.render.image_settings.file_format='OPEN_EXR'; sc.render.image_settings.color_depth='16'
    set_frame(cam,door,c); cam.data.dof.aperture_fstop=9.0; cam.data.dof.focus_distance=4.2
    for i in range(0): pass
    sc.cycles.adaptive_threshold=0.01; sc.cycles.adaptive_min_samples=8; sc.cycles.sample_clamp_indirect=4.0
    light_ranges(540)
    sc.render.filepath=f; t=time.time(); bpy.ops.render.render(write_still=True); print('## STILL',st,round(time.time()-t,1),'s',flush=True)
