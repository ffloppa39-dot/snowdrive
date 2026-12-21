// Curved roadside details in metres. Use the same frame and crossfall as
// the wheels, and preserve a buffer for the maximum reach of a broadside.
import {parapets as spans,shoulder} from './ledges.mjs'
import {sample,rng} from './pass.mjs'
import {Parts,rock,wood,snow,frost,iron,lit} from './props.js'
import {houses} from './places.mjs'
const {cos,sin,atan2,hypot,PI,abs,max,min}=Math
export function mark(d,h){
 const p=sample(d)
 return {x:p.x+p.cs*h,z:p.z+p.sn*h,y:p.y+p.bank*h,yaw:p.yaw,d,h}
}
// Parts.box is in a frame with +Z along the beam. Preserve full grade
// on a slope and overlap touching spans very slightly to hide cracks.
export function rail(parts,a,b,offset,w,h,color,material=0,overlap=.012){
 const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z
 parts.origin((a.x+b.x)*.5,(a.y+b.y)*.5+offset,(a.z+b.z)*.5,atan2(x,z))
 parts.box(0,0,0,w,h,hypot(x,y,z)+overlap,color,material,0,-atan2(y,hypot(x,z)))
}
function parapets(mat,add){
 const rand=rng(711)
 for(let i=0;i<spans.length;i++){
  const [start,end,side]=spans[i]
  const style=[0,1,2,0,2,1,2,0,1,0,1][i]
  const count=Math.round((end-start)/[4.32,4.97,3.87][style])
  const step=(end-start)/count
  for(let j=0;j<count;j+=25){
   const section=new Parts(),last=min(count,j+25)
   let prev
   for(let k=j;k<=last;k++){
    const d=start+k*step
    const h=side*shoulder(d,side),pt=mark(d,h)
    
    if(prev){
     if(style===0){
      rail(section,prev,pt,.52,.044,.032,iron)
      rail(section,prev,pt,.329,.041,.03,0x465269)
     }else if(style===1){
      rail(section,prev,pt,.62,.163,.214,0x825743,wood)
      rail(section,prev,pt,.77,.197,.106,frost,snow)
      rail(section,prev,pt,.322,.095,.101,0x604032,wood)
     }else{
      rail(section,prev,pt,.536,.098,.203,0x7b899e)
      rail(section,prev,pt,.452,.15,.048,0x59667e)
      rail(section,prev,pt,.61,.139,.047,0xadb5c3)
      rail(section,prev,pt,.663,.164,.064,frost,snow)
     }
     if(k%7!==0||style===2){
      rail(section,prev,pt,.016,.44,.36,0x7e7980,rock)
      rail(section,prev,pt,.208,.494,.091,frost,snow)
     }
    }
    if(k!==j||j===0){
     const stone=style===0,wooden=style===1,bar=wooden?.18:stone?.323:.118
     section.origin(pt.x,pt.y,pt.z,-pt.yaw)
     if(stone){
      section.box(0,.333,0,.34,.99,.34,0x999399,rock)
      section.box(0,.826,0,.372,.07,.37,0x666778,rock)
     }else{
      section.box(0,.326,0,bar,.968,bar,wooden?0x6b4431:0x566174,wooden?wood:0)
     }
     const cap=bar*(1.18+.101*rand())
     section.post(0,stone?.86:.79,0,.097+.039*rand(),cap*.64,frost,snow,8,cap*.37)
     if(k%3===0||stone){
      for(let f of [-1,1]){
       section.box(-side*.02,.704,f*(bar*.5+.011),.103,.163,.018,0x2a2b31)
       section.box(-side*.02,.711,f*(bar*.5+.025),.07,.101,.016,f*side>0?0xff8132:0xfffbdc,lit)
      }
     }
    }
    prev=pt
   }
   const middle=sample(start+.5*(j+last)*step)
   add(section.mesh(mat),middle,(last-j)*step+21,253)
  }
 }
}
function splitFence(p,start,end,h){
 let prev
 for(let i=0,n=Math.ceil((end-start)/2.74);i<=n;i++){
  const a=mark(start+i*(end-start)/n,h)
  if(prev){
   for(let level of [.57,.96])rail(p,prev,a,level,.091,.133,0x744b37,wood)
   rail(p,prev,a,1.071,.136,.092,frost,snow)
  }
  p.origin(a.x,a.y,a.z,-a.yaw)
  p.box(0,.497,0,.141,1.42,.141,0x5e4237,wood)
  p.post(0,1.17,0,.118,.13,frost,snow,7,.064)
  prev=a
 }
}
// Low, dry timber huts, stacked billets and poles around the house pads.
function farmyards(mat,add){
 const rand=rng(5005)
 for(const h of houses){
  const p=new Parts(),side=Math.sign(h.h)
  if(h.type!==2){
   splitFence(p,h.d-20,h.d-6,9.44*side)
   if(h.d>60)splitFence(p,h.d+5,h.d+21,9.46*side)
  }
  const offset=(h.type===1?7.22:h.type===0?5.49:4.68)*h.scale
  const px=h.x+cos(h.angle)*offset,pz=h.z-sin(h.angle)*offset
  p.origin(px,h.y-.1,pz,h.angle,h.scale)
  p.box(0,.12,0,1.11,.19,3.22,0x38282a,wood)
  for(let i=0;i<4;i++){
   for(let j=0;j<14-i;j++){
    p.post(-.49+rand()*.054,.29+i*.176,(j+.5*i-6.5)*.206,.183,.097,0x9c7151,wood,7)
    p.box(0,.29+i*.176,(j+.5*i-6.5)*.206,.9+.13*rand(),.185,.174,0x71513c,wood)
   }
  }
  p.box(0,1.07,0,1.11,.235,2.54,frost,snow)
  if(h.type!==2){
   const v=h.type===1?5.41:4.35
   p.origin(h.x,h.y,h.z,h.angle,h.scale)
   for(let j=0;j<3;j++){
    const x=-1.87-j*.199,t=.18-j*.119
    p.box(x,.995,v,.097,1.99,.034,0x323440,0,t)
    p.box(x,.59,v+.044,.125,.32,.087,0x95673b,wood,t)
    p.box(x-.16*t,1.752,v,.104,.38,.052,j===0?0xde3123:0xfab539,0,t)
   }
  }
  add(p.mesh(mat),h,55,122)
 }
}
function barriers(mat,land,add){
 // Above the tree line, staggered steel and timber snow nets follow
 // the rock face. All legs extend into the baked mountainside.
 for(let [d,h,n] of [[573,-34,19],[1254,40,15],[1745,-42,23],[2104,-51,12],[2690,-39,24],[3880,43,17],[5280,38,10],[6320,-32,15],[6960,45,18]]){
  const p=new Parts()
  for(let row=0;row<2;row++){
   let prev
   for(let i=0;i<n;i++){
    const base=mark(d+3.93*i+row*8.2,h+row*Math.sign(h)*9.13)
    base.y=land.read(base.x,base.z)
    const rear=mark(base.d,base.h+Math.sign(h)*2.17)
    rear.y=land.read(rear.x,rear.z)-.46
    p.origin(base.x,base.y,base.z)
    p.box(0,1.09,0,.17,4.21,.17,iron)
    rail(p,{...base,y:base.y+2.71},rear,0,.141,.16,iron)
    if(prev&&abs(base.y-prev.y)<3.2&&i%6){
     for(let k=0;k<6;k++)rail(p,prev,base,.55+.46*k,.113,.165,0x624b47,wood)
     rail(p,prev,base,2.96,.16,.103,frost,snow)
    }
    prev=base
   }
  }
  add(p.mesh(mat),sample(d+n*2),n*4+130,245)
 }
}
export function wayside(mat,land,add){
 parapets(mat,add)
 farmyards(mat,add)
 barriers(mat,land,add)
}
