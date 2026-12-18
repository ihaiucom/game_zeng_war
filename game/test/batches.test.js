import { test } from 'node:test'
import assert from 'node:assert/strict'
import { batches } from '../src/view/3d/batches.js'

test('3D instances group by model, wrap animation frames and clear between draws', () => {
  const clips = { stand: { offset: 4, samples: 2, duration: 1 } }
  const { drawMesh, sprite, drain, meshList, fxList } = batches({
    models: {
      first: { length: 6, index: 0, count: 2, offset: 8, clips },
      second: { length: 9, index: 6, count: 3, offset: 32, clips },
    },
  })
  const tint = [1, 0.5, 0]
  drawMesh('second', 40, 0, 0, 0, 1, tint)
  drawMesh('first', 10, 0, 0, 0, 1, tint, 0, 'stand', 1.75)
  drawMesh('first', 20, 0, 0, 0, 1, tint)
  sprite(2, 1, 2, 3, 4, 5, tint, 0)
  sprite(3, 1, 2, 3, 4, 5, tint, 0.75)
  assert.deepEqual(drain(), {
    draws: [
      [6, 2, 0, 0, 0],
      [9, 1, 6, 0, 2],
    ],
    count: 3,
    particles: 1,
  })
  assert.deepEqual([meshList[0], meshList[16], meshList[32]], [10, 20, 40])
  assert.deepEqual([meshList[6], meshList[7], meshList[11]], [14, 12, 0.5])
  assert.deepEqual([meshList[38], meshList[39]], [36, 39])
  assert.deepEqual([...fxList.slice(0, 12)], [1, 2, 3, 4, 1, 0.5, 0, 0.75, 5, 0, 3, 0])
  assert.deepEqual(drain(), { draws: [], count: 0, particles: 0 })
})
