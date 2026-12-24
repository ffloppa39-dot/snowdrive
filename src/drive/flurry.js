import * as T from 'three'
import {rng} from './pass.mjs'
import {beams} from './light.js'

// Wind advects the flakes in world space. The box follows the car only
// at the wrap boundaries, outside the visible region. Each quad covers
// the projected path of one grain during a short shutter exposure.
export function flurry(scene,light){
 const count=3600,random=rng(201232)
 const g=new T.InstancedBufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
 g.setIndex([0,1,2,0,2,3])
 g.setAttribute('site',new T.InstancedBufferAttribute(Float32Array.from({length:count*4},random),4))
 const uniforms={...light,velocity:{value:new T.Vector3()}}
 const mesh=new T.Mesh(g,new T.ShaderMaterial({
  transparent:true,depthWrite:false,uniforms,
  vertexShader:beams+`
   attribute vec4 site;
   uniform vec3 velocity;
   uniform float time;
   varying vec3 path,light;
   varying float alpha;
   void main(){
    float seed=site.w;
    vec3 box=vec3(30.,10.,30.);
    float phi=time*(1.16+1.84*site.z)+62.*seed;
    vec3 wind=vec3(-.63,-(.57+.73*site.y),.21);
    vec3 drift=wind*time+vec3(.29*sin(phi),0.,.24*cos(.7*phi));
    vec3 centre=carPos+vec3(0.,2.,0.);
    vec3 local=mod(site.xyz*box+drift-centre+.5*box,box)-.5*box;
    vec3 w=centre+local;
    float side=dot(local.xz,carDir.yx);
    float along=dot(local.xz,vec2(carDir.x,-carDir.y));
    float above=local.y+2.-along*carDir.z-side*carDir.w;
    float outside=max(max(abs(side)-1.,abs(along)-2.32),above-1.31);
    float range=length(local.xz);
    alpha=smoothstep(.03,.38,outside)*(1.-smoothstep(10.3,14.96,range));
    alpha*=1.-smoothstep(3.8,5.,abs(local.y));
    vec3 v=(viewMatrix*vec4(w,1.)).xyz;
    float dist=-v.z;
    if(alpha<.001||dist<.28){
     gl_Position=vec4(2.,2.,2.,1.);return;
    }
    // Project relative velocity onto a plane at the flake's depth.
    vec3 swirl=vec3(.29*cos(phi),0.,-.168*sin(.7*phi))*(1.16+1.84*site.z);
    vec3 dv=mat3(viewMatrix)*(wind+swirl-velocity);
    vec2 travel=(dv.xy+dv.z*v.xy/dist)*.0058;
    float extent=min(.235,length(travel));
    vec2 axis=normalize(travel+vec2(.00001,0.));
    float radius=.004+.012*seed*seed;
    float focus=max(.001*dist,.019*(1.-smoothstep(.25,3.4,dist)));
    float sigma=radius+focus;
    float smear=extent/sigma;
    vec2 uv=position.xy*vec2(smear+1.7,1.7);
    v.xy+=sigma*mat2(axis,vec2(-axis.y,axis.x))*uv;
    path=vec3(uv,smear);
    alpha*=smoothstep(.28,1.4,dist)*(.63+.29*seed)*radius/sigma;
    alpha/=(1.+mix(.31,.20,night)*smear);
    // Above the dipped cut-off only reflected light from the snow and
    // the diffuse fringes of the beam reach the flake.
    if(night>.5){
     float width=1.4+.44*max(0.,along);
     float spill=exp2(-.76*side*side/(width*width)-.36*above*above);
     spill*=smoothstep(.8,3.1,along);
     light=NIGHT_SNOW*2.2+vec3(.31,.32,.34)*spill+1.94*lamps(w)+reflectedGold(w);
    }else light=vec3(.94,.97,1.04);
    light*=.81+.22*sin(phi+site.x*312.);
    gl_Position=projectionMatrix*vec4(v,1.);
   }`,
  fragmentShader:`
   varying vec3 path,light;
   varying float alpha;
   void main(){
    vec2 q=vec2(max(0.,abs(path.x)-path.z),path.y);
    float fall=exp2(-2.65*dot(q,q));
    gl_FragColor=vec4(light,fall*alpha);
   }`
 }))
 mesh.name='Mountain flurry';mesh.renderOrder=5;mesh.frustumCulled=false;scene.add(mesh)
 return {
  configure(p){g.instanceCount=p.flakes;mesh.visible=p.flakes>0},
  draw(s){
   uniforms.velocity.value.set(Math.sin(s.course),s.road.slope||0,-Math.cos(s.course)).multiplyScalar(s.speed)
  }
 }
}
