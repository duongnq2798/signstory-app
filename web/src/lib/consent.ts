import { useSyncExternalStore } from 'react';
import { CONSENT_HEADER, CONSENT_VERSION } from './consentTerms';

export * from './consentTerms';

/** The person at this camera, the person in an uploaded video, or somebody who only plays the sample. None of them speaks for another. */
export type ConsentFor = 'self' | 'video' | 'sample';
const EVERYBODY: ConsentFor[] = ['self', 'video', 'sample'];

const storageKey = (who: ConsentFor) => `signstory-consent-${who}`;

/** The answers given in this page view. Storage carries them over a reload, in browsers that allow it. */
const answers = new Map<ConsentFor, boolean>();
const listeners = new Set<() => void>();

function answer(who: ConsentFor, agreed: boolean) {
  answers.set(who, agreed);
  try {
    if (agreed) sessionStorage.setItem(storageKey(who), CONSENT_VERSION);
    else sessionStorage.removeItem(storageKey(who));
  } catch {
    // Blocked storage: the answer holds until the page is reloaded.
  }
  listeners.forEach((listener) => listener());
}

export function giveConsent(who: ConsentFor): void {
  answer(who, true);
}

/** Takes back all of them, so the question comes up again wherever it is needed. */
export function withdrawConsent(): void {
  EVERYBODY.forEach((who) => answer(who, false));
}

export function hasConsent(who: ConsentFor): boolean {
  const given = answers.get(who);
  if (given !== undefined) return given;
  try {
    return sessionStorage.getItem(storageKey(who)) === CONSENT_VERSION;
  } catch {
    return false;
  }
}

/** For every request that leads to Sign-Speak. The server refuses one without it. */
export function consentHeaders(): Record<string, string> {
  return EVERYBODY.some(hasConsent) ? { [CONSENT_HEADER]: CONSENT_VERSION } : {};
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** null on the server and in the first client render: the browser has not been asked yet. */
export function useConsent(who: ConsentFor): boolean | null {
  return useSyncExternalStore(subscribe, () => hasConsent(who), () => null);
}
