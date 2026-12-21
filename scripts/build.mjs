import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import esbuild from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const dist = path.join(root, 'dist')

fs.rmSync(dist, {recursive: true, force: true})
fs.mkdirSync(path.join(dist, 'assets'), {recursive: true})

// Bundle JS application
await esbuild.build({
  entryPoints: [path.join(root, 'src/drive/main.js')],
  bundle: true,
  minify: true,
  sourcemap: false,
  format: 'esm',
  target: 'es2022',
  outfile: path.join(dist, 'assets/app.js')
})

// Copy static assets
const pubAssets = path.join(root, 'public/assets')
for (const file of fs.readdirSync(pubAssets)) {
  fs.copyFileSync(path.join(pubAssets, file), path.join(dist, 'assets', file))
}

// Assemble index.html (modular, zero base64 bloat, external assets)
const read = f => fs.readFileSync(path.join(root, f), 'utf8')
const license = fs.readFileSync(path.join(root, 'node_modules/three/LICENSE'), 'utf8')
const html = read('src/ui/page.html')
  .replace('THREE_LICENSE', license)
  .replace('GRID_STYLES', () => read('src/ui/grid.css'))
  .replace('PEDALS_STYLES', () => read('src/ui/pedals.css'))
  .replace('PEDALS_HTML', () => read('src/ui/pedals.html'))
  .replace('HANDWHEEL_HTML', () => read('src/ui/steering.html'))
  .replace('GRID_HTML', () => read('src/ui/grid.html'))

fs.writeFileSync(path.join(dist, 'index.html'), html)
fs.writeFileSync(path.join(dist, '.nojekyll'), '')
console.log('Built dist/ successfully.')
