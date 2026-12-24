// Gaps in a control circle, start triangle or finish. A gap is { from, to } in whole
// degrees, clockwise from map north. Angles keep a gap in place when the size changes.
export const smallestGap = 3
// Keep a part of the symbol, so that it can still be seen and selected.
const largestTotal = 330

const wrap = (n) => ((n % 360) + 360) % 360

// One entry for each degree: true when it is cut.
function degrees(gaps = []) {
  const cut = Array(360).fill(false)
  for (const { from, to } of gaps) for (let i = from; i !== to; i = (i + 1) % 360) cut[i] = true
  return cut
}

// Clockwise runs with the same value. Runs over north stay in one piece.
function runs(cut, value) {
  const found = []
  for (let from = 0; from < 360; from++) {
    if (cut[from] !== value || cut[wrap(from - 1)] === value) continue
    let to = from
    while (cut[to % 360] === value) to++
    found.push({ from, to: to % 360 })
  }
  return found
}

const count = (cut) => cut.filter(Boolean).length
export const sweep = ({ from, to }) => wrap(to - from) || 360
export const contains = ({ from, to }, angle) => wrap(angle - from) < wrap(to - from)

export function validGaps(gaps) {
  if (gaps == null) return true
  const angle = (n) => Number.isInteger(n) && n >= 0 && n < 360
  return (
    Array.isArray(gaps) &&
    gaps.length <= 120 &&
    gaps.every((gap) => gap && angle(gap.from) && angle(gap.to) && gap.from !== gap.to) &&
    count(degrees(gaps)) <= largestTotal
  )
}

// Add a gap from an angle. A negative size goes counterclockwise. Gaps that touch become one.
export function addGap(gaps, start, size) {
  const direction = Math.sign(size)
  for (let n = Math.min(largestTotal, Math.round(Math.abs(size))); n >= smallestGap; n--) {
    const a = wrap(Math.round(start)),
      b = wrap(a + direction * n)
    const cut = degrees([...gaps, direction > 0 ? { from: a, to: b } : { from: b, to: a }])
    if (count(cut) <= largestTotal) return runs(cut, true)
  }
  return gaps
}

export function moveEdge(gaps, index, edge, by) {
  const gap = gaps[index]
  const others = gaps.filter((_, i) => i !== index)
  const size = Math.max(smallestGap, sweep(gap) + (edge === 'to' ? by : -by))
  return edge === 'to' ? addGap(others, gap.from, size) : addGap(others, gap.to, -size)
}

export const removeGap = (gaps, angle) => gaps.filter((gap) => !contains(gap, angle))

export function direction(angle) {
  const a = (angle * Math.PI) / 180
  return { x: Math.sin(a), y: -Math.cos(a) }
}
export const angleTo = (center, p) =>
  wrap((Math.atan2(p.x - center.x, center.y - p.y) * 180) / Math.PI)
// The shorter way from one angle to another, from -180 to 180.
export const turnBetween = (a, b) => wrap(b - a + 180) - 180

const mark = ({ x, y }) => `${+x.toFixed(3)} ${+y.toFixed(3)}`

function arcPath(r, { from, to }) {
  const at = (angle) => {
    const { x, y } = direction(angle)
    return mark({ x: x * r, y: y * r })
  }
  const large = Number(sweep({ from, to }) > 180)
  return `M${at(from)}A${r} ${r} 0 ${large} 1 ${at(to)}`
}

// The corners of a start triangle. It points along `turn`, in degrees clockwise from east.
export function triangle(r, turn) {
  const a = (turn * Math.PI) / 180
  return [
    [1.25, 0],
    [-0.625, 1.08],
    [-0.625, -1.08],
  ].map(([x, y]) => ({
    x: r * (x * Math.cos(a) - y * Math.sin(a)),
    y: r * (x * Math.sin(a) + y * Math.cos(a)),
  }))
}

// The point on a polygon around the origin in this direction.
export function edgePoint(corners, angle) {
  const u = direction(angle)
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i],
      b = corners[(i + 1) % corners.length]
    const vx = b.x - a.x,
      vy = b.y - a.y
    const cross = u.x * vy - u.y * vx
    if (Math.abs(cross) < 1e-9) continue
    const reach = (a.x * vy - a.y * vx) / cross
    const along = (a.x * u.y - a.y * u.x) / cross
    if (reach > 0 && along >= -1e-9 && along <= 1 + 1e-9) return { x: u.x * reach, y: u.y * reach }
  }
  return { x: 0, y: 0 }
}

function polygonPath(corners, part) {
  const inside = corners
    .map((p) => ({ p, at: wrap(angleTo({ x: 0, y: 0 }, p) - part.from) }))
    .filter(({ at }) => at > 0 && at < sweep(part))
    .sort((a, b) => a.at - b.at)
    .map(({ p }) => p)
  const path = [edgePoint(corners, part.from), ...inside, edgePoint(corners, part.to)]
  return 'M' + path.map(mark).join('L')
}

// The path of the visible parts, or of the gaps. `shape` is a radius or a list of corners.
export function outline(shape, gaps, visible = true) {
  const draw = typeof shape === 'number' ? arcPath : polygonPath
  return runs(degrees(gaps), !visible)
    .map((part) => draw(shape, part))
    .join('')
}
