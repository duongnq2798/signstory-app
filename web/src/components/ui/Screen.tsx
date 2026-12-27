import type { ComponentProps } from 'react';

const WIDTH = { text: '[--column:48rem]', stage: '[--column:100%]' } as const;

/** Whose turn it is. */
export type Desk = 'student' | 'teacher' | 'family';

/** The same colours as in `globals.css`, for the bar of a browser on a phone. */
export const DESK_COLOUR: Record<Desk, string> = { student: '#a9d6f7', teacher: '#c9f4ab', family: '#ffd3b5' };

/**
 * The frame of every screen. `desk` fills the whole window with its colour; without one the page is paper.
 * `text` for reading and forms, `stage` when a clip stands beside the words. A TopBar in it reaches from edge to edge.
 */
export function Screen({ width = 'text', desk, className = '', children, ...rest }: ComponentProps<'main'> & { width?: keyof typeof WIDTH; desk?: Desk }) {
  return (
    <main data-desk={desk} className={`screen ${WIDTH[width]} ${className}`.trim()} {...rest}>
      {desk && <meta name="theme-color" content={DESK_COLOUR[desk]} />}
      {children}
    </main>
  );
}
