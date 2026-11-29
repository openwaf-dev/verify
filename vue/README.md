# @openwaf/verify-vue

Vue 3 component for [OpenWAF Verify](https://developers.openwaf.dev/), the first-party proof-of-work challenge widget (a CAPTCHA and Turnstile alternative). It loads the widget script once, renders the widget into its own element and gives you the token through an event, a hidden form field and exposed methods.

- Vue 3.3+, SSR-safe (Nuxt, Vite SSR).
- Zero runtime dependencies, ESM with TypeScript types; no SFC compiler needed.
- The widget script is served by the OpenWAF edge **on your own host** (`/__waf/challenge/v1/widget.js`); no third-party origin is involved.

## Install

From the tarball attached to the GitHub release (the npm registry package is coming soon):

```sh
npm install https://github.com/openwaf-dev/verify/releases/download/v0.1.0/openwaf-verify-vue-0.1.0.tgz
```

You import it as `@openwaf/verify-vue`. Each release lists the tarballs' SHA-256 in `SHA256SUMS`.

Your site must be served through OpenWAF with Verify enabled, so that `/__waf/challenge/v1/widget.js` exists on your host. Create a widget (sitekey `owk_…` and secret `ows_…`) in the OpenWAF dashboard or use the [test keys](#test-keys).

## Quick start

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { Verify } from '@openwaf/verify-vue';

const token = ref('');
</script>

<template>
  <form method="post" action="/signup">
    <input type="email" name="email" required />
    <Verify site-key="owk_…" action="signup" @success="token = $event" @expired="token = ''" />
    <button :disabled="!token">Create account</button>
  </form>
</template>
```

The widget solves the challenge in the background (or asks for a click when needed), emits `success` with the token and writes it into a hidden input named `owaf-verify-response` inside the form. **Always check the token on your server** with siteverify before trusting the request (see [Server-side check](#server-side-check)).

## Props

| Prop | Type | Default | |
|---|---|---|---|
| `siteKey` (`site-key`) | `string` | required | Public sitekey (`owk_…`). |
| `action` | `string` | | Label echoed back by siteverify (`login`, `signup`…). |
| `cdata` | `string` | | Customer data echoed back by siteverify. |
| `theme` | `'auto' \| 'light' \| 'dark'` | `auto` | `auto` follows `prefers-color-scheme`. |
| `language` | `'auto' \| 'en' \| 'es'` | `auto` | `auto` follows the browser language. |
| `size` | `'normal' \| 'compact'` | `normal` | |
| `accent` | `string` | | Accent colour, `#rgb` or `#rrggbb`. |
| `responseFieldName` | `string` | `owaf-verify-response` | Name of the hidden input with the token. |
| `refreshExpired` | `'auto' \| 'manual'` | `auto` | `auto` renews the token before it expires; `manual` shows a retry button once it has expired. |
| `scriptSrc` | `string` | `/__waf/challenge/v1/widget.js` | Widget script URL. Keep it same-origin. |

`class` and other attributes go to the container `<div>`. Changing any prop above removes the widget and renders a new one.

## Events

| Event | Payload | |
|---|---|---|
| `success` | `token: string` | Emitted on each solve, also after a refresh or `reset()`. |
| `error` | `code: string` | Widget error code (for example `test-fail`, `network`, `rate-limited`), or `script-load` when the widget script cannot be loaded. |
| `expired` | | The token expired without being refreshed. |

## Exposed methods

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { Verify, type VerifyExposed } from '@openwaf/verify-vue';

const verify = ref<VerifyExposed | null>(null);
async function submit() {
  const token = await verify.value!.execute();
  // …send the token to your backend, then get a fresh one:
  verify.value!.reset();
}
</script>

<template>
  <Verify ref="verify" site-key="owk_…" />
</template>
```

| Method | |
|---|---|
| `execute(): Promise<string>` | Resolves with a valid token, solving a challenge first when there is none. Waits for the script if it is still loading; rejects if the widget fails. |
| `reset(): void` | Discards the token and solves a new challenge. Call it after each submit: tokens are single use. |
| `getResponse(): string` | Current token, or `''` when there is none or it has expired. |
| `isExpired(): boolean` | `true` when there is no valid token. |
| `remove(): void` | Removes the widget. It comes back when a widget prop changes or the component remounts. |

## In-context checks

When the OpenWAF edge wants to check a data request of your page (a `fetch` for the next page of a feed, a search), it answers `403` with `OpenWAF-Mitigated: challenge` and a JSON check instead of the content. `useVerifyFetch()` gives you a `fetch` that recognises it, shows the verification box where you render `<VerifyInline>`, solves it, gets the pass and repeats the request: your code gets the repeated request's response.

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { useVerifyFetch, VerifyInline } from '@openwaf/verify-vue';

const { fetch, challenge } = useVerifyFetch();
const posts = ref<Post[]>([]);

async function loadMore() {
  const res = await fetch(`/api/feed?cursor=${posts.value.length}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) return; // a block, or a check two solves did not clear (cookies blocked)
  posts.value.push(...(await res.json()).items);
}
</script>

<template>
  <ol><li v-for="p in posts" :key="p.id">{{ p.title }}</li></ol>
  <VerifyInline :challenge="challenge" />
  <button @click="loadMore">More</button>
</template>
```

`challenge` is a shallow ref (`PendingCheck | null`). `<VerifyInline :challenge>` renders nothing while it is `null`; put it where the next block of content goes. `inline.js` (`/__waf/challenge/v1/inline.js`, served by the edge on your host) is loaded only when the first check arrives. While one check is shown, other requests through the same `fetch` that get one wait for it and are then repeated. After a failed solve the box offers a retry; after two solves in a row that the repeated request still answers with a check, `fetch` stops and resolves with that answer.

`useVerifyFetch(options)` options:

| Option | Type | Default | |
|---|---|---|---|
| `scriptSrc` | `string` | `'/__waf/challenge/v1/inline.js'` | URL of `inline.js`. |
| `fallbackMs` | `number` | `1000` | Milliseconds to wait for a `<VerifyInline>` to take the check before it is shown in a box fixed at the bottom of the viewport. |
| `theme` | `'auto' \| 'light' \| 'dark'` | `'auto'` | Theme of the box. |
| `language` | `'auto' \| 'en' \| 'es'` | `'auto'` | Language of the box. |
| `accent` | `string` | the zone's colour | Accent colour (`#rgb` or `#rrggbb`). |

Lower-level pieces, for stores or your own components:

| Export | |
|---|---|
| `createVerifyFetch(options, onPending)` | The core of the composable: returns `{ fetch }`; `onPending` gets a `PendingCheck` (`check`, `attach(element)`) when a check needs a place, and `null` once the repeated request answered. |
| `checkOf(response)` | Promise of the check of a `Response` (`VerifyCheck`), or `null`. |
| `loadInline(src?)` | Loads `inline.js` once per page and resolves with `window.owafVerify` (`fetch`, `challenge`, `challengeOf`, `parseChallenge`). |

The data request must go to the page's own host: the check is bound to it. See the [protocol](https://github.com/openwaf-dev/verify/blob/main/spec/PROTOCOL.md#10-in-context-checks) and [Verify in context](https://developers.openwaf.dev/waf/verify-in-context/).

## Server-side check

Tokens start with `v1.`, are valid for 300 seconds and can be checked **once**. Post the token with your secret to siteverify from your backend and accept the request only when `success` is `true` (and, if you set them, `hostname` and `action` are the expected ones):

```sh
curl -X POST https://dash.openwaf.dev/v1/challenge/siteverify \
  -d secret=ows_… -d response=v1.…
```

The server libraries in [this repository](https://github.com/openwaf-dev/verify) do it for you, including timeouts and the hostname and action checks: [`@openwaf/verify`](https://github.com/openwaf-dev/verify/tree/main/node) for Node.js, [`siteverify`](https://github.com/openwaf-dev/verify/tree/main/siteverify) for Go and [`openwaf/verify`](https://github.com/openwaf-dev/verify/tree/main/php) for PHP.

## Test keys

Test keys work on every host with Verify and never spend anything.

| Sitekey | Widget behaviour |
|---|---|
| `owk_test_pass` | Solves with the token `v1.TEST.TOKEN`. |
| `owk_test_fail` | Fails with the error `test-fail`. |
| `owk_test_interactive` | Shows a checkbox, then solves with `v1.TEST.TOKEN`. |

| Secret | siteverify answer |
|---|---|
| `ows_test_pass` | Success for any non-empty token (`metadata.result_with_testing_key: true`). |
| `ows_test_fail` | `invalid-input-response`. |
| `ows_test_spent` | `timeout-or-duplicate`. |

## Nuxt and SSR

On the server the component renders an empty `<div>` and never touches `window` or `document`; the script is loaded and the widget rendered once the component is mounted in the browser. No `<ClientOnly>` wrapper is needed.

## Content Security Policy

The widget script, its worker, its stylesheet and its API calls are all served from your own origin under `/__waf/challenge/`, so a strict policy such as `default-src 'self'` is enough; no third-party host, `unsafe-inline` or `unsafe-eval` is required. This package's live browser test renders the real widget under `Content-Security-Policy: default-src 'self'` with no violations. With a nonce-based policy (`script-src 'nonce-…' 'strict-dynamic'`), the script this package injects is trusted through `'strict-dynamic'`; keep `'self'` in `default-src` (or set `worker-src`, `style-src` and `connect-src` to `'self'`) for the worker, stylesheet and API calls.

## Script loading

The first `<Verify>` adds one `<script src="/__waf/challenge/v1/widget.js?render=explicit&onload=…">` to `<head>`; every other instance, including widgets mounted at the same time, reuses it. If `window.owafVerify` already exists, or a widget script is already in the page, it is reused. If the script fails to load, mounted widgets emit `error` with `script-load` and the next mount tries again. `loadVerify(src?)` is exported if you want to preload the script. Unmounting always calls `owafVerify.remove(id)` and removes the widget's element.

## Development

```sh
npm ci
npm test                         # unit tests (Vitest + jsdom)
npx playwright install chromium
OPENWAF_VERIFY_LIVE=1 npm run test:live   # manual: builds dist/, runs the real widget from the OpenWAF edge in Chromium
```

The live test serves its page as an unused path of `https://developers.openwaf.dev` inside Playwright (no real page is requested; only `/__waf/challenge/*` reaches the network) and uses test keys only. It is manual and not part of CI: it runs only with `OPENWAF_VERIFY_LIVE=1`. Since 2026-11-01 the edge accepts the test sitekeys on development names only (localhost or reserved names such as `example.com`), so against that production name it currently fails with `invalid-sitekey`.

## License

[Apache-2.0](https://github.com/openwaf-dev/verify/blob/main/LICENSE)
