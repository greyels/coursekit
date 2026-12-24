import { clamp } from './course.js'

// A number moved by hand stays within this distance of its control, in millimeters.
export const maxNumberOffset = 15

export function validNumbers(numbers) {
  if (numbers == null) return true
  if (typeof numbers !== 'object' || Array.isArray(numbers)) return false
  return Object.entries(numbers).every(
    ([code, p]) =>
      /^[1-9]\d{0,3}$/.test(code) &&
      p &&
      Number.isFinite(p.x) &&
      Number.isFinite(p.y) &&
      Math.hypot(p.x, p.y) <= maxNumberOffset + 0.01,
  )
}

// Two decimals are enough on paper and keep the saved file short.
export function limitOffset({ x, y }) {
  const factor = Math.min(1, maxNumberOffset / (Math.hypot(x, y) || 1))
  const round = (n) => Math.round(n * factor * 100) / 100
  return { x: round(x), y: round(y) }
}

// Place one label for each control. All visits to a control share it. The offsets
// come from numbers moved by hand, in millimeters. One millimeter is `unit` long.
export function placeLabels(
  points,
  { radius: r, numberSize, unit = 1, offsets = {}, overview = false, printing = false },
) {
  const visits = new Map()
  points.forEach((p, i) => {
    if (p.type !== 'control') return
    if (!visits.has(p.code)) visits.set(p.code, [])
    visits.get(p.code).push(i)
  })
  const labelRadius = numberSize / 1.45
  const angle = (p, q) => Math.atan2(q.y - p.y, q.x - p.x)
  const labels = [...visits].map(([code, indices]) => {
    const number = overview
      ? String(code)
      : indices.map((j) => j + Number(points[0].type !== 'start')).join('/')
    const size = number.length >= 3 ? (numberSize * 1.12) / 1.45 : numberSize
    const halfWidth = Math.min(2.1 * labelRadius, number.length * size * 0.32)
    const offset = offsets?.[code]
    return {
      index: indices[0],
      indices,
      code,
      number,
      size,
      radius: labelRadius,
      halfWidth,
      manual: !!offset,
      dx: offset && offset.x * unit,
      dy: offset && offset.y * unit,
    }
  })
  // Numbers moved by hand come first. The automatic ones keep clear of them.
  const placed = labels
    .filter((label) => label.manual)
    .map((label) => ({
      x: points[label.index].x + label.dx,
      y: points[label.index].y + label.dy,
      halfWidth: label.halfWidth,
    }))
  const overlaps = (x, y, halfWidth, q) =>
    Math.abs(x - q.x) < halfWidth + q.halfWidth + 0.2 * r && Math.abs(y - q.y) < 1.6 * labelRadius
  const manual = placed.slice()
  for (const label of labels) {
    if (label.manual) continue
    const { index: i, indices, halfWidth } = label
    const p = points[i],
      prev = points[i - 1],
      next = points[i + 1]
    const before = prev ? angle(p, prev) : 0,
      after = next ? angle(p, next) : 0
    const labelAngle = Math.atan2(
      -Math.sin(before) - Math.sin(after),
      -Math.cos(before) - Math.cos(after),
    )
    const gap = r + labelRadius * 0.92
    label.dx = Math.cos(labelAngle) * gap
    label.dy = Math.sin(labelAngle) * gap
    if (
      overview ||
      printing ||
      indices.length > 1 ||
      manual.some((q) => overlaps(p.x + label.dx, p.y + label.dy, halfWidth, q))
    ) {
      // Prefer the outside of a bend, then try other angles to avoid ink.
      let min = Infinity
      for (let k = 0; k < 16; k++) {
        const a =
          (overview ? -Math.PI / 4 : labelAngle) +
          (Math.ceil(k / 2) * (k % 2 ? 1 : -1) * Math.PI) / 8
        const reach =
          r +
          labelRadius * 0.85 +
          Math.abs(Math.cos(a)) * Math.max(0, halfWidth - 0.42 * labelRadius)
        const x = p.x + reach * Math.cos(a),
          y = p.y + reach * Math.sin(a)
        let cost = k
        for (const q of points)
          if (
            q !== p &&
            Math.abs(x - q.x) < halfWidth + 1.35 * r &&
            Math.abs(y - q.y) < r * 1.25 + labelRadius * 0.75
          )
            cost += 100
        for (const q of placed) if (overlaps(x, y, halfWidth, q)) cost += 150
        if (!overview)
          for (let j = 1; j < points.length; j++) {
            const u = points[j - 1],
              v = points[j],
              vx = v.x - u.x,
              vy = v.y - u.y
            const t = clamp(((x - u.x) * vx + (y - u.y) * vy) / (vx * vx + vy * vy || 1), 0, 1)
            if (
              Math.abs(x - u.x - t * vx) < halfWidth + 0.25 * r &&
              Math.abs(y - u.y - t * vy) < 0.9 * labelRadius
            )
              cost += 50
          }
        if (cost < min) {
          min = cost
          label.dx = x - p.x
          label.dy = y - p.y
        }
        if (cost === k) break
      }
      placed.push({ x: p.x + label.dx, y: p.y + label.dy, halfWidth })
    }
  }
  return labels
}
