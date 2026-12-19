export function controls(view, send, state, menu) {
  const keys = new Set(),
    stick = document.querySelector('#stick')
  let axis = null,
    pointer = null,
    last = 0,
    moving = false
  const vector = () => {
    if (axis) return axis
    const held = (a, b) => Number(keys.has(a) || keys.has(b))
    return {
      x: held('d', 'arrowright') - held('a', 'arrowleft'),
      y: held('s', 'arrowdown') - held('w', 'arrowup'),
    }
  }
  function update(now, force = false) {
    if (!state() || (!force && now - last < 155)) return
    const { x, y } = vector()
    if (x || y || moving) {
      moving = !!(x || y)
      send({ action: 'dir', ...view.vector(x, y) })
      last = now
    }
  }
  function stop() {
    pointer = null
    axis = null
    keys.clear()
    stick.firstElementChild.style.transform = ''
    if (moving && state()) send({ action: 'dir', x: 0, y: 0 })
    moving = false
  }
  const move = (e) => {
    if (e.pointerId !== pointer) return
    const rect = stick.getBoundingClientRect(),
      x = e.clientX - rect.left - rect.width / 2,
      y = e.clientY - rect.top - rect.height / 2
    const scale = Math.max(1, Math.hypot(x, y) / (rect.width * 0.34))
    axis = { x: x / scale, y: y / scale }
    stick.firstElementChild.style.transform = 'translate(' + axis.x + 'px,' + axis.y + 'px)'
    update(performance.now())
  }
  stick.onpointerdown = (e) => {
    if (!state()) return
    stick.setPointerCapture(e.pointerId)
    pointer = e.pointerId
    last = 0
    move(e)
  }
  stick.onpointermove = move
  stick.onlostpointercapture =
    stick.onpointercancel =
    stick.onpointerup =
      (e) => {
        if (pointer === e.pointerId) stop()
      }
  view.canvas.onpointerdown = (e) => {
    const w = state()
    if (!w || e.button !== 0) return
    const x = e.clientX,
      y = e.clientY
    let id = 0,
      best = Infinity
    for (const enemy of w.enemies) {
      if (!enemy.hp) continue
      const rendered = view.motion.get(enemy)
      const pos = view.project(rendered.x, rendered.y, enemy.boss ? 58 : 22)
      const d = Math.hypot(x - pos.x, y - pos.y)
      if (d < Math.max(21, (enemy.size + 14) * view.k) && d < best) {
        best = d
        id = enemy.id
      }
    }
    if (id) send({ action: 'lock', id })
    else send({ action: 'move', ...view.unproject(x, y) })
  }
  window.addEventListener('blur', stop)
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return
    const key = e.key.toLowerCase()
    if (key === 'escape') {
      menu()
      return
    }
    if (key === 'm') {
      document.querySelector('#sound').click()
      return
    }
    if (!state()) return
    const slot = ['qer', '123'].map((group) => group.indexOf(key)).find((i) => i >= 0)
    if (
      !['w', 's', 'a', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key) &&
      slot === undefined
    )
      return
    e.preventDefault()
    if (e.repeat) return
    if (key === ' ') send({ action: 'dash' })
    else if (slot !== undefined) send({ action: 'cast', slot })
    else {
      keys.add(key)
      update(performance.now(), true)
    }
  })
  window.addEventListener('keyup', (e) => {
    if (keys.delete(e.key.toLowerCase())) update(performance.now(), true)
  })
  return { stop, update }
}
