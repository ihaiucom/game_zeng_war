import { games } from '../src/platform/catalog.js'
import { publishTorch } from '../../game-design/tools/torch-files.mjs'
import { build } from 'esbuild'
import { bundleAssets, publishBundle } from './bundle.mjs'
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)))
const dist = join(root, 'dist')

// Only include files used by the client. Never copy the project or asset directory wholesale.
export function runtimeFiles(pack) {
  const files = ['pack.json', 'vertices.bin', 'indices.bin', 'poses.bin']
  if (pack.materials.length < 4 || pack.icons.length < 4) throw Error('Incomplete 3D asset pack')
  for (const i of pack.materials.keys()) files.push('c' + i + '.webp', 'n' + i + '.webp')
  for (const i of pack.icons.keys()) files.push('icon' + i + '.webp')
  for (const key of Object.keys(pack.sounds)) {
    if (!/^[a-z0-9]+$/.test(key)) throw Error('Invalid sound name')
    files.push(key + '.flac')
  }
  return files
}

export async function buildSite() {
  const src = join(root, 'assets')
  const files = runtimeFiles(JSON.parse(readFileSync(join(src, 'pack.json'), 'utf8')))
  for (const name of files) {
    const file = join(src, name)
    if (!lstatSync(file).isFile() || realpathSync(file) !== file)
      throw Error('Expected a local asset: ' + name)
  }
  // 携炬远征保留独立页面的脚本顺序和按需请求的相对路径。
  const pages = [
    { page: 'index.html', entry: 'src/lobby.js', style: 'lobby.css' },
    ...games.filter((game) => !game.standalone),
  ]
  const result = await build({
    absWorkingDir: root,
    entryPoints: pages.flatMap((p) => [p.entry, p.style]),
    bundle: true,
    loader: { '.svg': 'dataurl' },
    external: ['./covers/*.webp', './assets/relics.webp', './assets/chess.webp'],
    splitting: true,
    minify: true,
    format: 'esm',
    target: 'es2022',
    outdir: dist,
    write: false,
    entryNames: '[name]-[hash]',
    chunkNames: '[name]-[hash]',
  })
  function entry(name, ext) {
    const file = result.outputFiles.find(
      (f) => basename(f.path).startsWith(name + '-') && f.path.endsWith(ext)
    )
    if (!file) throw Error('Missing entry: ' + name)
    return './' + basename(file.path)
  }

  // Rebuild only the marked output directory next to this project's package.json.
  const marker = join(dist, '.nojekyll')
  if (existsSync(dist)) {
    if (!lstatSync(dist).isDirectory() || realpathSync(dist) !== dist || !existsSync(marker))
      throw Error('Refusing to replace an unrecognized output folder: ' + dist)
    rmSync(dist, { recursive: true })
  }
  mkdirSync(join(dist, 'assets'), { recursive: true })
  writeFileSync(marker, '')
  await publishTorch(join(dist, 'torch'))
  for (const file of result.outputFiles) writeFileSync(file.path, file.contents)
  copyFileSync(join(src, 'relics.webp'), join(dist, 'assets', 'relics.webp'))
  copyFileSync(join(src, 'chess.webp'), join(dist, 'assets', 'chess.webp'))
  copyFileSync(join(src, 'chessfield.webp'), join(dist, 'assets', 'chessfield.webp'))
  for (const name of files) copyFileSync(join(src, name), join(dist, 'assets', name))
  copyFileSync(join(root, 'icon.svg'), join(dist, 'icon.svg'))
  const mobile = await bundleAssets(src, dist, files, true)
  const desktop = await bundleAssets(src, dist, files, false)
  mkdirSync(join(dist, 'covers'))
  for (const g of games) copyFileSync(join(root, 'covers', g.cover), join(dist, 'covers', g.cover))
  for (const p of pages) {
    const selected = p.bundles
      ? Object.fromEntries(
          Object.entries(p.bundles).map(([type, file]) => [
            type,
            publishBundle(dist, p.id + '-' + type, readFileSync(join(src, file))),
          ])
        )
      : { mobile, desktop }
    const packs = p.id ? " data-packs='" + JSON.stringify(selected) + "'" : ''
    const html = readFileSync(join(root, p.page), 'utf8')
      .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-solo' + packs + '>')
      .replace('./' + p.entry, entry(basename(p.entry, '.js'), '.js'))
      .replace('./' + p.style, entry(basename(p.style, '.css'), '.css'))
    if (!html.includes('data-solo') || html.includes('./src/') || html.includes('./' + p.style))
      throw Error('Unexpected HTML template ' + p.page)
    writeFileSync(join(dist, p.page), html)
  }
  console.log('Built game/dist with ' + files.length + ' runtime assets')
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await buildSite()
