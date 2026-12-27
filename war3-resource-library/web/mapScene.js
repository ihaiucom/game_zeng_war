import { Vector3 } from 'three'
import { resolveModel } from '../shared/catalog.js'
import { viewerResource } from './viewerResource.js'
import { at, clamp, rampLayer } from '../shared/terrain.js'
import { worldPos, ground, cellPos } from '../shared/placements.js'
import { unitSequence, buildingAnimations, buildingSounds } from './production.js'
import { updateVision, visibility, visible } from './vision.js'
import { soundtrack } from './sound.js'
import { tickRun } from './mapRuntime.js'
import { halfSize } from './economy.js'
import { flightPose } from './demo.js'
import { wellSurface, wellHeight } from './moonwell.js'
import { fadeRenderer } from './materials.js'
import { runOverlay } from './runOverlay.js'

export const colors = [
  '#f52524',
  '#4284ff',
  '#1fc6bd',
  '#b24edb',
  '#f9df1d',
  '#fc8a1a',
  '#62d141',
  '#ff8ecd',
  '#b6bbbe',
  '#92bdf9',
  '#22a883',
  '#bb784a',
  '#ff6451',
  '#676767',
  '#e0dbac',
  '#e4cf91',
]
// MDX samples the local rotation immediately before building each node's
// world matrix. Aim only this instance's turret, leaving the shared model,
// placement and authored tilt intact. Other bones inherit the result.
export function bindTurret(obj) {
  const index = obj.model.genericObjects.findIndex((bone) => /^bone_turret$/i.test(bone.name))
  if (index < 0) return
  const node = obj.nodes[index]
  const update = node.recalculateTransformation.bind(node)
  const aimed = new Float32Array(4)
  const turret = { yaw: null }
  node.recalculateTransformation = (instance) => {
    if (turret.yaw == null) return update(instance)
    const rotation = node.localRotation
    const [x, y, z, w] = rotation
    const half = turret.yaw / 2 - Math.atan2(z, w)
    const c = Math.cos(half),
      s = Math.sin(half)
    aimed[0] = c * x - s * y
    aimed[1] = c * y + s * x
    aimed[2] = c * z + s * w
    aimed[3] = c * w - s * z
    node.localRotation = aimed
    try {
      update(instance)
    } finally {
      node.localRotation = rotation
    }
  }
  return turret
}

// The classic selection scale is independent of the model scale. Keep the
// outline outside the footprint, even for buildings with undersized rings.
export function buildingSelectionRadius(w, id, scale) {
  const motion = w.movement?.units[id]
  const half = halfSize(w, id)
  const authored = motion?.selectionScale ? motion.selectionScale * 42 : 125
  return (
    Math.max(authored, half.x, half.y, (motion?.radius || 0) + 16) *
    Math.max(scale?.[0] || 1, scale?.[1] || 1)
  )
}
// Shoreline MDX emitters have local offsets relative to the middle of a terrain cell.
// A straight model starts on +X. The inner and outer corners start on NW and SE.
export function shores(m, water, x0, y0, size) {
  const result = []
  if (!water.shoreline) return result
  for (let y = y0; y < Math.min(y0 + size, m.height); y++)
    for (let x = x0; x < Math.min(x0 + size, m.width); x++) {
      if (![at(m, x, y), at(m, x + 1, y), at(m, x, y + 1), at(m, x + 1, y + 1)].some((p) => p.water)) continue
      const wet = []
      for (const [dx, dy] of [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
      ]) {
        const p = at(m, x + dx, y + dy),
          z = p.w + water.height
        if (z > rampLayer(m, x + dx, y + dy) - 2 + p.z && p.water) wet.push([dx * 2 - 1, dy * 2 - 1, z])
      }
      if (!wet.length || wet.length === 4) continue
      const sx = wet.reduce((s, p) => s + p[0], 0),
        sy = wet.reduce((s, p) => s + p[1], 0)
      const end = (dx, dy, kind, offset) => {
        const model = water.shoreline[kind]
        if (model)
          result.push({
            key: 'wave-' + x + '-' + y + '-' + dx + '-' + dy,
            model,
            shore: true,
            group: 'shore',
            ...worldPos(m, x + 0.5, y + 0.5),
            z: 128 * wet[0][2],
            angle: (Math.atan2(dy, dx) * 180) / Math.PI + offset,
          })
      }
      if (!sx && !sy) wet.forEach(([dx, dy]) => end(dx, dy, 1, -135))
      else if (wet.length === 2) end(sx, sy, 0, 0)
      else if (wet.length === 1) end(sx, sy, 1, -135)
      else end(sx, sy, 2, 45)
    }
  return result
}

function createMask(viewer, scene, m) {
  const { gl, webgl } = viewer
  const shader = webgl.createShader(
    'attribute vec3 pos;uniform mat4 vp;uniform vec2 center;void main(){gl_Position=vp*vec4(pos*128.+vec3(center,-1.),1.);}',
    'precision mediump float;void main(){gl_FragColor=vec4(0.);}'
  )
  const chunks = new Map()
  function chunk(key, g) {
    let rec = chunks.get(key)
    if (!rec) {
      rec = { v: gl.createBuffer(), i: gl.createBuffer() }
      chunks.set(key, rec)
    }
    const index = g.index.array
    gl.bindBuffer(gl.ARRAY_BUFFER, rec.v)
    gl.bufferData(gl.ARRAY_BUFFER, g.attributes.position.array, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rec.i)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW)
    rec.count = index.length
    rec.type = index.BYTES_PER_ELEMENT === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT
    rec.sphere = g.boundingSphere
  }
  function draw(camera) {
    shader.use()
    gl.uniformMatrix4fv(shader.uniforms.vp, false, scene.camera.viewProjectionMatrix)
    gl.uniform2fv(shader.uniforms.center, m.center)
    gl.enable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    gl.colorMask(false, false, false, false)
    for (const r of chunks.values()) {
      const c = r.sphere.center
      const v = c.clone().project(camera)
      if (Math.abs(v.x) > 2.6 || Math.abs(v.y) > 2.6) {
        const d = c.distanceTo(camera.position)
        if (d > r.sphere.radius * 4) continue
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, r.v)
      gl.vertexAttribPointer(shader.attribs.pos, 3, gl.FLOAT, false, 0, 0)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, r.i)
      gl.drawElements(gl.TRIANGLES, r.count, r.type, 0)
    }
    gl.colorMask(true, true, true, true)
  }
  return { chunk, draw }
}

export function objectLayer(w, canvas, shadow, hud) {
  const m = w.doc.terrain,
    db = w.db,
    water = w.water
  const { ModelViewer, handlers } = window.ModelViewer.viewer
  const viewer = new ModelViewer(canvas, { alpha: true, antialias: true, premultipliedAlpha: true })
  const scene = viewer.addScene(),
    gl = viewer.gl
  scene.alpha = true
  gl.blendFunc = (src, dst) => {
    // The preview blends into a transparent canvas above the terrain.
    // Preserve its coverage as well as its RGB, unlike additive particles.
    if (dst === gl.ONE_MINUS_CONSTANT_ALPHA) gl.blendFuncSeparate(src, dst, src, dst)
    else if (dst === gl.ONE_MINUS_SRC_ALPHA) gl.blendFuncSeparate(src, dst, gl.ONE, dst)
    else gl.blendFuncSeparate(src, dst, gl.ZERO, gl.ONE)
  }
  const resolve = (src, model = '') => viewerResource(db, src, model)
  viewer.on('error', (e) => {
    if (e.reason) console.warn('地图模型', e.src, e.reason.message)
  })
  viewer.addHandler(handlers.dds)
  viewer.addHandler(handlers.blp)
  if (!viewer.addHandler(handlers.mdx, (src) => resolve(src), true)) throw Error('地图模型加载失败')
  const floor = createMask(viewer, scene, m),
    ctx = hud.getContext('2d'),
    shade = shadow.getContext('2d')
  const waves = new Map(),
    instances = new Map(),
    loads = new Map(),
    v = new Vector3()
  const audio = soundtrack(db.mechanics.sounds)
  const mist = document.createElement('canvas')
  const mask = mist.getContext('2d')
  const soundState = { volume: 0.38, speed: 1, speech: true, previewVoice: true, playing: true }
  w.speak = (o, action) => {
    if (w.sound && o) soundState.sample = (w.row(o)?.voice || '') + action
  }
  w.effectSound = (key) => {
    if (w.sound) soundState.effectSound = key
  }
  let stopped = false,
    last = 0,
    report = 0,
    clock = 0,
    lastMini = -Infinity
  function drawMarkers(world) {
    const c = w.mini.getContext('2d')
    c.clearRect(0, 0, 256, 256)
    const fog = w.run?.fog && w.run.vision
    if (fog) {
      if (mist.width !== fog.width || mist.height !== fog.height) {
        mist.width = fog.width
        mist.height = fog.height
      }
      const image = mask.createImageData(fog.width, fog.height)
      for (let i = 0; i < fog.pixels.length; i++) image.data[4 * i + 3] = 255 - fog.pixels[i]
      mask.putImageData(image, 0, 0)
      c.save()
      c.translate(0, 256)
      c.scale(1, -1)
      c.drawImage(mist, 0, 0, 256, 256)
      c.restore()
    }
    for (const o of world) {
      if (o.dead || o.hidden || o.inside || !['units', 'items'].includes(o.group) || !visible(w.run, o))
        continue
      const [i, j] = cellPos(m, o),
        x = (i / m.width) * 256,
        y = 256 - (j / m.height) * 256
      const r = o.id === 'sloc' ? 6 : w.row(o)?.building ? 4 : 2.5
      c.fillStyle = o.group === 'items' ? '#ffdf77' : colors[o.player] || '#ddd'
      if (o.id !== 'sloc') c.fillRect(x - r, y - r, r * 2, r * 2)
      c.strokeStyle = w.selected.has(o.key) ? '#fff' : o.id === 'sloc' ? c.fillStyle : '#0009'
      c.lineWidth = w.selected.has(o.key) || o.id === 'sloc' ? 2 : 1
      c.strokeRect(x - r, y - r, r * 2, r * 2)
    }
  }
  function load(path) {
    if (!loads.has(path))
      loads.set(
        path,
        viewer.load(path, (src) => resolve(src, path)).catch(() => null)
      )
    return loads.get(path)
  }
  function instance(o, row, variant) {
    const path = o.mods?.model || o.model || variant?.model || row?.model
    let entry = instances.get(o.key)
    if (!entry || entry.path !== path || entry.texture !== row?.texture) {
      entry?.obj?.detach()
      entry = { path, texture: row?.texture }
      instances.set(o.key, entry)
      if (!path || !resolveModel(db.modelIndex, path)) {
        entry.failed = true
        return entry
      }
      const target = entry
      load(path)
        .then(async (model) => {
          if (typeof model?.addInstance !== 'function') {
            target.failed = true
            return
          }
          const skin = row?.texture ? await load(row.texture) : null
          if (stopped || instances.get(o.key) !== target) return
          const obj = (target.obj = model.addInstance())
          if (row?.building) target.turret = bindTurret(obj)
          // Keep foliage and other cutout layers opaque for their alpha test.
          // Only fade the preview instance, never the placed model sharing its mesh.
          if (o.key === 'ghost') {
            fadeRenderer(obj)
            target.fades = true
          }
          if (skin)
            model.textures.forEach((tex, i) => {
              if (tex.replaceableId === row.textureId) obj.setTexture(i, skin)
            })
          obj.setScene(scene)
        })
        .catch(() => {
          target.failed = true
        })
    }
    return entry
  }
  function position(o, row) {
    if (o.z != null) return o.z
    let h = ground(m, o)
    if (o.motion?.kind === 'float' || o.motion?.kind === 'amph') {
      const [x, y] = cellPos(m, o),
        tile = at(m, Math.round(x), Math.round(y))
      if (tile.water) h = Math.max(h, 128 * (tile.w + water.height))
    }
    let lift = o.mods?.grounded ? 25 : row?.stats?.moveheight || 0
    if (o.mods?.cyclone) lift += 180
    const air = o.effects?.find((e) => e.airTime)
    if (air && w.run) {
      const r = clamp((w.run.time - air.lift) / air.airTime, 0, 1)
      lift += 920 * r * (1 - r)
    }
    return h + (o.alt || 0) + lift
  }
  function screen(camera, x, y, z) {
    v.set((x - m.center[0]) / 128, (y - m.center[1]) / 128, z / 128).project(camera)
    return [((1 + v.x) * canvas.clientWidth) / 2, ((1 - v.y) * canvas.clientHeight) / 2, v.z]
  }
  function ellipse(c, x, y, r, k, fill, stroke) {
    c.beginPath()
    c.ellipse(x, y, r, Math.max(0.1, r * k), 0, 0, Math.PI * 2)
    if (fill) {
      c.fillStyle = fill
      c.fill()
    }
    if (stroke) {
      c.strokeStyle = stroke
      c.lineWidth = 2
      c.stroke()
    }
  }
  function draw(ts, camera, focus, width, height) {
    if (stopped) return
    const dt = last ? Math.min(0.125, (ts - last) / 1000) : 0
    last = ts
    const run = w.run,
      speed = run ? (run.paused ? 0 : run.speed) : 1
    if (run) tickRun(w, dt * speed)
    if (run?.fog) updateVision(run, w.display.night)
    w.view.vision(run?.fog ? run.vision : null)
    soundState.loops = new Set()
    if (run && ts - report > 130) {
      report = ts
      w.update()
    }
    const cw = canvas.clientWidth,
      ch = canvas.clientHeight
    if (!cw || !ch) return
    if (canvas.width !== width || canvas.height !== height) {
      for (const c of [canvas, shadow, hud]) {
        c.width = width
        c.height = height
      }
      scene.viewport.set([0, 0, width, height])
    }
    for (const c of [ctx, shade]) {
      c.setTransform(width / cw, 0, 0, height / ch, 0, 0)
      c.clearRect(0, 0, cw, ch)
    }
    const toWorld = (t) => [m.center[0] + t.x * 128, m.center[1] + t.y * 128, t.z * 128]
    scene.camera.perspective((camera.fov * Math.PI) / 180, camera.aspect, camera.near * 128, camera.far * 128)
    scene.camera.moveToAndFace(toWorld(camera.position), toWorld(focus), [0, 0, 1])
    scene.lightPosition.set([m.center[0] + focus.x * 128 - 1000, m.center[1] + focus.y * 128 - 800, 2600])
    const ratio = Math.max(0.22, (camera.position.z - focus.z) / camera.position.distanceTo(focus))
    const world = w.current(),
      keep = new Set(),
      hits = []
    if (w.mini && ts - lastMini >= 100) {
      drawMarkers(world)
      lastMini = ts
    }
    function show(o) {
      if (o.hidden || o.inside || (o.id === 'sloc' && run) || (o.fell != null && run.time - o.fell > 4))
        return
      const inSight = visible(run, o)
      if (!inSight && (o.group === 'units' || o.group === 'items' || o.shot || o.shore)) return
      const visibilityFactor = visibility(run, o) / 255
      const job = !o.dead && (o.site || o.queue?.[0])
      const construction = o.site || job?.type === 'upgrade'
      const pending = o.site && !o.site.started
      const row = job?.type === 'upgrade' ? db.unit.get(job.id) : w.row(o),
        variant = row?.variants?.[o.variation],
        selected = w.selected.has(o.key),
        ghost = o.key === 'ghost'
      const z = position(o, row),
        [x, y, depth] = screen(camera, o.x, o.y, z)
      if (depth < -1 || depth > 1 || x < -240 || x > cw + 240 || y < -150 || y > ch + 360) return
      if (construction && job && (job.active || job.type === 'upgrade') && w.sound) {
        const loop = buildingSounds(db.mechanics.sounds, row).loop
        if (loop) soundState.loops.add(loop)
      }
      const factor =
        ch /
        (2 *
          Math.tan((camera.fov * Math.PI) / 360) *
          v.set((o.x - m.center[0]) / 128, (o.y - m.center[1]) / 128, z / 128).distanceTo(camera.position) *
          128)
      const scale = (row?.scale || 1) * (1 + (o.mods?.growth || 0)),
        sz = (o.scale?.[0] || 1) * scale
      const deg = (o.angle * Math.PI) / 180
      let entry
      if (o.id !== 'sloc') {
        keep.add(o.key)
        entry = instance(o, row, variant)
        const obj = entry.obj
        if (obj) {
          obj.setLocation([o.x, o.y, z])
          obj.setRotation(o.rotation || [0, 0, Math.sin(deg / 2), Math.cos(deg / 2)])
          obj.setScale(o.scale ? o.scale.map((n) => n * scale) : [1, 1, 1])
          if (o.group === 'units') obj.setTeamColor(clamp(o.player, 0, 15))
          let mode = o.mode || (o.group === 'destructibles' && !o.life ? 'death' : 'stand')
          if (entry.turret) {
            const target = !o.dead && !construction && o.target
            entry.turret.yaw =
              target && !target.dead ? Math.atan2(target.y - o.y, target.x - o.x) - deg : null
          }
          if (entry.unit !== row?.id) entry.clips = row?.building ? buildingAnimations(obj.model, row) : null
          // Towers without a dedicated firing clip keep their current loop.
          // This includes training halls firing while production is in progress.
          if (entry.clips && mode === 'attack' && !entry.clips.attack) mode = 'stand'
          if (!o.dead && construction) mode = 'birth'
          else if (!o.dead && (job || o.workingUntil > run?.time) && mode === 'stand') mode = 'work'
          if (o.mods?.spin) mode = 'spin'
          if (o.cast?.phase === 'channel') mode = 'channel'
          const swing = entry.clips && (mode === 'stand' || mode === 'work') ? 0 : o.swing
          const carrying = o.cargo?.type === 'gold' ? 'gold' : o.cargo?.type === 'wood' ? 'lumber' : ''
          if (
            entry.mode !== mode ||
            entry.carrying !== carrying ||
            entry.unit !== row?.id ||
            swing !== entry.swing ||
            (o.shore && obj.sequenceEnded)
          ) {
            const seq = obj.model.sequences
            let index = seq.indexOf(entry.clips?.[mode] || unitSequence(obj.model, row, mode))
            if (carrying && ['walk', 'stand', 'work'].includes(mode)) {
              const carried = seq.findIndex(
                (s) => s.name.toLowerCase().includes(carrying) && s.name.toLowerCase().includes(mode)
              )
              if (carried >= 0) index = carried
            }
            if (mode === 'channel' || mode === 'spin')
              index = seq.findIndex((s) => s.name.toLowerCase().includes(mode))
            if (index < 0 && ['spell', 'channel', 'spin'].includes(mode))
              index = entry.clips
                ? seq.indexOf(entry.clips.attack || entry.clips.stand)
                : seq.findIndex((s) => /spell|attack/i.test(s.name))
            if (mode === 'death') index = seq.findIndex((s) => /^death/i.test(s.name))
            if (o.shot && mode === 'death' && index < 0) {
              obj.hide()
              return
            }
            if (o.shore && seq.length > 1) index = Math.random() < 0.085 ? 1 : 0
            if (index < 0) index = seq.findIndex((s) => /^stand|^birth/i.test(s.name))
            obj.setSequence(index < 0 && seq.length ? 0 : index)
            obj.setSequenceLoopMode(
              ['stand', 'walk', 'spin', 'channel', 'work'].includes(mode) ||
                (o.job && mode === 'attack') ||
                o.shore
                ? 2
                : 1
            )
            if (o.shore && entry.mode == null && seq[index]) {
              const [a, b] = seq[index].interval
              obj.frame = a + Math.random() * (b - a)
            }
            entry.mode = mode
            entry.unit = row?.id
            entry.carrying = carrying
            entry.swing = swing
          }
          if (job && construction && obj.sequence >= 0) {
            const [from, to] = obj.model.sequences[obj.sequence].interval
            obj.frame = from + Math.max(0.025, job.elapsed / job.seconds) * (to - from) - dt * speed * 1000
            obj.forced = true
          }
          const tint = pending
            ? [139, 124, 255]
            : o.invalid
              ? [255, 82, 72]
              : o.illusion
                ? [125, 163, 255]
                : o.mods?.poison
                  ? [130, 255, 120]
                  : variant?.tint || row?.tint || [255, 255, 255]
          if ((pending || o.mods?.invisible || o.mods?.ethereal) && !entry.fades) {
            fadeRenderer(obj)
            entry.fades = true
          }
          const hit = o.hit > run?.time,
            light = w.display.night && !o.shore ? 0.65 : 1
          obj.setVertexColor([
            hit && inSight ? 1 : (tint[0] / 255) * light * visibilityFactor,
            hit && inSight ? 0.4 : (tint[1] / 255) * light * visibilityFactor,
            hit && inSight ? 0.36 : (tint[2] / 255) * (w.display.night ? 0.88 : 1) * visibilityFactor,
            pending ? 0.62 : ghost ? 0.6 : o.mods?.invisible ? 0.3 : o.mods?.ethereal ? 0.55 : 1,
          ])
        }
      }
      if (o.shore || o.shot || !inSight) return
      const fallback = o.id === 'sloc' || entry?.failed
      const rad = clamp(
        (row?.building ? 125 : o.group === 'items' ? 34 : o.group === 'units' ? 49 : 58) * sz * factor,
        6,
        cw / 3
      )
      const modelHeight = clamp((entry?.obj?.getBounds()?.r || 80) * 1.25, 36, 320)
      const lift = clamp(
        (row?.building ? 195 : o.group === 'items' ? 46 : o.id === 'sloc' ? 18 : modelHeight) *
          factor *
          sz *
          (1.55 - ratio),
        9,
        240
      )
      const groundZ = ground(m, o) + 1
      const [, base] = screen(camera, o.x, o.y, groundZ)
      if (!ghost && !o.dead)
        hits.push({ key: o.key, x, y, top: y - lift, r: Math.max(11, rad), depth, start: o.id === 'sloc' })
      if (!o.dead) {
        const col = colors[o.player] || colors[0]
        if (o.group === 'units' || selected || ghost || o.group === 'items')
          ellipse(shade, x, base, rad, ratio, '#050a0c58', null)
        const outlined = selected || ghost || o.id === 'sloc'
        if (outlined || (run?.hover === o && !run.aim && o.group !== 'doodads')) {
          const color = outlined
            ? ghost
              ? '#ffe09b'
              : o.id === 'sloc'
                ? col
                : '#66ff82'
            : o.player === 0
              ? '#9be8aa'
              : o.player < 15 && o.group === 'units'
                ? '#ff8a79'
                : '#ffde83'
          let handleDistance = (rad + 15) / factor
          if (row?.building) {
            // Project the world-space circle onto the ground, leaving hit tests,
            // shadow size and health bars independent of the selection graphic.
            const r = Math.max(8 / factor, buildingSelectionRadius(w, row.id, o.scale))
            handleDistance = r + 12 / factor
            shade.beginPath()
            for (let i = 0; i < 64; i++) {
              const angle = (i * Math.PI) / 32
              const [px, py] = screen(camera, o.x + r * Math.cos(angle), o.y + r * Math.sin(angle), groundZ)
              shade.lineTo(px, py)
            }
            shade.closePath()
            shade.lineWidth = 4
            shade.strokeStyle = '#08160e99'
            shade.stroke()
            shade.lineWidth = 2
            shade.strokeStyle = color
            shade.stroke()
          } else ellipse(shade, x, base, rad + (outlined ? 3 : 2), ratio, null, color)
          if (!run && !ghost && selected) {
            const [rx, ry] = screen(
              camera,
              o.x + Math.cos(deg) * handleDistance,
              o.y + Math.sin(deg) * handleDistance,
              groundZ
            )
            ellipse(ctx, rx, ry, 5, 1, '#ffda88', '#503914')
            hits.at(-1).handle = [rx, ry]
          }
        }
        if (fallback) {
          ctx.fillStyle = '#0f151bd9'
          ctx.fillRect(x - 22, y - 21, 44, 20)
          ctx.fillStyle = o.id === 'sloc' ? col : '#ffe2a4'
          ctx.textAlign = 'center'
          ctx.font = 'bold 12px sans-serif'
          ctx.fillText(o.id === 'sloc' ? 'P' + (o.player + 1) : o.id, x, y - 7)
        } else if (o.group === 'units' && !ghost && !pending && (run || selected)) {
          const len = clamp(rad * 1.9, run && !row?.building ? 24 : 30, 86)
          ctx.fillStyle = '#101319'
          ctx.fillRect(x - len / 2 - 1, y - lift - 9, len + 2, 7)
          ctx.fillStyle = col
          ctx.fillRect(
            x - len / 2,
            y - lift - 8,
            len * (run ? o.hp / o.max : o.life < 0 ? 1 : o.life / 100),
            5
          )
          if (run && o.maximumMana) {
            ctx.fillStyle = '#132234'
            ctx.fillRect(x - len / 2, y - lift - 2, len, 3)
            ctx.fillStyle = '#65a5ff'
            ctx.fillRect(x - len / 2, y - lift - 2, (len * o.mana) / o.maximumMana, 3)
          }
          if (job) {
            ctx.fillStyle = '#111820'
            ctx.fillRect(x - len / 2 - 1, y - lift - 16, len + 2, 6)
            ctx.fillStyle = o.site && !o.site.active ? '#e78b67' : '#ffcd74'
            ctx.fillRect(x - len / 2, y - lift - 15, (len * job.elapsed) / job.seconds, 4)
          }
        }
      }
    }
    for (const o of world) {
      show(o)
      if (!o.dead && !o.site && (o.id === 'emow' || o.id === 'ncmw')) {
        const row = w.row(o),
          level = db.skill.get('Ambt').levels[0],
          model = wellSurface(row, level)?.file
        const ratio = o.mana < 0 ? 1 : o.mana / (row.stats.manan || 300)
        if (model && ratio > 0)
          show({
            key: 'water' + o.key,
            model,
            shot: true,
            x: o.x,
            y: o.y,
            z: position(o, row) + wellHeight(level, ratio) * o.scale[2],
            angle: o.angle,
            scale: o.scale,
          })
      }
    }
    if (w.ghost && !run) show(w.ghost)
    if (w.display.water && w.display.waves) for (const list of waves.values()) for (const o of list) show(o)
    if (run)
      for (const s of run.shots) {
        const a = s.from,
          b = s.target,
          u = s.instant ? 1 : clamp((run.time - s.start) / (s.end - s.start), 0, 1)
        const dest = s.dest || b,
          dx = dest.x - s.x,
          dy = dest.y - s.y,
          distance = Math.hypot(dx, dy)
        const z1 = (s.originZ ??= position(a, a.row) + (a.row.launch?.[2] ?? 65))
        const z2 = position({ ...b, x: dest.x, y: dest.y }, b.row) + (s.ground ? 0 : (b.row?.impactZ ?? 50))
        const {
          pos: [x, y, z],
          rotation,
        } = flightPose({ from: [s.x, s.y, z1], to: [dest.x, dest.y, z2], distance, arc: s.arc * distance }, u)
        show({
          key: s.key,
          shot: true,
          mode: s.instant ? 'birth' : s.done ? 'death' : 'stand',
          model: s.model,
          x,
          y,
          z,
          rotation: s.done ? [0, 0, 0, 1] : rotation,
        })
      }
    if (run) runOverlay(w, ctx, screen.bind(null, camera), position, show)
    w.hits = hits
    if (run && w.pointer && w.pos) {
      const hit = w.hit(w.pointer)
      run.hover = hit ? world.find((o) => o.key === hit.key) : null
    }
    if (w.box) {
      const { x, y, dx, dy } = w.box
      ctx.fillStyle = '#6bf5a51d'
      ctx.strokeStyle = '#91efb3'
      ctx.fillRect(x, y, dx, dy)
      ctx.strokeRect(x, y, dx, dy)
    }
    if (w.marker && ts - w.marker.t < 700) {
      const o = w.marker,
        [x, y] = screen(camera, o.x, o.y, ground(m, o))
      ellipse(ctx, x, y, 5 + (ts - o.t) / 35, ratio, null, '#84f686')
    }
    for (const [key, r] of instances)
      if (!keep.has(key)) {
        r.obj?.detach()
        instances.delete(key)
      }
    if (!keep.size && !w.hadObjects) return
    w.hadObjects = !!keep.size
    viewer.update(Math.max(0.0001, dt * 1000 * speed))
    clock += dt * speed
    Object.assign(soundState, { playing: !!run && !!speed, volume: w.sound ? 0.38 : 0, speed: speed || 1 })
    audio.tick(run ? scene.instances : [], clock, soundState, false)
    gl.viewport(0, 0, width, height)
    gl.scissor(0, 0, width, height)
    gl.depthMask(true)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    floor.draw(camera)
    viewer.render()
  }
  return {
    chunk(key, x, y, n, g) {
      floor.chunk(key, g)
      waves.set(key, shores(m, water, x, y, n))
    },
    draw,
    dispose() {
      stopped = true
      audio.stop()
      scene.clear()
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
