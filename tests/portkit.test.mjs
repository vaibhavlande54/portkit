import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { scan, migrate, verify } from '../bin/portkit.mjs'
import {
  plan,
  record,
  sensitive,
  order,
  dependencies,
  defaults,
  validatePath,
  exclusion,
} from '../dist/core/plan.mjs'
import { fromZip, makeZip } from '../dist/core/archive.mjs'
import { convert } from '../dist/core/convert.mjs'
import { makeAgent, chunks } from '../bin/agent.mjs'
import { ZipWriter, BlobWriter, BlobReader } from '../dist/vendor/zip.mjs'
import { sample } from '../dist/core/example.mjs'

async function dir(t) {
  const root = await fs.mkdtemp(join(tmpdir(), 'pktest-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const src = join(root, 'in')
  await fs.mkdir(src)
  return { root, src, out: join(root, 'out'), cache: join(root, 'cache') }
}
const input = resolve(import.meta.dirname, '../examples/atlas-store')
const write = (src, name, text) => fs.writeFile(join(src, name), text)
const read = (src, name) => fs.readFile(join(src, name), 'utf8')
test('mixed project migrates and original and generated tests agree', async (t) => {
  const { out } = await dir(t)
  const job = await scan(input, defaults)
  assert.equal(job.items.length, 16)
  for (const f of job.items) assert.equal(sample[f.path], await read(input, f.path))
  const res = await migrate(input, job, { out })
  assert.equal(res.counts.local, 9)
  assert.equal(res.counts.copy, 7)
  assert.equal(res.calls, 0)
  assert.deepEqual(await verify(out), [])
  assert.match(await read(out, 'web/cart.mts'), /price: number/)
  assert.match(await read(out, 'api/main.rs'), /shipping.rs/)
  for (const f of res.files.filter((x) => x.mode === 'copy')) assert.equal(f.outputHash, f.sha)
  const before = execFileSync(process.execPath, [join(input, 'tests/cart.mjs')])
  assert.deepEqual(before, execFileSync(process.execPath, [join(out, 'tests/cart.mts')]))
  assert.equal(before.toString(), 'total=355\n')
})
test('local TypeScript to JavaScript is executable with relative paths', async (t) => {
  const { src, out } = await dir(t)
  await write(src, 'value.mts', 'export const n:number=7;')
  await write(src, 'main.mts', "import {n} from './value.mts';console.log(n*3)")
  await migrate(src, await scan(src, { ts: 'js' }), { out })
  assert.equal(execFileSync(process.execPath, [join(out, 'main.mjs')]).toString(), '21\n')
})
test('package paths and explicit module references update while scripts remain intact', async (t) => {
  const { src, out } = await dir(t)
  await write(src, 'a.js', 'export default 20')
  await write(src, 'b.js', "import x from './a'; console.log(x)")
  const data = { type: 'module', main: 'a.js', exports: { '.': './a.js' }, scripts: { start: 'node b.js' } }
  await write(src, 'package.json', JSON.stringify(data))
  await migrate(src, await scan(src, defaults), { out })
  const pkg = JSON.parse(await read(out, 'package.json'))
  assert.equal(pkg.main, 'a.ts')
  assert.equal(pkg.exports['.'], './a.ts')
  assert.deepEqual(pkg.scripts, data.scripts)
  assert.match(await read(out, 'b.ts'), /a\.ts/)
  assert.equal((await scan(src, { ...defaults, json: 'keep' })).index.get('package.json').mode, 'copy')
})
test('rules, file overrides and declaration preservation', () => {
  const r = plan(
    ['main.js', 'legacy.js', 'app.py', 'global.d.ts'].map((p) => record(p, 20)),
    { js: 'ts', py: 'go', ts: 'js' },
    { 'legacy.js': 'keep' },
  )
  assert.deepEqual(
    r.items.map((f) => f.mode),
    ['local', 'copy', 'ai', 'copy'],
  )
  assert.throws(() => plan([], { js: 'unregistered' }))
})
test('collisions, normalization, folders and reserved names', () => {
  const group = (p) => p.map((x) => record(x, 42))
  assert.ok(plan(group(['main.js', 'MAIN.ts']), defaults).problems.length)
  assert.ok(plan(group(['a.js', 'a.ts/index.css']), defaults).problems.length)
  assert.throws(() => plan(group(['é.js', 'e\u0301.js'])))
  for (const path of [
    '../a',
    '/etc',
    '..',
    'C:\\test',
    'a/b:/x',
    'a/./b',
    'NUL',
    'a\u202eb',
    'a.',
    'x//y',
    'a\\b',
    'a\0b',
  ])
    assert.throws(() => validatePath(path))
})
test('credential screening and private paths', () => {
  for (const p of [
    '.env',
    '.env.local',
    'a/.git/abc',
    'secrets.json',
    'id_ed25519',
    'user.key',
    'foo/.github/workflows/test.yml',
    'node_modules/pkg',
  ])
    assert.ok(exclusion(p))
  assert.ok(sensitive('api_key = "fixtureValue42"'))
  assert.equal(sensitive('const safe = 42;'), false)
})
test('skip links, skip credentials across stream chunks, preserve binary files', async (t) => {
  const { src, out } = await dir(t)
  await write(src, 'test.js', 'const a=1;')
  await write(src, 'private.txt', ' '.repeat(131069) + 'password="long-secret-value"')
  await write(src, '.env', 'PRIVATE')
  if (process.platform !== 'win32') await fs.symlink(join(src, 'test.js'), join(src, 'outside.js'))
  await write(src, 'asset.bin', Buffer.alloc(12 * 1024 * 1024, 65))
  const res = await migrate(src, await scan(src, defaults), { out })
  assert.equal(res.counts.skip, process.platform === 'win32' ? 2 : 3)
  assert.equal((await fs.stat(join(out, 'asset.bin'))).size, 12582912)
  assert.ok(!JSON.stringify(res).includes('long-secret-value'))
})
test('dry-run graph handles cycles, ignores commented JS and flags stale imports', async () => {
  const items = plan([record('a.js', 2), record('b.js', 2)], defaults, { 'a.js': 'keep' }).items
  const index = new Map(items.map((f) => [f.path, f]))
  Object.assign(items[0], await dependencies(items[0], "import './b.js'; // import './bogus.js'", index))
  Object.assign(items[1], await dependencies(items[1], "import './a.js'; import './absent.js'", index))
  assert.deepEqual(items[0].missing, [])
  assert.deepEqual(items[0].stale, ['b.js'])
  assert.deepEqual(items[1].missing, ['./absent.js'])
  assert.equal(order(items).length, 2)
})
test('no overwrite, input nesting or partial publication', async (t) => {
  const { root, src, out } = await dir(t)
  await write(src, 'main.php', '<?php class X {}')
  const job = await scan(src, defaults)
  await assert.rejects(migrate(src, job, { out: join(src, 'sub') }), /disjoint/)
  await assert.rejects(migrate(src, job, { out }), /Unsupported/)
  assert.deepEqual(await fs.readdir(root), ['in'])
  await fs.mkdir(out)
  await assert.rejects(migrate(src, job, { out }), /already exists/)
})
test('changed source aborts before writing output', async (t) => {
  const { src, out } = await dir(t)
  await write(src, 'x.js', 'let x=1')
  const job = await scan(src, defaults)
  await write(src, 'x.js', 'let x=2')
  await assert.rejects(migrate(src, job, { out }), /changed/)
  await assert.rejects(fs.stat(out), { code: 'ENOENT' })
})
test('integrity check catches new, changed and missing files', async (t) => {
  const { src, out } = await dir(t)
  await write(src, 'x.js', 'let x=1')
  await write(src, 'a.txt', 'a')
  await migrate(src, await scan(src, defaults), { out })
  await write(out, 'x.ts', 'xx')
  await fs.unlink(join(out, 'a.txt'))
  await write(out, 'z', '')
  assert.equal((await verify(out)).length, 3)
})
test('resumption and dependency invalidation', async (t) => {
  const { src, root, out, cache } = await dir(t)
  await write(src, 'a.js', "import './b.js'")
  await write(src, 'b.js', 'export const a=1')
  await write(src, 'c.js', 'const x=3')
  const go = async (dst) => migrate(src, await scan(src, defaults), { out: dst, cache })
  await go(out)
  assert.equal((await go(join(root, 'again'))).files.filter((f) => f.reused).length, 3)
  await write(src, 'b.js', 'export const a=42')
  assert.equal((await go(join(root, 'changed'))).files.filter((f) => f.reused).length, 1)
})
test('archive round trip, ZIP copy, skip and integrity report', async () => {
  const zip = await makeZip(
    [
      { mode: 'copy', out: 'a/c.png', load: () => new Blob([new Uint8Array([0, 1, 2])]) },
      { mode: 'local', out: 'b.ts', result: { code: 'let b=1' } },
      { mode: 'skip', out: '.env' },
    ],
    {},
  )
  const files = await fromZip(zip)
  assert.equal(files.length, 3)
  assert.ok(files.at(-1).skip)
  assert.equal(await (await files[1].load()).text(), 'let b=1')
  assert.deepEqual(new Uint8Array(await (await files[0].load()).arrayBuffer()), new Uint8Array([0, 1, 2]))
})
test('reject non-portable paths inside archives', async () => {
  const w = new ZipWriter(new BlobWriter(), { level: 0 })
  await w.add('../x', new BlobReader(new Blob(['bad'])))
  await assert.rejects(fromZip(await w.close()), /Unsafe/)
})
test('component refuses to compile unsupported code or empty results', async () => {
  const x = plan([record('a.php', 2)], defaults).items[0]
  await assert.rejects(convert(x, '<?php echo $_GET["s"];', new Map()), /Unsupported/)
  const j = plan([record('a.js', 1)], defaults).items[0]
  await assert.rejects(convert(j, 'export const =', new Map()))
})
test('AI disabled without explicit cloud consent and finite budget', () => {
  assert.throws(() => makeAgent({ ai: 'openai', 'max-calls': '2' }), /allow-cloud/)
  assert.throws(() => makeAgent({ ai: 'ollama' }), /positive/)
  assert.throws(() => makeAgent({ ai: 'ollama', model: 'test:cloud', 'max-calls': 1 }))
  const data = 'x'.repeat(12001) + '😀\n' + 'y'.repeat(35000)
  assert.equal(chunks(data).join(''), data)
})
test('simulated Ollama translation, reviewer correction, no provider-selected paths', async (t) => {
  const { src, out } = await dir(t)
  await write(src, 'a.py', 'print(5)')
  let calls = 0
  const provider = async (url, req) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat')
    assert.equal(req.redirect, 'error')
    assert.ok(!req.headers.Authorization)
    calls++
    return Response.json({
      done: true,
      message: {
        content: JSON.stringify(
          calls === 1
            ? { code: 'console.log(1)', path: '../wrong.js' }
            : { fixed: 'console.log(5)', issues: ['check stdout'] },
        ),
      },
    })
  }
  const res = await migrate(
    src,
    await scan(src, { py: 'js' }),
    { out, ai: 'ollama', 'max-calls': 2 },
    provider,
  )
  assert.equal(await read(out, 'a.js'), 'console.log(5)')
  assert.equal(res.calls, 2)
  assert.equal(res.files[0].notes[0], 'check stdout')
})
test('simulated AI budget stops before partial output', async (t) => {
  const { src, out } = await dir(t)
  await write(src, 'a.py', 'print(1)')
  const provider = async () =>
    Response.json({ done: true, message: { content: '{"code":"console.log(1)"}' } })
  await assert.rejects(
    migrate(src, await scan(src, { py: 'js' }), { out, ai: 'ollama', 'max-calls': 1 }, provider),
    /budget/,
  )
  await assert.rejects(fs.stat(out), { code: 'ENOENT' })
})

test('CLI to browser handoff checks source and output hashes and rejects changed output', async (t) => {
  const { reviewFolder } = await import('../dist/core/review.mjs')
  const { src, out } = await dir(t)
  await write(src, 'cart.js', 'const count = 2;')
  await write(src, 'before.txt', 'a')
  const job = await scan(src, defaults)
  await migrate(src, job, { out })
  const actual = await Promise.all(
    (await fs.readdir(out)).map(async (path) => ({
      path,
      blob: new Blob([await fs.readFile(join(out, path))]),
    })),
  )
  const originals = job.items.map((f) => ({
    ...f,
    load: async () => new Blob([await fs.readFile(join(src, f.path))]),
  }))
  const results = await reviewFolder(originals, actual)
  assert.equal(results.find((f) => f.lang === 'js').result.code, 'const count = 2;')
  actual.find((f) => f.path === 'cart.ts').blob = new Blob(['different'])
  await assert.rejects(reviewFolder(originals, actual), /changed output/)
})
test('browser worker screens secrets and includes a digest for copies', async () => {
  let result
  globalThis.self = {
    postMessage: (v) => {
      result = v
    },
  }
  try {
    await import('../dist/worker.mjs')
    await self.onmessage({ data: { index: [] } })
    const item = { mode: 'copy', path: 'test.txt' }
    await self.onmessage({ data: { item, blob: new Blob(['abc']) } })
    assert.equal(result.outputHash, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    await self.onmessage({ data: { item, blob: new Blob(['password="sensitive123"']) } })
    assert.ok(result.skip)
  } finally {
    delete globalThis.self
  }
})
test('large source file over v1 character limit', async (t) => {
  const { src, out } = await dir(t)
  const line = '/*' + 'x'.repeat(140000) + '*/\n'
  await write(src, 'big.js', line + 'export const x = 42')
  const job = await scan(src, defaults)
  await migrate(src, job, { out })
  assert.ok((await read(out, 'big.ts')).startsWith(line))
})
test('reject duplicate archives and excessive expansion', async () => {
  const w = new ZipWriter(new BlobWriter(), { level: 0 })
  await w.add('A.js', new BlobReader(new Blob(['good'])))
  await w.add('a.js', new BlobReader(new Blob(['bad'])))
  await assert.rejects(fromZip(await w.close()), /Duplicate/)
  const z = new ZipWriter(new BlobWriter(), { level: 6 })
  await z.add('repetitive.txt', new BlobReader(new Blob(['a'.repeat(2100000)])))
  await assert.rejects(fromZip(await z.close()), /expansion/)
})
test('simulated cloud adapter enforces opt in, JSON and response completion', async () => {
  const original = process.env.OPENAI_API_KEY
  process.env.OPENAI_API_KEY = 'mock'
  try {
    const agent = makeAgent({ ai: 'openai', 'allow-cloud': true, 'max-calls': 2 }, async (url, r) => {
      assert.equal(r.headers.Authorization, 'Bearer mock')
      assert.equal(JSON.parse(r.body).store, false)
      return Response.json({ choices: [{ finish_reason: 'length', message: { content: '{}' } }] })
    })
    await assert.rejects(
      agent.convert({ path: 'a.py', lang: 'py', out: 'a.js', dst: 'js' }, 'print(5)', []),
      /Incomplete/,
    )
  } finally {
    if (original === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = original
  }
})
