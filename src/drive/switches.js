import * as T from 'three'
import {clamp} from './physics.mjs'

// The compact GLB batches small parts by material. Extract connected
// components once, retaining all shared vertex attributes and the baked
// shading on the rest of the steering wheel, seals and window surrounds.
export function detach(group,material,contains){
 const obj=group.children.find(o=>o.material?.name===material)
 const g=obj.geometry,p=g.attributes.position,idx=g.index.array
 const parent=Int32Array.from({length:p.count},(_,i)=>i)
 function root(i){
  while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}
  return i
 }
 for(let k=0;k<idx.length;k+=3){
  const i=root(idx[k])
  parent[root(idx[k+1])]=i;parent[root(idx[k+2])]=i
 }
 const keep=new Uint8Array(p.count)
 for(let i=0;i<p.count;i++)if(!contains(p.getX(i),p.getY(i),p.getZ(i)))keep[root(i)]=1
 const stationary=[],moving=[]
 for(let i=0;i<idx.length;i++)(keep[root(idx[i])]?stationary:moving).push(idx[i])
 g.setIndex(stationary)
 const part=new T.BufferGeometry()
 for(const [name,attr] of Object.entries(g.attributes))part.setAttribute(name,attr)
 part.setIndex(moving)
 return new T.Mesh(part,obj.material.clone())
}
function switchOnWheel(wheel,glass,beam){
 const side=beam?1:-1,offset=side*.118
 const key=new T.Group(),inside=(x,y,z)=>side*z>.094&&y>-.043&&y<-.006&&x>-.01&&x<.029
 const cap=detach(wheel,'Button',inside),icon=detach(wheel,'Glyph',inside)
 const bezel=new T.Mesh(new T.BoxGeometry(.0017,.0022,.015),new T.MeshBasicMaterial({color:0xff9f34}))
 bezel.position.set(.0193,-.0292,offset)
 bezel.rotation.z=.334
 const pivot=new T.Vector3(.012,-.01,offset)
 // Leave the cap proud of the spoke, including at full depression.
 const rest=pivot.clone().add(new T.Vector3(.005,.00174,0))
 key.position.copy(pivot)
 for(const m of [cap,icon,bezel]){m.position.sub(pivot);key.add(m)}
 key.name=beam?'HeadlightSwitch':'WiperSwitch';wheel.add(key)
 const point=new T.Vector3()
 function project(camera){
  point.set(.016,-.021,offset).sub(pivot)
  key.localToWorld(point).project(camera)
  point.x=(point.x+1)*innerWidth*.5;point.y=(1-point.y)*innerHeight*.5
  return point
 }
 return {
  update(){
   const f=beam?.value??glass.pressed
   key.position.set(rest.x-.0024*f,rest.y-.00085*f,rest.z)
   key.rotation.z=-.093*f
   if(beam){
    const color=f?0x3693ff:0x4ad896
    icon.material.emissive.set(color);icon.material.emissiveIntensity=1.65
    cap.material.emissive.set(color);cap.material.emissiveIntensity=.018+.029*f
    bezel.material.color.set(color)
    return
   }
   icon.material.emissive.set(glass.on?0xff620a:0x949da9)
   icon.material.emissiveIntensity=(glass.on?1.6:.33)+f*1.55
   cap.material.emissive.set(0xff5a0d)
   cap.material.emissiveIntensity=(glass.on?.012:0)+.063*f
   bezel.visible=glass.on||f>.3
  },
  distance(camera,x,y,touch){
   const p=project(camera)
   const size=clamp(innerHeight/720,.58,2.5)
   return p.z<1&&p.z>0&&Math.abs(x-p.x)<Math.max(touch?24:13,size*24)&&Math.abs(y-p.y)<Math.max(touch?22:11,size*15)
    ?Math.hypot(x-p.x,y-p.y):Infinity
  },
  inspect(camera){
   const p=project(camera)
   return {x:p.x,y:p.y,depth:p.z,lit:bezel.visible,travel:rest.x-key.position.x,
    triangles:(icon.geometry.index.count+cap.geometry.index.count)/3}
  }
 }
}

function startButton(wheel){
 // The button is centred 76 mm left and 65 mm down from the hub.
 // Move the actual red cap and lettering, leaving the chrome bezel in place.
 const axis=new T.Vector3(1,.347,0).normalize()
 const centre=new T.Vector3(.0382,-.0555,.076)
 const inside=(x,y,z)=>Math.hypot(x-centre.x,y-centre.y,z-centre.z)<.017
 const cap=detach(wheel,'RedButton',inside),label=detach(wheel,'Glyph',inside)
 const key=new T.Group(),point=new T.Vector3()
 key.name='EngineStartStop'
 key.add(cap,label);wheel.add(key)
 function project(camera){
  key.localToWorld(point.copy(centre)).project(camera)
  point.x=(point.x+1)*innerWidth*.5;point.y=(1-point.y)*innerHeight*.5
  return point
 }
 return {
  update(engine){
   const f=engine?.travel||0
   key.position.copy(axis).multiplyScalar(-.00105*f)
   const ready=engine?.phase==='off'
   cap.material.emissiveIntensity=(ready?2.65:1)+f*3
   label.material.emissiveIntensity=(ready?2.1:1.4)+f
  },
  distance(camera,x,y,touch){
   const p=project(camera),d=Math.hypot(x-p.x,y-p.y)
   return p.z<1&&p.z>0&&d<Math.max(touch?22:12,innerHeight*.024)?d:Infinity
  },
  inspect(camera){
   const p=project(camera)
   return {x:p.x,y:p.y,depth:p.z,travel:key.position.length(),
    cap:cap.geometry.index.count/3,label:label.geometry.index.count/3}
  }
 }
}

export function wheelSwitches(wheel,glass,beam){
 const switches={wipe:switchOnWheel(wheel,glass),beam:switchOnWheel(wheel,glass,beam),ignition:startButton(wheel)}
 const entries=Object.entries(switches)
 return {
  update(engine){
   switches.wipe.update()
   switches.beam.update()
   switches.ignition.update(engine)
  },
  hit(camera,x,y,touch){
   // Larger touch targets can overlap on phones. Prefer the closest centre.
   let closest=Infinity,hit
   for(const [name,key] of entries){
    const d=key.distance(camera,x,y,touch)
    if(d<closest){closest=d;hit=name}
   }
   return hit
  },
  read(camera){
   return {button:switches.wipe.inspect(camera),beam:switches.beam.inspect(camera),
    ignition:switches.ignition.inspect(camera)}
  }
 }
}
