'use client';
import { useLayoutEffect, useRef } from 'react';
import { Button } from './ui/Button';

const WORDS = { video: 'Uploading your video.', book: 'Uploading the book for your family.' } as const;
const STILL = 'Your connection is slow. The upload is still trying. Your video is safe on this device.';

/** A line of thread with square ends. High contrast mode takes backgrounds away, so there it uses the colours of that mode. */
const THREAD = `block h-1.5 w-full appearance-none indeterminate:opacity-0 overflow-hidden border-0 bg-ink/15 text-ink
  [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-ink [&::-moz-progress-bar]:bg-ink
  forced-colors:h-2 forced-colors:border forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:forced-color-adjust-none
  forced-colors:[&::-webkit-progress-value]:bg-[CanvasText] forced-colors:[&::-moz-progress-bar]:bg-[CanvasText]`;

type Props = {
  what: keyof typeof WORDS;
  /** Null when this connection cannot count. Then the words stand alone: an empty line would say that nothing has moved. */
  percent: number | null;
  still: boolean;
  /** With it there is a button "Cancel", and the focus comes here if the button that started this is gone. */
  onCancel?: () => void;
};

/** How far an upload is. Give it the `progress` of `useUploadProgress`. A screen reader hears the start and "slow", not every number. */
export function UploadProgress({ what, percent, still, onCancel }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const takesFocus = !!onCancel;
  useLayoutEffect(() => {
    const at = document.activeElement;
    if (takesFocus && (!at || at === document.body || at.matches(':disabled'))) box.current?.focus();
  }, [takesFocus]);

  return (
    <div ref={box} role="group" aria-label={WORDS[what]} tabIndex={takesFocus ? -1 : undefined} className="space-y-3">
      <div className="space-y-2">
        {/* The longest words keep their place, so the line never moves. */}
        <div className="grid items-end">
          <p aria-hidden className="invisible col-start-1 row-start-1">{STILL}</p>
          <p className="col-start-1 row-start-1">
            <span role="status">{still ? STILL : WORDS[what]}</span>
            {!still && percent !== null && (
              <span className="whitespace-nowrap"> <span className="inline-block w-[2ch] text-right tabular-nums">{percent}</span> of 100 percent.</span>
            )}
          </p>
        </div>
        <progress aria-label={WORDS[what]} max={100} value={percent ?? undefined} className={THREAD} />
      </div>
      {onCancel && <Button onClick={onCancel}>Cancel</Button>}
    </div>
  );
}
