import {runoff,sideCell} from './runoff.js'
import {slush} from './slush.js'
// A displaced snow surface laid on the GLB, with real edges, changing
// silhouette and self-occlusion. There is no camera-facing quad here.
import * as T from 'three'
import {chunks} from './chunks.js'
import {ease,rng} from './pass.mjs'
import {clamp} from './physics.mjs'
import {envelope,NX,NU} from './mantle-grid.mjs'
import {cell,W,H} from './slab.mjs'
const {min,max,floor,sin,cos,abs}=Math
export function mantle(body,slab,grain,night){
 const flanks=runoff(body,slab,grain,night)
 const panels=slush(body,grain,night)
 // A small copy of the backlight portion of the envelope for the
 // interior mirror. That camera sits outside the body, behind the glass.
 const rearPixels=new Uint8Array(30*35)
 const rear=new T.DataTexture(rearPixels,30,35,T.RedFormat)
 rear.minFilter=rear.magFilter=T.LinearFilter;rear.needsUpdate=true
 function rearGlass(){
  for(let j=0,k=0;j<35;j++)for(let i=0;i<30;i++,k++)
   rearPixels[k]=clamp(Math.round(depth.array[(147-j)*NU+19+i]*3590),0,255)
  rear.needsUpdate=true
 }
 const surfaces=['Nero','Glass','Tint','Backlight','Edge','Seal','Seam','HeadlampGlass','Gasket']
 const parts=body.children.filter(m=>surfaces.includes(m.material?.name)).map(m=>[m.geometry.attributes.position.array,m.geometry.index.array,m.material.name])
 const {x,u,y,indices,glass,edge,counts,foot,lip}=envelope(parts)
 const g=new T.BufferGeometry(),len=y.length,capacity=len+foot.size
 const xyz=new T.BufferAttribute(new Float32Array(capacity*3),3)
 const attr=new T.BufferAttribute(new Float32Array(capacity*2),2)
 const depth=new T.BufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage)
 const rough=new Float32Array(len),hold=new Float32Array(len),flat=new Float32Array(len)
 const cells=new Uint16Array(len),bias=new Float32Array(len),mask=new Float32Array(len)
 const random=rng(38294),pour=chunks(body,night),flow=new Float32Array(len)
 const slopeU=new Float32Array(len),slopeX=new Float32Array(len)
 let flakes=rng(7378),tumble=0
 for(let i=0,k=0;i<NX;i++)for(let j=0;j<NU;j++,k++){
  const a=x[i],b=u[j],z=y[k]
  xyz.setXYZ(k,a,z,-b)
  if(!z)continue
  const lobe=sin(a*10+b*6+sin(b*15))*cos(7*b-a*4)
  const fleck=sin(a*44+b*29)*sin(42*b-7*a)
  const patch=.49+.20*lobe+.04*fleck+.042*(random()-.5)+.13*sin(b*8-a*6)
  slopeU[k]=clamp(((y[k-1]||z)-(y[k+1]||z))/.075,-1,1)
  slopeX[k]=clamp(((y[k-NU]||z)-(y[k+NU]||z))/.075,-1,1)
  rough[k]=patch
  const lateral=ease((abs(b)-.53)/.39)
  const sidelight=clamp((.93-z)*4)
  const cowl=(a+.5835)*.923+(z-.882)*.385
  cells[k]=glass[k]===2?sideCell(a,z,b):clamp(floor(cowl/cell),0,H-1)*W+clamp(floor((b+.8)/cell),0,W-1)
  hold[k]=.55*patch+.14*sin(a*4+b*10)+.21*sin(b*6-a*7+lobe)+.16*random()
  bias[k]=.61+.47*patch+.31*edge[k]-.32*lateral-.29*sidelight
  mask[k]=ease((a+2.35)/.18)*ease((2.33-a)/.17)*(.14+.86*ease(edge[k]*1.3))
  attr.setXY(k,glass[k],patch)
 }
 for(const [top,bottom] of foot){
  const [along,high,side]=lip.get(top)
  xyz.setXYZ(top,along,high,side)
  xyz.setXYZ(bottom,along,min(high-.006,y[top]-.004),side)
  attr.setXY(bottom,0,rough[top]);depth.array[bottom]=-.014
 }
 g.setAttribute('position',xyz);g.setAttribute('crust',attr);g.setAttribute('mass',depth);g.setIndex(indices)
 g.computeBoundingSphere();g.boundingSphere.radius+=1.5
 const uniform={night,grain:{value:grain},cabin:{value:0}}
 const shell=new T.Mesh(g,new T.ShaderMaterial({
  uniforms:uniform,side:T.DoubleSide,
  vertexShader:`
   attribute vec2 crust;attribute float mass;
   varying vec3 p;varying vec3 shape;
   void main(){
    p=position;
    float roll=smoothstep(.72,1.02,abs(position.z));
    p.z+=sign(p.z)*(roll*.17+.38*step(1.5,crust.x))*max(.0,mass);
    p.y+=mass;
    shape=vec3(mass,crust);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
   }`,
  fragmentShader:`
   uniform sampler2D grain;uniform float cabin,night;
   varying vec3 p;varying vec3 shape;
   void main(){
    if(cabin>.5&&(shape.y>.05||p.x>-.43&&abs(p.z)>.50))discard;
    vec2 uv=p.xz+p.y*vec2(.46,.91);
    vec3 n=texture2D(grain,uv*.32).rgb-.5;
    vec3 ice=texture2D(grain,uv*1.12).rgb-.5;
    vec3 fleck=texture2D(grain,uv*.087+.011*n.rg).rgb-.5;
    float h=shape.x+.0074*n.g+.006*ice.r+.009*fleck.g;
    if(h<.0024||shape.x<.0001)discard;
    vec3 normal=normalize(cross(dFdx(p),dFdy(p)));
    if(normal.y<0.)normal=-normal;
    float rim=smoothstep(.001,.026,h+.008*n.b);
    float l=clamp(.803+.128*normal.y+.089*normal.x+.066*normal.z+.050*n.x+.054*ice.y+.107*(shape.z-.47),.54,1.);
    vec3 col=pow(max(mix(vec3(.49,.558,.657),vec3(l-.021,l,min(1.,l+.039)),rim),vec3(0.)),vec3(2.2));
    if(night>.5)col*=vec3(.042,.078,.158);
    gl_FragColor=vec4(col,1.);
   }`
 }))
 body.add(shell);shell.renderOrder=2;shell.name='Compacted powder'
 let old=false,front=0,back=0,area=0,roof=0,peak=0,phase=0
 function reset(){
  panels.coat.reset()
  flanks.reset();rearPixels.fill(0);rear.needsUpdate=true
  pour.reset();flakes=rng(7378);tumble=phase=0
  if(old){flat.fill(0);depth.array.fill(0);depth.needsUpdate=true}
  old=false;front=back=area=roof=peak=0
 }
 function tick(s,dt){
  pour.tick(s,dt)
  if(++phase%2)return
  dt*=2
  panels.coat.tick(s,dt)
  flanks.tick(dt,s)
  if(!slab.active){
   if(old){flat.fill(0);depth.array.fill(0);depth.needsUpdate=true;old=false;area=roof=peak=front=back=0;rearGlass()}
   return
  }
  old=true
  flow.fill(0)
  front=back=area=roof=peak=0
  const drop=clamp((slab.down-1)*.97)
  const elapsed=slab.bodyClock,heat=clamp(1-slab.coat)
  const slip=ease((elapsed-.68)/1.96)
  const time=s.clock
  for(let i=0,k=0;i<NX;i++){
   const a=x[i],distance=a+2.34,backPanel=ease((a-.19)/1.94)
   const f=slab.feed(floor(max(0,distance)*9.25))
   const source=slab.feed(floor(max(0,distance)*9.8/(1+.61*f.wind)))
   const surge=source.flow,throwBack=source.energy
   const drawOver=ease((throwBack*4.1+1.16-distance)/.83)
   const cowl=ease(1-abs(a+.577)/.172)
   const hood=ease((-a-.38)/1.14),bow=ease((-a-1.51)/.68)
   const thaw=heat*(.011+.006*elapsed)+drop*.033+.009*backPanel
   for(let j=0;j<NU;j++,k++){
    if(!y[k])continue
    let h=-.012
    if(glass[k]===2){
     h=min(.064,flanks.mass[cells[k]]*1.95)-.0052
    }else if(glass[k]===1){
     h=slab.depth[cells[k]]*1.055-.0028
    }else{
     const b=u[j],grain=rough[k],side=abs(b)
     const offset=abs(b-source.bias*.61)
     const breadth=ease((.79+throwBack*.94-offset+.31*(grain-.5))/.45)
     const amount=surge*drawOver*breadth*(.25+.75*throwBack)
     const snow=amount*bias[k]*(.069+.071*grain)*(1-.38*backPanel)
     // Coherent pressure pulse rolls back along the bonnet. Only
     // compacted snow remains on the panel after that pulse passes.
     const wave=amount*(.081*hood+.266*bow+.014)*(.76+.22*grain+.18*sin(a*10-time*13+b*6))
     const bonded=slab.coat*(.112+.054*grain)*bias[k]
     const runoff=.0035+(.085+.083*ease((side-.57)/.35)+.056*hood)*thaw
     const rested=max(0,min(bonded,max(flat[k],snow))-dt*runoff*(1.36-hold[k]))
     if(rested>.0001){
      // Move the same load downhill. Release packed fragments at the
      // outer silhouette instead of shrinking an overlay in place.
      const mobile=slip*clamp(1.14-hold[k]+.54*drop)
      const lateral=.155*mobile*clamp(slopeU[k]-.075*s.ay-.43*s.bank,-1,1)
      const along=.132*mobile*clamp(slopeX[k]+.083*s.ax+.33*s.grade,-1,1)
      const slide1=abs(lateral)*rested,slide2=abs(along)*rested
      flow[k]+=rested-slide1-slide2
      const v=k+Math.sign(lateral),w=k+NU*Math.sign(along)
      if(y[v]&&!glass[v])flow[v]+=slide1
      else if(!y[v]&&side>.67){
       tumble+=slide1
       if(tumble>.37){
        const radius=.012+.044*flakes()**1.8
        const out=Math.sign(b)
        pour.release(a,y[k]+rested,-b-out*.048,radius,.18*(flakes()-.5),.03+.41*flakes(),-out*(.36+flakes()*.68))
        tumble-=.37
       }
      }
      if(y[w]&&!glass[w])flow[w]+=slide2
     }
     const rim=mask[k]
     h=(rested+wave)*rim-.005-.033*heat*(1-hold[k])+.007*(grain-.4)
     h+=cowl*slab.pile*ease((.91-side)/.21)*(.78+.38*grain)
    }
    depth.array[k]=h
    if(h>.005){
     area++;peak=max(peak,h)
     if(a<-.58)front++
     if(a>.32&&a<1.12&&abs(u[j])<.61)roof++
     if(a>1.24)back++
    }
   }
  }
  flat.set(flow)
  for(const v of foot.values())depth.array[v]=-.016
  // Relax very steep little triangles at lamp and panel seams. Keep
  // the cut made by each wiper crisp and the layer anchored to glass.
  for(let pass=0;pass<2;pass++){
   const d=depth.array
   for(let k=NU;k<len-NU;k++)if(y[k]&&!glass[k]){
    const h=d[k]
    const mean=(d[k-1]+d[k+1]+d[k-NU]+d[k+NU])*.25
    flow[k]=h+.64*(mean-h)
   }
   for(let k=NU;k<len-NU;k++)if(y[k]&&!glass[k])d[k]=flow[k]
  }
  depth.needsUpdate=true;rearGlass()
 }
 function draw(inside,time,warm){
  panels.draw(inside,warm)
  uniform.cabin.value=Number(inside)
  shell.visible=warm||slab.active&&area>0
  pour.draw()
 }
 return {draw,tick,reset,rear,grain,contact:panels.coat.contact,
  get active(){return flanks.active||pour.active||panels.coat.active},
  read:()=>({front,back,area,roof,peak,side:flanks.read(),rear:rearPixels.reduce((a,x)=>a+(x>22),0)/rearPixels.length,
   cells:counts.cells,chunks:pour.read(),panels:panels.coat.read()})}
}
