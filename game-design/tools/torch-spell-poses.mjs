// 战斗与图鉴共用原模型的施法骨骼。动作独立于主包，按出场单位和清晰度加载。
import vm from 'node:vm'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { deflateSync } from 'node:zlib'
import { parseModel, read } from '../../war3-resource-library/tools/assets.js'
import { bake } from '../../game/tools/poses.mjs'
import { classic } from '../../game/tools/classic.mjs'
const root = new URL('../torch/art/', import.meta.url)
const patterns = {
  hfoo: /^stand defend/i,
  nwld: /^attack slam/i,
  nba2: /^attack slam/i,
  nsgb: /^attack slam/i,
  nmsc: /^spell(?!.*swim)/i,
  Hmkg: /^spell slam/i,
  Obla: /spin/i,
  ugar: /^morph$/i,
  Otch: /^spell slam/i,
  Ofar: /chain lightning/i,
  nggr: /spell slam/i,
  nogr: /attack slam/i,
  otau: /attack slam/i,
  hdhw: /stand channel/i,
  Ekee: /stand channel/i,
}
const fallback = /^spell( *-? *1)?$|^spell attack|^attack spell|^spell -wail/i
const scripts = await Promise.all(
  ['roster', 'factions'].map((k) => readFile(new URL('../' + k + '.js', root), 'utf8'))
)
const keys = vm.runInNewContext(scripts.join('\n') + '\n;[...castKeys]', {
  location: { search: '' },
  URLSearchParams,
})
let total = 0
for (const variant of ['classic', 'hd']) {
  const out = new URL('cast/' + variant + '/', root)
  await mkdir(out, { recursive: true })
  for (const k of keys) {
    if (process.argv[2] && k !== process.argv[2]) continue
    const src = await readFile(new URL('mesh/' + variant + '/' + k + '.js', root), 'utf8')
    const info = JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf('}') + 1))
    const sd = variant === 'classic' || info.classic
    const m = parseModel(read(info.file))
    const sequence = m.sequences.find((s) => (patterns[k] || fallback).test(s.name.trim()))
    if (!sequence) throw Error(k + ' 缺少动作')
    // 经典模型的骨骼组按待机时可见的网格顺序编号，不能改用施法时的显隐表。
    if (sd) {
      const stand = m.sequences.find((s) => s.name === info.clips.stand.source)
      for (const g of m.geosetAnimations) {
        const vis = g.animations.find((a) => a.name === 'KGAO')
        const i = vis?.frames.findIndex((n) => n === stand.interval[0])
        if (i >= 0) g.alpha = vis.values[i][0]
        g.animations = g.animations.filter((a) => a !== vis)
      }
    }
    m.sequences = [sequence]
    const { count, data, clips } = sd ? classic(m, 'spell') : bake(m, 'spell')
    if (count !== info.count || !data.every(Number.isFinite)) throw Error('骨骼不兼容 ' + variant + '/' + k)
    const { samples: steps, duration, source } = clips.stand
    const samples = Math.min(steps, 16)
    const frame = count * 16
    const floats = new Float32Array(samples * frame)
    for (let i = 0; i < samples; i++) {
      const start = Math.floor((i * steps) / samples) * frame
      for (let j = 0; j < frame; j++) floats[i * frame + j] = Math.round(data[start + j] * 4096) / 4096
    }
    if (!floats.some((v, i) => v !== floats[i % frame])) throw Error('动作没有位移 ' + k)
    const poses = deflateSync(Buffer.from(floats.buffer), { level: 9 }).toString('base64')
    const body = '(' + JSON.stringify({ count, samples, duration, source, poses }) + ')\n'
    await writeFile(new URL(k + '.js', out), body)
    total += body.length
    console.log(variant, k, source, count, samples, body.length)
  }
}
console.log(keys.length, '兵种，两个版本共', Math.ceil(total / 1024), 'KB')
