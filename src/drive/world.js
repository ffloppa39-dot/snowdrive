import * as T from 'three'
import {north,horizon,skyVertex,moon,sunPos} from './light.js'
import {decodeLand,mountains} from './land.js'
import {roadway} from './roadway.js'
import {scenery} from './scenery.js'

export function canvas(w,h,draw){
 const c=document.createElement('canvas');c.width=w;c.height=h
 const g=c.getContext('2d');g.scale(w,h);draw(g)
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t
}

// Synthesize true 32-bit Float HDR equirectangular IBL maps (Day & Night)
// combining the Valais alpine horizon, treeline silhouettes, snow bounce,
// and an unbounded physical HDR solar / lunar disc for crisp clearcoat highlights.
function buildHDREnvironments(renderer,alps,fir){
 const W=512,H=256
 const base=document.createElement('canvas');base.width=W;base.height=H
 const g=base.getContext('2d');g.scale(W,H)
 g.fillStyle='#9aaacc';g.fillRect(0,0,1,1)
 const img=alps.image
 for(let x=0;x<W;x++){
  const u=(1.25+north/(Math.PI*2)-x/W+1)%1
  g.drawImage(img,u*img.width,0,Math.max(1,img.width/W),img.height,x/W,.4005,1/W,.158)
 }
 g.fillStyle='#6280ad';g.fillRect(0,0,1,.401)
 g.fillStyle='#17234424';g.fillRect(0,0,1,.511)
 const gr=g.createLinearGradient(0,.49,0,.97)
 gr.addColorStop(0,'#c6d2ea');gr.addColorStop(.18,'#8c9fbd');gr.addColorStop(1,'#425270')
 g.fillStyle=gr;g.fillRect(0,.492,1,.508)
 for(let j=0;j<162;j++){
  const h=(.017+.071*Math.abs(Math.sin(34.16*j)))*(.57+.43*Math.cos(j*.126))
  g.globalAlpha=.65+.21*Math.cos(j*.27)
  g.drawImage(fir.image,(j%4)*512,(j%8<4?0:1024),512,1024,j/162-.009,.515-h,h*.29,h)
 }
 const pixels=base.getContext('2d').getImageData(0,0,W,H).data
 const sunDir=new T.Vector3(...sunPos).normalize()
 const moonDir=new T.Vector3(...moon).normalize()
 const dayBuf=new Float32Array(W*H*4)
 const nightBuf=new Float32Array(W*H*4)
 const dir=new T.Vector3()

 for(let y=0;y<H;y++){
  const theta=(y+.5)/H*Math.PI
  const sinT=Math.sin(theta),cosT=Math.cos(theta)
  for(let x=0;x<W;x++){
   const phi=(x+.5)/W*Math.PI*2
   // Three.js EquirectangularReflectionMapping convention
   dir.set(-sinT*Math.cos(phi),cosT,sinT*Math.sin(phi)).normalize()
   const idx=(y*W+x)*4
   const r=Math.pow(pixels[idx]/255,2.2)
   const gg=Math.pow(pixels[idx+1]/255,2.2)
   const b=Math.pow(pixels[idx+2]/255,2.2)

   // Day HDR radiance: physical sky gradient + sunlit mountain ridge + 42-nit solar disc
   let dr=r,dg=gg,db=b
   if(dir.y>0.02){
    const zen=Math.min(1,dir.y*1.25)
    dr=dr*(1-zen*.55)+.14*zen;dg=dg*(1-zen*.42)+.27*zen;db=db*(1-zen*.25)+.62*zen
   }
   const sDot=Math.max(0,dir.dot(sunDir))
   const sAng2=Math.max(0,2-2*sDot)
   const corona=Math.pow(sDot,7)*.65+Math.exp(-sAng2*22)*2.8
   const sunCore=dir.y>-.02?Math.exp(-sAng2*420)*42:0
   dr+=corona*1.0+sunCore*1.0
   dg+=corona*.72+sunCore*.90
   db+=corona*.44+sunCore*.74
   // Sunlit snowpeaks boost around horizon band
   if(Math.abs(dir.y)<.19&&r>.52){
    const pk=(r-.52)*2.1
    dr+=pk*.85;dg+=pk*.76;db+=pk*.66
   }
   dayBuf[idx]=dr;dayBuf[idx+1]=dg;dayBuf[idx+2]=db;dayBuf[idx+3]=1

   // Match the visible moon and keep its broad halo out of the hood reflection.
   const lum=.299*r+.587*gg+.114*b
   let nr=lum*.015,ng=lum*.018,nb=lum*.023
   if(dir.y>0){
    const skyT=Math.min(1,dir.y*1.4)
    nr=nr*(1-skyT)+.009*(1-skyT)+.003
    ng=ng*(1-skyT)+.011*(1-skyT)+.004
    nb=nb*(1-skyT)+.014*(1-skyT)+.006
   }else{
    nr*=.85;ng*=.92;nb*=1.05
   }
   const mDot=Math.max(0,dir.dot(moonDir))
   const mAng2=Math.max(0,2-2*mDot)
   const mHalo=.005*Math.exp(-mAng2*19)+.016*Math.exp(-Math.sqrt(mAng2)*18)
    +.037*Math.exp(-mAng2*936)+.048*Math.exp(-mAng2*8600)
   nr+=mHalo*.76;ng+=mHalo*.88;nb+=mHalo*1.0
   nightBuf[idx]=nr;nightBuf[idx+1]=ng;nightBuf[idx+2]=nb;nightBuf[idx+3]=1
  }
 }

 const pm=new T.PMREMGenerator(renderer)
 pm.compileEquirectangularShader()
 const makePMREM=buf=>{
  const tex=new T.DataTexture(buf,W,H,T.RGBAFormat,T.FloatType)
  tex.mapping=T.EquirectangularReflectionMapping
  tex.colorSpace=T.LinearSRGBColorSpace
  tex.magFilter=tex.minFilter=T.LinearFilter
  tex.needsUpdate=true
  const env=pm.fromEquirectangular(tex).texture
  tex.dispose()
  return env
 }
 const dayEnv=makePMREM(dayBuf)
 const nightEnv=makePMREM(nightBuf)
 pm.dispose()
 return {dayEnv,nightEnv}
}

function lighting(scene,renderer,alps,fir){
 const envs=buildHDREnvironments(renderer,alps,fir)
 scene.environment=envs.dayEnv
 scene.environmentIntensity=1.12
 const fill=new T.HemisphereLight(0xfff5ff,0xc8d8f0,.62);scene.add(fill)
 const sun=new T.DirectionalLight(0xffc299,2.45);sun.position.set(...sunPos);scene.add(sun)
 return {sun,fill,...envs}
}

export async function world(scene,renderer,light,onProgress){
 const loader=new T.TextureLoader()
 const urls=['./assets/valais.jpg','./assets/snow.jpg','./assets/spruce.webp','./assets/chalk.jpg','./assets/skyline.png','./assets/windpack.webp','./assets/boughs.webp']
 let done=0
 const bump=()=>{done++;onProgress?.(done/(urls.length+1))}
 const [alps,crystal,fir,rockmap,skyline,windpack,boughs,land]=await Promise.all([
  ...urls.map(u=>loader.loadAsync(u).then(t=>{bump();return t})),
  decodeLand('./assets/relief.bin.gz').then(l=>{bump();return l})
 ])
 for(const t of [alps,crystal,rockmap,windpack])t.wrapS=T.RepeatWrapping
 crystal.wrapT=rockmap.wrapT=windpack.wrapT=T.RepeatWrapping
 crystal.anisotropy=4
 alps.generateMipmaps=false;alps.minFilter=T.LinearFilter
 skyline.wrapS=T.RepeatWrapping;skyline.generateMipmaps=false;skyline.minFilter=T.LinearFilter
 const uniforms={...light,alps:{value:alps},skyline:{value:skyline},crystal:{value:crystal},fir:{value:fir},rockmap:{value:rockmap},windpack:{value:windpack},boughs:{value:boughs},
  carPos:{value:new T.Vector3()},carDir:{value:new T.Vector4()},stopLight:{value:0},visibility:{value:455},
  level:{value:1},shadeMap:{value:null},sunClip:{value:new T.Matrix4()}}
 const sky=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  uniforms,depthWrite:false,vertexShader:skyVertex,
  fragmentShader:horizon+'varying vec3 ray; void main(){gl_FragColor=vec4(sunset(normalize(ray)),1.);}'
 }))
 sky.renderOrder=99;sky.frustumCulled=false;scene.add(sky)
 const {sun,fill,dayEnv,nightEnv}=lighting(scene,renderer,alps,fir)
 const terrain=mountains(scene,land,uniforms)
 const region=[]
 const add=(mesh,p,span,range,mirrorRange=Math.min(range,155))=>{
  scene.add(mesh)
  region.push({mesh,x:p.x,z:p.z,range,span:.5*span,near:mirrorRange})
 }
 const updateSnow=roadway(land,uniforms,add)
 const detail=scenery(scene,uniforms,add,land)
 function move(s){
  uniforms.carPos.value.set(s.x,s.y,s.z)
  uniforms.carDir.value.set(Math.sin(s.yaw),Math.cos(s.yaw),s.grade,s.bank)
  uniforms.stopLight.value=s.brake||s.hand?1.28:.32
  updateSnow();detail(s)
 }
 function configure(profile){
  uniforms.level.value=profile.level
  terrain.profile=profile
  const night=!!light.night.value
  scene.environment=night?nightEnv:dayEnv
  scene.environmentIntensity=night?.95:1.14
  fill.color.set(night?0xbecadb:0xfff4ff)
  fill.groundColor.set(night?0x72829a:0xc8d8f0)
  fill.intensity=night?.052:.62
  sun.color.set(night?0xd3def1:0xffc299)
  sun.intensity=night?.055:([1.55,1.65,1.95,2.38,2.68][profile.level]??2.38)
  if(night)sun.position.set(...moon)
  else sun.position.set(...sunPos)
  const filter=Math.min(profile.filter,renderer.capabilities.getMaxAnisotropy())
  for(const t of [crystal,rockmap,fir,windpack,boughs])if(t.anisotropy!==filter){t.anisotropy=filter;t.needsUpdate=true}
 }
 function view(camera,mirror=false,limit){
  terrain(camera,mirror,limit)
  const {x,z}=camera.position
  for(const c of region){
   const dx=c.x-x,dz=c.z-z
   const r=(mirror?Math.min(c.near,uniforms.visibility.value):c.range*terrain.profile.reach/455)+c.span
   c.mesh.visible=(!c.mesh.userData.nightOnly||!!light.night.value)&&dx*dx+dz*dz<r*r
  }
 }
 return {move,view,configure,terrain,read:land.read,sun,uniforms,region}
}
