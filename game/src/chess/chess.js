import { Team } from '../net.js'
import { Sound } from '../audio.js'
import { lifetime, lobby } from '../platform/lifetime.js'
import { solo, step, command, snapshot } from './engine.js'
import { roster, field } from './data.js'
import { placementRange } from './market.js'
import { loadView } from './view.js'
import { crest, icon } from './heraldry.js'
import {
  $,
  btn,
  guide,
  book,
  details,
  display,
  phase,
  rewards,
  report,
  reportTitle,
  results,
  summary,
  traitTitle,
  name,
  portrait,
} from './ui.js'

const search = new URLSearchParams(location.search)
const testing = search.get('bench') === '1'
const online = !document.documentElement.hasAttribute('data-solo')
const sound = new Sound()
const team = new Team(onNetwork, 'chess', 'chess')
const modal = $('modal')
const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem('chess.' + key))
  } catch {
    return null
  }
}
function write(key, value) {
  try {
    if (value === null) localStorage.removeItem('chess.' + key)
    else localStorage.setItem('chess.' + key, JSON.stringify(value))
  } catch {
    toast('浏览器存储不可用，本次进度无法保存')
  }
}
let view,
  loading,
  world,
  state,
  me = 1,
  previous = '',
  selected = 0,
  scout = 0,
  drag,
  fast = false,
  trial
let hard = !!read('hard'),
  hintTimer,
  connection = false,
  frame = 0,
  acc = 0,
  drawn = 0,
  force = false
let stats = read('stats') || { games: 0, wins: 0 },
  measured = 0,
  frames = 0,
  fps = 0,
  slow = 0
const savedGame = () => {
  const save = read('save')
  return save?.version === 1 && save.solo && save.players?.length === 4 && save.phase === 'battle'
    ? save
    : null
}
function toast(message) {
  clearTimeout(hintTimer)
  ;(modal.open ? modal : document.body).append($('toast'))
  $('toast').textContent = message
  $('toast').hidden = false
  hintTimer = setTimeout(() => ($('toast').hidden = true), 2100)
}
function popup(kind, title, body) {
  modal.dataset.kind = kind
  if (modal.contains($('toast'))) document.body.append($('toast'))
  modal.innerHTML = `<header><h2>${title}</h2>${btn('close', '×', 'close')}</header><section>${body}</section>`
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
function store() {
  if (testing || !world || world.phase !== 'battle') return
  write('save', world)
  write('progress', { text: '单人 · 第 ' + world.round + ' 轮 · 剩余 ' + world.players[0].hp + ' 生命' })
}
function homePage() {
  const save = savedGame()
  $('menu').innerHTML =
    crest +
    `<div class="kicker">四 席 自 走 棋</div>
    <h1>星盘对决</h1><p>招募 · 升星 · 布阵</p>
    <div class="choices">${btn('normal', '标准', hard ? '' : 'active')}${btn('hard', '挑战', hard ? 'active' : '')}</div>
    ${save ? btn('continue', '继续单人 · 第 ' + save.round + ' 轮', 'primary wide') : ''}
    ${btn('new', icon('sword') + (save ? '新开单人对局' : '单人对局'), save ? 'wide' : 'primary wide')}
    ${online ? btn('multi', icon('people') + '多人对战', 'wide') : '<small>静态单人版 · 联机请使用局域网服务</small>'}
    <footer>${btn('book', '棋子图鉴')}<span>${stats.games} 局　${stats.wins} 冠</span></footer>`
}
function multi() {
  if (!online) return
  const recent = team.recent()
  popup(
    'multi',
    '多人对战',
    `<p>同一服务器内，2 至 4 位棋手可一起开局。空席由电脑补齐。</p>
    ${recent ? btn('resume', '重连房间 ' + recent.code, 'wide') : ''}
    ${btn('create', '创建房间 · ' + (hard ? '挑战' : '标准'), 'primary wide')}
    <div class="join"><input id="code" inputmode="numeric" autocomplete="off" placeholder="六位房间码" maxlength="6">${btn('join', '加入')}</div>`
  )
}
function invite() {
  const code = team.ticket.code
  popup(
    'invite',
    '房间 ' + code,
    `<p>把房间号或以下链接发给对手。请使用其他设备也能打开的服务器地址。</p>
  <input id="url" readonly>${btn('copy', '复制邀请链接', 'wide primary')}${btn('leave', '释放席位并退出', 'wide')}`
  )
  $('url').value = new URL('./chess.html?room=' + code, location.href).href
}
function waiting() {
  $('game').hidden = true
  $('welcome').hidden = false
  $('phase').textContent = ''
  $('menu').innerHTML = `<div class="kicker">等待入席</div><h2>房间 ${team.ticket.code}</h2>
    ${state.players.map((p) => '<p>席位 ' + p.seat + '　' + (state.online.includes(p.seat) ? name(state, p.seat, me) + (state.host === p.seat ? ' · 房主' : '') : '等待加入') + '</p>').join('')}
    ${btn('invite', '邀请对手', 'wide')}
    ${state.host === me ? btn('start', '开始对局', 'primary wide') : '<p>等待房主开始对局</p>'}
    ${btn('leave', '退出房间', 'wide')}`
}
async function init() {
  if (view) return
  if (!loading) {
    $('loading').hidden = false
    loading = loadView(search.get('renderer') === 'webgl', sound)
  }
  view = await loading
  $('loading').hidden = true
}
async function start(restore) {
  modal.close()
  await init()
  world = restore || solo(hard)
  previous = ''
  me = 1
  frame = 0
  acc = 0
  fast = false
  sync(snapshot(world))
  store()
}
async function connect(message) {
  if (!online) return
  modal.close()
  await init()
  connection = true
  if (message) team.connect(message)
  else team.recover()
}
function onNetwork(m) {
  if (m.kind === 'connecting' || m.kind === 'retry') toast('正在连接房间…')
  if (m.kind === 'welcome') {
    me = m.seat
    $('room').textContent = m.code
    $('room').hidden = false
    $('toast').hidden = true
    history.replaceState(null, '', './chess.html?resume=1')
  }
  if (m.kind === 'state') sync(m.state)
  if (m.kind === 'error') {
    if (m.fatal) {
      connection = false
      state = null
      previous = ''
      modal.close()
      history.replaceState(null, '', './chess.html')
      $('game').hidden = $('room').hidden = true
      $('welcome').hidden = false
      $('phase').textContent = ''
      homePage()
    }
    toast(m.message)
  }
}
function send(action, data = {}) {
  if (!state) return
  const c = { action, round: state.round, epoch: state.epoch, ...data }
  if (world) {
    const err = command(world, c, 1)
    if (err) return toast(err)
    sync(snapshot(world))
    store()
  } else team.send(c)
}
function rerender() {
  display(state, me, selected, scout, fast)
  view.sync(state, scout)
  force = true
}
function showReport() {
  const p = state.players[me - 1]
  popup(
    'last',
    reportTitle(p),
    report(state, p) +
      (state.stage === 'report' && p.hp ? btn('next', world ? '下一轮' : '准备下一轮', 'primary wide') : '')
  )
}
function showEnd() {
  const p = state.players[me - 1]
  popup(
    'end',
    p.rank === 1 ? '星盘冠军' : '本局第 ' + p.rank + ' 名',
    results(state, p) +
      (world
        ? btn('again', '再来一局', 'primary wide')
        : state.host === me
          ? btn('restart', '返回房间再战', 'primary wide')
          : '<p>等待房主重开</p>') +
      btn('home', '返回大厅', 'wide')
  )
}
function sync(next) {
  const old = state,
    p = next.players[me - 1]
  const id = [next.epoch, next.round, next.stage].join('-')
  const change = previous !== id
  state = next
  previous = id
  if (change) {
    selected = 0
    scout = 0
    cleanupDrag()
    modal.close()
    if (next.stage === 'end') {
      if (world) {
        write('save', null)
        stats.games++
        if (p.rank === 1) stats.wins++
        write('stats', stats)
        write('progress', {
          text: '单人 ' + stats.games + ' 局 · ' + stats.wins + ' 冠 · 上局第 ' + p.rank + ' 名',
        })
      }
      sound.play(p.rank === 1 ? 'win' : 'lose')
      showEnd()
    } else if (next.stage === 'prep' && p.options.length && p.hp) popup('reward', '选取星印', rewards(p))
    else if (next.stage === 'fight') sound.play('start')
    else if (next.stage === 'report' && p.hp) {
      sound.play(p.report.win ? 'upgrade' : 'leak')
      showReport()
    } else if (next.stage === 'report' && p.rank && !old?.players[me - 1].rank) {
      popup(
        'out',
        '本局第 ' + p.rank + ' 名',
        report(next, p) + btn('close', '继续观战', 'primary wide') + btn('leave', '退出房间', 'wide')
      )
    }
  }
  if (next.stage === 'room') return waiting()
  $('welcome').hidden = true
  $('game').hidden = false
  if (!change && next.stage === 'fight') {
    phase(next)
    view.sync(next, scout)
    if (Math.floor(next.battle.tick / 4) !== Math.floor(old.battle.tick / 4) && $('damage')) {
      if (innerWidth > 850 && innerHeight > 560)
        $('damage').innerHTML = next.battle.units
          .filter((u) => u.side === Number(next.battle.b === next.watching))
          .sort((a, b) => b.damage - a.damage)
          .map((u) => '<p>' + portrait(u.k) + roster[u.k].name + '<b>' + u.damage + '</b></p>')
          .join('')
      for (const u of next.battle.units) if (!u.hp) $('survivor' + u.id)?.classList.add('fallen')
    }
    if (next.battle.winner != null && old?.battle?.winner == null) rerender()
    return
  }
  if (selected && !p.units.some((u) => u.id === selected)) selected = 0
  if (drag?.id && (p.ready || at(drag.pos)?.id !== drag.id)) cleanupDrag()
  if (!change && old && next.stage === 'prep') {
    const prev = old.players[me - 1]
    if (p.units.some((u) => u.star > 1 && !prev.units.some((v) => v.id === u.id && v.star === u.star))) {
      sound.play('upgrade')
      toast('升星成功')
    } else if (p.gold < prev.gold) sound.play('build')
    if (
      !world &&
      JSON.stringify(next.players) === JSON.stringify(old.players) &&
      String(next.online) === String(old.online)
    ) {
      phase(next)
      return
    }
  }
  rerender()
}
function act(action, id = 0, el) {
  if (testing && !['home', 'close', 'repeat'].includes(action)) return
  const p = state?.players[me - 1]
  switch (action) {
    case 'repeat':
      location.reload()
      break
    case 'home':
      store()
      lobby()
      break
    case 'close':
      modal.close()
      break
    case 'normal':
    case 'hard':
      hard = action === 'hard'
      write('hard', hard)
      homePage()
      break
    case 'continue':
      start(savedGame())
      break
    case 'new':
      if (savedGame())
        popup(
          'confirm',
          '新开对局',
          '<p>这会替换当前单人存档。</p>' + btn('again', '确认新开', 'primary wide')
        )
      else start()
      break
    case 'again':
      start()
      break
    case 'multi':
      multi()
      break
    case 'create':
      connect({ kind: 'create', hard })
      break
    case 'join': {
      const code = $('code').value.trim()
      if (!/^\d{6}$/.test(code)) return toast('请输入六位数字房间码')
      connect({ kind: 'join', code })
      break
    }
    case 'resume':
      connect()
      break
    case 'invite':
      invite()
      break
    case 'copy': {
      const input = $('url')
      input.select()
      if (navigator.clipboard)
        navigator.clipboard.writeText(input.value).then(
          () => toast('链接已复制'),
          () => toast('请长按复制链接')
        )
      else toast(document.execCommand('copy') ? '链接已复制' : '请长按复制链接')
      break
    }
    case 'leave':
      team.leave()
      location.replace('./chess.html')
      break
    case 'settings':
      popup(
        'settings',
        '对局设置',
        `<p>${view ? view.name + '　' + (fps ? fps + ' FPS' : '') + '　' + view.ratio.toFixed(2) + '×' : '手机默认使用经典模型'}</p>
      ${world ? btn('speed', fast ? '战斗速度 2×' : '战斗速度 1×', 'wide') : ''}
      ${view ? '<label class="volume">相机俯角<input type="range" min="29" max="48" value="' + view.pitch + '" id="pitch"><span>' + view.pitch + '°</span></label>' : ''}
      <div id="audio"></div>
      <p>备战时降低帧率以节省电量。切到后台时，单人自动保存，联机席位由电脑接管。</p>
      ${connection ? btn('leave', '释放席位并退出', 'wide') : ''}${btn('home', '返回游戏大厅', 'wide')}`
      )
      if (view)
        $('pitch').oninput = (e) => {
          view.pitch = Number(e.target.value)
          e.target.nextElementSibling.textContent = view.pitch + '°'
          write('pitch', view.pitch)
          view.dirty = true
          view.draw(performance.now(), selected)
        }
      sound.settings($('audio'))
      break
    case 'help':
      popup('help', '星盘对决', guide())
      break
    case 'book':
      popup('book', '棋子图鉴', book())
      break
    case 'trait':
      popup('trait', traitTitle(id) + '羁绊', book(id) + btn('book', '全部棋子', 'wide'))
      break
    case 'economy':
      popup('economy', '经济与招募', summary(p))
      break
    case 'info':
      popup('info', '棋子详情', details(id, p.units.find((u) => u.id === selected)?.star))
      break
    case 'reward':
      popup('reward', '选取星印', rewards(p))
      break
    case 'seal':
      modal.close()
      send('seal', { index: id })
      break
    case 'last':
      showReport()
      break
    case 'next':
      modal.close()
      send('next')
      break
    case 'end':
      showEnd()
      break
    case 'speed':
      fast = !fast
      modal.close()
      rerender()
      break
    case 'sell':
      selected = 0
      send('sell', { id })
      break
    case 'clear':
      cleanupDrag()
      selected = 0
      rerender()
      break
    case 'buy':
      send('buy', { index: id, k: Number(el.dataset.k) })
      break
    case 'unscout':
      scout = 0
      rerender()
      break
    case 'scout': {
      if (id === me && state.stage === 'prep') {
        scout = 0
        rerender()
        return
      }
      const other = state.players[id - 1]
      if (state.stage === 'prep' && other.hp && p.hp) {
        scout = scout === id ? 0 : id
        rerender()
      } else if (other.hp)
        popup(
          'formation',
          name(state, id, me) + ' · 阵容',
          field(other)
            .map((u) => details(u.k, u.star))
            .join('')
        )
      break
    }
    case 'empty':
      modal.close()
      send('ready', { empty: true })
      break
    case 'ready':
      if (p.options.length) return act('reward')
      if (!p.ready && !field(p).length)
        return popup(
          'empty',
          '尚未上阵',
          '<p>点击商店招募棋子，或从候补调入战场。空阵会失去本轮战斗机会。</p>' +
            btn('close', '继续布阵', 'primary wide') +
            btn('empty', '确认空阵出战', 'wide')
        )
      send('ready')
      break
    default:
      send(action)
  }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]')
  if (el) act(el.dataset.act, Number(el.dataset.id), el)
})
addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'code') return act('join')
  if (e.repeat || modal.open || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.code === 'KeyM') sound.toggle()
  if (state?.stage !== 'prep') return
  const action = { Space: 'ready', KeyD: 'roll', KeyF: 'level', KeyL: 'lock', Escape: 'clear' }[e.code]
  if (action) {
    e.preventDefault()
    act(action)
  }
})

function spot(x, y, pick = false) {
  const el = document.elementFromPoint(x, y)
  const pos = el?.closest('[data-pos]')?.dataset.pos
  if (pos != null) return Number(pos)
  if (el !== $('overlay')) return -1
  const c = view.cell(x, y, pick)
  return c < 0 ? -1 : c < 32 ? -2 : c - 32
}
const at = (pos) => state.players[me - 1].units.find((u) => u.pos === pos)
function cleanupDrag() {
  drag = null
  $('ghost').hidden = true
  $('rangePreview').hidden = true
  force = true
}
$('game').addEventListener('pointerdown', (e) => {
  if (state?.stage !== 'prep' || !e.isPrimary || e.button !== 0) return
  const p = state.players[me - 1]
  if (!p.hp || p.ready) return
  const pos = spot(e.clientX, e.clientY, !selected)
  if (pos === -1) return
  e.preventDefault()
  $('game').setPointerCapture(e.pointerId)
  drag = { x: e.clientX, y: e.clientY, pos, id: at(pos)?.id, pointer: e.pointerId, cell: -1 }
})
$('game').addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointer || !drag.id) return
  if (!drag.active && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return
  const u = at(drag.pos)
  if (u?.id !== drag.id) return cleanupDrag()
  const ghost = $('ghost')
  const preview = $('rangePreview')
  if (!drag.active) {
    drag.active = true
    const piece = roster[u.k]
    ghost.innerHTML = portrait(u.k)
    preview.innerHTML = portrait(u.k) + `<span><b>${piece.name}</b> · 射程 ${piece.range} 格</span>`
    ghost.hidden = false
  }
  const cell =
    document.elementFromPoint(e.clientX, e.clientY) === $('overlay') ? view.cell(e.clientX, e.clientY) : -1
  if (cell < 0)
    ghost.style.transform = `translate(${e.clientX}px,${e.clientY - 12}px) translate(-50%, -100%)`
  if (cell !== drag.cell) {
    ghost.hidden = cell >= 0
    preview.hidden = cell < 0
    drag.cell = cell
    drag.range = placementRange(state.players[me - 1], u, cell - 32)
    force = true
  }
})
function cancelPointer(e) {
  if (e.pointerId === drag?.pointer) cleanupDrag()
}
$('game').addEventListener('pointercancel', cancelPointer)
$('game').addEventListener('lostpointercapture', cancelPointer)
$('game').addEventListener('pointerup', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return
  const pos = drag.active ? spot(e.clientX, e.clientY) : drag.pos
  const id = drag.active ? drag.id : selected
  cleanupDrag()
  if (pos < 0) {
    if (pos === -2) toast('请放在下方蓝色区域')
    force = true
    return
  }
  const u = at(pos)
  if (id && id !== u?.id) {
    selected = 0
    send('move', { id, pos })
    rerender()
  } else {
    selected = selected === u?.id ? 0 : u?.id || 0
    rerender()
  }
})
function loop(now) {
  if (trial?.done) return
  if (!view || !state || state.stage === 'room' || (modal.open && world)) {
    frame = 0
    measured = 0
    frames = 0
    return
  }
  const delta = frame ? Math.min(180, now - frame) : 0
  frame = now
  if (trial) {
    if (trial.advance(now, delta)) return
  } else if (world && world.stage === 'fight') {
    acc += delta * (fast ? 2 : 1)
    while (acc >= 50 && world.stage === 'fight') {
      step(world)
      acc -= 50
    }
    if (world.stage !== 'fight' || state.battle.tick !== world.fights[0].tick) {
      sync(snapshot(world))
      if (world.stage !== 'fight') store()
    }
  }
  const fighting = state.stage === 'fight' && state.battle?.winner == null
  const interval = fighting || drag ? 1000 / 60 : state.stage === 'prep' ? 1000 / 15 : 250
  if (!force && !view.dirty && now - drawn < interval - 2) return
  if (fighting) {
    if (!measured) measured = now
    if (now - measured > 1100) {
      fps = Math.round((frames * 1000) / (now - measured))
      slow = fps < 51 ? slow + 1 : 0
      if (slow >= 2 && view.ratio > 0.76) {
        view.ratio = Math.max(0.75, view.ratio * 0.83)
        view.dirty = true
        slow = 0
      }
      measured = now
      frames = 0
    }
    frames++
  } else {
    measured = 0
    frames = 0
  }
  view.draw(now, selected, drag?.cell, drag?.range)
  trial?.record(now)
  drawn = now - drawn < interval * 2 ? drawn + interval : now
  if (force || drawn > now + 2) drawn = now
  force = false
}
lifetime({
  save: store,
  resume() {
    frame = 0
    measured = 0
    frames = 0
    force = true
    trial?.resume()
  },
  sound,
  team: {
    suspend() {
      if (connection) team.suspend()
    },
    resume() {
      if (connection) team.resume()
    },
  },
  gpu: {
    dispose() {
      view?.dispose()
    },
  },
  freeze: cleanupDrag,
}).run(loop)
async function stressTest() {
  document.body.classList.add('testing')
  const { benchmark } = await import('./stress.js')
  await init()
  trial = benchmark(view, popup)
  state = trial.state
  $('welcome').hidden = true
  $('game').hidden = false
  rerender()
  $('tip').textContent = '8 对 8 · 满编绘制测试'
  $('command').innerHTML = btn('home', '退出测试')
}
if (testing) stressTest()
else homePage()
if (online && !testing) {
  const code = search.get('room')
  if (/^\d{6}$/.test(code)) connect(team.ticket?.code === code ? team.ticket : { kind: 'join', code })
  else if (search.has('resume') && (team.ticket || team.recent())) connect(team.ticket)
  else if (search.has('team')) multi()
}
