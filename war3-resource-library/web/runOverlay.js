import { ground } from '../shared/placements.js'
import { castRange, kindOf, targetReason } from './runSkills.js'
import { flightPose } from './demo.js'
import { distance } from './navigation.js'

export function runOverlay(w, c, screen, position, show) {
  const sim = w.run,
    t = sim.time
  const z = (p) => ground(sim.m, p)
  const project = (p, height = 0) => screen(p.x, p.y, z(p) + height)
  const ring = (p, r, color, fill, alpha = 1) => {
    c.save()
    c.globalAlpha = alpha
    c.lineWidth = 1.7
    c.beginPath()
    for (let i = 0; i <= 64; i++) {
      const a = (i * Math.PI) / 32,
        [x, y] = project({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r }, 3)
      if (i) c.lineTo(x, y)
      else c.moveTo(x, y)
    }
    if (fill) {
      c.fillStyle = color + '20'
      c.fill()
    }
    c.strokeStyle = color
    c.stroke()
    c.restore()
  }
  if (sim.paths)
    for (const a of w.get()) {
      if (a.dead || !a.path.length) continue
      c.save()
      c.beginPath()
      const [x, y] = project(a)
      c.moveTo(x, y)
      for (const p of a.path) {
        const [px, py] = project(p, 4)
        c.lineTo(px, py)
      }
      c.strokeStyle = a.target ? '#ffb577' : '#a7f7cf'
      c.lineWidth = 1.6
      c.setLineDash([5, 5])
      c.stroke()
      c.restore()
      ring(a.path.at(-1), a.radius, '#97efbf', true, 0.9)
    }
  if (sim.aim && w.pos) {
    const { a, s } = sim.aim
    const spot = sim.hover || w.pos
    if (s && castRange(s) < 4500) ring(a, castRange(s), '#f3db93', false, 0.84)
    const unit = s && kindOf(s) !== 'point'
    const target = (unit && sim.hover) || w.pos
    const invalid = unit && targetReason(a, s, sim.hover)
    const color = invalid ? '#ff8376' : s && distance(a, target) > castRange(s) ? '#ffd37a' : '#79efc9'
    ring(target, unit ? (spot.radius || 45) + 10 : Math.max(42, s?.level.area || 0), color, true)
    const [x, y] = project(target)
    c.save()
    c.fillStyle = color
    c.shadowColor = '#111'
    c.shadowBlur = 4
    c.textAlign = 'center'
    c.font = 'bold 13px sans-serif'
    c.fillText(invalid || s?.skill.name || '指定位置', x, y - 26)
    c.restore()
  }
  for (const e of sim.effects) {
    const u = (t - e.start) / e.duration
    if (e.label) {
      const [x, y] = project(e, e.above)
      c.save()
      c.globalAlpha = Math.min(1, (1 - u) * 2)
      c.font = 'bold 15px sans-serif'
      c.textAlign = 'center'
      c.lineWidth = 3
      c.strokeStyle = '#0b0f14'
      c.strokeText(e.label, x, y - u * 32)
      c.fillStyle = e.color
      c.fillText(e.label, x, y - u * 32)
      c.restore()
    } else if (e.ring) ring(e, e.radius * (0.72 + 0.28 * u), e.color, true, 1 - u)
    else if (e.line) {
      const point = (a) => screen(a.x, a.y, position(a, a.row) + (a.row.impactZ || 60))
      const [x, y] = point(e.from),
        [x2, y2] = point(e.to)
      c.save()
      c.globalAlpha = Math.min(1, 3 * (1 - u))
      c.beginPath()
      c.moveTo(x, y)
      for (let i = 1; i < 13; i++) {
        const offset = Math.sin(i * 34 + Math.floor(t * 22) * 4) * 7
        c.lineTo(x + ((x2 - x) * i) / 13 + offset, y + ((y2 - y) * i) / 13 - offset)
      }
      c.lineTo(x2, y2)
      c.strokeStyle = e.color
      c.shadowColor = e.color
      c.shadowBlur = 12
      c.lineWidth = 5
      c.stroke()
      c.strokeStyle = '#fff'
      c.lineWidth = 1.5
      c.stroke()
      c.restore()
    } else if (e.model) {
      const base = { key: e.key, shot: true, angle: 0, model: e.model }
      if (e.flight) {
        const len = distance(e, e.to)
        const from = [e.x, e.y, z(e) + (e.from.stats.moveheight || 0) + (e.from.row.launch?.[2] || 68)]
        const to = [e.to.x, e.to.y, position(e.to, e.to.row) + (e.to.row?.impactZ || 0)]
        const {
          pos: [x, y, h],
          rotation,
        } = flightPose({ from, to, distance: len, arc: e.arc * len }, u)
        show({ ...base, x, y, z: h, rotation, mode: 'stand' })
      } else {
        const p = e.anchor || e
        show({
          ...base,
          x: p.x,
          y: p.y,
          z: (e.anchor ? position(p, p.row) : z(p)) + (e.above || 0),
          mode: e.mode || 'birth',
        })
      }
    }
  }
}
