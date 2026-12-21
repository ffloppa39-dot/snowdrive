// Contact is evaluated at 120 Hz. Always project locally, even where
// two switchbacks run alongside each other or the car reverses.
import {tick,step,initial,clamp,damp} from './physics.mjs'
import {sample,project,ease} from './pass.mjs'
import {exposure,shoulder,ploughed} from './ledges.mjs'
import {press,heightAt,settle} from './snowfield.mjs'
const {abs,sin,cos,sign,PI,max}=Math
export function place(distance=0,offset=0,reverse=false){
 const r=sample(distance),s=initial()
 s.x=r.x+r.cs*offset;s.z=r.z+r.sn*offset
 s.course=s.yaw=r.yaw+(reverse?PI:0)
 s.road=r;s.clock=0;s.soft=s.rumble=s.hit=s.dig=0
 s.rail=0
 s.pressure=s.push=s.nose=s.pushSide=0
 s.frontCut=s.cutHigh=s.cutSide=s.cutPeak=s.cutEnergy=0
 s.removed=s.displaced=s.scatterX=s.scatterY=s.scatterZ=0
 surface(s)
 return s
}
function surface(s){
 const r=project(s.x,s.z,s.road.d,s.road)
 const a=s.yaw-r.yaw,h=r.h,b=sin(a),c=cos(a)
 const grade=(r.grade+h*r.db)/max(.75,1-r.k*h)
 s.y=r.ground
 s.grade=grade*c+r.bank*b
 s.bank=r.bank*c-grade*b
 const course=s.course-r.yaw
 r.slope=grade*cos(course)+r.bank*sin(course)
 const edge=abs(h)+.84*abs(c)+1.36*abs(b)-r.width
 // More resistance in untouched powder at the leading end. Use the
 // remaining depth, so reversing in the same furrow feels different.
 const lead=s.speed<0?-2.78:2.78
 const d=r.d+lead*c,u=h+lead*b
 const depth=max(heightAt(d+b*.84,u-c*.84),heightAt(d-b*.84,u+c*.84))
 const side=sign(h)
 const open=side?exposure(r.d,side):0
 // Oriented rounded footprint, plus allowance for the curvature of
 // the rail at each end of the vehicle.
 const reach=.99*abs(c)+2.30*abs(b)-.15*abs(c*b)
 const clearance=shoulder(r.d,side,open)-abs(h)-reach-.32
 r.clearance=clearance
 r.edge=open
 // The packed verge beside the rail has the same rolling resistance as
 // the lane. Real snow under the leading corners still counts on entry.
 const loose=1-ploughed(r.d,side)
 r.deep=loose*ease((abs(h)-4.18)/2.67)
 // A furrow outside the ploughed shelf gets progressively deeper
 // even if the wheels are rolling nearly parallel to the road.
 r.sink=loose*ease((abs(h)-5.29)/1.24)
 r.outward=sin(course)*side
 s.soft=r.soft=clamp(loose*ease((edge+.29)/1.36)*(.31+.38*r.deep)+.69*clamp(depth*2.16))
 s.rumble=s.soft*(.53+.47*abs(sin(r.d*2.1)))*clamp(abs(s.speed)*.32)
}
export function advance(s,k,dt=step,contact){
 tick(s,k,dt,s.road);s.clock+=dt
 surface(s)
 // Clip the footprint only at the physical rail. A glancing impact
 // preserves the momentum parallel to the road.
 s.rail=0
 const rail=s.road
 if(rail.clearance<0){
  const side=sign(rail.h),out=rail.outward*sign(s.speed)
  s.rail=-rail.clearance
  s.x+=side*rail.clearance*rail.cs;s.z+=side*rail.clearance*rail.sn
  if(out>0){
   if(out>.41||abs(s.speed)<.47)s.speed=0
   else{
    const correction=side*Math.asin(clamp(rail.outward,-1,1))*sign(cos(s.course-rail.yaw))
    s.course-=correction;s.slip=clamp(s.slip+correction,-1.02,1.02)
    s.course=s.yaw-s.slip
    s.speed*=1-.36*out
   }
  }
  surface(s)
 }
 // In deep snow the rear wheels can spin even when the car has
 // lost momentum. The handbrake still locks both wheels immediately.
 const drive=s.engineRunning===false?0:Number(!!k.gas)-Number(!!k.stop)
 const bogged=drive*s.road.outward>0&&!s.hand&&!s.brake
 const digging=bogged?s.throttle*clamp(s.road.deep*1.48)*ease(1-abs(s.speed)/5.8):0
 s.dig=damp(s.dig,digging,12,dt)
 if(!s.hand)s.spin+=drive*s.dig*dt*24
 settle(dt)
 const volume=press(s,contact)
 s.removed=volume;s.displaced+=volume
 // Couple drag to the moving and compressed mass instead of removing
 // a fixed fraction of speed for every cell. The snow loads the nose
 // progressively, collapses when stationary and drops away in reverse.
 const v=abs(s.speed),dir=sign(s.speed),flux=volume/dt
 const target=clamp(flux/max(1,v),0,4.3)
 const reverse=dir*s.push<0
 s.pressure=damp(s.pressure,reverse?0:target,reverse?35:target>s.pressure?11:8,dt)
 if(volume>.00001)s.push=dir
 const resist=s.pressure*(.37+(.054+.027*clamp((v-5)/9))*v*v+.063*v)
 const loss=dir*Math.min(v,dt*resist)
 s.speed-=loss
 s.ax+=clamp(-loss/dt,-16,16)*(1-Math.exp(-5*dt))
 s.hit=damp(s.hit,clamp(flux*.106),flux>.02?19:6.6,dt)
 // Asymmetric pressure gently loads one front spring. Never move the
 // wheel contact plane or steer the car out of the player's hands.
 s.nose=damp(s.nose,clamp(s.pressure*.45)*clamp(v*.45),9,dt)
 s.pushSide=damp(s.pushSide,clamp(s.cutSide,-1,1)*s.nose,8,dt)
}
