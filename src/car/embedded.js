import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

// Stream compressed .glb.gz over HTTP/HTTPS with live progress reporting,
// decompressing natively via DecompressionStream('gzip').
export async function streamGzipBuffer(url, onProgress){
 const res=await fetch(url)
 if(!res.ok)throw new Error(`HTTP ${res.status} loading ${url}`)
 const total=Number(res.headers.get('content-length'))||0
 let stream=res.body
 if(stream&&total&&onProgress){
  let loaded=0
  const reader=stream.getReader()
  stream=new ReadableStream({
   async pull(controller){
    const {done,value}=await reader.read()
    if(done){controller.close();return}
    loaded+=value.byteLength
    onProgress(Math.min(1,loaded/total))
    controller.enqueue(value)
   }
  })
 }
 const bytes=new Uint8Array(await new Response(stream).arrayBuffer())
 if(bytes[0]===0x1f&&bytes[1]===0x8b){
  const gunzip=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return await new Response(gunzip).arrayBuffer()
 }
 return bytes.buffer
}

export async function loadCarModel(hd=true,onProgress){
 const primary=hd?'./assets/car-hd.glb.gz':'./assets/car-fast.glb.gz'
 let bytes
 try{
  bytes=await streamGzipBuffer(primary,onProgress)
 }catch(err){
  if(!hd)throw err
  bytes=await streamGzipBuffer('./assets/car-fast.glb.gz',onProgress)
 }
 return (await new GLTFLoader().parseAsync(bytes,'./assets/')).scene
}

export async function loadGlove(){
 const bytes=await streamGzipBuffer('./assets/glove.glb.gz')
 const {scene}=await new GLTFLoader().parseAsync(bytes,'./assets/')
 return scene.children[0].geometry
}
