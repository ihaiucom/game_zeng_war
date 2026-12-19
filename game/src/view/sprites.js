import { paint, tau, random } from './paint.js'
import { towers, enemies } from '../core/rules.js'

export function makeAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 2048
  const c = canvas.getContext('2d')
  const { circle: E, poly: P, path: D, line: L, grad: G, glow: R, at } = paint(c)
  const sprites = {},
    tile = 200
  const ink = '#182333',
    gold = '#ffdc75',
    bronze = '#af6527',
    ice = '#94f9ff'
  function add(name, size, base, draw) {
    const i = Object.keys(sprites).length,
      x = (i % 10) * tile,
      y = Math.floor(i / 10) * tile
    if (y + tile > 2048) throw Error('Sprite atlas full')
    c.save()
    c.translate(x + 100, y + 100)
    c.beginPath()
    c.rect(-99, -99, 198, 198)
    c.clip()
    c.scale(192 / size, 192 / size)
    c.translate(0, base)
    draw()
    c.restore()
    sprites[name] = { x: x + 4, y: y + 4, size, base }
  }
  function star(x, y, r, color) {
    at(x, y, r, () =>
      P([0, -1, 0.21, -0.17, 0.86, 0, 0.18, 0.19, 0, 1, -0.18, 0.18, -0.88, 0, -0.18, -0.18], color),
    )
  }
  function jewel(x, y, size, colors = ['#e5ffff', '#65f6ff', '#1dceff', '#1176cb', '#243f91']) {
    const [a, b, d, e, f] = colors
    at(x, y, size, () => {
      P([0, -1, -0.55, -0.27, -0.42, 0.41, 0, 1, 0.42, 0.41, 0.55, -0.27], d, ink, 0.092)
      P([0, -1, -0.55, -0.27, -0.18, -0.11], a)
      P([0, -1, -0.18, -0.11, 0.21, -0.24], b)
      P([-0.55, -0.27, -0.18, -0.11, 0, 1, -0.42, 0.41], e)
      P([0.55, -0.27, 0.21, -0.24, 0, 1, 0.42, 0.41], f)
      P([0, -1, 0.21, -0.24, 0.55, -0.27], d)
      P([-0.18, -0.11, 0.21, -0.24, 0, 1], a)
      L([-0.48, -0.25, 0, -0.95, 0.47, -0.27], a, 0.055)
    })
  }
  function foundation(x, y, r, h) {
    at(x, y, r / 34, () => {
      E(2, 2, 38, 16, '#16332777')
      E(0, 0, 34, 14, '#364153', ink, 2)
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * i) / 8,
          b = a + 0.39
        const x1 = Math.cos(a) * 34,
          x2 = Math.cos(b) * 34,
          y1 = Math.sin(a) * 14,
          y2 = Math.sin(b) * 14
        P(
          [x1, y1, x2, y2, x2, y2 - h, x1, y1 - h],
          i < 3 ? '#565d67' : i < 6 ? '#888785' : '#b4a691',
          '#343746',
          1.45,
        )
      }
      E(0, -h, 34, 14, '#d5cbb1', '#444758', 1.7)
      E(0, -h + 1, 29, 11, '#8a8270', '#fcdf9c', 1)
    })
  }
  add('pad', 88, 4, () => {
    E(2, 4, 34, 22, '#32452699')
    E(0, 0, 33, 22, '#64492e', '#413c29', 2)
    E(0, -3, 33, 22, G(-24, 18, '#fff0ad', '#c38a48', '#ffce71'), '#644220', 1.5)
    E(0, -3, 29, 18.5, G(-22, 15, '#5c4a34', '#957044', '#b18a51'), '#ffdf88', 1.8)
    E(0, -2, 25, 15, null, '#ffdc865e', 1)
    for (let i = 0; i < 8; i++)
      E(31 * Math.cos((i * Math.PI) / 4), -3 + 20 * Math.sin((i * Math.PI) / 4), 1.6, 1.3, '#7c502a')
    L([-10, -2, 10, -2], '#643b24', 7)
    L([0, -11, 0, 7], '#643b24', 7)
    L([-10, -3, 10, -3], '#fff7bb', 5)
    L([0, -12, 0, 6], '#fff7bb', 5)
  })
  function flag(x, y, s) {
    at(x, y, s, () => {
      L([0, 1, 0, -66], ink, 4)
      L([-1, 0, -1, -66], gold, 1.7)
      D('M0 -60 Q-11 -67 -23 -56 L-18 -47 L-26 -38 Q-14 -45 0 -40Z', '#1157a3', ink, 1.7)
      D('M-1 -58 Q-12 -64 -21 -55 L-16 -50 Q-7 -57 0 -51Z', '#31bcff')
      P([-10, -56, -6, -51, -10, -45, -14, -51], gold)
      jewel(0, -67, 5)
    })
  }
  add('core', 184, 53, () => {
    E(2, 2, 72, 30, '#27303266')
    flag(-49, -3, 0.99)
    c.save()
    c.scale(-1, 1)
    flag(-49, -3, 0.99)
    c.restore()
    foundation(0, 3, 57, 9)
    foundation(0, -12, 43, 14)
    E(0, -32, 34, 14, '#13426a', gold, 3)
    E(0, -32, 26, 10, '#33d6ff', ice, 1.5)
    for (const s of [-1, 1]) {
      c.save()
      c.scale(s, 1)
      P(
        [28, -12, 43, -9, 52, -19, 50, -51, 32, -51],
        G(-48, -9, '#404558', '#9da9bc', '#485d78'),
        ink,
        2,
      )
      P([29, -14, 38, -11, 39, -50, 33, -48], '#d9ceab')
      L([39, -36, 39, -26], ink, 3)
      P([27, -47, 40, -78, 56, -47, 43, -41], '#1964bb', ink, 2)
      P([27, -47, 40, -78, 39, -44], '#4ed7ff')
      L([27, -47, 41, -42, 55, -47], gold, 2)
      E(40, -77, 2.7, 3.4, gold)
      c.restore()
    }
    E(0, -70, 67, 67, R(0, -70, 67, '#baffffef', '#00eaff87', '#1dd5ff00'))
    jewel(0, -76, 42)
    L([-25, -39, -18, -20, 0, -9, 18, -20, 25, -39], ink, 8)
    L([-25, -39, -18, -20, 0, -9, 18, -20, 25, -39], gold, 4)
    P([-10, -21, 0, -26, 10, -21, 8, -8, 0, -1, -8, -8], '#1459a4', gold, 2)
    jewel(0, -15, 7)
    star(-12, -92, 11, 'white')
    star(18, -60, 6, ice)
  })
  add('gate', 136, 35, () => {
    E(0, 0, 49, 16, '#24362b80')
    foundation(0, 0, 43, 7)
    E(0, -33, 35, 39, '#391f32', '#262434', 6)
    E(0, -32, 27, 35, R(0, -32, 39, '#310f32', '#711332', '#fd522d', '#ffcc56'), '#ffbf58', 2)
    for (let i = 0; i < 9; i++) {
      const t = Math.PI + ((i + 0.5) * Math.PI) / 9
      at(
        36 * Math.cos(t),
        -32 + 42 * Math.sin(t),
        1,
        () => {
          P([-8, -7, 8, -7, 6, 7, -6, 7], G(-7, 7, '#b89275', '#685663', '#423447'), ink, 1.8)
          L([-6, -5, 5, -5], '#ffd099', 1.6)
        },
        t + Math.PI / 2,
      )
    }
    for (const s of [-1, 1]) {
      c.save()
      c.scale(s, 1)
      P([25, -8, 42, -2, 45, -42, 49, -63, 31, -49, 27, -31], '#504555', ink, 2)
      P([32, -43, 44, -54, 38, -33, 31, -22], '#a48777')
      P([23, -9, 47, -5, 48, 2, 24, 0], '#917967', ink, 2)
      L([27, -12, 29, -36], '#ff9552', 3)
      c.restore()
    }
    jewel(0, -73, 14, ['#fff9b7', '#ffbc57', '#ff3e20', '#c01622', '#7a1039'])
    E(0, -16, 25, 7, '#ff4825aa')
    E(0, -14, 19, 4, '#ffce67')
    for (const s of [-1, 1]) P([s * 3, -31, s * 15, -36, s * 11, -29, s * 5, -27], '#ffad50')
  })
  function hero(type) {
    const [lit, light, mid, shade, dark] = [
      ['#e0ffff', '#67eaff', '#1597e4', '#185fb1', '#113675'],
      ['#fff4a0', '#ffb845', '#ea5421', '#ab2e26', '#5d1b2c'],
      ['#ffeaff', '#efacff', '#aa64ed', '#6932ba', '#2c216b'],
      ['#fcffc5', '#c6f667', '#62bc47', '#237352', '#154631'],
      ['#dcfff7', '#7cffe6', '#1cb39e', '#156b5e', '#223141'],
      ['#fffbe6', '#ffe7a6', '#ffb659', '#8d5814', '#61413c'],
      ['#ffebd2', '#fba06a', '#dd4c38', '#873123', '#462937'],
      ['#ffe6ee', '#ff88da', '#f04a89', '#992676', '#572053'],
    ][type]
    for (const s of [-1, 1]) {
      at(s * 8, -5, 1, () => E(0, 0, 7, 5, '#51322e', ink, 2))
    }
    D(
      'M-6 -32 Q-19 -31 -22 -4 L-11 -10 L-6 -3 L5 -7 L16 -3 L23 -11 L12 -35Z',
      G(-36, -4, mid, dark),
      ink,
      2,
    )
    P([-11, -28, 10, -30, 14, -4, 1, 0, -13, -6], shade, ink, 2)
    P([-11, -22, 10, -24, 9, -16, -8, -13], gold, ink, 1.3)
    jewel(0, -19, 5, [lit, light, mid, shade, dark])
    if (type === 1) {
      D('M-22 -36 Q-25 -65 3 -64 Q26 -63 22 -37Z', G(-64, -36, light, mid, shade), ink, 2.4)
      E(0, -37, 21, 16, '#342533', ink, 2)
      P(
        [
          -25, -45, -8, -44, 0, -40, 12, -45, 25, -47, 24, -39, 10, -35, 4, -23, -3, -23, -9, -35, -24,
          -38,
        ],
        '#97a4a8',
        ink,
        2,
      )
      L([-23, -43, -7, -42, 0, -38, 13, -43, 24, -45], gold, 2.5)
      P([-5, -63, 2, -72, 6, -46, 0, -40, -5, -47], bronze, ink, 1.7)
      D(
        'M-20 -31 L-7 -27 L2 -30 L20 -31 L18 -16 L11 -21 L2 -10 L-8 -19 L-13 -14Z',
        G(-30, -10, light, mid, shade),
        ink,
        1.8,
      )
      for (const s of [-1, 1]) L([s * 8, -34, s * 16, -35], '#ffcb62', 3)
      at(
        14,
        -17,
        0.9,
        () => {
          P(
            [-12, -11, 9, -20, 24, -8, 17, 14, -7, 12],
            G(-19, 10, '#ccd1c2', '#546179', '#222b3a'),
            ink,
            2.6,
          )
          E(13, -1, 14, 15, '#526070', gold, 3)
          E(13, -1, 10, 11, '#191625', ink, 2)
          E(13, -1, 6, 7, mid)
          E(13, -2, 3, 4, '#ffe797')
        },
        -0.26,
      )
      return
    }
    D(
      'M-23 -29 Q-31 -60 -8 -66 L-17 -73 Q17 -73 24 -47 L22 -23 L12 -27 Q-2 -16 -23 -23Z',
      G(-72, -20, light, mid, shade, dark),
      ink,
      2.3,
    )
    D('M-19 -37 Q-17 -55 3 -57 Q19 -56 21 -36 Q14 -20 0 -23 Q-12 -22 -19 -37Z', '#ffcc94', ink, 2)
    D(
      'M-17 -36 L-14 -50 L-2 -55 L15 -49 L17 -33 L12 -43 L1 -45 L-7 -38 L-6 -44Z',
      type === 3 ? '#8d4527' : '#f3fcf1',
      '#694337',
      1.45,
    )
    for (const s of [-1, 1]) {
      E(2 + s * 8, -35, 3.3, 5, '#1e2633')
      E(1 + s * 8, -37, 1.35, 1.8, '#fff')
      L([s * 15 + 2, -42, s * 5 + 2, -39], dark, 2)
    }
    D('M-16 -31 Q-1 -24 18 -32 L13 -21 L2 -16 L-10 -22Z', shade, ink, 2)
    L([-13, -30, 3, -25, 15, -30], light, 2)
    if (type === 6 || type === 7) {
      for (const s of [-1, 1]) P([s * 14, -47, s * 33, -71, s * 25, -43, s * 12, -33], gold, ink, 2)
      P([-25, -39, -17, -67, 0, -74, 17, -67, 25, -39, 4, -45, 0, -25, -4, -45], mid, ink, 2)
      jewel(0, -55, 9, [lit, light, mid, shade, dark])
      if (type === 6) {
        L([23, 1, 28, -37], bronze, 5)
        P([14, -48, 44, -44, 42, -27, 12, -31], light, ink, 2)
      } else E(23, -9, 16, 20, shade, gold, 3)
    } else if (type === 2 || type === 4 || type === 5) {
      D(
        'M-34 -44 Q-22 -48 -18 -59 L-9 -77 L8 -85 L3 -74 Q16 -66 21 -56 L34 -49 Q20 -42 -1 -47 Q-28 -39 -34 -44Z',
        G(-85, -43, light, mid, shade, dark),
        ink,
        2.5,
      )
      L([-19, -53, 4, -56, 23, -52], gold, 3)
      star(4, -58, 9, lit)
      L([19, -2, 30, -42], ink, 6)
      L([19, -3, 30, -42], bronze, 3)
      jewel(30, -45, 12, [lit, light, mid, shade, dark])
      star(28, -50, 6, 'white')
    } else {
      D(
        'M-25 -37 Q-26 -63 -5 -65 Q12 -68 24 -44 L6 -52 L-16 -43 L-20 -28Z',
        G(-66, -32, light, mid, dark),
        ink,
        2,
      )
      L([-24, -40, -16, -46, 5, -54, 21, -46], lit, 2)
      jewel(4, -54, 6, [lit, light, mid, shade, dark])
      D('M-21 -51 L-33 -68 L-22 -64 L-26 -75 L-10 -58Z', lit, ink, 1.5)
      D('M19 -41 Q44 -19 20 2', null, ink, 6)
      D('M19 -41 Q44 -19 20 2', null, gold, 3.5)
      L([19, -41, 10, -18, 20, 2], lit, 1.6)
      L([-9, -15, 34, -22], ink, 4)
      L([-9, -15, 34, -22], light, 2)
      P([30, -26, 41, -23, 31, -18], lit, shade, 1.3)
    }
  }
  for (let i = 0; i < towers.length; i++) {
    add('tower' + i, 118, 36, () => {
      foundation(0, 1, 31, 10)
      at(0, -13, 0.94, () => hero(i))
    })
    add('face' + i, 80, 46, () => hero(i))
  }

  for (let kind = 0; kind < enemies.length; kind++)
    for (let frame = 0; frame < 4; frame++) {
      add('mob' + kind + frame, 64, 19, () => {
        const col = [
          '#eb5943',
          '#db8bfc',
          '#8c9bae',
          '#f04e2f',
          '#70cfff',
          '#45f2aa',
          '#e4ab36',
          '#916dec',
        ][kind]
        const light = [
          '#ffbd65',
          '#ffd4ff',
          '#dbddcd',
          '#ffaf3c',
          '#bffaff',
          '#bdffd3',
          '#fff6c8',
          '#fab1ff',
        ][kind]
        const shade = [
          '#862340',
          '#7438a3',
          '#434564',
          '#982136',
          '#316ea6',
          '#20856b',
          '#a77022',
          '#4f2b9a',
        ][kind]
        const stride = [0, 1, 0, -1][frame]
        for (const s of [-1, 1]) {
          E(6 * s, -3 + s * stride * 2, 5, 3.5, '#64362e', ink, 1.8)
          E(11 * s, -11 - s * stride * 2, 4, 5, shade, ink, 1.7)
        }
        at(0, -Math.abs(stride) * 1.5, 1, () => {
          E(0, -12, 10, 8, shade, ink, 2)
          P([-9, -13, 9, -13, 8, -9, -8, -9], bronze, ink, 1)
          E(0, -23, 14, 12, G(-35, -13, light, col, shade), ink, 2)
          E(0, -21, 11, 7, '#301d32', ink, 1)
          for (const s of [-1, 1]) {
            P([s * 3, -21, s * 10, -24, s * 8, -20, s * 4, -18], '#ffed66')
            c.save()
            c.scale(s, 1)
            if (kind === 4 || kind === 7)
              P([11, -22, 29, -35 + stride * 6, 23, -12, 12, -9], light, ink, 1.4)
            if (kind === 0 || kind === 1) P([11, -28, 21, -33, 18, -24, 13, -21], col, ink, 1.8)
            if (kind === 2 || kind === 3)
              P(
                [10, -28, 17, -33, 20, -42, 22, -31, 18, -23, 13, -20],
                kind === 3 ? gold : light,
                ink,
                1.8,
              )
            c.restore()
          }
          if (kind >= 2) {
            P(
              [-15, -25, -8, -36, 0, -40, 9, -35, 15, -25, 4, -26, 1, -18, -3, -26],
              G(-39, -22, light, col, shade),
              ink,
              2,
            )
            L([0, -38, 0, -25], gold, 2.2)
          } else L([-8, -30, -3, -32, 4, -32], light, 1.7)
          if (kind === 3) {
            P([-11, -32, -13, -43, -5, -39, 0, -47, 5, -39, 13, -43, 11, -32], gold, ink, 2)
            jewel(0, -36, 5, ['#ffc6cf', '#ff9c5a', '#f73a34', '#b32040', '#702541'])
          }
        })
      })
    }
  add('shadow', 48, 0, () => E(0, 0, 22, 8, '#20283670'))
  add('frozen', 64, 18, () => {
    P([-20, 0, -25, -31, -12, -22, -4, -44, 6, -23, 21, -36, 18, -2, 5, 5], '#42dfff92', ice, 1.7)
    L([-22, -26, -12, -6, -3, -35, 5, -6, 19, -33], ice, 1.5)
  })
  add('level', 18, 0, () => star(0, 0, 8, gold))
  add('light', 64, 0, () => E(0, 0, 31, 31, R(0, 0, 31, '#fffcd5', '#ffff96aa', '#ffed6d00')))
  add('shine', 64, 0, () => star(0, 0, 31, '#fff'))
  add('hp', 32, 0, () => {
    c.fillStyle = '#11222c'
    c.fillRect(-15, -2, 30, 4)
  })
  add('bar', 32, 0, () => {
    c.fillStyle = '#96f261'
    c.fillRect(-16, -1, 32, 2)
  })
  add('chill', 32, 0, () => {
    c.fillStyle = '#68efff'
    c.fillRect(-16, -1, 32, 2)
  })
  add('range', 248, 0, () => {
    E(0, 0, 120, 120, '#c9ffb729', '#efffa7df', 1.5)
    c.setLineDash([5, 7])
    E(0, 0, 117, 117, null, '#ffe893cc', 1)
  })
  add('highlight', 96, 2, () => E(0, 0, 42, 30, '#fffab62a', '#ffffa0', 3))
  add('nova', 248, 0, () =>
    E(0, 0, 120, 120, R(0, 0, 120, '#c5ffff00', '#68eef729', '#adfbff88'), ice, 4),
  )
  for (const [i, t] of towers.entries()) {
    add('bolt' + i, 64, 0, () => {
      E(0, 0, 31, 11, R(0, 0, 31, t.color, t.color + '00'))
      if (i === 2) L([-30, 0, -13, 2, -5, -4, 8, 2, 15, -1, 30, 0], 'white', 2)
      else L([-22, 0, 15, 0], 'white', 3)
      E(16, 0, i === 1 ? 9 : 4, i === 1 ? 9 : 4, '#fff', t.color, 2)
    })
    add('burst' + i, 64, 0, () => E(0, 0, 30, 30, R(0, 0, 30, 'white', t.color + 'cc', t.color + '00')))
  }
  function icon(name) {
    const s = sprites[name],
      out = document.createElement('canvas')
    out.width = out.height = 160
    out.getContext('2d').drawImage(canvas, s.x, s.y, 192, 192, 0, 0, 160, 160)
    return out.toDataURL()
  }
  return { canvas, sprites, icon, pixels: 192 }
}
