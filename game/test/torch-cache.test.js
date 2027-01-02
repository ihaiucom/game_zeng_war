import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { torchHandler } from '../../game-design/tools/torch-files.mjs'

test('torch checks the entry and invalidates only changed resources and their references', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'torch-cache-'))
  const put = (file, text) => writeFile(join(dir, file), text)
  const serve = torchHandler(dir)
  const server = createServer((req, res) => serve(req, res, req.url.split('?')[0].slice(1)))
  t.after(async () => {
    server.close()
    await rm(dir, { recursive: true })
  })
  await mkdir(join(dir, 'art'))
  await mkdir(join(dir, 'art', 'mesh'))
  await put('index.html', '<html data-build=""><link href="style.css"><script id="torch-versions">{}</script><script id="torch-sizes">{}</script><script defer src="campaign.js"></script></html>')
  await put('style.css', 'body { background:url(art/test.webp) }')
  await put('campaign.js', 'const level=1')
  await put('art/test.webp', 'image1')
  await put('art/model.js', 'model1')
  await put('art/mesh/unit.js', 'model')
  await put('art/sound.flac', 'sound')
  await put('art/local-list.js', 'legacy')
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const get = (path, tag) => fetch('http://127.0.0.1:' + server.address().port + '/' + path,
    { headers: tag ? { 'If-None-Match': tag } : {} })
  async function read() {
    const page = await get('')
    assert.equal(page.headers.get('cache-control'), 'no-cache')
    const html = await page.text()
    const build = html.match(/data-build="([\da-f]+)"/)[1]
    const versions = JSON.parse(html.match(/id="torch-versions">([^<]+)/)[1])
    const sizes = JSON.parse(html.match(/id="torch-sizes">([^<]+)/)[1])
    assert.deepEqual(sizes, { 'art/mesh/unit.js': 5, 'art/sound.flac': 5, 'art/test.webp': 6 })
    assert(Object.keys(sizes).every((file) => versions[file]))
    assert(!('art/local-list.js' in versions))
    const script = html.match(/src="(campaign\.js\?v=[\da-f]+)"/)[1]
    const sheet = html.match(/href="(style\.css\?v=[\da-f]+)"/)[1]
    const css = await (await get(sheet)).text()
    assert(css.includes('art/test.webp?v=' + versions['art/test.webp']))
    assert.equal((await (await get('version.json')).json()).build, build)
    return { build, script, sheet, model: 'art/model.js?v=' + versions['art/model.js'], tag: page.headers.get('etag') }
  }
  const a = await read()
  assert.equal((await get('index.html', a.tag)).status, 304)
  const model = await get(a.model)
  assert.match(model.headers.get('cache-control'), /max-age=31536000, immutable/)
  assert.equal(await model.text(), 'model1')
  assert.equal((await get(a.model, model.headers.get('etag'))).status, 304)
  await put('art/model.js', 'model2')
  const outdated = await get(a.model)
  assert.equal(outdated.status, 409)
  assert.equal(outdated.headers.get('cache-control'), 'no-store')
  const b = await read()
  assert.notEqual(b.build, a.build)
  assert.notEqual(b.model, a.model)
  assert.equal(b.script, a.script)
  assert.equal(b.sheet, a.sheet)
  assert.equal(await (await get(b.model)).text(), 'model2')
  await put('campaign.js', 'const level=2')
  const c = await read()
  assert.notEqual(c.script, b.script)
  assert.equal(c.model, b.model)
  assert.equal(c.sheet, b.sheet)
  await put('art/test.webp', 'image2')
  const d = await read()
  assert.notEqual(d.sheet, c.sheet)
  assert.equal(d.model, c.model)
  assert.equal(d.script, c.script)
  await put('art/model.js', 'model2')
  assert.deepEqual(await read(), d)
})
