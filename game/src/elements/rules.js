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
export const equipment = [
  ['赤曜杖', '普攻、法术与治疗 +20%', '✦'],
  ['磐石甲', '生命 +160，受到伤害 −8%', '⬟'],
  ['涌泉戒', '每秒回蓝 +3，法力上限 +20', '◈'],
  ['疾风靴', '攻速 +16%，移动速度 +12%', '➶'],
]
export const cost = (level) => 80 + level * 50
// index is the GPU terrain palette. Formation strings describe one repeating squad per pack.
export const stages = [
  {
    name: '翠苔林庭',
    index: 0,
    boss: '岩冠守卫',
    model: 'lord',
    warning: '震地时离开首领脚下的红圈',
    waves: ['001', '0110', '2010'],
    tint: [0.34, 1.65, 0.67],
  },
  {
    name: '焦火熔炉',
    index: 1,
    boss: '烬牙兽王',
    model: 'wolf',
    warning: '连续落火会追踪脚下，保持移动',
    waves: ['1120', '2103', '2121'],
    tint: [2.8, 0.32, 0.06],
  },
  {
    name: '沉潮水殿',
    index: 3,
    boss: '潮汐咒师',
    model: 'healer',
    warning: '优先击杀召唤的疗愈者，破坏回复',
    waves: ['3041', '4230', '3241'],
    tint: [0.14, 1.25, 2.5],
  },
  {
    name: '浮星高台',
    index: 6,
    boss: '逐雷将军',
    model: 'shield',
    warning: '斜向闪避十字雷击，留意影袭',
    waves: ['3521', '5543', '5231'],
    tint: [1.55, 0.62, 2.4],
  },
  {
    name: '日蚀圣坛',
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
export function bound(o) {
  const k = Math.max(1, area(o.x, o.y))
  o.x /= k
  o.y /= k
  return o
}
export function attributes(h) {
  const role = roles[h.role]
  const [staff, armor, mana, boots] = h.gear
  return {
    max: role.hp + armor * 160 + 65 * (h.level - 1),
    capacity: 110 + mana * 20,
    power: 1 + staff * 0.2 + (h.level - 1) * 0.18,
    reduce: 1 - armor * 0.08 - (h.role === 1 ? 0.2 : 0),
    speed: 175 * (1 + boots * 0.12),
    regen: 7 + mana * 3,
    gap: Math.round(role.gap / (1 + boots * 0.16) / (h.haste ? 1.4 : 1)),
  }
}
