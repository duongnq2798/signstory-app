'use client';
import { useRef, useState, type ReactNode } from 'react';
import type { SharedBook } from '@/lib/share/sharedBook';
import { SharedUntil } from './SharedUntil';
import { PencilToInk } from './look/PencilToInk';
import { Button } from './ui/Button';
import { Tick } from './ui/Field';

const MINE = 'This is my story and I want to share it.';
const READ = "I have read the student's own sentences. (Teacher)";
const ADULT = 'If the student is under 18, a parent or guardian agrees.';

/** Everything the student wrote, in one place, for the teacher who reads it before it goes online. */
function InkLines({ lines }: { lines: { ink: string; number: number }[] }) {
  return (
    <div data-size="list" className="space-y-2">
      <h2 className="text-lg">The student&apos;s own sentences</h2>
      <ol className="space-y-2">
        {lines.map(({ ink, number }) => (
          <li key={number} value={number} className="flex gap-3">
            <span className="w-6 shrink-0 pt-px text-center text-soft tabular-nums"><span className="sr-only">Page </span>{number}</span>
            <PencilToInk line={{ kind: 'ink', text: ink }} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The last look before a book goes online. The ticks are never remembered. `uploading` stands in the place of the button. */
export function ShareTicks({ book, endedAt, uploading, onShare }: { book: SharedBook; endedAt?: number; uploading: ReactNode; onShare: () => void }) {
  const lines = book.pages.flatMap(({ ink }, i) => (ink ? [{ ink, number: i + 1 }] : []));
  const texts = lines.length ? [MINE, READ, ADULT] : [MINE, ADULT]; // nobody can have read sentences that are not there
  const [ticked, setTicked] = useState<string[]>([]);
  const [asked, setAsked] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const missing = texts.some((t) => !ticked.includes(t));

  const press = () => {
    if (!missing) return onShare();
    setAsked(true);
    box.current?.querySelector<HTMLElement>('input:not(:checked)')?.focus();
  };

  return (
    <>
      {endedAt && <SharedUntil expiresAt={endedAt} before="The last link ended on" className="text-lg/snug font-semibold" />}
      {lines.length > 0 && <InkLines lines={lines} />}
      <div ref={box}>
        {texts.map((text) => (
          <Tick key={text} className="py-1.5! leading-snug [&>input]:mt-0!" checked={ticked.includes(text)} disabled={!!uploading}
            onChange={(e) => setTicked(e.target.checked ? [...ticked, text] : ticked.filter((t) => t !== text))}>
            {text}
          </Tick>
        ))}
      </div>
      {uploading || <Button kind="main" data-focus onClick={press} className="min-h-13! w-full text-lg sm:max-w-96">Share with family</Button>}
      {asked && missing && <p role="alert" className="font-semibold">{texts.length === 3 ? 'Tick all three boxes first.' : 'Tick both boxes first.'}</p>}
    </>
  );
}
