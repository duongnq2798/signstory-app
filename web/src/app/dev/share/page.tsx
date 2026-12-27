import { notFound } from 'next/navigation';
import { ClosedBook } from '@/components/look/ClosedBook';
import { coverLine } from '@/lib/book/line';
import { threadsOf } from '@/lib/book/threads';
import { SAMPLE_PAGES, sampleBook } from '@/lib/sampleBook';

/** The picture of a link, 1200x630, for scripts/share-picture-app.mjs: the finished sample book, so every thread is black. `?plain=1` leaves the words out. */
export default async function SharePicture({ searchParams }: { searchParams: Promise<{ plain?: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { plain } = await searchParams;
  const book = sampleBook(SAMPLE_PAGES, null);
  const threads = threadsOf(book.pages).map((thread) => ({ ...thread, voice: 'ink' as const }));
  return (
    <main data-desk="family" className="fixed inset-0 z-10 bg-peach">
      <div className="absolute top-[49px] left-[376px] w-[484px]">
        <ClosedBook title={plain ? '' : book.title} line={plain ? null : coverLine(book)} threads={threads} />
      </div>
    </main>
  );
}
