import { windPad, stormRadius, highTide } from '../core/conditions.js'
import { framePads } from './battlefield.js'
import { terrain } from './terrain.js'
import { power, novaRadius } from '../core/tactics.js'

const horizontal = (x, y) => [x, y]
const vertical = (x, y) => [-y, x]
export class Scene {
  constructor(map, renderer) {
    this.map = map
    this.gpu = renderer
    this.prior = new Map()
    this.effects = []
  }
  resize(bg, layout, dpr) {
    const { width, height, above: top, below: bottom } = layout
    const available = Math.max(height * 0.58, height - top - bottom)
    const portrait = width / available < 0.94
    const base = portrait
      ? Math.min(width / 550, available / 1150)
      : Math.min(width / 1110, available / 567)
    const { scale, cy } = framePads(this.map.pads, layout, portrait, base, 1, 24)
    const cx = width / 2
    this.cam = { width, height, portrait, scale, cx, cy, project: portrait ? vertical : horizontal }
    this.pads = this.map.pads.map((p) => this.xy(...p))
    this.gpu.resize(width, height, dpr)
    terrain(bg, this.map, this.cam)
  }
  xy(x, y) {
    const { cx, cy, scale: k, project } = this.cam
    const [a, b] = project(x, y)
    return [cx + a * k, cy + b * k]
  }
  hit(x, y) {
    let hit = -1,
      min = Math.max(27, 42 * this.cam.scale)
    this.pads.forEach(([a, b], i) => {
      const h = this.current?.buildings[i] ? 46 : 8
      const distance = Math.hypot(a - x, Math.max(0, b - h * this.cam.scale - y, y - b))
      if (distance < min) {
        min = distance
        hit = i
      }
    })
    return hit
  }
  sync(state, now, interval) {
    this.prior.clear()
    if (this.current && state.frame >= this.current.frame)
      for (const m of this.current.mobs) this.prior.set(m[0], m)
    else this.effects = []
    this.current = state
    this.interval = interval
    this.changed = now
    for (const e of state.events) this.effects.push({ e, at: now })
    if (this.effects.length > 320) this.effects.splice(0, this.effects.length - 320)
  }
  draw(now, focus, choice, hover) {
    const { gpu, map, cam, current: s } = this
    const k = cam.scale,
      d = gpu.draw,
      t = now / 1000
    const [cx, cy] = this.xy(...map.core)
    const selected = focus >= 0 ? focus : hover
    const b = s.buildings[selected]
    const tower = b?.[0] ?? choice
    if (selected >= 0 && tower >= 0) {
      const r = power(s, tower, b?.[1] ?? 1, b?.[2], undefined, selected).range * k
      d('range', ...this.pads[selected], 1, 1, 0, r * 2.07, r * 2.07)
    }
    for (const l of map.lanes) {
      const [x, y] = this.xy(l.nodes[0].x, l.nodes[0].y)
      if (s.condition === 'tide' && s.phase === 'battle' && highTide(s.time)) d('burst0', x, y, k * 2, 1)
      d('gate', x, y, k)
      d('burst1', x, y - 15 * k, k, 0.4 + 0.15 * Math.sin(t * 3))
      for (let i = 0; i < 4; i++) {
        const phase = (i / 4 + t * 0.7) % 1
        d('light', x + Math.sin(i * 2 + t) * 15 * k, y - (18 + 38 * phase) * k, k * 0.14, 1 - phase)
      }
    }
    this.pads.forEach(([x, y], slot) => {
      const a = s.buildings[slot]
      const site = map.posts?.[slot]
      if (site) d('burst' + { ridge: 0, forge: 1, spring: 4 }[site], x, y, k * 1.65, 0.84)
      if (windPad(s, slot)) d('highlight', x, y, k * 1.35, 0.95)
      if (slot === selected) d('highlight', x, y, k, 1)
      if (a) {
        d('tower' + a[0], x, y, k)
        if (a[1] > 1)
          for (let n = 0; n < a[1]; n++)
            d('level', x + (n - (a[1] - 1) / 2) * 12 * k, y + 5 * k, k * 0.79)
      } else {
        if (choice >= 0) d('highlight', x, y, k, 0.6 + 0.3 * Math.sin(t * 5))
        d('pad', x, y, k, slot === selected && choice >= 0 ? 0.5 : 1)
        if (slot === selected && choice >= 0) d('tower' + choice, x, y, k, 0.78)
      }
    })
    d('core', cx, cy, k)
    d('burst0', cx, cy - k * 75, k * 1.5, 0.24 + 0.14 * Math.sin(t * 2.9))
    for (let i = 0; i < 5; i++)
      d(
        'shine',
        cx + Math.sin(i * 6.2 + t * 1.7 + i * 2) * 30 * k,
        cy - (50 + ((i * 21 + t * 14) % 75)) * k,
        0.14 * k,
        0.78,
      )
    const mix = Math.min(1, Math.max(0, (now - this.changed) / this.interval))
    for (const m of s.mobs) {
      const [id, kind, tx, ty, hp, status, aura, mark] = m
      const p = this.prior.get(id)
      const [x, y] = this.xy(p ? p[2] + (tx - p[2]) * mix : tx, p ? p[3] + (ty - p[3]) * mix : ty)
      const scale = k * (mark === 2 ? 0.59 : [0.9, 0.8, 1.02, 1.72, 0.89, 1, 1.14, 0.93][kind])
      if (mark === 1) d('shine', x, y - 32 * k, k * 0.65, 1)
      if (aura === 1) d('burst0', x, y - 16 * k, k * 1.15, 0.63)
      d('shadow', x, y, scale)
      d('mob' + kind + (status === 2 ? 0 : Math.floor(t * 10 + id) % 4), x, y, scale)
      if (m[8]) d('burst' + (m[8] & 1 ? 4 : m[8] & 2 ? 5 : 7), x, y - 18 * k, k * 0.78, 0.71)
      if (status === 2) d('frozen', x, y, scale)
      if (hp < 100 || kind === 3) {
        const by = y - scale * (kind === 3 ? 51 : 43)
        d('hp', x, by, scale)
        d(
          status ? 'chill' : 'bar',
          x - (1 - hp / 100) * 14 * scale,
          by,
          scale,
          1,
          0,
          (28 * scale * hp) / 100,
          32 * scale,
        )
      }
    }
    if (s.strike && s.phase === 'battle') {
      const diameter = stormRadius * k * 2.07
      d('range', ...this.xy(s.strike.x, s.strike.y), 1, 1, 0, diameter, diameter)
    }
    if (this.aim) {
      const side = 2.07 * novaRadius(s) * k
      d('range', ...this.xy(...this.aim), 1, 1, 0, side, side)
    }
    let next = 0
    for (const fx of this.effects) {
      const { e, at } = fx
      const age = now - at
      if (age > 580) continue
      this.effects[next++] = fx
      const fade = 1 - age / 580
      if (e[0] === 'shot') {
        const [, type, ax, ay, bx, by, height] = e
        const [x, y] = this.xy(ax, ay),
          [u, v] = this.xy(bx, by)
        const start = y - k * height,
          end = v - k * 12
        const angle = Math.atan2(end - start, u - x)
        const q = Math.min(1, age / 145)
        if (type === 2 && age < 200)
          d(
            'bolt2',
            (x + u) / 2,
            (start + end) / 2,
            1,
            1 - age / 200,
            angle,
            Math.hypot(u - x, end - start),
            90 * k,
          )
        else if (q < 1 && type !== 2)
          d('bolt' + type, x + (u - x) * q, start + (end - start) * q, k * 0.85, 1, angle)
        if (q === 1) d('burst' + type, u, end, k * (type === 1 ? 2.1 : 0.76), fade * fade * 2)
      } else if (['heal', 'blink', 'shock'].includes(e[0])) {
        d(
          'burst' + { heal: 4, blink: 2, shock: 6 }[e[0]],
          ...this.xy(e[1], e[2]),
          k * 3 * (1 - fade),
          fade,
        )
      } else if (e[0] === 'kill') {
        const [x, y] = this.xy(e[1], e[2])
        d('light', x, y - age * 0.06 * k, k * 0.54, fade)
        d('shine', x, y - age * 0.06 * k, k * 0.16, fade)
      } else if (e[0] === 'build') d('burst3', ...this.pads[e[1]], 1.6 * k, fade)
      else if (e[0] === 'spell') d('nova', cx, cy, (1 - fade) * 5.2 * k, fade)
      else if (e[0] === 'thunder') d('burst2', ...this.xy(e[1], e[2]), k * 5, fade)
      else if (e[0] === 'meteor' || e[0] === 'pulse') d('burst1', ...this.xy(e[1], e[2]), k * 4, fade)
      else if (e[0] === 'leak') d('burst1', cx, cy - 40 * k, k * 3, fade)
    }
    this.effects.length = next
    gpu.flush()
  }
}
