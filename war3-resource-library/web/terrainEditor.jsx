import { useEffect, useRef, useState } from 'react'
import {
  FilePlus2,
  FolderOpen,
  Undo2,
  Redo2,
  Download,
  Save,
  Moon,
  Grid3X3,
  Waves,
  Mountain,
  Paintbrush,
  Route,
  Minus,
  Plus,
  RotateCcw,
  Focus,
  Move,
  ScanEye,
  ChevronDown,
  ChevronUp,
  X,
  RefreshCcw,
  Maximize,
  Minimize,
  Scan,
  FlipHorizontal,
  Square,
  Circle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { endpoint } from '../shared/catalog.js'
import { openMap, exportMap } from '../shared/mapFile.js'
import {
  at,
  height,
  clamp,
  newTerrain,
  writeTerrain,
  readTerrain,
  makePathing,
  beginStroke,
  strokeTo,
  finishStroke,
  replay,
} from '../shared/terrain.js'
import { createTerrainView } from './terrainScene.js'
import './terrain.css'
import { mapTools } from './mapTools.js'
import { readObjects } from '../shared/placements.js'
import { objectLayer } from './mapScene.js'
import { ToolBar, MapPanel, HeroRoster } from './mapPanel.jsx'
import { Resources, BaseShortcuts } from './economyPanel.jsx'
import { mapCamera } from './mapCamera.js'
import { RunSave } from './runSave.jsx'

const cliffTools = [
  ['down2', '降低两层', 'cliffbrush07'],
  ['down', '降低一层', 'cliffbrush06'],
  ['level', '同一层', 'cliffbrush02'],
  ['up', '升高一层', 'cliffbrush03'],
  ['up2', '升高两层', 'cliffbrush04'],
  ['deep', '深水', 'cliffbrush00'],
  ['shallow', '浅水', 'cliffbrush01'],
  ['ramp', '斜坡', 'rampbrush00'],
  ['dry', '移除水', 'cliffbrush02'],
  ['unramp', '去斜坡', 'cliffbrush05'],
]
const sculptTools = [
  ['raise', '升高', 'heightbrush00'],
  ['lower', '降低', 'heightbrush04'],
  ['plateau', '平台', 'heightbrush01'],
  ['noise', '杂点', 'heightbrush03'],
  ['smooth', '平滑', 'heightbrush02'],
]
const masks = [
  ['blight', '荒芜'],
  ['clean', '移除荒芜'],
  ['boundary', '边界', 'boundaryplace'],
  ['open', '移除边界', 'boundaryremove'],
]
const sizes = [1, 2, 3, 5, 8]
const glyph = (name) => endpoint('png', 'replaceabletextures/worldeditui/' + name + '.dds')
const defaultBrush = {
  paint: 0,
  variation: -1,
  cliff: null,
  cliffType: 0,
  sculpt: null,
  size: 3,
  strength: 45,
  square: false,
  path: null,
  block: true,
}
const parsers = () => window.ModelViewer.parsers.w3x
const api = (url) =>
  fetch('/terrain/' + url).then((r) => {
    if (!r.ok) throw Error('无法读取地图，请检查来源文件')
    return r
  })
let pending
function storage() {
  if (!pending)
    pending = new Promise((resolve, reject) => {
      const request = indexedDB.open('war-atlas-terrain', 1)
      request.onupgradeneeded = () => {
        for (const key of ['draft', 'names']) request.result.createObjectStore(key)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  return pending
}
async function lookup(key) {
  const db = await storage()
  return new Promise((resolve, reject) => {
    const req = key
      ? db.transaction('draft').objectStore('draft').get(key)
      : db.transaction('names').objectStore('names').getAll()
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
async function persist(key, doc) {
  const db = await storage()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['draft', 'names'], 'readwrite')
    const { terrain, ...meta } = doc
    tx.objectStore('draft').put({ ...meta, bytes: writeTerrain(terrain), pathing: terrain.pathing }, key)
    tx.objectStore('names').put({ key, name: doc.name, updated: Date.now() }, key)
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}
function download(name, bytes) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }))
  const a = document.createElement('a')
  a.download = name
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
function Button({ title, icon: Icon, children, on, onClick, disabled }) {
  return (
    <button
      className={on ? 'te-on' : ''}
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={on}
      onClick={onClick}
      disabled={disabled}
    >
      {Icon && <Icon size={16} />}
      {children}
    </button>
  )
}
function Tile({ tile, title, on, click }) {
  return (
    <button
      type="button"
      className={'te-tile ' + (on ? 'te-on' : '')}
      title={title}
      aria-label={title}
      aria-pressed={on}
      onClick={click}
    >
      <span
        style={{
          backgroundImage: 'url(' + endpoint('png', tile.file) + ')',
          backgroundSize: tile.wide ? '800% 400%' : '400% 400%',
          backgroundPosition: tile.wide ? '42.857% 100%' : '100% 100%',
        }}
      />
    </button>
  )
}
function ToolGrid({ tools, value, select }) {
  return (
    <div className="te-grid">
      {tools.map(([id, title, icon]) => (
        <button
          key={id}
          onClick={() => select(id)}
          aria-label={title}
          title={title}
          aria-pressed={id === value}
          className={id === value ? 'te-on' : ''}
        >
          <img src={glyph(icon)} draggable={false} />
          <span>{title}</span>
        </button>
      ))}
    </div>
  )
}

function Panel({ m, cat, brush: b, change, combo, setCombo }) {
  const set = cat.sets[m.tileset]
  function choose(kind, value) {
    change({
      ...(combo && kind !== 'path' ? {} : { paint: null, cliff: null, sculpt: null }),
      ...(kind === 'paint' ? { variation: -1 } : {}),
      path: null,
      [kind]: value,
    })
  }
  function title(kind, text, Icon, value, init) {
    return (
      <div className="te-label">
        <label>
          <input
            type="checkbox"
            checked={b[kind] != null}
            onChange={(e) => (e.target.checked ? choose(kind, init) : change({ [kind]: null }))}
          />
          <Icon size={15} />
          {text}
        </label>
        <span>{value}</span>
      </div>
    )
  }
  const tile = cat.tiles[m.tiles[b.paint]]
  return (
    <aside className="te-panel">
      <div className="te-title">
        <Mountain size={18} />
        <b>地形面板</b>
        <label title="可同时应用地表、悬崖和高度">
          <input
            type="checkbox"
            checked={combo}
            onChange={(e) => {
              setCombo(e.target.checked)
              if (!e.target.checked) change({ paint: 0, cliff: null, sculpt: null, path: null })
            }}
          />
          组合笔刷
        </label>
      </div>
      <div className="te-scroll">
        <section>
          {title('paint', '地表纹理', Paintbrush, tile?.name || masks.find((t) => t[0] === b.paint)?.[1], 0)}
          <div className="te-tiles">
            {m.tiles.map((id, i) => (
              <Tile
                key={id + i}
                tile={cat.tiles[id]}
                title={cat.tiles[id].name + ' · ' + id}
                on={i === b.paint}
                click={() => choose('paint', i)}
              />
            ))}
          </div>
          <div className="te-masks">
            {masks.map(([id, name, img]) => (
              <button
                key={id}
                className={b.paint === id ? 'te-on' : ''}
                onClick={() => choose('paint', id)}
                title={name}
                aria-pressed={b.paint === id}
              >
                {img ? (
                  <img src={glyph(img)} />
                ) : (
                  <i
                    style={{ backgroundImage: 'url(' + endpoint('png', set.blight) + ')' }}
                    className={id === 'clean' ? 'te-slash' : ''}
                  />
                )}
                {name}
              </button>
            ))}
          </div>
          {tile && (
            <label className="te-form">
              纹理变体
              <select
                aria-label="纹理变体"
                value={b.variation}
                onChange={(e) => change({ variation: +e.target.value })}
              >
                <option value={-1}>随机</option>
                {Array.from({ length: tile.wide ? 17 : 2 }, (_, i) => (
                  <option value={i} key={i}>
                    变体 {i + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
        </section>
        <section>
          {title(
            'cliff',
            '悬崖与水域',
            Waves,
            cliffTools.find((t) => t[0] === b.cliff)?.[1] || (b.cliff === 'face' ? '更换崖面' : ''),
            'up'
          )}
          <ToolGrid tools={cliffTools} value={b.cliff} select={(v) => choose('cliff', v)} />
          <div className="te-cliffs">
            {m.cliffs.map((id, i) => {
              const cliff = cat.cliffs[id]
              return (
                <button
                  key={id + i}
                  title={cliff.name + ' · ' + id}
                  onClick={() => {
                    if (!b.cliff) choose('cliff', 'face')
                    change({ cliffType: i })
                  }}
                  className={b.cliffType === i ? 'te-on' : ''}
                >
                  <img src={endpoint('thumb', cliff.file)} />
                  {cliff.name}
                </button>
              )
            })}
            <button onClick={() => choose('cliff', 'face')} className={b.cliff === 'face' ? 'te-on' : ''}>
              换崖面
            </button>
          </div>
        </section>
        <section>
          {title('sculpt', '地形高度', Mountain, sculptTools.find((t) => t[0] === b.sculpt)?.[1], 'raise')}
          <ToolGrid tools={sculptTools} value={b.sculpt} select={(v) => choose('sculpt', v)} />
          <label className="te-form">
            力度
            <input
              aria-label="笔刷力度"
              type="range"
              min="1"
              max="100"
              value={b.strength}
              onChange={(e) => change({ strength: +e.target.value })}
            />
            <output>{b.strength}%</output>
          </label>
        </section>
        <section>
          <div className="te-label">
            <b>笔刷大小</b>
            <span>{b.size} 格</span>
          </div>
          <div className="te-sizes">
            {sizes.map((n) => (
              <Button key={n} on={b.size === n} title={n + ' 格'} onClick={() => change({ size: n })}>
                <i style={{ width: 5 + n * 2, height: 5 + n * 2, borderRadius: b.square ? 2 : '50%' }} />
                {n}
              </Button>
            ))}
          </div>
          <div className="te-shape">
            <Button icon={Circle} on={!b.square} onClick={() => change({ square: false })}>
              圆形
            </Button>
            <Button icon={Square} on={b.square} onClick={() => change({ square: true })}>
              方形
            </Button>
          </div>
        </section>
        <section>
          {title('path', '寻路限制', Route, b.path ? (b.block ? '禁止' : '允许') : '', 'ground')}
          <div className="te-shape">
            {[
              ['ground', '地面'],
              ['air', '空中'],
              ['build', '建造'],
            ].map(([id, label]) => (
              <Button key={id} on={b.path === id} onClick={() => choose('path', id)}>
                {label}
              </Button>
            ))}
          </div>
          {b.path && (
            <div className="te-shape">
              <Button on={b.block} onClick={() => change({ block: true })}>
                禁止
              </Button>
              <Button on={!b.block} onClick={() => change({ block: false })}>
                允许
              </Button>
            </div>
          )}
        </section>
      </div>
    </aside>
  )
}
function NewMap({ cat, create, close }) {
  const [name, rename] = useState('未命名地形'),
    [id, choose] = useState('L'),
    [w, width] = useState(64),
    [h, height] = useState(64),
    [level, layer] = useState(2),
    [water, depth] = useState(0),
    [tile, paint] = useState(0)
  const set = cat.sets[id]
  const dims = [32, 64, 96, 128, 160, 192, 224, 256]
  return (
    <div
      className="te-shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <form
        className="te-dialog"
        onSubmit={(e) => {
          e.preventDefault()
          const terrain = newTerrain(cat, id, w, h, level, water, tile)
          terrain.pathing = makePathing(terrain, cat)
          create({
            name: (name.trim() || '未命名地形') + '.w3x',
            terrain,
            original: null,
            starts: [[w / 2, h / 2]],
          })
        }}
      >
        <div className="te-label">
          <b>新建地图</b>
          <Button icon={X} title="关闭" onClick={close} />
        </div>
        <label>
          名称
          <input required value={name} maxLength={60} onChange={(e) => rename(e.target.value)} />
        </label>
        <label>
          地形集
          <select
            value={id}
            onChange={(e) => {
              choose(e.target.value)
              paint(0)
            }}
          >
            {Object.entries(cat.sets).map(([key, set]) => (
              <option key={key} value={key}>
                {set.name}
              </option>
            ))}
          </select>
        </label>
        <div className="te-tiles">
          {set.tiles.map((key, i) => (
            <Tile
              key={key}
              title={cat.tiles[key].name}
              tile={cat.tiles[key]}
              on={tile === i}
              click={() => paint(i)}
            />
          ))}
        </div>
        <label>
          尺寸
          <select aria-label="宽度" value={w} onChange={(e) => width(+e.target.value)}>
            {dims.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>{' '}
          ×{' '}
          <select aria-label="高度" value={h} onChange={(e) => height(+e.target.value)}>
            {dims.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <label>
          起始层级
          <input type="number" min="0" max="13" value={level} onChange={(e) => layer(+e.target.value)} />
        </label>
        <label>
          初始水位
          <select value={water} onChange={(e) => depth(+e.target.value)}>
            <option value="0">陆地</option>
            <option value="1">浅水</option>
            <option value="2">深水</option>
          </select>
        </label>
        <button className="te-gold">创建地图</button>
      </form>
    </div>
  )
}

function CanvasEditor({ doc, cat, source, allMaps, drafts, create, importFile, reset, storageError, db }) {
  const m = doc.terrain
  const [w] = useState(() => mapTools(doc, db, cat, parsers()))
  const layer = useRef(),
    shadow = useRef(),
    hud = useRef()
  const canvas = useRef(),
    mini = useRef(),
    view = useRef(),
    input = useRef(),
    point = useRef(),
    pointer = useRef(),
    drag = useRef(),
    saved = useRef(0)
  const history = useRef({ back: [], forward: [] }).current
  const [brush, setBrush] = useState(defaultBrush),
    [combo, setCombo] = useState(false),
    [full, expand] = useState(false)
  const [ready, setReady] = useState(false),
    [err, error] = useState(''),
    [msg, say] = useState(''),
    [status, report] = useState(storageError ? '仅本次会话' : doc.restored ? '草稿已恢复' : '原始地图')
  const [camera, setCamera] = useState(),
    [hover, readout] = useState(),
    [modal, dialog] = useState(false),
    [collapsed, collapse] = useState(false)
  const [display, options] = useState({
    grid: false,
    edges: true,
    path: false,
    edgeScroll: true,
    water: true,
    waves: true,
    night: false,
  })
  const [, update] = useState(0)
  w.update = () => update((v) => v + 1)
  w.notify = notify
  w.display = display
  w.modal = modal
  w.commit = (edit) => {
    history.back.push(edit)
    history.forward.length = 0
    if (history.back.length > 100) history.back.shift()
    changed()
  }
  function notify(text) {
    say(text)
  }
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => say(''), 3500)
    return () => clearTimeout(t)
  }, [msg])
  function change(diff) {
    setBrush((old) => ({ ...old, ...diff }))
    if (diff.path) options((v) => ({ ...v, path: true }))
    else if (brush.path && diff.path === null) options((v) => ({ ...v, path: false }))
  }
  function toggle(k) {
    options((o) => ({ ...o, [k]: !o[k] }))
  }
  useEffect(() => {
    let objects
    const controls = mapCamera(w, canvas.current, pointer, drag)
    try {
      objects = objectLayer(w, layer.current, shadow.current, hud.current)
      const v = (view.current = createTerrainView(canvas.current, mini.current, doc, cat, {
        ready: () => setReady(true),
        camera: (camera) => {
          setCamera(camera)
          if (pointer.current && w.view) {
            const pos = w.view.pick(pointer.current)
            if (w.pick || w.run) w.cursor(pos)
            if (!w.run && w.tab === 'terrain') {
              point.current = pos
              w.view.cursor(pos, w.brush)
            }
          }
        },
        error,
        chunk: objects.chunk,
        frame: (...args) => {
          try {
            objects.draw(...args)
            controls.frame(args[0])
          } catch (e) {
            error(e.message)
            console.error(e)
            objects.dispose()
          }
        },
      }))
      w.view = v
      return () => {
        controls.dispose()
        objects.dispose()
        v.dispose()
      }
    } catch (e) {
      controls.dispose()
      objects?.dispose()
      error(e.message)
    }
  }, [])
  useEffect(() => view.current?.options(display), [display])
  const painting = !w.run && w.tab === 'terrain'
  w.brush = brush
  useEffect(() => view.current?.cursor(painting ? point.current : null, brush), [brush, painting])
  async function save() {
    const n = ++saved.current
    report('正在保存')
    try {
      await persist(source, doc)
      if (n === saved.current) report('草稿已保存')
    } catch {
      report('未保存')
      notify('浏览器存储不可用，请导出地图副本')
    }
  }
  function changed() {
    w.mapIdentity = null
    view.current.refreshMini()
    update((v) => v + 1)
    save()
  }
  function undo(forward) {
    if (drag.current || w.run) return
    const from = forward ? history.forward : history.back,
      to = forward ? history.back : history.forward
    const edit = from.pop()
    if (!edit) return
    to.push(edit)
    if (edit.before) {
      doc.objects = forward ? edit.after : edit.before
      w.selected = new Set(w.get().map((o) => o.key))
      changed()
      return
    }
    replay(m, edit, forward)
    if (edit.points.length) {
      let left = m.width,
        bottom = m.height,
        right = 0,
        top = 0
      for (const [i] of edit.points) {
        const x = i % (m.width + 1),
          y = Math.floor(i / (m.width + 1))
        left = Math.min(left, x)
        bottom = Math.min(bottom, y)
        right = Math.max(right, x)
        top = Math.max(top, y)
      }
      view.current.rebuild(left, bottom, right, top)
    }
    changed()
  }
  function exportFile(terrainOnly) {
    try {
      const ext = /\.w3m$/i.test(doc.name) ? '.w3m' : '.w3x'
      const file = doc.name.replace(/\.[^.]+$/, '') + '-编辑版' + (terrainOnly ? '.w3e' : ext)
      const bytes = terrainOnly ? writeTerrain(m) : exportMap(parsers(), doc, view.current.preview())
      download(file, bytes)
      notify('已导出 ' + file)
    } catch (e) {
      notify('导出失败 · ' + e.message)
    }
  }
  function paint(d, pos, repeat = false) {
    const s = d.stroke
    const region = strokeTo(m, s, pos.x, pos.y, repeat)
    if (region) view.current.rebuild(...region)
    if (s.brush.path) view.current.refreshPath()
  }
  function pointerDown(e) {
    if (!ready || drag.current) return
    const v = view.current,
      pos = v.pick(e)
    if (!painting && !e.altKey && e.button !== 1 && !(e.button === 2 && (!w.run || e.shiftKey))) {
      e.preventDefault()
      e.currentTarget.focus({ preventScroll: true })
      const action = w.down(e, pos)
      if (action) {
        drag.current = { ...action, id: e.pointerId }
        canvas.current.setPointerCapture(e.pointerId)
      }
      return
    }
    const mode =
      e.altKey || (e.button === 1 && !w.run)
        ? 'rotate'
        : e.button === 2 || e.button === 1 || e.shiftKey
          ? 'pan'
          : 'paint'
    if (mode === 'paint' && !pos) return
    if (mode === 'paint' && (e.ctrlKey || e.metaKey)) {
      const c = at(m, Math.round(pos.x), Math.round(pos.y))
      change({
        paint: c.blight ? 'blight' : c.tile,
        variation: Math.min(c.variation, cat.tiles[m.tiles[c.tile]]?.wide ? 16 : 1),
        cliff: null,
        cliffType: Math.min(c.cliff, m.cliffs.length - 1),
        sculpt: null,
        path: null,
      })
      return
    }
    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    const d = (drag.current = { mode, id: e.pointerId, px: e.clientX, py: e.clientY })
    if (mode === 'pan' && w.run && e.shiftKey && e.button === 2) {
      d.append = {
        clientX: e.clientX,
        clientY: e.clientY,
        currentTarget: e.currentTarget,
        button: 2,
        shiftKey: true,
      }
    }
    canvas.current.setPointerCapture(e.pointerId)
    if (mode === 'paint') {
      d.stroke = beginStroke(m, brush, pos.x, pos.y)
      point.current = pos
      v.cursor(pos, brush)
      paint(d, pos)
      if (brush.sculpt && brush.sculpt !== 'plateau')
        d.timer = setInterval(() => {
          if (drag.current === d && point.current) paint(d, point.current, true)
        }, 65)
    } else v.cursor(null, brush)
  }
  function move(e) {
    if (!ready) return
    pointer.current = w.pointer = {
      clientX: e.clientX,
      clientY: e.clientY,
      touch: e.pointerType === 'touch',
      currentTarget: e.currentTarget,
    }
    const d = drag.current,
      v = view.current
    if (d && d.id !== e.pointerId) return
    if (d && (d.mode === 'rotate' || d.mode === 'pan')) {
      const dx = e.clientX - d.px,
        dy = e.clientY - d.py
      if (d.append && !d.pan && Math.hypot(dx, dy) < 5) return
      d.px = e.clientX
      d.py = e.clientY
      if (d.mode === 'rotate') v.rotate(-dx * 0.007, dy * 0.006)
      else {
        if (dx || dy) {
          d.pan = true
          w.freeCamera()
        }
        v.pan(dx, dy)
      }
      return
    }
    const pos = (point.current = v.pick(e))
    if (!painting) {
      w.move(d, e, pos)
      return
    }
    v.cursor(pos, brush)
    if (!pos) {
      readout(null)
      return
    }
    if (d) paint(d, pos)
    const x = Math.round(pos.x),
      y = Math.round(pos.y)
    readout((prev) => (!d && prev?.x === x && prev?.y === y ? prev : { x, y }))
  }
  function finish(e) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    clearInterval(d.timer)
    if (canvas.current.hasPointerCapture(d.id)) canvas.current.releasePointerCapture(d.id)
    if (!d.stroke) {
      if (
        d.append &&
        !d.pan &&
        w.run &&
        e.type === 'pointerup' &&
        Math.hypot(e.clientX - d.px, e.clientY - d.py) < 5
      ) {
        w.down(d.append, view.current.pick(d.append))
      }
      if (d.mode === 'pan' && !d.pan && w.pick) w.setTab('select')
      w.finish(d)
      return
    }
    if (d.stroke) {
      const edit = finishStroke(m, d.stroke, cat)
      if (edit.points.length || edit.paths.length) {
        doc.terrainEdited = true
        w.commit(edit)
      } else if (d.stroke.brush.cliff === 'ramp') notify('请在相差一至两层的悬崖边缘绘制斜坡')
    }
  }
  useEffect(
    () => () => {
      const d = drag.current
      if (d?.stroke) {
        clearInterval(d.timer)
        finishStroke(m, d.stroke, cat)
        persist(source, doc).catch(() => {})
      }
    },
    []
  )
  useEffect(() => {
    function hotkey(e) {
      if (ready && !modal && w.run && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (!e.repeat) w.saveRun()
        return
      }
      if (e.key === 'Escape') {
        if (modal) dialog(false)
        else if (w.run?.aim) w.command(null)
        else if (w.run?.buildMenu) {
          w.run.buildMenu = false
          w.update()
        } else if (w.run) w.toggleRun()
        else if (w.pick || w.selected.size || w.rotation) w.setTab('select')
        else expand(false)
        return
      }
      if (!ready || modal || (e.key !== 'F6' && ['SELECT', 'INPUT', 'TEXTAREA'].includes(e.target.tagName)))
        return
      if (e.key === 'F6') e.target.blur()
      const key = e.key.toLowerCase(),
        ctrl = e.ctrlKey || e.metaKey
      if (w.run && (key.startsWith('arrow') || (e.repeat && ['y', 'c'].includes(key)))) return
      if (!drag.current && w.hotkey(key, ctrl)) {
        e.preventDefault()
        return
      }
      if (ctrl && key === 's') save()
      else if (ctrl && (key === 'z' || key === 'y')) undo(e.shiftKey || key === 'y')
      else if (ctrl) return
      else if (key === 'g') toggle('grid')
      else if (key === 'n') toggle('night')
      else if (key === 'w') toggle('water')
      else if (key === 'b') toggle('edges')
      else if (key === 'p') toggle('path')
      else if (key === 'home') view.current.home()
      else if (key === '[' || key === ']') change({ size: clamp(brush.size + (key === '[' ? -1 : 1), 1, 16) })
      else if (key.startsWith('arrow'))
        view.current.pan(
          key === 'arrowleft' ? 55 : key === 'arrowright' ? -55 : 0,
          key === 'arrowup' ? 55 : key === 'arrowdown' ? -55 : 0
        )
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', hotkey)
    return () => window.removeEventListener('keydown', hotkey)
  })
  const c = hover && at(m, hover.x, hover.y)
  const sourceList = [
    ...(cat.skirmish ? [{ file: 'skirmish', name: cat.skirmish + ' · 本地对战地图' }] : []),
    ...(cat.example ? [{ file: 'example', name: cat.example }] : []),
    ...(source === 'blank' ? [{ file: 'blank', name: doc.name }] : []),
    ...allMaps.map((r) => ({ file: r.file, name: r.title + ' · ' + r.file })),
    ...drafts
      .filter((r) => r.key.startsWith('draft-'))
      .map((r) => ({
        file: r.key,
        name: r.name + ' · ' + new Date(r.updated || Date.now()).toLocaleString(),
      })),
  ]
  const set = cat.sets[m.tileset]
  function panMini(e) {
    const box = e.currentTarget.getBoundingClientRect()
    const x = (m.width * (e.clientX - box.left)) / box.width,
      y = m.height * (1 - (e.clientY - box.top) / box.height)
    if (w.run && e.button === 2) w.mapOrder(x, y, e.shiftKey)
    else {
      w.freeCamera()
      view.current?.center(x, y)
    }
  }
  return (
    <div
      className={
        'terrainEditor' +
        (full ? ' te-expanded' : '') +
        (collapsed ? ' te-compact' : '') +
        (w.run ? ' te-running' : '')
      }
    >
      <div className="te-toolbar">
        <select
          aria-label="切换地图"
          value={source}
          onChange={(e) => (location.hash = 'terrain/' + encodeURIComponent(e.target.value))}
        >
          {sourceList.map((r) => (
            <option key={r.file} value={r.file}>
              {r.name}
            </option>
          ))}
        </select>
        <Button icon={FilePlus2} title="新建地图" onClick={() => dialog(true)}>
          新建
        </Button>
        <Button icon={FolderOpen} title="打开 W3X、W3M 或 W3E" onClick={() => input.current.click()}>
          打开
        </Button>
        <input
          hidden
          type="file"
          accept=".w3x,.w3m,.w3e"
          ref={input}
          onChange={async (e) => {
            const file = e.target.files[0]
            e.target.value = ''
            if (!file) return
            try {
              await importFile(file)
            } catch (err) {
              notify('打开失败 · ' + err.message)
            }
          }}
        />
        {w.run ? (
          <Resources w={w} />
        ) : (
          <>
            <i />
            <Button
              icon={Undo2}
              title="撤销 Ctrl+Z"
              disabled={!!w.run || !history.back.length}
              onClick={() => undo(false)}
            />
            <Button
              icon={Redo2}
              title="重做 Ctrl+Y"
              disabled={!!w.run || !history.forward.length}
              onClick={() => undo(true)}
            />
            <Button
              icon={RefreshCcw}
              title="恢复原始地图"
              disabled={!!w.run}
              onClick={() => {
                if (window.confirm('恢复打开时的地图并清除当前草稿的地形和对象修改？')) reset()
              }}
            />
          </>
        )}
        <span className="te-spacer" />
        <RunSave w={w} source={source} ready={ready} options={options} expand={() => collapse(false)} />
        {!w.run && (
          <>
            <small>{status}</small>
            <Button icon={Save} title="保存浏览器草稿 Ctrl+S" onClick={save}>
              保存
            </Button>
          </>
        )}
        <Button icon={Download} title="导出 W3E 地形" onClick={() => exportFile(true)}>
          W3E
        </Button>
        <button disabled={!ready} className="te-gold" onClick={() => exportFile(false)}>
          <Download size={16} />
          导出地图
        </button>
        <Button icon={full ? Minimize : Maximize} title="切换全屏工作区" onClick={() => expand(!full)} />
      </div>
      <ToolBar w={w} ready={ready} expand={() => collapse(false)} />
      <div className="te-work">
        <div className="te-viewport">
          <canvas
            aria-label="三维地形"
            tabIndex={-1}
            style={{
              cursor: painting || w.pick || w.run?.aim ? 'crosshair' : w.rotation ? 'alias' : 'default',
            }}
            className={'te-canvas' + (ready ? ' ready' : '')}
            ref={canvas}
            onPointerDown={pointerDown}
            onPointerMove={move}
            onPointerUp={finish}
            onPointerCancel={finish}
            onLostPointerCapture={finish}
            onPointerLeave={() => {
              w.ghost = null
              w.pos = null
              pointer.current = null
              w.pointer = null
              if (w.run) w.run.hover = null
              point.current = null
              view.current?.cursor(null, brush)
              readout(null)
            }}
            onWheel={(e) => view.current?.zoom(Math.exp(clamp(e.deltaY, -180, 180) * 0.0014))}
            onContextMenu={(e) => e.preventDefault()}
          />
          <canvas className="mt-layer" ref={shadow} />
          <canvas className="mt-layer" ref={layer} aria-label="地图模型" />
          <canvas className="mt-layer" ref={hud} />
          {w.run && <HeroRoster w={w} />}
          <div className="te-views">
            {[
              [Grid3X3, '网格 G', 'grid'],
              [Waves, '水面 W', 'water'],
              [FlipHorizontal, '水面动画', 'waves'],
              [Moon, '夜景 N', 'night'],
              [Scan, '边界遮罩 B', 'edges'],
              [Route, '寻路层 P', 'path'],
              [
                Move,
                w.run ? '鼠标靠边滚动视图 · 也可按住中键拖动或使用方向键' : '鼠标靠边滚动视图',
                'edgeScroll',
              ],
            ].map(([icon, name, k]) => (
              <Button key={k} icon={icon} title={name} on={display[k]} onClick={() => toggle(k)} />
            ))}
            <i />
            {w.run && (
              <Button
                title="镜头跟随选中单位 Y"
                icon={ScanEye}
                on={!!w.run.locked}
                onClick={w.toggleCamera}
              />
            )}
            <Button
              title="查看全图"
              icon={Focus}
              onClick={() => {
                w.freeCamera()
                view.current?.home(true)
              }}
            />
            <Button
              title={w.run ? '重置视角' : '重置视角 Home'}
              icon={RotateCcw}
              onClick={() => {
                w.freeCamera()
                view.current?.home()
              }}
            />
            <Button
              title="折叠或展开面板"
              icon={w.run ? (collapsed ? ChevronUp : ChevronDown) : collapsed ? ChevronLeft : ChevronRight}
              onClick={() => collapse(!collapsed)}
            />
          </div>
          <div className="te-zoom">
            <Button title="拉近" icon={Plus} onClick={() => view.current?.zoom(0.8)} />
            <Button title="拉远" icon={Minus} onClick={() => view.current?.zoom(1.25)} />
          </div>
          {display.path && (
            <div className="te-legend">
              <span>可通行</span>
              <span>禁建</span>
              <span>禁止地面</span>
              <span>禁止飞行</span>
            </div>
          )}
          {w.run?.aim && (
            <button className="rt-target" onClick={() => w.command(null)}>
              {w.run.aim.item?.name ||
                w.run.aim.s?.skill.name ||
                (w.run.aim.id
                  ? w.db.unit.get(w.run.aim.id)?.name
                  : { move: '移动', attack: '攻击', patrol: '巡逻', gather: '采集', rally: '设置集结点' }[
                      w.run.aim.command
                    ])}
              <span>
                {w.run.aim.item
                  ? w.run.aim.hint + (w.run.aim.id ? '' : ' · 可点头像')
                  : w.run.aim.id
                    ? '左键建造 · Shift 排队连建'
                    : w.run.aim.command === 'rally'
                      ? '选择地面、单位、金矿或树木'
                      : '指定目标'}{' '}
                · Esc 取消
              </span>
            </button>
          )}
          {(!ready || err) && <div className="te-loading">{err || '正在载入地形与水面…'}</div>}
          {msg && (
            <div className="te-toast" role="status" onClick={() => say('')}>
              {msg}
            </div>
          )}
          <div className="te-status">
            <span>
              {!painting
                ? w.run
                  ? w.run.aim
                    ? '左键指定目标 · 右键或 Esc 取消'
                    : '左键选择 · 右键下令 · 空格暂停 · F6 返回编辑'
                  : w.pick
                    ? '放置 ' + w.pick.name + ' · Q / E 旋转 · 右键结束'
                    : '单击选择 · 拖动移动 · 金色圆点旋转 · Shift 多选'
                : c
                  ? 'X ' +
                    (hover.x * 128 + m.center[0]) +
                    '　Y ' +
                    (hover.y * 128 + m.center[1]) +
                    '　层级 ' +
                    c.layer +
                    '　高度 ' +
                    Math.round(height(c) * 128) +
                    '　' +
                    (c.blight ? '荒芜' : cat.tiles[m.tiles[c.tile]]?.name || '') +
                    (c.water
                      ? ' · 水深 ' + Math.max(0, Math.round((c.w + set.water.height - height(c)) * 128))
                      : '')
                  : '左键绘制 · Ctrl + 单击取样 · [ ] 调整大小'}
            </span>
            <span>{w.run ? '中键拖动 · 方向键平移 · Y 跟随' : '右键平移'}　滚轮缩放　Alt + 拖动旋转</span>
          </div>
        </div>
        <div className="te-map" style={{ '--map-aspect': m.width / m.height }}>
          <div
            className="te-mini"
            onContextMenuCapture={(e) => {
              e.preventDefault()
              e.stopPropagation()
            }}
            onPointerDown={(e) => {
              if (e.button === 2) {
                e.preventDefault()
                e.stopPropagation()
                canvas.current.focus({ preventScroll: true })
                if (w.run) panMini(e)
                return
              }
              if (e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              panMini(e)
            }}
            onPointerMove={(e) => {
              if (e.buttons === 1) panMini(e)
            }}
            title={w.run ? '左键定位 · 右键下令 · Shift + 右键追加路线' : '点击或拖动定位'}
          >
            <canvas ref={mini} width={256} height={256} style={{ aspectRatio: m.width + '/' + m.height }} />
            <canvas
              ref={(c) => {
                w.mini = c
              }}
              className="mt-mini-points"
              width={256}
              height={256}
            />
            {camera && (
              <i
                style={{
                  width: camera.width + '%',
                  height: camera.height + '%',
                  top: camera.y + '%',
                  left: camera.x + '%',
                  transform: 'translate(-50%,-50%) rotate(' + -camera.angle + 'deg)',
                }}
              />
            )}
          </div>
          {w.run ? (
            <BaseShortcuts w={w} />
          ) : (
            <span>
              {set.name} · {m.width} × {m.height}
            </span>
          )}
        </div>
        {!collapsed &&
          (painting ? <Panel {...{ m, cat, brush, change, combo, setCombo }} /> : <MapPanel w={w} />)}
      </div>
      {modal && <NewMap cat={cat} create={create} close={() => dialog(false)} />}
    </div>
  )
}

let cachedCatalog
export function TerrainEditor({ maps, id, db }) {
  const [state, set] = useState(null),
    [err, error] = useState('')
  useEffect(() => {
    let cancelled = false
    async function load() {
      const cat = (cachedCatalog ??= await (await api('catalog')).json())
      const source = id || (cat.example ? 'example' : maps[0]?.file || 'blank')
      let drafts = [],
        draft,
        storageError = false
      try {
        drafts = await lookup()
        draft = await lookup(source)
      } catch {
        storageError = true
      }
      let doc
      if (draft) {
        const { bytes, pathing, ...meta } = draft
        const terrain = readTerrain(bytes)
        terrain.pathing = pathing
        doc = { ...meta, terrain, restored: true }
      } else if (
        (cat.example && source === 'example') ||
        (cat.skirmish && source === 'skirmish') ||
        maps.some((r) => r.file === source)
      ) {
        const bytes = new Uint8Array(await (await api(encodeURIComponent(source))).arrayBuffer())
        doc = openMap(
          parsers(),
          bytes,
          cat,
          source === 'example' ? cat.example : source === 'skirmish' ? cat.skirmish : source
        )
      } else if (source === 'blank') {
        const terrain = newTerrain(cat, 'L', 64, 64)
        terrain.pathing = makePathing(terrain, cat)
        doc = {
          name: '未命名地形.w3x',
          terrain,
          original: null,
          starts: [[32, 32]],
          initial: writeTerrain(terrain),
        }
      } else throw Error('此浏览器中没有找到该地图的草稿')
      readObjects(parsers(), doc, db)
      if (!cancelled) set({ doc, cat, source, drafts, storageError, revision: 0 })
    }
    load().catch((e) => {
      if (!cancelled) error(e.message)
    })
    return () => {
      cancelled = true
    }
  }, [id])
  if (err)
    return (
      <div className="te-fallback">
        {err}
        <a href={id ? '#terrain' : '#terrain/blank'}>{id ? '返回地图编辑器' : '打开空白地图'}</a>
      </div>
    )
  if (!state) return <div className="te-fallback">正在读取地形资源…</div>
  const { cat, doc, source, drafts, revision } = state
  async function create(next) {
    readObjects(parsers(), next, db)
    const key = 'draft-' + Date.now()
    if (!next.original) next.initial = writeTerrain(next.terrain)
    try {
      await persist(key, next)
      location.hash = 'terrain/' + key
    } catch {
      set({
        ...state,
        doc: next,
        source: key,
        drafts: [...drafts, { key, name: next.name }],
        revision: revision + 1,
        storageError: true,
      })
    }
  }
  async function importFile(file) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    await create(openMap(parsers(), bytes, cat, file.name))
  }
  async function reset() {
    const next = openMap(parsers(), doc.original || doc.initial, cat, doc.name)
    readObjects(parsers(), next, db)
    if (!next.original) next.initial = doc.initial
    let storageError = false
    try {
      await persist(source, next)
    } catch {
      storageError = true
    }
    set({ ...state, doc: next, revision: revision + 1, storageError })
  }
  return (
    <CanvasEditor
      key={revision}
      {...state}
      allMaps={maps}
      db={db}
      create={create}
      importFile={importFile}
      reset={reset}
    />
  )
}
