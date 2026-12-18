import fs from 'node:fs'
import path from 'node:path'
import { normalize, read, root, scan, out, save, json, slash, decode } from './assets.js'
import viewer from 'mdx-m3-viewer'

export function modelInfo(model) {
  const sum = (field, n) => model.geosets.reduce((s, g) => s + g[field].length / n, 0)
  return {
    name: model.name,
    vertices: sum('vertices', 3),
    triangles: sum('faces', 3),
    bones: model.bones.length,
    meshes: model.geosets.length,
    particles: model.particleEmitters.length + model.particleEmitters2.length,
    ribbons: model.ribbonEmitters.length,
    popcorn: model.particleEmittersPopcorn.length,
    textures: model.textures.map((t) => t.path || '#' + t.replaceableId),
    sequences: model.sequences.map((s) => ({ name: s.name, interval: s.interval, extent: s.extent })),
    extent: model.extent,
  }
}

export function convertModels(files) {
  const issues = [],
    index = []
  for (const file of files) {
    try {
      const source = read(file)
      const data = normalize(source)
      const model = new viewer.parsers.mdlx.Model()
      model.load(Uint8Array.from(data))
      const dest = 'models/' + file
      save(dest, data)
      const meta = modelInfo(model)
      save(dest + '.json', json({ ...meta, version: source.readUInt32LE(12) }))
      index.push({
        file,
        fx: !!(meta.particles || meta.ribbons || meta.popcorn),
        clips: meta.sequences.length,
      })
    } catch (e) {
      issues.push({ file, error: e.message })
      index.push({ file, error: e.message })
    }
    if (index.length % 1000 === 0) console.log('MDX', index.length, '/', files.length)
  }
  save('models.json', json(index))
  save('model-errors.json', json(issues, true))
  console.log('MDX converted', files.length - issues.length, 'errors', issues.length)
}

export function textureIndex(files) {
  const result = [],
    formats = {}
  const header = Buffer.alloc(148)
  for (const file of files) {
    const fd = fs.openSync(path.join(root, file), 'r')
    try {
      header.fill(0)
      fs.readSync(fd, header)
    } finally {
      fs.closeSync(fd)
    }
    const dds = /\.dds$/i.test(file)
    let format = dds ? header.toString('ascii', 84, 88).replaceAll('\0', '') || 'RGB' : 'BLP'
    if (format === 'DX10') format += '-' + header.readUInt32LE(128)
    formats[format] = (formats[format] || 0) + 1
    result.push({
      file,
      width: header.readUInt32LE(dds ? 16 : 12),
      height: header.readUInt32LE(dds ? 12 : 16),
      format,
    })
  }
  save('textures.json', json(result))
  console.log('textures', formats)
}

export async function png(file, small = false) {
  const dest = (small ? 'thumbs/' : 'png/') + file + '.png'
  const full = path.join(out, dest)
  if (fs.existsSync(full) && fs.statSync(full).mtimeMs >= fs.statSync(path.join(root, file)).mtimeMs)
    return fs.promises.readFile(full)
  let image = decode(read(file))
  if (small) image = image.resize(128, 128, { fit: 'inside', withoutEnlargement: true })
  const bytes = await image.png({ compressionLevel: 3 }).toBuffer()
  save(dest, bytes)
  return bytes
}

export async function convertAssets(mode) {
  const files = scan(root, /\.(mdx|dds|blp)$/i)
  const textures = files.filter((f) => !f.toLowerCase().endsWith('.mdx'))
  textureIndex(textures)
  if (mode === 'png') {
    const errors = []
    for (const [index, file] of textures.entries()) {
      try {
        await png(file)
      } catch (e) {
        errors.push({ file, error: e.message })
      }
      if (index % 100 === 0) console.log('PNG', index, '/', textures.length)
    }
    save('png-errors.json', json(errors, true))
    console.log('PNG errors', errors.length)
  } else if (mode !== 'textures') convertModels(files.filter((f) => slash(f).endsWith('.mdx')))
}
