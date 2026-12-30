'use strict'
// 世界坐标保持不变。投影只作用于绘制和触控，距离、攻击范围和寻路仍按原棋盘计算。
const camera = (() => {
  const cols = board.columns,
    rows = board.rows * 2
  const original = { w: board.stepX * cols, h: board.stepY * rows }
  const bottom = board.top + original.h
  let tilted = new URLSearchParams(location.search).get('view') !== 'flat'
  const angle = Math.PI / 6
  // 竖屏保留足够的行距，远排约为近排的 78% 宽。
  const width = 95.6,
    convergence = 0.28,
    height = 82.5,
    divider = 0.066
  const planeHeight = (height * (1 + convergence)) / Math.cos(angle)
  const fieldNode = document.getElementById('field'),
    gridNode = document.getElementById('grid')
  function depth(y) {
    const row = (bottom - y) / original.h
    // 为两军前排之间留出一条空带。移动时在两个格心之间连续过渡。
    const crossing = Math.min(1, Math.max(0, (row - 0.5) * rows + 0.5))
    return tilted ? row * (1 - divider) + crossing * divider : row
  }
  const scale = (y) => (tilted ? 1.16 - 0.085 * depth(y) : 1.12)
  // 世界轴为右、向敌方、向上。最近一排的底边中心为原点，宽度 1 为该处的屏宽。
  const view = new Float32Array(16),
    projection = new Float32Array(16),
    matrix = new Float32Array(16)
  let aspect = 0.76,
    s,
    c,
    inv,
    span
  const anchor = bottom / 100
  function configure(ratio) {
    aspect = ratio
    s = tilted ? Math.sin(angle) : 0.62
    c = Math.sqrt(1 - s * s)
    span = tilted ? (height * (1 + convergence)) / 100 : original.h / 100
    const distance = tilted ? (c * span) / (convergence * aspect * s) : 8
    inv = tilted ? 1 / distance : 0
    const near = 0.3 * distance,
      far = distance * 2,
      offset = 2 * anchor - 1
    // 相机坐标 (0, -distance*c, distance*s)。偏轴透视为顶部的远景预留空间。
    view.set([1, 0, 0, 0, 0, s, -c, 0, 0, c, s, 0, 0, 0, -distance, 1])
    projection.set(
      tilted
        ? [
            2 * distance,
            0,
            0,
            0,
            0,
            2 * aspect * distance,
            0,
            0,
            0,
            offset,
            -(far + near) / (far - near),
            -1,
            0,
            0,
            (-2 * near * far) / (far - near),
            0,
          ]
        : [
            2,
            0,
            0,
            0,
            0,
            2 * aspect,
            0,
            0,
            0,
            0,
            -2 / (far - near),
            0,
            0,
            -offset,
            -(far + near) / (far - near),
            1,
          ]
    )
    for (let col = 0; col < 4; col++)
      for (let row = 0; row < 4; row++) {
        let acc = 0
        for (let i = 0; i < 4; i++) acc += projection[4 * i + row] * view[4 * col + i]
        matrix[4 * col + row] = acc
      }
  }
  function world(p) {
    const base = [
      ((p.x - 50) * (tilted ? width / original.w : 1)) / 100,
      (depth(p.y) * span) / (aspect * s),
      0,
    ]
    if (p.lift) base[2] = p.lift * w(base)
    return base
  }
  // 取四角时分别按所属半场计算，避免将两军之间的空带算进前排格子。
  function corner(i, u, v) {
    const col = i % cols,
      row = Math.floor(i / cols)
    const t = 1 - (row + v) / rows
    const d = tilted ? t * (1 - divider) + (row < board.rows ? divider : 0) : t
    return [
      (((col + u) / cols - 0.5) * (tilted ? width : original.w)) / 100,
      (d * span) / (aspect * s),
      0.001,
    ]
  }
  function w(p) {
    return 1 + (p[1] * c - p[2] * s) * inv
  }
  // 屏幕射线与水平面、城墙立面的交点。用于地形铺设、边景定位、指尖拖放。
  function ground(u, v, z = 0) {
    const h = anchor - v
    const y = (h * (1 - z * s * inv) - aspect * z * c) / (aspect * s - h * c * inv)
    return [(u - 0.5) * (1 + (y * c - z * s) * inv), y, z]
  }
  function wall(u, v, base) {
    const h = anchor - v,
      y = ground(u, base)[1]
    const z = (h * (1 + y * c * inv) - aspect * y * s) / (aspect * c + h * s * inv)
    return [(u - 0.5) * (1 + (y * c - z * s) * inv), y, z]
  }
  function projectWorld([x, y, z]) {
    const clip = (i) => matrix[i] * x + matrix[i + 4] * y + matrix[i + 8] * z + matrix[i + 12]
    const k = 50 / clip(3)
    return { x: 50 + clip(0) * k, y: 50 - clip(1) * k }
  }
  function project(p) {
    return projectWorld(world(p))
  }
  function update(el, p) {
    if (p.drawX === p.x && p.drawY === p.y && p.drawLift === p.lift) return
    p.drawX = p.x
    p.drawY = p.y
    p.drawLift = p.lift
    const pixel = project(p)
    el.style.left = pixel.x + '%'
    el.style.top = pixel.y + '%'
    el.style.setProperty('--body-scale', scale(p.y).toFixed(3))
    el.style.zIndex = Math.round(pixel.y)
  }
  function layout() {
    const { width: screenWidth, height: h } = fieldNode.getBoundingClientRect()
    configure(h ? screenWidth / h : aspect)
    if (!h) return
    const w = tilted ? width : original.w,
      size = tilted ? planeHeight : original.h
    const lens = (((h * planeHeight) / 100) * Math.sin(angle)) / convergence
    const tilt = tilted ? `perspective(${lens}px) rotateX(30deg)` : 'none'
    Object.assign(gridNode.style, {
      left: (100 - w) / 2 + '%',
      top: bottom - size + '%',
      width: w + '%',
      height: size + '%',
      gridTemplateColumns: `repeat(${cols}, 1fr)`,
      gridTemplateRows: tilted
        ? `repeat(${board.rows},1fr) ${divider * 100}% repeat(${board.rows},1fr)`
        : `repeat(${rows}, 1fr)`,
      transformOrigin: '50% 100%',
      transform: tilt,
    })
    // 远处建筑保持直立，地面从场景接缝向镜头展开，与布阵网格共用焦距。
    const horizon = 0.235
    const floor = h * (1 - horizon)
    const groundScale = 1 / (Math.cos(angle) + (floor * Math.sin(angle)) / lens)
    fieldNode.classList.toggle('tilted', tilted)
    fieldNode.style.setProperty('--horizon', 100 * horizon + '%')
    fieldNode.style.setProperty('--ground', tilted ? tilt + ` scaleY(${groundScale})` : 'none')
  }
  new ResizeObserver(layout).observe(fieldNode)
  layout()
  return {
    get tilted() {
      return tilted
    },
    world,
    corner,
    ground,
    wall,
    view,
    projection,
    matrix,
    w,
    projectWorld,
    project,
    scale,
    update,
    set(value) {
      tilted = value
      layout()
    },
  }
})()
