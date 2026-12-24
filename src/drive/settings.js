import {length,surveyLine} from './pass.mjs'

// Pixel budgets describe the full scene, before compositing the HTML instruments.
// Keep physics, track state and the input sample rate independent of this table.
export const profiles={
 low:    {level:0,dpr:.8,  pixels:540000,  samples:0,reach:265,near:0,  mirror:.56,hz:10,film:640, filter:1, probe:0,   shadow:0,   ssr:0,   gtao:0,   vol:0,   spray:.47,flakes:490,  hd:false,hint:'Минимальная нагрузка на устройство'},
 medium: {level:1,dpr:1.2, pixels:1240000, samples:2,reach:375,near:31, mirror:.82,hz:16,film:960, filter:2, probe:0,   shadow:0,   ssr:0,   gtao:.25, vol:0,   spray:.78,flakes:1220, hd:false,hint:'Сглаживание, контактные тени и следы на снегу'},
 extra:  {level:2,dpr:1.6, pixels:2100000, samples:4,reach:455,near:51, mirror:1,  hz:23,film:1280,filter:4, probe:256, shadow:1024,ssr:.35, gtao:.55, vol:.4,  spray:1,  flakes:2050, hd:false,hint:'16-bit HDR, живые отражения на кузове и свет фар'},
 ultra:  {level:3,dpr:2,   pixels:3840000, samples:4,reach:560,near:84, mirror:1.5,hz:30,film:1920,filter:8, probe:512, shadow:2048,ssr:.72, gtao:.85, vol:.75, spray:1,  flakes:2920, hd:true, hint:'HDR-отражения 512px, SSR на льду, GTAO и 3D-кристаллы'},
 cinema: {level:4,dpr:2.25,pixels:8300000, samples:4,reach:680,near:118,mirror:2.0,hz:45,film:1920,filter:16,probe:1024,shadow:3072,ssr:1.0, gtao:1.0, vol:1.0, spray:1.2,flakes:3600, hd:true, hint:'Максимум: 16-bit HDR · AgX · 1024px куб · SSR · GTAO · HD 812'}
}
const key='snowdrive.preferences.v2'
export function preferences(){
 const touch=matchMedia('(pointer:coarse)').matches
 let saved
 try{saved=JSON.parse(localStorage.getItem(key))}catch{}
 const preset=Object.hasOwn(profiles,saved?.preset)?saved.preset:touch?'medium':'cinema'
 const steering=saved?.steering==='wheel'?'wheel':'arrows'
 const tape=typeof saved?.tape==='boolean'?saved.tape:null
 const lighting=saved?.lighting==='night'?'night':'day'
 const beam=saved?.beam==='high'?'high':'low'
 return {preset,steering,tape,lighting,beam}
}
export function save(prefs){
 try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}
}
export const useTape=prefs=>prefs.tape??(prefs.lighting!=='night'&&profiles[prefs.preset].level<2)

export function setupMenu(prefs,change){
 const $=id=>document.getElementById(id)
 const path=surveyLine.filter((p,i)=>i%11===0).map(p=>[(p.x*.094+10).toFixed(1),(p.z*.094+109).toFixed(1)])
 $('trace').setAttribute('d','M'+path.join('L')+'Z')
 $('startDot').setAttribute('cx',path[0][0]);$('startDot').setAttribute('cy',path[0][1])
 $('distance').textContent=(length/1000).toFixed(2).replace('.',',')+' км'
 const groups=['preset','lighting','steering']
 function sync(){
  document.body.classList.toggle('night',prefs.lighting==='night')
  for(const name of groups){
   for(const b of document.querySelectorAll('[data-'+name+']')){
    const chosen=prefs[name]===b.dataset[name]
    b.setAttribute('aria-pressed',String(chosen));b.tabIndex=chosen?0:-1
   }
  }
  const p=profiles[prefs.preset]
  $('graphicsHint').textContent=p.hint
  const tag=$('engineTag')
  if(tag)tag.textContent=p.level>=4?'HDR16 · AgX · SSR · 1024P':p.level>=2?'HDR16 · AgX · PBR':'LDR · FAST'
  $('steeringHint').textContent=prefs.steering==='wheel'
    ?'Вращай обод или тяни центр влево и вправо.'
    :matchMedia('(pointer:coarse)').matches?'Удерживай стрелки для поворота.':'Поворот — A и D или стрелки на клавиатуре.'
 }
 for(const name of groups){
  const items=[...document.querySelectorAll('[data-'+name+']')]
  function select(b){
   if(prefs[name]===b.dataset[name])return
   prefs[name]=b.dataset[name]
   sync();change(name)
  }
  items.forEach((b,i)=>{
   b.onclick=()=>select(b)
   b.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return
    e.preventDefault()
    const k=e.key==='Home'?0:e.key==='End'?items.length-1:
     (i+items.length+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1))%items.length
    select(items[k]);items[k].focus()
   }
  })
 }
 sync()
}

export function paddock(camera,s){
 const portrait=matchMedia('(max-aspect-ratio: 11/10) and (min-height: 520px)').matches
 const aspect=innerWidth/innerHeight
 const panel=document.getElementById('setup').getBoundingClientRect()
 const space=portrait?panel.top/innerHeight:1
 const left=panel.right/innerWidth+.044
 const night=document.body.classList.contains('night')
 const width=portrait?Math.min(.945,space*1.36/aspect):Math.min((.95-left)/.915,1.34/aspect)
 const visible=portrait?Math.min(.87*aspect,space*1.35):Math.min(.77*aspect*(1.-left),.77)
 const dist=(night?(portrait?1.89:2.04)/Math.max(.21,visible):4.19/width)/Math.tan(23*Math.PI/180)
 const angle=s.yaw-(night?(portrait?.177:.33):.625),pitch=night?.107:.158
 camera.near=.15;camera.fov=46
 const x=Math.sin(angle)*Math.cos(pitch)*dist,z=-Math.cos(angle)*Math.cos(pitch)*dist,y=Math.sin(pitch)*dist
 camera.position.set(s.x-x,s.y+.68+y,s.z-z)
 camera.lookAt(s.x-.08*Math.sin(s.yaw),s.y+.64,s.z+.08*Math.cos(s.yaw))
 const shiftX=portrait?0:(left+(1-left)*.5-.5)*innerWidth
 const shiftY=portrait?(space*(night?.59:.52)-.5)*innerHeight:innerHeight*(night?.096:.022)
 camera.setViewOffset(innerWidth,innerHeight,-shiftX,-shiftY,innerWidth,innerHeight)
 return {...s,speed:0,throttle:0,brake:0,steer:.29,slip:0,yawRate:0,wheelSlip:0,frontSpin:0,spin:.15}
}
