# Release and maintenance

## Local review

1. Extract the developer kit. Use Node 22.18 or newer. Run `npm test`, then `npm start`. No package installation is needed for either. Check the browser download and the example.
2. Confirm the author, MIT notice, bundled component licenses, and third-party branding. Remove all local projects, caches, tokens, configuration secrets and generated reports from a published checkout. The generated archive contains only an explicit source list.
3. Run `npm run kit` to produce `dist/Portkit-2.0-beta.zip`. The archive excludes its own generated copy. The preview server and Vercel build regenerate it.
4. Keep production deployment gated on integration tests, independent safety review, browser compatibility and native builds. Publish as a beta until those checks pass.

## GitHub

Create an empty repository. Review staged files in VS Code before publishing. If starting with a new extracted kit, one possible workflow is below. Replace OWNER. Skip initialization if the repository already exists. Never force push.

~~~sh
git init -b main
git add README.md LICENSE SECURITY.md .gitignore package.json vercel.json bin dist docs examples tests tools
git diff --cached --stat
git commit -m "Release Portkit 2.0 beta"
git remote add origin https://github.com/OWNER/Portkit.git
git push -u origin main
~~~

Use GitHub branch protection, minimal permissions and a trusted CI environment. A recommended check for new contributions is `npm test` on Node 22.18+ and 24. Run `npm run parity` in an isolated job with PHP and Rust. Never expose credentials while testing third-party contributions.

## Vercel

Import the reviewed GitHub repository as a static project. Keep the root folder, use the Other framework preset, build with `node tools/package.mjs` and publish `dist`. No secret is needed. Test a preview first. Confirm that JavaScript modules, workers, fonts and the ZIP download load correctly. Do not publish captured source data or add a provider key to the public bundle.

## Rebuild vendor assets

Versions and the npm lockfile are in tools. The following is optional maintenance work. Use a fresh, isolated build directory outside this checkout.

~~~sh
node tools/vendor.mjs ../portkit-build --prepare
npm ci --ignore-scripts --prefix ../portkit-build
npm audit --prefix ../portkit-build
node tools/vendor.mjs ../portkit-build
npm test
npm run kit
~~~

Review component source, lockfile integrity and all license changes before updates. Regenerate and check the kit in a fresh folder. Run the browser, parity and real-package checks again. Bump the engine version before changing cached semantics.

GitHub Pages: choose **Settings → Pages → Deploy from a branch → main → /docs**.
