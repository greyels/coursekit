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
  Scissors,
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
  sweep,
  triangle,
  turnBetween,
} from './gaps.js'
import { sameSite } from './project.js'
import { addLineGap, legParts, lineGaps, moveLineEdge, setLineGaps } from './lines.js'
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
  appearance,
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
    : legParts(points, {
        unit,
        size,
        lines: appearance?.lines,
        autoCut: appearance?.autoCut !== false,
      }).map(({ a, b }, i) => <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />)
  const labels = new Map(
    placeLabels(points, {
      radius: r,
      numberSize,
      unit,
      offsets: appearance?.numbers,
      overview,
      printing,
    }).map((label) => [label.index, label]),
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

// The parts of the cut tool. `data-cut` says what a drag or click on a part does.
function GapEnd({ edge, gap, at }) {
  return (
    <g data-cut={edge} data-gap={gap} transform={`translate(${at.x} ${at.y})`}>
      <circle r="11" fill="transparent" />
      <circle r="5" fill="white" stroke="#fb692d" strokeWidth="2" />
    </g>
  )
}
function GapDelete({ gap, at }) {
  return (
    <g data-cut="delete" data-gap={gap} transform={`translate(${at.x} ${at.y})`}>
      <title>Delete this gap</title>
      <circle r="11" fill="transparent" />
      <circle r="7.5" fill="white" stroke="#fb692d" strokeWidth="1.5" />
      <path d="M-2.6 -2.6L2.6 2.6M2.6 -2.6L-2.6 2.6" stroke="#d84612" strokeWidth="1.7" />
    </g>
  )
}
const removed = { stroke: '#fb692d', strokeWidth: 1.5, strokeDasharray: '2 3' }
const grip = { stroke: 'transparent', strokeWidth: 24, pointerEvents: 'stroke' }

function CutSymbol({ point, index, radius, turn, active }) {
  const { type, gaps = [] } = point
  const shape = type === 'start' ? triangle(radius, turn) : symbolSize(point, radius)
  const at = (angle, out = 0) => {
    const u = direction(angle)
    const p = type === 'start' ? edgePoint(shape, angle) : { x: u.x * shape, y: u.y * shape }
    return { x: p.x + u.x * out, y: p.y + u.y * out }
  }
  return (
    <g data-cut-point={index} transform={`translate(${point.x} ${point.y})`}>
      <path d={outline(shape, gaps, false)} {...removed} />
      <g data-cut="add" {...grip}>
        {type === 'start' ? (
          <polygon points={shape.map((p) => p.x + ',' + p.y).join(' ')} />
        ) : (
          <circle r={shape} />
        )}
      </g>
      {gaps.map((gap, i) => (
        <g key={i}>
          {active && <GapEnd edge="from" gap={i} at={at(gap.from)} />}
          {active && <GapEnd edge="to" gap={i} at={at(gap.to)} />}
          {/* Beside the middle of the gap, outside the symbol. */}
          <GapDelete gap={i} at={at(gap.from + sweep(gap) / 2, 21)} />
        </g>
      ))}
    </g>
  )
}

function CutLine({ a, b, index, gaps, size, active }) {
  const length = distance(a, b)
  if (length <= size(a) + size(b)) return null
  const at = (t, side = 0) => ({
    x: a.x + (b.x - a.x) * t - ((b.y - a.y) / length) * side,
    y: a.y + (b.y - a.y) * t + ((b.x - a.x) / length) * side,
  })
  const line = (from, to) => {
    const p = at(from),
      q = at(to)
    return { x1: p.x, y1: p.y, x2: q.x, y2: q.y }
  }
  return (
    <g data-cut-leg={index}>
      <line data-cut="add" {...line(size(a) / length, 1 - size(b) / length)} {...grip} />
      {gaps.map((gap, i) => (
        <g key={i}>
          <line {...line(gap.from, gap.to)} {...removed} pointerEvents="none" />
          {active && <GapEnd edge="from" gap={i} at={at(gap.from)} />}
          {active && <GapEnd edge="to" gap={i} at={at(gap.to)} />}
          <GapDelete gap={i} at={at((gap.from + gap.to) / 2, 19)} />
        </g>
      ))}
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
      appearance={course.appearance}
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
  ['cut', 'Cut', Scissors],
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
  onLines,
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
  const [styleDraft, setStyleDraft] = useState(null)
  const [cutLeg, setCutLeg] = useState(null)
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
  const cutting = tool === 'cut'
  // The symbol or line that was cut last. Its gaps show handles.
  const line = cutting && !course.overview && points[cutLeg] && points[cutLeg - 1] ? cutLeg : null
  const target = line ? 'line' : cutting && points[selected]?.type
  const targetName = { line: 'line', start: 'triangle', control: 'circle', finish: 'circle' }[
    target
  ]
  const first = (p, i) => p.type !== 'control' || points.findIndex((q) => q.code === p.code) === i
  const gapsOf = (cut, look = course.appearance) =>
    cut.leg
      ? lineGaps(look?.lines, points[cut.leg - 1], points[cut.leg])
      : (points[cut.point].gaps ?? [])
  const newLines = (leg, gaps) =>
    setLineGaps(course.appearance?.lines, points[leg - 1], points[leg], gaps)
  function saveGaps(cut, gaps) {
    if (cut.leg) onLines(newLines(cut.leg, gaps))
    else onGaps(cut.point, gaps)
  }
  function draftGaps(cut, gaps) {
    if (cut.leg) return setStyleDraft({ ...course.appearance, lines: newLines(cut.leg, gaps) })
    const old = points[cut.point]
    const same = (p) => p === old || (old.code && p.code === old.code)
    setDraft(points.map((p) => (same(p) ? { ...p, gaps } : p)))
  }
  // What the pointer touches in the cut tool.
  function cutAt(e, p) {
    const part = e.target.closest('[data-cut]')
    if (!cutting || !part || e.button !== 0) return null
    const { cutLeg, cutPoint } = part.closest('[data-cut-leg], [data-cut-point]').dataset
    const cut = {
      kind: part.dataset.cut,
      gap: Number(part.dataset.gap),
      leg: cutLeg && Number(cutLeg),
      point: cutPoint && Number(cutPoint),
      by: 0,
    }
    cut.gaps = gapsOf(cut)
    cut.start = cut.last = cutPosition(cut, p)
    return cut
  }
  // An angle on a symbol, or a fraction of the length of a line.
  function cutPosition(cut, p) {
    if (cut.point !== undefined) return angleTo(screen(points[cut.point]), p)
    const a = screen(points[cut.leg - 1]),
      b = screen(points[cut.leg])
    return ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / distance(a, b) ** 2
  }
  function dragCut(cut, p) {
    const { kind, gap, gaps, start } = cut
    const now = cutPosition(cut, p)
    if (cut.leg) {
      const by = now - start
      return kind === 'add' ? addLineGap(gaps, start, now) : moveLineEdge(gaps, gap, kind, by)
    }
    // Follow the pointer around the symbol, also over north and past a half turn.
    cut.by += turnBetween(cut.last, now)
    cut.last = now
    return kind === 'add' ? addGap(gaps, start, cut.by) : moveEdge(gaps, gap, kind, cut.by)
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
    setCutLeg(null)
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
      setStyleDraft(null)
      return
    }
    const cut = cutAt(e, p)
    if (cut) {
      setCutLeg(cut.leg ?? null)
      select(cut.point ?? null)
      drag.current = { p, cut }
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
    if (d.cut) {
      if (d.cut.kind === 'delete') return
      d.gaps = dragCut(d.cut, p)
      draftGaps(d.cut, d.gaps)
      return
    }
    const dx = (p.x - d.p.x) / d.v.s,
      dy = (p.y - d.p.y) / d.v.s
    if (d.number) {
      const { code, x, y } = d.number
      const offset = { x: x + (p.x - d.p.x) / screenUnit, y: y + (p.y - d.p.y) / screenUnit }
      d.numbers = { ...course.appearance?.numbers, [code]: limitOffset(offset) }
      setStyleDraft({ ...course.appearance, numbers: d.numbers })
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
    setStyleDraft(null)
    if ('pinch' in d || e.type === 'pointercancel') return
    if (d.cut) {
      const { kind, gap, gaps } = d.cut
      if (kind === 'delete' && !d.moved)
        saveGaps(
          d.cut,
          gaps.filter((_, i) => i !== gap),
        )
      else if (d.gaps && d.gaps !== gaps) saveGaps(d.cut, d.gaps)
      return
    }
    if (d.numbers) onAppearance({ ...course.appearance, numbers: d.numbers })
    else if (d.next) move(d.next)
    else if (d.leg) add(d.insert ?? position(d.leg), d.leg.after, 'control')
    else if (!d.moved && !d.pan) {
      if (d.i >= 0) edit(d.i)
      else if (d.reuse) add(d.reuse)
      else if (placing && inside(position(local(e)))) add(position(local(e)))
      else if (!cutting) select(null)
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
            appearance={styleDraft ?? course.appearance}
            selected={cutting ? null : selected}
            numbers={numbers}
            preview={preview}
          />
          {cutting && (
            <g className="cutTool" fill="none">
              {!course.overview &&
                points.map((b, j) => {
                  const a = points[j - 1]
                  // The same line can appear twice in a course. One set of handles is enough.
                  const same = (q, i) =>
                    i > 0 &&
                    ((sameSite(q, b) && sameSite(points[i - 1], a)) ||
                      (sameSite(q, a) && sameSite(points[i - 1], b)))
                  if (!a || points.findIndex(same) < j) return null
                  return (
                    <CutLine
                      key={j}
                      index={j}
                      a={screen(a)}
                      b={screen(b)}
                      gaps={gapsOf({ leg: j }, styleDraft ?? course.appearance)}
                      size={(p) => symbolSize(p, labelStyle.radius)}
                      active={line === j}
                    />
                  )
                })}
              {actual.map((p, i) =>
                (course.overview && p.type !== 'control') || !first(p, i) ? null : (
                  <CutSymbol
                    key={i}
                    index={i}
                    point={screen(p)}
                    radius={labelStyle.radius}
                    turn={startTurn(p, course.overview ? null : points[i + 1])}
                    active={
                      !line && (i === selected || (p.code && p.code === points[selected]?.code))
                    }
                  />
                ),
              )}
            </g>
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
          .filter(([key]) => !course.overview || ['select', 'pan', 'cut'].includes(key))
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
            Drag along a {course.overview ? 'circle' : 'line or circle'} to cut it. Click x to
            delete a gap.
          </span>
          <button disabled={!undoCut} onClick={undoCut} aria-label="Undo cut" title="Undo cut">
            <Undo2 size={17} />
          </button>
          {targetName && (
            <button
              disabled={!gapsOf({ leg: line, point: selected }).length}
              onClick={() => saveGaps({ leg: line, point: selected }, [])}
            >
              Reset {targetName}
            </button>
          )}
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
