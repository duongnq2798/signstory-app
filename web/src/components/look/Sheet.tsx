import type { ComponentProps } from 'react';

/** A white sheet of paper on a desk. Paper has square corners. A sheet that stands first beside a clip touches it, see StageLayout. */
export function Sheet({ className = '', ...rest }: ComponentProps<'div'>) {
  return <div data-sheet className={`bg-surface forced-colors:border px-(--in) py-[clamp(14px,2.6svh,28px)] ${className}`.trim()} {...rest} />;
}
