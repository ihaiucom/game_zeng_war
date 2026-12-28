import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { roster as pieces, bonds, field, copies, stock, wild, limit } from '../src/chess/data.js'
import { duel, advance, duration, monsters, distance } from '../src/chess/battle.js'
import { solo, create, command, step, roster, snapshot, getFight } from '../src/chess/engine.js'
import { purchase, trade, plan, refresh, placementRange } from '../src/chess/market.js'
import { camera } from '../src/chess/camera.js'

test('oblique camera, touch hit test and projected grid match at all elevations', () => {
  for (const [width, height] of [
    [380, 410],
    [490, 278],
    [1024, 560],
  ]) {
    for (const pitch of [29, 36, 48]) {
      const cam = camera({ width, height, left: 25, top: 56 }, pitch)
      assert.ok(cam.project(320, 320).x > cam.project(320, -320).x)
      for (let index = 0; index < 64; index++) {
        for (const dx of [1, 40, 79])
          for (const dy of [1, 40, 79]) {
            const x = ((index % 8) - 4) * 80 + dx,
              y = ((index >> 3) - 4) * 80 + dy
            const pt = cam.project(x, y)
            assert.equal(cam.cell(pt.x, pt.y), index)
            assert.ok(pt.x >= 25 && pt.x <= 25 + width && pt.y >= 56 && pt.y <= 56 + height)
          }
      }
    }
  }
})

const send = (w, seat, action, c = {}) => command(w, { epoch: w.epoch, round: w.round, action, ...c }, seat)
const unit = (k, pos, id = pos + 1, star = 1) => ({ k, pos, id, star })

test('drag preview uses the moving piece’s range and respects legal placements', () => {
  const guard = unit(0, 3), rifle = unit(1, 32)
  const p = { level: 1, units: [guard, rifle] }
  assert.equal(placementRange(p, guard, 0), 1)
  assert.equal(placementRange(p, rifle, 0), 0) // full field
  assert.equal(placementRange(p, rifle, guard.pos), 5) // swap
  assert.equal(placementRange(p, guard, -1), 0) // opponent's half
  assert.equal(placementRange(p, guard, 32), 0) // reserve
  p.level = 2
  assert.equal(placementRange(p, rifle, 0), 5)
  assert.deepEqual(p.units.map((u) => u.pos), [3, 32])
  const cells = Array.from({ length: 64 }, (_, i) => i)
  const reach = (u, cell) => {
    const range = placementRange(p, u, cell - 32)
    return cells.filter((i) => i !== cell && distance(i, cell) <= range)
  }
  assert.deepEqual(reach(guard, 35), [26, 27, 28, 34, 36, 42, 43, 44])
  assert.deepEqual(reach(guard, 63), [54, 55, 62])
  assert.ok(reach(rifle, 63).includes(18))
  assert.ok(!reach(rifle, 63).includes(17))
})

function checkPool(w) {
  const total = w.pool.slice()
  for (const p of w.players) {
    for (const k of p.shop) if (k != null) total[k]++
    for (const u of p.units) total[u.k] += copies(u)
    assert.ok(field(p).length <= p.level)
    assert.equal(new Set(p.units.map((u) => u.pos)).size, p.units.length)
    assert.ok(p.units.every((u) => u.pos >= 0 && u.pos < 40))
    assert.ok(p.gold >= 0)
  }
  assert.deepEqual(
    total,
    pieces.map((r) => stock[r.cost])
  )
  assert.ok(w.pool.every((n) => n >= 0))
}
test('chess asset variants contain all 23 animated models and spell art links', () => {
  for (const mode of ['sd', 'hd']) {
    const bundle = unzipSync(readFileSync(new URL('../assets/chess' + mode + '.bin', import.meta.url)))
    const pack = JSON.parse(new TextDecoder().decode(bundle['pack.json']))
    assert.equal(pack.game, 'chess')
    assert.equal(pack.icons.length, 46)
    for (const r of pieces) {
      const m = pack.models[r.id]
      assert.ok(m.length > 0 && m.size.every((n) => n > 0))
      for (const clip of ['stand', 'walk', 'attack', 'death']) assert.ok(m.clips[clip].samples >= 2)
    }
    for (const key of Object.values(pack.overlays)) assert.ok(bundle[key])
  }
})
test('chain upgrade keeps a field slot even with full reserves, no loss of copies', () => {
  const w = create(),
    p = w.players[0]
  p.level = 2
  p.gold = 5
  p.units = [
    unit(0, 7),
    unit(0, 1, 2, 2),
    unit(0, 32, 3, 2),
    unit(0, 33, 4),
    ...Array.from({ length: 6 }, (_, i) => unit(i + 1, 34 + i, 30 + i)),
  ]
  w.uid = 60
  p.shop = [0, 3]
  for (const u of p.units) w.pool[u.k] -= copies(u)
  w.pool[0]--
  w.pool[3]--
  checkPool(w)
  assert.match(purchase(w, p, 1), /候补/)
  assert.equal(p.gold, 5)
  assert.equal(purchase(w, p, 0), undefined)
  assert.equal(p.units.filter((u) => u.k === 0).length, 1)
  const promoted = p.units.find((u) => u.k === 0)
  assert.equal(promoted.star, 3)
  assert.ok(promoted.pos < 32)
  checkPool(w)
  trade(w, p, { action: 'sell', id: promoted.id })
  assert.equal(p.gold, 13)
  checkPool(w)
})
test('distinct kinds count toward bonds and same-tier offers share stock', () => {
  assert.deepEqual(bonds([unit(0, 1), unit(0, 2), unit(1, 3), unit(5, 5)]), [2, 1, 0, 0, 2, 1, 0, 0, 0])
  const w = solo(true, 23),
    p = w.players[0]
  for (let i = 0; i < 80; i++) {
    refresh(w, p)
    checkPool(w)
  }
  assert.ok(p.shop.every((k) => pieces[k].cost === 1))
  assert.match(send(w, 1, 'buy', { index: 0, k: 22 }), /变化/)
  assert.match(send(w, 1, 'move', { id: 123, pos: 8 }), /棋子/)
  assert.match(send(w, 1, 'ready'), /上场/)
  assert.match(send(w, 1, 'lock', { round: 3 }), /回合/)
  assert.match(send(w, 1, 'seal', { index: 1 }), /选择/)
  assert.match(send(w, 2, 'ready'), /离线/)
})
test('swaps respect slots and level cap, locked shop survives a round, income balances', () => {
  const w = solo(false, 84),
    p = w.players[0]
  for (let i = 0; i < 3; i++) purchase(w, p, i)
  if (p.units.length < 3) purchase(w, p, 3)
  const u = p.units.find((u) => u.pos >= 32)
  assert.ok(u)
  assert.match(send(w, 1, 'move', { id: u.id, pos: -1 }), /部署/)
  assert.match(send(w, 1, 'move', { id: u.id, pos: 3.5 }), /部署/)
  assert.match(
    send(w, 1, 'move', {
      id: u.id,
      pos: [...Array(32).keys()].find((i) => !p.units.some((u) => u.pos === i)),
    }),
    /人口/
  )
  const v = field(p)[0]
  assert.equal(send(w, 1, 'move', { id: u.id, pos: v.pos }), undefined)
  assert.equal(v.pos, 32)
  const shop = p.shop.slice()
  p.gold = 30
  send(w, 1, 'lock')
  send(w, 1, 'ready')
  assert.match(send(w, 1, 'sell', { id: u.id }), /备战/)
  for (let i = 0; i < duration + 20 && w.stage === 'fight'; i++) step(w)
  assert.equal(w.stage, 'report')
  assert.equal(p.report.bank, 3)
  assert.equal(p.gold, 38 + p.report.bonus)
  send(w, 1, 'next')
  assert.deepEqual(p.shop, shop)
  assert.equal(p.lock, false)
  if (p.options.length) {
    assert.equal(new Set(p.options).size, 3)
    assert.match(send(w, 1, 'ready'), /星印/)
    send(w, 1, 'seal', { index: p.options[0] })
    assert.equal(p.seals.length, 1)
  }
  checkPool(w)
})
test('every ability fires and all combatants reserve unique positions', () => {
  for (const [k, r] of pieces.entries()) {
    const f = duel(
      { seat: 1, seals: [], units: [unit(k, 3, 1)] },
      { seat: 2, seals: [], units: [unit(22, 4, 2)] }
    )
    f.units[0].mana = 100
    let cast = false
    for (let t = 0; t <= duration && f.winner === null; t++) {
      advance(f, () => 0.8)
      const alive = f.units.filter((u) => u.hp > 0)
      assert.equal(new Set(alive.map((u) => u.pos)).size, alive.length)
      if (f.events.some((e) => e.id === 1 && e.type !== 'hit')) cast = true
    }
    assert.ok(cast, r.id)
    assert.notEqual(f.winner, null)
  }
  for (const n of wild) assert.ok(monsters(n).units.length >= 2)
})
test('solo save round-trips mid-fight, empty board can recover, all matches terminate', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const w = solo(seed % 2 === 1, seed)
    const p = w.players[0]
    while (w.phase === 'battle') {
      if (w.stage === 'prep') {
        if (seed !== 1) plan(w, p)
        assert.equal(send(w, 1, 'ready', { empty: true }), undefined)
        checkPool(w)
      } else if (w.stage === 'fight') {
        for (let i = 0; i < 6; i++) step(w)
        const clone = JSON.parse(JSON.stringify(w))
        for (let t = 0; t < duration + 20 && w.stage === 'fight'; t++) {
          step(w)
          step(clone)
        }
        assert.deepEqual(w, clone)
        assert.notEqual(w.stage, 'fight')
      } else send(w, 1, 'next')
      assert.ok(w.round <= limit)
    }
    checkPool(w)
    assert.deepEqual(w.players.map((p) => p.rank).sort(), [1, 2, 3, 4])
  }
})
test('room phase, privacy, mirror scoring, takeover, restart and expiry checks', () => {
  const w = create()
  roster(
    w,
    [1, 2, 3, 4].map((seat) => ({ seat, online: true }))
  )
  assert.match(send(w, 2, 'start'), /房主/)
  assert.equal(send(w, 1, 'start'), undefined)
  const one = snapshot(w, 1)
  assert.ok(!('seed' in one) && !('pool' in one))
  assert.ok(!('shop' in one.players[1]))
  for (const p of w.players.slice(0, 3)) {
    purchase(w, p, 0)
    send(w, p.seat, 'ready')
    assert.match(send(w, p.seat, 'roll'), /取消/)
  }
  roster(
    w,
    [1, 2, 3].map((seat) => ({ seat, online: true }))
  )
  step(w)
  assert.equal(w.stage, 'fight')
  assert.ok(field(w.players[3]).length > 0)
  w.players[3].hp = 1
  getFight(w, 4).winner = 1
  while (w.stage === 'fight') step(w)
  assert.equal(w.players[3].rank, 4)
  w.time = 1
  step(w)
  assert.equal(w.round, 2)
  w.time = 1
  step(w)
  assert.equal(w.fights.length, 2)
  const mirror = w.fights.find((f) => f.mirror)
  assert.ok(mirror)
  assert.notEqual(getFight(w, mirror.b), mirror)
  for (const f of w.fights) f.winner = 0
  for (let i = 0; i < 18; i++) step(w)
  for (const p of w.players.slice(0, 3)) assert.equal(p.xp, 0)
  assert.equal(snapshot(w, 4).watching, 1)
  checkPool(w)
  const restarted = create({}, w)
  assert.equal(restarted.epoch, 2)
})
