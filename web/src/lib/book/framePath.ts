import type { StepId } from './steps';

const STEP: Record<string, StepId | 'read'> = { '': 'read', check: 'check', review: 'review', write: 'write', practice: 'write', share: 'share' };

/** The last part of the address of a book: "write" in /book/b1/write, and nothing for the book itself. */
const partOf = (pathname: string) => /^\/book\/[^/]+(?:\/([^/]+))?\/?$/.exec(pathname)?.slice(1).map((part) => part ?? '')[0];

/** Which step is open at this address, to draw the frame for. Null where the screen stands alone. */
export function stepOfPath(pathname: string): StepId | 'read' | null {
  const part = partOf(pathname);
  return part !== undefined && Object.hasOwn(STEP, part) ? STEP[part] : null;
}
