import * as T from 'three'
import {air,beams,flecks,horizon} from './light.js'
import {lodgeShading} from './lodge.js'
export const wood=1,snow=2,rock=3,lit=4,masonry=5,reflector=6,paint=0
export const frost=0xf3f4fa,iron=0x354054
export function propMaterial(uniforms,building=false){
 return new T.ShaderMaterial({uniforms,side:T.DoubleSide,defines:building?{HOUSE:1}:{},
  vertexShader:`
   #ifdef HOUSE
    attribute vec3 local;attribute vec4 room;
    varying vec3 house;varying vec4 pane;
   #endif
   attribute vec4 tint;
   varying vec4 v;
   varying vec3 w;
   void main(){
    w=(modelMatrix*vec4(position,1.)).xyz;
    v=tint;
    #ifdef HOUSE
     house=local;pane=room;
    #endif
    gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
   }`,
  fragmentShader:air+beams+flecks+horizon+(building?lodgeShading:'')+`
   varying vec4 v;
   varying vec3 w;
   void main(){
    float dist=length(cameraPosition-w);
    vec3 normal=normalize(cross(dFdx(w),dFdy(w)));
    float mode=floor(v.a*255.+.5);
    float l=.79+.18*normal.y+.123*dot(normal.xz,vec2(.82,.57));
    vec3 c=v.rgb;
    #ifdef HOUSE
     if(mode==7.||mode==8.){
      vec3 inside=roomLight(toLinear(c),w,normal,mode==7.);
      gl_FragColor=vec4(mist(inside,w,dist),1.);
      return;
     }
    #endif
    vec2 uv=vec2(w.x*.74+w.z*.86,w.y);
    if(mode==1.){
     vec3 n=micro(uv*vec2(.24,1.6));
     c*=1.+n.g*.37+n.b*.14+n.r*.36;
     c+=vec3(.026,.040,.067);
     #ifdef HOUSE
      float plank=house.x+.81*house.z;
      float grain=house.y+.006*sin(plank*3.+n.b)+.007*n.g;
      float knots=micro(vec2(plank*.17,grain*3.7)).g;
      float growth=sin(183.*grain+4.*n.g+5.*knots);
      c*=.87+.29*knots+.103*growth*(1.-smoothstep(.012,.042,fwidth(grain)));
     #endif
    }else if(mode==2.){
     #ifdef HOUSE
      c=mix(c,vec3(1.),.32)*(.96+.134*micro(uv*.43).g);
     #else
      c=vec3(1.);
     #endif
    }else if(mode==3.){
     vec2 cell=uv*vec2(2.75,4.4);
     cell.x+=floor(cell.y)*.43;
     vec2 wall=abs(fract(cell)-.5);
     float crack=smoothstep(.395,.49,max(wall.x,wall.y));
     c*=.91+.17*fract(dot(floor(cell),vec2(.223,.725)))+.58*micro(uv*.32).g-crack*.17;
    }
    if(mode==5.){
     vec2 tile=vec2(w.x+w.z,w.y)*vec2(.985,2.36);
     tile.x+=.49*fract(floor(tile.y)*.531)+.26*floor(tile.y);
     vec2 edge=abs(fract(tile)-.5);
     vec3 face=micro(uv*vec2(.143,.306));
     float mortar=1.-smoothstep(.406,.494,max(edge.x,edge.y)+.066*face.b);
     float block=fract(dot(floor(tile),vec2(.732,.31)));
     c*=.59+.27*mortar+.274*block+.42*face.r+.194*face.g;
    }
    vec3 lin=toLinear(c);
    vec3 beam=lamps(w);
    if(night>.5){
     // True HDR emissive chalet windows & retro-reflective alpine road chevrons
     if(mode==4.)lin*=vec3(1.9,1.53,1.2);
     else if(mode==6.)lin*=NIGHT_SNOW*2.+8.6*beam;
     else lin=lin*(toLinear(vec3(l))*NIGHT_SNOW+reflectedGold(w)*1.65)+beam*(.025+.975*lin);
    }else if(mode==4.)lin*=1.85;
    else if(mode==6.)lin*=1.18+2.4*beam;
    else{
     float sunHit=max(0.,dot(normal,SUN_DIR));
     lin=lin*(toLinear(vec3(l))*vec3(.78,.88,1.02)+vec3(.42,.26,.11)*sunHit)+beam*(.12+.92*lin);
    }
    #ifdef HOUSE
     if(mode!=4.){
      vec3 fill=houseLight(house,normal);
      if(night>.5)lin+=toLinear(c)*fill;
      else lin*=fill;
     }
    #endif
    lin=mist(lin,w,dist);
    if(dist>visibility*.60)lin=mix(lin,sunset((w-cameraPosition)/dist),smoothstep(visibility*.60,visibility,dist));
    gl_FragColor=vec4(lin,1.);
   }`
 })
}
export class Parts{
 constructor(){
  this.v=[];this.c=[];this.idx=[]
  this.origin(0,0,0,0)
 }
 origin(x,y,z,angle=0,scale=1){
  this.x=x;this.y=y;this.z=z;this.cs=Math.cos(angle)*scale;this.sn=Math.sin(angle)*scale;this.scale=scale
 }
 point(a,b,c){
  return [this.x+this.cs*a+this.sn*c,this.y+b*this.scale,this.z+this.cs*c-this.sn*a]
 }
 add(x,y,z,color,material){
  this.v.push(this.x+this.cs*x+this.sn*z,this.y+y*this.scale,this.z+this.cs*z-this.sn*x)
  this.c.push((color>>16)&255,(color>>8)&255,color&255,material)
 }
 quad(a,b,c,d,color,material=paint){
  const i=this.v.length/3
  this.add(...a,color,material);this.add(...b,color,material);this.add(...c,color,material);this.add(...d,color,material)
  this.idx.push(i,i+1,i+2,i,i+2,i+3)
 }
 tri(a,b,c,color,material=paint){
  const i=this.v.length/3
  this.add(...a,color,material);this.add(...b,color,material);this.add(...c,color,material)
  this.idx.push(i,i+1,i+2)
 }
 box(x,y,z,w,h,d,color,material=paint,rz=0,rx=0){
  const co=Math.cos(rz),si=Math.sin(rz),ca=Math.cos(rx),sa=Math.sin(rx),i=this.v.length/3
  for(let k=0;k<8;k++){
   const a=(k&1?.5:-.5)*w,b=(k&2?.5:-.5)*h,t=(k&4?.5:-.5)*d
   const v=b*ca-t*sa
   this.add(x+a*co-v*si,y+a*si+v*co,z+b*sa+t*ca,color,material)
  }
  this.idx.push(i,i+2,i+3,i,i+3,i+1,i+4,i+5,i+7,i+4,i+7,i+6,
   i,i+4,i+6,i,i+6,i+2,i+1,i+3,i+7,i+1,i+7,i+5,
   i,i+1,i+5,i,i+5,i+4,i+2,i+6,i+7,i+2,i+7,i+3)
 }
 post(x,y,z,h,r,color,mat=paint,n=7,top=r){
  const i=this.v.length/3
  for(let k=0;k<n;k++){
   const a=2*Math.PI*k/n,dx=Math.cos(a),dz=Math.sin(a)
   this.add(x+r*dx,y,z+r*dz,color,mat);this.add(x+top*dx,y+h,z+top*dz,color,mat)
   const a0=i+k*2,b=i+(k+1)%n*2
   this.idx.push(a0,a0+1,b,a0+1,b+1,b)
   if(k>0&&k<n-1)this.idx.push(i+1,b+1,a0+1)
  }
 }
 mesh(mat,order=0){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(this.v,3))
  g.setAttribute('tint',new T.Uint8BufferAttribute(this.c,4,true))
  g.setIndex(this.idx);g.computeBoundingSphere()
  const mesh=new T.Mesh(g,mat)
  mesh.matrixAutoUpdate=false;mesh.renderOrder=order
  return mesh
 }
}
