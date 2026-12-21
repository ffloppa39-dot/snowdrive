// Flexible snow poles. One draw call, even in mirror views. The marker
// folds out of the way instead of behaving like a rigid obstacle.
import * as T from 'three'
import {delta,ease} from './pass.mjs'
import {snowMarkers} from './markers.mjs'
import {air,beams} from './light.js'
export function poles(scene,uniforms){
 const shape=new T.CylinderGeometry(.0175,.0225,1,8,1,false).translate(0,.5,0)
 const g=new T.InstancedBufferGeometry()
 g.setAttribute('position',shape.attributes.position);g.setAttribute('normal',shape.attributes.normal);g.setIndex(shape.index)
 const posts=snowMarkers()
 const places=new T.InstancedBufferAttribute(new Float32Array(posts.length*4),4)
 const angles=new T.InstancedBufferAttribute(new Float32Array(posts.length*3),3).setUsage(T.DynamicDrawUsage)
 posts.forEach((p,i)=>{
  places.setXYZW(i,p.x,p.y-.061,p.z,p.high+.061);angles.setXYZ(i,p.lx,1,p.lz)
 })
 g.setAttribute('stake',places);g.setAttribute('lean',angles)
 g.instanceCount=posts.length
 const mesh=new T.Mesh(g,new T.ShaderMaterial({uniforms,vertexShader:`
  attribute vec4 stake;
  attribute vec3 lean;
  varying vec3 w;varying vec3 param;
  void main(){
   vec3 axis=normalize(lean);
   vec3 right=normalize(cross(axis,vec3(.001,0.,1.)));
   vec3 front=cross(right,axis);
   float dist=length(cameraPosition-stake.xyz);
   float r=1.-smoothstep(96.,153.,dist);
   vec3 rim=position.x*right+position.z*front;
   w=stake.xyz+axis*(stake.w*position.y)+rim*r*(1.+.52*smoothstep(9.,37.,dist));
   param=vec3(position.y,stake.w,dot(normal,vec3(.57,.08,.68)));
   gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
  }`,fragmentShader:air+beams+`
  varying vec3 w;varying vec3 param;
  void main(){
   float t=(1.-param.x)*param.y;
   float d=length(w-cameraPosition);
   if(d>153.)discard;
   float l=.85+param.z*.21;
   vec3 c=t<.34?vec3(1.,.461,.064):vec3(1.,.71,.146);
   if((t>.58&&t<.83)||(t>1.43&&t<1.64))c=vec3(.123,.126,.156);
   float band=float(t<.086||(t>.365&&t<.445));
   c=toLinear(mix(c,vec3(.979,.94,.72),band)*l);
   if(night>.5)c*=vec3(.048,.078,.152)+.14*band+reflectedGold(w);
   c+=lamps(w)*(1.1+4.2*band);
   gl_FragColor=vec4(mist(c,w,d),1.);
  }`
 }))
 mesh.frustumCulled=false;scene.add(mesh)
 let clock=0
 return s=>{
  const dt=Math.max(0,Math.min(.1,s.clock-clock));clock=s.clock
  const cs=Math.cos(s.yaw),sn=Math.sin(s.yaw)
  let changed=false
  for(let i=0;i<posts.length;i++){
   const p=posts[i]
   if(!p.bend&&Math.abs(delta(p.d,s.road.d))>6)continue
   const dx=p.x-s.x,dz=p.z-s.z
   const x=Math.abs(dx*cs+dz*sn),z=Math.abs(dx*sn-dz*cs)
   const flex=ease((1.48-x)/.48)*ease((3.05-z)/.76)
   let f=Math.max(flex,p.bend*Math.exp(-dt*5.6))
   if(f<.0005)f=0
   if(f===p.bend)continue
   p.bend=f;changed=true
   const a=1.555*f
   angles.setXYZ(i,p.lx*(1-f)+p.fx*Math.sin(a),Math.cos(a),p.lz*(1-f)+p.fz*Math.sin(a))
  }
  if(changed)angles.needsUpdate=true
 }
}
