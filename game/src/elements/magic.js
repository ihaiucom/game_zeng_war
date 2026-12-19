import {
  attributes,
  bound,
  distance,
  roles,
  radiusOf,
  spellCost,
  cooldown,
  aimType,
  skillRank,
  ultimates,
  ultimateRank,
  ultimateCD,
} from './rules.js'
import { grant } from './progression.js'

export function nearest(items, from, filter = () => true) {
  let closest,
    d = Infinity
  for (const u of items)
    if (filter(u)) {
      const cur = distance(u, from)
      if (cur < d) {
        closest = u
        d = cur
      }
    }
  return closest
}
export function target(w, h) {
  return w.enemies.find((e) => e.id === h.lock && e.hp > 0) || nearest(w.enemies, h, (e) => e.hp > 0)
}
export function hit(w, e, amount, h) {
  if (e.hp <= 0) return
  const damage = Math.min(
    e.hp,
    Math.round(
      amount * (e.exposed ? 1.32 : 1) * (e.elite && e.kind === 2 && e.hp > e.max / 2 ? 0.64 : 1),
    ),
  )
  e.hp -= damage
  h.damage += damage
  if (damage >= 70) w.events.push(['damage', e.x, e.y, damage, h.seat, e.boss])
  if (!e.hp) {
    grant(w, e)
    w.kills++
    h.kills++
    w.events.push(['kill', e.x, e.y, e.kind])
    if (e.boss) w.zones = []
  }
}
export function hurt(w, h, n) {
  if (h.hp <= 0 || h.immune) return
  let total = Math.round(n * attributes(h).reduce)
  const absorb = Math.min(h.shield, total)
  h.shield -= absorb
  h.hp = Math.max(0, h.hp - total + absorb)
  h.hurt = 5
  if (!h.hp) {
    h.to = null
    h.rescue = 0
    h.dir = null
    w.events.push(['down', h.x, h.y, h.seat])
  }
}
function heal(caster, h, n) {
  const amount = Math.min(h.max - h.hp, Math.round(n * (h.gear[5] === 3 ? 1.25 : 1)))
  caster.healing += amount
  h.hp += amount
}
function shield(h, n) {
  h.shield = Math.min(Math.floor(h.max * 0.55), h.shield + Math.round(n))
  h.ward = 120
}
export function danger(zone, h) {
  const x = Math.abs(zone.x - h.x),
    y = Math.abs(zone.y - h.y)
  return zone.cross ? Math.min(x, y) < zone.r : Math.hypot(x, y) < zone.r
}
function interrupt(w, e) {
  if (!e.boss || !w.zones.length || e.resolve) return
  w.zones = []
  e.resolve = 150
  e.freeze = 24
  w.events.push(['interrupt', e.x, e.y])
}
export function ultimate(w, h) {
  const n = ultimateRank(h)
  if (!n) return '英雄达到 3 级解锁终极技'
  if (h.ult) return '终极技冷却中'
  const { effect, radius } = ultimates[h.role]
  const a = attributes(h),
    power = a.power * (n === 2 ? 1.44 : 1)
  h.ult = ultimateCD(h)
  h.swing = 9
  w.events.push(['cast', h.x, h.y, effect, radius, h.x, h.y])
  if (h.role === 1 || h.role === 2) {
    for (const u of w.heroes)
      if (u.hp) {
        if (h.role === 1) shield(u, 140 * power * a.support)
        else {
          heal(h, u, 205 * power * a.support)
          u.immune = Math.max(u.immune, 20 + n * 6)
        }
        w.events.push(['bless', u.x, u.y, effect])
      }
    if (h.role === 1) h.taunt = 100
    else return
  }
  for (const e of w.enemies)
    if (e.hp && distance(h, e) <= radius + e.size) {
      if (h.role === 0) {
        e.source = h.seat
        e.burn = 100
      }
      if (h.role === 1) {
        interrupt(w, e)
        if (!e.boss) e.freeze = Math.max(e.freeze, 42)
      }
      if (h.role === 3) {
        e.exposed = 100
        e.freeze = Math.max(e.freeze, e.boss ? 14 : 52)
      }
      hit(w, e, [238, 129, 0, 136][h.role] * power, h)
    }
}
export function cast(w, h, slot, ai = false, aim) {
  if (!Number.isInteger(slot) || slot < 0 || slot > 2) return '技能不存在'
  const id = h.deck[slot],
    mana = spellCost(h, id)
  if (h.cd[slot]) return '技能冷却中'
  if (h.mp < mana) return '法力不足'
  const stats = attributes(h),
    rank = skillRank(h, slot)
  const a = stats.power * (1 + rank * 0.16),
    aid = a * stats.support
  let enemy = target(w, h)
  if (aim && aimType(id) !== 'self') {
    if (!Number.isFinite(aim.x) || !Number.isFinite(aim.y) || distance(aim, h) > 421)
      return '超出施法距离'
    enemy =
      aimType(id) === 'ground'
        ? { x: aim.x, y: aim.y }
        : nearest(w.enemies, aim, (e) => e.hp > 0 && distance(e, h) <= 420 && distance(e, aim) < 140)
  }
  const group = w.heroes.filter((u) => u.hp > 0)
  const weakest = group.reduce((b, u) => (u.hp / u.max < b.hp / b.max ? u : b))
  const near = id === '23' || id === '13'
  const support = ['14', '24', '33', '34', '44'].includes(id)
  if (!support && !near && (!enemy || distance(h, enemy) > 420)) return '靠近敌人再施法'
  if (ai) {
    if ((id === '44' || id === '14') && weakest.hp > weakest.max * 0.72) return
    if (near && (!enemy || distance(h, enemy) > 146)) return
    if (id === '33' && (!enemy || distance(h, enemy) > 220)) return
  }
  h.cd[slot] = cooldown(h, slot)
  h.mp -= mana
  h.swing = 9
  const center = near || support ? h : enemy
  const radius = radiusOf(id)
  w.events.push(['cast', center.x, center.y, id, radius, h.x, h.y])
  const party = (amount, barrier) => {
    for (const u of group) {
      if (amount) heal(h, u, amount * aid)
      if (barrier) shield(u, barrier * aid)
      w.events.push(['bless', u.x, u.y, id])
    }
  }
  switch (id) {
    case '14':
      heal(h, weakest, 166 * aid)
      for (const u of group) u.mp = Math.min(u.capacity, u.mp + 12)
      w.events.push(['bless', weakest.x, weakest.y, id])
      return
    case '24':
      for (const u of group) u.haste = 140 + rank * 16
      party(0, 0)
      return
    case '33':
      h.taunt = 100
      shield(h, 200 * aid)
      return
    case '34':
      party(35, 80)
      return
    case '44':
      party(125, 0)
      return
    case '13':
      party(0, 65)
      break
    case '04':
      heal(h, weakest, 80 * aid)
      hit(w, enemy, 75 * a, h)
      w.events.push(['bless', weakest.x, weakest.y, id])
      return
    case '22':
      hit(w, enemy, (enemy.hp * 2 < enemy.max ? 294 : 147) * a, h)
      return
    case '02':
    case '12': {
      const used = new Set()
      let p = enemy
      while (p && used.size < (id === '02' ? 5 : 6)) {
        used.add(p)
        if (id === '12') p.exposed = 80
        else {
          p.burn = 60
          p.source = h.seat
        }
        hit(w, p, (id === '12' ? 41 : 70) * a, h)
        const next = nearest(w.enemies, p, (e) => e.hp > 0 && !used.has(e) && distance(p, e) < 190)
        if (next && used.size < (id === '02' ? 5 : 6)) w.events.push(['arc', p.x, p.y, next.x, next.y])
        p = next
      }
      return
    }
  }
  for (const e of w.enemies) {
    if (e.hp <= 0 || distance(center, e) > radius) continue
    let n = 0
    switch (id) {
      case '00':
        e.burn = 80
        e.source = h.seat
        n = 78
        break
      case '01':
        n = e.freeze ? 236 : 118
        break
      case '11':
      case '13':
        e.freeze = Math.max(e.freeze, e.boss ? 6 : 42)
        n = id === '11' ? 58 : 26
        break
      case '03':
      case '23':
        interrupt(w, e)
        if (!e.boss) {
          e.freeze = id === '23' ? 37 : 11
          if (id === '03') {
            const angle = Math.atan2(e.y - h.y, e.x - h.x)
            e.x += Math.cos(angle) * 58
            e.y += Math.sin(angle) * 58
            bound(e, w.stage)
          }
        }
        n = id === '23' ? 85 : 171
        break
    }
    hit(w, e, n * a, h)
  }
}
export function heroAttack(w, h) {
  const role = roles[h.role],
    a = attributes(h)
  let enemy = target(w, h)
  if (!enemy || distance(h, enemy) > role.reach + enemy.size) return
  h.attack = a.gap
  h.swing = Math.min(8, a.gap - 1)
  h.angle = Math.atan2(enemy.y - h.y, enemy.x - h.x)
  w.events.push(['shot', h.x, h.y, enemy.x, enemy.y, h.role])
  const n = role.atk * a.basic * (h.gear[4] === 3 && enemy.hp < enemy.max * 0.5 ? 1.35 : 1)
  const hp = enemy.hp
  hit(w, enemy, n, h)
  if (h.gear[5]) heal(h, h, (hp - enemy.hp) * 0.04 * h.gear[5])
  if (h.gear[7] === 3 && ++h.combo % 4 === 0) {
    for (const e of w.enemies)
      if (e !== enemy && e.hp && distance(e, enemy) < 150) {
        hit(w, e, n * 0.65, h)
        w.events.push(['arc', enemy.x, enemy.y, e.x, e.y])
      }
  }
}
