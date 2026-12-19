// Size the default view from the outermost build sites. Leave a touch margin
// above the deck and below the order buttons even on maps with wider lanes.
export function framePads(
  pads,
  { height, above, below, rowBottom = above },
  portrait,
  scale,
  slope,
  lift,
) {
  let low = 0,
    high = 0
  for (const pad of pads) {
    const y = pad[portrait ? 0 : 1] * slope
    low = Math.min(low, y)
    high = Math.max(high, y)
  }
  const space = height - below - rowBottom
  const margin = Math.min(20, space * 0.12)
  const top = rowBottom + margin,
    bottom = height - below - margin
  if (high > low) scale = Math.min(scale, (bottom - top) / (high - low))
  const ideal = (height + above - below) / 2 + scale * lift
  return { scale, cy: Math.max(top - low * scale, Math.min(ideal, bottom - high * scale)) }
}

// The board and HUD can settle on different frames during a mobile orientation change.
// Measure their real layout together. Keep the last valid camera if the view briefly collapses.
export function watchBoard(field, header, footer, apply, cancel, page = window) {
  const orders = field.ownerDocument?.getElementById('orders')
  let pending = 0,
    last
  function measure(force = false) {
    const { left, top, width, height } = field.getBoundingClientRect()
    if (!(width > 0 && height > 0)) return
    const above = Math.max(0, header.getBoundingClientRect().bottom - top)
    const below = Math.max(0, top + height - footer.getBoundingClientRect().top)
    // A short landscape screen puts orders in a side column instead of a row.
    const bar = orders?.getBoundingClientRect()
    const rowBottom = bar && bar.width > 2 * bar.height ? Math.max(above, bar.bottom - top) : above
    if (rowBottom + below >= height) return
    const next = { left, top, width, height, above, below, rowBottom, dpr: page.devicePixelRatio }
    if (!force && last && Object.keys(next).every((k) => next[k] === last[k])) return
    cancel()
    apply(next)
    last = next
  }
  function schedule() {
    if (pending) return
    pending = page.requestAnimationFrame(() => {
      pending = 0
      measure()
    })
  }
  function rotate() {
    cancel()
    schedule()
  }
  page.addEventListener('resize', schedule)
  page.visualViewport?.addEventListener('resize', schedule)
  page.screen?.orientation?.addEventListener?.('change', rotate)
  page.addEventListener('orientationchange', rotate)
  page.addEventListener('blur', cancel)
  if (page.ResizeObserver) {
    const observer = new page.ResizeObserver(schedule)
    for (const node of [field, header, footer, orders]) if (node) observer.observe(node)
    page.addEventListener(
      'pagehide',
      () => {
        observer.disconnect()
        if (pending) page.cancelAnimationFrame(pending)
      },
      { once: true },
    )
  }
  // A finger can land after layout changes but before the next resize callback.
  field.addEventListener('pointerdown', () => measure(), true)
  return () => measure(true)
}

// A tap is committed on touch release. Some phones omit the compatibility click
// after a rotation. Mouse and keyboard still use the original button click path.
export function boardGestures(field, scene, touch, page = window) {
  const points = new Map()
  let start,
    moved = false,
    skipClick = false
  const distance = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  function reset() {
    if (points.size) skipClick = true
    points.clear()
    start = undefined
    moved = false
  }
  field.addEventListener('pointerdown', (e) => {
    if (e.isPrimary) reset()
    if (!points.size) {
      start = e
      skipClick = false
    } else moved = true
    points.set(e.pointerId, e)
    scene.stopOrbit?.()
    if (e.pointerType === 'touch') e.target.setPointerCapture?.(e.pointerId)
  })
  page.addEventListener('pointermove', (e) => {
    const prev = points.get(e.pointerId)
    if (!prev) return
    const before = points.size === 2 ? distance(...points.values()) : 0
    points.set(e.pointerId, e)
    if (!moved && distance(e, start) < (e.pointerType === 'touch' ? 10 : 5)) return
    moved = true
    if (points.size === 2 && before > 0) {
      const [a, b] = points.values()
      scene.magnify?.(
        distance(a, b) / before,
        (a.clientX + b.clientX) * 0.5,
        (a.clientY + b.clientY) * 0.5,
      )
    } else if (points.size === 1) {
      const dx = e.clientX - prev.clientX,
        dy = e.clientY - prev.clientY
      if (e.buttons === 2 || e.shiftKey) scene.turn?.(dx, dy)
      else scene.shift?.(dx, dy)
    }
  })
  function end(e) {
    if (!points.delete(e.pointerId)) return
    const finger = e.pointerType === 'touch'
    const cancelled = e.type !== 'pointerup'
    if (moved || finger || cancelled) skipClick = true
    if (cancelled) moved = true
    if (!points.size) {
      const tap = finger && !moved && distance(start, e) < 10
      reset()
      if (tap) touch(e)
    }
  }
  page.addEventListener('pointerup', end)
  page.addEventListener('pointercancel', end)
  field.addEventListener('lostpointercapture', end)
  field.addEventListener(
    'click',
    (e) => {
      if (skipClick && (e.detail || e.pointerType === 'touch')) {
        skipClick = false
        e.stopImmediatePropagation()
      }
    },
    true,
  )
  return reset
}
