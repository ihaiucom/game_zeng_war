import {
  roles,
  stages,
  rageTime,
  spells,
  elements,
  HZ,
  attributes,
  ultimateRank,
  ultimateCD,
  ultimates,
  equipment,
  recommended,
  spellCost,
  cooldown,
} from './rules.js'
import { art, spellArt, quick, shop, training, route } from './panels.js'
export const $ = (id) => document.getElementById(id)
const img = (h) => '<img alt="" src="./assets/icon' + roles[h.role].icon + '.webp?pack=5">'
const meter = (p, key = '') =>
  '<div class="meter ' + key + '"><i style="width:' + Math.round(p * 100) + '%"></i></div>'
const tone = (id) => elements[id[0]][1]
const selected = (b) => (b ? 'chosen' : '')
const roman = ['I', 'II', 'III', 'IV', 'V']
const desktop = () => document.documentElement.dataset.controls === 'desktop'
const keys = ['Q', 'W', 'E', 'F', 'R']
const keyAt = (i) => (desktop() ? keys[i] : ['Ⅰ', 'Ⅱ', 'Ⅲ', '闪避', '终极技'][i])
const desc = (id, h, i) => {
  const s = spells[id]
  const cd = cooldown({ ...h, deck: h.deck.map((v, j) => (j === i ? id : v)) }, i)
  return `<div class="desc">${spellArt(id)}<div><b style="color:${tone(id)}">${s.name}　Lv.${h.ranks[i]}</b>　${spellCost(h, id)} 法力 · ${+(cd / HZ).toFixed(2)} 秒<p>${s.text}</p></div></div>`
}
const spellsList = (h) => h.deck.map((id, i) => desc(id, h, i)).join('') + signature(h)
const signature = (h) =>
  `<div class="desc">${art(42 + h.role)}<div><b class="gold">${ultimates[h.role].name}　${ultimateRank(h) ? 'Lv.' + ultimateRank(h) : 'Lv.3 解锁'}</b><p>${ultimates[h.role].text}</p></div></div>`
const recipeName = (id) => elements[id[0]][0] + elements[id[1]][0]
export const done = (w) => w.phase === 'won' || w.phase === 'lost'
export function camp(w, h) {
  const canSet = !w.stage && h === w.heroes.find((u) => u.online)
  const group = w.heroes.filter((u) => u.online)
  const prepared = group.filter((u) => u.ready).length
  $('camp').innerHTML =
    '<div class="row"><b>战备营地　<span class="gold">Lv. ' +
    h.level +
    '</span></b><button class="mode route" data-open="route">远征路线　' +
    (w.stage + 1) +
    ' / 5 ›</button><span class="row"><span class="gold">◈ ' +
    h.gold +
    ' 金币</span><button class="mode" data-act="difficulty" ' +
    (canSet ? '' : 'disabled') +
    '>' +
    (w.hard ? '挑战' : '普通') +
    (canSet ? ' ⇄' : '') +
    '</button></span></div>' +
    '<div class="jobs">' +
    roles
      .map(
        (r, i) =>
          '<button data-role="' +
          i +
          '" class="role ' +
          selected(h.role === i) +
          '">' +
          img({ role: i }) +
          '<div><b>' +
          r.name +
          '</b><small>' +
          r.job +
          '</small></div></button>',
      )
      .join('') +
    '</div>' +
    '<div class="actions"><div class="deck">' +
    h.deck
      .map(
        (id, i) =>
          '<button data-slot="' +
          i +
          '" style="--tone:' +
          tone(id) +
          '">' +
          spellArt(id) +
          spells[id].name +
          '</button>',
      )
      .join('') +
    '</div><button data-open="book">法术书</button><button data-open="training" class="' +
    (h.points ? 'gain' : '') +
    '">加点' +
    (h.points ? ' +' + h.points : '') +
    '</button><button data-open="shop" class="alt">装备商店</button>' +
    '<button data-act="start" class="primary">' +
    (w.team ? (h.ready ? '取消准备' : '准备') + ' ' + prepared + '/' + group.length : '进入遗迹　›') +
    '</button></div>'
}
function buildSkills(h) {
  $('skills').innerHTML =
    [...h.deck, 'dash', 'ultimate']
      .map((id, i) => {
        const name = i === 3 ? '闪避' : i === 4 ? ultimates[h.role].name : spells[id].name
        return `<div class="skill s${i}" style="--tone:${i === 3 ? '#63e7ef' : i === 4 ? '#ffe18c' : tone(id)}">
    <button aria-label="${name}" data-cast="${i}" class="ability">
      ${i === 3 ? art(15) : i === 4 ? art(42 + h.role) : spellArt(id)}<i class="sweep"></i><em></em>
      <small>${keys[i]}</small><span>${name}</span><b class="pips"></b>
    </button>
   </div>`
      })
      .join('') +
    `<button class="ability strike" data-attack aria-label="普攻">${art(16)}<small>F</small><span>普攻</span></button>`
}
function update(id, html) {
  const el = $(id)
  if (el.last !== html) {
    el.innerHTML = html
    el.last = html
  }
}
export function hud(w, seat, changed) {
  const h = w.heroes[seat - 1],
    stage = stages[w.stage],
    boss = w.enemies.find((e) => e.boss && e.hp > 0)
  const ready = w.phase === 'ready'
  const bossPhase = boss?.rage
    ? '领主狂暴'
    : boss
      ? '狂暴倒计时 ' + Math.max(0, rageTime(w) - Math.floor((boss.elapsed || 0) / HZ)) + 's'
      : '领主战'
  $('identity').hidden = !ready
  $('status').hidden = ready || desktop()
  $('camp').hidden = !ready
  $('play').hidden = w.phase !== 'battle'
  update(
    'mission',
    '<small>遗迹 ' +
      roman[w.stage] +
      ' / V　·　' +
      (ready ? '战备营地' : w.wave === 4 ? bossPhase : '第 ' + w.wave + ' / 3 批') +
      '</small><b>' +
      (boss ? stage.boss : stage.name) +
      '</b>' +
      (boss ? meter(boss.hp / boss.max) : '') +
      '<em>' +
      (ready
        ? stage.land + ' · ' + stage.hint
        : boss
          ? boss.hp + ' / ' + boss.max + ' · ' + stage.warning
          : '击破 ' +
            w.kills +
            '　·　' +
            (w.next ? '下一批即将抵达' : '场上 ' + w.enemies.filter((e) => e.hp > 0).length)) +
      '</em>',
  )
  if (ready) {
    camp(w, h)
    update('party', '')
    update('warning', '')
    return
  }
  update(
    'status',
    img(h) +
      '<div><span>' +
      h.hp +
      ' / ' +
      h.max +
      '</span>' +
      roles[h.role].name +
      ' ' +
      'Lv.' +
      h.level +
      meter(h.hp / h.max) +
      meter(h.mp / h.capacity, 'mp') +
      '</div>',
  )
  update(
    'party',
    w.heroes
      .filter((u) => u !== h)
      .map(
        (u) =>
          '<div title="' +
          roles[u.role].name +
          (u.online ? ' · 玩家' : ' · 伙伴') +
          '">' +
          img(u) +
          meter(u.hp / u.max) +
          '</div>',
      )
      .join(''),
  )
  $('warning').classList.toggle('hint', !!h.hp && !w.zones.length)
  update(
    'warning',
    !h.hp
      ? '倒地 · 等待救援 ' + Math.round((h.rescue * 100) / 36) + '%'
      : w.zones.length
        ? '⚠ ' +
          (w.zones[0].cross
            ? '十字雷击 · 向斜角闪避'
            : w.stage === 0
              ? '震地 · 离开首领脚下'
              : w.zones.length > 1
                ? '连环落火 · 分散走位'
                : '离开红圈或打断施法')
        : w.heroes.some((u) => !u.hp)
          ? '靠近 ✚ 持续 1.8 秒救援'
          : w.wave === 1 && w.enemies.length >= 6 + w.stage * 2 && !w.next
            ? stage.land + ' · ' + stage.hint
            : '',
  )
  if (changed) buildSkills(h)
  update('market', '<b>◈ ' + h.gold + '</b><span>商店</span>')
  const item = recommended(h),
    shortcut = $('quick')
  const purchase = quick(h)
  if (desktop()) {
    const a = attributes(h)
    update(
      'deskHero',
      `<figure>${img(h)}<b>${h.level}</b></figure><div><b>${roles[h.role].name}</b><span>攻击 ${Math.round(roles[h.role].atk * a.basic)}</span><span>法强 ${Math.round(a.power * 100)}%</span></div>`,
    )
    update(
      'vitals',
      `<div>${meter(h.hp / h.max)}<b>${h.hp} / ${h.max}</b></div><div>${meter(h.mp / h.capacity, 'mp')}<b>${Math.floor(h.mp)} / ${h.capacity}</b></div>`,
    )
    update(
      'equipment',
      h.slots
        .map((id, i) =>
          id < 0
            ? `<button data-open="shop" aria-label="空装备槽 ${i + 1}"></button>`
            : `<button data-inspect="${id}" title="${equipment[id][1][h.gear[id] - 1]}" aria-label="查看${equipment[id][1][h.gear[id] - 1]}">${art(18 + 3 * id + h.gear[id] - 1)}</button>`,
        )
        .join(''),
    )
  }
  shortcut.hidden = !purchase
  if (purchase) {
    update('quick', purchase)
    shortcut.title = '快捷购买 ' + shortcut.textContent
    shortcut.dataset.item = item
    shortcut.dataset.tier = h.gear[item]
  }
  for (const [i, btn] of [...$('skills').querySelectorAll('[data-cast]')].entries()) {
    const cd = i === 4 ? h.ult : i === 3 ? h.dash : h.cd[i]
    const max = i === 4 ? ultimateCD(h) : i === 3 ? attributes(h).dash : cooldown(h, i)
    btn.querySelector('.sweep').style.setProperty('--cd', Math.min(360, (360 * cd) / max) + 'deg')
    if (i === 4) {
      btn.classList.toggle('locked', !ultimateRank(h))
      btn.title = ultimates[h.role].text + ' 3 级解锁，5 级强化。'
    }
    btn.querySelector('em').textContent =
      i === 4 && !ultimateRank(h)
        ? 'Lv.3'
        : cd
          ? (cd / HZ).toFixed(1)
          : i < 3 && spellCost(h, h.deck[i]) > h.mp
            ? '缺蓝'
            : ''
    if (i < 3) {
      const pips = btn.querySelector('.pips')
      if (pips.dataset.n !== String(h.ranks[i])) {
        pips.dataset.n = h.ranks[i]
        pips.innerHTML = Array.from(
          { length: 5 },
          (_, j) => '<i class="' + (j < h.ranks[i] ? 'on' : '') + '"></i>',
        ).join('')
        btn.title = spells[h.deck[i]].name + ' Lv.' + h.ranks[i] + ' · ' + spells[h.deck[i]].text
      }
    }
  }
}
function book(h, { slot, pair }) {
  const partial = pair.length === 1
  return (
    '<div class="rowbuttons spellslots">' +
    h.deck
      .map(
        (id, i) =>
          '<button class="' +
          selected(i === slot) +
          '" data-slot="' +
          i +
          '">' +
          spellArt(id) +
          keyAt(i) +
          ' · ' +
          spells[id].name +
          '</button>',
      )
      .join('') +
    '</div><p>选择技能位，再连点两枚元素。可以重复，也可以直接点配方。</p><div class="rowbuttons">' +
    elements
      .map(
        ([name, color, glyph], i) =>
          '<button class="' +
          selected(pair.includes(String(i))) +
          '" data-element="' +
          i +
          '" style="color:' +
          color +
          '">' +
          glyph +
          ' ' +
          name +
          '</button>',
      )
      .join('') +
    '</div>' +
    (partial
      ? '<div class="desc">' + elements[pair][0] + ' ＋ ？<p>再选一枚元素</p></div>'
      : desc(pair, h, slot)) +
    '<button class="wide primary" data-act="equip" ' +
    (partial ? 'disabled' : '') +
    '>装备到 ' +
    keyAt(slot) +
    (partial ? '' : '　·　' + recipeName(pair) + ' / ' + spells[pair].name) +
    '</button>' +
    '<div id="recipes">' +
    Object.keys(spells)
      .sort()
      .map(
        (id) =>
          '<button data-recipe="' +
          id +
          '" class="' +
          selected(id === pair) +
          '">' +
          spellArt(id) +
          '<span><small style="color:' +
          tone(id) +
          '">' +
          recipeName(id) +
          '</small>' +
          spells[id].name +
          '</span></button>',
      )
      .join('') +
    '</div>' +
    signature(h)
  )
}
function party(w, team) {
  if (!w.team) {
    const code = new URLSearchParams(location.search).get('room')
    const ticket = team.recent()
    return (
      '<p>一起守护遗迹，空位由伙伴补齐。组队使用独立进度。</p><button class="wide primary" data-act="create">创建队伍</button>' +
      '<div class="rowbuttons"><input id="code" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="6 位房间号" value="' +
      (/^\d{6}$/.test(code) ? code : '') +
      '"><button data-act="join">加入</button></div>' +
      (ticket ? '<button class="wide alt" data-act="recover">重连 ' + ticket.code + '</button>' : '') +
      '<p id="message"></p>'
    )
  }
  return (
    '<p>房间 <b class="gold">' +
    team.ticket.code +
    '</b>　队友在大厅进入元素远征，输入房间号即可加入。</p>' +
    w.heroes
      .map(
        (h) =>
          '<div class="item"><b>P' +
          h.seat +
          '</b>' +
          roles[h.role].name +
          (team.seat === h.seat ? ' · 你' : '') +
          '　' +
          (h.online ? (h.ready ? '已准备' : '在线') : h.claimed ? '离线 · 伙伴接管' : '伙伴补位') +
          '</div>',
      )
      .join('') +
    '<button class="wide primary" data-act="invite">复制邀请链接</button><p id="message"></p><button class="wide" data-act="leave">释放席位 · 返回单人</button>'
  )
}
function results(w, seat) {
  const leader = w.heroes.find((u) => u.online)?.seat === seat
  const stage = stages[w.stage]
  const hint = w.wave === 4 ? stage.warning : stage.hint
  return (
    '<p>' +
    stages[w.stage].name +
    '　·　' +
    (w.hard ? '挑战' : '普通') +
    '　·　队伍击破 ' +
    w.kills +
    '　·　' +
    Math.floor(w.clock / HZ) +
    ' 秒</p><table><thead><tr><th>英雄</th><th>伤害</th><th>治疗</th><th>救援</th></tr></thead><tbody>' +
    w.heroes
      .map(
        (h) =>
          '<tr class="' +
          (seat === h.seat ? 'gold' : '') +
          '"><td>' +
          roles[h.role].name +
          (seat === h.seat ? ' · 你' : '') +
          '</td><td>' +
          h.damage +
          '</td><td>' +
          h.healing +
          '</td><td>' +
          h.saves +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table>' +
    '<p>英雄 Lv.' +
    w.heroes[seat - 1].level +
    '　·　技能 ' +
    w.heroes[seat - 1].ranks.join(' / ') +
    (w.phase === 'won' ? '　·　末关奖励 +1 级、+1 技能点' : '') +
    '</p><div class="loadout final">' +
    w.heroes[seat - 1].slots
      .map((i) => (i < 0 ? '<span>−</span>' : art(18 + 3 * i + w.heroes[seat - 1].gear[i] - 1)))
      .join('') +
    '</div>' +
    (w.canRetry ? '<p>' + hint + '。重试会恢复本关出战时的装备与金币。</p>' : '') +
    (w.canRetry && leader
      ? '<button class="primary wide" data-act="retry">重试本关 · 返回战备营地</button>'
      : '') +
    (!leader ? '<p>等待队长选择下一步</p>' : '') +
    '<div class="rowbuttons"><button data-act="hall">回大厅</button>' +
    (w.team ? '<button data-act="leave">离队</button>' : '') +
    (leader
      ? w.canRetry
        ? '<button data-act="restart">从头再战</button>'
        : '<button data-act="restart" class="primary">再战一局</button>'
      : '') +
    '</div>'
  )
}
export function dialog(w, seat, ui, team, sound, backend) {
  const name = ui.open,
    h = w.heroes[seat - 1]
  const modal = $('panel')
  const title = {
    menu: w.team ? '队伍远征' : w.phase === 'battle' ? '战斗暂停' : '远征指南',
    party: '组队远征',
    book: '元素法术书',
    shop: '装备商店',
    training: '技能成长',
    route: '远征路线',
    result: w.phase === 'won' ? '遗迹已净化' : '全队倒下了',
    reset: '重新开始？',
    connecting: '连接远征队伍…',
  }[name]
  if (!title) {
    modal.close()
    return
  }
  let body = ''
  if (name === 'book') body = book(h, ui)
  if (name === 'shop') body = shop(h, ui)
  if (name === 'training' && w.phase === 'ready') body = training(h) + signature(h)
  if (name === 'route') body = route(w)
  if (name === 'result') body = results(w, seat)
  if (name === 'party') body = party(w, team)
  if (name === 'connecting')
    body = '<p>正在同步英雄和战场进度。</p><button class="wide" data-act="leave">取消并回到单人</button>'
  if (name === 'reset')
    body =
      '<p>将清空本局单人进度和装备。</p><div class="rowbuttons"><button data-act="close">取消</button><button class="primary" data-act="restart">确认重开</button></div>'
  if (name === 'menu')
    body =
      '<small>' +
      backend +
      '　·　' +
      (w.team ? '组队时战斗持续进行' : '已启用本机自动存档') +
      '</small>' +
      '<div class="rowbuttons inputChoice">' +
      [
        ['auto', '自动'],
        ['desktop', '桌面键鼠'],
        ['touch', '手机触控'],
      ]
        .map(
          ([id, label]) =>
            '<button data-controls="' +
            id +
            '" class="' +
            selected(ui.controls === id) +
            '">' +
            label +
            '</button>',
        )
        .join('') +
      '</div>' +
      '<p>' +
      (desktop()
        ? '右键移动或追击，按住右键持续移动。A 后左键攻击移动，S 停止。按住 Q / W / E 瞄准，松开施法，右键取消。R 终极技，F 向鼠标闪避，B 商店。'
        : '左下滑动移动，长按普攻追击。轻点技能自动选敌，拖动瞄准，拉远取消。') +
      '</p><p>每关击破三批守军和领主，全队升 1 级并获得 1 技能点。仅战备营地可加点。3 级解锁终极技，5 级强化。靠近倒地队友 1.8 秒可救援。</p>' +
      '<div class="rowbuttons"><button data-act="close" class="primary">继续</button><button data-act="hall">回大厅</button>' +
      (w.team ? '<button data-open="party">队伍</button>' : '<button data-open="reset">重开</button>') +
      '</div><div class="rowbuttons"><button data-open="route">远征路线</button>' +
      (w.phase === 'ready' ? '<button data-open="training">技能成长</button>' : '') +
      '<button data-open="shop">装备商店</button></div><button class="wide alt" data-act="camera">战斗镜头　' +
      (ui.near ? '近景跟随　⇄　切至全景' : '全景固定　⇄　切至近景') +
      '</button><div id="mix"></div>' +
      spellsList(h)
  modal.classList.toggle('store', name === 'shop')
  const scroll = modal.querySelector('.paths')?.scrollTop || 0
  modal.innerHTML =
    '<div class="row"><h2>' +
    title +
    '</h2>' +
    (name === 'shop'
      ? '<b class="gold">◈ ' +
        h.gold +
        ' 金币</b><span class="muted">' +
        (w.team && w.phase === 'battle' ? '战斗进行中' : '同路线原槽升级') +
        '</span>'
      : '') +
    (['result', 'connecting'].includes(name)
      ? ''
      : '<button class="close" aria-label="关闭" data-act="close">×</button>') +
    '</div>' +
    body
  if (name === 'shop') modal.querySelector('.paths').scrollTop = scroll
  if (name === 'menu') sound.settings($('mix'))
  if (!modal.open) modal.showModal()
}
