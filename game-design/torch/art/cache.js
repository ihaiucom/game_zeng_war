'use strict'
// HTTP 局域网与 HTTPS 站点共用同一套按文件版本。双击本地入口时保留原路径。
const TorchCache = (() => {
  const versions = JSON.parse(document.getElementById('torch-versions').textContent)
  const build = document.documentElement.dataset.build
  const url = (file) => versions[file] ? file + '?v=' + versions[file] : file
  const budget = 96 * 1024 * 1024
  let database
  let quotaFull = false

  // 大包再存一份到 IndexedDB，保障手机重开或浏览器清理 HTTP 缓存后的复用。
  // 与存档分库，读写失败或空间不足时仍可走普通 HTTP。
  function open() {
    if (database) return database
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('torch.assets:' + new URL('.', location.href).pathname, 1)
      request.onupgradeneeded = () => request.result.createObjectStore('files')
      request.onerror = request.onblocked = () => reject()
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => db.close()
        resolve(db)
      }
    }).catch(() => null)
    return database
  }
  async function read(file) {
    const db = await open()
    if (!db) return null
    return new Promise((resolve, reject) => {
      const request = db.transaction('files').objectStore('files').get(file)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }
  async function save(file, version, data) {
    const db = await open()
    if (!db || quotaFull || data.byteLength > budget) return
    // 同一路径只留一版。按写入先后回收，仅读取大小清单，不扫描包体。
    const transaction = db.transaction('files', 'readwrite')
    transaction.onabort = () => {
      // 空间不足时本页只读已有缓存，避免每个音效或单位都重复尝试写入。
      if (transaction.error?.name === 'QuotaExceededError') quotaFull = true
    }
    const store = transaction.objectStore('files')
    const request = store.get('sizes')
    request.onsuccess = () => {
      if (quotaFull) return
      const sizes = request.result || {}
      delete sizes[file]
      sizes[file] = data.byteLength
      let total = Object.values(sizes).reduce((sum, n) => sum + n, 0)
      for (const path of Object.keys(sizes)) {
        if (total <= budget && (!build || versions[path])) continue
        total -= sizes[path]
        store.delete(path)
        delete sizes[path]
      }
      store.put({ version, data }, file)
      store.put(sizes, 'sizes')
    }
  }

  // 只有通过解析或音频解码的完整响应才能入库。损坏的缓存直接重取。
  async function load(file, decode, options = {}) {
    const version = versions[file]
    let timer
    const stored = await Promise.race([
      read(file).catch(() => null),
      new Promise((resolve) => { timer = setTimeout(resolve, 500) }),
    ])
    clearTimeout(timer)
    options.signal?.throwIfAborted?.()
    // 未生成版本表的静态服务通过条件请求核对单个包，304 直接读本机。
    let response, hit = version && version === stored?.version
    if (!version && stored?.version?.includes('"')) {
      response = await fetch(file, {
        ...options, headers: { 'If-None-Match': stored.version }, cache: 'no-store',
      })
      hit = response.status === 304
    }
    if (hit) {
      try {
        return await decode(stored.data)
      } catch {
        response = null
      }
    }
    response ??= await fetch(url(file), {
      ...options,
      cache: hit ? 'reload' : version ? 'force-cache' : 'no-cache',
    })
    if (response.status === 409) check(true)
    if (response.status !== 200) throw Error(file + ' ' + response.status)
    const data = await response.arrayBuffer()
    const value = await decode(data)
    const tag = version || response.headers.get('ETag')
    if (tag && !options.signal?.aborted) save(file, tag, data).catch(() => {})
    return value
  }

  let next, checking = false, lastCheck = 0
  async function check(force = false) {
    if (!build || next || checking || document.hidden || (!force && Date.now() - lastCheck < 60000)) return
    checking = true
    lastCheck = Date.now()
    try {
      const response = await fetch('version.json', { cache: 'no-cache' })
      if (!response.ok) return
      const info = await response.json()
      if (/^[a-f0-9]{20}$/.test(info.build) && info.build !== build) {
        next = info.build
        document.getElementById('updateGame').hidden = false
      }
    } catch {
      // 临时断网不影响正在进行的远征。
    } finally {
      checking = false
    }
  }
  function refresh() {
    if (!next || mode !== 'prep') return
    Adventure.save()
    const entry = new URL(location.href)
    entry.searchParams.set('build', next)
    location.replace(entry)
  }
  addEventListener('pageshow', (event) => {
    if (event.persisted || location.protocol === 'https:') check(true)
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check()
  })
  return { url, load, check, refresh }
})()
