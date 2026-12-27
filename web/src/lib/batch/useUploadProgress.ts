'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { firstStep, stepOf, type Bytes, type Step } from './progress';

/** Often enough for a number, and it also finds out when nothing moves any more. */
const LOOK_MS = 250;

/** `onProgress` is for `translateFile` or `share`, `progress` for UploadProgress. `active` while the upload runs; each upload starts anew. */
export function useUploadProgress(active: boolean) {
  const bytes = useRef<Bytes | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const onProgress = useCallback((p: Bytes) => { bytes.current = p; }, []);

  useEffect(() => {
    if (!active) return;
    bytes.current = null; // the SDK tells the end of an upload a moment late, so one may still have come after it
    const look = () => setStep((last) => stepOf(bytes.current, performance.now(), last ?? firstStep(performance.now())));
    const timer = setInterval(look, LOOK_MS);
    return () => {
      clearInterval(timer);
      setStep(null);
    };
  }, [active]);

  return { progress: { percent: step?.percent ?? null, still: step?.still ?? false }, onProgress };
}
