import { SAMPLE_BOOK_LABEL } from '@/lib/sample';

/** For every page that shows a book. Nobody should take the sample for the story of a real student. */
export function SampleLabel({ book }: { book: { sample?: true } }) {
  return book.sample ? <p className="font-semibold">{SAMPLE_BOOK_LABEL}</p> : null;
}
