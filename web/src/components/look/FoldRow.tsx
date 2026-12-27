import type { ReactNode } from 'react';

/**
 * One row of a list of pages: open, with everything a person can do there, or folded to one line. The row that closes and the
 * row that opens change on one curve, so the list below them hardly moves. An `<Icon name="check" className="drawn" />` in
 * the line is drawn while the row folds. What is folded away cannot be reached. `useAfterFold` says when it is over.
 */
export function FoldRow({ open, summary, children }: { open: boolean; summary: ReactNode; children: ReactNode }) {
  return (
    <div className="page-row" data-open={open || undefined}>
      <div className="row-line" inert={open}><div>{summary}</div></div>
      <div className="row-page" inert={!open}><div>{children}</div></div>
    </div>
  );
}
