// Runs inline.min.js (path in argv[2]) in a minimal DOM sandbox and prints, per scenario, whether owafVerify.fetch
// called onChallenge and onPass and the status it resolved with, as JSON. In every scenario /api/<name> first answers
// the in-context check (403 OpenWAF-Mitigated: challenge), /__waf/verify accepts the solve, and the repeated request
// answers: ok 200; notfound the origin's 404; block 403 OpenWAF-Mitigated: block; limited 429; down 503.
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const script = readFileSync(process.argv[2], 'utf8');

class Element {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.attrs = {};
    this.children = [];
    this.parent = null;
    this.style = {setProperty() {}, removeProperty() {}};
    this.className = '';
    this.hidden = false;
    this.textContent = '';
  }
  setAttribute(k, v) {
    if (k === 'class') this.className = String(v);
    else this.attrs[k] = String(v);
  }
  getAttribute(k) {
    return k in this.attrs ? this.attrs[k] : null;
  }
  removeAttribute(k) {
    delete this.attrs[k];
  }
  append(...nodes) {
    nodes.forEach((n) => this.appendChild(n));
  }
  appendChild(n) {
    n.parent = this;
    this.children.push(n);
    return n;
  }
  insertBefore(n) {
    return this.appendChild(n);
  }
  remove() {
    if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  focus() {}
  addEventListener() {}
}

const body = new Element('body');
const document = {
  readyState: 'complete',
  currentScript: {src: 'https://shop.example/__waf/challenge/v1/inline.js'},
  head: new Element('head'),
  body,
  createElement: (t) => new Element(t),
  createElementNS: (_ns, t) => new Element(t),
  querySelectorAll: () => [],
  querySelector: () => null,
  addEventListener: () => {},
};

const challenge = Buffer.from(JSON.stringify({n: 'abcdefghijklmnopqrstuv'})).toString('base64url') + '.mac';
const response = (status, headers, body) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: {get: (k) => headers[k.toLowerCase()] ?? null},
  clone() {
    return this;
  },
  json: () => Promise.resolve(body),
});
const REPEAT = {
  ok: () => response(200, {}, {items: []}),
  notfound: () => response(404, {}, {}),
  block: () => response(403, {'openwaf-mitigated': 'block'}, {}),
  limited: () => response(429, {'retry-after': '1'}, {}),
  down: () => response(503, {}, {}),
};
const asked = {}; // requests of each scenario
const fetch = (input) => {
  const url = typeof input === 'string' ? input : input.url;
  if (url === '/__waf/verify') return Promise.resolve(response(200, {}, {ok: true}));
  if (url.startsWith('/__waf/')) return Promise.resolve(response(404, {}, {}));
  const name = url.split('/').pop();
  asked[name] = (asked[name] || 0) + 1;
  if (asked[name] === 1)
    return Promise.resolve(response(403, {'openwaf-mitigated': 'challenge'}, {challenge, q: 1, d: 1, id: '0123456789abcdef'}));
  return Promise.resolve(REPEAT[name]());
};
class Request {
  constructor(input, init) {
    this.url = input;
    this.signal = (init && init.signal) || null;
  }
  clone() {
    return this;
  }
}

const sandbox = {
  document,
  location: {href: 'https://shop.example/feed', hostname: 'shop.example'},
  navigator: {language: 'en-US', webdriver: false},
  addEventListener: () => {},
  fetch,
  Request,
  atob,
  URL,
  setTimeout,
  clearTimeout,
  Date,
  console,
};
sandbox.window = sandbox.self = sandbox;
vm.runInNewContext(script, sandbox);

const out = {};
for (const name of Object.keys(REPEAT)) {
  const seen = {challenge: false, pass: false};
  const res = await sandbox.owafVerify.fetch('/api/' + name, {}, {onChallenge: () => (seen.challenge = true), onPass: () => (seen.pass = true)});
  out[name] = {...seen, status: res.status, requests: asked[name]};
}
console.log(JSON.stringify(out));
process.exit(0);
