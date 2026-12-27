// Orbit about the board's horizontal midline. The focal distance controls
// foreshortening independently of the elevation above the playing surface.
export function camera(rect, pitch = 36) {
  const { width, height, left, top } = rect
  const sp = Math.sin((pitch * Math.PI) / 180),
    cp = Math.cos((pitch * Math.PI) / 180)
  const inverse = 1 / (width < 500 ? 1840 : 1560)
  const near = 1 - 320 * inverse * cp,
    far = 2 - near
  const dy = 320 * sp * (1 / near + 1 / far)
  const k = Math.min((width * near) / 707, height / (dy + 96))
  const cx = left + width / 2,
    cy = top + height / 2 + k * (16 + (320 * sp * (1 / far - 1 / near)) / 2)
  function project(x, y, z = 0) {
    const s = k / (1 - (y * cp + z * sp) * inverse)
    return { x: cx + x * s, y: cy + (y * sp - z * cp) * s, s }
  }
  function ground(px, py) {
    const sy = (py - cy) / k
    const y = sy / (sp + inverse * cp * sy)
    return { x: ((px - cx) * (1 - inverse * y * cp)) / k, y }
  }
  function cell(px, py) {
    const { x, y } = ground(px, py)
    const c = Math.floor(x / 80 + 4),
      r = Math.floor(y / 80 + 4)
    return c >= 0 && c < 8 && r >= 0 && r < 8 ? r * 8 + c : -1
  }
  return { cx, cy, k, sp, cp, inverse, project, ground, cell }
}
