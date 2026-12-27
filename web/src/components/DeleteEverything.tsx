'use client';
import { useEffect, useRef, useState } from 'react';
import type { Book } from '@/lib/book/types';
import { Button } from './ui/Button';
import { Notice } from './ui/Notice';
import { useLateConfirm } from './ui/useLateConfirm';

type State = 'rest' | 'asking' | 'busy' | 'failed';

/** `run` gives back the books that had to stay, because their family link could not be stopped. */
export function DeleteEverything({ run }: { run: () => Promise<Book[]> }) {
  const [state, setState] = useState<State>('rest');
  const [kept, setKept] = useState<Book[]>([]);
  const open = state === 'asking' || state === 'busy';
  const sure = useLateConfirm(open);
  const keep = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open === wasOpen.current) return;
    wasOpen.current = open;
    (open ? keep : opener).current?.focus();
  }, [open]);

  const remove = async () => {
    if (!sure || state === 'busy') return;
    setState('busy');
    try {
      setKept(await run());
      setState('rest');
    } catch {
      setState('failed');
    }
  };

  if (!open) {
    return (
      <div className="space-y-3">
        {state === 'failed' && <Notice tone="problem" role="alert">We could not delete the books. Please try again.</Notice>}
        {kept.length > 0 && (
          <Notice tone="problem" role="alert">
            <p>We could not stop {kept.length === 1 ? 'this family link, so this book is' : 'these family links, so these books are'} still here: {kept.map((b) => b.title).join(', ')}. Please try again later.</p>
          </Notice>
        )}
        <Button ref={opener} kind="quiet" className="-ml-2" onClick={() => { setKept([]); setState('asking'); }}>Delete everything on this device</Button>
      </div>
    );
  }
  return (
    <Notice tone="warn" role="group" aria-labelledby="delete-question" className="max-w-2xl">
      <p id="delete-question">This deletes all books and videos in this browser and stops all family links. It cannot be undone.</p>
      <div className="flex flex-wrap gap-2">
        <Button kind="plain" onClick={remove} aria-busy={state === 'busy'}>Yes, delete everything</Button>
        <Button ref={keep} kind="plain" disabled={state === 'busy'} onClick={() => setState('rest')}>Keep my books</Button>
      </div>
      {state === 'busy' && <p role="status">Deleting…</p>}
    </Notice>
  );
}
