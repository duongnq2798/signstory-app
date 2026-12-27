import { describe, expect, it } from 'vitest';
import type { SharedBook, SharedPage } from '../share/sharedBook';
import { askLine, foldsOf, hashOf, howLines, pageOfHash } from './reader';

const page = (more: Partial<SharedPage> = {}): SharedPage => ({ startMs: 0, endMs: 900, text: 'My dog ran away.', ...more });
const book = (more: Partial<SharedBook> = {}): SharedBook => ({ title: 'The lost dog', pages: [page()], videoMime: 'video/mp4', ...more });

describe('the address of a page', () => {
  it('goes there and back for every page and for the last one', () => {
    for (const at of [0, 1, 5, 6]) expect(pageOfHash(hashOf(at, 6), 6)).toBe(at);
    expect([hashOf(0, 6), hashOf(5, 6), hashOf(6, 6)]).toEqual(['#page-1', '#page-6', '#how']);
  });
  it('is null for no page and for a page that the book does not have', () => {
    for (const hash of ['', '#', '#page-0', '#page-7', '#page-', '#page--1', '#page-1x', '#Page-1', '#other', '#page-99999']) expect(pageOfHash(hash, 6)).toBeNull();
  });
});

describe('whom to ask', () => {
  it('names the student, and says "the signer" without a name', () => {
    expect(askLine(book({ authorNickname: 'Maya' }))).toBe('Ask Maya to show you this one.');
    expect(askLine(book())).toBe('Ask the signer to show you this one.');
  });
  it('never sends anybody to the avatar of a sample book', () => {
    expect(askLine(book({ sample: true }))).toBe('In a real book: ask the signer to show you this one.');
  });
});

describe('how the book was made', () => {
  it('has the credits in order, and only what is true', () => {
    expect(howLines(book({ authorNickname: 'Maya', checkedByStudent: true }), true))
      .toEqual(['Signed by Maya.', 'Drafted by IRIS 5.', 'Maya compared every page with the signing.', 'A teacher checked the English.']);
    expect(howLines(book(), false)).toEqual(['Drafted by IRIS 5.']);
  });
  it('says that a sample was signed by the avatar', () => {
    expect(howLines(book({ sample: true }), false)[0]).toBe("Signed by Sign-Speak's avatar, not a person.");
  });
});

describe('the strip of folds', () => {
  const pages = [page({ ink: 'He ran off.' }), page(), page({ text: '', asl: true })];
  it('has the cover, every page with its voice, and the last page', () => {
    expect(foldsOf(book({ pages }), true).map((f) => f.name))
      .toEqual(['Cover', 'Page 1, in ink', 'Page 2, in pencil', 'Page 3, told in ASL', 'How this book was made']);
  });
  it('has no cover where the book cannot be closed', () => {
    expect(foldsOf(book({ pages }), false).map((f) => f.mark)).toEqual(['1', '2', '3', 'How']);
  });
});
