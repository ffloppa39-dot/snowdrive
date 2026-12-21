// Thin, gravity-driven side deposits. Each column follows the length
// of a window. The two panes keep separate loads and meltwater.
import * as T from 'three'
import {rng,ease} from './pass.mjs'
import {clamp} from './physics.mjs'
const {floor,min,max,sin}=Math
const nx=76,ny=20,n=nx*ny*2
// Lookup for the outer snow cap. Match the UV of the glass seen by
// the driver, including which half of the texture belongs to the door.
export function sideCell(x,y,u){
 return (u>0?nx*ny:0)+nx*clamp(floor((y-.850)*ny/.388),0,ny-1)+clamp(floor((x+.31)*nx/1.7),0,nx-1)
}
export function runoff(body,layer,grain,night){
 const random=rng(73007)
 const pixels=new Uint8Array(n*4),texture=new T.DataTexture(pixels,nx,2*ny)
 texture.minFilter=texture.magFilter=T.LinearFilter
 texture.needsUpdate=true
 const mass=new Float32Array(n),moist=new Float32Array(n),grip=new Float32Array(n)
 for(let k=0;k<n;k++){
  const j=k%nx,i=floor(k/nx)
  grip[k]=.47+.17*sin(j*.35+i*.24+sin(i*.64))+.117*sin(j*.74-i*.6)+random()*.29
 }
 const window=body.children.find(p=>p.material?.name==='Tint')
 const mesh=new T.Mesh(window.geometry,new T.ShaderMaterial({
  uniforms:{night,map:{value:texture},grain:{value:grain}},
  transparent:true,side:T.DoubleSide,forceSinglePass:true,depthWrite:false,
  vertexShader:`
   varying vec2 st;
   void main(){
    st=vec2((position.x+.31)/1.7,.5*clamp((position.y-.850)/.388,.026,.974)+step(0.,-position.z)*.5);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`
   varying vec2 st;uniform sampler2D map,grain;uniform float night;
   void main(){
    vec3 layer=texture2D(map,st).rgb;
    if(max(layer.r,layer.g)<.014)discard;
    vec2 q=st*vec2(1.7,.776);
    vec3 small=texture2D(grain,q*.46).rgb-.5;
    vec3 fine=texture2D(grain,q*1.37).rgb-.5;
    float crust=layer.r*(1.+.54*small.g+.29*fine.r);
    float density=smoothstep(.05,.32,crust);
    float light=.84+.21*small.g+.077*fine.b+.09*(layer.b-.5);
    float water=layer.g*(.078+.141*smoothstep(.29,.47,texture2D(grain,q*vec2(1.18,.12)).g-.29));
    vec3 col=pow(max(mix(vec3(.638,.706,.835),vec3(light-.018,light,light+.063),density),vec3(0.)),vec3(2.2));
    if(night>.5)col*=vec3(.048,.082,.162);
    gl_FragColor=vec4(col,max(water,.96*density));
   }`
 }))
 mesh.renderOrder=6;mesh.visible=false;body.add(mesh)
 let loaded=false,covered=0
 function reset(){
  loaded=mesh.visible=false;covered=0
  mass.fill(0);moist.fill(0);pixels.fill(0);texture.needsUpdate=true
 }
 function tick(dt,s){
  if(!loaded&&!layer.coat)return
  let total=0
  covered=0
  const velocity=clamp(-s.speed/3)
  for(let side=0;side<2;side++){
   const base=side*nx*ny,sign=side?1:-1
   for(let j=0;j<nx;j++){
    const station=(j+.5)/nx
    const source=layer.feed(floor(15+12*station))
    const pressure=source.flow*ease((source.energy-.31)/.42)
    const strong=ease((source.energy-.6)/.34)
    const cast=pressure*clamp(.52+.18*strong+(.59-.24*strong)*sign*source.bias)
    // Traverse upward, so no mass can travel more than one cell per step.
    for(let i=0,k=base+j;i<ny;i++,k+=nx){
     const top=(i+.5)/ny,grain=grip[k]
     let m=mass[k],wet=moist[k]
     const spray=cast*ease((1.07+.35*strong-station+.42*(grain-.45))/.91)
     const rim=.068+.27*strong+.40*ease((top-.52)/.31)+.51*ease((.32-top)/.24)
     const incoming=spray*rim*ease((grain-.384+.29*strong)/.456)
     m=min(.032,m+dt*.129*incoming)
     if(m>.0001)wet=max(wet,clamp(m*169))
     m=max(0,m-dt*(.004+.006*(1-grain)+.007*velocity))
     wet=max(0,wet-dt*(.305+.14*velocity))
     const slide=m*clamp(dt*(18+6*velocity)*(1.18-grain)*(1+velocity),0,.86)
     if(i)mass[k-nx]+=slide
     mass[k]=m-slide;moist[k]=wet
     total+=mass[k]+wet
    }
   }
  }
  for(let k=0;k<n;k++){
   const v=mass[k]
   if(v>.003)covered++
   pixels[k*4]=min(255,Math.round(v*12800));pixels[k*4+1]=Math.round(moist[k]*255)
   pixels[k*4+2]=Math.round(grip[k]*255)
  }
  texture.needsUpdate=true
  loaded=mesh.visible=total>.001
 }
 return {tick,reset,mass,get active(){return loaded},read:()=>covered/n}
}
