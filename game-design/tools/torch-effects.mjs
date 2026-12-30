// 只提取原始三角网格、静态材质、骨骼关键帧和粒子参数。预览器只求动画矩阵，不渲染画面。
import { anchors } from './torch-anchors.mjs'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { writeFile } from 'node:fs/promises'
import {
  indexFiles,
  resolveModel,
  endpoint,
  resolveTexture,
} from '../../war3-resource-library/shared/catalog.js'
import { base, effects, files, read, table, lib, missiles, spell } from './torch-sources.mjs'
const Model = lib('mdx-m3-viewer/dist/cjs/parsers/mdlx/model.js').default
const models = indexFiles(files)

const { chromium } = createRequire(import.meta.url)('playwright')
const sharp = lib('sharp')
const textures = indexFiles(await table('textures')),
  layers = [],
  sprites = [],
  fx = {}
async function addTexture(path, file) {
  const row = resolveTexture(textures, path, false, file)
  if (!row) throw Error(file + ' ' + path)
  if (!layers.includes(row.file)) {
    const data = await (await read(endpoint('png', row.file))).arrayBuffer()
    const body = await sharp(Buffer.from(data))
      .resize(128, 128, { fit: 'fill' })
      .webp({ quality: 94 })
      .toBuffer()
    layers.push(row.file)
    sprites.push(body.toString('base64'))
  }
  return layers.indexOf(row.file)
}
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
    const db = {
      modelIndex: Atlas.indexFiles(await (await fetch('/table/models')).json()),
      textureIndex: Atlas.indexFiles(await (await fetch('/table/textures')).json()),
    }
    const { ModelViewer, handlers } = window.ModelViewer.viewer
    const canvas = document.createElement('canvas')

    const viewer = new ModelViewer(canvas, { alpha: true })
    const scene = viewer.addScene()
    viewer.addHandler(handlers.dds)
    viewer.addHandler(handlers.blp)
    viewer.addHandler(handlers.mdx, (src) => Atlas.viewerResource(db, src), true)

    window.sample = async ([name, file, clip, span, start, duration]) => {
      const model = await viewer.load(file, (src) => Atlas.viewerResource(db, src, file))
      await viewer.whenAllLoaded()
      const sequence = model.sequences.findIndex((s) => s.name.toLowerCase() === clip)
      if (sequence < 0) throw Error(name + ' 找不到动作 ' + clip)
      const actor = model.addInstance()
      actor.setScene(scene)
      actor.setSequence(sequence)
      actor.setSequenceLoopMode(clip === 'stand' ? 2 : 1)
      scene.camera.ortho(-1500, 1500, -1500, 1500, 1, 4500)
      scene.camera.moveToAndFace([0, -1200, 690], [0, 0, 0], [0, 0, 1])
      let clock = 0
      // 从实际发射器记录每次出生的初始条件。位移、重力、寿命和混合都留到游戏中计算。
      let seed = 29031
      const random = Math.random
      Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      const emit = actor.particleEmitters2.map((emitter) => {
        const e = emitter.emitterObject
        const events = []
        const emitObject = emitter.emitObject.bind(emitter)
        emitter.emitObject = (kind) => {
          const o = emitObject(kind)
          events.push([clock / 1000, kind, ...o.location, ...o.velocity, o.gravity, o.facing, o.scale[0]])
          return o
        }
        return {
          events,
          life: e.lifeSpan,
          xy: !!e.xYQuad,
          tail: e.tailLength,
          mid: e.timeMiddle,
          cols: e.columns,
          rows: e.rows,
          colors: e.colors.map((c) => [...c]),
          size: [...e.scaling],
          cells: e.intervals.map((c) => [...c]),
          mode: e.filterMode,
          space: e.modelSpace ? e.index : -1,
        }
      })
      const ribbons = actor.ribbonEmitters.map((emitter) => {
        const e = emitter.emitterObject
        const events = []
        const emitObject = emitter.emitObject.bind(emitter)
        emitter.emitObject = () => {
          const o = emitObject()
          o.update(0)
          events.push([clock / 1000, ...o.vertices, ...o.color])
          return o
        }
        return { events, life: e.lifeSpan, mode: e.layer.filterMode }
      })
      const keys = [],
        n = Math.max(10, Math.ceil(duration / 45))
      for (let j = 0; j <= n; j++) {
        const time = Math.max(1, start + (duration * j) / n)
        while (clock < time) {
          const step = Math.min(20, time - clock)
          clock += step
          viewer.update(step)
        }
        const count = Math.max(model.bones.length, ...emit.map((e) => e.space + 1))
        const mats = Array.from(actor.worldMatrices.slice(0, count * 16))
        const colors = actor.geosetColors.map((c, i) => {
          const batch = model.batches.find((b) => b.geoset.index === i)
          const layer = batch.layer.index
          return [c[2], c[1], c[0], c[3] * actor.layerAlphas[layer], ...actor.uvAnims[layer]]
        })
        keys.push({ mats, colors })
      }
      actor.detach()
      scene.clearEmittedObjects()
      Math.random = random
      return { keys, emit, ribbons }
    }
  })
  // 剑刃风暴的风壁和刃光属于剑圣的旋转动作。只保留此动作额外显示的网格。
  const extra = [
    ['impaleMiss', spell('AUim', 'impalemisstarget'), 'birth', 330, 0, 1400],
    ['impaleStun', spell('AUim', 'stormbolttarget'), 'stand', 190, 0, 2367],
    ['impaleStart', spell('AUim', 'stormbolttarget'), 'birth', 190, 0, 434],
    ['dust', 'objects/spawnmodels/undead/impaletargetdust/impaletargetdust.mdx', 'birth', 300, 0, 2100],
    ['spin', 'units/orc/heroblademaster/heroblademaster.mdx', 'attack walk stand spin', 260, 0, 433],
    ['venom', effects.find(([key]) => key === 'poison')[1], 'stand', 230, 600, 600],
    ...['rageL', 'rageR'].map((key) => [
      key + 'Start',
      effects.find(([k]) => k === key)[1],
      'birth',
      160,
      0,
      333,
    ]),
  ]
  for (const row of [...effects, ...extra]) {
    const [name, path, clip, span] = row
    const file = resolveModel(models, path).file
    const m = new Model()
    m.load(await (await read(endpoint('model', file))).arrayBuffer())
    const geo = []
    const parts = name === 'spin' ? [6, 7, 8] : m.geosets.map((_, i) => i)
    for (const index of parts) {
      const g = m.geosets[index]
      const l = m.materials[g.materialId].layers.find((v) => m.textures[v.textureId].path)
      const id = await addTexture(
        l ? m.textures[l.textureId].path : 'ReplaceableTextures/TeamGlow/TeamGlow05.blp',
        file
      )
      let i = 0
      const joints = Array.from(g.matrixGroups, (n) => Array.from(g.matrixIndices.subarray(i, (i += n))))
      geo.push({
        id,
        mode: l?.filterMode ?? 3,
        p: [...g.vertices],
        uv: [...g.uvSets[0]],
        indices: [...g.faces],
        group: [...g.vertexGroups],
        joints,
      })
    }
    const { keys, emit, ribbons } = await page.evaluate((row) => window.sample(row), row)
    if (name === 'spin') {
      const joints = [
        ...new Set(
          geo.flatMap((g) => g.joints.flat()).concat(emit.filter((e) => e.space >= 0).map((e) => e.space))
        ),
      ]
      for (const g of geo) g.joints = g.joints.map((group) => group.map((i) => joints.indexOf(i)))
      for (const e of emit) if (e.space >= 0) e.space = joints.indexOf(e.space)
      for (const key of keys) {
        key.mats = joints.flatMap((i) => key.mats.slice(i * 16, i * 16 + 16))
        key.colors = parts.map((i) => key.colors[i])
      }
    }
    for (const [i, e] of emit.entries())
      e.id = await addTexture(m.textures[m.particleEmitters2[i].textureId].path, file)
    for (const [i, e] of ribbons.entries()) {
      const layer = m.materials[m.ribbonEmitters[i].materialId].layers[0]
      e.id = await addTexture(m.textures[layer.textureId].path, file)
    }
    fx[name] = { file, span, clip, keys, geo, emit, ribbons, start: row[4] / 1000, duration: row[5] / 1000 }
    console.log(
      name,
      geo.length,
      'particles',
      emit.map((e) => e.events.length).join('/'),
      'ribbons',
      ribbons.map((e) => e.events.length).join('/')
    )
  }
  const { lightning } = await table('mechanics')
  for (const key of ['CLPB', 'HWPB']) {
    const def = lightning[key]
    fx[key] = { ...def, id: await addTexture(def.texture, '') }
  }
  const data = JSON.stringify(
    { fx, files: layers, textures: sprites, missiles, ...(await anchors()) },
    (_, v) => (typeof v === 'number' ? Math.round(v * 10000) / 10000 : v)
  )
  await writeFile(
    new URL('../torch/art/mesh/effects.js', import.meta.url),
    'const effectAssets=' + data + '\n'
  )
  console.log(layers.length, 'textures', Math.round(data.length / 1024), 'KB')
} finally {
  await browser.close()
}
