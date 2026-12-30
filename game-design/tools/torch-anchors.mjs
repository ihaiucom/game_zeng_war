// 按游戏蒙皮使用的同一段动画采样原 MDX 挂点，避免运行时读回 GPU 骨骼纹理。
import { readFile, readdir } from 'node:fs/promises'
import { parseModel, read } from '../../war3-resource-library/tools/assets.js'
import { bake } from '../../game/tools/poses.mjs'
const root = new URL('../torch/art/', import.meta.url)
async function data(path) {
  const s = await readFile(new URL(path, root), 'utf8')
  return JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1))
}
export async function anchors() {
  const out = {},
    weaponAxes = {}
  for (const variant of ['classic', 'hd']) {
    const spells = await readdir(new URL('cast/' + variant + '/', root))
    for (const name of await readdir(new URL('mesh/' + variant + '/', root))) {
      if (!name.endsWith('.js') || name === 'ugrm.js') continue
      const id = variant + '/' + name
      const info = await data('mesh/' + id)
      const m = parseModel(read(info.file))
      const sequences = m.sequences
      const find = (...tokens) =>
        m.attachments.find((node) => tokens.every((t) => node.name.toLowerCase().split(/[ -]+/).includes(t)))
      const slots = ['left', 'right'].map(
        (side) => (name === 'otbk.js' && find('weapon', side)) || find('hand', side) || find('weapon', side)
      )
      slots.push(find('overhead'), find('head'), find('chest'))
      const fallback = [
        [0, 0.26, 0.51],
        [0, -0.26, 0.51],
        [0, 0, 1],
        [0, 0, 0.82],
        [0, 0, 0.56],
      ]
      m.helpers.push(...m.attachments)
      const clips = { ...info.clips }
      if (spells.includes(name)) clips.spell = { ...(await data('cast/' + id)), offset: info.frameBytes / 64 }
      const length = Math.max(...Object.values(clips).map((c) => c.offset / info.count + c.samples))
      const raw = new Int8Array(length * 15)
      const axes = ['otbk.js', 'ohun.js'].includes(name) ? new Int8Array(length * 6) : null
      for (const [kind, clip] of Object.entries(clips)) {
        if (kind === 'death') continue
        const seq = sequences.find((s) => s.name === clip.source)
        if (!seq) throw Error(id + ' ' + clip.source)
        m.sequences = [seq]
        const posed = bake(m, 'anchor')
        for (let i = 0; i < clip.samples; i++) {
          const step = Math.floor((i * posed.clips.stand.samples) / clip.samples)
          for (const [j, node] of slots.entries()) {
            const base = (clip.offset / info.count + i) * 15 + j * 3
            for (let axis = 0; axis < 3; axis++) {
              let v = fallback[j][axis]
              if (node) {
                const [x, y, z] = m.pivotPoints[node.objectId]
                const n = 16 * (step * posed.count + node.objectId) + axis,
                  a = posed.data
                // 红色矛刃的长轴沿挂点的局部 X，随抓握和投掷一并转动。
                v =
                  (a[n] * x + a[n + 4] * y + a[n + 8] * z + a[n + 12] - (axis === 2 ? info.min[2] : 0)) /
                  info.size[2]
                if (axes && j < 2) {
                  let direction = a[n]
                  if (variant === 'hd' && name === 'otbk.js') {
                    // 高清版两矛的刃尖都沿绑定骨骼 +X 倾斜，左侧法术网格的刃尖则沿 -X。
                    const b = 16 * (step * posed.count + node.parentId) + axis
                    const along = (a[b] + (j ? 0.19 : -0.19) * a[b + 4] + 0.22 * a[b + 8]) / 1.04
                    direction = j ? along : -along
                    v += (along * (j ? 21 : 35)) / info.size[2]
                  }
                  axes[(clip.offset / info.count + i) * 6 + j * 3 + axis] = Math.max(
                    -127,
                    Math.min(127, Math.round(direction * 100))
                  )
                }
              }
              if (!Number.isFinite(v)) throw Error('挂点无效 ' + id)
              raw[base + axis] = Math.max(-127, Math.min(127, Math.round(64 * v)))
            }
          }
        }
      }
      out[id.slice(0, -3)] = Buffer.from(raw.buffer).toString('base64')
      if (axes) weaponAxes[id.slice(0, -3)] = Buffer.from(axes.buffer).toString('base64')
    }
  }
  return { anchors: out, weaponAxes }
}
