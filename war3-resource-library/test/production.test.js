import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { out } from '../tools/assets.js'
import { indexFiles, resolveModel } from '../shared/catalog.js'
import {
  unitOptions,
  unitSequence,
  buildingAnimations,
  processStatus,
  processDemo,
  researchChanges,
  buildingSounds,
} from '../web/production.js'
import { buffArt, glowModels } from '../web/buffs.js'
import { statusDemo, unitDemo } from '../web/demo.js'

const load = (k) => JSON.parse(fs.readFileSync(path.join(out, k + '.json')))
const ready = fs.existsSync(path.join(out, 'mechanics.json')) && load('mechanics').previewVersion === 6
const shared = ready && {
  unit: new Map(load('units').map((u) => [u.id, u])),
  skill: new Map(load('skills').map((s) => [s.id, s])),
  mechanics: load('mechanics'),
  modelIndex: indexFiles(load('models')),
}
const local = (name, run) => test(name, { skip: !ready }, () => run(shared))

test('stand, work and shared tower construction match the selected branch', () => {
  const model = {
    sequences: [
      'Stand',
      'Stand Work',
      'Stand Upgrade First Work',
      'Stand Upgrade Second',
      'Stand Upgrade First Ready Attack',
      'Birth',
      'Birth Upgrade First Second Third',
    ].map((name) => ({ name })),
  }
  const tower = { animProps: ['upgrade', 'first'] }
  assert.equal(unitSequence(model, tower).name, 'Stand Upgrade First Ready Attack')
  assert.equal(unitSequence(model, tower, 'birth').name, 'Birth Upgrade First Second Third')
  assert.equal(unitSequence(model, tower, 'work').name, 'Stand Upgrade First Work')
  assert.equal(unitSequence(model, {}).name, 'Stand')
})

test('an attack clip for one tower branch never replaces another branch or restarts its stand loop', () => {
  const model = {
    sequences: [
      'Stand Ready Attack',
      'Stand Upgrade First Ready Attack',
      'Attack Stand  Ready Upgrade Second',
      'Stand Upgrade Second',
      'Stand Upgrade Third Attack Ready',
    ].map((name) => ({ name })),
  }
  const branch = (tag) => buildingAnimations(model, { building: {}, animProps: ['upgrade', tag] })
  const guard = branch('first'),
    cannon = branch('second'),
    arcane = branch('third')
  assert.equal(guard.attack, undefined)
  assert.equal(guard.stand, model.sequences[1])
  assert.equal(cannon.attack, model.sequences[2])
  assert.equal(cannon.stand, model.sequences[3])
  assert.equal(arcane.attack, undefined)
  assert.equal(arcane.stand, model.sequences[4])
})

local('armed buildings keep the correct model branch while firing and producing', (db) => {
  const clips = (id) => {
    const u = db.unit.get(id)
    return buildingAnimations(load('models/' + resolveModel(db.modelIndex, u.model).file), u)
  }
  for (const id of [
    'hgtw',
    'hatw',
    'owtw',
    'unp1',
    'unp2',
    'nbt1',
    'nbt2',
    'ndt1',
    'ndt2',
    'net1',
    'net2',
    'nft1',
    'nft2',
    'ntt1',
    'ntx2',
  ]) {
    const { stand, work, attack } = clips(id)
    assert.equal(attack, undefined, id)
    for (const tag of db.unit.get(id).animProps) {
      assert.ok(stand.name.toLowerCase().includes(tag), id)
      assert.ok(work.name.toLowerCase().includes(tag), id)
    }
  }
  assert.match(clips('unp2').work.name, /Work Upgrade Second/i)
  assert.match(clips('hctw').attack.name, /^Attack.*Upgrade Second/i)
  assert.match(clips('uzg1').attack.name, /^Attack Upgrade First/i)
  assert.match(clips('uzg2').attack.name, /^Attack Upgrade Second/i)
  assert.match(clips('eaoe').attack.name, /alternate attack/i)
})

local('every explicit building upgrade has a preview, build animation and matching final stance', (db) => {
  let n = 0
  for (const u of db.unit.values())
    for (const id of u.building?.upgrades || []) {
      n++
      const next = db.unit.get(id)
      assert.ok(next.building.from.includes(u.id))
      const opt = unitOptions(db, u).upgrade.find((o) => o.path?.length === 2 && o.target === next)
      assert.ok(opt)
      const m = load('models/' + resolveModel(db.modelIndex, u.model).file)
      assert.equal(next.model, u.model)
      const end = unitSequence(m, next)
      assert.ok(end)
      for (const tag of next.animProps) assert.ok(end.name.toLowerCase().includes(tag), id + ' ' + tag)
      assert.ok(unitSequence(m, next, 'birth'))
      const p = processDemo(db, u, opt).process
      assert.ok(p.cues.some((c) => c.loop && c.end === p.end))
      assert.ok(p.cues.some((c) => c.speech && c.start === p.end))
      assert.equal(processStatus(p, p.end).progress, 1)
      assert.equal(processStatus(p, 0.2).progress, 0)
    }
  assert.equal(n, 20)
})
local('multistage construction uses per-stage game times and does not bill earlier levels twice', (db) => {
  const u = db.unit.get('hcas')
  const option = unitOptions(db, u).build[0]
  const p = processDemo(db, u, option, { realTime: true }).process
  assert.deepEqual(
    p.steps.map((s) => s.unit.id),
    ['htow', 'hkee', 'hcas']
  )
  assert.deepEqual(
    p.steps.map((s) => s.gold),
    [385, 320, 360]
  )
  for (const s of p.steps) {
    assert.ok(Math.abs(s.end - s.start - s.seconds) < 0.01)
    assert.ok(Math.abs(processStatus(p, (s.start + s.end) / 2).progress - 0.5) < 0.01)
  }
  assert.ok(processDemo(db, u, option).duration < p.end)
  assert.equal(p.cues.filter((c) => c.loop).length, 3)
})
local('selection, placement, race construction, training and completion audio are available', (db) => {
  for (const id of ['hhou', 'ogre', 'unpl', 'etol']) {
    const u = db.unit.get(id)
    const sounds = buildingSounds(db.mechanics.sounds, u)
    for (const k of ['selection', 'place', 'constructing', 'loop', 'done', 'upgrade', 'research'])
      assert.ok(db.mechanics.sounds.clips[sounds[k]]?.files.length, id + ' ' + k)
    const p = processDemo(db, u, unitOptions(db, u).build[0]).process
    assert.ok(p.cues.some((c) => c.key === sounds.place))
    assert.ok(p.cues.some((c) => c.key === sounds.done && c.speech))
  }
  const h = db.unit.get('hbar')
  const p = processDemo(db, h, unitOptions(db, h).produce[0]).process
  assert.equal(p.target.id, 'hfoo')
  assert.ok(p.cues.some((c) => c.key === 'footmanready' && c.start === p.end))
})

local('hero level, alternate units, attack dice and building skills use the correct actor', (db) => {
  const hero = db.unit.get('Hamg')
  assert.equal(
    processDemo(db, hero, unitOptions(db, hero).upgrade[0], { level: 7 }).process.title,
    '等级 6 → 7'
  )
  for (const [before, after] of [
    ['ohun', 'otbk'],
    ['hmtt', 'hrtt'],
  ]) {
    const u = db.unit.get(before)
    const p = processDemo(db, u, unitOptions(db, u).upgrade[0]).process
    assert.equal(p.after.id, after)
    assert.ok(p.after.animProps.includes('alternate'))
  }
  const footman = db.unit.get('hfoo')
  assert.deepEqual(researchChanges(footman, db.mechanics.tech.Rhar, 1), [['护甲', 4, 6]])
  assert.deepEqual(researchChanges(footman, db.mechanics.tech.Rhme, 0), [['攻击力', '12 – 13', '13 – 15']])
  const u = db.unit.get('hctw')
  const option = unitOptions(db, u).ability.find((o) => o.skill.id === 'Afsh')
  assert.equal(unitDemo(db, u, option, { rank: 0 }).source, u)
})

local('status profiles cover all skill references and distinguish carrier, target and full actions', (db) => {
  const buffs = new Map(load('buffs').map((b) => [b.id, b]))
  for (const s of db.skill.values())
    for (const l of s.levels) for (const id of l.status) assert.ok(buffs.get(id)?.sources.includes(s.id), id)
  for (const id of ['BHab', 'BUav', 'BEar']) {
    const art = buffArt(db, buffs.get(id))
    assert.ok(art.some((e) => e.carrier))
    assert.ok(art.some((e) => !e.carrier && e.attach === 'origin'))
  }
  const show = (id) => statusDemo(db, buffs.get(id), buffArt(db, buffs.get(id)))
  assert.equal(show('BOhx').action.kind, 'hex')
  assert.equal(show('BOmi').action.kind, 'split')
  assert.equal(show('Binv').material.kind, 'invisible')
  assert.equal(show('Bmlt').source.id, 'hgry')
  assert.equal(show('Bblo').growth, 1.3)
  assert.ok(glowModels(load('models')).length)
})
local('all item abilities, vendor links and scenery variants resolve locally', (db) => {
  for (const row of [...load('items'), ...load('doodads'), ...load('destructibles')]) {
    assert.ok(row.name)
    for (const v of row.variants || [row]) {
      const m = resolveModel(db.modelIndex, v.model) || resolveModel(db.modelIndex, v.hdModel, true)
      assert.ok(m && !m.error, row.id + ' ' + v.model)
      assert.ok(v.tint.every(Number.isFinite))
    }
    for (const id of row.abilities || []) assert.ok(db.skill.has(id))
    for (const id of row.sellers || []) assert.ok(db.unit.get(id).building.shop.includes(row.id))
    for (const key of [row.deathSound, row.ambient]) if (key) assert.ok(db.mechanics.sounds.clips[key])
  }
  assert.ok(db.unit.get('hvlt').building.shop.includes('phea'))
})
