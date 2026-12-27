import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import viewer from 'mdx-m3-viewer'
import { newTerrain, makePathing, writeTerrain, at } from '../shared/terrain.js'
import { openMap, exportMap } from '../shared/mapFile.js'
import { readObjects, placement, ground, worldPos, cellPos } from '../shared/placements.js'
import { shores } from '../web/mapScene.js'
import { mapTools } from '../web/mapTools.js'
import { edgeVector } from '../web/mapCamera.js'
import { commandPages } from '../web/commandGrid.js'
import { fadeRenderer } from '../web/materials.js'
import { findRoute, prepareRun, order, tickRun } from '../web/mapRuntime.js'
import { testArchive } from '../tools/testMap.js'
import { out } from '../tools/assets.js'

const p = viewer.parsers.w3x
const water = { height: -0.7, shoreline: ['straight', 'inner', 'outer'] }
const catalog = {
  sets: { L: { tiles: ['Ldrt'], cliffs: ['CLdi'], water } },
  tiles: { Ldrt: { walk: true, build: true, fly: true } },
  cliffs: { CLdi: {} },
}
const db = { destructibles: [{ id: 'ATtr' }], item: new Map([['phea', {}]]) }
function blank() {
  const terrain = newTerrain(catalog, 'L', 32, 32)
  terrain.pathing = makePathing(terrain, catalog)
  const doc = { name: 'Test.w3x', terrain }
  readObjects(p, doc, db)
  return doc
}
test('tree placement follows the pointer without editing the layout until a stamp', () => {
  const doc = blank()
  const w = mapTools(doc, { ...db, units: [], items: [], doodads: [] }, catalog, p)
  w.update = () => {}
  w.setTab('destructibles')
  w.pickType(db.destructibles[0])
  w.cursor({ x: 16, y: 16 })
  assert.equal(w.ghost.id, 'ATtr')
  w.move(null, null, { x: 19, y: 18 })
  assert.deepEqual(cellPos(doc.terrain, w.ghost), [19, 18])
  assert.equal(doc.objects.length, 1)
  w.stamp({})
  const placed = doc.objects.at(-1)
  assert.notEqual(placed.key, 'ghost')
  w.cursor({ x: 21, y: 20 })
  assert.deepEqual(cellPos(doc.terrain, placed), [19, 18])
  assert.deepEqual(cellPos(doc.terrain, w.ghost), [21, 20])
  w.setTab('select')
  assert.equal(w.ghost, null)
  assert.equal(doc.objects.length, 2)
})

test('placement transparency preserves the tree cutout and leaves shared materials unchanged', () => {
  const gl = { CONSTANT_ALPHA: 1, ONE_MINUS_CONSTANT_ALPHA: 2, colorMask() {}, blendColor() {} }
  const layer = { filterMode: 1, blended: false }
  const draws = []
  const group = {
    render(obj) {
      const batch = this.model.batches[0]
      // The classic MDX shader discards foliage below this threshold.
      if (batch.layer.filterMode === 1 && obj.vertexColor[3] < 0.75) return
      draws.push(batch.layer.blended)
    },
  }
  const model = { viewer: { gl }, batches: [{ layer }], opaqueGroups: [group] }
  group.model = model
  const preview = {
    model,
    vertexColor: [1, 1, 1, 0.6],
    renderOpaque() {
      group.render(this)
    },
    renderTranslucent() {},
  }
  fadeRenderer(preview)
  preview.renderOpaque()
  preview.renderTranslucent()
  assert.deepEqual(draws, [false, true])
  assert.equal(preview.vertexColor[3], 0.6)
  assert.equal(layer.blended, false)
})

function scene() {
  const doc = blank()
  doc.objects.push(
    placement(
      'units',
      'Hamg',
      'hero',
      1,
      { x: 128, y: -64 },
      {
        level: 10,
        angle: 45,
        skills: [{ id: 'AHbz', level: 3, auto: 0 }],
        inventory: [{ slot: 3, id: 'phea' }],
        life: 80,
        mana: 110,
      }
    ),
    placement('items', 'phea', 'pickup', 2, { x: 77, y: 53 }),
    placement(
      'destructibles',
      'ATtr',
      'tree',
      3,
      { x: -130, y: 94 },
      { life: 30, drops: [[{ id: 'phea', chance: 60 }]] }
    ),
    placement('doodads', 'APms', 'rock', 4, { x: 65, y: 23 }, { scale: [1, 1.25, 1.5], alt: 55 }),
    placement('units', 'hrif', 'enemy', 5, { x: -96, y: -16 }, { player: 1 })
  )
  return doc
}
function reopen(bytes) {
  const doc = openMap(p, bytes, catalog, 'Test.w3x')
  readObjects(p, doc, db)
  return doc
}
function archive(bytes) {
  const map = new p.Map()
  map.load(bytes, false)
  return map
}
test('model-space placement follows terrain and only shore cells have shoreline emitters', () => {
  const m = blank().terrain
  const pos = worldPos(m, 16.25, 16.5)
  assert.deepEqual(cellPos(m, pos), [16.25, 16.5])
  assert.equal(ground(m, pos), 0)
  at(m, 16, 16).z = 1
  assert.equal(ground(m, pos), 64)
  at(m, 16, 16).z = 0
  const waves = () => shores(m, water, 16, 16, 1).map((w) => w.model)
  const wet = (x, y, w = 1) => Object.assign(at(m, x, y), { water: true, w })
  assert.deepEqual(waves(), [])
  wet(17, 16)
  assert.deepEqual(waves(), ['inner'])
  wet(17, 17)
  assert.deepEqual(waves(), ['straight'])
  wet(16, 17, 2)
  assert.deepEqual(waves(), ['outer'])
  wet(16, 16, 2)
  assert.deepEqual(waves(), [])
  at(m, 16, 17).water = at(m, 17, 16).water = false
  assert.deepEqual(waves(), ['inner', 'inner'])
})
test('W3X round trip preserves all four object types, abilities, inventory, drops and subsequent edits', () => {
  const doc = scene(),
    bytes = exportMap(p, doc),
    map = archive(bytes)
  assert.match(map.get('war3map.j').text(), /SetUnitAbilityLevel\(u,'AHbz',3\)/)
  assert.equal(map.getMapInformation().players.length, 2)
  const edited = reopen(bytes)
  assert.equal(edited.objects.length, 6)
  for (const o of doc.objects) {
    const v = edited.objects.find((a) => a.id === o.id)
    for (const k of ['group', 'number', 'x', 'y', 'alt', 'scale', 'life', 'inventory', 'skills', 'drops'])
      assert.deepEqual(v[k], o[k], o.id + ' ' + k)
    assert.ok(Math.abs(o.angle - v.angle) < 0.001)
  }
  edited.objectsEdited = true
  edited.objects = edited.objects.filter((o) => o.id !== 'phea')
  Object.assign(
    edited.objects.find((o) => o.id === 'Hamg'),
    { x: 234, angle: 180, edited: true }
  )
  const next = exportMap(p, edited)
  assert.equal(reopen(next).objects.length, 5)
  const script = archive(next).get('war3map.j').text()
  assert.match(script, /'Hamg',234.000,-64.000,180.000/)
  assert.doesNotMatch(script, /set it=CreateItem\(/)
})
test('export never replaces the imported map author’s script with preview code', () => {
  const map = archive(exportMap(p, scene()))
  map.set('war3map.j', new TextEncoder().encode('// Existing triggers'))
  const doc = reopen(map.save())
  doc.objectsEdited = true
  doc.objects.pop()
  const saved = archive(exportMap(p, doc))
  assert.equal(saved.get('war3map.j').text(), '// Existing triggers')
})
test(
  'test client builds a clean archive from validated terrain and object IDs only',
  { skip: !fs.existsSync(path.join(out, 'units.json')) },
  () => {
    const { objects, terrain } = scene()
    const payload = {
      objects,
      terrain: Buffer.from(writeTerrain(terrain)).toString('base64'),
      pathing: Buffer.from(terrain.pathing).toString('base64'),
      script: 'untrusted',
    }
    const bytes = testArchive(payload)
    assert.equal(reopen(bytes).objects.length, 6)
    assert.doesNotMatch(archive(bytes).get('war3map.j').text(), /untrusted/)
    objects[1].skills[0].id = 'bad!'
    assert.throws(() => testArchive(payload), /ID|对象/)
  }
)
test('orders obey pathing, attack on impact, pause, resume after edit, and never write combat state to design', () => {
  const doc = blank(),
    m = doc.terrain
  const start = { x: 16, y: 16 },
    end = { x: 240, y: 16 }
  const index = 64 * 128 + 65
  m.pathing[index] = 2
  assert.ok(findRoute(m, start, end, 2).some((p) => p.y !== 16))
  assert.ok(findRoute(m, start, end, 4).every((p) => p.y === 16))
  const archer = placement('units', 'hrif', 'a', 1, start)
  const enemy = placement('units', 'hfoo', 'b', 2, end, { player: 1 })
  doc.objects.push(archer, enemy)
  const slot = {
    kind: 'missile',
    point: 0.1,
    model: 'arrow',
    speed: 256,
    range: 400,
    cooldown: 2,
    min: 20,
    max: 20,
    targets: 'ground',
  }
  const w = {
    doc,
    db: { mechanics: {} },
    row: (o) => ({ stats: { hp: 100, spd: 250 }, attacks: o.id === 'hrif' ? [slot] : [] }),
    selected: new Set(['a']),
    notify() {},
    speak() {},
  }
  w.run = prepareRun(w)
  const [a, b] = w.run.actors
  order(w, end, b)
  for (let i = 0; i < 5; i++) tickRun(w, 0.1)
  assert.equal(b.hp, 100)
  assert.equal(w.run.shots.length, 1)
  w.run.paused = true
  tickRun(w, 2)
  assert.equal(b.hp, 100)
  doc.objects.push(placement('items', 'phea', 'c', 3, start))
  w.run = prepareRun(w, w.run)
  assert.equal(w.run.actors[1], b)
  for (let i = 0; i < 8; i++) tickRun(w, 0.1)
  assert.equal(b.hp, 80)
  order(w, start, w.run.actors[2])
  tickRun(w, 0.1)
  assert.deepEqual(a.inventory, [{ slot: 0, id: 'phea' }])
  assert.deepEqual(archer.inventory, [])
  assert.equal(enemy.life, -1)
  assert.equal(prepareRun(w).actors[1].hp, 100)
})

test('edge scrolling uses viewport coordinates with independent axes and a quiet interior', () => {
  const vector = (x, y) => edgeVector(x, y, 1000, 600, 20)
  assert.deepEqual(vector(500, 300), [0, 0])
  assert.deepEqual(vector(0, 0), [1, 1])
  assert.deepEqual(vector(10, 590), [0.5, -0.5])
  assert.deepEqual(vector(1000, 600), [-1, -1])
  assert.deepEqual(vector(1001, 300), [0, 0])
})

test('worker command cells keep Build in the lower left and reserve the lower right for cargo', () => {
  const base = 'MSAPH'.split('').map((hot) => ({ hot }))
  const build = { hot: 'B', slot: 8 },
    gather = { hot: 'G', slot: 5 },
    delivery = { slot: 11 },
    skill = { hot: 'Q' }
  const orders = [...base, gather, { slot: 6 }, { slot: 7 }, build, skill]
  const [empty] = commandPages(orders, true)
  const [loaded] = commandPages([delivery, ...orders], true)
  assert.deepEqual(empty.slice(0, 11), loaded.slice(0, 11))
  assert.equal(loaded[8], build)
  assert.equal(loaded[9], skill)
  assert.equal(loaded[11], delivery)
  const more = commandPages([...orders, ...Array.from({ length: 16 }, () => ({}))], true)
  assert.ok(more.every((page) => page[8] === build))
})

test('shared W3I item tables survive edits and a custom drop detaches only its unit', () => {
  const map = archive(exportMap(p, scene()))
  const info = map.getMapInformation()
  const item = Object.assign(new p.w3i.RandomItem(), { id: 'YiI2', chance: 100 })
  const group = Object.assign(new p.w3i.RandomItemSet(), { items: [item] })
  info.randomItemTables = [Object.assign(new p.w3i.RandomItemTable(), { id: 7, name: 'loot', sets: [group] })]
  map.set('war3map.w3i', info.save())
  const units = new p.unitsdoo.File()
  units.load(map.get('war3mapUnits.doo').arrayBuffer(), 127)
  for (const a of units.units) if (['Hamg', 'hrif'].includes(a.id)) a.droppedItemTable = 7
  map.set('war3mapUnits.doo', units.save(127))
  const doc = reopen(map.save())
  const hero = doc.objects.find((o) => o.id === 'Hamg')
  assert.deepEqual(hero.drops, [[{ id: 'YiI2', chance: 100 }]])
  doc.objectsEdited = true
  Object.assign(hero, { drops: [[{ id: 'phea', chance: 30 }]], edited: true })
  Object.assign(
    doc.objects.find((o) => o.id === 'hrif'),
    { x: 300, edited: true }
  )
  const saved = reopen(exportMap(p, doc))
  assert.deepEqual(saved.objects.find((o) => o.id === 'Hamg').drops, hero.drops)
  assert.equal(saved.objects.find((o) => o.id === 'hrif').dropTable, 7)
})
