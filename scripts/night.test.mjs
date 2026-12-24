import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {shutter} from '../src/drive/shutter.js'
import {useTape} from '../src/drive/settings.js'
import {branches} from '../src/drive/spruce.js'
import {Parts} from '../src/drive/props.js'
import {building,windowGlass} from '../src/drive/lodge.js'

const camera=new PerspectiveCamera(61,1.6,.055,1100)
camera.position.set(-3,1.6,8)
camera.lookAt(4,2,-10)
camera.updateMatrixWorld()
const car={x:5,y:15,z:-6,course:Math.PI/2,road:{slope:.12},speed:25}
const near=(a,b)=>assert(Math.abs(a-b)<1e-6,`${a} vs ${b}`)

test('motion follows actual travel, slope and yaw, and reverses with the car',()=>{
 const lens=shutter()
 const {travel,carView}=lens.uniforms
 lens.update(camera,car,.4,1)
 const night=travel.value.clone()
 near(night.x,.75)
 near(night.y,.75*car.road.slope)
 near(night.z,0)
 near(night.w,.012)
 const world=carView.value.clone().applyMatrix4(camera.matrixWorld)
 near(world.distanceTo(new Vector3(car.x,car.y+.62,car.z)),0)
 lens.update(camera,car,.4,0)
 assert(travel.value.x>0&&travel.value.x<night.x)
 lens.update(camera,{...car,speed:-car.speed},-.4,1)
 near(travel.value.clone().add(night).length(),0)
})

test('the camera stays sharp at parking speed and forgets travel after a reset',()=>{
 const lens=shutter(),travel=lens.uniforms.travel.value
 lens.update(camera,car,.8,1)
 assert(travel.length()>.7)
 for(const speed of [0,.25,1.6,-1.6]){
  lens.update(camera,{...car,speed},.8,1)
  assert.equal(travel.length(),0)
 }
 lens.update(camera,{...car,speed:1.61},.8,1)
 assert(travel.length()<.00001)
})

test('clean night image on touch presets respects explicit tape choices',()=>{
 for(const preset of ['low','medium','extra','ultra','cinema']){
  const p={preset,lighting:'night',tape:null}
  assert.equal(useTape(p),false)
  assert.equal(useTape({...p,lighting:'day'}),['low','medium'].includes(preset))
  for(const tape of [true,false])assert.equal(useTape({...p,tape}),tape)
 }
})

test('room coordinates and window UVs stay anchored to a rotated, scaled chalet',()=>{
 const p=new Parts(),home={x:-413,y:41,z:177,angle:1.47,scale:.79,type:1}
 p.origin(home.x,home.y,home.z,home.angle,home.scale)
 p.box(0,0,0,1,1,1,0x914640)
 windowGlass(p,2,3.5,4,1,2,0xffe2aa,true)
 const mesh=building(p,null,home,true)
 const {local,room}=mesh.geometry.attributes
 const first=local.count-4
 for(let i=0;i<4;i++){
  const v=first+i,right=i===1||i===2,top=i>=2
  near(local.getX(v),right?2.5:1.5)
  near(local.getY(v),top?4.5:2.5)
  near(local.getZ(v),4)
  assert.equal(room.getX(v),right?255:0)
  assert.equal(room.getY(v),top?255:0)
  assert.equal(room.getZ(v),room.getZ(first))
  assert.equal(room.getW(v),5)
 }
})

test('each spruce spray stays connected to a single stem, with valid mesh indices',()=>{
 const {p,idx,spray}=branches()
 assert(p.length>0&&idx.length%3===0)
 assert.equal(p.length/3,spray.length/4)
 assert(idx.every(i=>Number.isInteger(i)&&i>=0&&i<p.length/3))
 for(let i=0;i<spray.length;i+=12){
  assert.deepEqual([spray[i+1],spray[i+5],spray[i+9]],[-1,0,1])
  assert(spray[i]>=0&&spray[i]<=1)
  assert.equal(spray[i],spray[i+4])
  assert.equal(spray[i],spray[i+8])
 }
})
