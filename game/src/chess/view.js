import { gameById } from '../platform/catalog.js'
import { compact, loadAssets } from '../view/3d/loading.js'
import { glRenderer } from '../view/3d/webgl.js'
import { groundFragment, landscape, mobilePost } from './board.js'
import { field, roster, wild } from './data.js'
import { distance, monsters } from './battle.js'
import { camera } from './camera.js'

const blue = [0.1, 0.84, 1.62],
  red = [1.94, 0.22, 0.1],
  gold = [2.6, 1.46, 0.25],
  green = [0.2, 2.1, 0.82]
const ember = [2.2, 0.52, 0.065]
const atlas = new Image()
atlas.src = './assets/chess.webp'
const stone = new Image()
stone.src = './assets/chessfield.webp'
const xy = (pos) => [((pos % 8) - 3.5) * 80, ((pos >> 3) - 3.5) * 80]
const mirror = (pos, flip) => (flip ? 63 - pos : pos)
const points = Array.from({ length: 64 }, (_, pos) => xy(pos))
const corners = [[-37, -37], [37, -37], [37, 37], [-37, 37]]

// Cache projected paths until the cursor changes cells or the camera moves.
function flatPreview(cam, cell, range) {
  const area = new Path2D()
  const target = new Path2D()
  for (let i = 0; i < points.length; i++) {
    if (distance(cell, i) > range) continue
    const path = i === cell ? target : area
    const [x, y] = points[i]
    for (const [j, [dx, dy]] of corners.entries()) {
      const p = cam.project(x + dx, y + dy)
      if (j === 0) path.moveTo(p.x, p.y)
      else path.lineTo(p.x, p.y)
    }
    path.closePath()
  }
  return { cell, range, area, target }
}

export async function loadView(light, sound) {
  const small = light || compact()
  let assets, gpu
  const canvas = document.querySelector('#scene')
  await stone.decode().catch(() => {})
  try {
    if (new URLSearchParams(location.search).get('renderer') !== '2d') {
      assets = await loadAssets(small, gameById('chess').bundles)
      gpu = await glRenderer(
        {
          stone,
          models: assets.pack.models,
          perspective: true,
          groundFragment,
          shadowSize: small ? 768 : 1536,
          postFragment: small ? mobilePost : undefined,
          skipBloom: small,
        },
        canvas,
        assets,
        landscape
      )
    }
  } catch (e) {
    console.warn('3D 棋盘启动失败，使用图标棋盘', e)
  } finally {
    assets?.release()
  }
  canvas.hidden = !gpu
  return new Board(gpu, small, sound)
}
class Board {
  constructor(gpu, small, sound) {
    this.gpu = gpu
    this.small = small
    this.sound = sound
    this.name = gpu ? 'WebGL 2 · ' + (small ? '经典' : '高清') : '2D 兼容'
    this.overlay = document.querySelector('#overlay')
    this.g = this.overlay.getContext('2d')
    this.pitch = 36
    try {
      this.pitch = Math.max(29, Math.min(48, Number(localStorage.getItem('chess.pitch')) || 36))
    } catch {}
    this.params = new Float32Array(16)
    this.fx = []
    this.ratio = Math.min(devicePixelRatio, small ? 1.35 : 1.8)
    this.start = 0
    this.resizeObserver = new ResizeObserver(() => {
      this.dirty = true
    })
    this.resizeObserver.observe(this.overlay)
    this.resizeObserver.observe(this.overlay.parentElement)
    this.dirty = true
  }
  dispose() {
    this.resizeObserver.disconnect()
    this.gpu?.dispose()
  }
  resize() {
    const canvasBox = this.overlay.getBoundingClientRect()
    const { width: w, height: h } = canvasBox
    if (w < 5 || h < 5) return
    this.dirty = false
    this.w = w
    this.h = h
    const dpr = Math.min(2, devicePixelRatio)
    this.overlay.width = Math.round(w * dpr)
    this.overlay.height = Math.round(h * dpr)
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.gpu?.resize(w, h, this.ratio)
    const rect = this.overlay.parentElement.getBoundingClientRect()
    const cam = (this.cam = camera(
      {
        left: rect.left - canvasBox.left,
        top: rect.top - canvasBox.top,
        width: rect.width,
        height: rect.height,
      },
      this.pitch
    ))
    const { cx, cy, k, sp, cp, inverse } = cam
    this.k = k
    this.params.set([
      (2 * k) / w,
      (2 * k) / h,
      (2 * cx) / w - 1,
      1 - (2 * cy) / h,
      1,
      0,
      sp,
      cp,
      0,
      0,
      0,
      k,
      inverse,
      0,
      -1,
      0,
    ])
    if (!this.gpu) {
      this.preview = null
      this.flat = document.createElement('canvas')
      this.flat.width = w
      this.flat.height = h
      const g = this.flat.getContext('2d')
      g.fillStyle = '#142d33'
      g.fillRect(0, 0, w, h)
      for (let j = 0; j < h; j++) {
        const { y } = cam.ground(cx, j)
        if (Math.abs(y) > 329) continue
        const dx = cam.project(329, y).x - cx
        if (stone.naturalWidth) g.drawImage(stone, 407, 476 + y * 1.074, 722, 2, cx - dx, j, dx * 2, 1)
      }
    }
  }
  cell(x, y, pick = false) {
    if (!this.cam) return -1
    const box = this.overlay.getBoundingClientRect()
    const px = x - box.left,
      py = y - box.top
    const index = this.cam.cell(px, py)
    if (pick && !this.b && !this.units.some((u) => u.pos === index)) {
      for (const u of this.units)
        if (!u.side) {
          const pt = this.cam.project(...points[u.pos], 31)
          if (Math.abs(pt.x - px) < 26 * pt.s && Math.abs(pt.y - py) < 22 * pt.s) return u.pos
        }
    }
    return index
  }
  sync(w, scout) {
    const b = w.battle
    const id = [w.epoch, w.round, w.stage, w.watching].join('/')
    if (this.last !== id) {
      this.fx = []
      this.serial = 0
      this.last = id
      this.casts = new Map()
      this.finishAt = null
    }
    this.flip = !!b && b.b === w.watching
    this.at = performance.now()
    this.b = b
    if (b) {
      if (b.winner != null) this.finishAt ??= this.at
      this.units = b.units
      for (const e of b.events)
        if (e.n > this.serial) {
          this.serial = e.n
          const cast = !['crit', 'hit'].includes(e.type) && this.casts.get(e.id) !== e.t
          if (cast) this.casts.set(e.id, e.t)
          this.fx.push({ ...e, cast })
          this.sound.play(
            e.type === 'hit'
              ? roster[e.k].range > 1
                ? 'arrow'
                : 'hit'
              : e.type === 'heal'
                ? 'upgrade'
                : e.k === 2
                  ? 'ice'
                  : 'bolt',
            0,
            170
          )
        }
    } else {
      const p = w.players[w.watching - 1]
      const enemy = scout
        ? w.players[scout - 1]
        : wild.includes(w.round)
          ? monsters(w.round)
          : w.players[p.enemy - 1]
      this.units = [
        ...field(p).map((u) => ({ ...u, pos: 32 + u.pos, side: 0 })),
        ...field(enemy).map((u) => ({ ...u, pos: 31 - u.pos, side: 1 })),
      ]
    }
    this.solo = w.solo
  }
  draw(now, selection, hover = -1, range = 0) {
    if (this.dirty) this.resize()
    if (!this.w || !this.units) return
    const { gpu, g, w, h, k, b, flip, cam } = this
    const { project } = cam
    const lag = this.solo ? 1 : 2
    const clock = b
      ? Math.max(
          0,
          b.tick -
            lag +
            (this.finishAt == null ? Math.min(lag, (now - this.at) / 50) : (now - this.finishAt) / 50)
        )
      : 0
    const anim = now / 1000
    g.clearRect(0, 0, w, h)
    if (gpu) {
      for (const row of gpu.land) {
        const pt = project(row[1], row[2])
        if (pt.x >= -120 * k && pt.x <= w + 120 * k && pt.y >= -80 * k && pt.y < h + 170 * k)
          gpu.drawMesh(...row)
      }
      for (const x of [-367, 367])
        for (const y of [-226, 226]) {
          const blink = Math.sin(anim * 8 + x + y)
          gpu.sprite(1, x, y, 44, 115, 115, ember, 0.47 + blink * 0.09)
          gpu.sprite(13, x, y, 53, 43, 60 + blink * 9, ember, 0.9, 0, x + y)
          gpu.sprite(1, (x * 412) / 367, y, 92, 72, 76, blue, 0.5)
          for (let j = 0; j < 7; j++) {
            const r = (j * 0.23 + anim * 0.42) % 1
            gpu.sprite(
              2,
              x + Math.sin(j * 2 + anim * 4) * 13,
              y + Math.cos(j) * 7,
              39 + r * 54,
              4,
              9,
              ember,
              1 - r
            )
          }
        }
      gpu.sprite(1, 0, -455, 50, 170, 160, blue, 0.74)
      gpu.sprite(2, 0, -455, 64, 65, 97, blue, 0.62)
      for (let i = 0; i < (this.small ? 15 : 46); i++) {
        const a = anim * 0.35 + i * 4.17
        gpu.sprite(
          2,
          Math.sin(i * 53) * 504 + Math.cos(a) * 21,
          Math.cos(i * 6) * 421,
          38 + 24 * Math.cos(a),
          8,
          8,
          gold,
          0.48 + 0.46 * Math.cos(a * 1.7)
        )
      }
    } else {
      g.drawImage(this.flat, 0, 0)
    }
    if (!gpu && !b && hover >= 0) {
      if (this.preview?.cell !== hover || this.preview.range !== range)
        this.preview = flatPreview(cam, hover, range)
      const { area, target } = this.preview
      g.lineWidth = 1
      g.fillStyle = '#16e9dc42'
      g.strokeStyle = '#74fff7ac'
      g.fill(area)
      g.stroke(area)
      g.fillStyle = range ? '#ffc24e77' : '#ff523777'
      g.strokeStyle = range ? '#ffe6a7' : '#ffa085'
      g.lineWidth = 2
      g.fill(target)
      g.stroke(target)
    }
    g.textAlign = 'center'
    const text = (label, x, y, color, size) => {
      g.font = 'bold ' + Math.round(size) + 'px sans-serif'
      g.lineWidth = 3
      g.strokeStyle = '#071321'
      g.strokeText(label, x, y)
      g.fillStyle = color
      g.fillText(label, x, y)
    }
    for (const u of this.units) {
      const own = !!u.side === flip
      const fall = u.dead == null ? 0 : Math.max(0, (clock - u.dead) / 15)
      if (fall >= 1) continue
      const to = mirror(u.pos, flip)
      let [x, y] = points[to]
      const walk = b && clock - u.moved < 6
      let z = 0
      if (walk) {
        const [a, d] = points[mirror(u.from, flip)]
        const t = Math.max(0, (clock - u.moved) / 6)
        if (Math.hypot(a - x, d - y) > 138) z = Math.sin(Math.PI * t) * 92
        x = a + (x - a) * t
        y = d + (y - d) * t
      }
      const { x: px, y: py, s } = project(x, y)
      const tint = own ? blue : red
      const active = own && selection === u.id
      const height = (u.k === 22 ? 91 : u.k === 11 || u.k === 20 ? 52 : 68) * (1 + 0.08 * (u.star - 1))
      if (gpu) {
        const key = roster[u.k].id,
          model = gpu.models[key]
        const size =
          Math.min(height / model.size[2], 98 / Math.max(model.size[0], model.size[1])) / (model.scale || 1)
        const angle = b ? u.face + (flip ? Math.PI : 0) : own ? (x < 0 ? -0.87 : -2.23) : x < 0 ? 1.06 : 2.1
        const clip = fall ? 'death' : walk ? 'walk' : b && clock - u.hit < 12 ? 'attack' : 'stand'
        const seq = model.clips[clip]
        const time = fall
          ? Math.min(0.91, fall) * seq.duration
          : clip === 'attack'
            ? Math.max(0, (clock - u.hit) / 12) * seq.duration
            : now + Math.abs(u.id * 147)
        gpu.drawMesh(
          key,
          x,
          y,
          z - size * model.min[2] - height * Math.max(0, fall - 0.61) * 2.5,
          angle,
          size,
          tint,
          5,
          clip,
          time,
          u.stun > clock ? 0.9 : 0
        )
        gpu.sprite(0, x, y, 1, 73, 64, tint, 0.86, 0, 4)
        gpu.sprite(10, x, y, 2, 62, 62, active ? gold : tint, active ? 1 : 0.32)
        if (active || u.shield > 0)
          gpu.sprite(7, x, y, 3, 82, 82, active ? gold : blue, 0.92, anim, gpu.layers.ward)
      } else if (atlas.naturalWidth) {
        const side = 46 * s
        g.drawImage(
          atlas,
          (u.k % 8) * 192,
          (u.k >> 3) * 192,
          192,
          192,
          px - side / 2,
          py - side / 2,
          side,
          side
        )
        g.strokeStyle = active ? '#ffdd70' : own ? '#69dbff' : '#ff7359'
        g.lineWidth = 2
        g.strokeRect(px - side / 2, py - side / 2, side, side)
      }
      if (fall) continue
      const bar = Math.min(54, 59 * s),
        top = project(x, y, gpu ? height + z + 4 : 34).y
      if (b) {
        g.fillStyle = '#061223'
        g.fillRect(px - bar / 2 - 1, top - 2, bar + 2, 10)
        g.fillStyle = own ? '#51e8b1' : '#ff7066'
        g.fillRect(px - bar / 2, top, (bar * u.hp) / u.max, 4)
        if (u.shield > 0) {
          g.fillStyle = '#fff4b1'
          g.fillRect(px - bar / 2, top, bar * Math.min(1, u.shield / u.max), 2)
        }
        g.fillStyle = '#4eabff'
        g.fillRect(px - bar / 2, top + 5, (bar * u.mana) / 100, 2)
        if (u.stun > clock) text('晕', px, top - 3, '#fff59c', 12)
      } else {
        const col = active ? '#ffdf90' : own ? '#adf6ff' : '#ffb49f'
        const n = Math.max(10, Math.min(14, 15 * k))
        text(roster[u.k].name, px, py + 16 * s, col, n)
        if (u.star > 1) text('★'.repeat(u.star), px, py + (s < 0.7 ? -4 : -1), '#ffcf59', n * 0.84)
      }
    }
    if (b) {
      while (this.fx.length && clock - this.fx[0].t > 14) this.fx.shift()
      for (const e of this.fx) {
        const age = (clock - e.t) / 14
        if (age < 0 || age >= 1) continue
        const [x, y] = points[mirror(e.to, flip)],
          [a, d] = points[mirror(e.from, flip)]
        const heal = e.amount > 0,
          skill = e.type !== 'hit'
        const col = heal ? green : !skill ? gold : [1, 5, 10, 13, 18, 21, 22].includes(e.k) ? red : blue
        if (gpu) {
          const p = Math.min(age * 4, 1)
          if (p < 1) gpu.sprite(2, a + (x - a) * p, d + (y - d) * p, 34, 42, 42, col, 1)
          else if (skill) {
            const extent = 50 + 70 * age
            const rune = heal
              ? 'seal'
              : e.type === 'haste'
                ? 'ward'
                : col === red
                  ? 'fire'
                  : e.k === 12
                    ? 'curse'
                    : 'spiral'
            gpu.sprite(7, x, y, 2, extent, extent, col, 1 - age, age * 2, gpu.layers[rune])
            gpu.sprite(1, x, y, 37, 98, 95, col, 0.68 * (1 - age))
            if (e.k === 2) gpu.drawMesh('nova', x, y, 28, 0, 0.38, blue, 6, 'birth', age * 500)
          }
        }
        if (e.cast && age < 0.92) {
          const size = Math.max(11, Math.min(15, k * 17))
          const label = roster[e.k].spell
          const { x: px, y: py } = project(a, d, 87 + age * 35)
          text(label, px, py, heal ? '#8affa8' : '#fff2ab', size)
          const key = e.k + 24
          if (atlas.naturalWidth)
            g.drawImage(
              atlas,
              (key % 8) * 192,
              (key >> 3) * 192,
              192,
              192,
              px - (label.length / 2 + 1.42) * size,
              py - size,
              size + 2,
              size + 2
            )
        }
        if (age > 0.18 && (skill || !this.small)) {
          g.globalAlpha = Math.min(1, (1 - age) * 2.7)
          const pop = project(x, y, 53 + age * 63)
          text(
            e.type === 'haste' ? '加速' : (heal ? '+' : '') + e.amount,
            pop.x,
            pop.y,
            heal ? '#7affbc' : skill ? '#ffdc83' : '#fff',
            skill ? 15 : 12
          )
          g.globalAlpha = 1
        }
      }
    }
    this.params[10] = anim
    this.params[13] = selection && hover < 0 ? 1 : 0
    this.params[14] = b ? -1 : hover
    this.params[15] = range
    gpu?.flush(this.params)
  }
}
