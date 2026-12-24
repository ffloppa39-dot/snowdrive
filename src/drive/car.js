import * as T from 'three'
import {driverHands} from '../car/hands.js'
import {loadCarModel,loadGlove} from '../car/embedded.js'
import {canvas} from './world.js'
import {clamp} from './physics.mjs'
import {pivot,stance,rollingRadius,wheelAngle} from '../car/kinematics.mjs'
import {finish,tailBloom} from '../car/finish.js'
import {cabinLighting} from '../car/cabin.js'
import {wheelSwitches} from './switches.js'
import {windscreen} from './windscreen.js'
import {readouts,rearView} from './dashboard.js'

// 3D Volumetric Bi-LED projector light cones with animated alpine snow-mist turbulence.
function createVolumetricCones(body,night,highBeam){
 const geo=new T.ConeGeometry(1,1,28,1,true)
 // Orient cone apex at origin (0,0,0) pointing forward along -X in Body frame
 geo.translate(0,-.5,0)
 geo.rotateZ(-Math.PI/2)
 const volStrength={value:1},clock={value:0}
 const mat=new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
  uniforms:{night,highBeam,volStrength,clock},
  vertexShader:`
   varying vec3 vLocal;
   varying vec3 vWorld;
   varying vec3 vViewPos;
   varying vec3 vViewNorm;
   void main(){
    vLocal=position;
    vec4 wp=modelMatrix*vec4(position,1.);
    vWorld=wp.xyz;
    vec4 vp=viewMatrix*wp;
    vViewPos=vp.xyz;
    vViewNorm=normalize(normalMatrix*normal);
    gl_Position=projectionMatrix*vp;
   }
  `,
  fragmentShader:`
   varying vec3 vLocal;
   varying vec3 vWorld;
   varying vec3 vViewPos;
   varying vec3 vViewNorm;
   uniform float night,highBeam,volStrength,clock;
   float hash(vec3 p){
    p=fract(p*.3183099+.1);p*=17.;
    return fract(p.x*p.y*p.z*(p.x+p.y+p.z));
   }
   float mistNoise(vec3 x){
    vec3 i=floor(x),f=fract(x);
    f=f*f*(3.-2.*f);
    return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
   }
   void main(){
    float beamWeight=volStrength*(night>.5?1.:highBeam*.08);
    if(beamWeight<.005)discard;
    // t runs 0 at headlamp lens to 1 at far cone end (along -X)
    float t=clamp(-vLocal.x,0.,1.);
    vec3 V=normalize(-vViewPos);
    float edge=pow(clamp(abs(dot(normalize(vViewNorm),V)),0.,1.),2.15);
    // Dipped beam cutoff in upper half of cone unless highBeam is on
    float upperCut=mix(1.-smoothstep(.02,.32,vLocal.y/(t+.08)),1.,highBeam);
    float fade=smoothstep(0.,.055,t)*exp2(-t*4.6)*upperCut;
    float camNear=smoothstep(.55,2.1,length(vViewPos));
    vec3 wind=vec3(-clock*1.9,-clock*.85,clock*.6);
    float swirl=.62+.38*mistNoise(vWorld*.36+wind)+.22*mistNoise(vWorld*.95-wind*1.4);
    float density=beamWeight*edge*fade*camNear*swirl*(.052+.042*highBeam);
    vec3 tint=mix(vec3(.78,.89,1.),vec3(.88,.95,1.),highBeam);
    gl_FragColor=vec4(tint*density,1.);
   }
  `
 })
 const cones=[-1,1].map(sign=>{
  const m=new T.Mesh(geo,mat)
  m.position.set(-1.905,.698,.731*sign)
  m.rotation.set(0,sign*-.025,.058)
  m.renderOrder=6
  body.add(m)
  return m
 })
 return {
  configure(profile){
   volStrength.value=profile.vol||0
   for(const c of cones)c.visible=volStrength.value>0
  },
  update(time,inside){
   clock.value=time
   const len=highBeam.value>.5?46:24
   const rad=highBeam.value>.5?5.2:3.6
   for(const c of cones){
    c.scale.set(len,rad*(inside?.62:1),rad)
    c.rotation.z=highBeam.value>.5?.018:.068
   }
  }
 }
}

export async function vehicle(scene,renderer,{night,highBeam},hdCar=true,onProgress){
 const [car,glove,leather]=await Promise.all([
  loadCarModel(hdCar,onProgress),
  loadGlove().catch(error=>{
   console.warn('Gloves unavailable, continuing without the driver model',error)
   return null
  }),
  new T.TextureLoader().loadAsync('./assets/leather.webp').catch(()=>{
   console.warn('Leather detail unavailable, using the base cabin materials')
   return null
  })
 ])
 const root=new T.Group();root.add(car);scene.add(root);car.rotation.y=-Math.PI/2
 const {body,wheel,hand,animate,transmission,mats,cabin}=finish(car)
 const seen=new Set(),throughGlass={value:0}
 body.traverse(o=>{
  const m=o.material
  if(!m||seen.has(m))return
  seen.add(m)
  if(m.name==='Plate'){
   m.color.multiplyScalar(.66)
   // Two small lamps in the lip over the rear plate. The lettering
   // is separate geometry so it stays dark against the reflector.
   m.onBeforeCompile=shader=>{
    shader.uniforms.afterDark=night
    shader.vertexShader='varying vec2 plate;\n'+shader.vertexShader.replace('#include <begin_vertex>',
     '#include <begin_vertex>\nplate=position.zy;')
    shader.fragmentShader='varying vec2 plate;uniform float afterDark;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
     vec2 delta=(vec2(abs(plate.x),plate.y)-vec2(.126,.602))*vec2(8.8,12.);
     float falloff=1./(1.+dot(delta,delta));
     outgoingLight+=afterDark*diffuseColor.rgb*vec3(.78,.83,.89)*falloff;
     #include <opaque_fragment>`)
   }
  }
  if(m.name!=='Nero')return
  const prepare=m.onBeforeCompile,key=m.customProgramCacheKey()
  m.onBeforeCompile=(shader,r)=>{
   if(prepare)prepare.call(m,shader,r)
   shader.uniforms.afterDark=night
   shader.uniforms.throughGlass=throughGlass
   shader.vertexShader='varying float reflectedSnow;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nreflectedSnow=smoothstep(.08,.41,position.y)*(1.-smoothstep(.68,.965,position.y));')
   shader.fragmentShader='varying float reflectedSnow;uniform float afterDark,throughGlass;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
    outgoingLight+=mix(vec3(.009,.011,.015),vec3(.006,.009,.015),afterDark)*reflectedSnow;
    // Roll off intense moon glints on the bonnet before the night bloom.
    if(throughGlass*afterDark>.5){
     float peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
     outgoingLight/=1.+max(0.,peak-.12)*1.32;
    }
    #include <opaque_fragment>`)
  }
  m.customProgramCacheKey=()=>key+'-snow-fill'
 })
 const screen=windscreen(body,renderer,night)
 const switches=wheelSwitches(wheel,screen.glass,highBeam)
 const digits=readouts(mats,night)
 const hands=driverHands(cabin,wheel,glove)
 const updateCabin=cabinLighting(body,{cabin,wheel,hand},night,leather)
 const rear=rearView(scene,renderer,root,body,cabin,screen.pack,night)
 const volumetrics=createVolumetricCones(body,night,highBeam)
 const corners=['FL','FR','RL','RR']
 const wheels=corners.map(n=>car.getObjectByName('Wheel_'+n))
 const calipers=corners.map(n=>car.getObjectByName('Caliper_'+n))
 const halo=canvas(128,128,g=>{
  const a=g.createRadialGradient(.5,.5,0,.5,.5,.5)
  for(const [v,c] of [[0,.55],[.18,.22],[.45,.04],[.75,.006],[1,0]])a.addColorStop(v,'rgba(255,22,6,'+c+')')
  g.fillStyle=a;g.fillRect(0,0,1,1)
 })
 const bloom=tailBloom(body,halo,.019)
 const glare=canvas(128,128,g=>{
  const a=g.createRadialGradient(.5,.5,0,.5,.5,.5)
  for(const [v,c] of [[0,1],[.06,.72],[.16,.24],[.34,.05],[.62,.008],[1,0]])
   a.addColorStop(v,'rgba(210,232,255,'+c+')')
  g.fillStyle=a;g.fillRect(0,0,1,1)
 })
 const front=[-1,1].map(sign=>{
  const spot=new T.Sprite(new T.SpriteMaterial({map:glare,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}))
  spot.position.set(-1.896,.705,.731*sign)
  spot.renderOrder=4;body.add(spot)
  return spot
 })
 const observer=new T.Vector3(),ray=new T.Vector3()
 const dayDRL=mats.Day.emissiveIntensity
 function lights(){
  const high=highBeam.value
  mats.BlueLens.emissive.set(0xcdeaff)
  mats.BlueLens.emissiveIntensity=high?16.5:night.value?7.8:.95
  mats.Day.emissiveIntensity=night.value?4.2:Math.max(1.8,dayDRL)
  mats.Optic.emissive.set(0x92bbff)
  mats.Optic.emissiveIntensity=(night.value?.18:0)+high*.14
 }
 const viewRot=new T.Quaternion(),eyes=new T.Vector3(),rotation=new T.Euler()
 const rollCenter=new T.Vector3(...pivot)
 let time=0,steer=0,inCar=false,oldYaw=0,freeYaw=0

 const neutral={x:0,y:0,z:0,pitch:0,yaw:0,roll:0,fov:0}
 let head=neutral
 function update(s,dt,rpm,gear,inside,engine){
  root.position.set(s.x,s.y,s.z);root.rotation.set(Math.atan(s.grade),-s.yaw,Math.atan(s.bank),'YXZ')
  const sprung=stance(s)
  body.rotation.set(sprung.roll+.0045*s.pushSide,0,sprung.pitch-.006*s.nose)
  body.position.copy(rollCenter).applyQuaternion(body.quaternion).negate().add(rollCenter)
  steer=sprung.steer
  if(!s.frontSpin)freeYaw=0
  else if(!s.hand)freeYaw+=s.yaw-oldYaw
  oldYaw=s.yaw
  wheels.forEach((w,i)=>{
   const axle=i>>1
   const spin=(axle?s.spin:s.frontSpin)+w.position.z*(axle?freeYaw:s.yaw)/rollingRadius[axle]
   w.rotation.set(0,i<2?-wheelAngle(steer,i===0):0,spin,'YXZ')
   calipers[i].rotation.y=w.rotation.y
  })
  if(inside!==inCar){
   inCar=inside
   throughGlass.value=Number(inside)
   transmission(inside)
   rear.visible(inside)
   for(const part of [...wheels,...calipers])part.visible=!inside
  }
  const turn=animate(steer,rpm)
  hands.update(inside,turn,engine)
  switches.update(engine)
  updateCabin()
  digits(Math.abs(s.speed)*3.6,gear)
  const brake=s.hand||s.brake
  // True HDR LED tail & brake lamp radiance for physical 5-mip bloom
  mats.LED.emissiveIntensity=brake?14.2:3.6
  mats.Filament.emissiveIntensity=brake?12.4:4.2
  mats.StopLight.emissiveIntensity=brake?11.5:.25
  if(inside){bloom(null,0,0);for(const dot of front)dot.visible=false}
  volumetrics.update(time,inside)
  time+=dt
  head=inside?s.head:neutral
 }
 function glow(camera,brake){
  // Let physical 4-mip HDR bloom do the wide halo; keep sprites tight & seamless
  bloom(camera,brake?.58:night.value?.26:.18,brake?.31:night.value?.24:.20)
  body.worldToLocal(observer.copy(camera.position))
  for(const spot of front){
   ray.subVectors(observer,spot.position).normalize()
   const facing=T.MathUtils.smoothstep(-ray.x+.13*ray.y+.13*ray.z*Math.sign(spot.position.z),.38,.985)
   spot.visible=facing>0
   spot.material.opacity=facing*((night.value?.72:.24)+.32*highBeam.value)
   spot.scale.setScalar((.34+highBeam.value*.22)*(.58+facing*.42))
  }
 }
 function mirrors(camera,s,prepare){rear.update(camera,s,time,prepare)}
 function driver(camera,look,tilt){
  eyes.set(.682+head.x,1.028+head.y,.413+head.z)
  body.localToWorld(eyes)
  camera.position.copy(eyes)
  body.getWorldQuaternion(viewRot)
  rotation.set(-.181+tilt+head.pitch,Math.PI/2+head.yaw-clamp(look,-1.45,1.45),head.roll,'YXZ')
  camera.quaternion.setFromEuler(rotation).premultiply(viewRot)
 }
 function state(){
  let tris=0
  car.traverse(o=>{if(o.isMesh&&o.geometry?.index)tris+=o.geometry.index.count/3})
  return {steer,hands:hands.read(),triangles:tris,hd:hdCar,handwheel:wheel.quaternion.toArray(),needle:hand.quaternion.toArray(),
   head:{offset:[+head.x.toFixed(5),+head.y.toFixed(5),+head.z.toFixed(5)],angles:[+head.pitch.toFixed(5),+head.yaw.toFixed(5),+head.roll.toFixed(5)],fov:+head.fov.toFixed(3)},
   wheelAngles:wheels.map(w=>w.rotation.y),wheelSpins:wheels.map(w=>w.rotation.z),
   caliperAngles:calipers.map(c=>c.rotation.y),shiftLights:Array.from('ABCDE',k=>mats['Shift'+k].emissiveIntensity),
   caliper:calipers[0].rotation.toArray().slice(0,3),rolling:wheels[0].rotation.toArray().slice(0,3),
   rearFrames:rear.frames()[0],mirrorFrames:rear.frames(),glass:mats.Glass.opacity,brakeLight:mats.StopLight.emissiveIntensity}
 }
 const rimCentre=new T.Vector3(),rimSide=new T.Vector3()
 function onRim(camera,x,y){
  rimCentre.set(0,0,0);rimSide.set(0,0,.172)
  wheel.localToWorld(rimCentre).project(camera)
  if(rimCentre.z<0||rimCentre.z>1)return
  wheel.localToWorld(rimSide).project(camera)
  const cx=(rimCentre.x+1)*innerWidth*.5,cy=(1-rimCentre.y)*innerHeight*.5
  const r=Math.hypot((rimCentre.x-rimSide.x)*innerWidth,(rimCentre.y-rimSide.y)*innerHeight)*.5
  if(Math.hypot(x-cx,y-cy)<r*1.09)return {x:cx,y:cy,r}
 }
 return {
  update,driver,mirrors,glow,lights,state,screen,switches,body,root,onRim,
  configure(p){rear.configure(p);volumetrics.configure(p)}
 }
}
