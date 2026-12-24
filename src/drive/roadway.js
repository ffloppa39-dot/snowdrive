import * as T from 'three'
import {hillside,moon} from './light.js'
import {penumbra} from './sunlight.js'
import {exposure,shoulder,ledgeFall} from './ledges.mjs'
import {sample,lerp,ease} from './pass.mjs'
import {ceiling,height,pressed,diagonal,dirtyRows,stepH,ds,row,rows,cols,half,extent} from './snowfield.mjs'

// Continuous alpine snow surface with Linear HDR shading, subsurface
// scattering through carved drift crests, HDR ice micro-glints and fresnel sheen.
const vertexShader=`
attribute vec4 drift,route;
attribute float station;
varying float along;
varying vec3 w;
varying vec4 track;
varying vec4 surface;
void main(){
 w=position;
 along=station*${ds.toFixed(9)};
 w.y+=drift.x*${ceiling.toFixed(2)};
 track=vec4(route.x*32.-16.,route.yzw);
 surface=vec4(drift.y,sqrt(max(.001,1.-dot(drift.yz,drift.yz))),drift.z,drift.w);
 gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}
`
const fragmentShader=hillside+penumbra+`

uniform sampler2D windpack;
varying float along;
varying vec3 w;
varying vec4 track;
varying vec4 surface;

// On bank walls the overhead map would stretch into vertical streaks.
// Project onto the two vertical planes too, blending by the surface normal.
vec3 snowGrain(vec3 w,vec3 weights){
 vec3 a=texture2D(windpack,w.xz).rgb;
 if(weights.y>.996)return a-.5;
 vec3 b=texture2D(windpack,w.zy).rgb;
 vec3 c=texture2D(windpack,w.xy).rgb;
 return weights.y*a+weights.x*b+weights.z*c-.5;
}

float contact(vec3 point){
 vec3 r=point-carPos;
 vec2 q=vec2(abs(dot(r.xz,carDir.yx)),dot(r.xz,vec2(carDir.x,-carDir.y)));
 if(q.x>2.15||abs(q.y)>3.55)return 0.;
 float above=r.y-q.y*carDir.z;
 float fade=1.-smoothstep(.06,.71,above);
 float u=q.x*q.x,v=q.y*q.y;
 float body=1.-smoothstep(.44,1.06,u*.491+v*.133);
 float shade=1.-smoothstep(.21,1.,u*.226+v*.0816);
 vec2 wheel=vec2(q.x-.83,abs(q.y+.0845)-1.36);
 float tyre=1.-smoothstep(.12,1.,dot(wheel*wheel,vec2(12.7,3.99)));
 return fade*min(.96,.37*shade+.59*body+.52*tyre);
}
void main(){
 float dist=length(w-cameraPosition);
 vec3 n=normalize(surface.xyz);
 vec3 eye=normalize(cameraPosition-w);
 float baseShade=clamp(.987+.126*n.x+.102*n.z-.168*(1.-n.y),.718,1.);
 vec3 albedo=toLinear(vec3(baseShade)*(1.-.212*track.z-.084*surface.w));
 float cliff=track.y*smoothstep(5.72,7.78,abs(track.x))*(1.-smoothstep(.37,.81,n.y));
 if(cliff>.001){
  vec3 face=mountainside(w,vec3(track.w,1.,track.z));
  albedo=mix(albedo,face,cliff);
 }
 float packed=clamp(surface.w*1.6+track.z*.35,0.,1.);
 // Old, partly filled traffic lines bend with the surveyed road. They
 // are material wear; the four fresh tyre imprints are drawn separately.
 float close=1.-smoothstep(24.,86.,dist);
 float rut=0.;
 vec3 scurf=vec3(0.);
 if(close>0.){
  vec3 wide=micro(w.xz*.039);
  vec3 weights=n*n;
  weights*=weights;
  weights/=dot(weights,vec3(1.));
  vec3 crust=snowGrain(w*.169+wide*.045,weights);
  vec3 grain=snowGrain(w*.57,weights);
  vec2 dragged=vec2(track.x*.268,along*${(Math.round(rows*ds*.033)/(rows*ds)).toFixed(9)});
  vec3 grooves=texture2D(windpack,dragged+wide.rg*.018).rgb-.5;
  float lane=track.x+.36*wide.g+.19*wide.r+.09*crust.b+.043*grain.b;
  float trackOffset=abs(lane)-(.84+.12*wide.b);
  float width=.21+.071*grooves.r+.078*wide.g;
  float groove=exp2(-.89*trackOffset*trackOffset/(width*width));
  float shoulder=smoothstep(1.52,2.83,abs(track.x)+.35*wide.g+.22*crust.b);
  float marks=clamp(.79+.83*wide.g+.58*grooves.b+.36*grain.b,.07,1.);
  rut=groove*marks*close;
  packed=max(packed,rut);
  scurf=crust+.74*grain;
  scurf.z+=.39*grooves.b*(1.-shoulder)+.33*wide.g;
  float relief=mix(.34,.72,shoulder)*(1.-.33*packed);
  float dust=1.+scurf.z*relief;
  float iceBand=1.-smoothstep(1.12,1.91,abs(lane)+.27*crust.b);
  vec3 oldSnow=vec3(.93,.951,.971)-vec3(.144,.137,.128)*iceBand;
  oldSnow*=1.-rut*.56+.14*grooves.b*iceBand;
  albedo*=mix(vec3(1.),oldSnow*clamp(dust,.54,1.54),close*(1.-cliff));
  // Perturb only the rendering normal; tyre contact, the bank height
  // field and the physical edge of the plough remain unchanged.
  n=normalize(n+vec3(scurf.x,.5*(scurf.y-scurf.x),scurf.y)*close*(.052+.21*shoulder)*(1.-cliff));
 }
 float fresnel=pow(1.-max(0.,dot(n,eye)),4.2);

 if(night>.5){
  vec3 L=normalize(vec3(${moon.map(x=>x.toFixed(4)).join(',')}));
  vec3 beam=lamps(w);
  vec3 warm=reflectedGold(w);
  float shade=level>2.5?penumbra(w):0.;
  float direct=max(0.,dot(n,L))*(1.-shade);
  float fill=clamp(.64+.36*n.y,.23,1.)*(1.-track.z*.27-surface.w*.33);
  vec3 irrad=NIGHT_SNOW*fill+vec3(.005,.006,.008)*direct;
  float distanceToCar=length(w-carPos);
  vec3 incident=(carPos+vec3(0.,.67,0.)-w)/max(.01,distanceToCar);
  float reception=smoothstep(-.23,.174,dot(incident,n));
  float beamSSS=smoothstep(-.45,.35,dot(incident,n))*(1.-n.y*.55)*length(beam);
  irrad+=beam*reception*(1.-surface.w*.32)+vec3(.17,.21,.26)*beamSSS*.21+warm*(.71+.29*n.y);
  float nearby=1.-smoothstep(18.,82.,dist);
  vec3 spec=vec3(0.);
  if(nearby>0.){
   vec3 rough=micro(w.xz*.49);
   float lumps=micro(w.xz*.115).r;
   irrad*=1.+nearby*(.39*rough.r+.35*lumps+.14*scurf.z);
   if(level>=2.){
    vec3 normal=normalize(n+vec3(rough.r,0.,rough.b)*.145);
    float gloss=pow(max(0.,dot(normal,normalize(eye+L))),72.);
    float beamGloss=pow(max(0.,dot(normal,normalize(eye+incident))),48.);
    float sparkle=smoothstep(.425,.493,rough.g)+smoothstep(.455,.498,micro(w.xz*1.93).b)*1.6;
    spec+=nearby*(vec3(.002,.003,.004)*gloss*(1.-shade)+beam*beamGloss*(.24+.45*packed)+sparkle*irrad*1.85);
    spec+=rut*fresnel*beam*(.028+.08*rough.g);
   }
  }
  vec3 c=albedo*irrad+spec+NIGHT_SNOW*.14*fresnel*(.35+.65*packed)*(1.-cliff);
  c=mix(c,vec3(.0008,.0016,.0042),contact(w));
  gl_FragColor=vec4(distanceFog(c,w,dist),1.);
  return;
 }

 vec3 c=albedo;
 if(level>=2.){
  float setting=step(2.5,level);
  float shade=level>2.5?penumbra(w):0.;
  float direct=max(0.,dot(n,SUN_DIR));
  float nearby=1.-smoothstep(10.,58.,dist);
  vec3 sunFill=vec3(.82,.89,1.02)+vec3(.34,.21,.07)*direct*(1.-shade);
  sunFill*=1.-shade*vec3(.34,.26,.15);
  float backSun=pow(clamp(dot(eye,-SUN_DIR)*.5+.5,0.,1.),2.4);
  float ridgeThin=smoothstep(.04,.72,1.-n.y);
  vec3 sss=vec3(.36,.19,.075)*backSun*ridgeThin*(1.-shade*.65)*(1.-cliff);
  c=albedo*sunFill+sss;
  if(nearby>0.&&level>2.5){
   vec3 ice=micro(w.xz*.53);
   vec3 fine=micro(w.xz*2.17);
   vec3 normal=normalize(n+vec3(ice.r+.35*fine.r,0.,ice.b+.35*fine.b)*(.09-.04*packed));
   float gloss=pow(max(0.,dot(normal,normalize(eye+SUN_DIR))),52.+48.*packed);
   float glint=smoothstep(.39,.488,ice.g)*max(0.,dot(normal,eye))+smoothstep(.455,.498,fine.g)*2.4;
   c+=nearby*(vec3(1.,.94,.86)*(.035*ice.r+.14*glint+.26*gloss*(1.+1.5*packed)))*(1.-shade*.85);
  }
  c+=vec3(.12,.17,.28)*fresnel*(.18+.52*packed)*(1.-cliff);
  vec3 glow=lamps(w);
  c+=glow*(.32+.18*setting);
 }else{
  c+=lamps(w)*.22;
 }
 c=mix(c,c*vec3(.11,.13,.20),contact(w));
 gl_FragColor=vec4(distanceFog(c,w,dist),1.);
}`

const skirt=[10.45,11.5,12.42,13.29,14.17,15.16,16]
const extra=skirt.length,stride=cols+2*extra,span=126
const {abs,sqrt,round,max,min}=Math
export function roadway(land,uniforms,add){
 const mat=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader})
 const index=new T.BufferAttribute(new Uint16Array(span*(stride-1)*6),1)
 for(let i=0,k=0;i<span;i++)for(let j=0;j<stride-1;j++){
  const a=i*stride+j,b=a+stride
  index.array[k++]=a;index.array[k++]=a+1;index.array[k++]=b
  index.array[k++]=b;index.array[k++]=a+1;index.array[k++]=b+1
 }
 const chunks=[],station={}
 function retessellate(chunk,i,local){
  if(local===chunk.count)return
  const k=i*cols,l=row(i+1)*cols
  let first=Infinity,last=0
  for(let j=0;j<cols-1;j++){
   const t=(local*(stride-1)+j+extra)*6
   const a=local*stride+j+extra,b=a+stride
   const flip=diagonal(k+j,l+j)
   if((chunk.g.index.array[t+2]===b+1)===flip)continue
   if(chunk.g.index===index)
    chunk.g.setIndex(new T.BufferAttribute(index.array.slice(),1).setUsage(T.DynamicDrawUsage))
   const dst=chunk.g.index.array
   dst[t+2]=flip?b+1:b;dst[t+3]=b;dst[t+4]=flip?a:a+1
   first=min(first,t+2);last=t+4
  }
  if(last){
   chunk.g.index.addUpdateRange(first,last+1-first)
   chunk.g.index.needsUpdate=true
  }
 }
 const smooth=height.slice()
 function filtered(i){
  const off=i*cols,prev=row(i-1)*cols,after=row(i+1)*cols
  for(let j=1;j<cols-1;j++){
   const k=off+j,h=height[k],c=pressed(k)
   if(!h||(!c&&!pressed(prev+j)&&!pressed(after+j)&&!pressed(k-1)&&!pressed(k+1))){smooth[k]=h;continue}
   const t=.24*(height[prev+j]+height[after+j])+.10*(height[k+1]+height[k-1])+.32*h
   smooth[k]=Math.min(1.22*h,t)
  }
 }
 const shoulders=new Float32Array(rows*2*extra),rim=new Float32Array(rows*cols)
 for(let i=0;i<rows;i++){
  const r=sample(i*ds,station)
  for(let s=0;s<2;s++){
   const off=i*extra*2+s*extra,side=s===0?-1:1
   const open=exposure(i*ds,side),edge=shoulder(i*ds,side,open)
   if(open)for(let j=1;j<=half;j++)rim[i*cols+half+j*side]=-ledgeFall(j*stepH,edge,open)
   const start=height[i*cols+(s===0?0:cols-1)]
   for(let j=0;j<extra;j++){
    const a=skirt[j],h=side*a
    const base=r.y+h*r.bank
    const y=land.read(r.x+r.cs*h,r.z+r.sn*h)-base
    const meadow=lerp(start,.28,ease((a-extent)/3.8))
    const top=max(meadow,y+.16)
    const transition=ease((a-12.38)/1.86)
    const field=lerp(top,y+.14-.54*ease((a-14.1)/1.9),transition)
    const brink=lerp(start-ledgeFall(a,edge,open),y+.18-.69*ease((a-11.2)/1.87),ease((a-extent)/3.07))
    shoulders[off+j]=lerp(field,brink,open)
   }
  }
 }
 function across(j){
  return j<0?-skirt[-1-j]:j>=cols?skirt[j-cols]:(j-half)*stepH
 }
 function lift(i,j){
  return j<0?shoulders[i*extra*2-1-j]:j>=cols?shoulders[i*extra*2+extra+j-cols]:smooth[i*cols+j]+rim[i*cols+j]
 }
 function write(chunk,i,local,fresh){
  const r=sample(i*ds,station),previous=row(i-1),next=row(i+1)
  const pos=chunk.pos,attr=chunk.route,drift=chunk.drift.array
  if(!fresh)retessellate(chunk,i,local)
  const left=fresh?exposure(i*ds,-1):0,right=fresh?exposure(i*ds,1):0
  const start=fresh?-extra:0,end=fresh?cols+extra:cols
  for(let j=start;j<end;j++){
   const k=local*stride+j+extra,h=across(j),y=lift(i,j),border=j<0||j>=cols
   if(fresh){
    const x=r.x+r.cs*h,z=r.z+r.sn*h
    pos[k*3]=x;pos[k*3+1]=r.y+h*r.bank+(border?y:rim[i*cols+j]);pos[k*3+2]=z
    const open=h<0?left:right
    attr[4*k]=round((h+16)*65535/32);attr[4*k+1]=round(ease(open/.56)*65535)
    attr[4*k+2]=round(land.read(x,z,3)*65535)
    attr[4*k+3]=open&&abs(h)>5?round(land.read(x,z,2)*65535):0
   }
   const l=max(-extra,j-1),u=min(cols+extra-1,j+1)
   let acrossRise=lift(i,u)-lift(i,l),alongRise=lift(next,j)-lift(previous,j)
   if(!fresh&&!border&&j>0&&j<cols-1){
    const cut=max(0,pressed(i*cols+j),pressed(i*cols+l),pressed(i*cols+u),
     pressed(previous*cols+j),pressed(next*cols+j))
    if(cut>.003){
     const mix=.264*ease(min(1,cut*4))
     const a=lift(previous,l),b=lift(previous,u),c=lift(next,l),d=lift(next,u)
     acrossRise+=(b-a+d-c-2*acrossRise)*mix
     alongRise+=(c-a+d-b-2*alongRise)*mix
    }
   }
   const dh=acrossRise/(across(u)-across(l))+r.bank
   const dd=(alongRise/(2*ds)+r.grade+h*r.db)/(1-r.k*h)
   const f=32767/sqrt(1+dh*dh+dd*dd)
   drift[4*k]=border?0:round(smooth[i*cols+j]*32767/ceiling)
   drift[4*k+1]=round((-dh*r.cs-dd*r.sn)*f)
   drift[4*k+2]=round((-dh*r.sn+dd*r.cs)*f)
   if(!border){
    const side=max(lift(i,j-4),lift(i,j+4))-y
    const along=max(lift(row(i-2),j),lift(row(i+2),j))-y
    const hollow=max(0,side*.81+along*.48)
    const depression=pressed(i*cols+j)
    drift[4*k+3]=round(max(0,min(1,depression*1.24+hollow*1.29))*32767)
   }
  }
 }
 for(let from=0;from<rows;from+=span){
  const count=min(rows-from,span),size=(count+1)*stride
  const pos=new Float32Array(size*3),route=new Uint16Array(size*4)
  // Include the end station at the seam, interpolating forwards to the
  // last texel instead of running the entire pass backwards in one row.
  const chainage=new Uint16Array(size)
  for(let i=0;i<=count;i++)chainage.fill(from+i,i*stride,(i+1)*stride)
  const drift=new T.BufferAttribute(new Int16Array(size*4),4,true).setUsage(T.DynamicDrawUsage)
  const chunk={from,count,pos,route,drift,marks:new Uint8Array(count+1)}
  chunks.push(chunk)
  for(let i=0;i<=count;i++)write(chunk,row(from+i),i,true)
  const g=new T.BufferGeometry()
  chunk.g=g
  g.setAttribute('position',new T.BufferAttribute(pos,3))
  g.setAttribute('station',new T.BufferAttribute(chainage,1))
  g.setAttribute('route',new T.BufferAttribute(route,4,true))
  g.setAttribute('drift',drift)
  g.setIndex(index);g.setDrawRange(0,count*(stride-1)*6)
  g.computeBoundingSphere();g.boundingSphere.radius+=ceiling
  const mesh=new T.Mesh(g,mat)
  mesh.renderOrder=-3;mesh.matrixAutoUpdate=false
  add(mesh,sample((from+.5*count)*ds),count*ds,455,235)
 }
 const update=new Set()
 function mark(chunk,k){
  chunk.marks[k]=1;update.add(chunk)
 }
 return ()=>{
  if(!dirtyRows.size)return
  for(const i of dirtyRows)filtered(i)
  for(const i of dirtyRows){filtered(row(i-1));filtered(row(i+1))}
  for(const i of dirtyRows)for(let j=i-3;j<=i+3;j++){
   const n=row(j),k=Math.floor(n/span),chunk=chunks[k],offset=n-chunk.from
   mark(chunk,offset)
   if(offset===0){
    const previous=chunks[k?k-1:chunks.length-1]
    mark(previous,previous.count)
   }
  }
  dirtyRows.clear()
  for(const chunk of update){
   const {drift,marks}=chunk
   for(let i=0;i<marks.length;){
    if(!marks[i]){i++;continue}
    const from=i
    while(marks[i]){
     write(chunk,row(chunk.from+i),i,false)
     marks[i++]=0
    }
    drift.addUpdateRange(from*stride*4,(i-from)*stride*4)
   }
   drift.needsUpdate=true
  }
  update.clear()
 }
}
