// Metres on the sloping windscreen. u runs toward the passenger, v from
// the cowl to the roof. The rubber and the clearing simulation share
// these pivot positions, offsets, end stops and spindle angles.
import {clamp,damp,step} from './physics.mjs'
import {slab} from './slab.mjs'
import {rng,ease} from './pass.mjs'
const {abs,min,max,cos,sin,sqrt,PI}=Math
export const blades=[
 {x:-.626,y:.105,lo:.006,hi:.697,offset:.037,start:-.075,end:1.465},
 {x:.066,y:.049,lo:.046,hi:.636,offset:.031,start:.144,end:1.986}
]
export function armAt(b,f,out={}){
 const a=b.start+f*(b.end-b.start)
 out.c=cos(a);out.s=sin(a)
 return out
}
export const beads=640,strands=320
const up=.65,down=.68,lap=up+down,dwell=.23
function particle(){
 return {life:0,age:0,kind:0,u:0,v:0,sx:0,sy:0,r:0,width:0,height:0,wet:0,flake:0,
  seed:0,spin:0,angle:0,flight:0,fromX:0,fromY:0,fromZ:0,grip:0,flow:0,lastU:0,lastV:0,since:0,arm:-1,push:0,along:0}
}
export function wetGlass(){
 const pool=Array.from({length:beads+strands},particle)
 const old=blades.map(b=>armAt(b,0)),arms=blades.map(b=>armAt(b,0))
 let random,cursor,tail,reserve,cycle,switchTime,weather,flux
 let fromX,fromY,fromZ
 const layer=slab(blades)
 const state={pool,arms,layer,reset,toggle,tick,read,catchSnow:false}
 function reset(){
  layer.reset()
  random=rng(184219);cursor=0;tail=beads;reserve=0;cycle=0;switchTime=1
  weather=rng(74409);flux=.75
  Object.assign(state,{on:false,running:false,stroke:0,velocity:0,pressed:0,active:0,
   falls:0,touched:0,cleared:0,passes:0,flow:0,spatter:0})
  for(let p of pool)p.life=0
  for(let j=0;j<2;j++)armAt(blades[j],0,arms[j])
 }
 function toggle(){
  state.on=!state.on;switchTime=0
  if(state.on&&!state.running){state.running=true;cycle=0}
  if(!state.on&&cycle>=lap){state.running=false;cycle=0}
  return state.on
 }
 function wipers(dt){
  const before=state.stroke
  cycle+=dt
  if(cycle>=lap&&cycle-dt<lap)state.passes++
  if(cycle>=lap&&!state.on){cycle=0;state.running=false}
  if(cycle>=lap+dwell)cycle-=lap+dwell
  const t=cycle<up?cycle/up:max(0,(lap-cycle)/down)
  state.stroke=.5-.5*cos(PI*t)
  state.velocity=(state.stroke-before)/dt
  for(let j=0;j<2;j++){
   old[j].s=arms[j].s;old[j].c=arms[j].c
   armAt(blades[j],state.stroke,arms[j])
  }
 }
 function pellet(u,v,r,snow,delay,dx,dy,crystal=false){
  if(abs(u)>.778||v>.935||v<.038)return
  const p=pool[cursor];cursor=(cursor+1)%beads
  p.u=u;p.v=v;p.sx=dx;p.sy=dy;p.r=r
  p.crystal=crystal
  const roll=crystal?weather:random
  p.seed=roll()*128;p.spin=(roll()-.5)*2.7
  p.flight=delay;p.fromX=fromX;p.fromY=fromY;p.fromZ=fromZ
  p.age=-delay;p.kind=snow?1:0;p.arm=-1;p.since=0
  p.life=crystal?1.98+roll()*2.87:snow?1.5+2.9*roll()+r*37:4.9+8*roll()
  p.grip=crystal?p.life*.55:snow?.28+roll()**1.5*2.2:.39+roll()**2*5.2
  p.flow=roll()
  p.width=p.height=p.wet=p.flake=0
 }
 // The swept volume of the moving screen sets the capture rate. A flake
 // stays pinned until its branches thaw, then joins the usual water film.
 // No new ambient deposits on a stationary or reversing car.
 function snowfall(s,dt){
  flux+=dt*min(15,1.1+max(0,s.speed)*1.39)
  while(flux>=1){
   flux--
   const v=.158+.587*weather(),u=(weather()-.53)*(1.20-.29*v)
   fromX=-1.23;fromY=1.27+.24*weather();fromZ=-u+weather()*.11-.055
   const radius=.0031+.0073*weather()**1.57
   pellet(u,v,radius,true,min(.33,1/(2.6+s.speed*.8)),(weather()-.5)*.028,-.024,true)
   state.active++
  }
 }
 function meltBead(u,v,ratio){
  if(abs(u)>.731||v>.894)return
  pellet(u,v,.0033+.0106*ratio,false,0,(ratio-.5)*.013,-.058-.14*ratio)
  const p=pool[(cursor+beads-1)%beads]
  p.life=3.9+3.6*ratio;p.grip=.18+1.39*(1-ratio);p.flow=.52+.48*ratio
 }
 function impact(s,dt){
  // Only newly cut material can stick. A glancing contact sprays the
  // near edge, a full bow wave reaches across the entire screen.
  const flux=s.removed/dt,speed=abs(s.speed)
  if(flux<.42||speed<.64)return
  const dx=s.scatterX-s.x,dz=s.scatterZ-s.z,c=cos(s.yaw),a=sin(s.yaw)
  const side=dx*c+dz*a,forward=dx*a-dz*c
  const depth=s.scatterY-s.y-forward*s.grade-side*s.bank
  const face=ease((forward+.77)/3.24),throwUp=ease((depth-.015)/.39)
  const kick=clamp(.26+speed*.025+.48*throwUp+.26*clamp(flux/13))
  const flank=ease((speed-4)/10)*ease((forward+2.46)/2.31)*ease(abs(side)/1.5)
  const catchment=(face+(1-face)*(.085+.49*flank))*(.14+.86*throwUp)*ease((speed-2.25)/3.02)*ease((flux-.42)/1.67)
  reserve+=min(s.removed*4.4,.365)*catchment*(s.speed<0?.05:1)
  while(reserve>=1){
   reserve--
   fromX=-max(1.12,forward);fromY=max(.37,depth);fromZ=-side
   const centre=clamp(side*.35,-.54,.54)
   const u=clamp(centre+(random()-.5)*(.69+kick*.65),-.729,.729)
   const v=.09+(.32+kick*.52)*random()**1.11
   const delay=.065+1/(5+speed*.76)+.078*random()
   const r=(.024+.071*random()**1.32)*(.47+.60*kick)
   const drift=(random()-.5)*.37-side*.155,loft=.12+random()*.48
   pellet(u,v,r,true,delay,drift,loft)
   for(let i=0,n=4+random()*6;i<n;i++){
    const a=random()*PI*2,q=(.32+random()**1.7*3.16)*r
    const wet=random()<.32
    pellet(u+cos(a)*q,v+sin(a)*q*1.23,wet?.0021+random()**1.6*.0102:
     .003+r*(.061+.41*random()**2),!wet,delay+random()*.095-.041,
     drift+cos(a)*q*1.87,loft+sin(a)*q*2.2)
   }
   // Fine liquid thrown farther than the heavy centre of the splash.
   for(let i=0;i<3;i++)pellet(u+(random()-.5)*.56,v+(random()-.5)*.51,
    .0021+random()**2*.007,false,delay+random()*.11,drift*.56,loft*.52)
  }
 }
 function strand(p,u,v){
  const x=p.u-u,y=p.v-v,len=sqrt(x*x+y*y)
  if(len<.0019)return
  const t=pool[tail];if(++tail===pool.length)tail=beads
  t.kind=2;t.arm=-1;t.age=0;t.life=.56+random()*1.65
  t.u=(p.u+u)*.5;t.v=(p.v+v)*.5;t.r=clamp(p.width*.31,.00156,.0056)
  t.angle=Math.atan2(-x,y);t.seed=p.seed
  t.width=t.r;t.height=len*.89+t.r;t.flake=0;t.wet=.32
 }
 function brush(p,dir,dt){
  // Signed distance on both sides of a 120 Hz step, so a quick sweep
  // cannot skip tiny droplets between successive frames.
  if(p.arm<0){
   for(let j=0;j<2;j++){
    const b=blades[j],a=arms[j],prev=old[j],x=p.u-b.x,y=p.v-b.y
    const along=x*a.c+y*a.s
    if(along<b.lo-.007||along>b.hi+.008)continue
    const reach=.005+min(.021,p.width*.55)
    if(dir*(y*a.c-x*a.s-b.offset)>reach||dir*(y*prev.c-x*prev.s-b.offset)<-reach)continue
    state.touched++
    if(p.kind===2||p.width<.007||p.flow<.28){
     p.life=0;state.cleared++
     return
    }
    p.arm=j;p.along=along;p.push=dir;p.r=min(p.r*.72,.038)
    p.grip=p.age+.14;p.life=min(p.life,p.age+1.75);p.sx=p.sy=0
    break
   }
  }
  if(p.arm<0)return
  const b=blades[p.arm],a=arms[p.arm]
  if(dir!==p.push||p.along>b.hi+.009){
   p.arm=-1;p.since=0;p.sx=-a.s*dir*.1;p.sy=-.041
   p.life=min(p.life,p.age+.27+1.52*p.flow)
   state.cleared++
   return
  }
  p.along+=dt*(.052+.29*p.flow)*abs(state.velocity)
  const offset=b.offset+dir*(.008+p.width*.42)
  p.u=b.x+a.c*p.along-a.s*offset
  p.v=b.y+a.s*p.along+a.c*offset
  p.angle=Math.atan2(a.s,a.c)
  p.height=min(.015,p.height*.7);p.width*=1.26
 }
 function tick(s,dt=step){
  if(switchTime<.3){
   switchTime+=dt;state.pressed=ease(switchTime/.066)*(1-ease((switchTime-.115)/.164))
  }
  if(state.running)wipers(dt)
  else state.velocity=0
  layer.tick(s,dt,arms,Math.sign(state.velocity),meltBead)
  if(s.removed)impact(s,dt)
  if(state.catchSnow&&s.speed>.24)snowfall(s,dt)
  if(!state.active&&!s.removed&&!layer.active)return
  const speed=clamp(s.speed/36,0,1.3)
  const dir=Math.sign(state.velocity)
  let count=0,totalFlow=0,pop=0
  for(const p of pool){
   if(!p.life)continue
   p.age+=dt
   if(p.age<0){count++;continue}
   if(p.age>p.life||p.v<.018||p.v>.97||abs(p.u)>.804){p.life=0;continue}
   if(p.kind===2){
    p.wet=.32*ease(1-p.age/p.life)
   }else{
    if(p.age<dt){state.falls++;if(!p.crystal)pop+=p.r}
    const snow=p.kind===1
    const fade=ease((p.life-p.age)/min(p.life*.33,1.71))
    const thaw=snow?ease((p.age/p.life-.21)/.71):1
    const splat=.48+.52*ease(p.age/.072)+.1*sin(min(PI,p.age*19))
    const r=p.r*(snow?1-.824*thaw:1)*splat
    p.flake=(1-thaw)*fade;p.wet=(snow?.24+.65*thaw:1)*fade
    const started=ease((p.age-p.grip+.18)/.48)
    const jump=clamp(s.hit*.56+abs(s.ay)*.033)
    const free=clamp(started+jump*.38)
    // Pinning, gravity, side load and air moving towards the roof.
    const drop=(snow?.042+min(.16,r*2.2):.026+.164*ease((r-.003)/.01))
    const flow=drop*(.38+p.flow)*free
    const downward=clamp(1+2.2*s.grade-.058*s.ax-1.07*speed*speed,-.73,1.66)
    const vx=flow*(.12*sin(p.seed+p.v*23)-.061*s.ay-.64*s.slip*speed-2*s.bank)
    const vy=-flow*downward
    const pace=p.age<.21?17:6.8
    p.sx=damp(p.sx,vx,pace,dt);p.sy=damp(p.sy,vy,pace,dt)
    const stretch=clamp(abs(p.sy)*3.4)
    p.width=r*(snow?1.12+.19*sin(p.seed):1-stretch*.16)
    p.height=r*(snow?.94+.23*cos(p.seed):1.2+.62*stretch)
    p.angle=p.crystal?p.spin*.67:snow?p.spin*.67+sin(p.age*3+p.seed)*.14:p.spin*.16+p.sx*.74
    if(p.arm<0){
     if(!p.since){p.lastU=p.u;p.lastV=p.v}
     p.u+=dt*p.sx;p.v+=dt*p.sy
     if(p.age>.17&&r>.0061&&abs(p.sy)>.043&&p.flow>.67){
      p.since+=dt
      if(p.since>=.157){strand(p,p.lastU,p.lastV);p.since=0}
     }else p.since=0
    }
    totalFlow+=abs(p.sy)*r
   }
   if(dir||p.arm>=0)brush(p,dir,dt)
   if(p.life)count++
  }
  state.active=count;state.flow=totalFlow
  state.spatter=damp(state.spatter,clamp(pop*11),pop?62:11,dt)
  if(!count)state.spatter=0
 }
 function read(){
  let snow=0,drops=0,streaks=0,pending=0,pushed=0,white=0,driver=0
  for(const p of pool)if(p.life){
   if(p.age<0){pending++;continue}
   if(p.kind===2)streaks++
   else if(p.flake>.15){snow++;white+=p.width*p.height*PI*p.flake}
   else drops++
   if(p.arm>=0)pushed++
   if(p.kind!==2&&p.u<-.19&&p.u>-.595&&p.v>.16&&p.v<.78)driver++
  }
  const {on,running,stroke,velocity,pressed,active,falls,touched,cleared,passes,flow,spatter}=state
  return {on,running,stroke,velocity,pressed,active,falls,touched,cleared,passes,flow,spatter,
   layer:layer.read(),snow,drops,streaks,pending,pushed,white,driver}
 }
 reset()
 return state
}
