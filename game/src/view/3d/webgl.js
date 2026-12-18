import * as code from './glsl.js'
import { batches, maxObjects, maxFX, get } from './batches.js'
import { landscape, runeTextures } from './land.js'

// WebGL 2 is available to many browsers on plain HTTP LAN origins.
// Keep the render list, mesh format, timeline and camera shared with WebGPU.
export async function glRenderer(map, canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
  })
  if (!gl) throw Error('WebGL 2 unavailable')
  const mobile = matchMedia('(pointer:coarse)').matches
  const hdr = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
  const colorFormat = hdr ? gl.RGBA16F : gl.RGBA8
  const shadowSize = mobile ? 1024 : 2048
  const tex2 = gl.TEXTURE_2D,
    array = gl.TEXTURE_2D_ARRAY,
    fb = gl.FRAMEBUFFER
  const ab = gl.ARRAY_BUFFER,
    ib = gl.ELEMENT_ARRAY_BUFFER
  function check(label) {
    const error = gl.getError()
    if (error !== gl.NO_ERROR) throw Error(label + ' failed (WebGL ' + error + ')')
  }
  function shader(type, source) {
    const s = gl.createShader(type)
    gl.shaderSource(s, code.header + source)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    return s
  }
  function program(name, vert, frag) {
    const p = gl.createProgram()
    for (const s of [shader(gl.VERTEX_SHADER, vert), shader(gl.FRAGMENT_SHADER, frag)]) {
      gl.attachShader(p, s)
      gl.deleteShader(s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(name + ' ' + gl.getProgramInfoLog(p))
    gl.useProgram(p)
    const units = { poses: 0, colors: 1, details: 2, field: 3, shadows: 4, atlas: 5, base: 6, blur: 7 }
    for (const [key, index] of Object.entries(units)) {
      const location = gl.getUniformLocation(p, key)
      if (location !== null) gl.uniform1i(location, index)
    }
    const fields = ['screen', 'angle', 'center', 'selected'].map((key) => gl.getUniformLocation(p, key))
    return (params) => {
      gl.useProgram(p)
      if (params)
        fields.forEach((loc, i) => {
          if (loc !== null) gl.uniform4fv(loc, params, i * 4, 4)
        })
    }
  }
  const shadow = program('shadow', '#define LIGHT_PASS\n' + code.meshVertex, code.shadowFragment)
  const floor = program('floor', code.groundVertex, code.groundFragment)
  const mesh = program('mesh', code.meshVertex, code.meshFragment)
  const fx = program('effects', code.fxVertex, code.fxFragment)
  const brighten = program('bloom', code.fullVertex, code.preFragment)
  const finish = program('grading', code.fullVertex, code.postFragment)
  const pack = await get('pack.json', true)
  const land = landscape(map)
  const { meshList, fxList, drawMesh, sprite, drain } = batches(pack)

  function buffer(target, data) {
    const handle = gl.createBuffer()
    gl.bindBuffer(target, handle)
    gl.bufferData(target, data, typeof data === 'number' ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW)
    return handle
  }
  function vao() {
    const obj = gl.createVertexArray()
    gl.bindVertexArray(obj)
    return obj
  }
  function attrs(sizes, start = 0, instance = false) {
    const stride = sizes.reduce((x, y) => x + y, 0) * 4
    let cursor = 0
    sizes.forEach((n, i) => {
      const loc = start + i
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, cursor)
      if (instance) gl.vertexAttribDivisor(loc, 1)
      cursor += n * 4
    })
  }

  function bind(unit, target, id) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(target, id)
  }
  function texture(
    unit,
    target,
    w,
    h,
    fmt,
    count = 1,
    levels = 1,
    linear = true,
    wrap = gl.CLAMP_TO_EDGE,
  ) {
    const t = gl.createTexture()
    bind(unit, target, t)
    if (target === array) gl.texStorage3D(target, levels, fmt, w, h, count)
    else gl.texStorage2D(target, levels, fmt, w, h)
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap)
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap)
    gl.texParameteri(
      target,
      gl.TEXTURE_MIN_FILTER,
      levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : linear ? gl.LINEAR : gl.NEAREST,
    )
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST)
    return t
  }

  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  const side = mobile ? 256 : 512
  const mats = pack.materials.length
  const colors = texture(1, array, side, side, gl.RGBA8, mats, 6, true, gl.REPEAT)
  const details = texture(2, array, side, side, gl.RGBA8, mats, 6, true, gl.REPEAT)
  let scaler
  async function decode(src) {
    if (typeof createImageBitmap === 'function') {
      const response = await fetch(src)
      if (!response.ok) throw Error('Missing ' + src)
      const blob = await response.blob()
      try {
        return await createImageBitmap(blob, {
          resizeWidth: side,
          resizeHeight: side,
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        })
      } catch (error) {
        // Some mobile browsers expose ImageBitmap but reject its options.
        if (!(error instanceof TypeError) && error.name !== 'NotSupportedError') throw error
      }
    }
    const image = new Image()
    image.src = src
    await image.decode()
    return image
  }
  async function upload(index, detail) {
    const src = './assets/' + (detail ? 'n' : 'c') + index + '.webp?pack=3'
    const image = await decode(src)
    let source = image
    // Avoid uploading just the top left corner if bitmap resizing was ignored.
    if (image.width !== side || image.height !== side) {
      if (!scaler) {
        scaler = document.createElement('canvas').getContext('2d')
        scaler.canvas.width = scaler.canvas.height = side
        scaler.globalCompositeOperation = 'copy'
      }
      scaler.drawImage(image, 0, 0, side, side)
      source = scaler.canvas
    }
    bind(detail ? 2 : 1, array, detail ? details : colors)
    gl.texSubImage3D(array, 0, 0, 0, index, side, side, 1, gl.RGBA, gl.UNSIGNED_BYTE, source)
    image.close?.()
  }
  async function loadTextures() {
    for (let i = 0; i < mats; i += 4) {
      await Promise.all(
        pack.materials.slice(i, i + 4).flatMap((_, j) => [upload(i + j, false), upload(i + j, true)]),
      )
    }
    bind(1, array, colors)
    gl.generateMipmap(array)
    bind(2, array, details)
    gl.generateMipmap(array)
    check('Material arrays')
  }

  const [vertices, indices, frames] = await Promise.all([
    get('vertices.bin'),
    get('indices.bin'),
    get('poses.bin'),
    loadTextures(),
  ])
  const modelVAO = vao()
  buffer(ab, vertices)
  attrs([3, 3, 2, 4, 4, 4, 1])
  buffer(ib, indices)
  const instances = buffer(ab, maxObjects * 64)
  attrs([4, 4, 4, 4], 7, true)
  const groundVAO = vao()
  buffer(ab, land.verts)
  attrs([3])
  buffer(ib, land.faces)
  const fxVAO = vao()
  const effects = buffer(ab, maxFX * 48)
  attrs([4, 4, 4], 0, true)
  gl.bindVertexArray(null)

  // A matrix occupies four texels. Pad only the final row to avoid any out-of-range fetches.
  const rows = Math.ceil(frames.byteLength / (1024 * 16))
  const data = new Float32Array(rows * 4096)
  data.set(new Float32Array(frames))
  texture(0, tex2, 1024, rows, gl.RGBA32F, 1, 1, false)
  gl.texSubImage2D(tex2, 0, 0, 0, 1024, rows, gl.RGBA, gl.FLOAT, data)
  texture(3, tex2, land.canvas.width, land.canvas.height, gl.RGBA8)
  gl.texSubImage2D(tex2, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, land.canvas)
  const runes = runeTextures()
  texture(5, array, 256, 256, gl.RGBA8, runes.length)
  runes.forEach((tex, i) =>
    gl.texSubImage3D(array, 0, 0, 0, i, 256, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, tex),
  )
  check('Poses and ground textures')

  function checked(label) {
    if (gl.checkFramebufferStatus(fb) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('Incomplete WebGL framebuffer: ' + label)
  }
  const depthMap = texture(4, tex2, shadowSize, shadowSize, gl.DEPTH_COMPONENT24)
  gl.texParameteri(tex2, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  gl.texParameteri(tex2, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
  const sun = gl.createFramebuffer()
  gl.bindFramebuffer(fb, sun)
  gl.framebufferTexture2D(fb, gl.DEPTH_ATTACHMENT, tex2, depthMap, 0)
  gl.drawBuffers([gl.NONE])
  gl.readBuffer(gl.NONE)
  checked('shadow')
  const main = gl.createFramebuffer(),
    bloom = gl.createFramebuffer()
  const depth = gl.createRenderbuffer()
  let width, height, bw, bh, color, glow
  function resize(w, h, dpr) {
    width = canvas.width = Math.round(w * dpr)
    height = canvas.height = Math.round(h * dpr)
    bw = Math.max(1, width >> 2)
    bh = Math.max(1, height >> 2)
    if (color) gl.deleteTexture(color)
    if (glow) gl.deleteTexture(glow)
    color = texture(6, tex2, width, height, colorFormat)
    glow = texture(7, tex2, bw, bh, colorFormat)
    gl.bindFramebuffer(fb, main)
    gl.framebufferTexture2D(fb, gl.COLOR_ATTACHMENT0, tex2, color, 0)
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height)
    gl.framebufferRenderbuffer(fb, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
    checked('scene')
    gl.bindFramebuffer(fb, bloom)
    gl.framebufferTexture2D(fb, gl.COLOR_ATTACHMENT0, tex2, glow, 0)
    checked('bloom')
    gl.bindFramebuffer(fb, null)
    check('Render targets')
  }

  function drawModels(draws) {
    gl.bindVertexArray(modelVAO)
    gl.bindBuffer(ab, instances)
    for (const [length, count, start, , first] of draws) {
      // WebGL 2 has no baseInstance argument. Shift the four instance attributes instead.
      for (let k = 0; k < 4; k++)
        gl.vertexAttribPointer(7 + k, 4, gl.FLOAT, false, 64, 64 * first + 16 * k)
      gl.drawElementsInstanced(gl.TRIANGLES, length, gl.UNSIGNED_INT, start * 4, count)
    }
  }
  function flush(params) {
    const { draws, count, particles } = drain()
    if (gl.isContextLost() || !width || !height) return
    gl.bindBuffer(ab, instances)
    if (count) gl.bufferSubData(ab, 0, meshList, 0, count * 16)
    gl.bindBuffer(ab, effects)
    if (particles) gl.bufferSubData(ab, 0, fxList, 0, particles * 12)

    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(true)
    gl.bindFramebuffer(fb, sun)
    gl.viewport(0, 0, shadowSize, shadowSize)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    shadow(params)
    drawModels(draws)

    gl.bindFramebuffer(fb, main)
    gl.viewport(0, 0, width, height)
    gl.clearColor(0.02, 0.06, 0.13, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    floor(params)
    gl.bindVertexArray(groundVAO)
    gl.drawElements(gl.TRIANGLES, land.faces.length, gl.UNSIGNED_INT, 0)
    mesh(params)
    drawModels(draws)

    gl.depthMask(false)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    fx(params)
    gl.bindVertexArray(fxVAO)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, particles)
    gl.disable(gl.BLEND)
    gl.disable(gl.DEPTH_TEST)
    gl.bindVertexArray(null)

    gl.bindFramebuffer(fb, bloom)
    gl.viewport(0, 0, bw, bh)
    brighten()
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindFramebuffer(fb, null)
    gl.viewport(0, 0, width, height)
    finish()
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  return {
    name: 'WebGL 2 · 3D',
    drawMesh,
    sprite,
    flush,
    resize,
    land: land.objects,
    models: pack.models,
  }
}
