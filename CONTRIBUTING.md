# Contributing to heicify

`npm install`, then `npm run check`. It runs lint, formatting, types, tests and package checks.

- `npm run test:browser` needs `npx playwright-core install chromium firefox webkit` once.
- `src/platform-browser.ts` and `src/platform-node.ts` write the output files. The `#platform` import in `package.json` picks one.
- `src/container.ts` reads the ICC profile from the file, because libheif-js does not give access to it.
- `scripts/fixtures.py` draws the test photos. Please don't add photos of other people.

A release needs a new version in `package.json`, a section in `CHANGELOG.md`, and a tag such as `v1.0.1`. The release workflow publishes to npm.
