import { missions, regions, threats } from './maps/valley.js'
import { fieldRules } from './core/conditions.js'
import { panorama } from './view/frontier-art.js'
import { towers, price, enemies, posts } from './core/rules.js'
import {
  supplies,
  relics,
  paths,
  bonds,
  pairs,
  paired,
  countTypes,
  scoreFor,
  starsFor,
} from './core/tactics.js'
const recordKey = 'frostwatch.campaign.v1'
let book = {}
try {
  book = JSON.parse(localStorage.getItem(recordKey)) || {}
} catch {}
const key = (map, heroic) => map.id + (heroic ? ':hero' : '')
function best(map, heroic = false) {
  return book[key(map, heroic)] || { stars: 0, score: 0 }
}
export const unlocked = (m) =>
  missions[m.index - 1]?.region !== m.region || best(missions[m.index - 1]).stars > 0
export function record(s, map) {
  const k = key(map, s.heroic),
    prior = best(map, s.heroic)
  book[k] = { stars: Math.max(prior.stars, starsFor(s)), score: Math.max(prior.score, scoreFor(s)) }
  try {
    localStorage.setItem(recordKey, JSON.stringify(book))
  } catch {}
}
const stars = (n) =>
  '<span class="stars" aria-label="' +
  n +
  ' 星">' +
  '★'.repeat(n) +
  '<span>' +
  '★'.repeat(3 - n) +
  '</span></span>'
const nums = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX']
// Three original chapter panoramas made of layered mountain and tower silhouettes.
function vista(i) {
  const [base, mist, light, stone] = [
    ['#132e47', '#4da296', '#fff2bf', '#102835'],
    ['#361a36', '#dd7047', '#ffdc8d', '#32192a'],
    ['#261e53', '#797eda', '#c9faff', '#171d43'],
  ][i]
  const sun = [149, 54, 135][i]
  let svg =
    '<svg style="fill:' +
    stone +
    '" class="vista" aria-hidden="true" viewBox="0 0 210 122" preserveAspectRatio="xMidYMid slice">'
  const id = 's' + i
  svg +=
    '<defs><linearGradient id="' +
    id +
    '" x2="0" y2="1"><stop stop-color="' +
    base +
    '"/><stop offset=".75" stop-color="' +
    mist +
    '"/><stop offset="1" stop-color="' +
    light +
    '"/></linearGradient></defs><rect width="210" height="122" fill="url(#' +
    id +
    ')"/>'
  for (let k = 0; k < 20; k++)
    svg +=
      '<circle fill="' +
      light +
      '" cx="' +
      ((k * 57) % 207) +
      '" cy="' +
      ((k * k) % 53) +
      '" r="' +
      (k % 3 ? 0.5 : 1) +
      '" opacity=".6"/>'
  for (const r of [48, 33, 23, 16])
    svg +=
      '<circle cx="' +
      sun +
      '" cy="44" r="' +
      r +
      '" fill="' +
      light +
      '" opacity="' +
      (r === 16 ? 1 : 0.11) +
      '"/>'
  svg += [
    '<path opacity=".48" d="M0 66 25 43 54 72 79 50 130 75 155 64 184 41 210 69V122H0Z"/>',
    '<path opacity=".6" d="M0 72 19 57 41 80 77 62 89 70 126 28 141 28 178 64 201 43 210 65V122H0Z"/><path fill="#ff995e" d="m126 28 11-3 7 5 6 19-9-10-2 20-5-27-21 21Z"/>',
    '<path opacity=".7" d="M0 70 25 42 48 65 84 21 132 71 152 52 175 72 201 25 210 44V122H0Z"/><path fill="#e5faff" opacity=".85" d="m53 59 31-38 39 41-31-22 8 16-18-20-7 12-1-7ZM181 61l20-36 9 19-11-8Z"/>',
  ][i]
  const x = [83, 60, 139][i]
  svg += '<g fill="' + stone + '"><path d="M0 83 37 76 69 87 101 73 129 81 175 72 210 77V122H0Z"/>'
  for (const [k, h] of [
    [-24, 60],
    [24, 62],
    [0, 31],
    [-12, 51],
    [12, 46],
  ]) {
    svg +=
      '<path d="M' +
      (x + k - 5) +
      ' 99 V' +
      h +
      ' h-3l8 -18 8 18h-3V99Z"/><path fill="' +
      light +
      '" d="M' +
      (x + k - 1) +
      ' ' +
      (h + 3) +
      'h2v9h-2Z"/>'
  }
  for (let j = 0; j < 24; j++) {
    const x = j * 9,
      y = 67 + Math.round(Math.sin(j * 19 + i) * 15) + Math.min(j, 23 - j) * 2
    svg += '<path d="M' + x + ' ' + y + 'l-7 19h4l-8 15h6l-10 23h30l-10-23h6l-8-15h4Z"/>'
  }
  return svg + '</g></svg>'
}
export function campaign(ui, s, map, mode, selected, heroic, play, choose, leave) {
  const { title, add, button, content, close } = ui
  const active = s.phase === 'ready' || s.phase === 'battle'
  const chosen = missions[selected]
  const available = unlocked(chosen)
  const cleared = best(chosen).stars > 0
  title.textContent = '霜环守望'
  const total = missions.reduce((a, m) => a + best(m).stars, 0)
  add(
    '<div class="ribbon">远 征 战 役 <span>✦　' +
      total +
      ' / ' +
      missions.length * 3 +
      '</span></div><div class="regions" role="group" aria-label="选择远征区域"></div><div class="chapters"></div>',
  )
  const grid = content.querySelector('.chapters')
  const tabs = content.querySelector('.regions')
  for (const [i, name] of regions.entries()) {
    const area = missions.filter((m) => m.region === i)
    const target = area.find((m) => !best(m).stars && unlocked(m)) || area[0]
    const region = document.createElement('button')
    region.setAttribute('aria-pressed', chosen.region === i)
    region.textContent = name
    region.onclick = () => choose(target.index, false)
    tabs.append(region)
  }
  for (const m of missions.filter((m) => m.region === chosen.region)) {
    const el = document.createElement('button')
    el.className = 'chapter'
    el.setAttribute('aria-pressed', m.index === selected)
    el.innerHTML =
      (m.condition ? panorama(m.condition) : vista(m.index)) +
      '<span><small>第 ' +
      nums[m.index] +
      ' 章</small><strong>' +
      m.name +
      '</strong>' +
      (unlocked(m) ? stars(best(m).stars) : '<small>前章通关解锁</small>') +
      '</span>'
    el.onclick = () => choose(m.index, false)
    grid.append(el)
  }
  add('<p class="brief"><b>' + chosen.biome + '</b>　' + chosen.desc + '</p>')
  if (available) {
    const rec = best(chosen, heroic)
    add(
      '<div class="ribbon"><span>' +
        chosen.waves.length +
        ' 波　·　' +
        chosen.gold +
        ' 金币　·　' +
        (heroic ? '精英' : '普通') +
        '</span><span>' +
        (rec.score ? '最高 ' + rec.score + ' 分' : '耐久 30') +
        '</span></div>',
    )
    if (cleared)
      button(heroic ? '切换普通难度' : '挑战精英 · 敌军生命 +29%，移速 +7%', () =>
        choose(selected, !heroic),
      )
  }
  if (mode === 'team') {
    button('返回组队战场', close, 'primary')
    button('房间与队友', leave)
    return
  }
  const continuing =
    active && (s.wave > 0 || s.gold !== map.gold || s.bounty || s.buildings.some((b) => b?.[3]))
  if (continuing)
    button(
      '继续 ' + map.name + ' · 第 ' + (s.wave + (s.phase === 'ready' ? 1 : 0)) + ' 波',
      close,
      'primary',
    )
  if (available)
    button(
      (continuing ? '重新出征' : '进入战场') + '　' + chosen.name,
      () => play(chosen, heroic, continuing),
      continuing ? '' : 'primary',
    )
  else add('<p>通关「' + missions[selected - 1].name + '」后可进入本章。</p>')
  if (!continuing && available)
    add('<small class="footnote">每区首章可直接进入　·　通关解锁本区下一章</small>')
}
const glyphs = {
  ice: 'M20 2v36M4 11l32 18M4 29l32-18M14 6l6 6 6-6M14 34l6-6 6 6M5 18l8-2-2-8M29 32l-2-8 8-2M5 22l8 2-2 8M29 8l-2 8 8 2',
  fire: 'M21 2C26 12 9 13 14 23L6 17C1 44 40 44 33 17L28 21Q31 9 21 2ZM20 21Q12 32 20 36Q30 33 20 21Z',
  bow: 'M8 32 34 6M15 8Q34 6 32 25L19 21 15 8ZM8 24v8h8M4 28v8h8',
  bolt: 'M22 3h11L22 17h9L12 38l5-16H8Z',
}
const glyph = (kind) =>
  '<i class="sigil ' + kind + '"><svg viewBox="0 0 40 40"><path d="' + glyphs[kind] + '"/></svg></i>'
function picks(ui, items) {
  const wrap = document.createElement('div')
  wrap.className = 'picks'
  for (const [title, body, icon, fn] of items) {
    const b = document.createElement('button')
    b.innerHTML = icon + '<span><strong>' + title + '</strong><small>' + body + '</small></span>'
    b.onclick = fn
    wrap.append(b)
  }
  ui.content.append(wrap)
}
export function reward(ui, s, act) {
  const { title, add, button } = ui
  title.textContent = '选择战利品'
  add(
    '<p>第 ' +
      s.wave +
      ' 波' +
      (s.last.clean ? '完美防守' : '守住了') +
      '　·　奖励 ' +
      s.last.bonus +
      ' 金币。选择一件，本局持续生效。</p>',
  )
  picks(
    ui,
    s.draft.map((id) => {
      const [name, body, o] = relics[id]
      return [name, body, glyph(o), () => act('draft', { wave: s.wave, id })]
    }),
  )
  if (s.rerolls) button('换一批 · 本局剩 1 次', () => act('reroll', { wave: s.wave }))
}
export function specialize(ui, s, slot, act) {
  const [type] = s.buildings[slot]
  ui.title.textContent = towers[type].name + '转职'
  ui.add('<p>花费 ' + price(type, 2) + ' 金币升到 3 级，选择一个专精。出售后可重新培养。</p>')
  picks(
    ui,
    paths[type].map(([name, body], idx) => [
      name,
      body,
      glyph(['ice', 'fire', 'bolt', 'bow', 'bow', 'ice', 'fire', 'bolt'][type]),
      () => act('upgrade', { slot, branch: idx + 1 }),
    ]),
  )
}
export const currentWave = (s, map) => map.waves[s.wave - (s.phase === 'ready' ? 0 : 1)]
export function report(ui, s, map, act) {
  const { title, add, button, close } = ui
  const wave = currentWave(s, map)
  const counts = countTypes(s.buildings)
  title.textContent = map.name + ' · 战报'
  if (map.condition) {
    const [label, desc] = fieldRules[map.condition]
    add('<p class="field-rule"><b>' + label + '</b>　' + desc + '</p>')
  }
  add(
    '<div class="ribbon">' +
      wave.name +
      '<span>击杀 ' +
      s.kills +
      '　·　完守 ' +
      s.perfect +
      '　·　悬赏 ' +
      s.contracts +
      '/3</span></div>',
  )
  add(
    '<p>' +
      threats[wave.trait] +
      '</p><div class="troops">' +
      wave.counts
        .map((num, i) => (num ? '<span>' + enemies[i].name + ' × ' + num + '</span>' : ''))
        .join('') +
      '</div>',
  )
  for (const [i, amount] of wave.counts.entries())
    if (amount && enemies[i].tip)
      add('<small class="scout"><b>' + enemies[i].name + '</b>　' + enemies[i].tip + '</small>')
  add('<p>每波可在开战前接取悬赏。敌人生命 +22%、移速 +12%，无人漏过才可获得额外金币。</p>')
  if (s.phase === 'ready' && !s.draft.length) {
    add('<div class="ribbon">战前补给 <span>' + s.gold + ' 金币 · 每波限一次</span></div>')
    if (s.supply) add('<p>已购入　' + supplies[s.supply].label + '</p>')
    else {
      const shelf = document.createElement('div')
      shelf.className = 'shelf'
      for (const [id, item] of Object.entries(supplies)) {
        const b = document.createElement('button')
        const full =
          id === 'repair'
            ? s.hp === map.hp || !s.repairs
            : id === 'mana'
              ? !s.cooldown && s.energy === 100
              : false
        b.disabled = full || s.gold < item.cost
        b.innerHTML =
          '<span>' +
          item.label +
          '<small>' +
          item.effect +
          (id === 'repair' ? ' · 剩 ' + s.repairs + ' 次' : '') +
          '</small></span><b>' +
          item.cost +
          ' 金</b>'
        b.onclick = () => act('supply', { wave: s.wave, id })
        shelf.append(b)
      }
      ui.content.append(shelf)
    }
  }
  if (s.supply === 'banner' && s.phase === 'battle') add('<p>决战号角生效中，全体守卫伤害提高 25%。</p>')
  add(
    '<div class="ribbon">守卫羁绊 <span>同职业 3 名生效</span></div><div class="lineup">' +
      towers
        .map(
          (t, i) =>
            '<div class="' +
            (counts[i] >= 3 ? 'on' : '') +
            '">' +
            t.name +
            ' ' +
            counts[i] +
            '/3<small>' +
            bonds[i] +
            '</small></div>',
        )
        .join('') +
      '</div>',
  )
  add(
    '<div class="ribbon">' +
      map.biome +
      '<span>地形加成</span></div><div class="troops">' +
      [...new Set(map.posts.filter(Boolean))]
        .map((key) => {
          const [name, text, color] = posts[key]
          return '<span style="color:' + color + '">' + name + ' · ' + text + '</span>'
        })
        .join('') +
      '</div>',
  )
  add(
    '<div class="ribbon">双职业配合 <span>各 1 名生效</span></div><div class="lineup">' +
      pairs
        .map(
          ([name, effect], i) =>
            '<div class="' +
            (paired(counts, i) ? 'on' : '') +
            '">' +
            name +
            '<small>' +
            effect +
            '</small></div>',
        )
        .join('') +
      '</div>',
  )
  add(
    '<p>全军练兵 ' +
      s.drills +
      ' 阶 · 伤害 +' +
      s.drills * 12 +
      '% · 射程 +' +
      s.drills * 4 +
      '。每个奇数波结束后' +
      (s.loot ? '选择战利品' : '自动练兵') +
      '，可在设置中切换。</p>',
  )
  if (s.relics.length)
    add(
      '<div class="ribbon">战利品</div><div class="lineup">' +
        s.relics
          .map((id) => '<div class="on">' + relics[id][0] + '<small>' + relics[id][1] + '</small></div>')
          .join('') +
        '</div>',
    )
  add('<p>通关得 1 星，耐久至少 20、完成 3 次悬赏各加 1 星。</p>')
  button('返回战场', close, 'primary')
}

export function result(ui, s, map, mode, replay, travel) {
  const { title, add, button, close } = ui
  const won = s.phase === 'won'
  const next = missions[map.index + 1]
  title.textContent = won
    ? next?.region !== map.region
      ? regions[map.region] + ' · 凯旋'
      : '守住了' + map.name
    : '晶塔已陷落'
  add('<div class="trophy">' + stars(starsFor(s)) + '<strong>' + scoreFor(s) + ' 分</strong></div>')
  add(
    '<div class="lineup">' +
      [
        ['波次', s.wave + ' / ' + map.waves.length],
        ['耐久', s.hp + ' / 30'],
        ['击杀', s.kills],
        ['消灭领主', s.bossKills],
        ['完美防守', s.perfect],
        ['悬赏完成', s.contracts],
      ]
        .map(([name, v]) => '<div>' + name + '　<b>' + v + '</b></div>')
        .join('') +
      '</div>',
  )
  const top = s.tally.reduce((a, v, i) => (v && v[0] > (s.tally[a]?.[0] || 0) ? i : a), -1)
  if (top >= 0) {
    const [type, , branch] = s.buildings[top]
    add(
      '<p><b>最佳守卫　' +
        (paths[type][branch - 1]?.[0] || towers[type].name) +
        '</b>　造成 ' +
        s.tally[top][0] +
        ' 伤害，击杀 ' +
        s.tally[top][1] +
        ' 只。</p>',
    )
  }
  if (!won) add('<p><b>再战建议</b>　' + threats[currentWave(s, map).trait] + '</p>')
  else
    add(
      '<p>★ 通关　' +
        (s.hp >= 20 ? '★' : '☆') +
        ' 保留 20 耐久　' +
        (s.contracts >= 3 ? '★' : '☆') +
        ' 完成 3 次悬赏</p>',
    )
  if (map.condition === 'cargo') add('<p>本场共截获 <b>' + s.cargoGold + '</b> 金币。</p>')
  if (won && next)
    button(
      (next.region === map.region ? '下一章 · ' : '前往' + regions[next.region] + ' · ') + next.name,
      () => travel(next, false),
      'primary',
    )
  else if (won && !s.heroic) button('挑战精英 · ' + map.name, () => travel(map, true), 'primary')
  button('再战一局', replay, won ? '' : 'primary')
  if (mode === 'solo') button('返回战役', () => travel())
  button('查看战场', close)
}
