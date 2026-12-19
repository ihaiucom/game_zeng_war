import { attributes, equipment, cost, canRank, orderFor } from './rules.js'

export function rescale(h, fill = false) {
  const a = attributes(h)
  // Changing gear in battle preserves the current health ratio. Selling and buying cannot heal.
  h.hp = fill ? a.max : h.hp ? Math.max(1, Math.round((a.max * h.hp) / h.max)) : 0
  h.mp = fill ? a.capacity : Math.min(h.mp, a.capacity)
  h.max = a.max
  h.capacity = a.capacity
  h.shield = Math.min(h.shield, Math.floor(h.max * 0.55))
}
export function trade(h, c, camp) {
  const i = c.item
  if (!Number.isInteger(i) || i < 0 || i >= equipment.length) return '未知装备'
  const n = h.gear[i]
  if (c.action === 'order') {
    if (n === 3) return '已升至最高阶'
    h.order = h.order === i ? -1 : i
    return
  }
  if (c.action === 'sell') {
    const index = h.slots.indexOf(i)
    if (!n || index < 0 || c.tier !== n) return '装备已变更'
    h.slots[index] = -1
    h.gear[i] = 0
    if (h.order === i) h.order = -1
    h.gold += refund(n)
  } else {
    if (c.tier !== undefined && n !== c.tier) return '装备已变更'
    if (n >= 3) return '已升至最高阶'
    const free = h.slots.indexOf(-1)
    if (!n && free < 0) return '六个装备槽已满'
    const price = cost(n)
    if (price > h.gold) return '金币不足'
    h.gold -= price
    if (!n) h.slots[free] = i
    h.gear[i]++
    if (h.order === i && h.gear[i] === 3) h.order = -1
  }
  rescale(h, camp)
}
export function refund(n) {
  return Math.floor([0, 1, 2].slice(0, n).reduce((v, i) => v + cost(i), 0) * 0.6)
}
export function rank(h, slot) {
  if (!Number.isInteger(slot) || slot < 0 || slot > 2) return '无效技能位'
  if (!canRank(h, slot)) return '技能点不足或等级未达到要求'
  h.ranks[slot]++
  h.points--
}
export function grant(w, e) {
  // Summons never fund a build. Only the stage transition can grant levels.
  if (!e.summon) for (const h of w.heroes) h.gold += e.boss ? 54 : e.elite ? 19 : 7
}
export function outfitBot(h, stage) {
  // Unclaimed companions improve at camp. Never spend a disconnected player's wallet.
  if (h.claimed) return
  while (h.points) {
    const slot = [0, 1, 2].sort((a, b) => h.ranks[a] - h.ranks[b]).find((i) => canRank(h, i))
    if (slot === undefined) break
    rank(h, slot)
  }
  const plan = orderFor(h.role)
  const item = plan.find((i) => h.gear[i] < Math.min(3, 1 + Math.floor(stage / 2)))
  if (item !== undefined) trade(h, { action: 'buy', item }, true)
}
