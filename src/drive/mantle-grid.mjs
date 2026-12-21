// Sample the actual surface of this car, with the windshield flagged
// separately. Coordinates match the GLB (negative X towards the nose).
export const NX=159,NU=69,pitch=.03,start=-2.37
const {min,max,floor,ceil,abs}=Math
export function envelope(triangles){
 const size=NX*NU
 const x=Float32Array.from({length:NX},(_,i)=>start+i*pitch)
 const u=Float32Array.from({length:NU},(_,j)=>(j-(NU-1)*.5)*pitch)
 const y=new Float32Array(size),glass=new Uint8Array(size)
 for(const [pos,index,name] of triangles){
  const pane=name==='Glass'?1:name==='Tint'?2:0
  for(let n=0;n<index.length;n+=3){
   const a=index[n]*3,b=index[n+1]*3,c=index[n+2]*3
   const ax=pos[a],ay=pos[a+1],az=pos[a+2]
   const bx=pos[b]-ax,by=pos[b+1]-ay,bz=pos[b+2]-az
   const cx=pos[c]-ax,cy=pos[c+1]-ay,cz=pos[c+2]-az
   const det=bx*cz-bz*cx
   if(abs(det)<1e-10)continue
   const l=max(0,ceil((ax+min(0,bx,cx)-start)/pitch))
   const r=min(NX-1,floor((ax+max(0,bx,cx)-start)/pitch))
   const low=max(0,ceil((-az-max(0,bz,cz)-u[0])/pitch))
   const high=min(NU-1,floor((-az-min(0,bz,cz)-u[0])/pitch))
   for(let i=l;i<=r;i++)for(let j=low;j<=high;j++){
    const dx=x[i]-ax,dz=-u[j]-az
    const s=(dx*cz-dz*cx)/det,t=(dz*bx-dx*bz)/det
    if(s<-.00001||t<-.00001||s+t>1.00001)continue
    const k=i*NU+j,h=ay+s*by+t*cy
    if(h>y[k]&&h>.398&&!(abs(u[j])>.87&&h>.91)){
     glass[k]=pane;y[k]=h
    }
   }
  }
 }
 // Bridge shut lines, vents and tiny gaps around the headlamps. Leave
 // only the outside silhouette, never a patch that floats over a void.
 for(let repeat=0;repeat<3;repeat++){
  const before=y.slice()
  for(let i=1;i<NX-1;i++)for(let j=1;j<NU-1;j++){
   const k=i*NU+j
   const span=max(min(before[k-1],before[k+1]),min(before[k-NU],before[k+NU]))
   y[k]=max(y[k],span-.008)
  }
 }
 for(let i=1;i<NX-1;i++){
  const k=i*NU
  for(let j=2;j<NU-2;j++)if(!y[k+j]&&y[k+j-1]){
   for(let a=1;a<=7&&a+j<NU;a++)if(y[k+j+a]){
    y[k+j]=(y[k+j-1]*a+y[k+j+a])/(a+1)
    break
   }
  }
 }
 // Filter the silhouette for the settling snow, closing gaps where
 // the mirror stems and wheel apertures interrupt the bodywork.
 const support=y.slice()
 for(let i=1;i<NX-1;i++){
  const k=i*NU
  for(let j=1;j<NU-1;j++){
   const v=k+j
   if(!support[v])continue
   let sum=0,num=0
   for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++){
    const other=support[v+di*NU+dj]
    if(other>0){sum+=other;num++}
   }
   if(num<4)y[v]=0
   else y[v]=max(y[v],sum/num-.007)
  }
 }
 const counts={cells:0,windshield:0},indices=[],edge=new Float32Array(size)
 for(let i=1;i<NX-1;i++)for(let j=1;j<NU-1;j++){
  const k=i*NU+j
  if(!y[k])continue
  counts.cells++;counts.windshield+=Number(glass[k]===1)
  let d=0
  for(let di=-4;di<=4;di++)for(let dj=-4;dj<=4;dj++){
   if(j+dj>=0&&j+dj<NU&&y[k+dj+di*NU])d+=1/Math.sqrt(1+di*di+dj*dj)
  }
  edge[k]=min(1,max(0,(d-12.2)/13.26))

 }
 // Follow the actual contour, closing all four kinds of corner.
 // The exposed perimeter gets a vertical, feathered skirt.
 for(let i=0;i<NX-1;i++)for(let j=0;j<NU-1;j++){
  const a=i*NU+j,b=a+NU,c=b+1,d=a+1
  if(y[a]&&y[c]){
   if(y[b])indices.push(a,b,c)
   if(y[d])indices.push(a,c,d)
  }else if(y[b]&&y[d]){
   if(y[a])indices.push(a,b,d)
   if(y[c])indices.push(d,b,c)
  }
 }
 const border=new Map()
 function edgeOf(a,b){
  if(!border.delete(b*size+a))border.set(a*size+b,[a,b])
 }
 for(let i=0;i<indices.length;i+=3){
  const a=indices[i],b=indices[i+1],c=indices[i+2]
  edgeOf(a,b);edgeOf(b,c);edgeOf(c,a)
 }
 const foot=new Map(),neighbours=new Map()
 for(let [a,b] of border.values()){
  if(!foot.has(a))foot.set(a,size+foot.size)
  if(!foot.has(b))foot.set(b,size+foot.size)
  indices.push(a,foot.get(a),b,b,foot.get(a),foot.get(b))
  if(!neighbours.has(a))neighbours.set(a,[])
  if(!neighbours.has(b))neighbours.set(b,[])
  neighbours.get(a).push(b);neighbours.get(b).push(a)
  edge[a]=edge[b]=0
 }
 // Follow the perimeter rather than the axes of the 3 cm mesh. This
 // rounds stair steps at the wheel arches and headlamp corners without
 // extending the footprint or smoothing over blade cuts in the glass.
 const lip=new Map()
 for(const k of foot.keys())lip.set(k,[x[floor(k/NU)],y[k],-u[k%NU]])
 for(let i=0;i<5;i++){
  const prev=new Map(lip)
  for(const [k,near] of neighbours){
   if(near.length!==2)continue
   const a=prev.get(near[0]),b=prev.get(near[1]),p=prev.get(k)
   lip.set(k,p.map((v,j)=>v*.44+.28*(a[j]+b[j])))
  }
 }
 return {y,x,u,glass,edge,indices,counts,foot,lip}
}
