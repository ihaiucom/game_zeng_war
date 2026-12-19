import test from 'node:test'
import assert from 'node:assert/strict'
import { valley, missions } from '../src/maps/valley.js'
import { createWorld, command, step, snapshot, save, restore } from '../src/core/world.js'
import { bountyReward, countTypes, power, starsFor } from '../src/core/tactics.js'

const issue = (w, action, params = {}) => command(w, { action, ...params })
test('specializations are paid once, preserve aim and unlock distinct abilities', () => {
  for (let type = 0; type < 8; type++)
    for (const branch of [1, 2]) {
      const w = createWorld(valley)
      w.gold = 1000
      const slot = 1
      issue(w, 'build', { type, slot })
      assert.ok(issue(w, 'upgrade', { slot, branch }))
      issue(w, 'upgrade', { slot })
      const before = w.gold
      for (const invalid of [undefined, '1', -1, 0, 3])
        assert.ok(issue(w, 'upgrade', { slot, branch: invalid }))
      assert.equal(w.gold, before)
      assert.equal(issue(w, 'upgrade', { slot, branch }), undefined)
      assert.ok(issue(w, 'upgrade', { slot, branch }))
      issue(w, 'aim', { slot, aim: 2 })
      assert.deepEqual(snapshot(restore(valley, save(w))).buildings[slot], [type, 3, branch, 2, 0, 0])
    }
  const w = createWorld(valley)
  assert.equal(power(w, 0, 1).freeze, 5)
  issue(w, 'build', { type: 0, slot: 2 })
  assert.equal(power(w, 0, 3, 2).freeze, 2)
  assert.equal(countTypes(snapshot(w).buildings)[0], 3)
  assert.equal(power(w, 0, 3, 1).arrows, 2)
  assert.equal(power(w, 1, 3, 1).radius, 105)
  assert.equal(power(w, 2, 3, 1).jumps, 6)
  assert.equal(power(w, 3, 3, 2).gap, 5)
})
test('draft, reroll and bounty are deterministic, duplicate selections cannot pay twice', () => {
  const w = createWorld(valley, { loot: true })
  assert.equal(issue(w, 'bounty', { active: true, wave: 0 }), undefined)
  issue(w, 'build', { slot: 6, type: 2 })
  issue(w, 'build', { slot: 14, type: 1 })
  issue(w, 'start')
  assert.ok(issue(w, 'bounty', { wave: 1, active: false }))
  for (let i = 0; i < 800 && w.phase === 'battle'; i++) {
    step(w)
    if (w.time === 150) issue(w, 'spell')
  }
  assert.equal(w.last.clean, true)
  assert.equal(w.last.bonus, valley.waves[0].bonus + bountyReward(1))
  assert.equal(w.contracts, 1)
  assert.ok(issue(w, 'start'))
  const copy = restore(valley, save(w)),
    first = w.draft
  for (const game of [copy, w]) {
    assert.equal(issue(game, 'reroll', { wave: 1 }), undefined)
    assert.ok(issue(game, 'reroll', { wave: 1 }))
    assert.ok(game.draft.every((id) => !first.includes(id)))
    const id = game.draft[0]
    assert.ok(issue(game, 'draft', { wave: 0, id }))
    assert.equal(issue(game, 'draft', { wave: 1, id }), undefined)
    assert.ok(issue(game, 'draft', { wave: 1, id }))
    assert.equal(game.relics.length, 1)
  }
  assert.equal(save(w), save(copy))
})
test('meteor validates coordinates, misses are free, hit breaks wards and spends energy', () => {
  const w = createWorld(valley)
  w.wave = 2
  issue(w, 'start')
  step(w)
  step(w)
  const i = w.units.kind.findIndex((k) => k === 2)
  assert.ok(w.units.shield[i] > 0)
  const { x, y } = w.units
  for (const a of [NaN, '100', Infinity, 4000, 0]) assert.ok(issue(w, 'meteor', { x: a, y: 0 }))
  assert.equal(w.energy, 100)
  assert.equal(issue(w, 'meteor', { x: x[i], y: y[i] }), undefined)
  assert.equal(w.units.shield[i], 0)
  assert.ok(w.energy < 100)
  assert.equal(w.casts, 1)
})
test('camp supplies have a single budget per wave and repairs are limited', () => {
  const w = createWorld(valley)
  w.hp = 27
  assert.ok(issue(w, 'supply', { wave: 0, id: 'mana' }))
  assert.equal(issue(w, 'supply', { wave: 0, id: 'repair' }), undefined)
  assert.equal(w.hp, 30)
  assert.equal(w.repairs, 1)
  assert.equal(w.gold, 130)
  assert.ok(issue(w, 'supply', { wave: 0, id: 'banner' }))
  issue(w, 'start')
  assert.ok(issue(w, 'supply', { wave: 1, id: 'repair' }))
  assert.equal(starsFor({ phase: 'won', hp: 19, contracts: 3 }), 2)
  assert.equal(starsFor({ phase: 'lost', hp: 0, contracts: 3 }), 0)
})
test('chapter maps expose different routes, boss mechanics and 16 accessible slots', () => {
  assert.equal(new Set(missions.map((m) => Math.round(m.lanes[0].length))).size, missions.length)
  for (const map of missions) {
    assert.equal(map.pads.length, 16)
    for (const [x, y] of map.pads) {
      assert.ok(Math.hypot(x, y) > 105, 'guard overlaps core')
      assert.ok(
        !map.lanes.some((l) => l.nodes.some((p) => Math.hypot(x - p.x, y - p.y) < 48)),
        'guard overlaps path',
      )
    }
    assert.deepEqual(
      new Set(map.waves.filter((v) => v.boss).map((v) => v.trait)),
      new Set(['quake', 'wrath', 'rally']),
    )
    for (const [i, wave] of map.waves.entries()) {
      assert.equal(
        wave.counts.reduce((a, b) => a + b),
        wave.spawns.length,
      )
      assert.equal(wave.boss, (i + 1) % 4 === 0)
      assert.ok(wave.spawns.every((p) => map.lanes[p.lane]))
    }
  }
})
