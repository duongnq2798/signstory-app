import { anySignal } from '../anySignal';
import type { Segment } from '../book/types';
import type { BatchDeps } from './batchClient';

export type SecondPhase = 'idle' | 'reading' | 'ready' | 'failed';
type Run = { phase: Exclude<SecondPhase, 'idle'>; stop: AbortController; segments?: Segment[] };

/** One second reading per book. They live here and not in a component, so they go on while the person moves from screen to screen. */
const runs = new Map<string, Run>();
const listeners = new Set<() => void>();

function put(bookId: string, run: Run | null) {
  if (run) runs.set(bookId, run);
  else runs.delete(bookId);
  listeners.forEach((listener) => listener());
}

async function read(video: () => Promise<Blob>, deps: BatchDeps): Promise<Segment[]> {
  const file = await video();
  // Loaded only here: the shelf drops readings through this module, and it needs none of the code for uploads.
  const { translateFile } = await import('./batchClient');
  return translateFile(file, deps);
}

/** Does nothing while one is running for this book, or while a result waits to be taken. */
export function startSecondReading(bookId: string, video: () => Promise<Blob>, deps: BatchDeps = {}): void {
  const phase = secondPhase(bookId);
  if (phase === 'reading' || phase === 'ready') return;
  const run: Run = { phase: 'reading', stop: new AbortController() };
  /** A run that was dropped has no end. */
  const end = (how: Partial<Run>) => { if (runs.get(bookId) === run) put(bookId, { ...run, ...how }); };
  put(bookId, run);
  read(video, { ...deps, signal: anySignal(deps.signal, run.stop.signal) })
    .then((segments) => end({ phase: 'ready', segments }), () => end({ phase: 'failed' }));
}

export const secondPhase = (bookId: string): SecondPhase => runs.get(bookId)?.phase ?? 'idle';

/** The result, once. */
export function takeSecondReading(bookId: string): Segment[] | null {
  const segments = runs.get(bookId)?.segments ?? null;
  if (segments) put(bookId, null);
  return segments;
}

/** For a book that was deleted, or is being translated as a whole. */
export function dropSecondReading(bookId: string): void {
  const run = runs.get(bookId);
  if (!run) return;
  run.stop.abort();
  put(bookId, null);
}

export function onSecondReading(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
