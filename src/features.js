// Source geometry stays in map coordinates, independent of screen zoom or print scale.
// Only index visible objects for which the legend has a corresponding pictogram.
const pointSymbols = {
  109: 'knoll',
  110: 'knoll',
  111: 'hollow',
  112: 'pit',
  203: 'cave',
  204: 'boulder',
  205: 'boulder',
  206: 'pillar',
  207: 'boulderCluster',
  303: 'waterhole',
  311: 'well',
  312: 'spring',
  417: 'tree',
  418: 'tree',
  419: 'circledCross',
  519: 'crossingPoint',
  524: 'tower',
  525: 'platform',
  526: 'bullseye',
  527: 'fodderRack',
  530: 'specialCircle',
  531: 'cross',
}
const lineSymbols = {
  104: 'earthBank',
  105: 'earthWall',
  106: 'earthWall',
  107: 'gully',
  108: 'smallGully',
  201: 'cliff',
  202: 'cliff',
  215: 'rockTrench',
  304: 'stream',
  305: 'stream',
  306: 'ditch',
  309: 'narrowMarsh',
  415: 'vegetationBoundary',
  416: 'vegetationBoundary',
  502: 'road',
  503: 'road',
  504: 'track',
  505: 'track',
  506: 'track',
  507: 'track',
  508: 'forestRide',
  509: 'railway',
  510: 'powerLine',
  511: 'powerLine',
  513: 'wall',
  514: 'wall',
  515: 'wall',
  516: 'fence',
  517: 'fence',
  518: 'fence',
  528: 'pipeline',
  529: 'pipeline',
  532: 'stairs',
}

export function feature(kind, coords) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (const [x, y] of coords) {
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  return { kind, coords, left, right, top, bottom }
}

// Sample cubic curves, excluding their off-curve handles from the search.
function mapLine(points, left, top) {
  const coords = []
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (i && p.isFirstBezier() && points[i + 1]?.isSecondBezier() && points[i + 2]) {
      const a = points[i - 1],
        b = points[i + 1],
        c = points[i + 2]
      const steps = Math.min(64, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 75) + 4)
      for (let j = 1; j < steps; j++) {
        const t = j / steps,
          u = 1 - t
        const at = (k) =>
          u ** 3 * a[k] + 3 * u * u * t * p[k] + 3 * u * t * t * b[k] + t ** 3 * c[k]
        coords.push([at(0) - left, top - at(1)])
      }
      i++
    } else coords.push([p[0] - left, top - p[1]])
  }
  return coords
}

export function ocadFeatures(file, left, top) {
  const visible = new Set(file.symbols.filter((s) => !s.isHidden()).map((s) => s.symNum))
  const features = [],
    ticks = [],
    loops = []
  for (const { objType, sym, coordinates } of file.objects) {
    if (!coordinates.length || !visible.has(sym)) continue
    const number = Math.floor(sym / 1000)
    if (objType === 1) {
      const [x, y] = coordinates[0]
      const xy = [x - left, top - y]
      if (pointSymbols[number]) features.push(feature(pointSymbols[number], [xy]))
      else if (sym === 101001 || sym === 103001) ticks.push(xy)
    } else if (objType === 2 && coordinates.length > 1) {
      if (lineSymbols[number]) {
        features.push(feature(lineSymbols[number], mapLine(coordinates, left, top)))
      } else if (
        [101000, 102000, 103000].includes(sym) &&
        coordinates[0].equalCoords(coordinates.at(-1))
      ) {
        const loop = feature('hill', mapLine(coordinates, left, top))
        // Large contours enclose many unrelated sites.
        if (loop.right - loop.left <= 600 && loop.bottom - loop.top <= 600) loops.push(loop)
      }
    }
  }
  for (const loop of loops) {
    if (
      ticks.some(
        ([x, y]) => nearBox(loop, x, y, 40) && nearestLine(loop.coords, x, y).distance <= 40,
      )
    )
      loop.kind = 'depression'
    features.push(loop)
  }
  return features
}

function nearBox(f, x, y, r) {
  return x >= f.left - r && x <= f.right + r && y >= f.top - r && y <= f.bottom + r
}

function nearestLine(coords, x, y) {
  let distance = Infinity,
    segment
  for (let i = 1; i < coords.length; i++) {
    const [a, b] = coords[i - 1],
      [c, d] = coords[i]
    const dx = c - a,
      dy = d - b
    if (!dx && !dy) continue
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy)))
    const dist = Math.hypot(a + t * dx - x, b + t * dy - y)
    if (dist < distance) {
      distance = dist
      segment = i
    }
  }
  return { distance, segment }
}

function inside(coords, x, y) {
  let included = false
  for (let i = 1; i < coords.length; i++) {
    const [a, b] = coords[i - 1],
      [c, d] = coords[i]
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) included = !included
  }
  return included
}

// Look along each arm past the click tolerance. This also handles a crossing
// split across several OCAD objects and ignores duplicate or parallel strokes.
function arms({ coords, segment }, x, y, radius) {
  const angles = []
  for (const step of [-1, 1]) {
    for (let i = step < 0 ? segment - 1 : segment; i >= 0 && i < coords.length; i += step) {
      const [a, b] = coords[i]
      if (Math.hypot(a - x, b - y) > radius) {
        angles.push(Math.atan2(b - y, a - x))
        break
      }
    }
  }
  return angles
}

const routes = new Set(['path', 'road', 'track', 'forestRide', 'stream', 'ditch'])
function lineSymbolsAt(hits, x, y, units) {
  hits.sort((a, b) => a.distance - b.distance)
  const first = hits[0]
  const D = first.kind
  if (routes.has(D)) {
    const directions = []
    const kinds = []
    for (const hit of hits) {
      if (!routes.has(hit.kind)) continue
      const angles = arms(hit, x, y, units)
      for (const angle of angles) {
        if (directions.every((a) => Math.cos(angle - a) < 0.9)) {
          directions.push(angle)
          kinds.push(hit.kind)
        }
      }
    }
    if (directions.length >= 3) {
      const E = kinds.find((kind) => kind !== D) ?? D
      const crossing = directions.length >= 4 || (D !== E && [D, E].includes('stream'))
      return { D, E, F: crossing ? 'crossing' : 'junction' }
    }
  }
  if (
    hits.length === 1 &&
    [
      'trench',
      'gully',
      'smallGully',
      'rockTrench',
      'ditch',
      'narrowMarsh',
      'vegetationBoundary',
      'wall',
      'fence',
    ].includes(D)
  ) {
    const angles = arms(first, x, y, units * 0.65)
    if (angles.length === 1) {
      const direction = (Math.round((angles[0] * 4) / Math.PI) + 6) % 8
      return { D, G: 'end' + direction }
    }
  }
  return { D }
}

function match(features, { x, y }, units) {
  let point,
    closest = Infinity,
    loop
  const lines = []
  for (const f of features) {
    if (!nearBox(f, x, y, units * 1.2)) continue
    if (f.coords.length === 1) {
      const [a, b] = f.coords[0]
      const distance = Math.hypot(a - x, b - y)
      if (distance <= units * 1.2 && distance < closest) {
        point = f.kind
        closest = distance
      }
    } else if (f.kind === 'hill' || f.kind === 'depression') {
      if (inside(f.coords, x, y)) loop = f.kind
    } else {
      const hit = nearestLine(f.coords, x, y)
      if (hit.distance <= units * 0.8) lines.push({ ...hit, kind: f.kind, coords: f.coords })
    }
  }
  if (point && (closest <= units * 0.6 || !lines.some((l) => l.distance < closest)))
    return { D: point }
  if (lines.length) return lineSymbolsAt(lines, x, y, units)
  if (loop) return { D: loop }
}

// Undo and edits replace point objects. Reusing the result for an unchanged
// point keeps pan, zoom and print previews independent of map complexity.
const matches = new WeakMap()
export function automaticSymbols(map, point) {
  if (!map?.features || !point) return
  let cache = matches.get(map.features)
  if (!cache) {
    cache = new WeakMap()
    matches.set(map.features, cache)
  }
  if (!cache.has(point)) cache.set(point, match(map.features, point, map.units))
  return cache.get(point)
}
