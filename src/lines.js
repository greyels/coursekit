import { clamp, distance } from './course.js'

// Gaps in a course line are saved for the two points at its ends, for example '31-32'.
// { from, to } are fractions of the way between the two centers.
const smallest = 0.002
const id = (p) => (p.type === 'control' ? String(p.code) : p.type)
const flip = (gaps) => gaps.map(({ from, to }) => ({ from: 1 - to, to: 1 - from })).reverse()
const round = (n) => Math.round(n * 10000) / 10000

// Both directions between two controls lie on the same line, so they share the gaps.
function findKey(lines, a, b) {
  const key = id(a) + '-' + id(b),
    back = id(b) + '-' + id(a)
  return { key: lines?.[back] ? back : key, reversed: !!lines?.[back] && back !== key }
}

export function lineGaps(lines, a, b) {
  const { key, reversed } = findKey(lines, a, b)
  const gaps = lines?.[key] ?? []
  return reversed ? flip(gaps) : gaps
}

export function setLineGaps(lines, a, b, gaps) {
  const { key, reversed } = findKey(lines, a, b)
  const next = { ...lines }
  delete next[key]
  const ordered = (reversed ? flip(gaps) : gaps).map(({ from, to }) => ({
    from: round(from),
    to: round(to),
  }))
  if (ordered.length) next[key] = ordered
  return next
}

// Sort gaps from start to end and join the ones that touch.
export function joinGaps(gaps) {
  const joined = []
  for (const { from, to } of [...gaps].sort((a, b) => a.from - b.from)) {
    const last = joined.at(-1)
    if (last && from <= last.to) last.to = Math.max(last.to, to)
    else joined.push({ from, to })
  }
  return joined
}

export function addLineGap(gaps, a, b) {
  const from = clamp(Math.min(a, b), 0, 1),
    to = clamp(Math.max(a, b), 0, 1)
  return to - from < smallest ? gaps : joinGaps([...gaps, { from, to }])
}

export function moveLineEdge(gaps, index, edge, by) {
  const gap = gaps[index]
  const others = gaps.filter((_, i) => i !== index)
  const from = edge === 'from' ? clamp(gap.from + by, 0, gap.to - smallest) : gap.from
  const to = edge === 'to' ? clamp(gap.to + by, gap.from + smallest, 1) : gap.to
  return joinGaps([...others, { from, to }])
}

export function validLines(lines) {
  if (lines == null) return true
  if (typeof lines !== 'object' || Array.isArray(lines)) return false
  const end = '(start|finish|[1-9]\\d{0,3})'
  const pattern = new RegExp(`^${end}-${end}$`)
  return Object.entries(lines).every(
    ([key, gaps]) =>
      pattern.test(key) &&
      Array.isArray(gaps) &&
      gaps.length <= 100 &&
      gaps.every(
        (gap) =>
          gap &&
          Number.isFinite(gap.from) &&
          Number.isFinite(gap.to) &&
          gap.from >= 0 &&
          gap.from < gap.to &&
          gap.to <= 1,
      ),
  )
}

// Forget the gaps of lines that are no longer part of the course.
export function pruneLines(lines, points) {
  const used = new Set()
  for (let i = 1; i < points.length; i++) used.add(findKey(lines, points[i - 1], points[i]).key)
  return Object.fromEntries(Object.entries(lines).filter(([key]) => used.has(key)))
}

export function renameLines(lines, code, replacement) {
  const rename = (part) => (part === String(code) ? String(replacement) : part)
  return Object.fromEntries(
    Object.entries(lines).map(([key, gaps]) => [key.split('-').map(rename).join('-'), gaps]),
  )
}

// Where two legs cross, cut the later one. The gaps are 2 mm wide across the other line,
// and longer at a sharp angle. One millimeter is `unit` long. Do not cut inside a symbol.
export function crossingGaps(points, { unit, size, lines }) {
  const found = points.map(() => [])
  for (let j = 2; j < points.length; j++) {
    const c = points[j - 1],
      d = points[j],
      vx = d.x - c.x,
      vy = d.y - c.y,
      length = Math.hypot(vx, vy)
    if (!length) continue
    for (let i = 1; i < j; i++) {
      const a = points[i - 1],
        b = points[i],
        ux = b.x - a.x,
        uy = b.y - a.y,
        other = Math.hypot(ux, uy)
      const cross = ux * vy - uy * vx
      const sine = Math.abs(cross) / (other * length)
      // Nearly parallel lines, or the same line in both directions, have no clear crossing.
      if (!other || sine < 0.05) continue
      const along = ((c.x - a.x) * vy - (c.y - a.y) * vx) / cross
      const t = ((c.x - a.x) * uy - (c.y - a.y) * ux) / cross
      const visible = (n, whole, p, q) => n * whole > size(p) && (1 - n) * whole > size(q)
      if (!visible(along, other, a, b) || !visible(t, length, c, d)) continue
      // A manual cut at this place is enough.
      const open = (gaps, n) => gaps.some((gap) => gap.from <= n && n <= gap.to)
      if (open(lineGaps(lines, a, b), along) || open(lineGaps(lines, c, d), t)) continue
      const half = Math.min(unit / sine, 3 * unit) / length
      found[j].push({ from: t - half, to: t + half })
    }
  }
  return found
}

// The visible parts of all legs, from the edge of one symbol to the edge of the next.
export function legParts(points, { unit, size, lines, autoCut = true }) {
  const crossings = autoCut ? crossingGaps(points, { unit, size, lines }) : null
  return points.flatMap((b, j) => {
    if (!j) return []
    const a = points[j - 1],
      length = distance(a, b)
    if (length <= size(a) + size(b)) return []
    let from = size(a) / length
    const end = 1 - size(b) / length
    const parts = []
    for (const gap of joinGaps([...lineGaps(lines, a, b), ...(crossings?.[j] ?? [])])) {
      if (gap.from > from) parts.push([from, Math.min(gap.from, end)])
      from = Math.max(from, gap.to)
      if (from >= end) break
    }
    if (from < end) parts.push([from, end])
    const at = (t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    return parts.map(([t, u]) => ({ leg: j, a: at(t), b: at(u) }))
  })
}
