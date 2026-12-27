import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { out } from '../tools/assets.js'
import { indexFiles, resolveTexture } from '../shared/catalog.js'
import { demoFor } from '../web/demo.js'
import { lightningPlan, boltAlpha, boltStrip } from '../web/lightning.js'

test('chain jumps and simultaneous forks match the 1.27 spell and damage events', () => {
  const level = { dur: 0, data: { datab: 8 }, effects: [{ role: '投射物' }, { role: '目标' }] }
  const chain = { code: 'AOcl', lightning: 'CLPB,CLSB' }
  const { bolts, effects } = lightningPlan(chain, level, 0.3)
  assert.equal(bolts.length, 8)
  for (const [i, b] of bolts.entries()) {
    assert.equal(b.id, i ? 'CLSB' : 'CLPB')
    assert.deepEqual([b.from, b.to], [i, i + 1])
    assert.equal(b.start, 0.3 + i * 0.25)
    assert.equal(b.impact, 0.3 + (i + 1) * 0.25)
  }
  assert.deepEqual(
    effects.map((e) => e.role),
    ['目标']
  )
  assert.equal(lightningPlan(chain, level, 0.3, 1).bolts.length, 1)
  const fork = lightningPlan(
    { code: 'ANfl', lightning: 'FORK' },
    { ...level, dur: 0.7, data: { datab: 3 } },
    0.67
  )
  assert.deepEqual(
    fork.bolts.map((b) => b.from),
    [0, 0, 0]
  )
  assert.deepEqual(
    fork.bolts.map((b) => b.to),
    [1, 2, 3]
  )
  for (const b of fork.bolts) {
    assert.equal(b.impact, 0.67)
    assert.equal(boltAlpha(b, 0.6), 0)
    assert.equal(boltAlpha(b, 0.67), 1)
    assert.ok(boltAlpha(b, 1.3) < 0.2)
    assert.equal(boltAlpha(b, 1.4), 0)
  }
})

test('drain selects just one caster and one target effect and respects the channel duration', () => {
  const skill = { code: 'AHdr', lightning: 'DRAB,DRAL,DRAM' }
  const status = ['Bdcb', 'Bdcl', 'Bdcm', 'Bdtb', 'Bdtl', 'Bdtm']
  for (const [dataa, datab, id, variant] of [
    [0, 15, 'DRAM', 2],
    [30, 0, 'DRAL', 1],
    [30, 15, 'DRAB', 0],
  ]) {
    const level = { data: { dataa, datab }, dur: 6, status, effects: status.map((source) => ({ source })) }
    const plan = lightningPlan(skill, level, 0.3)
    assert.equal(plan.bolts[0].id, id)
    assert.deepEqual(
      plan.effects.map((e) => [e.source, e.caster]),
      [
        [status[variant], true],
        [status[variant + 3], false],
      ]
    )
    assert.equal(boltAlpha(plan.bolts[0], 5.4), 1)
    assert.equal(boltAlpha(plan.bolts[0], 6.31), 0)
    assert.ok(plan.duration >= 7.3)
  }
})

test('bolt geometry stays anchored and deterministic after camera and time changes', () => {
  const style = { width: 50, segment: 100, noise: 0.05, scroll: -0.8 }
  const vertices = new Float32Array(330)
  const a = [0, 0, 100],
    b = [400, 0, 100],
    view = [0, 1, 0]
  const n = boltStrip(vertices, a, b, view, style, 0.5, 2)
  assert.equal(n, 10)
  const center = (i) => [0, 1, 2].map((k) => (vertices[5 * i + k] + vertices[5 * (i + 1) + k]) / 2)
  assert.deepEqual(center(0), a)
  assert.deepEqual(center(n - 2), b)
  const snapshot = vertices.slice()
  boltStrip(vertices, a, b, [0, 0, 1], style, 1, 2)
  assert.notDeepEqual(vertices, snapshot)
  assert.ok(vertices[3] > snapshot[3])
  boltStrip(vertices, a, b, view, style, 0.5, 2)
  assert.deepEqual(vertices, snapshot)
  assert.equal(boltStrip(vertices, a, b, [1, 0, 0], style, 0, 1), 0)
})

const load = (name) => JSON.parse(fs.readFileSync(path.join(out, name + '.json')))
const hasLibrary = fs.existsSync(path.join(out, 'mechanics.json')) && !!load('mechanics').lightning
test(
  'all direct, item and buff lightning variants have a model, texture and playable timeline',
  { skip: !hasLibrary },
  () => {
    const skills = load('skills')
    const db = { unit: new Map(load('units').map((u) => [u.id, u])), modelIndex: indexFiles(load('models')) }
    const textures = indexFiles(load('textures'))
    const styles = load('mechanics').lightning
    assert.equal(styles.CLPB.width, 50)
    assert.equal(styles.CLSB.width, 30)
    assert.equal(skills.find((s) => s.id === 'Amfl').levels[0].lightning, 'MFPB')
    for (const skill of skills) {
      for (const level of skill.levels) {
        if (!(skill.lightning || level.lightning)) continue
        const demo = demoFor(db, skill, level)
        const plan = demo.lightning
        assert.ok(plan, skill.id)
        assert.ok(db.unit.get(plan.target)?.model, skill.id)
        for (const bolt of plan.bolts) {
          const style = styles[bolt.id]
          assert.ok(style.width > 0 && style.segment > 0)
          assert.ok(resolveTexture(textures, style.texture), bolt.id)
          assert.ok(bolt.lifetime > 0 && bolt.start + bolt.lifetime <= demo.duration)
        }
        if (skill.id === 'AOcl') assert.equal(plan.bolts.length, level.data.datab)
        if (skill.id === 'AHdr')
          assert.deepEqual(
            plan.effects.map((e) => e.source),
            ['Bdcm', 'Bdtm']
          )
        if (skill.id === 'Alit') assert.ok(plan.flight > 0 && plan.effects.some((e) => e.role === '投射物'))
      }
    }
  }
)
