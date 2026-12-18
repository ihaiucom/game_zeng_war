import fs from 'node:fs'
import path from 'node:path'
import viewer from 'mdx-m3-viewer'
import sharp from 'sharp'

// The BLP decoder expects the web ImageData constructor.
if (!globalThis.ImageData)
  globalThis.ImageData = class {
    constructor(width, height) {
      this.width = width
      this.height = height
      this.data = new Uint8ClampedArray(width * height * 4)
    }
  }

const projectDir = path.resolve(import.meta.dirname, '..')
const repositories = path.resolve(projectDir, '../..')
export const root = path.resolve(process.env.WAR3_ROOT || path.join(repositories, 'zeng.mdx/zeng.mdx_war_res/war3.w3mod'))
export const mapsDir = path.resolve(process.env.WAR3_MAPS || path.join(repositories, 'ZengWar/GameWar3Map'))
export const out = path.resolve(process.env.WAR3_OUTPUT || path.join(projectDir, 'library'))
export const slash = (s) => s.replaceAll('\\', '/').toLowerCase()
export const hd = '_hd.w3mod/'
export const read = (file) => fs.readFileSync(path.join(root, file))
export const json = (value, pretty = false) =>
  JSON.stringify(value, (_, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v), pretty ? 2 : 0)
export function save(file, data) {
  const dest = path.join(out, file)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, data)
}

export function scan(folder, re, prefix = '', result = []) {
  for (const entry of fs.readdirSync(path.join(folder, prefix), { withFileTypes: true })) {
    const name = prefix + entry.name
    if (entry.isDirectory()) scan(folder, re, name + '/', result)
    else if (entry.isFile() && re.test(name)) result.push(name)
  }
  return result
}

// Versions 900 and 1000 share the material header. Older 900 layers
// omit five floats before the animation tracks (see Unity Layer.ReadMdx).
// Expand only short layouts, updating all three nested sizes.
function materialChunk(chunk) {
  const parts = [Buffer.from(chunk.subarray(0, 8))]
  const defaults = Buffer.alloc(20)
  for (const i of [0, 4, 8]) defaults.writeFloatLE(1, i)
  for (let pos = 8; pos < chunk.length;) {
    const end = pos + chunk.readUInt32LE(pos)
    if (end > chunk.length || end < pos + 100 || chunk.toString('ascii', pos + 92, pos + 96) !== 'LAYS')
      throw Error('Invalid MDX material')
    const header = Buffer.from(chunk.subarray(pos, pos + 100))
    parts.push(header)
    pos += 100
    let extra = 0
    for (let i = 0; i < header.readUInt32LE(96); i++) {
      const len = chunk.readUInt32LE(pos)
      if (pos + len > end || len < 32) throw Error('Invalid MDX layer')
      const layer = chunk.subarray(pos, pos + len)
      if (len === 32 || /^K[A-Z0-9]{3}$/.test(layer.toString('ascii', 32, 36))) {
        const start = Buffer.from(layer.subarray(0, 32))
        start.writeUInt32LE(len + 20)
        parts.push(start, defaults, layer.subarray(32))
        extra += 20
      } else parts.push(layer)
      pos += len
    }
    if (pos !== end) throw Error('MDX material size mismatch')
    header.writeUInt32LE(header.readUInt32LE() + extra)
  }
  const data = Buffer.concat(parts)
  data.writeUInt32LE(data.length - 8, 4)
  return data
}

export function normalize(bytes) {
  if (bytes.toString('ascii', 0, 4) !== 'MDLX' || bytes.readUInt32LE(12) !== 900) return bytes
  const parts = [bytes.subarray(0, 4)]
  for (let pos = 4; pos < bytes.length;) {
    const end = pos + 8 + bytes.readUInt32LE(pos + 4)
    if (end > bytes.length) throw Error('Truncated MDX')
    const chunk = bytes.subarray(pos, end)
    parts.push(chunk.toString('ascii', 0, 4) === 'MTLS' ? materialChunk(chunk) : chunk)
    pos = end
  }
  const data = Buffer.concat(parts)
  data.writeUInt32LE(1000, 12)
  return data
}

export function parseModel(bytes) {
  const model = new viewer.parsers.mdlx.Model()
  model.load(Uint8Array.from(normalize(bytes)))
  return model
}

export function decode(bytes) {
  const isDDS = bytes.toString('ascii', 0, 4) === 'DDS '
  const img = isDDS ? new viewer.parsers.dds.Image() : new viewer.parsers.blp.Image()
  const input = Uint8Array.from(bytes)
  // DXT blocks are exactly 4x4, even for an odd-sized shadow mask.
  // Decode at the storage stride, then crop to the declared dimensions.
  const sourceWidth = bytes.readUInt32LE(isDDS ? 16 : 12),
    sourceHeight = bytes.readUInt32LE(isDDS ? 12 : 16)
  if (isDDS) {
    const view = new DataView(input.buffer)
    view.setUint32(16, Math.ceil(sourceWidth / 4) * 4, true)
    view.setUint32(12, Math.ceil(sourceHeight / 4) * 4, true)
  }
  // DXGI BC1 sRGB has the same block encoding as DXT1.
  if (isDDS && bytes.toString('ascii', 84, 88) === 'DX10' && bytes.readUInt32LE(128) === 72) {
    input.set(Buffer.from('DXT1'), 84)
    input.copyWithin(128, 148)
  }
  img.load(input)
  const { width, height, data } = img.getMipmap(0)
  const crop = (image) =>
    width === sourceWidth && height === sourceHeight
      ? image
      : image.extract({ left: 0, top: 0, width: sourceWidth, height: sourceHeight })
  const channels = data.length / (width * height)
  if (channels === 2) {
    const rgb = Buffer.alloc(width * height * 3)
    for (let i = 0; i < width * height; i++) {
      const x = data[i * 2],
        y = data[i * 2 + 1]
      rgb[i * 3] = x
      rgb[i * 3 + 1] = y
      rgb[i * 3 + 2] = 127 + Math.sqrt(Math.max(0, 127 ** 2 - (x - 127) ** 2 - (y - 127) ** 2))
    }
    return crop(sharp(rgb, { raw: { width, height, channels: 3 } }))
  }
  return crop(sharp(data, { raw: { width, height, channels } }))
}
