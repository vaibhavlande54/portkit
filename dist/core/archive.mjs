import { ZipReader, BlobReader, ZipWriter, BlobWriter, configure } from '../vendor/zip.mjs'
import { validatePath, fold, record } from './plan.mjs'
configure({ useWebWorkers: false, useCompressionStream: true })
// Guard compressed, untrusted input separately from ordinary directories.
export async function fromZip(file) {
  const reader = new ZipReader(new BlobReader(file))
  const files = [],
    seen = new Set()
  let total = 0,
    count = 0
  for await (const e of reader.getEntriesGenerator()) {
    if (++count > 50000) throw Error('Too many archive entries. Use a folder instead.')
    if (e.encrypted) throw Error('Encrypted ZIP. Open a decrypted folder locally.')
    const type = (e.externalFileAttributes >>> 16) & 0xf000
    if (type && ![0x8000, 0x4000].includes(type))
      throw Error('Archive links or special files cannot be imported.')
    const path = validatePath(e.filename.replace(/\/$/, ''))
    if (e.rawFilename && new TextDecoder().decode(e.rawFilename).includes('\\'))
      throw Error('Unsafe ZIP path separator')
    if (seen.has(fold(path))) throw Error('Duplicate archive path: ' + path)
    seen.add(fold(path))
    if (e.directory) continue
    total += e.uncompressedSize
    if (
      !Number.isSafeInteger(total) ||
      total > 1024 ** 3 ||
      e.uncompressedSize > Math.max(1048576, e.compressedSize * 250)
    )
      throw Error('Archive expansion guard triggered. Select the unpacked folder or use the CLI.')
    files.push({
      path,
      size: e.uncompressedSize,
      async load() {
        let size = 0
        const chunks = []
        await e.getData(
          new WritableStream({
            write(chunk) {
              size += chunk.byteLength
              if (size > e.uncompressedSize) throw Error('Invalid ZIP size')
              chunks.push(chunk)
            },
          }),
          { checkSignature: true },
        )
        if (size !== e.uncompressedSize) throw Error('Incomplete ZIP entry')
        return new Blob(chunks)
      },
    })
  }
  if (!files.length) throw Error('No files found in ZIP archive')
  const root = files[0].path.split('/')[0] + '/'
  const strip = files.every((f) => f.path.startsWith(root)) && !record(root.slice(0, -1), 0).skip
  return files.map((f) => record(strip ? f.path.slice(root.length) : f.path, f.size, { load: f.load }))
}
export async function makeZip(items, report, progress = () => {}, writable = null) {
  const writer = new ZipWriter(writable || new BlobWriter('application/zip'), { level: 0 })
  let n = 0
  try {
    for (const f of items) {
      if (f.mode === 'skip') continue
      if (f.mode !== 'copy' && !f.result) throw Error('Unfinished conversion: ' + f.path)
      progress(++n, f.out)
      const blob = f.mode === 'copy' ? await f.load() : new Blob([f.result.code])
      await writer.add(validatePath(f.out), new BlobReader(blob))
    }
    await writer.add('portkit-report.json', new BlobReader(new Blob([JSON.stringify(report, null, 2)])))
    return await writer.close()
  } catch (e) {
    if (writable) await writable.abort().catch(() => {})
    throw e
  }
}
