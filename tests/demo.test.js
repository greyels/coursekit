import test from 'node:test'
import assert from 'node:assert/strict'
import { demoMap, demoCourse } from '../src/demo.js'
import { restored } from '../src/io.js'
import { legendEntries } from '../src/appearance.js'

const store = {}
globalThis.localStorage = { getItem: (key) => store[key] ?? null }
const map = demoMap()
const save = (extra) => {
  const course = { ...demoCourse, name: 'Edited', points: demoCourse.points.slice(0, 2) }
  store['coursekit:demo'] = JSON.stringify({ courses: [course], active: 0, scale: 10000, ...extra })
}

test('the demo fingerprint is stable and follows the demo', () => {
  assert.match(map.fingerprint, /^[0-9a-z]+$/)
  assert.equal(demoMap().fingerprint, map.fingerprint)
})

test('a saved demo is kept only while the demo is unchanged', () => {
  save({ fingerprint: map.fingerprint })
  assert.equal(restored(map).courses[0].name, 'Edited')
  save({ fingerprint: 'older' })
  assert.equal(restored(map).courses[0].name, demoCourse.name)
  save({})
  assert.equal(restored(map).courses[0].points.length, demoCourse.points.length)
})

test('saved projects of other maps need no fingerprint', () => {
  store['coursekit:other'] = store['coursekit:demo']
  const other = { key: 'other', features: [], width: 1800, height: 2160, scale: 10000, units: 5 }
  assert.equal(restored(other).courses[0].points.length, 2)
})

test('the demo describes control 34 as a stream bend', () => {
  delete store['coursekit:demo']
  const entry = legendEntries(restored(map).courses[0], map).find((e) => e.code === 34)
  assert.deepEqual(entry.symbols, { D: 'stream', F: 'bend' })
})

test('no cliff faces into the closed hollow north-west of Högåsen', () => {
  const cliffs = map.features.filter((f) => f.kind === 'cliff')
  assert.ok(cliffs.length > 30)
  const here = cliffs.filter(({ coords: [[x, y]] }) => x > 260 && x < 660 && y > 560 && y < 780)
  assert.deepEqual(here, [])
})
