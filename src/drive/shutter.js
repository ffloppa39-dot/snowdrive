import * as T from 'three'
import {clamp} from './physics.mjs'

// Displacement during one exposure, in metres and radians. An analytical
// shutter is independent of frame time and never blends frames across a
// reset, a camera cut, or a graphics preset change.
export function shutter(){
 const travel={value:new T.Vector4()},carView={value:new T.Vector3()}
 return {
  uniforms:{travel,carView},
  update(camera,s,pan,night){
   const speed=Math.abs(s.speed),ramp=clamp((speed-1.6)/5.8)
   const seconds=(night?.030:.022)*ramp*ramp*(3-2*ramp)
   const length=seconds*s.speed
   travel.value.set(Math.sin(s.course)*length,(s.road.slope||0)*length,
                    -Math.cos(s.course)*length,pan*seconds)
   carView.value.set(s.x,s.y+.62,s.z).applyMatrix4(camera.matrixWorldInverse)
  }
 }
}

export const shutterGLSL=`
 uniform vec4 travel;
 uniform vec3 carView;
 float outsideCar(vec3 p){
  vec3 r=p-carView;
  return smoothstep(6.86,9.86,dot(r,r));
 }
 // Project the exposure into the current view. Translation produces
 // parallax (1 / depth); yaw produces lateral motion even at infinity.
 // Keep a stable reading area around the vanishing point.
 vec2 streak(vec2 uv,vec3 vp){
  vec2 rim=abs(uv-.5);
  float weight=max(smoothstep(.168,.48,rim.x),.67*smoothstep(.32,.512,rim.y));
  if(weight==0.)return vec2(0.);
  mat3 axes=mat3(camWorld);
  vec3 lever=axes*(vp-carView);
  vec3 delta=transpose(axes)*(travel.xyz+travel.w*vec3(-lever.z,0.,lever.x));
  float z=max(.1,-vp.z);
  vec2 focal=vec2(projMatrix[0].x,projMatrix[1].y)*.5;
  vec2 span=focal*(delta.xy+vp.xy*(delta.z/z))/z;
  float maxWidth=mix(.023,.036,inside);
  float amount=length(span);
  span*=maxWidth*inversesqrt(amount*amount+maxWidth*maxWidth);
  return span*weight*outsideCar(vp);
 }

 vec3 expose(vec3 source,vec2 uv,vec2 span){
  float pixels=length(span/texel);
  if(pixels<.55)return source;
  int budget=level<1.5?2:level<3.5?4:6;
  int pairs=min(budget,1+int(pixels*.34));
  float stepSize=.5/(float(pairs)+.23);
  vec3 result=source;
  float total=1.;
  for(int i=1;i<=6;i++){
   if(i>pairs)break;
   float t=float(i)*stepSize;
   for(int signIndex=0;signIndex<2;signIndex++){
    vec2 q=uv+span*(signIndex==0?t:-t);
    if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.))))continue;
    float depth=texture2D(tDepth,q).r;
    // Never pull the pillars, console, mirror housing or the car body
    // into a window. Keep water on the lens in its own optical plane.
    float weight=outsideCar(viewPosAt(q,depth))*(1.-1.76*t*t);
    vec4 tap=texture2D(frame,q);
    if(wet>.5)weight*=smoothstep(.88,.995,tap.a);
    result+=max(tap.rgb,vec3(0.))*weight;
    total+=weight;
   }
  }
  return mix(source,result/total,smoothstep(.55,1.88,pixels));
 }
`
