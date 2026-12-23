import { clamp, controls, legs, total } from './course.js'
import { legendLayout, printMargin, symbolSizes } from './appearance.js'
import { download } from './io.js'

// All page geometry is in millimeters. The print denominator is independent
// of the source map scale, which stays fixed for measuring the legs.
export function layout(map, course, orientation = 'auto', scale = 0, center = null) {
  const { points } = course
  const bounds = points.length
    ? points
    : [
        { x: 0, y: 0 },
        { x: map.width, y: map.height },
      ]
  const xs = bounds.map((p) => p.x),
    ys = bounds.map((p) => p.y)
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys)
  const padding = printMargin(course)
  const candidates = orientation === 'auto' ? ['portrait', 'landscape'] : [orientation]
  const choices = candidates
    .map((dir) => {
      const [w, h] = dir === 'portrait' ? [210, 297] : [297, 210]
      const frame = { x: 7, y: 21, w: w - 14, h: h - 31 }
      if (frame.h <= Math.max(45, padding * 2)) return null
      const factor = map.scale / map.units
      const minimum = Math.max(
        ((right - left) * factor) / (frame.w - 2 * padding),
        ((bottom - top) * factor) / (frame.h - 2 * padding),
      )
      const preferred = [...new Set([map.scale, 5000, 7500, 10000, 15000, 20000, 25000])].sort(
        (a, b) => a - b,
      )
      const denominator =
        scale || preferred.find((n) => n >= minimum) || Math.ceil(minimum / 1000) * 1000
      const units = denominator / factor
      // Keep an extra border around labels, even for sites near the map edge.
      function origin(lo, hi, limit, size) {
        const span = size * units
        const center = (lo + hi - span) / 2
        const start = span < limit ? clamp(center, 0, limit - span) : clamp(center, limit - span, 0)
        return clamp(start, hi + padding * units - span, lo - padding * units)
      }
      const x = center ? center.cx - (frame.w * units) / 2 : origin(left, right, map.width, frame.w)
      const y = center
        ? center.cy - (frame.h * units) / 2
        : origin(top, bottom, map.height, frame.h)
      return { dir, w, h, frame, denominator, minimum, units, x, y, course }
    })
    .filter((c) => c && (center || c.denominator >= c.minimum))
  if (!choices.length)
    throw Error(
      course.name +
        ' does not fit on this A4 page. Use automatic scale or reduce the number of visits.',
    )
  const plan = choices.sort((a, b) => a.minimum - b.minimum)[0]
  const legend = legendLayout(map, course, plan.frame, localCourse(plan).points)
  if (legend.overflow)
    throw Error(
      course.name +
        ' has too many legend entries for this page. Hide entries or use a wider layout.',
    )
  return { ...plan, legend }
}

// Save the center in original map units. Editor zoom and window size are independent.
export function areaFromPlan(plan) {
  return {
    cx: plan.x + (plan.frame.w * plan.units) / 2,
    cy: plan.y + (plan.frame.h * plan.units) / 2,
    scale: plan.denominator,
    dir: plan.dir,
  }
}

export function printPlan(map, course, area = course.printArea) {
  return area ? layout(map, course, area.dir, area.scale, area) : layout(map, course)
}

export function areaFromView(map, plan, view) {
  function visible(center, span, limit) {
    const start = clamp(center - span / 2, 0, limit)
    const end = clamp(center + span / 2, 0, limit)
    return { mid: (start + end) / 2, size: end - start }
  }
  const x = visible(view.x, view.width, map.width)
  const y = visible(view.y, view.height, map.height)
  if (!x.size || !y.size) return null
  const factor = Math.max(x.size / plan.frame.w, y.size / plan.frame.h)
  return {
    cx: x.mid,
    cy: y.mid,
    scale: clamp(Math.ceil((factor * map.scale) / map.units), 100, 10000000),
    dir: plan.dir,
  }
}

export function localCourse({ course, x, y, units }) {
  return {
    ...course,
    points: course.points.map((p) => ({ ...p, x: (p.x - x) / units, y: (p.y - y) / units })),
  }
}

export function cropWarning(plan) {
  const { points } = localCourse(plan)
  const { w, h } = plan.frame
  const clipped = points.filter((p) => p.x < 0 || p.y < 0 || p.x > w || p.y > h)
  if (clipped.length) {
    const names = [...new Set(clipped.map((p) => (p.type === 'control' ? p.code : p.type)))]
    return (
      'The frame excludes ' + names.slice(0, 6).join(', ') + (names.length > 6 ? ' and more.' : '.')
    )
  }
  if (
    points.some(
      (p) =>
        Math.min(p.x, p.y, w - p.x, h - p.y) <
        (p.type === 'control'
          ? printMargin(plan.course) - 2
          : symbolSizes(plan.course).radius * 1.34),
    )
  )
    return 'A marker or label may be cut off.'
  if (plan.legend?.markers || plan.legend?.legs)
    return 'The legend may cover a course symbol or leg. Change its position or move the map.'
  return ''
}

function encodePdf(pages) {
  const chunks = [],
    offsets = [0]
  const utf8 = new TextEncoder()
  let length = 0
  function append(value) {
    const bytes = typeof value === 'string' ? utf8.encode(value) : value
    chunks.push(bytes)
    length += bytes.byteLength
  }
  function object(id, ...parts) {
    offsets[id] = length
    append(id + ' 0 obj\n')
    parts.forEach(append)
    append('\nendobj\n')
  }
  append('%PDF-1.4\n%âãÏÓ\n')
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  object(
    2,
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => 3 + i * 3 + ' 0 R').join(' ')}] >>`,
  )
  pages.forEach(({ w, h, width, height, jpeg }, i) => {
    const id = 3 + i * 3
    const pw = ((w * 72) / 25.4).toFixed(4),
      ph = ((h * 72) / 25.4).toFixed(4)
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`,
    )
    const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im Do Q\n`
    object(id + 1, `<< /Length ${content.length} >>\nstream\n${content}endstream`)
    object(
      id + 2,
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.byteLength} >>\nstream\n`,
      jpeg,
      '\nendstream',
    )
  })
  const start = length
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`)
  offsets.slice(1).forEach((n) => append(String(n).padStart(10, '0') + ' 00000 n \n'))
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`)
  return new Blob(chunks, { type: 'application/pdf' })
}

async function decode(svg) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function renderPage(map, image, plan, courseLayer) {
  const { course, w, h, frame: f, units, x, y, denominator } = plan
  const canvas = document.createElement('canvas')
  canvas.width = Math.round((w * 300) / 25.4)
  canvas.height = Math.round((h * 300) / 25.4)
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  ctx.scale(canvas.width / w, canvas.height / h)
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, w, h)
  ctx.save()
  ctx.beginPath()
  ctx.rect(f.x, f.y, f.w, f.h)
  ctx.clip()
  ctx.drawImage(image, f.x - x / units, f.y - y / units, map.width / units, map.height / units)
  const local = localCourse(plan)
  const ink = await decode(courseLayer({ width: f.w, height: f.h, units: 1 }, local, plan.legend))
  ctx.drawImage(ink, f.x, f.y, f.w, f.h)
  ctx.restore()
  ctx.strokeStyle = '#535b62'
  ctx.lineWidth = 0.2
  ctx.strokeRect(f.x, f.y, f.w, f.h)
  const sites = controls(course)
  const km = (total(legs(course.points, map)) / 1000).toFixed(2)
  function text(value, x, y, size, weight = 500, align = 'left', max = w, color = '#20242a') {
    // Shape glyphs at print resolution to avoid rounding very small font advances.
    ctx.save()
    ctx.scale(1 / 12, 1 / 12)
    ctx.fillStyle = color
    ctx.font = weight + ' ' + size * 12 + 'px Inter, sans-serif'
    ctx.textAlign = align
    ctx.fillText(value, x * 12, y * 12, max * 12)
    ctx.restore()
  }
  text(course.name, 7, 10.8, 5.6, 720, 'left', w - 100)
  text(map.name + (cropWarning(plan) ? '  /  Detail' : ''), 7, 16.3, 3.2, 500, 'left', w - 100)
  text(
    (course.overview ? '' : km + ' km   /   ') + sites.length + ' controls',
    w - 7,
    10.8,
    4,
    650,
    'right',
  )
  text('1:' + denominator.toLocaleString('en-US'), w - 7, 16.3, 3.5, 600, 'right')
  const target = denominator * 0.026
  const base = 10 ** Math.floor(Math.log10(target))
  const meters = [1, 2, 5, 10].find((n) => n * base >= target) * base
  const bar = (meters * 1000) / denominator
  ctx.lineWidth = 0.4
  ctx.beginPath()
  ctx.moveTo(w - 48 - bar, 14.4)
  ctx.lineTo(w - 48 - bar, 16)
  ctx.lineTo(w - 48, 16)
  ctx.lineTo(w - 48, 14.4)
  ctx.stroke()
  text(meters + ' m', w - 46, 16.4, 2.9)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.97))
  if (!blob || blob.type !== 'image/jpeg') throw Error('Could not render the PDF page.')
  const { width, height } = canvas
  canvas.width = 0
  return { w, h, width, height, jpeg: new Uint8Array(await blob.arrayBuffer()) }
}

export async function exportPdf(map, plans, courseLayer, progress) {
  if (!plans.length) throw Error('Select at least one course.')
  const image = await decode(map.svg)
  await document.fonts.ready
  const pages = []
  for (const plan of plans) {
    progress('Preparing A4 page ' + (pages.length + 1) + ' of ' + plans.length + '...')
    pages.push(await renderPage(map, image, plan, courseLayer))
  }
  const name = plans.length === 1 ? plans[0].course.name : map.name
  download(encodePdf(pages), name + ' - A4.pdf', 'application/pdf')
}
