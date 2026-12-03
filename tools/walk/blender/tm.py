import cv2, numpy as np, sys, OpenEXR
def readexr(f):
    ch=OpenEXR.File(f).channels()['RGB'].pixels
    return np.ascontiguousarray(ch[..., ::-1]).astype(np.float32)  # → BGR
def aces(x):  # three.js ACESFilmic (Stephen Hill fit), x — линейный RGB уже с экспозицией
    M1=np.array([[0.59719,0.35458,0.04823],[0.07600,0.90834,0.01566],[0.02840,0.13383,0.83777]],np.float32)
    M2=np.array([[1.60475,-0.53108,-0.07367],[-0.10208,1.10813,-0.00605],[-0.00327,-0.07276,1.07602]],np.float32)
    x=x/0.6; x=x@M1.T
    a=x*(x+0.0245786)-0.000090537; b=x*(0.983729*x+0.4329510)+0.238081; x=a/b
    x=x@M2.T
    return np.clip(x,0,1)
def srgb(x): return np.where(x<=0.0031308,12.92*x,1.055*np.power(np.maximum(x,0),1/2.4)-0.055)
def tonemap(lin, exp=1.0, sat=1.0):
    x=lin[...,::-1].astype(np.float32)*exp   # BGR→RGB
    y=aces(x); y=srgb(y)
    if sat!=1.0:
        l=(y*np.array([0.2126,0.7152,0.0722],np.float32)).sum(-1,keepdims=True); y=np.clip(l+(y-l)*sat,0,1)
    return (y[...,::-1]*255+0.5).astype(np.uint8)
if __name__=='__main__':
    f=sys.argv[1]; lin=readexr(f)
    for e in [float(a) for a in sys.argv[2].split(',')]:
        cv2.imwrite(f.replace('.exr',f'_e{e}.jpg'),tonemap(lin,e),[cv2.IMWRITE_JPEG_QUALITY,93])
    print('mean lin',lin.mean())
