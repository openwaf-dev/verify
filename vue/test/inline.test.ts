// The same test ships in react/test/inline.test.ts and vue/test/inline.test.ts (it covers the shared src/inline.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkOf, createVerifyFetch } from '../src/inline.js';
import type { PendingCheck } from '../src/inline.js';
import type { VerifyCheck } from '../src/types.js';

type Globals = Record<string, unknown> & { owafVerify?: unknown };
const g = window as unknown as Globals;

const CHECK = { error: 'challenge_required', reason: 'session', challenge: 'c.s', q: 4, d: 12, exp: 0, id: '0123456789abcdef', interactive: false, verify: '/__waf/verify', script: '/__waf/challenge/v1/inline.js' };

const checkResponse = (): Response =>
  new Response(JSON.stringify(CHECK), { status: 403, headers: { 'Content-Type': 'application/json', 'OpenWAF-Mitigated': 'challenge' } });
const okResponse = (n: number): Response => new Response(JSON.stringify({ page: n }), { status: 200 });

/** Plays inline.js: records where each check was shown and resolves it with solve()'s outcome. */
function fakeInline(solve: () => Promise<'passed' | 'retry'> = async () => 'passed') {
  const shown: Array<{ element: HTMLElement | null; check: VerifyCheck }> = [];
  g.owafVerify = {
    challenge: vi.fn(async (element: HTMLElement | null, check: VerifyCheck) => {
      shown.push({ element, check });
      return solve();
    }),
  };
  return shown;
}

beforeEach(() => {
  delete g.owafVerify;
});
afterEach(() => {
  delete g.owafVerify;
  vi.unstubAllGlobals();
});

describe('checkOf', () => {
  it('reads a 403 with OpenWAF-Mitigated: challenge and a challenge, nothing else', async () => {
    expect(await checkOf(checkResponse())).toMatchObject({ challenge: 'c.s', reason: 'session' });
    expect(await checkOf(new Response('{"challenge":"x","q":4,"d":1}', { status: 403 }))).toBeNull();
    expect(await checkOf(new Response('{"error":"blocked"}', { status: 403, headers: { 'OpenWAF-Mitigated': 'block' } }))).toBeNull();
    expect(await checkOf(new Response('<html>', { status: 403, headers: { 'OpenWAF-Mitigated': 'challenge' } }))).toBeNull();
    expect(await checkOf(okResponse(1))).toBeNull();
  });
});

describe('createVerifyFetch', () => {
  it('passes other answers through without loading inline.js', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => okResponse(1)));
    const pending = vi.fn();
    const core = createVerifyFetch({}, pending);
    expect(await (await core.fetch('/api/feed')).json()).toEqual({ page: 1 });
    expect(pending).not.toHaveBeenCalled();
    expect(document.querySelector('script')).toBeNull();
  });

  it('shows the check where <VerifyInline> attaches it, then repeats the request and clears it', async () => {
    const shown = fakeInline();
    const answers = [checkResponse(), okResponse(2)];
    const fetchMock = vi.fn(async () => answers.shift()!);
    vi.stubGlobal('fetch', fetchMock);
    const states: Array<PendingCheck | null> = [];
    const slot = document.createElement('div');
    const core = createVerifyFetch({}, (p) => {
      states.push(p);
      p?.attach(slot);
    });
    const res = await core.fetch('/api/feed?cursor=2', { method: 'POST', body: 'x' });
    expect(await res.json()).toEqual({ page: 2 });
    expect(shown).toHaveLength(1);
    expect(shown[0]!.element).toBe(slot);
    expect(shown[0]!.check.reason).toBe('session');
    expect(states.map((s) => s && s.check.id)).toEqual(['0123456789abcdef', null]);
    // Both requests carry the original body.
    for (const [req] of fetchMock.mock.calls as unknown as Array<[Request]>) expect(await req.text()).toBe('x');
  });

  it('falls back to a floating box when no <VerifyInline> takes the check', async () => {
    const shown = fakeInline();
    const answers = [checkResponse(), okResponse(3)];
    vi.stubGlobal('fetch', vi.fn(async () => answers.shift()!));
    const core = createVerifyFetch({ fallbackMs: 0 }, () => {});
    expect((await core.fetch('/api/feed')).status).toBe(200);
    expect(shown[0]!.element).toBeNull();
  });

  it('gives the check answer back after two solves that do not stick', async () => {
    const shown = fakeInline();
    vi.stubGlobal('fetch', vi.fn(async () => checkResponse()));
    const core = createVerifyFetch({ fallbackMs: 0 }, () => {});
    const res = await core.fetch('/api/feed');
    expect(res.status).toBe(403);
    expect(shown).toHaveLength(2);
  });

  it('shows one check for concurrent requests and repeats them all', async () => {
    // The check stays on screen until the test solves it, while the three requests wait.
    let solve!: (outcome: 'passed') => void;
    const onScreen = new Promise<'passed'>((r) => (solve = r));
    const shown = fakeInline(() => onScreen);
    let solved = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => (solved ? okResponse(4) : checkResponse())),
    );
    const core = createVerifyFetch({ fallbackMs: 0 }, () => {});
    const all = Promise.all([core.fetch('/api/a'), core.fetch('/api/b'), core.fetch('/api/c')]);
    await vi.waitFor(() => expect(shown).toHaveLength(1));
    solved = true;
    solve('passed');
    expect((await all).map((r) => r.status)).toEqual([200, 200, 200]);
    expect(shown).toHaveLength(1);
  });
});
