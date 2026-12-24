import * as T from 'three'

// The windscreen rises 0.36 m over 0.86 m. The side windows narrow
// towards the roof. Test the light ray against these openings in Body
// coordinates, including when the car pitches and the wheel rotates.
const lighting=`
 uniform mat4 cabinFromWorld;
 uniform float cabinNight;
 varying vec3 vCabin,vPart;
 float windowLight(vec3 p,vec3 d,float blur){
  float sky=0.;
  float slope=d.y-.414*d.x;
  if(slope>.01){
   vec3 q=p+d*max(0.,1.126+.414*p.x-p.y)/slope;
   float W=.765-.22*smoothstep(-.36,.28,q.x);
   float border=min(min(q.x+.584-.38*q.z*q.z,.28-q.x),W-abs(q.z));
   sky=smoothstep(-blur,blur,border);
  }
  if(abs(d.z)>.015){
   float side=sign(d.z);
   vec3 q=p+d*max(0.,1.244-.46*p.y-side*p.z)/max(.01,abs(d.z)+.46*d.y);
   float lower=.87+.062*smoothstep(.56,1.3,q.x);
   float upper=1.209-.19*smoothstep(.91,1.38,q.x);
   float border=min(min(q.y-lower,upper-q.y),min(q.x+.29-1.52*(q.y-.88),1.32-q.x));
   sky=max(sky,.79*smoothstep(-blur,blur,border));
  }
  if(d.x>.04){
   vec3 q=p+d*max(0.,1.482-.25*p.x-p.y)/max(.01,d.y+.25*d.x);
   float border=min(min(q.x-.932,2.14-q.x),.405-abs(q.z));
   sky=max(sky,.41*smoothstep(-blur,blur,border));
  }
  return sky;
 }
`

// Attenuate the outdoor lights before evaluating their BRDF. In particular
// the pool from a string of lamps should travel across the dash, not the roof.
const lights=T.ShaderChunk.lights_fragment_begin
 .replace('getPointLightInfo( pointLight, geometryPosition, directLight );',`$&
   directLight.color*=(.009+.44*windowLight(vCabin,viewToCabin*directLight.direction,.091)
                         *smoothstep(.34,.72,vCabin.y))*mix(1.,.29,cabinNight);`)
 .replace('getDirectionalLightInfo( directionalLight, directLight );',`$&
   directLight.color*=.046+.76*windowLight(vCabin,viewToCabin*directLight.direction,.026);`)

const bounce=`
 vec3 n=viewToCabin*normal;
 vec3 r=viewToCabin*reflect(-geometryViewDir,normal);
 float high=smoothstep(.31,.91,vCabin.y);
 float up=clamp(.47+.53*n.y,0.,1.);
 float aperture=windowLight(vCabin,r,.018+.19*roughnessFactor);
 float floorLight=.24+.76*high;
 float edge=pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),3.);
 vec3 neutral=vec3(1.05,1.,.92);
 reflectedLight.indirectDiffuse*=neutral*floorLight*(.30+.47*up);
 reflectedLight.indirectSpecular*=neutral*floorLight*(.14+.92*aperture+.14*up);
 // Broad reflections of the side windows in brushed metal, and diffuse
 // light returned by snow through the bottom of the windscreen.
 vec3 spec=mix(vec3(.04),diffuseColor.rgb,metalnessFactor);
 float reflection=aperture*(.92-.62*roughnessFactor);
 vec3 daylight=mix(vec3(.80,.885,1.),vec3(1.,.91,.79),smoothstep(-.25,.6,r.y));
 float horizon=exp2(-52.*(r.y-.17)*(r.y-.17));
 float satin=metalnessFactor*(1.-roughnessFactor);
 vec3 sheen=spec*(reflection+.16*up*up+edge*.39)*floorLight;
 reflectedLight.indirectSpecular+=sheen*(.75+horizon*satin)*mix(.41*daylight,vec3(.045,.052,.064),cabinNight);
 #ifdef BRUSHED_ALLOY
  // The paddles sit just behind the rim. A broad, blurred reflection of
  // the beltline rolls over them as the eye moves relative to the metal.
  float line=vCabin.y+.31*r.y-.806;
  float band=exp2(-470.*line*line);
  float brushed=texture2D(leatherHeight,vec2(vPart.z+.6*vPart.x,vPart.y*6.8)).r-.51;
  vec3 polish=mix(vec3(.48,.53,.62),vec3(.019,.023,.027),cabinNight);
  reflectedLight.indirectSpecular*=.61+.36*smoothstep(-.08,.025,line)+.28*brushed;
  reflectedLight.indirectSpecular+=spec*polish*band*floorLight*(.75+.54*brushed);
 #endif
 // Leave the footwell in shadow. The door skins and seats still pick up
 // some light from the side glass when they face into the cabin.
 float side=max(0.,-n.z*sign(vCabin.z))*smoothstep(.24,.72,abs(vCabin.z));
 reflectedLight.indirectDiffuse+=diffuseColor.rgb*side*floorLight*mix(.28,.019,cabinNight);
 if(cabinNight>.5){
  vec3 gauge=vCabin-vec3(-.124,.782,.413);
  vec3 climate=vCabin-vec3(-.09,.601,0.);
  float rim=exp2(-dot(gauge,gauge)*10.);
  float panel=exp2(-dot(climate,climate)*26.);
  // Light from the gauges grazes the inside of the rim and fingers.
  float screen=smoothstep(.047,.142,abs(gauge.z));
  float facing=smoothstep(-.12,.65,dot(n,-gauge)/max(.015,length(gauge)));
  vec3 spill=mix(vec3(.32,.092,.021),vec3(.15,.066,.028),screen)*rim*(.11+.89*facing)
            +vec3(.102,.031,.009)*panel;
  #ifdef STEERING_TRIM
   vec3 button=vPart-vec3(.049,-.053,.081);
   spill+=vec3(.27,.017,.003)*exp2(-dot(button,button)*410.);
  #endif
  vec3 fill=vec3(.075,.081,.094)*floorLight*(.17+.73*up+.12*abs(n.z));
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*(fill+spill)*(1.-metalnessFactor);
  reflectedLight.indirectSpecular+=spec*(fill+spill)*(.48+.97*edge)*(1.-.81*metalnessFactor);
  reflectedLight.indirectSpecular+=spill*(.014+.068*edge);
  // Diffuse return from the first metres of lit snow, visible as a
  // soft edge on the wheel, glove knuckles and top of the dashboard.
  float windscreen=smoothstep(.595,.96,vCabin.y)*max(0.,.57*n.y-.46*n.x+.18);
  reflectedLight.indirectSpecular+=vec3(.009,.01,.0115)*windscreen*(.30+edge);
  #ifdef GLOVE
   float knuckles=smoothstep(.60,.81,vCabin.y);
   reflectedLight.indirectSpecular+=vec3(.0064,.0068,.0073)*knuckles*
        (.25+.63*up+1.64*edge+.54*max(0.,-n.x));
  #endif
 }
`

// Keep grain fixed to the moving parts. Triplanar projection also works
// on the stitched dash and other panels without texture coordinates.
const grain=`
 vec3 vTrim=vPart*7.8;
 vec3 weights=vBlend/max(.0001,dot(vBlend,vec3(1.)));
 float relief=dot(weights,vec3(texture2D(leatherHeight,vTrim.zy).r,
     texture2D(leatherHeight,vTrim.xz).r,texture2D(leatherHeight,vTrim.xy).r))-.51;
 vec3 tangentX=normalize(dFdx(-vViewPosition)),tangentY=normalize(dFdy(-vViewPosition));
 normal=normalize(normal-(tangentX*dFdx(relief)+tangentY*dFdy(relief))*.21);
 roughnessFactor=clamp(roughnessFactor-.175*relief,.25,.98);
 diffuseColor.rgb*=1.+.42*relief;
`
const trim=new Set(['DrivingGlove','Leather','Hide','Alcantara','Suede','Headliner','Perforated'])
const alloy=new Set(['Satin','Steel','Brushed','Nickel'])
const cluster=new Set(['InfoL','InfoR','GearFace','DialFace'])

function instrument(material,night){
 const dial=material.name==='DialFace'
 material.map.anisotropy=8
 material.onBeforeCompile=shader=>{
  shader.uniforms.cabinNight=night
  shader.fragmentShader='uniform float cabinNight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
   vec2 panel=vMapUv-.5;
   float edge=smoothstep(.13,.28,dot(panel,panel));
   // Switch the LCDs to warm type on a near-black surround.
   #ifndef ANALOG_DIAL
    if(cabinNight>.5){
     float ink=dot(outgoingLight,vec3(.31,.58,.11));
     vec3 amber=mix(vec3(1.,.274,.06),vec3(1.,.585,.275),smoothstep(.18,.88,ink));
     outgoingLight=vec3(.004,.003,.002)+amber*max(vec3(0.),outgoingLight-.023);
    }
   #endif
   float brow=smoothstep(.11,.47,-panel.y);
   outgoingLight*=mix(${dial?'1.12,1.62':'1.05,1.12'},cabinNight)*(1.-.26*edge-.27*brow*(1.-cabinNight));
   float glare=smoothstep(.12,.24,-panel.y+.32*panel.x);
   outgoingLight+=vec3(.027,.036,.053)*glare*(1.-.94*cabinNight);
   #include <opaque_fragment>`)
 }
 if(dial)material.defines={...material.defines,ANALOG_DIAL:1}
 material.customProgramCacheKey=()=>dial?'cabin-dial':'cabin-lcd'
}

export function cabinLighting(body,{cabin,wheel,hand},night,leather){
 const cabinFromWorld={value:new T.Matrix4()}
 if(leather){
  leather.wrapS=leather.wrapT=T.RepeatWrapping
  leather.anisotropy=4
 }
 const done=new Set()
 for(const part of [cabin,wheel,hand])part.traverse(mesh=>{
  const m=mesh.material
  if(!m||done.has(m))return
  done.add(m)
  m.userData.cabin=true
  if(cluster.has(m.name)){instrument(m,night);return}
  if(!m.isMeshStandardMaterial)return
  const textured=leather&&trim.has(m.name)
  const brushed=leather&&alloy.has(m.name)
  const steering=part===wheel
  if(steering)m.defines.STEERING_TRIM=1
  if(m.name==='DrivingGlove')m.defines.GLOVE=1
  if(brushed)m.defines.BRUSHED_ALLOY=1
  if(m.name==='Weave'||m.name==='Perforated'){
   m.bumpMap=m.map
   m.bumpScale=m.name==='Weave'?.97:1.65
   m.color.multiplyScalar(m.name==='Weave'?.68:.83)
  }
  if(m.name==='Weave'){m.roughness=.31;m.metalness=.27}
  if(m.name==='Satin'){m.roughness=.26;m.metalness=.93}
  if(m.name==='LCD'||m.name==='Glyph')m.emissiveIntensity=1.55
  if(m.name==='Needle')m.emissiveIntensity=2.2
  if(m.name==='LCD'||m.name==='Glyph'||m.name==='Needle'){
   // The beam and wiper switches set their own live status colours.
   const status=['HeadlightSwitch','WiperSwitch'].includes(mesh.parent.name)
   if(!status)m.defines[m.name==='Needle'?'DIAL_NEEDLE':'BACKLIT_LABEL']=1
  }
  if(m.name==='RedButton'&&part===hand)m.emissive.setRGB(.86,.012,.004)
  if(m.name==='RedButton'&&steering)m.emissive.setRGB(.115,.002,.001)
  if(m.name==='Leather'){m.color.set(0x28282a);m.roughness=.57}
  if(m.name==='Cavallino'){m.roughness=.39;m.metalness=.17}
  if(m.name==='Stitch')m.color.set(0xb32c23)
  const prepare=m.onBeforeCompile,key=m.customProgramCacheKey()
  m.onBeforeCompile=(shader,renderer)=>{
   prepare.call(m,shader,renderer)
   shader.uniforms.cabinFromWorld=cabinFromWorld
   shader.uniforms.cabinNight=night
   if(textured||brushed)shader.uniforms.leatherHeight={value:leather}
   const blend=textured?'varying vec3 vBlend;\n':''
   const sampler=textured||brushed?'uniform sampler2D leatherHeight;\n':''
   shader.vertexShader=blend+'uniform mat4 cabinFromWorld; varying vec3 vCabin,vPart;\n'+
    shader.vertexShader.replace('#include <begin_vertex>',`
     #include <begin_vertex>
     vPart=position;
     ${textured?'vBlend=normal*normal;vBlend*=vBlend;':''}`)
    .replace('#include <project_vertex>',`
     vCabin=(cabinFromWorld*modelMatrix*vec4(transformed,1.)).xyz;
     #include <project_vertex>`)
   shader.fragmentShader=sampler+blend+lighting+shader.fragmentShader
    .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+(textured?grain:''))
    .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
     #ifdef BACKLIT_LABEL
      totalEmissiveRadiance=mix(totalEmissiveRadiance,
       vec3(1.,.34,.104)*max(totalEmissiveRadiance.g,totalEmissiveRadiance.b)*1.34,cabinNight);
     #endif
     #ifdef DIAL_NEEDLE
      totalEmissiveRadiance*=mix(vec3(1.),vec3(3.1,.21,.054),cabinNight);
     #endif`)
    .replace('#include <lights_fragment_begin>','mat3 viewToCabin=mat3(cabinFromWorld)*transpose(mat3(viewMatrix));\n'+lights)
    .replace('#include <aomap_fragment>','#include <aomap_fragment>\n'+bounce)
  }
  m.customProgramCacheKey=()=>key+(textured?'-cabin-leather':'-cabin')
 })
 return ()=>{
  body.updateWorldMatrix(true,false)
  cabinFromWorld.value.copy(body.matrixWorld).invert()
 }
}
