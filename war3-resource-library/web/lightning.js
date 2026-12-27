import { resolveTexture } from '../shared/catalog.js'

// Index 0 is the caster. Other indices identify the same unit in the bolt
// path, its impact animation and the target layout.
export function lightningPlan(skill, level, release, targets = 8) {
  const raw = skill.lightning || level.lightning
  if (!raw) return
  const ids = raw.split(',').map((s) => s.trim())
  const { code } = skill
  const { dataa, datab } = level.data
  const drain = code === 'AHdr'
  const chain = code === 'AOcl' || code === 'AOhw'
  const fork = code === 'ANfl'
  const link = code === 'Aspl'
  const flare = code === 'Amfl'
  const channel = drain || code === 'Amls'
  // The three Drain entries and both triples of buff IDs are ordered
  // combined / life / mana. Only one pair of emitters is active.
  const variant = drain && !(dataa && datab) ? (datab ? 2 : 1) : 0
  const primary = ids[variant] || ids[0]
  const targetLimit = chain || fork || link ? datab || 1 : 1
  const count = Math.max(1, Math.min(8, targets, targetLimit))
  // The 1.27 damage events for Chain Lightning arrive 250 ms after the
  // spell effect, then every 250 ms. All fork hits share the cast timestamp.
  const jump = 0.25
  const flight = code === 'Alit' ? 450 / (skill.missileSpeed || 1500) : 0
  const lifetime = channel || fork ? level.dur : code === 'ANfd' ? datab : code === 'Alit' ? 0.35 : 0.8
  const bolts = Array.from({ length: count }, (_, i) => {
    const start = release + (chain ? i * jump : flare ? 1 : 0)
    return {
      id: chain && i ? ids[1] || primary : primary,
      from: chain ? i : link && i ? 1 : 0,
      to: i + 1,
      start,
      impact: start + (code === 'AOcl' ? jump : flight),
      lifetime,
    }
  })
  const effects = []
  for (const fx of level.effects) {
    if (fx.role === '投射物' && !flight) continue
    const caster = drain
      ? fx.source === level.status[variant]
      : fx.role === '施法者' || (flare && fx.source === 'Bmfl')
    if (drain && !caster && fx.source !== level.status[variant + 3]) continue
    effects.push({
      ...fx,
      caster,
      persistent: channel || (flare && caster) || (link && fx.source !== skill.id),
    })
  }
  return {
    bolts,
    effects,
    targetLimit,
    flight,
    channel: channel || flare,
    friendly: link || code === 'AOhw',
    target: code === 'Amls' ? 'hgry' : drain || flare || code === 'AEmb' ? 'hsor' : 'hfoo',
    duration: Math.max(3.5, bolts.at(-1).start + Math.max(lifetime + 1, 2)),
  }
}

export function boltAlpha(bolt, time) {
  const age = time - bolt.start
  if (age < 0 || age >= bolt.lifetime) return 0
  return Math.min(1, (bolt.lifetime - age) / Math.min(0.5, bolt.lifetime * 0.75))
}

// Build a camera-facing triangle strip. Using demo time for both noise and UV
// offsets makes scrubbing, pausing and slow motion independent of frame rate.
export function boltStrip(out, a, b, view, style, age, seed) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2]
  const length = Math.hypot(dx, dy, dz)
  const x = dy * view[2] - dz * view[1]
  const y = dz * view[0] - dx * view[2]
  const z = dx * view[1] - dy * view[0]
  const normal = Math.hypot(x, y, z)
  if (normal < 0.001) return 0
  const steps = Math.min(32, Math.max(3, Math.ceil(length / style.segment)))
  let offset = 0
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const noise = Math.sin(i * 12.3 + seed * 5.2 + age * 19) * 0.6 + Math.cos(i * 3.7 - age * 32 + seed) * 0.4
    const jitter = Math.sin(t * Math.PI) * noise * style.noise * Math.min(length, 440)
    const half = style.width * (i === 0 || i === steps ? 0.15 : 0.5)
    const u = (t * length) / (style.width * 4) - age * style.scroll
    for (let side = 0; side < 2; side++) {
      const scale = (jitter + (side ? half : -half)) / normal
      out[offset++] = a[0] + dx * t + scale * x
      out[offset++] = a[1] + dy * t + scale * y
      out[offset++] = a[2] + dz * t + scale * z
      out[offset++] = u
      out[offset++] = side
    }
  }
  return offset / 5
}

export async function boltRenderer(scene, db, bolts, anchors, load) {
  const { gl, webgl } = scene.viewer
  const styles = new Map()
  for (const { id } of bolts) {
    if (styles.has(id)) continue
    const style = db.mechanics.lightning?.[id]
    if (!style) throw Error('缺少闪电数据 ' + id + '，请重新转换基础数据')
    const row = resolveTexture(db.textureIndex, style.texture)
    const texture = row && (await load(row.file))
    if (!texture) throw Error('找不到闪电贴图 ' + style.texture)
    styles.set(id, { ...style, texture })
  }
  const shader = webgl.createShader(
    `attribute vec3 position;
     attribute vec2 uv;
     uniform mat4 vp;
     varying vec2 texCoord;
     void main() {
       texCoord = uv;
       gl_Position = vp * vec4(position, 1.0);
     }`,
    `precision mediump float;
     varying vec2 texCoord;
     uniform sampler2D image;
     uniform vec4 tint;
     void main() {
       gl_FragColor = texture2D(image, texCoord) * tint;
     }`
  )
  const buffer = gl.createBuffer()
  const vertices = new Float32Array(33 * 2 * 5)
  return (time) => {
    const { camera } = scene
    let active = false
    for (const bolt of bolts) {
      const alpha = boltAlpha(bolt, time)
      if (!alpha) continue
      const style = styles.get(bolt.id)
      const n = boltStrip(
        vertices,
        anchors[bolt.from],
        anchors[bolt.to],
        camera.directionZ,
        style,
        time - bolt.start,
        bolt.to
      )
      if (!n) continue
      if (!active) {
        active = true
        shader.use()
        gl.uniformMatrix4fv(shader.uniforms.vp, false, camera.viewProjectionMatrix)
        gl.uniform1i(shader.uniforms.image, 0)
        gl.enable(gl.BLEND)
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
        gl.disable(gl.CULL_FACE)
        gl.enable(gl.DEPTH_TEST)
        gl.depthMask(false)
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.vertexAttribPointer(shader.attribs.position, 3, gl.FLOAT, false, 20, 0)
        gl.vertexAttribPointer(shader.attribs.uv, 2, gl.FLOAT, false, 20, 12)
      }
      const [r, g, b, a] = style.color
      gl.uniform4f(shader.uniforms.tint, r, g, b, a * alpha)
      webgl.bindTextureAndWrap(style.texture, 0, gl.REPEAT, gl.CLAMP_TO_EDGE)
      gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, n * 5), gl.DYNAMIC_DRAW)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, n)
    }
  }
}
