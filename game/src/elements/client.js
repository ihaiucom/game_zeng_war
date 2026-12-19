import { Sound } from '../audio.js'
import { Team } from '../net.js'
import { lifetime, lobby } from '../platform/lifetime.js'
import { chooseRenderer } from '../view/3d/loading.js'
import { create, step, snapshot, command, restore, save } from './engine.js'
import { recipe, stages, HZ, spells } from './rules.js'
import { controls, inputMode } from './input.js'
import { initView } from './view.js'
import { $, done, hud, dialog } from './ui.js'

const query = new URLSearchParams(location.search)
const offline = document.documentElement.hasAttribute('data-solo')
const key = 'elements.solo.v1'
function localGame() {
  try {
    return restore(localStorage.getItem(key)) || create()
  } catch {
    return create()
  }
}
async function start() {
  const view = await initView(query.get('renderer') === 'webgl')
  const sound = new Sound()
  const team = new Team(onTeam, 'elements', 'elements')
  const ui = { open: '', slot: 0, pair: '', controls: 'auto' }
  const coarse = matchMedia('(pointer: coarse)')
  try {
    ui.controls = localStorage.getItem('elements.controls') || 'auto'
  } catch {}
  const desktop = () => document.documentElement.dataset.controls === 'desktop'
  function layout() {
    document.documentElement.dataset.controls = inputMode(ui.controls, coarse.matches)
    view.desktop = desktop()
    view.W = 0
  }
  layout()
  coarse.addEventListener('change', () => {
    if (ui.controls === 'auto') {
      input.stop()
      layout()
      if (world) hud(world, seat, true)
    }
  })
  let rendered = -Infinity,
    solo = localGame(),
    world,
    seat = 1,
    online = false,
    last = 0,
    acc = 0,
    saved = 0,
    toast,
    storageError = false
  const input = controls(
    view,
    send,
    () => world?.phase === 'battle' && !ui.open && world,
    () => open('menu'),
    () => world.heroes[seat - 1],
    desktop,
  )
  function saveGame() {
    try {
      localStorage.setItem(key, save(solo))
      localStorage.setItem(
        'elements.progress',
        JSON.stringify({
          text:
            (done(solo) ? (solo.phase === 'won' ? '已通关' : '上次止步') : '单人进度') +
            ' · ' +
            stages[solo.stage].name +
            (solo.wave ? ' · ' + (solo.wave === 4 ? '领主战' : '第 ' + solo.wave + ' 批') : ''),
        }),
      )
      saved = solo.clock
    } catch {
      if (!storageError) tip('本机存储不可用，离开会丢失进度')
      storageError = true
    }
  }
  function tip(text) {
    if ($('message') && ui.open === 'party') {
      $('message').textContent = text
      return
    }
    if ($('panel').open) {
      let msg = $('panel').querySelector('.notice')
      if (!msg) {
        msg = document.createElement('div')
        msg.className = 'notice'
        $('panel').append(msg)
      }
      msg.textContent = text
      setTimeout(() => msg.remove(), 1700)
      return
    }
    $('tip').textContent = text
    clearTimeout(toast)
    toast = setTimeout(() => ($('tip').textContent = ''), 1900)
  }
  function open(name) {
    if (name && name !== ui.open) input.stop()
    if (name === 'shop' && ui.open !== 'shop') {
      ui.item = undefined
      ui.group = 0
    }
    ui.open = name
    if (!name && done(world)) ui.open = 'result'
    ui.near = view.near
    dialog(world, seat, ui, team, sound, view.gpu.name)
    acc = last = 0
  }
  function sync(w, reset = false) {
    const prev = world,
      changed = reset || prev?.phase !== w.phase
    const old = prev?.heroes[seat - 1],
      h = w.heroes[seat - 1]
    const inventory =
      !!old &&
      (h.gold !== old.gold ||
        h.order !== old.order ||
        h.level !== old.level ||
        h.points !== old.points ||
        h.role !== old.role)
    world = w
    $('team').textContent = online ? team.ticket.code : '组队'
    view.sync(w, performance.now(), reset)
    hud(w, seat, changed)
    if (changed) {
      input.stop()
      open(done(w) ? 'result' : '')
      if (!reset) {
        sound.play(
          w.phase === 'won'
            ? 'win'
            : w.phase === 'lost'
              ? 'lose'
              : w.phase === 'battle'
                ? 'start'
                : 'upgrade',
        )
        if (w.phase === 'ready')
          tip(prev.phase === 'battle' ? '通关 · 升至 Lv.' + h.level + '　技能点 +1' : '已返回战备营地')
      }
    } else if (
      ((ui.open === 'shop' || ui.open === 'training') && inventory) ||
      ui.open === 'book' ||
      ((ui.open === 'party' || ui.open === 'result') &&
        online &&
        prev.heroes.some(
          (u, i) =>
            u.online !== w.heroes[i].online ||
            u.claimed !== w.heroes[i].claimed ||
            u.ready !== w.heroes[i].ready ||
            u.role !== w.heroes[i].role,
        ))
    ) {
      open(ui.open)
    }
    if (!changed && inventory) {
      if (h.points < old.points) {
        const i = h.ranks.findIndex((n, i) => n > old.ranks[i])
        if (i >= 0) {
          tip(spells[h.deck[i]].name + '　Lv.' + h.ranks[i])
          sound.play('upgrade')
        }
      } else if (h.gold < old.gold) sound.play('upgrade')
    }
    for (const [type, x, , id, , role] of w.events) {
      if (type === 'wave' && id > 1) sound.play('start')
      if (type === 'cast')
        sound.play(id.includes('1') ? 'ice' : id.includes('2') ? 'bolt' : 'spell', x / 540, 180)
      if (type === 'shot') sound.play(role === 3 ? 'arrow' : 'hit', x / 540, 270)
      if (type === 'impact' || type === 'warn') sound.play(type === 'warn' ? 'leak' : 'bomb')
      if (type === 'revive' || type === 'interrupt') sound.play('upgrade')
    }
    if (!online && (inventory || changed || w.phase !== 'battle' || solo.clock - saved >= HZ * 2))
      saveGame()
  }
  function send(c) {
    if (online) {
      team.send(c)
      return
    }
    if (c.action === 'restart') solo = create({}, solo)
    else {
      const reason = command(solo, c, 1)
      if (reason) {
        tip(reason)
        return
      }
    }
    sync(snapshot(solo), c.action === 'restart')
  }
  function invitation(resume) {
    const url = new URL(location.href)
    for (const k of ['room', 'team', 'resume']) url.searchParams.delete(k)
    if (resume) url.searchParams.set('resume', '1')
    history.replaceState(null, '', url)
  }
  function backSolo() {
    invitation(false)
    online = false
    seat = 1
    sync(snapshot(solo), true)
  }
  function onTeam(m) {
    if (m.kind === 'connecting' || m.kind === 'retry') open('connecting')
    if (m.kind === 'welcome') {
      if (!online) saveGame()
      online = true
      seat = m.seat
      invitation(true)
    }
    if (m.kind === 'state' && online) sync(m.state, ui.open === 'connecting')
    if (m.kind === 'error') {
      if (m.fatal) backSolo()
      tip(m.message)
    }
  }
  function book(slot) {
    ui.slot = slot
    ui.pair = world.heroes[seat - 1].deck[slot]
    open('book')
  }
  async function invite() {
    const url = new URL('elements.html?room=' + team.ticket.code, location.href).href
    try {
      await navigator.clipboard.writeText(url)
      tip('邀请链接已复制')
    } catch {
      const el = document.createElement('input')
      el.value = url
      el.readOnly = true
      el.style.width = '100%'
      el.style.letterSpacing = 0
      $('message').replaceChildren(el)
      el.select()
    }
  }
  $('panel').oncancel = (e) => {
    e.preventDefault()
    if (ui.open !== 'connecting') open('')
  }
  document.addEventListener('click', (e) => {
    const button = e.target.closest('button')
    if (!button || button.disabled) return
    const d = button.dataset
    if (d.open === 'training' && world.phase !== 'ready') return
    if (d.open) return d.open === 'book' ? book(0) : open(d.open)
    if (d.role !== undefined) return send({ action: 'role', role: +d.role })
    if (d.slot !== undefined) return book(+d.slot)
    if (d.cast !== undefined || d.attack !== undefined) {
      if (e.detail !== 0) return
      if (+d.cast === 4) return send({ action: 'ultimate' })
      return send(
        d.attack !== undefined
          ? { action: 'attack' }
          : +d.cast === 3
            ? { action: 'dash' }
            : { action: 'cast', slot: +d.cast },
      )
    }
    if (d.controls) {
      ui.controls = d.controls
      try {
        localStorage.setItem('elements.controls', d.controls)
      } catch {}
      input.stop()
      layout()
      hud(world, seat, true)
      return open('menu')
    }
    if (d.inspect !== undefined) {
      open('shop')
      ui.group = 5
      ui.item = +d.inspect
      open('shop')
      $('panel').querySelector('.highlight')?.scrollIntoView({ block: 'nearest' })
      return
    }
    if (d.rank !== undefined && world.phase === 'ready') return send({ action: 'rank', slot: +d.rank })
    if (d.group !== undefined) {
      ui.group = +d.group
      ui.item = undefined
      open('shop')
      $('panel').querySelector('.paths').scrollTop = 0
      return
    }
    if (d.select !== undefined || d.owned !== undefined) {
      if (d.owned !== undefined) ui.group = 5
      ui.item = +(d.owned ?? d.select)
      open('shop')
      if (d.owned !== undefined)
        $('panel').querySelector('.highlight')?.scrollIntoView({ block: 'nearest' })
      return
    }
    if (d.order !== undefined) return send({ action: 'order', item: +d.order })
    if (d.sell !== undefined) return send({ action: 'sell', item: +d.sell, tier: +d.tier })
    if (d.item !== undefined) {
      ui.item = +d.item
      return send({ action: 'buy', item: +d.item, tier: +d.tier })
    }
    if (d.element || d.recipe) {
      ui.pair = d.recipe || (ui.pair.length === 1 ? recipe(ui.pair, d.element) : d.element)
      return open('book')
    }
    switch (d.act) {
      case 'camera':
        view.setNear(!view.near)
        return open('menu')
      case 'close':
        return open('')
      case 'hall':
        return lobby()
      case 'start':
      case 'difficulty':
      case 'retry':
      case 'restart':
        return send({ action: d.act })
      case 'equip':
        send({ action: 'equip', id: ui.pair, slot: ui.slot })
        sound.play('spell')
        return open('')
      case 'invite':
        return invite()
      case 'leave':
        team.leave()
        return backSolo()
      case 'recover':
        return team.ticket ? team.connect() : team.recover()
      case 'create':
        return team.connect({ kind: 'create', hard: solo.hard })
      case 'join': {
        const code = $('code').value.trim()
        if (!/^\d{6}$/.test(code)) return tip('请输入 6 位房间号')
        team.connect({ kind: 'join', code })
        break
      }
    }
  })
  const session = lifetime({
    save: saveGame,
    team,
    sound,
    gpu: view,
    freeze: () => {
      input.stop()
      last = acc = 0
    },
    resume: () => {
      last = acc = 0
    },
  })
  sync(snapshot(solo), true)
  $('loading').hidden = true
  if (!offline) {
    if (!query.has('resume')) team.ticket = null
    if (query.has('team') || query.has('room')) open('party')
    else if (query.has('resume')) {
      if (team.ticket) team.connect()
      else if (team.recent()) team.recover()
      else open('party')
    }
  }
  session.run((now) => {
    const delta = last ? Math.min(160, now - last) : 0
    last = now
    input.update(now)
    if (!online && !ui.open && solo.phase === 'battle') {
      acc += delta
      if (acc >= 1000 / HZ) {
        while (acc >= 1000 / HZ) {
          step(solo)
          acc -= 1000 / HZ
        }
        sync(snapshot(solo))
      }
    }
    // Camp and open dialogs have no need to render at display refresh rate.
    const interval = ui.open ? 80 : world.phase === 'ready' ? 32 : 0
    if (now - rendered >= interval) {
      view.draw(world, seat, now, acc)
      rendered = now
    }
  })
}
start().catch((e) => {
  console.error(e)
  $('loading').hidden = false
  $('loadLabel').textContent = '未能载入 3D 遗迹'
  $('loadNote').textContent = e.message
  $('loadActions').hidden = false
  $('again').onclick = () => chooseRenderer('')
  $('light').onclick = () => chooseRenderer('webgl')
})
