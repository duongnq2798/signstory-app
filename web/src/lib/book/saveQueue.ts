import { applyChange, type BookChange, type ChangeError } from './editor';
import { changePage } from './pages';
import { collectWriting, hasWork, hasWriting } from './review';
import type { BookAndPages, BookStore } from './store';
import type { Page } from './types';
import { withTimeout } from './withTimeout';

/** Every IndexedDB wait is time-limited, so a blocked database cannot hang the editor or the queue. */
export const STORE_TIMEOUT_MS = 15_000;

/** A change as it was made: on the book that was on the screen, with these ids for the pages it added. */
type Made = { change: BookChange; seen: BookAndPages; ids: string[] };

/** What a change is about. Where the stored page has other words there than the screen had, the person has not decided about those. */
const ABOUT: { [type in BookChange['type']]?: (keyof Page)[] } = {
  answer: ['approvedText', 'irisAgain', 'aslOnly'],
  pick: ['approvedText', 'irisAgain', 'aslOnly'],
  approve: ['approvedText', 'aslOnly'],
  useAuthorWords: ['authorWords'],
  ink: ['myEnglish'],
  split: ['approvedText', 'startMs', 'endMs'],
  delete: ['approvedText', 'authorWords', 'myEnglish', 'inkText'],
};
const WORK: (keyof Page)[] = ['approvedText', 'approved', 'authorCheck', 'aslOnly', 'authorWords', 'myEnglish', 'inkText'];

const differs = (a: Page, b: Page | undefined, fields: (keyof Page)[] = []) => fields.some((field) => a[field] !== b?.[field]);

/** Two people, or one person in two tabs, wrote in one box: both texts stay. `before` is the box as this tab showed it, `after` as it left it. */
function bothTexts(stored = '', before = '', after = ''): string {
  if (stored === before) return after;
  if (before && stored.startsWith(before) && /^\s/.test(stored.slice(before.length))) return `${after}${stored.slice(before.length)}`.trim();
  if (before && stored.endsWith(before)) return `${stored.slice(0, stored.length - before.length)}${after}`.trim();
  return collectWriting(stored, after);
}

/** The book as the person saw it, for a box that began with other words than the page has now. */
export const seenBefore = (seen: BookAndPages, index: number, field: 'myEnglish' | 'authorWords', before?: string): BookAndPages =>
  (before === undefined ? seen : { ...seen, pages: changePage(seen.pages, index, () => ({ [field]: before || undefined })) });

/** The page that shows most of this part of the video, or the one that is nearest to it. */
function pageAt(pages: Page[], { startMs, endMs }: Page): number {
  const shared = pages.map((p) => Math.min(p.endMs, endMs) - Math.max(p.startMs, startMs)); // below zero: that far away
  return shared.indexOf(Math.max(...shared));
}

/**
 * What the student wrote is never dropped and never written over. Where the box has other words now, both stay. Where the page was merged
 * or deleted meanwhile, the words go to the writing box of the page that shows this signing now. Null when the change is an ordinary one.
 */
function keepWriting({ change, seen }: Made, pages: Page[]): Page[] | null {
  if (change.type !== 'myEnglish' && change.type !== 'authorWords') return null;
  const page = seen.pages[change.index];
  if (!page || pages.length === 0) return null;
  const own = pages.findIndex(({ id }) => id === page.id);
  if (own >= 0 && pages[own][change.type] === page[change.type]) return null;
  const field = own >= 0 ? change.type : 'myEnglish';
  return changePage(pages, own >= 0 ? own : pageAt(pages, page), (p) => ({
    [field]: bothTexts(p[field], page[change.type], change.text.trim()) || undefined,
  }));
}

/** The same change for the book as it is now, or null where it does not fit any more. A page is found by its id: its place may be another one. */
function aim({ change, seen: { book: seenBook, pages: seen } }: Made, { book, pages }: BookAndPages): BookChange | null {
  if (change.type === 'unshare') return book.share?.id === seenBook.share?.id ? change : null; // another link is not the one they stopped
  if (change.type === 'retranslate') {
    const unseen = pages.some((p) => (hasWork(p) || hasWriting(p)) && differs(p, seen.find(({ id }) => id === p.id), WORK));
    return unseen ? null : change;
  }
  if (!('index' in change)) return change;
  const page = seen[change.index];
  const index = pages.findIndex(({ id }) => id === page?.id);
  if (index < 0 || differs(pages[index], page, ABOUT[change.type])) return null;
  if (change.type === 'merge' && pages[index + 1]?.id !== seen[change.index + 1]?.id) return null;
  return { ...change, index };
}

/** However often a change is made, its new pages have the same ids. */
function make({ book, pages }: BookAndPages, change: BookChange, ids: string[]) {
  let used = 0;
  return applyChange(book, pages, change, () => (ids[used++] ??= crypto.randomUUID()));
}

function makeAgain(stored: BookAndPages, made: Made[]): BookAndPages {
  return made.reduce((now, m) => {
    if (m.ids.some((id) => now.pages.some((p) => p.id === id))) return now; // a save that took too long has arrived after all
    const pages = keepWriting(m, now.pages);
    if (pages) return { book: now.book, pages };
    const change = aim(m, now);
    const r = change && make(now, change, m.ids);
    return r?.ok ? { book: r.book, pages: r.pages } : now;
  }, stored);
}

export type Saves = { saving: boolean; failed: boolean };
type On = {
  /** What the screen has to show now, or null when the book is not on this device any more. */
  show: (now: BookAndPages | null) => void;
  saves: (now: Saves) => void;
};

/**
 * The changes of one tab to one book. The screen shows each of them at once. The copy of this tab is never saved, because another tab may
 * have changed the book since: the changes are made again on the book as it is stored now, and then the screen shows that.
 */
export function createSaveQueue(loaded: BookAndPages, openStore: () => Promise<BookStore>, on: On) {
  const { id } = loaded.book;
  let shown = loaded;
  let waiting: Made[] = []; // also those that are being saved, until they are
  let saving = false;
  let failed = false;
  let gone = false;
  const rested: (() => void)[] = []; // who waits until nothing is being saved

  const show = (now: BookAndPages) => { shown = now; on.show(now); };
  const lose = () => { gone = true; on.show(null); };

  async function save() {
    if (saving || waiting.length === 0) return; // a save goes on until nothing waits
    saving = true;
    on.saves({ saving, failed });
    do {
      const made = waiting;
      try {
        const stored = await withTimeout(
          openStore().then((store) => store.update(id, (book, pages) => makeAgain({ book, pages }, made))), STORE_TIMEOUT_MS, 'Saving',
        );
        waiting = stored ? waiting.slice(made.length) : [];
        if (!stored) lose();
        else if (waiting.length === 0 && JSON.stringify(stored) !== JSON.stringify(shown)) show(stored);
        failed = false;
      } catch {
        failed = true;
      }
    } while (waiting.length > 0 && !failed);
    saving = false;
    on.saves({ saving, failed });
    rested.splice(0).forEach((go) => go());
  }

  /** Shows what another tab has stored. What waits here comes first: the end of its save shows the same. */
  async function refresh() {
    const idle = () => !saving && waiting.length === 0;
    if (!idle()) return;
    try {
      const store = await withTimeout(openStore(), STORE_TIMEOUT_MS, 'Loading the book');
      const stored = await withTimeout(store.update(id, (book, pages) => ({ book, pages })), STORE_TIMEOUT_MS, 'Loading the book');
      if (!idle()) return;
      if (!stored) lose();
      else if (JSON.stringify(stored) !== JSON.stringify(shown)) show(stored);
    } catch {
      // The screen keeps what it shows. The next change is made on the stored book all the same.
    }
  }

  return {
    /** `seen` is the book as it stood on the screen of the person. It can be a moment behind: another tab has merged two pages since. */
    change(change: BookChange, seen: BookAndPages = shown): ChangeError | null {
      const made: Made = { change, seen, ids: [] };
      let next: BookAndPages;
      if (seen.book === shown.book && seen.pages === shown.pages) {
        const r = make(shown, change, made.ids);
        if (!r.ok) return r.error;
        if (!r.changed) return null;
        next = { book: r.book, pages: r.pages };
      } else {
        next = makeAgain(shown, [made]);
        if (next === shown) return null;
      }
      waiting = [...waiting, made];
      show(next);
      void save();
      return null;
    },
    /** Also tries again what has failed. */
    save,
    refresh,
    /** The book as it is stored now, for a step that nobody can take back. The screen shows it from here on. Null when it is not on this device any more. */
    async reread(): Promise<BookAndPages | null> {
      if (saving) await new Promise<void>((go) => rested.push(go));
      await refresh();
      return gone ? null : shown;
    },
  };
}
