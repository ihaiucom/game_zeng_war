import { games, gameUrl } from './platform/catalog.js'

const $ = (id) => document.getElementById(id)
const solo = document.documentElement.hasAttribute('data-solo')
const search = new URLSearchParams(location.search)
function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}
$('network').textContent = solo ? '单人模式' : '单人 / 多人'
$('explain').textContent = solo
  ? '当前为静态网页版，支持单人游玩。组队需要打开由游戏服务器提供的同一地址。'
  : '进入地图后创建房间，与队友分享房间码或链接。断线或返回大厅会保留席位 10 分钟，全员离线时战斗暂停。'
$('guide').onclick = () => document.querySelector('dialog').showModal()
$('light').checked = search.get('renderer') === 'webgl' || !!read('arena.light')
$('light').onchange = () => {
  try {
    localStorage.setItem('arena.light', JSON.stringify($('light').checked))
  } catch {}
  render()
}
function opts(extra = {}) {
  return { ...extra, renderer: $('light').checked ? 'webgl' : undefined }
}
function render() {
  $('games').replaceChildren()
  for (const g of games) {
    const article = document.createElement('article')
    article.dataset.game = g.id
    const ticket = !solo && read(g.key + '.team.v1')
    const reconnect = ticket?.kind === 'resume' && /^\d{6}$/.test(ticket.code)
    const last = read(g.key + '.progress')
    const progress = last?.text
    article.innerHTML =
      '<img alt="" src="./covers/' +
      g.cover +
      '"><span class="genre">' +
      g.genre +
      '</span>' +
      '<div class="info"><small>' +
      g.detail +
      '</small><h2>' +
      g.title +
      '</h2><p>' +
      g.tagline +
      '</p>' +
      '<span class="progress"></span><div class="links"></div></div>'
    const links = article.querySelector('.links')
    article.querySelector('.progress').textContent = progress || ''
    function link(text, params, cls) {
      const a = document.createElement('a')
      a.href = gameUrl(g, opts(params))
      a.className = cls
      a.textContent = text
      a.setAttribute('aria-label', text + ' · ' + g.title)
      links.append(a)
    }
    link(g.standalone && last?.active ? '继续远征' : '进入战场', {}, 'go')
    if (!solo && !g.soloOnly)
      link(
        reconnect ? '重连 ' + ticket.code : g.versus ? '对战' : '组队',
        reconnect ? { recover: true } : { team: true },
        'party'
      )
    $('games').append(article)
  }
}
if (!solo && /^\d{6}$/.test(search.get('room'))) {
  // Preserve invitations sent by the standalone game.
  location.replace(
    gameUrl(games.find((g) => g.id === search.get('game')) || games[0], opts({ room: search.get('room') }))
  )
} else {
  render()
  addEventListener('pageshow', (e) => {
    if (e.persisted) render()
  })
  addEventListener('storage', render)
}
