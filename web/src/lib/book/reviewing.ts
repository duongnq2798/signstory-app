import { studentCheck } from './check';
import type { Page, StudentAnswer } from './types';

/** The first page from here on that is not approved, and then the ones before it. -1 when none is left. */
export function nextToApprove(pages: Page[], from = 0): number {
  const later = pages.findIndex((p, i) => i >= from && !p.approved);
  return later === -1 ? pages.findIndex((p) => !p.approved) : later;
}

/** The pages with this answer that still wait for the teacher. */
export const waitingWith = (pages: Page[], answer: StudentAnswer): number[] =>
  pages.flatMap((p, i) => (!p.approved && !p.aslOnly && studentCheck(p) === answer ? [i] : []));
