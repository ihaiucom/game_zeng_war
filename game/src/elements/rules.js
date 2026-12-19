export const HZ = 20
export const field = { x: 460, y: 295 }
export const elements = [
  ['火', '#ff8851', '♨'],
  ['霜', '#5cdeff', '❄'],
  ['雷', '#c3a0ff', 'ϟ'],
  ['岩', '#f3bc74', '⬟'],
  ['光', '#ffe994', '✦'],
]
export const recipe = (a, b) => [a, b].sort().join('')
function spell(name, text, mana, seconds, glyph) {
  return { name, text, mana, cd: Math.round(seconds * HZ), glyph }
}
export const spells = {
  '00': spell('燎原', '轰击目标周围，灼烧 4 秒。', 20, 4, '♨'),
  '01': spell('熔霜', '击碎冰霜造成范围爆炸，对被冻结的目标伤害翻倍。', 24, 5, '✹'),
  '02': spell('雷火', '连击至多 5 个敌人并点燃。', 23, 5, 'ϟ'),
  '03': spell('坠星', '重击一片区域，击退普通敌人并打断首领蓄力。', 32, 10, '☄'),
  '04': spell('焰心', '灼烧敌人并治疗生命比例最低的队友。', 22, 5, '☀'),
  11: spell('冰牢', '冻结区域内的敌人，首领受到短暂定身。', 18, 5, '❄'),
  12: spell('极光', '连锁霜电并使至多 6 个目标易伤 4 秒。', 22, 6, '✧'),
  13: spell('冰壁', '给全队施加护盾，冻结自身周围的敌人。', 32, 10, '❖'),
  14: spell('净泉', '治疗最虚弱队友并为全队补充法力。', 21, 6, '♧'),
  22: spell('穿云', '强雷击穿护甲，对生命低于一半的敌人造成双倍伤害。', 18, 3, 'ϟ'),
  23: spell('撼地', '震击自身周围，打断首领蓄力，眩晕普通敌人。', 21, 7, '✸'),
  24: spell('迅光', '全队攻速提高 40%，持续 7 秒。', 26, 12, '➶'),
  33: spell('山誓', '获得强盾并嘲讽全场敌人 5 秒。', 20, 8, '⬟'),
  34: spell('庇护', '全队获得护盾并恢复少量生命。', 29, 9, '♜'),
  44: spell('晨曦', '立即恢复全队生命。', 30, 7, '✚'),
}
export const ultimates = [
  { name: '焚天', text: '火环爆发，灼烧周围敌人 5 秒。', radius: 257, effect: '00' },
  { name: '镇岳', text: '震击并打断领主，嘲讽敌人并为全队施加护盾。', radius: 202, effect: '23' },
  { name: '星佑', text: '为全队恢复生命，短暂无敌。', radius: 185, effect: '44' },
  { name: '霜雨', text: '冻结周围敌人，附加易伤 5 秒。', radius: 282, effect: '11' },
]
export const ultimateRank = (h) => (h.level >= 5 ? 2 : h.level >= 3 ? 1 : 0)
export const ultimateCD = (h) => (ultimateRank(h) === 2 ? 17 : 22) * HZ
export const roles = [
  {
    name: '烬法',
    job: '范围爆发',
    model: 'mage',
    icon: 2,
    hp: 520,
    reach: 265,
    atk: 29,
    gap: 16,
    deck: ['00', '01', '03'],
    tone: [2.4, 0.34, 0.12],
  },
  {
    name: '岩卫',
    job: '近战承伤',
    model: 'brute',
    icon: 6,
    hp: 950,
    reach: 94,
    atk: 44,
    gap: 19,
    deck: ['33', '23', '13'],
    tone: [1.9, 1.1, 0.25],
  },
  {
    name: '祈星',
    job: '治疗增益',
    model: 'priest',
    icon: 5,
    hp: 570,
    reach: 245,
    atk: 23,
    gap: 15,
    deck: ['04', '14', '44'],
    tone: [0.32, 2.1, 1.2],
  },
  {
    name: '风巡',
    job: '远程控制',
    model: 'bow',
    icon: 0,
    hp: 560,
    reach: 306,
    atk: 24,
    gap: 10,
    deck: ['12', '11', '22'],
    tone: [0.18, 1.27, 2.5],
  },
]
// Every vertical upgrade replaces its base item in the same inventory slot.
export const equipment = [
  ['法术', ['月芽杖', '耀星杖', '赤曜权杖'], '全能强度 +15%', '施法冷却再减 7%'],
  ['防御', ['石木盾', '精钢盾', '磐石壁垒'], '生命 +160 · 减伤 +6%', '减伤再加 5%'],
  ['法术', ['涌泉戒', '灵潮戒', '深海之眼'], '每秒回蓝 +3 · 法力 +20', '法术消耗降低 20%'],
  ['移动', ['旅人靴', '巡风靴', '逐风之翼'], '移速 +10% · 攻速 +8%', '闪避冷却缩短 25%'],
  ['攻击', ['利爪', '暗刃', '熔日长锋'], '普攻强度 +24%', '对半血以下目标普攻提高 35%'],
  ['防御', ['护身带', '战铠盔', '噬魂面甲'], '生命 +95 · 普攻吸血 +4%', '受治疗量增加 25%'],
  ['法术', ['星砂', '凝时坠', '永恒晶心'], '法术冷却缩短 6%', '治疗和护盾增强 20%'],
  ['攻击', ['拳套', '铁腕', '雷霆之锤'], '攻速 +15%', '每 4 次普攻溅射周围目标'],
]
export const cost = (n) => [80, 125, 175][n]
const orders = [
  [0, 2, 6, 3, 1, 7],
  [1, 5, 3, 7, 4, 0],
  [2, 6, 0, 1, 3, 5],
  [4, 7, 3, 5, 0, 1],
]
export const orderFor = (role) => orders[role]
export function recommended(h) {
  const eligible = (i) => i >= 0 && h.gear[i] < 3 && (h.gear[i] || h.slots.includes(-1))
  if (eligible(h.order)) return h.order
  const plan = [...orderFor(h.role), ...h.slots].filter(eligible)
  // Get three components early before completing core items.
  return plan.slice(0, 3).find((i) => !h.gear[i]) ?? plan[0] ?? -1
}
export const rankGate = (rank) => rank + 1
export const canRank = (h, i) => h.points > 0 && h.ranks[i] < 5 && h.level >= rankGate(h.ranks[i])
export const skillRank = (h, i) => h.ranks[i] - 1
export const spellCost = (h, id) => Math.ceil(spells[id].mana * (h.gear[2] === 3 ? 0.8 : 1))
export const cooldown = (h, i) =>
  Math.round(
    spells[h.deck[i]].cd *
      (1 - 0.06 * h.gear[6] - (h.gear[0] === 3 ? 0.07 : 0) - skillRank(h, i) * 0.03),
  )
export const radiusOf = (id) =>
  ({ '00': 117, '01': 132, '03': 148, 11: 130, 23: 162, 13: 147 })[id] || 55
export const aimType = (id) =>
  ['14', '24', '33', '34', '44', '23', '13'].includes(id)
    ? 'self'
    : ['00', '01', '03', '11'].includes(id)
      ? 'ground'
      : 'enemy'
// Extra human players outpace companions as their equipment and ultimates come online.
// coop is the health bonus per additional human, fixed at departure.
// Level, purchases and damage never feed back into enemy stats mid-fight.
export const encounters = [
  { coop: 0, hp: 1, damage: 1.5, bossHP: 4650, bossHit: 95, period: 105, warning: 36, rage: 36 },
  { coop: 0, hp: 1.46, damage: 2.03, bossHP: 7420, bossHit: 117, period: 98, warning: 34, rage: 36 },
  { coop: 0.046, hp: 1.9, damage: 2.76, bossHP: 10600, bossHit: 155, period: 92, warning: 32, rage: 39 },
  {
    coop: 0.069,
    hp: 2.64,
    damage: 3.82,
    bossHP: 15900,
    bossHit: 206,
    period: 85,
    warning: 30,
    rage: 37,
  },
  {
    coop: 0.083,
    hp: 3.42,
    damage: 4.68,
    bossHP: 21600,
    bossHit: 246,
    period: 80,
    warning: 28,
    rage: 35,
  },
]
export const rageTime = (w) => encounters[w.stage].rage - (w.hard ? 5 : 0)
// index is the GPU terrain palette. Formation strings describe one repeating squad per pack.
export const stages = [
  {
    name: '翠苔林庭',
    land: '双泉林道',
    hint: '泉眼每秒恢复生命',
    elite: '疾风狼王',
    trait: '号令群狼加速追击',
    champion: 1,
    pads: [
      [-230, -45, 60],
      [230, 45, 60],
    ],
    color: [0.13, 1.38, 0.64],
    index: 0,
    boss: '岩冠守卫',
    model: 'lord',
    warning: '震地时离开首领脚下的红圈',
    waves: ['001', '0110', '2010'],
    tint: [0.34, 1.65, 0.67],
  },
  {
    name: '焦火熔炉',
    land: '八角锻台',
    hint: '熔岩每秒灼伤敌我',
    elite: '熔甲先锋',
    trait: '高额减伤，半血破甲',
    champion: 2,
    pads: [
      [-190, 80, 58],
      [190, 80, 58],
      [0, -167, 54],
    ],
    color: [2.4, 0.41, 0.03],
    index: 1,
    boss: '烬牙兽王',
    model: 'wolf',
    warning: '连续落火会追踪脚下，保持移动',
    waves: ['1120', '2103', '2121'],
    tint: [2.8, 0.32, 0.06],
  },
  {
    name: '沉潮水殿',
    land: '潮汐双岛',
    hint: '引敌过浅滩使其减速',
    elite: '深潮祈师',
    trait: '大幅治疗附近友军',
    champion: 4,
    pads: [
      [-138, 0, 69],
      [138, 0, 69],
    ],
    color: [0.2, 1.25, 2.1],
    index: 3,
    boss: '潮汐咒师',
    model: 'healer',
    warning: '优先击杀召唤的疗愈者，破坏回复',
    waves: ['3041', '4230', '3241'],
    tint: [0.14, 1.25, 2.5],
  },
  {
    name: '浮星高台',
    land: '十字云桥',
    hint: '站上星阵获得攻速',
    elite: '跃影猎手',
    trait: '连续突进逼近后排',
    champion: 5,
    pads: [
      [-265, 0, 58],
      [265, 0, 58],
      [0, -192, 46],
      [0, 192, 46],
    ],
    color: [1.38, 0.58, 2.43],
    index: 6,
    boss: '逐雷将军',
    model: 'shield',
    warning: '斜向躲开十字雷，警惕二次落雷',
    waves: ['3521', '5543', '5231'],
    tint: [1.55, 0.62, 2.4],
  },
  {
    name: '日蚀圣坛',
    land: '五芒裂隙',
    hint: '阵中敌人更易受伤',
    elite: '蚀日祭司',
    trait: '远程追踪落火',
    champion: 3,
    pads: [
      [-211, -65, 65],
      [211, -65, 65],
      [0, 177, 61],
    ],
    color: [2.58, 0.19, 0.62],
    index: 8,
    boss: '蚀日魔像',
    model: 'lord',
    warning: '半血后加速施法，及时打断或闪避',
    waves: ['1543', '2541', '5324'],
    tint: [2.8, 0.16, 0.48],
  },
]
export const monsters = [
  ['骸兵', 'skeleton', 122, 58, 15, 46],
  ['猎狼', 'wolf', 93, 99, 13, 45],
  ['铁盾', 'shield', 190, 52, 17, 58],
  ['幽火', 'shade', 105, 59, 17, 190],
  ['疗愈者', 'healer', 116, 55, 12, 145],
  ['影袭', 'heavy', 170, 92, 22, 50],
]
export const home = [
  [-72, 45],
  [0, -62],
  [0, 106],
  [80, 36],
]
export const area = (x, y) => Math.hypot(x / field.x, y / field.y)
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
// Radial extents in normalized arena space. Combat, terrain, map preview and props share these.
export function extent(stage, a) {
  const x = Math.abs(Math.cos(a)),
    y = Math.abs(Math.sin(a))
  switch (stage) {
    case 0:
      return 0.952 + 0.032 * Math.cos(a * 4) + 0.016 * Math.sin(7 * a)
    case 1:
      return 0.92 / Math.max(x, y, (x + y) * Math.SQRT1_2)
    case 2:
      return 1 - 0.49 * Math.exp(-x * x * 4.8)
    case 3:
      return Math.min(0.98, 0.38 / Math.max(0.001, Math.min(x, y)))
    case 4:
      return 0.87 + 0.13 * Math.cos(5 * a + Math.PI / 2)
    default:
      return 1
  }
}
export function edge(stage, a, k = 1) {
  const r = extent(stage, a) * k
  return { x: Math.cos(a) * field.x * r, y: Math.sin(a) * field.y * r }
}
export function ratio(stage, x, y) {
  return area(x, y) / extent(stage, Math.atan2(y / field.y, x / field.x))
}
export function bound(o, stage) {
  const k = Math.max(1, ratio(stage, o.x, o.y))
  o.x /= k
  o.y /= k
  return o
}
export function onPad(stage, u) {
  return stages[stage].pads.some(([x, y, r]) => (x - u.x) ** 2 + (y - u.y) ** 2 <= r * r)
}
export function attributes(h) {
  const role = roles[h.role]
  const [staff, armor, mana, boots, blade, helm, gem, gloves] = h.gear
  const power = 1 + staff * 0.15 + (h.level - 1) * 0.19
  return {
    max: role.hp + armor * 160 + helm * 95 + 94 * (h.level - 1),
    capacity: 110 + mana * 20,
    power,
    basic: power * (1 + 0.24 * blade),
    reduce: 1 - armor * 0.06 - (armor === 3 ? 0.05 : 0) - (h.role === 1 ? 0.2 : 0),
    speed: 175 * (1 + boots * 0.1),
    regen: 7 + mana * 3,
    gap: Math.max(4, Math.round(role.gap / (1 + boots * 0.08 + gloves * 0.15) / (h.haste ? 1.4 : 1))),
    support: gem === 3 ? 1.2 : 1,
    dash: boots === 3 ? 48 : 64,
  }
}
