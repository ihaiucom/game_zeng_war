import test from 'node:test'
import assert from 'node:assert/strict'
import { missions } from '../src/maps/valley.js'
import { command, createWorld, save, restore, snapshot, step } from '../src/core/world.js'
import { windPad, highTide, eclipseIn, fieldRules } from '../src/core/conditions.js'
import { power } from '../src/core/tactics.js'
import { HZ } from '../src/core/rules.js'
import { unlocked, record } from '../src/campaign.js'
import { themes } from '../src/view/3d/themes.js'
import { panorama } from '../src/view/frontier-art.js'
import { landscape, runeTextures } from '../src/view/3d/land.js'
import { maxObjects } from '../src/view/3d/batches.js'

test('shared rune atlas initializes without a map and all nine landscapes fit the instance buffer', (t) => {
  const noop = () => {},
    gradient = () => ({ addColorStop: noop })
  const context = {
    translate: noop,
    beginPath: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    rotate: noop,
    moveTo: noop,
    lineTo: noop,
    closePath: noop,
    fillRect: noop,
    createRadialGradient: gradient,
    createLinearGradient: gradient,
  }
  globalThis.document = {
    createElement: () => ({
      getContext() {
        return { ...context, canvas: this }
      },
    }),
  }
  t.after(() => {
    delete globalThis.document
  })
  const atlas = runeTextures()
  assert.equal(atlas.length, 6)
  assert.ok(atlas.every((c) => c.width === 256 && c.height === 256))
  for (const map of missions) {
    const land = landscape(map)
    assert.ok(land.objects.length > 0 && land.objects.length + 1200 < maxObjects)
    assert.ok(land.verts.every(Number.isFinite))
  }
})

const find = (id) => missions.find((m) => m.condition === id)
function battle(condition, kind = 0, extra = {}) {
  const map = find(condition)
  const wave = {
    ...map.waves[0],
    trait: '',
    hp: 500,
    speed: 1,
    spawns: [{ at: 0, kind, lane: 0, ...extra }],
  }
  const w = createWorld({
    ...map,
    initial: [],
    waves: [wave],
    result(w) {
      return !w.count && w.spawned === 1 ? 'won' : null
    },
  })
  assert.equal(command(w, { action: 'start' }), undefined)
  step(w)
  return w
}
function run(w, t) {
  for (let i = 0; i < t; i++) step(w)
}
test('each region starts unlocked, then progresses independently', () => {
  assert.equal(missions.length, 9)
  assert.equal(new Set(missions.map((m) => m.id)).size, 9)
  assert.equal(new Set(missions.flatMap((m) => m.waves.map((v) => v.name))).size, 108)
  for (const i of [0, 3, 6]) {
    assert.equal(unlocked(missions[i]), true)
    assert.equal(unlocked(missions[i + 1]), false)
    const w = createWorld(missions[i])
    w.phase = 'won'
    record(w, w.map)
    assert.ok(unlocked(missions[i + 1]))
    assert.equal(unlocked(missions[i + 2]), false)
  }
})
test('new chapters have art, valid lanes, walkable approaches and lamps clear of build slots', () => {
  for (const m of missions.slice(3)) {
    assert.ok(fieldRules[m.condition])
    assert.match(panorama(m.condition), /<svg/)
    for (const [i, [x, y]] of m.pads.entries()) {
      for (const [a, b] of m.pads.slice(i + 1)) assert.ok(Math.hypot(x - a, y - b) >= 90, m.name)
      for (const [a, b] of themes[m.index].lamps)
        assert.ok(Math.hypot(Math.abs(x) - a, Math.abs(y) - b) > 48, m.name)
    }
    for (const l of m.lanes) {
      assert.equal(Math.hypot(l.nodes.at(-1).x, l.nodes.at(-1).y), 0)
      assert.ok(l.nodes.every((p, i) => !i || p.d > l.nodes[i - 1].d))
    }
    for (const v of m.waves) {
      assert.ok(v.lanes.every((l) => l >= 0 && l < m.lanes.length))
      assert.ok(v.spawns.every((p, i) => !i || p.at > v.spawns[i - 1].at))
      assert.ok(v.boss === Boolean(v.counts[3]))
    }
  }
})
test('tidal acceleration follows battle time, including after save and restore', () => {
  const w = battle('tide')
  const slow = w.units.d[0]
  run(w, 4 * HZ - 2)
  const copy = restore(w.map, save(w))
  assert.equal(highTide(w.time), false)
  const d = w.units.d[0]
  step(w)
  step(copy)
  assert.ok(highTide(w.time))
  assert.ok(w.units.d[0] - d > slow * 1.7)
  assert.equal(save(w), save(copy))
  run(w, 2 * HZ)
  assert.equal(highTide(w.time), false)
})
test('four carriers per wave, purse only awarded before the halfway point', () => {
  for (const v of find('cargo').waves)
    assert.equal(v.spawns.filter((p) => p.cargo && p.kind === 1).length, 4)
  for (const delayed of [false, true]) {
    const w = battle('cargo', 1, { cargo: true })
    if (delayed) {
      w.units.d[0] = w.map.lanes[0].length / 2
      step(w)
    }
    const u = w.units
    assert.equal(snapshot(w).mobs[0][7], delayed ? 0 : 1)
    u.hp[0] = 1
    command(w, { action: 'meteor', x: u.x[0], y: u.y[0] })
    assert.equal(w.cargoGold, delayed ? 0 : 18)
    assert.equal(w.gold, w.map.gold + 3 + w.cargoGold)
  }
})
test('a killed iron guard delays completion, shards survive the initial attack and give no gold', () => {
  const w = battle('split', 2)
  w.units.hp[0] = 1
  command(w, { action: 'spell' })
  assert.equal(w.count, 0)
  const copy = restore(w.map, save(w))
  step(copy)
  assert.equal(copy.phase, 'battle')
  assert.equal(copy.shardCount, 2)
  assert.equal(copy.count, 2)
  assert.equal(snapshot(copy).mobs.filter((m) => m[7] === 2).length, 2)
  copy.units.hp.fill(1)
  command(copy, { action: 'meteor', x: copy.units.x[0], y: copy.units.y[0] })
  step(copy)
  assert.equal(copy.phase, 'won')
  assert.equal(copy.gold, w.gold + copy.last.bonus)
})
test('wind rotates every wave, with identical bonuses in preview, simulation and snapshots', () => {
  const w = createWorld(find('wind'))
  for (let i = 0; i < 12; i++) {
    w.wave = i
    w.phase = 'ready'
    const slots = w.buildings.map((_, j) => j).filter((j) => windPad(w, j))
    assert.equal(slots.length, 4)
    const slot = slots[0]
    const stats = power(w, 2, 1, 0, undefined, slot)
    assert.equal(stats.range, w.posts[slot] === 'ridge' ? 258 : 218)
    assert.equal(stats.gap, w.posts[slot] === 'spring' ? 14 : 17)
    assert.equal(command(w, { action: 'start' }), undefined)
    assert.deepEqual(power(snapshot(w), 2, 1, 0, undefined, slot), stats)
    assert.ok(!windPad({ ...w, phase: 'ready' }, slot))
  }
})
test('thunder locks ground coordinates for 1.5 seconds and resumes without double damage', () => {
  const w = battle('storm')
  run(w, 3 * HZ - 1)
  const locked = { ...w.strike }
  assert.equal(locked.at, 4.5 * HZ)
  const copy = restore(w.map, save(w))
  run(w, 29)
  assert.deepEqual(w.strike, locked)
  assert.equal(w.units.hp[0], 500)
  step(w)
  run(copy, 30)
  assert.equal(w.units.hp[0], 225)
  assert.equal(w.strike, null)
  assert.equal(save(w), save(copy))
  assert.equal(w.events.filter((e) => e[0] === 'thunder').length, 1)
})
test('eclipse skips frozen enemies and does not stack shields, last wave has one sovereign', () => {
  assert.equal(find('eclipse').waves.at(-1).counts[3], 1)
  for (const frozen of [true, false]) {
    const w = battle('eclipse')
    run(w, 5 * HZ - 2)
    assert.equal(eclipseIn(w.time), 1)
    if (frozen) command(w, { action: 'spell' })
    step(w)
    assert.equal(w.units.shield[0], frozen ? 0 : 125)
    run(w, 7 * HZ)
    assert.equal(w.units.shield[0], 125)
  }
})
