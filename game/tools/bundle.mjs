import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { zipSync } from 'fflate'
import { packVertices } from '../src/view/3d/codec.js'

export function makeBundle(files, small) {
  const entries = {}
  for (const [name, bytes] of Object.entries(files)) {
    const data = small && name === 'vertices.bin' ? packVertices(bytes) : bytes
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
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 16)
  const file = (small ? 'mobile-' : 'desktop-') + hash + '.bin'
  writeFileSync(join(dest, 'assets', file), data)
  console.log(file, data.length + ' bytes')
  return { file, bytes: data.length }
}
