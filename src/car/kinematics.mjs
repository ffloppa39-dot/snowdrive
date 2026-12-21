// Axles, tyres and the roll centre in GLB metres. Positive steering turns
// right. +Z is the driver's left side before the car is placed on the snow.
export const axleX=[-1.2755,1.4445], halfTrack=[.836,.8225]
export const tyreWidth=[.275,.315], rollingRadius=[.35025,.36425]
export const pivot=[(axleX[0]+axleX[1])/2,.356,0]
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
export function wheelAngle(steer,left){
 const t=Math.tan(steer),offset=halfTrack[0]/(axleX[1]-axleX[0])
 return clamp(Math.atan(t/(1+(left?1:-1)*t*offset)),-.59,.59)
}
export function stance(s){
 const steer=clamp(s.steer*(.54/(1+Math.abs(s.speed)*.052))-.66*s.slip,-.59,.59)
 const pitch=-clamp(s.ax*.0024,-.024,.019)
 const roll=clamp(s.ay*.00185,-.022,.022)
 // Pitch and roll share the same bump travel. A turned front shoulder uses
 // a little of the space that is free with the wheels pointing straight.
 const demand=1.36*Math.abs(pitch)+.984*Math.abs(roll)
 const limit=.026-.006*clamp(Math.abs(steer)/.33,0,1)
 const f=1/Math.pow(1+(demand/limit)**4,.25)
 return {steer,pitch:pitch*f,roll:roll*f}
}
