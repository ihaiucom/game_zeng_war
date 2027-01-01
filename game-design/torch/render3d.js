'use strict'
// 单个透明 WebGL2 画布负责整个战场的单位。每个模型只上传一次，顶点着色器做骨骼蒙皮。
const Torch3D = (() => {
  const canvas = document.getElementById('units3d')
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    depth: true,
    powerPreference: 'low-power',
  })
  const vertex = `#version 300 es
 precision highp float;
 precision highp int;
 layout(location=0) in vec3 point;
 layout(location=1) in vec3 normal;
 layout(location=2) in vec2 tex;
 layout(location=3) in vec4 tangent;
 layout(location=4) in vec4 joints;
 layout(location=5) in vec4 weights;
 layout(location=6) in float layer;
 uniform highp sampler2D poses;
 uniform ivec2 offsets;
 uniform float phase;
 uniform vec4 place; // 世界空间中的脚底坐标与模型缩放
 uniform mat4 vp;
 uniform vec3 ambient;
 uniform vec3 rotation; // 朝向、模型脚底高度
 uniform vec2 lean;
 out vec3 uv;
 out vec3 N,T;
 out float hand,high;
 mat4 bone(int i){
   ivec2 p=ivec2((i & 255)*4,i>>8);
   return mat4(texelFetch(poses,p,0),texelFetch(poses,p+ivec2(1,0),0),
      texelFetch(poses,p+ivec2(2,0),0),texelFetch(poses,p+ivec2(3,0),0));
 }
 mat4 skin(int first){
   ivec4 j=ivec4(joints)+first;
   if(weights.x>.999)return bone(j.x);
   mat4 m=bone(j.x)*weights.x+bone(j.y)*weights.y;
   if(weights.z>0.)m+=bone(j.z)*weights.z;
   if(weights.w>0.)m+=bone(j.w)*weights.w;
   return m;
 }
 vec3 turn(vec3 p) {
   if (lean.y!=0.) p.xz=mat2(lean.x,lean.y,-lean.y,lean.x)*p.xz;
   return vec3(dot(p.xy,rotation.xy),p.x*rotation.y-p.y*rotation.x,p.z);
 }
 void main(){
   mat4 m=skin(offsets.x);
   if(phase>.0001)m=m*(1.-phase)+skin(offsets.y)*phase;
   vec3 p=turn((m*vec4(point,1.)).xyz-vec3(0.,0.,rotation.z));
   vec3 local=vec3(p.x,-p.y,p.z)*place.w;
   if(ambient.x>0.)local.x+=ambient.y*max(local.z,0.)*.023*sin(ambient.z*1.22+place.x*8.+p.z*.04);
   gl_Position=vp*vec4(place.xyz+local,1.);
   uv=vec3(tex,layer);
   N=turn(mat3(m)*normal);
   T=turn(mat3(m)*tangent.xyz);
   hand=-tangent.w;
   high=clamp(.6+p.z*place.w*6.,.48,1.);
 }`
  const fragment = `#version 300 es
 precision highp float;
 precision highp sampler2DArray;
 uniform sampler2DArray colors,details;
 uniform vec3 ambient;
 uniform vec3 team;
 uniform vec3 state; // 受击、冰冻或石化、不透明度
 uniform float poison;
 in vec3 uv,N,T;
 in float hand, high;
 out vec4 color;
 void main(){
   vec4 base=texture(colors,uv);
   if(base.a<.44)discard;
   vec4 d=texture(details,uv);
   vec3 t=normalize(T), n=normalize(N);
   vec2 xy=(d.rg-.5)*1.55;
   n=normalize(n*sqrt(max(.05,1.-dot(xy,xy)))+t*xy.x+cross(n,t)*hand*xy.y);
   vec3 L=normalize(vec3(-.52,-.44,1.)),V=vec3(0.,.886,.464);
   float lit=max(0.,dot(L,n)), f=abs(dot(V,n)),rim=pow(1.-min(1.,f),3.);
   float spec=pow(max(dot(n,normalize(L+V)),0.),mix(55.,9.,d.a));
   float v=dot(base.rgb,vec3(.25,.60,.15));
   vec3 dye=.14+team*.39;
   vec3 pigment=max(base.rgb*1.28-v*.28,vec3(0.));
   vec3 paint=mix(pigment,mix(base.rgb,vec3(v),.24)*dye,d.b);
   vec3 light=vec3(.32,.40,.56)*(.8+.28*n.z)+vec3(1.32,1.21,1.)*lit+
     vec3(.5,.42,.32)*f*(1.-.65*lit);
   vec3 rgb=paint*paint*light*high+paint*.075;
   rgb+=vec3(1.,.9,.75)*spec*(1.-d.a)*.37+dye*dye*(d.b*(.025+.16*v)+rim*.23)+vec3(.032,.045,.06)*rim;
   rgb/=1.+.43*max(max(rgb.r,max(rgb.g,rgb.b))-.55,0.);
   if(state.y<0.){
     float grain=fract(52.982*fract(dot(floor(uv.xy*282.),vec2(.06711,.00584))));
     float rock=.032+lit*.26+rim*.045+grain*.039+dot(base.rgb,vec3(.023,.048,.009));
     rgb=mix(rgb,vec3(.92,.965,1.)*rock,-state.y);
   }
   else rgb=mix(rgb,vec3(.08,.68,1.4)*(.34+dot(rgb,vec3(.3,.56,.14))+rim*.3),state.y);
   rgb=sqrt(clamp(rgb*(2.51*rgb+.03)/(rgb*(2.43*rgb+.59)+.14),0.,1.));
   rgb*=mix(vec3(1.),vec3(.53,1.,.49),poison);
   rgb=mix(rgb,vec3(1.,.92,.76),state.x*.68);
   if(ambient.x>0.){
     float luminance=dot(rgb,vec3(.25,.58,.17));
     vec3 tone=ambient.x<1.5?vec3(.74,.8,.62):ambient.x<2.5?vec3(.75,.87,1.06):vec3(1.,.67,.51);
     rgb=mix(rgb,vec3(luminance),.3)*tone+(ambient.x<1.5?vec3(.055,.071,.047):ambient.x<2.5?vec3(.10,.17,.24):vec3(.07,.035,.023));
     if(ambient.x>4.5)rgb=rgb*vec3(.95,.87,1.28)+vec3(.09,.04,.12);
     else if(ambient.x>3.5)rgb=vec3(luminance)*vec3(.62,.84,1.)+vec3(.10,.18,.23);
     else if(ambient.x>2.5)rgb+=vec3(.085,.018,.002)*(.8+.16*sin(ambient.z*5.));
   }
   color=vec4(rgb*state.z,state.z);
 }`
  let program,
    terrain,
    effects,
    ready = false

  const reduced = matchMedia('(prefers-reduced-motion: reduce)')

  const uniforms = {}
  const assets = new Map(),
    loading = new Map()
  function init() {
    if (!gl || !window.DecompressionStream) return
    program = gl.createProgram()
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, src)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    for (const name of [
      'vp',
      'place',
      'rotation',
      'team',
      'phase',
      'offsets',
      'state',
      'ambient',
      'lean',
      'poison',
    ])
      uniforms[name] = gl.getUniformLocation(program, name)
    ;['poses', 'colors', 'details'].forEach((name, i) =>
      gl.uniform1i(gl.getUniformLocation(program, name), i)
    )
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.clearColor(0, 0, 0, 0)
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
    terrain = Terrain.create(gl)
    effects = null
    fxJob = null
    ready = true
  }
  function bytes(text) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text)
    const raw = atob(text),
      out = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
    return out
  }
  function parsePack(raw) {
    const text = new TextDecoder().decode(raw)
    return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  }
  // 小动作包与网格同时请求。慢网、离线或版本不一致时照常使用主包的攻击动作。
  async function castPose(id, signal) {
    if (id.startsWith('stage/') || !castKeys.has(id.split('/')[1])) return null
    const { count, samples, source, duration, poses } = await TorchCache.load(
      'art/cast/' + id + '.js', parsePack, { signal, priority: 'low' }
    )
    const stream = new Blob([bytes(poses)]).stream().pipeThrough(new DecompressionStream('deflate'))
    const frames = new Float32Array(await new Response(stream).arrayBuffer())
    if (frames.length !== count * samples * 16) return null
    return { count, samples, source, duration, frames }
  }
  async function upload(data, pose) {
    const { mesh, textures, frameBytes, vertexBytes, clips, min, size, count, length } = data
    const stream = new Blob([bytes(mesh)]).stream().pipeThrough(new DecompressionStream('deflate'))
    const [buf, bitmaps, cast] = await Promise.all([
      new Response(stream).arrayBuffer(),
      Promise.all(
        textures.flat().map((s) =>
          createImageBitmap(new Blob([bytes(s)], { type: 'image/webp' }), {
            premultiplyAlpha: 'none',
            colorSpaceConversion: 'none',
          })
        )
      ),
      pose,
    ])
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    function buffer(target, body) {
      const b = gl.createBuffer()
      gl.bindBuffer(target, b)
      gl.bufferData(target, body, gl.STATIC_DRAW)
      return b
    }
    const vbo = buffer(gl.ARRAY_BUFFER, new Uint8Array(buf, 0, vertexBytes))
    const ibo = buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(buf, vertexBytes + frameBytes, length))
    let offset = 0
    ;[3, 3, 2, 4, 4, 4, 1].forEach((n, i) => {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 84, offset)
      offset += n * 4
    })
    gl.bindVertexArray(null)
    const maps = [gl.createTexture(), gl.createTexture(), gl.createTexture()]
    const extra = cast?.count === count ? cast.frames : null
    const rows = Math.ceil((frameBytes + (extra?.byteLength || 0)) / (1024 * 16)),
      floats = new Float32Array(rows * 4096)
    floats.set(new Float32Array(buf, vertexBytes, frameBytes / 4))
    if (extra) {
      floats.set(extra, frameBytes / 4)
      clips.spell = {
        offset: frameBytes / 64,
        duration: cast.duration,
        source: cast.source,
        samples: cast.samples,
      }
    }
    const tex = gl.TEXTURE_2D,
      arr = gl.TEXTURE_2D_ARRAY
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(tex, maps[0])
    gl.texStorage2D(tex, 1, gl.RGBA32F, 1024, rows)
    gl.texSubImage2D(tex, 0, 0, 0, 1024, rows, gl.RGBA, gl.FLOAT, floats)
    gl.texParameteri(tex, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(tex, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    const side = bitmaps[0].width
    for (let i = 0; i < 2; i++) {
      gl.activeTexture(gl.TEXTURE1 + i)
      gl.bindTexture(arr, maps[1 + i])
      gl.texStorage3D(arr, 6, gl.RGBA8, side, side, textures.length)
      for (let j = 0; j < textures.length; j++) {
        const bitmap = bitmaps[2 * j + i]
        gl.texSubImage3D(arr, 0, 0, 0, j, side, side, 1, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
        bitmap.close()
      }
      gl.generateMipmap(arr)
      gl.texParameteri(arr, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(arr, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    }
    return { vao, vbo, ibo, maps, min, size, clips, count, length }
  }
  function release(m) {
    gl.deleteVertexArray(m.vao)
    gl.deleteBuffer(m.vbo)
    gl.deleteBuffer(m.ibo)
    for (const texture of m.maps) gl.deleteTexture(texture)
  }
  let fxJob = null,
    pending = false,
    degraded = false
  const local = location.protocol === 'file:'
  // 共享特效包直到第一次进入战场或打开动态展台才需要。
  function ensureEffects() {
    if (fxJob) return fxJob
    fxJob = (async () => {
      if (typeof effectAssets === 'undefined' && !local) {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 24000)
        try {
          globalThis.effectAssets = await TorchCache.load('art/mesh/effects.js', parsePack, { signal: controller.signal })
        } finally {
          clearTimeout(timer)
        }
      } else if (typeof effectAssets === 'undefined') {
        const script = document.createElement('script')
        script.src = 'art/mesh/effects.js'
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('特效加载超时')), 24000)
          script.onload = () => {
            clearTimeout(timer)
            resolve()
          }
          script.onerror = () => {
            clearTimeout(timer)
            reject(Error('特效包暂不可用'))
          }
          document.head.append(script)
        }).finally(() => script.remove())
      }
      effects = BattleFX.create(gl)
      await effects.loaded
    })().catch((e) => {
      fxJob = null
      throw e
    })
    return fxJob
  }
  const queue = []
  let inFlight = 0
  function prune() {
    for (const [id, item] of loading)
      if (!demand.has(id)) {
        loading.delete(id)
        item.abort?.()
        item.resolve()
      }
  }
  function pump() {
    while (queue.length && inFlight < 3) {
      const [id, job] = queue.shift()
      if (loading.get(id) !== job || !demand.has(id)) {
        job.resolve()
        continue
      }
      inFlight++
      job.promise.then(finish, finish)
      function finish() {
        inFlight--
        pump()
      }
      if (local) {
        const script = document.createElement('script')
        script.src = 'art/mesh/' + id + '.js'
        script.onerror = () => job.reject(Error(id))
        job.abort = () => script.remove()
        script.onload = () => script.remove()
        document.head.append(script)
      } else fetchModel(id, job)
    }
  }
  async function fetchModel(id, job) {
    for (let i = 0; i < 2 && loading.get(id) === job; i++) {
      const controller = new AbortController()
      job.abort = () => controller.abort()
      const timer = setTimeout(job.abort, 18000)
      const casting = castPose(id, controller.signal).catch(() => null)
      try {
        const value = await TorchCache.load('art/mesh/' + id + '.js', parsePack, { signal: controller.signal })
        if (loading.get(id) !== job) return
        // 主包到达后最多额外等 350 毫秒，不因可选动作导致资源加载失败。
        const timeout = new Promise((resolve) => setTimeout(() => resolve(null), 350))
        const pose = Promise.race([casting, timeout]).finally(() => controller.abort())
        supply(id, value, pose)
        return
      } catch (e) {
        controller.abort()
        if (i || loading.get(id) !== job) return job.reject(e)
        await new Promise((r) => setTimeout(r, 400))
      } finally {
        clearTimeout(timer)
      }
    }
  }
  function supply(id, object, pose) {
    const request = loading.get(id)
    if (!request) return
    if (!demand.has(id)) return request.resolve()
    upload(object, pose)
      .then((model) => {
        if (loading.get(id) !== request || !demand.has(id)) release(model)
        else assets.set(id, model)
        request.resolve()
      })
      .catch(request.reject)
  }
  function load(id) {
    if (assets.has(id)) return Promise.resolve()
    if (loading.has(id)) return loading.get(id).promise
    const item = {}
    item.promise = new Promise((resolve, reject) => {
      item.resolve = resolve
      item.reject = reject
    }).finally(() => {
      if (loading.get(id) === item) loading.delete(id)
    })
    loading.set(id, item)
    queue.push([id, item])
    pump()
    return item.promise
  }
  let actors = [],
    demand = new Set(),
    version = 0,
    clock = 0,
    active = false
  let lastPrep = 0,
    frameId = 0,
    compact = false
  let stageWidth = 0,
    stageHeight = 0
  let resolution = 1,
    elapsedMs = 0,
    samples = 0,
    lastTick = 0
  // 只在手机持续作战且帧间隔偏长时降低渲染分辨率，UI 始终保持原分辨率。
  function adaptResolution() {
    if (!mobileDefault || !active || exhibit || !overlay.hidden) return
    const now = performance.now(),
      dt = now - lastTick
    lastTick = now
    if (dt > 180 || dt <= 0) return
    elapsedMs += dt
    samples++
    if (elapsedMs < 2200) return
    const average = elapsedMs / samples
    const next =
      average > 20.5
        ? Math.max(0.66, resolution - 0.1)
        : average < 17.4
          ? Math.min(1, resolution + 0.04)
          : resolution
    samples = elapsedMs = 0
    if (next !== resolution) {
      resolution = next
      resize()
    }
  }
  function resize() {
    if (!ready) return
    const { width, height } = canvas.getBoundingClientRect()
    if (!width || !height) return
    stageWidth = width
    stageHeight = height
    if (carried) carried.rect = field.getBoundingClientRect()
    compact = phone.offsetWidth / phone.offsetHeight >= 0.54
    const cap = classicModels() ? 880 : 1440
    const scale = resolution * Math.min(cap / width, Math.max(1.5, devicePixelRatio))
    const w = Math.round(width * scale),
      h = Math.round(height * scale)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      gl.viewport(0, 0, w, h)
    }
  }
  function pose(actor, now, dt) {
    const { u, m } = actor,
      f = u.fight
    const death = f?.death
    const rock = f?.effects.get('stone'),
      whirlwindTag = f?.effects.get('whirl')
    let name = 'stand',
      phase = (now * 1000 + u.id * 331) / m.clips.stand.duration
    if (death) {
      name = 'death'
      phase = Math.min(1, (clock - death.time) / death.duration)
    } else if (rock && m.clips.spell) {
      name = 'spell'
      phase = stonePose(clock - rock.start).progress
    } else if (whirlwindTag && m.clips.spell) {
      name = 'spell'
      phase = spinPhase(clock - whirlwindTag.start, m.clips.spell)
    } else if (f && f.swingAt != null && clock - f.swingAt < 0.9) {
      name = f.casting && m.clips.spell && u.key !== 'Obla' && u.key !== 'ugar' ? 'spell' : 'attack'
      phase = (clock - f.swingAt) / 0.9
    } else if (f?.el.classList.contains('walk')) {
      name = 'walk'
      phase = clock / 0.74
    }
    const at = f || actor.home
    // 布阵时双方朝向对方半场，边路略朝中线收拢。开战后再转向各自的目标。
    let heading = Math.atan2(u.enemy ? 48 : -48, (50 - at.x) * 0.82)
    if (f?.target?.fight && !death) {
      const target = camera.world(f.target.fight),
        self = camera.world(at)
      const dx = target[0] - self[0],
        dy = self[1] - target[1]
      if (Math.hypot(dx, dy) > 0.001) heading = Math.atan2(dy, dx)
    }
    if (actor.angle == null) actor.angle = heading
    if (!death && !rock && !whirlwindTag && !(f?.stun > clock)) {
      const diff = heading - actor.angle
      actor.angle += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, dt * 15)
    }
    const clip = m.clips[name]
    const index = death || rock ? phase * (clip.samples - 1) : (phase % 1) * clip.samples
    let a = clip.offset + Math.floor(index) * m.count
    let b = clip.offset + ((Math.floor(index) + 1) % clip.samples) * m.count
    let mix = index % 1
    if (actor.motion !== name) {
      actor.from = actor.bone
      actor.changed = now
      actor.motion = name
    }
    if (actor.from != null && now - actor.changed < 0.09) {
      b = a
      a = actor.from
      mix = (now - actor.changed) / 0.09
    }
    if (!death && (f?.stun > clock || (rock && !m.clips.spell)) && actor.bone != null) {
      a = actor.bone
      mix = 0
    }
    actor.bone = mix < 0.5 ? a : b
    actor.a = a / m.count
    actor.b = b / m.count
    actor.mix = mix
    gl.uniform2i(uniforms.offsets, a, b)
    gl.uniform1f(uniforms.phase, mix)
  }
  function draw(actor, now, dt) {
    const { u, m, el } = actor,
      f = u.fight
    if (f?.death?.gone) return
    const at = f || actor.home,
      base = actor.dragPoint || camera.world(at)
    const h = unitBodyHeight(u, compact)
    const span = (h * growth(u) * camera.scale(at.y)) / 100
    const blood = f?.effects.get('blood'),
      rage = f?.effects.get('rage')
    const size = Math.max(
      blood ? BattleFX.swell(clock - blood.start, 0.3) : 1,
      rage ? BattleFX.swell(Math.min(clock - rage.start, rage.end - clock), 0.3) : 1
    )
    const s = (span * camera.w(base) * size) / m.size[2]
    actor.base = base
    actor.scale = s
    pose(actor, now, dt)
    const angle = actor.angle
    gl.uniform4f(uniforms.place, base[0], base[1], base[2] + (u.key === 'nhrw' ? 0.02 : 0), s)
    gl.uniform3f(uniforms.rotation, Math.cos(angle), Math.sin(angle), m.min[2])
    const flash = f && f.flashUntil > clock ? Math.min(1, (f.flashUntil - clock) * 8) : 0
    const alpha =
      f?.death?.alpha ??
      (el.classList.contains('picked') ? 0.3 : el.classList.contains('swap-target') ? 0.23 : 1)
    gl.uniform3f(
      uniforms.state,
      flash,
      f?.effects.has('stone')
        ? -stonePose(clock - f.effects.get('stone').start).stone
        : el.classList.contains('frozen')
          ? 0.88
          : 0,
      f?.effects.has('hide') ? 0.38 : alpha
    )
    if (u.enemy) gl.uniform3f(uniforms.team, 2.4, 0.13, 0.07)
    else gl.uniform3f(uniforms.team, 0.14, 0.6, 2.6)
    const toxin = f?.effects.get('poison')
    const rock = f?.effects.get('stone')
    if (!f?.death && rock && statue(actor, base, stonePose(clock - rock.start))) return
    drawGeometry(m, f?.lean, toxin?.art === 'venom' && !f.death ? venomTint(clock - toxin.start) : 0)
  }
  // Morph 尾段原网格没入地下，此时切换为资源库的 Stand Alternate 石像网格。
  function statue(actor, base, phase) {
    if (!phase || phase.progress < 0.72) return false
    const shape = assets.get(actor.id.replace('/ugar', '/ugrm'))
    if (!shape) return false
    const scale = (actor.m.size[2] * actor.scale) / shape.size[2]
    gl.uniform2i(uniforms.offsets, 0, 0)
    gl.uniform1f(uniforms.phase, 0)
    gl.uniform3f(uniforms.rotation, Math.cos(actor.angle), Math.sin(actor.angle), shape.min[2])
    gl.uniform4f(uniforms.place, ...base, scale)
    gl.uniform3f(uniforms.state, 0, -phase.stone * 0.93, 1)
    drawGeometry(shape)
    return true
  }
  function venomTint(age) {
    return BattleFX.swell(Math.min(age, venomSeconds - age), 1) - 1
  }
  function drawGeometry(m, lean = 0, tint = 0) {
    if (lean) gl.uniform2f(uniforms.lean, Math.cos(lean), Math.sin(lean))
    if (tint) gl.uniform1f(uniforms.poison, tint)
    gl.bindVertexArray(m.vao)
    for (let i = 0; i < 3; i++) {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(i === 0 ? gl.TEXTURE_2D : gl.TEXTURE_2D_ARRAY, m.maps[i])
    }
    gl.drawElements(gl.TRIANGLES, m.length, gl.UNSIGNED_SHORT, 0)
    if (lean) gl.uniform2f(uniforms.lean, 1, 0)
    if (tint) gl.uniform1f(uniforms.poison, 0)
  }
  function scenery() {
    const time = reduced.matches ? 0 : performance.now() / 1000
    const aspect = stageWidth / stageHeight
    terrain.draw(chapter, aspect, time)
    gl.useProgram(program)
    gl.uniformMatrix4fv(uniforms.vp, false, camera.matrix)
    gl.uniform2i(uniforms.offsets, 0, 0)
    gl.uniform1f(uniforms.phase, 0)
    gl.uniform3f(uniforms.team, 0.92, 0.57, 0.18)
    gl.uniform3f(uniforms.state, 0, 0, 1)
    for (const [name, x, y, h, angle, sway = 0] of Terrain.layout[chapter]) {
      const m = assets.get('stage/' + name)
      const s = (h / 100 / m.size[2]) * camera.w(camera.ground(0.5, y / 100))
      for (const side of [-1, 1]) {
        const a = side < 0 ? angle : Math.PI - angle
        const base = camera.ground(0.5 + side * (0.5 - x / 100), y / 100)
        gl.uniform4f(uniforms.place, ...base, s)
        gl.uniform3f(uniforms.rotation, Math.cos(a), Math.sin(a), m.min[2])
        gl.uniform3f(uniforms.ambient, chapter + 1, reduced.matches ? 0 : sway, time)
        drawGeometry(m)
      }
    }
    if (chapter === 2) terrain.draw(chapter, aspect, time, true)
  }
  let carried = null
  function carry(u) {
    if (carried?.temporary && !deployed().includes(carried.u)) {
      const id = carried.id
      demand.delete(id)
      prune()
      const m = assets.get(id)
      if (m) {
        release(m)
        assets.delete(id)
      }
    }
    carried = null
    ghost.hidden = false
    if (!u || !ready || degraded) return
    const id = (classicModels() ? 'classic/' : 'hd/') + u.key
    const actor = (carried = {
      u,
      id,
      temporary: !demand.has(id),
      el: ghost,
      home: point(u),
      rect: field.getBoundingClientRect(),
    })
    demand.add(id)
    load(id)
      .then(() => {
        if (carried !== actor) return
        actor.m = assets.get(id)
        ghost.hidden = !!(active && actor.m && actor.dragPoint)
      })
      .catch((e) => console.warn(e))
  }
  function pointer(x, y) {
    if (!carried) return
    const r = carried.rect,
      u = (x - r.left) / r.width,
      v = (y - r.top) / r.height
    const inside = u >= 0 && u <= 1 && v >= 0 && v < 1
    carried.dragPoint = inside ? camera.ground(u, Math.min(0.943, v + 0.029)) : null
    ghost.hidden = !!(inside && active && carried.m)
  }
  let previous = 0
  function renderStage() {
    if (exhibit || !active || !stageWidth || !stageHeight) return
    const now = mode === 'battle' ? clock : performance.now() / 1000
    const dt = Math.max(0, Math.min(0.1, now - previous))
    previous = now
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    scenery()
    if (pick) {
      // 布阵格是地表标记。覆盖边缘的岩石和台阶，仍被站在格上的单位遮挡。
      gl.clear(gl.DEPTH_BUFFER_BIT)
      effects.cells(grid.children)
    }
    effects.shadows(actors)
    gl.useProgram(program)
    gl.uniformMatrix4fv(uniforms.vp, false, camera.matrix)
    gl.uniform3f(uniforms.ambient, 0, 0, 0)
    for (const actor of actors) draw(actor, now, dt)
    if (carried?.dragPoint && carried.m && pick === carried.u) {
      gl.disable(gl.DEPTH_TEST)
      draw(carried, now, dt)
      gl.enable(gl.DEPTH_TEST)
    }
    effects.draw(now, chapter, reduced.matches, actors)
    gl.bindVertexArray(null)
  }
  function prepLoop(ms) {
    if (!active || mode === 'battle') return
    if (!document.hidden && overlay.hidden && ms - lastPrep >= (pick ? 14 : 32)) {
      lastPrep = ms
      renderStage()
    }
    frameId = requestAnimationFrame(prepLoop)
  }
  // 图鉴复用当前 GPU 上下文。翻页只保留当前展示模型，预览时战斗时钟不动。
  let exhibit = null
  function closePortrait() {
    if (!exhibit) return
    const prev = exhibit
    exhibit = null
    cancelAnimationFrame(prev.request)
    if (prev.borrowed) {
      demand.delete(prev.borrowed)
      prune()
      const m = assets.get(prev.borrowed)
      if (m) {
        release(m)
        assets.delete(prev.borrowed)
      }
    }
    if (prev.temporary) {
      demand.delete(prev.id)
      prune()
      const asset = assets.get(prev.id)
      if (asset) {
        release(asset)
        assets.delete(prev.id)
      }
    }
    if (canvas.parentNode !== field) {
      field.insertBefore(canvas, document.getElementById('army'))
      if (active) {
        resize()
        renderStage()
      }
    }
  }
  async function motion(name) {
    const p = exhibit
    if (!p) return
    const nonce = ++p.serial
    if (name === 'skill') {
      const foe = actors.find((a) => a.u.enemy !== p.enemy && assets.has(a.id))
      p.friendly = [
        'oshm',
        'nsth',
        'unec',
        'nnsw',
        'ospw',
        'Oshd',
        'Ekee',
        'hmpr',
        'nfsp',
        'Hpal',
        'edoc',
        'odoc',
      ].includes(p.key)
      const id =
        p.key === 'ugar'
          ? p.id.replace('/ugar', '/ugrm')
          : ['ohun', 'otbk'].includes(p.key)
            ? p.id
            : p.friendly
              ? p.id.split('/')[0] + '/hfoo'
              : foe?.id || 'classic/' + (p.enemy ? 'hfoo' : 'ngnb')
      if (!demand.has(id)) {
        demand.add(id)
        p.borrowed = id
      }
      p.node.classList.add('streaming')
      try {
        await Promise.all([load(id), load(p.id), ensureEffects()])
      } catch (e) {
        if (exhibit === p) {
          p.node.classList.remove('streaming')
          p.node.querySelector('small').textContent = '试放资源加载失败 · 点击技能重试'
        }
        return
      }
      if (exhibit !== p || nonce !== p.serial) return
      p.targetId = id
    }
    if (assets.has(p.id)) p.node.classList.remove('streaming')
    exhibit.clip = name
    exhibit.start = performance.now()
    exhibit.landed = false
    if (name === 'death') {
      Sfx.silence()
      Sfx.play(exhibit.key + '-death', 0.56)
    }
    if (name === 'skill') WarFX.previewSound(exhibit.key)
    const label = document.querySelector('#portrait small')
    label?.parentElement.classList.toggle('testing', name === 'skill')
    if (label)
      label.textContent =
        name === 'skill'
          ? roster[exhibit.key].skill + ' · 再点技能重播'
          : (classicModels() ? '经典低模' : classicOnly.has(exhibit.key) ? '本兵种仅有经典模型' : '高清') +
            ' · 左右拖动旋转'
  }
  async function portrait(key, node, enemy) {
    const id = (classicModels() ? 'classic/' : 'hd/') + key
    const fallback = () => {
      node.classList.remove('streaming')
      node.querySelector('small').textContent = '静态预览 · 重新打开可重试'
      document.querySelector('.motion-buttons')?.setAttribute('hidden', '')
    }
    if (!ready) {
      fallback()
      return
    }
    const p = (exhibit = {
      key,
      id,
      temporary: !demand.has(id),
      node,
      enemy,
      serial: 0,
      angle: 1.19,
      clip: 'stand',
      start: performance.now(),
      last: 0,
    })
    demand.add(id)
    try {
      node.classList.add('streaming')
      await Promise.all([load(id), ensureEffects()])
      node.classList.remove('streaming')
    } catch (err) {
      if (exhibit === p) fallback()
      return
    }
    if (exhibit !== p || !node.isConnected) return
    const m = assets.get(id)
    if (!m) {
      fallback()
      return
    }
    node.append(canvas)
    node.querySelector('img').hidden = true
    let rotate
    node.onpointerdown = (e) => {
      node.setPointerCapture(e.pointerId)
      rotate = e.clientX
    }
    node.onpointermove = (e) => {
      if (rotate == null) return
      p.angle += (e.clientX - rotate) * 0.022
      rotate = e.clientX
    }
    node.onlostpointercapture = () => {
      rotate = null
    }
    const matrix = new Float32Array(16)
    function frame(ms) {
      if (exhibit !== p || !ready) return
      p.request = requestAnimationFrame(frame)
      if (document.hidden || ms - p.last < 31) return
      p.last = ms
      const w = node.clientWidth,
        h = node.clientHeight
      if (!h || !w) return
      const scale = Math.min(900 / w, Math.max(1.6, devicePixelRatio))
      const width = Math.round(w * scale),
        height = Math.round(h * scale)
      if (!matrix[0] || canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
        gl.viewport(0, 0, width, height)
        // 展台使用更低的观察角度，便于查看武器与盔甲。
        const sin = 0.24,
          cos = Math.sqrt(1 - sin * sin)
        matrix.set([
          (2 * h) / w,
          0,
          0,
          0,
          0,
          2 * sin,
          0.08 * cos,
          0,
          0,
          2 * cos,
          -0.08 * sin,
          0,
          0,
          -0.605,
          0,
          1,
        ])
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.useProgram(program)
      gl.uniformMatrix4fv(uniforms.vp, false, matrix)
      gl.uniform3f(uniforms.ambient, 0, 0, 0)
      gl.uniform3f(uniforms.state, 0, 0, 1)
      if (enemy) gl.uniform3f(uniforms.team, 2.4, 0.13, 0.07)
      else gl.uniform3f(uniforms.team, 0.14, 0.6, 2.6)
      const trial = p.clip === 'skill',
        elapsed = Math.max(0, (ms - p.start) / 1000)
      const age = elapsed - meleeHit
      const spin = trial && key === 'Obla' && age >= 0 && age < whirlwind.duration
      const stone = trial && key === 'ugar' && age >= 0 && age < stoneSeconds ? stonePose(age) : null
      const swing =
        trial &&
        elapsed < (key === 'Obla' ? meleeHit : 0.9) &&
        key !== 'ugar' &&
        !['otbk', 'ohun'].includes(key)
      const clip = trial
        ? spin || stone
          ? m.clips.spell || m.clips.stand
          : swing
            ? (key !== 'Obla' && m.clips.spell) || m.clips.attack
            : m.clips.stand
        : m.clips[p.clip]
      const phase = stone
        ? stone.progress
        : spin
          ? spinPhase(age, clip)
          : swing
            ? elapsed / 0.9
            : (elapsed * 1000) / clip.duration
      const step =
        p.clip === 'death' || stone ? Math.min(phase, 1) * (clip.samples - 1) : (phase % 1) * clip.samples
      const a = Math.floor(step)
      gl.uniform2i(
        uniforms.offsets,
        clip.offset + a * m.count,
        clip.offset + ((a + 1) % clip.samples) * m.count
      )
      gl.uniform1f(uniforms.phase, step - a)
      const melee = roster[key].range === 1
      if (stone) gl.uniform3f(uniforms.state, 0, -stone.stone, 1)
      const self = trial && ['ohun', 'otbk', 'ugar'].includes(key)
      const angle = trial ? (self ? (key === 'otbk' ? 1.42 : 1.08) : 0.24) : p.angle
      const shift = key === 'hkni' ? 0.32 * Math.min(1, elapsed / meleeHit) ** 2 : 0
      const from = [self ? 0 : (melee ? -0.227 : -0.34) + (key === 'hkni' ? shift - 0.22 : 0), 0, 0]
      const to = [melee ? 0.208 : 0.336, 0.085, 0]
      const skill = trial && knockups[key]
      const reactionAge = skill ? age - (skill.delay || 0) : -1
      const reaction = skill && flightPose(skill, reactionAge)
      if (reaction) {
        to[0] += reaction.push * 0.48
        to[2] = reaction.lift * 2.28
        if (reaction.p === 1 && !p.landed) {
          p.landed = true
          if (reactionAge - skill.air < 0.2) Sfx.play('rockheavybashmetal', 0.33, 0.87, 175)
        }
      }
      const caster = {
        id: p.id,
        m,
        angle,
        scale: (trial ? (self ? 0.5 : 0.412) : key === 'nwld' ? 0.54 : 0.69) / m.size[2],
        a: clip.offset / m.count + a,
        b: clip.offset / m.count + ((a + 1) % clip.samples),
        mix: step - a,
      }
      if (trial && ['ohun', 'otbk'].includes(key)) caster.scale *= BattleFX.swell(Math.min(age, 3 - age), 0.3)
      gl.uniform3f(uniforms.rotation, Math.cos(angle), Math.sin(angle), m.min[2])
      gl.uniform4f(uniforms.place, trial ? from[0] : 0, 0, 0, caster.scale)
      if (!statue(caster, from, stone)) drawGeometry(m)
      if (trial) {
        const target = !self && assets.get(p.targetId)
        let puppet
        if (target) {
          const stand = target.clips.stand
          const idleTime = skill
            ? elapsed - Math.min(skill.air + skill.stun, Math.max(0, reactionAge))
            : elapsed
          const cycle = (((idleTime * 1000) / stand.duration) % 1) * stand.samples
          const a = stand.offset / target.count + Math.floor(cycle)
          const b = stand.offset / target.count + ((Math.floor(cycle) + 1) % stand.samples)
          const size = ['oshm', 'nsth'].includes(key) ? BattleFX.swell(elapsed - 0.38, 0.3) : 1
          puppet = {
            id: p.targetId,
            m: target,
            scale: (0.37 * size) / target.size[2],
            angle: Math.PI - (['oshm', 'nsth'].includes(key) ? 1.08 : 0.28),
            a,
            b,
            mix: cycle % 1,
          }
          gl.uniform2i(uniforms.offsets, a * target.count, b * target.count)
          gl.uniform1f(uniforms.phase, puppet.mix)
          gl.uniform3f(uniforms.team, ...(p.friendly !== enemy ? [0.14, 0.6, 2.6] : [2.4, 0.13, 0.07]))
          gl.uniform3f(uniforms.rotation, Math.cos(puppet.angle), Math.sin(puppet.angle), target.min[2])
          const ice = ['ufro', 'Ulic'].includes(key) && elapsed > 0.7 && elapsed < 1.8
          const struck = spin ? age % whirlwind.interval : reactionAge
          const flash = struck >= 0 ? Math.max(0, 1 - struck / 0.14) : 0
          gl.uniform3f(uniforms.state, flash, ice ? 0.86 : 0, 1)
          gl.uniform4f(uniforms.place, ...to, puppet.scale)
          drawGeometry(target, reaction?.lean, key === 'owyv' ? venomTint(elapsed - trialStatus.owyv[2]) : 0)
        }
        effects.trial(key, elapsed, from, to, matrix, caster, puppet)
      }
      gl.bindVertexArray(null)
    }
    frame(performance.now())
  }
  function status(message, failed = false) {
    pending = !!message && !failed
    const badge = $('stream')
    badge.hidden = !message
    badge.innerHTML = message
      ? btn(
          failed ? 'retryAssets' : 'lightMode',
          (failed ? sym('replay') : '<i></i>') + message,
          failed ? 'retry-load' : ''
        )
      : ''
    const go = $('dock').querySelector('.go')
    if (go && mode === 'prep' && !advance) {
      go.disabled = pending
      go.innerHTML = pending ? '<i></i> 加载中' : sym('sword') + '开战'
    }
  }
  function placeholders() {
    for (const img of field.querySelectorAll('.stand-in img:not([src])')) {
      img.onload = () => img.classList.add('loaded')
      img.onerror = () => (img.hidden = true)
      img.src = img.dataset.fallback
    }
  }
  function fallback() {
    ++version
    active = false
    degraded = true
    cancelAnimationFrame(frameId)
    demand.clear()
    if (exhibit) {
      demand.add(exhibit.id)
      if (exhibit.targetId) demand.add(exhibit.targetId)
    }
    prune()
    actors = []
    for (const [id, m] of assets) {
      if (id === exhibit?.targetId) {
        exhibit.borrowed = id
        continue
      }
      if (id === exhibit?.id) {
        demand.add(id)
        exhibit.temporary = true
        continue
      }
      release(m)
      assets.delete(id)
    }
    field.classList.remove('mesh-ready', 'waiting')
    field.classList.add('still')
    placeholders()
    status(mode === 'prep' ? '轻量显示 · 重试 3D' : '', true)
  }
  function retry() {
    if (mode !== 'prep') return
    degraded = false
    field.classList.remove('still')
    render()
  }
  function sync(units) {
    if (!ready) return
    if (degraded) return fallback()
    if (!units.length && !party.length) {
      status('')
      return
    }
    version++
    const build = version
    active = false
    cancelAnimationFrame(frameId)
    if (mode !== 'battle') {
      clock = 0
      BattleFX.reset()
    }
    const style = classicModels() ? 'classic' : 'hd'
    const next = units.map((u) => ({
      u,
      id: style + '/' + u.key,
      home: point(u),
      el: document.querySelector(`#army [data-unit="${u.id}"]`),
    }))

    demand = new Set([...next.map((a) => a.id), ...Terrain.layout[chapter].map((row) => 'stage/' + row[0])])
    if (demand.has(style + '/ugar')) demand.add(style + '/ugrm')
    prune()
    for (const [id, m] of assets) {
      if (demand.has(id)) continue
      release(m)
      assets.delete(id)
    }
    const start = () => {
      if (build !== version || !ready) return
      status('')
      field.classList.remove('waiting', 'still')
      actors = next
      for (const actor of actors) actor.m = assets.get(actor.id)
      if (!exhibit) resize()
      active = true
      renderStage()
      field.classList.add('mesh-ready')
      if (mode !== 'battle') frameId = requestAnimationFrame(prepLoop)
    }
    const missing = [...demand].filter((id) => !assets.has(id))
    const tasks = [terrain.load(chapter), ensureEffects(), ...missing.map(load)]
    let count = 0
    function progress() {
      if (build !== version) return
      status(`资源 ${count}/${tasks.length} · 切换轻量`)
    }
    if (missing.length || !effects) {
      field.classList.remove('mesh-ready')
      field.classList.add('waiting')
      placeholders()
      progress()
    }
    Promise.all(
      tasks.map((job) =>
        job.then(() => {
          count++
          if (pending) progress()
        })
      )
    )
      .then(start)
      .catch((err) => {
        if (build !== version) return
        console.warn(err)
        fallback()
      })
  }
  function useFallback(units) {
    field.classList.remove('mesh-ready')
    for (const u of units) {
      const el = document.querySelector(`#army [data-unit="${u.id}"]`)
      if (!el) continue
      el.querySelector('.sprite').style.backgroundImage = `url(${unitArt(u.key, '-moves')})`
      if (u.fight?.death) el.style.setProperty('--fall', `url(${unitArt(u.key, '-death')})`)
    }
  }
  function tick(seconds) {
    clock = seconds
    if (!active) return
    // 战斗逻辑和结算必须继续推进。渲染异常时只降级本场的显示，下一次布阵可以重试。
    try {
      adaptResolution()
      renderStage()
    } catch (error) {
      console.warn('战场绘制失败，已切换轻量显示', error)
      fallback()
      notify('已切换轻量显示，本场战斗继续')
    }
  }
  try {
    init()
  } catch (e) {
    console.warn(e)
  }
  // A page kept in the back-forward cache must not retain the battlefield in GPU memory.
  let leaving = false
  addEventListener('pagehide', () => {
    leaving = true
    version++
    active = ready = false
    closePortrait()
    demand.clear()
    prune()
    for (const m of assets.values()) release(m)
    assets.clear()
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  })
  addEventListener('pageshow', (event) => {
    if (event.persisted && leaving) location.reload()
  })
  canvas.addEventListener('webglcontextlost', (e) => {
    if (leaving) return
    e.preventDefault()
    version++
    active = ready = false
    status('')
    demand.clear()
    prune()
    closePortrait()
    useFallback([...foes, ...deployed()])
    assets.clear()
  })
  canvas.addEventListener('webglcontextrestored', () => {
    init()
    sync([...foes, ...deployed()])
  })
  new ResizeObserver(() => {
    if (active && !exhibit) {
      resize()
      renderStage()
    }
  }).observe(canvas)
  return {
    sync,
    tick,
    supply,
    retry,
    light: fallback,
    get pending() {
      return pending
    },
    get degraded() {
      return degraded
    },
    carry,
    pointer,
    portrait,
    closePortrait,
    motion,
    get active() {
      return active
    },
    get supported() {
      return ready
    },
  }
})()
