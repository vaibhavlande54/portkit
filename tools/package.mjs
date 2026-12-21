// Package an explicit source list, never the checkout or user-generated outputs.
import fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import { sample } from '../dist/core/example.mjs'
import { ZipWriter, BlobWriter, BlobReader, configure } from '../dist/vendor/zip.mjs'
const base = fileURLToPath(new URL('../', import.meta.url))
const files = [
  'LICENSE',
  'README.md',
  'SECURITY.md',
  '.gitignore',
  'package.json',
  'vercel.json',
  'bin/portkit.mjs',
  'bin/agent.mjs',
  'tests/portkit.test.mjs',
  'tools/package.mjs',
  'tools/serve.mjs',
  'tools/date-benchmark.mjs',
  'tools/parity.mjs',
  'tools/dependencies.json',
  'tools/vendor.mjs',
  'tools/build-lock.json',
  'docs/EVIDENCE.md',
  'docs/DESIGN.md',
  'docs/RELEASE.md',
  ...Object.keys(sample).map((s) => 'examples/atlas-store/' + s),
  ...'index.html ui.css icons.mjs app.mjs worker.mjs mark.svg font.woff2 mono.woff2'
    .split(' ')
    .map((f) => 'dist/' + f),
  ...'example convert links plan archive review'.split(' ').map((n) => 'dist/core/' + n + '.mjs'),
  ...'zip.mjs ts.mjs php.mjs sha.mjs hashes.txt inter.txt lucide.txt mono.txt php.txt simple-icons.txt ts-notices.txt typescript.txt zip.txt'
    .split(' ')
    .map((n) => 'dist/vendor/' + n),
]
configure({ useWebWorkers: false, useCompressionStream: true })
const writer = new ZipWriter(new BlobWriter(), {
  level: 6,
  lastModDate: new Date('2026-01-01T00:00:00Z'),
  extendedTimestamp: false,
})
for (const name of files) {
  const path = resolve(base, name)
  if ((await fs.realpath(path)) !== path || !(await fs.lstat(path)).isFile())
    throw Error('Unexpected link in package')
  await writer.add('Portkit/' + name, new BlobReader(new Blob([await fs.readFile(path)])))
}
const payload = new Uint8Array(await (await writer.close()).arrayBuffer())
const name = join(base, 'dist', 'Portkit-2.0-beta.zip')
const tmp = name + '.' + process.pid + '.tmp'
await fs.writeFile(tmp, payload, { flag: 'wx' })
await fs.rename(tmp, name)
console.log(files.length, 'files · SHA-256', createHash('sha256').update(payload).digest('hex'))
