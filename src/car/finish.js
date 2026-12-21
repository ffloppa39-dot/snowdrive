import * as T from 'three'

// Fade each lens separately when it disappears round the rear quarter.
export function tailBloom(parent,map,extra=0){
 const view=new T.Vector3(),ray=new T.Vector3()
 const lamps=[-.768,-.600,.600,.768].map(z=>{
  const outer=Math.abs(z)>.7
  const dot=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,
   toneMapped:false,blending:T.AdditiveBlending}))
  dot.position.set((outer?2.211:2.257)+extra,.799,z)
  dot.renderOrder=3;parent.add(dot)
  return {dot,normal:new T.Vector3(1,-.021,Math.sign(z)*(outer?.246:.117)).normalize()}
 })
 return (camera,intensity,size)=>{
  if(intensity)parent.worldToLocal(view.copy(camera.position))
  for(const {dot,normal} of lamps){
   const facing=intensity?ray.subVectors(view,dot.position).normalize().dot(normal):0
   const amount=T.MathUtils.smoothstep(facing,.43,.91)
   dot.visible=amount>0
   dot.material.opacity=intensity*amount
   dot.scale.setScalar(size*(.67+.33*amount))
  }
 }
}

// Automotive showcase PBR finish for Ferrari 812 Superfast:
// Full IOR 1.52 wet clearcoat with subtle coachbuilt orange-peel micro-normal
// and 3D cellular metallic micro-flakes, crisp Fresnel glazing, forged alloy & rotors,
// and real cockpit shadow reception.
export function finish(car,studio=false){
 const mats={},windows=[]
 const windowStrength={Glass:.185,Tint:.275,Backlight:.285}
 const cluster=['DialFace','GearFace','InfoL','InfoR']
 const cabin=car.getObjectByName('Cabin'),wheel=car.getObjectByName('SteeringWheel'),hand=car.getObjectByName('TachNeedle')
 const done=new Set()
 car.traverse(mesh=>{
  if(!mesh.isMesh)return
  let m=mesh.material
  const name=m.name
  const interior=[cabin,wheel,hand].includes(mesh.parent)
  // Enable real-time cockpit & self-shadows from A-pillars, roof and steering wheel
  if(interior){
   mesh.receiveShadow=true
   if(mesh.parent===wheel)mesh.castShadow=true
  }else if(['Nero','Carbon','Mirror','Seam','Edge','Seal'].includes(name)){
   mesh.castShadow=true
   mesh.receiveShadow=true
  }
  if(interior&&!cluster.includes(name)){
   mesh.material=m=m.clone()
   m.envMapIntensity=studio?.72:.56
   if(mesh.parent===cabin&&name!=='Mirror'){
    m.onBeforeCompile=shader=>{
     shader.vertexShader='varying float cabinLight;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n cabinLight=.22+.78*smoothstep(.24,.936,position.y);')
     shader.fragmentShader='varying float cabinLight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',
       'outgoingLight *= cabinLight;\n#include <opaque_fragment>')
    }
   }
  }
  if(!mats[name]||!interior)mats[name]=m
  if(done.has(m))return
  done.add(m)
  if(name in windowStrength){
   m.transparent=true;m.depthWrite=false;m.side=T.DoubleSide;m.forceSinglePass=true
   m.metalness=.18;m.roughness=.036;m.envMapIntensity=studio?1.25:1.82
   if('ior' in m)m.ior=1.52
   if('specularIntensity' in m)m.specularIntensity=1.0
   m.color.set(name==='Glass'?0x8ba8be:name==='Tint'?0x486478:0x3f5b6e)
   m.opacity=windowStrength[name]
   windows.push(m)
   m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
     'float glassAngle = clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);\n'+
     'diffuseColor.a *= gl_FrontFacing ? (1.0+2.15*pow(1.-glassAngle,3.1)) : .26;\n'+
     'diffuseColor.a = min(.86,diffuseColor.a);\n#include <opaque_fragment>')
   }
  }
  if(name==='HeadlampGlass'){
   m.transparent=true;m.depthWrite=false;m.forceSinglePass=true
   m.roughness=.028;m.metalness=.12;m.envMapIntensity=1.85;m.opacity=studio?.16:.175
   if('ior' in m)m.ior=1.54
  }
  if(['Well','Occlusion','Seam','Gasket','Grille','Groove','Soot','Headliner','Hide','Cavallino'].includes(name)){
   m.envMapIntensity=name==='Cavallino'?1.45:.08
   m.metalness=name==='Cavallino'?.96:0
   m.roughness=name==='Cavallino'?.14:.86
   if('specularIntensity' in m&&name!=='Cavallino')m.specularIntensity=.05
  }
  if(name==='Nero'){
   // Deep Nero Daytona Metallic + 100% wet mirror-gloss clearcoat
   m.color.setRGB(.0055,.0066,.0096)
   m.metalness=.82;m.roughness=.225
   m.clearcoat=1.0;m.clearcoatRoughness=.032
   if('ior' in m)m.ior=1.52
   if('reflectivity' in m)m.reflectivity=.96
   m.envMapIntensity=studio?1.24:1.48
  }
  if(name==='Carbon'){
   m.roughness=.34;m.metalness=.25;m.envMapIntensity=.78
   if('clearcoat' in m){m.clearcoat=.82;m.clearcoatRoughness=.075}
  }
  if(name==='Rubber'){m.roughness=.76;m.envMapIntensity=.34}
  if(name==='Rotor'){
   m.color.set(m.map?0xd4d6de:0x666870);m.metalness=.78;m.roughness=.24;m.envMapIntensity=1.18
   if('anisotropy' in m)m.anisotropy=.68
  }
  if(name==='Alloy'){
   m.metalness=.92;m.roughness=.155;m.envMapIntensity=1.45
   if('clearcoat' in m){m.clearcoat=.65;m.clearcoatRoughness=.055}
  }
  if(name==='Chrome'){m.metalness=1.0;m.roughness=.042;m.envMapIntensity=1.62}
  if(name==='Exhaust'){m.metalness=.88;m.roughness=.19;m.envMapIntensity=.98}
  if(name==='Mirror'){m.metalness=1.0;m.roughness=.02;m.envMapIntensity=1.18}
  if(name==='Weave'||name==='Perforated')m.map.anisotropy=8

  if(m.vertexColors){
   const shade=m.onBeforeCompile
   const key=m.customProgramCacheKey()
   m.onBeforeCompile=(shader,renderer)=>{
    if(shade)shade.call(m,shader,renderer)
    shader.fragmentShader=shader.fragmentShader
     .replace('#include <color_fragment>','')
     .replace('#include <opaque_fragment>',
       'outgoingLight *= vColor.r * (.62 + .38 * vColor.r);\n#include <opaque_fragment>')
   }
   m.customProgramCacheKey=()=>key+'-baked'
  }
  if(name==='Nero'){
   // Inject 3D object-space metallic micro-flakes & subtle coachbuilt lacquer micro-peel
   const prev=m.onBeforeCompile,prevKey=m.customProgramCacheKey()
   m.onBeforeCompile=(shader,renderer)=>{
    if(prev)prev.call(m,shader,renderer)
    shader.vertexShader='varying vec3 vPaintPos;\n'+shader.vertexShader.replace(
     '#include <begin_vertex>',
     '#include <begin_vertex>\nvPaintPos=position;'
    )
    shader.fragmentShader=`
     varying vec3 vPaintPos;
     vec3 paintHash(vec3 p){
      p=fract(p*vec3(.1031,.1030,.0973));
      p+=dot(p,p.yxz+33.33);
      return fract((p.xxy+p.yxx)*p.zyx)-.5;
     }
    `+shader.fragmentShader.replace(
     '#include <normal_fragment_maps>',
     `#include <normal_fragment_maps>
      float paintDist=length(vViewPosition);
      if(paintDist<5.5){
       vec3 flake=paintHash(floor(vPaintPos*420.));
       normal=normalize(normal+flake*.038*(1.-smoothstep(1.2,5.5,paintDist)));
      }
     `
    ).replace(
     '#include <clearcoat_normal_fragment_maps>',
     `#include <clearcoat_normal_fragment_maps>
      #ifdef USE_CLEARCOAT
       float ccDist=length(vViewPosition);
       vec3 peel=vec3(
        sin(vPaintPos.x*21.+cos(vPaintPos.z*19.)),
        cos(vPaintPos.y*23.+sin(vPaintPos.x*17.)),
        sin(vPaintPos.z*22.+cos(vPaintPos.y*18.))
       )*.0024*(1.-smoothstep(2.5,14.,ccDist));
       clearcoatNormal=normalize(clearcoatNormal+peel);
      #endif
     `
    )
   }
   m.customProgramCacheKey=()=>prevKey+'-nero-flake'
  }
  if(cluster.includes(name)){
   mesh.material=m=new T.MeshBasicMaterial({map:m.map,side:T.DoubleSide,toneMapped:false})
   m.name=name;mats[name]=m
  }
 })
 const body=car.getObjectByName('Body')
 body.add(cabin,hand,wheel)
 const axis=new T.Vector3(1,.347,0).normalize(),spindle=new T.Vector3(1,.28,0).normalize()
 const led=Array.from('ABCDE',k=>mats['Shift'+k])
 function animate(steer,rpm){
  wheel.quaternion.setFromAxisAngle(axis,-steer*6.8)
  hand.quaternion.setFromAxisAngle(spindle,-rpm*.000471238898)
  led.forEach((v,i)=>{
   const lit=rpm>4900+i*802
   v.emissive.set(i<3?0xff3614:0x2ea0ff);v.emissiveIntensity=lit?4.2:0
   v.color.set(lit?0xffffff:0x23252d)
  })
 }
 function transmission(inside){
  for(const m of windows)m.opacity=inside?.038:windowStrength[m.name]
 }
 return {body,wheel,hand,animate,transmission,mats,cabin}
}
