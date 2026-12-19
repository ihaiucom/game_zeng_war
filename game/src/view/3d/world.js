import { themes } from './themes.js'
import { highTide, windPad, stormRadius } from '../../core/conditions.js'
import { power, novaRadius } from '../../core/tactics.js'
import { random } from '../paint.js'

const cyan = [0.08, 1.4, 2.65],
  fire = [2.8, 0.29, 0.035],
  purple = [1.42, 0.36, 2.64],
  leaf = [0.46, 2.25, 0.57]
const venom = [0.05, 2.15, 1.13],
  rose = [2.45, 0.27, 1.22],
  earth = [2.12, 0.49, 0.16]
const hues = [cyan, fire, purple, leaf, venom, [2.28, 1.8, 0.38], earth, rose],
  amber = [2.6, 1.06, 0.24],
  pure = [1, 1, 1],
  white = [2.4, 2.7, 3]
const units = ['bow', 'gun', 'mage', 'ranger', 'doctor', 'priest', 'brute', 'breaker'],
  foes = ['skeleton', 'wolf', 'heavy', 'lord', 'harpy', 'healer', 'shield', 'shade']
const enemyDyes = [fire, fire, fire, fire, cyan, venom, amber, purple]
const siteColors = { ridge: cyan, spring: venom, forge: fire }
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))

export class World3D {
  constructor(map, gpu) {
    this.map = map
    this.gpu = gpu
    this.effects = []
    this.prior = new Map()
    this.attack = []
    this.direction = new Map()
    this.zoom = 1
    this.rotate = 0
    this.pitch = 51
    this.x = this.y = 0
    const rnd = random(42)
    this.lights = Array.from({ length: 110 }, () => [
      rnd() * 1250 - 625,
      rnd() * 720 - 360,
      10 + 55 * rnd(),
      rnd() * 20,
    ])
  }
  resize(bg, top, bottom, dpr) {
    this.gpu.resize(innerWidth, innerHeight, dpr)
    this.top = top
    this.bottom = bottom
    this.camera()
  }
  camera() {
    const w = innerWidth,
      h = innerHeight
    const available = Math.max(h * 0.6, h - this.top - this.bottom)
    const vertical = (this.vertical = w / available < 0.97)
    const angle = this.rotate + (vertical ? Math.PI * 0.5 : 0)
    // Look down a little more in portrait so the central spire clears the rear guard.
    const p = (Math.min(78, this.pitch + (vertical && !this.orbiting ? 11 : 0)) * Math.PI) / 180,
      sp = Math.sin(p),
      cp = Math.cos(p)
    const scale =
      this.zoom *
      (vertical
        ? Math.min(w / 546, available / (1110 * sp + 116 * cp))
        : Math.min(w / 1130, available / (475 * sp + 133 * cp)))
    const cx = w / 2,
      cy = (h + this.top - this.bottom) / 2 + scale * cp * 47
    this.cam = { cx, cy, scale, c: Math.cos(angle), s: Math.sin(angle), sp, cp }
    this.pads = this.map.pads.map(([x, y]) => this.xy(x, y))
    this.updatePads?.()
  }
  xy(x, y, z = 0) {
    const { cx, cy, scale, c, s, sp, cp } = this.cam
    x -= this.x
    y -= this.y
    return [cx + (x * c - y * s) * scale, cy + ((x * s + y * c) * sp - z * cp) * scale]
  }
  shift(dx, dy) {
    const { c, s, sp, scale } = this.cam
    this.x = clamp(this.x - (dx * c + (dy / sp) * s) / scale, -560, 560)
    this.y = clamp(this.y - ((dy / sp) * c - dx * s) / scale, -320, 320)
    this.camera()
  }
  magnify(r, x = this.cam.cx, y = this.cam.cy) {
    const old = this.zoom
    this.zoom = clamp(old * r, 0.82, 3.5)
    const delta = 1 - this.zoom / old
    this.camera()
    this.shift((x - this.cam.cx) * delta, (y - this.cam.cy) * delta)
  }
  controls(field, refresh) {
    const points = new Map()
    const orbit = document.getElementById('orbit')
    const stop = () => {
      this.orbiting = false
      orbit.setAttribute('aria-pressed', 'false')
    }
    orbit.onclick = () => {
      if (this.orbiting) return document.getElementById('home').click()
      this.orbiting = true
      this.orbitStart = null
      this.x = this.y = 0
      orbit.setAttribute('aria-pressed', 'true')
    }
    let moved = false,
      start
    const distance = () => {
      const [a, b] = [...points.values()]
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    field.addEventListener(
      'wheel',
      (e) => {
        stop()
        e.preventDefault()
        this.magnify(Math.exp(-0.0014 * e.deltaY), e.clientX, e.clientY)
      },
      { passive: false },
    )
    field.oncontextmenu = (e) => e.preventDefault()
    field.onpointerdown = (e) => {
      stop()
      if (!points.size) {
        moved = false
        start = e
      }
      points.set(e.pointerId, e)
    }
    window.addEventListener('pointermove', (e) => {
      const prev = points.get(e.pointerId)
      if (!prev) return
      const before = points.size === 2 ? distance() : 0
      points.set(e.pointerId, e)
      if (!moved && points.size === 1 && Math.hypot(e.x - start.x, e.y - start.y) < 5) return
      moved = true
      if (points.size === 2 && before > 0) {
        const [a, b] = [...points.values()]
        this.magnify(distance() / before, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5)
      } else if (e.buttons === 2 || e.shiftKey) {
        this.rotate += (e.x - prev.x) * 0.006
        this.pitch = clamp(this.pitch + 0.21 * (e.y - prev.y), 24, 76)
        this.camera()
      } else this.shift(e.x - prev.x, e.y - prev.y)
    })
    for (const event of ['pointerup', 'pointercancel'])
      window.addEventListener(event, (e) => points.delete(e.pointerId))
    field.addEventListener(
      'click',
      (e) => {
        if (moved && e.detail) {
          e.stopImmediatePropagation()
          moved = false
        }
      },
      true,
    )
    document.getElementById('home').onclick = () => {
      stop()
      this.zoom = 1
      this.pitch = 51
      this.rotate = this.x = this.y = 0
      this.camera()
    }
    document.getElementById('near').onclick = () => {
      stop()
      this.magnify(1.28)
    }
    document.getElementById('far').onclick = () => {
      stop()
      this.magnify(1 / 1.28)
    }
    this.updatePads = refresh
  }
  hit(x, y) {
    let best = -1,
      min = Math.max(24, 39 * this.cam.scale)
    this.pads.forEach(([a, b], i) => {
      const dy = this.current?.buildings[i] ? this.cam.cp * 80 * this.cam.scale : 0
      const d = Math.hypot(x - a, Math.max(0, b - dy - y, y - b))
      if (d < min) {
        best = i
        min = d
      }
    })
    return best
  }
  sync(state, now, interval) {
    this.prior.clear()
    if (this.current && state.frame >= this.current.frame) {
      for (const p of this.current.mobs) this.prior.set(p[0], p)
    } else {
      this.effects = []
      this.direction.clear()
      this.attack = []
    }
    const active = new Set()
    for (const [id, , x, y] of state.mobs) {
      const p = this.prior.get(id)
      active.add(id)
      if (!p || x !== p[2] || y !== p[3])
        this.direction.set(id, p ? Math.atan2(y - p[3], x - p[2]) : Math.atan2(-y, -x))
    }
    for (const id of this.direction.keys()) if (!active.has(id)) this.direction.delete(id)
    this.current = state
    this.changed = now
    this.interval = interval
    for (const e of state.events) {
      if (e[0] === 'shot' && e[6] === 45) {
        const slot = this.map.pads.findIndex((p) => p[0] === e[2] && p[1] === e[3])
        this.attack[slot] = { at: now, angle: Math.atan2(e[5] - e[3], e[4] - e[2]) }
      }
      this.effects.push({ e, at: now })
    }
    if (this.effects.length > 512) this.effects.splice(0, this.effects.length - 512)
  }
  draw(now, focus, choice, hover) {
    if (this.orbiting) {
      this.orbitStart ??= now
      const dt = (now - this.orbitStart) * 0.001
      this.zoom = 2.4 + 0.24 * Math.sin(dt * 0.19)
      this.pitch = 32 + 4 * Math.cos(dt * 0.25)
      this.rotate = dt * 0.14 - 0.26
      this.camera()
    }
    const { current: s, map, cam, gpu } = this
    const { drawMesh: mesh, sprite: fx } = gpu
    const { cx, cy, c, s: sn, scale, sp, cp } = cam
    const time = now * 0.001
    const selection = focus >= 0 ? focus : hover
    const b = s.buildings[selection]
    const type = b?.[0] ?? choice
    const range =
      type >= 0 && selection >= 0 ? power(s, type, b?.[1] ?? 1, b?.[2], undefined, selection).range : -1
    const [sx, sy] = map.pads[selection] || [0, 0]
    const params = new Float32Array([
      (2 * scale) / innerWidth,
      (2 * scale) / innerHeight,
      (2 * cx) / innerWidth - 1,
      1 - (2 * cy) / innerHeight,
      c,
      sn,
      sp,
      cp,
      this.x,
      this.y,
      time,
      scale,
      sx,
      sy,
      range,
      map.index || 0,
    ])
    const glint = (x, y, z, k, col, amount = 1) => fx(1, x, y, z, k, k, col, amount)
    const star = (x, y, z, k, col, a) => fx(2, x, y, z, k, k, col, a)
    const decal = (id, x, y, z, k, col = pure, angle = 0, a = 1) =>
      fx(0, x, y, z, k, k, col, a, angle, id)
    for (const o of gpu.land) {
      const [x, y] = this.xy(o.x, o.y, o.s * 62)
      const pad = Math.max(18, o.s * 300) * scale
      if (x < -pad || x > innerWidth + pad || y < -pad || y > innerHeight + pad) continue
      mesh(o.name, o.x, o.y, o.h, o.angle, o.s, o.tint, o.tag)
    }
    for (const side of [-1, 1]) {
      if (map.index === 0 || map.index === 3)
        mesh('bridge', 0, side * 333, -13, 0, 0.251, [0.13, 0.69, 1], 1)
      if (!map.condition) mesh('banner', side * 73, -49, 1, Math.PI * 0.5, 0.69, cyan, 1)
      else mesh('banner', side * 61, -274, 1, 0, 0.48, cyan, 1)
      mesh('lamp', side * 80, -288, 0, 0, 0.34, amber, 1)
      glint(side * 80, -288, 69, 78, amber, 0.36)
      mesh('lion', side * 548, 0, 0, side > 0 ? 2.81 : 0.33, 0.38, [0.64, 0.9, 1.1], 1)
      for (const dir of [-1, 1]) {
        mesh('crystal', side * 522, dir * 35, 2, 0.85, 0.108, cyan, 6)
        for (const [a0, b0] of themes[map.index].lamps) {
          const x = side * a0,
            y = dir * b0
          mesh('brazier', x, y, 1, 0.1, 0.5, amber, 1)
          const a = 1 + 0.14 * Math.sin(time * 9 + x) + 0.13 * Math.cos(time * 6 + y)
          glint(x, y, 27, 86, amber, a * 0.36)
          fx(1, x, y, 30, 28, 56, fire, 1.46 * a)
          star(x, y, 24, 19, amber, 1.48 * a)
          for (let j = 0; j < 7; j++) {
            const f = (time * 0.83 + j / 7) % 1
            glint(
              x + Math.sin(j * 9 + time * 3) * 7,
              y + Math.cos(j) * 5,
              23 + 21 * f,
              10,
              amber,
              1.5 - f,
            )
          }
        }
      }
    }
    const wave = map.waves[Math.min(map.waves.length - 1, s.wave - (s.phase === 'ready' ? 0 : 1))]
    for (const [index, lane] of map.lanes.entries()) {
      const { x, y } = lane.nodes[0]
      if (s.phase === 'ready' && wave.lanes.includes(index)) {
        const ink = wave.boss ? fire : amber
        if (map.condition) {
          for (let i = 0; i < 11; i++) {
            const pos = (time * 0.1 + i / 11) % 1
            const p = lane.nodes[Math.floor(pos * (lane.nodes.length - 1))]
            if (Math.hypot(p.x, p.y) > 85) star(p.x, p.y, 6, 14, ink, 0.7)
          }
        }
        decal(5, x, y, 4, 156, ink, time * 0.48, 0.83)
        for (let k = 0; k < 4; k++) {
          const q = (time * 0.67 + k / 4) % 1,
            p = lane.nodes[Math.floor(q * 17)]
          star(p.x, p.y, 15, 20, ink, 1.5 - q)
        }
      }
      if (s.condition === 'tide' && s.phase === 'battle' && highTide(s.time)) {
        const i = Math.floor(((s.time % 40) / 40) * (lane.nodes.length - 1))
        const p = lane.nodes[i]
        decal(2, p.x, p.y, 3, 118, cyan, time, 0.76)
        glint(p.x, p.y, 17, 156, cyan, 0.76)
      }
      decal(4, x, y, 1, 165)
      mesh('gate', x, y, 0, this.vertical ? 0 : Math.PI * 0.5, 0.252, fire, 4)
      fx(5, x + (this.vertical ? 18 : 0), y + (this.vertical ? 0 : 18), 33, 77, 81, fire, 0.62)
      glint(x, y + 13, 57, 120, fire, 0.2)
      for (let i = 0; i < 16; i++) {
        const q = (time * 0.45 + i * 0.287) % 1
        star(
          x + Math.cos(i * 6.54 + time) * 41,
          y + 35 * Math.sin(i),
          7 + 90 * q,
          6 + 9 * q,
          amber,
          1 - q,
        )
      }
    }
    decal(4, 0, 0, 1, 199)
    mesh('plinth', 0, 0, 0, 0, 1.98, pure, 8)
    decal(3, 0, 0, 20, 142, [0.24, 0.32, 0.44])
    decal(2, 0, 0, 20.6, 155, cyan, time * 0.18, 0.36)
    const keepScale = this.vertical ? 0.42 : 0.51
    mesh('keep', 0, 0, 18, this.vertical ? 0 : Math.PI * 0.5, keepScale, [0.06, 0.61, 1.52], 3)
    for (const dir of [-1, 1]) {
      mesh('crystal', dir * 48, 7, 19, dir * 1.2, 0.132, cyan, 6)
      glint(dir * 48, 8, 27, 52, cyan, 0.36)
    }
    const h = 18 + 290 * keepScale + Math.sin(time * 2) * 3
    glint(0, 0, h, this.vertical ? 73 : 98, cyan, 0.54)
    star(0, 0, h + 4, 34, white, 0.67)
    for (let i = 0; i < 24; i++) {
      const theta = i * 3.854 + time * 0.45
      const z = (i * 17 + time * 19) % 153
      const r = 57 - z * 0.26
      star(Math.sin(theta) * r, Math.cos(theta) * r, z, 8, cyan, 0.93)
    }
    for (let i = 0; i < map.pads.length; i++) {
      const [x, y] = map.pads[i],
        tower = s.buildings[i]
      const hot = selection === i
      decal(4, x, y, 0.5, 107)
      if (windPad(s, i)) {
        decal(5, x, y, 3, 112, leaf, time * 0.7, 0.94)
        for (let j = 0; j < 3; j++) {
          const t = j * 2.094 + time * 2.4
          star(x + 40 * Math.cos(t), y + 40 * Math.sin(t), 14 + 12 * Math.sin(t), 23, leaf, 1.3)
        }
      }
      const site = map.posts?.[i]
      if (site) {
        const r = tower ? 84 : 72
        decal(2, x, y, 2, r, siteColors[site], 0, tower ? 0.58 : 0.95)
        if (!tower) {
          const color = siteColors[site]
          for (const d of [-1, 1]) star(x + 29 * d, y, 10, 15, color, 1.15)
        }
      }
      const platform = tower ? 1.08 : hot ? 0.97 : 0.84
      mesh('plinth', x, y, 0, 0, platform, pure, 8)
      if (!tower) {
        decal(0, x, y, 10 * platform + 0.12, hot ? 69 : 60, hot ? [1.9, 1.5, 0.93] : [0.65, 0.65, 0.71])
        glint(x, y, 11, 50, amber, hot ? 0.3 : 0.044)
        if (choice >= 0 || hot) decal(2, x, y, 11, 93, amber, time * 0.51)
        if (!hot || choice < 0) continue
      }
      const [which, lvl, branch, , stun] = tower || [choice, 1],
        color = hues[which]
      if (stun) {
        fx(3, x, y, 95, 45, 15, amber, 1)
        star(x, y, 96, 28, amber, 1)
      }
      if (branch)
        decal(5, x, y, 12, 92, branch === 1 ? color : amber, time * (branch === 1 ? 0.4 : -0.4), 0.9)
      decal(1, x, y, 11, 79, [0.12, 0.16, 0.22])
      decal(2, x, y, 11.5, 82, color, time * 0.19, 0.39)
      glint(x, y, 15, 58, color, 0.103)
      const a = this.attack[i],
        dt = now - a?.at
      const aim = a?.angle ?? (this.vertical ? (y > 0 ? -0.48 : 0.48) : x > 0 ? 1.12 : 2.02)
      const firing = dt >= 0 && dt < 460
      const key = units[which]
      const clip = gpu.models[key].clips
      const progress = firing ? (dt / 460) * clip.attack.duration : now + i * 137
      mesh(
        key,
        x,
        y,
        11.4,
        aim,
        [0.77, 0.92, 0.83, 0.91, 0.63, 0.88, 0.55, 0.75][which] * (0.96 + 0.076 * lvl),
        color,
        0,
        firing ? 'attack' : 'stand',
        progress,
      )
      if (lvl > 1)
        for (let n = 0; n < lvl; n++) star(x + (n - (lvl - 1) / 2) * 11, y, 98, 17, amber, 1.4)
    }
    const mix = clamp((now - this.changed) / this.interval, 0, 1)
    for (const [id, kind, tx, ty, hp, status, aura, mark, effects] of s.mobs) {
      const prev = this.prior.get(id)
      const x = prev ? prev[2] + (tx - prev[2]) * mix : tx,
        y = prev ? prev[3] + (ty - prev[3]) * mix : ty
      const size = mark === 2 ? 0.29 : [0.44, 0.265, 0.51, 0.36, 0.27, 0.36, 0.43, 0.36][kind]
      const angle = this.direction.get(id) || 0
      const z = [47, 33, 47, 92, 57, 57, 52, 58][kind]
      const flying = kind === 4 || kind === 7
      const lift = flying ? (kind === 4 ? 18 : 25) + 3 * Math.sin(time * 4 + id) : 0
      if (effects & 1) glint(x, y, 17, 45, venom, 0.47)
      if (effects & 2) star(x, y, z - 6, 23, amber, 1.15)
      if (effects & 4) fx(3, x, y, z - 5, 24, 9, rose, 0.82)
      if (mark === 1) {
        decal(2, x, y, 2, 80, amber, time * 2, 1.6)
        star(x, y, z + 20, 36, amber, 2)
      }
      if (mark === 2) glint(x, y, 21, 59, purple, 0.8)
      if (aura === 1) fx(3, x, y, z * 0.44, z * 1.42, z * 1.52, cyan, 0.98)
      if (aura === 2) glint(x, y, 19, z * 1.9, fire, 1)
      if (kind === 3) decal(5, x, y, 1, 123, fire, -time, 1)
      decal(4, x, y, 0.8, z * 1.32, pure, 0, flying ? 0.32 : 0.56)
      mesh(
        foes[kind],
        x,
        y,
        lift,
        angle,
        size,
        enemyDyes[kind],
        5,
        'walk',
        status === 2 ? 100 : now + id * 72,
        status === 2 ? 0.9 : status === 1 ? 0.36 : 0,
      )
      if (status === 2) {
        mesh('crystal', x, y, 0, angle, z * 0.0037, cyan, 6)
        glint(x, y, z * 0.47, z * 1.42, cyan, 0.33)
      }
      if (hp < 100 || kind === 3) fx(6, x, y, z + 4, z * 0.82, 4, [0.28, 1, 0.18], 1, 0, hp * 0.01)
    }

    const streak = (x, y, z, a, b, h, w, color, alpha) => {
      const [x0, y0] = this.xy(x, y, z),
        [x1, y1] = this.xy(a, b, h)
      fx(
        4,
        (x + a) * 0.5,
        (y + b) * 0.5,
        (z + h) * 0.5,
        (Math.hypot(x1 - x0, y1 - y0) * 1.4) / scale,
        w,
        color,
        alpha,
        Math.atan2(y1 - y0, x1 - x0),
      )
    }
    if (s.strike && s.phase === 'battle') {
      const { x, y, at } = s.strike
      decal(5, x, y, 4, stormRadius * 2.14, cyan, time, 1)
      decal(2, x, y, 5, (stormRadius * 2.14 * (at - s.time)) / 30, white, -time, 0.86)
      glint(x, y, 14, 130, cyan, 0.67)
    }
    if (this.aim) {
      const [x, y] = this.aim
      decal(5, x, y, 5, novaRadius(s) * 2, fire, time, 0.95)
      glint(x, y, 30, 80, amber, 0.8)
    }
    let n = 0
    for (const item of this.effects) {
      const { e, at } = item
      const age = now - at
      if (age > (e[0] === 'spell' ? 1180 : 560)) continue
      this.effects[n++] = item
      const fade = Math.max(0, 1 - age / 560)
      if (e[0] === 'shot') {
        const [, which, x, y, a, b, origin] = e,
          col = hues[which],
          h = origin === 45 ? 66 : origin
        const p = clamp(age / 208, 0, 1)
        const u = x + (a - x) * p,
          v = y + (b - y) * p
        const high = h + (18 - h) * p + (which === 1 ? 44 : 6) * Math.sin(p * Math.PI)
        const angle = Math.atan2(b - y, a - x)
        if (which === 2) {
          let l = x,
            r = y,
            k = h
          for (let i = 1; i <= 7; i++) {
            const j = i === 7 ? 0 : Math.sin(i * 17 + Math.floor(age / 42)) * 12
            const xx = x + ((a - x) * i) / 7 + j,
              yy = y + ((b - y) * i) / 7 + j
            const z = h + ((18 - h) * i) / 7 + j * 0.5
            streak(l, r, k, xx, yy, z, 13, purple, fade * 2)
            streak(l, r, k, xx, yy, z, 3, white, fade)
            l = xx
            r = yy
            k = z
          }
        } else if (p < 1) {
          if (which === 4) {
            for (let j = 1; j <= 3; j++)
              glint(
                u - j * 6 * Math.cos(angle),
                v - j * 6 * Math.sin(angle),
                high + j * 2,
                17,
                venom,
                1.3,
              )
          } else if (which === 5) {
            streak(a, b, 12, a, b, 112, 16, col, 0.84)
            star(a, b, 72, 43, amber, 1.3)
          } else if (which === 7) {
            fx(3, u, v, high, 41, 17, rose, 1.3, age * 0.026)
          }
          if (which === 0 || which === 1)
            mesh(
              which === 1 ? 'bomb' : 'ice',
              u,
              v,
              high,
              angle,
              which === 1 ? 0.34 : 0.21,
              col,
              6,
              'birth',
              age,
            )
          glint(u, v, high, 56, col, 1)
          streak(u, v, high, u - 49 * Math.cos(angle), v - 49 * Math.sin(angle), high + 3, 11, col, 1.3)
        }
        if (p === 1) {
          glint(a, b, 24, which === 1 ? 143 : 73, col, fade * 1.21)
          star(a, b, 18, 54, white, fade)
          for (let j = 0; j < 7; j++) {
            const step = (age - 208) * 0.09
            star(a + Math.cos(j * 2) * step, b + Math.sin(j * 2) * step, 18 + step, 10, col, fade)
          }
        }
      } else if (e[0] === 'shock' || e[0] === 'heal' || e[0] === 'blink') {
        const [, x, y, r] = e
        const color = e[0] === 'shock' ? earth : e[0] === 'heal' ? venom : purple
        decal(2, x, y, 5, Math.max(4, (r || 75) * 2 * (1 - fade)), color, time, fade * 1.4)
        for (let j = 0; j < 6; j++)
          star(
            x + Math.cos(j * 1.047) * 31,
            y + Math.sin(j * 1.047) * 31,
            48 * (1 - fade),
            18,
            color,
            fade,
          )
      } else if (e[0] === 'cargo') {
        star(e[1], e[2], 15 + age * 0.16, 72, amber, fade * 2)
      } else if (e[0] === 'thunder') {
        const [, x, y, r] = e
        decal(2, x, y, 7, r * 2, cyan, time, fade)
        glint(x, y, 24, 275, cyan, fade * 3)
        for (let i = 0; i < 8; i++) {
          const dx = (j) => Math.sin(j * 3.72) * 26
          streak(x + dx(i), y, 15 + i * 58, x + dx(i + 1), y, 73 + i * 58, 24, cyan, fade * 2)
        }
      } else if (e[0] === 'meteor' || e[0] === 'pulse') {
        const [, x, y] = e,
          meteor = e[0] === 'meteor'
        const r = meteor ? e[3] : 148,
          col = e[3] === 'rally' ? leaf : e[3] === 'eclipse' ? purple : fire
        const p = 1 - fade
        if (meteor && p < 0.33) {
          const z = 380 * (1 - p * 3)
          mesh('bomb', x, y, z, 0, 1.3, fire, 6, 'birth', age)
          streak(x, y, z, x, y, z + 228, 48, amber, 1)
        }
        decal(5, x, y, 4, r * 2, col, p, fade)
        glint(x, y, 25, r * 2.25, col, fade * 2)
        for (let j = 0; j < 26; j++) {
          const a = (2 * Math.PI * j) / 26
          star(
            x + Math.cos(a) * p * r,
            y + Math.sin(a) * p * r,
            20 + Math.sin(p * Math.PI) * (j % 5) * 13,
            25,
            col,
            fade * 2,
          )
        }
      } else if (e[0] === 'spell') {
        const ratio = age / 1180
        decal(2, 0, 0, 5, 1400 * ratio, cyan, ratio, 1 - ratio)
        for (const lane of map.lanes) {
          const q = lane.nodes[Math.floor(ratio * (lane.nodes.length - 1))]
          mesh('nova', q.x, q.y, 4, 0, 0.75, cyan, 6, 'birth', age)
          glint(q.x, q.y, 24, 239, cyan, 1 - ratio)
        }
      } else if (e[0] === 'build') {
        const [x, y] = map.pads[e[1]]
        fx(1, x, y, 38, 120, 240, cyan, fade)
        decal(2, x, y, 4, 90 + (1 - fade) * 70, white, -fade, fade)
      } else if (e[0] === 'kill') glint(e[1], e[2], 21 + age * 0.06, 52, amber, fade)
      else if (e[0] === 'leak') glint(0, 0, 70, 129, fire, fade * 0.38)
    }
    this.effects.length = n
    for (const [x, y, z, j] of this.lights) {
      const a = 0.5 + 0.47 * Math.sin(time * 1.56 + j)
      const l = x + Math.cos(j + time * 0.41) * 20,
        r = y + Math.sin(j + time * 0.56) * 14
      star(l, r, z, 7, amber, a)
      glint(l, r, z, 15, amber, a * 0.35)
    }
    gpu.flush(params)
  }
}
