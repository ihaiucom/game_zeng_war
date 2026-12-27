import { useEffect, useRef, useState } from 'react'
import {
  Play,
  Pause,
  Maximize,
  Minimize,
  RotateCcw,
  Orbit,
  Repeat2,
  Mouse,
  ChevronDown,
  Palette,
  TriangleAlert,
  Volume2,
  VolumeX,
  Speech,
  Droplet,
} from 'lucide-react'
import { base, norm, HD, resolveTexture, resolveModel, endpoint } from '../shared/catalog.js'
import { buildDemo } from './demo.js'
import { buildingSounds, modeLabels, processStatus, unitSequence } from './production.js'
import { soundtrack, soundReady, unlockSound } from './sound.js'
import { wellSurface, wellHeight } from './moonwell.js'
import { damageTarget } from './damage.js'

const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
// Impale's meshes extend far below zero. The library has a transparent
// backdrop instead of terrain, so only write the ground plane to depth.
function groundMask(scene) {
  const { gl, webgl } = scene.viewer
  const shader = webgl.createShader(
    'attribute vec2 xy; uniform mat4 vp; void main(){gl_Position=vp*vec4(xy,-1.,1.);}',
    'precision mediump float; void main(){gl_FragColor=vec4(0.);}'
  )
  const quad = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quad)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-700, -700, 700, -700, -700, 700, 700, 700]),
    gl.STATIC_DRAW
  )
  return () => {
    if (scene.camera.location[2] < 0) return
    shader.use()
    gl.uniformMatrix4fv(shader.uniforms.vp, false, scene.camera.viewProjectionMatrix)
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.vertexAttribPointer(shader.attribs.xy, 2, gl.FLOAT, false, 0, 0)
    gl.enable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    gl.colorMask(false, false, false, false)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.colorMask(true, true, true, true)
  }
}
function run(canvas, db, file, meta, state, report, demo, appearance, buildingAudio, speaker) {
  const { ModelViewer, handlers } = window.ModelViewer.viewer
  const viewer = new ModelViewer(canvas, { alpha: true, antialias: true, premultipliedAlpha: true })
  const scene = viewer.addScene(),
    gl = viewer.gl
  scene.alpha = true
  const sound = soundtrack(db.mechanics.sounds, demo)
  if (appearance?.ambient) sound.cues.push({ key: appearance.ambient, start: 0, end: Infinity, loop: true })
  const floor =
    demo?.reaction?.kind === 'impale' ||
    demo?.barrage?.volcano ||
    demo?.level.summonGroup ||
    demo?.source.building ||
    demo?.targetUnit?.building ||
    (!demo && speaker?.building) ||
    (demo && damageTarget(demo, db))
      ? groundMask(scene)
      : null
  // The viewer targets opaque framebuffers. On a transparent canvas,
  // additive glows must leave destination coverage untouched.
  gl.blendFunc = (src, dst) => {
    if (dst === gl.ONE_MINUS_SRC_ALPHA) gl.blendFuncSeparate(src, dst, gl.ONE, dst)
    else gl.blendFuncSeparate(src, dst, gl.ZERO, gl.ONE)
  }
  scene.lightPosition.set([-250, 450, 420])
  const hd = !demo && norm(file).startsWith(HD)
  let stopped = false,
    frameId,
    instance,
    well,
    loadError,
    showDemo,
    manualBuild = false,
    elapsed = 0
  function solve(src) {
    if (/\.slk$/i.test(src)) return endpoint('support', norm(src))
    if (/\.md[xl]$/i.test(src)) {
      const target = resolveModel(db.modelIndex, src, hd)
      if (target) return endpoint('model', target.file)
    }
    const tex = resolveTexture(db.textureIndex, src, hd, file)
    if (tex)
      return endpoint(
        tex.format.startsWith('DX10') || tex.width % 4 || tex.height % 4 ? 'png' : 'raw',
        tex.file
      )
    // No network requests for missing skins, environment samplers or sounds.
    return new ImageData(1, 1)
  }
  viewer.on('error', (e) => {
    loadError = e.reason?.message || e.error
    console.warn('MDX', e.error, e.src, loadError)
  })
  viewer.addHandler(handlers.dds)
  viewer.addHandler(handlers.blp)
  if (!viewer.addHandler(handlers.mdx, solve, true)) throw Error(loadError || 'MDX 初始化失败')
  const seq = meta.sequences[state.seq]
  const ceiling =
    demo && !demo.lightning
      ? Math.max(
          310,
          ...[demo.source, demo.targetUnit, demo.action?.alternate].map(
            (u) => (u?.stats.moveheight || 0) + 180
          )
        )
      : 310
  const { min, max } = demo
    ? { min: [-340, -120, -35], max: [340, 120, ceiling] }
    : seq?.extent?.boundsRadius
      ? seq.extent
      : meta.extent
  const size = max.map((v, i) => v - min[i])
  const center = max.map((v, i) => (v + min[i]) / 2)
  const effect = /^(abilities|objects)\//.test(base(file))
  if (!demo && !effect && min[2] < 0 && (speaker?.building || -min[2] < size[2] * 0.3))
    center[2] = max[2] * 0.48
  const height = Math.max(8, size[2] || 80)
  const width = Math.max(size[0] * 0.78, size[1], height * 0.56)
  const fov = 0.52
  let previous = performance.now(),
    last = 0
  const render = (now) => {
    if (stopped) return
    try {
      const dt = clamp(now - previous, 0, 65)
      previous = now
      if (state.auto) state.yaw += dt * 0.00038
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      const w = Math.max(1, Math.round(canvas.clientWidth * ratio)),
        h = Math.max(1, Math.round(canvas.clientHeight * ratio))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
        scene.viewport.set([0, 0, w, h])
      }
      const scale = Math.max(height * 1.44, (width * (demo ? 1.18 : 1.13) * h) / w)
      const distance = (scale / (2 * Math.tan(fov / 2))) * state.zoom
      const { yaw, pitch } = state
      const radius = distance * Math.cos(pitch)
      const target = [center[0], center[1], center[2] + state.pan * height]
      scene.camera.perspective(fov, w / h, Math.max(0.1, distance / 500), distance + scale * 15)
      scene.camera.moveToAndFace(
        [
          target[0] + radius * Math.cos(yaw),
          target[1] + radius * Math.sin(yaw),
          target[2] + distance * Math.sin(pitch),
        ],
        target,
        [0, 0, 1]
      )
      const reset = state.restart || state.seek != null || (instance && instance.sequence !== state.seq)
      const step = state.playing ? dt * state.speed : 0
      if (showDemo) {
        if (state.restart) elapsed = 0
        if (state.seek != null) {
          elapsed = state.seek * demo.duration
          // Attachment particles are integrated over time by the MDX viewer.
          // Rebuild the last second when jumping to a paused frame.
          viewer.clearEmittedObjects()
          for (let t = Math.max(0, elapsed - 1); t < elapsed; t += 0.05) {
            const delta = Math.min(50, (elapsed - t) * 1000)
            showDemo.update(t + delta / 1000, state.color, state.lift, delta)
            viewer.update(delta)
          }
        }
        state.restart = false
        state.seek = null
        elapsed += step / 1000
        if (elapsed >= demo.duration) elapsed = state.playing && state.loop ? 0 : demo.duration
        showDemo.update(elapsed, state.color, state.lift, step)
      } else if (instance.sequence !== state.seq || state.restart) {
        instance.setSequence(state.seq)
        if (buildingAudio) {
          const sequence = meta.sequences[state.seq]
          manualBuild = /^birth\b/i.test(sequence?.name)
          sound.cues.length = 0
          if (manualBuild) {
            const [a, b] = sequence.interval
            const end = (b - a) / 1000
            const upgrade = /upgrade/i.test(sequence.name)
            const key = upgrade ? buildingAudio.upgrade : buildingAudio.done
            sound.cues.push(
              { key: buildingAudio.loop, start: 0, end, loop: true },
              { key, start: Math.max(0, end - 0.08), speech: true }
            )
            if (!upgrade) sound.cues.push({ key: buildingAudio.place, start: 0 })
          }
        }
        if (appearance?.death && /^death/i.test(meta.sequences[state.seq]?.name))
          state.effectSound = appearance.death
        state.restart = false
      }
      instance?.setTeamColor(state.color)
      instance?.setSequenceLoopMode(state.loop ? 2 : 1)
      const interval = meta.sequences[state.seq]?.interval
      if (state.seek != null && interval) {
        instance.frame = interval[0] + state.seek * (interval[1] - interval[0])
        instance.forced = true
        state.seek = null
      }
      if (well) {
        if (/^stand/i.test(meta.sequences[state.seq]?.name)) well.show()
        else well.hide()
      }
      viewer.update(step)
      sound.tick(scene.instances, manualBuild ? (instance.frame - interval[0]) / 1000 : elapsed, state, reset)
      gl.depthMask(true)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      floor?.()
      showDemo?.terrain?.(elapsed)
      viewer.render()
      // Read animated attachment positions after the viewer's bone update.
      showDemo?.draw?.(elapsed)
      if ((demo || interval) && now - last > 55) {
        last = now
        const progress = demo
          ? elapsed / demo.duration
          : (instance.frame - interval[0]) / Math.max(1, interval[1] - interval[0])
        report({ progress, ended: !state.loop && progress >= 1 })
      }
      frameId = requestAnimationFrame(render)
    } catch (e) {
      sound.stop()
      report({ error: e.message })
    }
  }
  async function init() {
    if (demo) {
      showDemo = await buildDemo(demo, db, scene, (f) => viewer.load(f, solve), state)
      sound.cues.push(...(showDemo.cues || []))
    } else {
      const model = await viewer.load(file, solve)
      if (stopped) return
      if (!model) throw Error(loadError || '无法解析模型')
      instance = model.addInstance()
      if (appearance) {
        instance.setVertexColor([...appearance.tint.map((n) => n / 255), 1])
        if (appearance.skin) {
          const skin = await viewer.load(appearance.skin, solve)
          if (stopped) return
          if (skin)
            meta.textures.forEach((ref, i) => {
              if (ref === '#' + appearance.slot) instance.setTexture(i, skin)
            })
        }
      }
      instance.setScene(scene)
      instance.setSequence(state.seq)
      const level = db.skill.get('Ambt')?.levels[0]
      const effect = level && wellSurface(speaker, level)
      if (effect) {
        const model = await viewer.load(effect.file, solve)
        if (stopped) return
        if (model) {
          well = model.addInstance()
          well.setScene(scene)
          well.setLocation([0, 0, wellHeight(level)])
          well.setSequence(0)
          well.setSequenceLoopMode(2)
        }
      }
    }
    await viewer.whenAllLoaded()
    if (!stopped) {
      report({ ready: true })
      frameId = requestAnimationFrame(render)
    }
  }
  init().catch((e) => {
    if (!stopped) report({ error: e.message })
  })
  document.addEventListener('visibilitychange', sound.stop)
  return () => {
    stopped = true
    document.removeEventListener('visibilitychange', sound.stop)
    sound.stop()
    cancelAnimationFrame(frameId)
    scene.clear()
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}

const colors = [
  '#f43131',
  '#436fff',
  '#22c9b5',
  '#aa57ec',
  '#fded32',
  '#ff8b20',
  '#46bc43',
  '#ff9abb',
  '#a1a5ae',
  '#80bafa',
  '#249877',
  '#885a37',
]
const home = { yaw: -0.98, pitch: 0.18, zoom: 1, pan: 0, auto: false }
function cameraHome(demo) {
  if (!demo) return home
  if (demo.process) {
    const p = demo.process
    if (p.hero) return { ...home, yaw: -1.02, pitch: 0.28, zoom: 0.74, pan: -0.11 }
    const tall = p.steps.some((s) => s.unit.scale > 1.1 || ['unp1', 'unp2', 'hcas'].includes(s.unit.id))
    const wide = !!p.tech || p.mode === 'produce' || p.mode === 'ability'
    return {
      ...home,
      yaw: wide ? -1.22 : -1.06,
      pitch: 0.46,
      zoom: tall ? 1.42 : wide ? 1.34 : 1.12,
      pan: tall ? 0.16 : 0.035,
    }
  }
  if (demo.buff)
    return {
      ...home,
      yaw: -1.24,
      pitch: 0.46,
      zoom: demo.carrier || demo.source.building ? 1.02 : 0.72,
      pan: -0.09,
    }
  if (demo.weapon) {
    const air = demo.source.stats.moveheight > 0 && demo.targetUnit.stats.moveheight > 0
    const wide = demo.weapon.positions.length > 1 || demo.source.type === '建筑' || demo.source.scale > 1.4
    return {
      ...home,
      yaw: -1.42,
      pitch: 0.33,
      zoom: wide ? 1.2 : demo.weapon.melee ? 0.82 : 1,
      pan: air ? 0.17 : demo.weapon.melee ? -0.13 : 0,
    }
  }
  if (demo.spin) return { ...home, yaw: -1.42, pitch: 0.33, zoom: 1.32, pan: 0.06 }
  if (demo.barrage?.volcano) return { ...home, yaw: -1.48, pitch: 0.55, zoom: 1.67, pan: 0.05 }
  if (demo.swarm) return { ...home, yaw: -1.46, pitch: 0.63, zoom: 1.2, pan: -0.14 }
  if (demo.level.summonGroup?.length > 2) return { ...home, yaw: -1.42, pitch: 0.61, zoom: 1.23, pan: -0.14 }
  if (demo.barrage)
    return { ...home, yaw: -1.55, pitch: demo.barrage.fan ? 0.83 : 0.46, zoom: 1.24, pan: -0.04 }
  if (demo.reaction?.kind === 'cyclone') return { ...home, yaw: -1.46, pitch: 0.29, zoom: 1.45, pan: 0.23 }
  if (['impale', 'fire'].includes(demo.reaction?.kind))
    return { ...home, yaw: -1.47, pitch: 0.28, zoom: 1.23, pan: 0.1 }
  if (demo.action?.kind === 'split') return { ...home, yaw: -1.42, pitch: 0.63, pan: -0.17, zoom: 1.08 }
  if (demo.action?.kind === 'hex') return { ...home, yaw: -1.4, pitch: 0.32, pan: -0.15, zoom: 0.8 }
  if (demo.plan) return { ...home, yaw: -1.45, pitch: 0.48, zoom: 1.32 }
  if (demo.skill.code === 'AEsf') return { ...home, yaw: -1.4, pitch: 0.42, zoom: 1.25, pan: 0.1 }
  if (demo.lightning?.bolts.length > 1) return { ...home, yaw: -1.5, pitch: 0.72, pan: -0.13, zoom: 1.22 }
  if (demo.skill.code === 'Amls') return { ...home, yaw: -1.45, pitch: 0.4, pan: 0.26, zoom: 1.24 }
  if (demo.skill.code === 'Alit') return { ...home, yaw: -1.45, pitch: 0.4, zoom: 1.38 }
  return { ...home, yaw: -1.4, pitch: 0.36 }
}
const voiceLabels = {
  what: '选中',
  yes: '回应',
  yesattack: '攻击',
  warcry: '战吼',
  ready: '就绪',
  pissed: '连续点击',
}
function Player({
  row,
  db,
  meta,
  icon,
  change,
  high,
  expand,
  expanded,
  demo,
  leaveDemo,
  speaker,
  appearance,
  reselect,
}) {
  const building = speaker?.building
  const fx = building && buildingSounds(db.mechanics.sounds, speaker)
  const voices = speaker?.voice
    ? Object.keys(voiceLabels).filter((type) => db.mechanics.sounds?.clips[speaker.voice + type])
    : []
  const [showVoices, setVoices] = useState(false)
  const samples = voices.map((type) => [voiceLabels[type], speaker.voice + type])
  if (building?.birth)
    samples.push(['放置', fx.place], ['施工', fx.constructing], ['建造循环', fx.loop], ['建造完成', fx.done])
  if (building?.upgrades.length || building?.from.length) samples.push(['升级完成', fx.upgrade])
  if (building && speaker.researches.length) samples.push(['研究完成', fx.research])
  if (demo?.process?.mode === 'produce' && db.mechanics.sounds.clips[demo.targetUnit.voice + 'ready'])
    samples.push(['训练完成', demo.targetUnit.voice + 'ready'])
  const initial = {
    ...home,
    playing: true,
    seq: -1,
    loop: true,
    color: 1,
    speed: 1,
    speech: localStorage.getItem('atlas-speech') !== 'off',
    blood: localStorage.getItem('atlas-blood') === 'on',
    greeting: building
      ? !demo || demo.onSelection
        ? fx.selection
        : null
      : voices.length && !demo?.process && !demo?.buff
        ? speaker.voice +
          (demo?.weapon && voices.includes('yesattack')
            ? 'yesattack'
            : demo && voices.includes('yes')
              ? 'yes'
              : voices[0])
        : null,
    volume: clamp(Number(localStorage.getItem('atlas-volume') ?? 0.5), 0, 1),
    lift:
      demo?.path &&
      !demo.path.arc &&
      ['AHtb', 'ANfb', 'AUdc', 'AEsh', 'Aens', 'AIsb', 'AIfb', 'AIcb'].includes(demo.skill.code)
        ? 48
        : 0,
  }
  const canvas = useRef(),
    control = useRef({ ...initial })
  const previousSelect = useRef(reselect)
  useEffect(() => {
    if (reselect === previousSelect.current) return
    previousSelect.current = reselect
    const state = control.current
    const p = demo?.process
    const elapsed = (demo?.duration || 0) * progress
    const active = p?.steps.find((s) => elapsed >= s.start && elapsed < s.end)
    const key = active ? fx?.constructing : fx?.selection || initial.greeting
    if (key && state.speech) {
      state.sample = key
      state.previewVoice = !state.playing
    }
  }, [reselect])
  const [unlocked, setUnlocked] = useState(soundReady)
  function volume(value) {
    if (value) unlockSound()
    localStorage.setItem('atlas-volume', value)
    apply({ volume: value })
    setUnlocked(!!value)
  }
  useEffect(() => {
    const enable = () => {
      if (control.current.volume) {
        unlockSound()
        setUnlocked(true)
      }
    }
    window.addEventListener('click', enable)
    window.addEventListener('keydown', enable)
    return () => {
      window.removeEventListener('click', enable)
      window.removeEventListener('keydown', enable)
    }
  }, [])
  const [props, set] = useState(initial),
    [progress, seek] = useState(0),
    [ready, loaded] = useState(false)
  const [error, fail] = useState(''),
    [palette, toggle] = useState(false)
  function apply(diff) {
    Object.assign(control.current, diff)
    set({ ...control.current })
  }
  useEffect(() => {
    if (!meta) return
    const stand =
      speaker && (speaker.building || speaker.animProps.length)
        ? meta.sequences.indexOf(unitSequence(meta, speaker))
        : meta.sequences.findIndex((x) => /^stand(?:\s*\d+)?$/i.test(x.name))
    apply(
      demo
        ? { seq: -1, ...cameraHome(demo) }
        : {
            seq: stand < 0 ? (meta.sequences.length ? 0 : -1) : stand,
            ...(appearance ? { zoom: 1.2, pitch: 0.32 } : null),
          }
    )
    try {
      return run(
        canvas.current,
        db,
        row.file,
        meta,
        control.current,
        (msg) => {
          if (msg.error) fail(msg.error)
          if (msg.ready) loaded(true)
          if (msg.progress != null) seek(msg.progress)
          if (msg.ended && control.current.playing) apply({ playing: false })
        },
        demo,
        appearance,
        fx,
        speaker
      )
    } catch (e) {
      fail(e.message)
    }
  }, [meta, row.file, db])
  const current = meta?.sequences[props.seq]
  const length = demo?.duration ?? (current ? (current.interval[1] - current.interval[0]) / 1000 : 0)
  const status = demo?.process && processStatus(demo.process, progress * length)
  const clips =
    appearance && meta
      ? [
          ['待机', /^stand(?:\s*-?\s*\d+)?$/i, true],
          ['受击', /hit/i, false],
          [appearance.tab === 'items' ? '消失' : '破坏', /^death(?:\s*-?\d+)?$/i, false],
          ['开启', /^death alternate/i, false],
          [appearance.tab === 'items' ? '出现' : '重建', /^birth/i, false],
          ['开启', /^morph$/i, false],
          ['关闭', /^morph alternate/i, false],
        ]
          .map(([name, pattern, loop]) => ({
            name,
            seq: meta.sequences.findIndex((s) => pattern.test(s.name.trim())),
            loop,
          }))
          .filter((c) => c.seq >= 0)
      : []
  const drag = useRef(null)
  function move(e) {
    const s = control.current,
      d = drag.current
    if (!d) return
    if (e.buttons === 2 || e.shiftKey) s.pan = clamp(d.pan + (e.clientY - d.y) / 250, -2, 2)
    else {
      s.yaw = d.yaw - (e.clientX - d.x) * 0.009
      s.pitch = clamp(d.pitch + (e.clientY - d.y) * 0.009, -1.45, 1.45)
    }
  }
  return (
    <>
      <div className={'ground' + (demo ? ' sceneGround' : '')}>
        <div />
      </div>
      <canvas
        className={ready ? 'ready' : ''}
        ref={canvas}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          e.target.setPointerCapture(e.pointerId)
          drag.current = { ...control.current, x: e.clientX, y: e.clientY }
        }}
        onLostPointerCapture={() => (drag.current = null)}
        onPointerMove={move}
        onDoubleClick={() => apply(cameraHome(demo))}
        onWheel={(e) => {
          const s = control.current
          s.zoom = clamp(s.zoom * Math.exp(e.deltaY * 0.001), 0.12, 6)
        }}
      />
      {error ? (
        <div className="empty">
          {icon}
          <TriangleAlert />
          预览不可用 · {error}
        </div>
      ) : (
        !ready && <div className="empty">正在加载模型…</div>
      )}
      <div className="stage-top">
        <div className="switch">
          {demo
            ? leaveDemo && (
                <button className="on" onClick={leaveDemo}>
                  {demo.basic || demo.unitPreview ? '返回模型' : '查看单项'}
                </button>
              )
            : ['经典', '高清'].map((label, i) => (
                <button
                  key={label}
                  disabled={!change[i]}
                  className={high === !!i ? 'on' : ''}
                  onClick={change[i]}
                >
                  {label}
                </button>
              ))}
        </div>
        <div className="tools">
          {samples.length > 0 && (
            <>
              <button
                className={showVoices ? 'on' : ''}
                title={building ? '建筑音效' : '人物语音'}
                aria-expanded={showVoices}
                onClick={() => {
                  setVoices(!showVoices)
                  toggle(false)
                }}
              >
                <Speech />
              </button>
              {showVoices && (
                <div className="voiceMenu">
                  <label>
                    <input
                      type="checkbox"
                      checked={props.speech}
                      onChange={(e) => {
                        localStorage.setItem('atlas-speech', e.target.checked ? 'on' : 'off')
                        apply({ speech: e.target.checked })
                      }}
                    />
                    {building ? '自动播放选中声和完工语音' : '自动播放' + speaker.name + '语音'}
                  </label>
                  {samples
                    .filter(([, key]) => key)
                    .map(([label, key]) => (
                      <button
                        key={label}
                        onClick={() => {
                          volume(props.volume || 0.5)
                          apply({ sample: key, previewVoice: !props.playing })
                        }}
                      >
                        {label}
                      </button>
                    ))}
                </div>
              )}
            </>
          )}
          <div className="stageOption">
            <button
              title={props.volume && unlocked ? '静音' : '开启音效'}
              onClick={() => volume(props.volume && unlocked ? 0 : props.volume || 0.5)}
            >
              {props.volume && unlocked ? <Volume2 /> : <VolumeX />}
            </button>
            <label>
              音量
              <input
                type="range"
                aria-label="音效音量"
                min="0"
                max="1"
                step="0.05"
                value={props.volume}
                onChange={(e) => volume(+e.target.value)}
              />
            </label>
          </div>
          {demo && damageTarget(demo, db) && (
            <button
              className={props.blood ? 'on' : ''}
              aria-label="受伤血花"
              aria-pressed={props.blood}
              title={props.blood ? '关闭受伤血花' : '开启受伤血花'}
              onClick={() => {
                localStorage.setItem('atlas-blood', props.blood ? 'off' : 'on')
                apply({ blood: !props.blood })
              }}
            >
              <Droplet />
            </button>
          )}
          {demo?.path && !demo.path.ground && !demo.barrage?.herd && (
            <div className="stageOption">
              <button title="调整飞行高度" aria-label="调整飞行高度">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                >
                  <path d="M2 16 Q10 -7 18 16 M12 14 L18 16 L19 10" />
                </svg>
              </button>
              <label>
                额外高度 +{props.lift}
                <input
                  type="range"
                  aria-label="额外飞行高度"
                  min="0"
                  max="180"
                  step="2"
                  value={props.lift}
                  onChange={(e) => apply({ lift: +e.target.value })}
                />
              </label>
            </div>
          )}
          <button
            className={props.auto ? 'on' : ''}
            title="自动旋转"
            onClick={() => apply({ auto: !props.auto })}
          >
            <Orbit />
          </button>
          <button
            title="队伍颜色"
            onClick={() => {
              setVoices(false)
              toggle(!palette)
            }}
          >
            <Palette />
          </button>
          <button title="重置视角" onClick={() => apply(cameraHome(demo))}>
            <RotateCcw />
          </button>
          <button title={expanded ? '退出大图' : '放大预览'} onClick={expand}>
            {expanded ? <Minimize /> : <Maximize />}
          </button>
          {palette && (
            <div className="palette">
              {colors.map((color, i) => (
                <button
                  key={i}
                  title={'队伍 ' + (i + 1)}
                  style={{ background: color }}
                  className={props.color === i ? 'chosen' : ''}
                  onClick={() => {
                    apply({ color: i })
                    toggle(false)
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="controls">
        {clips.length > 1 && (
          <div className="objectActions switch">
            {clips.map(({ name, seq, loop }) => (
              <button
                key={name}
                className={props.seq === seq ? 'on' : ''}
                onClick={() => apply({ seq, loop, playing: true, restart: true, seek: null })}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        {status && (
          <div className="processStatus">
            <span>{status.text}</span>
            {status.seconds > 0 && (
              <b>
                {Math.floor(status.progress * 100)}% · {Math.floor(status.seconds * status.progress)} /{' '}
                {status.seconds} 秒
              </b>
            )}
            <i style={{ width: status.progress * 100 + '%' }} />
          </div>
        )}
        <div className="hint">
          <Mouse size={14} /> 拖动旋转 <i /> 滚轮缩放 <i /> 右键平移
        </div>
        {(current || demo) && (
          <div className="player">
            <button
              className="play"
              title={props.playing ? '暂停' : '播放'}
              onClick={() => apply({ playing: !props.playing, restart: progress >= 1, previewVoice: false })}
            >
              {props.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </button>
            {demo ? (
              <span className="clip">
                {demo.process
                  ? modeLabels[demo.process.mode] + '演示'
                  : demo.buff
                    ? '状态预览'
                    : demo.plan
                      ? '第 ' +
                        Math.min(demo.plan.waves, 1 + Math.floor((progress * length) / demo.plan.period)) +
                        ' / ' +
                        demo.plan.waves +
                        ' 波'
                      : demo.basic
                        ? '普攻 ' + demo.weapon.slot.index
                        : '技能演示'}
              </span>
            ) : (
              <label className="clip">
                <select
                  aria-label="选择动画"
                  value={props.seq}
                  onChange={(e) => apply({ seq: +e.target.value, playing: true, restart: true })}
                >
                  {meta.sequences.map((s, i) => (
                    <option key={i} value={i}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </label>
            )}
            <input
              aria-label="动画进度"
              type="range"
              min={0}
              max={1}
              step={0.001}
              value={progress}
              style={{ '--p': progress * 100 + '%' }}
              onChange={(e) => {
                seek(+e.target.value)
                apply({ seek: +e.target.value, playing: false })
              }}
            />
            <small>
              {(progress * length).toFixed(1)} / {length.toFixed(1)}s
            </small>
            <select
              className="speed"
              aria-label="播放速度"
              value={props.speed}
              onChange={(e) => apply({ speed: +e.target.value })}
            >
              {[0.25, 0.5, 1, 1.5, 2].map((s) => (
                <option value={s} key={s}>
                  {s}×
                </option>
              ))}
            </select>
            <button
              className={props.loop ? 'on' : ''}
              title="循环播放"
              onClick={() => apply({ loop: !props.loop })}
            >
              <Repeat2 />
            </button>
          </div>
        )}
      </div>
    </>
  )
}

export function Stage({
  db,
  row,
  meta,
  alt,
  selectVariant,
  icon,
  children,
  demo,
  leaveDemo,
  speaker,
  appearance,
  reselect,
}) {
  const [expanded, set] = useState(false)
  useEffect(() => {
    const close = (e) => {
      if (e.key === 'Escape') set(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])
  return (
    <section className={'stage' + (expanded ? ' expanded' : '')}>
      <div className="sky" />
      <div className="veil" />
      {children ||
        (row && !row.error ? (
          <Player
            key={
              row.file +
              (appearance?.variation ?? '') +
              (demo
                ? demo.key ||
                  [demo.skill.id, demo.skill.levels.indexOf(demo.level), demo.lightning?.bolts.length].join(
                    '-'
                  )
                : '')
            }
            demo={demo}
            speaker={speaker}
            appearance={appearance}
            reselect={reselect}
            leaveDemo={leaveDemo}
            db={db}
            row={row}
            meta={meta}
            high={norm(row.file).startsWith(HD)}
            change={alt.map((item, i) => (item ? () => selectVariant(i) : null))}
            icon={icon}
            expanded={expanded}
            expand={() => set(!expanded)}
          />
        ) : (
          <div className="empty">
            {icon}
            {row?.error || '没有关联的模型资源'}
          </div>
        ))}
    </section>
  )
}
