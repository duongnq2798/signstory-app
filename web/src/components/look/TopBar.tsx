import Link from 'next/link';
import type { ReactNode } from 'react';
import { Mark } from './Mark';

/**
 * The bar at the top of a screen, from edge to edge. The mark and the name lead home. `home` takes their place on a screen
 * that has to ask before it is left, or that shows another name. `children` stand at the right, without a filled button.
 */
export function TopBar({ home, children }: { home?: ReactNode; children?: ReactNode }) {
  return (
    <header data-bar className="flex min-h-13 items-center gap-x-3 sm:min-h-14">
      {home ?? (
        <Link href="/" className="inline-flex min-h-11 shrink-0 items-center gap-2.5 font-book text-[1.375rem] leading-none font-semibold">
          <Mark />SignStory
        </Link>
      )}
      {children && <div className="ml-auto flex shrink-0 items-center gap-x-7 font-semibold">{children}</div>}
    </header>
  );
}

/** Home, for a screen of one book: the mark, and then the title of the book in place of the name of the app. */
export function BookHome({ title }: { title: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Link href="/" aria-label="SignStory" className="grid size-11 shrink-0 place-items-center sm:-ml-1.5"><Mark /></Link>
      <p className="line-clamp-2 min-w-0 font-book text-lg leading-tight font-semibold wrap-anywhere sm:line-clamp-1 sm:text-[1.375rem]">{title}</p>
    </div>
  );
}
