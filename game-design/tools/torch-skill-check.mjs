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
  assert.equal(initial.version, 5)
  assert.deepEqual(initial.run.xp, {})
  assert(initial.party.every((u) => !('xp' in u) && u.level === 1))
  const resume = async (data) => {
    await page.evaluate((s) => localStorage.setItem('torch.run.v1', JSON.stringify(s)), data)
    await page.reload()
    await ready()
  }
  const click = (key) => page.locator(`[data-do="${key}"]:visible`).last().click({ timeout: 6000 })
  // 真正派发触控事件，覆盖长按、先横后斜拖、经过翻页箭头和手势取消。
  const client = await page.context().newCDPSession(page)
  const touch = (type, x, y) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y }] })
  const center = async (selector) => {
    const box = await page.locator(selector).boundingBox({ timeout: 4000 })
    return [box.x + box.width / 2, box.y + box.height / 2]
  }
  const [sx, sy] = await center('.reserve[data-pos="-2"] .person')
  await touch('touchStart', sx, sy)
  await page.waitForTimeout(650)
  await touch('touchMove', sx - 34, sy - 4)
  await touch('touchMove', sx - 48, sy - 7)
  assert.equal(await page.evaluate(() => pick?.id), 5)
  const [tx, ty] = await center('.cell[data-pos="3"]')
  await touch('touchMove', tx, ty)
  await touch('touchEnd')
  assert.deepEqual(await page.evaluate(() => [
    byId(5).pos, byId(1).pos, $('bench').scrollLeft, String(getSelection()), overlay.hidden,
  ]), [3, -2, 0, '', true])
  const swipe = async (selector, dx) => {
    const [x, y] = await center(selector)
    await touch('touchStart', x, y)
    await touch('touchMove', x + dx, y)
    await touch('touchEnd')
  }
  await swipe('.reserve[data-pos="-5"]', -60)
  const right = await page.evaluate(() => $('bench').scrollLeft)
  assert(right > 60)
  await swipe('.bench-title span', 60)
  assert.equal(await page.evaluate(() => $('bench').scrollLeft), 0)
  // 刚翻完页就点单位，不能被浏览器当作停止滚动的手势吞掉。
  const unit = '.reserve[data-pos="-1"] .person'
  await page.touchscreen.tap(...await center(unit))
  await page.locator('[data-do="move:4"]').waitFor({ state: 'visible', timeout: 4000 })
  await page.keyboard.press('Escape')
  await touch('touchStart', sx, sy)
  await touch('touchMove', ...await center('.bench-step:last-child'))
  await touch('touchCancel')
  assert.deepEqual(await page.evaluate(() => [
    $('bench').scrollLeft, byId(1).pos, !!pick, phone.classList.contains('dragging'),
  ]), [0, -2, false, false])
  assert(await page.locator(unit).evaluate((button) =>
    getComputedStyle(button).touchAction === 'none' &&
    getComputedStyle(button).userSelect === 'none' &&
    ['selectstart', 'dragstart', 'contextmenu'].every((type) =>
      !button.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }))
    )
  ))
  console.log('候补长按斜拖、空位与标题翻页、取消拖动、选字拦截和轻触详情通过')
  await resume(initial)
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
  const [ix, iy] = await center('.reserve[data-pos="-1"] [data-item="2"]')
  await touch('touchStart', ix, iy)
  await touch('touchMove', ix + 32, iy - 3)
  assert.deepEqual(await page.evaluate(() => [drag?.k, drag?.started, $('bench').scrollLeft]), ['item', true, 0])
  await touch('touchCancel')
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
  // 把减速术停在施法途中，验证读条跟随战斗时钟且留在气泡内。
  const slowRun = structuredClone(initial)
  slowRun.run.xp = { hfoo: 20, hrif: 20, hsor: 20 }
  await resume(slowRun)
  const castBar = await page.evaluate(() => {
    act('fight')
    const f = party.find((o) => o.key === 'hsor').fight
    f.mp = 100
    for (let ms = 1000; mode === 'battle' && ms < 24000; ms += 40) {
      window.fightFrame(ms)
      const w = f.effects.get('windup')
      if (!w || f.now < w.start + w.duration / 2) continue
      const label = f.castLabel
      const fill = getComputedStyle(label, '::before')
      const left = parseFloat(fill.left)
      const right = label.getBoundingClientRect().width - left - parseFloat(fill.width)
      return {
        inside: left > 0 && Math.abs(left - right) < 1 && parseFloat(fill.bottom) >= 0 && fill.translate === 'none',
        arrow: parseFloat(getComputedStyle(label, '::after').borderTopWidth) > 0,
        synced: Math.abs(new DOMMatrix(fill.transform).a - (f.now - w.start) / w.duration) < 0.001,
      }
    }
  })
  assert.deepEqual(castBar, { inside: true, arrow: true, synced: true })
  // 当前用例停在战斗中，退出后再写入旧档，避免 pagehide 自动保存覆盖下个用例。
  await page.evaluate(() => cancelBattle(false))
  // v4 按兵种取最高进度，候补经验高于主力也不丢失。跨星级共享，装备和伤势仍按单位保存。
  const pair = structuredClone(initial)
  pair.version = 4
  delete pair.run.xp
  pair.run.individualXP = true
  pair.party = [3, -1, -2].map((pos, i) => ({
    ...initial.party[0],
    pos,
    id: i + 1,
    xp: [0, 30, 10][i],
    level: [1, 3, 2][i],
    life: [0.6, 1, 0.4][i],
    items: [
      [0, 1, null],
      [2, 3, null],
      [null, null, null],
    ][i],
  }))
  await resume(pair)
  assert.deepEqual(await page.evaluate(() => party.map((o) => [o.level, o.xp, ready(o)])), [
    [3, 30, true],
    [3, 30, true],
    [3, 30, true],
  ])
  await click('unit:1')
  assert.match(await page.locator('#overlay').innerText(), /同兵种共享等级/)
  await click('upgrade:1')
  assert.match(await page.locator('#overlay').innerText(), /×2/)
  await click('evolve:1:hfoo')
  await page.waitForFunction(() => party.length === 2 && mode === 'prep')
  await page.reload()
  await ready()
  assert.deepEqual(
    await page.evaluate(() => party.map((o) => [o.id, o.level, o.rank, o.xp, o.life, o.items])),
    [
      [1, 3, 2, 30, 0.8, [0, 1, 2]],
      [3, 3, 1, 30, 0.4, [null, null, null]],
    ]
  )
  assert.deepEqual(await page.evaluate(() => bag()), [3])
  // 战后卡片、招募结果、刷新后等级一致。队里暂时没有该兵种也应保留经验。
  const reward = await page.evaluate(() => JSON.parse(localStorage['torch.run.v1']))
  assert.equal(reward.version, 5)
  assert.deepEqual(reward.run.xp, { hfoo: 30 })
  assert(!('individualXP' in reward.run))
  reward.run.phase = 'reward'
  reward.run.xp.hrif = 60
  reward.choices = ['hfoo', 'hrif', 'hsor']
  await resume(reward)
  assert.deepEqual(await page.locator('.offers p').allTextContents(), [
    'Lv.3 · 同星 1 名', 'Lv.5 · 同星 0 名', 'Lv.1 · 同星 0 名',
  ])
  await click('take:hrif')
  await page.reload()
  await ready()
  assert.deepEqual(await page.evaluate(() => party.map((o) => [o.key, o.level, o.xp])), [
    ['hfoo', 3, 30], ['hfoo', 3, 30], ['hrif', 5, 60],
  ])
  const merged = structuredClone(initial)
  merged.version = 3
  merged.run.xp = { hfoo: 80 }
  merged.chapter = 1
  merged.coins = 200
  merged.kit.push(4)
  merged.party = [3, -1, -2, -3].map((pos, i) => ({
    id: i + 1,
    key: 'hfoo',
    rank: i === 3 ? 1 : 2,
    pos,
    life: [0.7, 1, 0.4, 1][i],
    items: [
      [0, 1, null],
      [2, 3, null],
      [4, null, null],
      [null, null, null],
    ][i],
  }))
  await resume(merged)
  assert.deepEqual(await page.evaluate(() => party.map((o) => o.xp)), [80, 80, 80, 80])
  const migrated = await page.evaluate(() => JSON.parse(localStorage['torch.run.v1']))
  assert.equal(migrated.version, 5)
  assert.deepEqual(migrated.run.xp, { hfoo: 80 })
  // 默认只取两名二星，第三人不参与装备和生命合并。
  assert.equal(await page.evaluate(() => fusionProgress(byId(1))), '2/2')
  await click('menu')
  const selectedCost = () => page.locator('[data-do^="threeStar:"][aria-pressed="true"]').getAttribute('data-do')
  assert.equal(await selectedCost(), 'threeStar:2')
  await click('dismiss')
  await click('unit:1')
  await click('upgrade:1')
  assert.match(await page.locator('#overlay').innerText(), /×2/)
  await click('evolve:1:hfoo')
  await page.waitForFunction(() => party.length === 3 && mode === 'prep')
  await page.reload()
  await ready()
  assert.deepEqual(await page.evaluate(() => party.map((u) => [u.id, u.rank, Math.round(u.life * 100), u.items])), [
    [1, 3, 85, [0, 1, 2]], [3, 2, 40, [4, null, null]], [4, 1, 100, [null, null, null]],
  ])
  assert.deepEqual(await page.evaluate(() => bag()), [3])
  const twoOnly = structuredClone(migrated)
  twoOnly.party = twoOnly.party.slice(0, 2)
  await resume(twoOnly)
  assert.equal(await page.locator('.upmark').count(), 2)
  await click('menu')
  await click('threeStar:3')
  assert.equal(await selectedCost(), 'threeStar:3')
  assert.equal(await page.locator('.upmark').count(), 0)
  await click('rules')
  assert.match(await page.locator('#overlay').innerText(), /三名二星合三星/)
  await click('dismiss')
  await click('unit:1')
  assert(await page.locator('#overlay [data-do="upgrade:1"]').isDisabled())
  assert.match(await page.locator('#overlay').innerText(), /2\/3/)
  await click('dismiss')
  await click('menu')
  await click('threeStar:2')
  assert.equal(await selectedCost(), 'threeStar:2')
  assert.equal(await page.locator('.upmark').count(), 2)
  await click('threeStar:3')
  // 选项独立于战役存档，刷新后继续采用三合一。
  await resume(migrated)
  assert.deepEqual(await page.evaluate(() => party.map((o) => [fusionProgress(o), ready(o)])), [
    ['3/3', true],
    ['3/3', true],
    ['3/3', true],
    ['1/2', false],
  ])
  assert.equal(await page.locator('.upmark').count(), 3)
  assert.equal(await page.evaluate(() => suggestedFusion().id), 1)
  await click('unit:1')
  await click('upgrade:1')
  assert.match(await page.locator('#overlay').innerText(), /×3/)
  assert.match(await page.locator('#overlay').innerText(), /共享 Lv\.6（80 经验）/)
  await click('evolve:1:hfoo')
  await page.waitForFunction(() => party.length === 2 && mode === 'prep')
  await page.reload()
  await ready()
  assert.deepEqual(
    await page.evaluate(() => party.map((o) => [o.key, o.level, o.rank, o.items, Math.round(o.life * 100)])),
    [
      ['hfoo', 6, 3, [0, 1, 2], 70],
      ['hfoo', 6, 1, [null, null, null], 100],
    ]
  )
  assert.deepEqual(await page.evaluate(() => bag()), [3, 4])
  await click('unit:1')
  await click('career:1')
  await click('retrain:1:hspt')
  await page.reload()
  await ready()
  assert.deepEqual(
    await page.evaluate(() => [party[0].key, party[0].level, party[0].xp, party[0].trainingKey, coins]),
    ['hspt', 6, 80, 'hfoo', 110]
  )
  const career = await page.evaluate(() => JSON.parse(localStorage['torch.run.v1']))
  career.version = 4
  delete career.run.xp
  career.run.individualXP = true
  career.party[0].xp = 110
  career.party[1].xp = 20
  await resume(career)
  assert.deepEqual(await page.evaluate(() => party.map((o) => [o.key, o.level, o.xp])), [
    ['hspt', 7, 110], ['hfoo', 7, 110],
  ])
  const legacy = structuredClone(merged)
  legacy.version = 2
  delete legacy.run.xp
  for (const o of legacy.party) delete o.rank
  await resume(legacy)
  assert.equal(await page.evaluate(() => Training.modern()), false)
  await click('menu')
  assert.equal(await page.locator('[data-do^="threeStar:"]').count(), 0)
  await click('dismiss')
  await click('unit:1')
  await click('upgrade:1')
  await click('evolve:1:hkni')
  await page.waitForFunction(() => party[0].key === 'hkni' && mode === 'prep')
  await page.reload()
  await ready()
  assert.deepEqual(await page.evaluate(() => [Training.modern(), party[0].key]), [false, 'hkni'])
  await resume(initial)
  await click('fight')
  await page.waitForFunction(() => mode === 'battle')
  await click('menu')
  assert.equal(await selectedCost(), 'threeStar:3')
  await click('threeStar:2')
  assert.equal(await selectedCost(), 'threeStar:2')
  await click('back')
  assert.equal(await page.evaluate(() => mode), 'battle')
  await resume(initial)
  assert.equal(await page.evaluate(() => Training.threeStarCount), 2)
  console.log('共享等级、新兵继承、二合一与三合一、保留伤势和装备、转职、v2/v3/v4/v5 读档通过')
  // 由已完成节点恢复人口。当前奖励未领时先预告，跳过招募也解锁，重载不重复。
  const atNode = (c, victory, boss = false) => page.evaluate(([initial, chapter, count, boss]) => {
    const s = structuredClone(initial)
    s.chapter = chapter
    s.run.seed = 41
    const nodes = Road.build(s.run.seed, chapter)
    s.run.trail = [0]
    let n = nodes[0], wins = 1
    while (boss ? n.kind !== 'boss' : wins < count) {
      n = nodes[n.next.find((id) => nodes[id].col === 0) ?? n.next[0]]
      s.run.trail.push(n.id)
      if (Road.coins[n.kind]) wins++
    }
    s.run.phase = 'reward'
    s.run.wins = chapter * 7 + wins
    s.choices = ['hfoo', 'hrif', 'hsor']
    return s
  }, [initial, c, victory, boss])
  for (const [c, win, size] of [[0, 1, 4], [0, 4, 5], [0, 0, 6], [1, 4, 7], [1, 0, 8], [2, 2, 9], [2, 4, 10]]) {
    await resume(await atNode(c, win, !win))
    assert.equal(await page.evaluate(() => limit), size - 1)
    assert((await page.locator('.spoils').innerText()).includes('上阵上限 ' + (size - 1) + ' → ' + size))
    await click('take:skip')
    assert.equal(await page.evaluate(() => limit), size)
  }
  await page.reload()
  await ready()
  assert.equal(await page.evaluate(() => limit), 10)
  const full = await atNode(2, 0, true)
  full.run.phase = 'prep'
  full.run.difficulty = 2
  full.limit = 6
  full.serial = 30
  full.run.xp = { hfoo: 180, hrif: 180, hsor: 180 }
  full.party = Array.from({ length: 18 }, (_, i) => ({
    ...initial.party[i < 5 ? 0 : i % 3],
    id: i + 1,
    pos: i < 10 ? [0, 1, 3, 4, 5, 8, 12, 13, 15, 17][i] : 9 - i,
    rank: i < 10 ? 2 : 1,
    items: [i < 4 ? i : null, null, null],
  }))
  await resume(full)
  assert.deepEqual(await page.evaluate(() => [limit, deployed().length, foes.length, freeBench() ?? 0]), [10, 10, 12, 0])
  assert.equal(await page.locator('.reserve').count(), 8)
  await click('bench:1')
  await page.waitForFunction(() => $('bench').scrollLeft > 60)
  await page.evaluate(() => moveTo(byId(18), 2))
  assert.equal(await page.evaluate(() => byId(18).pos), -8)
  const [lastX, lastY] = await center('.reserve[data-pos="-8"] .person')
  await touch('touchStart', lastX, lastY)
  await touch('touchMove', lastX + 28, lastY - 5)
  assert.equal(await page.evaluate(() => $('bench').scrollLeft), right)
  await touch('touchMove', ...await center('.cell[data-pos="0"]'))
  await touch('touchEnd')
  await page.reload()
  await ready()
  assert.deepEqual(await page.evaluate(() => [byId(1).pos, byId(18).pos, wearer(0).id, deployed().length]), [-8, 0, 18, 10])
  const finale = await page.evaluate(() => {
    act('fight')
    let frames = 0
    while (mode === 'battle' && frames < 2200) window.fightFrame(1000 + frames++ * 40)
    const { run } = JSON.parse(localStorage['torch.run.v1'])
    return [run.phase, run.report.units.length, frames]
  })
  assert(['reward', 'lose', 'fail'].includes(finale[0]) && finale[1] === 10 && finale[2] < 2200)
  console.log('七次人口解锁、8 格候补、满编换人、10 对 12 首领战通过', finale)
  // 原三章结算可以直接续征，普通第三章首领胜利仍走一次招募。
  const oldWin = await atNode(2, 0, true)
  oldWin.run.phase = 'win'
  oldWin.run.log = Array(30).fill('已通过')
  oldWin.party[0].life = 0.63
  oldWin.choices = null
  await resume(oldWin)
  await click('extendRun')
  await ready()
  assert.deepEqual(await page.evaluate(() => [chapter, limit, party[0].life, document.body.dataset.chapter]), [3, 10, 0.63, 'frost'])
  await resume(await atNode(2, 0, true))
  await click('take:skip')
  await click('travel:next')
  await ready()
  assert.equal(await page.evaluate(() => chapter), 3)
  for (const c of [3, 4]) {
    const visit = await atNode(c, 0, true)
    visit.choices = null
    visit.run.phase = 'visit'
    visit.run.trail = c === 3 ? [0, 1, 4, 7, 10] : [0, 2, 5, 8, 11]
    await resume(visit)
    await click('visitChoice:0')
    await page.reload()
    await ready()
    const sigil = await page.evaluate(() => Adventure.sigil())
    assert.equal(sigil, c === 3 ? 'ember' : 'rod')
    const saved = await atNode(c, 0, true)
    // 放大队伍属性保证进入胜利结算，难度曲线由 torch-check 单独模拟。
    Object.assign(saved.run, {
      log: Array(c * 10 + 9).fill('已通过'), phase: 'prep', difficulty: 0,
      attack: 125, health: 1600, xp: full.run.xp, sigil,
    })
    Object.assign(saved, { choices: null, limit: 10, party: full.party, serial: full.serial })
    await resume(saved)
    const result = await page.evaluate(() => {
      act('fight')
      let frames = 0, raged = false
      while (mode === 'battle' && frames < 2200) {
        window.fightFrame(1000 + frames++ * 40)
        if (foes[0]?.fight?.raged) raged = true
      }
      const { run } = JSON.parse(localStorage['torch.run.v1'])
      return [run.phase, run.log.length, raged, document.body.dataset.chapter]
    })
    assert.deepEqual(result, c === 3 ? ['reward', 39, true, 'frost'] : ['win', 50, true, 'storm'])
    if (c === 3) {
      await click('take:skip')
      await click('travel:next')
      await ready()
      assert.deepEqual(await page.evaluate(() => [chapter, !!Adventure.sigil()]), [4, false])
    }
  }
  console.log('旧通关续征、两章奇遇存档、首领半血变招、五十层结算通过')
  await resume(initial)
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
    s.run.xp = { hfoo: 80, hrif: 80, oshm: 80, hsor: 80, otbk: 80 }
    s.party = ['Hpal', 'Hmkg', 'ospw', 'hmpr', 'otbk'].map((key, i) => ({
      id: i + 1,
      key,
      rank: key === 'otbk' ? 2 : 3,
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
      const saved = JSON.parse(localStorage['torch.run.v1'])
      for (const key of Object.keys(saved.run.xp)) {
        const survivor = party.find((u) => Training.keyOf(u) === key)
        if (saved.run.xp[key] !== (survivor ? 90 : 80)) throw Error('兵种结算异常 ' + key)
      }
      return { phase: saved.run.phase, rage, frames }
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
