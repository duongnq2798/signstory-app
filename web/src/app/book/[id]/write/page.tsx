'use client';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { BookScreen } from '@/components/BookScreen';
import { SampleLabel } from '@/components/SampleLabel';
import { NextStep } from '@/components/StepBar';
import { stepsOf } from '@/lib/book/steps';
import type { Page } from '@/lib/book/types';
import { startPage } from '@/lib/book/writing';
import { Pager } from './Pager';
import { WriteOnePage } from './WriteOnePage';

/** The student's turn: one page after the other, in their own words. The page they are on stays in the address. */
export default function WritePage() {
  const [at, setAt] = useState<{ id?: string; index: number; turned: boolean } | null>(null);
  const pathname = usePathname();
  /** A page keeps the student when another tab takes away a page before it. */
  const open = (pages: Page[]) => {
    // When the steps change, this screen is drawn while the browser still has the address of the one before.
    if (!at) return startPage(pages, location.pathname === pathname ? location.hash : '');
    const own = pages.findIndex((p) => p.id === at.id);
    return own >= 0 ? own : Math.max(0, Math.min(at.index, pages.length - 1));
  };
  const go = (pages: Page[], index: number, turned: boolean) => {
    setAt({ id: pages[index]?.id, index, turned });
    history.replaceState(null, '', `#page-${index + 1}`);
  };
  return (
    <BookScreen here="write" title="Write it in your own words" lead={({ book }) => (book.sample ? 'You play the student again. Watch the signing. Then write this page your way.' : 'Watch your signing. Then write this page your way.')}
      stageNote={({ book }) => book.sample && <SampleLabel book={book} />}
      next={({ book, pages }) => (pages.length === 0 ? <NextStep bookId={book.id} to="check" /> : (
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-4">
          {pages.length > 1 && <Pager at={open(pages)} count={pages.length} onGo={(i) => go(pages, i, true)} />}
          <div className="grow"><NextStep bookId={book.id} to="share" plain={!pages.some((p) => p.inkText)} left={stepsOf(book, pages).find((s) => s.id === 'write')?.left} /></div>
        </div>
      ))}>
      {(c) => {
        const index = open(c.pages);
        const page = c.pages[index];
        if (!page) return <p className="bg-surface p-(--in) text-lg">This book has no pages yet. Add the first one on Check.</p>;
        return <WriteOnePage key={page.id} context={c} index={index} page={page} turned={at?.turned ?? false} onOpen={() => { if (!at) go(c.pages, index, false); }} />;
      }}
    </BookScreen>
  );
}
