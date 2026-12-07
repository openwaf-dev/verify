# Changelog

All notable changes to this repository. Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
packages follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.0] - 2026-12-07

### Added

- In-context checks (`challengejs/inline.src.js`, served as `/__waf/challenge/v1/inline.js`): when the edge checks a
  page's data request (`fetch` or XHR), it answers `403` with `OpenWAF-Mitigated: challenge` and the challenge as
  JSON; the helper shows the verification box where the content would go, solves it at `/__waf/verify`
  (`"inline": true`) and repeats the request. API on `window.owafVerify`: `fetch`, `challenge`, `challengeOf`,
  `parseChallenge`.
- React and Vue: `useVerifyFetch()` and `<VerifyInline>`, plus `createVerifyFetch`, `checkOf` and `loadInline`;
  `inline.js` is loaded only when the first check arrives.
- Protocol §10 «In-context checks» (answer, solve, the escalation to the verification box as JSON, `inline.js`, retry
  rules and limits) and §11 «Risk header» (`OpenWAF-Risk: level=…, score=…, pass=?0|?1` sent to the origin), with
  what session risk counts as a data request on the paths a site names, cross-site requests, the session of a client
  with a pass, and the server dropping `OpenWAF_Risk` and ignoring a client's `Connection` for it.
- Example `examples/infinite-feed/`: an infinite feed with in-context checks that shows the session risk it receives.

### Changed

- The verification box (states, texts, palette, activation rule, accessibility, brand) moved from `widget.src.js` to
  `challengejs/ui.js`, shared by `widget.js` and `inline.js`.
- Gzip budget per asset: 9 KiB (was 8 KiB).
- The default siteverify endpoint (Go `DefaultEndpoint`, Node `DEFAULT_ENDPOINT`, PHP `Client::DEFAULT_ENDPOINT`) is
  `https://api.openwaf.dev/v1/challenge/siteverify`, OpenWAF's API host for servers, which the edge serves without
  the threat-intelligence feeds (a backend in a cloud whose address a feed lists is never refused there).
  `https://dash.openwaf.dev/v1/challenge/siteverify` answers the same and keeps working.
- The live tests (Go `TestLive*`, Node, PHP, and the React and Vue widget tests) are manual: they run only with
  `OPENWAF_VERIFY_LIVE=1`, and CI no longer runs them. Since 2026-11-01 the edge accepts the test sitekeys on
  development names only, so the widget tests, which use `developers.openwaf.dev`, fail against it.

### Fixed

- `inline.js`: `onPass` is no longer called when the repeated request gets a block (`403` with
  `OpenWAF-Mitigated: block`), a `429` or a `5xx`.
- The floating in-context box (no `target`) fits 360 and 320 px wide screens (`border-box`, at most `100vw - 16px`).

## [0.1.0] - 2026-10-29

### Added

- Browser client (`challengejs/`): the widget, the proof-of-work worker, the interstitial page template and CSS, with
  the extension point (`ext.js`, `build.mjs --ext`) and their tests.
- Protocol specification, version 1 (`spec/PROTOCOL.md`).
- siteverify clients: Go `github.com/openwaf-dev/verify/siteverify`, Node.js `@openwaf/verify`, PHP `openwaf/verify`.
- Components: React `@openwaf/verify-react`, Vue 3 `@openwaf/verify-vue`.
- Examples for Go `net/http`, Node.js `node:http`, PHP and React with Vite.
- Leak guard (`scripts/leak-guard.sh`) and CI on GitHub-hosted runners.
- Release workflow: each `vX.Y.Z` tag attaches the npm tarballs and their `SHA256SUMS` to the GitHub release. Until
  the npm and Packagist packages exist, install from the release tarballs and Composer's VCS repository.
