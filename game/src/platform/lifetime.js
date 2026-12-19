// The HTML document owns one game. Navigation tears down its resources, even with bfcache.
export function lifetime({ save, resume, team, sound, gpu, freeze }, page = window, doc = document) {
  let disposed = false,
    paused = false,
    frame = 0
  function suspend() {
    if (disposed || paused) return
    paused = true
    freeze?.()
    save()
    team?.suspend()
  }
  function wake() {
    if (disposed || !paused || doc.hidden) return
    paused = false
    resume()
    team?.resume()
  }
  function dispose() {
    if (disposed) return
    suspend()
    disposed = true
    page.cancelAnimationFrame(frame)
    sound?.dispose()
    gpu?.dispose?.()
  }
  doc.addEventListener('visibilitychange', () => (doc.hidden ? suspend() : wake()))
  doc.addEventListener('freeze', suspend)
  doc.addEventListener('resume', wake)
  page.addEventListener('pagehide', dispose)
  page.addEventListener('pageshow', (e) => {
    if (e.persisted && disposed) page.location.reload()
  })
  return {
    run(draw) {
      // Loading can finish after the user has already backgrounded the tab.
      if (doc.hidden) suspend()
      const loop = (now) => {
        if (disposed) return
        frame = page.requestAnimationFrame(loop)
        if (!paused && !doc.hidden) draw(now)
      }
      frame = page.requestAnimationFrame(loop)
    },
    dispose,
  }
}
export const lobby = () => location.assign('./')
