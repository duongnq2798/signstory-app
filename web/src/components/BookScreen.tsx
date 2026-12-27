'use client';
import { useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import type { SecondPhase } from '@/lib/batch/secondReading';
import { nameOf, type Names } from '@/lib/book/names';
import type { StepId } from '@/lib/book/steps';
import type { Book, Page } from '@/lib/book/types';
import type { useBookEditor } from '@/lib/book/useBookEditor';
import { signedFrom } from '@/lib/capture/recordedMp4';
import { BookFrame, useFramedBook } from './BookFrame';
import { ClipStage, StageLayout } from './ClipStage';
import { useClipPlayer, useStageFollowsPages, type ClipPlayer } from './useClipPlayer';
import { useSecondReading } from './useSecondReading';

export type BookContext = {
  book: Book; pages: Page[]; videoUrl: string | null;
  change: ReturnType<typeof useBookEditor>['change'];
  reread: ReturnType<typeof useBookEditor>['reread'];
  player: ClipPlayer;
  who: Names;
  /** Does IRIS 5 read this story a second time right now? */
  second: SecondPhase;
  /** Everything that was changed is stored on this device. */
  saved: boolean;
};

type Props = {
  here: StepId | 'read';
  /** The name of the screen. Without one, the title of the book is the heading. */
  title?: string;
  lead?: string | ((c: BookContext) => ReactNode);
  /** Under the lead, or placed in the corner of the heading. */
  note?: (c: BookContext) => ReactNode;
  /** `none` for a screen that brings its own picture. */
  stage?: 'clip' | 'none';
  /** One line under the picture. */
  stageNote?: (c: BookContext) => ReactNode;
  /** The way on, under the picture and the words, at the right. */
  next?: (c: BookContext) => ReactNode;
  children: (c: BookContext) => ReactNode;
};

/** One screen of a book, in the frame that the layout keeps around all of them. Without that, as in a test, it brings its own. */
export function BookScreen(props: Props) {
  const { id } = useParams<{ id: string }>();
  return useFramedBook() ? <Sheet {...props} /> : <BookFrame id={id} here={props.here}><Sheet {...props} /></BookFrame>;
}

/** What changes from step to step: the heading, the picture, the words and the way on. */
function Sheet({ title, lead, note, stage = 'clip', stageNote, next, children }: Props) {
  const { book, pages, videoUrl, change, reread, saving, saveError } = useFramedBook()!;
  const player = useClipPlayer();
  useStageFollowsPages(player, pages, signedFrom(book));
  const second = useSecondReading({ book, videoUrl, change });
  const context: BookContext = { book, pages, videoUrl, change, reread, player, who: nameOf(book), second, saved: !saving && !saveError };
  const words = children(context);
  const underClip = stageNote?.(context);

  return (
    <>
      <header className="relative mt-0 flex flex-wrap items-baseline gap-x-5 gap-y-1 pt-3.5 pb-3">
        <h1 className={`wrap-anywhere ${title ? '' : 'font-book'}`}>{title ?? book.title}</h1>
        {lead && <p className="text-[1.0625rem]/snug max-sm:text-[0.9375rem]">{typeof lead === 'string' ? lead : lead(context)}</p>}
        {note?.(context)}
      </header>
      {stage === 'none' ? <div className="mt-0 min-w-0 space-y-5">{words}</div> : (
        <StageLayout stage={<ClipStage player={player} src={videoUrl} label="The signed story">{underClip}</ClipStage>}>
          {words}
        </StageLayout>
      )}
      {/* On a wide window the note hangs into this row, at the left. */}
      {next ? <div data-next className={`mt-0 py-3 ${underClip ? 'beside:pl-[50%]' : ''}`}>{next(context)}</div> : <div className={`mt-0 h-5 ${underClip ? 'beside:h-14' : ''}`} />}
    </>
  );
}
