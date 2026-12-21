# Test evidence · 20 December 2026

Tested on Linux, Node 24.24.0. These observations apply to the fixtures and versions below. They do not estimate correctness for arbitrary projects.

| Check | Result |
| --- | --- |
| Offline test suite | 23 passed, 0 failed. Includes input changes, cache invalidation, collision rejection, unsafe ZIP paths, over-expansion, credentials, missing and changed output, copy integrity and CLI-to-browser review. |
| Browser | Chrome preview of atlas-store. Nine converted, seven preserved. Nine generated hashes matched. Six TypeScript files parsed. Checked PHP comparison, dependency scanning, history and ZIP download. |
| Example runtimes | PHP 8.3 via PHP-WASM and compiled Rust 1.85.0 both emitted total=355 plus a newline. Node ran both original and migrated cart tests. Preserved Python test passed. |
| Arithmetic matrix | Six prices × five quantities × four rebates. PHP and Rust produced identical 667-byte output for all 120 rows. rustc compiled with warnings denied. No database, HTTP or framework behavior was tested. |
| Large project | 2,018 synthetic and example files including a 256 MiB binary, a 140,000-character comment, and 2,000 additional JavaScript modules. CLI completed with a 192 MiB V8 old-space setting. The binary SHA-256 matched after conversion. This is a workload test, not an upper bound. |
| Public npm package | date-fns 4.1.0 distributed npm tree, 5,326 files. Converted 2,655 JavaScript modules, relinked one package.json, copied 2,670 files. 1,483 package paths updated. |
| Behavior sample | 2,240 equal values and matching export names using the ESM and CommonJS entry points. Tested 10 date operations over 112 calendar inputs in UTC for both module systems. |
| Build dependencies | npm audit reported zero known vulnerabilities at the time of testing. This does not substitute for a security audit. |

### Important findings

The PHP browser module initially referenced a Node global. The patched bundle now uses the parser's 64-bit integer setting directly. Package entry points initially referenced old file extensions. The new linker updates literal paths, including nested exports. The date-fns scan still found unresolved test-helper imports in two files and flagged 2,396 preserved declaration files for possible stale references. These are review warnings. Neither all type declarations nor all upstream tests were validated.

The AI tests use simulated providers. No actual OpenAI or Ollama translation was benchmarked. Browser import from a public GitHub repo, Vercel deployment, mobile compatibility, macOS, Windows and multi-tenant use remain unverified. No external security certification is claimed.

## Repeat the date benchmark

Use a disposable workspace without secrets. Review the pinned package first. The last command imports and runs both versions. Do not substitute an untrusted project.

~~~sh
npm install --prefix ../portkit-fixtures --ignore-scripts --no-audit --no-fund date-fns@4.1.0
node bin/portkit.mjs migrate ../portkit-fixtures/node_modules/date-fns --map js=ts --out ../date-migrated
TZ=UTC node tools/date-benchmark.mjs ../portkit-fixtures/node_modules/date-fns ../date-migrated
~~~

The UTC prefix is for POSIX shells. For the pricing comparison in an environment with native PHP and Rust, use `npm run parity`. For offline checks use `npm test`.
