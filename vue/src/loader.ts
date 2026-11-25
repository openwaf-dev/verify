// The same loader ships in @openwaf/verify-react and @openwaf/verify-vue
// (react/src/loader.ts, vue/src/loader.ts); keep both copies identical.
import type { OwafVerifyApi, OwafVerifyInlineApi } from './types.js';

/** Path of the widget script served first-party by the OpenWAF edge on the site's own host. */
export const DEFAULT_SCRIPT_SRC = '/__waf/challenge/v1/widget.js';
/** Path of the in-context check script (the verification box in a feed), served the same way. */
export const DEFAULT_INLINE_SRC = '/__waf/challenge/v1/inline.js';

type AnyApi = Partial<OwafVerifyApi & OwafVerifyInlineApi>;
type VerifyWindow = { owafVerify?: AnyApi; [global: string]: unknown };

const hasWidget = (api: AnyApi | undefined): api is OwafVerifyApi => typeof api?.render === 'function';
const hasInline = (api: AnyApi | undefined): api is OwafVerifyInlineApi => typeof api?.challenge === 'function';

let pendingWidget: Promise<OwafVerifyApi> | undefined;
let pendingInline: Promise<OwafVerifyInlineApi> | undefined;
let sequence = 0;

/**
 * Loads `widget.js` once per page in explicit-render mode and resolves with
 * `window.owafVerify`. Concurrent callers share one script element; an API that
 * is already present (or a widget script already in the document) is reused.
 * A failed load rejects and lets the next call try again. While a load is in
 * flight, later calls share it whatever `src` they pass.
 */
export function loadVerify(src: string = DEFAULT_SCRIPT_SRC): Promise<OwafVerifyApi> {
  const w = browserWindow();
  if (!w) return Promise.reject(new Error('owafVerify: loadVerify() needs a browser'));
  if (hasWidget(w.owafVerify)) return Promise.resolve(w.owafVerify);
  pendingWidget ??= inject(w, src, true, hasWidget).catch((err: unknown) => {
    pendingWidget = undefined;
    throw err;
  });
  return pendingWidget;
}

/**
 * Loads `inline.js` (the in-context check) once per page and resolves with
 * `window.owafVerify`, which then has `challenge()`, `fetch()`, `challengeOf()`
 * and `parseChallenge()`. Same sharing and retry rules as `loadVerify()`.
 */
export function loadInline(src: string = DEFAULT_INLINE_SRC): Promise<OwafVerifyInlineApi> {
  const w = browserWindow();
  if (!w) return Promise.reject(new Error('owafVerify: loadInline() needs a browser'));
  if (hasInline(w.owafVerify)) return Promise.resolve(w.owafVerify);
  pendingInline ??= inject(w, src, false, hasInline).catch((err: unknown) => {
    pendingInline = undefined;
    throw err;
  });
  return pendingInline;
}

function browserWindow(): VerifyWindow | undefined {
  if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
  return window as unknown as VerifyWindow;
}

function inject<T extends AnyApi>(
  w: VerifyWindow,
  src: string,
  explicit: boolean,
  ready: (api: AnyApi | undefined) => api is T,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const url = new URL(src, document.baseURI);
    const settle = (): void => {
      if (ready(w.owafVerify)) resolve(w.owafVerify);
      else reject(new Error(`owafVerify: ${url.pathname} loaded without defining window.owafVerify`));
    };
    const failed = (): void => reject(new Error(`owafVerify: failed to load ${url.pathname}`));

    const existing = findScript(url);
    if (existing) {
      existing.addEventListener('load', settle, { once: true });
      existing.addEventListener('error', failed, { once: true });
      return;
    }

    const onload = `__owafVerifyOnload_${++sequence}_${Math.random().toString(36).slice(2)}`;
    w[onload] = () => {
      delete w[onload];
      settle();
    };
    if (explicit) url.searchParams.set('render', 'explicit');
    url.searchParams.set('onload', onload);
    const script = document.createElement('script');
    script.src = url.href;
    script.async = true;
    script.addEventListener(
      'error',
      () => {
        delete w[onload];
        script.remove();
        failed();
      },
      { once: true },
    );
    document.head.appendChild(script);
  });
}

function findScript(url: URL): HTMLScriptElement | undefined {
  for (const script of Array.from(document.querySelectorAll<HTMLScriptElement>('script[src]'))) {
    const candidate = new URL(script.src, document.baseURI);
    if (candidate.origin === url.origin && candidate.pathname === url.pathname) return script;
  }
  return undefined;
}
