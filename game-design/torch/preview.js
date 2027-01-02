'use strict'
const $ = (id) => document.getElementById(id)
const phone = $('phone'),
  overlay = $('overlay'),
  field = $('field')
const shapes = {
  book: 'M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21M5 9L9 10M15 10L19 9',
  sound: 'M3 9H7L12 5V19L7 15H3ZM16 9Q19 12 16 15M19 6Q25 12 19 18',
  muted: 'M3 9H7L12 5V19L7 15H3ZM16 10L21 15M21 10L16 15',
  citadel: 'M2 22H22V6H19V10H16V6L12 1 8 6V10H5V6H2ZM9 22V17Q12 12 15 17V22M11 8H13V11H11Z',
  chest: 'M2 10H22V21H2ZM2 10V8Q2 4 6 4H18Q22 4 22 8V10M10 10V14H14V10M6 4V21M18 4V21',
  camp: 'M1 20 15 2M23 20 9 2M3 20H21M8 20 12 13 16 20M5 15H19',
  hp: 'M12 21 3 12Q-2 4 6 3Q10 2 12 6Q16 0 21 4Q26 9 18 16Z',
  atk: 'M20 2 22 2 21 8 10 17 7 14ZM3 20 8 15M4 12 12 20M2 19 5 22',
  armor: 'M12 2 21 5V11Q21 18 12 22 3 18 3 11V5ZM12 4V20Q19 16 19 10V6Z',
  res: 'M12 1 21 10 12 23 3 10ZM12 5V20L18 10Z',
  party:
    'M1 19Q1 13 8 13T15 19V21H1ZM8 3A4 4 0 1 0 8.1 3ZM15 5A3.5 3.5 0 1 1 15 11ZM15 13Q22 12 23 19V20H17Q17 15 15 13Z',
  coin: 'M12 2A10 10 0 1 0 12.01 2ZM12 5A7 7 0 1 1 11.99 5ZM12 6 17 12 12 18 7 12Z',
  bag: 'M6 6V4Q12 -1 18 4V6M3 7Q12 2 21 7L22 20Q12 23 2 20ZM3 10Q12 16 21 10M10 12V16H14V12',
  sword: 'M3 2 7 3 19 16 16 19 3 6ZM14 20 20 14M18 18 22 22M21 2 17 3 5 16 8 19 21 6ZM10 20 4 14M6 18 2 22',
  menu: 'M4 5H20M4 12H20M4 19H20',
  download: 'M12 3V15M7 10L12 15L17 10M4 15V20H20V15',
  x: 'M5 5 19 19M5 19 19 5',
  up: 'M4 12 12 4 20 12H15V21H9V12Z',
  arrow: 'M6 12H19M13 6 19 12 13 18',
  back: 'M19 12H5M11 6 5 12 11 18',
  map: 'M2 6 9 3 15 6 22 3V18L15 21 9 18 2 21ZM9 3V18M15 6V21',
  star: 'M12 1 15.2 8 23 9 17.4 14.5 19 22 12 18.2 5 22 6.6 14.5 1 9 8.8 8Z',
  replay: 'M4 5V11H10M4 10A8.5 8.5 0 1 1 6 18',
  flame: 'M12 1Q22 9 20 16Q18 23 12 23C15 19 14 16 11 13Q7 18 10 23Q0 20 5 8L8 12Q12 8 12 1Z',
  next: 'M9 5 16 12 9 19',
}
function sym(k) {
  const fill = ['hp', 'armor', 'res', 'coin', 'party', 'flame', 'star', 'atk', 'up'].includes(k)
  return `<svg class="symbol ${k}" viewBox="0 0 24 24" aria-hidden="true"><path d="${shapes[k]}" fill="${fill ? 'currentColor' : 'none'}" fill-rule="evenodd" stroke="currentColor" stroke-width="${fill ? (k === 'atk' ? 2 : 0.8) : 1.8}" stroke-linejoin="round" stroke-linecap="round"/></svg>`
}
function icon(i, equipment = false) {
  if (typeof i === 'string') {
    const n = spellIcons.indexOf(i)
    return `<i class="icon spell-art" style="background-size:800% ${Math.ceil(spellIcons.length / 8) * 100}%;background-position:${((n % 8) * 100) / 7}% ${(Math.floor(n / 8) * 100) / (Math.ceil(spellIcons.length / 8) - 1)}%"></i>`
  }
  return `<i class="icon${equipment ? ' equipment' : ''}" style="background-position:${((i % 8) / 7) * 100}% ${(Math.floor(i / 8) * 100) / 7}%"></i>`
}
let iconPreference = 'classic'
try {
  if (localStorage.getItem('torch.icons') === 'hd') iconPreference = 'hd'
} catch {}
document.body.dataset.icons = iconPreference
function setIcons(value) {
  if (!['hd', 'classic'].includes(value)) return
  iconPreference = value
  document.body.dataset.icons = value
  try {
    localStorage.setItem('torch.icons', value)
  } catch {}
  document
    .querySelectorAll('[data-do^="icons:"]')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.do === 'icons:' + value))
}
function iconOptions() {
  return `<div class="camera-choice icon-options"><span>装备图标</span>${['classic', 'hd'].map((v, i) => btn('icons:' + v, i ? '高清' : '经典', '', `aria-pressed="${iconPreference === v}"`)).join('')}</div>`
}
const modelTypes = ['auto', 'classic', 'hd']
const mobileDefault =
  new URLSearchParams(location.search).get('renderer') === 'webgl' ||
  (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) <= 900)
let modelPreference = 'auto'
try {
  const preference = localStorage.getItem('torch.models')
  if (modelTypes.includes(preference)) modelPreference = preference
} catch {}
function classicModels() {
  return modelPreference === 'classic' || (modelPreference === 'auto' && mobileDefault)
}
function unitArt(key, suffix = '') {
  return TorchCache.url(`art/${classicModels() ? 'classic/' : ''}${key}${suffix}.webp`)
}
function model(key) {
  return `<img alt="" loading="lazy" decoding="async" data-model="${key}" class="model ${key}" draggable="false" src="${unitArt(key)}">`
}
function modelOptions() {
  const labels = [mobileDefault ? '自动 · 低模' : '自动 · 高清', '经典低模', '高清']
  return `<div class="camera-choice models"><span>单位模型</span>${modelTypes.map((type, i) => btn('models:' + type, labels[i], '', `aria-pressed="${modelPreference === type}"`)).join('')}</div>`
}
function setModels(value) {
  if (!modelTypes.includes(value)) return
  const changed = modelPreference !== value
  modelPreference = value
  try {
    localStorage.setItem('torch.models', value)
  } catch {}
  if (mode === 'battle') {
    if (changed) {
      // 暂停菜单切换画质仅替换显示层，保留战斗对象和计时。
      if (!Torch3D.supported)
        for (const u of [...deployed(), ...foes]) {
          const el = u.fight.el
          const sprite = el.querySelector('.sprite')
          sprite.style.backgroundImage = `url(${unitArt(u.key, '-moves')})`
          if (u.fight.death) el.style.setProperty('--fall', `url(${unitArt(u.key, '-death')})`)
        }
      document
        .querySelectorAll('.bench [data-model]')
        .forEach((img) => (img.src = unitArt(img.dataset.model)))
      Torch3D.sync([...foes, ...deployed()])
      renderGuide()
    }
    if (!overlay.hidden) drawPanel()
    return
  }
  if (historyStack.at(-1)?.[0] === 'menu') dismiss()
  render()
  if (!overlay.hidden) drawPanel()
}
function btn(action, label, cls = '', attrs = '') {
  return `<button type="button" data-do="${action}" class="${cls}" ${attrs}>${label}</button>`
}
function bondNote(f, compact = false) {
  const b = f.bond
  return `<div class="bond-note ${f.id}">${icon(b.image)}<span><b>${b.name} · 2 / 4 人</b>${compact ? b.tag : Training.modern() && b.name === '亡魂收割' ? '每次阵亡，生命比例最低的不死族获得 70 / 110 护盾和 9 攻击，攻击最多叠四层。' : b.text(b.values.join(' / '))}</span></div>`
}
function bondBar(hint) {
  const groups = formationBonds(deployed()).filter((b) => b.tier)
  if (!groups.length) return (hint ? hint + '　' : '') + btn('bonds', '阵营羁绊 ' + sym('next'), 'team-bonds')
  const up = suggestedFusion()
  return (
    (hint && groups.length < 3
      ? up && hint.includes('升星')
        ? btn('upgrade:' + up.id, hint, 'upgrade-link')
        : '<span>' + hint + '</span>'
      : '') +
    groups
      .map((b) =>
        btn(
          'bonds',
          icon(b.image) +
            (groups.length > 1 ? b.race : b.name) +
            `<small>${mode === 'battle' && b.id === 'orc' ? '0/5' : b.members.length + '人'}</small>`,
          'team-bonds ' + b.id,
          `data-bond="${b.id}"`
        )
      )
      .join('')
  )
}
function bondsTip() {
  const groups = formationBonds(deployed()).sort((a, b) => b.members.length - a.members.length)
  return (
    '<p class="note">开战时锁定人数 · 同族 2 人激活，4 人强化</p>' +
    groups
      .map(
        (b) => `<div class="tactic ${b.id} ${b.tier ? 'lit' : ''}">
  <header>${icon(b.image)}<strong>${b.race} · ${b.name}</strong><b>${b.members.length} 人 · ${['未激活', '已激活', '已强化'][b.tier]}</b></header>
  <p>${Training.modern() && b.name === '亡魂收割' ? '每次阵亡，生命比例最低的不死族获得 70 / 110 护盾和 9 攻击，攻击最多叠四层。' : b.text(b.values.join(' / '))}</p>
  ${b.members.length ? '<div>' + b.members.map((o) => model(o.key)).join('') + '</div>' : ''}</div>`
      )
      .join('') +
    btn('back', '返回战场', 'action green')
  )
}
function stars(u) {
  return `<span class="stars">${sym('star').repeat(Training.rank(u))}</span>`
}
let chapter,
  party,
  foes,
  kit,
  limit,
  coins,
  mode,
  pick,
  historyStack,
  intro,
  claim,
  advance,
  serial,
  toastClock,
  runToken = 0
const byId = (id) => [...party, ...foes].find((u) => u.id === id)
const deployed = () => party.filter((u) => u.pos >= 0)
const wearer = (i) => [...party, ...foes].find((u) => u.items.includes(i))
const bag = () => kit.filter((i) => !wearer(i))
const title = (u) => roster[u.key].name
const copies = (u) => party.filter((o) => (Training.modern() ? Training.matching(u, o) : o.key === u.key))
const ready = (u) =>
  Training.modern() ? Training.canFuse(u, party) : !u.enemy && roster[u.key].next && copies(u).length >= 3
const where = (u) =>
  u.enemy
    ? '敌方 Lv.' + u.level
    : u.pos < 0
      ? '候补 ' + -u.pos
      : ['前', '中', '后'][Math.floor(u.pos / 6)] + '排 ' + ((u.pos % 6) + 1)
const ownerText = (u) => title(u) + ' · ' + where(u)
const freeBench = () => {
  for (let pos = -1; pos >= -Road.benchSize; pos--) if (!party.some((u) => u.pos === pos)) return pos
}
let revealSlot = null
function syncBench(scroll) {
  const bench = $('bench')
  const update = () => {
    bench.previousElementSibling.disabled = bench.scrollLeft < 1
    bench.nextElementSibling.disabled = bench.scrollLeft >= bench.scrollWidth - bench.clientWidth - 1
  }
  bench.onscroll = update
  bench.scrollLeft = scroll
  const target = revealSlot && bench.querySelector(`[data-pos="${revealSlot}"]`)
  if (target) {
    const cell = target.getBoundingClientRect(), strip = bench.getBoundingClientRect()
    if (cell.left < strip.left) bench.scrollLeft = 0
    if (cell.right > strip.right) bench.scrollLeft = bench.scrollWidth
  }
  revealSlot = null
  update()
}
const previewGuide = [
  ['map', '远征路线', '看清岔路奖励，再决定去向'],
  ['prep', '战前布阵', '拖动单位，调整前后排'],
  ['upgrade', '兵种升星', '三名同种兵，选择一条进阶路线'],
  ['all', '装备总览', '查看穿戴、卸下和转交'],
  ['battle', '自动战斗', '由持炬者决定开战效果'],
  ['reward', '战后招募', '查看技能，再选一名新兵'],
]
function guide() {
  const inactive = mode !== 'prep' || claim ? 'disabled' : ''
  return `<div class="chapter-links">${chapters.map((c, j) => btn('chapter:' + j, `<span>第${c.num}章</span><strong>${c.title}</strong>`, c.id + (j === chapter && !intro ? ' active' : ''))).join('')}</div>
 <div class="camera-choice"><span>战场视角</span>${btn('view:30', '斜俯视 30°', '', `aria-pressed="${camera.tilted}" ${inactive}`)}${btn('view:flat', '正俯视', '', `aria-pressed="${!camera.tilted}" ${inactive}`)}</div>
 ${modelOptions()}${iconOptions()}
 ${btn('book', sym('book') + ' 远征图鉴 ' + sym('next'), 'book-link')}
 <div class="links">${previewGuide.map(([k, n, sub], j) => btn('demo:' + k, `<i>0${j + 1}</i><b>${n}</b><span>${sub}</span>${sym('next')}`)).join('')}</div>
 <div class="review-foot">${btn('intro', '从新手关开始') + btn('reset', sym('replay') + '重置样稿')}</div>`
}
function renderGuide() {
  if (Adventure.enabled) return Adventure.side()
  $('guide').innerHTML = `<div class="eyebrow">${sym('flame')} 玩法提案　/　可交互样稿</div>
 <h1>携炬远征</h1>
 <p>一支小队，一把火炬。交给盾卫，全队获得护盾；交给火枪手，首轮齐射。每场战斗前，你都可以重新决定谁来持炬。</p>
 <h3>章节场景</h3>${guide()}`
  showActive()
}
function showActive() {
  const name = historyStack.at(-1)?.[0]
  const k =
    mode === 'battle'
      ? 'battle'
      : claim
        ? 'reward'
        : name === 'map'
          ? 'map'
          : ['upgrade', 'reveal'].includes(name)
            ? 'upgrade'
            : ['all', 'item', 'targets', 'bag', 'exchange'].includes(name)
              ? 'all'
              : 'prep'
  document
    .querySelectorAll('.links button')
    .forEach((b) => b.classList.toggle('current', b.dataset.do === 'demo:' + k))
}
function reset(start = false, n = 0) {
  clearTimeout(toastClock)
  $('toast').hidden = true
  Sfx.stop()
  runToken++
  serial = 10
  chapter = n
  intro = start
  party = factionParty(start)
  foes = garrison(n, start)
  kit = start ? [0] : [0, 1, 2, 3, 4, 5, 6]
  limit = start ? 1 : 3 + n
  coins = start ? 50 : 150 + n * 100
  mode = 'prep'
  claim = advance = pick = null
  newRoute()
  dismiss()
  render()
}
function soundOptions() {
  const voices = [
    ['master', '全部音效', !Sfx.muted, '控制游戏内的所有声音'],
    ['what', '选中回应', Sfx.spoken.what, '点选和拖动单位时播放'],
    ['cast', '技能喊话', Sfx.spoken.cast, '多人同时施法，只播放一句'],
  ]
  return (
    voices
      .map(([k, name, on, desc]) =>
        btn(
          'toggleSound:' + k,
          `<span><b>${name}</b><small>${desc}</small></span><i>${on ? '开' : '关'}</i>`,
          'sound-row',
          `role="switch" aria-label="${name}" aria-checked="${on}"`
        )
      )
      .join('') +
    (Sfx.muted ? '<p class="purpose">已静音，打开全部音效后可听到单位语音</p>' : '') +
    btn('back', '完成', 'action green')
  )
}
function soundButton() {
  return btn(
    'sound',
    sym(Sfx.muted ? 'muted' : 'sound'),
    'circle',
    `aria-label="音效设置" aria-haspopup="dialog" title="${Sfx.muted ? '音效设置 · 已静音' : '音效设置'}"`
  )
}
function render() {
  const c = chapters[chapter]
  document.body.dataset.chapter = c.id
  phone.className = mode
  const who = wearer(0)
  const effect =
    who && who.pos >= 0
      ? Training.torchText(roster[who.key].role)
      : who
        ? '候补持有 · 尚未生效'
        : '未佩戴 · 点击分配'
  $('hud').innerHTML = `<div class="top">
 ${btn('map', '<img src="' + TorchCache.url('art/leader.webp') + '" alt="远征队长"><b>Lv.' + limit + '</b>', 'avatar')}
 <div class="heading">
 ${btn('map', `<small>${intro ? '序章' : '第' + c.num + '章'}</small> ${intro ? '初次集结' : c.title} ${sym('next')}`, 'chapter-name')}
 <div class="numbers"><span>${sym('hp')}${hp}</span><span>${sym('coin')}${coins}</span><span>${sym('party')}${deployed().length}/${limit}</span></div></div>
 ${btn('book', sym('book') + '<small>图鉴</small>', 'hud-book', 'aria-label="图鉴"')}
 ${soundButton()}
 ${btn('menu', sym('menu'), 'circle', 'aria-label="远征设置"')}</div>
 <div class="ribbon">${btn('item:0', icon(4, true) + `<strong>${who ? title(who) + '持炬' : '远征火炬'}</strong><span>${effect}</span>`, 'torch')}
 ${btn('map', sym('map') + (Adventure.enabled ? Adventure.label() : intro ? '新兵试炼' : c.modifier), 'event')}</div>`
  $('motes').innerHTML = Array.from(
    { length: 13 },
    (_, i) =>
      `<i style="left:${(i * 37 + 4) % 100}%;top:${(i * 61 + 7) % 100}%;animation-delay:-${i * 0.86}s"></i>`
  ).join('')
  crowded = foes.length >= 7 || deployed().length >= 7
  $('army').classList.toggle('crowded', crowded)
  $('army').innerHTML = [...foes, ...deployed()].map(pawn).join('')
  $('fx').innerHTML = ''
  const scroll = $('bench')?.scrollLeft || 0
  $('dock').innerHTML = `<div class="bench-title"><span>候补 ${party.length - deployed().length}/${Road.benchSize}</span></div>
 <div class="bench-strip">
 ${btn('bench:-1', sym('next'), 'bench-step', 'aria-label="向左查看候补"')}
 <div id="bench" class="bench">${Array.from({ length: Road.benchSize }, (_, j) => {
   const p = -j - 1,
     u = party.find((v) => v.pos === p)
   return `<div class="reserve" data-pos="${p}">${u ? reserve(u) : '<i></i>'}</div>`
 }).join('')}</div>
 ${btn('bench:1', sym('next'), 'bench-step', 'aria-label="向右查看候补"')}
 </div>
 <div class="lower">${btn('all', sym('bag') + '<b>装备总览</b>', 'ledger')}
 <div class="loose">${
   bag()
     .map((i) => itemButton(i, 'bag-item'))
     .join('') +
   Array.from({ length: Math.max(0, 3 - bag().length) }, () => '<i class="vacant"></i>').join('')
 }</div>
 ${btn('fight', mode === 'battle' ? '战斗中' : advance ? '前进 ' + sym('arrow') : sym('sword') + '开战', 'action red go', mode === 'battle' ? 'disabled' : '')}</div>`
  syncBench(scroll)
  selection()
  renderGuide()
  Adventure.save()
  Torch3D.sync([...foes, ...deployed()])
}
// 静帧中可见身体高度、中心和脚底位置（按原图归一化）。先消除留白差异，再按星级放大。
const bounds = {
  hfoo: [0.589, 0.542, 0.78],
  hrif: [0.551, 0.622, 0.789],
  hmpr: [0.58, 0.493, 0.774],
  hsor: [0.536, 0.472, 0.744],
  hkni: [0.497, 0.513, 0.795],
  nhea: [0.586, 0.516, 0.777],
  nhrw: [0.61, 0.412, 0.744],
  nfsp: [0.488, 0.51, 0.81],
}
const classicBounds = {
  hfoo: [0.602, 0.482, 0.805],
  hkni: [0.516, 0.521, 0.809],
  hsor: [0.547, 0.531, 0.754],
  nhea: [0.582, 0.48, 0.805],
  hmpr: [0.609, 0.459, 0.809],
  hrif: [0.617, 0.627, 0.824],
  nfsp: [0.648, 0.5, 0.828],
  nhrw: [0.547, 0.443, 0.723],
}
// 世界高度换算为战场宽度的百分比。武器、坐骑、飞行姿态单独校准。
const bodyHeight = {
  hfoo: 14.8,
  hkni: 17.2,
  hsor: 15.2,
  nhea: 14.7,
  hmpr: 14.5,
  hrif: 14.4,
  nfsp: 15,
  nhrw: 14.1,
  nwld: 10.9,
  nogr: 18,
  ohun: 13.6,
  nggr: 19.5,
}
function unitBodyHeight(u, compact) {
  const height =
    bodyHeight[u.key] ||
    {
      hgry: 12.3,
      hdhw: 12.6,
      ufro: 13.1,
      Otch: 16,
      otau: 16.5,
      ugar: 13,
      ehpr: 12.5,
      emtg: 16,
      umtw: 12,
      hmtm: 12,
    }[u.key] ||
    14.6
  return height * (compact ? 0.835 : 1)
}
let crowded = false
function growth(u) {
  if (Training.modern()) {
    const scale = crowded ? (u.enemy ? 0.8 : 0.88) : 1
    return scale * (1 + 0.09 * (Training.rank(u) - 1) + 0.009 * ((u.level || 1) - 1))
  }
  return u.enemy ? 1 + 0.025 * Math.min(4, u.level - 1) : 1 + 0.22 * (roster[u.key].stars - 1)
}
function proportions(u) {
  const rank = growth(u)
  if (u.enemy) return `--growth:${rank}`
  const [h, cx, feet] = (classicModels() ? classicBounds : bounds)[u.key] || [0.55, 0.5, 0.78]
  const size = (Training.rank(u) === 1 ? 72 : 94) / h
  return `--growth:${rank};--size:${(0.57 * rank) / h};--center:${-cx * 100}%;--feet:${100 * (1 - feet)}%;--portrait:${size}%;--base:${4 - (1 - feet) * size}%`
}
function pawn(u) {
  const { key, id, enemy } = u,
    position = point(u),
    { x, y } = camera.project(position)
  return `<div class="pawn ${enemy ? 'enemy' : 'ally'}" data-unit="${id}" style="${proportions(u)};--body-scale:${camera.scale(position.y)};left:${x}%;top:${y}%;z-index:${Math.round(y)};--dir:${x > 51 ? -1 : 1};--delay:-${((id * 17) % 13) / 10}s">
 ${btn(
   'unit:' + id,
   `<i class="shadow"></i><i class="sprite ${key}" style="${Torch3D.supported ? '' : 'background-image:url(' + unitArt(key, '-moves') + ')'}"></i>
 <span class="bar"><i style="width:${100 * (u.life ?? 1)}%"></i><em></em></span>
 ${stats(u).cost ? `<span class="mana-line" style="--cost:${stats(u).cost}%"><i style="transform:scaleX(${Math.min(1, stats(u).mana / 100)})"></i></span>` : ''}
 <span class="effects"></span>
 ${enemy ? `<span class="foe-lv">Lv.${u.level}${Training.modern() ? ' ' + '★'.repeat(Training.rank(u)) : ''}</span>` : Training.modern() && mode === 'prep' ? `<span class="ally-level">Lv.${u.level}</span>` : ''}${enemy && mode === 'prep' ? intentLabel(u) : !enemy ? `<span class="name${deployed().some((v) => v !== u && Math.abs(v.pos - u.pos) === 1 && Math.floor(v.pos / 6) === Math.floor(u.pos / 6)) ? ' packed' : ''}">${stars(u)}${title(u)}</span>` : ''}${ready(u) && mode === 'prep' ? '<span class="upmark">' + sym('up') + '</span>' : ''}`,
   'person',
   `aria-label="${ownerText(u)}"`
 )}
 <i class="stand-in"><span>${sym(roster[key].range === 1 ? 'armor' : 'atk')}</span><img alt="" data-fallback="${unitArt(key)}"></i>${worn(u)}</div>`
}
function reserve(u) {
  return `<div class="reserve-body" data-unit="${u.id}" style="${proportions(u)}">${btn('unit:' + u.id, model(u.key) + (u.life < 1 ? `<span class="wound-meter"><i style="width:${100 * u.life}%"></i></span>` : '') + (Training.modern() ? `<span class="reserve-rank">Lv.${u.level}<b>${'★'.repeat(Training.rank(u))}</b></span>` : Training.rank(u) > 1 ? stars(u) : '') + (ready(u) ? '<span class="upmark">' + sym('up') + '</span>' : ''), 'person', `aria-label="${ownerText(u)}"`)}${worn(u)}</div>`
}
function worn(u) {
  return `<div class="worn">${u.items
    .filter((i) => i !== null)
    .map((i) => itemButton(i, 'tiny'))
    .join('')}</div>`
}
function itemButton(i, cls = '', action = 'item:' + i) {
  const g = gear[i],
    w = wearer(i),
    desc = g.name + ' · ' + (w ? ownerText(w) : '背包')
  return btn(
    action,
    icon(g.icon, true),
    'item ' + g.quality + ' ' + cls,
    `data-item="${i}" title="${desc}" aria-label="${desc}"`
  )
}
function notify(s) {
  clearTimeout(toastClock)
  $('toast').hidden = false
  $('toast').innerHTML = s
  toastClock = setTimeout(() => ($('toast').hidden = true), 2150)
}

const roleInfo = {
  先锋: '优先接敌，保护后排',
  远攻: '保持距离，持续输出',
  支援: '远程攻击，兼顾回复',
  突袭: '快速接敌，首击高伤',
  重甲: '承受伤害，近战压制',
  首领: '高耐久，范围压制',
}
const jobs = {
  hfoo: '盾兵',
  hkni: '重骑兵',
  hsor: '冰法师',
  hrif: '射手',
  nhea: '游侠',
  nhrw: '雷法师',
  hmpr: '牧师',
  nfsp: '德鲁伊',
  nwld: '野兽',
  nogr: '战士',
  ohun: '投矛兵',
  nggr: '巨像',
}
for (const t of Object.values(roster)) if (t.job) jobs[t.key] = t.job
function dismiss() {
  Torch3D.closePortrait()
  historyStack = []
  overlay.hidden = true
  overlay.innerHTML = ''
  showActive()
}
function back() {
  historyStack.pop()
  if (historyStack.length) drawPanel()
  else if (claim) openPanel('reward')
  else dismiss()
}
function openPanel(...args) {
  if (mode === 'battle') Sfx.stop()
  pick = null
  selection()
  historyStack.push(args)
  drawPanel()
  if (args[0] === 'unit') Sfx.speak(byId(args[1]).key)
  if (args[0] === 'inspect' || args[0] === 'folio') Sfx.speak(args[1])
}
function drawPanel() {
  Torch3D.closePortrait()
  const [k, a, b] = historyStack.at(-1)
  let body = '',
    heading = '',
    cls = k
  const campaign = Adventure.enabled && Adventure.page(k, a)
  if (campaign) {
    ;[heading, body] = campaign
  } else if (k === 'bonds') {
    heading = '阵营羁绊'
    body = bondsTip()
  } else if (k === 'book' || k === 'folio' || k === 'relic' || k === 'reform') {
    ;({ heading, body } = Handbook.page(k, a, b))
  } else if (k === 'unit' || k === 'inspect') {
    const u = k === 'unit' ? byId(a) : Adventure.recruitUnit(0, a, null)
    heading = k === 'inspect' ? '招募详情' : u.enemy ? '敌方情报' : '单位详情'
    body = unitTip(u, k === 'inspect')
  } else if (k === 'upgrade') {
    heading = Training.modern() ? '合成升星' : '选择升星方向'
    body = upgradeTip(byId(a))
  } else if (k === 'career') {
    heading = '选择转职'
    body = Training.retrainTip(byId(a))
  } else if (k === 'reveal') {
    heading = Training.modern() && b.key !== byId(a).key ? '转职成功' : '升星成功'
    body = revealTip(byId(a), b)
  } else if (k === 'all') {
    heading = '装备总览'
    body = `<div class="roster">${ordered()
      .map((u) => `<div class="who">${unitLabel(u)}${slots(u)}</div>`)
      .join('')}</div>
   <div class="subhead">背包 · ${bag().length}</div><div class="bag-list">${
     bag()
       .map((i) => itemButton(i))
       .join('') || '暂无闲置装备'
   }</div>`
  } else if (k === 'item') {
    heading = '装备详情'
    body = itemTip(a)
  } else if (k === 'bag') {
    heading = '选择装备'
    body = bagTip(byId(a), b)
  } else if (k === 'targets') {
    heading = wearer(a) ? '转交给谁' : '给谁佩戴'
    body = targets(a)
  } else if (k === 'confirm') {
    const from = wearer(a),
      to = byId(b)
    heading = '确认佩戴'
    body = `<div class="gear-hero">${icon(gear[a].icon, true)}<h4>${gear[a].name}</h4></div>
 ${from ? '<p>转出 · ' + ownerText(from) + '</p>' + change(from, null, from.items.indexOf(a)) : ''}
 <p>佩戴 · ${ownerText(to)}</p>${change(to, a)}
 ${btn('give:' + a + ':' + b, '确认佩戴', 'action green')}`
  } else if (k === 'exchange') {
    heading = '替换哪件装备'
    body = exchange(a, byId(b))
  } else if (k === 'audio') {
    heading = '音效设置'
    body = soundOptions()
  } else if (k === 'downloads') {
    heading = '资源下载'
    body = TorchCache.card() + '<p>包含经典和高清模型、地图、特效、图标和声音。关闭面板后可边玩边下，离开后可续传。</p>'
  } else if (k === 'menu') {
    heading = '设置与预览'
    body = guide()
  } else if (k === 'map') {
    heading = '远征路线'
    body = routeTip()
  } else if (k === 'reward') {
    heading = '战后招募'
    body = rewardTip()
  } else if (k === 'end' || k === 'fail') {
    heading = k === 'end' ? '远征凯旋' : '整队再战'
    body = resultTip(k === 'end')
  } else if (k === 'stop') {
    heading = '战斗暂停'
    body =
      Adventure.fusionOptions() +
      modelOptions() +
      iconOptions() +
      btn('back', '继续战斗', 'action green') +
      btn('cancelFight', Adventure.enabled ? '撤退 · 保留伤亡' : '返回布阵', 'action')
  }
  if (['menu', 'stop'].includes(k)) body = TorchCache.card() + body
  if (['menu', 'stop', 'result', 'reward', 'failure', 'visit'].includes(k)) body += Adventure.lobbyButton()
  const fixed = campaign?.[2] || ['reward', 'end', 'fail'].includes(k)
  overlay.hidden = false
  overlay.innerHTML = `<article class="panel ${cls}-panel" role="dialog" aria-label="${heading}">
 <div class="head">${historyStack.length > 1 ? btn('back', sym('back'), 'navback', 'aria-label="返回"') : ''}<h2>${heading}</h2>${fixed ? '' : btn('dismiss', sym('x'), 'exit', 'aria-label="关闭"')}</div>
 <div class="content">${body}</div></article>`
  if (['launch', 'downloads', 'menu', 'stop'].includes(k)) TorchCache.mount()
  if (campaign && k === 'map') Adventure.locate()
  if (k === 'folio') Torch3D.portrait(a, $('portrait'), Handbook.asEnemy(a, b))
  showActive()
}
function ordered() {
  return [...party].sort((a, b) => (a.pos < 0 ? 30 - a.pos : a.pos) - (b.pos < 0 ? 30 - b.pos : b.pos))
}
function unitLabel(u) {
  return btn(
    'unit:' + u.id,
    model(u.key) +
      `<span>${title(u)}<small>${where(u)}${Training.modern() ? ' · Lv.' + u.level : ''} · ${roster[u.key].role}</small></span>`,
    'unit-label'
  )
}
function slots(u) {
  return `<div class="slots">${u.items.map((i, j) => (i !== null ? itemButton(i) : u.enemy || mode === 'battle' ? '<i class="vacant"></i>' : btn('bag:' + u.id + ':' + j, '＋', 'vacant', 'aria-label="空装备槽 ' + (j + 1) + '"'))).join('')}</div>`
}
function attrGrid(t, prev) {
  return `<div class="attrs">${Object.keys(statNames)
    .filter((k) => (k === 'power' ? boostsSpell(t) : !['mana', 'regen'].includes(k) || t.cost))
    .map((k) => {
      const d = prev ? (t[k] || 0) - (prev[k] || 0) : 0
      return `<span>${sym(shapes[k] ? k : 'res')}${statNames[k]}<b>${t[k] || 0}</b>${d ? delta(d) : ''}</span>`
    })
    .join('')}</div>`
}
function delta(d) {
  return `<em class="${d < 0 ? 'minus' : 'plus'}">${d > 0 ? '+' : ''}${d}</em>`
}
function role(t) {
  return `<div class="role">${t.race ? t.race + ' · ' : ''}${jobs[t.key]} · ${t.role} · 射程 ${t.range} 格</div>`
}
function skill(t) {
  const a = t.passive
  const desc =
    t.power && boostsSpell(t)
      ? t.text.replace(/\d+(?= 点| 护盾)/g, (value) => `<b class="plus">${spellValue(t, +value)}</b>`)
      : t.text
  const arcane = t.cost
    ? `<small class="cost">耗蓝 ${t.cost} · 冷却 ${t.cooldown} 秒 · 命中回蓝 8</small>`
    : ''
  return `<div class="skill">${icon(t.icon)}<div><b>${t.skill}</b>${arcane}<p>${desc}</p></div></div>${a ? `<div class="skill">${icon(a.image)}<div><b>${a.name}</b><p>${a.note} · 在场生效，同名不叠加。</p></div></div>` : ''}`
}
function effectsTip(f) {
  if (!f) return ''
  const cd = Math.max(0, f.skillReady - f.now)
  const head = f.cost
    ? `<div class="mana-info">魔法 ${Math.floor(f.mp)} / 100　${cd ? '冷却 ' + cd.toFixed(1) + ' 秒' : f.mp < f.cost ? '还需 ' + Math.ceil(f.cost - f.mp) + ' 魔法' : '技能就绪'}</div>`
    : ''
  return (
    head +
    [...f.effects.values()]
      .filter((b) => !b.cooling)
      .map(
        (b) =>
          `<div class="effect-row">${icon(b.image)}<span><b>${b.label}</b>　${b.note}</span><em>${b.duration ? Math.max(0, b.end - f.now).toFixed(1) + ' 秒' : b.continuous ? '光环' : '生效中'}</em></div>`
      )
      .join('')
  )
}
function unitTip(u, inspect) {
  const promotion =
    inspect && roster[u.key].stars === 3 ? deployed().find((o) => eligibleHero(o, u.key)) : null
  const t = stats(promotion ? { ...promotion, key: u.key } : inspect ? { ...u, id: -1 } : u),
    owned = !u.enemy && !inspect,
    active = owned && mode === 'prep'
  const status = inspect ? (t.stars === 3 ? '英雄晋升' : '可招募') : where(u)
  if (u.fight) {
    t.atk = u.fight.atk
    t.armor = u.fight.armor
    t.regen = u.fight.manaRegen
  }
  const hp = u.fight
    ? `<br>生命 ${Math.max(0, u.fight.hp)} / ${t.hp}　护盾 ${u.fight.shield}`
    : owned
      ? `<br>生命 ${remaining(u, t.hp)} / ${t.hp}${u.life < 1 ? ' · 负伤' : ''}`
      : ''
  return `<div class="showcase">
 ${!inspect ? '<div class="slot-stack"><small>装备</small>' + slots(u) + '</div>' : ''}
 ${model(u.key)}<span class="tag">${status}</span>
 <div class="hero-title">${u.enemy && !Training.modern() ? '' : stars(u)}${title(u)}</div>
 </div>
 ${role(t)}<small class="purpose">${roleInfo[t.role]}${hp}</small>
 ${effectsTip(u.fight)}
 ${u.boss ? '<div class="passive">' + Road.bossTips[chapter] + '</div>' : ''}
 ${active ? Adventure.treatment(u) : ''}
 ${attrGrid(t, promotion ? stats(promotion) : inspect ? null : baseStats(u))}
 ${promotion ? '<small class="key">相较 ' + ownerText(promotion) + '，保留原有装备</small>' : u.fight ? '<small class="key">当前战斗属性，已计入装备与临时效果</small>' : !inspect && u.items.some((i) => i !== null) ? '<small class="key">绿色为装备加成，已计入总值</small>' : ''}
 ${Training.record(promotion ? { ...promotion, key: u.key, trainingKey: Training.keyOf(promotion) } : u)}
 ${Training.modern() && Training.lines[u.key] ? (t.cost ? `<p class="cost">耗蓝 ${t.cost} · 冷却 ${t.cooldown} 秒 · 命中回蓝 8</p>` : '') : skill(t)}
 ${Training.modern() ? Tactics.tip(u) : ''}
 ${
   !u.enemy && t.faction
     ? bondNote(
         factions.find((f) => f.id === t.faction),
         true
       )
     : ''
 }
 ${
   inspect && t.stars === 3
     ? '<p class="note">晋升对象 · ' +
       deployed()
         .filter((o) => eligibleHero(o, u.key))
         .map(ownerText)
         .join('、') +
       '</p>'
     : ''
 }
 ${!inspect && !u.enemy && Adventure.enabled ? '<div class="purpose">' + Adventure.buffs() + '</div>' : ''}
 ${!Training.modern() && t.hero && !u.enemy ? `<div class="purpose">${owned ? '上阵获胜 ' + Math.min(4, u.merit || 0) + '/4' : '上阵获胜 4 场'} · 晋升${roster[t.hero].name}</div>` : ''}
 ${u.enemy && mode === 'prep' ? intentText(u) : ''}
 ${u.items.includes(0) ? '<div class="passive">' + sym('flame') + '持炬 · ' + Training.torchText(t.role) + (u.pos < 0 ? '（待上阵）' : '') + '</div>' : ''}
 ${
   active
     ? `<div class="actions">${btn('move:' + u.id, u.pos < 0 ? (deployed().length >= limit ? '互换上阵' : '上阵') : '换位', 'action')}${u.pos >= 0 ? btn('rest:' + u.id, '下阵', 'action') : ''}
 ${Training.modern() && Training.lines[u.key] && u.rank === 3 ? btn('career:' + u.id, chapter === 0 ? '第二章可转职' : '转职', 'action green', chapter === 0 ? 'disabled' : '') : (Training.modern() ? Training.lines[u.key] && u.rank < 3 : t.next) ? btn('upgrade:' + u.id, Training.modern() && !Training.canInitiate(u) ? 'Lv.3 可发起' : '升星 ' + fusionProgress(u), 'action green', ready(u) ? '' : 'disabled') : ''}</div>`
     : ''
 }`
}
// 升星快捷入口与提示文案指向同一名主单位。
function suggestedFusion() {
  return Training.modern() ? party.filter(ready).sort((a, b) => b.xp - a.xp)[0] : party.find(ready)
}
function fusionCount(u) {
  return Training.modern() ? Training.required(u) : 3
}
function fusionProgress(u) {
  const n = fusionCount(u)
  return Math.min(n, copies(u).length) + '/' + n
}
function inputs(u) {
  const materials = copies(u).filter((o) => o !== u)
  return [u, ...materials].slice(0, fusionCount(u))
}
function inheritance(u) {
  const worn = inputs(u).flatMap((o) => o.items.filter((i) => i !== null))
  return { kept: worn.slice(0, 3), extra: worn.slice(3) }
}
function upgradeTip(u) {
  if (Training.modern()) return Training.fuseTip(u)
  const { kept, extra } = inheritance(u)
  return `<div class="source">${inputs(u)
    .map((o) => model(o.key))
    .join('')}<span>${title(u)} × 3<small>保留位置 · ${where(u)}</small></span></div>
 <div class="branches">${roster[u.key].next
   .map((key) => {
     const evolved = unit(u.id, key, u.pos, kept),
       t = stats(evolved)
     return `<section>
 <div class="mini-model">${model(key)}</div>
 <h4>${stars(evolved)}${t.name}</h4>${role(t)}
 ${attrGrid(t, stats(u))}${skill(t)}
 ${kept.includes(0) ? '<div class="passive">' + sym('flame') + Training.torchText(t.role) + '</div>' : ''}
 ${btn('evolve:' + u.id + ':' + key, '选' + t.name, 'action green')}</section>`
   })
   .join('')}</div>
 <p class="note">${kept.length ? '继承 ' + kept.map((i) => gear[i].name).join('、') : '尚未穿戴装备'}${extra.length ? '，' + extra.map((i) => gear[i].name).join('、') + ' 退回背包' : ''}。<br>选定后消耗另外两名，继承三人平均生命比例。</p>`
}
function evolve(u, key) {
  if (
    !ready(u) ||
    (Training.modern() ? u.key !== key : !roster[u.key].next.includes(key)) ||
    mode !== 'prep' ||
    !Adventure.mayEdit()
  )
    return
  const old = { ...u },
    [_, ...consumed] = inputs(u),
    { kept } = inheritance(u)
  const clones = [u, ...consumed].map((o) =>
    document.querySelector(`[data-unit="${o.id}"]`).getBoundingClientRect()
  )
  dismiss()
  mode = 'merging'
  if (!Torch3D.supported) WarFX.image('level')
  Sfx.warm(['levelup'])
  const area = phone.getBoundingClientRect()
  clones.forEach((r, i) => {
    const e = document.createElement('div')
    e.className = 'spark'
    e.innerHTML = model(old.key)
    phone.append(e)
    e.style.left = r.x - area.x + r.width / 2 + 'px'
    e.style.top = r.y - area.y + r.height / 2 + 'px'
    const dx = clones[0].x + clones[0].width / 2 - r.x - r.width / 2,
      dy = clones[0].y + clones[0].height / 2 - r.y - r.height / 2
    e.animate(
      [
        { transform: 'scale(.7)', opacity: 0.3 },
        { transform: `translate(${dx}px,${dy}px) scale(1.25)`, opacity: 1 },
        { transform: `translate(${dx}px,${dy}px) scale(1.9)`, opacity: 0 },
      ],
      { duration: 700, easing: 'ease-in-out' }
    ).finished.then(() => e.remove())
  })
  const tok = ++runToken
  setTimeout(() => {
    if (tok !== runToken) return
    const group = [u, ...consumed]
    mode = 'prep'
    if (Training.modern()) {
      if (!Training.merge(u, group)) return render()
    } else {
      const life = group.reduce((sum, o) => sum + (o.life ?? 1), 0) / group.length
      Object.assign(u, unit(u.id, key, u.pos, kept), { life })
    }
    party = party.filter((o) => !consumed.includes(o))
    render()
    const location = document.querySelector(`[data-unit="${u.id}"] .person`)
    Sfx.play('levelup', 0.68)
    if (!Torch3D.supported) WarFX.levelUp(location)
    else if (u.pos >= 0) BattleFX.add(performance.now() / 1000, 'level', point(u), 0.59, 296)
    location.animate(
      [
        { filter: 'brightness(5)', scale: 1.75 },
        { filter: 'none', scale: 1 },
      ],
      { duration: 520 }
    )
    setTimeout(() => {
      if (tok === runToken && overlay.hidden && mode === 'prep' && !pick) openPanel('reveal', u.id, old)
    }, 520)
  }, 550)
}
function revealTip(u, old) {
  const t = stats(u)
  return `<div class="transformation">${model(old.key)}${sym('arrow')}${model(u.key)}</div>
 <h4>${title(old)} ${stars(old)} → ${title(u)} ${stars(u)}</h4>${role(t)}
 ${attrGrid(t, stats(old))}${Training.modern() && Training.lines[u.key] ? Training.record(u) : skill(t)}
 <div class="inherited">继承装备 ${slots(u)}</div>
 <div class="actions">${btn('dismiss', '查看战场', 'action')}${btn('move:' + u.id, u.pos < 0 ? '选择上阵位置' : t.role === '先锋' ? '调整前排' : '调整后排', 'action green')}</div>`
}
function changeText(before, after) {
  return (
    Object.keys(statNames)
      .filter((k) => before[k] !== after[k])
      .map(
        (k) =>
          `<span>${statNames[k]} ${before[k]} → <b class="${before[k] > after[k] ? 'minus' : 'plus'}">${after[k]}</b></span>`
      )
      .join('') || '属性不变'
  )
}
function change(u, i, slot = u.items.indexOf(null)) {
  const items = [...u.items]
  if (i === null || slot !== -1) items[slot] = i
  return `<div class="change">${changeText(stats(u), stats({ ...u, items }))}${i !== null && !roster[u.key].cost && (gear[i].regen || gear[i].power || gear[i].mana) ? '<small>被动技能不消耗魔法，法强与回蓝无效</small>' : i !== null && gear[i].power && !boostsSpell(roster[u.key]) ? '<small>该技能效果固定，不受法强加成</small>' : ''}</div>`
}
function itemTip(i) {
  const g = gear[i],
    u = wearer(i)
  return `<div class="gear-hero">${itemButton(i, 'large', 'noop')}<div><h4>${g.name}</h4><b>${bonuses(i)}</b></div></div>
 <p class="gear-desc">${Training.gearText(i)}</p>
 ${
   i === 0
     ? Object.entries(torch)
         .map(
           ([role, text]) =>
             `<div class="passive ${u && roster[u.key].role === role ? 'lit' : ''}">${sym('flame')}${role} · ${Training.torchText(role)}</div>`
         )
         .join('')
     : ''
 }
 <div class="subhead">${u ? '当前佩戴者' : '存放于背包'}</div>
 ${u ? `<div class="who">${unitLabel(u)}${slots(u)}</div>${u.enemy ? '<p class="note">敌方穿戴 · 仅可查看</p>' : '<p class="note">卸下后的属性</p>' + change(u, null, u.items.indexOf(i))}` : ''}
 ${u?.enemy ? '' : mode === 'prep' ? `<div class="actions">${u ? btn('remove:' + i, '卸下', 'action') : ''}${btn('targets:' + i, u ? '转交给其他单位' : '选择佩戴者', 'action green')}</div>` : '<p class="note">战斗中，可查看装备</p>'}`
}
function bagTip(u, j) {
  return `<div class="who">${unitLabel(u)}${slots(u)}</div>
 <div class="subhead">穿戴后的属性</div>
 ${
   bag()
     .map((i) =>
       btn(
         'give:' + i + ':' + u.id + ':' + j,
         icon(gear[i].icon, true) + `<div><b>${gear[i].name}</b>${change(u, i, j)}</div><em>佩戴</em>`,
         'option'
       )
     )
     .join('') || '<p class="note">背包已空。点其他单位的装备可以转交。</p>'
 }`
}
function targets(i) {
  const from = wearer(i)
  return `<div class="gear-hero small">${icon(gear[i].icon, true)}<b>${gear[i].name}</b></div>
 ${from ? `<div class="note">转出 · ${ownerText(from)}</div>${change(from, null, from.items.indexOf(i))}` : ''}
 <div class="subhead">点击单位确认佩戴</div>
 ${
   ordered()
     .filter((u) => u !== from)
     .map((u) =>
       btn(
         'give:' + i + ':' + u.id,
         model(u.key) +
           `<div><b>${ownerText(u)}</b>
 ${u.items.includes(null) ? change(u, i) : '<p>槽位已满，选择一件替换</p>'}
 ${i === 0 ? `<small>${u.pos < 0 ? '上阵后 · ' : ''}${Training.torchText(roster[u.key].role)}</small>` : ''}</div>${sym('next')}`,
         'option target'
       )
     )
     .join('') || '<p class="note">尚无其他单位。可先卸回背包。</p>'
 }`
}
function exchange(i, u) {
  return `<p class="note">将${gear[i].name}交给${ownerText(u)}，被替换的装备会退回背包。</p>
 ${u.items.map((g, j) => btn('give:' + i + ':' + u.id + ':' + j, icon(gear[g].icon, true) + `<div><b>卸下${gear[g].name}</b>${change(u, i, j)}</div>`, 'option')).join('')}`
}
function equip(i, u, j) {
  if (mode !== 'prep' || !kit.includes(i) || u?.enemy) return
  const from = wearer(i)
  if (from?.enemy) return
  if (from === u) return notify('已经由该单位佩戴')
  const slot = j ?? u?.items.indexOf(null)
  if (slot === -1) return openPanel('exchange', i, u.id)
  const target = u || from
  const before = stats(target)
  if (from) from.items[from.items.indexOf(i)] = null
  if (u) u.items[slot] = i
  Sfx.play('build', 0.53, u ? 1.3 : 0.95)
  const viewAll = historyStack.some((s) => s[0] === 'all')
  dismiss()
  render()
  if (viewAll) openPanel('all')
  notify(
    `${ownerText(target)}${u ? ' 佩戴' : ' 卸下'}${gear[i].name}<div class="change">${changeText(before, stats(target))}</div>`
  )
}

let paths, stops, hp, choices
const randomOne = (list) => list[Math.floor(Math.random() * list.length)]
function newRoute() {
  hp = 100
  stops = []
  choices = null
  const gifts = Math.random() < 0.5 ? [7, 8] : [8, 7]
  paths = [...gifts, 26, 28].map((g, j) => {
    const routes = [
      { name: '古代宝箱', label: gear[g].name, icon: 'chest', g },
      {
        name: j ? '精锐工坊' : '林间营地',
        label: j ? '120 金 · 护盾 220' : '全队护盾 105',
        icon: 'camp',
        cost: j ? 120 : 0,
        shield: j ? 220 : 105,
      },
    ]
    return Math.random() < 0.5 ? routes : routes.reverse()
  })
}
function boon() {
  if (Adventure.enabled) return Adventure.shield()
  const j = chapter - 1
  return paths[j]?.[stops[j]]?.shield || 0
}
function routeTip() {
  const c = chapters[chapter]
  const stage = chapter * 2 + (advance ? 1 : 0)
  const start = Math.min(Math.max(0, chapter - 1), chapters.length - 3)
  const nodes = chapters
    .slice(start, start + 3)
    .map(
      (ch, j) =>
        `<div class="map-node fixed ${(start + j) * 2 === stage ? 'now' : ''}" style="top:${89 - j * 39}%">${sym(start + j === chapters.length - 1 ? 'citadel' : 'sword')}<span>${ch.title}</span></div>`
    )
    .join('')
  const forks = paths
    .slice(start, start + 2)
    .map((row, j) =>
      row
        .map((r, i) => {
          const active = stage === (start + j) * 2 + 1
          return btn(
            'path:' + (start + j) + ':' + i,
            sym(r.icon) + `<span>${r.name}<small>${r.label}</small></span>`,
            'map-node ' +
              (active ? 'available' : stops[start + j] === i ? 'done' : stops[start + j] !== undefined ? 'bypassed' : ''),
            `style="top:${69.5 - j * 39}%;left:${i ? 77 : 23}%" ${!active ? 'disabled' : ''}`
          )
        })
        .join('')
    )
    .join('')
  return `<div class="route"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${[0, 1].map((j) => [0, 1].map((i) => `<path d="M${i ? 55 : 45} ${88 - j * 39} Q${i ? 78 : 22} ${82 - j * 39} ${i ? 77 : 23} ${69.5 - j * 39} Q${i ? 78 : 22} ${55 - j * 39} 50 ${50 - j * 39}" class="${stops[start + j] === i ? 'used' : advance && chapter === start + j ? 'available' : ''}"/>`).join('')).join('')}</svg>${nodes + forks}</div>
 <div class="itinerary"><b>${advance ? '选择一条路前往' + chapters[chapter + 1].title : intro ? '新手关 · 初次集结' : c.place + ' · ' + c.modifier}</b>
 <p>${advance ? '点亮起的节点领取对应奖励，另一条路将关闭。' : intro ? '先将三名盾卫合为一名二星单位。' : c.desc + (boon() ? ' 本战护盾 +' + boon() + '。' : '')}</p></div>
 ${advance ? '' : btn('dismiss', '返回战场', 'action green')}`
}
function routeChoice(j, i) {
  if (!advance || j !== chapter) return
  const r = paths[j][i]
  if (r.cost > coins) return notify('金币不足，请选另一条路线')
  if (r.shield) coins -= r.cost
  else kit.push(r.g)
  Sfx.play('receivegold')
  stops[j] = i
  advance = false
  chapter++
  foes = garrison(chapter, false)
  dismiss()
  render()
  notify(r.shield ? '下一战 · 全队护盾 +' + r.shield : gear[r.g].name + ' 已放入背包')
}
function rollChoices() {
  const pool = faction.lines.map((line) => line[0])
  const pair = pool.find((k) => party.filter((u) => u.key === k).length === 2)
  const list = [pair || randomOne(pool)]
  if (!intro) {
    const candidate = deployed().filter((u) => roster[u.key].hero)
    if (candidate.length) list.push(roster[randomOne(candidate).key].hero)
    pool.push(...faction.lines.flatMap((line) => line.slice(1, 3)))
    const ally = randomOne(factions.filter((f) => f !== faction))
    pool.push(...ally.lines.map((line) => line[0]))
  }
  while (list.length < 3) list.push(randomOne(pool.filter((k) => !list.includes(k))))
  return list
}
function rewardTip() {
  return `<p class="note">点击模型查看详情 · 仅可选择一名</p><div class="offers">${choices
    .map((k) => {
      const u = Adventure.recruitUnit(0, k, null),
        t = stats(u),
        count = Training.modern()
          ? party.filter((o) => o.key === k && o.rank === 1).length
          : copies(u).length,
        source = deployed().find((o) => eligibleHero(o, k))
      return `<section>${btn('inspect:' + k, model(k) + stars(u) + `<b>${title(u)}</b><small>${jobs[k] || t.job || t.role} · ${t.role}</small>`, 'offer')}
 <div class="offer-skill">${icon(t.icon)}${Training.modern() && t.level === 1 && Training.lines[k] ? 'Lv.2 ' + roster[k].skill : t.skill}</div><p>${source ? (deployed().filter((o) => eligibleHero(o, k)).length > 1 ? '选择晋升对象' : title(source) + '晋升') : Training.modern() ? 'Lv.' + t.level + ' · 同星 ' + count + ' 名' : count === 2 && t.next ? '选后可升星' : '已有 ' + count + ' 名'}</p>${btn('take:' + k, source ? '晋升' : '选择', 'action green')}</section>`
    })
    .join('')}</div><div class="actions">${btn('take:skip', '跳过', 'action')}</div>`
}
function rewards() {
  choices = rollChoices()
  claim = true
  dismiss()
  openPanel('reward')
}
function recruit(k, sourceId) {
  if (!claim) return
  let change = null
  if (k !== 'skip') {
    if (!choices.includes(k)) return
    if (roster[k].stars === 3) {
      const eligible = deployed().filter((o) => eligibleHero(o, k))
      if (sourceId === undefined && eligible.length > 1 && Adventure.enabled) return openPanel('promote', k)
      const source = sourceId === undefined ? eligible[0] : eligible.find((o) => o.id === sourceId)
      if (!source) return
      change = { ...source }
      if (Training.modern()) source.trainingKey = Training.keyOf(source)
      source.key = k
      source.merit = 0
      Sfx.play('levelup', 0.68)
      Sfx.speak(k)
    } else {
      if (!freeBench() && Adventure.enabled) return openPanel('replace', k)
      if (!freeBench()) return notify('候补已满，可跳过本次招募')
      revealSlot = freeBench()
      party.push(Adventure.recruitUnit(serial++, k, revealSlot))
      Sfx.play('receivegold')
    }
  }
  claim = false
  if (Adventure.enabled) return Adventure.afterRecruit(k, change)
  limit++
  coins += 100
  dismiss()
  if (intro) {
    intro = false
    foes = garrison(0, false)
    kit.push(1, 4)
    render()
    notify('招募完成 · 上阵上限 +1 · 盾和剑已入包')
    return
  }
  advance = true
  render()
  openPanel('map')
}
function resultTip(win) {
  return `<div class="victory">${sym(win ? 'flame' : 'armor')}<h4>${win ? '穿越五章 · 烽火长明' : '远征生命 −20　剩余 ' + hp}</h4>
 <p>${win ? '火炬已经抵达天穹星盘。本次样稿到此结束。' : hp ? '试试给前排佩戴圆盾，或让远攻单位持炬。' : '远征生命耗尽，可以重新集结。'}</p></div>
 ${btn(win || !hp ? 'reset' : 'retry', win || !hp ? '再来一局' : '重新布阵', 'action green')}`
}
const grid = $('grid')
let previewPos
// 点击上阵和拖拽使用同一份模型。预览始终穿透点击，不抢占网格或单位的落点。
const ghost = $('ghost')
function carryUnit(u) {
  Torch3D.carry(u)
  ghost.innerHTML = model(u.key)
  ghost.firstChild.style.cssText = proportions(u)
}
function followPointer(x, y) {
  Torch3D.pointer(x, y)
  ghost.style.left = x + 'px'
  ghost.style.top = y + 'px'
}
function suggestCell(u) {
  if (u.pos >= 0) return u.pos
  const full = deployed().length >= limit
  const rows = stats(u).range > 1 ? [2, 1, 0] : [0, 1, 2]
  for (const row of rows)
    for (const col of [2, 3, 1, 4, 0, 5]) {
      const pos = row * board.columns + col
      if (deployed().some((o) => o.pos === pos) === full) return pos
    }
  return 0
}
function snapPreview(pos) {
  const rect = grid.children[halfSize + pos].getBoundingClientRect()
  followPointer(rect.x + rect.width / 2, rect.y + rect.height * 0.28)
  previewRange(pos)
}
// 双向拖动都由候补接手场上装备。预览只计算结果，落位时才改归属。
function replacementGear(a, b) {
  if (!b) return null
  const [incoming, outgoing] = a.pos < 0 ? [a, b] : [b, a]
  if (incoming.pos >= 0 || outgoing.pos < 0) return null
  const inherited = outgoing.items.filter((i) => i !== null)
  if (!inherited.length) return null
  const items = [...outgoing.items]
  const extra = []
  for (const i of incoming.items) {
    if (i === null) continue
    const slot = items.indexOf(null)
    if (slot === -1) extra.push(i)
    else items[slot] = i
  }
  return { incoming, outgoing, items, inherited, extra }
}
function previewRange(pos) {
  if (!pick || pos === previewPos) return
  previewPos = pos
  $('army').querySelector('.intent-trace')?.remove()
  const unit = stats(pick)
  const origin = pos >= 0 ? cellCenter(halfSize + pos) : null
  const reach = attackRange(unit)
  const mustSwap = pick.pos < 0 && deployed().length >= limit
  const target = pos >= 0 && party.find((o) => o.pos === pos && o !== pick)
  const full = pos >= 0 && mustSwap && !target
  for (const o of deployed()) {
    const el = $('army').querySelector(`[data-unit="${o.id}"]`)
    el.classList.toggle('swappable', mustSwap)
    el.classList.toggle('swap-target', o === target)
  }
  for (let i = 0; i < grid.children.length; i++) {
    const cell = grid.children[i]
    const here = i === halfSize + pos && !!origin
    const center = cellCenter(i)
    const normal = !!origin && !here && inReach(origin, center, unit.range)
    const charge = !!origin && !here && !normal && reach > unit.range && inReach(origin, center, reach)
    cell.classList.toggle('origin', here)
    cell.classList.toggle('blocked', here && full)
    cell.classList.toggle('in-range', normal)
    cell.classList.toggle('charge-cell', charge)
  }
  let hits = 0
  for (const enemy of foes) {
    const target = !!origin && inReach(origin, point(enemy), reach)
    $('army').querySelector(`[data-unit="${enemy.id}"]`).classList.toggle('reachable', target)
    if (target) hits++
  }
  const transfer = replacementGear(pick, target)
  const threat = Training.modern() && origin && !full ? Tactics.drag(pick, pos, target, transfer?.items) : ''
  const rangeText = hits ? '可打 ' + hits + ' 人' : '需移动'
  const actionText = transfer
    ? '接手 ' + transfer.inherited.length + ' 件装备'
    : target
      ? '与' + title(target) + '互换'
      : mustSwap
        ? '已满，选友军互换'
        : ''
  $('rangeResult').textContent = origin
    ? [rangeText, threat || actionText].filter(Boolean).join(' · ')
    : actionText || '选己方绿格'
}
function selection() {
  $('army').querySelector('.intent-trace')?.remove()
  const active = !!pick
  if (active) $('toast').hidden = true
  phone.classList.toggle('placing', active)
  previewPos = undefined
  Torch3D.carry(null)
  ghost.replaceChildren()
  $('army')
    .querySelectorAll('.swappable, .swap-target')
    .forEach((el) => el.classList.remove('swappable', 'swap-target'))
  grid.replaceChildren()
  $('army')
    .querySelectorAll('.reachable')
    .forEach((n) => n.classList.remove('reachable'))
  document
    .querySelectorAll('[data-unit]')
    .forEach((n) => n.classList.toggle('picked', Number(n.dataset.unit) === pick?.id))
  let hint = ''
  if (active) {
    // 敌方格仅用于预测，不能作为落点，也没有 data-pos。
    grid.innerHTML =
      '<i class="cell foe-cell" aria-hidden="true"></i>'.repeat(halfSize) +
      Array.from({ length: halfSize }, (_, i) =>
        btn('cell:' + i, '', 'cell', `data-pos="${i}" aria-label="${where({ pos: i })}"`)
      ).join('')
    const unit = stats(pick)
    const charge =
      attackRange(unit) > unit.range ? `<span class="dash-key">冲锋 ${attackRange(unit)} 格</span>` : ''
    hint = btn(
      'cancel',
      `<span class="reach-key">射程 ${unit.range} 格</span>${charge}<strong id="rangeResult" aria-live="polite"></strong>${sym('x')}`,
      'prompt',
      'aria-label="取消布阵"'
    )
  } else if (mode === 'prep') {
    if (intro)
      hint = deployed().length
        ? '开战试试新技能'
        : party.length >= 3
          ? '点候补兵种，选择升星'
          : '拖动新单位到战场'
    else if (advance) hint = '前进 · 选择下一段路线'
    else if (!deployed().length) hint = '拖动候补到战场'
    else if (Adventure.enabled && Adventure.hint()) hint = Adventure.hint()
    else if (limit > deployed().length) hint = '还可上阵 ' + (limit - deployed().length) + ' 名单位'
  }
  $('hint').innerHTML = !active && deployed().length && Adventure.enabled ? bondBar(hint) : hint
  if (active) {
    carryUnit(pick)
    Sfx.speak(pick.key)
    if (drag?.started) previewRange(pick.pos)
    else snapPreview(suggestCell(pick))
  }
}
function moveTo(u, p) {
  if (!u || u.enemy || mode !== 'prep' || !Number.isInteger(p) || p < -Road.benchSize || p >= halfSize) return
  const other = party.find((o) => o.pos === p)
  if (p >= 0 && u.pos < 0 && !other && deployed().length >= limit) {
    return notify('上阵已满，选一名友军互换')
  }
  $('toast').hidden = true
  Sfx.play('build', 0.44)
  const transfer = replacementGear(u, other)
  if (transfer) {
    transfer.incoming.items = transfer.items
    transfer.outgoing.items.fill(null)
  }
  if (other) other.pos = u.pos
  u.pos = p
  if (p < 0) revealSlot = p
  pick = null
  dismiss()
  render()
  if (transfer) {
    const names = (items) => items.map((i) => gear[i].name).join('、')
    const returned = transfer.extra.length ? '<br>' + names(transfer.extra) + '已退回背包' : ''
    notify(title(transfer.incoming) + '接手了' + names(transfer.inherited) + returned)
  }
}
function cancelBattle(redraw = true) {
  Sfx.stop()
  runToken++
  mode = 'prep'
  for (const u of [...foes, ...party]) delete u.fight
  dismiss()
  if (redraw) render()
}
function demo(k) {
  if (mode === 'battle') cancelBattle()
  if (claim || (advance && k !== 'map')) reset(false, chapter)
  dismiss()
  pick = null
  selection()
  if (k === 'map' || k === 'all') openPanel(k)
  if (k === 'upgrade') {
    if (!party.some(ready)) reset(false, chapter)
    openPanel('upgrade', party.find(ready).id)
  }
  if (k === 'reward') {
    reset(false, Math.min(1, chapter))
    rewards()
  }
  if (k === 'battle') startBattle()
}
function act(action) {
  if (!action || mode === 'merging') return
  const [k, raw, v, w] = action.split(':'),
    a = Number(raw)
  const u = byId(a)
  if (k === 'bench') {
    const bench = $('bench')
    bench.scrollLeft = a < 0 ? 0 : bench.scrollWidth
    return
  }
  if (k === 'retryAssets') return Torch3D.retry()
  if (k === 'downloads') return openPanel('downloads')
  if (k === 'cache') return TorchCache.action(raw)
  if (k === 'updateGame') return TorchCache.refresh()
  if (k === 'laterUpdate') return ($('updateGame').hidden = true)
  if (k === 'lightMode') return Torch3D.light()
  if (k === 'bonds') return openPanel('bonds')
  if (k === 'sound') return openPanel('audio')
  if (k === 'toggleSound') {
    if (raw === 'master') Sfx.toggle()
    else Sfx.toggleLine(raw)
    drawPanel()
    $('hud').querySelector('[data-do="sound"]').outerHTML = soundButton()
    return
  }
  if (k === 'listen') {
    if (Sfx.muted || !Sfx.spoken[raw]) return openPanel('audio')
    Sfx.speak(v, raw, true)
    return
  }
  if (!['cell', 'rest', 'give', 'remove', 'take', 'path'].includes(k)) Sfx.play('click', 0.34, 1, 55)
  if (Adventure.enabled && Adventure.handle(k, raw)) return
  if (k === 'retry' && hp > 0) return dismiss()
  if (k === 'reset') return reset()
  if (k === 'demo') return demo(raw)
  if (k === 'intro') return reset(true)
  if (k === 'icons') return setIcons(raw)
  if (Handbook.handle(k, raw, v)) return
  if (k === 'models') return setModels(raw)
  if (k === 'view') {
    if (mode !== 'prep' || claim) return
    camera.set(raw === '30')
    dismiss()
    render()
    return
  }
  if (k === 'chapter') {
    if (mode === 'battle') cancelBattle()
    if (intro || advance || claim) reset(false, a)
    else {
      chapter = a
      foes = garrison(chapter, false)
      pick = null
      dismiss()
      render()
    }
    return
  }
  if (k === 'back') return ['fail', 'end', 'reward'].includes(historyStack.at(-1)?.[0]) ? null : back()
  if (k === 'dismiss') {
    if (['reward', 'end', 'fail'].includes(historyStack.at(-1)?.[0])) return
    if (claim) {
      historyStack = []
      openPanel('reward')
    } else dismiss()
    return
  }
  if (k === 'unit') {
    if (pick && !u.enemy) return moveTo(pick, u.pos)
    return openPanel('unit', a)
  }
  if (k === 'item' && historyStack.at(-1)?.[0] === 'item' && historyStack.at(-1)[1] === a) return
  if (k === 'menu' && mode === 'battle') return openPanel('stop')
  if (k === 'cancelFight') return cancelBattle()
  if (['menu', 'map', 'item', 'all'].includes(k)) return openPanel(k, a)
  if (mode !== 'prep') return
  switch (k) {
    case 'move':
      dismiss()
      pick = u
      selection()
      break
    case 'cancel':
      pick = null
      selection()
      break
    case 'rest':
      if (freeBench()) moveTo(u, freeBench())
      else notify('候补已满，可拖动互换')
      break
    case 'cell':
      if (pick) moveTo(pick, a)
      break
    case 'career':
      if (
        Training.modern() &&
        Adventure.mayEdit() &&
        chapter >= 1 &&
        u &&
        !u.enemy &&
        Training.lines[u.key] &&
        u.rank === 3
      )
        openPanel(k, a)
      break
    case 'retrain':
      if (
        Training.modern() &&
        Adventure.mayEdit() &&
        chapter >= 1 &&
        coins >= 90 &&
        historyStack.at(-1)?.[0] === 'career' &&
        u
      ) {
        const old = { ...u }
        if (!Training.retrain(u, v)) break
        coins -= 90
        dismiss()
        render()
        Sfx.play('levelup', 0.68)
        Sfx.speak(u.key)
        openPanel('reveal', u.id, old)
      }
      break
    case 'upgrade':
      if (ready(u)) openPanel(k, a)
      break
    case 'evolve':
      evolve(u, v)
      break
    case 'targets':
      openPanel(k, a)
      break
    case 'bag':
      openPanel(k, a, +v)
      break
    case 'give':
      equip(a, byId(+v), w === undefined ? undefined : +w)
      break
    case 'remove':
      equip(a, null)
      break
    case 'fight':
      pick = null
      selection()
      advance ? openPanel('map') : startBattle()
      break
    case 'inspect':
      openPanel(k, raw)
      break
    case 'take':
      recruit(raw)
      break
    case 'path':
      routeChoice(a, +v)
      break
  }
}
let drag = null,
  blockClick = false
// 只屏蔽战场内的浏览器长按菜单、选字和原生图片拖动，保留弹窗滚动。
for (const event of ['selectstart', 'dragstart', 'contextmenu']) {
  $('game').addEventListener(event, (e) => e.preventDefault())
}
// 阻止浏览器在拖动后继续处理惯性滑动、吞掉下一次轻点。手指轻微抖动仍算点击。
$('dock').addEventListener('touchmove', (e) => {
  if (drag?.started && e.cancelable && e.target.closest('.bench, .bench-title')) e.preventDefault()
}, { passive: false })
document.addEventListener('click', (e) => {
  if (blockClick) {
    blockClick = false
    return
  }
  if (e.target === overlay) return act('dismiss')
  const b = e.target.closest('button')
  if (!b && pick) {
    const r = e.target.closest('[data-pos]')
    act(r ? 'cell:' + r.dataset.pos : 'cancel')
  }
  if (b && b.dataset.do) act(b.dataset.do)
})
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return
  if (drag?.started) return finishDrag(e, true)
  overlay.hidden ? act('cancel') : act('back')
})
phone.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button !== 0 || drag) return
  blockClick = false
  if (!overlay.hidden) return
  const b = e.target.closest('button')
  const start = { pointerId: e.pointerId, x: e.clientX, y: e.clientY }
  // 落指位置决定整个手势。只有标题和空白处可以翻页，单位和装备允许任意方向起拖。
  if (!b && e.target.closest('.bench-title, .bench') && !e.target.closest('.reserve-body')) {
    drag = { ...start, k: 'bench' }
    return
  }
  if (!b || mode !== 'prep') return
  const [k, v] = b.dataset.do.split(':'),
    id = +v
  if (pick && (k === 'cell' || (k === 'unit' && !byId(id).enemy))) {
    drag = { ...start, k: 'unit', id: pick.id, fromPanel: true }
    return
  }
  if (k === 'item' && wearer(id)?.enemy) return
  if (k === 'item' && !b.classList.contains('bag-item') && !b.classList.contains('tiny')) return
  if (k !== 'item' && (k !== 'unit' || byId(id).enemy)) return
  drag = { ...start, k, id }
})
function getDrop(e) {
  const hits = document.elementsFromPoint(e.clientX, e.clientY)
  // 拖兵时以指尖所在格为准，防止相邻格伸出的模型、血条或装备截获落点。
  if (pick) {
    const node = hits.find((n) => n.hasAttribute('data-pos'))
    return { pos: node ? Number(node.dataset.pos) : null, node }
  }
  const unitNode = hits.map((n) => n.closest('[data-unit]')).find((n) => n && !byId(+n.dataset.unit).enemy)
  if (unitNode) return { unit: byId(+unitNode.dataset.unit), node: unitNode }
  const cell = hits.map((n) => n.closest('[data-pos]')).find(Boolean)
  return { pos: cell ? +cell.dataset.pos : null, node: cell }
}
function previewHover(e) {
  if (!pick || drag) return
  const unit = e.target.closest('.ally')
  const cell = e.target.closest('.cell[data-pos]')
  const pos = unit ? byId(+unit.dataset.unit).pos : cell ? +cell.dataset.pos : null
  if (pos === null) return
  if (e.type === 'focusin' || e.pointerType === 'touch') snapPreview(pos)
  else {
    followPointer(e.clientX, e.clientY)
    previewRange(pos)
  }
}
field.addEventListener('pointerover', previewHover)
field.addEventListener('focusin', previewHover)
field.addEventListener('pointermove', (e) => {
  if (!pick || drag || e.pointerType === 'touch' || e.target.closest('#hint')) return
  followPointer(e.clientX, e.clientY)
  if (!e.target.closest('.ally,.cell[data-pos]')) previewRange(-1)
})
document.addEventListener('pointermove', (e) => {
  if (drag?.pointerId !== e.pointerId) return
  const d = drag
  if (!d.started && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) return
  if (!d.started) {
    d.started = true
    phone.setPointerCapture(e.pointerId)
    if (d.k === 'bench') return
    pick = d.k === 'unit' ? byId(d.id) : null
    if (!d.fromPanel) selection()
    if (!pick) ghost.innerHTML = icon(gear[d.id].icon, true)
    phone.classList.add('dragging')
  }
  if (d.k === 'bench') return
  followPointer(e.clientX, e.clientY)
  if (e.pointerType === 'mouse') {
    const edge = document.elementFromPoint(e.clientX, e.clientY)?.closest('.bench-step')
    if (edge) act(edge.dataset.do)
  }
  const drop = getDrop(e)
  if (drop.node !== d.over) {
    d.over?.classList.remove('over')
    d.over = drop.node
    d.over?.classList.add('over')
    if (pick) previewRange(drop.pos ?? -1)
  }
})
function finishDrag(e, cancel = false) {
  const d = drag
  if (e.pointerId != null && d?.pointerId !== e.pointerId) return
  drag = null
  if (!d?.started) return
  blockClick = true
  setTimeout(() => (blockClick = false), 100)
  if (d.k === 'bench') {
    const dx = e.clientX - d.x
    if (!cancel && Math.abs(dx) >= 24 && Math.abs(dx) > Math.abs(e.clientY - d.y)) {
      act(dx < 0 ? 'bench:1' : 'bench:-1')
    }
    return
  }
  phone.classList.remove('dragging')
  const { unit: u, pos } = cancel ? {} : getDrop(e)
  document.querySelector('.over')?.classList.remove('over')
  if (d.fromPanel && !cancel && pos != null) return moveTo(pick, pos)
  pick = null
  selection()
  if (cancel) return
  if (d.k === 'item' && u && u !== wearer(d.id)) {
    const j = u.items.indexOf(null)
    openPanel(j === -1 ? 'exchange' : 'confirm', d.id, u.id)
  }
  if (d.k === 'unit' && pos !== null) moveTo(byId(d.id), pos)
}
document.addEventListener('pointerup', (e) => finishDrag(e))
document.addEventListener('pointercancel', (e) => finishDrag(e, true))
window.addEventListener('blur', (e) => finishDrag(e, true))
