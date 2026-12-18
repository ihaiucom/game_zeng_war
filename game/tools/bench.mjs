import { performance } from 'node:perf_hooks'
import { stressWorld, step, snapshot } from '../src/core/world.js'
import { valley } from '../src/maps/valley.js'
for (const n of [180, 320, 512]) {
  const w = stressWorld(valley, n),
    samples = []
  for (let i = 0; i < 2200; i++) {
    const start = performance.now()
    step(w)
    snapshot(w)
    if (i >= 200) samples.push(performance.now() - start)
  }
  samples.sort((a, b) => a - b)
  console.log(
    n + ' mobs / 16 towers / step + snapshot / 2000 ticks',
    'median',
    samples[1000].toFixed(3),
    'p95',
    samples[1900].toFixed(3),
    'ms',
    w.kills + ' kills',
  )
}
