import test from 'node:test'
import assert from 'node:assert/strict'
import {driverMotion} from '../src/drive/driver.mjs'
import {advance,place} from '../src/drive/motion.mjs'
import {step} from '../src/drive/physics.mjs'

test('switching from throttle to brake moves the eyes without a snap or zoom',()=>{
 const s=place(),driver=driverMotion(s)
 const frames=[]
 function run(n,keys){
  for(let i=0;i<n;i++){
   for(let j=0;j<2;j++){
    advance(s,keys)
    driver.tick(1)
   }
   frames.push({...driver.sample(1).head})
  }
  return frames.at(-1)
 }
 run(44,{})
 const gas=run(28,{gas:1})
 const turn=run(36,{gas:1,right:1})
 const brake=run(20,{stop:1})
 assert(gas.x>.015&&gas.x<.03)
 assert(turn.z>.006&&turn.roll<0)
 assert(brake.x<-.02&&brake.x>-.04)
 for(let i=1;i<frames.length;i++){
  const a=frames[i-1],b=frames[i]
  assert(Math.abs(b.x-a.x)<.0055,'less than 5.5 mm per frame at 60 Hz')
  assert(Math.abs(b.pitch-a.pitch)<.0035,'pitch changes by at most 0.2 degrees')
  assert(Math.abs(b.fov-a.fov)<.015,'no pedal-driven zoom')
 }
})

test('views between ticks interpolate the whole cabin without advancing the simulation',()=>{
 const s=place(),driver=driverMotion(s)
 for(let i=0;i<90;i++){
  advance(s,{gas:1,right:1})
  driver.tick(1)
 }
 const before=structuredClone(s)
 const {x,yaw,head:{pitch}}=driver.sample(1)
 const start=driver.sample(0)
 const midX=(x+start.x)/2,midYaw=(yaw+start.yaw)/2,midPitch=(pitch+start.head.pitch)/2
 assert.notEqual(x,start.x)
 assert.notEqual(yaw,start.yaw)
 assert.notEqual(pitch,start.head.pitch)
 const mid=driver.sample(.5)
 assert(Math.abs(mid.x-midX)<1e-12&&Math.abs(mid.yaw-midYaw)<1e-12)
 assert(Math.abs(mid.head.pitch-midPitch)<1e-12)
 assert.deepEqual(s,before)
})

test('shifts and a sudden stop settle without overshoot or stale motion after a reset',()=>{
 const s=place()
 s.speed=14
 s.throttle=1
 const driver=driverMotion(s)
 function tick(gear){
  s.clock+=step
  driver.tick(gear)
  return driver.sample(1).head.x
 }
 for(let i=0;i<120;i++)tick(1)
 for(let i=0;i<30;i++)assert(Math.abs(tick(2))<.002)
 s.speed=0
 s.rail=.1
 const offsets=Array.from({length:180},()=>tick(1))
 assert(Math.min(...offsets)<-.01&&Math.min(...offsets)>-.05)
 assert(Math.max(...offsets)<=0&&Math.abs(offsets.at(-1))<.0001)
 const reset=driverMotion(place(4510)).sample(.5)
 assert.equal(reset.head.x,0)
 assert.equal(reset.head.fov,0)
})
