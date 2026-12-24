import { useLayoutEffect, useEffect, useRef, useState } from 'react'
import { Minus, Plus, Scan, LocateFixed, ZoomIn, ZoomOut } from 'lucide-react'
import { symbolSizes } from './appearance.js'
import { LegendGraphic } from './Legend.jsx'
import { Overlay } from './Map.jsx'
import { localCourse, areaFromPlan, areaFromView } from './print.js'
import { clamp } from './course.js'

// Inspection changes only the view of the sheet. All print settings remain in the plan.
export const fitPage = { zoom: 1, x: 0, y: 0 }
const maxZoom = 6
export function PreviewZoom({ preview, setPreview }) {
  const { zoom } = preview
  return (
    <div className="previewZoom" role="group" aria-label="Preview zoom">
      <strong>Preview</strong>
      <button
        type="button"
        aria-label="Zoom out preview"
        title="Zoom out preview"
        disabled={zoom <= 1}
        onClick={() => setPreview(zoom <= 1.5 ? fitPage : { ...preview, zoom: zoom / 1.5 })}
      >
        <ZoomOut />
      </button>
      <span aria-live="polite">{Math.round(zoom * 100)}%</span>
      <button
        type="button"
        aria-label="Zoom in preview"
        title="Zoom in preview"
        disabled={zoom >= maxZoom}
        onClick={() => setPreview({ ...preview, zoom: Math.min(maxZoom, zoom * 1.5) })}
      >
        <ZoomIn />
      </button>
      <button type="button" disabled={zoom === 1} onClick={() => setPreview(fitPage)}>
        Fit page
      </button>
    </div>
  )
}

export default function PrintPreview({ map, plan, change, reset, view, preview, setPreview }) {
  const box = useRef(),
    drag = useRef(null)
  const stage = useRef()
  const pointers = useRef(new Map())
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height }),
    )
    observer.observe(stage.current)
    return () => observer.disconnect()
  }, [])
  const [image, setImage] = useState('')
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([map.svg], { type: 'image/svg+xml' }))
    setImage(url)
    return () => URL.revokeObjectURL(url)
  }, [map.svg])
  const { frame: f, units, x, y } = plan
  const symbols = symbolSizes(plan.course)
  const area = areaFromPlan(plan)
  const local = localCourse(plan)
  const visible = view && areaFromView(map, plan, view)
  const center = (cx, cy) => change({ cx: clamp(cx, 0, map.width), cy: clamp(cy, 0, map.height) })
  // The pan position is a fraction of page size, so resizing the dialog keeps
  // the same part in view. Allow a small gutter to expose the page border.
  const width = Math.max(1, Math.min(size.w - 32, ((size.h - 32) * f.w) / f.h))
  const height = (width * f.h) / f.w
  const inspecting = preview.zoom > 1
  function bounded({ zoom, x, y }) {
    if (zoom < 1.005) return fitPage
    const limitX = Math.max(0, 0.5 - (size.w - 32) / (2 * width * zoom))
    const limitY = Math.max(0, 0.5 - (size.h - 32) / (2 * height * zoom))
    return { zoom, x: clamp(x, -limitX, limitX), y: clamp(y, -limitY, limitY) }
  }
  const sheet = bounded(preview)
  function pan(start, dx, dy) {
    setPreview(
      bounded({
        zoom: start.zoom,
        x: start.x + dx / (width * start.zoom),
        y: start.y + dy / (height * start.zoom),
      }),
    )
  }
  function magnify(start, factor, clientX, clientY) {
    const rect = stage.current.getBoundingClientRect()
    const zoom = clamp(start.zoom * factor, 1, maxZoom)
    const delta = 1 / zoom - 1 / start.zoom
    setPreview(
      bounded({
        zoom,
        x: start.x + ((clientX - rect.left - rect.width / 2) * delta) / width,
        y: start.y + ((clientY - rect.top - rect.height / 2) * delta) / height,
      }),
    )
  }
  function changeScale(factor) {
    const n = area.scale * factor
    const step = n >= 2000 ? 100 : 10
    change({ scale: clamp(Math.round(n / step) * step, 100, 10000000) })
  }
  useEffect(() => {
    const node = stage.current
    const wheel = (e) => {
      e.preventDefault()
      magnify(sheet, Math.exp(clamp(-e.deltaY, -150, 150) * 0.0025), e.clientX, e.clientY)
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  })
  function down(e) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, e)
    if (pointers.current.size >= 2) {
      const [a, b] = pointers.current.values()
      drag.current = {
        start: sheet,
        pinch: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
      }
      return
    }
    drag.current = {
      start: sheet,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      ...area,
      ratio: (units * f.w) / box.current.getBoundingClientRect().width,
    }
  }
  function move(e) {
    const d = drag.current
    if (!d || !pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, e)
    if (d.pinch) {
      const [a, b] = pointers.current.values()
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
      magnify(d.start, distance / d.pinch, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2)
      return
    }
    if (d.id !== e.pointerId) return
    if (d.start.zoom > 1) return pan(d.start, e.clientX - d.x, e.clientY - d.y)
    if (e.pointerType === 'touch' && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return
    center(d.cx - (e.clientX - d.x) * d.ratio, d.cy - (e.clientY - d.y) * d.ratio)
  }
  function release(e) {
    pointers.current.delete(e.pointerId)
    drag.current = null
  }
  function key(e) {
    const offset = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      e.key
    ]
    if (!offset) return
    e.preventDefault()
    if (inspecting) return pan(sheet, -60 * offset[0], -60 * offset[1])
    const step = units * (e.shiftKey ? 10 : 1)
    center(area.cx + offset[0] * step, area.cy + offset[1] * step)
  }
  return (
    <section className="printPreview">
      <div
        className="printStage"
        ref={stage}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        tabIndex={0}
        role="group"
        onKeyDown={key}
        aria-label={
          inspecting
            ? 'Magnified preview. Drag or use arrow keys to inspect the page.'
            : 'Print preview. Drag the map or use arrow keys to position the area.'
        }
      >
        <div
          className="printWindow"
          ref={box}
          style={{
            width: width * sheet.zoom,
            transform: `translate(${(sheet.x - 0.5) * 100}%,${(sheet.y - 0.5) * 100}%)`,
            aspectRatio: `${f.w}/${f.h}`,
          }}
        >
          <svg viewBox={`0 0 ${f.w} ${f.h}`} width="100%" height="100%" overflow="visible">
            {image && (
              <image
                href={image}
                x={-x / units}
                y={-y / units}
                width={map.width / units}
                height={map.height / units}
              />
            )}
            <Overlay
              points={local.points}
              {...symbols}
              offsets={plan.course.appearance?.numbers}
              printing
              overview={plan.course.overview}
            />
            <LegendGraphic legend={plan.legend} className="previewLegend" />
          </svg>
        </div>
      </div>
      <div className="previewTools">
        {inspecting ? (
          <span>Drag to inspect · Print area unchanged</span>
        ) : (
          <>
            <strong>Print scale</strong>
            <button
              type="button"
              aria-label="Zoom out for print"
              title="Show more map"
              onClick={() => changeScale(1.2)}
            >
              <Minus />
            </button>
            <span>1:{area.scale.toLocaleString('en-US')}</span>
            <button
              type="button"
              aria-label="Zoom in for print"
              title="Show less map"
              onClick={() => changeScale(1 / 1.2)}
            >
              <Plus />
            </button>
            {view && (
              <button
                type="button"
                title="Fit the visible part of the editor map into the frame"
                disabled={!visible}
                onClick={() => change(visible)}
              >
                <LocateFixed />
                Use map view
              </button>
            )}
            <button type="button" onClick={reset}>
              <Scan />
              Reset
            </button>
          </>
        )}
      </div>
    </section>
  )
}
