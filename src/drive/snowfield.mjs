// Deformable blanket in road coordinates. Each row is shared by the
// simulation, the chase camera and any meshes meeting at that station.
// Rows wrap around the whole pass, so a breach survives a complete lap.
import {N,spacing,length,sample,ease,wrap,lerp,rng} from './pass.mjs'
import {exposure,ploughed} from './ledges.mjs'
import {clamp} from './physics.mjs'
const {floor,round,abs,min,max,sin,cos}=Math
export const ceiling=2.65
export const rows=N*2,ds=spacing/2,stepH=.30,half=32,cols=2*half+1,extent=half*stepH
export const row=i=>(i+rows)%rows
const original=new Float32Array(rows*cols)
export const height=new Float32Array(rows*cols),dirtyRows=new Set()
const changed=new Set()
// A previously compressed cell has a lower ceiling. A small part of
// the cut goes to the shoulder as a ridge, then settles under gravity.
const drift=new Float32Array(rows*cols)
const settling=new Map()
let total=0,banked=0
// Periodic bands of different wavelength. Use a smoothed random signal
// so the two sides never repeat together or jump at the starting line.
function wind(random,metres){
 const n=round(length/metres),data=Float32Array.from({length:n},()=>random()*2-1)
 return i=>{
  const t=i*n/rows,k=floor(t)
  return lerp(data[k],data[(k+1)%n],ease(t-k))
 }
}
function blanket(){
 const random=rng(70371)
 for(const side of [-1,1]){
  // Asymmetric, overlapping deposits of windblown snow.
  function pile(d,h,a,b,lift,skew){
   const lo=Math.ceil((d-a)/ds),hi=floor((d+a)/ds)
   for(let i=lo;i<=hi;i++){
    const t=(i*ds-d)/a,centre=h+skew*t
    const off=row(i)*cols+half
    const first=max(1,Math.ceil((centre-b)/stepH)),last=min(half,floor((centre+b)/stepH))
    for(let j=first;j<=last;j++){
     const u=(j*stepH-centre)/b,q=1-t*t-u*u
     if(q<=0)continue
     const k=off+j*side
     const top=lift*q*q*(1+.24*t-.16*u)
     original[k]=max(original[k],top)+min(original[k],top)*.31
    }
   }
  }
  // Separate deposits carried over the outside of the alpine meadows.
  for(let d=random()*9;d<length;d+=4+random()*10)
   pile(d,4.85+random()*3.8,3+random()*9,2.2+random()*2.9,.074+random()*.386,random()*3-1.5)
  for(let d=34+random()*7;d<length-18;){
   const a=2.6+random()*5.4,b=1.17+random()*1.49,h=sample(d).width+.78+random()*1.54
   const lift=.18+random()**.8*.78
   pile(d,h,a,b,lift,random()*1.42-.71)
   const tail=1+floor(random()*4)
   for(let j=0;j<tail;j++){
    const t=random()*2-1
    pile(d+t*a*1.16,h-.86+1.53*random(),1.4+random()*3.36,.82+random()*1.38,lift*(.15+.53*random()),random()-.5)
   }
   d+=a*.85+2.1+random()*6.65
  }
  const start=side>0?[
   [-10,3.91,5.6,2.6,.56,.51],[-.9,3.67,4.67,2.06,.76,.6],[1.4,2.73,2.85,1.31,.34,-.22],
   [8.6,3.42,4.92,2.17,.89,-.39],[11.36,3.02,3.3,1.7,.43,.41],[19.87,4.38,6.5,2.58,.63,.88],[27.5,3.4,4.1,1.63,.44,-.6]
  ]:[
   [-9.77,3.14,6.72,1.82,.82,-.48],[-1.6,3.3,3.6,1.85,.47,-.39],[3.33,3.66,4.29,2.34,.67,-.61],
   [6.47,2.75,3.37,1.61,.39,.54],[14.25,3.49,5.4,2.48,.97,-.4],[17.73,3.66,2.8,1.8,.62,.34],[25.66,3.71,6.7,2.61,.65,.63]
  ]
  for(const p of start)pile(...p)
  // Broad, wind-packed overhangs recur in sheltered pockets. The
  // first one sits a few metres up the right shoulder, within reach
  // from rest. Its opposite is a lower, less cohesive bank.
  const storm=rng(80202+side*1274)
  for(let d=66+storm()*25;d<length-48;d+=43+storm()*87){
   if(exposure(d,side)>.28)continue
   const depth=1.14+.99*storm(),l=4+storm()*9,b=1.84+storm()*1.03
   const centre=sample(d).width+1.43+storm()*.83
   pile(d,centre,l,b,depth,storm()-.5)
   pile(d+.54*l,centre+.41,l*.83,b*1.13,depth*.57,-.55)
  }
  if(side>0){
   pile(9.72,3.98,6.98,2.68,1.95,.24)
   pile(13.42,4.49,5.46,2.31,1.36,.55)
   pile(29.55,4.12,5.76,2.39,1.83,-.35)
  }else{
   pile(15.2,4.34,5.7,2.56,1.21,.42)
   pile(36.14,4.34,7.72,2.67,2.14,.28)
  }
  const big=wind(random,9.8),cross=wind(random,3.75),fine=wind(random,1.23),gust=wind(random,.84)
  // Long pushes of the plough leave tapered heaps, then the blade
  // catches again. The lip, shoulder and load use unrelated lengths.
  const rake=rng(93612+side*31415)
  const bend=wind(rake,14.6),lip=wind(rake,2.8),scoop=wind(rake,5.1)
  const lumps=wind(rake,1.32),load=wind(rake,21.7),scraps=wind(rake,.72)
  const chips=new Float32Array(rows*13)
  for(let d=-.9;d<length-1;d+=.54+rake()*2.21){
   const size=.46+rake()*1.08,peak=.05+.22*rake(),offset=1.2+rake()*5.8
   for(let t=Math.ceil((d-size)/ds);t*ds<d+size;t++){
    const q=(t*ds-d)/size
    for(let j=0;j<13;j++){
     const x=(j-offset-q*.91)/2.43,k=row(t)*13+j
     chips[k]=max(chips[k],peak*max(0,1-q*q-x*x)**1.5)
    }
   }
  }
  const r={}
  for(let i=0;i<rows;i++){
   sample(i*ds,r)
   const a=big(i),b=cross(i),c=fine(i),g=gust(i)
   const open=exposure(i*ds,side),loose=1-ploughed(i*ds,side)
   const limit=r.width+.17*a+.23*b+.093*c
   const curl=lip(i),ragged=lumps(i),flank=bend(i),rough=scraps(i)
   const toe=max(1.35,r.width-.124+flank*.21+curl*.139+.092*rough)
   const slope=1.01+.29*b+.22*flank+.106*ragged
   const top=toe+slope
   const tail=1.73+.46*curl+.4*flank+.27*a
   const pileHeight=clamp(.518+.168*load(i)+.167*scoop(i)+.125*ragged+.062*rough,.18,.93)
   for(let j=1;j<=half;j++){
    const h=j*stepH,k=i*cols+half+side*j
    const rise=ease((h-limit+.32)/1.34)
    if(!rise&&h<toe){original[k]=0;continue}
    const ripple=sin(h*3.16+3.41*b+2.5*c)
    const flakes=(random()-.5)*.023
    const swell=.072+.041*a+.03*b+.018*c+.013*ripple+.02*g+flakes
    const deep=ease((h-4.48)/4.8)*(.29+.12*a-.046*b)
    const snow=rise*max(0,swell+deep+original[k]*(1+.08*c+.048*g+.065*ripple+flakes*2.1))
    const shoulder=h<top?ease((h-toe)/slope):ease(1-(h-top)/tail)
    const t=round((h-toe)/stepH)
    const clod=t>=0&&t<13?chips[i*13+t]*ease((h-toe)/.41):0
    const shove=shoulder*(pileHeight+.063*ripple+.041*c+flakes*4.87)+clod
    const volume=max(snow,shove)+.44*min(snow,shove)
    const lip=1.25+.98*(1-Math.exp(-Math.max(0,volume-1.25)*1.26))
    // Let the drop and its stone posts show over the wind-scoured lip.
    original[k]=min(volume,lip)*(1-open*(.85+.054*flank))*loose
   }
  }
 }
 height.set(original)
}
blanket()
// The flank of a channel is often diagonal to the survey. Join the
// nearer pair of heights there to avoid a saw-tooth across the face.
// k and l are the lower column in two consecutive (wrapping) rows.
export function diagonal(k,l){
 return max(pressed(k),pressed(k+1),pressed(l),pressed(l+1))>.045&&
  abs(height[k]-height[l+1])+.018<abs(height[k+1]-height[l])
}
export function heightAt(d,h){
 const i=wrap(d)/ds,j=clamp(h/stepH+half,0,cols-1)
 const r=floor(i),c=min(cols-2,floor(j)),v=i-r,u=j-c
 const k=(r%rows)*cols+c,l=((r+1)%rows)*cols+c
 // Same diagonal as the rendered strip.
 if(diagonal(k,l))return u>v?height[k]*(1-u)+height[k+1]*(u-v)+height[l+1]*v:
  height[k]*(1-v)+height[l]*(v-u)+height[l+1]*u
 return u+v<1?height[k]*(1-u-v)+height[k+1]*u+height[l]*v:
  height[l+1]*(u+v-1)+height[k+1]*(1-v)+height[l]*(1-u)
}
export function pressed(k){return original[k]-height[k]}
export function snowInfo(){return {volume:total,rows:changed.size,banked,settling:settling.size}}
export function restoreSnow(){
 for(const i of changed){
  drift.fill(0,i*cols,(i+1)*cols)
  height.set(original.subarray(i*cols,(i+1)*cols),i*cols)
  dirtyRows.add(i)
 }
 total=banked=0;changed.clear();settling.clear()
}
const station={}
// A fraction of the ploughed volume piles up outside each flank.
// Put it on the SAME grid as the untouched snow. It may later be cut
// again, and it survives backing up, changing camera or restarting.
function deposit(t,j,amount){
 if(abs(j)>half-1||abs(j)<5)return
 const i=row(t),k=i*cols+half+j
 // Never pour material back into a wheel track or over the mesh edge.
 if(height[k]<original[k]*.85||ploughed(i*ds,Math.sign(j))===1)return
 const lift=min(ceiling-height[k],.41-drift[k],amount)
 if(lift<.00001)return
 height[k]+=lift;drift[k]+=lift
 banked+=lift*stepH*ds
 settling.set(k,(settling.get(k)||0)+lift*.39);changed.add(i);dirtyRows.add(i)
}
function berm(r,x,f,c,b,amount){
 const side=x<0?-1:1
 const across=side*(2.04+.09*sin(r.d*4.62+side))
 const along=clamp(f,-1.58,1.58)
 const h=r.h+across*c+along*b
 const d=(r.d+(along*c-across*b)/max(.74,1-h*r.k))/ds
 const j=h/stepH,j0=floor(j),i0=floor(d)
 const w=j-j0,v=d-i0
 // A tent on either side of the snow plough, with a soft lower skirt.
 for(let i=0;i<2;i++){
  const a=amount*(i?v:1-v)
  deposit(i+i0,j0-1,.16*(1-w)*a)
  deposit(i+i0,j0,(.68-.52*w)*a)
  deposit(i+i0,j0+1,(.16+.52*w)*a)
  deposit(i+i0,j0+2,.16*w*a)
 }
}
export function settle(dt){
 if(!settling.size)return
 // Newly moved snow loses air. Fade the loose part exponentially over
 // a fraction of a second and leave the compacted ridge in place.
 const decay=-Math.expm1(-6.1*dt)
 for(const [k,v] of settling){
  if(v<.00041||height[k]<=original[k]){settling.delete(k);continue}
  const loss=min(height[k]-original[k],v*decay)
  settling.set(k,v-loss)
  height[k]-=loss;drift[k]-=loss
  dirtyRows.add(floor(k/cols))
 }
}
export function busy(){return settling.size>0}
// A rounded bumper loads the outer crust gradually before its face
// sweeps the snow aside. Moment integrals describe where and how high
// the cut took place, independent of FPS, steering or direction.
export function press(s,contact){
 const r=s.road,a=s.yaw-r.yaw,c0=cos(a),b0=sin(a),ca=abs(c0),sa=abs(b0)
 s.frontCut=s.cutHigh=s.cutSide=s.cutPeak=s.cutEnergy=0
 const reach=1.11*ca+2.36*sa+1.3
 if(abs(r.h)+reach<r.width-.68||!s.speed)return 0
 const centre=round(r.d/ds),span=Math.ceil((1.11*sa+2.36*ca+1.3)/(ds*.82))
 const low=max(-half,Math.ceil((r.h-reach)/stepH)),high=min(half,floor((r.h+reach)/stepH))
 const cx=cos(s.yaw),sn=sin(s.yaw)
 let volume=0,x=0,y=0,z=0,front=0,depth=0,bias=0,energy=0,peak=0
 let left=0,right=0,leftF=0,rightF=0
 for(let t=centre-span;t<=centre+span;t++){
  const i=row(t),base=i*cols+half
  const p=sample(i*ds,station)
  const dx=p.x-s.x,dz=p.z-s.z
  const lateral=dx*cx+dz*sn,forward=dx*sn-dz*cx
  const c=cx*p.cs+sn*p.sn,b=sn*p.cs-cx*p.sn
  // A tyre can cross a triangle without crossing any of its three
  // corners. Include the projected support of the diagonal when
  // packing a wheel track, especially during an oblique entry.
  const spanU=max(abs(stepH*c),abs(ds*b),abs(stepH*c+ds*b))
  const tyreEdge=.98+.79*spanU
  let touched=false
  for(let j=low;j<=high;j++){
   const k=base+j,prev=height[k]
   if(!prev)continue
   const h=j*stepH,u=lateral+c*h,v=forward+b*h
   const side=abs(u)-1.06,end=abs(v)-2.31
   const border=max(side,end,(side+end+.285)*.71)
   if(border>=1.29)continue
   const top=original[k]+drift[k]
   const soft=.57+.32*ease(top*.9)+.37*ease((top-.72)/1.1)
   if(border>=soft)continue
   const arc=abs(abs(v+.0845)-1.36)
   const tread=arc<.89?ease((.89-arc)/.38)*ease((tyreEdge+.12-abs(u))/.18):0
   const shaved=Math.fround(top*ease(border/soft)*(1-tread))
   if(shaved>=prev)continue
   height[k]=shaved
   const cut=prev-shaved,amount=cut*ds*stepH*(1-h*p.k)
   // Tell the panel model which part of the car actually met the bank.
   // A second pass through a channel can only throw the remaining snow.
   if(contact&&prev>.066)contact(u,v,prev,amount)
   volume+=amount
   x+=(p.x+h*p.cs)*amount;z+=(p.z+h*p.sn)*amount
   y+=(p.y+h*p.bank+(prev+shaved)*.5)*amount
   touched=true
   // Only material actually pushed in front can overtop the bonnet.
   const face=ease((v-1.16)/1.08)*(1-.79*ease((abs(u)-.86)/.66))
   const mass=amount*face
   front+=mass;depth+=top*mass;bias+=u*mass
   energy+=mass*ease((top-.65)/1.14)
   if(face>.3)peak=max(top,peak)
   if(u<0){left+=cut;leftF+=v*cut}
   else {right+=cut;rightF+=v*cut}
  }
  if(touched){dirtyRows.add(i);changed.add(i)}
 }
 if(volume){
  s.scatterX=x/volume;s.scatterY=y/volume;s.scatterZ=z/volume
  s.frontCut=front;s.cutPeak=peak;s.cutEnergy=energy
  if(front>0){s.cutHigh=depth/front;s.cutSide=bias/front}
  total+=volume
  if(left)berm(r,-1,leftF/left,c0,b0,left*.074)
  if(right)berm(r,1,rightF/right,c0,b0,right*.074)
 }
 return volume
}
