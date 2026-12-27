'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { coverLine } from '@/lib/book/line';
import { NEXT_LABEL, hrefOf, nextStep } from '@/lib/book/steps';
import { getBookStore } from '@/lib/book/storeClient';
import { threadsOf } from '@/lib/book/threads';
import type { Book, Page } from '@/lib/book/types';
import { deleteEverything } from '@/lib/deleteEverything';
import { SAMPLE_BOOK_LABEL } from '@/lib/sample';
import { endLostLinks } from '@/lib/share/heldLinks';
import { revoke } from '@/lib/share/shareClient';
import { formatShareDate } from '@/lib/share/shareDate';
import { toSharedBook } from '@/lib/share/sharedBook';
import { forgetVisitor } from '@/lib/visitorLine';
import { DeleteEverything } from './DeleteEverything';
import { ClosedBook } from './look/ClosedBook';
import { MakersLabel } from './look/MakersLabel';
import { ButtonLink } from './ui/Button';
import { Notice } from './ui/Notice';

export type Shelved = { book: Book; pages: Page[] };

async function load(): Promise<Shelved[]> {
  const store = await getBookStore();
  return Promise.all((await store.listBooks()).map(async (book) => ({ book, pages: await store.getPages(book.id) })));
}

/** One story as a closed book, and under it what is true about it. */
export function ShelfBook({ book, pages, now }: Shelved & { now: number }) {
  const shared = toSharedBook(book, pages);
  const line = coverLine(shared);
  const next = nextStep(book, pages) ?? 'read';
  const lines = [book.sample ? SAMPLE_BOOK_LABEL : line, book.share && book.share.expiresAt > now && `Link works until ${formatShareDate(book.share.expiresAt)}.`].filter((l) => !!l) as string[];
  return (
    <li>
      <Link href={hrefOf(book.id, 'read')} aria-label={book.title} className="shelf-book">
        <ClosedBook title={book.title} line={line} threads={threadsOf(shared.pages)} />
      </Link>
      <div className="shelf-label">
        <MakersLabel title={book.title} lines={lines}>
          <ButtonLink kind="quiet" href={hrefOf(book.id, next)} aria-label={`${NEXT_LABEL[next]}: ${book.title}`} className="-ml-2 text-left! justify-start!">{NEXT_LABEL[next]}</ButtonLink>
        </MakersLabel>
      </div>
    </li>
  );
}

/** The stories in this browser, on a long board. */
export function Shelf() {
  const [shelf, setShelf] = useState<{ books: Shelved[]; now: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let gone = false;
    void endLostLinks();
    load().then((books) => { if (!gone) setShelf({ books, now: Date.now() }); }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, []);

  const remove = async () => {
    const kept = await deleteEverything({ store: await getBookStore(), stop: revoke, now: Date.now() });
    await endLostLinks({ all: true });
    forgetVisitor();
    if (kept.length === 0) heading.current?.focus();
    setShelf({ books: await load(), now: Date.now() });
    return kept;
  };

  const books = shelf?.books ?? [];
  return (
    <section id="books" aria-labelledby="books-title" className="wide shelf">
      <h2 ref={heading} id="books-title" tabIndex={-1} className="text-[1.75rem]">Your books on this device</h2>
      {failed ? <Notice tone="problem" role="alert" className="mt-5 max-w-2xl">We could not open your saved books on this device.</Notice> : (
        <ul>
          {books.map((b) => <ShelfBook key={b.book.id} {...b} now={shelf!.now} />)}
          {books.length === 0 && (
            <li>
              <div className="shelf-book"><p className="shelf-place">{shelf && 'No stories on this device yet.'}</p></div>
            </li>
          )}
        </ul>
      )}
      {books.length > 0 && <DeleteEverything run={remove} />}
    </section>
  );
}
