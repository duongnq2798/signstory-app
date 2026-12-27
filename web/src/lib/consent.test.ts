import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The session storage of one browser tab. */
function tabStorage() {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => { kept.set(key, value); },
    removeItem: (key: string) => { kept.delete(key); },
  };
}

/** Loads the module like a page that was just opened or reloaded: what it held in memory is gone. */
async function openPage() {
  vi.resetModules();
  return import('./consent');
}

const HEADER = { 'x-signstory-consent': '2024-04-09' };
let storage: ReturnType<typeof tabStorage>;
beforeEach(() => {
  storage = tabStorage();
  vi.stubGlobal('sessionStorage', storage);
});
afterEach(() => vi.unstubAllGlobals());

describe('consent', () => {
  it('is there once it is given, and outlives a reload of the tab', async () => {
    const page = await openPage();
    expect(page.hasConsent('self')).toBe(false);
    page.giveConsent('self');
    expect(page.hasConsent('self')).toBe(true);
    expect([...storage.kept]).toEqual([['signstory-consent-self', '2024-04-09']]);
    expect((await openPage()).hasConsent('self')).toBe(true);
  });

  it('for yourself does not speak for the person in a video, and the other way round', async () => {
    const page = await openPage();
    page.giveConsent('self');
    expect(page.hasConsent('video')).toBe(false);
    page.withdrawConsent();
    page.giveConsent('video');
    expect(page.hasConsent('self')).toBe(false);
    expect([...storage.kept.keys()]).toEqual(['signstory-consent-video']);
  });

  it('for the sample opens the live service, and never the camera or an upload', async () => {
    const page = await openPage();
    page.giveConsent('sample');
    expect(page.consentHeaders()).toEqual(HEADER);
    expect([page.hasConsent('sample'), page.hasConsent('self'), page.hasConsent('video')]).toEqual([true, false, false]);
  });

  it('is withdrawn for all at once', async () => {
    const page = await openPage();
    page.giveConsent('self');
    page.giveConsent('video');
    page.giveConsent('sample');
    page.withdrawConsent();
    expect([page.hasConsent('self'), page.hasConsent('video'), page.hasConsent('sample')]).toEqual([false, false, false]);
    expect(storage.kept.size).toBe(0);
  });

  it('to another version of the documents counts as none', async () => {
    storage.kept.set('signstory-consent-self', '2023-01-01');
    const page = await openPage();
    expect(page.hasConsent('self')).toBe(false);
    expect(page.consentHeaders()).toEqual({});
  });

  it('is told to the server once either one is given, and only then', async () => {
    const page = await openPage();
    expect(page.consentHeaders()).toEqual({});
    page.giveConsent('video');
    expect(page.consentHeaders()).toEqual(HEADER);
    page.withdrawConsent();
    expect(page.consentHeaders()).toEqual({});
    page.giveConsent('self');
    expect(page.consentHeaders()).toEqual(HEADER);
  });
});

it('useConsent does not know the answer yet in the server HTML, even if there is one', async () => {
  const page = await openPage();
  page.giveConsent('self');
  const Answer = () => String(page.useConsent('self'));
  expect(renderToStaticMarkup(createElement(Answer))).toBe('null');
});

describe('consent in a browser that blocks storage', () => {
  const blocked = () => { throw new DOMException('MOCKED', 'SecurityError'); };

  it.each([
    ['cannot be reached', () => Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get: blocked })],
    ['throws on every use', () => vi.stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked, removeItem: blocked })],
    ['can be read but takes nothing', () => vi.stubGlobal('sessionStorage', { ...storage, setItem: blocked, removeItem: blocked })],
  ])('holds for this page view when the storage %s', async (_name, block) => {
    block();
    const page = await openPage();
    expect(page.hasConsent('self')).toBe(false);
    page.giveConsent('self');
    expect(page.hasConsent('self')).toBe(true); // asked once, not again and again
    expect(page.hasConsent('video')).toBe(false);
    expect(page.consentHeaders()).toEqual(HEADER);
    page.withdrawConsent();
    expect(page.hasConsent('self')).toBe(false);
    page.giveConsent('self');
    expect((await openPage()).hasConsent('self')).toBe(false);
  });

  it('can still be withdrawn when the storage no longer lets go of it', async () => {
    const page = await openPage();
    page.giveConsent('self');
    vi.stubGlobal('sessionStorage', { ...storage, removeItem: blocked });
    page.withdrawConsent();
    expect(page.hasConsent('self')).toBe(false);
    expect(page.consentHeaders()).toEqual({});
  });
});
