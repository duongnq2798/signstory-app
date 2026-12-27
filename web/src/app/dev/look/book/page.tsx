import { notFound } from 'next/navigation';
import { BookTrial } from './BookTrial';

/** The open book in every state: /dev/look/book?pages=9&at=4&line=40&cover=no&desk=family&closes=closed */
export default async function Page({ searchParams }: PageProps<'/dev/look/book'>) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { pages, at, line, cover, desk, closes } = await searchParams;
  return (
    <BookTrial start={{
      pages: Number(pages) || 4, at: Number(at) || 0, line: line === '3' || line === '40' ? line : '8', cover: cover !== 'no',
      desk: desk === 'teacher' || desk === 'family' ? desk : 'student', closes: closes === 'open' || closes === 'closed' ? closes : 'never',
    }} />
  );
}
