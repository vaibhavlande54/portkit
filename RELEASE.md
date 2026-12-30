# Portkit release record

- **Version:** 2.0.0-beta.1
- **Creator and project owner:** Vaibhav Lande
- **Implementation:** AI-assisted
- **License:** [MIT](LICENSE)
- **Provenance documentation date:** 2026-12-30 (not a new software release date)
- **Previous source commit:** [`2773faafdec2eb5fc035fd76266bcee834719481`](https://github.com/vaibhavlande54/portkit/commit/2773faafdec2eb5fc035fd76266bcee834719481)
- **Live application:** [https://vaibhavlande54.github.io/portkit/](https://vaibhavlande54.github.io/portkit/)

Reviewable local project migration and fixture-based behavior comparison.

## Update scope

Publication of provenance records, citation metadata, integrity manifests and a release information link; no application logic, version label, license or existing downloadable artifact changed.

## Validation and limitations

- 23 automated tests passed on Node.js 24.24.0 (npm test, 2026-12-30).
- The published Android beta APK signature was previously verified; physical device installation has not been verified.
- The previously published beta ZIP and APK are unchanged in this documentation update.
- Fixture comparison reports captured response differences; it does not assert whole-project equivalence.

## Copyright and attribution

Copyright © 2026 Vaibhav Lande for original project work; MIT permits reuse under its terms. Third-party dependencies and data retain their own rights. Implementation was AI-assisted. Integrity hashes and Git history establish file identity and change history, not legal ownership registration or proof of unaided authorship.

Bundled third-party components retain their respective licenses and notices, including vendor/ts-notices.txt. See the existing maintenance and security documents.

## Verify integrity

From repository root: `sha256sum -c SOURCE-SHA256SUMS.txt`. From the docs directory: `sha256sum -c SHA256SUMS.txt`. Each manifest excludes itself. The source manifest also includes the deployment manifest and retained published artifacts, if present. These records describe this documentation snapshot. For future versions, use the relevant Git commit and regenerate the manifests. The commit linked above is the baseline before this update; Git history records the full SHA of this documentation update.

[Machine-readable metadata](RELEASE.json) · [Source checksum manifest](SOURCE-SHA256SUMS.txt) · [Live release information](https://vaibhavlande54.github.io/portkit/release.html)
