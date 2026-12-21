# Security and data handling

Portkit is a local developer tool, not an isolation boundary. Use a trusted copy of the tool, a stable checkout, a private account and a trusted parent folder. Do not use elevated permissions, shared writable checkouts or publicly accessible servers to process arbitrary customer projects.

## Before opening a project

1. Remove sensitive files, API keys, certificates, private data, archives and deployment credentials. Portkit uses explicit path exclusions and a best-effort text screen. It does not interpret .gitignore. Encoding, split tokens, binary files, unsupported formats and novel secrets can evade screening. False positives can omit legitimate files.
2. On untrusted input, work in a disposable VM without access to your credentials or trusted network. Do not unpack unchecked archives. CLI input is an existing directory. It skips symbolic links and special files. Browser file pickers cannot reliably detect the origin of every file. Avoid junctions, hard links, concurrent writes and repositories controlled by another local user.
3. Review the planned routes and skipped files. Exclusions include VCS and editor state, common automation folders, node_modules, vendor, target, some local databases, dot-env files and common secret filenames. This is not an exact backup. Empty directories, timestamps, modes, executable permissions, ACLs, ownership and link identity are not reproduced.

## Controls and remaining risks

- The CLI selects destinations from validated paths and known extensions. It rejects collisions, path traversal and overlapping source and output roots. It stages and verifies output before renaming it to a fresh directory. A crash or forced termination can leave a private .portkit-* staging directory. Check and remove it manually. Filesystem checks do not protect against an adversary concurrently replacing paths.
- ZIP import rejects encrypted, nonportable, duplicate and special entries and checks expansion and signatures. These checks reduce risk, but a hostile archive or parser input can still exhaust CPU or memory. Use a patched runtime and resource isolation.
- Browser source stays in memory, aside from browser-managed temporary files and explicit downloads. Local history contains project names, per-file overrides, routes and timestamps. Clear site data on shared devices, including possible legacy v1 IndexedDB records. GitHub import sends the requested repository and blob identifiers to api.github.com. The browser has no AI key field.
- The CLI never runs project commands, installs dependencies, pushes commits or executes AI instructions. Do not trust generated code, package lifecycle scripts, test fixtures, build files or copied assets. Inspect them before use. The optional test tools execute only the documented examples or benchmark packages supplied by the operator.
- Keep reports, caches and local plans private. A report can include paths, import names, matching hashes and AI notes. A cache stores generated source in plaintext. Never reuse an untrusted cache. Checksum comparisons detect drift, not malicious substitution of both output and report. Delete unused caches securely.
- A provider receives file content, relative paths, dependency paths, selected signatures and prior output context. Prompt instructions treat repositories as untrusted data, but prompt injection can still alter results. Provider output cannot choose target paths or invoke tools. Treat suggestions as untrusted patches.
- Cloud use needs the CLI option, explicit cloud consent, the environment key and a request budget. Keep keys out of chat, browsers, source files and Git. Rotate any exposed key. Ollama targets loopback, but a proxy or hosted model can still forward requests. Use a trusted local model, disable cloud at the service and restrict egress when confidentiality matters. No code should be sent to a provider without appropriate permission.
- Code generated in a browser must be checked again in the destination toolchain. Treat the contents of HTML, SVG, configuration and package manifests as active code even if copied. Do not serve untrusted outputs on the same origin as Portkit.

## Reporting

Use private vulnerability reporting on the repository once enabled. Until then, contact the maintainer privately. Include the version, expected behavior and a minimal synthetic reproduction. Do not submit real credentials or proprietary source in public issues.
