'use client';
import { useRef } from 'react';
import { clipOf, WHOLE_STORY } from '@/lib/clip';
import { coverLine } from '@/lib/book/line';
import { foldsOf } from '@/lib/book/reader';
import { threadsOf } from '@/lib/book/threads';
import { SAMPLE_LABEL, SAMPLE_RUN, SIGNER, sampleBook, type SamplePage } from '@/lib/sampleBook';
import { storyVideoLabel } from '@/lib/sample';
import { useVisitorLine } from '@/lib/visitorLine';
import { ClipStage } from './ClipStage';
import { Cover } from './look/Cover';
import { FoldStrip } from './look/FoldStrip';
import { OpenBook } from './look/OpenBook';
import { ChosenLine, CheckedLine, HowMade, InkLine, WriteLine } from './SampleWords';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
import type { ClipPlayer } from './useClipPlayer';


const wordsOf = (page: SamplePage) => {
  switch (page.task) {
    case 'write': return <WriteLine page={page} />;
    case 'choose': return <ChosenLine page={page} />;
    case 'ink': return <InkLine ink={page.ink ?? page.text} text={page.text} label={SAMPLE_LABEL.ours} />;
    default: return <CheckedLine page={page} />;
  }
};

/** The open book of the first screen: the pages of the saved run, and a last page that says how it was made. */
export function SampleBook({ pages, at, onGo, player }: { pages: SamplePage[]; at: number; onGo: (at: number) => void; player: ClipPlayer }) {
  const mine = useVisitorLine();
  const book = sampleBook(pages, mine);
  const threads = threadsOf(book.pages);
  const last = pages.length;
  const previous = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);

  /** The button that was pressed can go. Then the focus moves to the other one. */
  const step = (to: number) => {
    if (to === 0) next.current?.focus();
    if (to === last) previous.current?.focus();
    onGo(to);
  };

  return (
    <section aria-label="A sample book" id="sample-book" className="sample-book">
      <OpenBook at={at} onGo={onGo}
        cover={<Cover title={book.title} line={coverLine(book)} threads={threads} as="h2" />}
        pages={[...threads.map(({ voice, words }, i) => ({ id: `page-${i + 1}`, voice, words })), { id: 'how', voice: 'asl' as const, words: 0 }]}
        clip={<ClipStage player={player} src={SAMPLE_RUN.video.src} still={(pages[at] ?? pages[0]).still} label={storyVideoLabel(book)} />}
        words={(page) => <>
          <p className="mb-2 text-sm/snug text-soft sm:hidden">{SIGNER}</p>
          {page < last ? <div key={page} className="contents">{wordsOf(pages[page])}</div> : <HowMade />}
        </>} />
      <div className="book-row">
        <p className="sample-signer">{SIGNER}</p>
        <FoldStrip label="Pages of the sample book" at={at} onGo={onGo} folds={foldsOf(book, false)} />
        <div className="flex gap-1">
          <p role="status" className="sr-only">{at < last ? `Page ${at + 1} of ${last}` : 'Last page'}</p>
          <Button ref={previous} kind="quiet" onClick={() => step(at - 1)} className={`no-underline! ${at === 0 ? 'invisible' : ''}`}><Icon name="left" />Previous</Button>
          <Button ref={next} kind="quiet" onClick={() => step(at + 1)} className={`no-underline! ${at === last ? 'invisible' : ''}`}>Next<Icon name="right" /></Button>
        </div>
      </div>
    </section>
  );
}

/** The clip of a page. The last page has the whole story. */
export const sampleClip = (pages: SamplePage[], at: number) => (pages[at] ? clipOf(pages[at], at) : WHOLE_STORY);
