'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { getBookStore } from '@/lib/book/storeClient';
import { hrefOf } from '@/lib/book/steps';
import { bookOpensByItself } from '@/lib/focusHeading';
import { threadsOf, weaveMs, type Thread } from '@/lib/book/threads';
import { toSharedPage } from '@/lib/share/sharedBook';
import { ClosedBook } from './look/ClosedBook';

const SAVED = 'Your story is saved on this device.';

async function threadsOfBook(id: string): Promise<Thread[]> {
  try {
    return threadsOf((await (await getBookStore()).getPages(id)).map(toSharedPage));
  } catch {
    return []; // plain cloth; the next screen says what is wrong
  }
}

/**
 * The moment when signing becomes a book. While `bookId` is null, it is a closed book in plain cloth. Once the book is saved, the
 * cover weaves itself from the pages that were saved, and then Check opens. Without a network it waits here, because Check would not load.
 */
export function MakingBook({ bookId, status = 'Making your book…' }: { bookId: string | null; status?: string }) {
  const router = useRouter();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [offline, setOffline] = useState(false);
  const words = useRef<HTMLParagraphElement>(null);

  // The button that was pressed is gone, and the focus must not go with it.
  useEffect(() => { if (document.activeElement === document.body) words.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    if (bookId === null) return;
    const check = hrefOf(bookId, 'check');
    const over = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      bookOpensByItself(bookId);
      if (navigator.onLine) { router.push(check); return; }
      setOffline(true);
      window.addEventListener('online', () => router.push(check), { once: true, signal: over.signal });
    };
    if (navigator.onLine) router.prefetch(check);
    void threadsOfBook(bookId).then((woven) => {
      if (over.signal.aborted) return;
      setThreads(woven);
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      timer = setTimeout(open, still ? 0 : weaveMs(woven));
    });
    return () => { over.abort(); clearTimeout(timer); };
  }, [bookId, router]);

  return (
    <div className="flex flex-col items-center gap-3 text-center sm:gap-5">
      <div className="w-[min(10rem,19svh)] sm:w-50"><ClosedBook title="" line={null} threads={threads} weaving={threads.length > 0} /></div>
      <p ref={words} role="status" tabIndex={-1} className="text-xl font-semibold outline-none">{offline ? SAVED : status}</p>
    </div>
  );
}
