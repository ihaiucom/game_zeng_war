import assert from 'node:assert/strict'
import test from 'node:test'
import { batches } from '../src/view/3d/batches.js'
import { BattleEffects } from '../src/elements/effects.js'
import { Motion, animate } from '../src/elements/motion.js'
for (const team of [false, true])
  for (const fps of [30, 60, 120])
    test('monotonic hero and mob travel at ' + fps + ' FPS, team=' + team, () => {
      const motion = new Motion()
      const h = { seat: 1, role: 0, walk: true, hp: 1, angle: 0, swing: 0, x: 0, y: 0 },
        mob = { id: 1, hp: 1, x: 0, y: 20, swing: 0, walk: true, angle: 0 }
      const world = { stage: 0, phase: 'battle', team, clock: 0, heroes: [h], enemies: [mob] }
      const pushes = []
      for (let i = 1; i < 130; i += team ? 2 : 1) {
        const delay = team ? [5, 25, 9, 0, 12, 33, 10, 0][(i >> 1) % 8] : 0
        pushes.push([i * 50 + delay, i])
        if (i % 5 === 1) pushes.push([i * 50 + delay + 14, i])
      }
      motion.sync(world, 0, true)
      let frames = [],
        last = 0
      for (let i = 1; i < fps * 6; i++) {
        const now = (i * 1000) / fps
        while (pushes.length && now >= pushes[0][0]) {
          const [t, clock] = pushes.shift()
          world.clock = clock
          h.x = clock * 8.75
          mob.x = clock * 4.25
          motion.sync(world, t)
        }
        motion.advance(world, now, now - world.clock * 50)
        let x = motion.get(h).x
        assert.ok(Math.abs(motion.get(mob).x - (x * 4.25) / 8.75) < 0.00001)
        assert.ok(Number.isFinite(motion.get(h).angle))
        if (now > 600) frames.push(x - last)
        last = x
      }

      const expected = 175 / fps
      for (const delta of frames) {
        assert.ok(delta > 0, 'no backward step or stall')
        assert.ok(Math.abs(delta - expected) < (team ? expected * 0.36 : 0.00001))
      }
    })
test('walk ignores one-tick auto-attack facing, turns through pi and resets after reconnect', () => {
  const motion = new Motion()
  const h = { seat: 1, role: 3, x: 0, y: 0, hp: 1, angle: Math.PI - 0.01, walk: true, swing: 0 }
  const w = { heroes: [h], enemies: [], stage: 0, phase: 'battle', clock: 0 }
  motion.sync(w, 0, true)
  for (let i = 1; i <= 25; i++) {
    h.x -= 7
    h.y += i % 2 ? 0.2 : -0.2
    h.angle = i % 4 === 0 ? 0 : -Math.PI + 0.01
    h.swing = i % 4 === 0 ? 8 : 0
    w.clock = i
    motion.sync(w, i * 50)
    motion.advance(w, i * 50 + 10, 10)
    const p = motion.get(h)
    assert.equal(p.clip, 'walk')
    assert.ok(Math.cos(p.angle) < -0.98)
  }
  h.x = 320
  h.y = 40
  motion.sync(w, 3000, true)
  assert.equal(motion.get(h).x, 320)
  assert.equal(motion.get(h).frames.length, 1)
})
test('attack continues between ticks, pauses with simulation and blends across two poses', () => {
  const motion = new Motion(),
    model = {
      length: 6,
      index: 0,
      count: 2,
      offset: 0,
      clips: {
        stand: { duration: 800, samples: 4, offset: 0 },
        attack: { duration: 1100, samples: 8, offset: 8 },
      },
    }
  const h = { id: 1, x: 0, y: 0, hp: 200, angle: 0, walk: false, swing: 8 }
  const w = { heroes: [], enemies: [h], stage: 0, phase: 'battle', clock: 0 }
  motion.sync(w, 0, true)
  motion.advance(w, 0)
  const p = motion.get(h)
  animate(p, model, 60, 1, 0)
  w.clock++
  h.swing--
  motion.sync(w, 50)
  motion.advance(w, 65, 15)
  const a = animate(p, model, 60, 1, 15)
  motion.advance(w, 80, 30)
  const b = animate(p, model, 60, 1, 30)
  assert.ok(a > 0 && b > a)
  motion.advance(w, 5000, 30)
  assert.equal(animate(p, model, 60, 1, 5000), b)
  const { drawMesh, drain, meshList } = batches({ models: { mob: model } })
  drawMesh('mob', p.x, p.y, 0, p.angle, 1, [1, 1, 1], 5, p.clip, b, 0, 1, p.from)
  drain()
  assert.ok(meshList[6] < 8 && meshList[7] >= 8)
  assert.ok(meshList[11] > 0 && meshList[11] < 1)
  w.enemies = []
  motion.sync(w, 5100)
  assert.equal(motion.tracks.size, 0)
})
test('wards orbit an actor in three dimensions and beams respect the portrait projection', () => {
  const calls = []
  const fx = new BattleEffects({
    gpu: { sprite: (...args) => calls.push(args), layers: { ward: 8 } },
    k: 1,
    project: (x, y, z) => ({ x: -y, y: x * 0.75 - z * 0.66 }),
  })
  fx.orbit(10, 0, 90, 0, [1, 1, 1], 1, true)
  const wards = calls.filter((c) => c[0] === 8)
  assert.equal(wards.length, 3)
  assert.ok(wards.some((c) => c[2] > 0) && wards.some((c) => c[2] < 0))
  assert.ok(wards.every((c) => Math.abs(Math.hypot(c[1] - 10, c[2]) - 39.6) < 0.0001))
  calls.length = 0
  fx.orbit(10, 0, 90, 0.4, [1, 1, 1], 1, true)
  assert.notEqual(calls.find((c) => c[0] === 8)[1], wards[0][1])
  fx.beam(0, 0, 0, 100, 0, 0, [1, 1, 1], 1, 5)
  assert.equal(calls.at(-1)[4], 75)
  assert.equal(calls.at(-1)[8], Math.PI / 2)
})
