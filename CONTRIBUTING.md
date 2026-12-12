# Contributing to ViewMeter

Fork the repository, create a focused branch and follow the [local setup](README.md#try-it-locally). For a new workflow or provider, open an issue first so contributors can discuss the UX, licensing, availability and cost.

## Before a pull request

```sh
npm ci
npm run typecheck
npm test
npm run bench
npm run build
```

For interface changes, check both themes, narrow and wide screens, keyboard focus and a shared URL reload. Run `npx playwright install chromium webkit` and `npm run test:mobile` to simulate touch and offline shell loading. With Chrome installed, `npm run audit:web` writes a local Lighthouse report to qa/reports.

For solver changes, add a reproducible fixture, report scale and error in meters and explain the reference and license. Keep unverified camera rotations disabled. Use public landmarks or synthetic data. Remove credentials, personal addresses and private session hashes from reports.

Describe the user problem, your change and how you verified it. Keep discussion respectful, focus feedback on the work and credit sources. Contributions are under the project’s MIT license. Report vulnerabilities [privately](SECURITY.md).
