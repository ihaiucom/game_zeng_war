import { performance } from 'node:perf_hooks'
import { solo, create, roster, command, step, snapshot } from '../src/chess/engine.js'
import { plan } from '../src/chess/market.js'
import { duel } from '../src/chess/battle.js'

for (const hard of [false, true]) {
  const rounds = [],
    ranks = [0, 0, 0, 0]
  for (let seed = 0; seed < 80; seed++) {
    const w = solo(hard, seed)
    while (w.phase === 'battle') {
      if (w.stage === 'fight') {
        step(w)
        continue
      }
      if (w.stage === 'prep') plan(w, w.players[0])
      const err = command(
        w,
        { action: w.stage === 'prep' ? 'ready' : 'next', round: w.round, epoch: w.epoch },
        1
      )
      if (err) throw Error(err)
    }
    rounds.push(w.round)
    ranks[w.players[0].rank - 1]++
  }
  console.log({ hard, meanRounds: rounds.reduce((a, b) => a + b) / rounds.length, ranks })
}

// A loaded four-seat room, two simultaneous 8v8 boards. Include per-seat
// projection and JSON encoding on alternating ticks. Excludes network and GPU.
const w = create()
roster(
  w,
  w.players.map((p) => ({ seat: p.seat, online: true }))
)
command(w, { action: 'start' }, 1)
for (const p of w.players) {
  p.level = 8
  p.units = Array.from({ length: 8 }, (_, i) => ({
    k: (p.seat * 5 + i) % 20,
    star: 2,
    id: ++w.uid,
    pos: i * 4,
  }))
}
const costs = []
let packets = 0,
  bytes = 0
for (let i = -400; i < 4000; i++) {
  if (i % 80 === 0) {
    w.stage = 'fight'
    w.fights = [duel(w.players[0], w.players[1]), duel(w.players[2], w.players[3])]
    w.time = 0
  }
  const start = performance.now()
  step(w)
  if (i % 2 === 0)
    for (const p of w.players) {
      const s = JSON.stringify(snapshot(w, p.seat))
      bytes += Buffer.byteLength(s)
      packets++
    }
  if (i >= 0) costs.push(performance.now() - start)
}
costs.sort((a, b) => a - b)
console.log('20 Hz simulation incl. 10 Hz snapshots', {
  steps: costs.length,
  medianMs: costs[2000],
  p95Ms: costs[3800],
  p99Ms: costs[3960],
  meanBytesPerSeat: Math.round(bytes / packets),
})
