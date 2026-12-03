import json, sys, cv2, numpy as np
sys.path.insert(0,'/home/claude/bl')
from tm import readexr, aces, srgb
EXP=dict(hall=0.55,stair=0.55,lobby=0.5,apt=0.5)
def exposure_for(c):
    w=c['w']; return sum(EXP[k]*w[k] for k in EXP)
def finish(lin_bgr, cam, bloom=0.07, vig=0.22, sat=1.06, out_w=None):
    x=lin_bgr[...,::-1].astype(np.float32)*exposure_for(cam)          # RGB, экспозиция
    h,w=x.shape[:2]
    # свечение вокруг ярких источников и окон (на линейном изображении)
    hp=np.maximum(x-0.9,0)
    g=cv2.GaussianBlur(hp,(0,0),w/60)*0.6+cv2.GaussianBlur(hp,(0,0),w/18)*0.9
    x=x+g*bloom*4.0
    y=srgb(aces(x))
    l=(y*np.array([0.2126,0.7152,0.0722],np.float32)).sum(-1,keepdims=True); y=np.clip(l+(y-l)*sat,0,1)
    yy,xx=np.mgrid[0:h,0:w].astype(np.float32); d=np.hypot((xx/w-0.5)*1.0,(yy/h-0.5)*0.85)
    y=y*(1-vig*np.clip((d-0.25)/0.6,0,1)**1.5)[...,None]
    y=(y[...,::-1]*255+0.5).astype(np.uint8)
    return y
if __name__=='__main__':
    cams=json.load(open('/home/claude/bl/scene/cams.json'))
    pre=sys.argv[1]; idxs=[int(x) for x in sys.argv[2].split(',')]
    for i in idxs:
        lin=readexr(f'{pre}{i:04d}.exr'); cv2.imwrite(f'{pre}{i:04d}.jpg',finish(lin,cams[i]),[cv2.IMWRITE_JPEG_QUALITY,94])
