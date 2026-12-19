import { gameById } from '../platform/catalog.js'
import { compact, loadAssets, progress } from '../view/3d/loading.js'
import { roles, stages, monsters, edge, HZ } from './rules.js'
import { BattleEffects } from './effects.js'
import { arenaLand } from './field.js'
import { Motion, animate } from './motion.js'

const white = [1, 1, 1],
  mint = [0.18, 2, 1.45],
  red = [2.6, 0.14, 0.07],
  gold = [2.2, 1.24, 0.28]
const sp = 0.755,
  cp = Math.sqrt(1 - sp * sp),
  tau = Math.PI * 2
function bodyHeight(h, me = false) {
  if (h.seat) return me ? 94 : h.role === 1 ? 93 : 83
  return h.boss ? 130 : (h.elite ? 1.33 : 1) * [51, 37, 60, 52, 55, 48][h.kind]
}
function deathTime(model, progress) {
  const seq = model.clips.death
  return Math.max(0, Math.min(progress, 1 - 1 / seq.samples)) * seq.duration
}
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
    this.motion = new Motion()
    this.effects = new BattleEffects(this)
    this.near = true
    try {
      this.near = localStorage.getItem('elements.camera') !== 'wide'
    } catch {}
    this.fx = []
    this.fallen = []
    this.lastEnemies = []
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
      : this.desktop
        ? Math.min(134, Math.max(80, H * 0.18))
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
      : Math.min(W / (vertical ? 638 : 980), (H - bottom - top) / (vertical ? 791 : 535)) *
        (this.near ? (H < 510 ? 1.38 : 1.21) : 1)
    Object.assign(this, {
      W,
      H,
      camp,
      k: Math.max(0.24, k),
      c: vertical ? 0 : 1,
      s: vertical ? 1 : 0,
      span: H - top - bottom,
      midpoint: top + (H - bottom - top) * 0.5 + Math.max(0.24, k) * (camp ? 12 : 23),
      panX: 0,
      panY: 0,
      lastPan: null,
    })
  }
  camera(active, clock) {
    const { c, s, k, W, span } = this
    if (this.near && !this.camp) {
      const { x, y } = this.motion.get(active)
      // Move only near a screen edge. Low-pass the pan so a dodge or a
      // knockback does not jolt the entire scene.
      const edge = (value, half) => Math.sign(value) * Math.max(0, Math.abs(value) - half * 0.65)
      const dt = this.lastPan == null ? 1000 : Math.max(0, clock - this.lastPan)
      const blend = 1 - Math.exp(-dt / 123)
      this.panX += (edge(k * (c * x - s * y), W * 0.5) - this.panX) * blend
      this.panY += (edge(k * sp * (s * x + c * y), span * 0.5) - this.panY) * blend
      this.lastPan = clock
    }
    this.cx = W * 0.5 - this.panX
    this.cy = this.midpoint - this.panY
  }
  setNear(value) {
    this.near = value
    try {
      localStorage.setItem('elements.camera', value ? 'near' : 'wide')
    } catch {}
    this.W = 0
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
      this.fx = []
      this.fallen = []
      this.lastEnemies = []
      this.phase = w.phase
    }
    if (w.stage !== this.stage) {
      this.stage = w.stage
      this.gpu.setMap(stages[w.stage])
    }
    // Dead mobs drop out of authoritative snapshots immediately. Keep a
    // short, untargetable pose at the last rendered position for the fall.
    const alive = w.enemies.filter((e) => e.hp > 0)
    const nowAlive = new Set(alive.map((e) => e.id))
    const at = (w.clock * 1000) / HZ
    for (const old of this.lastEnemies)
      if (!nowAlive.has(old.id)) {
        const p = this.motion.get(old)
        this.fallen.push({ at, p, old })
      }
    this.lastEnemies = alive
    this.motion.sync(w, now, reset)
    for (const h of w.heroes) {
      const p = this.motion.get(h)
      if (h.hp) p.down = null
      else p.down ??= at
    }
    for (const e of w.events) this.fx.push({ e, at: (w.clock * 1000) / HZ })
  }
  draw(w, seat, now, acc) {
    const clock = this.motion.advance(w, now, acc)
    if (w.phase !== 'ready') now = clock
    const camp = w.phase === 'ready'
    if (innerWidth !== this.W || innerHeight !== this.H || camp !== this.camp) this.resize(camp)
    this.camera(w.heroes[seat - 1], clock)
    const { gpu, W, H, k, c, s, cx, cy, ctx } = this
    const { drawMesh: mesh, sprite: fx } = gpu
    const current = stages[w.stage],
      t = now * 0.001,
      tint = current.tint
    const ring = (x, y, size, col, a = 1, angle = 0) =>
      this.effects.floor('seal', x, y, size, col, a, angle)
    const glow = (x, y, z, size, col, a = 1) => fx(1, x, y, z, size, size, col, a)
    ctx.clearRect(0, 0, W, H)
    for (const o of gpu.land) {
      const [, x, y, z] = o
      const px = cx + k * (c * x - s * y),
        py = cy + k * (sp * (s * x + c * y) - cp * z)
      if (px < -86 * k || px > W + 86 * k || py < -74 * k || py > H + 188 * k) continue
      mesh(...o)
    }
    const portals = [4, 4, 2, 4, 5][w.stage]
    for (let i = 0; i < portals; i++) {
      const a = (i * tau) / portals + [0, Math.PI / 4, 0, 0, -Math.PI / 2][w.stage]
      const { x, y } = edge(w.stage, a, 1.068)
      mesh('gate', x, y, -7, a + Math.PI, 0.24, tint, 4)
      fx(5, x * 0.96, y * 0.96, 35, 74, 82, tint, camp ? 0.48 : 0.25)
      if (w.stage !== 3)
        for (const side of [-1, 1]) {
          const { x: u, y: v } = edge(w.stage, a + side * 0.15, 1.047)
          mesh('crystal', u, v, -4, a, 0.128, tint, 6)
          glow(u, v, 29, 43, tint, 0.77)
        }
    }
    if (!camp)
      for (const [x, y, r] of current.pads) {
        const color = current.color
        this.effects.floor(
          ['seal', 'fire', 'spiral', 'seal', 'curse'][w.stage],
          x,
          y,
          r * 2.14,
          color,
          0.54 + 0.08 * Math.sin(t * 2),
          t * 0.34,
        )
        fx(10, x, y, 1.3, r * 2, r * 2, color, 0.55)
        for (let j = 0; j < 5; j++) {
          const a = (j * tau) / 5 + t * 0.39
          const v = (t * 0.57 + j * 0.2) % 1
          this.effects.spark(
            x + r * 0.84 * Math.cos(a),
            y + r * 0.84 * Math.sin(a),
            3 + 26 * v,
            12,
            color,
            Math.sin(v * Math.PI),
          )
        }
      }
    this.effects.floor('seal', 0, 0, 279, tint, camp ? 0.19 : 0.063, -t * 0.045)
    this.effects.warnings(w.zones)
    const bars = []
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
    this.fallen = this.fallen.filter(({ at }) => now - at < 930)
    for (const { at, p, old } of this.fallen) {
      const key = old.boss ? current.model : monsters[old.kind][1]
      const model = gpu.models[key],
        h = bodyHeight(old)
      const fall = Math.max(0, (now - at) / 930)
      const scale = h / (model.size[2] * (model.scale || 1))
      mesh(
        key,
        p.x,
        p.y,
        -h * Math.max(0, fall - 0.64) * 2.83,
        p.angle,
        scale,
        red,
        5,
        'death',
        deathTime(model, fall * 1.4),
      )
    }
    const active = w.heroes[seat - 1]
    const others = w.heroes.filter((u) => u !== active)
    for (const h of [...w.enemies, ...w.heroes]) {
      const me = h === active,
        hero = !!h.seat
      const p = this.motion.get(h)
      let { x, y, angle } = p
      if (camp) {
        const j = others.indexOf(h)
        const pos = this.vector(me ? 0 : [-119, 0, 119][j], me ? 96 : j === 1 ? -73 : -9)
        x = pos.x
        y = pos.y
        angle = (Math.PI / 2) * (1 - s) + (me ? -0.21 : [-1, 0, 1][j] * 0.38)
      }
      const key = hero ? roles[h.role].model : h.boss ? current.model : monsters[h.kind][1]
      const col = hero ? roles[h.role].tone : h.boss ? tint : red
      const z = camp ? (me ? 132 : 103) : bodyHeight(h, me)
      const model = gpu.models[key],
        scale = z / (model.size[2] * (model.scale || 1))
      if (!h.hp) {
        if (!hero) continue
        mesh(key, x, y, 0, angle, scale, col, 0, 'death', deathTime(model, (now - p.down) / 780))
        ring(x, y, 92, gold, 0.52, t * 0.7)
        const a = this.project(x, y)
        this.label(a, '✚ ' + Math.round((h.rescue * 100) / 36) + '%', '#ffdc84')
        continue
      }
      if (h.elite) {
        ring(x, y, z * 1.31, gold, 0.52, -t * 0.85)
        const pt = this.project(x, y, z * 1.08)
        this.label({ x: pt.x, y: pt.y - 18 }, current.elite, '#ffdc74')
      }
      if (camp) mesh('plinth', x, y, 0, 0, me ? 1.55 : 1.2, white, 8)
      const floor = camp ? 12 : 0
      fx(0, x, y, floor + 0.6, z, z, white, 0.8, 0, 4)
      if (camp)
        fx(7, x, y, floor + 1, z * 1.16, z * 1.16, col, me ? 0.59 : 0.39, t * 0.51, gpu.layers.seal)
      else this.effects.actor(h, p, z, t, me, h.id === active.lock)
      const time = animate(p, model, z, h.id || h.seat, now)
      mesh(key, x, y, floor, angle, scale, col, hero ? 0 : 5, p.clip, time, p.chill, 1, p.from)
      if (!camp && !h.boss) {
        const point = this.project(x, y, z * (key === 'shade' ? 0.68 : 1.04))
        bars.push({ h, me, point, track: p })
      }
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
    if (active.to) fx(10, active.to.x, active.to.y, 1, 35, 35, mint, 0.85)
    this.fx = this.fx.filter((item) => now - item.at < 740)
    this.effects.draw(this.fx, now, seat)
    if (this.aim && !camp) this.guide(active)
    this.health(bars, clock)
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
  guide(hero) {
    const g = this.ctx,
      a = this.aim,
      origin = this.motion.get(hero)
    const dest =
      a.mode === 'self'
        ? origin
        : a.mode === 'dash'
          ? { x: origin.x + a.dir.x * 106, y: origin.y + a.dir.y * 106 }
          : a
    const s = this.project(origin.x, origin.y),
      d = this.project(dest.x, dest.y)
    const col = a.cancel ? '#ff654b' : '#70faff'
    g.save()
    g.lineWidth = 2
    g.strokeStyle = col
    g.fillStyle = col + '22'
    const circle = (p, r) => {
      g.beginPath()
      g.ellipse(p.x, p.y, r * this.k, r * this.k * sp, 0, 0, tau)
      g.stroke()
      g.fill()
    }
    if (a.mode === 'attack') {
      circle(s, a.r)
      circle(d, 23)
      g.restore()
      return
    }
    if (a.mode !== 'self') {
      g.setLineDash([5, 6])
      circle(s, a.mode === 'dash' ? 106 : 420)
      g.setLineDash([])
      g.beginPath()
      g.moveTo(s.x, s.y)
      g.lineTo(d.x, d.y)
      g.stroke()
    }
    circle(d, a.r)
    g.restore()
  }
  label(point, text, color, alpha = 1) {
    const g = this.ctx
    g.globalAlpha = alpha
    g.font = 'bold ' + (this.W < 700 ? 12 : 14) + 'px sans-serif'
    g.textAlign = 'center'
    g.lineWidth = 4
    g.strokeStyle = '#08101a'
    g.strokeText(text, point.x, point.y)
    g.fillStyle = color
    g.fillText(text, point.x, point.y)
    g.globalAlpha = 1
  }
  health(bars, clock) {
    const g = this.ctx
    const occupied = []
    bars.sort(
      (a, b) =>
        Number(b.me) - Number(a.me) ||
        Number(!!b.h.seat) - Number(!!a.h.seat) ||
        (a.h.seat ?? a.h.id) - (b.h.seat ?? b.h.id),
    )
    for (const { h, me, point, track } of bars) {
      const size = Math.min(1.3, Math.max(0.63, this.k))
      const width = Math.round((me ? 62 : h.seat ? 53 : h.boss ? 80 : 37) * size)
      const height = me ? 7 : h.seat || h.boss ? 6 : 4
      const x = Math.round(point.x - width / 2)
      const baseline = Math.round(point.y - height - 6)
      let y = baseline
      for (
        let i = 0;
        i < 4 &&
        occupied.some((b) => x < b.right && x + width > b.left && y < b.bottom && y + height > b.top);
        i++
      )
        y -= height + 4
      occupied.push({ left: x - 1, right: x + width + 1, top: y - 2, bottom: y + height + 2 })
      // Keep the slot stable when two labels graze, and ease it back once clear.
      const lift = baseline - y
      if (lift >= (track.barLift ?? 0)) track.holdUntil = clock + 135
      if (clock > track.holdUntil || track.barLift === undefined || lift > track.barLift)
        track.barLift = lift
      const dt = Math.max(0, clock - (track.lastBar ?? clock))
      track.offset = Math.max(
        lift,
        track.barLift + ((track.offset ?? lift) - track.barLift) * Math.exp(-dt / 60),
      )
      track.lastBar = clock
      y = baseline - Math.round(track.offset)
      g.fillStyle = '#091115'
      g.fillRect(x, y, width, height)
      g.fillStyle = me ? '#96f45b' : h.seat ? '#41cd9b' : h.boss ? '#ff7756' : '#ed5943'
      g.fillRect(x + 1, y + 1, Math.ceil(((width - 2) * h.hp) / h.max), height - 2)
      if (h.shield) {
        g.fillStyle = '#90edff'
        g.fillRect(x + 1, y + height - 2, Math.floor(((width - 2) * h.shield) / h.max), 2)
      }
      if (h.seat) {
        g.fillStyle = '#101e26'
        g.beginPath()
        g.arc(x - 7, y + height / 2, 8, 0, tau)
        g.fill()
        g.strokeStyle = me ? '#f4d490' : '#71bbbe'
        g.lineWidth = 1
        g.stroke()
        g.fillStyle = '#fff'
        g.textAlign = 'center'
        g.font = 'bold 10px sans-serif'
        g.fillText(h.level, x - 7, y + height / 2 + 3)
      }
      if (me) {
        g.fillStyle = '#ffe6a1'
        g.beginPath()
        g.moveTo(point.x - 6, y - 10)
        g.lineTo(point.x + 6, y - 10)
        g.lineTo(point.x, y - 3)
        g.closePath()
        g.lineWidth = 2
        g.strokeStyle = '#3d2d11'
        g.stroke()
        g.fill()
      }
    }
  }
}
