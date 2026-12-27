'use client';
import { SAMPLE_LABEL, SAMPLE_PAGES, SAMPLE_RUN, sampleBook } from '@/lib/sampleBook';
import { useVisitorLine } from '@/lib/visitorLine';
import { BookReader, type SampleParts } from './BookReader';
import { DraftLabel, HowMade } from './SampleWords';

const PARTS: SampleParts = {
  still: (page) => (SAMPLE_PAGES[page] ?? SAMPLE_PAGES[0]).still,
  label: (page, kind) => {
    if (kind === 'ink') return page === 0 ? SAMPLE_LABEL.yours : SAMPLE_LABEL.ours;
    return SAMPLE_PAGES[page].task === 'changed' ? SAMPLE_LABEL.changed : <DraftLabel />;
  },
  how: <HowMade />,
};

/** The sample book as a family gets it, with the visitor's own sentence. */
export function SampleFamily() {
  const book = sampleBook(SAMPLE_PAGES, useVisitorLine());
  return (
    <>
      <h1 className="sr-only">{book.title}</h1>
      <BookReader book={book} videoUrl={SAMPLE_RUN.video.src} mode="family" sample={PARTS} />
    </>
  );
}
