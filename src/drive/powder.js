import * as T from 'three'
import {clamp,spinStrength} from './physics.mjs'
import {axleX,halfTrack,tyreWidth} from '../car/kinematics.mjs'
import {project,rng} from './pass.mjs'
import {beams} from './light.js'
// Each wheel leaves its own continuous strip. Store only the last few
// hundred metres of travel, uploading just the changed region each frame.
function tracks(scene,light){
 const rows=1536,capacity=rows*4
 const geo=new T.BufferGeometry(),idx=[]
 const p=new T.BufferAttribute(new Float32Array(capacity*12),3).setUsage(T.DynamicDrawUsage)
 const uv=new T.BufferAttribute(new Float32Array(capacity*16),4).setUsage(T.DynamicDrawUsage)
 for(let i=0;i<capacity;i++){const j=i*4;idx.push(j,j+1,j+2,j+2,j+1,j+3)}
 geo.setAttribute('position',p);geo.setAttribute('imprint',uv);geo.setIndex(idx);geo.setDrawRange(0,0)
 const end={value:0}
 const mesh=new T.Mesh(geo,new T.ShaderMaterial({
  uniforms:{...light,end,grain:{value:meshNoise()}},transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true,
  polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  vertexShader:`
   attribute vec4 imprint;
   varying vec3 w;
   varying vec4 v;varying float range;
   void main(){
    w=position;v=imprint;range=length(position-cameraPosition);
    gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
   }`,
  fragmentShader:beams+`
   varying vec3 w;
   varying vec4 v;varying float range;
   uniform float end;uniform sampler2D grain;
   void main(){
    vec2 coords=vec2(v.x*.43,v.y*.7);
    float grit=texture2D(grain,coords).r-.5;
    float lumps=texture2D(grain,coords*.104).r-.5;
    float side=v.x,across=abs(side+grit*.096+lumps*.089);
    float u=v.y*11.3+grit*.18;
    float cut=abs(fract(u+across*.81-.14*side)-.5);
    float line=abs(fract(side*2.67+.5)-.5);
    float fine=1.-smoothstep(.11,.52,fwidth(u));
    float lug=smoothstep(.079,.18,cut)*smoothstep(.058,.15,line);
    float ridge=smoothstep(.70,.86,across);
    float irregular=sin(u*.921+sin(2.4*u))*.04;
    float edge=1.-smoothstep(.86+irregular,1.,across);
    float press=.122+.042*across+v.z*.117+fine*(lug-.52)*.137*(1.-v.z*.8);
    press*=1.+.34*lumps+.64*grit;
    float shadow=smoothstep(.62,.81,across)*(1.-ridge);
    float opacity=edge*press*(1.-smoothstep(48.,146.,range))*(1.-smoothstep(245.,317.,end-v.w));
    vec3 c=toLinear(mix(vec3(.371,.409,.473)-shadow*.142,vec3(.997,1.,1.),ridge));
    if(night>.5){
     c*=vec3(.028,.055,.118)+reflectedGold(w)+lamps(w)*.88;
     opacity*=1.42;
    }else c*=vec3(.92,.96,1.02);
    gl_FragColor=vec4(c,opacity);
   }`
 }))
 mesh.frustumCulled=false;mesh.renderOrder=1;scene.add(mesh)
 const wheels=Array.from({length:4},()=>({x:0,z:0,l:0,r:0,y1:0,y2:0,a:0,b:0,path:0,power:0}))
 const out={}
 let index=0,lastX=0,lastZ=0,len=0,span=0,filled=0,dirty=0
 function sample(s,slide,spin){
  const dist=Math.hypot(s.x-lastX,s.z-lastZ)
  const first=!span
  if(!first&&dist<.237)return
  const yaw=s.yaw,cx=Math.cos(yaw),sn=Math.sin(yaw)
  const press=.61*slide+.28*s.soft+.27*Number(s.hand)
  for(let j=0;j<4;j++){
   const wheel=wheels[j],axle=j<2?0:1,forward=-axleX[axle],side=(j%2?1:-1)*halfTrack[axle]
   const x=s.x+forward*sn+side*cx,z=s.z-forward*cx+side*sn
   const scuff=axle?spin:0,grip=clamp(press+.8*scuff)
   const w=.631*tyreWidth[axle]+.073*slide+.028*scuff
   const dx=x-wheel.x,dz=z-wheel.z,d=Math.hypot(dx,dz)
   const dir=dx*sn-dz*cx<0?-1:1
   const a=first||d<.04?cx:-dz*dir/d,b=first||d<.04?sn:dx*dir/d
   const left=x-a*w,right=x+a*w,za=z-b*w,zb=z+b*w
   const y1=project(left,za,s.road.d,out).ground+.007
   const y2=project(right,zb,s.road.d,out).ground+.007
   if(!first){
    const i=4*index,prior=wheel.path
    wheel.path+=d*dir
    p.setXYZ(i,wheel.l,wheel.y1,wheel.a);p.setXYZ(i+1,wheel.r,wheel.y2,wheel.b)
    p.setXYZ(i+2,left,y1,za);p.setXYZ(i+3,right,y2,zb)
    uv.setXYZW(i,-1,prior,wheel.power,len);uv.setXYZW(i+1,1,prior,wheel.power,len)
    uv.setXYZW(i+2,-1,wheel.path,grip,len+dist);uv.setXYZW(i+3,1,wheel.path,grip,len+dist)
    index=(index+1)%capacity
    dirty++
   }
   wheel.x=x;wheel.z=z;wheel.l=left;wheel.r=right;wheel.y1=y1;wheel.y2=y2
   wheel.a=za;wheel.b=zb;wheel.power=grip
  }
  if(!first){len+=dist;filled=Math.min(capacity,filled+4)}
  span=1;lastX=s.x;lastZ=s.z
 }
 function draw(){
  if(!dirty)return
  for(const attr of [p,uv]){
   const stride=attr.itemSize*4
   const from=index-dirty
   attr.clearUpdateRanges()
   if(from<0)attr.addUpdateRange((capacity+from)*stride,-from*stride)
   if(index>0)attr.addUpdateRange(Math.max(0,from)*stride,Math.min(dirty,index)*stride)
   attr.needsUpdate=true
  }
  geo.setDrawRange(0,filled*6);end.value=len;dirty=0
 }
 function reset(keep){
  // Break all four ribbons at a restart without drawing a line from
  // the old vehicle position. Existing tracks still age by distance.
  span=lastX=lastZ=0
  if(!keep){
   index=len=filled=dirty=0;end.value=0
   geo.setDrawRange(0,0)
  }
  for(const w of wheels)w.path=0
 }
 return {sample,draw,reset,info:()=>({strips:filled,metres:len,capacity})}
}
export function powder(scene,body,light){
 const toBody=new T.Matrix4()
 const trail=tracks(scene,light)
 const count=960,particles=Array.from({length:count},()=>({life:0})),g=new T.InstancedBufferGeometry()
 const shape=new T.PlaneGeometry(1,1)
 g.setIndex(shape.index);g.setAttribute('position',shape.attributes.position);g.setAttribute('uv',shape.attributes.uv)
 const state=new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage)
 const params=new T.InstancedBufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage)
 g.setAttribute('state',state);g.setAttribute('params',params)
 const cloud=new T.Mesh(g,new T.ShaderMaterial({
  transparent:true,depthWrite:false,uniforms:{...light,grain:{value:meshNoise()},toBody:{value:toBody}},
  vertexShader:beams+`
   varying vec3 illumination;
   uniform mat4 toBody;varying vec3 local;
   attribute vec4 state;attribute vec3 params;varying vec2 v;varying float alpha;varying float shade;
   void main(){
    vec4 ctr=viewMatrix*vec4(state.xyz,1.);
    illumination=night>.5?vec3(.048,.086,.162)+lamps(state.xyz)*1.55+reflectedGold(state.xyz):vec3(.95,.97,1.)+lamps(state.xyz)*.55;
    vec3 offset=vec3((uv-.5)*state.w,0.)*mat3(viewMatrix);
    local=(toBody*vec4(state.xyz+offset,1.)).xyz;
    ctr.xy+=position.xy*state.w;
    float a=params.y;
    v=mat2(cos(a),sin(a),-sin(a),cos(a))*(uv-.5);
    alpha=params.x*(1.-smoothstep(-.95,-.08,ctr.z));shade=params.z;
    gl_Position=projectionMatrix*ctr;
   }`,
  fragmentShader:`
   varying vec3 local;
   varying vec3 illumination;
   uniform sampler2D grain;varying vec2 v;varying float alpha;varying float shade;
   void main(){
    float t=texture2D(grain,v+.5).r;
    float d=length(v);
    float a=1.-smoothstep(.025,.39+t*.104,d);
    vec3 white=mix(vec3(.673,.71,.788),vec3(1.),abs(shade));
    if(shade<0.){
     a=1.-smoothstep(.228+t*.135,.363+t*.116,d);
     white+=.22*v.y+.084*t;
    }
    white=pow(max(white,vec3(0.)),vec3(2.2));
    // A wide billow can straddle a side window in a slide, even when
    // its centre is outside. Clip the quad per fragment in body space.
    float front=-.385*(local.x+.5835)+.923*(local.y-.882)-.034;
    float side=abs(local.z)-.838+.36*max(0.,local.y-.88);
    float shell=max(max(side,front),max(local.y-1.242,abs(local.x-.59)-1.17));
    gl_FragColor=vec4(white*illumination,alpha*a*(.71+t*.61)*smoothstep(.0,.086,shell));
   }`
 }))
 cloud.onBeforeRender=()=>toBody.copy(body.matrixWorld).invert()
 cloud.renderOrder=4;cloud.frustumCulled=false;scene.add(cloud)
 let warm=false,cursor=0,emission=0,burst=0,ejected=0,r=rng(986),maxCount=0,density=1
 function sample(s,dt){
  const speed=Math.abs(s.speed),cx=Math.cos(s.yaw),sn=Math.sin(s.yaw)
  const slip=clamp(Math.abs(s.slip)*1.5+(s.hand?.45:0))
  const spin=spinStrength(s)
  // A sustained launch pulls up a pair of low, shaded powder plumes.
  // Keep the ordinary rolling spray and bank impacts independent.
  const plume=clamp(1.6*spin)*clamp(s.breakaway*4)
  trail.sample(s,slip,spin)
  const soft=clamp(s.soft+.88*s.hit),turbulence=clamp(.83*slip+.68*soft+.43*s.dig+.47*spin)
  emission+=density*dt*Math.min(350,speed*(2.8+10.5*slip+8.8*soft)+11*s.hit+96*s.dig+190*spin+40*plume)
  while(emission>=1){
   emission--
   const side=soft>.3&&r()<.62?Math.sign(s.road.h):cursor%2?-1:1,pt=particles[cursor]
   cursor=(cursor+1)%count
   const near=spin<.05&&s.dig<.13&&(soft>.1&&r()<.31||s.speed<0)
   const z=near?-1.36:1.49+r()*.25,h=side*(.858+r()*.174-.08*spin)
   const lateral=side*(.42+r()*(1.09+soft*1.66))*(1-.3*plume)+s.slip*speed*.31
   const kick=(s.speed<0?-1:1)*(.54+r()*1.75+2.4*turbulence+2.6*spin)
   pt.x=s.x-z*sn+h*cx;pt.z=s.z+z*cx+h*sn
   pt.y=s.y+s.bank*h-s.grade*z+.028+r()*.124
   pt.vx=lateral*cx-kick*sn;pt.vz=lateral*sn+kick*cx
   pt.vy=.19+r()*(.93+2.48*turbulence+.38*plume)-s.grade*kick
   // Spinning on a packed bed kicks out fine grains in a low fan.
   // Keep the larger, slower clumps for ploughing through soft banks.
   const chunk=r()<.24+.19*spin&&turbulence>.18
   pt.gravity=chunk?8.9:.34
   pt.life=pt.total=chunk?.32+r()*.28:.441+r()*.52+.375*turbulence+.21*plume
   pt.size=chunk?(.031+r()*.112)*(1-.75*spin):(.285+r()*.69+turbulence*1.099)*(1-.21*spin+.2*plume)
   pt.alpha=clamp(speed/8+.21*s.hit+.8*s.dig+.67*spin)*(chunk?.97:.266+turbulence*.32+.1*plume)
   const light=r()
   pt.shade=chunk?-.21-light*.78:light*(1-.88*plume*(1-light));pt.angle=r()*6
  }
  // The displacement centroid follows the bumper in forward and reverse
  // and moves along the flank in a slide. A previously cut channel makes
  // no fresh burst. Share the bounded wheel-spray pool even at full speed.
  burst+=density*Math.min(5,s.removed*71)
  while(burst>=1){
   burst--;ejected++
   const pt=particles[cursor];cursor=(cursor+1)%count
   const chunk=r()<.59,f=clamp(speed/17),dir=s.speed<0?-1:1
   const bias=(s.scatterX-s.x)*cx+(s.scatterZ-s.z)*sn
   const offset=(r()-.5)*1.06,side=bias+offset>0?1:-1
   const l=side*(.96+(.89+f)*r()*3.68)+s.slip*speed*.27
   const forward=dir*(.8+.56*Math.min(21,speed))*(.3+.94*r())
   const skew=(r()-.5)*.43
   pt.x=s.scatterX+offset*cx+skew*sn;pt.z=s.scatterZ+offset*sn-skew*cx
   pt.y=s.scatterY+.052+.18*r()
   pt.vx=l*cx+forward*sn;pt.vz=l*sn-forward*cx
   pt.vy=.95+(.69+f)*(chunk?4.64:2.19)*r()+forward*s.grade
   pt.life=pt.total=chunk?.45+.37*r():.56+.74*r()
   pt.gravity=chunk?9.81:.93
   pt.size=chunk?.036+r()**2*.133:.43+r()*1.14
   pt.alpha=chunk?.99:.46+.35*r()
   pt.shade=chunk?-.19-r()*.8:.21+.78*r();pt.angle=r()*6
  }
  for(let i=0;i<count;i++){
   const pt=particles[i];if(pt.life<=0)continue
   pt.life-=dt;pt.x+=pt.vx*dt;pt.z+=pt.vz*dt;pt.y+=pt.vy*dt
   pt.vy=pt.vy*(1-dt*1.41)-pt.gravity*dt;pt.vx*=1-dt*1.67;pt.vz*=1-dt*1.67
  }
 }
 function draw(){
  trail.draw()
  let i=0
  for(const pt of particles)if(pt.life>0){
   const f=pt.life/pt.total
   state.setXYZW(i,pt.x,pt.y,pt.z,pt.size*(pt.shade<0?1.26:2.65-f*2.39))
   params.setXYZ(i++,pt.alpha*f*(pt.shade<0?1:f),pt.angle+f,pt.shade)
  }
  // Touch the zero-area particle program on the loading frame.
  g.instanceCount=warm?i:Math.max(1,i);cloud.visible=i>0||!warm;warm=true
  if(i)state.needsUpdate=params.needsUpdate=true
  maxCount=Math.max(maxCount,i)
 }
 function reset(keep){
  trail.reset(keep);cursor=emission=burst=ejected=maxCount=0;r=rng(986)
  for(const pt of particles)pt.life=0
 }
 return {sample,draw,reset,configure(profile){density=profile.spray},info:()=>({...trail.info(),particles:g.instanceCount,peak:maxCount,ejected})}
}
function meshNoise(){
 const data=new Uint8Array(64*64),r=rng(8361)
 for(let j=0;j<data.length;j++)data[j]=r()*255
 const t=new T.DataTexture(data,64,64,T.RedFormat)
 t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true;return t
}
