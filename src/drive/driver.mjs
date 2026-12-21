import {clamp,damp,step} from './physics.mjs'
import {ease,lerp} from './pass.mjs'

// Exact critically damped response over one physics tick. No velocity
// impulses on pedal/gear changes, no extra bounce after the input stops.
function spring(omega){
 const decay=Math.exp(-omega*step)
 let previous=0,value=0,velocity=0
 return {
  tick(target){
   previous=value
   const error=value-target,rate=velocity+omega*error
   value=target+(error+rate*step)*decay
   velocity=(velocity-omega*rate*step)*decay
  },
  at:alpha=>lerp(previous,value,alpha)
 }
}

// Sample the cabin and the eyes at the same instant, even when a display
// frame falls between 120 Hz physics ticks. Yaw is continuous in tick().
const poseKeys=['x','y','z','yaw','grade','bank','ax','ay','nose','pushSide','speed','steer','slip','clock']
export function driverMotion(s){
 const previous={...s},current={...s}
 // Non-pose fields (lights, road, spray etc.) follow the live simulation.
 const view=Object.create(s),head=view.head={}
 const axes={x:spring(18),y:spring(15),z:spring(17),
  pitch:spring(15),yaw:spring(20),roll:spring(15),fov:spring(7)}
 let lastGear=1,shift=0,impact=0,load=0
 function tick(gear){
  for(const key of poseKeys){
   previous[key]=current[key]
   current[key]=s[key]
  }
  const v=s.speed,speed=Math.abs(v),t=s.clock
  // Ease the first 40 ms of each load change. Actual deceleration already
  // includes the brakes and snow drag, even when the pedal is feathered.
  const dv=v-previous.speed
  load=damp(load,clamp(dv/step,-14,10),25,step)
  if(s.rail&&Math.abs(dv)>.35)impact=clamp(dv*1.6,-12,12)
  if(gear!==lastGear&&v>4)shift=gear>lastGear?-.85*s.throttle:.45
  lastGear=gear
  const surge=clamp(.82*load+.18*s.ax+shift+impact,-13,9)
  shift*=Math.exp(-step*14)
  impact*=Math.exp(-step*9)
  const lateral=clamp(.4*s.ay+.6*v*s.turnRate-s.pushSide*1.5,-10,10)
  const breath=Math.sin(t*1.48)
  const roughness=clamp(speed/18)*(.15+.85*s.soft)+.35*s.dig
  const bump=(Math.sin(s.road.d*.68)+.38*Math.sin(s.road.d*1.51))*roughness
  // Body axes are +X back, +Y up and +Z left. Keep road texture in
  // translation so it doesn't repeatedly tip the horizon.
  axes.x.tick(surge*.00365)
  axes.y.tick(.0013*breath+.00055*Math.sin(t*.67)-.00043*Math.abs(surge)+.0035*bump)
  axes.z.tick(.0038*lateral+.00065*Math.sin(t*.83))
  axes.pitch.tick(.00265*surge+.00065*breath)
  axes.roll.tick(-.00345*lateral-.14*s.bank)
  // Look along the slide and slightly into a bend. Steering corrections
  // at the wheel shouldn't whip the driver's gaze from side to side.
  axes.yaw.tick(clamp((.46*s.slip-.082*s.turnRate)*ease(speed/5),-.31,.31))
  axes.fov.tick(3*clamp(speed*3.6/150))
 }
 function sample(alpha){
  for(const key of poseKeys)view[key]=lerp(previous[key],current[key],alpha)
  for(const key in axes)head[key]=axes[key].at(alpha)
  return view
 }
 return {tick,sample}
}
