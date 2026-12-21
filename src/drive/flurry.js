import * as T from 'three'
import {rng} from './pass.mjs'
import {beams} from './light.js'

// One world-space volume of tumbling grains. Wrap at the
// outer edge, below visibility. Never let a flake cross the cockpit.
export function flurry(scene,light){
 const count=1080,random=rng(201232)
 const g=new T.InstancedBufferGeometry(),shape=new T.OctahedronGeometry(1)
 g.setAttribute('position',shape.attributes.position)
 const sites=new T.InstancedBufferAttribute(Float32Array.from({length:count*4},random),4)
 g.setAttribute('site',sites)
 const uniforms={...light,centre:{value:new T.Vector3()},time:{value:0},facing:{value:new T.Vector2()}}
 const mesh=new T.Mesh(g,new T.ShaderMaterial({
  transparent:true,depthWrite:false,uniforms,side:T.DoubleSide,forceSinglePass:true,
  vertexShader:beams+`
   varying vec3 illumination;
   attribute vec4 site;
   uniform vec3 centre;uniform vec2 facing;uniform float time;
   varying float shine,fade;
   void main(){
    vec3 box=vec3(28.,14.,28.);
    float seed=site.w;
    float t=mod(time,1200.);
    float phi=t*(1.16+1.84*site.z)+62.*seed;
    vec3 drift=vec3(-.53*t+.31*sin(phi),-t*(.49+.59*site.y),.18*t+.28*cos(.7*phi));
    vec3 local=mod(site.xyz*box+drift-centre+.5*box,box)-.5*box;
    float side=abs(dot(local.xz,facing.yx));
    float along=abs(dot(local.xz,vec2(facing.x,-facing.y)));
    float space=max(max(side-1.,along-2.32),local.y+3.-1.31);
    fade=smoothstep(.01,.29,space)*(1.-smoothstep(7.,13.9,length(local.xz)));
    fade*=1.-smoothstep(5.8,7.,abs(local.y));
    vec3 w=centre+local;
    illumination=night>.5?vec3(.072,.128,.245)+1.65*lamps(w)+reflectedGold(w):vec3(.96,.98,1.04);
    float dist=length(w-cameraPosition);
    fade*=smoothstep(.41,1.71,dist)*(.43+.47*seed);
    shine=.82+.16*sin(phi+site.x*312.);
    vec3 p=position*vec3(1.,.43,1.);
    p.xy=mat2(cos(phi),sin(phi),-sin(phi),cos(phi))*p.xy;
    p.yz=mat2(cos(phi*.81),sin(phi*.81),-sin(phi*.81),cos(phi*.81))*p.yz;
    p*=.004+.014*seed*seed;
    gl_Position=projectionMatrix*viewMatrix*vec4(w+p,1.);
   }`,
  fragmentShader:`varying float shine,fade;varying vec3 illumination;
   void main(){vec3 s=pow(vec3(shine,shine+.038,1.),vec3(2.2));gl_FragColor=vec4(illumination*s,fade);}`
 }))
 mesh.name='Mountain flurry';mesh.renderOrder=5;mesh.frustumCulled=false;scene.add(mesh)
 return {configure(p){g.instanceCount=p.flakes;mesh.visible=p.flakes>0},
  draw(s){uniforms.time.value=s.clock;uniforms.centre.value.set(s.x,s.y+3,s.z)
   uniforms.facing.value.set(Math.sin(s.yaw),Math.cos(s.yaw))}
 }
}
