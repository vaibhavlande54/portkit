import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const [oldRoot, newRoot] = process.argv.slice(2).map((p) => resolve(p))
const load = async (root) => {
  const pkg = JSON.parse(fs.readFileSync(root + '/package.json'))
  return [
    await import(pathToFileURL(root + '/' + pkg.exports['.'].import.default)),
    createRequire(import.meta.url)(root + '/' + pkg.exports['.'].require.default),
  ]
}
const before = await load(oldRoot),
  after = await load(newRoot)
let count = 0
for (let entry of [0, 1]) {
  const a = before[entry],
    b = after[entry]
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort())
  for (const year of [1900, 1969, 1970, 1999, 2000, 2024, 2100])
    for (const month of [0, 1, 2, 11])
      for (const day of [1, 28, 29, 31]) {
        const t = new Date(year, month, day, 12, 0)
        for (const fn of [
          (d) => d.format(t, 'yyyy-MM-dd'),
          (d) => d.addDays(t, -5),
          (d) => d.endOfMonth(t),
          (d) => d.isLeapYear(t),
          (d) => d.addMonths(t, 2),
          (d) => d.startOfWeek(t),
          (d) => d.differenceInDays(t, new Date(2020, 0, 1)),
          (d) => d.parseISO(d.formatISO(t)),
          (d) => d.getISOWeek(t),
          (d) => d.isValid(new Date(NaN)),
        ]) {
          assert.deepEqual(fn(a), fn(b))
          count++
        }
      }
}
console.log('PASS', count, 'value comparisons, both export name sets equal')
