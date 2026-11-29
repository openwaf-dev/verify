import { defineComponent, h, onMounted, ref, shallowRef, watch } from 'vue';
import type { PropType, ShallowRef } from 'vue';
import { createVerifyFetch } from './inline.js';
import type { PendingCheck, VerifyFetchOptions } from './inline.js';

export interface UseVerifyFetch {
  /** `fetch()` that handles the edge's in-context check and repeats the request once it is solved. */
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
  /** The check waiting for its place, or `null`. Render `<VerifyInline :challenge="challenge" />` where the content goes. */
  challenge: ShallowRef<PendingCheck | null>;
}

/**
 * In-context checks for a component's data requests (an infinite feed, a search box): use the returned `fetch`
 * for them and render `<VerifyInline>` with `challenge` where the next block of content would appear.
 */
export function useVerifyFetch(options: VerifyFetchOptions = {}): UseVerifyFetch {
  const challenge = shallowRef<PendingCheck | null>(null);
  const core = createVerifyFetch(options, (pending) => {
    challenge.value = pending;
  });
  return { fetch: core.fetch, challenge };
}

/** The place of an in-context check: the verification box appears here, solves and goes away. */
export const VerifyInline = defineComponent({
  name: 'OwafVerifyInline',
  props: {
    /** The `challenge` of `useVerifyFetch()`; renders nothing when `null`. */
    challenge: { type: Object as PropType<PendingCheck | null>, default: null },
  },
  setup(props) {
    const container = ref<HTMLElement | null>(null);
    const attach = (): void => {
      if (props.challenge && container.value) props.challenge.attach(container.value);
    };
    onMounted(attach);
    watch(() => props.challenge, attach, { flush: 'post' });
    return () => (props.challenge ? h('div', { ref: container }) : null);
  },
});
