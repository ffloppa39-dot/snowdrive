// Linear 16-bit HDR world lighting, physical solar/lunar sky radiance,
// projector headlamps with chromatic cutoff, and alpine aerial perspective.
export const north=-2.215
export const moon=[.049,.227,-1]
export const sunPos=[6,3.6,4]

export const hdrCommon=`
#ifndef SNOWDRIVE_HDR
#define SNOWDRIVE_HDR
const vec3 SUN_DIR=normalize(vec3(6.,3.6,4.));
// Linear irradiance under a cloud deck. Use the same white point on
// both sides of the seam between the deformable strip and the terrain.
const vec3 NIGHT_SNOW=vec3(.014,.017,.022);
vec3 toLinear(vec3 c){return pow(max(c,vec3(0.)),vec3(2.2));}
#endif
`
const nightUniform=hdrCommon+`
#ifndef SNOWDRIVE_SKY
#define SNOWDRIVE_SKY
uniform float night;
#endif
`
export const horizon=nightUniform+`
uniform sampler2D alps,skyline;
vec3 skyHash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
 p3+=dot(p3,p3.yxz+33.33);
 return fract((p3.xxy+p3.yxx)*p3.zyx);
}
float vapour(vec2 p){
 vec2 i=floor(p),u=fract(p);
 u=u*u*(3.-2.*u);
 return mix(mix(skyHash(i).x,skyHash(i+vec2(1,0)).x,u.x),
  mix(skyHash(i+vec2(0,1)).x,skyHash(i+1.).x,u.x),u.y);
}
vec3 starfield(vec2 p,float count,float size,float threshold,float pixel){
 vec2 st=p*count;
 vec3 rnd=skyHash(mod(floor(st),count));
 vec2 delta=fract(st)-.18-.64*rnd.xy;
 float power=smoothstep(threshold,1.,rnd.z);
 float radius=size*(.58+power*.42);
 float footprint=radius*radius+.28*pixel*pixel*count*count;
 float spot=exp2(-dot(delta,delta)/footprint)*radius*radius/footprint;
 return mix(vec3(.62,.79,1.),vec3(1.,.90,.68),rnd.y)*power*spot;
}
vec3 moonlight(vec3 d,vec2 uv,vec3 c){
 float ridge=dot(texture2D(skyline,vec2(uv.x,.5)).rg,vec2(256.,1.)/257.);
 vec2 skyCoord=vec2(uv.x,asin(clamp(d.y,-1.,1.))*.15915494);
 float px=clamp(length(fwidth(skyCoord)),.00004,.003);
 float border=max(.0005,px*2.25);
 float open=smoothstep(-border,border,uv.y-ridge);
 vec3 m=normalize(vec3(${moon.map(x=>x.toFixed(4)).join(',')}));
 float a=length(d-m);
 float l=dot(c,vec3(.51,.39,.10));
 float lit=smoothstep(.51,.97,c.r);
 float slope=.19+.49*l*l+.36*lit+.12*exp2(-a*a*34.)*l;
 // Snow haze fills the lower valleys. Keep distant mountains behind
 // the local treeline as the two approach the same horizon colour.
 float valley=1.-smoothstep(-.05,.19,d.y);
 vec3 rockLin=mix(NIGHT_SNOW*slope,vec3(.018,.021,.026),.87*valley);
 if(open<=0.)return rockLin;
 // Project two irregular cloud layers onto a shallow dome. Near the
 // horizon snow-laden air hides most stars and diffuses the lunar disc.
 vec2 uvCloud=d.xz/(.26+max(0.,d.y));
 vec2 p=uvCloud*2.7;
 float cloud=vapour(p)+.46*vapour(p*2.24+4.7)+.18*vapour(p*5.51);
 float veil=smoothstep(.31,1.27,cloud);
 vec3 skyLin=mix(vec3(.018,.021,.026),vec3(.003,.004,.006),smoothstep(-.04,.58,d.y));
 skyLin*=.74+.42*veil;
 float halo=.005*exp2(-a*a*28.)+.016*exp2(-a*26.)+.037*exp2(-a*a*1350.);
 // About half a degree across. Filter the disc itself at low resolution.
 float disc=1.-smoothstep(.005-border,.005+border,a);
 skyLin+=vec3(.92,.955,1.)*(halo*(.60+.44*cloud)+.22*disc*(1.-.78*veil));
 float gap=smoothstep(.07,.45,d.y)*(1.-smoothstep(.22,.63,veil));
 skyLin+=starfield(skyCoord,194.,.029,.92,px)*.09*gap;
 return mix(rockLin,skyLin,open);
}
vec3 sunset(vec3 d){
 float h=asin(clamp(d.y,-1.,1.))+.000103*(cameraPosition.y-78.);
 vec2 uv=vec2(.5+(atan(d.x,-d.z)+${north})*.15915494,.375+h*1.023);
 vec3 raw=textureLod(alps,uv,0.).rgb;
 if(night>.5)return moonlight(d,uv,raw);
 float ridge=dot(texture2D(skyline,vec2(uv.x,.5)).rg,vec2(256.,1.)/257.);
 float open=smoothstep(-.0025,.0035,uv.y-ridge);
 vec3 c=raw+vec3(.028,.012,.011)*smoothstep(.54,.889,raw.r);
 c=mix(c,vec3(.474,.576,.766),smoothstep(.42,.86,h));
 c=mix(c,vec3(.73,.777,.86),smoothstep(.19,.44,-h));
 vec3 lin=toLinear(c);
 // HDR sunlit snow peaks & glacial ridges above 1.0 linear radiance
 float peakGlow=smoothstep(.72,.985,raw.r)*(1.-open*.5)*smoothstep(-.08,.24,h);
 lin+=vec3(1.,.88,.74)*peakGlow*.78;
 // Physical HDR solar disc & warm golden alpine Mie scatter occluded by mountain ridge
 float sunCos=max(0.,dot(d,SUN_DIR));
 float ang2=max(0.,2.-2.*sunCos);
 vec3 corona=vec3(1.,.66,.38)*pow(sunCos,7.)*.46+vec3(1.,.76,.48)*exp2(-ang2*38.)*2.4;
 vec3 solarDisc=vec3(1.,.92,.78)*exp2(-ang2*1150.)*34.;
 lin+=corona*(.18+.82*open)+solarDisc*open;
 return lin;
}
`
export const air=nightUniform+`
uniform float visibility;
vec3 mist(vec3 c,vec3 w,float dist){
 vec3 ray=(w-cameraPosition)/max(.001,dist);
 float amount=1.-exp(-dist*.00118-dist*dist*.00000305);
 vec3 sky=toLinear(mix(vec3(.695,.749,.861),vec3(.889,.77,.754),clamp((w.y-cameraPosition.y)*.004,0.,.46)));
 float sunScatter=pow(max(0.,dot(ray,SUN_DIR)),5.);
 sky+=vec3(1.,.68,.40)*sunScatter*.42;
 if(night>.5){
  vec3 m=normalize(vec3(${moon.map(x=>x.toFixed(4)).join(',')}));
  sky=vec3(.018,.021,.026)+.003*clamp((cameraPosition.y-w.y)*.014,0.,1.);
  sky+=vec3(.004,.0045,.0055)*pow(max(0.,dot(ray,m)),9.);
  amount=1.-exp(-dist*.0072-dist*dist*.000024);
 }
 return mix(c,sky,amount);
}
`
// Physical HDR Bi-LED projector beams with sharp chromatic cutoff & quad tail wash.
export const beams=nightUniform+`
uniform vec3 carPos;
uniform vec4 carDir;
uniform float stopLight;
uniform float level;
uniform float highBeam;
uniform sampler2D warmMap;
uniform vec4 warmRect;
vec3 reflectedGold(vec3 w){
 float f=texture2D(warmMap,(w.xz-warmRect.xy)*warmRect.zw).r;
 return vec3(.96,.446,.147)*f*(night>.5?.32:.24);
}
vec3 projector(float x,float y,float t,float high){
 float width=.34+t*.285;
 float l=(x-.071*t)/width;
 float low=exp2(-1.24*l*l);
 float edge=.581-.0095*t+smoothstep(.13,.26,x/(t+.1))*.21;
 float dip=1.-smoothstep(edge-.10-.007*t,edge+.088+.008*t,y);
 // Real projector lens sapphire-violet chromatic dispersion band along cutoff
 float cutoffDist=(y-edge)/(.045+.004*t);
 float fringe=exp2(-2.4*cutoffDist*cutoffDist)*low*(1.-smoothstep(18.,48.,t));
 float ground=smoothstep(-.95-.146*t,-.08-.06*t,y);
 float atten=(1.-smoothstep(28.,64.,t))/(1.+.0011*t*t);
 vec3 col=vec3(.95,.98,1.)*(low*dip*atten)+vec3(.38,.62,1.)*(fringe*atten*.55);
 if(high>.5){
  float u=x/(.37+.122*t),v=(y-.62)/(.38+.058*t);
  float punch=exp2(-1.28*u*u-.94*v*v)*(1.-smoothstep(92.,162.,t))/(1.+.000155*t*t);
  col+=vec3(.96,.99,1.)*punch*1.35;
 }
 return col*ground;
}
vec3 lamps(vec3 w){
 vec3 q=w-carPos;
 vec2 d=vec2(dot(q.xz,carDir.yx),dot(q.xz,vec2(carDir.x,-carDir.y)));
 float y=q.y-dot(d,carDir.wz);
 float x=abs(d.x);
 float t=max(.0,d.y-2.);
 if(night>.5||highBeam>.5){
  // The patch directly in front of the car bounces a little light
  // outwards. Bank faces, nearby branches and blowing snow share it.
  vec3 bounce=vec3(0.);
  if(night>.5&&abs(d.y-5.)<20.&&x<16.){
   vec3 p=vec3(x-3.6,d.y-5.,y-.36);
   float spread=exp2(-dot(p*p,vec3(.069,.022,.39)));
   bounce=vec3(.092,.094,.099)*spread*(.42+.58*smoothstep(.8,2.65,x));
  }
  if(d.y<1.83){
   float a=x-.702,b=d.y+2.94;
   float wash=exp2(-1.02*a*a-.24*b*b-1.12*y*y);
   float led=exp2(-3.6*a*a-1.14*b*b-1.85*y*y);
   return bounce+vec3(1.,.016,.002)*stopLight*(1.32*led+.49*wash)*(night>.5?.73:.48);
  }
  if(t>162.||(highBeam<.5&&t>64.))return vec3(0.);
  vec3 pair=projector(d.x-.73,y,t,highBeam)+projector(-d.x-.73,y,t,highBeam);
  vec3 compressed=pair*1.58/(vec3(1.)+pair*.48);
  if(night>.5){
   // A broad, much weaker peripheral lobe catches the nearby bank and
   // tree trunks. The dipped cut-off rises on the passenger side.
   float lateral=d.x/(t+.75);
   float lift=.22*smoothstep(.005,.23,lateral);
   float upper=1.-smoothstep(.5+lift-.018*t,.8+lift+.012*t,y);
   float feather=exp2(-3.6*lateral*lateral)*(1.-smoothstep(9.,39.,t));
   float scatter=feather*(1.-smoothstep(.28,2.7+.026*t,y));
   compressed*=mix(.26,.48,smoothstep(1.,12.,t))*(.84+.16*upper);
   compressed+=vec3(.94,.965,1.)*(.133*feather*upper+.034*scatter);
  }
  return bounce+smoothstep(1.92,3.14,d.y)*compressed*(night>.5?1.:.28);
 }
 float lobe=(x-.77-t*.079)/(.53+.23*t);
 float falloff=1./(1.+.0032*t*t);
 float forward=smoothstep(1.85,3.,d.y)*(1.-smoothstep(23.,49.,t));
 float cutoff=(1.-smoothstep(.48,1.01+.026*t,y))*(1.-smoothstep(.2,1.28,-y-.08*t));
 float cone=forward*cutoff*falloff*exp2(-.91*lobe*lobe);
 float core=smoothstep(.52,5.,t);
 float red=stopLight*exp2(-2.5*(x-.70)*(x-.70)-1.06*(d.y+2.61)*(d.y+2.61)-1.6*y*y);
 vec3 lamp=vec3(.24,.26,.22)*cone*(.62+.38*core)+vec3(.65,.018,.003)*red;
 if(level>=2.){
  float shoulder=exp2(-1.9*pow(abs(x-.76-.33*t)/(.25+.168*t),2.));
  float hot=exp2(-1.63*pow(abs(x-.69-.012*t)/(.34+.115*t),2.));
  lamp+=forward*cutoff*falloff*(vec3(.14,.17,.24)*shoulder+vec3(.16,.18,.22)*hot);
  float pool=exp2(-1.48*(x-.68)*(x-.68)-.38*(d.y+2.96)*(d.y+2.96)-1.49*y*y);
  lamp+=vec3(.58,.016,.004)*stopLight*pool;
 }
 return lamp;
}
`
export const flecks=`
uniform sampler2D crystal;
vec3 micro(vec2 uv){return texture2D(crystal,uv).rgb-.5;}
`
export const skyVertex=`
varying vec3 ray;
void main(){
 gl_Position=vec4(position.xy,1.,1.);
 ray=vec3((position.x+projectionMatrix[2].x)/projectionMatrix[0].x,
          (position.y+projectionMatrix[2].y)/projectionMatrix[1].y,-1.)*mat3(viewMatrix);
}
`

export const hillside=horizon+air+flecks+beams+`
uniform sampler2D rockmap;
vec3 mountainside(vec3 world,vec3 wet){
 vec2 uv=world.xz+vec2(.39,.74)*world.y;
 vec3 n=micro(uv*.033),m=micro(uv*.132);
 vec2 strata=vec2(world.x*.91+world.z*.73,world.y-.17*world.x+.114*world.z);
 vec3 g=texture2D(rockmap,strata*.0148+vec2(n.g,n.r)*.048).rgb;
 vec3 a=texture2D(rockmap,vec2(world.z-world.x*.69,world.y+.23*world.x)*.032).rgb;
 float f=wet.x-.59+.17*n.g+.20*n.r+.09*m.r;
 float facets=clamp((g.r*.61+.39*a.r-.47)*1.69+.55*(g.b-.5),-.79,.73);
 float ledge=smoothstep(.51,.731,g.g*.77+.23*a.g+.147*n.g+.19*max(0.,.91-wet.y));
 float steep=smoothstep(.058,.65,wet.y+.51*facets+n.r*.36);
 float warm=smoothstep(.094,.338,f)*smoothstep(94.,202.,world.y);
 vec3 snow=toLinear(vec3(clamp(.934+(wet.x-.59)*.44,.719,1.)));
 vec3 stone=toLinear(clamp(vec3(.194,.211,.255)+vec3(.43,.426,.413)*(f+facets*.783)+vec3(.257,.119,.052)*warm,0.,1.2));
 vec3 ice=mix(snow,stone,steep*(1.-.87*ledge));
 ice*=1.-wet.z*.52;
 // HDR sunlight glint on frozen cliff ice ledges
 if(night<.5&&ledge>.15){
  vec3 eye=normalize(cameraPosition-world);
  vec3 cliffN=normalize(vec3(n.r*.45,.55+ledge*.4,n.b*.45));
  float sheen=pow(max(0.,dot(cliffN,normalize(eye+SUN_DIR))),42.);
  ice+=vec3(1.,.90,.78)*sheen*ledge*.65*(1.-wet.z);
 }
 float cloud=smoothstep(21.,137.,cameraPosition.y-world.y+17.*n.r);
 ice=mix(ice,toLinear(vec3(.715,.777,.889)+.069*m.r),.92*cloud);
 return ice;
}
vec3 distanceFog(vec3 colour,vec3 world,float d){
 vec3 c=mist(colour,world,d);
 float fade=smoothstep(visibility*.60,visibility,d);
 if(fade>0.)c=mix(c,sunset((world-cameraPosition)/d),fade);
 return c;
}
`
