'use client';
import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { createVerifyFetch } from './inline.js';
import type { PendingCheck, VerifyFetchOptions } from './inline.js';

export interface UseVerifyFetch {
  /** `fetch()` that handles the edge's in-context check and repeats the request once it is solved. */
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
  /** The check waiting for its place, or `null`. Render `<VerifyInline challenge={challenge} />` where the content goes. */
  challenge: PendingCheck | null;
}

/**
 * In-context checks for a component's data requests (an infinite feed, a search box): use the returned `fetch`
 * for them and render `<VerifyInline>` with `challenge` where the next block of content would appear. Options are
 * read once, when the component mounts.
 */
export function useVerifyFetch(options: VerifyFetchOptions = {}): UseVerifyFetch {
  const [challenge, setChallenge] = useState<PendingCheck | null>(null);
  const first = useRef(options);
  const core = useMemo(() => createVerifyFetch(first.current, setChallenge), []);
  return { fetch: core.fetch, challenge };
}

export interface VerifyInlineProps {
  /** The `challenge` of `useVerifyFetch()`; renders nothing when `null`. */
  challenge: PendingCheck | null;
  /** Class name of the container element. */
  className?: string;
}

/** The place of an in-context check: the verification box appears here, solves and goes away. */
export function VerifyInline({ challenge, className }: VerifyInlineProps) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (challenge && container.current) challenge.attach(container.current);
  }, [challenge]);
  if (!challenge) return null;
  return createElement('div', { ref: container, className });
}
