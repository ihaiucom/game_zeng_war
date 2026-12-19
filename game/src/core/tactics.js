import { stats, HZ, towers } from './rules.js'
import { windPad } from './conditions.js'

export const priorities = ['最靠前', '最强敌', '疾行优先', '祭司优先', '护盾优先']
export const supplies = {
  repair: { cost: 110, label: '修复晶塔', effect: '恢复 4 点耐久，每局限 2 次' },
  mana: { cost: 80, label: '魔力泉水', effect: '立刻充满星陨和霜爆' },
  banner: { cost: 140, label: '决战号角', effect: '本波全体伤害提高 25%' },
}
export const paths = [
  [
    ['双生冰羽', '同时射击两名敌人，单箭伤害为 80%'],
    ['极寒猎手', '三箭冻结，攻击冻结的目标额外造成 80% 伤害'],
  ],
  [
    ['焚风火炮', '溅射半径从 65 扩大至 105'],
    ['裂甲重炮', '对铁卫和领主造成 2.3 倍伤害，溅射同样生效'],
  ],
  [
    ['风暴先知', '闪电额外跳跃 3 次，传导距离提升至 150'],
    ['雷霆禁卫', '雷击使每个命中目标眩晕 0.4 秒，领主减半'],
  ],
  [
    ['穿心神射', '命中生命不高于 25% 的普通敌人时直接击杀，对低血领主伤害翻倍'],
    ['逐风连弩', '射程增加 36，攻击间隔缩短至 0.25 秒'],
  ],
  [
    ['瘟疫行者', '毒矛同时感染目标周围 90 距离内的所有敌人'],
    ['炼毒师', '每跳毒伤翻倍，持续时间增加至 5 秒'],
  ],
  [
    ['曙光使者', '圣印扩散至目标周围 105 距离内的敌人'],
    ['裁决使者', '圣印增伤额外提高 20 个百分点，命中回复 2 点星陨能量'],
  ],
  [
    ['连震勇士', '每两锤触发一次震击，击退距离增加至 50'],
    ['山岳巨灵', '震击半径扩大至 140，额外眩晕 1 秒，领主减半'],
  ],
  [
    ['回旋月刃', '飞刃继续弹射两次，后续命中造成 70% 伤害并破盾'],
    ['禁魔猎手', '对骨祭司和领主伤害翻倍，命中后封锁其主动技能 2 秒'],
  ],
]
export const bonds = [
  '寒意需求减少 1 层',
  '溅射半径增加 18',
  '闪电多跳 1 次',
  '伤害提高 25%',
  '持续毒伤增加 40%',
  '圣印增伤再加 10 个百分点',
  '震击半径增加 25',
  '飞刃伤害提高 25%',
]
export const pairs = [
  ['寒毒', '冰弓与巫医攻击减速或中毒目标时，直接伤害 +25%'],
  ['圣焰', '炎炮与圣使射程 +22'],
  ['雷震', '雷法与蛮锤攻击间隔 −12%'],
  ['追猎', '游侠与破法对半血以下目标直接伤害 +35%'],
]
export const paired = (counts, type) => counts[type % 4] > 0 && counts[(type % 4) + 4] > 0
export const rankOf = (xp) => (xp >= 8 ? 3 : xp >= 5 ? 2 : xp >= 2 ? 1 : 0)
export const relics = {
  shatter: ['碎冰刃', '对减速或冻结的目标增伤 35%', 'ice'],
  furnace: ['烈火药剂', '炎炮伤害提升 32%，爆炸半径增加 15', 'fire'],
  storm: ['风暴之眼', '雷法多跳 2 次，伤害提高 15%', 'bolt'],
  eagle: ['鹰眼', '所有守卫的射程增加 28', 'bow'],
  frost: ['永冬', '霜爆冷却缩短至 21 秒，冻结持续时间增加 1 秒', 'ice'],
  hunt: ['猎王印记', '所有守卫对铁卫和领主的伤害提高 38%', 'bow'],
  comet: ['流星雨', '击杀充能加倍，星陨半径从 112 提升至 152', 'fire'],
  forge: ['精锻', '所有守卫的伤害提高 16%', 'bolt'],
  fury: ['战鼓', '所有守卫攻击间隔缩短 15%', 'fire'],
  rescue: ['月井', '立即修复 6 点耐久，每波结束额外修复 1 点', 'ice'],
  gold: ['商队', '立即获得 150 金币，之后每波额外获得 32 金币', 'bow'],
  snipe: ['长风', '游侠伤害提升 30%，冰弓可额外射击 1 个目标', 'bow'],
}
export function draftFor(w, refresh = false) {
  const ids = Object.keys(relics).filter(
    (id) => !w.relics.includes(id) && (!refresh || !w.draft.includes(id)),
  )
  const next = () => {
    w.seed = (Math.imul(1664525, w.seed) + 1013904223) >>> 0
    return w.seed / 4294967296
  }
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  return ids.slice(0, 3)
}
export const bountyReward = (n) => 50 + 8 * n
export const novaRadius = (s) => (s.relics?.includes('comet') ? 152 : 112)
export const starsFor = (s) =>
  s.phase === 'won' ? 1 + Number(s.hp >= 20) + Number(s.contracts >= 3) : 0
export const scoreFor = (s) =>
  Math.floor(
    (s.kills * 10 + s.perfect * 150 + s.contracts * 270 + (s.phase === 'won' ? 1000 + s.hp * 40 : 0)) *
      (s.heroic ? 1.6 : 1),
  )
export function countTypes(buildings) {
  const totals = towers.map(() => 0)
  for (const b of buildings) if (b) totals[b.type ?? b[0]]++
  return totals
}
// Battle, the range overlay and the inspection panel share the same modifiers.
export function power(state, type, level, branch = 0, counts = countTypes(state.buildings), slot) {
  const v = stats(type, level)
  const has = (id) => state.relics?.includes(id)
  const linked = counts[type] >= 3
  const b = state.buildings?.[slot]
  v.rank = rankOf(b?.xp ?? b?.[5])
  v.pair = paired(counts, type)
  v.damage *= 1 + v.rank * 0.08
  v.damage *= 1 + (state.drills || 0) * 0.12
  v.range += (state.drills || 0) * 4
  if (v.rank >= 2) v.range += 12
  if (v.rank >= 3) v.gap = Math.round(v.gap * 0.9)
  if (v.pair && type % 4 === 1) v.range += 22
  if (v.pair && type % 4 === 2) v.gap = Math.round(v.gap * 0.88)
  const post = state.posts?.[slot]
  if (post === 'ridge') v.range += 40
  if (post === 'forge') v.damage *= 1.24
  if (post === 'spring') v.gap = Math.round(v.gap * 0.82)
  if (has('eagle')) v.range += 28
  if (has('forge')) v.damage *= 1.16
  if (state.supply === 'banner') v.damage *= 1.25
  if (type === 0) {
    v.arrows = (branch === 1 ? 2 : 1) + (has('snipe') ? 1 : 0)
    v.freeze = (branch === 2 ? 3 : 5) - Number(linked)
    if (branch === 1) v.damage *= 0.8
  }
  if (type === 1) {
    v.radius = (branch === 1 ? 105 : 65) + (linked ? 18 : 0) + (has('furnace') ? 15 : 0)
    if (has('furnace')) v.damage *= 1.32
  }
  if (type === 2) {
    v.jumps = 3 + (branch === 1 ? 3 : 0) + Number(linked) + (has('storm') ? 2 : 0)
    if (has('storm')) v.damage *= 1.15
  }
  if (type === 3) {
    if (linked) v.damage *= 1.25
    if (has('snipe')) v.damage *= 1.3
    if (branch === 2) {
      v.range += 36
      v.gap = 5
    }
  }
  if (type === 4) v.poison = Math.round(v.damage * (branch === 2 ? 0.7 : 0.35) * (linked ? 1.4 : 1))
  if (type === 5) v.mark = 25 + (linked ? 10 : 0) + (branch === 2 ? 20 : 0)
  if (type === 6) v.radius = (branch === 2 ? 140 : 92) + (linked ? 25 : 0)
  if (type === 7 && linked) v.damage *= 1.25
  if (has('fury')) v.gap = Math.round(v.gap * 0.85)
  v.damage = Math.round(v.damage)
  if (windPad(state, slot)) {
    v.range += 36
    v.gap = Math.max(1, Math.round(v.gap * 0.75))
  }
  return v
}
export function award(w) {
  const wave = w.map.waves[w.wave - 1]
  const clean = w.hp === w.openingHp
  let bonus = wave.bonus + (w.relics.includes('gold') ? 32 : 0)
  if (clean) {
    w.perfect++
    if (w.bounty) {
      w.contracts++
      bonus += bountyReward(w.wave)
    }
  }
  w.last = { clean, bonus, bounty: w.bounty, leaks: w.openingHp - w.hp, kills: w.kills - w.openingKills }
  w.gold += bonus
  if (w.relics.includes('rescue')) w.hp = Math.min(w.hp + 1, w.map.hp)
  w.cooldown = Math.max(0, w.cooldown - 4 * HZ)
  w.bounty = false
  w.supply = ''
  for (const b of w.buildings) {
    if (!b?.fought) continue
    b.xp = Math.min(8, (b.xp || 0) + 1)
    b.fought = false
  }
  if (w.phase === 'ready' && w.map.rewards?.includes(w.wave)) {
    if (w.loot) w.draft = draftFor(w)
    else w.drills++
  }
}
