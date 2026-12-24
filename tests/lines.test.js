import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addLineGap,
  crossingGaps,
  legParts,
  lineGaps,
  moveLineEdge,
  setLineGaps,
  validLines,
} from '../src/lines.js'
import { place } from '../src/course.js'
import { validAppearance } from '../src/appearance.js'
import {
  changeSite,
  readProject,
  removeVisit,
  replaceCourse,
  singleCourse,
} from '../src/project.js'

const control = (code, x, y) => ({ type: 'control', code, x, y })
const near = (actual, expected) => {
  assert.equal(actual.length, expected.length, JSON.stringify(actual))
  actual.forEach((n, i) => assert.ok(Math.abs(n - expected[i]) < 1e-6, JSON.stringify(actual)))
}
const flat = (gaps) => gaps.flatMap(({ from, to }) => [from, to])
const size = () => 3
const options = { unit: 1, size }

test('adds, joins and moves gaps in a line', () => {
  const gaps = addLineGap(addLineGap([], 0.6, 0.5), 0.2, 0.3)
  near(flat(gaps), [0.2, 0.3, 0.5, 0.6])
  near(flat(addLineGap(gaps, 0.25, 0.55)), [0.2, 0.6])
  near(flat(addLineGap(gaps, 0.9, 1.7)), [0.2, 0.3, 0.5, 0.6, 0.9, 1])
  assert.equal(addLineGap(gaps, 0.8, 0.8005), gaps)
  near(flat(moveLineEdge(gaps, 0, 'to', 0.1)), [0.2, 0.4, 0.5, 0.6])
  near(flat(moveLineEdge(gaps, 0, 'to', 0.25)), [0.2, 0.6])
  near(flat(moveLineEdge(gaps, 1, 'from', 0.9)), [0.2, 0.3, 0.598, 0.6])
})

test('shares gaps between both directions of a line', () => {
  const a = control(31, 0, 0),
    b = control(32, 100, 0)
  const lines = setLineGaps(undefined, a, b, [{ from: 0.1, to: 0.3 }])
  assert.deepEqual(lines, { '31-32': [{ from: 0.1, to: 0.3 }] })
  near(flat(lineGaps(lines, b, a)), [0.7, 0.9])
  const both = setLineGaps(lines, b, a, [{ from: 0.2, to: 0.4 }, ...lineGaps(lines, b, a)])
  assert.deepEqual(Object.keys(both), ['31-32'])
  near(flat(both['31-32']), [0.1, 0.3, 0.6, 0.8])
  assert.deepEqual(setLineGaps(both, b, a, []), {})
})

test('draws the visible parts between the symbols', () => {
  const points = [control(31, 0, 0), control(32, 100, 0)]
  const parts = (lines) => legParts(points, { ...options, lines }).flatMap((p) => [p.a.x, p.b.x])
  near(parts(), [3, 97])
  near(parts({ '31-32': [{ from: 0.2, to: 0.3 }] }), [3, 20, 30, 97])
  near(parts({ '32-31': [{ from: 0.2, to: 0.3 }] }), [3, 70, 80, 97])
  near(parts({ '31-32': [{ from: 0, to: 0.3 }] }), [30, 97])
  near(parts({ '31-32': [{ from: 0, to: 1 }] }), [])
  assert.deepEqual(legParts([points[0], control(32, 5, 0)], options), [])
})

test('cuts the later of two crossing legs once', () => {
  const a = control(31, 0, 0),
    b = control(32, 100, 0),
    c = control(33, 50, 40),
    d = control(34, 50, -40)
  const points = [a, b, c, d]
  const gaps = crossingGaps(points, options)
  assert.deepEqual(
    gaps.map((list) => list.length),
    [0, 0, 0, 1],
  )
  near(flat(gaps[3]), [0.4875, 0.5125])
  assert.equal(legParts(points, options).length, 4)
  assert.equal(legParts(points, { ...options, autoCut: false }).length, 3)
  // A manual gap at the crossing, in either line, replaces the automatic one.
  for (const key of ['31-32', '33-34', '34-33'])
    assert.equal(
      crossingGaps(points, { ...options, lines: { [key]: [{ from: 0.4, to: 0.6 }] } })[3].length,
      0,
      key,
    )
  // A sharp crossing needs a longer gap, but not an endless one.
  const sharp = crossingGaps([a, b, control(33, 0, 10), control(34, 100, -10)], options)[3][0]
  assert.ok(sharp.to - sharp.from > 0.05 && sharp.to - sharp.from < 0.07)
})

test('does not cut parallel legs, shared controls or crossings inside a symbol', () => {
  const count = (points) => crossingGaps(points, options).flat().length
  const a = control(31, 0, 0),
    b = control(32, 100, 0)
  assert.equal(count([a, b, control(33, 100, 10), control(34, 0, 10)]), 0)
  assert.equal(count([a, b, a]), 0)
  assert.equal(count([a, b, control(33, 50, 50), a, control(34, 60, -40)]), 0)
  assert.equal(count([a, b, control(33, 50, 50), control(34, 50, -2)]), 0)
  assert.equal(count([a, a, b, b]), 0)
})

const map = { width: 1000, height: 1000, units: 5, scale: 10000 }
const start = { type: 'start', x: 10, y: 10 }
const finish = { type: 'finish', x: 900, y: 900 }
const [p, q, r] = [control(31, 100, 100), control(32, 300, 100), control(33, 500, 300)]
const gap = [{ from: 0.4, to: 0.5 }]
const lines = { 'start-31': gap, '31-32': gap, '33-finish': gap }
const course = {
  name: 'Red',
  pace: 8,
  points: [start, p, q, r, finish],
  appearance: { lines, autoCut: false },
}
const project = singleCourse(course)

test('checks and keeps line gaps in a saved project', () => {
  assert.deepEqual(readProject(JSON.parse(JSON.stringify(project)), map), project)
  for (const bad of [
    [],
    { 31: gap },
    { '31-0': gap },
    { 'a-32': gap },
    { '31-32': {} },
    { '31-32': [null] },
    { '31-32': [{ from: 0.5, to: 0.5 }] },
    { '31-32': [{ from: -0.1, to: 0.5 }] },
    { '31-32': [{ from: 0.1, to: 1.5 }] },
    { '31-32': [{ from: '0', to: 1 }] },
  ])
    assert.ok(!validLines(bad), JSON.stringify(bad))
  assert.ok(!validAppearance({ lines: [] }))
  assert.ok(!validAppearance({ autoCut: 'no' }))
})

test('keeps gaps only for lines that still exist', () => {
  const kept = (project) => Object.keys(project.courses[0].appearance.lines).sort()
  const change = (points) => replaceCourse(project, { ...course, points })
  // A new control in another leg changes nothing. In a cut leg it removes the gap.
  const pos = { x: 400, y: 200 }
  assert.deepEqual(kept(change(place(course.points, 'control', pos, 2))), Object.keys(lines).sort())
  assert.deepEqual(kept(change(place(course.points, 'control', pos, 1))), ['33-finish', 'start-31'])
  assert.deepEqual(kept(removeVisit(project, 1)), ['33-finish'])
  assert.deepEqual(kept(change([start, q, p, r, finish])), ['31-32', '33-finish'])
  // Moving an end keeps the relative position. A new code keeps the gap.
  assert.deepEqual(changeSite(project, 31, { x: 150 }).courses[0].appearance.lines, lines)
  assert.deepEqual(kept(changeSite(project, 31, { code: 90 })), ['33-finish', '90-32', 'start-90'])
  assert.deepEqual(course.appearance.lines, lines)
})
