// Crushed snow sticks to the exterior below the cap. Use the actual
// bumper, door and wheel arch triangles, with one draw for all panels.
import * as T from 'three'
import {columns,levels,rise,sillLoad} from './sills.mjs'
export function slush(body,grain,night){
 const coat=sillLoad(),pos=[],normal=[],index=[]
 const names=['Nero','Edge','Seam','Gasket','Carbon','Grille','Well','HeadlampGlass']
 for(const p of body.children){
  if(!names.includes(p.material?.name))continue
  const {position:a,normal:b}=p.geometry.attributes,indices=p.geometry.index.array
  const map=new Int32Array(a.count).fill(-1)
  for(let j=0;j<indices.length;j+=3){
   const x=indices[j],y=indices[j+1],z=indices[j+2]
   if(Math.min(a.getY(x),a.getY(y),a.getY(z))>1.02)continue
   if(Math.max(Math.abs(a.getX(x)),Math.abs(a.getX(y)),Math.abs(a.getX(z)))<1.88&&
      Math.max(Math.abs(a.getZ(x)),Math.abs(a.getZ(y)),Math.abs(a.getZ(z)))<.77)continue
   for(let k=j;k<j+3;k++){
    const v=indices[k]
    if(map[v]<0){
     map[v]=pos.length/3
     pos.push(a.getX(v),a.getY(v),a.getZ(v))
     normal.push(b.getX(v),b.getY(v),b.getZ(v))
    }
    index.push(map[v])
   }
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));g.setIndex(index)
 const coating=new T.DataTexture(coat.pixels(),columns,levels,T.RGFormat)
 coating.minFilter=coating.magFilter=T.LinearFilter;coating.wrapS=T.RepeatWrapping
 coating.needsUpdate=true
 const strip=`
  uniform sampler2D coating,grain;
  varying vec3 panel;
  // Same projection as perimeter() in sills.mjs.
  vec2 stripAt(vec3 p){
   float u=-p.z,v=-p.x;
   float r=max(.0001,max(abs(u)/.98,abs(v)/2.32));
   float a=abs(u)/r,b=v/r;
   float d=b>2.31999?a:b< -2.31999?6.60-a:3.30-b;
   return vec2((u<0.?13.2-d:d)/13.2,p.y/${(levels*rise).toFixed(3)});
  }`
 const mesh=new T.Mesh(g,new T.ShaderMaterial({
  uniforms:{night,coating:{value:coating},grain:{value:grain}},
  transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
  polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  vertexShader:strip+`
   void main(){
    panel=position;
    float h=texture2D(coating,stripAt(panel)).r;
    vec3 rise=normal*(.0013+.008*smoothstep(.16,1.,h));
    gl_Position=projectionMatrix*modelViewMatrix*vec4(panel+rise,1.);
   }`,
  fragmentShader:strip+`
   uniform float night;
   void main(){
    vec2 st=stripAt(panel);
    vec2 uv=vec2((panel.x+.57*panel.z),panel.y-.18*panel.z);
    vec3 crust=texture2D(grain,uv*.063).rgb-.5;
    vec3 flakes=texture2D(grain,uv*.294+crust.gr*.017).rgb-.5;
    vec3 chips=texture2D(grain,uv*1.51+flakes.bb*.019).rgb-.5;
    vec2 field=texture2D(coating,st+vec2(.009,.098)*(crust.gr+.38*flakes.rg)).rg;
    float wet=field.g;
    float height=field.r;
    float side=max(abs(panel.z)-.79,(abs(panel.x)-1.865)*.36);
    float reach=smoothstep(.006,.104,side)*(1.-smoothstep(.83,1.003,panel.y));
    float rind=.632*crust.b+.577*flakes.b+.56*chips.b;
    float lower=1.-smoothstep(.31,.868,panel.y+.14*crust.r);
    float depth=height*(.51+.56*lower+.93*rind+.15*crust.g);
    float solid=smoothstep(.29,.58,depth);
    float speck=smoothstep(.642,.962,flakes.r+.78*chips.g+.221*crust.b+.53*height)*smoothstep(.07,.44,height);
    float damp=wet*(.13+.076*chips.b+.11*flakes.r);
    float coverage=max(solid,speck);
    float alpha=reach*max(coverage,damp);
    if(alpha<.012)discard;
    float sun=.78+.131*panel.y+.125*crust.r+.184*flakes.r+.149*chips.r+.061*lower;
    vec3 white=vec3(sun-.029,sun-.014,sun+.033);
    vec3 shadow=vec3(.26,.312,.394)+.18*chips.g;
    vec3 col=pow(max(mix(shadow,white,smoothstep(.0,.83,coverage)),vec3(0.)),vec3(2.2));
    if(night>.5)col*=vec3(.025,.031,.039);
    gl_FragColor=vec4(col,alpha);
   }`
 }))
 mesh.name='Packed snow along the sills';mesh.visible=false;mesh.renderOrder=3
 body.add(mesh)
 let revision=-1
 function draw(inside,warm){
  mesh.visible=warm||coat.active&&!inside
  if(!mesh.visible||revision===coat.revision)return
  revision=coat.revision
  coat.pixels();coating.needsUpdate=true
 }
 return {coat,draw}
}
