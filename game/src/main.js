import { valley as map } from './maps/valley.js'
import { createWorld, step, snapshot, command, save, restore, stressWorld } from './core/world.js'
import { towers, stats, price, refund, HZ } from './core/rules.js'
import { makeAtlas } from './view/sprites.js'
import { batch } from './view/gpu.js'
import { Scene } from './view/scene.js'
import { Team } from './net.js'
import { World3D } from './view/3d/world.js'
import { Sound } from './audio.js'

const $ = (id) => document.getElementById(id)
let gpu, scene, atlas
// An HTTP LAN page may not expose WebGPU. Try the same scene on WebGL 2
// before falling back to sprites. A canvas cannot switch context types.
async function initialize3D(create) {
  const canvas = $('actors').cloneNode()
  try {
    const backend = await create(map, canvas)
    $('actors').replaceWith(canvas)
    return backend
  } catch (error) {
    console.warn('3D backend unavailable', error.message)
    return null
  }
}
if (navigator.gpu)
  gpu = await initialize3D(async (map, canvas) => {
    const { renderer } = await import('./view/3d/renderer.js')
    return renderer(map, canvas)
  })
if (!gpu)
  gpu = await initialize3D(async (map, canvas) => {
    const { glRenderer } = await import('./view/3d/webgl.js')
    return glRenderer(map, canvas)
  })
if (gpu) {
  scene = new World3D(map, gpu)
  atlas = { icon: (name) => './assets/icon' + name.slice(-1) + '.webp?pack=3' }
  document.body.classList.add('world')
} else {
  $('camera').hidden = true
  atlas = makeAtlas()
  gpu = await batch($('actors'), atlas)
  scene = new Scene(map, gpu)
}
// A static Pages deployment has no WebSocket server or room tickets.
const team = document.documentElement.hasAttribute('data-solo') ? null : new Team(onTeam)
$('team').hidden = !team
const sound = new Sound()
const soloKey = 'frostwatch.solo.v1'
const touch = matchMedia('(pointer: coarse)').matches
let solo = createWorld(map)
try {
  const json = localStorage.getItem(soloKey)
  if (json) solo = restore(map, json)
} catch {
  console.warn('Starting a new save')
}
let state,
  mode = 'solo',
  stress,
  dialog = '',
  connection = '',
  focus = -1,
  choice = -1,
  hover = -1
let speed = 1,
  metrics = false,
  eco = false,
  noticeTimer,
  now = 0,
  acc = 0,
  dirty = true
let density = baseDensity()
const colors = ['#164c80', '#8e3319', '#4f2c77', '#145335']
const cards = towers.map((t, i) => {
  const b = document.createElement('button')
  b.className = 'card'
  b.style.setProperty('--color', t.color)
  b.style.setProperty('--base', colors[i])
  b.innerHTML =
    '<kbd>' +
    (i + 1) +
    '</kbd><img src="' +
    atlas.icon('face' + i) +
    '" alt=""><span class="cost">' +
    t.name +
    ' <em></em><strong>' +
    t.cost +
    '</strong></span>'
  b.title = t.title + ' · ' + t.desc
  b.onclick = () => select(i)
  $('deck').append(b)
  return b
})

const pads = map.pads.map((p, i) => {
  const b = document.createElement('button')
  b.onclick = () => tap(i)
  b.onpointerenter = (e) => {
    if (e.pointerType === 'mouse') {
      hover = i
      dirty = true
    }
  }
  b.onpointerleave = () => {
    hover = -1
    dirty = true
  }
  $('field').append(b)
  return b
})
function baseDensity() {
  return Math.min(devicePixelRatio, eco ? 1 : touch ? 1.5 : 2, 2800 / Math.max(innerWidth, innerHeight))
}
function resize() {
  const top = document.querySelector('header').getBoundingClientRect().bottom
  const bottom = innerHeight - document.querySelector('footer').getBoundingClientRect().top
  density = baseDensity()
  scene.resize($('ground'), top, bottom, density)
  positionPads()
}
function positionPads() {
  const size = Math.max(40, scene.cam.scale * 68)
  scene.pads.forEach(([x, y], i) =>
    Object.assign(pads[i].style, {
      left: x + 'px',
      top: y + 'px',
      width: size + 'px',
      height: size + 'px',
    }),
  )
  dirty = true
}
scene.controls?.($('field'), positionPads)
let resizeRequest
addEventListener('resize', () => {
  cancelAnimationFrame(resizeRequest)
  resizeRequest = requestAnimationFrame(resize)
})
$('field').onclick = (e) => {
  if (e.target !== $('field')) return
  const i = scene.hit(e.clientX, e.clientY)
  if (i < 0) clearSelection()
  else tap(i)
}

function notify(msg) {
  if ($('panel').open && $('message')) {
    $('message').textContent = msg
    return
  }
  clearTimeout(noticeTimer)
  $('notice').textContent = msg
  $('notice').hidden = false
  noticeTimer = setTimeout(() => ($('notice').hidden = true), 2000)
}
function clearSelection() {
  choice = focus = -1
  inspect()
}
function select(i) {
  if (mode === 'stress') return
  if (focus >= 0 && !state.buildings[focus]) return act('build', { slot: focus, type: i })
  focus = -1
  choice = choice === i ? -1 : i
  inspect()
}
function tap(i) {
  if (mode === 'stress') return
  if (choice >= 0 && !state.buildings[i]) return act('build', { slot: i, type: choice })
  choice = -1
  focus = focus === i ? -1 : i
  inspect()
}
function inspect() {
  dirty = true
  cards.forEach((b, i) => {
    b.classList.toggle('active', i === choice)
    b.setAttribute('aria-pressed', String(i === choice))
  })
  const box = $('inspect')
  box.hidden = choice < 0 && focus < 0
  if (box.hidden) return
  const b = state.buildings[focus]
  box.classList.toggle('hint', !b)
  let text = '',
    actions = ''
  if (b) {
    const [type, lvl] = b,
      t = towers[type],
      v = stats(type, lvl)
    text =
      '<b>' +
      t.name +
      ' · ' +
      lvl +
      ' 级</b><p>伤害 ' +
      v.damage +
      '　射程 ' +
      v.range +
      '　间隔 ' +
      v.gap / HZ +
      ' 秒</p>'
    actions =
      '<div class="actions">' +
      (lvl < 3 ? '<button class="primary" id="upgrade">升级 ' + price(type, lvl) + '</button>' : '') +
      '<button id="sell">出售 +' +
      refund(type, lvl) +
      '</button></div>'
  } else if (choice >= 0) {
    const t = towers[choice]
    text = '<b>' + t.name + ' · 选择建造点</b><p>' + t.desc + '</p>'
  } else text = '<b>已选中地块</b><p>点击下方卡片建造防御塔</p>'
  const html =
    '<div>' + text + '</div>' + actions + '<button class="dismiss" aria-label="取消选择">×</button>'
  if (box.dataset.source === html) return
  box.dataset.source = html
  box.innerHTML = html
  box.querySelector('.dismiss').onclick = clearSelection
  if ($('upgrade')) $('upgrade').onclick = () => act('upgrade', { slot: focus })
  if ($('sell')) $('sell').onclick = () => act('sell', { slot: focus })
}

function display(id, value) {
  const node = $(id)
  if (node.textContent !== String(value)) node.textContent = value
}
function receive(data) {
  const prev = state,
    phase = prev?.phase
  state = data
  scene.sync(data, now, mode === 'team' ? 100 : 50 / speed)
  sound.update(data, prev, scene)
  dirty = true
  display('wave', Math.min(map.waves.length, data.wave + (data.phase === 'ready' ? 1 : 0)))
  display('hp', data.hp)
  display('gold', data.gold)
  const battle = data.phase === 'battle'
  display(
    'startText',
    mode === 'stress'
      ? '结束压测'
      : battle
        ? '剩余 ' + (map.waves[data.wave - 1].spawns.length - data.spawned + data.mobs.length) + ' 只'
        : data.phase !== 'ready'
          ? '查看战果'
          : data.wave
            ? '第 ' + (data.wave + 1) + ' 波'
            : '开始战斗',
  )
  $('start').classList.toggle('busy', battle)
  display('freeze', data.cooldown ? Math.ceil(data.cooldown / HZ) + 's' : '霜爆')
  $('spell').classList.toggle('cool', !!data.cooldown)
  for (const [i, b] of cards.entries()) b.classList.toggle('poor', data.gold < towers[i].cost)
  data.buildings.forEach((b, i) => {
    if (prev && String(prev.buildings[i]) === String(b)) return
    pads[i].setAttribute(
      'aria-label',
      (b ? towers[b[0]].name + ' ' + b[1] + ' 级' : '建造点') + ' ' + (i + 1),
    )
    if (focus === i) inspect()
  })
  if (phase !== data.phase) restartSamples()
  if (data.phase === 'ready' && phase === 'battle' && data.wave > 0)
    notify('第 ' + data.wave + ' 波守住了　奖励 ' + map.waves[data.wave - 1].bonus + ' 金币')
  if (phase !== data.phase && ['won', 'lost'].includes(data.phase)) show('result')
  if (data.phase === 'ready' && dialog === 'result') close()
}

function storeSolo() {
  try {
    localStorage.setItem(soloKey, save(solo))
  } catch {
    notify('无法保存到本机')
  }
}
function switchMode(next) {
  if (mode === 'solo') storeSolo()
  mode = next
  speed = 1
  acc = 0
  $('speed').textContent = '1×'
  $('speed').hidden = next === 'team'
  $('pauseBtn').hidden = next === 'team'
  $('team').hidden = !team || next === 'stress'
  $('location').textContent = map.name + ' · ' + { solo: '单人', team: '组队', stress: '压测' }[mode]
  $('teamName').textContent = next === 'team' ? team.ticket.code : '组队'
  $('metrics').hidden = !(metrics || mode === 'stress')
  scene.current = null
  scene.effects = []
  state = undefined
  clearSelection()
  if (next === 'solo') receive(snapshot(solo))
  if (next === 'stress') {
    stressTime = stressFrames = 0
    $('metrics').textContent = '正在采样…'
    stress = stressWorld(map)
    receive(snapshot(stress))
  } else stress = null
}

function act(action, fields = {}) {
  if (mode === 'stress') return
  const cmd = { action, ...fields }
  if (mode === 'team') {
    if (connection !== 'online') return notify('正在连接房间')
    team.send(cmd)
  } else {
    if (action === 'restart') solo = createWorld(map)
    else {
      const error = command(solo, cmd)
      if (error) return notify(error)
    }
    receive(snapshot(solo))
    storeSolo()
  }
  clearSelection()
}
$('spell').onclick = () => act('spell')
$('start').onclick = () => {
  if (mode === 'stress') return switchMode('solo')
  if (state.phase === 'battle')
    return notify(map.waves[state.wave - 1].name + ' · 已击杀 ' + state.kills + ' 只')
  if (state.phase !== 'ready') return show('result')
  act('start')
}
$('speed').onclick = () => {
  speed = speed === 1 ? 2 : 1
  $('speed').textContent = speed + '×'
}
$('pauseBtn').onclick = () => show('pause')
$('settings').onclick = () => show('settings')
if (team) $('team').onclick = () => show('team')

function onTeam(m) {
  if (m.kind === 'connecting' || m.kind === 'retry') {
    connection = m.kind
    if (m.kind === 'retry') notify('连接中断，正在恢复席位…')
  }
  if (m.kind === 'welcome') {
    connection = 'online'
    switchMode('team')
    notify('已连接房间 ' + m.code)
  }
  if (m.kind === 'error') {
    if (m.fatal) {
      connection = ''
      switchMode('solo')
      if (dialog === 'team') show('team')
    }
    notify(m.message)
    return
  }
  if (m.kind === 'state') {
    receive(m.state)
    return
  }
  if (dialog === 'team') show('team')
}
function close() {
  sound.hold = false
  sound.apply()
  $('panel').close()
  dialog = ''
  dirty = true
}
$('closeBtn').onclick = close
$('panel').oncancel = (e) => {
  e.preventDefault()
  close()
}
$('panel').onclick = (e) => {
  if (e.target === $('panel')) close()
}
function show(which) {
  sound.hold = true
  sound.apply()
  dialog = which
  const content = $('content')
  const title = $('panel').querySelector('h2')
  content.replaceChildren()
  const add = (html) => content.insertAdjacentHTML('beforeend', html)
  function button(name, fn, cls = '', parent = content) {
    const b = document.createElement('button')
    b.className = cls
    b.textContent = name
    b.onclick = fn
    parent.append(b)
  }
  if (which === 'team') {
    title.textContent = '组队大厅'
    if (team.ticket && connection !== 'online') {
      add('<p>正在恢复房间 ' + team.ticket.code + ' 的席位…</p>')
      button('停止重连，返回单人', () => {
        team.leave(false)
        connection = ''
        close()
        switchMode('solo')
      })
    } else if (team.ticket) {
      add('<div class="row"><b id="roomcode">' + team.ticket.code + '</b><span>房间码</span></div>')
      button('复制邀请链接', async () => {
        const url = new URL(location.href)
        url.search = '?room=' + team.ticket.code
        try {
          await navigator.clipboard.writeText(url.href)
          notify('邀请链接已复制')
        } catch {
          notify('请分享当前网址和上方房间码')
        }
      })
      add(
        '<div class="players">' +
          [1, 2, 3, 4]
            .map((i) => {
              const seat = team.players.find((p) => p.seat === i)
              return (
                '<span>' +
                i +
                ' 号　' +
                (seat ? (seat.online ? '在线' : '离线') : '空位') +
                (team.seat === i ? ' · 我' : '') +
                '</span>'
              )
            })
            .join('') +
          '</div>',
      )
      add(
        '<p>组队时战斗持续进行。所有队员共享金币和耐久，均可建造、出售、开波和施放霜爆。断线席位保留 10 分钟。</p>',
      )
      button('返回战场', close, 'primary')
      button('退出房间，返回单人', () => {
        team.leave()
        connection = ''
        close()
        switchMode('solo')
      })
    } else if (connection === 'connecting') add('<p>正在连接组队服务…</p>')
    else {
      add('<p>与朋友一起守卫翡翠谷，最多 4 人。创建或加入房间后，单人进度会自动保存。</p>')
      const recent = team.recent()
      if (recent) button('恢复上次的房间 ' + recent.code, () => team.recover())
      button('创建房间', () => team.connect({ kind: 'create' }), 'primary')
      add(
        '<div class="row" id="join"><input id="code" aria-label="六位房间码" inputmode="numeric" maxlength="6" placeholder="输入 6 位房间码"></div>',
      )
      const join = () => {
        const code = $('code').value.trim()
        if (!/^\d{6}$/.test(code)) return notify('请输入 6 位数字')
        team.connect({ kind: 'join', code })
      }
      button('加入', join, '', $('join'))
      $('code').onkeydown = (e) => {
        if (e.key === 'Enter') join()
      }
    }
  } else if (which === 'settings') {
    title.textContent = '设置与玩法'
    add(
      '<p><b>' +
        map.name +
        '</b>　' +
        gpu.name +
        ' · ' +
        (mode === 'team' ? '组队战斗继续中' : '已暂停') +
        '</p>',
    )
    if (!scene.controls)
      add(
        '<p>正在使用 2D 兼容画面。请检查浏览器是否支持 WebGL 2 或 WebGPU，以及服务器上的 3D 资源包是否完整。</p>',
      )
    button('玩法与操作', () => show('rules'), 'primary')
    sound.settings(content)
    button(sound.options.enabled ? '静音' : '开启声音', () => {
      sound.toggle()
      show('settings')
    })
    button('性能数据　' + (metrics ? '开' : '关'), () => {
      metrics = !metrics
      $('metrics').hidden = !metrics && mode !== 'stress'
      show('settings')
    })
    button('节能模式　' + (eco ? '开' : '关'), () => {
      eco = !eco
      resize()
      show('settings')
    })
    if (mode !== 'team')
      button(mode === 'stress' ? '返回单人进度' : '180 怪同屏压测', () => {
        close()
        switchMode(mode === 'stress' ? 'solo' : 'stress')
      })
    if (mode === 'solo') button('重新开始', () => show('confirm'))
    button('返回战场', close)
  } else if (which === 'rules') {
    title.textContent = '守住中央晶塔'
    if (scene.controls)
      add(
        '<p><b>3D 镜头</b>　拖动平移，滚轮或双指缩放，右键拖动旋转并调节俯角。点右侧准星复位。M 键切换声音。</p>',
      )
    add(
      '<p>守住 12 波，耐久归零即失败。每 4 波出现领主。点击卡片和金色加号即可建造，顺序不限。点击防御塔可升级或按 70% 价格出售。</p>',
    )
    add(
      '<div class="rules">' +
        towers
          .map(
            (t, i) =>
              '<img src="' +
              atlas.icon('face' + i) +
              '" alt=""><p><b>' +
              t.name +
              '</b>　' +
              t.desc +
              '</p>',
          )
          .join('') +
        '</div>',
    )
    add(
      '<p><b>霜爆</b>　消耗 32 秒冷却，冻结全场 3 秒并扣除 22% 最大生命。领主抗冻。</p><p>数字 1–4 选塔，Q 霜爆，空格开波，P 暂停，Esc 取消。单人进度自动保存在本机。</p>',
    )
    button('返回', () => show('settings'), 'primary')
  } else if (which === 'confirm') {
    title.textContent = '重新开始本局？'
    add('<p>当前单人存档会被新战局替换。</p>')
    button(
      '重新开始',
      () => {
        close()
        act('restart')
      },
      'danger',
    )
    button('继续本局', close)
  } else if (which === 'result') {
    title.textContent = state.phase === 'won' ? '翡翠谷守卫成功' : '晶塔已陷落'
    add('<p>第 ' + state.wave + ' 波　·　击杀 ' + state.kills + ' 只　·　剩余耐久 ' + state.hp + '</p>')
    button(
      '再战一局',
      () => {
        close()
        act('restart')
      },
      'primary',
    )
    button('查看战场', close)
  } else {
    title.textContent = '战斗暂停'
    add('<p>翡翠谷　·　击杀 ' + state.kills + ' 只</p>')
    button('继续战斗', close, 'primary')
    button('玩法与操作', () => show('rules'))
    if (mode === 'solo') button('重新开始', () => show('confirm'))
  }
  add('<span class="message" id="message" role="status"></span>')
  if (!$('panel').open) $('panel').showModal()
}

addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return
  if (dialog) {
    if (dialog === 'pause' && e.code === 'KeyP') close()
    return
  }
  if (e.code === 'Escape') clearSelection()
  if (e.code === 'KeyM') sound.toggle()
  if (e.code === 'KeyC' && scene.controls) $('orbit').click()
  if (!state) return
  if (/^[1-4]$/.test(e.key)) select(+e.key - 1)
  if (e.code === 'Space') {
    e.preventDefault()
    $('start').click()
  }
  if (e.code === 'KeyQ') $('spell').click()
  if (e.code === 'KeyP' && mode !== 'team') show('pause')
})

let last = performance.now(),
  lastDraw = -1e3,
  report = last,
  slow = 0,
  stressTime = 0,
  stressFrames = 0
const samples = []
function restartSamples() {
  samples.length = 0
  lastDraw = -1000
  report = performance.now()
  slow = 0
}
function profile(clock) {
  if (lastDraw > 0) samples.push(clock - lastDraw)
  lastDraw = clock
  if (clock - report < 1000 || !samples.length) return
  const ms = samples.reduce((a, b) => a + b),
    fps = (1000 * samples.length) / ms
  samples.sort((a, b) => a - b)
  const p95 = samples[Math.floor(samples.length * 0.95)]
  let info =
    gpu.name +
    ' · ' +
    Math.round(fps) +
    ' FPS · P95 ' +
    p95.toFixed(1) +
    ' ms · ' +
    state.mobs.length +
    ' 怪 · ' +
    density.toFixed(2) +
    '×'
  if (mode === 'stress') {
    stressTime += ms
    stressFrames += samples.length
    info +=
      '\n压测 ' +
      Math.floor(stressTime / 1000) +
      ' 秒 · 平均 ' +
      ((1000 * stressFrames) / stressTime).toFixed(1) +
      ' FPS'
  }
  $('metrics').textContent = info
  if (state.phase === 'battle' && !dialog) {
    slow = fps < 53 ? slow + 1 : 0
    if (slow >= 3 && density > 0.85) {
      density = Math.max(0.85, density * 0.83)
      gpu.resize(innerWidth, innerHeight, density)
      slow = 0
    }
  }
  samples.length = 0
  report = clock
}
function frame(clock) {
  requestAnimationFrame(frame)
  const dt = Math.min(200, clock - last)
  last = clock
  if (document.hidden || !state) return
  if (dialog && mode !== 'team') {
    lastDraw = -1000
    return
  }
  now += dt
  const local = mode === 'solo' ? solo : stress
  if (local && local.phase === 'battle') {
    acc += dt * speed
    if (acc >= 1000 / HZ) {
      while (acc >= 1000 / HZ) {
        step(local)
        acc -= 1000 / HZ
      }
      receive(snapshot(local))
      if (mode === 'solo' && (local.phase !== 'battle' || local.frame % 60 === 0)) storeSolo()
    }
  }
  const active = state.phase === 'battle' || scene.effects.length > 0 || scene.orbiting
  const interval = active ? (eco ? 15.4 : 0) : touch ? 48 : 32
  if ((!dirty || (active && eco)) && clock - lastDraw < interval) return
  scene.draw(now, focus, choice, hover)
  dirty = false
  profile(clock)
}
function hide() {
  if (mode === 'solo') storeSolo()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hide()
  last = performance.now()
  lastDraw = -1000
})
addEventListener('pagehide', hide)
resize()
receive(snapshot(solo))
scene.draw(now, -1, -1, -1)
$('loading').remove()
if (team?.ticket) team.connect()
else if (team) {
  const room = new URLSearchParams(location.search).get('room')
  if (/^\d{6}$/.test(room)) {
    show('team')
    $('code').value = room
    history.replaceState(null, '', location.pathname)
  }
}
requestAnimationFrame(frame)
