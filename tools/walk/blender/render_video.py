import sys; sys.path.insert(0,'/home/claude/bl')
from scene import *
# render_video.py outDir w h spp mod rem threads  — кадры i, где i % mod == rem; пропускает готовые
out=sys.argv[1]; w=int(sys.argv[2]); h=int(sys.argv[3]); spp=int(sys.argv[4]); mod=int(sys.argv[5]); rem=int(sys.argv[6]); thr=int(sys.argv[7])
os.makedirs(out,exist_ok=True)
cams=json.load(open(f'{BL}/scene/cams.json'))
cam,door=setup(f'{BL}/scene/scene0.glb',f'{BL}/scene/lamps.json',{},w,h,spp)
sc=bpy.context.scene; sc.render.threads=thr
sc.render.image_settings.file_format='OPEN_EXR'; sc.render.image_settings.color_depth='16'; sc.render.image_settings.exr_codec='DWAA'
animate(cam,door,cams)
t0=time.time(); n=0
for i in range(len(cams)):
    if i%mod!=rem: continue
    f=f'{out}/f{i:04d}.exr'
    if os.path.exists(f): continue
    light_ranges(i); sc.frame_set(i); sc.render.filepath=f
    bpy.ops.render.render(write_still=True); n+=1
    print('## DONE',i,round((time.time()-t0)/n,1),'s/frame',flush=True)
