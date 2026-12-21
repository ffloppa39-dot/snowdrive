// All contact sounds are generated locally. A small, fixed audio graph
// reuses noise beds for tyres, spray and the wiper motor.
import {clamp,spinStrength} from './physics.mjs'
import {rng} from './pass.mjs'
import {starterBuffer} from './starter.js'
const rate=24000
function texture(ctx,kind,duration,seed){
 const frames=Math.ceil(duration*rate),buffer=ctx.createBuffer(1,frames,rate)
 const data=buffer.getChannelData(0),random=rng(seed)
 let lo=0,hi=0,mid=0,slow=0,peak=0,energy=0
 for(let i=0;i<frames;i++){
  const x=random()*2-1
  lo+=.054*(x-lo);mid+=.29*(x-mid);hi+=.76*(x-hi)
  slow+=.002*(x-slow)
  let value
  if(kind===0)value=(lo-slow)*1.9+(mid-lo)*.46
  else if(kind===1)value=(hi-mid)*.55+(mid-lo)*.42
  else value=(mid-lo)*.21+(hi-mid)*.062
  data[i]=value
 }
 if(kind>1){
  // Small packs of crystals compress together. The short bright
  // fracture precedes a damped, rough lower crunch by a few ms.
  const loose=kind===3
  for(let j=0;j<(loose?61:109)*duration;j++){
   const start=Math.floor(random()*frames),size=loose?.89+random():.45+random()*.74
   const amp=(.23+.77*random()**2)*(loose?.99:.76)
   const n=Math.floor((55+288*random())*size)
   let body=0,grit=0
   for(let k=0;k<n;k++){
    const x=random()*2-1,t=k/n
    body+=(x-body)*(.23/size)
    grit+=.68*(x-grit)
    const env=(1-t)*(1-t)*Math.min(1,k*.41)
    data[(start+k)%frames]+=amp*env*(body*1.34+(grit-body)*(.72-.63*t))
   }
  }
 }
 for(let i=0;i<frames;i++){
  const x=data[i]*Math.min(1,i/47,(frames-i-1)/47)
  peak=Math.max(peak,Math.abs(x));energy+=x*x;data[i]=x
 }
 const scale=Math.min(.90/peak,.157/Math.sqrt(energy/frames))
 for(let i=0;i<frames;i++)data[i]*=scale
 return buffer
}
export function audio(){
 const sources=[]
 let effects,transient,sequence
 let ctx,master,cabin,motor,voices,roll,spray,left,right,suspendTimer,on=false
 let engine=0,snow=0,attack=0,powder=0,sweep,servo,swish=0
 function gain(dest,value=0){
  const g=ctx.createGain()
  g.gain.value=value;g.connect(dest);return g
 }
 function layer(kind,duration,seed,pan){
  const panner=ctx.createStereoPanner();panner.pan.value=pan;panner.connect(cabin)
  const output=gain(panner),src=ctx.createBufferSource()
  src.buffer=texture(ctx,kind,duration,seed);src.loop=true;src.connect(output);sources.push(src)
  return {rate:src.playbackRate,gain:output.gain}
 }
 function init(){
  ctx=new AudioContext({latencyHint:'interactive'})
  master=gain(ctx.destination)
  cabin=ctx.createBiquadFilter();cabin.type='lowpass';cabin.Q.value=-.65;cabin.frequency.value=10000;cabin.connect(master)
  motor=gain(cabin)
  effects={starting:starterBuffer(ctx,true),stopping:starterBuffer(ctx,false)}
  voices=[.5,1,1.995,3,6,6.025,12].map((r,i)=>{
   const o=ctx.createOscillator(),g=gain(motor,[.112,.287,.139,.236,.144,.091,.023][i])
   o.type=i===0?'triangle':'sine';o.frequency.value=15*r
   o.connect(g);sources.push(o);return {o,r}
  })
  roll=layer(0,3.51,715,0)
  spray=layer(1,3.83,937,.12)
  left=layer(2,4.39,118,-.58)
  right=layer(3,3.67,331,.58)
  const band=ctx.createBiquadFilter(),drive=gain(cabin)
  band.type='bandpass';band.Q.value=.62;band.frequency.value=610
  const src=ctx.createBufferSource(),noise=gain(band)
  src.buffer=texture(ctx,0,2.39,896);src.loop=true
  src.connect(noise);band.connect(cabin);sources.push(src)
  sweep={gain:noise.gain,filter:band.frequency}
  const hum=ctx.createOscillator()
  hum.type='triangle';hum.frequency.value=123
  hum.connect(drive);sources.push(hum);servo={gain:drive.gain,tone:hum.frequency}
 }
 function prepare(){
  if(ctx||typeof AudioContext==='undefined')return
  // Build the fixed sources before driving. Only a user gesture may
  // resume the audio output. Keeping this silent avoids a cold key press.
  try{init();if(ctx.state==='running')ctx.suspend()}
  catch(error){ctx?.close?.();ctx=null;sources.length=0;console.warn('Audio setup',error)}
 }
 function active(value){
  clearTimeout(suspendTimer)
  if(value&&!ctx)init()
  if(!ctx)return
  on=value
  if(on){
   if(ctx.state!=='running')ctx.resume()
   for(const node of sources)node.start()
   sources.length=0
  }
  master.gain.setTargetAtTime(on?.56:0,ctx.currentTime,on?.04:.027)
  if(!on){
   transient?.stop(ctx.currentTime)
   transient=sequence=null
  }
  if(!on)suspendTimer=setTimeout(()=>{if(!on&&ctx.state==='running')ctx.suspend()},210)
 }
 function update(ignition,s,inside=false,glass){
  if(!ctx||!on)return
  const now=ctx.currentTime,{phase,elapsed,rpm,level}=ignition
  // Start once per press. Resume at the corresponding sample after pause.
  if(sequence!==phase){
   transient?.stop(now)
   transient=null
   sequence=phase
   if(effects[phase]){
    transient=ctx.createBufferSource()
    transient.buffer=effects[phase];transient.connect(cabin)
    transient.start(now+Math.max(0,-elapsed),Math.max(0,elapsed))
   }
  }
  const v=Math.abs(s.speed),moving=clamp(v*.77)
  const force=clamp(v/26),slip=clamp(Math.abs(s.slip)*1.69+Number(s.hand)*.62+.17*Number(s.brake))
  const dig=s.dig||0,coarse=clamp(s.soft+.76*s.hit),spin=spinStrength(s)
  const turn=clamp(s.road.h*.18,-.53,.53)*coarse
  const lugs=.88+.12*Math.sin(s.frontSpin*1.21)+.072*Math.sin(s.frontSpin*5.1+.71)
  const dust=clamp(.45+.30*Math.sin(s.road.d*.68)+.16*Math.sin(s.road.d*2.49+.01*s.road.d))
  engine=level*(.108+s.throttle*.159+.025*force)
  snow=moving*(.105+.215*force+.156*coarse+.04*slip)*lugs
  attack=moving*(.117+.142*Math.sqrt(force)+.123*dust+.365*coarse+.16*s.hit)+.28*dig+.16*spin
  powder=moving*(.015+.075*force+.233*slip+.13*coarse)+.13*s.hit+.16*dig+.22*spin
  const pitch=.55+.57*force+.25*slip+.095*dust+.31*spin
  for(const {o,r} of voices)o.frequency.setTargetAtTime(r*rpm/60,now,ignition.busy?.019:.047)
  motor.gain.setTargetAtTime(engine,now,ignition.running?.067:.016)
  roll.gain.setTargetAtTime(snow,now,.033)
  roll.rate.setTargetAtTime(.52+.77*force,now,.082)
  spray.gain.setTargetAtTime(powder,now,.049)
  spray.rate.setTargetAtTime(.52+.41*force+.16*slip+.33*spin,now,.067)
  left.gain.setTargetAtTime(attack*(1-turn),now,.036)
  right.gain.setTargetAtTime(attack*(.92+turn),now,.036)
  left.rate.setTargetAtTime(pitch,now,.054)
  right.rate.setTargetAtTime(pitch*.93+.06*s.rumble,now,.061)
  // Rubber on wet glass, a small switch click and the loaded motor.
  // The motor follows actual angular velocity, including parking travel.
  if(glass&&(glass.running||glass.pressed||glass.spatter||swish)){
   const rate=clamp(Math.abs(glass.velocity)*.42),level=inside?1:.195
   const water=clamp(glass.flow*4+glass.active*.002)
   swish=level*((.117+.071*water)*rate+.073*glass.pressed+.31*glass.spatter)
   sweep.gain.setTargetAtTime(swish,now,.023)
   sweep.filter.setTargetAtTime(407+rate*345+glass.pressed*770+glass.spatter*870,now,.023)
   servo.gain.setTargetAtTime(.017*level*rate,now,.036)
   servo.tone.setTargetAtTime(102+rate*41+glass.velocity*4,now,.032)
  }
  cabin.frequency.setTargetAtTime(inside?2280:10300,now,.081)
 }
 return {prepare,active,update,read:()=>({state:ctx?.state||'idle',on,engine,snow,attack,powder,swish,sequence})}
}
