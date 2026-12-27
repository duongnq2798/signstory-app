'use client';
import { useEffect, useState } from 'react';
import { clockText, lastSeconds, remainingMs } from '@/lib/session/storyClock';

const TICK_MS = 250;

/** Time left to sign. It stands still until the story starts. Times are performance.now(). `large`: nothing else stands on the sheet. */
export function StoryClock({ storyStartAt, recordingStartAt, large = false }: { storyStartAt: number | null; recordingStartAt: number; large?: boolean }) {
  const [now, setNow] = useState(recordingStartAt);
  const [announced, setAnnounced] = useState('');
  useEffect(() => {
    if (storyStartAt === null) return;
    const timer = setInterval(() => {
      const at = performance.now();
      setNow(at);
      setAnnounced((said) => said || lastSeconds(remainingMs({ now: at, storyStartAt, recordingStartAt })));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [storyStartAt, recordingStartAt]);
  // Until the first tick, `now` is older than the start of the story.
  const left = remainingMs({ now: Math.max(now, storyStartAt ?? now), storyStartAt, recordingStartAt });
  return (
    <div className={large ? '' : 'ml-auto shrink-0'}>
      <p className={`font-semibold tabular-nums ${large ? 'text-4xl/tight sm:text-5xl/tight' : 'text-xl'}`}>{clockText(left)}</p>
      {/* A ticking live region would never stop talking, so only the last seconds are announced, once. */}
      <p role="status" className="sr-only">{storyStartAt === null ? '' : announced}</p>
    </div>
  );
}
