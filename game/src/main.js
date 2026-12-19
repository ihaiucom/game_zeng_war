import { lifetime, lobby } from './platform/lifetime.js'
import { loadAssets, compact, progress, recovery, chooseRenderer } from './view/3d/loading.js'
import { missions } from './maps/valley.js'
import { fieldStatus, windPad } from './core/conditions.js'
import {
  power,
  priorities,
  bonds,
  pairs,
  paired,
  countTypes,
  paths,
  relics,
  bountyReward,
  supplies,
} from './core/tactics.js'
import {
  campaign,
  report as battleReport,
  currentWave,
  result,
  record,
  reward,
  specialize,
} from './campaign.js'
import { createWorld, step, snapshot, command, save, restore, stressWorld } from './core/world.js'
import { towers, price, refund, HZ, posts, enemies } from './core/rules.js'
import { makeAtlas } from './view/sprites.js'
import { batch } from './view/gpu.js'
import { Scene } from './view/scene.js'
import { boardGestures, watchBoard } from './view/battlefield.js'
import { Team } from './net.js'
import { World3D } from './view/3d/world.js'
import { Sound } from './audio.js'

const $ = (id) => document.getElementById(id)
let gpu,
  scene,
  atlas,
  chapter = 0,
  elite = false,
  aiming = false
const soloKey = 'frostwatch.solo.v1'
const battle = (map, heroic = false, loot = false) =>
  createWorld(map, { heroic, loot, seed: Math.floor(Math.random() * 2 ** 32) })
let solo
try {
  const json = localStorage.getItem(soloKey)
  if (json)
    solo = restore(
      missions.find((m) => m.id === JSON.parse(json).map),
      json,
    )
} catch {
  console.warn('Starting a new save')
}
solo ??= battle(missions[0])
let map = solo.map
const preferGL = new URLSearchParams(location.search).get('renderer') === 'webgl'
const small = compact() || preferGL
const touch = small
const pixelRatio = () =>
  Math.min(devicePixelRatio, small ? 1.35 : 2, (small ? 1800 : 2800) / Math.max(innerWidth, innerHeight))
const failures = []
let resources
async function initialize3D(api) {
  const canvas = $('actors').cloneNode()
  progress(
    78,
    '启动 ' + api + ' · 3D',
    resources.pack.variant === 'classic'
      ? '经典低模 · 256 px'
      : small
        ? '轻量材质 · 256 px'
        : '高清材质 · 512 px',
  )
  try {
    const create =
      api === 'WebGPU'
        ? (await import('./view/3d/renderer.js')).renderer
        : (await import('./view/3d/webgl.js')).glRenderer
    const backend = await create(map, canvas, resources)
    // Check framebuffer creation before committing to this canvas.
    backend.resize(Math.max(1, innerWidth), Math.max(1, innerHeight), pixelRatio())
    backend.name += ' · ' + (resources.pack.variant === 'classic' ? '经典低模' : small ? '轻量' : '高清')
    $('actors').replaceWith(canvas)
    return backend
  } catch (error) {
    console.warn(api + ' initialization failed', error.message)
    failures.push(api + ' · ' + String(error.message ?? error).slice(0, 110))
    return null
  }
}
progress(4, '准备 3D 资源')
try {
  resources = await loadAssets(small)
  if (navigator.gpu && !preferGL) gpu = await initialize3D('WebGPU')
  if (!gpu) gpu = await initialize3D('WebGL 2')
} catch (error) {
  failures.push('资源加载失败 · ' + error.message)
}
resources?.release()
resources = null
if (!gpu) await recovery(failures.join(' / ') + '。请检查网络，或用支持硬件加速的浏览器打开。')
progress(97, '绘制战场', map.name)
if (gpu) {
  scene = new World3D(map, gpu)
  atlas = { icon: (name) => './assets/icon' + name.slice(-1) + '.webp?pack=5' }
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
const colors = ['#164c80', '#8e3319', '#4f2c77', '#145335', '#06665d', '#957236', '#902b25', '#892759']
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

const swap = document.createElement('button')
swap.id = 'swapDeck'
swap.title = '切换守卫阵容'
function deckPage(second) {
  $('deck').classList.toggle('second', second)
  swap.innerHTML = '<span>⇄</span>' + (second ? '2/2' : '1/2')
  swap.setAttribute('aria-label', second ? '切换到第一组守卫' : '切换到第二组守卫')
}
swap.onclick = () => {
  deckPage(!$('deck').classList.contains('second'))
  if (choice >= 0) clearSelection()
}
deckPage(false)
$('deck').append(swap)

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
  return Math.min(pixelRatio(), eco ? 1 : 2)
}
const field = $('field')
function activateField(e) {
  if (aiming) return castMeteor(e)
  const { left, top } = field.getBoundingClientRect()
  const i = scene.hit(e.clientX - left, e.clientY - top)
  if (i < 0) clearSelection()
  else tap(i)
}
function cancelInput() {
  resetGestures()
  scene.aim = null
  hover = -1
  dirty = true
}
const resize = watchBoard(
  field,
  document.querySelector('header'),
  document.querySelector('footer'),
  (layout) => {
    density = baseDensity()
    scene.resize($('ground'), layout, density)
    if (!scene.controls) positionPads()
  },
  cancelInput,
)
const resetGestures = boardGestures(field, scene, activateField)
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
scene.controls?.(field, positionPads)
field.onclick = (e) => {
  if (e.target === field) activateField(e)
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
function clearNotice() {
  clearTimeout(noticeTimer)
  $('notice').hidden = true
}
function clearSelection() {
  setAim(false)
  choice = focus = -1
  inspect()
}
function select(i) {
  deckPage(i >= 4)
  setAim(false)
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
  const post = posts[state.posts?.[focus]]
  box.classList.toggle('hint', !b)
  let text = '',
    actions = ''
  if (b) {
    const [type, lvl, branch, aim, stun] = b
    const v = power(state, type, lvl, branch, undefined, focus)
    const name = paths[type][branch - 1]?.[0] || towers[type].name
    const same = countTypes(state.buildings)[type]
    text =
      '<b>' +
      name +
      ' · ' +
      lvl +
      ' 级</b>　<small>' +
      (post ? post[0] + ' · ' : '') +
      (windPad(state, focus) ? '风台 · ' : '') +
      (stun ? '震慑中' : same >= 3 ? '羁绊生效' : '羁绊 ' + same + '/3') +
      '</small>' +
      '<p>伤害 ' +
      v.damage +
      '　射程 ' +
      v.range +
      '　间隔 ' +
      v.gap / HZ +
      ' 秒<br>历练 ' +
      b[5] +
      '/8 · ' +
      (v.rank === 3 ? '满阶 · 伤害 +24%' : '再战 ' + ([2, 5, 8][v.rank] - b[5]) + ' 波晋阶') +
      (v.pair ? ' · ' + pairs[type % 4][0] : '') +
      '</p>'
    actions =
      '<div class="actions">' +
      (lvl < 3
        ? '<button class="primary" id="upgrade">' +
          (lvl === 1 ? '升级 ' : '转职 ') +
          price(type, lvl) +
          '</button>'
        : '') +
      '<button id="aimMode" title="切换优先目标">' +
      priorities[aim] +
      ' ↻</button><button id="sell">出售 +' +
      refund(type, lvl) +
      '</button></div>'
  } else if (choice >= 0) {
    const t = towers[choice]
    text =
      '<b>' +
      t.name +
      ' · 选择建造点</b><p>' +
      t.desc +
      '<br>同职业 3 名 · ' +
      bonds[choice] +
      '<br>' +
      pairs[choice % 4][1] +
      '</p>'
  } else
    text =
      '<b>' +
      (post ? post[0] + ' · ' + post[1] : '已选中地块') +
      '</b><p>' +
      (windPad(state, focus) ? '风台 · 射程 +36 · 间隔 −25%' : '点击下方卡片建造守卫') +
      '</p>'
  const html =
    '<div>' + text + '</div>' + actions + '<button class="dismiss" aria-label="取消选择">×</button>'
  if (box.dataset.source === html) return
  box.dataset.source = html
  box.innerHTML = html
  box.querySelector('.dismiss').onclick = clearSelection
  if ($('upgrade'))
    $('upgrade').onclick = () => (b[1] === 2 ? show('specialize') : act('upgrade', { slot: focus }))
  if ($('aimMode'))
    $('aimMode').onclick = () => act('aim', { slot: focus, aim: (b[3] + 1) % priorities.length })
  if ($('sell')) $('sell').onclick = () => act('sell', { slot: focus })
}

function pickChapter(i = map.index, hard = state.heroic) {
  chapter = i
  elite = hard
  show('campaign')
}
function enter(m, hard, changing = false) {
  if (changing) {
    chapter = m.index
    elite = hard
    return show('confirm')
  }
  close()
  act('restart', { map: m.id, heroic: hard })
}
function changeMap(next) {
  if (!next || next === map) return
  clearNotice()
  map = next
  scene.map = map
  gpu.setMap?.(map)
  scene.current = null
  scene.effects = []
  if (scene.controls) $('home').click()
  resize()
}
function groundPoint(e) {
  const { cx, cy, scale, c, s, sp, portrait } = scene.cam
  const { left, top } = field.getBoundingClientRect()
  const x = (e.clientX - left - cx) / scale,
    y = (e.clientY - top - cy) / scale
  if (!scene.controls) return portrait ? [y, -x] : [x, y]
  return [scene.x + c * x + (s * y) / sp, scene.y - s * x + (c * y) / sp]
}
function setAim(v) {
  aiming = v
  $('meteor').setAttribute('aria-pressed', String(v))
  $('field').classList.toggle('targeting', v)
  scene.aim = null
  dirty = true
}
$('field').addEventListener('pointermove', (e) => {
  if (!aiming) return
  scene.aim = groundPoint(e)
  dirty = true
})
function castMeteor(e) {
  const [x, y] = groundPoint(e)
  setAim(false)
  act('meteor', { x, y })
}
field.addEventListener(
  'click',
  (e) => {
    if (!aiming) return
    e.stopImmediatePropagation()
    castMeteor(e)
  },
  true,
)
$('meteor').onclick = () => {
  if (mode === 'stress') return
  if (aiming) return setAim(false)
  if (state.phase !== 'battle') return notify('开战后点星陨，再点敌群破盾并造成范围伤害')
  if (state.energy < 100) return notify('击杀敌人可为星陨充能')
  clearSelection()
  setAim(true)
  notify('点击敌群施放星陨 · 再按一次取消')
}
$('campaign').onclick = () => pickChapter()
$('intel').onclick = () => show('report')
$('bounty').onclick = () => {
  if (state.phase !== 'ready') return show('report')
  if (state.bounty) act('bounty', { active: false, wave: state.wave })
  else show('bounty')
}
function orders(s, prev) {
  const battle = s.phase === 'battle',
    ready = s.phase === 'ready'
  const v = currentWave(s, map)
  const left = v.spawns.length - s.spawned + s.mobs.length
  const bosses = battle && v.boss ? s.mobs.filter((m) => m[1] === 3) : []
  $('orders').hidden = mode === 'stress'
  $('bounty').hidden = !ready
  $('campaign').hidden = mode === 'team'
  $('intel').classList.toggle('danger', v.boss)
  const total = bosses.reduce((sum, m) => sum + m[4], 0)
  const status = battle && fieldStatus(s)
  display('forecast', (v.boss ? '♛ ' : '') + (bosses.length && status ? status : v.name))
  display(
    'delta',
    battle
      ? bosses.length
        ? '领主 × ' + bosses.length + ' · ' + Math.ceil(total / bosses.length) + '%'
        : status || (s.bounty ? '悬赏中 · ' : '') + '击杀 ' + s.kills
      : ready
        ? v.spawns.length + ' 只 · 补给 ›'
        : '已结束',
  )
  $('progress').style.width = battle
    ? (bosses.length ? total / v.counts[3] : 100 * (1 - left / (v.spawns.length + s.shardCount))) + '%'
    : '0%'
  display('bounty', s.bounty ? '✓ 已接取' : '悬赏 +' + bountyReward(s.wave + 1))
  $('bounty').setAttribute('aria-pressed', String(s.bounty))
  display('energy', s.energy >= 100 ? '星陨' : s.energy + '%')
  $('meteor').classList.toggle('cool', s.energy < 100)
  $('meteor').style.setProperty('--charge', s.energy + '%')
  $('meteor').hidden = mode === 'stress'
  display(
    'location',
    map.name + ' · ' + (s.heroic ? '精英' : { solo: '单人', team: '组队', stress: '压测' }[mode]),
  )
  const showTip = ready && !s.draft.length && mode !== 'stress'
  $('objective').hidden = !showTip
  if (showTip) {
    const special = enemies.find((k, i) => k.tip && v.counts[i])
    const hints = {
      dash: '迅足过半会冲刺，冰弓可减速',
      ward: '铁卫携盾，点击星陨再点敌群破盾',
      regen: '敌人每秒回血，用冰弓冻结可打断',
      rush: '密集进攻，推荐炎炮或雷法',
      rally: '领主治疗友军，优先集火强敌',
      quake: '领主每 5 秒震慑，霜爆可打断',
      wrath: '领主半血狂暴，留星陨破盾',
    }
    const fieldHints = {
      tide: '退潮 4 秒，涨潮加速 2 秒 · 留好霜爆',
      cargo: '半程前消灭金环迅足 · 每只额外 18 金币',
      split: '铁卫阵亡分裂成两只晶灵 · 推荐炎炮',
      wind: '青色风台射程 +36 · 攻击间隔减少 25%',
      storm: '蓝圈出现 1.5 秒后落雷 · 冰弓可留敌',
      eclipse: '第 5 秒日蚀加盾 · 提前冻结或留星陨',
    }
    display(
      'objective',
      s.bounty
        ? '悬赏已接取 · 无漏怪可获额外金币'
        : special && s.wave && !v.boss
          ? special.name + ' · ' + special.tip
          : map.condition && (!s.wave || !v.boss)
            ? fieldHints[map.condition]
            : map.condition === 'eclipse' && s.wave === 11
              ? '永夜之王 · 治疗、震慑、狂暴同时生效'
              : s.wave === 0 && s.gold === map.gold
                ? '点下方守卫，再点金色 + 号建造 · 左右各补一座'
                : hints[v.trait] || '守住 12 波 · 点击现有守卫升级或更改目标',
    )
  }
  if (!battle && aiming) setAim(false)
  if (prev && s.supply && prev.supply !== s.supply) {
    if (dialog === 'report') close()
    notify('已购入 · ' + supplies[s.supply].label)
  }
  if (prev && s.events.some((e) => e[0] === 'leak')) {
    $('hp').animate?.(
      [
        { color: '#f43', transform: 'scale(1.5)' },
        { color: '#fff5d4', transform: 'scale(1)' },
      ],
      400,
    )
  }
  if (prev && s.events.some((e) => e[0] === 'build')) {
    const was = countTypes(prev.buildings),
      has = countTypes(s.buildings)
    for (let i = 0; i < pairs.length; i++)
      if (!paired(was, i) && paired(has, i)) notify(pairs[i][0] + '生效 · ' + pairs[i][1])
    for (let i = 0; i < towers.length; i++)
      if (was[i] < 3 && has[i] >= 3) notify(towers[i].name + '羁绊生效 · ' + bonds[i])
  }
}
function display(id, value) {
  const node = $(id)
  if (node.textContent !== String(value)) node.textContent = value
}
function lootHint(data) {
  if (data.draft.length) return '关闭后，本次未领取的奖励将换成一阶练兵。已获效果保留。'
  return data.loot
    ? '奇数波结束后选择一件战利品，已获练兵效果保留。'
    : '奇数波结束后自动练兵，全军每阶伤害 +12%、射程 +4。开启后三选一，已获效果保留。'
}
function receive(data) {
  const prev = state,
    phase = prev?.phase
  if (data.mapId !== map.id) changeMap(missions.find((m) => m.id === data.mapId))
  state = data
  if (typeof data.loot !== 'boolean' && mode === 'team') {
    team.leave()
    connection = ''
    close()
    switchMode('solo')
    return notify('组队服务需要更新，已返回单人游戏')
  }
  if ($('lootSwitch') && dialog === 'settings') {
    $('lootSwitch').setAttribute('aria-checked', String(data.loot))
    display('lootHint', lootHint(data))
  }
  orders(data, prev)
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
          : data.draft.length
            ? '选战利品'
            : data.wave
              ? '第 ' + (data.wave + 1) + ' 波'
              : '开始战斗',
  )
  $('start').classList.toggle('busy', battle)
  display('freeze', data.cooldown ? Math.ceil(data.cooldown / HZ) + 's' : '霜爆')
  $('spell').classList.toggle('cool', !!data.cooldown)
  for (const [i, b] of cards.entries()) b.classList.toggle('poor', data.gold < towers[i].cost)
  data.buildings.forEach((b, i) => {
    if (prev && prev.mapId === data.mapId && String(prev.buildings[i]) === String(b)) return
    pads[i].setAttribute(
      'aria-label',
      (b ? towers[b[0]].name + ' ' + b[1] + ' 级' : '建造点') + ' ' + (i + 1),
    )
    const site = posts[data.posts?.[i]]
    pads[i].setAttribute('aria-description', site ? site[0] + ' · ' + site[1] : '普通地块')
    if (focus === i) inspect()
  })
  if (
    focus >= 0 &&
    prev &&
    (prev.drills !== data.drills ||
      prev.wave !== data.wave ||
      prev.relics.length !== data.relics.length ||
      prev.supply !== data.supply ||
      data.events.some((e) => e[0] === 'build'))
  )
    inspect()
  if (phase !== data.phase) restartSamples()
  if (phase === 'battle' && data.phase === 'ready' && data.last) {
    clearSelection()
    if (!data.draft.length)
      notify(
        (data.last.clean ? '完美防守' : '守住了 · 失去 ' + data.last.leaks + ' 耐久') +
          '　+' +
          data.last.bonus +
          ' 金币' +
          (data.drills > prev.drills ? ' · 全军练兵 ' + data.drills + ' 阶' : ''),
      )
  }
  if (data.draft.length && (!prev || String(data.draft) !== String(prev.draft)) && dialog !== 'team')
    show('reward')
  if (dialog === 'reward' && !data.draft.length) close()
  if (
    dialog === 'specialize' &&
    (data.buildings[focus]?.[1] !== 2 || prev?.buildings[focus]?.[0] !== data.buildings[focus]?.[0])
  )
    close()
  if (dialog === 'bounty' && (data.phase !== 'ready' || data.bounty)) close()
  if (data.phase === 'battle' && phase !== 'battle' && mode !== 'stress') {
    clearSelection()
    const v = currentWave(data, map)
    notify((v.boss ? '领主降临 · ' : '第 ' + data.wave + ' 波 · ') + v.name)
  }
  for (const e of data.events) if (e[0] === 'reward') notify('获得战利品 · ' + relics[e[1]][0])
  if (phase !== data.phase && ['won', 'lost'].includes(data.phase)) {
    clearSelection()
    record(data, map)
    show('result')
  }
  if (data.phase === 'ready' && dialog === 'result') close()
}

function storeSolo() {
  try {
    localStorage.setItem(soloKey, save(solo))
    localStorage.setItem(
      'frostwatch.progress',
      JSON.stringify({
        text:
          solo.map.name +
          ' · ' +
          (solo.phase === 'won'
            ? '已通关'
            : solo.phase === 'lost'
              ? '防守失败'
              : '第 ' + (solo.wave + Number(solo.phase === 'ready')) + ' 波'),
      }),
    )
  } catch {
    notify('无法保存到本机')
  }
}
function switchMode(next) {
  if (mode === 'solo') storeSolo()
  if (dialog && dialog !== 'team') close()
  clearNotice()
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
  if (mode === 'stress' || !state) return
  const cmd = { action, ...fields }
  if (mode === 'team') {
    if (connection !== 'online') return notify('正在连接房间')
    team.send(cmd)
  } else {
    if (action === 'restart') {
      clearNotice()
      clearSelection()
      state = undefined
      solo = battle(
        missions.find((m) => m.id === fields.map) || map,
        fields.heroic ?? solo.heroic,
        solo.loot,
      )
      acc = 0
      speed = 1
      $('speed').textContent = '1×'
      scene.current = null
      scene.effects = []
      if (scene.controls) $('home').click()
    } else {
      const error = command(solo, cmd)
      if (error) return notify(error)
    }
    receive(snapshot(solo))
    storeSolo()
  }
  if (!['aim', 'upgrade'].includes(action)) clearSelection()
}
$('spell').onclick = () => act('spell')
$('start').onclick = () => {
  if (mode === 'stress') return switchMode('solo')
  if (state.phase === 'battle') return show('report')
  if (state.draft.length) return show('reward')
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
  $('panel').removeAttribute('data-view')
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
  $('panel').dataset.view = which
  if (aiming) setAim(false)
  $('panel').scrollTop = 0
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
  $('engine')?.remove()
  if (which === 'campaign') {
    const info = document.createElement('span')
    info.id = 'engine'
    info.textContent = scene.controls ? gpu.name : '2D 兼容版'
    title.after(info)
  }
  const ui = { title, content, add, button, close }
  if (which === 'campaign')
    campaign(ui, state, map, mode, chapter, elite, enter, pickChapter, () => show('team'))
  else if (which === 'reward') reward(ui, state, act)
  else if (which === 'specialize') specialize(ui, state, focus, act)
  else if (which === 'report') battleReport(ui, state, map, act)
  else if (which === 'bounty') {
    title.textContent = '接取本波悬赏？'
    add(
      '<p>敌人生命增加 22%，移速增加 12%。本波无人漏过，可额外获得 <b>' +
        bountyReward(state.wave + 1) +
        ' 金币</b>。开战前可取消。</p>',
    )
    button('接取悬赏', () => act('bounty', { wave: state.wave, active: true }), 'primary')
    button('普通防守', close)
  } else if (which === 'team') {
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
        '<p>组队时战斗持续进行。所有队员共享金币和耐久，均可建造、升级、出售、开波、施法和选择战利品。断线席位保留 10 分钟。</p>',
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
      add('<p>与朋友一起守卫晶塔，最多 4 人。创建或加入房间后，单人进度会自动保存。</p>')
      const recent = team.recent()
      if (recent) button('恢复上次的房间 ' + recent.code, () => team.recover())
      add(
        '<p>房间将从「' +
          solo.map.name +
          '」' +
          (solo.heroic ? '精英' : '普通') +
          '难度第 1 波开始，' +
          (solo.loot ? '开启战利品选择' : '自动练兵') +
          '。</p>',
      )
      button(
        '创建房间',
        () => team.connect({ kind: 'create', map: solo.map.id, heroic: solo.heroic, loot: solo.loot }),
        'primary',
      )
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
    if (mode !== 'stress') {
      add(
        '<button type="button" role="switch" id="lootSwitch" aria-checked="' +
          state.loot +
          '"><span>选择战利品' +
          (mode === 'team' ? ' · 全队共享' : '') +
          '</span><i aria-hidden="true"></i></button>' +
          '<small class="lootHint" id="lootHint" aria-live="polite">' +
          lootHint(state) +
          '</small>',
      )
      $('lootSwitch').onclick = () => act('loot', { active: !state.loot })
    }
    if (!scene.controls || preferGL) button('重新检测 3D 渲染', () => chooseRenderer(''))
    else button('切换到轻量 3D · WebGL 2', () => chooseRenderer('webgl'))
    if (!scene.controls)
      add(
        '<p>正在使用 2D 兼容画面。请检查浏览器是否支持 WebGL 2 或 WebGPU，以及服务器上的 3D 资源包是否完整。</p>',
      )
    if (mode !== 'stress') button('战役与战绩', () => pickChapter(), 'primary')
    button('玩法与操作', () => show('rules'))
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
    if (mode === 'solo') button('重新开始', () => enter(map, state.heroic, true))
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
      '<p>2 级后可转职。同职业 3 名触发羁绊，点敌情查看地形和双职业搭配。参战 2、5、8 波各增加 8% 伤害，第二阶另加 12 射程，第三阶另减 10% 攻击间隔。出售会清空个人历练。选中守卫后可切换优先攻击的目标。</p><p><b>星陨 E</b>　点击敌群破盾，造成 24 点加 76% 最大生命的伤害，对领主为 32%。击杀充能，空放保留能量。</p><p><b>霜爆 Q</b>　冷却 32 秒，冻结全场 3 秒并扣除 22% 最大生命。领主抗冻。</p><p>数字 1–8 选塔，窄屏点 ⇄ 翻页，Q 霜爆，空格开波，P 暂停，Esc 取消。单人进度自动保存在本机。</p>',
    )
    button('返回', () => show('settings'), 'primary')
  } else if (which === 'confirm') {
    title.textContent = '重新开始本局？'
    add(
      '<p>即将出征「' +
        missions[chapter].name +
        '」' +
        (elite ? '精英' : '普通') +
        '难度。当前单人存档会被新战局替换，已获得的星数和最高分会保留。</p>',
    )
    button(
      '重新开始',
      () => {
        enter(missions[chapter], elite)
      },
      'danger',
    )
    button('继续本局', close)
  } else if (which === 'result') {
    result(
      ui,
      state,
      map,
      mode,
      () => enter(map, state.heroic),
      (m, hard) => (m ? enter(m, hard) : pickChapter()),
    )
  } else {
    title.textContent = '战斗暂停'
    add('<p>' + map.name + '　·　击杀 ' + state.kills + ' 只</p>')
    button('继续战斗', close, 'primary')
    button('玩法与操作', () => show('rules'))
    if (mode === 'solo') button('重新开始', () => enter(map, state.heroic, true))
  }
  if (['settings', 'pause', 'result', 'campaign'].includes(which))
    button('返回游戏大厅', lobby, 'backLobby')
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
  if (/^[1-8]$/.test(e.key)) select(+e.key - 1)
  if (e.code === 'Space') {
    e.preventDefault()
    $('start').click()
  }
  if (e.code === 'KeyE') $('meteor').click()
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
      gpu.resize(scene.cam.width, scene.cam.height, density)
      slow = 0
    }
  }
  samples.length = 0
  report = clock
}
function frame(clock) {
  const dt = Math.min(200, clock - last)
  last = clock
  if (document.hidden || !state || !scene.cam) return
  if (dialog && mode !== 'team') {
    if (dirty) {
      scene.draw(now, focus, choice, hover)
      dirty = false
    }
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
const session = lifetime({
  save: hide,
  freeze: cancelInput,
  resume() {
    resize()
    last = performance.now()
    lastDraw = -1000
    dirty = true
  },
  team,
  sound,
  gpu,
})
resize()
receive(snapshot(solo))
if (scene.cam) scene.draw(now, -1, -1, -1)
progress(100, '战场已就绪', gpu.name)
requestAnimationFrame(() => $('loading').remove())
const options = new URLSearchParams(location.search)
const invite = options.get('room')
if (team && /^\d{6}$/.test(invite) && invite !== team.ticket?.code) {
  team.remember(null)
  show('team')
  $('code').value = invite
} else if (team?.ticket) team.connect()
else if (team && options.has('resume') && team.recent()) team.recover()
else if (team && options.has('team')) show('team')
else if (!dialog) pickChapter()
if (invite || options.has('resume') || options.has('team')) {
  for (const k of ['room', 'resume', 'team']) options.delete(k)
  history.replaceState(null, '', location.pathname + (options.size ? '?' + options : ''))
}
session.run(frame)
