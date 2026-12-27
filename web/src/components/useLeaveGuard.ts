'use client';
import { useEffect, useEffectEvent } from 'react';

const askBeforeUnload = (e: Event) => {
  e.preventDefault();
  (e as BeforeUnloadEvent).returnValue = true; // browsers before 2023 look only at this
};

/** Makes the browser ask before the page is closed, reloaded or left. Returns the function that stops it. */
export function guardUnload(page: EventTarget): () => void {
  page.addEventListener('beforeunload', askBeforeUnload);
  return () => page.removeEventListener('beforeunload', askBeforeUnload);
}

/** The listener is there only while something can be lost: one that always stays makes some browsers reload the page on Back. */
export function useLeaveGuard(active: boolean) {
  useEffect(() => { if (active) return guardUnload(window); }, [active]);
}

/**
 * Back to another page of this app unloads nothing, so `beforeunload` stays silent. Holds that step and asks here instead.
 * A browser without the Navigation API goes back without asking.
 */
export function guardBack(navigation: EventTarget | undefined, ask: () => void): () => void {
  const hold = (e: Event) => {
    if (!e.cancelable || (e as Event & { navigationType?: string }).navigationType !== 'traverse') return;
    e.preventDefault();
    ask();
  };
  navigation?.addEventListener('navigate', hold);
  return () => navigation?.removeEventListener('navigate', hold);
}

export function useBackGuard(active: boolean, onBack: () => void) {
  const ask = useEffectEvent(onBack);
  useEffect(() => {
    if (active) return guardBack((window as { navigation?: EventTarget }).navigation, () => ask());
  }, [active]);
}
