import {length,sample,rng,spacing,surveyLine} from './pass.mjs'
import {ploughed,shoulder} from './ledges.mjs'
import {heightAt} from './snowfield.mjs'

// Space matching pairs along the whole loop. Measure the distance in
// marker intervals so tighter corners get closer guidance, including the seam.
export function snowMarkers(){
 const random=rng(7347),posts=[]
 const intervals=surveyLine.map(p=>spacing/(44-19*Math.min(1,Math.abs(p.k)*88)))
 const total=intervals.reduce((a,b)=>a+b,0),count=Math.round(total)
 let i=0,acc=0
 for(let j=0;j<count;j++){
  const target=(j+.34)*total/count
  while(i<intervals.length-1&&acc+intervals[i]<target)acc+=intervals[i++]
  const d=(i+(target-acc)/intervals[i])*spacing%length,r=sample(d)
  for(const side of [-1,1]){
   // Guardrails have their own reflectors. Keep the stakes out of the
   // ploughed apron even where a car has flattened the bank.
   if(ploughed(d,side)>0)continue
   const offset=Math.max(4.65,r.width+1.72)
   if(offset>shoulder(d,side)-.45)continue
   const h=offset*side,fx=side*r.cs,fz=side*r.sn
   const lean=.013+.026*random(),along=(random()-.5)*.027
   const high=Math.max(1.86,heightAt(d,h)+1.26)+random()*.10
   posts.push({d,x:r.x+fx*offset,y:r.y+h*r.bank,z:r.z+fz*offset,high,fx,fz,
    lx:lean*fx+along*r.sn,lz:lean*fz-along*r.cs,bend:0})
  }
 }
 return posts
}
