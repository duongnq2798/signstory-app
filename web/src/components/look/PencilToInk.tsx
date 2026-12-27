'use client';
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { Icon } from '../ui/Icon';
import { TURN_MS, nibWay, writtenShape, type Row } from './pen';

export type Shown = { kind: 'pencil' | 'ink'; text: string };

/** Every other change is a crossfade: a student updates a page often, and the pen belongs to the step from pencil to ink. */
const FADE_MS = 200;
const MOST_ROWS = 8;
const AT_ONCE = '(prefers-reduced-motion: reduce), (forced-colors: active)';

const CRUMBS = Array.from({ length: 5 }, (_, i) => ({ left: `${12 + i * 17}%`, top: `${40 + ((i * 37) % 50)}%`, '--from': 0.06 + i * 0.07 }) as CSSProperties);

const same = (a?: Shown, b?: Shown) => a?.kind === b?.kind && a?.text === b?.text;

/** Measured once, before anything moves. */
function rowsOf(p: HTMLElement): Row[] {
  const box = p.getBoundingClientRect();
  const height = parseFloat(getComputedStyle(p).lineHeight);
  const words = document.createRange();
  words.selectNodeContents(p);
  const rows: Row[] = [];
  for (const { left, right, top, bottom } of words.getClientRects()) {
    if (right === left) continue;
    const at = Math.round(((top + bottom) / 2 - box.top) / height - 0.5);
    rows[at] = { top: at * height, bottom: (at + 1) * height, end: Math.max(rows[at]?.end ?? 0, right - box.left) };
  }
  return rows.filter(Boolean);
}

/** Moves from the old line to the new one, and gives back what ends that at once. */
function move(cell: HTMLElement, pen?: HTMLElement | null): (() => void) | null {
  const old = cell.querySelector<HTMLElement>(':scope > p[aria-hidden]');
  const now = cell.querySelector<HTMLElement>(':scope > p:not([aria-hidden])');
  const nib = cell.querySelector(':scope > .nib');
  if (!old || !now || !('CSSPropertyRule' in window) || matchMedia(AT_ONCE).matches) return null;

  const rows = nib ? rowsOf(now) : [];
  if (nib && (rows.length === 0 || rows.length > MOST_ROWS)) return null;
  for (const video of document.querySelectorAll('video')) video.pause(); // nothing moves beside a person who signs

  let moves: Animation[];
  if (nib) {
    const box = now.getBoundingClientRect();
    const hand = (pen?.querySelector('svg') ?? pen)?.getBoundingClientRect();
    cell.style.setProperty('--wide', `${old.offsetWidth}px`);
    cell.style.setProperty('--high', `${old.offsetHeight}px`);
    now.style.clipPath = writtenShape(rows);
    cell.dataset.moving = '';
    moves = [
      cell.animate({ '--to-ink': ['0', '1'] }, TURN_MS),
      nib.animate(nibWay(rows, hand ? { x: hand.left - box.left, y: hand.bottom - box.top } : { x: 0, y: box.height + 60 }), TURN_MS),
    ];
  } else {
    moves = [
      now.animate({ opacity: [0, 1] }, FADE_MS),
      old.animate({ opacity: [1, 0], visibility: ['visible', 'visible'] }, FADE_MS),
    ];
  }
  const stop = () => {
    moves.forEach((m) => m.cancel());
    delete cell.dataset.moving;
    old.style.clipPath = now.style.clipPath = '';
  };
  moves[0].onfinish = stop;
  return stop;
}

/**
 * One line of a page. When `line` changes from pencil to ink while `from` says what stood there before, the rubber takes the
 * pencil away and the pen writes the ink, 560 ms in all; a clip that plays pauses first. The words change at once, and the
 * picture follows: a screen reader reads one sentence at any moment, and the next change ends the one that is on its way.
 * With `from`, the place is as high as the higher line, so nothing around it moves. For a person who wants less motion,
 * in high contrast mode, or in a browser that cannot move a number of its own, the line changes at once.
 * The button has to let the first 300 ms after a press go by, see `useLateConfirm`.
 */
export function PencilToInk({ line, from, pen }: { line: Shown; from?: Shown; pen?: RefObject<HTMLElement | null> }) {
  const cell = useRef<HTMLDivElement>(null);
  const shown = useRef(line);
  const stop = useRef<(() => void) | null>(null);
  const old = same(from, line) ? undefined : from;

  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = line;
    if (same(before, line)) return;
    const ink = cell.current?.querySelector<HTMLElement>('.ink');
    const written = ink && getComputedStyle(ink).clipPath;
    stop.current?.();
    if (!cell.current || !old) return;
    stop.current = move(cell.current, pen?.current);
    if (stop.current && line.kind === 'pencil' && ink && written) ink.style.clipPath = written; // what was not written yet is never seen
  });
  useEffect(() => () => stop.current?.(), []);

  // Always in this order, so that no element has to move when the lines change places.
  const lines = !old ? [line] : line.kind === 'pencil' ? [line, old] : [old, line];
  return (
    <div ref={cell} className="to-ink">
      {lines.map((l) => (
        <p key={`${l.kind} ${l.text}`} className={l.kind} aria-hidden={l === old || undefined}>
          {l.kind === 'pencil' ? <span>{l.text}</span> : l.text}
        </p>
      ))}
      {old?.kind === 'pencil' && line.kind === 'ink' && (
        <>
          <i aria-hidden className="rubber" />
          {CRUMBS.map((style, i) => <i key={i} aria-hidden className="crumb" style={style} />)}
          <Icon name="nib" className="nib" />
        </>
      )}
    </div>
  );
}
