// OpenWAF Verify browser UI shared by the widget (widget.src.js) and the in-context check (inline.src.js), built into
// each by build.mjs: the texts, the accent palette, the brand column, the activation rule of the verification box,
// the requests to the edge, the proof of work and Box, the verification box itself (its states, announcements, retry
// button and «Verify you are human» checkbox). One implementation of the box for both, so both look, sound and react
// the same.
//
// First party: every request goes to the page's own host under /__waf/ (no third-party origin, cookie or frame).
// Works under Content-Security-Policy: default-src 'self': the stylesheet and the worker are same-origin files, no
// inline style or script, no eval, no blob: URLs, no WebAssembly.
import {solveInWorker} from './pow.js';

/* global __WORKER_V__, __STYLE_V__ */
export const BASE = '/__waf/challenge/v1/';
const WORKER_URL = BASE + 'worker.js?v=' + __WORKER_V__;
const STYLE_URL = BASE + 'widget.css?v=' + __STYLE_V__;
export const SLOW_MS = 4000; // announce "still verifying" at most once, after this long

export const TEXT = {
  en: {
    verifying: 'Verifying…',
    slow: 'Still verifying…',
    refreshing: 'Refreshing verification…',
    done: 'Verified',
    success: 'Success',
    failed: 'Verification failed',
    retry: 'Try again',
    expired: 'Verification expired',
    ask: 'Verify you are human',
    interaction: "We can't verify this browser",
    region: 'OpenWAF Verify',
    regionBy: (n) => 'Security check by ' + n,
    brand: 'OpenWAF (opens in a new tab)',
    protectedBy: 'Protected by OpenWAF',
    privacy: 'Privacy',
    terms: 'Terms',
    newTab: ' (opens in a new tab)',
    help: 'Trouble?',
    helpLabel: 'Trouble? Check your browser',
    check: 'https://verify.openwaf.dev/',
    home: 'https://openwaf.dev/?utm_source=verify-widget',
    privacyURL: 'https://openwaf.dev/legal/privacy/',
    termsURL: 'https://openwaf.dev/legal/terms/',
  },
  es: {
    verifying: 'Verificando…',
    slow: 'Seguimos verificando…',
    refreshing: 'Renovando la verificación…',
    done: 'Verificado',
    success: 'Correcto',
    failed: 'No se pudo verificar',
    retry: 'Reintentar',
    expired: 'La verificación ha caducado',
    ask: 'Verifica que eres humano',
    interaction: 'No podemos verificar este navegador',
    region: 'OpenWAF Verify',
    regionBy: (n) => 'Comprobación de seguridad de ' + n,
    brand: 'OpenWAF (se abre en una pestaña nueva)',
    protectedBy: 'Protegido por OpenWAF',
    privacy: 'Privacidad',
    terms: 'Condiciones',
    newTab: ' (se abre en una pestaña nueva)',
    help: '¿Problemas?',
    helpLabel: '¿Problemas? Comprueba tu navegador',
    check: 'https://verify.openwaf.dev/es/',
    home: 'https://openwaf.dev/es/?utm_source=verify-widget',
    privacyURL: 'https://openwaf.dev/es/legal/privacidad/',
    termsURL: 'https://openwaf.dev/es/legal/condiciones/',
  },
};

// Accent colour: data-accent / opts.accent (#rgb or #rrggbb), else the zone's challenge colour from /start. The
// widget never shows it as given when that would be unreadable: rings (spinner, focus, button border) get at
// least 3:1 against each theme's background (WCAG 1.4.11), and the filled button's label at least 4.5:1 (1.4.3),
// darkening or lightening the colour as little as needed. Success stays green and errors red in every theme.
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const LIGHT_BG = [250, 250, 250]; // --owaf-v-bg of each theme (widget.css)
const DARK_BG = [24, 24, 27];
const WHITE = [255, 255, 255];
const INK = [24, 24, 27];
const BLACK = [0, 0, 0];

export function rgb(v) {
  if (typeof v !== 'string' || !HEX.test((v = v.trim()))) return null;
  let h = v.slice(1);
  if (h.length === 3) h = h.replace(/./g, '$&$&');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function luminance(c) {
  const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// fit mixes c toward `toward` in 2% steps until it reaches min:1 against bg.
function fit(c, bg, toward, min) {
  for (let k = 0; k <= 50; k++) {
    const m = c.map((v, i) => Math.round(v + ((toward[i] - v) * k) / 50));
    if (contrast(m, bg) >= min) return m;
  }
  return toward;
}

const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');

// palette returns the accent custom properties of colour v, or null when v is not a hex colour.
export function palette(v) {
  const c = rgb(v);
  if (!c) return null;
  const dark = luminance(c) < 0.4; // white label on mid and dark colours, ink on light ones
  const btn = dark ? fit(c, WHITE, BLACK, 4.5) : fit(c, INK, WHITE, 4.5);
  return {
    '--owaf-v-acc-l': hex(fit(c, LIGHT_BG, BLACK, 3)),
    '--owaf-v-acc-d': hex(fit(c, DARK_BG, WHITE, 3)),
    '--owaf-v-btn-bg': hex(btn),
    '--owaf-v-btn-fg': hex(dark ? WHITE : INK),
  };
}

// Inline SVG, built with createElementNS (no innerHTML: also fine under Trusted Types). Presentation comes
// from widget.css classes; the only attributes are geometry.
const SVG_NS = 'http://www.w3.org/2000/svg';

function svg(cls, viewBox, children) {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('class', cls);
  s.setAttribute('viewBox', viewBox);
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  for (const [tag, cl, attrs] of children) {
    const n = document.createElementNS(SVG_NS, tag);
    if (cl) n.setAttribute('class', cl);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    s.appendChild(n);
  }
  return s;
}

const RING = {cx: 12, cy: 12, r: 9};
const DISC = {cx: 12, cy: 12, r: 11};

// stateIcon holds every state glyph; widget.css shows the one of the root's data-state (none in the interactive state,
// where the checkbox stands in its place).
const stateIcon = () =>
  svg('owaf-v-icon', '0 0 24 24', [
    ['circle', 'owaf-v-track', RING],
    ['circle', 'owaf-v-arc', {...RING, pathLength: 100}],
    ['circle', 'owaf-v-disc owaf-v-ok-disc', DISC],
    ['path', 'owaf-v-glyph owaf-v-check', {d: 'M7 12.5l3.2 3.2L17 8.8', pathLength: 1}],
    ['circle', 'owaf-v-disc owaf-v-err-disc', DISC],
    ['path', 'owaf-v-glyph owaf-v-cross', {d: 'M8.5 8.5l7 7M15.5 8.5l-7 7'}],
    ['path', 'owaf-v-glyph owaf-v-bang', {d: 'M12 6.8v6.4M12 16.6v.6'}],
  ]);

const retryIcon = () => svg('owaf-v-retry', '0 0 16 16', [['path', '', {d: 'M13.5 8a5.5 5.5 0 1 1-1.6-3.9M12.5 1.8v2.9H9.6'}]]);

// The OpenWAF mark (same paths as openwaf.dev), monochrome: currentColor, the right half lighter.
const MARK_L =
  'M221.67,99.82L243,87.51L243,179.51L103.58,260L103.58,168ZM103.58,286L243,205.51L243,293.51L129.56,359L103.58,344ZM152.08,372L243,319.51L243,424.49Z';
const MARK_R =
  'M269,87.51L299.38,105.04L408.42,168L408.42,260L269,179.51ZM269,205.51L408.42,286L408.42,344L382.44,359L269,293.51ZM269,319.51L359.92,372L269,424.49Z';
const mark = () =>
  svg('owaf-v-mark', '80 80 352 352', [
    ['path', 'owaf-v-mk-l', {d: MARK_L}],
    ['path', 'owaf-v-mk-r', {d: MARK_R}],
  ]);

export function link(cls, href, text, label) {
  const a = el('a', cls, text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  if (label) a.setAttribute('aria-label', label);
  return a;
}

// brandOf keeps /start's brand when it is well formed: kind client|org with a name, the logo and the icon only as this
// host's brand URLs, the legal pages (org only) only as https URLs. Anything else is OpenWAF's own look (null).
const BRAND_LOGO = /^[0-9a-f]{64}\.(?:svg|png)$/;
const HTTPS = /^https:\/\/\S+$/i;
export function brandOf(b) {
  if (!b || (b.kind !== 'client' && b.kind !== 'org') || typeof b.name !== 'string' || !b.name) return null;
  const url = (v) => (b.kind === 'org' && typeof v === 'string' && HTTPS.test(v) ? v : '');
  const own = (v) => (typeof v === 'string' && v.startsWith(BASE + 'brand/') && BRAND_LOGO.test(v.slice(BASE.length + 6)) ? v : '');
  return {kind: b.kind, name: b.name, logo: own(b.logo), icon: own(b.icon), privacy: url(b.privacy), terms: url(b.terms)};
}

const brandKey = (b) => (b ? [b.kind, b.name, b.logo, b.icon, b.privacy, b.terms].join('\n') : '');

// The group's accessible name: the organization's white label never says OpenWAF.
const region = (t, b) => (b && b.kind === 'org' ? t.regionBy(b.name) : t.region);

function legal(t, privacy, terms) {
  const links = [];
  if (privacy) links.push(link('', privacy, t.privacy, t.privacy + t.newTab));
  if (terms) links.push(link('', terms, t.terms, t.terms + t.newTab));
  if (!links.length) return null;
  const l = el('span', 'owaf-v-legal');
  links.forEach((a, i) => {
    if (i) {
      const sep = el('span', 'owaf-v-sep', '|');
      sep.setAttribute('aria-hidden', 'true');
      l.append(sep);
    }
    l.append(a);
  });
  return l;
}

// brandArea builds the brand column: OpenWAF's hexagon (no brand), the client's icon, logo or name over "Protected by
// OpenWAF" and our legal links, or the organization's icon, logo or name over its own legal links. Images show as
// given (an <img> of the same-origin brand URL, scaled by widget.css), never recoloured.
function brandArea(t, b) {
  const area = el('div', 'owaf-v-brand');
  if (!b) {
    const logo = link('owaf-v-logo', t.home, '', t.brand);
    logo.append(mark());
    area.append(logo, legal(t, t.privacyURL, t.termsURL));
    return area;
  }
  area.className += ' owaf-v-brand-' + b.kind;
  let id;
  if (b.icon || b.logo) {
    id = el('img', b.icon ? 'owaf-v-brand-icon' : 'owaf-v-brand-logo');
    id.alt = b.name;
    id.src = b.icon || b.logo;
  } else {
    id = el('span', 'owaf-v-brand-name', b.name);
    id.title = b.name;
  }
  area.append(id);
  if (b.kind === 'client') {
    const by = link('owaf-v-by', t.home, '', t.protectedBy + t.newTab);
    by.append(mark(), el('span', 'owaf-v-by-text', t.protectedBy));
    const prov = el('div', 'owaf-v-prov');
    prov.append(by, legal(t, t.privacyURL, t.termsURL));
    area.append(prov);
  } else {
    const l = legal(t, b.privacy, b.terms);
    if (l) area.append(l);
  }
  return area;
}

// activation is the one place that decides whether an event on the verification box is a person ticking it: only
// trusted events count. A pointerdown records its pointer type and a Space or Enter keydown the keyboard (seen); a
// click then counts as 'pointer' after a mouse, touch or pen and as 'keyboard' after Space or Enter, and an Enter
// keydown counts as 'keyboard' by itself. Anything else (a script's el.click(), checked = true, other keys) is ''.
export function activation(e, seen) {
  if (!e.isTrusted) return '';
  switch (e.type) {
    case 'pointerdown':
      seen.pointer = e.pointerType || '';
      return '';
    case 'keydown':
      if (e.key !== ' ' && e.key !== 'Enter') return '';
      seen.key = true;
      return e.key === 'Enter' ? 'keyboard' : '';
    case 'click': {
      const p = e.pointerType || seen.pointer;
      if (p === 'mouse' || p === 'touch' || p === 'pen') return 'pointer';
      return seen.key ? 'keyboard' : '';
    }
  }
  return '';
}

let styled = false;
function addStyle() {
  if (styled) return;
  styled = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = STYLE_URL;
  document.head.appendChild(l);
}

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export function lang(v) {
  v = (v || 'auto').toLowerCase();
  if (v === 'auto') v = (navigator.language || 'en').toLowerCase();
  return v.slice(0, 2) === 'es' ? 'es' : 'en';
}

// option reads opts[camel], else the element's data-<kebab> attribute.
export function option(opts, node, camel, kebab) {
  if (opts[camel] !== undefined && opts[camel] !== null) return opts[camel];
  const v = node.getAttribute('data-' + kebab);
  return v === null ? undefined : v;
}

export function callback(fn, ...args) {
  if (typeof fn === 'string') fn = window[fn];
  if (typeof fn === 'function') {
    try {
      fn(...args);
    } catch (e) {
      setTimeout(() => {
        throw e;
      });
    }
  }
}

// patProof asks the node's Private Access Token challenge for ch (only offered when ch.pat): a supporting device answers
// the 401 PrivateToken challenge by itself and the node returns a proof for the solve. Resolves to the proof or
// undefined (no support, network error); the solve waits for it at most PAT_WAIT_MS after the work.
export const PAT_WAIT_MS = 2000;
export async function patProof(ch) {
  try {
    const r = await fetch(BASE + 'pat?c=' + encodeURIComponent(ch.challenge), {credentials: 'omit', cache: 'no-store'});
    if (!r.ok) return undefined;
    const j = await r.json();
    return typeof j.pt === 'string' ? j.pt : undefined;
  } catch (e) {
    return undefined;
  }
}

export async function post(url, body) {
  const r = await fetch(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    credentials: 'same-origin',
    cache: 'no-store',
    body: JSON.stringify(body),
  });
  let j = {};
  try {
    j = await r.json();
  } catch (e) {
    // a non-JSON answer (rate limit page, network error page) is a failure below
  }
  if (!r.ok && !j.error) j.error = r.status === 429 ? 'rate-limited' : 'http-' + r.status;
  return j;
}

function nonceOf(challenge) {
  const b = challenge.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(b + '==='.slice((b.length + 3) % 4))).n;
}

// solve resolves with the solutions and the worker's report (ext.js).
export function solve(ch) {
  return new Promise((resolve) =>
    solveInWorker(WORKER_URL, nonceOf(ch.challenge), ch.q, ch.d, () => {}, (solutions, nav) => resolve({solutions, nav})),
  );
}

// Box is the verification box rendered in container, built on first use (box()): the state icon, the status (a polite
// live region announcing each state), the retry button, the «Verify you are human» checkbox (shown in the interactive
// state only) and the brand column. Options (opts, else the container's data-*): theme, language, size, accent. The
// widget (widget.src.js) and the in-context check (inline.src.js) drive it.
export class Box {
  constructor(container, opts) {
    this.container = container;
    const o = (this.o = (c, k) => option(opts, container, c, k));
    this.theme = ['light', 'dark'].includes(o('theme', 'theme')) ? o('theme', 'theme') : 'auto';
    this.t = TEXT[lang(o('language', 'language'))];
    const accent = o('accent', 'accent');
    this.accent = rgb(accent) ? accent.trim() : ''; // anything else than #rgb/#rrggbb is ignored
    this.zoneColor = '';
    this.brand = null; // brandOf(the edge's brand); null = OpenWAF's
    this.compact = o('size', 'size') === 'compact';
    this.timers = [];
  }

  // box builds the visible box: the state icon, the status and the retry button, the verification box's checkbox and
  // label (shown in the interactive state only) and the brand column.
  box() {
    if (this.root) return;
    addStyle();
    const t = this.t;
    this.root = el('div', 'owaf-v owaf-v-' + this.theme + (this.compact ? ' owaf-v-compact' : ''));
    this.root.setAttribute('role', 'group');
    this.root.setAttribute('aria-label', region(t, this.brand));
    this.root.setAttribute('data-state', 'solving');
    this.paint();
    this.status = el('span', 'owaf-v-status');
    this.status.setAttribute('role', 'status');
    this.status.setAttribute('aria-live', 'polite');
    this.button = el('button', 'owaf-v-btn');
    this.button.type = 'button';
    this.button.hidden = true;
    this.label = el('span');
    this.button.append(retryIcon(), this.label);
    this.row = el('div', 'owaf-v-row');
    this.row.append(this.button);
    const main = el('div', 'owaf-v-main');
    main.append(this.status, this.row);
    const ask = el('label', 'owaf-v-ask');
    this.cb = el('input', 'owaf-v-cb');
    this.cb.type = 'checkbox';
    ask.append(this.cb, el('span', 'owaf-v-ask-text', t.ask));
    const seen = {pointer: '', key: false};
    this.seen = seen;
    const onEvent = (e) => {
      const kind = activation(e, seen);
      if (e.type === 'pointerdown' || (e.type === 'keydown' && e.key !== 'Enter')) return;
      if (!kind || !this.onAsk) {
        if (e.type === 'click') e.preventDefault(); // an untrusted click never ticks it
        return;
      }
      if (e.type === 'keydown') e.preventDefault(); // Enter: no form submission
      const f = this.onAsk;
      this.onAsk = null;
      this.activated = e; // for the extension's session (ext.js activation)
      f({kind, ms: Math.max(0, Date.now() - this.askAt)});
    };
    ask.addEventListener('pointerdown', onEvent);
    this.cb.addEventListener('keydown', onEvent);
    this.cb.addEventListener('click', onEvent);
    this.brandEl = brandArea(t, this.brand);
    this.root.append(stateIcon(), ask, main, this.brandEl);
    this.container.insertBefore(this.root, this.input || null);
  }

  // paint applies the accent palette (custom properties through the CSSOM: allowed by style-src 'self').
  paint() {
    const p = this.root && palette(this.accent || this.zoneColor);
    if (p) for (const k in p) this.root.style.setProperty(k, p[k]);
  }

  // zone applies the zone's colour of an edge answer.
  zone(color) {
    if (typeof color === 'string' && color !== this.zoneColor) {
      this.zoneColor = color;
      this.paint();
    }
  }

  // setBrand applies the site's brand of an edge answer (rebuilding the brand column on a change).
  setBrand(raw) {
    const b = brandOf(raw);
    if (brandKey(b) === brandKey(this.brand)) return;
    this.brand = b;
    if (!this.root) return;
    this.root.setAttribute('aria-label', region(this.t, b));
    this.brandEl.remove();
    this.brandEl = brandArea(this.t, b);
    this.root.append(this.brandEl);
  }

  // say shows state (solving, success, interactive, error, expired) with its announced text.
  say(state, text) {
    if (!this.root) return;
    this.root.setAttribute('data-state', state);
    if (this.status.textContent !== text) this.status.textContent = text;
  }

  // offer shows the retry button with label, running onClick once.
  offer(label, aria, onClick) {
    if (!this.root) return;
    const b = this.button;
    this.label.textContent = label;
    b.setAttribute('aria-label', aria || label);
    b.hidden = false;
    b.onclick = () => {
      b.hidden = true;
      b.onclick = null;
      onClick();
    };
  }

  // askBox shows the verification box: an unticked, focused checkbox whose activation (activation()) runs onTick with
  // the interaction {kind, ms since the box showed}.
  askBox(onTick) {
    this.cb.checked = false;
    this.seen.pointer = '';
    this.seen.key = false;
    this.askAt = Date.now();
    this.onAsk = onTick;
    this.say('interactive', this.t.ask);
    this.cb.focus();
  }

  clearTimers() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  // showError shows the error of code with the retry button (onRetry), focused when the person just ticked the box
  // (ticked), and «Trouble? Check your browser»: the troubleshooting page with this host and the last challenge's
  // support ID (this.cid), made for this failure; never under an organization's white label (it never says OpenWAF).
  showError(code, ticked, onRetry) {
    this.say('error', code === 'interaction-required' ? this.t.interaction : this.t.failed);
    this.offer(this.t.retry, null, onRetry);
    if (this.help) this.help.remove();
    this.help = null;
    if (this.root && !(this.brand && this.brand.kind === 'org')) {
      const q = '?host=' + encodeURIComponent(location.hostname) + (this.cid ? '&id=' + this.cid : '');
      this.row.append((this.help = link('owaf-v-help', this.t.check + q, this.t.help, this.t.helpLabel + this.t.newTab)));
    }
    if (ticked) this.button.focus();
  }
}
