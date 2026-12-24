import { test } from 'node:test'
import assert from 'node:assert/strict'
import { limitOffset, maxNumberOffset, placeLabels, validNumbers } from '../src/labels.js'
import { validAppearance } from '../src/appearance.js'
import { cropWarning, printPlan } from '../src/print.js'
import { changeSite, readProject, removeCourse, removeVisit } from '../src/project.js'

const control = (code, x, y) => ({ type: 'control', code, x, y })
const sizes = { radius: 3, numberSize: 4.35 }
const map = { width: 40000, height: 40000, units: 100, scale: 10000, name: 'Test' }

test('accepts only number positions close to a control', () => {
  for (const good of [undefined, {}, { 31: { x: 0, y: 0 } }, { 9999: { x: -9, y: 12 } }])
    assert.ok(validNumbers(good), JSON.stringify(good))
  for (const bad of [
    [],
    'x',
    { 0: { x: 1, y: 1 } },
    { a: { x: 1, y: 1 } },
    { 31: null },
    { 31: { x: 1 } },
    { 31: { x: '1', y: 1 } },
    { 31: { x: NaN, y: 1 } },
    { 31: { x: maxNumberOffset, y: 5 } },
  ])
    assert.ok(!validNumbers(bad), JSON.stringify(bad))
  assert.ok(!validAppearance({ numbers: { 31: { x: 500, y: 0 } } }))
  for (const far of [
    { x: 300, y: -400 },
    { x: 10.606, y: 10.606 },
    { x: -1.23456, y: 0 },
  ])
    assert.ok(validNumbers({ 31: limitOffset(far) }))
  assert.deepEqual(limitOffset({ x: 300, y: -400 }), { x: 9, y: -12 })
})

test('scales a moved number with the drawing and shares it between visits', () => {
  const points = [control(31, 100, 100), control(32, 300, 100), control(31, 100, 100)]
  const [label, other] = placeLabels(points, {
    radius: 6,
    numberSize: 8.7,
    unit: 2,
    offsets: { 31: { x: 5, y: -4 } },
  })
  assert.equal(label.number, '1/3')
  assert.deepEqual([label.dx, label.dy], [10, -8])
  assert.ok(label.manual && !other.manual)
})

test('automatic numbers keep clear of a number moved by hand', () => {
  const points = [control(31, 50, 50), control(32, 80, 50)]
  for (const mode of [{ overview: true }, { printing: true }, {}]) {
    const free = placeLabels(points, { ...sizes, ...mode })
    const at = { x: points[1].x + free[1].dx, y: points[1].y + free[1].dy }
    // Put the first number exactly where the second one would be.
    const offsets = { 31: { x: at.x - points[0].x, y: at.y - points[0].y } }
    const [first, second] = placeLabels(points, { ...sizes, ...mode, offsets })
    const gapX = Math.abs(points[1].x + second.dx - points[0].x - first.dx)
    const gapY = Math.abs(points[1].y + second.dy - points[0].y - first.dy)
    assert.ok(
      gapX >= first.halfWidth + second.halfWidth || gapY >= 1.5 * first.radius,
      JSON.stringify(mode),
    )
  }
})

const start = { type: 'start', x: 18000, y: 20000 }
const a = control(31, 20000, 20000)
const b = control(32, 22000, 21000)
const numbers = { 31: { x: 6, y: 2 }, 32: { x: -6, y: 1 } }
const red = { name: 'Red', pace: 8, points: [start, a, b, a], appearance: { numbers } }
const blue = { name: 'Blue', pace: 8, points: [start, b] }
const project = { active: 0, courses: [red, blue], overviewAppearance: { numbers } }

test('number positions follow the control and are saved for each course', () => {
  const read = readProject(JSON.parse(JSON.stringify(project)), map)
  assert.deepEqual(read, project)
  assert.equal(read.courses[1].appearance, undefined)
  assert.throws(() =>
    readProject({ active: 0, courses: [{ ...red, appearance: { numbers: { 31: 5 } } }] }, map),
  )
  const moved = changeSite(project, 31, { x: 21000 })
  assert.deepEqual(moved.courses[0].appearance.numbers, numbers)
  const renamed = changeSite(project, 31, { code: 77 })
  const expected = { 32: numbers[32], 77: numbers[31] }
  assert.deepEqual(renamed.courses[0].appearance.numbers, expected)
  assert.deepEqual(renamed.overviewAppearance.numbers, expected)
  assert.deepEqual(red.appearance.numbers, numbers)
})

test('deleting the last visit or course forgets the number position', () => {
  const once = removeVisit(project, 3)
  assert.deepEqual(once.courses[0].appearance.numbers, numbers)
  const never = removeVisit(once, 1)
  assert.deepEqual(never.courses[0].appearance.numbers, { 32: numbers[32] })
  assert.deepEqual(never.overviewAppearance.numbers, { 32: numbers[32] })
  // Control 32 stays on the blue course.
  const shared = removeVisit(project, 2)
  assert.deepEqual(shared.courses[0].appearance.numbers, { 31: numbers[31] })
  assert.deepEqual(shared.overviewAppearance.numbers, numbers)
  assert.deepEqual(removeCourse(project).overviewAppearance.numbers, { 32: numbers[32] })
})

test('warns when a moved number leaves the page or lies under the legend', () => {
  const warning = (offset, corner = 'bottom-left') =>
    cropWarning(
      printPlan(
        map,
        {
          ...red,
          appearance: { numbers: { 32: offset }, legend: { corner } },
        },
        // Control 32 is 14 mm from the right edge of the frame, at mid height.
        { cx: 22000 - 8400, cy: 21000, scale: 10000, dir: 'portrait' },
      ),
    )
  assert.equal(warning({ x: -9, y: 0 }), '')
  assert.match(warning({ x: 14, y: 0 }), /cut off/)
  // Put the control beside the legend, and its number on the middle of the legend.
  const plan = printPlan(map, { ...blue, appearance: { legend: { corner: 'top-left' } } })
  const { x, y, width, height } = plan.legend
  const beside = x + width / 2 + 14
  const page = (offset) => ({
    ...plan,
    x: b.x - beside * plan.units,
    y: b.y - (y + height / 2) * plan.units,
    legend: { ...plan.legend, markers: 0, legs: 0 },
    course: { ...blue, points: [b], appearance: { numbers: { 32: offset } } },
  })
  assert.match(cropWarning(page({ x: -14, y: 0 })), /legend may cover a control number/)
  assert.doesNotMatch(cropWarning(page({ x: 14, y: 0 })), /control number/)
})
