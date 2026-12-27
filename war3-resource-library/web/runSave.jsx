import { useEffect, useRef, useState } from 'react'
import { Save, History } from 'lucide-react'
import {
  captureRun,
  mapIdentity,
  restoreRun,
  openSnapshots,
  readSnapshot,
  writeSnapshot,
} from './runSnapshots.js'

const clock = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
const labels = { manual: '手动', auto: '自动' }

export function RunSave({ w, source, ready, options, expand }) {
  const [times, setTimes] = useState({})
  const [busy, setBusy] = useState('')
  const [failed, setFailed] = useState(false)
  const db = useRef(null)
  const loading = useRef(false)
  const restored = useRef(null)
  const session = 'war-atlas-running/' + source
  const identity = () => (w.mapIdentity ??= mapIdentity(w.doc))

  function save(slot = 'manual') {
    if (!w.run || loading.current) return
    if (!db.current) {
      if (slot === 'manual') w.notify('快照存储尚不可用')
      return
    }
    if (slot === 'manual') setBusy('save')
    const snapshot = captureRun(w, identity())
    return writeSnapshot(db.current, source, slot, snapshot)
      .then((meta) => {
        setTimes((prev) => ({ ...prev, [slot]: meta }))
        setFailed(false)
        if (slot === 'manual') w.notify('已保存手动快照 · ' + clock(meta.time))
      })
      .catch((e) => {
        setFailed(true)
        w.notify(
          e?.name === 'QuotaExceededError' ? '快照未保存，浏览器可用空间不足' : '快照未保存，请检查浏览器存储'
        )
      })
      .finally(() => {
        if (slot === 'manual') setBusy('')
      })
  }
  async function load(slot) {
    if (!db.current || loading.current) return
    const previous = w.run
    const wasPaused = previous?.paused
    if (previous) previous.paused = true
    loading.current = true
    setBusy('load')
    try {
      const snapshot = await readSnapshot(db.current, source, slot)
      if (!db.current || w.run !== previous) return
      restoreRun(w, snapshot, identity())
      restored.current = w.run
      if (snapshot.display) options(snapshot.display)
      expand()
      w.notify('已恢复' + labels[slot] + '快照 · ' + clock(snapshot.meta.time) + '，按空格继续')
    } catch (e) {
      if (previous) previous.paused = wasPaused
      w.notify('恢复失败 · ' + e.message)
    } finally {
      loading.current = false
      setBusy('')
    }
  }

  w.saveRun = save
  useEffect(() => {
    if (!ready) return
    let disposed = false
    const auto = () => save('auto')
    function hide() {
      if (document.hidden && w.run) auto()
    }
    function leave() {
      if (!w.run) return
      if (!document.hidden) auto()
      try {
        sessionStorage.setItem(session, 'resume')
      } catch {}
    }
    async function init() {
      const store = await openSnapshots()
      if (disposed) return
      db.current = store
      const [manual, auto] = await Promise.all(
        Object.keys(labels).map((key) => readSnapshot(store, source, key, true))
      )
      if (disposed) return
      setTimes({ manual, auto })
      let resume = false
      try {
        resume = sessionStorage.getItem(session) === 'resume'
        sessionStorage.removeItem(session)
      } catch {}
      if (resume && !w.run && !w.last) {
        const slots = { manual, auto }
        const slot = Object.keys(slots)
          .filter((key) => slots[key]?.map === identity())
          .sort((a, b) => slots[b].updated - slots[a].updated)[0]
        if (slot) await load(slot)
        else if (auto || manual) w.notify('地图已修改，已保留旧快照')
      } else if (w.run) save('auto')
    }
    init().catch(() => setFailed(true))
    const timer = setInterval(() => {
      if (w.run && !w.run.paused && !document.hidden) auto()
    }, 15000)
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', leave)
    return () => {
      disposed = true
      if (w.run && db.current && !document.hidden) auto()
      db.current = null
      clearInterval(timer)
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', leave)
    }
  }, [ready])

  const run = w.run
  useEffect(() => {
    if (run && !loading.current && restored.current !== run) save('auto')
    restored.current = null
  }, [run, run?.paused])

  const slots = Object.keys(labels).filter((slot) => times[slot])
  return (
    <>
      {run && (
        <button
          type="button"
          className="te-on"
          disabled={!!busy}
          title="保存手动快照 Ctrl+S，自动快照单独保留"
          onClick={() => save()}
        >
          <Save size={15} />
          {busy === 'save' ? '保存中' : '保存快照'}
        </button>
      )}
      {slots.length > 0 && (
        <div className="te-restore">
          <History size={15} />
          {busy === 'load' ? '恢复中' : '恢复快照'}
          {slots.map((slot) => {
            const meta = times[slot],
              mismatch = identity() !== meta.map
            const label = labels[slot] + ' ' + clock(meta.time)
            return (
              <button
                type="button"
                key={slot}
                aria-label={'恢复' + labels[slot] + '快照'}
                disabled={!ready || !!busy || mismatch}
                title={
                  mismatch
                    ? '地图已修改，与此快照不匹配'
                    : '恢复' + label + ' · ' + new Date(meta.updated).toLocaleString() + '，恢复后暂停'
                }
                onClick={() => load(slot)}
              >
                {label}
              </button>
            )
          })}
        </div>
      )}
      {failed && <span className="te-save-failed">快照未保存</span>}
    </>
  )
}
