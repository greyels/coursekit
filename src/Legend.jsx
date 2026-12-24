import { useLayoutEffect, useRef, useState } from 'react'
import { groups, routePaths } from './symbolPaths.js'
import {
  instructions,
  finishRoutes,
  needsDistance,
  canonicalSymbol,
  measurementTypes,
  measurement,
  symbolColumns,
} from './descriptions.js'
import {
  defaultLegendTitle,
  dimensions,
  legendEntries,
  startSymbols,
  legendCorners,
  maxDescription,
  maxLegendTitle,
} from './appearance.js'

function Measurement({ type, values: [a, b], label }) {
  const stacked = type === 'pair' || type === 'slope'
  const diagonal = type === 'slope'
  return (
    <g aria-label={label} fill="currentColor" fontFamily="Arial, sans-serif">
      {stacked ? (
        <>
          <path d={diagonal ? 'M10 90L90 10' : 'M10 50H90'} stroke="currentColor" strokeWidth="4" />
          <g transform="translate(0 -25)">
            <CellText value={a} x={0} width={diagonal ? 66 : 100} size={38} />
          </g>
          <g transform="translate(0 25)">
            <CellText value={b} x={diagonal ? 34 : 0} width={diagonal ? 66 : 100} size={38} />
          </g>
        </>
      ) : (
        <CellText value={b ? a + '×' + b : a} x={0} size={b ? 38 : 50} />
      )}
    </g>
  )
}

function Pictogram({ column, id }) {
  const size = column === 'F' && measurement(id)
  if (size) return <Measurement {...size} />
  const [label, ...paths] = symbolColumns[column][1][canonicalSymbol(id)]
  return <VectorPaths label={label} paths={paths} />
}

function VectorPaths({ label, paths }) {
  return paths.map(([width, d], index) => (
    <path
      key={index}
      aria-label={index === 0 ? label : undefined}
      d={d}
      fill={width ? 'none' : 'currentColor'}
      stroke={width ? 'currentColor' : 'none'}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ))
}

// All dimensions inside a sheet use 100 units per square.
function CellText({ value, x, width = 100, size = 56, bold, left }) {
  if (value == null || value === '') return null
  const room = width - 18
  return (
    <text
      x={x + (left ? 12 : width / 2)}
      y={50 + size * 0.35}
      fontSize={size}
      fontWeight={bold ? 'bold' : 'normal'}
      textAnchor={left ? 'start' : 'middle'}
      textLength={String(value).length * size * 0.61 > room ? room : undefined}
      lengthAdjust="spacingAndGlyphs"
    >
      {value}
    </text>
  )
}

function RouteRow({ entry }) {
  const route = entry.route ?? 'plain'
  const distance = entry.description ?? (entry.metres ? entry.metres + ' m' : '')
  return (
    <>
      <VectorPaths
        paths={routePaths[route]}
        label={finishRoutes[route] ?? instructions[route] ?? 'Timed start'}
      />
      <CellText value={distance} x={300} width={200} bold />
    </>
  )
}

function InstructionPicker({ entry, value, change }) {
  const title = 'After visit ' + entry.number
  const type = value?.type ?? ''
  return (
    <div className="instruction">
      <label>
        {title}
        <select
          value={type}
          onChange={(event) => {
            const type = event.target.value
            change(
              type
                ? { type, ...(needsDistance(type) && { metres: value?.metres ?? '' }) }
                : undefined,
            )
          }}
        >
          <option value="">No special instruction</option>
          {Object.entries(instructions).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {needsDistance(type) && (
        <label>
          Marked distance (m)
          <input
            inputMode="numeric"
            pattern="[1-9][0-9]{0,4}"
            required
            maxLength={5}
            value={value.metres}
            onChange={(event) => change({ type, metres: event.target.value })}
          />
        </label>
      )}
    </div>
  )
}

function LegendRow({ entry, overview, described }) {
  if (entry.type === 'finish' || entry.type === 'instruction') return <RouteRow entry={entry} />
  return (
    <>
      <path d="M100 0V100M200 0V100M300 0V100M500 0V100M700 0V100" stroke="black" strokeWidth="3" />
      <path d="M400 0V100M600 0V100" stroke="black" strokeWidth="7" />
      {entry.type === 'start' && (
        <path d="M23 17L80 50L23 83Z" stroke="black" fill="none" strokeWidth="6" />
      )}
      <CellText value={entry.number} x={0} size={56} bold />
      <CellText value={entry.code} x={100} />
      {Object.keys(symbolColumns).map(
        (column, i) =>
          entry.symbols?.[column] && (
            <g key={column} transform={`translate(${200 + i * 100} 0)`}>
              <Pictogram column={column} id={entry.symbols[column]} />
            </g>
          ),
      )}
      {overview && <CellText value={entry.courses} x={800} width={600} size={44} left />}
      {described && (
        <CellText value={entry.description} x={overview ? 1400 : 800} width={700} size={44} left />
      )}
    </>
  )
}

// These hit areas exist only in the map editor. The printed grid stays unchanged.
function LegendHit({ target, label, y, width, height = 100, onEdit }) {
  function open(event) {
    const node = event.currentTarget
    const box = node.getBoundingClientRect()
    const cell =
      event.type === 'click'
        ? Math.floor(((event.clientX - box.left) * width) / box.width / 100)
        : 3
    const column = Object.keys(symbolColumns)[cell - 2] ?? 'D'
    onEdit({ target, column, box })
  }
  return (
    <rect
      className="legendHit"
      role="button"
      tabIndex={0}
      aria-label={label}
      y={y}
      width={width}
      height={height}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          open(event)
        }
      }}
    >
      <title>{label}</title>
    </rect>
  )
}

function Sheet({ legend, rows, onEdit }) {
  const { title, name, length, overview, described, headerRows, boxes } = legend
  const w = boxes * 100
  const h = (headerRows + rows.length) * 100
  return (
    <g>
      <rect width={w} height={h} fill="white" />
      {title && <CellText value={title} x={0} width={w} size={62} bold />}
      <g transform={`translate(0 ${(headerRows - 1) * 100})`}>
        <path d={`M0 0H${w}M400 0V100`} stroke="black" strokeWidth="7" />
        <CellText value={overview ? 'No. / Code' : name} x={0} width={400} bold />
        <CellText value={length} x={400} width={400} size={overview ? 48 : 56} bold />
        {overview && <CellText value="Courses" x={800} width={600} bold />}
        {described && <CellText value="Description" x={w - 700} width={700} bold />}
      </g>
      {onEdit && (
        <LegendHit
          target="header"
          label="Edit legend heading"
          y={0}
          width={w}
          height={headerRows * 100}
          onEdit={onEdit}
        />
      )}
      {rows.map((entry, i) => (
        <g key={i} transform={`translate(0 ${(headerRows + i) * 100})`}>
          <LegendRow entry={entry} overview={overview} described={described} />
          {onEdit && (
            <LegendHit
              target={entry.target ?? entry.code ?? entry.type}
              label={
                entry.code
                  ? 'Edit legend for control ' + entry.code + ' (visit ' + entry.number + ')'
                  : entry.type === 'finish'
                    ? 'Edit finish legend'
                    : entry.type === 'instruction'
                      ? 'Edit route instruction'
                      : 'Edit start legend'
              }
              y={0}
              width={w}
              onEdit={onEdit}
            />
          )}
          <path
            d={`M0 0H${w}`}
            stroke="black"
            strokeWidth={
              !i || entry.type || rows[i - 1].type || rows[i - 1].number % 3 === 0 ? 7 : 3
            }
          />
        </g>
      ))}
      {(overview || described) && (
        <path d={`M800 ${(headerRows - 1) * 100}V${h}`} stroke="black" strokeWidth="7" />
      )}
      {overview && described && (
        <path d={`M1400 ${(headerRows - 1) * 100}V${h}`} stroke="black" strokeWidth="7" />
      )}
      <rect
        x="3.5"
        y="3.5"
        width={w - 7}
        height={h - 7}
        fill="none"
        stroke="black"
        strokeWidth="7"
      />
    </g>
  )
}

export function LegendGraphic({ legend, className, onEdit }) {
  if (!legend?.height) return null
  const { x, y, width, height, maxRows, entries, boxes, headerRows } = legend
  const columns = Math.ceil(entries.length / maxRows)
  return (
    <svg
      x={x}
      y={y}
      width={width}
      height={height}
      viewBox={`0 0 ${columns * boxes * 100} ${(headerRows + maxRows) * 100}`}
      className={className}
      role={onEdit ? 'group' : 'img'}
      aria-label="Course legend"
      fontFamily="Arial, sans-serif"
      textRendering="geometricPrecision"
      color="black"
      fill="black"
    >
      {Array.from({ length: columns }, (_, i) => (
        <g key={i} transform={`translate(${i * boxes * 100} 0)`}>
          <Sheet
            onEdit={onEdit}
            legend={legend}
            rows={entries.slice(i * maxRows, (i + 1) * maxRows)}
          />
        </g>
      ))}
    </svg>
  )
}

function MeasurementPicker({ value, choose }) {
  const saved = measurement(value)
  const [type, setType] = useState(saved?.type ?? 'height')
  const [numbers, setNumbers] = useState(saved?.values ?? [])
  const count = type === 'height' ? 1 : 2
  const id = [type, ...numbers.slice(0, count)].join(':')
  function apply(e) {
    e.preventDefault()
    if (measurement(id)) choose(id)
  }
  return (
    <div className="measurement">
      <select aria-label="Measurement type" value={type} onChange={(e) => setType(e.target.value)}>
        {Object.entries(measurementTypes).map(([key, title]) => (
          <option key={key} value={key}>
            {title} (m)
          </option>
        ))}
      </select>
      <div>
        {Array.from({ length: count }, (_, i) => (
          <input
            key={i}
            inputMode="decimal"
            aria-label={'Metres ' + (i + 1)}
            placeholder={i ? '2' : '3.5'}
            value={numbers[i] ?? ''}
            maxLength={6}
            onKeyDown={(e) => {
              if (e.key === 'Enter') apply(e)
            }}
            onChange={(e) => {
              const next = numbers.slice()
              next[i] = e.target.value
              setNumbers(next)
            }}
          />
        ))}
        <button type="button" disabled={!measurement(id)} onClick={apply}>
          Set size
        </button>
      </div>
    </div>
  )
}

function SymbolChoices({ column, value, choose }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [label, options, sections] = symbolColumns[column]
  const terms = query.toLowerCase().trim().split(/\s+/)
  const matched = (filter ? [filter] : sections)
    .map((name) => [
      name,
      Object.entries(groups[name]).filter(([id, [title]]) => {
        const words = (name + ' ' + title + ' ' + id).toLowerCase().replaceAll('-', ' ')
        return terms.every((t) => words.includes(t.replaceAll('-', ' ')))
      }),
    ])
    .filter(([, items]) => items.length)
  return (
    <div className="symbolChoices">
      <div className="choiceHeading">
        <strong>{label}</strong>
        <button type="button" onClick={() => choose(null)}>
          Clear
        </button>
      </div>
      {sections.length > 1 && (
        <div className="symbolFilters">
          <select
            aria-label="Symbol category"
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value)
              setQuery('')
            }}
          >
            <option value="">All ({Object.keys(options).length})</option>
            {sections.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <input
            type="search"
            aria-label="Search symbols"
            placeholder="Search symbols"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (matched.length === 1 && matched[0][1].length === 1) choose(matched[0][1][0][0])
              }
            }}
          />
        </div>
      )}
      <div className="choiceList" key={filter + query}>
        {!matched.length && <span>No matching symbols</span>}
        {matched.map(([name, items]) => (
          <div key={name}>
            {sections.length > 1 && !filter && <div className="choiceGroup">{name}</div>}
            <div className="choiceGrid">
              {items.map(([id, [title]]) => (
                <button
                  key={id}
                  type="button"
                  title={title}
                  aria-label={title}
                  aria-pressed={canonicalSymbol(value) === id}
                  onClick={() => choose(id)}
                >
                  <svg viewBox="0 0 100 100">
                    <Pictogram column={column} id={id} />
                  </svg>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {column === 'F' && <MeasurementPicker value={value} choose={choose} />}
    </div>
  )
}

function SymbolPicker({ label, symbols = {}, change, manual, initialColumn }) {
  const [column, select] = useState(initialColumn)
  function choose(id) {
    // A suggested crossing or endpoint belongs to the detected feature.
    const next =
      !manual && column === 'D' && id !== canonicalSymbol(symbols.D) ? {} : { ...symbols }
    if (id) next[column] = id
    else delete next[column]
    change(next)
    select(null)
  }
  return (
    <div className="symbolPicker">
      <div className="symbolSource">
        {manual ? (
          <button type="button" onClick={() => change(undefined)}>
            Use automatic symbols
          </button>
        ) : symbols.D ? (
          'Automatic · ' + symbolColumns.D[1][canonicalSymbol(symbols.D)][0]
        ) : (
          'No nearby feature detected'
        )}
      </div>
      <div className="symbolCells">
        {Object.entries(symbolColumns).map(([key, [title, options]]) => {
          const id = symbols[key]
          const hint = id ? (measurement(id)?.label ?? options[canonicalSymbol(id)][0]) : title
          return (
            <button
              key={key}
              type="button"
              title={hint}
              aria-label={label + ' ' + title}
              aria-pressed={key === column}
              onClick={() => select(key === column ? null : key)}
            >
              {id ? (
                <svg viewBox="0 0 100 100">
                  <Pictogram column={key} id={id} />
                </svg>
              ) : (
                key
              )}
            </button>
          )
        })}
      </div>
      {column && (
        <SymbolChoices key={column} column={column} value={symbols[column]} choose={choose} />
      )}
    </div>
  )
}

export function LegendDialog({ map, course, edit, change, save, close }) {
  const ref = useRef()
  const { box, target, column } = edit
  const heading =
    target === 'header'
      ? 'Course legend'
      : target === 'start'
        ? 'Start'
        : target === 'finish'
          ? 'Finish'
          : 'Control ' + target
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    function position() {
      const w = dialog.offsetWidth
      const x = box.right + 12 + w <= window.innerWidth ? box.right + 12 : box.left - w - 12
      dialog.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x)) + 'px'
      dialog.style.top =
        Math.max(8, Math.min(window.innerHeight - dialog.offsetHeight - 8, box.top - 40)) + 'px'
    }
    const observer = new ResizeObserver(position)
    observer.observe(dialog)
    window.addEventListener('resize', position)
    position()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
      dialog.close()
    }
  }, [box])
  return (
    <dialog
      className="legendDialog"
      ref={ref}
      aria-label={'Edit ' + heading}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <h2>{heading}</h2>
        <LegendFields map={map} course={course} change={change} target={target} column={column} />
        <div className="actions">
          <button type="button" className="btn" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="btn primary">
            Done
          </button>
        </div>
      </form>
    </dialog>
  )
}

function LegendFields({ map, course, change, target, column }) {
  const appearance = course.appearance ?? {}
  const legend = appearance.legend ?? {}
  const visits = new Map()
  for (const entry of legendEntries(course, map)) {
    if (!visits.has(entry.code)) visits.set(entry.code, [])
    visits.get(entry.code).push(entry)
  }
  const entries = Array.from(visits.values(), (rows) => rows[0])
  function editLegend(patch) {
    change({ ...appearance, legend: { ...legend, ...patch } })
  }
  function editEntry(code, patch) {
    editLegend({ entries: { ...legend.entries, [code]: { ...legend.entries?.[code], ...patch } } })
  }
  return (
    <>
      {(!target || target === 'header') && (
        <>
          <label className="checkRow">
            <input
              type="checkbox"
              checked={legend.visible ?? true}
              onChange={(event) => editLegend({ visible: event.target.checked })}
            />
            Show legend on the map
          </label>
          <label>
            Legend position
            <select
              value={legend.corner ?? ''}
              onChange={(event) => editLegend({ corner: event.target.value || null })}
            >
              <option value="">Automatic</option>
              {Object.entries(legendCorners).map(([corner, label]) => (
                <option key={corner} value={corner}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Legend title
            <input
              value={legend.title ?? defaultLegendTitle(map)}
              maxLength={maxLegendTitle}
              onChange={(event) => editLegend({ title: event.target.value })}
            />
          </label>

          {target === 'header' &&
            entries
              .filter((entry) => entry.hidden)
              .map(({ code }) => (
                <button
                  key={code}
                  type="button"
                  className="btn"
                  onClick={() => editEntry(code, { hidden: false })}
                >
                  Show {code}
                </button>
              ))}
        </>
      )}
      {(!target || target === 'start') &&
        course.points.filter((p) => p.type === 'start').length === 1 && (
          <div className="legendStart">
            {!target && <strong>Start</strong>}
            <SymbolPicker
              label="Start"
              symbols={startSymbols(course, map)}
              initialColumn={column}
              manual={legend.start !== undefined}
              change={(start) => editLegend({ start })}
            />
            {!course.overview && (
              <label>
                Timed start to triangle (m)
                <input
                  inputMode="numeric"
                  pattern="[1-9][0-9]{0,4}"
                  maxLength={5}
                  placeholder="Optional"
                  value={legend.startDistance ?? ''}
                  onChange={(e) => editLegend({ startDistance: e.target.value || undefined })}
                />
              </label>
            )}
          </div>
        )}
      <div className="legendEntries">
        {entries
          .filter((entry) => !target || entry.code === target)
          .map(({ code, description, hidden, symbols }) => (
            <div key={code} className="legendEntry">
              {!target && <strong>Control {code}</strong>}
              <SymbolPicker
                label={'Control ' + code}
                symbols={symbols}
                initialColumn={column}
                manual={legend.entries?.[code]?.symbols !== undefined}
                change={(symbols) => editEntry(code, { symbols })}
              />
              <label>
                <input
                  aria-label={'Control ' + code + ' description'}
                  value={description}
                  placeholder="Description"
                  maxLength={maxDescription}
                  onChange={(event) => editEntry(code, { description: event.target.value })}
                />
              </label>
              <label className="checkRow">
                <input
                  type="checkbox"
                  checked={hidden}
                  onChange={(event) => editEntry(code, { hidden: event.target.checked })}
                />
                Hide {code}
              </label>
              {!course.overview &&
                visits.get(code).map((row) => (
                  <InstructionPicker
                    key={row.visit}
                    entry={row}
                    value={legend.entries?.[code]?.instructions?.[row.visit]}
                    change={(value) => {
                      const next = { ...legend.entries?.[code]?.instructions }
                      if (value) next[row.visit] = value
                      else delete next[row.visit]
                      editEntry(code, { instructions: next })
                    }}
                  />
                ))}
            </div>
          ))}
      </div>
      {(!target || target === 'finish') &&
        !course.overview &&
        course.points.at(-1)?.type === 'finish' && (
          <label>
            Route to finish
            <select
              value={legend.finish ?? 'plain'}
              onChange={(event) => editLegend({ finish: event.target.value })}
            >
              {Object.entries(finishRoutes).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
    </>
  )
}

export default function AppearanceSettings({ course, map, change }) {
  const appearance = course.appearance ?? {}
  const legend = appearance.legend ?? {}
  return (
    <>
      <details className="printDetails" open>
        <summary>Control symbols</summary>
        {Object.entries(dimensions).map(([key, { label, min, max, initial }]) => (
          <label key={key} className="sizeSetting">
            <span>{label}</span>
            <div className="sizeInputs">
              <input
                aria-label={label}
                type="range"
                min={min}
                max={max}
                step="0.05"
                value={appearance[key] ?? initial}
                onChange={(event) => change({ ...appearance, [key]: event.target.valueAsNumber })}
              />
              <output>{appearance[key] ?? initial} mm</output>
            </div>
          </label>
        ))}
        <button
          type="button"
          className="printReset"
          onClick={() => change({ ...appearance, diameter: undefined, numberSize: undefined })}
        >
          Reset sizes
        </button>
        {!course.overview && (
          <label className="checkRow">
            <input
              type="checkbox"
              checked={appearance.autoCut !== false}
              onChange={(event) =>
                change({ ...appearance, autoCut: event.target.checked ? undefined : false })
              }
            />
            Cut one line where two lines cross
          </label>
        )}
      </details>
      <details className="printDetails">
        <summary>Edit legend</summary>
        <p>
          Check the suggested symbols or select a box from C to H to change it. Use D for the main
          feature. Each change applies to all visits to that code on this page.
        </p>
        <LegendFields map={map} course={course} change={change} />
        <button
          type="button"
          className="printReset"
          onClick={() => change({ ...appearance, legend: undefined })}
        >
          Reset legend
        </button>
      </details>
    </>
  )
}
