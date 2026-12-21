import {clamp} from './physics.mjs'
import {wrapAngle} from './pass.mjs'

// Use incremental angles so touching the rim never snaps it toward the finger.
// Grabbing the hub is a straight horizontal drag, with full lock at one radius.
const maxTurn=Math.PI*.73
export function handwheel(pad,requestDraw){
 let pointer=null,input=0,shown=0
 const rotor=pad.querySelector('svg')
 function reset(){
  const old=pointer
  pointer=null;input=0;pad.classList.remove('grab')
  if(old?.target.hasPointerCapture(old.id))old.target.releasePointerCapture(old.id)
 }
 function down(e,origin){
  if(pointer||e.button!==0)return
  e.preventDefault()
  input=shown
  const {x,y,r}=origin,dx=e.clientX-x,dy=e.clientY-y
  pointer={...origin,target:e.currentTarget,id:e.pointerId,start:e.clientX,linear:Math.hypot(dx,dy)<r*.41,
   angle:Math.atan2(dy,dx),initial:input}
  e.currentTarget.setPointerCapture(e.pointerId)
  pad.classList.add('grab');requestDraw()
 }
 function move(e){
  const p=pointer
  if(e.pointerId!==p?.id)return false
  if(p.linear)input=clamp(p.initial+(e.clientX-p.start)/p.r,-1,1)
  else{
   const x=e.clientX-p.x,y=e.clientY-p.y
   if(Math.hypot(x,y)<p.r*.21)p.angle=null
   else{
    const angle=Math.atan2(y,x)
    if(p.angle!==null)input=clamp(input+wrapAngle(angle-p.angle)/maxTurn,-1,1)
    p.angle=angle
   }
  }
  requestDraw()
  return true
 }
 function up(e){
  if(e.pointerId!==pointer?.id)return false
  reset();requestDraw();return true
 }
 pad.onpointerdown=e=>{
  const box=pad.getBoundingClientRect(),r=box.width/2
  down(e,{x:box.x+r,y:box.y+r,r})
 }
 pad.onpointermove=move
 pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=up
 pad.oncontextmenu=e=>e.preventDefault()
 function display(steer){
  shown=pointer?input:steer
  rotor.style.transform='rotate('+(shown*maxTurn).toFixed(4)+'rad)'
 }
 return {down,move,up,display,reset,get active(){return !!pointer},get value(){return pointer?input:undefined}}
}
