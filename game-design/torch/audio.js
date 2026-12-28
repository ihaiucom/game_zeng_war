'use strict'
// 只在首次交互后启用音频。战斗中的同名音效合并，避免群体技能同时叠响。
const Sfx = (() => {
  const storageKey = 'torch.sfx'
  let muted = false,
    context,
    master,
    serial = 0
  try {
    muted = localStorage.getItem(storageKey) === 'off'
  } catch {}
  const spoken = { what: true, cast: true }
  try {
    for (const k in spoken) spoken[k] = localStorage.getItem('torch.voice.' + k) !== 'off'
  } catch {}
  let lineId = 0,
    lastSelection = '',
    lastSelectedAt = -Infinity,
    lastCastAt = -Infinity
  const counters = new Map()
  function silence() {
    lineId++
    for (const v of playing)
      if (v.speech) {
        v.stop()
        playing.delete(v)
      }
  }
  function toggleLine(kind) {
    if (!Object.hasOwn(spoken, kind)) return
    spoken[kind] = !spoken[kind]
    try {
      localStorage.setItem('torch.voice.' + kind, spoken[kind] ? 'on' : 'off')
    } catch {}
    if (!spoken[kind]) silence()
  }
  function speak(key, kind = 'what', preview = false) {
    const bank = unitVoices[key]
    if (muted || document.hidden || !spoken[kind] || !bank?.[kind]) return
    const now = performance.now()
    if (!preview) {
      if (kind === 'what') {
        if (lastSelection === key && now - lastSelectedAt < 950) return
        lastSelection = key
        lastSelectedAt = now
      } else {
        if (now - lastCastAt < 2650 || [...playing].some((v) => v.speech)) return
        lastCastAt = now
      }
    }
    silence()
    const name = key + '-' + kind
    const index = counters.get(name) || 0
    counters.set(name, (index + 1) % bank[kind])
    const gain = kind === 'what' || preview ? 0.85 : 0.68
    play(name + index, key === 'nggr' && kind === 'cast' ? gain * 0.4 : gain, 1, 0, true)
  }
  const buffers = new Map(),
    playing = new Set(),
    recent = new Map()
  const file = (name) => 'art/audio/' + name + '.flac'
  function unlock() {
    if (muted || location.protocol === 'file:') return
    try {
      if (!context && window.AudioContext) {
        context = new AudioContext()
        master = context.createGain()
        master.gain.value = 0.67
        master.connect(context.destination)
      }
      if (context && context.state !== 'running') context.resume().catch(() => {})
    } catch {
      context = null
    }
  }
  function load(name) {
    if (!buffers.has(name)) {
      const audio = fetch(file(name))
        .then((response) => {
          if (!response.ok) throw Error(name)
          return response.arrayBuffer()
        })
        .then((data) => context.decodeAudioData(data))
        .catch(() => {
          buffers.delete(name)
          return null
        })
      // 已播放的短音效可从浏览器缓存重新解码，限制常驻 AudioBuffer 数量。
      if (buffers.size >= 36) buffers.delete(buffers.keys().next().value)
      buffers.set(name, audio)
    }
    const cached = buffers.get(name)
    buffers.delete(name)
    buffers.set(name, cached)
    return cached
  }
  function warm(names) {
    if (context && !muted) for (const name of names) if (name) load(name)
  }
  function stop() {
    serial++
    lineId++
    lastSelectedAt = lastCastAt = -Infinity
    for (const voice of playing) voice.stop()
    playing.clear()
    recent.clear()
  }
  async function play(name, volume = 0.45, rate = 1, cooldown = 110, speech = false) {
    if (!name || muted || document.hidden) return
    const now = performance.now(),
      generation = serial,
      spokenId = lineId
    if (now - (recent.get(name) ?? -Infinity) < cooldown) return
    recent.set(name, now)
    const buffer = context ? await load(name) : null
    if (speech && spokenId !== lineId) return
    if (generation !== serial || muted || document.hidden || performance.now() - now > 650) return
    if (playing.size >= 8) {
      const lowest = [...playing].filter((v) => !v.speech).sort((a, b) => a.volume - b.volume)[0]
      if (lowest.volume > volume) return
      lowest.stop()
      playing.delete(lowest)
    }
    const voice = { volume, speech }
    const end = () => playing.delete(voice)
    if (buffer) {
      const source = context.createBufferSource(),
        gain = context.createGain()
      source.buffer = buffer
      source.playbackRate.value = rate
      gain.gain.value = volume
      source.connect(gain).connect(master)
      source.onended = () => {
        source.disconnect()
        gain.disconnect()
        end()
      }
      voice.stop = () => source.stop()
      playing.add(voice)
      source.start()
    } else {
      // 双击本地入口时浏览器限制 fetch，直接由媒体元素读取相邻文件。
      const audio = new Audio(file(name))
      audio.volume = volume * 0.67
      audio.playbackRate = rate
      audio.onended = audio.onerror = end
      voice.stop = () => audio.pause()
      playing.add(voice)
      audio.play().catch(end)
    }
  }
  function toggle() {
    muted = !muted
    try {
      localStorage.setItem(storageKey, muted ? 'off' : 'on')
    } catch {}
    if (muted) stop()
    else {
      unlock()
      play('click')
    }
  }
  document.addEventListener('pointerdown', unlock, { passive: true })
  document.addEventListener('keydown', unlock)
  addEventListener('pagehide', () => {
    stop()
    context?.close().catch(() => {})
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stop()
      context?.suspend().catch(() => {})
    } else if (context) unlock()
  })
  return {
    get muted() {
      return muted
    },
    toggle,
    spoken,
    toggleLine,
    speak,
    silence,
    play,
    warm,
    stop,
  }
})()
