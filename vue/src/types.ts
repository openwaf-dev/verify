/** Colour scheme of the widget. `auto` follows `prefers-color-scheme`. */
export type VerifyTheme = 'auto' | 'light' | 'dark';
/** Widget language. `auto` follows the browser language. */
export type VerifyLanguage = 'auto' | 'en' | 'es';
export type VerifySize = 'normal' | 'compact';
/** `auto` renews the token before it expires; `manual` shows a retry button once it has expired. */
export type VerifyRefreshExpired = 'auto' | 'manual';

/** Options accepted by `window.owafVerify.render()`. */
export interface OwafVerifyRenderOptions {
  sitekey: string;
  action?: string;
  cdata?: string;
  callback?: (token: string) => void;
  errorCallback?: (code: string) => void;
  expiredCallback?: () => void;
  theme?: VerifyTheme;
  language?: VerifyLanguage;
  size?: VerifySize;
  accent?: string;
  responseFieldName?: string;
  refreshExpired?: VerifyRefreshExpired;
}

/** The `window.owafVerify` API exposed by `widget.js`. */
export interface OwafVerifyApi {
  render(container: HTMLElement | string, options?: OwafVerifyRenderOptions): string;
  execute(id?: string): Promise<string>;
  reset(id?: string): void;
  getResponse(id?: string): string;
  remove(id?: string): void;
  isExpired(id?: string): boolean;
}

/**
 * The edge's in-context check: the JSON body of a `403` with `OpenWAF-Mitigated: challenge`
 * answering a data request (protocol §10). Treat it as opaque and hand it to `challenge()`.
 */
export interface VerifyCheck {
  error: string;
  message?: string;
  /** What asked for the check: `session`, `under_attack`, `gate`, `rate_rule`, `ai_agents`, `pipeline` or `crawler`. */
  reason: string;
  challenge: string;
  q: number;
  d: number;
  exp: number;
  /** Support ID of the check. */
  id: string;
  /** The verification box is asked from the start. */
  interactive: boolean;
  color?: string;
  brand?: unknown;
  pat?: boolean;
  verify: string;
  /** Fields a deployment adds for its own client extension (protocol §6); passed on unchanged. */
  [extension: string]: unknown;
  script: string;
}

/** Options of the in-context check box. */
export interface OwafVerifyInlineOptions {
  theme?: VerifyTheme;
  language?: VerifyLanguage;
  accent?: string;
}

/** Where a check is shown: an element, a selector, or a function of the check returning an element. */
export type VerifyTarget = HTMLElement | string | ((check: VerifyCheck) => HTMLElement | null) | null | undefined;

/** The members `inline.js` adds to `window.owafVerify`. */
export interface OwafVerifyInlineApi {
  fetch(
    input: RequestInfo | URL,
    init?: RequestInit,
    options?: OwafVerifyInlineOptions & {
      target?: VerifyTarget;
      onChallenge?: (check: VerifyCheck) => void;
      onPass?: () => void;
    },
  ): Promise<Response>;
  /** Shows and solves `check` in `target`; resolves when the request should be repeated. */
  challenge(target: VerifyTarget, check: VerifyCheck, options?: OwafVerifyInlineOptions): Promise<'passed' | 'retry'>;
  challengeOf(response: Response): Promise<VerifyCheck | null>;
  parseChallenge(status: number, mitigated: string | null, body: unknown): VerifyCheck | null;
}
