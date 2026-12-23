import { groups } from './symbolPaths.js'

const features = [
  'Landforms',
  'Rock and boulders',
  'Water and marsh',
  'Vegetation',
  'Built features',
  'Special items',
]

// Earlier projects stored these IDs for the corresponding printed shapes.
const aliases = { path: 'road', ride: 'track', trench: 'smallGully', boundary: 'narrowMarsh' }

export function canonicalSymbol(id) {
  return Object.hasOwn(aliases, id) ? aliases[id] : id
}

function column(label, categories) {
  return [label, Object.assign({}, ...categories.map((name) => groups[name])), categories]
}
export const symbolColumns = {
  C: column('Which feature', ['Which feature']),
  D: column('Feature', features),
  E: column('Appearance or second feature', ['Appearance', ...features]),
  F: column('Dimensions or combination', ['Combination or bend']),
  G: column('Flag location', [
    'Position',
    'Side',
    'Edge',
    'Part',
    'Inside corner',
    'Outside corner',
    'Tip',
    'End',
    'Foot',
  ]),
  H: column('Other information', ['Other information']),
}

export const measurementTypes = {
  height: 'Height or depth',
  size: 'Width × length',
  slope: 'Height on slope',
  pair: 'Two feature heights',
}
export function measurement(id) {
  if (typeof id !== 'string') return
  const parts = id.split(':')
  const type = parts.shift()
  if (!Object.hasOwn(measurementTypes, type) || parts.length !== (type === 'height' ? 1 : 2)) return
  if (!parts.every((value) => /^\d{1,3}([.,]\d{1,2})?$/.test(value))) return
  return { type, values: parts, label: measurementTypes[type] + ' ' + parts.join(' × ') + ' m' }
}

export function validSymbols(symbols) {
  return (
    symbols === undefined ||
    (symbols !== null &&
      typeof symbols === 'object' &&
      !Array.isArray(symbols) &&
      Object.entries(symbols).every(
        ([column, id]) =>
          Object.hasOwn(symbolColumns, column) &&
          typeof id === 'string' &&
          (Object.hasOwn(symbolColumns[column][1], canonicalSymbol(id)) ||
            (column === 'F' && !!measurement(id))),
      ))
  )
}

export const finishRoutes = {
  plain: 'Navigate to finish',
  taped: 'Follow tapes to finish',
  funnel: 'Navigate to finish funnel',
}
export const instructions = {
  away: 'Taped route from control',
  between: 'Taped route to next control',
  mandatoryCrossing: 'Mandatory crossing',
  passage: 'Mandatory passage',
  exchange: 'Map exchange',
  flip: 'Map flip',
}
export const needsDistance = (type) => ['away', 'between', 'exchange'].includes(type)
export const validMetres = (value) => typeof value === 'string' && /^[1-9]\d{0,4}$/.test(value)

export function validInstructions(value) {
  return (
    value === undefined ||
    (value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.entries(value).every(
        ([visit, entry]) =>
          /^[1-9]\d{0,3}$/.test(visit) &&
          entry &&
          typeof entry.type === 'string' &&
          Object.hasOwn(instructions, entry.type) &&
          (needsDistance(entry.type) ? validMetres(entry.metres) : entry.metres === undefined),
      ))
  )
}
