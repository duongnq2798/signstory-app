'use client';
import { Cover } from '@/components/look/Cover';
import { TextField } from '@/components/ui/Field';
import { useTyped } from '@/components/useTyped';
import type { BookContext } from '@/components/BookScreen';
import { threadsOf } from '@/lib/book/threads';
import type { Book } from '@/lib/book/types';
import { MAX_NICKNAME_CHARS } from '@/lib/config';
import { toSharedPage } from '@/lib/share/sharedBook';

/** Where the name stands while it is typed, see useTyped. */
export const nameAt = (book: Pick<Book, 'id'>) => `${book.id}:name`;

/** The finished cover, small, and the name that goes on it. */
export function CoverName({ book, pages, change }: Pick<BookContext, 'book' | 'pages' | 'change'>) {
  const name = useTyped(nameAt(book), book.authorNickname ?? '', (text) => { change({ type: 'nickname', name: text }); });
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-4">
      <Cover title="" line={null} threads={threadsOf(pages.map(toSharedPage))} />
      <TextField label="What name goes on the cover?" hint="A nickname is fine." value={name.value} maxLength={MAX_NICKNAME_CHARS}
        autoComplete="off" onChange={(e) => name.type(e.target.value)} onBlur={name.flush} className="max-w-md" />
    </div>
  );
}
