import type { CSSProperties } from 'react';
import { Cover, type CoverProps } from './Cover';

/** One fold of paper for each page. From here on a book does not get thicker. */
const MOST_FOLDS = 8;

/** The book when nobody reads it: the cover, the folded paper, the back board and a shadow on the desk. A picture, not a button. */
export function ClosedBook(props: CoverProps) {
  const folds = Math.min(props.threads.length, MOST_FOLDS);
  return (
    <div className="closed-book" style={{ '--folds': folds } as CSSProperties}>
      <Cover {...props} />
      {folds > 0 && <span aria-hidden className="closed-book-paper">{Array.from({ length: folds }, (_, i) => <i key={i} />)}</span>}
      <span aria-hidden className="closed-book-board" />
    </div>
  );
}
