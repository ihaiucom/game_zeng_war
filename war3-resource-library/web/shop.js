import { bank, hasBuilding, siteAt, town, deployBuilding } from './economy.js'
import { distance, landing } from './navigation.js'
import { attributeBonuses } from './loot.js'
import { heroesOf } from './heroes.js'
import { fx, heal, refresh, status, stop, summon } from './runUnits.js'
import { applyTargetItem, itemTargets, itemTargetReason, itemHint } from './itemTargets.js'

export const isShop = (o) => !!o?.row?.building?.shop?.length && !o.site && !o.dead
export function customers(w, shop) {
  const range = shop.skills.find((s) => s.id === 'Aall' || s.id === 'Aneu')?.level.data.dataa || 450
  const nearby = isShop(shop)
    ? heroesOf(w.run, shop.player >= 12 ? 0 : shop.player)
        .filter((a) => !a.dead && !a.hidden && !a.inside && distance(a, shop) <= range)
        .sort((a, b) => distance(a, shop) - distance(b, shop))
    : []
  const buyer = nearby.find((a) => a.key === shop.buyerKey) || nearby[0]
  return { nearby, buyer, range }
}

// Availability is evaluated on the simulation clock, even if the shop isn't selected.
function stockAt(sim, shop, item) {
  const max = Math.max(1, item.stock)
  const start = shop.player >= 12 ? item.start : 0
  let { count, next } = shop.stock?.[item.id] || { count: start ? 0 : max, next: start }
  if (count < max && sim.time + 1e-6 >= next) {
    const n = item.restock ? 1 + Math.floor((sim.time - next + 1e-6) / item.restock) : max
    count = Math.min(max, count + n)
    next += item.restock * n
  }
  return { count, max, next: count < max ? next : 0 }
}
const tier2 = ['hkee', 'ostr', 'etoa', 'unp1']
function requires(w, shop, item, p) {
  // Neutral merchants use the stock start time instead of a race's tech tree.
  if (shop.player >= 12) return
  for (const id of item.requirementIds || []) {
    const choices = id === 'TWN2' ? tier2 : [id]
    if (
      !w.run.units.some(
        (o) => o.player === p && !o.dead && !o.site && choices.some((k) => hasBuilding(w, o, k))
      )
    )
      return '需要' + (id === 'TWN2' ? '二级主基地' : w.db.unit.get(id)?.name || id)
  }
}
export function shopOffers(w, shop) {
  if (!isShop(shop)) return []
  const { buyer } = customers(w, shop)
  const p = shop.player >= 12 ? 0 : shop.player,
    funds = bank(w.run, p)
  const slot = buyer && [0, 1, 2, 3, 4, 5].find((i) => !buyer.inventory.some((it) => it.slot === i))
  return shop.row.building.shop
    .map((id) => w.db.item.get(id))
    .filter(Boolean)
    .map((item) => {
      const stock = stockAt(w.run, shop, item)
      const wait = Math.ceil(stock.next - w.run.time - 1e-6)
      let reason = requires(w, shop, item, p)
      if (!reason) {
        if (!stock.count) reason = wait + ' 秒后补货'
        else if (!buyer) reason = '需要附近的英雄'
        else if (slot === undefined) reason = '物品栏已满'
        else if (funds.gold < item.gold) reason = '黄金不足'
        else if (funds.wood < item.wood) reason = '木材不足'
      }
      return { item, stock, wait, buyer, slot, reason }
    })
}
export function buyItem(w, shop, id, heroKey) {
  const offer = shopOffers(w, shop).find((q) => q.item.id === id)
  if (!offer) return false
  const { item, stock, buyer, slot, reason } = offer
  if (reason || buyer.key !== heroKey) {
    w.notify(reason || '购买英雄已离开，请重新选择')
    return false
  }
  const funds = bank(w.run, buyer.player)
  funds.gold -= item.gold
  funds.wood -= item.wood
  ;(shop.stock ??= {})[id] = {
    count: stock.count - 1,
    next: stock.count === stock.max ? w.run.time + item.restock : stock.next,
  }
  shop.buyerKey = buyer.key
  buyer.inventory.push({ id, slot, charges: item.uses })
  equipment(w, buyer)
  fx(w.run, { label: '+' + item.name, x: buyer.x, y: buyer.y, color: '#ffda82', above: 155, duration: 1.3 })
  w.notify(buyer.row.name + ' 获得了' + item.name)
  w.update()
  return true
}
export function resale(w, entry) {
  const row = w.db.item.get(entry.id)
  if (!row?.sellable) return 0
  const fraction = row.uses ? (entry.charges ?? row.uses) / row.uses : 1
  return Math.floor(row.gold * fraction * w.run.mechanics.pawnItemRate)
}
export function sellItem(w, shop, hero, entry) {
  if (customers(w, shop).buyer !== hero || !hero.inventory.includes(entry)) return false
  const price = resale(w, entry)
  if (!price) {
    w.notify('此物品不可出售')
    return false
  }
  hero.inventory.splice(hero.inventory.indexOf(entry), 1)
  if (w.run.aim?.entry === entry) w.run.aim = null
  bank(w.run, hero.player).gold += price
  equipment(w, hero)
  w.notify('已出售' + w.db.item.get(entry.id).name + '，获得 ' + price + ' 金')
  w.update()
  return true
}

// Recompute equipment deltas without overwriting levels, research, or timed buffs.
export function equipment(w, hero) {
  const c = w.db.mechanics
  const next = {
    speed: 0,
    haste: 0,
    evasion: 0,
    str: 0,
    agi: 0,
    int: 0,
    bonus: 0,
    max: 0,
    maximumMana: 0,
    def: 0,
    regenhp: 0,
    regenmana: 0,
  }
  for (const entry of hero.inventory) {
    for (const id of w.db.item?.get(entry.id)?.abilities || []) {
      const s = w.db.skill.get(id)
      const d = s?.levels[0]?.data
      if (!d) continue
      if (s.code === 'AIms') next.speed = Math.max(next.speed, d.dataa)
      if (s.code === 'AIml') next.max += d.dataa
      if (s.code === 'AImm') next.maximumMana += d.dataa
      if (s.code === 'AIde') next.def += d.dataa
      if (s.code === 'Arel') next.regenhp += d.dataa
      if (s.code === 'AIas') next.haste += d.dataa
      if (s.code === 'AEev') next.evasion = Math.max(next.evasion, d.dataa)
      if (s.code === 'AIab') {
        for (const [key, value] of Object.entries(attributeBonuses(d, hero.row.primary, c)))
          next[key] += value
      }
      if (['AIhu', 'AIcb', 'AIpb', 'AIsb', 'AIat'].includes(s.code)) next.bonus += d.dataa || 0
    }
  }
  for (const [key, n] of Object.entries(next)) {
    const delta = n - (hero.equipment?.[key] || 0)
    if (!delta) continue
    if (key === 'max' || key === 'maximumMana') {
      const current = key === 'max' ? 'hp' : 'mana'
      hero[key] += delta
      hero[current] = Math.min(hero[key], hero[current] + Math.max(0, delta))
    } else if (key === 'speed') hero.speed += delta
    else hero.stats[key] = (hero.stats[key] || 0) + delta
  }
  hero.equipment = next
}
const usableCodes = [
  'AIhe',
  'AIma',
  'AIha',
  'AIrg',
  'AIda',
  'AIsa',
  'AIvu',
  'AIvi',
  'Aami',
  'Aret',
  'Amec',
  ...Object.keys(itemTargets),
]
export function itemAction(w, hero, entry) {
  const row = w.db.item.get(entry.id)
  const skill = row?.abilities.map((id) => w.db.skill.get(id)).find((s) => usableCodes.includes(s?.code))
  const remaining = skill ? Math.ceil((hero.itemTimers?.[skill.code] || 0) - w.run.time) : 0
  const reason = hero.dead
    ? '英雄已阵亡'
    : !row?.usable
      ? '装备物品'
      : !skill
        ? '暂不支持主动使用'
        : remaining > 0
          ? '冷却 ' + remaining + ' 秒'
          : hero.mods.stun || hero.mods.hex
            ? '当前无法使用'
            : null
  return { row, skill, reason, hint: itemHint(skill) }
}

export function useItem(w, hero, entry) {
  if (!hero.inventory.includes(entry)) return false
  const { row, skill, reason, hint } = itemAction(w, hero, entry)
  if (reason) {
    w.notify(reason)
    return false
  }
  const sim = w.run,
    l = skill.levels[0],
    d = l.data,
    code = skill.code
  if (hint) {
    if (sim.aim?.entry === entry) {
      sim.aim = null
      w.update()
      return false
    }
    const race = sim.banks[hero.player]?.race || hero.row.race
    const id =
      code === 'AIbl' ? l.summons[['human', 'orc', 'undead', 'nightelf'].indexOf(race)] || l.summons[0] : null
    sim.aim = { a: hero, entry, item: row, skill, hint, id, command: id ? 'build' : 'item' }
    w.update()
    return true
  }
  sim.aim = null
  let group = l.area
    ? sim.units.filter(
        (o) =>
          !o.dead &&
          !o.inside &&
          !o.hidden &&
          o.player === hero.player &&
          !o.row?.building &&
          !(l.targets?.includes('organic') && o.motion.tags?.includes('mechanical')) &&
          distance(o, hero) <= l.area
      )
    : [hero]
  if (code === 'Amec') {
    const critter = summon(w, hero, 'nshe', hero, 0)
    if (!critter) {
      w.notify('附近没有可放置的位置')
      return false
    }
    group = [critter]
  }
  if ((code === 'AIhe' && hero.hp >= hero.max) || (code === 'AIma' && hero.mana >= hero.maximumMana)) {
    w.notify(code === 'AIhe' ? '生命值已满' : '魔法值已满')
    return false
  }
  for (const a of group) {
    const seconds = (a.row.type === '英雄' && l.herodur) || l.dur || 1
    const affect = (mods, options) => status(sim, a, { id: skill.id, skill: row }, seconds, mods, options)
    if (code === 'AIhe' || code === 'AIha') heal(sim, a, d.dataa)
    if (code === 'AIma') a.mana = Math.min(a.maximumMana, a.mana + d.dataa)
    if (code === 'AIrg')
      affect({ regen: d.dataa / seconds, mana: d.datab / seconds }, { interruptOnDamage: !!d.datae })
    if (code === 'AIda') affect({ armor: d.dataa })
    if (code === 'AIsa') affect({ move: d.dataa })
    if (code === 'AIvu') affect({ immune: true })
    if (code === 'AIvi') affect({ invisible: true })
    if (code === 'Aami') affect({ magicImmune: true })
    if (code === 'Aret') {
      for (const s of a.skills)
        if (s.learn) {
          a.points += s.rank
          s.rank = 0
          s.level = s.skill.levels[0]
        }
      refresh(a)
    }
    const model = l.effects?.find((e) => e.role === '目标' || e.role === '施法者')?.file
    if (model) fx(sim, { model, x: a.x, y: a.y, anchor: a, duration: 1 })
  }
  consume(w, hero, entry, skill, row)
  return true
}
function consume(w, hero, entry, skill, row) {
  const level = skill.levels[0]
  if (level.sounds?.length) w.effectSound?.(level.sounds[0].key)
  ;(hero.itemTimers ??= {})[skill.code] = w.run.time + level.cool
  if (row.uses) {
    entry.charges = (entry.charges ?? row.uses) - 1
    if (!entry.charges) {
      hero.inventory.splice(hero.inventory.indexOf(entry), 1)
      equipment(w, hero)
    }
  }
  w.update()
}

function homeBase(sim, p) {
  const tier = (o) => (['hcas', 'ofrt', 'etoe', 'unp2'].includes(o.id) ? 3 : tier2.includes(o.id) ? 2 : 1)
  return sim.units
    .filter((o) => o.player === p && town(o) && !o.dead && !o.site)
    .sort((a, b) => tier(b) - tier(a))[0]
}
function teleport(sim, unit, dest, level) {
  const xy = landing(
    sim,
    unit,
    dest,
    sim.movers.filter((o) => !o.dead && !o.inside),
    20
  )
  if (!xy) return false
  const art = (role) => level.effects?.find((e) => e.role === role)?.file
  if (art('特殊')) fx(sim, { x: unit.x, y: unit.y, model: art('特殊') })
  stop(unit)
  Object.assign(unit, xy)
  const model = art('区域') || art('目标')
  if (model) fx(sim, { ...xy, model })
  return true
}

// Use the same approach and interruptible windup as spells. Only a successful
// release consumes a charge, including when the target is blocked while walking.
export function targetItem(w, order, point, target) {
  const { a, entry, skill, item, id } = order,
    sim = w.run
  const code = skill.code,
    l = skill.levels[0]
  const fail = (message) => {
    w.notify(message)
    return false
  }
  if (!a.inventory.includes(entry) || a.dead) {
    sim.aim = null
    return false
  }
  const staff = code === 'ANpr' || code === 'ANsa'
  const b = id ? null : target
  if (id) {
    if (!point) return fail(order.hint)
    const site = siteAt(sim, id, point)
    if (site.reason) return fail(site.reason)
    point = site
  } else {
    const invalid = itemTargetReason(order, b)
    if (invalid) return fail(invalid)
    if (staff && !homeBase(sim, a.player)) return fail('没有可用的主基地')
  }
  const aim = b || point
  const s = { id: skill.id, skill: item, code, level: l }
  stop(a)
  sim.aim = null
  a.cast = {
    phase: 'approach',
    aim,
    b,
    s,
    range: id ? l.rng + Math.max(aim.rx, aim.ry) : l.rng,
    itemDelay: code === 'AHmt' ? l.data.datab : l.cast,
    itemOrder: order,
  }
  return true
}
export function releaseItem(w, { itemOrder: order, b, s, aim }) {
  const { a, entry, skill, item, id } = order,
    sim = w.run
  const { code, level: l } = s
  const staff = code === 'ANpr' || code === 'ANsa'
  const fail = (message) => w.notify(message)

  if (!a.inventory.includes(entry) || itemAction(w, a, entry).reason) return
  if (b) {
    const invalid = itemTargetReason(order, b)
    if (invalid) return fail(invalid)
    if (distance(a, b) > l.rng + 1) return fail('目标已超出范围')
  }
  if (id) {
    const pos = siteAt(sim, id, aim)
    if (!deployBuilding(w, a, id, pos, { seconds: l.dur, independent: true, started: true }))
      return fail(pos.reason || '无法放置建筑')
  } else if (staff) {
    const base = homeBase(sim, a.player)
    if (!base || !teleport(sim, b, base, l)) return fail('主基地附近没有空位')
    if (code === 'ANsa' && b.hp < b.max)
      status(sim, b, s, Infinity, { stun: true, regen: l.data.dataa }, { untilHealed: true })
  } else if (code === 'AHmt' || code === 'AItp') {
    const group =
      code === 'AItp'
        ? sim.movers
            .filter(
              (o) => o !== a && !o.dead && !o.inside && o.player === a.player && distance(a, o) <= l.area
            )
            .slice(0, l.data.dataa - 1)
        : []
    if (!teleport(sim, a, b, l)) return fail('目标附近没有空位')
    for (const u of group) teleport(sim, u, b, l)
  } else applyTargetItem(sim, a, b, skill, item)
  consume(w, a, entry, skill, item)
}
