// SI units. Positive yaw turns right, zero looks down -Z. Integrate at 120 Hz.
import {axleX,rollingRadius} from '../car/kinematics.mjs'
export const step = 1/120
export const damp = (a,b,k,dt)=>a+(b-a)*(-Math.expm1(-k*dt))
export const clamp=(v,l=0,h=1)=>Math.min(h,Math.max(l,v))
export const spinStrength=s=>clamp(s.wheelSlip/8)
const smooth=x=>(x=clamp(x),x*x*(3-2*x))
const gripBias=(s,road)=>road?clamp(road.bank*30+.95*Math.cos(s.x*.046+s.z*.061),-1,1):0
function treadSpeed(current,target,decay,dt){
 const next=damp(current,target,target>current?17:decay,dt)
 return next<.001?0:next
}
export function initial(){
 return {x:0,z:0,yaw:0,course:0,yawRate:0,speed:0,slip:0,steer:0,throttle:0,
  engineRunning:true,brake:false,loose:0,lock:0,hand:false,reverseDelay:0,ax:0,ay:0,spin:0,frontSpin:0,
  tractionLoad:0,wheelSlip:0,surgeSlip:0,powerSlip:0,turnRate:0,
  breakaway:0,launchSide:0,launchYaw:0,launchRate:0,launchCourse:0}
}
// Speed of the driven tread relative to the road (m/s). A quick squeeze
// outruns the torque that the snow can carry. Steady gas catches up, even
// at a standstill. A short lift leaves some load, so tapping cannot stack it.
function traction(s,forward,skid,v,launch,road,dt){
 s.tractionLoad=damp(s.tractionLoad,s.throttle,forward?2.65:4.5,dt)
 if(skid||s.brake||s.speed<0){
  s.wheelSlip=s.surgeSlip=s.breakaway=s.launchSide=0
  return
 }
 const surge=forward?clamp((s.throttle-s.tractionLoad-.35)/.22)*clamp((s.throttle-.44)/.36):0
 // The bogged-wheel model in motion.mjs takes over in deep snow.
 const free=road?1-clamp(road.deep+road.soft*.75):1
 const limit=(2.4+6.5/(1+(v/5.7)**2))*clamp((27-v)/14)
 const target=surge*limit*free*(1+.22*launch),decay=forward?8-2*launch:20
 // Keep the short torque response for turns and rolling acceleration.
 s.surgeSlip=treadSpeed(s.surgeSlip,target,decay,dt)
 // A hard launch shears the packed top layer. Remember the strongest
 // overload, never add impulses together. A lift or deep powder ends it.
 const entry=smooth((surge-.58)/.41)*smooth((2.2-v)/1.2)*free
 s.breakaway=forward?Math.max(0,s.breakaway-dt*(.25+.005*v+.25*(1-free))):0
 if(entry>s.breakaway){
  s.breakaway=entry
  // Capture the crossfall once. Don't reverse the slide as the car
  // crosses a patch of different snow. Full lock uses normal cornering.
  const bias=gripBias(s,road)
  const alignment=road?clamp(1-Math.abs(road.outward)*2):0
  s.launchSide=-Math.sign(bias)*(.77+.23*smooth(Math.abs(bias)))*alignment*
   smooth((.5-Math.abs(s.steer))/.4)
 }
 // Wheel speed converges on road speed towards the top of first gear.
 const reserve=Math.max(0,Math.min(10.5-.47*v,14.7-v))*smooth(s.breakaway*2.1)*free
 s.wheelSlip=treadSpeed(s.wheelSlip,Math.max(target,reserve),decay,dt)
 if(!s.breakaway)s.launchSide=0
 else s.launchSide*=Math.exp(-dt*10*smooth(Math.abs(s.steer)*2.3))
}
// The front wheels countersteer while the rear is spinning. Yaw has
// inertia, so grip returning can't instantly straighten the body.
function slideRear(s,v,dt,interrupted){
 if(!s.launchSide&&!s.launchYaw&&!s.launchRate)return
 // The tread can catch up before the side load has settled. Rebuild
 // lateral grip over the last part of the same breakaway, letting the
 // driver shorten that recovery with steering, brakes or a lift.
 const target=.294*s.launchSide*smooth(4.5*s.breakaway)*smooth((v-.5)/5.4)*(1-s.loose)
 const recover=interrupted?1:smooth(Math.abs(s.steer)*2.3)
 const w=2.65+2.85*recover
 s.launchRate+=dt*(w*w*(target-s.launchYaw)-(1.42+.48*recover)*w*s.launchRate)
 s.launchYaw+=s.launchRate*dt
 if(!target&&Math.abs(s.launchYaw)+Math.abs(s.launchRate)<1e-5)s.launchYaw=s.launchRate=0
 // Countersteer brings the pivot close to the centre on this narrow
 // road. Lateral velocity reverses naturally as the tail comes back.
 const lateral=.1*axleX[0]*Math.cos(s.launchYaw)*s.launchRate
 s.launchCourse=Math.asin(clamp(lateral/Math.max(2.8,v),-.115,.115))
}
export function tick(s,k,dt=step,road=null){
 const v=Math.abs(s.speed),back=s.speed<0,dir=back?-1:1
 const pedal=Number(!!k.gas)-Number(!!k.stop)
 const pressure=pedal?clamp(+(pedal>0?k.gas:k.stop)):0
 s.brake=pedal*dir<0&&v>0
 if(!k.stop)s.reverseDelay=0
 if(s.brake && !back)s.reverseDelay=.28
 else s.reverseDelay=Math.max(0,s.reverseDelay-dt)
 const powered=s.engineRunning!==false&&!s.brake&&pedal!==0&&!(pedal<0&&s.reverseDelay>0)
 s.throttle=damp(s.throttle,powered?pressure:0,powered?8:13,dt)
 const analog=Number.isFinite(k.steering)
 const wheel=analog?clamp(k.steering,-1,1):Number(!!k.right)-Number(!!k.left)
 // On the pass, brief key presses at speed have a finer initial response.
 // Full lock remains available in a switchback or during a handbrake turn.
 s.steer=damp(s.steer,wheel,analog?17:wheel*s.steer<0?8.3:wheel?4.45:road?9.6:7.2,dt)
 if(k.hand&&!s.hand&&v>3)s.lock=.44
 s.lock=Math.max(0,s.lock-dt)
 s.hand=!!k.hand
 const skid=s.hand||s.lock>0
 // The initial torque surge fades with speed. Sustained wheelspin on
 // the churned snow costs less thrust than the initial breakaway.
 const launch=clamp((4-v)/2)
 traction(s,powered&&pedal>0,skid,v,launch,road,dt)
 // Extra tread speed mostly churns the top layer. Limit the change
 // in forward thrust so the car still follows the driver's chosen arc.
 const spin=Math.max(clamp(s.surgeSlip/8)/(1+.24*launch),spinStrength(s)*.79*Math.abs(s.launchSide))
 const cornerSlip=s.slip-s.powerSlip
 const gripLoss=clamp((v-2.6)/7)
 const slide=gripLoss*(skid?1:clamp((Math.abs(cornerSlip)-.24)*2.98)*s.throttle)
 s.loose=damp(s.loose,slide,slide>s.loose?10:powered?1.6:3.6,dt)
 const a=Math.abs(s.slip)
 const resistance=.67+.023*v+.0027*v*v+v*(.24*a*a+.055*s.loose)
 const drive=powered?Math.min(s.throttle,1-.14*spin)*(pedal>0?7.45:4.6)*Math.cos(s.slip)*(s.hand?.16:1):0
 // Beyond the drifts the deep meadow snow progressively bogs the
 // car down. Backing out or turning inwards keeps engine traction.
 const away=road?road.outward*(v?dir:pedal):0
 // Resist the component pushing deeper into the talus. A gentle
 // static threshold lets the driver reverse on the compacted bed.
 const bog=road&&away>0?7.26*Math.max(road.sink||0,road.deep*clamp(away/.175))+road.deep*v*(1.34+1.99*v*away):0
 const terrain=road?road.soft*(1.29+.21*v)+clamp(v*.47)*road.slope*dir*7.4+bog:0
 let nv=clamp(v+dt*(drive-resistance-terrain-(s.brake?8.35*pressure:0)-(s.hand?5.5:0)),0,52)
 if(back || (v===0 && pedal<0))nv=Math.min(nv,12)
 s.speed=nv===0?0:(v===0?pedal:dir)*nv
 s.ax=damp(s.ax,(nv-v)*dir/dt,5,dt)
 // Front axle authority falls with speed. The rear recovers faster off throttle.
 const turn=1.58*v/(v+4.5)/(1+.044*Math.max(0,v-9))
 const grip=(3.85-2.88*s.loose+(powered?0:1.2)+(s.brake?.55:0)+(road?(1-s.loose)*(skid?0:.93):0))
 const sideLimit=(12.6-3*s.loose)/(v+1)+.21
 const driftTurn=clamp(cornerSlip*grip*(1-.24*spin),-sideLimit,sideLimit)
 const ratio=road&&!skid?1-clamp((v-6)/16)*(.39-.23*Math.abs(s.steer))*(1-s.loose):1
 const targetYaw=turn*s.steer*ratio*dir*(1+.44*s.loose+(skid?.68:0))
 const correction=(.68+.76*s.loose)*cornerSlip*Math.abs(cornerSlip) + (1-Math.abs(s.steer))*cornerSlip*(powered?.43:1.85)
 s.turnRate=damp(s.turnRate,targetYaw-correction,skid?8:road?8.4:6.35,dt)
 // The tail steps outside the turn. On a straight, crossfall and a small
 // local difference in snow grip decide which tyre breaks loose first.
 // The front retains authority. Recover the transient yaw independently
 // so a straight launch never leaves the player steering into the verge.
 const steer=clamp(s.steer*3+cornerSlip*2,-1,1)
 const bias=road?gripBias(s,road)*clamp(1-Math.abs(road.outward)*2):0
 const side=steer+.78*bias*(1-Math.abs(steer))*(1-launch)*(1-smooth(s.breakaway*2))
 const spinning=clamp(s.surgeSlip/5.7)
 const aim=.114*side*clamp(nv/1.45)*spinning*(1-s.loose)*(1+.23*launch)
 const old=s.powerSlip-(s.launchYaw-s.launchCourse)
 let transient=damp(old,aim,skid||s.brake?12:8.6,dt)
 if(Math.abs(transient)<1e-6)transient=0
 const swing=(transient-old)/dt,prior=s.launchCourse,prevYaw=s.launchYaw
 slideRear(s,nv,dt,skid||s.brake||!powered)
 s.powerSlip=transient+(s.launchYaw-s.launchCourse)
 s.yawRate=s.turnRate+.8*swing+(s.launchYaw-prevYaw)/dt
 s.yaw+=s.yawRate*dt
 s.slip=clamp((cornerSlip+(s.turnRate-driftTurn)*dt)*Math.exp(-dt*8*clamp(1-v/4))+s.powerSlip,-1.02,1.02)
 s.course=s.yaw-s.slip
 s.ay=damp(s.ay,(driftTurn-.2*swing+(s.launchCourse-prior)/dt)*s.speed,6,dt)
 s.x+=Math.sin(s.course)*s.speed*dt
 s.z-=Math.cos(s.course)*s.speed*dt
 if(!s.hand)s.spin+=dt*((s.speed+s.wheelSlip)/rollingRadius[1]+dir*s.throttle*s.loose*17*gripLoss)
 s.frontSpin+=dt*s.speed/rollingRadius[0]
}
