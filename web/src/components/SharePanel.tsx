'use client';
import { useEffect, useRef, useState } from 'react';
import type { BookContext } from './BookScreen';
import { useUploadProgress } from '@/lib/batch/useUploadProgress';
import { ordinaryMp4 } from '@/lib/share/ordinaryMp4';
import { endLostLinks } from '@/lib/share/heldLinks';
import { SHARE_ERROR_COPY, ShareError, revoke, share, takeBackLink } from '@/lib/share/shareClient';
import { shareState, type ShareState } from '@/lib/share/shareState';
import { ShareLink } from './ShareLink';
import { ShareTicks } from './ShareTicks';
import { NextStep } from './StepBar';
import { UploadProgress } from './UploadProgress';
import { Sheet } from './look/Sheet';
import { Notice } from './ui/Notice';

/** How often to look for a link that could not be taken back yet. It asks nothing while there is none. */
const LEFTOVERS_MS = 30_000;

const CHANGED_ELSEWHERE = 'This book has changed in another window. Look at it again, then share it.';
const errorCopy = (e: unknown) => (e instanceof ShareError ? e.message : SHARE_ERROR_COPY.network);

/** The sheet beside the preview: why this book cannot be shared yet, or the ticks, or the link. */
export function SharePanel({ state: latest, book, pages, videoUrl, change, reread }: Pick<BookContext, 'book' | 'pages' | 'videoUrl' | 'change' | 'reread'> & { state: ShareState }) {
  const [busy, setBusy] = useState<{ what: 'share' | 'stop'; seen: ShareState } | null>(null);
  const uploading = busy?.what === 'share';
  const state = uploading ? busy.seen : latest; // while the video goes up, no other window takes this sheet away
  const [error, setError] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  const left = useRef(false);
  const running = useRef(false);
  const upload = useRef<AbortController | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const { progress, onProgress } = useUploadProgress(uploading);

  useEffect(() => {
    left.current = false;
    return () => { left.current = true; upload.current?.abort(); };
  }, []);
  useEffect(() => {
    const look = () => void endLostLinks();
    look();
    const timer = setInterval(look, LEFTOVERS_MS);
    window.addEventListener('online', look);
    return () => { clearInterval(timer); window.removeEventListener('online', look); };
  }, []);

  // The button that was pressed is gone. What came in its place takes the focus, unless the person is busy in the preview by now.
  const { kind } = state;
  const was = useRef({ kind, busy });
  useEffect(() => {
    const replaced = was.current.kind !== kind || (was.current.busy !== busy && kind !== 'live');
    was.current = { kind, busy };
    const at = document.activeElement;
    if (replaced && (!at || at === document.body)) sheet.current?.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: kind !== 'live' });
  }, [kind, busy]);

  async function run(what: 'share' | 'stop', work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy({ what, seen: state });
    setError(null);
    setStopped(false);
    try {
      await work();
    } catch (e) {
      if (!left.current) setError(errorCopy(e));
    } finally {
      running.current = false;
      if (!left.current) setBusy(null);
    }
  }

  const start = () => run('share', async () => {
    const quit = new AbortController();
    upload.current = quit;
    // The ticks are for the book on the screen. Nothing else goes online, and nothing whose approval was taken back in another window.
    const now = await reread();
    if (!now) return;
    const ready = shareState(now.book, now.pages);
    if (ready.kind !== 'ready') return;
    if (JSON.stringify(ready.shown) !== JSON.stringify(state.shown)) return setError(CHANGED_ELSEWHERE);
    const video = await ordinaryMp4(await (await fetch(videoUrl!)).blob());
    const info = await share({ ...now, video }, { signal: quit.signal, onProgress });
    change({ type: 'share', share: info }); // at once: only the book knows how to stop the link
    const then = await reread();
    if (then?.book.share?.id !== info.id) await takeBackLink(info); // the book is gone, or it was shared in another window
    else await endLostLinks(); // the saved book holds it now, so it is not a lost one
  });
  const stop = () => run('stop', async () => {
    if (state.kind !== 'live') return;
    const now = await reread();
    if (now?.book.share?.id !== state.share.id) return; // another window was faster, and the sheet shows it
    await revoke(state.share.id, state.share.revokeToken);
    change({ type: 'unshare' }); // also when somebody has left: the link is gone, and the book must not say that it works
    if (!left.current) setStopped(true);
  });

  return (
    <Sheet ref={sheet} role="region" aria-label="Share with family" className="share-sheet space-y-3">
      {stopped && kind !== 'live' && (
        <Notice role="status" tone="good" tabIndex={-1} data-focus>The link stops working now. The video file can take a little longer to disappear.</Notice>
      )}
      {state.kind === 'live' ? <ShareLink key={state.share.id} state={state} busy={busy !== null} onStop={stop} />
        : state.kind === 'empty' ? <><p className="text-lg/snug">This book has no pages yet.</p><NextStep bookId={book.id} to="check" /></>
        : state.kind === 'unapproved' ? <Unapproved bookId={book.id} left={pages.filter((p) => !p.approved).length} />
        : !videoUrl ? <p className="text-lg/snug">The video is not on this device, so this book cannot be shared from here.</p>
        : <ShareTicks key={`${state.endedAt} ${JSON.stringify(state.shown)}`} book={state.shown} endedAt={stopped ? undefined : state.endedAt} onShare={start}
            uploading={uploading && <UploadProgress what="book" {...progress} onCancel={() => upload.current?.abort()} />} />}
      {error && <p role="alert" className="font-semibold text-problem">{error}</p>}
    </Sheet>
  );
}

function Unapproved({ bookId, left }: { bookId: string; left: number }) {
  return (
    <>
      <p className="text-lg/snug font-semibold">{left === 1 ? '1 page is not approved yet.' : `${left} pages are not approved yet.`}</p>
      <p>A teacher approves every page. Then you can share the book.</p>
      <NextStep bookId={bookId} to="review" />
    </>
  );
}
