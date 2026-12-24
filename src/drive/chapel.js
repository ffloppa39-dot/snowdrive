// Render a limewashed wayside chapel with a stone plinth, recessed
// lancets, a bell chamber, four clock faces and a copper needle.
import {Parts,wood,lit,snow,iron,frost,masonry} from './props.js'
import {building} from './lodge.js'
const {cos,sin,PI}=Math
const render=0xede1c4,ashlar=0xb4a795,bronze=0x966733,slate=0x3a4452
export function chapel(home,mat,lights){
 const {x,y,z,angle,scale}=home
 const p=new Parts()
 const at=(turn=0)=>p.origin(x,y,z,angle+turn*PI*.5,scale)
 const box=p.box.bind(p)
 const glow=(x,y,z,d,a)=>lights.push([...p.point(x,y,z),d*scale,a])
 function disk(x,y,z,r,c,mode){
  for(let i=0;i<28;i++){
   const a=i*PI/14,b=a+PI/14
   p.tri([x,y,z],[x+r*cos(a),y+r*sin(a),z],[x+r*cos(b),y+r*sin(b),z],c,mode)
  }
 }
 function lancet(x,y,z,w,h,light){
  const half=w*.5
  for(let j=0;j<3;j++){
   const r=half+.11-j*.055,c=[ashlar,0x352e2c,light][j]
   const v=z+j*.043
   box(x,y+h*.5,v,r*2,h,.054,c,j===2?lit:0)
   disk(x,y+h,v+.03,r,c,j===2?lit:0)
  }
  box(x,y+h*.58,z+.16,.059,h*1.27,.06,slate)
  for(let v of [.52,.98])box(x,y+h*v,z+.155,w,.052,.069,slate)
  box(x,y-.071,z+.088,w+.47,.137,.353,ashlar,masonry)
  box(x,y+.02,z+.139,w+.51,.083,.31,frost,snow)
  glow(x,y+h*.65,z+.29,w+1.3,.172)
 }
 at()
 box(0,-.24,0,7.28,2.5,11.01,ashlar,masonry)
 box(0,2.81,0,7.14,4.71,10.85,render)
 box(0,5.02,0,7.44,.28,11.11,ashlar)
 for(let side of [-1,1]){
  const z=5.425*side
  p.tri([-3.57,5.14,z],[3.57,5.14,z],[0,8.04,z],render)
  const slope=-side*.669
  box(2.032*side,6.42,0,5.237,.33,11.75,slate,0,slope)
  box(2.036*side,6.731,0,5.391,.397,11.92,frost,snow,slope)
  for(let a of [-1,1])box(a*3.57,2.75,z,.294,4.61,.367,ashlar,masonry)
  at(side)
  for(let u of [-3.23,0,3.23])lancet(u,1.52,3.61,1.08,2.11,0xffbd5f)
  at()
 }
 // Square tower set into the gable and an inset, dark timber door.
 for(let i=0;i<4;i++){
  at(i)
  const a=-sin(i*PI/2)*4.841,c=cos(i*PI/2)*4.841
  if(!i){
   box(0,4.89,4.84,3.64,10.63,3.64,render)
   box(0,.29,4.84,3.78,1.19,3.77,ashlar,masonry)
   for(let j=0;j<4;j++)box(0,-.05+.106*j,7.13-.205*j,2.91-j*.135,.45,1.87,ashlar,masonry)
   box(0,1.667,6.727,1.93,2.69,.233,ashlar,masonry)
   box(0,1.56,6.86,1.6,2.385,.136,0x51322a,wood)
   box(0,1.371,6.972,.064,2.62,.031,0x302833)
   box(0,3.27,6.82,2.93,.248,1.81,slate)
   box(0,3.42,6.82,2.97,.14,1.88,frost,snow)
   lancet(0,4.14,6.69,.897,1.33,0xffc36e)
   for(let s of [-1,1]){
    box(s*1.271,2.48,6.947,.214,.491,.175,0xffab42,lit)
    glow(s*1.271,2.48,7.11,2.05,.67)
   }
  }
  for(let s of [-1,1])box(a+s*1.711,7.23,c+1.829,.237,5.71,.107,ashlar,masonry)
  const face=c+1.853
  disk(a,8.19,face,1.193,0x564536)
  disk(a,8.19,face+.041,1.083,0xf2c575,lit)
  for(let j=0;j<12;j++){
   let t=j*PI/6
   box(a+.876*cos(t),8.19+.876*sin(t),face+.085,.208,.071,.04,iron,0,t)
  }
  box(a+.269,8.485,face+.146,.81,.087,.06,0x2e323c,0,.84)
  box(a-.308,8.247,face+.143,.673,.099,.061,0x2e323c,0,-.19)
  disk(a,8.19,face+.204,.119,bronze)
  box(a,10.99,c+1.68,2,1.56,.13,0x36303b)
  for(let j=-2;j<=2;j++)box(a+j*.39,10.99,c+1.77,.108,1.73,.15,bronze)
 }
 at()
 for(const h of [6.41,9.94,11.91]){
  box(0,h,4.84,4.115,.2,4.11,ashlar,masonry)
  box(0,h+.139,4.84,4.22,.134,4.156,frost,snow)
 }
 for(let i=0;i<4;i++){
  const a=PI*.5*i+PI*.25,b=a+PI*.5
  const foot=t=>[3.26*cos(t),12.11,4.84+3.26*sin(t)]
  const neck=t=>[1.958*cos(t),13.83,4.84+1.958*sin(t)]
  const end=[0,20.92,4.84]
  p.quad(foot(a),foot(b),neck(b),neck(a),i%2?0x40596a:0x4f6471)
  p.tri(neck(a),neck(b),end,i%2?0x475765:0x536975)
  const f=foot(a),n=neck(a)
  p.tri(f,[f[0]*.94,12.118,4.84+(f[2]-4.84)*.93],n,frost,snow)
  const v=foot(b),w=neck(b)
  const mix=(q,r,t)=>q.map((c,i)=>c*(1-t)+r[i]*t+(i===1?.054:0))
  p.quad(mix(f,n,0),mix(v,w,0),mix(v,w,.38),mix(f,n,.31),frost,snow)
  p.tri(mix(n,w,0),mix(n,w,.11),end,0xb9c8d2)
 }
 p.post(0,20.5,4.84,1.73,.044,bronze)
 p.post(0,20.91,4.84,.287,.144,0xfbb23e,lit)
 box(0,21.81,4.84,.796,.066,.066,bronze)
 // Lamps trace a short path from the road, beyond the plough line.
 for(let z of [8.24,10.16])for(let s of [-1,1]){
  box(s*1.706,.42,z,.137,1.63,.134,iron)
  box(s*1.706,1.24,z,.224,.296,.222,0xffbe5f,lit)
  box(s*1.706,1.46,z,.355,.128,.355,frost,snow)
  glow(s*1.706,1.24,z,1.77,.41)
 }
 return building(p,mat,home)
}
