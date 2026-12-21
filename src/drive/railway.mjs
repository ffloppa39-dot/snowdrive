// Single-track metre gauge line cut into two spurs of the near ridge.
// Its centre and axes are also used by the offline height-field baker.
import {sample} from './pass.mjs'
const p=sample(6810),yaw=p.yaw-.06
export const crossing={x:p.x,z:p.z,y:p.y+14.4,station:p.d,
 yaw,dx:Math.cos(yaw),dz:Math.sin(yaw),left:-135,right:35}
