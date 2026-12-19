import { HZ } from './rules.js'

export const statusColumns = {
  poison: Uint8Array,
  potency: Uint16Array,
  tick: Uint8Array,
  source: Uint16Array,
  blessing: Uint8Array,
  expose: Uint8Array,
  silence: Uint8Array,
  blinked: Uint8Array,
}
const fields = Object.keys(statusColumns)
export function resetStatus(u, i) {
  for (const key of fields) u[key][i] = 0
}

export function statusTick(w, i, hurt) {
  const u = w.units
  if (u.silence[i]) u.silence[i]--
  if (u.blessing[i]) u.blessing[i]--
  if (u.poison[i]) {
    u.poison[i]--
    if (!--u.tick[i]) {
      u.tick[i] = HZ / 2
      hurt(w, i, u.potency[i], w.buildings[u.source[i] - 1])
    }
  }
  return u.id[i] !== 0
}

function nearby(u, i, radius, visit) {
  const x = u.x[i],
    y = u.y[i]
  for (let j = 0; j < u.id.length; j++)
    if (u.id[j] && (u.x[j] - x) ** 2 + (u.y[j] - y) ** 2 <= radius ** 2) visit(j)
}
export function healAllies(w, i, radius, rate) {
  const u = w.units
  let changed = false
  nearby(u, i, radius, (j) => {
    if (i === j || u.poison[j] || u.hp[j] >= u.max[j]) return
    u.hp[j] = Math.min(u.max[j], u.hp[j] + Math.ceil(u.max[j] * rate))
    changed = true
  })
  return changed
}

// All attacks resolve on the authoritative tick. Events only describe presentation.
export function cast(w, slot, i, v, hurt, target, place) {
  const b = w.buildings[slot],
    u = w.units
  const x = u.x[i],
    y = u.y[i]
  if (b.type === 4) {
    const apply = (j) => {
      if (u.poison[j] && u.potency[j] > v.poison) return
      if (!u.poison[j]) u.tick[j] = HZ / 2
      u.source[j] = slot + 1
      u.poison[j] = (b.branch === 2 ? 5 : 3) * HZ
      u.potency[j] = v.poison
    }
    if (b.branch === 1) nearby(u, i, 90, apply)
    else apply(i)
  } else if (b.type === 5) {
    const apply = (j) => {
      if (u.blessing[j] && u.expose[j] > v.mark) return
      u.blessing[j] = 3 * HZ
      u.expose[j] = v.mark
    }
    if (b.branch === 1) nearby(u, i, 105, apply)
    else apply(i)
    if (b.branch === 2) w.energy = Math.min(100, w.energy + 2)
  } else if (b.type === 6 && ++b.strikes >= (b.branch === 1 ? 2 : 3)) {
    b.strikes = 0
    w.events.push(['shock', x, y, v.radius])
    nearby(u, i, v.radius, (j) => {
      if (u.kind[j] !== 3) {
        u.d[j] = Math.max(0, u.d[j] - (b.branch === 1 ? 50 : 36))
        place(w, j)
      }
      if (b.branch === 2) u.ice[j] = Math.max(u.ice[j], u.kind[j] === 3 ? HZ / 2 : HZ)
      hurt(w, j, v.damage, b, v)
    })
    return
  } else if (b.type === 7) {
    const visited = []
    for (let n = 0; n < (b.branch === 1 ? 3 : 1); n++) {
      visited.push(i)
      let damage = v.damage * (n ? 0.7 : 1)
      if (u.shield[i]) {
        b.damage += u.shield[i]
        u.shield[i] = 0
        damage *= 2
      }
      if (b.branch === 2 && (u.kind[i] === 3 || u.kind[i] === 5)) {
        damage *= 2
        u.silence[i] = HZ * 2
      }
      const a = u.x[i],
        d = u.y[i]
      hurt(w, i, damage, b, v)
      if (b.branch !== 1 || n === 2) break
      i = target(w, a, d, 114, visited, b.aim)
      if (i < 0) break
      w.events.push(['shot', 7, a, d, u.x[i], u.y[i], 16])
    }
    return
  }
  hurt(w, i, v.damage, b, v)
}
