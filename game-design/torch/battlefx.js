'use strict'
// 所有特效使用和人物相同的世界单位。发射点锁定，飞行终点每帧随目标更新。
const BattleFX = (() => {
  const queue = []
  const gold = [1, 0.72, 0.18],
    ice = [0.25, 0.76, 1],
    heat = [1, 0.26, 0.046]
  function swell(age, amount) {
    const x = Math.min(1, Math.max(0, age / 0.36))
    return 1 + amount * x * x * (3 - 2 * x)
  }
  function reset() {
    queue.length = 0
  }
  function add(time, name, target, duration, size, dy = -42, origin = null) {
    queue.push({
      time,
      name,
      target,
      duration,
      size: size / 660,
      height: -dy / 660,
      origin: origin && { x: origin.x, y: origin.y },
    })
  }
  const vs = `#version 300 es
 precision highp float;
 layout(location=0) in vec3 pos;
 layout(location=1) in vec4 tint;
 layout(location=2) in vec4 tex;
 uniform mat4 vp;
 out vec4 pigment;
 out vec4 uv;
 void main(){gl_Position=vp*vec4(pos,1.);pigment=tint;uv=tex;}`
  const fs = `#version 300 es
 precision highp float;
 precision highp sampler2DArray;
 uniform sampler2DArray layers;
 in vec4 pigment;
 in vec4 uv;
 out vec4 color;
 void main(){
    if(uv.z< -2.5){
      vec2 side=min(uv.xy,1.-uv.xy),edge=side/max(fwidth(uv.xy),vec2(.00001));
      float d=min(edge.x,edge.y);
      vec3 tint=pigment.rgb;
      float alpha=pigment.a;
      bool foe=uv.w<0.;
      float state=abs(uv.w);
      vec3 line=foe?vec3(1.,.50,.46):vec3(.52,.91,.73);
      float limit=foe?1.1:1.5;
      float border=1.-smoothstep(limit-.6,limit+.4,d);
      if(state>1.5&&state<3.5){
        float rim=1.-smoothstep(.7,1.85,abs(d-3.6));
        if(state>2.5)rim*=step(.45,fract((edge.x+edge.y)/11.));
        tint=mix(tint,vec3(1.,.83,.42),.21+.23*exp(-d*.08));
        alpha+=.08;
        tint=mix(tint,vec3(1.,.86,.54),rim);
        alpha+=.27*rim;
      }else if(state>3.5){
        bool bad=state>4.5;
        line=bad?vec3(1.,.56,.48):vec3(.63,1.,.77);
        float corners=(1.-smoothstep(.21,.24,max(side.x,side.y)))*(1.-smoothstep(2.,3.,abs(d-6.)));
        tint=mix(tint,bad?vec3(1.,.71,.6):vec3(.9,1.,.86),corners);
        alpha+=.22*corners;
        border=1.-smoothstep(1.85,3.,d);
      }
      alpha=mix(alpha,.94,border);
      color=vec4(mix(tint,line,border)*alpha,alpha);
      return;
    }
    vec4 t=vec4(1.);
    if(uv.z>-.5)t=texture(layers,uv.xyz);
    else if(uv.z< -1.5){
      float d=max(0.,1.-dot(uv.xy,uv.xy));
      t.a=d*d;
    }
    float opacity=pigment.a*(uv.w<.5?1.:t.a);
    if(uv.w>2.5){
      color=vec4(t.rgb*pigment.rgb*pigment.a*(uv.w>3.5?t.a:1.),0.);
    }else{
      color=vec4(t.rgb*pigment.rgb*opacity,opacity);
    }
 }`
  function create(gl) {
    const program = gl.createProgram()
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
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
    const vp = gl.getUniformLocation(program, 'vp')
    const vao = gl.createVertexArray(),
      stream = gl.createBuffer(),
      atlas = gl.createTexture()
    const floats = 11,
      data = new Float32Array(24576 * floats),
      bones = new Float32Array(
        Math.max(...Object.values(effectAssets.fx).map((f) => f.keys?.[0].mats.length || 0))
      ),
      points = new Float32Array(
        Math.max(...Object.values(effectAssets.fx).flatMap((f) => f.geo?.map((g) => g.p.length) || []))
      )
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, stream)
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
    for (const [i, n, offset] of [
      [0, 3, 0],
      [1, 4, 3],
      [2, 4, 7],
    ]) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 4 * floats, offset * 4)
    }
    gl.bindVertexArray(null)
    gl.useProgram(program)
    gl.uniform1i(gl.getUniformLocation(program, 'layers'), 4)
    const arr = gl.TEXTURE_2D_ARRAY
    gl.activeTexture(gl.TEXTURE4)
    gl.bindTexture(arr, atlas)
    gl.texStorage3D(arr, 8, gl.RGBA8, 128, 128, effectAssets.textures.length)
    gl.texParameteri(arr, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(arr, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    const loaded = Promise.all(
      effectAssets.textures.map(async (s, i) => {
        const buf = Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0))
        const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), {
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        })
        gl.activeTexture(gl.TEXTURE4)
        gl.bindTexture(arr, atlas)
        gl.texSubImage3D(arr, 0, 0, 0, i, 128, 128, 1, gl.RGBA, gl.UNSIGNED_BYTE, img)
        img.close()
      })
    ).then(() => {
      gl.activeTexture(gl.TEXTURE4)
      gl.bindTexture(arr, atlas)
      gl.generateMipmap(arr)
    })
    let cursor = 0
    let projection = null
    function flush() {
      if (!cursor) return
      gl.useProgram(program)
      gl.uniformMatrix4fv(vp, false, projection || camera.matrix)
      gl.bindVertexArray(vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, stream)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, cursor)
      gl.activeTexture(gl.TEXTURE4)
      gl.bindTexture(arr, atlas)
      gl.depthMask(false)
      gl.drawArrays(gl.TRIANGLES, 0, cursor / floats)
      gl.depthMask(true)
      cursor = 0
    }
    function v(x, y, z, c, a, u = 0, w = 0, id = -1, mode = 4) {
      if (cursor === data.length) flush()
      data[cursor++] = x
      data[cursor++] = y
      data[cursor++] = z
      data[cursor++] = c[0]
      data[cursor++] = c[1]
      data[cursor++] = c[2]
      data[cursor++] = a
      data[cursor++] = u
      data[cursor++] = w
      data[cursor++] = id
      data[cursor++] = mode
    }
    const corners = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]
    function glow(x, y, z, r, c, a, shadow = false) {
      for (let i = 0; i < 12; i += 2) {
        const u = corners[i],
          b = corners[i + 1]
        v(
          x + r * u,
          y + r * b * (shadow ? 0.84 : 0.5),
          z + (shadow ? 0 : r * b * 0.866),
          c,
          a,
          u,
          b,
          -2,
          shadow ? 2 : 4
        )
      }
    }
    // 插值原 MDX 骨骼并拼入本帧的动态网格。每个顶点只做一次蒙皮，材质层共用一次提交。
    function model(asset, p, x, y, z, span, yaw = 0, pitch = 0, alpha = 1) {
      if (!asset?.keys.length) return
      const time = Math.min(0.99999, p) * (asset.keys.length - 1)
      const left = asset.keys[Math.floor(time)],
        right = asset.keys[Math.floor(time) + 1],
        f = time % 1
      for (let i = 0; i < left.mats.length; i++) bones[i] = left.mats[i] * (1 - f) + right.mats[i] * f
      const ca = Math.cos(yaw),
        sa = Math.sin(yaw),
        cp = Math.cos(pitch),
        sp = Math.sin(pitch)
      const spike = asset === effectAssets.fx.impale || asset === effectAssets.fx.impaleMiss
      for (let i = 0; i < asset.geo.length; i++) {
        const g = asset.geo[i],
          a = left.colors[i],
          b = right.colors[i],
          opacity = alpha * (a[3] + (b[3] - a[3]) * f)
        if (opacity < 0.006) continue
        const c = [a[0], a[1], a[2]]
        for (let j = 0; j < g.p.length; j += 3) {
          const q = g.p[j],
            w = g.p[j + 1],
            e = g.p[j + 2]
          const group = g.joints[g.group[j / 3]]
          let tx = 0,
            ty = 0,
            tz = 0
          for (let k = 0; k < group.length; k++) {
            const t = 16 * group[k]
            tx += q * bones[t] + w * bones[t + 4] + e * bones[t + 8] + bones[t + 12]
            ty += q * bones[t + 1] + w * bones[t + 5] + e * bones[t + 9] + bones[t + 13]
            tz += q * bones[t + 2] + w * bones[t + 6] + e * bones[t + 10] + bones[t + 14]
          }
          const s = span / (asset.span * group.length),
            forward = tx * cp - tz * sp
          points[j] = x + s * (ca * forward - sa * ty)
          points[j + 1] = y + s * (sa * forward + ca * ty)
          points[j + 2] = z + s * (tx * sp + tz * cp)
          // 图鉴背景没有地形深度，隐藏地刺在地面以下的部分。
          if (spike && points[j + 2] < 0) points[j + 2] = 0
        }
        const cs = 1 - 2 * a[6] * a[6],
          sn = 2 * a[6] * a[7]
        for (let k = 0; k < g.indices.length; k++) {
          const index = g.indices[k],
            j = index * 3
          const u = g.uv[index * 2] - 0.5,
            t = g.uv[index * 2 + 1] - 0.5
          v(
            points[j],
            points[j + 1],
            points[j + 2],
            c,
            opacity,
            0.5 + a[4] + (cs * u - sn * t) * a[8],
            0.5 + a[5] + (cs * t + sn * u) * a[8],
            g.id,
            g.mode
          )
        }
      }
    }
    // 对库中发射的每个粒子进行运动积分。在 MDX 记录的寿命内连续计算大小、颜色和朝向。
    // 位置受实际弹道和目标移动影响，尾带保持在粒子出生的位置。
    const color = [1, 1, 1],
      quadUV = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]
    const q0 = [0, 0, 0],
      q1 = [0, 0, 0],
      q2 = [0, 0, 0],
      q3 = [0, 0, 0]
    function ribbonQuad(a, b, c, d, u, U, rgb, opacity, id, mode) {
      v(a[0], a[1], a[2], rgb, opacity, u, 0, id, mode)
      v(b[0], b[1], b[2], rgb, opacity, u, 1, id, mode)
      v(c[0], c[1], c[2], rgb, opacity, U, 1, id, mode)
      v(c[0], c[1], c[2], rgb, opacity, U, 1, id, mode)
      v(d[0], d[1], d[2], rgb, opacity, U, 0, id, mode)
      v(a[0], a[1], a[2], rgb, opacity, u, 0, id, mode)
    }
    function emitters(asset, p, x, y, z, size, yaw, pitch, fade, path) {
      const time = asset.start + asset.duration * p,
        unit = size / asset.span
      const ca = Math.cos(yaw),
        sa = Math.sin(yaw),
        cp = Math.cos(pitch),
        sp = Math.sin(pitch)
      const viewY = projection ? 0.24 : camera.view[5],
        viewZ = projection ? 0.97077 : camera.view[9]
      let X = x,
        Y = y,
        Z = z
      function emission(at) {
        if (!path) return
        const t = Math.max(0, (at - asset.start) / asset.duration)
        X = path.sx + path.dx * t
        Y = path.sy + path.dy * t
        Z = path.sz + path.dz * t + 4 * path.arc * t * (1 - t)
      }
      function transform(out, i, j, k, space = -1) {
        if (space >= 0) {
          const n = 16 * space
          const u = i * bones[n] + j * bones[n + 4] + k * bones[n + 8] + bones[n + 12]
          const w = i * bones[n + 1] + j * bones[n + 5] + k * bones[n + 9] + bones[n + 13]
          k = i * bones[n + 2] + j * bones[n + 6] + k * bones[n + 10] + bones[n + 14]
          i = u
          j = w
        }
        const right = i * cp - k * sp
        out[0] = X + unit * (ca * right - sa * j)
        out[1] = Y + unit * (sa * right + ca * j)
        out[2] = Z + unit * (i * sp + k * cp)
      }
      for (const emitter of asset.emit) {
        const { life, mid, cols, rows, space, id, events } = emitter
        // 熔岩烟尘按普通透明混合，其余粒子按原始混合通道区分亮光和实体。
        const mode = emitter.mode === 1 ? 4 : 2
        for (let j = events.length - 1; j >= 0; j--) {
          const evt = events[j],
            age = time - evt[0]
          if (age < 0) continue
          if (age >= life) break
          const t = age / life,
            k = t < mid ? 0 : 1
          const f = k ? (t - mid) / (1 - mid) : t / mid
          const a = emitter.colors[k],
            b = emitter.colors[k + 1]
          const alpha = fade * (a[3] + (b[3] - a[3]) * f)
          const radius = unit * (emitter.size[k] * (1 - f) + emitter.size[k + 1] * f)
          if (alpha < 0.008 || radius < 0.0001) continue
          for (let i = 0; i < 3; i++) color[i] = a[i] + (b[i] - a[i]) * f
          emission(evt[0])
          const tail = evt[1]
          const [start, end, cycles] = emitter.cells[tail * 2 + k]
          const count = end - start
          const cell = Math.min(
            cols * rows - 1,
            start + (count > 0 ? Math.floor(count * cycles * f) % count : 0)
          )
          const left = cell % cols,
            top = Math.floor(cell / cols)
          const vx = evt[5],
            vy = evt[6],
            vz = evt[7] - evt[8] * age
          const lx = evt[2] + age * vx,
            ly = evt[3] + age * vy,
            lz = evt[4] + age * (evt[7] + vz) * 0.5
          transform(q0, lx, ly, lz, space)
          if (tail) {
            const l = emitter.tail
            transform(q1, lx - l * vx, ly - l * vy, lz - l * vz, space)
            const dx = q0[0] - q1[0],
              dy = q0[1] - q1[1],
              dz = q0[2] - q1[2]
            const s = (radius * evt[10]) / Math.max(0.000001, Math.hypot(dx, dy, dz))
            const rx = -(dy * viewY + dz * viewZ) * s,
              ry = dx * viewY * s,
              rz = dx * viewZ * s
            for (let n = 0; n < 12; n += 2) {
              const u = quadUV[n],
                w = quadUV[n + 1],
                a = u ? q0 : q1,
                b = w * 2 - 1
              v(
                a[0] + b * rx,
                a[1] + b * ry,
                a[2] + b * rz,
                color,
                alpha,
                (u + left) / cols,
                (w + top) / rows,
                id,
                mode
              )
            }
          } else {
            const cosine = emitter.xy ? Math.cos(evt[9] + yaw) : 1,
              sine = emitter.xy ? Math.sin(evt[9] + yaw) : 0
            for (let n = 0; n < 12; n += 2) {
              const u = quadUV[n],
                w = quadUV[n + 1]
              const dx = radius * (2 * u - 1),
                dy = radius * (1 - 2 * w)
              v(
                q0[0] + dx * cosine - dy * sine,
                q0[1] + (emitter.xy ? dx * sine + dy * cosine : dy * viewY),
                q0[2] + (emitter.xy ? 0 : dy * viewZ),
                color,
                alpha,
                (u + left) / cols,
                (w + top) / rows,
                id,
                mode
              )
            }
          }
        }
      }
      // 原始 RibbonEmitter 在骨骼路径上发射上下边缘，运行时按寿命接成一条三维带。
      for (const r of asset.ribbons) {
        let last = -1,
          first = 0
        while (first < r.events.length && r.events[first][0] <= time - r.life) first++
        for (let i = first; i < r.events.length && r.events[i][0] <= time; i++) last = i
        if (last <= first) continue
        for (let i = first; i <= last; i++) {
          const pt = r.events[i]
          emission(pt[0])
          transform(q0, pt[1], pt[2], pt[3])
          transform(q1, pt[4], pt[5], pt[6])
          if (i !== first) {
            const u = (last - i) / (last - first)
            for (let j = 0; j < 3; j++) color[j] = pt[j + 7] / 255
            ribbonQuad(q0, q1, q2, q3, u, u + 1 / (last - first), color, (fade * pt[10]) / 255, r.id, r.mode)
          }
          for (let k = 0; k < 3; k++) {
            q3[k] = q0[k]
            q2[k] = q1[k]
          }
        }
      }
    }
    // 治疗波和闪电链沿各自路径铺设资源库中的 HealBeam 和 Lightning 纹理。
    function beam(asset, p, origin, x, y, z, size) {
      const [sx, sy, sz] = origin,
        dx = x - sx,
        dy = y - sy,
        dz = z - sz
      const len = Math.hypot(dx, dy, dz),
        segments = Math.max(3, Math.ceil((len * 1000) / asset.segment))
      const h = dy * camera.view[5] + dz * camera.view[9],
        r = (size * 0.5) / Math.max(0.001, Math.hypot(dx, h))
      const rx = -h * r,
        ry = dx * r * camera.view[5],
        rz = dx * r * camera.view[9]
      for (let i = 0; i <= segments; i++) {
        const t = i / segments
        const w =
          i === 0 || i === segments ? 0 : Math.sin(i * 37 + Math.floor(p * 10) * 8) * asset.noise * len
        const X = sx + dx * t + w,
          Y = sy + dy * t,
          Z = sz + dz * t - w * 0.5
        q0[0] = X + rx
        q0[1] = Y + ry
        q0[2] = Z + rz
        q1[0] = X - rx
        q1[1] = Y - ry
        q1[2] = Z - rz
        const u = t - p * asset.scroll
        if (i)
          ribbonQuad(q3, q2, q1, q0, u - 1 / segments, u, asset.color, Math.min(1, (1 - p) * 2), asset.id, 3)
        for (let k = 0; k < 3; k++) {
          q3[k] = q0[k]
          q2[k] = q1[k]
        }
      }
    }
    function effect(e, p) {
      const key = e.name,
        mesh = effectAssets.fx[key],
        base = projection ? e.target : camera.world(e.target)
      if (!mesh) return
      const s = projection ? 2.45 : camera.w(base),
        size = e.size * s,
        fade =
          Math.min(1, (1 - p) * 6) *
          (key === 'dust' ? 0.16 : key === 'calm' ? 1.55 : key === 'tranquility' ? 0.37 : 1)
      let [x, y] = base,
        z = base[2] + e.height * s,
        yaw = 0,
        pitch = 0,
        path = null
      if (e.origin) {
        const start = projection ? [...e.origin] : camera.world(e.origin)
        start[2] = 0.083 * (projection ? s : camera.w(start))
        if (key === 'CLPB' || key === 'HWPB') {
          beam(mesh, p, start, x, y, z, size)
          return
        }
        const [sx, sy, sz] = start,
          dx = x - sx,
          dy = y - sy,
          dz = z - sz
        const d = Math.hypot(dx, dy)
        const arc = key === 'spear' || key === 'arrow' ? Math.min(0.13, d * 0.135) : 0.016
        path = { sx, sy, sz, dx, dy, dz, arc }
        x = sx + dx * p
        y = sy + dy * p
        z = sz + dz * p + 4 * arc * p * (1 - p)
        yaw = Math.atan2(dy, dx)
        pitch = Math.atan2(dz + 4 * arc * (1 - 2 * p), d)
      } else {
        if (key === 'guard') yaw = -Math.PI * 0.5
        if (!['cleave', 'explosion', 'rifle', 'burst', 'bolt', 'poison', 'flak', 'coilBurst'].includes(key))
          z = (key === 'calm' ? base[2] : 0) + 0.005
      }
      model(mesh, p, x, y, z, size, yaw, pitch, fade)
      emitters(mesh, p, x, y, z, size, yaw, pitch, fade, path)
    }
    // 使用与蒙皮着色器一致的帧号、过渡权重和朝向。挂点顺序为左手、右手、头顶、头部、胸部。
    function attached(actor, base, unitScale, art, age, alpha = 1) {
      if (!art || age < 0) return
      const m = actor.m
      if (!m.refs) {
        const bytes = effectAssets.anchors?.[actor.id]
        if (!bytes) return
        m.refs = Int8Array.from(atob(bytes), (c) => c.charCodeAt(0))
      }
      if (15 * Math.max(actor.a, actor.b) + 14 >= m.refs.length) return
      const span = unitScale * m.size[2]
      if (art === 'spin') {
        const asset = effectAssets.fx.spin
        if (!asset) return
        const phase = (age / whirlwind.interval) % 1
        const fade = Math.min(1, age / 0.1, (whirlwind.duration - age) / 0.14)
        const size = span * 1.44
        model(asset, phase, ...base, size, -actor.angle, 0, fade)
        emitters(asset, phase, ...base, size, -actor.angle, 0, fade, null)
        return
      }
      const point = (name, slot = -1, rate = 1, start = '') => {
        let asset = effectAssets.fx[name],
          time = age
        let yaw = 0,
          pitch = 0
        if (start) {
          const birth = effectAssets.fx[start]
          if (birth && time < birth.duration) asset = birth
          else if (birth) time -= birth.duration
        }
        if (!asset) return
        let x = base[0],
          y = base[1],
          z = base[2] || 0.003
        if (slot >= 0) {
          const l = 15 * actor.a + 3 * slot,
            r = 15 * actor.b + 3 * slot
          const sample = (i) => ((m.refs[l + i] * (1 - actor.mix) + m.refs[r + i] * actor.mix) * span) / 64
          const ca = Math.cos(actor.angle),
            sa = Math.sin(actor.angle)
          x += sample(0) * ca + sample(1) * sa
          y += sample(1) * ca - sample(0) * sa
          z += slot === 2 ? Math.max(span * 1.02, sample(2)) : sample(2)
          if (art === 'rage') {
            const bytes = effectAssets.weaponAxes?.[actor.id]
            if (!bytes) return
            if (!m.axes) m.axes = Int8Array.from(atob(bytes), (c) => c.charCodeAt(0))
            if (6 * Math.max(actor.a, actor.b) + 5 >= m.axes.length) return
            const axis = (i) =>
              m.axes[6 * actor.a + slot * 3 + i] * (1 - actor.mix) +
              m.axes[6 * actor.b + slot * 3 + i] * actor.mix
            yaw = Math.atan2(axis(1), axis(0)) - actor.angle
            pitch = Math.atan2(axis(2), Math.hypot(axis(0), axis(1)))
          }
        }
        const orbit = stunArt.has(art)
        // 原循环首帧是透明的。短眩晕从已显形的旋转段接续，避免旋圈中途消失。
        const phase =
          orbit && asset === effectAssets.fx[name]
            ? 0.32 + ((time / asset.duration) % 0.4)
            : (time / asset.duration) % 1
        let size = asset.span * (orbit ? span / 94 : unitScale) * rate
        if (art === 'web') {
          // WebTarget 的原点靠近网顶，裙边在原点下约 62 个模型单位。
          size = (asset.span * span) / 128
          z += span * 0.51
        }
        if (art === 'venom') {
          size = (asset.span * span) / 170
          z += span * 0.32
        }
        if (art === 'burn') z -= span * 0.24
        const opacity = alpha * (orbit ? 2.35 : art === 'immolate' ? 0.68 : 1)
        model(asset, phase, x, y, z, size, yaw, pitch, opacity)
        emitters(asset, phase, x, y, z, size, yaw, pitch, opacity, null)
      }
      switch (art) {
        case 'blood':
          point('bloodlust', 0, 1, 'bloodStart')
          point('bloodR', 1, 1, 'bloodStartR')
          break
        case 'rage':
          if (actor.id.endsWith('/otbk')) point('rageL', 0, 1, 'rageLStart')
          point('rageR', 1, 1, 'rageRStart')
          break
        case 'venom':
          point('venom', -1, 1, 'poison')
          break
        case 'daze':
          point('daze', 2, 1, 'dazeStart')
          break
        case 'clapTarget':
          point('clapTarget', 2, 1, 'clapStart')
          break
        case 'impaleStun':
          point('impaleStun', 2, 1, 'impaleStart')
          break
        case 'curse':
        case 'unholy':
        case 'sleep':
          point(art, 2)
          break
        case 'faerie':
        case 'disease':
        case 'burn':
          point(art, 3)
          break
        case 'shackle':
        case 'link':
        case 'renew':
        case 'frostArmor':
          point(art, 4)
          break
        case 'sunderBlade':
          point(art, 1)
          break
        default:
          point(art)
      }
    }
    function statuses(t, actors, overhead) {
      for (const actor of actors) {
        const f = actor.u.fight
        if (!f || f.hp <= 0 || !actor.scale) continue
        let ring = false
        for (const b of f.effects.values()) {
          if (!b.art || overhead !== (stunArt.has(b.art) || b.art === 'sleep')) continue
          if (b.art === 'recipient') {
            if (ring || f.passive) continue
            ring = true
          }
          attached(actor, actor.base, actor.scale, b.art, t - b.start, b.art === 'recipient' ? 0.46 : 1)
        }
      }
    }
    // 图鉴试放复用战斗的模型、纹理和发射器，不写入实战队列。
    function trial(key, time, from, to, matrix, caster, target) {
      projection = matrix
      try {
        const shade = [0.041, 0.031, 0.042]
        glow(from[0], from[1], 0, 0.25, shade, 0.68, true)
        if (target) glow(to[0], to[1], 0, 0.215 - to[2] * 0.17, shade, 0.64 - to[2], true)
        if (time >= 4 && !['oshm', 'nsth'].includes(key)) return
        if (roster[key].passive) attached(caster, from, caster.scale, roster[key].passive.effect, time)
        const demo = trialStatus[key]
        if ((key === 'Edem' || key === 'ninf') && target) {
          const age = time - demo[2]
          if (age >= 0 && age < (demo[3] || 4)) attached(target, to, target.scale, 'burn', age % 1)
        }
        if (demo && (demo[1] || target)) {
          const [art, self, delay, duration = Infinity] = demo
          const host = self ? caster : target
          if (time - delay < duration) attached(host, self ? from : to, host.scale, art, time - delay)
        }
        renderTrial(key, time, from, to)
        const skill = knockups[key]
        if (skill && target) {
          const landed = time - meleeHit - (skill.delay || 0) - skill.air
          if (landed >= 0 && landed < skill.stun) {
            flush()
            attached(target, to, target.scale, skill.art, landed)
            gl.disable(gl.DEPTH_TEST)
            flush()
            gl.enable(gl.DEPTH_TEST)
          }
        }
      } finally {
        flush()
        projection = null
      }
    }
    function renderTrial(key, time, from, to) {
      const play = (name, begin, duration, size, target = to, origin = null) => {
        const p = (time - begin) / duration
        if (p < 0 || p >= 1) return
        effect({ name, target, origin, height: 0.067, size: size / 660 }, p)
      }
      const skill = knockups[key]
      if (skill) {
        const hit = meleeHit + (skill.delay || 0)
        if (key === 'hkni') {
          play('rifle', hit, 0.34, 118, [0.208, to[1], 0])
          play('dust', hit, 0.44, 150, [0.208, to[1], 0])
        }
        play('dust', hit + skill.air, 0.56, 180)
      }
      if (
        [
          'oshm',
          'nsth',
          'unec',
          'otbk',
          'ohun',
          'uban',
          'nmsc',
          'Udre',
          'edot',
          'nhrw',
          'edoc',
          'nnsw',
          'Edem',
          'ninf',
          'hkni',
        ].includes(key)
      )
        return
      if (key === 'Hmkg' || key === 'nggr') {
        play('clap', meleeHit, 1.3, 375, from)
        return
      }
      if (['Otch', 'nba2', 'nsgb', 'nowb', 'otau', 'nogr'].includes(key)) {
        play('stomp', 0.38, 1.3, 375, from)
        return
      }
      const [defaultShot, , hit] = WarFX.weapons[key]
      const shot = effectAssets.missiles[key] || defaultShot
      const missile = (name = shot) => {
        if (name) play(name, 0.17, 0.53, name === 'arrow' ? 172 : 140, to, from)
      }
      switch (key) {
        case 'hfoo':
        case 'uske':
        case 'ncfs':
          play('guard', 0.12, 0.8, 190, from)
          return
        case 'hsor':
          play('slowCast', 0.08, 0.6, 184, from)
          return
        case 'hmpr':
        case 'nfsp':
          play('bloom', 0.28, 1.64, 178)
          return
        case 'Hpal':
          play('heal', 0.15, 1.55, 235)
          play('shield', 0.3, 1.55, 170)
          return
        case 'Hamg':
          for (const delay of [0.1, 0.55, 1]) play('blizzard', delay, 0.94, 270)
          play('chill', 1.2, 0.86, 125)
          return
        case 'Oshd':
          play('HWPB', 0.21, 0.54, 42, to, from)
          play('healingWave', 0.47, 1.65, 195)
          return
        case 'Ucrl':
          play('impaleMiss', meleeHit, 0.66, 112, [(from[0] + to[0]) * 0.5, 0, 0])
          play('impale', meleeHit + knockups.Ucrl.delay, 0.91, 195, [to[0], to[1], 0])
          return
        case 'ucry':
        case 'orai':
          missile(key === 'ucry' ? 'webShot' : 'netShot')
          if (key === 'orai') play('net', 0.7, 1.8, 205)
          return
        case 'hdhw':
          play('CLPB', 0.36, 1.8, 26, to, from)
          return
        case 'ospw':
          play('linkZap', 0.38, 1.1, 177)
          play('HWPB', 0.38, 0.84, 25, to, from)
          return
        case 'Ewar':
          missile('bladeShot')
          play('knives', 0.25, 1.38, 351, from)
          return
        case 'emtg':
          play('taunt', 0.22, 0.86, 238, from)
          return
        case 'edry':
        case 'owyv':
          missile()
          if (key === 'edry') play('poison', 0.7, 0.82, 157)
          return
        case 'uabo':
          play('plague', 0.22, 1.66, 218, from)
          return
        case 'Obla':
          for (let i = 0; i < whirlwind.hits; i++) play('rifle', meleeHit + i * whirlwind.interval, 0.24, 95)
          return
        case 'Hblm':
          for (const delay of [0.28, 0.64, 1]) play('lava', delay, 0.71, 238)
          return
        case 'Emoo':
          play('moonfall', 0.28, 1.37, 270)
          play('bolt', 0.74, 0.5, 119)
          return
        case 'Ekee':
          play('tranquility', meleeHit, 2.1, 405, from)
          for (const delay of springWaves) {
            play('calm', meleeHit + delay, 0.85, 188, from)
            play('calm', meleeHit + delay, 0.85, 188, to)
          }
          return
        case 'Udea':
          missile('soul')
          play('coilBurst', 0.7, 0.66, 165)
          play('coilHit', 0.7, 1.65, 242)
          return
        case 'odoc':
          play('ward', 0.23, 1.62, 165)
          return
        case 'ntrg':
          play('thorns', 0.22, 0.4, 156, from)
          return
        case 'ugar':
          play('dust', meleeHit + 0.23, 0.85, 192, from)
          return
        case 'nfel':
          play('CLPB', 0.32, 0.48, 33, to, from)
          play('manaBurn', 0.4, 0.8, 198)
          return
        case 'Ofar':
        case 'ndqn':
          play('CLPB', 0.37, 0.46, 42, to, from)
          play('bolt', 0.58, 0.63, 141)
          return
        case 'Ulic':
          play('frost', 0.45, 0.95, 205)
          return
        case 'hspt':
          play('feedback', 0.4, 1, 162)
          return
        case 'ogru':
        case 'nwld':
          play('cleave', 0.32, 0.55, 141)
          return
      }
      missile()
      if (shot) play(hit, 0.7, 0.45, 121)
      if (key === 'umtw' || key === 'esen' || key === 'hgry') return
      if (key === 'hrif') {
        play('flak', 0.71, 0.77, 162)
        return
      }
      if (key === 'nhea') {
        play('arrow', 0.4, 0.59, 168, to, from)
        return
      }
      const rule = roster[key].rule
      if (rule) play(rule.effect, shot ? 0.7 : 0.36, 1.14, 172)
    }
    function cells(nodes) {
      for (let i = 0; i < nodes.length; i++) {
        const tags = nodes[i].classList,
          enemy = i < halfSize
        const state = tags.contains('origin')
          ? tags.contains('blocked')
            ? 5
            : 4
          : tags.contains('charge-cell')
            ? 3
            : tags.contains('in-range')
              ? 2
              : 1
        const tint = enemy
          ? [0.61, 0.074, 0.1]
          : state === 5
            ? [0.38, 0.13, 0.15]
            : state === 4
              ? [0.18, 0.83, 0.52]
              : state === 1
                ? [0.018, 0.17, 0.148]
                : [0.052, 0.39, 0.27]
        for (let j = 0; j < 12; j += 2) {
          const x = (corners[j] + 1) * 0.5,
            y = (corners[j + 1] + 1) * 0.5
          const p = camera.corner(i, x, y)
          v(p[0], p[1], p[2], tint, enemy ? 0.35 : state >= 4 ? 0.73 : 0.64, x, y, -3, enemy ? -state : state)
        }
      }
    }
    function shadows(actors) {
      for (const a of actors) {
        const f = a.u.fight
        if (f?.death?.gone) continue
        const base = camera.world(f || a.home),
          lift = f?.lift || 0,
          r = 0.082 * camera.w(base) * growth(a.u) * (1 - lift * 1.9)
        glow(
          base[0] + 0.008,
          base[1],
          0.001,
          r,
          [0.041, 0.031, 0.042],
          (0.56 - lift * 2) * (f?.death?.alpha ?? 1),
          true
        )
      }
      flush()
    }
    function draw(t, chapter, reduced, actors) {
      statuses(t, actors, false)
      if (!reduced)
        for (let i = 0; i < 16; i++) {
          const age = (t * 0.09 + i * 0.723) % 1
          const pos = camera.ground(0.02 + ((i * 0.377) % 1), 0.21 + ((i * 0.517) % 0.84))
          const c = chapter === 1 || chapter === 3 ? ice : chapter === 2 ? heat : gold
          glow(
            pos[0] + 0.035 * Math.sin(i * 9 + age * 5),
            pos[1],
            0.34 * (chapter === 3 ? 1 - age : age),
            0.012,
            c,
            0.48 * Math.sin(age * Math.PI)
          )
        }
      for (let i = queue.length - 1; i >= 0; i--) {
        const e = queue[i],
          p = (t - e.time) / e.duration
        if (p >= 1) queue.splice(i, 1)
        else if (p >= 0) effect(e, p)
      }
      flush()
      // 贴身肉搏时头顶的控制标识仍需可读，单独绘制这一层。
      statuses(t, actors, true)
      if (cursor) {
        gl.disable(gl.DEPTH_TEST)
        flush()
        gl.enable(gl.DEPTH_TEST)
      }
    }
    return { loaded, shadows, draw, cells, trial }
  }
  return { create, add, reset, swell }
})()
