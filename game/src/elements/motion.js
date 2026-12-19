import { HZ } from './rules.js'
const ms = 1000 / HZ
const clamp = (n, min, max) => Math.max(min, Math.min(max, n))
const idOf = (h) => (h.seat ? -h.seat : h.id)
const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))

// Keep the authoritative samples immutable. Commands can produce several snapshots
// of the same tick, but cannot rewind playback or restart a walk/attack cycle.
export class Motion {
  constructor() {
    this.tracks = new Map()
    this.tick = 0
  }
  sync(w, now, reset = false) {
    const fresh = reset || this.latest === undefined || this.phase !== w.phase || this.stage !== w.stage
    if (fresh) {
      this.tracks.clear()
      this.phase = w.phase
      this.stage = w.stage
      this.tick = this.latest = w.clock
      this.previous = this.received = now
    }
    if (w.clock < this.latest) return
    if (w.clock > this.latest) {
      this.latest = w.clock
      this.received = now
    }
    const seen = new Set()
    for (const h of [...w.heroes, ...w.enemies]) {
      const key = idOf(h)
      seen.add(key)
      let track = this.tracks.get(key)
      if (!track || track.role !== h.role) {
        track = {
          x: h.x,
          y: h.y,
          angle: h.angle,
          role: h.role,
          frames: [],
          stride: 0,
          chill: 0,
          clip: 'stand',
          time: 0,
          walkUntil: -1,
          attackEnd: -1,
          changedAt: -1,
        }
        this.tracks.set(key, track)
      }
      const frames = track.frames
      if (frames.at(-1)?.tick === w.clock) frames.pop()
      const prev = frames.at(-1)
      // A swing is a countdown on the server. Convert it to a continuous local
      // phase so both 10 Hz and 20 Hz snapshots play the same animation.
      const end = w.clock + h.swing
      const newSwing = h.swing > 0 && (!prev || end > prev.end)
      frames.push({
        tick: w.clock,
        x: h.x,
        y: h.y,
        angle: h.angle,
        walk: h.walk,
        freeze: h.freeze,
        start: newSwing ? w.clock - Math.max(0, 8 - h.swing) : prev?.start,
        end: h.swing > 0 ? end : (prev?.end ?? -1),
      })
      if (frames.length > 12) frames.shift()
    }
    for (const key of this.tracks.keys()) if (!seen.has(key)) this.tracks.delete(key)
  }
  advance(w, now, acc = 0) {
    const dt = clamp(now - this.previous, 0, 150)
    this.previous = now
    let target = this.latest - 1 + acc / ms
    if (w.team) {
      // Buffer one 10 Hz interval plus a small jitter margin. Drift is corrected
      // gradually; a late packet never reverses a character's previous step.
      const goal = this.latest - 2.5 + (now - this.received) / ms
      const error = goal - this.tick
      target = error > 5 ? goal : this.tick + (dt / ms) * clamp(1 + error * 0.13, 0.72, 1.22)
    }
    const tick = clamp(target, this.tick, this.latest)
    const delta = (tick - this.tick) * ms
    this.tick = tick
    for (const track of this.tracks.values()) sample(track, tick, delta)
    return tick * ms
  }
  get(h) {
    return this.tracks.get(idOf(h))
  }
}
function sample(track, tick, delta) {
  const frames = track.frames
  while (frames.length > 2 && frames[1].tick <= tick) frames.shift()
  const a = frames[0],
    b = frames[1] || a
  const alpha = clamp((tick - a.tick) / (b.tick - a.tick || 1), 0, 1)
  const x = a.x + (b.x - a.x) * alpha,
    y = a.y + (b.y - a.y) * alpha
  const dx = x - track.x,
    dy = y - track.y
  const distance = Math.hypot(dx, dy)
  track.x = x
  track.y = y
  const state = alpha >= 1 ? b : a
  const speed = delta > 0 ? (distance * 1000) / delta : 0
  const moving = speed > 14 && (b.walk || speed > 55)
  if (moving) {
    track.walkUntil = tick + 1.7
    track.stride += Math.min(distance, delta * 0.26)
  }
  // An auto-attack can set facing for just one tick in the middle of a run.
  // Use travel direction during locomotion and take the short turn across ±pi.
  const walking = tick < track.walkUntil
  const aim = moving ? Math.atan2(dy, dx) : walking ? track.angle : state.angle
  const turn = angleDelta(track.angle, aim)
  track.angle += clamp(turn * (1 - Math.exp(-delta / 58)), -delta * 0.014, delta * 0.014)
  track.chill += ((state.freeze ? 0.78 : 0) - track.chill) * (1 - Math.exp(-delta / 70))
  const attacking = state.start !== undefined && tick >= state.start && tick < state.end
  const clip = walking ? 'walk' : attacking ? 'attack' : 'stand'
  if (clip !== track.clip || (clip === 'attack' && state.end !== track.attackEnd)) {
    track.from = { clip: track.clip, time: track.time, weight: 0 }
    track.changedAt = tick
    track.clip = clip
    track.attackEnd = state.end
  }
  if (track.from) {
    const blend = clamp(((tick - track.changedAt) * ms) / 94, 0, 1)
    track.from.weight = blend * blend * (3 - 2 * blend)
    if (blend >= 1) track.from = null
  }
  track.swing = attacking ? clamp((tick - state.start) / (state.end - state.start), 0, 0.985) : 0
}

// Walk rate follows ground speed. Standing, attack and stride clocks are
// independent so returning to locomotion never samples an arbitrary wall time.
export function animate(track, model, height, id, time) {
  const clip = track.clip
  if (clip === 'walk')
    track.time = (track.stride / Math.max(52, height * 1.26)) * model.clips.walk.duration
  else if (clip === 'attack') track.time = track.swing * model.clips.attack.duration
  else track.time = time + id * 337
  return track.time
}
