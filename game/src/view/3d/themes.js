// Land, water, canopy and the two pairs of light sources on each map.
export const themes = [
  {
    lamps: [
      [172, 229],
      [475, 88],
    ],
  },
  {
    lamps: [
      [66, 229],
      [475, 45],
    ],
    leaves: [2.65, 0.62, 0.31],
  },
  {
    lamps: [
      [172, 247],
      [475, 88],
    ],
    leaves: [1.5, 1.76, 2.38],
  },
  {
    lamps: [
      [175, 244],
      [485, 74],
    ],
    leaves: [0.6, 1.35, 1.5],
    soil: [0.65, 1.15, 1.44],
    wash: [0.015, 0.102, 0.12],
    river: [0.02, 0.43, 0.62],
  },
  {
    lamps: [
      [195, 169],
      [500, 54],
    ],
    leaves: [2.7, 1.12, 0.28],
    soil: [1.85, 0.98, 0.42],
    wash: [0.16, 0.064, 0.01],
    river: [0.34, 0.14, 0.045],
  },
  {
    lamps: [
      [145, 184],
      [495, 89],
    ],
    leaves: [1.8, 0.6, 2.85],
    soil: [1.14, 0.57, 1.7],
    wash: [0.065, 0.01, 0.108],
    river: [0.25, 0.04, 0.47],
  },
  {
    lamps: [
      [215, 264],
      [500, 84],
    ],
    leaves: [1.51, 1.5, 0.69],
    soil: [1.2, 1.4, 0.82],
    wash: [0.085, 0.13, 0.026],
    river: [0.13, 0.38, 0.46],
  },
  {
    lamps: [
      [235, 264],
      [500, 74],
    ],
    leaves: [0.5, 0.86, 2.35],
    soil: [0.63, 0.73, 1.6],
    wash: [0.018, 0.028, 0.084],
    river: [0.09, 0.23, 0.69],
  },
  {
    lamps: [
      [190, 254],
      [500, 69],
    ],
    leaves: [2.52, 0.43, 1.06],
    soil: [1.36, 0.43, 0.81],
    wash: [0.082, 0.009, 0.052],
    river: [0.56, 0.024, 0.099],
  },
]

// Generate equivalent constant branches in both shader languages. The selector is uniform per draw.
export function terrainStyle(webgpu) {
  const v = webgpu ? 'vec3f' : 'vec3'
  const selected = webgpu ? 'u.selected.w' : 'selected.w'
  const vec = (values) => v + '(' + values.map((x) => x.toFixed(3)).join(',') + ')'
  const cases = themes
    .map(({ lamps, soil, wash, river }, index) => {
      const tint = soil
        ? `rgb=mix(rgb*${vec(soil)}+${vec(wash)}*shade*(1.-road),${vec(river)}*(waves+.32),water);`
        : ''
      return `if(${selected}==${index}.){a=${vec([...lamps[0], 13])};b=${vec([...lamps[1], 15])};${tint}}`
    })
    .join('\n')
  return `${webgpu ? 'var a:vec3f;var b:vec3f;' : 'vec3 a,b;'}
 ${cases}
 ${webgpu ? 'let' : 'float'} d1=nearLight(abs(p),a,52.);
 ${webgpu ? 'let' : 'float'} d2=nearLight(abs(p),b,58.);
 rgb+=fire*(d1*d1+d2*d2)*.62;`
}
