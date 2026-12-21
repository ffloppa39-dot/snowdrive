// Pass markers, hiking directions, flagpoles and reflective direction
// boards. Everything is generated locally and batched by roadside area.
import * as T from 'three'
import {mark} from './wayside.js'
import {sample} from './pass.mjs'
import {air,beams} from './light.js'
import {shoulder,datum} from './ledges.mjs'
import {Parts,reflector as lit,frost,snow,iron} from './props.js'
const red=0xec261b,white=0xf5f6f4,metal=0x8991a1
function flagpoles(mat,uniforms,add){
 const g=new T.PlaneGeometry(1,1,28,10)
 const shader=new T.ShaderMaterial({uniforms,side:T.DoubleSide,
  vertexShader:`
   uniform float time;
   varying vec2 q;varying vec3 world;
   void main(){
    q=uv;
    vec3 a=modelMatrix[3].xyz;
    float u=uv.x;
    float t=time*4.32+a.x*.057+a.z*.148;
    float gust=.58+.19*sin(t*.57)+.23*sin(t*1.24);
    float wave=.117*sin(8.*u-t+uv.y*1.31)+.043*sin(15.*u-1.48*t-uv.y*1.72);
    float wobble=.24*sin(.72*t)*u*u+wave*smoothstep(.0,.49,u);
    vec3 pos=vec3((.84+.11*gust)*u,position.y+u*(-.23+.12*gust)+u*u*.077*cos(t*1.6+uv.y*1.62),wobble);
    world=(modelMatrix*vec4(pos,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
   }`,
  fragmentShader:air+beams+`
   varying vec2 q;varying vec3 world;
   void main(){
    vec2 a=abs(q-.5);
    float crossmark=1.-smoothstep(.0,.016,max(min(a.x,a.y)-.091,max(a.x,a.y)-.31));
    vec3 n=normalize(cross(dFdx(world),dFdy(world)));
    vec3 flag=toLinear(mix(vec3(.96,.028,.047),vec3(1.),crossmark)*(.823+.19*dot(n,vec3(.79,.49,.37))));
    if(night>.5)flag*=vec3(.058,.092,.178)+reflectedGold(world)+lamps(world);
    gl_FragColor=vec4(mist(flag,world,length(world-cameraPosition)),1.);
   }`})
 for(const [d,h,yaw,tall] of [[39,-10.33,.18,6.44],[1541,11.8,-.44,6.94],[4532,-11.73,.56,6.56],[5432,-12,-.31,5.54],[6847,11.9,-.071,5.88]]){
  const r=mark(d,h),p=new Parts()
  p.origin(r.x,r.y,r.z,-r.yaw)
  p.post(0,-2,0,tall+2,.061,0xc6c4bf,0,10,.036)
  p.post(0,tall,0,.146,.092,0xe5b675,0,10,.062)
  p.post(0,-.22,0,1.01,.14,iron)
  p.box(.052,1.81,0,.047,.119,.086,iron)
  add(p.mesh(mat),r,15,214)
  const flag=new T.Mesh(g,shader)
  flag.scale.setScalar(d===39?1.64:1.39)
  flag.position.set(r.x,r.y+tall-1,r.z)
  flag.rotation.y=-r.yaw+yaw
  flag.frustumCulled=false
  add(flag,r,13,185)
 }
}
function marker(mat,add,d,side,type){
 const p=new Parts(),h=side*(shoulder(d,side)+.28),r=mark(d,h)
 p.origin(r.x,r.y,r.z,-r.yaw-side*.166)
 const head=type==='chevron'?1.758:2.514
 p.post(0,-2.4,0,head+2.71,.051,metal,0,8)
 if(type==='chevron'){
  p.box(0,head,.058,.846,.974,.088,metal)
  p.box(0,head,.109,.836,.962,.021,white,lit)
  p.box(0,head,.13,.796,.922,.027,red,lit)
  const s=side
  for(let v of [-1,1]){
   const point=(x,y)=>[x*s,head+y*v,.154]
   p.quad(point(.283,.445),point(-.027,.445),point(-.349,0),point(-.037,0),white,lit)
  }
  p.box(0,head+.503,.075,.889,.061,.155,frost,snow)
 }else{
  function triangle(r,z,col,kind){
   p.tri([0,head+.69*r,z],[-.651*r,head-.436*r,z],[.651*r,head-.436*r,z],col,kind)
  }
  triangle(1.035,.052,0xaeb4c2);triangle(1,.071,white,lit);triangle(.929,.083,red,lit);triangle(.659,.091,white,lit)
  if(type==='ice'){
   for(let i=0;i<3;i++){
    let a=i*Math.PI/3
    p.box(0,head+.02,.117,.49,.043,.015,0x1b2839,0,a)
    for(let s of [-1,1])for(let v of [-1,1]){
     const u=.171*s,w=v*.036
     p.box(u*Math.cos(a)-w*Math.sin(a),head+.02+u*Math.sin(a)+w*Math.cos(a),.124,.119,.028,.014,0x1b2839,0,a+s*v*.676)
    }
   }
  }else{
   p.box(0,head+.109,.117,.077,.302,.024,0x21222b)
   p.box(0,head-.132,.117,.081,.078,.024,0x21222b)
  }
 }
 add(p.mesh(mat),r,6,163)
}
// A small shared atlas at device-independent resolution. The reflective
// panel sits in front of the metal backing, facing approaching traffic.
function panels(mat,uniforms,add){
 const sheet=document.createElement('canvas');sheet.width=1024;sheet.height=1024
 const g=sheet.getContext('2d')
 const altitude=Math.round(sample(1566).y+datum)
 g.fillStyle='#12509a';g.fillRect(0,0,1024,512)
 g.strokeStyle='#f2f5f4';g.lineWidth=14;g.strokeRect(20,19,984,474)
 g.textAlign='center';g.fillStyle='white';g.font='bold 114px Arial'
 g.fillText('Col de la Lune',512,207,906)
 g.fillRect(89,259,846,7);g.font='bold 121px Arial'
 g.fillText(altitude+' m',512,416)
 for(let i=0;i<2;i++){
  const y=512+i*256
  g.fillStyle='#ffbe16';g.fillRect(0,y,1024,256)
  g.fillStyle='#232936';g.font='bold 106px Arial'
  g.fillText(i?'Télécabine':'Lac de Lune',512,y+166)
  g.lineWidth=26;g.strokeStyle=g.fillStyle;g.beginPath()
  const sign=i?-1:1,x=512+sign*397
  g.moveTo(x-23*sign,y+63);g.lineTo(x+38*sign,y+129);g.lineTo(x-23*sign,y+193);g.stroke()
 }
 const atlas=new T.CanvasTexture(sheet);atlas.anisotropy=4
 const tex=new T.ShaderMaterial({uniforms:{...uniforms,atlas:{value:atlas}},vertexShader:`
  varying vec2 v;varying vec3 w;
  void main(){v=uv;w=position;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}
 `,fragmentShader:air+beams+`
  varying vec2 v;varying vec3 w;uniform sampler2D atlas;
  void main(){
   vec3 col=toLinear(texture2D(atlas,v).rgb);
   col*=night>.5?vec3(.08,.11,.17)+lamps(w)*3.8+reflectedGold(w):.94+lamps(w)*1.4;
   gl_FragColor=vec4(mist(col,w,length(cameraPosition-w)),1.);
  }
 `})
 for(let [d,h,pass] of [[1566,-10.91,true],[53,-9.77,false],[963,-10.33,false],[2326,-10.2,false],[4517,-10.67,false],[5415,10.4,false],[6097,-10.19,false],[6867,10.21,false]]){
  const p=new Parts(),r=mark(d,h),angle=-r.yaw-.26*Math.sign(h)
  p.origin(r.x,r.y,r.z,angle)
  const positions=[],uv=[],indices=[]
  function face(x,y,w,l,top,bottom){
   const k=positions.length/3
   p.box(x,y,.026,w+.029,l+.029,.083,iron)
   p.box(x,y+l*.5+.036,.021,w+.052,.064,.124,frost,snow)
   for(let s of [-1,1])for(let a of [-1,1]){
    positions.push(...p.point(x+w*.5*a,y+l*.5*s,.077))
    uv.push(a>0?.993:.007,s>0?top-.004:bottom+.004)
   }
   indices.push(k,k+1,k+2,k+2,k+1,k+3)
  }
  if(pass){
   for(let x of [-1.19,1.19])p.post(x,-2,0,5.42,.078,metal)
   face(0,2.462,3.83,1.916,1,.5)
  }else{
   p.post(0,-2,0,5.36,.059,iron)
   face(.39,2.95,1.93,.491,.50,.25)
   face(-.41,2.364,1.75,.444,.25,0)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices)
  add(p.mesh(mat),r,9,174);add(new T.Mesh(geo,tex),r,9,174)
 }
}
export function signs(mat,uniforms,add){
 flagpoles(mat,uniforms,add);panels(mat,uniforms,add)
 for(let [d,side,n] of [[652,1,3],[1158,-1,4],[1263,-1,3],[2197,-1,3],[2516,1,4],[3195,1,4],[3700,-1,3],[3865,-1,3],[4803,-1,4],[5165,1,3],[6196,1,4],[6983,-1,3]]){
  for(let j=0;j<n;j++)marker(mat,add,d+j*15.2,side,'chevron')
 }
 for(const [d,side] of [[138,1],[562,1],[1108,-1],[1873,1],[2631,1],[3364,1],[4082,-1],[4693,-1],[6085,1],[6819,-1]]){
  marker(mat,add,d,side,d===138||d===1873||d===3364||d===6085?'ice':'warning')
 }
}
