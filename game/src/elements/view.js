import { gameById } from '../platform/catalog.js'
import { compact, loadAssets, progress } from '../view/3d/loading.js'
import { roles, stages, monsters, field } from './rules.js'
import { arenaLand } from './field.js'

const white = [1, 1, 1],
  mint = [0.18, 2, 1.45],
  red = [2.6, 0.14, 0.07],
  gold = [2.2, 1.24, 0.28]
const tones = [red, [0.23, 1.4, 2.8], [1.5, 0.5, 2.7], gold, mint]
const sp = 0.835,
  cp = Math.sqrt(1 - sp * sp),
  tau = Math.PI * 2
export async function initView(light) {
  let canvas = document.querySelector('#field')
  const small = light || compact()
  const assets = await loadAssets(small, gameById('elements').bundles)
  progress(89, '点亮遗迹')
  let gpu
  if (navigator.gpu && !light)
    try {
      const { renderer } = await import('../view/3d/renderer.js')
      gpu = await renderer(stages[0], canvas, assets, arenaLand)
    } catch (error) {
      console.warn(error)
      canvas.replaceWith((canvas = canvas.cloneNode(false)))
    }
  if (!gpu) {
    const { glRenderer } = await import('../view/3d/webgl.js')
    gpu = await glRenderer(stages[0], canvas, assets, arenaLand)
  }
  assets.release()
  progress(100, '远征就绪', gpu.name)
  return new View(gpu, canvas, small)
}
class View {
  constructor(gpu, canvas, small) {
    this.canvas = canvas
    this.gpu = gpu
    this.small = small
    this.ctx = document.querySelector('#marks').getContext('2d')
    this.points = new Map()
    this.fx = []
    this.stage = 0
  }
  dispose() {
    this.gpu.dispose()
  }
  resize(camp) {
    const W = innerWidth,
      H = innerHeight,
      dpr = Math.min(devicePixelRatio || 1, this.small ? 1.5 : 2)
    const vertical = W < H * 0.86
    const bottom = camp
      ? document.querySelector('#camp').offsetHeight + 20
      : vertical
        ? 128
        : H < 510
          ? 72
          : 107
    const top = H < 510 ? 55 : vertical ? 120 : 98
    this.gpu.resize(W, H, dpr)
    const marks = this.ctx.canvas
    marks.width = W * dpr
    marks.height = H * dpr
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const k = camp
      ? Math.min(W / 560, (H - bottom - top) / 288)
      : Math.min(W / (vertical ? 650 : 992), (H - bottom - top) / (vertical ? 845 : 552))
    Object.assign(this, {
      W,
      H,
      camp,
      k: Math.max(0.24, k),
      c: vertical ? 0 : 1,
      s: vertical ? 1 : 0,
      cx: W / 2,
      cy: top + (H - bottom - top) * 0.5 + Math.max(0.24, k) * (camp ? 9 : 16),
    })
  }
  vector(x, y) {
    return { x: this.c * x + this.s * y, y: -this.s * x + this.c * y }
  }
  unproject(x, y) {
    return this.vector((x - this.cx) / this.k, (y - this.cy) / this.k / sp)
  }
  project(x, y, z = 0) {
    return {
      x: this.cx + this.k * (this.c * x - this.s * y),
      y: this.cy + this.k * (sp * (this.s * x + this.c * y) - cp * z),
    }
  }
  sync(w, now, reset) {
    if (reset || this.stage !== w.stage || this.phase !== w.phase) {
      this.points.clear()
      this.fx = []
      this.phase = w.phase
    }
    if (w.stage !== this.stage) {
      this.stage = w.stage
      this.gpu.setMap(stages[w.stage])
    }
    const next = new Map()
    for (const h of [...w.heroes, ...w.enemies]) {
      const key = h.seat ? -h.seat : h.id
      const p = this.points.get(key)
      const snap = !p || Math.hypot(h.x - p.x, h.y - p.y) > 80
      next.set(key, { x: snap ? h.x : p.x, y: snap ? h.y : p.y, dx: h.x, dy: h.y })
    }
    this.points = next
    this.last = now
    for (const e of w.events) this.fx.push({ e, at: now })
  }
  draw(w, seat, now) {
    const camp = w.phase === 'ready'
    if (innerWidth !== this.W || innerHeight !== this.H || camp !== this.camp) this.resize(camp)
    const { gpu, W, H, k, c, s, cx, cy, ctx } = this
    const { drawMesh: mesh, sprite: fx } = gpu
    const current = stages[w.stage],
      t = now * 0.001,
      tint = current.tint
    const ring = (x, y, size, col, a = 1, angle = 0, id = 2) =>
      fx(0, x, y, 1, size, size, col, a, angle, id)
    const glow = (x, y, z, size, col, a = 1) => fx(1, x, y, z, size, size, col, a)
    const line = (x, y, u, v, z, col, alpha, width = 7) =>
      fx(
        4,
        (x + u) * 0.5,
        (y + v) * 0.5,
        z,
        Math.hypot(x - u, y - v),
        width,
        col,
        alpha,
        Math.atan2(v - y, u - x),
      )
    ctx.clearRect(0, 0, W, H)
    for (const o of gpu.land) {
      const [, x, y, z] = o
      const px = cx + k * (c * x - s * y),
        py = cy + k * (sp * (s * x + c * y) - cp * z)
      if (px < -86 * k || px > W + 86 * k || py < -74 * k || py > H + 188 * k) continue
      mesh(...o)
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * tau) / 8,
        x = Math.cos(a) * 492,
        y = Math.sin(a) * 320
      if (i % 2) {
        mesh('lion', x, y, -12, a + Math.PI, 0.32, white, 1)
      } else {
        mesh('gate', x, y, -4, a + Math.PI, 0.24, tint, 4)
        fx(5, x * 0.96, y * 0.96, 35, 82, 90, tint, 0.7)
      }
      for (const side of [-1, 1]) {
        const u = x * 0.98 + Math.sin(a) * side * 58,
          v = y * 0.98 - Math.cos(a) * side * 58
        mesh('crystal', u, v, -4, a, 0.128, tint, 6)
        glow(u, v, 29, 43, tint, 0.77)
        ring(u, v, 46, tint, 0.76, a + t * 0.25)
      }
    }
    ring(0, 0, 288, tint, 0.34, -t * 0.03)
    if (camp) {
      for (const side of [-1, 1]) {
        for (const depth of [-118, 86]) {
          const { x, y } = this.vector(side * 225, depth)
          mesh('brazier', x, y, 0, 0, 0.78, gold, 1)
          glow(x, y, 43, 73, gold, 1 + 0.22 * Math.sin(t * 8 + depth))
          fx(2, x, y, 38, 25, 54, red, 0.85)
        }
        const { x, y } = this.vector(side * 186, -120)
        mesh('banner', x, y, 1, 1.6 - s * 1.57, 0.7, tint, 1)
      }
    }
    const mix = Math.min(1, Math.max(0, (now - this.last) / (w.team ? 100 : 50)))
    const active = w.heroes[seat - 1]
    const others = w.heroes.filter((u) => u !== active)
    for (const h of [...w.enemies, ...w.heroes]) {
      const me = h === active,
        hero = !!h.seat
      const p = this.points.get(hero ? -h.seat : h.id)
      let x = p.x + (p.dx - p.x) * mix,
        y = p.y + (p.dy - p.y) * mix,
        angle = h.angle
      if (camp) {
        const j = others.indexOf(h)
        const pos = this.vector(me ? 0 : [-119, 0, 119][j], me ? 96 : j === 1 ? -73 : -9)
        x = pos.x
        y = pos.y
        angle = (Math.PI / 2) * (1 - s) + (me ? -0.21 : [-1, 0, 1][j] * 0.38)
      }
      const key = hero ? roles[h.role].model : h.boss ? current.model : monsters[h.kind][1]
      const col = hero ? roles[h.role].tone : h.boss ? tint : red
      const z = hero ? (camp ? (me ? 132 : 103) : 72) : h.boss ? 126 : [44, 34, 57, 48, 47, 42][h.kind]
      const model = gpu.models[key],
        scale = z / (model.size[2] * (model.scale || 1))
      if (!h.hp) {
        ring(x, y, 92, gold, 1, t)
        const a = this.project(x, y)
        this.label(a, '✚ ' + Math.round((h.rescue * 100) / 36) + '%', '#ffdc84')
        continue
      }
      if (camp) mesh('plinth', x, y, 0, 0, me ? 1.55 : 1.2, white, 8)
      const floor = camp ? 12 : 0
      fx(0, x, y, floor + 0.6, z, z, white, 0.8, 0, 4)
      if (hero || h.boss) ring(x, y, z * 1.28, col, me ? 0.98 : 0.69, t * 0.28)
      if (me) {
        fx(0, x, y, floor + 2, z * 1.19, z * 1.19, mint, 0.95, -t * 0.4, 5)
        fx(3, x, y, floor + z + 14 + Math.sin(t * 3) * 4, 30, 10, mint, 1.3)
      }
      if (!hero && h.id === active.lock) ring(x, y, z * 1.53, red, 1, t, 5)
      const clip = h.swing ? 'attack' : h.walk ? 'walk' : 'stand'
      const time = h.swing
        ? ((9 - h.swing) * model.clips.attack.duration) / 10
        : now + (h.id || h.seat) * 337
      mesh(
        key,
        x,
        y,
        floor,
        angle,
        scale,
        h.hurt ? [2.8, 0.1, 0.1] : col,
        hero ? 0 : 5,
        clip,
        time,
        h.freeze ? 1 : 0,
      )
      if (h.exposed) fx(3, x, y, z + 13, 28, 8, tones[2], 1)
      if (h.burn) glow(x, y, z * 0.5, z, red, 0.94)
      if (h.shield || h.immune)
        fx(3, x, y, z * 0.45, z * 1.16, z * 1.13, h.immune ? white : tones[1], 0.95)
      if (!camp && (hero || h.hp < h.max))
        fx(6, x, y, z + 4, Math.max(44, z * 0.84), 5, hero ? mint : red, 1, 0, h.hp / h.max)
      if (camp) {
        const a = this.project(x, y, floor - 6)
        this.label(
          a,
          (me ? '◆ ' : h.online ? 'P' + h.seat + ' · ' : '') + roles[h.role].name,
          me ? '#96ffda' : '#fff4d6',
        )
        for (let i = 0; i < 10; i++) {
          const a = t + i * 2.4
          glow(x + Math.cos(a) * z * 0.4, y + Math.sin(a) * z * 0.4, (i * 17 + t * 17) % z, 10, col, 0.9)
        }
      }
    }
    if (active.to) ring(active.to.x, active.to.y, 36, mint, 1, t * 2, 5)
    this.fx = this.fx.filter(({ at }) => now - at < 680)
    for (const { e, at } of this.fx) {
      const [name, x, y, a, b, u, v] = e
      const age = now - at,
        p = age / 680,
        f = 1 - p
      if (name === 'shot') {
        const tone = u === -1 ? red : roles[u].tone
        const q = Math.min(1, p * 3),
          dx = a - x,
          dy = b - y
        const endX = x + dx * q,
          endY = y + dy * q
        if (q < 1) {
          line(endX - dx * 0.22, endY - dy * 0.22, endX, endY, 34, tone, 0.98, 5)
          glow(endX, endY, 34, 27, tone, 1.22)
        } else glow(a, b, 27, 37, tone, f * f)
      } else if (name === 'cast') {
        const tone = tones[a[0]]
        ring(x, y, 2 * b * (0.55 + p * 0.6), tone, f, t)
        glow(x, y, 36, b, tone, f)
        if (a === '11' || a === '13' || a === '01')
          mesh('nova', x, y, 4, 0, b / 133, tones[1], 6, 'birth', age)
        else if (a === '00' || a === '03') mesh('bomb', x, y, 5, 0, 1.6, red, 6, 'birth', age)
        if (a.includes('2')) line(u, v, x, y, 40, tones[2], f, 13)
        for (let i = 0; i < 9; i++)
          fx(
            2,
            x + Math.sin(i * 2.4) * p * b,
            y + Math.cos(i * 2.4) * p * b,
            18 + Math.sin(p * Math.PI) * 40,
            11,
            26,
            tones[a[1]],
            f,
            t + i,
          )
      } else if (name === 'arc') line(x, y, a, b, 40, tones[2], f, 14)
      else if (name === 'impact') {
        if (b) {
          line(x, -300, x, 300, 8, red, f, a * 2)
          line(-460, y, 460, y, 8, red, f, a * 2)
        } else ring(x, y, a * 2, red, f, 0, 5)
        glow(x, y, 28, a * 1.6, red, f)
      } else if (name === 'damage' && b === seat) {
        const point = this.project(x, y, (u ? 117 : 61) + p * 82)
        this.label(point, String(a), a > 200 ? '#ffe090' : '#fff7e6')
      } else if (name === 'interrupt' || name === 'revive') {
        this.label(
          this.project(x, y, 100 + 60 * p),
          name === 'revive' ? '救援成功' : '打断！',
          '#ffdc82',
        )
      } else if (name === 'kill' || name === 'bless' || name === 'dash') {
        glow(x, y, 22 + 68 * p, 65, name === 'bless' ? mint : name === 'dash' ? tones[1] : gold, f)
      }
    }
    this.warnings(w.zones)
    gpu.flush(
      new Float32Array([
        (2 * k) / W,
        (2 * k) / H,
        (2 * cx) / W - 1,
        1 - (2 * cy) / H,
        c,
        s,
        sp,
        cp,
        0,
        0,
        t,
        k,
        0,
        0,
        -1,
        current.index,
      ]),
    )
  }
  label(point, text, color) {
    const g = this.ctx
    g.font = 'bold ' + (this.W < 700 ? 12 : 14) + 'px sans-serif'
    g.textAlign = 'center'
    g.lineWidth = 4
    g.strokeStyle = '#08101a'
    g.strokeText(text, point.x, point.y)
    g.fillStyle = color
    g.fillText(text, point.x, point.y)
  }
  warnings(zones) {
    if (!zones.length) return
    const { ctx: g, k, c, s, cx, cy } = this
    g.save()
    g.transform(k * c, k * s * sp, -k * s, k * c * sp, cx, cy)
    g.beginPath()
    g.ellipse(0, 0, field.x, field.y, 0, 0, tau)
    g.clip()
    for (const { x, y, r, left, total, cross } of zones) {
      const p = 1 - left / total
      g.lineWidth = 2 / k
      g.strokeStyle = '#ff4946'
      for (const scale of [1, p]) {
        g.beginPath()
        if (!cross) g.arc(x, y, r * scale, 0, tau)
        else {
          g.rect(-500, y - r * scale, 1000, r * 2 * scale)
          g.rect(x - r * scale, -300, r * 2 * scale, 600)
        }
        g.fillStyle = 'rgba(255,20,0,' + (scale === 1 ? 0.15 : 0.22) + ')'
        g.fill()
        if (scale === 1) g.stroke()
      }
    }
    g.restore()
  }
}
