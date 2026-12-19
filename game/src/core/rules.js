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
  {
    name: '巫医',
    title: '蚀骨毒矛',
    desc: '毒矛持续 3 秒，每半秒造成伤害并阻止治疗',
    cost: 85,
    damage: 18,
    gap: 21,
    range: 184,
    color: '#65ffd5',
  },
  {
    name: '圣使',
    title: '圣光印记',
    desc: '标记目标 3 秒，令其受到的守卫伤害提高 25%',
    cost: 100,
    damage: 19,
    gap: 15,
    range: 202,
    color: '#ffe290',
  },
  {
    name: '蛮锤',
    title: '撼地冲击',
    desc: '每第 3 锤震击周围敌人，击退非领主 36 距离',
    cost: 115,
    damage: 39,
    gap: 23,
    range: 155,
    color: '#ff866d',
  },
  {
    name: '破法',
    title: '碎盾飞刃',
    desc: '击碎整个护盾，对有盾目标造成双倍伤害',
    cost: 105,
    damage: 26,
    gap: 16,
    range: 190,
    color: '#ffa2de',
  },
]
export const enemies = [
  { name: '山精', hp: 1, speed: 48, leak: 1, gold: 3 },
  { name: '迅足', hp: 0.76, speed: 76, leak: 1, gold: 3 },
  { name: '铁卫', hp: 2.35, speed: 39, leak: 2, gold: 5 },
  { name: '领主', hp: 10, speed: 32, leak: 5, gold: 20 },
  { name: '风翼', hp: 0.82, speed: 69, leak: 1, gold: 3, tip: '免疫减速，仍可冻结或击退' },
  { name: '骨祭司', hp: 1.42, speed: 42, leak: 2, gold: 5, tip: '每 3 秒治疗附近同伴，优先击杀或施毒' },
  { name: '盾兵', hp: 1.24, speed: 43, leak: 2, gold: 5, tip: '自带 55% 护盾，推荐破法或星陨' },
  { name: '幽魂', hp: 0.96, speed: 54, leak: 1, gold: 4, tip: '过半程时闪跃 86 距离，中毒或减速可阻止' },
]
export const posts = {
  ridge: ['高台', '射程 +40', '#83deff'],
  forge: ['熔炉', '伤害 +24%', '#ffa35b'],
  spring: ['灵泉', '攻击间隔 −18%', '#72ffbd'],
}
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
