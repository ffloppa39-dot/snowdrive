import * as T from 'three'

// Coordinates of a room, not a screen overlay. Only the chalet and
// chapel batches carry these attributes. Local y is always metres above
// the foundation, even on a sloping hillside.
export function building(parts,material,home,decorated=false){
 const mesh=parts.mesh(material)
 const count=mesh.geometry.attributes.position.count
 const local=new Float32Array(3*count),uv=new Uint8Array(4*count)
 const c=Math.cos(home.angle)/home.scale,s=Math.sin(home.angle)/home.scale
 for(let i=0;i<count;i++){
  const k=i*3,x=parts.v[k]-home.x,z=parts.v[k+2]-home.z
  local[k]=c*x-s*z
  local[k+1]=(parts.v[k+1]-home.y)/home.scale
  local[k+2]=s*x+c*z
  // Low two bits identify the house, bit 2 enables reflected string lights.
  uv[4*i+3]=home.type+(decorated?4:0)
 }
 for(const {first,seed} of parts.windows||[]){
  for(let j=0;j<4;j++){
   const v=4*(first+j)
   uv[v]=j===1||j===2?255:0
   uv[v+1]=j>=2?255:0
   uv[v+2]=seed
  }
 }
 mesh.geometry.setAttribute('local',new T.BufferAttribute(local,3))
 mesh.geometry.setAttribute('room',new T.BufferAttribute(uv,4))
 return mesh
}

export function windowGlass(parts,x,y,z,w,h,tint,on){
 const first=parts.v.length/3
 const seed=Math.abs(Math.round(193*parts.x+211*parts.z+57*x+81*y+29*parts.sn))%251
 ;(parts.windows??=[]).push({first,seed})
 const l=x-w*.5,r=x+w*.5,b=y-h*.5,t=y+h*.5
 parts.quad([l,b,z],[r,b,z],[r,t,z],[l,t,z],tint,on?7:8)
}

// Local light fields avoid an array of point lights on every tree and
// road mesh. The porch lanterns share their centres with the geometry.
export const lodgeShading=`
 varying vec3 house;
 varying vec4 pane;
 float falloff(vec3 q,float a){return 1./(1.+a*dot(q,q));}
 vec3 houseLight(vec3 p,vec3 n){
  float type=mod(floor(pane.w+.5),4.);
  float warmth=0.,sky=1.;
  vec2 side=abs(p.xz);
  if(type==3.){
   vec3 q=vec3(side.x,p.y,p.z);
   vec3 door=q-vec3(1.271,2.48,6.99);
   vec3 walk=q-vec3(1.706,1.24,9.2);
   walk.z=abs(walk.z)-.96;
   vec3 tower=vec3(min(abs(p.x),abs(p.z-4.84)),p.y-8.19,0.);
   float copper=max(0.,1.-abs(p.y-8.31)*.24);
   warmth=.63*falloff(door,3.45)+.43*falloff(walk,4.1)
      +.24*falloff(tower,1.31)*copper+.069*falloff(vec3(.7*p.x,p.y-4.,p.z-6.7),.76);
   warmth+=.037*smoothstep(1.,3.,p.y)*(1.-smoothstep(8.,15.,p.y));
   sky=.82+.38*smoothstep(4.,14.,p.y);
  }else{
   bool large=type==1.,shed=type==2.;
   float width=large?6.3:shed?3.56:4.45;
   float depth=large?4.72:shed?2.9:3.6;
   float wall=large?5.72:shed?3.36:5.15;
   float slope=large?.502:shed?.635:.579;
   float roof=wall+(width-side.x)*slope-p.y;
   float gable=side.y-depth;
   float front=smoothstep(-.54,.0,gable);
   float inset=min(abs(width-side.x),abs(gable));
   float overhang=1.-smoothstep(.14,1.18,inset);
   float under=overhang*smoothstep(.0,.32,roof);
   float eave=exp2(-1.58*abs(roof-.22));
   float balcony=exp2(-3.1*abs(p.y-2.6))*front;
   sky=1.-.56*under*eave-.54*balcony;
   if(!shed){
    vec3 q=vec3(side.x-1.122,p.y-2.03,gable-.58);
    float cone=1.-smoothstep(.02,.74,q.y);
    float porch=falloff(q,3.24)*cone;
    // Wood underneath the eaves catches short amber reflections.
    float trim=exp2(-3.74*abs(roof-.24))*(.22+.78*overhang);
    float rail=exp2(-4.9*abs(p.y-3.44))*front;
    warmth=1.09*porch+.072*front*exp2(-.52*abs(p.y-2.26));
    if(pane.w>3.5)warmth+=.29*trim+.25*rail;
    warmth+=.036*cone*front*falloff(q,.09);
   }
  }
  return mix(vec3(sky),vec3(1.,.44,.135)*warmth*(.79+.21*abs(n.y)),night);
 }

 vec3 roomLight(vec3 color,vec3 w,vec3 n,bool lit){
  vec2 uv=pane.xy/255.;
  float id=pane.z;
  float seed=fract(id*.618034),style=fract(id*.27183);
  vec3 eye=normalize(cameraPosition-w);
  float face=clamp(dot(n,eye),.035,1.);
  vec3 right=normalize(cross(vec3(0.,1.,0.),n));
  // Offset the lamp and curtains by different depths behind the glass.
  vec2 view=vec2(dot(right,eye),eye.y)/max(.32,face);
  vec2 back=uv-.247*view;
  vec2 cloth=uv-.061*view;
  float height=mix(.44,.80,style);
  vec2 bulb=back-vec2(.27+.49*seed,height);
  float glow=exp2(-dot(bulb,bulb)*3.8);
  float shade=clamp(.096+.73*glow+.27*back.y,.064,1.18);
  float hem=.07+.156*style+.054*cos(5.*cloth.y+id);
  float border=min(cloth.x,1.-cloth.x);
  float curtain=1.-smoothstep(hem-.018,hem+.026,border);
  float folds=.5+.5*sin(64.*cloth.x+1.6*sin(5.*cloth.y+id));
  shade*=mix(1.,.12+.33*folds,curtain);
  // A few lowered blinds and the silhouette of a lamp shade.
  if(style<.38){
   float blind=smoothstep(.64+style,.674+style,cloth.y);
   shade*=1.-blind*(.73+.15*cos(74.*cloth.y));
  }
  if(seed>.36){
   float linen=(1.-smoothstep(.079,.102,abs(bulb.y)))*
               (1.-smoothstep(.105,.133,abs(bulb.x)+.33*bulb.y));
   float cord=(1.-smoothstep(.003,.012,abs(bulb.x)))*smoothstep(.08,.12,bulb.y);
   shade=shade*(1.-cord*.82)+linen*.94;
  }
  vec2 rim=min(uv,1.-uv);
  float edge=smoothstep(.0,.092,min(rim.x,rim.y));
  vec3 room=lit?color*shade*(.79+1.08*style)*mix(.48,1.32,night):vec3(.005,.006,.008);
  vec3 reflection=sunset(reflect(-eye,n));
  return mix(room,reflection,mix(.056,.46,pow(1.-face,3.))+(lit?0.:.17))*(.46+.54*edge);
 }
`
