// Centreline of the rim sampled from the flat bottom to the crown, 15° apart.
// A mirrored local angle of zero is at 9 o'clock on the left and 3 on the right.
const radii=[.144,.149,.163,.168,.169,.169,.168,.170,.171,.170,.169,.170,.169]
export function rimRadius(a){
 const x=(Math.asin(Math.sin(a))+Math.PI/2)*12/Math.PI,i=Math.min(11,Math.floor(x))
 return radii[i]+(radii[i+1]-radii[i])*(x-i)
}
function shift(x,start,end){
 const t=Math.max(0,Math.min(1,(x-start)/(end-start)))
 return t*t*(3-2*t)
}
export function gripPose(turn,side,out={}){
 const x=turn*side,m=Math.abs(x)
 // Keep both palms on the same patches for small corrections. Alternate
 // grips through tight bends, letting the lower hand slide back first.
 const rising=x>=0
 const a=rising?shift(m,1.48,2.71):shift(m,.81,1.48)
 const b=rising?0:shift(m,2.71,3.57)
 out.release=4*(a*(1-a)+b*(1-b))
 out.angle=(side<0?.193:.158)+x+(rising?-3.46*a:1.63*a+1.98*b)
 out.r=rimRadius(out.angle-x)
 return out
}

// Approach just below the switch. The extended thumb reaches back up
// 13 mm and inwards 69 mm, parallel to the face of the steering wheel.
export function reachAngle(turn,side){
 const bearing=Math.atan2(-65,-76)+turn
 return Math.atan2(Math.sin(bearing),side*Math.cos(bearing))-.13
}
