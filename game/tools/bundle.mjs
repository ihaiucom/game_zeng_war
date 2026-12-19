import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { zipSync } from 'fflate'
import { packVertices, packPoses } from '../src/view/3d/codec.js'

export function makeBundle(files, small) {
  // A falling archer's detached weapon can move more than 700 units.
  // Choose a uniform fixed-point scale for the full set of clips.
  const meta = JSON.parse(new TextDecoder().decode(files['pack.json']))
  meta.vertexFormat = 'packed26'
  meta.poseFormat = 'affine16'
  meta.translationScale = small ? 128 : 64
  if (files['poses.bin']) {
    const poses = files['poses.bin']
    const bones = new Float32Array(poses.buffer, poses.byteOffset, poses.byteLength / 4)
    let extent = 0
    for (let i = 12; i < bones.length; i += 16)
      extent = Math.max(extent, Math.abs(bones[i]), Math.abs(bones[i + 1]), Math.abs(bones[i + 2]))
    while (meta.translationScale > 1 && extent * meta.translationScale > 32767)
      meta.translationScale /= 2
  }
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
