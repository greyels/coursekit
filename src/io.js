import { demoMap, demoCourse } from './demo.js'
import { readProject, singleCourse } from './project.js'
import { emptyCourse } from './course.js'

export function download(data, fileName, type) {
  const link = document.createElement('a')
  link.download = fileName
  link.href = URL.createObjectURL(new Blob([data], { type }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

function read(bytes) {
  const url = URL.createObjectURL(new Blob([READER_SOURCE], { type: 'text/javascript' }))
  return new Promise((resolve, reject) => {
    const worker = new Worker(url)
    const stop = () => {
      worker.terminate()
      clearTimeout(timer)
      URL.revokeObjectURL(url)
    }
    const timer = setTimeout(() => {
      stop()
      reject(Error('Map processing timed out. Try a smaller map.'))
    }, 45000)
    worker.onerror = () => {
      stop()
      reject(Error('Unable to process this OCAD file.'))
    }
    worker.onmessage = ({ data }) => {
      stop()
      if (data.error) reject(Error(data.error))
      else resolve(data)
    }
    worker.postMessage(bytes)
  })
}

export function restored(map) {
  try {
    const saved = JSON.parse(localStorage.getItem('coursekit:' + map.key))
    // A demo saved before the demo map or course changed starts again from the new demo.
    if (saved && saved.fingerprint === map.fingerprint) {
      const project = readProject(saved, map)
      if (Number.isFinite(saved.scale) && saved.scale > 1) map.scale = saved.scale
      return project
    }
  } catch {
    /* Storage is optional for local files. */
  }
  return singleCourse(map.key === 'demo' ? demoCourse : emptyCourse('Course 1'))
}

export async function openFile(file) {
  if (!file) {
    const map = demoMap()
    return { map, project: restored(map) }
  }
  const limit = /\.coursekit$/i.test(file.name) ? 140 : 100
  if (file.size > limit * 1024 * 1024) throw Error('Choose a file smaller than ' + limit + ' MB.')
  let project,
    name = file.name.replace(/\.ocd$/i, '')
  if (/\.coursekit$/i.test(file.name)) {
    project = JSON.parse(await file.text())
    if (
      !['coursekit-1', 'coursekit-2'].includes(project?.format) ||
      typeof project.name !== 'string'
    )
      throw Error('Invalid Coursekit project.')
    name = project.name
  } else if (!/\.ocd$/i.test(file.name)) throw Error('Choose an .ocd map or .coursekit project.')
  let map
  if (project && project.data === null) {
    map = demoMap()
  } else {
    const bytes = project
      ? Uint8Array.from(atob(project.data), (ch) => ch.charCodeAt(0)).buffer
      : await file.arrayBuffer()
    const result = await read(bytes)
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    map = { ...result, name, key: hash.join('-'), bytes }
    const url = URL.createObjectURL(new Blob([map.svg], { type: 'image/svg+xml' }))
    try {
      const img = new Image()
      img.src = url
      await img.decode()
    } catch {
      throw Error('The rendered map could not be displayed.')
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  if (project) {
    if (!Number.isFinite(project.scale) || project.scale <= 1)
      throw Error('Invalid course or scale in this project.')
    return { map: { ...map, scale: project.scale }, project: readProject(project, map) }
  }
  return { map, project: restored(map) }
}

export function saveProject(map, project) {
  let data = null
  if (map.bytes) {
    const bytes = new Uint8Array(map.bytes),
      parts = []
    for (let i = 0; i < bytes.length; i += 24576)
      parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))))
    data = parts.join('')
  }
  const doc = { format: 'coursekit-2', name: map.name, scale: map.scale, data, ...project }
  download(JSON.stringify(doc), map.name + '.coursekit', 'application/json')
}
