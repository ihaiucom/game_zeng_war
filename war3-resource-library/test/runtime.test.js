import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { out } from '../tools/assets.js'
import { movementData } from '../tools/terrain.js'
import { newTerrain, makePathing, at } from '../shared/terrain.js'
import { placement } from '../shared/placements.js'
import { prepareRun, tickRun, order, halt } from '../web/mapRuntime.js'
import { canStand, distance, formUp } from '../web/navigation.js'
import { armSkill, learnSkill, requestCast, blockedReason, active, kindOf } from '../web/runSkills.js'
import { kill } from '../web/runUnits.js'
import { setAutomation } from '../web/runAI.js'

const catalog = {
  sets: { L: { tiles: ['Ldrt'], cliffs: ['CLdi'], water: { height: -0.7 } } },
  tiles: { Ldrt: { walk: true, build: true, fly: true } },
  cliffs: { CLdi: {} },
}
const file = (name) => path.join(out, name + '.json')
const skip = !fs.existsSync(file('skills'))
const read = (name) => JSON.parse(fs.readFileSync(file(name)))
const index = (name) => new Map(read(name).map((row) => [row.id, row]))
const movement = skip ? null : movementData()
const db = skip
  ? null
  : {
      unit: index('units'),
      skill: index('skills'),
      destructibles: index('destructibles'),
      mechanics: read('mechanics'),
    }
function match(rows, edit) {
  const terrain = newTerrain(catalog, 'L', 32, 32)
  edit?.(terrain)
  terrain.pathing = makePathing(terrain, catalog)
  const objects = rows.map(([id, x, y, opts], i) =>
    placement(
      db.destructibles.has(id) ? 'destructibles' : 'units',
      id,
      'actor' + i,
      i,
      { x, y },
      { acquire: -2, ...opts }
    )
  )
  const w = {
    doc: { terrain, objects },
    movement,
    db,
    selected: new Set(objects.filter((o) => !o.player && o.group === 'units').map((o) => o.key)),
    row: (o) => db.unit.get(o.id) || db.destructibles.get(o.id),
    notify(msg) {
      this.message = msg
    },
    speak() {},
    update() {},
  }
  w.run = prepareRun(w)
  return w
}
const slot = (a, id) => a.skills.find((s) => s.id === id)

test('ground and air respect water and independent footprints, including destroyed trees', { skip }, () => {
  const w = match(
    [
      ['hfoo', -800, 0],
      ['hgry', -800, 200],
      ['ATtr', 0, 0],
      ['hbar', 640, 0],
    ],
    (m) => {
      for (let y = 14; y <= 18; y++)
        for (let x = 12; x <= 14; x++) Object.assign(at(m, x, y), { water: true, w: 2 })
    }
  )
  const sim = w.run,
    [a, air, tree, building] = sim.actors
  const pond = { x: -384, y: 0 }
  assert.equal(canStand(sim, a, pond), false)
  assert.equal(canStand(sim, air, pond), true)
  assert.equal(canStand(sim, a, tree), false)
  assert.equal(canStand(sim, a, { x: building.x + 150, y: building.y }), false)
  const snapshot = sim.m.pathing.slice()
  kill(sim, tree)
  tickRun(w, 0.1)
  assert.equal(canStand(sim, a, tree), true)
  assert.deepEqual(sim.m.pathing, snapshot)
})
test('nine soldiers regroup in each formation after a detour and never overlap', { skip }, () => {
  for (const type of ['line', 'block', 'column', 'wedge']) {
    const w = match([
      ...Array.from({ length: 9 }, (_, i) => ['hfoo', -880 + (i % 3) * 80, Math.floor(i / 3) * 80 - 80]),
      ['ATtr', 0, 0],
    ])
    const sim = w.run,
      units = sim.movers
    sim.formation = type
    const goal = { x: 740, y: 0 }
    const slots = formUp(sim, units, goal)
    assert.equal(slots.length, units.length)
    order(w, goal, null)
    for (let i = 0; i < 390; i++) {
      tickRun(w, 1 / 30)
      for (const a of units) {
        assert.ok(canStand(sim, a, a))
        for (const b of units) if (b !== a) assert.ok(distance(a, b) >= a.radius + b.radius - 0.01)
      }
    }
    for (const { dest } of slots)
      assert.ok(
        units.some((a) => distance(a, dest) < 1),
        type
      )
  }
})
test('a squad files through a narrow opening without crossing painted obstacles', { skip }, () => {
  const w = match(
    Array.from({ length: 6 }, (_, i) => ['hfoo', -840 + Math.floor(i / 3) * 100, ((i % 3) - 1) * 120])
  )
  const m = w.doc.terrain
  for (let y = 0; y < 128; y++) {
    if (y >= 62 && y < 67) continue
    for (let x = 61; x < 65; x++) m.pathing[y * 128 + x] |= 2
  }
  w.run = prepareRun(w)
  order(w, { x: 720, y: 0 }, null)
  for (let i = 0; i < 450; i++) {
    tickRun(w, 1 / 30)
    for (const a of w.run.units) assert.ok(canStand(w.run, a, a))
  }
  for (const a of w.run.units) assert.ok(a.x > 670 && !a.path.length)
})
test('manual casts approach the target, spend mana once, and channel until stopped', { skip }, () => {
  const w = match([
    ['Hamg', -540, 0, { level: 10 }],
    ['ogru', 580, 0, { player: 1 }],
  ])
  const [a, b] = w.run.units,
    s = slot(a, 'AHbz')
  assert.equal(s.rank, 0)
  assert.equal(learnSkill(w, a, s), true)
  assert.equal(a.points, 9)
  armSkill(w, a, s)
  assert.equal(w.run.aim.s, s)
  requestCast(w, a, s, b, null)
  tickRun(w, 0.4)
  assert.equal(a.cast.phase, 'approach')
  assert.equal(a.mana, a.maximumMana)
  tickRun(w, 2.4)
  assert.equal(a.cast.phase, 'channel')
  assert.ok(a.mana < a.maximumMana)
  assert.ok(b.hp < b.max)
  assert.ok(blockedReason(w.run, a, s))
  const hp = b.hp
  halt(w)
  tickRun(w, 2)
  assert.ok(b.hp >= hp)
  assert.equal(w.doc.objects[0].skills.length, 0)
  assert.equal(w.doc.objects[0].x, -540)
})
test(
  'summons, learned ranks and timer survive edit mode but do not change the authored layout',
  { skip },
  () => {
    const w = match([['Hamg', 0, 0, { level: 10 }]])
    const [a] = w.run.units,
      s = slot(a, 'AHwe')
    learnSkill(w, a, s)
    armSkill(w, a, s)
    tickRun(w, 0.9)
    const pet = w.run.units[1]
    assert.equal(pet.parent, a)
    assert.ok(distance(a, pet) > a.radius + pet.radius)
    w.run = prepareRun(w, w.run)
    assert.equal(w.run.units[1], pet)
    assert.equal(slot(w.run.units[0], 'AHwe').rank, 1)
    tickRun(w, 61)
    assert.equal(pet.dead, true)
    w.run = prepareRun(w)
    assert.equal(w.run.units.length, 1)
    assert.equal(slot(w.run.units[0], 'AHwe').rank, 0)
    assert.equal(w.doc.objects.length, 1)
  }
)
test(
  'automatic casting works on both sides without attack orders and honours per-slot overrides',
  { skip },
  () => {
    const hero = { level: 10, skills: [{ id: 'AHbz', level: 1 }] }
    const w = match([
      ['Hamg', -250, 0, hero],
      ['Hamg', 250, 0, { ...hero, player: 1 }],
    ])
    const [a, b] = w.run.units
    setAutomation(w, 'autoAttack', false)
    setAutomation(w, 'autoLearn', false)
    tickRun(w, 1)
    assert.equal(a.mana, a.maximumMana)
    slot(a, 'AHbz').auto = false
    setAutomation(w, 'autoSkills', true)
    tickRun(w, 1.6)
    assert.equal(a.hp < a.max, true)
    assert.equal(b.hp, b.max)
    assert.equal(a.points, 9)
    assert.equal(a.mana, a.maximumMana)
    assert.ok(b.mana < b.maximumMana)
    slot(a, 'AHbz').auto = true
    tickRun(w, 1)
    assert.equal(a.cast.phase, 'channel')
    assert.equal(a.target, null)
    setAutomation(w, 'autoSkills', false)
    tickRun(w, 9)
    assert.equal(a.cast, null)
    assert.equal(b.cast, null)
    assert.ok(slot(b, 'AHbz').ready < w.run.time)
  }
)
test(
  'automatic learning and support target an injured ally, never a hostile or a full-health unit',
  { skip },
  () => {
    const w = match([
      ['Hamg', 0, 0, { level: 10 }],
      ['hmpr', 120, 0],
      ['hfoo', 240, 0, { life: 50 }],
      ['ogru', 310, 0, { life: 40, player: 1 }],
    ])
    const [hero, priest, ally, foe] = w.run.units
    setAutomation(w, 'autoAttack', false)
    setAutomation(w, 'autoSkills', true)
    tickRun(w, 1.5)
    assert.equal(hero.points, 0)
    assert.equal(slot(hero, 'AHbz').rank, 3)
    assert.equal(w.doc.objects[0].skills.length, 0)
    assert.ok(ally.hp > ally.max * 0.5 + 10)
    assert.ok(priest.mana < priest.maximumMana)
    assert.ok(foe.hp < foe.max * 0.4)
  }
)
test(
  'turning off global pursuit halts automatic targets but preserves manual orders and settings',
  { skip },
  () => {
    const w = match([
      ['hfoo', -720, 0],
      ['ogru', 720, 0, { player: 1 }],
    ])
    const [a, b] = w.run.units
    tickRun(w, 0.8)
    assert.equal(a.target, null)
    setAutomation(w, 'pursue', true)
    tickRun(w, 1)
    assert.equal(a.target, b)
    assert.equal(b.target, a)
    assert.ok(a.x > -720)
    setAutomation(w, 'autoAttack', false)
    const x = a.x,
      y = b.x
    tickRun(w, 1)
    assert.equal(a.x, x)
    assert.equal(b.x, y)
    assert.equal(a.target, null)
    assert.equal(b.target, null)
    order(w, b, b)
    setAutomation(w, 'autoAttack', false)
    tickRun(w, 5)
    assert.ok(b.hp < b.max)
    assert.equal(a.hp, a.max)
    w.run = prepareRun(w)
    assert.equal(w.run.autoAttack, false)
    assert.equal(w.run.pursue, true)
  }
)
test(
  'manual movement is not interrupted by global casting or pursuit, and hold never chases',
  { skip },
  () => {
    const w = match([
      ['Hamg', -300, 0, { level: 10 }],
      ['ogru', 480, 0, { player: 1 }],
    ])
    const [a, b] = w.run.units
    setAutomation(w, 'autoSkills', true)
    setAutomation(w, 'pursue', true)
    b.hold = true
    order(w, { x: -1080, y: 0 }, null, 'move')
    tickRun(w, 1.1)
    assert.ok(a.x < -500)
    assert.equal(a.cast, null)
    assert.equal(a.target, null)
    halt(w, true)
    const x = a.x
    tickRun(w, 3)
    assert.equal(a.x, x)
    assert.equal(b.x, 480)
  }
)
test('a targeted missile rejects friendly fire, travels, and stuns its victim upon impact', { skip }, () => {
  const w = match([
    ['Hmkg', 0, 0, { level: 5 }],
    ['hfoo', 120, 80],
    ['ogru', 530, 0, { player: 1 }],
  ])
  const [a, c, b] = w.run.units,
    s = slot(a, 'AHtb')
  setAutomation(w, 'autoAttack', false)
  learnSkill(w, a, s)
  armSkill(w, a, s)
  assert.equal(requestCast(w, a, s, c, c), false)
  assert.equal(w.run.aim.s, s)
  assert.equal(requestCast(w, a, s, b, b), true)
  tickRun(w, 0.55)
  assert.ok(w.run.effects.some((e) => e.flight))
  assert.equal(b.hp, b.max)
  tickRun(w, 1)
  assert.ok(b.hp < b.max)
  assert.ok(b.mods.stun)
  tickRun(w, 6)
  assert.ok(!b.mods.stun)
})
test('automatic casting and cancellation preserve a manual attack target', { skip }, () => {
  const w = match([
    ['Hamg', 0, 0, { level: 10, skills: [{ id: 'AHwe', level: 1 }] }],
    ['ogru', 400, 0, { player: 1 }],
  ])
  const [a, b] = w.run.units
  setAutomation(w, 'autoAttack', false)
  setAutomation(w, 'autoLearn', false)
  setAutomation(w, 'autoSkills', true)
  order(w, b, b)
  for (let i = 0; i < 60 && !a.cast; i++) tickRun(w, 1 / 30)
  assert.equal(a.cast?.s.id, 'AHwe')
  assert.equal(a.target, b)
  setAutomation(w, 'autoSkills', false)
  assert.equal(a.cast, null)
  assert.equal(a.target, b)
  tickRun(w, 3)
  assert.equal(w.run.units.length, 2)
  assert.ok(b.hp < b.max)
})
test('mapped active ability levels release without invalidating simulation state', { skip }, () => {
  const w = match([
    ['Hamg', 0, 0, { level: 10 }],
    ['ogru', 240, 0, { player: 1 }],
    ['hfoo', 140, 80, { life: 30 }],
    ['ATtr', 320, 64],
  ])
  for (const skill of db.skill.values())
    for (const level of skill.levels) {
      const s = { skill, code: skill.code || skill.id, level, rank: 1, id: skill.id, ready: 0 }
      if (!active(s)) continue
      w.run = prepareRun(w)
      w.run.autoAttack = false
      const [a, b, c] = w.run.units
      a.skills = [s]
      a.mana = a.maximumMana = 10000
      if (s.code === 'Arep') c.motion = { ...c.motion, tags: 'mechanical' }
      if (level.targets.includes('air') && !level.targets.includes('ground')) b.flying = true
      const target = kindOf(s) === 'ally' || s.code === 'AHhb' || s.code === 'ANhs' ? c : b
      assert.equal(requestCast(w, a, s, target, target), true, s.id)
      tickRun(w, 3.1)
      assert.ok(s.ready > 0, s.id)
      for (const o of w.run.units) {
        const numeric = Object.values(o.mods).filter((v) => typeof v === 'number')
        assert.ok([o.x, o.y, o.mana, o.hp, ...numeric].every(Number.isFinite), s.id)
      }
      for (const e of w.run.effects) assert.ok(Number.isFinite(e.duration), s.id)
    }
})
