'use client';
import { useLayoutEffect, useRef } from 'react';
import { CONTROL_LABEL, type Control } from '@/lib/session/controls';
import { Button } from './ui/Button';

/** The first one leads on, so it is the filled one. Cancel never does. */
export function StoryControls({ controls, press, labels = CONTROL_LABEL, leads = true }: {
  controls: Control[]; press: Record<Control, () => void>; labels?: Record<Control, string>;
  /** False when something else on the screen is the next step. */
  leads?: boolean;
}) {
  const row = useRef<HTMLDivElement>(null);
  const hasFocus = useRef(false);

  // When the focused button goes away, its place in the tab order goes with it. Hand the focus to the button that came instead.
  const shown = controls.join();
  useLayoutEffect(() => {
    if (hasFocus.current && !row.current?.contains(document.activeElement)) row.current?.querySelector('button')?.focus();
  }, [shown]);

  // Cancel sits at the end of a row, so it does not move when another button joins it. Two equal choices are stacked.
  const layout = controls.includes('cancel') ? 'flex gap-3' : 'flex flex-col gap-3';
  return (
    <div ref={row} className={layout} onFocus={() => { hasFocus.current = true; }} onBlur={() => { hasFocus.current = false; }}>
      {controls.map((c, i) => (
        <Button key={c} kind={leads && i === 0 && c !== 'cancel' ? 'main' : 'plain'} onClick={press[c]}
          className={`min-h-14! text-lg/tight text-balance ${c === 'cancel' ? 'ml-auto shrink-0' : 'grow'}`}>
          {labels[c]}
        </Button>
      ))}
    </div>
  );
}
