import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { out } from '../tools/assets.js'
import { indexFiles, resolveModel } from '../shared/catalog.js'
import { demoFor, buildDemo, trajectory, flightPose } from '../web/demo.js'
import { attackDemo, preferredWeapon, weaponTargets } from '../web/weapons.js'
import { materialAt } from '../web/materials.js'
import { swarmPosition } from '../web/swarm.js'
import { growthFactor } from '../web/actions.js'
import { barragePlan, reactionAt, reactionPlan, reactTarget } from '../web/reactions.js'
import { modelSounds, skillSounds } from '../web/sound.js'
import { damageTimes, damageTarget, bloodFile } from '../web/damage.js'
import { wellArt, wellHeight } from '../web/moonwell.js'

test('launch offsets include both units’ flying heights and extra lift preserves endpoints', () => {
  const source = { launch: [8, 20, 50], stats: { moveheight: 120 } }
  const target = { impactZ: 70, stats: { moveheight: 200 } }
  const arc = trajectory(source, target, { missileArc: 0.35 })
  assert.deepEqual(flightPose(arc, 0, 95).pos, [-160, -8, 170])
  assert.deepEqual(flightPose(arc, 1, 95).pos, [180, 0, 270])
  const { pos, rotation } = flightPose(arc, 0.5, 95)
  assert.equal(pos[2], 220 + arc.arc + 95)
  assert.ok(Math.abs(Math.hypot(...rotation) - 1) < 1e-6)
  const ground = trajectory(source, target, { code: 'AOsh' })
  assert.equal(flightPose(ground, 0.5).pos[2], 0)
})

test('impale travels before launch, holds the victim for DataD, lands and releases the stun', () => {
  const level = { data: { dataa: 600, datab: 0.3, datad: 1 }, dur: 2 }
  const r = reactionPlan({ code: 'AUim' }, level, 0.4, 0)
  assert.ok(Math.abs(r.hit - 0.58) < 1e-6)
  assert.equal(reactionAt(r, 0.55).z, 0)
  assert.ok(reactionAt(r, r.hit + 0.5).z > 200)
  assert.equal(reactionAt(r, r.land).z, 0)
  assert.equal(reactionAt(r, r.land + 0.2).frozen, true)
  assert.equal(reactionAt(r, r.end).frozen, false)
  assert.equal(reactionAt(r, 0).frozen, false)
  const fire = reactionPlan({ code: 'AHfs' }, { data: { datab: 0.33, datad: 1 }, cast: 0.9, dur: 9 }, 0.5, 0)
  assert.equal(fire.hits.length, 15)
  assert.equal(reactionAt(fire, 1).z, 0)
  assert.equal(reactionAt(fire, 1).turn, 0)
})

test('hits keep the original facing, position and idle animation, including repeated damage and seeking', () => {
  const target = { model: { sequences: [{ name: 'Stand - 1' }] }, obj: {} }
  const stand = [/^stand/i]
  for (const kind of ['hit', 'fire', 'stun', 'sleep']) {
    const reaction = { kind, hits: [0.5, 1], hit: 0.5, end: 2 }
    for (const t of [0, 0.5, 0.6, 1.12, 2.1, 0.72]) {
      // An ordinary hit must also work on an actor with no transform setters.
      reactTarget(
        target,
        [10, 7, 120],
        reaction,
        t,
        0,
        (_, age, clips) => {
          if (kind === 'hit' || kind === 'fire') {
            assert.equal(age, t)
            assert.equal(clips, stand)
          }
        },
        stand
      )
    }
  }
  target.model.sequences.push({ name: 'Stand  Hit', interval: [2500, 3100] })
  const hit = { kind: 'hit', hits: [1], hit: 1 }
  for (const t of [1.4, 1.7, 0.9]) {
    reactTarget(
      target,
      [0, 0, 0],
      hit,
      t,
      0,
      (_, age, clips) => {
        if (t === 1.4) {
          assert.ok(clips[0].test('Stand  Hit'))
          assert.equal(age, t - 1)
        } else assert.equal(clips, stand)
      },
      stand
    )
  }
})

test('only cyclone turns the unit, impale lifts it without changing its facing', () => {
  const level = { data: { dataa: 600, datab: 0.3, datad: 1 }, dur: 2 }
  const rotations = [],
    positions = []
  const target = {
    enemy: true,
    model: { sequences: [] },
    obj: {
      setLocation: (p) => positions.push(p),
      setRotation: (q) => rotations.push(q),
    },
  }
  for (const code of ['AUim', 'Acyc']) {
    const r = reactionPlan({ code }, level, 0.5, 0)
    for (const t of [r.hit + 0.5, r.land + 0.1, 0]) reactTarget(target, [30, 20, 0], r, t, 0, () => {}, [])
    assert.ok(positions[0][2] > 0)
    assert.deepEqual(positions[1], [30, 20, 0])
    assert.deepEqual(positions[2], [30, 20, 0])
    positions.length = 0
    if (code === 'AUim') assert.equal(rotations.length, 0)
    else {
      assert.notDeepEqual(rotations[0], rotations[1])
      assert.deepEqual(rotations[1], rotations[2])
    }
  }
})

test('spray waves and rocket counts use different units for DataF', () => {
  const path = { from: [-180, 0, 90] }
  for (let rank = 1; rank <= 3; rank++) {
    const spray = barragePlan(
      { code: 'ANhs', missileArc: 0.4, missileSpeed: 700 },
      { area: 250, data: { datac: 6, datab: 1, dataf: 2 + rank } },
      0.4,
      path
    )
    assert.equal(spray.shots.length, 6 * (rank + 2))
    assert.equal(spray.shots[6].start, 1.4)
    assert.ok(spray.shots.every((s) => s.impact > s.start && s.impact < spray.duration && s.arc > 0))
    assert.deepEqual(spray.hits, [])
    const rocket = barragePlan(
      { code: 'ANcs', missileArc: 0.2, missileSpeed: 700 },
      { area: 200, data: { datac: rank * 6, datab: 0.25, dataf: 1.01 } },
      0.53,
      path
    )
    assert.equal(rocket.shots.length, rank * 6)
    assert.equal(rocket.hits.length, 4)
    assert.equal(new Set(rocket.shots.map((s) => s.start)).size, rank * 6)
    assert.equal(new Set(rocket.shots.map((s) => s.to.join(','))).size, rank * 6)
  }
})

test('model events fire once at sequence start and across a wrap, never on held frames', () => {
  const model = {
    sequences: [{ interval: [333, 1333] }],
    eventObjects: [{ type: 'SND', tracks: [333, 1313], id: 'aomc ', globalSequence: -1 }],
  }
  const obj = { model, sequence: 0, frame: 340 }
  const bank = { AOMC: 'mirrorimage' }
  assert.deepEqual(modelSounds(obj, null, bank), ['mirrorimage'])
  assert.deepEqual(modelSounds(obj, { ...obj }, bank), [])
  assert.deepEqual(modelSounds(obj, { ...obj, frame: 1200 }, bank), ['mirrorimage'])
  assert.deepEqual(modelSounds(obj, { ...obj, frame: 338 }, bank), [])
})

test('Berserk damage does not drive the size effect', () => {
  const level = { data: { datac: 0.4 } }
  assert.equal(growthFactor({ code: 'Absk' }, level), 1.3)
  assert.equal(growthFactor({ code: 'Absk' }, { data: { datac: 0.1 } }), 1.3)
  assert.equal(growthFactor({ code: 'Ablo' }, { data: { datac: 0.3 } }), 1.3)
})

const load = (name) => JSON.parse(fs.readFileSync(path.join(out, name + '.json')))
const available = fs.existsSync(path.join(out, 'mechanics.json')) && load('mechanics').previewVersion === 6
test(
  'instant hits and tank upgrade rockets retain distinct weapons and impact times',
  { skip: !available },
  () => {
    const { db } = catalog()
    for (const u of db.unit.values())
      for (const slot of u.attacks.filter((w) => w.kind === 'instant')) {
        const attack = attackDemo(db, u, slot)
        assert.equal(attack.flight, 0, u.id)
        assert.equal(attack.art[0].role, '命中')
        assert.equal(attack.reaction.hit, attack.release)
        assert.equal(attack.path, null)
      }
    const tank = db.unit.get('hmtt')
    const air = attackDemo(db, tank, tank.weaponSlots[1])
    assert.equal(air.weapon.type, 'air')
    assert.equal(air.weapon.slot.enabled, false)
    assert.match(air.art[0].file, /rocketmissile\.mdx$/)
    assert.ok(air.path.to[2] >= air.targetUnit.stats.moveheight && air.flight > 0)
    assert.match(tank.weaponSlots[1].model, /steamtankimpact\.mdx$/)
    const dragon = db.unit.get('nbwm')
    for (const slot of dragon.attacks) {
      const attack = attackDemo(db, dragon, slot)
      assert.equal(attack.flight.toFixed(3), (attack.path.distance / 900).toFixed(3))
    }
  }
)
test(
  'moon well art has one caster water surface, with healing left on the recipient',
  { skip: !available },
  () => {
    const { db, get } = catalog()
    const spell = get('Ambt')
    assert.equal(spell.art.filter((a) => a.well).length, 1)
    for (const id of ['emow', 'ncmw']) {
      const art = wellArt(db.unit.get(id), spell.level)
      const water = art.filter((a) => /moonwelltarget/i.test(a.file))
      assert.equal(water.length, 1)
      assert.equal(water[0].role, '施法者')
      assert.equal(water[0].file.includes('corrupted'), id === 'ncmw')
      assert.ok(art.some((a) => a.role !== '施法者' && a.file.endsWith('/healtarget.mdx')))
    }
    assert.ok(wellHeight(spell.level, 0) < wellHeight(spell.level, 1))
  }
)
test(
  'optional blood uses the victim model, damage ticks, and per-target impact times only',
  { skip: !available },
  () => {
    const { db, get } = catalog()
    const footman = db.unit.get('hfoo')
    const hit = attackDemo(db, footman, footman.attacks[0])
    assert.deepEqual(damageTimes(hit), [hit.release])
    assert.match(bloodFile(damageTarget(hit, db)), /humanbloodfootman\.mdx$/)
    assert.match(bloodFile(db.unit.get('Hblm')), /herobloodelfblood\.mdx$/)
    assert.equal(bloodFile(db.unit.get('hmtt')), undefined)
    assert.equal(damageTarget(attackDemo(db, footman, footman.attacks[0], 'structure'), db), undefined)
    for (const id of [
      'AHdr',
      'AOhw',
      'Aens',
      'Aweb',
      'Acyc',
      'AUsl',
      'AOhx',
      'AHhb',
      'ANhs',
      'Ambt',
      'Ablo',
      'Aivs',
    ]) {
      assert.equal(damageTarget(get(id), db), undefined, id)
    }
    for (const id of ['Aspo', 'Aven', 'Apoi', 'AEsh', 'ANab', 'ANdr']) {
      const ticks = damageTimes(get(id))
      assert.ok(ticks.length > 1, id)
      assert.ok(Math.abs(ticks[1] - ticks[0] - (id === 'AEsh' ? 3 : 1)) < 1e-6, id)
    }
    const chain = get('AOcl')
    for (const [i, t] of chain.reaction.hits.entries()) assert.deepEqual(damageTimes(chain, i), [t])
    const rockets = get('ANcs')
    assert.deepEqual(damageTimes(rockets), rockets.barrage.hits)
    assert.deepEqual(damageTimes(get('ANvc'), 1), get('ANvc').reaction.waves[1])
    assert.deepEqual(damageTimes(get('AUls'), 2), get('AUls').swarm.victims[2].hits)
  }
)
test('switching units keeps the attack preference without selecting inactive slots', () => {
  const first = { index: 1, enabled: true }
  const second = { index: 2, enabled: true }
  const both = { weaponSlots: [first, second] }
  assert.equal(preferredWeapon(both, 0), null)
  assert.equal(preferredWeapon(both, 2), second)
  assert.equal(preferredWeapon({ weaponSlots: [first] }, 2), first)
  assert.equal(preferredWeapon({ weaponSlots: [second] }, 1), second)
  assert.equal(preferredWeapon({ weaponSlots: [first, { ...second, enabled: false }] }, 2), first)
  assert.equal(preferredWeapon({ weaponSlots: [] }, 2), null)
  assert.equal(preferredWeapon(both, 2), second)
})
function catalog() {
  const db = {
    unit: new Map(load('units').map((u) => [u.id, u])),
    skill: new Map(load('skills').map((s) => [s.id, s])),
    modelIndex: indexFiles(load('models')),
    mechanics: load('mechanics'),
  }
  const get = (id, n = 0) => demoFor(db, db.skill.get(id), db.skill.get(id).levels[n])
  return { db, get }
}

test(
  'every configured attack slot previews its allowed targets and active weapon art resolves',
  { skip: !available },
  () => {
    const { db, get } = catalog()
    for (const u of db.unit.values()) {
      assert.deepEqual(
        u.attacks,
        u.weaponSlots.filter((a) => a.enabled)
      )
      for (const slot of u.weaponSlots) {
        const types = weaponTargets(slot)
        assert.ok(types.length, u.id)
        for (const type of types) {
          const demo = attackDemo(db, u, slot, type)
          assert.ok(resolveModel(db.modelIndex, demo.anchor), u.id)
          assert.ok(demo.duration > demo.release && demo.targetUnit.model, u.id)
          assert.equal(demo.weapon.type, type)
          assert.ok(
            demo.reaction.hits.every((t) => Number.isFinite(t) && t >= demo.release && t < demo.duration),
            u.id
          )
          if (slot.enabled) assert.ok(!demo.weapon.missing, u.id)
          if (demo.path) assert.ok(demo.flight > 0 && demo.path.from.every(Number.isFinite), u.id)
          for (const cue of skillSounds(demo)) assert.ok(db.mechanics.sounds.clips[cue.key], u.id)
        }
      }
    }
    const mortar = get('Afsh')
    assert.equal(mortar.path.arc, mortar.path.distance * 0.35)
    assert.match(mortar.art[0].file, /mortarmissile/)
    const flak = get('Aflk')
    assert.equal(flak.weapon.type, 'air')
    assert.equal(flak.weapon.slot.kind, 'instant')
    assert.equal(flak.path, null)
    assert.equal(get('Agyb').weapon.slot.index, 2)
    assert.equal(get('Aroc').weapon.shots.length, 9)
  }
)

test('material effects fade in and restore at the correct actor', { skip: !available }, () => {
  const { get } = catalog()
  const invis = get('Aivs').material
  assert.equal(invis.self, false)
  assert.equal(get('AIv1').material.self, true)
  assert.equal(materialAt(invis, 0), 0)
  assert.equal(materialAt(invis, invis.fade / 2), 0.5)
  assert.equal(materialAt(invis, invis.hold), 1)
  assert.equal(materialAt(invis, invis.hold + 0.5), 0)
  for (const [id, kind] of Object.entries({
    Aivs: 'invisible',
    AHbn: 'ethereal',
    Aven: 'poison',
    AUfn: 'chilled',
    Apsh: 'phase',
    Afrz: 'frozen',
  }))
    assert.equal(get(id).material.kind, kind)
  assert.ok(!get('AUfa').material)
  assert.equal(get('Astn').action.kind, 'morph')
})

test(
  'snare follows the mount, swaps to ground level, then releases even when seeking backward',
  { skip: !available },
  async () => {
    const { db, get } = catalog()
    for (const id of ['Aens', 'ANen', 'ACen', 'Aweb', 'ACwb', 'AIwb']) {
      const spec = get(id),
        items = new Map()
      function model(file) {
        const m = {
          ...load('models/' + file),
          attachments: [],
          eventObjects: [],
          addInstance() {
            const item = {
              setScene() {},
              setTeamColor() {},
              setRotation() {},
              setSequence() {},
              setSequenceLoopMode() {},
              clearEmittedObjects() {},
              setLocation(pos) {
                this.localLocation = pos
              },
              setParent(parent) {
                this.parent = parent
              },
              show() {
                this.visible = true
              },
              hide() {
                this.visible = false
              },
            }
            items.set(file, item)
            return item
          },
        }
        return m
      }
      const demo = await buildDemo(spec, db, {}, model)
      const target = items.get(spec.targetUnit.model)
      const nets = spec.level.effects.filter((e) => e.role === '目标')
      const [air, ground] = nets.map((e) => items.get(e.file))
      const { hit, land, end } = spec.reaction
      for (const time of [land + 1, end + 1.3, (hit + land) / 2, land, hit - 0.1]) {
        demo.update(time, 0, 0)
        assert.equal(air.visible, time >= hit && time < land, id)
        assert.equal(ground.visible, time >= land && time < end, id)
        if (air.visible) assert.equal(air.parent, target)
        if (ground.visible) {
          assert.equal(ground.localLocation[2], 0)
          assert.equal(ground.localLocation[0], target.localLocation[0])
          assert.ok(target.localLocation[2] < 90)
        }
        if (time < hit || time > end) assert.equal(target.localLocation[2], spec.targetUnit.stats.moveheight)
      }
    }
  }
)

test('swarm release, target cap, return, mixed summons and volcano waves', { skip: !available }, () => {
  const { get } = catalog()
  for (const [id, rank, count] of [
    ['AUls', 0, 20],
    ['AOls', 0, 20],
    ['AOls', 1, 35],
  ]) {
    const { swarm, release } = get(id, rank)
    assert.equal(swarm.insects.length, count)
    for (let i = 0; i < swarm.victims.length; i++)
      assert.ok(swarm.insects.filter((b) => b.victim === i).length <= swarm.limit)
    for (const [i, bug] of swarm.insects.entries()) {
      assert.equal(bug.start, release + 0.2 * i)
      assert.ok(bug.strikes.length > 1)
      assert.deepEqual(swarmPosition(swarm, bug, bug.start), swarm.home)
      assert.ok(swarmPosition(swarm, bug, bug.strikes[0])[0] > 0)
      assert.deepEqual(swarmPosition(swarm, bug, swarm.duration), swarm.home)
    }
  }
  assert.deepEqual(get('Arai', 1).level.summonGroup, ['uske', 'uskm'])
  assert.equal(get('AEfn', 2).level.summonGroup.length, 4)
  assert.equal(get('AIfs').level.summonGroup.length, 6)
  const { barrage, level, reaction } = get('ANvc')
  assert.ok(level.effects.some((e) => e.source === 'Volc' && e.file.endsWith('/volcano.mdx')))
  assert.equal(barrage.shots.length, 24)
  for (const shot of barrage.shots) assert.deepEqual(shot.from, barrage.crater)
  for (const [index, wave] of reaction.waves.entries()) {
    assert.equal(wave.length, 8)
    for (const [i, hit] of wave.entries()) {
      assert.ok(Math.abs(hit - wave[0] - i * 5) < 1e-6)
      assert.equal(reactionAt(reaction, hit + 1, index).frozen, true)
      assert.equal(reactionAt(reaction, hit + 2.1, index).frozen, false)
    }
  }
})
test(
  'catalog actions, voices and all preview sound labels resolve at every skill level',
  { skip: !available },
  () => {
    const { db, get } = catalog()
    const bank = db.mechanics.sounds
    for (let n = 0; n < 3; n++) {
      const mirror = get('AOmi', n)
      assert.equal(mirror.action.copies.length, n + 1)
      assert.equal(mirror.flight, 0)
      assert.equal(get('ANhs', n).barrage.shots.length, (3 + n) * 6)
      for (const id of ['ANcs', 'ANc1', 'ANc2', 'ANc3'])
        assert.equal(get(id, n).barrage.shots.length, 6 * (n + 1))
    }
    assert.equal(get('AOhx').action.forms[0].id, 'npig')
    assert.equal(get('Aply').action.forms[0].id, 'nshe')
    assert.equal(get('ACdv').action.kind, 'devour')
    assert.equal(get('Adev').action.kind, 'devour')
    assert.equal(get('ANef').action.copies.length, 3)
    assert.equal(get('Abrf').action.kind, 'morph')
    assert.equal(get('Aweb').targetUnit.id, 'hgry')
    assert.equal(get('Aens').reaction.kind, 'snare')
    assert.ok(!get('AOhw').reaction)
    assert.ok(!get('ANhs').reaction)
    assert.equal(get('AOcl').reaction.hits.length, 4)
    assert.ok(bank.clips[db.unit.get('Ucrl').voice + 'yes'].files.some((f) => f.includes('zhcn')))
    assert.ok(bank.events.AOMC && bank.events.ADEV && bank.events.AUIT)
    assert.ok(bank.events.SNFL && bank.events.KAOM && bank.events.KANP)
    assert.equal(bank.events.AHTI, bank.events.SHTM)
    for (const s of db.skill.values())
      for (const level of s.levels) {
        const demo = demoFor(db, s, level)
        if (level.sounds?.length) assert.ok(demo, s.id)
        if (!demo) continue
        assert.ok(Number.isFinite(demo.duration) && demo.duration > 0, s.id)
        for (const cue of skillSounds(demo)) {
          assert.ok(bank.clips[cue.key]?.files.length, s.id + ' ' + cue.key)
          assert.ok(cue.start >= 0 && cue.start < demo.duration, s.id)
          if (cue.loop) assert.ok(cue.end > cue.start, s.id)
        }
      }
  }
)
