import test from 'node:test'
import assert from 'node:assert/strict'
import { missions } from '../src/maps/valley.js'
import { World3D } from '../src/view/3d/world.js'
import { boardGestures, watchBoard } from '../src/view/battlefield.js'

function fixture() {
  const page = new EventTarget()
  const field = new EventTarget()
  let layout, resizeObserved
  const frames = [],
    buffers = [],
    selections = []
  page.screen = { orientation: new EventTarget() }
  page.visualViewport = new EventTarget()
  page.devicePixelRatio = 2
  page.requestAnimationFrame = (fn) => frames.push(fn)
  page.ResizeObserver = class {
    constructor(notify) {
      resizeObserved = notify
    }
    observe() {}
    disconnect() {}
  }
  const scene = new World3D(missions[0], { resize: (w, h) => buffers.push([w, h]) })
  const size = (width, height, above, below) => {
    layout = { width, height, above, below }
  }
  size(390, 844, 48, 156)
  field.getBoundingClientRect = () => ({ ...layout, left: 0, top: 0 })
  const header = { getBoundingClientRect: () => ({ bottom: layout.above }) }
  const footer = { getBoundingClientRect: () => ({ top: layout.height - layout.below }) }
  const refresh = watchBoard(
    field,
    header,
    footer,
    (layout) => scene.resize(null, layout, 1.35),
    () => cancel(),
    page,
  )
  const cancel = boardGestures(
    field,
    scene,
    (e) => selections.push(scene.hit(e.clientX, e.clientY)),
    page,
  )
  const fire = (target, type, props = {}) => target.dispatchEvent(Object.assign(new Event(type), props))
  const finger = (type, id, x, y, isPrimary = true, pointerType = 'touch') =>
    fire(type === 'pointerdown' || type === 'lostpointercapture' ? field : page, type, {
      clientX: x,
      clientY: y,
      pointerId: id,
      pointerType,
      isPrimary,
    })
  field.addEventListener('click', () => selections.push('native'))
  const click = (detail = 1) => fire(field, 'click', { detail })
  const tap = (id, slot, compat = true) => {
    const [x, y] = scene.pads[slot]
    finger('pointerdown', id, x, y)
    finger('pointermove', id, x + 2, y)
    finger('pointerup', id, x + 2, y)
    if (compat) click()
  }
  refresh()
  return {
    field,
    page,
    scene,
    size,
    fire,
    finger,
    click,
    tap,
    selections,
    buffers,
    tick: () => frames.splice(0).forEach((fn) => fn()),
    observed: resizeObserved,
  }
}

test('rotating mid-drag without a release does not steal the next five build taps', () => {
  const { page, scene, size, fire, finger, tick, tap, selections } = fixture()
  finger('pointerdown', 1, 100, 240)
  finger('pointermove', 1, 125, 260)
  fire(page.screen.orientation, 'change')
  size(844, 390, 42, 73)
  fire(page, 'resize')
  tick()
  assert.equal(scene.vertical, false)
  for (let i = 0; i < 5; i++) tap(i + 2, i, i % 2 === 0)
  assert.deepEqual(selections, [0, 1, 2, 3, 4])
  assert.equal(scene.zoom, 1)
  size(390, 844, 48, 156)
  fire(page, 'orientationchange')
  tick()
  assert.equal(scene.vertical, true)
  tap(8, 6)
  assert.equal(selections.at(-1), 6)
})

test('pinch, rotation, delayed releases and cancellation never build or cast', () => {
  const { page, scene, fire, finger, click, tap, selections } = fixture()
  finger('pointerdown', 1, 120, 310)
  finger('pointerdown', 2, 200, 310, false)
  finger('pointermove', 2, 220, 310, false)
  assert.equal(scene.zoom, 1.25)
  fire(page, 'orientationchange')
  finger('pointerup', 2, 220, 310, false)
  finger('pointerup', 1, 120, 310)
  click()
  for (const event of ['pointercancel', 'lostpointercapture', 'blur']) {
    finger('pointerdown', 3, 100, 310)
    if (event === 'blur') fire(page, event)
    else finger(event, 3, 100, 310)
    finger('pointerup', 3, 100, 310)
    click()
  }
  assert.deepEqual(selections, [])
  tap(4, 3, false)
  assert.deepEqual(selections, [3])
})

test('a resize burst, collapsed viewport and late HUD reflow keep the camera and all hit areas aligned', () => {
  const { scene, field, page, buffers, size, tick, fire, observed } = fixture()
  size(0, 0, 0, 0)
  fire(page, 'resize')
  tick()
  assert.deepEqual(buffers, [[390, 844]])
  for (const [width, height, above, below] of [
    [844, 390, 42, 73],
    [667, 285, 42, 73],
    [375, 667, 48, 150],
    [932, 430, 50, 85],
  ]) {
    size(width, height, above, below)
    fire(page.visualViewport, 'resize')
    fire(page, 'resize')
    observed()
    tick()
    assert.deepEqual(buffers.at(-1), [width, height])
    const y = scene.cam.cy
    size(width, height, above, below + 8)
    observed()
    tick()
    assert.ok(scene.cam.cy < y)
    for (const [i, pad] of scene.map.pads.entries()) {
      const [x, y] = scene.xy(...pad)
      assert.equal(scene.hit(x, y), i)
    }
  }
  assert.equal(buffers.length, 9)
  size(390, 844, 48, 156)
  // No resize event yet. The first pointer must see the current viewport.
  fire(field, 'pointerdown', {
    pointerType: 'touch',
    isPrimary: true,
    pointerId: 55,
    clientX: 100,
    clientY: 150,
  })
  assert.equal(scene.cam.width, 390)
  assert.equal(scene.vertical, true)
})

test('all nine maps keep default build targets clear of the hand and order bar in either orientation', () => {
  const layouts = [
    [390, 844, 48, 155, 87],
    [844, 390, 42, 86, 76],
    [375, 667, 48, 146, 87],
    [667, 285, 42, 73, 42],
    [430, 932, 78, 194, 117],
    [932, 430, 42, 86, 76],
  ]
  for (const map of missions) {
    const scene = new World3D(map, { resize() {} })
    for (const [width, height, above, below, rowBottom] of layouts) {
      scene.resize(null, { width, height, above, below, rowBottom }, 1.35)
      for (const [slot, [x, y]] of scene.pads.entries()) {
        const id = map.id + ' at ' + width + 'x' + height + ' slot ' + slot
        assert.ok(x >= 19 && x <= width - 19, id)
        assert.ok(y >= rowBottom + 19 && y <= height - below - 19, id)
        assert.equal(scene.hit(x, y), slot, id)
      }
    }
  }
})

test('mouse drag clicks are filtered, keyboard and ordinary mouse selection still work', () => {
  const { finger, click, selections } = fixture()
  const mouse = (type, x) => finger(type, 1, x, 200, true, 'mouse')
  mouse('pointerdown', 42)
  mouse('pointermove', 60)
  mouse('pointerup', 60)
  click()
  assert.deepEqual(selections, [])
  click(0)
  mouse('pointerdown', 74)
  mouse('pointerup', 74)
  click()
  assert.deepEqual(selections, ['native', 'native'])
})
