import * as T from 'three'

function panel(material,w,h){
 const original=material.map.image
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
 const ctx=canvas.getContext('2d')
 const map=new T.CanvasTexture(canvas);map.flipY=false;map.colorSpace=T.SRGBColorSpace
 map.anisotropy=4;material.map=map;material.needsUpdate=true
 return {ctx,map,original}
}
// The needle in the car sweeps 270 degrees clockwise, from six o'clock
// at idle-off to three o'clock at 10,000 rpm. Light the engraved markings
// on a separate face so the daytime yellow dial stays completely intact.
function nightDial(){
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=1024
 const g=canvas.getContext('2d')
 g.translate(512,512)
 const satin=g.createRadialGradient(0,0,62,0,0,500)
 for(const [x,c] of [[0,'#100b09'],[.60,'#221616'],[.69,'#110e0f'],[.93,'#281815'],[1,'#090709']]){
  satin.addColorStop(x,c)
 }
 g.fillStyle=satin;g.fillRect(-512,-512,1024,1024)
 const amber='#ff8f42',red='#ff3314'
 function arc(r,from,to,color,width){
  g.beginPath();g.arc(0,0,r,from,to)
  g.lineWidth=width;g.strokeStyle=color;g.stroke()
 }
 const start=Math.PI*.5,step=Math.PI*.15,limit=start+step*8
 arc(332,0,Math.PI*2,'#6c351c',4)
 arc(459,start,limit,amber,5)
 arc(458,limit,start+10*step,red,12)
 g.textAlign='center';g.textBaseline='middle'
 g.shadowBlur=16;g.shadowColor='#ff4d1fb0'
 for(let i=0;i<=50;i++){
  const major=i%5===0,a=start+step*i/5
  const x=Math.cos(a),y=Math.sin(a),colour=i>=40?red:amber
  const inner=major?399:427
  g.beginPath();g.moveTo(inner*x,inner*y);g.lineTo(449*x,449*y)
  g.strokeStyle=colour;g.lineWidth=major?13:6;g.stroke()
  if(major){
   g.font='bold 74px Arial';g.fillStyle=i>=40?red:'#ffa757'
   g.fillText(String(i/5),363*x,363*y+4)
  }
 }
 g.font='bold 35px Arial';g.fillStyle='#f47f37'
 g.fillText('RPM',171,-23)
 g.font='bold 30px Arial';g.fillText('× 1000',172,18)
 const t=new T.CanvasTexture(canvas)
 t.flipY=false;t.colorSpace=T.SRGBColorSpace;t.anisotropy=8
 return t
}

export function readouts(mats,night){
 const speed=panel(mats.InfoR,512,312),trans=panel(mats.GearFace,160,144)
 const dial=mats.DialFace,dayFace=dial.map
 let lastSpeed=-1,lastGear='',backlit
 return (km,gear)=>{
  dial.map=night.value?(backlit??=nightDial()):dayFace
  const rounded=Math.round(km)
  if(lastSpeed!==rounded){
   lastSpeed=rounded
   const g=speed.ctx
   g.drawImage(speed.original,0,0,512,312)
   const fill=g.createRadialGradient(253,19,0,255,135,253)
   fill.addColorStop(0,'#102946');fill.addColorStop(1,'#09182e')
   g.fillStyle=fill;g.fillRect(9,54,494,194)
   g.textAlign='center';g.fillStyle='#eef8ff';g.font='500 142px Arial'
   g.fillText(String(rounded),166,181,235)
   g.textAlign='center';g.fillStyle='#d9eaff';g.font='bold 31px Arial';g.fillText('km/h',160,221)
   speed.map.needsUpdate=true
  }
  if(lastGear!==gear){
   lastGear=gear
   const g=trans.ctx
   g.fillStyle='#080f1a';g.fillRect(0,0,160,144)
   g.textAlign='center';g.textBaseline='middle';g.fillStyle=gear==='R'?'#ff674b':'#fff5df'
   g.font='bold 122px Arial';g.fillText(String(gear),80,79)
   trans.map.needsUpdate=true
  }
 }
}

// HalfFloat Linear HDR rear-view & wing mirrors so bright sunset peaks,
// snow glare and golden village garlands behind the car never clip flat.
export function rearView(scene,renderer,root,body,cabin,pack,night){
 const hasHalfFloat=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
 const rtOpts={depthBuffer:true,type:hasHalfFloat?T.HalfFloatType:T.UnsignedByteType}
 const shape=new T.Shape()
 const a=.111,b=.0285,r=.012
 shape.moveTo(-a+r,-b);shape.lineTo(a-r,-b);shape.quadraticCurveTo(a,-b,a,-b+r)
 shape.lineTo(a,b-r);shape.quadraticCurveTo(a,b,a-r,b);shape.lineTo(-a+r,b)
 shape.quadraticCurveTo(-a,b,-a,b-r);shape.lineTo(-a,-b+r);shape.quadraticCurveTo(-a,-b,-a+r,-b)
 const geo=new T.ShapeGeometry(shape,5)
 const target=new T.WebGLRenderTarget(416,108,rtOpts)
 const mat=new T.ShaderMaterial({
  uniforms:{night,mirror:{value:target.texture},rear:{value:pack.rear},crystal:{value:pack.grain}},
  vertexShader:'varying vec2 v;void main(){v=vec2(.5-position.x/.222,.5+position.y/.057);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec2 v; uniform sampler2D mirror,rear,crystal;uniform float night;
   void main(){
    // Auto-dimming electrochromic interior mirror tint in Linear HDR
    vec3 c=texture2D(mirror,v).rgb*vec3(.62,.70,.78)+mix(vec3(.004),vec3(.005,.006,.0075),night);
    float depth=texture2D(rear,vec2(.94-.88*v.x,.06+.88*v.y)).r;
    vec2 uv=v*vec2(1.,.49);
    vec3 clods=texture2D(crystal,uv*.091).rgb-.5;
    float fleck=texture2D(crystal,uv*.373+clods.rg*.017).b-.5;
    vec3 snow=pow(max(vec3(.754,.791,.846)-depth*.139+clods.r*.103+fleck*.105+.051*v.y,vec3(0.)),vec3(2.2));
    if(night>.5)snow*=vec3(.026,.033,.044);
    depth*=1.+.32*clods.g+.19*fleck;
    gl_FragColor=vec4(mix(c,snow,smoothstep(.023,.368,depth)),1.);
   }`
 })
 const mesh=new T.Mesh(geo,mat)
 const normal=new T.Vector3(1,-.055,.28).normalize()
 mesh.position.set(.0825,1.091,0).addScaledVector(normal,.003)
 mesh.lookAt(mesh.position.clone().add(normal))
 mesh.visible=false;cabin.add(mesh)
 const sideGlass=body.children.find(p=>p.isMesh&&p.material.name==='Mirror')
 const reflective=sideGlass.material
 const channels=[target,new T.WebGLRenderTarget(248,144,rtOpts),new T.WebGLRenderTarget(248,144,rtOpts)]
 const live=new T.ShaderMaterial({
  side:T.DoubleSide,
  uniforms:{leftMap:{value:channels[1].texture},rightMap:{value:channels[2].texture}},
  vertexShader:`varying vec3 v;
   void main(){
    float dx=abs(position.z)-1.0014;
    v=vec3(.5+sign(position.z)*dx/.174,.5+(position.y-.9694-dx*.132)/.111,position.z);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`varying vec3 v;uniform sampler2D leftMap,rightMap;
   void main(){
    vec3 c=v.z>0.?texture2D(leftMap,v.xy).rgb:texture2D(rightMap,v.xy).rgb;
    float rim=smoothstep(.36,.53,length(v.xy-.5));
    gl_FragColor=vec4((c*vec3(.78,.86,.95)+.003)*(1.-.18*rim),1.);
   }`
 })
 const views=channels.map((rt,i)=>{
  const sign=i===1?-1:i===2?1:0
  return {rt,sign,cam:new T.PerspectiveCamera(i?27:18.6,rt.width/rt.height,.17,1100),
   origin:new T.Vector3(sign*1.025,i?.985:1.13,i?.056:1.93),
   center:new T.Vector3(sign*1.001,i?.97:1.091,i?.002:.084),
   bounds:new T.Sphere(new T.Vector3(),i?.105:.12),last:-Infinity,count:0,x:null,yaw:null,z:null}
 })
 const frustum=new T.Frustum(),clip=new T.Matrix4()
 let hz=23
 function visible(on){
  mesh.visible=on;sideGlass.material=on?live:reflective
  for(const view of views){view.last=-Infinity;view.x=null}
 }
 return {
  visible,
  configure(profile){
   hz=profile.hz
   for(const view of views){
    const {rt,sign,cam}=view
    rt.setSize(Math.round((sign?248:416)*profile.mirror),Math.round((sign?144:108)*profile.mirror))
    cam.aspect=rt.width/rt.height;cam.far=[110,160,210,245,320][profile.level]??245;cam.updateProjectionMatrix()
    view.last=-Infinity
   }
  },
  update(driver,s,time,prepare){
   driver.updateMatrixWorld()
   frustum.setFromProjectionMatrix(clip.multiplyMatrices(driver.projectionMatrix,driver.matrixWorldInverse))
   const previous=renderer.getRenderTarget()
   root.visible=false
   try{
    for(const view of views){
     const {rt,sign,cam,bounds}=view
     bounds.center.copy(view.center).applyMatrix4(root.matrixWorld)
     if(!frustum.intersectsSphere(bounds)){view.last=-Infinity;continue}
     if(time-view.last<(sign?1.27:1)/hz-.0001)continue
     if(view.x===s.x&&view.z===s.z&&view.yaw===s.yaw&&time-view.last<.25)continue
     view.last=time;view.count++;view.x=s.x;view.z=s.z;view.yaw=s.yaw
     cam.position.copy(view.origin).applyMatrix4(root.matrixWorld)
     cam.rotation.set((sign?-.089:-.041)-Math.atan(s.grade),-s.yaw+Math.PI+sign*.30,-s.bank,'YXZ')
     prepare(cam,true)
     renderer.setRenderTarget(rt);renderer.render(scene,cam)
    }
   }
   finally{renderer.setRenderTarget(previous);root.visible=true}
  },
  frames:()=>views.map(v=>v.count)
 }
}
