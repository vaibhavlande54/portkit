# Migration design and research

## Why a local engine

A repository is a graph of source, assets, manifests and contracts. Translating individual snippets is insufficient. [RepoTransBench](https://arxiv.org/abs/2412.17744) studies repository-level translation and functional evaluation. [OpenRewrite](https://docs.openrewrite.org/reference/rewrite-maven-plugin) provides a useful precedent for reviewing planned changes before applying a transformation. Portkit gives developers a route plan, explicit exceptions and an independent output tree.

[Vercel Functions](https://vercel.com/docs/functions/limitations) impose request limits. [GitHub's recursive tree endpoint](https://docs.github.com/en/rest/git/trees) can truncate repository listings. Neither makes a good transport for every large checkout. Portkit's static UI holds file references and its local runner streams hashes and asset copies, following [Node's guidance on backpressure](https://nodejs.org/learn/modules/backpressuring-in-streams). Repositories never need to pass through a Portkit upload server.

## What the engine does

1. Inventory and classify paths. Each file gets one disposition. Skip protected inputs, preserve assets, use a deterministic recipe or request AI. The CLI streams SHA-256 over eligible inputs. The website uses a worker and reads data on demand.
2. Plan output names, reject collisions, apply exact path overrides, and identify likely dependency edges. The CLI uses TypeScript preprocessing and lightweight language-specific scanners. Literal aliases, import resolution and language semantics differ by toolchain. A cycle has a stable traversal order but is not automatically resolved.
3. Convert dependencies before callers where known. The TypeScript parser and compiler support typed JavaScript migration and TS emission. The PHP parser is restricted to a small integer subset. The package linker updates explicit entry points. Path overrides can intentionally leave boundaries that require adapters.
4. On optional AI routes, send bounded segments with dependency context. Small files also get a second review/repair request. The provider never controls filesystem paths. The cache keys include engine version, source and direct dependency hashes, output mapping, model and provider. Changing transitive dependencies or a model behind a mutable tag can require a clean cache.
5. Publish a fresh directory after verifying its outputs. The review workflow compares the original and migrated sources. Build and acceptance tests remain independent. [Node's TypeScript behavior](https://nodejs.org/api/typescript.html) explains why matching extensions and module formats matter.
6. Compare observed behavior. Define fixtures before migrating. Preserve original outcomes for positive cases, invalid inputs, authorization, serialization, database migrations, time zones and locale. Inspect mismatches and run the native suites before release.

## Threat model and further work

The [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) motivated separate archive checks even when the local folder path has no aggregate cap. [OWASP's prompt injection guidance](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) informed the separation of AI suggestions from privileged actions. Provider secrets stay out of the browser, consistent with [OpenAI account security guidance](https://help.openai.com/en/articles/8304786-keeping-your-openai-account-secure). Check [Ollama's cloud controls](https://docs.ollama.com/faq) before confidential work.

The strongest use today is repeatable conversion of selected components in trusted repositories. The next release gates are full application fixtures, native framework validation, accurate symbol resolution, independent security review, per-provider benchmarks and benchmarked memory ceilings. A hosted multi-user product would also need authentication, isolation, deletion controls, cost quotas, abuse protections and operational monitoring. Those services are not present here.
