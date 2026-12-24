import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import {
  Crop,
  MousePointer2,
  Hand,
  Plus,
  Minus,
  Maximize,
  Layers,
  Check,
  X,
  Scan,
  Undo2,
} from 'lucide-react'
import { clamp, distance, meterFactor, nearestLeg, place } from './course.js'
import { symbolSizes, legendLayout } from './appearance.js'
import { limitOffset, placeLabels } from './labels.js'
import {
  addGap,
  angleTo,
  direction,
  edgePoint,
  moveEdge,
  outline,
  removeGap,
  sweep,
  triangle,
  turnBetween,
} from './gaps.js'
import { LegendDialog, LegendGraphic } from './Legend.jsx'
import { printPlan, localCourse } from './print.js'
import { download } from './io.js'

export const purple = '#ac169f'
// Simulated overprint. The first three passes turn the map under the ink into black
// for dark details and white for all other colors. The last pass adds the purple.
// Purple keeps its color on green, yellow or blue, which a plain multiply would not do.
// A program without blend modes draws only the last pass visibly: solid purple.
export const inkPasses = [
  { blend: 'saturation', ink: '#ffffff' },
  { blend: 'color-burn', ink: '#bfbfbf' },
  { blend: 'color-dodge', ink: '#b6b6b6' },
  { blend: 'multiply', ink: purple },
]
export function SymbolIcon({ type, number }) {
  return (
    <span className="symbol">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        {type === 'start' ? (
          <path d="M12 2.8 22 20H2Z" strokeLinejoin="round" />
        ) : (
          <>
            <circle cx="12" cy="12" r="9.5" />
            {type === 'finish' && <circle cx="12" cy="12" r="6" />}
          </>
        )}
      </svg>
      {number && <b>{number}</b>}
    </span>
  )
}

const symbolSize = (p, r) => (p.type === 'control' ? r : r * 1.25)
const startTurn = (p, next) =>
  next ? (Math.atan2(next.y - p.y, next.x - p.x) * 180) / Math.PI : -90

export function Overlay({
  points,
  radius: r,
  numberSize = r * 1.45,
  unit = 1,
  offsets,
  selected,
  numbers = true,
  preview,
  printing = false,
  overview = false,
  pass,
}) {
  const size = (p) => symbolSize(p, r)
  const ring = (r, gaps) => (gaps?.length ? <path d={outline(r, gaps)} /> : <circle r={r} />)
  const lines = overview
    ? []
    : points.slice(1).map((b, j) => {
        const a = points[j],
          d = distance(a, b)
        if (d <= size(a) + size(b)) return null
        const ux = (b.x - a.x) / d,
          uy = (b.y - a.y) / d
        return (
          <line
            key={j}
            x1={a.x + ux * size(a)}
            y1={a.y + uy * size(a)}
            x2={b.x - ux * size(b)}
            y2={b.y - uy * size(b)}
          />
        )
      })
  const labels = new Map(
    placeLabels(points, { radius: r, numberSize, unit, offsets, overview, printing }).map(
      (label) => [label.index, label],
    ),
  )
  const symbols = points.map((p, i) => {
    const turn = startTurn(p, overview ? null : points[i + 1])
    const label = labels.get(i)
    // A repeated visit is part of the first marker.
    return p.type === 'control' && !label ? null : { p, i, turn, label }
  })
  // Only the last pass takes part in pointer events.
  const marker = (symbol, last) => {
    if (!symbol) return null
    const { p, i, turn } = symbol
    return (
      <g key={i} transform={`translate(${p.x} ${p.y})`} data-point={last ? i : undefined}>
        {p.type === 'start' && p.gaps?.length ? (
          <path d={outline(triangle(r, turn), p.gaps)} />
        ) : p.type === 'start' ? (
          <polygon
            points={`${1.25 * r},0 ${-0.625 * r},${-1.08 * r} ${-0.625 * r},${1.08 * r}`}
            transform={`rotate(${turn})`}
          />
        ) : (
          ring(size(p), p.gaps)
        )}
        {p.type === 'finish' && ring(r * 0.89, p.gaps)}
        {last && !printing && <circle r={size(p) + 4} fill="transparent" stroke="none" />}
      </g>
    )
  }
  // Numbers must stay readable on black objects. They are solid and lie on top.
  const number = ({ p, i, label }) => (
    <g key={i} transform={`translate(${p.x + label.dx} ${p.y + label.dy})`} data-label={i}>
      {!printing && (
        <rect
          x={-label.halfWidth - 3}
          y={-label.radius * 0.75 - 3}
          width={2 * label.halfWidth + 6}
          height={label.radius * 1.5 + 6}
          fill="transparent"
          stroke="none"
        />
      )}
      <text
        y={label.radius * 0.43}
        fontFamily="Arial, sans-serif"
        fontSize={label.size}
        fontWeight="bold"
        textAnchor="middle"
        fill={purple}
        stroke="white"
        strokeWidth={label.radius * 0.22}
        paintOrder="stroke"
        textLength={label.number.length > 5 ? 4.1 * label.radius : undefined}
        lengthAdjust="spacingAndGlyphs"
      >
        {label.number}
      </text>
    </g>
  )
  const highlight = symbols.find(
    (s) => s && (s.i === selected || s.label?.indices.includes(selected)),
  )
  return (
    <g fill="none" strokeWidth={r * 0.17} strokeLinejoin="round">
      {highlight && (
        <circle
          cx={highlight.p.x}
          cy={highlight.p.y}
          r={size(highlight.p) + 5}
          stroke="#fb692d"
          strokeWidth="2"
          strokeDasharray="4 3"
          fill="#ffffff38"
          pointerEvents="none"
        />
      )}
      {(pass === 'numbers' ? [] : pass ? [pass] : inkPasses).map((layer) => {
        const last = layer.blend === 'multiply'
        return (
          <g
            key={layer.blend}
            stroke={layer.ink}
            style={pass ? undefined : { mixBlendMode: layer.blend }}
            pointerEvents={last ? undefined : 'none'}
            data-pass={layer.blend}
          >
            {lines}
            {symbols.map((symbol) => marker(symbol, last))}
          </g>
        )
      })}
      {numbers && (!pass || pass === 'numbers') && symbols.filter((s) => s?.label).map(number)}
      {preview && (
        <g
          className={preview.after == null ? undefined : 'insertPoint'}
          transform={`translate(${preview.x} ${preview.y})`}
          stroke={purple}
          pointerEvents="none"
        >
          <circle
            r={r}
            strokeDasharray="4 3"
            fill={preview.after == null ? 'none' : '#ffffffd9'}
            opacity={preview.after == null ? '.8' : undefined}
          />
          {preview.after != null && <path d={`M${-r / 2} 0H${r / 2}M0 ${-r / 2}V${r / 2}`} />}
        </g>
      )}
    </g>
  )
}

// Handles for the gaps of one symbol. Drag along the symbol to add a gap.
function CutTool({ point, radius, turn }) {
  const { type, gaps = [] } = point
  const shape = type === 'start' ? triangle(radius, turn) : symbolSize(point, radius)
  const at = (angle) => {
    if (type === 'start') return edgePoint(shape, angle)
    const { x, y } = direction(angle)
    return { x: x * shape, y: y * shape }
  }
  return (
    <g className="cutTool" transform={`translate(${point.x} ${point.y})`} fill="none">
      <path
        d={outline(shape, gaps, false)}
        stroke="#fb692d"
        strokeWidth="1.5"
        strokeDasharray="2 3"
      />
      <g data-cut="ring" stroke="transparent" strokeWidth="24" pointerEvents="stroke">
        {type === 'start' ? (
          <polygon points={shape.map((p) => p.x + ',' + p.y).join(' ')} />
        ) : (
          <circle r={shape} />
        )}
      </g>
      {gaps.flatMap((gap, i) =>
        ['from', 'to'].map((edge) => {
          const { x, y } = at(gap[edge])
          return (
            <g key={edge + i} data-cut={edge + ':' + i} transform={`translate(${x} ${y})`}>
              <circle r="11" fill="transparent" />
              <circle r="5" fill="white" stroke="#fb692d" strokeWidth="2" />
            </g>
          )
        }),
      )}
      {gaps.map((gap, i) => {
        // A button beside the middle of the gap, outside the symbol.
        const middle = gap.from + sweep(gap) / 2
        const edge = at(middle),
          out = direction(middle)
        return (
          <g
            key={i}
            data-cut={'delete:' + i}
            transform={`translate(${edge.x + 21 * out.x} ${edge.y + 21 * out.y})`}
          >
            <title>Delete this gap</title>
            <circle r="11" fill="transparent" />
            <circle r="7.5" fill="white" stroke="#fb692d" strokeWidth="1.5" />
            <path d="M-2.6 -2.6L2.6 2.6M2.6 -2.6L-2.6 2.6" stroke="#d84612" strokeWidth="1.7" />
          </g>
        )
      })}
    </g>
  )
}

function svgMarkup(element) {
  const host = document.createElement('div')
  const root = createRoot(host)
  flushSync(() => root.render(element))
  const svg = host.innerHTML
  root.unmount()
  return svg
}

function courseSvg(map, children) {
  return svgMarkup(
    <svg
      width={map.width}
      height={map.height}
      viewBox={`0 0 ${map.width} ${map.height}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      {children}
    </svg>,
  )
}

function courseInk(map, course, pass) {
  const { radius, numberSize } = symbolSizes(course)
  return (
    <Overlay
      points={course.points}
      radius={map.units * radius}
      numberSize={map.units * numberSize}
      unit={map.units}
      offsets={course.appearance?.numbers}
      printing
      overview={course.overview}
      pass={pass}
    />
  )
}

const legendInk = (map, legend) => (
  <g transform={`scale(${map.units})`}>
    <LegendGraphic legend={legend} />
  </g>
)

function courseLayer(map, course, legend) {
  return courseSvg(
    map,
    <>
      {courseInk(map, course)}
      {legendInk(map, legend)}
    </>,
  )
}

// An SVG image cannot blend with the canvas below it. A canvas needs one image for
// each pass, drawn with the blend mode of that pass. Numbers and legend stay solid.
export function canvasLayers(map, course, legend) {
  return [
    ...inkPasses.map((pass) => ({
      blend: pass.blend,
      svg: courseSvg(map, courseInk(map, course, pass)),
    })),
    {
      blend: 'source-over',
      svg: courseSvg(
        map,
        <>
          {courseInk(map, course, 'numbers')}
          {legendInk(map, legend)}
        </>,
      ),
    },
  ]
}

// The SVG, PNG and PDF use the same source rectangle and symbol size.
function mapGraphic(map, course) {
  if (!course.printArea) {
    const frame = { w: map.width / map.units, h: map.height / map.units }
    const points = course.points.map((p) => ({ x: p.x / map.units, y: p.y / map.units }))
    const legend = legendLayout(map, course, frame, points)
    if (legend.overflow)
      throw Error('The legend does not fit the map. Set a print area or hide some entries.')
    return {
      width: map.width,
      height: map.height,
      units: map.units,
      svg: map.svg,
      drawing: [map, course, legend],
    }
  }
  const plan = printPlan(map, course)
  const { frame, units, x, y } = plan
  const width = frame.w * units,
    height = frame.h * units
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${frame.w}" height="${frame.h}" viewBox="${x} ${y} ${width} ${height}" overflow="hidden">${map.svg}</svg>`
  const paper = { width: frame.w, height: frame.h, units: 1 }
  return { ...paper, svg, drawing: [paper, localCourse(plan), plan.legend] }
}

export function exportVector(map, course) {
  const { width, height, units, svg, drawing } = mapGraphic(map, course)
  const result = `<svg xmlns="http://www.w3.org/2000/svg" width="${width / units}mm" height="${height / units}mm" viewBox="0 0 ${width} ${height}" overflow="hidden">
    <rect width="100%" height="100%" fill="white"/>
    ${svg}
    ${courseLayer(...drawing)}
  </svg>`
  download(result, course.name + '.svg', 'image/svg+xml')
}

export async function exportImage(map, course) {
  const graphic = mapGraphic(map, course)
  const canvas = document.createElement('canvas')
  const s = Math.min(
    6000 / Math.max(graphic.width, graphic.height),
    Math.sqrt(18000000 / (graphic.width * graphic.height)),
  )
  canvas.width = Math.max(1, Math.round(graphic.width * s))
  canvas.height = Math.max(1, Math.round(graphic.height * s))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  async function draw(svg) {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  await draw(graphic.svg)
  for (const { svg, blend } of canvasLayers(...graphic.drawing)) {
    ctx.globalCompositeOperation = blend
    await draw(svg)
  }
  const png = await new Promise((resolve) => canvas.toBlob(resolve))
  if (!png) throw Error('Image export failed.')
  download(png, course.name + '.png', 'image/png')
}

const tools = [
  ['select', 'Select', MousePointer2],
  ['pan', 'Pan', Hand],
  ['start', 'Start'],
  ['control', 'Control'],
  ['finish', 'Finish'],
]
export function MapView({
  map,
  course,
  points,
  tool,
  setTool,
  selected,
  select,
  move,
  add,
  edit,
  focus,
  viewRef,
  onArea,
  onAppearance,
  onGaps,
  undoCut,
  areaSet,
  onScale,
  available,
}) {
  const wrap = useRef(),
    drag = useRef(),
    touches = useRef(new Map())
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState(null)
  const [draft, setDraft] = useState(null)
  const [numberDraft, setNumberDraft] = useState(null)
  const [preview, setPreview] = useState(null)
  const [image, setImage] = useState('')
  const [layers, setLayers] = useState(false)
  const [numbers, setNumbers] = useState(true)
  const [opacity, setOpacity] = useState(100)
  const { w, h } = size
  const fit = Math.min(w / map.width, h / map.height)
  const initial = map.key === 'demo' ? Math.max(fit, Math.min(w / 970, h / 780)) : fit * 0.97
  // The demo course lies a little north of the map center. Keep it below the toolbar.
  const v = view || {
    x: map.width / 2,
    y: map.height / 2 - (map.key === 'demo' ? 40 : 0),
    s: initial,
  }
  useLayoutEffect(() => {
    viewRef.current = { ...v, width: w / v.s, height: h / v.s }
  }, [v, w, h])
  const offset = { x: w / 2 - v.x * v.s, y: h / 2 - v.y * v.s }
  const actual = draft || points
  const screen = (p) => ({ ...p, x: p.x * v.s + offset.x, y: p.y * v.s + offset.y })
  const local = (e) => {
    const rect = wrap.current.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  const position = (p) => ({ x: (p.x - offset.x) / v.s, y: (p.y - offset.y) / v.s })
  const inside = (p) => p.x >= 0 && p.x <= map.width && p.y >= 0 && p.y <= map.height
  const scale = meterFactor(map) / v.s
  const unit = Math.pow(10, Math.floor(Math.log10(scale * 115)))
  const scaleBar = [5, 2, 1].find((n) => n * unit <= scale * 115) * unit
  const symbols = symbolSizes(course)
  const [showLegend, setShowLegend] = useState(true)
  const [legendEdit, setLegendEdit] = useState(null)
  const legendCourse = {
    ...course,
    points: actual,
    appearance: legendEdit?.appearance ?? course.appearance,
  }
  const legendScale = w < 600 ? 2.3 : 3.15
  const legendOrigin = { x: 16, y: w < 600 ? 100 : 78 }
  const legendFrame = {
    w: (w - legendOrigin.x - 76) / legendScale,
    h: (h - legendOrigin.y - 72) / legendScale,
  }
  const legend =
    showLegend && legendFrame.w > 0 && legendFrame.h > 0
      ? legendLayout(
          map,
          legendCourse,
          legendFrame,
          actual.map(screen).map((p) => ({
            x: (p.x - legendOrigin.x) / legendScale,
            y: (p.y - legendOrigin.y) / legendScale,
          })),
        )
      : null
  const screenUnit =
    clamp(3 * map.units * v.s, map.key === 'demo' ? (w < 500 ? 12 : 16) : 9, 36) / 3
  const placing = !['select', 'pan', 'cut'].includes(tool)
  const cutting = tool === 'cut' ? points[selected] : null
  const cutPoint = cutting && actual[selected]
  function draftGaps(gaps) {
    const same = (p) => p === cutting || (cutting.code && p.code === cutting.code)
    setDraft(points.map((p) => (same(p) ? { ...p, gaps } : p)))
  }
  const labelStyle = {
    radius: screenUnit * symbols.radius,
    numberSize: screenUnit * symbols.numberSize,
    unit: screenUnit,
    overview: course.overview,
  }
  function labelOffset(points, i, offsets) {
    const label = placeLabels(points.map(screen), { ...labelStyle, offsets }).find(
      (label) => label.index === i,
    )
    return { code: label.code, x: label.dx / screenUnit, y: label.dy / screenUnit }
  }
  // A number belongs to its control. Only the number itself can also move alone.
  function pointAt(e) {
    const { point, label } = e.target.closest('[data-point], [data-label]')?.dataset ?? {}
    return Number(point ?? label ?? -1)
  }
  // With a mouse or pen, a point on a leg can take a new control.
  function legAt(e, p) {
    if (tool !== 'select' || course.overview || e.pointerType === 'touch') return null
    if (pointAt(e) >= 0) return null
    return nearestLeg(points.map(screen), p, 8, screenUnit * symbols.radius * 1.25 + 4)
  }
  function zoom(factor, center = { x: w / 2, y: h / 2 }) {
    const s = clamp(v.s * factor, fit * 0.5, fit * 128)
    const p = position(center)
    setView({ s, x: p.x + (w / 2 - center.x) / s, y: p.y + (h / 2 - center.y) / s })
    setPreview(null)
  }
  function fitCourse() {
    const x = points.map((p) => p.x),
      y = points.map((p) => p.y)
    const x1 = Math.min(...x),
      x2 = Math.max(...x),
      y1 = Math.min(...y),
      y2 = Math.max(...y)
    setView({
      x: (x1 + x2) / 2,
      y: (y1 + y2) / 2,
      s: Math.min(
        Math.max(80, w - 120) / (x2 - x1 || 1),
        Math.max(80, h - 220) / (y2 - y1 || 1),
        fit * 32,
      ),
    })
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect
      setSize({ w, h })
    })
    observer.observe(wrap.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([map.svg], { type: 'image/svg+xml' }))
    setImage(url)
    return () => URL.revokeObjectURL(url)
  }, [map.svg])
  useEffect(() => {
    if (focus?.all && points.length) fitCourse()
    else if (focus && points[focus.i]) {
      const p = points[focus.i]
      // For a close look, zoom to the largest size at which symbols follow the map scale.
      const s = focus.close ? Math.min(Math.max(v.s, 12 / map.units), fit * 128) : v.s
      setView({ s, x: p.x, y: p.y })
    }
  }, [focus])
  useEffect(() => {
    setPreview(null)
  }, [tool])
  useEffect(() => {
    const node = wrap.current
    const wheel = (e) => {
      e.preventDefault()
      zoom(Math.exp(-clamp(e.deltaY, -240, 240) * 0.002), local(e))
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  })
  function down(e) {
    if (e.button !== 0 && e.button !== 1) return
    setLayers(false)
    const p = local(e)
    touches.current.set(e.pointerId, p)
    e.currentTarget.setPointerCapture(e.pointerId)
    if (touches.current.size > 1) {
      const [a, b] = touches.current.values()
      drag.current = { pinch: distance(a, b) }
      setDraft(null)
      setNumberDraft(null)
      return
    }
    const handle = cutting && e.button === 0 ? e.target.closest('[data-cut]')?.dataset.cut : null
    if (handle) {
      const angle = angleTo(screen(cutting), p)
      drag.current = { p, handle, start: angle, last: angle, by: 0, gaps: cutting.gaps ?? [] }
      return
    }
    const i = tool === 'select' && e.button === 0 ? pointAt(e) : -1
    const site = tool === 'control' ? e.target.closest('[data-site]')?.dataset.site : null
    const activeHit = tool === 'control' ? pointAt(e) : -1
    const reuse = site
      ? available.find((q) => q.code === +site)
      : points[activeHit]?.type === 'control'
        ? points[activeHit]
        : null
    const leg = e.button === 0 ? legAt(e, p) : null
    const number =
      i >= 0 && e.target.closest('[data-label]')
        ? labelOffset(points, i, course.appearance?.numbers)
        : null
    drag.current = { p, i, v, reuse, leg, number, pan: tool === 'pan' || e.button === 1 }
    if (i >= 0) select(i)
    else if (leg) select(null)
    setPreview(null)
  }
  function motion(e) {
    const d = drag.current,
      p = local(e)
    if (!d) {
      if (placing) setPreview(e.pointerType === 'mouse' && inside(position(p)) ? p : null)
      else setPreview(legAt(e, p))
      return
    }
    if (!touches.current.has(e.pointerId)) return
    touches.current.set(e.pointerId, p)
    if ('pinch' in d) {
      const [a, b] = touches.current.values()
      if (!b) return
      const length = distance(a, b)
      if (d.pinch) zoom(length / d.pinch, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
      d.pinch = length
      return
    }
    if (!d.moved && distance(d.p, p) < 4) return
    d.moved = true
    if (d.handle?.startsWith('delete')) return
    if (d.handle) {
      // Follow the pointer around the symbol, also over north and past a half turn.
      const angle = angleTo(screen(cutting), p)
      d.by += turnBetween(d.last, angle)
      d.last = angle
      const [edge, index] = d.handle.split(':')
      d.changed =
        edge === 'ring' ? addGap(d.gaps, d.start, d.by) : moveEdge(d.gaps, +index, edge, d.by)
      draftGaps(d.changed)
      return
    }
    const dx = (p.x - d.p.x) / d.v.s,
      dy = (p.y - d.p.y) / d.v.s
    if (d.number) {
      const { code, x, y } = d.number
      const offset = { x: x + (p.x - d.p.x) / screenUnit, y: y + (p.y - d.p.y) / screenUnit }
      d.numbers = { ...course.appearance?.numbers, [code]: limitOffset(offset) }
      setNumberDraft(d.numbers)
    } else if (d.leg) {
      const at = position(p)
      d.insert = { x: clamp(at.x, 0, map.width), y: clamp(at.y, 0, map.height) }
      const pool = new Map(available.map((q) => [q.code, q]))
      setDraft(place(points, 'control', d.insert, d.leg.after, pool))
    } else if (d.i >= 0 && (!course.overview || points[d.i].type === 'control')) {
      const next = points.slice(),
        old = next[d.i]
      next[d.i] = {
        ...old,
        x: clamp(old.x + dx, 0, map.width),
        y: clamp(old.y + dy, 0, map.height),
      }
      delete next[d.i].gaps
      setDraft(next)
      d.next = next
    } else setView({ ...d.v, x: d.v.x - dx, y: d.v.y - dy })
  }
  function up(e) {
    touches.current.delete(e.pointerId)
    const d = drag.current
    if (!d || touches.current.size) return
    drag.current = null
    setDraft(null)
    setNumberDraft(null)
    if ('pinch' in d || e.type === 'pointercancel') return
    if (d.handle?.startsWith('delete')) {
      const index = +d.handle.split(':')[1]
      if (!d.moved)
        onGaps(
          selected,
          d.gaps.filter((_, i) => i !== index),
        )
      return
    }
    if (d.handle) {
      const next = d.moved ? d.changed : d.handle === 'ring' ? removeGap(d.gaps, d.start) : d.gaps
      if (next !== d.gaps && (d.moved || next.length < d.gaps.length)) onGaps(selected, next)
      return
    }
    if (d.numbers) onAppearance({ ...course.appearance, numbers: d.numbers })
    else if (d.next) move(d.next)
    else if (d.leg) add(d.insert ?? position(d.leg), d.leg.after, 'control')
    else if (!d.moved && !d.pan) {
      if (d.i >= 0) edit(d.i)
      else if (d.reuse) add(d.reuse)
      else if (placing && inside(position(local(e)))) add(position(local(e)))
      else select(null)
    }
  }
  return (
    <section className="map" aria-label="Course map">
      <div
        ref={wrap}
        className={'surface ' + tool + (preview?.after == null ? '' : ' onLeg')}
        onPointerDown={down}
        onPointerMove={motion}
        onPointerLeave={() => setPreview(null)}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {image && w > 0 && (
          <img
            src={image}
            alt=""
            draggable="false"
            style={{
              left: offset.x,
              top: offset.y,
              width: map.width * v.s,
              height: map.height * v.s,
              opacity: opacity / 100,
            }}
          />
        )}
        <svg className="overlay" width="100%" height="100%">
          {tool === 'control' &&
            available.map(screen).map((p) => (
              <g
                key={p.code}
                data-site={p.code}
                transform={`translate(${p.x} ${p.y})`}
                style={{ cursor: 'pointer' }}
              >
                <circle
                  r="13"
                  fill="#fffffff0"
                  stroke="#424966"
                  strokeWidth="1.7"
                  strokeDasharray="4 2"
                />
                <text y="3.5" textAnchor="middle" fontSize="10" fontWeight="650" fill="#424966">
                  {p.code}
                </text>
              </g>
            ))}
          <Overlay
            points={actual.map(screen)}
            {...labelStyle}
            offsets={numberDraft ?? course.appearance?.numbers}
            selected={cutting ? null : selected}
            numbers={numbers}
            preview={preview}
          />
          {cutPoint && (
            <CutTool
              point={screen(cutPoint)}
              radius={labelStyle.radius}
              turn={startTurn(cutPoint, course.overview ? null : points[selected + 1])}
            />
          )}
          <g
            className="editorLegend"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerMove={(e) => {
              e.stopPropagation()
              setPreview(null)
            }}
            transform={`translate(${legendOrigin.x} ${legendOrigin.y}) scale(${legendScale})`}
          >
            <LegendGraphic
              legend={legend}
              onEdit={(edit) => {
                setLayers(false)
                setPreview(null)
                setLegendEdit({ ...edit, appearance: course.appearance })
              }}
            />
          </g>
        </svg>
      </div>
      {legendEdit && (
        <LegendDialog
          edit={legendEdit}
          map={map}
          course={legendCourse}
          change={(appearance) => setLegendEdit({ ...legendEdit, appearance })}
          close={() => setLegendEdit(null)}
          save={() => {
            if (legendEdit.appearance !== course.appearance) onAppearance(legendEdit.appearance)
            setLegendEdit(null)
          }}
        />
      )}
      <div className="toolbar float">
        {tools
          .filter(([key]) => !course.overview || key === 'select' || key === 'pan')
          .map(([key, title, Icon]) => (
            <button
              key={key}
              aria-label={title}
              aria-pressed={tool === key}
              title={title}
              onClick={() => setTool(key)}
              className={tool === key ? 'active' : ''}
            >
              {Icon ? (
                <Icon size={19} fill={key === 'select' ? 'currentColor' : 'none'} />
              ) : (
                <>
                  <SymbolIcon type={key} />
                  {title}
                </>
              )}
            </button>
          ))}
      </div>
      <div className="compass" title="Map north">
        <b>N</b>
        <svg viewBox="0 0 24 34">
          <path fill="#fa5b29" d="M12 1 3 31 12 25Z" />
          <path fill="#262b31" d="M12 1 21 31 12 25Z" />
        </svg>
      </div>
      <button
        className="float layerBtn"
        aria-label="Map layers"
        title="Map layers"
        onClick={() => setLayers(!layers)}
      >
        <Layers />
      </button>
      {layers && (
        <div className="layers float">
          <div className="flex">
            <strong>Map display</strong>
            <button aria-label="Close layers" onClick={() => setLayers(false)}>
              <X />
            </button>
          </div>
          <label>
            Map opacity <b>{opacity}%</b>
          </label>
          <input
            type="range"
            min="10"
            value={opacity}
            aria-label="Map opacity"
            onChange={(e) => setOpacity(+e.target.value)}
          />
          <button onClick={() => setNumbers(!numbers)}>
            <span className="check">{numbers && <Check />}</span>Control numbers
          </button>
          <button onClick={() => setShowLegend(!showLegend)}>
            <span className="check">{showLegend && <Check />}</span>Course legend
          </button>
        </div>
      )}
      <div className="navigation">
        <button
          className={'float areaTool' + (areaSet ? ' enabled' : '')}
          aria-label="Print area"
          title="Print area"
          onClick={onArea}
        >
          <Crop />
        </button>
        {points.length >= 2 && (
          <button className="float" aria-label="Fit course" title="Fit course" onClick={fitCourse}>
            <Scan />
          </button>
        )}
        <div className="float zoom">
          <button aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1.35)}>
            <Plus />
          </button>
          <button aria-label="Zoom out" title="Zoom out" onClick={() => zoom(1 / 1.35)}>
            <Minus />
          </button>
          <button
            aria-label="Fit map"
            title="Fit map"
            onClick={() => setView({ x: map.width / 2, y: map.height / 2, s: fit * 0.97 })}
          >
            <Maximize />
          </button>
        </div>
      </div>
      {w > 0 && (
        <button className="scale" title="Edit map scale" onClick={onScale}>
          <span style={{ width: scaleBar / scale }}>{Number(scaleBar.toPrecision(3))} m</span>1:
          {map.scale.toLocaleString('en-US')}
        </button>
      )}
      {cutting && (
        <div className="float hint cutBar" role="group" aria-label="Cut tool">
          <span>
            Drag along the {cutting.type === 'start' ? 'triangle' : 'circle'} to cut it. Click x to
            delete a gap.
          </span>
          <button disabled={!undoCut} onClick={undoCut} aria-label="Undo cut" title="Undo cut">
            <Undo2 size={17} />
          </button>
          <button disabled={!cutting.gaps?.length} onClick={() => onGaps(selected, [])}>
            Reset {cutting.type === 'start' ? 'triangle' : 'circle'}
          </button>
          <button onClick={() => setTool('select')}>Done</button>
        </div>
      )}
      {placing && (
        <button className="float hint" onClick={() => setTool('select')}>
          {tool === 'control' && available.length
            ? 'Click a site to reuse or place a new control'
            : 'Click to place ' + (tool === 'control' ? 'a control' : 'the ' + tool)}
          <X size={15} />
        </button>
      )}
    </section>
  )
}
