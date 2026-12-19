import { unpackVertices, unpackPoses } from './codec.js'

const $ = (id) => document.getElementById(id)
export const compact = () =>
  matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || innerWidth <= 720
let highest = 0
export function progress(percent, label, note = '') {
  highest = Math.min(100, Math.max(highest, Math.round(percent)))
  $('loadBar').value = highest
  $('loadValue').textContent = highest + '%'
  $('loadLabel').textContent = label
  $('loadNote').textContent = note
}
export function chooseRenderer(name) {
  const url = new URL(location.href)
  if (name) url.searchParams.set('renderer', name)
  else url.searchParams.delete('renderer')
  history.replaceState(null, '', url)
  location.reload()
}

export function recovery(reason) {
  $('loadLabel').textContent = '未能加载 3D 战场'
  $('loadNote').textContent = reason
  $('loadActions').hidden = false
  $('again').onclick = () => chooseRenderer('')
  $('lightMode').onclick = () => chooseRenderer('webgl')
  return new Promise((resolve) => {
    $('use2d').onclick = () => {
      $('loadActions').hidden = true
      resolve()
    }
  })
}

async function download(file, onChunk, expected) {
  const url = './assets/' + file
  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController()
    let timer
    function reset() {
      clearTimeout(timer)
      timer = setTimeout(() => controller.abort(), 18000)
    }
    reset()
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        cache: attempt === 1 ? 'default' : 'reload',
      })
      if (!response.ok) throw Error(file + ' HTTP ' + response.status)
      const total = expected || Number(response.headers.get('Content-Length'))
      if (!total || !response.body || !onChunk) return new Uint8Array(await response.arrayBuffer())
      const reader = response.body.getReader()
      const data = new Uint8Array(total)
      let received = 0
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        reset()
        data.set(value, received)
        received += value.byteLength
        onChunk(received, total)
      }
      if (received !== total) throw Error('资源包下载不完整')
      return data
    } catch (error) {
      controller.abort()
      if (attempt === 2) throw error
      $('loadNote').textContent = '连接中断，正在重试…'
    } finally {
      clearTimeout(timer)
    }
  }
}

const mb = (n) => (n / 1e6).toFixed(2) + ' MB'
const parse = (data) => JSON.parse(new TextDecoder().decode(data))
async function fetchBundle(meta, small) {
  const { file, bytes } = meta
  const [zip, { unzipSync }] = await Promise.all([
    download(
      file,
      (n, total) =>
        progress(
          4 + (70 * n) / total,
          '下载' + (small ? '经典版' : '高清版') + ' 3D 资源',
          mb(n) + ' / ' + mb(total),
        ),
      bytes,
    ),
    import('../../../node_modules/fflate/esm/browser.js'),
  ])
  progress(75, '解压模型与骨骼动画', mb(zip.length))
  if (bytes && globalThis.crypto?.subtle) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', zip))
    const hash = Array.from(digest.slice(0, 8), (x) => x.toString(16).padStart(2, '0')).join('')
    if (!file.includes(hash)) throw Error('资源校验失败')
  }
  const files = unzipSync(zip)
  const format = parse(files['pack.json'])
  if (small || format.vertexFormat === 'packed26')
    files['vertices.bin'] = unpackVertices(files['vertices.bin'])
  if (format.poseFormat === 'affine16')
    files['poses.bin'] = unpackPoses(files['poses.bin'], format.translationScale)
  return files
}
async function fetchFiles() {
  const revision = '?pack=5'
  const files = { 'pack.json': await download('pack.json' + revision) }
  const names = ['vertices.bin', 'indices.bin', 'poses.bin']
  for (const i of parse(files['pack.json']).materials.keys())
    names.push('c' + i + '.webp', 'n' + i + '.webp')
  let next = 0,
    done = 0
  async function worker() {
    while (next < names.length) {
      const name = names[next++]
      files[name] = await download(name + revision)
      done++
      progress(4 + (70 * done) / names.length, '加载 3D 资源', done + ' / ' + names.length + ' 个文件')
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  return files
}
export async function loadAssets(small, bundles) {
  let files
  const meta = document.documentElement.dataset.packs
  if (meta || small || bundles) {
    try {
      const type = small ? 'mobile' : 'desktop'
      const entry = meta
        ? JSON.parse(meta)[type]
        : { file: bundles ? bundles[type] + '?pack=3' : 'mobile.bin?pack=5' }
      files = await fetchBundle(entry, small)
    } catch (error) {
      // Never follow a failed mobile download with a much larger HD transfer.
      if (small || bundles) throw error
      console.warn('Bundle failed, loading individual files', error.message)
      progress(4, '切换到分文件下载')
    }
  }
  files ??= await fetchFiles()
  const pack = parse(files['pack.json'])
  const textureSize = small ? 256 : 512
  async function image(key, side = textureSize) {
    const blob = new Blob([files[key]], { type: 'image/webp' })
    let img
    if (typeof createImageBitmap === 'function') {
      try {
        img = await createImageBitmap(blob, {
          resizeWidth: side,
          resizeHeight: side,
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        })
      } catch {}
    }
    if (!img) {
      img = new Image()
      const url = URL.createObjectURL(blob)
      try {
        img.src = url
        await img.decode()
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    if (img.width === side && img.height === side) return img
    // Older WebKit ignores the resize options. Use a private canvas for each outstanding upload.
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = side
    canvas.getContext('2d').drawImage(img, 0, 0, side, side)
    img.close?.()
    return canvas
  }
  const get = (file) =>
    files[file].buffer.slice(files[file].byteOffset, files[file].byteOffset + files[file].byteLength)
  return {
    pack,
    small,
    side: textureSize,
    image,
    get,
    release() {
      files = {}
    },
  }
}
