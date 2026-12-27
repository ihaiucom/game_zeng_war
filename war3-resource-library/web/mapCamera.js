import { cellPos } from '../shared/placements.js'
import { clamp } from '../shared/terrain.js'

// Pan deltas are in screen pixels, with the same signs as dragging the map.
export function edgeVector(x, y, width, height, margin) {
  const axis = (v, len) =>
    v < 0 || v > len ? 0 : v < margin ? 1 - v / margin : v > len - margin ? (len - v) / margin - 1 : 0
  return [axis(x, width), axis(y, height)]
}

export function mapCamera(w, canvas, pointer, drag) {
  const keys = new Set()
  let previous = 0,
    edgeSince = 0,
    windowPointer,
    lastFollow
  const clear = () => {
    keys.clear()
    pointer.current = w.pointer = windowPointer = null
    edgeSince = 0
  }
  const keyDown = (e) => {
    if (
      !w.run ||
      w.modal ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      !e.key.startsWith('Arrow') ||
      e.target.matches?.('input,textarea,select,[contenteditable=true]')
    )
      return
    e.preventDefault()
    keys.add(e.key)
    w.freeCamera()
  }
  const keyUp = (e) => keys.delete(e.key)
  const mouseMove = (e) => {
    windowPointer = w.run && e.pointerType !== 'touch' ? e : null
  }
  const leave = (e) => {
    if (!e.relatedTarget) windowPointer = null
  }
  const listeners = { blur: clear, keydown: keyDown, keyup: keyUp, pointermove: mouseMove, pointerout: leave }
  for (const [event, fn] of Object.entries(listeners)) window.addEventListener(event, fn)
  function frame(ts) {
    const dt = Math.min(0.065, (ts - previous) / 1000)
    previous = ts
    if (!w.run) keys.clear()
    if (w.modal || document.hidden || !document.hasFocus() || drag.current) {
      edgeSince = 0
      return
    }
    if (w.run?.locked) {
      const target = w.main()
      if (!target || target.dead) {
        w.freeCamera()
        return
      }
      if (target.x !== lastFollow?.x || target.y !== lastFollow?.y) {
        w.view.center(...cellPos(w.doc.terrain, target))
        lastFollow = { x: target.x, y: target.y }
      }
      return
    }
    lastFollow = null
    let dx = +keys.has('ArrowLeft') - keys.has('ArrowRight')
    let dy = +keys.has('ArrowUp') - keys.has('ArrowDown')
    const mouse = pointer.current
    let ramp = 1
    if (keys.size) edgeSince = 0
    else {
      if (!w.display.edgeScroll) {
        edgeSince = 0
        return
      }
      if (mouse && !mouse.touch && document.elementFromPoint(mouse.clientX, mouse.clientY) === canvas) {
        const rect = canvas.getBoundingClientRect()
        ;[dx, dy] = edgeVector(
          mouse.clientX - rect.left,
          mouse.clientY - rect.top,
          rect.width,
          rect.height,
          24
        )
      } else if (w.run && windowPointer && !windowPointer.buttons) {
        // A quick sweep can cross the entire HUD before the next animation frame.
        ;[dx, dy] = edgeVector(
          windowPointer.clientX,
          windowPointer.clientY,
          window.innerWidth,
          window.innerHeight,
          10
        )
      }
      if (!dx && !dy) {
        edgeSince = 0
        return
      }
      edgeSince ||= ts
      ramp = clamp((ts - edgeSince - (w.run ? 45 : 100)) / (w.run ? 110 : 180), 0, 1)
    }
    if (ramp > 0) {
      const step = (dt * ramp * canvas.clientHeight * (w.run ? 1.45 : 1.16)) / Math.max(1, Math.hypot(dx, dy))
      w.view.pan(dx * step, dy * step)
    }
  }
  return {
    frame,
    dispose() {
      for (const [event, fn] of Object.entries(listeners)) window.removeEventListener(event, fn)
    },
  }
}
