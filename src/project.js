import { validAppearance } from './appearance.js'
import { controls, validCourse } from './course.js'
import { pruneLines, renameLines } from './lines.js'

export const singleCourse = (course) => ({ courses: [course], active: 0 })
export const complete = (c) =>
  c.points[0]?.type === 'start' && c.points.at(-1)?.type === 'finish' && controls(c).length > 0
export const sameSite = (a, b) => a.x === b.x && a.y === b.y

export function controlPool(courses) {
  const sites = new Map()
  for (const course of courses) {
    for (const p of controls(course)) {
      if (sites.has(p.code) && !sameSite(sites.get(p.code), p))
        throw Error('Control ' + p.code + ' has more than one location.')
      sites.set(p.code, p)
    }
  }
  return sites
}

function validArea(area, map) {
  if (area == null) return true
  return (
    [area.cx, area.cy, area.scale].every(Number.isFinite) &&
    area.cx >= 0 &&
    area.cy >= 0 &&
    area.cx <= map.width &&
    area.cy <= map.height &&
    area.scale >= 2 &&
    area.scale <= 100000000 &&
    ['portrait', 'landscape'].includes(area.dir)
  )
}

export function readProject(saved, map) {
  const project = saved?.course && !saved.courses ? singleCourse(saved.course) : saved
  const { courses, active } = project || {}
  if (
    !Array.isArray(courses) ||
    !Number.isInteger(active) ||
    !courses[active] ||
    !courses.every(
      (c) => validCourse(c, map) && validArea(c.printArea, map) && validAppearance(c.appearance),
    ) ||
    !validArea(project.overviewArea, map) ||
    !validAppearance(project.overviewAppearance) ||
    new Set(courses.map((c) => c.name.trim().toLowerCase())).size !== courses.length
  )
    throw Error('Invalid courses in this project.')
  controlPool(courses)
  const result = { courses, active }
  if (project.showAll === true) result.showAll = true
  if (project.overviewArea) result.overviewArea = project.overviewArea
  if (project.overviewAppearance) result.overviewAppearance = project.overviewAppearance
  return result
}

export function removeCourse(project) {
  const { active, overviewAppearance } = project
  const courses = project.courses.filter((_, i) => i !== active)
  const next = { ...project, courses, active: Math.max(0, active - 1) }
  const { legend, numbers } = overviewAppearance ?? {}
  const pool = controlPool(courses)
  const used = (edits) =>
    Object.fromEntries(Object.entries(edits).filter(([code]) => pool.has(Number(code))))
  if (legend?.entries)
    next.overviewAppearance = {
      ...overviewAppearance,
      legend: { ...legend, entries: used(legend.entries) },
    }
  if (numbers) next.overviewAppearance = { ...next.overviewAppearance, numbers: used(numbers) }
  return next
}

export function replaceCourse(project, course) {
  const courses = project.courses.slice()
  const previous = courses[project.active]
  const legend = course.appearance?.legend
  // Insertion, reordering and deletion preserve existing point objects. Keep a
  // route instruction with its particular visit when its occurrence changes.
  if (previous.points !== course.points && legend?.entries) {
    const entries = { ...legend.entries }
    for (const [code, edit] of Object.entries(entries)) {
      if (!edit.instructions) continue
      const matches = (p) => p.code === Number(code)
      const before = previous.points.filter(matches)
      const instructions = {}
      course.points.filter(matches).forEach((point, index) => {
        const instruction = edit.instructions[before.indexOf(point) + 1]
        if (instruction) instructions[index + 1] = instruction
      })
      entries[code] = { ...edit, instructions }
    }
    course = { ...course, appearance: { ...course.appearance, legend: { ...legend, entries } } }
  }
  if (previous.points !== course.points && course.appearance?.lines) {
    const lines = pruneLines(course.appearance.lines, course.points)
    course = { ...course, appearance: { ...course.appearance, lines } }
  }
  courses[project.active] = course
  return { ...project, courses }
}

// Legend entries and number positions are both saved by control code.
function editCode(appearance, code, change) {
  let next = appearance
  const edited = (edits) => {
    const copy = { ...edits }
    change(copy)
    return copy
  }
  const entries = appearance?.legend?.entries
  if (entries?.[code])
    next = { ...next, legend: { ...appearance.legend, entries: edited(entries) } }
  if (appearance?.numbers?.[code]) next = { ...next, numbers: edited(appearance.numbers) }
  return next
}

// When the last visit is deleted, its code may be allocated to a new location.
export function removeVisit(project, index) {
  const course = project.courses[project.active]
  const point = course.points[index]
  const points = course.points.filter((_, i) => i !== index)
  function forget(appearance) {
    const legend = appearance?.legend
    if (point.type === 'start' && legend)
      return { ...appearance, legend: { ...legend, start: undefined, startDistance: undefined } }
    if (point.type === 'finish' && legend)
      return { ...appearance, legend: { ...legend, finish: undefined } }
    return editCode(appearance, point.code, (edits) => {
      delete edits[point.code]
    })
  }
  const next = { ...course, points }
  if (course.appearance && !points.some((p) => p.type === point.type && p.code === point.code)) {
    next.appearance = forget(course.appearance)
  }
  const result = replaceCourse(project, next)
  if (point.code && project.overviewAppearance && !controlPool(result.courses).has(point.code)) {
    result.overviewAppearance = forget(project.overviewAppearance)
  }
  return result
}

// One code identifies one physical control, including repeated visits.
export function changeSite(project, code, replacement) {
  function renameCode(appearance) {
    if (!replacement.code || replacement.code === code) return appearance
    const next = editCode(appearance, code, (edits) => {
      edits[replacement.code] = edits[code]
      delete edits[code]
    })
    if (!next?.lines) return next
    return { ...next, lines: renameLines(next.lines, code, replacement.code) }
  }
  const overviewAppearance = renameCode(project.overviewAppearance)
  return {
    ...project,
    ...(overviewAppearance && { overviewAppearance }),
    courses: project.courses.map((course) => {
      const appearance = renameCode(course.appearance)
      return {
        ...course,
        ...(appearance && { appearance }),
        points: course.points.map((p) => {
          if (p.type !== 'control' || p.code !== code) return p
          const next = { ...p, ...replacement }
          // Gaps show map details at the old place.
          if (!sameSite(p, next)) delete next.gaps
          return next
        }),
      }
    }),
  }
}

function sortKey(point) {
  return point.type === 'start' ? 0 : point.type === 'finish' ? 10000 : point.code
}

export function allControls(project) {
  return {
    ...overview(project.courses),
    printArea: project.overviewArea,
    appearance: project.overviewAppearance,
  }
}

export function overview(courses) {
  const sites = new Map()
  const details = {}
  let startSymbols
  for (const { name, points, appearance } of courses) {
    const legend = appearance?.legend
    startSymbols ??= legend?.start
    const seen = new Set()
    for (const p of points) {
      if (p.type === 'control' && !seen.has(p.code)) {
        const site = (details[p.code] ??= { names: [] })
        site.names.push(name)
        site.symbols ??= legend?.entries?.[p.code]?.symbols
        seen.add(p.code)
      }
      const key = p.type === 'control' ? p.code : [p.type, p.x, p.y].join(',')
      sites.set(key, p)
    }
  }
  return {
    name: 'All controls',
    points: [...sites.values()].sort((a, b) => sortKey(a) - sortKey(b)),
    overview: true,
    sites: details,
    startSymbols,
  }
}
