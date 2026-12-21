// Optional maintenance task. Uses a separate, explicitly supplied build tree.
import fs from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
const folder = resolve(process.argv[2] || 'build-deps')
const read = (p) => fs.readFile(p, 'utf8')
const manifest = JSON.parse(await read(new URL('./dependencies.json', import.meta.url)))
const modules = join(folder, 'node_modules')
if (process.argv.includes('--prepare')) {
  await fs.mkdir(folder, { recursive: true })
  await fs.writeFile(
    join(folder, 'package.json'),
    JSON.stringify({ name: 'portkit-build', private: true, dependencies: manifest }),
    { flag: 'wx' },
  )
  await fs.writeFile(
    join(folder, 'package-lock.json'),
    await read(new URL('./build-lock.json', import.meta.url)),
    { flag: 'wx' },
  )
  console.log('Install the pinned build tools with npm ci --ignore-scripts --prefix', folder)
  process.exit(0)
}
for (const [k, v] of Object.entries(manifest)) {
  if (JSON.parse(await read(join(modules, k, 'package.json'))).version !== v)
    throw Error('Unexpected version of ' + k)
}
const { build, transform } = await import(pathToFileURL(join(modules, 'esbuild/lib/main.js')))
const dest = fileURLToPath(new URL('../dist/', import.meta.url))
const out = (p) => join(dest, 'vendor', p)
const from = (p) => join(modules, p)
const options = { bundle: true, platform: 'browser', format: 'esm', minify: true }
await build({
  ...options,
  entryPoints: [from('php-parser/dist/php-parser.min.js')],
  define: { self: 'globalThis', 'process.arch': '"x64"' },
  outfile: out('php.mjs'),
})
await build({
  ...options,
  stdin: { contents: "export {sha256} from '@noble/hashes/sha2.js'", resolveDir: folder },
  outfile: out('sha.mjs'),
})
const ts = await read(from('typescript/lib/typescript.js'))
await fs.writeFile(
  out('ts.mjs'),
  (await transform(ts + '\nexport default ts;', { format: 'esm', minify: true })).code,
)
for (const [name, p] of Object.entries({
  'zip.mjs': '@zip.js/zip.js/index-native.min.js',
  'zip.txt': '@zip.js/zip.js/LICENSE',
  'typescript.txt': 'typescript/LICENSE.txt',
  'ts-notices.txt': 'typescript/ThirdPartyNoticeText.txt',
  'hashes.txt': '@noble/hashes/LICENSE',
  'php.txt': 'php-parser/LICENSE',
  'lucide.txt': 'lucide-static/LICENSE',
  'simple-icons.txt': 'simple-icons/LICENSE.md',
  'mono.txt': '@fontsource-variable/jetbrains-mono/LICENSE',
  'inter.txt': '@fontsource-variable/inter/LICENSE',
}))
  await fs.copyFile(from(p), out(name))
for (const [x, f] of [
  ['font', 'inter'],
  ['mono', 'jetbrains-mono'],
])
  await fs.copyFile(
    from('@fontsource-variable/' + f + '/files/' + f + '-latin-wght-normal.woff2'),
    join(dest, x + '.woff2'),
  )
const icons = {}
for (const k of 'layers layout-dashboard panels-top-left folder-open folder-closed folder-input folder-tree upload cloud-upload download file-code-2 file-archive file-search files play chevron-down chevron-right chevron-left git-branch history terminal square-terminal book-open shield-check settings-2 lock-keyhole circle-check triangle-alert circle-alert clock-3 arrow-right arrow-left-right move-right route list-filter search file-text x external-link check check-check copy trash-2 rotate-ccw workflow globe network box code-xml list-checks circle-help circle-dashed database hard-drive panel-left braces binary circle-plus square-arrow-out-up-right eye diff unplug plus git-compare-arrows monitor-down list-tree layers-3 file-diff file-output file-json'.split(
  ' ',
)) {
  icons[k] = (await read(from('lucide-static/icons/' + k + '.svg')))
    .replace(/<!--.*?-->/gs, '')
    .trim()
    .replace('<svg', '<svg aria-hidden="true"')
}
const slugs =
  'github javascript typescript php rust python go css html5 postgresql json markdown vuedotjs svelte xml toml yaml ruby kotlin swift cplusplus c sass dart graphql lua gnubash'.split(
    ' ',
  )
for (const [
  i,
  k,
] of 'github js ts php rs py go css html sql json md vue svelte xml toml yaml rb kt swift cpp c scss dart graphql lua sh'
  .split(' ')
  .entries()) {
  const svg = await read(from('simple-icons/icons/' + slugs[i] + '.svg')).catch(() => null)
  if (svg)
    icons['l' + k] = svg
      .replace(/<title>.*?<\/title>/, '')
      .replace('role="img"', 'aria-hidden="true" fill="currentColor"')
}
await fs.writeFile(join(dest, 'icons.mjs'), 'export const icons=' + JSON.stringify(icons))
