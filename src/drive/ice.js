import * as T from 'three'
import {rng} from './pass.mjs'
import {clamp} from './physics.mjs'
import {beads} from './wetglass.mjs'
import {W,H} from './slab.mjs'

// Build radial ice plates as solid hexagonal prisms with tapered branches
// and raised facets. The side faces remain visible when the sheet is seen
// obliquely or a crystal is still tumbling towards the windscreen.
function dendrite(type){
 const vertices=[],indices=[]
 const point=(x,y,z)=>vertices.push(x,y,z)
 function arm(x,y,a,length,width,tip,h){
  const c=Math.cos(a),s=Math.sin(a),start=vertices.length/3
  for(const [t,w] of [[0,width],[length,tip]]){
   const cx=x+t*c,cy=y+t*s
   point(cx-w*s,cy+w*c,0);point(cx,cy,h);point(cx+w*s,cy-w*c,0);point(cx,cy,-h*.69)
  }
  for(let i=0;i<4;i++){
   const j=start+i,k=start+((i+1)%4)
   indices.push(j,k,k+4,j,k+4,j+4)
  }
  indices.push(start,start+2,start+1,start,start+3,start+2,start+4,start+5,start+6,start+4,start+6,start+7)
 }
 for(let i=0;i<6;i++){
  const a=i*Math.PI/3
  arm(0,0,a,1,type===1?.185:.107,.042,.082)
  for(const side of [-1,1]){
   const branch=(at,len,w)=>arm(at*Math.cos(a),at*Math.sin(a),a+side*Math.PI/3,len,w,.012,.038)
   if(type===0){branch(.29,.34,.054);branch(.57,.295,.046);branch(.775,.14,.033)}
   else if(type===1){branch(.38,.43,.09);branch(.64,.24,.068)}
   else{branch(.23,.57,.054);branch(.55,.38,.037)}
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(indices)
 const facets=g.toNonIndexed();g.dispose();facets.computeVertexNormals()
 return facets
}
function fragment(){
 const g=new T.IcosahedronGeometry(1,3),p=g.attributes.position
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
  const r=.89+.14*Math.sin(5*x+4*z)*Math.cos(7*y-z)+.083*Math.sin(12*z+5*x)
  p.setXYZ(i,r*x+.15*y,r*y,r*z-.17*x*y)
 }
 g.computeVertexNormals()
 return g
}

export function ice(body,rig,glass,grain,night){
 const material=new T.ShaderMaterial({
  uniforms:{night,grain:{value:grain}},
  side:T.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,
  vertexShader:`
   varying vec3 world,n,shape,phase;
   void main(){
    phase=instanceColor;shape=position;
    // Non-uniform growth and chipped tips, fixed to the crystal.
    vec3 pos=position;
    if(phase.g<.5){
     float r=length(pos.xy),a=atan(pos.y,pos.x+.00001);
     pos.xy*=1.+r*(.17*sin(3.*a+31.*phase.b)+.12*cos(5.*a-51.*phase.b));
     pos.z+=r*r*.11*sin(4.*a+15.*phase.b);
    }
    vec4 w=modelMatrix*instanceMatrix*vec4(pos,1.);
    world=w.xyz;
    vec3 scale=vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),
     dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz));
    vec3 norm=mix(normal,normalize(position),.87*phase.g);
    n=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*(norm/max(scale,vec3(1.e-10))));
    gl_Position=projectionMatrix*viewMatrix*w;
   }`,
  fragmentShader:`
   varying vec3 world,n,shape,phase;
   uniform sampler2D grain;
   uniform float night;
   void main(){
    vec3 eye=normalize(cameraPosition-world),sun=normalize(vec3(6.,3.6,4.));
    vec3 tint=mix(vec3(1.),vec3(.118,.123,.13),night);
    vec3 face=faceforward(normalize(n),-eye,normalize(n));
    if(phase.g>.5){
     vec2 uv=shape.xy+shape.z*vec2(.57,-.37)+phase.b;
     vec3 grit=texture2D(grain,uv*.076).rgb-.5;
     vec3 dust=texture2D(grain,uv*.30+.018*grit.gb).rgb-.5;
     float rim=smoothstep(-.08,.4,dot(face,eye)+.49*grit.b+.32*dust.r);
     float milky=.844+.067*face.y+.042*dot(face,sun)+.122*grit.r+.133*dust.b;
     vec3 mLin=pow(max(vec3(milky-.036,milky-.011,milky+.046),vec3(0.)),vec3(2.2));
     gl_FragColor=vec4(tint*mLin,phase.r*rim);
     return;
    }
    float cloud=texture2D(grain,shape.xy*.059+phase.b).r;
    float scatter=.37+.46*abs(dot(face,sun))+.12*abs(face.y)+.27*(cloud-.5);
    float sparkle=pow(max(.0,dot(face,normalize(sun+eye))),28.);
    float rim=pow(1.-max(0.,dot(eye,face)),3.);
    vec3 c=pow(max(mix(vec3(.38,.493,.662),vec3(1.08,1.12,1.18),scatter),vec3(0.)),vec3(2.2))+vec3(1.6,1.35,1.0)*sparkle+.22*rim;
    c=mix(c,vec3(dot(c,vec3(.28,.6,.12))),night*.91);
    gl_FragColor=vec4(c*tint,phase.r*clamp(.5+.48*cloud+.15*rim,.0,1.));
   }`
 })
 const tint=new T.Color()
 const group=[dendrite(0),dendrite(1),dendrite(2),fragment()].map(g=>{
  const mesh=new T.InstancedMesh(g,material,beads)
  mesh.setColorAt(0,tint)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.instanceColor.setUsage(T.DynamicDrawUsage)
  mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=7.5;body.add(mesh);return mesh
 })
 const orient=new T.Matrix4(),obj=new T.Object3D()
 const u=new T.Vector3(),v=new T.Vector3(),n=new T.Vector3(),landing=new T.Vector3(),probe={}
 let landed=0,flying=0
 function draw(enabled,show,warm){
  flying=landed=0
  for(const mesh of group){mesh.count=0;mesh.visible=false}
  if(!enabled)return
  // Compile the instanced shader on the parked frame, before the first
  // flake meets the windshield. A zero-size instance produces no pixels.
  if(warm&&!glass.active){
   const mesh=group[0]
   mesh.count=1;mesh.visible=true;mesh.setMatrixAt(0,orient.makeScale(0,0,0));mesh.instanceMatrix.needsUpdate=true
   return
  }
  if(!glass.active)return
  for(const p of glass.pool){
   if(!p.life||p.kind!==1)continue
   const air=p.age<0
   if(!air&&(!show||p.flake<.055||p.width<.0018))continue
   const crystal=p.crystal
   // Loose lumps compress into the connected, displaced film on impact.
   // The separate moving solid only survives through that short transfer.
   const flatten=crystal||air?1:clamp(1-p.age/.128)
   if(!flatten)continue
   const mesh=group[crystal?Math.floor(p.seed)%3:3]
   // Use the exact camber under each crystal, including the lateral
   // slope towards the two A pillars. This is also the wipers' surface.
   rig.contact(p,landing)
   if(!Number.isFinite(landing.x))continue
   let opacity
   if(air){
    const f=1+p.age/p.flight,q=1-f
    const rise=(4.905*p.flight*p.flight+(p.crystal?.095:.77+.37*Math.sin(p.seed)))*f*q
    obj.position.set(p.fromX*q+landing.x*f,p.fromY*q+landing.y*f+rise,p.fromZ*q+landing.z*f+p.sx*q*.21)
    obj.rotation.set(p.spin+f*3.95,p.seed+f*1.53,p.spin+f*4.41)
    const r=p.r*(crystal?.9:.53+.34*p.flow)
    obj.scale.set(r,r*(1.19-f*.29),r*.89)
    opacity=clamp(f*6)*.94;flying++
   }else{
    probe.u=p.u-.001;probe.v=p.v;rig.contact(probe,u).sub(landing).normalize()
    probe.u=p.u;probe.v=p.v+.001;rig.contact(probe,v).sub(landing).normalize()
    n.crossVectors(u,v).normalize()
    if(!Number.isFinite(n.x))continue
    v.crossVectors(n,u)
    orient.makeBasis(u,v,n);obj.quaternion.setFromRotationMatrix(orient);obj.rotateZ(-p.angle)
    const size=crystal?1.05:.82
    const high=p.width*(crystal?.48:.43*flatten)*p.flake
    obj.scale.set(p.width*size,p.height*size,high)
    obj.position.copy(landing).addScaledVector(n,.00066+high*(crystal?.18:.56))
    const cell=clamp(Math.floor(p.v*H/.96),0,H-1)*W+clamp(Math.floor((p.u+.8)*W/1.6),0,W-1)
    const exposed=1-clamp(glass.layer.depth[cell]/.019)
    opacity=(crystal?.62:.88)*clamp(p.flake*1.71)*flatten*exposed
    if(opacity<.01)continue
    landed++
   }
   obj.updateMatrix()
   mesh.setMatrixAt(mesh.count,obj.matrix);mesh.setColorAt(mesh.count++,tint.setRGB(opacity,crystal?0:1,p.seed%1))
  }
  for(const mesh of group)if(mesh.count){
   mesh.visible=true
   for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
    attr.clearUpdateRanges();attr.addUpdateRange(0,mesh.count*attr.itemSize);attr.needsUpdate=true
   }
  }
 }
 return {draw,read:()=>({landed,flying})}
}

// Subdivide the actual GLB triangles, retaining the edge of the windshield.
// The snow and slush can then produce a connected shell with changing depth.
export function refinedPane(geometry){
 const source=geometry.attributes.position,index=geometry.index.array
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),p=new T.Vector3()
 const xyz=[],indices=[],n=5
 for(let k=0;k<index.length;k+=3){
  a.fromBufferAttribute(source,index[k]);b.fromBufferAttribute(source,index[k+1]);c.fromBufferAttribute(source,index[k+2])
  for(let i=0;i<=n;i++)for(let j=0;j<=n-i;j++){
   const now=xyz.length/3,next=now+n-i+1
   p.copy(a).multiplyScalar(1-(i+j)/n).addScaledVector(b,i/n).addScaledVector(c,j/n)
   xyz.push(p.x,p.y,p.z)
   if(j<n-i)indices.push(now,next,now+1)
   if(j<n-i-1)indices.push(next,next+1,now+1)
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setIndex(indices)
 return g
}
