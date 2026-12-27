import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { out } from '../tools/assets.js'
import { movementData } from '../tools/terrain.js'
import { newTerrain, makePathing } from '../shared/terrain.js'
import { placement } from '../shared/placements.js'
import { prepareRun, tickRun, order, halt } from '../web/mapRuntime.js'
import { distance } from '../web/navigation.js'
import * as eco from '../web/economy.js'
import { armSkill, blockedReason } from '../web/runSkills.js'
import { hurt, kill } from '../web/runUnits.js'
import { rollDrops } from '../web/loot.js'
import { heroesOf, revivalAt } from '../web/heroes.js'
import { customers, shopOffers, buyItem, sellItem, useItem, targetItem } from '../web/shop.js'
import { updateVision, visibility, visible } from '../web/vision.js'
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
      item: index('items'),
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

const opening = [
  ['sloc', -896, 0],
  ['sloc', 896, 0, { player: 1 }],
  ['ngol', -896, 768, { player: 15, gold: 10000 }],
  ['ngol', 896, 768, { player: 15, gold: 10000 }],
  ['ATtr', -896, -900],
  ['ATtr', 896, -900],
]
test(
  'open start locations generate separate economies without changing the map or duplicating actors on resume',
  { skip },
  () => {
    const w = match(opening),
      sim = w.run
    const source = JSON.stringify(w.doc.objects)
    assert.equal(sim.opening, 'human')
    assert.deepEqual(eco.supply(sim, 0), { used: 5, reserved: 0, limit: 12 })
    const b = eco.bank(sim)
    assert.deepEqual([b.gold, b.wood], [500, 150])
    const home = sim.units.find((o) => o.key === b.start)
    assert.equal(home.id, 'htow')
    assert.ok(eco.queueOrder(w, home, 'train', 'hpea'))
    assert.equal(eco.bank(sim, 1).gold, 500)
    sim.rivals = false
    tickRun(w, 6)
    w.run = prepareRun(w, sim)
    assert.equal(w.run.units.filter((o) => o.player === 0).length, 6)
    assert.equal(eco.supply(sim, 0).reserved, 1)
    tickRun(w, 10)
    assert.equal(eco.supply(sim, 0).used, 6)
    assert.equal(eco.bank(sim, 1).gold, 500)
    assert.equal(JSON.stringify(w.doc.objects), source)
    w.opening = 'placed'
    w.run = prepareRun(w)
    assert.equal(w.run.units.filter((o) => o.player === 0).length, 0)
  }
)
test('a preplaced base is preserved and rival development spends its own resources', { skip }, () => {
  const w = match([...opening, ['htow', -896, 0]])
  assert.equal(eco.supply(w.run, 0).used, 0)
  tickRun(w, 135)
  assert.ok(w.run.units.some((o) => o.player === 1 && o.id === 'ogru'))
  assert.ok(w.run.units.some((o) => o.player === 1 && o.id === 'otrb' && !o.site))
  assert.equal(eco.bank(w.run).gold, 500)
})
test('mine trips and lumber harvesting end on depletion, and both resources reach the base', { skip }, () => {
  const w = match([
    ['htow', 0, 0],
    ['hpea', 320, 0],
    ['hpea', -320, 0],
    ['ngol', 810, 0, { gold: 23, player: 15 }],
    ['ATtr', -680, 0],
  ])
  const sim = w.run,
    b = eco.bank(sim),
    [, miner, chopper, mine] = sim.units,
    tree = sim.trees[0]
  const wood = tree.hp
  w.selected = new Set([miner.key])
  order(w, mine, mine)
  w.selected = new Set([chopper.key])
  order(w, tree, tree)
  tickRun(w, 0.25)
  assert.equal(b.gold, 500)
  assert.equal(b.wood, 150)
  tickRun(w, 95)
  assert.ok(tree.dead && mine.dead)
  assert.equal(b.wood, 150 + wood)
  assert.equal(b.gold, 523)
  assert.ok(!miner.inside && !miner.job && !chopper.job)
})
test('placement checks, paused worksites, sequential builds, repair and partial refund', { skip }, () => {
  const w = match([
    ['htow', 0, 0],
    ['hpea', 310, 0],
  ])
  const sim = w.run,
    b = eco.bank(sim),
    [hall, worker] = sim.units
  assert.equal(eco.placeBuilding(w, worker, 'hhou', hall), false)
  assert.equal(b.gold, 500)
  const farm = eco.placeBuilding(w, worker, 'hhou', { x: 620, y: 0 })
  assert.ok(farm.site)
  w.selected = new Set([worker.key])
  tickRun(w, 6)
  halt(w)
  tickRun(w, 1)
  assert.ok(farm.site.elapsed > 0 && !farm.site.active)
  assert.equal(eco.supply(sim, 0).limit, 12)
  order(w, farm, farm)
  const second = eco.placeBuilding(w, worker, 'hhou', { x: 620, y: -440 }, true)
  tickRun(w, 80)
  assert.ok(!farm.site && !second.site)
  assert.equal(eco.supply(sim, 0).limit, 24)
  const third = eco.placeBuilding(w, worker, 'hhou', { x: 620, y: 480 })
  eco.cancelOrder(w, third)
  eco.cancelOrder(w, third)
  assert.equal(b.gold, 320)
  assert.equal(b.wood, 105)
  farm.hp -= 100
  order(w, farm, farm)
  tickRun(w, 20)
  assert.equal(farm.hp, farm.max)
  assert.ok(b.gold < 320)
})
test('queues reserve food, refund on cancellation, and rally new workers to the mine', { skip }, () => {
  const w = match([
    ['htow', 0, 0],
    ['hbar', -680, 0],
    ['ngol', 870, 0, { player: 15, gold: 1000 }],
  ])
  const sim = w.run,
    b = eco.bank(sim),
    [hall, bar, mine] = sim.units
  assert.ok(!eco.queueOrder(w, bar, 'train', 'hrif'))
  b.gold = 2000
  for (let i = 0; i < 5; i++) assert.ok(eco.queueOrder(w, bar, 'train', 'hfoo'))
  assert.ok(!eco.queueOrder(w, bar, 'train', 'hfoo'))
  eco.cancelOrder(w, bar, 2)
  assert.equal(b.gold, 2000 - 4 * 135)
  for (let i = 0; i < 4; i++) assert.ok(eco.queueOrder(w, hall, 'train', 'hpea'))
  assert.equal(eco.supply(sim, 0).reserved, 12)
  assert.ok(!eco.queueOrder(w, hall, 'train', 'hpea'))
  w.selected = new Set([hall.key])
  order(w, mine, mine)
  tickRun(w, 25)
  const peasant = sim.units.find((a) => a.id === 'hpea')
  assert.equal(peasant.job.target, mine)
  assert.ok(distance(peasant, hall) > 100)
  assert.equal(eco.supply(sim, 0).used, 3)
})
test('upgrades and research affect current and future units without changing the catalog', { skip }, () => {
  const w = match([
    ['htow', 0, 0],
    ['hfoo', 0, -350],
    ['hbla', -800, 600],
    ['hbar', 660, 0],
    ['halt', 640, 760],
  ])
  const sim = w.run,
    b = eco.bank(sim),
    [hall, foot, smith, bar, altar] = sim.units
  assert.ok(!eco.queueOrder(w, hall, 'upgrade', 'hkee'))
  b.gold = b.wood = 2000
  const min = db.unit.get('hfoo').attacks[0].min
  assert.ok(eco.queueOrder(w, hall, 'upgrade', 'hkee'))
  assert.ok(eco.queueOrder(w, hall, 'train', 'hpea'))
  assert.ok(!eco.queueOrder(w, hall, 'upgrade', 'hkee'))
  assert.ok(eco.queueOrder(w, smith, 'research', 'Rhme'))
  assert.ok(!eco.queueOrder(w, smith, 'research', 'Rhme'))
  const cost = b.gold
  assert.ok(eco.queueOrder(w, altar, 'train', 'Hamg'))
  assert.equal(b.gold, cost)
  tickRun(w, 65)
  assert.equal(b.tech.Rhme, 1)
  assert.equal(foot.row.attacks[0].min, min + 1)
  assert.ok(eco.queueOrder(w, bar, 'train', 'hfoo'))
  tickRun(w, 80)
  assert.equal(hall.id, 'hkee')
  assert.equal(hall.max, hall.hp)
  assert.equal(hall.source.id, 'htow')
  assert.equal(sim.units.find((o) => o.id === 'hfoo' && o.runtime).row.attacks[0].min, min + 1)
  assert.equal(db.unit.get('hfoo').attacks[0].min, min)
})

test('rally on a tree starts chopping and a rally on a moving ally starts following', { skip }, () => {
  const w = match([
    ['htow', 0, 0],
    ['hbar', -800, 0],
    ['hfoo', -800, -700],
    ['ATtr', 690, 0],
  ])
  const sim = w.run,
    [hall, bar, leader] = sim.units,
    tree = sim.trees[0]
  w.selected = new Set([hall.key])
  order(w, tree, tree, 'rally')
  w.selected = new Set([bar.key])
  order(w, leader, leader)
  eco.queueOrder(w, hall, 'train', 'hpea')
  eco.queueOrder(w, bar, 'train', 'hfoo')
  tickRun(w, 26)
  const worker = sim.units.find((a) => a.id === 'hpea'),
    soldier = sim.units.find((a) => a.runtime && a.id === 'hfoo')
  assert.equal(worker.job.target, tree)
  assert.equal(soldier.following, leader)
  w.selected = new Set([leader.key])
  order(w, { x: 700, y: -780 })
  tickRun(w, 9)
  assert.ok(distance(soldier, leader) < 190)
  assert.equal(bar.rally.x, leader.x)
  w.selected = new Set([soldier.key])
  halt(w)
  assert.equal(soldier.following, null)
  order(w, leader, leader)
  assert.equal(soldier.following, leader)
  w.doc.objects = w.doc.objects.filter((o) => o.key !== leader.key)
  w.run = prepareRun(w, sim)
  assert.equal(bar.rally.target, null)
  assert.equal(soldier.following, null)
})
test(
  'queued right clicks preserve each leg across pause and resume and are replaced by a regular move',
  { skip },
  () => {
    const w = match([['hfoo', 0, 0]])
    const a = w.run.units[0]
    w.run.paused = true
    order(w, { x: 640, y: 0 })
    order(w, { x: 640, y: 640 }, null, 'smart', true)
    order(w, { x: 0, y: 640 }, null, 'smart', true)
    tickRun(w, 4)
    assert.equal(a.orders.length, 2)
    assert.equal(a.x, 0)
    w.run = prepareRun(w, w.run)
    let first = false,
      second = false
    for (let n = 0; n < 90; n++) {
      tickRun(w, 0.1)
      if (distance(a, { x: 640, y: 0 }) < 25) first = true
      if (first && distance(a, { x: 640, y: 640 }) < 25) second = true
    }
    assert.ok(first && second)
    assert.ok(distance(a, { x: 0, y: 640 }) < 10)
    order(w, { x: 0, y: -800 }, null, 'smart', true)
    order(w, { x: 880, y: 0 }, null, 'smart', true)
    order(w, { x: 328, y: 640 })
    assert.equal(a.orders.length, 0)
    tickRun(w, 2)
    assert.ok(distance(a, { x: 328, y: 640 }) < 10)
  }
)
test('research gates skill orders in generated games and releases after completion', { skip }, () => {
  const w = match([...opening, ['hbar', 700, -880, { player: 1 }]])
  const sim = w.run
  const b = eco.bank(sim)
  const men = sim.units.filter((o) => o.id === 'hpea')
  b.gold = b.wood = 2000
  const bar = eco.placeBuilding(w, men[0], 'hbar', { x: -350, y: -480 })
  assert.ok(bar)
  tickRun(w, 70)
  assert.ok(eco.queueOrder(w, bar, 'train', 'hfoo'))
  tickRun(w, 22)
  const foot = sim.units.find((o) => o.id === 'hfoo')
  const defend = foot.skills.find((o) => o.id === 'Adef')
  assert.match(blockedReason(sim, foot, defend), /需要研究/)
  assert.ok(eco.queueOrder(w, bar, 'research', 'Rhde'))
  tickRun(w, 48)
  assert.equal(blockedReason(sim, foot, defend), '')
})

test('vision keeps explored terrain while hiding units beyond current sight', { skip }, () => {
  const w = match(opening),
    sim = w.run
  const enemy = sim.units.find((o) => o.player === 1 && o.id === 'ogre')
  updateVision(sim, false)
  const unseen = visibility(sim, enemy)
  assert.ok(!visible(sim, enemy))
  const scout = sim.units.find((a) => a.id === 'hpea')
  const start = { x: scout.x, y: scout.y }
  scout.x = enemy.x
  scout.y = enemy.y - 420
  sim.time++
  updateVision(sim, false)
  assert.ok(visible(sim, enemy))
  Object.assign(scout, start)
  sim.time++
  updateVision(sim, false)
  assert.ok(!visible(sim, enemy))
  assert.ok(visibility(sim, enemy) > unseen)
  sim.fog = false
  assert.ok(visible(sim, enemy))
})

test('ranged pursuit finishes windups without rapidly alternating at the range boundary', { skip }, () => {
  const w = match([
    ['nftr', -850, -900, { player: 12 }],
    ['hpea', -800, -405],
  ])
  const [hunter, runner] = w.run.units
  w.run.autoAttack = false
  w.selected = new Set([hunter.key])
  order(w, runner, runner)
  w.selected = new Set([runner.key])
  order(w, { x: -25, y: 1180 })
  let mode = hunter.mode,
    changes = 0
  for (let i = 0; i < 270; i++) {
    tickRun(w, 1 / 30)
    if (hunter.mode !== mode) {
      mode = hunter.mode
      changes++
    }
  }
  assert.ok(changes < 24)
  assert.ok(runner.hp < runner.max - 30)
  assert.ok(hunter.swing >= 4)
})
test('a target that leaves the attack leash before release takes no hit', { skip }, () => {
  const w = match([
    ['nftr', 0, 0, { player: 12 }],
    ['hpea', 490, 0],
  ])
  const [hunter, runner] = w.run.units
  w.run.autoAttack = false
  w.selected = new Set([hunter.key])
  order(w, runner, runner)
  tickRun(w, 0.1)
  assert.ok(hunter.fire)
  runner.x = 1240
  tickRun(w, 0.6)
  assert.equal(w.run.shots.length, 0)
  assert.equal(runner.hp, runner.max)
})

test('nearby heroes gain experience and neutral bounty is paid once per kill', { skip }, () => {
  const w = match([
    ['Hamg', 0, 0],
    ['hfoo', -250, 0],
    ...Array.from({ length: 4 }, (_, i) => ['nftr', 200, 100 * i, { player: 12 }]),
  ])
  const sim = w.run,
    [hero, foot, ...enemies] = sim.units
  const b = eco.bank(sim)
  b.start = 'test'
  const hp = hero.max,
    points = hero.points
  for (const enemy of enemies) {
    hurt(sim, enemy, 5000, 'normal', foot)
    hurt(sim, enemy, 5000, 'normal', foot)
  }
  assert.equal(b.gold, 500 + enemies[0].motion.bounty * 4)
  assert.equal(hero.level, 2)
  assert.equal(hero.points, points + 1)
  assert.ok(hero.max > hp && hero.max === hero.hp)
})

test('five selected peasants split three farms, explicit right-click can add helpers', { skip }, () => {
  const w = match([
    ['htow', 0, 0],
    ['hpea', 310, 0],
    ['hpea', 300, 100],
    ['hpea', 300, -100],
    ['hpea', 300, 200],
    ['hpea', 300, -200],
    ['hfoo', 500, 100],
    ['hpea', 640, 100, { player: 1 }],
  ])
  const sim = w.run,
    crew = sim.units.slice(1, 6)
  w.selected = new Set(sim.units.slice(1).map((a) => a.key))
  const sites = [0, 390, -390].map((y) => eco.placeBuilding(w, crew[4], 'hhou', { x: 790, y }, true))
  assert.ok(sites.every(Boolean))
  for (const o of sites) assert.equal(crew.filter((a) => a.job?.target === o).length, 1)
  assert.equal(crew.filter((a) => !a.job).length, 2)
  assert.ok(sim.units.slice(6).every((a) => !a.job))
  assert.equal(eco.bank(sim).gold, 260)
  tickRun(w, 5)
  assert.deepEqual(
    sites.map((o) => o.site.crew),
    [1, 1, 1]
  )
  w.selected = new Set(crew.filter((a) => !a.job).map((a) => a.key))
  order(w, sites[0], sites[0])
  tickRun(w, 4)
  assert.equal(sites[0].site.crew, 3)
  assert.equal(eco.bank(sim).gold, 260)
  tickRun(w, 45)
  assert.ok(sites.every((o) => !o.site))
})
test(
  'Shift places one build behind the current lumber or mining delivery, leaving other workers alone',
  { skip },
  () => {
    for (const id of ['ATtr', 'ngol']) {
      const w = match([
        ['htow', 0, 0],
        ['hpea', 380, 0],
        ['hpea', 360, 130],
        [id, 610, 0, { player: 15 }],
      ])
      const [hall, a, b] = w.run.units,
        resource = w.run.actors.at(-1)
      w.selected = new Set([a.key, b.key])
      order(w, resource, resource)
      tickRun(w, 0.5)
      const site = eco.placeBuilding(w, a, 'hhou', { x: 540, y: -460 }, true)
      assert.ok(site)
      assert.ok([a, b].every((worker) => worker.job?.kind === 'gather'))
      const queued = [a, b].filter((worker) => worker.orders?.[0]?.target === site)
      assert.equal(queued.length, 1)
      const assigned = queued[0],
        other = assigned === a ? b : a
      assert.equal(site.site.elapsed, 0)
      tickRun(w, 18)
      assert.equal(assigned.job?.target, site)
      assert.ok(!assigned.cargo)
      assert.equal(other.job?.kind, 'gather')
      assert.ok(site.site.started)
      assert.ok(eco.bank(w.run)[id === 'ngol' ? 'gold' : 'wood'] > (id === 'ngol' ? 420 : 130))
    }
  }
)
test(
  'one builder completes ordered waypoints before building and skips cancelled future sites',
  { skip },
  () => {
    const w = match([['hpea', -500, 0]])
    const [worker] = w.run.units
    order(w, { x: -520, y: -800 })
    order(w, { x: -150, y: -800 }, null, 'smart', true)
    const sites = [0, 380, 760].map((y) => eco.placeBuilding(w, worker, 'hhou', { x: 360, y }, true))
    assert.equal(worker.orders.length, 4)
    tickRun(w, 1)
    assert.ok(worker.y < -100 && !worker.job)
    assert.ok(sites.every((o) => !o.site.started))
    eco.cancelOrder(w, sites[1])
    assert.equal(worker.orders.length, 3)
    tickRun(w, 10)
    assert.equal(worker.job?.target, sites[0])
    eco.cancelOrder(w, sites[0])
    tickRun(w, 1)
    assert.equal(worker.job?.target, sites[2])
    assert.equal(eco.bank(w.run).gold, 380)
    tickRun(w, 45)
    assert.equal(sites[2].site, null)
  }
)
test(
  'without Shift the assigned worker interrupts a current task, the others keep harvesting',
  { skip },
  () => {
    const w = match([
      ['htow', 0, 0],
      ['hpea', 380, 0],
      ['hpea', 360, 130],
      ['ATtr', 610, 0],
    ])
    const [, a, b] = w.run.units,
      tree = w.run.trees[0]
    w.selected = new Set([a.key, b.key])
    order(w, tree, tree)
    const site = eco.placeBuilding(w, a, 'hhou', { x: 540, y: -460 })
    assert.equal([a, b].filter((o) => o.job?.target === site).length, 1)
    assert.equal([a, b].filter((o) => o.job?.target === tree).length, 1)
  }
)
test(
  'altar revives the trained hero after returning to edit, with the same roster slot and skills',
  { skip },
  () => {
    const w = match([
      ['htow', 0, 0],
      ['halt', 480, 0],
      ['halt', -480, 0],
    ])
    const sim = w.run
    const [, altar, other] = sim.units
    assert.ok(eco.queueOrder(w, altar, 'train', 'Hamg'))
    tickRun(w, 56)
    const [hero] = heroesOf(sim)
    hero.xp = 91
    hero.inventory.push({ slot: 3, id: 'phea' })
    hero.skills[0].rank = 1
    hero.points = 0
    hurt(sim, hero, 99999)
    assert.ok(hero.dead)
    tickRun(w, 6)
    w.run = prepareRun(w, sim)
    assert.equal(heroesOf(sim)[0], hero)
    assert.equal(eco.supply(sim, 0).used, 5)
    const q = eco.options(w, altar).find((o) => o.id === 'Hamg')
    assert.equal(q.type, 'revive')
    assert.equal(q.gold, 170)
    assert.equal(q.seconds, 35.75)
    assert.ok(!eco.queueOrder(w, altar, 'train', hero.id))
    assert.ok(eco.queueOrder(w, altar, 'revive', hero.id, hero.key))
    assert.equal(revivalAt(sim, hero).altar, altar)
    assert.ok(!eco.queueOrder(w, other, 'revive', hero.id))
    eco.cancelOrder(w, altar)
    assert.equal(eco.bank(sim).gold, 500)
    assert.ok(eco.queueOrder(w, other, 'revive', hero.id))
    tickRun(w, 34)
    assert.ok(hero.dead)
    tickRun(w, 2)
    assert.equal(heroesOf(sim).length, 1)
    assert.equal(hero.dead, false)
    assert.equal(hero.hp, hero.max)
    assert.ok(hero.mana >= 100 && hero.mana < hero.maximumMana)
    assert.equal(hero.xp, 91)
    assert.equal(hero.skills[0].rank, 1)
    assert.equal(hero.inventory[0].id, 'phea')
    assert.equal(hero.fell, undefined)
    assert.ok(distance(hero, other) < 500)
    assert.ok(sim.movers.includes(hero))
    assert.equal(eco.supply(sim, 0).used, 5)
    assert.equal(eco.bank(sim).gold, 330)
  }
)
test('fallen heroes are tracked by player and key, not by type or temporary images', { skip }, () => {
  const w = match([
    ['oalt', 0, 0],
    ['Obla', 400, 0, { level: 6 }],
    ['Obla', 550, 0],
    ['Obla', 700, 0, { player: 1 }],
    ['Obla', 840, 0],
  ])
  const [altar, first, second, enemy, image] = w.run.units
  image.temporary = true
  for (const a of [first, second, enemy, image]) hurt(w.run, a, 99999)
  assert.deepEqual(
    heroesOf(w.run).map((h) => h.key),
    [first.key, second.key]
  )
  const revivals = eco.options(w, altar).filter((q) => q.type === 'revive')
  assert.equal(revivals.length, 2)
  assert.equal(revivals[0].seconds, first.stats.bldtm * 2)
  assert.ok(eco.queueOrder(w, altar, 'revive', second.id, second.key))
  tickRun(w, 37)
  assert.equal(first.dead, true)
  assert.equal(second.dead, false)
  assert.equal(enemy.dead, true)
})

test(
  'Arcane Vault checks proximity, buyer, tech, funds and six inventory slots before charging',
  { skip },
  () => {
    const w = match([
      ['hvlt', 0, 0],
      ['Hamg', 300, 0],
      ['Hpal', 400, 0],
      ['Hblm', 240, 0, { player: 1 }],
      ['htow', 1300, 0],
    ])
    const [shop, first, second] = w.run.units
    const funds = eco.bank(w.run)
    const list = shopOffers(w, shop)
    assert.equal(list.length, 9)
    assert.equal(list.find((q) => q.item.id === 'phea').reason, '需要二级主基地')
    assert.deepEqual(
      customers(w, shop).nearby.map((h) => h.id),
      ['Hamg', 'Hpal']
    )
    shop.buyerKey = second.key
    assert.ok(!buyItem(w, shop, 'sreg', first.key))
    assert.ok(buyItem(w, shop, 'sreg', second.key))
    assert.equal(second.inventory[0].id, 'sreg')
    assert.equal(funds.gold, 400)
    assert.equal(first.inventory.length, 0)
    assert.equal(sellItem(w, shop, second, second.inventory[0]), true)
    assert.equal(funds.gold, 450)
    assert.equal(second.inventory.length, 0)
    second.inventory = Array.from({ length: 6 }, (_, slot) => ({ slot, id: 'phea' }))
    assert.ok(!buyItem(w, shop, 'plcl', second.key))
    first.x = second.x = 1200
    assert.ok(!buyItem(w, shop, 'sreg', second.key))
    assert.equal(funds.gold, 450)
    first.x = 300
    funds.gold = 20
    assert.ok(!buyItem(w, shop, 'sreg', first.key))
    assert.equal(funds.gold, 20)
  }
)
test(
  'shop stock replenishes on simulation time, items heal, and regeneration breaks on damage',
  { skip },
  () => {
    const w = match([
      ['hvlt', 0, 0],
      ['Hamg', 300, 0],
      ['hcas', 1100, 0],
    ])
    const [shop, hero] = w.run.units
    eco.bank(w.run).gold = 3000
    const offer = (id) => shopOffers(w, shop).find((q) => q.item.id === id)
    assert.ok(!offer('phea').reason)
    for (let i = 0; i < 2; i++) assert.ok(buyItem(w, shop, 'sreg', hero.key))
    assert.ok(!buyItem(w, shop, 'sreg', hero.key))
    assert.equal(offer('sreg').stock.count, 0)
    assert.ok(useItem(w, hero, hero.inventory[0]))
    assert.ok(hero.mods.regen > 0)
    hurt(w.run, hero, 400)
    assert.ok(!hero.mods.regen)
    const before = hero.hp
    assert.ok(buyItem(w, shop, 'phea', hero.key))
    assert.ok(useItem(w, hero, hero.inventory.at(-1)))
    assert.equal(hero.hp, before + 250)
    tickRun(w, 91)
    assert.equal(offer('sreg').stock.count, 1)
    assert.equal(offer('sreg').wait, 89)
    assert.ok(buyItem(w, shop, 'tsct', hero.key))
    assert.equal(eco.bank(w.run).wood, 125)
  }
)
test(
  'goblin shop sells to the visiting player and boots can be sold without leaving speed bonuses',
  { skip },
  () => {
    const w = match([
      ['ngme', 0, 0, { player: 15 }],
      ['Hamg', 310, 0],
    ])
    const [shop, hero] = w.run.units,
      speed = hero.speed
    assert.ok(!buyItem(w, shop, 'bspd', hero.key))
    w.run.time = 222
    assert.ok(buyItem(w, shop, 'bspd', hero.key))
    assert.equal(hero.speed, speed + 60)
    assert.equal(eco.bank(w.run).gold, 500 - db.item.get('bspd').gold)
    assert.ok(sellItem(w, shop, hero, hero.inventory[0]))
    assert.equal(hero.speed, speed)
  }
)

test(
  'Ivory Tower checks the footprint, approaches and consumes the item only after deployment',
  { skip },
  () => {
    const w = match([
      ['hvlt', 0, 0],
      ['Hpal', 290, 0],
      ['hkee', -900, 0],
    ])
    const [shop, hero] = w.run.units
    assert.ok(buyItem(w, shop, 'tsct', hero.key))
    const entry = hero.inventory[0]
    assert.ok(useItem(w, hero, entry))
    assert.equal(w.run.aim.id, 'hwtw')
    assert.ok(!targetItem(w, w.run.aim, shop, shop))
    assert.ok(targetItem(w, w.run.aim, { x: 910, y: 0 }))
    halt(w)
    tickRun(w, 5)
    assert.equal(hero.inventory.length, 1)
    useItem(w, hero, entry)
    assert.ok(targetItem(w, w.run.aim, { x: 910, y: 0 }))
    tickRun(w, 3)
    const tower = w.run.units.find((o) => o.id === 'hwtw')
    assert.ok(tower?.site?.independent)
    assert.equal(hero.inventory.length, 0)
    tickRun(w, 5)
    assert.equal(tower.site, null)
    assert.equal(eco.bank(w.run).gold, 460)
  }
)
test('Town Portal moves nearby allies, and the staff returns only its target for healing', { skip }, () => {
  const w = match([
    ['hvlt', 0, 0],
    ['Hamg', 300, 0],
    ['hcas', -1280, 0],
    ['hfoo', 360, -110],
    ['hfoo', 1400, 1000],
  ])
  const [shop, hero, castle, foot, distant] = w.run.units
  eco.bank(w.run).gold = 2000
  assert.ok(buyItem(w, shop, 'stwp', hero.key))
  assert.ok(buyItem(w, shop, 'ssan', hero.key))
  const [scroll, staff] = hero.inventory
  useItem(w, hero, scroll)
  assert.ok(!targetItem(w, w.run.aim, shop, shop))
  assert.ok(targetItem(w, w.run.aim, castle, castle))
  tickRun(w, 3)
  assert.ok(hero.inventory.includes(scroll))
  assert.ok(distance(hero, castle) > 1000)
  tickRun(w, 3)
  assert.ok(!hero.inventory.includes(scroll))
  assert.ok(distance(hero, castle) < 500 && distance(foot, castle) < 500 && distance(distant, castle) > 1000)
  hurt(w.run, foot, 80)
  useItem(w, hero, staff)
  assert.ok(targetItem(w, w.run.aim, foot, foot))
  tickRun(w, 1)
  assert.equal(foot.mods.stun, true)
  tickRun(w, 8)
  assert.ok(!foot.mods.stun)
  assert.equal(foot.hp, foot.max)
  assert.ok(hero.inventory.includes(staff))
  assert.ok(!useItem(w, hero, staff))
})

test(
  'salve targets a living friendly unit, waits for range and spends a charge only on contact',
  { skip },
  () => {
    const w = match([
      ['Hamg', -810, 0],
      ['hfoo', 570, 0, { life: 40 }],
      ['hrif', 1400, 400, { player: 1, life: 25 }],
      ['hmtt', -1300, 0, { life: 70 }],
    ])
    const sim = w.run,
      [hero, ally, enemy, tank] = sim.units
    const salve = { slot: 0, id: 'hslv', charges: 3 }
    hero.inventory.push(salve)
    assert.ok(useItem(w, hero, salve))
    assert.equal(sim.aim.item.id, 'hslv')
    assert.ok(!targetItem(w, sim.aim, enemy, enemy))
    assert.ok(!targetItem(w, sim.aim, tank, tank))
    assert.equal(salve.charges, 3)
    assert.ok(targetItem(w, sim.aim, ally, ally))
    tickRun(w, 1)
    assert.ok(hero.x > -810)
    assert.equal(salve.charges, 3)
    tickRun(w, 4)
    assert.equal(salve.charges, 2)
    assert.ok(ally.mods.regen > 0)
    assert.ok(!hero.mods.regen)
    hurt(sim, ally, 10)
    assert.ok(!ally.mods.regen)
    hurt(sim, hero, 50)
    useItem(w, hero, salve)
    assert.ok(targetItem(w, sim.aim, hero, hero))
    tickRun(w, 1)
    assert.equal(salve.charges, 1)
    assert.ok(hero.mods.regen > 0)
  }
)
test(
  'healing scepter cannot target self, Clarity is self-only and the healing scroll is instant',
  { skip },
  () => {
    const w = match([
      ['Hpal', 0, 0, { life: 20, mana: 0 }],
      ['Hamg', 240, 0, { life: 15 }],
    ])
    const sim = w.run,
      [a, b] = sim.units
    const scepter = { slot: 0, id: 'schl' },
      clarity = { slot: 1, id: 'plcl' },
      scroll = { slot: 2, id: 'shea' }
    a.inventory.push(scepter, clarity, scroll)
    const before = b.hp
    assert.ok(useItem(w, a, scepter))
    assert.ok(!targetItem(w, sim.aim, a, a))
    assert.ok(targetItem(w, sim.aim, b, b))
    tickRun(w, 1)
    assert.ok(b.hp >= before + 200)
    assert.ok(useItem(w, a, clarity))
    assert.equal(sim.aim, null)
    assert.ok(a.mods.mana > 0 && !b.mods.mana)
    const prev = b.hp
    assert.ok(useItem(w, a, scroll))
    assert.equal(sim.aim, null)
    assert.ok(b.hp > prev)
  }
)
test(
  'portrait orders preserve selection, follow the moving hero or rally trained units to that hero',
  { skip },
  () => {
    const w = match([
      ['hbar', -800, 0],
      ['hrif', -700, 450],
      ['Hamg', 0, 0],
      ['htow', -900, -600],
      ['hrif', 1400, 1400, { player: 1 }],
    ])
    const sim = w.run,
      [building, unit, hero, , enemy] = sim.units
    w.selected = new Set([unit.key, hero.key, enemy.key])
    order(w, hero, hero, 'portrait')
    assert.equal(unit.following, hero)
    assert.ok(!enemy.target && !hero.following)
    w.selected = new Set([building.key])
    order(w, hero, hero, 'portrait')
    assert.equal(building.rally.target, hero)
    assert.ok(w.selected.has(building.key))
    assert.ok(eco.queueOrder(w, building, 'train', 'hfoo'))
    tickRun(w, 26)
    assert.equal(sim.units.find((o) => o.id === 'hfoo').following, hero)
  }
)

test(
  'Booty Bay mana fountain affects all players and stops immediately on leaving its 500 radius',
  { skip },
  () => {
    const w = match([
      ['nmoo', 0, 0, { player: 15 }],
      ['Hamg', 500, 0, { life: 50, mana: 0 }],
      ['Obla', -380, 0, { player: 1, mana: 0 }],
      ['Hpal', 0, 640, { mana: 0 }],
    ])
    const sim = w.run,
      [fountain, hero, foe, far] = sim.units
    sim.autoAttack = false
    const initial = hero.hp
    tickRun(w, 2.5)
    assert.ok(sim.effects.some((e) => e.label?.includes('法力')))
    tickRun(w, 0.5)
    assert.ok(Math.abs(hero.mana - 3 * (hero.stats.regenmana + hero.maximumMana * 0.01)) < 0.001)
    assert.ok(Math.abs(hero.hp - initial - 3 * hero.stats.regenhp) < 0.001)
    assert.equal(foe.mods.mana, foe.maximumMana * 0.01)
    assert.ok(!far.mods.mana)
    assert.ok(!hero.mods.regen)
    hero.x = 501
    const before = hero.mana
    tickRun(w, 1)
    assert.ok(!hero.mods.mana)
    assert.ok(Math.abs(hero.mana - before - hero.stats.regenmana) < 0.001)
    hero.x = 480
    hero.mana = hero.maximumMana - 0.3
    tickRun(w, 1)
    assert.equal(hero.mana, hero.maximumMana)
    assert.equal(fountain.id, 'nmoo')
  }
)
test(
  'health and combined fountains exclude machines and buildings, and identical auras do not stack',
  { skip },
  () => {
    const w = match([
      ['nfoh', -250, 0, { player: 15 }],
      ['nfnp', 250, 0, { player: 15 }],
      ['Hpal', 0, 0, { life: 50, mana: 0 }],
      ['hmtt', 0, 250, { life: 40 }],
      ['hhou', 240, 300, { life: 30 }],
      ['hgry', -560, 0, { life: 50 }],
      ['Hamg', -560, 160, { life: 20, mana: 0 }],
    ])
    const sim = w.run,
      [, , both, tank, farm, air, life] = sim.units
    tickRun(w, 1)
    assert.equal(both.mods.regen, both.max * 0.01)
    assert.equal(both.mods.mana, both.maximumMana * 0.01)
    assert.equal(both.effects.filter((e) => e.id === 'ACnr').length, 1)
    assert.equal(life.mods.regen, life.max * 0.01)
    assert.equal(air.mods.regen, air.max * 0.01)
    assert.ok(!life.mods.mana && !farm.mods.regen && !tank.mods.regen)
  }
)

test(
  'running snapshots reconnect work sites, gather orders, sight and production without duplicating payment',
  { skip },
  () => {
    const rows = [
      ['htow', 0, 0],
      ['hpea', 310, 0],
      ['hpea', -320, 0],
      ['ngol', -800, 0, { gold: 1250, player: 15 }],
    ]
    const w = match(rows),
      [hall, builder, miner, mine] = w.run.units
    w.selected = new Set([builder.key])
    const farm = eco.placeBuilding(w, builder, 'hhou', { x: 620, y: 0 })
    assert.ok(eco.queueOrder(w, hall, 'train', 'hpea'))
    assert.ok(eco.gather(miner, mine))
    w.run.groups = { 2: [miner.key, builder.key] }
    w.run.fog = true
    tickRun(w, 5)
    updateVision(w.run, false)
    const key = mapIdentity(w.doc)
    const saved = structuredClone(captureRun(w, key))
    const next = match(rows)
    next.doc.objects[0].x += 50
    const original = next.run
    assert.throws(() => restoreRun(next, saved, mapIdentity(next.doc)), /地图已修改/)
    assert.equal(next.run, original)
    next.doc.objects[0].x -= 50
    restoreRun(next, saved, mapIdentity(next.doc))
    const sim = next.run
    assert.ok(sim.paused && farm.site.elapsed > 0)
    assert.equal(sim.units[1].job.target, sim.units[4])
    assert.equal(sim.units[2].job.target, sim.units[3])
    assert.equal(sim.units[4].site.elapsed, farm.site.elapsed)
    assert.equal(sim.units[0].queue[0].elapsed, hall.queue[0].elapsed)
    assert.deepEqual(sim.groups, w.run.groups)
    assert.deepEqual(next.selected, w.selected)
    assert.deepEqual(sim.vision, w.run.vision)
    assert.deepEqual(eco.bank(sim), eco.bank(w.run))
    sim.paused = false
    tickRun(next, 45)
    tickRun(w, 45)
    assert.equal(sim.units[4].site, null)
    assert.equal(sim.units.length, 6)
    assert.equal(sim.units[3].gold, mine.gold)
    assert.ok(mine.gold < 1250)
    assert.deepEqual(eco.bank(sim), eco.bank(w.run))
    assert.equal(next.doc.objects.length, 4)
  }
)
test('snapshot during town portal windup retains its item and consumes it exactly once', { skip }, () => {
  const rows = [
    ['hvlt', 0, 0],
    ['Hamg', 300, 0],
    ['hcas', -1280, 0],
  ]
  const w = match(rows),
    [shop, hero, castle] = w.run.units
  assert.ok(buyItem(w, shop, 'stwp', hero.key))
  useItem(w, hero, hero.inventory[0])
  assert.ok(targetItem(w, w.run.aim, castle, castle))
  tickRun(w, 2)
  const next = match(rows)
  restoreRun(next, structuredClone(captureRun(w, mapIdentity(w.doc))), mapIdentity(next.doc))
  const [, unit, base] = next.run.units
  assert.equal(unit.cast.itemOrder.entry, unit.inventory[0])
  assert.equal(unit.cast.b, base)
  next.run.paused = false
  tickRun(next, 4)
  assert.ok(distance(unit, base) < 500)
  assert.equal(unit.inventory.length, 0)
  assert.equal(hero.inventory.length, 1)
})

test(
  'busy halls accept training and research, reorder waiting jobs and keep the paid queue through upgrade and reload',
  { skip },
  () => {
    const rows = [
      ['htow', 0, 0],
      ['hvlt', 550, 0],
    ]
    const w = match(rows),
      hall = w.run.units[0],
      b = eco.bank(w.run)
    b.gold = b.wood = 2000
    assert.ok(eco.queueOrder(w, hall, 'upgrade', 'hkee'))
    tickRun(w, 8)
    const active = hall.queue[0],
      progress = active.elapsed
    assert.ok(eco.queueOrder(w, hall, 'train', 'hpea'))
    assert.ok(eco.queueOrder(w, hall, 'research', 'Rhpm'))
    assert.ok(!eco.queueOrder(w, hall, 'research', 'Rhpm'))
    assert.ok(!eco.queueOrder(w, hall, 'upgrade', 'hkee'))
    assert.ok(eco.queueOrder(w, hall, 'train', 'hpea'))
    assert.ok(eco.queueOrder(w, hall, 'train', 'hpea'))
    assert.ok(!eco.queueOrder(w, hall, 'train', 'hpea'))
    const paid = b.gold
    const tokens = hall.queue.map((q) => q.token)
    assert.ok(!eco.moveOrder(w, hall, 0, 1))
    assert.ok(!eco.moveOrder(w, hall, 3, 0))
    assert.ok(!eco.moveOrder(w, hall, 1, 5))
    assert.ok(eco.moveOrder(w, hall, 2, 1))
    assert.equal(hall.queue[0], active)
    assert.equal(active.elapsed, progress)
    assert.equal(b.gold, paid)
    assert.equal(eco.supply(w.run, 0).reserved, 3)
    eco.cancelOrder(w, hall, 3)
    assert.equal(b.gold, paid + 75)
    assert.equal(eco.supply(w.run, 0).reserved, 2)
    assert.deepEqual(
      hall.queue.map((q) => q.token),
      [tokens[0], tokens[2], tokens[1], tokens[4]]
    )
    const next = match(rows)
    restoreRun(next, structuredClone(captureRun(w, mapIdentity(w.doc))), mapIdentity(next.doc))
    next.run.paused = false
    tickRun(next, active.seconds - progress + 1)
    const keep = next.run.units[0]
    assert.equal(keep.id, 'hkee')
    assert.deepEqual(
      keep.queue.map((q) => q.id),
      ['Rhpm', 'hpea', 'hpea']
    )
    assert.ok(keep.queue[0].elapsed > 0)
    tickRun(next, 20)
    assert.equal(eco.bank(next.run).tech.Rhpm, 1)
    assert.equal(keep.queue[0].id, 'hpea')
    assert.equal(eco.supply(next.run, 0).used, 0)
    tickRun(next, 31)
    assert.equal(keep.queue.length, 0)
    assert.equal(eco.supply(next.run, 0).used, 2)
    assert.equal(eco.bank(next.run).gold, b.gold)
    assert.equal(eco.bank(next.run).wood, b.wood)
  }
)
test(
  'a queued upgrade can be moved after training or canceled without interrupting the active job',
  { skip },
  () => {
    const w = match([['htow', 0, 0]]),
      hall = w.run.units[0],
      b = eco.bank(w.run)
    b.gold = b.wood = 1000
    assert.ok(eco.queueOrder(w, hall, 'train', 'hpea'))
    tickRun(w, 2)
    assert.ok(eco.queueOrder(w, hall, 'upgrade', 'hkee'))
    assert.ok(eco.queueOrder(w, hall, 'train', 'hpea'))
    assert.ok(eco.moveOrder(w, hall, 1, 2))
    assert.deepEqual(
      hall.queue.map((q) => q.type),
      ['train', 'train', 'upgrade']
    )
    eco.cancelOrder(w, hall, 2)
    assert.equal(b.gold, 850)
    assert.equal(b.wood, 1000)
    assert.ok(eco.queueOrder(w, hall, 'upgrade', 'hkee'))
    tickRun(w, 29)
    assert.equal(hall.queue[0].type, 'upgrade')
    assert.ok(hall.queue[0].elapsed > 0)
    assert.ok(eco.queueOrder(w, hall, 'train', 'hpea'))
    eco.cancelOrder(w, hall, 0)
    assert.equal(hall.id, 'htow')
    assert.equal(b.gold, 775)
    assert.equal(b.wood, 1000)
    tickRun(w, 16)
    assert.equal(eco.supply(w.run, 0).used, 3)
  }
)

test('item sets roll independently including no-drop odds and category/level filters', { skip }, () => {
  const sets = [
    [
      { id: 'phea', chance: 15 },
      { id: 'rat6', chance: 30 },
    ],
    [{ id: 'YiI2', chance: 100 }],
    [{ id: 'YjI4', chance: 100 }],
    [{ id: 'YkI1', chance: 100 }],
  ]
  const [direct, permanent, charged, tome] = rollDrops(sets, db.item, () => 0.25)
  assert.equal(direct.id, 'rat6')
  assert.deepEqual(
    [permanent, charged, tome].map((a) => [a.type, a.level, a.pickRandom]),
    [
      ['永久', 2, true],
      ['可充能', 4, true],
      ['强化', 1, true],
    ]
  )
  assert.equal(rollDrops(sets, db.item, () => 0.75).length, 3)
  assert.equal(rollDrops([sets[0]], db.item, () => 0)[0].id, 'phea')
})
test(
  'a kill drops once, items survive a save and can be picked up, and tomes apply immediately',
  { skip },
  () => {
    const drops = ['rat6', 'tst2', 'phea'].map((id) => [{ id, chance: 100 }])
    const rows = [
      ['Hamg', -300, 0],
      ['nfsh', 0, 0, { player: 12, drops }],
    ]
    const w = match(rows)
    const [hero, creep] = w.run.units
    hurt(w.run, creep, 9999, 'spells', hero)
    kill(w.run, creep)
    const snapshot = structuredClone(captureRun(w, mapIdentity(w.doc)))
    assert.ok(!snapshot.state.itemCatalog)
    const next = match(rows)
    restoreRun(next, snapshot, mapIdentity(next.doc))
    const sim = next.run
    sim.paused = false
    const items = sim.actors.filter((a) => a.group === 'items')
    assert.equal(items.length, 3)
    assert.ok(distance(items[0], items[1]) >= 76)
    const mage = sim.units[0],
      bonus = mage.stats.bonus,
      hp = mage.max,
      str = mage.stats.str
    for (const o of items) {
      order(next, o, o)
      tickRun(next, 2)
      assert.ok(o.hidden && o.dead)
    }
    assert.equal(mage.stats.str, str + 2)
    assert.equal(mage.max, hp + 2 * sim.mechanics.StrHitPointBonus)
    assert.equal(mage.stats.bonus, bonus + 6)
    assert.deepEqual(
      mage.inventory.map((q) => q.id),
      ['rat6', 'phea']
    )
    assert.equal(mage.inventory[1].charges, db.item.get('phea').uses)
    assert.equal(next.doc.objects.length, 2)
  }
)
test('a lumber crew replaces a felled tree with reachable trees on its side of the water', { skip }, () => {
  const w = match([
    ['htow', -560, 0],
    ['hpea', -140, 0],
    ['hpea', -140, 80],
    ['hpea', -140, -80],
    ['ATtr', 0, 0],
    ['ATtr', 320, 0],
    ['ATtr', -240, 680],
    ['ATtr', -240, -680],
  ])
  const sim = w.run,
    [first, island] = sim.trees
  const width = sim.m.width * 4
  for (let i = 0; i < sim.m.height * 4; i++) sim.m.pathing[width * i + 69] |= 2
  sim.clearance.clear()
  w.selected = new Set(sim.units.slice(1).map((a) => a.key))
  first.hp = 3
  order(w, first, first)
  tickRun(w, 22)
  assert.ok(first.dead && island.hp === island.max)
  for (const a of sim.units.slice(1)) {
    assert.equal(a.job?.type, 'wood')
    assert.ok(sim.trees.slice(2).includes(a.job.target))
  }
  tickRun(w, 80)
  assert.equal(eco.bank(sim).wood, 150 + 3 + sim.trees[2].max + sim.trees[3].max)
})
test(
  'generated rivals pay for a hero and upgrades, hunt, and launch an attack without controlling player one',
  { skip },
  () => {
    const w = match([...opening, ['nftr', 0, -1090, { player: 12 }]])
    const sim = w.run,
      funds = eco.bank(sim, 1)
    const selection = new Set(w.selected)
    const hall = sim.units.find((a) => a.key === funds.start),
      home = sim.units.find((a) => a.key === eco.bank(sim).start)
    const creep = sim.units.find((a) => a.id === 'nftr')
    // A resource-rich map keeps this test independent of the tiny grove.
    funds.gold = 5000
    funds.wood = 2500
    tickRun(w, 180)
    const hero = heroesOf(sim, 1)[0]
    assert.ok(hero)
    assert.ok(funds.heroTrained && funds.gold < 5000)
    tickRun(w, 260)
    assert.ok(['ostr', 'ofrt'].includes(hall.id))
    assert.ok(creep.dead && funds.hunted)
    assert.ok(home.hp < home.max)
    assert.equal(eco.bank(sim).gold, 500)
    assert.deepEqual(w.selected, selection)
  }
)

test('looted strength, intelligence and agility equipment use their own attributes', { skip }, () => {
  const w = match([
    ['Hamg', -200, 0],
    ['nftr', 0, 0, { player: 12, drops: ['rst1', 'rin1', 'rag1'].map((id) => [{ id, chance: 100 }]) }],
  ])
  const [hero, victim] = w.run.units,
    { str, agi, int } = hero.stats
  const hp = hero.max,
    mp = hero.maximumMana,
    armor = hero.stats.def
  kill(w.run, victim)
  const items = w.run.actors.filter((a) => a.group === 'items')
  const pickup = (a) => {
    order(w, a, a)
    tickRun(w, 2)
  }
  pickup(items[0])
  assert.equal(hero.stats.str, str + 3)
  assert.equal(hero.max, hp + 3 * db.mechanics.StrHitPointBonus)
  assert.equal(hero.maximumMana, mp)
  pickup(items[1])
  assert.equal(hero.stats.int, int + 3)
  assert.equal(hero.maximumMana, mp + 3 * db.mechanics.IntManaBonus)
  assert.equal(hero.stats.def, armor)
  pickup(items[2])
  assert.equal(hero.stats.agi, agi + 3)
  assert.ok(Math.abs(hero.stats.def - armor - 3 * db.mechanics.AgiDefenseBonus) < 1e-6)
})

test(
  'the castle bell sends nearby workers to arm, preserves production and protects the hall',
  { skip },
  () => {
    const w = match([
      ['hcas', 0, 0],
      ['hpea', 0, 950],
      ['hpea', 760, 520],
      ['hpea', -840, 250],
      ['hpea', 840, -300],
      ['ogru', 0, -425, { player: 1 }],
      ['ogru', -120, -440, { player: 1 }],
      ['hpea', -850, -750, { player: 1 }],
    ])
    const sim = w.run,
      [castle, ...units] = sim.units
    const workers = units.slice(0, 4),
      raiders = units.slice(4, 6)
    const source = JSON.stringify(w.doc.objects)
    const sounds = []
    w.effectSound = (key) => sounds.push(key)
    w.selected = new Set(raiders.map((a) => a.key))
    order(w, castle, castle)
    tickRun(w, 2)
    assert.ok(castle.hp < castle.max)
    assert.ok(eco.queueOrder(w, castle, 'train', 'hpea'))
    const before = eco.supply(sim, 0)
    w.selected = new Set([castle.key])
    const bell = castle.skills.find((s) => s.id === 'Amic')
    armSkill(w, castle, bell)
    assert.equal(w.message, '4 名农夫正在集结')
    assert.ok(sounds.includes('townhallcalltoarms'))
    tickRun(w, 0.5)
    assert.ok(workers.every((a) => a.id === 'hpea' && a.job.kind === 'mobilize' && a.path.length))
    tickRun(w, 10)
    assert.equal(units.at(-1).id, 'hpea')
    for (const a of workers) {
      assert.equal(a.id, 'hmil')
      assert.equal(a.stats.def, db.unit.get('hmil').stats.def)
      assert.equal(a.speed, db.unit.get('hmil').stats.spd)
      assert.ok(raiders.includes(a.target))
    }
    assert.ok(raiders.some((o) => o.hp < o.max))
    assert.ok(castle.queue[0].elapsed >= 10)
    assert.deepEqual(eco.supply(sim, 0), before)
    assert.equal(JSON.stringify(w.doc.objects), source)
  }
)

test('mobilization keeps resources, work and individual 40-second timers across snapshots', { skip }, () => {
  const w = match(opening)
  const sim = w.run,
    funds = eco.bank(sim)
  sim.rivals = false
  const hall = sim.units.find((a) => a.key === funds.start)
  const workers = sim.units.filter((a) => a.player === 0 && a.id === 'hpea')
  const mine = sim.units.find((a) => a.id === 'ngol' && a.x < 0)
  const tree = sim.trees.find((o) => o.x < 0)
  for (const [i, a] of workers.entries()) eco.gather(a, i < 3 ? mine : tree)
  tickRun(w, 8)
  const bell = hall.skills.find((s) => s.id === 'Amic')
  assert.ok(bell)
  const wood = funds.wood + workers.reduce((n, a) => n + (a.cargo?.type === 'wood' ? a.cargo.amount : 0), 0)
  assert.ok(wood > 150)
  armSkill(w, hall, bell)
  tickRun(w, 12)
  assert.equal(funds.wood, wood)
  assert.ok(workers.every((o) => o.id === 'hmil' && !o.cargo && !o.inside))
  const key = mapIdentity(w.doc)
  const next = match(opening)
  restoreRun(next, structuredClone(captureRun(w, key)), key)
  next.run.paused = false
  const team = next.run.units.filter((a) => a.id === 'hmil')
  assert.equal(team.length, 5)
  tickRun(next, Math.min(...team.map((o) => o.militia.until)) - next.run.time - 0.1)
  assert.ok(team.every((a) => a.id === 'hmil'))
  tickRun(next, 12)
  assert.deepEqual(
    team.map((a) => a.id),
    Array(5).fill('hpea')
  )
  assert.deepEqual(
    team.map((a) => a.job?.type),
    ['gold', 'gold', 'gold', 'wood', 'wood']
  )
  tickRun(next, 25)
  assert.ok(eco.bank(next.run).wood > wood && eco.bank(next.run).gold > funds.gold)
})

test(
  'bell radius, individual selection, nearest hall, early recall and failed mobilization',
  { skip },
  () => {
    const w = match([
      ['hkee', -1100, 0],
      ['hcas', 1100, 0],
      ['hpea', -250, 0],
      ['hpea', 200, 0],
      ['hpea', 1050, 650],
    ])
    const [keep, castle, a, b, far] = w.run.units
    w.run.autoAttack = false
    const call = (o) =>
      armSkill(
        w,
        o,
        o.skills.find((s) => s.id === (o.row.building ? 'Amic' : 'Amil'))
      )
    call(keep)
    assert.equal(a.job.target, keep)
    assert.equal(b.job.target, keep)
    assert.ok(!far.job)
    tickRun(w, 0.5)
    call(keep)
    assert.ok(!a.job && !b.job)
    w.selected = new Set([a.key, b.key])
    call(a)
    assert.equal(a.job.target, keep)
    assert.equal(b.job.target, castle)
    kill(w.run, castle)
    tickRun(w, 6)
    assert.equal(b.id, 'hpea')
    assert.ok(!b.job)
    assert.equal(a.id, 'hmil')
    a.hp = 90
    call(a)
    assert.equal(a.id, 'hpea')
    assert.equal(a.hp, 90)
    assert.equal(a.speed, db.unit.get('hpea').stats.spd)
    assert.equal(a.stats.def, 0)
    kill(w.run, keep)
    call(a)
    assert.match(w.message, /需要已完工/)
  }
)
