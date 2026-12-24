import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Crop,
  SlidersHorizontal,
  Copy,
  Printer,
  ListPlus,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  Download,
  Ellipsis,
  FileCode2,
  FilePlus2,
  Flag,
  FolderOpen,
  GripVertical,
  Image,
  Map as MapIcon,
  Menu,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  Route,
  Save,
  Scissors,
  Trash2,
  Undo2,
  X,
  LocateFixed,
  HardDrive,
  Settings2,
  TriangleAlert,
  MousePointer2,
} from 'lucide-react'
import {
  allControls,
  controlPool,
  removeCourse,
  removeVisit,
  replaceCourse,
  complete,
  changeSite,
  sameSite,
  singleCourse,
} from './project.js'
import PdfOptions from './PdfOptions.jsx'
import { exportPdf } from './print.js'
import { canvasLayers, MapView, SymbolIcon, exportImage, exportVector } from './Map.jsx'
import { demoMap, demoCourse } from './demo.js'
import { openFile, restored, saveProject, download } from './io.js'
import { controls, emptyCourse, legs, total, place, iofXml } from './course.js'

const demo = demoMap()
const defaultProject = restored(demo)
const label = (p) =>
  p.type === 'control' ? 'Control ' + p.code : p.type === 'start' ? 'Start' : 'Finish'
const icon = (name, Icon, action, disabled = false) => (
  <button
    type="button"
    className="icon"
    title={name}
    aria-label={name}
    onClick={action}
    disabled={disabled}
  >
    <Icon />
  </button>
)

function Logo() {
  return (
    <div className="logo">
      <svg viewBox="0 0 36 36" width="36" height="36" fill="none">
        <rect x="2" y="2" width="32" height="32" rx="8" fill="#fa5b25" />
        <path d="M8 9 18 12 28 8V26L18 29 8 26Z" fill="#fff" />
        <path d="M8 26 18 18 28 8 18 12 8 9Z" fill="#fc6028" />
        <path d="M18 12V29L28 26V8Z" fill="#c44418" opacity=".18" />
        <path
          d="M8 9 18 12 28 8V26L18 29 8 26Z"
          stroke="#fff"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
      <span>Coursekit</span>
    </div>
  )
}

function App() {
  const [map, setMap] = useState(demo)
  const [history, setHistory] = useState({ past: [], now: defaultProject, future: [] })
  const { past, now: project, future } = history
  const { courses, active } = project
  const isAll = !!project.showAll
  const course = isAll ? allControls(project) : courses[active]
  const pool = controlPool(courses)
  const activeSites = new Set(controls(course).map((p) => p.code))
  const available = [...pool.values()].filter((p) => !activeSites.has(p.code))
  const [pending, setPending] = useState(null)
  const { points } = course
  const [tool, changeTool] = useState('select')
  const [selected, select] = useState(null)
  const [after, setAfter] = useState(null)
  const [focus, setFocus] = useState(null)
  const [modal, setModal] = useState('')
  const printDialog = modal === 'pdf' || modal === 'appearance'
  const [menu, setMenu] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [saved, setSaved] = useState(true)
  const [drawer, setDrawer] = useState(false)
  const [over, setOver] = useState(null)
  const [dropping, setDropping] = useState(false)
  const mapView = useRef(null)
  const input = useRef(),
    dragIndex = useRef(),
    list = useRef(),
    dialog = useRef()
  const lengths = isAll ? [] : legs(points, map),
    km = total(lengths) / 1000
  const count = controls(course).length
  const done = !isAll && complete(course)
  const point = points[selected]
  const isDemo = map.key === 'demo'
  const close = () => {
    setPending(null)
    setModal('')
    setError('')
    setMenu('')
  }
  function show(name) {
    setMenu('')
    setError('')
    setModal(name)
  }
  function toggle(name) {
    setMenu(menu === name ? '' : name)
  }
  function choose(key) {
    changeTool(key)
    setMenu('')
    select(null)
    setAfter(null)
    setError('')
    setDrawer(false)
  }
  function switchTo(index) {
    const showAll = index === 'overview'
    setHistory({ ...history, now: { ...project, active: showAll ? active : index, showAll } })
    choose('select')
    setFocus(showAll ? { all: true } : null)
    list.current.parentNode.scrollTop = 0
  }
  function commit(next) {
    setHistory({ past: [...past.slice(-99), project], now: next, future: [] })
  }
  function update(next) {
    if (isAll) return
    commit(replaceCourse(project, { ...course, points: next }))
  }
  function move(next) {
    const index = next.findIndex((p, i) => p !== points[i])
    const site = next[index]
    if (site?.type !== 'control') return update(next)
    const changed = changeSite(project, site.code, site)
    const used = courses.filter((c) => controls(c).some((q) => q.code === site.code))
    if (used.length === 1) return commit(changed)
    setPending({ changed, site, used })
    show('move')
  }
  function changeAppearance(appearance) {
    commit(
      isAll
        ? { ...project, overviewAppearance: appearance }
        : replaceCourse(project, { ...course, appearance }),
    )
  }
  function changeGaps(i, gaps) {
    const p = points[i]
    const next = gaps.length ? gaps : undefined
    // All visits to a control on all courses show the same gaps.
    if (p.type === 'control') commit(changeSite(project, p.code, { gaps: next }))
    else update(points.map((q) => (q === p ? { ...q, gaps: next } : q)))
  }
  function cut() {
    close()
    setDrawer(false)
    setFocus({ i: selected, close: true })
    changeTool('cut')
  }
  function resetNumber(code) {
    const numbers = { ...course.appearance.numbers }
    delete numbers[code]
    changeAppearance({ ...course.appearance, numbers })
    close()
  }
  // The selected symbol in another state of the project, if it is still at the same place.
  function samePoint(state) {
    if (!state || !point || state.active !== active || !!state.showAll !== isAll) return null
    const other = (isAll ? allControls(state) : state.courses[active]).points[selected]
    const same = other?.type === point.type && other.code === point.code && sameSite(other, point)
    return same ? other : null
  }
  // The cut tool stays open, so that several cuts can be undone one after the other.
  function afterStep(state) {
    if (tool !== 'cut' || !samePoint(state)) choose('select')
  }
  const beforeCut = tool === 'cut' ? samePoint(past.at(-1)) : null
  const canUndoCut = !!beforeCut && beforeCut.gaps !== point.gaps
  function undo() {
    if (!past.length) return
    setHistory({ past: past.slice(0, -1), now: past.at(-1), future: [project, ...future] })
    afterStep(past.at(-1))
  }
  function redo() {
    if (!future.length) return
    setHistory({ past: [...past, project], now: future[0], future: future.slice(1) })
    afterStep(future[0])
  }
  function edit(i) {
    select(i)
    if (isAll && points[i].type !== 'control') return
    show('point')
  }
  function remove(i) {
    if (isAll) return
    commit(removeVisit(project, i))
    select(null)
    close()
  }
  function reorder(from, to) {
    if (from === to || points[from]?.type !== 'control' || points[to]?.type !== 'control') return
    const next = points.slice()
    next.splice(to, 0, ...next.splice(from, 1))
    update(next)
    select(to)
    close()
  }
  function add(pos, at = after, type = pos.code ? 'control' : tool) {
    if (isAll) return
    if (points.length >= 1000 && (type === 'control' || !points.some((p) => p.type === type))) {
      setError('The course has reached 1,000 points.')
      return
    }
    if (
      type === 'control' &&
      pos.code &&
      points[at ?? points.length - 1 - Number(points.at(-1)?.type === 'finish')]?.code === pos.code
    )
      return setError('This control already comes immediately before that position.')
    let next
    try {
      next = place(points, type, pos, at, pool)
    } catch (e) {
      return setError(e.message)
    }
    setError('')
    update(next)
    if (type === 'start') choose(count ? 'select' : 'control')
    if (type === 'finish' || at != null) choose('select')
    const i =
      type === 'start'
        ? 0
        : type === 'finish'
          ? next.length - 1
          : Math.min(
              at == null ? next.length : at + 1,
              next.length - 1 - Number(next.at(-1)?.type === 'finish'),
            )
    select(i)
    requestAnimationFrame(() => list.current?.children[i]?.scrollIntoView({ block: 'nearest' }))
  }
  async function load(file) {
    close()
    setBusy('Reading map...')
    try {
      const result = await openFile(file)
      const missing = !(result.map.scale > 1 && Number.isFinite(result.map.scale))
      if (missing) result.map.scale = 10000
      setMap(result.map)
      setHistory({
        past:
          result.map.key === map.key && file?.name.toLowerCase().endsWith('.coursekit')
            ? [project]
            : [],
        now: result.project,
        future: [],
      })
      setFocus(null)
      choose(
        result.project.showAll || result.project.courses[result.project.active].points.length
          ? 'select'
          : 'start',
      )
      if (missing) show('missing')
      else if (result.map.warnings)
        setError('Some map symbols could not be read. Check the map before use.')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  function open() {
    setMenu('')
    input.current.click()
  }
  async function output(type, plans) {
    close()
    try {
      if (type === 'project') saveProject(map, project)
      if (type === 'pdf') {
        setBusy('Preparing A4 PDF...')
        await exportPdf(map, plans, canvasLayers, setBusy)
      }
      if (type === 'xml') download(iofXml(course, map), course.name + '.xml', 'application/xml')
      if (type === 'svg') exportVector(map, course)
      if (type === 'png') {
        setBusy('Preparing PNG...')
        await new Promise((resolve) => setTimeout(resolve, 30))
        await exportImage(map, course)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  useEffect(() => {
    try {
      localStorage.setItem(
        'coursekit:' + map.key,
        JSON.stringify({ ...project, scale: map.scale, fingerprint: map.fingerprint }),
      )
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }, [map, project])
  useEffect(() => {
    if (modal) dialog.current?.showModal()
  }, [modal])
  // The cut tool works on the selected symbol only.
  useEffect(() => {
    if (tool === 'cut' && !point) changeTool('select')
  }, [tool, point])
  useEffect(() => {
    function key(e) {
      if (modal || busy || e.target.closest?.('.legendDialog')) return
      if (e.key === 'Escape') {
        choose('select')
        setError('')
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        output('project')
      }
      if (e.key === 'Delete' && point) remove(selected)
    }
    function dismiss(e) {
      if (!e.target.closest('.menuWrap')) setMenu('')
    }
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', dismiss)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', dismiss)
    }
  })
  function submit(e) {
    e.preventDefault()
    const fields = new FormData(e.target)
    if (['settings', 'new', 'duplicate'].includes(modal)) {
      const name = fields.get('name').trim()
      if (!name) return setError('Enter a course name.')
      if (
        name.toLowerCase() === 'all controls' &&
        !(modal === 'settings' && course.name.toLowerCase() === name.toLowerCase())
      )
        return setError(
          'All controls is the name of the combined map. Choose a different course name.',
        )
      if (
        courses.some(
          (c, i) =>
            (modal !== 'settings' || i !== active) && c.name.toLowerCase() === name.toLowerCase(),
        )
      )
        return setError('Choose a different course name.')
      if (modal !== 'settings') {
        const keep = fields.has('endpoints')
        const includeControls = fields.has('allControls')
        const initial = points.filter((p) => (p.type === 'control' ? includeControls : keep))
        if (initial.length > 1000) return setError('A course can contain up to 1,000 points.')
        const next =
          modal === 'duplicate'
            ? { ...course, name }
            : {
                ...emptyCourse(name),
                pace: courses[active].pace,
                points: initial,
              }
        commit({ ...project, courses: [...courses, next], active: courses.length, showAll: false })
        choose(modal === 'duplicate' || includeControls ? 'select' : keep ? 'control' : 'start')
      } else commit(replaceCourse(project, { ...course, name, pace: +fields.get('pace') }))
    }
    if (modal === 'delete' && courses.length > 1) {
      commit(removeCourse(project))
      choose('select')
    }
    if (modal === 'move') commit(pending.changed)
    if (modal === 'reuse') {
      const site = pool.get(+fields.get('code'))
      close()
      choose('control')
      if (site) add(site)
      return
    }
    if (modal === 'reset') {
      commit(singleCourse(demoCourse))
      choose('select')
    }
    if (modal === 'point' && point.type === 'control') {
      const code = +fields.get('code')
      if (code !== point.code && pool.has(code)) return setError('That code is already in use.')
      if (code !== point.code) {
        const next = changeSite(project, point.code, { code })
        if (isAll) select(allControls(next).points.findIndex((p) => p.code === code))
        commit(next)
      }
    }
    if (modal === 'map' || modal === 'missing') setMap({ ...map, scale: +fields.get('scale') })
    close()
  }
  const action = (Icon, text, fn, disabled = false) => (
    <button type="button" disabled={disabled} onClick={fn}>
      <Icon />
      {text}
    </button>
  )
  const dropdown = (key, children) => menu === key && <div className="menu float">{children}</div>
  const stat = (Icon, title, n, unit) => (
    <div>
      <span>
        <Icon />
        {title}
      </span>
      <b>{n}</b>
      {unit && <small> {unit}</small>}
    </div>
  )
  const titles = {
    duplicate: 'Duplicate course',
    delete: 'Delete course?',
    reuse: 'Reuse a control',
    move: 'Move shared control?',
    point: point && label(point),
    new: 'New course',
    settings: 'Course settings',
    help: 'Planning a course',
    reset: 'Restore demo course?',
    map: 'Map settings',
    missing: 'Confirm the map scale',
  }
  return (
    <div
      className="app"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDropping(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDropping(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDropping(false)
        if (!busy && e.dataTransfer.files.length) load(e.dataTransfer.files[0])
      }}
    >
      <header>
        <button
          className="mobileToggle"
          aria-label="Course panel"
          onClick={() => setDrawer(!drawer)}
        >
          {drawer ? <X /> : <Menu />}
        </button>
        <Logo />
        <div className="divider" />
        <div className="menuWrap mapName">
          <button onClick={() => toggle('map')}>
            <MapIcon />
            <strong>{map.name}</strong>
            {isDemo && <span className="demo">Demo</span>}
            <ChevronDown size={15} />
          </button>
          {dropdown(
            'map',
            <>
              {action(Settings2, 'Map settings', () => show('map'))}
              {action(FolderOpen, 'Open map or project', open)}
              {!isDemo && action(MapIcon, 'Open demo map', () => load())}
            </>,
          )}
        </div>
        <div className="spacer" />
        <div className="history">
          {icon('Undo', Undo2, undo, !past.length)}
          {icon('Redo', Redo2, redo, !future.length)}
        </div>
        <div className="divider right" />
        <div className="help">{icon('Help', CircleHelp, () => show('help'))}</div>
        <input
          hidden
          ref={input}
          type="file"
          accept=".ocd,.coursekit"
          onChange={(e) => {
            if (e.target.files.length) load(e.target.files[0])
            e.target.value = ''
          }}
        />
        <button className="open btn" onClick={open} aria-label="Open map">
          <FolderOpen />
          <span>Open map</span>
        </button>
        <div className="menuWrap">
          <button className="primary btn" onClick={() => toggle('export')}>
            <Download />
            Export
            <ChevronDown size={15} />
          </button>
          {dropdown(
            'export',
            <>
              {action(Save, 'Save project', () => output('project'))}
              {action(Crop, course.printArea ? 'Edit print area' : 'Set print area', () =>
                show('pdf'),
              )}
              {action(Printer, 'A4 PDF', () => show('pdf'))}
              {action(SlidersHorizontal, 'Symbols and legend', () => show('appearance'))}
              {action(Image, 'Map with course (.png)', () => output('png'))}
              {action(MapIcon, 'Vector map (.svg)', () => output('svg'))}
              {action(FileCode2, 'IOF XML 3.0', () => output('xml'), !done)}
              {course.printArea && <small>PNG and SVG use the saved print area.</small>}
              {!done && (
                <small>
                  {isAll
                    ? 'Select an ordered course to export XML.'
                    : 'XML needs a start, control and finish.'}
                </small>
              )}
            </>,
          )}
        </div>
      </header>
      <div className="workspace">
        {drawer && (
          <button className="backdrop" aria-label="Close panel" onClick={() => setDrawer(false)} />
        )}
        <aside className={drawer ? 'shown' : ''}>
          <div className="courseHead">
            <div className="flex">
              <div className="menuWrap coursePicker">
                <button
                  className="picker"
                  aria-label="Switch course"
                  aria-expanded={menu === 'switch'}
                  onClick={() => toggle('switch')}
                >
                  <span>{course.name}</span>
                  <ChevronDown />
                </button>
                {dropdown(
                  'switch',
                  <>
                    <small>Courses on this map ({courses.length})</small>
                    <button
                      type="button"
                      className={isAll ? 'chosen' : ''}
                      onClick={() => switchTo('overview')}
                    >
                      <Flag /> All controls {isAll && <Check />}
                    </button>
                    <div className="courseList">
                      {courses.map((c, i) => (
                        <button
                          type="button"
                          key={i}
                          onClick={() => switchTo(i)}
                          aria-label={
                            c.name.toLowerCase() === 'all controls'
                              ? c.name + ' (course)'
                              : undefined
                          }
                          className={!isAll && i === active ? 'chosen' : ''}
                        >
                          <strong>{c.name}</strong>
                          <span>{(total(legs(c.points, map)) / 1000).toFixed(2)} km</span>
                          {!isAll && i === active && <Check />}
                        </button>
                      ))}
                    </div>
                    {action(FilePlus2, 'Add course', () => show('new'))}
                    {!isAll && action(Copy, 'Duplicate course', () => show('duplicate'))}
                  </>,
                )}
              </div>
              {!isAll && icon('Edit course', Pencil, () => show('settings'))}
              <div className="spacer" />
              <div className="menuWrap">
                {icon('Course options', Ellipsis, () => toggle('course'))}
                {dropdown(
                  'course',
                  <>
                    {action(FilePlus2, 'New course', () => show('new'))}
                    {!isAll && action(Copy, 'Duplicate course', () => show('duplicate'))}
                    {!isAll &&
                      action(Trash2, 'Delete course', () => show('delete'), courses.length === 1)}
                    {!isAll && action(Settings2, 'Course settings', () => show('settings'))}
                    {action(Settings2, 'Map settings', () => show('map'))}
                    {isDemo && action(RotateCcw, 'Restore demo', () => show('reset'))}
                    {action(CircleHelp, 'Help', () => show('help'))}
                  </>,
                )}
              </div>
            </div>
            <div className="stats">
              {isAll
                ? stat(Route, 'Courses', courses.length)
                : stat(Route, 'Distance', km.toFixed(2), 'km')}
              {stat(Flag, 'Controls', count)}
              {!isAll && stat(Clock3, 'Est. time', Math.round(course.pace * km), 'min')}
            </div>
          </div>
          <div className="listHead flex">
            <h2>{isAll ? 'Control sites' : 'Control sequence'}</h2>
            <span>{isAll ? 'Used by' : 'Leg distance'}</span>
          </div>
          <div className="sequence">
            <div ref={list} className={isAll ? 'sites' : undefined}>
              {points.map((p, i) => (
                <div
                  className={
                    'row ' + (selected === i ? 'selected ' : '') + (over === i ? 'over' : '')
                  }
                  key={i}
                  onDragOver={(e) => {
                    if (p.type === 'control' && dragIndex.current != null) {
                      e.preventDefault()
                      setOver(i)
                    }
                  }}
                  onDrop={(e) => {
                    if (dragIndex.current != null) {
                      e.preventDefault()
                      reorder(dragIndex.current, i)
                    }
                    setOver(null)
                  }}
                >
                  {!isAll && (
                    <span
                      className="grip"
                      draggable={p.type === 'control'}
                      title={p.type === 'control' ? 'Drag to reorder' : ''}
                      onDragStart={(e) => {
                        dragIndex.current = i
                        e.dataTransfer.setData('text/plain', String(i))
                      }}
                      onDragEnd={() => {
                        dragIndex.current = null
                        setOver(null)
                      }}
                    >
                      {p.type === 'control' && <GripVertical />}
                    </span>
                  )}
                  <button
                    className="entry"
                    onClick={() => {
                      choose('select')
                      select(i)
                      setFocus({ i })
                    }}
                    title="Center on map"
                  >
                    <SymbolIcon
                      type={p.type}
                      number={
                        !isAll && p.type === 'control'
                          ? i + Number(points[0].type !== 'start')
                          : null
                      }
                    />
                    <strong>{label(p)}</strong>
                    {isAll ? (
                      <span className="siteNames" title={course.sites[p.code]?.names.join(', ')}>
                        {course.sites[p.code]?.names.join(', ')}
                      </span>
                    ) : (
                      <span>{i ? Math.round(lengths[i]) + ' m' : '-'}</span>
                    )}
                  </button>
                  {(!isAll || p.type === 'control') &&
                    icon('Edit ' + label(p), Ellipsis, () => edit(i))}
                </div>
              ))}
            </div>
            {!points.length && (
              <div className="empty">
                <SymbolIcon type="start" />
                {isAll ? (
                  <b>Add points to a course to see them here.</b>
                ) : (
                  <>
                    <b>Place your start</b>
                    <span>Choose Start and click on the map. Add controls in running order.</span>
                  </>
                )}
              </div>
            )}
            {!isAll && (
              <div className="addButtons">
                <button className="add" onClick={() => choose('control')}>
                  <Plus />
                  Add control
                </button>
                {pool.size > 0 && (
                  <button
                    className="add reuse"
                    title="Reuse a control"
                    aria-label="Reuse a control"
                    onClick={() => show('reuse')}
                  >
                    <ListPlus />
                    Reuse
                  </button>
                )}
              </div>
            )}
          </div>
          <footer>
            <div className="flex">
              {action(FilePlus2, 'New course', () => show('new'))}
              <span title="All courses on this map in this browser">
                {saved ? <Check /> : <TriangleAlert />}
                {saved ? 'Saved locally' : 'Not saved'}
              </span>
            </div>
          </footer>
        </aside>
        <MapView
          key={map.key}
          {...{ map, points, tool, selected, select, add, edit, focus }}
          move={move}
          available={available}
          course={course}
          setTool={choose}
          viewRef={mapView}
          areaSet={!!course.printArea}
          onArea={() => show('pdf')}
          onAppearance={changeAppearance}
          onGaps={changeGaps}
          undoCut={canUndoCut ? undo : null}
          onScale={() => show('map')}
        />
      </div>
      {modal && (
        <dialog
          className={printDialog ? 'printDialog' : ''}
          ref={dialog}
          onCancel={(e) => {
            e.preventDefault()
            if (modal !== 'missing') close()
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && modal !== 'missing') close()
          }}
        >
          {printDialog ? (
            <PdfOptions
              showAppearance={modal === 'appearance'}
              map={map}
              project={project}
              close={close}
              view={mapView.current}
              submit={(plans, next) => {
                if (next) commit(next)
                if (plans) output('pdf', plans)
                else close()
              }}
            />
          ) : (
            <form onSubmit={submit}>
              <div className="flex">
                <h2>{titles[modal]}</h2>
                {modal !== 'missing' && icon('Close', X, close)}
              </div>
              {modal === 'help' && (
                <div className="guide">
                  <p>
                    <FolderOpen />
                    Open a map
                  </p>
                  Drop an OCAD 10, 11, 12 or 2018 base map here. Check the scale in Map settings.
                  Linked images and some symbols may be missing.
                  <p>
                    <Route />
                    Plan your course
                  </p>
                  Use New course to add another course. Click the course name to switch. Choose All
                  controls to see each code once across all courses. Use Reuse to share a site or
                  visit it again. Select Start, Control or Finish and click the map. Press Esc to
                  stop placing points. Distances are straight lines. Set your pace in Course
                  settings.
                  <p>
                    <MousePointer2 />
                    Edit and navigate
                  </p>
                  Drag a symbol to move it. Drag a control number to move only the number. Click a
                  symbol and choose Cut circle to show a map detail under it. Click a symbol to edit
                  or delete it. Drag the handles to change the order. Scroll or pinch to zoom. Drag
                  the background to pan.
                  <p>
                    <Crop />
                    Choose the print area
                  </p>
                  Scroll or pinch to inspect the preview. Use Fit page to return to the frame, then
                  drag the map or adjust Print scale. Save the area to use the same frame for PDF,
                  PNG and SVG.
                  <p>
                    <HardDrive />
                    Keep your work
                  </p>
                  This browser saves all courses for the map together. Reopen the same map to
                  continue. Use Export &gt; Save project to keep a separate copy with the original
                  map.
                </div>
              )}
              {modal === 'delete' && (
                <p>
                  Remove {course.name} from this map? The other courses will keep their controls.
                </p>
              )}
              {modal === 'move' && (
                <p>
                  Move control {pending.site.code} on all these courses?{' '}
                  {pending.used.map((c) => c.name).join(', ')}
                </p>
              )}
              {modal === 'reuse' && (
                <label>
                  Control code
                  <select name="code">
                    {[...pool.keys()]
                      .sort((a, b) => a - b)
                      .map((code) => (
                        <option key={code} value={code}>
                          {code} -{' '}
                          {courses
                            .filter((c) => c.points.some((p) => p.code === code))
                            .map((c) => c.name)
                            .join(', ')}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {modal === 'duplicate' && (
                <p>
                  The copy starts with the same sequence. Controls with the same code share a
                  location.
                </p>
              )}
              {['new', 'settings', 'duplicate'].includes(modal) && (
                <>
                  {modal === 'new' && (
                    <p>Add a course on this map. Your other courses stay in the project.</p>
                  )}
                  <label>
                    Course name
                    <input
                      name="name"
                      autoFocus
                      defaultValue={
                        modal === 'new'
                          ? ''
                          : modal === 'duplicate'
                            ? course.name + ' copy'
                            : course.name
                      }
                      placeholder="Course 1"
                      maxLength="60"
                      required
                    />
                  </label>
                  {modal === 'new' &&
                    points.filter((p) => p.type === 'start').length === 1 &&
                    points.filter((p) => p.type === 'finish').length === 1 && (
                      <label className="checkRow">
                        <input type="checkbox" name="endpoints" />
                        Copy the current start and finish
                      </label>
                    )}
                  {modal === 'new' && isAll && count > 0 && (
                    <label className="checkRow">
                      <input type="checkbox" name="allControls" />
                      Include all {count} controls in code order
                    </label>
                  )}
                  {modal === 'settings' && (
                    <label>
                      Estimated pace (min/km)
                      <input
                        name="pace"
                        type="number"
                        step=".1"
                        min="1"
                        max="90"
                        defaultValue={course.pace}
                        required
                      />
                    </label>
                  )}
                </>
              )}
              {modal === 'reset' && (
                <p>This replaces all courses on the demo map with the original practice course.</p>
              )}
              {['map', 'missing'].includes(modal) && (
                <>
                  <p>
                    {map.name} {map.version ? '(OCAD ' + map.version + ')' : '(demo)'}
                  </p>
                  {modal === 'missing' && (
                    <p>Scale data is missing. Enter the correct scale to measure distances.</p>
                  )}
                  <label>
                    Scale denominator (1 to ...)
                    <input
                      name="scale"
                      type="number"
                      min="2"
                      max="10000000"
                      defaultValue={map.scale}
                      required
                    />
                  </label>
                  <p>This changes all distances. The map stays the same.</p>
                </>
              )}
              {modal === 'point' && point && (
                <>
                  {point.type === 'control' && (
                    <label>
                      Control code
                      <input
                        type="number"
                        name="code"
                        min="1"
                        max="9999"
                        defaultValue={point.code}
                        required
                      />
                    </label>
                  )}
                  {isAll && (
                    <p>
                      Used by {course.sites[point.code].names.join(', ')}. Code changes apply to
                      every visit.
                    </p>
                  )}
                  {!isAll &&
                    point.type === 'control' &&
                    courses.flatMap(controls).filter((q) => q.code === point.code).length > 1 && (
                      <p>
                        Changing this code updates every visit on all courses. Deleting removes just
                        this visit.
                      </p>
                    )}
                  <div className="pointActions">
                    {action(LocateFixed, 'Center on map', () => {
                      setFocus({ i: selected })
                      setDrawer(false)
                      close()
                    })}
                    {action(Scissors, point.type === 'start' ? 'Cut triangle' : 'Cut circle', cut)}
                    {point.gaps?.length > 0 &&
                      action(
                        RotateCcw,
                        point.type === 'start' ? 'Reset triangle' : 'Reset circle',
                        () => {
                          changeGaps(selected, [])
                          close()
                        },
                      )}
                    {point.type === 'control' &&
                      course.appearance?.numbers?.[point.code] &&
                      action(RotateCcw, 'Reset number position', () => resetNumber(point.code))}
                    {!isAll && (
                      <>
                        {point.type !== 'finish' &&
                          action(Plus, 'Insert control after', () => {
                            choose('control')
                            setAfter(selected)
                            close()
                          })}
                        {point.type === 'control' && (
                          <>
                            {action(
                              ArrowUp,
                              'Move up',
                              () => reorder(selected, selected - 1),
                              points[selected - 1]?.type !== 'control',
                            )}
                            {action(
                              ArrowDown,
                              'Move down',
                              () => reorder(selected, selected + 1),
                              points[selected + 1]?.type !== 'control',
                            )}
                          </>
                        )}
                        <button type="button" className="danger" onClick={() => remove(selected)}>
                          <Trash2 />
                          Delete {point.type}
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
              {error && <p role="alert">{error}</p>}
              <div className="actions">
                {!['help', 'missing'].includes(modal) && (
                  <button className="btn" type="button" onClick={close}>
                    Cancel
                  </button>
                )}
                <button className="btn primary" type="submit">
                  {modal === 'delete'
                    ? 'Delete course'
                    : modal === 'move'
                      ? 'Move on all courses'
                      : modal === 'reuse'
                        ? 'Add visit'
                        : modal === 'duplicate'
                          ? 'Duplicate'
                          : modal === 'new'
                            ? 'Create course'
                            : modal === 'reset'
                              ? 'Restore'
                              : modal === 'help'
                                ? 'Got it'
                                : 'Done'}
                </button>
              </div>
            </form>
          )}
        </dialog>
      )}
      {error && !modal && (
        <div className="notice float" role="alert">
          <TriangleAlert />
          {error}
          {icon('Dismiss', X, () => setError(''))}
        </div>
      )}
      {(busy || dropping) && (
        <div className="busy">
          <div className="float">{busy || 'Drop an .ocd map or .coursekit project'}</div>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
