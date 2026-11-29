// OpenWAF Verify in context: an infinite feed whose data requests the edge may check (plain node:http, no
// dependencies). Put it behind the OpenWAF edge; the page loads /__waf/challenge/v1/inline.js from it.
//
//   node server.mjs                  # http://127.0.0.1:3000 (PORT to change it)
//
// GET /                the feed page (strict CSP: default-src 'self')
// GET /api/feed        a page of posts: ?cursor=N, 10 posts per page; carries the session risk the edge sent
//                      (OpenWAF-Risk) so the page can show it
// GET /img/<n>.svg     each post's picture (the page loads them like any feed)
// GET /feed.js, /feed.css
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "public");
const port = Number(process.env.PORT ?? 3000);
const PAGE = 10;
const files = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/feed.js": ["feed.js", "text/javascript; charset=utf-8"],
  "/feed.css": ["feed.css", "text/css; charset=utf-8"],
};
const security = {
  "content-security-policy": "default-src 'self'; img-src 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
};

const WORDS = ["edge", "feed", "proof", "cache", "origin", "session", "worker", "browser", "check", "scroll", "pass", "risk"];
// post is the n-th post of the feed (deterministic, so every page is the same for everyone).
function post(n) {
  const w = (i) => WORDS[(n * 7 + i * 5) % WORDS.length];
  return { id: n, title: `Post ${n}: ${w(0)} and ${w(1)}`, body: `A short text about the ${w(2)}, the ${w(3)} and the ${w(4)}.`, image: `/img/${n}.svg` };
}

// The edge sends OpenWAF-Risk: level=…, score=…, pass=?0|?1 (RFC 8941 dictionary). Never trust it from elsewhere:
// only the edge reaches this server.
function risk(header) {
  const out = {};
  for (const part of String(header ?? "").split(",")) {
    const [k, v] = part.trim().split("=");
    if (k && v !== undefined) out[k] = v.startsWith("?") ? v === "?1" : /^\d+$/.test(v) ? Number(v) : v;
  }
  return out;
}

function svg(n) {
  const hue = (n * 47) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 120"><rect width="320" height="120" fill="hsl(${hue} 70% 85%)"/><circle cx="${40 + ((n * 29) % 240)}" cy="60" r="34" fill="hsl(${hue} 60% 45%)"/></svg>`;
}

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { allow: "GET, HEAD" });
    return res.end();
  }
  const file = files[url.pathname];
  if (file) {
    res.writeHead(200, { "content-type": file[1], "cache-control": "no-cache", ...security });
    return res.end(readFileSync(join(dir, file[0])));
  }
  if (url.pathname === "/api/feed") {
    const cursor = Math.max(0, Number.parseInt(url.searchParams.get("cursor") ?? "0", 10) || 0);
    const items = Array.from({ length: PAGE }, (_, i) => post(cursor + i + 1));
    const body = JSON.stringify({ items, next: cursor + PAGE, risk: risk(req.headers["openwaf-risk"]) });
    // The answer depends on the session's risk: never shared by a cache.
    res.writeHead(200, { "content-type": "application/json", "cache-control": "private, no-store" });
    return res.end(body);
  }
  const img = /^\/img\/(\d{1,6})\.svg$/.exec(url.pathname);
  if (img) {
    res.writeHead(200, { "content-type": "image/svg+xml", "cache-control": "public, max-age=3600", ...security });
    return res.end(svg(Number(img[1])));
  }
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("not found\n");
}).listen(port, () => console.log(`infinite feed on http://127.0.0.1:${port}`));
