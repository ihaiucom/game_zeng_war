import { randomInt } from 'node:crypto'
import { missions } from '../src/maps/valley.js'
import { createWorld, step, command, snapshot } from '../src/core/world.js'

export { step, command, snapshot }
export function create(options, previous) {
  const map = missions.find((m) => m.id === options.map) || previous?.map || missions[0]
  return createWorld(map, {
    heroic: options.heroic ?? previous?.heroic,
    seed: randomInt(2 ** 32),
    loot: previous?.loot ?? options.loot,
  })
}
