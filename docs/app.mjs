import { reviewFolder } from './core/review.mjs'
import { icons } from './icons.mjs'
import { sample } from './core/example.mjs'
import {
  plan,
  record,
  formatSize,
  bytes,
  order,
  targets,
  label,
  local,
  defaults,
  version,
  sensitive,
  fold,
} from './core/plan.mjs'
import { fromZip, makeZip } from './core/archive.mjs'
const $ = (id) => document.getElementById(id),
  app = $('app'),
  dialog = $('dialog')
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const icon = (i) => icons[i] || icons.braces
const button = (title, action, i, style = '', data = '') =>
  `<button type="button" data-action="${action}" data-id="${esc(data)}" aria-label="${esc(title)}" title="${esc(title)}" class="${style}">${i ? icon(i) : ''}${style === 'plain' ? '' : '<span>' + esc(title) + '</span>'}</button>`
const colours = {
  php: '#9286eb',
  js: '#f5cf56',
  ts: '#5a9df5',
  rs: '#ef885c',
  py: '#5aabfa',
  css: '#39d8ae',
  sql: '#f288a1',
  json: '#97a8c3',
  html: '#ea7958',
  go: '#42bbd5',
  rb: '#df636b',
  java: '#ef8a54',
  sh: '#8fcf72',
  md: '#829fba',
  vue: '#38af81',
  other: '#a5b6d6',
}
const color = (k) => colours[k] || '#8596ba'
const logo = (k) =>
  `<span class="langIcon ${k}" style="--lc:${{ php: '#6467ae', sql: '#386a92', js: '#d7aa04', py: '#3478b3', rs: '#bf5020', css: '#058774', json: '#455674' }[k] || color(k)};--bg:${color(k)}22">${icon('l' + k)}</span>`
const pill = (kind, text) =>
  `<span class="pill ${kind}">${icon({ local: 'arrow-left-right', ai: 'terminal', copy: 'copy', bad: 'circle-alert', warn: 'triangle-alert', skip: 'lock-keyhole', pass: 'circle-check' }[kind])}${esc(text)}</span>`
let toastTimer
function toast(msg) {
  $('toast').textContent = msg
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('toast').hidden = true), 4100)
}
function pop(title, html, wide = false) {
  dialog.className = wide ? 'wide' : ''
  dialog.innerHTML = `<div class="row"><h2>${esc(title)}</h2>${button('Close', 'close', 'x', 'plain').replace('class="plain"', 'class="plain end"')}</div><div class="stack">${html}</div>`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
function error(e) {
  pop(
    'Could not finish',
    `<p class="note bad">${esc(e.message || e)}</p><p>Original files are unchanged. For large repositories, use the local runner.</p>${button('CLI instructions', 'cli', 'terminal')}`,
  )
}
function saveFile(name, blob) {
  const a = document.createElement('a'),
    url = URL.createObjectURL(blob)
  a.download = name.replace(/[^\w.-]/g, '-')
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
const saveJSON = (name, data) =>
  saveFile(name, new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
let name,
  rows = [],
  rules = {},
  overrides = {},
  example = false,
  items = [],
  problems = [],
  tab = 'map',
  screen = 'home',
  filter = '',
  page = 0,
  busy = false,
  worker,
  checks = {},
  ran = false,
  activeFile = 0
const readHistory = () => {
  try {
    return JSON.parse(localStorage.getItem('pk-runs-v2')) || []
  } catch {
    return []
  }
}
let history = readHistory(),
  preset
function nav(screen) {
  $('nav').innerHTML =
    `<div class="brand"><img alt="" src="mark.svg">Portkit</div>` +
    [
      ['Workspace', 'home', 'layout-dashboard'],
      ['History', 'history', 'history'],
      ['Guide', 'guide', 'book-open'],
    ]
      .map(([t, a, i]) => button(t, a, i, a === screen ? 'active' : ''))
      .join('') +
    button('Local CLI', 'cli', 'terminal', 'cli end')
}
function setProject(title, files, demo = false) {
  if (!files.length) throw Error('No files selected')
  const map = preset?.rules || { ...defaults }
  const ov = preset?.overrides || {}
  plan(files, map, ov)
  rows = files
  name = title
  rules = map
  overrides = ov
  example = demo
  preset = null
  reset()
  home()
}
function reset() {
  const p = plan(rows, rules, overrides)
  items = p.items
  problems = p.problems
  ran = false
  tab = 'map'
  checks = {}
  page = 0
  filter = ''
}
function demo() {
  const files = Object.entries(sample).map(([p, c]) =>
    record(p, bytes(c).length, { load: async () => new Blob([c]) }),
  )
  setProject('atlas-store', files, true)
}
function groups() {
  const map = new Map()
  for (const f of items) {
    if (!map.has(f.lang)) map.set(f.lang, [])
    map.get(f.lang).push(f)
  }
  return [...map].sort((a, b) => b[1].length - a[1].length)
}
function diagram(g) {
  // Source and target lanes track the selected routes.
  const first = g.slice(0, 6),
    last = [...new Set(first.map(([, list]) => list[0].dst))]
  function side(langs, right) {
    return langs
      .map((l, i) => {
        const y = 100 + (i - (langs.length - 1) / 2) * (langs.length === 6 ? 30 : 35),
          c = color(l)
        const sy = 100 + (i - (langs.length - 1) / 2) * 7
        const line = `M 47 ${y} H 102 C 154 ${y} 161 ${sy} 225 ${sy} L 245 ${sy}`
        return `<g transform="${right ? 'translate(500 0) scale(-1 1)' : ''}"><path d="${line}" stroke="${c}" opacity=".13" stroke-width="6" fill="none"/><path d="${line}" stroke="${c}" opacity=".93" stroke-width="1.6" fill="none"/><circle cx="${84 + i * 4}" cy="${y}" r="3" fill="${c}"/><circle cx="46" cy="${y}" r="3.5" fill="${c}"/></g><g transform="translate(${right ? 476 : 24} ${y})"><rect x="-16" y="-12" width="32" height="24" rx="6" fill="${c}" fill-opacity=".12" stroke="${c}" stroke-opacity=".4"/><text text-anchor="middle" font-family="Mono, monospace" font-weight="650" font-size="${l.length > 3 ? 10 : 12}" y="4" fill="${c}">${esc(l.toUpperCase().slice(0, 4))}</text></g>`
      })
      .join('')
  }
  return `<svg class="viz" viewBox="0 0 500 200" aria-hidden="true"><defs><radialGradient id="light"><stop stop-color="#24f4ba" stop-opacity=".36"/><stop offset="1" stop-color="#25d1ec" stop-opacity="0"/></radialGradient><linearGradient id="lid" x2=".7" y2="1"><stop stop-color="#9fffe5"/><stop offset="1" stop-color="#39dfba"/></linearGradient><linearGradient id="wall" x2=".8" y2="1"><stop stop-color="#35b6c5"/><stop offset="1" stop-color="#234e7d"/></linearGradient></defs>
  <ellipse cx="250" cy="104" rx="114" ry="98" fill="url(#light)"/>${side(
    first.map((a) => a[0]),
    false,
  )}${side(last, true)}
  <g stroke-linejoin="round" stroke-width="1.45">
  <path d="M181 128 250 91 319 128 250 167Z" stroke="#60ffdb" stroke-dasharray="3 5" opacity=".55" fill="none"/>
  ${[28, 14, 0].map((dy, i) => `<g transform="translate(0 ${dy})"><path d="M198 82 250 54 302 82 302 94 250 123 198 94Z" stroke="${i === 2 ? '#80ffe7' : '#44d8d2'}" fill="url(#wall)"/><path d="M250 111V123L302 94V82Z" fill="#14666e" stroke="#6aeadb"/><path d="M198 82 250 53 302 82 250 111Z" fill="${i === 2 ? 'url(#lid)' : '#15405c'}" stroke="#83ffe9"/></g>`).join('')}
  <path d="M238 76 228 82 239 88 M262 76 272 82 261 88 M255 72 245 92" stroke="#0d4253" stroke-width="3.4" stroke-linecap="round" fill="none"/></g></svg>`
}
function select(lang, val, type, id) {
  const linker = type === 'rule' ? lang === 'json' && items.some((f) => f.link) : items[id].link
  const v = linker ? 'link' : val && val !== lang ? val : 'keep'
  const option = (k) => `<option value="${k}" ${v === k ? 'selected' : ''}>${esc(label(k))}</option>`
  const offline = targets.filter((k) => local(lang, k)),
    online = targets.filter((k) => k !== lang && !local(lang, k))
  return `<div class="target">${v === 'keep' ? icon('copy') : logo(v)}<select aria-label="Target for ${esc(type === 'rule' ? label(lang) : items[id].path)}" data-${type}="${id}">${linker ? '<option selected disabled>Update paths</option>' : ''}<option value="keep" ${v === 'keep' ? 'selected' : ''}>Keep original</option>${offline.length ? '<optgroup label="On device">' + offline.map(option).join('') + '</optgroup>' : ''}${lang !== 'other' ? '<optgroup label="AI via CLI">' + online.map(option).join('') + '</optgroup>' : ''}</select>${icon('chevron-down')}</div>`
}
function home() {
  screen = 'home'
  nav(screen)
  const g = groups(),
    total = items.reduce((a, f) => a + f.size, 0),
    count = items.length
  app.innerHTML = `<div class="row heading"><div><h1>Migration workspace</h1><p>Choose how each language in your project should be converted.</p></div>
  <div class="row btns end">${button('Import GitHub', 'github', 'lgithub')}${button('Open project', 'open', 'folder-open', 'primary')}</div></div>
  <section class="card pad row wrap" style="margin-bottom:16px;gap:12px"><div><h3>Portkit for Android</h3><small>Free beta · Android 8+ · 1.3 MB · MIT licensed</small></div><a class="btn row end" href="./Portkit-Android-beta.apk" download>${icon('download')} Download APK</a></section>
  <section class="hero"><div class="summary"><div class="row projectName">${icon('folder-closed')}<h2 class="ellipsis" title="${esc(name)}">${esc(name)}</h2><span class="badge">${example ? 'Example' : 'Local session'}</span></div>
  <div class="row stats">${count.toLocaleString()} files<span></span>${g.length} languages<span></span>${formatSize(total)}</div>
  <div class="stackbar">${g.map(([l, a]) => `<i style="flex:${a.length};background:${color(l)}"></i>`).join('')}</div>
  <div class="key">${g
    .slice(0, 6)
    .map(
      ([l, a]) =>
        `<span class="row"><i class="dot" style="background:${color(l)}"></i>${label(l)} ${a.length}</span>`,
    )
    .join('')}${g.length > 6 ? '+' + (g.length - 6) : ''}</div></div>${diagram(g)}</section>
  <section class="section card"><div class="tabs" id="tabs"></div><div id="content"></div></section>
  <div id="under" class="row under"></div>`
  draw()
}
function counts() {
  const count = (m) => items.filter((x) => x.mode === m).length
  return {
    local: count('local'),
    ai: count('ai'),
    copy: count('copy'),
    skip: count('skip'),
    failed: items.filter((f) => f.error).length,
  }
}
const canExport = () =>
  ran &&
  !problems.length &&
  items.every((x) => x.mode === 'skip' || (x.mode === 'copy' ? x.outputHash : x.result)) &&
  items.some((f) => f.result)
function draw() {
  const c = counts(),
    ready = canExport()
  $('tabs').innerHTML =
    [
      ['Language map', 'map', 'route'],
      ['Files', 'files', 'files'],
      ['Dependencies', 'deps', 'network'],
      ['Review', 'review', 'list-checks'],
    ]
      .map(([t, k, i]) => button(t, 'tab', i, 'tab ' + (tab === k ? 'active' : ''), k))
      .join('') +
    `<div class="row end actions">${button('Save plan', 'plan', 'download')}${ready ? button('Export ZIP', 'export', 'file-archive', 'primary') : c.ai ? button('Run with CLI', 'cli', 'terminal', 'primary') : button('Run migration', 'run', 'play', 'primary')}</div>`
  $('under').innerHTML =
    `<span class="row">${icon('shield-check')}Files stay on this device in browser mode</span><span>${c.local + c.ai} to convert · ${c.copy} to keep · ${c.skip} skipped</span>`
  const body = $('content')
  if (tab === 'map') {
    body.innerHTML =
      (problems.length ? '<div class="note bad">' + esc(problems.slice(0, 5).join(' · ')) + '</div>' : '') +
      (c.ai
        ? '<div class="note">AI routes run in the local CLI. Save this plan and choose a provider there.</div>'
        : '') +
      `<div class="tableRow th"><span>Source language</span><span>Files</span><span>Target language</span><span>Action</span><span></span></div>` +
      groups()
        .map(([l, a]) => {
          const mode = a.find((f) => f.mode !== 'skip')?.mode || 'skip'
          const mixed =
            a.some((f) => !f.skip && f.mode !== mode) || a.some((f) => Object.hasOwn(overrides, f.path))
          return `<div class="tableRow"><div class="language">${logo(l)}<span class="ellipsis">${label(l)}</span></div><div class="num">${a.length}<small>${a.length === 1 ? 'file' : 'files'}</small></div>${select(l, rules[l], 'rule', l)}${a.some((f) => f.link) ? pill('local', 'Link paths') : mixed ? pill('warn', 'Custom') : pill(mode, { local: 'Convert', skip: 'Skip', copy: 'Preserve', ai: 'AI via CLI' }[mode])}${button('Show ' + label(l) + ' files', 'group', 'chevron-right', 'plain', l)}</div>`
        })
        .join('')
  } else if (tab === 'files') fileList()
  else if (tab === 'deps') deps()
  else review()
}
function fileList() {
  $('content').innerHTML =
    `<div class="pad row wrap"><input id="search" type="search" value="${esc(filter)}" placeholder="Search paths or use lang:php" aria-label="Find files"><span id="total" class="meta end"></span>${button('Clear', 'clear', null, 'link')}</div><div id="results"></div>`
  $('search').oninput = (e) => {
    filter = e.target.value
    page = 0
    results()
  }
  results()
}
function results() {
  const q = fold(filter),
    match = items
      .map((f, i) => [f, i])
      .filter(([f]) => (q.startsWith('lang:') ? f.lang === q.slice(5) : fold(f.path).includes(q)))
  $('total').textContent = match.length + ' matching files'
  $('results').innerHTML =
    match
      .slice(page * 50, page * 50 + 50)
      .map(
        ([f, i]) =>
          `<div class="fileRow"><div><div class="path">${esc(f.path)}</div><small>${formatSize(f.size)} · ${esc(f.skip || label(f.lang))}</small></div>${f.skip || /\.d\.[cm]?ts$/i.test(f.path) ? '<span class="meta">Protected</span>' : select(f.lang, f.dst, 'file', i)}${f.error ? pill('bad', 'Blocked') : f.result ? pill('pass', 'Ready') : pill(f.mode, { copy: 'Keep', skip: 'Skip', local: 'Convert', ai: 'AI' }[f.mode])}${f.skip ? '' : button('Inspect ' + f.path, 'inspect', 'eye', 'plain', i)}</div>`,
      )
      .join('') +
    `<div class="row pad">${page ? button('Previous', 'prev', 'chevron-left') : ''}${match.length > (page + 1) * 50 ? button('Next', 'next', 'chevron-right') : ''}</div>`
}
function deps() {
  const list = items.filter((f) => f.imports)
  $('content').innerHTML =
    `<div class="pad stack"><div class="row wrap"><h3>Import paths</h3>${button('Scan dependencies', 'scan', 'search', 'end')}</div><p>Detect literal imports and includes in JS, TS, PHP, Python and Rust. Dynamic imports, framework aliases and package versions need manual review.</p>
  ${list.length ? `<p class="note">${list.length} source files inspected · ${list.reduce((n, f) => n + f.imports.length, 0)} local references · ${list.reduce((n, f) => n + f.missing.length, 0)} unresolved</p>` : ''}
  ${list
    .filter((f) => f.imports.length + f.missing.length + f.external.length)
    .slice(page * 50, page * 50 + 50)
    .map(
      (f) =>
        `<div><h4 class="path">${esc(f.path)}</h4><small>${esc([...f.imports, ...f.external.map((x) => x + ' (package)'), ...f.missing.map((x) => x + ' (unresolved)')].join(' · '))}</small></div>`,
    )
    .join('')}
  <div class="row">${page ? button('Previous', 'prev', 'chevron-left') : ''}${list.filter((f) => f.imports.length + f.missing.length + f.external.length).length > (page + 1) * 50 ? button('Next', 'next', 'chevron-right') : ''}</div></div>`
}
function review() {
  const c = counts(),
    converted = items.filter((f) => f.result).length
  const issues = [
    ...problems,
    ...items.flatMap((f) =>
      [
        f.error,
        f.skip,
        ...(f.result?.notes || []),
        f.stale?.length ? 'Preserved file points to renamed dependencies: ' + f.stale.join(', ') : '',
        f.missing?.length ? 'Unresolved: ' + f.missing.join(', ') : '',
      ]
        .filter(Boolean)
        .map((msg) => f.path + ' · ' + msg),
    ),
  ]
  const mapped = items.filter((f) => f.mode === 'local' || f.mode === 'ai')
  $('content').innerHTML =
    `<div class="pad stack"><div class="row wrap"><h3>Migration review</h3>${button('Load CLI output', 'loadResult', 'folder-input', 'end')}</div>
  <small>To review an AI run, keep the original project and mappings open, then load the verified CLI output folder.</small>
  <div class="note ${c.failed || problems.length ? 'warn' : ''}">${ran ? converted + ' of ' + mapped.length + ' converted · ' + c.failed + ' blocked · ' + c.copy + ' preserved. ' + (canExport() ? 'Inspect the code, then export and run your project tests.' : 'Resolve blocked files in Files or switch to the CLI.') : 'Run a migration to compare source and output.'}</div>
  ${issues.length ? `<details open><summary>Findings (${issues.length})</summary><pre>${esc(issues.join('\n'))}</pre></details>` : ''}
  ${
    ran
      ? `<p>Parsed means a syntax check passed. Rust output requires a build. File checks do not prove equivalent behavior.</p>
  <div class="row wrap">${button('Run file checks', 'validate', 'shield-check')}${button('Download report', 'report', 'download')}</div>
  <div id="validation"></div>${mapped
    .slice(page * 50, page * 50 + 50)
    .map(
      (f) =>
        `<div class="row wrap"><div class="path">${esc(f.out)}</div>${f.error ? pill('bad', 'Blocked') : f.result ? pill(f.result.check === 'Parsed' ? 'pass' : 'warn', f.result.edited ? 'Edited' : f.result.check) : ''}${button('Compare', 'inspect', 'diff', 'end', items.indexOf(f))}</div>`,
    )
    .join('')}
  <div class="row">${page ? button('Previous', 'prev', 'chevron-left') : ''}${mapped.length > (page + 1) * 50 ? button('Next', 'next', 'chevron-right') : ''}</div>`
      : ''
  }
  <h3>Local acceptance checklist</h3>
  ${['Review generated code, missing imports and configuration', 'Build in an isolated environment with no credentials', 'Run original and migrated tests on the same fixtures', 'Compare outputs and document any intentional differences'].map((title, i) => `<label class="checkline"><input type="checkbox" data-check="${i}" ${checks[i] ? 'checked' : ''}>${title}</label>`).join('')}
  ${example ? '<pre>node tests/cart.mts\nrustc api/main.rs -o cart\n./cart\npython analytics/test_revenue.py</pre><small>For the default example after extraction. Node and Rust should both print total=355.</small>' : ''}
  ${button('Open VS Code and deployment guide', 'guide', 'book-open')}</div>`
}
function snapshot() {
  return {
    version,
    name,
    rules,
    overrides,
    counts: counts(),
    manualChecks: checks,
    tests: 'No automatic runtime tests',
    files: items.map(({ load, result, ...f }) => ({
      ...f,
      ...(result
        ? { check: result.check, edited: result.edited, links: result.links, outputHash: result.outputHash }
        : {}),
    })),
  }
}
function remember() {
  history = [
    {
      name,
      rules: { ...rules },
      overrides: { ...overrides },
      when: Date.now(),
      count: items.length,
      example,
      ready: canExport(),
    },
    ...history,
  ].slice(0, 40)
  try {
    localStorage.setItem('pk-runs-v2', JSON.stringify(history))
  } catch {
    toast('Storage unavailable. History is temporary.')
  }
}
function showHistory() {
  screen = 'history'
  nav(screen)
  app.innerHTML = `<div class="row heading"><div><h1>Project history</h1><p>Reuse the last 40 migration plans in this browser. Reopen the original files to run again.</p></div></div>
  <div class="card">${history.length ? history.map((r, i) => `<div class="row history"><div><h3 class="ellipsis">${esc(r.name)}</h3><small>${new Date(r.when).toLocaleString()} · ${r.count} files</small></div>${pill(r.ready ? 'pass' : 'warn', r.ready ? 'Converted' : 'Needs review')}${button('Reuse plan', 'reuse', 'rotate-ccw', '', i)}${button('Delete plan', 'delete', 'trash-2', 'plain', i)}</div>`).join('') : '<div class="center"><p>No runs yet. Try the example from the workspace.</p></div>'}</div><p class="section">History stores project names, rules, file overrides and run summaries locally. It does not store source code.</p>`
}
function initWorker() {
  worker = new Worker('worker.mjs', { type: 'module' })
  return request({ index: items.map(({ path, mode, out, dst }) => ({ path, mode, out, dst })) })
}
function request(payload) {
  return new Promise((resolve, reject) => {
    worker.onmessage = (e) => resolve(e.data)
    worker.onerror = () => reject(Error('Worker failed. Try the CLI for memory-intensive projects.'))
    worker.onmessageerror = () => reject(Error('Could not transfer this file to the worker.'))
    worker.postMessage(payload)
  })
}
let cancelled = false,
  cancelWork
async function task(title, fn) {
  if (busy) return
  busy = true
  cancelled = false
  pop(title, '<p id="stage"></p><progress id="progress"></progress>' + button('Cancel', 'cancel', 'x'))
  dialog.querySelector('[data-action="close"]').hidden = true
  try {
    await Promise.race([
      fn((n, total, text) => {
        if (cancelled) throw Error('Cancelled')
        $('stage').textContent = text
        $('progress').max = Math.max(total, 1)
        $('progress').value = n
      }),
      new Promise((_, reject) => {
        cancelWork = () => {
          cancelled = true
          reject(Error('Cancelled'))
        }
      }),
    ])
    dialog.close()
  } catch (e) {
    dialog.close()
    if (!cancelled) throw e
    toast('Operation cancelled.')
  } finally {
    worker?.terminate()
    worker = null
    busy = false
  }
}
dialog.oncancel = (e) => {
  if (busy) {
    e.preventDefault()
    cancelWork()
  }
}
function fileMeta(f) {
  const { path, out, lang, dst, mode, link } = f
  return { path, out, lang, dst, mode, link }
}
async function run(scanOnly = false) {
  if (!scanOnly && (problems.length || !counts().local)) {
    pop(
      'Check your selection',
      '<p>' + esc(problems.join(' · ') || 'Select at least one conversion before running.') + '</p>',
    )
    return
  }
  const draft = items.map((f) => ({ ...f }))
  await task(scanOnly ? 'Reading imports' : 'Migrating on this device', async (progress) => {
    await initWorker()
    const queue = scanOnly
      ? draft.filter((f) => ['php', 'py', 'js', 'ts', 'rs'].includes(f.lang))
      : order(draft)
    let n = 0
    for (const f of queue) {
      progress(n++, queue.length, f.path)
      if (f.mode === 'skip') continue
      if (!scanOnly) {
        delete f.result
        delete f.error
      }
      const blob = await f.load()
      if (cancelled) return
      const info = await request({ action: scanOnly ? 'inspect' : 'convert', item: fileMeta(f), blob })
      if (info.skip) {
        f.mode = 'skip'
        f.skip = info.skip
        delete f.result
      } else {
        if (scanOnly && info.error) throw Error('Cannot inspect ' + f.path + ' as source text')
        if (!scanOnly && info.error && f.mode === 'copy') throw Error(info.error)
        Object.assign(f, info)
      }
    }
    if (cancelled) return
    items = draft
    page = 0
    if (!scanOnly) {
      const blocked = new Set(items.filter((f) => f.skip || f.error).map((f) => f.path))
      for (const f of items)
        if (f.result && f.imports?.some((p) => blocked.has(p))) {
          f.error = 'Dependency was blocked'
          delete f.result
        }
      ran = true
      tab = 'review'
      checks = {}
      remember()
    }
    draw()
  })
}
async function validateRun() {
  const converted = items.filter((f) => f.result)
  if (!converted.length) return toast('No converted files to check')
  await task('Checking generated files', async (progress) => {
    await initWorker()
    let n = 0,
      parsed = 0
    for (const f of converted) {
      progress(n++, converted.length, f.out)
      const result = await request({ action: 'edit', item: fileMeta(f), code: f.result.code })
      if (result.error || result.result.outputHash !== f.result.outputHash)
        throw Error('File check failed: ' + f.out)
      if (result.result.check === 'Parsed') parsed++
    }
    $('validation').innerHTML =
      `<p class="note">${n} output hashes matched · ${parsed} parsed · ${n - parsed} still require a build.</p>`
  })
}
async function inspect(i) {
  const f = items[i]
  if (f.skip) return
  activeFile = i
  const blob = await f.load()
  const preview = await blob.slice(0, 150000).text()
  if (sensitive(preview)) throw Error('Possible credential. Preview withheld.')
  if (preview.includes('\0'))
    return pop('Binary asset', '<p>This file is preserved without modification.</p>')
  const r = f.result
  pop(
    f.path,
    `<small>${esc(label(f.lang))} · ${formatSize(f.size)} ${blob.size > 150000 ? '· first 150 KB shown' : ''}</small>${f.error ? '<p class="note bad">' + esc(f.error) + '</p>' : ''}
  <div class="${r ? 'grid' : 'stack'}"><div class="stack"><label for="original">Original</label><textarea id="original" readonly spellcheck="false"></textarea></div>
  ${r ? `<div class="stack"><label for="edited">${esc(f.out)}</label><textarea id="edited" spellcheck="false"></textarea></div>` : ''}</div>
  ${r ? button('Validate and save edit', 'edit', 'circle-check', 'primary') : ''}<div id="editError"></div>`,
    true,
  )
  $('original').value = preview
  if (r) $('edited').value = r.code
}
async function edit() {
  const f = items[activeFile],
    code = $('edited').value
  try {
    await initWorker()
    const r = await request({ action: 'edit', item: fileMeta(f), code })
    if (r.error) {
      $('editError').textContent = r.error
      return
    }
    f.result = r.result
    checks = {}
    dialog.close()
    draw()
    toast('Saved for this session')
  } finally {
    worker?.terminate()
    worker = null
  }
}
async function exportZip() {
  if (!canExport()) return
  const filename = name.replace(/[^\w.-]/g, '-') + '-migrated.zip'
  let handle
  if (
    items.reduce((n, x) => n + x.size, 0) > 134217728 &&
    window.showSaveFilePicker &&
    window.top === window.self
  ) {
    try {
      handle = await window.showSaveFilePicker({ suggestedName: filename })
    } catch (e) {
      if (e.name === 'AbortError') return
    }
  }
  const output = await handle?.createWritable()
  await task('Writing ZIP', async (progress) => {
    const data = await makeZip(items, snapshot(), (n, p) => progress(n, items.length, p), output)
    if (!output && !cancelled) saveFile(filename, data)
  })
}
function openProject() {
  pop(
    preset ? 'Reuse saved plan' : 'Open project',
    `<p>Select a complete project folder for local processing without an upload limit. Memory and disk capacity still apply.</p>
  <button class="option" data-action="folder">${icon('folder-open')}<span>Choose folder<small>Preserve subfolders and mixed languages</small></span></button>
  <div class="drop" id="drop">${icon('cloud-upload')}Drop a ZIP archive or individual files here${button('Browse files', 'upload', 'upload')}</div>
  <small>Untrusted ZIPs have expansion safeguards. Use the CLI for large projects. Sensitive filenames, automation and dependency folders are skipped.</small>
  ${button('Load example project', 'demo', 'box', 'link')}`,
  )
}
async function openFiles(files) {
  if (!files.length) return
  const first = files[0]
  if (files.length === 1 && /\.zip$/i.test(first.name) && !first.webkitRelativePath) {
    const data = await fromZip(first)
    setProject(first.name.replace(/\.zip$/i, ''), data)
  } else {
    const root = first.webkitRelativePath?.split('/')[0]
    const data = Array.from(files, (f) =>
      record(root ? f.webkitRelativePath.slice(root.length + 1) : f.name, f.size, { load: async () => f }),
    )
    setProject(root || first.name, data)
  }
  dialog.close()
}
function github() {
  pop(
    'Import a public repository',
    `<p>Enter a GitHub repository URL. Portkit reads its default branch and pins each file to its Git blob ID.</p>
  <label for="repo">Public repository URL</label><input type="url" id="repo" placeholder="https://github.com/owner/project">
  <small>GitHub API rate and file limits apply. For private or large repositories, clone locally and open the folder.</small>
  ${button('Import repository', 'pull', 'lgithub', 'primary')}`,
  )
}
async function pull() {
  const m = $('repo')
    .value.trim()
    .match(/^https:\/\/github\.com\/([a-z0-9_-]+)\/([a-z0-9_.-]+)\/?$/i)
  if (!m || !/[a-z0-9]/i.test(m[2]))
    return $('repo').setCustomValidity('Enter a full GitHub project URL') || $('repo').reportValidity()
  const base = 'https://api.github.com/repos/' + m[1] + '/' + m[2].replace(/\.git$/i, '')
  const get = async (path, blob = false) => {
    const res = await fetch(base + path, {
      headers: { Accept: blob ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' },
      credentials: 'omit',
      redirect: 'error',
    })
    if (!res.ok) throw Error('GitHub returned ' + res.status + '. Try a local folder or ZIP.')
    return blob ? res.blob() : res.json()
  }
  await task('Import GitHub', async (progress) => {
    progress(0, 1, 'Reading file tree')
    const tree = await get('/git/trees/HEAD?recursive=1')
    if (tree.truncated) throw Error('GitHub returned a partial tree. Open a local checkout.')
    const data = tree.tree
      .filter((x) => x.type !== 'tree')
      .map((x) => {
        if (!/^[a-f0-9]{40,64}$/.test(x.sha)) throw Error('Invalid Git ID')
        let saved
        const row = record(x.path, x.size || 0, {
          load: async () => (saved ||= await get('/git/blobs/' + x.sha, true)),
        })
        if (x.type !== 'blob' || x.mode === '120000') row.skip = 'Link or submodule'
        return row
      })
    if (!cancelled) setProject(m[2], data)
  })
}

function cli() {
  pop(
    'Local CLI',
    `<p>Run Portkit next to a trusted checkout. There is no upload or project quota. Use Node.js 22.18 or later. Extract the kit and open its folder in VS Code.</p>
  <a class="btn" download href="./Portkit-2.0-beta.zip">${icon('download')} Download developer kit</a>
  ${button('Save current route plan', 'plan', 'file-output')}
  <small>Put portkit-plan.json beside package.json. Replace ../repo with your project directory. Use a new output folder.</small>
  <pre>node bin/portkit.mjs plan ../repo --config portkit-plan.json

node bin/portkit.mjs migrate ../repo --config portkit-plan.json --out ../migrated --cache ../portkit-cache${counts().ai ? ' --ai ollama --max-calls 40' : ''}

node bin/portkit.mjs verify ../migrated</pre>
  <p class="note">For AI routes, start Ollama with a local coding model first. Add <code>--ai ollama --model qwen2.5-coder:7b --max-calls 40</code> to enable fallback. Cloud processing requires an explicit opt-in and an environment key.</p>
  <small>See the included README and SECURITY.md. Review skipped files and unknown dependencies before relying on the output. Use Review → Load CLI output to compare files in the browser.</small>`,
  )
}
function guide() {
  screen = 'guide'
  nav(screen)
  app.innerHTML = `<div class="row heading"><h1>Developer guide</h1>${button('Local CLI', 'cli', 'terminal', 'end')}</div>
  <article class="card pad stack prose">
  <h2>Plan a migration</h2>
  <p>Open an unpacked folder to avoid upload limits. For an archive, Portkit checks entry paths, compression ratios, a 1 GiB expansion ceiling and a 50,000 entry ceiling. Use the runner for repositories too large for this browser.</p>
  <p>Map each source language independently, then open Files to override individual routes. Review every route before running. Conflicting destinations stop the build. Unmapped files are preserved except excluded paths.</p>
  <h3>What runs locally</h3>
  <p>JavaScript to TypeScript keeps JavaScript behavior, adds primitive annotations from JSDoc and default arguments, and updates explicit relative imports. TypeScript to JavaScript uses the TypeScript compiler. Neither performs whole-program type checking.</p>
  <p>PHP to Rust covers a narrow subset of integer functions, simple assignments, literal requires and echo statements. Framework code, classes, database access and dynamic expressions require another route. Keep unsupported files, or use optional AI in the CLI.</p>
  <p>Dependency scanning detects common literal references. It cannot install packages or infer all version, framework, build and schema changes. Literal package.json entry points are updated by default for JS and TS. Select Keep original on JSON to opt out. Review package manifests, binaries, symlinks and scripts yourself.</p>
  <h3>Review and validate in VS Code</h3>
  <p>Run migration, open Review and compare the files. Export the ZIP, extract it into an empty folder and open it with File → Open Folder. Check the report and inspect unfamiliar code in restricted mode. Do not run untrusted code on a development machine with credentials.</p>
  <p>Run the original and migrated test suites in separate, disposable environments. Compare response bodies, exit status, database changes, boundary cases and invalid inputs. For the default example, use Node 22.18+, Rust and Python.</p>
  <pre>node tests/cart.mts
rustc api/main.rs -o cart
./cart
python analytics/test_revenue.py</pre>
  <p>Expect total=355 from both the Node and Rust programs. These sample commands apply only to atlas-store with the default mappings.</p>
  <h3>Publish a reviewed build</h3>
  <p>Open Source Control in VS Code. Initialize a fresh Git repository or branch, review the diff, exclude secrets and reports, then commit. Use Publish Branch or add the remote from <a href="https://github.com/new" target="_blank" rel="noopener noreferrer">GitHub</a>. Review changes in a pull request before merging.</p>
  <p>For supported web apps, select the repository at <a href="https://vercel.com/new" target="_blank" rel="noopener noreferrer">Vercel Import</a>. Confirm the web root, build command and output directory. Test a preview before promoting it. A CLI binary is not a web server.</p>
  <h3>Privacy</h3>
  <p>Local files are processed on the device. GitHub imports make requests to GitHub. File screening is best effort. History stores metadata and mapping preferences only. Migrating a new project or refreshing clears the current working set. If you used Portkit v1, clear site data to remove old IndexedDB copies.</p>
  ${button('Return to workspace', 'home', 'layout-dashboard')}</article>`
}
function switchTab(key) {
  tab = key
  page = 0
  filter = ''
  draw()
}
const actions = {
  home,
  guide,
  history: showHistory,
  cli,
  github,
  pull,
  open: () => {
    preset = null
    openProject()
  },
  close: () => dialog.close(),
  folder: () => $('folder').click(),
  upload: () => $('upload').click(),
  demo: () => {
    dialog.close()
    preset = null
    demo()
  },
  cancel: () => cancelWork?.(),
  tab: switchTab,
  prev: () => {
    page--
    draw()
  },
  next: () => {
    page++
    draw()
  },
  group: (id) => {
    filter = 'lang:' + id
    page = 0
    tab = 'files'
    draw()
  },
  clear: () => switchTab('files'),
  loadResult: () => $('outputFolder').click(),
  inspect: (id) => inspect(Number(id)),
  edit,
  run: () => run(),
  scan: () => run(true),
  validate: validateRun,
  export: exportZip,
  report: () => saveJSON('portkit-report.json', snapshot()),
  plan: () => saveJSON('portkit-plan.json', { version, rules, overrides }),
  reuse: (i) => {
    preset = history[i]
    if (preset.example) demo()
    else openProject()
  },
  delete: (i) => {
    history.splice(i, 1)
    try {
      localStorage.setItem('pk-runs-v2', JSON.stringify(history))
    } catch {}
    showHistory()
  },
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action]')
  if (!b || (busy && b.dataset.action !== 'cancel')) return
  try {
    await actions[b.dataset.action](b.dataset.id)
  } catch (e) {
    error(e)
  }
})
document.addEventListener('input', (e) => {
  if (e.target.id === 'repo') e.target.setCustomValidity('')
})
document.addEventListener('change', async (e) => {
  const el = e.target,
    d = el.dataset
  try {
    if (el.type === 'file') {
      const files = Array.from(el.files)
      el.value = ''
      if (el.id === 'outputFolder') {
        return await task('Checking source and output hashes', async (progress) => {
          const draft = await reviewFolder(
            items,
            files.map((blob) => ({ path: blob.webkitRelativePath.split('/').slice(1).join('/'), blob })),
            progress,
          )
          if (!cancelled) {
            items = draft
            ran = true
            page = 0
            checks = {}
            remember()
            draw()
          }
        })
      }
      return await openFiles(files)
    }
    if (d.check !== undefined) {
      checks[d.check] = el.checked
      return
    }
    if (d.rule || d.file !== undefined) {
      if (ran && !confirm('Changing routes will clear the current conversion and edits. Continue?'))
        return draw()
      const current = filter,
        p = page
      if (d.rule) {
        rules = { ...rules, [d.rule]: el.value }
        overrides = { ...overrides }
        for (const f of items) if (f.lang === d.rule) delete overrides[f.path]
      } else overrides = { ...overrides, [items[d.file].path]: el.value }
      reset()
      home()
      if (!d.rule) {
        tab = 'files'
        page = p
        filter = current
        draw()
      }
    }
  } catch (e) {
    error(e)
  }
})
document.addEventListener('dragover', (e) => e.preventDefault())
document.addEventListener('drop', async (e) => {
  e.preventDefault()
  if (busy) return
  if (Array.from(e.dataTransfer.items).some((x) => x.webkitGetAsEntry?.()?.isDirectory)) return openProject()
  try {
    await openFiles(Array.from(e.dataTransfer.files))
  } catch (err) {
    error(err)
  }
})
demo()
