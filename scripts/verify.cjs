const assert=require('node:assert/strict')
const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const {chromium}=require('../../work/qa/node_modules/playwright-core')
const checkControls=require('./controls.cjs')

const root=path.resolve(__dirname,'..')
const dist=path.resolve(root,process.env.ASSETS||'dist')
const outDir=path.join(root,'qa-out')
fs.mkdirSync(outDir,{recursive:true})

const mime={
 '.html':'text/html; charset=utf-8',
 '.js':'text/javascript; charset=utf-8',
 '.css':'text/css; charset=utf-8',
 '.jpg':'image/jpeg',
 '.png':'image/png',
 '.webp':'image/webp',
 '.gz':'application/octet-stream'
}

function startServer(){
 return new Promise(resolve=>{
  const server=http.createServer((req,res)=>{
   const clean=decodeURIComponent(req.url.split('?')[0])
   if(!clean.startsWith('/snowdrive/')){res.writeHead(404);res.end();return}
   const rel=clean.slice('/snowdrive/'.length)||'index.html'
   const file=path.join(dist,rel)
   if(!file.startsWith(dist)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){
    res.writeHead(404);res.end();return
   }
   const stat=fs.statSync(file)
   res.writeHead(200,{
    'Content-Type':mime[path.extname(file)]||'application/octet-stream',
    'Content-Length':stat.size,
    'Cache-Control':'no-cache'
   })
   fs.createReadStream(file).pipe(res)
  })
  server.listen(0,'127.0.0.1',()=>resolve({server,port:server.address().port}))
 })
}

const chromePath=process.env.CHROME||process.env.HOME+'/Library/Caches/ms-playwright/chromium-1223/chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'

async function installClock(page){
  await page.addInitScript(()=>{
   if(location.hash!=='#inspect')return
   const queue=new Map(),paint=requestAnimationFrame.bind(window)
   // Read the presented WebGL frame before the browser discards it. Sample
   // the same small areas at the start line, without the HTML controls.
   const meter=document.createElement('canvas')
   meter.width=360;meter.height=225
   const ctx=meter.getContext('2d',{willReadFrequently:true})
   function readCabin(){
    ctx.drawImage(document.getElementById('screen'),0,0,meter.width,meter.height)
    function mean(x,y,w,h){
     const p=ctx.getImageData(x,y,w,h).data
     let sum=0
     for(let i=0;i<p.length;i+=4)sum+=.2126*p[i]+.7152*p[i+1]+.0722*p[i+2]
     return sum/(w*h)
    }
    // Count backlit detail separately from its dark surround. Lighting
    // the whole face (or an isolated specular pixel) cannot pass this.
    function display(x,y,w,h){
     const p=ctx.getImageData(x,y,w,h).data
     let ink=0,dark=0,light=0
     for(let i=0;i<p.length;i+=4){
      const r=p[i],g=p[i+1],b=p[i+2],v=.2126*r+.7152*g+.0722*b
      if(v<21)dark++
      if(r>100&&g>62&&r>1.2*g&&g>1.29*b){ink++;light+=v}
     }
     return {ink,dark,light:light/(ink||1)}
    }
    return {sky:mean(131,6,128,34),road:mean(153,77,114,13),
     dash:mean(239,115,75,22),dial:display(163,118,34,31),
     speed:display(197,126,12,16),ac:display(264,172,28,9)}
   }
   let seq=0,frame=0
   window.requestAnimationFrame=f=>{queue.set(++seq,f);return seq}
   window.cancelAnimationFrame=id=>queue.delete(id)
   window.present=async(n=1,metering=false)=>{
    await new Promise(ok=>paint(()=>paint(ok)))
    const samples=[]
    while(n--){
     const callbacks=[...queue.values()];queue.clear()
     const t=1000+1000*frame++/60
     for(const f of callbacks)f(t)
     if(metering)samples.push(readCabin())
    }
    await new Promise(ok=>paint(()=>paint(ok)))
    return {...testDrive.read(),samples}
   }
  })
}

async function verifyDesktop(baseUrl){
 const browser=await chromium.launch({executablePath:chromePath,args:['--enable-gpu','--use-angle=metal']})
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:2})
  const errors=[],warnings=[]
  page.on('pageerror',e=>{console.error('PAGEERROR:',e.message);errors.push('PAGEERROR: '+e.message)})
  page.on('console',m=>{
   const txt=m.text()
   console.log('BROWSER:',m.type(),txt.slice(0,300))
   if(m.type()==='error')errors.push('CONSOLE_ERR: '+txt.slice(0,600))
   else if(m.type()==='warning'&&/THREE\.WebGLProgram|GL_INVALID|Shader/i.test(txt))warnings.push(txt.slice(0,600))
  })
  page.on('requestfailed',r=>console.error('REQ_FAIL:',r.url(),r.failure()?.errorText))
  page.on('response',r=>{if(r.status()>=400){console.error('HTTP_ERR:',r.status(),r.url());errors.push(`HTTP ${r.status()} ${r.url()}`)}})

  await installClock(page)
  await page.goto(baseUrl+'#inspect')
  await page.waitForFunction(()=>document.body.dataset.ready==='1'||!document.querySelector('#startError').hidden,null,{timeout:35000,polling:50})
  assert.equal(await page.locator('#startError').isHidden(),true,'Start error shown: '+errors.join('; '))
  assert.deepEqual(errors,[],'Boot errors: '+errors.join('; '))
  assert.deepEqual(warnings,[],'Shader warnings: '+warnings.join('; '))

  // 1. Default Desktop Preset = Cinema (level 4, HD car > 950k tris, HDR HalfFloat, SSR=1, GTAO=1)
  const menuState=await page.evaluate(()=>testDrive.read())
  console.log('Desktop Cinema state:',{
   preset:menuState.controls.preset,
   level:menuState.render.level,
   hdr:menuState.render.hdr,
   ssr:menuState.render.ssr,
   gtao:menuState.render.gtao,
   sensor:menuState.render.sensor,
   triangles:Math.round(menuState.model.triangles),
   hd:menuState.model.hd,
   probeFrames:menuState.render.probe
  })
  assert.equal(menuState.controls.preset,'cinema')
  assert.equal(menuState.render.level,4)
  assert.equal(menuState.render.hdr,true)
  assert.equal(menuState.render.ssr,1)
  assert.equal(menuState.render.gtao,1)
  assert.equal(menuState.model.hd,true)
  assert(menuState.model.triangles>950000,`Expected >950k HD triangles, got ${menuState.model.triangles}`)
  await page.screenshot({path:path.join(outDir,'01-cinema-day-menu.jpg'),quality:93})

  // Controls finish back at the start line in the original exterior view.
  await checkControls(page,n=>page.evaluate(n=>present(n),n),outDir)
  await page.evaluate(()=>present(4))

  // Inspect 3/4 front-side glossy reflection angle in Day HDR
  await page.evaluate(()=>{testDrive.look(2.25,0.06,0.88)})
  await page.evaluate(()=>present(3))
  await page.screenshot({path:path.join(outDir,'02-cinema-day-reflections.jpg'),quality:93})

  // Reset camera & launch with full throttle long slide in Day HDR!
  await page.evaluate(()=>{testDrive.relocate(0)})
  await page.keyboard.down('KeyW')
  const slideState=await page.evaluate(()=>present(145))
  await page.keyboard.up('KeyW')
  console.log('Day slide check:',{speedKmh:+(slideState.speed*3.6).toFixed(1),slipDeg:+(slideState.slip*180/Math.PI).toFixed(1),snowParticles:slideState.snow.peak})
  assert(slideState.speed>8,'Car accelerated in slide')
  await page.screenshot({path:path.join(outDir,'03-cinema-day-slide.jpg'),quality:93})

  // Braking check (ruby HDR tail-lamps + packed snow SSR)
  await page.keyboard.down('KeyS')
  const brakeState=await page.evaluate(()=>present(18))
  await page.keyboard.up('KeyS')
  assert(brakeState.model.brakeLight>10,'HDR brake light active')

  // Cabin view (V) + Wipers (X) + Live HDR Mirrors in Day
  await page.keyboard.press('KeyV')
  await page.keyboard.press('KeyX')
  const cabinState=await page.evaluate(()=>present(16))
  assert.equal(cabinState.mode,3)
  assert(cabinState.model.mirrorFrames.some(c=>c>0),'HDR mirrors updated')
  await page.screenshot({path:path.join(outDir,'04-cinema-day-cabin.jpg'),quality:93})
  await page.keyboard.press('KeyX')

  // Biomechanical 1st-person driver head physics verification
  await page.evaluate(()=>{testDrive.relocate(0)})
  const idleA=(await page.evaluate(()=>present(8))).model.head
  const idleB=(await page.evaluate(()=>present(36))).model.head
  assert(idleA.offset[1]!==idleB.offset[1],'Idle breathing head micro-motion active')
  await page.keyboard.down('KeyW')
  const accelHead=(await page.evaluate(()=>present(28))).model.head
  await page.keyboard.down('KeyD')
  const turnHead=(await page.evaluate(()=>present(36))).model.head
  await page.keyboard.up('KeyD')
  await page.keyboard.up('KeyW')
  await page.keyboard.down('KeyS')
  const brakeHead=(await page.evaluate(()=>present(20))).model.head
  await page.keyboard.up('KeyS')
  console.log('1st-person head physics:',{accelHead,turnHead,brakeHead})
  assert(accelHead.offset[0]>0.015&&accelHead.angles[0]>0.012,`Expected backward surge on gas, got ${JSON.stringify(accelHead)}`)
  assert(Math.abs(turnHead.offset[2])>0.006&&Math.abs(turnHead.angles[2])>0.005,`Expected lateral sway/roll in turn, got ${JSON.stringify(turnHead)}`)
  assert(brakeHead.offset[0]<-0.018&&brakeHead.angles[0]<-0.015,`Expected forward lunge on brake, got ${JSON.stringify(brakeHead)}`)

  // Keep the driver's viewpoint across the light change. At rest the
  // mirrors refresh every 250 ms and must not remove the car's shadows.
  await page.evaluate(()=>testDrive.relocate(0))
  const {samples}=await page.evaluate(()=>present(20,true))
  const day=samples.at(-1)
  const flash=Math.max(...samples.slice(1).map((s,i)=>Math.abs(s.dash-samples[i].dash)))
  assert(flash<.8,`Dashboard flashed by ${flash} levels during mirror refresh`)
  await page.keyboard.press('KeyP')
  await page.click('#configure')
  await page.click('[data-lighting=night]')
  await page.click('#launch')
  const seated=await page.evaluate(()=>present(4,true))
  const night=seated.samples.at(-1)
  console.log('Cabin lighting (sRGB 0-255):',{day,night,flash})
  assert.equal(seated.mode,3)
  assert.equal(seated.controls.lighting,'night')
  assert(day.road>170&&day.road<222,'Day snow exposure')
  assert(night.sky<22&&night.dash<10&&night.dash<day.dash*.2,'Sky and unlit leather stay dark at night')
  assert(night.road>80&&night.road<day.road*.74,'Headlights reveal snow while retaining a night exposure')
  assert(night.dial.ink>28&&night.dial.dark>420,'Amber graduations on a dark tachometer face')
  assert(night.speed.ink>5&&night.ac.ink>7,'Speed and climate displays light up')
  for(const part of [night.dial,night.speed,night.ac])assert(part.light-night.dash>70,'Legible backlighting')
  await page.keyboard.press('KeyV')

  // Chalet Village Garlands (station 4481 -> 4520) + High Beam Volumetric Cones (H)
  await page.evaluate(()=>{testDrive.relocate(4510)})
  await page.keyboard.press('KeyH') // High beam!
  await page.evaluate(()=>present(6))
  // Wait out beamState toast fade
  await page.evaluate(()=>Promise.all(document.querySelector('#beamState').getAnimations().map(a=>a.finished)))
  await page.screenshot({path:path.join(outDir,'05-cinema-night-garlands.jpg'),quality:93})

  // Low/side angle on Night Volumetric Headlight Cones & Clearcoat Garland Reflections
  await page.evaluate(()=>{testDrive.look(2.32,0.05,0.92)})
  await page.evaluate(()=>present(4))
  await page.screenshot({path:path.join(outDir,'06-cinema-night-volumetric.jpg'),quality:93})

  // Real-time FPS benchmark over 90 live frames (unhooked rAF on separate clean load)
  const livePage=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:2})
  livePage.on('pageerror',e=>errors.push('LIVE_ERR: '+e.message))
  await livePage.goto(baseUrl)
  await livePage.waitForFunction(()=>document.body.dataset.ready==='1',null,{timeout:35000,polling:50})
  await livePage.click('#launch')
  await livePage.keyboard.down('KeyW')
  const fps=await livePage.evaluate(()=>new Promise(resolve=>{
   let count=0,t0=0
   function tick(t){
    if(!t0)t0=t
    else count++
    if(t-t0>=1500)resolve(count/((t-t0)/1000))
    else requestAnimationFrame(tick)
   }
   requestAnimationFrame(tick)
  }))
  await livePage.keyboard.up('KeyW')
  console.log(`Live Cinema HDR FPS (1280x720 @2x Retina): ${fps.toFixed(1)} FPS`)
  assert.deepEqual(errors,[],'Runtime errors: '+errors.join('; '))
  assert.deepEqual(warnings,[],'Runtime shader warnings: '+warnings.join('; '))
 }finally{
  await browser.close()
 }
}

async function verifyMobileTouch(baseUrl){
 const browser=await chromium.launch({executablePath:chromePath,args:['--enable-gpu','--use-angle=metal']})
 try{
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:844,height:390},deviceScaleFactor:2})
  const errors=[]
  page.on('pageerror',e=>errors.push('TOUCH_ERR: '+e.message))
  page.on('console',m=>{
   if(m.type()==='error'||/THREE\.WebGLProgram|GL_INVALID|Shader Error/i.test(m.text()))errors.push(m.text().slice(0,400))
  })
  page.on('response',r=>{if(r.status()>=400)errors.push(`HTTP ${r.status()} ${r.url()}`)})
  await installClock(page)
  await page.goto(baseUrl+'#inspect')
  await page.waitForFunction(()=>document.body.dataset.ready==='1'||!document.querySelector('#startError').hidden,null,{timeout:35000,polling:50})
  assert.equal(await page.locator('#startError').isHidden(),true,'Mobile error: '+errors.join('; '))
  const state=await page.evaluate(()=>testDrive.read())
  console.log('Mobile Touch state:',{preset:state.controls.preset,hd:state.model.hd,triangles:Math.round(state.model.triangles),hdr:state.render.hdr})
  assert.equal(state.controls.preset,'medium')
  assert.equal(state.model.hd,false,'Mobile touch uses fast 462k GLB by default')
  await checkControls(page,n=>page.evaluate(n=>present(n),n),outDir,true)
  // A shared night link may be opened by someone who normally drives
  // in daylight. The village preview must leave the starting grid intact.
  await page.goto(baseUrl+'?night#inspect')
  await page.waitForFunction(()=>document.body.dataset.ready==='1',null,{timeout:35000,polling:50})
  assert.equal(await page.locator('[data-lighting=night]').getAttribute('aria-pressed'),'true')
  assert.equal(await page.locator('#tape').getAttribute('aria-pressed'),'false')
  await page.tap('#launch')
  const seat=await page.evaluate(()=>present(4))
  assert.equal(seat.controls.lighting,'night')
  assert.equal(seat.mode,3)
  assert.equal(seat.road.d,0)
  await page.tap('#beam')
  await page.tap('#wipe')
  const nightDrive=await page.evaluate(()=>present(9))
  assert.equal(nightDrive.controls.beam,'high')
  assert(nightDrive.windshield.running)
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('snowdrive.preferences.v2')).lighting),'day')
  await page.tap('#seat')
  assert.equal((await page.evaluate(()=>present(2))).mode,0)
  console.log('Night link, touch lights, wipers and saved daylight preference passed')
  assert.deepEqual(errors,[])
 }finally{
  await browser.close()
 }
}

;(async()=>{
 const {server,port}=await startServer()
 const baseUrl=`http://127.0.0.1:${port}/snowdrive/`
 console.log('Serving dist at',baseUrl)
 try{
  await verifyDesktop(baseUrl)
  await verifyMobileTouch(baseUrl)
  console.log('ALL VERIFICATION CHECKS PASSED!')
 }finally{
  server.close()
 }
})()
