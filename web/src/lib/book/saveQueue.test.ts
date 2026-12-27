import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookChange } from './editor';
import { createSaveQueue, seenBefore, type Saves } from './saveQueue';
import { openBookStore, type BookAndPages, type BookStore } from './store';
import type { Segment, ShareInfo } from './types';

const FIRST = ['My dog Rocky escaped.', "We're looking for her on Maple Lane.", 'My cousin found him under the bridge.'];
const SECOND = ['My dog Rocky escaped.', "We're looking for him on Maple Lane.", 'My cousin Thea found him under the bridge.'];
/** Three sentences of two seconds, as the live reading cut them and as the whole video was read later. */
const drafts = FIRST.map((irisText, i) => ({ startMs: i * 3_000, endMs: i * 3_000 + 2_600, irisText, segmentIds: [`v${i}`] }));
const reading: Segment[] = SECOND.map((text, i) => ({ id: `g${i}`, startMs: i * 3_000 + 300, endMs: i * 3_000 + 2_300, text, status: 'final' }));
const share: ShareInfo = { id: 'abc', url: 'https://example.test/s/abc', expiresAt: 9, revokeToken: 'only-here' };

let store: BookStore;
let id: string;
const newBook = async (pages = drafts) => (await store.createBook({
  title: 'Rocky', source: 'live', recordingMime: 'video/webm', durationMs: 9_000, models: { final: 'iris.5.view' }, live: 'complete', wantsSecond: true,
}, pages, new Blob(['v'], { type: 'video/webm' }))).id;
beforeEach(async () => {
  store = await openBookStore(`test-${crypto.randomUUID()}`);
  id = await newBook();
});

const stored = async () => ({ book: await store.getBook(id), pages: await store.getPages(id) });
const lines = (now: BookAndPages | null) => now?.pages.map((p) => p.approvedText);

/** A tab that has opened the book: what it shows, and what a person or the app does there. */
async function openTab(through: BookStore = store) {
  const tab = { now: { book: (await store.getBook(id))!, pages: await store.getPages(id) } as BookAndPages | null, saves: { saving: false, failed: false } as Saves };
  const queue = createSaveQueue(tab.now!, async () => through, { show: (now) => { tab.now = now; }, saves: (saves) => { tab.saves = saves; } });
  return Object.assign(tab, {
    save: queue.save,
    refresh: queue.refresh,
    reread: queue.reread,
    does: (...changes: BookChange[]) => changes.map((c) => queue.change(c)),
    change: queue.change,
    settled: () => vi.waitFor(() => expect(tab.saves.saving).toBe(false)),
  });
}
type Tab = Awaited<ReturnType<typeof openTab>>;
const does = async (tab: Tab, ...changes: BookChange[]) => { tab.does(...changes); await tab.settled(); };

const teacherFinishes: BookChange[] = [
  { type: 'text', index: 1, text: 'We looked for Rocky.' }, ...[0, 1, 2].map((index) => ({ type: 'approve' as const, index })), { type: 'share', share },
];

describe('a change in one tab', () => {
  it('is on the screen at once, and on this device a moment later', async () => {
    const tab = await openTab();
    expect(tab.does({ type: 'title', title: 'The lost dog' })).toEqual([null]);
    expect(tab.now?.book.title).toBe('The lost dog');
    expect(tab.saves).toEqual({ saving: true, failed: false });
    await tab.settled();
    expect(tab.saves.failed).toBe(false);
    expect(await stored()).toEqual(tab.now);
  });
  it('never stops the ones after it, also in an old book whose status does not fit its pages', async () => {
    await store.update(id, (book, pages) => ({ book: { ...book, status: 'approved' }, pages }));
    const tab = await openTab();
    await does(tab, { type: 'text', index: 9, text: 'No such page.' }, { type: 'merge', index: 2 }, { type: 'title', title: 'The lost dog' });
    expect(tab.saves.failed).toBe(false);
    expect((await stored()).book).toMatchObject({ title: 'The lost dog', status: 'draft' });
  });
  it('that is refused, or changes nothing, is not saved', async () => {
    const tab = await openTab();
    expect(tab.does({ type: 'title', title: ' ' }, { type: 'title', title: 'Rocky' })).toEqual(['empty_title', null]);
    expect(tab.saves.saving).toBe(false);
  });
  it('is not lost, and does not jump back, when it is made while another one is being saved', async () => {
    const shown: (string | undefined)[] = [];
    const update = vi.fn(store.update);
    const tab = await openTab({ ...store, update });
    for (const text of ['W', 'We', 'We ', 'We r', 'We ra', 'We ran']) {
      tab.does({ type: 'text', index: 1, text });
      shown.push(lines(tab.now)?.[1]);
      await Promise.resolve();
    }
    await tab.settled();
    expect(shown).toEqual(['W', 'We', 'We ', 'We r', 'We ra', 'We ran']);
    expect(lines(tab.now)).toEqual([FIRST[0], 'We ran', FIRST[2]]);
    expect(await stored()).toEqual(tab.now);
    expect(update).toHaveBeenCalledTimes(2); // the first letter, and then all the others together
  });
  it('gives the same screen back when nobody else changed the book, so nothing is drawn again', async () => {
    const tab = await openTab();
    tab.does({ type: 'text', index: 1, text: 'We ran.' });
    const before = tab.now;
    await tab.settled();
    expect(tab.now).toBe(before);
  });
});

describe('a book that is open in two tabs', () => {
  it("keeps the teacher's work and the family link when the second reading arrives in the other tab", async () => {
    const [first, teacher] = [await openTab(), await openTab()];
    await does(first, { type: 'secondStarted' });
    await does(teacher, ...teacherFinishes);
    await does(first, { type: 'secondReading', segments: reading });

    const now = await stored();
    expect(now.book).toMatchObject({ status: 'approved', share, secondReading: reading });
    expect(now.book).not.toHaveProperty('wantsSecond');
    expect(now.pages.map((p) => [p.approvedText, p.approved, p.irisAgain])).toEqual([
      [FIRST[0], true, undefined], ['We looked for Rocky.', true, SECOND[1]], [FIRST[2], true, SECOND[2]],
    ]);
    expect(first.now).toEqual(now); // the old copy is gone from the screen, too
  });
  it('does not bring back a book that was deleted in the other tab', async () => {
    const tab = await openTab();
    await does(tab, { type: 'secondStarted' });
    await store.deleteBook(id);
    await does(tab, { type: 'secondReading', segments: reading });
    expect(await stored()).toEqual({ book: undefined, pages: [] });
    expect(tab.now).toBeNull();
    expect(tab.saves).toEqual({ saving: false, failed: false });
  });
  it('changes the page that the person saw, wherever it stands now', async () => {
    const [first, teacher] = [await openTab(), await openTab()];
    await does(teacher, { type: 'delete', index: 0 });
    await does(first, { type: 'myEnglish', index: 1, text: 'We looked.' });
    expect((await stored()).pages.map((p) => [p.approvedText, p.myEnglish])).toEqual([[FIRST[1], 'We looked.'], [FIRST[2], undefined]]);
    expect(first.now).toEqual(await stored());
  });
  it('leaves out a change to a page that is gone, but never what the student wrote there', async () => {
    const [first, teacher] = [await openTab(), await openTab()];
    await does(teacher, { type: 'delete', index: 1 });
    await does(first, { type: 'answer', index: 1, answer: 'no' }, { type: 'myEnglish', index: 1, text: 'We loo' }, { type: 'myEnglish', index: 1, text: 'We looked.' }, { type: 'title', title: 'The lost dog' });
    const { pages } = await stored();
    expect(pages.map((p) => [p.approvedText, p.authorCheck])).toEqual([[FIRST[0], undefined], [FIRST[2], undefined]]);
    expect(pages.flatMap((p) => p.myEnglish ?? [])).toEqual(['We looked.']);
    expect(first.now?.book.title).toBe('The lost dog');
  });
  it("keeps the student's words when a teacher merges the page while they write", async () => {
    const [student, teacher] = [await openTab(), await openTab()];
    await does(student, { type: 'myEnglish', index: 0, text: 'Rocky ran.' });
    await does(teacher, { type: 'merge', index: 0 });
    await does(student, { type: 'myEnglish', index: 1, text: 'We' }, { type: 'myEnglish', index: 1, text: 'We looked.' }, { type: 'authorWords', index: 1, text: 'We looked for him.' });
    const { pages } = await stored();
    expect(pages).toHaveLength(2);
    expect(pages[0].myEnglish).toBe('Rocky ran. We looked. We looked for him.');
    expect(student.now).toEqual(await stored());
  });
  it('keeps the last words of a page that the screen has just lost, and gives them to the page that shows the signing now', async () => {
    const [student, teacher] = [await openTab(), await openTab()];
    const seen = student.now!;
    await does(teacher, { type: 'merge', index: 0 });
    await student.refresh();
    expect(student.now?.pages).toHaveLength(2);
    // The typing rested in the moment in which the page went: the box still belongs to the old page 2.
    expect(student.change({ type: 'myEnglish', index: 1, text: 'We looked for Rocky.' }, seen)).toBeNull();
    expect(student.now?.pages.map((p) => p.myEnglish)).toEqual(['We looked for Rocky.', undefined]);
    await student.settled();
    expect((await stored()).pages.map((p) => p.myEnglish)).toEqual(['We looked for Rocky.', undefined]);
    // Nothing else is changed by a screen that is behind: this page 3 is gone.
    expect(student.change({ type: 'text', index: 1, text: 'Not here.' }, seen)).toBeNull();
    expect(student.saves.saving).toBe(false);
  });
  it('keeps both texts when two tabs write in one box, however long they are', async () => {
    const [first, other] = [await openTab(), await openTab()];
    const long = 'word '.repeat(110).trim();
    await does(other, { type: 'myEnglish', index: 0, text: long });
    await does(first, { type: 'myEnglish', index: 0, text: 'Ro' }, { type: 'myEnglish', index: 0, text: `Rocky ${long}s.` });
    expect((await stored()).pages[0].myEnglish).toBe(`${long} Rocky ${long}s.`);
    await does(first, { type: 'myEnglish', index: 0, text: 'Rocky ran.' }); // now they have seen both
    expect((await stored()).pages[0].myEnglish).toBe('Rocky ran.');
  });
  it('keeps the words that a merge has put into a box, when the box still showed the old ones', async () => {
    const [student, teacher] = [await openTab(), await openTab()];
    await does(student, { type: 'myEnglish', index: 1, text: 'We looked for him' }, { type: 'myEnglish', index: 2, text: 'Thea found him.' });
    await teacher.refresh();
    await does(teacher, { type: 'merge', index: 1 });
    await student.refresh();
    student.change({ type: 'myEnglish', index: 1, text: 'We looked for him.' }, seenBefore(student.now!, 1, 'myEnglish', 'We looked for him'));
    await student.settled();
    expect((await stored()).pages[1].myEnglish).toBe('We looked for him. Thea found him.');
    expect(seenBefore(student.now!, 1, 'myEnglish')).toBe(student.now);
  });
  it('shows what the other tab has saved, and never over a change that waits here', async () => {
    const [first, teacher] = [await openTab(), await openTab()];
    await does(teacher, { type: 'text', index: 1, text: 'We looked for Rocky.' });
    await first.refresh();
    expect(first.now).toEqual(await stored());
    first.does({ type: 'title', title: 'The lost dog' });
    await first.refresh();
    expect(first.now?.book.title).toBe('The lost dog');
    await first.settled();
    await store.deleteBook(id);
    await first.refresh();
    expect(first.now).toBeNull();
  });
  it('stops only the link that the person saw', async () => {
    const newer = { ...share, id: 'def', revokeToken: 'newer' };
    const teacher = await openTab();
    await does(teacher, { type: 'share', share });
    const first = await openTab();
    await does(teacher, { type: 'unshare' }, { type: 'share', share: newer });
    await does(first, { type: 'unshare' });
    expect((await stored()).book?.share).toEqual(newer);
  });

  it('keeps the link that the family has when two tabs share the book at the same time', async () => {
    const working = { ...share, expiresAt: Date.now() + 60_000 };
    const [first, other] = [await openTab(), await openTab()];
    await does(other, { type: 'share', share: working });
    await does(first, { type: 'share', share: { ...working, id: 'def', revokeToken: 'newer' } });
    expect((await stored()).book?.share).toEqual(working);
    expect((await first.reread())?.book.share).toEqual(working);
  });
  it('reads again before a step that nobody can take back, after its own change is stored', async () => {
    const [first, teacher] = [await openTab(), await openTab()];
    await does(teacher, { type: 'text', index: 1, text: 'We looked for Rocky.' });
    first.does({ type: 'title', title: 'The lost dog' });
    const now = await first.reread();
    expect(now).toEqual(await stored());
    expect([now?.book.title, now?.pages[1].approvedText]).toEqual(['The lost dog', 'We looked for Rocky.']);
    await store.deleteBook(id);
    expect(await first.reread()).toBeNull();
  });

  it('takes an approval, an answer and a pick only for the words that were on the screen', async () => {
    const later: [BookChange, BookChange[]][] = [
      [{ type: 'approve', index: 1 }, [{ type: 'text', index: 1, text: 'We looked for Rocky.' }]],
      [{ type: 'answer', index: 1, answer: 'yes' }, [{ type: 'text', index: 1, text: 'We looked for Rocky.' }]],
      [{ type: 'answer', index: 1, answer: 'no' }, [{ type: 'secondReading', segments: reading }]], // nobody saw the second sentence
    ];
    for (const [late, before] of later) {
      id = await newBook();
      const [first, other] = [await openTab(), await openTab()];
      await does(other, ...before);
      const kept = await stored();
      await does(first, late);
      expect(await stored()).toEqual(kept);
      expect(first.now).toEqual(kept); // the person sees the other words, and is asked again
    }
    id = await newBook();
    await does(await openTab(), { type: 'secondReading', segments: reading });
    const [student, teacher] = [await openTab(), await openTab()];
    await does(teacher, { type: 'text', index: 1, text: 'We looked for Rocky.' });
    await does(student, { type: 'pick', index: 1, reading: 'second' }, { type: 'pick', index: 2, reading: 'second' });
    expect(lines(student.now)).toEqual([FIRST[0], 'We looked for Rocky.', SECOND[2]]);
    expect(await stored()).toEqual(student.now);
  });
  it('merges only the two pages that the person saw, and deletes no writing that they did not see', async () => {
    const [first, student] = [await openTab(), await openTab()];
    await does(student, { type: 'delete', index: 1 }, { type: 'myEnglish', index: 1, text: 'Thea found him.' });
    const kept = await stored();
    await does(first, { type: 'merge', index: 0 }, { type: 'delete', index: 1 });
    expect(await stored()).toEqual(kept);
    expect(first.now).toEqual(kept);
  });
  it('cuts a page once, and only the page that the person saw', async () => {
    id = await newBook([{ startMs: 0, endMs: 6_000, irisText: 'He ran. We looked.', segmentIds: ['v'] }]);
    const [one, two, three] = [await openTab(), await openTab(), await openTab()];
    const cut = (atMs: number): BookChange => ({ type: 'split', index: 0, atMs, after: 1 });
    await does(one, cut(3_000), { type: 'answer', index: 1, answer: 'yes' });
    await does(two, cut(2_000));
    await does(three, { type: 'myEnglish', index: 0, text: 'He ran away.' });
    const { pages } = await stored();
    expect(pages.map((p) => [p.startMs, p.endMs, p.approvedText, p.authorCheck, p.myEnglish])).toEqual([
      [0, 3_000, 'He ran.', undefined, 'He ran away.'], [3_000, 6_000, 'We looked.', 'yes', undefined],
    ]);
    expect(two.now?.pages).toHaveLength(2);
  });
  it('replaces the sentences only where all the work in them was on the screen', async () => {
    const again: BookChange = { type: 'retranslate', drafts: SECOND.map((irisText, i) => ({ ...drafts[i], irisText })) };
    const [first, teacher] = [await openTab(), await openTab()];
    await does(teacher, { type: 'approve', index: 0 });
    await does(first, again);
    expect(first.now).toEqual(await stored());
    expect(first.now?.pages.map((p) => [p.approvedText, p.approved])).toEqual([[FIRST[0], true], [FIRST[1], false], [FIRST[2], false]]);
    await does(first, again); // now they have seen it, and take the new sentences all the same
    expect(lines(await stored() as BookAndPages)).toEqual(SECOND);
  });
});

describe('new pages', () => {
  it('have the same ids on the screen and on the device, so what follows reaches them', async () => {
    const empty = [] as typeof drafts;
    const cases: [typeof drafts, BookChange][] = [
      [drafts, { type: 'addPage', startMs: 2_700, endMs: 2_900, by: 'teacher', words: 'We ran.' }],
      [drafts, { type: 'retranslate', drafts }],
      [empty, { type: 'secondReading', segments: reading }],
    ];
    for (const [pages, change] of cases) {
      id = await newBook(pages);
      const tab = await openTab();
      tab.does(change);
      const ids = tab.now?.pages.map((p) => p.id);
      expect(new Set(ids).size).toBe(ids?.length);
      await does(tab, { type: 'text', index: 1, text: 'She came back.' });
      const now = await stored();
      expect(now.pages.map((p) => p.id)).toEqual(ids);
      expect(now.pages[1].approvedText).toBe('She came back.');
      expect(now).toEqual(tab.now);
    }
  });
});

describe('a save that fails', () => {
  it('is said, loses nothing, and is made up for by the next one', async () => {
    const update = vi.fn(store.update).mockRejectedValueOnce(new Error('blocked'));
    const [tab, teacher] = [await openTab({ ...store, update }), await openTab()];
    await does(tab, { type: 'secondReading', segments: reading });
    expect(tab.saves.failed).toBe(true);
    expect(tab.now?.book.secondReading).toEqual(reading);
    expect((await stored()).book).not.toHaveProperty('secondReading');
    await does(teacher, { type: 'approve', index: 0 });
    tab.save(); // "Try saving again"
    await tab.settled();
    expect(tab.saves.failed).toBe(false);
    expect((await stored()).book?.secondReading).toEqual(reading);
    expect((await stored()).pages[0].approved).toBe(true);
    expect(tab.now).toEqual(await stored());
  });
  it('is not made twice when it had only taken too long', async () => {
    const late: BookStore['update'] = async (...change) => { await store.update(...change); throw new Error('timed out'); };
    const update = vi.fn(store.update).mockImplementationOnce(late);
    const tab = await openTab({ ...store, update });
    await does(tab, { type: 'addPage', startMs: 2_700, endMs: 2_900, by: 'teacher', words: 'We ran.' }, { type: 'merge', index: 2 });
    expect(tab.saves.failed).toBe(true);
    await does(tab, { type: 'title', title: 'The lost dog' });
    expect(lines(await stored() as BookAndPages)).toEqual([FIRST[0], 'We ran.', `${FIRST[1]} ${FIRST[2]}`]);
    expect(tab.now).toEqual(await stored());
  });
});
