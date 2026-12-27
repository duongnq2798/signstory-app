'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BATCH_ERROR_COPY, BatchError, translateFile } from './batchClient';
import { useUploadProgress } from './useUploadProgress';
import { checkUploadFile, probeDurationMs } from './checkFile';
import { assemble } from '@/lib/book/assembler';
import { getBookStore } from '@/lib/book/storeClient';
import { titleFromFileName } from '@/lib/book/review';
import { ensureSeekable } from '@/lib/capture/seekable';
import { MODELS } from '@/lib/config';

export type UploadPhase = 'idle' | 'checking' | 'uploading' | 'translating' | 'saving' | 'error';

export const UPLOAD_PHASE_COPY = {
  checking: 'Checking the video…',
  translating: 'Translating… this can take a few minutes.',
  saving: 'Saving your book…',
} as const;

const SAVE_FAILED = 'We could not save this book. Please try again.';

export function useUploadBook() {
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [needsTerms, setNeedsTerms] = useState(false); // the server asked for the consent again
  const [savedId, setSavedId] = useState<string | null>(null);
  const { progress, onProgress } = useUploadProgress(phase === 'uploading');
  const disposed = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const running = useRef(false);

  useEffect(() => {
    disposed.current = false;
    return () => { disposed.current = true; controller.current?.abort(); };
  }, []);

  const cancel = useCallback(() => { controller.current?.abort(); }, []);

  const start = useCallback(async (file: File): Promise<void> => {
    if (running.current) return;
    running.current = true;
    const ac = new AbortController();
    controller.current = ac;
    const set = (fn: () => void) => { if (!disposed.current) fn(); };
    const fail = (message: string) => set(() => { setError(message); setPhase('error'); });
    set(() => { setError(null); setNeedsTerms(false); setSavedId(null); setPhase('checking'); });
    try {
      const check = await checkUploadFile(file, () => probeDurationMs(file));
      if (ac.signal.aborted) throw new BatchError('aborted');
      if (!check.ok) { fail(check.message); return; }
      const { durationMs, mime } = check;
      // Re-type so an empty-type file (for example a .MOV) is not refused by translateFile.
      const typed = new Blob([file], { type: mime });
      const segments = await translateFile(typed, {
        signal: ac.signal,
        onPhase: (p) => set(() => setPhase(p)),
        onProgress,
      });
      if (ac.signal.aborted || disposed.current) return;
      set(() => setPhase('saving'));
      const drafts = assemble(segments, { offsetMs: 0, durationMs });
      const store = await getBookStore();
      const video = await ensureSeekable(typed, mime, durationMs);
      if (disposed.current) return;
      const book = await store.createBook(
        { title: titleFromFileName(file.name, new Date()), source: 'upload', recordingMime: mime, durationMs,
          models: { final: MODELS.batch } },
        drafts, video,
      );
      set(() => setSavedId(book.id));
    } catch (e) {
      if (e instanceof BatchError) {
        set(() => setNeedsTerms(e.code === 'consent_required'));
        fail(BATCH_ERROR_COPY[e.code]);
      }
      else if (ac.signal.aborted) fail(BATCH_ERROR_COPY.aborted);
      else fail(SAVE_FAILED);
    } finally {
      running.current = false;
    }
  }, [onProgress]);

  return { phase, progress, error, needsTerms, savedId, start, cancel };
}
