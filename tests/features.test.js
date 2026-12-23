import { test } from 'node:test'
import assert from 'node:assert/strict'
import TdPoly from 'ocad2geojson/src/ocad-reader/td-poly.js'
import { automaticSymbols, feature, ocadFeatures } from '../src/features.js'
import { legendEntries, legendLayout } from '../src/appearance.js'
import { changeSite, overview, removeVisit, singleCourse } from '../src/project.js'

const origin = { x: 0, y: 0 }
const path = feature('path', [
  [-500, 0],
  [500, 0],
])
const suggest = (...features) => automaticSymbols({ features, units: 100 }, origin)

test('matches visible OCAD points in local map coordinates and ignores hidden objects', () => {
  const symbols = [417000, 111000, 999000].map((symNum) => ({
    symNum,
    isHidden: () => symNum === 111000,
  }))
  const objects = symbols.map(({ symNum }) => ({
    sym: symNum,
    objType: 1,
    coordinates: [TdPoly.fromCoords(50, 600)],
  }))
  const features = ocadFeatures({ symbols, objects }, -200, 1000)
  assert.equal(features.length, 1)
  assert.deepEqual(automaticSymbols({ features, units: 100 }, { x: 250, y: 400 }), { D: 'tree' })
  assert.equal(automaticSymbols({ features, units: 100 }, origin), undefined)
})

test('matches a curved stream on its actual curve, away from both handles', () => {
  const coordinates = [
    new TdPoly(0, 0, 0, 0),
    new TdPoly(0, 1000, 1, 0),
    new TdPoly(1000, 1000, 2, 0),
    new TdPoly(1000, 0, 0, 0),
  ]
  const file = {
    symbols: [{ symNum: 305000, isHidden: () => false }],
    objects: [{ sym: 305000, objType: 2, coordinates }],
  }
  const map = { features: ocadFeatures(file, 0, 1000), units: 100 }
  assert.deepEqual(automaticSymbols(map, { x: 500, y: 250 }), { D: 'stream' })
  assert.equal(automaticSymbols(map, origin), undefined)
})

test('recognizes crossings and junctions independent of path segmentation', () => {
  const half = feature('path', [
    [0, 0],
    [0, 450],
  ])
  assert.deepEqual(suggest(path, half), { D: 'path', E: 'path', F: 'junction' })
  assert.deepEqual(
    suggest(
      path,
      half,
      feature('path', [
        [0, -300],
        [0, 0],
      ]),
    ),
    { D: 'path', E: 'path', F: 'crossing' },
  )
  assert.deepEqual(
    suggest(
      path,
      feature('stream', [
        [0, -300],
        [0, 300],
      ]),
    ),
    { D: 'path', E: 'stream', F: 'crossing' },
  )
  assert.deepEqual(suggest(path, path), { D: 'path' })
  assert.deepEqual(suggest(path, feature('knoll', [[0, 10]])), { D: 'knoll' })
  assert.deepEqual(
    suggest(
      feature('trench', [
        [500, 0],
        [0, 0],
      ]),
    ),
    { D: 'trench', G: 'end6' },
  )
  assert.equal(suggest(feature('tree', [[500, 0]])), undefined)
})

test('automatic rows follow moves and respect manual overrides, even a cleared row', () => {
  const map = { features: [path, feature('tree', [[500, 600]])], units: 100, scale: 7500 }
  const start = { type: 'start', x: 200, y: 0 }
  const point = { type: 'control', code: 31, x: 100, y: 0 }
  const course = { name: 'Sprint', points: [start, point] }
  const frame = { w: 200, h: 240 }
  assert.deepEqual(
    legendLayout(map, course, frame, []).entries.map((row) => row.symbols),
    [{ D: 'path' }, { D: 'path' }],
  )
  const next = { ...point, x: 500, y: 600 }
  const moved = changeSite(singleCourse(course), 31, next).courses[0]
  assert.deepEqual(legendEntries(moved, map)[0].symbols, { D: 'tree' })
  assert.deepEqual(legendEntries(overview([moved]), map)[0].symbols, { D: 'tree' })
  for (const symbols of [{ D: 'hill' }, {}]) {
    const appearance = { legend: { entries: { 31: { symbols } } } }
    const saved = changeSite(singleCourse({ ...course, appearance }), 31, next)
    assert.deepEqual(legendEntries(saved.courses[0], map)[0].symbols, symbols)
  }
})

test('keeps edits on repeated visits and releases them when the code is freed', () => {
  const point = { type: 'control', code: 31, x: 100, y: 0 }
  const appearance = { legend: { entries: { 31: { symbols: { D: 'tree' } } } } }
  const project = {
    ...singleCourse({ points: [point, point], appearance }),
    overviewAppearance: appearance,
  }
  const once = removeVisit(project, 0)
  assert.deepEqual(once.courses[0].appearance, appearance)
  const removed = removeVisit(once, 0)
  assert.equal(removed.courses[0].appearance.legend.entries[31], undefined)
  assert.equal(removed.overviewAppearance.legend.entries[31], undefined)
  assert.equal(project.courses[0].appearance.legend.entries[31].symbols.D, 'tree')
})
