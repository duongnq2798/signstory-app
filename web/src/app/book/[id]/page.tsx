'use client';
import { BookReader } from '@/components/BookReader';
import { BookScreen } from '@/components/BookScreen';
import { ClipStage, StageLayout } from '@/components/ClipStage';
import { NextStep } from '@/components/StepBar';
import { Sheet } from '@/components/look/Sheet';
import { emptyReason } from '@/lib/book/checking';
import { nextStep, stepsOf } from '@/lib/book/steps';
import type { Book } from '@/lib/book/types';
import { MODELS } from '@/lib/config';
import { storyVideoLabel } from '@/lib/sample';
import { toSharedBook } from '@/lib/share/sharedBook';

/** Why the book has no sentence yet. */
function emptyCopy(book: Book): string {
  const { live, models, noAi } = book;
  if (noAi) return emptyReason(book);
  if (models.final !== MODELS.batch) {
    if (live === 'not_started') return 'Live translation did not start, so this story has no English yet. Your video is saved.';
    if (live === 'partial') return 'Live translation did not finish, so this story has no English yet. Your video is saved.';
  }
  return "We didn't catch any sentences in this recording. Your video is saved.";
}

/** The student's own book, to read. The step that comes next stands under it. */
export default function BookPage() {
  return (
    <BookScreen here="read" stage="none" next={({ book, pages }) => {
      const to = nextStep(book, pages);
      return to && <NextStep bookId={book.id} to={to} left={stepsOf(book, pages).find((s) => s.id === to)?.left} />;
    }}>
      {({ book, pages, videoUrl, player }) => (pages.length === 0 ? (
        <StageLayout stage={<ClipStage player={player} src={videoUrl} label={storyVideoLabel(book)} />}>
          <Sheet><p className="text-lg">{emptyCopy(book)}</p></Sheet>
        </StageLayout>
      ) : (
        <BookReader book={toSharedBook(book, pages)} videoUrl={videoUrl} mode="own" checked={(i) => pages[i].approved} />
      ))}
    </BookScreen>
  );
}
