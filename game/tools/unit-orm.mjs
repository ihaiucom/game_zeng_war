import sharp from 'sharp'

// The fourth channel is a dye mask. Resizing RGBA directly premultiplies
// occlusion, roughness and metalness by it, erasing all undyed surfaces.
export async function resizeUnitOrm(image, side) {
  const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width, height } = info
  const mask = Buffer.alloc(width * height)
  for (let i = 0; i < mask.length; i++) {
    mask[i] = data[4 * i + 3]
    data[4 * i + 3] = 255
  }
  const resize = (bytes, channels) =>
    sharp(bytes, { raw: { width, height, channels } }).resize(side, side, { fit: 'fill' })
  const [orm, dye] = await Promise.all([
    resize(data, 4).raw().toBuffer(),
    resize(mask, 1).greyscale().raw().toBuffer(),
  ])
  for (let i = 0; i < dye.length; i++) orm[4 * i + 3] = dye[i]
  return orm
}
