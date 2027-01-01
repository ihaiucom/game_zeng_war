'use strict'
// 场景与角色共用 WebGL 上下文。地表、台阶、立面使用章节原画作投影纹理，边景用独立立体模型。
const Terrain = (() => {
  const themes = ['court', 'moon', 'lava', 'frost', 'storm']
  const layout = [
    // 模型、左右距边缘位置、脚底、尺寸（占屏幕宽的百分比）、朝向、随风摆幅
    [
      ['rock', 1, 31, 3.2, 0.75],
      ['bush', 3, 26, 9.6, 1.2, 0.42],
      ['grass', 1.1, 39, 6, 0.6, 0.7],
      ['grass', 0.25, 66, 5, 0.3, 0.8],
      ['rock', 1.6, 95, 4, 0.4],
      ['bush', 2.2, 99, 13, 1.6, 0.6],
      ['grass', 10, 101, 6, 1, 0.85],
      ['flowers', 6.7, 96.8, 4.8, 0.8, 0.55],
      ['tree', -2, 20, 38, 1.6, 0.27],
    ],
    [
      ['column', 4.7, 23, 19, 1.6],
      ['crystal', 4, 28, 5, 1.6],
      ['flowers', 7.2, 26, 5, 1.1, 0.3],
      ['crystal', 1, 78, 6, 0.4],
      ['crystal', 1.5, 98, 12, 0.6],
      ['flowers', 8, 98, 5.3, 1.2, 0.35],
      ['flowers', 3.4, 93, 4.3, 0.6, 0.3],
    ],
    [
      ['banner', 9, 19, 22, 1.7, 0.52],
      ['brazier', 5, 26, 5.2, 1.1],
      ['rock', 0.25, 33, 2.7, 0.7],
      ['rock', 0.6, 82, 3.5, 0.2],
      ['brazier', 1.9, 88, 5.4, 0.5],
      ['rock', 3, 99.8, 4.7, 1.5],
    ],
    [
      ['crystal', 2.8, 25, 9, 0.7],
      ['rock', 2, 36, 3.4, 1.3],
      ['crystal', 0.8, 56, 5, 0.9],
      ['rock', 1.2, 82, 4, 0.6],
      ['crystal', 4.8, 98, 9.8, 1.6],
    ],
    [
      ['banner', 7.5, 18.7, 18, 1.7, 0.6],
      ['column', 2.2, 25, 11, 1.55],
      ['column', 0.6, 91, 9, 1.55],
      ['crystal', 4.5, 100, 4.8, 0.8],
    ],
  ]
  const skies = new Map()
  function texture(id, url) {
    skies.get(id)?.(url)
  }
  function readImage(id) {
    const img = new Image()
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => img.onerror(), 25000)
      img.onload = () => {
        clearTimeout(timeout)
        resolve(img)
      }
      img.onerror = () => {
        clearTimeout(timeout)
        skies.delete(id)
        reject(Error(id + ' 场景纹理加载失败'))
      }
      if (location.protocol !== 'file:') {
        img.src = TorchCache.url('art/' + id + '.webp')
        return
      }
      const script = document.createElement('script')
      skies.set(id, (url) => {
        skies.delete(id)
        script.remove()
        img.src = url
      })
      script.src = 'art/mesh/stage/' + id + '.js'
      script.onerror = img.onerror
      document.head.append(script)
    })
  }
  const vs = `#version 300 es
 precision highp float;
 layout(location=0) in vec3 xyz;
 layout(location=1) in vec2 tex;
 layout(location=2) in float shade;
 uniform mat4 vp;
 uniform float time;
 uniform float fire;
 out vec2 uv;
 out float light;
 void main(){
   vec3 p=xyz;
   if(fire>0.){
     float k=1.-tex.y;
     p.x+=.005*k*k*sin(time*4.3+p.x*11.+k*4.);
     p.z*=1.+.07*sin(time*6.7+p.x*17.)+.10*sin(time*3.+k*2.);
   }
   gl_Position=vp*vec4(p,1.);
   uv=tex;light=shade;
 }`
  const fs = `#version 300 es
 precision highp float;
 uniform sampler2D scene;
 uniform int chapter;
 uniform float time;
 uniform float fire;
 in vec2 uv;
 in float light;
 out vec4 color;
 void main(){
   if(fire>0.){
     float t=1.-uv.y;
     float dist=abs(uv.x-.5);
     float a=1.-smoothstep(.02,.38,dist+t*t*.36);
     float k=1.-smoothstep(.0,.2,dist+t*t*.23);
     float glow=max(.0,.95-length(vec2((uv.x-.5)*1.8,t-.26)));
     float level=.80+.12*sin(6.*time+uv.x*7.);
     color=vec4(vec3(1.,.30,.035)*a+vec3(1.,.8,.35)*k+glow*vec3(.55,.085,.008),0.)*level;
     return;
   }
   vec3 c=texture(scene,uv).rgb;
   float edge=smoothstep(.21,.49,abs(uv.x-.5));
   float outer=max(edge,1.-smoothstep(.09,.36,uv.y));
   if(chapter==0){
     float rays=sin(uv.x*39.-uv.y*51.+1.7*sin(uv.y*19.+time*.5)+time*.68);
     float leaf=sin(uv.x*79.+uv.y*65.-time*.7);
     c*=1.+outer*(rays*.024+leaf*.016);
     c+=vec3(.018,.015,.006)*max(rays,0.)*outer;
   }else if(chapter==1){
     float wave=sin(uv.y*230.+uv.x*23.+1.7*sin(uv.x*45.+time*.68)-time*1.5);
     float rim=smoothstep(.08,.18,uv.y)*outer;
     c+=vec3(.028,.079,.093)*rim*pow(max(0.,wave),4.);
   }else if(chapter==2){
     float heat=.5+.26*sin(time*2.05+uv.y*30.)+.2*sin(time*3.8+uv.x*29.);
     c+=vec3(.105,.026,.005)*outer*heat*max(0.,c.r-c.b);
   }else if(chapter==3){
     float ice=smoothstep(.81,1.,sin(uv.x*56.+uv.y*28.-time*.88));
     c+=vec3(.025,.067,.082)*ice*outer*max(0.,c.b-c.r);
   }else{
     float sun=.5+.5*sin(time*1.3+uv.x*7.);
     c+=vec3(.085,.044,.01)*sun*outer*max(0.,c.r-c.b);
   }
   color=vec4(c*light,1.);
 }`
  function create(gl) {
    const program = gl.createProgram()
    for (const [kind, text] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const shader = gl.createShader(kind)
      gl.shaderSource(shader, text)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    const uniforms = Object.fromEntries(
      ['vp', 'scene', 'time', 'chapter', 'fire'].map((key) => [key, gl.getUniformLocation(program, key)])
    )
    const vao = gl.createVertexArray(),
      buffer = gl.createBuffer()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    for (const [id, n, offset] of [
      [0, 3, 0],
      [1, 2, 12],
      [2, 1, 20],
    ]) {
      gl.enableVertexAttribArray(id)
      gl.vertexAttribPointer(id, n, gl.FLOAT, false, 24, offset)
    }
    gl.bindVertexArray(null)
    let key = '',
      ground = 0,
      fire = 0,
      uploaded = -1,
      request,
      background = gl.createTexture()
    function load(index) {
      if (uploaded === index) return Promise.resolve()
      if (request?.index === index) return request.promise
      const task = { index }
      task.promise = readImage(themes[index]).then((img) => {
        if (task !== request) return
        gl.activeTexture(gl.TEXTURE3)
        gl.bindTexture(gl.TEXTURE_2D, background)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
        gl.generateMipmap(gl.TEXTURE_2D)
        uploaded = index
      })
      task.promise = task.promise.catch((e) => {
        if (request === task) request = null
        throw e
      })
      request = task
      return task.promise
    }
    function build(index, aspect, tilt) {
      const id = [index, aspect, tilt].join(':')
      if (key === id) return
      key = id

      const vertices = []
      const quad = (a, b, c, d) => vertices.push(...a, ...b, ...c, ...a, ...c, ...d)
      const wall = [0.19, 0.185, 0.192, 0.215, 0.19][index]

      // 反投影取得地面坐标。中部保持平整，外侧岩脊与远处立面在深度方向有起伏。
      function point(u, v) {
        const ridge = Math.max(0, (Math.abs(u - 0.5) - 0.408) * 10)
        const wallY = wall + 0.016 * Math.cos((u - 0.5) * 9)
        const [x, y, z] = v < wallY ? camera.wall(u, v, wallY) : camera.ground(u, v)
        const rock = 0.012 * ridge * (1 + Math.sin(v * 51 + u * 26)) * (v > wallY ? 1 : 0.22)
        const shadow = 1 - 0.095 * ridge + 0.025 * ridge * Math.sin(u * 42 - v * 31)
        const sx = 0.5 + (u - 0.5) * (tilt ? 1 - 0.105 * Math.max(0, v - wallY) : 1)
        return [x, y, z + rock, sx, v, shadow]
      }
      const cols = 44,
        rows = 54
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const l = (i / cols) * 1.04 - 0.02,
            r = ((i + 1) / cols) * 1.04 - 0.02,
            t = (j / rows) * 1.08 - 0.03,
            b = ((j + 1) / rows) * 1.08 - 0.03
          quad(point(l, t), point(r, t), point(r, b), point(l, b))
        }
      if (index === 0) {
        // 林地王庭入口，逐层绘制石阶立面和踏面。
        for (let j = 0; j < 5; j++) {
          const y = 0.192 - j * 0.011,
            h = (j + 1) * 0.0066,
            half = 0.184 - 0.006 * j
          const p = (sign, v, z, l) => {
            const u = 0.5 + sign * half,
              [x, d] = camera.ground(u, v)
            return [x, d, z, u, v, l]
          }
          for (const [v0, v1, z0, z1, l] of [
            [y, y, h - 0.0066, h, 0.76],
            [y, y - 0.011, h, h, 1.07],
          ]) {
            quad(p(-1, v0, z0, l), p(1, v0, z0, l), p(1, v1, z1, l), p(-1, v1, z1, l))
          }
        }
      }
      ground = vertices.length / 6
      if (index === 2) {
        for (const [name, x, y, h] of layout[index])
          if (name === 'brazier') {
            for (const sign of [-1, 1]) {
              const base = camera.ground(0.5, y / 100),
                d = base[1],
                w = camera.w(base)
              const flame = (s, z) => [
                (sign * (0.5 - x / 100) + (s - 0.5) * 0.074) * w,
                d - 0.018,
                ((h * 0.71 + z * 7.6) / 100) * w,
                s,
                1 - z,
                1,
              ]
              quad(flame(0, 0), flame(1, 0), flame(1, 1), flame(0, 1))
            }
          }
      }
      fire = vertices.length / 6 - ground
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW)
    }
    function draw(index, aspect, time, flames = false) {
      build(index, aspect, camera.tilted)
      if (flames && !fire) return
      gl.useProgram(program)
      gl.bindVertexArray(vao)
      gl.uniformMatrix4fv(uniforms.vp, false, camera.matrix)
      gl.uniform1i(uniforms.chapter, index)
      gl.uniform1f(uniforms.time, time)
      gl.uniform1i(uniforms.scene, 3)
      gl.uniform1f(uniforms.fire, flames ? 1 : 0)
      gl.activeTexture(gl.TEXTURE3)
      gl.bindTexture(gl.TEXTURE_2D, background)
      if (!flames) {
        gl.drawArrays(gl.TRIANGLES, 0, ground)
      } else {
        gl.depthMask(false)
        gl.disable(gl.DEPTH_TEST)
        gl.blendFunc(gl.ONE, gl.ONE)
        gl.drawArrays(gl.TRIANGLES, ground, fire)
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
        gl.enable(gl.DEPTH_TEST)
        gl.depthMask(true)
      }
    }
    return { load, draw }
  }
  return { create, layout, texture }
})()
