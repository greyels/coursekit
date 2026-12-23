import { ocadFeatures } from './features.js'
import readOcad from 'ocad2geojson/src/ocad-reader/index.js'
import { ocadToSvg } from 'ocad2geojson/src/ocad-to-svg.js'
import { Buffer } from 'buffer'

// The worker has no DOM. Serialize only the elements produced by the renderer.
// The main page always displays the result as an isolated image.
function escapeXml(s) {
  return String(s)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
class Element {
  constructor(tag) {
    this.tag = tag
    this.attrs = {}
    this.children = []
  }
  setAttribute(k, v) {
    this.attrs[k] = v
  }
  setAttributeNS(ns, k, v) {
    this.setAttribute(k, v)
  }
  appendChild(child) {
    this.children.push(child)
  }
  toString() {
    if (this.id) this.attrs.id = this.id
    const attrs = Object.entries(this.attrs)
      .map(([k, v]) => ` ${k}="${escapeXml(v)}"`)
      .join('')
    return `<${this.tag}${attrs}>${this.children.join('')}</${this.tag}>`
  }
}
const document = { createElementNS: (_, tag) => new Element(tag), createTextNode: escapeXml }

function validate(buffer) {
  if (buffer.length < 60 || buffer.readUInt16LE(0) !== 0x0cad)
    throw Error('This file has no valid OCAD header. Choose an .ocd map.')
  const version = buffer.readUInt16LE(4)
  if (![10, 11, 12, 2018].includes(version))
    throw Error(`OCAD ${version} is unsupported. Save a copy as OCAD 12 and try again.`)
  for (const [offset, size] of [
    [8, 1028],
    [12, 10244],
    [32, 4100],
  ]) {
    const seen = new Set()
    let pos = buffer.readUInt32LE(offset)
    while (pos) {
      if (pos + size > buffer.length || seen.has(pos))
        throw Error('The OCAD index is incomplete or damaged.')
      seen.add(pos)
      pos = buffer.readUInt32LE(pos)
    }
  }
}

self.onmessage = async ({ data }) => {
  try {
    const bytes = Buffer.from(data)
    validate(bytes)
    const file = await readOcad(bytes, { quietWarnings: true })
    const [left, bottom, right, top] = file.getBounds()
    if (!(right > left && top > bottom))
      throw Error('No map objects found. Open the original base map.')
    const svg = ocadToSvg(file, { document })
    if (!svg.children[1]?.children.length) throw Error('No visible map symbols found.')
    const width = right - left,
      height = top - bottom
    svg.setAttribute('width', width)
    svg.setAttribute('height', height)
    self.postMessage({
      svg: String(svg),
      features: ocadFeatures(file, left, top),
      width,
      height,
      left,
      top,
      scale: file.getCrs().scale,
      units: 100,
      warnings: file.warnings.length,
      version: file.header.version,
    })
  } catch (e) {
    self.postMessage({ error: e.message || 'This map could not be read.' })
  }
}
