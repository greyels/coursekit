import { automaticSymbols } from './features.js'
import { validSymbols, finishRoutes, validInstructions, validMetres } from './descriptions.js'
import { controls, legs, total } from './course.js'
import { validNumbers } from './labels.js'
import { validLines } from './lines.js'

export const dimensions = {
  diameter: { label: 'Control circle diameter', min: 3, max: 12, initial: 6 },
  numberSize: { label: 'Control number size', min: 2, max: 9, initial: 4.35 },
}
export const defaultLegendTitle = (map) => (map.name || 'Controls').slice(0, maxLegendTitle)
export const maxLegendTitle = 24
export const maxDescription = 48

export function symbolSizes(course) {
  return {
    radius: (course.appearance?.diameter ?? dimensions.diameter.initial) / 2,
    numberSize: course.appearance?.numberSize ?? dimensions.numberSize.initial,
  }
}

export function printMargin(course) {
  const { radius, numberSize } = symbolSizes(course)
  return 13 + Math.max(0, (radius - 3) * 2) + Math.max(0, (numberSize - 4.35) * 1.5)
}

export function legendEntries(course, map) {
  const visits = new Map()
  return controls(course).map((point, index) => {
    const { code } = point
    const edit = course.appearance?.legend?.entries?.[code]
    const site = course.sites?.[code]
    const visit = (visits.get(code) ?? 0) + 1
    visits.set(code, visit)
    return {
      code,
      number: index + 1,
      visit,
      symbols: edit?.symbols ?? site?.symbols ?? automaticSymbols(map, point),
      courses: site?.names.join(', '),
      description: edit?.description || '',
      hidden: edit?.hidden || false,
    }
  })
}

export function startSymbols(course, map) {
  return (
    course.appearance?.legend?.start ??
    course.startSymbols ??
    automaticSymbols(
      map,
      course.points.find((p) => p.type === 'start'),
    )
  )
}

export const legendCorners = {
  'top-right': 'Top right',
  'top-left': 'Top left',
  'bottom-right': 'Bottom right',
  'bottom-left': 'Bottom left',
}

function intersectsLeg(a, b, rect) {
  let enter = 0
  let exit = 1
  for (const [axis, extent] of [
    ['x', 'width'],
    ['y', 'height'],
  ]) {
    const delta = b[axis] - a[axis]
    const lo = rect[axis]
    const hi = lo + rect[extent]
    if (!delta) {
      if (a[axis] < lo || a[axis] > hi) return false
      continue
    }
    const start = (lo - a[axis]) / delta
    const end = (hi - a[axis]) / delta
    enter = Math.max(enter, Math.min(start, end))
    exit = Math.min(exit, Math.max(start, end))
    if (enter > exit) return false
  }
  return true
}

export function legendLayout(map, course, frame, points) {
  const legend = course.appearance?.legend
  if (legend?.visible === false) return { height: 0 }
  const all = legendEntries(course, map)
  let entries = all.filter((entry) => !entry.hidden)
  const hasStart = course.points.filter((p) => p.type === 'start').length === 1
  if (!entries.length && (all.length || !hasStart)) return { height: 0 }
  if (course.overview) {
    entries.sort((a, b) => a.code - b.code)
    entries.forEach((entry, index) => {
      entry.number = index + 1
    })
  }
  const title = legend?.title ?? defaultLegendTitle(map)
  const lengths = legs(course.points, map)
  const length = course.overview
    ? entries.length + ' controls'
    : (total(lengths) / 1000).toFixed(1).replace('.', ',') + ' km'
  if (!course.overview) {
    entries = entries.flatMap((entry) => {
      const instruction = legend?.entries?.[entry.code]?.instructions?.[entry.visit]
      if (!instruction) return [entry]
      return [
        entry,
        {
          type: 'instruction',
          target: entry.code,
          route: instruction.type,
          metres: instruction.metres,
        },
      ]
    })
  }
  if (hasStart) entries.unshift({ type: 'start', symbols: startSymbols(course, map) })
  if (hasStart && !course.overview && legend?.startDistance)
    entries.unshift({
      type: 'instruction',
      target: 'start',
      route: 'startDistance',
      metres: legend.startDistance,
    })
  if (!course.overview && course.points.at(-1)?.type === 'finish') {
    entries.push({
      type: 'finish',
      description: Math.round(lengths.at(-1)) + ' m',
      ...(legend?.finish && { route: legend.finish }),
    })
  }

  // Keep the eight description cells square. Notes and course lists sit
  // alongside them so text never displaces a pictogram.
  const described = entries.some((entry) => entry.code && entry.description)
  const boxes = 8 + (course.overview ? 6 : 0) + (described ? 7 : 0)
  const headerRows = title ? 2 : 1
  const inset = 2
  const availableHeight = frame.h - 2 * inset
  const availableWidth = frame.w - 2 * inset
  const preferred = course.overview ? 4.25 : 5.2
  // Try the largest square boxes that fit in each possible number of sheets.
  let rowHeight = 0
  let maxRows
  const maxColumns = Math.min(entries.length, Math.floor(availableWidth / (3 * boxes)))
  for (let columns = 1; columns <= maxColumns; columns++) {
    const rows = Math.ceil(entries.length / columns)
    const size = Math.min(
      preferred,
      availableWidth / (columns * boxes),
      availableHeight / (rows + headerRows),
    )
    if (size > rowHeight) {
      rowHeight = size
      maxRows = rows
    }
    if (size === preferred) break
  }
  if (rowHeight < 3) return { height: 0, overflow: true }
  const width = Math.ceil(entries.length / maxRows) * boxes * rowHeight
  const height = (headerRows + maxRows) * rowHeight
  const padding = printMargin(course) - 2
  const corners = legend?.corner ? [legend.corner] : Object.keys(legendCorners)
  const candidates = corners.map((corner) => {
    const x = corner.endsWith('right') ? frame.w - width - inset : inset
    const y = corner.startsWith('bottom') ? frame.h - height - inset : inset
    const markers = points.filter(
      (p) =>
        p.x >= x - padding &&
        p.x <= x + width + padding &&
        p.y >= y - padding &&
        p.y <= y + height + padding,
    ).length
    const crossings = course.overview
      ? 0
      : points
          .slice(1)
          .filter((p, index) => intersectsLeg(points[index], p, { x, y, width, height })).length
    return { x, y, corner, markers, legs: crossings }
  })
  const chosen = candidates.sort((a, b) => a.markers - b.markers || a.legs - b.legs)[0]
  return {
    ...chosen,
    entries,
    title,
    length,
    overview: course.overview,
    name: course.name,
    width,
    height,
    maxRows,
    rowHeight,
    headerRows,
    boxes,
    described,
  }
}

export function validAppearance(value) {
  if (value == null) return true
  if (typeof value !== 'object' || Array.isArray(value)) return false
  for (const [key, { min, max }] of Object.entries(dimensions)) {
    if (
      value[key] !== undefined &&
      !(Number.isFinite(value[key]) && value[key] >= min && value[key] <= max)
    )
      return false
  }
  if (!validNumbers(value.numbers) || !validLines(value.lines)) return false
  if (value.autoCut !== undefined && typeof value.autoCut !== 'boolean') return false
  const legend = value.legend
  if (legend == null) return true
  if (typeof legend !== 'object' || Array.isArray(legend)) return false
  if (legend.corner != null && !Object.hasOwn(legendCorners, legend.corner)) return false
  if (legend.visible !== undefined && typeof legend.visible !== 'boolean') return false
  if (
    legend.title !== undefined &&
    !(typeof legend.title === 'string' && legend.title.length <= maxLegendTitle)
  )
    return false
  if (
    legend.finish !== undefined &&
    !(typeof legend.finish === 'string' && Object.hasOwn(finishRoutes, legend.finish))
  )
    return false
  if (legend.startDistance !== undefined && !validMetres(legend.startDistance)) return false
  if (!validSymbols(legend.start)) return false
  if (legend.entries == null) return true
  return (
    typeof legend.entries === 'object' &&
    !Array.isArray(legend.entries) &&
    Object.entries(legend.entries).every(
      ([code, edit]) =>
        /^[1-9]\d{0,3}$/.test(code) &&
        edit &&
        typeof edit === 'object' &&
        validSymbols(edit.symbols) &&
        validInstructions(edit.instructions) &&
        (edit.description === undefined ||
          (typeof edit.description === 'string' && edit.description.length <= maxDescription)) &&
        (edit.hidden === undefined || typeof edit.hidden === 'boolean'),
    )
  )
}
