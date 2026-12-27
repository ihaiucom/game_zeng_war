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
} from 'lucide-react'
import { base, norm, HD, resolveTexture, resolveModel, endpoint } from '../shared/catalog.js'
import { buildDemo } from './demo.js'

const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
function run(canvas, db, file, meta, state, report, demo) {
  const { ModelViewer, handlers } = window.ModelViewer.viewer
  const viewer = new ModelViewer(canvas, { alpha: true, antialias: true, premultipliedAlpha: true })
  const scene = viewer.addScene(),
    gl = viewer.gl
  scene.alpha = true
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
    loadError,
    showDemo,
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
  const { min, max } = demo
    ? { min: [-340, -120, -35], max: [340, 120, 310] }
    : seq?.extent?.boundsRadius
      ? seq.extent
      : meta.extent
  const size = max.map((v, i) => v - min[i])
  const center = max.map((v, i) => (v + min[i]) / 2)
  const effect = /^(abilities|objects)\//.test(base(file))
  if (!demo && !effect && min[2] < 0 && -min[2] < size[2] * 0.3) center[2] = max[2] * 0.48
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
      if (showDemo) {
        if (state.restart) elapsed = 0
        if (state.seek != null) {
          elapsed = state.seek * demo.duration
          // Attachment particles are integrated over time by the MDX viewer.
          // Rebuild the last second when jumping to a paused frame.
          viewer.clearEmittedObjects()
          for (let t = Math.max(0, elapsed - 1); t < elapsed; t += 0.05) {
            showDemo.update(t, state.color)
            viewer.update(Math.min(50, (elapsed - t) * 1000))
          }
        }
        state.restart = false
        state.seek = null
        if (state.playing) elapsed += (dt * state.speed) / 1000
        if (elapsed >= demo.duration) elapsed = state.playing && state.loop ? 0 : demo.duration
        showDemo.update(elapsed, state.color)
      } else if (instance.sequence !== state.seq || state.restart) {
        instance.setSequence(state.seq)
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
      viewer.update(state.playing ? dt * state.speed : 0)
      gl.depthMask(true)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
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
      report({ error: e.message })
    }
  }
  async function init() {
    if (demo) showDemo = await buildDemo(demo, db, scene, (f) => viewer.load(f, solve))
    else {
      const model = await viewer.load(file, solve)
      if (stopped) return
      if (!model) throw Error(loadError || '无法解析模型')
      instance = model.addInstance()
      instance.setScene(scene)
      instance.setSequence(state.seq)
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
  return () => {
    stopped = true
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
  if (demo.plan) return { ...home, yaw: -1.45, pitch: 0.48, zoom: 1.32 }
  if (demo.skill.code === 'AEsf') return { ...home, yaw: -1.4, pitch: 0.42, zoom: 1.25, pan: 0.1 }
  if (demo.lightning?.bolts.length > 1) return { ...home, yaw: -1.5, pitch: 0.72, pan: -0.13, zoom: 1.22 }
  if (demo.skill.code === 'Amls') return { ...home, yaw: -1.45, pitch: 0.4, pan: 0.26, zoom: 1.24 }
  if (demo.skill.code === 'Alit') return { ...home, yaw: -1.45, pitch: 0.4, zoom: 1.38 }
  return { ...home, yaw: -1.4, pitch: 0.36 }
}
const initial = { ...home, playing: true, seq: -1, loop: true, color: 1, speed: 1 }
function Player({ row, db, meta, icon, change, high, expand, expanded, demo, leaveDemo }) {
  const canvas = useRef(),
    control = useRef({ ...initial })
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
    const stand = meta.sequences.findIndex((x) => /^stand(?:\s*\d+)?$/i.test(x.name))
    apply(
      demo ? { seq: -1, ...cameraHome(demo) } : { seq: stand < 0 ? (meta.sequences.length ? 0 : -1) : stand }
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
        demo
      )
    } catch (e) {
      fail(e.message)
    }
  }, [meta, row.file, db])
  const current = meta?.sequences[props.seq]
  const length = demo?.duration ?? (current ? (current.interval[1] - current.interval[0]) / 1000 : 0)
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
          {demo ? (
            <button className="on" onClick={leaveDemo}>
              查看单项
            </button>
          ) : (
            ['经典', '高清'].map((label, i) => (
              <button
                key={label}
                disabled={!change[i]}
                className={high === !!i ? 'on' : ''}
                onClick={change[i]}
              >
                {label}
              </button>
            ))
          )}
        </div>
        <div className="tools">
          <button
            className={props.auto ? 'on' : ''}
            title="自动旋转"
            onClick={() => apply({ auto: !props.auto })}
          >
            <Orbit />
          </button>
          <button title="队伍颜色" onClick={() => toggle(!palette)}>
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
        <div className="hint">
          <Mouse size={14} /> 拖动旋转 <i /> 滚轮缩放 <i /> 右键平移
        </div>
        {(current || demo) && (
          <div className="player">
            <button
              className="play"
              title={props.playing ? '暂停' : '播放'}
              onClick={() => apply({ playing: !props.playing, restart: progress >= 1 })}
            >
              {props.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </button>
            {demo ? (
              <span className="clip">
                {demo.plan
                  ? '第 ' +
                    Math.min(demo.plan.waves, 1 + Math.floor((progress * length) / demo.plan.period)) +
                    ' / ' +
                    demo.plan.waves +
                    ' 波'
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

export function Stage({ db, row, meta, alt, selectVariant, icon, children, demo, leaveDemo }) {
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
              (demo
                ? [demo.skill.id, demo.skill.levels.indexOf(demo.level), demo.lightning?.bolts.length].join(
                    '-'
                  )
                : '')
            }
            demo={demo}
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
