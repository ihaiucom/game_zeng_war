'use strict'
// 每条路线由一个基础兵、两个进阶兵和各自的英雄构成。相同英雄可以来自两种进阶兵。
const factions = [
  {
    name: '人族',
    id: 'human',
    crest: 'armor',
    tag: '持盾反击 · 圣光续航',
    lines: [
      ['hfoo', 'hkni', 'hsor', 'Hpal', 'Hamg'],
      ['hrif', 'hmtm', 'hgry', 'Hmkg', 'Hmkg'],
      ['hmpr', 'hspt', 'hdhw', 'Hblm', 'Hamg'],
    ],
  },
  {
    name: '兽族',
    id: 'orc',
    crest: 'atk',
    tag: '前排压制 · 连锁爆发',
    lines: [
      ['ogru', 'otau', 'orai', 'Otch', 'Obla'],
      ['oshm', 'owyv', 'ospw', 'Ofar', 'Ofar'],
      ['odoc', 'nfsp', 'otbk', 'Oshd', 'Oshd'],
    ],
  },
  {
    name: '不死族',
    id: 'undead',
    crest: 'res',
    tag: '吸血缠斗 · 削甲围猎',
    lines: [
      ['ugho', 'uabo', 'ugar', 'Udre', 'Udre'],
      ['uske', 'ucry', 'umtw', 'Ucrl', 'Ucrl'],
      ['unec', 'uban', 'ufro', 'Udea', 'Ulic'],
    ],
  },
  {
    name: '暗夜精灵',
    id: 'night',
    crest: 'star',
    tag: '机动远射 · 林地恢复',
    lines: [
      ['esen', 'nssn', 'emtg', 'Ewar', 'Edem'],
      ['nhea', 'ehpr', 'nhrw', 'Emoo', 'Emoo'],
      ['edry', 'edoc', 'edot', 'Ekee', 'Ekee'],
    ],
  },
]
const armyRules = {
  // 技能说明、技能图标、效果资源、音效
  guard: [(n) => `为自己增加 ${n} 点护盾`, 12, 'guard', 'defend'],
  oath: [(n) => `全队各获得 ${n} 点护盾`, 22, 'shield', 'divineshield'],
  smash: [(n) => `额外造成 ${n} 点物理伤害，并击晕目标 0.8 秒`, 9, 'charge', 'stormbolt'],
  crush: [(n) => `对自身 1.6 格内的敌人造成 ${n} 点物理伤害并眩晕 0.6 秒`, 10, 'stomp', 'warstomp'],
  cleave: [(n) => `对目标周围 1.45 格内的敌人额外造成 ${n} 点物理伤害`, 41, 'flak', 'metalmediumchopflesh'],
  pierce: [(n) => `追加 ${n} 点无视护甲的伤害`, 16, 'rifle', 'arrowhit'],
  drain: [(n) => `追加 ${n} 点法术伤害，自己回复等量生命`, 35, 'poison', 'poisonarrowhit'],
  weaken: [(n) => `降低目标 ${n} 点护甲，本场持续，最低为 0`, 30, 'cleave', 'metalmediumsliceflesh'],
  bolt: [(n) => `闪电击中目标和最近的另一名敌人，各造成 ${n} 点法术伤害`, 6, 'bolt', 'lightningbolt'],
  frost: [(n) => `追加 ${n} 点法术伤害，冻结目标 1.2 秒`, 1, 'frost', 'frostnova'],
  blaze: [(n) => `在目标脚下点燃烈焰，1.5 格内敌人受到 ${n} 点法术伤害`, 42, 'lava', 'flamestrike'],
  cure: [(n) => `为生命比例最低的友军回复 ${n} 点生命`, 14, 'heal', 'holybolt'],
  grove: [(n) => `全体友军各回复 ${n} 点生命`, 8, 'bloom', 'heal'],
  tide: [
    (n) => `汲取全体敌人各 ${n} 点法术伤害，治疗最虚弱的友军 ${n * 2} 点`,
    2,
    'burst',
    'priestmissilehit',
  ],
  volley: [(n) => `对全体敌人各造成 ${n} 点物理伤害`, 44, 'rifle', 'arrowlaunch'],
}
// 职业与属性、技能名、触发攻击次数（0 为首击）、效果类型和强度、武器模板
const reinforcements = {
  hmtm: ['迫击炮组', '炮兵', '远攻', 635, 94, 16, 8, 4, '开花弹', 3, 'cleave', 130, 'hrif'],
  hgry: ['狮鹫骑士', '空骑', '远攻', 712, 103, 21, 18, 3, '雷锤', 2, 'bolt', 76, 'nhrw'],
  hspt: ['破法者', '魔卫', '先锋', 842, 81, 25, 44, 1, '法力屏障', 3, 'oath', 72, 'hfoo'],
  hdhw: ['龙鹰骑士', '空骑', '支援', 679, 84, 14, 31, 3, '日辉祝福', 2, 'cure', 198, 'hmpr'],
  Hpal: ['圣骑士', '圣盾领主', '先锋', 1290, 115, 41, 39, 1, '圣光誓约', 3, 'oath', 155, 'hkni'],
  Hamg: ['大法师', '奥术导师', '远攻', 876, 141, 17, 38, 3, '极寒星环', 2, 'frost', 156, 'hsor'],
  Hmkg: ['山丘之王', '山地重锤', '先锋', 1240, 125, 39, 21, 1, '雷霆重击', 3, 'crush', 212, 'hkni'],
  Hblm: ['血法师', '烈焰法师', '远攻', 862, 134, 17, 44, 3, '烈焰风暴', 3, 'blaze', 253, 'nfsp'],
  ogru: ['兽人步兵', '斧兵', '先锋', 582, 48, 14, 6, 1, '怒斧', 3, 'smash', 50, 'hfoo'],
  otau: ['牛头人', '重装战士', '先锋', 1030, 78, 29, 14, 1, '震荡践踏', 3, 'crush', 96, 'nogr'],
  orai: ['狼骑兵', '突袭骑兵', '先锋', 910, 93, 24, 11, 1, '狼牙破阵', 2, 'weaken', 9, 'hkni'],
  oshm: ['萨满', '雷术师', '远攻', 407, 63, 7, 16, 3, '闪电跃迁', 3, 'bolt', 48, 'nhrw'],
  owyv: ['驭风者', '空中猎手', '远攻', 638, 106, 13, 15, 4, '剧毒穿刺', 3, 'pierce', 139, 'ohun'],
  ospw: ['灵魂行者', '灵魂祭司', '支援', 718, 75, 19, 33, 3, '灵魂纽带', 3, 'oath', 92, 'hmpr'],
  odoc: ['巫医', '图腾师', '支援', 438, 44, 6, 18, 3, '疗愈图腾', 2, 'cure', 122, 'hmpr'],
  otbk: ['狂战士', '掷矛手', '远攻', 682, 113, 12, 15, 3, '贯甲飞矛', 2, 'pierce', 73, 'ohun'],
  Obla: ['剑圣', '疾风剑士', '先锋', 1130, 144, 30, 25, 1, '剑刃风暴', 2, 'cleave', 160, 'hkni'],
  Otch: ['牛头人酋长', '战阵统帅', '先锋', 1490, 114, 35, 26, 1, '先祖震地', 3, 'crush', 169, 'nogr'],
  Ofar: ['先知', '风暴先知', '远攻', 898, 143, 20, 31, 3, '狂雷双击', 2, 'bolt', 139, 'nhrw'],
  Oshd: ['暗影猎手', '巫毒祭司', '支援', 971, 114, 24, 34, 3, '巫毒之潮', 2, 'grove', 148, 'ohun'],
  ugho: ['食尸鬼', '撕咬者', '先锋', 502, 51, 9, 9, 1, '食腐', 2, 'drain', 45, 'nwld'],
  uabo: ['憎恶', '血肉壁垒', '先锋', 1115, 75, 20, 16, 1, '吞噬', 2, 'drain', 101, 'nogr'],
  ugar: ['石像鬼', '夜袭者', '远攻', 618, 102, 19, 18, 3, '暗夜俯击', 2, 'cleave', 74, 'hsor'],
  uske: ['骷髅战士', '白骨卫士', '先锋', 496, 47, 19, 5, 1, '骨甲', 0, 'guard', 161, 'hfoo'],
  ucry: ['地穴恶魔', '蛛网猎手', '远攻', 701, 104, 17, 16, 3, '腐蚀蛛网', 2, 'weaken', 10, 'ohun'],
  umtw: ['绞肉车', '攻城车', '远攻', 705, 96, 23, 6, 4, '瘟疫投石', 3, 'cleave', 138, 'hrif'],
  unec: ['通灵师', '亡语祭司', '支援', 432, 52, 6, 21, 3, '汲取生命', 3, 'tide', 32, 'hsor'],
  uban: ['女妖', '诅咒师', '支援', 690, 77, 11, 39, 3, '幽魂哀歌', 3, 'tide', 69, 'hmpr'],
  ufro: ['冰霜巨龙', '冰龙', '远攻', 810, 91, 22, 26, 3, '冰封吐息', 3, 'frost', 138, 'nhrw'],
  Udre: ['恐惧魔王', '吸血领主', '先锋', 1190, 127, 31, 28, 1, '血之契约', 2, 'drain', 184, 'nwld'],
  Udea: ['死亡骑士', '亡灵统帅', '先锋', 1350, 116, 38, 23, 1, '死亡缠绕', 2, 'cure', 236, 'hkni'],
  Ulic: ['巫妖', '寒冰领主', '远攻', 887, 143, 17, 42, 3, '冰霜新星', 2, 'frost', 167, 'nhrw'],
  Ucrl: ['地穴领主', '甲壳君王', '先锋', 1430, 105, 46, 22, 1, '穿刺地刺', 2, 'smash', 182, 'nogr'],
  esen: ['女猎手', '月刃卫士', '先锋', 560, 54, 16, 10, 1, '弹射月刃', 3, 'cleave', 56, 'hkni'],
  nssn: ['月刃刺客', '暗影刺客', '先锋', 842, 114, 21, 20, 1, '月影穿心', 2, 'pierce', 108, 'hfoo'],
  emtg: ['山岭巨人', '巨石守卫', '先锋', 1100, 70, 36, 14, 1, '岩石外壳', 3, 'guard', 195, 'nogr'],
  ehpr: ['角鹰骑士', '空中射手', '远攻', 651, 116, 14, 17, 4, '落星齐射', 3, 'volley', 61, 'nhea'],
  edry: ['树妖', '林间医者', '支援', 419, 52, 7, 24, 3, '春芽', 3, 'grove', 65, 'ohun'],
  edoc: ['利爪德鲁伊', '守林者', '先锋', 933, 83, 25, 21, 1, '回春术', 3, 'cure', 219, 'hfoo'],
  edot: ['猛禽德鲁伊', '风语者', '支援', 688, 88, 14, 31, 3, '风之庇护', 2, 'oath', 71, 'hmpr'],
  Emoo: ['月之女祭司', '月弓统帅', '远攻', 925, 146, 23, 33, 4, '群星坠落', 3, 'volley', 159, 'nhea'],
  Ekee: ['丛林守护者', '自然贤者', '支援', 987, 105, 28, 36, 3, '宁静', 2, 'grove', 158, 'hmpr'],
  Edem: ['恶魔猎手', '双刃猎手', '先锋', 1210, 141, 29, 39, 1, '献祭', 2, 'blaze', 146, 'hfoo'],
  Ewar: ['守望者', '暗影守卫', '先锋', 1100, 152, 33, 27, 1, '刀阵旋风', 2, 'cleave', 167, 'hfoo'],
}
for (const [
  key,
  [name, job, role, hp, atk, armor, res, range, skill, every, kind, power, weapon],
] of Object.entries(reinforcements)) {
  const [describe, icon, effect, sound] = armyRules[kind]
  const text = (every ? '每第 ' + every + ' 次攻击，' : '首击时，') + describe(power) + '。'
  roster[key] = {
    key,
    name,
    role,
    hp,
    atk,
    armor,
    res,
    range,
    icon,
    skill,
    text,
    job,
    weapon,
    rule: { every, kind, power, effect, sound },
  }
}
Object.assign(roster.nhea, { hp: 387, atk: 62, armor: 6, res: 8 })
const classicOnly = new Set(['ehpr', 'esen', 'emtg', 'edry', 'edoc', 'edot', 'Emoo', 'Ekee', 'Edem', 'Ewar'])
for (const f of factions) {
  f.members = [...new Set(f.lines.flat())]
  f.heroes = [...new Set(f.lines.flatMap((r) => r.slice(3)))]
  for (const [base, l, r, a, b] of f.lines) {
    for (const k of [base, l, r, a, b]) roster[k].race = f.name
    Object.assign(roster[base], { stars: 1, next: [l, r] })
    Object.assign(roster[l], { stars: 2, next: null, hero: a })
    Object.assign(roster[r], { stars: 2, next: null, hero: b })
    for (const h of [a, b]) Object.assign(roster[h], { stars: 3, next: null })
  }
}
const factionParam = new URLSearchParams(location.search).get('race')
let faction = factions.find((f) => f.id === factionParam) || factions[0]
function factionParty(start) {
  const base = faction.lines.map((row) => row[0])
  return newParty(start).map((u) => {
    const key = base[['hfoo', 'hrif', 'hmpr'].indexOf(u.key)]
    return { ...u, key, pos: u.pos === 13 && roster[key].range === 1 ? 1 : u.pos }
  })
}
