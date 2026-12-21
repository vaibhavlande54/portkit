import { resolvePath } from './plan.mjs'
// Only literal in-project package entry points. Leave scripts and version ranges alone.
export function relink(item, text, index) {
  const data = JSON.parse(text)
  let changed = 0
  function link(s) {
    if (!s || s.startsWith('/') || s.includes('*')) return s
    const path = resolvePath(item.path, s)
    const f = index.get(path)
    if (!f || f.mode === 'skip' || f.out === f.path || !['js', 'ts'].includes(f.dst)) return s
    changed++
    return s.slice(0, s.lastIndexOf('.') + 1) + f.out.split('.').pop()
  }
  function visit(x, keys = false) {
    if (typeof x === 'string') return link(x)
    if (Array.isArray(x)) return x.map((v) => visit(v))
    if (x && typeof x === 'object') {
      const pairs = Object.entries(x).map(([k, v]) => [keys ? link(k) : k, visit(v)])
      if (new Set(pairs.map((p) => p[0])).size !== pairs.length) throw Error('Manifest alias conflict')
      return Object.fromEntries(pairs)
    }
    return x
  }
  for (const k of [
    'main',
    'module',
    'browser',
    'react-native',
    'bin',
    'exports',
    'imports',
    'jsdelivr',
    'unpkg',
  ]) {
    if (!Object.hasOwn(data, k)) continue
    data[k] = visit(data[k], ['browser', 'react-native'].includes(k))
  }
  return { code: changed ? JSON.stringify(data, null, 2) + '\n' : text, links: changed, check: 'Parsed' }
}
