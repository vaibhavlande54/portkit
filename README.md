# Portkit

[Release information, citation and integrity records](RELEASE.md).

**Created by [Vaibhav Lande](https://github.com/vaibhavlande54)** · Copyright © 2026 · MIT license.

**Local project migration for mixed repositories · 2.0 beta**

🚀 **[Launch the live Portkit demo](https://vaibhavlande54.github.io/portkit/)** — try the built-in atlas-store example in your browser, without an API key.

📱 **[Download Portkit Android APK](https://vaibhavlande54.github.io/portkit/Portkit-Android-beta.apk)** (1.3 MB, Android 8+, free MIT-licensed beta). The [APK](docs/Portkit-Android-beta.apk) bundles the offline migration workspace and native file import/export. Signature and bundled migration tests verified; Android-device installation is not yet verified.

SHA-256: `e3a618d5ffa346d3f8ba9bf037fbff209f379bc6f7047c03790cdee23dfb2256`

Copyright © 2026 Vaibhav Lande. See [LICENSE](LICENSE).

Plan the entire tree before changing a file. Migrate one language, leave another in place or route individual files differently. Run on a checkout, retain the original, then audit a separate output tree.

| Path | What happens |
| --- | --- |
| Browser | Open a directory, ZIP or public GitHub repository. Inspect the plan, scan dependencies, run local conversions in a worker, review/edit and download a ZIP. |
| CLI | Run against a local directory with no upload, aggregate byte quota, source character quota or file-count cap. Enable a private cache to resume completed files. |
| Optional AI | Use a local Ollama endpoint or explicitly opt into OpenAI from the CLI. Review results in the same browser workspace. Neither backend is needed for the example. |

## Try it in two minutes

Use **Node.js 22.18+**, preferably Node 24. Unzip this kit, open the Portkit folder in VS Code and start a terminal. No npm install, Python or API key is required to start.

~~~sh
npm test
npm start
~~~

Open the address printed by the server. The default is http://127.0.0.1:4173. Use the **atlas-store** example, choose **Run migration**, then **Run file checks** and **Compare**. Export ZIP when ready. The example uses six languages across 16 files. The local server only serves static resources on loopback.

## Run from the terminal

From the Portkit folder, choose a new output path outside the input and use a trusted parent directory. These commands leave your source unchanged.

~~~sh
node bin/portkit.mjs plan examples/atlas-store
node bin/portkit.mjs migrate examples/atlas-store --out ../atlas-out --cache ../atlas-cache
node bin/portkit.mjs verify ../atlas-out
node ../atlas-out/tests/cart.mts
~~~

The last command prints `total=355`. To run the same conversion on your own project, replace `examples/atlas-store` with the checkout path. Quote paths containing spaces. For a private repository, clone locally first.

~~~sh
node bin/portkit.mjs plan ../my-app --map php=rs,js=ts --json > ../plan.json
node bin/portkit.mjs migrate ../my-app --config ../plan.json --out ../my-app-v2 --cache ../my-cache
~~~

Review the plan before running. A plan contains relative paths and potentially sensitive metadata. It is a reusable route policy, not a frozen snapshot. New matching files are also processed. Store plans and outputs outside the source tree. Use a fresh output directory on every run. The parent must already exist. A repeat run can reuse the same trusted cache. No automatic overwrite.

## Define routes

Mapping keys are language IDs, not filenames. The default is `js=ts,php=rs`. Setting `--map` replaces the default. Unmapped files stay in place. `--config` accepts the browser's Save plan JSON or a minimal file like this.

~~~json
{
  "rules": { "js": "ts", "php": "rs", "py": "keep" },
  "overrides": { "legacy/payment.php": "keep" }
}
~~~

Use exact, case-sensitive input paths with forward slashes. Nonexistent override paths fail CLI planning. The CLI switch `--map` takes priority over file-level rules only at the language level. Explicit file overrides win. Use `json=keep` to disable automatic package entry updates.

| Local route | Behavior | Review required |
| --- | --- | --- |
| JavaScript → TypeScript | TypeScript syntax tree, explicit relative path changes and simple parameter/return types from JSDoc or literal defaults | Some files receive no annotations. No inferred business model or guarantee of strict type checking. JSX stays JSX. |
| TypeScript → JavaScript | Compiler transpilation to ES2022, with JSX preserved. Type declarations are kept. | Single-file emit does not prove type safety or bundle the application. Validate module settings, enums and decorators. |
| PHP → Rust | Narrow syntax-tree translation of integer functions, assignments, arithmetic, literal require statements and echo | Only a subset. Array operations, framework code, classes, databases and dynamic control flow need manual or AI work. Integer overflow and PHP coercion can differ. Compile with rustc and test. |
| Package metadata | Rewrite explicit JS/TS file paths in selected package.json entry fields when these files move | Scripts, extensionless paths, lockfiles, aliases, HTML references, version upgrades and dependency installation remain manual. |
| Other routes | AI-generated drafts via the CLI | No language-specific guarantee, build generation or complete application equivalence. |

AI target IDs include `php js ts py rs go java cs rb kt swift c cpp dart scala lua sh`. More extensions are detected for inventory and preservation. A selector is a routing choice, not evidence of a validated translator.

## Optional AI

Read [SECURITY.md](SECURITY.md). For a local, preinstalled Ollama model, disable cloud features on your local server and start it on 127.0.0.1:11434. Example for a reviewed Python repository:

~~~sh
node bin/portkit.mjs plan ../python-app --map py=go
node bin/portkit.mjs migrate ../python-app --out ../go-draft --map py=go --ai ollama --model qwen2.5-coder:7b --max-calls 50 --cache ../model-cache
~~~

For OpenAI, set `OPENAI_API_KEY` outside the project in a private environment. Choose a JSON-capable Chat Completions model available to your account. The CLI requires a separate cloud switch and request budget. Usage can incur charges.

~~~sh
node bin/portkit.mjs migrate ../app --out ../review --config ../plan.json --ai openai --allow-cloud --model gpt-4.1-mini --max-calls 40
~~~

By default, AI handles AI routes and local translation failures. Use `--ai-all` to apply it to all mapped code. The package linker stays deterministic. A failed provider, exhausted budget or invalid result stops the run. Resolve the error and run again with the same cache. A call cap is not a financial limit. Large files are segmented and require manual integration review. Never rely on a generated patch before testing it.

To inspect CLI work in the browser, keep the same source and mappings open. Choose **Review → Load CLI output** and select the full output folder before building in it. Portkit checks the source and result hashes against the report. Unexpected files block loading. Browser edits are held in memory and exported as a separate ZIP.

## Validate behavior

- `npm test` runs the offline suite. It uses simulated provider responses. No provider key is needed.
- `npm run parity` requires PHP 8 and rustc on PATH. It compares 120 deterministic example outputs.
- `node bin/portkit.mjs compare before.txt after.txt` compares exact bytes from two saved outputs and exits nonzero on mismatch.
- For real applications, compare integration and regression tests, database effects, authorization, errors, latency and invalid inputs in isolated environments. Inspect every skipped path, package switch and stale reference in the report.
- `verify` checks integrity against a local report. It does not execute project code or authenticate the report. Keep an independent trusted copy.

## Limits and release status

This is a tested **beta**. It does not promise automated migration of every framework. Folder imports are bounded by available disk, memory and the filesystem. Browser ZIP input separately rejects more than 50,000 entries, more than 1 GiB of declared expanded data and suspicious compression ratios. Use an unpacked trusted checkout for larger projects. CLI assets stream, but the index and dependency graph live in memory and individual mapped source files must fit the runtime. ZIP downloads may require RAM. Browser history stores summaries and plans for the last 40 runs on that device.

See [design and research](docs/DESIGN.md), [test evidence](docs/EVIDENCE.md) and the [release guide](docs/RELEASE.md).

## License

MIT for original Portkit source. See [LICENSE](LICENSE). Bundled third-party components retain their own notices under `dist/vendor`. The Portkit license does not change the terms of imported projects.
