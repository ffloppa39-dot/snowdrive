import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import esbuild from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const dist = path.join(root, 'dist')

fs.rmSync(dist, {recursive: true, force: true})
fs.mkdirSync(path.join(dist, 'assets'), {recursive: true})

const offline = process.argv.includes('--offline')
const tag = bytes => createHash('sha256').update(bytes).digest('hex').slice(0, 12)
const result = await esbuild.build({
  entryPoints: [path.join(root, 'src/drive/main.js')],
  bundle: true,
  minify: true,
  sourcemap: false,
  format: 'esm',
  target: 'es2022',
  write: false
})

// Cached scripts and textures must agree on the atlas layout. Use a
// separate version per asset so a lighting tweak keeps the cached cars.
const pubAssets = path.join(root, 'public/assets')
const versions = new Map()
for (const file of fs.readdirSync(pubAssets)) {
  versions.set(file, tag(fs.readFileSync(path.join(pubAssets, file))))
  fs.copyFileSync(path.join(pubAssets, file), path.join(dist, 'assets', file))
}
const source = result.outputFiles[0].text
const assetRef = /"\.\/assets\/([\w.-]+)"/g
const bundle = source.replace(assetRef, (_, file) => {
  if (!versions.has(file)) throw new Error('Missing asset ' + file)
  return JSON.stringify('./assets/' + file + '?v=' + versions.get(file))
})
fs.writeFileSync(path.join(dist, 'assets/app.js'), bundle)

// Assemble index.html (modular, zero base64 bloat, external assets)
const read = f => fs.readFileSync(path.join(root, f), 'utf8')
const license = fs.readFileSync(path.join(root, 'node_modules/three/LICENSE'), 'utf8')
const page = read('src/ui/page.html')
  .replace('THREE_LICENSE', license)
  .replace('GRID_STYLES', () => read('src/ui/grid.css'))
  .replace('PEDALS_STYLES', () => read('src/ui/pedals.css'))
  .replace('PEDALS_HTML', () => read('src/ui/pedals.html'))
  .replace('HANDWHEEL_HTML', () => read('src/ui/steering.html'))
  .replace('GRID_HTML', () => read('src/ui/grid.html'))

const entry = '<script type="module" src="./assets/app.js?v=' + tag(bundle) + '"></script>'
fs.writeFileSync(path.join(dist, 'index.html'), page.replace('GAME_SCRIPT', entry))
fs.writeFileSync(path.join(dist, '.nojekyll'), '')
console.log('Built dist/ successfully.')

// Optional single-file copy, kept outside the Pages artifact. Reuse
// the exact production module, embedding each resource only once.
if (offline) {
  const assets = {}
  const types = {webp:'image/webp', jpg:'image/jpeg', png:'image/png', gz:'application/octet-stream'}
  const inline = source.replace(assetRef, (_, file) => {
    const type = types[file.split('.').pop()]
    if (!type) throw new Error('Unsupported offline asset ' + file)
    assets[file] ??= 'data:' + type + ';base64,' + fs.readFileSync(path.join(pubAssets,file)).toString('base64')
    return 'snowdriveAssets[' + JSON.stringify(file) + ']'
  })
  // GLTFLoader also takes a bare base directory for its embedded buffers.
  if (/<\/script/i.test(inline) || /\.\/assets\/[\w.-]/.test(inline)) throw new Error('Unexpected inline module contents')
  const script = '<script type="module">\nconst snowdriveAssets=' + JSON.stringify(assets) + ';\n' + inline + '\n</script>'
  const output = path.join(root, 'qa-out/Snowdrive-night.html')
  fs.mkdirSync(path.dirname(output), {recursive:true})
  fs.writeFileSync(output, page.replace('<html lang="ru">', '<html lang="ru" data-night>').replace('GAME_SCRIPT', () => script))
  console.log('Built', output)
}
