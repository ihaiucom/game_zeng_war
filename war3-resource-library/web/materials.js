// Multipliers are preview colors. The ability tables describe a status, but
// don't specify its color or the alpha seen by an allied observer.
const colors = {
  invisible: [0.82, 0.92, 1, 0.29],
  phase: [0.7, 0.85, 1, 0],
  ethereal: [0.49, 1, 0.68, 0.55],
  chilled: [0.43, 0.68, 1, 1],
  frozen: [0.5, 0.78, 1, 1],
  poison: [0.53, 1, 0.49, 1],
  illusion: [0.4, 0.6, 1, 0.94],
}
const labels = {
  invisible: '隐形 · 友方视角',
  phase: '相位变换',
  ethereal: '虚灵形态',
  chilled: '冰霜减速',
  frozen: '建筑冻结',
  poison: '中毒',
}

export function materialPlan(skill, level, summon) {
  const { code } = skill
  const status = level.status || []
  const self = ['AIvi', 'AOwk', 'Ashm', 'Ahid', 'Apiv', 'Agho', 'Apsh', 'Aetl'].includes(code)
  const ward = !!summon && ['Aeye', 'Asta', 'APwt'].includes(code)
  let kind
  if (ward || ['Aivs', 'AIvi', 'AOwk', 'Ashm', 'Ahid', 'Apiv', 'Agho'].includes(code)) kind = 'invisible'
  else if (code === 'Apsh') kind = 'phase'
  else if (code === 'AHbn' || code === 'Aetl') kind = 'ethereal'
  else if (status.includes('Bfrz')) kind = 'frozen'
  // Frost Armor puts a shield on the ally. The attacking unit, not
  // the shield's wearer, would receive the associated chill.
  else if (
    !status.includes('BUfa') &&
    (status.some((b) => ['Bfro', 'Bfre', 'BHca', 'BCbf'].includes(b)) || skill.id === 'ACcb')
  )
    kind = 'chilled'
  else if (status.some((b) => ['Bpoi', 'Bspo', 'BIpb', 'BEsh'].includes(b)) || code === 'AIpb')
    kind = 'poison'
  if (!kind) return
  const passive = ['Apiv', 'Agho', 'Aetl'].includes(code)
  const fade =
    kind === 'phase'
      ? 0.16
      : ['Aivs', 'Ashm', 'Ahid', 'AOwk'].includes(code)
        ? level.data.dataa || 0.55
        : 0.35
  const delay = ward ? 0.9 : code === 'Apiv' ? level.dur : 0
  const hold = passive || ward ? 2.6 : Math.min(3.4, level.dur || 3.4)
  const restore = !ward && !passive
  const note = labels[kind] + (restore && level.dur > hold ? ' · 缩短持续时间' : '')
  return { kind, self, ward, passive, delay, fade, hold, restore, note }
}

export function materialAt(plan, age) {
  const enter = (age - plan.delay) / plan.fade
  const exit = plan.restore ? 1 - (age - plan.delay - plan.hold) / 0.45 : 1
  const amount = Math.min(1, Math.max(0, Math.min(enter, exit)))
  return amount * amount * (3 - 2 * amount)
}

// SD's opaque draw ignores vertex alpha and its cutout shader discards
// fragments below .75. Keep the original cutout test, then blend just the
// visible surface with constant alpha. No shared model/layer is mutated.
export function fadeRenderer(obj) {
  const { model } = obj
  const gl = model.viewer.gl
  const opaque = obj.renderOpaque,
    translucent = obj.renderTranslucent
  const blended = Object.create(model)
  blended.batches = model.batches.map((batch) => {
    const layer = Object.assign(Object.create(batch.layer), {
      blended: true,
      blendSrc: gl.CONSTANT_ALPHA,
      blendDst: gl.ONE_MINUS_CONSTANT_ALPHA,
      noDepthSet: true,
    })
    return Object.assign(Object.create(batch), { layer })
  })
  const groups = model.opaqueGroups.map((g) => Object.assign(Object.create(g), { model: blended }))
  obj.renderOpaque = function () {
    if (this.vertexColor[3] === 1) opaque.call(this)
  }
  obj.renderTranslucent = function () {
    const alpha = this.vertexColor[3]
    if (alpha <= 0) return
    if (alpha < 1) {
      this.vertexColor[3] = 1
      try {
        // A depth-only pass prevents overlapping triangles from accumulating
        // opacity through the front of the character.
        gl.colorMask(false, false, false, false)
        opaque.call(this)
        gl.colorMask(true, true, true, true)
        gl.blendColor(0, 0, 0, alpha)
        for (const group of groups) group.render(this)
      } finally {
        gl.colorMask(true, true, true, true)
        gl.blendColor(0, 0, 0, 0)
        this.vertexColor[3] = alpha
      }
    }
    translucent.call(this)
  }
}

export function applyMaterial(actor, kind, amount) {
  const rgba = colors[kind]
  if (rgba[3] < 1 && !actor.fades) {
    fadeRenderer(actor.obj)
    actor.fades = true
  }
  actor.obj.setVertexColor(rgba.map((value) => 1 + (value - 1) * amount))
}
