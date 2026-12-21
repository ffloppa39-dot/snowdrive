// A material layer in metres on the inclined windscreen, independent
// of both camera and frame rate. All rendering (including the outside
// displacement mesh) samples the same thickness and meltwater fields.
import {clamp,damp} from './physics.mjs'
import {ease,rng} from './pass.mjs'
const {min,max,abs,floor,sign,sin,cos,sqrt}=Math
export const W=100,H=60,cell=.016
const size=W*H
const n=128,mask=n-1,empty={flow:0,energy:0,bias:0,wind:0}
const uAt=i=>(i+.5)*cell-.8
const vAt=j=>(j+.5)*cell
function surfaceGrain(seed,w,h){
 const r=rng(seed),a=Float32Array.from({length:(w+1)*(h+1)},r)
 return (i,j)=>{
  const x=w*i/W,y=h*j/H
  const k=floor(x)+(w+1)*floor(y),s=ease(x%1),t=ease(y%1)
  return (a[k]*(1-s)+a[k+1]*s)*(1-t)+(a[k+w+1]*(1-s)+a[k+w+2]*s)*t
 }
}
export function slab(blades){
 // Conservative down-slope transport. Advection is split from wiper
 // contact so a blade can't tunnel through a thick patch between steps.
 let depth=new Float32Array(size),next=new Float32Array(size)
 const wet=new Float32Array(size),grip=new Float32Array(size)
 const crystals=new Float32Array(size),release=new Float32Array(size)
 const cohesion=new Float32Array(size)
 const fine=surfaceGrain(1322,28,17),lobe=surfaceGrain(5,8,5),broad=surfaceGrain(234,4,3)
 const rib=surfaceGrain(78,12,3)
 for(let j=0,k=0;j<H;j++)for(let i=0;i<W;i++,k++){
  const a=lobe(i,j),b=fine(i,j),c=broad(i,j),d=rib(i,j)
  crystals[k]=.46*a+.33*b+.21*c
  release[k]=.48*d+.38*c+.14*b
  cohesion[k]=.43*c+.26*a+.24*d+.07*b
 }
 const history=Array.from({length:n},()=>({flow:0,energy:0,bias:0,wind:0}))
 const armHistory=blades.map(()=>({c:0,s:0}))
 const api={tick,reset,read,wet,crystals,release,history,feed,depth,
  active:false,version:0,head:0,down:0,pile:0,coat:0,bodyClock:0}
 let tickN=0,lag=0,wiped=0,shed=0,fresh=0
 let mass=0,bias=0,energy=0,wind=0,loaded=false,seed=rng(81062)
 function reset(){
  tickN=lag=wiped=shed=fresh=0
  mass=bias=energy=wind=0;loaded=false;seed=rng(81062)
  for(const a of [depth,next,wet,grip])a.fill(0)
  for(const a of history)a.flow=a.energy=a.bias=a.wind=0
  api.active=false;api.version++
  api.head=api.down=api.pile=api.coat=api.bodyClock=0
  for(let j=0;j<2;j++){
   armHistory[j].c=cos(blades[j].start);armHistory[j].s=sin(blades[j].start)
  }
 }
 // Delay by distance along the car. A broad surge reaches the roof
 // later than it reaches the cowl, and at a lower speed on a slow hit.
 function feed(delay){return delay<=96&&lag?history[(api.head-delay)&mask]:empty}
 function load(s,dt){
  const hit=s.frontCut||0
  if(hit>0&&s.speed>.7){
   const high=s.cutEnergy/hit
   const speed=ease((s.speed-1.45)/5.6)
   const deep=ease((s.cutHigh-.37)/1.23)
   const power=clamp(high*.96+speed*.55*deep+.32*ease((s.speed-8)/14)*deep)
   const scoop=hit*ease((s.cutHigh-.38)/.57)*ease((s.speed-.7)/2.63)
   mass+=scoop;bias+=scoop*s.cutSide;energy+=scoop*power
   wind+=scoop*speed
  }
  if(++tickN%2)return false
  api.head=(api.head+1)&mask
  const here=history[api.head],prior=history[(api.head-1)&mask],f=1-Math.exp(-2*dt*16)
  const density=clamp(mass/(2*dt*12),0,1.32)
  here.flow=prior.flow+f*(density-prior.flow)
  here.energy=prior.energy+f*((mass?energy/mass:0)-prior.energy)
  here.wind=prior.wind+f*((mass?wind/mass:0)-prior.wind)
  here.bias=prior.bias+f*((mass?bias/mass:prior.bias)-prior.bias)
  if(here.flow<.0005)here.flow=0
  if(density>.005){
   lag=1.65
   const pick=clamp(density*here.energy*1.4)
   // Loose load on horizontal panels lasts longer than on hot glass.
   api.coat=max(api.coat,pick)
   if(pick>.17)api.bodyClock=0
  }
  mass=bias=energy=wind=0
  return true
 }
 // Integrate across the whole arc between the previous and current
 // rubber positions. Move some of the swept slush to the leading lip.
 function sweep(arms,dir){
  for(let b=0;b<blades.length;b++){
   const pivot=blades[b],p=armHistory[b],a=arms[b]
   if(dir&&loaded){
    const near=pivot.lo-.008,far=pivot.hi+.012
    for(let j=0,k=0;j<H;j++){
     const y=vAt(j)-pivot.y
     for(let i=0;i<W;i++,k++){
      if(depth[k]+wet[k]<.00002)continue
      const x=uAt(i)-pivot.x,r=x*a.c+y*a.s
      if(r<near||r>far)continue
      const after=y*a.c-x*a.s-pivot.offset
      if(dir*after>.013||dir*(y*p.c-x*p.s-pivot.offset)<-.013)continue
      const cut=depth[k]
      wet[k]=min(.078,wet[k]*.15+cut*.33);depth[k]=0
      if(cut<.001){wiped+=cut;continue}
      let carried=0
      const offset=pivot.offset+dir*.038
      const ix=floor((.8+pivot.x+r*a.c-offset*a.s)/cell),iy=floor((pivot.y+r*a.s+offset*a.c)/cell)
      if(ix>=0&&ix<W&&iy>=0&&iy<H){
       const dest=iy*W+ix
       carried=clamp(.092-depth[dest],0,cut*.48)
       depth[dest]+=carried
       grip[dest]=0
      }
      wiped+=cut-carried
     }
    }
   }
   p.s=a.s;p.c=a.c
  }
 }
 function tick(s,dt,arms,dir,meltBead){
  if(!load(s,dt))return
  dt*=2
  const reverse=ease(-s.speed/2.5)
  const speed=clamp(s.speed/34)
  const viscous=clamp(1+2.2*s.grade-.038*s.ax-.83*speed*speed+.72*reverse,.27,2.25)
  const shear=clamp(-.037*s.ay-s.bank*1.95-s.slip*speed,-.82,.82)
  if(lag>0||api.coat>0){
   lag=max(0,lag-dt)
   api.bodyClock+=dt*(1+.83*reverse+1.3*speed*speed)
   api.coat=max(0,api.coat-dt*(.039+.109*reverse+.18*speed*speed+.078*ease(api.bodyClock/5)))
  }
  api.down=damp(api.down,viscous,5,dt)
  let massLeft=0,waterLeft=0,base=0
  // Short circuit all field work once the last liquid has evaporated.
  if(loaded||lag){
   next.fill(0)
   for(let j=0,k=0;j<H;j++){
    const top=(j+.5)/H
    const row=feed(12+floor(top*11))
    const delay=floor((.31+.23*top)*60/(1+.77*row.wind))
    const source=lag?feed(delay):empty
    const amount=source.flow*dt,force=source.energy,centre=source.bias*.47
    const reach=.085+1.34*force
    for(let i=0;i<W;i++,k++){
     const u=uAt(i),grain=crystals[k],hold=cohesion[k]
     let m=depth[k],drop=wet[k]
     if(amount>.00001){
      const x=(u-centre)/(.32+force*1.13)
      const breadth=ease((1.26-abs(x)+.45*(grain-.5))/.42)
      const lift=ease((reach-top+.42*(hold-.51)+.15*(grain-.5)-.14*x*x)/.28)
      const added=amount*breadth*lift*(.035+.45*force*force)*(.28+grain*1.54)
      if(added>.000003){
       const add=min(max(0,.024+.094*grain+.032*hold-m),added)
       m+=add;fresh+=add
       grip[k]=max(grip[k],(.21+1.86*hold)*ease(added/.0019))
       drop=max(drop,.25+.45*grain)
      }
     }
     if(m>.00005){
      grip[k]=max(0,grip[k]-dt*(1+2.7*reverse+.15*abs(s.ax)))
      const free=1-ease(grip[k]/.53)
      const melt=dt*(.0026+.0045*(1-hold)+.0055*free+.008*speed)
      m=max(0,m-melt)
      drop=max(drop,(.33+.62*grain)*ease(m/.0027))
      // Cohesive patches break free together. Gravity moves thicker
      // lobes faster, with an acceleration-dependent sideways drift.
      const v=(.009+.41*free*ease(m/.042))*(1.39-1.1*release[k])*api.down
      const fall=min(.77,v*dt/cell)
      const sideways=min(.17,abs(shear)*fall*.54)
      next[k]+=m*(1-fall-sideways)
      if(j>0)next[k-W]+=m*fall
      else {shed+=m*fall;base+=m*fall}
      if(sideways){
       const ne=i+sign(shear)
       if(ne>=0&&ne<W)next[k+sign(shear)]+=m*sideways
      }
      massLeft+=m
     }
     // Water remains where snow has slid, with small variations in
     // retention. Individual beads and moving rivulets are simulated
     // separately on top of this broad translucent film.
     if(drop>0)drop=max(0,drop-dt*(.082+.087*(1-grain)+.089*speed))
     wet[k]=drop;waterLeft+=drop
    }
   }
   // As the trailing edge detaches, leave a few heavy meltwater
   // beads precisely on the newly exposed, previously covered glass.
   if(meltBead&&massLeft>0&&!dir){
    for(let k=W*4;k<size-W*3;k++){
     if(depth[k]>.008&&next[k]<=.008&&wet[k]>.23&&seed()<.044)
      meltBead(uAt(k%W),vAt(floor(k/W)),seed())
    }
   }
   const old=depth;depth=next;next=old;api.depth=depth
  }
  // A compacted chunk cannot stand upright. Spill excess down
  // the pane before the next step, without creating a spike.
  if(massLeft>0){
   for(let k=size-1;k>=0;k--){
    const spill=depth[k]-.161
    if(spill>0){
     depth[k]=.161
     if(k>=W)depth[k-W]+=spill
     else {shed+=spill;base+=spill;massLeft-=spill}
    }
   }
  }
  api.pile=min(.103,api.pile*Math.exp(-dt*(.62+reverse))+base*.00063)
  loaded=massLeft+waterLeft>.0001
  sweep(arms,dir)
  api.active=!!(loaded||lag||api.coat>.001||api.pile>.0005)
  if(api.active)api.version++
 }
 function read(){
  let covered=0,driver=0,view=0,moist=0,high=0,moment=0,volume=0,snow=0,water=0
  // Report the post-transport and post-wipe field, including edges.
  for(let k=0;k<size;k++){snow+=depth[k];water+=wet[k]}
  for(let j=5,k=5*W;j<H-3;j++)for(let i=0;i<W;i++,k++){
   const u=uAt(i),v=vAt(j)
   if(abs(u)>.72-.14*v)continue
   view++;moment+=v*depth[k];volume+=depth[k]
   if(wet[k]>.09)moist++
   high=max(high,depth[k])
   if(depth[k]>.009){covered++;if(u>-.59&&u<-.19&&v>.16&&v<.768)driver++}
  }
  return {active:api.active,covered:covered/view,driver:driver/(25*38),film:moist/view,
   centroid:volume?moment/volume:0,peak:high,litres:snow*cell*cell*1000,wetness:water/size,
   wiped:wiped*cell*cell*1000,drained:shed*cell*cell*1000,received:fresh*cell*cell*1000,coat:api.coat,pile:api.pile}
 }
 reset()
 return api
}
