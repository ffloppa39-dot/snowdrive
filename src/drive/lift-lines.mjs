// Road station, valley side, top, mast and base (offset and grip height
// relative to the centreline), sag, cars per rope, speed, initial phase.
export const routes=[
 [109,1,[-36,15.1],[11.7,9.25],[237,-129],1.04,6,5.4,7],
 [617,1,[-43,44],[12.2,13],[206,-97],1.6,5,5.8,61],
 [1723,1,[-54,36],[12.7,15],[292,-157],2.3,6,5.1,15],
 [4014,-1,[-44,42],[12.5,13.2],[274,-130],1.8,6,5.5,81]
]

// A level guide carries the grip beyond the station platform. Blend
// its vertical tangent into the free span over the next four metres.
export function guide(a,b,dip,offset,departure){
 const distance=b[0]-a[0],t=departure?offset-a[0]:b[0]-offset
 const run=Math.max(0,t-5)
 const u=(run<4?run*run/8:run-2)/(distance-7)
 const q=departure?u:1-u
 return a[1]+(b[1]-a[1])*q-4*dip*q*(1-q)
}
