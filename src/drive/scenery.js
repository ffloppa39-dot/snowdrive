import {signs} from './signs.js'
import {viaduct} from './viaduct.js'
import {lifts} from './aerial.js'
import {wayside} from './wayside.js'
import {poles} from './verge.js'
import * as T from 'three'
import {houses,hamlet} from './places.mjs'
import {chapel} from './chapel.js'
import {chalet} from './chalet.js'
import {propMaterial} from './props.js'
import {festive} from './festive.js'

// Keep the last fraction of a metre of glow attached to the fixture.
// The broader pool of light on the building is evaluated in lodge.js.
function warmth(scene,uniforms,lights,smoke){
 const p=[],attrs=[],uv=[],idx=[]
 function append(x,y,z,r,a,age){
  const first=p.length/3
  for(let i=0;i<4;i++){
   p.push(x,y,z);attrs.push(r,a,age);uv.push((i%2)-.5,(i>>1)-.5)
  }
  idx.push(first,first+1,first+2,first+2,first+1,first+3)
 }
 for(const [x,y,z,r,a] of lights)append(x,y,z,r*.35,a*.23,-1)
 for(const [x,y,z,t] of smoke)for(let j=0;j<10;j++)append(x,y,z,1.45,.19,(t*.12+j*.1)%1)
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
 geo.setAttribute('param',new T.Float32BufferAttribute(attrs,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx)
 uniforms.time={value:0}
 const g=new T.Mesh(geo,new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`
   attribute vec3 param;uniform float time,night;
   varying vec4 data;varying vec3 shade;
   void main(){
    vec3 w=position;
    float m=1.,r=param.x;
    shade=vec3(1.,.41,.104);
    if(param.z>=0.){
     float f=fract(param.z+time*.148);
     w+=vec3(3.5*f*f+.32*sin(12.*f),4.9*f,-1.45*f);
     r*=.55+f*1.6;
     m=smoothstep(0.,.25,f)*(1.-smoothstep(.16,1.,f));
     shade=vec3(.66,.714,.82);
    }
    vec4 centre=viewMatrix*vec4(w,1.);
    if(night>.5){
     if(param.z<0.){shade=vec3(1.,.58,.205);}
     else shade*=vec3(.19,.204,.22);
    }else if(param.z<0.)m*=.086;
    centre.xy+=uv*r;
    centre.z+=param.z<0.?.044:.0;
    data=vec4(uv,m*param.y*(1.-smoothstep(57.,172.,-centre.z)),param.z);
    gl_Position=projectionMatrix*centre;
   }`,
  fragmentShader:`
   varying vec4 data;varying vec3 shade;
   void main(){
    float d=dot(data.xy,data.xy);
    float glow=data.w<0.?exp2(-27.*d)+.65*exp2(-127.*d):exp2(-26.*d);
    vec3 lin=pow(max(shade,vec3(0.)),vec3(2.2))*(data.w<0.?2.8:1.);
    gl_FragColor=vec4(lin,glow*data.z);
   }`
 }))
 g.renderOrder=5;g.frustumCulled=false;scene.add(g)
}
export function scenery(scene,uniforms,add,land){
 const mat=propMaterial(uniforms),homes=propMaterial(uniforms,true),lights=[],smoke=[]
 const festival=festive(scene,uniforms,mat,add,land)
 for(const house of [...houses,...hamlet]){
  const build=house.type===3?chapel:chalet
  add(build(house,homes,lights,smoke,festival.roof),house,26,325)
 }
 wayside(mat,land,add);signs(mat,uniforms,add)
 warmth(scene,uniforms,lights,smoke)
 const movePoles=poles(scene,uniforms),moveLifts=lifts(mat,land,add),moveTrain=viaduct(mat,uniforms,add)
 return s=>{uniforms.time.value=s.clock;festival.move(s);movePoles(s);moveLifts(s.clock);moveTrain(s)}
}
