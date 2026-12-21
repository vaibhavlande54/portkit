// Executes only the example distributed here. Inspect it before running.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'
import { scan, migrate } from '../bin/portkit.mjs'
import { defaults } from '../dist/core/plan.mjs'
import { sample } from '../dist/core/example.mjs'
const dir = await fs.mkdtemp(join(tmpdir(), 'portkit-example-')),
  src = join(dir, 'php'),
  out = join(dir, 'rust')
try {
  await fs.mkdir(src)
  for (const name of ['shipping.php', 'pricing.php'])
    await fs.writeFile(join(src, name), sample['api/' + name])
  let code = '<?php require_once "pricing.php"; require_once "shipping.php";\n'
  for (const price of [0, 1, 44, 120, 5000, 190004])
    for (const count of [0, 1, 2, 55, 100])
      for (const discount of [0, 10, 400, 999999]) {
        code += 'echo shipping(rebate(subtotal(' + price + ',' + count + '),' + discount + '),15),"\\n";\n'
      }
  await fs.writeFile(join(src, 'main.php'), code)
  const before = execFileSync('php', ['main.php'], { cwd: src })
  await migrate(src, await scan(src, defaults), { out })
  const bin = join(dir, process.platform === 'win32' ? 'cart.exe' : 'cart')
  execFileSync('rustc', ['-D', 'warnings', 'main.rs', '-o', bin], { cwd: out })
  assert.deepEqual(before, execFileSync(bin))
  console.log('PASS 120 PHP and Rust outputs agree')
} finally {
  await fs.rm(dir, { recursive: true, force: true })
}
