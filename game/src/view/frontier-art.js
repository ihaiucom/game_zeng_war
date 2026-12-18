// UI panoramas share the battlefield's palette. The silhouettes fit the narrow phone crop.
const landscapes = {
  tide: [
    '#0a2b55',
    '#5acacf',
    '#fff1ae',
    '#102f46',
    133,
    42,
    '<path d="M0 98 31 85 65 83 73 73 91 73 102 89 115 94 105 124H0ZM72 75l5-40h12l4 40ZM72 35l11-15 11 15Z"/><rect x="74" y="36" width="18" height="6" fill="#ffdb76"/><path d="M90 36 187 26 190 59 90 42" opacity=".26" fill="#fff9b4"/><path d="M114 83h40l-7 7h-25zm18-2V50l-14 31zm3 0V56l13 25Z"/>',
  ],
  cargo: [
    '#802d3c',
    '#ff9954',
    '#ffef96',
    '#431f31',
    84,
    51,
    '<path d="M0 80Q50 104 114 77T220 76V122H0ZM111 82V48h6V36l7-13 7 13v12h20V35l7-13 7 13v14h5v33h-19V64q-12-22-22 0v18z"/><path fill="#ffdc7a" d="M142 76Q67 82 79 97T36 124h48q31-10 17-22T142 76"/><path d="M49 101v-28h3v28zm2-28q10 11 22 3l-2 14-20-4z"/>',
  ],
  split: [
    '#1d154e',
    '#b26ce3',
    '#f7dfff',
    '#201539',
    69,
    42,
    '<path d="M0 0H92L71 9 59 34 54 17 32 25 11 70 0 80ZM210 0H136L156 9 166 42 173 14 194 42 210 51ZM0 100 53 78 117 108 153 73 210 95V122H0Z"/><path fill="#5df5ff" d="m95 102-5-40 13-37 18 37-8 42-9 7zM80 105 53 60l24 10 15 32zm37-4 10-33 21-19-7 39z"/><path fill="#5663d3" d="m103 25 18 37-8 42-9 7zm14 76 31-52-7 39zm-37 4L53 60l39 42z"/>',
  ],
  wind: [
    '#284f7d',
    '#81dbb6',
    '#fff8c6',
    '#103e4b',
    139,
    40,
    '<path d="m0 69 57 4 20-6 32 3-13 11-14 1-10 17-23-13-11-3-10 9ZM123 85l34-11 53 4v9l-35 2-19 19-9-15ZM67 70l6-33h12l5 33zM65 37l14-19 15 19Z"/><path fill="#fff4bf" d="m78 42-27-21-4 8 31 13-21 27 8 4 13-31 27 21 4-8-31-13 21-27-8-4z"/><path fill="#ebffff" opacity=".52" d="M0 108q40-8 82 0t129-4v18H0ZM109 59q34-10 90-1l-54 4z"/>',
  ],
  storm: [
    '#141536',
    '#5869b0',
    '#adebff',
    '#151a36',
    140,
    32,
    '<path d="M0 39Q34 3 63 22T120 23Q181 6 213 34V0H0ZM0 97l61-21 37 11 39-17 73 31v21H0Z"/><path fill="#c2ffff" d="M102 1 73 37l19-2-21 44 42-54-20 4zM158 10l-15 23 9-1-14 28 25-37-11 4z"/><path d="M50 99V86h13V58h12v28h13V58h12v28h13V58h12v28h12V58h12v28h10v13ZM52 55l53-19 53 19Z"/>',
  ],
  eclipse: [
    '#290f33',
    '#e34851',
    '#ffd274',
    '#210f25',
    104,
    41,
    '<circle cx="104" cy="41" r="14" fill="#200f27"/><path fill="#ffeab2" d="m85 40 18-2 22 2-22 2z"/><circle cx="104" cy="41" r="13" fill="#200f27"/><path d="M0 108 45 79V45l10 19 10-33 10 34 12 9 17-16 17 16 14-9 9-34 9 33 10-19v35l47 28v14H0Z"/><path fill="#ff9553" d="M94 114V91l10-18 11 18v23zm-35-41 6-15 4 15zm79 0 6-15 4 15z"/>',
  ],
}
export function panorama(condition) {
  const [dark, sky, sun, ink, cx, cy, shape] = landscapes[condition]
  const rays = [41, 30, 23, 17]
    .map(
      (r, i) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${sun}" opacity="${i === 3 ? 1 : 0.12}"/>`,
    )
    .join('')
  const sparkles = Array.from(
    { length: 20 },
    (_, i) =>
      `<circle cx="${(i * 47) % 203}" cy="${(i * 13) % 67}" r="${i % 3 ? 0.65 : 1.2}" fill="${sun}" opacity=".64"/>`,
  ).join('')
  return `<svg class="vista" aria-hidden="true" viewBox="0 0 210 122" preserveAspectRatio="xMidYMid slice">
 <defs><linearGradient id="${condition}" x2="0" y2="1"><stop stop-color="${dark}"/><stop offset=".72" stop-color="${sky}"/><stop offset="1" stop-color="${sun}"/></linearGradient></defs>
 <rect width="210" height="122" fill="url(#${condition})"/>${sparkles}${rays}
 <g fill="${ink}"><path opacity=".42" d="M0 66 30 48 60 67 80 58 110 73 162 55 200 70 210 62V125H0Z"/>
 ${shape}<path d="M0 92 26 99 44 91 71 113 119 108 156 103 173 90 210 99V122H0Z"/></g></svg>`
}
