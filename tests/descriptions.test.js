import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  symbolColumns,
  validSymbols,
  validInstructions,
  finishRoutes,
  instructions,
} from '../src/descriptions.js'
import { routePaths } from '../src/symbolPaths.js'

test('each picker option and route has a vector pictogram', () => {
  const counts = { C: 11, D: 73, E: 84, F: 3, G: 70, H: 3 }
  for (const [key, count] of Object.entries(counts)) {
    const options = Object.entries(symbolColumns[key][1])
    assert.equal(options.length, count)
    for (const [id, [label, ...paths]] of options) {
      assert.ok(validSymbols({ [key]: id }), id)
      assert.ok(
        label && paths.length && paths.every(([width, d]) => width >= 0 && d.startsWith('M')),
        id,
      )
    }
  }
  for (const type of [...Object.keys(finishRoutes), ...Object.keys(instructions), 'startDistance'])
    assert.ok(routePaths[type].length, type)
})

test('accepts saved symbols and validates measurements and route distances', () => {
  for (const id of ['path', 'ride', 'trench', 'boundary']) assert.ok(validSymbols({ D: id }))
  for (const id of ['height:2.5', 'size:2:3', 'slope:1,5:4', 'pair:2:3'])
    assert.ok(validSymbols({ F: id }))
  for (const id of ['height:-1', 'size:0:', 'slope:1', 'pair:3:x'])
    assert.ok(!validSymbols({ F: id }))
  assert.ok(validInstructions({ 1: { type: 'between', metres: '100' }, 2: { type: 'flip' } }))
  for (const entry of [
    { type: 'between' },
    { type: 'away', metres: '-5' },
    { type: 'flip', metres: {} },
    { type: 'constructor' },
  ])
    assert.ok(!validInstructions({ 1: entry }))
})
