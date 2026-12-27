import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/**
 * `main` is the one filled button of a screen, `ink` writes the student's words into the book, `plain` has an edge,
 * `quiet` looks like a link. All are 44 px high or more. A pressed one (`aria-pressed`) is black.
 */
export type ButtonKind = 'main' | 'ink' | 'plain' | 'quiet';
type Alt = { label: string; on: boolean; icon?: IconName };
/** Every label that the button can ever have: `children`, and in `alt` the ones that take its place. At most one of them is on. */
type Look = { kind?: ButtonKind; alt?: Alt | Alt[] };

const BASE = 'btn inline-flex items-center justify-center gap-2 text-center font-semibold rounded-box disabled:cursor-not-allowed disabled:opacity-50';
const BOX = 'min-h-12 border-[1.5px] px-4 py-1.5';
const PRESSED = 'aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-surface aria-pressed:not-disabled:hover:bg-ink-over aria-pressed:not-disabled:active:bg-ink-press';
const KIND: Record<ButtonKind, string> = {
  main: `${BOX} border-accent-edge bg-accent text-on-accent not-disabled:hover:bg-accent-over not-disabled:active:bg-accent-strong`,
  ink: `${BOX} border-transparent bg-ink text-surface not-disabled:hover:bg-ink-over not-disabled:active:bg-ink-press`,
  plain: `${BOX} border-line-strong bg-surface text-ink not-disabled:hover:bg-wash not-disabled:active:bg-stone ${PRESSED}`,
  quiet: 'min-h-11 border-[1.5px] border-transparent px-2 py-1 text-ink underline decoration-[1.5px] underline-offset-4 not-disabled:hover:bg-ink/6 not-disabled:active:bg-ink/16',
};

export const buttonClass = (kind: ButtonKind = 'plain', className = '') => `${BASE} ${KIND[kind]} ${className}`.trim();

const LABEL = 'col-start-1 row-start-1 inline-flex items-center gap-2 transition-opacity delay-60 duration-140 aria-hidden:opacity-0 aria-hidden:delay-0 aria-hidden:duration-80 motion-reduce:transition-none';

/** All labels stand in one cell, so the button keeps its width. Only the one that is on can be seen and heard. */
function Labels({ alt, children }: { alt: Look['alt']; children: ReactNode }) {
  if (!alt) return children;
  const others = [alt].flat();
  return (
    <span className="grid place-items-center">
      <span aria-hidden={others.some((o) => o.on) || undefined} className={LABEL}>{children}</span>
      {others.map(({ label, on, icon }) => (
        <span key={label} aria-hidden={!on || undefined} className={LABEL}>{icon && <Icon name={icon} />}{label}</span>
      ))}
    </span>
  );
}

export function Button({ kind, alt, className, type = 'button', children, ...rest }: ComponentProps<'button'> & Look) {
  return <button type={type} data-kind={kind} className={buttonClass(kind, className)} {...rest}><Labels alt={alt}>{children}</Labels></button>;
}

export function ButtonLink({ kind, alt, className, children, ...rest }: ComponentProps<typeof Link> & Look) {
  return <Link data-kind={kind} className={buttonClass(kind, className)} {...rest}><Labels alt={alt}>{children}</Labels></Link>;
}
