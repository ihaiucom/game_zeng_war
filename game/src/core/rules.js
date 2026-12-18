export const HZ = 20,
  CAP = 512,
  SPELL = HZ * 32
export const towers = [
  {
    name: '冰弓',
    title: '凛冬箭',
    desc: '命中减速，叠满 5 层冻结 2 秒',
    cost: 70,
    damage: 15,
    gap: 15,
    range: 184,
    color: '#65dcff',
  },
  {
    name: '炎炮',
    title: '爆裂弹',
    desc: '对落点周围 65 范围造成群伤',
    cost: 110,
    damage: 34,
    gap: 31,
    range: 170,
    color: '#ff9851',
  },
  {
    name: '雷法',
    title: '连锁闪电',
    desc: '连锁攻击最多 4 个目标',
    cost: 130,
    damage: 22,
    gap: 22,
    range: 182,
    color: '#cb9aff',
  },
  {
    name: '游侠',
    title: '疾风射击',
    desc: '超远射程，优先点杀接近晶塔的敌人',
    cost: 90,
    damage: 12,
    gap: 7,
    range: 219,
    color: '#99ea7b',
  },
]
export const enemies = [
  { name: '山精', hp: 1, speed: 48, leak: 1, gold: 3 },
  { name: '迅足', hp: 0.76, speed: 76, leak: 1, gold: 3 },
  { name: '铁卫', hp: 2.35, speed: 39, leak: 2, gold: 5 },
  { name: '领主', hp: 10, speed: 32, leak: 5, gold: 20 },
]
export const price = (type, level) => Math.floor(towers[type].cost * [1, 1.15, 1.75][level])
export function stats(type, level) {
  const t = towers[type]
  return {
    damage: Math.round(t.damage * [0, 1, 2.05, 3.8][level]),
    range: t.range + 12 * (level - 1),
    gap: t.gap,
  }
}
export function refund(type, level) {
  let cost = 0
  for (let i = 0; i < level; i++) cost += price(type, i)
  return Math.floor(cost * 0.7)
}
