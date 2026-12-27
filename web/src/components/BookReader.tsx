'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TEACHER_LINE, askLine, foldsOf, howLines } from '@/lib/book/reader';
import { coverLine, displayLine, fromAi, type Line } from '@/lib/book/line';
import { threadsOf } from '@/lib/book/threads';
import { clipOf, storyFrom } from '@/lib/clip';
import { SAMPLE_SIGNER, storyVideoLabel } from '@/lib/sample';
import type { SharedBook, SharedPage } from '@/lib/share/sharedBook';
import { ClipRow } from './ClipButton';
import { ClipStage, StageNotice } from './ClipStage';
import { Disclaimer } from './Disclaimer';
import { PageLine } from './PageLine';
import { SharedUntil } from './SharedUntil';
import { Cover } from './look/Cover';
import { FoldStrip } from './look/FoldStrip';
import { OpenBook } from './look/OpenBook';
import { Button, ButtonLink } from './ui/Button';
import { Icon } from './ui/Icon';
import { useBookPlace } from './useBookPlace';
import { useClipPlayer } from './useClipPlayer';

/** A page turns for 320 ms, and nothing may move beside a clip that plays. */
const TURNED_MS = 340;
const TYPING = 'input, textarea, select, [contenteditable]';

/** The checked English under a page in ink, for a reader who wants to compare. */
function CheckedEnglish({ page, checked, label, onPress }: { page: SharedPage; checked: boolean; label?: ReactNode; onPress: () => void }) {
  const [shown, setShown] = useState(false);
  return (
    <div>
      <Button kind="quiet" aria-expanded={shown} onClick={() => { onPress(); setShown(!shown); }} className="-ml-2">
        {shown ? 'Hide the checked English' : 'Show the checked English'}
      </Button>
      {shown && (
        <div className="space-y-2 pt-1">
          <PageLine line={{ kind: 'pencil', text: page.text, by: page.by ?? 'iris' }} checked={checked} size="list" label={label} />
          {fromAi(page) && <Disclaimer />}
        </div>
      )}
    </div>
  );
}

/** What our own sample book says and shows in its places: our team took every part in it. `page` counts from 0. */
export type SampleParts = { still: (page: number) => string; label: (page: number, kind: Line['kind']) => ReactNode; how: ReactNode };

/**
 * A book that somebody reads: the closed book, one page for each sentence, and how it was made. Everyone who reads a book reads it
 * here: the student, the family, whoever looks before it is shared, and a visitor. It needs no server and no stored book.
 * It never plays by itself. `start` and `after` count pages from 0, and `after` stands under the words of a page.
 * `checked` says which pages a teacher has approved. A book can be shared only when all of them are.
 */
export function BookReader({ book, videoUrl, mode, endsAt, start = 0, checked, after, sample }: {
  book: SharedBook;
  videoUrl: string | null;
  mode: 'own' | 'preview' | 'family' | 'sample';
  endsAt?: number;
  start?: number;
  checked?: (page: number) => boolean;
  after?: (page: number) => ReactNode;
  sample?: SampleParts;
}) {
  const total = book.pages.length; // and the number of the last page, which says how the book was made
  const forFamily = mode === 'family' || mode === 'preview';
  const closes = mode !== 'sample';
  const place = useBookPlace({ pages: total, start, opens: !forFamily });
  const { at, open } = place;
  const page: SharedPage | undefined = book.pages[at];
  const isChecked = checked ?? (() => forFamily && !book.sample);
  const allChecked = forFamily && !book.sample && book.pages.every((_, i) => isChecked(i));

  const player = useClipPlayer();
  const { show, play } = player;
  const { startMs, endMs } = page ?? {};
  const clip = useMemo(() => (startMs === undefined || endMs === undefined ? storyFrom(book.fromMs) : clipOf({ startMs, endMs }, at)), [startMs, endMs, at, book.fromMs]);
  // The sample has a still for every page. It stands there until the first picture of the video has come.
  const [loaded, setLoaded] = useState(!sample);
  if (!loaded && clip === player.clip && player.ready) setLoaded(true);
  const root = useRef<HTMLDivElement>(null);
  const playNext = useRef(false);
  const focusNext = useRef<string | null>(null);
  const turned = useRef(false);

  useEffect(() => {
    show(clip);
    if (!playNext.current) return;
    playNext.current = false;
    const timer = setTimeout(() => play(clip), TURNED_MS);
    return () => clearTimeout(timer);
  }, [clip, show, play]);

  // On a phone "Next" stands below the words. The signing comes first, so it comes into view with every page.
  useEffect(() => {
    if (turned.current && open) root.current?.querySelector('.reader-clip')?.scrollIntoView({ block: 'nearest' });
    turned.current = false;
  }, [at, open]);

  // The button that was pressed may be gone. The focus goes on to the next sensible thing.
  useEffect(() => {
    if (!focusNext.current) return;
    root.current?.querySelector<HTMLElement>(focusNext.current)?.focus({ preventScroll: open });
    focusNext.current = null;
  }, [at, open]);

  const pause = () => { if (player.playing) player.toggle(); };
  const go = (to: number, focus: string | null = null) => {
    if (to < 0 || to > total || (to === at && open)) return;
    pause();
    // The words are made anew for every page, and a button among them takes the focus with it.
    focusNext.current = focus ?? (document.activeElement?.closest('.book-words') ? `[data-turn="${to < total ? 'on' : 'back'}"]` : null);
    turned.current = true;
    place.go(to);
  };
  const close = () => {
    pause();
    focusNext.current = '.reader-shut a';
    place.close();
  };
  const next = () => go(at + 1, at + 1 === total ? '[data-turn="back"]' : null);
  const back = () => go(at - 1, at === 1 ? '[data-turn="on"]' : null);
  /** Out of the list of all pages: the book turns to the page, and then its clip plays. */
  const playFromList = (to: number) => {
    if (to === at) {
      root.current?.querySelector('.reader-clip')?.scrollIntoView({ block: 'nearest' });
      return play(clip);
    }
    playNext.current = true;
    go(to);
  };

  const keys = useRef({ next, back, open });
  useEffect(() => { keys.current = { next, back, open }; });
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const { next, back, open } = keys.current;
      if (!open || e.repeat || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if ((e.target as Element).closest?.(TYPING)) return;
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') back();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  const threads = threadsOf(book.pages);
  const line = page && displayLine(page);
  const where = page ? `Page ${at + 1} of ${total}` : 'Last page';
  const note = 'text-sm/snug';

  return (
    <div ref={root} className="reader book-size" data-mode={mode} data-live={place.live || undefined} data-closed={open ? undefined : ''}>
      <OpenBook at={at} atOnce={!place.moved} closed={closes ? !open : undefined} name={page ? where : 'How this book was made'} onGo={(to) => go(to)}
        pages={[...threads.map(({ voice, words }, i) => ({ id: `page-${i + 1}`, voice, words })), { id: 'how', voice: 'asl', words: 0 }]}
        cover={<Cover title={book.title} line={coverLine(book)} threads={threads} />}
        clip={(
          <div className="reader-clip" data-ready={player.ready || !loaded || undefined}>
            {videoUrl || mode === 'own'
              ? <ClipStage player={player} src={videoUrl} still={sample?.still(at)} label={mode === 'own' || book.sample ? storyVideoLabel(book) : 'The signed story'} />
              : <StageNotice>The video for this book is not available.</StageNotice>}
          </div>
        )}
        words={() => (
          <div className="flex flex-1 flex-col items-start gap-2">
            {book.sample && <p className="text-sm/snug text-soft sm:hidden">{SAMPLE_SIGNER}</p>}
            {page && line ? (
              <>
                <PageLine line={line} name={book.authorNickname} checked={isChecked(at)} size="page" label={sample?.label(at, line.kind)} />
                {line.kind === 'pencil' && fromAi(page) && <Disclaimer />}
                {line.kind === 'ink' && page.text && mode !== 'own' && <CheckedEnglish page={page} checked={isChecked(at)} label={sample?.label(at, 'pencil')} onPress={pause} />}
                {after?.(at)}
                {mode !== 'own' && <p className="mt-auto pt-3">{askLine(book)}</p>}
              </>
            ) : (
              <>
                {sample?.how ?? <>
                  <h2 className="text-xl font-semibold">How this book was made</h2>
                  <ul className="space-y-1.5 text-lg/snug">{howLines(book, allChecked).map((l) => <li key={l}>{l}</li>)}</ul>
                </>}
                {after?.(at)}
              </>
            )}
          </div>
        )} />

      <div className="reader-under">
        {closes && (
          <div className="reader-shut">
            {endsAt && <SharedUntil expiresAt={endsAt} before="You can open this book until" className="text-lg font-semibold" />}
            <ButtonLink kind={mode === 'family' ? 'main' : 'plain'} href="#page-1" className="min-h-13! px-6! text-lg"
              onClick={(e) => { e.preventDefault(); go(0, '.reader-clip button, [data-turn="on"]'); }}>
              Open the book
            </ButtonLink>
          </div>
        )}
        <div className="reader-open">
          <div className="book-row">
            <div className={note}>
              {book.sample ? <p className="max-sm:hidden sm:max-w-52">{SAMPLE_SIGNER}</p> : allChecked && page && <p>{TEACHER_LINE}</p>}
              {endsAt && <SharedUntil expiresAt={endsAt} before="Open until" />}
            </div>
            <FoldStrip label="Pages" folds={foldsOf(book, closes)} at={closes ? at + 1 : at}
              onGo={(i) => (closes && i === 0 ? close() : go(closes ? i - 1 : i))} />
            <div className="reader-turn">
              <Button kind="quiet" data-turn="back" onClick={back} className={at === 0 ? 'invisible' : ''}><Icon name="left" />Previous</Button>
              <p role="status" className="min-w-22 text-center tabular-nums">{where}</p>
              <Button kind="quiet" data-turn="on" onClick={next} className={at === total ? 'invisible' : ''}>Next<Icon name="right" /></Button>
            </div>
          </div>
          <details className="reader-list">
            <summary>All pages</summary>
            <ol className="space-y-2">
              {book.pages.map((p, i) => (
                <li key={i}>
                  <ClipRow player={{ ...player, play: () => playFromList(i) }} clip={videoUrl ? clipOf(p, i) : null} number={i + 1}>
                    <PageLine line={displayLine(p)} name={book.authorNickname} checked={isChecked(i)} size="list" label={sample?.label(i, displayLine(p).kind)} />
                  </ClipRow>
                </li>
              ))}
            </ol>
          </details>
        </div>
      </div>
    </div>
  );
}
