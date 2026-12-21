import {rng} from './pass.mjs'
import {clamp} from './physics.mjs'
import {fire,peak,startTime,stopTime} from './ignition.mjs'

// One-shots for the starter pinion and the last revolutions on shutdown.
// The running engine oscillators follow the same tach as the instrument.
export function starterBuffer(ctx,start){
 const rate=24000,duration=start?startTime:stopTime
 const buffer=ctx.createBuffer(1,Math.ceil(rate*duration),rate)
 const data=buffer.getChannelData(0),random=rng(start?1948:1982)
 const tau=2*Math.PI
 let low=0,mid=0,whine=0,shaft=0,combustion=0
 for(let i=0;i<data.length;i++){
  const t=i/rate,n=2*random()-1
  low+=.034*(n-low);mid+=.37*(n-mid)
  const grit=mid-low,air=n-mid
  let value=0
  if(start){
   // Compression loads the electric motor six times per revolution.
   const spin=clamp((t-.055)/.085),load=Math.sin(shaft*6)
   const turns=spin*(3.86+.33*load+.27*Math.sin(39*t))
   shaft+=tau*turns/rate
   whine+=tau*(76+turns*119)/rate
   const teeth=.42+.58*(.5+.5*load)**3
   const engaged=spin*clamp((fire+.055-t)/.084)
   value=engaged*(teeth*(.067*Math.sin(whine)+.033*Math.sin(2.02*whine)+.13*grit)
          +.059*Math.sin(shaft*18)+.047*Math.sin(shaft*24)+.034*air)
   if(t>=fire){
    // A short uneven bark as both banks fire, then the exhaust settles.
    const u=t-fire
    const rise=clamp(u/(peak-fire)),fall=clamp((t-peak)/(startTime-peak))
    const rev=4+32*rise*rise*(3-2*rise)-21*fall*fall*(3-2*fall)
    combustion+=tau*rev/rate
    const bank=.5+.5*Math.cos(3*combustion+.29*Math.sin(7*combustion))
    const pulse=(.5+.5*Math.sin(6*combustion+.4*bank))**4
    const envelope=clamp(u/.037)*Math.exp(-u*2.74)*(1-fall*fall)
    value+=envelope*(.19*Math.sin(3*combustion)+(.12+.14*bank)*Math.sin(6*combustion)
     +(.27+.54*pulse)*(low*2.17+.48*grit)+.046*Math.sin(12*combustion))
   }
  }else{
   const spin=1-t/stopTime
   shaft+=tau*15*spin*spin/rate
   const last=(.5+.5*Math.cos(shaft*3))**5
   value+=Math.sin(Math.PI*t/stopTime)*spin*(last*(.38*grit+.91*low)+.07*Math.sin(6*shaft))
  }
  data[i]=value
 }
 // Spring click, solenoid impact and gear disengagement. Each excites
 // a resonant metal body plus a much shorter band of broadband noise.
 function knock(at,hz,amp,decay){
  const j=Math.round(at*rate)
  for(let i=j;i<Math.min(data.length,j+rate*decay*7);i++){
   const t=(i-j)/rate,a=t*tau*hz
   data[i]+=amp*Math.exp(-t/decay)*(.71*Math.sin(a)+.39*Math.sin(2.73*a)
    +Math.exp(-t*210)*(random()*2-1))
  }
 }
 knock(.004,702,.137,.009)
 knock(.031,408,.067,.013)
 if(start){
  knock(.054,161,.25,.034)
  knock(fire+.036,263,.126,.029)
 }else{
  knock(.155,115,.125,.049)
  knock(.326,91,.17,.044)
  knock(.45,132,.073,.027)
 }
 return buffer
}
