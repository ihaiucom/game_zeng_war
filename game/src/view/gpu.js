// One dynamic instance buffer and one atlas for all actors, projectiles and effects.
// Coordinates in the queue are CSS pixels. Both backends consume the same stream.
const capacity = 8192,
  floats = 10
const shader = `
struct Vertex {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) opacity: f32,
}
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var<uniform> viewport: vec2f;

@vertex fn vs(@builtin(vertex_index) idx:u32, @location(0) rect:vec4f,
              @location(1) uv:vec4f, @location(2) params:vec2f) -> Vertex {
  let corner=vec2f(f32(idx & 1u),f32(idx >> 1u));
  let p=(corner-0.5)*rect.zw;
  let cs=cos(params.x);
  let sn=sin(params.x);
  let xy=rect.xy+vec2f(p.x*cs-p.y*sn,p.x*sn+p.y*cs);
  var out:Vertex;
  out.pos=vec4f(xy / viewport * vec2f(2.0,-2.0)+vec2f(-1.0,1.0),0.0,1.0);
  out.uv=(uv.xy+corner*uv.zw)/2048.0;
  out.opacity=params.y;
  return out;
}

@fragment fn fs(v:Vertex) -> @location(0) vec4f {
  return textureSample(image,linearSampler,v.uv)*v.opacity;
}`

async function webgpu(canvas, atlas, lost) {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw Error('WebGPU adapter unavailable')
  const device = await adapter.requestDevice()
  const format = navigator.gpu.getPreferredCanvasFormat()
  const module = device.createShaderModule({ code: shader })
  const blend = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
  const pipeline = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: {
      module,
      entryPoint: 'vs',
      buffers: [
        {
          arrayStride: floats * 4,
          stepMode: 'instance',
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x4' },
            { shaderLocation: 1, offset: 16, format: 'float32x4' },
            { shaderLocation: 2, offset: 32, format: 'float32x2' },
          ],
        },
      ],
    },
    primitive: { topology: 'triangle-strip' },
    fragment: { module, entryPoint: 'fs', targets: [{ format, blend: { color: blend, alpha: blend } }] },
  })
  const texture = device.createTexture({
    size: [2048, 2048],
    format: 'rgba8unorm',
    usage:
      GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  })
  device.queue.copyExternalImageToTexture(
    { source: atlas.canvas },
    { texture, premultipliedAlpha: true },
    [2048, 2048],
  )
  const buf = device.createBuffer({
    size: capacity * floats * 4,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.VERTEX,
  })
  const uniform = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.UNIFORM,
  })
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: texture.createView() },
      { binding: 1, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }) },
      { binding: 2, resource: { buffer: uniform } },
    ],
  })
  const ctx = canvas.getContext('webgpu')
  ctx.configure({ device, format, alphaMode: 'premultiplied' })
  device.lost.then(({ reason }) => {
    if (reason !== 'destroyed') lost()
  })
  return {
    name: 'WebGPU',
    dispose() {
      ctx.unconfigure()
      device.destroy()
    },
    resize(w, h) {
      device.queue.writeBuffer(uniform, 0, new Float32Array([w, h]))
    },
    flush(data, n) {
      device.queue.writeBuffer(buf, 0, data, 0, n)
      const encoder = device.createCommandEncoder()
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: ctx.getCurrentTexture().createView(),
            loadOp: 'clear',
            clearValue: [0, 0, 0, 0],
            storeOp: 'store',
          },
        ],
      })
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, group)
      pass.setVertexBuffer(0, buf)
      pass.draw(4, n / floats)
      pass.end()
      device.queue.submit([encoder.finish()])
    },
  }
}
function fallback(canvas, atlas) {
  const c = canvas.getContext('2d')
  let density
  return {
    name: 'Canvas 2D',
    resize(w) {
      density = canvas.width / w
    },
    flush(a, n) {
      c.resetTransform()
      c.clearRect(0, 0, canvas.width, canvas.height)
      for (let j = 0; j < n; j += floats) {
        const w = a[j + 2],
          h = a[j + 3],
          rot = a[j + 8]
        const cs = Math.cos(rot) * density,
          sn = Math.sin(rot) * density
        c.setTransform(cs, sn, -sn, cs, a[j] * density, a[j + 1] * density)
        c.globalAlpha = a[j + 9]
        c.drawImage(atlas.canvas, a[j + 4], a[j + 5], a[j + 6], a[j + 7], -w / 2, -h / 2, w, h)
      }
    },
  }
}

export async function batch(canvas, atlas) {
  let backend
  let view
  function useCanvas() {
    const copy = canvas.cloneNode()
    canvas.replaceWith(copy)
    canvas = copy
    backend = fallback(canvas, atlas)
    if (view) backend.resize(...view)
  }
  try {
    backend = await webgpu(canvas, atlas, useCanvas)
  } catch (e) {
    console.warn('WebGPU unavailable', e)
    useCanvas()
  }
  const a = new Float32Array(capacity * floats)
  let n = 0
  return {
    dispose() {
      backend.dispose?.()
    },
    get name() {
      return backend.name
    },
    resize(w, h, density) {
      canvas.width = Math.round(w * density)
      canvas.height = Math.round(h * density)
      view = [w, h]
      backend.resize(w, h)
    },
    draw(key, x, y, k = 1, alpha = 1, angle = 0, w, h) {
      const s = atlas.sprites[key]
      if (n >= a.length || alpha <= 0) return
      a[n++] = x
      a[n++] = y - s.base * k
      a[n++] = w ?? s.size * k
      a[n++] = h ?? s.size * k
      a[n++] = s.x
      a[n++] = s.y
      a[n++] = atlas.pixels
      a[n++] = atlas.pixels
      a[n++] = angle
      a[n++] = Math.min(alpha, 1)
    },
    flush() {
      backend.flush(a, n)
      n = 0
    },
  }
}
