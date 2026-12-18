import { route } from '../core/path.js'

const lanes = [],
  pads = []
for (const x of [-1, 1]) {
  for (const y of [-1, 1]) {
    lanes.push(
      route(
        [
          [496, 204],
          [383, 213],
          [325, 175],
          [298, 91],
          [247, 59],
          [188, 64],
          [126, 131],
          [62, 113],
          [0, 0],
        ].map(([a, b]) => [x * a, y * b]),
      ),
    )
    pads.push([405 * x, 118 * y], [262 * x, 208 * y], [79 * x, 213 * y])
  }
  pads.push([352 * x, 0], [130 * x, 0])
}

const waves = Array.from({ length: 12 }, (_, i) => {
  const n = i + 1,
    boss = n % 4 === 0
  const count = 4 + n * 2,
    gap = Math.max(5, 19 - n)
  const spawns = []
  for (let j = 0; j < count; j++) {
    for (let lane = 0; lane < 4; lane++) {
      let kind = n >= 2 && (j + n) % 3 === 0 ? 1 : 0
      if (n >= 3 && j % 4 === 1) kind = 2
      if (boss && j === count - 1) kind = 3
      spawns.push({ at: j * gap + lane, lane, kind })
    }
  }
  return {
    name: boss ? '领主来袭' : n === 1 ? '山谷前哨' : n % 2 ? '铁甲先锋' : '疾风突袭',
    hp: Math.round(22 * Math.pow(1.21, i)),
    speed: 1 + i * 0.028,
    bonus: 40 + 4 * n,
    spawns,
  }
})

export const valley = {
  id: 'valley-v1',
  name: '翡翠谷',
  lanes,
  pads,
  waves,
  core: [0, 0],
  hp: 30,
  gold: 240,
  initial: [
    [7, 0],
    [15, 0],
  ],
  result(world) {
    if (world.hp <= 0) return 'lost'
    if (world.wave === waves.length && !world.count && world.spawned === waves.at(-1).spawns.length)
      return 'won'
    return null
  },
}
