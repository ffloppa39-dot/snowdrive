import {rng} from './pass.mjs'

// All nearby trees instance the same topology. Each branch has five
// stations along the stem and two skirts bent down on either side.
export function branches(){
 const random=rng(13223),p=[],idx=[],spray=[]
 for(let ring=0;ring<20;ring++){
  const t=ring/20,n=Math.round(7.5-3.5*t+random()*2),phase=6.28*random()
  for(let j=0;j<n;j++){
   const angle=phase+(j+.57*random())*2*Math.PI/n
   const level=t+.035*random(),length=.68+.38*random(),key=random()
   for(let k=0;k<5;k++)for(let side=-1;side<=1;side++){
    const v=p.length/3
    p.push(Math.cos(angle),level,Math.sin(angle))
    spray.push(.25*k,side,length,key)
    if(k<4&&side<1)idx.push(v,v+1,v+3,v+1,v+4,v+3)
   }
  }
 }
 return {p,idx,spray}
}

// The silhouette, wind, lean and branch anchors use the same seed in
// both passes. Keep the canopy in the shadow, mirror and paint passes.
const common=`
 uniform float time,branchRange;
 attribute vec4 tree;
 varying vec2 atlas;
 varying vec4 foliage;
 varying vec3 world;
 float width(float seed){
  return tree.w*(.458+.205*fract(seed*22.034)+.155*(1.-smoothstep(1.8,6.4,tree.w)));
 }
 float detail(){
  float d=length(tree.xz-cameraPosition.xz);
  float limit=min(branchRange,5.*tree.w);
  return 1.-smoothstep(.46*limit,max(1.,limit),d);
 }
 vec2 trunk(float h,float seed){
  float phase=time*1.63+tree.x*.11+tree.z*.073;
  float sway=sin(phase)*.005+sin(phase*2.48+seed*5.)*.0026;
  return tree.xz+tree.w*h*(vec2(.69,-.33)*(seed-.5)*.105+vec2(-.91,.43)*sway*h);
 }
 vec2 tile(float id,vec2 uv){
  return (vec2(mod(id,4.),1.-floor(id*.25))+uv)*vec2(.25,.5);
 }
`

export const pineVS=common+`
 void main(){
  vec2 r=normalize(cameraPosition.xz-tree.xz+vec2(.001));
  vec2 a=vec2(r.y,-r.x);
  float seed=fract(tree.x*.239+tree.z*.547),h=position.y;
  float close=detail();
  float bent=sin(h*15.7+seed*21.3)*.019*h;
  // The far crown becomes the shadowed interior of the near tree.
  float extent=width(seed)*(1.-.16*close);
  vec2 xz=trunk(h,seed)+extent*(a*(position.x+bent)+r*(.44-abs(position.x))*.16);
  world=vec3(xz.x,tree.y+tree.w*h,xz.y);
  float side=fract(12.*seed)<.5?-1.:1.;
  atlas=tile(floor(seed*8.),vec2(.5+position.x*side*.995,.004+h*.99));
  float brightness=(.895+.267*fract(seed*63.214))*(.72+.38*h)*(1.-.16*close);
  foliage=vec4(brightness,h,position.x*dot(a,vec2(.83,.555)),1.);
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
 }`

export const boughVS=common+`
 attribute vec4 spray;
 // Radius, first whorl, sag and snow load match scripts/spruce.cpp.
 const vec4 form[8]=vec4[8](
  vec4(.193,.125,.62,.78),vec4(.167,.213,.31,.29),
  vec4(.180,.192,.57,.49),vec4(.154,.122,.82,.93),
  vec4(.172,.290,.38,.53),vec4(.199,.181,.44,.89),
  vec4(.159,.260,.32,.24),vec4(.176,.118,.52,.68));
 void main(){
  float seed=fract(tree.x*.239+tree.z*.547);
  vec4 f=form[int(seed*8.)];
  float close=detail(),t=spray.x,side=spray.y,key=spray.w;
  float angle=seed*26.73+1.5*fract(seed*31.+key);
  vec2 axis=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*position.xz;
  vec2 across=vec2(-axis.y,axis.x);
  float h=mix(f.y,.984,position.y);
  float variation=fract(seed*34.1+key*57.);
  float reach=width(seed)*1.98*f.x*pow(1.-position.y,.75)*spray.z*(.75+.39*variation);
  reach*=.60+.40*close;
  // Drooping tips curve back up toward the sun. The two skirts have
  // slightly different twists and meet exactly on the woody spine.
  float tip=t*t*t*t;
  float wave=sin(9.1*t+key*27.+side*3.4);
  float drop=(.33+f.z*(.77-position.y)+.45*(key-.5))*t*(1.41-.56*t)-.128*tip;
  drop+=(.24+.095*variation+.087*wave)*abs(side)*(1.-.54*t)+.044*wave*t;
  float twist=.39*t*(key-.5)+.11*sin(t*3.9)*sin(key*17.);
  vec2 xz=trunk(h,seed)+reach*(t*axis+(.268*side+twist)*across);
  world=vec3(xz.x,tree.y+tree.w*h-drop*reach,xz.y);
  float id=clamp(floor(f.w*5.9+3.65*(variation-.42)),0.,7.);
  atlas=tile(id,vec2(.5+.497*side,.003+.994*t));
  float light=dot(axis,vec2(.83,.555));
  float shade=(.54+.21*h+.19*t)*(.86+.16*key+.05*wave);
  foliage=vec4(shade,h,light*.48,close);
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
 }`
