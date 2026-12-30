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
