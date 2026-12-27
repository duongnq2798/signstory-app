import { MIN_PAGE_MS } from '../config';
import type { Page } from './types';

export const STEP_MS = 100;

/** Rounded up, so that the picture itself is the first one of the second part. */
export const cutAt = (shownMs: number) => Math.ceil(shownMs);

type Piece = Pick<Page, 'startMs' | 'endMs'>;

/** Why there can be no cut here, in words that say what to do. */
export function cutProblem(p: Piece, atMs: number): string | null {
  if (atMs - p.startMs < MIN_PAGE_MS) return 'That is too early. Play a little more, then cut.';
  return p.endMs - atMs < MIN_PAGE_MS ? 'That is too late. Play the page again and cut earlier.' : null;
}

/** One small step, and never so far that a part gets too short. */
export const moveCut = (p: Piece, atMs: number, steps: number) =>
  Math.min(p.endMs - MIN_PAGE_MS, Math.max(p.startMs + MIN_PAGE_MS, atMs + steps * STEP_MS));
