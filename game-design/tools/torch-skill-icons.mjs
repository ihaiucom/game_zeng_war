// 从项目的 War Atlas 提取本作采用的技能图标，表序与战斗配置共用。
import { writeFile } from 'node:fs/promises'
import { lib, read, table } from './torch-sources.mjs'
import { endpoint } from '../../war3-resource-library/shared/catalog.js'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
const sharp = lib('sharp')
const names = vm.runInNewContext(
  ['roster', 'factions']
    .map((n) => readFileSync(new URL('../torch/' + n + '.js', import.meta.url), 'utf8'))
    .join('\n') + '\nspellIcons',
  { location: { search: '' }, URLSearchParams }
)
const skills = await table('skills')
const parts = []
const rows = Math.ceil(names.length / 8)
for (const [i, name] of names.entries()) {
  const skill = skills.find((s) => s.id === name)
  const source = ['Augf', 'Ahri', 'Aobs', 'Aemk'].includes(name)
    ? skill.icon.replace('passivebuttons/pasbtn', 'commandbuttons/btn')
    : skill.icon
  const png = await (await read(endpoint('png', source))).arrayBuffer()
  const input = await sharp(Buffer.from(png)).resize(64, 64).png().toBuffer()
  parts.push({ input, left: (i % 8) * 64, top: Math.floor(i / 8) * 64 })
}
const result = await sharp({ create: { width: 512, height: rows * 64, channels: 3, background: '#18120d' } })
  .composite(parts)
  .webp({ quality: 92 })
  .toBuffer()
await writeFile(new URL('../torch/art/spells.webp', import.meta.url), result)
console.log(parts.length, '个技能图标')
