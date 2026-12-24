import {Parts,wood,rock,snow,lit,iron,frost} from './props.js'
import {rng} from './pass.mjs'
import {building,windowGlass} from './lodge.js'
// Traditional two-storey alpine refuges. Sizes, eaves, shutters, dormer
// lighting and outbuildings vary, but all belong to the same small valley.
export function chalet(home,mat,lights,smoke,roofLights){
 const {x,y,z,angle,scale,type,d}=home,rand=rng(d*8791)
 const p=new Parts();p.origin(x,y,z,angle,scale)
 const box=p.box.bind(p),lodge=type===1,shed=type===2
 const a=lodge?6.3:shed?3.56:4.45,b=lodge?4.72:shed?2.9:3.6
 const wall=lodge?5.72:shed?3.36:5.15,slope=lodge?.502:shed?.635:.579
 const peak=wall+a*slope
 const dark=0x38252a,beam=0x56372e
 const cedar=[0x623b2a,0x704331,0x603728,0x663c2b,0x794831,0x512d25]
 const stain=rand()>.5?0x353635:0x63342b
 const timber=()=>cedar[(rand()*cedar.length)|0]
 const panes=[0xffaf5c,0xffda87,0xf29943,0xffbc67,0xffcf8d]
 const roof=0x38303a,chimney=0x83706b
 // Stone footings continue below the snow. Staggered log joints turn
 // the corners and continue behind the gable boards.
 box(0,-.46,0,2*a+.14,2.07,2*b+.14,0x746a68,rock)
 const skirt=shed?.41:2.55
 if(!shed)box(0,1.49,0,2*a,2.15,2*b,lodge?0xc1aba0:0xb1a797)
 box(0,(skirt+wall)*.5,0,2*a,wall-skirt,2*b,dark,wood)
 for(let i=0;i<Math.ceil((wall-skirt)/.219);i++){
  const h=skirt+.11+i*.219
  for(let t of [-1,1]){
   box(0,h,t*(b+.022),2*a+(i%2?.18:.37),.208,.108,timber(),wood)
   box(t*(a+.018),h,0,.1,.208,2*b+(i%2?.39:.18),timber(),wood)
  }
 }
 for(const t of [-1,1]){
  const front=b*t
  p.tri([-a,wall,front],[a,wall,front],[0,peak,front],dark,wood)
  for(let i=0;i<2*a/.22;i++){
   const m=-a+(i+.5)*.22,h=peak-Math.abs(m)*slope-wall
   if(h>.04)box(m,wall+h*.5,front+t*.035,.213,h,.095,timber(),wood)
  }
  box(0,wall,front+t*.132,2*a+.25,.175,.19,beam,wood)
  box(0,wall+(peak-wall)*.46,front+t*.135,.18,(peak-wall)*.95,.19,beam,wood)
  for(const j of [-1,1])box(a*j,wall*.5,front,.209,wall,.215,dark,wood)
 }
 // Two pitched roof halves with a thick, irregular blanket of snow,
 // overhanging the fascia. The ridge and the eaves have rounded lips.
 const edge=a+.95,depth=b+(shed?.76:1.18),theta=Math.atan(slope)
 for(const t of [-1,1]){
  const ht=peak-edge*slope
  box(edge*.5*t,(ht+peak)*.5,0,edge/Math.cos(theta)+.08,.257,2*depth,roof,wood,-theta*t)
  for(const s of [-1,1]){
   box(edge*.5*t,(ht+peak)*.5-.11,s*(depth-.014),edge/Math.cos(theta)+.14,.247,.12,beam,wood,-theta*t)
   box(edge*.5*t,(ht+peak)*.5-.265,s*(depth-.027),edge/Math.cos(theta)+.09,.055,.085,dark,wood,-theta*t)
  }
  for(let j=-3;j<=3;j++){
   const u=edge*.5+j*edge*.135
   box(t*u,peak-u*slope-.205,0,.174,.155,depth*2+.13,beam,wood,-theta*t)
  }
  box(edge*t,ht-.092,0,.14,.274,depth*2+.15,beam,wood)
  let last
  const m=Math.ceil(depth*2/.56)
  for(let k=-1;k<=m+1;k++){
   const dz=k<0?-depth-.128:k>m?depth+.128:depth*(k*2/m-1)
   const rim=k<0||k>m
   const row=[]
   for(const u of [-.05,.17,edge*.37,edge*.67,edge-.19,edge+.043,edge+.17,edge+.225]){
    const extra=u>edge+.19?-.321:u>edge+.08?-.152:u>edge?-.041:0
    row.push([t*u,peak-Math.max(.06,u)*slope+.51+extra-.225*rim+.079*rand()+.085*Math.sin(2.27*dz+t),dz])
   }
   row.push([t*(edge+.04),ht+.04,dz])
   if(last)for(let j=1;j<row.length;j++)p.quad(last[j-1],last[j],row[j],row[j-1],frost,snow)
   if(rim)for(let j=1;j<row.length-1;j++){
    const old=row[j-1],cur=row[j]
    p.quad(old,cur,[cur[0],peak-Math.abs(cur[0])*slope+.035,dz*.994],[old[0],peak-Math.abs(old[0])*slope+.035,dz*.994],0xbacbe0,snow)
   }
   last=row
  }
  // Occasional icicles catch the last light at the drip line.
  for(let j=0;j<22;j++){
   const f=rand()>.5?1:-1,ax=edge*(.23+.76*rand()),ay=peak-ax*slope-.18
   p.tri([t*ax-.024,ay,f*depth],[t*ax+.024,ay,f*depth],[t*ax,ay-.09-rand()*.30,f*depth],0x9fafce,snow)
  }
 }
 const local=(t)=>{p.origin(x,y,z,angle+t*Math.PI/2,scale)}
 function windowPane(u,v,f,w,h,on,shutters){
  const g=on?panes[Math.floor(rand()*panes.length)]:0x344456
  box(u,v,f+.087,w+.21,h+.21,.18,0x31262b,wood)
  windowGlass(p,u,v,f+.205,w,h,g,on)
  box(u,v,f+.226,.047,h,.054,beam,wood)
  box(u,v+.063,f+.216,w,.042,.051,beam,wood)
  for(let t of [-1,1]){
   box(u+t*(w*.5+.032),v,f+.185,.059,h+.164,.145,beam,wood)
   if(shutters){
    box(u+t*(w*.77+.105),v,f+.128,w*.425,h+.125,.11,stain,wood)
    for(let j=-4;j<=4;j++){
     box(u+t*(w*.77+.105),v+j*h*.097,f+.187,w*.379,.082,.026,stain,wood,0,-.31)
    }
    for(let j of [-1,1])box(u+t*(w*.77+.105),v+j*h*.325,f+.202,w*.434,.058,.046,dark,wood)
   }
  }
  box(u,v-h*.5-.10,f+.198,w+.29,.11,.29,beam,wood)
  box(u,v-h*.5-.021,f+.249,w+.27,.066,.222,frost,snow)
  if(on)lights.push([...p.point(u,v,f+.232),scale*(w+1.76),.14])
 }
 for(let face=0;face<4;face++){
  local(face)
  const main=face%2===0,f=main?b:a
  if(shed){
   if(main)windowPane(0,2.06,f,1.07,.74,false,false)
   else{
    box(0,1.32,f+.08,2.62,2.78,.166,beam,wood)
    box(0,1.32,f+.17,.078,2.78,.13,dark,wood)
    for(let i of [-1,1])box(i*.652,1.36,f+.203,2.65,.131,.093,dark,wood,i*.99)
   }
   continue
  }
  const spacing=main?lodge?3.85:2.62:2.01
  for(let i of [-1,1]){
   windowPane(i*spacing,1.47,f,1.05,1.15,rand()>.23,true)
   windowPane(i*spacing,3.86,f,1.054,1.23,face===0||rand()>.29,true)
  }
  if(main){
   windowPane(0,3.747,f,1.04,1.67,rand()>.22,false)
   windowPane(.02,wall+.762,f+.106,.77,.845,rand()>.25,false)
   box(0,1.24,f+.15,1.27,2.44,.25,dark,wood)
   box(0,1.18,f+.296,1.045,2.26,.095,beam,wood)
   windowGlass(p,0,1.65,f+.384,.718,.723,0xffb96a,true)
   box(0,1.65,f+.4,.052,.765,.04,beam,wood)
   box(.422,1.12,f+.378,.072,.158,.11,0xb6864c)
   for(let j=0;j<3;j++){
    box(0,.174-.126*j,f+.576+j*.27,2.33,.132,.65,0x90888a,rock)
    box(0,.261-.126*j,f+.595+j*.27,2.35,.049,.61,frost,snow)
   }
   // Balcony with separate joists, newels, balusters and snow rail.
   const w=a-.33
   box(0,2.696,f+.583,w*2+.22,.232,1.29,beam,wood)
   box(0,2.817,f+.875,w*2+.24,.073,.85,frost,snow)
   for(let i=-3;i<=3;i++){
    const u=i*w/3
    box(u,2.536,f+.697,.182,.158,1.428,dark,wood)
    box(u,2.22,f+.524,.14,.135,1.175,beam,wood,0,-.61)
    box(u,3.173,f+1.178,.137,1.052,.157,dark,wood)
   }
   const count=Math.ceil(w*2/.193)
   for(let j=1;j<count;j++){
    const u=w*(2*j/count-1)
    box(u,3.168,f+1.167,.136,.77,.081,timber(),wood)
    box(u,3.273,f+1.18,.166,.17,.085,beam,wood)
   }
   box(0,3.59,f+1.19,w*2+.31,.13,.211,beam,wood)
   box(0,3.686,f+1.19,w*2+.35,.092,.235,frost,snow)
   for(let j of [-1,1]){
    box(w*j,3.59,f+.67,.175,.123,1.135,beam,wood)
    box(w*j,3.695,f+.67,.191,.094,1.13,frost,snow)
    box(j*1.122,2.029,f+.408,.203,.30,.237,0xffca72,lit)
    box(j*1.122,2.211,f+.407,.283,.117,.286,iron)
    box(j*1.122,1.866,f+.407,.245,.054,.259,iron)
    for(const sx of [-1,1])box(j*1.122+sx*.098,2.02,f+.533,.021,.31,.018,iron)
    lights.push([...p.point(j*1.122,2.03,f+.544),3.8*scale,.61])
   }
  }
 }
 local(0)
 const decorated=roofLights(home,p,edge,depth,peak,slope,a,b)
 if(!shed){
  const sx=a*(rand()<.5?-.43:.47),sz=-b*.42
  box(sx,peak-.114,sz,.722,2.16,.797,chimney,rock)
  box(sx,peak+.994,sz,.901,.18,.926,iron)
  p.post(sx,peak+1.02,sz,.496,.22,iron,0,10)
  p.post(sx,peak+1.51,sz,.15,.387,iron,0,10,.109)
  smoke.push([...p.point(sx,peak+1.69,sz),d])
 }
 return building(p,mat,home,decorated)
}
