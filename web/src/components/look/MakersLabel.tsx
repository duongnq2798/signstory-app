import type { ReactNode } from 'react';

/** What stands under a closed book on the shelf: its title, lines that are true, and the ways on. */
export function MakersLabel({ title, lines, children }: { title: string; lines: string[]; children?: ReactNode }) {
  return (
    <div className="space-y-1">
      <h3 className="wrap-anywhere font-book text-xl leading-tight font-semibold">{title}</h3>
      {lines.map((line) => <p key={line} className="wrap-anywhere text-soft">{line}</p>)}
      {children && <div className="flex flex-wrap gap-x-4">{children}</div>}
    </div>
  );
}
