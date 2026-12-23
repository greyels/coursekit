import { feature } from './features.js'
// A fictional practice area. Generate the same terrain on each load.
const W = 1800,
  H = 2160
export const demoCourse = {
  name: 'Forest Loop',
  pace: 8,
  // Controls sit on different feature types, so the legend shows varied pictograms.
  points: [
    [-178, 215], // start: path and road crossing
    [-360, 56], // green cross
    [-303, -136], // boulder
    [19, -222], // hollow
    [165, -9], // stream bend
    [302, 21], // path junction
    [22, 246], // cliff
    [-5, 90], // boulder
    [-105, 223], // finish
  ].map(([x, y], i) => ({
    x: x + W / 2,
    y: y + H / 2,
    ...(!i ? { type: 'start' } : i === 8 ? { type: 'finish' } : { type: 'control', code: 30 + i }),
  })),
}

function randomSequence() {
  let n = 1729
  return () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296
}

function noiseGenerator(rand) {
  const values = Float32Array.from({ length: 65536 }, () => rand() * 2 - 1)
  const at = (x, y) => values[(x & 255) + (y & 255) * 256]
  const smooth = (t) => t * t * (3 - 2 * t)
  return (x, y, k) => {
    x /= k
    y /= k
    const a = Math.floor(x),
      b = Math.floor(y),
      u = smooth(x - a),
      v = smooth(y - b)
    return (
      (at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) +
      (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v
    )
  }
}

// Trace level sets on a regular grid. Join matching edges into long SVG paths.
function contours(step, field, levels) {
  const w = Math.ceil(W / step) + 1,
    h = Math.ceil(H / step) + 1
  const grid = Float32Array.from({ length: w * h }, (_, i) => {
    const x = i % w,
      y = Math.floor(i / w)
    return x && y && x < w - 1 && y < h - 1 ? field(x * step - W / 2, y * step - H / 2) : -100
  })
  return levels.map((level) => {
    const lines = new Map(),
      pts = new Map()
    const link = (a, b) => {
      if (!lines.has(a)) lines.set(a, [])
      lines.get(a).push(b)
    }
    function edge(i, d) {
      const key = i * 2 + Number(d === w)
      if (!pts.has(key)) {
        const f = (level - grid[i]) / (grid[i + d] - grid[i])
        const x = ((i % w) + (d === 1 ? f : 0)) * step - W / 2
        const y = (Math.floor(i / w) + (d === w ? f : 0)) * step - H / 2
        pts.set(key, Math.round(x * 10) / 10 + ',' + Math.round(y * 10) / 10)
      }
      return key
    }
    for (let y = 0; y < h - 1; y++)
      for (let x = 0; x < w - 1; x++) {
        const i = x + y * w
        const a = grid[i] > level,
          b = grid[i + 1] > level,
          c = grid[i + w + 1] > level,
          d = grid[i + w] > level
        if (a === b && b === c && c === d) continue
        const edges = []
        if (a !== b) edges.push(edge(i, 1))
        if (b !== c) edges.push(edge(i + 1, w))
        if (c !== d) edges.push(edge(i + w, 1))
        if (d !== a) edges.push(edge(i, w))
        for (let j = 0; j < edges.length; j += 2) {
          link(edges[j], edges[j + 1])
          link(edges[j + 1], edges[j])
        }
      }
    const parts = []
    for (const start of lines.keys()) {
      const path = []
      let i = start
      while (lines.has(i)) {
        path.push(pts.get(i))
        const choices = lines.get(i)
        lines.delete(i)
        i = choices.find((k) => lines.has(k))
      }
      if (path.length > 4) parts.push('M' + path.join(' ') + 'Z')
    }
    return parts.join('')
  })
}

export function demoMap() {
  const rnd = randomSequence(),
    noise = noiseGenerator(rnd)
  const terrain = contours(
    4,
    (x, y) => {
      const u = x + 17 * noise(x, y, 75) + 5 * noise(x, y, 30),
        v = y + 17 * noise(y, -x, 90)
      return (
        7 * noise(u + 70, v, 205) +
        4 * noise(u, v + 20, 99) +
        1.4 * noise(u - 300, v, 46) +
        0.45 * noise(x, y, 22) +
        0.12 * noise(y, x, 10)
      )
    },
    Array.from({ length: 25 }, (_, i) => i - 12),
  )
  const vegetation = contours(
    5,
    (x, y) =>
      noise(x + 73, y, 136) +
      0.45 * noise(x, y, 61) +
      0.24 * noise(y, x, 26) +
      0.14 * noise(x, -y, 11),
    [0.13, 0.53, 0.9],
  )
  const open = contours(
    5,
    (x, y) => noise(x + 765, y + 671, 120) + 0.36 * noise(y, x + 115, 51) + 0.13 * noise(x, y, 15),
    [0.59, 0.78],
  )
  const features = []
  const xy = (x, y) => [x + W / 2, y + H / 2]
  const art = []
  const path = (d, fill, stroke = 'none', width = 1, extra = '') =>
    art.push(`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" ${extra}/>`)
  art.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="-900 -1080 1800 2160">
  <defs>
    <pattern id="scrub" width="4.3" height="4" patternUnits="userSpaceOnUse"><path d="M1 0v4" stroke="#52bd66" stroke-width="1.5"/></pattern>
    <pattern id="marsh" width="4" height="5" patternUnits="userSpaceOnUse"><path d="M0 1h4" stroke="#58b8e3" stroke-width="1.5"/></pattern>
    <pattern id="grass" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#ffe89b"/><circle cx="2" cy="2" r="1.6" fill="white"/></pattern>
  </defs><rect x="-900" y="-1080" width="1800" height="1350" fill="#fffef8"/>`)
  vegetation.forEach((d, i) =>
    path(d, ['#c7edb7', '#91dc98', '#55c482'][i], 'none', 0, 'fill-rule="evenodd"'),
  )
  open.forEach((d, i) => path(d, ['#ffedab', '#ffda68'][i], 'none', 0, 'fill-rule="evenodd"'))
  for (let i = 0; i < 115; i++) {
    const x = Math.floor(rnd() * W - W / 2),
      y = Math.floor(rnd() * H - H / 2)
    art.push(`<g transform="translate(${x} ${y}) scale(${(0.3 + rnd()).toFixed(2)})">`)
    path(
      'M-34 2L-25 -14 -12 -13 -3 -20 11 -16 29 -21 31 -10 23 7 28 17 10 26 1 19 -15 20Z',
      'url(#' + ['scrub', 'marsh', 'grass'][i % 3] + ')',
    )
    art.push('</g>')
  }
  terrain.forEach((d, i) =>
    path(
      d,
      'none',
      i % 5 === 2 ? '#b47742' : '#ca905b',
      i % 5 === 2 ? 1.65 : 0.9,
      'stroke-linejoin="round"',
    ),
  )
  const stream =
    'M-880 -483 Q-623 -418 -545 -320 T-407 -176 Q-393 -165 -400 -133 T-354 -86 Q-329 -87 -299 -47 C-274 -11 -226 -26 -207 -15 S-157 -29 -122 -2 S-90 -11 -57 5 Q-11 24 34 8 T113 -3 Q136 8 165 -9 S209 -54 242 -44 L291 -36 Q342 -21 374 20'
  path(stream, 'none', '#42afe0', 2.2)
  const trails = [
    'M-900 -220L-566 -99 -478 -116 -354 -86 -258 -136 -243 -147 -191 -190 -157 -172 -114 -179 -48 -240 -23 -270 87 -268 140 -221 182 -152 249 -136 348 -175 421 -245 550 -285 900 -260',
    'M-491 675L-343 446 -304 373 -318 302 -289 241 -305 171 -318 64 -295 38 -299 -47 -354 -86 -360 -130 -440 -212 -438 -284 -387 -335 -366 -414 -453 -675',
    'M-900 321L-611 346 -542 310 -470 331 -401 309 -318 302 -257 270 -178 215 -105 223 -28 284 24 261 88 269 125 185 198 201 275 163 316 181 385 315 504 390 563 675',
    'M-566 -99L-534 -9 -467 24 -399 20 -318 64 -254 52 -209 63 -137 27 -92 44 -23 53 24 35 46 53 118 36 201 83 255 62 302 21 291 -36 318 -100 348 -175 284 -240 301 -310 230 -371 196 -474 287 -675',
    'M-203 -675L-144 -421 -163 -349 -157 -293 -191 -190 -174 -135 -195 -74 -161 -16 -137 27 -151 93 -211 160 -178 215 -220 341 -193 388 -105 441 -92 504 -20 675',
    'M-23 -270L-3 -191 -58 -153 -29 -109 -62 -45 -23 53 -51 130 -32 179 -105 223',
    'M351 675L275 420 166 294 88 269 26 180 -32 179 -101 162 -151 93 -220 77 -254 52 -282 -17 -258 -136 -276 -226 -340 -289 -387 -335',
    'M140 -221L74 -160 91 -94 128 -37 118 36 81 96 125 185 189 139 201 83 242 -44 249 -136',
    'M-195 -74L-98 -95 -29 -109 26 -90 91 -94 182 -152 179 -89 242 -44',
    'M-542 310L-520 179 -436 132 -399 20 -429 -32 -478 -116 -492 -213 -560 -270 -619 -482',
    'M-436 132L-411 185 -344 153 -305 171 -211 160 -257 270',
    'M-163 -349L-99 -314 -23 -270 28 -368 115 -334 140 -221 284 -240 421 -245 412 -345 532 -403 551 -510',
    'M-48 -240L74 -160 26 -90 34 8 24 35 26 180',
    'M302 21L311 97 275 163 304 245 230 371 275 420',
    'M-453 -675L-347 -791 -274 -711 -288 -675 -198 -644 -203 -675 -129 -801 115 -846 232 -711 287 -675 401 -635 570 -701 680 -928',
    'M-343 446L-225 583 -220 683 -80 829 13 870 79 750 63 591 196 510 324 556 351 675 230 773 224 935',
    'M-92 504L63 591 -20 675 33 751 230 773 318 854 416 811 510 660 476 613 324 556',
    'M-51 130L26 180 81 96 189 139 255 62',
    'M-340 -289L-276 -226 -243 -147 -174 -135 -114 -179 -98 -95 -62 -45 -92 44',
  ]
  trails.forEach((d, i) =>
    path(
      d,
      'none',
      '#383833',
      i < 6 ? 1.8 : 1.35,
      `stroke-dasharray="${i < 6 ? '9 4' : '5 3.5'}" stroke-linejoin="round"`,
    ),
  )
  const road =
    'M-900 30 Q-639 89 -520 179 Q-438 235 -339 209 T-178 215 Q-119 249 -84 280 T14 323 Q77 327 152 372 T314 395 Q468 350 505 435 T900 542 M-520 179 Q-582 19 -534 -9 T-477 -149 Q-462 -265 -330 -367 T-288 -675'
  for (const trail of trails) {
    const values = trail.slice(1).split(/[L ]/).map(Number)
    const coords = []
    for (let i = 0; i < values.length; i += 2) coords.push(xy(values[i], values[i + 1]))
    features.push(feature('track', coords))
  }
  // Sample the curved paths with the same SVG implementation that draws them.
  if (typeof document !== 'undefined') {
    const curve = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    for (const [kind, d] of [
      ['road', road],
      ['stream', stream],
    ]) {
      for (const part of d.split(' M')) {
        curve.setAttribute('d', part.startsWith('M') ? part : 'M' + part)
        const length = curve.getTotalLength()
        const coords = []
        for (let i = 0; i < length + 5; i += 5) {
          const { x, y } = curve.getPointAtLength(Math.min(i, length))
          coords.push(xy(x, y))
        }
        features.push(feature(kind, coords))
      }
    }
  }
  path(road, 'none', '#43423b', 6)
  path(road, 'none', '#ffcb88', 3.3)
  for (let i = 0; i < 1060; i++) {
    const x = Math.round(rnd() * W - W / 2),
      y = Math.round(rnd() * H - H / 2)
    const r = Math.round(rnd() * 180)
    features.push(feature(['cliff', 'circledCross', 'hollow'][i % 7] ?? 'boulder', [xy(x, y)]))
    art.push(`<g transform="translate(${x} ${y}) rotate(${r})">`)
    if (i % 7 === 0) path('M-8 1L0 -2 9 2 M-6 1l2 5M1 -2v6 M8 2l-2 4', 'none', '#252824', 2.4)
    else if (i % 7 === 1) path('M-3 -3L3 3M3 -3L-3 3', 'none', '#3aa956', 1.8)
    else if (i % 7 === 2) path('M-5 0Q0 8 5 0', 'none', '#b67943', 1.7)
    else art.push(`<circle r="${i % 7 === 3 ? 2.8 : 1.9}" fill="#242720"/>`)
    if (i % 5 === 0) path('M6 4l4 4 -6 1Z M-6 7l4 2 -3 3Z', '#292b26')
    art.push('</g>')
  }
  for (const [x, y, angle] of [
    [-465, 255, 8],
    [-418, 251, 8],
    [-199, 251, 19],
    [-173, 276, 24],
    [-135, 291, 32],
    [-95, 327, 32],
    [120, 425, -10],
    [-564, 59, 15],
    [319, -323, -28],
    [357, -338, -28],
  ]) {
    art.push(`<g transform="translate(${x} ${y}) rotate(${angle}) scale(.44)">`)
    path('M-45 -31h80v84h-89z', '#ffdf85', '#a18b4e', 1)
    path(
      x % 2
        ? 'M-32 -19h24v13h-24zM4 -23h9v16h-9zM-14 8h26v12h-26zM-36 19h11v18h-11z'
        : 'M-36 -23h38v20h-38zM-16 8h16v27h-16zM5 33h12v10h-12z',
      '#45463f',
    )
    art.push('</g>')
  }
  const lake =
    'M900 -421 L654 -346 Q596 -328 573 -282 L544 -217 531 -180 474 -152 Q462 -148 464 -123 L433 -117 425 -98 411 -94 Q402 -85 392 -56 L386 -51 375 -56 359 -49 Q350 -37 362 -25 L373 -18 382 2 Q379 7 367 9 L358 24 348 33 Q330 55 346 69 L374 92 377 102 371 134 Q370 145 408 152 L426 175 441 179 449 194 510 210 537 253 615 208 690 230 807 189 900 231Z'
  path(lake, '#91d5f3', '#2899d0', 2.2)
  path('M478 42l22 -19 20 9 5 18 -15 21 -34 -13z', '#b0e39f', '#2899d0', 1.7)
  path('M-690 -291l83 -40 38 64 12 61 -43 80 -53 9 -34 -31 -66 -9 -4 -68z', '#91d5f3', '#2899d0', 2)
  for (let x = -852; x < W / 2; x += 210)
    path(`M${x} -1080v2160`, 'none', '#409ac9', 0.8, 'opacity=".58"')
  art.push(`<g font-family="Georgia,serif" font-style="italic" font-size="17" letter-spacing="2" text-anchor="middle" fill="#534d36" style="paint-order:stroke" stroke="#fffef6" stroke-width="3">
    <text x="-398" y="-213">Högåsen</text><text x="50" y="-47">Lindberget</text>
    <text x="197" y="302">Skogby</text><text x="-401" y="390">Västergård</text>
    <text x="446" y="12" transform="rotate(-52 446 12)" fill="#197da5" stroke="none" font-size="20">Lillsjön</text>
  </g></svg>`)
  return {
    name: 'Lindås Forest',
    key: 'demo',
    features,
    width: W,
    height: H,
    left: 0,
    top: H,
    scale: 10000,
    units: 5,
    svg: art.join(''),
  }
}
