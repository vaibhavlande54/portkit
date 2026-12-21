import { sha256 } from '../vendor/sha.mjs'
import { validatePath, version, sensitive, utf8 } from './plan.mjs'
import { validate } from './convert.mjs'

async function digest(blob) {
  const sha = sha256.create(),
    reader = blob.stream().getReader()
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    sha.update(value)
  }
  return Array.from(sha.digest(), (x) => x.toString(16).padStart(2, '0')).join('')
}
// Never use report paths to read anything outside the files the user selected.
export async function reviewFolder(items, files, progress = () => {}) {
  const outputs = new Map(files.map((f) => [validatePath(f.path), f]))
  const manifest = outputs.get('portkit-report.json')
  if (!manifest || outputs.size !== files.length)
    throw Error('Choose the root output folder containing portkit-report.json.')
  const report = JSON.parse(await manifest.blob.text())
  if (report.version !== version || !Array.isArray(report.files)) throw Error('Incompatible report version.')
  const entries = new Map(report.files.map((f) => [validatePath(f.path), f]))
  if (entries.size !== report.files.length) throw Error('Duplicate report entry')
  outputs.delete('portkit-report.json')
  const draft = []
  let n = 0
  for (const item of items) {
    progress(n++, items.length, item.path)
    const entry = entries.get(item.path)
    if (item.skip) {
      draft.push(item)
      continue
    }
    if (!entry) throw Error('No result for ' + item.path + '. Check your source and route plan.')
    entries.delete(item.path)
    if (entry.mode === 'skip') {
      draft.push({ ...item, mode: 'skip', skip: 'Excluded by CLI', result: undefined })
      continue
    }
    if (entry.out !== item.out || entry.mode !== item.mode)
      throw Error('Route mismatch: ' + item.path + '. Load the same plan as the CLI run.')
    const out = outputs.get(item.out)?.blob
    if (!out || (await digest(out)) !== entry.outputHash)
      throw Error('Missing or changed output: ' + item.out)
    outputs.delete(item.out)
    if ((await digest(await item.load())) !== entry.sha) throw Error('Original source changed: ' + item.path)
    const f = {
      ...item,
      error: undefined,
      sha: entry.sha,
      imports: entry.imports || [],
      external: entry.external || [],
      missing: entry.missing || [],
      stale: entry.stale || [],
    }
    for (const key of ['imports', 'missing', 'stale', 'external'])
      if (!Array.isArray(f[key]) || !f[key].every((v) => typeof v === 'string'))
        throw Error('Invalid report metadata')
    if (item.mode === 'copy') {
      if (entry.sha !== entry.outputHash) throw Error('Mismatched copy: ' + item.path)
      f.outputHash = entry.sha
    } else {
      const code = utf8(await out.arrayBuffer()),
        check = await validate(item, code)
      f.result = {
        code,
        check,
        outputHash: entry.outputHash,
        notes: Array.isArray(entry.notes)
          ? entry.notes.filter((s) => typeof s === 'string' && !sensitive(s))
          : [],
      }
    }
    draft.push(f)
  }
  if (outputs.size || [...entries.values()].some((e) => e.mode !== 'skip'))
    throw Error('Unexpected output files or different source tree.')
  return draft
}
