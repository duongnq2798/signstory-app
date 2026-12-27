import { STILL_AFTER_MS } from '../config';

export type Bytes = { loaded: number; total: number };
/** `percent` is null while there is nothing to count. `loaded` and `since` are the last bytes that moved, and when. */
export type Step = { percent: number | null; still: boolean; loaded: number; since: number };

export const firstStep = (now: number): Step => ({ percent: null, still: false, loaded: 0, since: now });

/** What to say about an upload. The number never goes back, also when a part is sent again, and 100 is for the caller to say. */
export function stepOf(p: Bytes | null, now: number, last: Step): Step {
  const loaded = p?.loaded ?? 0;
  const moved = loaded !== last.loaded;
  const since = moved ? now : last.since;
  const counted = p && loaded > 0 && p.total > 0 ? Math.min(99, Math.floor((loaded / p.total) * 100)) : null;
  const percent = counted === null ? last.percent : Math.max(counted, last.percent ?? 0);
  const still = now - since >= STILL_AFTER_MS;
  return !moved && still === last.still && percent === last.percent ? last : { percent, still, loaded, since };
}
