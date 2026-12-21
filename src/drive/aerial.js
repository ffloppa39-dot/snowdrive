// Mountain lift. Each car hangs below a moving grip on one of two
// drooping ropes. The return trip follows the second rope downhill.
import * as T from 'three'
import {sample} from './pass.mjs'
import {Parts,wood,iron,frost,rock,snow,lit} from './props.js'
import {rail} from './wayside.js'
const {PI,sin,cos,max,min,abs,hypot,atan2}=Math
const pearl=0xf7f5ef,scarlet=0xe92717,glass=0x23374d
import {routes,guide} from './lift-lines.mjs'
function cabin(mat,large){
 const a=new Parts(),s=large?1.18:1
 a.origin(0,0,0,0,s)
 const box=a.box.bind(a)
 // Chamfered cabin with a glazed central band, lower skirt, door
 // pillars, sun strip and a small Swiss badge on each side.
 let prev
 for(const [y,w,l,col] of [[-3.84,.754,.837,iron],[-3.72,.923,1.01,iron],[-3.56,1.013,1.117,scarlet],[-2.96,1.047,1.14,scarlet],
  [-2.88,1.054,1.146,pearl],[-2.81,1.056,1.147,0x253342],[-1.73,1,1.095,glass],[-1.64,1.03,1.124,0x151f30],
  [-1.46,.944,1.048,scarlet],[-1.386,.827,.91,0x253245]]){
  const row=[]
  for(let i=0;i<12;i++){
   const t=(i+.5)*PI/6
   row.push([w*max(-1,min(1,cos(t)*1.36)),y,l*max(-1,min(1,sin(t)*1.36))])
  }
  if(prev)for(let i=0;i<12;i++)a.quad(prev[i],row[i],row[(i+1)%12],prev[(i+1)%12],col)
  prev=row
 }
 box(0,-3.821,0,1.49,.07,1.73,iron)
 box(0,-1.414,0,1.68,.094,1.77,0x506072)
 box(0,-1.365,0,1.56,.036,1.64,frost,snow)
 for(const sign of [-1,1]){
  for(let i of [-1,0,1]){
   box(sign*1.032,-2.27,i*.59,.049,1.191,.056,0x162130,0,sign*.049)
   box(i*.59,-2.27,sign*1.126,.061,1.17,.043,0x172337,0,0,-sign*.042)
  }
  box(sign*1.03,-3.248,0,.07,.369,.119,pearl,lit)
  box(sign*1.032,-3.248,0,.068,.118,.361,pearl,lit)
  box(0,-3.28,sign*1.136,.36,.103,.04,pearl,lit)
  box(0,-3.28,sign*1.136,.105,.36,.04,pearl,lit)
  box(sign*1.043,-1.73,0,.044,.052,1.41,0x9cb5cc)
  box(sign*.93,-3.646,0,.094,.1,1.75,0x303c50)
  box(sign*.42,-1.277,0,.107,.142,1.29,iron)
 }
 box(0,-1.28,0,1.11,.141,.149,0x343d4d)
 box(-.17,-.809,0,.136,1.02,.155,iron,0,.36)
 box(-.17,-.236,0,.137,.52,.157,iron,0,-.76)
 box(0,-.023,0,.203,.16,.811,0x202c39)
 const mesh=a.mesh(mat)
 mesh.matrixAutoUpdate=true
 return mesh
}
function pylon(p,land,point,angle){
 const {x,y,z}=point,base=land.read(x,z),h=y-base
 p.origin(x,base,z,angle)
 p.box(0,-4.86,0,2.36,12.19,2.42,0x8c8885,rock)
 p.box(0,1.232,0,2.54,.237,2.57,frost,snow)
 p.post(0,1,0,h-1.84,.688,0x727985,0,12,.384)
 for(let s of [-1,1]){
  p.box(s*.256,h*.51,.631,.049,h-1.31,.061,iron)
  p.box(2.376*s,h-.472,0,.46,.23,3.78,0x394254)
  for(let j=-3;j<=3;j++){
   p.box(2.376*s,h-.299,j*.528,.308,.366,.369,0x232b37)
   p.box(2.376*s,h-.131,j*.528,.396,.101,.479,0x7b8b9d)
  }
  p.box(1.221*s,h-1.81,0,3.13,.181,.193,iron,0,.585*s)
  p.box(s*.271,h+.012,-.488,.071,1.79,.084,iron)
 }
 p.box(0,h-.775,0,5.95,.423,.89,0x435165)
 p.box(0,h-.529,0,5.95,.094,.941,frost,snow)
 for(let i=1.32;i<h-.61;i+=.38)p.box(0,i,.652,.544,.045,.073,0x3b4655)
 p.box(0,h-.503,-.48,.09,1.76,.094,iron)
 p.post(0,h+.39,-.48,.254,.127,0xff3019,lit)
}
function terminal(p,land,point,angle,flip){
 const {x,y,z}=point,base=land.read(x,z),h=max(0,y-base)
 p.origin(x,base,z,angle+flip)
 p.box(0,h-5.98,0,8.8,2.13,8.5,0x534d4e,wood)
 for(let s of [-1,1])for(let t of [-1,1]){
  const x=s*3.26,z=t*3.13
  p.box(x,h*.5-4,z,1.1,h+5,1.1,0x888187,rock)
  p.box(x,h-2.11,z,.231,6.4,.231,iron)
 }
 p.box(0,h-2.39,-4.46,8.53,5.42,.64,0x574139,wood)
 p.box(0,h-1.94,-4.079,6.27,1.58,.16,0xffbf60,lit)
 for(let j=-3;j<=3;j++)p.box(j,h-1.94,-3.951,.122,1.73,.12,iron)
 p.box(0,h+.32,0,9.4,1.05,10.7,iron)
 p.box(0,h+.17,0,9.51,.47,10.79,scarlet)
 p.box(0,h+1.03,0,9.86,.409,10.91,frost,snow)
 p.box(0,h-.314,0,9.27,.286,10.66,0x283345)
 for(let j=-2;j<=2;j++)p.box(j*1.81,h-.51,5.225,1.55,.079,.287,0xffd37c,lit)
}
export function lifts(mat,land,add){
 const lines=[]
 routes.forEach(([d,side,A,B,C,dip,n,speed,phase],i)=>{
  const r=sample(d),dx=r.cs*side,dz=r.sn*side,angle=atan2(dx,dz)
  function at(h,v,track=0){
   return {x:r.x+dx*h+track*dz,y:r.y+v,z:r.z+dz*h-track*dx}
  }
  const p=new Parts()
  const sections=[]
  let length=0
  for(const [a,b,sag] of [[A,B,dip],[B,C,dip*3.2]]){
   const l=hypot(b[0]-a[0],b[1]-a[1])
   const section=(t,track)=>{
    const offset=a[0]+t*(b[0]-a[0])
    return at(offset,guide(a,b,sag,offset,a===A),track)
   }
   sections.push({s:length,l,section});length+=l
   for(const w of [-2.376,2.376,0]){
    let prev
    const steps=Math.ceil(l/2.13)
    for(let j=0;j<=steps;j++){
     const now=section(j/steps,w)
     if(prev)rail(p,prev,now,w?0:.552,w?.056:.032,w?.071:.036,0x212937,0,.01)
     prev=now
    }
   }
  }
  terminal(p,land,at(...A),angle,0);terminal(p,land,at(...C),angle,PI)
  pylon(p,land,at(...B),angle)
  add(p.mesh(mat),r,390,360)
  const template=cabin(mat,i===2),cars=[],radius=2.376,turnLength=PI*radius,half=length+turnLength
  for(let j=0;j<2*n;j++){
   const mesh=template.clone()
   const centre=at(75,0)
   add(mesh,centre,270,333);cars.push(mesh)
  }
  lines.push(time=>{
   for(let j=0;j<cars.length;j++){
    const mesh=cars[j],travel=(time*speed+j*half/n+phase)%(2*half)
    const reverse=travel>=half,progress=reverse?travel-half:travel,turn=reverse?-1:1
    let point,yaw=angle+(reverse?PI:0)
    if(progress<length){
     const station=reverse?length-progress:progress
     const {s,l,section}=sections[station>sections[1].s?1:0]
     point=section((station-s)/l,turn*radius)
    }else{
     const theta=(progress-length)/radius,stop=reverse?A:C
     point=at(stop[0]+turn*radius*sin(theta),stop[1],turn*radius*cos(theta))
     yaw-=theta
    }
    mesh.position.set(point.x,point.y,point.z)
    mesh.rotation.set(.018*sin(time*1.9+j),yaw,.029*turn*sin(time*1.73+j*1.54),'YXZ')
   }
  })
 })
 return time=>{for(let move of lines)move(time)}
}
