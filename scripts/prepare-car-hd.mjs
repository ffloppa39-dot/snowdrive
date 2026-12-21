// Build Cinema HD Ferrari 812 GLB from the studio model with Snowdrive's exact
// nose/tail overhang calibration, preserving smooth high-density bodywork curvature
// for 16-bit HDR & 1024px reflection probes, plus fast-boot mobile GLB.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import {fileURLToPath} from 'node:url'
import {MeshoptSimplifier as opt} from '../../work/node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js'

await opt.ready
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const workspaceRoot = path.resolve(repoRoot, '..')
const assetsDir = path.join(repoRoot, 'public/assets')
fs.mkdirSync(assetsDir, {recursive: true})

// 1. Fast-boot / mobile mesh (from calibrated Ferrari-812-game.glb)
const fastRaw = fs.readFileSync(path.join(workspaceRoot, 'Ferrari-812-game.glb'))
const fastGz = zlib.gzipSync(fastRaw, {level: 9})
fs.writeFileSync(path.join(assetsDir, 'car-fast.glb.gz'), fastGz)
console.log(`car-fast.glb.gz: ${(fastRaw.length / 1e6).toFixed(2)} MB raw -> ${(fastGz.length / 1e6).toFixed(2)} MB gz`)

// 2. Cinema HD mesh (from studio Ferrari-812.glb with Snowdrive overhang)
const b = fs.readFileSync(path.join(workspaceRoot, 'Ferrari-812.glb'))
const end = 20 + b.readUInt32LE(12)
const orig = JSON.parse(b.subarray(20, end))
const g = structuredClone(orig)
const chunks = []
g.accessors = []
g.bufferViews = []

const components = {VEC4: 4, VEC3: 3, VEC2: 2, SCALAR: 1}
const types = {5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array}
let total = 0, bytes = 0

function read(i) {
  const a = orig.accessors[i], v = orig.bufferViews[a.bufferView]
  if (v.byteStride || a.sparse || !components[a.type] || !types[a.componentType])
    throw Error('Unexpected glTF layout ' + i)
  return new types[a.componentType](
    b.buffer,
    b.byteOffset + end + 8 + (v.byteOffset || 0) + (a.byteOffset || 0),
    a.count * components[a.type]
  )
}
function append(view, arr) {
  const v = {...view, byteOffset: bytes, byteLength: arr.byteLength}
  const part = Buffer.alloc((arr.byteLength + 3) & ~3)
  part.set(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength))
  chunks.push(part)
  bytes += part.length
  return g.bufferViews.push(v) - 1
}
function write(i, arr) {
  const a = {...orig.accessors[i]}, size = components[a.type]
  a.bufferView = append(orig.bufferViews[a.bufferView], arr)
  delete a.byteOffset
  if (arr instanceof Uint16Array) a.componentType = 5123
  a.count = arr.length / size
  if (a.min) {
    a.min = new Array(size).fill(Infinity)
    a.max = a.min.map(() => -Infinity)
    arr.forEach((n, j) => {
      const k = j % size
      a.min[k] = Math.min(a.min[k], n)
      a.max[k] = Math.max(a.max[k], n)
    })
  }
  return g.accessors.push(a) - 1
}

// High-density Cinema profile: 3.5x denser Nero clearcoat & glass curvature than compact game GLB
function density(name, mat) {
  if (['DialFace', 'InfoL', 'InfoR', 'GearFace', 'Plate', 'Mirror', 'Needle', 'HeadlampGlass', 'Optic', 'LED', 'Filament', 'Day'].includes(mat)) return 1
  if (name === 'Body') return ({
    Nero: 0.64, Glass: 0.58, Backlight: 0.62, Tint: 0.62, Chrome: 0.85, Cavallino: 0.9,
    Grille: 0.72, Exhaust: 0.75, Nickel: 0.65, StopLight: 0.7, Crystal: 0.82, Reflector: 0.78
  }[mat] ?? 0.52)
  if (name.startsWith('Wheel')) return ({
    Alloy: 0.88, Rotor: 0.92, Chrome: 0.85, Cavallino: 0.9, Groove: 0.76, Rubber: 0.56
  }[mat] ?? 0.64)
  if (name.startsWith('Caliper')) return mat === 'Caliper' ? 0.82 : 0.62
  if (name === 'Cabin') return ({
    Weave: 0.65, Perforated: 0.72, Satin: 0.65, Glyph: 0.78, Alcantara: 0.52, Hide: 0.52, Screen: 0.8
  }[mat] ?? 0.48)
  if (name === 'SteeringWheel') return 0.85
  return 0.88
}

const bodyExtent = 2.3285
function overhang(x) {
  const start = x < 0 ? 1.715 : 1.878
  const t = Math.max(0, Math.min(1, (Math.abs(x) - start) / (bodyExtent - start)))
  return x + (x < 0 ? -0.035 : 0.020) * t * t * (3 - 2 * t)
}

for (const mesh of g.meshes) {
  let count = 0
  for (const p of mesh.primitives) {
    const {POSITION: P, NORMAL: N, TEXCOORD_0: U} = p.attributes
    const ind = read(p.indices), pos = read(P).slice()
    let norm = read(N)
    const material = g.materials[p.material], mat = material.name
    const texture = material.pbrMetallicRoughness?.baseColorTexture !== undefined
    if (!texture) delete p.attributes.TEXCOORD_0
    if (mesh.name === 'Body') {
      const normal = norm.slice()
      for (let j = 0; j < pos.length; j += 3) {
        const x = pos[j], slope = (overhang(x + 0.0001) - overhang(x - 0.0001)) / 0.0002
        pos[j] = overhang(x)
        if (Math.abs(slope - 1) < 1e-7) continue
        const nx = norm[j] / slope, ny = norm[j + 1], nz = norm[j + 2]
        const scale = 1 / (Math.hypot(nx, ny, nz) || 1)
        normal[j] = nx * scale
        normal[j + 1] = ny * scale
        normal[j + 2] = nz * scale
      }
      norm = normal
    }
    const ratio = density(mesh.name, mat)
    const target = Math.max(12, Math.floor((ind.length / 3) * ratio) * 3)
    let reduced = ind.slice()
    if (target < ind.length) {
      const attributes = texture ? new Float32Array((pos.length / 3) * 5) : norm
      const weights = [0.003, 0.003, 0.003]
      if (texture) {
        const tex = read(U)
        for (let i = 0; i < pos.length / 3; i++) {
          attributes.set(norm.subarray(i * 3, i * 3 + 3), 5 * i)
          attributes.set(tex.subarray(i * 2, i * 2 + 2), 5 * i + 3)
        }
        weights.push(0.0004, 0.0004)
      }
      const flags = ['Permissive', 'ErrorAbsolute']
      const drill = mesh.name.startsWith('Wheel') && ['Rotor', 'Hub', 'Groove', 'Rubber'].includes(mat)
      if (drill || ['Nero', 'Glass', 'Backlight', 'Tint', 'HeadlampGlass', 'Optic'].includes(mat)) flags.push('LockBorder')
      const lock = new Uint8Array(pos.length / 3)
      if (mat === 'Nero' || mat === 'Rubber') {
        for (let i = 0; i < lock.length; i++) {
          const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
          if (mat === 'Nero'
            ? (x < -2.36347 || x > 2.34847 || y > 1.27598 || (y < 0.81 && Math.abs(z) > 0.98548))
            : y < -((mesh.name.startsWith('Wheel_F') ? 0.35025 : 0.36425) - 0.00004)) lock[i] = 1
        }
      }
      ;[reduced] = opt.simplifyWithAttributes(ind, pos, 3, attributes, weights.length, weights, lock, target, 0.0009, flags)
    }
    if (reduced.length < Math.min(target * 0.5, ind.length)) reduced = ind.slice()
    count += reduced.length / 3
    const [remap, n] = opt.compactMesh(reduced)
    for (const [semantic, id] of Object.entries(p.attributes)) {
      const src = semantic === 'POSITION' ? pos : semantic === 'NORMAL' ? norm : read(id)
      const size = components[orig.accessors[id].type], out = new src.constructor(n * size)
      remap.forEach((dst, j) => {
        if (dst < n) for (let k = 0; k < size; k++) out[dst * size + k] = src[j * size + k]
      })
      p.attributes[semantic] = write(id, out)
    }
    p.indices = write(p.indices, n < 65535 ? new Uint16Array(reduced) : reduced)
  }
  total += count
}
for (const image of g.images || []) {
  const v = orig.bufferViews[image.bufferView], base = end + 8 + (v.byteOffset || 0)
  image.bufferView = append(v, b.subarray(base, base + v.byteLength))
}
g.buffers[0].byteLength = bytes
const s = JSON.stringify(g), json = Buffer.from(s.padEnd((s.length + 3) & ~3))
const header = new Uint32Array([0x46546c67, 2, 28 + json.length + bytes, json.length, 0x4e4f534a])
const hdRaw = Buffer.concat([Buffer.from(header.buffer), json, Buffer.from(new Uint32Array([bytes, 0x004e4942]).buffer), ...chunks])
const hdGz = zlib.gzipSync(hdRaw, {level: 9})
fs.writeFileSync(path.join(assetsDir, 'car-hd.glb.gz'), hdGz)
console.log(`car-hd.glb.gz: ${total} triangles, ${(hdRaw.length / 1e6).toFixed(2)} MB raw -> ${(hdGz.length / 1e6).toFixed(2)} MB gz`)
