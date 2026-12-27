'use client';
import { BookScreen } from '@/components/BookScreen';
import { SecondReadingNote } from '@/components/SecondReadingNote';
import { NextStep } from '@/components/StepBar';
import { stepsOf } from '@/lib/book/steps';
import { CheckList } from './CheckList';
import { SampleLead } from './SampleStory';
import { PlayStory, StoryLinks } from './StoryLinks';

export default function CheckScreen() {
  return (
    <BookScreen here="check" title="Check your story"
      lead={({ book }) => (book.sample ? <SampleLead live={book.source === 'live'} /> : book.noAi ? 'You write the English yourself, or keep a page in ASL only.' : 'Play each page. Did the AI get it right? You decide.')}
      note={({ book, pages, second, player, videoUrl }) => (
        <>
          <div className="basis-full empty:hidden max-sm:hidden"><SecondReadingNote book={book} pages={pages} phase={second} /></div>
          {videoUrl && <PlayStory book={book} player={player} className="absolute top-1.5 right-0 -mr-2 max-[22rem]:static max-[22rem]:-ml-2 sm:hidden" />}
        </>
      )}
      stageNote={({ book, player }) => <StoryLinks book={book} player={player} />}
      next={({ book, pages }) => {
        const [check] = stepsOf(book, pages);
        return (
          <NextStep bookId={book.id} to="review" plain={!check.done}
            left={check.done ? 'Now a teacher checks the English, on this device.' : check.left} />
        );
      }}>
      {(c) => <CheckList {...c} />}
    </BookScreen>
  );
}
