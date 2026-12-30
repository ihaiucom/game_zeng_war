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
  ['sunderBlade', spell('Ahsb', 'sunderingblades'), 'stand', 160, 667, 667, 30],
  ['frostArmor', spell('ACfu', 'frostarmortarget'), 'stand', 200, 0, 2100, 40],
  ['chill', spell('AUfn', 'frostdamage'), 'stand', 200, 0, 1500, 30],
  ['slowCast', spell('Aslo', 'slowcaster'), 'birth', 200, 0, 600, 40],
  ['burn', spell('AEim', 'immolationdamage'), 'stand', 160, 420, 2100, 45],
  ['manaBurn', spell('Ambb', 'manaburntarget'), 'birth', 230, 0, 800, 30],
  ['feedback', spell('Afbk', 'spellbreakerattack'), 'birth', 230, 0, 2100, 30],
  ['thorns', spell('ANth', 'thornyshieldtargetchestleft'), 'birth', 240, 0, 334, 36],
  ['disease', spell('Aap1', 'plaguecloudtarget'), 'stand', 190, 666, 333, 40],
  ['plague', spell('Aap1', 'plaguecloudcaster'), 'stand', 210, 666, 333, 24],
  ['flameMark', spell('AHfs', 'flamestrikedamagetarget'), 'stand', 210, 450, 2100, 32],
  ['healingWave', spell('AOhw', 'healingwavetarget'), 'birth', 270, 0, 1833, 40],
  ['ward', units.find((u) => u.id === 'ohwd').model, 'stand', 220, 0, 1600, 30],
  ['tranquility', spell('AEtq', 'tranquility'), 'stand', 620, 0, 2066, 150],
  ['bladeShot', spell('AEfk', 'fanofknivesmissile'), 'birth - 1', 195, 0, 900, 30],
  ['webShot', spell('Aweb', 'webmissile'), 'stand', 195, 0, 1000, 30],
  ['netShot', spell('Aens', 'ensnaremissile'), 'stand - 1', 195, 0, 1150, 30],
  ['shrapnel', spell('Afsh', 'flyingmachineimpact'), 'birth', 210, 0, 866, 30],
  ['brilliance', spell('AHab', 'brilliance'), 'stand', 340, 0, 1267, 0],
  ['vampire', spell('AUav', 'vampiricaura'), 'stand', 340, 0, 1267, 0],
  ['trueshot', spell('AEar', 'trueshotaura'), 'stand', 340, 0, 1267, 0],
  ['impale', spell('AUim', 'impalehittarget'), 'birth', 330, 0, 1367, 0],
  ['immolate', spell('AEim', 'immolationtarget'), 'stand', 270, 0, 2100, 40],
  ['knives', spell('AEfk', 'fanofknivescaster'), 'birth - 1', 500, 0, 1600, 0],
  ['net', spell('Aens', 'ensnaretarget'), 'stand', 245, 0, 2000, 10],
  ['web', spell('Aweb', 'webtarget'), 'stand', 245, 0, 2000, 10],
  ['faerie', spell('Afae', 'faeriefiretarget'), 'stand', 195, 0, 1667, 30],
  ['shackle', spell('Amls', 'aerialshacklestarget'), 'stand', 240, 0, 2000, 20],
  ['slow', spell('Aslo', 'slowtarget'), 'stand', 210, 0, 1000, 30],
  ['taunt', spell('Atau', 'tauntcaster'), 'birth', 300, 0, 867, 0],
  ['curse', spell('Acrs', 'cursetarget'), 'stand', 240, 0, 900, 30],
  ['unholy', spell('Auhf', 'unholyfrenzytarget'), 'stand', 260, 0, 1000, 30],
  // 持续效果的起始段与循环段分开。提前运行一个循环，使首尾都有存活粒子。
  ['bloodlust', spell('Ablo', 'bloodlusttarget'), 'stand', 185, 667, 667, 43],
  ['bloodR', spell('Ablo', 'bloodlustspecial'), 'stand', 185, 667, 667, 43],
  ['bloodStart', spell('Ablo', 'bloodlusttarget'), 'birth', 185, 0, 667, 43],
  ['bloodStartR', spell('Ablo', 'bloodlustspecial'), 'birth', 185, 0, 667, 43],
  ['rageL', spell('Absk', 'headhunterweaponsleft'), 'stand - 2', 160, 500, 500, 40],
  ['rageR', spell('Absk', 'headhunterweaponsright'), 'stand - 2', 160, 500, 500, 40],
  ['command', spell('AOae', 'commandaura'), 'stand', 340, 0, 1267, 0],
  ['unholyAura', spell('AUau', 'unholyaura'), 'stand', 340, 0, 6667, 0],
  ['recipient', spell('AHab', 'generalauratarget'), 'stand', 340, 0, 2167, 0],
  ['link', spell('Aspl', 'spiritlinktarget'), 'stand', 200, 0, 1000, 48],
  ['linkZap', spell('Aspl', 'spiritlinkzaptarget'), 'stand', 200, 0, 1833, 48],
  ['sleep', spell('AUsl', 'sleeptarget'), 'stand', 195, 0, 1367, 80],
  ['daze', spell('AOws', 'thunderclaptarget'), 'stand', 190, 0, 2367, 75],
  ['dazeStart', spell('AOws', 'thunderclaptarget'), 'birth', 190, 0, 434, 75],
  ['clap', spell('AHtc', 'thunderclapcaster'), 'stand', 470, 0, 1300, 0],
  ['clapStart', spell('AHtc', 'stasistotemtarget'), 'birth', 190, 0, 434, 75],
  ['clapTarget', spell('AHtc', 'stasistotemtarget'), 'stand', 190, 0, 2367, 75],
  ['soul', spell('AUdc', 'deathcoilmissile'), 'birth', 220, 125, 640, 35, 260],
  ['coilBurst', spell('AUdc', 'deathcoilmissile'), 'death', 220, 0, 666, 35],
  ['coilHit', spell('AUdc', 'deathcoilspecialart'), 'stand', 320, 0, 4200, 35],
  ['moonfall', model('starfalltarget'), 'birth', 640, 0, 1750, 198],
  ['calm', spell('AEtq', 'tranquilitytarget'), 'stand', 264, 0, 1500, 50],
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
const missiles = {}
for (const key of 'esen Hamg Hblm hdhw hgry hmpr hmtm hsor ospw Ofar oshm nhrw Oshd odoc ohun otbk owyv Ekee Emoo edot edry ehpr ngna nhea Ulic uban ucry ufro ugar umtw unec nnsw nmsc nfsp'.split(
  ' '
)) {
  const file = weapon(key)
  const existing = effects.find((e) => e[1] === file)
  if (existing) {
    missiles[key] = existing[0]
    continue
  }
  const name = 'weapon' + key
  missiles[key] = name
  effects.push([
    name,
    file,
    { ucry: 'walk', ufro: 'birth', Oshd: 'stand -1' }[key] || 'stand',
    210,
    0,
    key === 'ufro' ? 500 : 720,
    20,
    260,
  ])
}
export { base, read, table, lib, files, effects, missiles, spell }
