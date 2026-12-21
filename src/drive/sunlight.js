import * as T from 'three'
import {rollingRadius,tyreWidth} from '../car/kinematics.mjs'

// 12-tap rotated Poisson penumbra filter for silky alpine tree & car shadows on snow.
export const penumbra=`
uniform highp sampler2DShadow shadeMap;
uniform mat4 sunClip;
float penumbra(vec3 p){
 vec3 q=(sunClip*vec4(p,1.)).xyz*.5+.5;
 float edge=max(abs(q.x-.5),abs(q.y-.5));
 if(edge>=.498||q.z<0.||q.z>=1.)return 0.;
 q.z-=.00042;
 float r=.00095;
 float v=texture(shadeMap,q)*2.;
 v+=texture(shadeMap,q+vec3(r,0.,0.))+texture(shadeMap,q-vec3(r,0.,0.));
 v+=texture(shadeMap,q+vec3(0.,r,0.))+texture(shadeMap,q-vec3(0.,r,0.));
 vec2 d1=vec2(.707*r,.707*r),d2=vec2(1.45*r,.52*r),d3=vec2(-.52*r,1.45*r);
 v+=texture(shadeMap,q+vec3(d1,0.))+texture(shadeMap,q-vec3(d1,0.));
 v+=texture(shadeMap,q+vec3(d1.x,-d1.y,0.))+texture(shadeMap,q-vec3(d1.x,-d1.y,0.));
 v+=texture(shadeMap,q+vec3(d2,0.))+texture(shadeMap,q-vec3(d2,0.));
 v+=texture(shadeMap,q+vec3(d3,0.))+texture(shadeMap,q-vec3(d3,0.));
 return (1.-v/14.)*(1.-smoothstep(.35,.49,edge));
}
`

export function sunShadows(renderer,car,ground){
 const {uniforms,region,sun,terrain}=ground
 // Enable tight real-time self/cockpit shadows on the Ferrari 812 itself
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFShadowMap
 renderer.shadowMap.autoUpdate=false
 sun.shadow.mapSize.set(1024,1024)
 sun.shadow.camera.near=.5
 sun.shadow.camera.far=28
 sun.shadow.camera.left=-3.2;sun.shadow.camera.right=3.2
 sun.shadow.camera.top=3.2;sun.shadow.camera.bottom=-3.2
 sun.shadow.bias=-.00055
 sun.shadow.normalBias=.012
 if(!sun.target.parent)ground.sun.parent?.add(sun.target)

 let size=2048
 let map=new T.WebGLRenderTarget(size,size,{format:T.RedFormat,depthBuffer:true})
 map.depthTexture=new T.DepthTexture(size,size,T.UnsignedIntType)
 map.depthTexture.compareFunction=T.LessEqualCompare
 map.depthTexture.minFilter=map.depthTexture.magFilter=T.LinearFilter
 const scene=new T.Scene(),view=new T.OrthographicCamera(-28,28,28,-28,.1,132)
 const depth=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false})
 const proxies=[]
 function add(source,geometry=source.geometry){
  const proxy=new T.Mesh(geometry,depth)
  proxy.matrixAutoUpdate=false;scene.add(proxy);proxies.push({source,proxy})
 }
 const parts=new Set(['Nero','Glass','Tint','Backlight','Carbon','Seam','HeadlampGlass','Grille'])
 for(const o of car.body.children)if(o.isMesh&&parts.has(o.material?.name))add(o)
 for(const [axle,side] of ['F','R'].entries()){
  const r=rollingRadius[axle]
  const tyre=new T.CylinderGeometry(r,r,tyreWidth[axle],32).rotateX(Math.PI/2)
  for(const wheel of ['L','R'])add(car.root.getObjectByName('Wheel_'+side+wheel),tyre)
 }
 for(const {mesh} of region)if(mesh.geometry?.attributes.tint)add(mesh)
 const trees=terrain.shadowTrees()
 scene.add(trees)
 const point=new T.Vector3(),axis=sun.position.clone().normalize()
 let enabled=false,frames=0,stamp=''
 function configure(profile){
  enabled=(profile.shadow||0)>0
  sun.castShadow=profile.level>=3
  axis.copy(sun.position).normalize()
  if(!enabled){
   if(uniforms.shadeMap.value){uniforms.shadeMap.value=null}
   stamp=''
   return
  }
  const targetSize=profile.shadow||2048
  if(size!==targetSize){
   size=targetSize
   map.dispose()
   map=new T.WebGLRenderTarget(size,size,{format:T.RedFormat,depthBuffer:true})
   map.depthTexture=new T.DepthTexture(size,size,T.UnsignedIntType)
   map.depthTexture.compareFunction=T.LessEqualCompare
   map.depthTexture.minFilter=map.depthTexture.magFilter=T.LinearFilter
  }
  const span=profile.level>=4?34:26
  view.left=-span;view.right=span;view.top=span;view.bottom=-span;view.updateProjectionMatrix()
  stamp=''
 }
 function draw(s){
  if(sun.castShadow){
   sun.target.position.set(s.x,s.y+.75,s.z)
   sun.position.copy(sun.target.position).addScaledVector(axis,14)
   sun.target.updateMatrixWorld()
  }
  if(!enabled)return
  const tag=[s.x,s.y,s.z,s.yaw,s.steer,s.grade,s.bank].join('/')
  if(tag===stamp)return
  stamp=tag
  point.set(s.x+Math.sin(s.yaw)*6,s.y+.9,s.z-Math.cos(s.yaw)*6)
  view.position.copy(point).addScaledVector(axis,66);view.lookAt(point)
  view.updateMatrixWorld()
  point.set(0,0,0).applyMatrix4(view.matrixWorldInverse)
  const snap=size/56
  point.set(Math.round(point.x*snap)/snap-point.x,Math.round(point.y*snap)/snap-point.y,0)
  view.position.sub(point.applyQuaternion(view.quaternion));view.updateMatrixWorld()
  uniforms.sunClip.value.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse)
  terrain(view,false,112)
  trees.visible=trees.geometry.instanceCount>0
  car.root.updateMatrixWorld(true)
  for(const {source,proxy} of proxies){
   proxy.visible=!source.userData.nightOnly||!!uniforms.night.value
   if(source.matrixAutoUpdate)source.updateWorldMatrix(true,false)
   proxy.matrix.copy(source.matrixWorld);proxy.matrixWorldNeedsUpdate=true
  }
  const restore=renderer.getRenderTarget()
  try{
   renderer.setRenderTarget(map);renderer.render(scene,view)
   uniforms.shadeMap.value=map.depthTexture;frames++
  }finally{renderer.setRenderTarget(restore)}
 }
 return {configure,draw,frames:()=>frames}
}

// 16-bit HalfFloat Linear HDR live location probe (up to 1024x1024 per face on Cinema)
// feeding both clearcoat and metallic/anisotropic lobes directly in Linear HDR space.
export function paintProbe(renderer,scene,car,ground){
 const hasHalfFloat=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
 const local={value:null},blend={value:0}
 const env=T.ShaderChunk.envmap_physical_pars_fragment.replace(
  'vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );',`
  vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );
  if(localMix>0.){
   float maxMip=localSize>600.?8.2:localSize>300.?7.2:6.2;
   vec3 c=textureLod(mountainProbe,reflectVec,max(0.,roughness*maxMip-.14)).rgb;
   // Attenuate upward snow bounce on dark vertical flanks so Nero stays obsidian-deep
   c*=mix(vec3(.36,.40,.48),vec3(1.18,1.15,1.12),smoothstep(-.48,.22,reflectVec.y));
   float lobe=1.-smoothstep(.26,.65,roughness);
   envMapColor.rgb=mix(envMapColor.rgb,c/max(.2,envMapIntensity),localMix*lobe);
  }`)
 const probeSize={value:512}
 const decorated=new Set()
 const names=['Nero','Glass','Tint','Backlight','Mirror','Alloy','HeadlampGlass','Exhaust','Chrome','Carbon','Rotor','Cavallino']
 car.root.traverse(o=>{
  const m=o.material
  if(!m?.isMeshStandardMaterial||m.userData.cabin||!names.includes(m.name)||decorated.has(m))return
  decorated.add(m)
  const prepare=m.onBeforeCompile,key=m.customProgramCacheKey()
  m.onBeforeCompile=(shader,r)=>{
   if(prepare)prepare.call(m,shader,r)
   shader.uniforms.mountainProbe=local
   shader.uniforms.localMix=blend
   shader.uniforms.localSize=probeSize
   shader.fragmentShader=shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',
    'uniform samplerCube mountainProbe;\nuniform float localMix,localSize;\n'+env)
  }
  m.customProgramCacheKey=()=>key+'-hdr-probe'
 })
 let rt,rig,face=0,frames=0,last=-Infinity,origin=new T.Vector3(),level=0
 function configure(profile){
  level=profile.level
  probeSize.value=profile.probe||0
  if(rt?.width===profile.probe)return
  rt?.dispose();rt=rig=local.value=null;blend.value=0;last=-Infinity
  if(!profile.probe)return
  rt=new T.WebGLCubeRenderTarget(profile.probe,{
   type:hasHalfFloat?T.HalfFloatType:T.UnsignedByteType,
   generateMipmaps:true,
   minFilter:T.LinearMipmapLinearFilter,
   magFilter:T.LinearFilter
  })
  rig=new T.CubeCamera(.19,280,rt)
  rig.coordinateSystem=renderer.coordinateSystem;rig.updateCoordinateSystem()
 }
 const order=[0,5,1,4,2,3]
 function draw(s,inside){
  if(!rig)return
  // A stationary exterior cube would leave daylight on the glass if the
  // driver switched to night from the seat. Use the live sky IBL inside.
  if(inside){blend.value=0;last=-Infinity;return}
  const shift=Math.hypot(s.x-origin.x,s.y-origin.y,s.z-origin.z)
  const fresh=last===-Infinity||shift>14||s.clock<last
  const minDt=level>=4?.007:level>=3?.014:.042
  if(!fresh&&(s.clock-last<minDt||shift<.025&&Math.abs(s.speed)<.1))return
  if(fresh)face=0
  last=s.clock;origin.set(s.x,s.y,s.z)
  rig.position.copy(origin);rig.position.y+=1.16;rig.updateMatrixWorld(true)
  const previous=renderer.getRenderTarget(),visible=car.root.visible
  car.root.visible=false
  try{
   const total=fresh?6:level>=4?2:1
   const reach=level>=4?195:135
   for(let j=0;j<total;j++){
    const i=order[face];face=(face+1)%6
    const camera=rig.children[i]
    ground.view(camera,true,reach)
    rt.texture.mipmapsAutoUpdate=j===total-1
    renderer.setRenderTarget(rt,i);renderer.render(scene,camera)
    frames++
   }
   local.value=rt.texture;blend.value=level>=4?.96:level>=3?.92:.68
  }finally{
   renderer.setRenderTarget(previous);car.root.visible=visible
  }
 }
 return {configure,draw,invalidate:()=>{last=-Infinity},frames:()=>frames}
}
