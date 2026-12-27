import { MODELS } from '../config';
import type { Book } from './types';

/** Can the whole video be read again as a batch, and does the book need it, because it has no complete live English? */
export function canRetranslate(book: Book, hasVideo: boolean): 'needed' | 'optional' | null {
  if (!hasVideo || book.noAi || book.source !== 'live' || book.models.final === MODELS.batch) return null;
  if (book.live === 'not_started' || book.live === 'partial') return 'needed';
  return book.status === 'approved' ? null : 'optional';
}
