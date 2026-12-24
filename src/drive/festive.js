// Warm filament strings. The wire, clips and bulbs are in world space.
// One additive batch per site keeps the luminous cores readable at distance.
import * as T from 'three'
import {Parts,wood,iron,lit,frost,snow} from './props.js'
import {mark,rail} from './wayside.js'
import {sample,rng} from './pass.mjs'

const {sin,cos,PI,hypot,min,max}=Math
const point=([x,y,z])=>({x,y,z})
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t)
function filaments(uniforms){
 return new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`
   attribute vec3 bulb;
   varying vec2 st;
   varying vec4 tint;
   uniform float time;
   void main(){
    vec4 eye=viewMatrix*vec4(position,1.);
    float d=length(eye.xyz);
    float size=bulb.x*(1.+.008*d);
    // Offset the glow a few centimetres from the glass, keeping it
    // depth-tested against trees, roof eaves and the car.
    eye.z+=.075;
    eye.xy+=uv*size;
    st=uv;
    float twinkle=.979+.021*sin(time*(1.12+bulb.y)+bulb.y*58.);
    float strength=(1.-smoothstep(64.,192.,d))*twinkle*bulb.z;
    tint=vec4(1.,.57+.219*bulb.y,.186+.236*bulb.y,strength);
    gl_Position=projectionMatrix*eye;
   }`,
  fragmentShader:`
   varying vec2 st;
   varying vec4 tint;
   void main(){
    float r2=dot(st,st);
    // Conserve energy as the emitter becomes smaller than a pixel.
    float pixel=dot(fwidth(st),fwidth(st))*.063;
    float area=.0056+pixel;
    float core=exp2(-r2/area)*.0056/area;
    float glass=exp2(-r2*81.);
    float halo=exp2(-r2*21.)*.111+exp2(-r2*6.)*.028;
    vec3 base=pow(max(tint.rgb,vec3(0.)),vec3(2.2));
    vec3 light=base*(halo+glass*.84)+vec3(1.,.774,.41)*core*4.2;
    gl_FragColor=vec4(light,tint.a);
   }`
 })
}
export function festive(scene,uniforms,mat,add,land){
 const glow=filaments(uniforms),random=rng(12516)
 // Rasterise diffuse pools once onto a single-channel map registered
 // to the terrain grid. The snow, facades, trees and road read the same light.
 const {ox,oz,nx,nz,cell}=land
 const values=new Uint8Array(nx*nz)
 const texture=new T.DataTexture(values,nx,nz,T.RedFormat)
 texture.minFilter=texture.magFilter=T.LinearFilter;texture.needsUpdate=true
 uniforms.warmMap={value:texture}
 uniforms.warmRect={value:new T.Vector4(ox-cell*.5,oz-cell*.5,1/(cell*nx),1/(cell*nz))}
 function pool(x,z,r,energy){
  const u=(x-ox)/cell,v=(z-oz)/cell,k=r/cell
  for(let j=max(0,Math.ceil(v-k));j<=min(nz-1,v+k);j++){
   for(let i=max(0,Math.ceil(u-k));i<=min(nx-1,u+k);i++){
    const t=1-((i-u)**2+(j-v)**2)/(k*k)
    if(t<=0)continue
    const index=j*nx+i
    values[index]=min(255,values[index]+Math.round(255*t*t*t*energy))
   }
  }
 }
 const sources=[]
 function group(centre,range){
  const cable=new Parts(),p=[],attr=[],uv=[],idx=[]
  function line(a,b,r=.015){
   rail(cable,point(a),point(b),0,r,r,0x161820,0,.001)
  }
  function lamp(a,scale=1,power=1){
   const [x,y,z]=a,i=p.length/3,seed=random(),strength=power*(.51+.51*random())
   for(let k=0;k<4;k++){
    p.push(x,y,z);attr.push(.39*scale,seed,strength)
    uv.push(k&1?1:-1,k&2?1:-1)
   }
   idx.push(i,i+1,i+2,i+2,i+1,i+3)
   cable.origin(x,y,z)
   const r=.029*scale
   cable.post(0,-r*.82,0,r*1.53,r,seed<.38?0xffbc56:0xffdc91,lit,6,r*.83)
   cable.post(0,r*.68,0,r*1.3,r*.59,iron,0,6)
  }
  function string(a,b,sag,spacing,scale=1,icicles=false){
   const n=Math.round(hypot(...a.map((x,i)=>x-b[i]))/spacing)
   let prev=a
   for(let j=1;j<=n;j++){
    const t=j/n,anchor=mix(a,b,t)
    anchor[1]-=4*sag*t*(1-t)
    line(prev,anchor,icicles?.022:.015);prev=anchor
    const drop=scale*(.087+.055*random()+(icicles?[0,.11,.22,.12,0,.34][j%6]:.01))
    const bulb=[anchor[0],anchor[1]-drop,anchor[2]]
    if(drop>.09)line(anchor,bulb,.012)
    lamp(bulb,scale)
   }
  }
  function finish(){
   const geo=new T.BufferGeometry()
   geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
   geo.setAttribute('bulb',new T.Float32BufferAttribute(attr,3))
   geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx)
   const halo=new T.Mesh(geo,glow);halo.renderOrder=6
   const site=new T.Group();site.add(cable.mesh(mat),halo);site.userData.nightOnly=true
   add(site,centre,range,224,120)
  }
  return {cable,line,lamp,string,finish}
 }
 function street(d,y,sag,star=false){
  const mid=sample(d),{cable,line,lamp,string,finish}=group(mid,29)
  const anchors=[]
  for(const sign of [-1,1]){
   const base=mark(d,9.72*sign)
   cable.origin(base.x,base.y,base.z,-base.yaw)
   cable.post(0,-2.4,0,y+2.73,.156,0x795341,wood,8,.107)
   cable.post(0,y+.31,0,.117,.163,frost,snow,8,.089)
   for(const h of [.55,1.17,y-.08,y+.12])cable.post(0,h,0,.079,.146,iron)
   anchors.push(cable.point(-sign*.07,y,0))
   pool(base.x,base.z,5,.115)
  }
  string(...anchors,sag,.47,1.11,true)
  // A six-armed snow crystal is tied to the middle of selected spans.
  if(star){
   const center=mix(...anchors,.5)
   center[1]-=sag
   cable.origin(...center,-mid.yaw)
   const offset=(a,h)=>[center[0]+a*mid.cs,center[1]-.94+h,center[2]+a*mid.sn]
   line(center,offset(0,.56))
   for(let i=0;i<6;i++){
    const angle=i*PI/3
    const spoke=(u,v=0)=>offset(u*sin(angle)+v*cos(angle),u*cos(angle)-v*sin(angle))
    line(spoke(0),spoke(.56))
    for(const h of [.145,.284,.421,.56])lamp(spoke(h),.55,.91)
    for(const s of [-1,1]){
     line(spoke(.306),spoke(.44,.139*s))
     lamp(spoke(.44,.139*s),.49,.94)
    }
   }
   lamp(offset(0,0),1.19)
  }
  for(let i=-2;i<=2;i++)pool(mid.x+3.5*i*mid.cs,mid.z+3.5*i*mid.sn,9.6,.142)
  sources.push([mid.x,mid.y+y-sag,mid.z,57])
  finish()
 }
 // Leave the remote mountain stretches dark between inhabited places.
 for(const [d,y,sag,star] of [[-6,6.1,1.46],[27,6.78,2.31,true],
   [1518,7.35,2.26,true],[1545,6.8,2.06],[2296,6.9,1.96],
   [4512,7.04,2.01,true],[4538,6.95,2.08],[4575,7.14,2.01,true],[4610,6.81,1.86],
   [5426,7.14,2.28,true],[5454,6.91,1.96]])street(d,y,sag,star)
 function roof(home,p,edge,depth,peak,slope,a,b){
  if(![50,948,1554,2310,3826,4548,4607,4618,5385,5454,6081,6858].includes(home.d))return false
  const {string,finish}=group(home,44)
  const ht=peak-edge*slope
  for(const s of [-1,1]){
   const end=(depth+.245)*s
   for(const t of [-1,1]){
    string(p.point(t*edge,ht-.17,end),p.point(0,peak-.175,end),.073,.36,.8)
   }
   for(const t of [-1,1]){
    string(p.point(s*(edge+.16),ht-.16,depth*t),p.point(s*(edge+.16),ht-.16,0),.43,.39,.81)
   }
   const w=a-.33
   for(let j=-1;j<=1;j++){
    const at=x=>p.point(w*x/3,3.533,(b+1.35)*s)
    string(at(j*2-1),at(j*2+1),.255,.31,.67)
   }
   const [x,,z]=p.point(0,0,(b+.8)*s)
   pool(x,z,9,.72)
  }
  if(home.d===50||home.d===1554||home.d===4548||home.d===5454){
   let previous
   for(let j=0;j<=6;j++){
    const f=mark(home.d-20+j*14/6,Math.sign(home.h)*9.44)
    const anchor=[f.x,f.y+1.17,f.z]
    if(previous)string(previous,anchor,.31,.36,.76)
    pool(f.x,f.z,4.7,.21);previous=anchor
   }
  }
  finish()
  return true
 }
 // A single local light on the PBR car follows the combined contribution
 // of nearby spans. The thousands of static bulbs need no shadow passes.
 const gold=new T.PointLight(0xffb449,0,22,2);scene.add(gold)
 function move(s){
  let weight=0,x=0,y=0,z=0
  if(uniforms.night.value)for(const [cx,cy,cz,watts] of sources){
   const r2=(s.x-cx)**2+(s.z-cz)**2
   if(r2>=18*18)continue
   const w=watts*(1-r2/324)**3
   x+=cx*w;y+=cy*w;z+=cz*w;weight+=w
  }
  gold.intensity=weight
  if(weight)gold.position.set(x/weight,y/weight,z/weight)
 }
 return {roof,move}
}
