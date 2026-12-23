import { build } from 'esbuild'
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises'

const options = {
  bundle: true,
  metafile: true,
  minify: true,
  write: false,
  target: 'es2022',
  legalComments: 'inline',
}
const worker = await build({
  ...options,
  entryPoints: ['src/reader.js'],
  // Only the Buffer path is used by the browser.
  plugins: [
    {
      name: 'browser-only',
      setup(api) {
        api.onResolve({ filter: /^fs$/ }, () => ({ path: 'fs', namespace: 'stub' }))
        api.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'module.exports = {}' }))
      },
    },
  ],
})
const app = await build({
  ...options,
  entryPoints: ['src/App.jsx'],
  jsx: 'automatic',
  define: { READER_SOURCE: JSON.stringify(worker.outputFiles[0].text) },
})
// Keep third-party notices with the single-file build.
const packages = new Set(['@fontsource-variable/inter'])
for (const bundle of [app, worker]) {
  for (const file of Object.keys(bundle.metafile.inputs)) {
    const name = file.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1]
    if (name) packages.add(name)
  }
}
// AGPL: tell users where the source code is.
const source = 'https://github.com/greyels/coursekit'
const notices = [
  `Coursekit is licensed under AGPL-3.0-or-later. Source code: ${source}`,
  await readFile('SYMBOLS-LICENSE.txt', 'utf8'),
]
for (const name of [...packages].sort()) {
  const folder = 'node_modules/' + name
  const files = (await readdir(folder)).filter((f) =>
    /^(license|copyrightnotice)(\.txt)?$/i.test(f),
  )
  if (!files.length) throw Error('Missing notice for ' + name)
  notices.push(name)
  for (const file of files) notices.push(await readFile(folder + '/' + file, 'utf8'))
}
const credits = notices.join('\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const font = await readFile(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
)
const style = await readFile('src/style.css', 'utf8')
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="source" href="${source}">
<title>Coursekit | Orienteering planner</title>
<style>@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,${font.toString('base64')})}
${style}</style></head>
<body><pre hidden id="licenses">${credits}</pre><main id="root"></main><script>${app.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script></body></html>`
await mkdir('dist', { recursive: true })
await writeFile('dist/index.html', html)
console.log('Open dist/index.html in your browser.')
