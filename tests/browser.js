import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
import { basename } from 'node:path'

const args = process.env.BROWSER_ARGS?.split(' ') || []
const browser = await chromium.launch({ args })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => btn(name).click()
  const file = page.locator('input[type=file]')
  const surface = page.locator('.surface')
  const place = (x, y) => surface.click({ position: { x, y } })
  const count = async (n) => assert.equal(await page.locator('[data-point]').count(), n)
  async function download(name) {
    await click('Export')
    const wait = page.waitForEvent('download', { timeout: 30000 })
    await click(name)
    const result = await wait
    return readFile(await result.path())
  }
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await page.waitForSelector('.surface img')
  await count(9)
  // Point at a leg to add a control between its two ends, with a click or a drag.
  const spot = async (i) => {
    const b = await page.locator(`[data-point="${i}"] circle`).first().boundingBox()
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 3
  const [legStart, legEnd] = [await spot(1), await spot(2)]
  const middle = { x: (legStart.x + legEnd.x) / 2, y: (legStart.y + legEnd.y) / 2 }
  const plus = page.locator('.insertPoint')
  await page.mouse.move(middle.x + 40, middle.y)
  assert.equal(await plus.count(), 0)
  await page.mouse.move(middle.x + 4, middle.y)
  assert.equal(await plus.count(), 1)
  await page.mouse.move(legStart.x, legStart.y)
  assert.equal(await plus.count(), 0)
  await page.mouse.click(middle.x + 4, middle.y)
  await count(10)
  assert.ok(near(await spot(2), middle))
  assert.ok(near(await spot(1), legStart) && near(await spot(3), legEnd))
  await click('Undo')
  await count(9)
  await page.mouse.move(middle.x, middle.y)
  await page.mouse.down()
  await page.mouse.move(middle.x + 60, middle.y + 20, { steps: 5 })
  await count(10)
  await page.mouse.up()
  await count(10)
  assert.ok(near(await spot(2), { x: middle.x + 60, y: middle.y + 20 }))
  assert.ok(near(await spot(1), legStart) && near(await spot(3), legEnd))
  await click('Undo')
  await count(9)
  await click('Add control')
  // A new control at the demo trail intersection has an editable suggestion.
  const image = await surface.locator('img').boundingBox()
  await page.mouse.click(
    image.x + (image.width * (900 - 137)) / 1800,
    image.y + (image.height * (1080 + 27)) / 2160,
  )
  await count(10)
  const row = btn('Edit legend for control 38 (visit 8)')
  await row.click({ position: { x: 57, y: 7 } })
  const popup = page.locator('.legendDialog')
  await popup.getByText('Automatic · Track or path').waitFor()
  assert.equal(await popup.locator('.choiceGrid button').count(), 73)
  await popup.getByLabel('Symbol category').selectOption({ label: 'Vegetation' })
  await popup.getByRole('searchbox').fill('tree')
  await click('Prominent tree')
  await click('Control 38 Appearance or second feature')
  await click('Broad-leaved')
  await click('Control 38 Dimensions or combination')
  await popup.getByLabel('Measurement type').selectOption('size')
  await popup.getByLabel('Metres 1').fill('3')
  await popup.getByLabel('Metres 2').fill('4')
  await click('Set size')
  await click('Control 38 Flag location')
  await click('North-east side')
  await click('Control 38 Other information')
  await click('Manned control')
  await popup.getByLabel('After visit 8').selectOption('flip')
  await popup.getByRole('textbox').fill('Pine tree')
  await click('Done')
  await count(10)
  await page.locator('.editorLegend').getByText('Pine tree').waitFor()
  assert.equal(await page.locator('.editorLegend path[aria-label="Prominent tree"]').count(), 1)
  for (const label of [
    'Broad-leaved',
    'North-east side',
    'Manned control',
    'Map flip',
    'Width × length 3 × 4 m',
  ])
    assert.equal(await page.locator('.editorLegend [aria-label="' + label + '"]').count(), 1, label)
  await row.press('Enter')
  await click('Use automatic symbols')
  await popup.getByText('Automatic · Track or path').waitFor()
  await page.keyboard.press('Escape')
  await popup.waitFor({ state: 'detached' })
  assert.equal(await page.locator('.editorLegend path[aria-label="Prominent tree"]').count(), 1)
  await click('Undo')
  await count(10)
  assert.equal(await page.locator('.editorLegend path[aria-label="Prominent tree"]').count(), 0)
  await click('Edit legend heading')
  await popup.getByLabel('Legend title').fill('Training')
  await click('Done')
  await page.locator('.editorLegend').getByText('Training', { exact: true }).waitFor()
  await click('Undo')
  await click('Undo')
  await count(9)
  await click('Redo')
  await count(10)
  await click('Edit Control 38')
  await page.locator('input[name=code]').fill('51')
  await click('Done')
  await click('Edit Control 51')
  await click('Move up')
  await click('Edit Control 51')
  await click('Delete control')
  await count(9)
  await click('New course')
  await page.locator('input[name=name]').fill('Practice & test')
  await click('Create course')
  await count(0)
  await file.setInputFiles({
    name: 'invalid.ocd',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('bad'),
  })
  await page.getByText(/valid OCAD header/).waitFor()
  await click('Dismiss')
  await count(0)
  if (process.env.TEST_MAP) {
    await file.setInputFiles(process.env.TEST_MAP)
    await page
      .locator('.mapName')
      .getByText(basename(process.env.TEST_MAP, '.ocd'), { exact: true })
      .waitFor()
    if (process.env.TEST_SCALE)
      assert.ok((await page.locator('.scale').innerText()).includes(process.env.TEST_SCALE))
  }
  await place(388, 402)
  await place(501, 270)
  await click('Finish')
  await place(592, 392)
  await count(3)
  const stats = () => page.locator('.stats').innerText()
  const original = await stats()
  const code = process.env.TEST_MAP ? 31 : 38
  await click('Zoom in')
  assert.equal(await stats(), original)
  const center = await page.locator('[data-point="1"] circle').first().boundingBox()
  const x = center.x + center.width / 2,
    y = center.y + center.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 72, y + 31, { steps: 5 })
  await page.mouse.up()
  assert.notEqual(await stats(), original)
  await click('Undo')
  assert.equal(await stats(), original)
  await click('Fit course')
  await click('Fit map')
  const xml = (await download('IOF XML 3.0')).toString()
  assert.ok(xml.includes('<Id>' + code + '</Id>'))
  assert.equal(
    await page.evaluate(
      (text) =>
        new DOMParser().parseFromString(text, 'application/xml').querySelectorAll('CourseControl')
          .length,
      xml,
    ),
    3,
  )
  const svg = (await download('Vector map (.svg)')).toString()
  assert.match(svg, /mm" height="/)
  assert.equal(
    await page.evaluate((text) => {
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
      return doc.querySelectorAll('[data-point]').length
    }, svg),
    3,
  )
  const png = await download('Map with course (.png)')
  assert.equal(png.toString('ascii', 1, 4), 'PNG')
  assert.ok(png.length > 100000)
  const project = await download('Save project')
  await click('Undo')
  await count(2)
  await file.setInputFiles({
    name: 'saved.coursekit',
    mimeType: 'application/json',
    buffer: project,
  })
  await page.locator('[data-point="2"]').waitFor()
  assert.equal(await stats(), original)
  await click('New course')
  await page.locator('input[name=name]').fill('Shared course')
  await page.locator('[name=endpoints]').check()
  await click('Create course')
  await count(2)
  await page.locator('[data-site="' + code + '"]').click()
  await count(3)
  assert.equal(await stats(), original)
  await place(578, 330)
  await click('Reuse a control')
  await page.locator('select[name=code]').selectOption(String(code))
  await click('Add visit')
  assert.equal(await page.locator('.row').count(), 5)
  await page.getByText('1/3', { exact: true }).waitFor()
  await click('Switch course')
  await page
    .locator('.courseList button')
    .nth(process.env.TEST_MAP ? 0 : 1)
    .click()
  assert.equal(await stats(), original)
  await click('Course options')
  await click('Duplicate course')
  await click('Duplicate')
  await click('Course options')
  await click('Delete course')
  await page.locator('dialog').getByRole('button', { name: 'Delete course' }).click()
  await click('Undo')
  await click('Redo')
  await click('Switch course')
  await page
    .locator('.courseList button')
    .nth(process.env.TEST_MAP ? 0 : 1)
    .click()
  const project2 = await download('Save project')
  const doc = JSON.parse(project2.toString())
  assert.equal(doc.courses.length, process.env.TEST_MAP ? 2 : 3)
  assert.equal(doc.courses.at(-1).points[3].code, code)
  await click('Switch course')
  await click('All controls')
  const codes = [
    ...new Set(
      doc.courses
        .flatMap((c) => c.points)
        .map((p) => p.code)
        .filter(Boolean),
    ),
  ].sort((a, b) => a - b)
  const mapCodes = () => surface.locator('[data-label] text').allTextContents()
  assert.deepEqual(await mapCodes(), codes.map(String))
  assert.equal(await surface.locator('g:has(> [data-point]) > line').count(), 0)
  assert.equal(await btn('Add control').count(), 0)
  await click('Edit Control ' + code)
  await page
    .locator('dialog')
    .getByText(/Used by .*Shared course/)
    .waitFor()
  await click('Cancel')
  await page.keyboard.press('Delete')
  assert.deepEqual(await mapCodes(), codes.map(String))
  await click('Edit legend heading')
  await popup.getByLabel('Legend title').fill('All sites')
  await click('Done')
  const overviewDoc = JSON.parse((await download('Save project')).toString())
  assert.equal(overviewDoc.showAll, true)
  assert.deepEqual(overviewDoc.courses, doc.courses)
  assert.equal(overviewDoc.overviewAppearance.legend.title, 'All sites')
  await click('Print area')
  assert.equal(await page.locator('dialog select').first().inputValue(), 'overview')
  assert.equal(await page.locator('.pageList button').count(), 1)
  await click('Close preview')
  await click('New course')
  await page.locator('input[name=name]').fill('All in order')
  await page.locator('[name=allControls]').check()
  await click('Create course')
  assert.equal(await page.locator('.row').count(), codes.length)
  await click('Undo')
  assert.deepEqual(await mapCodes(), codes.map(String))
  await click('Switch course')
  await page.locator('.courseList button').nth(doc.active).click()
  assert.equal(await stats(), original)
  await click('Export')
  await click('A4 PDF')
  await page.locator('dialog select').nth(0).selectOption('all')
  await page.locator('dialog select').nth(1).selectOption('landscape')
  await page.getByLabel('Include a page', { exact: false }).check()
  const pending = page.waitForEvent('download', { timeout: 45000 })
  await click('Download PDF')
  const pdf = await readFile(await (await pending).path())
  const raw = pdf.toString('latin1')
  assert.ok(raw.startsWith('%PDF-1.4'))
  assert.equal(raw.match(/MediaBox \[0 0 841.8898 595.2756\]/g).length, doc.courses.length + 1)
  await file.setInputFiles({
    name: 'multiple.coursekit',
    mimeType: 'application/json',
    buffer: project2,
  })
  await page.locator('.busy').waitFor({ state: 'hidden' })
  await click('Switch course')
  assert.equal(await page.locator('.courseList button').count(), doc.courses.length)
  await click('Switch course')
  // Adjust only the active page, then check every format uses that crop.
  await click('Print area')
  const windowBox = page.locator('.printWindow')
  const dragArea = async (dx, dy) => {
    const b = await windowBox.boundingBox()
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 5 })
    await page.mouse.up()
  }
  await page.locator('dialog select').nth(1).selectOption('portrait')
  await page.locator('dialog select').nth(2).selectOption('15000')
  await dragArea(12, -5)
  const crop = () =>
    windowBox
      .locator('image')
      .evaluate((el) => ['x', 'y', 'width', 'height'].map((k) => el.getAttribute(k)))
  const originalCrop = await crop()
  const fitBox = await windowBox.boundingBox()
  await click('Zoom in preview')
  await click('Zoom in preview')
  const enlarged = await windowBox.boundingBox()
  assert.ok(enlarged.height > fitBox.height * 2)
  await dragArea(0, -60)
  assert.ok((await windowBox.boundingBox()).y < enlarged.y - 40)
  assert.deepEqual(await crop(), originalCrop)
  await click('Zoom out preview')
  await click('Fit page')
  assert.deepEqual(await windowBox.boundingBox(), fitBox)
  await page.mouse.move(fitBox.x + 60, fitBox.y + 70)
  await page.mouse.wheel(0, -120)
  await page
    .locator('.previewTools')
    .getByText(/Drag to inspect/)
    .waitFor()
  assert.ok((await windowBox.boundingBox()).width > fitBox.width)
  assert.deepEqual(await crop(), originalCrop)
  await click('Save area')
  const selectedProject = JSON.parse((await download('Save project')).toString())
  const printArea = selectedProject.courses[selectedProject.active].printArea
  assert.equal(printArea.scale, 15000)
  assert.equal(printArea.dir, 'portrait')
  assert.equal(selectedProject.courses.filter((c) => c.printArea).length, 1)
  await page.reload()
  await page.waitForSelector('.surface img')
  if (process.env.TEST_MAP) {
    await file.setInputFiles(process.env.TEST_MAP)
    await page
      .locator('.mapName')
      .getByText(basename(process.env.TEST_MAP, '.ocd'), { exact: true })
      .waitFor()
  }
  await click('Print area')
  await page.getByText('1:15,000', { exact: true }).first().waitFor({ state: 'attached' })
  await click('Zoom in for print')
  assert.equal(await page.locator('dialog select').nth(2).inputValue(), '12500')
  await page.locator('dialog select').nth(2).selectOption('4000')
  await dragArea(400, 200)
  assert.ok(await btn('Download PDF').isDisabled())
  await page.getByLabel('Allow cropping course details').check()
  assert.ok(await btn('Download PDF').isEnabled())
  await page.keyboard.press('Escape')
  const croppedSvg = (await download('Vector map (.svg)')).toString()
  assert.match(croppedSvg, /width="196mm" height="283mm"/)
  const croppedPng = await download('Map with course (.png)')
  assert.ok(Math.abs(croppedPng.readUInt32BE(16) / croppedPng.readUInt32BE(20) - 196 / 283) < 0.001)
  await click('Print area')
  const cropWait = page.waitForEvent('download')
  await click('Download PDF')
  const croppedPdf = await readFile(await (await cropWait).path())
  assert.match(croppedPdf.toString('latin1'), /MediaBox \[0 0 595.2756 841.8898\]/)
  await click('Print area')
  await click('Reset')
  await click('Save area')
  const resetProject = JSON.parse((await download('Save project')).toString())
  assert.ok(!resetProject.courses[resetProject.active].printArea)
  // Changing the diameter leaves the number size alone. Both persist with the legend.
  await click('Export')
  await click('Symbols and legend')
  const printControl = page.locator('.printWindow > svg [data-point="1"]')
  const printNumber = page.locator('.printWindow > svg [data-label="1"] text')
  const diameter = page.getByRole('slider', { name: 'Control circle diameter', exact: true })
  const numberSize = page.getByRole('slider', { name: 'Control number size', exact: true })
  await diameter.fill('8')
  assert.equal(await printControl.locator('circle').first().getAttribute('r'), '4')
  assert.equal(await printNumber.getAttribute('font-size'), '4.35')
  await numberSize.fill('6')
  assert.equal(await printNumber.getAttribute('font-size'), '6')
  await page.locator('summary').getByText('Edit legend', { exact: true }).click()
  await page.getByLabel('Legend title').fill('Posten')
  await click('Control ' + code + ' Feature')
  await click('Prominent tree')
  const tree = page.locator('.previewLegend path[aria-label="Prominent tree"]')
  assert.equal(await tree.count(), 1)
  await click('Control ' + code + ' Feature')
  await click('Clear')
  assert.equal(await tree.count(), 0)
  await click('Control ' + code + ' Feature')
  await click('Prominent tree')
  await page.locator('.legendEntry').first().getByRole('textbox').fill('Trail junction')
  await page
    .locator('.printWindow > svg > .previewLegend')
    .getByText('Trail junction', { exact: true })
    .waitFor()
  await page.locator('.legendEntry').first().getByRole('checkbox').check()
  assert.equal(await page.locator('.previewLegend').count(), 0)
  await page.locator('.legendEntry').first().getByRole('checkbox').uncheck()
  await click('Save changes')
  await page.locator('.editorLegend').getByText('Trail junction', { exact: true }).waitFor()
  const styleProject = JSON.parse((await download('Save project')).toString())
  const { appearance } = styleProject.courses[styleProject.active]
  assert.equal(appearance.diameter, 8)
  assert.equal(appearance.numberSize, 6)
  assert.equal(appearance.legend.title, 'Posten')
  assert.deepEqual(appearance.legend.entries[code].symbols, { D: 'tree' })
  assert.equal(appearance.legend.entries[code].description, 'Trail junction')
  const fullSvg = (await download('Vector map (.svg)')).toString()
  assert.ok(fullSvg.includes('Trail junction'))
  assert.ok(!fullSvg.includes('legendHit'))
  assert.ok(fullSvg.includes('aria-label="Prominent tree"'))
  const mapUnits = process.env.TEST_MAP ? 100 : 5
  assert.ok(fullSvg.includes('<circle r="' + 4 * mapUnits + '"'))
  assert.ok(fullSvg.includes('font-size="' + 6 * mapUnits + '"'))
  await click('Print area')
  await page
    .locator('.printWindow > svg > .previewLegend')
    .getByText('Trail junction', { exact: true })
    .waitFor()
  const styledWait = page.waitForEvent('download')
  await click('Download PDF')
  const styledPdf = await readFile(await (await styledWait).path())
  assert.ok(styledPdf.toString('latin1').startsWith('%PDF-1.4'))
  await page.setViewportSize({ width: 390, height: 844 })
  const mobileRow = page.locator('.editorLegend [aria-label^="Edit legend for control"]').first()
  await mobileRow.click()
  await popup.waitFor()
  const box = await popup.boundingBox()
  assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 844)
  await popup.getByRole('button', { name: 'Cancel' }).click()
  await click('Print area')
  const mobileFit = await windowBox.boundingBox()
  await click('Zoom in preview')
  assert.ok((await windowBox.boundingBox()).height > mobileFit.height * 1.4)
  assert.ok(
    await page.locator('.printHeading').evaluate((node) => node.scrollWidth === node.clientWidth),
  )
  await click('Fit page')
  await click('Close preview')
  await click('Course panel')
  await click('Edit Control ' + code)
  await click('Close')
  await click('Course panel')
  await click('Fit map')
  await page.goto('about:blank')
  await page.close()
  assert.deepEqual(errors, [])
  if (!process.env.TEST_MAP)
    await Promise.all([checkOverprint(), checkNumbers(), checkGaps(), checkLines()])
  console.log('Browser checks passed.', {
    xml: xml.length,
    png: png.length,
    project: project.length,
  })
} finally {
  await browser.close()
}

// Dark map details must stay visible under the course, and all other colors must
// become the same purple. The legend must stay solid. Check this in every output.
async function checkOverprint() {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const save = async (start) => {
    const wait = page.waitForEvent('download', { timeout: 45000 })
    await start()
    return readFile(await (await wait).path())
  }
  const url = (type, data) => `data:${type};base64,` + data.toString('base64')
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await page.waitForSelector('.surface img')

  // Put every number on the feature in its circle. Some of these features are black.
  await page.evaluate(() => {
    const key = 'coursekit:demo'
    const saved = JSON.parse(localStorage.getItem(key))
    const [course] = saved.courses
    const codes = course.points.filter((p) => p.code).map((p) => [p.code, { x: 0, y: 0 }])
    course.appearance = { numbers: Object.fromEntries(codes) }
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await page.reload()
  await page.waitForSelector('.surface img')

  // The editor: the same view complete, without the course, and with the course on white.
  const style = (css) =>
    page.evaluate((text) => {
      const node = document.getElementById('test') ?? document.createElement('style')
      node.id = 'test'
      node.textContent = text
      document.head.append(node)
    }, css)
  const shot = async (css) => {
    await style(css)
    return url('image/png', await page.locator('.surface').screenshot())
  }
  const floats = '.map > :not(.surface), .editorLegend { visibility: hidden }'
  const white = '.surface img { visibility: hidden } .surface { background: #fff }'
  const editor = {
    full: await shot(floats),
    map: await shot(floats + '.overlay { visibility: hidden }'),
    ink: await shot(floats + white + '[data-label] { visibility: hidden }'),
    numbers: await shot(floats + white + '[data-pass] { visibility: hidden }'),
  }
  await style('')

  // With a saved print area, all files show the same part of the map.
  await click('Print area')
  await click('Save area')
  const menu = (name) =>
    save(async () => {
      await click('Export')
      await click(name)
    })
  const svg = (await menu('Vector map (.svg)')).toString()
  const png = await menu('Map with course (.png)')
  await click('Print area')
  const pdf = await save(() => click('Download PDF'))
  const jpeg = pdf.subarray(
    pdf.indexOf(Buffer.from([0xff, 0xd8, 0xff])),
    pdf.lastIndexOf('endstream'),
  )

  const results = await page.evaluate(
    async ({ editor, svg, png, jpeg }) => {
      const load = async (src) => {
        const img = new Image()
        img.src = src
        await img.decode()
        return img
      }
      const picture = (text) => 'data:image/svg+xml,' + encodeURIComponent(text)
      // Draw a source at 5 pixels per mm. The PDF page has a margin of 7 mm.
      const pixels = async (src, w, h, margin = 0) => {
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        ctx.fillStyle = 'white'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(await load(src), -margin, -margin, w + 2 * margin, h + 2 * margin)
        return ctx.getImageData(0, 0, w, h).data
      }
      const light = (d, i) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]
      const near = (d, i, color, limit) => color.every((c, j) => Math.abs(d[i + j] - c) < limit)
      const compare = (full, map, ink, numbers) => {
        const n = { dark: 0, keptDark: 0, light: 0, purple: 0, onDark: 0, readable: 0 }
        for (let i = 0; i < full.length; i += 4) {
          if (near(numbers, i, [172, 22, 159], 6) && light(map, i) < 70) {
            n.onDark++
            // The purple has a brightness of 82. Its edges mix with the white border.
            if (light(full, i) > 70) n.readable++
          }
          if (!near(ink, i, [172, 22, 159], 6)) continue
          if (light(map, i) < 70) {
            n.dark++
            if (light(full, i) < 70) n.keptDark++
          } else if (light(map, i) > 130) {
            n.light++
            if (near(full, i, [172, 22, 159], 40)) n.purple++
          }
        }
        return n
      }
      const variant = (change) => {
        const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
        change(doc, doc.querySelector('[data-point]').closest('svg'))
        return picture(new XMLSerializer().serializeToString(doc))
      }
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
      const w = 5 * parseFloat(doc.getAttribute('width')),
        h = 5 * parseFloat(doc.getAttribute('height'))
      const map = await pixels(
        variant((_, course) => course.remove()),
        w,
        h,
      )
      const onlyCourse = (doc, course) =>
        [...doc.documentElement.children].forEach((node) => {
          if (node !== course && node.localName === 'svg') node.remove()
        })
      const without = (selector) =>
        variant((doc, course) => {
          onlyCourse(doc, course)
          doc.querySelectorAll(selector).forEach((node) => node.remove())
        })
      const ink = await pixels(without('[data-label]'), w, h)
      const numbers = await pixels(without('[data-pass]'), w, h)
      const legend = [...doc.querySelectorAll('[aria-label="Course legend"]')].map((node) =>
        ['x', 'y', 'width', 'height'].map((key) => 5 * node.getAttribute(key)),
      )[0]
      const legendChanges = (full) => {
        const [x, y, width, height] = legend.map(Math.round)
        let changed = 0
        for (let row = y + 2; row < y + height - 2; row++)
          for (let col = x + 2; col < x + width - 2; col++) {
            const i = 4 * (row * w + col)
            if (Math.abs(light(full, i) - light(ink, i)) > 90) changed++
          }
        return changed / (width * height)
      }
      const result = {}
      for (const [name, src, margin] of [
        ['svg', picture(svg), 0],
        ['png', png, 0],
        ['pdf', jpeg, 35],
      ]) {
        const full = await pixels(src, w, h, margin)
        result[name] = { ...compare(full, map, ink, numbers), legend: legendChanges(full) }
      }
      const { width, height } = await load(editor.full)
      const views = []
      for (const key of ['full', 'map', 'ink', 'numbers'])
        views.push(await pixels(editor[key], width, height))
      result.editor = compare(...views)
      return result
    },
    { editor, svg, png: url('image/png', png), jpeg: url('image/jpeg', jpeg) },
  )
  console.log('Overprint', results)
  for (const [name, n] of Object.entries(results)) {
    assert.ok(n.dark > 20 && n.light > 1000, name + ' has too few pixels to compare')
    assert.ok(n.keptDark > 0.9 * n.dark, name + ' hides dark map details')
    assert.ok(n.purple > 0.9 * n.light, name + ' changes the purple')
    assert.ok(n.onDark > 10, name + ' has no number on a dark object')
    assert.ok(n.readable > 0.9 * n.onDark, name + ' hides a part of a number')
    if (n.legend !== undefined) assert.ok(n.legend < 0.02, name + ' changes the legend')
  }
  if (process.env.SAVE_IMAGES) {
    const { writeFile } = await import('node:fs/promises')
    const out = (name, data) => writeFile(process.env.SAVE_IMAGES + '/' + name, data)
    await Promise.all([
      out('course.svg', svg),
      out('course.png', png),
      out('course.jpg', jpeg),
      out('editor.png', Buffer.from(editor.full.split(',')[1], 'base64')),
    ])
  }
  await context.close()
}

// Drag a control number with the mouse and with touch, then check where it is saved.
async function checkNumbers() {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    hasTouch: true,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const middle = async (locator) => {
    const b = await locator.boundingBox()
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  const near = (a, b, limit = 2) => Math.hypot(a.x - b.x, a.y - b.y) < limit
  const marker = page.locator('.surface [data-point="6"]')
  const label = page.locator('.surface [data-label="6"] text')
  const ring = marker.locator('circle').first()
  const image = page.locator('.surface img')
  const saved = () =>
    page.evaluate(() => {
      const { courses, active, overviewAppearance } = JSON.parse(
        localStorage.getItem('coursekit:demo'),
      )
      return { course: courses[active].appearance?.numbers, overview: overviewAppearance?.numbers }
    })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await image.waitFor()

  const before = { label: await middle(label), ring: await middle(ring), map: await middle(image) }
  const target = { x: before.label.x + 24, y: before.label.y + 31 }
  await page.mouse.move(before.label.x, before.label.y)
  await page.mouse.down()
  await page.mouse.move(target.x, target.y, { steps: 6 })
  assert.ok(near(await middle(label), target), 'the number follows the pointer')
  await page.mouse.up()
  assert.ok(near(await middle(label), target))
  assert.ok(near(await middle(ring), before.ring, 0.5), 'the control stays')
  assert.ok(near(await middle(image), before.map, 0.5), 'the map stays')
  const code = Object.keys((await saved()).course)[0]
  const offset = (await saved()).course[code]

  // The offset stays the same after a reload and when the control moves.
  await page.reload()
  await image.waitFor()
  assert.ok(near(await middle(label), target))
  const from = await middle(ring)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x - 40, from.y + 10, { steps: 6 })
  await page.mouse.up()
  assert.ok(near(await middle(label), { x: target.x - 40, y: target.y + 10 }))
  await click('Undo')

  // The SVG export and the print preview use the same offset in millimeters.
  const wait = page.waitForEvent('download')
  await click('Export')
  await click('Vector map (.svg)')
  const svg = (await readFile(await (await wait).path())).toString()
  const position = await page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
    const place = (name) =>
      doc
        .querySelector(`[data-${name}="6"]`)
        .getAttribute('transform')
        .match(/-?[\d.]+/g)
    const [a, b] = [place('point'), place('label')]
    const unit = doc.querySelector('[data-label="6"] text').getAttribute('font-size') / 4.35
    return [(b[0] - a[0]) / unit, (b[1] - a[1]) / unit]
  }, svg)
  assert.ok(Math.abs(position[0] - offset.x) < 0.01)
  assert.ok(Math.abs(position[1] - offset.y) < 0.01)
  await click('Print area')
  const printed = async (name) => {
    const node = page.locator(`.printWindow [data-${name}="6"]`)
    return Number((await node.getAttribute('transform')).match(/-?[\d.]+/)[0])
  }
  assert.ok(Math.abs((await printed('label')) - (await printed('point')) - offset.x) < 0.01)
  await page.keyboard.press('Escape')

  // The page with all controls has its own positions.
  await click('Switch course')
  await click('All controls')
  await page.locator('.surface [data-label]').first().waitFor()
  const all = page.locator('.surface [data-label] text').first()
  const start = await middle(all)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 12, start.y - 20, { steps: 6 })
  await page.mouse.up()
  assert.ok(near(await middle(all), { x: start.x + 12, y: start.y - 20 }))
  assert.equal(Object.keys((await saved()).overview).length, 1)
  assert.deepEqual((await saved()).course, { [code]: offset })
  await click('Switch course')
  await page.locator('.courseList button').first().click()
  // The other page has changed the view. A reload brings back the first one.
  await page.reload()
  await image.waitFor()

  // Reset one number from the control dialog. A click on the number opens it.
  await page.mouse.click(target.x, target.y)
  await click('Reset number position')
  assert.ok(near(await middle(label), before.label))
  assert.deepEqual((await saved()).course, {})

  // The same drag with a finger.
  const session = await context.newCDPSession(page)
  const touch = (type, p) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] })
  await touch('touchStart', before.label)
  for (let i = 1; i <= 5; i++)
    await touch('touchMove', { x: before.label.x + 5 * i, y: before.label.y + 6 * i })
  await touch('touchEnd')
  assert.ok(near(await middle(label), { x: before.label.x + 25, y: before.label.y + 30 }))
  assert.ok(near(await middle(ring), before.ring, 0.5))
  if (process.env.SAVE_IMAGES)
    await page.locator('.surface').screenshot({ path: process.env.SAVE_IMAGES + '/numbers.png' })
  await context.close()
}

// Cut a control circle, the start and the finish. Check the drawing, saving and exports.
async function checkGaps() {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    hasTouch: true,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const saved = async (i) =>
    (await page.evaluate(() => JSON.parse(localStorage.getItem('coursekit:demo')))).courses.map(
      (course) => course.points[i]?.gaps,
    )
  let ring
  const useRing = (i) => {
    ring = page.locator(`.cutTool [data-cut-point="${i}"] [data-cut="add"] > *`)
    return ring.waitFor()
  }
  // A place on the symbol, in degrees clockwise from north.
  const on = async (angle, reach = 1) => {
    const t = await ring.evaluate((node) => {
      const m = node.getScreenCTM()
      return { x: m.e, y: m.f, r: Number(node.getAttribute('r')) }
    })
    const a = (angle * Math.PI) / 180
    return { x: t.x + reach * t.r * Math.sin(a), y: t.y - reach * t.r * Math.cos(a) }
  }
  const drag = async (angles, reach) => {
    const places = []
    for (const angle of angles) places.push(await on(angle, reach))
    await page.mouse.move(places[0].x, places[0].y)
    await page.mouse.down()
    for (const p of places.slice(1)) await page.mouse.move(p.x, p.y, { steps: 4 })
    await page.mouse.up()
  }
  const close = (gaps, expected) => {
    const flat = (list) => list.flatMap(({ from, to }) => [from, to])
    const [a, b] = [flat(gaps ?? []), flat(expected)]
    assert.equal(a.length, b.length, JSON.stringify(gaps))
    a.forEach((n, i) =>
      assert.ok(Math.abs(((n - b[i] + 540) % 360) - 180) <= 2, JSON.stringify(gaps)),
    )
  }
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await page.waitForSelector('.surface img')
  // A second course uses the same control.
  await click('Switch course')
  await click('Duplicate course')
  await click('Duplicate')

  await page.locator('.surface [data-point="4"] circle').last().click()
  await click('Cut circle')
  await useRing(4)
  await drag([80, 100, 120])
  close((await saved(4))[0], [{ from: 80, to: 120 }])
  assert.deepEqual((await saved(4))[0], (await saved(4))[1], 'both courses show the gap')
  // Counterclockwise over north.
  await drag([20, 0, 340])
  close((await saved(4))[1], [
    { from: 80, to: 120 },
    { from: 340, to: 20 },
  ])
  assert.equal(
    await page.locator('.surface [data-pass="multiply"] [data-point="4"] path').count(),
    1,
  )
  if (process.env.SAVE_IMAGES)
    await page.locator('.map').screenshot({ path: process.env.SAVE_IMAGES + '/gaps.png' })
  // Drag one end, then delete the other gap with its x. A click on the circle changes nothing.
  await drag([120, 140, 160])
  close((await saved(4))[1], [
    { from: 80, to: 160 },
    { from: 340, to: 20 },
  ])
  const inside = await on(0)
  await page.mouse.click(inside.x, inside.y)
  assert.equal((await saved(4))[1].length, 2)
  const cross = (gap) =>
    page.locator(`.cutTool [data-cut-point="4"] [data-cut="delete"][data-gap="${gap}"]`)
  await cross(1).click()
  close((await saved(4))[1], [{ from: 80, to: 160 }])
  // Undo and redo keep the tool open. The button in the bar undoes only cuts.
  const undoCut = page.getByRole('button', { name: 'Undo cut', exact: true })
  await undoCut.click()
  assert.equal((await saved(4))[1].length, 2)
  await click('Redo')
  assert.equal((await saved(4))[1].length, 1)
  for (let i = 0; i < 4; i++) await undoCut.click()
  assert.ok((await saved(4)).every((gaps) => !gaps?.length))
  assert.ok(await undoCut.isDisabled(), 'the course itself is not undone')
  assert.equal(await ring.count(), 1)
  for (let i = 0; i < 3; i++) await click('Redo')
  assert.equal((await saved(4))[1].length, 2)
  // The x beside a gap deletes this gap only.
  await cross(1).click()
  close((await saved(4))[1], [{ from: 80, to: 160 }])
  // The same with a finger.
  const session = await context.newCDPSession(page)
  const touch = (type, p) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] })
  await touch('touchStart', await on(220))
  for (const angle of [230, 245, 260]) await touch('touchMove', await on(angle))
  await touch('touchEnd')
  close((await saved(4))[1], [
    { from: 80, to: 160 },
    { from: 220, to: 260 },
  ])
  await click('Done')
  await page.reload()
  await page.waitForSelector('.surface img')
  assert.equal(await page.locator('.surface [data-point="4"] path').count(), 1)

  // SVG, PNG, PDF and the preview draw the same path.
  const wait = page.waitForEvent('download')
  await click('Export')
  await click('Vector map (.svg)')
  const svg = (await readFile(await (await wait).path())).toString()
  assert.ok(!svg.includes('cutTool'))
  const arcs = await page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
    const path = doc.querySelector('[data-point="4"] path').getAttribute('d')
    return path.split('M').slice(1).length
  }, svg)
  assert.equal(arcs, 2)
  await click('Print area')
  const inked = page.locator('.printWindow [data-pass="multiply"] [data-point="4"] path')
  assert.equal((await inked.getAttribute('d')).split('M').length, 3)
  await page.keyboard.press('Escape')

  // Finish and start. The triangle has no radius, so use pixels from its center.
  await page.locator('.surface [data-point="8"] circle').last().click()
  await click('Cut circle')
  await useRing(8)
  await drag([10, 40, 70])
  close((await saved(8))[1], [{ from: 10, to: 70 }])
  assert.equal(await page.locator('.surface [data-point="8"] path').count(), 2)
  await click('Undo')
  assert.equal(await page.locator('.surface [data-point="8"] path').count(), 0)
  await click('Done')
  await page.locator('.surface [data-point="0"] circle').last().click()
  await click('Cut triangle')
  await useRing(0)
  const corner = await ring.evaluate((node) => {
    const m = node.getScreenCTM()
    return [...node.points].map((p) => ({ x: m.e + p.x, y: m.f + p.y }))
  })
  const [a, b, c] = corner
  const between = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t })
  const from = between(a, b, 0.6)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  const to = between(b, c, 0.4)
  for (const p of [b, to]) await page.mouse.move(p.x, p.y, { steps: 4 })
  await page.mouse.up()
  assert.equal((await saved(0))[1].length, 1)
  const cutStart = page.locator('.surface [data-point="0"] path')
  assert.equal(await cutStart.count(), 1)
  // Two of three corners are left on the visible part, plus its two ends.
  assert.equal((await cutStart.getAttribute('d')).split(/[ML]/).length - 1, 4)
  await click('Reset triangle')
  assert.equal(await cutStart.count(), 0)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.cutBar').count(), 0)

  await click('Fit course')
  // The control window can remove all gaps, also without the cut tool.
  await page.locator('.surface [data-point="4"] circle').last().click()
  await click('Reset circle')
  assert.ok((await saved(4)).every((gaps) => !gaps?.length))
  await click('Undo')
  assert.equal((await saved(4))[0].length, 2)

  // Moving the control removes its gaps on all courses.
  const box = await page.locator('.surface [data-point="4"] circle').first().boundingBox()
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(at.x + 15, at.y + 15, { steps: 4 })
  await page.mouse.up()
  await click('Move on all courses')
  assert.ok((await saved(4)).every((gaps) => !gaps?.length))
  await context.close()
}

// Cut course lines by hand, and check the automatic cut where two lines cross.
async function checkLines() {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const course = async () =>
    (await page.evaluate(() => JSON.parse(localStorage.getItem('coursekit:demo')))).courses[0]
  const lines = async () => (await course()).appearance?.lines ?? {}
  const drawn = () => page.locator('.surface [data-pass="multiply"] > line').count()
  const middle = async (i) => {
    const b = await page.locator(`.surface [data-point="${i}"] circle`).last().boundingBox()
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  // A place on the line that ends at point i.
  const along = async (i, t) => {
    const [a, b] = [await middle(i - 1), await middle(i)]
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
  }
  const drag = async (from, to) => {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 5 })
    await page.mouse.up()
  }
  const close = (gaps, expected) => {
    const flat = (gaps ?? []).flatMap(({ from, to }) => [from, to])
    assert.equal(flat.length, expected.length, JSON.stringify(gaps))
    flat.forEach((n, i) => assert.ok(Math.abs(n - expected[i]) < 0.01, JSON.stringify(gaps)))
  }
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await page.waitForSelector('.surface img')
  const { points } = await course()
  const key = (i) => [points[i - 1], points[i]].map((p) => p.code ?? p.type).join('-')
  const legs = points.length - 1
  assert.equal(await drawn(), legs)

  await click('Cut')
  await drag(await along(2, 0.4), await along(2, 0.6))
  close((await lines())[key(2)], [0.4, 0.6])
  assert.equal(await drawn(), legs + 1)
  assert.equal((await course()).points.length, points.length, 'no control is added')
  // Backwards on the same line, then change one end.
  await drag(await along(2, 0.8), await along(2, 0.7))
  close((await lines())[key(2)], [0.4, 0.6, 0.7, 0.8])
  await drag(await along(2, 0.4), await along(2, 0.3))
  close((await lines())[key(2)], [0.3, 0.6, 0.7, 0.8])
  if (process.env.SAVE_IMAGES)
    await page.locator('.map').screenshot({ path: process.env.SAVE_IMAGES + '/lines.png' })
  await page.locator('.cutTool [data-cut-leg="2"] [data-cut="delete"][data-gap="1"]').click()
  close((await lines())[key(2)], [0.3, 0.6])
  await click('Undo cut')
  close((await lines())[key(2)], [0.3, 0.6, 0.7, 0.8])
  await click('Reset line')
  assert.deepEqual(await lines(), {})
  await click('Undo cut')
  await drag(await along(5, 0.3), await along(5, 0.5))
  await click('Done')
  await page.reload()
  await page.waitForSelector('.surface img')
  assert.equal(await drawn(), legs + 3)

  // Exports and preview have the same pieces.
  const wait = page.waitForEvent('download')
  await click('Export')
  await click('Vector map (.svg)')
  const svg = (await readFile(await (await wait).path())).toString()
  const pieces = await page.evaluate(
    (text) =>
      new DOMParser()
        .parseFromString(text, 'image/svg+xml')
        .querySelectorAll('[data-pass="multiply"] > line').length,
    svg,
  )
  assert.equal(pieces, legs + 3)
  await click('Print area')
  const printed = page.locator('.printWindow [data-pass="multiply"] > line')
  assert.equal(await printed.count(), legs + 3)
  await page.keyboard.press('Escape')

  // A new control in a cut leg removes only the gaps of this leg.
  const at = await along(2, 0.65)
  await page.mouse.click(at.x, at.y)
  assert.equal((await course()).points.length, points.length + 1)
  assert.deepEqual(Object.keys(await lines()), [key(5)])
  await click('Undo')
  assert.equal(Object.keys(await lines()).length, 2)

  // Move control 6 above the first leg, so that two lines cross. One line gets a gap.
  await page.evaluate(() => {
    const name = 'coursekit:demo'
    const saved = JSON.parse(localStorage.getItem(name))
    const { points } = saved.courses[0]
    const [a, b, c, d] = points
    const x = (a.x + b.x) / 2,
      y = (a.y + b.y) / 2
    Object.assign(c, { x: x + 120, y: y - 120 })
    Object.assign(d, { x: x - 120, y: y + 120 })
    saved.courses[0].appearance = {}
    localStorage.setItem(name, JSON.stringify(saved))
  })
  await page.reload()
  await page.waitForSelector('.surface img')
  const automatic = (await drawn()) - legs
  assert.ok(automatic >= 1, 'crossing lines get a gap')
  if (process.env.SAVE_IMAGES)
    await page.locator('.map').screenshot({ path: process.env.SAVE_IMAGES + '/crossing.png' })
  await click('Export')
  await click('Symbols and legend')
  const box = page.getByLabel('Cut one line where two lines cross')
  assert.ok(await box.isChecked())
  assert.equal(await printed.count(), legs + automatic)
  await box.uncheck()
  assert.equal(await printed.count(), legs)
  await click('Save changes')
  assert.equal(await drawn(), legs)
  assert.equal((await course()).appearance.autoCut, false)
  await context.close()
}
