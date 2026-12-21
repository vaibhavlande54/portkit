// Local static preview. Serve only Portkit resources. No project or API endpoints.
import { createServer } from 'node:http'
import { readFile, realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { extname, join, sep } from 'node:path'
import { validatePath } from '../dist/core/plan.mjs'
import './package.mjs'
const assets = await realpath(fileURLToPath(new URL('../dist/', import.meta.url)))
const mime = {
  '.html': 'text/html',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.zip': 'application/zip',
  '.txt': 'text/plain',
}
const addr = '127.0.0.1',
  port = Number(process.env.PORT || 4173)
createServer(async (req, res) => {
  try {
    if (!['GET', 'HEAD'].includes(req.method) || req.headers.host !== addr + ':' + port) throw Error()
    const path = decodeURIComponent(req.url.split('?')[0]).slice(1) || 'index.html'
    const target = await realpath(join(assets, validatePath(path)))
    const type = mime[extname(path)]
    if (!target.startsWith(assets + sep) || !type) throw Error()
    const data = await readFile(target)
    res.writeHead(200, {
      'Content-Type': type,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
    })
    res.end(req.method === 'GET' ? data : undefined)
  } catch {
    res.writeHead(404)
    res.end()
  }
}).listen(port, addr, () => console.log('Portkit at http://' + addr + ':' + port))
