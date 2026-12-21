// Open side of the mountain road. The survey, the terrain baker, the
// snow model and roadside hardware all use the same station intervals.
import {windowAt} from './pass.mjs'
export const datum=2060
export const ledges=[
 // from, to, direction of drop, depth below road, transition length
 [42,243,1,116,54],
 [480,770,1,132,68],
 [1080,1390,-1,156,70],
 [1606,2260,1,153,69],
 [2615,2978,1,131,65],
 [3100,3420,1,113,61],
 [3800,4188,-1,182,83],
 [4640,4912,-1,141,53],
 [5100,5340,-1,112,58],
 [6070,6400,1,109,69],
 [6755,7067,-1,148,77]
]
// Both the geometry and the plough use the first and last actual posts.
export const parapets=ledges.map(([a,b,side,,ramp])=>[a+ramp*.48,b-ramp*.48,side])
export function ploughed(d,side){
 // Clear a car length beyond each end, then blend into the next drift.
 for(const [a,b,s] of parapets)if(s===side&&d>=a-13&&d<=b+13)
  return windowAt(d,a-13,b+13,9)
 return 0
}
export function exposure(d,side){
 let open=0
 for(const [a,b,sign,,ramp] of ledges)if(sign===side)open=Math.max(open,windowAt(d,a,b,ramp))
 return open
}
// The blocks approach the lane gradually, so the physical boundary
// has no corners where the road transitions back to an open meadow.
export function shoulder(d,side,open=exposure(d,side)){
 return 9.31-open*(3.73+.22*Math.sin(d*.033))+.047*Math.sin(d*.174)
}
export function ledgeFall(h,edge,open){
 const x=Math.max(0,h-edge-.29)
 return open*x*x*(.37+.17*open)/(1+.14*x)
}
