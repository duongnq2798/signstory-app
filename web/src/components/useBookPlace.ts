import { useState, useSyncExternalStore } from 'react';
import { hashOf, pageOfHash } from '@/lib/book/reader';

const MOVED = 'signstory:page';
function subscribe(tell: () => void) {
  const events = ['popstate', 'hashchange', MOVED];
  events.forEach((name) => window.addEventListener(name, tell));
  return () => events.forEach((name) => window.removeEventListener(name, tell));
}
function visit(hash: string) {
  if (hash === location.hash) return;
  history.pushState(null, '', hash || location.pathname + location.search);
  window.dispatchEvent(new Event(MOVED));
}

/**
 * Which page is open. It stands in the address, so Back works and a page has a link of its own. Without a page in the address
 * the book is closed, or open at `start` when it `opens` by itself.
 */
export function useBookPlace({ pages, start, opens }: { pages: number; start: number; opens: boolean }) {
  // The server does not see this part of an address: null until the script runs.
  const hash = useSyncExternalStore(subscribe, () => location.hash, () => null);
  const [shut, setShut] = useState(!opens);
  const [moved, setMoved] = useState(false);
  const asked = pageOfHash(hash ?? '', pages);
  return {
    at: asked ?? start,
    open: asked !== null || !shut,
    /** The script runs, and the address alone does not open the book any more. */
    live: hash !== null,
    /** Somebody has opened, turned or closed the book. Before that, it is drawn where the address says, without a movement. */
    moved,
    go: (at: number) => { setMoved(true); visit(hashOf(at, pages)); },
    close: () => { setMoved(true); setShut(true); visit(''); },
  };
}
