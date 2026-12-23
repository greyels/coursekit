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
    [-336, 40], // boulder
    [-304, -200], // hollow
    [-39, -326], // cliff
    [206, -32], // stream bend
    [302, 21], // path junction
    [61, 198], // boulder
    [-12, 4], // green cross
    [-105, 223], // finish
  ].map(([x, y], i) => ({
    x: x + W / 2,
    y: y + H / 2,
    ...(!i ? { type: 'start' } : i === 8 ? { type: 'finish' } : { type: 'control', code: 30 + i }),
  })),
  // The automatic symbols name the stream, but not its bend.
  appearance: { legend: { entries: { 34: { symbols: { D: 'stream', F: 'bend' } } } } },
}

// A short hash of the demo. A browser drops its saved demo project when this changes.
function fingerprint(text) {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return (hash >>> 0).toString(36)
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

// Sample an SVG path with absolute M, L, Q, T, C, S and Z commands into polylines.
function samplePath(d, spacing = 4) {
  const tokens = d.match(/[MLQTCSZ]|-?\d*\.?\d+/g)
  const lines = []
  let i = 0,
    cmd = '',
    prev = '',
    x = 0,
    y = 0,
    cx = 0,
    cy = 0,
    line
  const num = () => Number(tokens[i++])
  const add = (at, length) => {
    const n = Math.max(1, Math.ceil(length / spacing))
    for (let k = 1; k <= n; k++) line.push(at(k / n))
  }
  const straight = (nx, ny) => {
    const [ax, ay] = [x, y]
    add((t) => [ax + (nx - ax) * t, ay + (ny - ay) * t], Math.hypot(nx - ax, ny - ay))
    ;[cx, cy, x, y] = [nx, ny, nx, ny]
  }
  const quad = (qx, qy, nx, ny) => {
    const [ax, ay] = [x, y]
    const length = (Math.hypot(qx - ax, qy - ay) + Math.hypot(nx - qx, ny - qy)) * 0.5
    add(
      (t) => {
        const u = 1 - t
        return [u * u * ax + 2 * u * t * qx + t * t * nx, u * u * ay + 2 * u * t * qy + t * t * ny]
      },
      length + Math.hypot(nx - ax, ny - ay) * 0.5,
    )
    ;[cx, cy, x, y] = [qx, qy, nx, ny]
  }
  const cubic = (px, py, qx, qy, nx, ny) => {
    const [ax, ay] = [x, y]
    const length =
      Math.hypot(px - ax, py - ay) + Math.hypot(qx - px, qy - py) + Math.hypot(nx - qx, ny - qy)
    add((t) => {
      const u = 1 - t
      const at = (a, b, c, e) => u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * e
      return [at(ax, px, qx, nx), at(ay, py, qy, ny)]
    }, length)
    ;[cx, cy, x, y] = [qx, qy, nx, ny]
  }
  while (i < tokens.length) {
    if (/[A-Z]/.test(tokens[i])) cmd = tokens[i++]
    if (cmd === 'M') {
      x = num()
      y = num()
      line = [[x, y]]
      lines.push(line)
      cmd = 'L'
      prev = 'M'
      continue
    }
    if (cmd === 'Z') {
      straight(...line[0])
      cmd = prev = 'Z'
      continue
    }
    if (cmd === 'L') straight(num(), num())
    else if (cmd === 'Q') quad(num(), num(), num(), num())
    else if (cmd === 'T') {
      const smooth = 'QT'.includes(prev)
      quad(smooth ? 2 * x - cx : x, smooth ? 2 * y - cy : y, num(), num())
    } else if (cmd === 'C') cubic(num(), num(), num(), num(), num(), num())
    else if (cmd === 'S') {
      const smooth = 'CS'.includes(prev)
      cubic(smooth ? 2 * x - cx : x, smooth ? 2 * y - cy : y, num(), num(), num(), num())
    } else throw Error('Unsupported path command ' + cmd)
    prev = cmd
  }
  return lines
}

// Draw a polyline as a smooth curve that still passes through every point.
function smoothPath(points, closed = false) {
  const n = points.length
  const at = (i) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))])
  const r = (v) => Math.round(v * 10) / 10
  const direction = (a, b) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
  }
  let d = `M${r(points[0][0])} ${r(points[0][1])}`
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p1 = at(i),
      p2 = at(i + 1)
    const a = direction(at(i - 1), p2),
      b = direction(p1, at(i + 2))
    // Round the corners; keep long stretches close to straight.
    const k = Math.min(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 0.22, 30)
    d += `C${r(p1[0] + a[0] * k)} ${r(p1[1] + a[1] * k)} ${r(p2[0] - b[0] * k)} ${r(p2[1] - b[1] * k)} ${r(p2[0])} ${r(p2[1])}`
  }
  return closed ? d + 'Z' : d
}

const numbers = (d) => {
  const values = d.match(/-?\d+(\.\d+)?/g).map(Number)
  const points = []
  for (let i = 0; i < values.length; i += 2) points.push([values[i], values[i + 1]])
  return points
}

// Fill the ground with water from the map edge and the lakes, lowest places first.
// Returns whether the ground just below a place is a closed hollow, deeper than one contour.
function hollows(heights, open, cols, rows) {
  const level = new Float32Array(cols * rows),
    parent = new Int32Array(cols * rows).fill(-1),
    heap = []
  const push = (k, from, value) => {
    parent[k] = from
    level[k] = value
    let i = heap.push(k) - 1
    while (i) {
      const up = (i - 1) >> 1
      if (level[heap[up]] <= value) break
      heap[i] = heap[up]
      i = up
    }
    heap[i] = k
  }
  const pop = () => {
    const first = heap[0],
      last = heap.pop()
    if (!heap.length) return first
    let i = 0
    for (;;) {
      let next = 2 * i + 1
      if (next >= heap.length) break
      if (next + 1 < heap.length && level[heap[next + 1]] < level[heap[next]]) next++
      if (level[heap[next]] >= level[last]) break
      heap[i] = heap[next]
      i = next
    }
    heap[i] = last
    return first
  }
  for (let k = 0; k < heights.length; k++) {
    const i = k % cols,
      j = (k - i) / cols
    if (open[k] || !i || !j || i === cols - 1 || j === rows - 1) push(k, k, heights[k])
  }
  while (heap.length) {
    const k = pop(),
      x = k % cols,
      y = (k - x) / cols
    for (let j = Math.max(0, y - 1); j <= Math.min(rows - 1, y + 1); j++)
      for (let i = Math.max(0, x - 1); i <= Math.min(cols - 1, x + 1); i++) {
        const next = i + j * cols
        if (parent[next] < 0) push(next, k, Math.max(level[k], heights[next]))
      }
  }
  return (k, steps) => {
    for (let n = 0; n <= steps; n++, k = parent[k]) if (level[k] - heights[k] > 1) return true
    return false
  }
}

export function demoMap() {
  const rnd = randomSequence(),
    noise = noiseGenerator(rnd)
  const features = []
  const xy = ([x, y]) => [x + W / 2, y + H / 2]

  // Fixed layout: paths, road, water and buildings.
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
  ].map((d) => smoothPath(numbers(d)))
  const road =
    'M-900 30 Q-639 89 -520 179 Q-438 235 -339 209 T-178 215 Q-119 249 -84 280 T14 323 Q77 327 152 372 T314 395 Q468 350 505 435 T900 542 M-520 179 Q-582 19 -534 -9 T-477 -149 Q-462 -265 -330 -367 T-288 -675'
  // The stream feeds the pond, leaves it and runs down its valley to the lake.
  const streams = [
    [
      [-880, -483],
      [-810, -452],
      [-748, -398],
      [-708, -336],
      [-676, -286],
    ],
    [
      [-572, -236],
      [-512, -205],
      [-448, -196],
      [-407, -170],
      [-398, -130],
      [-388, -78],
      [-346, -36],
      [-300, -20],
      [-250, -26],
      [-207, -14],
      [-165, -2],
      [-122, -2],
      [-57, 6],
      [-11, 21],
      [34, 8],
      [113, -3],
      [165, -9],
      [206, -32],
      [252, -16],
      [301, -22],
      [340, 0],
      [376, 22],
    ],
  ].map((points) => smoothPath(points))
  const lake =
    'M900 -421 L654 -346 Q596 -328 573 -282 L544 -217 531 -180 474 -152 Q462 -148 464 -123 L433 -117 425 -98 411 -94 Q402 -85 392 -56 L386 -51 375 -56 359 -49 Q350 -37 362 -25 L373 -18 382 2 Q379 7 367 9 L358 24 348 33 Q330 55 346 69 L374 92 377 102 371 134 Q370 145 408 152 L426 175 441 179 449 194 510 210 537 253 615 208 690 230 807 189 900 231 L1000 231 1000 -421Z'
  const pond =
    'M-690 -291L-607 -331 -569 -267 -557 -206 -600 -126 -653 -117 -687 -148 -753 -157 -757 -225Z'
  const houses = [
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
  ]

  // Terrain: rolling hills on a slope that falls towards the lake.
  const step = 4,
    gw = W / step + 1,
    gh = H / step + 1
  const heights = new Float32Array(gw * gh)
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const x = i * step - W / 2,
        y = j * step - H / 2
      const u = x + 17 * noise(x, y, 75) + 5 * noise(x, y, 30),
        v = y + 17 * noise(y, -x, 90)
      heights[i + j * gw] =
        7 * noise(u + 70, v, 205) +
        4 * noise(u, v + 20, 99) +
        1.4 * noise(u - 300, v, 46) +
        0.45 * noise(x, y, 22) +
        0.12 * noise(y, x, 10) -
        x * 0.004
    }
  const heightAt = (x, y) => {
    const fx = Math.max(0, Math.min(gw - 1.001, (x + W / 2) / step)),
      fy = Math.max(0, Math.min(gh - 1.001, (y + H / 2) / step))
    const i = Math.floor(fx),
      j = Math.floor(fy),
      u = fx - i,
      v = fy - j,
      k = i + j * gw
    return (
      (heights[k] * (1 - u) + heights[k + 1] * u) * (1 - v) +
      (heights[k + gw] * (1 - u) + heights[k + gw + 1] * u) * v
    )
  }
  // Visit the grid nodes within a radius of each sample point.
  function near(samples, radius, visit) {
    for (const s of samples) {
      const i0 = Math.max(0, Math.floor((s[0] - radius + W / 2) / step)),
        i1 = Math.min(gw - 1, Math.ceil((s[0] + radius + W / 2) / step)),
        j0 = Math.max(0, Math.floor((s[1] - radius + H / 2) / step)),
        j1 = Math.min(gh - 1, Math.ceil((s[1] + radius + H / 2) / step))
      for (let j = j0; j <= j1; j++) {
        const dy = j * step - H / 2 - s[1]
        for (let i = i0; i <= i1; i++) {
          const dx = i * step - W / 2 - s[0],
            d2 = dx * dx + dy * dy
          if (d2 <= radius * radius) visit(i + j * gw, Math.sqrt(d2), s)
        }
      }
    }
  }
  const level = (v) => Math.floor(v - 0.5) + 0.5
  // 1 at the line, 0 at the edge of its reach, with no step in between.
  const fadeOut = (t) => (t >= 1 ? 0 : 1 - t * t * (3 - 2 * t))
  // Coarse samples are precise enough for distances to water.
  const pondOutline = samplePath(pond, 8)[0],
    lakeOutline = samplePath(lake, 8)[0]
  const [inlet, outlet] = streams.map((d) => samplePath(d, 8)[0])
  // The stream bed only falls downstream. Water levels lie between two contours.
  const fall = (samples, start) => {
    let bed = start
    return samples.map(([x, y]) => (bed = Math.min(bed, heightAt(x, y) - 1.2)))
  }
  const inletBed = fall(inlet, Infinity)
  const pondLevel = level(Math.min(inletBed.at(-1), heightAt(-650, -215) - 1))
  const outletBed = fall(outlet, pondLevel)
  const lakeLevel = level(Math.min(outletBed.at(-1), heightAt(560, 0) - 1))
  const bedOf = new Map([
    ...inlet.map((s, i) => [s, inletBed[i]]),
    ...outlet.map((s, i) => [s, outletBed[i]]),
  ])
  const valley = new Float32Array(gw * gh).fill(Infinity),
    bed = new Float32Array(gw * gh)
  near([...inlet, ...outlet], 170, (k, d, s) => {
    if (d < valley[k]) {
      valley[k] = d
      bed[k] = bedOf.get(s)
    }
  })
  for (let k = 0; k < heights.length; k++) {
    const d = valley[k]
    if (d === Infinity) continue
    const floor = bed[k] + d / 45,
      weight = Math.exp(-((d / 60) ** 2)),
      fade = fadeOut(d / 170)
    if (heights[k] > floor) heights[k] -= (heights[k] - floor) * weight
    heights[k] += Math.max(0, bed[k] + d / 70 - heights[k]) * fade
  }
  // Fill each water body row by row, then shape the land around it.
  const water = new Uint8Array(gw * gh),
    shore = new Float32Array(gw * gh).fill(Infinity)
  for (const [outline, surface] of [
    [pondOutline, pondLevel],
    [lakeOutline, lakeLevel],
  ]) {
    const inside = new Uint8Array(gw * gh)
    for (let j = 0; j < gh; j++) {
      const y = j * step - H / 2,
        cuts = []
      for (let i = 0, k = outline.length - 1; i < outline.length; k = i++) {
        const [a, b] = outline[i],
          [c, d] = outline[k]
        if (b > y !== d > y) cuts.push(((c - a) * (y - b)) / (d - b) + a)
      }
      cuts.sort((a, b) => a - b)
      for (let n = 0; n + 1 < cuts.length; n += 2)
        for (
          let i = Math.max(0, Math.ceil((cuts[n] + W / 2) / step));
          i <= Math.min(gw - 1, Math.floor((cuts[n + 1] + W / 2) / step));
          i++
        )
          inside[i + j * gw] = 1
    }
    const nearShore = new Float32Array(gw * gh).fill(Infinity)
    near(outline, 140, (k, d) => (nearShore[k] = Math.min(nearShore[k], d)))
    for (let k = 0; k < heights.length; k++) {
      const d = nearShore[k]
      if (inside[k]) {
        water[k] = 1
        heights[k] = surface - 1 - Math.min(3, d / 40)
      } else if (d < 140) {
        const floor = surface + d / 45,
          weight = Math.exp(-((d / 70) ** 2))
        if (heights[k] > floor) heights[k] -= (heights[k] - floor) * weight
        heights[k] += Math.max(0, surface + 0.2 + d / 80 - heights[k]) * fadeOut(d / 140)
      }
      shore[k] = Math.min(shore[k], d)
    }
  }
  const nodeOf = (x, y) => Math.round((x + W / 2) / step) + Math.round((y + H / 2) / step) * gw
  const terrain = contours(
    step,
    (x, y) => heights[nodeOf(x, y)],
    Array.from({ length: 25 }, (_, i) => i - 12),
  )
  const vegetationField = (x, y) =>
    noise(x + 73, y, 136) +
    0.45 * noise(x, y, 61) +
    0.24 * noise(y, x, 26) +
    0.14 * noise(x, -y, 11)
  const vegetation = contours(5, vegetationField, [0.13, 0.53, 0.9])
  const open = contours(
    5,
    (x, y) => noise(x + 765, y + 671, 120) + 0.36 * noise(y, x + 115, 51) + 0.13 * noise(x, y, 15),
    [0.59, 0.78],
  )

  // Line features, and a coarse grid of places too close to a line.
  const cell = 6,
    cw = Math.ceil(W / cell),
    ch = Math.ceil(H / cell)
  const busy = new Uint8Array(cw * ch)
  const block = (samples, radius) => {
    for (const [x, y] of samples) {
      const i0 = Math.max(0, Math.floor((x - radius + W / 2) / cell)),
        i1 = Math.min(cw - 1, Math.floor((x + radius + W / 2) / cell)),
        j0 = Math.max(0, Math.floor((y - radius + H / 2) / cell)),
        j1 = Math.min(ch - 1, Math.floor((y + radius + H / 2) / cell))
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++)
          if (Math.hypot((i + 0.5) * cell - W / 2 - x, (j + 0.5) * cell - H / 2 - y) <= radius)
            busy[i + j * cw] = 1
    }
  }
  const isBusy = (x, y) =>
    busy[Math.floor((x + W / 2) / cell) + Math.floor((y + H / 2) / cell) * cw] === 1
  for (const [kind, paths] of [
    ['track', trails],
    ['road', [road]],
    ['stream', streams],
  ])
    for (const d of paths)
      for (const coords of samplePath(d)) {
        features.push(feature(kind, coords.map(xy)))
        block(coords, kind === 'road' ? 18 : 14)
      }
  block(
    houses.map(([x, y]) => [x, y]),
    36,
  )

  const at = (x, y) => {
    const k = nodeOf(x, y)
    return { wet: water[k] === 1 || shore[k] < 10, shore: shore[k], valley: valley[k] }
  }
  const gradient = (x, y) => [
    (heightAt(x + step, y) - heightAt(x - step, y)) / (2 * step),
    (heightAt(x, y + step) - heightAt(x, y - step)) / (2 * step),
  ]
  // Closed hollows have no slope ticks, so their contours read as a hill. A cliff that faces
  // into one would seem to face uphill. A coarse grid is enough to find them.
  const coarse = 3,
    cols = (gw - 1) / coarse + 1,
    rows = (gh - 1) / coarse + 1
  const sample = (grid) =>
    Float32Array.from(
      { length: cols * rows },
      (_, k) => grid[(k % cols) * coarse + Math.floor(k / cols) * coarse * gw],
    )
  const inHollow = hollows(sample(heights), sample(water), cols, rows)
  const facesHollow = (x, y) =>
    inHollow(
      Math.round((x + W / 2) / step / coarse) + Math.round((y + H / 2) / step / coarse) * cols,
      9,
    )
  const rocky = (x, y) => noise(x - 311, y + 207, 170) + 0.5 * noise(x, y, 55)

  const art = []
  const path = (d, fill, stroke = 'none', width = 1, extra = '') =>
    art.push(`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" ${extra}/>`)
  art.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="-900 -1080 1800 2160">
  <defs>
    <pattern id="scrub" width="4.3" height="4" patternUnits="userSpaceOnUse"><path d="M1 0v4" stroke="#52bd66" stroke-width="1.5"/></pattern>
    <pattern id="marsh" width="4" height="5" patternUnits="userSpaceOnUse"><path d="M0 1h4" stroke="#58b8e3" stroke-width="1.5"/></pattern>
    <pattern id="grass" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#ffe89b"/><circle cx="2" cy="2" r="1.6" fill="white"/></pattern>
  </defs><rect x="-900" y="-1080" width="1800" height="2160" fill="#fffef8"/>`)
  vegetation.forEach((d, i) =>
    path(d, ['#c7edb7', '#91dc98', '#55c482'][i], 'none', 0, 'fill-rule="evenodd"'),
  )
  open.forEach((d, i) => path(d, ['#ffedab', '#ffda68'][i], 'none', 0, 'fill-rule="evenodd"'))

  // Marsh lies in low ground by the water. Undergrowth and rough open patches lie anywhere.
  const patches = { marsh: 0, scrub: 0, grass: 0 }
  const wanted = { marsh: 16, scrub: 24, grass: 18 }
  for (let tries = 0; tries < 4000 && patches.marsh + patches.scrub + patches.grass < 58; tries++) {
    const x = rnd() * W - W / 2,
      y = rnd() * H - H / 2,
      size = 14 + rnd() * 26,
      stretch = 0.55 + rnd() * 0.6,
      turn = rnd() * Math.PI
    const { wet, shore, valley } = at(x, y)
    const [gx, gy] = gradient(x, y)
    const lowland = (valley < 70 || shore < 90) && Math.hypot(gx, gy) < 0.12
    const kind = lowland ? 'marsh' : rnd() < 0.55 ? 'scrub' : 'grass'
    if (wet || patches[kind] >= wanted[kind] || (kind !== 'marsh' && rnd() < 0.5)) continue
    const outline = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * 2 * Math.PI,
        r = size * (0.7 + rnd() * 0.5)
      const px = Math.cos(a) * r,
        py = Math.sin(a) * r * stretch
      return [
        x + px * Math.cos(turn) - py * Math.sin(turn),
        y + px * Math.sin(turn) + py * Math.cos(turn),
      ]
    })
    patches[kind]++
    path(smoothPath(outline, true), `url(#${kind})`)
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
  for (const d of streams) path(d, 'none', '#42afe0', 2.2, 'stroke-linecap="round"')
  trails.forEach((d, i) =>
    path(
      d,
      'none',
      '#383833',
      i < 6 ? 1.8 : 1.35,
      `stroke-dasharray="${i < 6 ? '9 4' : '5 3.5'}" stroke-linejoin="round"`,
    ),
  )
  path(road, 'none', '#43423b', 6)
  path(road, 'none', '#ffcb88', 3.3)

  // Point features follow the ground: cliffs on steep slopes facing downhill,
  // boulders in rocky zones, hollows on gentle ground, root stocks in the forest.
  const counts = { cliff: 0, boulder: 0, hollow: 0, circledCross: 0 }
  const limits = { cliff: 80, boulder: 300, hollow: 60, circledCross: 70 }
  const taken = []
  for (let tries = 0; tries < 60000; tries++) {
    const x = Math.round(rnd() * (W - 40) - W / 2 + 20),
      y = Math.round(rnd() * (H - 40) - H / 2 + 20),
      chance = rnd()
    if (isBusy(x, y) || at(x, y).wet) continue
    const [gx, gy] = gradient(x, y),
      slope = Math.hypot(gx, gy),
      rock = rocky(x, y)
    let kind
    if (slope > 0.11 && rock > -0.15 && chance < 0.5) kind = 'cliff'
    else if (rock > 0.25 && chance < 0.45) kind = 'boulder'
    else if (rock > -0.2 && chance < 0.03) kind = 'boulder'
    else if (slope < 0.08 && chance < 0.03) kind = 'hollow'
    else if (vegetationField(x, y) > 0.13 && chance < 0.05) kind = 'circledCross'
    if (!kind || counts[kind] >= limits[kind]) continue
    if (taken.some(([a, b]) => Math.abs(a - x) < 14 && Math.abs(b - y) < 14)) continue
    taken.push([x, y])
    counts[kind]++
    if (kind === 'cliff' && facesHollow(x, y)) continue
    features.push(feature(kind, [xy([x, y])]))
    if (kind === 'cliff') {
      // The cliff line follows the contour. Its tags point downhill.
      const angle = (Math.atan2(-gy, -gx) * 180) / Math.PI - 90
      art.push(`<g transform="translate(${x} ${y}) rotate(${Math.round(angle)})">`)
      path('M-8 1L0 -2 9 2 M-6 1l2 5M1 -2v6 M8 2l-2 4', 'none', '#252824', 2.4)
    } else {
      art.push(`<g transform="translate(${x} ${y})">`)
      if (kind === 'circledCross') path('M-3 -3L3 3M3 -3L-3 3', 'none', '#3aa956', 1.8)
      else if (kind === 'hollow') path('M-5 0Q0 8 5 0', 'none', '#b67943', 1.7)
      else {
        art.push(`<circle r="${chance < 0.08 ? 2.8 : 1.9}" fill="#242720"/>`)
        // Stony ground around some boulders in the rockiest areas.
        if (rock > 0.45 && chance < 0.2) path('M6 4l4 4 -6 1Z M-6 7l4 2 -3 3Z', '#292b26')
      }
    }
    art.push('</g>')
  }
  for (const [x, y, angle] of houses) {
    art.push(`<g transform="translate(${x} ${y}) rotate(${angle}) scale(.44)">`)
    // As on real maps: black buildings in an olive green private area.
    path('M-45 -31h80v84h-89z', '#a9ad4a')
    path(
      x % 2
        ? 'M-32 -19h24v13h-24zM4 -23h9v16h-9zM-14 8h26v12h-26zM-36 19h11v18h-11z'
        : 'M-36 -23h38v20h-38zM-16 8h16v27h-16zM5 33h12v10h-12z',
      '#1c1c1a',
    )
    art.push('</g>')
  }
  path(lake, '#91d5f3', '#2899d0', 2.2)
  path('M478 42l22 -19 20 9 5 18 -15 21 -34 -13z', '#b0e39f', '#2899d0', 1.7)
  path(pond, '#91d5f3', '#2899d0', 2)
  for (let x = -852; x < W / 2; x += 210)
    path(`M${x} -1080v2160`, 'none', '#409ac9', 0.8, 'opacity=".58"')
  art.push(`<g font-family="Georgia,serif" font-style="italic" font-size="17" letter-spacing="2" text-anchor="middle" fill="#534d36" style="paint-order:stroke" stroke="#fffef6" stroke-width="3">
    <text x="-398" y="-213">Högåsen</text><text x="50" y="-47">Lindberget</text>
    <text x="197" y="302">Skogby</text><text x="-401" y="390">Västergård</text>
    <text x="446" y="12" transform="rotate(-52 446 12)" fill="#197da5" stroke="none" font-size="20">Lillsjön</text>
  </g></svg>`)
  const svg = art.join('')
  return {
    name: 'Lindås Forest',
    key: 'demo',
    fingerprint: fingerprint(svg + JSON.stringify(demoCourse)),
    features,
    width: W,
    height: H,
    left: 0,
    top: H,
    scale: 10000,
    units: 5,
    svg,
  }
}
