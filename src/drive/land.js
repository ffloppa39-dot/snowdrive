import * as T from 'three'
import {air,beams,hillside} from './light.js'
import {clamp} from './physics.mjs'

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
 if(night>.5)ice*=vec3(.028,.055,.118)+reflectedGold(world)+lamps(world);
 else if(d<(highBeam>.5?162.:56.))ice+=lamps(world);
 ice=distanceFog(ice,world,d);
 gl_FragColor=vec4(ice,1.);
}`
const pineVS=`
uniform float time;
attribute vec4 tree;
varying vec2 atlas;
varying float brightness;
varying vec3 world;
void main(){
 vec2 r=normalize(cameraPosition.xz-tree.xz+vec2(.001));
 vec2 a=vec2(r.y,-r.x);
 float seed=fract(tree.x*.239+tree.z*.547);
 float turn=position.z;
 float th=turn*(.88+.105*seed);
 a=a*cos(th)+r*sin(th);
 float width=tree.w*(.452+.204*fract(seed*22.034)+.189*(1.-smoothstep(1.8,6.4,tree.w)));
 vec2 xz=tree.xz+width*(a*position.x+r*(.42-abs(position.x))*.115);
 xz+=(seed-.5)*tree.w*.099*vec2(.69,-.33)*position.y;
 float phase=time*1.63+tree.x*.11+tree.z*.073;
 float sway=sin(phase)*.005+sin(phase*2.48+seed*5.)*.0026;
 xz+=vec2(-.91,.43)*sway*tree.w*position.y*position.y;
 world=vec3(xz.x,tree.y+tree.w*position.y,xz.y);
 float col=floor(seed*4.);
 float side=fract(12.*seed)<.5?-1.:1.;
 if(turn!=0.)side=-side;
 atlas=vec2((col+.5+position.x*side*.994)*.25,position.y);
 brightness=(.891+.288*fract(seed*63.214))*(.64+.44*position.y)*(1.-abs(turn)*.07);
 gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`
const pineFS=air+beams+`
uniform sampler2D fir;
varying vec2 atlas;
varying float brightness;
varying vec3 world;
void main(){
 vec4 tex=texture2D(fir,atlas);
 float d=length(world-cameraPosition);
 float fade=1.-smoothstep(.57*visibility,.77*visibility,d);
 float alpha=smoothstep(.19,.66,tex.a)*fade;
 if(alpha<(level<.5?.51:.06))discard;
 vec3 base=toLinear(mix(vec3(.043,.079,.146),tex.rgb*brightness*vec3(.91,.97,1.04),.96));
 if(night>.5)base*=vec3(.032,.06,.125)+lamps(world)+reflectedGold(world)*1.25;
 else{
  // Golden HDR sunset rim on snow-laden upper spruce branches
  float crown=smoothstep(.45,.99,atlas.y)*smoothstep(.26,.73,tex.r);
  base+=vec3(.24,.105,.028)*crown;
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
 function forest(turns,levels=1){
  const p=[],idx=[]
  for(let turn of turns)for(let j=0;j<=levels;j++)for(let i=0;i<=2;i++){
   let v=p.length/3
   p.push(i*.5-.5,j/levels,turn)
   if(i<2&&j<levels)idx.push(v,v+1,v+3,v+1,v+4,v+3)
  }
  return batch(scene,uniforms,p,idx,pineVS,pineFS,'tree',4,grove.length/4,true)
 }
 const far=forest([0]),near=forest([0,1,-1],3)
 const view=new T.Frustum(),matrix=new T.Matrix4()
 function select(cam,mirror=false,limit){
  cam.updateMatrixWorld()
  view.setFromProjectionMatrix(matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
  const {x,z}=cam.position,{reach,near:closeRange,level}=select.profile
  const R=limit??(mirror?([96,147,196,226,285][level]??226):reach)
  uniforms.visibility.value=R
  const left=Math.max(0,Math.floor((x-R-ox)/q)),right=Math.min(n-1,Math.floor((x+R-ox)/q))
  const top=Math.max(0,Math.floor((z-R-oz)/q)),bottom=Math.min(m-1,Math.floor((z+R-oz)/q))
  let count=0,close=0,distant=0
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
    if(d2<closeRange*closeRange&&!mirror)near.entries.setXYZW(close++,a,b,c,h)
    else far.entries.setXYZW(distant++,a,b,c,h)
   }
  }
  ground.flush(count);near.flush(close);far.flush(distant)
 }
 select.shadowTrees=()=>{
  const mat=new T.ShaderMaterial({uniforms:{fir:uniforms.fir,time:uniforms.time},vertexShader:pineVS,
   fragmentShader:`uniform sampler2D fir; varying vec2 atlas;
    void main(){if(texture2D(fir,atlas).a<.43)discard;gl_FragColor=vec4(1.);}`,side:T.DoubleSide,colorWrite:false})
  const mesh=new T.Mesh(near.g,mat);mesh.frustumCulled=false;return mesh
 }
 return select
}
