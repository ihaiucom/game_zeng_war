import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { create, step, snapshot, command, roster, restore, save } from '../src/elements/engine.js'
import { area, roles, recipe, spells, stages, monsters, distance } from '../src/elements/rules.js'
import { danger, hurt } from '../src/elements/magic.js'
import { gameById } from '../src/platform/catalog.js'

test('both expedition bundles provide every playable model, prop and clip', () => {
  for (const file of Object.values(gameById('elements').bundles)) {
    const files = unzipSync(readFileSync(new URL('../assets/' + file, import.meta.url)))
    const pack = JSON.parse(new TextDecoder().decode(files['pack.json']))
    for (const key of ['ward', 'seal', 'curse', 'fire', 'fork', 'star', 'spiral'])
      assert.ok(files[pack.overlays[key]].length > 0)
    for (const name of ['vertices.bin', 'indices.bin', 'poses.bin']) assert.ok(files[name].length)
    for (const name of [
      'gate',
      'crystal',
      'brazier',
      'lion',
      'banner',
      'rock',
      'tree',
      'pine',
      'oak',
      'grass',
      'plinth',
      'nova',
      'bomb',
    ])
      assert.ok(pack.models[name], name)
    for (const name of [
      ...roles.map((r) => r.model),
      ...stages.map((s) => s.model),
      ...monsters.map((m) => m[1]),
    ]) {
      const model = pack.models[name]
      for (const anim of ['stand', 'walk', 'attack', 'death'])
        assert.ok(model.clips[anim].samples > 0, name + ' ' + anim)
      assert.ok(model.size[2] > 0)
    }
  }
})
test('15 unordered recipes equip, cast, spend mana and reject immediate recasts', () => {
  const ids = new Set()
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) ids.add(recipe(i, j))
  assert.deepEqual([...ids].sort(), Object.keys(spells).sort())
  for (const id of ids) {
    const w = create(),
      h = w.heroes[0]
    assert.equal(command(w, { action: 'equip', id, slot: 0 }), undefined)
    assert.equal(new Set(h.deck).size, 3)
    command(w, { action: 'start' })
    const enemy = w.enemies[0]
    Object.assign(enemy, { x: h.x + 35, y: h.y, max: 500, hp: 500 })
    h.hp -= 200
    const c = { action: 'cast', slot: 0 }
    h.mp = 0
    assert.equal(command(w, c), '法力不足')
    h.mp = 100
    assert.equal(command(w, c), undefined, id)
    assert.equal(h.cd[0], spells[id].cd)
    assert.equal(h.mp, 100 - spells[id].mana + (id === '14' ? 12 : 0))
    assert.ok(h.hp > h.max - 200 || h.shield || h.haste || enemy.hp < 500, id)
    assert.equal(command(w, c), '技能冷却中')
    const hp = h.hp / h.max
    assert.equal(command(w, { action: 'buy', item: 1 }), undefined)
    assert.ok(Math.abs(h.hp / h.max - hp) < 0.002)
    assert.ok(h.cd[0] > 0)
  }
})
test('crew swaps only with bots, spends its own gold and cannot control another seat', () => {
  const w = create({ kind: 'create' })
  roster(w, [
    { seat: 1, online: true },
    { seat: 2, online: false },
  ])
  const [mage, tank] = w.heroes
  command(w, { action: 'role', role: 3, seat: 2 }, 1)
  assert.equal(mage.role, 3)
  assert.equal(w.heroes[3].role, 0)
  command(w, { action: 'role', role: 1 }, 1)
  assert.equal(tank.role, 1)
  assert.ok(command(w, { action: 'buy', item: 1 }, 2))
  assert.ok(command(w, { action: 'equip', slot: 1, id: '__proto__' }))
  assert.ok(command(w, { action: 'buy', item: -1 }))
  command(w, { action: 'buy', item: 1, seat: 2 })
  assert.equal(mage.max, roles[1].hp + 160)
  assert.equal(mage.gold, 10)
  assert.equal(tank.gold, 90)
  assert.ok(command(w, { action: 'buy', item: 1 }))
  assert.ok(!restore(save(w)))
})
test('movement stays on the arena, stale directions stop, dashes prevent damage and rescue takes time', () => {
  const w = create(),
    h = w.heroes[0]
  command(w, { action: 'start' })
  assert.ok(command(w, { action: 'dir', x: Infinity, y: 1 }))
  assert.ok(command(w, { action: 'cast', slot: { toString: null } }))
  command(w, { action: 'move', x: 2000, y: 2000 })
  assert.ok(area(h.to.x, h.to.y) <= 1.00001)
  command(w, { action: 'dir', x: 1, y: 1 })
  for (let i = 0; i < 10; i++) step(w)
  assert.equal(h.dir, null)
  const old = { ...h }
  command(w, { action: 'dash' })
  assert.ok(distance(h, old) > 90)
  hurt(w, h, 9999)
  assert.equal(h.hp, old.hp)
  assert.ok(command(w, { action: 'dash' }))
  w.enemies = []
  w.next = 100
  h.immune = 0
  hurt(w, h, 9999)
  assert.equal(h.hp, 0)
  const friend = w.heroes[1]
  Object.assign(friend, { x: h.x - 25, y: h.y })
  for (let i = 0; i < 35; i++) step(w)
  assert.equal(h.hp, 0)
  step(w)
  assert.equal(h.hp, Math.round(h.max * 0.4))
  assert.equal(friend.saves, 1)
})
test('boss casts allow a window for dodge, damage or interrupt', () => {
  for (let stage = 0; stage < 5; stage++) {
    const w = create()
    w.stage = stage
    command(w, { action: 'start' })
    // Keep allied frost spells from freezing the boss before the forced telegraph.
    for (const hero of w.heroes) hero.cd.fill(10)
    w.heroes[0].cd.fill(0)
    w.wave = 3
    w.enemies = []
    w.next = 1
    step(w)
    const boss = w.enemies[0],
      h = w.heroes[0]
    assert.ok(boss.boss)
    boss.special = 1
    step(w)
    assert.ok(w.zones.length > 0 && w.zones[0].left > 15)
    const z = w.zones[0]
    assert.ok(danger(z, z))
    assert.equal(z.cross, stage === 3 || stage === 4)
    if (stage === 2) assert.ok(w.enemies.some((m) => m.kind === 4))
    h.x = boss.x + 40
    h.y = boss.y
    h.lock = boss.id
    command(w, { action: 'cast', slot: 2 })
    assert.ok(boss.resolve > 0)
    assert.equal(w.zones.length, 0)
  }
  const w = create()
  command(w, { action: 'start' })
  const h = w.heroes[0]
  w.zones = [{ x: h.x, y: h.y, r: 90, left: 2, damage: 100 }]
  step(w)
  assert.equal(h.hp, h.max)
  step(w)
  assert.equal(h.hp, h.max - 100)
})
test('solo restore pauses time, drains events, preserves all stats and can lose and restart', () => {
  const w = create()
  command(w, { action: 'start' })
  for (let i = 0; i < 58; i++) step(w)
  const restored = restore(save(w))
  assert.ok(snapshot(w).events.length)
  assert.deepEqual(snapshot(w), snapshot(restored))
  for (let i = 0; i < 30; i++) {
    step(w)
    step(restored)
  }
  assert.deepEqual(snapshot(w), snapshot(restored))
  assert.ok(!restore('{"map":{}}'))
  w.heroes.forEach((h) => (h.hp = 0))
  step(w)
  assert.equal(w.phase, 'lost')
  assert.equal(create({}, w).phase, 'ready')
})
for (const hard of [false, true])
  test('active solo play clears every encounter with all four classes, hard=' + hard, () => {
    for (let role = 0; role < 4; role++) {
      const w = create({ hard }),
        h = w.heroes[0]
      command(w, { action: 'role', role })
      const waves = new Set()
      for (let i = 0; i < 12000; i++) {
        if (w.phase === 'ready') {
          if (h.points) command(w, { action: 'rank', slot: 0 })
          for (const item of [0, 1, 3, 2]) command(w, { action: 'buy', item })
          command(w, { action: 'start' })
        }
        if (w.phase !== 'battle') break
        waves.add(w.stage * 4 + w.wave)
        if (i % 5 === 0) {
          if (w.wave === 4 && !h.ult && h.level >= 3) command(w, { action: 'ultimate' })
          if (!h.lock && w.enemies.length) command(w, { action: 'lock', id: w.enemies[0].id })
          command(w, { action: 'cast', slot: (i / 5) % 3 })
          if (w.zones.some((z) => z.left <= 4)) command(w, { action: 'dash' })
        }
        step(w)
        w.events.length = 0
      }
      assert.equal(w.phase, 'won', roles[role].name)
      assert.equal(waves.size, 20)
      assert.equal(h.level, 6)
      assert.equal(h.points + h.ranks.reduce((v, n) => v + n - 1, 0), 5)
      assert.equal(
        w.heroes.reduce((sum, u) => sum + u.kills, 0),
        w.kills,
      )
    }
  })
