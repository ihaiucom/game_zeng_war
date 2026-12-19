import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { zipSync } from 'fflate'
import { packVertices, packPoses } from '../src/view/3d/codec.js'

export function makeBundle(files, small) {
  // HD animations can exceed 256 world units of translation.
  const meta = JSON.parse(new TextDecoder().decode(files['pack.json']))
  meta.vertexFormat = 'packed26'
  meta.poseFormat = 'affine16'
  meta.translationScale = small ? 128 : 64
  const entries = {}
  for (const [name, bytes] of Object.entries(files)) {
    let data = bytes
    if (name === 'vertices.bin') data = packVertices(bytes)
    if (name === 'poses.bin') data = packPoses(bytes, meta.translationScale)
    if (name === 'pack.json') data = new TextEncoder().encode(JSON.stringify(meta))
    entries[name] = [data, { level: name.endsWith('.webp') ? 0 : 6, mtime: new Date(2020, 0, 1) }]
  }
  return zipSync(entries)
}

export function bundleAssets(src, dest, names, small) {
  const files = {}
  if (!small)
    for (const name of names) {
      if (name.endsWith('.flac') || name.startsWith('icon')) continue
      files[name] = readFileSync(join(src, name))
    }
  const data = small ? readFileSync(join(src, 'mobile.bin')) : makeBundle(files, false)
  return publishBundle(dest, small ? 'mobile' : 'desktop', data)
}

export function publishBundle(dest, label, data) {
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 16)
  const file = label + '-' + hash + '.bin'
  writeFileSync(join(dest, 'assets', file), data)
  console.log(file, data.length + ' bytes')
  return { file, bytes: data.length }
}
