import { roles, stages, spells, elements, cost, equipment, HZ, attributes } from './rules.js'
export const $ = (id) => document.getElementById(id)
const img = (h) => '<img alt="" src="./assets/icon' + roles[h.role].icon + '.webp?pack=5">'
const meter = (p, key = '') =>
  '<div class="meter ' + key + '"><i style="width:' + Math.round(p * 100) + '%"></i></div>'
const tone = (id) => elements[id[0]][1]
const selected = (b) => (b ? 'chosen' : '')
const roman = ['I', 'II', 'III', 'IV', 'V']
const keys = ['Q', 'E', 'R', '空格']
const desc = (id) =>
  '<div class="desc"><b style="color:' +
  tone(id) +
  '">' +
  spells[id].glyph +
  ' ' +
  spells[id].name +
  '</b>　' +
  spells[id].mana +
  ' 法力 · ' +
  spells[id].cd / HZ +
  ' 秒<p>' +
  spells[id].text +
  '</p></div>'
const spellsList = (h) => h.deck.map(desc).join('')
const recipeName = (id) => elements[id[0]][0] + elements[id[1]][0]
export const done = (w) => w.phase === 'won' || w.phase === 'lost'
export function camp(w, h) {
  const canSet = !w.stage && h === w.heroes.find((u) => u.online)
  const group = w.heroes.filter((u) => u.online)
  const prepared = group.filter((u) => u.ready).length
  $('camp').innerHTML =
    '<div class="row"><b>选择职业　<span class="gold">Lv. ' +
    h.level +
    '</span></b><span class="muted">点击法术可更换配方 · 每关结束后补给</span><span class="row"><span class="gold">◈ ' +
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
          spells[id].glyph +
          ' ' +
          spells[id].name +
          '</button>',
      )
      .join('') +
    '</div><button data-open="book">法术书</button><button data-open="shop" class="alt">装备铺</button>' +
    '<button data-act="start" class="primary">' +
    (w.team ? (h.ready ? '取消准备' : '准备') + ' ' + prepared + '/' + group.length : '进入遗迹　›') +
    '</button></div>'
}
function buildSkills(h) {
  $('skills').innerHTML = [...h.deck, 'dash']
    .map((id, i) => {
      const skill = i === 3 ? { glyph: '➹', name: '闪避' } : spells[id]
      return (
        '<button aria-label="' +
        skill.name +
        '" data-cast="' +
        i +
        '" class="ability ' +
        (i === 3 ? 'dash' : '') +
        '" style="--tone:' +
        (i === 3 ? '#88f3df' : tone(id)) +
        '"><small>' +
        keys[i] +
        '</small><b>' +
        skill.glyph +
        '</b><span>' +
        skill.name +
        '</span><i></i><em></em></button>'
      )
    })
    .join('')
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
  $('identity').hidden = !ready
  $('status').hidden = ready
  $('camp').hidden = !ready
  $('play').hidden = w.phase !== 'battle'
  update(
    'mission',
    '<small>遗迹 ' +
      roman[w.stage] +
      ' / V　·　' +
      (ready ? '整备营地' : w.wave === 4 ? '领主战' : '第 ' + w.wave + ' / 3 批') +
      '</small><b>' +
      (boss ? stage.boss : stage.name) +
      '</b>' +
      (boss ? meter(boss.hp / boss.max) : '') +
      '<em>' +
      (ready
        ? stage.boss + ' · ' + stage.warning
        : boss
          ? boss.hp + ' / ' + boss.max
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
          : w.stage === 0 && w.clock < 105
            ? '点击敌人锁定追击 · 点地面移动'
            : '',
  )
  if (changed) buildSkills(h)
  for (const [i, btn] of [...$('skills').children].entries()) {
    const cd = i === 3 ? h.dash : h.cd[i],
      spell = spells[h.deck[i]]
    btn.querySelector('i').style.height = (100 * cd) / (spell?.cd ?? 64) + '%'
    btn.querySelector('em').textContent = cd
      ? (cd / HZ).toFixed(1)
      : spell && spell.mana > h.mp
        ? '缺蓝'
        : ''
  }
}
function book(h, { slot, pair }) {
  const partial = pair.length === 1
  return (
    '<div class="rowbuttons">' +
    h.deck
      .map(
        (id, i) =>
          '<button class="' +
          selected(i === slot) +
          '" data-slot="' +
          i +
          '">' +
          keys[i] +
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
      : desc(pair)) +
    '<button class="wide primary" data-act="equip" ' +
    (partial ? 'disabled' : '') +
    '>装备到 ' +
    keys[slot] +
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
          '"><small style="color:' +
          tone(id) +
          '">' +
          recipeName(id) +
          '</small>' +
          spells[id].name +
          '</button>',
      )
      .join('') +
    '</div>'
  )
}
function shop(h) {
  const a = attributes(h)
  return (
    '<p>金币 <b class="gold">' +
    h.gold +
    '</b>　装备保留至本局结束，最高 3 阶。</p>' +
    equipment
      .map(([name, effect, icon], i) => {
        const n = h.gear[i],
          price = cost(n)
        return (
          '<div class="item"><strong>' +
          icon +
          '</strong><div><b>' +
          name +
          '　' +
          n +
          ' 阶</b><small>' +
          effect +
          '</small></div><button data-item="' +
          i +
          '" ' +
          (n === 3 || price > h.gold ? 'disabled' : 'class="alt"') +
          '>' +
          (n === 3 ? '已满' : '◈ ' + price) +
          '</button></div>'
        )
      })
      .join('') +
    '<p>生命 ' +
    h.max +
    '　法力 ' +
    h.capacity +
    '　回蓝 ' +
    a.regen +
    '/秒　普攻 ' +
    Math.round(roles[h.role].atk * a.power) +
    '</p><button class="wide primary" data-act="close">完成整备</button>'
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
    '<div class="rowbuttons"><button data-act="hall">回大厅</button>' +
    (w.team ? '<button data-act="leave">离队</button>' : '') +
    '<button data-act="restart" class="primary">再战一局</button></div>'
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
    shop: '装备铺',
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
  if (name === 'shop') body = shop(h)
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
      '<p>击破三批守军，挑战遗迹领主。全队倒地即失败。靠近倒地伙伴 1.8 秒可以救起。</p><p>点地面或用摇杆、WASD 移动。自动普攻，点敌人锁定追击。点技能或按 Q / E / R 施法，空格闪避红区。</p>' +
      '<div class="rowbuttons"><button data-act="close" class="primary">继续</button><button data-act="hall">回大厅</button>' +
      (w.team ? '<button data-open="party">队伍</button>' : '<button data-open="reset">重开</button>') +
      '</div><button class="wide alt" data-act="camera">战斗镜头　' +
      (ui.near ? '近景跟随　⇄　切至全景' : '全景固定　⇄　切至近景') +
      '</button><div id="mix"></div>' +
      spellsList(h)
  modal.innerHTML =
    '<div class="row"><h2>' +
    title +
    '</h2>' +
    (['result', 'connecting'].includes(name)
      ? ''
      : '<button class="close" aria-label="关闭" data-act="close">×</button>') +
    '</div>' +
    body
  if (name === 'menu') sound.settings($('mix'))
  if (!modal.open) modal.showModal()
}
