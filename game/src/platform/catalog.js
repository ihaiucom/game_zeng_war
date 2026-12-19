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
]
export const gameById = (id) => games.find((game) => game.id === id)
export function gameUrl(game, options = {}) {
  const params = new URLSearchParams()
  if (options.renderer === 'webgl') params.set('renderer', 'webgl')
  if (/^\d{6}$/.test(options.room)) params.set('room', options.room)
  if (options.recover) params.set('resume', '1')
  if (options.team) params.set('team', '1')
  return './' + game.page + (params.size ? '?' + params : '')
}
