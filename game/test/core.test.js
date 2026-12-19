import test from 'node:test'
import assert from 'node:assert/strict'
import { valley, missions } from '../src/maps/valley.js'
import { createWorld, command, step, save, restore, stressWorld, snapshot } from '../src/core/world.js'
import { starsFor } from '../src/core/tactics.js'
import { CAP } from '../src/core/rules.js'
import { route } from '../src/core/path.js'

test('a different map can supply a lane, a custom objective and five cooperating frost archers', () => {
  const map = {
    id: 'fixture',
    gold: 0,
    hp: 1,
    lanes: [
      route([
        [0, 0],
        [500, 0],
      ]),
    ],
    pads: [
      [0, 50],
      [50, 50],
      [100, 50],
      [100, -50],
      [50, -50],
    ],
    initial: Array.from({ length: 5 }, (_, i) => [i, 0]),
    waves: [{ hp: 300, speed: 1, spawns: [{ at: 0, kind: 0, lane: 0 }] }],
    result: (w) => (w.frame === 3 ? 'won' : null),
  }
  const w = createWorld(map)
  command(w, { action: 'start' })
  step(w)
  assert.equal(w.units.ice[0], 40)
  const x = w.units.x[0]
  step(w)
  assert.equal(w.units.x[0], x)
  step(w)
  assert.equal(w.phase, 'won')
})
for (const map of missions)
  for (const { heroic, loot } of [false, true].flatMap((heroic) =>
    [false, true].map((loot) => ({ heroic, loot })),
  )) {
    test(
      map.name +
        (heroic ? ' elite' : ' normal') +
        (loot ? ' with relics' : ' without relics') +
        ' can be cleared using only earned funds',
      () => {
        const w = createWorld(map, { heroic, seed: 73, loot })
        const order = [6, 14, 2, 10, 5, 13, 1, 9, 4, 12, 0, 8, 3, 11, 7, 15]
        // Cover mixed parties in every region and keep the original four-guard strategy viable.
        const lineup = [0, 4, 7].includes(map.index) ? [7, 6, 2, 3, 1, 5, 4, 0] : [2, 1, 0, 3]
        function build(n) {
          for (const slot of order.slice(0, n))
            if (!w.buildings[slot])
              command(w, { action: 'build', slot, type: lineup[slot % lineup.length] })
        }
        function train() {
          for (const slot of order) {
            const b = w.buildings[slot]
            if (b && b.level < 3)
              command(w, {
                action: 'upgrade',
                slot,
                branch: b.level === 2 ? (b.type === 1 ? 2 : 1) : undefined,
              })
          }
        }
        for (const [wave] of map.waves.entries()) {
          if (w.draft.length) {
            assert.equal(new Set(w.draft).size, 3)
            const id =
              ['shatter', 'hunt', 'fury', 'forge', 'gold', 'storm', 'eagle'].find((key) =>
                w.draft.includes(key),
              ) || w.draft[0]
            assert.equal(command(w, { action: 'draft', id, wave }), undefined)
          }
          build(10)
          train()
          train()
          if (w.buildings[order[9]]?.level === 3) {
            build(16)
            train()
          }
          if ((map.condition === 'cargo' ? [0, 4, 8] : [0, 2, 6]).includes(wave))
            assert.equal(command(w, { action: 'bounty', active: true, wave }), undefined)
          assert.ok(w.gold >= 0)
          assert.equal(command(w, { action: 'start' }), undefined)
          for (let i = 0; i < 1600 && w.phase === 'battle'; i++) {
            step(w)
            if (w.time === 150) command(w, { action: 'spell' })
            if (w.time >= 120 && w.time % 40 === 0 && w.energy === 100 && w.count) {
              const j = w.units.id.findIndex(Boolean)
              command(w, { action: 'meteor', x: w.units.x[j], y: w.units.y[j] })
            }
            w.events.length = 0
          }
        }
        assert.equal(w.phase, 'won')
        assert.equal(w.wave, 12)
        assert.equal(w.contracts, 3)
        assert.equal(new Set(w.relics).size, loot ? 6 : 0)
        assert.equal(w.drills, loot ? 0 : 6)
        assert.ok(w.hp > 0)
        if (!heroic) assert.equal(starsFor(w), 3)
      },
    )
  }
test('build, upgrade, invalid commands and sell', () => {
  const w = createWorld(valley)
  command(w, { action: 'build', slot: 0, type: 0 })
  for (const [slot, type] of [
    [0, 2],
    [-1, 1],
    [1, '1'],
    [4, 8],
    [4, -1],
    [42, 3],
  ])
    assert.ok(command(w, { action: 'build', slot, type }))
  assert.equal(w.gold, 170)
  command(w, { action: 'upgrade', slot: 0 })
  assert.equal(w.buildings[0].level, 2)
  const balance = w.gold
  assert.ok(command(w, { action: 'upgrade', slot: 0 }))
  assert.equal(w.gold, balance)
  command(w, { action: 'sell', slot: 0 })
  assert.equal(w.buildings[0], null)
  assert.equal(w.gold, balance + 105)
})
test('offline save resumes deterministic simulation', () => {
  const w = createWorld(valley)
  command(w, { action: 'start' })
  for (let j = 0; j < 134; j++) step(w)
  command(w, { action: 'spell' })
  assert.ok(command(w, { action: 'spell' }))
  const copy = restore(valley, save(w))
  for (let j = 0; j < 450; j++) {
    step(w)
    step(copy)
  }
  assert.equal(w.phase, 'ready')
  assert.equal(save(copy), save(w))
})
test('unprotected lanes lose, funded defense can win every wave', () => {
  for (const strong of [false, true]) {
    const w = createWorld(valley)
    w.buildings = w.buildings.map((_, i) => (strong ? { type: 1 + (i % 3), level: 3, cd: 0 } : null))
    for (let i = 0; i < 15000 && ['ready', 'battle'].includes(w.phase); i++) {
      if (w.draft.length) command(w, { action: 'draft', wave: w.wave, id: w.draft[0] })
      if (w.phase === 'ready') command(w, { action: 'start' })
      step(w)
    }
    assert.equal(w.phase, strong ? 'won' : 'lost')
  }
})
test('sustained entity churn and capacity', () => {
  const w = stressWorld(valley, 10000)
  for (let i = 0; i < 500; i++) step(w)
  assert.equal(snapshot(w).mobs.length, CAP)
  assert.ok(w.kills > 0)
})
