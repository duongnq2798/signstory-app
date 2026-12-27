import { describe, expect, it } from 'vitest';
import { addPage, assemble, deletePage, mergeWithNext } from './assembler';
import { approvalBlock, saveAuthorWords, studentCheck, takeAuthorWords } from './check';
import { pencilBy } from './line';
import { choiceOf, mustPick, readingPerPage } from './readings';
import { MAX_SENTENCE_CHARS, approvePage, editText, hasWriting, uninkPage } from './review';
import type { Book, Page, Segment, StudentAnswer } from './types';

const seg = (id: string, startMs: number, endMs: number, text: string, status: Segment['status'] = 'final'): Segment =>
  ({ id, startMs, endMs, text, status });

describe('assemble', () => {
  it('shifts by the offset, pads by 300 ms and trims text', () => {
    expect(assemble([seg('s1', 1000, 2500, ' Hello there. ')], { offsetMs: 500, durationMs: 10_000 }))
      .toEqual([{ startMs: 1200, endMs: 3300, irisText: 'Hello there.', segmentIds: ['s1'] }]);
  });
  it('clamps padded clips to the recording', () => {
    const [p] = assemble([seg('s1', 100, 9900, 'Long.')], { offsetMs: 0, durationMs: 10_000 });
    expect([p.startMs, p.endMs]).toEqual([0, 10_000]);
  });
  it('sorts by start and drops blank segments', () => {
    const pages = assemble([seg('s2', 5000, 6000, 'Second.'), seg('s1', 1000, 2000, 'First.'), seg('s3', 7000, 8000, '   ')],
      { offsetMs: 0, durationMs: 10_000 });
    expect(pages.map((p) => p.irisText)).toEqual(['First.', 'Second.']);
  });
  it('flags non-final segments as unconfirmed', () => {
    const [p] = assemble([seg('s1', 0, 1000, 'Maybe.', 'finalizing')], { offsetMs: 0, durationMs: 5000 });
    expect(p.unconfirmed).toBe(true);
  });
  it('keeps a segment that starts after the recording ends, as the last 2 s, unconfirmed', () => {
    const [p] = assemble([seg('s1', 12_000, 13_000, 'Late.')], { offsetMs: 0, durationMs: 10_000 });
    expect(p).toEqual({ startMs: 8000, endMs: 10_000, irisText: 'Late.', segmentIds: ['s1'], unconfirmed: true });
  });
  it('returns no pages for no segments', () => {
    expect(assemble([], { offsetMs: 0, durationMs: 1000 })).toEqual([]);
  });
});

const page = (i: number, over: Partial<Page> = {}): Page => ({
  id: `p${i}`, bookId: 'b', order: i, startMs: i * 1000, endMs: i * 1000 + 800,
  irisText: `iris ${i}`, approvedText: `approved ${i}`, approved: true, segmentIds: [`seg${i}`], ...over,
});

describe('mergeWithNext', () => {
  const merge = (a: Partial<Page>, b: Partial<Page>) => mergeWithNext([page(0, a), page(1, b)], 0)[0];

  it('joins text, writing, time and segment ids and withdraws approval', () => {
    const merged = mergeWithNext([page(0, { myEnglish: 'x' }), page(1, { myEnglish: 'y', unconfirmed: true }), page(2)], 0);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toEqual({
      id: 'p0', bookId: 'b', order: 0, startMs: 0, endMs: 1800,
      irisText: 'iris 0 iris 1', approvedText: 'approved 0 approved 1',
      approved: false, segmentIds: ['seg0', 'seg1'], unconfirmed: true, myEnglish: 'x y',
    });
    expect(merged[1]).toMatchObject({ id: 'p2', order: 1 });
  });
  it('adds no empty fields and leaves empty parts out', () => {
    expect(merge({}, {})).toEqual({
      id: 'p0', bookId: 'b', order: 0, startMs: 0, endMs: 1800,
      irisText: 'iris 0 iris 1', approvedText: 'approved 0 approved 1', approved: false, segmentIds: ['seg0', 'seg1'],
    });
    expect(merge({ irisText: '', approvedText: ' ' }, { myEnglish: 'y' })).toMatchObject({ irisText: 'iris 1', approvedText: 'approved 1', myEnglish: 'y' });
  });
  it('returns the same array when there is no next page', () => {
    const pages = [page(0), page(1)];
    expect(mergeWithNext(pages, 1)).toBe(pages);
  });

  describe("the student's answer", () => {
    const said = (i: number, authorCheck: StudentAnswer): Partial<Page> => ({ authorCheck, authorSaw: `approved ${i}` });
    const outdated: Partial<Page> = { authorCheck: 'yes', authorSaw: 'an older wording' };
    it.each<[string, Partial<Page>, Partial<Page>, ReturnType<typeof studentCheck>]>([
      ['two yeses are a yes', said(0, 'yes'), said(1, 'yes'), 'yes'],
      ['a no and a yes are a no', said(0, 'no'), said(1, 'yes'), 'no'],
      ['a no and no answer are a no', {}, said(1, 'no'), 'no'],
      ['a no and an outdated yes are a no', outdated, said(1, 'no'), 'no'],
      ['a yes and no answer ask again', said(0, 'yes'), {}, 'again'],
      ['a yes and an outdated yes ask again', said(0, 'yes'), outdated, 'again'],
      ['a yes and "not sure" ask again', said(0, 'yes'), said(1, 'unsure'), 'again'],
      ['two times "not sure" ask again', said(0, 'unsure'), said(1, 'unsure'), 'again'],
      ['no answers stay unanswered', {}, {}, undefined],
    ])('%s', (_what, a, b, expected) => {
      expect(studentCheck(merge(a, b))).toBe(expected);
    });
    it('is about the joined wording: a yes to one half is no yes to the longer clip', () => {
      const merged = [merge(said(0, 'yes'), {})];
      expect(studentCheck(editText(merged, 0, 'approved 0')[0])).toBe('again');
      const yes = [merge(said(0, 'yes'), said(1, 'yes'))];
      expect(studentCheck(editText(yes, 0, 'approved 0')[0])).toBe('again');
    });
  });

  /** A page whose English is the student's own words. */
  const used = (words: string) => takeAuthorWords([page(0, { authorWords: words })], 0)[0];
  const withEmptiedBox = (p: Page) => saveAuthorWords([p], 0, '')[0];

  describe("the student's words", () => {
    const signed = 'I put on my shoes and a small frog jumped on them.';
    const frog: Partial<Page> = { inkText: 'The frog hopped off.', myEnglish: 'The frog hopped off.', authorWords: 'A frog jumped.' };
    it('stay where they are, the words of each page on a line of their own', () => {
      expect(merge({ authorWords: 'The frog landed.' }, { authorWords: 'We laughed.' }).authorWords).toBe('The frog landed.\nWe laughed.');
      // Two pages can say the same thing. That is not a repetition.
      const twice: Partial<Page> = { authorWords: 'We laughed.', myEnglish: 'Ha!' };
      expect(merge(twice, twice)).toMatchObject({ authorWords: 'We laughed.\nWe laughed.', myEnglish: 'Ha! Ha!' });
      for (const merged of [merge({ authorWords: signed }, {}), merge({}, { authorWords: signed })]) expect(merged.authorWords).toBe(signed);
    });
    it('get neither into the writing box nor into the ink', () => {
      expect(merge({ authorWords: signed }, {})).not.toHaveProperty('myEnglish');
      expect(merge(withEmptiedBox(used(signed)), {})).not.toHaveProperty('myEnglish');
      expect(merge(frog, { myEnglish: 'We laughed.' })).toMatchObject({ myEnglish: 'The frog hopped off. We laughed.', authorWords: 'A frog jumped.' });
      expect(merge(frog, { inkText: 'We laughed.', myEnglish: 'We laughed.' })).toMatchObject({
        inkText: 'The frog hopped off. We laughed.', myEnglish: 'The frog hopped off. We laughed.', authorWords: 'A frog jumped.',
      });
    });
    it('still are the English of the page when nobody else wrote a part of it', () => {
      const noEnglish: Partial<Page> = { byHand: true, irisText: '', approvedText: '' };
      for (const [merged, english] of [
        [merge(used('The frog landed.'), used('We laughed.')), 'The frog landed. We laughed.'],
        [merge(used('The frog landed.'), noEnglish), 'The frog landed.'],
        [merge(noEnglish, used('The frog landed.')), 'The frog landed.'],
        [merge(approvePage([used('The frog\n landed.')], 0)[0], used('We laughed.')), 'The frog landed. We laughed.'], // approving tidies the spaces
      ] as const) {
        expect(merged.approvedText).toBe(english);
        expect(pencilBy(merged)).toBe('student');
        expect(pencilBy(withEmptiedBox(merged))).toBe('student');
      }
      expect(merge(noEnglish, noEnglish)).not.toHaveProperty('authorUsed');
    });
    it('are the English again as soon as the words of others are taken out', () => {
      for (const mixed of [merge(used(signed), {}), merge({}, used(signed))]) {
        expect(pencilBy(mixed)).toBe('teacher');
        expect(pencilBy(editText([mixed], 0, signed)[0])).toBe('student');
        expect(pencilBy(editText([withEmptiedBox(mixed)], 0, signed)[0])).toBe('student');
      }
      const between = [used('The frog landed.'), page(1), used('We laughed.')].map(withEmptiedBox);
      const all = mergeWithNext(mergeWithNext(between, 0), 0);
      expect(all.map((p) => p.approvedText)).toEqual(['The frog landed. approved 1 We laughed.']);
      for (const theirs of ['The frog landed. We laughed.', 'We laughed.']) expect(pencilBy(editText(all, 0, theirs)[0])).toBe('student');
    });
  });

  it.each<[string, Partial<Page>, 'myEnglish' | 'authorWords' | 'approvedText']>([
    ['ink', { inkText: 'It landed on me!' }, 'myEnglish'],
    ['text in the writing box', { myEnglish: 'It landed on me!' }, 'myEnglish'],
    ["the student's words", { authorWords: 'It landed on me!' }, 'authorWords'],
    ["the student's words in the English", used('It landed on me!'), 'authorWords'],
    ["the student's words in the English, after they emptied their box", withEmptiedBox(used('It landed on me!')), 'approvedText'],
  ])('is no way for a new translation to replace %s', (_what, mine, place) => {
    for (const merged of [merge(mine, {}), merge({}, mine)]) {
      expect(merged[place]).toContain('It landed on me!');
      expect(hasWriting(merged)).toBe(true);
    }
  });

  describe('ink', () => {
    const inked = (text: string): Partial<Page> => ({ inkText: text, myEnglish: text });
    it('is joined when both pages have it', () => {
      const both = 'The frog hopped off. Grandma laughed.';
      expect(merge(inked('The frog hopped off.'), inked('Grandma laughed.'))).toMatchObject({ inkText: both, myEnglish: both });
    });
    it('keeps newer text in the writing box, and fills an emptied box from the ink', () => {
      const newer = merge({ inkText: 'The frog hopped off.', myEnglish: 'The frog got away.' }, inked('Grandma laughed.'));
      expect(newer).toMatchObject({ inkText: 'The frog hopped off. Grandma laughed.', myEnglish: 'The frog got away. Grandma laughed.' });
      const emptied = merge({ inkText: 'The frog hopped off.' }, inked('Grandma laughed.'));
      expect(emptied.myEnglish).toBe('The frog hopped off. Grandma laughed.');
      expect(uninkPage([emptied], 0)[0].myEnglish).toBe('The frog hopped off. Grandma laughed.');
    });
    it('goes back to pencil when only one page has it, and the writing box keeps both texts in page order', () => {
      const first = merge(inked('The frog hopped off.'), { myEnglish: 'Grandma laughed' });
      expect(first).not.toHaveProperty('inkText');
      expect(first.myEnglish).toBe('The frog hopped off. Grandma laughed');
      const second = merge({ myEnglish: 'The frog hopped off' }, inked('Grandma laughed.'));
      expect(second).not.toHaveProperty('inkText');
      expect(second.myEnglish).toBe('The frog hopped off Grandma laughed.');
      expect(merge(inked('The frog hopped off.'), {}).myEnglish).toBe('The frog hopped off.');
    });
    it('loses no writing that is newer than the ink', () => {
      const merged = merge({ inkText: 'The frog hopped off.', myEnglish: 'A frog jumped.' }, { myEnglish: 'We laughed.' });
      expect(merged).not.toHaveProperty('inkText');
      expect(merged.myEnglish).toBe('The frog hopped off. A frog jumped. We laughed.');
    });
  });

  describe('two readings', () => {
    const once = (i: number, over: Partial<Page> = {}) => page(i, { irisText: `First ${i}.`, approvedText: `First ${i}.`, approved: false, ...over });
    /** A page as the second reading leaves it: `First 0.` stands there, and `Second 0.` was written too. */
    const half = (i: number, over: Partial<Page> = {}) => once(i, { irisAgain: `Second ${i}.`, ...over });
    const said = (i: number, authorCheck: StudentAnswer, text: string): Partial<Page> => ({ approvedText: text, authorCheck, authorSaw: text });
    const STATES: Record<string, (i: number) => Page> = {
      'only one reading': (i) => once(i),
      'still open': (i) => half(i),
      'the first picked': (i) => half(i, { pick: 'first', ...said(i, 'yes', `First ${i}.`) }),
      'the second picked': (i) => half(i, { pick: 'second', ...said(i, 'yes', `Second ${i}.`) }),
      neither: (i) => half(i, { pick: 'neither', ...said(i, 'no', `First ${i}.`) }),
      'approved without a pick': (i) => half(i, { approved: true }),
      'a yes before the second reading': (i) => half(i, said(i, 'yes', `First ${i}.`)),
      'told in ASL': (i) => half(i, { aslOnly: true }),
    };
    const OPEN = ['still open', 'told in ASL'];
    const pairs = Object.keys(STATES).flatMap((a) => Object.keys(STATES).map((b) => [a, b] as const)).filter(([a, b]) => a !== b || a !== 'told in ASL');

    it.each(pairs)('%s and %s: still a draft of the AI, and nothing is asked that was settled', (a, b) => {
      const [first, second] = [STATES[a](0), STATES[b](1)];
      const [merged] = mergeWithNext([first, second], 0);
      expect(merged.approvedText).toBe(`${first.approvedText} ${second.approvedText}`);
      expect(pencilBy(merged)).toBe('iris');
      expect(mustPick(merged)).toBe(OPEN.includes(a) || OPEN.includes(b));
      if (a === 'only one reading' && b === a) {
        expect(merged).not.toHaveProperty('irisAgain');
        expect(merged).not.toHaveProperty('pick');
        return;
      }
      const again = [first, second].map((p) => p.irisAgain ?? p.irisText).join(' ');
      expect(merged.irisAgain).toBe(again);
      expect(choiceOf(merged)?.second).toBe(again);
    });
    it('say on the joined page what was picked', () => {
      const picked = (a: string, b: string) => mergeWithNext([STATES[a](0), STATES[b](1)], 0)[0].pick;
      expect(picked('the second picked', 'the second picked')).toBe('second');
      expect(picked('the first picked', 'only one reading')).toBe('first');
      expect(picked('the first picked', 'neither')).toBe('neither');
      expect(picked('the second picked', 'still open')).toBeUndefined();
    });
    it('keep a page from being approved while one half is open and the other has words of the student', () => {
      const written = (i: number) => half(i, { pick: 'neither', ...said(i, 'no', `First ${i}.`), authorWords: `Mine ${i}.` });
      const used = (i: number) => half(i, { ...said(i, 'yes', `Mine ${i}.`), authorWords: `Mine ${i}.`, authorUsed: `Mine ${i}.` });
      for (const [state, block] of [[written, 'student_says_no'], [used, 'ask_student']] as const) {
        for (const pair of [[half(0), state(1)], [state(0), half(1)]]) {
          const [merged] = mergeWithNext(pair, 0);
          expect(approvalBlock(merged)).toBe(block);
          expect(merged.pick).toBeUndefined();
        }
      }
    });
    it('are one again when both wrote the same words, cut in another place', () => {
      const cut = mergeWithNext([
        half(0, { irisText: 'We found', approvedText: 'We found', irisAgain: 'We found tomatoes.' }),
        half(1, { irisText: 'tomatoes. A frog jumped.', approvedText: 'tomatoes. A frog jumped.', irisAgain: 'A frog jumped.' }),
      ], 0)[0];
      expect(cut).toMatchObject({ irisText: 'We found tomatoes. A frog jumped.' });
      expect(cut).not.toHaveProperty('irisAgain');
      expect(pencilBy(cut)).toBe('iris');
    });
    it('are no draft of the AI any more next to English that a person wrote', () => {
      const reworded = half(0, { approvedText: 'By a teacher.' });
      for (const b of [half(1), STATES['the second picked'](1)]) {
        const [merged] = mergeWithNext([reworded, b], 0);
        expect(pencilBy(merged)).toBe('teacher');
        expect(choiceOf(merged)).toBeNull();
        expect(merged.irisText).toBe('First 0. First 1.');
      }
    });
    it('keep the sentence of a page that was added without words', () => {
      const added = half(0, { irisText: '', approvedText: '', byHand: true });
      const [open] = mergeWithNext([added, once(1)], 0);
      expect(choiceOf(open)).toEqual({ first: 'First 1.', second: 'Second 0. First 1.' });
      expect(mustPick(open)).toBe(true);
      const [both] = mergeWithNext([{ ...added, approvedText: 'Second 0.', pick: 'second' }, { ...added, irisAgain: 'Second 1.' }], 0);
      expect(choiceOf(both)).toEqual({ first: 'Second 0.', second: 'Second 0. Second 1.' });
      expect(both.byHand).toBe(true);
      expect(pencilBy(both)).toBe('iris');
    });
  });

  it('stays added by hand, or told in ASL, only when both pages are', () => {
    const hand: Partial<Page> = { byHand: true, irisText: '' };
    expect(merge(hand, hand)).toMatchObject({ byHand: true, irisText: '' });
    expect(merge(hand, {})).not.toHaveProperty('byHand');
    expect(merge({}, hand)).not.toHaveProperty('byHand');
    expect(merge({ aslOnly: true }, { aslOnly: true }).aslOnly).toBe(true);
  });
  it('keeps the English of a page next to a page told in ASL', () => {
    for (const merged of [merge({}, { aslOnly: true, approvedText: '' }), merge({ aslOnly: true, approvedText: '' }, { approvedText: 'approved 0' })]) {
      expect(merged).not.toHaveProperty('aslOnly');
      expect(merged.approvedText).toBe('approved 0');
    }
    // The hidden English of the other page is joined too, so a teacher sees it before anything is approved again.
    expect(merge({}, { aslOnly: true })).toMatchObject({ approvedText: 'approved 0 approved 1', approved: false });
  });
});

describe('addPage', () => {
  const book: Book = {
    id: 'b', title: 'T', source: 'live', status: 'draft', createdAt: 1, videoId: 'v',
    recordingMime: 'video/mp4', durationMs: 5000, models: { final: 'iris.5.view' },
  };
  const pages = [page(0), page(1), page(3)];
  const add = (over: Partial<Parameters<typeof addPage>[2]>) => {
    const r = addPage(book, pages, { startMs: 2000, endMs: 2900, by: 'teacher', ...over });
    if (!r.ok) throw new Error(r.error);
    return r.pages;
  };
  const added = (all: Page[]) => all.filter((p) => p.byHand);

  it('makes a page that no AI text is claimed for', () => {
    const [made] = added(add({ words: '  The dog\n barked. ' }));
    expect(made).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/), bookId: 'b', order: 2, startMs: 2000, endMs: 2900,
      irisText: '', approvedText: 'The dog\n barked.', approved: false, segmentIds: [], byHand: true,
    });
  });
  it.each([
    ['after the last page that starts before it', 2000, ['p0', 'p1', 'new', 'p3']],
    ['after a page that starts at the same time', 1000, ['p0', 'p1', 'new', 'p3']],
    ['after a page at the very start when it starts before the video', -500, ['p0', 'new', 'p1', 'p3']],
    ['last', 4000, ['p0', 'p1', 'p3', 'new']],
  ])('goes %s', (_where, startMs, order) => {
    const all = add({ startMs, endMs: startMs + 900 });
    expect(all.map((p) => (p.byHand ? 'new' : p.id))).toEqual(order);
    expect(all.map((p) => p.order)).toEqual([0, 1, 2, 3]);
  });
  it('goes before every page that starts later', () => {
    const r = addPage(book, [page(1)], { startMs: 0, endMs: 500, by: 'teacher' });
    expect(r.ok && r.pages.map((p) => p.startMs)).toEqual([0, 1000]);
  });
  it('is cut to the video', () => {
    expect(added(add({ startMs: -300, endMs: 99_000 }))[0]).toMatchObject({ startMs: 0, endMs: 5000 });
  });
  it.each([[2000, 2000], [2000, 1500], [5000, 6000], [-900, 0], [Number.NaN, 900], [0, Number.NaN]])('refuses %d to %d', (startMs, endMs) => {
    expect(addPage(book, pages, { startMs, endMs, by: 'teacher' })).toEqual({ ok: false, error: 'bad_range' });
  });
  it("counts a student's words as their yes, and a teacher's words as nobody's", () => {
    const [mine] = added(add({ by: 'student', words: ' The dog barked. ' }));
    expect(mine).toMatchObject({ approvedText: 'The dog barked.', authorWords: 'The dog barked.' });
    expect(studentCheck(mine)).toBe('yes');
    const [theirs] = added(add({ by: 'teacher', words: 'The dog barked.' }));
    expect(theirs).not.toHaveProperty('authorWords');
    expect(studentCheck(theirs)).toBeUndefined();
  });
  it('cuts long words at the cap of a sentence', () => {
    const [mine] = added(add({ by: 'student', words: 'a'.repeat(MAX_SENTENCE_CHARS + 1) }));
    expect(mine.approvedText).toHaveLength(MAX_SENTENCE_CHARS);
    expect(studentCheck(mine)).toBe('yes');
  });
  it('brings the sentences of the second reading that lie in its piece and are on no other page', () => {
    const said = (startMs: number, endMs: number, text: string): Segment => seg(`again_${startMs}`, startMs, endMs, text);
    const secondReading = [said(1100, 1700, 'On page 1.'), said(2050, 2400, 'He barked.'), said(2500, 2850, 'We ran.'), said(4200, 4900, 'Later.')];
    const again = (over: Partial<Parameters<typeof addPage>[2]> = {}) => {
      const r = addPage({ ...book, secondReading }, pages, { startMs: 1900, endMs: 2900, by: 'student', ...over });
      return r.ok ? added(r.pages)[0].irisAgain : r.error;
    };
    expect(again()).toBe('He barked. We ran.');
    expect(again({ startMs: 1000 })).toBe('He barked. We ran.'); // page 1 has its sentence already
    expect(again({ startMs: 3850, endMs: 4100 })).toBeUndefined();
    expect(added(add({}))[0]).not.toHaveProperty('irisAgain');
  });
  it('starts without English and without an answer when nobody wrote words', () => {
    for (const words of [undefined, '  ']) {
      const [empty] = added(add({ by: 'student', words }));
      expect(empty.approvedText).toBe('');
      expect(empty).not.toHaveProperty('authorWords');
      expect(empty).not.toHaveProperty('authorCheck');
    }
  });
});

describe('deletePage', () => {
  it('removes the page and renumbers order', () => {
    expect(deletePage([page(0), page(1), page(2)], 1).map((p) => [p.id, p.order])).toEqual([['p0', 0], ['p2', 1]]);
  });

  const timed = (...times: [number, number][]) => times.map(([startMs, endMs], i) => page(i, { startMs, endMs }));
  const second = [seg('s1', 1000, 2000, 'I ran.'), seg('s2', 2000, 3000, 'He barked.'), seg('s3', 3000, 4000, 'We ran.')];
  it.each([
    ['the page after it, which begins early', timed([200, 1467], [1200, 2467], [2200, 4300])],
    ['the page before it, which ends late', timed([200, 3700], [1100, 3400], [2700, 4300])],
  ])('does not let the second reading put its sentence on %s', (_where, pages) => {
    expect(readingPerPage(pages, second)).toEqual(['I ran.', 'He barked.', 'We ran.']);
    expect(readingPerPage(deletePage(pages, 1), second)).toEqual(['I ran.', 'We ran.']);
  });
  it('leaves a page that was added by hand, and all others that are not beside it, as long as they were', () => {
    const [first, ...pages] = timed([200, 1467], [1200, 2467], [2200, 3400], [6000, 7000]);
    const byHand = page(9, { startMs: 1000, endMs: 3000, byHand: true });
    expect(deletePage([first, byHand, ...pages], 3).map((p) => [p.startMs, p.endMs])).toEqual([[200, 1467], [1000, 3000], [1200, expect.any(Number)], [6000, 7000]]);
    expect(deletePage([first, byHand, ...pages], 1)).toEqual([first, ...pages].map((p, order) => ({ ...p, order })));
  });
});
