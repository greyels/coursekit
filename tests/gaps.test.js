import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addGap,
  angleTo,
  edgePoint,
  moveEdge,
  outline,
  removeGap,
  triangle,
  turnBetween,
  validGaps,
} from '../src/gaps.js'
import { place } from '../src/course.js'
import { changeSite, overview, readProject, removeVisit } from '../src/project.js'

test('adds gaps in both directions and over north', () => {
  assert.deepEqual(addGap([], 80, 40), [{ from: 80, to: 120 }])
  assert.deepEqual(addGap([], 120, -40), [{ from: 80, to: 120 }])
  assert.deepEqual(addGap([], 350, 20), [{ from: 350, to: 10 }])
  assert.deepEqual(addGap([], 10, -20), [{ from: 350, to: 10 }])
  assert.deepEqual(addGap([], 300, 60), [{ from: 300, to: 0 }])
  assert.deepEqual(addGap([], 359.7, 20), [{ from: 0, to: 20 }])
  // Too small to see.
  assert.deepEqual(addGap([], 10, 1), [])
})

test('joins gaps that touch and always keeps a part of the symbol', () => {
  const two = addGap(addGap([], 80, 40), 200, 30)
  assert.equal(two.length, 2)
  assert.deepEqual(addGap(two, 110, 100), [{ from: 80, to: 230 }])
  assert.deepEqual(addGap([{ from: 350, to: 10 }], 5, 30), [{ from: 350, to: 35 }])
  const most = addGap([], 0, 900)
  assert.deepEqual(most, [{ from: 0, to: 330 }])
  assert.ok(validGaps(most))
  assert.deepEqual(addGap(most, 335, 20), most)
  for (let start = 0; start < 360; start += 7)
    for (const size of [-500, -170, -3, 3, 90, 359])
      assert.ok(validGaps(addGap(two, start, size)), start + ' ' + size)
})

test('moves one end of a gap and deletes a gap', () => {
  const gaps = [
    { from: 80, to: 120 },
    { from: 340, to: 20 },
  ]
  assert.deepEqual(moveEdge(gaps, 0, 'to', 30)[0], { from: 80, to: 150 })
  assert.deepEqual(moveEdge(gaps, 0, 'from', -30)[0], { from: 50, to: 120 })
  assert.deepEqual(moveEdge(gaps, 1, 'to', -30)[1], { from: 340, to: 350 })
  // An end cannot pass the other end.
  assert.deepEqual(moveEdge(gaps, 0, 'to', -200)[0], { from: 80, to: 83 })
  assert.deepEqual(removeGap(gaps, 0), [gaps[0]])
  assert.deepEqual(removeGap(gaps, 100), [gaps[1]])
  assert.deepEqual(removeGap(gaps, 200), gaps)
  assert.equal(turnBetween(350, 10), 20)
  assert.equal(turnBetween(10, 350), -20)
})

test('draws the visible part of a circle and a triangle', () => {
  assert.equal(outline(10, [{ from: 0, to: 90 }]), 'M10 0A10 10 0 1 1 0 -10')
  assert.equal(outline(10, [{ from: 0, to: 90 }], false), 'M0 -10A10 10 0 0 1 10 0')
  assert.equal(
    outline(10, [
      { from: 350, to: 10 },
      { from: 90, to: 180 },
    ]).match(/M/g).length,
    2,
  )
  const corners = triangle(3, 25)
  for (let angle = 0; angle < 360; angle += 5) {
    const p = edgePoint(corners, angle)
    assert.ok(Math.abs(turnBetween(angleTo({ x: 0, y: 0 }, p), angle)) < 1e-6)
    const reach = Math.hypot(p.x, p.y)
    assert.ok(reach > 1.8 && reach < 3.8, String(reach))
  }
  // The gap is on one side, so all three corners are still drawn.
  const side = angleTo({ x: 0, y: 0 }, corners[0]) + 60
  const gap = addGap([], side - 10, 20)
  assert.equal(outline(corners, gap).split(/[ML]/).length - 1, 5)
  assert.equal(outline(corners, gap, false).split(/[ML]/).length - 1, 2)
})

const map = { width: 1000, height: 1000, units: 5, scale: 10000 }
const gaps = [{ from: 350, to: 10 }]
const start = { type: 'start', x: 100, y: 100, gaps }
const a = { type: 'control', code: 31, x: 300, y: 100, gaps }
const b = { type: 'control', code: 32, x: 500, y: 100 }
const project = {
  active: 0,
  courses: [
    { name: 'Red', pace: 8, points: [start, a, b, a] },
    { name: 'Blue', pace: 8, points: [a, b] },
  ],
}

test('checks and keeps gaps in a saved project', () => {
  assert.deepEqual(readProject(JSON.parse(JSON.stringify(project)), map), project)
  for (const bad of [
    'x',
    {},
    [null],
    [{ from: 1 }],
    [{ from: 5, to: 5 }],
    [{ from: 0, to: 360 }],
    [{ from: -5, to: 5 }],
    [{ from: 1.5, to: 5 }],
    [{ from: 0, to: 350 }],
  ]) {
    assert.ok(!validGaps(bad), JSON.stringify(bad))
    const course = { name: 'Bad', pace: 8, points: [{ ...a, gaps: bad }] }
    assert.throws(() => readProject({ active: 0, courses: [course] }, map))
  }
})

test('shares gaps between visits and courses until the control moves', () => {
  const next = [{ from: 40, to: 70 }]
  const cut = changeSite(project, 31, { gaps: next })
  const all = (p) => p.courses.flatMap((c) => c.points).filter((q) => q.type === 'control')
  assert.deepEqual(
    all(cut).map((p) => p.gaps),
    [next, undefined, next, next, undefined],
  )
  assert.deepEqual(overview(cut.courses).points.find((p) => p.code === 31).gaps, next)
  assert.deepEqual(changeSite(cut, 31, { code: 77 }).courses[1].points[0].gaps, next)
  const moved = changeSite(cut, 31, { ...a, gaps: next, x: 310 })
  assert.ok(all(moved).every((p) => !('gaps' in p)))
  assert.deepEqual(a.gaps, gaps)
  // A control that is no longer used takes its gaps with it.
  const gone = removeVisit(removeVisit({ ...project, courses: [project.courses[0]] }, 3), 1)
  const again = place(gone.courses[0].points, 'control', { x: 10, y: 10 })
  assert.equal(again.at(-1).code, 31)
  assert.equal(again.at(-1).gaps, undefined)
  assert.equal(place([start, a], 'start', { x: 5, y: 5 })[0].gaps, undefined)
})
