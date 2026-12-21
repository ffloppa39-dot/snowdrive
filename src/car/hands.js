import * as T from 'three'
import {gripPose,reachAngle,rimRadius} from './grip.mjs'

// In the column frame X goes to the passenger, Y follows the tilted
// plane of the wheel, Z points back along the shaft towards the driver.
const axis=new T.Vector3(1,.347,0).normalize()
const right=new T.Vector3(0,0,-1)
const up=new T.Vector3().crossVectors(axis,right)
const basis=new T.Matrix4().makeBasis(right,up,axis)
const tau=Math.PI*2
const leather=0x26262a,thread=0xb82720,rib=0x141518,cloth=0x1f2023

// Skin the thumb around its saddle joint. A second target uncurls the
// fingertips behind the rim during a shuffle. Both poses use the same
// topology and vertex normals as the sculpt, with GPU interpolation.
function articulate(geometry){
 const pos=geometry.attributes.position,normal=geometry.attributes.normal
 const point=new T.Vector3(),delta=new T.Vector3(),q=new T.Quaternion()
 const pivot=new T.Vector3(-.007,-.006,.062)
 const axis=new T.Vector3(0,1,0)
 const extend=new T.Quaternion().setFromUnitVectors(
  new T.Vector3(-.018,.044,-.044).normalize(),new T.Vector3(-.062,.019,-.032).normalize())
 const smooth=T.MathUtils.smoothstep
 const positions=[],normals=[]
 for(const press of [true,false]){
  const shape=new T.BufferGeometry()
  shape.setIndex(geometry.index)
  const target=pos.clone()
  shape.setAttribute('position',target)
  for(let i=0;i<pos.count;i++){
   point.fromBufferAttribute(pos,i)
   const {x,y,z}=point
   if(press){
    const w=smooth(-x+.15*y,.002,.026)*smooth(z,.001,.018)*smooth(y,-.027,.01)*
     (1-smooth(z,.046,.079))
    q.identity().slerp(extend,w)
    point.sub(pivot).applyQuaternion(q).add(pivot)
    point.x-=.006*w
   }else{
    const w=1-smooth(z,-.026,.008)
    point.x-=.034
    point.applyAxisAngle(axis,-.66*w)
    point.x+=.034
   }
   target.setXYZ(i,point.x,point.y,point.z)
  }
  shape.computeVertexNormals()
  for(const [base,morph] of [[pos,target],[normal,shape.attributes.normal]]){
   for(let i=0;i<pos.count;i++){
    delta.fromBufferAttribute(morph,i).sub(point.fromBufferAttribute(base,i))
    morph.setXYZ(i,delta.x,delta.y,delta.z)
   }
  }
  positions.push(target)
  normals.push(shape.attributes.normal)
 }
 geometry.morphTargetsRelative=true
 geometry.morphAttributes.position=positions
 geometry.morphAttributes.normal=normals
}

// Rest coordinates follow the folds, so the cuff, seams and woven grain
// remain attached to the sleeve as the elbow flexes.
function jacket(){
 const m=new T.MeshStandardMaterial({roughness:.88,vertexColors:true,envMapIntensity:.2})
 m.name='Jacket'
 m.onBeforeCompile=shader=>{
  shader.vertexShader='attribute vec3 tailor; varying vec3 vFabric;\n'+
   shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFabric=tailor;')
  shader.fragmentShader='varying vec3 vFabric;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
   #include <normal_fragment_maps>
   {
    vec2 uv=vec2(atan(vFabric.x,vFabric.y)*42.,vFabric.z);
    float fabric=smoothstep(32.,41.,uv.y);
    float density=1.-smoothstep(.55,1.9,fwidth(uv.x)+fwidth(uv.y));
    float weave=sin(uv.x*6.8+uv.y*2.1)*sin(uv.y*6.7);
    float lint=fract(52.982*fract(dot(floor(uv*1.9),vec2(.0671,.00584))))-.5;
    float seam=abs(uv.x+22.+2.5*sin(uv.y*.036));
    float join=1.-smoothstep(.55,2.,seam);
    float stitch=(1.-smoothstep(.16,.72,abs(seam-2.5)))*step(.43,fract(uv.y*.26));
    float cuff=1.-smoothstep(.2,.77,abs(uv.y-12.));
    float ribbed=smoothstep(18.,23.,uv.y)*(1.-smoothstep(33.,39.,uv.y));
    diffuseColor.rgb*=1.+fabric*(.33*density*weave+.44*lint-.5*join+.68*stitch)
       +.19*ribbed*sin(uv.x*3.9)+cuff*step(.34,fract(uv.x*.25))*.95;
    roughnessFactor-=.34*(1.-fabric);
   }`)
 }
 return m
}

// Cross sections along the cuff and coat. The wrist belongs to the
// moving grip, the elbow stays below and to the side of the driver.
function sleeve(side,material){
 const sections=[
  [-.021,.024,.026,rib],[-.011,.03,.035,rib],[-.007,.032,.039,leather],
  [-.005,.033,.04,thread],[-.003,.033,.04,thread],[-.002,.032,.039,leather],
  [.001,.033,.04,leather],[.015,.032,.039,leather],[.018,.033,.04,rib],
  [.020,.033,.041,rib],[.022,.034,.041,leather],[.027,.032,.038,rib],
  [.033,.032,.038,rib],[.035,.037,.043,rib],[.039,.04,.045,cloth],
  [.044,.041,.047,cloth],[.05,.04,.046,cloth],[.052,.039,.045,rib],
  [.055,.04,.046,cloth],[.063,.044,.049,cloth],[.069,.044,.049,cloth],
  [.074,.042,.047,cloth],[.078,.042,.047,cloth],[.089,.048,.052,cloth],
  [.099,.049,.053,cloth],[.109,.047,.052,cloth],[.119,.046,.051,cloth],
  [.129,.048,.054,cloth],[.147,.052,.056,cloth],[.154,.051,.055,cloth],
  [.172,.054,.058,cloth],[.188,.056,.061,cloth],[.22,.059,.062,cloth],
  [.255,.062,.064,cloth],[.29,.063,.065,cloth],[.34,.064,.066,cloth],
  [.39,.062,.065,cloth],[.48,.062,.064,cloth]
 ]
 const g=new T.BufferGeometry(),sides=32,faces=[],cols=[],offsets=[],tailor=[]
 const pos=new T.BufferAttribute(new Float32Array(sections.length*sides*3),3).setUsage(T.DynamicDrawUsage)
 const color=new T.Color()
 for(let i=0;i<sections.length;i++){
  const [d,w,h,tone]=sections[i]
  for(let j=0;j<sides;j++){
   const angle=tau*j/sides,index=i*sides+j,next=i*sides+(j+1)%sides
   const fold=d>.035?.03*Math.sin(5*angle+33*d)+.046*Math.sin(7*angle-19*d)+.027*Math.cos(3*angle+84*d):.009*Math.cos(4*angle+90*d)
   offsets.push([Math.cos(angle)*w*(1+fold),Math.sin(angle)*h*(1+fold),d>.035?.006*Math.sin(2*angle+37*d)+.004*Math.sin(4*angle-24*d):0])
   tailor.push(side*Math.cos(angle),Math.sin(angle),d*1000)
   color.set(tone).multiplyScalar(1+fold*2.9)
   cols.push(color.r,color.g,color.b)
   if(i)faces.push(index-sides,next-sides,index,next-sides,next,index)
  }
 }
 g.setAttribute('position',pos);g.setAttribute('color',new T.Float32BufferAttribute(cols,3));g.setIndex(faces)
 g.setAttribute('tailor',new T.Float32BufferAttribute(tailor,3))
 const mesh=new T.Mesh(g,material)
 mesh.castShadow=mesh.receiveShadow=true
 mesh.frustumCulled=false
 const wrist=new T.Vector3(),elbow=new T.Vector3(),line=new T.Vector3(),tangent=new T.Vector3()
 const a=new T.Vector3(),b=new T.Vector3(),hint=new T.Vector3(),centre=new T.Vector3(),p=new T.Vector3()
 function flex(grip){
  wrist.set(.009,-.045,.093).applyMatrix4(grip.matrix)
  elbow.set(side*.214,-.304,.389)
  line.subVectors(elbow,wrist).normalize()
  hint.set(1,side*.28,0).applyQuaternion(grip.quaternion)
  let k=0
  for(const [d] of sections){
   const f=Math.exp(-Math.max(0,d)*14)
   tangent.set(side*.05,-.72,.78).applyQuaternion(grip.quaternion).lerp(line,1-f).normalize()
   if(!k)centre.copy(wrist).addScaledVector(tangent,d)
   else centre.addScaledVector(tangent,d-sections[k/sides-1][0])
   b.crossVectors(tangent,hint).normalize()
   a.crossVectors(b,tangent).normalize()
   for(let j=0;j<sides;j++){
    const [x,y,z]=offsets[k]
    p.copy(centre).addScaledVector(a,x).addScaledVector(b,y).addScaledVector(tangent,z)
    pos.setXYZ(k++,p.x,p.y,p.z)
   }
  }
  pos.needsUpdate=true;g.computeVertexNormals()
 }
 return {mesh,flex}
}

// Seams, perforated leather and a contrasting welt along the thumb gusset.
// Texture coordinates are local to the sculpt, including during a regrip.
const seams=`
 {
 vec3 p=vPart*1000.;
 float s=p.z*.8-p.y*.6;
 float across=p.x+.14*p.z+.06*p.y;
 float border=across-16.-6.4*sin(s*.052+.4)+.038*s;
 float aa=max(.16,fwidth(border)*.5);
 float welt=1.-smoothstep(1.13-aa,1.13+aa,abs(border));
 float dash=1.-smoothstep(.25,.47,abs(fract(s*.17)-.5));
 float stitch=(1.-smoothstep(.37-aa,.37+aa,abs(abs(border)-3.1)))*dash;
 float panel=smoothstep(-2.,2.,border)*smoothstep(8.,23.,p.z);
 vec2 uv=vec2(across+(.45*p.y+.22*p.z),s)*.183;
 uv.x+=.5*mod(floor(uv.y),2.);
 float poreDist=length(fract(uv)-.5);
 float pore=(1.-smoothstep(.13,.23,poreDist))*panel;
 float crease=1.-smoothstep(0.,1.75,abs(border+1.75));
 diffuseColor.rgb*=(1.+.28*panel)*(1.-.9*pore)*(1.-.55*crease);
 normal=normalize(normal+.18*(normalize(dFdx(-vViewPosition))*dFdx(pore)+normalize(dFdy(-vViewPosition))*dFdy(pore)));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.39,.013,.009),welt);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.41,.34,.27),stitch*.78);
 roughnessFactor+=.07*panel+.08*pore;
 }
`

export function driverHands(cabin,wheel,geometry){
 // A missing accessory should not prevent loading the pass or the car.
 if(!geometry)return {update(){},read:()=>({visible:false,grips:[]})}
 articulate(geometry)
 const stage=new T.Group()
 stage.position.copy(wheel.position);stage.quaternion.setFromRotationMatrix(basis)
 stage.name='DriverHands';stage.visible=false;cabin.add(stage)
 const material=new T.MeshStandardMaterial({color:0x303032,roughness:.47,metalness:.015,vertexColors:true,envMapIntensity:.48})
 material.name='DrivingGlove'
 material.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+seams)
 }
 const fabric=jacket()
 const hands=[-1,1].map(side=>{
  const arm=sleeve(side,fabric),grip=new T.Mesh(geometry,material)
  grip.name=side<0?'LeftHand':'RightHand'
  grip.castShadow=grip.receiveShadow=true
  grip.scale.x=side
  stage.add(grip,arm.mesh)
  return {side,arm,grip,pose:{}}
 })
 let reaching=0,lastTurn
 function update(inside,turn,engine){
  stage.visible=inside
  if(!inside){reaching=0;lastTurn=undefined;return}
  const reach=engine?.reach||0
  if(!reach&&!reaching&&lastTurn===turn)return
  lastTurn=turn
  if(!reach)reaching=0
  for(const {side,pose} of hands)gripPose(turn,side,pose)
  if(reach&&!reaching){
   // Choose once per press. Near the bottom of the wheel the shorter
   // path can put the wrist past the other arm, so prefer its own side.
   const gap=({pose,side})=>{
    const target=reachAngle(turn,side)
    return Math.abs(target)>1.8?Infinity:Math.abs(target-pose.angle)
   }
   reaching=gap(hands[0])<gap(hands[1])?-1:1
  }
  for(const {side,arm,grip,pose} of hands){
   const target=reachAngle(turn,side)
   // Even a long reach must make contact. Only back off if the wheel
   // turns the switch beyond this wrist's range during the gesture.
   const press=side===reaching?reach*(1-T.MathUtils.smoothstep(Math.abs(target),1.8,2.25)):0
   pose.press=press
   pose.angle+=(target-pose.angle)*press
   const angle=pose.angle
   if(press)pose.r=rimRadius(angle-turn*side)
   // Close the fingers again at contact, even halfway through a shuffle.
   const release=Math.max(pose.release*(1-press),4*press*(1-press))
   const dist=pose.r+.007*release
   grip.position.set(side*Math.cos(angle)*dist,Math.sin(angle)*dist,.016*release)
   grip.rotation.set(-.10*release,-side*.18*release,angle*side,'ZXY')
   grip.morphTargetInfluences[0]=press
   grip.morphTargetInfluences[1]=release
   grip.updateMatrix();arm.flex(grip)
  }
 }
 function read(){
  return {visible:stage.visible,grips:hands.map(({pose,grip})=>({...pose,at:grip.position.toArray()}))}
 }
 return {update,read}
}
