// Shared between the browser and Node. No source or output execution.
export const version = '2.0.0-beta.1'
export const languages = {
  php: ['PHP', 'php phtml php8'],
  js: ['JavaScript', 'js jsx mjs cjs'],
  ts: ['TypeScript', 'ts tsx mts cts'],
  py: ['Python', 'py pyw'],
  rs: ['Rust', 'rs'],
  go: ['Go', 'go'],
  java: ['Java', 'java'],
  cs: ['C#', 'cs'],
  rb: ['Ruby', 'rb'],
  kt: ['Kotlin', 'kt kts'],
  swift: ['Swift', 'swift'],
  c: ['C', 'c h'],
  cpp: ['C++', 'cpp cc hpp cxx'],
  dart: ['Dart', 'dart'],
  scala: ['Scala', 'scala'],
  lua: ['Lua', 'lua'],
  sh: ['Shell', 'sh bash zsh'],
  vue: ['Vue', 'vue'],
  svelte: ['Svelte', 'svelte'],
  html: ['HTML', 'html htm'],
  css: ['CSS', 'css'],
  scss: ['Sass', 'scss sass'],
  sql: ['SQL', 'sql'],
  graphql: ['GraphQL', 'graphql gql'],
  json: ['JSON', 'json'],
  yaml: ['YAML', 'yaml yml'],
  toml: ['TOML', 'toml'],
  xml: ['XML', 'xml'],
  md: ['Markdown', 'md mdx'],
  other: ['Other', ''],
}
export const targets = Object.keys(languages).slice(0, 17)
const extensions = new Map(
  Object.entries(languages).flatMap(([k, [, ext]]) => ext.split(' ').map((e) => [e, k])),
)
export const label = (key) => languages[key]?.[0] || key
export const language = (path) =>
  extensions.get(path.includes('.') ? path.split('.').pop().toLowerCase() : '') || 'other'
export const fold = (p) => p.normalize('NFC').toLowerCase()
export function validatePath(path) {
  if (
    typeof path !== 'string' ||
    !path ||
    /[\\:<>"|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(path) ||
    path.split('/').some((s) => !s || /[. ]$/.test(s) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s))
  )
    throw Error('Unsafe or non-portable path. Use clean relative filenames.')
  return path
}
export function exclusion(path) {
  validatePath(path)
  const parts = fold(path).split('/'),
    name = parts.at(-1)
  if (
    parts.some((p) =>
      /^(?:\.git|\.hg|\.svn|\.idea|\.vscode|\.github|\.gitlab|\.devcontainer|\.husky|\.circleci|\.vercel|\.ssh|\.aws|\.kube|\.gnupg|\.azure|\.docker|\.config|\.portkit|\.portkit-cache)$/.test(
        p,
      ),
    )
  )
    return 'Private, VCS or automation path'
  if (
    parts.some((p) =>
      /^(node_modules|vendor|__pycache__|\.venv|venv|\.next|\.nuxt|\.cache|\.turbo|target|coverage|__macosx)$/.test(
        p,
      ),
    )
  )
    return 'Build or dependency directory'
  if (
    /^(?:\.env(?:[.-].*)?|.*\.env|\.npmrc|\.pypirc|\.netrc|\.git-credentials|\.gitconfig|\.yarnrc.*|\.htpasswd|\.gitlab-ci.yml|jenkinsfile|\.gitattributes|\.gitmodules|id_(?:rsa|dsa|ecdsa|ed25519).*|auth\.json|.*(?:credentials?|secrets?|service[-_]?account)(?:[._-].*)?|.*\.(?:key|pem|pfx|p12|jks|kdbx|keystore|sqlite3?|db)|\.ds_store)$/.test(
      name,
    )
  )
    return 'Sensitive or local configuration'
  if (name === 'portkit-report.json') return 'Reserved report name'
  return ''
}
export const sensitive = (text) =>
  /-----BEGIN (?:[A-Z0-9 ]* )?PRIVATE KEY-----|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|(?:sk-(?:proj-)?|gh[pousr]_|github_pat_|xox[baprs]-)[a-zA-Z0-9_\-]{18,}|(?:api[_-]?key|password|access[_-]?token|secret|authorization)["']?\s*[:=]\s*["'][^"'\r\n]{8,}["']|(?:https?|postgres(?:ql)?|mysql):\/\/[^/\s:@]+:[^/@\s]+@/i.test(
    text,
  )
export function record(path, size, extra = {}) {
  return { path, size, lang: language(path), skip: exclusion(path), ...extra }
}
export const defaults = { js: 'ts', php: 'rs' }
export const local = (src, dst) => ['js:ts', 'ts:js', 'php:rs'].includes(src + ':' + dst)
export function checkRules(rules) {
  for (const [from, to] of Object.entries(rules)) {
    if (!Object.hasOwn(languages, from) || (!targets.includes(to) && to !== 'keep'))
      throw Error('Unknown mapping: ' + from + ' → ' + to)
  }
}
export function rename(path, src, dst) {
  if (dst === src) return path
  const ext = path.split('.').pop().toLowerCase()
  const alt =
    src === 'js' && dst === 'ts'
      ? { jsx: 'tsx', mjs: 'mts', cjs: 'cts' }
      : src === 'ts' && dst === 'js'
        ? { tsx: 'jsx', mts: 'mjs', cts: 'cjs' }
        : {}
  return validatePath(path.slice(0, path.lastIndexOf('.') + 1) + (alt[ext] || dst))
}
export function plan(rows, rules = {}, overrides = {}) {
  checkRules(rules)
  const inputs = new Set(),
    outputs = new Map(),
    folders = new Set(),
    problems = []
  const items = rows.map((row) => {
    const { path, lang } = row
    validatePath(path)
    const k = fold(path)
    if (inputs.has(k)) throw Error('Duplicate input: ' + path)
    inputs.add(k)
    let dst = Object.hasOwn(overrides, path) ? overrides[path] : rules[lang]
    if (dst && dst !== 'keep' && !targets.includes(dst)) throw Error('Unknown target for ' + path)
    if (!dst || dst === 'keep' || row.skip || /\.d\.[cm]?ts$/i.test(path) || lang === 'other') dst = lang
    const out = rename(path, lang, dst)
    const mode = row.skip ? 'skip' : dst === lang ? 'copy' : local(lang, dst) ? 'local' : 'ai'
    if (mode !== 'skip') {
      const o = fold(out)
      if (outputs.has(o)) problems.push('Both ' + outputs.get(o) + ' and ' + path + ' produce ' + out)
      outputs.set(o, path)
      for (let i = o.indexOf('/'); i >= 0; i = o.indexOf('/', i + 1)) folders.add(o.slice(0, i))
      if (exclusion(out)) problems.push('Restricted destination: ' + out)
    }
    return { ...row, dst, out, mode }
  })
  if (items.some((f) => ['js', 'ts'].includes(f.lang) && f.mode === 'local')) {
    for (const f of items) {
      if (
        f.mode === 'copy' &&
        /(^|\/)package\.json$/.test(f.path) &&
        !Object.hasOwn(rules, 'json') &&
        !Object.hasOwn(overrides, f.path)
      ) {
        f.mode = 'local'
        f.link = true
      }
    }
  }
  for (const dir of folders) if (outputs.has(dir)) problems.push('File conflicts with a directory: ' + dir)
  return { items, problems }
}
export function resolvePath(from, spec) {
  const names = from.split('/').slice(0, -1)
  for (const part of spec.split('/')) {
    if (part === '..') {
      if (!names.length) return null
      names.pop()
    } else if (part && part !== '.') names.push(part)
  }
  return names.join('/')
}
export function resolveImport(item, spec, byPath) {
  const base = resolvePath(item.path, spec)
  if (!base) return null
  const options = [
    base,
    ...[
      '.ts',
      '.tsx',
      '.js',
      '.jsx',
      '.mjs',
      '.cjs',
      '.mts',
      '.cts',
      '/index.js',
      '/index.ts',
      '/index.jsx',
      '/index.tsx',
      '.py',
      '/__init__.py',
    ].map((s) => base + s),
    base.replace(/\.js$/, '.ts'),
  ]
  return options.find((p) => byPath.has(p) && byPath.get(p).mode !== 'skip')
}
export async function dependencies(item, code, byPath) {
  const imports = [],
    missing = [],
    external = []
  let matches = []
  if (['js', 'ts'].includes(item.lang)) {
    const { default: ts } = await import('../vendor/ts.mjs')
    matches = ts.preProcessFile(code, true, true).importedFiles.map((x) => [null, x.fileName])
  }
  if (item.lang === 'php')
    matches = code.matchAll(/\b(?:include|require)(?:_once)?\s*\(?\s*['"]([^'"\n]+)['"]/gi)
  if (item.lang === 'py') matches = code.matchAll(/^\s*(?:from|import)\s+([\w.]+)/gm)
  if (item.lang === 'rs') matches = code.matchAll(/^\s*use\s+(\w+)/gm)
  for (const [, spec] of matches) {
    if (spec.length > 400) continue
    let to
    if (item.lang === 'py') {
      const dots = spec.match(/^\.*/)[0].length
      const mod = '../'.repeat(Math.max(0, dots - 1)) + spec.slice(dots).replaceAll('.', '/')
      to = resolveImport(item, mod, byPath)
      if (!to && !dots) {
        external.push(spec)
        continue
      }
    } else {
      if (item.lang !== 'php' && !spec.startsWith('.')) {
        external.push(spec)
        continue
      }
      to = resolveImport(item, spec, byPath)
    }
    if (to) imports.push(to)
    else missing.push(spec)
  }
  const stale = item.mode === 'copy' ? [...new Set(imports)].filter((p) => byPath.get(p).out !== p) : []
  return {
    stale,
    imports: [...new Set(imports)],
    missing: [...new Set(missing)],
    external: [...new Set(external)],
  }
}
export function order(items) {
  const index = new Map(items.map((f) => [f.path, f])),
    seen = new Set(),
    result = []
  for (const root of items) {
    const stack = [[root, false]]
    while (stack.length) {
      const [item, ready] = stack.pop()
      if (ready) {
        result.push(item)
        continue
      }
      if (!item || seen.has(item)) continue
      seen.add(item)
      stack.push([item, true])
      for (const p of item.imports || []) stack.push([index.get(p), false])
    }
  }
  return result
}
export function formatSize(n) {
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024
    i++
  }
  return +n.toFixed(1) + ' ' + u[i]
}
export const utf8 = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes)
export const bytes = (s) => new TextEncoder().encode(s)
export async function hash(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('')
}
