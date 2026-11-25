// OpenWAF Verify widget: /__waf/challenge/v1/widget.js (built by build.mjs).
//
// First party: every request goes to the page's own host under /__waf/challenge/v1/ (no third-party origin,
// cookie or frame). Works under Content-Security-Policy: default-src 'self': the stylesheet and the worker are
// same-origin files, no inline style or script, no eval, no blob: URLs, no WebAssembly.
//
//   <div class="owaf-verify" data-sitekey="owk_…"></div>
//   <script src="/__waf/challenge/v1/widget.js" async defer></script>
//
// Options (data-* or render() opts): theme auto|light|dark, language auto|en|es, size normal (300×65)|compact
// (150×140), accent #rgb|#rrggbb (default: the zone's challenge colour, sent by /start). The widget element carries
// data-state = solving | success | interactive | error | expired. In the interactive state the box asks a person to
// tick a real checkbox («Verify you are human»); only a trusted pointer or keyboard activation counts (activation()).
// Each solve also sends the fields of the build's extension (ext.js: none in the open-source build).
//
// Brand (/start brand, the site's site.challenge.brand): none = OpenWAF's hexagon; client = the client's icon (else its
// logo, else its name) with a small "Protected by OpenWAF" and our legal links; org = the organization's white label
// only (its icon, logo or name and its own legal links when it has them), nothing of OpenWAF.
//
// window.owafVerify = {render, execute, reset, getResponse, remove, isExpired}.
import {session} from 'verify-ext'; // ext.js, or the build's extension (build.mjs)
import {BASE, Box, PAT_WAIT_MS, SLOW_MS, callback, el, patProof, post, solve} from './ui.js';

const FIELD = 'owaf-verify-response';
const REFRESH_BEFORE_S = 30;

const script = document.currentScript;
const params = new URL((script && script.src) || location.href, location.href).searchParams;
const widgets = new Map();
let seq = 0;
let interacted = false;

addEventListener('pointerdown', () => (interacted = true), {capture: true, passive: true});
addEventListener('keydown', () => (interacted = true), {capture: true, passive: true});

class Widget extends Box {
  constructor(container, opts) {
    super(container, opts);
    this.id = 'owv-' + ++seq;
    const o = this.o;
    this.sitekey = o('sitekey', 'sitekey') || '';
    this.action = o('action', 'action') || '';
    this.cdata = o('cdata', 'cdata') || '';
    this.onSuccess = o('callback', 'callback');
    this.onError = o('errorCallback', 'error-callback');
    this.onExpired = o('expiredCallback', 'expired-callback');
    this.autoRefresh = (o('refreshExpired', 'refresh-expired') || 'auto') !== 'manual';
    this.token = '';
    this.expiresAt = 0;
    this.gen = 0;
    this.input = el('input');
    this.input.type = 'hidden';
    this.input.name = o('responseFieldName', 'response-field-name') || FIELD;
    container.appendChild(this.input);
    this.pending = null; // {resolve, reject} of execute()
  }

  // start asks for a challenge; invisible widgets render nothing and wait for execute().
  async start(refreshing) {
    const gen = ++this.gen;
    this.clearTimers();
    if (this.root) {
      this.button.hidden = true;
      this.onAsk = null;
      this.say('solving', refreshing ? this.t.refreshing : this.t.verifying);
    }
    let ch;
    try {
      ch = await post(BASE + 'start', {sitekey: this.sitekey, action: this.action, cdata: this.cdata});
    } catch (e) {
      ch = {error: 'network'};
    }
    if (gen !== this.gen) return;
    this.zone(ch.color);
    // A server's answer names the site's brand (absent = none); a network or rate-limit failure keeps the last one.
    if (ch.challenge || ch.brand) this.setBrand(ch.brand);
    if (ch.error || !ch.challenge) {
      this.box();
      return this.fail(ch.error || 'start');
    }
    this.mode = ch.mode;
    if (ch.mode === 'invisible' && !this.pending) {
      this.challenge = ch;
      return;
    }
    if (ch.mode !== 'invisible') this.box();
    this.run(ch, false, gen, refreshing);
  }

  async run(ch, interaction, gen, refreshing) {
    this.cid = ch.id;
    this.say('solving', refreshing ? this.t.refreshing : this.t.verifying);
    this.timers.push(setTimeout(() => gen === this.gen && !this.token && this.say('solving', this.t.slow), SLOW_MS));
    const ext = session(ch);
    const pat = ch.pat ? patProof(ch) : undefined;
    const {solutions, nav} = await solve(ch);
    const pt = pat && (await Promise.race([pat, new Promise((r) => setTimeout(r, PAT_WAIT_MS))]));
    if (gen !== this.gen) return;
    ext.nav(nav);
    if (interaction && this.activated) ext.activation(this.activated);
    let r;
    try {
      r = await post(BASE + 'solve', {
        challenge: ch.challenge,
        solutions,
        signals: {webdriver: navigator.webdriver === true, interacted},
        interaction,
        ...ext.fields(),
        pt,
      });
    } catch (e) {
      r = {error: 'network'};
    }
    if (gen !== this.gen) return;
    this.clearTimers();
    if (r.success && r.token) return this.succeed(r.token, r.expires_in || 300, !!interaction);
    if (r.interactive && r.challenge && !interaction) {
      this.setBrand(r.brand);
      this.box();
      this.askBox((ia) => this.run(r, ia, gen, false));
      return;
    }
    this.fail(r.error || 'solve', !!interaction);
  }

  // succeed keeps the token; after the verification box the box says «Success», else «Verified».
  succeed(token, expiresIn, ticked) {
    this.token = token;
    this.expiresAt = Date.now() + expiresIn * 1000;
    this.input.value = token;
    this.say('success', ticked ? this.t.success : this.t.done);
    if (this.pending) {
      this.pending.resolve(token);
      this.pending = null;
    }
    callback(this.onSuccess, token);
    const gen = this.gen;
    if (this.autoRefresh) {
      this.timers.push(setTimeout(() => gen === this.gen && this.refresh(), Math.max(1, expiresIn - REFRESH_BEFORE_S) * 1000));
    } else {
      this.timers.push(setTimeout(() => gen === this.gen && this.expire(), expiresIn * 1000));
    }
  }

  refresh() {
    this.token = '';
    this.input.value = '';
    if (this.mode === 'invisible') {
      // nothing to show: the next execute() solves again
      callback(this.onExpired);
      return;
    }
    this.start(true);
  }

  expire() {
    this.token = '';
    this.input.value = '';
    this.say('expired', this.t.expired);
    this.offer(this.t.retry, null, () => this.start(false));
    callback(this.onExpired);
  }

  // fail shows the error and the retry button, focused when the person just ticked the box (ticked).
  fail(code, ticked) {
    this.token = '';
    this.input.value = '';
    this.showError(code, ticked, () => this.start(false));
    if (this.pending) {
      this.pending.reject(new Error(code));
      this.pending = null;
    }
    callback(this.onError, code);
  }

  execute() {
    if (this.token && !this.isExpired()) return Promise.resolve(this.token);
    return new Promise((resolve, reject) => {
      this.pending = {resolve, reject};
      const ch = this.challenge;
      this.challenge = null;
      if (this.mode === 'invisible' && ch && ch.exp - Date.now() > 30000) this.run(ch, false, ++this.gen, false);
      else this.start(false);
    });
  }

  isExpired() {
    return !this.token || Date.now() >= this.expiresAt;
  }

  remove() {
    this.gen++;
    this.clearTimers();
    if (this.root) this.root.remove();
    this.input.remove();
  }
}

function find(idOrEl) {
  if (idOrEl === undefined) return widgets.values().next().value;
  if (typeof idOrEl === 'string' && widgets.has(idOrEl)) return widgets.get(idOrEl);
  const node = typeof idOrEl === 'string' ? document.querySelector(idOrEl) : idOrEl;
  for (const w of widgets.values()) if (w.container === node) return w;
  return undefined;
}

function render(target, opts) {
  const node = typeof target === 'string' ? document.querySelector(target) : target;
  if (!node) throw new Error('owafVerify.render: container not found');
  const existing = find(node);
  if (existing) return existing.id;
  const w = new Widget(node, opts || {});
  widgets.set(w.id, w);
  w.start(false);
  return w.id;
}

const api = {
  render,
  execute: (id) => {
    const w = find(id);
    return w ? w.execute() : Promise.reject(new Error('owafVerify: unknown widget'));
  },
  reset: (id) => {
    const w = find(id);
    if (!w) return;
    w.token = '';
    w.input.value = '';
    w.start(false);
  },
  getResponse: (id) => {
    const w = find(id);
    return w && !w.isExpired() ? w.token : '';
  },
  remove: (id) => {
    const w = find(id);
    if (w) {
      w.remove();
      widgets.delete(w.id);
    }
  },
  isExpired: (id) => {
    const w = find(id);
    return !w || w.isExpired();
  },
};

// inline.js (the in-context check) adds its members to the same object, whichever loads first.
window.owafVerify = Object.assign(window.owafVerify || {}, api);

function autoRender() {
  if (params.get('render') !== 'explicit') document.querySelectorAll('.owaf-verify').forEach((n) => render(n));
  const onload = params.get('onload');
  if (onload) callback(onload);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoRender);
else autoRender();
