import * as T from 'three'
import { at, cell, height, bilinear, clamp, rampLayer, footprint } from '../shared/terrain.js'
import { endpoint } from '../shared/catalog.js'

const chunkSize = 16
const vertex = `
attribute vec4 ids;
attribute vec4 face;
flat varying vec4 patches;
varying vec3 world, N;
varying vec4 surface;
varying vec2 tc;
void main(){
 world=position; N=normal; patches=ids; tc=uv;surface=face;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const fragment = `
precision highp sampler2DArray;
uniform sampler2DArray atlas, ocean;
uniform sampler2D paths;
uniform sampler2D sight;
uniform float useSight;
uniform vec2 size;
uniform vec4 waterColors[4];
uniform vec4 cursor;
uniform float frame, frames, clock, showGrid, showEdges, showPaths, square, cursorOn, night, blight;
flat varying vec4 patches;
varying vec3 world, N;
varying vec4 surface;
varying vec2 tc;
vec4 tile(float id){
 float i=mod(id,32.);
 vec2 p=vec2(mod(i,4.)+(i>=16.?4.:0.),floor(mod(i,16.)/4.));
 return texture(atlas,vec3((p+clamp(tc,.014,.986))/vec2(8.,4.),floor(id/32.)));
}
float line(float x,float px){return 1.-smoothstep(px*.28,px*1.18,abs(x));}
void main(){
 vec3 rgb;
 float alpha=1.;
 if(surface.x>1.5){
   float depth=max(0.,surface.y);
   vec4 tint=depth<.5?mix(waterColors[0],waterColors[1],clamp((depth-.078)/.422,0.,1.)):
    mix(waterColors[2],waterColors[3],clamp((depth-.5)/.063,0.,1.));
   vec2 st=world.xy*vec2(.5,-.5);
   vec3 wave=mix(texture(ocean,vec3(st,floor(frame))).rgb,texture(ocean,vec3(st,mod(floor(frame)+1.,frames))).rgb,fract(frame));
   rgb=wave*tint.rgb*vec3(.92,.97,1.);
   alpha=clamp(tint.a,.0,.98);
 }else{
   if(surface.x>.5){
    rgb=texture(atlas,vec3(tc,patches.x)).rgb;
    vec3 soil=texture(atlas,vec3((vec2(3.)+fract(world.xy*vec2(1.,-1.)))/vec2(8.,4.),blight)).rgb;
    rgb=mix(rgb,soil,smoothstep(.24,.76,surface.y)*smoothstep(.42,.85,N.z));
   }
   else{
    rgb=tile(patches.x).rgb;
    for(int n=1;n<4;n++)if(patches[n]>=0.){vec4 layer=tile(patches[n]);rgb=mix(rgb,layer.rgb,layer.a);}
   }
   vec3 n=normalize(N);
   float light=clamp(.60+.53*dot(n,normalize(vec3(-.45,.35,.88))),.36,1.15);
   rgb*=light*surface.w;
 }
 if(night>.5)rgb*=surface.x>1.5?vec3(.68,.8,1.):vec3(.38,.61,.83);
 if(useSight>.5)rgb*=texture(sight,world.xy/size).r;
 if(showEdges>.5)rgb*=mix(1.,.24,smoothstep(.1,.9,surface.z));
 vec2 fw=max(fwidth(world.xy),vec2(.00001));
 if(showGrid>.5){
   vec2 dist=abs(fract(world.xy+.5)-.5)/fw;
   rgb=mix(rgb,vec3(.93,.89,.72),.43*(1.-smoothstep(.15,.85,min(dist.x,dist.y))));
 }
 if(showPaths>.5){
   int bits=int(texture(paths,world.xy/size).r*255.+.5);
   vec3 color=(bits&4)>0?vec3(.58,.13,.8):(bits&2)>0?vec3(.93,.18,.12):(bits&8)>0?vec3(1.,.62,.08):vec3(.1,.72,.46);
   rgb=mix(rgb,color,.54);
 }
 if(cursorOn>.5){
   vec2 delta=abs(world.xy-cursor.xy);
   float dist=(square>.5?max(delta.x,delta.y):length(delta))-cursor.z;
   float px=clamp(length(fw),.01,.09);
   rgb=mix(rgb,vec3(1.,.73,.21),.16*(1.-smoothstep(-px,px,dist))+.81*line(dist,px*1.75));
   if(dist<0.&&dist>-.1)alpha=max(alpha,.8);
 }
 gl_FragColor=vec4(rgb,alpha);
}`

async function imageData(file) {
  const response = await fetch(endpoint('png', file))
  if (!response.ok) throw Error('贴图读取失败 · ' + file)
  return createImageBitmap(await response.blob())
}
async function atlas(files, width, h, groundCount = 0) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const data = new Uint8Array(width * h * 4 * files.length)
  const colors = []
  const images = await Promise.all(files.map(imageData))
  images.forEach((img, i) => {
    ctx.clearRect(0, 0, width, h)
    if (i < groundCount) {
      const w = img.width === img.height ? width / 2 : width
      ctx.drawImage(img, 0, 0, w, h)
      if (w < width) ctx.drawImage(img, w, 0, w, h)
      const pixels = ctx.getImageData(199, 199, 48, 48).data
      const col = [0, 0, 0]
      for (let j = 0; j < pixels.length; j += 4)
        for (let k = 0; k < 3; k++) col[k] += pixels[j + k] / (48 * 48)
      colors.push(col)
    } else ctx.drawImage(img, 0, 0, width, h)
    data.set(ctx.getImageData(0, 0, width, h).data, i * width * h * 4)
    img.close()
  })
  const tex = new T.DataArrayTexture(data, width, h, files.length)
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return { tex, colors }
}
function geometry() {
  const position = [],
    normal = [],
    uv = [],
    ids = [],
    face = [],
    indices = []
  return {
    vertex(x, y, z, n, u, v, layers, type, depth, edge, shade = 1) {
      position.push(x, y, z)
      normal.push(...n)
      uv.push(u, v)
      ids.push(...layers)
      face.push(type, depth, edge, shade)
    },
    quad() {
      const i = position.length / 3
      indices.push(i, i + 3, i + 2, i, i + 2, i + 1)
    },
    triangles(faces) {
      const i = position.length / 3
      for (const f of faces) indices.push(i + f)
    },
    build() {
      if (!indices.length) return null
      const geo = new T.BufferGeometry()
      for (const [name, data, n] of [
        ['position', position, 3],
        ['normal', normal, 3],
        ['uv', uv, 2],
        ['ids', ids, 4],
        ['face', face, 4],
      ])
        geo.setAttribute(name, new T.Float32BufferAttribute(data, n))
      geo.setIndex(indices)
      geo.computeBoundingSphere()
      return geo
    },
  }
}
const corners = [
  [0, 0],
  [0, 1],
  [1, 1],
  [1, 0],
]
const weights = [2, 8, 4, 1]
const flat = [0, 0, 1],
  unused = [0, 0, 0, 0]
const edge = (c) => (c.edge || c.boundary ? 1 : 0)
const pointZ = (m, x, y) => rampLayer(m, x, y) - 2 + at(m, x, y).z
const cliffId = (m, c) => (c.cliff < m.cliffs.length ? c.cliff : Math.min(m.cliffs.length - 1, 1))
function isCliff(m, x, y) {
  const a = at(m, x, y),
    b = at(m, x + 1, y),
    c = at(m, x, y + 1),
    d = at(m, x + 1, y + 1)
  return (
    !(a.ramp && b.ramp && c.ramp && d.ramp) &&
    (a.layer !== b.layer || a.layer !== c.layer || a.layer !== d.layer)
  )
}
function groundIndex(m, catalog, x, y, trans) {
  const c = at(m, x, y)
  if (c.blight) return m.tiles.length
  for (let j = y - 1; j <= y; j++)
    for (let i = x - 1; i <= x; i++) {
      if (i < 0 || j < 0 || i >= m.width || j >= m.height) continue
      const ramp = trans.get(i + j * m.width)
      if (!ramp && !isCliff(m, i, j)) continue
      const k = ramp?.index ?? cliffId(m, at(m, i, j))
      const tile = m.tiles.indexOf(catalog.cliffs[m.cliffs[k]].ground)
      if (tile >= 0) return tile
    }
  return c.tile < m.tiles.length ? c.tile : 0
}
function patches(m, catalog, x, y, trans) {
  const ids = corners.map(([dx, dy]) => groundIndex(m, catalog, x + dx, y + dy, trans))
  const layers = [...new Set(ids)].sort((a, b) => a - b)
  const first = layers[0],
    v = at(m, x, y).variation
  const extended = catalog.tiles[m.tiles[first]]?.wide || first === m.tiles.length
  const base = extended ? (v < 16 ? v + 16 : v === 16 ? 15 : 0) : v ? 15 : 0
  const result = [first * 32 + base, -1, -1, -1]
  for (let i = 1; i < layers.length; i++)
    result[i] = layers[i] * 32 + ids.reduce((sum, k, n) => sum + (k === layers[i] ? weights[n] : 0), 0)
  return result
}

// A side ramp is one two-cell mesh. Use the endpoint heights and the
// H/L (or H/X for double cliffs) edge to select the correct transition.
function transitions(m, catalog, x0, y0, x1, y1) {
  const found = new Map()
  for (let y = Math.max(0, y0 - 1); y < y1; y++)
    for (let x = Math.max(0, x0 - 1); x < x1; x++) {
      if (!at(m, x, y).ramp && !at(m, x + 1, y).ramp && !at(m, x, y + 1).ramp) continue
      for (const [w, h] of [
        [2, 1],
        [1, 2],
      ]) {
        if (x + w > m.width || y + h > m.height) continue
        const pts = corners.map(([dx, dy]) => at(m, x + dx * w, y + dy * h))
        if (pts.filter((c) => c.ramp).length !== 2) continue
        const flags = pts.map((c) => c.ramp)
        if (w === 2 ? flags[0] !== flags[3] : flags[0] !== flags[1]) continue
        const base = Math.min(...pts.map((c) => c.layer)),
          lo = pts.filter((c) => c.ramp).map((c) => c.layer)
        const slope = Math.max(...lo) - base
        if (Math.min(...lo) !== base || !slope || slope > 2) continue
        const middle = at(m, x + (w === 2 ? 1 : flags[0] ? 0 : 1), y + (h === 2 ? 1 : flags[0] ? 0 : 1))
        if (!middle.ramp || middle.layer !== base) continue
        const code = pts
          .map((c) =>
            c.ramp
              ? c.layer === base
                ? slope === 2
                  ? 'X'
                  : 'L'
                : 'H'
              : String.fromCharCode(65 + c.layer - base)
          )
          .join('')
        const index = cliffId(m, pts[0]),
          dir = catalog.cliffs[m.cliffs[index]].ramp
        const model = catalog.meshes[dir + code]?.[0]
        const key = x + y * m.width,
          other = key + (w === 2 ? 1 : m.width)
        if (!model || found.has(key) || found.has(other)) continue
        const transition = { model, base, index, w, h, x, y }
        found.set(key, transition)
        found.set(other, transition)
      }
    }
  return found
}
function buildChunk(m, cat, x0, y0) {
  const ground = geometry(),
    ocean = geometry(),
    set = cat.sets[m.tileset]
  const x1 = Math.min(m.width, x0 + chunkSize),
    y1 = Math.min(m.height, y0 + chunkSize)
  const trans = transitions(m, cat, x0 - 1, y0 - 1, Math.min(m.width, x1 + 1), Math.min(m.height, y1 + 1))
  function faceAt(x, y) {
    if (x < 0 || y < 0 || x >= m.width || y >= m.height) return
    const tr = trans.get(x + y * m.width)
    if (tr) return tr
    if (!isCliff(m, x, y)) return
    const pts = cell(m, x, y),
      p = pts[0],
      base = Math.min(...pts.map((c) => c.layer)),
      index = cliffId(m, p)
    const code = pts.map((c) => String.fromCharCode(65 + c.layer - base)).join('')
    const models = cat.meshes[cat.cliffs[m.cliffs[index]].dir + code]
    const model = models?.[p.cv % models.length] || models?.[0]
    if (model && corners.every(([dx, dy], n) => rampLayer(m, x + dx, y + dy) === pts[n].layer))
      return { x, y, w: 1, h: 1, model, base, index }
  }
  function cliff(x, y, g, base, k, width) {
    const ids = [m.tiles.length + 1 + k, 0, 0, 0]
    ground.triangles(g.faces)
    for (let i = 0; i < g.vertices.length; i += 3) {
      const xx = x + width + g.vertices[i],
        yy = y + g.vertices[i + 1],
        ix = Math.floor(xx),
        iy = Math.floor(yy)
      const pts = cell(m, ix, iy)
      const z = base - 2 + g.vertices[i + 2] + bilinear(...pts.map((p) => p.z), xx - ix, yy - iy)
      const blight = bilinear(...pts.map((p) => +p.blight), xx - ix, yy - iy)
      const shade = 0.72 + 0.28 * clamp(g.vertices[i + 2], 0, 1)
      ground.vertex(
        xx,
        yy,
        z,
        [g.normals[i], g.normals[i + 1], g.normals[i + 2]],
        g.uv[(i / 3) * 2],
        g.uv[(i / 3) * 2 + 1],
        ids,
        1,
        blight,
        bilinear(...pts.map(edge), xx - ix, yy - iy),
        shade
      )
    }
  }
  // Where a sloped quad meets a stepped MDX edge, share its intermediate
  // vertices. Otherwise the two straight corner endpoints leave a hole.
  function rampBorder(x, y, pts) {
    const rim = []
    for (let i = 0; i < 4; i++) {
      const [a, b] = corners[i],
        [u, v] = corners[(i + 1) % 4],
        dx = u - a,
        dy = v - b
      rim.push([a, b, pointZ(m, x + a, y + b)])
      if (pts[i].layer === pts[(i + 1) % 4].layer) continue
      const face = faceAt(x - dy, y + dx)
      if (!face) continue
      const g = face.model.vertices,
        steps = new Map()
      for (let j = 0; j < g.length; j += 3) {
        const px = face.x + face.w + g[j] - x,
          py = face.y + g[j + 1] - y
        if (Math.abs((px - a) * dy - (py - b) * dx) > 0.001) continue
        const t = Math.round(((px - a) * dx + (py - b) * dy) * 1024) / 1024
        if (t <= 0 || t >= 1) continue
        const z = face.base - 2 + g[j + 2] + bilinear(...pts.map((p) => p.z), px, py)
        steps.set(t + ':' + z, [a + dx * t, b + dy * t, z, t])
      }
      const dir = Math.sign(pts[(i + 1) % 4].layer - pts[i].layer)
      rim.push(...[...steps.values()].sort((l, r) => l[3] - r[3] || dir * (l[2] - r[2])))
    }
    return rim
  }
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const pts = cell(m, x, y),
        p = pts[0]
      const drawn = faceAt(x, y)
      if (drawn && drawn.x === x && drawn.y === y) cliff(x, y, drawn.model, drawn.base, drawn.index, drawn.w)
      if (!drawn) {
        const ids = patches(m, cat, x, y, trans)
        const rim = pts.some((c) => c.layer !== p.layer) ? rampBorder(x, y, pts) : null
        if (rim && rim.length > 4) {
          const len = rim.length
          ground.triangles(rim.flatMap((_, i) => [i, len, (i + 1) % len]))
          const mid = corners.reduce((s, [a, b]) => s + pointZ(m, x + a, y + b) / 4, 0)
          for (const [u, v, z] of [...rim, [0.5, 0.5, mid]])
            ground.vertex(x + u, y + v, z, flat, u, 1 - v, ids, 0, 0, bilinear(...pts.map(edge), u, v))
        } else {
          ground.quad()
          corners.forEach(([u, v], i) => {
            const a = x + u,
              b = y + v
            const n = [at(m, a - 1, b).z - at(m, a + 1, b).z, at(m, a, b - 1).z - at(m, a, b + 1).z, 2]
            const z = pointZ(m, a, b)
            const higher =
              Math.max(
                height(at(m, a - 1, b)),
                height(at(m, a + 1, b)),
                height(at(m, a, b + 1)),
                height(at(m, a, b - 1))
              ) - z
            ground.vertex(a, b, z, n, u, 1 - v, ids, 0, 0, edge(pts[i]), 1 - 0.28 * clamp(higher, 0, 1))
          })
        }
      }
      if (pts.some((c) => c.water)) {
        // Cliff models form a vertical bank, not an interpolated land slope.
        // Carry the submerged side's depth underneath the bank up to the wall.
        const depths = corners.map(([u, v], i) => pts[i].w + set.water.height - pointZ(m, x + u, y + v))
        const bank = drawn ? Math.max(0, ...depths) : 0
        ocean.quad()
        corners.forEach(([u, v], i) => {
          const a = x + u,
            b = y + v,
            z = pts[i].w + set.water.height
          const shore = bank > 0 && depths[i] <= 0
          ocean.vertex(a, b, z, flat, u, v, unused, 2, shore ? bank : depths[i], edge(pts[i]), +shore)
        })
      }
    }
  return [ground.build(), ocean.build()]
}

// A north-up minimap is also used when writing the new archive preview.
export function drawMini(canvas, m, catalog, colors, starts = []) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const size = 256,
    img = ctx.createImageData(size, size),
    water = catalog.sets[m.tileset].water
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = Math.round(i * (m.width / size)),
        y = Math.round((size - 1 - j) * (m.height / size))
      const p = at(m, x, y),
        k = (j * size + i) * 4
      let rgb = colors[p.blight ? m.tiles.length : p.tile] || [86, 98, 63]
      if (p.water && p.w + water.height > height(p))
        rgb = p.w + water.height - height(p) > 0.5 ? [30, 68, 166] : [47, 119, 171]
      const light =
        (p.boundary ? 0.08 : p.edge ? 0.45 : 1) *
        clamp(1 + (height(at(m, x - 1, y + 1)) - height(p)) * 0.25, 0.38, 1.5)
      for (let a = 0; a < 3; a++) img.data[k + a] = rgb[a] * light
      img.data[k + 3] = 255
    }
  ctx.putImageData(img, 0, 0)
  starts.forEach(([x, y], i) => {
    ctx.fillStyle = ['#ff4040', '#379af7', '#20dcbe', '#ad6ae6'][i % 4]
    ctx.fillRect((x / m.width) * size - 3, size - (y / m.height) * size - 3, 6, 6)
  })
  return img.data
}
export function createTerrainView(canvas, mini, doc, catalog, callbacks) {
  const m = doc.terrain,
    set = catalog.sets[m.tileset],
    water = set.water
  const gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: false })
  gl.setClearColor(0x090f14)
  gl.setPixelRatio(Math.min(1.6, devicePixelRatio))
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(40, 1, 0.1, 1400)
  camera.up.set(0, 0, 1)
  const focus = new T.Vector3()
  let dirty = true
  let distance = 22,
    tilt = 0.91,
    angle = 0,
    stopped = false,
    ready = false,
    frame = 0,
    colors = [],
    preview,
    waterOn = true,
    animate = true
  const ray = new T.Raycaster(),
    mouse = new T.Vector2(),
    chunks = new Map()
  const paths = new T.DataTexture(m.pathing, m.width * 4, m.height * 4, T.RedFormat)
  paths.needsUpdate = true
  const values = {
    size: new T.Vector2(m.width, m.height),
    cursor: new T.Vector4(),
    square: 0,
    cursorOn: 0,
    showGrid: 0,
    showEdges: 1,
    showPaths: 0,
    sight: null,
    useSight: 0,
    night: 0,
    blight: m.tiles.length,
    clock: 0,
    frame: 0,
    frames: water.frames.length,
    waterColors: water.colors.map((v) => new T.Vector4(...v)),
    atlas: null,
    ocean: null,
    paths,
  }
  const uniforms = Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value }]))
  const shader = { vertexShader: vertex, fragmentShader: fragment, uniforms, side: T.DoubleSide }
  const land = new T.ShaderMaterial(shader),
    sea = new T.ShaderMaterial({ ...shader, transparent: true, depthWrite: false })
  sea.forceSinglePass = true
  function orient() {
    dirty = true
    const t = distance * Math.cos(tilt)
    const x = Math.round(focus.x),
      y = Math.round(focus.y)
    focus.z = height(at(m, x, y))
    camera.position.set(
      focus.x + Math.sin(angle) * t,
      focus.y - Math.cos(angle) * t,
      focus.z + distance * Math.sin(tilt)
    )
    camera.lookAt(focus)
    camera.updateMatrixWorld()
    const span = distance * Math.tan(Math.PI / 9)
    callbacks.camera({
      x: (100 * focus.x) / m.width,
      y: 100 * (1 - focus.y / m.height),
      width: (200 * span * camera.aspect) / m.width,
      height: (200 * span) / m.height / Math.sin(tilt),
      angle: (angle * 180) / Math.PI,
      distance,
    })
  }
  function resize() {
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight)
    gl.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    orient()
  }
  function home(fit = false) {
    focus.set(m.width / 2, m.height / 2 - (m.height === 32 ? 5 : 2), 0)
    angle = 0
    tilt = fit ? 1.569 : 0.92
    distance = fit
      ? 1.46 * Math.max(m.height, m.width / camera.aspect)
      : Math.min(28, Math.max(16, m.width * 0.72))
    if (fit) focus.y = m.height / 2
    orient()
  }
  function center(x, y) {
    focus.set(clamp(x, 0, m.width), clamp(y, 0, m.height), 0)
    orient()
  }
  function rotate(x, y) {
    angle += x
    tilt = clamp(tilt + y, 0.28, 1.569)
    orient()
  }
  function pan(dx, dy) {
    const f = (distance * 0.73) / canvas.clientHeight,
      c = Math.cos(angle),
      s = Math.sin(angle)
    center(
      focus.x - f * (dx * c + (dy * s) / Math.sin(tilt)),
      focus.y + f * (-dx * s + (dy * c) / Math.sin(tilt))
    )
  }
  function zoom(ratio) {
    distance = clamp(distance * ratio, 3.2, Math.max(60, 1.7 * Math.max(m.height, m.width / camera.aspect)))
    orient()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  home()
  function rebuild(x0 = 0, y0 = 0, x1 = m.width, y1 = m.height) {
    if (!ready) return
    dirty = true
    for (
      let y = Math.max(0, Math.floor((y0 - 3) / chunkSize) * chunkSize);
      y < Math.min(m.height, y1 + 3);
      y += chunkSize
    ) {
      for (
        let x = Math.max(0, Math.floor((x0 - 3) / chunkSize) * chunkSize);
        x < Math.min(m.width, x1 + 3);
        x += chunkSize
      ) {
        const key = y * m.width + x
        for (const mesh of chunks.get(key) || []) {
          scene.remove(mesh)
          mesh.geometry.dispose()
        }
        const meshes = []
        buildChunk(m, catalog, x, y).forEach((geo, k) => {
          if (!geo) return
          const mesh = new T.Mesh(geo, k ? sea : land)
          mesh.visible = !k || waterOn
          mesh.matrixAutoUpdate = false
          meshes.push(mesh)
          scene.add(mesh)
        })
        chunks.set(key, meshes)
        callbacks.chunk?.(key, x, y, chunkSize, meshes[0]?.geometry)
      }
    }
  }
  function refreshPath() {
    paths.needsUpdate = true
    dirty = true
  }
  function refreshMini() {
    refreshPath()
    preview = drawMini(mini, m, catalog, colors, doc.objects ? [] : doc.starts)
  }
  function options({ grid, edges, path, water, waves, night }) {
    dirty = true
    uniforms.showGrid.value = +grid
    uniforms.showEdges.value = +edges
    uniforms.showPaths.value = +path
    uniforms.night.value = +night
    waterOn = water
    animate = waves
    for (const mesh of scene.children) if (mesh.material === sea) mesh.visible = water
  }
  function pick(ev) {
    if (!ready) return
    const r = canvas.getBoundingClientRect()
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2)
    ray.setFromCamera(mouse, camera)
    const hit = ray.intersectObjects(scene.children, false).find((h) => h.object.visible)
    return hit?.point
  }
  function cursor(pos, brush) {
    dirty = true
    uniforms.cursorOn.value = +!!pos
    if (!pos) return
    const { cx, cy } = footprint(m, pos.x, pos.y, brush)
    uniforms.cursor.value.set(brush.path ? pos.x : cx, brush.path ? pos.y : cy, brush.size / 2, 0)
    uniforms.square.value = +brush.square
  }
  function render(ts) {
    if (stopped) return
    if (animate && waterOn && scene.children.some((mesh) => mesh.material === sea)) {
      dirty = true
      uniforms.clock.value = ts / 1000
      uniforms.frame.value = ((ts * water.rate) / 1000) % water.frames.length
    }
    if (dirty) {
      gl.render(scene, camera)
      dirty = false
    }
    callbacks.frame?.(ts, camera, focus, canvas.width, canvas.height)
    frame = requestAnimationFrame(render)
  }
  const files = [
    ...m.tiles.map((id) => catalog.tiles[id].file),
    set.blight,
    ...m.cliffs.map((id) => catalog.cliffs[id].file),
  ]
  gl.debug.onShaderError = (ctx, prog, v, f) =>
    callbacks.error(ctx.getShaderInfoLog(v) || ctx.getShaderInfoLog(f) || '无法编译地形材质')
  Promise.all([atlas(files, 512, 256, m.tiles.length + 1), atlas(water.frames, 128, 128)])
    .then(([a, b]) => {
      if (stopped) {
        a.tex.dispose()
        b.tex.dispose()
        return
      }
      uniforms.atlas.value = a.tex
      uniforms.ocean.value = b.tex
      colors = a.colors
      ready = true
      refreshMini()
      rebuild()
      render(performance.now())
      callbacks.ready()
    })
    .catch((e) => {
      if (!stopped) callbacks.error(e.message)
    })
  let currentFog, version
  return {
    home,
    cameraState: () => ({ x: focus.x, y: focus.y, angle, tilt, distance }),
    restoreCamera(state) {
      angle = state.angle
      tilt = state.tilt
      distance = state.distance
      center(state.x, state.y)
    },
    vision(fog) {
      if (fog === currentFog && version === fog?.version) return
      if (currentFog !== fog) {
        uniforms.sight.value?.dispose()
        currentFog = fog
        const tex = fog ? new T.DataTexture(fog.pixels, fog.width, fog.height, T.RedFormat) : null
        if (tex) tex.magFilter = tex.minFilter = T.LinearFilter
        uniforms.sight.value = tex
        uniforms.useSight.value = fog ? 1 : 0
      }
      version = fog?.version
      if (fog) uniforms.sight.value.needsUpdate = true
      dirty = true
    },
    zoom,
    pan,
    rotate,
    center,
    battle(x, y) {
      distance = 18.5
      center(x, y)
    },
    pick,
    cursor,
    options,
    rebuild,
    refreshMini,
    refreshPath,
    preview: () => preview,
    dispose() {
      stopped = true
      observer.disconnect()
      cancelAnimationFrame(frame)
      for (const mesh of scene.children) mesh.geometry.dispose()
      uniforms.atlas.value?.dispose()
      uniforms.ocean.value?.dispose()
      paths.dispose()
      uniforms.sight.value?.dispose()
      land.dispose()
      sea.dispose()
      gl.dispose()
      gl.forceContextLoss()
    },
  }
}
