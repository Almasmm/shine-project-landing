import { build, loadEnv } from 'vite'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompress, gzip } from 'node:zlib'

const dist = resolve('dist')
const temporary = await mkdtemp(resolve('.prerender-'))
const compressBrotli = promisify(brotliCompress)
const compressGzip = promisify(gzip)
const escape = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

try {
  await build()
  await build({ build: { ssr: 'src/entry-prerender.jsx', outDir: temporary, copyPublicDir: false } })
  const { pages, render } = await import(pathToFileURL(join(temporary, 'entry-prerender.js')))
  const template = await readFile(join(dist, 'index.html'), 'utf8')
  await writeFile(join(dist, 'spa.html'), template)
  const manifest = JSON.parse(await readFile(join(dist, '.vite', 'manifest.json'), 'utf8'))
  const assetBase = (loadEnv('production', process.cwd()).VITE_ASSET_CDN || '/').replace(/\/?$/, '/')


  await Promise.all(pages.map(async ({ path, page, title, description }) => {
    const markup = await render(path)
    const entry = manifest[`src/pages/public/${page}.jsx`]
    const preload = `<link rel="modulepreload" crossorigin href="${escape(assetBase + entry.file)}">`
    let html = template.replace('</head>', () => `  ${preload}\n  </head>`).replace('<div id="root"></div>', () => `<div id="root" data-prerendered="${path}">${markup}</div>`)
    if (title) html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${escape(title)}</title>`)
      .replace(/(<meta property="og:title" content=")[^"]*/, (_, prefix) => prefix + escape(title))
    if (description) html = html.replace(/(<meta\s+name="description"\s+content=")[^"]*/, (_, prefix) => prefix + escape(description))
      .replace(/(<meta\s+property="og:description"\s+content=")[^"]*/, (_, prefix) => prefix + escape(description))
    html = html.replace(/((?:rel="canonical" href|property="og:url" content)="https:\/\/shineproject\.kz\/)(?=")/g, (_, origin) => origin + path.slice(1))
    const directory = join(dist, path.slice(1))
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'index.html'), html)
  }))

  const entries = await readdir(dist, { recursive: true, withFileTypes: true })
  await Promise.all(entries.filter((entry) => entry.isFile() && /\.(html|css|js|svg)$/.test(entry.name)).map(async (entry) => {
    const file = join(entry.parentPath, entry.name)
    const source = await readFile(file)
    const [br, gz] = await Promise.all([compressBrotli(source), compressGzip(source)])
    await Promise.all([writeFile(file + '.br', br), writeFile(file + '.gz', gz)])
  }))
  console.log(`Prerendered ${pages.length} routes and prepared Brotli/Gzip assets.`)
} finally {
  await rm(temporary, { recursive: true, force: true })
}
