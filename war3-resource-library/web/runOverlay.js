import { ground } from '../shared/placements.js'
import { castRange, kindOf, targetReason } from './runSkills.js'
import { flightPose } from './demo.js'
import { distance } from './navigation.js'
import { siteAt, constructionWorker } from './economy.js'
import { visible } from './vision.js'
import { itemTargetReason } from './itemTargets.js'
import { recoveryInfo } from './recovery.js'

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
  const focus = w.main()
  if (focus && !focus.dead && !focus.site && focus.skills) {
    const auras = focus.skills
      .filter((s) => s.rank)
      .map(recoveryInfo)
      .filter(Boolean)
    if (auras.length)
      ring(
        focus,
        auras[0].area,
        auras.length > 1 ? '#71ebd8' : auras[0].kind === 'mana' ? '#82bcff' : '#68ee98',
        true,
        0.75
      )
  }
  if (sim.paths)
    for (const a of w.get()) {
      if (a.dead || (!a.path.length && !a.following && !a.orders?.length)) continue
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
      if (a.path.length) ring(a.path.at(-1), a.radius, '#97efbf', true, 0.9)
      if (a.following) {
        const [tx, ty] = project(a.following, 4)
        c.save()
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(tx, ty)
        c.setLineDash([4, 6])
        c.strokeStyle = '#9edcfe'
        c.stroke()
        c.restore()
        ring(a.following, a.following.radius + 14, '#9edcfe', false)
      }
      if (a.orders?.length) {
        const leg = a.following || a.job?.target || a.path.at(-1) || a
        const nodes = [leg, ...a.orders.map((q) => q.target || q.point)]
        const points = nodes.map((o) => project(o, 7))
        c.save()
        c.beginPath()
        c.moveTo(...points[0])
        for (const p of points.slice(1)) c.lineTo(...p)
        c.strokeStyle = '#ffdd87'
        c.lineWidth = 1.8
        c.setLineDash([5, 4])
        c.stroke()
        c.setLineDash([])
        if (w.main() === a) {
          c.textAlign = 'center'
          c.textBaseline = 'middle'
          c.font = 'bold 12px sans-serif'
          points.forEach(([px, py], i) => {
            if (!i && leg === a) return
            c.beginPath()
            c.arc(px, py, 10, 0, Math.PI * 2)
            c.fillStyle = '#171c26'
            c.fill()
            c.stroke()
            c.fillStyle = '#ffe4a3'
            c.fillText(String(leg === a ? i : i + 1), px, py)
          })
        }
        c.restore()
      }
    }
  for (const a of w.get()) {
    if (!a.rally || a.dead) continue
    const [x, y] = project(a.rally, 4)
    ring(a.rally, Math.max(42, a.rally.target?.radius || 0), '#efce84', true)
    c.save()
    c.strokeStyle = '#ffe6b4'
    c.lineWidth = 2
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x, y - 37)
    c.stroke()
    c.fillStyle = '#f4b451'
    c.beginPath()
    c.moveTo(x, y - 36)
    c.lineTo(x + 18, y - 30)
    c.lineTo(x, y - 23)
    c.fill()
    c.restore()
  }
  if (sim.aim?.command === 'build' && w.pos) {
    const { a, id } = sim.aim
    const assigned = sim.aim.item ? null : constructionWorker(w, a, id, w.pos)
    const site = siteAt(sim, id, w.pos, assigned?.worker)
    if (!sim.aim.item && !assigned) site.reason = '没有可用的工人'
    const { x, y, rx, ry, reason } = site
    const color = reason ? '#ff8064' : '#81f7a3'
    const point = (i, j) => project({ x: x + i, y: y + j }, 3)
    c.save()
    c.beginPath()
    for (const [i, j] of [
      [-rx, -ry],
      [rx, -ry],
      [rx, ry],
      [-rx, ry],
    ]) {
      const [u, v] = point(i, j)
      c.lineTo(u, v)
    }
    c.closePath()
    c.strokeStyle = color
    c.fillStyle = color + '36'
    c.lineWidth = 1.8
    c.stroke()
    c.fill()
    c.lineWidth = 0.65
    c.strokeStyle = color + '74'
    c.beginPath()
    for (let i = -rx + 32; i < rx; i += 32) {
      c.moveTo(...point(i, -ry))
      c.lineTo(...point(i, ry))
    }
    for (let j = -ry + 32; j < ry; j += 32) {
      c.moveTo(...point(-rx, j))
      c.lineTo(...point(rx, j))
    }
    c.stroke()
    const [u, v] = point(0, -ry)
    c.font = 'bold 14px sans-serif'
    c.textAlign = 'center'
    c.fillStyle = color
    c.shadowColor = '#000'
    c.shadowBlur = 4
    c.fillText(reason || (assigned && w.selected.size > 1 ? '分派 1 名工人' : '可建造'), u, v + 19)
    c.restore()
    show({
      key: 'ghost',
      id,
      x,
      y,
      player: a.player,
      group: 'units',
      angle: 270,
      scale: [1, 1, 1],
      invalid: !!reason,
    })
  } else if (sim.aim && w.pos) {
    const { a, s } = sim.aim
    const spot = sim.hover || w.pos
    const range = s ? castRange(s) : sim.aim.skill?.levels[0].rng
    if (range > 0 && range < 4500) ring(a, range, '#f3db93', false, 0.84)
    const action = sim.aim.command
    const unit = s ? kindOf(s) !== 'point' : action !== 'patrol'
    const target = (unit && sim.hover) || w.pos
    const invalid =
      sim.aim.item && sim.hover
        ? itemTargetReason(sim.aim, sim.hover)
        : s && unit && targetReason(a, s, sim.hover)
    const color = invalid ? '#ff8376' : range && distance(a, target) > range ? '#ffd37a' : '#79efc9'
    ring(
      target,
      unit ? Math.max(45, (spot.radius || 35) + 10) : Math.max(42, s?.level.area || 0),
      color,
      true
    )
    const [x, y] = project(target)
    c.save()
    c.fillStyle = color
    c.shadowColor = '#111'
    c.shadowBlur = 4
    c.textAlign = 'center'
    c.font = 'bold 13px sans-serif'
    c.fillText(
      invalid ||
        (sim.aim.item && sim.hover ? sim.aim.item.name + ' → ' + sim.hover.row?.name : sim.aim.hint) ||
        s?.skill.name ||
        (action === 'rally' ? '集结至 ' : '') + (target.row?.name || '指定位置'),
      x,
      y - 26
    )
    c.restore()
  }
  for (const e of sim.effects) {
    if (!visible(sim, e.anchor || e.from || e)) continue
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
