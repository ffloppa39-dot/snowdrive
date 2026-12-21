import * as T from 'three'
import {blades} from './wetglass.mjs'
import {clamp} from './physics.mjs'
import {detach} from './switches.js'

// Rasterise the actual curved GLB windscreen in its inclined tangent
// plane. Bilinear sampling lets the beam follow the glass as it turns.
const a=.923,b=.385,inv=1/(a*a+b*b)
function camber(g){
 const w=321,h=193,field=new Float32Array(w*h).fill(NaN)
 const pos=g.attributes.position,index=g.index.array
 const uvh=Array.from({length:pos.count},(_,i)=>{
  const x=pos.getX(i)+.5835,y=pos.getY(i)-.882
  return {u:160-pos.getZ(i)*200,v:200*(a*x+b*y),z:a*y-b*x}
 })
 for(let i=0;i<index.length;i+=3){
  const p=uvh[index[i]],q=uvh[index[i+1]],r=uvh[index[i+2]]
  const du=q.u-p.u,dv=q.v-p.v,eu=r.u-p.u,ev=r.v-p.v
  const det=du*ev-eu*dv
  if(Math.abs(det)<1e-9)continue
  const low=Math.ceil(Math.min(p.u,q.u,r.u)),high=Math.floor(Math.max(p.u,q.u,r.u))
  for(let v=Math.ceil(Math.min(p.v,q.v,r.v));v<=Math.max(p.v,q.v,r.v);v++)for(let u=low;u<=high;u++){
   const t=((u-p.u)*ev-(v-p.v)*eu)/det,s=((v-p.v)*du-(u-p.u)*dv)/det
   if(t>=-1e-5&&s>=-1e-5&&s+t<=1.00001)field[v*w+u]=p.z+(q.z-p.z)*t+(r.z-p.z)*s
  }
 }
 // Extend the edge by the few millimetres occupied by the hinge caps.
 for(let i=0;i<w;i++){
  let z=NaN
  for(let k=i;k<w*h;k+=w){if(isNaN(field[k]))field[k]=z;else z=field[k]}
  for(let k=w*(h-1)+i;k>=0;k-=w){if(isNaN(field[k]))field[k]=z;else z=field[k]}
 }
 return (u,v)=>{
  const x=clamp(160+u*200,5,w-6),y=clamp(v*200,0,h-2)
  const i=Math.floor(x),j=Math.floor(y),k=j*w+i,t=x-i,s=y-j
  return (field[k]*(1-t)+field[k+1]*t)*(1-s)+(field[k+w]*(1-t)+field[k+w+1]*t)*s
 }
}
export function wiperRig(body,pane,glass,night){
 const within=(x,y,z)=>x>-.534&&x<-.285&&y>.91&&y<.97&&Math.abs(z)<.665
 for(const m of ['Gasket','Seal','Edge'])detach(body,m,within)
 const surface=camber(pane.geometry)
 const points=[],shades=[],faces=[]
 function section(j,shape,colour,steps,profile){
  const first=points.length,n=shape.length
  for(let k=0;k<=steps;k++){
   const [along,offset,lift,scale]=profile(k/steps)
   for(let i=0;i<n;i++){
    const [side,size,light]=shape[i]
    points.push({j,along,perp:offset+side*scale,z:lift+size*scale})
    shades.push(colour*light,colour*light*1.043,colour*light*1.18)
    if(k){
     const l=first+k*n+i,r=first+k*n+(i+1)%n
     faces.push(l-n,r-n,r,l-n,r,l)
    }
   }
  }
  for(let k of [0,steps])for(let i=1;i<n-1;i++){
   const l=first+k*n;faces.push(l,l+i,l+i+1)
  }
 }
 const rubber=[[-.0018,.0012,.68],[.0018,.0012,.81],[.0067,.009,.96],[.005,.013,1.45],[-.0047,.013,1.23],[-.0067,.008,.8]]
 const metal=[[-.006,0,.62],[.006,0,.79],[.006,.004,1.14],[.004,.006,1.61],[-.004,.006,1.18],[-.006,.004,.89]]
 const hub=Array.from({length:12},(_,i)=>[.012*Math.cos(i*Math.PI/6),.013*Math.sin(i*Math.PI/6),1+.34*Math.sin(i*Math.PI/6)])
 for(let j=0;j<2;j++){
  const {lo,hi,offset}=blades[j],len=hi-lo,mid=(hi+lo)*.5
  section(j,rubber,.102,32,t=>[lo+len*t,offset,0,1-.2*Math.abs(2*t-1)**6])
  section(j,metal,.128,20,t=>[lo+len*(.065+t*.87),offset,.0098+.006*Math.sin(t*3.142),.54+.4*Math.sin(t*3.142)])
  // Swept steel arm with a kink before the blade adapter.
  section(j,metal,.142,18,t=>[mid*t,offset*(t*.42+.58*t**5),.021+.006*Math.sin(3.142*t),1.31-.65*t])
  section(j,metal,.113,4,t=>[mid-.028+.056*t,offset,.013,1.56])
  section(j,hub,.123,4,t=>[(t-.5)*.028,0,.013,.93+.13*Math.sin(t*3.142)])
 }
 const g=new T.BufferGeometry()
 const coords=new T.BufferAttribute(new Float32Array(points.length*3),3).setUsage(T.DynamicDrawUsage)
 g.setAttribute('position',coords);g.setAttribute('color',new T.Float32BufferAttribute(shades,3));g.setIndex(faces)
 const rig=new T.Mesh(g,new T.ShaderMaterial({uniforms:{night},vertexColors:true,side:T.DoubleSide,
  vertexShader:'varying vec3 c; void main(){c=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec3 c; uniform float night; void main(){gl_FragColor=vec4(c*mix(vec3(.15),vec3(.034,.047,.067),night),1.);}'
 }))
 rig.name='TwinWipers';body.add(rig)
 let last=-1
 function move(){
  if(last===glass.stroke)return
  last=glass.stroke
  for(let i=0;i<points.length;i++){
   const {j,along,perp,z}=points[i],pivot=blades[j],arm=glass.arms[j]
   const u=pivot.x+arm.c*along-arm.s*perp,v=pivot.y+arm.s*along+arm.c*perp
   const h=surface(u,v)+z
   coords.setXYZ(i,-.5835+(a*v-b*h)*inv,.882+(b*v+a*h)*inv,-u)
  }
  coords.needsUpdate=true
 }
 move()
 g.boundingSphere=new T.Sphere(new T.Vector3(-.18,1.04,0),1)
 function contact(p,out){
  const h=surface(p.u,p.v)
  return out.set(-.5835+(a*p.v-b*h)*inv,.882+(b*p.v+a*h)*inv,-p.u)
 }
 return {move,contact}
}
