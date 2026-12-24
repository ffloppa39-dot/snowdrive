import * as T from 'three'
import {clamp,damp} from './physics.mjs'
import {highlights} from './glow.js'
import {shutter,shutterGLSL} from './shutter.js'

// Unified 16-bit HalfFloat Linear HDR Cinematography Pipeline:
// - Hardware MSAA + Resolved 24-bit DepthTexture
// - Depth-based View/World Position & Edge-Aware Normal Reconstruction
// - Screen-Space Ambient Occlusion (GTAO) + Alpine Snow Bounce GI
// - Screen-Space Reflections (SSR) on Ferrari Clearcoat/Glass & Compacted Ice Roadway
// - Liquid Windscreen Droplet Meniscus Refraction in Linear HDR
// - 4-Mip Dual-Kawase Physical HDR Bloom
// - AgX Punchy Filmic Tone Mapping + Optional PAL VHS Tape Signal Processing
export function lens(renderer,scene,{night,highBeam,carDir,crystal}){
 const hasHalfFloat=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
 const depthTex=new T.DepthTexture(2,2,T.UnsignedIntType)
 depthTex.minFilter=depthTex.magFilter=T.NearestFilter
 const target=new T.WebGLRenderTarget(2,2,{
  type:hasHalfFloat?T.HalfFloatType:T.UnsignedByteType,
  samples:Math.min(4,renderer.capabilities.maxSamples),
  depthBuffer:true,
  stencilBuffer:false,
  depthTexture:depthTex,
  resolveDepthBuffer:true,
  storeMultisampledDepthBuffer:true,
  generateMipmaps:false
 })
 const bloom=highlights(renderer,target.texture)
 const exposure=shutter()
 let profile
 const uniforms={
  night,highBeam,carDir,crystal,
  ...exposure.uniforms,
  frame:{value:target.texture},
  tDepth:{value:depthTex},
  glare:{value:null},
  level:{value:4},
  texel:{value:new T.Vector2()},
  time:{value:0},
  rate:{value:0},
  yaw:{value:0},
  kick:{value:0},
  inside:{value:0},
  wet:{value:0},
  power:{value:0},
  ssrStrength:{value:1},
  gtaoStrength:{value:1},
  carPos:{value:new T.Vector3()},
  projMatrix:{value:new T.Matrix4()},
  projInv:{value:new T.Matrix4()},
  camWorld:{value:new T.Matrix4()}
 }
 const pass=new T.Scene(),eye=new T.Camera()
 const screen=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  uniforms,depthWrite:false,depthTest:false,
  vertexShader:`
   varying vec2 coord;
   void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}
  `,
  fragmentShader:`
   varying vec2 coord;
   uniform sampler2D frame,glare,tDepth,crystal;
   uniform vec4 carDir;
   uniform float highBeam;
   uniform float level,night,ssrStrength,gtaoStrength;
   uniform vec2 texel;
   uniform float time,rate,yaw,kick,inside,wet,power;
   uniform vec3 carPos;
   uniform mat4 projMatrix,projInv,camWorld;

   float random(vec2 p){
    vec3 v=fract(vec3(p.xyx)*vec3(.1031,.0919,.0973));
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
   }
   vec3 at(vec2 p){return max(vec3(0.),texture2D(frame,p).rgb);}
   float gray(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}

   // Reconstruct exact view-space position from hardware depth buffer
   vec3 viewPosAt(vec2 uv,float rawDepth){
    vec4 ndc=vec4(uv*2.-1.,rawDepth*2.-1.,1.);
    vec4 vp=projInv*ndc;
    return vp.xyz/max(1e-6,vp.w);
   }

   ${shutterGLSL}
   // Integrate snow haze up to the nearest visible surface. The near
   // field is sampled more densely, where the beams first overlap.
   // Use metres along the road, so the cut-off follows grade and camber.
   vec3 carSpace(vec3 v){
    vec2 d=vec2(dot(v.xz,carDir.yx),dot(v.xz,vec2(carDir.x,-carDir.y)));
    return vec3(d.x,v.y-dot(d,carDir.wz),d.y);
   }
   vec3 headlightMist(vec3 vp){
    vec3 start=camWorld[3].xyz;
    vec3 eye=carSpace(start-carPos);
    vec3 worldRay=mat3(camWorld)*vp;
    vec3 ray=carSpace(worldRay);
    float farZ=eye.z+ray.z;
    if(farZ<2.05||ray.z<=0.)return vec3(0.);
    vec2 slope=ray.xy/ray.z;
    if(abs(slope.x)>1.65||slope.y>.54)return vec3(0.);
    // Distance bins approximate the fall-off of a pair of projectors.
    // Integrating to farZ keeps the windscreen frame and snowbanks solid.
    float density=0.,powder=0.;
    for(int i=0;i<6;i++){
     float a=2.1*exp2(float(i)*.84),b=1.79*a;
     float t=.5*(a+min(farZ,b));
     vec2 p=eye.xy+slope*(t-eye.z);
     float width=.72+.35*(t-2.);
     float lateral=p.x/width;
     float height=(p.y-.58+.013*t)/(.39+.085*t);
     float low=exp2(-.94*lateral*lateral-.94*max(0.,height)*max(0.,height));
     float high=highBeam*exp2(-2.7*lateral*lateral-.26*height*height);
     float path=clamp((farZ-a)/(b-a),0.,1.);
     density+=path*(low*1.65/(1.+.0029*t*t)+high*1.13/(1.+.00045*t*t));
     if(level>=2.&&i>=1&&i<=4){
      // Thin, wind-driven sheets of spindrift cross the light near
      // the surface. Sample the same spot in the world as the car moves.
      vec2 xz=start.xz+worldRay.xz*((t-eye.z)/ray.z);
      vec2 wind=xz+time*vec2(1.61,-.47);
      vec2 st=vec2(dot(wind,vec2(.96,-.28)),dot(wind,vec2(.28,.96)));
      float gust=textureLod(crystal,st*vec2(.026,.112),3.).g;
      float layer=(p.y-.28)/(.22+.017*t);
      powder+=path*(low+.42*high)*exp2(-layer*layer)*smoothstep(.42,.68,gust);
     }
    }
    // The same ice particles move across both lamps. Anchor the wisps
    // to the mountain, including when the driver looks sideways.
    vec3 cloud=start+worldRay*(min(ray.z,9.)/ray.z);
    vec2 uv=cloud.xz+vec2(.41,.89)*cloud.y+time*vec2(.31,-.11);
    float haze=textureLod(crystal,uv*.034,2.).g;
    float wisp=textureLod(crystal,uv*.121,2.).r;
    return vec3(.94,.97,1.)*(density*(.0044+.0046*haze+.002*wisp)+.023*powder);
   }

   // Edge-preserving view-space normal reconstruction (avoids silhouette halos)
   vec3 reconstructNormal(vec2 uv,vec3 vp){
    vec2 dx=vec2(texel.x,0.),dy=vec2(0.,texel.y);
    float dR=texture2D(tDepth,uv+dx).r,dL=texture2D(tDepth,uv-dx).r;
    float dU=texture2D(tDepth,uv+dy).r,dD=texture2D(tDepth,uv-dy).r;
    vec3 vpR=viewPosAt(uv+dx,dR)-vp,vpL=vp-viewPosAt(uv-dx,dL);
    vec3 vpU=viewPosAt(uv+dy,dU)-vp,vpD=vp-viewPosAt(uv-dy,dD);
    vec3 h=abs(vpR.z)<abs(vpL.z)?vpR:vpL;
    vec3 v=abs(vpU.z)<abs(vpD.z)?vpU:vpD;
    return normalize(cross(h,v));
   }

   // Interleaved 8-tap Screen-Space Horizon/GTAO Contact Occlusion
   float computeGTAO(vec2 uv,vec3 vp,vec3 vn){
    float dist=-vp.z;
    if(dist>95.||dist<.08)return 1.;
    // Inside the car the wheel, screen and vents are centimetres apart.
    // Use a short, stable kernel so trim doesn't stipple the gauges.
    bool closeUp=inside>.5&&dist<1.9;
    float radius=closeUp?min(.034,.015/dist):clamp(.44/dist,.003,.042);
    // Limit per-pixel rotation in the middle distance. The roughness
    // of a whitewashed wall should come from its material, not AO noise.
    float noise=closeUp?0.:random(floor(uv/texel))*mix(6.283185,.84,smoothstep(4.,14.,dist));
    float occ=0.;
    for(int i=0;i<8;i++){
     float fi=float(i);
     float ang=noise+fi*2.399963;
     float r=radius*(.22+.78*(fi+.5)/8.);
     vec2 sampleUV=uv+vec2(cos(ang),sin(ang)*(texel.y/texel.x))*r;
     if(sampleUV.x<0.||sampleUV.x>1.||sampleUV.y<0.||sampleUV.y>1.)continue;
     float sd=texture2D(tDepth,sampleUV).r;
     if(sd>.9998)continue;
     vec3 svp=viewPosAt(sampleUV,sd);
     vec3 diff=svp-vp;
     float d2=dot(diff,diff);
     float len=sqrt(max(1e-6,d2));
     float rangeCheck=closeUp?1.-smoothstep(.012,.079,len):smoothstep(0.,1.,1.15/max(.01,abs(vp.z-svp.z)));
     float horizon=max(0.,dot(vn,diff/len)-.08);
     occ+=horizon*rangeCheck/(1.+d2*1.8);
    }
    float fade=1.-smoothstep(45.,95.,dist);
    float amount=closeUp?.145:mix(.24,.15,smoothstep(4.,20.,dist));
    return clamp(1.-occ*amount*gtaoStrength*fade,.28,1.);
   }

   // 14-step Jittered Screen-Space Raymarcher (SSR) in View Space
   vec4 traceSSR(vec2 uv,vec3 vp,vec3 vn){
    vec3 V=normalize(-vp);
    vec3 R=reflect(-V,vn);
    // Skip rays pointing strongly toward camera
    if(R.z>.45)return vec4(0.);
    float dist=-vp.z;
    float maxDist=min(58.,max(6.,dist*1.6));
    float jitter=random(floor(uv/texel)+fract(time)*.17);
    vec3 rayStep=R*(maxDist/14.);
    vec3 cur=vp+R*.14+rayStep*jitter;
    for(int i=0;i<14;i++){
     cur+=rayStep;
     rayStep*=1.08;
     vec4 clip=projMatrix*vec4(cur,1.);
     if(clip.w<=.01)break;
     vec3 ndc=clip.xyz/clip.w;
     vec2 suv=ndc.xy*.5+.5;
     if(suv.x<.005||suv.x>.995||suv.y<.005||suv.y>.995)break;
     float sceneD=texture2D(tDepth,suv).r;
     vec3 svp=viewPosAt(suv,sceneD);
     float diff=cur.z-svp.z; // both negative; hit when cur.z < svp.z (diff < 0)
     float thick=.38+.055*(-cur.z);
     if(diff<0.&&diff>-thick){
      // Binary refine 1 step for sub-texel sharpness
      vec3 mid=cur-rayStep*.5;
      vec4 mClip=projMatrix*vec4(mid,1.);
      vec2 muv=(mClip.xy/mClip.w)*.5+.5;
      float md=texture2D(tDepth,muv).r;
      vec2 hitUV=(mid.z<viewPosAt(muv,md).z)?muv:suv;
      vec2 border=smoothstep(vec2(0.),vec2(.09,.11),hitUV)*(1.-smoothstep(vec2(.91,.89),vec2(1.),hitUV));
      float conf=border.x*border.y*(1.-float(i)/15.)*(1.-smoothstep(.05,.45,R.z));
      return vec4(at(hitUV),conf);
     }
    }
    return vec4(0.);
   }

   // AgX Filmic Tone Mapping (Troy Sobotka / Three.js AgX + Punchy Automotive Look)
   vec3 agxDefaultContrastApprox(vec3 x){
    vec3 x2=x*x,x4=x2*x2;
    return +15.5*x4*x2 - 40.14*x4*x + 31.96*x4 - 6.868*x2*x + .4298*x2 + .1191*x - .00232;
   }
   vec3 agxToneMap(vec3 val){
    const mat3 agxIn=mat3(
     .842479062253094, .0423282422610123, .0423756549057051,
     .0784335999999992, .878468636469772, .0784336,
     .0792237451477643, .0791661274605434, .879142973793104
    );
    const mat3 agxOut=mat3(
     1.19687900512017, -.0528968517574562, -.0529716355144438,
     -.0980208811401368, 1.15190312990417, -.0980434501171241,
     -.0990297440797205, -.0989611768448433, 1.15107367264116
    );
    const float minEv=-12.47393,maxEv=4.026069;
    val=max(val*mix(1.60,.64,night),vec3(1e-6));
    val=agxIn*val;
    val=clamp(log2(val),minEv,maxEv);
    val=(val-minEv)/(maxEv-minEv);
    val=agxDefaultContrastApprox(val);
    // Subtle Cinema Golden/Punchy grading: rich obsidian blacks & vibrant colour
    float luma=dot(val,vec3(.2126,.7152,.0722));
    val=luma+(val-luma)*mix(.92,1.12,smoothstep(.08,.55,luma));
    val=pow(max(val,vec3(0.)),vec3(1.045));
    val=agxOut*val;
    // The AgX sigmoid produces a display-referred signal. Linearise it
    // before the sRGB transfer or black leather and night skies turn grey.
    val=pow(clamp(val,0.,1.),vec3(2.2));
    val+=mix(vec3(.0012,.0014,.00185),vec3(.00038,.00044,.00055),night)*(1.-val);
    return mix(val*12.92,1.055*pow(val,vec3(1./2.4))-.055,step(.0031308,val));
   }

   void main(){
    vec2 p=coord-.5;
    float rim=dot(p,p);
    float f=power*(1.-inside*.48);
    float field=0.,row=0.,group=0.,dev=0.,line=0.,scar=0.,head=0.;
    vec2 centre=coord;
    vec4 focus;
    vec3 hdr;

    if(power<.01){
     focus=texture2D(frame,centre);
     hdr=max(vec3(0.),focus.rgb);
    }else{
     vec2 wobble=vec2(.59*sin(time*2.6)+.25*cos(11.33*time),.535*sin(time*4.17)+.21*sin(time*19.));
     wobble+=vec2(sin(time*48.),sin(time*43.15))*kick*1.8;
     field=mod(floor(time*50.),521.);
     row=floor(coord.y*576.);
     group=floor(row/11.);
     dev=mix(random(vec2(group,field)),random(vec2(group+1.,field)),smoothstep(0.,1.,fract(row/11.)))-.5;
     vec2 rf=vec2(row,field);
     line=random(rf)-.5;
     float drift=.21*sin(time*9.4+coord.y*10.)+.12*sin(time*23.+coord.y*24.);
     float lost=step(.99958,random(rf.yx+71.));
     scar=lost*(1.-smoothstep(.0,.112,abs(coord.x-random(rf+93.))));
     head=1.-smoothstep(.003,.023,coord.y);
     float skew=(.43*dev+.269*line+drift)*(1.+kick)+head*(dev*3.4+.53*line)+scar*1.75;
     centre=.5+p*(1.+(-.013+.016*rim)*f)+texel*(wobble+vec2(skew,0.))*f;
     centre.x+=texel.x*(p.y*(yaw*1.7+.18*sin(time*7.)))*f;
     vec2 move=(p*rate*(1.35+7.6*rim)+vec2(yaw*1.63,kick*.65))*f;
     vec2 dx=texel*(vec2(.91,.197)*f+.39*move);
     vec2 dy=texel*(vec2(-.224,.78)*f-.23*move);
     focus=texture2D(frame,centre);
     vec3 mid=max(vec3(0.),focus.rgb);
     hdr=mid*.24+.19*(at(centre+dx)+at(centre-dx)+at(centre+dy)+at(centre-dy));
    }

    // Depth-aware GTAO Contact Shadows & SSR Real-Time Reflections (in Linear HDR)
    float rawD=texture2D(tDepth,centre).r;
    vec2 span=vec2(0.);
    vec3 vp=viewPosAt(centre,rawD);
    if(dot(travel.xyz,travel.xyz)>0.&&(wet<.5||focus.a>.98)){
     span=streak(centre,vp);
     hdr=expose(hdr,centre,span);
    }
    float blurred=smoothstep(.55,2.,length(span/texel));
    if(rawD<.9998&&(gtaoStrength>.01||ssrStrength>.01)&&!(wet>.5&&focus.a<.92)){
     vec3 vn=reconstructNormal(centre,vp);
     if(gtaoStrength>.01){
      float ao=computeGTAO(centre,vp,vn);
      // Cool translucent alpine snow-blue tint inside shaded crevices
      vec3 aoTint=mix(vec3(.66,.77,.96),vec3(1.),ao);
      hdr*=mix(vec3(1.),ao*aoTint,smoothstep(0.05,.55,1.-ao)*(1.-.72*blurred));
     }
     if(ssrStrength>.01){
      vec3 wPos=(camWorld*vec4(vp,1.)).xyz;
      vec3 wNorm=normalize(mat3(camWorld)*vn);
      vec3 V=normalize(-vp);
      float fres=pow(1.-max(0.,dot(vn,V)),4.0);
      float carDist=length(wPos-carPos);
      float lum=gray(hdr);
      float reflectWeight=0.;
      if(inside<.5&&carDist<2.75&&wPos.y>carPos.y+.18){
       // Ferrari clearcoat & glazing self-reflection (doors, hood, rear deck)
       reflectWeight=(.11+.54*fres)*(1.-smoothstep(.12,1.8,lum))*ssrStrength;
      }else if(wNorm.y>.76&&-vp.z<82.&&carDist>2.75){
       // Compacted alpine snow & icy track grazing Fresnel reflection
       reflectWeight=fres*.36*(1.-smoothstep(22.,82.,-vp.z))*ssrStrength;
      }
      reflectWeight*=1.-.9*blurred;
      if(reflectWeight>.014){
       vec4 hit=traceSSR(centre,vp,vn);
       if(hit.a>.005){
        // Soft clamp extreme specular spikes in SSR hit
        // Only packed ice retains a reflection. Rough snow scatters a
        // bright return over many grains instead of one glittering pixel.
        float peak=max(hit.r,max(hit.g,hit.b));
        float rolloff=mix(.04,carDist>2.75?5.4:1.4,night);
        vec3 refl=hit.rgb/(1.+peak*rolloff);
        hdr=mix(hdr,hdr*(1.-reflectWeight*.45)+refl*reflectWeight,hit.a);
       }
      }
     }
    }

    if(inside>.5&&night>.5&&-vp.z>2.1){
     hdr+=headlightMist(vp);
    }

    // Windscreen liquid droplet meniscus refraction in Linear HDR
    if(wet>.5&&focus.a<.99){
     vec2 tx=vec2(texel.x,0.),ty=vec2(0.,texel.y);
     float height=1.-focus.a;
     vec2 normal=vec2(texture2D(frame,centre+tx).a-texture2D(frame,centre-tx).a,
                       texture2D(frame,centre+ty).a-texture2D(frame,centre-ty).a);
     vec2 slope=normal*2.12;
     float l=length(slope);
     vec2 refractUV=centre-texel*(slope*12.+vec2(0.,height*5.));
     vec3 image=at(refractUV)*.64+.18*(at(refractUV+texel*2.)+at(refractUV-texel*2.));
     float side=smoothstep(.15,1.65,l);
     float rimLight=smoothstep(.39,1.82,dot(slope,vec2(-.44,.89)));
     float shine=1.-smoothstep(.037,.492,length(slope-vec2(-.37,.72)));
     vec3 edge=mix(vec3(.028,.042,.075),vec3(.008,.009,.011),night);
     vec3 drop=mix(image,edge,.15+.38*side);
     vec3 glint=mix(vec3(1.),vec3(.063)+min(image*.96,vec3(.47)),night);
     drop+=(vec3(.42,.50,.65)*rimLight+vec3(.88,.88,.82)*shine)*glint;
     drop+=(.045*height+.035*smoothstep(.3,1.,-slope.y))*(1.-night*.75);
     hdr=mix(hdr,drop,smoothstep(.007,.213,height)*.92);
    }

    // Composite 4-mip Dual-Kawase Physical HDR Bloom in Linear HDR
    if(level>=2.){
     vec3 glow=max(vec3(0.),texture2D(glare,centre).rgb);
     if(blurred>.01){
      vec2 d=span*.31;
      glow=mix(glow,.5*(texture2D(glare,centre+d).rgb+texture2D(glare,centre-d).rgb),.62*blurred);
     }
     float bloomGain=(level>=3.5?.34:level>=2.5?.28:.19)*(1.-.38*inside);
     hdr+=glow*bloomGain*mix(vec3(1.,.93,.86),vec3(.94,.97,1.04),night);
     hdr*=1.-.105*rim;
    }

    // AgX Filmic Tone Mapping -> sRGB Display Signal
    vec3 soft=agxToneMap(hdr);

    // Subtle crispness micro-contrast on Cinema/Ultra when VHS is off
    if(level>2.5&&power<.01&&focus.a>.98&&blurred<.98){
     vec2 x=vec2(texel.x,0.),y=vec2(0.,texel.y);
     vec3 neigh=.25*(agxToneMap(at(centre+x))+agxToneMap(at(centre-x))+agxToneMap(at(centre+y))+agxToneMap(at(centre-y)));
     soft=clamp(soft+clamp(soft-neigh,-.085,.085)*.22*(1.-blurred),0.,1.);
    }

    // A fixed sub-code-value dither avoids visible rings in the dark fog.
    soft+=night*(random(gl_FragCoord.xy)-.5)/255.;
    if(power<.01){gl_FragColor=vec4(soft,1.);return;}

    // PAL VHS Tape Chroma Delay & Half-Tone Noise (toggled via 'T')
    vec2 hx=vec2(texel.x,0.);
    vec2 cpos=centre-hx*(.53+.31*dev+.37*line);
    vec3 a=agxToneMap(at(cpos-hx*1.74)),b=agxToneMap(at(cpos+hx*1.92));
    vec3 near=(a+b)*.5;
    vec3 tail=agxToneMap(at(cpos-hx*4.25))*.53+agxToneMap(at(cpos-hx*7.85))*.26+agxToneMap(at(cpos+hx*4.12))*.21;
    vec3 chroma=.58*near+.42*tail;
    float lum=dot(soft,vec3(.265,.626,.109));
    vec3 c=soft+f*.662*((chroma-dot(chroma,vec3(.265,.626,.109)))-(soft-lum));
    float red=max(0.,soft.r-max(soft.b,soft.g));
    float halo=max(0.,chroma.r-(chroma.g+chroma.b)*.5);
    c+=vec3(.32,.059,.012)*halo+vec3(.142,.105,.039)*red;
    c+=f*(.057*max(vec3(0.),chroma-.71)+.069*max(vec3(0.),tail-.8));
    c+=clamp(lum-dot(near,vec3(.265,.626,.109)),-.26,.26)*.103*f;
    float stamp=floor(time*25.);
    float grit=random(floor(coord/texel)+mod(stamp,197.)*17.)-.5;
    float band=random(vec2(floor(coord.x*124.),row)+field)-.5;
    float tint=(random(vec2(group,field))-.5)*.009;
    vec3 muted=mix(c,vec3(dot(c,vec3(.265,.626,.109))),.094*f);
    muted+=vec3(.021,.017,.017)*max(0.,1.-lum*2.)*f*(1.-night*.84);
    muted*=1.-.145*f*rim;
    float dark=1.-smoothstep(.59,.836,lum);
    float hiss=grit*(.041-.016*lum)+band*.016+line*.012+.008*dev;
    muted+=f*dark*(hiss+vec3(tint,.0,-tint)+scar*(.32+grit*.52)+head*(.073*band+.029*line));
    gl_FragColor=vec4(clamp(muted,0.,1.),1.);
   }`
 }))
 screen.frustumCulled=false;pass.add(screen)
 let pan=0
 const stats={calls:0,triangles:0}
 return {
  setTape(on){uniforms.power.value=Number(on)},
  configure(p){
   profile=p
   uniforms.level.value=p.level
   uniforms.ssrStrength.value=p.ssr||0
   uniforms.gtaoStrength.value=p.gtao||0
   const samples=Math.min(p.samples,renderer.capabilities.maxSamples)
   if(target.samples!==samples){target.dispose();target.samples=samples}
  },
  resize(w,h,quality){
   const tape=uniforms.power.value
   const tapeScale=[.84,.67,.75,.84,.9][profile.level]??.84
   const budget=profile.pixels*(tape?tapeScale:1)
   const scale=Math.min(1,Math.sqrt(budget/(w*h)))*quality
   const a=Math.max(2,Math.round(w*scale/2)*2),b=Math.max(2,Math.round(h*scale/2)*2)
   target.setSize(a,b)
   depthTex.image.width=a;depthTex.image.height=b
   uniforms.texel.value.set(1/a,1/b)
   bloom.resize(profile.level>=2?a:2,profile.level>=2?b:2)
  },
  render(camera,s,inside,dt,drops){
   const v=clamp(Math.abs(s.speed)/30)
   pan=damp(pan,clamp(s.yawRate,-1,1),8,dt)
   uniforms.wet.value=drops?1:0
   uniforms.time.value=s.clock
   uniforms.rate.value=v;uniforms.yaw.value=pan
   uniforms.kick.value=clamp(.075*v+.16*s.rumble+.37*s.hit)
   uniforms.inside.value=Number(inside)
   uniforms.carPos.value.set(s.x,s.y,s.z)
   camera.updateMatrixWorld()
   exposure.update(camera,s,pan,night.value)
   uniforms.projMatrix.value.copy(camera.projectionMatrix)
   uniforms.projInv.value.copy(camera.projectionMatrixInverse)
   uniforms.camWorld.value.copy(camera.matrixWorld)
   renderer.setRenderTarget(target)
   renderer.render(scene,camera)
   const bloomPasses=profile.level>=2?7:0
   stats.calls=renderer.info.render.calls+1+(drops?1:0)+bloomPasses
   stats.triangles=renderer.info.render.triangles+2+drops*2
   uniforms.glare.value=profile.level>=2?bloom.render():null
   renderer.setRenderTarget(null)
   renderer.render(pass,eye)
  },
  state:()=>({
   ...stats,
   level:profile.level,
   hdr:hasHalfFloat,
   ssr:uniforms.ssrStrength.value,
   gtao:uniforms.gtaoStrength.value,
   msaa:target.samples,
   vhs:!!uniforms.power.value,
   sensor:[target.width,target.height]
  })
 }
}
