// 两种模式共用装备索引，部分高清资源在经典库中没有同名文件。
import { createRequire } from 'node:module'
import { writeFile } from 'node:fs/promises'
import { decode, read, hd } from '../../war3-resource-library/tools/assets.js'
const sharp = createRequire(new URL('../../war3-resource-library/package.json', import.meta.url))('sharp')
const names = [
  'markoffire',
  'frostbolt',
  'lightningshield',
  'firerocks',
  'innerfire',
  'blizzard',
  'chainlightning',
  'frostarmor',
  'healingwave',
  'stormbolt',
  'thunderclap',
  'scrollofhaste',
  'defend',
  'scrollofprotection',
  'holybolt',
  'blink',
  'attack',
  'goldring',
  'mindstaff',
  'starwand',
  'staffofsanctuary',
  'steelarmor',
  'thoriumarmor',
  'arcanitearmor',
  'ringgreen',
  'ringpurple',
  'ringofthearchmagi',
  'boots',
  'bootsofspeed',
  'windwalkon',
  'clawsofattack',
  'envenomedspear',
  'searingblade',
  'belt',
  'helmofvalor',
  'maskofdeath',
  'gemfragment',
  'pendantofmana',
  'enchantedgemstone',
  'glove',
  'gauntletsofogrepower',
  'stormhammer',
  'walloffire',
  'golemthunderclap',
  'starfall',
  'coldarrows',
  'frostmourne',
  'improvedbows',
  'hammer',
  'vorpalblades',
  'orbofvenom',
  'orboffire',
  'orboffrost',
  'orboflightning',
  'orbofcorruption',
  'staffofpreservation',
  'scepterofmastery',
  'cloakofflames',
  'thornshield',
  'spellshieldamulet',
  'lionhorn',
  'alleriaflute',
  'guldanskull',
  'sobimask',
]
const aliases = {
  mindstaff: 'staffofnegation',
  ringofthearchmagi: 'ringlionhead',
  searingblade: 'arcanitemelee',
  gemfragment: 'gem',
}
for (const [mode, prefix, side] of [
  ['classic', '', 64],
  ['hd', hd, 128],
]) {
  const parts = []
  for (const [i, name] of names.entries()) {
    const source = mode === 'classic' ? aliases[name] || name : name
    const file = prefix + 'replaceabletextures/commandbuttons/btn' + source + '.dds'
    const input = await decode(read(file)).resize(side, side).png().toBuffer()
    parts.push({ input, left: (i % 8) * side, top: Math.floor(i / 8) * side })
  }
  const result = await sharp({
    create: { width: side * 8, height: side * 8, channels: 3, background: '#141910' },
  })
    .composite(parts)
    .webp({ quality: 93 })
    .toBuffer()
  await writeFile(
    new URL('../torch/art/' + (mode === 'classic' ? 'classic/' : '') + 'icons.webp', import.meta.url),
    result
  )
  console.log(mode, parts.length, result.length)
}
