'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLeaveGuard } from '@/components/useLeaveGuard';
import type { BookChange } from './editor';
import { STORE_TIMEOUT_MS, createSaveQueue, type Saves } from './saveQueue';
import type { BookAndPages } from './store';
import { getBookStore, onStoredChange } from './storeClient';
import { withTimeout } from './withTimeout';

export type EditorState =
  | { kind: 'loading' } | { kind: 'missing' } | { kind: 'error' }
  | ({ kind: 'ready'; videoUrl: string | null } & BookAndPages);

const SAVE_ERROR = 'We could not save this change on this device. Please try again.';

/** Loads one book. A change is on the screen at once, and the save queue brings it to the device. What another tab saves is shown, too. */
export function useBookEditor(id: string) {
  const [state, setState] = useState<EditorState>({ kind: 'loading' });
  const [saves, setSaves] = useState<Saves>({ saving: false, failed: false });
  const queue = useRef<ReturnType<typeof createSaveQueue> | null>(null);

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    queue.current = null; // no setState here: the react-hooks lint forbids synchronous setState in an effect
    const load = async () => {
      const store = await getBookStore();
      const book = await store.getBook(id);
      if (!book) return { found: false as const };
      const [pages, video] = await Promise.all([store.getPages(id), store.getVideo(book.videoId)]);
      return { found: true as const, book, pages, video };
    };
    void (async () => {
      try {
        const loaded = await withTimeout(load(), STORE_TIMEOUT_MS, 'Loading the book');
        if (cancelled) return;
        if (!loaded.found) return setState({ kind: 'missing' });
        const { book, pages, video } = loaded;
        url = video ? URL.createObjectURL(video) : null;
        // The queue goes on saving when this screen is gone. Then nothing of it is shown any more.
        queue.current = createSaveQueue({ book, pages }, getBookStore, {
          show: (now) => {
            if (!cancelled) setState((s) => (!now ? { kind: 'missing' } : s.kind === 'ready' ? { ...s, ...now } : s));
          },
          saves: (now) => { if (!cancelled) setSaves(now); },
        });
        setSaves({ saving: false, failed: false });
        setState({ kind: 'ready', book, pages, videoUrl: url });
        void queue.current.refresh(); // for what was saved while this was loading
      } catch {
        if (!cancelled) setState({ kind: 'error' });
      }
    })();
    const stopListening = onStoredChange((changed) => {
      if (!cancelled && (changed === id || changed === null)) void queue.current?.refresh();
    });
    return () => { cancelled = true; stopListening(); if (url) URL.revokeObjectURL(url); };
  }, [id]);

  const change = useCallback((c: BookChange, seen?: BookAndPages) => queue.current?.change(c, seen) ?? null, []);
  /** The book as it is stored now, also when another tab has changed it a moment ago. Null when it is gone. */
  const reread = useCallback(async () => (await queue.current?.reread()) ?? null, []);
  useLeaveGuard(saves.saving || saves.failed); // a reload now would lose the last change
  const retrySave = useCallback(() => void queue.current?.save(), []);

  return { state, change, reread, saving: saves.saving, saveError: saves.failed ? SAVE_ERROR : null, retrySave };
}
