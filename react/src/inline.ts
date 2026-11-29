// The same in-context core ships in @openwaf/verify-react and @openwaf/verify-vue
// (react/src/inline.ts, vue/src/inline.ts); keep both copies identical.
import { DEFAULT_INLINE_SRC, loadInline } from './loader.js';
import type { OwafVerifyInlineOptions, VerifyCheck } from './types.js';

/** A check waiting for its place in the page: render `<VerifyInline>` with it where the content would go. */
export interface PendingCheck {
  /** The edge's check (opaque). */
  readonly check: VerifyCheck;
  /** Shows and solves the check in `element` (`<VerifyInline>` calls it once mounted). */
  attach(element: HTMLElement): void;
}

export interface VerifyFetchOptions extends OwafVerifyInlineOptions {
  /** URL of `inline.js`. Default `/__waf/challenge/v1/inline.js` (first-party, served by the OpenWAF edge). */
  scriptSrc?: string;
  /**
   * Milliseconds to wait for a `<VerifyInline>` to take the check before it is shown in a box fixed at the
   * bottom of the viewport. Default 1000.
   */
  fallbackMs?: number;
}

/** The pieces a framework binding needs: a `fetch` and the check waiting for a place. */
export interface VerifyFetchCore {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

// Solves in a row that the repeated request still answers with a check: the pass is not kept (cookies blocked).
const MAX_PASSES = 2;

/** Reads the in-context check of a response, or `null`: `403` + `OpenWAF-Mitigated: challenge` + its JSON. */
export async function checkOf(response: Response): Promise<VerifyCheck | null> {
  if (response.status !== 403 || (response.headers.get('OpenWAF-Mitigated') || '').toLowerCase() !== 'challenge') return null;
  try {
    const body = (await response.clone().json()) as Partial<VerifyCheck> | null;
    return body && typeof body.challenge === 'string' && typeof body.q === 'number' && typeof body.d === 'number'
      ? (body as VerifyCheck)
      : null;
  } catch {
    return null;
  }
}

/**
 * Creates a `fetch` that handles the edge's in-context check: when a response is one, `onPending` gets the check
 * (render `<VerifyInline>` with it), the check is solved there, the request is repeated and `onPending(null)`
 * follows once the repeated request answered. `inline.js` is only loaded when a check arrives. While one check is
 * shown, other requests that get one wait for it and are then repeated.
 */
export function createVerifyFetch(options: VerifyFetchOptions, onPending: (pending: PendingCheck | null) => void): VerifyFetchCore {
  let active: Promise<void> | null = null;

  async function show(check: VerifyCheck): Promise<'passed' | 'retry'> {
    const api = await loadInline(options.scriptSrc ?? DEFAULT_INLINE_SRC);
    const box = { theme: options.theme, language: options.language, accent: options.accent };
    return new Promise((resolve, reject) => {
      let started = false;
      const start = (element: HTMLElement | null): void => {
        if (started) return;
        started = true;
        clearTimeout(timer);
        api.challenge(element, check, box).then(resolve, reject);
      };
      const timer = setTimeout(() => start(null), options.fallbackMs ?? 1000);
      onPending({ check, attach: start });
    });
  }

  async function verifyFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    // Relative URLs resolve against the page, as fetch() does (a Request outside the window's fetch may not).
    const request = new Request(input instanceof Request ? input : new URL(String(input), document.baseURI), init);
    let response = await fetch(request.clone());
    let check = await checkOf(response);
    let passes = 0;
    while (check) {
      if (active) {
        await active;
        response = await fetch(request.clone());
      } else {
        let finish!: () => void;
        active = new Promise<void>((resolve) => (finish = resolve));
        try {
          passes = (await show(check)) === 'passed' ? passes + 1 : 0;
          response = await fetch(request.clone());
        } finally {
          onPending(null);
          active = null;
          finish();
        }
      }
      check = await checkOf(response);
      if (check && passes >= MAX_PASSES) break;
    }
    return response;
  }

  return { fetch: verifyFetch };
}
