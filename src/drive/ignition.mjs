import {step,clamp,damp} from './physics.mjs'

const ranges=[0,52,87,120,151,190,230]
export function gearAt(km){
 let gear=1
 while(km>ranges[gear]&&gear<6)gear++
 return gear
}

// Times in simulation seconds. The starter, first firing strokes, rev
// flare and needle share this clock. A pause freezes the entire sequence.
export const reachTime=.18,fire=.52,peak=.78,startTime=1.48,stopTime=.57
function ease(x){
 const t=clamp(x)
 return t*t*(3-2*t)
}
export function ignition(){
 let phase='running',elapsed=0,rpm=900,cut=0,level=1
 function press(){
  if(phase==='running'){
   phase='stopping'
   cut=rpm
  }else if(phase==='off')phase='starting'
  else return false
  elapsed=-reachTime
  return true
 }
 function tick(s){
  if(phase==='off')return
  if(phase==='running'){
   const km=Math.abs(s.speed)*3.6
   const driven=(km+3.6*s.wheelSlip)/ranges[gearAt(km)]*7050
   const load=s.throttle*(240+1050*s.loose+2010*(s.dig||0))
   rpm=damp(rpm,Math.min(900+driven+load,8750),13,step)
   return
  }
  elapsed+=step
  if(elapsed<0)return
  if(phase==='stopping'){
   const t=clamp(elapsed/stopTime)
   rpm=cut*(1-t)**1.55
   level=(1-ease(t*1.32))*(.88+.12*Math.cos(37*elapsed))
   if(t===1)phase='off'
  }else{
   const flare=ease((elapsed-fire)/(peak-fire))
   const settle=ease((elapsed-peak)/(startTime-peak))
   const crank=ease((elapsed-.055)/.104)*(241+28*Math.sin(elapsed*103))
   rpm=(1-flare)*crank+flare*2170-settle*1270
   level=ease((elapsed-fire)/.08)*(2.38-1.38*settle)
   if(elapsed>=startTime)phase='running'
  }
 }
 return {
  press,tick,
  reset(){if(phase==='running')rpm=900},
  get running(){return phase==='running'},
  get busy(){return phase==='starting'||phase==='stopping'},
  get phase(){return phase},
  get elapsed(){return elapsed},
  get rpm(){return rpm},
  get level(){return level},
  get reach(){return this.busy?ease(1+elapsed/reachTime)*(1-ease((elapsed-.103)/.239)):0},
  get travel(){return ease(elapsed/.033)*(1-ease((elapsed-.073)/.065))},
  read(){return {phase,elapsed,rpm,level,reach:this.reach,travel:this.travel}}
 }
}
