import type { DraftPage, Page } from './types';

export const freshId = (): string => crypto.randomUUID();

/** The one mapping from assembled drafts to stored pages, with new ids. */
export function draftsToPages(bookId: string, drafts: DraftPage[], newId = freshId): Page[] {
  return drafts.map((d, i) => ({
    id: newId(), bookId, order: i, startMs: d.startMs, endMs: d.endMs,
    irisText: d.irisText, approvedText: d.irisText, approved: false, segmentIds: d.segmentIds,
    ...(d.unconfirmed ? { unconfirmed: true as const } : {}),
  }));
}

/** Sets fields of a page; a field given as undefined is removed. The same page comes back when nothing changes. */
export function patchPage(p: Page, fields: Partial<Page>): Page {
  const keys = Object.keys(fields) as (keyof Page)[];
  if (keys.every((k) => p[k] === fields[k])) return p;
  const next: Partial<Page> = { ...p, ...fields };
  for (const k of keys) if (next[k] === undefined) delete next[k];
  return next as Page;
}

/** Changes one page. The same array comes back when nothing changes, so nothing is saved. */
export function changePage(pages: Page[], index: number, change: (p: Page) => Partial<Page>): Page[] {
  const p = pages[index];
  const next = p && patchPage(p, change(p));
  return next === p ? pages : pages.map((q, i) => (i === index ? next : q));
}
