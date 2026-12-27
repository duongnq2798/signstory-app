'use client';
import { BookScreen } from '@/components/BookScreen';
import { SampleLabel } from '@/components/SampleLabel';
import { NextStep } from '@/components/StepBar';
import { stepsOf } from '@/lib/book/steps';
import { ReviewList } from './ReviewList';

export default function ReviewScreen() {
  return (
    <BookScreen here="review" title="Teacher review" lead={({ book }) => (book.sample ? 'Now you play the teacher. You are checking the English, not the signing.' : 'You are checking the English, not the signing.')}
      stageNote={({ book }) => book.sample && <SampleLabel book={book} />}
      next={({ book, pages }) => (pages.length === 0 ? <NextStep bookId={book.id} to="check" /> : (
        <NextStep bookId={book.id} to="write" plain={book.status !== 'approved'} left={stepsOf(book, pages).find((s) => s.id === 'review')?.left} />
      ))}>
      {(c) => <ReviewList {...c} />}
    </BookScreen>
  );
}
