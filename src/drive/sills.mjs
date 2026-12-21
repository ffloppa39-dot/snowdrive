// Unroll the two bumpers and both flanks onto one closed strip. u is
// rightwards, v forwards. Zero is the middle of the front bumper.
import {clamp} from './physics.mjs'
import {rng,ease} from './pass.mjs'
const {min,max,floor,abs,sin,cos}=Math
export const columns=152,levels=28,rise=.04
export function perimeter(u,v){
 const a=abs(u),r=max(a/.98,abs(v)/2.32,1e-5)
 const along=v/r
 const d=along>2.31999?a/r:along< -2.31999?6.60-a/r:3.30-along
 return (u<0?13.2-d:d)/13.2
}
export function sillLoad(){
 const N=columns*levels,r=rng(2011),cell=13.2/columns
 const hit=new Float32Array(columns),moment=new Float32Array(columns)
 const load=new Float32Array(N),water=new Float32Array(N),stick=new Float32Array(N)
 const spray=new Float32Array(columns),cloud=new Float32Array(columns)
 const bytes=new Uint8Array(2*N)
 for(let i=0;i<columns;i++)for(let j=0;j<levels;j++){
  const d=i/columns*2*Math.PI
  // Coherent deposits on the lower lip and behind the wheels.
  const patch=sin(12*d+sin(6*d)*3+j*.39)*cos(17*d-.24*j)
  stick[j*columns+i]=clamp(.522+.229*patch+.129*cos(j*.64+32*d)+.304*(r()-.5))
 }
 let pending=false,active=false,revision=0
 function contact(u,v,top,amount){
  if(!amount||top<=.066)return
  const x=columns*perimeter(u,v)-.5,start=floor(x)
  // Deposit a narrow fan, not a vertical stripe from a single cell.
  const lift=min(1.33,top),m=amount*ease((top-.066)/.28)/cell
  for(let b=-4;b<=5;b++){
   const k=(start+b+columns)%columns,f=(start+b-x)/5
   const w=m*.1875*(1-f*f)**2
   hit[k]+=w;moment[k]+=lift*w
  }
  pending=true
 }
 function tick(s,dt){
  if(!pending&&!active)return
  const wind=clamp(abs(s.speed)/32),reverse=clamp(-s.speed/4)
  const shake=clamp((abs(s.ay)+abs(s.ax)*.45)/13)
  const throwUp=clamp(abs(s.speed)/10)
  // A bow wave splits at the wheel arches. Back-trace along each flank
  // so material from one wing takes time to reach the door and sill.
  const travel=clamp(s.speed*.91,-15,15)*dt/cell,decay=Math.exp(-1.09*dt)
  let alive=false
  for(let i=0;i<columns;i++){
   const struck=hit[i]>1.e-7
   const height=struck?moment[i]/hit[i]:0
   const incoming=min(.86,hit[i]*(.99+.56*throwUp))
   const d=(min(i,columns-1-i)+.5)*cell
   const src=i+(i<columns/2?-travel:travel),a=floor(src),f=src-a
   const mist=((spray[a]||0)*(1-f)+(spray[a+1]||0)*f)*decay
   const cast=clamp(hit[i]/(dt*4.1))*ease((height-.10)/.76)*ease(throwUp*2.84)
   cloud[i]=d<.24||d>6.36?0:max(mist,cast)
   const splash=cloud[i]*ease((d-.68)/1.31)*ease((5.98-d)/.72)
   if(cloud[i]>.006)alive=true
   // Deposit the crust only up to the struck height, with a few
   // splashes beyond the impact line. Traverse upwards for gravity.
   for(let j=0,k=i;j<levels;j++,k+=columns){
    let h=load[k],w=water[k]
    const y=(j+.5)*rise,grip=stick[k]
    if(struck){
     const reach=height*(.91+.24*throwUp)+.53*(grip-.41)+.16
     const span=ease((reach-y)/.37)
     const dose=span*incoming*(.36+grip)*(1-.67*ease((y-.42)/.63))
     h+=dose*max(0,1.28-h)
    }
    if(splash>.001){
     const catchment=ease((.89+.61*(grip-.5)-y)/.54)
     const patch=ease((grip-.26)/.62)
     h+=dt*splash*catchment*(.41+2.76*patch)*max(0,1.07-h)
    }
    if(h>0){
     w=max(w,.86*ease(h*3))
     const loose=1.09-grip
     h=max(0,h-dt*(.069+.119*loose+.11*wind+.126*reverse+.075*shake))
     const run=h*min(.79,dt*loose*(.53+1.9*reverse+2.1*wind+.69*shake))
     if(j)load[k-columns]=min(1.32,load[k-columns]+run)
     h-=run
    }
    w=max(0,w-dt*(.19+.135*wind))
    load[k]=h;water[k]=w
    if(h>0||w>0)alive=true
   }
   hit[i]=moment[i]=0
  }
  spray.set(cloud)
  active=alive;pending=false;revision++
 }
 function pixels(){
  for(let i=0;i<N;i++){
   bytes[2*i]=min(255,Math.round(load[i]*222))
   bytes[2*i+1]=Math.round(water[i]*255)
  }
  return bytes
 }
 function reset(){
  for(const a of [hit,moment,load,water,bytes,spray,cloud])a.fill(0)
  pending=active=false;revision++
 }
 function read(){
  let left=0,right=0,nose=0,tail=0,wet=0
  for(let k=0;k<N;k++){
   const d=(k%columns+.5)/columns,h=load[k]
   if(d<.076||d>.924)nose+=h
   else if(d<.424)right+=h
   else if(d<.576)tail+=h
   else left+=h
   wet+=water[k]
  }
  return {active,left,right,nose,tail,wet:wet/N}
 }
 return {contact,tick,reset,read,pixels,get active(){return active},get revision(){return revision}}
}
