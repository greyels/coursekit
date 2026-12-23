import { test } from 'node:test'
import assert from 'node:assert/strict'
import { place, legs, nearestLeg, iofXml, validCourse, emptyCourse, total } from '../src/course.js'

const map = {
  name: 'A & B',
  units: 100,
  scale: 7500,
  left: -2000,
  top: 14000,
  width: 30000,
  height: 25000,
}
const start = place([], 'start', { x: 1000, y: 1000 })
const finish = place(start, 'finish', { x: 7000, y: 9000 })
const route = place(finish, 'control', { x: 4000, y: 5000 })
const course = { ...emptyCourse('<Test>'), points: route }

test('places controls before the finish and replaces endpoints', () => {
  assert.deepEqual(
    route.map((p) => p.type),
    ['start', 'control', 'finish'],
  )
  assert.equal(route[1].code, 31)
  assert.equal(place(route, 'start', { x: 2, y: 4 }).length, 3)
  assert.equal(place(route, 'finish', { x: 2, y: 4 }).at(-1).x, 2)
  assert.equal(place(route, 'control', { x: 2, y: 4 }, 0)[1].code, 32)
  assert.equal(route.length, 3)
})
test('converts hundredths of a millimeter to straight-line meters', () => {
  assert.deepEqual(legs(route, map), [0, 375, 375])
  assert.equal(total(legs(route, { ...map, scale: 10000 })), 1000)
  assert.equal(total(legs([], map)), 0)
})
test('rejects conflicting codes, invalid points and wrong order', () => {
  assert.ok(validCourse(course, map))
  for (const p of [
    null,
    { ...route[1], x: 1200 },
    route[0],
    { type: 'control', code: 32, x: 1, y: Infinity },
    { type: 'control', code: 32, x: -1, y: 2 },
  ]) {
    assert.ok(!validCourse({ ...course, points: [...route.slice(0, 2), p] }, map))
  }
})
test('exports escaped XML, map positions and distances', () => {
  const text = iofXml(course, map)
  for (const s of [
    'A &amp; B',
    '&lt;Test&gt;',
    '<Length>750</Length>',
    '<LegLength>375</LegLength>',
    '<MapPosition x="-10.00" y="-130.00" unit="mm"/>',
    '<MapPosition x="20.00" y="-90.00" unit="mm"/>',
  ])
    assert.ok(text.includes(s), s)
})

test('finds the leg under a position and keeps clear of the markers', () => {
  const points = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 110, y: 100 },
  ]
  assert.deepEqual(nearestLeg(points, { x: 40, y: 5 }, 8, 10), { x: 40, y: 0, after: 0 })
  assert.deepEqual(nearestLeg(points, { x: 97, y: 50 }, 8, 10), { x: 100, y: 50, after: 1 })
  assert.equal(nearestLeg(points, { x: 40, y: 9 }, 8, 10), null)
  assert.equal(nearestLeg(points, { x: 1, y: 0 }, 8, 10), null)
  assert.equal(nearestLeg(points, { x: 105, y: 100 }, 8, 10), null)
  assert.equal(nearestLeg([], { x: 0, y: 0 }, 8, 10), null)
})
