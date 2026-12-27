import { endpoint, norm, resolveModel, resolveTexture } from '../shared/catalog.js'

// The viewer skips an event when its resource resolves to undefined.
// A placeholder texture is valid only for a texture slot. MDX particles,
// attachments and SPN events call addInstance() on any truthy resource.
export function viewerResource(db, src, model = '', high = false) {
  if (typeof src !== 'string' || !src.trim()) return
  const path = src.trim()
  if (/\.slk$/i.test(path)) return endpoint('support', norm(path))
  if (/\.md[lx]$/i.test(path)) {
    const row = resolveModel(db.modelIndex, path, high)
    return row ? endpoint('model', row.file) : undefined
  }
  if (!/\.(?:tif|tga|png|bmp|blp|dds|jpg)$/i.test(path)) return
  const tex = resolveTexture(db.textureIndex, path, high, model)
  if (!tex) return new ImageData(1, 1)
  return endpoint(tex.format.startsWith('DX10') || tex.width % 4 || tex.height % 4 ? 'png' : 'raw', tex.file)
}
