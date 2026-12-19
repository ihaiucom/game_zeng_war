import test from 'node:test'
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { create, command, snapshot, step, save, restore, roster } from '../src/elements/engine.js'
import { hit, hurt } from '../src/elements/magic.js'
import { grant, refund } from '../src/elements/progression.js'
import {
  edge,
  ratio,
  stages,
  encounters,
  rageTime,
  onPad,
  recommended,
  cooldown,
  spellCost,
  attributes,
  ultimateRank,
} from '../src/elements/rules.js'
import { dialog } from '../src/elements/ui.js'
import { controls, thumb, inputMode } from '../src/elements/input.js'

test('only clearing a full stage grants one level and one point, and ranks can only change at camp', () => {
  const w = create(),
    [h, t] = w.heroes
  command(w, { action: 'start' })
  const e = w.enemies[0]
  t.hp = 0
  hit(w, e, 9999, h)
  hit(w, e, 9999, h)
  assert.equal(h.gold, 97)
  assert.equal(t.gold, 97)
  assert.equal(t.hp, 0)
  grant(w, { summon: true })
  assert.equal(h.gold, 97)
  for (let i = 0; i < 40; i++) grant(w, { boss: true })
  assert.equal(h.level, 1)
  assert.equal(h.points, 0)
  w.enemies = []
  w.wave = 3
  step(w)
  assert.equal(h.level, 1)
  w.next = 0
  w.wave = 4
  step(w)
  assert.equal(w.phase, 'ready')
  assert.equal(h.level, 2)
  assert.equal(h.points, 1)
  step(w)
  assert.equal(h.level, 2)
  command(w, { action: 'start' })
  assert.match(command(w, { action: 'rank', slot: 0 }), /营地/)
  assert.equal(h.ranks[0], 1)
  assert.equal(h.points, 1)
  assert.ok(command(w, { action: 'ultimate' }))
  w.enemies = []
  w.wave = 4
  step(w)
  assert.equal(h.level, 3)
  assert.equal(h.points, 2)
  const old = cooldown(h, 0)
  const before = snapshot(w)
  for (let i = 0; i < 2; i++) assert.equal(command(w, { action: 'rank', slot: 0 }), undefined)
  assert.deepEqual(before.heroes[0].ranks, [1, 1, 1])
  assert.ok(cooldown(h, 0) < old)
  assert.ok(command(w, { action: 'rank', slot: 0 }))
  command(w, { action: 'equip', id: '44', slot: 1 })
  command(w, { action: 'role', role: 3 })
  assert.deepEqual(h.ranks, [3, 1, 1])
  assert.equal(restore(save(w)).heroes[0].level, 3)
})
test('hero ultimates unlock and improve at camp milestones, spend an independent cooldown', () => {
  for (let role = 0; role < 4; role++) {
    const w = create(),
      h = w.heroes[0]
    command(w, { action: 'role', role })
    command(w, { action: 'start' })
    assert.ok(command(w, { action: 'ultimate' }))
    h.level = 3
    h.hp = 100
    const e = w.enemies[0]
    Object.assign(e, { x: h.x + 38, y: h.y })
    assert.equal(command(w, { action: 'ultimate' }), undefined)
    assert.ok(e.hp < e.max || h.hp > 100)
    assert.equal(h.ult, 440)
    assert.ok(command(w, { action: 'ultimate' }))
    assert.equal(ultimateRank(h), 1)
    h.level = 5
    h.ult = 0
    command(w, { action: 'ultimate' })
    assert.equal(h.ult, 340)
  }
})
test('skill ranks affect real damage, cooldown, duration and support scaling', () => {
  function attack(rank, id) {
    const w = create(),
      h = w.heroes[0]
    h.deck[0] = id
    h.ranks[0] = rank
    command(w, { action: 'start' })
    const e = w.enemies[0]
    Object.assign(e, { hp: 1000, max: 1000, x: h.x + 40, y: h.y })
    h.hp = 1
    assert.equal(command(w, { action: 'cast', slot: 0 }), undefined)
    return { damage: 1000 - e.hp, cd: h.cd[0], hp: h.hp, haste: h.haste, shield: h.shield }
  }
  for (const [id, key] of [
    ['00', 'damage'],
    ['44', 'hp'],
    ['24', 'haste'],
    ['33', 'shield'],
  ]) {
    const a = attack(1, id),
      b = attack(5, id)
    assert.ok(b[key] > a[key])
    assert.ok(b.cd < a.cd)
  }
})
test('six unique slots, upgrade in place, order, sell, passives, and safe stale commands', () => {
  const w = create(),
    h = w.heroes[0]
  h.gold = 5000
  command(w, { action: 'start' })
  hurt(w, h, 260)
  h.mp = 2
  h.cd[1] = 25
  h.dash = 5
  const buy = (item, tier) => command(w, { action: 'buy', item, tier })
  assert.equal(command(w, { action: 'order', item: 2 }), undefined)
  assert.equal(recommended(h), 2)
  for (let i = 0; i < 6; i++) assert.equal(buy(i, 0), undefined)
  assert.deepEqual(h.slots, [0, 1, 2, 3, 4, 5])
  const g = h.gold
  assert.ok(buy(6, 0))
  assert.ok(buy(2, 0))
  assert.equal(h.gold, g)
  for (let i = 0; i < 6; i++) {
    assert.equal(buy(i, 1), undefined)
    assert.equal(buy(i, 2), undefined)
  }
  assert.equal(h.order, -1)
  assert.equal(spellCost(h, '00'), 16)
  assert.equal(attributes(h).dash, 48)
  assert.ok(attributes(h).basic > attributes(h).power)
  assert.ok(Math.abs(h.hp / h.max - 0.5) < 0.003)
  assert.equal(h.mp, 2)
  assert.equal(h.cd[1], 25)
  assert.equal(h.dash, 5)
  const wallet = h.gold
  assert.ok(command(w, { action: 'sell', item: 1, tier: 2 }))
  assert.equal(command(w, { action: 'sell', item: 1, tier: 3 }), undefined)
  assert.equal(h.gold, wallet + refund(3))
  assert.equal(buy(7, 0), undefined)
  assert.deepEqual(h.slots, [0, 7, 2, 3, 4, 5])
  const before = snapshot(w)
  h.gear[5] = 0
  assert.equal(before.heroes[0].gear[5], 3)
  assert.equal(restore(save(w)), undefined)
})
test('the stage checkpoint survives reload, restores the full camp and prevents farming retries', () => {
  const w = create({ hard: true })
  command(w, { action: 'start' })
  w.wave = 4
  w.enemies = []
  step(w)
  command(w, { action: 'rank', slot: 0 })
  command(w, { action: 'buy', item: 0 })
  command(w, { action: 'order', item: 3 })
  const before = snapshot(w)
  command(w, { action: 'start' })
  assert.ok(command(w, { action: 'retry' }))
  assert.ok(!Object.hasOwn(snapshot(w), 'checkpoint'))
  const h = w.heroes[0]
  hit(w, w.enemies[0], 9000, h)
  assert.equal(command(w, { action: 'buy', item: 3 }), undefined)
  assert.ok(h.gear[3])
  for (const hero of w.heroes) hero.hp = 0
  step(w)
  const lost = restore(save(w))
  assert.equal(snapshot(lost).canRetry, true)
  assert.equal(command(lost, { action: 'retry' }), undefined)
  assert.equal(lost.phase, 'ready')
  assert.equal(lost.stage, 1)
  assert.equal(lost.hard, true)
  assert.equal(lost.kills, before.kills)
  assert.equal(lost.clock, before.clock)
  assert.deepEqual(lost.heroes, before.heroes)
  assert.ok(command(lost, { action: 'retry' }))
  command(lost, { action: 'start' })
  assert.equal(lost.wave, 1)
  assert.equal(lost.enemies.length, 9)
  lost.wave = 4
  lost.enemies = []
  step(lost)
  assert.equal(lost.heroes[0].level, 3)
  assert.equal(lost.heroes[0].points, 1)
  assert.equal(lost.checkpoint, null)
})
test('only the current captain can retry, preserving seats as players reconnect', () => {
  const w = create({ kind: 'create' })
  const pair = [
    { seat: 1, online: true },
    { seat: 2, online: true },
  ]
  roster(w, pair)
  for (const member of pair) command(w, { action: 'start' }, member.seat)
  assert.equal(w.partySize, 2)
  for (const hero of w.heroes) hero.hp = 0
  step(w)
  assert.match(command(w, { action: 'retry' }, 2), /队长/)
  roster(w, [{ seat: 1, online: false }, pair[1], { seat: 3, online: true }])
  assert.equal(command(w, { action: 'retry' }, 2), undefined)
  assert.deepEqual(
    w.heroes.map((h) => h.online),
    [false, true, true, false],
  )
  assert.deepEqual(
    w.heroes.map((h) => h.claimed),
    [true, true, true, false],
  )
  assert.ok(w.heroes.every((h) => !h.ready))
})
test('overlapping furnace casts only damage a hero once per volley', () => {
  const w = create()
  w.stage = 1
  command(w, { action: 'start' })
  w.wave = 3
  w.next = 1
  w.enemies = []
  for (const hero of w.heroes) hero.cd.fill(100)
  step(w)
  w.enemies[0].special = 1
  step(w)
  const h = w.heroes[0]
  assert.equal(w.zones.length, 4)
  w.zones.forEach((z, i) => Object.assign(z, { x: h.x, y: h.y, left: 1 + i }))
  const damage = w.zones[0].damage
  for (let i = 0; i < 4; i++) step(w)
  assert.equal(h.hp, h.max - damage)
})
test('encounters increase health, damage and speed without scaling against player gear', () => {
  assert.equal(encounters.length, stages.length)
  for (let stage = 0; stage < stages.length; stage++) {
    const b = encounters[stage]
    if (stage) {
      const a = encounters[stage - 1]
      for (const stat of ['hp', 'damage', 'bossHP', 'bossHit']) assert.ok(b[stat] > a[stat])
      assert.ok(b.period < a.period && b.warning < a.warning)
    }
    assert.ok(b.warning >= 26)
    assert.ok(rageTime({ stage, hard: true }) < rageTime({ stage, hard: false }))
    const boss = (hard, upgraded, players) => {
      const w = create({ kind: 'create', hard })
      w.stage = stage
      roster(
        w,
        Array.from({ length: players }, (_, i) => ({ seat: i + 1, online: true })),
      )
      if (upgraded) command(w, { action: 'buy', item: 0 })
      for (let i = 1; i <= players; i++) command(w, { action: 'start' }, i)
      roster(w, [{ seat: 1, online: true }])
      w.enemies = []
      w.wave = 3
      w.next = 1
      step(w)
      return w.enemies[0]
    }
    const base = boss(false, false, 1)
    assert.equal(base.max, b.bossHP)
    assert.equal(base.damage, b.bossHit)
    assert.equal(boss(false, true, 1).max, base.max)
    const hard = boss(true, true, 1)
    assert.ok(hard.max > base.max && hard.damage > base.damage)
    assert.equal(boss(false, false, 4).max, Math.round(base.max * (1 + 3 * b.coop)))
  }
})
test('old campaigns migrate gear and receive unspent points without changing a live snapshot', () => {
  const w = create()
  w.map.id = 'elements-v1'
  w.stage = 3
  for (const h of w.heroes) {
    h.level = 4
    h.gear = [2, 0, 1, 0]
    h.hp = 0
    for (const key of ['ranks', 'slots', 'points', 'xp', 'order']) delete h[key]
  }
  const old = restore(save(w))
  assert.deepEqual(old.heroes[0].slots, [0, 2, -1, -1, -1, -1])
  assert.equal(old.heroes[0].points, 3)
  assert.equal(old.heroes[0].hp, 0)
  assert.deepEqual(restore(save(old)), old)
})
test('offline seats keep points and gear while companions invest in their builds', () => {
  const w = create({ kind: 'create' })
  roster(w, [
    { seat: 1, online: true },
    { seat: 2, online: false },
  ])
  command(w, { action: 'start' })
  for (let i = 0; i < 20; i++) grant(w, {})
  w.enemies = []
  w.wave = 4
  step(w)
  const [a, b, c] = w.heroes
  assert.deepEqual(a.slots, b.slots)
  assert.deepEqual(a.ranks, b.ranks)
  assert.ok(b.points > c.points)
  assert.equal(c.slots[0], 2)
  assert.ok(c.gear.some(Boolean))
})
test('all stages have different navigable boundaries, elite formations and pad effects', () => {
  const paths = new Set()
  for (const [s, stage] of stages.entries()) {
    const w = create(),
      h = w.heroes[0]
    w.stage = s
    command(w, { action: 'start' })
    const rim = Array.from({ length: 32 }, (_, i) => edge(s, (i * Math.PI) / 16))
    paths.add(JSON.stringify(rim))
    for (const { x, y } of rim) {
      command(w, { action: 'move', x: x * 2, y: y * 2 })
      assert.ok(Math.abs(ratio(s, h.to.x, h.to.y) - 1) < 1e-5)
    }
    for (const e of w.enemies) assert.ok(ratio(s, e.x, e.y) <= 1)
    h.to = null
    w.enemies = []
    w.next = 1
    step(w)
    assert.equal(w.enemies.find((e) => e.elite).kind, stage.champion)
    const [x, y] = stage.pads[0]
    Object.assign(h, { x, y, hp: 300 })
    assert.ok(onPad(s, h))
    w.clock = 19
    const e = w.enemies[1]
    Object.assign(e, { x: x + 40, y, attack: 50 })
    step(w)
    if (s === 0) assert.ok(h.hp > 300)
    if (s === 1) assert.ok(h.hp < 300 && e.hp < e.max)
    if (s === 3) assert.ok(h.haste > 0)
    if (s === 4) assert.ok(e.exposed > 0)
    for (let i = 0; i < 100; i++) {
      command(w, { action: 'dir', x: 1, y: 0.53 })
      step(w)
      for (const u of [...w.heroes, ...w.enemies]) assert.ok(ratio(s, u.x, u.y) < 1.00001)
    }
  }
  assert.equal(paths.size, 5)
})
test('ground and directional casts validate coordinates, ignore remote targets, and respect attack cooldown', () => {
  const w = create(),
    h = w.heroes[0]
  command(w, { action: 'start' })
  const [a, b] = w.enemies
  Object.assign(a, { x: h.x + 12, y: h.y })
  Object.assign(b, { x: h.x + 260, y: h.y })
  const cast = (offset) => command(w, { action: 'cast', slot: 0, offset })
  assert.ok(cast({ x: NaN, y: 0 }))
  assert.ok(cast({ x: 600, y: 0 }))
  assert.equal(h.mp, 110)
  assert.equal(cast({ x: 260, y: 0 }), undefined)
  assert.equal(a.hp, a.max)
  assert.ok(b.hp < b.max)
  command(w, { action: 'attack' })
  const hp = a.hp
  assert.ok(hp < a.max)
  command(w, { action: 'attack' })
  assert.equal(a.hp, hp)
  const x = h.x
  command(w, { action: 'dash', aim: { x: -1, y: 0 } })
  assert.equal(h.x, x - 106)
})
test('independent fingers can drag, cast, cancel and release movement without cross-cancellation', (t) => {
  const events = {}
  const on = (type, fn) => (events[type] ??= []).push(fn)
  const emit = (type, id, x = 0, y = 0) =>
    events[type].forEach((fn) =>
      fn({ type, pointerId: id, target: button, clientX: x, clientY: y, button: 0 }),
    )
  const button = {
    closest: () => button,
    hasAttribute: () => false,
    setPointerCapture() {},
    dataset: { cast: 0 },
    offsetWidth: 60,
    classList: { add() {}, remove() {}, toggle() {} },
    style: { setProperty() {} },
    firstElementChild: { style: {} },
    getBoundingClientRect: () => ({ left: 720, top: 70, width: 45, height: 45 }),
    removeAttribute() {},
    addEventListener: on,
  }
  globalThis.window = { addEventListener: on }
  globalThis.innerWidth = 840
  globalThis.innerHeight = 390
  globalThis.document = { querySelector: () => button }
  t.after(() => {
    for (const key of ['window', 'innerWidth', 'innerHeight', 'document']) delete globalThis[key]
  })
  const sent = [],
    w = create()
  const view = {
    canvas: {},
    cx: 0,
    cy: 0,
    unproject: (x, y) => ({ x, y }),
    vector: (x, y) => ({ x, y }),
  }
  const ctl = controls(
    view,
    (c) => sent.push(c),
    () => w,
    () => {},
    () => w.heroes[0],
  )
  assert.equal(thumb(2, 0, 40).active, false)
  assert.equal(thumb(500, 0, 40).x, 40)
  view.canvas.onpointerdown({
    clientX: 130,
    clientY: 310,
    pointerType: 'touch',
    button: 0,
    pointerId: 1,
    target: button,
    preventDefault() {},
  })
  emit('pointermove', 1, 205, 310)
  emit('pointerdown', 2, 650, 330)
  emit('pointermove', 2, 602, 310)
  assert.ok(view.aim.x < w.heroes[0].x)
  emit('pointerup', 2)
  assert.equal(sent.at(-1).action, 'cast')
  ctl.update(5000)
  assert.ok(sent.at(-1).x > 0)
  emit('pointerdown', 3, 650, 330)
  emit('pointermove', 3, 450, 100)
  assert.equal(view.aim.cancel, true)
  emit('pointerup', 3)
  emit('pointerdown', 4, 650, 330)
  emit('pointermove', 4, 620, 310)
  emit('pointercancel', 4)
  emit('pointerup', 1)
  assert.equal(sent.filter((c) => c.action === 'cast').length, 1)
  assert.deepEqual(sent.at(-1), { action: 'dir', x: 0, y: 0 })
  assert.equal(view.aim, null)
})
test('route and combat reports show live timings, spell icons and only authorized retry controls', (t) => {
  const w = create({ kind: 'create', hard: true })
  roster(w, [
    { seat: 1, online: true },
    { seat: 2, online: true },
  ])
  const modal = { open: true, classList: { toggle() {} }, querySelector() {} }
  globalThis.document = {
    getElementById: () => modal,
    documentElement: { dataset: { controls: 'desktop' } },
  }
  t.after(() => {
    delete globalThis.document
  })
  const panel = (open, seat = 1) => {
    dialog(snapshot(w), seat, { open, slot: 0, pair: '00' })
    return modal.innerHTML
  }
  const route = panel('route')
  for (const [i, stage] of stages.entries()) {
    assert.ok(route.includes(stage.warning))
    assert.ok(route.includes(rageTime({ stage: i, hard: w.hard }) + ' 秒后狂暴'))
  }
  const book = panel('book')
  assert.equal(book.match(/data-recipe="/g).length, 15)
  assert.equal(new Set(book.match(/background-position:[^"]+/g)).size, 16)
  for (const seat of [1, 2]) command(w, { action: 'start' }, seat)
  for (const hero of w.heroes) hero.hp = 0
  step(w)
  assert.match(panel('result'), /data-act="retry"/)
  assert.doesNotMatch(panel('result', 2), /data-act="retry"|data-act="restart"/)
  roster(w, [{ seat: 2, online: true }])
  assert.match(panel('result', 2), /data-act="retry"/)
})
test('five scenes reuse a single bounded model pack and HUD atlas', () => {
  for (const [file, limit] of [
    ['elementssd.bin', 2800000],
    ['elementshd.bin', 14000000],
    ['relics.webp', 80000],
  ])
    assert.ok(statSync(new URL('../assets/' + file, import.meta.url)).size < limit)
})
test('desktop click orders, held smart casts, cancellation and attack-move are independent of the touch joystick', (t) => {
  assert.equal(inputMode('auto', true), 'touch')
  assert.equal(inputMode('auto', false), 'desktop')
  assert.equal(inputMode('desktop', true), 'desktop')
  assert.equal(inputMode('touch', false), 'touch')
  const handlers = {}
  const stub = {
    style: {},
    classList: { remove() {} },
    firstElementChild: { style: {} },
    addEventListener() {},
    removeAttribute() {},
  }
  globalThis.document = { querySelector: (key) => (key.startsWith('dialog') ? null : stub) }
  globalThis.window = { addEventListener: (k, fn) => (handlers[k] = fn) }
  t.after(() => {
    delete globalThis.document
    delete globalThis.window
  })
  const w = create(),
    h = w.heroes[0],
    orders = []
  command(w, { action: 'start' })
  w.enemies = []
  const canvas = { style: {}, setPointerCapture() {} }
  const view = { canvas, unproject: (x, y) => ({ x, y }) }
  const ctl = controls(
    view,
    (c) => {
      orders.push(c)
      command(w, c)
    },
    () => w,
    () => {},
    () => h,
    () => true,
  )
  const press = (key, type = 'keydown') => handlers[type]({ key, preventDefault() {} })
  const pointer = (button) =>
    canvas.onpointerdown({ button, clientX: 150, clientY: 15, pointerId: 9, preventDefault() {} })
  pointer(2)
  assert.equal(h.to.x, 150)
  press('w')
  assert.equal(view.aim.mode, 'ground')
  pointer(2)
  press('w', 'keyup')
  assert.equal(orders.length, 1)
  press('q')
  press('q', 'keyup')
  assert.ok(h.cd[0])
  press('a')
  pointer(0)
  assert.equal(h.advance, true)
  press('s')
  assert.equal(h.to, null)
  assert.equal(h.halt, true)
  press('f')
  assert.equal(h.dash, 64)
  press('r')
  assert.equal(orders.at(-1).action, 'ultimate')
  ctl.stop()
})
