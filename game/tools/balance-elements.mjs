// Deterministic input scripts against the same engine as both clients and the room server.
// Each group runs the four possible starting roles, with the remaining seats filled by companions.
import { create, command, step, roster } from '../src/elements/engine.js'
import { HZ, recommended, roles, stages } from '../src/elements/rules.js'
import { danger } from '../src/elements/magic.js'

function simulate(hard, play, role, players) {
  const w = create({ hard, kind: players > 1 ? 'create' : undefined })
  for (let i = 0; i < players; i++) {
    if (players > 1)
      roster(
        w,
        Array.from({ length: i + 1 }, (_, j) => ({ seat: j + 1, online: true })),
      )
    command(w, { action: 'role', role: (role + i) % roles.length }, i + 1)
  }
  const party = w.heroes.filter((h) => h.online)
  const detail = []
  while (w.phase === 'ready') {
    const start = w.clock
    for (const h of party) {
      if (play !== 'idle') {
        for (let j = 0; j < h.slots.length * 3; j++) {
          const item = recommended(h)
          if (item < 0 || command(w, { action: 'buy', item }, h.seat)) break
        }
        if (h.points) command(w, { action: 'rank', slot: w.stage % 3 }, h.seat)
      }
      command(w, { action: 'start' }, h.seat)
    }
    if (w.phase !== 'battle') throw Error('Party did not depart')
    let downs = 0,
      low = 1
    while (w.phase === 'battle') {
      if (w.clock - start >= HZ * 120) throw Error('Stalled at ' + stages[w.stage].name)
      for (const h of party) {
        if (!h.hp || play === 'idle') continue
        const tick = w.clock + (h.seat - 1) * 5
        if (tick % 11 === 0 && !h.lock && w.enemies.length) command(w, { action: 'attack' }, h.seat)
        if (play === 'attack') continue
        const interval = play === 'casual' ? 32 : 8
        if (tick % interval === 0)
          command(w, { action: 'cast', slot: Math.floor(tick / interval) % 3 }, h.seat)
        if (w.wave === 4 && tick % 23 === 0 && h.level >= 3 && !h.ult)
          command(w, { action: 'ultimate' }, h.seat)
        if (play === 'active' && w.zones.some((z) => z.left <= 5 && danger(z, h)))
          command(w, { action: 'dash' }, h.seat)
      }
      step(w)
      for (const [event] of w.events) if (event === 'down') downs++
      w.events.length = 0
      low = Math.min(low, w.heroes.reduce((sum, u) => sum + u.hp / u.max, 0) / w.heroes.length)
    }
    detail.push({ seconds: (w.clock - start) / HZ, low, downs, cleared: w.phase !== 'lost' })
  }
  return detail
}

console.log('每格为过关数/尝试数、平均用时、队伍最低平均血量、倒地总次数。每组轮换四种起始职业。')
for (const hard of [false, true]) {
  console.log(hard ? '挑战' : '普通', stages.map((s) => s.name).join('  '))
  for (const players of [1, 2, 3, 4]) {
    for (const play of players === 1 ? ['idle', 'attack', 'casual', 'active'] : ['casual', 'active']) {
      const runs = roles.map((_, role) => simulate(hard, play, role, players))
      const cells = stages.map((_, s) => {
        const attempts = runs.map((run) => run[s]).filter(Boolean)
        if (!attempts.length) return '—'
        const total = (key) => attempts.reduce((sum, a) => sum + a[key], 0)
        const avg = (key) => total(key) / attempts.length
        return (
          total('cleared') +
          '/' +
          attempts.length +
          ' ' +
          avg('seconds').toFixed(1) +
          's ' +
          Math.round(avg('low') * 100) +
          '% ' +
          total('downs')
        )
      })
      console.log(players, play.padEnd(6), cells.join(' | '))
    }
  }
}
