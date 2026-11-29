# OpenWAF Verify | Infinite feed example

An infinite feed whose pages are `fetch()` calls the OpenWAF edge may check. When it does, the verification box
appears where the next posts would go (an [in-context check](../../spec/PROTOCOL.md#10-in-context-checks)), and the
feed goes on once it is solved. The page also shows the session risk the site receives in the
[`OpenWAF-Risk`](../../spec/PROTOCOL.md#11-risk-header) header. Plain `node:http`, no dependencies, no build.

```sh
node server.mjs            # http://127.0.0.1:3000 (PORT to change it)
```

## How it fits together

- `public/index.html` loads `/__waf/challenge/v1/inline.js` (served by the edge on the same host) and `feed.js`,
  under `Content-Security-Policy: default-src 'self'`.
- `public/feed.js` loads the next page of `/api/feed` when the end of the list comes into view, through
  `owafVerify.fetch(url, init, {target: slot})`: a check is shown in `#check-slot`, solved and the request repeated.
  A block (`OpenWAF-Mitigated: block`) or a check two solves did not clear stops the feed with a message. Without
  the edge (`inline.js` not served) it falls back to the plain `fetch()`, so the page also works locally.
- `server.mjs` serves the page, ten posts per `GET /api/feed?cursor=N` with the parsed `OpenWAF-Risk` header next to
  them (`{"items": […], "next": N, "risk": {"level": …, "score": …, "pass": …}}`, `Cache-Control: private, no-store`
  because the answer depends on the session), and an SVG picture per post, loaded like any feed image.

## Run it behind the edge

1. Start `node server.mjs` on a machine the edge can reach (set `PORT` if needed).
2. Make it the origin of a name proxied by OpenWAF (a staging name of your own is enough). Open the page through
   that name: the check is bound to the host, and `inline.js`, `worker.js` and `/__waf/verify` are served by the edge
   on it.
3. Open the name in a browser and scroll.

Locally, without the edge, the feed loads but nothing is ever checked and the risk line stays `unknown`.

## What to see

- **The box in the gap.** Make the edge check the feed's requests, for example with a
  [rate limiting rule](https://developers.openwaf.dev/waf/rate-limiting/) on `/api/feed` with `action=challenge`:

  ```sh
  openwaf-cloud ctl ratelimit add example.com id=feed path_prefix=/api/feed limit=30/1m action=challenge \
    --reason "Feed example"
  ```

  Scroll fast: once over the limit, the next page answers `403` with `OpenWAF-Mitigated: challenge` and the box
  appears under the last post, solves (or asks you to tick «Verify you are human») and the posts load in its place.
  [Under attack mode](https://developers.openwaf.dev/waf/under-attack/) does the same to a page opened before it was
  turned on. In the browser's developer tools, the `/api/feed` answer, the `POST /__waf/verify` with `"inline": true`
  and the repeated request are all on your own host.
- **Session risk in the header.** With session risk on (below), the line «Session risk the site sees» shows the
  `level` and `score` the edge sent with the last page, and «verified» once the session holds a pass.

## Turn on session risk

Session risk is the zone setting `challenge.session` (off by default). In `log` the edge only sends `OpenWAF-Risk`;
in `enforce` it also checks the requests of risky sessions under `paths` (there every request counts, whatever its
headers say), with growing friction (a proof of work, then the verification box, then a block for sessions that keep
being checked at the top level or keep needing the box after solving it).

```sh
openwaf-cloud ctl zones set example.com challenge.session.mode=log challenge.session.paths=/api/feed \
  --reason "Feed example: session risk"
openwaf-cloud ctl zones set example.com challenge.session.mode=enforce --reason "Feed example: check risky sessions"
```

Or in the dashboard, **Security → Verification → Risk scoring → Session risk**, or with `PATCH …/edge` and
`{"challenge": {"session": {"mode": "enforce", "paths": ["/api/feed"]}}}`. A person scrolling at a normal pace keeps
reading; a script paging through `/api/feed` quickly ends up at the box, and then at the block if it keeps going
without solving it. See [Verify in context](https://developers.openwaf.dev/waf/verify-in-context/#session-risk).

Only trust `OpenWAF-Risk` when only the edge can reach the server: the edge drops any copy a client sends, but a
request that bypasses it can carry anything.
