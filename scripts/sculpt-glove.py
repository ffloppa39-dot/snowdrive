"""Bake the right driving glove in millimetres around a 42 mm rim.
Run from the repository root with numpy, scipy, scikit-image, fast-simplification and trimesh.
The game mirrors the same mesh for the left hand.
"""
import gzip
from pathlib import Path
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import map_coordinates, gaussian_filter
from skimage.measure import marching_cubes
import fast_simplification
import trimesh

step = .85
origin = np.array([-60, -125, -54])
shape = np.ceil(([102, 70, 134]-origin)/step).astype(int)
x, y, z = [i.astype('f')*step+float(a) for i,a in zip(np.ogrid[tuple(slice(n) for n in shape)],origin)]
def smooth(a,b,k):
    return np.minimum(a,b)-np.maximum(k-np.abs(a-b),0)**2/(4*k)
def narrow(v,s):
    return np.exp(-(v/s)**2)
def curve(t,rows):
    return PchipInterpolator([r[0] for r in rows],np.array(rows)[:,1:],axis=0)(t.clip(rows[0][0],rows[-1][0])).astype('f').T

# A flattened palm with an oblique metacarpal arch. Sections taper towards
# the wrist and rotate out of the knuckle line as the leather gathers.
cx,cy,rx,ry,roll = curve(z.ravel(),[
    (-5,33,2,5,13,.12),(5,32,1,13,35,.15),(17,31,0,18,44,.18),
    (32,24,-3,26,48,.18),(49,13,-13,31,45,.23),
    (64,9,-24,31,43,.25),(79,8,-35,29,39,.25),
    (98,9,-49,26,37,.22),(109,10,-57,25,35,.2)])
u=(x-cx)*np.cos(roll)+(y-cy)*np.sin(roll)
v=(y-cy)*np.cos(roll)-(x-cx)*np.sin(roll)
palm=((np.abs(u/rx)**2.42+np.abs(v/ry)**2.42)**(1/2.42)-1)*rx
field=-smooth(-palm,np.minimum(z+5,108-z),3)
del palm
# A swept chain with individual phalanges and a rolled fingertip.
def sweep(points):
    lo=np.min(np.array(points)[:,:3],0)-29
    hi=np.max(np.array(points)[:,:3],0)+29
    roi=tuple(slice(max(0,int(a)),int(b)+1) for a,b in zip((lo-origin)/step,(hi-origin)/step))
    X,Y,Z=x[roi[0]],y[:,roi[1]],z[:,:,roi[2]]
    local=np.full((X.size,Y.size,Z.size),100,'f')
    for (a,b,c,r),(i,j,k,R) in zip(points,points[1:]):
        dx,dy,dz=i-a,j-b,k-c
        t=np.clip(((X-a)*dx+(Y-b)*dy+(Z-c)*dz)/(dx*dx+dy*dy+dz*dz),0,1)
        distance=np.sqrt((X-a-t*dx)**2+(Y-b-t*dy)**2+(Z-c-t*dz)**2)-r-t*(R-r)
        local=smooth(local,distance,1.55)
    return roi,local

digits=np.full(shape,120,'f')
for i,(h,r,tip) in enumerate([(33.5,11.5,-20),(11,11.6,-24),(-11.2,10.7,-21),(-31.5,9.4,-12)]):
    offset=-(h*h)/339
    knuckle=13+(i-1)*1.4
    roi,finger=sweep([(32+offset,h-3,27,r+1.8),(35+offset,h,knuckle,r+1.6),
        (34+offset,h+1,0,r),(29.5+offset,h+1,-14,r-.4),(23+offset,h+1,-23,r-.7),
        (11+offset,h,-29,r-1.5),(-1+offset,h,-31,r-1.7),
        (tip*.6+offset,h+1,-29,r-2.1),(tip+offset,h+2,-22-i%2*1.7,r-2.5)])
    digits[roi]=smooth(digits[roi],finger,1.72)
field=smooth(field,digits,7)
del digits
# Thenar pad, saddle joint, proximal and distal phalanges of the thumb.
for points,k in [
 ([(9,-26,65,24),(4,-6,49,21),(5,12,39,18),(10,26,30,14)],11),
 ([(2,-11,66,19),(-10,-1,58,18),(-18,11,48,17),(-24,20,39,15),
   (-27,28,31,13.9),(-26,35,23,12.5),(-25,38,18,11.6)],6.8)]:
    roi,thumb=sweep(points)
    field[roi]=smooth(field[roi],thumb,k)
# Subtle tendons, compressed folds and knuckle creases, all in glove space.
folds=np.zeros(shape,'f')
for t in [-30,-10,11,31]:
    g=v-t*(1.05-.003*z)+2*np.sin(z*.09+t)
    folds+=narrow(z-35,28)*(1.7*narrow(g,6)-.65*narrow(g+8,3))
field-=folds*np.clip((u-2)*.08,0,1)
for j in [0,1,2,3]:
    a=z-58-6.4*j+.18*v+3.6*np.sin(v*.085+j*.32)+.06*u
    field+=(1.1*narrow(a,1.35)-.62*narrow(a-2.6,2))*narrow(v-12+6*j,26)
for a in [z-6+1.7*np.sin(y*.3),z-2+.08*y+2*np.sin(y*.24)]:
    field+=.78*narrow(a,.91)*np.clip((x-28)*.15,0,1)
for d in [0,4]:
    field+=.69*narrow(z-.52*y-13+d,1.05)*narrow(x+25,13)*narrow(y-19,16)
# Keep the contact face wrapped around the grip. Preserve contact under load.
radial=np.sqrt((168+x)**2+y*y)-168
rim=np.sqrt((radial*.958)**2+z*z)
field=-smooth(-field,rim-19.45,2.8)
field=gaussian_filter(field,.67)
points,faces,_,_=marching_cubes(field,0,gradient_direction='ascent',allow_degenerate=False)
points,faces=fast_simplification.simplify(points.astype('d'),faces,target_count=27500,agg=4)
mesh=trimesh.Trimesh(points*step+origin,faces,process=False)
if mesh.volume<0: mesh.invert()
# Contact darkening between the fingers, the rim, and the thumb.
pos=mesh.vertices
ao=np.zeros(len(pos))
for r,gain in [(2,.23),(5,.24),(11,.19),(21,.15)]:
    query=(pos+mesh.vertex_normals*r-origin)/step
    sample=map_coordinates(np.minimum(field,rim-19),query.T,order=1,mode='nearest')
    ao+=gain*np.clip(1-sample/r,0,1)
color=np.round(255*(1-ao)).astype('uint8')
mesh.visual=trimesh.visual.ColorVisuals(mesh,vertex_colors=np.stack([color]*3+[np.full_like(color,255)],axis=1))
mesh.apply_scale(.001)
data=trimesh.exchange.gltf.export_glb(mesh,include_normals=True)
path=Path('public/assets/glove.glb.gz')
path.write_bytes(gzip.compress(data,compresslevel=9,mtime=0))
print(len(mesh.vertices),len(mesh.faces),mesh.bounds,mesh.is_watertight,path.stat().st_size)
