// 选中回应、战吼和攻击口令均使用各兵种的声音组，保留中文本地化及生物叫声。
import { writeFile, mkdir } from 'node:fs/promises'
const out = new URL('../torch/art/audio/', import.meta.url)
await mkdir(out, { recursive: true })
import { extras } from './torch-cast.mjs'
const keys = [
  'hfoo',
  'hkni',
  'hsor',
  'hrif',
  'nhea',
  'nhrw',
  'hmpr',
  'nfsp',
  'nogr',
  'nwld',
  'ohun',
  'nggr',
  ...extras,
]
const list = await fetch('http://127.0.0.1:4173/table/units').then((r) => r.json())
const {
  sounds: { clips },
} = await fetch('http://127.0.0.1:4173/table/mechanics').then((r) => r.json())
const selected = {}
for (const key of keys) {
  const { model, voice } = list.find((u) => u.id === key)
  const fallback = model.split('/').at(-1).replace('.mdx', '')
  const group = clips[voice + 'what'] ? voice : fallback
  const what = clips[group + 'what']
  const shout = clips[group + 'warcry']
  const attack = clips[group + 'yesattack']
  const lines = [...(shout?.files || []), ...(attack?.files || [])]
  if (!what?.files.length || !lines.length) throw Error('缺少单位语音 ' + key)
  for (const [kind, sources] of [
    ['what', what.files],
    ['cast', lines],
  ])
    for (const [i, file] of sources.entries()) {
      const response = await fetch('http://127.0.0.1:4173/sound/' + file)
      const data = Buffer.from(await response.arrayBuffer())
      if (!response.ok || data.toString('ascii', 0, 4) !== 'fLaC') throw Error(file)
      await writeFile(new URL(key + '-' + kind + i + '.flac', out), data)
    }
  selected[key] = { name: what.name, what: what.files.length, cast: lines.length, warcry: !!shout }
  console.log(key, what.name, what.files.length, lines.length, lines[0])
}
await writeFile(new URL('voices.js', out), 'const unitVoices=' + JSON.stringify(selected, null, 2) + '\n')
