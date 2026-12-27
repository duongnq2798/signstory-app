import Link from 'next/link';
import type { ReactNode } from 'react';
import { NEXT_LABEL, hrefOf, stepsOf, type StepId } from '@/lib/book/steps';
import type { Book, Page } from '@/lib/book/types';
import { ButtonLink } from './ui/Button';
import { Icon } from './ui/Icon';

function StepName({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 max-sm:sr-only">
      {done && <Icon name="check" className="size-4" />}
      {children}
      {done && <span className="sr-only">, done</span>}
    </span>
  );
}

/** One step as wide as the others. On a phone it is a thin fold, and still a target of 44 px. */
const FOLD = 'step max-sm:[--above:6px] max-sm:[--below:24px]';
const CELL = 'flex h-11 items-center justify-center gap-x-2.5 leading-tight font-semibold max-lg:flex-col';

/** The way of a book: a strip of five folds. Every step can be opened at any time. The open one says whose turn it is.
 * The steps are fetched whole before anybody presses (`prefetch`): then a step opens at once, on a slow line and without one, too. */
export function StepBar({ book, pages, here }: { book: Book; pages: Page[]; here: StepId | 'read' }) {
  const steps = stepsOf(book, pages);
  const at = steps.findIndex((s) => s.id === here);
  const open = steps[at];
  return (
    <nav aria-label="Steps">
      <ol className="grid grid-cols-5 gap-px">
        <li data-step="done" className={FOLD}><span className={CELL}><StepName done>Sign</StepName></span></li>
        {steps.map((s) => (
          <li key={s.id} data-step={s === open ? 'open' : s.done ? 'done' : 'later'} className={FOLD}>
            <Link prefetch href={hrefOf(book.id, s.id)} aria-current={s === open ? 'step' : undefined} className={CELL}>
              <StepName done={s.done}>{s.label}</StepName>
              {s === open && <span aria-hidden className="text-[0.8125rem] leading-none font-normal tracking-tight max-sm:hidden lg:text-[0.9375rem] lg:tracking-normal">{s.turn}</span>}
            </Link>
          </li>
        ))}
      </ol>
      {open && (
        <p className="pointer-events-none -mt-6 flex h-6 items-end justify-between gap-x-4 sm:sr-only">
          <span className="font-semibold tabular-nums">{`Step ${at + 2} of ${steps.length + 1}: ${open.label}`}</span>{' '}
          <span>{open.turn}</span>
        </p>
      )}
    </nav>
  );
}

/**
 * The one filled button at the end of a screen. It always leads on, whatever is left to do.
 * `plain` while another button of the screen is the filled one.
 */
export function NextStep({ bookId, to, left, plain }: { bookId: string; to: StepId | 'read'; left?: string | null; plain?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-2">
      {left && <p>{left}</p>}
      <ButtonLink prefetch kind={plain ? 'plain' : 'main'} href={hrefOf(bookId, to)} className="max-sm:w-full max-sm:[--press:0.988]">
        {NEXT_LABEL[to]}
        <Icon name="right" />
      </ButtonLink>
    </div>
  );
}
