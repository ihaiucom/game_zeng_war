import { distance, landing, mobile } from './navigation.js'
import { fx, refresh, stop } from './runUnits.js'

export const permanentHero = (a) => a.row?.type === '英雄' && !a.temporary
export const heroesOf = (sim, player = 0) => sim.units.filter((a) => a.player === player && permanentHero(a))

// Match the hero instance, not the unit type: custom maps may have two of the same hero.
export function revivalAt(sim, hero) {
  const altars = sim.units.filter((a) => a.player === hero.player && a.row?.revives && !a.dead && !a.site)
  for (const altar of altars) {
    const task = altar.queue?.find((q) => q.heroKey === hero.key)
    if (task) return { altar, task, active: altar.queue[0] === task }
  }
  const altar = altars.sort(
    (a, b) => (a.queue?.length || 0) - (b.queue?.length || 0) || distance(a, hero) - distance(b, hero)
  )[0]
  return { altar }
}

export function revivalOffer(sim, a, hero, funds) {
  const c = sim.mechanics.revival
  const level = Math.max(1, hero.level)
  const factor = (base, step) => Math.min(c.ReviveMaxFactor, base + step * (level - 1))
  const gold = Math.round(
    Math.min(c.HeroMaxReviveCostGold, hero.stats.goldcost * factor(c.ReviveBaseFactor, c.ReviveLevelFactor))
  )
  const wood = Math.round(
    Math.min(
      c.HeroMaxReviveCostLumber,
      hero.stats.lumbercost * factor(c.ReviveBaseLumberFactor, c.ReviveLumberLevelFactor)
    )
  )
  const seconds = Math.max(
    1,
    Math.min(
      c.HeroMaxReviveTime,
      hero.stats.bldtm * Math.min(c.ReviveMaxTimeFactor, c.ReviveTimeFactor * level)
    )
  )
  const { task, active } = revivalAt(sim, hero)
  const q = {
    type: 'revive',
    id: hero.id,
    heroKey: hero.key,
    icon: hero.row.icon,
    name: hero.row.name,
    description: level + ' 级 · 保留经验、技能和物品，复活后出现在祭坛旁。',
    gold,
    wood,
    seconds,
    food: 0,
  }
  if (a.dead || a.site) q.reason = '尚未完工'
  else if (task) q.reason = active ? '复活中 · ' + Math.ceil(task.seconds - task.elapsed) + ' 秒' : '等待复活'
  else if (funds.gold < gold) q.reason = '黄金不足'
  else if (funds.wood < wood) q.reason = '木材不足'
  else if (a.queue?.length >= 5) q.reason = '队列已满'
  return q
}

export function reviveHero(sim, hero, point, race) {
  const xy = landing(
    sim,
    hero,
    point,
    sim.movers.filter((o) => !o.dead && !o.inside),
    20
  )
  if (!xy) return
  const c = sim.mechanics.revival
  Object.assign(hero, xy, { dead: false, hidden: false, fell: undefined, cooldown: 0, check: 0 })
  stop(hero)
  refresh(hero)
  hero.hp = Math.max(1, Math.round(hero.max * c.HeroReviveLifeFactor))
  hero.mana = Math.min(
    hero.maximumMana,
    (c.HeroReviveManaStart ? hero.stats.mana0 : 0) + c.HeroReviveManaFactor * hero.maximumMana
  )
  hero.swing++
  if (mobile(hero) && !sim.movers.includes(hero)) sim.movers.push(hero)
  const kind = ['human', 'orc', 'undead', 'nightelf', 'demon'].includes(race) ? race : 'human'
  fx(sim, {
    ...xy,
    model: 'abilities/spells/' + kind + '/revive' + kind + '/revive' + kind + '.mdx',
    duration: 2,
  })
  return hero
}
