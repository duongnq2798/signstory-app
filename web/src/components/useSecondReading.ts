'use client';
import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';
import { onSecondReading, secondPhase, startSecondReading, takeSecondReading, type SecondPhase } from '@/lib/batch/secondReading';
import type { BookChange } from '@/lib/book/editor';
import type { Book } from '@/lib/book/types';
import { signedFrom } from '@/lib/capture/recordedMp4';
import { hasConsent } from '@/lib/consent';

type Props = { book: Book | null; videoUrl: string | null; change: (c: BookChange) => unknown };

/**
 * Starts the second reading of a book that wants one, and puts it into the book when it is there. The first reading is in the book
 * already, so this never asks, never blocks, and says nothing when it fails. `book` is null until it is loaded.
 */
export function useSecondReading({ book, videoUrl, change }: Props): SecondPhase {
  const id = book?.id ?? '';
  const phase = useSyncExternalStore(onSecondReading, () => secondPhase(id), () => 'idle' as const);
  // As it was when the screen opened. Somebody who agrees on this screen has asked for a translation of the whole video.
  const [agreed] = useState(() => ({ self: hasConsent('self'), sample: hasConsent('sample') }));
  const starts = agreed[book?.sample ? 'sample' : 'self'] && !!book?.wantsSecond && !!videoUrl;

  const start = useEffectEvent(() => {
    if (!book || !videoUrl) return;
    change({ type: 'secondStarted' }); // first, so a reload does not pay twice
    startSecondReading(book.id, async () => new Blob([await (await fetch(videoUrl)).blob()], { type: book.recordingMime }), { fromMs: signedFrom(book) });
  });
  useEffect(() => {
    if (!starts) return;
    const timer = setTimeout(() => start(), 0);
    return () => clearTimeout(timer);
  }, [starts, id]);

  const take = useEffectEvent(() => {
    const segments = takeSecondReading(id);
    if (segments) change({ type: 'secondReading', segments });
  });
  useEffect(() => { if (phase === 'ready') take(); }, [phase, id]);

  return starts || phase === 'ready' ? 'reading' : phase; // what is ready is in the book a moment later
}
