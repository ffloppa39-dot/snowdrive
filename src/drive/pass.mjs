// All coordinates in metres. Map north is -Z, right is +X, heights are
// relative to the valley. Survey control points with preferred bend radii.
// Each tangent segment and fillet is resampled by distance before smoothing.
import {clamp} from './physics.mjs'
const points=[
 [0,88,98],[94,166,96],[47,292,109],[139,429,138],[312,513,112],
 [338,627,93],[248,743,135],[14,797,115],[-72,950,74],
 [133,1090,152],[301,1044,128],[439,1121,137],[612,1063,247],
 [748,940,75],[673,831,102],[463,783,57],[489,666,64],
 [758,680,95],[894,569,181],[906,411,112],[1055,278,67],
 [1137,354,83],[1122,562,112],[1250,681,99],[1383,612,150],
 [1488,449,179],[1402,301,123],[1481,134,106],[1311,-12,171],
 [1111,-39,101],[1023,112,65],[921,81,69],[825,-118,216],
 [681,-248,95],[510,-168,79],[555,-20,110],[735,95,73],
 [713,217,78],[549,238,103],[467,112,103],[329,53,92],
 [262,-179,159],[123,-287,94],[-6,-178,111],[0,-74,198]
]
const {hypot,sin,cos,atan2,abs,PI}=Math
export const wrapAngle=a=>a-2*PI*Math.round(a/(2*PI))
export const ease=v=>(v=clamp(v),v*v*(3-2*v))
export const lerp=(a,b,t)=>a+(b-a)*t
export function rng(seed){
 return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}
function survey(){
 const count=points.length
 const at=i=>points[(i+count)%count]
 const corners=points.map(([x,y,r],i)=>{
  const [a,b]=at(i-1),[c,d]=at(i+1),u=atan2(x-a,y-b),v=atan2(c-x,d-y)
  const turn=wrapAngle(v-u),pre=hypot(a-x,b-y),next=hypot(c-x,d-y)
  return {x,y,u,v,turn,pre,next,t:r*Math.tan(abs(turn)/2)}
 })
 // Give adjacent curves a common tangent. The straight is as short as
 // possible where two large fillets meet.
 for(let i=0;i<count;i++){
  const a=corners[i],b=corners[(i+1)%count],scale=(a.next-3)/(a.t+b.t)
  if(scale<1){a.t*=scale;b.t*=scale}
 }
 let total=0
 const spans=[]
 function add(x,y,a,length,k){
  spans.push({x,y,a,from:total,length,k});total+=length
 }
 for(let i=0;i<count;i++){
  const {x,y,u,v,turn,t,next}=corners[i]
  const r=t/Math.tan(abs(turn)/2)
  add(x-t*sin(u),y-t*cos(u),u,r*abs(turn),Math.sign(turn)/r)
  add(x+t*sin(v),y+t*cos(v),v,next-t-corners[(i+1)%count].t,0)
 }
 const n=Math.round(total/1.25),ds=total/n
 const path=[]
 let current=0,start=0,mind=Infinity
 for(let i=0;i<n;i++){
  while(current+1<spans.length&&spans[current+1].from<=i*ds)current++
  const {x,y,a,from,k}=spans[current],d=i*ds-from
  const X=x+(k?(cos(a)-cos(a+k*d))/k:d*sin(a))
  const Z=-y-(k?(sin(a+k*d)-sin(a))/k:d*cos(a))
  path.push([X,Z])
  if(X*X+Z*Z<mind){mind=X*X+Z*Z;start=i}
 }
 // Convolution gives a smooth steering transition into and out of each
 // corner. Close and resample again so distance is a physical metre.
 const filter=Array.from({length:65},(_,i)=>Math.exp(-.5*((i-32)*ds/11)**2))
 const sum=filter.reduce((a,b)=>a+b)
 const p=path.map((_,i)=>{
  let x=0,z=0
  for(let j=0;j<filter.length;j++){
   let [a,b]=path[(start+i-32+j+n)%n]
   x+=a*filter[j];z+=b*filter[j]
  }
  return {x:x/sum,z:z/sum,d:0}
 })
 p.push({...p[0]})
 for(let i=1;i<=n;i++)p[i].d=p[i-1].d+hypot(p[i].x-p[i-1].x,p[i].z-p[i-1].z)
 const L=p[n].d
 let j=0
 const line=[]
 for(let i=0;i<n;i++){
  const d=L*i/n
  while(p[j+1].d<d)j++
  const a=p[j],b=p[j+1],t=(d-a.d)/(b.d-a.d)
  line.push({d,x:lerp(a.x,b.x,t)-p[0].x,z:lerp(a.z,b.z,t)-p[0].z})
 }
 return {line,L}
}
const {line,L}=survey()
export const length=L,N=line.length,spacing=L/N
export const wrap=d=>d-L*Math.floor(d/L)
export const delta=(a,b)=>a-b-L*Math.round((a-b)/L)
export function windowAt(d,start,end,feather){
 const v=delta(d,(start+end)*.5)
 return ease((.5*(end-start)-abs(v))/feather)
}
// Vertical alignment in surveyed metres. Smooth monotone cubic Hermite
// sections keep a continuous grade across the start and the summit.
const levels=[[-260,66],[-5,77],[114,87],[540,113],[825,122],[1310,158],[1580,166],[2040,143],[2320,148],[2770,122],[3290,100],[3640,113],[3910,108],[4550,58],[4890,49],[5380,17],[5680,23],[6060,51],[6440,49]]
function height(d){
 const n=levels.length
 const get=i=>{const [x,y]=levels[(i+n)%n];return [x+L*Math.floor(i/n),y]}
 const slope=(i)=>{
  const [a,b]=get(i-1),[c,e]=get(i),[f,g]=get(i+1)
  const u=(e-b)/(c-a),v=(g-e)/(f-c)
  return u*v<=0?0:2*u*v/(u+v)
 }
 d=wrap(d+260)-260
 let i=0
 while(i+1<n&&d>=levels[i+1][0])i++
 const [a,b]=get(i),[c,e]=get(i+1),t=(d-a)/(c-a)
 return lerp(b,e,ease(t))+(c-a)*t*(1-t)*((1-t)*slope(i)-t*slope(i+1))
}
const point=i=>line[(i+N)%N]
for(let i=0;i<N;i++){
 const p=line[i],a=point(i-1),b=point(i+1)
 p.y=height(p.d)+.33*sin(2*PI*17*i/N)+.14*sin(2*PI*31*i/N+.4)
 p.yaw=atan2(b.x-a.x,a.z-b.z)
}
for(let i=0;i<N;i++){
 const p=line[i],a=point(i-1),b=point(i+1)
 p.grade=(b.y-a.y)/(2*spacing)
 p.k=wrapAngle(b.yaw-a.yaw)/(2*spacing)
 const avg=wrapAngle(point(i+13).yaw-point(i-13).yaw)/(26*spacing)
 p.bank=-clamp(avg*2.35,-.047,.047)+.004*sin(PI*36*i/N)
 p.width=2.255+.119*sin(PI*16*i/N)+.091*sin(PI*38*i/N+.9)+clamp((abs(avg)-.0025)*41,0,.74)-.435*windowAt(p.d,-73,71,42)
}
for(let i=0;i<N;i++)line[i].db=(point(i+1).bank-point(i-1).bank)/(2*spacing)
export const surveyLine=line
// Tangent, normal, height and crossfall are shared by wheels, snow,
// contact effects, scenery, cameras and the collision model.
export function sample(d,out={}){
 d=wrap(d)
 const v=d/spacing,i=Math.min(N-1,Math.floor(v)),t=v-i
 const a=line[i],b=line[(i+1)%N]
 const yaw=a.yaw+wrapAngle(b.yaw-a.yaw)*t
 out.d=d;out.x=lerp(a.x,b.x,t);out.z=lerp(a.z,b.z,t)
 out.y=lerp(a.y,b.y,t);out.yaw=yaw;out.sn=sin(yaw);out.cs=cos(yaw)
 out.bank=lerp(a.bank,b.bank,t);out.grade=lerp(a.grade,b.grade,t)
 out.db=lerp(a.db,b.db,t);out.k=lerp(a.k,b.k,t);out.width=lerp(a.width,b.width,t)
 return out
}
export function project(x,z,near,out={}){
 let d=near
 for(let i=0;i<3;i++){
  sample(d,out)
  const a=x-out.x,b=z-out.z,h=a*out.cs+b*out.sn,t=a*out.sn-b*out.cs
  out.h=h;out.ground=out.y+h*out.bank+t*out.grade
  if(abs(t)<.0005)break
  d+=t/clamp(1-out.k*h,.54,1.54)
 }
 return out
}
