import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Group,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {initial,step,tick} from '../src/drive/physics.mjs'
import {ignition,fire,peak} from '../src/drive/ignition.mjs'
import {advance,place} from '../src/drive/motion.mjs'
import {gripPose,rimRadius} from '../src/car/grip.mjs'
import {driverHands} from '../src/car/hands.js'
import {snowMarkers} from '../src/drive/markers.mjs'
import {sample,surveyLine,length} from '../src/drive/pass.mjs'
import {ploughed} from '../src/drive/ledges.mjs'

test('one press cuts the engine, another cranks, fires and returns to idle',()=>{
 const engine=ignition(),car=initial()
 assert.equal(engine.rpm,900)
 assert(engine.press()&&!engine.press())
 for(let i=0;i<94;i++){
  const rpm=engine.rpm
  engine.tick(car)
  assert(!engine.running&&engine.rpm<=rpm)
 }
 assert.equal(engine.phase,'off')
 assert.equal(engine.rpm,0)
 assert.equal(engine.level,0)
 engine.reset()
 assert.equal(engine.rpm,0)
 assert(engine.press())
 while(engine.elapsed<fire-.01){
  engine.tick(car)
  assert(!engine.press()&&!engine.running)
  assert(engine.rpm<300&&engine.level===0)
 }
 assert(engine.rpm>160)
 while(engine.elapsed<peak)engine.tick(car)
 assert(engine.rpm>2100&&engine.level>2)
 for(let i=0;i<95;i++)engine.tick(car)
 assert.equal(engine.phase,'running')
 assert.equal(engine.rpm,900)
 assert.equal(engine.travel,0)
})

test('no drive in either direction with ignition off, including in deep snow',()=>{
 for(const offset of [0,6]){
  const car=place(220,offset)
  car.engineRunning=false
  for(const keys of [{gas:1},{stop:1}]){
   for(let i=0;i<180;i++)advance(car,keys,step)
   assert.equal(car.speed,0)
   assert.equal(car.spin,0)
   assert.equal(car.throttle,0)
   assert.equal(car.dig,0)
  }
 }
})

test('cutting power at speed leaves inertia, steering and brakes working',()=>{
 for(const direction of [-1,1]){
  const car=initial()
  car.speed=10*direction
  car.engineRunning=false
  for(let i=0;i<60;i++)tick(car,{right:1,[direction===1?'gas':'stop']:1})
  assert(Math.abs(car.speed)>8&&Math.abs(car.speed)<10&&car.steer>.5&&car.yaw!==0)
  const brake=direction===1?{stop:1}:{gas:1}
  tick(car,brake)
  assert(car.brake)
  for(let i=0;i<220;i++)tick(car,brake)
  assert.equal(car.speed,0)
 }
})

test('the rim is flat only at the bottom and at least one hand tracks it at all times',()=>{
 assert.equal(rimRadius(Math.PI/2),.169)
 assert.equal(rimRadius(-Math.PI/2),.144)
 const sides=[-1,1],home=sides.map(side=>gripPose(0,side).angle)
 let last
 for(let i=-4012;i<=4012;i++){
  const turn=i*.001,hands=sides.map(side=>gripPose(turn,side))
  assert(hands.some(h=>h.release===0))
  for(const [j,{angle,r,release}] of hands.entries()){
   assert(release>=0&&release<=1&&r>=.144&&r<=.171)
   if(Math.abs(turn)<.81){
    assert.equal(release,0)
    assert(Math.abs(angle-home[j]-turn*sides[j])<1e-10)
   }
   if(last)assert(Math.abs(last[j].angle-angle)<.004)
  }
  last=hands
 }
 for(const side of sides)for(const turn of [-3.672,3.672,-4.012,4.012])
  assert.equal(gripPose(turn,side).release,0)
})

test('the glove touches the depressed start switch across the full steering range',async()=>{
 const data=gunzipSync(readFileSync(new URL('../public/assets/glove.glb.gz',import.meta.url)))
 const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
 const cabin=new Group(),geometry=scene.children[0].geometry
 const hands=driverHands(cabin,new Group(),geometry)
 const point=new Vector3(),axis=new Vector3(0,0,1),cap=new Vector3()
 const grips=['LeftHand','RightHand'].map(name=>cabin.getObjectByName(name))
 for(let i=-40;i<=40;i++){
  const turn=i*4.012/40
  hands.update(true,turn,{reach:0})
  hands.update(true,turn,{reach:1})
  // In the tilted column frame the pressed cap is 17 mm above the spoke.
  cap.set(-.076,-.065,.017).applyAxisAngle(axis,turn)
  const pressing=grips.filter(g=>g.morphTargetInfluences[0]===1)
  assert.equal(pressing.length,1)
  const [glove]=pressing
  let gap=Infinity
  for(let j=0;j<geometry.attributes.position.count;j++){
   glove.getVertexPosition(j,point).applyMatrix4(glove.matrix)
   if(Math.hypot(point.x-cap.x,point.y-cap.y)<.016)gap=Math.min(gap,point.z-cap.z)
  }
  assert(Math.abs(gap)<.002,`thumb to cap gap ${gap} m at ${turn} rad`)
 }
 hands.update(false,0,{reach:1})
 assert(!hands.read().visible)
})

test('poles clear every segment of the loop, including neighbouring switchbacks',()=>{
 const posts=snowMarkers(),stations=new Set(posts.map(p=>p.d))
 assert(posts.length>300)
 let clearance=Infinity
 for(const post of posts){
  const road=sample(post.d),side=Math.sign(post.fx*road.cs+post.fz*road.sn)
  assert.equal(ploughed(post.d,side),0)
  assert(post.fx*post.lx+post.fz*post.lz>0)
  for(let i=0;i<surveyLine.length;i++){
   const a=surveyLine[i],b=surveyLine[(i+1)%surveyLine.length]
   const x=post.x-a.x,z=post.z-a.z
   if(Math.abs(x)>10||Math.abs(z)>10)continue
   const dx=b.x-a.x,dz=b.z-a.z
   const t=Math.max(0,Math.min(1,(x*dx+z*dz)/(dx*dx+dz*dz)))
   const edge=Math.hypot(x-t*dx,z-t*dz)-a.width-t*(b.width-a.width)
   clearance=Math.min(clearance,edge)
  }
 }
 assert(clearance>=1.72)
 let prev=[...stations].at(-1)-length
 for(const d of stations){
  assert(d-prev>24&&d-prev<45)
  prev=d
 }
 console.log(posts.length,'poles, minimum edge clearance (m)',clearance)
})
