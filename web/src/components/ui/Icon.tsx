import type { ComponentProps } from 'react';

/** Outlines on a 24 px grid, one stroke width. The shapes of pencil, check, left and right are Lucide's (ISC licence), the others are ours. */
const SHAPE = {
  play: 'M6 4.5v15l13-7.5z',
  pause: 'M8 5v14M16 5v14',
  again: 'M4 12.5a8 8 0 1 0 2.5-5.8L4 9M4 4v5h5',
  slow: 'M2.5 16a7 7 0 0 1 14 0zM16.5 13.5a2.6 2.6 0 1 1 3 2.5h-3M5.5 16v3M13.5 16v3', // a turtle
  repeat: 'M17 2.5 20.5 6 17 9.5M3.5 11V9.5A3.5 3.5 0 0 1 7 6h13M7 21.5 3.5 18 7 14.5M20.5 13v1.5A3.5 3.5 0 0 1 17 18H4',
  check: 'M20 6 9 17l-5-5',
  ring: 'M12 2.7a9.3 9.3 0 1 0 0 18.6 9.3 9.3 0 0 0 0-18.6z', // the place of a check mark
  warn: 'M12 4 2.5 20h19zM12 10v4.5M12 17.2v.1',
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6',
  plus: 'M12 5v14M5 12h14',
  pencil: 'M21.2 6.8a1 1 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8L2 21.4a.5.5 0 0 0 .6.6L7 20.7a2 2 0 0 0 .8-.5zM15 5l4 4',
  nib: 'M3 21l3.2-10.6 7-3.6 4 4-3.6 7L3 21zm7.9-6.9a1.9 1.9 0 1 0-1.1-1.1L5.2 17.7l1.1 1.1zM14.6 5.4l2-2a1.4 1.4 0 0 1 2 0l2 2a1.4 1.4 0 0 1 0 2l-2 2z',
} as const;

export type IconName = keyof typeof SHAPE;
export const ICONS = Object.keys(SHAPE) as IconName[];

/** Solid ones: a press that starts something, and the pen. */
const SOLID: Partial<Record<IconName, ComponentProps<'svg'>>> = {
  play: { fill: 'currentColor' },
  nib: { fill: 'currentColor', stroke: 'none' },
};

/** Decorates words that already say the same. It never stands alone. */
export function Icon({ name, className = 'size-5', ...rest }: ComponentProps<'svg'> & { name: IconName }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round"
      {...SOLID[name]} className={`shrink-0 ${className}`} {...rest}>
      <path d={SHAPE[name]} fillRule="evenodd" />
    </svg>
  );
}
