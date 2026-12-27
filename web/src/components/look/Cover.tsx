import type { CSSProperties } from 'react';
import { weave, weaveStart, type Band, type Thread } from '@/lib/book/threads';
import { keepNumbers, linesAt, titleRoom, titleSize } from './titleSize';

export type CoverProps = {
  /** Empty while nothing is known yet: then the cover has no title. */
  title: string;
  /** Who made the book: `coverLine`. */
  line: string | null;
  note?: string;
  threads: Thread[];
  as?: 'h1' | 'h2' | 'h3' | 'p';
  /** Weaves the cloth once, for a story that has just become a book. */
  weaving?: boolean;
};

const width = (b: Band) => `${(b.to - b.from).toFixed(2)}%`;
/** The numbers of the pages that have one of these. A page told in ASL has a clip and no line. */
const pagesWith = (threads: Thread[], size: 'ms' | 'words') => threads.flatMap((t, page) => (t[size] > 0 ? [page] : []));

/**
 * The cover of a book, woven from its story: a band down for every clip, and a thread across for every line,
 * pale in pencil and black in ink. The cloth is decoration; the words come from the screen.
 * It fills the width of the box around it, so that box needs a width of its own.
 */
export function Cover({ title, line, note, threads, as: Title = 'p', weaving = false }: CoverProps) {
  const { down, across } = weave(threads);
  const [clips, texts] = [pagesWith(threads, 'ms'), pagesWith(threads, 'words')];
  const sentences = line?.split(/ (?=\d+ of \d+ )/) ?? [];
  const room = titleRoom(note ? [...sentences, note] : sentences);
  const size = titleSize(title, room);
  const lines = { '--lines': linesAt(size, room), '--lines-small': linesAt(size, titleRoom(sentences.slice(0, 1))) };
  /** The least size of a band or a thread, so that a page of one word can still be seen. Never more than half of a free place. */
  const least = (n: number) => `min(2px, ${(20 / Math.max(1, n)).toFixed(2)}%)`;
  const start = (page: number) => weaving && { '--start': `${weaveStart(page, threads.length)}ms` };
  return (
    <div className="cover" data-weaving={weaving || undefined}>
      <div className="cover-face" style={{ '--title': size, ...lines, '--field': Math.min(48, 30 + across.length) } as CSSProperties}>
        <span aria-hidden className="cover-bands">
          {down.map((b, i) => <i key={clips[i]} style={{ left: `${b.from}%`, width: width(b), minWidth: least(down.length), ...start(clips[i]) }} />)}
        </span>
        {title && <Title className="cover-title">{keepNumbers(title)}</Title>}
        <span aria-hidden className="cover-field">
          {across.map((b, i) => <i key={texts[i]} data-voice={b.voice} style={{ top: `${b.from}%`, height: width(b), minHeight: least(across.length), ...start(texts[i]) }} />)}
        </span>
        <div className="cover-foot">
          {sentences.map((sentence) => <p key={sentence} className="cover-line">{sentence}</p>)}
          {note && <p className="cover-note">{note}</p>}
        </div>
      </div>
    </div>
  );
}
