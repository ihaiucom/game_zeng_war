// Metadata only. The lobby must never import a battle, renderer, or model manifest.
export const games = [
  {
    id: 'frost',
    title: '霜环守望',
    page: 'frost.html',
    entry: 'src/main.js',
    style: 'style.css',
    cover: 'frost.webp',
    genre: '策略塔防',
    detail: '9 章 · 108 波',
    tagline: '集结八职业守卫，抵御四路军团，守住山谷中的晶塔。',
    key: 'frostwatch',
  },
  {
    id: 'torch',
    title: '携炬远征',
    page: 'torch/index.html',
    entry: 'campaign.js',
    style: 'style.css',
    cover: 'torch.webp',
    genre: '单人自走棋',
    detail: '四大阵营 · 三章三十层',
    tagline: '选定持炬者，招募四族英雄。沿分岔路线进军，攻破烬铁要塞。',
    key: 'torch',
    soloOnly: true,
    standalone: true,
  },
  {
    id: 'elements',
    title: '元素远征',
    page: 'elements.html',
    entry: 'src/elements/client.js',
    style: 'elements.css',
    cover: 'elements.webp',
    genre: '协作冒险',
    detail: '5 座遗迹 · 15 种法术',
    tagline: '操控英雄，融合元素，与伙伴迎战五位遗迹领主。',
    key: 'elements',
    bundles: { mobile: 'elementssd.bin', desktop: 'elementshd.bin' },
  },
  {
    id: 'chess',
    title: '星盘对决',
    page: 'chess.html',
    entry: 'src/chess/chess.js',
    style: 'chess.css',
    cover: 'chess.webp',
    genre: '自走棋',
    detail: '四席对战 · 20 种棋子',
    tagline: '招募棋子，合成三星，靠阵型与羁绊赢下最后一战。',
    key: 'chess',
    versus: true,
    bundles: { mobile: 'chesssd.bin', desktop: 'chesshd.bin' },
  },
]
export const gameById = (id) => games.find((game) => game.id === id)
export function gameUrl(game, options = {}) {
  const params = new URLSearchParams()
  if (options.renderer === 'webgl') params.set('renderer', 'webgl')
  if (game.standalone) params.set('lobby', '1')
  if (!game.soloOnly) {
    if (/^\d{6}$/.test(options.room)) params.set('room', options.room)
    if (options.recover) params.set('resume', '1')
    if (options.team) params.set('team', '1')
  }
  return './' + game.page + (params.size ? '?' + params : '')
}
