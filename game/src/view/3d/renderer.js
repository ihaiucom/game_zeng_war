import { shaders, effects, grading } from './shaders.js'
import { landscape, runeTextures } from './land.js'
const hdr = 'rgba16float',
  depth = 'depth24plus'
const maxObjects = 6000,
  maxFX = 4096

function layout(array) {
  let bytes = 0
  const attributes = array.map((count, shaderLocation) => {
    const offset = bytes
    bytes += 4 * count
    return { format: 'float32' + (count === 1 ? '' : 'x' + count), shaderLocation, offset }
  })
  return { arrayStride: bytes, attributes }
}
async function get(file, json = false) {
  const response = await fetch('/assets/' + file + '?pack=3')
  if (!response.ok) throw Error('Missing local pack: ' + file)
  return json ? response.json() : response.arrayBuffer()
}
export async function renderer(map, canvas) {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw Error('WebGPU unavailable')
  const device = await adapter.requestDevice()
  const pack = await get('pack.json', true)
  const land = landscape(map)
  const format = navigator.gpu.getPreferredCanvasFormat()
  const queue = device.queue
  const U = GPUBufferUsage,
    T = GPUTextureUsage,
    S = GPUShaderStage
  function buffer(data, usage) {
    const b = device.createBuffer({ size: data.byteLength || data, usage: usage | U.COPY_DST })
    if (data.byteLength) queue.writeBuffer(b, 0, data)
    return b
  }
  function texture(w, h, n = 1, fmt = 'rgba8unorm', levels = 1) {
    return device.createTexture({
      size: [w, h, n],
      format: fmt,
      mipLevelCount: levels,
      usage: T.TEXTURE_BINDING | T.RENDER_ATTACHMENT | (fmt === depth ? 0 : T.COPY_DST),
    })
  }
  function group(pipeline, id, resources) {
    return device.createBindGroup({
      layout: pipeline.getBindGroupLayout(id),
      entries: resources.map((r, binding) => ({
        binding,
        resource: r instanceof GPUBuffer ? { buffer: r } : r,
      })),
    })
  }
  const shader = async (code) => {
    const module = device.createShaderModule({ code })
    const info = await module.getCompilationInfo()
    const errors = info.messages.filter((m) => m.type === 'error')
    if (errors.length)
      throw Error(
        errors
          .map((m) => m.lineNum + ' ' + m.message)
          .join('\n')
          .slice(0, 1000),
      )
    return module
  }
  const sampler = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  })
  const clamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })
  const module = await shader(shaders)
  const fx = await shader(effects),
    post = await shader(grading)
  const down = await shader(`
    @group(0) @binding(0) var img:texture_2d<f32>;
    @group(0) @binding(1) var s:sampler;
    @vertex fn vs(@builtin(vertex_index)i:u32)->@builtin(position) vec4f{
      return vec4f(f32((i<<1u)&2u)*2.-1.,f32(i&2u)*2.-1.,0,1);
    }
    @fragment fn fs(@builtin(position)p:vec4f)->@location(0) vec4f{
      return textureSample(img,s,p.xy*2./vec2f(textureDimensions(img)));
    }`)
  const mipper = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module: down, entryPoint: 'vs' },
    fragment: { module: down, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
  })
  const colors = texture(512, 512, pack.materials.length, 'rgba8unorm', 6)
  const details = texture(512, 512, pack.materials.length, 'rgba8unorm', 6)
  function drawScreen(encoder, view, pipeline, bindings) {
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindings)
    pass.draw(3)
    pass.end()
  }
  async function upload(t, name, i) {
    const response = await fetch('/assets/' + name + i + '.webp?pack=3')
    const b = await createImageBitmap(await response.blob(), {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    })
    queue.copyExternalImageToTexture({ source: b }, { texture: t, origin: [0, 0, i] }, [512, 512])
    b.close()
    const encoder = device.createCommandEncoder()
    const view = (level) =>
      t.createView({
        dimension: '2d',
        baseArrayLayer: i,
        arrayLayerCount: 1,
        baseMipLevel: level,
        mipLevelCount: 1,
      })
    for (let j = 1; j < 6; j++)
      drawScreen(encoder, view(j), mipper, group(mipper, 0, [view(j - 1), clamp]))
    queue.submit([encoder.finish()])
  }
  const uploads = async () => {
    for (let i = 0; i < pack.materials.length; i += 6)
      await Promise.all(
        pack.materials
          .slice(i, i + 6)
          .flatMap((_, j) => [upload(colors, 'c', i + j), upload(details, 'n', i + j)]),
      )
  }
  const [geom, tri, frames] = await Promise.all([
    get('vertices.bin'),
    get('indices.bin'),
    get('poses.bin'),
    uploads(),
  ])
  const vertices = buffer(geom, U.VERTEX),
    indices = buffer(tri, U.INDEX),
    bones = buffer(frames, U.STORAGE)
  const ground = buffer(land.verts, U.VERTEX),
    groundIdx = buffer(land.faces, U.INDEX)
  const uniform = buffer(64, U.UNIFORM),
    objects = buffer(64 * maxObjects, U.STORAGE),
    particles = buffer(48 * maxFX, U.VERTEX)
  const mask = texture(1800, 1800)
  queue.copyExternalImageToTexture({ source: land.canvas }, { texture: mask }, [1800, 1800])
  const runes = runeTextures()
  const overlay = texture(256, 256, runes.length)
  runes.forEach((source, i) =>
    queue.copyExternalImageToTexture({ source }, { texture: overlay, origin: [0, 0, i] }, [256, 256]),
  )
  const binding = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: S.VERTEX | S.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: S.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: S.VERTEX | S.FRAGMENT, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: S.FRAGMENT, texture: { viewDimension: '2d-array' } },
      { binding: 4, visibility: S.FRAGMENT, sampler: {} },
      { binding: 5, visibility: S.FRAGMENT, texture: { viewDimension: '2d-array' } },
      { binding: 6, visibility: S.FRAGMENT, texture: {} },
    ],
  })
  const sunLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: S.FRAGMENT, texture: { sampleType: 'depth' } },
      { binding: 1, visibility: S.FRAGMENT, sampler: { type: 'comparison' } },
    ],
  })
  const normalLayout = device.createPipelineLayout({ bindGroupLayouts: [binding, sunLayout] })
  const shadowLayout = device.createPipelineLayout({ bindGroupLayouts: [binding] })
  const meshLayout = layout([3, 3, 2, 4, 4, 4, 1])
  const z = { depthWriteEnabled: true, depthCompare: 'less-equal', format: depth }
  const build = (
    mod,
    vert,
    frag,
    targets,
    buffers = [],
    depthStencil = undefined,
    layout = 'auto',
    topology = 'triangle-list',
  ) =>
    device.createRenderPipelineAsync({
      layout,
      vertex: { module: mod, entryPoint: vert, buffers },
      fragment: { module: mod, entryPoint: frag, targets },
      primitive: { topology },
      depthStencil,
    })
  const color = [{ format: hdr }]
  const blend = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
  const [mesh, shadow, floor, sparks, extract, grade] = await Promise.all([
    build(module, 'vs', 'fs', color, [meshLayout], z, normalLayout),
    build(module, 'depthVS', 'depthFS', [], [meshLayout], z, shadowLayout),
    build(module, 'floorVS', 'floorFS', color, [layout([3])], z, normalLayout),
    build(
      fx,
      'vs',
      'fs',
      [{ format: hdr, blend: { color: blend, alpha: blend } }],
      [{ ...layout([4, 4, 4]), stepMode: 'instance' }],
      { ...z, depthWriteEnabled: false },
      'auto',
      'triangle-strip',
    ),
    build(post, 'vs', 'pre', color),
    build(post, 'vs', 'post', [{ format }]),
  ])
  const shadowSize = matchMedia('(pointer:coarse)').matches ? 1024 : 2048
  const light = texture(shadowSize, shadowSize, 1, depth).createView()
  const sceneGroup = group(mesh, 0, [
    uniform,
    bones,
    objects,
    colors.createView(),
    sampler,
    details.createView(),
    mask.createView(),
  ])
  const sun = group(mesh, 1, [
    light,
    device.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' }),
  ])
  const fxGroup = group(sparks, 0, [uniform, overlay.createView(), clamp])
  const ctx = canvas.getContext('webgpu')
  ctx.configure({ device, format, alphaMode: 'opaque' })
  let colorTarget, bloom, zTarget, bloomGroup, finalGroup
  const meshList = new Float32Array(maxObjects * 16),
    fxList = new Float32Array(maxFX * 12)
  const lists = Object.fromEntries(Object.keys(pack.models).map((k) => [k, []]))
  let n = 0
  function resize(width, height, dpr) {
    const w = Math.round(width * dpr),
      h = Math.round(height * dpr)
    canvas.width = w
    canvas.height = h
    for (const tex of [colorTarget, bloom, zTarget]) tex?.destroy()
    colorTarget = texture(w, h, 1, hdr)
    bloom = texture(Math.max(1, w >> 2), Math.max(1, h >> 2), 1, hdr)
    zTarget = texture(w, h, 1, depth)
    bloomGroup = device.createBindGroup({
      layout: extract.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: colorTarget.createView() },
        { binding: 2, resource: clamp },
      ],
    })
    finalGroup = group(grade, 0, [colorTarget.createView(), bloom.createView(), clamp])
  }
  function drawMesh(
    key,
    x,
    y,
    z,
    angle,
    scale,
    color,
    tag = 0,
    clip = 'stand',
    time = 0,
    chill = 0,
    height = 1,
  ) {
    const m = pack.models[key],
      seq = m.clips[clip] || Object.values(m.clips)[0]
    const frame = ((time % seq.duration) / seq.duration) * seq.samples
    const a = Math.floor(frame)
    const base = m.offset + seq.offset
    lists[key].push(
      x,
      y,
      z,
      scale,
      Math.cos(angle),
      Math.sin(angle),
      base + a * m.count,
      base + ((a + 1) % seq.samples) * m.count,
      color[0],
      color[1],
      color[2],
      frame - a,
      tag,
      chill,
      height,
      0,
    )
  }
  function sprite(type, x, y, z, w, h, color, alpha = 1, angle = 0, extra = 0) {
    if (n >= maxFX || alpha <= 0) return
    fxList.set([x, y, z, w, color[0], color[1], color[2], alpha, h, angle, type, extra], n++ * 12)
  }
  function flush(params) {
    queue.writeBuffer(uniform, 0, params)
    let count = 0
    const draws = []
    for (const [key, arr] of Object.entries(lists)) {
      if (!arr.length) continue
      const m = pack.models[key]
      const amount = arr.length / 16
      if (count + amount <= maxObjects) {
        meshList.set(arr, count * 16)
        draws.push([m.length, amount, m.index, 0, count])
        count += amount
      }
      arr.length = 0
    }
    queue.writeBuffer(objects, 0, meshList, 0, count * 16)
    queue.writeBuffer(particles, 0, fxList, 0, n * 12)
    const encoder = device.createCommandEncoder()
    const depthPass = (view) => ({
      view,
      depthClearValue: 1,
      depthLoadOp: 'clear',
      depthStoreOp: 'store',
    })
    const first = encoder.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: depthPass(light),
    })
    first.setPipeline(shadow)
    first.setBindGroup(0, sceneGroup)
    first.setVertexBuffer(0, vertices)
    first.setIndexBuffer(indices, 'uint32')
    for (const args of draws) first.drawIndexed(...args)
    first.end()
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: colorTarget.createView(),
          loadOp: 'clear',
          clearValue: [0.02, 0.06, 0.13, 1],
          storeOp: 'store',
        },
      ],
      depthStencilAttachment: depthPass(zTarget.createView()),
    })
    pass.setPipeline(floor)
    pass.setBindGroup(0, sceneGroup)
    pass.setBindGroup(1, sun)
    pass.setVertexBuffer(0, ground)
    pass.setIndexBuffer(groundIdx, 'uint32')
    pass.drawIndexed(land.faces.length)
    pass.setPipeline(mesh)
    pass.setVertexBuffer(0, vertices)
    pass.setIndexBuffer(indices, 'uint32')
    for (const args of draws) pass.drawIndexed(...args)
    pass.setPipeline(sparks)
    pass.setBindGroup(0, fxGroup)
    pass.setVertexBuffer(0, particles)
    pass.draw(4, n)
    pass.end()
    drawScreen(encoder, bloom.createView(), extract, bloomGroup)
    drawScreen(encoder, ctx.getCurrentTexture().createView(), grade, finalGroup)
    queue.submit([encoder.finish()])
    n = 0
  }
  device.lost.then(() => location.reload())
  return {
    name: 'WebGPU · 3D',
    resize,
    drawMesh,
    sprite,
    flush,
    land: land.objects,
    models: pack.models,
  }
}
