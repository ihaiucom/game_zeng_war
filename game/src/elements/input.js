import { aimType, radiusOf, ultimates, roles } from './rules.js'

export function inputMode(choice, coarse) {
  return ['desktop', 'touch'].includes(choice) ? choice : coarse ? 'touch' : 'desktop'
}
export function cursorAim(view, h, slot, cursor) {
  const raw = view.unproject(cursor.x, cursor.y)
  const dx = raw.x - h.x,
    dy = raw.y - h.y,
    d = Math.hypot(dx, dy)
  const mode = slot === 3 ? 'dash' : slot === 4 ? 'self' : slot === 5 ? 'attack' : aimType(h.deck[slot])
  const scale = mode === 'self' ? 0 : mode === 'attack' ? 1 : Math.min(1, 419 / (d || 1))
  return {
    mode,
    x: h.x + dx * scale,
    y: h.y + dy * scale,
    dir: { x: dx / (d || 1), y: dy / (d || 1) },
    r:
      slot === 5
        ? roles[h.role].reach
        : slot === 4
          ? ultimates[h.role].radius
          : slot === 3
            ? 22
            : radiusOf(h.deck[slot]),
  }
}
export function thumb(x, y, r) {
  const d = Math.hypot(x, y)
  const k = d > 0 ? Math.min(d, r) / d : 0
  return { x: x * k, y: y * k, active: d > r * 0.13 }
}
export function aimPoint(view, h, slot, x, y, radius) {
  const dist = Math.hypot(x, y),
    dash = slot === 3
  const mode = dash ? 'dash' : slot === 4 ? 'self' : aimType(h.deck[slot])
  const fraction = Math.min(1, dist / radius)
  const slope = view.unproject(x + view.cx, y + view.cy)
  const len = Math.hypot(slope.x, slope.y) || 1
  const dir = { x: slope.x / len, y: slope.y / len }
  const d = dash ? 106 : mode === 'self' ? 0 : 419 * fraction
  return {
    mode,
    x: h.x + d * dir.x,
    y: h.y + d * dir.y,
    r: dash ? 22 : slot === 4 ? ultimates[h.role].radius : radiusOf(h.deck[slot]),
    dir,
  }
}
export function controls(view, send, state, menu, player, desktop = () => false) {
  const keys = new Set(),
    stick = document.querySelector('#stick'),
    skills = document.querySelector('#skills')
  const cancel = document.querySelector('#cancelAim')
  let axis = null,
    pointer = null,
    origin = null,
    last = 0,
    moving = false,
    drag = null,
    held = null,
    nextAttack = 0
  let cursor = null,
    pending = -1,
    hotkey = '',
    follow = null,
    nextMove = 0
  function point(e) {
    cursor = { x: e.clientX, y: e.clientY }
  }
  function updateCursor() {
    if (pending < 0 || !state() || !desktop()) return
    view.aim = cursor ? cursorAim(view, player(), pending, cursor) : null
  }
  function prepare(slot, key = '') {
    pending = slot
    hotkey = key
    follow = null
    view.canvas.style.cursor = 'crosshair'
    updateCursor()
  }
  function commit() {
    if (pending < 0 || !state()) return
    const slot = pending
    updateCursor()
    const mark = view.aim
    clearAim()
    if (slot === 5) return cursor ? order(cursor.x, cursor.y, true) : send({ action: 'attack' })
    if (slot === 3) return send({ action: 'dash', aim: mark?.dir })
    if (slot === 4) return send({ action: 'ultimate' })
    const offset =
      mark && mark.mode !== 'self' ? { x: mark.x - player().x, y: mark.y - player().y } : undefined
    send({ action: 'cast', slot, offset })
  }
  const vector = () => {
    if (axis) return axis
    const held = (a, b) => Number(keys.has(a) || keys.has(b))
    return {
      x: held('d', 'arrowright') - held('a', 'arrowleft'),
      y: held('s', 'arrowdown') - held('w', 'arrowup'),
    }
  }
  function update(now, force = false) {
    if (!state()) return
    if (desktop()) {
      updateCursor()
      if (follow !== null && cursor && now >= nextMove) {
        nextMove = now + 145
        send({ action: 'move', ...view.unproject(cursor.x, cursor.y) })
      }
      return
    }
    if (held !== null && now >= nextAttack) {
      nextAttack = now + 230
      send({ action: 'attack' })
    }
    if (drag && drag.moved) preview()
    if (!force && now - last < 78) return
    const { x, y } = vector()
    if (x || y || moving) {
      moving = !!(x || y)
      last = now
      send({ action: 'dir', ...view.vector(x, y) })
    }
  }
  function release() {
    pointer = null
    axis = null
    origin = null
    stick.removeAttribute('style')
    stick.firstElementChild.style.transform = ''
    stick.classList.remove('tracking')
    if (moving && state()) send({ action: 'dir', x: 0, y: 0 })
    moving = false
  }
  function clearAim() {
    drag?.button.classList.remove('aiming')
    drag = null
    pending = -1
    hotkey = ''
    if (view.canvas.style) view.canvas.style.cursor = ''
    view.aim = null
    cancel.hidden = true
  }
  function stop() {
    clearAim()
    keys.clear()
    held = null
    follow = null
    cursor = null
    release()
  }
  function begin(e) {
    if (!state() || pointer !== null || e.button !== 0) return
    pointer = e.pointerId
    e.target.setPointerCapture(pointer)
    const r = stick.offsetWidth * 0.5
    origin = { x: e.clientX, y: e.clientY, r }
    stick.style.left = Math.max(r + 2, origin.x) + 'px'
    stick.style.top = Math.min(innerHeight - r - 2, origin.y) + 'px'
    stick.classList.add('tracking')
    axis = { x: 0, y: 0 }
    e.preventDefault()
  }
  const move = (e) => {
    if (e.pointerId !== pointer) return
    const { x, y, active } = thumb(e.clientX - origin.x, e.clientY - origin.y, origin.r * 0.68)
    axis = active ? { x, y } : { x: 0, y: 0 }
    stick.firstElementChild.style.transform = 'translate(' + x + 'px,' + y + 'px)'
    update(performance.now(), active !== moving)
  }
  function preview() {
    const { slot, x, y, radius, button } = drag
    const h = player()
    // Near a screen edge, a shorter drag must still reach the far end of the cast.
    const len = Math.hypot(x, y)
    const roomX = x > 0 ? innerWidth - drag.cx : drag.cx,
      roomY = y > 0 ? innerHeight - drag.cy : drag.cy
    const usable = Math.max(
      24,
      Math.min(
        radius,
        ((roomX - 5) * len) / (Math.abs(x) || 1),
        ((roomY - 5) * len) / (Math.abs(y) || 1),
      ),
    )
    const p = aimPoint(view, h, slot, x, y, usable)
    view.aim = { ...p, cancel: drag.cancel }
    button.style.setProperty('--ax', Math.round(x / Math.max(1, Math.hypot(x, y) / 28)) + 'px')
    button.style.setProperty('--ay', Math.round(y / Math.max(1, Math.hypot(x, y) / 28)) + 'px')
    cancel.hidden = false
    cancel.classList.toggle('hot', drag.cancel)
  }
  function aimMove(e) {
    if (e.pointerId !== drag?.pointer) return
    const x = e.clientX - drag.cx,
      y = e.clientY - drag.cy
    drag.x = x
    drag.y = y
    const dist = Math.hypot(x, y)
    if (dist > 8) drag.moved = true
    if (!drag.moved) return
    const b = cancel.getBoundingClientRect()
    drag.cancel =
      dist > drag.radius * 1.82 ||
      (!cancel.hidden &&
        Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2) < b.width * 0.74)
    preview()
  }
  skills.addEventListener('pointerdown', (e) => {
    const button = e.target.closest('[data-cast],[data-attack]')
    if (!button || !state() || e.button !== 0) return
    if (desktop()) {
      const slot = +button.dataset.cast
      if (slot === 4) send({ action: 'ultimate' })
      else if (slot < 3 && aimType(player().deck[slot]) === 'self') send({ action: 'cast', slot })
      else if (slot === pending) clearAim()
      else prepare(slot)
      return
    }
    if (button.hasAttribute('data-attack')) {
      if (held !== null) return
      held = e.pointerId
      nextAttack = 0
      button.setPointerCapture(held)
      update(performance.now())
      return
    }
    if (drag) return
    button.setPointerCapture(e.pointerId)
    drag = {
      slot: +button.dataset.cast,
      pointer: e.pointerId,
      cx: e.clientX,
      cy: e.clientY,
      radius: Math.min(95, Math.max(58, button.offsetWidth * 1.13)),
      button,
    }
    button.classList.add('aiming')
  })
  function end(e) {
    if (e.pointerId === follow) follow = null
    if (e.pointerId === pointer) release()
    if (e.pointerId === held) held = null
    if (e.pointerId !== drag?.pointer) return
    const { slot, moved, cancel: abort } = drag
    const mark = view.aim
    clearAim()
    if (e.type !== 'pointerup' || !state() || abort) return
    const aim =
      !moved || mark.mode === 'self'
        ? undefined
        : slot === 3
          ? mark.dir
          : { x: mark.x - player().x, y: mark.y - player().y }
    if (slot === 4) return send({ action: 'ultimate' })
    send(slot === 3 ? { action: 'dash', aim } : { action: 'cast', slot, offset: aim })
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointermove', aimMove)
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    window.addEventListener(event, end)
  stick.onpointerdown = begin
  function order(x, y, attack = false) {
    const w = state()
    if (!w) return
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
    if (id) send({ action: 'lock', id, chase: desktop() })
    else send({ action: 'move', attack, ...view.unproject(x, y) })
    return id
  }
  view.canvas.oncontextmenu = (e) => e.preventDefault()
  view.canvas.onpointermove = (e) => {
    if (!desktop() || !state()) return
    point(e)
    updateCursor()
  }
  view.canvas.onpointerdown = (e) => {
    if (!state()) return
    if (desktop()) {
      point(e)
      if (e.button === 2) {
        e.preventDefault()
        if (pending >= 0) {
          clearAim()
          return
        }
        if (!order(cursor.x, cursor.y, e.shiftKey) && !e.shiftKey) {
          follow = e.pointerId
          view.canvas.setPointerCapture(follow)
          nextMove = performance.now() + 180
        }
      } else if (e.button === 0 && pending >= 0) commit()
      return
    }
    if (e.button !== 0) return
    if (
      e.clientX < innerWidth * 0.44 &&
      e.clientY > innerHeight * 0.53 &&
      (e.pointerType === 'touch' || e.pointerType === 'pen')
    )
      return begin(e)
    order(e.clientX, e.clientY)
  }
  window.addEventListener('blur', stop)
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.altKey || document.querySelector('dialog[open]')) return
    const key = e.key.toLowerCase()
    if (key === 'escape' && pending >= 0) {
      clearAim()
      return
    }
    if (key === 'escape') {
      e.preventDefault()
      if (!e.repeat) menu()
      return
    }
    if (key === 'm') {
      document.querySelector('#sound').click()
      return
    }
    if (!state()) return
    if (desktop()) {
      const slot = 'qwer'.indexOf(key)
      if (slot < 0 && !['a', 's', 'f', 'b'].includes(key)) return
      if (e.ctrlKey) return
      e.preventDefault()
      if (e.repeat) return
      if (key === 'b') return document.getElementById('market').click()
      if (key === 's') {
        follow = null
        clearAim()
        return send({ action: 'stop' })
      }
      if (key === 'a') return prepare(5)
      if (key === 'f') {
        prepare(3)
        return commit()
      }
      if (slot === 3) {
        clearAim()
        return send({ action: 'ultimate' })
      }

      return prepare(slot, key)
    }
    if (e.ctrlKey) return
    if (key === 'b' || key === 'f') {
      e.preventDefault()
      if (!e.repeat) {
        if (key === 'b') document.getElementById('market').click()
        else send({ action: 'attack' })
      }
      return
    }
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
    if (desktop() && hotkey && e.key.toLowerCase() === hotkey) {
      commit()
      return
    }
    if (keys.delete(e.key.toLowerCase())) update(performance.now(), true)
  })
  return { stop, update }
}
