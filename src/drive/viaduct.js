// The railway, including masonry, arches, overhead line and a red
// electric multiple unit, uses only locally generated geometry.
import {crossing as b} from './railway.mjs'
import {delta} from './pass.mjs'
import {Parts,lit,masonry,iron,frost,snow,propMaterial} from './props.js'
const {cos,sin,PI,max,min,abs}=Math
const block=0x9e8f85,stone=0xc8b8a5,soot=0x645b58
function arches(p){
 const step=27,r=11.64,R=r+1.05,base=-13.78,edge=-1.08
 for(let n=-4;n<=1;n++){
  const o=n*step
  for(let i=0;i<39;i++){
   const a=i*PI/39,c=(i+1)*PI/39
   const x=o+r*cos(a),y=base+r*sin(a),u=o+r*cos(c),v=base+r*sin(c)
   // Barrel vault. The outer band is made of individual wedge-shaped
   // stones with a deeper central keystone.
   p.quad([x,y,-2.36],[u,v,-2.36],[u,v,2.36],[x,y,2.36],0x6c6360,masonry)
   for(let side of [-1,1]){
    const z=side*2.36,e=z+side*.043,H=i===19?R+.195:R
    p.quad([x,y,z],[u,v,z],[u,edge,z],[x,edge,z],block,masonry)
    const col=i===19?0xe7d9c8:i%4===1?0xc3b7a7:i%3===2?0xb6ac9c:stone
    p.quad([x,y,e],[u,v,e],[o+H*cos(c),base+H*sin(c),e],[o+H*cos(a),base+H*sin(a),e],col)
   }
  }
 }
 for(let i=-5;i<=1;i++){
  const x=(i+.5)*step
  let width=3.72
  const depth=[14,26,80,119,118,93,26][i+5]
  p.box(x,(edge+base)*.5,0,width,edge-base,4.72,block,masonry)
  p.box(x,base-.186,0,4.36,.88,5.11,stone,masonry)
  p.box(x,base+.225,0,4.52,.18,5.31,0x978a83)
  const bottom=width+.030*depth
  for(let s of [-1,1]){
   const a=base-.61,c=a-depth
   p.quad([x-width/2,a,2.36*s],[x+width/2,a,2.36*s],[x+bottom/2,c,3.27*s],[x-bottom/2,c,3.27*s],block,masonry)
   p.quad([x+s*width/2,a,2.36],[x+s*width/2,a,-2.36],[x+s*bottom/2,c,-3.27],[x+s*bottom/2,c,3.27],soot,masonry)
   p.box(x,-2.92,s*2.49,1.404,3.93,.39,0x958575,masonry)
   p.box(x,-4.91,s*2.49,1.73,.27,.55,stone,masonry)
  }
 }
 p.box(-128,-7.49,0,13.7,13,4.72,block,masonry)
 p.box(-47.25,-.705,0,175.5,.78,5.24,0x998b7e,masonry)
 p.box(-47.25,-1.127,0,175.5,.27,5,soot)
 p.box(-47.25,-.234,0,175.5,.24,5.32,frost,snow)
 p.box(-47.25,-.125,0,175.5,.082,2.57,0x635855)
 for(let j=-133;j<37;j+=.69)p.box(j,-.08,0,.172,.09,1.91,0x514340)
 for(let s of [-1,1]){
  p.box(-47.25,0,s*.5,175.5,.12,.087,iron)
  for(let j=-134;j<37;j+=2.3)p.box(j,.396,2.49*s,.072,1.04,.061,iron)
  for(let h of [.25,.59,.887])p.box(-47.25,h,2.49*s,175.5,.056,.053,iron)
  p.box(-47.25,.946,2.49*s,175.5,.053,.091,frost,snow)
 }
 for(let [end,s] of [[b.left,-1],[b.right,1]]){
  p.box(end+s*2.39,3.11,0,4,8.59,12.5,block,masonry)
  p.box(end+s*.122,2.695,0,.61,6.69,5.6,0x101628)
  for(let sign of [-1,1]){
   p.box(end,2.45,sign*3.82,1.63,8.91,2,stone,masonry)
   p.box(end-.89*s,1.91,sign*2.921,.68,5.1,.54,stone)
  }
  p.box(end,6.79,0,1.75,1.66,8.98,stone,masonry)
  p.box(end,7.71,0,2.12,.34,9.93,frost,snow)
  for(let j=0;j<20;j++){
   const a=PI*j/20,c=PI*(j+1)/20
   const at=(t,r)=>[end-1.31*s,3.1+r*sin(t),r*cos(t)]
   p.quad(at(a,2.67),at(c,2.67),at(c,3.18),at(a,3.18),j%2?stone:0xaea39a)
  }
 }
 for(let i=-5;i<=0;i++){
  const a=(i+.5)*step
  p.box(a,3.01,-2.03,.15,6.3,.15,iron)
  p.box(a,5.53,-.697,.097,.084,2.71,iron)
  p.box(a,5.069,-1.26,.071,.079,1.89,iron,0,-.503)
  p.box(a,5.243,0,.1,.54,.12,iron)
 }
 for(let h of [4.99,5.86])p.box(-50,h,0,170,.027,.032,0x2b3241)
}
// The two driving ends have a sloping cab, marker lights and a
// pantograph. The intervening coaches have staggered lit compartments.
function train(mat){
 const p=new Parts(),red=0xfa2117,white=0xfbf8e9,black=0x1a2331
 for(let i=0;i<4;i++){
  const x=(i-1.5)*15.83,cab=i===3?1:i===0?-1:0
  p.origin(x,0,0)
  p.box(0,.626,0,15.63,.65,2.12,black)
  p.box(0,1.327,0,15.35,1.09,2.61,red)
  p.box(0,2.447,0,15.28,1.19,2.555,0x242c38)
  p.box(0,3.24,0,15.25,.46,2.604,red)
  p.box(0,3.545,0,15.2,.193,2.539,0x84848a)
  p.box(0,3.657,0,15.13,.104,2.52,frost,snow)
  p.box(0,3.806,0,4.09,.26,1.76,0x454d58)
  if(i!==3)p.box(7.89,1.99,0,.57,2.97,2.19,black)
  for(let s of [-1,1]){
   p.box(0,.878,s*1.31,15.33,.138,.026,white)
   p.box(0,1.866,s*1.28,15.33,.155,.067,white)
   p.box(0,3.026,s*1.27,15.28,.062,.061,white)
   for(let j=-3;j<=3;j++){
    p.box(j*1.537,2.48,s*1.29,1.36,.938,.049,0x121e2a)
    p.box(j*1.537,2.48,s*1.321,1.269,.831,.02,(i+j+6)%4?0xffc877:0xe59d52,lit)
    p.box(j*1.537,2.52,s*1.34,.076,.88,.032,0x463c39)
    p.box(j*1.537,2.76,s*1.332,1.279,.035,.052,0x4c4240)
   }
   for(let end of [-1,1]){
    let h=end*6.29
    p.box(h,.42,.97*s,2.06,.74,.316,black)
    p.box(h,1.99,1.301*s,1.51,2.33,.069,red)
    p.box(h,2.42,1.351*s,1.14,.998,.07,black)
    p.box(h,2.42,1.399*s,.973,.85,.023,cab===end?0x475268:0xfbbc5d,cab===end?0:lit)
    if(cab===end){
     p.box(7.657*end,1.33,s*.873,.072,.328,.355,end===1?0xffeed4:0xff3e19,lit)
     p.box(7.427*end,2.387,.585*s,.19,1.046,1.14,0x26374d,0,-.237*end)
     p.box(7.675*end,1.778,0,.036,.123,2.56,white)
    }
   }
  }
  if(cab){
   p.box(-cab*3.6,4.04,0,2,.081,.083,iron,0,cab*.372)
   p.box(-cab*3.55,4.677,0,1.94,.09,.086,iron,0,-cab*.33)
   p.box(-cab*2.62,4.96,0,.23,.069,1.75,iron)
  }
 }
 const mesh=p.mesh(mat)
 mesh.matrixAutoUpdate=true
 return mesh
}
export function viaduct(mat,uniforms,add){
 const p=new Parts()
 p.origin(b.x,b.y,b.z,-b.yaw)
 arches(p)
 add(p.mesh(mat),b,330,370)
 const shader=propMaterial(uniforms)
 shader.fragmentShader=shader.fragmentShader.replace('float dist=length(cameraPosition-w);',
  'float dist=length(cameraPosition-w);float chain=dot(w.xz-vec2('+b.x+','+b.z+'),vec2('+b.dx+','+b.dz+'));if(chain< -135.0||chain>35.0)discard;')
 const t=train(shader)
 t.rotation.y=-b.yaw
 add(t,b,313,346)
 let epoch=null,previous=0
 return s=>{
  const range=abs(delta(s.road.d,b.station))
  if(s.clock<previous||range>340)epoch=null
  previous=s.clock
  if(range>263&&epoch==null){t.position.y=-2000;return}
  // Release a scheduled train from the tunnel on approach. Once
  // visible its speed is constant, even when the driver stops or backs up.
  if(epoch==null)epoch=s.clock-min(12.8,max(0,12.51-max(0,range-64)/max(20,abs(s.speed))))
  const travel=(s.clock-epoch)%26
  const h=-170+travel*13.6
  t.position.set(b.x+b.dx*h,travel>17.7?-2000:b.y,b.z+b.dz*h)
 }
}
