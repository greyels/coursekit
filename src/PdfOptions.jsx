import { useState } from 'react'
import { X, TriangleAlert, Download, Check } from 'lucide-react'
import { complete, allControls } from './project.js'
import { layout, printPlan, areaFromPlan, cropWarning } from './print.js'
import PrintPreview, { fitPage, PreviewZoom } from './PrintPreview.jsx'
import { validAppearance } from './appearance.js'
import AppearanceSettings from './Legend.jsx'

export default function PdfOptions({ map, project, submit, close, view, showAppearance }) {
  const { courses, active } = project
  const ready = courses.filter(complete)
  const [preview, setPreview] = useState(fitPage)
  const [panel, setPanel] = useState(showAppearance ? 'style' : 'layout')
  const [scope, setScope] = useState(project.showAll ? 'overview' : 'current')
  const [selected, setSelected] = useState(project.showAll ? 'overview' : active)
  const [includeSites, setIncludeSites] = useState(false)
  const [appearances, setAppearances] = useState({})
  const [areas, setAreas] = useState({})
  const [accepted, setAccepted] = useState(false)
  const [sync, setSync] = useState(true)
  const pages = scope === 'overview' ? [] : scope === 'all' ? ready : [courses[active]]
  function pageItem(id, course) {
    return { id, course: id in appearances ? { ...course, appearance: appearances[id] } : course }
  }
  const items = pages.map((c) => pageItem(courses.indexOf(c), c))
  if (scope === 'overview' || includeSites) {
    const source =
      scope === 'overview'
        ? courses.map((c, id) => pageItem(id, c).course)
        : items.map((item) => item.course)
    items.push(pageItem('overview', allControls({ ...project, courses: source })))
  }
  const plans = items.map(({ id, course }) => {
    const area = id in areas ? areas[id] : course.printArea
    try {
      if (!validAppearance(course.appearance))
        throw Error(course.name + ' needs a valid distance in metres. Check Edit legend.')
      const plan = printPlan(map, course, area)
      return { id, course, area, plan, warning: cropWarning(plan) }
    } catch (e) {
      return { id, course, area, error: e.message }
    }
  })
  const current = plans.find((p) => p.id === selected) || plans[0]
  const { id, area, plan } = current
  function changeAppearance(appearance) {
    setAppearances((previous) => ({ ...previous, [id]: appearance }))
    setAccepted(false)
  }
  const warnings = plans.filter((p) => p.warning)
  const invalid = Object.entries(appearances).find(([, style]) => !validAppearance(style))
  const error =
    plans.find((p) => p.error)?.error ??
    (invalid &&
      'Check the route distance for ' +
        (courses[invalid[0]]?.name ?? 'All controls') +
        ' in Symbols and legend.')
  const scales = [
    ...new Set(
      [map.scale, 4000, 5000, 7500, 10000, 15000, 20000, 25000, area?.scale].filter(Boolean),
    ),
  ].sort((a, b) => a - b)
  function adjust(changes, all = false) {
    const updates = { ...areas }
    for (const entry of all ? plans : [current]) {
      if (!entry.plan) continue
      const next = { ...areaFromPlan(entry.plan), ...changes }
      if (!entry.area && changes.dir) next.scale = 0
      if (!next.scale || next.dir === 'auto') {
        const auto = layout(map, entry.course, next.dir)
        if (!next.scale) Object.assign(next, areaFromPlan(auto))
        if (next.dir === 'auto') next.dir = auto.dir
      }
      updates[entry.id] = next
    }
    setAreas(updates)
    setAccepted(false)
  }
  function reset() {
    setAreas({ ...areas, [id]: null })
    setAccepted(false)
  }
  function finish(download) {
    const changes = plans.filter((p) => p.id in areas)
    // Save an automatic frame explicitly when the user asks for an image crop.
    if (!download && !Object.keys(appearances).length && !(id in areas) && !area && plan)
      changes.push({ ...current, area: areaFromPlan(plan) })
    const next = { ...project, courses: courses.slice() }
    for (const entry of changes) {
      if (entry.id === 'overview') next.overviewArea = entry.area
      else next.courses[entry.id] = { ...entry.course, printArea: entry.area }
    }
    for (const [pageId, appearance] of Object.entries(appearances)) {
      if (pageId === 'overview') next.overviewAppearance = appearance
      else next.courses[pageId] = { ...next.courses[pageId], appearance }
    }
    const updated = changes.length || Object.keys(appearances).length
    submit(download ? plans.map((p) => p.plan) : null, updated ? next : null)
  }
  const blocked = !!error || (warnings.length > 0 && !accepted)
  return (
    <form
      className="printForm"
      onSubmit={(e) => {
        e.preventDefault()
        if (!blocked) finish(true)
      }}
    >
      <div className="printHeading flex">
        <h2>Print area</h2>
        {plan && <PreviewZoom preview={preview} setPreview={setPreview} />}
        <button type="button" className="icon" aria-label="Close preview" onClick={close}>
          <X />
        </button>
      </div>
      <div className="printBody">
        {plan ? (
          <PrintPreview
            preview={preview}
            setPreview={setPreview}
            key={id}
            map={map}
            plan={plan}
            change={adjust}
            reset={reset}
            view={view}
          />
        ) : (
          <div />
        )}
        <div className="printOptions">
          <div className="printTabs" aria-label="Print settings">
            <button
              type="button"
              aria-pressed={panel === 'layout'}
              onClick={() => setPanel('layout')}
            >
              Layout
            </button>
            <button
              type="button"
              aria-pressed={panel === 'style'}
              onClick={() => setPanel('style')}
            >
              Symbols and legend
            </button>
          </div>
          {panel === 'layout' ? (
            <>
              <p>
                Scroll or pinch to zoom the preview. Choose <b>Fit page</b> to drag the map inside
                the frame.
              </p>
              <label>
                Pages
                <select
                  value={scope}
                  onChange={(e) => {
                    setScope(e.target.value)
                    setSelected(e.target.value === 'overview' ? 'overview' : active)
                    setAccepted(false)
                  }}
                >
                  <option value="current">
                    {project.showAll ? courses[active].name : 'Current course'}
                  </option>
                  <option value="overview">All controls</option>
                  <option value="all" disabled={!ready.length}>
                    All complete courses ({ready.length})
                  </option>
                </select>
              </label>
              {scope === 'all' && ready.length < courses.length && (
                <p>
                  Skipped incomplete courses (
                  {courses
                    .filter((c) => !complete(c))
                    .map((c) => c.name)
                    .join(', ')}
                  ).
                </p>
              )}
              <div className="pageList">
                {plans.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className="flex"
                    aria-pressed={id === item.id}
                    onClick={() => setSelected(item.id)}
                  >
                    <strong>{item.course.name}</strong>
                    {(item.warning || item.error) && <TriangleAlert />}
                    {item.plan && (
                      <span>
                        {item.plan.dir} &nbsp; 1:{item.plan.denominator.toLocaleString('en-US')}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              {scope !== 'overview' && (
                <label className="checkRow">
                  <input
                    type="checkbox"
                    checked={includeSites}
                    onChange={(e) => {
                      setIncludeSites(e.target.checked)
                      setAccepted(false)
                      if (!e.target.checked && id === 'overview') setSelected(active)
                    }}
                  />
                  Include a page with all control codes
                </label>
              )}
              <div className="pdfSettings">
                <label>
                  Orientation
                  <select
                    value={area?.dir || 'auto'}
                    onChange={(e) => adjust({ dir: e.target.value }, sync)}
                  >
                    <option value="auto">Automatic</option>
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </label>
                <label>
                  Print scale
                  <select
                    value={area?.scale || 0}
                    onChange={(e) => adjust({ scale: +e.target.value }, sync)}
                  >
                    <option value="0">Automatic</option>
                    {scales.map((n) => (
                      <option key={n} value={n}>
                        1:{n.toLocaleString('en-US')}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {plans.length > 1 && (
                <label className="checkRow">
                  <input
                    type="checkbox"
                    checked={sync}
                    onChange={(e) => setSync(e.target.checked)}
                  />
                  Apply orientation and scale changes to all pages
                </label>
              )}
            </>
          ) : (
            <>
              <label>
                Page to edit
                <select
                  value={id}
                  onChange={(event) => {
                    const value = event.target.value
                    setSelected(value === 'overview' ? value : Number(value))
                  }}
                >
                  {plans.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.course.name}
                    </option>
                  ))}
                </select>
              </label>
              <AppearanceSettings
                key={id}
                map={map}
                course={current.course}
                change={changeAppearance}
              />
            </>
          )}
          {error && <p role="alert">{error}</p>}
          {!!warnings.length && (
            <div className="cropAlert">
              {warnings.map((item) => (
                <div key={item.id}>
                  <strong>{item.course.name}</strong> {item.warning}
                </div>
              ))}
              <label className="checkRow">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                />
                Allow cropping course details
              </label>
            </div>
          )}
          <p>
            {id in areas && !area
              ? 'Reset restores automatic PDF framing and full map images.'
              : 'Save the area for PDF, PNG and SVG. The project keeps the full map.'}{' '}
            Print A4 at 100%.
          </p>
        </div>
      </div>
      <div className="actions">
        <button type="button" className="btn" onClick={close}>
          Cancel
        </button>
        <button type="button" className="btn" onClick={() => finish(false)} disabled={blocked}>
          <Check />
          {Object.keys(appearances).length ? 'Save changes' : 'Save area'}
        </button>
        <button type="submit" className="btn primary" disabled={blocked}>
          <Download />
          Download PDF
        </button>
      </div>
    </form>
  )
}
