import { expect, it, vi } from 'vitest';
import type { Book } from './book/types';
import { deleteEverything } from './deleteEverything';

const NOW = 1_000;
const book = (id: string, expiresAt?: number) => ({ id, title: id, ...(expiresAt && { share: { id: `s-${id}`, url: '', expiresAt, revokeToken: `t-${id}` } }) }) as Book;
function shelf(books: Book[]) {
  const steps: string[] = [];
  return {
    steps,
    store: {
      listBooks: async () => books,
      deleteBook: async (id: string) => { steps.push(`delete ${id}`); },
      deleteEverything: async () => { steps.push('delete all'); },
    },
    stop: vi.fn(async (id: string) => { steps.push(`stop ${id}`); return 'revoked' as const; }),
  };
}

it('stops the links that still work before it deletes', async () => {
  const s = shelf([book('a', NOW + 1), book('b'), book('c', NOW - 1)]);
  expect(await deleteEverything({ ...s, now: NOW })).toEqual([]);
  expect(s.steps).toEqual(['stop s-a', 'delete all']);
  expect(s.stop).toHaveBeenCalledWith('s-a', 't-a');
});
it('keeps a book whose link it cannot stop, and says which', async () => {
  const s = shelf([book('a', NOW + 1), book('b')]);
  s.stop.mockRejectedValueOnce(new Error('offline'));
  expect((await deleteEverything({ ...s, now: NOW })).map((b) => b.id)).toEqual(['a']);
  expect(s.steps).toEqual(['delete b']);
});
