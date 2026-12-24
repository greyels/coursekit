import { validGaps } from './gaps.js'

export const emptyCourse = (name) => ({ name, points: [], pace: 8 })
export const controls = (course) => course.points.filter((p) => p.type === 'control')
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
export const meterFactor = (map) => map.scale / (1000 * map.units)
export const clamp = (n, low, high) => Math.min(high, Math.max(low, n))

export function place(points, type, pos, after, pool = new Map()) {
  const next = points.slice()
  if (type !== 'control') {
    const index = points.findIndex((p) => p.type === type)
    if (index >= 0) {
      // Gaps belong to the old place.
      const { gaps, ...old } = points[index]
      next[index] = { ...old, ...pos }
    } else next.splice(type === 'start' ? 0 : next.length, 0, { type, ...pos })
  } else {
    let code = 31
    while (pool.has(code) || points.some((p) => p.code === code)) code++
    if (code > 9999 && !pos.code) throw Error('No more control codes available.')
    const end = points.length - Number(points.at(-1)?.type === 'finish')
    const index = after == null ? end : Math.min(end, after + 1)
    next.splice(index, 0, { type, code, ...pos })
  }
  return next
}

// Find the leg under a position. The gap keeps clear of the markers at both ends.
export function nearestLeg(points, pos, reach, gap) {
  let hit = null
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      length = distance(a, b)
    if (length <= 2 * gap) continue
    const ux = (b.x - a.x) / length,
      uy = (b.y - a.y) / length
    const along = clamp((pos.x - a.x) * ux + (pos.y - a.y) * uy, gap, length - gap)
    const at = { x: a.x + ux * along, y: a.y + uy * along }
    const d = distance(at, pos)
    if (d <= reach) {
      reach = d
      hit = { ...at, after: i - 1 }
    }
  }
  return hit
}

export function legs(points, map) {
  return points.map((p, i) => (i ? distance(p, points[i - 1]) * meterFactor(map) : 0))
}
export const total = (lengths) => lengths.reduce((n, x) => n + x, 0)
export function validCourse(course, map) {
  if (
    !course ||
    typeof course.name !== 'string' ||
    !course.name.trim() ||
    course.name.length > 100 ||
    !(Number.isFinite(course.pace) && course.pace >= 1 && course.pace <= 90) ||
    !Array.isArray(course.points) ||
    course.points.length > 1000
  )
    return false
  const codes = new Map()
  return course.points.every((p, i) => {
    if (
      !p ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      p.x < 0 ||
      p.y < 0 ||
      p.x > map.width ||
      p.y > map.height ||
      !validGaps(p.gaps)
    )
      return false
    if (p.type === 'start') return i === 0
    if (p.type === 'finish') return i === course.points.length - 1
    if (
      p.type !== 'control' ||
      !Number.isInteger(p.code) ||
      p.code < 1 ||
      p.code > 9999 ||
      (codes.has(p.code) && (codes.get(p.code).x !== p.x || codes.get(p.code).y !== p.y))
    )
      return false
    codes.set(p.code, p)
    return true
  })
}

function xmlText(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function iofXml(course, map) {
  const lengths = legs(course.points, map)
  const mm = (n) => (n / map.units).toFixed(2)
  const records = course.points.map((p, i) => ({
    ...p,
    kind: p.type[0].toUpperCase() + p.type.slice(1),
    id: p.type === 'control' ? p.code : p.type === 'start' ? 'S1' : 'F1',
    length: Math.round(lengths[i]),
  }))
  return `<?xml version="1.0" encoding="UTF-8"?>
<CourseData xmlns="http://www.orienteering.org/datastandard/3.0" iofVersion="3.0" creator="Coursekit" createTime="${new Date().toISOString()}">
  <Event><Name>${xmlText(map.name)}</Name></Event>
  <RaceCourseData>
    <Map>
      <Scale>${map.scale}</Scale>
      <MapPositionTopLeft x="${mm(map.left)}" y="${mm(-map.top)}" unit="mm"/>
      <MapPositionBottomRight x="${mm(map.left + map.width)}" y="${mm(map.height - map.top)}" unit="mm"/>
    </Map>
${[...new Map(records.map((p) => [p.id, p])).values()].map((p) => `    <Control type="${p.kind}"><Id>${p.id}</Id><MapPosition x="${mm(map.left + p.x)}" y="${mm(p.y - map.top)}" unit="mm"/></Control>`).join('\n')}
    <Course>
      <Name>${xmlText(course.name)}</Name>
      <Length>${Math.round(total(lengths))}</Length>
${records.map((p, i) => `      <CourseControl type="${p.kind}"><Control>${p.id}</Control>${i ? '<LegLength>' + p.length + '</LegLength>' : ''}</CourseControl>`).join('\n')}
    </Course>
  </RaceCourseData>
</CourseData>`
}
