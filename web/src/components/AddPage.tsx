'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CHANGE_ERROR_COPY, type ChangeError } from '@/lib/book/editor';
import { atTime, pieceOf, type Marks } from '@/lib/book/piece';
import { MAX_SENTENCE_CHARS } from '@/lib/book/review';
import { pieceClip } from '@/lib/clip';
import { Button } from './ui/Button';
import { TextBox } from './ui/Field';
import { Icon } from './ui/Icon';
import type { ClipPlayer } from './useClipPlayer';

const NONE: Marks = { startMs: null, endMs: null };
const TITLE = 'Something missing? Add a page';

type Props = {
  player: ClipPlayer; durationMs: number; by: 'student' | 'teacher';
  onAdd: (c: { startMs: number; endMs: number; words?: string }) => ChangeError | null;
};

/** A page for signing that the AI missed. The person plays the story and marks the piece. One line until it is pressed. */
export function AddPage({ player, durationMs, by, onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const [marks, setMarks] = useState(NONE);
  const [words, setWords] = useState('');
  const [error, setError] = useState<ChangeError | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const way = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const title = useId();
  const { videoRef, currentMs } = player;
  const piece = pieceOf(marks, nowMs, durationMs);

  useEffect(() => {
    const video = videoRef.current;
    if (!open || !video) return;
    const look = () => setNowMs(currentMs());
    video.addEventListener('timeupdate', look);
    video.addEventListener('seeked', look);
    return () => { video.removeEventListener('timeupdate', look); video.removeEventListener('seeked', look); };
  }, [open, videoRef, currentMs]);

  const begin = () => {
    videoRef.current?.pause();
    flushSync(() => { setNowMs(currentMs()); setMarks(NONE); setWords(''); setError(null); setOpen(true); });
    first.current?.focus();
  };
  const close = () => {
    flushSync(() => setOpen(false));
    way.current?.focus();
  };
  const mark = (which: keyof Marks) => { setError(null); setMarks({ ...marks, [which]: Math.round(currentMs()) }); };
  const play = () => {
    setMarks(piece); // from now on the picture moves inside the piece
    player.play(pieceClip(piece.startMs, Math.max(piece.endMs, piece.startMs)));
  };
  const add = () => {
    const refused = onAdd({ ...piece, words: words.trim() || undefined });
    setError(refused);
    if (!refused) setOpen(false);
  };

  if (!open) return <Button ref={way} kind="quiet" onClick={begin} className="-mx-2"><Icon name="plus" className="size-[18px]" />{TITLE}</Button>;
  return (
    <section aria-labelledby={title} className="space-y-3 py-2">
      <h2 id={title} className="text-lg">{TITLE}</h2>
      <div className="flex flex-wrap items-center gap-2">
        <Button ref={first} onClick={() => mark('startMs')}>Start here</Button>
        <Button onClick={() => mark('endMs')}>End here</Button>
        <Button onClick={play} disabled={piece.endMs <= piece.startMs}><Icon name="play" className="size-[18px]" />Play this piece</Button>
        <p className="px-1 text-soft tabular-nums">{atTime(piece.startMs)} – {atTime(piece.endMs)}</p>
      </div>
      <TextBox label={by === 'student' ? 'What did you sign here?' : 'What did the student sign here?'} hint="You can leave this empty."
        value={words} maxLength={MAX_SENTENCE_CHARS} onChange={(e) => setWords(e.target.value)} />
      {error && <p role="alert" className="font-semibold text-problem">{CHANGE_ERROR_COPY[error]}</p>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={add}>Add this page</Button>
        <Button kind="quiet" onClick={close}>Cancel</Button>
      </div>
    </section>
  );
}
