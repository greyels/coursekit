import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  allControls,
  removeCourse,
  replaceCourse,
  removeVisit,
  controlPool,
  changeSite,
  readProject,
  singleCourse,
  overview,
} from '../src/project.js'
import { place, iofXml } from '../src/course.js'
import {
  layout,
  printPlan,
  areaFromView,
  areaFromPlan,
  localCourse,
  cropWarning,
} from '../src/print.js'

const map = {
  width: 40000,
  height: 40000,
  units: 100,
  scale: 7500,
  left: 0,
  top: 40000,
  name: 'Test',
}
const a = { type: 'control', code: 96, x: 400, y: 550 }
const b = { type: 'control', code: 31, x: 5400, y: 1550 }
const start = { type: 'start', x: 2000, y: 1500 }
const finish = { type: 'finish', x: 6200, y: 3300 }
const rot = { name: 'Rot', pace: 8, points: [start, a, b, a, finish] }
const blau = { name: 'Blau', pace: 9, points: [start, b, finish] }
const project = { active: 1, courses: [rot, blau] }

test('migrates a one-course project and validates shared sites', () => {
  assert.deepEqual(readProject({ course: blau }, map), singleCourse(blau))
  assert.deepEqual(readProject(project, map), project)
  assert.throws(() => readProject({ ...project, active: 5 }, map))
  assert.throws(() =>
    readProject({ active: 0, courses: [blau, { ...rot, points: [{ ...b, x: 77 }] }] }, map),
  )
})

test('links the same physical control across visits without mutating old snapshots', () => {
  assert.equal(overview(project.courses).points.length, 4)
  const moved = changeSite(project, 96, { x: 200 })
  assert.equal(moved.courses[0].points[3].x, 200)
  assert.equal(rot.points[3].x, 400)
  const renamed = changeSite(project, 31, { code: 90 })
  assert.equal(renamed.courses[0].points[2].code, 90)
  assert.equal(renamed.courses[1].points[1].code, 90)
  assert.equal(place([], 'control', { x: 1, y: 2 }, null, controlPool(project.courses))[0].code, 32)
  const xml = iofXml(rot, map)
  assert.equal(xml.match(/<Id>96<\/Id>/g).length, 1)
  assert.equal(xml.match(/<Control>96<\/Control>/g).length, 2)
})
test('keeps controls inside the A4 frame and rejects a scale that would crop them', () => {
  const wide = { ...rot, points: [start, a, { ...b, x: 39000 }, finish] }
  const p = layout(map, wide)
  assert.equal(p.dir, 'landscape')
  assert.deepEqual([p.w, p.h], [297, 210])
  assert.equal(p.denominator, 15000)
  for (const q of wide.points) {
    const x = (q.x - p.x) / p.units,
      y = (q.y - p.y) / p.units
    assert.ok(x >= 12.99 && x <= p.frame.w - 12.99)
    assert.ok(y >= 12.99 && y <= p.frame.h - 12.99)
  }
  assert.throws(() => layout(map, wide, 'portrait', 7500), /does not fit/)
  const portrait = layout(map, blau, 'portrait', 5000)
  assert.equal(portrait.units, (100 * 5000) / 7500)
  assert.deepEqual([portrait.w, portrait.h], [210, 297])
})

test('keeps saved frames independent and rejects invalid centers', () => {
  const area = { cx: 12000, cy: 15000, scale: 7500, dir: 'portrait' }
  const doc = { ...project, overviewArea: area, courses: [{ ...rot, printArea: area }, blau] }
  assert.deepEqual(readProject(JSON.parse(JSON.stringify(doc)), map), doc)
  for (const invalid of [{ cx: -1 }, { cy: Infinity }, { dir: 'invalid' }, { scale: 0 }]) {
    assert.throws(() => readProject({ ...doc, overviewArea: { ...area, ...invalid } }, map))
  }
})

test('uses the same physical frame on screen and on paper', () => {
  const area = { cx: 10000, cy: 13000, scale: 7500, dir: 'portrait' }
  const plan = printPlan(map, rot, area)
  assert.deepEqual(areaFromPlan(plan), area)
  assert.equal(plan.x, 200)
  assert.equal(plan.y, -1150)
  assert.equal(localCourse(plan).points[0].x, 18)
  assert.equal(localCourse(plan).points[0].y, 26.5)
  assert.match(cropWarning(plan), /cut off/)
  assert.match(cropWarning(printPlan(map, rot, { ...area, cx: 25000 })), /excludes/)
  assert.equal(cropWarning(printPlan(map, rot)), '')
})
test('fits the visible editor area and ignores blank space around the map', () => {
  const plan = layout(map, blau, 'portrait', 7500)
  const area = areaFromView(map, plan, { x: 2000, y: 9000, width: 8000, height: 12000 })
  assert.equal(area.cx, 3000)
  assert.equal(area.cy, 9000)
  const crop = printPlan(map, blau, area)
  assert.ok(crop.frame.w * crop.units >= 6000)
  assert.ok(crop.frame.h * crop.units >= 12000)
})

test('generates legend from the current visit order and handles repeated visits', () => {
  const appearance = {
    diameter: 8,
    numberSize: 5.5,
    legend: {
      title: 'Posten',
      entries: { 96: { description: 'Trail junction' }, 31: { hidden: true } },
    },
  }
  const course = { ...rot, appearance }
  const plan = layout(map, course, 'portrait', 7500)
  assert.equal(plan.legend.title, 'Posten')
  assert.deepEqual(
    plan.legend.entries
      .filter((entry) => entry.code)
      .map(({ number, code, description }) => [number, code, description]),
    [
      [1, 96, 'Trail junction'],
      [3, 96, 'Trail junction'],
    ],
  )
  const edited = changeSite(singleCourse(course), 96, { code: 80 })
  assert.equal(layout(map, edited.courses[0]).legend.entries[1].description, 'Trail junction')
  const hidden = { ...course, appearance: { ...appearance, legend: { visible: false } } }
  assert.equal(layout(map, hidden).legend.height, 0)
  assert.throws(() => readProject(singleCourse({ ...course, appearance: { diameter: -1 } }), map))
})

test('places the legend inside the map and avoids control points in automatic mode', () => {
  const area = { cx: 10000, cy: 13300, scale: 7500, dir: 'portrait' }
  const inCorner = { ...rot, points: [start, { ...a, x: 18000, y: 2100 }, finish] }
  const plan = printPlan(map, inCorner, area)
  assert.notEqual(plan.legend.corner, 'top-right')
  assert.equal(plan.legend.markers, 0)
  assert.ok(plan.legend.x + plan.legend.width < plan.frame.w)
  assert.ok(plan.legend.y + plan.legend.height < plan.frame.h)
  const forced = printPlan(
    map,
    { ...inCorner, appearance: { legend: { corner: 'top-right' } } },
    area,
  )
  assert.equal(forced.legend.corner, 'top-right')
  assert.match(cropWarning(forced), /legend may cover/)
})

test('uses square description boxes and carries symbols through repeats and code changes', () => {
  const start = { D: 'fence', G: 'outside corner6' }
  const symbols = { D: 'path', E: 'stream', F: 'crossing' }
  const legend = { start, entries: { 96: { symbols } } }
  const course = { ...rot, appearance: { legend } }
  const saved = readProject(JSON.parse(JSON.stringify(singleCourse(course))), map)
  const renamed = changeSite(saved, 96, { code: 80 }).courses[0]
  const sheet = layout(map, renamed).legend
  assert.equal(sheet.width, 8 * sheet.rowHeight)
  assert.equal(sheet.height, 7 * sheet.rowHeight)
  assert.equal(sheet.title, map.name)
  assert.deepEqual(sheet.entries[0], { type: 'start', symbols: start })
  assert.deepEqual(sheet.entries[1].symbols, symbols)
  assert.deepEqual(sheet.entries[3].symbols, symbols)
  assert.equal(sheet.entries[2].symbols, undefined)
  assert.deepEqual(sheet.entries.at(-1), { type: 'finish', description: '481 m' })
  for (const invalid of [{ D: 'unknown' }, { B: 'path' }, { D: 'constructor' }, []]) {
    const bad = { ...course, appearance: { legend: { entries: { 96: { symbols: invalid } } } } }
    assert.throws(() => readProject(singleCourse(bad), map))
  }
})

test('overview lists each course once per site and inherits its pictograms', () => {
  const symbols = { D: 'tree' }
  const appearance = { legend: { entries: { 96: { symbols } } } }
  const course = overview([{ ...rot, appearance }, blau])
  const sheet = layout(map, course).legend
  assert.equal(sheet.length, '2 controls')
  assert.deepEqual(
    sheet.entries.map((row) => row.courses),
    [undefined, 'Rot, Blau', 'Rot'],
  )
  assert.deepEqual(sheet.entries.at(-1).symbols, symbols)
  const edited = { ...course, appearance: { legend: { entries: { 96: { symbols: {} } } } } }
  assert.deepEqual(layout(map, edited).legend.entries.at(-1).symbols, {})
})

test('splits a long sheet without stretching the boxes or losing visits', () => {
  const course = { ...blau, points: [start, ...Array(60).fill(b), finish] }
  const { legend, frame } = layout(map, course, 'portrait', 7500)
  assert.equal(legend.width, 16 * legend.rowHeight)
  assert.equal(legend.height, (legend.maxRows + 2) * legend.rowHeight)
  assert.ok(legend.height < frame.h)
  assert.equal(legend.entries.at(-2).number, 60)
  assert.equal(legend.entries.at(-1).type, 'finish')
})

test('all controls follows drafts, shared codes and moves, preserving overview settings', () => {
  const draft = { name: 'Draft', pace: 8, points: [{ ...b, code: 35 }] }
  const doc = {
    ...project,
    showAll: true,
    courses: [rot, blau, draft],
    overviewAppearance: { legend: { title: 'Sites' } },
    overviewArea: { cx: 20000, cy: 20000, scale: 7500, dir: 'portrait' },
  }
  assert.deepEqual(readProject(JSON.parse(JSON.stringify(doc)), map), doc)
  const all = allControls(doc)
  assert.deepEqual(
    all.points.map((p) => p.code ?? p.type),
    ['start', 31, 35, 96, 'finish'],
  )
  assert.deepEqual(all.sites[31].names, ['Rot', 'Blau'])
  assert.equal(all.appearance.legend.title, 'Sites')
  assert.deepEqual(all.printArea, doc.overviewArea)
  const changed = changeSite(doc, 31, { code: 99, x: 5000 })
  assert.equal(allControls(changed).points.at(-2).x, 5000)
  assert.deepEqual(allControls(changed).sites[99].names, ['Rot', 'Blau'])
  assert.equal(allControls(removeVisit({ ...doc, active: 2 }, 0)).sites[35], undefined)
})

test('instructions follow individual visits, while symbols apply to the code', () => {
  const first = { ...a },
    second = { ...a }
  const legend = {
    startDistance: '50',
    finish: 'funnel',
    entries: {
      96: {
        symbols: { D: 'tree' },
        instructions: { 1: { type: 'flip' }, 2: { type: 'away', metres: '120' } },
      },
    },
  }
  const c = { ...rot, points: [start, first, b, second, finish], appearance: { legend } }
  const doc = readProject(singleCourse(c), map)
  const routes = (doc) =>
    layout(map, doc.courses[0])
      .legend.entries.filter((e) => e.route)
      .map((e) => e.route)
  assert.deepEqual(routes(doc), ['startDistance', 'flip', 'away', 'funnel'])
  assert.deepEqual(
    routes(replaceCourse(doc, { ...c, points: [start, second, b, first, finish] })),
    ['startDistance', 'away', 'flip', 'funnel'],
  )
  const next = removeVisit(doc, 1)
  assert.deepEqual(routes(next), ['startDistance', 'away', 'funnel'])
  assert.deepEqual(routes(removeVisit(next, 0)), ['away', 'funnel'])
  assert.deepEqual(routes(removeVisit(next, 3)), ['startDistance', 'away'])
  assert.equal(next.courses[0].appearance.legend.entries[96].symbols.D, 'tree')
})

test('deleting a course removes overview edits only for released codes', () => {
  const entry = { description: 'Check' }
  const overviewAppearance = { legend: { entries: { 31: entry, 96: entry } } }
  const removed = removeCourse({ ...project, active: 0, overviewAppearance })
  assert.deepEqual(removed.overviewAppearance.legend.entries, { 31: entry })
  assert.equal(overviewAppearance.legend.entries[96], entry)
})
