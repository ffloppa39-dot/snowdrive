import * as T from 'three'

// 4-Level Dual-Kawase Physical HDR Mip-Chain Bloom (1/2 -> 1/4 -> 1/8 -> 1/16).
// Extracts true physical HDR energy above diffuse white snow (~0.85 linear),
// preserving ruby brake LEDs, golden garlands, solar clearcoat glints & headlamps.
export function highlights(renderer,source){
 const hasHalfFloat=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
 const opts={
  depthBuffer:false,
  type:hasHalfFloat?T.HalfFloatType:T.UnsignedByteType,
  minFilter:T.LinearFilter,
  magFilter:T.LinearFilter
 }
 const down=Array.from({length:4},()=>new T.WebGLRenderTarget(1,1,opts))
 const up=Array.from({length:3},()=>new T.WebGLRenderTarget(1,1,opts))

 const u={frame:{value:source},blend:{value:null},texel:{value:new T.Vector2()},mode:{value:0}}
 const scene=new T.Scene(),eye=new T.Camera()
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  uniforms:u,depthTest:false,depthWrite:false,
  vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:`
   varying vec2 st;
   uniform sampler2D frame,blend;
   uniform vec2 texel;
   uniform float mode;

   vec3 extractHDR(vec2 uv){
    vec3 c=max(vec3(0.),texture2D(frame,uv).rgb);
    // Soft quadratic knee threshold at 1.05 linear radiance (above 0.85 white snow)
    float br=max(c.r,max(c.g,c.b));
    float knee=.55;
    float soft=clamp(br-1.08+knee,0.,2.*knee);
    soft=(soft*soft)/(4.*knee+.0001);
    float contrib=max(soft,br-1.08)/max(br,.0001);
    // Anti-firefly Karis clamping on subpixel specular spikes
    vec3 extracted=c*contrib;
    return extracted/(1.+max(extracted.r,max(extracted.g,extracted.b))*.035);
   }

   void main(){
    if(mode<.5){
     // Mode 0: 5-tap HDR threshold + downsample
     vec2 d=texel;
     vec3 c=extractHDR(st)*.5;
     c+=(extractHDR(st+d)+extractHDR(st-d)+extractHDR(st+vec2(d.x,-d.y))+extractHDR(st+vec2(-d.x,d.y)))*.125;
     gl_FragColor=vec4(c,1.);
    }else if(mode<1.5){
     // Mode 1: Dual-Kawase 5-tap downsample
     vec2 d=texel;
     vec3 c=texture2D(frame,st).rgb*.5;
     c+=(texture2D(frame,st+d).rgb+texture2D(frame,st-d).rgb+
         texture2D(frame,st+vec2(d.x,-d.y)).rgb+texture2D(frame,st+vec2(-d.x,d.y)).rgb)*.125;
     gl_FragColor=vec4(c,1.);
    }else{
     // Mode 2: 9-tap tent filter upsample + progressive mip accumulation
     vec2 d=texel*1.25;
     vec3 s=texture2D(frame,st).rgb*4.;
     s+=(texture2D(frame,st+vec2(d.x,0.)).rgb+texture2D(frame,st-vec2(d.x,0.)).rgb+
         texture2D(frame,st+vec2(0.,d.y)).rgb+texture2D(frame,st-vec2(0.,d.y)).rgb)*2.;
     s+=texture2D(frame,st+d).rgb+texture2D(frame,st-d).rgb+
        texture2D(frame,st+vec2(d.x,-d.y)).rgb+texture2D(frame,st+vec2(-d.x,d.y)).rgb;
     vec3 hi=texture2D(blend,st).rgb;
     gl_FragColor=vec4(hi+s*(1./16.)*.78,1.);
    }
   }`
 }))
 quad.frustumCulled=false;scene.add(quad)

 function runPass(dest,srcTex,blendTex,m){
  u.frame.value=srcTex;u.blend.value=blendTex;u.mode.value=m
  u.texel.value.set(1/dest.width,1/dest.height)
  renderer.setRenderTarget(dest);renderer.render(scene,eye)
 }

 return {
  render(){
   runPass(down[0],source,null,0)
   runPass(down[1],down[0].texture,null,1)
   runPass(down[2],down[1].texture,null,1)
   runPass(down[3],down[2].texture,null,1)
   runPass(up[2],down[3].texture,down[2].texture,2)
   runPass(up[1],up[2].texture,down[1].texture,2)
   runPass(up[0],up[1].texture,down[0].texture,2)
   return up[0].texture
  },
  resize(w,h){
   for(let i=0;i<4;i++){
    const s=1<<(i+1)
    const mw=Math.max(2,Math.ceil(w/s)),mh=Math.max(2,Math.ceil(h/s))
    down[i].setSize(mw,mh)
    if(i<3)up[i].setSize(mw,mh)
   }
  }
 }
}
