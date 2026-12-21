// Cold, cohesive snow breaks into tumbling pieces when it slips over
// a fender or off a loaded front lip. Bounded pool, true 3D silhouettes.
import * as T from 'three'
import {heightAt} from './snowfield.mjs'
import {exposure,shoulder,ledgeFall} from './ledges.mjs'
import {rng,project} from './pass.mjs'
import {clamp} from './physics.mjs'
export function chunks(body,night){
 const capacity=112
 const pool=Array.from({length:capacity},()=>({t:0}))
 const stone=new T.IcosahedronGeometry(1,2),p=stone.attributes.position
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
  const w=.93+.24*Math.sin(5*x+3*y)*Math.cos(6*z-3*y)+.11*Math.cos(7*x+5*z)
  p.setXYZ(i,x*w+.13*y,y*w,z*w-.09*x*y)
 }
 stone.computeVertexNormals()
 const mesh=new T.InstancedMesh(stone,new T.ShaderMaterial({
  uniforms:{night},
  vertexShader:`
   varying float l;
   void main(){
    vec3 n=normalize(mat3(instanceMatrix)*mix(normal,position,.73));
    l=clamp(.829+.154*n.y-.083*n.x-.104*n.z,.58,1.);
    gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
   }`,
  fragmentShader:`varying float l;uniform float night;
   void main(){
    vec3 c=pow(max(vec3(l-.025,l-.006,min(1.,l+.038)),vec3(0.)),vec3(2.2));
    if(night>.5)c*=vec3(.055,.094,.186);
    gl_FragColor=vec4(c,1.);
   }`
 }),capacity)
 mesh.frustumCulled=false;mesh.visible=false;body.add(mesh)
 const obj=new T.Object3D(),road={}
 let random=rng(27881),head=0,budget=0,visible=0,total=0
 function release(x,y,z,a,vx,vy,vz){
  const chunk=pool[head];head=(head+1)%capacity
  Object.assign(chunk,{x,y,z,a,vx,vy,vz,settled:0,bounced:false,spin:random()*18-9,t:1,age:0,angle:random()*5,scale:.32+random()*.55})
  total++
 }
 function tick(s,dt){
  const speed=clamp(s.speed/14)
  const sn=Math.sin(s.yaw),cs=Math.cos(s.yaw),fx=Math.sin(s.course),fz=-Math.cos(s.course)
  const drag=Math.exp(-.54*dt)
  budget+=Math.min(4.5,s.frontCut*5.2)*clamp(s.speed*.36)
  while(budget>=1){
   budget--
   const side=(s.cutSide+(random()-.5)*2.04)>0?-1:1
   const radius=.019+random()**1.56*.084
   const y=Math.min(1.39,.49+s.cutHigh*(.23+.44*random()))
   release(-2.19+random()*.4,y,side*(.36+.63*random()),radius,
    .62+random()*(1.1+speed*2.34),1.32+random()*(2.24+speed),side*(1.26+random()*2.2))
  }
  visible=0
  for(let i=0;i<capacity;i++){
   const c=pool[i];if(c.t<=0)continue
   // At detachment, leave the sprung body frame. Motion through
   // the air now has its own inertia, even in a slide or in reverse.
   if(!c.age){
    const carry=s.speed*(c.x< -1.6?.71:.977)
    c.wx=s.x-sn*c.x-cs*c.z;c.wz=s.z+cs*c.x-sn*c.z
    c.wy=s.y+c.y-c.x*s.grade-c.z*s.bank
    const vx=c.vx,vz=c.vz
    c.vx=fx*carry-sn*vx-cs*vz;c.vz=fz*carry+cs*vx-sn*vz
    c.vy+=s.grade*carry
   }
   c.age+=dt
   c.vx*=drag;c.vz*=drag;c.vy=c.vy*drag-9.81*dt
   c.wx+=c.vx*dt;c.wz+=c.vz*dt;c.wy+=c.vy*dt
   c.angle+=c.spin*dt
   if(c.vy<0){
    const p=project(c.wx,c.wz,s.road.d,road),side=Math.sign(p.h)
    const open=exposure(p.d,side)
    const y=p.ground+heightAt(p.d,p.h)-ledgeFall(Math.abs(p.h),shoulder(p.d,side,open),open)
    if(c.wy<y+.46*c.a){
     if(y-c.wy>.23){c.t=0;continue}
     c.wy=y+.46*c.a
     if(!c.bounced&&c.vy< -2.1){
      c.bounced=true;c.vy*=-.196;c.vx*=.27;c.vz*=.27;c.spin*=.54
     }else{
      c.vy=c.vx=c.vz=c.spin=0
      c.settled+=dt
     }
    }
   }
   const dx=c.wx-s.x,dz=c.wz-s.z
   c.x=-sn*dx+cs*dz;c.z=-cs*dx-sn*dz
   c.y=c.wy-s.y+s.grade*c.x+s.bank*c.z
   if(c.age>1.52||c.settled>.36||c.x>-.48&&c.x<1.61&&Math.abs(c.z)<.87){c.t=0;continue}
   visible++
  }
 }
 function draw(){
  let n=0
  for(const c of pool)if(c.t){
   const r=c.a*clamp(1-c.settled/.36)*clamp((1.52-c.age)*6.6)
   obj.position.set(c.x,c.y,c.z)
   obj.rotation.set(c.angle,c.angle*.41,c.angle*.78)
   obj.scale.set(1.26*r,c.scale*r,(1.05-.33*c.scale)*r)
   obj.updateMatrix();mesh.setMatrixAt(n++,obj.matrix)
  }
  mesh.visible=!!n;mesh.count=n
  if(n)mesh.instanceMatrix.needsUpdate=true
 }
 function reset(){
  for(const c of pool)c.t=0
  head=visible=budget=total=0;random=rng(27881)
 }
 return {release,tick,draw,reset,get active(){return visible>0},read:()=>({visible,total})}
}
