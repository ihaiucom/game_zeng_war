// 启动 4180 后运行。使用独立浏览器上下文，不读取桌面浏览器的存档。
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright')
const url = process.env.TORCH_URL || 'http://127.0.0.1:4180/torch/index.html?lobby=1'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  // 逐帧推进战斗与图鉴，保留实际的着色器、挂点、动作包和资源加载。
  await page.addInitScript(() => {
    const schedule = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (f) => {
      if (f.name === 'loop') window.fightFrame = f
      else if (f.name === 'frame') window.previewFrame = f
      else return schedule(f)
      return 0
    }
  })
  await page.goto(url)
  await page.locator('[data-do="depart"]:visible').last().click()
  const ready = () => page.waitForFunction(() => Torch3D.active && !Torch3D.pending, {}, { timeout: 20000 })
  await ready()
  const initial = await page.evaluate(() => JSON.parse(localStorage['torch.run.v1']))
  assert.equal(initial.version, 4)
  assert(initial.party.every((u) => u.xp === 0 && u.level === 1))
  const resume = async (data) => {
    await page.evaluate((s) => localStorage.setItem('torch.run.v1', JSON.stringify(s)), data)
    await page.reload()
    await ready()
  }
  const click = (key) => page.locator(`[data-do="${key}"]:visible`).last().click({ timeout: 6000 })
  // 满员时从面板替换，预览与取消不能改动装备。确认后检查火炬、槽位和存档。
  const loadout = () => page.evaluate(() => party.map((o) => [o.pos, ...o.items]))
  const before = await loadout()
  await click('unit:4')
  await click('move:4')
  await page.evaluate(() => snapPreview(3))
  assert.deepEqual(await loadout(), before)
  await click('cancel')
  assert.deepEqual(await loadout(), before)
  await click('unit:4')
  await click('move:4')
  await click('unit:1')
  const swapped = await loadout()
  assert.deepEqual(swapped[0], [-1, null, null, null])
  assert.deepEqual(swapped[3], [3, 0, 1, null])
  assert.equal(await page.evaluate(() => wearer(0).id), 4)
  await page.reload()
  await ready()
  assert.deepEqual(await loadout(), swapped)
  // 真实拖动候补落在场上单位所在格，原位装备优先，溢出进背包。
  const packed = structuredClone(initial)
  packed.party[1].items.fill(null)
  packed.party[2].items.fill(null)
  packed.party[3].items = [2, null, 3]
  await resume(packed)
  const source = await page.locator('[data-do="unit:4"]').boundingBox()
  const x = source.x + source.width / 2,
    y = source.y + source.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y - 20, { steps: 3 })
  const cell = await page.locator('.cell[data-pos="3"]').boundingBox()
  await page.mouse.move(cell.x + cell.width / 2, cell.y + cell.height / 2, { steps: 6 })
  await page.mouse.up()
  assert.deepEqual((await loadout())[3], [3, 0, 1, 2])
  assert.deepEqual(await page.evaluate(() => bag()), [3])
  assert.equal(await page.locator('[data-unit="4"] .worn [data-item]').count(), 3)
  await page.evaluate(() => {
    moveTo(byId(4), 13) // 场内换位
    moveTo(byId(4), -3) // 下阵至空位
    moveTo(byId(4), -2) // 候补重排
    moveTo(byId(4), 13) // 上阵至空位
  })
  assert.deepEqual((await loadout())[3], [13, 0, 1, 2])
  await page.evaluate(() => moveTo(byId(4), -1)) // 从场上拖向候补
  assert.deepEqual((await loadout())[0], [13, 0, 1, 2])
  assert.deepEqual((await loadout())[3], [-1, null, null, null])
  await page.reload()
  await ready()
  assert.deepEqual(await page.evaluate(() => bag()), [3])
  console.log('面板与拖动换人、火炬继承、溢出入包、换位及存档通过')
  // 由 Lv.3 发起，优先消耗 Lv.1 而非 Lv.2，保留发起者的经验。
  const pair = structuredClone(initial)
  pair.party = [3, -1, -2].map((pos, i) => ({
    ...initial.party[0],
    pos,
    id: i + 1,
    xp: [30, 10, 0][i],
    level: 1,
    life: [0.6, 0.4, 1][i],
    items: [
      [0, 1, null],
      [null, null, null],
      [2, 3, null],
    ][i],
  }))
  await resume(pair)
  assert.deepEqual(await page.evaluate(() => party.map((o) => [o.level, ready(o)])), [
    [3, true],
    [2, false],
    [1, false],
  ])
  await click('unit:2')
  assert(await page.locator('[data-do="upgrade:2"]').isDisabled())
  assert.equal(await page.locator('[data-do="upgrade:2"]').innerText(), 'Lv.3 可发起')
  await click('dismiss')
  await click('unit:1')
  await click('upgrade:1')
  assert.match(await page.locator('#overlay').innerText(), /×2/)
  assert.match(await page.locator('#overlay').innerText(), /消耗 .*Lv\.1/)
  await click('evolve:1:hfoo')
  await page.waitForFunction(() => party.length === 2 && mode === 'prep')
  await page.reload()
  await ready()
  assert.deepEqual(
    await page.evaluate(() => party.map((o) => [o.id, o.level, o.rank, o.xp, o.life, o.items])),
    [
      [1, 3, 2, 30, 0.8, [0, 1, 2]],
      [2, 2, 1, 10, 0.4, [null, null, null]],
    ]
  )
  assert.deepEqual(await page.evaluate(() => bag()), [3])
  const merged = structuredClone(initial)
  merged.version = 3
  delete merged.run.individualXP
  merged.run.xp = { hfoo: 80 }
  merged.chapter = 1
  merged.coins = 200
  merged.party = [3, -1, -2, -3].map((pos, i) => ({
    id: i + 1,
    key: 'hfoo',
    rank: i === 3 ? 1 : 2,
    pos,
    life: [0.7, 1, 0.4, 1][i],
    items: [
      [0, 1, null],
      [2, 3, null],
      [null, null, null],
      [null, null, null],
    ][i],
  }))
  await resume(merged)
  assert.deepEqual(await page.evaluate(() => party.map((o) => o.xp)), [80, 80, 80, 80])
  const migrated = await page.evaluate(() => JSON.parse(localStorage['torch.run.v1']))
  assert.equal(migrated.version, 4)
  assert(!migrated.run.xp)
  migrated.party[0].xp = 30
  migrated.party[1].xp = 60
  await resume(migrated)
  assert.deepEqual(await page.evaluate(() => party.map((o) => [fusionProgress(o), ready(o)])), [
    ['3/3', true],
    ['3/3', true],
    ['3/3', true],
    ['1/2', false],
  ])
  assert.equal(await page.locator('.upmark').count(), 3)
  assert.equal(await page.evaluate(() => suggestedFusion().id), 3)
  await click('unit:1')
  await click('upgrade:1')
  assert.match(await page.locator('#overlay').innerText(), /保留 Lv\.3（30 经验）/)
  assert.match(await page.locator('#overlay').innerText(), /将消耗 Lv\.6 的盾卫/)
  await click('evolve:1:hfoo')
  await page.waitForFunction(() => party.length === 2 && mode === 'prep')
  await page.reload()
  await ready()
  assert.deepEqual(
    await page.evaluate(() => party.map((o) => [o.key, o.level, o.rank, o.items, Math.round(o.life * 100)])),
    [
      ['hfoo', 3, 3, [0, 1, 2], 70],
      ['hfoo', 6, 1, [null, null, null], 100],
    ]
  )
  await click('unit:1')
  await click('career:1')
  await click('retrain:1:hspt')
  await page.reload()
  await ready()
  assert.deepEqual(
    await page.evaluate(() => [party[0].key, party[0].level, party[0].xp, party[0].trainingKey, coins]),
    ['hspt', 3, 30, 'hfoo', 110]
  )
  const legacy = structuredClone(merged)
  legacy.version = 2
  delete legacy.run.xp
  for (const o of legacy.party) delete o.rank
  await resume(legacy)
  assert.equal(await page.evaluate(() => Training.modern()), false)
  await click('unit:1')
  await click('upgrade:1')
  await click('evolve:1:hkni')
  await page.waitForFunction(() => party[0].key === 'hkni' && mode === 'prep')
  await page.reload()
  await ready()
  assert.deepEqual(await page.evaluate(() => [Training.modern(), party[0].key]), [false, 'hkni'])
  await resume(initial)
  console.log('独立等级、跨级二合一与三合一、保留伤势和装备、转职、v2/v3 读档通过')
  const fixture = await page.evaluate(() => {
    const s = JSON.parse(localStorage['torch.run.v1'])
    s.chapter = 1
    s.limit = 6
    s.run.seed = 4
    const nodes = Road.build(s.run.seed, s.chapter, s.run.oldRoad)
    const trail = (s.run.trail = [0])
    while (trail.length < 8) {
      const next = nodes[trail.at(-1)].next
      trail.push(next.find((k) => nodes[k].col === 0) ?? next[0])
    }
    s.party = ['Hpal', 'Hmkg', 'ospw', 'hmpr', 'otbk'].map((key, i) => ({
      id: i + 1,
      key,
      rank: key === 'otbk' ? 2 : 3,
      xp: 80,
      trainingKey: ['hfoo', 'hrif', 'oshm', 'hsor', 'otbk'][i],
      pos: [2, 1, 9, 10, 15][i],
      items: [null, null, null],
      life: 1,
      merit: 0,
    }))
    s.serial = 6
    return s
  })
  for (const [variant, missing] of [
    ['hd', true],
    ['hd', false],
    ['classic', false],
  ]) {
    await page.evaluate(
      ([s, v]) => {
        localStorage['torch.run.v1'] = JSON.stringify(s)
        localStorage['torch.models'] = v
      },
      [fixture, variant]
    )
    await page.reload()
    await ready()
    const result = await page.evaluate((missing) => {
      if (missing) {
        delete effectAssets.fx.rageLStart
        delete effectAssets.fx.rageRStart
        delete effectAssets.weaponAxes
      }
      act('fight')
      let rage = 0,
        frames = 0
      while (mode === 'battle' && frames < 2200) {
        const step = window.fightFrame
        window.fightFrame = null
        step(1000 + frames++ * 40)
        if (party.find((o) => o.key === 'otbk')?.fight?.effects.has('rage')) rage++
        if (Torch3D.degraded) throw Error('战场意外降级')
      }
      return { phase: JSON.parse(localStorage['torch.run.v1']).run.phase, rage, frames }
    }, missing)
    console.log('第二章 8/10', variant, missing ? '旧包' : '新包', result)
    assert(result.rage > 12 && result.frames < 2200)
    assert.equal(result.phase, 'reward')
  }
  for (const variant of ['classic', 'hd']) {
    await page.evaluate((v) => (localStorage['torch.models'] = v), variant)
    await page.reload()
    const keys = await page.evaluate(() => Object.keys(roster))
    for (const key of keys) {
      await page.evaluate((k) => {
        dismiss()
        openPanel('folio', k)
      }, key)
      await page.waitForSelector('#portrait:not(.streaming) canvas', { timeout: 16000 })
      const state = await page.evaluate(async () => {
        await Torch3D.motion('skill')
        const start = performance.now(),
          gl = document.querySelector('#portrait canvas').getContext('webgl2')
        for (const dt of [220, 490, 760, 1060, 1340, 1720, 2120, 2800, 3400, 4080]) {
          window.previewFrame(start + dt)
          if (gl.getError()) return false
        }
        return document.querySelector('#portrait small').innerText.includes('重播')
      })
      assert(state, '试放失败 ' + variant + '/' + key)
    }
    console.log(variant, '图鉴试放', keys.length)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
