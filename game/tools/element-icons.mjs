// Build one small sheet from the same local library as the expedition models.
import { decode, read, hd } from '../../war3-resource-library/tools/assets.js'
import sharp from 'sharp'
import { writeFile } from 'node:fs/promises'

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
  'assassinsblade',
  'searingblade',
  'belt',
  'helmofvalor',
  'maskofdeath',
  'gemfragment',
  'pendantofmana',
  'enchantedgemstone',
  'glove',
  'firegauntlet',
  'stormhammer',
  'walloffire',
  'golemthunderclap',
  'starfall',
  'coldarrows',
]
const side = 76
const sheets = []
for (const [i, name] of names.entries()) {
  const path = hd + 'replaceabletextures/commandbuttons/btn' + name + '.dds'
  sheets.push({
    input: await decode(read(path)).resize(side, side).png().toBuffer(),
    left: (i % 8) * side,
    top: Math.floor(i / 8) * side,
  })
}
const file = await sharp({
  create: { width: 8 * side, height: 6 * side, channels: 3, background: '#071622' },
})
  .composite(sheets)
  .webp({ quality: 76 })
  .toBuffer()
await writeFile(new URL('../assets/relics.webp', import.meta.url), file)
console.log('Expedition sheet', file.length, 'bytes')
