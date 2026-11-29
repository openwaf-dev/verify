// OpenWAF Verify in context: /__waf/challenge/v1/inline.js (built by build.mjs; spec/PROTOCOL.md §10).
//
// When the edge wants to check a data request (fetch or XHR) instead of answering it, it answers 403 with
// OpenWAF-Mitigated: challenge and a JSON body carrying a challenge. This script shows the verification box where the
// site says (the place of the content that did not arrive: the next block of a feed), solves the challenge at
// /__waf/verify, which sets the pass cookie, and repeats the request. The box is the widget's (ui.js): same states,
// announcements (a polite live region), «Verify you are human» checkbox (only trusted pointer or keyboard activation),
// reduced motion and brand. Works under Content-Security-Policy: default-src 'self'.
//
//   const res = await owafVerify.fetch('/api/feed?cursor=…', {}, {target: slotElement});
//
// window.owafVerify gets (next to the widget's members when widget.js is also on the page):
//   fetch(input, init?, options?)   fetch() that handles the check: resolves with the repeated request's response (or
//                                   the check answer itself when the browser keeps being asked after two solves, or
//                                   with a block). options: target (element, selector or function(info) → element;
//                                   default a box fixed at the bottom of the viewport), theme, language, accent,
//                                   onChallenge(info), onPass() (the repeated request got through the edge: never
//                                   with a block, a 429 or a 5xx).
//   challenge(target, info, opts?)  shows and solves a check you detected yourself (XHR, axios); resolves when the
//                                   request should be repeated: after a solve, or when the person asks to retry
//                                   after a failure (the repeated request brings a new challenge).
//   challengeOf(response)           the check of a fetch Response (a Promise of the body, or null).
//   parseChallenge(status, mitigated, body)  the same from a status, the OpenWAF-Mitigated header and the body (text
//                                   or parsed JSON), for XHR and HTTP clients; null when it is not a check.
// While one check is shown, other requests that get one wait for it and are then repeated (one check for all).
import {session} from 'verify-ext'; // ext.js, or the build's extension (build.mjs)
import {Box, PAT_WAIT_MS, SLOW_MS, callback, el, lang, patProof, post, solve} from './ui.js';

const WHY = {
  en: 'To keep loading content, this site needs to check that you are a person.',
  es: 'Para seguir cargando contenido, este sitio necesita comprobar que eres una persona.',
};
const VERIFY = '/__waf/verify';
const MAX_PASSES = 2; // solves in a row the repeated request still answers with a check: the pass is not kept

const script = document.currentScript;
const params = new URL((script && script.src) || location.href, location.href).searchParams;
let seq = 0;

// parseChallenge returns the check of an answer (status, its OpenWAF-Mitigated header and its body), or null.
function parseChallenge(status, mitigated, body) {
  if (status !== 403 || String(mitigated || '').toLowerCase() !== 'challenge') return null;
  let j = body;
  if (typeof j === 'string') {
    try {
      j = JSON.parse(j);
    } catch (e) {
      return null;
    }
  }
  return j && typeof j.challenge === 'string' && j.q > 0 && j.d >= 0 ? j : null;
}

async function challengeOf(res) {
  if (!res || res.status !== 403 || !res.headers) return null;
  const m = res.headers.get('OpenWAF-Mitigated');
  if (String(m || '').toLowerCase() !== 'challenge') return null;
  try {
    return parseChallenge(403, m, await res.clone().json());
  } catch (e) {
    return null;
  }
}

// Check is the verification box of one check, in a wrapper that says why it is there.
class Check extends Box {
  constructor(container, opts) {
    super(container, opts);
    this.gen = 0;
  }

  box() {
    if (this.root) return;
    super.box();
    this.root.setAttribute('aria-describedby', this.why);
  }

  // run shows info's check and resolves 'passed' once the edge set the pass, or 'retry' when, after a failure, the
  // person asks for another try.
  run(info) {
    return new Promise((resolve) => {
      this.done = resolve;
      this.solveCheck(info, null, ++this.gen);
    });
  }

  async solveCheck(ch, interaction, gen) {
    this.cid = ch.id;
    this.zone(ch.color);
    this.setBrand(ch.brand);
    this.box();
    this.button.hidden = true;
    this.onAsk = null;
    if (ch.interactive && !interaction) {
      // The box from the start: the work runs once the person ticks it.
      this.askBox((ia) => this.solveCheck(ch, ia, gen));
      return;
    }
    this.say('solving', this.t.verifying);
    this.timers.push(setTimeout(() => gen === this.gen && this.say('solving', this.t.slow), SLOW_MS));
    const ext = session(ch);
    const pat = ch.pat ? patProof(ch) : undefined;
    const {solutions, nav} = await solve(ch);
    const pt = pat && (await Promise.race([pat, new Promise((r) => setTimeout(r, PAT_WAIT_MS))]));
    if (gen !== this.gen) return;
    ext.nav(nav);
    if (interaction && this.activated) ext.activation(this.activated);
    let r;
    try {
      r = await post(VERIFY, {challenge: ch.challenge, solutions, interaction: interaction || undefined, ...ext.fields(), pt, inline: true});
    } catch (e) {
      r = {error: 'network'};
    }
    if (gen !== this.gen) return;
    this.clearTimers();
    if (r.ok) {
      this.say('success', interaction ? this.t.success : this.t.done);
      return this.done('passed');
    }
    if (r.interactive && r.challenge && !interaction) {
      this.setBrand(r.brand);
      this.cid = r.id;
      this.askBox((ia) => this.solveCheck(r, ia, gen));
      return;
    }
    this.showError(r.error || 'solve', !!interaction, () => this.done('retry'));
  }
}

// mount puts a check's wrapper in target (an element, a selector or a function of info returning one); without one, a
// box fixed at the bottom of the viewport. remove() takes it away.
function mount(target, info, opts) {
  let node = typeof target === 'function' ? target(info) : typeof target === 'string' ? document.querySelector(target) : target;
  const floating = !node;
  const wrap = el('div', 'owaf-v-inline' + (floating ? ' owaf-v-inline-float' : ''));
  const why = el('p', 'owaf-v-inline-why', WHY[lang(opts.language)]);
  why.id = 'owv-why-' + ++seq;
  wrap.append(why);
  (node || document.body).appendChild(wrap);
  const check = new Check(wrap, opts);
  check.why = why.id;
  return {
    check,
    remove() {
      check.gen++;
      check.clearTimers();
      wrap.remove();
    },
  };
}

// The check being shown (one at a time): {promise} resolves when it is over (passed, given up or aborted).
let active = null;

function aborted(signal) {
  return new Promise((_, reject) => {
    if (!signal) return;
    const fail = () => reject(signal.reason || new DOMException('Aborted', 'AbortError'));
    if (signal.aborted) fail();
    else signal.addEventListener('abort', fail, {once: true});
  });
}

async function verifyFetch(input, init, opts) {
  opts = opts || {};
  const req = new Request(input, init);
  const signal = req.signal;
  let res = await fetch(req.clone());
  let info = await challengeOf(res);
  let passes = 0;
  while (info) {
    if (active) {
      // Another request's check is on screen: wait for it, then repeat this one.
      await Promise.race([active.promise, aborted(signal)]);
      res = await fetch(req.clone());
    } else {
      // The box stays in place (saying «Verified») until the repeated request answers, so the content replaces it.
      const slot = mount(opts.target, info, opts);
      let finish;
      active = {promise: new Promise((r) => (finish = r))};
      try {
        callback(opts.onChallenge, info);
        const outcome = await Promise.race([slot.check.run(info), aborted(signal)]);
        passes = outcome === 'passed' ? passes + 1 : 0;
        res = await fetch(req.clone());
      } finally {
        slot.remove();
        active = null;
        finish();
      }
    }
    info = await challengeOf(res);
    if (!info) {
      // Through the edge (the origin's answer, a 404 too); a block, a rate limit or a server error is no pass.
      if (res.status !== 429 && res.status < 500 && String(res.headers.get('OpenWAF-Mitigated') || '').toLowerCase() !== 'block') callback(opts.onPass);
    } else if (passes >= MAX_PASSES) break;
  }
  return res;
}

// challenge shows info's check in target and resolves when the request should be repeated.
async function challenge(target, info, opts) {
  opts = opts || {};
  const slot = mount(target, info, opts);
  try {
    return await slot.check.run(info);
  } finally {
    slot.remove();
  }
}

// widget.js adds its members to the same object, whichever loads first.
window.owafVerify = Object.assign(window.owafVerify || {}, {fetch: verifyFetch, challenge, challengeOf, parseChallenge});

const onload = params.get('onload');
if (onload) callback(onload);
