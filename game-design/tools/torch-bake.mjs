// 开发期导出。先启动本地 War Atlas，运行时只读取样稿自身的文件。
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
import { base, read, table, lib, effects } from './torch-sources.mjs'
const sharp = lib('sharp')
const out = fileURLToPath(new URL('../torch/art/', import.meta.url))
const filter = process.argv.slice(2)
const wanted = (name) => !filter.length || filter.includes(name)
async function visual() {
  await mkdir(out + 'fx', { recursive: true })
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
  })
  try {
    const page = await browser.newPage()
    await page.route(base + '/bake', (r) =>
      r.fulfill({ contentType: 'text/html', body: '<script src="/viewer.js"></script>' })
    )
    await page.goto(base + '/bake')
    const script = lib('esbuild').buildSync({
      stdin: {
        contents:
          "export {indexFiles} from './shared/catalog.js';export {viewerResource} from './web/viewerResource.js';",
        resolveDir: fileURLToPath(new URL('../../war3-resource-library/', import.meta.url)),
      },
      bundle: true,
      write: false,
      format: 'iife',
      globalName: 'Atlas',
    })
    await page.addScriptTag({ content: script.outputFiles[0].text })
    page.on('console', (m) => {
      if (m.type() === 'warning' && !m.text().includes('GPU stall')) console.log(m.text().slice(0, 180))
    })
    await page.evaluate(async () => {
      const size = 208,
        cols = 5,
        rows = 4
      const db = {
        modelIndex: Atlas.indexFiles(await (await fetch('/table/models')).json()),
        textureIndex: Atlas.indexFiles(await (await fetch('/table/textures')).json()),
      }
      const { ModelViewer, handlers } = window.ModelViewer.viewer
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const viewer = new ModelViewer(canvas, { alpha: true, antialias: true, premultipliedAlpha: true })
      const scene = viewer.addScene(),
        gl = viewer.gl
      scene.alpha = true
      scene.viewport.set([0, 0, size, size])
      scene.lightPosition.set([-250, 450, 420])
      gl.blendFunc = (src, dst) =>
        gl.blendFuncSeparate(
          src,
          dst,
          dst === gl.ONE_MINUS_SRC_ALPHA ? gl.ONE : gl.ZERO,
          dst === gl.ONE_MINUS_SRC_ALPHA ? dst : gl.ONE
        )
      viewer.on('error', (e) => console.warn(e.error, e.src))
      viewer.addHandler(handlers.dds)
      viewer.addHandler(handlers.blp)
      viewer.addHandler(handlers.mdx, (src) => Atlas.viewerResource(db, src), true)
      const sheet = document.createElement('canvas')
      sheet.width = size * cols
      sheet.height = size * rows
      const ctx = sheet.getContext('2d'),
        raw = new Uint8Array(size * size * 4)
      window.capture = async ([name, file, clip, span, start, duration, z, speed]) => {
        const m = await viewer.load(file, (src) => Atlas.viewerResource(db, src, file))
        await viewer.whenAllLoaded()
        const sequence = m.sequences.findIndex((s) => s.name.toLowerCase() === clip)
        if (sequence < 0) throw Error(file + ' sequences ' + m.sequences.map((s) => s.name))
        scene.clearEmittedObjects()
        const actor = m.addInstance()
        if (name === 'guard') actor.setRotation([0, 0, -Math.SQRT1_2, Math.SQRT1_2])
        actor.setScene(scene)
        actor.setSequence(sequence)
        actor.setSequenceLoopMode(speed || clip === 'stand' ? 2 : 1)
        const h = span / 2
        scene.camera.ortho(-h, h, -h, h, 1, 4000)
        let clock = 0,
          peak = 0
        for (let i = 0; i < cols * rows; i++) {
          const time = start + (duration * (i + 0.4)) / (cols * rows)
          while (clock < time) {
            const step = Math.min(20, time - clock)
            clock += step
            const x = speed ? (clock * speed) / 1000 : 0
            actor.setLocation([x, 0, 0])
            const focus = x - (speed ? span * 0.12 : 0)
            scene.camera.moveToAndFace([focus, -1200, z + 780], [focus, 0, z], [0, 0, 1])
            viewer.update(step)
          }
          gl.depthMask(true)
          gl.clearColor(0, 0, 0, 0)
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
          viewer.render()
          gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, raw)
          const frame = ctx.createImageData(size, size)
          let count = 0
          for (let j = 0; j < raw.length; j += 4) {
            const a = Math.max(raw[j], raw[j + 1], raw[j + 2], raw[j + 3])
            if (a < 5) continue
            const k = (size - 1 - Math.floor(j / 4 / size)) * 4 * size + (j % (size * 4))
            for (let c = 0; c < 3; c++) frame.data[k + c] = (raw[j + c] * 255) / a
            frame.data[k + 3] = a
            count++
          }
          peak = Math.max(peak, count)
          ctx.putImageData(frame, (i % cols) * size, Math.floor(i / cols) * size)
        }
        scene.removeInstance(actor)
        if (!peak) throw Error('Empty ' + name)
        return { peak, png: sheet.toDataURL().split(',')[1] }
      }
    })
    for (const row of effects.filter(([key]) => wanted(key))) {
      try {
        const { peak, png } = await page.evaluate((row) => window.capture(row), row)
        const px = row[7] ? 96 : 160
        await sharp(Buffer.from(png, 'base64'))
          .resize(px * 5, px * 4)
          .webp({ quality: 91, alphaQuality: 96 })
          .toFile(out + 'fx/' + row[0] + '.webp')
        console.log(row[0], peak)
      } catch (err) {
        console.error(err.message.slice(0, 250))
        process.exitCode = 1
      }
    }
  } finally {
    await browser.close()
  }
}
async function sounds() {
  const { sounds, lightning } = await table('mechanics')
  await mkdir(out + 'audio', { recursive: true })
  const skillAudio = [
    'thunderclap',
    'feedback',
    'ensnare',
    'berserkerrage',
    'spiritlink',
    'healingwardbirth',
    'healingwavetarget',
    'stoneformmorph1',
    'web',
    'unholyfrenzy',
    'curse',
    'sleep',
    'impalecast',
    'taunt',
    'faeriefire',
    'rejuvenation',
    'immolationtarget',
    'fanofknives',
    'frostarmor',
    'manaburn',
    'tranquility',
    'slowcaster',
  ]
  for (const key of [
    'riflemanattack1',
    'sorceressmissilelaunch',
    'priestmissilelaunch',
    'fireballlaunch',
    'fireball',
    'farseermissile',
    'arrowlaunch',
    'arrowhit',
    'poisonarrowhit',
    'huntermissilelaunch',
    'huntermissilehit',
    'metalmediumsliceflesh',
    'woodmediumbashflesh',
    'rockheavybashmetal',
    'metalmediumchopflesh',
    'defend',
    'heal',
    'holybolt',
    'lightningbolt',
    'warstomp',
    ...skillAudio,
    'levelup',
    'divineshield',
    'bloodlust',
    'deathcoil',
    'starfalltarget',
    'whirlwind',
    'tranquilitytarget',
    'stormbolt',
    'frostnova',
    'receivegold',
    'priestmissilehit',
    'blizzardwave',
    'flamestrike',
  ]) {
    if (filter.includes('skill-audio') && !skillAudio.includes(key)) continue
    const clip = sounds.clips[key]
    const response = await read('/sound/' + clip.files[0])
    const data = Buffer.from(await response.arrayBuffer())
    if (data.toString('ascii', 0, 4) !== 'fLaC') throw Error(key)
    await writeFile(out + 'audio/' + key + '.flac', data)
  }
  if (filter.includes('skill-audio')) return
  for (const key of ['click', 'build', 'win', 'lose']) {
    const { copyFile } = await import('node:fs/promises')
    await copyFile(
      new URL('../../game/assets/' + key + '.flac', import.meta.url),
      out + 'audio/' + key + '.flac'
    )
  }
  await mkdir(out + 'fx', { recursive: true })
  for (const id of ['HWPB', 'CLPB']) {
    const file = lightning[id].texture.replace('.blp', '.dds')
    const png = await read('/png/' + file)
    // 原始闪电纹理在 3D 场景做加法混合。透明 Canvas 之下还有 DOM，需先将黑底转换为透明度。
    const { data, info } = await sharp(Buffer.from(await png.arrayBuffer()))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    for (let i = 0; i < data.length; i += 4) {
      const light = Math.max(data[i], data[i + 1], data[i + 2])
      if (light > 0) for (let c = 0; c < 3; c++) data[i + c] = Math.round((data[i + c] * 255) / light)
      data[i + 3] = Math.round((data[i + 3] * light) / 255)
    }
    await sharp(data, { raw: info })
      .webp({ lossless: true })
      .toFile(out + 'fx/' + id + '.webp')
  }
}
if (wanted('sound') || wanted('skill-audio')) await sounds()
if (effects.some(([key]) => wanted(key))) await visual()
