'use client';
import { useId, useSyncExternalStore, type ReactNode } from 'react';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';

const WORDS = {
  camera: { empty: 'The AI draft appears here while you sign.', frozen: 'Keep signing. The rest of the English comes after you stop.' },
  sample: { empty: 'The AI draft appears here while the sample plays.', frozen: 'The rest of the English comes after the sample ends.' },
};
const HIDDEN = 'The English is hidden. You will see it after you stop.';

const KEY = 'signstory-hide-english';
let hidden: boolean | null = null;
const listeners = new Set<() => void>();
function isHidden(): boolean {
  if (hidden === null) {
    try { hidden = sessionStorage.getItem(KEY) === '1'; } catch { hidden = false; }
  }
  return hidden;
}
/** Remembered while the tab is open. */
function setHidden(on: boolean) {
  hidden = on;
  try { sessionStorage.setItem(KEY, on ? '1' : '0'); } catch { /* blocked storage: it holds until the page is loaded again */ }
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const useHidden = () => useSyncExternalStore(subscribe, isHidden, () => false);

/** For whoever signs better without English in view. */
export function EnglishSwitch() {
  const hide = useHidden();
  return <Button kind="quiet" onClick={() => setHidden(!hide)} className="-mx-2 self-start">{hide ? 'Show the English' : 'Hide the English while I sign'}</Button>;
}

const LOOSE = 'pencil-loose w-fit max-w-full wrap-anywhere';

/**
 * The newest two sentences of the draft, in loose pencil. The box takes the room that is there and never changes its height, so nothing
 * moves while a person signs. Text that does not fit goes out at the top, because the newest words are the last ones.
 */
export function CaptionStrip({ lines, frozen, sample = false, clock }: { lines: string[]; frozen: boolean; sample?: boolean; clock?: ReactNode }) {
  const id = useId();
  const hide = useHidden() && !sample;
  const words = sample ? WORDS.sample : WORDS.camera;
  const shown = lines.slice(-2);
  return (
    <section aria-labelledby={id} className="flex min-h-0 flex-col gap-2 beside:flex-1">
      <div className="flex items-center justify-between gap-4">
        <h2 id={id} className="flex items-center gap-1.5 text-base font-semibold text-soft"><Icon name="pencil" className="size-4" />AI draft, still changing</h2>
        {clock}
      </div>
      <div data-draft className="flex h-29 flex-col justify-end overflow-hidden beside:h-auto beside:min-h-29 beside:flex-1 beside:basis-0">
        <div className="min-h-full shrink-0 space-y-1.5">
          {hide ? <p className="text-lg text-soft">{HIDDEN}</p> : (
            <>
              {shown.map((line, i) => <p key={i} className={`${LOOSE} ${i < shown.length - 1 || frozen ? 'bg-none!' : ''}`}>{line}</p>)}
              {frozen && <p className="text-lg font-semibold">{words.frozen}</p>}
              {!frozen && lines.length === 0 && <p className="text-lg text-soft">{words.empty}</p>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
