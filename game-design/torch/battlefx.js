'use strict'
// 所有特效使用和人物相同的世界单位。发射点锁定，飞行终点每帧随目标更新。
const BattleFX = (() => {
  const queue = []
  const gold = [1, 0.72, 0.18],
    ice = [0.25, 0.76, 1],
    heat = [1, 0.26, 0.046]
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
      bones = new Float32Array(1024),
      points = new Float32Array(4096)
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
        fade = Math.min(1, (1 - p) * 6)
      let [x, y] = base,
        z = e.height * s,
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
        if (!['cleave', 'explosion', 'rifle', 'burst', 'bolt', 'poison', 'flak'].includes(key)) z = 0.005
      }
      model(mesh, p, x, y, z, size, yaw, pitch, fade)
      emitters(mesh, p, x, y, z, size, yaw, pitch, fade, path)
    }
    // 图鉴试放复用战斗的模型、纹理和发射器，不写入实战队列。
    function trial(key, time, from, to, matrix) {
      projection = matrix
      try {
        renderTrial(key, time, from, to)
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
      play('aura', 0, 1.2, 184, from)
      const [shot, , hit] = WarFX.weapons[key]
      if (shot && key !== 'hsor') {
        play(shot, 0.17, 0.55, shot === 'arrow' ? 172 : 140, to, from)
        play(hit, 0.72, 0.5, 116)
      }
      const r = roster[key].rule
      if (r) {
        if (key === 'Obla' || key === 'Hblm') {
          for (const delay of [0.28, 0.64, 1])
            play(key === 'Obla' ? 'cleave' : 'lava', delay, 0.71, 238, key === 'Obla' ? from : to)
          return
        }
        if (key === 'Emoo') {
          play('moonfall', 0.28, 1.37, 270)
          play('bolt', 0.74, 0.5, 119)
          return
        }
        if (key === 'Ekee') {
          play('calm', 0.08, 1.65, 243, from)
          return
        }
        if (key === 'Udea') {
          play('soul', 0.14, 0.61, 181, to, from)
          play('poison', 0.75, 0.95, 165)
          return
        }
        if (key === 'umtw') {
          play('poison', 0.59, 1.1, 188)
          return
        }
        if (key === 'odoc') {
          play('renew', 0.14, 1.5, 218, from)
          return
        }
        const own = ['oath', 'cure', 'grove', 'crush', 'guard'].includes(r.kind)
        if (r.kind === 'bolt') play('CLPB', 0.48, 0.58, 46, to, from)
        if (r.kind === 'drain' || r.kind === 'tide') play('bloom', 0.67, 1.14, 161, from)
        play(r.effect, shot ? 0.59 : 0.35, 1.29, r.kind === 'crush' ? 300 : 194, own ? from : to)
      } else
        switch (key) {
          case 'hfoo':
            play('guard', 0.08, 1.12, 190, from)
            play('shield', 0.3, 1.26, 158, from)
            break
          case 'hkni':
            play('charge', 0.39, 1.15, 238)
            break
          case 'nwld':
            play('cleave', 0.36, 0.64, 174)
            break
          case 'hrif':
            play('flak', 0.71, 1, 192)
            break
          case 'nhea':
            play('arrow', 0.42, 0.57, 172, to, from)
            play(hit, 0.99, 0.44, 98)
            break
          case 'nhrw':
            play('CLPB', 0.6, 0.64, 48, to, from)
            play('bolt', 0.82, 0.8, 188)
            break
          case 'hsor':
            play('blizzard', 0.04, 1.22, 230)
            play('frost', 0.7, 1.1, 188)
            break
          case 'hmpr':
            play('heal', 0.36, 1.38, 225, from)
            break
          case 'nfsp':
            play('renew', 0.18, 1.48, 180, from)
            play('bloom', 0.25, 1.35, 182, from)
            break
          case 'ohun':
            play('poison', 0.71, 1.15, 157)
            break
          case 'nogr':
            play('stomp', 0.36, 1.2, 284, from)
            play('rock', 0.38, 0.75, 142)
            break
          case 'nggr':
            play('stomp', 0.35, 1, 258, from)
            play('lava', 0.37, 1.44, 243)
            break
        }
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
          r = 0.082 * camera.w(base) * growth(a.u)
        glow(base[0] + 0.008, base[1], 0.001, r, [0.041, 0.031, 0.042], 0.56 * (f?.death?.alpha ?? 1), true)
      }
      flush()
    }
    function draw(t, chapter, reduced) {
      if (!reduced)
        for (let i = 0; i < 16; i++) {
          const age = (t * 0.09 + i * 0.723) % 1
          const pos = camera.ground(0.02 + ((i * 0.377) % 1), 0.21 + ((i * 0.517) % 0.84))
          const c = chapter === 0 ? gold : chapter === 1 ? ice : heat
          glow(
            pos[0] + 0.035 * Math.sin(i * 9 + age * 5),
            pos[1],
            0.34 * age,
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
    }
    return { loaded, shadows, draw, cells, trial }
  }
  return { create, add, reset }
})()
