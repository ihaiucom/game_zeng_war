// A single audio graph for both solo and team snapshots. No audio in simulation.
const clips = {
  click: 0.23,
  build: 0.74,
  upgrade: 0.58,
  start: 0.36,
  ice: 0.31,
  bomb: 0.32,
  bolt: 0.29,
  arrow: 0.42,
  hit: 0.26,
  spell: 0.72,
  leak: 0.33,
  win: 0.57,
  lose: 0.48,
}
const key = 'frostwatch.sound.v1'
export class Sound {
  constructor() {
    this.options = { enabled: true, music: 0.23, effects: 0.64 }
    try {
      Object.assign(this.options, JSON.parse(localStorage.getItem(key)))
    } catch {}
    this.abort = new AbortController()
    this.samples = new Map()
    this.cooldowns = {}
    this.playing = 0
    this.hold = false
    this.tracks = []
    this.button = document.getElementById('sound')
    this.button.onclick = () => this.toggle()
    this.apply()
    const unlock = (e) => {
      if (e.target.closest?.('#sound')) return
      if (this.options.enabled) this.start()
    }
    addEventListener('pointerdown', unlock, true)
    addEventListener('keydown', unlock, true)
    addEventListener(
      'click',
      (e) => {
        if (e.target.closest?.('button') && !e.target.closest('#sound')) this.play('click')
      },
      true,
    )
    document.addEventListener('visibilitychange', () => this.apply())
  }
  start() {
    if (!window.AudioContext || this.abort.signal.aborted) return
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext())
      this.music = c.createGain()
      this.sfx = c.createGain()
      const master = c.createDynamicsCompressor()
      this.music.connect(master)
      this.sfx.connect(master)
      master.connect(c.destination)
      for (const [name, level] of [
        ['music', 1],
        ['water', 0.27],
      ]) {
        const track = new Audio('./assets/' + name + '.flac')
        track.loop = true
        const volume = c.createGain()
        volume.gain.value = level
        c.createMediaElementSource(track).connect(volume).connect(this.music)
        this.tracks.push(track)
      }
      for (const name of Object.keys(clips)) {
        this.samples.set(
          name,
          fetch('./assets/' + name + '.flac', { signal: this.abort.signal })
            .then((r) => {
              if (!r.ok) throw Error(name)
              return r.arrayBuffer()
            })
            .then((b) => c.decodeAudioData(b))
            .catch(() => null),
        )
      }
      this.apply()
    }
    if (this.ctx.state === 'suspended' && this.options.enabled) this.ctx.resume().catch(() => {})
    if (!document.hidden && this.options.enabled)
      for (const t of this.tracks) if (t.paused) t.play().catch(() => {})
  }
  toggle() {
    this.options.enabled = !this.options.enabled
    this.apply()
    if (this.options.enabled) {
      this.start()
      this.play('click')
    }
  }
  apply() {
    const { enabled, music, effects } = this.options
    try {
      localStorage.setItem(key, JSON.stringify(this.options))
    } catch {}
    this.button.classList.toggle('muted', !enabled)
    this.button.setAttribute('aria-label', enabled ? '静音' : '开启声音')
    this.button.title = enabled ? '静音 (M)' : '开启声音 (M)'
    const c = this.ctx
    if (!c || this.abort.signal.aborted) return
    this.music.gain.setTargetAtTime(music * (this.hold ? 0.45 : 1), c.currentTime, 0.1)
    this.sfx.gain.setTargetAtTime(effects, c.currentTime, 0.04)
    if (!enabled || document.hidden) {
      for (const t of this.tracks) t.pause()
      c.suspend().catch(() => {})
    } else this.start()
  }
  async play(name, pan = 0, gate = 80) {
    const c = this.ctx,
      time = performance.now()
    if (
      !c ||
      !this.options.enabled ||
      document.hidden ||
      time < (this.cooldowns[name] || 0) ||
      this.playing >= 16
    )
      return
    this.cooldowns[name] = time + gate
    const buf = await this.samples.get(name)
    if (
      !buf ||
      this.abort.signal.aborted ||
      document.hidden ||
      !this.options.enabled ||
      this.playing >= 16
    )
      return
    const source = c.createBufferSource(),
      volume = c.createGain(),
      pos = c.createStereoPanner()
    pos.pan.value = Math.min(0.86, Math.max(-0.86, pan))
    source.buffer = buf
    source.playbackRate.value = gate > 100 ? 0.96 + Math.random() * 0.08 : 1
    volume.gain.value = clips[name]
    source.connect(volume).connect(pos).connect(this.sfx)
    this.playing++
    source.onended = () => {
      this.playing--
      source.disconnect()
      volume.disconnect()
      pos.disconnect()
    }
    source.start()
  }
  update(s, prev, scene) {
    if (!prev) return
    const pan = (x, y) => (scene.xy(x, y)[0] * 2) / innerWidth - 1
    if (prev.phase !== s.phase) {
      if (s.phase === 'battle') this.play('start')
      if (s.phase === 'won') this.play('win')
      if (s.phase === 'lost') this.play('lose')
    }
    for (const e of s.events) {
      if (e[0] === 'shot' && e[6] === 45)
        this.play(
          ['ice', 'bomb', 'bolt', 'arrow', 'arrow', 'ice', 'bomb', 'bolt'][e[1]],
          pan(e[2], e[3]),
          [174, 320, 352, 166, 210, 280, 350, 250][e[1]],
        )
      if (e[0] === 'spell') this.play('spell')
      if (e[0] === 'meteor') this.play('bomb', pan(e[1], e[2]))
      if (e[0] === 'reward') this.play('upgrade')
      if (e[0] === 'cargo') this.play('upgrade', pan(e[1], e[2]), 350)
      if (e[0] === 'pulse' || e[0] === 'thunder') this.play('bolt', pan(e[1], e[2]), 350)
      if (e[0] === 'leak') this.play('leak', 0, 470)
      if (e[0] === 'kill') this.play('hit', pan(e[1], e[2]), 310)
      if (e[0] === 'build')
        this.play(!s.buildings[e[1]] ? 'click' : prev.buildings[e[1]] ? 'upgrade' : 'build')
    }
  }
  dispose() {
    this.abort.abort()
    for (const t of this.tracks) {
      t.pause()
      t.removeAttribute('src')
      t.load()
    }
    this.tracks = []
    this.samples.clear()
    this.ctx?.close().catch(() => {})
    this.ctx = null
  }
  settings(parent) {
    for (const [name, text] of [
      ['music', '音乐与环境'],
      ['effects', '战斗音效'],
    ]) {
      const el = document.createElement('label')
      el.className = 'volume'
      el.innerHTML =
        text +
        '<input aria-label="' +
        text +
        '" type="range" min="0" max="100" value="' +
        Math.round(this.options[name] * 100) +
        '"><span></span>'
      const label = el.querySelector('span'),
        slider = el.querySelector('input')
      label.textContent = slider.value + '%'
      slider.oninput = () => {
        label.textContent = slider.value + '%'
        this.options[name] = Number(slider.value) / 100
        this.options.enabled = true
        this.apply()
        this.start()
      }
      slider.onchange = () => this.play('click')
      parent.append(el)
    }
  }
}
