import test from 'node:test'
import assert from 'node:assert/strict'
import { route } from '../src/core/path.js'
import { createWorld, command, step, restore, save, snapshot } from '../src/core/world.js'
import { power } from '../src/core/tactics.js'
import { HZ, towers } from '../src/core/rules.js'
import { missions } from '../src/maps/valley.js'
import { relief } from '../src/view/relief.js'
import { themes } from '../src/view/3d/themes.js'

function arena(types, kinds = [0], hp = 500) {
  const w = createWorld({
    id: 'arena',
    gold: 1500,
    hp: 30,
    lanes: [
      route([
        [0, 0],
        [900, 0],
      ]),
    ],
    pads: types.map((_, i) => [60, 45 * i]),
    initial: types.map((type, i) => [i, type]),
    rewards: [1, 3, 5, 7],
    waves: Array.from({ length: 9 }, () => ({
      bonus: 0,
      hp,
      speed: 1,
      spawns: kinds.map((kind) => ({ at: 0, lane: 0, kind })),
    })),
    result: () => null,
  })
  return w
}
function start(w) {
  assert.equal(command(w, { action: 'start' }), undefined)
  step(w)
}
function ticks(w, n) {
  for (let i = 0; i < n; i++) step(w)
}
function loot(w, active) {
  assert.equal(command(w, { action: 'loot', active }), undefined)
}
test('draft is opt-in and switching modes never grants two rewards for a wave', () => {
  const w = arena([0], [0], 1)
  assert.equal(w.loot, false)
  start(w)
  assert.equal(w.drills, 1)
  assert.equal(w.phase, 'ready')
  assert.deepEqual(w.draft, [])
  loot(w, true)
  assert.equal(restore(w.map, save(w)).loot, true)
  start(w)
  start(w)
  assert.equal(w.draft.length, 3)
  const id = w.draft[0]
  assert.equal(command(w, { action: 'draft', id, wave: 3 }), undefined)
  start(w)
  start(w)
  const stale = { action: 'draft', id: w.draft[0], wave: 5 }
  loot(w, false)
  loot(w, true)
  loot(w, false)
  assert.ok(command(w, stale))
  assert.equal(w.drills, 2)
  assert.deepEqual(w.relics, [id])
  assert.deepEqual(restore(w.map, save(w)).draft, [])
  start(w)
})
test('old pending choices convert to training and claimed rewards remain', () => {
  const w = arena([4], [0], 1)
  loot(w, true)
  start(w)
  command(w, { action: 'draft', id: w.draft[0], wave: 1 })
  start(w)
  start(w)
  const data = JSON.parse(save(w))
  delete data.state.loot
  delete data.state.drills
  delete data.state.buildings[0].xp
  delete data.data.poison
  const r = restore(w.map, JSON.stringify(data))
  assert.equal(r.loot, false)
  assert.equal(r.drills, 1)
  assert.deepEqual(r.draft, [])
  assert.deepEqual(r.relics, w.relics)
  start(r)
  assert.equal(r.buildings[0].xp, 1)
})
test('only guards who attacked earn veteran ranks, with identical snapshot and simulation stats', () => {
  const w = arena([1, 5], [0], 1)
  for (let n = 1; n <= 8; n++) {
    start(w)
    const v = power(w, 1, 1, 0, undefined, 0)
    assert.equal(w.buildings[1].xp, 0)
    assert.equal(v.rank, n < 2 ? 0 : n < 5 ? 1 : n < 8 ? 2 : 3)
    assert.equal(v.range, towers[1].range + 22 + 4 * w.drills + (n >= 5 ? 12 : 0))
    assert.equal(v.gap, n < 8 ? 31 : 28)
    assert.deepEqual(power(snapshot(w), 1, 1, 0, undefined, 0), v)
  }
  command(w, { action: 'sell', slot: 0 })
  command(w, { action: 'build', slot: 0, type: 1 })
  assert.equal(w.buildings[0].xp, 0)
})
test('poison deals six ticks across save/restore and prevents a priest from healing the victim', () => {
  const w = arena([4], [0, 5])
  start(w)
  const u = w.units
  assert.equal(u.poison[0], 3 * HZ)
  w.buildings[0].cd = 200
  ticks(w, 29)
  const copy = restore(w.map, save(w))
  for (const b of [w, copy]) {
    ticks(b, 31)
    const t = b.units
    assert.equal(t.hp[0], 500 - 18 - 6 * 6)
    assert.equal(t.poison[0], 0)
    ticks(b, 59)
    assert.equal(t.hp[0], 500)
  }
  assert.equal(save(w), save(copy))
})
test('holy mark increases allies’ direct damage, and judgment replenishes spell energy', () => {
  const w = arena([5, 3])
  w.buildings[0].branch = 2
  w.energy = 10
  start(w)
  assert.equal(w.units.expose[0], 45)
  assert.equal(w.buildings[1].damage, Math.round(12 * 1.45))
  assert.equal(w.energy, 12)
  assert.equal(snapshot(w).mobs[0][8], 2)
})
test('shock rewinds ordinary enemies along their lane and stuns bosses without moving them', () => {
  const w = arena([6], [0, 3])
  w.buildings[0].branch = 2
  start(w)
  ticks(w, 45)
  const before = w.units.d[0]
  step(w)
  assert.ok(w.units.d[0] < before - 30)
  assert.ok(w.units.d[1] > 70)
  assert.deepEqual(Array.from(w.units.ice.slice(0, 2)), [HZ, HZ / 2])
})
test('spellbreakers prioritize shield bearers and can silence a healer before its pulse', () => {
  const w = arena([7], [0, 6])
  start(w)
  assert.equal(w.units.hp[0], 500)
  assert.equal(w.units.shield[1], 0)
  assert.equal(w.units.hp[1], w.units.max[1] - 52)
  const second = arena([7], [0, 5])
  second.buildings[0].branch = 2
  command(second, { action: 'aim', slot: 0, aim: 3 })
  start(second)
  second.units.hp[0] = 355
  ticks(second, 59)
  assert.ok(second.units.silence[1] > 0)
  assert.equal(second.units.hp[0], 355)
})
test('fliers resist slows, and poison interrupts a ghost’s one crossing attempt', () => {
  const w = arena([], [4, 7, 7])
  start(w)
  const u = w.units
  u.slow[0] = 40
  u.d[1] = u.d[2] = 449
  u.poison[2] = u.tick[2] = 10
  step(w)
  assert.ok(u.d[0] > 6.8)
  assert.ok(u.d[1] > 530 && u.d[2] < 455)
  u.d[1] = 449
  u.ice[0] = 20
  const at = u.d[0]
  step(w)
  assert.ok(u.d[1] < 455)
  assert.equal(u.d[0], at)
})
test('every map has distinct relief and reinforcements, while roads, lamps and pads remain grounded', () => {
  const fingerprints = new Set(),
    formations = new Set()
  for (const m of missions) {
    const h = relief(m)
    assert.equal(Math.abs(h(0, 0)), 0)
    for (const [x, y] of [...m.pads, ...themes[m.index].lamps]) assert.equal(Math.abs(h(x, y)), 0)
    for (const lane of m.lanes) for (const { x, y } of lane.nodes) assert.equal(Math.abs(h(x, y)), 0)
    const heights = []
    for (let y = 0; y < 320; y += 24) for (let x = 0; x < 550; x += 24) heights.push(Math.round(h(x, y)))
    assert.ok(heights.some((z) => Math.abs(z) > 5))
    fingerprints.add(heights.join(','))
    const troops = m.waves.flatMap((w) => w.spawns.map((s) => s.kind))
    assert.equal(new Set(troops).size, 8)
    formations.add(troops.join(''))
    const w = createWorld(m)
    // Isolate permanent sites from the rotating temporary wind bonus.
    w.condition = undefined
    for (const [slot, post] of m.posts.entries()) {
      const v = power(w, 1, 1, 0, undefined, slot)
      assert.equal(v.range, 170 + (post === 'ridge' ? 40 : 0))
      assert.equal(v.damage, post === 'forge' ? 42 : 34)
      assert.equal(v.gap, post === 'spring' ? 25 : 31)
    }
  }
  assert.equal(fingerprints.size, missions.length)
  assert.equal(formations.size, missions.length)
})
