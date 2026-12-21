import {sample} from './pass.mjs'
// Distance, offset from centre, rotation of the front gable toward +X,
// scale, type (0 farm, 1 lodge, 2 small hay store), foundation lift.
export const houses=[
 [50,-16.6,.46,.83,0,.32],[392,22,-1.27,.87,2,1.2],
 [948,-17,1.43,.88,0,1],[1000,-33,.93,.77,2,1.2],
 [1554,23,-1.03,1.10,1,1.1],[1594,34,-1.48,.84,2,1],
 [2310,-19,.88,.93,0,1.45],[3040,22,-.91,1.05,0,1.3],
 [3504,-21,1.58,.75,2,1],[3826,16,-.88,1,0,1.2],
 [4548,-18,.76,1.1,1,1],[4607,-37,1.48,.85,0,1.6],
 [4715,19,-1.3,.8,2,.85],[5385,17,-1.07,.81,0,1],
 [5454,-21,1.03,.9,0,1],[5528,35,-1.45,.72,2,1],
 [6081,-20,.76,.91,1,1.2],[6858,18,-1.34,.91,0,1],
 [7118,-26,1.21,.81,2,1.7]
].map(([d,h,angle,scale,type,lift])=>{
 const p=sample(d)
 return {d,h,x:p.x+p.cs*h,z:p.z+p.sn*h,y:p.y+lift,angle:angle-p.yaw,scale:scale*.83,type}
})

// The little settlement sits on a sheltered shelf below the last hairpin.
// The chapel has separate geometry, the other roofs share the chalet kit.
export const hamlet=[
 [4583,-19.7,.72,.76,3,1.15],
 [4553,20.4,-1.04,.61,2,.61],
 [4618,19.1,-.71,.74,0,.58],
 [4642,25.3,-.94,.58,2,.7]
].map(([d,h,angle,scale,type,lift])=>{
 const p=sample(d)
 return {d,h,x:p.x+p.cs*h,z:p.z+p.sn*h,y:p.y+lift,angle:angle-p.yaw,scale,type}
})
