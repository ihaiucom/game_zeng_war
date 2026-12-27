// Small etched symbols share the same cut lines in the shop, roster and atlas.
const paths = {
  王庭: 'M3 7l5 4 4-8 4 8 5-4-2 10H5zM6 20h12M12 11v3',
  荒原: 'M4 5l4 3 4-5 4 5 4-3-2 11-6 5-6-5zM7 11l3 2m7-2-3 2m-4 3h4l-2 2z',
  幽冥: 'M7 17l-3-2-1-5 3-5 6-2 6 2 3 5-1 5-3 2v3H7zM6 10l4 2-3 2zM18 10l-4 2 3 2zM10 17v3m4-3v3',
  森境: 'M12 2l5 7h-2l5 6h-4l5 4H3l5-4H4l5-6H7zM12 11v11',
  铁卫: 'M12 2L3 6l2 10 7 6 7-6 2-10zM12 6l-5 2 1 6 4 3z',
  射手: 'M4 20L21 3M14 4l7-1-1 7M3 6c9-2 17 6 15 15zM4 17l3 3',
  法师: 'M12 1l2.6 7.2L22 6l-5.4 6L22 18l-7.4-2L12 23l-2.6-7L2 18l5.4-6L2 6l7.4 2.2zM12 10v4',
  突袭: 'M3 3l7 3 9 11-2 2L6 10zM14 20l6-6m-2 4 3 3M21 3l-7 3-1 2m3 4 2-2zM4 14l6 6M3 21l7-8',
  祭司: 'M10 21V9H6l6-7 6 7h-4v12zM7 12l-5-2 2 5 4 2m9-5 5-2-2 5-4 2',
  refresh: 'M4 10a8 8 0 0114-4l2 3M20 4v5h-5M20 14a8 8 0 01-14 4l-2-3M4 20v-5h5',
  level: 'M2 4l7 1 3 2 3-2 7-1v14l-7 1-3 2-3-2-7-1zM12 7v14M5 9l4 1m-4 3 4 1m6-4 4-1m-4 5 4-1',
  lock: 'M5 10h14v11H5zM8 10V6a4 4 0 118 0v4m-4 5v2',
  auto: 'M3 12l9-8 9 8h-5l-4-3-4 3zM3 20l9-8 9 8h-5l-4-3-4 3z',
  sword: 'M21 3l-6 1L6 15l3 3 11-9zM4 13l7 7M3 21l4-4',
  star: 'M12 1l3.1 7.7 8 .7-6.1 5.4 1.9 7.6-6.9-4.2-6.9 4.2L7 14.8.9 9.4l8-.7z',
  gem: 'M12 1l8 11-8 11-8-11zM12 6l3 6-3 6-3-6z',
  scroll:
    'M5 3h13c4 0 4 5 1 5h-2M5 3c3 0 3 5 0 5H3C1 6 2 3 5 3zM6 7v12c0 3 4 3 4-1h10c0 2-1 3-3 3H8M17 5v12M9 10h5m-5 4h4',
  people: 'M12 2l4 4-1 4-3 2-3-2-1-4zM6 21v-5l6-2 6 2v5zM2 19v-6l4-2-2-2V6m18 13v-6l-4-2 2-2V6',
}
export const icon = (name) =>
  `<svg class="sigil" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
export const crest = `<svg class="crest" viewBox="0 0 232 70" fill="none" aria-hidden="true">
<defs><linearGradient id="bronze" x2="0" y2="1"><stop stop-color="#fff3ba"/><stop offset=".48" stop-color="#f2c067"/><stop offset="1" stop-color="#8d5927"/></linearGradient></defs>
<g stroke="url(#bronze)" stroke-width="1.4">
<path d="M0 29h65l22 8-27-1-12-4m184-3h-65l-22 8 27-1 12-4M23 39h41l28 5-14 2-19-4m150-3h-41l-28 5 14 2 19-4"/>
<circle cx="116" cy="35" r="24"/><circle cx="116" cy="35" r="19"/>
<path d="M116 2l7 22 20-1-14 13 12 13-19-3-6 21-6-21-19 3 12-13-14-13 20 1z" fill="#173041"/>
<path d="M116 8l3 23 21 4-21 4-3 21-3-21-21-4 21-4z" fill="url(#bronze)"/>
<path d="M116 23l8 12-8 12-8-12z" fill="#1379a6"/><path d="M116 26v14l-5-6z" fill="#b1ffff"/>
</g></svg>`
