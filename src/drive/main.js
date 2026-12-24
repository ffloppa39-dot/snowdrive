import * as T from 'three'
import {step,clamp,damp} from './physics.mjs'
import {advance,place} from './motion.mjs'
import {datum} from './ledges.mjs'
import {wrapAngle,sample} from './pass.mjs'
import {heightAt,snowInfo,busy,restoreSnow} from './snowfield.mjs'
import {chase} from './chase.js'
import {driverMotion} from './driver.mjs'
import {lens} from './camera.js'
import {vehicle} from './car.js'
import {world} from './world.js'
import {powder} from './powder.js'
import {audio} from './audio.js'
import {ignition,gearAt} from './ignition.mjs'
import {profiles,preferences,save,useTape,setupMenu,paddock} from './settings.js'
import {handwheel} from './steering.js'
import {paintProbe,sunShadows} from './sunlight.js'
import {flurry} from './flurry.js'
const $=id=>document.getElementById(id)
const fullscreen=()=>!!(document.fullscreenElement||document.webkitFullscreenElement)
function setupFullscreen(){
 const root=document.documentElement,button=$('fullscreen')
 function sync(){
  const full=fullscreen()
  $('screenLabel').textContent=full?'В окно':'На весь экран'
  $('screenIcon').setAttribute('d',full?'M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6':'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6')
  $('screenNotice').hidden=true
 }
 const unavailable=()=>{$('screenNotice').hidden=false}
 for(const name of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(name,sync)
 for(const name of ['fullscreenerror','webkitfullscreenerror'])document.addEventListener(name,unavailable)
 button.onclick=async()=>{
  // The document includes the pause menu, gauges and touch controls.
  const exit=fullscreen()
  const action=exit?document.exitFullscreen||document.webkitExitFullscreen:root.requestFullscreen||root.webkitRequestFullscreen
  if(!action)return unavailable()
  button.disabled=true
  try{
   await action.call(exit?document:root)
   sync()
  }catch{unavailable()}
  finally{button.disabled=false}
 }
 sync()
}
async function start(){
 const canvas=$('screen')
 const prefs=preferences()
 const nightLaunch=new URLSearchParams(location.search).has('night')||document.documentElement.hasAttribute('data-night')
 // Trying the night link should leave the time of day on the normal
 // URL alone, even when switching beams or changing graphics settings.
 let savedLighting=prefs.lighting
 if(nightLaunch)prefs.lighting='night'
 const persist=()=>save({...prefs,lighting:savedLighting})
 let profile=profiles[prefs.preset],opening=location.hash!=='#test',settings=opening
 let quality=1,optics,menuFrame=0
 setupMenu(prefs,name=>{
  if(name==='lighting')savedLighting=prefs.lighting
  profile=profiles[prefs.preset];persist()
  if(!optics)return
  if(name==='preset'||name==='lighting'){configure();if(opening)menuDraw();else draw(0)}
  else setControls()
 })
 const renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'})
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(46,1,.1,1100)
 function resize(){
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()
  const scale=Math.min(devicePixelRatio,Math.sqrt(profile.pixels/(innerWidth*innerHeight)),profile.dpr,
   renderer.capabilities.maxTextureSize/Math.max(innerWidth,innerHeight))
  const w=Math.max(2,Math.round(innerWidth*scale)),h=Math.max(2,Math.round(innerHeight*scale))
  if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false)
  optics?.resize(canvas.width,canvas.height,quality)
 }
 resize();addEventListener('resize',resize)
 const sound=audio(),engine=ignition()
 const light={night:{value:0},highBeam:{value:0}}
 let worldPct=0,carPct=0
 const updateLoadText=()=>{
  if(!$('launch').disabled)return
  const pct=Math.round((worldPct*.35+carPct*.65)*100)
  $('launchText').textContent=pct>0&&pct<100?`Загрузка перевала · ${pct}%`:'Загрузка перевала…'
 }
 const useHDCar=profile.hd||!matchMedia('(pointer:coarse)').matches
 const preload=Promise.all([
  world(scene,renderer,light,p=>{worldPct=p;updateLoadText()}),
  vehicle(scene,renderer,light,useHDCar,p=>{carPct=p;updateLoadText()})
 ])
 sound.prepare()
 const [ground,car]=await preload
 const {glass}=car.screen
 const dust=powder(scene,car.body,ground.uniforms),active=new Map(),buttons=[...document.querySelectorAll('[data-key]')]
 const flakes=flurry(scene,ground.uniforms),shadows=sunShadows(renderer,car,ground),probe=paintProbe(renderer,scene,car,ground)
 const wheel=handwheel($('handwheel'),requestDraw)
 optics=lens(renderer,scene,ground.uniforms)
 const keys={KeyW:'gas',ArrowUp:'gas',KeyS:'stop',ArrowDown:'stop',KeyD:'right',ArrowRight:'right',KeyA:'left',ArrowLeft:'left',Space:'hand'}
 let s=place(),input={},paused=opening,hear=false,mode=0,acc=0,prev=0,camYaw=s.yaw,orbit=0,tilt=0,zoom=1,drag=null
 let cabin=driverMotion(s)
 let preference=false,handTap=false,frames=0,framesTime=0,presented=0,outside=0,parkedView=false
 const fingers=new Map()
 const span=()=>{
  const [a,b]=fingers.values()
  return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))
 }
 function update(){
  input={}
  for(const {key,value} of active.values())input[key]=Math.max(input[key]||0,value)
  for(const el of buttons){
   const amount=input[el.dataset.key]||0
   el.classList.toggle('on',amount>0)
   if(el.classList.contains('pedal'))el.style.setProperty('--pressure',amount)
  }
 }
 let keyTap=null
 function clear(){keyTap=null;active.clear();update();drag=null;fingers.clear();wheel.reset();handTap=false}
 function setControls(){
  wheel.reset()
  document.body.classList.toggle('wheel',prefs.steering==='wheel')
 }
 function syncLights(){
  const high=prefs.beam==='high'
  light.night.value=Number(prefs.lighting==='night')
  light.highBeam.value=Number(high)
  $('beam').setAttribute('aria-pressed',String(high))
  const name=high?'Дальний свет':'Ближний свет'
  $('beam').title=name+' · Переключить фары (H)'
  $('beamState').textContent=name
  car.lights()
  probe.invalidate()
 }
 function toggleBeam(){
  if(paused)return
  prefs.beam=prefs.beam==='high'?'low':'high'
  syncLights();persist();requestDraw()
  const label=$('beamState')
  label.getAnimations().forEach(a=>a.cancel())
  label.animate([{opacity:1,offset:0},{opacity:1,offset:.72},{opacity:0}],{duration:1200})
 }
 function configure(){
  syncLights()
  for(const part of [ground,probe,shadows,car,car.screen,dust,flakes,optics])part.configure(profile)
  setControls();applyTape()
 }
 function menuDraw(){
  if(menuFrame||!opening)return
  menuFrame=requestAnimationFrame(()=>{
   menuFrame=0
   if(opening)showCar()
  })
 }
 function showCar(){
  // The night preview sits under the village lights. Keep the actual
  // drive and the driver's head state at the start of the pass.
  const model=paddock(camera,light.night.value?place(4507):s)
  ground.move(model);car.update(model,0,900,'N',false);car.glow(camera,false)
  environment(model,false)
  car.screen.draw(camera,false,0)
  optics.render(camera,model,false,0,0)
 }
 function showGrid(value){
  settings=value
  $('grid').hidden=!value
  document.body.classList.toggle('menu',value)
  $('instruments').inert=paused||value
  $('grid').classList.toggle('tuning',value&&!opening)
  $('setupTitle').hidden=opening
  $('overlay').hidden=value||!paused
  $('launchText').textContent=opening?'Начать заезд':'Продолжить'
  if(value&&!opening)$('grid').querySelector('[data-preset][aria-pressed=true]').focus()
 }
 $('configure').onclick=()=>showGrid(true)
 $('launch').onclick=()=>{
  if(!settings||$('launch').disabled)return
  if(opening){
   camera.clearViewOffset();probe.invalidate();opening=false
   if(nightLaunch&&prefs.lighting==='night')selectCamera(3)
  }
  showGrid(false);pause(false)
 }
 function pause(value){
  if(settings)return
  clear();paused=value;prev=0
  $('instruments').inert=value
  $('title').textContent='Пауза';$('overlay').hidden=!value
  $('tour').hidden=$('credits').hidden=!value
  if(value){
   $('screenNotice').hidden=true
   $('height').textContent='Высота '+Math.round(s.y+datum)+' м'
   $('fresh').disabled=!snowInfo().rows&&!dust.info().strips
  }
  sound.active(hear&&!paused)
  if(!value){$('resume').blur();requestDraw()}
 }
 function applyTape(){
  const tape=useTape(prefs)
  $('tape').setAttribute('aria-pressed',String(tape))
  $('tapeState').textContent=tape?'Вкл':'Выкл'
  optics.setTape(tape)
  quality=1;frames=framesTime=0
  resize()
 }
 function toggleTape(){
  prefs.tape=!useTape(prefs);persist()
  applyTape()
  if(paused)draw(0)
  else requestDraw()
 }
 $('tape').onclick=toggleTape
 // Jump between scenic stretches without replacing a single snow cell.
 // A separate explicit action replenishes the banks and resets tyre marks.
 for(const button of document.querySelectorAll('[data-station]')){
  const d=+button.dataset.station
  const distance=document.createElement('span')
  distance.textContent=(d/1000).toFixed(2).replace('.',',')+' км · '+Math.round(sample(d).y+datum)+' м'
  button.append(distance)
  button.onclick=()=>{relocate(d,0,false,true);pause(false)}
 }
 $('fresh').onclick=()=>{restoreSnow();relocate(0);pause(false)}
 function centerView(){
  keyTap=null;canvas.style.cursor=''
  parkedView=false;orbit=tilt=0;zoom=1;drag=null;fingers.clear()
  requestDraw()
 }
 function reset(){relocate(0,0,false,true)}
 function relocate(d,h=0,reverse=false,keepTracks=false){
  glass.reset();car.screen.pack.reset();$('wipe').setAttribute('aria-pressed','false')
  clear();s=place(d,h,reverse);engine.reset();s.engineRunning=engine.running
  cabin=driverMotion(s);camYaw=s.yaw;acc=prev=0;dust.reset(keepTracks);centerView()
 }
 function enableDriveAudio(){
  if(!preference&&!hear)toggleSound()
 }
 function toggleEngine(){
  if(paused||!engine.press())return
  s.engineRunning=false
  enableDriveAudio()
  requestDraw()
 }
 function toggleWipers(){
  if(paused)return
  $('wipe').setAttribute('aria-pressed',String(glass.toggle()))
  requestDraw()
 }
 function toggleSound(){
  preference=true
  hear=!hear
  try{sound.active(hear&&!paused)}catch(error){console.warn('Web Audio',error);hear=false}
  $('sound').setAttribute('aria-pressed',String(hear))
  $('soundPath').setAttribute('d',hear?'M16 9q3 3 0 6m3-9q6 6 0 12':'m16 10 5 5m0-5-5 5')
  requestDraw()
 }
 function selectCamera(index){
  if(index!==3)outside=index
  mode=index;centerView()
  document.body.classList.toggle('driver',mode===3)
  $('cam').title=['Сзади','Сверху','Низкая','Из салона'][mode]+' · C / вид из салона · V'
  $('cam').dataset.mode=String(mode)
  $('seat').setAttribute('aria-pressed',String(mode===3))
  $('seat').title=mode===3?'Вернуться к внешней камере (V)':'Вид из салона (V)'
 }
 function cameraChange(){selectCamera((mode+1)%4)}
 const toggleCabin=()=>selectCamera(mode===3?outside:3)
 $('seat').onclick=toggleCabin;$('wipe').onclick=toggleWipers
 $('beam').onclick=toggleBeam
 $('startMotor').onclick=toggleEngine
 $('cam').onclick=cameraChange;$('restart').onclick=reset;$('pause').onclick=()=>pause(true)
 $('resume').onclick=()=>pause(false);$('sound').onclick=toggleSound
 setupFullscreen()
 document.querySelectorAll('button').forEach(el=>el.addEventListener('click',()=>el.blur()))
 const actions={KeyR:reset,KeyC:cameraChange,KeyV:toggleCabin,KeyM:toggleSound,KeyX:toggleWipers,KeyH:toggleBeam,KeyE:toggleEngine}
 addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return
  if(e.code==='Escape'&&paused&&fullscreen())return
  if(settings){
   if(!e.repeat&&!opening&&(e.code==='Escape'||e.code==='KeyP')){
    showGrid(false);$('configure').focus();e.preventDefault()
   }else if(!e.repeat&&['Enter','NumpadEnter','Space'].includes(e.code)&&e.target.tagName!=='BUTTON'){
    $('launch').click();e.preventDefault()
   }
   return
  }
  if(e.code==='KeyT'){if(!e.repeat)toggleTape();e.preventDefault();return}
  if(['KeyP','Escape'].includes(e.code)){
   if(!e.repeat)pause(!paused);e.preventDefault();return
  }
  if(paused){
   if(e.code==='Space'&&!e.repeat&&e.target.tagName!=='BUTTON'){e.preventDefault();pause(false)}
   return
  }
  if(e.repeat && !active.has(e.code))return
  if(keys[e.code]){
   e.preventDefault()
   if(!e.repeat){
    if(keys[e.code]==='gas'||keys[e.code]==='stop')enableDriveAudio()
    if(e.code==='Space')handTap=true
    active.set(e.code,{key:keys[e.code],value:1});update();requestDraw()
   }
  }else if(actions[e.code]&&!e.repeat)actions[e.code]()
 })
 addEventListener('keyup',e=>{if(active.delete(e.code))update()})
 for(const el of buttons)if(el.tagName==='BUTTON'){
  const pedal=el.classList.contains('pedal')
  // A normal centre press gives full travel. Start near the top for
  // a gentle launch or slide back up to feather a pedal while steering.
  function travel(y,box){return clamp(.14+1.86*(y-box.top)/box.height)}
  el.onpointerdown=e=>{
   if(paused||e.button!==0)return
   e.preventDefault();el.setPointerCapture(e.pointerId)
   const box=pedal?el.getBoundingClientRect():null
   active.set(e.pointerId,{key:el.dataset.key,box,value:pedal?travel(e.clientY,box):1})
   if(el.dataset.key==='gas'||el.dataset.key==='stop')enableDriveAudio()
   if(el.dataset.key==='hand')handTap=true
   update();requestDraw()
  }
  if(pedal){
   el.oncontextmenu=e=>e.preventDefault()
   el.onpointermove=e=>{
    const press=active.get(e.pointerId)
    if(!press?.box||press.key!==el.dataset.key)return
    const value=travel(e.clientY,press.box)
    if(press.value!==value){press.value=value;update();requestDraw()}
   }
  }
  el.onlostpointercapture=el.onpointercancel=el.onpointerup=e=>{active.delete(e.pointerId);update()}
 }
 function anchor(){
  drag=fingers.size?{...fingers.values().next().value,base:orbit,startTilt:tilt,startZoom:zoom,gap:fingers.size===2?span():0}:null
  if(!drag&&mode!==3)orbit=Math.atan2(Math.sin(orbit),Math.cos(orbit))
  requestDraw()
 }
 const overSwitch=e=>mode===3&&car.switches.hit(camera,e.clientX,e.clientY,e.pointerType==='touch')
 const overRim=e=>mode===3&&prefs.steering==='wheel'&&car.onRim(camera,e.clientX,e.clientY)
 canvas.ondblclick=e=>{if(!paused&&!overSwitch(e))centerView()}
 canvas.onpointerdown=e=>{
  if(paused||fingers.size===2)return
  const button=!fingers.size&&e.button===0&&overSwitch(e)
  keyTap=button?{id:e.pointerId,x:e.clientX,y:e.clientY,button}:null
  const rim=!keyTap&&overRim(e)
  if(rim&&!wheel.active){wheel.down(e,rim);return}
  canvas.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});anchor()
 }
 canvas.onpointermove=e=>{
  if(wheel.move(e))return
  if(!drag||!fingers.has(e.pointerId)){
   if(e.pointerType==='mouse')canvas.style.cursor=overSwitch(e)?'pointer':overRim(e)?'grab':''
   return
  }
  if(keyTap){
   if(Math.hypot(e.clientX-keyTap.x,e.clientY-keyTap.y)<7)return
   keyTap=null
  }
  parkedView=s.speed<=0
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
  if(drag.gap){
   if(mode!==3)zoom=clamp(drag.startZoom*drag.gap/span(),.72,1.43)
   return
  }
  const speed=Math.max(1,630/innerWidth)
  orbit=drag.base+(e.clientX-drag.x)*(mode===3?.004:.007)*speed
  if(mode===3){
   orbit=clamp(orbit,-1.45,1.45)
   tilt=clamp(drag.startTilt+(e.clientY-drag.y)*.003,-.51,.31)
  }else tilt=clamp(drag.startTilt+(e.clientY-drag.y)*.0024,-.53,.84)
 }
 canvas.addEventListener('wheel',e=>{
  if(mode===3||paused)return
  e.preventDefault()
  zoom=clamp(zoom*Math.exp(clamp(e.deltaY,-220,220)*.0017),.72,1.43)
  requestDraw()
 },{passive:false})
 canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{
  if(wheel.up(e))return
  if(keyTap?.id===e.pointerId){
   if(e.type==='pointerup'&&Math.hypot(e.clientX-keyTap.x,e.clientY-keyTap.y)<7){
    if(keyTap.button==='ignition')toggleEngine()
    else if(keyTap.button==='beam')toggleBeam()
    else toggleWipers()
   }
   keyTap=null
  }
  if(fingers.delete(e.pointerId))anchor()
 }
 addEventListener('blur',()=>{if(!paused&&(s.speed||active.size||hear))pause(true);else clear()})
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&!paused)pause(true)})
 const hud={speed:-1,gear:'',rpm:-1,angle:-1,sliding:false,moving:false}
 function indicators(km,currentGear){
  if(hud.phase!==engine.phase){
   const button=$('startMotor')
   button.hidden=engine.running
   button.disabled=engine.busy
   $('motorLabel').textContent=engine.phase==='stopping'?'Остановка двигателя':
    engine.phase==='starting'?'Запуск двигателя…':'Завести двигатель'
   hud.phase=engine.phase
  }
  const v=Math.round(km),bar=Math.round(100-engine.rpm/90),angle=Math.round(Math.abs(s.slip)*180/Math.PI)
  const moving=km>(hud.moving?.45:5),sliding=km>9&&Math.abs(s.slip)>.22
  if(hud.speed!==v)$('speed').textContent=hud.speed=v
  if(hud.gear!==currentGear)$('gear').textContent=hud.gear=currentGear
  if(hud.rpm!==bar){hud.rpm=bar;$('needle').style.clipPath='inset(0 '+bar+'% 0 0)'}
  if(sliding&&angle!==hud.angle){hud.angle=angle;$('angle').textContent=angle+'°'}
  if(hud.sliding!==sliding){hud.sliding=sliding;$('slide').style.opacity=sliding?1:0}
  if(hud.moving!==moving){hud.moving=moving;document.body.classList.toggle('moving',moving)}
 }
 function environment(model,inside){
  flakes.draw(model)
  shadows.draw(model)
  probe.draw(model,inside)
  if(inside)car.mirrors(camera,model,ground.view)
  ground.view(camera)
  // Mirrors and the paint probe hide the car. Only the main pass can
  // capture its pillars and steering wheel in the directional shadow map.
  renderer.shadowMap.needsUpdate=ground.sun.castShadow
 }
 function draw(dt){
  const km=Math.abs(s.speed)*3.6
  const inside=mode===3
  const portrait=clamp((1.25-camera.aspect)*1.32)
  camYaw=damp(camYaw,camYaw+wrapAngle(s.course+s.slip*.20-camYaw),7.4,dt)
  // Leave a parked inspection angle in place between swipes. Rejoin
  // the chase camera along the shortest arc when driving forward.
  if(s.speed>0||input.gas)parkedView=false
  if(!drag&&!parkedView){orbit=damp(orbit,0,5,dt);tilt=damp(tilt,0,6,dt)}
  const currentGear=!engine.running||km<.25?'N':s.speed<0?'R':gearAt(km)
  const model=inside?cabin.sample(acc/step):s
  ground.move(model);dust.draw()
  car.update(model,dt,engine.rpm,currentGear,inside,engine)
  if(prefs.steering==='wheel')wheel.display(s.steer)
  if(inside){
   camera.near=.055
   car.driver(camera,orbit,tilt)
   camera.fov=61+portrait*16+model.head.fov
  }else{
   chase(camera,s,mode,portrait,camYaw+orbit,tilt,zoom,km,ground.read,light.night.value)
   car.glow(camera,s.hand||s.brake)
  }
  camera.updateProjectionMatrix()
  environment(model,inside)
  const drops=car.screen.draw(camera,inside,model.clock)
  sound.update(engine,s,inside,glass)
  indicators(km,currentGear)
  optics.render(camera,model,inside,dt,drops)
  presented++
 }
 let loop=0,rest=0
 function requestDraw(){rest=0;if(!paused&&!loop)loop=requestAnimationFrame(frame)}
 function frame(t){
  loop=0;if(paused)return
  const dt=prev?clamp((t-prev)/1000,0,.1):step
  prev=t;acc+=dt
  // Fractional RAF timestamps can leave a tick just short of complete.
  // Don't let the next input take over that tick at a frame boundary.
  while(acc+1e-10>=step){
   input.steering=wheel.value
   advance(s,handTap?{...input,hand:true}:input,step,car.screen.pack.contact)
   engine.tick(s);s.engineRunning=engine.running
   cabin.tick(gearAt(s.speed*3.6))
   handTap=false;dust.sample(s,step);glass.tick(s,step);car.screen.pack.tick(s,step)
   acc=Math.max(0,acc-step)
  }
  draw(dt)
  if(Math.abs(s.speed)>1){
   frames++;framesTime+=dt
   if(framesTime>2.5){
    if(frames/framesTime<39&&quality>.73&&profile.level<3){quality-=.14;resize()}
    frames=framesTime=0
   }
  }
  const recentering=!parkedView&&(Math.abs(orbit)>.0001||Math.abs(tilt)>.0001)
  if(engine.busy||mode===3||busy()||glass.layer.active||car.screen.pack.active||glass.active||glass.running||s.speed!==0||active.size||drag||wheel.active||recentering||Math.abs(s.yawRate)>.001)rest=0
  else rest+=dt
  if(rest<1.6)loop=requestAnimationFrame(frame);else prev=0
 }
 addEventListener('resize',()=>{wheel.reset();if(opening)menuDraw();else if(paused)draw(0);else requestDraw()})
 $('elevation').textContent=Math.round(s.y+datum).toLocaleString('ru-RU')+' м'
 configure();showGrid(opening)
 if(opening)showCar()
 else{draw(step);requestDraw()}
 $('launchText').textContent=opening?'Начать заезд':'Продолжить'
 $('launch').disabled=false;document.body.dataset.ready='1'
 if(['#test','#inspect'].includes(location.hash))window.testDrive={heightAt,read:()=>({...s,cover:snowInfo(),mode,paused,hear,camYaw,quality,rpm:engine.rpm,ignition:engine.read(),orbit,tilt,zoom,presented,model:car.state(),windshield:{...car.screen.read(),...car.switches.read(camera)},snow:dust.info(),audio:sound.read(),controls:{...prefs,angle:wheel.value},render:{...renderer.info.render,...optics.state(),shadows:shadows.frames(),probe:probe.frames()}}),redraw:requestDraw,relocate,selectCamera,look:(a,t=0,z=1)=>{orbit=a;tilt=t;zoom=z;parkedView=true;requestDraw()}}
}
start().catch(e=>{
 console.error(e);$('startError').hidden=false;$('launch').hidden=true
 $('startError').textContent='Не удалось загрузить перевал. Для игры нужен браузер с поддержкой WebGL 2.'
})
