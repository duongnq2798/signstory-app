import { describe, expect, it } from 'vitest';
import {
  hashToken,
  isExpired,
  isShareId,
  newRevokeToken,
  newShareId,
  newShareMeta,
  tokenMatches,
  validateSharedBook,
} from './shareCore';
import {
  MAX_NICKNAME_CHARS,
  MAX_SHARE_PAGES,
  MAX_SHARED_PAGE_CHARS,
  MAX_UPLOAD_MS,
} from '../config';
import { coverLine, displayLine, lineLabel, madeOfLines } from '../book/line';
import { MAX_SENTENCE_CHARS, MAX_TITLE_CHARS } from '../book/review';

describe('MOCKED: share ids and tokens', () => {
  it('newShareId gives 100 distinct valid ids of 22 chars', () => {
    const ids = new Set(Array.from({ length: 100 }, () => newShareId()));
    expect(ids.size).toBe(100);
    for (const id of ids) {
      expect(id).toHaveLength(22);
      expect(isShareId(id)).toBe(true);
    }
  });

  it('newRevokeToken is 43 base64url chars', () => {
    expect(newRevokeToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('isShareId rejects bad shapes', () => {
    expect(isShareId('')).toBe(false);
    expect(isShareId('a'.repeat(21))).toBe(false);
    expect(isShareId('a'.repeat(23))).toBe(false);
    expect(isShareId('../x')).toBe(false);
    expect(isShareId('a'.repeat(10) + '/' + 'a'.repeat(11))).toBe(false);
    expect(isShareId('a'.repeat(22))).toBe(true);
  });

  it('hashToken is lower-case sha256 hex', () => {
    expect(hashToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('tokenMatches accepts the right token and rejects others without throwing', () => {
    const t = newRevokeToken();
    expect(tokenMatches(t, hashToken(t))).toBe(true);
    expect(tokenMatches(newRevokeToken(), hashToken(t))).toBe(false);
    expect(tokenMatches(t, 'abc')).toBe(false);
    expect(tokenMatches(t, 'zz'.repeat(32))).toBe(false);
    expect(tokenMatches(t, '')).toBe(false);
    expect(tokenMatches('', hashToken(t))).toBe(false);
    expect(tokenMatches(t, 'é'.repeat(64))).toBe(false);
  });
});

describe('MOCKED: expiry', () => {
  it('isExpired is false one ms before and true at expiresAt', () => {
    const meta = newShareMeta('t', 1000);
    expect(isExpired(meta, meta.expiresAt - 1)).toBe(false);
    expect(isExpired(meta, meta.expiresAt)).toBe(true);
  });

  it('newShareMeta lasts 7 days and stores only the hash', () => {
    const meta = newShareMeta('secret', 5);
    expect(meta.expiresAt - meta.createdAt).toBe(604_800_000);
    expect(meta.revokeHash).toBe(hashToken('secret'));
    expect(JSON.stringify(meta)).not.toContain('secret');
  });
});

describe('MOCKED: validateSharedBook', () => {
  const page = (text = 'The dog runs.', startMs = 0, endMs = 1000) => ({ text, startMs, endMs });
  const good = () => ({
    title: 'My day',
    authorNickname: 'Mia',
    videoMime: 'video/mp4',
    pages: [page('The dog runs.', 0, 1000), page('We eat lunch.', 1000, 2500)],
  });
  const bad = (patch: Record<string, unknown>) => validateSharedBook({ ...good(), ...patch });

  it('accepts a 2-page book', () => {
    const r = validateSharedBook(good());
    expect(r).toEqual({ ok: true, book: good() });
  });

  it('strips unknown keys at every level', () => {
    const input = {
      ...good(),
      irisText: 'x',
      myEnglish: 'y',
      segmentIds: ['s1'],
      pages: [{ ...page(), irisText: 'a', myEnglish: 'b', segmentIds: ['s'], id: 'p1' }],
    };
    const r = validateSharedBook(input);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = JSON.stringify(r.book);
    for (const k of ['irisText', 'myEnglish', 'segmentIds', '"id"']) expect(s).not.toContain(k);
    expect(Object.keys(r.book).sort()).toEqual(['authorNickname', 'pages', 'title', 'videoMime']);
    expect(Object.keys(r.book.pages[0]).sort()).toEqual(['endMs', 'startMs', 'text']);
  });

  it('rejects zero pages and too many pages', () => {
    expect(bad({ pages: [] }).ok).toBe(false);
    expect(bad({ pages: Array.from({ length: MAX_SHARE_PAGES + 1 }, () => page()) }).ok).toBe(false);
    expect(bad({ pages: Array.from({ length: MAX_SHARE_PAGES }, () => page()) }).ok).toBe(true);
  });

  it('rejects empty, blank and over-long text', () => {
    expect(bad({ pages: [page('')] }).ok).toBe(false);
    expect(bad({ pages: [page('   \n')] }).ok).toBe(false);
    expect(bad({ pages: [page('a'.repeat(MAX_SHARED_PAGE_CHARS + 1))] }).ok).toBe(false);
    expect(bad({ pages: [page('a'.repeat(MAX_SHARED_PAGE_CHARS))] }).ok).toBe(true);
  });

  it('MOCKED: a shared page may be longer than a sentence (merged pages), up to 2,000 characters', () => {
    expect(MAX_SHARED_PAGE_CHARS).toBe(2_000);
    expect(bad({ pages: [page('a'.repeat(MAX_SENTENCE_CHARS + 1))] }).ok).toBe(true);
    expect(bad({ pages: [page('a'.repeat(1_500))] }).ok).toBe(true);
    expect(bad({ pages: [page('a'.repeat(2_001))] })).toEqual({ ok: false, reason: 'page_too_long' });
  });

  it('MOCKED: refusals carry a fixed snake_case reason', () => {
    expect(validateSharedBook(null)).toEqual({ ok: false, reason: 'not_object' });
    expect(bad({ title: ' ' })).toEqual({ ok: false, reason: 'bad_title' });
    expect(bad({ authorNickname: 5 })).toEqual({ ok: false, reason: 'bad_nickname' });
    expect(bad({ videoMime: 'text/html' })).toEqual({ ok: false, reason: 'bad_video_type' });
    expect(bad({ pages: [] })).toEqual({ ok: false, reason: 'no_pages' });
    expect(bad({ pages: 'x' })).toEqual({ ok: false, reason: 'no_pages' });
    expect(bad({ pages: Array.from({ length: MAX_SHARE_PAGES + 1 }, () => page()) })).toEqual({ ok: false, reason: 'too_many_pages' });
    expect(bad({ pages: [null] })).toEqual({ ok: false, reason: 'bad_page' });
    expect(bad({ pages: [page(' ')] })).toEqual({ ok: false, reason: 'empty_page' });
    expect(bad({ pages: [page('x', 5, 1)] })).toEqual({ ok: false, reason: 'bad_times' });
  });

  it('rejects bad titles and nicknames', () => {
    expect(bad({ title: '' }).ok).toBe(false);
    expect(bad({ title: '  ' }).ok).toBe(false);
    expect(bad({ title: 'a'.repeat(MAX_TITLE_CHARS + 1) }).ok).toBe(false);
    expect(bad({ authorNickname: 'a'.repeat(MAX_NICKNAME_CHARS + 1) }).ok).toBe(false);
    expect(bad({ authorNickname: 5 }).ok).toBe(false);
  });

  it('omits an empty nickname', () => {
    const r = bad({ authorNickname: '' });
    expect(r.ok).toBe(true);
    if (r.ok) expect('authorNickname' in r.book).toBe(false);
    const r2 = validateSharedBook({ ...good(), authorNickname: undefined });
    expect(r2.ok).toBe(true);
  });

  it('keeps the mark of a sample book, which never has a name, and adds none to other books', () => {
    const { title, videoMime, pages } = good();
    expect(bad({ sample: true })).toEqual({ ok: true, book: { title, videoMime, pages, sample: true } });
    for (const r of [validateSharedBook(good()), bad({ sample: undefined })]) {
      expect(r.ok).toBe(true);
      if (r.ok) expect('sample' in r.book).toBe(false);
    }
  });

  it('accepts only true as that mark', () => {
    for (const sample of [false, null, 'true', 1, {}, []]) {
      expect(bad({ sample })).toEqual({ ok: false, reason: 'not_object' });
    }
  });

  it('rejects bad times', () => {
    expect(bad({ pages: [page('x', -1, 10)] }).ok).toBe(false);
    expect(bad({ pages: [page('x', 500, 499)] }).ok).toBe(false);
    expect(bad({ pages: [page('x', 0, MAX_UPLOAD_MS + 1)] }).ok).toBe(false);
    expect(bad({ pages: [page('x', 0, MAX_UPLOAD_MS)] }).ok).toBe(true);
    expect(bad({ pages: [page('x', 0, Number.NaN)] }).ok).toBe(false);
    expect(bad({ pages: [page('x', Number.POSITIVE_INFINITY, 10)] }).ok).toBe(false);
    expect(bad({ pages: [{ text: 'x', startMs: '0', endMs: 10 }] }).ok).toBe(false);
  });

  it('normalises videoMime and rejects unknown types', () => {
    const r = bad({ videoMime: 'Video/WebM;codecs=vp9,opus' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.book.videoMime).toBe('video/webm');
    expect(bad({ videoMime: 'video/x-matroska' }).ok).toBe(false);
    expect(bad({ videoMime: 'text/html' }).ok).toBe(false);
    expect(bad({ videoMime: undefined }).ok).toBe(false);
  });

  it('rejects non-object input', () => {
    for (const v of [null, undefined, 'x', 5, [], true]) {
      expect(validateSharedBook(v).ok).toBe(false);
    }
    expect(bad({ pages: 'nope' }).ok).toBe(false);
    expect(bad({ pages: [null] }).ok).toBe(false);
  });

  describe('MOCKED: pencil, ink and ASL', () => {
    const pages = (over: Record<string, unknown>) => bad({ pages: [{ ...page(), ...over }] });

    it('a book shared before pencil and ink still opens, and reads as pencil by IRIS 5', () => {
      const r = validateSharedBook(good());
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const line = displayLine(r.book.pages[0]);
      expect(line).toEqual({ kind: 'pencil', text: 'The dog runs.', by: 'iris' });
      expect(lineLabel(line, { name: r.book.authorNickname, checked: true })).toBe('AI draft, checked by a teacher');
      expect(coverLine(r.book)).toBe('Signed by Mia');
      expect(madeOfLines(r.book)).toEqual(['Drafted by IRIS 5.']);
    });

    it('keeps the new fields and drops unknown ones', () => {
      const book = {
        title: 'My day', videoMime: 'video/mp4', checkedByStudent: true,
        pages: [
          { ...page(), by: 'student', ink: 'Our dog can run so fast!' }, { ...page(), by: 'teacher', hand: true }, { ...page(''), asl: true },
        ],
      };
      const dirty = { ...book, status: 'approved', pages: book.pages.map((p) => ({ ...p, authorWords: 'x', authorCheck: 'yes' })) };
      expect(validateSharedBook(dirty)).toEqual({ ok: true, book });
    });

    it('lets a page be empty only when it is told in ASL', () => {
      expect(pages({ text: '', asl: true }).ok).toBe(true);
      expect(pages({ text: '' })).toEqual({ ok: false, reason: 'empty_page' });
      expect(pages({ text: '', ink: 'Our dog can run so fast!' })).toEqual({ ok: false, reason: 'empty_page' });
      expect(pages({ text: undefined, asl: true })).toEqual({ ok: false, reason: 'bad_page' });
    });

    it('takes ink of 1 to 2,000 characters', () => {
      expect(pages({ ink: 'a'.repeat(MAX_SHARED_PAGE_CHARS) }).ok).toBe(true);
      expect(pages({ ink: 'a'.repeat(MAX_SHARED_PAGE_CHARS + 1) })).toEqual({ ok: false, reason: 'page_too_long' });
      for (const ink of ['', ' \n', 5, null, ['x']]) expect(pages({ ink })).toEqual({ ok: false, reason: 'bad_page' });
    });

    it.each([['by', 'iris'], ['by', ''], ['by', null], ['hand', false], ['hand', 'true'], ['asl', 1], ['asl', false]])('refuses a page with %s: %j', (key, value) => {
      expect(pages({ [key]: value })).toEqual({ ok: false, reason: 'bad_page' });
    });

    it.each([['checkedByStudent', false], ['checkedByStudent', 'yes'], ['sample', false], ['sample', 1], ['sample', null]])('refuses a book with %s: %j', (key, value) => {
      expect(bad({ [key]: value })).toEqual({ ok: false, reason: 'not_object' });
    });

    it('keeps where the story begins, and takes only a time inside a video', () => {
      const r = bad({ fromMs: 8_250.5 });
      expect(r.ok && r.book.fromMs).toBe(8_250.5);
      for (const fromMs of [-1, NaN, Infinity, 1e9, '8', null]) expect(bad({ fromMs })).toEqual({ ok: false, reason: 'bad_times' });
    });

    it('a sample book never carries a name', () => {
      const r = bad({ sample: true });
      expect(r.ok && r.book.sample).toBe(true);
      expect(r.ok && 'authorNickname' in r.book).toBe(false);
    });
  });
});
