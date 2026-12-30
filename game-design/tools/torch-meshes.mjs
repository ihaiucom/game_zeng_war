// 从项目的 War3 模型包按单位拆出网格、蒙皮、姿势和材质，保留两个独立版本。
// 用按需脚本包兼容直接双击 index.html 的场景，无需在手机上解包整个资源库。
import { createRequire } from 'node:module'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { deflateSync } from 'node:zlib'
import { unpackVertices, unpackPoses } from '../../game/src/view/3d/codec.js'

const require = createRequire(new URL('../../game/package.json', import.meta.url))
const { unzipSync } = require('fflate')
import { meshes, cacheDir } from './torch-cast.mjs'
import { join } from 'node:path'
const expanded = process.argv.includes('--extra')
const units = expanded
  ? meshes
  : ['hfoo', 'hkni', 'hsor', 'nhea', 'hmpr', 'hrif', 'nfsp', 'nhrw', 'nwld', 'nogr', 'ohun', 'nggr']
const props = ['brazier', 'bush', 'grass', 'rock', 'crystal', 'flowers', 'column', 'banner', 'tree', 'arch']
const sharp = require('sharp')
for (const variant of expanded
  ? ['hd', 'classic']
  : process.argv.includes('--stage')
    ? ['stage']
    : ['classic', 'hd', 'stage']) {
  const scene = variant === 'stage'
  const keys = scene ? props : units
  const suffix = variant === 'classic' ? 'sd' : 'hd'
  const folder = new URL('../torch/art/mesh/' + variant + '/', import.meta.url)
  await mkdir(folder, { recursive: true })
  const files = unzipSync(
    await readFile(
      expanded
        ? join(cacheDir, 'chess' + suffix + '.bin')
        : new URL('../../game/assets/chess' + suffix + '.bin', import.meta.url)
    )
  )
  const pack = JSON.parse(new TextDecoder().decode(files['pack.json']))
  if (
    pack.variant !== (scene ? 'hd' : variant) ||
    pack.vertexFormat !== 'packed26' ||
    pack.poseFormat !== 'affine16'
  )
    throw Error('模型包格式不匹配')
  const vertices = new Float32Array(unpackVertices(files['vertices.bin']).buffer)
  const indices = new Uint32Array(
    files['indices.bin'].buffer,
    files['indices.bin'].byteOffset,
    files['indices.bin'].length / 4
  )
  const poses = unpackPoses(files['poses.bin'], pack.translationScale)
  for (const key of keys) {
    const { index, length, offset, count, clips, min, size, file } = pack.models[key]
    if (!scene && !/^death/i.test(clips.death.source)) throw Error('缺少死亡动作 ' + key)
    const faces = indices.subarray(index, index + length)
    let first = Infinity,
      last = 0
    for (const value of faces) {
      first = Math.min(first, value)
      last = Math.max(last, value)
    }
    const points = vertices.slice(21 * first, 21 * (last + 1)),
      layers = []
    for (let i = 20; i < points.length; i += 21) {
      const original = points[i]
      if (!layers.includes(original)) layers.push(original)
      points[i] = layers.indexOf(original)
    }
    if (last - first >= 65536) throw Error('索引超过 16 位 ' + key)
    const triangles = Uint16Array.from(faces, (i) => i - first)
    const n = Math.max(...Object.values(clips).map((c) => c.offset + count * c.samples))
    if (key === 'ugrm') {
      for (const name of ['attack', 'walk', 'death']) delete clips[name]
      clips.stand.samples = 1
    }
    const frames = poses.subarray(offset * 64, (offset + (key === 'ugrm' ? count : n)) * 64)
    const buf = Buffer.concat([Buffer.from(points.buffer), frames, Buffer.from(triangles.buffer)])
    const mesh = deflateSync(buf, { level: 9 }).toString('base64')
    const textures = []
    for (const index of layers) {
      const pair = []
      for (const t of ['c', 'n']) {
        let tex = Buffer.from(files[t + index + '.webp'])
        if (scene) tex = await sharp(tex).resize(256).webp({ quality: 90 }).toBuffer()
        pair.push(tex.toString('base64'))
      }
      textures.push(pair)
    }
    const object = {
      file,
      classic: pack.models[key].classic,
      length,
      vertexBytes: points.byteLength,
      frameBytes: frames.byteLength,
      count,
      clips,
      min,
      size,
      mesh,
      textures,
    }
    const output = `Torch3D.supply("${variant}/${key}",${JSON.stringify(object)})\n`
    await writeFile(new URL(key + '.js', folder), output)
    console.log(variant, key, length / 3, layers.length, Math.ceil(output.length / 1024) + ' KB')
  }
  if (scene)
    for (const name of ['court', 'moon', 'lava', 'frost', 'storm']) {
      const webp = await readFile(new URL('../../' + name + '.webp', folder))
      // 章节列表只显示上半幅地标，进入对应战场后再加载大图。
      const thumb = await sharp(webp).resize(360, 320, { position: 'top' }).webp({ quality: 79 }).toBuffer()
      await writeFile(new URL(name + '-thumb.webp', folder), thumb)
      await writeFile(
        new URL(name + '.js', folder),
        `Terrain.texture("${name}","data:image/webp;base64,${webp.toString('base64')}")\n`
      )
    }
}
