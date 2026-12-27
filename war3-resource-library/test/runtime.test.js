import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { out } from '../tools/assets.js'
import { movementData, skirmishMap, terrainCatalog } from '../tools/terrain.js'
import viewer from 'mdx-m3-viewer'
import { indexFiles } from '../shared/catalog.js'
import { openMap } from '../shared/mapFile.js'
import { newTerrain, makePathing, at } from '../shared/terrain.js'
import { placement, readObjects } from '../shared/placements.js'
import { prepareRun, tickRun, order, halt } from '../web/mapRuntime.js'
import { canStand, distance, formUp } from '../web/navigation.js'
import { armSkill, learnSkill, requestCast, blockedReason, active, kindOf } from '../web/runSkills.js'
import { hurt, kill } from '../web/runUnits.js'
import { setAutomation } from '../web/runAI.js'
import { bindTurret, buildingSelectionRadius } from '../web/mapScene.js'
import { captureRun, mapIdentity, restoreRun } from '../web/runSnapshots.js'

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
test(
  'building selection rings scale with each base, including upgrades and resized placements',
  { skip },
  () => {
    const radius = (id, scale) => buildingSelectionRadius({ movement }, id, scale)
    const farm = radius('hhou')
    assert.ok(farm > 90 && farm < 125)
    assert.ok(radius('hbar') > farm)
    for (const id of ['htow', 'hkee', 'hcas', 'ogre', 'unpl', 'etol']) {
      const unit = movement.units[id]
      const footprint = movement.footprints[unit.path]
      assert.ok(radius(id) >= Math.max(footprint.width, footprint.height) * 16, id)
      assert.ok(radius(id) > unit.radius && radius(id) > farm, id)
    }
    assert.equal(radius('htow', [1, 1.5, 1]), radius('htow') * 1.5)
  }
)
test('turret aiming is local to one instance and releases the authored idle rotation', () => {
  const model = { genericObjects: [{ name: 'Base' }, { name: 'Bone_Turret' }] }
  const make = () => ({
    model,
    nodes: [
      {},
      {
        localRotation: [0, 0, 0.5, Math.sqrt(0.75)],
        recalculateTransformation() {
          this.pose = Array.from(this.localRotation)
        },
      },
    ],
  })
  const a = make(),
    b = make()
  const aim = bindTurret(a)
  aim.yaw = -Math.PI / 2
  a.nodes[1].recalculateTransformation(a)
  b.nodes[1].recalculateTransformation(b)
  assert.ok(Math.abs(a.nodes[1].pose[2] + Math.SQRT1_2) < 1e-6)
  assert.deepEqual(a.nodes[1].localRotation, b.nodes[1].pose)
  aim.yaw = null
  a.nodes[1].recalculateTransformation(a)
  assert.deepEqual(a.nodes[1].pose, b.nodes[1].pose)
})

test('restoring an older battle keeps the tower target but repairs the rotated base', { skip }, () => {
  const w = match([
    ['hctw', 0, 0, { angle: 214, acquire: -1 }],
    ['ogru', 400, 0, { player: 1 }],
  ])
  tickRun(w, 0.14)
  const id = mapIdentity(w.doc)
  const snapshot = structuredClone(captureRun(w, id))
  snapshot.state.units[0].angle = 0
  restoreRun(w, snapshot, id)
  const [tower, target] = w.run.units
  assert.equal(tower.angle, 214)
  assert.equal(tower.target, target)
  assert.equal(tower.mode, 'attack')
})

test(
  'towers keep their placement angle and launch the correct projectile across target changes',
  { skip },
  () => {
    for (const id of ['hgtw', 'hctw', 'hatw', 'owtw', 'uzg1', 'uzg2']) {
      const w = match([
        [id, 0, 0, { angle: 237, acquire: -1 }],
        ['ogru', 0, -320, { player: 1 }],
        ['ogru', 470, 0, { player: 1 }],
      ])
      const [tower, first, second] = w.run.units
      first.hold = second.hold = true
      for (const target of [first, second]) {
        for (let i = 0; i < 130 && !w.run.shots.some((s) => s.from === tower && s.target === target); i++) {
          tickRun(w, 1 / 30)
          assert.equal(tower.angle, 237, id)
        }
        const shot = w.run.shots.find((s) => s.from === tower && s.target === target)
        assert.ok(shot, id)
        assert.equal(shot.model, tower.row.attacks[0].model, id)
        tickRun(w, 0.8)
        assert.ok(target.hp < target.max, id)
        kill(w.run, target)
      }
      tickRun(w, 0.5)
      assert.equal(tower.mode, 'stand', id)
      assert.equal(tower.angle, 237, id)
    }
  }
)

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
  const goal = { x: 720, y: 0 }
  const slots = formUp(w.run, w.run.units, goal)
  order(w, goal, null)
  for (let i = 0; i < 450; i++) {
    tickRun(w, 1 / 30)
    for (const a of w.run.units) assert.ok(canStand(w.run, a, a))
  }
  for (const { dest } of slots)
    assert.ok(w.run.units.some((a) => a.x > 600 && !a.path.length && distance(a, dest) < 1))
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
  const standard = match([
    ['Hamg', 0, 0, { level: 10 }],
    ['ogru', 240, 0, { player: 1 }],
    ['hfoo', 140, 80, { life: 30 }],
    ['ATtr', 320, 64],
  ])
  for (const skill of db.skill.values())
    for (const level of skill.levels) {
      const s = { skill, code: skill.code || skill.id, level, rank: 1, id: skill.id, ready: 0 }
      if (!active(s)) continue
      // The bell and the individual command require a hall and a worker.
      const w =
        s.code === 'Amic'
          ? match([
              ['hcas', 0, 0],
              ['hpea', 640, 0],
            ])
          : s.code === 'Amil'
            ? match([
                ['hpea', 640, 0],
                ['hkee', 0, 0],
              ])
            : standard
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

const mixed = ['hmtm', 'Hamg', 'hmpr', 'hrif', 'hfoo', 'hkni', 'hfoo', 'hrif'].map((id, i) => [
  id,
  -785 + Math.floor(i / 3) * 83,
  ((i % 3) - 1) * 90,
])
function checkRanks(units, axis, gap) {
  for (const a of units)
    for (const b of units) {
      if (a !== b) assert.ok(distance(a, b) >= gap, a.id + ' / ' + b.id + ' too close')
      if (a.row.attacks[0].range + 160 <= b.row.attacks[0].range)
        assert.ok(a[axis] > b[axis], a.id + ' behind ' + b.id)
    }
}
test(
  'mixed squads open up in motion, re-form after a queued right angle and cover a leader',
  { skip },
  () => {
    const w = match(mixed)
    order(w, { x: 610, y: 0 }, null, 'attack')
    order(w, { x: 610, y: 620 }, null, 'smart', true)
    tickRun(w, 3.6)
    checkRanks(w.run.units, 'x', 117)
    tickRun(w, 16)
    checkRanks(w.run.units, 'y', 148)
    assert.ok(w.run.units.every((a) => !a.path.length && !a.orders.length))
    const group = match([...mixed, ['Hpal', 700, 0]])
    const leader = group.run.units.at(-1)
    order(group, leader, leader, 'portrait')
    tickRun(group, 10)
    checkRanks(group.run.units.slice(0, -1), 'x', 142)
    assert.ok(group.run.units.slice(0, -1).every((o) => o.following === leader && distance(o, leader) > 145))
  }
)
test(
  'combat ranges ignore disabled weapons, use upgraded ground attacks, and keep unarmed support behind',
  { skip },
  () => {
    const w = match([
      ['hrif', -200, 0],
      ['hfoo', 0, 0],
      ['hmpr', 200, 0],
      ['Hamg', 310, 0],
    ])
    const [rifle, front, priest, support] = w.run.units
    rifle.row = {
      ...rifle.row,
      attacks: [
        { range: 70, enabled: false },
        { range: 90, targets: 'air' },
        { range: 800, targets: 'ground' },
      ],
    }
    support.row = { ...support.row, attacks: [] }
    for (const type of ['block', 'column', 'line', 'wedge']) {
      w.run.formation = type
      const slots = formUp(w.run, w.run.units, { x: 600, y: 0 })
      const x = (a) => slots.find((p) => p.a === a).dest.x
      assert.ok(x(front) > x(priest) && x(priest) >= x(rifle) && x(rifle) > x(support), type)
    }
  }
)
test('restoring an airborne missile and channeled waves keeps timers and actor references', { skip }, () => {
  const rows = [
    ['Hmkg', 0, -80, { level: 5 }],
    ['Hamg', 0, 120, { level: 5 }],
    ['ogru', 530, 0, { player: 1 }],
  ]
  const w = match(rows)
  w.run.autoAttack = false
  const [caster, mage, target] = w.run.units
  for (const [actor, id] of [
    [caster, 'AHtb'],
    [mage, 'AHbz'],
  ]) {
    const spell = slot(actor, id)
    learnSkill(w, actor, spell)
    assert.ok(requestCast(w, actor, spell, target, target))
  }
  tickRun(w, 0.55)
  const key = mapIdentity(w.doc)
  const snapshot = structuredClone(captureRun(w, key))
  assert.ok(snapshot.state.tasks.some((e) => e.kind === 'impact'))
  assert.ok(snapshot.state.tasks.some((e) => e.kind === 'pulse'))
  const next = match(rows)
  restoreRun(next, snapshot, mapIdentity(next.doc))
  assert.equal(next.run.actors[0].source, next.doc.objects[0])
  assert.equal(next.run.tasks.find((e) => e.kind === 'impact').b, next.run.units[2])
  assert.equal(next.run.units[1].cast.s, slot(next.run.units[1], 'AHbz'))
  tickRun(next, 6)
  assert.equal(next.run.time, w.run.time)
  next.run.paused = false
  tickRun(next, 2)
  tickRun(w, 2)
  assert.ok(next.run.units[2].hp < target.max)
  assert.equal(next.run.units[2].hp, target.hp)
  assert.equal(next.run.tasks.length, w.run.tasks.length)
  assert.equal(next.run.units[0].mana, caster.mana)
  next.run = prepareRun(next, next.run)
  assert.equal(next.run.units[2].hp, target.hp)
})

test(
  'turning a mixed formation keeps its assigned slots free even when the last rank starts in front',
  { skip },
  () => {
    const ids = [...mixed.map(([id]) => id), 'hfoo']
    for (const shape of ['block', 'line', 'wedge', 'column']) {
      for (let i = 0; i < 12; i++) {
        const w = match(ids.map((id, j) => [id, ((j % 3) - 1) * 85, (Math.floor(j / 3) - 1) * 85]))
        w.run.formation = shape
        const angle = (Math.PI * i) / 6
        const goal = { x: Math.cos(angle) * 730, y: Math.sin(angle) * 730 }
        const slots = formUp(w.run, w.run.units, goal)
        order(w, goal, null)
        tickRun(w, 10)
        for (const { a, dest } of slots)
          assert.ok(
            w.run.units.some(
              (b) =>
                !b.path.length && b.row.attacks[0].range === a.row.attacks[0].range && distance(b, dest) < 1
            ),
            shape + ' at ' + i * 30 + '° ' + a.id
          )
      }
    }
  }
)

test('a distant hit wakes the victim and its camp without relaying to the next camp', { skip }, () => {
  const w = match([
    ['Hamg', 590, 0],
    ['nftr', 0, 0, { player: 12 }],
    ['nfsh', 0, 300, { player: 12 }],
    ['nftr', 0, 750, { player: 12 }],
  ])
  const [hero, victim, ally, other] = w.run.units
  order(w, victim, victim)
  tickRun(w, 0.1)
  assert.equal(victim.target, null)
  tickRun(w, 4.9)
  assert.ok(victim.hp < victim.max && hero.hp < hero.max)
  assert.equal(victim.target, hero)
  assert.ok(victim.x > 0 && distance(hero, victim) <= 500)
  assert.equal(ally.target, hero)
  assert.ok(ally.swing > 0)
  assert.equal(other.target, null)
  assert.equal(other.y, 750)
})

test(
  'help includes fatal hits and respects orders, air targets, and automatic combat settings',
  { skip },
  () => {
    const w = match([
      ['hfoo', 0, 0],
      ['hrif', 0, 100],
      ['hfoo', 0, 200],
      ['hrif', 0, 300],
      ['hrif', 0, 400],
      ['hgry', 700, 0, { player: 1 }],
    ])
    const [victim, shooter, melee, guard, moving, enemy] = w.run.units
    w.selected = new Set([guard.key])
    halt(w, true)
    w.selected = new Set([moving.key])
    order(w, { x: -900, y: 400 }, null, 'move')
    hurt(w.run, victim, 3000, 'spells', enemy)
    tickRun(w, 0.5)
    assert.ok(victim.dead)
    assert.equal(shooter.target, enemy)
    assert.equal(melee.target, null)
    assert.equal(guard.target, null)
    assert.equal(guard.x, 0)
    assert.ok(moving.x < 0 && !moving.target)
    setAutomation(w, 'autoAttack', false)
    hurt(w.run, shooter, 10, 'spells', enemy)
    tickRun(w, 0.5)
    assert.equal(shooter.target, null)
  }
)

test('automatic pursuit has a hard limit even under fire and returns across a snapshot', { skip }, () => {
  const rows = [
    ['ogru', -900, 0, { player: 12 }],
    ['Hamg', 800, 0],
  ]
  const w = match(rows)
  const [guard, enemy] = w.run.units
  halt(w, true)
  setAutomation(w, 'pursue', true)
  let peak = 0
  for (let i = 0; i < 55; i++) {
    hurt(w.run, guard, 1, 'spells', enemy)
    tickRun(w, 0.1)
    peak = Math.max(peak, guard.x + 900)
  }
  assert.ok(peak > 950 && peak <= 1000)
  assert.ok(guard.guard?.returning && !guard.target)
  const next = match(rows)
  const map = mapIdentity(w.doc)
  restoreRun(next, structuredClone(captureRun(w, map)), map)
  next.run.paused = false
  tickRun(next, 6)
  const unit = next.run.units[0]
  assert.ok(distance(unit, { x: -900, y: 0 }) < 1)
  assert.ok(!unit.guard && !unit.target)
})

test(
  'unanswered chase times out beyond guard distance, explicit attacks still cross the limit',
  { skip },
  () => {
    const w = match([
      ['hfoo', -900, 0],
      ['ogru', 800, 0, { player: 1 }],
    ])
    const [a, b] = w.run.units
    a.speed = 60
    b.hold = true
    hurt(w.run, a, 10, 'spells', b)
    tickRun(w, 12)
    assert.equal(a.target, b)
    hurt(w.run, a, 10, 'spells', b)
    tickRun(w, 4)
    assert.equal(a.target, b)
    assert.ok(!a.guard.returning)
    a.speed = 10
    tickRun(w, 1.5)
    assert.ok(a.guard.returning)
    a.speed = 270
    order(w, b, b)
    tickRun(w, 4)
    assert.ok(a.x > 100 && a.target === b && !a.guard)
  }
)

test(
  'Booty Bay workers take the southern land route to the gold mine on the opposite bank',
  {
    skip: skip || !fs.existsSync(skirmishMap) || path.basename(skirmishMap) !== '(2)BootyBay.w3m',
  },
  () => {
    const p = viewer.parsers.w3x
    const terrain = terrainCatalog(indexFiles(read('models')), indexFiles(read('textures')))
    const w = match([])
    w.doc = openMap(p, new Uint8Array(fs.readFileSync(skirmishMap)), terrain, path.basename(skirmishMap))
    readObjects(p, w.doc, { destructibles: [...db.destructibles.values()], item: index('items') })
    w.run = prepareRun(w)
    const sim = w.run
    sim.rivals = false
    sim.autoAttack = false
    const pair = sim.units.filter((a) => a.player === 0 && a.id === 'hpea').slice(0, 2)
    assert.equal(pair.length, 2)
    pair.forEach((a, i) => Object.assign(a, { x: -7024 + i * 40, y: 224 + i * 80 }))
    const goal = { x: -4920, y: -540 }
    w.selected = new Set(pair.map((a) => a.key))
    order(w, goal, null)
    for (const a of pair) {
      assert.deepEqual(a.path.at(-1), a.walkTo)
      assert.ok(distance(a.walkTo, goal) < 100)
      assert.ok(a.path.some((p) => p.y < -2300))
    }
    for (let i = 0; i < 1800; i++) {
      tickRun(w, 1 / 30)
      for (const a of pair) assert.ok(canStand(sim, a, a))
      assert.ok(distance(...pair) >= pair[0].radius + pair[1].radius - 0.01)
    }
    for (const a of pair) assert.ok(!a.path.length && distance(a, goal) < 100)
  }
)
