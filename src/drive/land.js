import * as T from 'three'
import {air,beams,hillside} from './light.js'
import {clamp} from './physics.mjs'
import {branches,pineVS,boughVS} from './spruce.js'

export async function decodeLand(url='./assets/relief.bin.gz'){
 const res=await fetch(url)
 if(!res.ok)throw new Error(`HTTP ${res.status} loading ${url}`)
 const packed=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 const [ox,oz,cell,nx,nz,trees]=new Int32Array(packed,0,6),n=nx*nz
 const raw=new Uint8Array(packed,24)
 const rgba=new Uint8Array(4*n)
 for(let layer=0;layer<4;layer++)for(let j=0;j<nz;j++){
  let u=0,k=j*nx
  for(let i=0;i<nx;i++,k++)rgba[4*k+layer]=(u=(u+raw[layer*n+k])&255)
 }
 const texture=new T.DataTexture(rgba,nx,nz,T.RGBAFormat)
 texture.minFilter=texture.magFilter=T.NearestFilter
 texture.needsUpdate=true
 const grove=new Float32Array(4*trees)
 function value(k){return (rgba[4*k]*256+rgba[4*k+1])/16-512}
 function read(x,z,channel=0){
  const a=clamp((x-ox)/cell,0,nx-1.001),b=clamp((z-oz)/cell,0,nz-1.001)
  const i=a|0,j=b|0,m=a-i,t=b-j,k=j*nx+i
  if(channel===2){
   const p=4*k+2,q=p+4*nx
   const u=rgba[p]>>3,v=rgba[p+4]>>3,w=rgba[q]>>3,h=rgba[q+4]>>3
   return (m+t<=1?u*(1-m-t)+m*v+t*w:h*(m+t-1)+(1-m)*w+(1-t)*v)/31
  }
  if(channel===3){
   const p=4*k+3,q=p+4*nx
   return ((rgba[p]*(1-m)+rgba[p+4]*m)*(1-t)+(rgba[q]*(1-m)+rgba[q+4]*m)*t)/31
  }
  return m+t<=1?value(k)*(1-m-t)+m*value(k+1)+t*value(k+nx):
   value(k+nx+1)*(m+t-1)+(1-m)*value(k+nx)+(1-t)*value(k+1)
 }
 for(let i=0,k=n*4;i<trees;i++,k+=5){
  const x=ox+(raw[k]+raw[k+1]*256)/20,z=oz+(raw[k+2]+raw[k+3]*256)/20,h=raw[k+4]/12
  grove[4*i]=x;grove[4*i+1]=read(x,z)-.32;grove[4*i+2]=z;grove[4*i+3]=h
 }
 return {texture,grove,ox,oz,cell,nx,nz,read,value}
}

const landVS=`
uniform sampler2D elevation;
uniform vec3 origin;
attribute vec2 tile;
varying vec3 world;
varying vec3 wet;
void main(){
 vec2 ij=tile+position.xy;
 vec4 cell=floor(texelFetch(elevation,ivec2(ij),0)*255.+.5);
 float h=dot(cell.rg,vec2(16.,.0625))-512.;
 vec2 p=origin.xy+origin.z*ij;
 world=vec3(p.x,h,p.y);
 wet=vec3(floor(cell.b*.125)/31.,mod(cell.b,8.)/7.,cell.a/31.);
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`
const landFS=hillside+`
varying vec3 world;
varying vec3 wet;
void main(){
 vec3 q=world-cameraPosition;
 float d=length(q);
 vec3 ice=mountainside(world,wet);
 if(night>.5)ice*=NIGHT_SNOW+reflectedGold(world)+lamps(world);
 else if(d<(highBeam>.5?162.:56.))ice+=lamps(world);
 ice=distanceFog(ice,world,d);
 gl_FragColor=vec4(ice,1.);
}`
const pineFS=map=>air+beams+`
uniform sampler2D ${map};
varying vec2 atlas;
varying vec4 foliage;
varying vec3 world;
void main(){
 vec4 tex=texture2D(${map},atlas);
 float d=length(world-cameraPosition);
 float fade=1.-smoothstep(.57*visibility,.77*visibility,d);
 float alpha=smoothstep(.15,.67,tex.a)*fade*foliage.w;
 if(alpha<(level<.5?.51:.06))discard;
 vec3 base=toLinear(tex.rgb*foliage.x);
 if(night>.5){
  vec3 lamp=lamps(world);
  base*=NIGHT_SNOW*(1.07+.71*foliage.y)+lamp*1.36+reflectedGold(world)*1.25;
  base+=lamp*vec3(.014,.019,.018);
 }
 else{
  float crown=smoothstep(.27,.98,foliage.y)*smoothstep(.24,.75,tex.r);
  float sun=smoothstep(-.25,.38,foliage.z+.096*foliage.y);
  base*=mix(vec3(.52,.651,.835),vec3(1.1,1.04,.982),sun);
  base+=vec3(.295,.152,.063)*crown*sun;
 }
 gl_FragColor=vec4(mist(base,world,d),alpha);
}`
function batch(scene,uniforms,p,indices,vs,fs,name,components,max,aa=false){
 const g=new T.InstancedBufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(indices)
 const entries=new T.InstancedBufferAttribute(new Float32Array(max*components),components).setUsage(T.DynamicDrawUsage)
 g.setAttribute(name,entries)
 const mat=new T.ShaderMaterial({uniforms,vertexShader:vs,fragmentShader:fs,side:T.DoubleSide,alphaToCoverage:aa})
 const mesh=new T.Mesh(g,mat)
 mesh.frustumCulled=false;mesh.renderOrder=aa?3:1;scene.add(mesh)
 return {g,entries,mesh,flush(n){
  g.instanceCount=n
  entries.clearUpdateRanges();entries.addUpdateRange(0,n*components);entries.needsUpdate=true
  mesh.visible=n>0
 }}
}
export function mountains(scene,land,uniforms){
 const {nx,nz,cell,ox,oz,value,grove}=land
 uniforms.elevation={value:land.texture}
 uniforms.origin={value:new T.Vector3(ox,oz,cell)}
 const side=32,q=side*cell,n=(nx-1)/side,m=(nz-1)/side
 const tiles=[],positions=[],indices=[]
 for(let z=0;z<=side;z++)for(let x=0;x<=side;x++){
  const i=positions.length/3
  positions.push(x,z,0)
  if(z<side&&x<side)indices.push(i,i+side+1,i+1,i+1,i+side+1,i+side+2)
 }
 for(let j=0;j<m;j++)for(let i=0;i<n;i++){
  let low=1e4,high=-1e4
  for(let b=0;b<=side;b++)for(let a=0;a<=side;a++){
   const h=value((side*j+b)*nx+side*i+a)
   low=Math.min(low,h);high=Math.max(high,h)
  }
  const x=ox+(i+.5)*q,z=oz+(j+.5)*q
  tiles.push({i:i*side,j:j*side,x,z,
   ground:new T.Box3(new T.Vector3(x-q/2,low,z-q/2),new T.Vector3(x+q/2,high,z+q/2)),
   bounds:new T.Box3(new T.Vector3(x-q/2-5,low-1,z-q/2-5),new T.Vector3(x+q/2+5,high+20,z+q/2+5)),trees:[]})
 }
 for(let i=0;i<grove.length;i+=4){
  const a=Math.floor((grove[i]-ox)/q),b=Math.floor((grove[i+2]-oz)/q)
  tiles[a+b*n].trees.push(i)
 }
 const ground=batch(scene,uniforms,positions,indices,landVS,landFS,'tile',2,tiles.length)
 function forest(levels){
  const p=[],idx=[]
  for(let j=0;j<=levels;j++)for(let i=0;i<=2;i++){
   let v=p.length/3
   p.push(i*.5-.5,j/levels,0)
   if(i<2&&j<levels)idx.push(v,v+1,v+3,v+1,v+4,v+3)
  }
  return batch(scene,uniforms,p,idx,pineVS,pineFS('fir'),'tree',4,grove.length/4,true)
 }
 uniforms.branchRange={value:0}
 const far=forest(1),near=forest(6),spruce=branches()
 const limbs=batch(scene,uniforms,spruce.p,spruce.idx,boughVS,pineFS('boughs'),'tree',4,grove.length/4,true)
 limbs.g.setAttribute('spray',new T.Float32BufferAttribute(spruce.spray,4))
 const view=new T.Frustum(),matrix=new T.Matrix4(),crown=new T.Sphere()
 function select(cam,mirror=false,limit){
  cam.updateMatrixWorld()
  view.setFromProjectionMatrix(matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
  const {x,z}=cam.position,{reach,near:closeRange,level}=select.profile
  const radius=mirror||cam.isOrthographicCamera?0:Math.min(48,closeRange*.62)
  uniforms.branchRange.value=radius
  const R=limit??(mirror?([96,147,196,226,285][level]??226):reach)
  uniforms.visibility.value=R
  const left=Math.max(0,Math.floor((x-R-ox)/q)),right=Math.min(n-1,Math.floor((x+R-ox)/q))
  const top=Math.max(0,Math.floor((z-R-oz)/q)),bottom=Math.min(m-1,Math.floor((z+R-oz)/q))
  let count=0,close=0,distant=0,detailed=0
  for(let i=left;i<=right;i++)for(let j=top;j<=bottom;j++){
   const t=tiles[i+j*n]
   const dx=t.x-x,dz=t.z-z
   if(dx*dx+dz*dz>(R+46)**2)continue
   if(view.intersectsBox(t.ground))ground.entries.setXY(count++,t.i,t.j)
   if(!t.trees.length||!view.intersectsBox(t.bounds))continue
   for(let k of t.trees){
    const a=grove[k],b=grove[k+1],c=grove[k+2],h=grove[k+3]
    const d2=(x-a)*(x-a)+(z-c)*(z-c)
    if(d2>(R*.77+6)**2)continue
    // A whole forest tile can be visible through one corner. Cull the
    // costly branch mesh per tree, including its lean and wind motion.
    if(d2<radius*radius&&d2<25*h*h){
     crown.center.set(a,b+.5*h,c);crown.radius=.63*h
     if(view.intersectsSphere(crown))limbs.entries.setXYZW(detailed++,a,b,c,h)
    }
    if(d2<closeRange*closeRange&&!mirror)near.entries.setXYZW(close++,a,b,c,h)
    else far.entries.setXYZW(distant++,a,b,c,h)
   }
  }
  ground.flush(count);near.flush(close);far.flush(distant);limbs.flush(detailed)
 }
 select.shadowTrees=()=>{
  const mat=new T.ShaderMaterial({uniforms:{fir:uniforms.fir,time:uniforms.time,branchRange:uniforms.branchRange},vertexShader:pineVS,
   fragmentShader:`uniform sampler2D fir; varying vec2 atlas;
    void main(){if(texture2D(fir,atlas).a<.43)discard;gl_FragColor=vec4(1.);}`,side:T.DoubleSide,colorWrite:false})
  const mesh=new T.Mesh(near.g,mat);mesh.frustumCulled=false;return mesh
 }
 return select
}
