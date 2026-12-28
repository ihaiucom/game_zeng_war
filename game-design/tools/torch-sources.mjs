// 两条渲染路径使用同一份资源库映射。
import { createRequire } from 'node:module'
const lib = createRequire(new URL('../../war3-resource-library/package.json', import.meta.url))
const base = 'http://127.0.0.1:4173'
const read = async (path) => {
  const response = await fetch(base + path)
  if (!response.ok) throw Error(path + ' ' + response.status)
  return response
}
const table = async (key) => (await read('/table/' + key)).json()
const units = await table('units')
const skills = await table('skills')
function weapon(key) {
  return units.find((u) => u.id === key).attacks[0].model
}
function spell(id, stem) {
  const arts = skills.find((s) => s.id === id).levels[0].effects
  const file = arts.find((e) => e.file.endsWith('/' + stem + '.mdx'))?.file
  if (!file) throw Error(id + ' ' + stem)
  return file
}
const files = await table('models')
function model(stem) {
  return files.find((m) => m.file.startsWith('abilities/') && m.file.endsWith('/' + stem + '.mdx')).file
}

// 名称、模型、序列、相机视野、采样起点和时长(ms)、取景中心高度、飞行速度
const effects = [
  ['bloodlust', model('bloodlusttarget'), 'stand', 185, 0, 667, 43],
  ['soul', model('deathcoilmissile'), 'birth', 220, 125, 640, 35, 260],
  ['moonfall', model('starfalltarget'), 'birth', 640, 0, 1750, 198],
  ['calm', model('tranquilitytarget'), 'stand', 264, 0, 1500, 50],
  ['priest', weapon('hmpr'), 'stand', 180, 160, 630, 10, 280],
  ['sorceress', weapon('hsor'), 'stand', 180, 160, 630, 10, 280],
  ['spear', weapon('ohun'), 'stand', 170, 70, 720, 0, 170],
  ['arrow', weapon('nhea'), 'stand', 165, 50, 700, 0, 100],
  ['spark', weapon('nhrw'), 'stand', 190, 140, 650, 0, 300],
  ['fireball', weapon('nfsp'), 'stand', 230, 160, 620, 0, 300],
  ['bullet', model('gyrocoptermissile'), 'stand', 190, 80, 500, 0, 230],
  ['cleave', model('cleavedamagetarget'), 'birth', 196, 0, 500, 38],
  ['rock', model('stampedemissiledeath'), 'birth', 275, 0, 1350, 35],
  ['explosion', weapon('nfsp'), 'death', 260, 0, 950, 15],
  ['rifle', weapon('hrif'), 'birth', 180, 0, 600, 18],
  ['burst', weapon('hsor'), 'death', 160, 0, 500, 8],
  ['bolt', spell('AOcl', 'boltimpact'), 'stand', 220, 0, 750, 26],
  ['poison', spell('Aven', 'poisonstingtarget'), 'birth', 230, 0, 740, 46],
  ['guard', spell('Adef', 'defendcaster'), 'birth', 230, 0, 500, 45],
  ['shield', spell('AHds', 'divineshieldtarget'), 'birth', 250, 0, 900, 45],
  ['stomp', spell('AOws', 'warstompcaster'), 'stand', 510, 0, 1100, 35],
  ['charge', model('thunderclapcaster'), 'stand', 470, 0, 1100, 20],
  ['heal', spell('AHhb', 'holyboltspecialart'), 'birth', 398, 0, 1980, 144],
  ['bloom', spell('Ahea', 'healtarget'), 'birth', 260, 0, 1680, 55],
  ['renew', spell('Arej', 'rejuvenationtarget'), 'stand', 230, 0, 1450, 48],
  ['blizzard', spell('AHbz', 'blizzardtarget'), 'birth', 660, 0, 1650, 210],
  ['frost', spell('AUfn', 'frostnovatarget'), 'birth', 370, 0, 1300, 25],
  ['lava', spell('AHfs', 'flamestrike1'), 'birth', 630, 415, 1630, 166],
  ['level', model('levelupcaster'), 'stand', 475, 0, 1640, 130],
  ['flak', model('flaktarget'), 'birth', 215, 0, 700, 20],
  ['aura', spell('AHad', 'devotionaura'), 'stand', 340, 0, 1067, 0],
]
export { base, read, table, lib, files, effects }
