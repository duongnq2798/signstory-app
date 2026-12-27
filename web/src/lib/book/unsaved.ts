/**
 * What somebody typed in the last moment, on this device, by page. A tab that closes does not wait for the database, but it does
 * wait for this. The store puts the words into their page when it opens the book, and takes them out here once the page has them.
 */
const KEY = 'signstory-typing';
type Kept = Record<string, string>;

/** A browser can refuse to store anything. Then the words are saved 600 ms later, as always. */
function safely<T>(run: () => T): T | null {
  try { return run(); } catch { return null; }
}

function read(): Kept {
  const found = safely(() => JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown);
  return typeof found === 'object' && found ? Object.fromEntries(Object.entries(found).filter(([, text]) => typeof text === 'string')) : {};
}

function write(kept: Kept) {
  safely(() => { if (Object.keys(kept).length) localStorage.setItem(KEY, JSON.stringify(kept)); else localStorage.removeItem(KEY); });
}

export const keepTyping = (pageId: string, text: string) => write({ ...read(), [pageId]: text });
export const unsavedTyping = (pageId: string): string | undefined => read()[pageId];

function forget(isOver: (place: string) => boolean) {
  const kept = read();
  const rest = Object.fromEntries(Object.entries(kept).filter(([place]) => !isOver(place)));
  if (Object.keys(rest).length < Object.keys(kept).length) write(rest);
}

export const forgetTyping = (pageIds: string[]) => forget((place) => pageIds.includes(place));
/** For a book or a page that is deleted: its other fields go too. Their places begin with its id, see useTyped. */
export const forgetAllTypingOf = (ids: string[]) => forget((place) => ids.some((id) => place === id || place.startsWith(`${id}:`)));

export const forgetAllTyping = () => { safely(() => localStorage.removeItem(KEY)); };
