// 开发期导出。使用本项目 War3 单位骨骼包和本地 War Atlas 的音效索引。
// 先启动 4180 的游戏资源服务和 4173 的资源库，再运行 node game-design/tools/torch-models.mjs。
// 可指定要导出的版本和兵种，如 --classic hfoo。默认两个版本全量导出。
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const sharp = require('../../game/node_modules/sharp')
import { extras, cacheDir, deaths } from './torch-cast.mjs'
import { join } from 'node:path'
const expanded = process.argv.includes('--extra')
const keys = expanded
  ? extras
  : ['hfoo', 'hkni', 'hsor', 'nhea', 'hmpr', 'hrif', 'nfsp', 'nhrw', 'nwld', 'nogr', 'ohun', 'nggr']
const out = fileURLToPath(new URL('../torch/art/', import.meta.url))
const selection = process.argv.slice(2).filter((name) => !name.startsWith('--'))
const variants = process.argv.includes('--classic')
  ? [true]
  : process.argv.includes('--hd')
    ? [false]
    : [true, false]
const get = async (path) => {
  const res = await fetch('http://127.0.0.1:4173/' + path)
  if (!res.ok) throw Error(path + ' ' + res.status)
  return res
}
const units = await (await get('table/units')).json()
const { sounds } = await (await get('table/mechanics')).json()
await mkdir(out + 'audio', { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
})
try {
  for (const small of variants) {
    const folder = out + (small ? 'classic/' : '')
    await mkdir(folder, { recursive: true })
    const page = await browser.newPage()
    const url = 'http://127.0.0.1:4180/torch-bake'
    await page.route(url, (r) =>
      r.fulfill({
        contentType: 'text/html',
        body: '<progress id="loadBar"></progress><span id="loadLabel"></span><span id="loadNote"></span><span id="loadValue"></span>',
      })
    )
    if (expanded)
      await page.route('**/assets/chess*.bin*', (r) =>
        r.fulfill({
          path: join(cacheDir, small ? 'chesssd.bin' : 'chesshd.bin'),
          contentType: 'application/octet-stream',
        })
      )
    await page.goto(url)
    await page.evaluate(async (small) => {
      const { loadAssets } = await import('/src/view/3d/loading.js')
      const { glRenderer } = await import('/src/view/3d/webgl.js')
      const assets = await loadAssets(small, { desktop: 'chesshd.bin', mobile: 'chesssd.bin' })
      if (assets.pack.variant !== (small ? 'classic' : 'hd')) throw Error('模型包版本不匹配')
      const surface = document.createElement('canvas')
      const gpu = await glRenderer(
        {
          models: assets.pack.models,
          groundFragment: 'out vec4 pixelColor; void main(){pixelColor=vec4(0.,0.,0.,1.);}',
          shadowSize: 1024,
          skipBloom: true,
          postFragment:
            'in vec2 uv;out vec4 pixelColor;uniform sampler2D base;void main(){vec3 x=texture(base,uv).rgb*.97;pixelColor=vec4(sqrt(clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.)),1.);}',
        },
        surface,
        assets,
        () => ({
          canvas: document.createElement('canvas'),
          verts: new Float32Array([-1600, -1600, -30, 1600, -1600, -30, 1600, 1600, -30, -1600, 1600, -30]),
          faces: new Uint32Array([0, 1, 2, 0, 2, 3]),
          objects: [],
        })
      )
      assets.release()
      // 保持原光照、视角和落脚位置。给抛落的武器留出空间，横向取景两倍，纵向 1.25 倍。
      const c = document.createElement('canvas')
      const ctx = c.getContext('2d', { willReadFrequently: true })
      window.capture = ([key, kind]) => {
        const death = kind === 'death',
          portrait = kind === 'portrait'
        const w = death ? 640 : portrait ? 448 : 320,
          h = death ? 400 : w
        const cols = death ? 6 : portrait ? 1 : 20,
          rows = death ? 4 : portrait ? 1 : 3
        c.width = w * cols
        c.height = h * rows
        gpu.resize(w, h, 1)
        const sy = death ? 1.25 : 1
        const projection = new Float32Array([
          2 / 196 / (death ? 2 : 1),
          2 / 196 / sy,
          0,
          -0.48 / sy,
          1,
          0,
          Math.sin(0.46),
          Math.cos(0.46),
          240,
          0,
          0,
          2,
          0,
          0,
          -1,
          0,
        ])
        const model = gpu.models[key]
        if (!model.clips.death?.source.toLowerCase().startsWith('death')) throw Error(key + ' 缺少死亡序列')
        const size = Math.min(116 / model.size[2], 135 / Math.max(...model.size.slice(0, 2)))
        const enemy = ['nwld', 'nogr', 'ohun', 'nggr'].includes(key)
        const color = enemy ? [2.4, 0.13, 0.07] : [0.14, 0.6, 2.6]
        for (let i = 0; i < cols * rows; i++) {
          const clip = death ? 'death' : ['stand', 'walk', 'attack'][Math.floor(i / cols)]
          const seq = model.clips[clip]
          const angle = clip === 'stand' ? (key === 'hfoo' ? 1.92 : 0.87) : enemy ? 0.82 : -0.62
          // 最后一帧固定在最后一个骨骼采样点，不能插值回第一帧。
          const time = death
            ? (((seq.duration * (seq.samples - 1)) / seq.samples) * i) / 23
            : (seq.duration * (i % cols)) / cols
          gpu.drawMesh(key, 240, 0, -size * model.min[2], angle, size, color, 5, clip, time, 0)
          gpu.flush(projection)
          ctx.drawImage(surface, (i % cols) * w, Math.floor(i / cols) * h)
        }
        const data = ctx.getImageData(0, 0, c.width, c.height)
        for (let i = 0; i < data.data.length; i += 4)
          if (data.data[i] + data.data[i + 1] + data.data[i + 2] < 14) data.data[i + 3] = 0
        ctx.putImageData(data, 0, 0)
        return c.toDataURL().split(',')[1]
      }
    }, small)
    for (const key of keys.filter((key) => !selection.length || selection.includes(key))) {
      const unit = units.find((u) => u.id === key)
      const sound =
        sounds.clips[(deaths[key] || unit.voice) + 'death'] ||
        sounds.clips[unit.model.split('/').at(-1).replace('.mdx', 'death')]
      const data = Buffer.from(await (await get('sound/' + sound.files[0])).arrayBuffer())
      if (data.toString('ascii', 0, 4) !== 'fLaC') throw Error(sound.name)
      await writeFile(out + 'audio/' + key + '-death.flac', data)
      const px = small ? 128 : 176
      for (const [kind, suffix, width, height, quality] of [
        ['portrait', '', small ? 256 : 336, small ? 256 : 336, 95],
        ['moves', '-moves', px * 20, px * 3, 85],
        ['death', '-death', (small ? 192 : 256) * 6, (small ? 120 : 160) * 4, 89],
      ]) {
        if (process.argv.includes('--portraits') && kind !== 'portrait') continue
        if (process.argv.includes('--sheets') && kind === 'portrait') continue
        const png = await page.evaluate((input) => window.capture(input), [key, kind])
        await sharp(Buffer.from(png, 'base64'))
          .resize(width, height)
          .webp({ quality, alphaQuality: 93 })
          .toFile(folder + key + suffix + '.webp')
      }
      console.log(small ? 'classic' : 'hd', key, sound.name)
    }
    await page.close()
  }
} finally {
  await browser.close()
}
