import { useEffect, useState } from 'react';

const WAIT_MS = 300;

/**
 * False while `open` is new. A double tap on "Delete" must not press "Yes, delete", which has just taken its place,
 * and a double click on "Write it in my book" must not press "Back to pencil". Ask it when the button is pressed:
 * `onClick={() => { if (sure) remove(); }}`. The button never looks switched off.
 */
export function useLateConfirm(open: boolean): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setReady(true), WAIT_MS);
    return () => { clearTimeout(timer); setReady(false); };
  }, [open]);
  return open && ready;
}
