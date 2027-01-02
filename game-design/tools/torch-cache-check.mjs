// 在独立浏览器中跑真实全量下载，不改动玩家的缓存、存档或正在运行的服务。
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { torchHandler } from './torch-files.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const serve = torchHandler()
const requests = []
const server = createServer((req, res) => {
  const file = req.url.slice(1).split('?')[0]
  requests.push(file)
  return serve(req, res, file)
})
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const page = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const tap = (key) => page.locator(`[data-do="${key}"]:visible`).last().tap({ timeout: 5000 })
  const wait = (label) => page.waitForFunction(
    (text) => document.querySelector('[data-do="cache:run"]')?.textContent === text,
    label, { timeout: 120000 }
  )
  const bytes = () => page.evaluate(() => document.querySelector('#cacheBar').value)
  const clearHTTP = async () => {
    const client = await page.context().newCDPSession(page)
    await client.send('Network.clearBrowserCache')
    await client.detach()
    requests.length = 0
  }
  await page.goto('http://127.0.0.1:' + server.address().port + '/index.html?lobby=1')
  const sizes = await page.evaluate(() => JSON.parse(document.getElementById('torch-sizes').textContent))
  const total = Object.values(sizes).reduce((a, b) => a + b, 0)
  const downloads = () => requests.filter((file) => sizes[file])
  await tap('downloads')
  await wait('一键全下载')
  assert(!downloads().some((file) => file.startsWith('art/mesh/hd/')))
  await tap('cache:run')
  await page.waitForFunction(() => document.getElementById('cacheBar').value > 0)
  await tap('cache:run')
  await wait('继续下载')
  const paused = await bytes()
  assert(paused > 0 && paused < total)
  await page.reload()
  await tap('downloads')
  await wait('继续下载')
  assert((await bytes()) >= paused)
  await tap('cache:run')
  await tap('back')
  await tap('depart')
  await tap('menu')
  await wait('已完成')
  assert.equal(await bytes(), total)
  const save = () => page.evaluate(() => JSON.parse(localStorage['torch.run.v1']).run.seed)
  const seed = await save()
  await clearHTTP()
  await page.reload()
  await page.waitForFunction(() => Torch3D.active && !Torch3D.pending)
  await tap('menu')
  await wait('已完成')
  assert.deepEqual(downloads(), [])
  console.log(Object.keys(sizes).length, '个文件，暂停续传、后台下载、清空 HTTP 缓存后复用通过')

  // 模拟本地只有一个旧版高清模型，保持文件大小不变。
  const model = 'art/mesh/hd/hfoo.js'
  await page.evaluate(async (path) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('torch.assets:/')
      request.onsuccess = () => resolve(request.result)
      request.onerror = reject
    })
    await new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite')
      const store = tx.objectStore('files')
      for (const key of [path, 'info:' + path]) {
        const get = store.get(key)
        get.onsuccess = () => store.put({ ...get.result, version: 'outdated' }, key)
      }
      tx.oncomplete = resolve
      tx.onabort = reject
    })
    db.close()
  }, model)
  await clearHTTP()
  await page.reload()
  await tap('menu')
  await wait('继续下载')
  assert.equal(await bytes(), total - sizes[model])
  await tap('cache:run')
  await wait('已完成')
  assert.deepEqual(downloads(), [model])
  await tap('cache:clear')
  await tap('cache:cancel')
  assert.equal(await bytes(), total)
  await tap('cache:clear')
  await tap('cache:clear')
  await wait('一键全下载')
  assert.equal(await bytes(), 0)
  assert.equal(await save(), seed)
  assert.deepEqual(errors, [])
  console.log('仅补下单个旧模型、清理缓存保留远征存档通过')
} finally {
  await browser.close()
  server.close()
}
