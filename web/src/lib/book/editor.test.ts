import { describe, expect, it } from 'vitest';
import type { Book, Page } from './types';
import { studentCheck } from './check';
import { CHANGE_ERROR_COPY, applyChange, type BookChange, type ChangeError } from './editor';
import { bookCounts, changedLine, displayLine, lineLabel, pencilBy } from './line';
import { choiceOf, extraSentences, mustPick } from './readings';
import { MAX_SENTENCE_CHARS } from './review';
import type { DraftPage, Segment } from './types';
import { toSharedPage } from '../share/sharedBook';

const book: Book = {
  id: 'b', title: 'Story', source: 'live', status: 'draft', createdAt: 1, videoId: 'v',
  recordingMime: 'video/mp4', durationMs: 9000, models: { final: 'iris.5.view' },
};
const page = (i: number, over: Partial<Page> = {}): Page => ({
  id: `p${i}`, bookId: 'b', order: i, startMs: i * 1000, endMs: i * 1000 + 900,
  irisText: `S${i}.`, approvedText: `S${i}.`, approved: false, segmentIds: [`seg_${i}`], ...over,
});

/** Applies the changes one after the other. Every one of them must be accepted. */
const apply = (from: Book, pages: Page[], ...changes: BookChange[]) =>
  changes.reduce((now, change) => {
    const r = applyChange(now.book, now.pages, change);
    if (!r.ok) throw new Error(`${change.type}: ${r.error}`);
    return r;
  }, { book: from, pages });

describe('CHANGE_ERROR_COPY', () => {
  it('is exact', () => {
    expect(CHANGE_ERROR_COPY).toEqual({
      empty_sentence: 'Write the English for this page first, or mark it as told in ASL.',
      empty_title: 'Write a title first.',
      student_says_no: "The student says this is not what they signed. Change the English, or use the student's words.",
      ask_student: 'The English has changed. Ask the student to check it again.',
      empty_writing: 'Write a few words first.',
      bad_range: 'The end must come after the start.',
      has_writing: "This book already has the student's own writing. Add a page instead.",
    } satisfies Record<ChangeError, string>);
  });
});

describe('applyChange', () => {
  it('status follows the pages: approving the last page approves the book, editing one drafts it again', () => {
    const pages = [page(0, { approved: true }), page(1)];
    const approved = applyChange(book, pages, { type: 'approve', index: 1 });
    expect(approved).toMatchObject({ ok: true, changed: true, book: { status: 'approved' } });
    if (!approved.ok) return;
    const edited = applyChange(approved.book, approved.pages, { type: 'text', index: 0, text: 'New.' });
    expect(edited).toMatchObject({ ok: true, book: { status: 'draft' } });
  });
  it('refuses to approve empty English and changes nothing', () => {
    const r = applyChange(book, [page(0, { approvedText: ' ' })], { type: 'approve', index: 0 });
    expect(r).toEqual({ ok: false, error: 'empty_sentence' });
  });
  it('merges and deletes with the status recomputed', () => {
    const pages = [page(0, { approved: true }), page(1, { approved: true }), page(2)];
    const merged = applyChange({ ...book, status: 'draft' }, pages, { type: 'merge', index: 0 });
    expect(merged.ok && merged.pages.map((p) => p.approvedText)).toEqual(['S0. S1.', 'S2.']);
    const deleted = applyChange(book, [page(0, { approved: true }), page(1)], { type: 'delete', index: 1 });
    expect(deleted).toMatchObject({ ok: true, book: { status: 'approved' } });
    const none = applyChange(book, [page(0, { approved: true })], { type: 'delete', index: 0 });
    expect(none).toMatchObject({ ok: true, pages: [], book: { status: 'draft' } });
  });
  it('renames the book and refuses an empty title', () => {
    expect(applyChange(book, [], { type: 'title', title: '  The   lost dog ' })).toMatchObject({ ok: true, changed: true, book: { title: 'The lost dog' } });
    expect(applyChange(book, [], { type: 'title', title: '  ' })).toEqual({ ok: false, error: 'empty_title' });
  });
  it('saves what is in the writing box on any page, without touching status', () => {
    const r = applyChange({ ...book, status: 'approved' }, [page(0, { approved: true })], { type: 'myEnglish', index: 0, text: 'I go.' });
    expect(r).toMatchObject({ ok: true, changed: true, book: { status: 'approved' }, pages: [{ myEnglish: 'I go.' }] });
    expect(applyChange(book, [page(0)], { type: 'myEnglish', index: 0, text: 'We got home.' })).toMatchObject({
      ok: true, changed: true, pages: [{ myEnglish: 'We got home.', approved: false }],
    });
  });
  it('reports no change when nothing changed', () => {
    const pages = [page(0)];
    expect(applyChange(book, pages, { type: 'text', index: 0, text: 'S0.' })).toMatchObject({ ok: true, changed: false });
    expect(applyChange(book, pages, { type: 'title', title: 'Story' })).toMatchObject({ ok: true, changed: false });
  });
  it('ignores a page that is not there', () => {
    const pages = [page(0, { approved: true })];
    const approved: Book = { ...book, status: 'approved' };
    for (const change of [
      { type: 'answer', index: 4, answer: 'no' }, { type: 'authorWords', index: 4, text: 'x' }, { type: 'useAuthorWords', index: 4 },
      { type: 'approve', index: 4 }, { type: 'aslOnly', index: 4, on: true }, { type: 'myEnglish', index: 4, text: 'x' },
      { type: 'ink', index: 4 }, { type: 'unink', index: 4 }, { type: 'pick', index: 4, reading: 'second' },
    ] satisfies BookChange[]) {
      const r = applyChange(approved, pages, change);
      expect(r).toEqual({ ok: true, book: approved, pages, changed: false });
    }
  });
  describe('retranslate', () => {
    const drafts: DraftPage[] = [
      { startMs: 0, endMs: 800, irisText: 'One.', segmentIds: ['seg_a'] },
      { startMs: 900, endMs: 1800, irisText: 'Two.', segmentIds: ['seg_b'], unconfirmed: true },
    ];
    it('replaces pages with fresh draft pages and marks the batch model', () => {
      const old = [page(0, { approved: true }), page(1)];
      const r = applyChange({ ...book, live: 'partial' }, old, { type: 'retranslate', drafts });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.changed).toBe(true);
      expect(r.pages.map((p) => p.approvedText)).toEqual(['One.', 'Two.']);
      expect(r.pages.every((p) => !p.approved && p.approvedText === p.irisText && p.bookId === 'b')).toBe(true);
      expect(r.pages.map((p) => p.order)).toEqual([0, 1]);
      expect(r.pages[1].unconfirmed).toBe(true);
      expect(r.pages.some((p) => old.some((o) => o.id === p.id))).toBe(false);
      expect(r.book.models.final).toBe('iris.5.gaze');
      expect(r.book.live).toBe('partial');
      expect(r.book.title).toBe('Story');
    });
    it('drops an approved book back to draft', () => {
      const r = applyChange({ ...book, status: 'approved' }, [page(0, { approved: true })], { type: 'retranslate', drafts });
      expect(r).toMatchObject({ ok: true, book: { status: 'draft' } });
    });
    it('keeps the pages, the approval and the model when the whole video gave no sentences', () => {
      const approved: Book = { ...book, status: 'approved', live: 'partial' };
      const old = [page(0, { approved: true, approvedText: 'Fixed by a teacher.', myEnglish: 'I go.' })];
      const r = applyChange(approved, old, { type: 'retranslate', drafts: [] });
      expect(r).toMatchObject({ ok: true, changed: false });
      if (!r.ok) return;
      expect(r.pages).toBe(old);
      expect(r.book).toBe(approved);
    });
    it('marks the batch model when there were no pages to keep and none were found', () => {
      const r = applyChange({ ...book, live: 'not_started' }, [], { type: 'retranslate', drafts: [] });
      expect(r).toMatchObject({ ok: true, changed: true, pages: [], book: { status: 'draft', models: { final: 'iris.5.gaze' } } });
    });
    it.each<[string, Partial<Page>]>([
      ['ink', { inkText: 'We got home.' }], ['text in the writing box', { myEnglish: 'We got home.' }], ["the student's own words", { authorWords: 'We got home.' }],
    ])('is refused when a page has %s', (_what, mine) => {
      expect(applyChange(book, [page(0), page(1, mine)], { type: 'retranslate', drafts })).toEqual({ ok: false, error: 'has_writing' });
    });
    it('asks the student again on every new page once they answered on any old one', () => {
      const old = [page(0), page(1, { authorCheck: 'yes', authorSaw: 'S1.' })];
      const same: DraftPage[] = [{ startMs: 0, endMs: 800, irisText: 'S1.', segmentIds: ['seg_a'] }, drafts[1]];
      const next = apply(book, old, { type: 'retranslate', drafts: same });
      expect(next.pages.map(studentCheck)).toEqual(['again', 'again']); // also when the new English is a wording they saw
      expect(applyChange(next.book, next.pages, { type: 'approve', index: 0 })).toEqual({ ok: false, error: 'ask_student' });
    });
    it('takes back the wish for a translation, whatever it found', () => {
      const wishing: Book = { ...book, live: 'partial', wantsBatch: true };
      for (const [pages, found] of [[[], drafts], [[], []], [[page(0)], drafts], [[page(0)], []]] as const) {
        const r = applyChange(wishing, [...pages], { type: 'retranslate', drafts: [...found] });
        expect(r).toMatchObject({ ok: true, changed: true });
        expect(r.ok && 'wantsBatch' in r.book).toBe(false);
      }
    });
    it('asks nothing when the student had not answered', () => {
      expect(apply(book, [page(0), page(1)], { type: 'retranslate', drafts }).pages.map(studentCheck)).toEqual([undefined, undefined]);
    });
  });
});

describe("the student's answer", () => {
  it('is stored with the wording that was on screen, and leaves an approval alone unless it is a no', () => {
    const pages = [page(0, { approved: true })];
    for (const answer of ['yes', 'unsure'] as const) {
      expect(apply({ ...book, status: 'approved' }, pages, { type: 'answer', index: 0, answer })).toMatchObject({
        book: { status: 'approved' }, pages: [{ authorCheck: answer, authorSaw: 'S0.', approved: true }],
      });
    }
  });
  it('"no" on an approved page makes the book a draft, and the page cannot be approved again', () => {
    const r = apply({ ...book, status: 'approved' }, [page(0, { approved: true })], { type: 'answer', index: 0, answer: 'no' });
    expect(r).toMatchObject({ book: { status: 'draft' }, pages: [{ authorCheck: 'no', authorSaw: 'S0.', approved: false }] });
    expect(applyChange(r.book, r.pages, { type: 'approve', index: 0 })).toEqual({ ok: false, error: 'student_says_no' });
  });
  it('is asked for again when the teacher changes the English, and comes back with the old wording', () => {
    const yes = apply(book, [page(0)], { type: 'answer', index: 0, answer: 'yes' }, { type: 'approve', index: 0 });
    expect(yes.book.status).toBe('approved');

    const edited = apply(yes.book, yes.pages, { type: 'text', index: 0, text: 'The frog jumped.' });
    expect(edited).toMatchObject({ book: { status: 'draft' }, pages: [{ approved: false, authorCheck: 'yes', authorSaw: 'S0.' }] });
    expect(studentCheck(edited.pages[0])).toBe('again');
    expect(applyChange(edited.book, edited.pages, { type: 'approve', index: 0 })).toEqual({ ok: false, error: 'ask_student' });

    const back = apply(edited.book, edited.pages, { type: 'text', index: 0, text: 'S0.' });
    expect(studentCheck(back.pages[0])).toBe('yes');
    expect(apply(back.book, back.pages, { type: 'approve', index: 0 }).book.status).toBe('approved');

    const answered = apply(edited.book, edited.pages, { type: 'answer', index: 0, answer: 'yes' }, { type: 'approve', index: 0 });
    expect(answered).toMatchObject({ book: { status: 'approved' }, pages: [{ approvedText: 'The frog jumped.', authorSaw: 'The frog jumped.' }] });
  });
  it('stays when the teacher only adds a space', () => {
    const r = apply(book, [page(0)], { type: 'answer', index: 0, answer: 'yes' }, { type: 'text', index: 0, text: 'S0. ' });
    expect(studentCheck(r.pages[0])).toBe('yes');
    expect(applyChange(r.book, r.pages, { type: 'approve', index: 0 }).ok).toBe(true);
  });
  it('given twice changes nothing the second time', () => {
    const once = apply(book, [page(0)], { type: 'answer', index: 0, answer: 'no' });
    expect(applyChange(once.book, once.pages, { type: 'answer', index: 0, answer: 'no' })).toMatchObject({ ok: true, changed: false });
  });
});

describe("the student's words", () => {
  const write = (text: string): BookChange => ({ type: 'authorWords', index: 0, text });
  it('are trimmed and capped, and removed when empty', () => {
    expect(apply(book, [page(0)], write('  The frog\n landed. ')).pages[0].authorWords).toBe('The frog\n landed.');
    expect(apply(book, [page(0)], write('a'.repeat(MAX_SENTENCE_CHARS + 50))).pages[0].authorWords).toHaveLength(MAX_SENTENCE_CHARS);
    expect(apply(book, [page(0)], write('Old.'), write(' \n ')).pages[0]).not.toHaveProperty('authorWords');
  });
  it('change neither the English nor an approval by themselves', () => {
    expect(apply({ ...book, status: 'approved' }, [page(0, { approved: true })], write('The frog landed.'))).toMatchObject({
      book: { status: 'approved' }, pages: [{ approvedText: 'S0.', approved: true }],
    });
  });
  it('become the English when they are used: not approved yet, and a yes from the student', () => {
    const no = apply(book, [page(0)], { type: 'answer', index: 0, answer: 'no' }, write('The frog landed.'));
    const used = apply({ ...no.book, status: 'approved' }, [{ ...no.pages[0], approved: true }], { type: 'useAuthorWords', index: 0 });
    expect(used).toMatchObject({ book: { status: 'draft' }, pages: [{ approvedText: 'The frog landed.', irisText: 'S0.', approved: false }] });
    expect(studentCheck(used.pages[0])).toBe('yes');
    expect(apply(used.book, used.pages, { type: 'approve', index: 0 }).book.status).toBe('approved');
  });
  describe('in the English', () => {
    const drafts: DraftPage[] = [{ startMs: 0, endMs: 800, irisText: 'One.', segmentIds: ['seg_a'] }];
    const used = apply(book, [page(0)], write('The frog landed on my shoe.'), { type: 'useAuthorWords', index: 0 }, { type: 'approve', index: 0 });
    it.each([['write on in their box', 'The frog landed on my shoes'], ['empty it', '']])('stay theirs when they %s', (_what, text) => {
      const r = apply(used.book, used.pages, write(text));
      expect(r).toMatchObject({ book: { status: 'approved' }, pages: [{ approvedText: 'The frog landed on my shoe.' }] });
      expect(toSharedPage(r.pages[0]).by).toBe('student');
      expect(changedLine(bookCounts(r.pages.map(toSharedPage)))).toBe('The teacher changed 0 of 1 AI draft.');
      expect(applyChange(r.book, r.pages, { type: 'retranslate', drafts })).toEqual({ ok: false, error: 'has_writing' });
    });
    it('become the line of the teacher who rewords them, and theirs again with the old wording', () => {
      const emptied = apply(used.book, used.pages, write(''));
      const reworded = apply(emptied.book, emptied.pages, { type: 'text', index: 0, text: 'A frog landed on my shoe.' });
      expect(pencilBy(reworded.pages[0])).toBe('teacher');
      expect(pencilBy(apply(reworded.book, reworded.pages, { type: 'text', index: 0, text: 'The frog landed on my shoe.' }).pages[0])).toBe('student');
    });
    it('stay theirs on a page they added, and no new translation replaces it', () => {
      const added = apply(book, [page(0)], { type: 'addPage', startMs: 1900, endMs: 2400, by: 'student', words: 'The dog barked.' });
      const emptied = apply(added.book, added.pages, { type: 'authorWords', index: 1, text: '' });
      expect(emptied.pages[1]).toMatchObject({ byHand: true, approvedText: 'The dog barked.' });
      expect(pencilBy(emptied.pages[1])).toBe('student');
      expect(applyChange(emptied.book, emptied.pages, { type: 'retranslate', drafts })).toEqual({ ok: false, error: 'has_writing' });
    });

    describe('of a sentence that IRIS cut in two, when the teacher merges the pages', () => {
      const signed = 'I put on my shoes and a small frog jumped on them.';
      const cut = ['I just put a small', 'frog jumped on my shoes'].map((text, i) => page(i, { irisText: text, approvedText: text }));
      const notQuite = (index: number): BookChange[] => [{ type: 'answer', index, answer: 'no' }, { type: 'authorWords', index, text: signed }];
      const use = (index: number): BookChange => ({ type: 'useAuthorWords', index });
      const merge: BookChange = { type: 'merge', index: 0 };
      const onlyTheirs: BookChange[] = [{ type: 'text', index: 0, text: signed }, { type: 'answer', index: 0, answer: 'yes' }];
      it.each<[string, BookChange[]]>([
        ['uses them, merges, and deletes the rest of the AI', [...notQuite(1), use(1), merge, ...onlyTheirs]],
        ['merges, and uses them, and the student says yes to the whole page', [...notQuite(1), merge, use(0), { type: 'answer', index: 0, answer: 'yes' }]],
        ['merges, and types them in', [...notQuite(1), merge, ...onlyTheirs]],
        ['finds them on both pages, uses both, merges, and deletes one', [...notQuite(0), use(0), ...notQuite(1), use(1), merge, ...onlyTheirs]],
        ['finds them on both pages, merges, uses them, and deletes one', [...notQuite(0), ...notQuite(1), merge, use(0), ...onlyTheirs]],
        ['finds them on both pages, merges, and types one in', [...notQuite(0), ...notQuite(1), merge, ...onlyTheirs]],
      ])('stay theirs in every place that names the writer: the teacher %s', (_how, changes) => {
        const r = apply(book, cut, ...changes, { type: 'approve', index: 0 });
        expect(r).toMatchObject({ book: { status: 'approved' }, pages: [{ approvedText: signed }] });
        const shown = r.pages.map(toSharedPage);
        expect(shown).toMatchObject([{ text: signed, by: 'student' }]);
        expect(lineLabel(displayLine(shown[0]), { name: 'Maya', checked: true })).toBe("In Maya's words, checked by a teacher");
        expect(changedLine(bookCounts(shown))).toBe('The teacher changed 0 of 1 AI draft.');
      });
      it('are safe from a new translation while the words of the AI still stand beside them', () => {
        const emptied: BookChange = { type: 'authorWords', index: 0, text: '' };
        for (const changes of [[merge, emptied], [{ ...emptied, index: 1 }, merge]]) {
          const mixed = apply(book, cut, ...notQuite(1), use(1), ...changes);
          expect(mixed.pages[0]).toMatchObject({ approvedText: `I just put a small ${signed}` });
          expect(mixed.pages[0]).not.toHaveProperty('authorWords');
          expect(pencilBy(mixed.pages[0])).toBe('teacher');
          expect(applyChange(mixed.book, mixed.pages, { type: 'retranslate', drafts })).toEqual({ ok: false, error: 'has_writing' });
        }
      });
    });
  });
  it('change nothing when there are none', () => {
    const pages = [page(0, { approved: true })];
    const r = applyChange({ ...book, status: 'approved' }, pages, { type: 'useAuthorWords', index: 0 });
    expect(r).toMatchObject({ ok: true, changed: false });
    expect(r.ok && r.pages).toBe(pages);
  });
});

describe('a page told in ASL', () => {
  it('withdraws approval, needs no English and can be approved', () => {
    const told = apply({ ...book, status: 'approved' }, [page(0, { approved: true, approvedText: '' })], { type: 'aslOnly', index: 0, on: true });
    expect(told).toMatchObject({ book: { status: 'draft' }, pages: [{ aslOnly: true, approved: false }] });
    expect(apply(told.book, told.pages, { type: 'approve', index: 0 }).book.status).toBe('approved');
    const back = apply(told.book, told.pages, { type: 'aslOnly', index: 0, on: false });
    expect(applyChange(back.book, back.pages, { type: 'approve', index: 0 })).toEqual({ ok: false, error: 'empty_sentence' });
  });
});

describe('a page added by hand', () => {
  const add: BookChange = { type: 'addPage', startMs: 1900, endMs: 2400, by: 'teacher', words: 'The dog barked.' };
  it('lands in its place and makes an approved book a draft', () => {
    const approved: Book = { ...book, status: 'approved' };
    const r = apply(approved, [page(0, { approved: true }), page(1, { approved: true }), page(2, { approved: true })], add);
    expect(r.book.status).toBe('draft');
    expect(r.pages.map((p) => [p.order, p.approvedText])).toEqual([[0, 'S0.'], [1, 'S1.'], [2, 'The dog barked.'], [3, 'S2.']]);
  });
  it('is refused when its end is not after its start inside the video', () => {
    expect(applyChange(book, [], { ...add, endMs: 1900 })).toEqual({ ok: false, error: 'bad_range' });
    expect(applyChange(book, [], { ...add, startMs: 9000, endMs: 9500 })).toEqual({ ok: false, error: 'bad_range' });
  });
});

describe('ink', () => {
  const write: BookChange[] = [{ type: 'myEnglish', index: 0, text: 'The frog hopped off.' }, { type: 'ink', index: 0 }];
  it('puts the writing box in the book, also in an approved one, and takes it back to pencil', () => {
    const r = apply({ ...book, status: 'approved' }, [page(0, { approved: true })], ...write);
    expect(r).toMatchObject({ book: { status: 'approved' }, pages: [{ inkText: 'The frog hopped off.', approvedText: 'S0.', approved: true }] });
    const pencil = apply(r.book, r.pages, { type: 'unink', index: 0 });
    expect(pencil.pages[0]).not.toHaveProperty('inkText');
    expect(pencil.pages[0].myEnglish).toBe('The frog hopped off.');
  });
  it('is refused while the writing box is empty', () => {
    expect(applyChange(book, [page(0)], { type: 'ink', index: 0 })).toEqual({ ok: false, error: 'empty_writing' });
  });
  it('stays when the teacher edits the English under it', () => {
    const r = apply(book, [page(0)], ...write, { type: 'text', index: 0, text: 'The frog jumped.' });
    expect(r.pages[0]).toMatchObject({ approvedText: 'The frog jumped.', inkText: 'The frog hopped off.', myEnglish: 'The frog hopped off.' });
  });
});

describe('nickname', () => {
  const name = (text: string): BookChange => ({ type: 'nickname', name: text });
  it('is saved in the book, tidied, and removed when empty', () => {
    const named = applyChange(book, [page(0)], name('  Maya  Lee '));
    expect(named).toMatchObject({ ok: true, changed: true, book: { authorNickname: 'Maya Lee', status: 'draft' } });
    expect(apply(book, [], name('Maya'), name(' ')).book).not.toHaveProperty('authorNickname');
    expect(applyChange(book, [], name(' '))).toMatchObject({ ok: true, changed: false });
  });
  it('is refused without an error on a sample book', () => {
    const sample: Book = { ...book, sample: true };
    expect(applyChange(sample, [], name('Maya'))).toEqual({ ok: true, book: sample, pages: [], changed: false });
  });
});

describe('the wish for a translation', () => {
  describe('batchStarted', () => {
    it('takes back the wish for a translation, and changes nothing else', () => {
      const pages = [page(0, { approved: true }), page(1)];
      const partial: Book = { ...book, live: 'partial', timing: { offsetMs: 8_000, correctionMs: 0 } };
      const r = applyChange({ ...partial, wantsBatch: true }, pages, { type: 'batchStarted' });
      expect(r).toEqual({ ok: true, changed: true, book: partial, pages });
      expect(r.ok && 'wantsBatch' in r.book).toBe(false);
      expect(r.ok && r.pages).toBe(pages);
    });
    it('is no change for a book without the wish', () => {
      expect(applyChange(book, [], { type: 'batchStarted' })).toEqual({ ok: true, changed: false, book, pages: [] });
    });
  });
  it('keeps the wish for a translation through every other change', () => {
    const r = applyChange({ ...book, wantsBatch: true }, [], { type: 'title', title: 'The lost dog' });
    expect(r).toMatchObject({ ok: true, book: { title: 'The lost dog', wantsBatch: true } });
  });
});

describe('a sample book', () => {
  it('stays one, whatever is changed', () => {
    const sample: Book = { ...book, sample: true, wantsBatch: true, share: { id: 'a', url: 'u', expiresAt: 5, revokeToken: 't' } };
    const pages = [page(0), page(1)];
    const changes: BookChange[] = [
      { type: 'text', index: 0, text: 'New.' }, { type: 'approve', index: 0 }, { type: 'merge', index: 0 }, { type: 'delete', index: 0 },
      { type: 'title', title: 'The lost dog' }, { type: 'batchStarted' }, { type: 'unshare' },
      { type: 'retranslate', drafts: [{ startMs: 0, endMs: 800, irisText: 'One.', segmentIds: [] }] },
    ];
    for (const change of changes) expect(applyChange(sample, pages, change)).toMatchObject({ ok: true, changed: true, book: { sample: true } });
  });
});

describe('the second reading', () => {
  /** What it says while page `i` plays. */
  const says = (i: number, text: string): Segment => ({ id: `again_${i}`, startMs: i * 1000 + 100, endMs: i * 1000 + 800, text, status: 'final' });
  const reading = (...segments: Segment[]): BookChange => ({ type: 'secondReading', segments });
  /** The same words on page 0, other words on page 1. */
  const second = [says(0, 'S0.'), says(1, 'Other.')];
  const pick = (index: number, which: 'first' | 'second'): BookChange => ({ type: 'pick', index, reading: which });
  const answer = (index: number, given: 'yes' | 'no' | 'unsure'): BookChange => ({ type: 'answer', index, answer: given });

  describe('secondStarted', () => {
    it('takes the wish away, and changes nothing else', () => {
      const pages = [page(0, { approved: true }), page(1)];
      const r = applyChange({ ...book, live: 'complete', wantsSecond: true }, pages, { type: 'secondStarted' });
      expect(r).toEqual({ ok: true, changed: true, book: { ...book, live: 'complete' }, pages });
      expect(r.ok && 'wantsSecond' in r.book).toBe(false);
      expect(r.ok && r.pages).toBe(pages);
    });
    it('is no change for a book without the wish', () => {
      expect(applyChange(book, [], { type: 'secondStarted' })).toEqual({ ok: true, changed: false, book, pages: [] });
    });
  });

  it('is stored as it came, and stands only on the pages where its words are different', () => {
    const pages = [page(0), page(1)];
    const r = apply({ ...book, wantsSecond: true }, pages, reading(...second));
    expect(r.book.secondReading).toEqual(second);
    expect(r.book).not.toHaveProperty('wantsSecond');
    expect(r.pages[0]).toBe(pages[0]);
    expect(r.pages[1]).toEqual({ ...pages[1], irisAgain: 'Other.' });
    expect(apply(r.book, r.pages, { type: 'title', title: 'The lost dog' }).book.secondReading).toEqual(second);
  });
  it('changes no page when it wrote the same words or nothing', () => {
    const pages = [page(0), page(1)];
    for (const segments of [[says(0, 's0'), says(1, 'S1!')], []]) {
      const r = apply(book, pages, reading(...segments));
      expect(r.pages.every((p, i) => p === pages[i])).toBe(true);
      expect(r.book.secondReading).toEqual(segments);
    }
  });

  describe('that comes after the student has answered', () => {
    const after = (...before: BookChange[]) => apply(book, [page(0), page(1)], ...before, reading(...second));
    it('asks nothing again after a yes', () => {
      const r = after(answer(1, 'yes'));
      expect(studentCheck(r.pages[1])).toBe('yes');
      expect(mustPick(r.pages[1])).toBe(false);
      expect(choiceOf(r.pages[1])).toEqual({ first: 'S1.', second: 'Other.' }); // the other sentence can still be shown
    });
    it('asks again after "Not quite" without words, and the page still cannot be approved', () => {
      const r = after(answer(1, 'no'));
      expect(studentCheck(r.pages[1])).toBe('again');
      expect(mustPick(r.pages[1])).toBe(true);
      expect(applyChange(r.book, r.pages, { type: 'approve', index: 1 })).toEqual({ ok: false, error: 'ask_student' });
    });
    it('asks again after "I\'m not sure", which still does not keep the page out of an approved book', () => {
      const r = after(answer(1, 'unsure'));
      expect(studentCheck(r.pages[1])).toBeUndefined();
      expect(mustPick(r.pages[1])).toBe(true);
      expect(applyChange(r.book, r.pages, { type: 'approve', index: 1 }).ok).toBe(true);
    });
    it('leaves "Not quite" alone when the student wrote what they signed', () => {
      const r = after(answer(1, 'no'), { type: 'authorWords', index: 1, text: 'We found a dog.' });
      expect(r.pages[1]).toMatchObject({ authorCheck: 'no', authorSaw: 'S1.', authorWords: 'We found a dog.', irisAgain: 'Other.' });
      expect(mustPick(r.pages[1])).toBe(false);
    });
    it('leaves every answer alone where it wrote the same words', () => {
      for (const given of ['yes', 'no', 'unsure'] as const) expect(studentCheck(after(answer(0, given)).pages[0])).toBe(given);
    });
  });

  it('takes no approval away and asks nothing on an approved page, whatever the student had said', () => {
    for (const before of [[], [answer(1, 'yes')], [answer(1, 'unsure')]] satisfies BookChange[][]) {
      const approved = apply(book, [page(0, { approved: true }), page(1)], ...before, { type: 'approve', index: 1 });
      const r = apply(approved.book, approved.pages, reading(...second));
      expect(r.book.status).toBe('approved');
      expect(r.pages[1]).toEqual({ ...approved.pages[1], irisAgain: 'Other.' });
      expect(mustPick(r.pages[1])).toBe(false);
    }
  });
  it('asks nothing on a page in ink', () => {
    const inked = page(1, { inkText: 'We ran.', myEnglish: 'We ran.', authorCheck: 'unsure', authorSaw: 'S1.' });
    const r = apply(book, [page(0), inked], reading(...second));
    expect(r.pages[1]).toEqual({ ...inked, irisAgain: 'Other.' });
    expect(mustPick(r.pages[1])).toBe(false);
  });
  it('asks nothing on a page told in ASL, until its English is wanted again', () => {
    const r = apply(book, [page(0), page(1, { aslOnly: true })], reading(...second));
    expect(mustPick(r.pages[1])).toBe(false);
    expect(mustPick(apply(r.book, r.pages, { type: 'aslOnly', index: 1, on: false }).pages[1])).toBe(true);
  });
  it('has a sentence on no page where a page was deleted', () => {
    const r = apply(book, [page(0), page(1)], { type: 'delete', index: 1 }, reading(...second));
    expect(r.pages).toHaveLength(1);
    expect(extraSentences(r.pages, r.book.secondReading ?? [])).toEqual([second[1]]);
  });

  describe('that says what a person wrote before it came', () => {
    it.each<[string, 'student' | 'teacher', BookChange[]]>([
      ['a teacher in the English', 'teacher', [{ type: 'text', index: 1, text: 'Other.' }]],
      ['the student in the English', 'student', [{ type: 'authorWords', index: 1, text: 'Other.' }, { type: 'useAuthorWords', index: 1 }]],
    ])('leaves it to %s', (_who, by, before) => {
      const r = apply(book, [page(0), page(1)], ...before, reading(...second));
      expect(r.pages[1]).not.toHaveProperty('irisAgain');
      expect(pencilBy(r.pages[1])).toBe(by);
    });
    it('leaves it to the student when their words are not in the English yet', () => {
      const r = apply(book, [page(0), page(1)], answer(1, 'no'), { type: 'authorWords', index: 1, text: 'other' }, reading(...second), { type: 'useAuthorWords', index: 1 });
      expect(pencilBy(r.pages[1])).toBe('student');
    });
  });

  describe('for a book without pages', () => {
    const empty: Book = { ...book, live: 'complete', wantsSecond: true };
    it('becomes its pages, like a translation of the whole video', () => {
      const r = apply(empty, [], reading(...second));
      expect(r.pages.map((p) => [p.irisText, p.approvedText, p.startMs, p.endMs])).toEqual([['S0.', 'S0.', 0, 1100], ['Other.', 'Other.', 800, 2100]]);
      expect(r.book.models).toEqual({ final: 'iris.5.gaze' });
      expect(r.book).not.toHaveProperty('secondReading');
      expect(r.book).not.toHaveProperty('wantsSecond');
    });
    it('leaves it empty when it found nothing either', () => {
      expect(apply(empty, [], reading())).toMatchObject({ pages: [], book: { models: { final: 'iris.5.gaze' } } });
    });
  });

  it('counts once, and never on top of a translation of the whole video', () => {
    const r = apply(book, [page(0), page(1)], reading(...second), pick(1, 'second'));
    const late = reading(says(1, 'Something else.'));
    expect(applyChange(r.book, r.pages, late)).toEqual({ ok: true, changed: false, book: r.book, pages: r.pages });
    const whole: Book = { ...book, models: { final: 'iris.5.gaze' } };
    expect(applyChange(whole, [page(1)], late)).toMatchObject({ ok: true, changed: false });
  });

  describe('pick', () => {
    const read = apply(book, [page(0), page(1)], reading(...second));
    it('makes the sentence the English of the page and is a yes to it, but no approval', () => {
      const r = apply(read.book, read.pages, pick(1, 'second'));
      expect(r.pages[1]).toMatchObject({ approvedText: 'Other.', irisText: 'S1.', irisAgain: 'Other.', pick: 'second', approved: false });
      expect(studentCheck(r.pages[1])).toBe('yes');
      expect(applyChange(r.book, r.pages, { type: 'approve', index: 1 }).ok).toBe(true);
    });
    it('leaves the page a draft of the AI, not a change by the teacher', () => {
      const shared = apply(read.book, read.pages, pick(1, 'second')).pages.map(toSharedPage);
      expect(shared[1]).not.toHaveProperty('by');
      expect(changedLine(bookCounts(shared))).toBe('The teacher changed 0 of 2 AI drafts.');
    });
    it('can be changed, and works again after somebody reworded the page', () => {
      const back = apply(read.book, read.pages, pick(1, 'second'), pick(1, 'first'));
      expect(back.pages[1]).toMatchObject({ approvedText: 'S1.', pick: 'first', authorSaw: 'S1.' });
      const reworded = apply(back.book, back.pages, { type: 'text', index: 1, text: 'By a teacher.' });
      expect(choiceOf(reworded.pages[1])).toBeNull();
      expect(studentCheck(reworded.pages[1])).toBe('again');
      const again = apply(reworded.book, reworded.pages, pick(1, 'second'));
      expect(again.pages[1]).toMatchObject({ approvedText: 'Other.', pick: 'second' });
      expect(studentCheck(again.pages[1])).toBe('yes');
    });
    it('keeps the approval of the words that were approved, and takes it from others', () => {
      const approved = apply(read.book, read.pages, { type: 'approve', index: 0 }, { type: 'approve', index: 1 });
      expect(apply(approved.book, approved.pages, pick(1, 'first'))).toMatchObject({ book: { status: 'approved' }, pages: [{}, { approved: true, authorCheck: 'yes' }] });
      expect(apply(approved.book, approved.pages, pick(1, 'second'))).toMatchObject({ book: { status: 'draft' }, pages: [{}, { approved: false, authorCheck: 'yes' }] });
    });
    it('changes nothing where there is nothing to pick', () => {
      const pages = [page(0), page(1, { irisAgain: 'Other.', aslOnly: true }), page(2, { irisText: '', approvedText: '', byHand: true, irisAgain: 'Other.' })];
      for (const change of [pick(0, 'first'), pick(0, 'second'), pick(1, 'second'), pick(2, 'first'), pick(4, 'second')]) {
        expect(applyChange(book, pages, change)).toEqual({ ok: true, changed: false, book, pages });
      }
    });
  });

  describe('an answer to a page with two readings', () => {
    const read = apply(book, [page(0), page(1)], reading(...second));
    it('says neither with a no, also after a pick', () => {
      for (const before of [[], [pick(1, 'second')]] satisfies BookChange[][]) {
        const r = apply(read.book, read.pages, ...before, answer(1, 'no'));
        expect(r.pages[1]).toMatchObject({ pick: 'neither', authorCheck: 'no' });
        expect(mustPick(r.pages[1])).toBe(false);
        expect(applyChange(r.book, r.pages, { type: 'approve', index: 1 })).toEqual({ ok: false, error: 'student_says_no' });
      }
    });
    it('leaves the pick open with "I\'m not sure"', () => {
      const r = apply(read.book, read.pages, answer(1, 'no'), answer(1, 'unsure'));
      expect(r.pages[1]).not.toHaveProperty('pick');
      expect(studentCheck(r.pages[1])).toBe('unsure');
      expect(mustPick(r.pages[1])).toBe(true);
    });
    it('is about the one sentence everywhere else', () => {
      expect(apply(read.book, read.pages, answer(0, 'no')).pages[0]).not.toHaveProperty('pick');
      const reworded = apply(read.book, read.pages, { type: 'text', index: 1, text: 'By a teacher.' }, answer(1, 'no'));
      expect(reworded.pages[1]).not.toHaveProperty('pick');
    });
  });

  describe('on a page added by hand', () => {
    const gap: BookChange = { type: 'addPage', startMs: 2900, endMs: 4000, by: 'student' };
    const third = says(3, 'The dog barked.');
    it.each<[string, BookChange[]]>([
      ['before it came', [gap, reading(...second, third)]], ['after it came', [reading(...second, third), gap]],
    ])('gives its sentence for that piece, when the page was added without words %s', (_when, changes) => {
      const r = apply(book, [page(0), page(1)], ...changes);
      expect(r.pages[2]).toMatchObject({ byHand: true, irisText: '', approvedText: '', irisAgain: 'The dog barked.' });
      expect(choiceOf(r.pages[2])).toEqual({ first: '', second: 'The dog barked.' });
      expect(mustPick(r.pages[2])).toBe(true);
      const picked = apply(r.book, r.pages, pick(2, 'second'));
      expect(picked.pages[2]).toMatchObject({ approvedText: 'The dog barked.', pick: 'second' });
      expect(pencilBy(picked.pages[2])).toBe('iris');
      expect(extraSentences(r.pages, r.book.secondReading ?? [])).toEqual([]);
    });
    it.each(['student', 'teacher'] as const)('is no draft of the AI where the %s wrote the same words, before or after it came', (by) => {
      for (const words of ['The dog barked.', 'the dog barked']) {
        const mine: BookChange = { ...gap, by, words };
        for (const changes of [[mine, reading(third)], [reading(third), mine]]) {
          const { pages: [, , added] } = apply(book, [page(0), page(1)], ...changes);
          expect(added).not.toHaveProperty('irisAgain');
          expect(pencilBy(added)).toBe(by);
          expect(mustPick(added)).toBe(false);
        }
      }
    });
    it('never takes the place of the words somebody wrote there', () => {
      const mine: BookChange = { ...gap, words: 'My dog was loud.' };
      for (const changes of [[mine, reading(third)], [reading(third), mine]]) {
        const { pages: [, , added] } = apply(book, [page(0), page(1)], ...changes);
        expect(added).toMatchObject({ approvedText: 'My dog was loud.', authorCheck: 'yes', irisAgain: 'The dog barked.' });
        expect(mustPick(added)).toBe(false);
        expect(pencilBy(added)).toBe('student');
      }
    });
  });

  describe('and a translation of the whole video', () => {
    const drafts: DraftPage[] = [{ startMs: 0, endMs: 800, irisText: 'One.', segmentIds: ['seg_a'] }];
    const both: Book = { ...book, wantsSecond: true, secondReading: second };
    it('do not stand side by side: the pages are that reading now', () => {
      const r = apply(both, [page(0), page(1, { irisAgain: 'Other.', pick: 'second' })], { type: 'retranslate', drafts });
      expect(r.pages).toHaveLength(1);
      expect(r.pages[0]).not.toHaveProperty('irisAgain');
      expect(r.pages[0]).not.toHaveProperty('pick');
      expect(r.book).not.toHaveProperty('secondReading');
      expect(r.book).not.toHaveProperty('wantsSecond');
    });
    it('that found nothing leaves the reading, and takes the wish away', () => {
      const r = apply(both, [page(0)], { type: 'retranslate', drafts: [] });
      expect(r.book.secondReading).toEqual(second);
      expect(r.book).not.toHaveProperty('wantsSecond');
    });
  });
});

describe('applyChange share', () => {
  const info = { id: 'abc', url: 'https://x/s/abc', expiresAt: 5, revokeToken: 't' };
  it('MOCKED: share sets book.share and leaves pages and status unchanged', () => {
    const pages = [page(0, { approved: true })];
    const approved: Book = { ...book, status: 'approved' };
    const r = applyChange(approved, pages, { type: 'share', share: info });
    expect(r).toMatchObject({ ok: true, changed: true, book: { status: 'approved', share: info } });
    if (r.ok) expect(r.pages).toBe(pages);
  });
  it('MOCKED: unshare removes book.share', () => {
    const r = applyChange({ ...book, share: info }, [], { type: 'unshare' });
    expect(r.ok && 'share' in r.book).toBe(false);
    expect(r).toMatchObject({ ok: true, changed: true });
  });
});
