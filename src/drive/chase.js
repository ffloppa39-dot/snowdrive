import {clamp} from './physics.mjs'
import {exposure} from './ledges.mjs'
import {project,ease} from './pass.mjs'
import {heightAt,extent} from './snowfield.mjs'
const foot={},bank={}
const presets=[[7.12,1.43,33,.098],[9,3.92,48,.262],[5.38,1.31,51,.081]]
// Keep the lens clear of the snow when inspecting the parked car or
// following a large slide. Pitch follows the actual height under the lens.
export function chase(camera,s,mode,portrait,angle,tilt,zoom,km,terrain,night=false){
 const [distance,height,lens,pitch]=presets[mode]
 const running=mode===0?ease(km/63):0
 const portraitShift=ease((portrait-.45)/.55)
 const cliff=mode===0?Math.max(exposure(s.road.d,1),exposure(s.road.d,-1)):0
 const dist=distance+portraitShift*2.65+.53*running+.49*cliff
 // Keep the lit lane in view over the roof at low speed. Preserve the
 // close inspection and high cameras, and taper off while accelerating.
 const liftNight=night&&mode===0?.54*(1.-.63*running)*(1.-.69*cliff)*(1.-.85*portraitShift):0
 const rise=height+portraitShift*.88-.63+running*.67+cliff*.53+liftNight
 const lift=Math.max(Math.atan2(-.28,dist)-Math.atan2(rise,dist),tilt)
 const range=dist*Math.cos(lift)-rise*Math.sin(lift)
 const x=s.x-Math.sin(angle)*range,z=s.z+Math.cos(angle)*range
 project(x,z,s.road.d,foot)
 const base=.63+rise*Math.cos(lift)+dist*Math.sin(lift)+.006*s.ax
 let high=foot.ground+base
 // A broken drift no longer lifts the camera. Only raise it when a
 // remaining crest would actually obstruct the view of the vehicle.
 if(Math.max(Math.abs(foot.h),Math.abs(s.road.h))>1.48){
  const eye=s.y+.72
  for(let i=3;i<=8;i++){
   const t=i/8,px=s.x+(x-s.x)*t,pz=s.z+(z-s.z)*t
   const p=i===8?foot:project(px,pz,s.road.d,bank)
   const lateral=Math.abs(p.h)
   let floor=p.ground+heightAt(p.d,p.h)
   if(terrain&&lateral>extent)floor=Math.max(floor,terrain(px,pz)+.21)
   const limit=eye+(floor+.18+.16*t-eye)/t
   high+=Math.max(0,limit-high)
  }
 }
 const correction=Math.atan2(high-s.y-.63,range)-Math.atan2(base-.63,range)
 camera.near=.1
 camera.fov=(lens+clamp(km/150)*4+portraitShift*11+running*8+liftNight*8.)*zoom
 camera.position.set(x,high,z)
 camera.rotation.set(-pitch-.060*running-.049*cliff-lift-.002*s.ax-(1-zoom)*.11-correction-liftNight*.055,-angle,-s.ay*.0008,'YXZ')
}
