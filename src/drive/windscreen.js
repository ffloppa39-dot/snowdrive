import * as T from 'three'
import {mantle} from './mantle.js'
import {W,H} from './slab.mjs'
import {rng} from './pass.mjs'
import {wetGlass,beads as capacity} from './wetglass.mjs'
import {wiperRig} from './wiper-rig.js'
import {ice,refinedPane} from './ice.js'

// A bounded, windscreen-local height field. One instanced pass combines
// slush, individual drops and their thin trails before the lens sees them.
function deposits(particles){
 const map=new T.WebGLRenderTarget(1280,768,{depthBuffer:false,stencilBuffer:false,generateMipmaps:false})
 const random=rng(4009),size=128
 const grain=new T.DataTexture(Uint8Array.from({length:size*size*4},()=>random()*256),size,size)
 grain.wrapS=grain.wrapT=T.RepeatWrapping
 grain.magFilter=grain.minFilter=T.LinearFilter;grain.needsUpdate=true
 const shape=new T.PlaneGeometry(2,2),g=new T.InstancedBufferGeometry()
 const parcel=new T.InstancedBufferAttribute(new Float32Array(particles.length*4),4).setUsage(T.DynamicDrawUsage)
 const phase=new T.InstancedBufferAttribute(new Float32Array(particles.length*4),4).setUsage(T.DynamicDrawUsage)
 g.setIndex(shape.index);g.setAttribute('position',shape.attributes.position)
 g.setAttribute('parcel',parcel);g.setAttribute('phase',phase)
 const scene=new T.Scene(),eye=new T.Camera()
 const mesh=new T.Mesh(g,new T.ShaderMaterial({
  uniforms:{grain:{value:grain}},depthWrite:false,depthTest:false,
  transparent:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,blendEquation:T.MaxEquation,
  vertexShader:`
   attribute vec4 parcel,phase;
   varying vec2 point;
   varying vec3 state;
   void main(){
    float k=phase.x;
    point=position.xy*1.37;
    vec2 local=mat2(cos(k),sin(k),-sin(k),cos(k))*(point*parcel.zw);
    vec2 centre=parcel.xy+local;
    state=phase.yzw;
    gl_Position=vec4(centre*vec2(1.25,2.0833333)-vec2(0.,1.),0.,1.);
   }`,
  fragmentShader:`
   varying vec2 point;
   varying vec3 state;
   uniform sampler2D grain;
   void main(){
    vec2 off=vec2(state.x,fract(state.x*.617));
    vec2 p=point;
    vec3 n=texture2D(grain,p*.021+off).rgb-.5;
    float r2=dot(p,p);
    float snow=0.,fleck=0.;
    if(state.y>.001){
     vec3 detail=texture2D(grain,p*.091+off).rgb-.5;
     float sugar=texture2D(grain,p*.284+off).g-.5;
     float edge=.838-length(p)+.655*n.x+.33*n.y+.37*detail.r+.272*sugar;
     float chunks=smoothstep(-.084,.24,edge)*(.56+.56*n.b+.43*detail.g+.33*sugar+.19*edge);
     snow=state.y*chunks;
     fleck=state.y*smoothstep(-.05,.092,edge)*(.65+.52*detail.b+.65*sugar);
     r2+=.46*n.r+.125*detail.g;
    }else r2+=.063*n.g+p.y*abs(p.x)*.26;
    float water=state.z*max(0.,1.-r2)*.92;
    gl_FragColor=vec4(snow,water,fleck,1.);
   }`
 }))
 mesh.frustumCulled=false;scene.add(mesh)
 function draw(renderer,warm,solid){
  let i=0
  for(const p of particles){
   if(!p.life||p.age<0||p.width===0)continue
   parcel.setXYZW(i,p.u,p.v,p.width,p.height)
   const dendrite=solid&&p.crystal&&p.kind===1
   // A narrow meltwater meniscus forms at the base of a solid crystal.
   // Only its optical depth goes into this buffer. Ice has its own mesh.
   phase.setXYZW(i++,p.angle,p.seed,dendrite?0:p.flake,dendrite?p.wet*(1-.65*p.flake):p.wet)
  }
  if(!warm&&!i)return 0
  if(!i)parcel.setXYZW(0,0,0,0,0)
  g.instanceCount=Math.max(1,i)
  for(const attr of [parcel,phase]){
   attr.clearUpdateRanges();attr.addUpdateRange(0,g.instanceCount*4);attr.needsUpdate=true
  }
  const previous=renderer.getRenderTarget()
  renderer.setRenderTarget(map);renderer.render(scene,eye);renderer.setRenderTarget(previous)
  return i
 }
 return {draw,texture:map.texture,grain,resize:w=>map.setSize(w,w*.6)}
}
// Finish the thrown snow's arc at the exact wet spot on the windscreen.
// A few heavier fragments rise out of the bumper plume over the bonnet.
function flight(body,glass,rig,grain,night){
 const shape=new T.PlaneGeometry(2,2),g=new T.InstancedBufferGeometry()
 const landing=new T.Vector3()
 const spot=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage)
 const tilt=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage)
 g.setIndex(shape.index);g.setAttribute('position',shape.attributes.position)
 g.setAttribute('spot',spot);g.setAttribute('tilt',tilt)
 const mesh=new T.Mesh(g,new T.ShaderMaterial({
  uniforms:{night,grain:{value:grain}},transparent:true,depthWrite:false,
  vertexShader:`
   attribute vec4 spot;
   attribute vec3 tilt;
   varying vec2 q;
   varying float value;
   void main(){
    vec4 ctr=modelViewMatrix*vec4(spot.xyz,1.);
    vec2 p=position.xy;
    float a=tilt.x;
    q=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
    value=tilt.z;
    ctr.xy+=p*spot.w*vec2(1.,tilt.y);
    gl_Position=projectionMatrix*ctr;
   }`,
  fragmentShader:`
   varying vec2 q;
   varying float value;
   uniform float night;
   uniform sampler2D grain;
   void main(){
    vec2 graininess=texture2D(grain,.026*q+value).rg-.5;
    float d=length(q)+.31*graininess.g+.15*graininess.r;
    float a=1.-smoothstep(.34,.94,d);
    vec3 white=pow(max(vec3(.915,.937,.978)+.17*q.y+.14*graininess.g,vec3(0.)),vec3(2.2));
    if(night>.5)white*=vec3(.07,.12,.22);
    gl_FragColor=vec4(white,a*value);
   }`
 }))
 mesh.frustumCulled=false;mesh.renderOrder=5;body.add(mesh)
 return (warm,solid)=>{
  if(solid){mesh.visible=false;return}
  let n=0
  if(glass.active)for(const p of glass.pool){
   if(!p.life||p.age>=0||p.kind!==1)continue
   const f=1+p.age/p.flight,q=1-f
   rig.contact(p,landing)
   const rise=(4.905*p.flight*p.flight+.77+.37*Math.sin(p.seed))*f*q
   const x=p.fromX*q+landing.x*f
   const y=p.fromY*q+landing.y*f+rise
   const z=p.fromZ*q+landing.z*f+p.sx*q*.21
   spot.setXYZW(n,x,y,z,p.r*(.46+.41*p.flow))
   tilt.setXYZ(n++,p.spin+f*4.41,1.16-f*.38,.75+.24*p.flow)
  }
  g.instanceCount=warm?Math.max(1,n):n;mesh.visible=warm||n>0
  if(n)for(const attr of [spot,tilt]){
   attr.clearUpdateRanges();attr.addUpdateRange(0,n*attr.itemSize);attr.needsUpdate=true
  }
 }
}
const glassVertex=`
 varying vec2 st;
 void main(){
  vec2 p=position.xy+vec2(.5835,-.882);
  st=vec2(.5-position.z*.625,dot(p,vec2(.923,.385))/.96);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`
const snowVertex=`
 varying vec2 st;
 varying vec3 local;
 uniform sampler2D film,blanket;
 uniform float inside,solid;
 void main(){
  vec2 p=position.xy+vec2(.5835,-.882);
  st=vec2(.5-position.z*.625,dot(p,vec2(.923,.385))/.96);
  local=position;
  if(solid>.5){
   float thickness=.028*texture2D(film,st).r+.116*texture2D(blanket,st).r;
   // The driver sees the compressed underside. The exterior shell rises
   // above the glass and blends into the snow already piled on the bonnet.
   local+=vec3(-.385,.923,position.z*.28)*thickness*mix(.82,.18,inside);
  }
  gl_Position=projectionMatrix*modelViewMatrix*vec4(local,1.);
 }`
const slush=`
 varying vec2 st;
 varying vec3 local;
 uniform sampler2D film,blanket,grain;
 uniform float inside,solid,night;
 void main(){
  vec3 p=texture2D(film,st).rgb;
  vec4 layer=texture2D(blanket,st);
  if(max(max(p.x,p.z),layer.r)<.009)discard;
  vec2 d=vec2(.00156,.0026);
  float l=texture2D(film,st-vec2(d.x,0.)).r;
  float r=texture2D(film,st+vec2(d.x,0.)).r;
  float b=texture2D(film,st-vec2(0.,d.y)).r;
  float t=texture2D(film,st+vec2(0.,d.y)).r;
  float a=smoothstep(.04,.692,p.r+.28*p.b)*.979;
  float crystal=smoothstep(.31,.87,p.b);
  float light=clamp(.46*(b-t)+.215*(r-l),-.44,.39);
  vec3 c=mix(vec3(.446,.499,.591),vec3(.921,.931,.966),smoothstep(.05,.885,p.r+.24*p.b));
  c+=light*vec3(.76,.72,.65)+crystal*.065;
  c+=.13*max(0.,p.b-p.r);
  a=max(a,.76*crystal);
  if(layer.r>.003){
   // Light is transmitted through a compacted layer from above.
   // Crystals break up the melting margin, not the view of the road.
   vec2 p=st*vec2(1.6,.96);
   vec3 lumps=texture2D(grain,p*.085).rgb-.5;
   vec3 small=texture2D(grain,p*.458+.014*lumps.rg).rgb-.5;
   vec3 dust=texture2D(grain,p*1.723+.009*small.gb).rgb-.5;
   vec2 cell=vec2(.007,.012);
   float h=layer.r+(.098*lumps.g+.056*small.b+.043*dust.r)*smoothstep(.0,.076,layer.r);
   vec2 slope=vec2(texture2D(blanket,st+vec2(cell.x,0.)).r-texture2D(blanket,st-vec2(cell.x,0.)).r,
     texture2D(blanket,st+vec2(0.,cell.y)).r-texture2D(blanket,st-vec2(0.,cell.y)).r);
   float fringe=1.-smoothstep(.026,.173,h);
   float granular=.093*lumps.x+.126*small.y+.098*dust.b;
   float sun=dot(slope,vec2(.29,-.45));
   float l=clamp(.925+.074*st.y-inside*(.033+.239*h)+sun+granular*(.88+fringe)-.17*fringe,.47,1.);
   vec3 ice=vec3(l-.045,l-.012,min(1.,l+.048));
   float cover=smoothstep(.007,.065,h);
   c=mix(c,ice,cover);
   a=max(a,cover);
  }
  if(solid>.5){
   vec3 n=normalize(cross(dFdx(local),dFdy(local)));
   float sun=abs(dot(n,normalize(vec3(-.38,.77,.34))));
   float wet=clamp(p.g+layer.g,0.,1.);
   float speck=texture2D(grain,st*vec2(6.1,3.66)).r;
   float sparkle=smoothstep(.86,.99,speck)*sun;
   float deep=smoothstep(.035,.63,layer.r);
   float fresh=smoothstep(.045,.79,p.r+.23*p.b);
   float undercut=clamp((t+l+r+b)*.25-p.r,.0,.42);
   vec3 rim=vec3(.083,.069,.051)*fresh+vec3(.31,.28,.24)*light-vec3(.147,.102,.08)*undercut;
   c=c*(.963+.054*sun)-vec3(.071,.039,.011)*deep*inside+.12*sparkle;
   c+=deep*rim+vec3(.006,.017,.03)*wet;
  }
  c=pow(max(c,vec3(0.)),vec3(2.2));
  if(night>.5)c*=vec3(.052,.092,.188)+.065*crystal;
  gl_FragColor=vec4(c,a);
 }`
function blanketMap(layer){
 const pixels=new Uint8Array(W*H*4),texture=new T.DataTexture(pixels,W,H)
 texture.magFilter=texture.minFilter=T.LinearFilter;texture.needsUpdate=true
 let last=-1
 return {texture,update(){
  if(last===layer.version)return
  last=layer.version
  for(let k=0;k<W*H;k++){
   pixels[4*k]=Math.min(255,Math.round(layer.depth[k]*1580))
   pixels[4*k+1]=Math.round(255*layer.wet[k])
   pixels[4*k+2]=Math.round(255*layer.crystals[k])
   pixels[4*k+3]=Math.round(255*layer.release[k])
  }
  texture.needsUpdate=true
 }}
}
// Keep RGB intact and write an optical height into the camera's spare
// alpha channel. Reset coverage first (conifers use alpha-to-coverage).
// Ordinary depth testing excludes the A pillars, dashboard and mirrors.
const heightBlend={blending:T.CustomBlending,blendSrc:T.ZeroFactor,blendDst:T.OneFactor,
 blendSrcAlpha:T.OneFactor,blendDstAlpha:T.ZeroFactor}

// Look through the inner face of the curved pane. Project the reflected
// viewing ray onto the padded dash and its recessed demister strip. Unlike
// the exterior sky reflection this one follows the driver's head.
function innerGlass(night){
 return new T.ShaderMaterial({
  uniforms:{night},transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
  vertexShader:`
   varying vec3 local,ray,surface;
   void main(){
    vec4 v=modelViewMatrix*vec4(position,1.);
    local=position;surface=normal;
    ray=(vec4(v.xyz,0.)*modelViewMatrix).xyz;
    gl_Position=projectionMatrix*v;
   }`,
  fragmentShader:`
   varying vec3 local,ray,surface;
   uniform float night;
   void main(){
    vec3 i=normalize(ray),n=normalize(surface),r=reflect(i,n);
    vec2 q=local.xz+r.xz*max(0.,local.y-.849)/max(.12,-r.y);
    float fresnel=pow(clamp(1.-abs(dot(i,n)),0.,1.),5.);
    float panel=smoothstep(-.63,-.43,q.x)*(1.-smoothstep(-.13,.025,q.x));
    float vent=(1.-smoothstep(.021,.034,abs(q.x+.445)))*(1.-smoothstep(.48,.54,abs(q.y)));
    vec2 offset=(q+vec2(.413,-.413))*vec2(80.,4.4);
    float bevel=exp2(-offset.x*offset.x);
    float hood=exp2(-offset.y*offset.y)*smoothstep(-.36,-.21,q.x);
    float light=panel*(1.-.73*vent+.26*bevel-.67*hood);
    vec3 reflected=mix(vec3(.086,.096,.12),vec3(.009,.014,.023),night)*(.21+.79*light);
    // Shade band and the ceramic dot fade around the mirror mount.
    float band=smoothstep(.076,.282,local.x);
    float edge=min(.283-local.x,length((local.xz-vec2(.235,0.))*vec2(.52,1.))-.084);
    vec2 dotUV=local.xz*215.;
    dotUV.y+=.5*mod(floor(dotUV.x),2.);
    float radius=.48*(1.-smoothstep(.005,.037,edge));
    float aa=clamp(fwidth(local.x)*105.,.052,.38);
    float dots=1.-smoothstep(radius-aa,radius+aa,length(fract(dotUV)-.5));
    float frit=max(1.-smoothstep(-.002,.006,edge),dots*smoothstep(0.,.16,radius));
    float opacity=clamp(.065+.42*fresnel+.23*band+.029*light,.065,.46);
    gl_FragColor=vec4(mix(reflected,vec3(.0017,.002,.003),frit),mix(opacity,.984,frit));
   }`
 })
}

export function windscreen(body,wheel,renderer,night,highBeam){
 const pane=body.children.find(o=>o.material?.name==='Glass')
 const outside=pane.material,inner=innerGlass(night)
 const glass=wetGlass(),rig=wiperRig(body,wheel,pane,glass,highBeam,night)
 const map=deposits(glass.pool),cover=blanketMap(glass.layer)
 const uniforms={night,film:{value:map.texture},grain:{value:map.grain},blanket:{value:cover.texture},inside:{value:0},solid:{value:0}}
 const pack=mantle(body,glass.layer,map.grain,night)
 const airborne=flight(body,glass,rig,map.grain,night)
 const material={uniforms,transparent:true,side:T.DoubleSide,forceSinglePass:true,depthWrite:false}
 const frost=new T.Mesh(pane.geometry,new T.ShaderMaterial({...material,vertexShader:snowVertex,fragmentShader:slush}))
 const frost3d=ice(body,rig,glass,map.grain,night)
 let refined,solid=false
 function configure(profile){
  if(profile.level>=3&&!solid)warm=true
  glass.catchSnow=solid=profile.level>=3
  uniforms.solid.value=+solid
  map.resize(profile.film)
  if(solid&&!refined)refined=refinedPane(pane.geometry)
  frost.geometry=solid?refined:pane.geometry
 }
 const clear=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  ...heightBlend,depthTest:false,depthWrite:false,transparent:true,
  vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:'void main(){gl_FragColor=vec4(1.);}'
 }))
 clear.frustumCulled=false
 const beads=new T.Mesh(pane.geometry,new T.ShaderMaterial({...material,...heightBlend,vertexShader:glassVertex,
  fragmentShader:`
   varying vec2 st;
   uniform sampler2D film,blanket,grain;
   void main(){
    vec3 p=texture2D(film,st).rgb;
    vec4 h=texture2D(blanket,st);
    vec2 q=st*vec2(1.6,.96);
    float run=texture2D(grain,q*vec2(.94,.122)+h.g*.008).r;
    float drips=texture2D(grain,q*vec2(2.63,.42)+run*.016).g;
    float sheet=h.g*(.116+.105*run+.18*smoothstep(.61,.88,drips)*run);
    float wet=max(sheet,p.g)*(1.-smoothstep(.019,.36,p.r+p.b*.18))*(1.-smoothstep(.0,.059,h.r));
    gl_FragColor=vec4(0.,0.,0.,1.-wet);
   }`
 }))
 frost.renderOrder=7;clear.renderOrder=8;beads.renderOrder=9
 body.add(frost,clear,beads)
 const view=new T.Vector3()
 let warm=true,count=0
 function draw(camera,inside,time){
  pane.material=inside?inner:outside
  pack.draw(inside,time,warm)
  uniforms.inside.value=+inside
  rig.move();airborne(warm,solid)
  let show=inside
  const active=glass.active||glass.layer.active
  if(!inside&&active){
   body.worldToLocal(view.copy(camera.position))
   show=.923*(view.y-.882)-.385*(view.x+.5835)>-.19
  }
  if(warm||show&&active){
   cover.update()
   count=map.draw(renderer,warm||glass.layer.active,solid)
   if(glass.layer.active)count=Math.max(1,count)
  }else count=0
  frost3d.draw(solid,show,warm)
  frost.visible=clear.visible=beads.visible=warm||count>0
  warm=false
  return count
 }
 return {glass,draw,pack,configure,hit:rig.hit,read:camera=>({...glass.read(),count,ice:frost3d.read(),shell:solid?frost.geometry.index.count/3:0,body:pack.read(),button:rig.inspect(camera),beam:rig.beam(camera)})}
}
