import { endpoint } from '../shared/catalog.js'

// One context for the whole catalog. Decoded buffers are reused across
// previews. Only local files in the server's sound index are addressable.
let context
const decoded = new Map()
export const soundReady = () => context?.state === 'running'
export function unlockSound() {
  if (!window.AudioContext) return
  context ??= new AudioContext()
  if (!soundReady()) context.resume().catch(() => {})
}
function buffer(file) {
  if (!decoded.has(file)) {
    if (decoded.size >= 48) decoded.delete(decoded.keys().next().value)
    decoded.set(
      file,
      fetch(endpoint('sound', file))
        .then((r) => {
          if (!r.ok) throw Error(file)
          return r.arrayBuffer()
        })
        .then((bytes) => context.decodeAudioData(bytes))
        .catch((error) => {
          decoded.delete(file)
          console.warn('音效加载失败', file, error)
        })
    )
  }
  return decoded.get(file)
}

// Tracks store absolute milliseconds, even when the animation starts at
// e.g. frame 143333. A track on the first frame is a common casting sound.
export function crossed(tracks, previous, frame, start, end) {
  return tracks.some(
    (t) =>
      t >= start && t <= end && (previous > frame ? t > previous || t <= frame : t > previous && t <= frame)
  )
}

export function modelSounds(instance, previous, events) {
  const { sequence, frame, counter, model } = instance
  const interval = model.sequences[sequence]?.interval
  if (!interval) return []
  const keys = []
  for (const event of model.eventObjects) {
    if (event.type !== 'SND') continue
    const key = events[event.id.trim().toUpperCase()]
    if (!key) continue
    const global = event.globalSequence
    const hit =
      global > 0
        ? crossed(event.tracks, previous ? previous.counter % global : -1, counter % global, 0, global)
        : crossed(
            event.tracks,
            previous?.sequence === sequence ? previous.frame : interval[0] - 1,
            frame,
            ...interval
          )
    if (hit) keys.push(key)
  }
  return keys
}

export function skillSounds(demo) {
  const cues = []
  for (const sound of demo?.level.sounds || []) {
    const { plan, level, release, flight } = demo
    const waves = plan && !sound.loop ? plan.waves : 1
    for (let i = 0; i < waves; i++) {
      const start = plan
        ? level.cast + i * plan.period
        : release + (sound.source === demo.skill.id || demo.barrage?.volcano ? 0 : flight)
      const end = demo.material?.restore
        ? release + flight + demo.material.hold
        : plan
          ? plan.duration
          : demo.reaction?.kind === 'cyclone'
            ? demo.reaction.end
            : demo.barrage
              ? demo.barrage.end
              : Math.min(demo.duration, start + (level.dur || demo.duration))
      cues.push({ ...sound, start, end })
    }
  }
  if (!demo?.reaction) return cues
  const { reaction, source, targetUnit, skill } = demo
  // Spell impacts normally come from the missile's Death or the target's
  // Birth. Add a contact sound for weapon blows and heavy landings only.
  const contact = (weapon, start) => {
    if (weapon && targetUnit?.material)
      cues.push({ key: (weapon + targetUnit.material).toLowerCase(), start })
  }
  if (['impale', 'cyclone', 'snare'].includes(reaction.kind)) contact('RockHeavyBash', reaction.land)
  if (demo.weapon?.melee) contact(demo.weapon.slot.sound, reaction.hit)
  // The Sentinel missile hit event is a placeholder in this catalog.
  // Use the configured glaive contact for every bounce, including the last.
  if (demo.weapon?.slot.kind === 'mbounce')
    for (const hit of reaction.hits) contact(demo.weapon.slot.sound, hit)
  if (['AHbh', 'AHtc', 'AOws', 'AOsh', 'AUim', 'ANca', 'Awar'].includes(skill.code))
    contact(source.weaponSound || 'MetalHeavyBash', reaction.hit)
  if (skill.code === 'AOww') for (const t of reaction.hits) contact(source.weaponSound, t)
  return cues
}

export function soundtrack(bank, demo) {
  const cues = skillSounds(demo)
  const voices = new Set()
  const recent = new Map()
  let frames = new Map(),
    last = -1
  function remove(voice) {
    voices.delete(voice)
    voice.node?.stop()
    voice.gain?.disconnect()
  }
  function clear(keepSpeech) {
    for (const voice of voices) if (!keepSpeech || !voice.speech) remove(voice)
    recent.clear()
    frames.clear()
    last = -1
  }
  async function play(key, state, loop = false, speech = false) {
    const clip = bank.clips[key]
    if (!clip) return
    if (speech) for (const v of voices) if (v.speech) remove(v)
    if (voices.size >= 20) return
    const now = context.currentTime
    if (!speech && (now - recent.get(key) < 0.065 || [...voices].filter((v) => v.key === key).length >= 4))
      return
    recent.set(key, now)
    const voice = { key, loop, speech }
    voices.add(voice)
    const audio = await buffer(clip.files[Math.floor(Math.random() * clip.files.length)])
    if (!voices.has(voice)) return
    if (!audio) return remove(voice)
    const node = (voice.node = context.createBufferSource())
    const gain = (voice.gain = context.createGain())
    gain.gain.value = state.volume * clip.volume * (speech ? 1 : 0.65)
    node.buffer = audio
    node.loop = loop
    node.playbackRate.value = clip.pitch * (speech ? 1 : state.speed)
    node.connect(gain).connect(context.destination)
    node.onended = () => {
      gain.disconnect()
      voices.delete(voice)
    }
    node.start()
  }
  function tick(instances, time, state, reset) {
    if (reset || time < last) clear(!reset)
    const audible =
      bank &&
      state.playing &&
      state.volume &&
      soundReady() &&
      !document.hidden &&
      (!demo || time < demo.duration)
    if (
      bank &&
      state.volume &&
      soundReady() &&
      !document.hidden &&
      (state.sample || (audible && state.greeting))
    ) {
      if (state.sample || state.speech) play(state.sample || state.greeting, state, false, true)
      state.sample = state.greeting = null
    }
    if (state.effectSound) {
      if (audible) play(state.effectSound, state)
      state.effectSound = null
    }
    const current = new Map()
    for (const instance of instances) {
      if (!instance.model.eventObjects?.length) continue
      const { sequence, frame, counter } = instance
      if (audible)
        for (const key of modelSounds(instance, frames.get(instance), bank.events)) play(key, state)
      current.set(instance, { sequence, frame, counter })
    }
    // Track silent frames too, so resuming never replays the skipped cues.
    frames = current
    if (!audible) {
      for (const voice of voices)
        if (!voice.speech || !state.volume || document.hidden || !state.previewVoice) remove(voice)
      recent.clear()
      last = time
      return
    }
    for (const voice of voices) {
      if (voice.node) {
        const clip = bank.clips[voice.key]
        voice.node.playbackRate.value = clip.pitch * (voice.speech ? 1 : state.speed)
        voice.gain.gain.value = state.volume * clip.volume * (voice.speech ? 1 : 0.65)
      }
    }
    // Successive building stages can share the very same construction loop.
    // A future phase must not cancel the loop currently in progress.
    const loops = new Set(state.loops)
    for (const cue of cues) {
      if (!cue.loop) {
        if (last < cue.start && time >= cue.start && (!cue.speech || state.speech))
          play(cue.key, state, false, !!cue.speech)
      } else if (time >= cue.start && time < cue.end) loops.add(cue.key)
    }
    for (const v of voices) if (v.loop && !loops.has(v.key)) remove(v)
    for (const key of loops) if (![...voices].some((v) => v.loop && v.key === key)) play(key, state, true)
    last = time
  }
  return { tick, stop: () => clear(false), cues }
}
