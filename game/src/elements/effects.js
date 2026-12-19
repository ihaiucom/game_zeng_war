import { roles, field } from './rules.js'
const red = [1.95, 0.13, 0.04],
  amber = [1.7, 0.75, 0.16],
  frost = [0.18, 0.95, 1.8],
  mint = [0.2, 1.34, 0.8],
  violet = [0.75, 0.43, 1.75]
const tones = [red, frost, violet, amber, mint],
  white = [1, 1, 1],
  tau = Math.PI * 2
const ease = (p) => 1 - (1 - p) ** 3
const sin = Math.sin,
  cos = Math.cos

// All attached effects use the same interpolated transform as the actor.
// Layers 7, 8 and 9 are floor, upright tangent and camera-facing masks.
export class BattleEffects {
  constructor(view) {
    this.view = view
    this.fx = view.gpu.sprite
    this.mesh = view.gpu.drawMesh
    this.atlas = view.gpu.layers
  }
  mask(type, key, x, y, z, w, h, col, a, angle = 0) {
    this.fx(type, x, y, z, w, h, col, a, angle, this.atlas[key])
  }
  floor(key, x, y, d, col, a, angle = 0) {
    this.mask(7, key, x, y, 1.6, d, d, col, a, angle)
  }
  spark(x, y, z, d, col, a) {
    this.mask(9, 'star', x, y, z, d, d, col, a)
  }
  // Project both endpoints before constructing a billboard. World yaw by
  // itself gives the wrong direction on a rotated phone or a steep incline.
  beam(x, y, z, u, v, h, col, a, width, lightning = false) {
    const { k } = this.view
    const first = this.view.project(x, y, z),
      last = this.view.project(u, v, h)
    const dx = (last.x - first.x) / k,
      dy = (last.y - first.y) / k
    const len = Math.hypot(dx, dy),
      angle = Math.atan2(dy, dx)
    if (len < 0.1) return
    if (lightning)
      this.mask(
        9,
        'fork',
        (x + u) / 2,
        (y + v) / 2,
        (z + h) / 2,
        width,
        len,
        col,
        a,
        angle - Math.PI / 2,
      )
    else this.fx(4, (x + u) / 2, (y + v) / 2, (z + h) / 2, len, width, col, a, angle)
  }
  orbit(x, y, z, t, color, strength, rune) {
    const r = z * 0.44
    for (let i = 0; i < 3; i++) {
      const a = t * 2.32 + (i * tau) / 3,
        high = z * (0.26 + 0.095 * sin(a * 2))
      const u = x + r * cos(a),
        v = y + r * sin(a)
      if (rune) this.mask(8, 'ward', u, v, high, 24, 27, color, 0.86 * strength, a)
      this.spark(u, v, high, 20, color, 0.97 * strength)
      for (let n = 1; n <= 6; n++) {
        const b = a - 0.145 * n
        const c = b + 0.2
        this.beam(
          x + r * cos(b),
          y + r * sin(b),
          z * (0.26 + 0.095 * sin(b * 2)),
          x + r * cos(c),
          y + r * sin(c),
          z * (0.26 + 0.095 * sin(c * 2)),
          color,
          strength * (1 - n / 7) * 0.96,
          8,
        )
      }
    }
  }
  actor(h, p, z, t, me, locked) {
    const { x, y } = p
    if (me) this.fx(10, x, y, 1, 76, 76, [0.27, 1.1, 0.48], 0.93)
    else if (locked) this.fx(10, x, y, 1, z * 1.36, z * 1.36, red, 0.96)
    if (h.boss) this.floor('curse', x, y, 150, red, 0.31, t * 0.41)
    if (h.shield || h.immune || h.haste) {
      const col = h.immune ? white : h.taunt ? amber : h.shield ? frost : mint
      const a = h.immune ? 1 : Math.min(1, Math.max(h.ward || 0, h.haste || 0) / 10)
      this.orbit(x, y, z, t + h.seat * 0.38, col, a, h.shield > 0)
      if (h.taunt) this.floor('seal', x, y, 97, amber, 0.52, t * 0.73)
    }
    if (h.exposed) this.floor('curse', x, y, z * 1.15, violet, 0.45, -t * 0.68)
    if (h.burn) {
      for (let i = 0; i < 4; i++) {
        const p = (i * 0.25 + t * 1.6) % 1
        this.fx(
          1,
          x + cos(i * 2.4) * z * 0.28,
          y + sin(i * 2.4) * z * 0.25,
          p * z * 0.57,
          14,
          24,
          i % 2 ? amber : red,
          sin(p * Math.PI) * 0.85,
        )
      }
    }
    if (p.chill > 0.06) {
      for (let i = 0; i < 3; i++) {
        const a = (i * tau) / 3 + 0.4
        this.mesh(
          'crystal',
          x + cos(a) * z * 0.32,
          y + sin(a) * z * 0.32,
          -3,
          a,
          0.105 * p.chill,
          frost,
          6,
        )
      }
    }
  }
  shot(x, y, u, v, role, p) {
    const col = role < 0 ? red : roles[role].tone
    const len = Math.hypot(u - x, v - y),
      a = Math.atan2(v - y, u - x)
    if (len < 104 || role === 1) {
      // A short sweep at the edge of a melee hit, without a ranged tracer.
      const turn = a + Math.PI + (p - 0.5) * 2.2
      for (let j = 0; j < 5; j++) {
        const b = turn - j * 0.17
        this.beam(
          u + 23 * cos(b),
          v + 23 * sin(b),
          18 + j,
          u + 23 * cos(b + 0.21),
          v + 23 * sin(b + 0.21),
          17 + j,
          col,
          (1 - p) * (1 - j / 5),
          9,
        )
      }
      this.spark(u, v, 22, 32, amber, sin(p * Math.PI) * 0.9)
      return
    }
    const q = Math.min(1, p * 1.24)
    const tail = Math.max(0, q - Math.min(0.32, 51 / len))
    const height = (s) => 22 + (role < 0 ? 11 : 23) * (1 - s) + sin(Math.PI * s) * (role === 3 ? 9 : 17)
    const X = x + (u - x) * q,
      Y = y + (v - y) * q,
      Z = height(q)
    this.beam(
      x + (u - x) * tail,
      y + (v - y) * tail,
      height(tail),
      X,
      Y,
      Z,
      col,
      (1 - p * p) * 1.1,
      role === 3 ? 5 : 9,
    )
    this.spark(X, Y, Z, role === 3 ? 17 : 27, col, 1 - p * p)
    if (q === 1) this.spark(u, v, 25, 39, white, (1 - p) * 4)
  }
  // Emit energy along the perimeter. The centre remains readable during AoE.
  burst(x, y, r, p, col, stone = false) {
    const d = r * ease(p)
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12
      const u = x + cos(a) * d,
        v = y + sin(a) * d
      const h = (17 + (28 * (i % 3)) / 2) * sin(p * Math.PI)
      if (stone && i % 2 === 0)
        this.mesh('rock', u, v, h * 0.46, a + p * 3, 0.17 * (1 - p), [1, 0.8, 0.61], 2)
      this.spark(u, v, h + 4, 26, col, (1 - p) * 1.27)
      this.beam(
        x + cos(a) * d * 0.84,
        y + sin(a) * d * 0.84,
        h * 0.86,
        u,
        v,
        h + 5,
        col,
        (1 - p) * 0.82,
        9,
      )
    }
  }
  cast(id, x, y, r, u, v, p) {
    const f = 1 - p,
      col = tones[id[0]]
    if (['14', '24', '33', '34', '44'].includes(id)) {
      this.floor(
        'seal',
        x,
        y,
        (1 - f * f) * 44 + 61,
        id === '33' ? amber : mint,
        sin(p * Math.PI) * 0.72,
        p * 1.36,
      )
      return
    }
    if (id === '02' || id === '12' || id === '22') {
      if (id === '22') this.beam(x + 22, y, 238, x, y, 7, frost, 0.98 * f, 70, true)
      else
        this.beam(u, v, 47, x, y, 22, id === '12' ? frost : violet, 0.96 * f * f, Math.min(57, r), true)
      this.spark(x, y, 25, 64, violet, 0.92 * f)
      this.floor('spiral', x, y, 80 * ease(p), violet, 0.45 * f, -p * 3)
      return
    }
    if (id === '11' || id === '13' || id === '01') {
      this.floor('fire', x, y, r * 2.25 * ease(p), frost, f * 0.95, p * 0.4)
      for (let i = 0; i < 10; i++) {
        const a = (i * tau) / 10,
          scale = Math.min(1, p * 5) * f
        this.mesh('crystal', x + cos(a) * r * 0.8, y + sin(a) * r * 0.8, -5, a, 0.18 * scale, frost, 6)
      }
      if (id !== '01') return
    }
    if (id === '03' || id === '23') {
      if (id === '03' && p < 0.28) {
        const q = p / 0.28
        this.mesh('rock', x + 68 * (1 - q), y, 215 * (1 - q), p * 12, 0.38, [1.4, 0.52, 0.17], 1)
        this.beam(
          x + 68 * (1 - q),
          y,
          215 * (1 - q),
          x + 68 * (1.36 - q),
          y,
          215 * (1.36 - q),
          amber,
          1,
          23,
        )
        return
      }
      const q = id === '03' ? (p - 0.28) / 0.72 : p
      this.burst(x, y, r, q, amber, true)
      this.floor('fire', x, y, 2.22 * r * ease(q), amber, 1 - q)
      return
    }
    this.floor('fire', x, y, r * 2.19 * ease(p), red, f * 1.3, p * 0.72)
    this.floor('spiral', x, y, r * 1.16, amber, f * 0.5, -p * 2)
    this.burst(x, y, r * 0.75, p, amber)
  }
  draw(events, now, seat) {
    for (const { e, at } of events) {
      const [name, x, y, a, b, u, v] = e
      const age = now - at
      if (age < 0) continue
      const length = name === 'shot' ? 260 : name === 'arc' ? 315 : name === 'cast' ? 740 : 640
      const p = age / length,
        f = 1 - p
      if (p >= 1) continue
      if (name === 'shot') this.shot(x, y, a, b, u, p)
      else if (name === 'cast') this.cast(a, x, y, b, u, v, p)
      else if (name === 'arc') this.beam(x, y, 27, a, b, 27, violet, 0.96 * f, 37, true)
      else if (name === 'impact') {
        if (b) {
          this.beam(x, -295, 4, x, 295, 4, red, f, a * 1.55)
          this.beam(-460, y, 4, 460, y, 4, red, f, a * 1.55)
        } else this.floor('fire', x, y, a * 2.22, red, f)
        this.burst(x, y, a * 0.84, p, red)
      } else if (name === 'damage' && b === seat) {
        const point = this.view.project(x, y, (u ? 155 : 97) + p * 72)
        point.x += 14 + sin(x) * 10
        this.view.label(point, String(a), a > 200 ? '#ffe090' : '#fff7e6', Math.min(1, f * 3))
      } else if (name === 'interrupt' || name === 'revive') {
        this.view.label(
          this.view.project(x, y, 126 + 65 * p),
          name === 'revive' ? '救援成功' : '打断！',
          '#ffdc82',
          Math.min(1, f * 3),
        )
      } else if (name === 'bless') {
        for (let i = 0; i < 4; i++) {
          const angle = (i * tau) / 4 + p * 0.94
          this.spark(
            x + cos(angle) * 26,
            y + sin(angle) * 26,
            9 + 65 * p,
            24,
            i % 2 ? mint : amber,
            sin(p * Math.PI),
          )
        }
      } else if (name === 'kill' || name === 'dash') {
        for (let i = 0; i < 6; i++)
          this.spark(
            x + cos(i * 2.4) * 25 * p,
            y + sin(i * 2.4) * 25 * p,
            5 + ((i % 3) + 1) * p * 14,
            17,
            name === 'dash' ? frost : amber,
            f,
          )
      }
    }
  }
  warnings(zones) {
    for (const { x, y, r, left, total, cross } of zones) {
      const p = 1 - left / total
      if (!cross) this.fx(11, x, y, 2, r * 2.06, r * 2.06, red, 0.87, 0, p)
      else {
        const width = (axis) => Math.sqrt(Math.max(0, 1 - axis * axis))
        this.fx(12, 0, y, 2, 2 * field.x * width(y / field.y), 2.06 * r, red, 0.87, 0, p)
        this.fx(12, x, 0, 2, 2 * field.y * width(x / field.x), 2.06 * r, red, 0.87, Math.PI / 2, p)
      }
    }
  }
}
