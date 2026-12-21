#!/usr/bin/env node
import * as fs from 'node:fs/promises'
import { constants } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { resolve, dirname, relative, isAbsolute, join, sep, basename } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import {
  version,
  record,
  plan,
  dependencies,
  order,
  utf8,
  sensitive,
  validatePath,
  defaults,
  exclusion,
  formatSize,
} from '../dist/core/plan.mjs'
import { convert, validate } from '../dist/core/convert.mjs'
import { makeAgent } from './agent.mjs'

const digest = (data) => createHash('sha256').update(data).digest('hex')
const json = (data) => JSON.stringify(data, null, 2) + '\n'
const under = (root, name) => {
  const p = relative(root, name)
  return !isAbsolute(p) && p !== '..' && !p.startsWith('..' + sep)
}
const reportName = 'portkit-report.json'
const clean = (value) => String(value).replace(/[\x00-\x1F\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '?')
const log = (...args) => console.error(...args.map(clean))
const exists = async (p) =>
  fs.lstat(p).then(
    () => true,
    (e) => {
      if (e.code === 'ENOENT') return false
      throw e
    },
  )
const openRead = async (path) => {
  const f = await fs.open(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0))
  if (!(await f.stat()).isFile()) {
    await f.close()
    throw Error('Expected a regular file')
  }
  return f
}
async function readText(path, hash) {
  const fh = await openRead(path)
  try {
    const data = await fh.readFile()
    if (hash && digest(data) !== hash) throw Error('Source changed after scan. Plan again.')
    return utf8(data)
  } finally {
    await fh.close()
  }
}
export async function fingerprint(path, screen = true, output = null) {
  const sha = createHash('sha256'),
    fh = await openRead(path)
  let carry = '',
    secret = false,
    n = 0,
    fd
  try {
    if (output) fd = await fs.open(output, 'wx', 0o600)
    for await (const chunk of fh.createReadStream({ autoClose: false, highWaterMark: 128 * 1024 })) {
      sha.update(chunk)
      n += chunk.length
      if (screen && !secret) {
        const s = carry + chunk.toString('latin1')
        secret = sensitive(s)
        carry = s.slice(-1024)
      }
      if (fd) await fd.writeFile(chunk)
    }
  } finally {
    await fh.close()
    await fd?.close()
  }
  return { sha: sha.digest('hex'), secret, size: n }
}
async function* walk(root, dir = '', skipPrivate = true) {
  const entries = await fs.readdir(join(root, dir), { withFileTypes: true })
  for (const ent of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = validatePath(dir ? dir + '/' + ent.name : ent.name)
    if (ent.isSymbolicLink() || !(ent.isFile() || ent.isDirectory()))
      yield { path, skip: 'Link or special file' }
    else if (skipPrivate && exclusion(path)) yield { path, skip: exclusion(path) }
    else if (ent.isDirectory()) yield* walk(root, path, skipPrivate)
    else yield { path }
  }
}
export async function scan(root, rules, overrides = {}) {
  const list = []
  for await (const f of walk(root)) {
    if (f.skip) {
      list.push(record(f.path, 0, { skip: f.skip }))
      continue
    }
    const { size, sha, secret } = await fingerprint(join(root, f.path))
    const r = record(f.path, size, { sha })
    if (secret) r.skip = 'Possible credential'
    list.push(r)
  }
  const { items, problems } = plan(list, rules, overrides),
    index = new Map(items.map((f) => [f.path, f]))
  for (const p of Object.keys(overrides)) if (!index.has(p)) problems.push('Unknown override: ' + p)
  for (const f of items) {
    if (f.mode === 'skip') continue
    if (['js', 'ts', 'py', 'rs', 'php'].includes(f.lang) || f.mode !== 'copy') {
      try {
        const code = await readText(join(root, f.path), f.sha)
        Object.assign(f, await dependencies(f, code, index))
        if (f.mode !== 'copy') {
          f.contract = code
            .split('\n')
            .filter((line) => /^\s*(export |pub |def |class |function |(?:public|private) |func )/.test(line))
            .slice(0, 18)
            .map((x) => x.split('{')[0].slice(0, 160))
        }
      } catch (e) {
        if (f.mode !== 'copy' || e.message.includes('changed')) problems.push(f.path + ': ' + e.message)
      }
    }
  }
  return { items, index, problems }
}
function summary(items) {
  const counts = { local: 0, ai: 0, copy: 0, skip: 0 }
  for (const f of items) counts[f.mode]++
  return { ...counts, bytes: items.reduce((s, f) => s + f.size, 0) }
}
async function location(path, root) {
  const abs = resolve(path)
  const parent = await fs.realpath(dirname(abs))
  const dest = join(parent, validatePath(basename(abs)))
  if (under(root, dest) || under(dest, root))
    throw Error('Destination and source must be disjoint directories')
  return dest
}
async function ensureCache(cache) {
  if (!(await exists(cache))) await fs.mkdir(cache, { mode: 0o700 })
  const st = await fs.lstat(cache)
  if (
    !st.isDirectory() ||
    st.isSymbolicLink() ||
    (process.platform !== 'win32' && (st.uid !== process.getuid() || st.mode & 0o077))
  )
    throw Error('Cache requires a private, trusted directory')
}
async function transformed(f, src, index, opts, agent, cache) {
  const context = (f.imports || [])
    .map((path) => index.get(path))
    .map((d) => ({ path: d.path, out: d.out, sha: d.sha, contract: d.mode !== 'copy' ? d.contract : [] }))
  if (f.link) return { ...(await convert(f, src, index)), engine: 'manifest' }
  const key = digest(
    JSON.stringify([version, f.path, f.sha, f.out, context, agent?.name, agent?.model, opts['ai-all']]),
  )
  const dest = cache && join(cache, key + '.json')
  if (dest && (await exists(dest))) {
    const entry = JSON.parse(await readText(dest))
    if (entry.key !== key || digest(JSON.stringify(entry.result)) !== entry.integrity)
      throw Error('Corrupt cache entry. Remove the cache and retry.')
    await validate(f, entry.result.code)
    return { ...entry.result, reused: true }
  }
  let result
  if (f.mode === 'local' && !opts['ai-all']) {
    try {
      result = { ...(await convert(f, src, index)), engine: 'local' }
    } catch (e) {
      if (!agent) throw e
    }
  }
  if (!result) {
    if (!agent) throw Error('No local recipe for ' + f.lang + ' → ' + f.dst + '. Configure --ai.')
    result = { ...(await agent.convert(f, src, context.slice(0, 24))), engine: agent.name }
  }
  if (dest) {
    const tmp = join(cache, randomUUID() + '.tmp')
    await fs.writeFile(tmp, json({ key, result, integrity: digest(JSON.stringify(result)) }), {
      flag: 'wx',
      mode: 0o600,
    })
    await fs.rename(tmp, dest)
  }
  return result
}
export async function migrate(root, job, opts, provider) {
  if (job.problems.length) throw Error(job.problems.join('; '))
  const dest = await location(opts.out, root)
  if (await exists(dest)) throw Error('Output already exists. Choose a fresh path.')
  if (!job.items.some((f) => f.mode === 'local' || f.mode === 'ai'))
    throw Error('No files selected for migration')
  if (job.items.some((f) => f.mode === 'ai') && !opts.ai)
    throw Error('AI route selected. Use --ai or change mapping.')
  if (opts['ai-all'] && !opts.ai) throw Error('--ai-all requires --ai')
  const agent = opts.ai ? makeAgent(opts, provider) : null
  const cache = opts.cache ? await location(opts.cache, root) : null
  if (cache) {
    if (under(dest, cache) || under(cache, dest)) throw Error('Cache must be separate from output')
    await ensureCache(cache)
  }
  const stage = await fs.mkdtemp(join(dirname(dest), '.portkit-'))
  let published = false
  try {
    const files = []
    for (const f of order(job.items)) {
      const { contract, ...entry } = f
      files.push(entry)
      if (f.mode === 'skip') continue
      const input = join(root, f.path),
        output = join(stage, f.out)
      if ((await fs.realpath(input)) !== input) throw Error('Source path changed: ' + f.path)
      await fs.mkdir(dirname(output), { recursive: true, mode: 0o700 })
      if (f.mode === 'copy') {
        const { sha } = await fingerprint(input, false, output)
        if (sha !== f.sha) throw Error('Source changed: ' + f.path)
        entry.outputHash = sha
        continue
      }
      log('Migrating', f.path, '→', f.out)
      const text = await readText(input, f.sha)
      try {
        const { code, ...info } = await transformed(f, text, job.index, opts, agent, cache)
        await fs.writeFile(output, code, { flag: 'wx', mode: 0o600 })
        Object.assign(entry, info, { outputHash: digest(code) })
      } catch (e) {
        throw Error(f.path + ': ' + e.message)
      }
    }
    const report = {
      version,
      created: new Date().toISOString(),
      counts: summary(files),
      model: agent?.model,
      calls: agent?.calls || 0,
      tests: 'Runtime tests not performed. Review toolchains, dependencies and behavior.',
      files,
    }
    await fs.writeFile(join(stage, reportName), json(report), { flag: 'wx', mode: 0o600 })
    const checked = await verify(stage)
    if (checked.length) throw Error('Verification failed: ' + checked.join(', '))
    if (await exists(dest)) throw Error('Output appeared during migration')
    await fs.rename(stage, dest)
    published = true
    return report
  } finally {
    if (!published) await fs.rm(stage, { recursive: true, force: true })
  }
}
export async function verify(root) {
  const report = JSON.parse(await readText(join(root, reportName)))
  if (report.version !== version || !Array.isArray(report.files)) throw Error('Unknown report format')
  const expected = new Map(),
    errors = []
  for (const f of report.files) {
    if (f.mode === 'skip') continue
    const path = validatePath(f.out)
    if (exclusion(path) || expected.has(path) || !f.outputHash) throw Error('Invalid report entry')
    expected.set(path, f)
  }
  for await (const e of walk(root, '', false)) {
    if (e.skip) {
      errors.push('Unsafe ' + e.path)
      continue
    }
    if (e.path === reportName) continue
    const f = expected.get(e.path)
    if (!f) {
      errors.push('Unexpected ' + e.path)
      continue
    }
    expected.delete(e.path)
    const path = join(root, e.path)
    if ((await fingerprint(path, false)).sha !== f.outputHash) errors.push('Changed ' + e.path)
    else if (f.mode === 'copy' && f.sha !== f.outputHash) errors.push('Copy mismatch ' + e.path)
    else if (f.mode !== 'copy') {
      try {
        await validate(f, await readText(path))
      } catch {
        errors.push('Invalid ' + e.path)
      }
    }
  }
  return [...errors, ...[...expected.keys()].map((p) => 'Missing ' + p)]
}
const help = `Portkit ${version} · Node 22.18+ · no install
  node bin/portkit.mjs plan <folder> [--map js=ts,php=rs] [--json]
  node bin/portkit.mjs migrate <folder> --out <fresh-folder> [--config plan.json] [--cache <private-folder>]
  node bin/portkit.mjs verify <output-folder>
  node bin/portkit.mjs compare <expected-file> <actual-file>
Local routes: js=ts, ts=js, php=rs (integer subset). Default js=ts,php=rs.
Optional AI for unsupported code: --ai ollama|openai --model NAME --max-calls N
--ai-all uses AI on every mapped file. OpenAI also requires OPENAI_API_KEY and --allow-cloud.
Read SECURITY.md before using any provider. Keep outputs and caches outside your project.`
export async function main(args) {
  const {
    values: o,
    positionals: [command, input, second, ...rest],
  } = parseArgs({
    args,
    allowPositionals: true,
    options: Object.fromEntries(
      [
        'map',
        'config',
        'out',
        'ai',
        'model',
        'max-calls',
        'cache',
        'allow-cloud',
        'ai-all',
        'json',
        'help',
      ].map((k, i) => [k, { type: i < 7 ? 'string' : 'boolean' }]),
    ),
  })
  if (!command || o.help) {
    console.log(help)
    return
  }
  if (!input || rest.length || (second && command !== 'compare')) throw Error(help)
  if (command === 'compare') {
    if (!second) throw Error(help)
    const a = await fingerprint(input, false),
      b = await fingerprint(second, false)
    if (a.sha !== b.sha) throw Error('Different bytes: ' + a.size + ' versus ' + b.size)
    console.log('Identical bytes:', a.size, a.sha)
    return
  }
  const root = await fs.realpath(input)
  if (command === 'verify') {
    const problems = await verify(root)
    if (problems.length) throw Error(problems.join('; '))
    console.log('Output integrity verified. Runtime behavior is not checked.')
    return
  }
  if (!['plan', 'migrate'].includes(command)) throw Error(help)
  const config = o.config ? JSON.parse(await readText(o.config)) : {}
  const rules = o.map
    ? Object.fromEntries(
        o.map.split(',').map((s) => {
          const [a, b, ...other] = s.split('=')
          if (!a || !b || other.length) throw Error('Expected source=target')
          return [a, b]
        }),
      )
    : config.rules || defaults
  const overrides = config.overrides || {}
  const job = await scan(root, rules, overrides)
  const counts = summary(job.items)
  if (command === 'plan' && o.json) {
    console.log(
      json({
        version,
        rules,
        overrides,
        counts,
        problems: job.problems,
        files: job.items.map(({ contract, ...f }) => f),
      }),
    )
  } else {
    log(
      formatSize(counts.bytes),
      '· local',
      counts.local,
      '· AI',
      counts.ai,
      '· copy',
      counts.copy,
      '· skipped',
      counts.skip,
    )
    const stale = job.items.filter((f) => f.stale?.length).length
    if (stale)
      log(stale, 'preserved files reference renamed inputs. Inspect the report, including declaration files.')
    for (const f of job.items) {
      if (f.skip) log('Skip:', f.path, f.skip)
      if (f.stale?.length && !/\.d\.[cm]?ts$/i.test(f.path))
        log('Kept file references renamed source:', f.path, f.stale.join(', '))
      if (f.missing?.length) log('Unresolved imports:', f.path, f.missing.join(', '))
      if (command === 'plan' && ['ai', 'local'].includes(f.mode)) log(f.mode, f.path, '→', f.out)
    }
  }
  if (job.problems.length) throw Error(job.problems.join('; '))
  if (command === 'migrate') {
    if (!o.out) throw Error('Specify a fresh --out directory')
    const result = await migrate(root, job, o)
    log(
      'Verified export:',
      o.out,
      '· cached',
      result.files.filter((f) => f.reused).length,
      '· AI calls',
      result.calls,
    )
    log(result.tests)
  }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main(process.argv.slice(2)).catch((e) => {
    log('Portkit:', e.message)
    process.exitCode = 1
  })
}
